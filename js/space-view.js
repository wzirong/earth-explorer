// 六个宇宙视图共用的底座: 画布、相机、手势、标签、资料卡, 以及与主页面的消息。
// 主页面里它是个 iframe (?embed=1); 直接打开也能单独用
import { $, h, reducedMotion } from './dom.js';
import { LabelLayer } from './labels.js';
import { SHELL_KEYS, receive, send } from './protocol.js';
import { SpanGesture, wheelSpan } from './span-gesture.js';
import { flight, mix, nearestTurn, smooth } from './camera-path.js';
import { referenceLinks, renderCard } from './card.js';
import { createPace } from './pace.js';
import { scaleById } from './scales.js';
import { setViewport } from './view-kit.js';

const { THREE } = window;
const EMBEDDED = new URLSearchParams(location.search).has('embed') && parent !== window;
const NARROW = matchMedia('(max-width: 860px)');
const CLICK_SLOP = 5; // 移动超过这么多像素就算拖动, 不算点击
const FOV = 50;

/**
 * options:
 *   scale      尺度 id
 *   metres     一个单位是多少米; 或函数 (画面宽度, 机位) → 米
 *   home       { target, distance, yaw, pitch } 全景机位; 给 sphere (半径) 代替 distance, 就退到界面以外的空地正好装下这个球
 *   limits     [最近, 最远] 观察距离
 *   gateway    往里滚会走向哪个条目 (通往更小的尺度), 例如太阳系里的地球
 *   source     数据来源, 显示在状态栏
 *   pitch      [最低, 最高] 俯仰角
 *   spin       (dx, dy) => void 自定义右键旋转
 *   up         (机位) => { up: 朝上的方向, weight: 0 (还是 y 轴朝上) – 1, soft: 快要顺着它看时不再跟着转 }
 *   frame      { toView, toSky, sun } 赤道坐标 ↔ 画面坐标 (只管方向), 以及太阳在画面里的位置 (默认原点)。
 *              给了它, 与隔壁尺度之间就按同样的方向、同样的实际距离交接, 看起来是同一个镜头
 *   arriving   (link, from) => ({ yaw, pitch, distance }) 自定义怎么接手; from: 'smaller' | 'larger'
 *   leaving    (direction) => ({ … }) 离开时另外要交接的信息
 */
export function createSpaceView(options) {
  const { scale, home, limits, gateway, frame, source = '', pitch: pitchRange = [-1.45, 1.45] } = options;
  const info = scaleById(scale);
  document.title = `${info.name} · Earth Explorer`;
  document.body.classList.toggle('embed', EMBEDDED);

  // ── 页面骨架 ────────────────────────────────────────────
  const container = h('div', { id: 'view', role: 'application', 'aria-label': `${info.name}三维视图，拖动平移，右键旋转，滚轮缩放` });
  const hud = h('div', { id: 'hud' });
  const cardBox = h('article', { id: 'card', hidden: true });
  document.body.append(container, hud);
  if (!EMBEDDED) {
    document.body.append(
      h('header', { id: 'solo' }, h('a', { href: `./?scale=${scale}` }, '← Earth Explorer'), h('h1', {}, info.name), h('p', {}, info.sizeText)),
      h('p', { id: 'solo-source' }, source), cardBox,
    );
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x05060a);
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, limits[1] * 12);
  const labels = new LabelLayer(container);
  const perHeight = 2 * Math.tan((FOV * Math.PI) / 360); // 观察距离 × 它 = 画面高度

  let active = !EMBEDDED;
  let dirty = true;
  const invalidate = () => { dirty = true; };
  THREE.DefaultLoadingManager.onProgress = invalidate; // 贴图到了要补画一帧
  const tell = (type, payload) => { if (EMBEDDED) send(parent, type, payload); };

  // 界面占掉的边: 标签不画到下面去, 视图自己的控件也避开。blocked: 左上角说明文字之类的方块
  let insets = EMBEDDED ? { left: 12, top: 12, right: 12, bottom: 64 } : { left: 12, top: 12, right: 12, bottom: 76, blocked: [{ left: 0, top: 0, right: 200, bottom: 92 }] };
  function setInsets(value) {
    if (value) insets = value;
    for (const side of ['left', 'top', 'right', 'bottom']) document.documentElement.style.setProperty(`--inset-${side}`, `${insets[side]}px`);
    refit();
    invalidate();
  }
  let hudHeight = 0; // 视图自己的控件和图例
  new ResizeObserver(() => { hudHeight = hud.offsetHeight; refit(); invalidate(); }).observe(hud);

  // ── 相机 ────────────────────────────────────────────────
  const ORIGIN = new THREE.Vector3();
  const vector = (value) => (value.isVector3 ? value.clone() : new THREE.Vector3(...value));
  // 竖屏的水平视野窄得多, 退远一些才装得下同样宽的东西
  const fit = (distance) => Math.min(limits[1] * 0.95, distance * Math.max(1, 1.25 / camera.aspect));
  function roomFor(radius) {
    const { clientWidth: width, clientHeight: height } = container;
    const room = Math.min(width / 2 - Math.max(insets.left, insets.right), height / 2 - insets.top - 24, height / 2 - insets.bottom - hudHeight) - 10; // 像素
    const slope = (Math.max(80, room) / height) * perHeight;
    return Math.min(limits[1] * 0.95, radius * Math.sqrt(1 + slope ** -2));
  }
  const homePose = () => ({ target: vector(home.target || [0, 0, 0]), distance: home.sphere ? roomFor(home.sphere) : fit(home.distance), yaw: home.yaw, pitch: home.pitch });
  let now = null;   // 当前机位
  let goal = null;  // 手势想去的机位, now 平滑地追上去
  let trip = null;  // 正在进行的飞行
  let focused = null;
  let cardOpen = false;
  let shift = 0;    // 画面中心上移的比例: 手机上给资料卡让位
  const lag = new THREE.Vector3(); // 飞行半路被打断时, 注视点离目标还差的那一段: 接着平滑地补上, 不一下子跳过去

  const items = new Map();
  const positionOf = (item) => (typeof item.position === 'function' ? item.position() : item.position);
  const door = () => (gateway ? items.get(gateway) : null);

  // 还在“主路”上: 没有平移也没有聚焦别的东西。这时往里滚, 注视点从全景中心沿直线滑向 gateway, 往外滚原路退回
  let onRoad = true;
  function road(distance, out) {
    const start = homePose();
    const gate = door();
    if (!gate) return out.copy(start.target);
    const near = gate.nearest ?? limits[0];
    const t = Math.max(0, Math.min(1, (distance - near) / (start.distance - near)));
    return out.lerpVectors(positionOf(gate), start.target, t);
  }

  const nearLimit = () => (focused?.nearest ?? (onRoad ? door()?.nearest : null) ?? limits[0]);
  const clampDistance = (value) => Math.max(nearLimit(), Math.min(limits[1], value));
  const settle = () => { goal = { ...now, target: now.target.clone() }; };

  let homeDistance = 0; // 上一次算出来的全景距离
  /** 窗口大小、界面边距变了, 全景要退多远也就变了: 正停在全景, 或者正往全景飞的, 跟着改, 仍然刚好装得下 */
  function refit() {
    if (!now) return;
    const before = homeDistance;
    homeDistance = homePose().distance;
    if (homeDistance === before) return;
    if (trip?.homeward) trip.to.distance = homeDistance;
    else if (onRoad && !focused && !trip && Math.abs(now.distance / before - 1) < 0.01) { now.distance = homeDistance; settle(); }
  }
  const secondsFor = (length) => (reducedMotion() ? 0.001 : Math.max(0.7, Math.min(4.5, 0.6 + length * 0.27)));

  /** 飞到 pose。item: 目标是会动的东西, 边飞边追; alongRoad: 沿主路缩放; homeward: 目的地是全景 */
  function flyTo(pose, { item = null, alongRoad = false, homeward = false, seconds } = {}) {
    const from = { ...now, target: now.target.clone() };
    const to = { ...now, ...pose };
    to.yaw = nearestTurn(now.yaw, to.yaw);
    const gap = alongRoad ? 0 : from.target.distanceTo(item ? positionOf(item) : to.target);
    lag.set(0, 0, 0);
    trip = { from, to, item, alongRoad, homeward, t: 0, seconds: seconds ?? secondsFor(flight(from.distance, to.distance, gap).length) };
    invalidate();
  }

  const scratch = new THREE.Vector3();
  function advance(dt) {
    const wantShift = cardOpen && NARROW.matches && EMBEDDED ? 0.22 : 0;
    const shifting = Math.abs(wantShift - shift) > 0.0005;
    shift = shifting ? mix(shift, wantShift, 1 - Math.exp(-dt * 6)) : wantShift;
    if (trip) {
      trip.t = Math.min(1, trip.t + dt / trip.seconds);
      const e = smooth(trip.t);
      const end = trip.item ? positionOf(trip.item) : trip.to.target;
      const gap = trip.alongRoad ? 0 : trip.from.target.distanceTo(end);
      const { distance, moved } = flight(trip.from.distance, trip.to.distance, gap).at(e);
      now.distance = distance;
      if (trip.alongRoad) road(distance, now.target); else now.target.lerpVectors(trip.from.target, end, moved);
      now.yaw = mix(trip.from.yaw, trip.to.yaw, e);
      now.pitch = mix(trip.from.pitch, trip.to.pitch, e);
      if (trip.t >= 1) { trip = null; settle(); }
      return true;
    }
    const before = scratch.copy(now.target).sub(goal.target).length();
    const k = 1 - Math.exp(-dt * 14);
    const drift = Math.abs(Math.log(goal.distance / now.distance)) + Math.abs(goal.yaw - now.yaw) + Math.abs(goal.pitch - now.pitch) + before / now.distance;
    if (drift > 1e-5) {
      now.distance = Math.exp(mix(Math.log(now.distance), Math.log(goal.distance), k));
      now.yaw = mix(now.yaw, goal.yaw, k);
      now.pitch = mix(now.pitch, goal.pitch, k);
      now.target.lerp(goal.target, k);
    }
    const closing = Boolean(focused) && lag.lengthSq() > 0;
    if (focused) { // 跟着会动的目标走, 不滞后
      lag.multiplyScalar(Math.exp(-dt * 5));
      if (lag.length() < now.distance * 1e-4) lag.set(0, 0, 0);
      now.target.copy(positionOf(focused)).add(lag);
      goal.target.copy(now.target);
    } else if (onRoad) {
      road(goal.distance, goal.target);
      road(now.distance, now.target);
    }
    return shifting || closing || drift > 1e-5;
  }

  const UP = new THREE.Vector3(0, 1, 0);
  function placeCamera() {
    const { target, distance, yaw, pitch } = now;
    camera.position.set(
      target.x + distance * Math.sin(yaw) * Math.cos(pitch),
      target.y + distance * Math.sin(pitch),
      target.z + distance * Math.cos(yaw) * Math.cos(pitch),
    );
    camera.up.copy(UP);
    camera.lookAt(target);
    const lean = options.up?.(now); // 把画面转一转, 让它指定的方向朝上
    if (lean) {
      camera.updateMatrixWorld();
      const right = scratch.setFromMatrixColumn(camera.matrixWorld, 0).dot(lean.up), up = scratch.setFromMatrixColumn(camera.matrixWorld, 1).dot(lean.up);
      camera.rotateZ(Math.atan2(-right, up) * lean.weight * (lean.soft ? Math.min(1, Math.hypot(right, up) * 4) : 1));
    }
    camera.near = distance * 0.004;
    const width = container.clientWidth, height = container.clientHeight;
    if (shift) camera.setViewOffset(width, height, 0, shift * height, width, height);
    else if (camera.view) camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** 从 target 看过去的方向 → yaw、pitch */
  const anglesOf = (direction) => {
    const { x, y, z } = scratch.copy(direction).normalize();
    return { yaw: Math.atan2(x, z), pitch: Math.asin(Math.max(-1, Math.min(1, y))) };
  };

  // ── 与隔壁尺度交接镜头 ──────────────────────────────────
  /** 镜头朝哪边、离目标多远 (米)、目标在哪 (离太阳多少米), 都用赤道坐标说 */
  function handOver() {
    const toward = scratch.copy(camera.position).sub(now.target).normalize();
    const bearing = frame.toSky(toward);
    const at = now.target.clone().sub(frame.sun || ORIGIN).multiplyScalar(options.metres);
    return { toward: bearing, metres: now.distance * options.metres, at: frame.toSky(at) };
  }

  function takeOver({ toward, metres, at }) {
    const target = vector(frame.toView(at)).divideScalar(options.metres).add(frame.sun || ORIGIN);
    return { ...anglesOf(frame.toView(toward)), distance: Math.max(limits[0], Math.min(limits[1], metres / options.metres)), target };
  }

  // ── 手势 ────────────────────────────────────────────────
  function grab() { // 任何手动操作都打断飞行
    if (trip) {
      onRoad = trip.alongRoad;
      trip = null;
      if (focused) lag.copy(now.target).sub(positionOf(focused));
      settle();
    }
    tell('interact');
  }

  function pan(dx, dy) {
    const perPixel = (now.distance * perHeight) / container.clientHeight;
    if (focused) deselect();
    onRoad = false;
    const m = camera.matrixWorld.elements;
    goal.target.x += (-dx * m[0] + dy * m[4]) * perPixel;
    goal.target.y += (-dx * m[1] + dy * m[5]) * perPixel;
    goal.target.z += (-dx * m[2] + dy * m[6]) * perPixel;
    goal.target.clampLength(0, options.reach ?? limits[1]); // 别把自己拖到什么都看不见的地方
    now.target.copy(goal.target);
    invalidate();
  }

  function rotate(dx, dy) {
    if (options.spin) options.spin(dx, dy);
    else {
      // 画面转过的时候, 手指往哪边拖, 东西就往哪边走
      const m = camera.matrixWorld.elements, tilt = Math.hypot(m[1], m[5]);
      const [sin, cos] = tilt > 0.05 ? [m[1] / tilt, m[5] / tilt] : [0, 1];
      goal.yaw -= (dx * cos + dy * sin) * 0.005;
      goal.pitch = Math.max(pitchRange[0], Math.min(pitchRange[1], goal.pitch + (dy * cos - dx * sin) * 0.005));
    }
    invalidate();
  }

  /** span: 对数缩放量, 正数拉远 */
  function zoomBy(span) {
    goal.distance = clampDistance(goal.distance * Math.exp(span));
    invalidate();
  }

  const pointers = new Map();
  let press = null;
  let spread = 0;
  const middle = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  container.addEventListener('contextmenu', (event) => event.preventDefault());
  container.addEventListener('pointerdown', (event) => {
    grab();
    try { container.setPointerCapture(event.pointerId); } catch { /* 合成事件没有真正的指针 */ }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) press = { x: event.clientX, y: event.clientY, moved: false, at: performance.now(), touch: event.pointerType === 'touch' };
    if (pointers.size === 2) { press.moved = true; spread = middle().spread; }
  });
  container.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) { hover(event); return; }
    if (!press) return;
    const before = pointers.size === 2 ? middle() : null;
    const dx = event.clientX - last.x, dy = event.clientY - last.y;
    if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= CLICK_SLOP) return;
    press.moved = true;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    container.classList.add('dragging');
    if (before) { // 双指: 捏合缩放 + 平移
      const after = middle();
      if (spread && after.spread) zoomBy(Math.log(spread / after.spread));
      spread = after.spread;
      if (!focused && Math.hypot(after.x - before.x, after.y - before.y) > 0.5) pan(after.x - before.x, after.y - before.y);
    } else if (press.touch || event.buttons & 6 || event.shiftKey || event.ctrlKey) rotate(dx, dy);
    else pan(dx, dy);
  });
  const release = (event) => {
    if (!pointers.delete(event.pointerId)) return;
    spread = 0;
    if (pointers.size) return;
    container.classList.remove('dragging');
    if (press && !press.moved && event.type === 'pointerup' && event.button === 0 && performance.now() - press.at < 600) {
      const id = itemAt(event.clientX, event.clientY, press.touch ? 26 : 14);
      if (id) select(id); else if (focused || cardOpen) deselect();
    }
    press = null;
  };
  container.addEventListener('pointerup', release);
  container.addEventListener('pointercancel', release);
  container.addEventListener('wheel', (event) => {
    event.preventDefault();
    grab();
    zoomBy(wheelSpan(event));
  }, { passive: false });
  // 只有对着 gateway 滚到最近, 才算要进入更小的尺度; 贴着别的天体只是到头了
  const atDoor = () => Boolean(door()) && (focused?.id === gateway || (!focused && onRoad)) && goal.distance <= nearLimit() * 1.001;
  new SpanGesture(container, {
    atLimit: (direction) => (direction > 0 ? goal.distance >= limits[1] * 0.999 : atDoor()),
    onExit: (direction) => tell('exit', { direction, link: { ...(frame ? handOver() : {}), ...options.leaving?.(direction) } }),
  });

  // ── 条目: 标签、点选、资料卡 ────────────────────────────
  let projected = [];
  function project() {
    const width = container.clientWidth, height = container.clientHeight;
    const perUnit = height / perHeight;
    projected = [];
    for (const item of items.values()) {
      if (item.visible && !item.visible(now)) continue;
      scratch.copy(item.anchor ? item.anchor(now) : positionOf(item)).applyMatrix4(camera.matrixWorldInverse);
      if (scratch.z > -camera.near) continue;
      const depth = -scratch.z;
      const solid = item.radius ? (item.radius * perUnit) / depth : 0; // 真实大小, 像素
      const radius = Math.max((item.dot || 6) / 2, solid);
      scratch.applyMatrix4(camera.projectionMatrix);
      projected.push({ item, depth, x: ((scratch.x + 1) / 2) * width, y: ((1 - scratch.y) / 2) * height, radius, solid, gap: Math.min(radius, height) + 5 });
    }
    // 被近处的球挡住的, 名字也藏起来, 也点不到
    const globes = projected.filter(({ solid }) => solid > 12);
    if (globes.length) projected = projected.filter((it) => !globes.some((globe) => globe.item !== it.item && globe.depth < it.depth && Math.hypot(globe.x - it.x, globe.y - it.y) < globe.solid * 0.97 - it.solid));
  }

  function layoutLabels() {
    const bounds = { left: insets.left, top: insets.top, right: container.clientWidth - insets.right, bottom: container.clientHeight - insets.bottom - hudHeight };
    labels.layout(projected.filter(({ item }) => item.text), bounds, insets.blocked);
  }

  function itemAt(x, y, reach) {
    const labelled = labels.hit(x, y);
    if (labelled) return items.get(labelled)?.card ? labelled : null;
    let best = null;
    for (const { item, x: px, y: py, radius, depth } of projected) {
      if (!item.card) continue;
      const off = Math.max(0, Math.hypot(px - x, py - y) - radius);
      // 直接点在几个重叠的东西上时, 选离镜头近的那个
      if (off < reach && (!best || off < best.off || (off === best.off && depth < best.depth))) best = { off, depth, id: item.id };
    }
    return best?.id || null;
  }

  function hover(event) {
    if (event.pointerType !== 'mouse') return;
    const id = itemAt(event.clientX, event.clientY, 9);
    container.style.cursor = id ? 'pointer' : '';
    labels.mark('hot', id);
  }

  function select(id) {
    const item = items.get(id);
    if (!item) return;
    item.before?.();
    onRoad = false;
    focused = item;
    labels.mark('selected', id);
    const wanted = typeof item.view === 'function' ? item.view() : item.view ?? now.distance;
    const distance = Math.max(item.nearest ?? limits[0], Math.min(limits[1], fit(wanted)));
    flyTo({ distance, ...(item.angle?.() || {}) }, { item });
    showCard(item);
    options.onFocus?.(item);
  }

  function showCard(item) {
    if (!item.card) return;
    const { title, subtitle, text, facts, wiki, wikiLanguage, actions, related, note, links: more = [] } = item.card();
    const card = { title, subtitle, text, facts, note, actions, related, links: [...(wiki ? referenceLinks(wiki, title, wikiLanguage) : []), ...(more || [])] };
    cardOpen = true;
    document.body.classList.add('has-card');
    if (EMBEDDED) tell('card', { id: item.id, card });
    else {
      const links = (list) => list?.map(({ label, scale: to = scale, focus }) => ({
        label, run: () => { if (to === scale && items.has(focus)) select(focus); else location.href = `./?scale=${to}${focus ? `&focus=${focus}` : ''}`; },
      }));
      renderCard(cardBox, { ...card, actions: links(actions), related: links(related) }, () => deselect());
    }
  }

  /** quiet: 主页面自己发起的, 不用再告诉它 */
  function deselect(quiet = false) {
    const had = focused || cardOpen;
    if (trip?.item) { trip.to.target = positionOf(trip.item).clone(); trip.item = null; }
    focused = null;
    lag.set(0, 0, 0);
    cardOpen = false;
    document.body.classList.remove('has-card');
    cardBox.hidden = true;
    labels.mark('selected', null);
    options.onFocus?.(null);
    invalidate();
    if (had && !quiet) tell('uncard');
  }

  function goHome(seconds) {
    deselect(true);
    const alongRoad = scratch.copy(road(now.distance, new THREE.Vector3())).sub(now.target).length() < now.distance * 1e-3;
    onRoad = true;
    flyTo(homePose(), { alongRoad, homeward: true, seconds });
  }

  // ── 渲染循环: 有变化才画 ────────────────────────────────
  const frameTasks = [];
  const drawTasks = [];
  let last = 0;
  let reported = 0;
  let running = false;
  function draw() {
    placeCamera();
    for (const task of drawTasks) task(now, camera);
    project();
    layoutLabels();
    renderer.render(scene, camera);
  }
  // 显卡吃力时, 动的时候先画粗一点, 停下来再画清楚
  const pace = createPace();
  let level = 1, drawnAt = 0;
  function sharpness(value) {
    if (value === level) return;
    level = value;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * level);
    setViewport(container.clientWidth, container.clientHeight, renderer.getPixelRatio());
  }

  function loop(time) {
    if (!active) { running = false; return; }
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0, (time - last) / 1000));
    last = time;
    let changed = dirty;
    dirty = false;
    for (const task of frameTasks) changed = task(dt, now) || changed;
    changed = advance(dt) || changed;
    if (!changed) {
      if (drawnAt && time - drawnAt > 140) {
        drawnAt = 0;
        pace.rest();
        if (level < 1) { sharpness(1); draw(); }
      }
      return;
    }
    if (drawnAt) sharpness(pace.step(time - drawnAt));
    drawnAt = time;
    draw();
    if (Math.abs(now.distance / reported - 1) > 0.004) {
      reported = now.distance;
      const width = now.distance * perHeight * camera.aspect;
      tell('fov', { metres: typeof options.metres === 'function' ? options.metres(width, now) : width * options.metres });
    }
  }
  function start() {
    active = true;
    reported = 0;
    invalidate();
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(loop);
  }

  function resize() {
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height);
    setViewport(width, height, renderer.getPixelRatio());
    camera.aspect = width / height;
    refit();
    invalidate();
  }
  new ResizeObserver(() => { resize(); if (active && now) draw(); }).observe(container);
  renderer.domElement.addEventListener('webglcontextlost', (event) => event.preventDefault());
  renderer.domElement.addEventListener('webglcontextrestored', invalidate);
  document.addEventListener('visibilitychange', () => { last = performance.now(); invalidate(); });

  // ── 与主页面通信 ────────────────────────────────────────
  function enter({ from, focus, insets: edges, link }) {
    hudHeight = hud.offsetHeight;
    // 从更小的尺度出来: 先贴着“我们原来的世界”, 再退到全景; 从更大的尺度进来: 从远处落下
    setInsets(edges);
    labels.clear();
    resize();
    const start_ = homePose();
    const gate = door();
    deselect(true);
    trip = null;
    onRoad = true;
    now = start_;
    if (from === 'smaller' && gate) now.distance = gate.nearest ?? limits[0];
    else if (from === 'larger') now.distance = Math.min(limits[1], start_.distance * 3);
    const taken = (from && options.arriving?.(link || {}, from)) || (frame && link?.toward ? takeOver(link) : null);
    Object.assign(now, taken);
    if (!taken?.target) road(now.distance, now.target);
    settle();
    start();
    if (focus && items.has(focus)) select(focus);
    else goHome(from ? undefined : 0.001);
  }

  if (EMBEDDED) {
    receive((from) => (from === parent ? 'shell' : null), {
      enter,
      pause() { active = false; },
      insets({ insets: edges }) { setInsets(edges); },
      focus({ id, home: toHome }) {
        if (id && items.has(id)) select(id);
        else if (toHome) goHome(); else deselect(true);
      },
      zoom({ factor }) { grab(); zoomBy(Math.log(factor)); },
    });
  }
  addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || !SHELL_KEYS.has(event.key) || event.target.closest?.('input, select')) return;
    if (event.key === '/' || event.key.startsWith('Arrow')) event.preventDefault();
    if (EMBEDDED) tell('key', { key: event.key, held: event.repeat });
    else if (event.key === 'ArrowUp') zoomBy(-0.3);
    else if (event.key === 'ArrowDown') zoomBy(0.3);
    else if (event.key === '0') goHome();
    else if (event.key === 'Escape') deselect();
  });

  setInsets();
  resize();
  now = homePose();
  homeDistance = now.distance;
  settle();

  // ── 给各视图用的接口 ────────────────────────────────────
  return {
    THREE, scene, camera, renderer, hud, invalidate, container, select, goHome, anglesOf,
    get pose() { return now; },
    get focused() { return focused; },
    /** 每单位长度在 distance 处占多少像素 */
    pixelsPerUnit: (distance) => container.clientHeight / (perHeight * distance),

    /**
     * 登记一个能看见、能点的东西: { id, text, kind, priority, position, radius, dot, view, nearest, visible, angle, card }
     * anchor: 名字不写在 position 那里, 写在别处 (一整条带的名字写在带上); before: 飞过去之前要先做的事
     */
    add(item) { item.priority ??= 1; items.set(item.id, item); return item; },
    item: (id) => items.get(id),
    /** 每帧推进模拟, 返回 true 表示画面变了 */
    onFrame(task) { frameTasks.push(task); },
    /** 每次真正绘制之前, 按当前机位调整画面 */
    beforeDraw(task) { drawTasks.push(task); },

    /** 数据齐了 */
    ready(targets = []) {
      hudHeight = hud.offsetHeight;
      now = homePose();
      homeDistance = now.distance;
      road(now.distance, now.target);
      settle();
      draw(); // 先编译着色器、上传数据, 进来时就不卡
      tell('ready', { targets, source });
      window.spaceView = { get pose() { return now; }, items, select, goHome, get moving() { return Boolean(trip); } }; // 方便在控制台里试
      if (EMBEDDED) return;
      $('#solo').after(h('nav', { id: 'solo-targets' }, h('button', { type: 'button', onclick: () => goHome() }, '全景'),
        targets.map(({ id, label }) => h('button', { type: 'button', onclick: () => select(id) }, label))));
      start();
      const focus = new URLSearchParams(location.search).get('focus');
      if (focus && items.has(focus)) select(focus);
    },
  };
}

export async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}

/** 数据没加载出来、WebGL 不可用等意外都要给出说明, 而不是一片黑 */
export async function run(build) {
  try {
    await build();
  } catch (error) {
    console.error(error);
    if (EMBEDDED) send(parent, 'failed');
    document.body.append(h('div', { class: 'fatal' },
      h('p', {}, '这个视图没有打开成功。请检查网络后重试；如果一直这样，请换用支持 WebGL 的新版浏览器。'),
      h('button', { class: 'primary', type: 'button', onclick: () => location.reload() }, '重试')));
  }
}

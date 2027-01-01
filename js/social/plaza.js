// 广场的画面: 跟在小人身后的镜头、走路、别人的小人、头顶的名字和气泡、定位和留言的图钉
import { h } from '../dom.js';
import { Avatar } from './avatar.js';
import { metresBetween, walk } from './rules.js';

const { Cesium } = window;
const { Cartesian3, Cartographic, Matrix4, Math: { toRadians, toDegrees } } = Cesium;

const BODY = 320;                         // 小人多高, 米。要比山小、比影像的颗粒大, 两边才都看得清
const RANGE = { min: 900, start: 2400, max: 2.5e5 }; // 镜头离小人多远, 米
const PITCH = { min: 0.06, start: 0.3, max: 1.45 };  // 镜头往下俯多少, 弧度
const MODELS = 40;                        // 最多画多少个立体的小人, 其余的只有名字
const EMOTE_SECONDS = 3.2, BUBBLE_MS = 7000;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const turnTo = (from, to, share) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * share;

/** on: { moved(), pickPerson(id), pickPost(id), pickGround(点, 屏幕 x, y), mode('walk' | 'globe') } */
export function createPlaza(earth, container, on) {
  const { scene } = earth.widget, { camera, globe } = scene, { canvas } = scene;
  const controls = scene.screenSpaceCameraController;
  const tags = container.appendChild(h('div', { id: 'tags' }));
  const people = new Map(); // id → { id, name, look, lat, lon, heading, moving, pin, shown: 画面上的位置, … }
  const posts = new Map();
  const nodes = new Map();  // 图钉和名字: 键 → 元素
  const view = { mode: 'walk', heading: 0.35, pitch: PITCH.start, range: RANGE.start, shift: { x: 0, y: 0 } };
  let me = null, stick = { x: 0, y: 0 }, last = performance.now(), relationOf = () => null;
  const keys = new Set();
  let covered = []; // 名字、图钉和小人占住的地方, 城市的名字要让开

  const person = (data) => ({ ...data, shown: { lat: data.lat, lon: data.lon, heading: data.heading }, stride: 0, avatar: null, emote: null, bubble: null, ground: 0 });
  const wake = () => scene.requestRender();

  // ── 每一帧 ──────────────────────────────────────────────
  const spot = new Cartographic();
  /** 脚下的海拔。地形还没下载好时先用上一次的 */
  function groundAt(body) {
    const height = globe.getHeight(Cartographic.fromDegrees(body.shown.lon, body.shown.lat, 0, spot));
    if (height !== undefined) body.ground = Math.max(0, height);
    return body.ground;
  }
  const footing = (body) => Cartesian3.fromDegrees(body.shown.lon, body.shown.lat, groundAt(body));
  const sizeNow = () => BODY * clamp((view.mode === 'walk' ? view.range : camera.positionCartographic.height) / RANGE.start, 0.6, 110);

  function step(seconds) {
    const right = stick.x + (keys.has('d') || keys.has('arrowright')) - (keys.has('a') || keys.has('arrowleft'));
    const ahead = stick.y + (keys.has('w') || keys.has('arrowup')) - (keys.has('s') || keys.has('arrowdown'));
    const push = Math.min(1, Math.hypot(right, ahead)), going = view.mode === 'walk' && push > 0.08;
    const was = me.moving;
    me.moving = going;
    if (going) {
      me.emote = null;
      me.heading = turnTo(me.heading, view.heading + Math.atan2(right, ahead), 1 - Math.exp(-12 * seconds));
      Object.assign(me, walk(me, me.heading, push * view.range * 0.42 * seconds)); // 拉远了看, 步子也大, 一直拉远就能跨洲
      me.stride += seconds * 11 * (0.5 + push / 2);
    }
    Object.assign(me.shown, { lat: me.lat, lon: me.lon, heading: me.heading });
    if (going || was) on.moved();
    return going;
  }

  /** 别人的位置一秒来五次, 中间的自己补上, 看着才是走而不是跳 */
  function glide(body, seconds) {
    const { shown } = body, gap = metresBetween(shown, body);
    const share = gap > 3e5 ? 1 : 1 - Math.exp(-7 * seconds);
    const across = ((body.lon - shown.lon + 540) % 360) - 180;
    shown.lat += (body.lat - shown.lat) * share;
    shown.lon = ((shown.lon + across * share + 540) % 360) - 180;
    shown.heading = turnTo(shown.heading, body.heading, share);
    if (body.moving) body.stride += seconds * 11;
    return body.moving || gap > 2;
  }

  function aim() {
    const target = Cartesian3.fromDegrees(me.shown.lon, me.shown.lat, groundAt(me) + sizeNow() * 0.62);
    const frame = Cesium.Transforms.eastNorthUpToFixedFrame(target);
    // 背后是山坡时把镜头抬起来, 不要钻进土里
    for (let pitch = view.pitch; ; pitch += 0.06) {
      camera.lookAtTransform(frame, new Cesium.HeadingPitchRange(view.heading, -pitch, view.range));
      const { longitude, latitude, height } = camera.positionCartographic;
      const ground = globe.getHeight(new Cartographic(longitude, latitude)) ?? 0;
      if (height > ground + view.range * 0.05 || pitch >= PITCH.max) break;
    }
    camera.lookAtTransform(Matrix4.IDENTITY);
    // 进门的面板盖住了一半画面: 让小人站到没盖住的那一半去
    if (view.shift.y) camera.lookDown(Math.atan(Math.tan(camera.frustum.fovy / 2) * view.shift.y));
    if (view.shift.x) camera.lookRight(Math.atan(Math.tan(camera.frustum.fovy / 2) * camera.frustum.aspectRatio * view.shift.x));
  }

  const occluder = new Cesium.EllipsoidalOccluder(Cesium.Ellipsoid.WGS84), flat = new Cesium.Cartesian2();
  function onScreen(position) {
    if (!occluder.isPointVisible(position)) return null;
    const at = Cesium.SceneTransforms.worldToWindowCoordinates(scene, position, flat);
    return at && at.x > -40 && at.x < canvas.clientWidth + 40 && at.y > -20 && at.y < canvas.clientHeight + 60 ? { x: at.x, y: at.y } : null;
  }

  function draw() {
    occluder.cameraPosition = camera.positionWC;
    const size = sizeNow(), now = performance.now(), everyone = me ? [me, ...people.values()] : [];
    const far = Math.max(5e4, size * 110), wanted = [];
    for (const body of everyone) {
      body.foot = footing(body);
      body.away = Cartesian3.distance(body.foot, camera.positionWC);
    }
    const models = new Set([...everyone].sort((a, b) => (a === me ? -1 : b === me ? 1 : a.away - b.away)).filter(({ away }) => away < far).slice(0, MODELS));
    let lively = false;
    for (const body of everyone) {
      if (body.emote && now - body.emote.since > EMOTE_SECONDS * 1000) body.emote = null;
      if (models.has(body) && onScreen(body.foot)) {
        body.avatar ??= new Avatar(scene, body.look, body.id);
        body.avatar.dress(body.look);
        body.avatar.pose({ position: body.foot, heading: body.shown.heading, size, stride: body.moving ? body.stride : null, emote: body.emote && { name: body.emote.name, age: (now - body.emote.since) / 1000 } });
        lively ||= Boolean(body.emote);
      } else body.avatar?.hide();
      const head = Cartesian3.fromDegrees(body.shown.lon, body.shown.lat, body.ground + (models.has(body) ? size * 1.16 : 0));
      wanted.push({ key: `person-${body.id}`, at: onScreen(head), rank: body === me ? 0 : body.bubble ? 1 : 2, away: body.away, body: models.has(body) ? (size * 1.16 * canvas.clientHeight) / (2 * Math.tan(camera.frustum.fovy / 2) * body.away) : 0, make: () => personTag(body), fill: (node) => fillPerson(node, body) });
      if (body.pin && !(body === me && metresBetween(me, body.pin) < size * 2)) { // 就站在自己的定位上时不用再标
        const { lat, lon } = body.pin, foot = Cartesian3.fromDegrees(lon, lat, globe.getHeight(Cartographic.fromDegrees(lon, lat, 0, spot)) ?? 0);
        wanted.push({ key: `pin-${body.id}`, at: onScreen(foot), rank: body === me ? 1 : 3, away: Cartesian3.distance(foot, camera.positionWC), make: () => h('button', { type: 'button', class: 'tag flag', onclick: () => on.pickPerson(body.id) }), fill: (node) => fillPin(node, body) });
      }
    }
    for (const post of posts.values()) {
      const foot = Cartesian3.fromDegrees(post.lon, post.lat, globe.getHeight(Cartographic.fromDegrees(post.lon, post.lat, 0, spot)) ?? 0);
      wanted.push({ key: `post-${post.id}`, at: onScreen(foot), rank: 4, away: Cartesian3.distance(foot, camera.positionWC), make: () => h('button', { type: 'button', class: 'tag post', onclick: () => on.pickPost(post.id) }), fill: (node) => { node.textContent = post.text.length > 14 ? `${[...post.text].slice(0, 13).join('')}…` : post.text; } });
    }
    pinUp(wanted);
    return lively;
  }

  /** 名字和图钉挤在一起时, 只留要紧的那个, 旁边写上还叠着几个 */
  function pinUp(wanted) {
    const taken = [], kept = new Set();
    const before = covered;
    covered = [];
    for (const item of wanted.filter(({ at }) => at).sort((a, b) => a.rank - b.rank || a.away - b.away)) {
      const host = item.rank > 1 && taken.find(({ x, y }) => Math.abs(x - item.at.x) < 84 && Math.abs(y - item.at.y) < 24);
      if (host) { host.hidden += 1; continue; }
      if (taken.length >= 60) break;
      taken.push({ ...item.at, item, hidden: 0 });
    }
    for (const { x, y, item, hidden } of taken) {
      let node = nodes.get(item.key);
      if (!node) { node = item.make(); nodes.set(item.key, node); tags.append(node); }
      item.fill(node);
      const edge = canvas.clientWidth - 118; // 气泡最宽 220, 靠近屏幕边时往里挪, 不要切掉字
      node.style.setProperty('--nudge', `${(clamp(x, Math.min(118, edge), edge) - x).toFixed(0)}px`);
      if (hidden) node.dataset.more = `+${hidden}`; else delete node.dataset.more;
      node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      node.style.zIndex = String(10 - item.rank);
      kept.add(item.key);
      const half = 12 + node.textContent.length * 5;
      covered.push({ left: x - half, right: x + half, top: y - 28, bottom: y + (item.body ?? 0) });
    }
    // 城市的名字这一帧已经先排好了: 占住的地方变了, 就再画一帧让它们挪开
    if (covered.length !== before.length || covered.some((box, i) => Math.abs(box.left - before[i].left) + Math.abs(box.top - before[i].top) > 3)) requestAnimationFrame(wake);
    for (const [key, node] of nodes) if (!kept.has(key)) { node.remove(); nodes.delete(key); }
  }

  const personTag = (body) => h('button', { type: 'button', class: 'tag person', onclick: () => on.pickPerson(body.id) }, h('span', { class: 'bubble' }), h('b'));
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function fillPerson(node, body) {
    const [bubble, name] = node.children;
    bubble.hidden = !body.bubble || view.mode === 'globe'; // 看整个地球时名字挤在一起, 说的话会盖住别人
    setText(bubble, body.bubble?.text ?? '');
    setText(name, body === me ? `${body.name}（我）` : body.name);
    node.classList.toggle('me', body === me);
    node.classList.toggle('friend', relationOf(body.id) === 'friend');
  }
  function fillPin(node, body) {
    setText(node, body === me ? '我的定位' : `${body.name}的定位`);
    node.classList.toggle('me', body === me);
  }

  scene.preRender.addEventListener(() => { if (draw()) requestAnimationFrame(wake); });

  let sent = 0;
  function frame(time) {
    requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (time - last) / 1000);
    last = time;
    if (!me || document.hidden) return;
    let active = step(seconds);
    for (const body of people.values()) active = glide(body, seconds) || active;
    if (view.mode === 'walk' && (active || view.dirty || time - sent > 500)) { aim(); view.dirty = false; sent = time; } // 偶尔重新对准: 地形下载好以后, 脚下的高度会变
    if (active) wake();
  }
  requestAnimationFrame(frame);

  // ── 镜头 ────────────────────────────────────────────────
  const touch = () => { view.dirty = true; wake(); };
  function setMode(mode) {
    view.mode = mode;
    controls.enableInputs = mode === 'globe';
    controls.minimumZoomDistance = mode === 'globe' ? 2500 : 1; // 不然 Cesium 会把跟在小人身后的镜头顶到离地 2.5 公里
    keys.clear();
    if (mode === 'walk') {
      camera.cancelFlight();
      view.range = Math.min(view.range, 2e4);
      view.pitch = PITCH.start;
    }
    touch();
    on.mode(mode);
  }
  function zoomBy(factor) {
    view.range = clamp(view.range * factor, RANGE.min, RANGE.max);
    if (view.range >= RANGE.max) { setMode('globe'); view.range = RANGE.start; return; } // 一直拉远, 就到了整个地球
    touch();
  }

  const fingers = new Map();
  let pinch = 0;
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (event) => {
    document.activeElement?.blur?.();
    if (view.mode !== 'walk') return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) pinch = spread();
  });
  canvas.addEventListener('pointermove', (event) => {
    const finger = fingers.get(event.pointerId);
    if (!finger || view.mode !== 'walk') return;
    const dx = event.clientX - finger.x, dy = event.clientY - finger.y;
    Object.assign(finger, { x: event.clientX, y: event.clientY });
    if (fingers.size === 1) {
      view.heading -= dx * 0.006;
      view.pitch = clamp(view.pitch + dy * 0.005, PITCH.min, PITCH.max);
      touch();
    } else if (fingers.size === 2) {
      const now = spread();
      if (now > 0 && pinch > 0) zoomBy(pinch / now);
      pinch = now;
    }
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (event) => { fingers.delete(event.pointerId); if (fingers.size === 2) pinch = spread(); });
  canvas.addEventListener('wheel', (event) => {
    if (view.mode !== 'walk') return;
    event.preventDefault();
    zoomBy(Math.exp(clamp(event.deltaY * (event.deltaMode ? 30 : 1), -240, 240) * 0.0016));
  }, { passive: false });

  addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, dialog')) return;
    const key = event.key.toLowerCase();
    if (/^(w|a|s|d|arrow(up|down|left|right))$/.test(key) && view.mode === 'walk') { keys.add(key); event.preventDefault(); }
  });
  addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  new Cesium.ScreenSpaceEventHandler(canvas).setInputAction(({ position }) => {
    if (!me) return;
    const owner = scene.pick(position, 12, 12)?.id?.avatar;
    if (owner) { on.pickPerson(owner); return; }
    const hit = globe.pick(camera.getPickRay(position), scene);
    if (!hit) return;
    const { latitude, longitude } = Cartographic.fromCartesian(hit);
    on.pickGround({ lat: toDegrees(latitude), lon: toDegrees(longitude) }, position.x, position.y);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  return {
    people, posts, view, setMode, touch,
    get me() { return me; },
    get covered() { return covered; },
    set stick(value) { stick = value; },
    set relationOf(fn) { relationOf = fn; },
    enter(data) { me?.avatar?.remove(); me = person(data); setMode('walk'); },
    upsert(data) {
      const body = people.get(data.id);
      if (body) Object.assign(body, data); else people.set(data.id, person(data));
      wake();
    },
    drop(id) { people.get(id)?.avatar?.remove(); people.delete(id); wake(); },
    clear() { for (const id of [...people.keys()]) this.drop(id); posts.clear(); },
    emote(id, name) {
      const body = id === me?.id ? me : people.get(id);
      if (!body) return;
      body.emote = { name, since: performance.now() };
      if (name === 'heart') this.bubble(id, '❤️', EMOTE_SECONDS * 1000);
      wake();
    },
    bubble(id, text, ms = BUBBLE_MS) {
      const body = id === me?.id ? me : people.get(id);
      if (!body) return;
      const bubble = body.bubble = { text };
      setTimeout(() => { if (body.bubble === bubble) { body.bubble = null; wake(); } }, ms);
      wake();
    },
    /** 一下子到那里, 镜头也跟过去 */
    teleport({ lat, lon }, { heading, ground } = {}) {
      Object.assign(me, { lat, lon, moving: false });
      Object.assign(me.shown, { lat, lon });
      me.ground = ground ?? 0;
      if (heading !== undefined) view.heading = toRadians(heading);
      view.range = Math.min(view.range, 6000);
      setMode('walk');
      on.moved();
    },
    overview(point) {
      setMode('globe');
      earth.flyTo(point ?? { ...earth.home(), lat: clamp(me.lat, -50, 50), lon: me.lon });
    },
  };
}

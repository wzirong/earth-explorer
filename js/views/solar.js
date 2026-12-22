// 太阳系: 大小、距离、位置、朝向全部按真实比例。1 单位 = 1 天文单位
import { AU_KM, POSITIONS_VALID, bodyFrame, facing, orbitPath, orbitPhase, planetPosition, spinRate, toEcliptic } from '../astro.js';
import { createBelts } from '../belts.js';
import { MINOR, MOONS, PROBES, REGIONS, SOLAR } from '../catalog.js';
import { h } from '../dom.js';
import { eclipseCard } from '../eclipse-card.js';
import { MAX_SHADOWS, createAtmosphere, createGlobe } from '../globe.js';
import { apparentSize, cesiumHalfFov, distanceForSize, homeDistance } from '../globe-handover.js';
import { LOOKS, RINGLETS } from '../looks.js';
import { loadModel } from '../model.js';
import { moonFrame, moonPosition, nextEclipse, satelliteDistance, satelliteFrame, satellitePeriod, satellitePosition } from '../moons.js';
import { createRinglets, createSaturnRings } from '../rings.js';
import { AU, formatLength } from '../scales.js';
import { bodyPosition, ellipse, ellipsePhase, elementsOn, parkerElements, parkerPosition, pathPosition, pathSoFar, webbPosition } from '../small-bodies.js';
import { createSpaceView, loadJson, run } from '../space-view.js';
import { createCorona, createSun } from '../sun.js';
import { SPOTS_URL, todaysSpots } from '../sunspots.js';
import { dots, fromEcliptic, rgb, ribbon, starfield } from '../view-kit.js';
import { createWardrobe } from '../wardrobe.js';

const { THREE } = window;
const { smoothstep } = THREE.MathUtils;
const HALF_FOV = (25 * Math.PI) / 180;
const LIGHT_SECONDS_PER_AU = 499.004784;
const DAY = 86400;
const COARSE = matchMedia('(pointer: coarse)').matches;

const DOTS = { sun: 11, jupiter: 8, saturn: 7.5, uranus: 6.5, neptune: 6.5, earth: 6.5, venus: 6, mars: 5.5, mercury: 5, pluto: 4.5, moon: 4 };
const PRIORITY = { sun: 20, earth: 15, jupiter: 14, saturn: 13, neptune: 12, uranus: 11, mars: 10, venus: 9, mercury: 8, pluto: 7, moon: 6, voyager1: 5.5 };
// 大红斑相对木星磁场自转 (贴图的经度) 每天往西漂 0.31°。贴图拍于 2025-12-11
const RED_SPOT = { epoch: Date.UTC(2025, 11, 11, 7, 31), drift: 0.3075 };
const SPEEDS = [
  { label: '实时', rate: 1 }, { label: '10 分钟', rate: 600 }, { label: '1 小时', rate: 3600 }, { label: '1 天', rate: DAY }, { label: '10 天', rate: 10 * DAY }, { label: '100 天', rate: 100 * DAY },
];
const fraction = (value) => value - Math.floor(value);

run(async () => {
  let date = new Date();
  let rate = 1;
  let live = true;    // 钟走的就是现在, 而不是用户另外选的某个时刻
  let stopAt = null;  // 快进到这一刻自动停下
  let small = null;   // 小天体和探测器的数据

  // ── 名单 ────────────────────────────────────────────────
  const bodies = new Map();
  function enlist(entry, type) {
    const look = LOOKS[entry.id] || {};
    const { equator = entry.radius, pole = equator, axes = [1, pole / equator, 1] } = look;
    const parent = entry.parent ?? (entry.id === 'moon' ? 'earth' : null);
    bodies.set(entry.id, {
      ...entry, type: parent ? 'moon' : entry.id === 'sun' ? 'sun' : type, parent, look, has: look.has || {}, axes, index: bodies.size,
      size: equator / AU_KM, at: new THREE.Vector3(), here: type === 'planet' || type === 'moon', // here: 这个日期它在不在 (探测器发射以前没有)
      dot: DOTS[entry.id] ?? (type === 'probe' ? 3.6 : entry.radius > 600 ? 3.6 : entry.radius > 150 ? 3 : 2.6),
      period: parent ? (entry.id === 'moon' ? 27.32166 : satellitePeriod(entry.id)) : null,
      reach: parent ? (entry.id === 'moon' ? 384400 / AU_KM : satelliteDistance(entry.id)) : null, // 离所绕的行星多远
      local: null, turn: null, clock: null, prominence: 1,
    });
  }
  SOLAR.forEach((entry) => enlist(entry, 'planet'));
  MOONS.forEach((entry) => enlist(entry, 'moon'));
  MINOR.forEach((entry) => enlist(entry, 'minor'));
  PROBES.forEach((entry) => enlist(entry, 'probe'));
  const all = [...bodies.values()];
  const moonsOf = (id) => all.filter((body) => body.parent === id);
  for (const body of all) { // 可能互相投影的: 同一颗行星和它的卫星, 大的在前
    body.kin = (body.parent ? [bodies.get(body.parent), ...moonsOf(body.parent).filter((other) => other !== body)] : moonsOf(body.id)).sort((a, b) => b.size - a.size);
  }
  const [sun, earth, moon, saturn, jupiter] = ['sun', 'earth', 'moon', 'saturn', 'jupiter'].map((id) => bodies.get(id));

  // ── 画面 ────────────────────────────────────────────────
  const earthNearest = () => {
    const aspect = innerWidth / innerHeight;
    return earth.size * distanceForSize(apparentSize(homeDistance(aspect), cesiumHalfFov(aspect)), HALF_FOV);
  };
  const north = new THREE.Vector3();
  const view = createSpaceView({
    scale: 'solar', metres: AU, limits: [1e-5, 420], reach: 200, gateway: 'earth',
    home: { target: [0, 0, 0], distance: 72, yaw: 0.5, pitch: 0.55 },
    source: '位置按 NASA JPL 轨道根数和 Horizons 星历计算，天体大小与距离同一比例。贴图 NASA / USGS / STScI、Solar System Scope（CC BY 4.0）',
    // 贴近地球时画面的“上”转到地轴方向, 与地球视图一致; 退远后回到黄道面
    up({ target, distance: d }) {
      const near = target.distanceTo(earth.at) < d ? 1 - smoothstep(Math.log(d / earth.size), 2.2, 5) : 0;
      return near ? north.set(0, 1, 0).lerp(fromEcliptic(bodyFrame('earth', date).pole), near).normalize() : null;
    },
    arriving({ globe }, from) { // 接着地球视图画: 时间拨回现在, 朝着我们的是同一面
      setTime(new Date(), 1);
      if (!globe || from !== 'smaller') return null;
      const { prime, east, pole } = bodyFrame('earth', date);
      const lat = (globe.lat * Math.PI) / 180, lon = (globe.lon * Math.PI) / 180;
      const mix = (axis) => Math.cos(lat) * (Math.cos(lon) * prime[axis] + Math.sin(lon) * east[axis]) + Math.sin(lat) * pole[axis];
      return {
        ...view.anglesOf(fromEcliptic({ x: mix('x'), y: mix('y'), z: mix('z') })),
        distance: earth.size * distanceForSize(globe.size, HALF_FOV),
      };
    },
    leaving(direction) {
      if (direction > 0) return null;
      const { x, y, z } = view.camera.position.clone().sub(earth.at);
      return { globe: facing(bodyFrame('earth', date), { x, y: -z, z: y }) };
    },
    onFocus: () => { paintReadout(); aimLine(); },
  });
  const { scene } = view;

  // ── 天体 ────────────────────────────────────────────────
  scene.add(new THREE.PointLight(0xffffff, Math.PI * 1.12, 0, 0), new THREE.AmbientLight(0xffffff, 0.07)); // 只照亮三维模型, 球面自己算光
  const markers = dots(all.length);
  scene.add(markers);
  const wardrobe = createWardrobe({ coarse: COARSE, onChange: view.invalidate });
  view.renderer.domElement.addEventListener('webglcontextrestored', () => wardrobe.reset());

  const corona = createCorona();
  for (const body of all) {
    const { look } = body;
    body.group = new THREE.Group();
    body.group.scale.setScalar(body.size);
    body.group.visible = false;
    body.globe = body === sun ? createSun() : createGlobe({
      colour: new THREE.Color(...rgb(look.surface ?? body.color)).convertSRGBToLinear().toArray(), axes: body.axes, lunar: look.lunar, limb: look.limb,
      kind: { earth: 'earth', saturn: 'rings', moon: 'copper' }[body.id],
    });
    if (look.air) body.air = createAtmosphere(look.air);
    if (RINGLETS[body.id]) body.ringlets = createRinglets(RINGLETS[body.id], body.size * AU_KM, body.color);
    body.group.add(...[body.globe, body.air, body.ringlets].filter(Boolean));
    scene.add(body.group);
  }
  sun.group.add(corona);
  const saturnRings = createSaturnRings(saturn.globe, LOOKS.saturn.equator, saturn.axes[1]);
  saturn.group.add(saturnRings);

  async function fetchModel(body) { // 走近了才下载; 下载好之前先用一个球代替
    if (body.modelling) return;
    body.modelling = true;
    try {
      body.model = await loadModel(`models/${body.look.model}.glb`, body.look.fill);
      body.group.add(body.model);
      body.globe.visible = false;
      view.invalidate();
    } catch (error) {
      console.warn(error);
      setTimeout(() => { body.modelling = false; }, 20000);
    }
  }

  // 太阳黑子: NOAA 每天观测的真实位置。拿不到就不画
  let spots = null;
  async function findSpots() {
    if (spots) return;
    spots = { list: [], at: new Date() };
    try {
      spots.list = todaysSpots(await (await fetch(SPOTS_URL, { signal: AbortSignal.timeout?.(12000) })).json());
      view.invalidate();
    } catch (error) { console.warn('太阳黑子没有取到', error); }
  }
  function paintSpots() { // 黑子只存在几天到几周, 换了日期就不该还在
    const showing = spots && Math.abs(date - spots.at) < 7 * DAY * 1000 ? spots.list : [];
    sun.globe.uniforms.spots.value.forEach((slot, i) => {
      if (!showing[i]) { slot.set(0, 0, 0, 0); return; }
      const lat = THREE.MathUtils.degToRad(showing[i].lat), lon = THREE.MathUtils.degToRad(showing[i].lon);
      slot.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon), showing[i].radius);
    });
  }

  // ── 轨道 ────────────────────────────────────────────────
  const orbits = new Map();
  let orbitsFor = null;
  function buildOrbits() { // 椭圆本身也在缓慢变化, 跨了十年以上就重算
    if (orbitsFor && Math.abs(date - orbitsFor) < 10 * 365.25 * DAY * 1000) return;
    orbitsFor = date;
    for (const body of all) {
      if (body.type !== 'planet') continue;
      const path = orbitPath(body.id, date, 512).map(fromEcliptic);
      if (orbits.has(body.id)) orbits.get(body.id).setPoints(path);
      else {
        const line = ribbon(path, { colour: body === earth ? '#4fc3f7' : body.color, opacity: body.id === 'pluto' ? 0.45 : 0.62, width: 1.3, trail: 1 });
        orbits.set(body.id, line);
        scene.add(line);
      }
    }
  }

  const relative = (body, when) => (body === moon ? moonPosition(when) : satellitePosition(body.id, when));
  /** 卫星过去这一圈走过的路。走进那颗行星的地盘才画 */
  function drawMoonLine(body, camera, d, across) {
    const wide = body.reach * view.pixelsPerUnit(camera.position.distanceTo(bodies.get(body.parent).at)); // 轨道半径在屏幕上有多少像素
    const shown = smoothstep(wide, 20, 48) * smoothstep(d / body.reach, 0.03, 0.12) * (1 - smoothstep(across, 40, 110)); // 贴近了, 它自己的轨道线就碍事了
    if (shown < 0.01) { if (body.line) body.line.visible = false; return; }
    const when = body.clock ?? date, turn = body.period * DAY * 1000;
    // 月球的轨道每个月都不太一样, 要勤着点重画; 其他的隔几圈重画一次就行
    if (!body.lineAt || Math.abs(when - body.lineAt) > turn * (body === moon ? 0.007 : 3)) {
      body.lineAt = when;
      const path = Array.from({ length: 129 }, (_, i) => fromEcliptic(relative(body, new Date(when - ((128 - i) / 128) * turn))));
      if (body.line) body.line.setPoints(path);
      else { body.line = ribbon(path, { colour: body.color, opacity: 0.55, width: 1.2, trail: 1 }); scene.add(body.line); }
    }
    body.line.setHead(Math.min(0.9999, fraction((when - body.lineAt) / turn) || 0.9999));
    body.line.position.copy(bodies.get(body.parent).at);
    body.line.fade(shown);
  }

  // 小天体的椭圆、探测器走过的路, 只在选中它的时候画
  let aimed = null;
  function aimLine() {
    const body = bodies.get(view.focused?.id);
    if (aimed && aimed.body !== body) { scene.remove(aimed.line); aimed.line.geometry.dispose(); aimed.line.material.dispose(); aimed = null; }
    if (!body || !['minor', 'probe'].includes(body.type) || body.id === 'webb' || !body.here) return;
    const orbit = small.bodies[body.id] ? elementsOn(small.bodies[body.id], small.step, date) : body.id === 'parker' ? parkerElements(small.parker, date) : null;
    const path = small.paths[body.id];
    if (!aimed || Math.abs(date - aimed.at) > (orbit ? 200 : 0.5) * DAY * 1000) {
      const points = (orbit ? ellipse(orbit, 720) : pathSoFar(path, date, 420)).map(fromEcliptic);
      if (aimed) aimed.line.setPoints(points);
      else { aimed = { body, line: ribbon(points, { colour: body.color, opacity: 0.7, width: 1.4, trail: orbit ? 1 : 0 }) }; scene.add(aimed.line); }
      aimed.at = date;
    }
    if (orbit) aimed.line.setHead(ellipsePhase(orbit));
  }

  // ── 每一刻的位置 ────────────────────────────────────────
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4();
  function locate(body) {
    const { id, type } = body;
    if (type === 'planet') return planetPosition(id, date);
    if (!small) return null;
    if (small.bodies[id]) return bodyPosition(small.bodies[id], small.step, date);
    if (small.paths[id]) return pathPosition(small.paths[id], date);
    return id === 'webb' ? webbPosition(small.webb, date, planetPosition('earth', date)) : parkerPosition(small.parker, date);
  }

  function place(elapsed = 0) {
    buildOrbits();
    const days = rate / DAY; // 每秒过去几天
    for (const body of all) {
      if (body.type === 'sun') { body.turn = null; continue; }
      if (body.type === 'moon') {
        // 快进时内侧的卫星一秒能转好几圈, 只会闪成一片: 封顶每秒大半圈, 慢下来就回到真实位置
        body.clock = days / body.period > 0.6 ? new Date((body.clock ?? date).getTime() + 0.6 * body.period * DAY * 1000 * elapsed) : null;
        body.local = relative(body, body.clock ?? date);
        body.at.copy(fromEcliptic(body.local)).add(bodies.get(body.parent).at);
        continue;
      }
      const at = locate(body);
      body.here = Boolean(at);
      if (at) body.at.copy(fromEcliptic(at));
      if (body.type === 'probe' || !body.here) continue;
      // 自转也一样, 封顶每秒一圈
      const perSecond = spinRate(body.id) * days || 0;
      body.turn = Math.abs(perSecond) > 360 ? (body.turn ?? 0) + Math.sign(perSecond) * 360 * elapsed : null;
      orbits.get(body.id)?.setHead(orbitPhase(body.id, date));
    }
    jupiter.globe.uniforms.mapShift.value = fraction((((date - RED_SPOT.epoch) / 86400000) * RED_SPOT.drift) / 360);
    paintSpots();
    if (aimed) aimLine();
    belts?.setDays(date / 86400000 + 2440587.5 - small.epoch);
  }

  function orient(body) {
    if (body.look.aim) { // 探测器: 天线朝着地球, 或者隔热盾朝着太阳
      Y.copy(body.look.aim === 'earth' ? earth.at : sun.at).sub(body.at).normalize();
      if (body.look.aim === 'dark') Y.negate();
      X.set(0, 1, 0).addScaledVector(Y, -Y.y).normalize(); // 绕着这根轴转多少都行, 取一个让韦布的镜面朝向侧面的
      Z.copy(X).cross(Y);
    } else {
      const frame = body === moon ? moonFrame(body.clock ?? date)
        : body.type === 'moon' ? satelliteFrame(body.id, body.local, bodyFrame(body.parent, date).pole) : bodyFrame(body.id, date, body.turn);
      X.copy(fromEcliptic(frame.prime)); Y.copy(fromEcliptic(frame.pole)); Z.copy(fromEcliptic(frame.east)).negate();
    }
    body.group.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
    body.group.position.copy(body.at);
  }

  // 谁挡在 body 和太阳中间, 把影子投过来了
  const gap = new THREE.Vector3(), inverse = new THREE.Quaternion();
  function castShadows(body, slots) {
    let count = 0;
    const far = body.at.length(), sunAngle = sun.size / far;
    for (const other of body.kin) {
      const ahead = -gap.copy(other.at).sub(body.at).dot(body.at) / far;
      if (ahead <= 0) continue;
      const miss = Math.sqrt(Math.max(0, gap.lengthSq() - ahead * ahead));
      if (miss > body.size + other.size + ahead * sunAngle || count >= MAX_SHADOWS) continue;
      gap.applyQuaternion(inverse).divideScalar(body.size);
      slots[count++].set(gap.x, gap.y, gap.z, other.size / body.size);
    }
    for (; count < MAX_SHADOWS; count++) slots[count].set(0, 0, 0, 0);
  }

  // ── 每次绘制之前 ────────────────────────────────────────
  /** 该不该显示它的点和名字, 0–1: 卫星要走进那颗行星的地盘, 小天体要离得不远不近 */
  function prominence(body, near, wide, remote) {
    if (body === view.focused?.body) return 1;
    if (body.type === 'moon') return smoothstep(body.reach * near, 15, 30);
    if (body.type === 'minor' || body.type === 'probe') return smoothstep(body.at.length() * wide, 45, 80) * (1 - smoothstep(remote, 12, 25));
    return 1;
  }

  let belts = null;
  view.beforeDraw(({ distance: d }, camera) => {
    const ratio = view.renderer.getPixelRatio();
    const wide = view.pixelsPerUnit(d); // 注视点那里, 1 天文单位有多少像素
    for (const body of all) {
      const away = camera.position.distanceTo(body.at);
      const near = view.pixelsPerUnit(away);
      const across = 2 * body.size * near; // 真实大小在屏幕上有多少像素
      body.prominence = body.here ? prominence(body, near, wide, away / d) : 0;
      markers.set(body.index, body.at, body.color, body.dot, body.prominence * (1 - smoothstep(across, body.dot * 0.5, body.dot * 1.05)));
      body.group.visible = body.here && across > body.dot * 0.35;
      if (body.type === 'moon') drawMoonLine(body, camera, d, across);
      if (!body.group.visible) continue;
      orient(body);
      const { uniforms } = body.globe;
      // 地球视图里没有云。从那边穿过来时先不画, 退远一点云才浮出来, 两边就接得上
      if (body === earth) uniforms.cloudy.value = uniforms.layered.value * smoothstep(away / earthNearest(), 1.03, 1.45);
      inverse.copy(body.group.quaternion).invert();
      uniforms.eye.value.copy(camera.position).sub(body.at).applyQuaternion(inverse).divideScalar(body.size);
      if (body === sun) {
        uniforms.pixel.value = 2 / (across * ratio);
        if (across > 40) findSpots();
        continue;
      }
      if (body.look.model && across > 5) fetchModel(body);
      if (body.has.map) wardrobe.dress(body, across * ratio);
      body.ringlets?.fade(smoothstep(across, 30, 90));
      body.globe.refine(across);
      uniforms.sun.value.copy(body.at).negate().normalize().applyQuaternion(inverse);
      uniforms.sunRadius.value = sun.size / body.at.length();
      castShadows(body, uniforms.shadows.value);
      if (body.air) {
        body.air.visible = across > 24;
        for (const name of ['sun', 'sunRadius', 'eye', 'shadows']) body.air.uniforms[name].value = uniforms[name].value;
      }
    }
    markers.changed();
    for (const [id, line] of orbits) { // 贴近一颗行星时, 横穿画面的轨道线就碍事了
      line.fade(smoothstep(Math.log10(d / bodies.get(id).at.length()), -2.4, -1.3));
    }
    if (aimed) aimed.line.fade(smoothstep(Math.log10(d / Math.max(0.5, aimed.body.at.length())), -4, -2.6));
    // 日冕只比光球大一圈; 太阳缩成一个点时, 按那个点的大小画
    const sunAcross = 2 * sun.size * view.pixelsPerUnit(camera.position.length());
    corona.scale.setScalar(3 * Math.max(1, (DOTS.sun * 0.9) / sunAcross));
    corona.fade(smoothstep(sunAcross, DOTS.sun * 0.35, DOTS.sun));
    // 每条带从看得出形状开始显示, 钻到里面去以后淡掉
    const band = (radius, from, to, strength) => strength * smoothstep(radius * wide, from, from * 2.5) * (1 - smoothstep(radius * wide, to, to * 4));
    belts?.fade([band(2.7, 45, 4000, 0.6), band(5.2, 60, 5000, 0.62), band(44, 90, 14000, 0.62), band(1.3, 90, 4000, 0.45)]);
  });

  // ── 点得到的东西 ────────────────────────────────────────
  /** 站在能看到大半个受光面的一侧 */
  function sunlitSide(body) {
    if (body === sun) return null;
    const sunward = body.at.clone().negate();
    const { yaw } = view.anglesOf(sunward);
    if (body.id === 'webb') return { yaw: yaw - 1.9, pitch: 0.3 }; // 从侧面看, 正对着太阳只看得见遮阳板
    if (body !== saturn) return { yaw: yaw + 0.75, pitch: 0.2 };
    const pole = fromEcliptic(bodyFrame('saturn', date).pole); // 土星: 站到光环被照亮的那一面
    return { yaw: yaw + 0.75, pitch: sunward.dot(pole) > 0 ? 0.42 : -0.42 };
  }
  const jump = ({ id, name }) => ({ label: name, focus: id });

  function bodyCard(body) {
    const { id } = body;
    return {
      title: body.name, subtitle: `${body.kind} · ${body.en}`, text: body.text, facts: body.facts, wiki: body.wiki,
      note: id === 'pluto' ? '贴图是 NASA 新视野号 2015 年拍的。当时南半球正值极夜，没有拍到，图上用周围的颜色抹平。'
        : id === 'uranus' || id === 'neptune' ? '颜色按 2024 年重新校准的结果。旅行者号照片里的深蓝色是加强过反差的，肉眼看这两颗行星其实差不多。'
          : id === 'earth' ? '云是 2026 年秋分那天的真实云图。' : body.note,
      related: (body.parent ? [bodies.get(body.parent), ...moonsOf(body.parent).filter((other) => other !== body)] : moonsOf(id)).map(jump),
      actions: id === 'earth' ? [{ label: '回到地球', scale: 'earth' }, { label: '下一次日食', focus: 'solar-eclipse' }]
        : id === 'moon' ? [{ label: '下一次月食', focus: 'lunar-eclipse' }]
          : id === 'sun' ? [{ label: '看它在银河系的位置', scale: 'galaxy', focus: 'sun' }]
            : VISITS[body.parent] ? [{ label: `回到 ${VISITS[body.parent].getFullYear()} 年，看旅行者 2 号拍到的那一面`, focus: `${id}-visit` }] : null,
    };
  }

  // 天王星和海王星的卫星只被旅行者 2 号拍过一次; 现在朝着太阳的, 正好是当时没拍到的那一面
  const VISITS = { uranus: new Date('1986-01-24T18:00:00Z'), neptune: new Date('1989-08-25T04:00:00Z') };

  for (const body of all) {
    const { id, size, type } = body;
    const item = {
      id, body, text: body.name, kind: type === 'sun' ? 'sun' : body === earth ? 'here' : type === 'planet' ? '' : type, dot: body.dot,
      priority: PRIORITY[id] ?? (type === 'probe' ? 4.5 : type === 'minor' ? (body.radius > 400 ? 4 : 3) : 3 + body.radius / 3000),
      position: body.at, radius: size,
      get nearest() { return body === earth ? earthNearest() : size * (body.look.model ? 3 : 1.7); },
      view: () => (body === earth ? Math.max(earthNearest() * 1.05, size * 6) : size * (body === saturn ? 8.5 : body.look.model ? 8 : 6)),
      visible: type === 'planet' || type === 'sun' ? null : () => body.prominence > 0.5,
      before() { if (type !== 'planet' && type !== 'moon' && !(small && locate(body))) setTime(new Date(), 1); }, // 那时候它还没发射
      angle: () => sunlitSide(body), card: () => bodyCard(body),
    };
    view.add(item);
    const visit = VISITS[body.parent];
    if (visit) view.add({ ...item, get nearest() { return item.nearest; }, id: `${id}-visit`, text: null, before() { setTime(visit, 1); } });
  }

  // 整片区域: 名字写在带子上, 飞过去看的是整条带
  const onRing = (radius) => (pose) => new THREE.Vector3(radius * Math.sin(pose.yaw + 0.95), 0, radius * Math.cos(pose.yaw + 0.95));
  const trojans = new THREE.Vector3();
  const REGION = {
    belt: { radius: 2.75, distance: 9.5 }, kuiper: { radius: 43, distance: 125 }, trojans: { radius: 5.2, distance: 17 },
  };
  for (const region of REGIONS) {
    const { radius, distance } = REGION[region.id];
    view.add({
      id: region.id, text: region.name, kind: 'region', priority: 2, position: sun.at, centred: region.id !== 'trojans',
      // 跑在木星前面 60° 的那一群
      anchor: region.id === 'trojans' ? () => trojans.copy(jupiter.at).applyAxisAngle(north.set(0, 1, 0), Math.PI / 3) : onRing(radius),
      visible: () => Boolean(belts) && radius * view.pixelsPerUnit(view.pose.distance) > 150 && radius * view.pixelsPerUnit(view.pose.distance) < 2600,
      view: () => distance, angle: () => ({ pitch: 0.75 }),
      card: () => ({ title: region.name, subtitle: `${region.kind} · ${region.en}`, text: region.text, facts: region.facts, wiki: region.wiki, note: '图上的每个点都是一颗已编号的真实天体，画的是其中较大的两万颗。' }),
    });
  }

  // 日食和月食: 拨到食甚前一个多小时, 快进到食甚停下
  for (const [kind, body] of [['solar', earth], ['lunar', moon]]) {
    let found = null;
    view.add({
      id: `${kind}-eclipse`, position: body.at, nearest: body.size * 1.7, view: () => body.size * 5.4,
      before() { // 正在看这一次, 就换下一次
        const again = found && Math.abs(date - found.at) < DAY * 1000;
        found = nextEclipse(kind, again ? new Date(+found.at + DAY * 1000) : new Date()) ?? nextEclipse(kind, new Date());
        setTime(new Date(found.at - 80 * 60000), 600, found.at);
      },
      angle() { const { yaw, pitch } = view.anglesOf(body.at.clone().negate()); return { yaw: yaw + 0.3, pitch: pitch + 0.1 }; }, // 差不多顺着阳光看过去
      card: () => ({ ...eclipseCard(found), wiki: kind === 'solar' ? '日食' : '月食', actions: [{ label: '再下一次', focus: `${kind}-eclipse` }] }),
    });
  }

  // ── 时间 ────────────────────────────────────────────────
  const two = (n) => String(n).padStart(2, '0');
  const dayField = h('input', {
    type: 'date', id: 'day', 'aria-label': '日期', min: '1800-01-01', max: '2049-12-31',
    onchange: () => {
      const [y, m, d] = dayField.value.split('-').map(Number);
      if (!y) return;
      const next = new Date(date);
      next.setFullYear(y, m - 1, d);
      setTime(next, rate);
    },
  });
  const clock = h('span', { id: 'clock' });
  const nowButton = h('button', { type: 'button', onclick: () => setTime(new Date(), 1) }, '回到现在');
  const speeds = SPEEDS.map(({ label, rate: value }) => h('button', {
    type: 'button', title: value === 1 ? '时间按真实速度流逝' : `画面每过 1 秒，那里过去 ${label}`, onclick: () => setTime(date, value),
  }, label));
  const readout = h('p', { id: 'readout' });
  view.hud.append(readout, h('div', { id: 'time' }, dayField, clock, h('div', { class: 'segmented', role: 'group', 'aria-label': '时间流速，每秒' }, h('span', {}, '每秒'), speeds), nowButton));

  function setTime(value, speed, until = null) {
    date = new Date(Math.max(POSITIONS_VALID.from, Math.min(POSITIONS_VALID.to - DAY * 1000, value)));
    rate = speed;
    stopAt = until;
    live = rate === 1 && Math.abs(date - Date.now()) < 60000;
    speeds.forEach((button, i) => button.setAttribute('aria-pressed', String(SPEEDS[i].rate === rate)));
    place();
    paintTime();
    view.invalidate();
  }

  function paintTime() {
    if (document.activeElement !== dayField) dayField.value = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
    clock.textContent = rate > 3600 ? '' : `${two(date.getHours())}:${two(date.getMinutes())}`;
    nowButton.hidden = rate === 1 && Math.abs(date - Date.now()) < 60000;
    paintReadout();
  }

  function lightTime(au) {
    const seconds = Math.round(au * LIGHT_SECONDS_PER_AU);
    if (seconds < 60) return `${(au * LIGHT_SECONDS_PER_AU).toFixed(1)} 秒`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
    return `${Math.floor(seconds / 3600)} 小时 ${Math.floor((seconds % 3600) / 60)} 分`;
  }

  function paintReadout() {
    const body = view && bodies.get(view.focused?.id);
    if (!body || !body.here) { readout.textContent = ''; return; }
    const parts = [], host = body.parent && body !== moon ? bodies.get(body.parent) : null;
    if (host) parts.push(`离${host.name} ${formatLength(body.at.distanceTo(host.at) * AU, 3)}`);
    else if (body !== sun && body !== moon && body.id !== 'webb') parts.push(`离太阳 ${formatLength(body.at.length() * AU, 3)}`);
    if (body !== earth) {
      const away = body.at.distanceTo(earth.at);
      parts.push(`离地球 ${formatLength(away * AU, 3)}，光要走 ${lightTime(away)}`);
    }
    readout.textContent = parts.join('　');
  }

  let sinceDraw = 0, sincePaint = 0, drawn = 0;
  view.onFrame((dt) => {
    sinceDraw += dt;
    sincePaint += dt;
    // 实时就直接看系统的钟: 标签页在后台、电脑睡着的时候没有画面, 靠一帧帧累加会越走越慢
    const next = live ? new Date() : new Date(date.getTime() + dt * 1000 * rate);
    const ended = next > POSITIONS_VALID.to - DAY * 1000;
    if (stopAt && next >= stopAt) setTime(stopAt, 1); else if (ended && rate > 1) setTime(next, 1); else date = next;
    if (sincePaint > 0.2) { sincePaint = 0; paintTime(); }
    // 实时流速下几秒钟看不出变化, 不必每帧重画
    if (rate === 1 && Math.abs(date - drawn) < 5000) return false;
    place(sinceDraw);
    drawn = date;
    sinceDraw = 0;
    return true;
  });

  // ── 准备就绪 ────────────────────────────────────────────
  const patience = (promise, ms) => Promise.race([promise, new Promise((resolve) => { setTimeout(resolve, ms); })]);
  const [stars] = await Promise.all([
    starfield((equatorial) => fromEcliptic(toEcliptic(equatorial)), { strength: 0.85 }),
    loadJson('data/small_bodies.json').then((data) => { small = data; }).catch((error) => console.warn('小天体的数据没有取到', error)), // 没有它, 行星和卫星照样能看
    patience(saturnRings.wear().catch(console.warn), 6000),
    patience((async () => { wardrobe.dress(earth, 1000); while (!earth.globe.uniforms.mapped.value) await new Promise((resolve) => { setTimeout(resolve, 50); }); })(), 8000),
  ]);
  scene.add(stars);
  setTime(new Date(), 1);
  view.ready([...SOLAR.map(({ id, name }) => ({ id, label: name })), { id: 'solar-eclipse', label: '日食' }, { id: 'lunar-eclipse', label: '月食' }]);
  Object.assign(window.spaceView, { bodies, setTime });
  Object.defineProperty(window.spaceView, 'date', { get: () => date });

  if (!small) return;
  try { // 两万颗小天体最后才来, 不耽误前面的
    const response = await fetch('data/asteroids.bin');
    if (!response.ok) throw new Error(`asteroids.bin ${response.status}`);
    belts = createBelts(await response.arrayBuffer());
    scene.add(belts);
    place();
    view.invalidate();
  } catch (error) { console.warn(error); }
});

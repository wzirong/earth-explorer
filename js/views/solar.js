// 太阳系: 大小、距离、位置、朝向全部按真实比例。1 单位 = 1 天文单位
import {
  AU_KM, POSITIONS_VALID, bodyFrame, distance, facing, moonPosition, orbitPath, orbitPhase, planetPosition, spinRate, toEcliptic,
} from '../astro.js';
import { SOLAR } from '../catalog.js';
import { h } from '../dom.js';
import { cesiumHalfFov, apparentSize, distanceForSize, homeDistance } from '../globe-handover.js';
import { AU, formatLength } from '../scales.js';
import { createSpaceView, run } from '../space-view.js';
import { dots, fromEcliptic, rgb, ribbon, starfield, texture } from '../view-kit.js';

const { THREE } = window;
const HALF_FOV = (25 * Math.PI) / 180;
const LIGHT_SECONDS_PER_AU = 499.004784;
const DAY = 86400;

const DOTS = { sun: 11, jupiter: 8, saturn: 7.5, uranus: 6.5, neptune: 6.5, earth: 6.5, venus: 6, mars: 5.5, mercury: 5, pluto: 4.5, moon: 4 };
const PRIORITY = { sun: 20, earth: 15, jupiter: 14, saturn: 13, neptune: 12, uranus: 11, mars: 10, venus: 9, mercury: 8, pluto: 7, moon: 6 };
// 四颗巨行星转得快, 被甩扁了: [赤道半径, 两极半径] 公里
const OBLATE = { jupiter: [71492, 66854], saturn: [60268, 54364], uranus: [25559, 24973], neptune: [24764, 24341] };
const RINGS = [72600, 140900]; // 贴图两端对应的半径, 由卡西尼缝和恩克缝的位置反推
const SPEEDS = [
  { label: '实时', rate: 1 }, { label: '1 小时', rate: 3600 }, { label: '1 天', rate: DAY }, { label: '10 天', rate: 10 * DAY }, { label: '100 天', rate: 100 * DAY },
];

run(async () => {
  let date = new Date();
  let rate = 1;
  let live = true; // 钟走的就是现在, 而不是用户另外选的某个时刻

  const bodies = new Map(SOLAR.map((entry) => [entry.id, {
    ...entry, at: new THREE.Vector3(), size: (OBLATE[entry.id]?.[0] ?? entry.radius) / AU_KM, turn: null,
  }]));
  const earth = bodies.get('earth');
  const earthNearest = () => {
    const aspect = innerWidth / innerHeight;
    return earth.size * distanceForSize(apparentSize(homeDistance(aspect), cesiumHalfFov(aspect)), HALF_FOV);
  };

  const north = new THREE.Vector3();
  const view = createSpaceView({
    scale: 'solar', metres: AU, limits: [1e-5, 170], reach: 60, gateway: 'earth',
    home: { target: [0, 0, 0], distance: 72, yaw: 0.5, pitch: 0.55 },
    source: '位置按 NASA JPL 轨道根数实时计算，天体大小与距离同一比例。贴图 Solar System Scope（CC BY 4.0）、NASA',
    // 贴近地球时画面的“上”转到地轴方向, 与地球视图一致; 退远后回到黄道面
    up({ target, distance: d }) {
      const near = target.distanceTo(earth.at) < d ? 1 - THREE.MathUtils.smoothstep(Math.log(d / earth.size), 2.2, 5) : 0;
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
    onFocus: () => paintReadout(),
  });
  const { scene } = view;

  // ── 太阳和行星 ──────────────────────────────────────────
  const light = new THREE.PointLight(0xffffff, Math.PI * 1.08, 0, 0);
  scene.add(light, new THREE.AmbientLight(0xffffff, 0.09));
  const sphere = new THREE.SphereGeometry(1, 96, 64);
  const markers = dots(SOLAR.length, { depth: true });
  scene.add(markers);

  const imageOf = (id) => (id === 'earth' ? 'textures/earth_day.jpg' : `textures/planets/${id}.jpg`);
  const basis = new THREE.Matrix4();
  [...bodies.values()].forEach((body, i) => {
    body.index = i;
    body.group = new THREE.Group();
    const Material = body.id === 'sun' ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial;
    body.material = new Material({ color: new THREE.Color(...rgb(body.color)).convertSRGBToLinear() });
    const globe = new THREE.Mesh(sphere, body.material);
    globe.scale.set(body.size, (OBLATE[body.id]?.[1] ?? body.radius) / AU_KM, body.size);
    body.group.add(globe);
    body.group.visible = false;
    scene.add(body.group);
  });

  function wear(body) { // 走近了才下载贴图
    if (body.map) return;
    body.map = texture(imageOf(body.id), () => {
      body.material.map = body.map;
      body.material.color.set(0xffffff);
      body.material.needsUpdate = true;
      view.invalidate();
    });
  }

  // 土星环: 真实尺寸, 带土星投在环上的影子
  const saturn = bodies.get('saturn');
  const [ringIn, ringOut] = RINGS.map((km) => km / AU_KM);
  const ring = new THREE.Mesh(new THREE.RingGeometry(ringIn, ringOut, 180, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: {
      map: { value: null }, sun: { value: new THREE.Vector3(1, 0, 0) }, eye: { value: new THREE.Vector3(0, 1, 0) },
      planet: { value: new THREE.Vector2(OBLATE.saturn[0] / AU_KM, OBLATE.saturn[0] / OBLATE.saturn[1]) }, span: { value: new THREE.Vector2(ringIn, ringOut) },
    },
    vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform vec3 sun, eye; uniform vec2 planet, span; varying vec3 at;
      void main() {
        vec4 ice = texture2D(map, vec2((length(at.xz) - span.x) / (span.y - span.x), 0.5));
        // 从环上这一点朝太阳看, 会不会被土星挡住 (先把扁球压回正球)
        vec3 p = vec3(at.x, at.y * planet.y, at.z), s = normalize(vec3(sun.x, sun.y * planet.y, sun.z));
        float ahead = -dot(p, s);
        float miss = length(p + ahead * s) - planet.x;
        float shade = ahead > 0.0 ? smoothstep(-planet.x * 0.015, planet.x * 0.015, miss) : 1.0;
        float lit = sun.y * eye.y > 0.0 ? 1.0 : 0.38; // 背光面只有透过来的光
        gl_FragColor = vec4(ice.rgb * mix(0.05, 1.0, shade) * lit, ice.a);
        if (ice.a < 0.02) discard;
      }`,
    transparent: true, side: THREE.DoubleSide, depthWrite: false,
  }));
  saturn.group.add(ring);

  // 太阳四周一圈很淡的光, 只是让它看起来在发光
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(glow);
  function glowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const c = canvas.getContext('2d');
    const fill = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (let i = 0; i <= 16; i++) fill.addColorStop(i / 16, `rgba(255, 214, 140, ${(0.5 * (1 - i / 16) ** 3).toFixed(4)})`);
    c.fillStyle = fill;
    c.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }

  // ── 轨道 ────────────────────────────────────────────────
  const orbits = new Map();
  let orbitsFor = null;
  function buildOrbits() { // 椭圆本身也在缓慢变化, 跨了十年以上就重算
    if (orbitsFor && Math.abs(date - orbitsFor) < 10 * 365.25 * DAY * 1000) return;
    orbitsFor = date;
    for (const body of bodies.values()) {
      if (body.id === 'sun' || body.id === 'moon') continue;
      const path = orbitPath(body.id, date, 512).map(fromEcliptic);
      if (orbits.has(body.id)) orbits.get(body.id).setPoints(path);
      else {
        const line = ribbon(path, { colour: body.id === 'earth' ? '#4fc3f7' : body.color, opacity: body.id === 'pluto' ? 0.45 : 0.62, width: 1.3, trail: 1 });
        orbits.set(body.id, line);
        scene.add(line);
      }
    }
  }
  const lunarPath = () => Array.from({ length: 129 }, (_, i) => fromEcliptic(moonPosition(new Date(date - ((128 - i) / 128) * 27.32 * DAY * 1000))));
  const moonOrbit = ribbon(lunarPath(), { colour: '#c9c7c2', opacity: 0.6, width: 1.2, trail: 1 });
  moonOrbit.setHead(0.9999);
  scene.add(moonOrbit);
  let moonOrbitFor = date;

  // ── 每一刻的位置与朝向 ──────────────────────────────────
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  function place(elapsed = 0) {
    buildOrbits();
    for (const body of bodies.values()) {
      if (body.id === 'moon') body.at.copy(fromEcliptic(moonPosition(date))).add(earth.at);
      else if (body.id !== 'sun') body.at.copy(fromEcliptic(planetPosition(body.id, date)));
      orbits.get(body.id)?.setHead(orbitPhase(body.id, date));
      // 快进时真实自转会快到闪烁, 封顶每秒一圈; 慢下来就回到真实朝向
      const perSecond = spinRate(body.id) * (rate / DAY);
      if (Math.abs(perSecond) > 360 && body.id !== 'moon') body.turn = (body.turn ?? 0) + Math.sign(perSecond) * 360 * elapsed;
      else body.turn = null;
      const frame = bodyFrame(body.id, date, body.turn);
      X.copy(fromEcliptic(frame.prime)); Y.copy(fromEcliptic(frame.pole)); Z.copy(fromEcliptic(frame.east)).negate();
      body.group.quaternion.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
      body.group.position.copy(body.at);
    }
    if (Math.abs(date - moonOrbitFor) > 0.2 * DAY * 1000) { moonOrbitFor = date; moonOrbit.setPoints(lunarPath()); }
    moonOrbit.position.copy(earth.at);
    const inverse = saturn.group.quaternion.clone().invert();
    ring.material.uniforms.sun.value.copy(saturn.at).negate().normalize().applyQuaternion(inverse);
  }

  const { smoothstep } = THREE.MathUtils;
  view.beforeDraw(({ distance: d }, camera) => {
    for (const body of bodies.values()) {
      const away = camera.position.distanceTo(body.at);
      const across = 2 * body.size * view.pixelsPerUnit(away); // 真实大小在屏幕上有多少像素
      const size = DOTS[body.id];
      if (across > 1.5) wear(body);
      body.group.visible = across > size * 0.35;
      const hidden = body.id === 'moon' && d > 0.12;
      markers.set(body.index, body.at, body.color, size, hidden ? 0 : 1 - smoothstep(across, size * 0.5, size * 1.05));
    }
    markers.changed();
    for (const [id, line] of orbits) { // 贴近一颗行星时, 横穿画面的轨道线就碍事了
      const span = Math.log10(d / bodies.get(id).at.length());
      line.fade(smoothstep(span, -2.4, -1.3));
    }
    moonOrbit.fade(smoothstep(Math.log10(d), -4.1, -3.5) * (1 - smoothstep(Math.log10(d), -1.6, -0.8)));
    const sunAway = camera.position.length();
    const sunAcross = 2 * bodies.get('sun').size * view.pixelsPerUnit(sunAway);
    glow.scale.setScalar(Math.max(sunAcross * 3.2, 46) / view.pixelsPerUnit(sunAway));
    ring.material.uniforms.eye.value.copy(camera.position).sub(saturn.at).applyQuaternion(saturn.group.quaternion.clone().invert());
  });

  // ── 点得到的东西 ────────────────────────────────────────
  for (const body of bodies.values()) {
    const { id } = body;
    view.add({
      id, text: body.name, kind: id === 'sun' ? 'sun' : id === 'earth' ? 'here' : '', priority: PRIORITY[id],
      position: body.at, radius: body.size, dot: DOTS[id],
      get nearest() { return id === 'earth' ? earthNearest() : body.size * 1.7; },
      view: () => (id === 'earth' ? Math.max(earthNearest() * 1.05, body.size * 6) : body.size * (id === 'saturn' ? 8.5 : 6)),
      visible: id === 'moon' ? (pose) => pose.distance < 0.12 : null,
      angle() { // 站在能看到大半个受光面的一侧
        if (id === 'sun') return null;
        const sunward = body.at.clone().negate();
        const { yaw } = view.anglesOf(sunward);
        if (id !== 'saturn') return { yaw: yaw + 0.75, pitch: 0.2 };
        const pole = fromEcliptic(bodyFrame('saturn', date).pole); // 土星: 站到光环被照亮的那一面
        return { yaw: yaw + 0.75, pitch: sunward.dot(pole) > 0 ? 0.42 : -0.42 };
      },
      card: () => ({
        title: body.name, subtitle: `${body.kind} · ${body.en}`, text: body.text, facts: body.facts, wiki: body.wiki,
        note: id === 'pluto' ? '贴图是 NASA 新视野号 2015 年拍的。当时南半球正值极夜，没有拍到，图上留作深色。' : null,
        actions: id === 'earth' ? [{ label: '回到地球', scale: 'earth' }] : id === 'sun' ? [{ label: '看它在银河系的位置', scale: 'galaxy', focus: 'sun' }] : null,
      }),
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

  function setTime(value, speed) {
    date = new Date(Math.max(POSITIONS_VALID.from, Math.min(POSITIONS_VALID.to - DAY * 1000, value)));
    rate = speed;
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
    if (!body) { readout.textContent = ''; return; }
    const parts = [];
    if (body.id !== 'sun' && body.id !== 'moon') parts.push(`离太阳 ${formatLength(body.at.length() * AU, 3)}`);
    if (body.id !== 'earth') {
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
    if (ended && rate > 1) setTime(next, 1); else date = next;
    if (sincePaint > 0.2) { sincePaint = 0; paintTime(); }
    // 实时流速下几秒钟看不出变化, 不必每帧重画
    if (rate === 1 && Math.abs(date - drawn) < 5000) return false;
    place(sinceDraw);
    drawn = date;
    sinceDraw = 0;
    return true;
  });

  // ── 准备就绪 ────────────────────────────────────────────
  scene.add(await starfield((equatorial) => fromEcliptic(toEcliptic(equatorial)), { strength: 0.85 }));
  await Promise.all([
    new Promise((resolve) => { texture('textures/planets/saturn_ring_alpha.png', (map) => { map.colorSpace = THREE.NoColorSpace; ring.material.uniforms.map.value = map; resolve(); }); setTimeout(resolve, 6000); }),
    new Promise((resolve) => { wear(earth); wear(bodies.get('sun')); const wait = setInterval(() => { if (earth.material.map) { clearInterval(wait); resolve(); } }, 50); setTimeout(resolve, 8000); }),
  ]);
  setTime(new Date(), 1);
  view.ready(['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'].map((id) => ({ id, label: bodies.get(id).name })));
  Object.assign(window.spaceView, { bodies, setTime });
  Object.defineProperty(window.spaceView, 'date', { get: () => date });
});

// 银河系: 1 单位 = 1,000 光年。盘面是 NASA 按巡天数据画的俯视图, 天体按真实的方向和距离摆放
import { GALAXY, GALAXY_ARMS, SUN_TO_CENTRE } from '../catalog.js';
import { h } from '../dom.js';
import { loadGalaxies } from '../galaxy-field.js';
import { galaxyDisc } from '../galaxy-disc.js';
import { LOOK, PICTURE, PICTURE_RADIUS, SHAPE, TILT, TURN, fromGalaxyView, toDisc, toGalaxyView } from '../milkyway.js';
import { LIGHT_YEAR, formatCount } from '../scales.js';
import { createSpaceView, run } from '../space-view.js';
import { dots, ribbon } from '../view-kit.js';

const { THREE } = window;
const GALACTIC_YEAR = 2.25e8; // 太阳绕银心一圈
const SPEEDS = [
  { label: '实时', rate: 0 }, { label: '100 万年', rate: 1e6 }, { label: '5,000 万年', rate: 5e7 }, { label: '1 银河年', rate: GALACTIC_YEAR },
];
const LOOKS = {
  sun: ['#ffd98a', 8], sgr: ['#000000', 7], 恒星形成区: ['#ff9db5', 7], 超新星遗迹: ['#8fe3ff', 7], 恒星级黑洞: ['#c9b3ff', 7], 球状星团: ['#ffe2a0', 7],
};

run(async () => {
  // 盘面的倾斜是固定的, 右键和时间只让它绕自己的轴转, 所以旋臂的样子不会变
  const frame = new THREE.Group();
  frame.rotation.set(TILT, TURN, 0);
  frame.updateMatrixWorld(true);
  const disc = new THREE.Group();
  frame.add(disc);

  let turned = 0;  // 盘面转过的角度, 弧度; 顺时针 (从北银极看) 为正
  let rate = 0;    // 每秒多少年
  let returning = false;
  const spinTo = (angle) => {
    turned = angle;
    disc.rotation.y = -turned;
    disc.updateMatrixWorld(true);
  };

  const view = createSpaceView({
    scale: 'galaxy', metres: 1e3 * LIGHT_YEAR, limits: [14, 800], reach: 90, gateway: 'sun',
    home: { target: [0, 0, 0], distance: 168, ...LOOK },
    source: '盘面 NASA/JPL-Caltech/ESO/R. Hurt，天体按真实方位和距离摆放，背景是真实的邻近星系',
    frame: {
      toView: (direction) => new THREE.Vector3().copy(toGalaxyView(direction)), toSky: fromGalaxyView,
      sun: frame.localToWorld(new THREE.Vector3(0, 0, SUN_TO_CENTRE)),
    },
    spin(dx) { returning = false; spinTo(turned + dx * 0.005); },
    leaving: () => ({ turned }),
  });
  const { scene } = view;
  scene.add(frame);

  // ── 盘面 ────────────────────────────────────────────────
  const picture = galaxyDisc(PICTURE_RADIUS, SHAPE);
  picture.rotation.x = -Math.PI / 2;
  disc.add(picture);
  const loaded = await Promise.race([picture.wear(PICTURE), new Promise((_, reject) => { setTimeout(() => reject(new Error('盘面贴图加载超时')), 20000); })]);
  if (!loaded) throw new Error('盘面贴图没有下载下来');

  // 沿着图上的旋臂撒一层恒星, 走近了盘面才有厚度、有细节
  const stars = scatter(await createImageBitmap(await (await fetch(PICTURE)).blob(), { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'medium' }), 9000);
  disc.add(stars);
  function scatter(source, count) {
    const n = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.drawImage(source, 0, 0, n, n);
    const { data } = c.getImageData(0, 0, n, n);
    const total = new Float64Array(n * n); // 越亮的地方星越多
    let sum = 0;
    for (let i = 0; i < n * n; i++) total[i] = sum += (((data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 765) * (data[i * 4 + 3] / 255)) ** 1.5;
    let seed = 20190612;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const field = dots(count, { world: true, min: 1, max: 2, depth: false });
    for (let k = 0; k < count; k++) {
      const pick = random() * sum;
      let lo = 0, hi = n * n - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (total[mid] < pick) lo = mid + 1; else hi = mid; }
      const x = (((lo % n) + random()) / n * 2 - 1) * PICTURE_RADIUS, z = ((Math.floor(lo / n) + random()) / n * 2 - 1) * PICTURE_RADIUS;
      const thick = 0.45 + 1.6 * Math.exp(-((x * x + z * z) / 49)); // 薄盘, 中间鼓起来
      const y = (random() + random() + random() - 1.5) * 1.6 * thick;
      const colour = [0, 1, 2].map((i) => data[lo * 4 + i] / 255), most = Math.max(...colour, 0.01);
      field.set(k, { x, y, z }, colour.map((v) => 0.62 * (v / most) + 0.38), 0.05 + 0.17 * random() ** 3, 0.12 + 0.5 * random() ** 1.5);
    }
    field.changed();
    return field;
  }

  // ── 天体 ────────────────────────────────────────────────
  const RAD = Math.PI / 180;
  const local = ({ l, b, d }) => new THREE.Vector3(-d * Math.cos(b * RAD) * Math.sin(l * RAD), d * Math.sin(b * RAD), SUN_TO_CENTRE - d * Math.cos(b * RAD) * Math.cos(l * RAD));
  const marks = dots(GALAXY.length, { depth: false });
  marks.renderOrder = 3;
  disc.add(marks);
  const here = new THREE.Vector3();
  const VIEW = { sun: 78, sgr: 62, omegacen: 86, m13: 96 };
  GALAXY.forEach((entry, i) => {
    const at = entry.id === 'sgr' ? new THREE.Vector3() : local(entry);
    const [colour, size] = LOOKS[entry.id] || LOOKS[entry.kind];
    marks.set(i, at, colour, size);
    if (Math.abs(at.y) > 1) { // 离开盘面的, 画一条垂线说明它有多高
      const stalk = ribbon([at, at.clone().lerp(new THREE.Vector3(at.x, 0, at.z), 0.5), new THREE.Vector3(at.x, 0, at.z)], { colour, opacity: 0.45, width: 1, depth: false });
      stalk.renderOrder = 2;
      disc.add(stalk);
    }
    view.add({
      id: entry.id, text: entry.id === 'sun' ? '太阳 · 我们在这里' : entry.short, kind: entry.id === 'sun' ? 'here' : '',
      priority: entry.id === 'sun' ? 20 : entry.id === 'sgr' ? 18 : 12 - i * 0.5,
      position: () => disc.localToWorld(here.copy(at)), dot: size, view: VIEW[entry.id] || 46, nearest: 14,
      card: () => ({
        title: entry.name, subtitle: `${entry.kind} · ${entry.en}`, text: entry.text, facts: entry.facts, wiki: entry.wiki,
        actions: entry.id === 'sun' ? [{ label: '进入太阳系', scale: 'solar' }] : null,
      }),
    });
  });
  marks.changed();
  const spot = new THREE.Vector3();
  GALAXY_ARMS.forEach(({ id, name, x, z }) => view.add({
    id, text: name, kind: 'region', centred: true, priority: 4, position: () => disc.localToWorld(spot.set(x, 0, z)),
    visible: ({ distance }) => distance < (id === 'arm-orion' ? 130 : 420),
  }));

  // ── 背景: 真实的星系, 朝着真实的方向 ────────────────────
  const galaxies = await loadGalaxies();
  const sky = dots(galaxies.count, { sky: true, min: 0.8, max: 4 });
  for (let i = 0; i < galaxies.count; i++) {
    const at = galaxies.at(i), away = Math.hypot(at.x, at.y, at.z);
    const near = Math.min(1, 7 / away); // 近的亮
    sky.set(i, toDisc(at), near > 0.5 ? '#ffe9c9' : '#c5d3ee', 1 + 1.3 * near, 0.16 + 0.62 * near);
  }
  frame.add(sky);

  // ── 时间 ────────────────────────────────────────────────
  const readout = h('p', { id: 'readout' });
  const speeds = SPEEDS.map(({ label, rate: value }) => h('button', {
    type: 'button', title: value ? `画面每过 1 秒，那里过去 ${label}` : '时间按真实速度流逝：一辈子也看不出它在转', onclick: () => setRate(value),
  }, label));
  const nowButton = h('button', { type: 'button', hidden: true, onclick: () => { setRate(0); returning = true; } }, '回到现在');
  view.hud.append(readout, h('div', { id: 'time' }, h('div', { class: 'segmented', role: 'group', 'aria-label': '时间流速，每秒' }, h('span', {}, '每秒'), speeds), nowButton));

  let years = 0;
  function setRate(value) {
    rate = value;
    returning = false;
    speeds.forEach((button, i) => button.setAttribute('aria-pressed', String(SPEEDS[i].rate === rate)));
    paint();
  }
  function paint() {
    readout.textContent = years < 1e5 ? '' : `${formatCount(years, '年')}后，银河系又转了 ${(years / GALACTIC_YEAR).toFixed(2)} 圈。这里让整个盘面一起转，实际上越靠里转得越快`;
    nowButton.hidden = Math.abs(turned) < 1e-3;
  }

  let sincePaint = 0;
  view.onFrame((dt) => {
    if (rate) {
      years += dt * rate;
      spinTo(turned + (dt * rate / GALACTIC_YEAR) * Math.PI * 2);
    } else if (returning) { // 往回转不到半圈
      const back = Math.atan2(Math.sin(turned), Math.cos(turned)) * Math.exp(-dt * 5);
      spinTo(Math.abs(back) < 1e-3 ? 0 : back);
      if (!turned) { returning = false; years = 0; }
    } else return false;
    sincePaint += dt;
    if (sincePaint > 0.1 || !turned) { sincePaint = 0; paint(); }
    return true;
  });
  view.container.addEventListener('pointerup', paint);

  setRate(0);
  view.ready(GALAXY.map(({ id, short }) => ({ id, label: short })));
  Object.defineProperty(window.spaceView, 'turned', { get: () => turned });
});

// 银河系: 1 单位 = 1,000 光年。盘面是 NASA 按巡天数据画的俯视图, 天体按真实的方向和距离摆放。
// 星云和星团走近了是它们自己的照片, 大小也是真的: 从十几万光年一直可以飞到几光年跟前
import { GALAXY, GALAXY_ARMS, SUN_TO_CENTRE } from '../catalog.js';
import { photoNote } from '../catalog-galaxies.js';
import { h } from '../dom.js';
import { loadGalaxies } from '../galaxy-field.js';
import { galaxyDisc } from '../galaxy-disc.js';
import { LOOK, PICTURE, PICTURE_RADIUS, SHAPE, TILT, TURN, fromGalaxyView, toDisc, toGalaxyView } from '../milkyway.js';
import { keepDressed, photoPlane } from '../portraits.js';
import { LIGHT_YEAR, formatCount } from '../scales.js';
import { createSpaceView, loadJson, run } from '../space-view.js';
import { dots, ribbon } from '../view-kit.js';

const { THREE } = window;
const GALACTIC_YEAR = 2.25e8; // 太阳绕银心一圈
const SPEEDS = [
  { label: '实时', rate: 0 }, { label: '100 万年', rate: 1e6 }, { label: '5,000 万年', rate: 5e7 }, { label: '1 银河年', rate: GALACTIC_YEAR },
];
const LOOKS = {
  sun: ['#ffd98a', 8], sgr: ['#000000', 7], 恒星形成区: ['#ff9db5', 7], 超新星遗迹: ['#8fe3ff', 7], 恒星级黑洞: ['#c9b3ff', 7], 球状星团: ['#ffe2a0', 7],
  行星状星云: ['#8ff0d0', 7], 疏散星团: ['#b9d4ff', 7], 暗星云: ['#ff9db5', 7],
};

const CHIPS = ['sun', 'sgr', 'orion', 'pleiades', 'helix', 'crab', 'horsehead', 'eagle', 'trifid', 'carina', 'rosette', 'veil', 'omegacen', 'm13', 'globulars', 'cygnusx1']; // 底部的快捷按钮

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
  const stars = scatter(await createImageBitmap(await (await fetch(PICTURE)).blob(), { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'medium' }), matchMedia('(pointer: coarse)').matches ? 9000 : 26000);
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
      field.set(k, { x, y, z }, colour.map((v) => 0.62 * (v / most) + 0.38), 0.04 + 0.18 * random() ** 4, 0.1 + 0.62 * random() ** 3);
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
  const here = new THREE.Vector3(), spot = new THREE.Vector3();
  const VIEW = { sun: 78, sgr: 62, omegacen: 86, m13: 96 };
  const sights = []; // 有照片的
  GALAXY.forEach((entry, i) => {
    const { id, kind, near, photo } = entry;
    const at = id === 'sgr' ? new THREE.Vector3() : local(entry);
    const [colour, full] = LOOKS[id] || LOOKS[kind], size = near ? 3.6 : full;
    marks.set(i, at, colour, size);
    let stalk = null;
    if (Math.abs(at.y) > 1 && !near) { // 离开盘面的, 画一条垂线说明它有多高
      stalk = ribbon([at, at.clone().lerp(new THREE.Vector3(at.x, 0, at.z), 0.5), new THREE.Vector3(at.x, 0, at.z)], { colour, opacity: 0.45, width: 1, depth: false });
      stalk.renderOrder = 2;
      disc.add(stalk);
    }
    const radius = photo ? entry.d * entry.r / 3437.747 : 0; // 角分 → 千光年
    if (photo) {
      const mesh = photoPlane(radius);
      mesh.position.copy(at);
      mesh.renderOrder = 2;
      disc.add(mesh);
      sights.push({ i, mesh, at, radius, stalk, near, path: `textures/milkyway/${id}.webp`, across: 0, shown: 0, idle: 0 });
    }
    const credit = photo && photoNote({ photo, look: 'scene' });
    view.add({
      id, text: id === 'sun' ? '太阳 · 我们在这里' : entry.short, kind: id === 'sun' ? 'here' : '',
      priority: id === 'sun' ? 20 : id === 'sgr' ? 18 : near ? 3 : 12 - i * 0.5, visible: near ? ({ distance }) => distance < 60 : null,
      position: () => disc.localToWorld(here.copy(at)), dot: size, radius: radius * 0.6, view: photo ? radius * 3.1 : VIEW[id] || 46, nearest: photo ? radius * 1.1 : 14,
      card: () => ({
        title: entry.name, subtitle: `${kind} · ${entry.en}`, text: entry.text, facts: entry.facts, wiki: entry.wiki,
        note: credit?.note, links: credit && [credit.source], actions: id === 'sun' ? [{ label: '进入太阳系', scale: 'solar' }] : photo ? [{ label: '下一处', focus: following(id) }] : null,
      }),
    });
  });
  function following(id) {
    const shown = GALAXY.filter(({ photo }) => photo);
    return shown[(shown.findIndex((entry) => entry.id === id) + 1) % shown.length].id;
  }

  // ── 球状星团: 一百多个, 围成一个大球, 盘面上下都有 ──────
  const globulars = await loadJson('data/globulars.json');
  const halo = dots(globulars.count, { world: true, min: 1.3, max: 4, depth: false });
  for (let i = 0; i < globulars.count; i++) {
    const [l, b, d] = globulars.rows.slice(i * 3, i * 3 + 3);
    halo.set(i, local({ l: l / 100, b: b / 100, d: d / 10 }), '#ffe2a0', 0.5, 0.85);
  }
  halo.changed();
  halo.renderOrder = 1;
  frame.add(halo); // 它们不跟着盘转
  view.add({
    id: 'globulars', text: '球状星团', kind: 'region', centred: true, priority: 5, position: () => frame.localToWorld(spot.set(-6, 27, 0)), view: 150, nearest: 14,
    visible: ({ distance }) => distance > 60 && distance < 420,
    card: () => ({
      title: '银河系的球状星团', subtitle: '一百六十多个 · Globular Clusters', wiki: '球狀星團', facts: [['画出来的', `${globulars.count} 个`], ['年纪', '大多超过 100 亿年']],
      text: '每个都是几万到几百万颗恒星聚成的球。它们围着银心，上下四方都有，不随盘面转。1918 年，沙普利数它们偏向哪一边，才发现太阳并不在银河系的中心。',
      related: GALAXY.filter(({ kind, photo }) => kind === '球状星团' && photo).map(({ id, short }) => ({ label: short, focus: id })),
    }),
  });

  // 扎到一个星云跟前时, 盘面只剩几个像素宽的一片雾: 让它淡出, 四周就是黑的星空
  const parent = new THREE.Quaternion(), place = new THREE.Vector3();
  view.beforeDraw(({ distance }, camera) => {
    const wide = THREE.MathUtils.smoothstep(Math.log(distance), Math.log(0.9), Math.log(9));
    picture.fade(wide * (0.42 + 0.58 * THREE.MathUtils.smoothstep(Math.log(distance), Math.log(9), Math.log(75)))); // 凑近了, 图上那层雾退下去, 星星露出来
    stars.fade(0.25 + 0.75 * wide);
    halo.fade(0.3 + 0.7 * wide);
    disc.getWorldQuaternion(parent).invert();
    for (const one of sights) {
      one.across = 2 * one.radius * view.pixelsPerUnit(Math.max(camera.position.distanceTo(disc.localToWorld(place.copy(one.at))), one.radius * 0.2));
      if (keepDressed(one, view)) one.mesh.quaternion.copy(parent).multiply(camera.quaternion);
      one.mesh.fade(one.shown);
      one.stalk?.fade(wide);
      marks.set(one.i, null, null, null, (1 - one.shown) * (one.near ? 1 - 0.55 * THREE.MathUtils.smoothstep(distance, 45, 130) : 1)); // 全景里太阳附近挤着二十多个, 淡一些
    }
    marks.changed();
  });
  marks.changed();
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
  const named = new Map([['globulars', '球状星团'], ...GALAXY.map(({ id, short }) => [id, short])]);
  view.ready(CHIPS.map((id) => ({ id, label: named.get(id) })));
  Object.defineProperty(window.spaceView, 'turned', { get: () => turned });
});

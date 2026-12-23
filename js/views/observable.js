// 可观测宇宙: 1 单位 = 1 百万秒差距。距离全是今天的真实距离, 没有压缩: 拉尼亚凯亚在这里只是正中的一个小点
import { cosmicAge, comovingDistance, equatorialToCartesian, redshiftAt } from '../astro.js';
import { GRB_RING, OBSERVABLE, distanceText } from '../catalog.js';
import { h } from '../dom.js';
import { MPC, PER_GLY, REACH, galaxyDots, loadDeepSky, loadDesi, loadGalaxies, membership, spotlight } from '../galaxy-field.js';
import { createSpaceView, loadJson, run } from '../space-view.js';
import { dots, fromSky, ribbon, toSky } from '../view-kit.js';

const { THREE } = window;
const EDGE = 46.5 * PER_GLY;
const AGE = cosmicAge(0);

// 越远, 看到的越是从前。颜色跟着距离走: [十亿光年, 颜色]
const RAMP = [[0, [0.66, 0.79, 1]], [3, [0.93, 0.95, 1]], [8, [1, 0.86, 0.6]], [16, [1, 0.6, 0.36]], [26, [0.93, 0.34, 0.3]], [34, [0.75, 0.2, 0.28]]];
function colourAt(gly) {
  const i = Math.max(1, RAMP.findIndex(([d]) => d >= gly)) || RAMP.length - 1;
  const [[from, a], [to, b]] = [RAMP[i - 1], RAMP[i]];
  const t = Math.min(1, (gly - from) / (to - from));
  return a.map((channel, k) => channel + (b[k] - channel) * t);
}

const PRIORITY = { milkyway: 20, desi: 13, momz14: 13, hercules: 12, hugelqg: 11, grbring: 11, giantarc: 10, sloan: 9, shapley: 8, laniakea: 14, jades: 7 };
const LOOK = { milkyway: 2600, laniakea: 420, shapley: 420, piscescetus: 800, sloan: 1150, ic1101: 900, giantarc: 3200, grbring: 4300, hugelqg: 3600, hercules: 9500, cmbdipole: 7000, desi: 6400 }; // 看它时退多远

run(async () => {
  let light = null;
  const [galaxies, deep, lqg] = await Promise.all([loadGalaxies(), loadDeepSky(), loadJson('data/huge_lqg.json')]);
  const { smoothstep } = THREE.MathUtils;
  const view = createSpaceView({
    scale: 'observable', metres: MPC, limits: [120, REACH.observable], reach: EDGE, gateway: 'milkyway',
    home: { sphere: EDGE, yaw: 0.5, pitch: 0.42 },
    source: '星系 2MASS、史隆、6dF、DESI 巡天，星系团 Wen 等 2012，类星体 Milliquas v8。距离没有压缩；大片空白是还没有巡天覆盖到',
    frame: { toView: fromSky, toSky }, onFocus: (item) => light?.focus(item),
  });
  const { scene } = view;
  const place = (ra, dec, d) => fromSky(equatorialToCartesian(ra, dec, d));

  // ── 从近到远的三层 ──────────────────────────────────────
  const nearby = galaxyDots(galaxies, { from: 0, paint: membership((_at, i) => galaxies.ours(i)) });
  const layer = (list, options, look) => {
    const field = dots(list.length, { world: true, depth: false, ...options });
    list.forEach((entry, i) => field.set(i, entry.at, colourAt(entry.d / PER_GLY), ...look(entry, i / list.length)));
    field.changed();
    scene.add(field);
    return field;
  };
  const quasars = layer(deep.quasars, { min: 1.3, max: 3.4 }, (_, rank) => [44 + 90 * (1 - rank) ** 5, 0.7 + 0.3 * (1 - rank)]); // 按亮度排好的, 亮的大一些
  const clusters = layer(deep.clusters, { min: 1.2, max: 3 }, () => [6, 0.7]);
  const survey = layer(deep.galaxies, { min: 1.1, max: 3.4 }, ({ crowd }) => [1.5, 0.28 + 0.72 * crowd ** 1.3]);
  scene.add(nearby);

  // DESI 的切片有十几万个点, 别的都画好了再下载
  let slice = null;
  const loadSlice = () => loadDesi().then((desi) => {
    const field = dots(desi.count, { world: true, depth: false, min: 1, max: 2.6 });
    for (let i = 0; i < desi.count; i++) {
      const { ra, dec, d, kind, crowd } = desi.at(i);
      field.set(i, place(ra, dec, d), colourAt(d / PER_GLY), [3, 8, 9, 16][kind], [0.12 + 0.75 * crowd ** 1.6, 0.16 + 0.7 * crowd ** 1.5, 0.2 + 0.4 * crowd, 0.55][kind]);
    }
    field.changed();
    scene.add(field);
    slice = field;
    view.invalidate();
  }).catch(console.warn);

  const here = dots(1, { depth: false });
  here.set(0, new THREE.Vector3(), '#ffd98a', 8);
  here.renderOrder = 4;
  scene.add(here);

  // ── 有争议的大结构: 只画当年据以宣布发现的那些天体 ──────
  const marked = (positions, colour, size) => {
    const field = dots(positions.length, { depth: false });
    positions.forEach((at, i) => field.set(i, at, colour, size, 0.95));
    field.renderOrder = 2;
    scene.add(field);
    return field;
  };
  const lqgAt = lqg.quasars.map(([ra, dec, z]) => place(ra, dec, comovingDistance(z) * PER_GLY));
  const ringAt = GRB_RING.map(([, z, ra, dec]) => place(ra, dec, comovingDistance(z) * PER_GLY));
  // 武仙–北冕座长城: 同一距离上的伽马暴在这个方向 45° 以内偏多。其余方向的只在选中它时画出来, 好对比
  const claimedWall = OBSERVABLE.find(({ id }) => id === 'hercules');
  const towardWall = place(claimedWall.ra, claimedWall.dec, 1);
  const burstsAt = deep.bursts.map(([, z, ra, dec]) => place(ra, dec, comovingDistance(z) * PER_GLY));
  const inCap = (at) => at.angleTo(towardWall) < Math.PI / 4;
  const wallAt = burstsAt.filter(inCap);
  const elsewhere = marked(burstsAt.filter((at) => !inCap(at)), '#b98be0', 3.4);
  const expected = Math.round(burstsAt.length * (1 - Math.SQRT1_2) / 2); // 45° 的一圈占全天 14.6%
  const NOTES = { hercules: `图上是 Swift 卫星测到的 ${burstsAt.length} 次：亮点是这个方向 45° 以内的 ${wallAt.length} 次，暗紫点是同样距离上别处的。均匀分布的话，这里大约只该有 ${expected} 次。` };
  const claims = [['hugelqg', marked(lqgAt, '#8ff0a8', 3.2)], ['grbring', marked(ringAt, '#7fd6ff', 5)], ['hercules', marked(wallAt, '#d9b0ff', 4)]];
  const byAngle = (() => { // 绕着环心把九个点依次连起来
    const middle = ringAt.reduce((sum, at) => sum.add(at), new THREE.Vector3()).divideScalar(ringAt.length);
    const n = middle.clone().normalize(), u = new THREE.Vector3(0, 1, 0).cross(n).normalize(), v = n.clone().cross(u);
    const angle = (at) => { const r = at.clone().sub(middle); return Math.atan2(r.dot(v), r.dot(u)); };
    return [...ringAt].sort((a, b) => angle(a) - angle(b));
  })();
  const line = (id, points, look) => { const drawn = ribbon(points, { depth: false, ...look }); drawn.renderOrder = 2; scene.add(drawn); claims.push([id, drawn]); };
  line('grbring', [...byAngle, byAngle[0]], { colour: '#7fd6ff', opacity: 0.6, width: 1.2 });
  const arc = OBSERVABLE.find(({ id }) => id === 'giantarc');
  const sweep = Array.from({ length: 41 }, (_, i) => place(arc.ra + ((i / 40) - 0.5) * 26.6, arc.dec, arc.d * PER_GLY)); // 在那个距离上长 33 亿光年
  line('giantarc', sweep, { colour: '#ffd08a', opacity: 0.95, width: 2.2 });

  // ── 视野的尽头 ──────────────────────────────────────────
  const circle = Array.from({ length: 257 }, (_, i) => new THREE.Vector3(Math.cos(i / 128 * Math.PI), Math.sin(i / 128 * Math.PI), 0));
  circle[256] = circle[0].clone();
  const rim = ribbon(circle, { colour: '#9fc4ea', opacity: 0.7, width: 1.4, depth: false });
  const radius = ribbon([0, 0.5, 1].map((x) => new THREE.Vector3(x, 0, 0)), { colour: '#ffffff', opacity: 0.42, width: 1.2, dashes: 40, depth: false });
  scene.add(rim, radius);
  const limb = { centre: new THREE.Vector3(), radius: 0, right: new THREE.Vector3(), up: new THREE.Vector3() };
  /** 轮廓上某个方向的点; part: 从中心往外走几成; lift: 再往上挪几成 */
  const onLimb = (angle, part = 1, lift = 0) => limb.centre.clone().multiplyScalar(part)
    .addScaledVector(limb.right, Math.cos(angle) * limb.radius * part).addScaledVector(limb.up, (Math.sin(angle) * part + lift) * limb.radius);
  const SPOKE = -0.42; // 半径线画在右下方
  const outside = ({ distance }) => distance > 26000 && !view.focused;
  view.add({ id: 'edge', text: '可观测宇宙的边缘', kind: 'region', centred: true, priority: 13, position: () => onLimb(Math.PI / 2, 1, 14 / view.pixelsPerUnit(view.pose.distance) / limb.radius), visible: outside });
  view.add({ id: 'gap', text: '465 亿光年', kind: 'region', centred: true, priority: 14, position: () => onLimb(SPOKE, 0.72, 16 / view.pixelsPerUnit(view.pose.distance) / limb.radius), visible: outside });

  // ── 点得到的东西 ────────────────────────────────────────
  const early = OBSERVABLE.filter(({ kind }) => kind === '早期星系');
  const earliest = marked(early.map(({ ra, dec, d }) => place(ra, dec, d * PER_GLY)), '#ff8d83', 5);
  const dipole = OBSERVABLE.find(({ id }) => id === 'cmbdipole');
  const motion = place(dipole.ra, dipole.dec, 1);
  const barb = (tilt) => motion.clone().multiplyScalar(3000).addScaledVector(motion, -260).add(new THREE.Vector3(0, tilt, 0));
  const heading = [[new THREE.Vector3(), 3000], [barb(130), 3000], [barb(-130), 3000]].map(([from, reach]) => { // 一根杆、两片箭羽
    const tip = motion.clone().multiplyScalar(reach);
    const part = ribbon([from, from.clone().lerp(tip, 0.5), tip], { colour: '#ffb3d1', opacity: 0.95, width: 2, depth: false });
    part.renderOrder = 3;
    scene.add(part);
    return part;
  });

  const sliceName = place(175, 0.5, 4400), slicePole = place(190, 72, 1); // 名字写在扇形上; 从天赤道正上方稍偏一点往下看
  for (const entry of OBSERVABLE) {
    const { id, name, short, en, kind, text, note, facts = [], wiki, wikiLanguage, ra, dec, z, d } = entry;
    const mine = id === 'milkyway', direction = d === null;
    const far = d > 3;
    const seen = { desi: 0, sloan: 120, piscescetus: 120, hugelqg: 420, grbring: 760, hercules: 1500, giantarc: 260 }[id] || 0; // 点中它的范围
    view.add({
      id, text: mine ? '银河系 · 我们在这里' : direction ? '我们正朝这边运动' : short || name, kind: mine ? 'here' : ['sloan', 'hercules', 'hugelqg', 'grbring', 'laniakea'].includes(id) ? '' : 'minor',
      priority: PRIORITY[id] || 5, position: direction ? place(ra, dec, 1500) : mine || id === 'desi' ? new THREE.Vector3() : place(ra, dec, d * PER_GLY), dot: mine ? 8 : 5, radius: seen,
      nearest: mine ? REACH.laniakea : 120, view: LOOK[id] || 5200,
      anchor: id === 'desi' ? () => sliceName : undefined,
      angle: id === 'desi' || id === 'sloan' ? () => view.anglesOf(slicePole) : direction ? () => ({ yaw: view.anglesOf(motion).yaw + Math.PI / 2, pitch: 0.12 }) : null, // 从侧面看箭头
      visible: mine ? null : direction ? () => view.focused?.id === id : ({ distance }) => (far ? distance > 1800 : distance < 9000 && distance > (id === 'laniakea' ? 1400 : 0)),
      card: () => ({
        title: name, subtitle: `${kind} · ${en}`, text, note: NOTES[id] || note, wiki, wikiLanguage,
        facts: [
          ...(d && !facts.some(([label]) => label === '离我们') ? [['离我们', distanceText(d)]] : []),
          ...(z > 0.05 ? [['光走了', `约 ${Number(((AGE - cosmicAge(z)) * 10).toPrecision(3))} 亿年`]] : []),
          ...(z > 5 ? [['光出发时', `宇宙才 ${(cosmicAge(z) * 10).toPrecision(2)} 亿岁`]] : []), ...facts,
        ],
        actions: mine || id === 'laniakea' ? [{ label: '进入拉尼亚凯亚', scale: 'laniakea' }] : null,
      }),
    });
  }

  const inWall = ({ at, d }, i) => { // 史隆长城: 赤经 8.7–14 时, 天赤道附近
    const sky = toSky(at), ra = (Math.atan2(sky.y, sky.x) * 180 / Math.PI + 360) % 360, dec = Math.asin(sky.z / d) * 180 / Math.PI;
    return ra > 130 && ra < 212 && Math.abs(dec - 1) < 6 && d > 265 && d < 390 && deep.galaxies[i].crowd > 0.6;
  };
  const cluster = (id, size) => () => { const { ra, dec, d } = OBSERVABLE.find((entry) => entry.id === id), centre = place(ra, dec, d * PER_GLY); return deep.galaxies.filter(({ at }) => at.distanceTo(centre) < size).map(({ at }) => at); };
  light = spotlight(scene, {
    sloan: () => deep.galaxies.filter(inWall).map(({ at }) => at), shapley: cluster('shapley', 36), piscescetus: cluster('piscescetus', 60), ic1101: cluster('ic1101', 12),
    hugelqg: () => lqgAt, grbring: () => ringAt, hercules: () => wallAt, giantarc: () => [], cmbdipole: () => [], desi: () => [], // 后两个没有成员, 只把别的压暗
  }, { size: 5 });
  view.onFrame((dt) => light.step(dt));

  const n = new THREE.Vector3();
  view.beforeDraw((pose, camera) => {
    const { distance } = pose, dim = light.dim;
    nearby.grow(2.6);
    nearby.fade(dim * (1 - 0.7 * smoothstep(distance, 5000, 26000)));
    survey.fade(dim * smoothstep(distance, 700, 1300) * (1 - 0.72 * smoothstep(distance, 4000, 26000)));
    clusters.fade(dim * smoothstep(distance, 1000, 2200) * (1 - 0.45 * smoothstep(distance, 9000, 32000)));
    quasars.fade(dim * smoothstep(distance, 1500, 3500));
    const claimed = smoothstep(distance, 1800, 3600);
    const looking = view.focused?.id;
    slice?.fade(looking === 'desi' ? 1 : dim * 0.75 * smoothstep(distance, 500, 1500) * (1 - 0.68 * smoothstep(distance, 9000, 36000)));
    for (const [id, drawn] of claims) drawn.fade(claimed * (!looking || looking === id ? 1 : 0.3));
    earliest.fade(claimed);
    elsewhere.fade(looking === 'hercules' ? 0.8 : 0);
    for (const part of heading) part.fade(looking === 'cmbdipole' ? 1 : 0);

    // 从外面看, 球的轮廓是朝向镜头的一个圆
    const away = camera.position.length();
    n.copy(camera.position).divideScalar(away);
    limb.radius = away > EDGE ? EDGE * Math.sqrt(1 - (EDGE / away) ** 2) : 0;
    limb.centre.copy(n).multiplyScalar(away > EDGE ? EDGE * EDGE / away : 0);
    limb.up.setFromMatrixColumn(camera.matrixWorld, 1);
    limb.up.addScaledVector(n, -limb.up.dot(n)).normalize();
    limb.right.copy(limb.up).cross(n);
    const shown = smoothstep(away, EDGE * 1.15, EDGE * 1.7);
    rim.fade(shown);
    rim.position.copy(limb.centre);
    rim.scale.setScalar(Math.max(1, limb.radius));
    rim.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(limb.right, limb.up, n));
    radius.fade(view.focused ? 0 : smoothstep(distance, 22000, 30000));
    const end = onLimb(SPOKE);
    radius.setPoints([new THREE.Vector3(), end.clone().multiplyScalar(0.5), end]);
  });

  // ── 图例: 颜色 = 光出发时宇宙多少岁 ─────────────────────
  const most = 34;
  const stops = Array.from({ length: 18 }, (_, i) => `rgb(${colourAt(i / 17 * most).map((v) => Math.round(v * 255))}) ${(i / 17 * 100).toFixed(0)}%`);
  const ticks = [0, 13, 23, most].map((gly) => h('span', { style: { left: `${gly / most * 100}%` } }, gly ? `${Number((cosmicAge(redshiftAt(gly)) * 10).toPrecision(2))} 亿岁` : `${Math.round(AGE * 10)} 亿岁`));
  view.hud.append(h('div', { id: 'ages' }, h('span', {}, '光出发时，宇宙'), h('div', {}, h('i', { style: { background: `linear-gradient(90deg, ${stops})` } }), h('p', {}, ticks))));
  view.ready(OBSERVABLE.filter(({ id }) => !['laniakea', 'ic1101', 'egs', 'macs', 'gnz11'].includes(id)).map(({ id, short, name }) => ({ id, label: short || name })));
  loadSlice();
});

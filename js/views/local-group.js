// 本星系群: 1 单位 = 100 万秒差距 (326 万光年)。102 个星系都在真实位置上, 大小、形状和倾角也是真的
import { discBasis, equatorialToCartesian } from '../astro.js';
import { SUN_TO_CENTRE, localGroupEntry } from '../catalog.js';
import { starCloud } from '../star-cloud.js';
import { h } from '../dom.js';
import { MPC, REACH, galaxyDots, loadGalaxies } from '../galaxy-field.js';
import { PICTURE, PICTURE_RADIUS, fromDisc, fromGalaxyView } from '../milkyway.js';
import { createSpaceView, loadJson, run } from '../space-view.js';
import { dots, fromSky, photoDisc, ribbon, toSky } from '../view-kit.js';

const { THREE } = window;
const KLY = 1 / 3261.56; // 千光年 → 百万秒差距

const FAMILIES = [['mw', '银河系和它的卫星'], ['m31', '仙女座星系和它的卫星'], ['field', '独立的星系']];

// 有照片的盘星系: 照片由 tools/build-galaxy-photos.py 还原成正面。半径 kpc, 倾角与长轴方位角: 度
const DISCS = {
  m31: { photo: 'textures/galaxies/m31.webp', radius: 24.1, incl: 77, pa: 38, see: 0.075 },
  m33: { photo: 'textures/galaxies/m33.webp', radius: 8, incl: 54, pa: 23, see: 0.027 },
  lmc: { photo: 'textures/galaxies/lmc.webp', radius: 3.28, incl: 30, pa: 139, see: 0.0115 },
};
// 小麦哲伦云没有盘, 照片永远正对镜头。其余没有照片的按实测的大小和扁度画成星团 (js/star-cloud.js)
const SMC = { photo: 'textures/galaxies/smc.webp', radius: 2.09, see: 0.009 };
const PRIORITY = { milkyway: 20, m31: 19, m33: 15, lmc: 12, smc: 11, ic10: 9, ngc6822: 8, ic1613: 8, m110: 7, m32: 6 };

run(async () => {
  const [galaxies, neighbours] = await Promise.all([loadJson('data/local_group_3d.json'), loadGalaxies()]);
  const centre = fromSky(equatorialToCartesian(266.405, -28.936, SUN_TO_CENTRE * KLY)); // 银心, 原点是太阳
  // 靠近银河系时, 画面的“上”与银河系视图一致, 盘面才对得上; 退远后换成超银道的北极
  const galaxyUp = fromSky(fromGalaxyView({ x: 0, y: 1, z: 0 }));
  const { smoothstep } = THREE.MathUtils;
  const blend = new THREE.Vector3();

  const view = createSpaceView({
    scale: 'localgroup', metres: MPC, limits: [1e-4, REACH.localgroup], reach: 4, gateway: 'milkyway',
    home: { target: [0.33, 0.05, 0.15], distance: 2.1, yaw: -0.42, pitch: 0.3 },
    source: '位置 McConnachie 2012（102 个星系），照片 NASA/JPL-Caltech',
    frame: { toView: fromSky, toSky },
    up({ target, distance }) {
      const near = target.distanceTo(centre) < distance ? 1 - smoothstep(Math.log(distance), Math.log(0.3), Math.log(1.6)) : 0;
      return near ? blend.set(0, 1, 0).lerp(galaxyUp, near).normalize() : null;
    },
    arriving({ turned = 0 }, from) {
      if (from === 'smaller') milkyway.quaternion.copy(level).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -turned));
      return null;
    },
  });
  const { scene } = view;

  // ── 星系的照片 ──────────────────────────────────────────
  const facing = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  const portraits = [];
  function portrait(mesh, path, at, radius) {
    mesh.position.copy(at);
    scene.add(mesh);
    portraits.push({ mesh, path, at, radius });
    return mesh;
  }
  const along = (vector) => fromSky(fromDisc(vector));
  const level = facing(along({ x: 1, y: 0, z: 0 }), along({ x: 0, y: 0, z: -1 }), along({ x: 0, y: 1, z: 0 }));
  const milkyway = portrait(photoDisc(PICTURE_RADIUS * KLY), PICTURE, centre, 50 * KLY);
  milkyway.quaternion.copy(level);

  const entries = galaxies.map((galaxy) => {
    const entry = localGroupEntry(galaxy);
    return { ...entry, at: entry.id === 'milkyway' ? centre : fromSky(galaxy) };
  });
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const views = new Map(); // 看它时的机位
  for (const [id, { photo, radius, incl, pa, see }] of Object.entries(DISCS)) {
    const { galaxy, at } = byId.get(id);
    const { u, v, normal } = Object.fromEntries(Object.entries(discBasis(galaxy.ra, galaxy.dec, pa, incl)).map(([name, axis]) => [name, fromSky(axis)]));
    portrait(photoDisc(radius / 1000, { clear: true }), photo, at, radius * 0.85 / 1000).quaternion.copy(facing(u, v, normal));
    views.set(id, { see, angle: normal.clone().multiplyScalar(Math.cos(0.9)).addScaledVector(v, -Math.sin(0.9)) }); // 从法线倾斜约 50° 看
  }
  const smc = portrait(photoDisc(SMC.radius / 1000, { clear: true }), SMC.photo, byId.get('smc').at, SMC.radius * 0.6 / 1000);
  views.set('smc', { see: SMC.see });

  const clouds = [];
  const lightYear = KLY / 1000;
  for (const entry of entries) {
    if (portraits.some(({ at }) => at === entry.at)) continue;
    const half = (entry.galaxy.half || 900) * lightYear;
    clouds.push({ entry, half, cloud: null });
    views.set(entry.id, { see: half * 11 });
  }

  // ── 星系的点, 以及拴着卫星星系的细线 ────────────────────
  const marks = dots(entries.length, { depth: false });
  marks.renderOrder = 3;
  scene.add(marks);
  const strings = [];
  entries.forEach((entry, i) => {
    entry.index = i;
    entry.family = entry.galaxy.subgroup;
    const host = { mw: 'milkyway', m31: 'm31' }[entry.family];
    if (!host || entry.id === host) return;
    const from = byId.get(host).at;
    const line = ribbon([from, from.clone().lerp(entry.at, 0.5), entry.at], { colour: entry.colour, opacity: 0.3, width: 1, depth: false });
    line.renderOrder = 1;
    strings.push({ line, length: from.distanceTo(entry.at) });
    scene.add(line);
  });

  // 两个主角之间的距离
  const m31 = byId.get('m31').at;
  const between = ribbon([centre, centre.clone().lerp(m31, 0.5), m31], { colour: '#ffffff', opacity: 0.42, width: 1.2, dashes: 24, depth: false });
  between.renderOrder = 1;
  scene.add(between);
  view.add({
    id: 'gap', text: `相距 ${Math.round(centre.distanceTo(m31) * 326.156)} 万光年`, kind: 'region', centred: true, priority: 14, position: centre.clone().lerp(m31, 0.5),
    visible: ({ distance }) => distance > 0.7 && distance < 5 && !view.focused,
  });

  // 更远的星系: 贴近银河系时是背景里的小点, 退远了就是真正的邻居, 与下一个尺度接得上
  const field = galaxyDots(neighbours);
  field.renderOrder = -5;
  scene.add(field);

  // ── 点得到的东西 ────────────────────────────────────────
  for (const entry of entries) {
    const { id, at, dot, galaxy, wiki } = entry;
    const seen = views.get(id);
    const radius = portraits.find((each) => each.at === at)?.radius || clouds.find((each) => each.entry === entry)?.half * 1.5;
    view.add({
      id, text: id === 'milkyway' ? '银河系 · 我们在这里' : entry.short || entry.name,
      kind: id === 'milkyway' ? 'here' : id === 'm31' ? 'major' : wiki ? '' : 'minor',
      priority: PRIORITY[id] || (wiki ? 5 : 2 - galaxy.d * 0.2), position: at, dot, radius,
      nearest: id === 'milkyway' ? 800 * KLY : seen.see * 0.35,
      view: id === 'milkyway' ? 0.32 : seen.see,
      visible: wiki ? null : ({ distance }) => distance < 1.9,
      angle: seen?.angle ? () => view.anglesOf(seen.angle) : null,
      card: () => ({
        title: entry.name, subtitle: `${entry.kind}${entry.en && entry.en !== entry.name ? ` · ${entry.en}` : ''}`,
        text: entry.text, facts: entry.facts, wiki, wikiLanguage: entry.wikiLanguage,
        note: { m31: '紫外照片，星系演化探测器 GALEX。已按 77° 的倾角还原成立体的盘。', m33: '紫外照片，星系演化探测器 GALEX。', lmc: '红外照片，斯皮策太空望远镜。粉色是尘埃，蓝色是年老的恒星。', smc: '红外照片，斯皮策太空望远镜。' }[id],
        actions: id === 'milkyway' ? [{ label: '进入银河系', scale: 'galaxy' }] : null,
      }),
    });
  }

  view.beforeDraw(({ distance }, camera) => {
    smc.quaternion.copy(camera.quaternion);
    for (const { mesh, path, at, radius } of portraits) {
      const across = 2 * radius * view.pixelsPerUnit(camera.position.distanceTo(at));
      if (across > 2.5) mesh.wear(path);
      const entry = entries.find((each) => each.at === at);
      const shown = mesh.material.uniforms.map.value ? smoothstep(across, entry.dot * 0.6, entry.dot * 2) : 0;
      mesh.fade(shown);
      marks.set(entry.index, at, null, null, 1 - shown);
    }
    for (const each of clouds) {
      const { entry, half } = each;
      const across = 2 * half * view.pixelsPerUnit(camera.position.distanceTo(entry.at));
      const shown = smoothstep(across, entry.dot * 0.7, entry.dot * 2.4);
      if (shown && !each.cloud) scene.add(each.cloud = starCloud(entry.galaxy, half, entry.at));
      each.cloud?.fade(shown);
      marks.set(entry.index, entry.at, null, null, 1 - shown);
    }
    marks.changed();
    const strung = smoothstep(distance, 0.16, 0.7) * (1 - smoothstep(distance, 4, 8)); // 走近了, 线就碍事了
    for (const { line } of strings) line.fade(strung);
    between.fade(smoothstep(distance, 0.5, 1) * (1 - smoothstep(distance, 4, 7)));
    field.grow(0.04 + 0.96 * smoothstep(Math.log(distance), Math.log(3), Math.log(10)));
  });
  for (const { index, at, dot, colour } of entries) marks.set(index, at, colour, dot, 1);

  view.hud.append(h('ul', { id: 'legend' }, FAMILIES.map(([family, label]) => {
    const members = entries.filter((entry) => entry.family === family);
    return h('li', { style: { '--dot': members.at(-1).colour } }, `${label} ${members.length}`);
  })));
  // 银河系的照片最显眼, 等它一会儿; 没来也照样打开, 先画成一个点
  await Promise.race([milkyway.wear(PICTURE), new Promise((resolve) => { setTimeout(resolve, 8000); })]);
  view.ready(entries.filter(({ wiki }) => wiki).sort((a, b) => (PRIORITY[b.id] || 5) - (PRIORITY[a.id] || 5)).map(({ id, short, name }) => ({ id, label: short || name })));
});

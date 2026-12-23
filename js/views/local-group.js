// 本星系群: 1 单位 = 100 万秒差距 (326 万光年)。102 个星系都在真实位置上, 大小、形状和倾角也是真的
import { equatorialToCartesian } from '../astro.js';
import { SUN_TO_CENTRE, localGroupEntry } from '../catalog.js';
import { GALLERY, NEIGHBOURS, photoNote } from '../catalog-galaxies.js';
import { starCloud } from '../star-cloud.js';
import { h } from '../dom.js';
import { galaxyDisc } from '../galaxy-disc.js';
import { galaxyCrowd, loadShapes } from '../galaxy-crowd.js';
import { MPC, REACH, loadGalaxies } from '../galaxy-field.js';
import { PICTURE, PICTURE_RADIUS, SHAPE, fromDisc, fromGalaxyView } from '../milkyway.js';
import { createPortraits } from '../portraits.js';
import { createSpaceView, loadJson, run } from '../space-view.js';
import { dots, fromSky, ribbon, toSky } from '../view-kit.js';

const { THREE } = window;
const KLY = 1 / 3261.56; // 千光年 → 百万秒差距

const FAMILIES = [['mw', '银河系和它的卫星'], ['m31', '仙女座星系和它的卫星'], ['field', '独立的星系']];

const PRIORITY = { milkyway: 20, m31: 19, m33: 15, lmc: 12, smc: 11, ic10: 9, ngc6822: 8, ic1613: 8, m110: 7, m32: 6 };

run(async () => {
  const [galaxies, neighbours] = await Promise.all([loadJson('data/local_group_3d.json'), loadGalaxies()]);
  const centre = fromSky(equatorialToCartesian(266.405, -28.936, SUN_TO_CENTRE * KLY)); // 银心, 原点是太阳
  // 靠近银河系时, 画面的“上”与银河系视图一致, 盘面才对得上; 退远后换成超银道的北极
  const galaxyUp = fromSky(fromGalaxyView({ x: 0, y: 1, z: 0 }));
  const { smoothstep } = THREE.MathUtils;

  let portraits = null;
  const view = createSpaceView({
    scale: 'localgroup', metres: MPC, limits: [1e-4, REACH.localgroup], reach: 4, gateway: 'milkyway',
    home: { target: [0.33, 0.05, 0.15], distance: 2.1, yaw: -0.42, pitch: 0.3 },
    source: '位置 McConnachie 2012（102 个星系），照片出处见各自的卡片',
    frame: { toView: fromSky, toSky },
    up(pose) {
      const { target, distance } = pose;
      const near = target.distanceTo(centre) < distance ? 1 - smoothstep(Math.log(distance), Math.log(0.3), Math.log(1.6)) : 0;
      const other = portraits?.up(pose);
      return other && other.weight > near ? other : near ? { up: galaxyUp, weight: near } : null;
    },
    arriving({ turned = 0 }, from) {
      if (from === 'smaller') milkyway.quaternion.copy(level).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -turned));
      return null;
    },
  });
  const { scene } = view;

  // ── 星系的照片 ──────────────────────────────────────────
  const facing = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  const along = (vector) => fromSky(fromDisc(vector));
  const level = facing(along({ x: 1, y: 0, z: 0 }), along({ x: 0, y: 0, z: -1 }), along({ x: 0, y: 1, z: 0 }));
  const milkyway = galaxyDisc(PICTURE_RADIUS * KLY, SHAPE);
  milkyway.position.copy(centre);
  milkyway.quaternion.copy(level);
  scene.add(milkyway);

  const entries = galaxies.map((galaxy) => {
    const entry = localGroupEntry(galaxy);
    return { ...entry, at: entry.id === 'milkyway' ? centre : fromSky(galaxy) };
  });
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  portraits = createPortraits(view);
  for (const near of GALLERY) if (byId.has(near.id)) NEIGHBOURS[near.id] = near; // 刚出本星系群边界的两个
  for (const [id, photo] of Object.entries(NEIGHBOURS)) {
    const { galaxy, at } = byId.get(id);
    portraits.add({ ...photo, id, ra: galaxy.ra, dec: galaxy.dec }, at);
  }

  const clouds = [];
  const lightYear = KLY / 1000;
  for (const entry of entries) {
    if (entry.id === 'milkyway' || NEIGHBOURS[entry.id]) continue;
    clouds.push({ entry, half: (entry.galaxy.half || 900) * lightYear, cloud: null });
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
  const field = galaxyCrowd(neighbours, await loadShapes(neighbours.count));
  field.wear().then(view.invalidate);
  field.renderOrder = -5;
  scene.add(field);

  // ── 点得到的东西 ────────────────────────────────────────
  for (const entry of entries) {
    const { id, at, dot, galaxy, wiki } = entry;
    const photo = portraits.all.get(id), half = clouds.find((each) => each.entry === entry)?.half;
    const see = photo?.see ?? half * 11, credit = NEIGHBOURS[id] && photoNote(NEIGHBOURS[id]);
    view.add({
      id, text: id === 'milkyway' ? '银河系 · 我们在这里' : entry.short || entry.name,
      kind: id === 'milkyway' ? 'here' : id === 'm31' ? 'major' : wiki ? '' : 'minor',
      priority: PRIORITY[id] || (wiki ? 5 : 2 - galaxy.d * 0.2), position: at, dot, radius: id === 'milkyway' ? 50 * KLY : photo ? photo.radius * 0.8 : half * 1.5,
      nearest: id === 'milkyway' ? 800 * KLY : see * 0.35,
      view: id === 'milkyway' ? 0.32 : see,
      visible: wiki ? null : ({ distance }) => distance < 1.9,
      angle: photo?.angle ? () => view.anglesOf(photo.angle) : null,
      card: () => ({
        title: entry.name, subtitle: `${entry.kind}${entry.en && entry.en !== entry.name ? ` · ${entry.en}` : ''}`,
        text: entry.text, facts: entry.facts, wiki, wikiLanguage: entry.wikiLanguage,
        note: credit?.note, links: credit && [credit.source],
        actions: id === 'milkyway' ? [{ label: '进入银河系', scale: 'galaxy' }] : null,
      }),
    });
  }

  view.beforeDraw(({ distance }, camera) => {
    const across = 100 * KLY * view.pixelsPerUnit(camera.position.distanceTo(centre));
    const shown = milkyway.worn() ? smoothstep(across, byId.get('milkyway').dot * 0.6, byId.get('milkyway').dot * 2) : 0;
    milkyway.fade(shown);
    marks.set(byId.get('milkyway').index, centre, null, null, 1 - shown);
    portraits.update(camera);
    for (const { id, at, shown: seen } of portraits.all.values()) marks.set(byId.get(id).index, at, null, null, 1 - seen);
    for (const each of clouds) {
      const { entry, half } = each;
      const across = 2 * half * view.pixelsPerUnit(camera.position.distanceTo(entry.at));
      const shown = smoothstep(across, entry.dot * 0.7, entry.dot * 2.4);
      if (shown && !each.cloud) scene.add(each.cloud = starCloud(entry.galaxy, half, entry.at));
      each.cloud?.show(shown, across);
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

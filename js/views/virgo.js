// 室女座超星系团: 1 单位 = 1 百万秒差距 (326 万光年)。每个点都是一个真实的星系, 金色的属于这个超星系团。
// 其中七十来个有名的, 走近了就是它们自己的照片, 按真实的大小和倾角摆着 (js/portraits.js)
import { equatorialToCartesian } from '../astro.js';
import { VIRGO, localGroupEntry } from '../catalog.js';
import { GALLERY, MEMBERS, groupOf, photoNote } from '../catalog-galaxies.js';
import { h } from '../dom.js';
import { galaxyCrowd, loadShapes, without } from '../galaxy-crowd.js';
import { MPC, OTHERS, OURS, REACH, loadGalaxies, membership, spotlight, within } from '../galaxy-field.js';
import { createPortraits } from '../portraits.js';
import { createSpaceView, loadJson, run } from '../space-view.js';
import { dots, fromSky, ribbon, toSky } from '../view-kit.js';

const { THREE } = window;
const RADIUS = 17; // 百万秒差距: 以室女座星系团为中心, 本星系群正好在边上
const PRIORITY = { localgroup: 20, virgo: 19, cena: 12, m81: 11, sculptor: 10, m101: 9, uma: 9, leo: 8 };
const SIZE = { virgo: 2.2, uma: 1.8, virgow: 2, cena: 1.2, m81: 1.1, sculptor: 1.1, fornax: 1.4 }; // 大致半径, 百万秒差距
const FAMOUS = ['m51', 'm104', 'ngc5457', 'm87', 'm82', 'ngc5128', 'ngc1300', 'antennae']; // 底部的快捷按钮
const CHIPS = ['virgo', ...FAMOUS, 'localgroup', 'm81', 'cena', 'sculptor', 'leo', 'uma', 'fornax'];

const about = (value) => { // 两位有效数字的光年
  const [unit, name] = value >= 1e8 ? [1e8, '亿'] : [1e4, '万'];
  return `约 ${Number((value / unit).toPrecision(2)).toLocaleString('zh-CN')} ${name}光年`;
};

run(async () => {
  let light = null, portraits = null;
  const [galaxies, members] = await Promise.all([loadGalaxies(), loadJson('data/local_group_3d.json')]);
  const shapes = await loadShapes(galaxies.count);
  const { smoothstep } = THREE.MathUtils;
  const view = createSpaceView({
    scale: 'virgo-supercluster', metres: MPC, limits: [1.5, REACH.virgo], reach: 45, gateway: 'localgroup',
    home: { target: [-2.5, -0.5, -8.5], distance: 37, yaw: 1.05, pitch: 0.36 },
    source: '2MASS 红移巡天（Huchra 等 2012），近处用实测距离，更远的按退行速度估算。背景里的小照片：DESI 遗珍巡天、斯隆数字巡天',
    frame: { toView: fromSky, toSky }, onFocus: (item) => light?.focus(item), up: (pose) => portraits?.up(pose),
  });
  const { scene } = view;

  const places = VIRGO.map((group) => ({ ...group, at: fromSky(equatorialToCartesian(group.ra, group.dec, group.d)), size: SIZE[group.id] ?? 0.9 }));
  const heart = places.find(({ id }) => id === 'virgo').at;
  const inside = (at) => fromSky(at).distanceTo(heart) < RADIUS;
  const field = galaxyCrowd(galaxies, shapes, { paint: membership(inside), skip: without(GALLERY) });
  field.wear().then(view.invalidate);
  field.renderOrder = -5; // 先画, 前面的星系才挡得住它们
  scene.add(field);

  // 本星系群的一百来个成员, 退远后缩成一个点
  const locals = dots(members.length, { depth: false });
  members.map(localGroupEntry).forEach(({ galaxy, colour, dot }, i) => locals.set(i, fromSky(galaxy), colour, dot, 1));
  const here = dots(1, { depth: false });
  here.set(0, new THREE.Vector3(), '#ffd98a', 9);
  scene.add(locals, here);

  const span = ribbon([new THREE.Vector3(), heart.clone().multiplyScalar(0.5), heart], { colour: '#ffffff', opacity: 0.42, width: 1.2, dashes: 24, depth: false });
  span.renderOrder = 1;
  scene.add(span);
  view.add({
    id: 'gap', text: '离我们 5,400 万光年', kind: 'region', centred: true, priority: 14, position: heart.clone().multiplyScalar(0.5),
    visible: ({ distance }) => distance > 16 && distance < 75 && !view.focused,
  });

  // ── 有照片的星系 ────────────────────────────────────────
  portraits = createPortraits(view);
  const gallery = GALLERY.map((galaxy) => ({ ...galaxy, at: fromSky(equatorialToCartesian(galaxy.ra, galaxy.dec, galaxy.d)) }));
  const named = new Map([...places, ...gallery].map(({ id, short }) => [id, short]));
  const marks = dots(gallery.length, { depth: false });
  marks.renderOrder = 1;
  scene.add(marks);
  gallery.forEach((galaxy, i) => {
    const { id, name, short, en, kind, d, d25, look, at, text, facts, wiki, wikiLanguage } = galaxy;
    const { radius, see, angle } = portraits.add(galaxy, at);
    marks.set(i, at, look === 'ball' ? '#ffd9a0' : '#d4e2ff', 3.4, 1);
    const next = gallery[(i + 1) % gallery.length], group = groupOf(id), { note, source } = photoNote(galaxy);
    view.add({
      id, text: short, priority: FAMOUS.includes(id) ? 7 : 4, position: at, dot: 3.4, radius: radius * 0.8, nearest: see * 0.33, view: see,
      visible: () => view.camera.position.distanceTo(at) < 7, angle: angle && (() => view.anglesOf(angle)),
      card: () => ({
        title: name, subtitle: `${kind} · ${en}`, text, note, wiki, wikiLanguage, links: [source],
        facts: [['离我们', about(d * 3.26156e6)], ['直径', about(d25 / 3437.747 * d * 3.26156e6)], ...facts],
        related: group && [group, ...MEMBERS[group].filter((other) => other !== id && named.has(other)).slice(0, 3)].map((other) => ({ label: named.get(other), focus: other })),
        actions: [{ label: '下一个星系', focus: next.id }],
      }),
    });
  });

  for (const { id, name, short, en, kind, text, facts, wiki, wikiLanguage, at, size } of places) {
    const mine = id === 'localgroup';
    view.add({
      id, text: mine ? '本星系群 · 我们在这里' : short, kind: mine ? 'here' : id === 'virgo' ? 'major' : '', priority: PRIORITY[id] || 6,
      position: at, dot: mine ? 9 : 4, radius: mine ? 0 : size, nearest: mine ? REACH.localgroup : 2.5,
      view: mine ? 16 : size * 5.5, visible: mine ? null : ({ distance }) => distance > 1.2, // 贴着某个星系看时, 群的名字就碍事了
      card: () => ({
        title: name, subtitle: `${kind} · ${en}`, text, facts, wiki, wikiLanguage, actions: mine ? [{ label: '进入本星系群', scale: 'localgroup' }] : null,
        related: MEMBERS[id]?.slice(0, 8).map((member) => ({ label: named.get(member), focus: member })),
      }),
    });
  }

  light = spotlight(scene, Object.fromEntries(places.filter(({ id }) => id !== 'localgroup').map(({ id, at, size }) => [id, () => within(galaxies, at, size)])));
  view.onFrame((dt) => light.step(dt));
  view.beforeDraw(({ distance }, camera) => {
    const close = 1 - smoothstep(Math.log(distance), Math.log(0.3), Math.log(4)); // 贴着一个星系看时, 远处的点退到背景里去
    field.fade(light.dim * (1 - 0.45 * close));
    field.grow(1 - 0.35 * close);
    portraits.update(camera);
    gallery.forEach(({ id, at }, i) => marks.set(i, null, null, null, (1 - portraits.all.get(id).shown) * (1 - smoothstep(camera.position.distanceTo(at), 14, 26))));
    marks.changed();
    const away = smoothstep(Math.log(distance), Math.log(REACH.localgroup), Math.log(34));
    locals.grow(1 - 0.7 * away);
    locals.fade(1 - away);
    here.fade(away);
    span.fade(smoothstep(distance, 13, 22) * (1 - smoothstep(distance, 60, 95)));
  });

  view.hud.append(h('ul', { id: 'legend' },
    h('li', { style: { '--dot': OURS } }, '室女座超星系团'), h('li', { style: { '--dot': OTHERS } }, '外面的邻居')));
  view.ready(CHIPS.map((id) => ({ id, label: named.get(id) })));
});

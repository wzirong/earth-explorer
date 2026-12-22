// 室女座超星系团: 1 单位 = 1 百万秒差距 (326 万光年)。每个点都是一个真实的星系, 金色的属于这个超星系团
import { equatorialToCartesian } from '../astro.js';
import { VIRGO, localGroupEntry } from '../catalog.js';
import { h } from '../dom.js';
import { MPC, OTHERS, OURS, REACH, galaxyDots, loadGalaxies, membership, spotlight, within } from '../galaxy-field.js';
import { createSpaceView, loadJson, run } from '../space-view.js';
import { dots, fromSky, ribbon, toSky } from '../view-kit.js';

const { THREE } = window;
const RADIUS = 17; // 百万秒差距: 以室女座星系团为中心, 本星系群正好在边上
const PRIORITY = { localgroup: 20, virgo: 19, m87: 5, cena: 12, m81: 11, sculptor: 10, m101: 9, uma: 9, leo: 8 };
const SIZE = { virgo: 2.2, uma: 1.8, virgow: 2, cena: 1.2, m81: 1.1, sculptor: 1.1, m87: 0.25 }; // 大致半径, 百万秒差距

run(async () => {
  let light = null;
  const [galaxies, members] = await Promise.all([loadGalaxies(), loadJson('data/local_group_3d.json')]);
  const { smoothstep } = THREE.MathUtils;
  const view = createSpaceView({
    scale: 'virgo-supercluster', metres: MPC, limits: [1.5, REACH.virgo], reach: 45, gateway: 'localgroup',
    home: { target: [-2.5, -0.5, -8.5], distance: 37, yaw: 1.05, pitch: 0.36 },
    source: '2MASS 红移巡天（Huchra 等 2012），3,600 万光年以内用实测距离（Karachentsev 等 2013），更远的按退行速度估算',
    frame: { toView: fromSky, toSky }, onFocus: (item) => light?.focus(item),
  });
  const { scene } = view;

  const places = VIRGO.map((group) => ({ ...group, at: fromSky(equatorialToCartesian(group.ra, group.dec, group.d)), size: SIZE[group.id] ?? 0.9 }));
  const heart = places.find(({ id }) => id === 'virgo').at;
  const inside = (at) => fromSky(at).distanceTo(heart) < RADIUS;
  const field = galaxyDots(galaxies, { paint: membership(inside) });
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

  for (const { id, name, short, en, kind, text, facts, wiki, wikiLanguage, at, size } of places) {
    const mine = id === 'localgroup';
    view.add({
      id, text: mine ? '本星系群 · 我们在这里' : short, kind: mine ? 'here' : id === 'virgo' ? 'major' : '', priority: PRIORITY[id] || 6,
      position: at, dot: mine ? 9 : 4, radius: mine ? 0 : size, nearest: mine ? REACH.localgroup : 2.5,
      view: mine ? 16 : size * 5.5, visible: id === 'm87' ? ({ distance }) => distance < 18 : null,
      card: () => ({ title: name, subtitle: `${kind} · ${en}`, text, facts, wiki, wikiLanguage, actions: mine ? [{ label: '进入本星系群', scale: 'localgroup' }] : null }),
    });
  }

  light = spotlight(scene, Object.fromEntries(places.filter(({ id }) => id !== 'localgroup').map(({ id, at, size }) => [id, () => within(galaxies, at, size)])));
  view.onFrame((dt) => light.step(dt));
  view.beforeDraw(({ distance }) => {
    field.fade(light.dim);
    const away = smoothstep(Math.log(distance), Math.log(REACH.localgroup), Math.log(34));
    locals.grow(1 - 0.7 * away);
    locals.fade(1 - away);
    here.fade(away);
    span.fade(smoothstep(distance, 13, 22) * (1 - smoothstep(distance, 60, 95)));
  });

  view.hud.append(h('ul', { id: 'legend' },
    h('li', { style: { '--dot': OURS } }, '室女座超星系团'), h('li', { style: { '--dot': OTHERS } }, '外面的邻居')));
  view.ready(places.map(({ id, short }) => ({ id, label: short })));
});

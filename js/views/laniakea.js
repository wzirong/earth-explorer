// 拉尼亚凯亚: 1 单位 = 1 百万秒差距。约两万个真实星系, 金色的属于拉尼亚凯亚
import { equatorialToCartesian } from '../astro.js';
import { LANIAKEA } from '../catalog.js';
import { h } from '../dom.js';
import { MPC, OTHERS, OURS, REACH, galaxyDots, inLaniakea, loadGalaxies, membership, spotlight, within } from '../galaxy-field.js';
import { createSpaceView, run } from '../space-view.js';
import { dots, fromSky, ribbon, toSky } from '../view-kit.js';

const { THREE } = window;
const PRIORITY = { milkyway: 20, attractor: 19, virgo: 12, perseuspisces: 11, coma: 10, pavoindus: 9, hydracen: 8 };
const SIZE = { attractor: 7, virgo: 6, perseuspisces: 7, coma: 4.5, pavoindus: 7, hydracen: 6, southern: 6 }; // 大致半径, 百万秒差距

run(async () => {
  const galaxies = await loadGalaxies();
  let light = null;
  const { smoothstep } = THREE.MathUtils;
  const view = createSpaceView({
    scale: 'laniakea', metres: MPC, limits: [12, REACH.laniakea], reach: 140, gateway: 'milkyway',
    home: { target: [-12, 0, -6], distance: 232, yaw: 0.28, pitch: 0.42 },
    source: '星系位置 2MASS 红移巡天（Huchra 等 2012），范围按 Tully 等 2014：以巨引源为中心、半径 2.6 亿光年',
    frame: { toView: fromSky, toSky }, onFocus: (item) => light?.focus(item),
  });
  const { scene } = view;

  const field = galaxyDots(galaxies, { from: 0, paint: membership(inLaniakea) });
  const here = dots(1, { depth: false });
  here.set(0, new THREE.Vector3(), '#ffffff', 9);
  here.renderOrder = 3;
  scene.add(field, here);

  const places = LANIAKEA.map((entry) => ({ ...entry, at: fromSky(equatorialToCartesian(entry.ra, entry.dec, entry.d)) }));
  const centre = places.find(({ id }) => id === 'attractor').at;
  const span = ribbon([new THREE.Vector3(), centre.clone().multiplyScalar(0.5), centre], { colour: '#ffffff', opacity: 0.5, width: 1.2, dashes: 24, depth: false });
  span.renderOrder = 2;
  scene.add(span);
  view.add({
    id: 'gap', text: '离我们 2.1 亿光年', kind: 'region', centred: true, priority: 14, position: centre.clone().multiplyScalar(0.5),
    visible: ({ distance }) => distance > 115 && distance < 420 && !view.focused,
  });

  for (const { id, name, short, en, kind, text, facts, wiki, wikiLanguage, at } of places) {
    const mine = id === 'milkyway';
    view.add({
      id, text: mine ? '银河系 · 我们在这里' : short, kind: mine ? 'here' : id === 'attractor' ? 'major' : '', priority: PRIORITY[id] || 6,
      position: at, dot: mine ? 9 : 4, radius: mine ? 0 : SIZE[id], nearest: mine ? REACH.virgo : 14, view: mine ? 135 : SIZE[id] * 7,
      visible: mine ? null : ({ distance }) => distance < 700,
      card: () => ({
        title: name, subtitle: `${kind} · ${en}`, text, facts, wiki, wikiLanguage,
        actions: mine || id === 'virgo' ? [{ label: '进入室女座超星系团', scale: 'virgo-supercluster' }] : null,
      }),
    });
  }

  light = spotlight(scene, Object.fromEntries(places.filter(({ id }) => SIZE[id]).map(({ id, at }) => [id, () => within(galaxies, at, SIZE[id])])));
  view.onFrame((dt) => light.step(dt));
  view.beforeDraw(({ distance }) => {
    field.fade(light.dim);
    field.grow(1 + 1.6 * smoothstep(Math.log(distance), Math.log(REACH.virgo), Math.log(230)));
    here.fade(smoothstep(distance, 112, 150));
    span.fade(smoothstep(distance, 112, 150) * (1 - smoothstep(distance, 330, 520)));
  });

  let inside = 0;
  for (let i = 0; i < galaxies.count; i++) if (inLaniakea(galaxies.at(i))) inside++;
  view.hud.append(h('ul', { id: 'legend' },
    h('li', { style: { '--dot': OURS } }, `拉尼亚凯亚 ${inside.toLocaleString('zh-CN')}`),
    h('li', { style: { '--dot': OTHERS } }, `外面的邻居 ${(galaxies.count - inside).toLocaleString('zh-CN')}`)));
  view.ready(places.map(({ id, short }) => ({ id, label: short })));
});

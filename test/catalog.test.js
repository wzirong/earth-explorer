import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GALAXY, GRB_RING, LANIAKEA, LANIAKEA_ATTRACTOR, LOCAL_GROUP, OBSERVABLE, SOLAR, VIRGO,
  catalogSearchEntries, distanceText, localGroupEntry, localGroupSearchEntry,
} from '../js/catalog.js';
import { PLANET_IDS, equatorialToCartesian } from '../js/astro.js';
import { buildIndex, search } from '../js/search.js';
import { GALLERY } from '../js/catalog-galaxies.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const separation = (a, b) => {
  const rad = Math.PI / 180;
  const cos = Math.sin(a.dec * rad) * Math.sin(b.dec * rad) + Math.cos(a.dec * rad) * Math.cos(b.dec * rad) * Math.cos((a.ra - b.ra) * rad);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / rad;
};
const find = (list, id) => list.find((entry) => entry.id === id);

// NASA/IPAC Extragalactic Database: [赤经, 赤纬, 红移]
const NED = {
  egs: [215.1456, 53.0043, 7.7302], gnz11: [189.1061, 62.242, 10.957], jades: [53.0829, -27.8556, 14.1796],
  ic1101: [227.7337, 5.7448, 0.07805], shapley: [196.491, -33.067, 0.0507], piscescetus: [9.224, -20.425],
};

test('可观测宇宙里的天体位置与 NED 一致', () => {
  for (const [id, [ra, dec, z]] of Object.entries(NED)) {
    const entry = find(OBSERVABLE, id);
    assert.ok(separation(entry, { ra, dec }) < 0.1, `${id} 偏了 ${separation(entry, { ra, dec })}°`);
    if (z) assert.equal(entry.z, z);
  }
});

test('距离是共动距离, 不是红移, 也不是光行时间', () => {
  assert.ok(Math.abs(find(OBSERVABLE, 'jades').d - 33.75) < 0.1, 'JADES-GS-z14-0 应在约 337 亿光年外');
  assert.ok(Math.abs(find(OBSERVABLE, 'egs').d - 29.5) < 0.1);
  assert.ok(Math.abs(find(OBSERVABLE, 'hercules').d - 16.5) < 0.6);
  for (const { id, d } of OBSERVABLE) assert.ok(d === null || (d >= 0 && d < 46.5), `${id} 超出可观测宇宙`);
  assert.equal(distanceText(33.75), '约 338 亿光年');
  assert.equal(distanceText(0.00254), '约 254 万光年');
  assert.equal(distanceText(0), null);
});

test('同一个天体在不同视图里方向一致', () => {
  const attractor = find(LANIAKEA, 'attractor');
  assert.ok(separation(attractor, LANIAKEA_ATTRACTOR) < 0.01);
  assert.ok(separation(find(OBSERVABLE, 'laniakea'), LANIAKEA_ATTRACTOR) < 0.01);
  assert.ok(separation(find(VIRGO, 'virgo'), find(LANIAKEA, 'virgo')) < 0.1);
  assert.ok(separation(find(GALLERY, 'm87'), find(VIRGO, 'virgo')) < 0.1);
});

test('每个星系群标签所在的位置, 数据里真的有一群星系', () => {
  const { count, xyz } = read('data/galaxies.json');
  for (const [list, radius, least] of [[VIRGO, 1.5, 5], [LANIAKEA, 5, 25]]) {
    for (const { id, name, ra, dec, d } of list) {
      if (!d || id === 'attractor') continue; // 巨引源在银河系尘埃后面, 红外巡天也看不全
      const centre = equatorialToCartesian(ra, dec, d);
      let nearby = 0;
      for (let i = 0; i < count; i++) if (Math.hypot(xyz[i * 3] / 100 - centre.x, xyz[i * 3 + 1] / 100 - centre.y, xyz[i * 3 + 2] / 100 - centre.z) < radius) nearby++;
      assert.ok(nearby >= least, `${name} 附近只有 ${nearby} 个星系`);
    }
  }
});

test('卡片上写的距离就是图上摆的距离', () => {
  const light = (text) => { const m = /([\d.,]+) ?(万|亿)?光年/.exec(text); return Number(m[1].replace(/,/g, '')) * { 万: 1e4, 亿: 1e8 }[m[2]]; };
  for (const { name, d, facts } of [...VIRGO, ...LANIAKEA]) {
    const told = facts?.find(([label]) => label === '离我们')?.[1];
    if (told) assert.ok(Math.abs(light(told) / (d * 3.26156e6) - 1) < 0.08, `${name}: 写的是 ${told}, 摆在 ${(d * 3.26156e6 / 1e4).toFixed(0)} 万光年`);
  }
});

test('伽马暴环和类星体群用的是论文里的位置', () => {
  assert.equal(GRB_RING.length, 9);
  const ring = find(OBSERVABLE, 'grbring');
  for (const [name, z, ra, dec] of GRB_RING) {
    assert.ok(z >= 0.78 && z <= 0.86, name);
    assert.ok(separation(ring, { ra, dec }) < 28, `${name} 离环心太远`);
  }
  const { quasars } = read('data/huge_lqg.json');
  assert.equal(quasars.length, 73);
  const group = find(OBSERVABLE, 'hugelqg');
  for (const [ra, dec, z] of quasars) assert.ok(separation(group, { ra, dec }) < 16 && Math.abs(z - group.z) < 0.2);
});

test('银河系里的天体都在盘内或附近, 太阳到银心的距离前后一致', () => {
  const sgr = find(GALAXY, 'sgr');
  assert.ok(sgr.facts.some(([, value]) => value === '2.67 万光年') && sgr.d === 26.7);
  for (const { id, kind, d, b } of GALAXY) { // 恒星、星云都贴着盘面, 只有球状星团离得开
    const height = Math.abs(d * Math.sin(b * Math.PI / 180));
    assert.ok(d < 35 && height < (kind === '球状星团' ? 35 : 2), `${id} 离盘面 ${height.toFixed(1)} 千光年`);
  }
});

test('太阳系条目与轨道计算覆盖同一批行星', () => {
  assert.deepEqual(SOLAR.map(({ id }) => id).sort(), [...PLANET_IDS, 'sun', 'moon'].sort());
});

test('本星系群: 说明里的名字都能在数据里找到, id 不重复', () => {
  const galaxies = read('data/local_group_3d.json');
  const names = new Set(galaxies.map(({ name }) => name));
  for (const name of Object.keys(LOCAL_GROUP)) assert.ok(names.has(name), name);
  const entries = galaxies.map(localGroupEntry);
  assert.equal(new Set(entries.map(({ id }) => id)).size, galaxies.length);
  assert.deepEqual(entries.find(({ id }) => id === 'm31').facts[0], ['离我们', '约 255 万光年']);
  assert.deepEqual(entries.find(({ id }) => id === 'lmc').facts[0], ['离我们', '约 17 万光年']);
});

test('各视图内 id 唯一', () => {
  for (const list of [SOLAR, GALAXY, VIRGO, LANIAKEA, OBSERVABLE]) assert.equal(new Set(list.map(({ id }) => id)).size, list.length);
});

test('搜索能找到天体, 中英文和别名都行', () => {
  const index = buildIndex([...catalogSearchEntries(), ...read('data/local_group_3d.json').map(localGroupEntry).map(localGroupSearchEntry)]);
  const expected = {
    火星: ['solar', 'mars'], mars: ['solar', 'mars'], 仙女座: ['localgroup', 'm31'], M31: ['localgroup', 'm31'], 黑洞: ['galaxy', 'sgr'],
    M87: ['virgo-supercluster', 'm87'], 室女座星系团: ['virgo-supercluster', 'virgo'], 史隆长城: ['observable', 'sloan'], 巨引源: ['laniakea', 'attractor'], 'JADES': ['observable', 'jades'], IC10: ['localgroup', 'ic10'],
  };
  for (const [query, [scale, focus]] of Object.entries(expected)) {
    const [hit] = search(index, query);
    assert.deepEqual([hit?.scale, hit?.focus], [scale, focus], query);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { bodyFrame, spinRate } from '../js/astro.js';
import { EVENTS, MINOR, MOONS, PROBES, REGIONS, SOLAR } from '../js/catalog.js';
import { LOOKS, RINGLETS } from '../js/looks.js';
import { SATELLITE_IDS } from '../js/moons.js';
import { todaysSpots } from '../js/sunspots.js';

globalThis.window = { THREE: {} }; // 贴图管理本身不画东西, 只借用这个名字
const { outfit } = await import('../js/wardrobe.js');
const file = (path) => new URL(`../${path}`, import.meta.url);
const SUFFIX = { map: '', small: '-small', relief: '-relief', layers: '-layers', fine: '-8k' };

test('太阳系里的名单: id 不重复, 卫星都有行星和轨道, 其余都知道怎么转', () => {
  const ids = [SOLAR, MOONS, MINOR, PROBES, REGIONS, EVENTS].flat().map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(MOONS.map(({ id }) => id).sort(), [...SATELLITE_IDS].sort());
  for (const { id, parent } of MOONS) assert.ok(SOLAR.some((planet) => planet.id === parent), `${id} 绕着谁`);
  for (const { id } of [...SOLAR.filter((body) => body.id !== 'moon'), ...MINOR]) assert.ok(Number.isFinite(spinRate(id)) && bodyFrame(id, new Date()), id);
  for (const { id, name, text, wiki, radius } of [SOLAR, MOONS, MINOR, PROBES].flat()) assert.ok(name && text && wiki && radius > 0, id);
});

test('每个天体要用的贴图和模型都在, 没有多余的', () => {
  const wanted = new Set(['saturn-rings.webp']), models = new Set();
  for (const { id } of [SOLAR, MOONS, MINOR, PROBES].flat()) {
    if (id === 'sun') continue;
    const look = LOOKS[id];
    assert.ok(look, `${id} 长什么样`);
    if (look.model) models.add(`${look.model}.glb`);
    if (!look.has) continue;
    for (const name of ['small', ...Object.keys(look.has)]) wanted.add(`${id}${SUFFIX[name]}.webp`);
  }
  assert.deepEqual(readdirSync(file('textures/planets')).filter((name) => name.endsWith('.webp')).sort(), [...wanted].sort());
  assert.deepEqual(readdirSync(file('models')).sort(), [...models].sort());
  for (const name of models) {
    const glb = readFileSync(file(`models/${name}`));
    assert.equal(glb.toString('latin1', 0, 4), 'glTF', name);
    assert.equal(glb.readUInt32LE(8), glb.length, `${name} 的长度`);
    const info = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    assert.ok(info.nodes.length && info.meshes.length && info.materials.every((each) => each.pbrMetallicRoughness.baseColorFactor.length === 4), name);
  }
  for (const id of Object.keys(RINGLETS)) assert.ok(LOOKS[id], id);
  assert.ok(existsSync(file('textures/planets/saturn-rings.webp')));
});

test('离得越近, 贴图越细; 手机上不用 8K 的', () => {
  const has = { map: true, relief: true, fine: true };
  assert.deepEqual(outfit(1, has), []);
  assert.deepEqual(outfit(60, has), ['small']);
  assert.deepEqual(outfit(600, has), ['small', 'map', 'relief']);
  assert.deepEqual(outfit(2000, has), ['small', 'map', 'relief', 'fine']);
  assert.deepEqual(outfit(2000, has, true), ['small', 'map', 'relief']);
  assert.deepEqual(outfit(600, { map: true }), ['small', 'map']);
});

test('太阳黑子: 只要最近一天、有面积的, 大的在前', () => {
  const region = (number, day, latitude, carrington_longitude, area) => ({ region: number, observed_date: day, latitude, carrington_longitude, area });
  const spots = todaysSpots([
    region(1, '2026-12-20', 10, 100, 500), region(2, '2026-12-21', -16, 316, 50), region(3, '2026-12-21', 5, 20, 200), region(4, '2026-12-21', 5, 20, null),
    region(2, '2026-12-21', -16, 316, 50), region(5, '2026-12-22', 1, 2, null), null, { observed_date: '2026-12-21' },
  ]);
  assert.deepEqual(spots.map(({ region: number }) => number), [3, 2]);
  assert.ok(Math.abs(spots[1].radius - 0.01) < 1e-9 && spots[1].lon === 316 && spots[1].lat === -16);
  for (const nonsense of [null, undefined, {}, 'x', []]) assert.deepEqual(todaysSpots(nonsense), []);
});

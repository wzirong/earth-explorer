import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANET_IDS, comovingDistance, distance, equatorialToCartesian, orbitPath, planetPosition, subsolarPoint, terminator, wrapDegrees,
} from '../js/astro.js';

// NASA JPL Horizons, 日心黄道 J2000 坐标 (AU), 2026-12-22 00:00 TDB
const HORIZONS = {
  mercury: [-0.1523221, -0.4397859, -0.0219708],
  venus: [-0.414058, 0.5863113, 0.0319486],
  earth: [0.0041271, 0.9837135, -0.0000642],
  mars: [-0.9168372, 1.3590319, 0.0509607],
  jupiter: [-3.9399673, 3.592983, 0.0732265],
  saturn: [9.137098, 2.212599, -0.4022462],
  uranus: [8.6402115, 17.3990935, -0.04741],
  neptune: [29.8224295, 1.6385254, -0.7209965],
  pluto: [20.1835589, -29.2824658, -2.7042346],
};

test('行星位置与 JPL Horizons 相差不到 0.1 度', () => {
  const date = new Date('2026-12-22T00:00:00Z');
  assert.deepEqual(PLANET_IDS.sort(), Object.keys(HORIZONS).sort());
  for (const [id, [x, y, z]] of Object.entries(HORIZONS)) {
    const p = planetPosition(id, date);
    const q = { x, y, z };
    const cos = (p.x * x + p.y * y + p.z * z) / (distance(p) * distance(q));
    const degrees = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
    assert.ok(degrees < 0.1, `${id} 偏了 ${degrees.toFixed(3)}°`);
    assert.ok(Math.abs(distance(p) / distance(q) - 1) < 0.001, `${id} 日距不对`);
  }
});

test('轨道是闭合的, 行星就在自己的轨道上', () => {
  const date = new Date('2026-12-22T00:00:00Z');
  for (const id of PLANET_IDS) {
    const path = orbitPath(id, date, 720);
    assert.ok(distance(path[0], path[720]) < 1e-9);
    const planet = planetPosition(id, date);
    const nearest = Math.min(...path.map((point) => distance(point, planet)));
    assert.ok(nearest < distance(planet) * 0.006, `${id} 离轨道 ${nearest} AU`);
  }
});

test('太阳直射点与 astropy 一致, 经度方向没有反', () => {
  const cases = [
    ['2026-12-22T00:00:00Z', -23.437, 179.578],
    ['2026-12-22T06:00:00Z', -23.437, 89.61],
    ['2026-12-22T18:00:00Z', -23.434, -90.329],
    ['2026-03-20T14:46:00Z', 0, -39.65],
    ['2026-06-21T08:24:00Z', 23.438, 54.446],
  ];
  for (const [time, lat, lon] of cases) {
    const point = subsolarPoint(new Date(time));
    assert.ok(Math.abs(point.lat - lat) < 0.05, `${time} 纬度 ${point.lat}`);
    assert.ok(Math.abs(wrapDegrees(point.lon - lon)) < 0.05, `${time} 经度 ${point.lon}`);
  }
});

test('晨昏线上每一点离直射点都是 90 度, 春分那天也不例外', () => {
  for (const time of ['2026-12-22T06:00:00Z', '2026-03-20T14:46:00Z']) {
    const sun = subsolarPoint(new Date(time));
    const s = equatorialToCartesian(sun.lon, sun.lat);
    for (const [lon, lat] of terminator(new Date(time), 36)) {
      const p = equatorialToCartesian(lon, lat);
      assert.ok(Math.abs(p.x * s.x + p.y * s.y + p.z * s.z) < 1e-9);
    }
  }
});

test('共动距离与 astropy Planck18 相差不到 0.3%', () => {
  const reference = { 0.004: 0.058, 0.073: 1.037, 1.27: 13.101, 2: 17.313, 10.957: 32.066, 14.44: 33.861 };
  for (const [z, gly] of Object.entries(reference)) {
    assert.ok(Math.abs(comovingDistance(Number(z)) / gly - 1) < 0.01, `z=${z}: ${comovingDistance(Number(z))}`);
  }
  assert.ok(Math.abs(comovingDistance(1e8) - 46.5) < 0.5, '可观测宇宙半径约 465 亿光年');
});

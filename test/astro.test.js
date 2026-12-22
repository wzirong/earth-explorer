import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANET_IDS, bodyFrame, comovingDistance, cosmicAge, distance, equatorialToCartesian, facing, moonPosition, orbitPath, planetPosition, subsolarPoint, discBasis, fromGalactic, fromSupergalactic, redshiftAt, terminator, toGalactic, toSupergalactic, wrapDegrees,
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

// ── 月球和自转, 参考值来自 NASA JPL Horizons ────────────────
const angle = (a, b) => {
  const cos = (a.x * b.x + a.y * b.y + a.z * b.z) / (distance(a) * distance(b));
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
};

test('月球位置误差小于半度', () => {
  for (const [when, x, y, z] of [
    ['2026-12-22T00:00:00Z', 1.184546606965733e-3, 2.099599391529413e-3, 2.127214896400993e-4],
    ['1995-03-07T00:00:00Z', 1.739879181159806e-3, 2.05285409017024e-3, -5.417986086990405e-5],
  ]) {
    const moon = moonPosition(new Date(when));
    assert.ok(angle(moon, { x, y, z }) < 0.5, `${when} 偏了 ${angle(moon, { x, y, z })}°`);
    assert.ok(Math.abs(distance(moon) / Math.hypot(x, y, z) - 1) < 0.005);
  }
});

test('行星此刻朝着地球的是哪一面', () => {
  const when = new Date('2026-12-22T00:00:00Z');
  const earth = planetPosition('earth', when);
  // [从地球看圆面中央的东经, 纬度]; Horizons 对正转的行星用西经, 这里换成了东经
  const HORIZONS = {
    mercury: [-249.39164, -3.215385], venus: [74.492034, -1.970778], mars: [-332.744182, 23.066462], jupiter: [-99.020862, -0.518099],
    saturn: [-155.254824, -7.589045], uranus: [82.064948, 73.616831], neptune: [-155.897378, -20.024758], pluto: [34.565904, 59.823344],
  };
  for (const [id, [lon, lat]] of Object.entries(HORIZONS)) {
    const delay = distance(planetPosition(id, when), earth) * 499.004784; // 光走过来要这么多秒, 我们看到的是那时候的它
    const then = new Date(when.getTime() - delay * 1000);
    const planet = planetPosition(id, then);
    const seen = facing(bodyFrame(id, then), { x: earth.x - planet.x, y: earth.y - planet.y, z: earth.z - planet.z });
    assert.ok(Math.abs(seen.lat - lat) < 1.6, `${id} 纬度 ${seen.lat.toFixed(2)}, 应为 ${lat}`);
    assert.ok(Math.abs(wrapDegrees(seen.lon - lon)) < 3, `${id} 经度 ${wrapDegrees(seen.lon).toFixed(2)}, 应为 ${wrapDegrees(lon).toFixed(2)}`);
  }
});

test('地球的朝向与太阳直射点一致, 月球正面朝着地球', () => {
  for (const when of ['2026-12-22T05:00:00Z', '2026-06-21T18:30:00Z', '2000-03-20T07:35:00Z']) {
    const date = new Date(when);
    const earth = planetPosition('earth', date);
    const noon = facing(bodyFrame('earth', date), { x: -earth.x, y: -earth.y, z: -earth.z });
    const { lat, lon } = subsolarPoint(date);
    assert.ok(Math.abs(noon.lat - lat) < 0.2 && Math.abs(wrapDegrees(noon.lon - lon)) < 0.5, `${when}: ${JSON.stringify(noon)} 应为 ${lat}, ${lon}`);
    const moon = moonPosition(date);
    const near = facing(bodyFrame('moon', date), { x: -moon.x, y: -moon.y, z: -moon.z });
    assert.ok(Math.abs(near.lat) < 0.01 && Math.abs(near.lon) < 0.01);
  }
});

test('三个朝向向量互相垂直, 长度为 1', () => {
  for (const id of [...PLANET_IDS, 'sun', 'moon']) {
    const { prime, east, pole } = bodyFrame(id, new Date('2026-12-22T00:00:00Z'));
    for (const v of [prime, east, pole]) assert.ok(Math.abs(distance(v) - 1) < 1e-9, id);
    for (const [a, b] of [[prime, east], [east, pole], [pole, prime]]) assert.ok(Math.abs(angle(a, b) - 90) < 1e-6, id);
    // 右手系: prime × east = pole
    assert.ok(Math.abs(prime.y * east.z - prime.z * east.y - pole.x) < 1e-9, id);
  }
});

test('银道坐标和超银道坐标与 astropy 一致', () => {
  const m87 = equatorialToCartesian(187.706, 12.391);
  const lonLat = ({ x, y, z }) => [(Math.atan2(y, x) * 180 / Math.PI + 360) % 360, Math.asin(z) * 180 / Math.PI];
  const [l, b] = lonLat(toGalactic(m87)), [sgl, sgb] = lonLat(toSupergalactic(m87));
  assert.ok(Math.abs(l - 283.77813) < 1e-3 && Math.abs(b - 74.49106) < 1e-3, `${l}, ${b}`);
  for (const back of [fromGalactic(toGalactic(m87)), fromSupergalactic(toSupergalactic(m87))]) assert.ok(Math.hypot(back.x - m87.x, back.y - m87.y, back.z - m87.z) < 1e-8);
  assert.ok(Math.abs(sgl - 102.88071) < 1e-3 && Math.abs(sgb + 2.34789) < 1e-3, `${sgl}, ${sgb}`);
});

test('倾斜的星系盘: 长轴横在天上, 法线与视线的夹角就是倾角', () => {
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const away = equatorialToCartesian(10.6847, 41.269);
  const { u, v, normal } = discBasis(10.6847, 41.269, 38, 77);
  for (const axis of [u, v, normal]) assert.ok(Math.abs(dot(axis, axis) - 1) < 1e-9);
  assert.ok(Math.abs(dot(u, v)) + Math.abs(dot(u, normal)) + Math.abs(dot(v, normal)) < 1e-9);
  assert.ok(Math.abs(dot(u, away)) < 1e-9);
  assert.ok(Math.abs(Math.acos(-dot(normal, away)) * 180 / Math.PI - 77) < 1e-6);
  assert.ok(dot(v, away) > 0.97, '仙女座星系的西北侧离我们近, 东南侧 (方位角 128°) 离我们远');
  // 右手系: u × v = 法线
  assert.ok(Math.abs(u.y * v.z - u.z * v.y - normal.x) + Math.abs(u.z * v.x - u.x * v.z - normal.y) < 1e-9);
});

test('宇宙的年龄与距离换算 (Planck 2018, 与 astropy 一致)', () => {
  for (const [z, age] of [[0, 13.787], [1, 5.851], [3, 2.144], [14.44, 0.2831]]) assert.ok(Math.abs(cosmicAge(z) / age - 1) < 0.006, `z=${z}: ${cosmicAge(z)}`);
  for (const z of [0.07, 1.3, 9]) assert.ok(Math.abs(redshiftAt(comovingDistance(z)) / z - 1) < 1e-4);
});

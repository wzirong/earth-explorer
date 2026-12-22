import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { distance, planetPosition } from '../js/astro.js';
import { bodyPosition, elementsOn, ellipse, ellipsePhase, parkerPosition, pathPosition, pathSoFar, webbPosition } from '../js/small-bodies.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const data = JSON.parse(read('data/small_bodies.json'));

// NASA JPL Horizons, 黄道坐标 (J2000), 天文单位。远处的几颗相对太阳系质心, 其余相对太阳
const DATES = ['1955-11-20T17:30:00Z', '2004-07-01T02:48:00Z', '2026-12-22T12:00:00Z', '2041-04-05T09:00:00Z'].map((text) => new Date(text));
const HORIZONS = {
  ceres: [[2.0299, -2.1175, -0.4363], [-2.2085, 1.187, 0.4436], [-0.5853, 2.5414, 0.1883], [-2.0742, 1.4376, 0.4291]],
  vesta: [[-2.2634, 0.4559, 0.2602], [1.9809, -1.1391, -0.2063], [2.0069, 1.4959, -0.2888], [2.3437, 0.6721, -0.305]],
  eros: [[-1.2273, -0.0308, -0.1965], [1.573, -0.088, 0.2388], [0.847, -1.5667, -0.0348], [1.4209, -1.011, 0.1161]],
  bennu: [[-0.2783, -1.3239, -0.1373], [1.0207, -0.1568, -0.0206], [0.3667, -1.2244, -0.1307], [0.0881, -1.3136, -0.1391]],
  itokawa: [[1.1819, -0.5506, -0.0387], [0.1776, -1.0122, -0.0149], [-0.92, 0.8405, 0.0328], [1.2678, -0.4384, -0.0378]],
  halley: [[-18.1624, 27.5411, -9.5467], [-18.9937, 20.1853, -8.5467], [-19.3102, 27.4776, -9.8429], [-14.5179, 25.2195, -8.1544]],
  haumea: [[-40.5472, 26.5046, 10.9302], [-45.0698, -8.5049, 22.9236], [-36.5266, -24.2327, 23.499], [-27.9718, -32.3515, 21.9097]],
  makemake: [[-20.7424, 38.6623, 15.2305], [-44.6132, 7.9721, 25.1226], [-45.9131, -9.8162, 24.0241], [-43.4811, -20.5839, 21.6049]],
  eris: [[87.8859, 14.107, -38.8232], [88.0221, 32.3391, -24.6558], [85.0417, 39.762, -17.166], [82.1334, 44.0179, -12.1914]],
  sedna: [[95.239, 46.8889, -19.7658], [58.1945, 65.3084, -18.3744], [38.5122, 71.2757, -16.9791], [25.2814, 73.8086, -15.7872]],
  arrokoth: [[-39.5625, -22.1132, 1.4887], [-1.6671, -43.675, 1.7706], [19.1471, -38.5354, 1.2468], [30.2244, -30.2108, 0.7447]],
  voyager1: [[-22.3979, -72.5718, 52.5713], [-32.2616, -137.4732, 99.4637], [-38.4518, -178.3909, 129.0264]],
  voyager2: [[19.9048, -61.0983, -36.1676], [40.0906, -105.9094, -90.2425], [52.7348, -133.9302, -124.2432]],
  pioneer10: [[18.1358, 83.7492, 4.5282], [24.1295, 140.2379, 7.4212], [27.8221, 175.5418, 9.2288]],
  pioneer11: [[9.8598, -62.4426, 16.5699], [29.2794, -111.2495, 28.345], [41.4064, -141.4317, 35.6119]],
  newhorizons: [[21.1, -62.8708, 2.3139], [36.894, -99.8517, 3.7706]],
  atlas3i: [[-2.8188, 14.328, -0.8119], [-17.8457, 188.7488, -11.6603]],
  oumuamua: [[50.9718, 8.0921, 21.5969], [124.1884, 18.9826, 53.6334]],
};
const gap = (at, [x, y, z]) => Math.hypot(at.x - x, at.y - y, at.z - z);

test('矮行星、小行星、彗星的位置与 JPL Horizons 对得上', () => {
  for (const id of Object.keys(data.bodies)) {
    DATES.forEach((date, i) => {
      const truth = HORIZONS[id][i];
      const off = (gap(bodyPosition(data.bodies[id], data.step, date), truth) / Math.hypot(...truth)) * 57.3;
      assert.ok(off < (id === 'bennu' || id === 'itokawa' ? 1.5 : 0.3), `${id} ${date.toISOString()} 偏了 ${off.toFixed(2)}°`);
    });
  }
});

test('探测器和星际来客的航迹', () => {
  for (const [id, rows] of Object.entries(data.paths)) {
    const dates = DATES.slice(-HORIZONS[id].length);
    dates.forEach((date, i) => assert.ok(gap(pathPosition(rows, date), HORIZONS[id][i]) < 0.002, `${id} ${date.toISOString()}`));
    const path = pathSoFar(rows, DATES[2], 200);
    assert.equal(path.length, 200);
    assert.ok(gap(path.at(-1), HORIZONS[id].at(-2)) < 0.002, `${id} 的航迹画到今天`);
    assert.ok(path.every(({ x, y, z }) => Number.isFinite(x + y + z)));
  }
  assert.equal(pathPosition(data.paths.voyager1, new Date('1977-08-01T00:00:00Z')), null, '发射以前没有它');
  assert.ok(Math.abs(distance(pathPosition(data.paths.voyager1, new Date('1977-09-10T00:00:00Z'))) - 1.01) < 0.02, '刚出发时在地球旁边');
  assert.ok(distance(pathSoFar(data.paths.voyager1, DATES[2])[0]) < 1.05, '航迹从地球开始');
});

test('帕克探测器和韦布望远镜', () => {
  const parker = [[0.5949, -0.5003, -0.0412], [0.3763, -0.4458, -0.0279]];
  assert.ok(gap(parkerPosition(data.parker, new Date('2021-06-15T00:00:00Z')), parker[0]) < 0.02);
  assert.ok(gap(parkerPosition(data.parker, DATES[2]), parker[1]) < 0.01);
  assert.equal(parkerPosition(data.parker, new Date('2018-01-01T00:00:00Z')), null);
  let nearest = 9;
  for (let day = 0; day < 90; day += 0.05) nearest = Math.min(nearest, distance(parkerPosition(data.parker, new Date(+DATES[2] + day * 86400000))));
  assert.ok(Math.abs(nearest * 149.5978707 - 6.86) < 0.15, `离太阳中心最近 ${(nearest * 149.6).toFixed(2)} 百万公里`); // 离表面 616 万公里

  const earth = planetPosition('earth', DATES[2]), at = webbPosition(data.webb, DATES[2], earth), truth = [0.0016, 0.01103, -0.0023];
  assert.ok(gap({ x: at.x - earth.x, y: at.y - earth.y, z: at.z - earth.z }, truth) < 0.0004);
  assert.equal(webbPosition(data.webb, new Date('2020-01-01T00:00:00Z'), earth), null);
});

test('椭圆首尾相接, 天体就在自己的椭圆上', () => {
  for (const id of ['ceres', 'halley', 'sedna']) {
    const orbit = elementsOn(data.bodies[id], data.step, DATES[2]), path = ellipse(orbit, 720);
    assert.ok(gap(path[0], Object.values(path.at(-1))) < 1e-9, id);
    const near = path[Math.round(ellipsePhase(orbit) * 720)], here = bodyPosition(data.bodies[id], data.step, DATES[2]);
    assert.ok(gap(near, Object.values(here)) < orbit.a * 0.005, id);
  }
});

test('两万颗小天体的文件: 找得到谷神星, 数字都在合理范围', () => {
  const file = read('data/asteroids.bin');
  assert.equal(file.length % 16, 0);
  const values = new Uint16Array(file.buffer, file.byteOffset, file.length / 2);
  const decode = (k) => {
    const [a, e, i, node, peri, M, H, group] = values.subarray(k * 8, k * 8 + 8);
    return { a: 0.5 * 6000 ** (a / 65535), e: e / 65535, I: (i / 65535) * 180, node: (node / 65536) * 360, peri: (peri / 65536) * 360, M: (M / 65536) * 360, H: (H / 65535) * 32 - 2, group };
  };
  const count = values.length / 8, ceres = elementsOn(data.bodies.ceres, data.step, new Date((data.epoch - 2440587.5) * 86400000));
  assert.ok(count > 20000 && count < 25000, `${count} 颗`);
  const degrees = 180 / Math.PI, found = [0, 1, 2, 3].map(decode).find(({ I }) => Math.abs(I - ceres.I * degrees) < 0.05); // 最亮的几颗排在最前面
  assert.ok(found && Math.abs(found.a - ceres.a) < 0.003 && Math.abs(found.e - ceres.e) < 0.002, JSON.stringify(found));
  assert.ok(Math.abs(found.M - (((ceres.M * degrees) % 360) + 360) % 360) < 1.5, `谷神星平近点角 ${found.M}`);
  const seen = [0, 0, 0, 0];
  for (let k = 0; k < count; k++) {
    const { a, e, group } = decode(k);
    seen[group]++;
    assert.ok(e < 0.98 && a > 0.5);
    if (group === 1) assert.ok(a > 4.9 && a < 5.5, '特洛伊小行星和木星一样远');
  }
  assert.ok(seen.every((n) => n > 1000), seen.join());
});

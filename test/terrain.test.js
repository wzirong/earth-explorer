import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACES, placeById } from '../js/places.js';
import { decodeHeights, mercatorY, meshFrom, resample, tilesFor } from '../js/terrain.js';

const GRID = 65, WIDE = GRID + 2, SIDE = 256;

test('高程的编码: 红 × 256 + 绿 + 蓝 / 256 − 32768, 海底当作海面', () => {
  const metres = decodeHeights(new Uint8ClampedArray([162, 145, 0, 255, 128, 0, 0, 255, 100, 0, 0, 255, 128, 10, 200, 255]));
  assert.deepEqual([...metres], [8849, 0, 0, 10]); // 珠峰、海平面、海底、一座小丘
});

test('墨卡托投影: 赤道在正中, 南北对称, 两极收在边上', () => {
  assert.equal(mercatorY(0), 0.5);
  assert.ok(Math.abs(mercatorY(45) + mercatorY(-45) - 1) < 1e-12);
  assert.ok(Math.abs(mercatorY(90)) < 1e-6 && Math.abs(mercatorY(-90) - 1) < 1e-6);
});

/** 用一个公式造出整个地球的地形: 每张瓦片、每个像素该有多高 */
function world(height) {
  return (x, y, level) => {
    const tiles = tilesFor(x, y, level);
    const pictures = new Map(tiles.map(({ zoom, column, row }) => {
      const tile = new Int16Array(SIDE * SIDE), rows = 2 ** zoom;
      for (let j = 0; j < SIDE; j++) {
        const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (row + (j + 0.5) / SIDE)) / rows))) * 57.29577951;
        for (let i = 0; i < SIDE; i++) tile[j * SIDE + i] = Math.round(height(lat, ((column + (i + 0.5) / SIDE) / rows) * 360 - 180));
      }
      return [row, tile];
    }));
    return resample(x, y, level, (row) => pictures.get(row) ?? pictures.get(tiles[0].row));
  };
}
const near = (a, b, allowed, message) => assert.ok(Math.abs(a - b) <= allowed, `${message}: ${a} 应为 ${b}`);

test('每个点取到的是它自己脚下的高度, 相邻两块的边上对得齐', () => {
  const height = (lat, lon) => 3000 + 900 * Math.sin(lat * 1.3) + 700 * Math.cos(lon * 1.1);
  const heights = world(height);
  for (const [x, y, level] of [[1517, 353, 10], [100, 60, 7], [46, 20, 5], [3300, 1900, 11], [24268, 5640, 14]]) {
    const size = 180 / 2 ** level, block = heights(x, y, level), east = heights(x + 1, y, level), south = heights(x, y + 1, level);
    for (const [i, j] of [[0, 0], [32, 32], [64, 0], [64, 64], [10, 50]]) {
      const lat = 90 - (y + j / 64) * size, lon = -180 + (x + i / 64) * size;
      near(block[(j + 1) * WIDE + i + 1], height(lat, lon), 6, `第 ${level} 级 (${i}, ${j})`);
    }
    for (let k = 1; k <= GRID; k++) {
      near(block[k * WIDE + GRID], east[k * WIDE + 1], 6, '东边');
      near(block[GRID * WIDE + k], south[WIDE + k], 6, '南边');
    }
  }
});

const decodeNormal = (a, b) => { // 与 Cesium 的 czm_octDecode 同一个算法
  let x = (a / 255) * 2 - 1, y = (b / 255) * 2 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) [x, y] = [(1 - Math.abs(y)) * Math.sign(x || 1), (1 - Math.abs(x)) * Math.sign(y || 1)];
  const r = Math.hypot(x, y, z);
  return [x / r, y / r, z / r];
};

test('网格: 高度还原得回来, 法线平地朝天、山坡朝外', () => {
  const [x, y, level] = [1517, 353, 10], size = 180 / 2 ** level, RAD = Math.PI / 180;
  const lat = 90 - (y + 0.5) * size, lon = -180 + (x + 0.5) * size;
  const up = [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const east = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0];
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const middle = 32 * GRID + 32, normalAt = (mesh) => decodeNormal(mesh.normals[middle * 2], mesh.normals[middle * 2 + 1]);

  const plain = meshFrom(world(() => 1200)(x, y, level), x, y, level);
  assert.equal(plain.low, 1200);
  assert.ok(dot(normalAt(plain), up) > 0.9998);

  // 往东每公里升高 500 米
  const slope = meshFrom(world((_, l) => 2000 + (l - lon) * 111.2 * Math.cos(lat * RAD) * 500)(x, y, level), x, y, level);
  near(dot(normalAt(slope), east) / dot(normalAt(slope), up), -0.5, 0.02, '朝西的坡');
  const count = GRID * GRID, back = slope.low + (slope.vertices[count * 2 + middle] / 32767) * (slope.high - slope.low);
  near(back, 2000, 3, '正中的高度');
  assert.deepEqual([slope.vertices[0], slope.vertices[count]], [0, 32767], '第一个点在西北角');
});

test('瓦片不会跑出边界', () => {
  for (const level of [5, 9, 13, 16]) {
    for (const [x, y] of [[0, 0], [2 ** (level + 1) - 1, 2 ** level - 1], [7, 3]]) {
      for (const { zoom, column, row } of tilesFor(x, y, level)) assert.ok(zoom <= 13 && column >= 0 && column < 2 ** zoom && row >= 0 && row < 2 ** zoom);
    }
  }
});

test('风景: 每一处都有合理的机位和介绍', () => {
  assert.equal(new Set(PLACES.map(({ id }) => id)).size, PLACES.length);
  assert.equal(placeById('everest').name, '珠穆朗玛峰');
  assert.equal(placeById('nowhere'), null);
  for (const { id, name, en, kind, at: [lat, lon, ground], heading, pitch, range, wiki, aliases, facts, text } of PLACES) {
    assert.ok(Math.abs(lat) < 80 && Math.abs(lon) <= 180 && ground >= 0 && ground < 8849, id);
    assert.ok(heading >= 0 && heading < 360 && pitch >= 10 && pitch <= 60 && range >= 5 && range <= 160, id);
    assert.ok(range * 1000 * Math.sin(pitch * Math.PI / 180) > 2400, `${id} 飞得太低`);
    assert.ok(name && en && kind && wiki && Array.isArray(aliases) && facts.length && text.length > 20, id);
  }
});

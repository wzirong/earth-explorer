import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { equatorialToCartesian } from '../js/astro.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8'));
const { count, xyz, crowding } = read('galaxies.json');
const at = (i) => ({ x: xyz[i * 3] / 100, y: xyz[i * 3 + 1] / 100, z: xyz[i * 3 + 2] / 100 });
const away = ({ x, y, z }) => Math.hypot(x, y, z);

test('由近到远排列, 收拢星系团只在视线方向上挪动星系', () => {
  assert.equal(xyz.length, count * 3);
  assert.equal(crowding.length, count);
  for (let i = 1; i < count; i += 53) assert.ok(away(at(i)) >= away(at(i - 1)) - 0.02, `第 ${i} 个`);
  // 每个原始星系的方向上, 都还能找到它
  const { galaxies } = read('laniakea_spherical.json');
  assert.ok(count > galaxies.length + 500, '近处补了矮星系');
  const directions = new Set();
  for (let i = 0; i < count; i++) { const p = at(i), d = away(p); directions.add([p.x / d, p.y / d, p.z / d].map((v) => Math.round(v * 100)).join()); }
  const lost = galaxies.filter(({ ra, dec }) => { // 坐标只有 0.01 Mpc 的精度, 允许落进相邻的格子
    const { x, y, z } = equatorialToCartesian(ra, dec);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) if (directions.has([Math.round(x * 100) + i, Math.round(y * 100) + j, Math.round(z * 100) + k].join())) return false;
    return true;
  });
  assert.equal(lost.length, 0);
});

const around = (ra, dec, d, radius) => {
  const centre = equatorialToCartesian(ra, dec, d), found = [];
  for (let i = 0; i < count; i++) { const p = at(i); if (Math.hypot(p.x - centre.x, p.y - centre.y, p.z - centre.z) < radius) found.push(Number(crowding[i])); }
  return found;
};

test('星系团是一团, 不是一根指着我们的长针', () => {
  for (const [name, ra, dec, d] of [['室女座', 187.7, 12.4, 16.5], ['天炉座', 54.6, -35.45, 20], ['半人马座', 192.2, -41.31, 48.9], ['英仙座', 49.95, 41.51, 75]]) {
    const inside = around(ra, dec, d, 3).length;
    const needle = [-6, 6].map((step) => around(ra, dec, d + step, 3).length); // 沿视线前后各挪 6 Mpc
    assert.ok(inside > 40 && Math.max(...needle) < inside / 3, `${name}: 团内 ${inside}, 前后 ${needle}`);
  }
  const heart = around(187.7, 12.4, 16.5, 2);
  assert.ok(heart.reduce((sum, value) => sum + value, 0) / heart.length > 7.5, '室女座星系团里比平均挤得多');
});

test('最近的星系群在实测的距离上', () => {
  assert.ok(around(148.9, 69.07, 3.63, 1.1).length > 20, 'M81 群');
  assert.ok(around(201.37, -43.02, 3.75, 1.2).length > 20, '半人马 A 群');
});

test('类星体遍布全天, 都在可观测宇宙以内', () => {
  const { rows, count: n } = read('quasars.json');
  assert.equal(rows.length, n * 3);
  const octants = new Array(8).fill(0);
  for (let i = 0; i < n; i++) {
    const [ra, dec, d] = [rows[i * 3] / 100, rows[i * 3 + 1] / 100, rows[i * 3 + 2] / 100];
    assert.ok(d > 0.9 && d < 30, `距离 ${d}`);
    const p = equatorialToCartesian(ra, dec);
    octants[(p.x > 0) * 4 + (p.y > 0) * 2 + (p.z > 0)]++;
  }
  assert.ok(Math.min(...octants) > 250, octants.join(' '));
});

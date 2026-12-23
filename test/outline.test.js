import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coarsen, straighten } from '../js/outline.js';

const { china, land, coast } = JSON.parse(readFileSync(new URL('../data/borders.json', import.meta.url), 'utf8'));
const count = (paths) => paths.reduce((sum, path) => sum + path.length / 2, 0);

test('只去掉离直线很近的拐点, 首尾不动', () => {
  assert.deepEqual(straighten([0, 0, 0.5, 0.01, 1, 0], 0.05), [0, 0, 1, 0]);
  assert.deepEqual(straighten([0, 0, 0.5, 0.2, 1, 0], 0.05), [0, 0, 0.5, 0.2, 1, 0]);
  for (const path of [...china, ...land].slice(0, 200)) {
    const out = straighten(path, 0.1);
    assert.deepEqual([out[0], out[1], out.at(-2), out.at(-1)], [path[0], path[1], path.at(-2), path.at(-1)]);
    // 原来的每个拐点离新线都不超过 0.1°
    for (let i = 0; i < path.length; i += 2) {
      let near = Infinity;
      for (let k = 2; k < out.length; k += 2) {
        const c = Math.cos(path[i + 1] * Math.PI / 180), [ax, ay, bx, by] = [out[k - 2] * c, out[k - 1], out[k] * c, out[k + 1]], [px, py] = [path[i] * c - ax, path[i + 1] - ay];
        const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, (px * (bx - ax) + py * (by - ay)) / l)) : 0;
        near = Math.min(near, Math.hypot(px - t * (bx - ax), py - t * (by - ay)));
      }
      assert.ok(near < 0.13, `${near}`); // 经度的缩放按线段一端的纬度算, 略有出入
    }
  }
});

test('很长的直线中间补点, 跨过 180° 经线不绕地球一圈', () => {
  const parallel = straighten([-123, 49, -110, 49.001, -95, 49], 0.1); // 美加边界
  for (let i = 2; i < parallel.length; i += 2) assert.ok(parallel[i] - parallel[i - 2] <= 2.001);
  assert.deepEqual([parallel[0], parallel.at(-2)], [-123, -95]);
  const across = straighten([179.5, -16, 179.99, -16.5, -180, -16.49, -179.5, -17], 0);
  for (let i = 2; i < across.length; i += 2) assert.ok(Math.abs(across[i] - across[i - 2]) < 1);
});

test('远看的一份拐点少得多; 小岛只剩一个点, 但每片群岛都还在', () => {
  const far = coarsen(china, 0.12, 0.3);
  assert.ok(count(far.lines) < count(china) / 8, `${count(china)} → ${count(far.lines)}`);
  assert.ok(count(coarsen(land, 0.12, 0.3).lines) < count(land) / 4);
  for (const [name, [west, south, east, north]] of [['西沙', [111, 15.5, 113, 17.5]], ['南沙', [111, 4, 118, 12]], ['东沙', [116.4, 20.4, 117, 20.9]], ['舟山', [121.5, 29.5, 123, 31]]]) {
    assert.ok(far.islets.some(([lon, lat]) => lon >= west && lon <= east && lat >= south && lat <= north), name);
  }
  assert.ok(far.islets.length < 100, `原来 245 个小圈, 现在 ${far.islets.length} 个点`);
  assert.ok(coarsen(coast, 0.12, 0.3).lines.every((path) => path.length >= 4 && path.every(Number.isFinite)));
});

test('断续线十段一段不少, 每段只描一边; 台湾岛和海南岛仍是完整的一圈', () => {
  const span = (path, k) => { const v = path.filter((_, i) => i % 2 === k); return [Math.min(...v), Math.max(...v)]; };
  const near = (paths, lon, lat, reach) => paths.filter((path) => { const [w, e] = span(path, 0), [s, n] = span(path, 1); return Math.hypot((w + e) / 2 - lon, (s + n) / 2 - lat) < reach; });
  const { features } = JSON.parse(readFileSync(new URL('../data/china_provinces.json', import.meta.url), 'utf8'));
  const dashes = features.find(({ properties }) => properties.adcode === '100000_JD').geometry.coordinates;
  assert.equal(dashes.length, 10);
  for (const [tolerance, islet] of [[0.03, 0.06], [0.12, 0.3]]) {
    const { lines } = coarsen(china, tolerance, islet);
    for (const [ring] of dashes) {
      const flat = ring.flat(), [w, e] = span(flat, 0), [s, n] = span(flat, 1);
      const found = near(lines, (w + e) / 2, (s + n) / 2, 0.35).filter((path) => { const [a, b] = span(path, 0), [c, d] = span(path, 1); return Math.hypot(b - a, d - c) > 0.8 * Math.hypot(e - w, n - s); });
      assert.equal(found.length, 1, `${tolerance}: ${[w, e, s, n]}`);
      assert.ok(found[0][0] !== found[0].at(-2) || found[0][1] !== found[0].at(-1), '只描一边');
    }
    for (const [name, lon, lat] of [['台湾', 121, 23.7], ['海南', 109.8, 19.2]]) {
      const island = near(lines, lon, lat, 0.6).find((path) => span(path, 1)[1] - span(path, 1)[0] > 1.5);
      assert.ok(island && island[0] === island.at(-2) && island[1] === island.at(-1), name);
    }
  }
});

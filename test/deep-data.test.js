import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { equatorialToCartesian } from '../js/astro.js';
import { LANIAKEA_ATTRACTOR, LANIAKEA_RADIUS } from '../js/catalog.js';

const read = (name) => readFileSync(new URL(`../data/${name}`, import.meta.url));
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const attractor = equatorialToCartesian(LANIAKEA_ATTRACTOR.ra, LANIAKEA_ATTRACTOR.dec, LANIAKEA_ATTRACTOR.d);

test('流向巨引源的星系, 与发现拉尼亚凯亚的论文给的范围大体一致', () => {
  const { count, xyz, laniakea } = JSON.parse(read('galaxies.json'));
  assert.equal(laniakea?.length, count, 'build-galaxies 之后要再跑 build-flows');
  let ours = 0, ball = 0, both = 0;
  for (let i = 0; i < count; i++) {
    const within = far({ x: xyz[i * 3] / 100, y: xyz[i * 3 + 1] / 100, z: xyz[i * 3 + 2] / 100 }, attractor) < LANIAKEA_RADIUS, mine = laniakea[i] === '1';
    ours += mine; ball += within; both += mine && within;
  }
  assert.ok(Math.abs(ours / ball - 1) < 0.15, `${ours} 对 ${ball}`);
  assert.ok(both / ball > 0.8, `重合 ${(both / ball * 100).toFixed(0)}%`);
  assert.equal(laniakea.slice(0, 200).replaceAll('0', '').length > 150, true, '我们自己和身边的星系也在里面');
});

test('流线: 从远处来, 拉尼亚凯亚的都停在巨引源一带', () => {
  const { count, lengths, laniakea, xyz, beta } = JSON.parse(read('flows.json'));
  assert.ok(count > 800 && lengths.length === count && laniakea.length === count);
  assert.equal(lengths.reduce((sum, n) => sum + n, 0) * 3, xyz.length);
  assert.ok(beta > 0.35 && beta < 0.5, `比例系数 ${beta}`); // Carrick 等 2015: 0.43
  let from = 0;
  lengths.forEach((n, i) => {
    const at = (k) => ({ x: xyz[(from + k) * 3] / 10, y: xyz[(from + k) * 3 + 1] / 10, z: xyz[(from + k) * 3 + 2] / 10 });
    const end = far(at(n - 1), attractor);
    if (laniakea[i] === '1') assert.ok(end < 66, `第 ${i} 条停在离巨引源 ${end.toFixed(0)} 的地方`);
    for (let k = 1; k < n; k++) assert.ok(far(at(k), at(k - 1)) < 10, '每一步不超过 8 百万秒差距多一点');
    from += n;
  });
});

test('DESI 切片: 由近到远, 都在天赤道附近的一层里, 挤的稀的一样多', () => {
  const bytes = read('desi.bin'), count = bytes.length / 7;
  assert.ok(Number.isInteger(count) && count > 150_000);
  let last = 0;
  const kinds = [0, 0, 0, 0], crowd = new Array(10).fill(0);
  for (let i = 0; i < count; i++) {
    const dec = bytes.readUInt16LE(i * 7 + 2) / 65535 * 20 - 10, d = bytes.readUInt16LE(i * 7 + 4) / 5, tag = bytes[i * 7 + 6];
    assert.ok(d >= last - 1e-9, '由近到远');
    last = d;
    kinds[tag >> 4]++;
    crowd[tag & 15]++;
    assert.ok(Math.abs(d * Math.sin((dec - 0.5) * Math.PI / 180)) < [11, 21, 21, 121][tag >> 4], `第 ${i} 个离切片太远`);
  }
  assert.ok(last > 6000 && last < 8000, `最远 ${last}`);
  assert.ok(kinds.every((n) => n > 15_000));
  for (const n of crowd) assert.ok(n / count > 0.07 && n / count < 0.13);
});

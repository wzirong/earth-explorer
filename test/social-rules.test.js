import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook, cleanPoint, cleanText, coarsen, distanceText, metresBetween, walk } from '../js/social/rules.js';

test('模糊定位: 同一格里永远是同一个点, 离真正的位置不超过 9 公里', () => {
  assert.deepEqual(coarsen({ lat: 31.2304, lon: 121.4737 }), coarsen({ lat: 31.2391, lon: 121.4802 }));
  for (const lat of [-90, -66.6, -33.9, 0, 31.23, 64.1, 89.99, 90]) for (const lon of [-180, -122.4, 0, 116.39, 179.999, 180]) {
    const rough = coarsen({ lat, lon });
    assert.ok(metresBetween({ lat, lon }, rough) < 9000, `${lat},${lon}`);
    assert.deepEqual(coarsen(rough), rough, '模糊过的再模糊一次, 不会又挪走');
  }
});

test('走路: 距离对得上, 能跨过 180° 经线', () => {
  const from = { lat: 35, lon: 179.99 }, to = walk(from, Math.PI / 2, 5000);
  assert.ok(Math.abs(metresBetween(from, to) - 5000) < 1);
  assert.ok(to.lon < -179);
});

test('外面来的东西先洗干净', () => {
  assert.equal(cleanText('  你好\n\u202e世界  ', 20), '你好 世界');
  assert.equal(cleanText('👩‍🚀'.repeat(3), 2).length > 0, true);
  assert.equal(cleanText({}, 5), '');
  for (const bad of [null, {}, { lat: NaN, lon: 1 }, { lat: 91, lon: 0 }, { lat: '1', lon: 1 }]) assert.equal(cleanPoint(bad), null);
  assert.deepEqual(cleanLook({ outfit: 'url(x)', hat: 'crown' }), { outfit: '#ff7a59', skin: '#ffdfc4', hat: 'crown' });
  assert.equal(distanceText(300), '1 公里内');
  assert.equal(distanceText(1234567), '1,230 公里');
});

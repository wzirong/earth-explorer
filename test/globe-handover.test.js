import test from 'node:test';
import assert from 'node:assert/strict';
import { apparentSize, cesiumHalfFov, distanceForSize, homeDistance } from '../js/globe-handover.js';

test('两边的地球一样大', () => {
  const threeHalfFov = 25 * Math.PI / 180;
  for (const aspect of [390 / 844, 1, 1.6, 21 / 9]) {
    const size = apparentSize(homeDistance(aspect), cesiumHalfFov(aspect));
    assert.ok(size > 0.2 && size < 1, `宽高比 ${aspect.toFixed(2)}: 地球占半个画面高的 ${size.toFixed(2)}`);
    assert.ok(size / aspect < 1, '横向也放得下');
    const distance = distanceForSize(size, threeHalfFov);
    assert.ok(distance > 1.5 && Math.abs(apparentSize(distance, threeHalfFov) - size) < 1e-9);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { spreadLabels } from '../js/ruler.js';
import { SCALES, rulerPosition } from '../js/scales.js';

const positions = SCALES.map((scale) => rulerPosition(scale.size));

test('标签在各种窗口高度下都不互相压住, 顺序不变', () => {
  for (const height of [200, 320, 480, 640, 900, 1400]) {
    const at = spreadLabels(positions, height);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 24.99, `${height}px: 第 ${i} 个标签太挤`);
    assert.ok(at[0] >= 0 && at.at(-1) <= height + 1, `${height}px: 标签跑出了标尺`);
  }
});

test('够高的时候标签基本就在真实位置', () => {
  const at = spreadLabels(positions, 1400);
  positions.forEach((p, i) => assert.ok(Math.abs(at[i] - p * 1400) < 1));
});

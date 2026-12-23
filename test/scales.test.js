import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { SCALES, formatCount, formatLength, neighbour, rulerPosition, sizeRatio } from '../js/scales.js';

test('七个尺度从小到大, 每个 3D 页面都存在', () => {
  assert.equal(SCALES.length, 7);
  for (let i = 1; i < SCALES.length; i++) assert.ok(SCALES[i].size > SCALES[i - 1].size);
  for (const { page } of SCALES) if (page) assert.ok(existsSync(new URL(`../${page}`, import.meta.url)), page);
});

test('标尺位置单调, 且都落在刻度范围内', () => {
  const positions = SCALES.map((scale) => rulerPosition(scale.size));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  assert.ok(positions[0] > 0 && positions.at(-1) < 1);
  assert.equal(rulerPosition(1), 0);
});

test('相邻尺度', () => {
  assert.equal(neighbour('earth', -1), null);
  assert.equal(neighbour('earth', 1).id, 'solar');
  assert.equal(neighbour('observable', 1), null);
});

test('长度写成人能读的中文', () => {
  assert.equal(formatLength(500), '500 米');
  assert.equal(formatLength(3.844e8), '38 万公里');
  assert.equal(formatLength(9e12), '90 亿公里');
  assert.equal(formatLength(4.0e16), '4.2 光年');
  assert.equal(formatLength(SCALES[2].size), '10 万光年');
  assert.equal(formatLength(SCALES[6].size), '930 亿光年');
});

test('倍数', () => {
  assert.equal(formatCount(sizeRatio('galaxy', 'localgroup')), '100');
  assert.equal(formatCount(sizeRatio('earth', 'solar'), '倍'), '71 万倍');
  assert.equal(formatCount(sizeRatio('earth', 'observable'), '倍'), '6,900 亿亿倍');
  assert.equal(formatCount(sizeRatio('laniakea', 'virgo-supercluster'), '个'), '4.7 个');
  assert.equal(sizeRatio('localgroup', 'galaxy'), sizeRatio('galaxy', 'localgroup'));
});

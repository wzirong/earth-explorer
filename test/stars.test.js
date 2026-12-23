import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { starColour, starLook } from '../js/stars.js';

const { stars } = JSON.parse(readFileSync(new URL('../data/stars.json', import.meta.url), 'utf8'));

test('星表里有认得出的亮星, 位置正确', () => {
  assert.ok(stars.length > 4500);
  const known = { 天狼星: [101.29, -16.72, -1.46], 织女星: [279.23, 38.78, 0.03], 北极星: [37.95, 89.26, 2.02], 参宿四: [88.79, 7.41, 0.5] };
  for (const [name, [ra, dec, magnitude]] of Object.entries(known)) {
    const star = stars.find(([r, d]) => Math.abs(r - ra) < 0.3 && Math.abs(d - dec) < 0.05);
    assert.ok(star, name);
    assert.ok(Math.abs(star[2] - magnitude) < 0.15, `${name} ${star[2]} 等`);
  }
});

test('热的星偏蓝, 冷的星偏红; 越亮越大', () => {
  const [hotRed, , hotBlue] = starColour(-0.2);
  const [coolRed, , coolBlue] = starColour(1.85);
  assert.ok(hotBlue > hotRed && coolRed > coolBlue);
  assert.ok(starLook(-1.46)[0] > starLook(2)[0] && starLook(2)[1] > starLook(6)[1]);
  for (const [, , magnitude, bv] of stars) for (const value of [...starColour(bv), ...starLook(magnitude)]) assert.ok(value > 0 && value < 4);
});

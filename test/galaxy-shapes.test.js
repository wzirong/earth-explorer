import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { discBasis, equatorialToCartesian } from '../js/astro.js';
import { GALLERY } from '../js/catalog-galaxies.js';
import { shapeOf } from '../js/galaxy-shapes.js';

const here = (name) => new URL(`../${name}`, import.meta.url);
const { count, xyz } = JSON.parse(readFileSync(here('data/galaxies.json'), 'utf8'));
const bytes = new Uint8Array(readFileSync(here('data/galaxy-shapes.bin')));
const at = (i) => ({ x: xyz[i * 3] / 100, y: xyz[i * 3 + 1] / 100, z: xyz[i * 3 + 2] / 100 });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

test('每个星系都有样子, 数目与名单对得上', () => {
  assert.equal(bytes.length, count * 6);
  assert.ok(statSync(here('textures/galaxy-atlas.webp')).size > 1.5e5);
  const sizes = [], used = new Set();
  let balls = 0;
  for (let i = 0; i < count; i++) {
    const { radius, ball, tile, u, v } = shapeOf(bytes, i, at(i));
    assert.ok(tile < 1024);
    for (const axis of [u, v]) assert.ok(Math.abs(dot(axis, axis) - 1) < 1e-6, `第 ${i} 个`);
    assert.ok(Math.abs(dot(u, v)) < 1e-6);
    assert.ok(Math.abs(dot(u, at(i))) / Math.hypot(...Object.values(at(i))) < 1e-6, '长轴一定与视线垂直');
    sizes.push(radius * 1000);
    used.add(tile);
    balls += ball;
  }
  sizes.sort((a, b) => a - b);
  const middle = sizes[count >> 1];
  assert.ok(middle > 8 && middle < 40, `半径的中间值 ${middle.toFixed(1)} 千秒差距`); // 银河系的恒星盘约 15
  assert.ok(sizes[0] >= 0.19 && sizes.at(-1) < 85);
  assert.ok(balls / count > 0.08 && balls / count < 0.35, `椭圆星系占 ${balls / count}`);
  assert.ok(used.size > 900, `用上了 ${used.size} 张照片`);
});

test('画廊里的星系: 大小和朝向与画廊一致', () => {
  for (const { id, ra, dec, d, look, pa, incl, r } of GALLERY) {
    const place = equatorialToCartesian(ra, dec, d);
    let best = -1, gap = Infinity;
    for (let i = 0; i < count; i++) { const p = at(i), far = Math.hypot(p.x - place.x, p.y - place.y, p.z - place.z); if (far < gap) { gap = far; best = i; } }
    assert.ok(gap < 0.012, `${id} 在名单里差了 ${gap}`);
    const shape = shapeOf(bytes, best, place), basis = discBasis(ra, dec, pa, look === 'disc' ? incl : 0);
    assert.ok(Math.abs(shape.radius / (r / 3437.747 * d) - 1) < 0.03, id);
    assert.ok(dot(shape.u, basis.u) > 0.999, `${id} 的长轴`);
    assert.equal(shape.ball, look === 'ball', id);
    if (look === 'disc') assert.ok(dot(shape.v, basis.v) > 0.995, `${id} 的倾角`);
  }
});

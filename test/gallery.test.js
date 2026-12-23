import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { smoothed, unfold } from '../js/abel.js';
import { equatorialToCartesian } from '../js/astro.js';
import { VIRGO, localGroupEntry } from '../js/catalog.js';
import { GALAXY, galacticOf } from '../js/catalog-milkyway.js';
import { GALLERY, MEMBERS, NEIGHBOURS, PHOTOS, groupOf, photoNote } from '../js/catalog-galaxies.js';

const here = (name) => new URL(`../${name}`, import.meta.url);
const sources = JSON.parse(readFileSync(here('tools/gallery-sources.json'), 'utf8'));
const localGroup = JSON.parse(readFileSync(here('data/local_group_3d.json'), 'utf8'));

test('画廊里每个星系: 编号不重复, 该有的都有', () => {
  assert.ok(GALLERY.length >= 70);
  assert.equal(new Set(GALLERY.map(({ id }) => id)).size, GALLERY.length);
  const groups = new Set(VIRGO.map(({ id }) => id));
  for (const { id, name, short, en, kind, ra, dec, d, d25, look, pa, incl, r, text, wiki, aliases, facts } of GALLERY) {
    for (const words of [name, short, en, kind, text, wiki]) assert.ok(words && typeof words === 'string', id);
    assert.ok(!groups.has(id), `${id} 与星系群重名`);
    assert.ok(ra >= 0 && ra < 360 && Math.abs(dec) < 90 && d > 1.5 && d < 30 && d25 > 4 && d25 < 40, `${id} 的数字不对`);
    assert.ok(['disc', 'edge', 'ball'].includes(look) && pa >= 0 && pa < 180 && incl >= 0 && incl < 90 && r > 1.5 && r < 20, `${id} 的朝向不对`);
    assert.ok(look !== 'disc' || incl < 80, `${id}: 太侧了, 照片还原不成正面`);
    assert.ok(text.length > 15 && text.length < 110 && /。$/.test(text), `${id} 的介绍: ${text.length} 字`);
    assert.ok(Array.isArray(aliases) && facts.every((pair) => pair.length === 2), id);
  }
});

test('梅西耶目录里的 40 个星系一个不少', () => {
  const known = new Set([...GALLERY.flatMap(({ id, name, short, aliases }) => [id, name, short, ...aliases]), ...localGroup.map(localGroupEntry).flatMap(({ id, aliases = [] }) => [id.toUpperCase(), ...aliases])].map((word) => word.toUpperCase()));
  for (const n of [31, 32, 33, 49, 51, 58, 59, 60, 61, 63, 64, 65, 66, 74, 77, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 94, 95, 96, 98, 99, 100, 101, 102, 104, 105, 106, 108, 109, 110]) assert.ok(known.has(`M${n}`), `M${n}`);
});

test('每个星系都有照片, 照片都写明了出处', () => {
  for (const item of [...GALLERY, ...Object.entries(NEIGHBOURS).map(([id, one]) => ({ id, ...one }))]) {
    const file = here(`textures/galaxies/${item.id}.webp`);
    assert.ok(existsSync(file) && statSync(file).size > 3000, `${item.id} 没有照片`);
    const [site, name] = item.photo.split('/');
    assert.ok(PHOTOS[site], item.photo);
    if (site !== 'sdss' && site !== 'nasa') assert.ok(name && sources[item.id]?.url.includes(`/${name}.jpg`), `${item.id}: 清单里写的是 ${item.photo}, 生成时用的是 ${sources[item.id]?.url}`);
    const { note, source } = photoNote(item);
    assert.ok(note.includes(PHOTOS[site][0]) && /^https:\/\//.test(source[1]), item.id);
  }
});

test('银河系里的星云和星团: 照片、出处、位置', () => {
  const sights = GALAXY.filter(({ photo }) => photo);
  assert.ok(sights.length >= 27);
  for (const { id, ra, dec, l, b, r, d, text, photo } of sights) {
    const file = here(`textures/milkyway/${id}.webp`);
    assert.ok(existsSync(file) && statSync(file).size > 15000, `${id} 没有照片`);
    const place = galacticOf(ra, dec), off = Math.hypot(((place.l - l + 540) % 360 - 180) * Math.cos(b * Math.PI / 180), place.b - b) * 60;
    assert.ok(off < Math.max(1.5, r * 0.5), `${id} 的银经银纬与照片中心差 ${off.toFixed(1)}′`);
    const across = 2 * r / 3437.747 * d * 1000; // 光年
    assert.ok(across > 0.8 && across < 260, `${id} 的照片宽 ${across.toFixed(0)} 光年`);
    assert.ok(/。$/.test(text), id);
    assert.ok(photoNote({ photo, look: 'scene' }).note.includes('照片'), id);
    if (photo !== 'sdss/') assert.ok(sources[id].url.includes(`/${photo.split('/')[1]}.jpg`), id);
  }
  // 几个查得到的: 猎户座大星云 209.01, −19.38; 杜鹃座 47 305.89, −44.89
  const known = (ra, dec, l, b) => { const g = galacticOf(ra, dec); assert.ok(Math.abs(g.l - l) < 0.02 && Math.abs(g.b - b) < 0.02, `${g.l} ${g.b}`); };
  known(83.822, -5.391, 209.01, -19.38);
  known(6.0236, -72.0813, 305.89, -44.89);
});

test('照片的中心对着星系的中心', () => {
  for (const { id, ra, dec, r } of [...GALLERY, ...GALAXY.filter(({ photo }) => photo)]) {
    const from = sources[id];
    if (!from) continue;
    const off = Math.hypot((from.ra - ra) * Math.cos(dec * Math.PI / 180), from.dec - dec) * 60;
    assert.ok(off < Math.max(0.35, r * 0.25), `${id} 差了 ${off.toFixed(2)}′`);
    // 从照片中心往外走 1 角分是多少像素, 两个方向应该一样长, 而且互相垂直: 说明定位没有算歪
    const [[a, b], [c, d]] = from.A;
    assert.ok(Math.abs(Math.hypot(a, c) / Math.hypot(b, d) - 1) < 0.03 && Math.abs(a * b + c * d) / Math.abs(a * d - b * c) < 0.03, `${id} 的照片斜了`);
    const [x, y] = from.b;
    assert.ok(x > 0 && y > 0 && x < from.size[0] && y < from.size[1], `${id} 不在照片里`);
  }
});

test('星系与它所属的群离得不远', () => {
  for (const [group, members] of Object.entries(MEMBERS)) {
    const { ra, dec, d } = VIRGO.find(({ id }) => id === group), centre = equatorialToCartesian(ra, dec, d);
    for (const id of members) {
      const galaxy = GALLERY.find((one) => one.id === id);
      assert.ok(galaxy, `${group} 里的 ${id}`);
      const at = equatorialToCartesian(galaxy.ra, galaxy.dec, galaxy.d);
      assert.ok(Math.hypot(at.x - centre.x, at.y - centre.y, at.z - centre.z) < 5, `${id} 离 ${group} 太远`);
      assert.equal(groupOf(id), group);
    }
  }
});

test('侧面的亮度推出正面的亮度', () => {
  const n = 80, R = 60;
  const reach = (x) => 2 * Math.sqrt(Math.max(0, R * R - x * x));
  // 一张处处一样亮的圆盘, 侧着看每一列的亮度正比于弦长
  const flat = unfold(Array.from({ length: n }, (_, i) => reach(i + 0.5)));
  for (let i = 0; i < R - 2; i++) assert.ok(Math.abs(flat[i] - 1) < 0.02, `第 ${i} 圈 ${flat[i]}`);
  for (let i = R + 1; i < n; i++) assert.ok(flat[i] < 1e-9);
  // 指数盘: 先正着加起来, 再剥回去
  const bright = Array.from({ length: n }, (_, i) => Math.exp(-(i + 0.5) / 15));
  const seen = Array.from({ length: n }, (_, i) => bright.reduce((sum, b, j) => sum + (j < i ? 0 : b * 2 * (Math.sqrt((j + 1) ** 2 - (i + 0.5) ** 2) - Math.sqrt(Math.max(0, j * j - (i + 0.5) ** 2)))), 0));
  unfold(seen).forEach((value, i) => assert.ok(Math.abs(value - bright[i]) < 1e-6, `第 ${i} 圈`));
  assert.ok(Math.abs(smoothed(new Array(30).fill(2), 3)[0] - 2) < 1e-12);
});

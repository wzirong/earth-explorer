import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeLabels } from '../js/labels.js';

const box = (x, y, more = {}) => ({ x, y, width: 80, height: 18, gap: 8, side: null, ...more });

test('重要的先占位, 盖得住的挪开, 挪不开的不显示', () => {
  const [first, second, third] = placeLabels([box(100, 100), box(102, 100), box(500, 100)]);
  assert.deepEqual([first.side, third.side], ['right', 'right']);
  assert.notEqual(second.side, 'right');
  const crowded = placeLabels(Array.from({ length: 12 }, () => box(100, 100)));
  const shown = crowded.filter(Boolean);
  assert.ok(shown.length >= 2 && shown.length < 12);
  for (const a of shown) for (const b of shown) if (a !== b) assert.ok(a.left + 80 <= b.left || b.left + 80 <= a.left || a.top + 18 <= b.top || b.top + 18 <= a.top);
});

test('沿用上一帧的位置, 标签不会跳来跳去', () => {
  assert.equal(placeLabels([box(100, 100, { side: 'left' })])[0].side, 'left');
});

test('屏幕边上的名字翻到里侧, 不会被切掉半个', () => {
  const bounds = { left: 0, right: 390 };
  const [place] = placeLabels([box(350, 100)], [], bounds);
  assert.ok(place.left >= 0 && place.left + 80 <= 390, JSON.stringify(place));
  assert.equal(placeLabels([box(350, 100)], [{ left: 200, top: 60, right: 345, bottom: 140 }], bounds)[0], null, '里侧被占了就不显示');
});

test('区域的名字写在正中, 避开已经占掉的地方', () => {
  assert.deepEqual(placeLabels([box(200, 100, { centred: true })])[0], { left: 160, top: 91, side: 'middle' });
  assert.equal(placeLabels([box(200, 100, { centred: true })], [{ left: 150, top: 80, right: 250, bottom: 120 }])[0], null);
});

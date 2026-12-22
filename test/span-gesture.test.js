import test from 'node:test';
import assert from 'node:assert/strict';
import { SpanAccumulator, wheelSpan } from '../js/span-gesture.js';

const scroll = (accumulator, { from, count, every = 40, span = 0.16, atLimit = true }) => {
  for (let i = 0; i < count; i++) if (accumulator.feed(span, from + i * every, atLimit)) return i;
  return -1;
};

test('没到头时怎么滚都不换尺度', () => {
  assert.equal(scroll(new SpanAccumulator(), { from: 0, count: 200, atLimit: false }), -1);
});

test('到头后继续滚才换; 一次甩动不会冲过去', () => {
  const accumulator = new SpanAccumulator();
  assert.equal(scroll(accumulator, { from: 0, count: 12 }), -1, '到头后的头半秒');
  assert.ok(scroll(accumulator, { from: 480, count: 20 }) >= 0);
});

test('停手以后重新累计', () => {
  const accumulator = new SpanAccumulator();
  accumulator.feed(0.16, 0, true);
  for (let t = 600; t < 6000; t += 600) assert.equal(accumulator.feed(0.3, t, true), false);
});

test('滚轮和触控板的单位换算到同一尺度', () => {
  assert.equal(wheelSpan({ deltaY: 100, deltaMode: 0 }), 0.16);
  assert.ok(Math.abs(wheelSpan({ deltaY: 3, deltaMode: 1 }) - 0.158) < 0.01, 'Firefox 按行计');
  assert.equal(wheelSpan({ deltaY: -5000, deltaMode: 0 }), -0.35);
  assert.equal(wheelSpan({ deltaY: 10, deltaMode: 0, ctrlKey: true }), 0.1);
});

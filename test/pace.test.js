import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPace } from '../js/pace.js';

/** 一台显卡: 满分辨率要 cost 毫秒, 像素少了就快; 屏幕每 every 毫秒刷新一次 */
const machine = (cost, every = 1000 / 60) => (level) => Math.ceil(cost * level * level / every - 1e-9) * every;
const run = (pace, card, frames) => { let last = 16, slowest = 0; for (let i = 0; i < frames; i++) { last = card(pace.step(last)); if (i > frames / 2) slowest = Math.max(slowest, last); } return slowest; };

test('画得动的机器从不变糊', () => {
  const pace = createPace();
  run(pace, machine(14), 600);
  assert.equal(pace.level, 1);
});

test('吃力的机器降到流畅为止, 不会糊过头', () => {
  for (const cost of [30, 45, 70]) {
    const pace = createPace();
    assert.ok(run(pace, machine(cost), 400) < 34, `${cost} 毫秒的机器`);
    assert.ok(pace.level < 1 && pace.level >= 0.5, `${cost}: ${pace.level}`);
  }
  const hopeless = createPace();
  run(hopeless, machine(900), 200);
  assert.equal(hopeless.level, 0.5);
});

test('固定 30 帧的设备: 试一次没用, 就一直画清楚', () => {
  const pace = createPace();
  run(pace, () => 1000 / 30, 300);
  assert.equal(pace.level, 1);
  pace.rest();
  run(pace, () => 1000 / 30, 300);
  assert.equal(pace.level, 1);
});

test('偶尔卡一下、标签页切走, 都不算慢', () => {
  const pace = createPace();
  for (let i = 0; i < 400; i++) pace.step(i % 60 === 0 ? 90 : i % 151 === 0 ? 5000 : 16.7);
  assert.equal(pace.level, 1);
});

test('顺下来以后, 会慢慢试着画回清楚的', () => {
  const pace = createPace();
  run(pace, machine(60), 300);
  const low = pace.level;
  for (let i = 0; i < 12; i++) { run(pace, machine(6), 40); pace.rest(); }
  assert.ok(low < 1 && pace.level === 1, `${low} → ${pace.level}`);
});

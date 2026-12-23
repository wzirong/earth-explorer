import test from 'node:test';
import assert from 'node:assert/strict';
import { flight, nearestTurn } from '../js/camera-path.js';

const TRIPS = [
  [360, 0.001, 30], [0.001, 360, 30], [0.001, 360, 180], [0.0005, 0.02, 60], [0.02, 0.0005, 60],
  [40, 3, 26], [10, 10, 5], [10, 10, 0], [0.0001, 0.0001, 180], [3, 400, 0],
];
const near = (a, b, tolerance = 1e-6) => Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(b));

test('起点和终点准确', () => {
  for (const [from, to, gap] of TRIPS) {
    const path = flight(from, to, gap);
    const start = path.at(0), end = path.at(1);
    assert.ok(near(start.distance / from, 1) && near(start.moved, 0), `${from}→${to} 起点 ${JSON.stringify(start)}`);
    assert.ok(near(end.distance / to, 1) && near(end.moved, 1), `${from}→${to} 终点 ${JSON.stringify(end)}`);
    // 最后一帧之前也已经贴近目标, 不会落地时跳一下
    const almost = path.at(1 - 1e-6);
    assert.ok(Math.abs(1 - almost.moved) * gap < 1e-3 * almost.distance, `${from}→${to} 落地前还差 ${(1 - almost.moved) * gap}`);
  }
});

test('飞行途中屏幕上的速度均匀, 目标不会一闪而过', () => {
  for (const [from, to, gap] of TRIPS) {
    const path = flight(from, to, gap);
    const steps = 400;
    const perStep = path.length / steps;
    let last = path.at(0);
    for (let i = 1; i <= steps; i++) {
      const next = path.at(i / steps);
      const moved = (Math.abs(next.moved - last.moved) * gap) / last.distance;
      const zoomed = Math.abs(Math.log(next.distance / last.distance));
      assert.ok(moved < perStep * 1.1 + 1e-9 && zoomed < perStep * 1.5 + 1e-9,
        `${from}→${to} 第 ${i} 步: 平移 ${moved.toFixed(3)} 缩放 ${zoomed.toFixed(3)}, 匀速应为 ${perStep.toFixed(3)}`);
      last = next;
    }
  }
});

test('转角走近路', () => {
  assert.ok(near(nearestTurn(0.1, 2 * Math.PI - 0.1), -0.1));
  assert.ok(near(nearestTurn(7, 0.5), 0.5 + 2 * Math.PI));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { equatorialToCartesian } from '../js/astro.js';
import { GALAXY_ARMS, SUN_TO_CENTRE } from '../js/catalog.js';
import { fromDisc, fromGalaxyView, toDisc, toGalaxyView } from '../js/milkyway.js';

const near = (a, b, limit = 1e-6) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < limit, `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

test('盘面坐标: 银心在上方, 北银极垂直于盘面, 两个方向的换算互逆', () => {
  near(toDisc(equatorialToCartesian(266.40499, -28.93617)), { x: 0, y: 0, z: -1 }, 1e-4); // 从太阳看银心: 贴图的上方
  near(toDisc(equatorialToCartesian(192.85948, 27.12825)), { x: 0, y: 1, z: 0 }, 1e-4);
  const any = equatorialToCartesian(83.6, -12.3);
  near(fromDisc(toDisc(any)), any);
  near(fromGalaxyView(toGalaxyView(any)), any);
});

test('银河系视图里盘面的倾角保持在原来锁定的 50.8°', () => {
  const normal = toGalaxyView(equatorialToCartesian(192.85948, 27.12825));
  const camera = { x: Math.sin(0.8) * Math.cos(0.42), y: Math.sin(0.42), z: Math.cos(0.8) * Math.cos(0.42) };
  const angle = Math.acos(normal.x * camera.x + normal.y * camera.y + normal.z * camera.z) * 180 / Math.PI;
  assert.ok(Math.abs(angle - 50.8) < 0.1, String(angle));
});

test('旋臂的名字写在 Reid 等 2019 实测的旋臂上', () => {
  // [转折点方位角, 半径 kpc, 之前的倾角, 之后的倾角]: ln(R / R₀) = −(β − β₀) tan ψ
  const fits = {
    'arm-perseus': [40, 8.87, 10.3, 8.7], 'arm-scutum': [23, 4.91, 14.1, 12.1], 'arm-sagittarius': [24, 6.04, 17.1, 1],
    'arm-outer': [18, 12.24, 3, 9.4], 'arm-orion': [9, 8.26, 11.4, 11.4],
  };
  for (const { id, name, x, z } of GALAXY_ARMS) {
    const beta = Math.atan2(-x, z) * 180 / Math.PI, radius = Math.hypot(x, z) / 3.26156;
    const [kink, at, before, after] = fits[id];
    const expected = at * Math.exp(-((beta - kink) * Math.PI / 180) * Math.tan((beta < kink ? before : after) * Math.PI / 180));
    assert.ok(Math.abs(radius - expected) < 0.75, `${name}: ${radius.toFixed(2)} kpc, 应为 ${expected.toFixed(2)}`);
  }
  assert.ok(Math.abs(SUN_TO_CENTRE / 3.26156 - 8.18) < 0.01);
});

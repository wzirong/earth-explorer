// data/galaxy-shapes.bin 怎么读: 每个星系 6 个字节, 写法见 tools/build-galaxy-atlas.py。纯函数, 由 test/galaxy-shapes.test.js 覆盖

/**
 * 第 i 个星系的样子。at: 它的位置 (赤道直角坐标, 百万秒差距)。
 * → { radius: 百万秒差距, ball: 是椭圆的, tile: 第几张小照片, u: 长轴方向, v: 盘面上与它垂直的方向 (都是单位向量) }
 */
export function shapeOf(bytes, i, at) {
  const [size, kind, cosine, angle, low, high] = bytes.subarray(i * 6, i * 6 + 6);
  const far = Math.hypot(at.x, at.y, at.z), away = [at.x / far, at.y / far, at.z / far];
  const flat = Math.hypot(away[0], away[1]) || 1e-9;
  const east = [-away[1] / flat, away[0] / flat, 0];
  const north = [-away[2] * east[1], away[2] * east[0], flat]; // away × east
  const pa = angle * Math.PI / 180, c = cosine / 255, s = Math.sqrt(1 - c * c) * (kind & 2 ? -1 : 1);
  const ball = Boolean(kind & 1);
  const u = [0, 1, 2].map((k) => north[k] * Math.cos(pa) + east[k] * Math.sin(pa));
  const side = [0, 1, 2].map((k) => east[k] * Math.cos(pa) - north[k] * Math.sin(pa));
  const v = ball ? side : [0, 1, 2].map((k) => side[k] * c + away[k] * s);
  return {
    radius: 0.2 * Math.exp(0.0235 * size) / 1000, ball, tile: low + high * 256,
    u: { x: u[0], y: u[1], z: u[2] }, v: { x: v[0], y: v[1], z: v[2] },
  };
}

// 三维视图的相机轨迹。纯函数, 由 test/camera-path.test.js 覆盖

export const smooth = (t) => t * t * t * (t * (6 * t - 15) + 10);
export const mix = (a, b, t) => a + (b - a) * t;

/** 从 a 转到 b 走近路, 不绕圈 */
export function nearestTurn(a, b) {
  const turn = 2 * Math.PI;
  return a + ((((b - a + Math.PI) % turn) + turn) % turn) - Math.PI;
}

/**
 * 从观察距离 from 飞到 to, 注视点同时移动 gap。
 * 用 van Wijk & Nuij (2003) 的最优缩放平移轨迹: 离得远就先拉高再落下, 屏幕上的速度处处均匀。
 * 返回 { length, at(t) }: length 是这段路“看起来”有多长 (用来定时长),
 * at(t) 给出 t ∈ [0, 1] 时的观察距离, 和注视点走完的比例
 */
export function flight(from, to, gap) {
  const R = 1.4; // 平移与缩放的权衡
  if (gap < 1e-6 * Math.min(from, to)) {
    const span = Math.log(to / from);
    return { length: Math.abs(span) / R, at: (t) => ({ distance: from * Math.exp(span * t), moved: t }) };
  }
  const grown = to * to - from * from;
  const pull = R ** 4 * gap * gap;
  const start = -Math.asinh((grown + pull) / (2 * from * R * R * gap));
  const end = -Math.asinh((grown - pull) / (2 * to * R * R * gap));
  const reach = from / (R * R * gap);
  return {
    length: (end - start) / R,
    at(t) {
      const s = mix(start, end, t);
      return {
        distance: (from * Math.cosh(start)) / Math.cosh(s),
        moved: t >= 1 ? 1 : reach * Math.cosh(start) * (Math.tanh(s) - Math.tanh(start)),
      };
    },
  };
}

// 真实星空: 星表里的星等和色指数 → 屏幕上的大小、亮度和颜色

/** 色指数 B−V → 温度 → 颜色, 蓝白到橙红。饱和度压低一些, 接近肉眼看到的样子 */
export function starColour(bv) {
  const x = Math.max(-0.4, Math.min(2, bv));
  const t = 46 * (1 / (0.92 * x + 1.7) + 1 / (0.92 * x + 0.62)); // 百开尔文 (Ballesteros 2012)
  const clamp = (value) => Math.max(0, Math.min(255, value)) / 255;
  // 黑体颜色的近似 (Tanner Helland)
  const r = t <= 66 ? 1 : clamp(329.7 * (t - 60) ** -0.1332);
  const g = t <= 66 ? clamp(99.47 * Math.log(t) - 161.12) : clamp(288.12 * (t - 60) ** -0.0755);
  const b = t >= 66 ? 1 : clamp(138.52 * Math.log(t - 10) - 305.04);
  return [r, g, b].map((channel) => 0.35 + 0.65 * channel);
}

/** 星等 → [直径 (像素), 不透明度]。天狼星 −1.5 等, 肉眼极限 6 等 */
export function starLook(magnitude) {
  const brightness = Math.max(0, Math.min(1, (6.5 - magnitude) / 8));
  return [0.9 + 2.6 * brightness ** 1.5, 0.22 + 0.78 * brightness ** 0.8];
}

export async function loadStars() {
  const response = await fetch('data/stars.json');
  if (!response.ok) throw new Error(`stars ${response.status}`);
  return (await response.json()).stars;
}

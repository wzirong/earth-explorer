// 侧对着我们的盘星系, 正面是什么样没有人见过, 能推出来的只有每一圈有多亮。纯函数, 由 test/gallery.test.js 覆盖

/**
 * 侧着看, 每一列的光是视线穿过的一圈圈加起来的。从最外圈往里一层层剥 (阿贝尔变换), 就得到正面每一圈的亮度。
 * light: 从中心往外每一列有多亮 → 从中心往外每一圈有多亮
 */
export function unfold(light) {
  const n = light.length, ring = new Float64Array(n);
  const reach = (j, x) => Math.sqrt(Math.max(0, j * j - x * x)); // 第 j 圈的边界在这一列上伸出去多远
  for (let i = n - 1; i >= 0; i--) {
    const x = i + 0.5;
    let rest = light[i];
    for (let j = i + 1; j < n; j++) rest -= ring[j] * 2 * (reach(j + 1, x) - reach(j, x));
    ring[i] = Math.max(0, rest / (2 * reach(i + 1, x)));
  }
  return [...ring];
}

/** 从中心往外的一条曲线, 抹平一些; 中心那头左右对称 */
export const smoothed = (values, reach) => values.map((_, i) => {
  let sum = 0, weight = 0;
  for (let k = -reach * 2; k <= reach * 2; k++) {
    const w = Math.exp(-(k * k) / (reach * reach));
    sum += w * values[Math.min(values.length - 1, Math.abs(i + k))];
    weight += w;
  }
  return sum / weight;
});

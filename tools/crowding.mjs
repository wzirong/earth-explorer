// 每个星系周围有多挤: 到第 8 近邻居的距离换算成密度, 再与离我们差不多远的 600 个星系比 (越远, 巡天漏掉的暗星系越多)
// 返回一串数字, 每个星系一位: 0 (空旷) – 9 (最挤), 每级数量相同

/** galaxies: [{ x, y, z }], 百万秒差距, 由近到远排好 */
export function crowding(galaxies, cell = 5) {
  const grid = new Map();
  const key = (i, j, k) => (i + 1024) * 4194304 + (j + 1024) * 2048 + (k + 1024);
  const at = (value) => Math.floor(value / cell);
  for (const g of galaxies) {
    const k = key(at(g.x), at(g.y), at(g.z));
    if (grid.has(k)) grid.get(k).push(g); else grid.set(k, [g]);
  }
  function eighthNeighbour(g) {
    for (let reach = 1; reach < 12; reach++) {
      const found = [];
      for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
        for (const o of grid.get(key(at(g.x) + i, at(g.y) + j, at(g.z) + k)) || []) found.push(Math.hypot(o.x - g.x, o.y - g.y, o.z - g.z));
      }
      found.sort((a, b) => a - b);
      if (found[8] !== undefined && found[8] <= reach * cell) return found[8]; // found[0] 是自己
    }
    return 12 * cell;
  }
  const density = galaxies.map((g) => Math.log10(8 / eighthNeighbour(g) ** 3));
  const contrast = density.map((value, i) => {
    const from = Math.max(0, Math.min(galaxies.length - 600, i - 300));
    let sum = 0;
    for (let k = from; k < from + 600; k++) sum += density[k];
    return value - sum / 600;
  });
  const ranked = [...contrast].sort((a, b) => a - b);
  return contrast.map((value) => {
    let lo = 0, hi = ranked.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ranked[mid] < value) lo = mid + 1; else hi = mid; }
    return Math.min(9, Math.floor((lo / ranked.length) * 10));
  }).join('');
}

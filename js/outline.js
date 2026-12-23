// 边界线的远近几份。远看时一个像素里挤着几十个拐点, 半透明的线叠在一起会变成锯齿状的白块,
// 所以离得越远, 用的线越直。纯函数, 由 test/outline.test.js 覆盖
// 线的格式: [经度, 纬度, 经度, 纬度, …], 度

const RAD = Math.PI / 180;
const isRing = (path) => path[0] === path.at(-2) && path[1] === path.at(-1);

function extent(path) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (let i = 0; i < path.length; i += 2) {
    west = Math.min(west, path[i]); east = Math.max(east, path[i]);
    south = Math.min(south, path[i + 1]); north = Math.max(north, path[i + 1]);
  }
  return { size: Math.max((east - west) * Math.cos(south * RAD), north - south), west, south };
}

/** 去掉离直线不到 tolerance 度的拐点 (Douglas–Peucker), 首尾两点不动, 相接的线仍然接得上 */
export function straighten(path, tolerance) {
  const n = path.length / 2;
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0, turn = 0; i < n; i++) { // 跨过 180° 经线时接着往下数, 不要绕地球一圈
    if (i && Math.abs(path[i * 2] - path[i * 2 - 2]) > 180) turn += path[i * 2] < 0 ? 360 : -360;
    x[i] = path[i * 2] + turn;
    y[i] = path[i * 2 + 1];
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const spans = [[0, n - 1]];
  while (spans.length) {
    const [from, to] = spans.pop();
    const squeeze = Math.cos(y[from] * RAD); // 越靠近两极, 一度经线越短
    const dx = (x[to] - x[from]) * squeeze, dy = y[to] - y[from], length2 = dx * dx + dy * dy;
    let most = tolerance, at = 0;
    for (let i = from + 1; i < to; i++) {
      const px = (x[i] - x[from]) * squeeze, py = y[i] - y[from];
      const t = length2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / length2)) : 0;
      const off = Math.hypot(px - t * dx, py - t * dy);
      if (off > most) { most = off; at = i; }
    }
    if (at) { keep[at] = 1; spans.push([from, at], [at, to]); }
  }
  const out = [x[0], y[0]];
  for (let i = 1; i < n; i++) {
    if (!keep[i]) continue;
    // 两点之间画的是穿过地面以下的直线: 隔得太远就在中间补几个点, 不然会被地球挡住
    const [fromX, fromY] = out.slice(-2), steps = Math.max(1, Math.ceil(Math.hypot(x[i] - fromX, y[i] - fromY) / 2));
    for (let k = 1; k <= steps; k++) out.push(fromX + (x[i] - fromX) * (k / steps), fromY + (y[i] - fromY) * (k / steps));
  }
  return out;
}

/** 又细又长的一圈 (南海断续线的每一段) 只留一边: 远看时两边叠在一起, 粗得像个白块 */
function oneSide(ring) {
  const n = ring.length / 2 - 1; // 最后一点就是第一点
  let ends = [0, 0], most = -1;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const apart = Math.hypot(ring[i * 2] - ring[j * 2], ring[i * 2 + 1] - ring[j * 2 + 1]);
    if (apart > most) { most = apart; ends = [i, j]; }
  }
  return ring.slice(ends[0] * 2, ends[1] * 2 + 2);
}
const area = (ring) => { let sum = 0; for (let i = 2; i < ring.length; i += 2) sum += ring[i - 2] * ring[i + 1] - ring[i] * ring[i - 1]; return Math.abs(sum) / 2; };

/**
 * 远看用的一份 → { lines: 拉直了的线, islets: [[经度, 纬度], …] }
 * 小于 islet 度的小岛只剩一个点, 每 1° 见方最多一个: 群岛还看得出在哪, 又不会糊成一片
 */
export function coarsen(paths, tolerance, islet) {
  const lines = [], islets = new Map();
  for (const path of paths) {
    const { size, west, south } = extent(path);
    if (!isRing(path)) lines.push(straighten(path, tolerance));
    else if (size >= islet) lines.push(straighten(path.length < 400 && area(path) / size < 2 * tolerance ? oneSide(path) : path, tolerance));
    else {
      const cell = `${Math.floor(west)},${Math.floor(south)}`;
      if (!(islets.get(cell)?.size >= size)) islets.set(cell, { size, at: [path[0], path[1]] });
    }
  }
  return { lines, islets: [...islets.values()].map(({ at }) => at) };
}

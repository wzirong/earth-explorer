// 小天体和探测器在哪里。数据在 data/small_bodies.json, 由 tools/build-solar-data.py 从 NASA JPL 取来。
// 纯函数, 由 test/small-bodies.test.js 对照 JPL Horizons 检验。位置都是日心黄道坐标 (J2000), 天文单位
import { julianDate, pointOnOrbit, solveKepler } from './astro.js';
import { clockLag } from './moons.js';

const RAD = Math.PI / 180;
const DEGREES_PER_DAY = 0.9856076686; // 离太阳 1 天文单位的圆轨道每天走多少度
const today = (date) => julianDate(date) + clockLag(date) / 86400;
const inRadians = ([a, e, I, node, peri, M]) => ({ a, e, I: I * RAD, node: node * RAD, peri: peri * RAD, M: M * RAD });
const place = (orbit) => pointOnOrbit(orbit, solveKepler(orbit));

/** 某一天的轨道根数。table: { from, rows }, 每隔 step 天一组, 中间插值 */
export function elementsOn({ from, rows }, step, date) {
  const at = Math.max(0, Math.min(rows.length - 1, (today(date) - from) / step));
  const k = Math.min(rows.length - 2, Math.floor(at));
  return inRadians(rows[k].map((value, i) => value + (rows[k + 1][i] - value) * (at - k)));
}
export const bodyPosition = (table, step, date) => place(elementsOn(table, step, date));

/** 整条椭圆, 首尾相接 */
export const ellipse = (orbit, segments = 512) => Array.from({ length: segments + 1 }, (_, i) => pointOnOrbit(orbit, (i / segments) * 2 * Math.PI));
/** 走到 ellipse 的哪里了, 0–1 */
export const ellipsePhase = (orbit) => solveKepler(orbit) / (2 * Math.PI);

/** 航迹 [[儒略日, x, y, z, vx, vy, vz], …]: 相邻两点之间按位置和速度插值; 最后一点以后匀速直线飞, 出发以前是 null */
export function pathPosition(rows, date) {
  const t = today(date);
  return t < rows[0][0] ? null : pointOnPath(rows, t);
}
function pointOnPath(rows, t) {
  let low = 0, high = rows.length - 1;
  while (low < high) { const middle = (low + high + 1) >> 1; if (rows[middle][0] <= t) low = middle; else high = middle - 1; }
  const a = rows[low], b = rows[low + 1];
  const after = t - a[0];
  if (!b) return { x: a[1] + a[4] * after, y: a[2] + a[5] * after, z: a[3] + a[6] * after };
  const h = b[0] - a[0], s = after / h;
  const [p, u, q, v] = [(1 + 2 * s) * (1 - s) ** 2, s * (1 - s) ** 2 * h, s * s * (3 - 2 * s), s * s * (s - 1) * h];
  const [x, y, z] = [1, 2, 3].map((i) => p * a[i] + u * a[i + 3] + q * b[i] + v * b[i + 3]);
  return { x, y, z };
}
/** 从出发到 date 走过的路, count 个点, 转弯多的地方点密一些 */
export function pathSoFar(rows, date, count = 360) {
  const end = Math.max(today(date), rows[0][0] + 0.01), knots = [...rows.map(([t]) => t).filter((t) => t < end), end];
  return Array.from({ length: count }, (_, i) => {
    const at = (i / (count - 1)) * (knots.length - 1), k = Math.min(knots.length - 2, Math.floor(at));
    return pointOnPath(rows, knots[k] + (knots[k + 1] - knots[k]) * (at - k));
  });
}

/** 帕克太阳探测器: 每次飞掠金星后换一条椭圆, legs: [[从哪天起, 根数的日子, a, e, I, node, peri, M], …] */
export function parkerElements(legs, date) {
  const t = today(date), leg = legs.findLast(([since]) => since <= t);
  if (!leg) return null;
  const [, epoch, a, e, I, node, peri, M] = leg;
  return inRadians([a, e, I, node, peri, M + (DEGREES_PER_DAY / a ** 1.5) * (t - epoch)]);
}
export const parkerPosition = (legs, date) => { const orbit = parkerElements(legs, date); return orbit && place(orbit); };

const WEBB_LAUNCH = Date.UTC(2022, 0, 24); // 到达日地第二拉格朗日点的日子
/** 韦布望远镜: 在地球背着太阳的那一侧绕圈。earth: 地球此刻的位置 */
export function webbPosition(waves, date, earth) {
  if (date < WEBB_LAUNCH) return null;
  const t = today(date) - 2451545;
  const [out, side, up] = ['x', 'y', 'z'].map((key) => waves[key][1].reduce((sum, [size, phase, speed]) => sum + size * Math.cos(phase + speed * t), waves[key][0]));
  const r = Math.hypot(earth.x, earth.y, earth.z), x = { x: earth.x / r, y: earth.y / r, z: earth.z / r };
  const flat = Math.hypot(x.x, x.y); // 黄道北极去掉朝外的分量
  const z = { x: (-x.x * x.z) / flat, y: (-x.y * x.z) / flat, z: flat };
  const y = { x: z.y * x.z - z.z * x.y, y: z.z * x.x - z.x * x.z, z: z.x * x.y - z.y * x.x };
  const mix = (axis) => earth[axis] + out * x[axis] + side * y[axis] + up * z[axis];
  return { x: mix('x'), y: mix('y'), z: mix('z') };
}

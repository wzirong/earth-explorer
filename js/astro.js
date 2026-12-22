// 天文计算: 行星位置、太阳直射点、宇宙学距离。纯函数, 由 test/astro.test.js 对照 NASA JPL Horizons 和 astropy 检验

const RAD = Math.PI / 180;
const DAY_MS = 86400000;

export const julianDate = (date) => date.getTime() / DAY_MS + 2440587.5;
const centuriesSinceJ2000 = (date) => (julianDate(date) - 2451545) / 36525;

// JPL “Approximate Positions of the Planets” 表 1, 适用 1800–2050 年
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
// 每行: 半长轴 a (AU), 偏心率 e, 倾角 I, 平黄经 L, 近日点黄经 ϖ, 升交点黄经 Ω (度); 第二行是每世纪变化率
const ELEMENTS = {
  mercury: [[0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
  venus: [[0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418]],
  earth: [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0]],
  mars: [[1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
  jupiter: [[5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
  saturn: [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
  uranus: [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503],
    [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
  neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
  pluto: [[39.48211675, 0.2488273, 17.14001206, 238.92903833, 224.06891629, 110.30393684],
    [-0.00031596, 0.0000517, 0.00004818, 145.20780515, -0.04062942, -0.01183482]],
};

export const PLANET_IDS = Object.keys(ELEMENTS);
export const POSITIONS_VALID = { from: new Date(Date.UTC(1800, 0, 1)), to: new Date(Date.UTC(2050, 0, 1)) };

function elementsAt(id, date) {
  const T = centuriesSinceJ2000(date);
  const [a, e, I, L, periLon, node] = ELEMENTS[id][0].map((value, i) => value + ELEMENTS[id][1][i] * T);
  return { a, e, I: I * RAD, node: node * RAD, peri: (periLon - node) * RAD, M: (L - periLon) * RAD };
}

/** 偏近点角 E → 日心黄道坐标 (AU, J2000) */
function pointOnOrbit({ a, e, I, node, peri }, E) {
  const px = a * (Math.cos(E) - e);
  const py = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(peri), sw = Math.sin(peri);
  const cn = Math.cos(node), sn = Math.sin(node);
  const ci = Math.cos(I), si = Math.sin(I);
  return {
    x: (cw * cn - sw * sn * ci) * px + (-sw * cn - cw * sn * ci) * py,
    y: (cw * sn + sw * cn * ci) * px + (-sw * sn + cw * cn * ci) * py,
    z: sw * si * px + cw * si * py,
  };
}

/** 行星在某一时刻的日心黄道坐标 (AU, J2000) */
export function planetPosition(id, date) {
  const orbit = elementsAt(id, date);
  let E = orbit.M + orbit.e * Math.sin(orbit.M);
  for (let i = 0; i < 8; i++) { // 牛顿法解开普勒方程 M = E − e·sin E
    E -= (E - orbit.e * Math.sin(E) - orbit.M) / (1 - orbit.e * Math.cos(E));
  }
  return pointOnOrbit(orbit, E);
}

/** 整条椭圆轨道, 首尾相接 */
export function orbitPath(id, date, segments = 256) {
  const orbit = elementsAt(id, date);
  return Array.from({ length: segments + 1 }, (_, i) => pointOnOrbit(orbit, (i / segments) * 2 * Math.PI));
}

export const distance = (p, q = { x: 0, y: 0, z: 0 }) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

/** 太阳直射点: 此刻正午太阳在头顶正上方的地方 (度, 东经北纬为正) */
export function subsolarPoint(date) {
  const T = centuriesSinceJ2000(date);
  const meanLongitude = 280.46646 + 36000.76983 * T;
  const M = (357.52911 + 35999.05029 * T) * RAD;
  const centre = (1.914602 - 0.004817 * T) * Math.sin(M)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const lambda = (meanLongitude + centre) * RAD;
  const obliquity = (23.439291 - 0.0130042 * T) * RAD;
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(lambda), Math.cos(lambda)) / RAD;
  const siderealTime = 280.46061837 + 360.98564736629 * (julianDate(date) - 2451545);
  return {
    lat: Math.asin(Math.sin(obliquity) * Math.sin(lambda)) / RAD,
    lon: wrapDegrees(rightAscension - siderealTime),
  };
}

/** 角度收进 (−180, 180] */
export function wrapDegrees(degrees) {
  const wrapped = ((degrees % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

/** 晨昏线: 离直射点正好 90° 的大圆, 返回 [经度, 纬度] 数组 */
export function terminator(date, segments = 180) {
  const { lat, lon } = subsolarPoint(date);
  const phi = lat * RAD, lam = lon * RAD;
  // u、v 与太阳方向两两垂直, 张成晨昏圈所在的平面
  const u = [-Math.sin(lam), Math.cos(lam), 0];
  const v = [-Math.sin(phi) * Math.cos(lam), -Math.sin(phi) * Math.sin(lam), Math.cos(phi)];
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = (i / segments) * 2 * Math.PI;
    const [x, y, z] = u.map((ui, k) => ui * Math.cos(t) + v[k] * Math.sin(t));
    return [Math.atan2(y, x) / RAD, Math.asin(Math.max(-1, Math.min(1, z))) / RAD];
  });
}

/** 赤经赤纬 (度) + 距离 → 赤道直角坐标, 与数据文件里的 x/y/z 同一套约定 */
export function equatorialToCartesian(ra, dec, d = 1) {
  const cosDec = Math.cos(dec * RAD);
  return {
    x: d * cosDec * Math.cos(ra * RAD),
    y: d * cosDec * Math.sin(ra * RAD),
    z: d * Math.sin(dec * RAD),
  };
}

// ── 宇宙学 (Planck 2018, 平直宇宙) ────────────────────────
const H0 = 67.66, OMEGA_M = 0.3097, OMEGA_R = 9.1e-5;
const HUBBLE_DISTANCE_GLY = (299792.458 / H0) * 3.261563777 / 1000;

/** 红移 → 共动距离 (十亿光年): 今天那个天体离我们有多远 */
export function comovingDistance(z, steps = 400) {
  // 令 x = ln(1+z), 大红移下被积函数依然平滑; 辛普森法
  const end = Math.log(1 + z);
  const f = (x) => {
    const s = Math.exp(x);
    return s / Math.sqrt(OMEGA_R * s ** 4 + OMEGA_M * s ** 3 + 1 - OMEGA_M - OMEGA_R);
  };
  const h = end / steps;
  let sum = f(0) + f(end);
  for (let i = 1; i < steps; i++) sum += f(i * h) * (i % 2 ? 4 : 2);
  return HUBBLE_DISTANCE_GLY * (h / 3) * sum;
}

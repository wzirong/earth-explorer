// 天文计算: 行星位置、太阳直射点、宇宙学距离。纯函数, 由 test/astro.test.js 对照 NASA JPL Horizons 和 astropy 检验

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
export const AU_KM = 149597870.7;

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

function solveKepler(orbit) {
  let E = orbit.M + orbit.e * Math.sin(orbit.M);
  for (let i = 0; i < 8; i++) { // 牛顿法解开普勒方程 M = E − e·sin E
    E -= (E - orbit.e * Math.sin(E) - orbit.M) / (1 - orbit.e * Math.cos(E));
  }
  return E;
}

/** 行星在某一时刻的日心黄道坐标 (AU, J2000) */
export function planetPosition(id, date) {
  const orbit = elementsAt(id, date);
  return pointOnOrbit(orbit, solveKepler(orbit));
}

/** 行星走到 orbitPath 的哪里了, 0–1 */
export function orbitPhase(id, date) {
  const turns = solveKepler(elementsAt(id, date)) / (2 * Math.PI);
  return turns - Math.floor(turns);
}

/** 整条椭圆轨道, 首尾相接 */
export function orbitPath(id, date, segments = 256) {
  const orbit = elementsAt(id, date);
  return Array.from({ length: segments + 1 }, (_, i) => pointOnOrbit(orbit, (i / segments) * 2 * Math.PI));
}

/** 月球相对地球的黄道坐标 (AU, J2000)。《天文年历》低精度公式, 误差约 0.3° */
export function moonPosition(date) {
  const T = centuriesSinceJ2000(date);
  const sin = (a, b) => Math.sin((a + b * T) * RAD), cos = (a, b) => Math.cos((a + b * T) * RAD);
  const longitude = 218.32 + 481267.881 * T + 6.29 * sin(135, 477198.87) - 1.27 * sin(259.3, -413335.36) + 0.66 * sin(235.7, 890534.22)
    + 0.21 * sin(269.9, 954397.74) - 0.19 * sin(357.5, 35999.05) - 0.11 * sin(186.5, 966404.03) - 1.397 * T; // 末项: 岁差, 换回 J2000
  const latitude = 5.13 * sin(93.3, 483202.02) + 0.28 * sin(228.2, 960400.89) - 0.28 * sin(318.3, 6003.15) - 0.17 * sin(217.6, -407332.21);
  const parallax = 0.9508 + 0.0518 * cos(135, 477198.87) + 0.0095 * cos(259.3, -413335.36) + 0.0078 * cos(235.7, 890534.22) + 0.0028 * cos(269.9, 954397.74);
  const d = 6378.14 / Math.sin(parallax * RAD) / AU_KM;
  const l = longitude * RAD, b = latitude * RAD;
  return { x: d * Math.cos(b) * Math.cos(l), y: d * Math.cos(b) * Math.sin(l), z: d * Math.sin(b) };
}

// ── 自转 ──────────────────────────────────────────────────
// IAU 制图坐标工作组: 北极的赤经赤纬 (度), 本初子午线的角度和每天转过的度数
const ROTATION = {
  sun: [286.13, 63.87, 84.176, 14.1844], mercury: [281.0103, 61.4155, 329.5988, 6.1385108], venus: [272.76, 67.16, 160.2, -1.4813688],
  earth: [0, 90, 190.147, 360.9856235], moon: [269.9949, 66.5392, 38.3213, 13.17635815], mars: [317.68143, 52.8865, 176.63, 350.89198226],
  jupiter: [268.056595, 64.495303, 284.95, 870.536], saturn: [40.589, 83.537, 38.9, 810.7939024], uranus: [257.311, -15.175, 203.81, -501.1600928],
  neptune: [299.36, 43.46, 249.978, 541.1397757], pluto: [132.993, -6.163, 302.695, 56.3625225],
};
export const spinRate = (id) => ROTATION[id][3]; // 度/天, 负数是反着转

/** 赤道直角坐标 → 黄道直角坐标 (J2000) */
export function toEcliptic({ x, y, z }) {
  const c = Math.cos(23.4392911 * RAD), s = Math.sin(23.4392911 * RAD);
  return { x, y: y * c + z * s, z: -y * s + z * c };
}

/**
 * 天体此刻的朝向, 用黄道坐标系里的三个单位向量表示: 本初子午线、东经 90°、北极。
 * turn 可以直接指定转过的角度 (度), 用来在快进时限制转速
 */
export function bodyFrame(id, date, turn = null) {
  const [ra, dec, w0, rate] = ROTATION[id];
  const days = julianDate(date) - 2451545;
  // 月球永远把同一面朝着地球; 平均公式差几度, 直接按它此刻的位置算
  if (id === 'moon' && turn === null) {
    const m = moonPosition(date);
    const r = Math.hypot(m.x, m.y, m.z);
    const toEarth = { x: -m.x / r, y: -m.y / r, z: -m.z / r };
    const pole = toEcliptic(equatorialToCartesian(ra, dec));
    const east = normalise(cross(pole, toEarth));
    return { prime: toEarth, east, pole: cross(toEarth, east) };
  }
  const w = ((turn ?? w0 + rate * days) % 360) * RAD;
  const pole = equatorialToCartesian(ra, dec);
  const node = { x: -Math.sin(ra * RAD), y: Math.cos(ra * RAD), z: 0 }; // 天体赤道与地球赤道的交点
  const side = cross(pole, node);
  const mix = (a, b) => toEcliptic({ x: node.x * a + side.x * b, y: node.y * a + side.y * b, z: node.z * a + side.z * b });
  return { prime: mix(Math.cos(w), Math.sin(w)), east: mix(-Math.sin(w), Math.cos(w)), pole: toEcliptic(pole) };
}
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const normalise = (a) => { const r = Math.hypot(a.x, a.y, a.z); return { x: a.x / r, y: a.y / r, z: a.z / r }; };

/** 天体表面哪个地方正对着 direction 这个方向 → { lat, lon }, 东经为正 */
export function facing(frame, direction) {
  const d = normalise(direction);
  return { lat: Math.asin(Math.max(-1, Math.min(1, dot(d, frame.pole)))) / RAD, lon: Math.atan2(dot(d, frame.east), dot(d, frame.prime)) / RAD };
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

// 赤道坐标 (J2000) → 银道坐标、超银道坐标的旋转矩阵, 取自 astropy
const GALACTIC = [[-0.0548756577, -0.873437052, -0.4838350736], [0.4941094372, -0.4448297212, 0.746982184], [-0.8676661376, -0.1980763373, 0.4559838137]];
const SUPERGALACTIC = [[0.3750155557, 0.3413588719, 0.8618801852], [-0.8983204377, -0.0957271002, 0.42878516], [0.2288749094, -0.9350456903, 0.2707504995]];
const turn = ([a, b, c]) => ({ x, y, z }) => ({
  x: a[0] * x + a[1] * y + a[2] * z, y: b[0] * x + b[1] * y + b[2] * z, z: c[0] * x + c[1] * y + c[2] * z,
});
/**
 * 一个倾斜的星系盘在空间里的朝向 (赤道坐标的单位向量)
 * u: 长轴, 朝方位角 pa 那一端; v: 盘面内与它垂直, 朝 pa + 90° 那一侧 (离我们较远的一侧); normal: 盘面法线, 朝着我们这一面
 */
export function discBasis(raDeg, decDeg, paDeg, inclinationDeg) {
  const [ra, dec, pa, i] = [raDeg, decDeg, paDeg, inclinationDeg].map((degrees) => degrees * RAD);
  const north = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
  const east = [-Math.sin(ra), Math.cos(ra), 0];
  const away = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const blend = (f) => { const [x, y, z] = [0, 1, 2].map(f); return { x, y, z }; };
  return {
    u: blend((k) => north[k] * Math.cos(pa) + east[k] * Math.sin(pa)),
    v: blend((k) => (east[k] * Math.cos(pa) - north[k] * Math.sin(pa)) * Math.cos(i) + away[k] * Math.sin(i)),
    normal: blend((k) => (east[k] * Math.cos(pa) - north[k] * Math.sin(pa)) * Math.sin(i) - away[k] * Math.cos(i)),
  };
}

const transpose = (m) => m[0].map((_, i) => m.map((row) => row[i])); // 旋转矩阵的逆
/** x 轴指向银心, z 轴指向北银极 */
export const toGalactic = turn(GALACTIC);
export const fromGalactic = turn(transpose(GALACTIC));
/** 附近的星系大多铺在 z = 0 的超银道面两侧 */
export const toSupergalactic = turn(SUPERGALACTIC);
export const fromSupergalactic = turn(transpose(SUPERGALACTIC));

// ── 宇宙学 (Planck 2018, 平直宇宙) ────────────────────────
const H0 = 67.66, OMEGA_M = 0.3097, OMEGA_R = 9.1e-5;
const HUBBLE_DISTANCE_GLY = (299792.458 / H0) * 3.261563777 / 1000;

/** 辛普森积分 */
function integrate(f, end, steps) {
  const h = end / steps;
  let sum = f(0) + f(end);
  for (let i = 1; i < steps; i++) sum += f(i * h) * (i % 2 ? 4 : 2);
  return (h / 3) * sum;
}
const expansion = (s) => Math.sqrt(OMEGA_R * s ** 4 + OMEGA_M * s ** 3 + 1 - OMEGA_M - OMEGA_R); // s = 1 + z

/** 红移 → 共动距离 (十亿光年): 今天那个天体离我们有多远。以 ln(1+z) 为自变量, 大红移下被积函数依然平滑 */
export const comovingDistance = (z, steps = 400) => HUBBLE_DISTANCE_GLY * integrate((x) => Math.exp(x) / expansion(Math.exp(x)), Math.log(1 + z), steps);

/** 红移 → 光出发时宇宙的年龄 (十亿年) */
export const cosmicAge = (z) => (977.792 / H0) * integrate((x) => 1 / expansion((1 + z) * Math.exp(x)), 18, 800);

/** 共动距离 (十亿光年) → 红移 */
export function redshiftAt(gly) {
  let low = 0, high = 1100;
  for (let i = 0; i < 60; i++) { const middle = (low + high) / 2; if (comovingDistance(middle, 200) < gly) low = middle; else high = middle; }
  return (low + high) / 2;
}

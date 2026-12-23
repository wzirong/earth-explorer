// 卫星在哪里、哪一面朝外, 以及日食和月食。纯函数, 由 test/moons.test.js 对照 NASA JPL Horizons 和 NASA 日月食表检验
import { AU_KM, bodyFrame, facing, julianDate, planetPosition } from './astro.js';
import { LUNAR, SATELLITES } from './moon-orbits.js';

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const unit = (a) => { const r = Math.hypot(a.x, a.y, a.z); return { x: a.x / r, y: a.y / r, z: a.z / r }; };
const blend = (a, s, b, t) => ({ x: a.x * s + b.x * t, y: a.y * s + b.y * t, z: a.z * s + b.z * t });
const minus = ({ x, y, z }) => ({ x: -x, y: -y, z: -z });

// 天体运动用的均匀时间比钟表时间 (UTC) 快多少秒: 地球自转不匀造成的。[年份, 秒]
const CLOCK_LAG = [[1800, 13.7], [1820, 12], [1840, 5.7], [1860, 7.9], [1880, -5.4], [1900, -2.7], [1910, 10.4], [1920, 21.2], [1940, 24.3], [1950, 29.1], [1960, 33.2], [1970, 40.2],
  [1980, 50.5], [1990, 56.9], [2000, 63.8], [2010, 66.1], [2020, 69.4], [2027, 69.1], [2050, 78]];
export function clockLag(date) {
  const year = 1970 + date.getTime() / (365.2425 * DAY_MS);
  const next = CLOCK_LAG.findIndex(([y]) => y > year);
  if (next <= 0) return next ? CLOCK_LAG.at(-1)[1] : CLOCK_LAG[0][1];
  const [y0, s0] = CLOCK_LAG[next - 1], [y1, s1] = CLOCK_LAG[next];
  return s0 + ((s1 - s0) * (year - y0)) / (y1 - y0);
}
/** 从 J2000 起算的天数, 用均匀时间 */
const daysFrom2000 = (date) => julianDate(date) - 2451545 + clockLag(date) / 86400;

// ── 其他行星的卫星 ────────────────────────────────────────
const planes = new Map(); // 每颗卫星轨道面的三根轴: 与黄道的交线、面内垂直于它的方向、法线
for (const [id, { pole: [x, y, z] }] of Object.entries(SATELLITES)) {
  const w = { x, y, z }, u = unit(cross({ x: 0, y: 0, z: 1 }, w));
  planes.set(id, [u, cross(w, u), w]);
}

export const SATELLITE_IDS = Object.keys(SATELLITES);
/** 绕行星一圈要几天。负数: 倒着转 (相对它的行星) */
export const satellitePeriod = (id) => (2 * Math.PI) / Math.abs(SATELLITES[id].plane[0][2]);
export const satelliteDistance = (id) => SATELLITES[id].size / AU_KM;

/** 卫星相对它的行星在哪里: 黄道坐标 (J2000), 天文单位 */
export function satellitePosition(id, date) {
  const { size, plane, tilt, bend = 0 } = SATELLITES[id];
  const t = daysFrom2000(date), extra = bend * t * t;
  let a = 0, b = 0, c = 0;
  for (const [amount, phase, speed] of plane) { const angle = phase + speed * t + extra; a += amount * Math.cos(angle); b += amount * Math.sin(angle); }
  for (const [amount, phase, speed] of tilt) c += amount * Math.cos(phase + speed * t);
  const [u, v, w] = planes.get(id), scale = size / AU_KM;
  return { x: (a * u.x + b * v.x + c * w.x) * scale, y: (a * u.y + b * v.y + c * w.y) * scale, z: (a * u.z + b * v.z + c * w.z) * scale };
}

/**
 * 大卫星都被潮汐锁住了, 永远用同一面 (0° 经线) 朝着行星。
 * north: 行星的北极, 卫星的北极取轨道面法线里靠近它的那一根 (海卫一倒着转, 法线朝南)
 */
export function satelliteFrame(id, at, north) {
  const prime = minus(unit(at));
  let [, , pole] = planes.get(id);
  if (dot(pole, north) < 0) pole = minus(pole);
  const east = unit(cross(pole, prime));
  return { prime, east, pole: cross(prime, east) };
}

// ── 月球 ──────────────────────────────────────────────────
const polynomial = (T, ...c) => c.reduceRight((sum, each) => sum * T + each, 0) * RAD;
function lunarAngles(T) {
  return {
    mean: polynomial(T, 218.3164477, 481267.88123421, -0.0015786, 1 / 538841, -1 / 65194000), // 平黄经
    D: polynomial(T, 297.8501921, 445267.1114034, -0.0018819, 1 / 545868, -1 / 113065000), // 与太阳的平角距
    M: polynomial(T, 357.5291092, 35999.0502909, -0.0001536, 1 / 24490000), // 太阳平近点角
    Mp: polynomial(T, 134.9633964, 477198.8675055, 0.0087414, 1 / 69699, -1 / 14712000), // 月球平近点角
    F: polynomial(T, 93.272095, 483202.0175233, -0.0036539, -1 / 3526000, 1 / 863310000), // 离升交点的平角距
  };
}

/** 月球相对地球在哪里: 黄道坐标 (J2000), 天文单位。误差约 10 角秒、20 公里 */
export function moonPosition(date) {
  const T = daysFrom2000(date) / 36525;
  const { mean, D, M, Mp, F } = lunarAngles(T);
  const E = 1 - 0.002516 * T; // 地球轨道的偏心率在变小
  const sum = ({ terms }, wave) => terms.reduce((total, [d, m, mp, f, size]) => total + size * (m ? E ** Math.abs(m) : 1) * wave(d * D + m * M + mp * Mp + f * F), 0);
  const [l0, l1, l2] = LUNAR.lon.slow, [b1, b2] = LUNAR.lat.slow, [r0, r1, r2] = LUNAR.dist.slow;
  const second = RAD / 3600;
  const lon = mean + (sum(LUNAR.lon, Math.sin) + l0 + l1 * T + l2 * T * T) * second;
  const lat = (sum(LUNAR.lat, Math.sin) + T * (b1 * Math.sin(mean) + b2 * Math.cos(mean))) * second;
  const r = (sum(LUNAR.dist, Math.cos) + r0 + r1 * T + r2 * T * T) / AU_KM;
  return { x: r * Math.cos(lat) * Math.cos(lon), y: r * Math.cos(lat) * Math.sin(lon), z: r * Math.sin(lat) };
}

/** 月球的朝向 (卡西尼定律): 匀速自转, 自转轴与轨道面法线分居黄道北极两侧。所以从地球上看它会轻轻摇头点头 */
export function moonFrame(date) {
  const T = daysFrom2000(date) / 36525;
  const { mean, F } = lunarAngles(T);
  const node = mean - F - 1.396971 * T * RAD, tilt = 1.54242 * RAD; // 减去岁差, 换到 J2000 的春分点
  const line = { x: Math.cos(node), y: Math.sin(node), z: 0 };
  const pole = { x: -Math.sin(tilt) * Math.sin(node), y: Math.sin(tilt) * Math.cos(node), z: Math.cos(tilt) };
  const side = cross(pole, line);
  const turn = F + Math.PI; // 本初子午线朝着地球, 也就是从地球看月球的反方向
  return { prime: blend(line, Math.cos(turn), side, Math.sin(turn)), east: blend(line, -Math.sin(turn), side, Math.cos(turn)), pole };
}

// ── 日食和月食 ────────────────────────────────────────────
const SUN = 695700, MOON = 1737.4, EARTH = 6378.137; // 半径, 公里

/** 这一刻影子的轴线从目标的中心旁边多远处经过。日食: 月球的影子落向地球; 月食: 地球的影子落向月球。单位公里 */
function alignment(kind, date) {
  const sun = minus(planetPosition('earth', date)); // 从地球看太阳
  const moon = moonPosition(date);
  const caster = kind === 'solar' ? moon : { x: 0, y: 0, z: 0 }, target = kind === 'solar' ? { x: 0, y: 0, z: 0 } : moon;
  const span = { x: caster.x - sun.x, y: caster.y - sun.y, z: caster.z - sun.z };
  const long = Math.hypot(span.x, span.y, span.z), axis = unit(span);
  const beyond = { x: target.x - caster.x, y: target.y - caster.y, z: target.z - caster.z };
  const along = dot(beyond, axis);
  return { miss: Math.sqrt(Math.max(0, dot(beyond, beyond) - along * along)) * AU_KM, along: along * AU_KM, long: long * AU_KM };
}

/** 日食时月球影子的正中落在地面哪里 → { lat, lon }; 从地球旁边擦过去的是 null */
export function shadowPoint(date) {
  const moon = moonPosition(date), sun = minus(planetPosition('earth', date));
  const axis = unit({ x: moon.x - sun.x, y: moon.y - sun.y, z: moon.z - sun.z });
  const along = dot(moon, axis), radius = EARTH / AU_KM;
  const room = along * along - dot(moon, moon) + radius * radius;
  return room < 0 ? null : facing(bodyFrame('earth', date), blend(moon, 1, axis, -along - Math.sqrt(room)));
}

/** 日食 (kind = 'solar') 或月食 ('lunar') 在 near 前后一天里最深的时刻与类型; 没有就是 null */
function eclipseAround(kind, near) {
  let low = near - DAY_MS, high = near + DAY_MS;
  while (high - low > 1000) { // 三分法找影子轴线离得最近的时刻
    const third = (high - low) / 3, a = low + third, b = high - third;
    if (alignment(kind, new Date(a)).miss < alignment(kind, new Date(b)).miss) high = b; else low = a;
  }
  const at = new Date((low + high) / 2);
  const { miss, along, long } = alignment(kind, at);
  if (along <= 0) return null;
  const caster = kind === 'solar' ? MOON : EARTH * 1.01; // 地球的大气也挡光, 影子大 1% 左右
  const inner = caster - (along * (SUN - caster)) / long, outer = caster + (along * (SUN + caster)) / long; // 本影、半影在目标处的半径
  if (kind === 'lunar') {
    if (miss > inner + MOON) return null; // 只进半影的月食肉眼看不出来, 不算
    return { kind, at, type: miss < inner - MOON ? 'total' : 'partial', miss };
  }
  if (miss > outer + EARTH * 0.9972) return null;
  if (miss > EARTH * 0.9972) return { kind, at, type: 'partial', miss };
  const surface = Math.sqrt(Math.max(0, EARTH ** 2 - miss ** 2)); // 影子落在朝向月球的地面上, 比地心近这么多
  return { kind, at, type: caster - ((along - surface) * (SUN - caster)) / long > 0 ? 'total' : 'annular', miss };
}

/** date 之后 (step = −1: 之前) 最近的一次日食或月食; types 只要这几种。超出星历范围是 null */
export function nextEclipse(kind, date, { step = 1, types = null, limit = 60 } = {}) {
  const MONTH = 29.530588861 * DAY_MS, first = Date.UTC(2000, 0, 6, 18, 14) + (kind === 'lunar' ? MONTH / 2 : 0);
  let k = Math.floor((date.getTime() - first) / MONTH) - step;
  for (let i = 0; i < limit * 13; i++, k += step) {
    const found = eclipseAround(kind, first + k * MONTH);
    if (found && (found.at - date) * step > 0 && (!types || types.includes(found.type))) return found;
  }
  return null;
}

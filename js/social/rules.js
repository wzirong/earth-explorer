// 地球广场里, 网页和服务器共同遵守的规矩: 定位怎样模糊、形象有哪些选择、字数上限。纯函数, 由 test/social-rules.test.js 覆盖

export const LIMITS = { name: 16, chat: 200, post: 140 };
export const NEAR_METRES = 60000; // “附近”频道能传多远
export const EMOTES = ['wave', 'dance', 'jump', 'heart'];
export const HATS = ['none', 'cap', 'crown', 'cat', 'antenna'];
export const OUTFITS = ['#ff7a59', '#4fc3f7', '#7ed491', '#ffd25a', '#b79cff', '#ff8fb8', '#f4f6f8', '#3c4658'];
export const SKINS = ['#ffdfc4', '#eab98f', '#b97d53', '#70462f', '#8fd3ff', '#a6e6b9'];

/** 谁能看到我的定位。area: 所有人只看到大概; friends: 好友看到精确的, 其他人仍是大概 */
export const LEVELS = ['hidden', 'area', 'friends'];

const CELL = 0.1; // 度, 南北约 11 公里
const round = (value, digits) => Number(value.toFixed(digits));

/**
 * 模糊定位: 挪到所在格子的正中。同一格里永远得到同一个点, 所以多看几次也猜不出真正的位置 (随机抖动做不到这一点)。
 * 越靠近两极经线越密, 格子的经度要相应放宽, 免得越来越窄
 */
export function coarsen({ lat, lon }) {
  const row = Math.min(Math.floor((lat + 90) / CELL), Math.round(180 / CELL) - 1);
  const middle = (row + 0.5) * CELL - 90;
  const columns = Math.max(1, Math.round((360 / CELL) * Math.cos(middle * (Math.PI / 180))));
  const column = Math.min(Math.floor(((lon + 180) / 360) * columns), columns - 1);
  return { lat: round(middle, 4), lon: round(((column + 0.5) / columns) * 360 - 180, 4) };
}

/** 两点相距多少米 (球面) */
export function metresBetween(a, b) {
  const RAD = Math.PI / 180, sin = (x) => Math.sin(x / 2) ** 2;
  const x = sin((b.lat - a.lat) * RAD) + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * sin((b.lon - a.lon) * RAD);
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** 从 from 出发, 朝 heading (弧度, 0 朝北) 走 metres 米 */
export function walk({ lat, lon }, heading, metres) {
  const RAD = Math.PI / 180, d = metres / 6371000, p = lat * RAD;
  const north = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(heading));
  const east = Math.atan2(Math.sin(heading) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(north));
  return { lat: Math.max(-85, Math.min(85, north / RAD)), lon: ((lon + east / RAD + 540) % 360) - 180 };
}

export const distanceText = (metres) => (metres < 1000 ? '1 公里内' : `${Number((metres / 1000).toPrecision(metres < 1e5 ? 2 : 3)).toLocaleString('zh-CN')} 公里`);

/** 外面来的坐标: 不像话的返回 null */
export function cleanPoint(point) {
  const { lat, lon } = point ?? {};
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat: round(lat, 5), lon: round(lon, 5) };
}

/** 外面来的文字: 去掉控制字符和能把整行字倒过来的方向符, 合并空白, 截到上限。按字算, 不会把表情切成两半 */
export function cleanText(text, limit) {
  if (typeof text !== 'string') return '';
  const tidy = text.slice(0, limit * 8).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim();
  return [...tidy].slice(0, limit).join('').trim();
}

export function cleanLook(look) {
  const pick = (list, value) => (list.includes(value) ? value : list[0]);
  return { outfit: pick(OUTFITS, look?.outfit), skin: pick(SKINS, look?.skin), hat: pick(HATS, look?.hat) };
}

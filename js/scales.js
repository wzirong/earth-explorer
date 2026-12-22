// 七个空间尺度, 以及在它们之间换算、描述长度的纯函数

export const AU = 1.495978707e11;            // 米
export const LIGHT_YEAR = 9.4607304725808e15; // 米

// 顺序就是旅程的顺序。size 是这个尺度的真实跨度 (米), 决定它在宇宙标尺上的位置
export const SCALES = [
  {
    id: 'earth', name: '地球', icon: '🌍', page: null,
    size: 1.2742e7, sizeText: '直径 12,742 公里',
    story: '目前已知唯一有生命的地方。你认识的每个人，都在这颗直径不到 1.3 万公里的石头上。',
  },
  {
    id: 'solar', name: '太阳系', icon: '☀️', page: 'solar-system-view.html',
    size: 60.14 * AU, sizeText: '海王星轨道直径 90 亿公里',
    story: '阳光走到地球要 8 分 20 秒，走到海王星要 4 个多小时。行星此刻的位置按 NASA 轨道根数算出。',
  },
  {
    id: 'galaxy', name: '银河系', icon: '🌌', page: 'galaxy-3d-view.html',
    size: 1e5 * LIGHT_YEAR, sizeText: '直径约 10 万光年',
    story: '上千亿颗恒星组成的旋涡。太阳在离中心 2.67 万光年的地方，绕一圈要两亿多年。',
  },
  {
    id: 'localgroup', name: '本星系群', icon: '🌃', page: 'local-group-3d-view.html',
    size: 1e7 * LIGHT_YEAR, sizeText: '直径约 1,000 万光年',
    story: '银河系和仙女座星系各带着一群小星系，正在互相靠近。这里的每个点都是一个有名字的真实星系。',
  },
  {
    id: 'virgo-supercluster', name: '室女座超星系团', icon: '🌐', page: 'virgo-supercluster-3d-view.html',
    size: 1.1e8 * LIGHT_YEAR, sizeText: '直径约 1.1 亿光年',
    story: '本星系群只是它边缘的一小撮。中心的室女座星系团有上千个星系，离我们约 5,400 万光年。',
  },
  {
    id: 'laniakea', name: '拉尼亚凯亚', icon: '✨', page: 'laniakea-3d-view.html',
    size: 5.2e8 * LIGHT_YEAR, sizeText: '直径约 5.2 亿光年',
    story: '夏威夷语“无尽的天堂”。2014 年，天文学家根据星系流动的方向画出了这个超星系团的边界。',
  },
  {
    id: 'observable', name: '可观测宇宙', icon: '🔭', page: 'observable-3d-view.html',
    size: 9.3e10 * LIGHT_YEAR, sizeText: '直径约 930 亿光年',
    story: '再往外，光从宇宙诞生走到今天也来不及到达我们。那里不是宇宙的尽头，只是我们视野的尽头。',
  },
];

export const scaleIndex = (id) => SCALES.findIndex((scale) => scale.id === id);
export const scaleById = (id) => SCALES[scaleIndex(id)] || null;
export const neighbour = (id, step) => SCALES[scaleIndex(id) + step] || null;

// ── 宇宙标尺: 对数坐标, 每格是上一格的 10 倍 ──────────────
export const RULER = { min: 6.4, max: 27.5 }; // log10(米)

/** 长度 → 标尺上的位置, 0 = 最小一端, 1 = 最大一端 */
export function rulerPosition(metres) {
  const t = (Math.log10(metres) - RULER.min) / (RULER.max - RULER.min);
  return Math.min(1, Math.max(0, t));
}

export const RULER_MARKS = [
  { size: AU, label: '1 天文单位' },
  { size: LIGHT_YEAR, label: '1 光年' },
  { size: 1e6 * LIGHT_YEAR, label: '100 万光年' },
  { size: 1e9 * LIGHT_YEAR, label: '10 亿光年' },
];

// ── 中文长度 ──────────────────────────────────────────────
const significant = (value, digits) => Number(value.toPrecision(digits));

/** 拆成 [数字, 万/亿/万亿/亿亿] 两段, 后面接单位时不留多余空格 */
function countParts(value, digits = 2) {
  const v = significant(value, digits);
  for (const [unit, name] of [[1e16, '亿亿'], [1e12, '万亿'], [1e8, '亿'], [1e4, '万']]) {
    if (v >= unit) return [significant(v / unit, digits).toLocaleString('zh-CN'), name];
  }
  return [v.toLocaleString('zh-CN'), ''];
}

/** 12742 → “1.3 万”; formatCount(9.3e10, '倍') → “930 亿倍” */
export const formatCount = (value, unit = '', digits) => { const [number, big] = countParts(value, digits); return `${number} ${big}${unit}`.trim(); };

/** 米 → 人能读的中文长度, 例如 “1.3 万公里”、“930 亿光年” */
export function formatLength(metres, digits) {
  const inUnit = (value, unit) => {
    const [number, big] = countParts(value, digits);
    return `${number} ${big}${unit}`;
  };
  if (metres < 1e3) return inUnit(metres, '米');
  if (metres < 1e13) return inUnit(metres / 1e3, '公里');
  if (metres < 0.1 * LIGHT_YEAR) return inUnit(metres / AU, '天文单位');
  return inUnit(metres / LIGHT_YEAR, '光年');
}

/** “比太阳系大 1.1 亿倍” 里的那个倍数 */
export function sizeRatio(fromId, toId) {
  const ratio = scaleById(toId).size / scaleById(fromId).size;
  return ratio >= 1 ? ratio : 1 / ratio;
}

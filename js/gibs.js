// NASA GIBS 卫星图层: 每层的地址、该取哪一天、色标。纯函数, 由 test/gibs.test.js 覆盖
//
// 卫星会退役、会停播 (Suomi NPP 和 Terra 的近实时影像都断过), 降水数据还要晚两天,
// 所以不能写死“昨天”: 先问 GIBS 这一层最新到哪天, 再取一张完整的。

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const HOUR_MS = 3600000;

export const EARTH_LAYERS = [
  {
    id: 'blueMarble', name: '蓝色弹珠', note: '去云合成影像', source: 'NASA Blue Marble',
    layer: 'BlueMarble_NextGeneration', level: 8, format: 'jpg', day: '2004-08-01', dayText: '2004 年 8 月',
  },
  {
    id: 'viirs', name: '卫星实拍', note: '带着真实的云', source: 'NOAA-20 / VIIRS',
    layer: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor', level: 9, format: 'jpg',
  },
  {
    id: 'blackMarble', name: '夜间灯光', note: '全球城市灯火', source: 'NASA Black Marble',
    layer: 'VIIRS_Black_Marble', level: 8, format: 'png', day: '2016-01-01', dayText: '2016 年合成',
  },
  {
    id: 'tempDay', name: '白天地表温度', note: '空白处被云挡住', source: 'NOAA-20 / VIIRS', overlay: true,
    layer: 'VIIRS_NOAA20_Land_Surface_Temp_Day', level: 7, format: 'png',
    legend: {
      unit: '°C', ticks: ['≤ −73', '0', '≥ 77'], tickAt: [0, 0.49, 1],
      colors: ['201,0,255', '93,0,255', '0,31,255', '0,173,255', '47,255,145', '149,255,0', '255,255,0', '255,172,0', '255,85,0', '255,1,0'],
    },
  },
  {
    id: 'seaTemp', name: '海面温度', note: '多颗卫星融合', source: 'NASA JPL MUR', overlay: true,
    layer: 'GHRSST_L4_MUR_Sea_Surface_Temperature', level: 7, format: 'png',
    legend: {
      unit: '°C', ticks: ['≤ 0', '16', '≥ 32'], tickAt: [0, 0.5, 1],
      colors: ['43,0,26', '115,5,110', '48,11,81', '31,55,130', '40,123,203', '35,164,133', '208,239,0', '255,148,0', '218,51,0', '107,2,0'],
    },
  },
  {
    id: 'precipitation', name: '降水强度', note: '约晚两天', source: 'NASA GPM / IMERG', overlay: true,
    layer: 'IMERG_Precipitation_Rate', level: 6, format: 'png',
    legend: {
      unit: '毫米/时', ticks: ['0.1', '2.3', '≥ 53'], tickAt: [0, 0.5, 1],
      colors: ['0,118,78', '0,151,31', '45,184,0', '153,217,0', '250,210,0', '255,115,28', '255,26,26', '206,0,0', '131,0,0', '51,0,0'],
    },
  },
  {
    id: 'aod', name: '大气气溶胶', note: '雾霾、沙尘、烟', source: 'NOAA-20 / VIIRS', overlay: true,
    layer: 'VIIRS_NOAA20_AOD_Deep_Blue_Land_Ocean', level: 6, format: 'png',
    legend: {
      unit: '光学厚度', ticks: ['0 干净', '0.33', '≥ 0.67 浑浊'], tickAt: [0, 0.45, 1],
      colors: ['255,253,205', '255,235,132', '255,212,89', '255,175,54', '255,135,35', '255,91,25', '246,42,16', '219,12,11', '178,0,14', '125,0,14'],
    },
  },
  { id: 'none', name: '纯色地球', note: '只看边界和城市', source: null, layer: null },
];

export const layerById = (id) => EARTH_LAYERS.find((layer) => layer.id === id) || null;

const matrixSet = (def) => `GoogleMapsCompatible_Level${def.level}`;

/** 瓦片地址模板, 供 Cesium.UrlTemplateImageryProvider 使用 */
export const tileUrl = (def, day) => `${GIBS}/${def.layer}/default/${day}/${matrixSet(def)}/{z}/{y}/{x}.${def.format}`;

/** 查询某层有哪些日期可用 (WMTS DescribeDomains) */
export const domainsUrl = (def) => `${GIBS}/1.0.0/${def.layer}/default/${matrixSet(def)}/all/all.xml`;

/** DescribeDomains 的 XML → 最新一天 “YYYY-MM-DD”, 认不出就返回 null */
export function latestDay(xml) {
  const domain = /<Domain>([^<]+)<\/Domain>/.exec(xml);
  const days = domain && domain[1].match(/\d{4}-\d{2}-\d{2}/g);
  return days ? days.reduce((a, b) => (a > b ? a : b)) : null;
}

/**
 * 该取哪一天: 当天的影像还在陆续下传, 会缺一大块,
 * 所以等一天结束 6 小时后才用它; 卫星停播时退回它的最后一天。
 */
export function imageDay(latest, now = new Date()) {
  const complete = new Date(now.getTime() - 30 * HOUR_MS).toISOString().slice(0, 10);
  return latest && latest < complete ? latest : complete;
}

/** 新一天刚发布时, NASA 的几台服务器会有先后: 清单上有了, 瓦片却还是 404。这时退回前一天 */
export const dayBefore = (day) => new Date(Date.parse(day) - 24 * HOUR_MS).toISOString().slice(0, 10);

/** 问清楚日期再返回; 查询失败, 或者等了 patience 毫秒还没回话, 就按“刚结束的那天”猜 */
export async function resolveDay(def, { fetchImpl = fetch, now = new Date(), patience = 8000 } = {}) {
  if (def.day) return def.day;
  try {
    const response = await fetchImpl(domainsUrl(def), { signal: AbortSignal.timeout?.(patience) });
    return imageDay(response.ok ? latestDay(await response.text()) : null, now);
  } catch {
    return imageDay(null, now);
  }
}

/** “2026-12-21” → “2026 年 12 月 21 日” */
export function dayText(def, day) {
  if (def.dayText) return def.dayText;
  const [year, month, date] = day.split('-').map(Number);
  return `${year} 年 ${month} 月 ${date} 日`;
}

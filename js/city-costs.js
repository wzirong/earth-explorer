// 生活成本: citycost.cn 的两份公开接口 → 按城市查。纯函数, 由 test/city-costs.test.js 覆盖
import { normalize } from './search.js';

export const COST_URLS = {
  china: ['https://citycost.cn/api/cities.json', 'data/cities_cost.json'], // 第二个是随应用打包的离线副本
  world: ['https://citycost.cn/api/global.json'],
};

// 接口里有几个国家名混着意大利语、英语或简称
const COUNTRY = {
  Ungheria: '匈牙利', Lituania: '立陶宛', 'Costa Rica': '哥斯达黎加', Paraguay: '巴拉圭',
  Singapore: '新加坡', Uruguay: '乌拉圭', 香港: '中国香港', 台湾: '中国台湾',
};

const yuan = (value) => `¥${Math.round(value).toLocaleString('zh-CN')}`;
const perSquareMetre = (value) => `${yuan(value)}/㎡`;

// [显示名称, 取值的字段 (接口的长名、离线副本的短名), 写法]
const CHINA_FIELDS = [
  ['税后月薪', ['平均税后月薪'], yuan],
  ['一居室月租（市中心）', ['市中心一居室月租'], yuan],
  ['二手房均价', ['二手房均价(元/㎡,房天下)', '二手房均价'], perSquareMetre],
  ['新房均价', ['新房均价(元/㎡,房天下)', '新房均价'], perSquareMetre],
  ['新房价格同比（上年 = 100）', ['新建住宅同比指数(统计局)'], String],
  ['普通餐厅一餐', ['普通餐厅一餐'], yuan],
  ['麦当劳套餐', ['麦当劳套餐'], yuan],
  ['卡布奇诺', ['卡布奇诺'], yuan],
  ['国产啤酒 0.5 升', ['国产啤酒(0.5L)'], yuan],
  ['公交月票', ['公交月票'], yuan],
];
const WORLD_FIELDS = [
  ['一居室月租', ['rent_1br_cny'], yuan],
  ['普通餐厅一餐', ['meal_cny'], yuan],
  ['一杯咖啡', ['coffee_cny'], yuan],
  ['公交月票', ['transport_cny'], (value) => (value === 0 ? '免费' : yuan(value))],
  ['治安评分（满分 100）', ['safety'], String],
  ['平均网速', ['internet_mbps'], (value) => `${value} Mbps`],
];

function facts(record, fields) {
  return fields.flatMap(([label, keys, write]) => {
    const value = keys.map((key) => record[key]).find(Number.isFinite);
    return value === undefined ? [] : [[label, write(value)]];
  });
}

const key = (name, country) => `${normalize(name)}|${country}`;
const isRecord = (value) => Boolean(value) && typeof value === 'object'; // 数据来自外部接口, 不保证每条都完好
const dated = (source, updated) => (updated ? `${source}，${updated} 更新` : source);

/** 两份接口的原始 JSON (任何一份都可以是 null) → Map */
export function indexCosts(china, world) {
  const index = new Map();
  for (const record of Array.isArray(world?.cities) ? world.cities.filter(isRecord) : []) {
    const country = COUNTRY[record.country_zh] || record.country_zh;
    const entry = { facts: facts(record, WORLD_FIELDS), source: dated('citycost.cn / ReloMap (CC BY-NC 4.0)', world.updated) };
    for (const name of [record.city_en, record.city_zh]) if (name) index.set(key(name, country), entry);
  }
  // 国内十城在两份里都有, 中国这份更细 (有月薪和房价), 后写入以它为准
  for (const [name, record] of Object.entries(china?.cities || {})) {
    if (isRecord(record)) index.set(key(name, '中国'), { facts: facts(record, CHINA_FIELDS), source: dated('citycost.cn', china.updated) });
  }
  return index;
}

/** 同名城市很多 (美国和哥斯达黎加都有圣何塞), 所以一定连国家一起比 */
export const costFor = (index, city) => index.get(key(city.zh, city.country)) || index.get(key(city.en, city.country)) || null;

async function firstJson(urls, fetchImpl, patience) {
  for (const url of urls) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout?.(patience) });
      if (response.ok) return await response.json();
    } catch { /* 换下一个地址 */ }
  }
  return null;
}

/** patience: 每个地址最多等多少毫秒。有的服务器收了请求却一直不回话 */
export async function loadCosts(fetchImpl = fetch, patience = 8000) {
  const [china, world] = await Promise.all([COST_URLS.china, COST_URLS.world].map((urls) => firstJson(urls, fetchImpl, patience)));
  return indexCosts(china, world);
}

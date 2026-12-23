import test from 'node:test';
import assert from 'node:assert/strict';
import { costFor, indexCosts, loadCosts } from '../js/city-costs.js';

const china = { updated: '2026-08', cities: { 北京: { 平均税后月薪: 10656.68, '二手房均价(元/㎡,房天下)': 54431, 普通餐厅一餐: 30, '新建住宅同比指数(统计局)': 97.4 } } };
const world = {
  updated: '2026-08',
  cities: [
    { city_en: 'San José', city_zh: '圣何塞', country_zh: 'Costa Rica', rent_1br_cny: 5000, meal_cny: 60, coffee_cny: 20.4, transport_cny: 0, safety: 40, internet_mbps: 90 },
    { city_en: 'Beijing', city_zh: '北京', country_zh: '中国', rent_1br_cny: 7120 },
    { city_en: 'Hong Kong', city_zh: '香港', country_zh: '香港', rent_1br_cny: 15000 },
  ],
};
const index = indexCosts(china, world);

test('只显示接口真正给出的数字, 不推算', () => {
  assert.deepEqual(costFor(index, { zh: '北京', en: 'Beijing', country: '中国' }).facts, [
    ['税后月薪', '¥10,657'], ['二手房均价', '¥54,431/㎡'], ['新房价格同比（上年 = 100）', '97.4'], ['普通餐厅一餐', '¥30'],
  ]);
  const labels = costFor(index, { zh: '圣何塞', en: 'San José', country: '哥斯达黎加' }).facts.map(([label]) => label);
  assert.ok(!labels.some((label) => label.includes('月薪')), '世界城市没有月薪数据, 不能编一个');
});

test('同名城市不会串: 美国的圣何塞没有数据就是没有', () => {
  assert.equal(costFor(index, { zh: '圣何塞', en: 'San Jose', country: '美国' }), null);
  assert.ok(costFor(index, { zh: '香港', en: 'Hong Kong', country: '中国香港' }));
});

test('线上接口不通时用离线副本, 都没有也不报错', async () => {
  const offline = await loadCosts(async (url) => {
    if (url.startsWith('http')) throw new Error('offline');
    return { ok: true, json: async () => ({ updated: '2026-08', cities: { 上海: { 新房均价: 76386 } } }) };
  });
  assert.deepEqual(costFor(offline, { zh: '上海', en: 'Shanghai', country: '中国' }).facts, [['新房均价', '¥76,386/㎡']]);
  assert.equal((await loadCosts(async () => { throw new Error('offline'); })).size, 0);
});

test('接口里混进坏记录, 只丢掉那一条', () => {
  const messy = indexCosts({ cities: { 北京: null, 广州: '维护中', 上海: { 卡布奇诺: 30 } } }, { cities: [null, 7, { city_en: 'Lahore', city_zh: '', country_zh: '巴基斯坦', meal_cny: 12 }] });
  assert.equal(costFor(messy, { zh: '北京', en: 'Beijing', country: '中国' }), null);
  assert.deepEqual(costFor(messy, { zh: '上海', en: 'Shanghai', country: '中国' }), { facts: [['卡布奇诺', '¥30']], source: 'citycost.cn' }, '没写更新时间就不提');
  assert.ok(costFor(messy, { zh: '拉合尔', en: 'Lahore', country: '巴基斯坦' }));
  assert.equal(costFor(messy, { zh: '萨希瓦尔', en: '', country: '巴基斯坦' }), null, '没有外文名的城市不能对上另一座没有中文名的');
});

test('服务器收了请求却不回话, 过一会儿就换离线副本', { timeout: 2000 }, async (t) => {
  const alive = setInterval(() => {}, 20); // AbortSignal.timeout 自己不会让 Node 等着
  t.after(() => clearInterval(alive));
  const silent = (url, { signal } = {}) => (url.startsWith('http')
    ? new Promise((_, reject) => { signal?.addEventListener('abort', () => reject(signal.reason)); })
    : Promise.resolve({ ok: true, json: async () => ({ cities: { 上海: { 新房均价: 76386 } } }) }));
  const costs = await loadCosts(silent, 60);
  assert.ok(costFor(costs, { zh: '上海', en: 'Shanghai', country: '中国' }));
});

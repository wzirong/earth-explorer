import test from 'node:test';
import assert from 'node:assert/strict';
import { EARTH_LAYERS, dayBefore, dayText, domainsUrl, imageDay, latestDay, layerById, resolveDay, tileUrl } from '../js/gibs.js';

const domains = (value) => `<Domains><DimensionDomain><ows:Identifier>time</ows:Identifier><Domain>${value}</Domain><Size>2</Size></DimensionDomain></Domains>`;
const now = new Date('2026-12-22T09:00:00Z');

test('从 GIBS 的日期清单里读出最新一天', () => {
  assert.equal(latestDay(domains('2018-01-05/2018-02-22/P1D,2018-02-24/2026-12-22/P1D')), '2026-12-22');
  assert.equal(latestDay('<html>503</html>'), null);
});

test('当天影像不完整, 取昨天; 卫星停播时退回它的最后一天', () => {
  assert.equal(imageDay('2026-12-22', now), '2026-12-21');
  assert.equal(imageDay('2026-12-20', now), '2026-12-20');
  assert.equal(imageDay('2026-11-02', now), '2026-11-02');
  assert.equal(imageDay('2026-12-22', new Date('2026-12-22T02:00:00Z')), '2026-12-20', '昨天刚结束两小时, 影像还没传完');
  assert.equal(imageDay(null, now), '2026-12-21');
});

test('固定日期的图层不联网; 查询失败时仍给出可用日期', async () => {
  const offline = () => Promise.reject(new Error('offline'));
  assert.equal(await resolveDay(layerById('blueMarble'), { fetchImpl: offline, now }), '2004-08-01');
  assert.equal(await resolveDay(layerById('viirs'), { fetchImpl: offline, now }), '2026-12-21');
  const stopped = async () => ({ ok: true, text: async () => domains('2026-07-16/2026-11-02/P1D') });
  assert.equal(await resolveDay(layerById('viirs'), { fetchImpl: stopped, now }), '2026-11-02');
});

test('GIBS 收了请求却不回话, 过一会儿就按日历猜', { timeout: 2000 }, async (t) => {
  const alive = setInterval(() => {}, 20); // AbortSignal.timeout 自己不会让 Node 等着
  t.after(() => clearInterval(alive));
  const silent = (_url, { signal } = {}) => new Promise((_, reject) => { signal?.addEventListener('abort', () => reject(signal.reason)); });
  assert.equal(await resolveDay(layerById('viirs'), { fetchImpl: silent, now, patience: 60 }), '2026-12-21');
});

test('地址里的格式和层级与 GIBS 目录一致', () => {
  assert.match(tileUrl(layerById('blackMarble'), '2016-01-01'), /VIIRS_Black_Marble\/default\/2016-01-01\/GoogleMapsCompatible_Level8\/\{z\}\/\{y\}\/\{x\}\.png$/);
  assert.match(domainsUrl(layerById('precipitation')), /IMERG_Precipitation_Rate\/default\/GoogleMapsCompatible_Level6\/all\/all\.xml$/);
  for (const layer of EARTH_LAYERS) if (layer.legend) assert.equal(layer.legend.ticks.length, layer.legend.tickAt.length);
});

test('前一天能跨月跨年', () => {
  assert.equal(dayBefore('2026-12-21'), '2026-12-20');
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
  assert.equal(dayBefore('2028-03-01'), '2028-02-29');
});

test('日期写成中文', () => {
  assert.equal(dayText(layerById('viirs'), '2026-12-01'), '2026 年 12 月 1 日');
  assert.equal(dayText(layerById('blueMarble'), '2004-08-01'), '2004 年 8 月');
});

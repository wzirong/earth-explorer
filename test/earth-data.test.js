import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const cities = read('data/cities.json').rows.map(([zh, en, pinyin, country, continent, lat, lon, pop]) => ({ zh, en, pinyin, country, continent, lat, lon, pop }));
const find = (zh, country) => cities.find((city) => city.zh === zh && city.country === country);

test('曾经标错地方的城市现在在正确的位置', () => {
  // 原来: 拉萨在意大利, 东莞在山西, 苏州在安徽, 榆林在广西, 丹佛在北卡罗来纳, 克里特岛在伊利诺伊
  const expected = [
    ['拉萨', '中国', 29.65, 91.1], ['东莞', '中国', 23.02, 113.75], ['苏州', '中国', 31.3, 120.6], ['榆林', '中国', 38.29, 109.74],
    ['丹佛', '美国', 39.74, -104.98], ['克里特岛', '希腊', 35.33, 25.14], ['圣何塞', '哥斯达黎加', 9.93, -84.08],
  ];
  for (const [zh, country, lat, lon] of expected) {
    const city = find(zh, country);
    assert.ok(city, `找不到 ${zh}`);
    assert.ok(Math.abs(city.lat - lat) < 0.3 && Math.abs(city.lon - lon) < 0.3, `${zh} 在 ${city.lat}, ${city.lon}`);
  }
});

test('每座中国城市都在自己的省里', () => {
  const provinces = new Map(read('data/china_provinces.json').features.map(({ properties, geometry }) => [
    String(properties.adcode).slice(0, 2),
    (geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates]).map((polygon) => polygon[0]),
  ]));
  const inside = (lon, lat, ring) => ring.reduce((odd, [x1, y1], i) => {
    const [x0, y0] = ring[(i || ring.length) - 1];
    return (y1 > lat) !== (y0 > lat) && lon < ((x0 - x1) * (lat - y1)) / (y0 - y1) + x1 ? !odd : odd;
  }, false);
  // 离省界 0.7 度以内也算: 省界是简化过的; 大兴安岭的驻地加格达奇本来就在省界外
  const near = (lon, lat, ring) => ring.some(([x, y]) => Math.hypot(x - lon, y - lat) < 0.7);

  const coded = Object.entries(read('cities_geo.json').cities).filter(([, city]) => city.gb_code);
  assert.ok(coded.length > 300);
  for (const [name, { gb_code: code, lat, lon }] of coded) {
    const rings = provinces.get(code.slice(0, 2));
    assert.ok(rings.some((ring) => inside(lon, lat, ring) || near(lon, lat, ring)), `${name} (${lat}, ${lon}) 不在自己的省里`);
  }
});

test('中国城市都用通行的中文名, 数据里的错条目没有混进来', () => {
  for (const { zh, country } of cities) {
    if (!country.startsWith('中国') || zh === '景德镇') continue;
    assert.match(zh, /^[\u4e00-\u9fff]{2,}$/);
    assert.doesNotMatch(zh, /.{2}(街道|[区县镇])$/, zh);
  }
  assert.ok(cities.filter(({ zh }) => !/[\u4e00-\u9fff]/.test(zh)).length <= 15, '外国城市里只有十几个小城没有通行译名');
  for (const [zh, country, lat, lon] of [['常熟', '中国', 31.65, 120.74], ['南安', '中国', 24.99, 118.39], ['孟菲斯', '美国', 35.15, -90.05], ['科钦', '印度', 9.97, 76.27], ['埼玉', '日本', 35.9, 139.65]]) {
    const city = find(zh, country);
    assert.ok(city && Math.abs(city.lat - lat) < 0.2 && Math.abs(city.lon - lon) < 0.2, zh);
  }
  assert.ok(Math.abs(find('长治', '中国').lon - 113.12) < 0.1);
  for (const name of ['Changzhi', 'New South Memphis', 'Budta', 'Malingao', '碱水', '浦阳', '西美村']) assert.ok(!cities.some(({ zh, en }) => zh === name || en === name), name);
});

test('城市没有重复, 字段齐全', () => {
  const seen = new Set();
  for (const city of cities) {
    const key = `${city.zh}|${city.country}|${Math.round(city.lat)}`;
    assert.ok(!seen.has(key), `重复: ${key}`);
    seen.add(key);
    assert.ok(city.zh && city.country && city.continent, JSON.stringify(city));
    assert.ok(Math.abs(city.lat) <= 90 && Math.abs(city.lon) <= 180);
  }
  assert.ok(cities.length > 1400);
});

test('边界线都是有效的经纬度折线', () => {
  const { land, coast, china } = read('data/borders.json');
  for (const line of [...land, ...coast, ...china]) {
    assert.ok(line.length >= 4 && line.length % 2 === 0);
    assert.ok(line.every((value, i) => Number.isFinite(value) && Math.abs(value) <= (i % 2 ? 90 : 180)));
  }
});

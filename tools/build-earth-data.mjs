// 生成地球视图用的 data/cities.json 和 data/borders.json
//
//   npm i --no-save world-atlas@2 topojson-client@3 topojson-server@3 topojson-simplify@3 opencc-js@1
//   node tools/build-earth-data.mjs
//
// 来源:
//   cities_geo.json              548 座城市的坐标 (本仓库)
//   data/cities_top1500.json     全球人口最多的 1500 座城市 (GeoNames, CC BY 4.0)
//   data/cities_geo.json         补人口数 (GeoNames, CC BY 4.0)
//   Wikidata (CC0)               外国城市的中文名, 按 GeoNames 编号对应
//   citycost.cn /api/global.json 208 座城市的中文名和国家
//   world-atlas@2                国界和海岸线 (Natural Earth 1:5000 万, 公有领域)
//   data/china_provinces.json    中国国界和省界; 与中国接壤的国界一律以它为准, 不再从 Natural Earth 重复画
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const readJson = (path) => JSON.parse(readFileSync(root + path, 'utf8'));
const require = createRequire(process.env.TOPOJSON_FROM || import.meta.url);
const topojson = { ...require('topojson-client'), ...require('topojson-server'), ...require('topojson-simplify') };
const toSimplified = require('opencc-js').Converter({ from: 't', to: 'cn' });

// ── 城市 ──────────────────────────────────────────────────
const CONTINENT_OF = {
  欧洲: '葡萄牙 西班牙 法国 德国 英国 意大利 荷兰 瑞士 奥地利 比利时 希腊 瑞典 挪威 丹麦 芬兰 爱尔兰 捷克 波兰 匈牙利 罗马尼亚 克罗地亚 爱沙尼亚 立陶宛 拉脱维亚 斯洛伐克 斯洛文尼亚 保加利亚 塞尔维亚 波黑 黑山 北马其顿 阿尔巴尼亚 格鲁吉亚 亚美尼亚 摩尔多瓦 白俄罗斯 乌克兰 冰岛 卢森堡 马耳他 塞浦路斯',
  南美洲: '巴西 阿根廷 哥伦比亚 秘鲁 智利 巴拉圭 乌拉圭 厄瓜多尔 玻利维亚 委内瑞拉 圭亚那 苏里南 法属圭亚那',
  亚洲: '土耳其 阿塞拜疆 新加坡 卡塔尔 巴林',
  非洲: '毛里求斯 纳米比亚 塞舌尔',
  北美洲: '巴拿马 哥斯达黎加',
  大洋洲: '斐济',
};
const continentByCountry = new Map(
  Object.entries(CONTINENT_OF).flatMap(([continent, names]) => names.split(' ').map((name) => [name, continent])),
);
const continentByZone = { Asia: '亚洲', Europe: '欧洲', Africa: '非洲', America: '北美洲', Australia: '大洋洲', Pacific: '大洋洲', Indian: '非洲', Atlantic: '欧洲' };

const regionNames = new Intl.DisplayNames(['zh-CN'], { type: 'region' });
const COUNTRY_SHORT = {
  // cities_geo.json 里有几个国家写成了意大利语或英语
  'Costa Rica': '哥斯达黎加', Lituania: '立陶宛', Paraguay: '巴拉圭', Singapore: '新加坡', Ungheria: '匈牙利', Uruguay: '乌拉圭',
  阿拉伯联合酋长国: '阿联酋', 印度尼西亚: '印尼', 波斯尼亚和黑塞哥维那: '波黑', 刚果民主共和国: '刚果（金）',
  中国香港特别行政区: '中国香港', 香港: '中国香港', 中国澳门特别行政区: '中国澳门', 台湾: '中国台湾', 多米尼加共和国: '多米尼加',
};
const shortCountry = (name) => COUNTRY_SHORT[name] || name;
const SPECIAL_REGION = { 香港: '中国香港', 澳门: '中国澳门', 台北: '中国台湾' };

const kilometres = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const fold = (text) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z\u4e00-\u9fff]/g, '');

async function wikidataNames(ids) {
  const names = new Map();
  for (let i = 0; i < ids.length; i += 300) {
    const query = `SELECT ?gid ?label WHERE { VALUES ?gid { ${ids.slice(i, i + 300).map((id) => `"${id}"`).join(' ')} }
      ?item wdt:P1566 ?gid; rdfs:label ?label. FILTER(STRSTARTS(LANG(?label), "zh")) }`;
    const response = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': 'city-name-builder/1.0' },
      body: new URLSearchParams({ query }).toString(),
    });
    for (const { gid, label } of JSON.parse(await response.text()).results.bindings) {
      if (!names.has(gid.value)) names.set(gid.value, []);
      names.get(gid.value).push([label['xml:lang'], label.value]);
    }
  }
  const order = ['zh-cn', 'zh-hans', 'zh', 'zh-sg', 'zh-my', 'zh-hant', 'zh-tw', 'zh-hk'];
  // 同一种写法有好几个时取最长的 (瓦塞维拉尔, 不是 维拉尔), 不看 Wikidata 返回的先后, 每次生成的结果才一样
  const byWriting = (a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99 || b[1].length - a[1].length || (a[1] < b[1] ? -1 : 1);
  for (const [gid, labels] of names) names.set(gid, labels.sort(byWriting).map(([, text]) => text));
  return names;
}

// GB2312 只收简体字: 优先用大陆写法 (圣地亚哥), 找不到才把港台写法 (聖地牙哥) 转成简体
const SIMPLIFIED = new Set();
for (let hi = 0xb0; hi <= 0xf7; hi++) {
  for (let lo = 0xa1; lo <= 0xfe; lo++) SIMPLIFIED.add(new TextDecoder('gbk').decode(new Uint8Array([hi, lo])));
}
const isHan = (text) => /^[\u4e00-\u9fff·]+$/.test(text);
const isSimplified = (text) => [...text].every((char) => char === '·' || SIMPLIFIED.has(char));
const NAME_FIX = { 胡志明市: '胡志明市', 桃园区: '桃园', 品川区: '品川', 华盛顿哥伦比亚特区: '华盛顿', '德拉·伊斯·梅尔汗': '德拉伊斯梅尔汗' };
// Wikidata 没有按 GeoNames 编号对上, 或者对上的是驻地街道的名字 (西美村其实是南安市); 按坐标和人口逐个核对过
const NAME_BY_ID = {
  1789289: '南安', 1806508: '嘉定', 1786760: '宜兴', 1802875: '浏阳', 1784253: '泗阳', 1796989: '开平', 1909733: '巴南', 1529195: '石河子',
  7283386: '常熟', 1787646: '武清', 1817990: '安丘', 1789693: '临沭', 12492662: '绵竹', 1808747: '和村', 1788268: '石首',
  99071: '摩苏尔', 217831: '布卡武', 1622786: '望加锡', 1624647: '打横', 1626801: '诗都文罗', 1650213: '马辰',
  12501153: '科钦', 1276014: '米拉-巴扬达', 8440756: '莫迪纳加尔', 3536729: '圣地亚哥', 3674453: '蒙特里亚', 3688452: '布埃纳文图拉',
  747323: '埃森尤尔特', 1200109: '加济布尔', 1462674: '哈塔扎里', 1185270: '班多尔班', 3394023: '纳塔尔', 3447779: '塞拉',
  3664980: '博阿维斯塔', 6940394: '埼玉', 1869012: '顺川', 1821940: '茶胶', 3904906: '圣克鲁斯', 1039854: '马托拉',
  1699076: '蒙廷卢帕', 1730737: '安赫莱斯', 1562414: '头顿', 3836873: '图库曼', 1842943: '金海', 1833788: '议政府',
};
// GeoNames 里的错条目: 长治、建水标到了 160 公里以外; 孟菲斯和维沙卡帕特南的两个街区写成了全城的人口;
// 浙江的浦阳写成了河南濮阳的人口; 菲律宾两个村子写成一百多万人
const WRONG = new Set([1815463, 9931406, 4645421, 1258393, 1798425, 1723510, 1978681]);
// 大阪市 → 大阪
const tidy = (name) => NAME_FIX[name] || (name.length >= 3 ? name.replace(/(广域市|特别市|市)$/, '') : name);

function chineseName(labels, alternates) {
  const fromWikidata = labels.filter(isHan);
  const fromGeoNames = alternates.filter(isHan).sort((a, b) => a.length - b.length).filter((name) => name.length >= 2);
  const candidates = [...fromWikidata, ...fromGeoNames];
  const pick = candidates.find(isSimplified) || candidates[0];
  return pick ? tidy(toSimplified(pick)) : null;
}

async function buildCities() {
  const located = Object.entries(readJson('cities_geo.json').cities);
  const top = readJson('data/cities_top1500.json').cities;
  const gazetteer = readJson('data/cities_geo.json').cities;
  const world = JSON.parse(await (await fetch('https://citycost.cn/api/global.json')).text()).cities;
  const chineseNames = new Map(world.map((city) => [city.city_en, city]));

  const populationNear = (city) => {
    let best = 0;
    for (const place of gazetteer) {
      if (Math.abs(place.lat - city.lat) > 0.25 || Math.abs(place.lon - city.lon) > 0.4) continue;
      const sameName = fold(place.name) === fold(city.en) || (place.alt_names || []).some((alt) => alt === city.zh || alt === `${city.zh}市`);
      if (place.pop > best && (sameName || kilometres(place, city) < 6)) best = place.pop;
    }
    return best;
  };

  // 北京、上海、香港等在表里各有中英文两条, 只留中文那条
  const inChinese = located.filter(([key]) => isHan(key)).map(([, geo]) => geo);
  const unique = located.filter(([key, geo]) => isHan(key) || !inChinese.some((other) => kilometres(other, geo) < 25));

  const cities = unique.map(([key, geo]) => {
    const isChina = geo.country_zh === '中国' || geo.is_special;
    const known = chineseNames.get(key);
    const country = isChina ? SPECIAL_REGION[key] || '中国' : shortCountry(geo.country_zh);
    const city = { zh: isChina ? key : known?.city_zh || key, en: geo.en_name || key, pinyin: geo.pinyin || '', country, lat: geo.lat, lon: geo.lon };
    return { ...city, pop: populationNear(city), listed: true };
  });

  const alternates = new Map(gazetteer.map((place) => [place.id, place.alt_names || []]));
  const missing = top.filter((place) => !WRONG.has(place.id) && !cities.some((city) => kilometres(place, city) < 20)).sort((a, b) => b.pop - a.pop);
  const labels = await wikidataNames(missing.map((place) => place.id));
  for (const place of missing) {
    let zh = NAME_BY_ID[place.id] || chineseName(labels.get(String(place.id)) || [], alternates.get(place.id) || []) || place.name;
    const country = place.country === 'CN' ? '中国' : shortCountry(regionNames.of(place.country));
    if (country === '中国' && zh.length >= 3) zh = zh.replace(/[区县镇]$/, ''); // 万州区 → 万州
    // 中国的地级市不重名; 别的国家同名城市可能真是两座
    const twin = cities.find((city) => city.zh === zh && city.country === country && (country === '中国' || kilometres(place, city) < 120));
    if (twin) { twin.pop ||= place.pop; continue; }
    if (cities.some((city) => !city.listed && kilometres(place, city) < 12)) continue;
    cities.push({ zh, en: place.name, pinyin: '', country, lat: place.lat, lon: place.lon, pop: place.pop, zone: place.tz });
  }

  const zoneOf = new Map(top.map((place) => [shortCountry(regionNames.of(place.country)), place.tz]));
  const unknown = new Set();
  for (const city of cities) {
    const zone = (city.zone || zoneOf.get(city.country) || '').split('/')[0];
    city.continent = continentByCountry.get(city.country) || continentByZone[zone]
      || (city.country.startsWith('中国') ? '亚洲' : null);
    if (!city.continent) unknown.add(city.country);
  }
  if (unknown.size) throw new Error(`不知道属于哪个洲: ${[...unknown].join('、')}`);

  cities.sort((a, b) => b.pop - a.pop);
  const round = (value) => Math.round(value * 1e4) / 1e4;
  const rows = cities.map((c) => [c.zh, c.en === c.zh ? '' : c.en, c.pinyin === c.en ? '' : c.pinyin, c.country, c.continent, round(c.lat), round(c.lon), c.pop]);
  writeFileSync(`${root}data/cities.json`, `{"source":"GeoNames (CC BY 4.0), Wikidata (CC0), citycost.cn",\n"columns":["zh","en","pinyin","country","continent","lat","lon","pop"],\n"rows":[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]}\n`);
  return cities;
}

// ── 边界 ──────────────────────────────────────────────────
const CHINA = new Set(['156', '158', '344', '446']);
const flatten = (mesh, digits) => mesh.coordinates
  .map((line) => line.map((point) => point.map((value) => Number(value.toFixed(digits)))))
  .map((line) => line.filter((point, i) => i === 0 || point.join() !== line[i - 1].join()))
  .filter((line) => line.length > 1)
  .map((line) => line.flat());

function buildBorders() {
  const atlas = require('world-atlas/countries-50m.json');
  const outsideChina = (a, b) => !CHINA.has(a.id) && !CHINA.has(b.id);
  const provinces = topojson.topology({ all: readJson('data/china_provinces.json') }, 1e6);
  // 海岸线只在看不见陆地轮廓的图层上用, 简化到约 10 公里
  const coarse = topojson.simplify(topojson.presimplify(atlas), 1.2e-2);
  const lines = {
    source: 'Natural Earth (公有领域); 中国部分来自 data/china_provinces.json',
    land: flatten(topojson.mesh(atlas, atlas.objects.countries, (a, b) => a !== b && outsideChina(a, b)), 3),
    coast: flatten(topojson.mesh(coarse, coarse.objects.countries, (a, b) => a === b && outsideChina(a, b)), 2).filter((line) => line.length > 6),
    china: flatten(topojson.mesh(provinces, provinces.objects.all), 3),
  };
  writeFileSync(`${root}data/borders.json`, `${JSON.stringify(lines)}\n`);
  return lines;
}

const lines = buildBorders();
console.log('边界:', Object.entries(lines).filter(([key]) => key !== 'source').map(([key, value]) => `${key} ${value.length} 条`).join(', '));
const cities = await buildCities();
console.log(`城市: ${cities.length} 座, 其中没有中文名的 ${cities.filter((c) => !/[\u4e00-\u9fff]/.test(c.zh)).length} 座`);

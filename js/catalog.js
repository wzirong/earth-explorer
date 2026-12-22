// 地球以外能搜到、能点开、能飞过去的天体。各视图、搜索框、底部导航共用这一份。
// 由 test/catalog.test.js 检查: 位置与 NED 一致、距离与红移自洽、不同视图不互相矛盾
import { comovingDistance } from './astro.js';

// ── 太阳系 ────────────────────────────────────────────────
// 数字取自 NASA Planetary Fact Sheet; radius 用公里
export const SOLAR = [
  {
    id: 'sun', name: '太阳', en: 'Sun', icon: '☀️', kind: '恒星', radius: 696340, color: '#ffd27a', wiki: '太阳',
    facts: [['直径', '139 万公里（109 个地球）'], ['质量', '33 万个地球'], ['表面温度', '约 5,500 °C'], ['自转', '赤道 25 天，两极更慢'], ['年龄', '约 46 亿年']],
    text: '占了太阳系总质量的 99.86%。你看到的阳光，8 分 20 秒前才离开它的表面。',
  },
  {
    id: 'mercury', name: '水星', en: 'Mercury', icon: '☿', kind: '岩石行星', radius: 2440, color: '#b8aca0', wiki: '水星',
    facts: [['直径', '4,879 公里'], ['质量', '地球的 5.5%'], ['自转', '58.6 天'], ['公转', '88 天'], ['温度', '−180 到 430 °C'], ['卫星', '无']],
    text: '最小、跑得最快的行星。没有大气保温，昼夜温差超过 600 度。',
  },
  {
    id: 'venus', name: '金星', en: 'Venus', icon: '♀', kind: '岩石行星', radius: 6052, color: '#e8cf9a', wiki: '金星',
    facts: [['直径', '12,104 公里'], ['质量', '地球的 82%'], ['自转', '243 天，方向相反'], ['公转', '225 天'], ['平均温度', '464 °C'], ['卫星', '无']],
    text: '最热的行星，比离太阳更近的水星还热：厚厚的二氧化碳把热量全锁住了。它的一天比一年还长。',
  },
  {
    id: 'earth', name: '地球', en: 'Earth', icon: '🌍', kind: '岩石行星', radius: 6371, color: '#6db3f2', wiki: '地球',
    facts: [['直径', '12,742 公里'], ['自转', '23 小时 56 分'], ['公转', '365.26 天'], ['平均温度', '15 °C'], ['卫星', '1 颗：月球']],
    text: '目前已知唯一有生命的地方。',
  },
  {
    id: 'moon', name: '月球', en: 'Moon', icon: '🌙', kind: '地球的卫星', radius: 1737, color: '#c9c7c2', wiki: '月球',
    facts: [['直径', '3,474 公里（地球的 27%）'], ['质量', '地球的 1.2%'], ['自转', '27.3 天，与公转同步'], ['绕地球一圈', '27.3 天'], ['温度', '−170 到 120 °C']],
    text: '唯一有人踏上过的地外天体，已有 12 人。它永远用同一面朝着地球，每年远离我们约 3.8 厘米。',
  },
  {
    id: 'mars', name: '火星', en: 'Mars', icon: '♂', kind: '岩石行星', radius: 3390, color: '#e07a4b', wiki: '火星',
    facts: [['直径', '6,779 公里'], ['质量', '地球的 11%'], ['自转', '24 小时 37 分'], ['公转', '687 天'], ['平均温度', '−65 °C'], ['卫星', '2 颗']],
    text: '土壤里的氧化铁让它发红。这里有太阳系最高的火山：奥林帕斯山高约 22 公里。',
  },
  {
    id: 'jupiter', name: '木星', en: 'Jupiter', icon: '♃', kind: '气态巨行星', radius: 69911, color: '#e0b98a', wiki: '木星',
    facts: [['直径', '14 万公里（11 个地球）'], ['质量', '318 个地球'], ['自转', '9 小时 56 分'], ['公转', '11.9 年'], ['云顶温度', '−110 °C'], ['卫星', '已确认 90 多颗']],
    text: '质量是其他七颗行星总和的 2.5 倍。大红斑是一场至少刮了 190 年的风暴，能装下整个地球。',
  },
  {
    id: 'saturn', name: '土星', en: 'Saturn', icon: '♄', kind: '气态巨行星', radius: 58232, color: '#ecd9a6', wiki: '土星',
    facts: [['直径', '11.6 万公里（9 个地球）'], ['质量', '95 个地球'], ['自转', '10 小时 40 分'], ['公转', '29.4 年'], ['云顶温度', '−140 °C'], ['卫星', '已确认 270 多颗，全太阳系最多']],
    text: '光环主要是水冰，主环直径约 27 万公里，多数地方却只有几十米厚。它的平均密度比水还小。',
  },
  {
    id: 'uranus', name: '天王星', en: 'Uranus', icon: '♅', kind: '冰巨行星', radius: 25362, color: '#a8e0e6', wiki: '天王星',
    facts: [['直径', '5.1 万公里（4 个地球）'], ['质量', '14.5 个地球'], ['自转', '17 小时 14 分，躺着转'], ['公转', '84 年'], ['温度', '−195 °C'], ['卫星', '近 30 颗']],
    text: '自转轴倾斜 98 度，几乎是躺着绕太阳滚。两极轮流迎来 42 年的白昼和 42 年的黑夜。',
  },
  {
    id: 'neptune', name: '海王星', en: 'Neptune', icon: '♆', kind: '冰巨行星', radius: 24622, color: '#5b8df0', wiki: '海王星',
    facts: [['直径', '4.9 万公里（4 个地球）'], ['质量', '17 个地球'], ['自转', '16 小时 6 分'], ['公转', '165 年'], ['温度', '−200 °C'], ['卫星', '16 颗']],
    text: '先被算出来、再被看到的行星。风速超过每小时 2,000 公里，是太阳系里最快的。',
  },
  {
    id: 'pluto', name: '冥王星', en: 'Pluto', icon: '♇', kind: '矮行星', radius: 1188, color: '#d9b89c', wiki: '冥王星',
    facts: [['直径', '2,377 公里（比月球小）'], ['质量', '地球的 0.2%'], ['自转', '6.4 天'], ['公转', '248 年'], ['温度', '−225 °C'], ['卫星', '5 颗']],
    text: '2006 年改列为矮行星。轨道又扁又斜，有 20 年比海王星离太阳更近，上一次是 1979 到 1999 年。',
  },
];

// ── 银河系 ────────────────────────────────────────────────
// 银经 l、银纬 b (度), 离太阳的距离 d (千光年)
export const SUN_TO_CENTRE = 26.7; // 千光年, GRAVITY 合作组 2019: 8,178 秒差距
export const GALAXY = [
  {
    id: 'sgr', name: '人马座 A*（银心黑洞）', short: '银心黑洞', en: 'Sagittarius A*', kind: '超大质量黑洞', l: 0, b: 0, d: SUN_TO_CENTRE, aliases: ['黑洞', '银心', 'Sgr A*'], wiki: '人馬座A*',
    facts: [['质量', '约 430 万个太阳'], ['离太阳', '2.67 万光年'], ['首张照片', '2022 年，事件视界望远镜']],
    text: '整个银河系绕着这个方向转。旁边的恒星被它甩得飞快，天文学家盯了近 30 年，才确认那里是黑洞。',
  },
  {
    id: 'sun', name: '太阳', short: '太阳', en: 'Sun', kind: '我们在这里', l: 0, b: 0, d: 0, aliases: [], wiki: '太阳',
    facts: [['所在位置', '猎户支臂'], ['离银心', '2.67 万光年'], ['绕银心一圈', '约 2.3 亿年'], ['速度', '每秒约 230 公里']],
    text: '上一次太阳转到现在这个位置时，恐龙刚刚出现。',
  },
  {
    id: 'orion', name: '猎户座大星云', short: '猎户座星云', en: 'Orion Nebula M42', kind: '恒星形成区', l: 209.01, b: -19.38, d: 1.344, aliases: ['M42'], wiki: '猎户座大星云',
    facts: [['离太阳', '约 1,340 光年'], ['直径', '约 24 光年']],
    text: '离我们最近的大质量恒星产房，冬夜里肉眼就能看到猎户腰带下方的那团光。',
  },
  {
    id: 'crab', name: '蟹状星云', short: '蟹状星云', en: 'Crab Nebula M1', kind: '超新星遗迹', l: 184.56, b: -5.78, d: 6.5, aliases: ['M1'], wiki: '蟹狀星雲',
    facts: [['离太阳', '约 6,500 光年'], ['爆发记录', '1054 年，北宋司天监']],
    text: '宋代天文官记下的那颗“客星”，白天可见 23 天。今天它中心的脉冲星每秒转 30 圈。',
  },
  {
    id: 'eagle', name: '鹰状星云（创生之柱）', short: '创生之柱', en: 'Eagle Nebula M16', kind: '恒星形成区', l: 16.95, b: 0.79, d: 6.5, aliases: ['M16', 'Pillars of Creation'], wiki: '鹰星云',
    facts: [['离太阳', '约 6,500 光年'], ['最长的柱子', '约 4 光年']],
    text: '哈勃和韦布望远镜最有名的照片之一：气体和尘埃柱里正在孕育新的恒星。',
  },
  {
    id: 'carina', name: '船底座星云', short: '船底座星云', en: 'Carina Nebula', kind: '恒星形成区', l: 287.69, b: -0.79, d: 7.6, aliases: ['NGC 3372'], wiki: '船底座星雲',
    facts: [['离太阳', '约 7,600 光年']],
    text: '里面的海山二（船底座 η）是一颗快走到尽头的巨星，1843 年曾经亮到全天第二。',
  },
  {
    id: 'cygnusx1', name: '天鹅座 X-1', short: '天鹅座 X-1', en: 'Cygnus X-1', kind: '恒星级黑洞', l: 71.34, b: 3.07, d: 7.2, aliases: [], wiki: '天鵝座X-1',
    facts: [['离太阳', '约 7,200 光年'], ['质量', '约 21 个太阳']],
    text: '第一个被广泛承认的黑洞。霍金曾打赌它不是黑洞，1990 年认输。',
  },
  {
    id: 'omegacen', name: '半人马座 ω 星团', short: '半人马座 ω', en: 'Omega Centauri', kind: '球状星团', l: 309.1, b: 14.97, d: 17.7, aliases: ['omega centauri', 'NGC 5139'], wiki: '半人马座ω',
    facts: [['离太阳', '约 1.8 万光年'], ['恒星', '约 1,000 万颗']],
    text: '银河系最大的球状星团，可能是一个被银河系吃掉的小星系剩下的核心。',
  },
  {
    id: 'm13', name: '武仙座大球状星团', short: 'M13 星团', en: 'Hercules Globular Cluster M13', kind: '球状星团', l: 59.01, b: 40.91, d: 24.2, aliases: ['M13'], wiki: '梅西耶13',
    facts: [['离太阳', '约 2.4 万光年'], ['恒星', '几十万颗']],
    text: '1974 年，阿雷西博望远镜朝它发出了一封给外星文明的电报，两万多年后才到。',
  },
];

// 旋臂的名字写在哪: 盘面坐标 (千光年), 银心为原点, x 朝银经 270° 方向, z 朝太阳。
// 按 Reid 等 2019 测出的旋臂走向摆放, 与贴图里画的旋臂对得上 (test/milkyway.test.js)
export const GALAXY_ARMS = [
  { id: 'arm-perseus', name: '英仙臂', x: -24.6, z: 7.5 },
  { id: 'arm-scutum', name: '盾牌–半人马臂', x: 4.5, z: 18.2 },
  { id: 'arm-sagittarius', name: '人马臂', x: 14.8, z: 21.4 },
  { id: 'arm-outer', name: '外缘旋臂', x: -28.6, z: 26.2 },
  { id: 'arm-orion', name: '猎户支臂', x: -7.6, z: 25.2 },
];

// ── 本星系群 ──────────────────────────────────────────────
// 位置和距离在 data/local_group_3d.json (McConnachie 2012), 这里按数据里的名字补中文和说明
export const LOCAL_GROUP = {
  '银河系 Milky Way': {
    id: 'milkyway', name: '银河系', short: '银河系', en: 'Milky Way', kind: '棒旋星系 · 我们在这里', wiki: '银河系', aliases: [],
    facts: [['直径', '约 10 万光年'], ['恒星', '1,000 亿到 4,000 亿颗']], text: '本星系群的两位主角之一，身边至少带着六十个小星系。',
  },
  Andromeda: {
    id: 'm31', name: '仙女座星系', short: '仙女座 M31', en: 'Andromeda M31', kind: '旋涡星系', wiki: '仙女座星系', aliases: ['M31'],
    facts: [['直径', '约 15 万光年'], ['恒星', '约 1 万亿颗']],
    text: '不用望远镜能看到的最远的东西之一。它正朝我们飞来；2025 年的一项模拟认为，今后 100 亿年里两个星系相撞的机会约一半。',
  },
  Triangulum: {
    id: 'm33', name: '三角座星系', short: '三角座 M33', en: 'Triangulum M33', kind: '旋涡星系', wiki: '三角座星系', aliases: ['M33'],
    facts: [['直径', '约 6 万光年'], ['恒星', '约 400 亿颗']], text: '本星系群的老三。里面的 NGC 604 是已知最大的恒星形成区之一。',
  },
  LMC: {
    id: 'lmc', name: '大麦哲伦云', short: '大麦哲伦云', en: 'Large Magellanic Cloud', kind: '矮星系', wiki: '大麦哲伦星系', aliases: ['LMC'],
    facts: [['直径', '约 3 万光年']], text: '南半球肉眼可见。1987 年这里爆发了四百年来离我们最近的一颗超新星。',
  },
  SMC: {
    id: 'smc', name: '小麦哲伦云', short: '小麦哲伦云', en: 'Small Magellanic Cloud', kind: '矮星系', wiki: '小麦哲伦星系', aliases: ['SMC'],
    facts: [['直径', '约 1.9 万光年']], text: '勒维特研究这里的变星，发现了用亮度变化测量宇宙距离的办法。',
  },
  M32: { id: 'm32', name: 'M32', short: 'M32', en: 'M32', kind: '致密椭圆星系', wiki: '梅西耶32', aliases: ['NGC 221'], text: '仙女座星系的小伴星系，非常紧凑，可能是被剥掉外层后剩下的核心。' },
  'NGC 205': { id: 'm110', name: 'M110', short: 'M110', en: 'NGC 205', kind: '矮椭圆星系', wiki: 'M110 (橢圓星系)', aliases: ['NGC 205', 'M110'], text: '仙女座星系的另一个伴星系，小望远镜里就能看到。' },
  'NGC 185': { id: 'ngc185', name: 'NGC 185', short: 'NGC 185', en: 'NGC 185', kind: '矮椭球星系', wiki: 'NGC 185', aliases: [], text: '仙女座星系的伴星系，中心还有少量年轻恒星。' },
  'NGC 147': { id: 'ngc147', name: 'NGC 147', short: 'NGC 147', en: 'NGC 147', kind: '矮椭球星系', wiki: 'NGC 147', aliases: [], text: '仙女座星系的伴星系，与 NGC 185 在天上紧挨着。' },
  'IC 10': { id: 'ic10', name: 'IC 10', short: 'IC 10', en: 'IC 10', kind: '不规则星系', wiki: 'IC 10', aliases: [], text: '本星系群里唯一的星暴星系，正在以惊人的速度造恒星。' },
  'IC 1613': { id: 'ic1613', name: 'IC 1613', short: 'IC 1613', en: 'IC 1613', kind: '不规则星系', wiki: 'IC 1613', aliases: [], text: '尘埃极少，看得特别清楚，是校准宇宙距离的好标尺。' },
  'NGC 6822': { id: 'ngc6822', name: '巴纳德星系', short: '巴纳德星系', en: 'NGC 6822', kind: '不规则星系', wiki: '巴納德星系', aliases: ['NGC 6822', "Barnard's Galaxy"], text: '1925 年，哈勃量出它远在银河系之外，成了“银河系不是整个宇宙”的早期证据。' },
  'Sagittarius dSph': { id: 'sagdsph', name: '人马座矮椭球星系', short: '人马座矮星系', en: 'Sagittarius Dwarf', kind: '矮椭球星系', wiki: '人馬座矮橢球星系', aliases: [], text: '正在被银河系撕碎吞并，扯出的星流绕了银河系一整圈。' },
  'Canis Major': { id: 'canismajor', name: '大犬座矮星系', short: '大犬座矮星系', en: 'Canis Major', kind: '疑似矮星系', wiki: '大犬座高密度區', aliases: [], text: '如果真是星系，它就是离我们最近的一个。但也有人认为那只是银河系盘翘起的边缘。' },
};

// 只有名字需要翻译的矮星系
const DWARFS = {
  'Andromeda I': '仙女座 I', 'Andromeda II': '仙女座 II', 'Andromeda III': '仙女座 III', Antlia: '唧筒座矮星系', Aquarius: '宝瓶座矮星系',
  Bootes: '牧夫座 I', 'Bootes II': '牧夫座 II', 'Bootes III': '牧夫座 III', 'Canes Venatici': '猎犬座 I', 'Canes Venatici II': '猎犬座 II', Carina: '船底座矮星系', Cetus: '鲸鱼座矮星系',
  'Coma Berenices': '后发座矮星系', Draco: '天龙座矮星系', Fornax: '天炉座矮星系', Hercules: '武仙座矮星系', 'Leo A': '狮子座 A', 'Leo I': '狮子座 I', 'Leo II': '狮子座 II',
  'Leo IV': '狮子座 IV', 'Leo V': '狮子座 V', 'Leo T': '狮子座 T', 'Pegasus dIrr': '飞马座矮星系', Phoenix: '凤凰座矮星系', 'Pisces II': '双鱼座 II', 'Sagittarius dIrr': '人马座矮不规则星系',
  Sculptor: '玉夫座矮星系', Sextans: '六分仪座矮星系', 'Sextans A': '六分仪座 A', 'Sextans B': '六分仪座 B', Tucana: '杜鹃座矮星系', 'Ursa Major': '大熊座 I', 'Ursa Major II': '大熊座 II',
  'Ursa Minor': '小熊座矮星系', WLM: '沃尔夫–伦德马克–梅洛特星系', LGS3: '双鱼座矮星系（LGS 3）', Segue: '塞格 1', 'Segue II': '塞格 2', 'Willman 1': '威尔曼 1',
};
const SUBGROUP = { mw: '银河系的卫星星系', m31: '仙女座星系的卫星星系', field: '本星系群边上的独立星系' };
const TYPES = {
  dSph: '矮椭球星系', 'dSph?': '疑似矮椭球星系', dIrr: '矮不规则星系', 'dIrr/dSph': '过渡型矮星系', 'dE/dSph': '矮椭圆星系',
  Irr: '不规则星系', '(d)Irr?': '不规则星系', Sc: '旋涡星系', Sb: '旋涡星系', cE: '致密椭圆星系',
};

/** 两位有效数字的中文数量, 后面直接接单位: 340 → “340 ”, 14000000 → “1,400 万” */
const roughly = (value) => {
  const v = Number(value.toPrecision(2));
  const [unit, name] = v >= 1e8 ? [1e8, '亿'] : v >= 1e4 ? [1e4, '万'] : [1, ''];
  return `${(v / unit).toLocaleString('zh-CN')} ${name}`;
};

const FAMILY_COLOURS = { mw: '#7fb2ff', m31: '#ffa066', field: '#c3ccd6' };
const DOTS = { milkyway: 9, m31: 10, m33: 7.5, lmc: 6.5, smc: 6 }; // 远看时画成多大的点, 像素

/** 数据里的一条 → 显示用的条目 */
export function localGroupEntry(galaxy) {
  const { name, norm, d, half, mag, type, subgroup } = galaxy;
  const suns = mag == null ? null : 10 ** (0.4 * (4.83 - mag)); // 太阳的绝对 V 星等是 4.83
  const known = LOCAL_GROUP[name];
  const base = known || {
    id: norm.toLowerCase().replace(/[^a-z0-9]+/g, ''), name: DWARFS[name] || name, en: name, kind: TYPES[type] || '矮星系', aliases: [],
    text: `${SUBGROUP[subgroup]}。${suns && suns < 2e4 ? `整个星系加起来，只有大约 ${roughly(suns)} 个太阳那么亮。` : ''}`,
  };
  const facts = [...(base.facts || [])];
  if (d) facts.unshift(['离我们', d * 3.26156e6 < 1e6 ? `约 ${roughly(d * 3.26156e6)}光年` : `约 ${Math.round(d * 326.156)} 万光年`]);
  if (!base.facts && half) facts.push(['一半星光来自', `直径 ${roughly(half * 2)}光年以内`]);
  if (!base.facts && suns >= 2e4) facts.push(['亮度', `约 ${roughly(suns)}个太阳`]);
  return {
    ...base, facts, galaxy, colour: base.id === 'milkyway' ? '#ffd98a' : FAMILY_COLOURS[subgroup], dot: DOTS[base.id] || (known ? 5 : 3.6),
  };
}

// ── 室女座超星系团 ────────────────────────────────────────
// d: 离我们多少百万秒差距, 与 data/galaxies.json 用同一套距离, 标签才落在那一群星系上
export const VIRGO = [
  { id: 'localgroup', name: '本星系群', short: '本星系群', en: 'Local Group', kind: '我们在这里', ra: 0, dec: 0, d: 0, wiki: '本星系群', text: '银河系、仙女座星系和它们的一百多个小伙伴，在这张图上只是一个点。' },
  { id: 'virgo', name: '室女座星系团', short: '室女座星系团', en: 'Virgo Cluster', kind: '星系团 · 中心', ra: 187.706, dec: 12.391, d: 16.5, wiki: '室女座星系團', aliases: [], facts: [['离我们', '约 5,400 万光年'], ['星系', '1,300 个以上']], text: '整个超星系团的重心。连我们所在的本星系群，也在被它拉着走。' },
  { id: 'm87', name: 'M87', short: 'M87', en: 'Virgo A', kind: '巨椭圆星系', ra: 187.7059, dec: 12.3911, d: 16.5, wiki: '室女A星系', aliases: ['室女A', 'NGC 4486', '黑洞照片'], facts: [['离我们', '约 5,400 万光年'], ['中心黑洞', '65 亿个太阳重']], text: '室女座星系团正中的巨无霸。2019 年公布的人类第一张黑洞照片，拍的就是它的中心。' },
  { id: 'm81', name: 'M81 星系群', short: 'M81 群', en: 'M81 Group', kind: '星系群', ra: 148.888, dec: 69.065, d: 3.63, wiki: 'M81星系團', aliases: ['波德星系', 'M82', '雪茄星系'], facts: [['离我们', '约 1,200 万光年']], text: '波德星系 M81 和雪茄星系 M82 都在这里，是离我们最近的邻居群之一。' },
  { id: 'cena', name: '半人马 A 星系群', short: '半人马 A 群', en: 'Centaurus A Group', kind: '星系群', ra: 201.365, dec: -43.019, d: 3.75, wiki: '半人馬座 A/M83星系團', aliases: ['半人马A', 'NGC 5128', 'M83'], facts: [['离我们', '约 1,200 万光年']], text: '半人马 A 是离我们最近的射电星系，中央黑洞正喷出上百万光年长的喷流。' },
  { id: 'sculptor', name: '玉夫座星系群', short: '玉夫座群', en: 'Sculptor Group', kind: '星系群', ra: 11.888, dec: -25.288, d: 3.94, wiki: '玉夫座星系群', aliases: ['NGC 253', '银币星系'], facts: [['离我们', '约 1,300 万光年']], text: '最亮的成员是银币星系 NGC 253，正在剧烈地形成恒星。' },
  { id: 'cvn', name: '猎犬座 I 星系群', short: '猎犬座 I 群', en: 'Canes Venatici I Group', kind: '星系群', ra: 192.72, dec: 41.12, d: 4.66, wiki: 'M94 Group', wikiLanguage: 'en', aliases: ['M94'], facts: [['离我们', '约 1,500 万光年']], text: '一群松散的小星系，最亮的是 M94。' },
  { id: 'm101', name: 'M101 星系群', short: 'M101 群', en: 'M101 Group', kind: '星系群', ra: 210.802, dec: 54.349, d: 7.38, wiki: 'M101星系群', aliases: ['风车星系', 'M101'], facts: [['离我们', '约 2,400 万光年']], text: '风车星系 M101 正对着我们，是天上最完整漂亮的旋涡之一。2023 年这里爆发过一颗很亮的超新星。' },
  { id: 'uma', name: '大熊座星系团', short: '大熊座团', en: 'Ursa Major Cluster', kind: '星系团', ra: 181.5, dec: 46.2, d: 17.4, wiki: '大熊座星系團', aliases: [], facts: [['离我们', '约 5,700 万光年']], text: '几乎全是旋涡星系，还没来得及抱成一团。' },
  { id: 'n1023', name: 'NGC 1023 星系群', short: 'NGC 1023 群', en: 'NGC 1023 Group', kind: '星系群', ra: 40.1, dec: 39.063, d: 8.8, wiki: 'NGC 1023星系群', aliases: ['NGC 891'], facts: [['离我们', '约 3,000 万光年']], text: '侧面朝着我们的 NGC 891 也在这里，银河系从外面看大概就是那个样子。' },
  { id: 'leo', name: '狮子座 I 星系群', short: '狮子座 I 群', en: 'Leo I (M96) Group', kind: '星系群', ra: 161.69, dec: 11.82, d: 10.4, wiki: 'M96星系群', aliases: ['M96', 'M95', 'M105'], facts: [['离我们', '约 3,400 万光年']], text: 'M95、M96、M105 三个梅西耶天体挤在一起。' },
  { id: 'n4631', name: 'NGC 4631 星系群', short: 'NGC 4631 群', en: 'NGC 4631 Group', kind: '星系群', ra: 190.53, dec: 32.54, d: 7.38, wiki: 'NGC 4631', aliases: ['鲸鱼星系'], facts: [['离我们', '约 2,400 万光年']], text: '鲸鱼星系和曲棍球棒星系在这里互相拉扯。' },
  { id: 'n5033', name: 'NGC 5033 星系群', short: 'NGC 5033 群', en: 'NGC 5033 Group', kind: '星系群', ra: 198.36, dec: 36.59, d: 13.5, wiki: 'NGC 5033', aliases: [], text: '猎犬座方向的一小群旋涡星系。' },
  { id: 'virgow', name: '室女座 W 云', short: '室女座 W 云', en: 'Virgo W Cloud', kind: '背景星系云', ra: 185, dec: 6, d: 31.5, wiki: '室女座星系團', aliases: [], facts: [['离我们', '约 1 亿光年']], text: '看上去和室女座星系团叠在一起，其实远了将近一倍。' },
];

// ── 拉尼亚凯亚 ────────────────────────────────────────────
export const LANIAKEA_ATTRACTOR = { ra: 202.5, dec: -47.75, d: 65.4 }; // 百万秒差距, Tully 等 2014
export const LANIAKEA_RADIUS = 80; // 百万秒差距, 即直径 5.2 亿光年
export const LANIAKEA = [
  { id: 'milkyway', name: '银河系', short: '银河系', en: 'Milky Way', kind: '我们在这里', ra: 0, dec: 0, d: 0, wiki: '银河系', text: '我们在拉尼亚凯亚的边上，正以每秒几百公里的速度随大流漂向巨引源。' },
  { id: 'attractor', name: '巨引源', short: '巨引源', en: 'Great Attractor', kind: '引力中心', ra: 202.5, dec: -47.75, d: 65.4, wiki: '巨引源', aliases: [], facts: [['离我们', '约 2.1 亿光年']], text: '拉尼亚凯亚的引力谷底，周围的星系都在朝它流动。它被银河系的尘埃挡住，要靠红外、射电和 X 射线才看得到。' },
  { id: 'virgo', name: '室女座超星系团', short: '室女座超星系团', en: 'Virgo Supercluster', kind: '成员', ra: 187.706, dec: 12.391, d: 16.5, wiki: '室女超星系团', aliases: [], facts: [['离我们', '中心约 5,400 万光年']], text: '本星系群所在的超星系团。2014 年起，它被看作拉尼亚凯亚的一条分支。' },
  { id: 'hydracen', name: '长蛇–半人马超星系团', short: '长蛇–半人马', en: 'Hydra–Centaurus Supercluster', kind: '成员', ra: 192.2, dec: -41.31, d: 48.9, wiki: '長蛇-半人馬座超星系團', aliases: [], facts: [['离我们', '约 1.6 亿光年']], text: '离室女座超星系团最近的邻居，通向巨引源的路上。' },
  { id: 'pavoindus', name: '孔雀–印第安超星系团', short: '孔雀–印第安', en: 'Pavo–Indus Supercluster', kind: '成员', ra: 317.9, dec: -44.6, d: 73.1, wiki: '孔雀-印地安超星系團', aliases: [], facts: [['离我们', '约 2.4 亿光年']], text: '拉尼亚凯亚另一侧的分支。' },
  { id: 'southern', name: '南超星系团', short: '南超星系团', en: 'Southern Supercluster', kind: '成员', ra: 54.62, dec: -35.45, d: 20, wiki: 'Southern Supercluster', wikiLanguage: 'en', aliases: ['天炉座星系团', 'Fornax Cluster'], facts: [['离我们', '约 6,500 万光年']], text: '以天炉座星系团为主，和波江座、剑鱼座的星系群连成一片。' },
  { id: 'perseuspisces', name: '英仙–双鱼超星系团', short: '英仙–双鱼', en: 'Perseus–Pisces Supercluster', kind: '邻居，不属于拉尼亚凯亚', ra: 49.95, dec: 41.51, d: 75.5, wiki: '英仙-雙魚超星系團', aliases: ['英仙座星系团'], facts: [['离我们', '约 2.5 亿光年']], text: '隔着一片空洞与我们相望。这里的星系流向自己的中心，所以不算拉尼亚凯亚的成员。' },
  { id: 'coma', name: '后发座星系团', short: '后发座星系团', en: 'Coma Cluster', kind: '邻居，不属于拉尼亚凯亚', ra: 194.953, dec: 27.981, d: 95.5, wiki: '后髮座星系團', aliases: [], facts: [['离我们', '约 3.2 亿光年'], ['星系', '1,000 个以上']], text: '1933 年，兹威基发现这里的星系快得不正常，第一次提出了暗物质。' },
];

// ── 可观测宇宙 ────────────────────────────────────────────
// z 是红移, 距离由它按 Planck 2018 宇宙学算出 (今天的距离, 即共动距离); 近的直接给 d (十亿光年)
const COSMOS = [
  { id: 'milkyway', name: '银河系', short: '银河系', en: 'Milky Way', group: 'here', kind: '我们在这里', ra: 266.42, dec: -29.01, d: 0, wiki: '银河系', text: '可观测宇宙是以观察者为中心的一个球，所以我们总在正中间。换个星系的人来看，他们也在正中间。' },
  { id: 'laniakea', name: '拉尼亚凯亚', short: '拉尼亚凯亚', en: 'Laniakea', group: 'structure', kind: '超星系团', ra: 202.5, dec: -47.75, d: 0.213, wiki: '拉尼亚凯亚超星系团', facts: [['直径', '约 5.2 亿光年']], text: '我们所在的超星系团，约 10 万个星系。标在它的引力中心巨引源上。' },
  { id: 'piscescetus', name: '双鱼–鲸鱼超星系团复合体', short: '双鱼–鲸鱼', en: 'Pisces–Cetus', group: 'structure', kind: '超星系团复合体', ra: 9.224, dec: -20.425, d: 0.652, wiki: '雙魚-鯨魚座超星系團複合體', facts: [['长度', '约 10 亿光年']], text: '1987 年发现，当时是已知最大的结构之一。' },
  { id: 'shapley', name: '沙普利超星系团', short: '沙普利', en: 'Shapley', group: 'structure', kind: '超星系团', ra: 196.491, dec: -33.067, z: 0.0507, wiki: '沙普利超星系團', text: '附近宇宙里最密集的一堆星系团，整个拉尼亚凯亚都在被它往那边拉。' },
  { id: 'sloan', name: '史隆长城', short: '史隆长城', en: 'Sloan Great Wall', group: 'structure', kind: '星系长城', ra: 170, dec: 0, z: 0.073, wiki: '史隆長城', facts: [['长度', '约 13.7 亿光年'], ['发现', '2003 年，史隆数字巡天']], text: '由成千上万个星系连成的一道墙，横跨约 80 度天空。' },
  { id: 'ic1101', name: 'IC 1101', en: 'IC 1101', group: 'galaxy', kind: '超巨椭圆星系', ra: 227.7337, dec: 5.7448, z: 0.07805, wiki: 'IC 1101', text: '已知最大的星系之一。它没有清楚的边界，外围的星光晕可以延伸到几百万光年。' },
  { id: 'giantarc', name: '巨弧', short: '巨弧', en: 'Giant Arc', group: 'structure', kind: '有争议的结构', ra: 215.4, dec: 38.36, z: 0.802, wiki: '巨弧', facts: [['长度', '约 33 亿光年'], ['发现', '2021 年']], text: '由类星体光谱里的镁吸收线发现。它大得超出了标准模型的预期，也有研究认为这只是统计上的巧合。', note: '图上的线只表示它有多长、大致朝哪边，真实的形状是一段弯弧。' },
  { id: 'grbring', name: '伽马暴巨环', short: '伽马暴环', en: 'Giant GRB Ring', group: 'structure', kind: '有争议的结构', ra: 14.6, dec: 30.5, z: 0.822, wiki: '巨型伽马射线暴环', facts: [['直径', '约 56 亿光年'], ['发现', '2015 年']], text: '九次伽马射线暴在天上围成一个环，距离也几乎相同。图上的九个点是它们的真实位置。它是不是真的结构仍有争议。' },
  { id: 'hugelqg', name: '巨型超大类星体群', short: '类星体群', en: 'Huge-LQG', group: 'structure', kind: '有争议的结构', ra: 164.14, dec: 14.12, z: 1.2685, wiki: '巨型超大类星体群', facts: [['长度', '约 40 亿光年'], ['成员', '73 个类星体'], ['发现', '2012 年']], text: '图上的 73 个点是每个类星体的真实位置。它们是否属于同一个结构仍有争议。' },
  // 论文没给中心坐标, 只说占了武仙、北冕全部和牧夫、天龙、天琴各一半 (Horváth 等 2015), 可能还要往西挪几度
  { id: 'hercules', name: '武仙–北冕座长城', short: '武仙–北冕长城', en: 'Hercules–Corona Borealis Great Wall', group: 'structure', kind: '有争议的结构', ra: 232, dec: 40, z: 1.85, wiki: '武仙-北冕座長城', facts: [['长度', '约 100 亿光年'], ['证据', '64 次伽马暴里有 33 次挤在 15% 的天空'], ['发现', '2013 年']], text: '如果真实存在，它就是已知最大的结构，占可观测宇宙直径的十分之一。唯一的证据是这个方向上的伽马射线暴偏多，仍有争议。' },
  { id: 'egs', name: 'EGS-zs8-1', en: 'EGS-zs8-1', group: 'galaxy', kind: '早期星系', ra: 215.1456, dec: 53.0043, z: 7.7302, wiki: 'EGS-zs8-1', text: '2015 年时已知最远的星系。它的光出发时，宇宙才 6.8 亿岁。' },
  { id: 'macs', name: 'MACS0647-JD', en: 'MACS0647-JD', group: 'galaxy', kind: '早期星系', ra: 101.98, dec: 70.24, z: 10.17, wiki: 'MACS0647-JD', text: '一个星系团像放大镜一样把它的光放大，还把它变成了三个影像。' },
  { id: 'gnz11', name: 'GN-z11', en: 'GN-z11', group: 'galaxy', kind: '早期星系', ra: 189.1061, dec: 62.242, z: 10.957, wiki: 'GN-z11', text: '2016 到 2022 年间最远星系的纪录保持者，韦布望远镜后来在它中心找到了黑洞。' },
  { id: 'jades', name: 'JADES-GS-z14-0', en: 'JADES-GS-z14-0', group: 'galaxy', kind: '早期星系', ra: 53.0829, dec: -27.8556, z: 14.1796, wiki: 'JADES-GS-z14-0', wikiLanguage: 'en', text: '2024 年由韦布望远镜发现，当时刷新了最远星系的纪录。它亮得让理论家头疼。' },
  { id: 'momz14', name: 'MoM-z14', short: 'MoM-z14', en: 'MoM-z14', group: 'galaxy', kind: '早期星系', ra: 150.0933, dec: 2.2731, z: 14.44, wiki: 'MoM-z14', wikiLanguage: 'en', text: '2025 年发现时刷新了最远星系的纪录。它的光出发时，宇宙才 2.8 亿岁。' },
  { id: 'cmbdipole', name: '我们在宇宙中的运动方向', short: '运动方向', en: 'CMB dipole', group: 'direction', kind: '微波背景偶极', ra: 167.94, dec: -6.94, wiki: '宇宙微波背景', facts: [['速度', '每秒约 370 公里']], text: '宇宙微波背景在这个方向略微偏热，说明太阳系正朝那边（狮子座和巨爵座之间）运动。这不是一个天体，而是一个方向。' },
];
export const OBSERVABLE = COSMOS.map((entry) => ({ ...entry, d: entry.d ?? (entry.z ? comovingDistance(entry.z) : null) }));

// 伽马暴巨环的九次爆发 [名称, 红移, 赤经, 赤纬]: 成员见 Balázs 等 2015 表 1, 位置取自 NASA Swift GRB 表 (040924 早于 Swift, 取自光学余辉)
export const GRB_RING = [
  ['040924', 0.859, 31.59, 16.11], ['101225A', 0.847, 0.2, 44.6], ['080710', 0.845, 8.27, 19.5],
  ['050824', 0.828, 12.23, 22.61], ['071112C', 0.823, 39.21, 28.37], ['051022', 0.809, 359.02, 19.61],
  ['100816A', 0.804, 351.74, 26.58], ['120729A', 0.8, 13.07, 49.94], ['060202', 0.785, 35.85, 38.38],
];

/** 十亿光年 → 中文 */
export function distanceText(gly) {
  if (gly < 0.0001) return null;
  const ly = gly * 1e9;
  if (ly < 1e8) return `约 ${Number((ly / 1e4).toPrecision(3)).toLocaleString('zh-CN')} 万光年`;
  return `约 ${Number((ly / 1e8).toPrecision(3)).toLocaleString('zh-CN')} 亿光年`;
}

// ── 搜索 ──────────────────────────────────────────────────
const searchEntry = (scale, scaleName, weight) => (item) => ({
  label: item.name, hint: item.kind, kind: scaleName, weight, scale, focus: item.id,
  keys: [item.name, item.en, item.short, ...(item.aliases || [])],
});

/** 除本星系群 (数据在 JSON 里) 以外, 所有能直接跳过去的天体 */
export function catalogSearchEntries() {
  return [
    ...SOLAR.map(searchEntry('solar', '太阳系', 1)),
    ...GALAXY.filter((item) => item.id !== 'sun').map(searchEntry('galaxy', '银河系', 0.9)),
    ...VIRGO.map(searchEntry('virgo-supercluster', '室女座超星系团', 0.7)),
    ...LANIAKEA.filter((item) => !['milkyway', 'virgo'].includes(item.id)).map(searchEntry('laniakea', '拉尼亚凯亚', 0.75)),
    ...OBSERVABLE.filter((item) => !['milkyway', 'laniakea'].includes(item.id)).map(searchEntry('observable', '可观测宇宙', 0.8)),
  ];
}
// 没有单独介绍的矮星系排在后面: 搜“仙女座”应该先出仙女座星系, 而不是仙女座 I
export const localGroupSearchEntry = (item) => searchEntry('localgroup', '本星系群', item.wiki ? 0.85 : 0.35)(item);

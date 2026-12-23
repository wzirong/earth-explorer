import test from 'node:test';
import assert from 'node:assert/strict';
import { AU_KM, bodyFrame, distance, facing } from '../js/astro.js';
import { MOONS } from '../js/catalog.js';
import { eclipseCard } from '../js/eclipse-card.js';
import { SATELLITE_IDS, moonFrame, moonPosition, nextEclipse, satelliteDistance, satelliteFrame, satellitePeriod, satellitePosition, shadowPoint } from '../js/moons.js';

// NASA JPL Horizons, 相对行星中心, 黄道坐标 (J2000), 公里。这几个时刻都没有参与拟合
const DATES = ['1866-03-10T05:00:00Z', '1955-11-20T17:30:00Z', '2004-07-01T02:48:00Z', '2026-12-22T12:00:00Z', '2041-04-05T09:00:00Z'].map((text) => new Date(text));
const HORIZONS = {
  phobos: [[-5424, -7516, 2136], [1219, 9436, 122], [-7866, 3247, 3964], [-7930, 3271, 3968], [8334, 1534, -4245]],
  deimos: [[-5610, -22742, 1325], [-13150, -18817, 4833], [20618, -2692, -10847], [1840, -23277, -2323], [19138, -9797, -9392]],
  io: [[423420, -3178, 6324], [-256763, 332944, 7983], [-411859, -89014, -8997], [278217, -314593, -7396], [-13064, 419764, 15038]],
  europa: [[46210, -669327, -28341], [-171784, 654278, 25563], [410361, 524791, 19408], [492795, -464538, -4054], [152327, 659051, 28350]],
  ganymede: [[-848008, 654183, 15363], [-1067531, -76019, -16620], [317928, 1023111, 42079], [-704774, -805628, -41128], [1003642, -366475, 3460]],
  callisto: [[-695640, -1733994, -63248], [-40887, -1872492, -65671], [-1176135, -1478589, -63689], [-1810341, -563258, -41988], [539494, 1794140, 62342]],
  mimas: [[-187607, 7561, 12787], [-188604, 10274, 9922], [79598, -155570, 72480], [-144884, -99119, 69955], [-122183, 131076, -52346]],
  enceladus: [[174442, -148437, 60897], [-195683, -110080, 76579], [-113588, -180834, 105793], [230459, -55865, 6976], [232361, 27780, -37022]],
  tethys: [[-202851, 197707, -81140], [-103107, -243050, 130966], [292874, -3722, -32103], [-159185, -213147, 126635], [-175483, -204648, 118980]],
  dione: [[-328124, 175118, -60211], [-213101, -267899, 160800], [371684, 37866, -55642], [-370227, -44538, 59041], [376365, 1011, -36896]],
  rhea: [[-349282, -335082, 207674], [49999, -465116, 241823], [381752, 304201, -198106], [-333888, 373037, -166273], [-414512, 304926, -115946]],
  titan: [[-293307, 1096128, -537778], [921330, -697402, 272055], [-1017010, 691208, -256071], [1460, 1091092, -562718], [-1235817, 228590, 6078]],
  hyperion: [[1081083, 764776, -477892], [1090824, -1042098, 433544], [-876788, 1276480, -549520], [675618, 1284437, -707832], [-1437077, 773035, -264311]],
  iapetus: [[-3554184, -361389, 791625], [-3593380, 162533, 679002], [-1535958, 3209067, -444797], [798656, -3409292, 623044], [-3277461, -1323550, 957243]],
  miranda: [[93922, -41047, -79874], [120675, -40162, -26403], [-125994, 28929, 10025], [-115490, 27478, -52673], [121708, -21204, 40483]],
  ariel: [[-157510, 19875, -105262], [173143, -46920, -64334], [45210, 15697, 184613], [186284, -38410, 16736], [-16387, -22607, -188883]],
  umbriel: [[-73702, 50489, 250666], [167098, -64236, -195280], [-242625, 64753, 84659], [-259558, 55246, -8842], [-223774, 66470, 127308]],
  titania: [[-195032, -12052, -390331], [-423651, 82675, -69578], [406831, -69444, 141453], [376954, -52893, 212721], [-66261, -45309, -428643]],
  oberon: [[-60485, -68176, -577187], [-267156, 128403, 502515], [-565991, 109070, -97471], [32778, -88890, -575196], [192974, 36192, 550025]],
  triton: [[78082, -287135, -193187], [271957, 212234, 82781], [194038, -132962, -265621], [288874, 45539, -200864], [250363, 251008, -12397]],
  charon: [[-13502, -14184, 789], [-6806, 3811, 17976], [-14405, -11204, 7146], [2997, 12487, 14798], [-3812, 7015, 17895]],
  moon: [[-17767, -395466, 34823], [234958, -325194, 27430], [-60310, -352395, -20772], [133958, 332793, 30720], [127770, 364741, 15282]],
};
const minus = ({ x, y, z }) => ({ x: -x, y: -y, z: -z });

test('二十一颗卫星的位置与 JPL Horizons 对得上', () => {
  assert.deepEqual([...SATELLITE_IDS, 'moon'].sort(), Object.keys(HORIZONS).sort());
  for (const id of SATELLITE_IDS) {
    // 土卫一的轨道每 70 年大幅摆动一次, 土卫七的轨道和自转都不规则, 放宽一些
    const allowed = { mimas: 0.009, hyperion: 0.013 }[id] ?? 0.002;
    DATES.forEach((date, i) => {
      const at = satellitePosition(id, date), [x, y, z] = HORIZONS[id][i];
      const off = Math.hypot(at.x * AU_KM - x, at.y * AU_KM - y, at.z * AU_KM - z) / (satelliteDistance(id) * AU_KM);
      assert.ok(off < allowed, `${id} ${date.toISOString()} 偏了轨道半径的 ${(off * 100).toFixed(2)}%`);
    });
  }
});

test('月球位置准到能算日食: 误差小于 80 公里', () => {
  DATES.forEach((date, i) => {
    const at = moonPosition(date), [x, y, z] = HORIZONS.moon[i];
    const off = Math.hypot(at.x * AU_KM - x, at.y * AU_KM - y, at.z * AU_KM - z);
    assert.ok(off < 80, `${date.toISOString()} 偏了 ${off.toFixed(0)} 公里`);
  });
});

test('月球大体用同一面朝着我们, 又会轻轻摇头点头', () => {
  let widest = 0, highest = 0;
  for (let day = 0; day < 700; day++) {
    const date = new Date(Date.UTC(2026, 0, 1 + day));
    const { lat, lon } = facing(moonFrame(date), minus(moonPosition(date)));
    widest = Math.max(widest, Math.abs(lon));
    highest = Math.max(highest, Math.abs(lat));
  }
  assert.ok(widest > 7 && widest < 8.3, `东西最多摇 ${widest.toFixed(1)}°, 应为约 7.9°`);
  assert.ok(highest > 6.4 && highest < 7, `南北最多点 ${highest.toFixed(1)}°, 应为约 6.8°`);
});

test('卫星永远用 0° 经线朝着行星, 三根轴互相垂直', () => {
  const date = DATES[3];
  for (const { id, parent } of MOONS) {
    const at = satellitePosition(id, date), frame = satelliteFrame(id, at, bodyFrame(parent, date).pole);
    const { lat, lon } = facing(frame, minus(at));
    assert.ok(Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6, id);
    for (const v of Object.values(frame)) assert.ok(Math.abs(distance(v) - 1) < 1e-9, id);
    const { prime, east, pole } = frame;
    assert.ok(Math.abs(prime.y * east.z - prime.z * east.y - pole.x) < 1e-9, `${id} 应是右手系`);
  }
});

test('冥王星和卡戎永远对望; 海卫一倒着转', () => {
  for (const date of DATES) {
    const { lat, lon } = facing(bodyFrame('pluto', date), satellitePosition('charon', date));
    assert.ok(Math.abs(lat) < 1 && Math.abs(lon) < 3, `${date.toISOString()} 冥王星朝着卡戎的是 ${lat.toFixed(1)}, ${lon.toFixed(1)}`);
  }
  const turns = (id, parent) => { // 顺着行星自转的方向绕, 是正数
    const now = satellitePosition(id, DATES[3]), later = satellitePosition(id, new Date(+DATES[3] + satellitePeriod(id) * 86400000 / 8));
    const { pole } = bodyFrame(parent, DATES[3]);
    return (now.y * later.z - now.z * later.y) * pole.x + (now.z * later.x - now.x * later.z) * pole.y + (now.x * later.y - now.y * later.x) * pole.z;
  };
  assert.ok(turns('triton', 'neptune') < 0 && turns('titan', 'saturn') > 0 && turns('io', 'jupiter') > 0);
});

// NASA 日月食表 (Espenak): [之后的那一次, 食甚 (UTC), 类型]
const SOLAR = [
  ['1919-05-01', '1919-05-29T13:08', 'total'], ['2009-07-01', '2009-07-22T02:35', 'total'], ['2017-08-01', '2017-08-21T18:25', 'total'], ['2026-12-22', '2027-02-06T16:00', 'annular'],
  ['2027-02-08', '2027-08-02T10:07', 'total'], ['2027-08-04', '2028-01-26T15:08', 'annular'], ['2028-01-28', '2028-07-22T02:55', 'total'], ['2028-07-24', '2029-01-14T17:13', 'partial'],
];
const LUNAR = [['2018-07-01', '2018-07-27T20:22', 'total'], ['2026-12-22', '2028-01-12T04:13', 'partial'], ['2028-01-14', '2028-07-06T18:20', 'partial'], ['2028-07-08', '2028-12-31T16:52', 'total'], ['2029-01-02', '2029-06-26T03:22', 'total']];

test('日食和月食的时刻、类型与 NASA 的表一致', () => {
  for (const [kind, list] of [['solar', SOLAR], ['lunar', LUNAR]]) {
    for (const [after, at, type] of list) {
      const found = nextEclipse(kind, new Date(`${after}T00:00:00Z`));
      assert.equal(found.type, type, at);
      assert.ok(Math.abs(found.at - new Date(`${at}:30Z`)) < 3 * 60000, `应在 ${at}, 算出 ${found.at.toISOString()}`);
    }
  }
  assert.ok(nextEclipse('solar', new Date('2027-09-01T00:00:00Z'), { step: -1 }).at < new Date('2027-08-03'));
  assert.equal(nextEclipse('solar', new Date('2026-12-22T00:00:00Z'), { types: ['total'] }).at.toISOString().slice(0, 10), '2027-08-02');
});

test('日全食时月影正中落在哪里', () => {
  for (const [when, lat, lon] of [['2017-08-21T18:25:32Z', 36.97, -87.65], ['2024-04-08T18:17:21Z', 25.29, -104.13], ['2027-08-02T10:06:41Z', 25.5, 33.2]]) {
    const spot = shadowPoint(new Date(when));
    assert.ok(Math.abs(spot.lat - lat) < 0.6 && Math.abs(spot.lon - lon) < 0.6, `${when}: ${JSON.stringify(spot)}`);
  }
  assert.equal(shadowPoint(new Date('2027-08-10T00:00:00Z')), null);
  assert.equal(shadowPoint(new Date('2027-02-20T23:24:00Z')), null, '满月时月球的影子不朝着地球');
});

test('日月食的资料卡', () => {
  const card = eclipseCard(nextEclipse('solar', new Date('2027-07-01T00:00:00Z')));
  assert.equal(card.title, '日全食');
  assert.match(card.subtitle, /2027年8月2日/);
  assert.ok(card.facts.some(([name, value]) => name === '影子正中' && value.startsWith('北纬 25.')));
  assert.equal(eclipseCard(nextEclipse('lunar', new Date('2028-12-01T00:00:00Z'))).title, '月全食');
});

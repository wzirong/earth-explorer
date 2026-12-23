// 生成 data/deep_sky.json: 填满附近星系 (3.5 亿光年以内) 与类星体之间那一大段
//
//   node tools/build-deep-sky.mjs
//
// 北天的星系  史隆数字巡天里最亮的一批, 0.025 < z < 0.2: Tempel 等 2014, A&A 566, A1 (VizieR J/A+A/566/A1), 原文已收拢星系团
// 南天的星系  6dF 星系巡天里最亮的一批: Jones 等 2009 (VizieR VII/259), 星系团用 gather.mjs 收拢
// 星系团      史隆巡天里最富的一批, z > 0.19: Wen 等 2012, ApJS 199, 34 (VizieR J/ApJS/199/34)
// 伽马暴      红移 1.6–2.1 的全部: NASA Swift GRB 表 — 据此有人提出了武仙–北冕座长城
import { writeFileSync } from 'node:fs';
import { comovingDistance, equatorialToCartesian } from '../js/astro.js';
import { crowding } from './crowding.mjs';
import { collapse, friends } from './gather.mjs';

const MPC = 306.601; // 1 Gly = 306.6 Mpc
const VIZIER = 'https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?';

async function table(source, columns, limits) {
  const query = new URLSearchParams({ '-source': source, '-out': columns.join(','), '-out.max': '300000', ...limits });
  const response = await fetch(VIZIER + query);
  if (!response.ok) throw new Error(`${source}: ${response.status}`);
  return (await response.text()).split('\n').filter((line) => /^\s*\d/.test(line)).map((line) => line.split('\t').map((cell) => {
    const text = cell.trim();
    return text === '' ? null : /^[+-]?\d\d \d\d/.test(text) ? text : Number(text); // 时分秒留给 sexagesimal
  }));
}
const pack = (list) => list.flatMap(({ ra, dec, d }) => [Math.round(ra * 100), Math.round(dec * 100), Math.round(d * 10)]);

const columns = ['RAJ2000', 'DEJ2000', 'zcmb', 'Dist', 'Distcor', 'rMAG'];
const [near, far, south, rich, page] = await Promise.all([
  table('J/A+A/566/A1/galaxies', columns, { rMAG: '<-21.3', zcmb: '0.0247..0.11' }),
  table('J/A+A/566/A1/galaxies', columns, { rMAG: '<-21.6', zcmb: '0.11..0.2' }),
  table('VII/259/6dfgs', ['RAJ2000', 'DEJ2000', 'cz', 'rFmag'], { cz: '7300..45000', q_cz: '3..4', rFmag: '9..15.6' }),
  table('J/ApJS/199/34/table1', ['RAJ2000', 'DEJ2000', 'zph', 'zsp', 'RL*'], { 'RL*': '>34' }),
  fetch('https://swift.gsfc.nasa.gov/archive/grb_table/fullview/').then((response) => { if (!response.ok) throw new Error(`Swift ${response.status}`); return response.text(); }),
]);

const sexagesimal = (text) => { const m = /([+-]?)(\d+)[: ](\d+)[: ]([\d.]+)/.exec(text || ''); return m && (m[1] === '-' ? -1 : 1) * (Number(m[2]) + m[3] / 60 + m[4] / 3600); };

// 越远只留越亮的, 近处密一些, 才看得清史隆长城
const SOUTH = 0.75; // 两个巡天的星等不是一套, 差这么多时疏密相当
const faintest = (z) => -21.35 - Math.max(0, z - 0.08) * 8;
const north = [...near, ...far].filter(([, , z, , , magnitude]) => magnitude < faintest(z))
  .map(([ra, dec, z, measured, corrected]) => ({ ra, dec, d: comovingDistance(z) * MPC * (corrected / measured) }));

// 南天: 先在全部星系里找出团来收拢, 再挑亮的; 与史隆重叠的那几条不要
const surveyed = new Set(north.map(({ ra, dec }) => `${Math.floor(ra / 3)},${Math.floor(dec / 3)}`));
const southern = south.map(([ra, dec, cz, magnitude]) => ({ ra: sexagesimal(ra) * 15, dec: sexagesimal(dec), z: cz / 299792, magnitude })).map((galaxy) => ({ ...galaxy, d: comovingDistance(galaxy.z) * MPC }));
const packs = friends(southern);
for (const pack_ of packs) if (pack_.length > 3) collapse(pack_);
const chosen = southern.filter(({ ra, dec, z, d, magnitude }) => {
  const absolute = magnitude - 5 * Math.log10(d * (1 + z) * 1e5);
  return absolute < faintest(z) - SOUTH && !surveyed.has(`${Math.floor(ra / 3)},${Math.floor(dec / 3)}`);
});
console.log('北天', north.length, '南天', chosen.length, '/', southern.length, '收拢', packs.length, '团');

const galaxies = [...north, ...chosen].filter(({ d }) => d > 107).sort((a, b) => a.d - b.d);
const clusters = rich.map(([ra, dec, photometric, spectroscopic]) => ({ ra, dec, z: spectroscopic ?? photometric }))
  .filter(({ z }) => z > 0.19).map(({ ra, dec, z }) => ({ ra, dec, d: comovingDistance(z) * MPC })).sort((a, b) => a.d - b.d);

const plain = (html) => html.replace(/<.*?>/gs, ' ').replace(/&nbsp;/g, '').replace(/\s+/g, ' ').trim();
const bursts = [...page.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map(([, row]) => [...row.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(([, cell]) => plain(cell)))
  .filter((cells) => cells.length > 30 && /^\d{6}[A-Z]?$/.test(cells[0]) && /^\d+\.\d+/.test(cells[30]) && !/[~<?]/.test(cells[30]))
  .map((cells) => { // 优先用光学望远镜的位置, 其次 X 射线, 最后伽马射线
    const [ra, dec] = [[23, 24], [13, 14], [3, 4]].map(([a, b]) => [sexagesimal(cells[a]), sexagesimal(cells[b])]).find(([a, b]) => a !== null && b !== null) || [];
    return [cells[0], parseFloat(cells[30]), Number((ra * 15).toFixed(2)), Number(dec?.toFixed(2))];
  }).filter(([, z, ra]) => z >= 1.6 && z < 2.1 && Number.isFinite(ra));

if (galaxies.length < 15000 || clusters.length < 5000 || bursts.length < 40) throw new Error(`数据不全: ${[galaxies.length, clusters.length, bursts.length]}`);
writeFileSync(new URL('../data/deep_sky.json', import.meta.url), JSON.stringify({
  source: 'SDSS galaxies: Tempel et al. 2014 (J/A+A/566/A1); 6dF Galaxy Survey: Jones et al. 2009 (VII/259); clusters: Wen et al. 2012 (J/ApJS/199/34); bursts with 1.6 < z < 2.1: NASA Swift GRB table',
  columns: 'ra*100, dec*100, comoving distance in 0.1 Mpc; bursts: name, z, ra, dec',
  galaxies: { count: galaxies.length, crowding: crowding(galaxies.map(({ ra, dec, d }) => equatorialToCartesian(ra, dec, d)), 8), rows: pack(galaxies) },
  clusters: { count: clusters.length, rows: pack(clusters) },
  bursts,
}));
console.log(galaxies.length, '个星系,', clusters.length, '个星系团,', bursts.length, '次伽马暴');

// 生成宇宙大尺度视图用的紧凑数据
//
//   node tools/build-galaxies.mjs [galaxies] [quasars]   不写就都生成
// 星系改了以后, 要接着跑 tools/build-galaxy-atlas.py: 那边按同样的顺序记着每个星系的大小和样子
//
// data/galaxies.json  约两万个星系。主体是 2MASS 红移巡天的 18,856 个 (Huchra 等 2012),
//                     由仓库里的 data/laniakea_spherical.json 转来。
//                     距离 = 退行速度 ÷ 70, 但星系在星系团里还有自己的运动, 照这样画, 每个团都会变成一根指着我们的长针
//                     (“上帝之指”)。所以按 Lambert 等 2020 (VizieR J/MNRAS/497/2954) 的星系群名单把它们收拢:
//                     视线方向上的散布压到与横向一样。
//                     离得近的 (大多在 3,600 万光年以内), 速度说明不了距离, 换成实测的距离, 并补上暗弱的矮星系:
//                     近邻星系表, Karachentsev 等 2013 (VizieR J/AJ/145/101)
// data/quasars.json   最亮的 6,000 个类星体: Milliquas 第 8 版 (Flesch 2023, VizieR VII/294)
import { readFileSync, writeFileSync } from 'node:fs';
import { comovingDistance, equatorialToCartesian } from '../js/astro.js';
import { GALLERY } from '../js/catalog-galaxies.js';
import { crowding } from './crowding.mjs';
import { collapse } from './gather.mjs';

const wanted = new Set(process.argv.slice(2));
const building = (name) => !wanted.size || wanted.has(name);
const path = (name) => new URL(`../data/${name}`, import.meta.url);

// ── 星系 ──────────────────────────────────────────────────
async function table(source, columns, limits = {}) {
  const response = await fetch(`https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?${new URLSearchParams({ '-source': source, '-out': columns.join(','), '-out.max': '60000', ...limits })}`);
  if (!response.ok) throw new Error(`${source}: ${response.status}`);
  return (await response.text()).split('\n').map((line) => line.split('\t')).map((cells) => cells.map((cell) => cell.trim())).filter((cells) => cells.length === columns.length && /^[+-]?\d/.test(cells[0]));
}

if (building('galaxies')) {
  const { galaxies } = JSON.parse(readFileSync(path('laniakea_spherical.json'), 'utf8'));
  const groupOf = new Map((await table('J/MNRAS/497/2954/table3', ['RAJ2000', 'DEJ2000', 'Group'])).map(([ra, dec, group]) => [`${Number(ra).toFixed(3)},${Number(dec).toFixed(3)}`, group]));
  const groups = new Map();
  for (const galaxy of galaxies) {
    const group = groupOf.get(`${galaxy.ra.toFixed(3)},${galaxy.dec.toFixed(3)}`);
    if (group) groups.set(group, [...(groups.get(group) || []), galaxy]);
  }
  // 近处的三个大星系团有实测的距离: 室女座 (Mei 等 2007), 大熊座 (Tully 与 Courtois 2012), 天炉座 (Blakeslee 等 2009)。键是名单里的编号
  const CLUSTERS = { 2987: 16.5, 3011: 17.4, 4: 20 };
  let gathered = 0;
  for (const [group, members] of groups) {
    if (members.length < 3) continue;
    collapse(members, CLUSTERS[group]);
    gathered += members.length;
  }

  const sexagesimal = (text) => { const [a, b, c] = text.replace(/^[+-]/, '').split(/\s+/).map(Number); return (text.startsWith('-') ? -1 : 1) * (a + b / 60 + c / 3600); };
  const near = (await table('J/AJ/145/101/catalog', ['RAJ2000', 'DEJ2000', 'Dist'])).map(([ra, dec, d]) => ({ ra: sexagesimal(ra) * 15, dec: sexagesimal(dec), d: Number(d) }));
  let measured = 0;
  for (const found of near) {
    const cos = Math.cos(found.dec * Math.PI / 180);
    const same = galaxies.find((g) => !g.measured && Math.hypot((g.ra - found.ra) * cos, g.dec - found.dec) < 0.05);
    if (same) { Object.assign(same, { d: found.d, measured: true }); measured++; }
    else if (found.d > 3.2) galaxies.push({ ...found, measured: true }); // 再近的在 data/local_group_3d.json 里
  }
  // 画廊里的星系 (js/catalog-galaxies.js) 各有一个仔细挑过的距离, 点和照片要落在同一个地方。名单里重复的只留一个
  let shown = 0;
  for (const { id, ra, dec, d } of GALLERY) {
    const cos = Math.cos(dec * Math.PI / 180);
    const same = galaxies.filter((g) => Math.hypot((g.ra - ra) * cos, g.dec - dec) < 0.06 && Math.abs(Math.log(g.d / d)) < 0.9);
    for (const extra of same.slice(1)) galaxies.splice(galaxies.indexOf(extra), 1);
    if (same.length) Object.assign(same[0], { ra, dec, d, measured: true });
    else { galaxies.push({ ra, dec, d, measured: true }); console.log('   名单里没有, 补上', id); }
    shown++;
  }
  for (const galaxy of galaxies) Object.assign(galaxy, equatorialToCartesian(galaxy.ra, galaxy.dec, galaxy.d));
  galaxies.sort((a, b) => a.d - b.d); // 近的在前

  writeFileSync(path('galaxies.json'), JSON.stringify({
    source: '2MASS Redshift Survey (Huchra et al. 2012); distance = velocity / 70 km/s/Mpc, groups (Lambert et al. 2020) collapsed along the line of sight; measured distances within ~11 Mpc from Karachentsev et al. 2013', frame: 'equatorial J2000, 0.01 Mpc',
    count: galaxies.length, crowding: crowding(galaxies), xyz: galaxies.flatMap((g) => [g.x, g.y, g.z].map((v) => Math.round(v * 100))),
  }));
  console.log(galaxies.length, '个星系, 其中', gathered, '个属于星系群, 已收拢;', measured, '个换成实测距离,', shown, '个用画廊里的距离');
}

// ── 类星体 ────────────────────────────────────────────────
if (building('quasars')) {
  const quasars = (await table('VII/294/catalog', ['RAJ2000', 'DEJ2000', 'Rmag', 'Type', 'z'], { Rmag: '5..17.55', z: '>0.08', Type: 'Q*' }))
    .filter((cells) => Number(cells[4]) > 0)
    .map(([ra, dec, magnitude, , z]) => ({ ra: Number(ra), dec: Number(dec), magnitude: Number(magnitude), z: Number(z) }))
    .sort((a, b) => a.magnitude - b.magnitude || a.ra - b.ra).slice(0, 6000); // 一样亮的按赤经排, 每次生成的文件都一样
  if (quasars.length < 6000) throw new Error(`只拿到 ${quasars.length} 个类星体`);
  writeFileSync(path('quasars.json'), JSON.stringify({
    source: 'Milliquas v8 (Flesch 2023), VizieR VII/294: the 6000 brightest type-I quasars', columns: 'ra*100, dec*100, comoving distance in 0.01 Gly',
    count: quasars.length, rows: quasars.flatMap(({ ra, dec, z }) => [Math.round(ra * 100), Math.round(dec * 100), Math.round(comovingDistance(z) * 100)]),
  }));
  console.log(quasars.length, '个类星体, 最远', Math.max(...quasars.map(({ z }) => z)));
}

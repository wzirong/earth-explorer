// 生成 data/local_group_3d.json: 本星系群和紧邻它的 102 个星系
//
//   node tools/build-local-group.mjs
//
// 来源: McConnachie 2012, AJ 144, 4 (VizieR J/AJ/144/4)。名字沿用仓库里原来的写法
import { readFileSync, writeFileSync } from 'node:fs';
import { equatorialToCartesian } from '../js/astro.js';

const file = new URL('../data/local_group_3d.json', import.meta.url);
const known = JSON.parse(readFileSync(file, 'utf8'));
const NAMES = { 'The Galaxy': '银河系 Milky Way' };

const columns = ['SubG', 'Name', 'MType', 'RAJ2000', 'DEJ2000', 'D', 'R1', 'PA', 'Ell', 'VMag'];
const query = new URLSearchParams([['-source', 'J/AJ/144/4/catalog'], ['-out.max', '300'], ['-out', columns.join(',')]]);
const response = await fetch(`https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?${query}`);
if (!response.ok) throw new Error(`VizieR ${response.status}`);
const lines = (await response.text()).split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('\t').map((cell) => cell.trim()));
const header = lines.findIndex((cells) => cells.includes('RAJ2000'));
const at = (cells, name) => cells[lines[header].indexOf(name)];
const rows = lines.slice(header + 1).filter((cells) => cells.length === lines[header].length && /^\d\d \d\d/.test(at(cells, 'RAJ2000')));

const degrees = (text) => { const [a, b = 0, c = 0] = text.split(/\s+/).map((part) => Math.abs(Number(part))); return (text.startsWith('-') ? -1 : 1) * (a + b / 60 + c / 3600); };
const plain = (name) => name.replace(/\s*\(.*?\)/g, '').replace(/\s+/g, '').toLowerCase();
const round = (value, digits) => Number(value.toFixed(digits));

const galaxies = rows.map((cells) => {
  const name = at(cells, 'Name');
  const ra = round(degrees(at(cells, 'RAJ2000')) * 15, 5), dec = round(degrees(at(cells, 'DEJ2000')), 5);
  if (name === 'The Galaxy') return { name: NAMES[name], norm: 'MILKYWAY', type: 'S(B)bc', ra: null, dec: null, d: 0, x: 0, y: 0, z: 0, subgroup: 'mw' };
  const old = known.find((entry) => plain(entry.name) === plain(name)) || known.find((entry) => entry.name === name);
  if (!old) throw new Error(`没有对上名字: ${name}`);
  const d = Number(at(cells, 'D')) / 1000;
  const position = equatorialToCartesian(ra, dec, d);
  const number = (column) => (at(cells, column) === '' ? null : Number(at(cells, column)));
  const arcmin = number('R1');
  return {
    name: old.name, norm: old.norm, type: at(cells, 'MType'), ra, dec, d,
    x: round(position.x, 6), y: round(position.y, 6), z: round(position.z, 6),
    subgroup: { MW: 'mw', M31: 'm31' }[at(cells, 'SubG')] || 'field',
    half: arcmin && Math.round(d * 1e6 * Math.tan((arcmin / 60) * Math.PI / 180) * 3.26156), // 半光半径 (沿长轴), 光年
    pa: number('PA'), flat: number('Ell'), mag: number('VMag'), // 长轴方位角, 1 − 短轴 / 长轴, 绝对 V 星等
  };
});
if (galaxies.length !== 102) throw new Error(`应有 102 个, 得到 ${galaxies.length}`);
writeFileSync(file, `[\n${galaxies.map((galaxy) => JSON.stringify(galaxy)).join(',\n')}\n]\n`);
console.log(galaxies.length, '个星系;', '不在表里, 去掉:', known.filter((old) => !galaxies.some((galaxy) => galaxy.name === old.name)).map((old) => old.name).join(', '));

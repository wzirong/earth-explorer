// 生成 data/stars.json: 肉眼可见的恒星 (6 等以内), 给地球和太阳系视图当真实的星空背景
//
//   node tools/build-star-data.mjs
//
// 来源: Yale Bright Star Catalogue, 5th ed. (Hoffleit & Warren 1991), 公有领域
import { gunzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const URL_BSC5 = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';
const FAINTEST = 6;

const response = await fetch(URL_BSC5);
if (!response.ok) throw new Error(`${URL_BSC5}: ${response.status}`);
const lines = gunzipSync(Buffer.from(await response.arrayBuffer())).toString('latin1').split('\n');

const round = (value, digits) => Number(value.toFixed(digits));
const field = (line, from, to) => line.slice(from - 1, to).trim(); // 字节位置照抄星表说明, 从 1 数起

const stars = [];
for (const line of lines) {
  const magnitude = field(line, 103, 107);
  if (!field(line, 76, 77) || !magnitude || Number(magnitude) > FAINTEST) continue; // 14 个条目是新星或误录, 没有坐标
  const ra = 15 * (Number(field(line, 76, 77)) + Number(field(line, 78, 79)) / 60 + Number(field(line, 80, 83)) / 3600);
  const dec = (Number(field(line, 85, 86)) + Number(field(line, 87, 88)) / 60 + Number(field(line, 89, 90)) / 3600) * (line[83] === '-' ? -1 : 1);
  stars.push([round(ra, 2), round(dec, 2), round(Number(magnitude), 2), round(Number(field(line, 110, 114) || 0.6), 2)]);
}
stars.sort((a, b) => a[2] - b[2]); // 亮的在前

writeFileSync(new URL('../data/stars.json', import.meta.url),
  `{"source":"Yale Bright Star Catalogue, 5th ed.","columns":["ra","dec","magnitude","b-v"],"stars":[\n${stars.map((star) => JSON.stringify(star)).join(',\n')}\n]}\n`);
console.log(`${stars.length} 颗恒星, 最亮的三颗:`, stars.slice(0, 3));

// 银河系的球状星团: data/globulars.json
//
//   node tools/build-globulars.mjs
//
// 星表: Harris 1996 (VizieR VII/202)。每个星团三个数: 银经 × 100, 银纬 × 100, 离太阳多少光年 ÷ 100
import { writeFileSync } from 'node:fs';

const response = await fetch(`https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?${new URLSearchParams({ '-source': 'VII/202/catalog', '-out': 'GLON,GLAT,Rsun', '-out.max': '500' })}`);
if (!response.ok) throw new Error(`VII/202: ${response.status}`);
const rows = (await response.text()).split('\n').map((line) => line.split('\t').map((cell) => cell.trim())).filter((cells) => cells.length === 3 && cells.every((cell) => /^[+-]?\d/.test(cell)));
if (rows.length < 130) throw new Error(`只拿到 ${rows.length} 个`);
writeFileSync(new URL('../data/globulars.json', import.meta.url), JSON.stringify({
  source: 'Harris 1996, VizieR VII/202', columns: 'galactic longitude*100, latitude*100, distance from the Sun in 100 light-years',
  count: rows.length, rows: rows.flatMap(([l, b, kpc]) => [Math.round(l * 100), Math.round(b * 100), Math.round(kpc * 32.6156)]),
}));
console.log(rows.length, '个球状星团, 最远', Math.max(...rows.map(([, , kpc]) => Number(kpc))), '千秒差距');

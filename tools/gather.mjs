// 消除“上帝之指”: 星系在星系团里各有各的运动, 直接用红移换算距离, 每个团都会变成一根指着我们的长针。
// 把同一团的成员在视线方向上收拢, 让纵向的散布与横向一样
import { equatorialToCartesian } from '../js/astro.js';

const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;

/** members: 同一团的 [{ ra, dec, d }], 直接改 d。centre: 这个团有实测距离时用它 */
export function collapse(members, centre) {
  const distance = mean(members.map(({ d }) => d));
  const toward = members.map(({ ra, dec }) => equatorialToCartesian(ra, dec));
  const middle = ['x', 'y', 'z'].map((axis) => mean(toward.map((p) => p[axis])));
  const across = Math.sqrt(mean(toward.map((p) => (p.x - middle[0]) ** 2 + (p.y - middle[1]) ** 2 + (p.z - middle[2]) ** 2)) / 2) * distance;
  const along = Math.sqrt(mean(members.map(({ d }) => (d - distance) ** 2))) || 1;
  const to = centre ?? distance;
  for (const galaxy of members) galaxy.d = to + (galaxy.d - distance) * Math.min(1, across / along) * (to / distance);
}

/** 没有现成名单时自己找: 横向不超过 across、纵向不超过 along (百万秒差距) 就算一伙, 一个连一个 */
export function friends(galaxies, across = 0.8, along = 9) {
  const at = galaxies.map(({ ra, dec, d }) => equatorialToCartesian(ra, dec, d));
  const key = (i, j, k) => (i + 1024) * 4194304 + (j + 1024) * 2048 + (k + 1024);
  const cell = (value) => Math.floor(value / along);
  const grid = new Map();
  at.forEach((p, i) => { const k = key(cell(p.x), cell(p.y), cell(p.z)); if (grid.has(k)) grid.get(k).push(i); else grid.set(k, [i]); });
  const seen = new Uint8Array(galaxies.length), groups = [];
  for (let first = 0; first < galaxies.length; first++) {
    if (seen[first]) continue;
    seen[first] = 1;
    const group = [first];
    for (let head = 0; head < group.length; head++) {
      const a = at[group[head]], da = galaxies[group[head]].d;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
        for (const other of grid.get(key(cell(a.x) + i, cell(a.y) + j, cell(a.z) + k)) || []) {
          if (seen[other]) continue;
          const b = at[other], db = galaxies[other].d, gap = Math.abs(da - db);
          if (gap > along) continue;
          const wide = Math.hypot(a.x / da - b.x / db, a.y / da - b.y / db, a.z / da - b.z / db) * (da + db) / 2;
          if (wide < across) { seen[other] = 1; group.push(other); }
        }
      }
    }
    if (group.length > 2) groups.push(group.map((i) => galaxies[i]));
  }
  return groups;
}

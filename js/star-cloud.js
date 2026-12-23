// 没有照片的小星系: 一颗颗恒星点出来。总体的大小、扁度、朝向、亮度都是实测的, 单颗星的位置是随机的
import { discBasis } from './astro.js';
import { dots, fromSky } from './view-kit.js';

const { THREE } = window;
const OLD = [[1, 0.85, 0.63], [1, 0.92, 0.78], [1, 0.76, 0.52]];         // 矮椭球星系里全是老年恒星
const YOUNG = [[0.68, 0.8, 1], [0.86, 0.91, 1], [1, 0.9, 0.74], [1, 0.55, 0.66]]; // 不规则星系还在造星: 蓝色的新星, 粉色的星云

export function starCloud({ ra, dec, pa, flat, mag, type }, half, at) {
  const suns = 10 ** (0.4 * (4.83 - (mag ?? -8)));
  const count = Math.round(Math.min(3200, Math.max(90, 620 * (Math.log10(suns) - 2.4))));
  const young = /Irr/.test(type);
  const { u, v, normal } = discBasis(ra, dec, pa ?? 0, 0);
  const long = fromSky(u), short = fromSky(v).multiplyScalar(1 - (flat ?? 0.2)), deep = fromSky(normal).multiplyScalar(1 - (flat ?? 0.2) * 0.7);
  let seed = Math.round((ra + 400) * 7919 + dec * 104729) >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  const cloud = dots(count, { min: 0.7, max: 3, depth: false });
  const point = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const r = Math.min(4.5, 1 / Math.sqrt(Math.max(0.02, random()) ** (-2 / 3) - 1 + 1e-6)) * half; // Plummer 分布: 投影后一半的星在 half 以内
    const z = random() * 2 - 1, turn = random() * Math.PI * 2, flatRadius = Math.sqrt(1 - z * z);
    point.set(0, 0, 0).addScaledVector(long, r * flatRadius * Math.cos(turn)).addScaledVector(short, r * flatRadius * Math.sin(turn)).addScaledVector(deep, r * z);
    const bright = random() ** 9; // 绝大多数很暗, 只有几颗红巨星显眼
    const palette = young ? YOUNG : OLD;
    cloud.set(i, point, palette[Math.floor(random() ** 2.2 * palette.length)], 0.9 + 1.6 * bright, 0.2 + 0.7 * bright + 0.16 * random());
  }
  cloud.changed();
  cloud.position.copy(at);
  // 远看时几千颗星挤在一小块里, 会糊成一个亮斑: 越小画得越淡
  const fade = cloud.fade;
  cloud.show = (value, across) => fade(value * Math.min(1, Math.max(0.16, across / 260)));
  return cloud;
}

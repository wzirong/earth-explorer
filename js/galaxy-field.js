// 真实的星系分布。银河系视图拿它当背景, 更大的几个尺度直接飞到它们中间去
import { equatorialToCartesian } from './astro.js';
import { LIGHT_YEAR } from './scales.js';
import { loadJson } from './space-view.js';
import { dots, fromSky } from './view-kit.js';

export const MPC = 3.26156e6 * LIGHT_YEAR; // 米
export const PER_GLY = 306.601; // 10 亿光年 = 306.6 百万秒差距

/** 本星系群往外的四个视图都以 1 百万秒差距为单位、用同一套方向。每个最远退到这里, 下一个就从这里接手 */
export const REACH = { localgroup: 12, virgo: 110, laniakea: 900, observable: 90000 };

/** 约两万个星系 (2MASS 红移巡天, 近处补上矮星系, 见 tools/build-galaxies.mjs), 由近到远排列。at(i): 赤道直角坐标, 百万秒差距; crowding(i): 周围有多挤, 0 (空旷) – 1 (最挤); ours(i): 引力是不是把它带向巨引源, 即属于拉尼亚凯亚 (tools/build-flows.py) */
export async function loadGalaxies() {
  const { count, xyz, crowding, laniakea } = await loadJson('data/galaxies.json');
  return {
    count,
    at: (i) => ({ x: xyz[i * 3] / 100, y: xyz[i * 3 + 1] / 100, z: xyz[i * 3 + 2] / 100 }),
    crowding: (i) => Number(crowding[i]) / 9,
    ours: (i) => laniakea[i] === '1',
  };
}

const SPARSE = [0.42, 0.55, 0.82], MIDDLE = [0.72, 0.8, 0.95], DENSE = [1, 0.9, 0.72];
/** 越挤越亮、越暖: 星系团和连接它们的长条自己就显出来了 */
export function crowdColour(value) {
  const [from, to, t] = value < 0.5 ? [SPARSE, MIDDLE, value * 2] : [MIDDLE, DENSE, value * 2 - 1];
  return from.map((channel, i) => channel + (to[i] - channel) * t);
}
export const crowdAlpha = (value) => 0.3 + 0.65 * value ** 1.4;

/**
 * 一片星系, 1 单位 = 1 百万秒差距。只画离我们 [from, to) 的。
 * 默认跳过本星系群附近的: 那么近, 用退行速度算距离不准, 而且它们在本星系群里已经画过了
 */
export function galaxyDots(galaxies, { from = 3.2, to = Infinity, paint = null } = {}) {
  const chosen = [];
  for (let i = 0; i < galaxies.count; i++) {
    const at = galaxies.at(i), away = Math.hypot(at.x, at.y, at.z);
    if (away >= from && away < to) chosen.push([at, galaxies.crowding(i), i]);
  }
  const field = dots(chosen.length, { world: true, min: 1.1, max: 3.6, depth: false });
  chosen.forEach(([at, crowd, index], i) => {
    const [colour, alpha] = paint ? paint(at, crowd, index) : [crowdColour(crowd), crowdAlpha(crowd)];
    field.set(i, fromSky(at), colour, 0.11 + 0.05 * crowd, alpha);
  });
  field.changed();
  return field;
}

/** 中心附近 radius 百万秒差距以内的星系 */
export function within(galaxies, centre, radius) {
  const found = [];
  for (let i = 0; i < galaxies.count; i++) { const at = fromSky(galaxies.at(i)); if (at.distanceTo(centre) < radius) found.push(at); }
  return found;
}

/**
 * 选中一群星系时把成员点亮, 其余压暗。members: { 条目 id: () => 成员的位置 }。
 * 返回 { focus(条目或 null), step(dt) → 变了没有, dim: 其余该乘上的亮度 }
 */
export function spotlight(scene, members, { colour = '#fff3d6', size = 4.6 } = {}) {
  const lit = new Map();
  let current = null, level = 0;
  return {
    focus(item) { current = members[item?.id] ? item.id : null; },
    step(dt) {
      let moving = false;
      level = 0;
      if (current && !lit.has(current)) {
        const positions = members[current]();
        const marks = dots(positions.length, { depth: false });
        positions.forEach((at, i) => marks.set(i, at, colour, size, 0.95));
        marks.renderOrder = 2;
        scene.add(marks);
        lit.set(current, { marks, shown: 0 });
      }
      for (const [id, group] of lit) {
        const target = id === current ? 1 : 0;
        if (Math.abs(target - group.shown) > 0.002) { group.shown += (target - group.shown) * (1 - Math.exp(-dt * 4)); moving = true; } else group.shown = target;
        group.marks.fade(group.shown);
        level = Math.max(level, group.shown);
      }
      return moving;
    },
    get dim() { return 1 - 0.55 * level; },
  };
}

/** “我们”所在的那一团是金色, 外面的邻居是暗蓝灰色 */
export const OURS = '#ffd58a', OTHERS = '#7090cc';
export const membership = (inside) => (at, crowd, i) => (inside(at, i) ? [[1, 0.76 + 0.14 * crowd, 0.42 + 0.3 * crowd], 0.4 + 0.6 * crowd] : [[0.44, 0.56, 0.8], 0.24 + 0.4 * crowd]);

/**
 * DESI 巡天的一片切片 (tools/build-desi.py), 由近到远排好。有一兆多, 晚一点来不要紧
 * → { count, at(i): { ra, dec, d (百万秒差距), kind: 0 亮星系 1 发红的大星系 2 正在造星的 3 类星体, crowd: 0–1 } }
 */
export async function loadDesi() {
  const response = await fetch('data/desi.bin');
  if (!response.ok) throw new Error(`desi.bin ${response.status}`);
  const bytes = new DataView(await response.arrayBuffer());
  return {
    count: bytes.byteLength / 7,
    at(i) {
      const tag = bytes.getUint8(i * 7 + 6);
      return { ra: bytes.getUint16(i * 7, true) / 65536 * 360, dec: bytes.getUint16(i * 7 + 2, true) / 65535 * 20 - 10, d: bytes.getUint16(i * 7 + 4, true) / 5, kind: tag >> 4, crowd: (tag & 15) / 9 };
    },
  };
}

/** 更远的: 史隆巡天的星系、星系团, 再远是类星体 */
export async function loadDeepSky() {
  const [deep, quasars] = await Promise.all([loadJson('data/deep_sky.json'), loadJson('data/quasars.json')]);
  const unpack = ({ count, rows }, toMpc) => Array.from({ length: count }, (_, i) => {
    const d = rows[i * 3 + 2] * toMpc;
    return { d, at: fromSky(equatorialToCartesian(rows[i * 3] / 100, rows[i * 3 + 1] / 100, d)) };
  });
  return {
    galaxies: unpack(deep.galaxies, 0.1).map((galaxy, i) => ({ ...galaxy, crowd: Number(deep.galaxies.crowding[i]) / 9 })),
    clusters: unpack(deep.clusters, 0.1), quasars: unpack(quasars, PER_GLY / 100), bursts: deep.bursts,
  };
}

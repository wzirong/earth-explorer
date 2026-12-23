// 天体的贴图什么时候换大图、什么时候收回: 远看用小图, 近了换大图, 走远了把显存还回去
import { dropMap, loadMap } from './maps.js';

const FOLDER = 'textures/planets/';
const RETRY_MS = 20000;
// 大约占多少显存, MB
const COST = { small: 1, map: 43, relief: 21, layers: 32, fine: 171 };

/**
 * 纯函数: 一个天体在屏幕上有 across 个物理像素宽时, 该穿哪几张
 * has: { relief, layers, fine } 有没有这几张
 */
export function outfit(across, has = {}, coarse = false) {
  if (across < 3) return [];
  if (across < 130) return ['small'];
  return ['small', 'map', ...(has.relief ? ['relief'] : []), ...(has.layers ? ['layers'] : []), ...(has.fine && !coarse && across > 1500 ? ['fine'] : [])];
}

/** coarse: 手机, 显存小。onChange: 有贴图到了, 该重画了 */
export function createWardrobe({ coarse = false, onChange }) {
  const budget = coarse ? 230 : 800;
  const worn = new Map(); // “天体 哪张” → { texture, seen, failed }
  const file = (id, name) => `${FOLDER}${id}${{ small: '-small', map: '', relief: '-relief', layers: '-layers', fine: '-8k' }[name]}.webp`;

  /** 有几张用几张里最细的 */
  function show(body, name) {
    if (name === 'relief' || name === 'layers') { body.globe.wear(name, worn.get(`${body.id} ${name}`)?.texture); return; }
    const best = ['fine', 'map', 'small'].map((each) => worn.get(`${body.id} ${each}`)?.texture).find(Boolean);
    body.globe.wear('map', best);
  }

  async function fetchOne(body, name) {
    const key = `${body.id} ${name}`;
    const entry = { texture: null, seen: performance.now(), failed: 0, body, name };
    worn.set(key, entry);
    try {
      const texture = await loadMap(file(body.id, name), { data: name === 'relief' || name === 'layers' });
      if (worn.get(key) !== entry) { dropMap(texture); return; } // 等的时候已经收回了
      entry.texture = texture;
      show(body, name);
      onChange();
    } catch (error) {
      console.warn(error);
      entry.failed = performance.now();
    }
  }

  function takeOff(key) {
    const { texture, body, name } = worn.get(key);
    worn.delete(key);
    show(body, name);
    dropMap(texture);
  }

  return {
    /** 每次绘制前调用。across: 在屏幕上有多少物理像素宽 */
    dress(body, across) {
      const now = performance.now();
      for (const name of outfit(across, body.has, coarse)) {
        const entry = worn.get(`${body.id} ${name}`);
        if (entry) entry.seen = now;
        if (!entry || (entry.failed && now - entry.failed > RETRY_MS)) fetchOne(body, name);
      }
      let total = 0;
      for (const { name } of worn.values()) total += COST[name];
      if (total <= budget) return;
      const idle = [...worn].filter(([, { seen, texture }]) => texture && now - seen > 1500).sort(([, a], [, b]) => a.seen - b.seen);
      while (total > budget && idle.length) { const [key, { name }] = idle.shift(); total -= COST[name]; takeOff(key); }
    },
    /** 显存被系统收回又还回来以后, 全部重新下载 */
    reset() { for (const key of [...worn.keys()]) takeOff(key); },
    get size() { return worn.size; },
  };
}

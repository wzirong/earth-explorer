// 搜索: 城市、行星、星系、大尺度结构放在同一个索引里。纯函数, 由 test/search.test.js 覆盖

/** 去掉声调、大小写、空格和连字符: “São Paulo” 和 “saopaulo” 视为同一个词 */
export const normalize = (text) => String(text || '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[\s'’·.\-–—()（）]/g, '');

const isHan = (text) => /[\u4e00-\u9fff]/.test(text);

/**
 * entries: [{ label, hint, kind, keys: [可被搜到的写法], weight: 0–1, … }]
 * weight 是知名度, 例如按人口: 输入 “bei” 时北京要排在贝拉前面
 */
export function buildIndex(entries) {
  return entries.map((entry) => ({ entry, keys: [...new Set(entry.keys.map(normalize).filter(Boolean))] }));
}

function score(keys, query, weight) {
  let best = 0;
  for (const key of keys) {
    if (key === query) return 200 + weight;
    if (key.startsWith(query)) best = Math.max(best, 100 + 40 * weight - Math.min(10, (key.length - query.length) / 2));
    // 拉丁字母只输入一两个时, 包含匹配噪音太大
    else if ((isHan(query) || query.length >= 3) && key.includes(query)) best = Math.max(best, 40 * weight + 1);
  }
  return best;
}

export function search(index, text, limit = 8) {
  const query = normalize(text);
  if (!query) return [];
  return index
    .map(({ entry, keys }) => ({ entry, score: score(keys, query, entry.weight || 0) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((hit) => hit.entry);
}

/** 人口 → 知名度: 一万人约 0.5, 三千万人约 1 */
export const cityWeight = (population) => Math.min(1, Math.log10(Math.max(1e3, population)) / 7.5);

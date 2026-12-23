// 地址栏 ↔ 画面状态。纯函数, 由 test/url-state.test.js 覆盖
import { EARTH_HEIGHT } from './globe-handover.js';
import { scaleById } from './scales.js';

const REGION_ALIASES = {
  全部: 'all', 亚洲: 'asia', 欧洲: 'europe', 北美洲: 'namerica', 南美洲: 'samerica', 非洲: 'africa', 大洋洲: 'oceania', 中国: 'china',
};
const REGION_IDS = new Set(Object.values(REGION_ALIASES));

function parseView(text) {
  if (!text) return {};
  const region = REGION_ALIASES[text] || text.toLowerCase();
  if (REGION_IDS.has(region)) return { region };
  const [lat, lon, height] = text.split(',').map((part) => (part.trim() ? Number(part) : NaN));
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 360)) return {};
  const sensible = Number.isFinite(height) && height > 0 ? height : 5e6;
  return { camera: { lat, lon, height: Math.max(EARTH_HEIGHT.min, Math.min(EARTH_HEIGHT.max, sensible)) } };
}

/** 地址里的查询串 → 状态。2025 年的旧参数 (solar=1、galaxy=1、view=china …) 继续有效 */
export function parseState(query) {
  const q = new URLSearchParams(query);
  const lighting = q.get('lighting') === null ? null : q.get('lighting') !== '0';
  if (q.get('solar')) return { scale: 'solar', focus: q.get('solarFocus')?.toLowerCase() || null, back: Boolean(q.get('clickEarth')), lighting };
  if (q.get('galaxy')) return { scale: 'galaxy', focus: q.get('panel') || null, back: q.get('back') === '1', lighting };
  const scale = scaleById(q.get('scale'))?.id || 'earth';
  return {
    scale, focus: q.get('focus') || null, back: false, lighting,
    ...(scale === 'earth' ? { ...parseView(q.get('view')), layer: q.get('layer') || null } : {}),
  };
}

const short = (value, digits) => String(Number(value.toFixed(digits)));

/** 状态 → 查询串, 默认画面写成空串, 地址保持干净 */
export function formatState({ scale, focus, camera, region, layer, lighting }) {
  const parts = [];
  const add = (key, value) => value != null && value !== '' && parts.push(`${key}=${encodeURIComponent(value).replace(/%2C/g, ',')}`);
  if (scale !== 'earth') add('scale', scale);
  if (scale === 'earth') {
    if (camera) add('view', `${short(camera.lat, 2)},${short(camera.lon, 2)},${Number(camera.height.toPrecision(3))}`);
    else if (region && region !== 'all') add('view', region);
    if (layer && layer !== 'blueMarble') add('layer', layer);
    if (lighting === false) add('lighting', '0');
  }
  add('focus', focus);
  return parts.length ? `?${parts.join('&')}` : '';
}

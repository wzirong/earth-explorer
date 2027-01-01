'use strict';
// 桌面版怎么把页面文件交给窗口: 纯函数, 不依赖 Electron, 由 test/desktop.test.js 覆盖

const path = require('path');

const ORIGIN = 'app://earth-explorer';

// 页面只能读到网页自己的文件; main.js / package.json / node_modules 等一律当作不存在
const PUBLIC_DIRS = new Set(['cesium', 'css', 'data', 'js', 'models', 'textures']);
const PUBLIC_ROOT_FILES = /^(?:[\w-]+\.html|three\.min\.js|favicon\.png)$/;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
};

/**
 * 每个页面的安全策略。能连的外网只有这几家: NASA GIBS 和 EOX (卫星影像)、AWS 公开数据 (地形)、citycost.cn (生活成本)、NOAA (太阳黑子)。
 * Cesium 自带的代码启动时要把字符串当代码执行, 只给用到它的两个页面 (地球、地球广场) 开这个口子
 */
const contentSecurityPolicy = (file) => [
  "default-src 'self'",
  `script-src 'self' blob: 'wasm-unsafe-eval'${['index.html', 'meet.html'].includes(path.basename(file)) ? " 'unsafe-eval'" : ''}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at https://elevation-tiles-prod.s3.amazonaws.com",
  "connect-src 'self' data: blob: https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at https://elevation-tiles-prod.s3.amazonaws.com https://citycost.cn https://services.swpc.noaa.gov",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** app:// 地址 → 磁盘上的绝对路径; 不该给页面看的返回 null */
function resolveAsset(root, requestUrl) {
  let pathname;
  try {
    const url = new URL(requestUrl);
    if (`${url.protocol}//${url.host}` !== ORIGIN) return null;
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (/[\0\\]/.test(pathname)) return null;

  const segments = path.posix.normalize(pathname).split('/').filter(Boolean);
  if (segments.length === 0) segments.push('index.html');
  if (segments.some((segment) => segment.startsWith('.'))) return null;

  const allowed = segments.length === 1
    ? PUBLIC_ROOT_FILES.test(segments[0])
    : PUBLIC_DIRS.has(segments[0]);
  return allowed ? path.join(root, ...segments) : null;
}

function contentType(file) {
  return CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

/** 交给系统浏览器打开的链接: 只认普通网页地址 */
function isExternalWebLink(link) {
  try {
    const { protocol } = new URL(link);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

// 启动时直达某个画面, 例如 EARTH_VIEW=china npm start
const ENV_TO_PARAM = [
  ['EARTH_SCALE', 'scale'],
  ['EARTH_FOCUS', 'focus'],
  ['EARTH_VIEW', 'view'],
  ['EARTH_SOLAR', 'solar', '1'],
  ['EARTH_SOLAR_FOCUS', 'solarFocus'],
  ['EARTH_SOLAR_CLICK_EARTH', 'clickEarth', '1'],
  ['EARTH_LIGHTING', 'lighting', '1'],
  ['EARTH_GALAXY', 'galaxy', '1'],
  ['EARTH_PANEL', 'panel'],
  ['EARTH_BACK', 'back', '1'],
];

function startUrl(env) {
  const params = new URLSearchParams();
  for (const [name, param, fixed] of ENV_TO_PARAM) {
    if (env[name]) params.set(param, fixed || env[name]);
  }
  const query = params.toString();
  return `${ORIGIN}/${query ? `?${query}` : ''}`;
}

module.exports = {
  ORIGIN, contentSecurityPolicy, resolveAsset, contentType, isExternalWebLink, startUrl,
};

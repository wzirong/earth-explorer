// 真实的山: AWS 公开的全球高程瓦片 (Terrain Tiles, 由 SRTM、GMTED2010、ETOPO1 等合成), 交给 Cesium 当地形
//
// 高程瓦片是墨卡托投影的 PNG, 红绿蓝三个数拼出一个高度; Cesium 的地形按经纬度分块。
// 第 L 级的经纬度块正好占第 L 级墨卡托瓦片的半个宽度, 上下最多跨两三张

const TILES = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium';
const FLAT = 5;      // 比这一级粗的地方当作平的: 那么远看不出山, 也不必下载
const DEEPEST = 13;  // 再细就用这一级的放大, 一格约 19 米
const SIDE = 256;    // 一张瓦片的边长, 像素
const GRID = 65;     // 一块地形取多少 × 多少个点
const KEEP = 140;    // 留着多少张解好的瓦片, 每张 128 KB

/** 红绿蓝 → 高度 (米), 海面以下都算 0 */
export function decodeHeights(rgba) {
  const heights = new Int16Array(rgba.length / 4);
  for (let i = 0, k = 0; i < rgba.length; i += 4, k++) heights[k] = Math.max(0, rgba[i] * 256 + rgba[i + 1] + rgba[i + 2] / 256 - 32768);
  return heights;
}

/** 纬度 (度) → 墨卡托投影里从北往南的比例, 0–1 */
export function mercatorY(lat) {
  const limited = Math.max(-85.0511, Math.min(85.0511, lat)) * (Math.PI / 180);
  return (1 - Math.asinh(Math.tan(limited)) / Math.PI) / 2;
}

/** 一块经纬度地形要用到哪几张瓦片: 第 level 级的第 x 列 (从西经 180° 数)、第 y 行 (从北极数) */
export function tilesFor(x, y, level) {
  const zoom = Math.min(level, DEEPEST), rows = 2 ** zoom, height = 180 / 2 ** level;
  const north = 90 - y * height, column = Math.floor((x / 2 ** (level + 1)) * rows);
  const row = (lat) => Math.min(rows - 1, Math.floor(mercatorY(lat) * rows));
  const first = row(north), last = row(north - height + 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) => ({ zoom, column, row: first + i }));
}

/**
 * 从瓦片里取出这一块的高度。比 GRID 多取一圈 (算坡度要用), 从西北角外面一格起一行行往南。
 * heightsOf(行号) → 那张瓦片解出来的高度; 伸到瓦片外面的, 顺着边上的坡度往外延
 */
export function resample(x, y, level, heightsOf) {
  const [{ zoom, column }] = tilesFor(x, y, level);
  const rows = 2 ** zoom, height = 180 / 2 ** level, wide = GRID + 2, out = new Float32Array(wide * wide);
  const split = (value) => { const low = Math.max(0, Math.min(SIDE - 2, Math.floor(value))); return [low, value - low]; };
  const across = Array.from({ length: wide }, (_, i) => split((((x + (i - 1) / (GRID - 1)) / 2 ** (level + 1)) * rows - column) * SIDE - 0.5));
  for (let j = 0; j < wide; j++) {
    const inside = Math.max(0, Math.min(GRID - 1, j - 1)); // 挑瓦片时按块里面的那一行算
    const row = Math.min(rows - 1, Math.floor(mercatorY(90 - (y + inside / (GRID - 1)) * height) * rows)), tile = heightsOf(row);
    const [v, fv] = split((mercatorY(90 - (y + (j - 1) / (GRID - 1)) * height) * rows - row) * SIDE - 0.5);
    for (let i = 0; i < wide; i++) {
      const [u, fu] = across[i], k = v * SIDE + u;
      const top = tile[k] + (tile[k + 1] - tile[k]) * fu, bottom = tile[k + SIDE] + (tile[k + SIDE + 1] - tile[k + SIDE]) * fu;
      out[j * wide + i] = Math.max(0, top + (bottom - top) * fv);
    }
  }
  return out;
}

// 每一块的顶点怎么连成三角形、四条边上各是哪些点, 块块都一样
const CELLS = GRID - 1;
const TRIANGLES = new Uint16Array(CELLS * CELLS * 6);
for (let j = 0, k = 0; j < CELLS; j++) {
  for (let i = 0; i < CELLS; i++, k += 6) {
    const nw = j * GRID + i, sw = nw + GRID;
    TRIANGLES.set([nw, sw, sw + 1, nw, sw + 1, nw + 1], k);
  }
}
const edge = (at) => Array.from({ length: GRID }, (_, i) => at(i));
const EDGES = { westIndices: edge((i) => i * GRID), eastIndices: edge((i) => i * GRID + CELLS), northIndices: edge((i) => i), southIndices: edge((i) => CELLS * GRID + i) };

/**
 * 一块地形的网格: 横竖位置和高度各占 15 位, 法线压成两个字节 (八面体编码)。
 * heights: resample 的结果。返回 Cesium.QuantizedMeshTerrainData 要的那几个数组
 */
export function meshFrom(heights, x, y, level) {
  const wide = GRID + 2, count = GRID * GRID, size = 180 / 2 ** level, RAD = Math.PI / 180;
  let low = Infinity, high = -Infinity;
  for (let j = 1; j <= GRID; j++) for (let i = 1; i <= GRID; i++) { const h = heights[j * wide + i]; if (h < low) low = h; if (h > high) high = h; }
  const room = Math.max(1, high - low), vertices = new Uint16Array(count * 3), normals = new Uint8Array(count * 2);
  const step = (size / CELLS) * RAD * 6371000; // 相邻两点南北相距多少米
  const columns = Array.from({ length: GRID }, (_, i) => { const lon = (-180 + (x + i / CELLS) * size) * RAD; return [Math.cos(lon), Math.sin(lon)]; });
  for (let j = 0, k = 0; j < GRID; j++) {
    const lat = (90 - (y + j / CELLS) * size) * RAD, sin = Math.sin(lat), cos = Math.cos(lat);
    for (let i = 0; i < GRID; i++, k++) {
      const at = (j + 1) * wide + i + 1, [cosLon, sinLon] = columns[i];
      vertices[k] = Math.round((i / CELLS) * 32767);
      vertices[count + k] = Math.round((1 - j / CELLS) * 32767);
      vertices[count * 2 + k] = Math.round(((heights[at] - low) / room) * 32767);
      const east = (heights[at - 1] - heights[at + 1]) / (2 * step * Math.max(0.02, cos)), north = (heights[at + wide] - heights[at - wide]) / (2 * step);
      const flat = cos - sin * north; // 法线 = 头顶 + 东 × east + 北 × north
      const nx = flat * cosLon - sinLon * east, ny = flat * sinLon + cosLon * east, nz = sin + cos * north;
      const sum = Math.abs(nx) + Math.abs(ny) + Math.abs(nz);
      let u = nx / sum, v = ny / sum;
      if (nz < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
      normals[k * 2] = Math.round((u * 0.5 + 0.5) * 255);
      normals[k * 2 + 1] = Math.round((v * 0.5 + 0.5) * 255);
    }
  }
  return { low, high: low + room, vertices, normals };
}

/** 有的浏览器为了防止被识别, 会往读出来的像素里掺噪声。掺了就不能用: 差一级红色就是 256 米高的刺 */
function readsPixelsExactly(context) {
  const probe = [131, 77, 201, 255];
  context.putImageData(new ImageData(new Uint8ClampedArray(Array.from({ length: 64 }, () => probe).flat()), 8, 8), 0, 0);
  return context.getImageData(0, 0, 8, 8).data.every((value, i) => value === probe[i % 4]);
}

/**
 * 山坡的明暗: 在影像上面叠一层黑, 越背着光越浓。
 * light、up: 光的方向、头顶的方向 (镜头坐标); strength: 0 就是不叠
 */
export function createHillshade() {
  const { Cesium } = window;
  return new Cesium.Material({
    fabric: {
      type: 'Hillshade', uniforms: { light: new Cesium.Cartesian3(0, 0, 1), up: new Cesium.Cartesian3(0, 0, 1), strength: 0 },
      source: `
        czm_material czm_getMaterial(czm_materialInput materialInput) {
          czm_material material = czm_getDefaultMaterial(materialInput);
          vec3 facing = materialInput.tangentToEyeMatrix[2]; // 就是地面的法线。直接写它的名字, Cesium 会因为地形自称没有法线而不用这份材质
          float shade = max(0.0, dot(facing, light)) / max(0.2, dot(up, light));
          material.diffuse = vec3(0.0);
          material.alpha = strength * clamp(1.0 - 0.86 * shade, 0.0, 0.9); // 平地也压暗一点, 迎着光的雪坡才亮得出来
          return material;
        }`,
    },
  });
}

export function createTerrain() {
  const { Cesium } = window;
  const { WGS84 } = Cesium.Ellipsoid;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const usable = readsPixelsExactly(context);
  const cache = new Map(); // “级/列/行” → Promise<Int16Array>
  const flat = new Float32Array((GRID + 2) ** 2);

  function load({ zoom, column, row }) {
    const key = `${zoom}/${column}/${row}`;
    const known = cache.get(key);
    if (known) { cache.delete(key); cache.set(key, known); return known; } // 挪到最后, 表示刚用过
    const picture = new Cesium.Resource({
      url: `${TILES}/${key}.png`, request: new Cesium.Request({ throttle: true, throttleByServer: true, type: Cesium.RequestType.TERRAIN }),
    }).fetchImage({ preferImageBitmap: true, skipColorSpaceConversion: true });
    if (!picture) return null; // 正在下载的太多了, 过一会儿再来要
    const heights = picture.then((image) => {
      context.drawImage(image, 0, 0);
      image.close?.();
      return decodeHeights(context.getImageData(0, 0, SIDE, SIDE).data);
    });
    heights.catch(() => cache.delete(key));
    cache.set(key, heights);
    if (cache.size > KEEP) cache.delete(cache.keys().next().value);
    return heights;
  }

  const tilingScheme = new Cesium.GeographicTilingScheme();
  const occluder = new Cesium.EllipsoidalOccluder(WGS84);
  function pack(heights, x, y, level) {
    const { low, high, vertices, normals } = meshFrom(heights, x, y, level);
    const rectangle = tilingScheme.tileXYToRectangle(x, y, level);
    const orientedBoundingBox = Cesium.OrientedBoundingBox.fromRectangle(rectangle, low, high, WGS84);
    const boundingSphere = Cesium.BoundingSphere.fromOrientedBoundingBox(orientedBoundingBox);
    const { west, south, east, north } = rectangle, corners = [];
    for (const lon of [west, (west + east) / 2, east]) for (const lat of [south, (south + north) / 2, north]) corners.push(Cesium.Cartesian3.fromRadians(lon, lat, high));
    const skirt = worst / 2 ** level * 5; // 四边垂下去的裙边, 挡住相邻两块粗细不同时露出的缝
    return new Cesium.QuantizedMeshTerrainData({
      quantizedVertices: vertices, indices: TRIANGLES, encodedNormals: normals, minimumHeight: low, maximumHeight: high,
      boundingSphere, orientedBoundingBox, horizonOcclusionPoint: occluder.computeHorizonCullingPoint(boundingSphere.center, corners),
      ...EDGES, westSkirtHeight: skirt, southSkirtHeight: skirt, eastSkirtHeight: skirt, northSkirtHeight: skirt, childTileMask: 15,
    });
  }

  const worst = Cesium.TerrainProvider.getEstimatedLevelZeroGeometricErrorForAHeightmap(WGS84, GRID, 2);
  return {
    tilingScheme, errorEvent: new Cesium.Event(), credit: undefined, availability: undefined, hasWaterMask: false,
    hasVertexNormals: false, // 网格里其实有法线, 只给 createHillshade 用: 说了有, Cesium 就换一套打光, 夜里的城市灯火会没掉
    getLevelMaximumGeometricError: (level) => worst / 2 ** level,
    getTileDataAvailable: () => undefined,
    loadTileDataAvailability: () => undefined,
    requestTileGeometry(x, y, level) {
      if (!usable || level < FLAT) return Promise.resolve(pack(flat, x, y, level));
      const tiles = tilesFor(x, y, level), loads = tiles.map(load);
      if (loads.includes(null)) return undefined;
      return Promise.all(loads).then((heights) => pack(resample(x, y, level, (row) => heights[Math.max(0, Math.min(heights.length - 1, row - tiles[0].row))]), x, y, level));
    },
  };
}

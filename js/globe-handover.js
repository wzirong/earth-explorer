// 地球视图 (Cesium) 与太阳系视图 (three.js) 的交接: 换过去的那一瞬间, 地球一样大、同一面朝着你。
// 纯函数, 由 test/globe-handover.test.js 覆盖

const LONG_SIDE_HALF_FOV = Math.PI / 6; // Cesium 默认视角 60°, 算在画面较长的一边
export const GLOBE_FILL = 0.74;         // 全景时地球占较窄视野的比例
export const EARTH_HEIGHT = { min: 2500, max: 6e7 }; // 地球视图里镜头离地面的范围, 米

/** Cesium 相机竖直方向的半视角 */
export const cesiumHalfFov = (aspect) => (aspect > 1 ? Math.atan(Math.tan(LONG_SIDE_HALF_FOV) / aspect) : LONG_SIDE_HALF_FOV);

/** 距球心 distance 个半径时, 球的视半径占半个画面高的比例 */
export const apparentSize = (distance, halfFov) => Math.tan(Math.asin(Math.min(1, 1 / distance))) / Math.tan(halfFov);

/** 反过来: 想要这么大, 该站在多少个半径以外 */
export const distanceForSize = (size, halfFov) => 1 / Math.sin(Math.atan(size * Math.tan(halfFov)));

/** 地球视图的全景里, 相机离地心多少个地球半径 */
export function homeDistance(aspect) {
  const vertical = cesiumHalfFov(aspect);
  const horizontal = Math.atan(Math.tan(vertical) * aspect);
  return 1 / Math.sin(Math.min(vertical, horizontal) * GLOBE_FILL);
}

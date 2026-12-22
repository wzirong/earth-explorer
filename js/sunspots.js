// 今天太阳上真实的黑子: NOAA 空间天气预报中心每天更新的清单
export const MAX_SPOTS = 24;
export const SPOTS_URL = 'https://services.swpc.noaa.gov/json/solar_regions.json';

/**
 * NOAA 每天发布的活动区清单 → 日面上现有的黑子 [{ region, lat, lon, radius }]。纯函数
 * lon: 卡林顿经度; radius: 半径, 以太阳半径计, 由黑子面积 (日面半球的百万分之几) 算出。没有面积的只是老黑子留下的亮斑
 */
export function todaysSpots(regions) {
  const spotted = (Array.isArray(regions) ? regions : []).filter((region) => region?.area > 0 && Number.isFinite(region.latitude) && Number.isFinite(region.carrington_longitude) && region.observed_date);
  const latest = spotted.map((region) => region.observed_date).sort().at(-1);
  const byRegion = new Map(spotted.filter((region) => region.observed_date === latest).map((region) => [region.region, region]));
  return [...byRegion.values()].map(({ region, latitude, carrington_longitude: lon, area }) => ({ region, lat: latitude, lon, radius: Math.sqrt(2e-6 * area) }))
    .sort((a, b) => b.radius - a.radius).slice(0, MAX_SPOTS);
}

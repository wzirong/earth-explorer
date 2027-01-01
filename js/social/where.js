// 手机和浏览器给的真实定位, 以及“这是哪儿”
import { PLACES } from '../places.js';
import { metresBetween } from './rules.js';

const REASONS = { 1: '你没有允许使用定位', 2: '这台设备暂时测不出位置', 3: '定位花的时间太久了' };

/** 开始跟着设备的定位走。onPoint 每次有新位置就调用; onFail(原因)。返回停止的函数 */
export function followDevice(onPoint, onFail, precise) {
  if (!navigator.geolocation) { onFail('这个浏览器不支持定位'); return () => {}; }
  let got = false;
  const id = navigator.geolocation.watchPosition(({ coords }) => {
    got = true;
    onPoint({ lat: coords.latitude, lon: coords.longitude });
  }, ({ code }) => { if (!got) onFail(REASONS[code] ?? '没有拿到定位'); }, { enableHighAccuracy: precise, maximumAge: 60000, timeout: 15000 });
  return () => navigator.geolocation.clearWatch(id);
}

/** 离这里最近的风景或城市: “富士山”“上海附近”, 茫茫大海上就说经纬度 */
export function nameOf(point, cities) {
  let best = null, least = Infinity;
  for (const { name, at: [lat, lon] } of PLACES) {
    const away = metresBetween(point, { lat, lon });
    if (away < 2.5e4 && away < least) { least = away; best = name; }
  }
  if (best) return best;
  for (const city of cities) {
    if (Math.abs(city.lat - point.lat) > 3) continue;
    const away = metresBetween(point, city);
    if (away < least) { least = away; best = city.zh; }
  }
  if (least < 2e4) return best;
  if (least < 3e5) return `${best}附近`;
  return `${Math.abs(point.lat).toFixed(1)}°${point.lat >= 0 ? 'N' : 'S'} ${Math.abs(point.lon).toFixed(1)}°${point.lon >= 0 ? 'E' : 'W'}`;
}

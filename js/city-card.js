// 城市资料卡的内容
import { formatCount } from './scales.js';
import { sunAltitude } from './earth.js';
import { costFor } from './city-costs.js';
import { referenceLinks } from './card.js';

function daylight(city) {
  const altitude = sunAltitude(city);
  const degrees = `太阳高度 ${Math.round(altitude)}°`.replace('-', '−');
  if (altitude > 0) return `白天，${degrees}`;
  return altitude > -6 ? `晨昏时分，${degrees}` : `夜里，${degrees}`;
}

/** costs 为 null 表示还在加载 */
export function cityCard(city, costs) {
  const cost = costs && costFor(costs, city);
  const latitude = `${Math.abs(city.lat).toFixed(2)}° ${city.lat >= 0 ? 'N' : 'S'}`;
  const longitude = `${Math.abs(city.lon).toFixed(2)}° ${city.lon >= 0 ? 'E' : 'W'}`;
  return {
    title: city.zh,
    subtitle: [city.country, city.en !== city.zh && city.en].filter(Boolean).join(' · '),
    facts: [
      ...(city.pop ? [['人口', `约 ${formatCount(city.pop, '人', 3)}`]] : []),
      ['此刻', daylight(city)],
      ['位置', `${latitude}，${longitude}`],
      ...(cost ? cost.facts : []),
    ],
    note: cost ? `生活成本来自 ${cost.source}` : costs ? '这座城市还没有生活成本数据' : '正在读取生活成本…',
    links: [...referenceLinks(city.zh), ...(cost ? [['citycost.cn', 'https://citycost.cn']] : [])],
  };
}

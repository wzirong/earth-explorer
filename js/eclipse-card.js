// 日食、月食资料卡上写什么
import { shadowPoint } from './moons.js';

const TYPES = {
  solar: {
    total: ['日全食', '月球的影子扫过地球。小黑点里的人看到太阳被整个遮住，白天突然变黑；外面一大圈灰影里的人，看到的是日偏食。'],
    annular: ['日环食', '月球这时离得稍远，影子的尖端够不到地面。正中间的人看到太阳剩下一圈金边，外面一大圈灰影里是日偏食。'],
    partial: ['日偏食', '影子的中心从地球旁边擦过去了，只有靠近极地的一片地方能看到太阳缺了一块。'],
  },
  lunar: {
    total: ['月全食', '整个月球钻进了地球的影子。它没有完全变黑，而是暗红色：那是此刻地球上所有日出和日落的光，被大气折过来照在月面上。'],
    partial: ['月偏食', '只有一部分月球钻进了地球的影子。影子的边缘是圆的，古希腊人就是靠它断定大地是个球。'],
  },
};
const degrees = (value, plus, minus) => `${value >= 0 ? plus : minus} ${Math.abs(value).toFixed(1)}°`;

/** eclipse: moons.js 的 nextEclipse 返回的 { kind, type, at } */
export function eclipseCard({ kind, type, at }) {
  const [name, text] = TYPES[kind][type];
  const day = at.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  const place = kind === 'solar' ? shadowPoint(at) : null;
  return {
    title: name, subtitle: day, text,
    facts: [
      ['食甚', `${at.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}（你的时间）`],
      ...(place ? [['影子正中', `${degrees(place.lat, '北纬', '南纬')}，${degrees(place.lon, '东经', '西经')}`]] : []),
      ...(kind === 'lunar' ? [['哪里能看到', '当时在夜里的半个地球']] : []),
    ],
  };
}

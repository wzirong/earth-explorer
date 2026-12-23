// 宇宙标尺: 从地球到可观测宇宙的对数刻度, 每上一格大 10 倍, 指针跟着当前视野走。
// 桌面上贴在左边; 手机上收成底部一条, 点名字展开
import { h } from './dom.js';
import { RULER, RULER_MARKS, SCALES, formatLength, neighbour, rulerPosition } from './scales.js';

const LABEL_GAP = 25; // 相邻标签至少隔这么多像素

/** 真实位置 → 不互相压住的标签位置 (像素, 从下往上), 只在挤的地方错开 */
export function spreadLabels(positions, height, gap = LABEL_GAP) {
  const at = positions.map((p) => p * height);
  for (let i = at.length - 2; i >= 0; i--) at[i] = Math.min(at[i], at[i + 1] - gap); // 从最大的往下推
  const push = Math.max(0, -at[0]);
  if (push) for (let i = 0; i < at.length; i++) at[i] = Math.max(at[i], i ? at[i - 1] + gap : 0);
  return at;
}

export function createRuler(root, onGo) {
  let current = SCALES[0].id;
  const at = (p) => ({ '--p': p.toFixed(4) });
  const stopPositions = SCALES.map((scale) => rulerPosition(scale.size));

  const ticks = [];
  for (let decade = Math.ceil(RULER.min); decade <= RULER.max; decade++) {
    ticks.push(h('i', { class: decade % 3 ? 'tick' : 'tick major', style: at(rulerPosition(10 ** decade)) }));
  }
  const marks = RULER_MARKS.map(({ size, label }) => h('span', { class: 'mark', style: at(rulerPosition(size)) }, label));
  const pins = SCALES.map((scale, i) => h('i', { class: 'pin', style: at(stopPositions[i]) }));
  const go = (id) => { root.classList.remove('open'); onGo(id); };
  const stops = SCALES.map((scale) => h('button', {
    class: 'stop', type: 'button', title: scale.sizeText, onclick: () => go(scale.id),
  }, h('b', {}, scale.name), h('span', {}, formatLength(scale.size))));
  const needle = h('div', { class: 'needle', style: at(0) });
  const track = h('div', { class: 'track' }, ticks, marks, pins, stops, needle);

  const step = (direction, label, glyph) => h('button', {
    class: 'step', type: 'button', 'aria-label': label, onclick: () => {
      const next = neighbour(current, direction);
      if (next) go(next.id);
    },
  }, glyph);
  const stepIn = step(-1, '去更小的尺度', '－');
  const stepOut = step(1, '去更大的尺度', '＋');
  const name = h('b');
  const fov = h('span');
  const toggle = h('button', {
    class: 'now', type: 'button', 'aria-label': '选择尺度', onclick: () => root.classList.toggle('open'),
  }, name, fov);

  root.append(track, h('div', { class: 'bar' }, stepIn, toggle, stepOut));

  function layout() {
    const height = track.clientHeight;
    const labels = spreadLabels(stopPositions, height);
    labels.forEach((y, i) => { stops[i].style.bottom = `${y}px`; });
    // 刻度文字让着尺度名
    RULER_MARKS.forEach(({ size }, i) => { marks[i].hidden = labels.some((y) => Math.abs(y - rulerPosition(size) * height) < 20); });
  }
  new ResizeObserver(layout).observe(track);

  return {
    setScale(id) {
      current = id;
      SCALES.forEach((scale, i) => {
        const active = scale.id === id;
        stops[i].classList.toggle('active', active);
        pins[i].classList.toggle('active', active);
        if (active) stops[i].setAttribute('aria-current', 'true'); else stops[i].removeAttribute('aria-current');
        if (active) name.textContent = scale.name;
      });
      stepOut.disabled = !neighbour(id, 1);
      stepIn.disabled = !neighbour(id, -1);
    },
    setFov(metres) {
      needle.style.setProperty('--p', rulerPosition(metres).toFixed(4));
      fov.textContent = `视野 ${formatLength(metres)}`;
    },
  };
}

// 贴在三维物体上的文字标签: 重要的先占位, 会互相盖住的就不显示。地球和六个宇宙视图共用
import { h } from './dom.js';

const PADDING = 4;
const overlaps = (a, b) => a.left < b.right + PADDING && a.right + PADDING > b.left
  && a.top < b.bottom + PADDING && a.bottom + PADDING > b.top;

/**
 * 纯布局: boxes 按重要性从高到低, 每个 { x, y, width, height, gap, side }
 * 依次尝试放在锚点的 右 / 上 / 左 / 下; 放不下返回 null。side 是上一帧的位置, 优先沿用, 免得标签跳来跳去
 */
export function placeLabels(boxes, blocked = []) {
  const taken = [...blocked];
  return boxes.map(({ x, y, width, height, gap, side }) => {
    const options = {
      right: [x + gap, y - height / 2],
      top: [x - width / 2, y - gap - height],
      left: [x - gap - width, y - height / 2],
      bottom: [x - width / 2, y + gap],
    };
    for (const name of [side, 'right', 'top', 'left', 'bottom']) {
      if (!options[name]) continue;
      const [left, top] = options[name];
      const rect = { left, top, right: left + width, bottom: top + height };
      if (taken.some((other) => overlaps(rect, other))) continue;
      taken.push(rect);
      return { left, top, side: name };
    }
    return null;
  });
}

export class LabelLayer {
  constructor(container) {
    this.root = h('div', { class: 'labels', 'aria-hidden': 'true' }); // 同样的内容能从搜索和底部按钮走到
    this.items = new Map();
    this.shown = new Set();
    container.append(this.root);
  }

  /** item: { id, text, kind, priority } */
  #node(item) {
    let record = this.items.get(item.id);
    if (record) return record;
    const node = h('div', { class: `label ${item.kind || ''}` }, item.text);
    this.root.append(node);
    record = { node, width: node.offsetWidth, height: node.offsetHeight, side: null };
    this.items.set(item.id, record);
    return record;
  }

  /**
   * points: [{ item, x, y, gap }], 已经投影到屏幕、按重要性排好序
   * bounds: 可用区域, 标签锚点超出就不显示
   */
  layout(points, bounds, blocked) {
    const visible = points.filter(({ x, y }) => x > bounds.left && x < bounds.right && y > bounds.top && y < bounds.bottom);
    // 已经在显示的标签略微优先, 避免两个同级标签来回闪
    visible.sort((a, b) => (b.item.priority + (this.shown.has(b.item.id) ? 0.5 : 0)) - (a.item.priority + (this.shown.has(a.item.id) ? 0.5 : 0)));
    const records = visible.map(({ item }) => this.#node(item));
    const places = placeLabels(visible.map(({ x, y, gap }, i) => ({ x, y, gap: gap ?? 8, ...records[i] })), blocked);

    const shown = new Set();
    places.forEach((place, i) => {
      if (!place) return;
      const record = records[i];
      record.side = place.side;
      record.rect = place;
      record.node.style.transform = `translate(${place.left.toFixed(1)}px, ${place.top.toFixed(1)}px)`;
      record.node.classList.add('on');
      shown.add(visible[i].item.id);
    });
    for (const id of this.shown) if (!shown.has(id)) this.items.get(id)?.node.classList.remove('on');
    this.shown = shown;
  }

  /** 这个位置上是哪个标签。标签本身不接收鼠标事件, 这样在字上也能拖动和滚轮缩放 */
  hit(x, y) {
    for (const id of this.shown) {
      const { rect, width, height } = this.items.get(id);
      if (x >= rect.left - 3 && x <= rect.left + width + 3 && y >= rect.top - 2 && y <= rect.top + height + 2) return id;
    }
    return null;
  }

  mark(name, id) {
    for (const [key, { node }] of this.items) node.classList.toggle(name, key === id);
  }

  clear() {
    this.root.replaceChildren();
    this.items.clear();
    this.shown.clear();
  }
}

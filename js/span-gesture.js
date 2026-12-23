// 缩放已经到头、用户还在继续滚轮或双指捏合时, 判断是不是想去下一个尺度

const THRESHOLD = 0.9;   // 累计多少“对数缩放量”才算想走, 约等于滚轮再滚四五格
const PAUSE_MS = 450;    // 停手这么久就清零
const SETTLE_MS = 500;   // 刚滚到头时先停一下: 一次甩动滚轮不会直接冲过去

/** 滚轮事件 → 对数缩放量, 正数拉远。各浏览器、鼠标和触控板的单位不同 */
export function wheelSpan(event) {
  const pixels = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1);
  // 触控板双指捏合会变成带 ctrlKey 的滚轮事件, 数值小得多
  return Math.max(-0.35, Math.min(0.35, pixels * (event.ctrlKey ? 0.01 : 0.0016)));
}

/** 与 DOM 无关的累计器: feed(缩放量, 时间, 是否到头) 返回 true 表示该换尺度了 */
export class SpanAccumulator {
  #sum = 0;
  #last = -Infinity;
  #limitSince = null;

  feed(span, now, atLimit) {
    if (now - this.#last > PAUSE_MS) { this.#sum = 0; }
    this.#last = now;
    if (!atLimit) { this.#sum = 0; this.#limitSince = null; return false; }
    this.#limitSince ??= now;
    if (now - this.#limitSince < SETTLE_MS) return false;
    if (Math.sign(span) !== Math.sign(this.#sum)) this.#sum = 0;
    this.#sum += span;
    if (Math.abs(this.#sum) < THRESHOLD) return false;
    this.reset();
    return true;
  }

  reset() { this.#sum = 0; this.#limitSince = null; }
}

/** 监听一个元素上的滚轮和双指, 到头后继续缩放时调用 onExit(1 = 更大的尺度, -1 = 更小的尺度) */
export class SpanGesture {
  constructor(element, { atLimit, onExit }) {
    const accumulator = new SpanAccumulator();
    const touches = new Map();
    let spread = 0;
    const feed = (span) => {
      if (!span) return;
      const direction = Math.sign(span);
      if (accumulator.feed(span, performance.now(), atLimit(direction))) onExit(direction);
    };
    element.addEventListener('wheel', (event) => feed(wheelSpan(event)), { passive: true });

    const measure = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const release = ({ pointerId }) => { touches.delete(pointerId); spread = 0; };
    element.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch') return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 2) spread = measure();
    }, { passive: true });
    addEventListener('pointermove', (event) => {
      if (!touches.has(event.pointerId)) return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size !== 2 || !spread) return;
      const now = measure();
      feed(Math.log(spread / now));
      spread = now;
    }, { passive: true });
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
  }
}

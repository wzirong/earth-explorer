// 导览: 从地球一路飞到可观测宇宙。任何点击、滚动、按键都会停下
const STOPS = [
  { scale: 'earth', text: '从这里出发。亮着的是城市灯火，照着的是此刻真实的阳光。' },
  { scale: 'earth', focus: 'everest', text: '先飞低一点。山的高矮、冰川的走向，都是卫星量出来的。' },
  { scale: 'solar', text: '每颗行星都在它此刻真实的位置上。地球是从里往外数第三个点。' },
  { scale: 'solar', focus: 'saturn' },
  { scale: 'galaxy', focus: 'sun' },
  { scale: 'galaxy', focus: 'orion', text: '恒星就是在这样的云里出生的。大小和位置都是真的，照片来自哈勃。' },
  { scale: 'galaxy', text: '太阳系缩成了一个看不见的点。这里有上千亿颗恒星。' },
  { scale: 'localgroup', focus: 'm31' },
  { scale: 'virgo-supercluster', text: '每个点都是一个真实的星系，来自红外巡天。' },
  { scale: 'virgo-supercluster', focus: 'm51', text: '走近其中一个：漩涡星系 M51，按真实的大小和倾角摆着。' },
  { scale: 'laniakea', focus: 'attractor', text: '线是星系在引力下流动的方向。我们也在其中，正漂向亮处。' },
  { scale: 'observable', focus: 'desi', text: '更远处，星系排成一张网。这是 DESI 巡天切出来的一片。' },
  { scale: 'observable', text: '终点：可观测宇宙。光走了 138 亿年，才让我们看到它的边缘。' },
];
const SECONDS = 9;

/** go(尺度, 目标) → Promise<到了没有> */
export function createTour({ button, go, narrate }) {
  let timer = 0;
  let running = false;

  function paint() {
    button.setAttribute('aria-pressed', String(running));
    button.textContent = running ? '停止导览' : '导览';
  }

  async function step(i) {
    if (!running) return;
    if (i >= STOPS.length) { stop(); return; }
    const { scale, focus, text } = STOPS[i];
    const arrived = await go(scale, focus);
    if (!running) return;
    if (!arrived) { stop(); return; } // 画面没打开, 就别对着空处讲解
    if (text) narrate(text);
    timer = setTimeout(step, SECONDS * 1000, i + 1);
  }

  function stop() {
    if (!running) return;
    running = false;
    clearTimeout(timer);
    paint();
  }

  button.addEventListener('click', () => {
    if (running) { stop(); return; }
    running = true;
    paint();
    step(0);
  });
  return { stop, get running() { return running; } };
}

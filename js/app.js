// 主程序: 七个尺度之间怎么走、界面上显示什么。地球在本页 (earth.js), 其余六个尺度各是一个 iframe
import { $, h } from './dom.js';
import { SCALES, formatCount, neighbour, scaleById, scaleIndex, sizeRatio } from './scales.js';
import { EARTH_LAYERS, layerById } from './gibs.js';
import { REGIONS, createEarth } from './earth.js';
import { SHELL_KEYS, receive, send } from './protocol.js';
import { catalogSearchEntries, localGroupEntry, localGroupSearchEntry } from './catalog.js';
import { buildIndex, cityWeight } from './search.js';
import { cityCard, placeCard } from './city-card.js';
import { PLACES, placeById } from './places.js';
import { createRuler } from './ruler.js';
import { createSearchBox } from './search-box.js';
import { createTour } from './tour.js';
import { formatState, parseState } from './url-state.js';
import { costFor, loadCosts } from './city-costs.js';
import { renderCard } from './card.js';

const NARROW = matchMedia('(max-width: 860px)');
const MAX_LIVE_VIEWS = matchMedia('(pointer: coarse)').matches ? 2 : 6; // 手机显存小, 离得远的视图先收掉
const READY_TIMEOUT = 25000;

const start = parseState(location.search);
const state = { scale: 'earth', focus: null, region: 'all', layer: start.layer, camera: null };
let earth = null;
let cities = [];
let costs = null;
let openCity = null;

// ── 小提示 ────────────────────────────────────────────────
let noticeTimer = 0;
function notify(text, { action, run, seconds = 6 } = {}) {
  const box = $('#notice');
  box.replaceChildren(h('span', {}, text));
  if (action) box.append(h('button', { type: 'button', onclick: () => { box.hidden = true; run(); } }, action));
  box.hidden = false;
  clearTimeout(noticeTimer);
  if (seconds) noticeTimer = setTimeout(() => { box.hidden = true; }, seconds * 1000);
}
function dismiss() {
  clearTimeout(noticeTimer);
  if (state.scale === 'earth' && earth?.broken) explainBroken(); else $('#notice').hidden = true;
}
/** 地球画不下去了, 只有重新载入才行 (地址里记着停在哪)。留在地球上时这句话一直在 */
const explainBroken = () => notify('地球画面停住了，可能是显存被系统收回了', { action: '重新载入', run: () => location.reload(), seconds: 0 });

// ── 地址栏 ────────────────────────────────────────────────
const urlNow = () => formatState({ ...state, lighting: earth?.options.lighting }) || location.pathname;
function saveUrl(mode) {
  try {
    history[mode === 'push' ? 'pushState' : 'replaceState'](null, '', urlNow());
  } catch { /* file:// 或刷新太频繁时浏览器会拒绝, 不影响使用 */ }
}

// ── 资料卡 ────────────────────────────────────────────────
function showCard(card) {
  $('#side').classList.add('has-card');
  if (NARROW.matches) $('#place').classList.add('quiet'); else $('#layers').open = false;
  renderCard($('#card'), card, () => { closeCard(); clearFocus(); });
  shareInsets();
}
function closeCard() {
  openCity = null;
  if ($('#card').hidden) return;
  $('#card').hidden = true;
  $('#side').classList.remove('has-card');
  shareInsets();
}
function clearFocus() {
  if (!state.focus) return;
  state.focus = null;
  if (state.scale !== 'earth') tell(state.scale, 'focus', { id: null });
  paintTargets();
  saveUrl('replace');
}

// ── 视图 (iframe) ─────────────────────────────────────────
const views = new Map(); // 尺度 id → { frame, ready: Promise, timer, targets, source, used }
const windowOf = (id) => views.get(id)?.frame.contentWindow;
const tell = (id, type, payload) => send(windowOf(id), type, payload);

function openView(id) {
  if (views.has(id)) return views.get(id);
  const scale = scaleById(id);
  const frame = h('iframe', { class: 'view', title: `${scale.name}三维视图`, src: `${scale.page}?embed=1`, 'data-scale': id });
  const view = { frame, targets: [], source: '', used: performance.now() };
  view.ready = new Promise((resolve, reject) => {
    view.resolve = resolve;
    view.reject = reject;
  });
  view.ready.catch(() => { if (views.get(id) === view) closeView(id); }); // 没打开成的不留着, 下次去时重新来过
  allowTime(view);
  views.set(id, view);
  $('#stage').append(frame);
  return view;
}

/** 从现在起, 最多再等它 READY_TIMEOUT 毫秒 */
function allowTime(view) {
  clearTimeout(view.timer);
  view.timer = setTimeout(() => view.reject(new Error('timeout')), READY_TIMEOUT);
}

function closeView(id) {
  const view = views.get(id);
  if (!view) return;
  clearTimeout(view.timer);
  view.frame.remove();
  views.delete(id);
}

let fading = null; // 正在淡出的那个尺度, 淡完之前不能收
function trimViews() {
  const spare = [...views].filter(([id]) => id !== state.scale && id !== travelling && id !== fading)
    .sort(([, a], [, b]) => a.used - b.used);
  while (views.size > MAX_LIVE_VIEWS && spare.length) closeView(spare.shift()[0]);
}

// 停留一会儿后, 先把下一个尺度准备好, 滚过去就不用等
let preloadTimer = 0;
function preloadNext() {
  clearTimeout(preloadTimer);
  if (navigator.connection?.saveData) return;
  preloadTimer = setTimeout(async () => {
    const at = state.scale;
    if (document.hidden) return;
    for (const step of MAX_LIVE_VIEWS > 2 ? [1, -1] : [1]) { // 往外走的多, 先备外面的
      const next = neighbour(at, step);
      if (!next?.page) continue;
      await openView(next.id).ready.catch(() => {});
      if (state.scale !== at) return;
      trimViews();
    }
  }, 2500);
}

// ── 换尺度 ────────────────────────────────────────────────
let journey = 0;       // 每次出发加一, 中途改主意时旧的那次作废
let travelling = null;

const elementOf = (id) => (id === 'earth' ? $('#earth') : views.get(id).frame);

/** 用户决定去哪儿了: 还在路上的上一趟作废 */
function setOff() {
  travelling = null;
  dismiss();
  return ++journey;
}

/** 到了返回 true; 打不开, 或者半路改了主意, 返回 false。link: 滚动穿过来时, 上一个画面交接的镜头 (朝向、距离等), 见 space-view.js */
async function goTo(id, { focus = null, url = 'push', link = null } = {}) {
  if (!scaleById(id)) return false;
  const ticket = setOff();
  if (id === state.scale) {
    if (focus) focusOn(focus, url); else resetView(url);
    return true;
  }
  if (id !== 'earth') {
    const view = openView(id);
    travelling = id;
    view.used = performance.now();
    if (view.timer) allowTime(view); // 预先加载可能早就开始了, 用户点了以后重新计时
    const slow = setTimeout(() => ticket === journey && notify(`正在前往${scaleById(id).name}…`, { seconds: 0 }), 400);
    try {
      await view.ready;
    } catch {
      if (ticket !== journey) return false;
      travelling = null;
      notify(`${scaleById(id).name}没有加载出来`, { action: '重试', run: () => goTo(id, { focus, url }), seconds: 0 });
      return false;
    } finally {
      clearTimeout(slow);
    }
    if (ticket !== journey) return false;
  }
  travelling = null;
  arrive(id, focus, url, link);
  return true;
}

// 这几处两边画的是同一样东西, 直接叠化就是连续的; 其余的用推拉过渡
const SEAMLESS = new Set(['earth solar', 'galaxy localgroup', 'localgroup virgo-supercluster', 'virgo-supercluster laniakea', 'laniakea observable']);

function arrive(id, focus, url, link) {
  const from = state.scale;
  const outward = scaleIndex(id) > scaleIndex(from);
  const leaving = elementOf(from);
  const entering = elementOf(id);

  closeCard();
  $('#hover').hidden = true;
  Object.assign(state, { scale: id, focus });
  document.body.dataset.scale = id;
  dismiss();
  if (id === 'earth') { followButton(); setRegion('all'); } // 镜头回到全景, 上次选的洲也不再算数

  for (const element of document.querySelectorAll('.view')) element.classList.remove('active', 'shrink', 'grow');
  if (from === 'earth' && id === 'solar') link = { globe: earth?.globe() };
  const seamless = link && SEAMLESS.has(outward ? `${from} ${id}` : `${id} ${from}`);
  if (!seamless) leaving.classList.add(outward ? 'shrink' : 'grow');
  entering.classList.add('active');
  fading = from;
  setTimeout(() => {
    if (fading === from) fading = null;
    if (state.scale === from) return; // 又折回来了
    if (from === 'earth') earth?.pause(); else tell(from, 'pause');
    trimViews();
  }, 700);
  ruler.setScale(id);
  describePlace(id, from);
  $('#layers').hidden = id !== 'earth';
  if (id === 'earth' && !NARROW.matches) $('#layers').open = true;
  paintTargets();
  if (id === 'earth') earth?.resume();
  else tell(id, 'enter', { from: outward ? 'smaller' : 'larger', focus, insets: viewInsets(), link });
  paintStatus();
  document.title = id === 'earth' ? pageTitle : `${scaleById(id).name} · Earth Explorer`;
  if (url) saveUrl(url);
  if (id === 'earth') {
    if (focus) focusOn(focus, null); else earth?.flyTo({ ...earth.home(), ...link?.globe }, 0);
  }
  trimViews();
  preloadNext();
}
const pageTitle = document.title;

function focusOn(focus, url = 'push') {
  if (state.scale === 'earth') {
    const place = placeById(focus), city = !place && findCity(focus);
    if (place) pickPlace(place, url); else if (city) pickCity(city, url);
    return;
  }
  state.focus = focus;
  tell(state.scale, 'focus', { id: focus });
  paintTargets();
  if (url) saveUrl(url);
}

function resetView(url) {
  closeCard();
  state.focus = null;
  if (state.scale === 'earth') { followButton(); setRegion('all'); earth?.flyTo(earth.home()); } else tell(state.scale, 'focus', { id: null, home: true });
  paintTargets();
  if (url) saveUrl(url);
}

/** held: 按住键不放时的连发 */
function zoom(factor, held) {
  if (state.scale !== 'earth') { tell(state.scale, 'zoom', { factor }); return; }
  earthMoved = true;
  earth?.zoom(factor, held);
}

/** 滚到头了还在滚 → 去隔壁尺度。滚动产生的换尺度不塞进后退历史 */
function crossOver(direction, link = null) {
  const next = neighbour(state.scale, direction);
  if (next && !travelling) goTo(next.id, { url: 'replace', link });
}

// ── 左上角的说明 ──────────────────────────────────────────
let quietTimer = 0;
function describePlace(id, from) {
  const scale = scaleById(id);
  $('#place-name').textContent = scale.name;
  let compared = '';
  if (from && from !== id) {
    const times = sizeRatio(from, id);
    compared = scale.size > scaleById(from).size ? `，比${scaleById(from).name}大 ${formatCount(times, '倍')}` : `，${scaleById(from).name}有 ${formatCount(times, '个')}它那么宽`;
  }
  $('#place-size').textContent = scale.sizeText + compared;
  $('#place-story').textContent = scale.story;
  $('#place').classList.remove('quiet');
  clearTimeout(quietTimer);
  quietTimer = setTimeout(() => { $('#place').classList.add('quiet'); shareInsets(); }, 12000);
}

// ── 底部快捷按钮 ──────────────────────────────────────────
function paintTargets() {
  const chips = state.scale === 'earth'
    ? [
      ...REGIONS.map((region) => ({ label: region.name, pressed: state.region === region.id && !placeById(state.focus), run: () => { goRegion(region.id); } })),
      { label: '风景', pressed: Boolean(placeById(state.focus)), run: () => nextPlace() },
    ]
    : [
      { label: '全景', pressed: !state.focus, run: () => goTo(state.scale) },
      ...(views.get(state.scale)?.targets || []).map(({ id, label }) => ({ label, pressed: state.focus === id, run: () => focusOn(id) })),
    ];
  const row = $('#targets');
  const focused = row.contains(document.activeElement) ? document.activeElement.textContent : null;
  row.replaceChildren(...chips.map(({ label, pressed, run }) => h('button', {
    type: 'button', 'aria-pressed': String(pressed), onclick: run,
  }, label)));
  // 按钮是重新做的, 键盘焦点要跟过来, 不然又得从页面开头一路 Tab
  if (focused !== null) ([...row.children].find((chip) => chip.textContent === focused) || row.firstChild).focus({ preventScroll: true });
  if (NARROW.matches) $('#targets [aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  shareInsets();
}

// ── 状态栏 ────────────────────────────────────────────────
let cityCount = 0;
let imagery = '';
let position = null;
function paintStatus() {
  if (state.scale !== 'earth') {
    $('#status').textContent = views.get(state.scale)?.source || '';
    return;
  }
  const parts = [];
  if (cityCount) parts.push(`${cityCount.toLocaleString('zh-CN')} 座城市`);
  if (position) {
    const { lat, lon, height } = position;
    parts.push(`${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lon).toFixed(1)}° ${lon >= 0 ? 'E' : 'W'}`, `高度 ${Number((height / 1000).toPrecision(3)).toLocaleString('zh-CN')} 公里`);
  }
  if (position?.close && state.layer === 'blueMarble') {
    parts.push(h('a', { href: 'https://cloudless.eox.at', target: '_blank', rel: 'noopener' }, 'EOxCloudless by EOX IT Services GmbH（含经过处理的 Copernicus Sentinel 2016 数据）'), '地形 AWS Terrain Tiles');
  } else if (imagery) parts.push(imagery);
  $('#status').replaceChildren(...parts.map((part) => h('span', {}, part)));
}

// ── 地球: 大洲、城市、图层 ────────────────────────────────
function setRegion(id) {
  state.region = REGIONS.some((region) => region.id === id) ? id : 'all';
  if (earth) cityCount = earth.setRegion(state.region);
}

function goRegion(id, seconds, url = 'push') {
  setOff();
  followButton();
  closeCard();
  state.focus = null;
  setRegion(id);
  const region = REGIONS.find((item) => item.id === state.region);
  const narrow = innerWidth < innerHeight ? 1.6 : 1; // 竖屏要退远一点才装得下一个洲
  earth?.flyTo(region.height ? { ...region, height: region.height * narrow } : earth.home(), seconds);
  paintTargets();
  paintStatus();
  if (url) saveUrl(url);
}

const cityKey = (city) => `${city.zh},${city.country}`;
const findCity = (key) => cities.find((city) => cityKey(city) === key) || cities.find((city) => city.zh === key);

function pickCity(city, url = 'push') {
  if (!city) return;
  setOff();
  followButton();
  if (!earth.inRegion(city)) setRegion('all'); // 被大洲筛掉的城市, 去看它就不能再筛
  state.focus = cityKey(city);
  earth.flyToCity(city, NARROW.matches ? 0.45 : 0);
  openCity = city;
  showCard(cityCard(city, costs));
  openCity = city;
  paintTargets();
  if (url) saveUrl(url);
}

/** 斜着飞到一处风景跟前 */
function pickPlace(place, url = 'push') {
  setOff();
  followButton();
  if (earth.layer.id !== 'blueMarble') earth.setLayer('blueMarble'); // 只有它拉近了还清楚
  state.focus = place.id;
  earth.flyToPlace(place, NARROW.matches ? 0.45 : 0);
  openCity = null;
  showCard({ ...placeCard(place), actions: [{ label: '下一处风景', run: () => nextPlace() }] });
  paintTargets();
  if (url) saveUrl(url);
}
const stroll = PLACES.map(({ id }) => id).sort(() => Math.random() - 0.5); // 每次来顺序都不一样
function nextPlace() {
  const at = stroll.indexOf(state.focus);
  pickPlace(placeById(stroll[(at + 1) % stroll.length]));
}

function onLayer({ def, lit, state: status, day }) {
  state.layer = def.id;
  $('#layer-current').textContent = def.name;
  const radio = $(`#layer-list input[value="${def.id}"]`);
  if (radio) radio.checked = true;
  $('[data-option="lighting"]').disabled = Boolean(def.overlay) || def.id === 'blackMarble';
  imagery = def.source ? [`影像 ${def.source}`, day].filter(Boolean).join('，') : '';
  if (status === 'failed') {
    imagery = '影像 本地底图';
    if (state.scale === 'earth') notify('NASA 的卫星影像暂时连不上，先显示本地底图', { action: '重试', run: () => earth.setLayer(def.id), seconds: 10 });
  }
  const { legend } = def;
  $('#legend').hidden = !legend;
  if (legend) {
    $('#legend').replaceChildren(
      h('div', { class: 'ramp' }, legend.colors.map((rgb) => h('i', { style: { background: `rgb(${rgb})` } }))),
      h('div', { class: 'scale' }, legend.ticks.map((tick, i) => h('span', { style: { left: `${legend.tickAt[i] * 100}%` } }, tick))),
      h('p', {}, `${legend.unit}${day ? `，${day}` : ''}`),
    );
  }
  paintStatus();
}

function buildLayerPanel() {
  $('#layer-list').append(...EARTH_LAYERS.map((layer) => h('label', {},
    h('input', { type: 'radio', name: 'layer', value: layer.id, checked: layer.id === (state.layer || 'blueMarble'), onchange: () => { earth.setLayer(layer.id); saveUrl('replace'); } }),
    layer.name, h('span', {}, layer.note))));
  for (const box of document.querySelectorAll('#toggles input')) {
    box.addEventListener('change', () => { earth.setOption(box.dataset.option, box.checked); saveUrl('replace'); });
  }
}

let urlTimer = 0;
function onMove(at) {
  position = at;
  if (state.scale !== 'earth') return;
  ruler.setFov(at.fov);
  paintStatus();
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    if (state.scale !== 'earth' || !earthMoved || state.focus) return;
    state.camera = at;
    saveUrl('replace');
  }, 700);
}
let earthMoved = false; // 用户亲手动过地球以后, 才把坐标写进地址栏
function followButton() { earthMoved = false; state.camera = null; }

// ── 界面占掉的边, 标签不要画到下面去 ──────────────────────
let edges = null; // 量一次记住, 界面变了 (shareInsets) 再重新量: 地球视图每画一帧都要用
function viewInsets() {
  if (edges) return edges;
  const bottom = Math.round(innerHeight - $('#targets').getBoundingClientRect().top + 8); // 按钮可能折成两行
  document.documentElement.style.setProperty('--below', `${bottom + 64}px`);
  const blocked = ['#place', '#layers', '#card'].map((id) => {
    const { left, top, right, bottom } = $(id).getBoundingClientRect(); // 藏起来的宽高是 0
    return { left, top, right, bottom };
  }).filter(({ left, right }) => right > left);
  if ($('#place').classList.contains('quiet')) blocked[0].bottom = $('#place-size').getBoundingClientRect().bottom; // 说明文字淡出以后只剩标题
  edges = { ...(NARROW.matches ? { left: 8, top: 60, right: 8 } : { left: 220, top: 60, right: 16 }), bottom, blocked };
  return edges;
}
function shareInsets() {
  edges = null;
  if (state.scale === 'earth') earth?.redraw(); else tell(state.scale, 'insets', { insets: viewInsets() });
}
addEventListener('resize', shareInsets);
$('#layers').addEventListener('toggle', shareInsets);

// ── 搜索 ──────────────────────────────────────────────────
let indexPromise = null;
function searchIndex() {
  indexPromise ??= fetch('data/local_group_3d.json').then((response) => response.json()).catch(() => []).then((galaxies) => buildIndex([
    ...cities.map((city) => ({
      label: city.zh, hint: city.country, kind: '城市', weight: cityWeight(city.pop), keys: [city.zh, city.en, city.pinyin], also: [city.country], scale: 'earth', focus: cityKey(city),
    })),
    ...PLACES.map(({ id, name, en, kind, aliases }) => ({ label: name, hint: kind, kind: '风景', weight: 0.9, keys: [name, en, ...aliases], scale: 'earth', focus: id })),
    ...SCALES.map((scale) => ({ label: scale.name, hint: scale.sizeText, kind: '尺度', weight: 1, keys: [scale.name, scale.id], scale: scale.id, focus: null })),
    ...catalogSearchEntries(),
    ...galaxies.map(localGroupEntry).filter((entry) => entry.id !== 'milkyway').map(localGroupSearchEntry),
  ]));
  return indexPromise;
}

// ── 键盘 ──────────────────────────────────────────────────
function onKey(key, held = false) {
  if ($('#help-dialog').open) return;
  if (key === 'ArrowUp' || key === 'ArrowDown') { // 按住不放时一小步一小步, 连起来就是匀速
    const step = held ? 1.08 : 1.35;
    zoom(key === 'ArrowUp' ? 1 / step : step, held);
  } else if (held) return; // 别的键按住不放只算一次
  else if (key === 'ArrowRight' || key === 'ArrowLeft') {
    const next = neighbour(travelling || state.scale, key === 'ArrowRight' ? 1 : -1);
    if (next) goTo(next.id);
  } else if (/^[1-7]$/.test(key)) goTo(SCALES[key - 1].id);
  else if (key === '0') goTo(state.scale);
  else if (key === '/') $('#search-input').focus();
  else if (key === '?') $('#help-dialog').showModal();
  else if (key === 'Escape') { closeCard(); clearFocus(); $('#ruler').classList.remove('open'); }
}

// ── 启动 ──────────────────────────────────────────────────
const ruler = createRuler($('#ruler'), (id) => goTo(id));
const tour = createTour({
  button: $('#tour'), go: (scale, focus) => goTo(scale, { focus, url: 'replace' }), narrate: (text) => {
    $('#place-story').textContent = text;
    $('#place').classList.remove('quiet');
    clearTimeout(quietTimer);
    shareInsets();
  },
});

receive((source) => [...views.keys()].find((id) => windowOf(id) === source), {
  ready({ targets, source }, id) {
    const view = views.get(id);
    clearTimeout(view.timer);
    Object.assign(view, { targets, source, timer: 0 });
    view.resolve();
  },
  failed(_message, id) { views.get(id)?.reject(new Error('view failed')); },
  fov({ metres }, id) { if (id === state.scale) ruler.setFov(metres); },
  exit({ direction, link }, id) { if (id === state.scale) crossOver(direction, link); },
  card({ id: focus, card }, id) {
    if (id !== state.scale) return;
    const changed = state.focus !== focus;
    state.focus = focus;
    const links = (list) => list?.map(({ label, scale = id, focus: target }) => ({ label, run: () => goTo(scale, { focus: target }) }));
    showCard({ ...card, actions: links(card.actions), related: links(card.related) });
    paintTargets();
    if (changed) saveUrl('push');
  },
  uncard(_message, id) { if (id === state.scale) { closeCard(); state.focus = null; paintTargets(); saveUrl('replace'); } },
  interact() { tour.stop(); $('#ruler').classList.remove('open'); },
  key({ key, held }) { tour.stop(); if (SHELL_KEYS.has(key)) onKey(key, held); },
});

addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
  const typing = event.target.closest?.('input, textarea, select');
  if (typing || !SHELL_KEYS.has(event.key)) return;
  if (event.key === '/' || event.key.startsWith('Arrow')) event.preventDefault();
  tour.stop();
  onKey(event.key, event.repeat);
});
for (const type of ['pointerdown', 'wheel']) {
  addEventListener(type, (event) => {
    if (!event.target.closest?.('#tour')) tour.stop();
    if (event.target.closest?.('#earth')) earthMoved = true;
    if (!event.target.closest?.('#ruler')) $('#ruler').classList.remove('open');
  }, { passive: true, capture: true });
}
$('#brand').addEventListener('click', () => goTo('earth'));
$('#help').addEventListener('click', () => $('#help-dialog').showModal());
addEventListener('popstate', () => { tour.stop(); restore(parseState(location.search), null); });
window.earthExplorerDesktop?.onGoToScale((id) => { tour.stop(); goTo(id); }); // 桌面版菜单

async function restore(target, url = 'replace') {
  if (target.scale !== 'earth') { await goTo(target.scale, { focus: target.focus, url }); return; }
  if (state.scale !== 'earth') { state.focus = null; await goTo('earth', { url: null }); }
  setOff();
  if (target.layer && layerById(target.layer) && target.layer !== earth.layer.id) earth.setLayer(target.layer);
  setRegion(target.region || 'all');
  const place = placeById(target.focus), city = !place && target.focus && findCity(target.focus);
  if (place) pickPlace(place, null);
  else if (city) pickCity(city, null);
  else if (target.region) goRegion(target.region, undefined, null);
  else {
    closeCard();
    state.focus = null;
    earth.flyTo(target.camera || earth.home(), booted ? 1.2 : 0);
    paintTargets();
  }
}

let booted = false;
function finishLoading() { $('#loading').classList.add('done'); }

async function boot() {
  if (!window.Cesium) return; // startup.js 已经说明了原因
  try {
    earth = createEarth($('#earth'), {
      pick: (item) => (item.at ? pickPlace(item) : pickCity(item)), // at: 风景
      hover: (item, x, y) => {
        const box = $('#hover');
        box.hidden = !item;
        if (!item) return;
        box.textContent = item.at ? `${item.name} · ${item.kind}` : `${item.zh} · ${item.country}`;
        box.style.left = `${Math.min(x + 14, innerWidth - 160)}px`;
        box.style.top = `${y - 10}px`;
      },
      move: onMove, layer: onLayer, exit: crossOver, broken: () => { if (state.scale === 'earth') explainBroken(); },
    });
  } catch (error) {
    console.error(error);
    finishLoading();
    document.body.append(h('p', { class: 'fatal' }, '这个浏览器没有开启 WebGL，显示不了三维画面。请换用新版 Chrome、Edge、Safari 或 Firefox，并打开硬件加速。'));
    return;
  }
  window.earthExplorer = { goTo, state, earth }; // 方便在控制台里试
  earth.insets = () => {
    const { left, top, right, bottom, blocked } = viewInsets();
    return { left, top, right: innerWidth - right, bottom: innerHeight - bottom, blocked };
  };
  buildLayerPanel();
  if (NARROW.matches) $('#layers').open = false;
  ruler.setScale('earth');
  describePlace('earth');
  earth.flyTo(start.camera || earth.home(), 0);
  if (start.lighting === false) { $('[data-option="lighting"]').checked = false; earth.options.lighting = false; }
  earth.setLayer(state.layer || 'blueMarble');
  paintTargets();
  setTimeout(finishLoading, 600);

  let loading = true; // 城市还没到齐
  const searchBox = createSearchBox($('#search-input'), $('#search-results'), {
    getIndex: searchIndex, partial: () => loading, onPick: ({ scale, focus }) => { tour.stop(); goTo(scale, { focus }); },
  });

  // 指定了宇宙里的尺度就直接过去, 不等城市数据
  const elsewhere = start.scale !== 'earth';
  if (elsewhere) restore(start);

  try {
    const response = await fetch('data/cities.json');
    if (!response.ok) throw new Error(`cities ${response.status}`);
    const { rows } = await response.json();
    earth.setCities(rows.map(([zh, en, pinyin, country, continent, lat, lon, pop]) => ({ zh, en, pinyin, country, continent, lat, lon, pop })));
    cities = earth.cities;
    indexPromise = null;
    setRegion(state.region); // 城市没到时就选了洲的, 现在补上
    paintStatus();
  } catch (error) {
    console.error(error);
    notify('城市数据没有加载出来', { action: '刷新', run: () => location.reload(), seconds: 0 });
  }
  loading = false;
  searchBox.refresh();
  // 城市到得慢时, 用户可能已经自己动手了, 那就不再摆回开头的画面
  if (!elsewhere && !journey && !earthMoved) restore(start);
  if (state.scale === 'earth' && !travelling) preloadNext();
  booted = true;
  if (start.back) setTimeout(() => goTo('earth'), 2500);

  costs = await loadCosts().catch((error) => { console.error(error); return new Map(); });
  earth.markCosts((city) => Boolean(costFor(costs, city)));
  if (openCity && state.scale === 'earth') showCard(cityCard(openCity, costs));
}
boot();

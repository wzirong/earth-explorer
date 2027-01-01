// 地球广场的主程序: 进门、界面、把服务器的消息变成画面
import { $, h } from '../dom.js';
import { createEarth } from '../earth.js';
import { PLACES } from '../places.js';
import { createSearchBox } from '../search-box.js';
import { buildIndex, cityWeight } from '../search.js';
import { createLink, serverUrl, shelf } from './link.js';
import { createPlaza } from './plaza.js';
import { HATS, LIMITS, OUTFITS, SKINS, cleanLook, cleanText, coarsen, distanceText, metresBetween, walk } from './rules.js';
import { followDevice, nameOf } from './where.js';

const HAT_NAMES = { none: '短发', cap: '帽子', crown: '皇冠', cat: '猫耳', antenna: '天线' };
const LEVEL_NAMES = {
  area: ['大概位置', '大家看到你在方圆约 10 公里的哪一片，真实坐标不离开你的设备'],
  friends: ['好友看精确位置', '互相加了好友的人看到精确位置，其他人只看到大概'],
  hidden: ['不显示', '没有人看得到你的定位'],
};
const any = (list) => list[Math.floor(Math.random() * list.length)];

const saved = shelf.get('meet-profile');
const profile = { name: saved?.name ?? '', look: cleanLook(saved?.look ?? { outfit: any(OUTFITS), skin: any(SKINS.slice(0, 4)), hat: any(HATS) }), level: LEVEL_NAMES[saved?.level] ? saved.level : 'area', manual: saved?.manual ?? null };
const keep = () => shelf.set('meet-profile', profile);

let earth, plaza, link, cities = [];
let device = null, stopFollowing = () => {}; // device: 设备给的真实定位, 只留在本页
let contacts = [], blocked = [], tab = null, channel = 'near', personOpen = null;
const talk = { near: [], world: [] }; // 频道或好友 id → 说过的话
const unread = new Map();

// ── 小提示 ────────────────────────────────────────────────
let noticeTimer = 0;
function notify(text, seconds = 4) {
  $('#notice').replaceChildren(h('span', {}, text));
  $('#notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('#notice').hidden = true; }, seconds * 1000);
}
function send(type, rest) {
  const ok = link.send(type, rest);
  if (!ok) notify('连接断了，正在重新连上，稍后再试');
  return ok;
}

// ── 我的定位 ──────────────────────────────────────────────
/** 要报给服务器的定位。选了“大概”时, 在这里就模糊掉, 精确坐标根本不发出去 */
function location() {
  const point = profile.manual ?? device;
  if (profile.level === 'hidden' || !point) return { level: 'hidden' };
  return { level: profile.level, ...(profile.level === 'area' ? coarsen(point) : point), manual: Boolean(profile.manual) };
}
/** 小人站在哪大家都看得见, 所以从大概位置出发, 不泄露精确的; 再随便走开几步, 免得同城的人全叠在一起 */
const nearHome = (point) => walk(coarsen(point), Math.random() * 2 * Math.PI, 300 + Math.random() * 1500);
let reported = '';
function shareLocation() {
  const now = location();
  if (plaza.me) {
    plaza.me.pin = now.level === 'hidden' ? null : { lat: now.lat, lon: now.lon, manual: now.manual, exact: now.level === 'friends' };
    plaza.touch();
  }
  $('#go-home').hidden = now.level === 'hidden';
  // 站着不动时 GPS 也会飘几米, 不必每次都报
  const key = JSON.stringify(now.level === 'friends' ? { ...now, lat: now.lat.toFixed(3), lon: now.lon.toFixed(3) } : now);
  if (key === reported || !link?.send('locate', { location: now })) return;
  reported = key;
  if (tab === 'me') refresh();
}
function follow(onFirst = () => {}) {
  stopFollowing();
  stopFollowing = () => {};
  if (profile.level === 'hidden' || profile.manual) { device = null; onFirst(null); return; }
  stopFollowing = followDevice((point) => { device = point; onFirst(null); shareLocation(); }, (reason) => onFirst(reason), profile.level === 'friends');
}
function setLevel(level) {
  profile.level = level;
  keep();
  follow((reason) => { if (reason) notify(`${reason}。也可以走到那里，再点“设为我的定位”`, 7); });
  shareLocation();
  refresh();
}

// ── 形象和名字 (进门时、“我”里都用) ──────────────────────
function lookFields(onChange) {
  const row = (title, key, list, make) => {
    const buttons = list.map((value) => make(value, () => {
      profile.look = { ...profile.look, [key]: value };
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(list[i] === value)));
      onChange();
    }, String(profile.look[key] === value)));
    return h('div', { class: 'field' }, h('span', {}, title), h('div', { class: 'choices', role: 'group', 'aria-label': title }, buttons));
  };
  const swatch = (title) => (value, onclick, pressed) => h('button', { type: 'button', class: 'swatch', style: { '--c': value }, 'aria-label': `${title} ${value}`, 'aria-pressed': pressed, onclick });
  return [
    row('衣服', 'outfit', OUTFITS, swatch('衣服')), row('皮肤', 'skin', SKINS, swatch('皮肤')),
    row('头上', 'hat', HATS, (value, onclick, pressed) => h('button', { type: 'button', class: 'pill', 'aria-pressed': pressed, onclick }, HAT_NAMES[value])),
  ];
}
const nameField = (onchange) => h('label', { class: 'field' }, h('span', {}, '名字'), h('input', { type: 'text', id: 'name', maxlength: LIMITS.name, value: profile.name, placeholder: '大家怎么叫你', autocomplete: 'nickname', onchange }));
const levelFields = (onPick) => h('fieldset', { class: 'field' }, h('legend', {}, '我的定位给谁看'), Object.entries(LEVEL_NAMES).map(([level, [title, note]]) => h('label', { class: 'level' },
  h('input', { type: 'radio', name: 'level', value: level, checked: profile.level === level, onchange: () => onPick(level) }), h('span', {}, title, h('small', {}, note)))));

// ── 进门 ──────────────────────────────────────────────────
function openDoor() {
  const scenery = any(PLACES.filter(({ id }) => ['fuji', 'everest', 'matterhorn', 'grandcanyon', 'danxia'].includes(id)));
  const [lat, lon, ground] = scenery.at;
  plaza.enter({ id: 'me', name: profile.name || '你', look: profile.look, lat, lon, heading: 0, moving: false, pin: null });
  plaza.me.ground = ground;
  Object.assign(plaza.view, { heading: (scenery.heading * Math.PI) / 180, range: 1500, pitch: 0.12, shift: innerWidth > 860 ? { x: 0.3, y: 0 } : { x: 0, y: 0.62 } });
  plaza.me.heading = plaza.view.heading + Math.PI + 0.3; // 转过来, 让人看见脸
  const change = () => { plaza.me.look = profile.look; plaza.touch(); };
  $('#door-fields').append(nameField(), ...lookFields(change), levelFields((level) => { profile.level = level; }));
  $('#door').hidden = false;
  $('#door').addEventListener('submit', (event) => {
    event.preventDefault();
    const button = $('#door .primary');
    if (button.disabled) return;
    profile.name = cleanText($('#name').value, LIMITS.name) || `旅行者${Math.floor(1000 + Math.random() * 9000)}`;
    keep();
    button.disabled = true;
    button.textContent = '正在定位…';
    let done = false;
    const proceed = (reason) => {
      if (done) return;
      done = true;
      enterPlaza();
      if (reason) notify(`${reason}。先到处逛逛，之后可以在“我”里设置`, 7);
    };
    setTimeout(proceed, 12000, '还没等到定位');
    follow(proceed);
  });
}

function enterPlaza() {
  $('#door').remove();
  document.body.classList.remove('lobby');
  plaza.view.shift = { x: 0, y: 0 };
  plaza.me.name = profile.name;
  const home = location();
  if (home.level !== 'hidden') plaza.teleport(nearHome(home));
  else { Object.assign(plaza.view, { range: 2400, pitch: 0.3 }); plaza.touch(); }
  shareLocation();
  link.open();
  setTimeout(paintHere, 121000);
  paintHere();
}

// ── 服务器来的消息 ────────────────────────────────────────
const relationOf = (id) => contacts.find((contact) => contact.id === id)?.relation ?? null;
function setContacts(list) {
  const before = new Map(contacts.map(({ id, relation }) => [id, relation]));
  const first = !contacts.ready;
  contacts = Object.assign(list, { ready: true });
  for (const { id, name, relation, unread: count } of list) {
    if (first && count) unread.set(id, count);
    if (!first && relation !== before.get(id)) {
      if (relation === 'asks') notify(`${name} 想加你为好友`);
      if (relation === 'friend') notify(`你和 ${name} 成为好友了`);
    }
  }
  if (!['near', 'world'].includes(channel) && relationOf(channel) !== 'friend') channel = 'near';
}
const handlers = {
  welcome({ id, people, posts, contacts: list, blocked: shut, talk: lines }) {
    plaza.clear();
    plaza.me.id = id;
    for (const person of people) plaza.upsert(person);
    for (const post of posts) plaza.posts.set(post.id, post);
    contacts = [];
    setContacts(list);
    blocked = shut;
    talk.world = lines;
  },
  person({ person }) { plaza.upsert(person); },
  left({ id }) { plaza.drop(id); },
  gone({ id }) {
    plaza.drop(id);
    for (const post of [...plaza.posts.values()]) if (post.author === id) plaza.posts.delete(post.id);
    talk.near = talk.near.filter(({ from }) => from !== id);
    talk.world = talk.world.filter(({ from }) => from !== id);
    if (personOpen === id) closeSheet();
  },
  moves({ moves }) {
    for (const [id, lat, lon, heading, moving] of moves) { const body = plaza.people.get(id); if (body) Object.assign(body, { lat, lon, heading, moving: Boolean(moving) }); }
    plaza.touch();
  },
  emote({ id, emote }) { plaza.emote(id, emote); },
  said(line) {
    const room = ['near', 'world'].includes(line.to) ? line.to : line.from === plaza.me.id ? line.to : line.from;
    (talk[room] ??= []).push(line);
    if (talk[room].length > 200) talk[room].shift();
    if (line.to === 'near' || line.to === 'world') plaza.bubble(line.from, line.text);
    if (tab === 'chat' && channel === room) { if (room === line.from) link.send('read', { id: room }); } else if (line.from !== plaza.me.id && room !== 'world') unread.set(room, (unread.get(room) ?? 0) + 1);
  },
  letters({ id, letters }) { talk[id] = letters.map((line) => ({ ...line, name: line.from === plaza.me.id ? profile.name : contacts.find((contact) => contact.id === id)?.name })); },
  contacts({ contacts: list }) { setContacts(list); },
  blocked({ blocked: list }) { blocked = list; },
  post({ post }) { plaza.posts.set(post.id, post); plaza.touch(); },
  unpost({ id }) { plaza.posts.delete(id); plaza.touch(); },
  notice({ text }) { notify(text); },
  error({ text }) { notify(text); },
  replaced() { notify('你在另一个窗口进来了，这边先停下', 3600); },
  erased() { stopFollowing(); shelf.set('meet-profile', null); window.location.reload(); },
};
const QUIET = new Set(['moves', 'emote']);
function receive(message) {
  if (!Object.hasOwn(handlers, message.type)) return;
  handlers[message.type](message);
  if (!QUIET.has(message.type)) { refresh(); paintHere(); }
}

// ── 左上角: 我在哪, 有多少人 ──────────────────────────────
function paintHere() {
  if (!plaza.me || document.body.classList.contains('lobby')) return;
  $('#here-name').textContent = nameOf(plaza.me, cities);
  const { state } = link, near = [...plaza.people.values()].filter((person) => metresBetween(person, plaza.me) < 6e4).length;
  $('#link-state').textContent = {
    connecting: '正在连接广场…', lost: '连接断了，正在重连…', ended: '已离开广场，刷新页面可以回来',
    solo: link.waking ? '服务器正在醒来，要一分钟左右，先自己逛逛' : '没连上广场服务器，现在只有你一个人',
    online: `${plaza.people.size + 1} 人在线${near ? `，${near} 人在附近` : ''}`,
  }[state];
  $('#link-state').classList.toggle('warn', state !== 'online');
  const total = [...unread.values()].reduce((sum, count) => sum + count, 0), asking = contacts.filter(({ relation }) => relation === 'asks').length;
  for (const [name, count] of [['chat', total], ['people', asking]]) { const button = $(`#tabs [data-tab="${name}"]`); if (count) button.dataset.count = count; else delete button.dataset.count; }
}

// ── 面板 ──────────────────────────────────────────────────
const TITLES = { people: '大家', chat: '聊天', posts: '大家留下的话', me: '我' };
function closeSheet() { tab = personOpen = null; $('#sheet').hidden = true; paintTabs(); }
function paintTabs() { for (const button of document.querySelectorAll('#tabs button')) button.setAttribute('aria-pressed', String(button.dataset.tab === tab)); }
function openTab(name) {
  tab = name;
  personOpen = null;
  if (name === 'chat') openChannel(channel); else render();
}
function render(fresh = true) {
  const body = $('#sheet-body'), content = h('div', {}, [panels[tab]()].flat());
  if (!fresh && content.innerHTML === body.innerHTML) return; // 没变就不换: 手指正按着的按钮不能忽然换成另一个
  $('#sheet').hidden = false;
  body.className = tab === 'chat' ? 'chat' : '';
  $('#sheet-title').textContent = tab === 'person' ? (personName(personOpen) ?? '') : TITLES[tab];
  body.replaceChildren(...content.childNodes);
  const lines = body.querySelector('.lines');
  if (lines) lines.scrollTop = lines.scrollHeight;
  paintTabs();
}
/** 有新消息时重画。正在打字的输入框原样留着, 不打断输入法 */
let pressing = false, stale = false;
function refresh() {
  if (!tab) return;
  if (pressing) { stale = true; return; } // 等手指抬起来再换
  const typing = document.activeElement?.closest?.('#sheet-body') && document.activeElement.matches('input[type="text"]');
  if (typing && tab === 'chat') { $('#sheet-body .lines')?.replaceWith(chatLines()); const lines = $('#sheet-body .lines'); lines.scrollTop = lines.scrollHeight; $('#sheet-body .channels')?.replaceWith(channelRow()); } else if (!typing && tab !== 'me') {
    const { scrollTop } = $('#sheet-body');
    render(false);
    if (tab !== 'chat') $('#sheet-body').scrollTop = scrollTop;
  }
}
const personName = (id) => (id === plaza.me.id ? profile.name : plaza.people.get(id)?.name ?? contacts.find((contact) => contact.id === id)?.name);
const pinText = ({ pin }) => {
  if (!pin) return '没有公开定位';
  const from = plaza.me.pin, where = nameOf(pin, cities);
  return `定位在${where}${pin.manual ? '（自己设置的）' : ''}${from ? `，离你${pin.exact && from.exact ? '' : '约'} ${distanceText(metresBetween(from, pin))}` : ''}`;
};
const face = ({ look }) => h('i', { style: { background: look.skin, 'border-color': look.outfit } });

function visit(point, options) { closeSheet(); plaza.teleport(point, options); paintHere(); }
function visitPerson(id) {
  const person = plaza.people.get(id);
  if (!person) return;
  visit({ lat: person.lat - 0.0035, lon: person.lon + 0.0035 }); // 站到旁边, 不要重叠
  plaza.me.heading = -Math.PI / 4;
}

const panels = {
  people() {
    const from = plaza.me.pin ?? plaza.me, distance = (person) => metresBetween(from, person.pin ?? person);
    const waiting = contacts.filter(({ relation }) => relation === 'asks');
    const away = contacts.filter(({ id, relation }) => relation === 'friend' && !plaza.people.has(id));
    const everyone = [...plaza.people.values()].sort((a, b) => (relationOf(b.id) === 'friend') - (relationOf(a.id) === 'friend') || distance(a) - distance(b));
    return [
      ...waiting.map(({ id, name }) => h('div', { class: 'row' }, h('div', {}, h('b', {}, name), h('small', {}, '想加你为好友')), h('button', { type: 'button', class: 'pill', onclick: () => send('friend', { id, on: true }) }, '同意'), h('button', { type: 'button', class: 'pill', onclick: () => send('friend', { id, on: false }) }, '忽略'))),
      ...everyone.map((person) => h('div', { class: 'row' }, face(person), h('div', {}, h('b', {}, person.name), relationOf(person.id) === 'friend' ? ' · 好友' : null, h('small', {}, `正在逛${nameOf(person, cities)}`), h('small', {}, pinText(person))),
        h('button', { type: 'button', class: 'pill', onclick: () => openPerson(person.id) }, '看看'))),
      ...away.map(({ id, name }) => h('div', { class: 'row' }, h('div', {}, h('b', {}, name), h('small', {}, '好友，现在不在线')), h('button', { type: 'button', class: 'pill', onclick: () => { tab = 'chat'; openChannel(id); } }, '私聊'))),
      !everyone.length && h('p', { class: 'hint' }, link.state === 'solo' ? '现在是单人模式：可以到处逛、留言，但看不到别人。服务器接上以后，大家会出现在这里。' : '现在没有别人在线。把这个网址发给朋友，一起来逛。'),
    ];
  },
  person() {
    const id = personOpen, person = plaza.people.get(id), relation = relationOf(id);
    if (!person) return h('p', { class: 'hint' }, 'TA 已经离开了');
    const befriend = { friend: '删除好友', asked: '已申请，点此撤回', asks: '同意加好友' }[relation] ?? '加好友';
    return [
      h('p', {}, `正在逛${nameOf(person, cities)}`), h('p', { class: 'hint' }, pinText(person)),
      h('div', { class: 'buttons' },
        h('button', { type: 'button', class: 'primary', onclick: () => visitPerson(id) }, '去 TA 身边'),
        h('button', { type: 'button', onclick: () => send('friend', { id, on: !['friend', 'asked'].includes(relation) }) }, befriend),
        relation === 'friend' && h('button', { type: 'button', onclick: () => { tab = 'chat'; personOpen = null; openChannel(id); } }, '私聊'),
        person.pin && h('button', { type: 'button', onclick: () => { closeSheet(); plaza.overview({ ...person.pin, lat: person.pin.lat, lon: person.pin.lon, height: 3e5 }); } }, '看 TA 的定位')),
      h('div', { class: 'buttons' },
        h('button', { type: 'button', class: 'danger', onclick: () => send('block', { id, on: true }) && notify(`已屏蔽 ${person.name}，你们互相看不见了`) }, '屏蔽'),
        h('button', { type: 'button', class: 'danger', onclick: () => send('report', { id }) }, '举报')),
    ];
  },
  chat() {
    const input = h('input', { type: 'text', maxlength: LIMITS.chat, placeholder: { near: '对附近的人说…', world: '对所有人说…' }[channel] ?? `对 ${personName(channel)} 说…`, 'aria-label': '要说的话', autocomplete: 'off', enterkeyhint: 'send' });
    return [channelRow(), chatLines(), h('form', { class: 'compose', onsubmit: (event) => {
      event.preventDefault();
      if (input.value.trim() && send('say', { to: channel, text: input.value })) input.value = '';
    } }, input, h('button', { class: 'primary' }, '发送'))];
  },
  posts() {
    const input = h('input', { type: 'text', maxlength: LIMITS.post, placeholder: `在${nameOf(plaza.me, cities)}留一句话…`, 'aria-label': '留言', autocomplete: 'off' });
    const list = [...plaza.posts.values()].sort((a, b) => b.at - a.at).slice(0, 100);
    return [
      h('form', { class: 'compose', onsubmit: (event) => { event.preventDefault(); const text = input.value; if (!text.trim()) return; input.blur(); if (send('post', { text })) $('#sheet-body .compose input').value = ''; } }, input, h('button', { class: 'primary' }, '留下')),
      ...list.map((post) => h('div', { class: 'row' }, h('div', {}, h('p', { class: 'post-text' }, post.text), h('small', {}, `${post.name} · ${nameOf(post, cities)} · ${new Date(post.at).toLocaleDateString('zh-CN')}`),
        h('div', { class: 'buttons' },
          h('button', { type: 'button', 'aria-pressed': String(post.liked), class: 'pill', onclick: () => send('like', { id: post.id, on: !post.liked }) }, `${post.liked ? '♥' : '♡'} ${post.likes || '赞'}`),
          h('button', { type: 'button', onclick: () => visit(post) }, '去那里'),
          post.author === plaza.me.id ? h('button', { type: 'button', class: 'danger', onclick: () => send('unpost', { id: post.id }) }, '删除') : h('button', { type: 'button', class: 'danger', onclick: () => send('report', { post: post.id }) }, '举报'))))),
      !list.length && h('p', { class: 'hint' }, '还没有人留言。话会钉在你现在站的地方，路过的人都能看到。'),
    ];
  },
  me() {
    const dress = () => { plaza.me.look = profile.look; plaza.touch(); keep(); send('dress', { name: profile.name, look: profile.look }); };
    const pin = plaza.me.pin;
    return [
      nameField((event) => { profile.name = cleanText(event.target.value, LIMITS.name) || profile.name; event.target.value = profile.name; plaza.me.name = profile.name; dress(); }),
      levelFields(setLevel),
      h('p', { class: 'hint' }, pin ? `现在的定位：${nameOf(pin, cities)}${pin.manual ? '（自己设置的）' : '，跟着这台设备走'}` : profile.level === 'hidden' ? '定位没有开启。' : '还没有拿到定位。'),
      h('div', { class: 'buttons' },
        h('button', { type: 'button', onclick: () => { profile.manual = { lat: plaza.me.lat, lon: plaza.me.lon }; if (profile.level === 'hidden') profile.level = 'area'; keep(); follow(); shareLocation(); render(); notify(`定位设在了${nameOf(plaza.me, cities)}`); } }, '把小人站的地方设为我的定位'),
        profile.level !== 'hidden' && h('button', { type: 'button', onclick: () => { profile.manual = null; setLevel(profile.level); render(); } }, '用设备的定位')),
      ...lookFields(dress),
      blocked.length > 0 && h('div', { class: 'field' }, h('span', {}, '屏蔽的人'), blocked.map(({ id, name }) => h('div', { class: 'row' }, h('div', {}, name), h('button', { type: 'button', class: 'pill', onclick: (event) => { if (send('block', { id, on: false })) event.target.closest('.row').remove(); } }, '取消屏蔽')))),
      h('p', { class: 'hint' }, '账号保存在这个浏览器里，清除浏览器数据后就找不回来了。'),
      eraseButton(),
    ];
  },
};
/** 注销不能反悔, 要按两次 */
function eraseButton() {
  const button = h('button', { type: 'button', class: 'danger', onclick: () => {
    if (button.dataset.sure) { send('erase'); return; }
    button.dataset.sure = '1';
    button.textContent = '再按一次：好友、私聊、留言都会删掉';
  } }, '注销账号');
  return h('div', { class: 'buttons' }, button);
}

const timeText = (at) => new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
const chatLines = () => h('div', { class: 'lines' }, (talk[channel] ?? []).map(({ from, name, text, at }) => h('p', { class: from === plaza.me.id ? 'mine' : '', title: timeText(at) },
  h('button', { type: 'button', onclick: () => from !== plaza.me.id && openPerson(from) }, name), text)),
!(talk[channel] ?? []).length && h('p', { class: 'hint' }, { near: '附近 60 公里内的人听得到。', world: '所有在线的人都听得到。' }[channel] ?? '只有你们两个人看得到。'));
const channelRow = () => h('div', { class: 'channels' }, [['near', '附近'], ['world', '世界'], ...contacts.filter(({ relation }) => relation === 'friend').map(({ id, name }) => [id, name])].map(([id, label]) => h('button', {
  type: 'button', class: 'pill', 'aria-pressed': String(id === channel), 'data-count': unread.get(id) || null, onclick: () => openChannel(id),
}, label)));
function openChannel(id) {
  channel = id;
  unread.delete(id);
  if (!['near', 'world'].includes(id)) link.send('letters', { id });
  render();
  paintHere();
}
function openPerson(id) {
  if (id === plaza.me.id) { openTab('me'); return; }
  tab = 'person';
  personOpen = id;
  render();
}

/** 点了地面, 或者一处城市、风景: 问一句要不要过去 */
function offer(name, go) {
  $('#notice').replaceChildren(h('span', {}, name), h('button', { type: 'button', onclick: () => { $('#notice').hidden = true; go(); } }, '去这里'));
  $('#notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('#notice').hidden = true; }, 6000);
}
const scatter = (point, metres) => walk(point, Math.random() * 2 * Math.PI, Math.random() * metres); // 大家去同一处时不要叠在一起
const goCity = (city) => visit(scatter(city, 1500));
/** 风景照着它最好看的方向看过去, 人站在镜头和风景之间 */
function goPlace({ at: [lat, lon, ground], heading }) { visit(scatter({ lat, lon }, 500), { heading, ground }); }

// ── 摇杆 ──────────────────────────────────────────────────
function setUpStick() {
  const pad = $('#stick'), knob = pad.firstElementChild;
  let finger = null;
  const move = (event) => {
    const box = pad.getBoundingClientRect(), reach = box.width / 2;
    let x = (event.clientX - box.left - reach) / reach, y = (event.clientY - box.top - reach) / reach;
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    knob.style.transform = `translate(${x * 36}px, ${y * 36}px)`;
    plaza.stick = { x, y: -y };
  };
  const release = (event) => { if (event.pointerId !== finger) return; finger = null; knob.style.transform = ''; plaza.stick = { x: 0, y: 0 }; };
  pad.addEventListener('pointerdown', (event) => { finger = event.pointerId; pad.setPointerCapture(finger); move(event); });
  pad.addEventListener('pointermove', (event) => { if (event.pointerId === finger) move(event); });
  for (const type of ['pointerup', 'pointercancel']) pad.addEventListener(type, release);
}

// ── 启动 ──────────────────────────────────────────────────
let movedAt = 0, movedTimer = 0;
/** 走路时一秒报五次位置, 停下时补报最后一次 */
function reportMove() {
  const push = () => {
    movedAt = performance.now();
    movedTimer = 0;
    const { lat, lon, heading, moving } = plaza.me;
    link?.send('move', { lat, lon, heading, moving });
    paintHere();
  };
  if (!movedTimer) movedTimer = setTimeout(push, Math.max(0, 200 - (performance.now() - movedAt)));
}

async function boot() {
  if (!window.Cesium) return; // startup.js 已经说明了原因
  try {
    earth = createEarth($('#earth'), {
      pick: (item) => (item.at ? offer(item.name, () => goPlace(item)) : offer(item.zh, () => goCity(item))),
      hover() {}, move() {}, layer() {}, exit() {}, broken: () => notify('画面停住了，请刷新页面', 3600),
    });
  } catch (error) {
    console.error(error);
    document.body.append(h('p', { class: 'fatal' }, '这个浏览器没有开启 WebGL，显示不了三维画面。请换用新版 Chrome、Edge、Safari 或 Firefox，并打开硬件加速。'));
    return;
  }
  earth.setLayer('blueMarble');
  plaza = createPlaza(earth, $('#stage'), {
    moved: reportMove, pickPerson: openPerson,
    pickPost: (id) => { openTab('posts'); const post = plaza.posts.get(id); if (post) notify(`${post.name}：${post.text}`, 8); },
    pickGround: (point) => { if (plaza.view.mode === 'globe') offer(nameOf(point, cities), () => visit(point)); else if (tab) closeSheet(); },
    mode: (mode) => { document.body.classList.toggle('globe', mode === 'globe'); $('#overview').textContent = mode === 'globe' ? '回到小人身边' : '看整个地球'; },
  });
  plaza.relationOf = relationOf;
  earth.insets = () => ({ left: 8, top: 110, right: innerWidth - 8, bottom: innerHeight - 90, blocked: plaza.covered });
  link = createLink(serverUrl({ url: $('meta[name="meet-server"]').content, page: $('meta[name="meet-server"]').dataset.page }, window.location), {
    hello: () => ({ name: profile.name, look: profile.look, at: { lat: plaza.me.lat, lon: plaza.me.lon }, location: location() }),
    on: receive, onState: () => { paintHere(); refresh(); },
  });
  window.earthPlaza = { earth, plaza, link }; // 方便在控制台里试
  openDoor();
  setUpStick();
  $('#sheet').addEventListener('pointerdown', () => { pressing = true; });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => setTimeout(() => { pressing = false; if (stale) { stale = false; refresh(); } }, 60));
  $('#tabs').addEventListener('click', ({ target }) => { const name = target.dataset.tab; if (name) { if (tab === name) closeSheet(); else openTab(name); } });
  $('#sheet-close').addEventListener('click', closeSheet);
  $('#overview').addEventListener('click', () => { if (plaza.view.mode === 'globe') plaza.setMode('walk'); else plaza.overview(); });
  $('#go-home').addEventListener('click', () => plaza.me.pin && visit(nearHome(plaza.me.pin)));
  $('#stroll').addEventListener('click', () => { const place = any(PLACES); goPlace(place); notify(`${place.name}：${place.text}`, 9); });
  $('#emotes').addEventListener('click', ({ target }) => { const { emote } = target.dataset; if (emote) { plaza.emote(plaza.me.id, emote); link.send('emote', { emote }); } });
  setTimeout(() => $('#loading').classList.add('done'), 600);

  let index = null;
  const box = createSearchBox($('#search-input'), $('#search-results'), {
    getIndex: () => index ??= buildIndex([
      ...cities.map((city) => ({ label: city.zh, hint: city.country, kind: '城市', weight: cityWeight(city.pop), keys: [city.zh, city.en, city.pinyin], also: [city.country], go: () => goCity(city) })),
      ...PLACES.map((place) => ({ label: place.name, hint: place.kind, kind: '风景', weight: 0.9, keys: [place.name, place.en, ...place.aliases], go: () => goPlace(place) })),
    ]),
    partial: () => !cities.length, onPick: ({ go }) => { $('#search-input').value = ''; go(); },
  });
  try {
    const { rows } = await (await fetch('data/cities.json')).json();
    earth.setCities(rows.map(([zh, en, pinyin, country, continent, lat, lon, pop]) => ({ zh, en, pinyin, country, continent, lat, lon, pop })));
    cities = earth.cities;
    index = null;
    box.refresh();
    paintHere();
  } catch (error) { console.error(error); notify('城市数据没有加载出来，请刷新页面'); }
}
boot();

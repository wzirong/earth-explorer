// 和广场服务器的连接。连不上 (例如放在 GitHub Pages 上, 没有服务器) 就先单人逛, 后台隔一阵再试
import { LIMITS, cleanText } from './rules.js';

const PATIENCE = 6000;   // 第一次连接等这么久还没通, 就先单人逛
const GIVE_UP = 90000;   // 免费的服务器没人时会睡着, 叫醒它要一分钟左右, 所以连接先不掐断
const HEARTBEAT = 60000; // 大家都站着不动时也让服务器知道还有人, 不要睡过去

/** 服务器在哪。页面放在 page 这个网址上时用写好的 url; 放在别处 (自己电脑、服务器自己发的网页) 就是发来页面的那台 */
export function serverUrl({ url, page }, { protocol, host }) {
  if (url && (!page || page === host)) return url;
  if (host.endsWith('.github.io')) return null; // 那里只能放网页
  return /^https?:$/.test(protocol) ? `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws` : null;
}

// 隐私模式下浏览器可能不让存东西, 不影响使用
export const shelf = {
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch { /* 同上 */ } },
};

/** hello(): 进场时要报上的名字、形象、位置; on(消息); onState('connecting' | 'online' | 'solo' | 'lost' | 'ended') */
export function createLink(url, { hello, on, onState }) {
  const keyName = `meet-key:${url}`; // 每台服务器一把钥匙, 不会把这家的拿给那家看
  let opened = 0;
  let socket = null, state = 'connecting', attempts = 0, retry = 0, ended = false, solo = null;
  const become = (next) => { if (state !== next) { state = next; onState(next); } };

  function goSolo() {
    if (solo || state === 'online') return;
    solo = createSolo(hello(), on);
    become('solo');
  }

  function connect() {
    if (ended) return;
    const line = socket = new WebSocket(url);
    const patience = setTimeout(() => { if (state === 'connecting') goSolo(); }, PATIENCE);
    const giveUp = setTimeout(() => { if (line.readyState === WebSocket.CONNECTING) line.close(); }, GIVE_UP);
    line.onopen = () => line.send(JSON.stringify({ type: 'hello', token: shelf.get(keyName) ?? undefined, ...hello() }));
    line.onmessage = ({ data }) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (line !== socket) return;
      if (message.type === 'welcome') {
        if (message.token) shelf.set(keyName, message.token);
        attempts = 0;
        solo = null;
        on(message);
        become('online');
        return;
      }
      if (message.type === 'error' && message.code === 'token') { shelf.set(keyName, null); line.send(JSON.stringify({ type: 'hello', ...hello() })); return; }
      if (message.type === 'replaced' || message.type === 'erased') {
        ended = true;
        if (message.type === 'erased') shelf.set(keyName, null);
      }
      on(message);
    };
    line.onclose = () => {
      clearTimeout(patience);
      clearTimeout(giveUp);
      if (line !== socket) return;
      if (ended) { become('ended'); return; }
      if (state === 'online') become('lost');
      if (state === 'connecting') goSolo();
      retry = setTimeout(connect, Math.min(attempts < 12 ? 8000 : 60000, 1000 * 2 ** attempts++) * (0.7 + 0.6 * Math.random()));
    };
  }

  setInterval(() => { if (state === 'online' && socket.readyState === WebSocket.OPEN) socket.send('{"type":"here"}'); }, HEARTBEAT);

  // 手机从后台回来: 不等计时, 马上重连
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || ended || !url || !socket || socket.readyState !== WebSocket.CLOSED) return;
    clearTimeout(retry);
    connect();
  });

  return {
    open() { opened = performance.now(); if (url) connect(); else goSolo(); },
    get state() { return state; },
    /** 刚来一两分钟、服务器可能正在醒 */
    get waking() { return Boolean(url) && performance.now() - opened < 120000; },
    /** 送出去了返回 true */
    send(type, rest = {}) {
      if (state === 'solo') { solo.receive({ type, ...rest }); return true; }
      if (state !== 'online' || socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify({ type, ...rest }));
      return true;
    },
  };
}

/** 单人模式: 留言存在自己的浏览器里, 说的话只有自己看见 */
function createSolo({ at, name }, on) {
  const id = 'me', SHELF = 'meet-solo-posts';
  let posts = shelf.get(SHELF) ?? [], here = at, called = name;
  const save = () => shelf.set(SHELF, posts);
  on({ type: 'welcome', id, people: [], contacts: [], blocked: [], posts, talk: [] });
  const acts = {
    move({ lat, lon }) { here = { lat, lon }; },
    dress({ name: next }) { called = next; },
    say({ to, text }) { const words = cleanText(text, LIMITS.chat); if (words) on({ type: 'said', from: id, name: called, to, text: words, at: Date.now() }); },
    post({ text }) {
      const words = cleanText(text, LIMITS.post);
      if (!words) return;
      const post = { id: `solo-${Date.now()}`, author: id, name: called, text: words, ...here, at: Date.now(), likes: 0, liked: false };
      posts = [post, ...posts].slice(0, 200);
      save();
      on({ type: 'post', post });
    },
    unpost({ id: gone }) { posts = posts.filter((post) => post.id !== gone); save(); on({ type: 'unpost', id: gone }); },
    like({ id: liked, on: yes }) {
      posts = posts.map((post) => (post.id === liked ? { ...post, liked: yes, likes: yes ? 1 : 0 } : post));
      save();
      on({ type: 'post', post: posts.find((post) => post.id === liked) });
    },
    erase() { posts = []; save(); on({ type: 'erased' }); },
  };
  return { receive: (message) => acts[message.type]?.(message) };
}

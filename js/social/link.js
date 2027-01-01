// 和广场服务器的连接。连不上 (例如放在 GitHub Pages 上, 没有服务器) 就先单人逛, 后台隔一阵再试
import { LIMITS, cleanText } from './rules.js';

const PATIENCE = 6000; // 第一次连接最多等这么久

/** 服务器在哪: 页面里写了就用写的, 否则就是发来这个页面的那台 */
export function serverUrl(meta, { protocol, host }) {
  if (meta) return meta;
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
    const patience = setTimeout(() => { if (line.readyState === WebSocket.CONNECTING) line.close(); }, PATIENCE);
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
      if (line !== socket) return;
      if (ended) { become('ended'); return; }
      if (state === 'online') become('lost');
      if (state === 'connecting') goSolo();
      retry = setTimeout(connect, Math.min(60000, 1000 * 2 ** attempts++) * (0.7 + 0.6 * Math.random()));
    };
  }

  // 手机从后台回来: 不等计时, 马上重连
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || ended || !url || !socket || socket.readyState !== WebSocket.CLOSED) return;
    clearTimeout(retry);
    connect();
  });

  return {
    open() { if (url) connect(); else goSolo(); },
    get state() { return state; },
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

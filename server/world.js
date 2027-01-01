// 广场本身: 谁在线、谁在哪、谁能看见谁。不碰网络, 由 test/social-world.test.js 覆盖
import { EMOTES, LEVELS, LIMITS, NEAR_METRES, cleanLook, cleanPoint, cleanText, coarsen, metresBetween } from '../js/social/rules.js';

const FAR_EVERY = 10;      // 离得远的人, 每隔这么多拍才报一次位置
const CLOSE_METRES = 3e5;
const PACE = { // 每种动作: [一口气最多几次, 每秒恢复几次]
  move: [30, 15], say: [6, 0.5], post: [3, 0.05], report: [5, 0.05], friend: [10, 0.3], dress: [10, 1], locate: [10, 0.5], emote: [6, 1], other: [20, 3],
};

export class World {
  constructor(store, { now = Date.now, capacity = 500 } = {}) {
    Object.assign(this, { store, now, capacity, beat: 0, online: new Map(), talk: [] });
  }

  /** 来了一条连接。send 发一条消息, close 断开它。返回 { receive(消息), leave() } */
  connect(send, close) {
    const guest = { send, close, me: null, tokens: new Map() };
    return { receive: (message) => this.#receive(guest, message), leave: () => this.#leave(guest) };
  }

  #allow(guest, kind) {
    const [burst, rate] = PACE[kind] ?? PACE.other, name = PACE[kind] ? kind : 'other', now = this.now();
    const jar = guest.tokens.get(name) ?? { left: burst, at: now };
    jar.left = Math.min(burst, jar.left + ((now - jar.at) / 1000) * rate);
    jar.at = now;
    guest.tokens.set(name, jar);
    if (jar.left < 1) return false;
    jar.left -= 1;
    return true;
  }

  #receive(guest, message) {
    const type = message?.type;
    if (typeof type !== 'string') return;
    if (!guest.me) { if (type === 'hello') this.#enter(guest, message); return; }
    const act = Object.hasOwn(ACTIONS, type) ? ACTIONS[type] : null;
    if (!act) return;
    if (!this.#allow(guest, type)) {
      if (type !== 'move') guest.send({ type: 'error', code: 'slow', text: '太快了，歇一下再试' });
      return;
    }
    act.call(this, guest, message);
  }

  #enter(guest, { token, name, look, at, location }) {
    const known = typeof token === 'string' ? this.store.signIn(token) : null;
    if (!known && token) { guest.send({ type: 'error', code: 'token', text: '这个账号已经不在了' }); return; }
    if (!this.online.has(known?.id) && this.online.size >= this.capacity) { guest.send({ type: 'error', code: 'full', text: '广场满员了，过一会儿再来' }); guest.close(); return; }
    const fresh = { name: cleanText(name, LIMITS.name) || '旅行者', look: cleanLook(look) };
    const account = known ?? this.store.signUp(fresh.name, fresh.look, this.now());
    if (known) this.store.dress(known.id, fresh.name, fresh.look);
    const old = this.online.get(account.id); // 同一个人又开了一个窗口: 旧的让位
    if (old) { old.guest.me = null; old.guest.send({ type: 'replaced' }); old.guest.close(); }
    const me = {
      id: account.id, ...fresh, guest, at: cleanPoint(at) ?? { lat: 35.3, lon: 138.73 }, heading: 0, moving: false, changed: false, due: false,
      location: readLocation(location), apart: this.store.apart(account.id),
    };
    guest.me = me;
    this.online.set(me.id, me);
    const here = this.#others(me);
    guest.send({
      type: 'welcome', id: me.id, token: known ? undefined : account.token,
      people: here.map((person) => this.#seenBy(person, me)),
      contacts: this.#contacts(me), blocked: this.store.blocked(me.id),
      posts: this.store.posts(me.id).filter((post) => !me.apart.has(post.author)),
      talk: this.talk.filter((line) => !me.apart.has(line.from)),
    });
    for (const person of here) person.guest.send({ type: 'person', person: this.#seenBy(me, person) });
  }

  #leave(guest) {
    const { me } = guest;
    if (!me) return;
    guest.me = null;
    this.online.delete(me.id);
    for (const person of this.#others(me)) person.guest.send({ type: 'left', id: me.id });
  }

  /** 在线的、和我没有互相屏蔽的其他人 */
  #others(me) { return [...this.online.values()].filter((person) => person !== me && !me.apart.has(person.id)); }

  /** viewer 眼里的 person。精确定位只有好友拿得到, 其余的人拿到的已经是模糊过的 */
  #seenBy(person, viewer) {
    const { id, name, look, at, heading, moving, location } = person;
    let pin = null;
    if (location.level !== 'hidden') {
      const exact = location.level === 'friends' && this.store.relation(viewer.id, id) === 'friend';
      pin = { ...(exact ? location.point : coarsen(location.point)), exact, manual: location.manual };
    }
    return { id, name, look, ...at, heading, moving, pin };
  }

  #contacts(me) {
    return this.store.contacts(me.id).filter((id) => !me.apart.has(id)).map((id) => {
      const relation = this.store.relation(me.id, id);
      return { id, name: this.store.user(id).name, relation, unread: relation === 'friend' ? this.store.unread(me.id, id) : 0 };
    });
  }

  #announce(me) { for (const person of this.#others(me)) person.guest.send({ type: 'person', person: this.#seenBy(me, person) }); }

  /** 两个人的关系变了, 双方都更新: 名单, 还有对方的定位有多细 */
  #relate(me, otherId) {
    const other = this.online.get(otherId);
    me.guest.send({ type: 'contacts', contacts: this.#contacts(me) });
    if (!other) return;
    other.guest.send({ type: 'contacts', contacts: this.#contacts(other) });
    if (me.apart.has(otherId)) return;
    me.guest.send({ type: 'person', person: this.#seenBy(other, me) });
    other.guest.send({ type: 'person', person: this.#seenBy(me, other) });
  }

  /** 每 200 毫秒一拍: 把这一拍动过的人, 一并告诉看得见他们的人 */
  tick() {
    const far = ++this.beat % FAR_EVERY === 0;
    const movers = [...this.online.values()].filter((person) => person.changed || (far && person.due));
    if (!movers.length) return;
    for (const viewer of this.online.values()) {
      const moves = [];
      for (const person of movers) {
        if (person === viewer || viewer.apart.has(person.id)) continue;
        const close = metresBetween(viewer.at, person.at) < CLOSE_METRES;
        if (close ? !person.changed && !far : !far) continue;
        moves.push([person.id, person.at.lat, person.at.lon, person.heading, person.moving ? 1 : 0]);
      }
      if (moves.length) viewer.guest.send({ type: 'moves', moves });
    }
    for (const person of movers) { person.due = far ? false : person.due || person.changed; person.changed = false; }
  }

  // ── 各种动作 ────────────────────────────────────────────
  move({ me }, { lat, lon, heading, moving }) {
    const at = cleanPoint({ lat, lon });
    if (!at) return;
    Object.assign(me, { at, heading: Number.isFinite(heading) ? Number((heading % (2 * Math.PI)).toFixed(3)) : 0, moving: Boolean(moving), changed: true });
  }

  dress({ me }, { name, look }) {
    Object.assign(me, { name: cleanText(name, LIMITS.name) || me.name, look: cleanLook(look) });
    this.store.dress(me.id, me.name, me.look);
    this.#announce(me);
  }

  locate({ me }, { location }) {
    me.location = readLocation(location);
    this.#announce(me);
  }

  emote({ me }, { emote }) {
    if (!EMOTES.includes(emote)) return;
    for (const person of this.#others(me)) if (metresBetween(me.at, person.at) < NEAR_METRES) person.guest.send({ type: 'emote', id: me.id, emote });
  }

  say(guest, { to, text: raw }) {
    const { me } = guest, text = cleanText(raw, LIMITS.chat), at = this.now();
    if (!text) return;
    const line = { type: 'said', from: me.id, name: me.name, to, text, at };
    if (to === 'world') {
      this.talk.push(line);
      if (this.talk.length > 50) this.talk.shift();
    }
    if (to === 'world' || to === 'near') {
      guest.send(line);
      for (const person of this.#others(me)) if (to === 'world' || metresBetween(me.at, person.at) < NEAR_METRES) person.guest.send(line);
      return;
    }
    if (typeof to !== 'string' || me.apart.has(to) || this.store.relation(me.id, to) !== 'friend') { guest.send({ type: 'error', code: 'friend', text: '互相加了好友才能私聊' }); return; }
    this.store.write(me.id, to, text, at);
    guest.send(line);
    this.online.get(to)?.guest.send(line);
  }

  letters(guest, { id }) {
    if (typeof id !== 'string' || this.store.relation(guest.me.id, id) !== 'friend') return;
    this.store.read(guest.me.id, id, this.now());
    guest.send({ type: 'letters', id, letters: this.store.letters(guest.me.id, id) });
  }

  read({ me }, { id }) { if (typeof id === 'string') this.store.read(me.id, id, this.now()); }

  friend({ me }, { id, on }) {
    if (typeof id !== 'string' || id === me.id || me.apart.has(id) || !this.store.user(id)) return;
    if (on) this.store.befriend(me.id, id); else this.store.unfriend(me.id, id);
    this.#relate(me, id);
  }

  block(guest, { id, on }) {
    const { me } = guest;
    if (typeof id !== 'string' || id === me.id || !this.store.user(id)) return;
    const other = this.online.get(id);
    if (on) { this.store.block(me.id, id); this.store.unfriend(me.id, id); } else this.store.unblock(me.id, id);
    me.apart = this.store.apart(me.id);
    if (other) other.apart = this.store.apart(id);
    guest.send({ type: 'blocked', blocked: this.store.blocked(me.id) });
    if (me.apart.has(id)) {
      guest.send({ type: 'gone', id });
      other?.guest.send({ type: 'gone', id: me.id });
    }
    this.#relate(me, id);
  }

  report(guest, { id, post }) {
    const about = typeof post === 'string' ? this.store.post(post, guest.me.id) : null, user = about?.author ?? id;
    if (typeof user !== 'string' || !this.store.user(user)) return;
    this.store.report(guest.me.id, user, about?.id ?? null, about?.text ?? null, this.now());
    guest.send({ type: 'notice', text: '已收到举报' });
  }

  post(guest, { text: raw }) {
    const { me } = guest, text = cleanText(raw, LIMITS.post);
    if (!text) return;
    const id = this.store.addPost(me.id, text, me.at, this.now());
    for (const person of [me, ...this.#others(me)]) person.guest.send({ type: 'post', post: this.store.post(id, person.id) });
  }

  unpost({ me }, { id }) {
    if (typeof id !== 'string' || !this.store.removePost(id, me.id)) return;
    for (const person of this.online.values()) person.guest.send({ type: 'unpost', id });
  }

  like({ me }, { id, on }) {
    const post = typeof id === 'string' && this.store.post(id, me.id);
    if (!post || me.apart.has(post.author)) return;
    this.store.like(id, me.id, Boolean(on));
    for (const person of [me, ...this.#others(me)]) if (!person.apart.has(post.author)) person.guest.send({ type: 'post', post: this.store.post(id, person.id) });
  }

  /** 注销: 账号、好友、私聊、留言一并删掉 */
  erase(guest) {
    const { me } = guest, mine = this.store.posts(me.id).filter((post) => post.author === me.id);
    const contacts = this.store.contacts(me.id);
    this.#leave(guest);
    this.store.erase(me.id);
    this.talk = this.talk.filter((line) => line.from !== me.id);
    for (const person of this.online.values()) for (const { id } of mine) person.guest.send({ type: 'unpost', id });
    for (const id of contacts) { const friend = this.online.get(id); friend?.guest.send({ type: 'contacts', contacts: this.#contacts(friend) }); }
    guest.send({ type: 'erased' });
    guest.close();
  }
}

const ACTIONS = Object.fromEntries(['move', 'dress', 'locate', 'emote', 'say', 'letters', 'read', 'friend', 'block', 'report', 'post', 'unpost', 'like', 'erase'].map((name) => [name, World.prototype[name]]));

function readLocation(location) {
  const level = LEVELS.includes(location?.level) ? location.level : 'hidden', point = cleanPoint(location);
  return level === 'hidden' || !point ? { level: 'hidden' } : { level, point: level === 'area' ? coarsen(point) : point, manual: Boolean(location.manual) };
}

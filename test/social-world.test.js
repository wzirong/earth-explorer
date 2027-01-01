import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.js';
import { World } from '../server/world.js';
import { coarsen } from '../js/social/rules.js';

const HOME = { lat: 31.23041, lon: 121.47372 };
function plaza(options) {
  let time = 1e6;
  const store = openStore(), world = new World(store, { now: () => time, ...options });
  return {
    store, world, wait: (ms) => { time += ms; },
    join(name, extra = {}) {
      const inbox = [], line = world.connect((message) => inbox.push(structuredClone(message)), () => { person.closed = true; });
      const person = {
        inbox, closed: false, leave: line.leave, send: (type, rest) => line.receive({ type, ...rest }),
        last: (type) => inbox.findLast((message) => message.type === type), count: (type) => inbox.filter((message) => message.type === type).length,
      };
      line.receive({ type: 'hello', name, at: { lat: 35, lon: 138 }, ...extra });
      Object.assign(person, person.last('welcome'));
      return person;
    },
  };
}
const befriend = (a, b) => { a.send('friend', { id: b.id, on: true }); b.send('friend', { id: a.id, on: true }); };

test('进出广场, 大家都知道; 用钥匙回来还是同一个人', () => {
  const { join } = plaza();
  const a = join('小明'), b = join('小红');
  assert.equal(b.people[0].name, '小明');
  assert.equal(a.last('person').person.name, '小红');
  b.leave();
  assert.equal(a.last('left').id, b.id);
  const again = join('小红红', { token: b.token });
  assert.equal(again.id, b.id);
  assert.equal(a.last('person').person.name, '小红红');
  const other = join('小红红', { token: b.token });
  assert.ok(again.last('replaced') && again.closed);
  again.leave(); // 旧窗口断开, 不能把新窗口也踢下线
  assert.equal(join('路人').people.length, 2);
  assert.equal(other.id, b.id);
  assert.equal(join('骗子', { token: 'x' }).last('error').code, 'token');
});

test('定位: 藏起来的谁也看不到, 精确的只给好友', () => {
  const { join } = plaza();
  const exact = { level: 'friends', ...HOME }, a = join('小明', { location: exact }), b = join('小红'), c = join('小刚', { location: { level: 'hidden', ...HOME } });
  const pinOf = (viewer) => (viewer.inbox.findLast(({ type, person }) => type === 'person' && person.id === a.id)?.person ?? viewer.people.find(({ id }) => id === a.id)).pin;
  assert.deepEqual(pinOf(b), { ...coarsen(HOME), exact: false, manual: false });
  assert.equal(a.last('person').person.pin, null);
  a.send('friend', { id: b.id, on: true });
  assert.equal(pinOf(b).exact, false, '只是一方加了, 还不算好友');
  b.send('friend', { id: a.id, on: true });
  assert.deepEqual(pinOf(b), { ...HOME, exact: true, manual: false });
  assert.equal(pinOf(c).exact, false);
  b.send('friend', { id: a.id, on: false });
  assert.equal(pinOf(b).exact, false, '删了好友, 马上变回大概位置');
  a.send('locate', { location: { level: 'hidden' } });
  assert.equal(pinOf(b), null);
  assert.ok(![b, c].some(({ inbox }) => JSON.stringify(inbox.filter(({ person }) => !person?.pin?.exact)).includes('31.23041')));
});

test('位置: 近处的每拍都报, 远处的隔一阵报一次, 最后停在哪总会知道', () => {
  const { join, world } = plaza();
  const a = join('小明'), near = join('近', { at: { lat: 35.01, lon: 138 } }), far = join('远', { at: { lat: -30, lon: 0 } });
  a.send('move', { lat: 35.001, lon: 138, heading: 1, moving: true });
  world.tick();
  assert.deepEqual(near.last('moves').moves, [[a.id, 35.001, 138, 1, 1]]);
  assert.equal(far.last('moves'), undefined);
  for (let i = 0; i < 10; i++) world.tick();
  assert.deepEqual(far.last('moves').moves, [[a.id, 35.001, 138, 1, 1]]);
  const before = far.count('moves') + near.count('moves');
  for (let i = 0; i < 30; i++) world.tick();
  assert.equal(far.count('moves') + near.count('moves'), before, '没人动就不发');
  a.send('move', { lat: 999, lon: 0 });
  world.tick();
  assert.equal(near.count('moves') + far.count('moves'), before);
});

test('聊天: 附近、世界、好友私聊', () => {
  const { join, wait } = plaza();
  const a = join('小明'), near = join('近'), far = join('远', { at: { lat: -30, lon: 0 } });
  a.send('say', { to: 'near', text: '嗨' });
  assert.equal(near.last('said').text, '嗨');
  assert.equal(far.last('said'), undefined);
  a.send('say', { to: 'world', text: '大家好' });
  assert.equal(far.last('said').text, '大家好');
  assert.equal(join('后来').talk[0].text, '大家好');
  a.send('say', { to: far.id, text: '悄悄话' });
  assert.equal(a.last('error').code, 'friend');
  befriend(a, far);
  far.leave();
  wait(5000);
  a.send('say', { to: far.id, text: '你在吗' });
  const back = join('远', { token: far.token });
  assert.equal(back.contacts[0].unread, 1);
  wait(1);
  back.send('letters', { id: a.id });
  assert.equal(back.last('letters').letters[0].text, '你在吗');
  near.send('letters', { id: a.id });
  assert.equal(near.last('letters'), undefined);
  for (let i = 0; i < 10; i++) a.send('say', { to: 'world', text: `刷屏${i}` });
  assert.equal(a.last('error').code, 'slow');
});

test('屏蔽: 两边互相看不见, 对方的留言和话也不见了', () => {
  const { join, world } = plaza();
  const a = join('小明'), b = join('小红');
  befriend(a, b);
  b.send('post', { text: '到此一游' });
  a.send('block', { id: b.id, on: true });
  assert.equal(a.last('gone').id, b.id);
  assert.equal(b.last('gone').id, a.id);
  assert.deepEqual(b.last('contacts').contacts, []);
  const before = a.inbox.length;
  b.send('say', { to: 'world', text: '听得到吗' });
  b.send('move', { lat: 35, lon: 138.001 });
  b.send('friend', { id: a.id, on: true });
  world.tick();
  assert.equal(a.inbox.length, before);
  a.leave();
  const again = join('小明', { token: a.token });
  assert.deepEqual([again.people, again.posts, again.talk, again.blocked[0].name], [[], [], [], '小红']);
  again.send('block', { id: b.id, on: false });
  assert.equal(again.last('person').person.id, b.id);
});

test('留言: 钉在站着的地方, 能点赞, 只有自己能删; 举报留底', () => {
  const { join, store } = plaza();
  const a = join('小明'), b = join('小红');
  a.send('post', { text: '富士山真高' });
  const { post } = b.last('post');
  assert.deepEqual([post.lat, post.lon, post.likes], [35, 138, 0]);
  b.send('like', { id: post.id, on: true });
  b.send('like', { id: post.id, on: true });
  assert.deepEqual([a.last('post').post.likes, a.last('post').post.liked, b.last('post').post.liked], [1, false, true]);
  b.send('unpost', { id: post.id });
  assert.equal(a.last('unpost'), undefined);
  b.send('report', { post: post.id });
  assert.equal(store.reports()[0].quote, '富士山真高');
  a.send('unpost', { id: post.id });
  assert.equal(b.last('unpost').id, post.id);
});

test('注销: 什么都不留下', () => {
  const { join, store } = plaza();
  const a = join('小明'), b = join('小红');
  befriend(a, b);
  a.send('post', { text: '到此一游' });
  a.send('say', { to: b.id, text: '再见' });
  a.send('erase');
  assert.ok(a.last('erased') && a.closed);
  assert.deepEqual([b.last('contacts').contacts, store.posts(b.id), store.letters(a.id, b.id), store.user(a.id)], [[], [], [], undefined]);
  assert.equal(b.last('left').id, a.id);
});

test('乱来的消息不会让服务器出错; 满员了进不来', () => {
  const { join } = plaza({ capacity: 1 });
  const a = join('小明');
  for (const message of [{ type: 'constructor' }, { type: '__proto__' }, { type: 'tick' }, { type: 'like', id: {} }, { type: 'friend', id: 5 }, { type: 'say' }, { type: 'say', to: { x: 1 }, text: 'x' }, { type: 'block', id: null, on: true }, { type: 'report' }, { type: 7 }]) a.send(message.type, message);
  assert.equal(join('小红').last('error').code, 'full');
});

// 存下来的东西: 账号、好友、屏蔽、举报、私聊、留言。用 Node 自带的 SQLite, 就一个文件
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const digest = (token) => createHash('sha256').update(token).digest('hex');
export const newId = () => randomBytes(8).toString('hex');

export function openStore(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, look TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL REFERENCES users ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users ON DELETE CASCADE, seen INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (a, b));
    CREATE TABLE IF NOT EXISTS blocks (a TEXT NOT NULL REFERENCES users ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (a, b));
    CREATE TABLE IF NOT EXISTS letters (id INTEGER PRIMARY KEY, a TEXT NOT NULL REFERENCES users ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users ON DELETE CASCADE, text TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS letters_pair ON letters (a, b, at);
    CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES users ON DELETE CASCADE, text TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS likes (post TEXT NOT NULL REFERENCES posts ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (post, user));
    CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, reporter TEXT NOT NULL, user TEXT NOT NULL, post TEXT, quote TEXT, at INTEGER NOT NULL);
  `);
  const cache = new Map();
  const q = (sql) => { if (!cache.has(sql)) cache.set(sql, db.prepare(sql)); return cache.get(sql); };
  const account = (row) => row && { id: row.id, name: row.name, look: JSON.parse(row.look) };
  const post = (row) => row && { id: row.id, author: row.author, name: row.name, text: row.text, lat: row.lat, lon: row.lon, at: row.at, likes: row.likes, liked: Boolean(row.liked) };
  const POSTS = `SELECT p.*, u.name, (SELECT COUNT(*) FROM likes WHERE post = p.id) AS likes, EXISTS (SELECT 1 FROM likes WHERE post = p.id AND user = ?1) AS liked
    FROM posts p JOIN users u ON u.id = p.author`;

  return {
    close: () => db.close(),
    // 钥匙只有用户自己的浏览器里有, 这里只存它的摘要
    signUp(name, look, now) {
      const id = newId(), token = randomBytes(24).toString('base64url');
      q('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run(id, digest(token), name, JSON.stringify(look), now);
      return { id, token, name, look };
    },
    signIn: (token) => account(q('SELECT * FROM users WHERE token = ?').get(digest(token))),
    user: (id) => account(q('SELECT * FROM users WHERE id = ?').get(id)),
    dress: (id, name, look) => q('UPDATE users SET name = ?, look = ? WHERE id = ?').run(name, JSON.stringify(look), id),
    erase: (id) => q('DELETE FROM users WHERE id = ?').run(id), // 好友、留言、私聊都跟着删

    /** 两人的关系, 从 a 看: friend 互加了, asked 我加了 TA, asks TA 加了我 */
    relation(a, b) {
      const mine = q('SELECT 1 FROM friends WHERE a = ? AND b = ?').get(a, b), theirs = q('SELECT 1 FROM friends WHERE a = ? AND b = ?').get(b, a);
      if (mine) return theirs ? 'friend' : 'asked';
      return theirs ? 'asks' : null;
    },
    befriend: (a, b) => q('INSERT OR IGNORE INTO friends (a, b) VALUES (?, ?)').run(a, b),
    unfriend: (a, b) => q('DELETE FROM friends WHERE (a = ?1 AND b = ?2) OR (a = ?2 AND b = ?1)').run(a, b),
    /** 好友, 以及等着回应的 */
    contacts: (id) => q('SELECT b AS id FROM friends WHERE a = ?1 UNION SELECT a FROM friends WHERE b = ?1').all(id).map((row) => row.id),

    block: (a, b) => q('INSERT OR IGNORE INTO blocks VALUES (?, ?)').run(a, b),
    unblock: (a, b) => q('DELETE FROM blocks WHERE a = ? AND b = ?').run(a, b),
    blocked: (id) => q('SELECT u.id, u.name FROM blocks b JOIN users u ON u.id = b.b WHERE b.a = ?').all(id).map(({ id: who, name }) => ({ id: who, name })),
    /** 谁屏蔽了谁都一样: 两边互相看不见 */
    apart: (id) => new Set(q('SELECT b AS id FROM blocks WHERE a = ?1 UNION SELECT a FROM blocks WHERE b = ?1').all(id).map((row) => row.id)),
    report: (reporter, user, postId, quote, now) => q('INSERT INTO reports (reporter, user, post, quote, at) VALUES (?, ?, ?, ?, ?)').run(reporter, user, postId, quote, now),
    reports: () => q('SELECT * FROM reports ORDER BY id').all(),

    write: (a, b, text, now) => q('INSERT INTO letters (a, b, text, at) VALUES (?, ?, ?, ?)').run(a, b, text, now),
    letters: (a, b) => q('SELECT a AS "from", text, at FROM letters WHERE (a = ?1 AND b = ?2) OR (a = ?2 AND b = ?1) ORDER BY id DESC LIMIT 60').all(a, b).reverse().map((row) => ({ ...row })),
    read: (a, b, now) => q('UPDATE friends SET seen = ? WHERE a = ? AND b = ?').run(now, a, b),
    unread: (a, b) => q('SELECT COUNT(*) AS n FROM letters WHERE a = ?2 AND b = ?1 AND at > COALESCE((SELECT seen FROM friends WHERE a = ?1 AND b = ?2), 0)').get(a, b).n,

    addPost(author, text, { lat, lon }, now) {
      const id = newId();
      q('INSERT INTO posts VALUES (?, ?, ?, ?, ?, ?)').run(id, author, text, lat, lon, now);
      return id;
    },
    post: (id, viewer) => post(q(`${POSTS} WHERE p.id = ?2`).get(viewer, id)),
    posts: (viewer) => q(`${POSTS} ORDER BY p.at DESC LIMIT 400`).all(viewer).map(post),
    removePost: (id, author) => q('DELETE FROM posts WHERE id = ? AND author = ?').run(id, author).changes > 0,
    like: (id, user, on) => q(on ? 'INSERT OR IGNORE INTO likes VALUES (?, ?)' : 'DELETE FROM likes WHERE post = ? AND user = ?').run(id, user),
  };
}

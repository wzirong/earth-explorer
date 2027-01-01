// 地球广场的服务器: 一个端口, 既发网页文件, 又管实时连接 (/ws)
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { openStore } from './store.js';
import { World } from './world.js';

const { ORIGIN, contentType, resolveAsset } = createRequire(import.meta.url)('../desktop/assets.js'); // 哪些文件能给人看, 与桌面版同一套规矩
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8765;
const DATA = process.env.DATA_DIR || path.join(ROOT, 'server', 'data');

await mkdir(DATA, { recursive: true });
const store = openStore(path.join(DATA, 'social.db'));
const world = new World(store);

const squeezed = new Map(); // 压缩过的文字类文件, 按 “路径 + 修改时间” 记着
const squeeze = promisify(gzip);

async function serve(request, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405).end(); return; }
  const pathname = request.url.split('?')[0];
  if (pathname === '/health') { response.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok'); return; }
  const file = resolveAsset(ROOT, `${ORIGIN}${pathname}`);
  const info = file && await stat(file).catch(() => null);
  if (!info?.isFile()) { response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('没有这个页面'); return; }
  const type = contentType(file), etag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`;
  const headers = { 'Content-Type': type, ETag: etag, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
  if (request.headers['if-none-match'] === etag) { response.writeHead(304, headers).end(); return; }
  if (/^(text|application\/(json|wasm))/.test(type) && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '')) {
    const key = file + etag;
    if (!squeezed.has(key)) squeezed.set(key, readFile(file).then((body) => squeeze(body)));
    const body = await squeezed.get(key);
    response.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': body.length }).end(request.method === 'HEAD' ? undefined : body);
    return;
  }
  response.writeHead(200, { ...headers, 'Content-Length': info.size });
  if (request.method === 'HEAD') response.end(); else createReadStream(file).on('error', () => response.destroy()).pipe(response);
}

const http = createServer((request, response) => {
  serve(request, response).catch((error) => { console.error(error); if (!response.headersSent) response.writeHead(500); response.end(); });
});

const sockets = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 });
sockets.on('connection', (socket) => {
  const guest = world.connect((message) => {
    if (socket.readyState === socket.OPEN && socket.bufferedAmount < 1e6) socket.send(JSON.stringify(message));
  }, () => socket.close());
  socket.alive = true;
  socket.on('pong', () => { socket.alive = true; });
  socket.on('message', (data) => {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    try { guest.receive(message); } catch (error) { console.error(error); }
  });
  socket.on('close', () => guest.leave());
  socket.on('error', () => {});
});

setInterval(() => world.tick(), 200);
setInterval(() => { // 手机锁屏、断网时连接不会自己断开, 定时问一声
  for (const socket of sockets.clients) {
    if (!socket.alive) { socket.terminate(); continue; }
    socket.alive = false;
    socket.ping();
  }
}, 25000);

http.listen(PORT, () => console.log(`地球广场: http://localhost:${PORT}/meet.html`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { store.close(); process.exit(0); });

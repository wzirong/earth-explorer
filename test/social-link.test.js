import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { serverUrl } from '../js/social/link.js';

test('该连哪台服务器', () => {
  const [, page, url] = readFileSync(new URL('../meet.html', import.meta.url), 'utf8').match(/meet-server" data-page="([^"]+)" content="([^"]+)"/);
  const from = (href) => serverUrl({ url, page }, new URL(href));
  assert.equal(from('https://wzirong.github.io/earth-explorer/meet.html'), url);
  assert.equal(from('http://localhost:8765/meet.html'), 'ws://localhost:8765/ws', '在自己电脑上试, 不会连到正式的服务器');
  assert.equal(from('https://earth-plaza-wzirong.onrender.com/meet.html'), url);
  assert.equal(from('https://someone.github.io/earth-explorer/meet.html'), null);
  assert.match(readFileSync(new URL('../render.yaml', import.meta.url), 'utf8'), new RegExp(`name: ${new URL(url).host.split('.')[0]}\n`), '服务器的名字和网页里写的对得上');
});

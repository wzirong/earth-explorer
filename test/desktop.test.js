import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCALES } from '../js/scales.js';

const require = createRequire(import.meta.url);
const { contentSecurityPolicy, contentType, isExternalWebLink, resolveAsset, startUrl } = require('../desktop/assets.js');
const { menuTemplate } = require('../desktop/menu.js');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const pages = readdirSync(ROOT).filter((name) => ['index.html', 'meet.html'].includes(name) || name.endsWith('-view.html'));
const sources = ['js', 'js/views', 'js/social', 'css'].flatMap((dir) => readdirSync(path.join(ROOT, dir)).filter((name) => /\.(js|css)$/.test(name)).map((name) => `${dir}/${name}`));
const { build, dependencies } = JSON.parse(read('package.json'));

/** electron-builder 的 files 规则里用到的那几种写法 */
const toRegExp = (glob) => new RegExp(`^${glob.replace(/[.]/g, '\\.').replace(/\{([^}]+)\}/g, (_, list) => `(?:${list.replaceAll(',', '|')})`).replace(/\*\*\/\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.+')}$`);
const packed = (file) => build.files.reduce((yes, rule) => (rule.startsWith('!') ? yes && !toRegExp(rule.slice(1)).test(file) : yes || toRegExp(rule).test(file)), false);

test('页面自己的文件都拿得到', () => {
  const file = (url) => resolveAsset('/app', `app://earth-explorer${url}`);
  assert.equal(file('/'), path.join('/app', 'index.html'));
  assert.equal(file('/index.html?scale=solar'), path.join('/app', 'index.html'));
  assert.equal(file('/js/views/solar.js'), path.join('/app', 'js', 'views', 'solar.js'));
  assert.equal(file('/cesium/Workers/%63hunk.js'), path.join('/app', 'cesium', 'Workers', 'chunk.js'));
});

test('其余一概当作不存在: 源码、配置、应用以外的文件', () => {
  for (const url of ['/main.js', '/preload.js', '/package.json', '/desktop/assets.js', '/node_modules/x/index.js', '/.git/config', '/data/.secret',
    '/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc/passwd', '/data/..%2f..%2f..%2fetc/passwd', '/data/%2e%2e/main.js', '/data\\..\\main.js', '/data/%5c..%5cmain.js', '/data/a%00.json', '/%E0%A4%A']) {
    assert.equal(resolveAsset('/app', `app://earth-explorer${url}`), null, url);
  }
  for (const url of ['app://other/index.html', 'file:///etc/passwd', 'http://earth-explorer/index.html', '不是网址']) assert.equal(resolveAsset('/app', url), null, url);
  for (const url of ['/data/x/../../index.html', '/js/%2e%2e/index.html']) { // 绕一圈又回到允许的地方, 没有越界
    assert.equal(resolveAsset('/app', `app://earth-explorer${url}`), path.join('/app', 'index.html'), url);
  }
});

test('脚本和 WebAssembly 的类型写对, 不然模块不执行', () => {
  assert.match(contentType('a/b.js'), /^text\/javascript/);
  assert.equal(contentType('a.wasm'), 'application/wasm');
  assert.equal(contentType('a.WEBP'), 'image/webp');
  assert.equal(contentType('a.unknown'), 'application/octet-stream');
});

test('只有网页链接才交给系统浏览器', () => {
  assert.ok(isExternalWebLink('https://zh.wikipedia.org/wiki/地球'));
  for (const link of ['file:///Applications/Calculator.app', 'javascript:alert(1)', 'smb://host/share', 'x-apple.systempreferences:', '']) assert.ok(!isExternalWebLink(link), link);
});

test('启动参数: 旧的环境变量继续有效', () => {
  assert.equal(startUrl({}), 'app://earth-explorer/');
  assert.equal(startUrl({ EARTH_VIEW: 'china', EARTH_LIGHTING: 'yes', PATH: '/bin' }), 'app://earth-explorer/?view=china&lighting=1');
  assert.equal(startUrl({ EARTH_SCALE: 'galaxy' }), 'app://earth-explorer/?scale=galaxy');
});

test('菜单: 全是中文, 七个尺度都能去', () => {
  for (const platform of ['darwin', 'win32', 'linux']) {
    const visited = [];
    const menu = menuTemplate({ platform, scales: SCALES, goTo: (id) => visited.push(id) });
    assert.equal(menu[0].label, platform === 'darwin' ? 'Earth Explorer' : '编辑');
    for (const group of menu) {
      for (const item of group.submenu) if (item.type !== 'separator') assert.match(item.label, /[\u4e00-\u9fff]/, `${group.label} → ${item.role}`);
    }
    const scales = menu.find((group) => group.label === '尺度').submenu;
    assert.deepEqual(scales.map((item) => item.accelerator), [1, 2, 3, 4, 5, 6, 7].map((n) => `CmdOrCtrl+${n}`));
    scales.forEach((item) => item.click());
    assert.deepEqual(visited, SCALES.map((scale) => scale.id));
  }
});

test('安全策略不许内联脚本, 页面里也确实没有', () => {
  assert.equal(pages.length, 8);
  for (const page of pages) {
    const scripts = contentSecurityPolicy(`/app/${page}`).split('; ').find((rule) => rule.startsWith('script-src'));
    assert.ok(!/unsafe-inline|https?:/.test(scripts), page);
    assert.equal(scripts.includes("'unsafe-eval'"), ['index.html', 'meet.html'].includes(page), `${page}: 只有 Cesium 需要`);
    const html = read(page);
    for (const [tag, inside] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) if (!/type="application\/ld\+json"/.test(tag)) assert.equal(inside.trim(), '', `${page} 有内联脚本`);
    assert.ok(!/\son\w+\s*=\s*["']/.test(html), `${page} 有内联事件`);
  }
});

test('页面会连的外网地址, 安全策略都放行了', () => {
  const linked = new Set(['wikipedia.org', 'baike.baidu.com', 'cloudless.eox.at', 'www.eso.org', 'esahubble.org', 'noirlab.edu', 'www.sdss.org', 'images.nasa.gov']); // 只是超链接, 由系统浏览器打开
  for (const file of sources) {
    for (const [, host] of read(file).matchAll(/['"`]https?:\/\/([\w.-]+)/g)) {
      if ([...linked].some((name) => host.endsWith(name))) continue;
      assert.ok(contentSecurityPolicy('index.html').includes(`https://${host}`), `${file} 要连 ${host}`);
    }
  }
});

test('安装包里不缺页面要用的文件, 也不带没用的', () => {
  const wanted = new Set([...pages, ...sources, 'main.js', 'preload.js', 'desktop/assets.js', 'desktop/menu.js']);
  for (const file of [...pages, ...sources]) {
    const text = read(file);
    for (const [, name] of text.matchAll(/['"`(]((?:data|textures|css|js|cesium)\/[\w./-]+\.\w+|three\.min\.js|favicon\.png)['"`)?]/g)) wanted.add(name);
  }
  // 行星贴图、星系照片和三维模型的文件名是拼出来的, 上面找不到 (有没有缺的由 looks.test.js 和 gallery.test.js 检查)
  for (const dir of ['textures/planets', 'textures/galaxies', 'textures/milkyway', 'models']) for (const name of readdirSync(path.join(ROOT, dir))) if (/\.(webp|glb)$/.test(name)) wanted.add(`${dir}/${name}`);
  for (const file of wanted) {
    assert.ok(existsSync(path.join(ROOT, file)), `${file} 不存在`);
    assert.ok(packed(file), `${file} 没有打进安装包`);
  }
  assert.ok(['data/galaxies.json', 'data/borders.json', 'textures/earth_day.jpg', 'textures/galaxies/m31.webp'].every((file) => wanted.has(file)), '上面的查找没有失灵');
  assert.equal(dependencies, undefined, '运行时不需要任何 npm 包');

  const walk = (dir) => readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
  const megabytes = ['cesium', 'css', 'data', 'js', 'models', 'textures'].flatMap(walk).filter(packed).reduce((sum, file) => sum + statSync(path.join(ROOT, file)).size, 0) / 1e6;
  assert.ok(!packed('textures/planets/mars.jpg'), '旧的行星贴图不用带');
  assert.ok(megabytes < 90, `页面文件一共 ${megabytes.toFixed(1)} MB`);
});

'use strict';
const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron');
const fs = require('fs/promises');
const path = require('path');
const {
  ORIGIN, contentSecurityPolicy, resolveAsset, contentType, isExternalWebLink, startUrl,
} = require('./desktop/assets');
const { menuTemplate } = require('./desktop/menu');

let mainWindow = null;

// 页面走 app:// 而不是本机 HTTP 端口: 不占端口, 别的程序和网页也读不到这里的文件
protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true },
}]);

async function serveAsset(request) {
  const file = resolveAsset(__dirname, request.url);
  if (!file) return new Response('Not found', { status: 404 });
  try {
    const type = contentType(file);
    const headers = { 'Content-Type': type };
    if (type.startsWith('text/html')) headers['Content-Security-Policy'] = contentSecurityPolicy(file);
    return new Response(await fs.readFile(file), { headers });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

function createWindow(env = process.env) {
  mainWindow = new BrowserWindow({
    name: 'main',
    windowStatePersistence: true, // 记住上次的窗口大小和位置
    width: 1400,
    height: 900,
    minWidth: 480,
    minHeight: 480,
    title: 'Earth Explorer - 地球探索器',
    backgroundColor: '#05060a',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });

  // 外链交给系统浏览器, 窗口自己永远只停留在本应用里
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalWebLink(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event) => {
    if (!event.url.startsWith(`${ORIGIN}/`)) event.preventDefault();
  });

  if (process.env.EARTH_DEVTOOLS) mainWindow.webContents.openDevTools({ mode: 'detach' });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadURL(startUrl(env));
}

async function buildMenu() {
  const { SCALES } = await import('./js/scales.js');
  const goTo = (id) => {
    if (mainWindow) mainWindow.webContents.send('go-to-scale', id);
    else createWindow({ EARTH_SCALE: id }); // macOS 关了窗口, 菜单还在
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate({ platform: process.platform, scales: SCALES, goTo })));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    protocol.handle('app', serveAsset);
    session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => {
      allow(permission === 'fullscreen' || permission === 'clipboard-sanitized-write');
    });
    await buildMenu();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

// Futbol Menajer 26 — desktop shell (Electron). The game is the same web build as the site (v2), served from a
// private app:// origin so ES modules, fetch and IndexedDB work exactly as in the browser. Saves live in the
// user's app data folder (IndexedDB of this origin); Steam Cloud can sync that folder later.
const { app, BrowserWindow, protocol, net, shell, Menu, ipcMain } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');

// Packaged: resources/game. Development: ../v2 next to this folder.
const GAME = app.isPackaged ? path.join(process.resourcesPath, 'game') : path.join(__dirname, '..', 'v2');

// Steam: only when an App ID is given (steam_appid.txt next to the game or the STEAM_APPID variable) and Steam is
// running; otherwise the game runs exactly the same without it. Achievements come from the game via window.mjSteam.
let steam = null;
function steamInit() {
  try {
    const f = [path.join(process.resourcesPath || '', 'steam_appid.txt'), path.join(__dirname, 'steam', 'steam_appid.txt')].find((x) => fs.existsSync(x));
    const id = Number(process.env.STEAM_APPID || (f ? fs.readFileSync(f, 'utf8').trim() : 0));
    if (!id) return;
    const sw = require('steamworks.js'); steam = sw.init(id); sw.electronEnableSteamOverlay();
  } catch (e) { steam = null; console.warn('Steam yok:', e && e.message); }
}
ipcMain.on('mj-achieve', (_e, id) => { try { if (steam && typeof id === 'string' && /^[A-Z0-9_]{2,40}$/.test(id)) steam.achievement.activate(id); } catch { /* ignore */ } });

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

function serve() {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(GAME, rel));
    if (!file.startsWith(GAME) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1100, minHeight: 680, backgroundColor: '#0E1416', show: false,
    title: 'Futbol Menajer 26', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  // links to other sites open in the system browser, never inside the game window
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && (input.key === 'F11' || (input.alt && input.key === 'Enter'))) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadURL('app://game/index.html#/baslangic');
  // smoke test: MJ_SHOT=/path.png electron . → screenshot after the start screen loads, then quit
  if (process.env.MJ_SHOT) win.webContents.once('did-finish-load', () => setTimeout(async () => {
    const img = await win.webContents.capturePage(); fs.writeFileSync(process.env.MJ_SHOT, img.toPNG());
    const t = await win.webContents.executeJavaScript('document.body.innerText.slice(0,200)'); console.log('MJ_TEXT', JSON.stringify(t)); app.quit();
  }, 6000));
  return win;
}

app.setName('Futbol Menajer 26');
const single = app.requestSingleInstanceLock();
if (!single) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
    steamInit();
    serve();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}

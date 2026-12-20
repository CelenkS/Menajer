// Exposes only a tiny surface of the desktop shell to the game page (no Node access): platform info and
// achievement unlocks (forwarded to Steam by main.js when Steam is running).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mjDesktop', { platform: process.platform, version: process.versions.electron, desktop: true });
contextBridge.exposeInMainWorld('mjSteam', { achieve: (id) => ipcRenderer.send('mj-achieve', String(id)) });

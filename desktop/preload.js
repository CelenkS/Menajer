// Exposes only a tiny, read-only description of the desktop shell to the game page (no Node access).
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('mjDesktop', { platform: process.platform, version: process.versions.electron, desktop: true });

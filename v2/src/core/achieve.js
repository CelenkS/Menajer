// Menajer 26 — achievements. In the desktop build the Steam bridge (desktop/preload.js → window.mjSteam) unlocks them;
// in the browser this does nothing. Ids match desktop/steam/achievements.json.
/** @param {string} id */
export function achieve(id) {
  try { const s = globalThis.mjSteam; if (s && typeof s.achieve === 'function') s.achieve(String(id)); } catch { /* no Steam */ }
}

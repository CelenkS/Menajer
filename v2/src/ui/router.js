// Hash router with deep links and a real back stack (browser history). One renderer per screen (no duplicate registrations).

/**
 * @typedef {{id:string, path:string, section:string, title:string|((p:any)=>string), render:(params:Record<string,string>, ctx:{inSheet:boolean, nav:(h:string)=>void})=>Node,
 *   needsWorld?:boolean, onboarding?:string, noShell?:boolean, devam?:(params:any)=>({label:string,sub?:string,run:()=>void}|null)}} Screen
 */
/** @type {Screen[]} */
const screens = [];
/** @param {Screen} sc */
export function register(sc) {
  if (screens.some((x) => x.id === sc.id)) throw new Error(`Ekran iki kez kaydedildi: ${sc.id}`);
  screens.push(sc);
}
export const allScreens = () => screens;

/** Match a hash like "#/oyuncu/12" against registered paths ("oyuncu/:id"). */
export function match(hash) {
  const path = (hash || '').replace(/^#\/?/, '').split('?')[0];
  const parts = path.split('/').filter(Boolean);
  let best = null;
  for (const sc of screens) {
    const pp = sc.path.split('/').filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params = {}; let ok = true;
    for (let i = 0; i < pp.length; i++) { if (pp[i].startsWith(':')) params[pp[i].slice(1)] = decodeURIComponent(parts[i]); else if (pp[i] !== parts[i]) { ok = false; break; } }
    if (ok) { best = { sc, params }; break; }
  }
  const q = Object.fromEntries(new URLSearchParams((hash || '').split('?')[1] || ''));
  return best ? { ...best, query: q } : null;
}
export const go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
export const back = () => { if (history.length > 1) history.back(); else go('#/merkez'); };
/** Re-render the current screen in place (local UI state changed). Sheets showing screens refresh too. */
export const refresh = () => window.dispatchEvent(new CustomEvent('k-rerender'));

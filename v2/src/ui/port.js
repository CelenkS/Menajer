import { GAME_PORT } from './port-config.js';
// The UI's single door to the game. Screens import { sel, act, on } from here and nowhere else.
// When T1 publishes src/game/ui-port.js (selectors + actions with the same names, see studio/requests/t1.md),
// it is picked up automatically; until then the UI runs on src/ui/mock/api.js.

/** @type {any} */ export let sel = null;
/** @type {any} */ export let act = null;
/** @type {(f:(topic:string,data:any)=>void)=>()=>void} */ export let on = () => () => {};
/** @type {{kind:'game'|'mock'}} */ export let meta = { kind: 'mock' };

export async function initPort() {
  let mod = null;
  if (GAME_PORT) { try { mod = await import(GAME_PORT); } catch (e) { console.warn('Oyun bağlantısı yüklenemedi, deneme verisi kullanılıyor', e); } }
  if (!mod) mod = await import('./mock/api.js');
  sel = mod.sel; act = mod.act; on = mod.on; meta = mod.meta || { kind: 'game' };
  return meta;
}

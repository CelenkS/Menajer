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
  if (meta.kind === 'game') await bridgeCareer();
  return meta;
}

/**
 * T4's career API (team talks, press) registers actions with T1's dispatcher but is not on ui-port yet.
 * Until T1 adds these names to the port, the UI reaches them here, still through this single door.
 * Each shim is only installed when the port does not already provide that name.
 */
async function bridgeCareer() {
  let api = null, ax = null;
  try { [api, ax] = await Promise.all([import('../career/api.js'), import('../game/actions.js')]); } catch (e) { console.warn('Kariyer arayüzü yüklenemedi', e); return; }
  const G = () => sel.game?.();
  const run = (type, p) => { const g = G(); if (!g) return { ok: false, msg: 'Oyun yok' }; const r = ax.dispatch(g, type, p); if (r && r.ok !== false) g.dirty = true; return r && r.ok ? (r.result ?? r) : { ok: false, msg: r?.error || r?.msg || 'İşlem yapılamadı' }; };
  sel.teamTalkOptions ??= (stage = 'pre', fixture = null, extra = {}) => { const g = G(); return g ? api.sel.teamTalkOptions(g.W, stage, fixture, extra) : null; };
  // T4 round 5: per-player IP/OOP role familiarity lives on the player (p.roleFam); read it through T4's own function.
  let fam = null; try { fam = await import('../career/familiarity.js'); } catch (e) { /* older build */ }
  if (fam) sel.roleFam ??= (pid, roleId, slot) => { const g = G(); const p = g?.W?.players?.[pid]; return p ? Math.round(fam.roleFamOf(p, roleId, fam.slotPos(slot))) : null; };
  if (fam?.roleFamView) sel.roleFamView ??= (pid) => { const g = G(); return g?.W ? fam.roleFamView(g.W, pid) : null; };
  // the body of a saved tactic (W.ui.tacticSlots, T1) so the in-match panel can load it into the running match
  sel.savedTacticBody ??= (i) => { const g = G(); const cid = sel.me?.()?.club?.id; const x = g?.W?.ui?.tacticSlots?.[cid]?.[i]; return x ? JSON.parse(JSON.stringify(x.tactics)) : null; };
  sel.press ??= () => { const g = G(); return g ? api.sel.press(g.W) : null; };
  act.teamTalk ??= (stage, option, fixture = null, extra = {}) => run('teamTalk.give', { stage, option, fixture, extra });
  act.pressOpen ??= (phase, fixture = null, extra = {}) => run('press.open', { phase, fixture, extra });
  act.pressAnswer ??= (q, a) => run('press.answer', { q, a });
  act.pressSkip ??= () => run('press.skip', {});
}

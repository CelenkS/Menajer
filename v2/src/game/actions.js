/**
 * Every user command goes through here (T1). The UI (T5) never mutates the World directly.
 *
 *   import { dispatch } from '../game/actions.js';
 *   const r = dispatch(game, 'shortlist.add', { playerId: 123 });   // → { ok:true, result } | { ok:false, error:'Türkçe mesaj' }
 *   const r2 = await dispatchAsync(game, 'game.continue', {});        // for async actions (continue, save)
 *
 * Other teams register their own actions at module load (T4: transfers, contracts, training…; T2: tactics):
 *   defineAction('transfer.bid', {
 *     validate: (game, p) => p.fee > 0 ? null : 'Geçerli bir bedel girin.',   // string = Turkish error shown to the user
 *     run: (game, p) => { ... return result; },
 *     save: true,          // mark world dirty (autosave soon); default true
 *     label: 'Teklif yap'  // for the action log
 *   });
 *
 * Every dispatch is logged (W.meta.log, last 200) and emitted on the bus as 'action'.
 * @module game/actions
 */

/** @typedef {{validate?:(game:any, payload:any)=>string|null|undefined, run:(game:any, payload:any)=>any, save?:boolean, label?:string, async?:boolean}} ActionDef */

/** @type {Map<string, ActionDef>} */
const REG = new Map();

/** Register an action type. Re-registering replaces (hot reload / later team overrides a T1 placeholder). */
export function defineAction(type, def) {
  if (typeof def.run !== 'function') throw new Error('action needs run(): ' + type);
  REG.set(type, def);
}
export const hasAction = type => REG.has(type);
export const listActions = () => [...REG.keys()].sort();

function pre(game, type, payload) {
  const def = REG.get(type);
  if (!def) return { def: null, err: { ok: false, error: `Bilinmeyen işlem: ${type}` } };
  if (!game || !game.W) return { def, err: { ok: false, error: 'Açık bir kariyer yok.' } };
  if (def.validate) {
    let v; try { v = def.validate(game, payload || {}); } catch (e) { v = 'Geçersiz işlem.'; console.error(e); }
    if (v) return { def, err: { ok: false, error: v } };
  }
  return { def, err: null };
}
function post(game, type, def, payload, result) {
  const W = game.W;
  W.meta.log = W.meta.log || [];
  W.meta.log.push({ d: W.date, t: type });
  if (W.meta.log.length > 200) W.meta.log.splice(0, W.meta.log.length - 200);
  if (def.save !== false) game.dirty = true;
  game.bus && game.bus.emit('action', { type, payload, result });
  return { ok: true, result };
}

/**
 * Synchronous dispatch. For async actions use dispatchAsync.
 * @returns {{ok:boolean, result?:any, error?:string}}
 */
export function dispatch(game, type, payload = {}) {
  const { def, err } = pre(game, type, payload);
  if (err) return err;
  try {
    const result = def.run(game, payload);
    if (result && typeof result.then === 'function') throw new Error(`${type} is async: use dispatchAsync`);
    if (result && result.error) return { ok: false, error: result.error };
    return post(game, type, def, payload, result);
  } catch (e) {
    console.error('[action]', type, e);
    return { ok: false, error: 'Beklenmeyen bir hata oluştu.' };
  }
}

/** Async dispatch (works for sync actions too). */
export async function dispatchAsync(game, type, payload = {}) {
  const { def, err } = pre(game, type, payload);
  if (err) return err;
  try {
    const result = await def.run(game, payload);
    if (result && result.error) return { ok: false, error: result.error };
    return post(game, type, def, payload, result);
  } catch (e) {
    console.error('[action]', type, e);
    return { ok: false, error: 'Beklenmeyen bir hata oluştu.' };
  }
}

// ------------------------------------------------------------------------------------------------
// Core actions owned by T1. (Career actions are registered by T4 modules, tactics by T2.)
// ------------------------------------------------------------------------------------------------

const myClubId = game => game.W.me.clubId;

defineAction('game.continue', {
  label: 'Devam', async: true, save: false,
  run: (game, p) => game.continue(p)
});
defineAction('game.save', { label: 'Kaydet', async: true, save: false, run: game => game.save() });

defineAction('settings.set', {
  validate: (g, p) => (typeof p.key === 'string' && p.key ? null : 'Ayar adı eksik.'),
  run: (g, p) => { g.W.ui.settings[p.key] = p.value; return g.W.ui.settings; }
});

defineAction('onboarding.done', { run: (g, p) => { g.W.ui.onboarding[p.step] = g.W.date; return g.W.ui.onboarding; } });

defineAction('shortlist.add', {
  validate: (g, p) => (!g.W.players[p.playerId] ? 'Oyuncu bulunamadı.' : g.W.ui.shortlist.includes(p.playerId) ? 'Oyuncu zaten takip listende.' : null),
  run: (g, p) => { g.W.ui.shortlist.push(p.playerId); return g.W.ui.shortlist; }
});
defineAction('shortlist.remove', {
  run: (g, p) => { g.W.ui.shortlist = g.W.ui.shortlist.filter(id => id !== p.playerId); return g.W.ui.shortlist; }
});

defineAction('search.save', {
  validate: (g, p) => (!p.name ? 'Aramaya bir ad verin.' : !p.filters ? 'Filtre yok.' : null),
  run: (g, p) => { const s = g.W.ui.searches; const i = s.findIndex(x => x.name === p.name); const e = { name: p.name, filters: p.filters }; if (i >= 0) s[i] = e; else s.push(e); return s; }
});
defineAction('search.delete', { run: (g, p) => { g.W.ui.searches = g.W.ui.searches.filter(x => x.name !== p.name); return g.W.ui.searches; } });

defineAction('mail.read', { save: false, run: (g, p) => { const m = g.W.inbox.find(x => x.id === p.id); if (m) m.read = true; return m || null; } });
defineAction('mail.readAll', { save: false, run: g => { for (const m of g.W.inbox) m.read = true; return true; } });
defineAction('mail.delete', { run: (g, p) => { g.W.inbox = g.W.inbox.filter(x => x.id !== p.id); return true; } });
/** Mark a decision mail as handled (T4 actions do the real work; this just closes the mail). */
defineAction('mail.done', { run: (g, p) => { const m = g.W.inbox.find(x => x.id === p.id); if (m) { m.done = true; m.read = true; } return m || null; } });

/**
 * The user's match: the UI either plays it live (T3/T2 engine) and then calls 'match.finish' with the engine result,
 * or asks for 'match.quick' (fast model; engine:true for a headless engine run). Both go through game.commitUserMatch.
 */
defineAction('match.finish', {
  validate: (g, p) => { const f = g.W.fixtures[p.fixtureId]; if (!f) return 'Maç bulunamadı.'; if (f.result) return 'Bu maç zaten oynandı.'; if (!p.result || p.result.hg == null) return 'Sonuç eksik.'; return null; },
  run: (g, p) => g.finishMatch(p.fixtureId, p.result)
});
defineAction('match.quick', {
  validate: (g, p) => { const f = g.W.fixtures[p.fixtureId]; if (!f) return 'Maç bulunamadı.'; if (f.result) return 'Bu maç zaten oynandı.'; return null; },
  run: (g, p) => g.quickMatch(p.fixtureId, { engine: !!p.engine })
});

/** Store the user club's tactic object (format owned by T2 match/tactics.js; T2 may re-register with validation). */
defineAction('tactics.set', {
  validate: g => (myClubId(g) == null ? 'Bir kulübün yok.' : null),
  run: (g, p) => { const c = g.W.clubs[myClubId(g)]; c.tactics = p.tactics; return c.tactics; }
});

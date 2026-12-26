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
  // The real game is never swapped for the mock silently: the mock has its own (empty) save list, so a failed load used
  // to show "Kayıt yok" while the career was safe in IndexedDB. That happened after an update, when the page ran a mix
  // of old and new files (slow network: the service worker served some from the old cache). Now: clear the file cache
  // and reload once; if it still fails, say so with a retry (index.html boot guard).
  if (GAME_PORT && !/[?&]mock\b/.test(globalThis.location?.search || '')) {
    try { mod = await import(GAME_PORT); }
    catch (e) { console.error('Oyun bağlantısı yüklenemedi', e); await portFailed(e); }
  }
  if (!mod) mod = await import('./mock/api.js');
  sel = mod.sel; act = mod.act; on = mod.on; meta = mod.meta || { kind: 'game' };
  if (meta.kind === 'game') { await bridgeCareer(); portOk(); }
  return meta;
}

/** The game modules did not load: reload once with fresh files, then hand over to the boot guard (never resolves). */
async function portFailed(e) {
  const KEY = 'menajer2_portReload';
  let tried = false; try { tried = sessionStorage.getItem(KEY) === '1'; } catch { /* private mode */ }
  if (!tried) {
    try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ }
    // offline the cached files are all there is: keep them
    if (navigator.onLine !== false) try { const ks = await caches.keys(); await Promise.all(ks.filter((k) => k.startsWith('mj2-')).map((k) => caches.delete(k))); } catch { /* no caches */ }
    try { const r = await navigator.serviceWorker?.getRegistration?.(); await r?.update?.(); } catch { /* offline */ }
    location.reload();
  } else {
    try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
    globalThis.dispatchEvent?.(new CustomEvent('mj-boot-failed', { detail: { message: String(e && (e.message || e)) } }));
  }
  return new Promise(() => {});
}
/** Called once the game is up: a later failure gets its one reload again. */
export function portOk() { try { sessionStorage.removeItem('menajer2_portReload'); } catch { /* private mode */ } }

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
  sel.press ??= () => { const g = G(); return g ? api.sel.press(g.W) : null; };
  act.teamTalk ??= (stage, option, fixture = null, extra = {}) => run('teamTalk.give', { stage, option, fixture, extra });
  act.pressOpen ??= (phase, fixture = null, extra = {}) => run('press.open', { phase, fixture, extra });
  act.pressAnswer ??= (q, a) => run('press.answer', { q, a });
  act.pressSkip ??= () => run('press.skip', {});
  // T4 round 6, "Boşta başla" (career without a club). T1 is adding these to the port; until then they go through here.
  sel.unemployed ??= () => { const g = G(); return g ? api.sel.unemployed(g.W) : null; };
  sel.jobMarket ??= (o = {}) => { const g = G(); return g ? api.sel.jobMarket(g.W, o) : { rows: [], total: 0, reachable: 0 }; };
  sel.startReputation ??= (lic, past) => api.sel.startReputation(String(lic || 'a').toLowerCase(), past);
  // One-to-one talks (topics and the options of a topic), season review and national teams.
  sel.talkTopics ??= (pid) => { const g = G(); return g ? api.sel.talkTopics(g.W, pid) : []; };
  sel.talkOptions ??= (pid, topic) => { const g = G(); return g ? api.sel.talkOptions(g.W, pid, topic) : []; };
  try {
    const [rv, iv] = await Promise.all([import('../career/season-review.js'), import('../season/intl-view.js')]);
    const W = () => G()?.W || null;
    sel.seasonReview ??= (season = null) => (W() ? rv.seasonReview(W(), season) : null);
    sel.reviewSeasons ??= () => (W() ? rv.reviewSeasons(W()) : []);
    sel.reviewPending ??= () => (W() ? rv.pendingReview(W()) : null);
    sel.clubHonours ??= (clubId) => (W() ? rv.clubHonours(W(), clubId ?? W().me?.clubId) : null);
    act.reviewSeen ??= (season) => { const w = W(); if (!w) return { ok: false }; const r = rv.markReviewSeen(w, season); G().dirty = true; return r; };
    sel.intlScreen ??= (code = null) => (W() ? iv.intlScreen(W(), code) : null);
    sel.playerIntl ??= (pid) => (W() ? iv.playerIntl(W(), pid) : null);
  } catch (e) { console.warn('Sezon ve milli takım görünümleri yüklenemedi', e); }
  act.acceptOffer ??= (offerId) => run('job.accept', { offerId });
  act.rejectOffer ??= (offerId) => run('job.reject', { offerId });
  act.withdrawJob ??= (clubId) => run('job.withdraw', { clubId });
  act.startUnemployed ??= async (m = {}) => {
    const g = G(); if (!g) return { ok: false, msg: 'Oyun yok' };
    const W = g.W; const p = W.people[W.me.personId];
    if (p && m.name) { p.name = m.name; if (m.nat) p.nat = m.nat; if (m.born) p.born = m.born; if (m.look) (p.ext ||= {}).look = m.look; if (m.style) p.style = m.style; }
    const r = run('job.startUnemployed', { lic: String(m.lic || 'a').toLowerCase(), past: m.past });
    W.ui ||= {}; W.ui.onboarding = { ...(W.ui.onboarding || {}), active: false };
    try { await g.save?.(); } catch (e) { console.warn('Kayıt yapılamadı', e); }
    return r;
  };
}

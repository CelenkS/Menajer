/**
 * Resumable live match: a running match is saved as its kick-off inputs + the user's commands (with the engine tick each
 * one was given at) + the tick reached. The engine is deterministic for a seed, so replaying the commands at the same
 * ticks rebuilds exactly the same match: same minute, same score, same final result. Nothing is re-simulated with new
 * inputs: morale changed by the half-time talk or a tactic edited on another screen do not leak into the replay.
 *
 * Storage: localStorage `menajer2_live` (one match at a time; cleared when the result is committed).
 * Pure helpers (no DOM) so tests can drive them with the engine directly.
 * @module ui/screens/match-resume
 */

const KEY = 'menajer2_live';
const VERSION = 1;
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** The engine tick of a wrapped match (adapter), or a fallback from the clock. */
export function tickOf(match) {
  const E = match && match.raw && match.raw.match;
  if (E && Number.isFinite(E.tickN)) return E.tickN;
  return Math.round(((match && match.state && match.state.t) || 0) * 10);
}

/** Player ids of both squads in a match setup (the identity check of a saved match). */
export function setupIds(setup) {
  return ['home', 'away'].map((k) => ((setup && setup[k] && setup[k].players) || []).map((p) => p.id).join(',')).join('|');
}

/**
 * What the engine reads at kick-off that the world can change later the same day (talks change morale, the user can
 * edit the tactic on another screen). Plain JSON.
 * @param {any} setup sel.matchSetup(fid)
 */
export function captureInputs(setup) {
  const side = (T) => {
    if (!T) return null;
    const fam = T.familiarity; let famJ = null; try { famJ = clone(fam); } catch (e) { famJ = null; }
    return {
      tactics: T.tactics ? clone(T.tactics) : null, xi: T.xi ? T.xi.slice() : null, bench: T.bench ? T.bench.slice() : null,
      familiarity: famJ, morale: T.morale ?? null,
      players: (T.players || []).map((p) => ({ id: p.id, morale: p.morale ?? null, cond: p.cond ?? null, sharp: p.sharp ?? null })),
    };
  };
  return { home: side(setup.home), away: side(setup.away), ids: setupIds(setup) };
}

/**
 * A setup with the saved kick-off inputs put back (players are shallow copies: the world objects are not touched).
 * @param {any} setup @param {any} inputs from captureInputs
 */
export function applyInputs(setup, inputs) {
  if (!inputs) return setup;
  const side = (T, I) => {
    if (!T || !I) return T;
    const ov = new Map((I.players || []).map((p) => [p.id, p]));
    const players = (T.players || []).map((p) => { const o = ov.get(p.id); if (!o) return p; const q = Object.assign({}, p);
      for (const k of ['morale', 'cond', 'sharp']) if (o[k] != null) q[k] = o[k]; return q; });
    const out = Object.assign({}, T, { players });
    if (I.tactics) out.tactics = clone(I.tactics);
    if (I.xi) out.xi = I.xi.slice(); if (I.bench) out.bench = I.bench.slice();
    if (I.familiarity != null) out.familiarity = clone(I.familiarity);
    if (I.morale != null) out.morale = I.morale;
    return out;
  };
  return Object.assign({}, setup, { home: side(setup.home, inputs.home), away: side(setup.away, inputs.away) });
}

/** The command methods, by op name: where each lives on the match wrapper or the raw engine. */
const OPS = {
  tac: (m) => [m, 'setTactics'], sub: (m) => [m, 'sub'], shout: (m) => [m, 'shout'], resume: (m) => [m, 'resume'],
  swap: (m) => [m.raw && m.raw.match, 'swapSlots'],
};

/** Apply one logged command to a match (unrecorded). */
export function applyCmd(match, c) {
  const f = OPS[c.op]; if (!f) return;
  const [obj, name] = f(match); if (!obj || typeof obj[name] !== 'function') return;
  try { obj[name](...(c.a || [])); } catch (e) { console.error(e); }
}

/**
 * Record every command given to the match from now on (the in-match panel calls the engine's swapSlots directly, so
 * that is wrapped too). Returns the log; `onCmd(log)` runs after each command (save point).
 * @param {any} match adapter-wrapped match @param {{log?:any[], onCmd?:(log:any[])=>void}} [o]
 */
export function recordCommands(match, o = {}) {
  const log = o.log ? o.log.slice() : [];
  for (const op of Object.keys(OPS)) {
    const [obj, name] = OPS[op](match);
    if (!obj || typeof obj[name] !== 'function') continue;
    const orig = obj[name];
    obj[name] = function (...a) {
      const n = tickOf(match); let args; try { args = clone(a); } catch (e) { args = a; }
      const r = orig.apply(this, a);
      log.push({ n, op, a: args });
      if (o.onCmd) try { o.onCmd(log); } catch (e) { console.error(e); }
      return r;
    };
  }
  return log;
}

/**
 * Bring a fresh match (same seed and inputs) to a saved tick, giving each logged command at its tick. With a director
 * the tape, run stats and event list are rebuilt too (events dispatched as skipped: no cards, sounds or replays).
 * @param {any} match @param {{tick:number, cmds:any[], ph?:number}} snap (ph: the playhead, seconds) @param {any} [D] createDirector(...) of this match
 */
export function fastForward(match, snap, D) {
  const cmds = (snap.cmds || []).slice().sort((a, b) => a.n - b.n); let i = 0;
  const target = snap.tick | 0;
  const before = () => { const n = tickOf(match); while (i < cmds.length && cmds[i].n <= n) applyCmd(match, cmds[i++]); };
  const done = () => tickOf(match) >= target;
  if (D && D.seek) D.seek(done, before, snap.ph);
  else {
    let g = 0;
    while (g++ < 400000) { before(); if (done()) break; const ph = match.state.phase; if (ph === 'ht' || ph === 'ft') break; match.step(0.1); }
  }
  // commands given at the last tick (a substitution at half time, say) are in too
  before();
  return { tick: tickOf(match), applied: i, total: cmds.length };
}

// ---------- engine version ----------
/**
 * The match-engine version a save was made with (saves from before versioning are engine 1). A replay must run on that
 * engine: the engine keeps the older behaviours behind `engineV` (createMatch option) so a half-played match finishes
 * exactly as it started. @param {any} snap
 */
export function engineOf(snap) { const v = snap && Number(snap.ev); return v >= 1 ? Math.floor(v) : 1; }
/** Can this build replay the save? (engine versions 1..current; a save from a newer build cannot be replayed). */
export function resumable(snap, current) { const v = engineOf(snap); return v >= 1 && v <= (current || 1); }

// ---------- storage ----------
const store = () => { try { return globalThis.localStorage || null; } catch (e) { return null; } };

/** @param {{fid:any, seed:any, date?:string, tick:number, cmds:any[], inputs:any}} snap */
export function saveLive(snap) {
  const ls = store(); if (!ls || !snap) return false;
  try { ls.setItem(KEY, JSON.stringify(Object.assign({ v: VERSION, savedAt: Date.now() }, snap))); return true; } catch (e) { return false; }
}
export function loadLive() {
  const ls = store(); if (!ls) return null;
  try { const s = JSON.parse(ls.getItem(KEY) || 'null'); return s && s.v === VERSION ? s : null; } catch (e) { return null; }
}
export function clearLive() { const ls = store(); try { ls && ls.removeItem(KEY); } catch (e) { /* ignore */ } }

/**
 * The saved match for this fixture, if it belongs to it (same fixture, seed, day and squads) and got past kick-off.
 * @param {any} snap @param {any} fid @param {any} setup @param {string} [date]
 */
export function matchesSetup(snap, fid, setup, date) {
  if (!snap || !setup) return false;
  if (String(snap.fid) !== String(fid)) return false;
  if (snap.seed !== setup.seed) return false;
  if (date && snap.date && snap.date !== date) return false;
  if (!snap.inputs || snap.inputs.ids !== setupIds(setup)) return false;
  return (snap.tick | 0) > 0;
}

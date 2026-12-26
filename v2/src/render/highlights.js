/**
 * Match director: runs the headless engine slightly AHEAD of what is shown, records it on a tape, and plays the tape.
 *
 *  - 'full' (Tümü): everything, engine ~2 s ahead (lets animations anticipate contacts).
 *  - 'ext'  (Genel özet): chances, cards, skill moves, saves, goals.
 *  - 'key'  (Önemli anlar): goals, big chances, penalties, red cards.
 * Every highlight starts with its REAL build-up: the playhead jumps to the moment the attacking side won the ball
 * (clamped to 5–14 s before the moment), never straight to the shot. Between highlights the clock rolls quickly
 * (no fake footage), and minor events still reach the commentary/stats as "skipped".
 *
 *   const d = createDirector(match, { mode, onDisplay(e, info), onPhase(kind) })
 *   d.update(dtWall) each animation frame → { t, sample, state }
 * @module render/highlights
 */
import { createTape } from './tape.js';
import { createRunStats } from './analysis.js';
import { createAnimTrack } from './anim.js';
import { planGoalReplay, captureGoals } from './replay.js';
import { WALK2_DUR } from './ceremony.js';

const TICK = 0.1;
export const MODES = { full: 'Tümü', ext: 'Genel özet', key: 'Önemli anlar' };

/**
 * Importance of an event for a highlight mode → tail seconds, or 0 if not a highlight.
 * Pure; exported for tests.
 */
export function highlightTail(e, mode) {
  if (mode === 'full') return 0;
  const key = mode === 'key';
  switch (e.type) {
    case 'goal': return 6.5;
    case 'penalty': return 2;
    case 'penkick': return 2.5;
    case 'shot': { const xg = e.xg || 0; const big = xg >= 0.3 || e.outcome === 'post' || e.outcome === 'bar' || (e.outcome === 'save' && xg >= 0.18);
      if (big) return 3; if (!key && (xg >= 0.12 || (e.outcome === 'save' && xg >= 0.06))) return 2.6; return 0; }   // only real danger: no speculative pot-shots
    case 'card': return e.card === 'r' ? 2.2 : 0;   // a booking is not a moment worth watching
    default: return 0;
  }
}

/**
 * What the screen shows in a highlight mode ('ext' Genel özet, 'key' Önemli anlar): the live 2D board ("Pano", moving
 * dots on a flat pitch) while the clock rolls between highlights, the match view (3D when available) once a highlight
 * or its replay plays. 'full' (Tümü) → null: the user's own view choice stands. Pure; exported for tests.
 * @param {string} mode @param {{skipping?:boolean, replay?:boolean, inSeg?:boolean, ended?:boolean}} s
 * @returns {'board'|'pitch'|null}
 */
export function stageFor(mode, s) {
  if (mode !== 'ext' && mode !== 'key') return null;
  if (s.ended) return null;
  if (s.replay || s.inSeg) return 'pitch';
  return s.skipping ? 'board' : 'pitch';
}
/** Clock rate between highlights while the 2D board is on screen (× the chosen speed / 2, min 1): readable, still quick. */
export const BOARD_ROLL = { ext: 10, key: 16 };
/** The roll rate between highlights: 45× when nothing is drawn, BOARD_ROLL[mode] while the board shows the play. Pure. */
export function rollRate(mode, speed, board) { return (board && BOARD_ROLL[mode] ? BOARD_ROLL[mode] : 45) * Math.max(1, (speed || 1) / 2); }

/**
 * Build-up start for a highlight: walk back while the same side keeps the ball (no dead ball), clamp 5..14 s.
 * @param {{frames:any[], index:(t:number)=>number}} tape @param {any} e @param {number} side
 */
export function buildUpStart(tape, e, side) {
  const tEnd = e.t; const minT = tEnd - 14, maxT = tEnd - 5;
  if (e.chainStart != null) return Math.max(minT, Math.min(maxT, e.chainStart - 1.5));
  const F = tape.frames; let i = tape.index(tEnd); let t = tEnd;
  while (i > 0) { const f = F[i]; if (f.t < minT) break; if (f.poss !== side || (f.restart && f.restart.side !== side)) break; t = f.t; i--; }
  return Math.max(minT, Math.min(maxT, t - 1.5));
}

/**
 * Dead-ball pacing. The engine plays restarts at real-world length (a free kick can sit dead for 30 s while players
 * walk into shape). On screen we show the ball going dead (HOLD_IN s), then cut to just before it is put back in play
 * (LEAD_OUT by kind), like a broadcast. After a goal the kick-off waits HOLD_KO s first: the celebration and the replay
 * own that time.
 */
/** Seconds of live celebration after a goal before the in-match replay. */
export const REPLAY_AFTER = 5.4;
export const DEAD = { HOLD_IN: 1.3, HOLD_KO: 9.5, MIN_SAVE: 1.0, LEAD_OUT: { throw: 1.4, gk: 1.8, corner: 2.4, fk: 2.4, pen: 3.2, ko: 1.2, drop: 1.4 } };
const deadKind = (r) => { const k = String((r && (r.kind || r.type)) || ''); return /^thr/.test(k) ? 'throw' : /^(gk|goal)/.test(k) ? 'gk' : /^cor/.test(k) ? 'corner' : /^(fk|free)/.test(k) ? 'fk' : /^pen/.test(k) ? 'pen' : /^(ko|kick)/.test(k) ? 'ko' : /^drop/.test(k) ? 'drop' : k ? 'other' : null; };
/**
 * Where to cut to within a dead ball, or null to keep playing. Pure; exported for tests.
 * @param {{frames:any[], index:(t:number)=>number}} tape @param {number} t playhead
 * @param {boolean} [afterReplay] the goal replay has been shown: the kick-off wait can be cut at once
 * @returns {{to:number, td:number, tk:number, kind:string}|null}
 */
export function deadCut(tape, t, afterReplay = false) {
  const F = tape.frames; const i = tape.index(t); if (i < 0) return null;
  const f = F[i]; if (f.phase !== 'restart') return null;
  const kind = deadKind(f.restart); if (!kind || kind === 'other') return null;
  let a = i; while (a > 0 && F[a - 1].phase === 'restart' && i - a < 1200) a--;
  let b = i; while (b < F.length - 1 && F[b].phase === 'restart') b++;
  if (F[b].phase === 'restart') return null;   // the kick is not on tape yet
  const td = F[a].t, tk = F[b].t, to = tk - DEAD.LEAD_OUT[kind];
  if (t < td + (kind === 'ko' ? (afterReplay ? 0 : DEAD.HOLD_KO) : DEAD.HOLD_IN) || to - t < DEAD.MIN_SAVE) return null;
  return { to, td, tk, kind };
}

/**
 * @param {any} match engine instance (createMatch contract)
 * @param {{ mode?:string, speed?:number, lead?:number, fixedSegs?:number[][], compactReplay?:boolean, onDisplay?:(e:any, info:{skipped:boolean, replay:boolean})=>void, onPhase?:(k:string, d:any)=>void, replays?:boolean, walkout?:boolean }} [o]
 */
export function createDirector(match, o = {}) {
  const tape = createTape(9000);
  const S = match.state;
  const teamOfId = new Map();
  const sideOf = (pid) => { if (teamOfId.has(pid)) return teamOfId.get(pid); const p = S.players.find(q => q.id === pid) || (S.teams || []).flatMap(t => t.bench || []).find(q => q.id === pid); const s = p ? p.side : null; if (s != null) teamOfId.set(pid, s); return s; };
  const gkIds = new Set();
  const isGK = (pid) => { if (gkIds.has(pid)) return true; const p = S.players.find(q => q.id === pid); return !!(p && (p.gk || p.pos === 'KL' || p.pos === 'GK')); };
  const scratch = { players: [], ball: {} };
  const ctx = {
    isGK,
    teamOf: sideOf,
    pos: (pid, t) => { const s = tape.sample(t, scratch); if (!s) return null; const q = s.players.find(p => p.id === pid); return q ? [q.x, q.y] : null; },
    goalX: (side, t) => { const f = tape.frameAt(t); const dir = f && f.dir ? f.dir[side] : (S.dir ? S.dir[side] : (side ? -1 : 1)); return dir > 0 ? 105 : 0; },
    // keeper save staging (render/anim.js readSave): the recorded ball frame at t and how far the tape reaches
    ballAt: (t) => { const f = tape.frameAt(t + 0.02); return f ? { t: f.t, b: f.ball, owner: f.owner } : null; },
    tapeEnd: () => tape.end,
    mates: (side, t) => { const f = tape.frameAt(t); if (!f) return []; const r = []; for (let i = 0; i < f.ids.length; i++) if (f.sides[i] === side) r.push(f.ids[i]); return r; },
  };
  const track = createAnimTrack(ctx);
  const events = []; let evIdx = 0;
  const segs = [];       // highlight segments {t0,t1,e}
  const D = {
    tape, track, events, segs, goals: [], run: createRunStats(),
    mode: o.mode || 'full', speed: o.speed || 1, ph: 0, state: 'live', paused: false, lead: o.lead || 2.2,
    replay: null, sample: null, rate: 1, skipping: false, fade: 0, jumped: true, replays: o.replays !== false,
    /** the screen sets this while its 2D board is showing the roll between highlights (slower, watchable roll) */
    board: false, /** 'board' | 'pitch' | null: see stageFor() */ stage: null,
  };
  match.on((e) => {
    if (e.t == null) e.t = S.t;
    if (e.min == null) e.min = S.minute;
    events.push(e);
    try { track.add(e); } catch (err) { /* cosmetic only */ }
    const tail = highlightTail(e, D.mode === 'full' ? 'ext' : D.mode);
    if (tail && !o.fixedSegs) addSeg(e, tail);
  });
  if (o.fixedSegs) for (const sg of o.fixedSegs) segs.push({ t0: sg[0], t1: sg[1], es: [] });
  function addSeg(e, tail) {
    const side = e.side != null ? e.side : sideOf(e.by != null ? e.by : e.pid);
    // build-up from the tape (the event is at the head, its past is recorded)
    const t0 = buildUpStart(tape, e, side), t1 = e.t + tail;
    const last = segs[segs.length - 1];
    if (last && t0 <= last.t1 + 2) { last.t1 = Math.max(last.t1, t1); last.es.push(e); }
    else segs.push({ t0, t1, es: [e] });
  }
  /** re-derive segments when the mode changes (from the recorded events) */
  D.setMode = (m) => { D.mode = m; if (o.fixedSegs) return; segs.length = 0; for (const e of events) { const tl = highlightTail(e, m === 'full' ? 'ext' : m); if (tl) addSeg(e, tl); } };
  D.setSpeed = (s) => { D.speed = s; };

  let stalled = false;
  // second-half walk-out (render/ceremony.js walkoutAt): in the full match at normal speeds, unless the ceremony is
  // switched off (menajer2_match_cere); o.walkout forces it on or off (tests, the Node-side tools)
  let walkS = null; D.walk = null;
  const walkOn = () => { if (D.mode !== 'full' || D.speed > 2) return false; if (o.walkout != null) return !!o.walkout;
    try { return typeof localStorage !== 'undefined' && localStorage.getItem('menajer2_match_cere') !== 'off'; } catch (e) { return false; } };
  function stepEngine(n) {
    for (let i = 0; i < n; i++) {
      const ph = S.phase;
      if (ph === 'ft' || ph === 'ht') { stalled = true; return; }
      match.step(TICK); const f = tape.push(S); f.dir = S.dir ? S.dir.slice() : null; D.run.push(f);
    }
    stalled = false;
  }
  stepEngine(1);

  const inSeg = (t) => segs.find(s => t >= s.t0 && t <= s.t1);
  const nextSeg = (t) => segs.find(s => s.t0 > t);
  function dispatch(upTo, info) {
    while (evIdx < events.length && events[evIdx].t <= upTo) {
      const e = events[evIdx++];
      const skipped = !!info.all || (D.mode !== 'full' && !inSeg(e.t) && info.skipping);
      if (o.onDisplay) o.onDisplay(e, { skipped, replay: false });
      if (e.type === 'goal' && !skipped && D.replays) D.pendingReplay = { at: e.t + REPLAY_AFTER, e };
      if (e.type === 'goal') D.goals.push({ e, frames: null, t0: buildUpStart(tape, e, e.side), t1: e.t + 1.6 });
    }
  }

  /**
   * Advance by wall dt. Returns the sample to render.
   * @param {number} dt
   */
  D.update = (dt) => {
    dt = Math.min(dt, 0.1); D.jumped = false;
    if (D.replay) return updateReplay(dt);
    if (D.paused || D.busy || D.state === 'ht' || D.state === 'ft') { D.sample = tape.sample(D.ph, D.sample || undefined); return D.sample; }
    // second-half walk-out (D.walk, set on resume): the clock waits at the kick-off frame while the teams come out
    if (D.walk) { const Wk = D.walk;
      if (D.mode !== 'full' || D.speed > 2 || Wk.t >= Wk.dur) { D.walk = null; D.sample = null; D.jumped = true; D.fade = Math.max(D.fade, 0.45); }
      else { if (!stalled && tape.end <= D.ph + 1e-6) stepEngine(1);
        D.jumped = Wk.t === 0; Wk.t = Math.min(Wk.dur, Wk.t + dt);
        walkS = tape.sample(tape.end, walkS || undefined); walkS.walk = Wk; D.sample = walkS; return walkS; } }
    // skill emphasis: brief slow motion for successful moves at normal speeds
    const em = track.emphasisAt(D.ph); const want = em && em.success && D.speed <= 2 && D.mode !== 'key' ? 0.5 : 1;
    D.rate += (want - D.rate) * Math.min(1, dt * 8); D.emphasis = em && em.success ? em : null;
    let adv = dt * D.speed * D.rate;
    if (D.mode === 'full') {
      const need = D.ph + adv + D.lead; let guard = 0; while (tape.end < need && !stalled && guard++ < 400) stepEngine(1);
      D.skipping = false;
    } else {
      // keep the engine ahead until the next highlight (and its tail) is on tape
      const budget = performance.now() + (D.skipping ? 14 : 6); let guard = 0;   // search harder while nothing is on screen
      while (!stalled && performance.now() < budget && guard++ < 2000) { const nx = inSeg(D.ph) || nextSeg(D.ph); if (nx && tape.end >= Math.min(nx.t1, nx.t0 + 30) + D.lead) break; if (!nx && tape.end > D.ph + 120) break; stepEngine(5); }
      const cur = inSeg(D.ph);
      if (cur) D.skipping = false;
      else {
        const nx = nextSeg(D.ph);
        if (nx && tape.end >= nx.t0) { // cut to the build-up of the next highlight
          dispatch(nx.t0, { skipping: true }); D.ph = nx.t0; D.jumped = true; D.fade = 0.7; D.skipping = false; adv = 0; D.cut = { seg: nx, n: (D.cut?.n || 0) + 1 };
        } else if (stalled && (!nx || nx.t0 > tape.end)) { D.skipping = true; adv = tape.end - D.ph; D.jumped = true; D.fade = 0.3;   // nothing left before the break: go straight to it
        } else { D.skipping = true; adv = Math.min(dt * rollRate(D.mode, D.speed, D.board), Math.max(0, tape.end - D.lead - D.ph)); }
      }
    }
    // dead ball: look ahead for the restart and cut the walk-into-shape (any mode, any speed)
    if (!D.skipping && tape.frameAt(D.ph + adv)?.phase === 'restart') {
      // long stoppages (injury treatment and a substitution can run past two minutes) must still be found and cut
      const budget = performance.now() + 12; let guard = 0;
      while (!stalled && tape.frames[tape.frames.length - 1].phase === 'restart' && tape.end < D.ph + 300 && performance.now() < budget && guard++ < 800) stepEngine(5);
      const cut = deadCut(tape, D.ph + adv, !!D.koFree);
      if (cut && !(D.pendingReplay && D.pendingReplay.at <= cut.to)) { dispatch(cut.to, { skipping: true }); D.ph = cut.to; D.jumped = true; D.fade = Math.max(D.fade, 0.25); adv = 0; D.deadCuts = (D.deadCuts || 0) + 1; D.koFree = false; }
    }
    // never run past the tape
    const target = Math.min(D.ph + adv, Math.max(D.ph, tape.end - (stalled ? 0 : 0.15)));
    dispatch(target, { skipping: D.skipping }); D.ph = target;
    if (D.fade > 0) D.fade = Math.max(0, D.fade - dt);
    // half/full time reached on screen
    const f = tape.frameAt(D.ph);
    if (stalled && D.ph >= tape.end - 0.05) { const k = S.phase; if (k === 'ht' && D.state !== 'ht') { D.state = 'ht'; dispatch(1e9, { skipping: false }); o.onPhase && o.onPhase('ht'); } else if (k === 'ft' && D.state !== 'ft') { D.state = 'ft'; dispatch(1e9, { skipping: false }); o.onPhase && o.onPhase('ft'); } }
    if (D.pendingReplay && D.ph >= D.pendingReplay.at) { D.stage = stageFor(D.mode, { replay: true }); startReplay(D.pendingReplay.e); D.pendingReplay = null; captureGoals(D); D.frame = f; D.sample = tape.sample(D.replay.t, D.sample || undefined); return D.sample; }   // first replay frame: camera snaps to the replay, not the live play
    captureGoals(D);
    D.stage = stageFor(D.mode, { skipping: D.skipping, replay: !!D.replay, inSeg: !!inSeg(D.ph), ended: D.state === 'ft' });
    D.sample = tape.sample(D.ph, D.sample || undefined); D.frame = f;
    return D.sample;
  };
  /** Resume after half-time (engine continues). */
  D.resume = () => { if (D.state !== 'ht') return; if (match.resume) match.resume(); D.state = 'live'; stalled = false; D.jumped = true;
    if (S.half === 2 && walkOn()) { const Wk = { t: 0, dur: WALK2_DUR, skip: () => { Wk.t = Wk.dur; } }; D.walk = Wk; } };
  /** End the second-half walk-out now (the view cuts to the kick-off). */
  D.skipWalk = () => { if (D.walk) D.walk.t = D.walk.dur; };
  /** Snap the playhead to the live engine state (used before management actions in highlight modes). */
  D.syncLive = () => { if (tape.end - D.ph > 3) { dispatch(tape.end - 0.2, { skipping: true }); D.ph = tape.end - 0.2; D.jumped = true; } };
  /**
   * Fast-forward without drawing (resuming a saved match): step the engine one tick at a time until `done()` says stop,
   * calling `before()` ahead of every tick (it applies the user's recorded commands, the half-time restart included).
   * Events are dispatched as skipped (no cards, no replays); the playhead lands on the live edge. Stops at a break the
   * log does not restart (the half-time flow then runs as usual) and at full time.
   * `ph`: the playhead to land on (the screen is usually behind the engine); events after it play out live as usual.
   * @param {()=>boolean} done @param {()=>void} [before] @param {number} [ph]
   */
  D.seek = (done, before, ph) => {
    let guard = 0;
    while (guard++ < 400000) {
      if (before) before();
      if (done()) break;
      const ph = S.phase; if (ph === 'ft' || ph === 'ht') break;
      match.step(TICK); const f = tape.push(S); f.dir = S.dir ? S.dir.slice() : null; D.run.push(f);
    }
    stalled = S.phase === 'ft' || S.phase === 'ht';
    const to = ph != null && ph >= tape.start && ph < tape.end ? ph : tape.end;
    D.skipping = true; dispatch(to, { skipping: true, all: true }); D.skipping = false;
    D.ph = to; D.jumped = true; D.fade = 0.4; D.replay = null; D.pendingReplay = null; D.cut = null;
  };
  /**
   * Run the engine to the end (Sonuca git): no rendering, events still dispatched (skipped). Works in ~30 ms slices so
   * the page never freezes (a whole match is tens of thousands of ticks, several seconds of work); `update()` holds the
   * picture while it runs. `onProgress(minute)` after each slice; `alive()` false stops early (the screen was left) and
   * the match stays at the tick it reached. Resolves true at full time.
   * @param {(min:number)=>void} [onProgress] @param {()=>boolean} [alive] @returns {Promise<boolean>}
   */
  D.skipToEnd = (onProgress, alive) => new Promise((resolve) => {
    D.replay = null; D.pendingReplay = null; D.busy = true; let n = 0;
    const slice = () => {
      if (alive && !alive()) { D.busy = false; resolve(false); return; }
      const t0 = performance.now();
      while (S.phase !== 'ft' && n < 200000 && performance.now() - t0 < 30) { n++; if (S.phase === 'ht') { match.resume && match.resume(); } match.step(TICK); const f = tape.push(S); f.dir = S.dir ? S.dir.slice() : null; D.run.push(f); }
      if (S.phase !== 'ft' && n < 200000) { if (onProgress) onProgress(S.minute); setTimeout(slice, 0); return; }
      D.busy = false; dispatch(1e9, { skipping: true }); D.ph = tape.end; D.state = 'ft'; o.onPhase && o.onPhase('ft'); resolve(true);
    };
    slice();
  });

  // ---------------- replays ----------------
  function startReplay(e, full = false) {
    const plan = planGoalReplay(e, { buildUp: buildUpStart(tape, e, e.side), goalX: ctx.goalX(e.side, e.t), compact: !!o.compactReplay || D.speed >= 4, full });
    D.replay = { plan, i: 0, t: plan[0].t0, e, wait: 0.25, full }; D.jumped = true; o.onPhase && o.onPhase('replay', D.replay);
  }
  /** "Tekrarı uzat": restart the running replay as the full two-angle version. */
  D.extendReplay = () => { if (D.replay && !D.replay.full) startReplay(D.replay.e, true); };
  function updateReplay(dt) {
    const R = D.replay, c = R.plan[R.i];
    if (R.wait > 0) { R.wait -= dt; D.sample = tape.sample(R.t, D.sample || undefined); return D.sample; }
    R.t += dt * c.rate * (D.speed >= 4 ? 2 : D.speed >= 2 ? 1.5 : 1);
    if (R.t >= c.t1) { R.i++; if (R.i >= R.plan.length) { D.replay = null; D.jumped = true; D.koFree = true; o.onPhase && o.onPhase('replayEnd'); D.sample = tape.sample(D.ph, D.sample || undefined); return D.sample; } R.t = R.plan[R.i].t0; if (!R.plan[R.i].cont) { R.wait = 0.2; D.jumped = true; } }
    D.sample = tape.sample(R.t, D.sample || undefined); return D.sample;
  }
  D.skipReplay = () => { if (D.replay) { D.replay = null; D.jumped = true; o.onPhase && o.onPhase('replayEnd'); } };
  /** time the renderer should use (playhead or replay head) */
  D.viewTime = () => (D.replay ? D.replay.t : D.ph);
  D.cameraOverride = () => (D.replay ? D.replay.plan[D.replay.i] : null);
  return D;
}

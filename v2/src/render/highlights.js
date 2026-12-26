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
/** Wall seconds the minute card stays after a jump (it rises with the veil and is gone soon after play shows). */
const CARD_S = 1.6;
export const MODES = { full: 'Tümü', ext: 'Genel özet', key: 'Önemli anlar' };

/** Highlight clip shaping (seconds): build-up clamp, merge gap. */
export const HL = { MIN_LEAD: 6, MAX_LEAD: 12, MERGE_GAP: 4, LOOK: 240, FAR: 50 };

/**
 * What kind of moment an event is for a highlight mode, or null when it is not one. Pure; exported for tests.
 *  - 'key' (Önemli anlar): goals, penalties, big chances (xG ≥ 0.3, woodwork), key saves (xG ≥ 0.2), red cards.
 *  - 'ext' (Genel özet): all of those + shots on target, half-chances (xG ≥ 0.1), direct free kicks, shots from a set
 *    piece, yellow cards (short). Substitutions are never a clip (the screen shows them as a band).
 * @param {any} e normalised event @param {string} mode
 * @param {{setPiece?:boolean}} [c] setPiece: the shot came within seconds of the same side's corner / free kick
 * @returns {{tail:number, kind:string}|null}
 */
export function moment(e, mode, c = {}) {
  if (mode !== 'key' && mode !== 'ext') return null;
  const key = mode === 'key';
  switch (e.type) {
    case 'goal': return { tail: 6.5, kind: 'goal' };
    case 'penalty': return { tail: 2, kind: 'pen' };
    case 'penkick': return { tail: 2.5, kind: 'pen' };
    case 'shot': { const xg = e.xg || 0;
      if (e.pen) return { tail: 3, kind: 'pen' };
      if (xg >= 0.3 || e.outcome === 'post' || (e.outcome === 'save' && xg >= 0.2)) return { tail: 3, kind: 'big' };
      if (key) return null;
      if (e.outcome === 'save' && xg >= 0.04) return { tail: 2.6, kind: 'sot' };
      if (e.fk) return { tail: 2.6, kind: 'setp' };
      if (c.setPiece && xg >= 0.05) return { tail: 2.4, kind: 'setp' };
      if (xg >= 0.1) return { tail: 2.4, kind: 'chance' };
      return null; }
    case 'card': return e.card === 'r' ? { tail: 2.6, kind: 'red' } : key ? null : { tail: 2.2, kind: 'yellow' };
    default: return null;
  }
}
/** Tail seconds after an event for a highlight mode, or 0 if it is not a highlight (moment() → tail). Pure. */
export function highlightTail(e, mode, c) { const m = moment(e, mode === 'full' ? null : mode, c); return m ? m.tail : 0; }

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
/** Clock rate between highlights while the 2D board is on screen (× the chosen speed / 2, min 1): quick, still readable. */
export const BOARD_ROLL = { ext: 24, key: 40 };
/** The roll rate between highlights: 45× when nothing is drawn, BOARD_ROLL[mode] while the board shows the play. Pure. */
export function rollRate(mode, speed, board) { return (board && BOARD_ROLL[mode] ? BOARD_ROLL[mode] : 45) * Math.max(1, (speed || 1) / 2); }

/**
 * Build-up start for a highlight: the phase where the attack began, like a TV highlights package. Walking back from the
 * moment while the same side has the ball, the clip opens at the latest of: the ball won (−1 s), the ball last more than
 * HL.FAR m from the goal it is going to (−1 s: the forward move), or a dead ball on the way (just before it was put back in
 * play, DEAD.LEAD_OUT: the delivery, never the walk into shape). Clamped to MIN_LEAD..MAX_LEAD s before the moment, and
 * never inside a dead ball (a set piece shortly before the moment wins over the minimum lead).
 * Without tape frames (tests, stored logs) the engine's chainStart hint is used.
 * @param {{frames:any[], index:(t:number)=>number}} tape @param {any} e @param {number} side attacking side
 * @param {{min?:number, max?:number}} [o]
 */
export function buildUpStart(tape, e, side, o = {}) {
  const tEnd = e.t; const minT = tEnd - (o.max ?? HL.MAX_LEAD), maxT = tEnd - (o.min ?? HL.MIN_LEAD);
  const clamp = (t) => Math.max(minT, Math.min(maxT, t));
  const F = tape.frames;
  if (!F.length) return clamp(e.chainStart != null ? e.chainStart - 1.5 : minT);
  let i = tape.index(tEnd); const fe = F[i];
  const gx = fe && fe.dir ? (fe.dir[side] > 0 ? 105 : 0) : null;
  let t = minT;
  for (; i > 0; i--) {
    const f = F[i]; if (f.t < minT) break;
    if (f.phase === 'restart') { const kind = deadKind(f.restart); const tk = F[Math.min(F.length - 1, i + 1)].t; t = Math.max(t, tk - (DEAD.LEAD_OUT[kind] || 1.5)); break; }
    if (side != null && f.poss !== side) { t = Math.max(t, F[Math.min(F.length - 1, i + 1)].t - 1); break; }
    if (gx != null && Math.abs(f.ball[0] - gx) > HL.FAR) { t = Math.max(t, f.t - 1); break; }   // the ball back near halfway: the forward move starts here
  }
  t = clamp(t);
  // never open inside a dead ball: move to just before the kick (the delivery is the start of the move)
  let j = tape.index(t);
  if (j >= 0 && F[j].phase === 'restart') { const kind = deadKind(F[j].restart); while (j < F.length - 1 && F[j].phase === 'restart') j++;
    if (F[j].phase !== 'restart') t = Math.max(t, Math.min(F[j].t - (DEAD.LEAD_OUT[kind] || 1.5), tEnd - 1.5)); }
  return t;
}

/**
 * Highlight clips must play forward: each starts after the one before ends, none repeats footage. Pure check used by
 * the tests and the dev harness. @param {{t0:number, t1:number}[]} segs @returns {boolean}
 */
export function segsMonotonic(segs) { for (let i = 0; i < segs.length; i++) { if (!(segs[i].t1 > segs[i].t0)) return false; if (i && segs[i].t0 < segs[i - 1].t1) return false; } return true; }

/**
 * Screen transition curve (wall seconds): the veil rises to black by `at`, holds BLACK s (the cut, camera snap and any
 * re-layout happen unseen), then lifts by `dur`. Wipes slide a panel across instead (x −1 → 0 → 1). Pure.
 * @param {{t:number, at:number, dur:number}} T @returns {{a:number, x:number}}
 */
export const VEIL = { BLACK: 0.12,
  in: { dur: 0.85, at: 0.3, style: 'dip', hold: true }, cut: { dur: 0.75, at: 0.26, style: 'dip', hold: true },
  out: { dur: 0.55, at: 0.22, style: 'dip' }, dip: { dur: 0.42, at: 0.15, style: 'dip' },
  rin: { dur: 0.62, at: 0.24, style: 'wipe' }, rout: { dur: 0.62, at: 0.24, style: 'wipe', hold: true } };
export function veilAt(T) {
  const sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  const b = Math.min(VEIL.BLACK, Math.max(0, T.dur - T.at - 0.05));
  if (T.t < T.at) { const u = sm(T.t / T.at); return { a: u, x: u - 1 }; }
  if (T.t < T.at + b) return { a: 1, x: 0 };
  const u = sm((T.t - T.at - b) / Math.max(0.01, T.dur - T.at - b)); return { a: 1 - u, x: u };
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
  const segs = [];       // highlight segments {t0,t1,es,kind}: monotonic, never overlapping (segsMonotonic)
  const D = {
    tape, track, events, segs, goals: [], run: createRunStats(),
    mode: o.mode || 'full', speed: o.speed || 1, ph: 0, state: 'live', paused: false, lead: o.lead || 2.2,
    replay: null, sample: null, rate: 1, skipping: false, fade: 0, jumped: true, replays: o.replays !== false,
    /** the screen sets this while its 2D board is showing the roll between highlights (slower, watchable roll) */
    board: false, /** 'board' | 'pitch' | null: see stageFor() */ stage: null,
    /** screen transition in progress {kind, t, dur, at, style, hold, fired, fn} (VEIL), the minute card after a jump */
    trans: null, card: null, /** a highlight clip is on screen (its end fades to the board) */ onClip: false,
  };
  // last set piece and last foul per side (for the moment rules: shot from a set piece, the foul behind a card)
  const lastRestart = [null, null]; const lastFoul = new Map();
  match.on((e) => {
    if (e.t == null) e.t = S.t;
    if (e.min == null) e.min = S.minute;
    events.push(e);
    try { track.add(e); } catch (err) { /* cosmetic only */ }
    noteEvent(e);
    if (!o.fixedSegs) considerEvent(e, D.mode === 'full' ? 'ext' : D.mode);
  });
  if (o.fixedSegs) for (const sg of o.fixedSegs) segs.push({ t0: sg[0], t1: sg[1], es: [] });
  function noteEvent(e) {
    if (e.type === 'restart' && (e.side === 0 || e.side === 1)) lastRestart[e.side] = { kind: e.kind, t: e.t };
    if (e.type === 'foul' && e.by != null) lastFoul.set(e.by, e.t);
  }
  function considerEvent(e, mode) {
    const side = e.side != null ? e.side : sideOf(e.by != null ? e.by : e.pid);
    const lr = side === 0 || side === 1 ? lastRestart[side] : null;
    const mo = moment(e, mode, { setPiece: !!(lr && /corner|free|fk/.test(String(lr.kind)) && e.t - lr.t < 12) });
    if (mo) addSeg(e, mo, side);
  }
  /** every dead-ball frame between a and b (one stoppage separates the two clips: play them as one, the stoppage is cut) */
  function deadBetween(a, b) {
    const F = tape.frames; let i = tape.index(a) + 1; const j = tape.index(b); if (j - i > 1500 || j <= i) return false;
    for (; i < j; i++) if (F[i].phase !== 'restart') return false; return true;
  }
  function addSeg(e, mo, side) {
    let t0;
    if (mo.kind === 'red' || mo.kind === 'yellow') {   // a booking: the foul behind it (the other side was on the ball), then the card
      const tf = lastFoul.get(e.pid); const at = tf != null && e.t - tf < 40 ? tf : e.t;
      t0 = buildUpStart(tape, { t: at }, side === 0 || side === 1 ? 1 - side : null, { min: 3, max: 5 });
    } else t0 = buildUpStart(tape, e, side);   // build-up from the tape (the event is at the head, its past is recorded)
    const t1 = e.t + mo.tail;
    const last = segs[segs.length - 1];
    if (last && (t0 <= last.t1 + HL.MERGE_GAP || deadBetween(last.t1, t0))) { last.t1 = Math.max(last.t1, t1); last.es.push(e); return; }
    // never re-show footage: a clip opens after the previous one and after what the playhead already passed
    t0 = Math.max(t0, last ? last.t1 : -Infinity, D.onClip || D.mode === 'full' ? -Infinity : D.ph + 0.01);
    if (t1 - t0 < 1.5) return;
    segs.push({ t0, t1, es: [e], kind: mo.kind });
  }
  /** re-derive segments when the mode changes (from the recorded events); footage already passed stays passed */
  D.setMode = (m) => { D.mode = m; if (o.fixedSegs) return; segs.length = 0; lastRestart[0] = lastRestart[1] = null; lastFoul.clear();
    for (const e of events) { noteEvent(e); if (m !== 'full') considerEvent(e, m); } if (m === 'full') { D.trans = null; D.onClip = false; } };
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

  // ---------------- screen transitions (VEIL) ----------------
  /** Start a transition; `fn` runs unseen at its peak (the veil is black / the wipe covers the screen). */
  function beginTrans(kind, fn) { const V = VEIL[kind]; const k = D.speed >= 4 ? 0.6 : 1; const P = D.trans;
    const T = { kind, t: 0, dur: V.dur * k, at: V.at * k, style: V.style, hold: !!V.hold, fired: false, fn };
    if (P && P.style === T.style) T.t = Math.min(T.at, veilAt(P).a * T.at);   // a veil still lifting: carry on from where it is, no flash
    D.trans = T; }
  /** a skip card for a jump to tape time `to`: the new minute, how far the clock moved, the score */
  function skipCard(from, to) { const fa = tape.frameAt(from), fb = tape.frameAt(to); if (!fb) return null;
    const dm = fa ? Math.max(0, Math.round((fb.clock - fa.clock) / 60)) : 0;
    return { text: `${fb.ml || fb.min}'`, sub: dm >= 1 ? `+${dm} dk` : '', score: (fb.score || [0, 0]).join('-'), t: 0 }; }
  /** jump into a highlight clip (run at a transition's peak) */
  function enterClip(sg, to) { const from = D.ph; dispatch(to, { skipping: true }); D.ph = to; D.jumped = true; D.skipping = false; D.onClip = true; D.koFree = false;   // a kick-off wait freed by an earlier replay is not this clip's
    D.cut = { seg: sg, n: (D.cut?.n || 0) + 1 }; D.card = skipCard(from, to); }
  /** a clip (or its replay) is over: straight into the next one when it is already on tape, else back to the board roll */
  function leaveClip() { D.onClip = false;
    const cur = inSeg(D.ph); if (cur) { const to = Math.min(cur.t1 + 0.05, tape.end); dispatch(to, { skipping: true }); D.ph = Math.max(D.ph, to); }   // the rest of the tail is behind the veil: it is not entered again
    const nx = nextSeg(D.ph); if (nx && tape.end >= nx.t0) enterClip(nx, nx.t0); else { D.skipping = true; D.jumped = true; } }
  /** veil state for the screen: {a, x, style, card:{text,sub,score,a}|null} (match screen: mountVeil(...).set()) */
  D.veil = () => { const T = D.trans; const v = T ? veilAt(T) : { a: 0, x: -1 }; const C = D.card;
    const ca = C ? Math.min(1, C.t / 0.15) * Math.min(1, Math.max(0, (CARD_S - C.t) / 0.35)) : 0;
    return { a: v.a, x: v.x, style: T ? T.style : 'dip', card: C && ca > 0 ? Object.assign({ a: ca }, C) : null }; };
  function tickTrans(dt) {
    if (D.card) { D.card.t += dt; if (D.card.t > CARD_S) D.card = null; }
    const T = D.trans; if (!T) return;
    T.t += dt; if (!T.fired && T.t >= T.at) { T.fired = true; try { T.fn && T.fn(); } finally { D.jumped = true; } }
    if (T.t >= T.dur) D.trans = null;
  }

  /**
   * Advance by wall dt. Returns the sample to render.
   * @param {number} dt
   */
  D.update = (dt) => {
    dt = Math.min(dt, 0.1); D.jumped = false;
    if (!D.paused && !D.busy) tickTrans(dt);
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
    const hl = D.mode !== 'full';
    if (!hl) {
      const need = D.ph + adv + D.lead; let guard = 0; while (tape.end < need && !stalled && guard++ < 400) stepEngine(1);
      D.skipping = false;
    } else {
      // keep the engine ahead until the next highlight (and its tail) is on tape; with none known, look HL.LOOK s ahead
      // (the engine runs hundreds of times faster than real time, so the gap between moments is only seconds of roll)
      const budget = performance.now() + (D.skipping ? 14 : 6); let guard = 0;   // search harder while nothing is on screen
      while (!stalled && performance.now() < budget && guard++ < 2000) { const nx = inSeg(D.ph) || nextSeg(D.ph); if (nx && tape.end >= Math.min(nx.t1, Math.max(nx.t0, D.ph) + 30) + D.lead) break; if (!nx && tape.end > D.ph + HL.LOOK) break; stepEngine(5); }
      const cur = inSeg(D.ph); const T = D.trans && !D.trans.fired ? D.trans : null;
      if (T) { if (T.hold) adv = 0; }                       // the screen is going to black: hold, the jump comes at the peak
      else if (cur) { if (D.skipping) { const ph0 = D.ph; adv = 0; beginTrans('in', () => enterClip(cur, Math.max(ph0, D.ph))); } else D.skipping = false; }   // rolled into a moment: fade in where it is
      else {
        const nx = nextSeg(D.ph);
        if (nx && tape.end >= nx.t0) { adv = 0; beginTrans(D.onClip ? 'cut' : 'in', () => enterClip(nx, nx.t0)); }   // cut to the build-up of the next highlight
        else if (D.onClip) beginTrans('out', () => leaveClip());   // the clip is over: fade to the board, its last moments play under the fade
        else if (stalled && (!nx || nx.t0 > tape.end)) { D.skipping = true; adv = tape.end - D.ph; D.jumped = true; D.fade = 0.3;   // nothing left before the break: go straight to it
        } else { D.skipping = true; adv = Math.min(dt * rollRate(D.mode, D.speed, D.board), Math.max(0, tape.end - (stalled ? D.lead : HL.MAX_LEAD + 1) - D.ph)); }   // a moment found now still has its build-up ahead
      }
    }
    // dead ball: look ahead for the restart and cut the walk-into-shape (any mode, any speed; a quick dip in the highlight
    // modes hides the players being placed)
    if (!D.skipping && !(D.trans && !D.trans.fired) && tape.frameAt(D.ph + adv)?.phase === 'restart') {
      // long stoppages (injury treatment and a substitution can run past two minutes) must still be found and cut
      const budget = performance.now() + 12; let guard = 0;
      while (!stalled && tape.frames[tape.frames.length - 1].phase === 'restart' && tape.end < D.ph + 300 && performance.now() < budget && guard++ < 800) stepEngine(5);
      const cut = deadCut(tape, D.ph + adv, !!D.koFree);
      if (cut && !(D.pendingReplay && D.pendingReplay.at <= cut.to)) {
        const go = () => { if (cut.to <= D.ph) return; dispatch(cut.to, { skipping: true }); D.ph = cut.to; D.jumped = true; D.deadCuts = (D.deadCuts || 0) + 1; D.koFree = false; };
        if (hl && D.onClip) beginTrans('dip', go); else { go(); D.fade = Math.max(D.fade, 0.25); adv = 0; }
      }
    }
    // never run past the tape
    const target = Math.min(D.ph + adv, Math.max(D.ph, tape.end - (stalled ? 0 : 0.15)));
    dispatch(target, { skipping: D.skipping }); D.ph = target;
    if (D.fade > 0) D.fade = Math.max(0, D.fade - dt);
    // half/full time reached on screen
    const f = tape.frameAt(D.ph);
    if (stalled && D.ph >= tape.end - 0.05) { const k = S.phase; if (k === 'ht' && D.state !== 'ht') { D.state = 'ht'; D.trans = null; D.onClip = false; dispatch(1e9, { skipping: false }); o.onPhase && o.onPhase('ht'); } else if (k === 'ft' && D.state !== 'ft') { D.state = 'ft'; D.trans = null; D.onClip = false; dispatch(1e9, { skipping: false }); o.onPhase && o.onPhase('ft'); } }
    // goal replay: a wipe in, the replay starts under it (live play holds under the wipe for its first part)
    if (D.pendingReplay && !D.trans && D.ph >= D.pendingReplay.at) { const pr = D.pendingReplay; beginTrans('rin', () => { if (D.pendingReplay !== pr) return; D.stage = stageFor(D.mode, { replay: true }); startReplay(pr.e); D.pendingReplay = null; captureGoals(D); D.sample = tape.sample(D.replay.t, D.sample || undefined); }); }
    captureGoals(D);
    D.stage = stageFor(D.mode, { skipping: D.skipping, replay: !!D.replay, inSeg: !!inSeg(D.ph) && !D.skipping, ended: D.state === 'ft' });
    D.sample = tape.sample(D.ph, D.sample || undefined); D.frame = f;
    return D.sample;
  };
  /** Resume after half-time (engine continues). */
  D.resume = () => { if (D.state !== 'ht') return; if (match.resume) match.resume(); D.state = 'live'; stalled = false; D.jumped = true;
    if (S.half === 2 && walkOn()) { const Wk = { t: 0, dur: WALK2_DUR, skip: () => { Wk.t = Wk.dur; } }; D.walk = Wk; } };
  /** End the second-half walk-out now (the view cuts to the kick-off). */
  D.skipWalk = () => { if (D.walk) D.walk.t = D.walk.dur; };
  /** Snap the playhead to the live engine state (used before management actions in highlight modes). */
  D.syncLive = () => { if (tape.end - D.ph > 3) { D.trans = null; dispatch(tape.end - 0.2, { skipping: true }); D.ph = tape.end - 0.2; D.jumped = true; } };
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
    D.ph = to; D.jumped = true; D.fade = 0.4; D.replay = null; D.pendingReplay = null; D.cut = null; D.trans = null; D.card = null; D.onClip = false;
  };
  /**
   * Run the engine to the end (Sonuca git): no rendering, events still dispatched (skipped). Works in ~30 ms slices so
   * the page never freezes (a whole match is tens of thousands of ticks, several seconds of work); `update()` holds the
   * picture while it runs. `onProgress(minute)` after each slice; `alive()` false stops early (the screen was left) and
   * the match stays at the tick it reached. Resolves true at full time.
   * @param {(min:number)=>void} [onProgress] @param {()=>boolean} [alive] @returns {Promise<boolean>}
   */
  D.skipToEnd = (onProgress, alive) => new Promise((resolve) => {
    D.replay = null; D.pendingReplay = null; D.trans = null; D.card = null; D.onClip = false; D.busy = true; let n = 0;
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
    if (R.t >= c.t1) {
      if (R.i + 1 >= R.plan.length) {   // last part done: hold its last frame under a wipe, live play comes back at the peak
        R.t = c.t1; if (!D.trans) beginTrans('rout', () => endReplay(true)); D.sample = tape.sample(R.t, D.sample || undefined); return D.sample; }
      R.i++; R.t = R.plan[R.i].t0; if (!R.plan[R.i].cont) { R.wait = 0.2; D.jumped = true; } }
    D.sample = tape.sample(R.t, D.sample || undefined); return D.sample;
  }
  /** back to live play after a replay; in a highlight mode the clip ends with it when its tail is (nearly) done */
  function endReplay(wiped) {
    if (!D.replay) return; D.replay = null; D.jumped = true; D.koFree = true; o.onPhase && o.onPhase('replayEnd');
    if (wiped && D.mode !== 'full' && D.onClip) { const cur = inSeg(D.ph); if (!cur || cur.t1 - D.ph < 3) leaveClip(); }
    D.sample = tape.sample(D.ph, D.sample || undefined);
  }
  D.skipReplay = () => { if (D.replay) { D.trans = null; endReplay(false); } };
  /** time the renderer should use (playhead or replay head) */
  D.viewTime = () => (D.replay ? D.replay.t : D.ph);
  D.cameraOverride = () => (D.replay ? D.replay.plan[D.replay.i] : null);
  return D;
}

/**
 * The transition veil over the match stage and the 2D board (a black dip or a broadcast wipe) and the minute card shown
 * after a jump ("67'", "+12 dk", the score). DOM only when called; styles .mx-veil* in src/ui/css/match.css.
 * `set(v)` each frame with director.veil() (or null to clear).
 * @param {HTMLElement} host the match root (grid area "stage" is shared with the board)
 */
export function mountVeil(host) {
  const doc = host.ownerDocument; const mk = (c, tag = 'div') => { const e = doc.createElement(tag); e.className = c; return e; };
  const el = mk('mx-veil'); el.setAttribute('aria-hidden', 'true');
  const k = mk('mx-veil__k'), w = mk('mx-veil__w'), c = mk('mx-veil__c'), cm = mk('mx-veil__m', 'b'), cs = mk('mx-veil__s', 'small');
  c.append(cm, cs); el.append(k, w, c); host.appendChild(el);
  let last = ''; let rm = false; try { rm = !!doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* no media queries */ }
  return {
    el,
    set(v) {
      const a = v ? v.a : 0, wipe = !!v && v.style === 'wipe' && !rm, C = v && v.card;   // reduced motion: every transition is a plain dip
      const key = [a.toFixed(3), wipe ? v.x.toFixed(3) : '', C ? C.a.toFixed(2) + C.text + C.sub + C.score : ''].join('|'); if (key === last) return; last = key;
      el.classList.toggle('is-on', a > 0.001 || !!C);
      k.style.opacity = wipe ? '0' : String(a);
      w.style.opacity = wipe && a > 0.001 ? '1' : '0'; w.style.setProperty('--x', wipe ? String(v.x) : '-1');
      c.style.opacity = C ? String(C.a) : '0';
      if (C) { if (cm.textContent !== C.text) cm.textContent = C.text; const s = [C.sub, C.score].filter(Boolean).join(' · '); if (cs.textContent !== s) cs.textContent = s; }
    },
    remove() { el.remove(); },
  };
}

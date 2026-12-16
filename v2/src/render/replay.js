/**
 * Replays. A goal replay shows the real build-up twice:
 *   1. broadcast angle, close, real time, from the moment the move started;
 *   2. behind-the-goal angle, slow motion (0.5×), the last ~3.5 s.
 * Post-match: `buildReel(goals)` turns the stored goal tapes into a highlight reel ("Maç özeti").
 * @module render/replay
 */

/**
 * @param {{t:number}} e goal event
 * @param {{buildUp:number, goalX:number, compact?:boolean}} o  compact: shorter cut (fast speeds, demo reels)
 * @returns {{t0:number,t1:number,cam:string,zoom:number,rate:number,label:string}[]}
 */
export function planGoalReplay(e, o) {
  // default in-match replay: ONE broadcast angle, about 7.5 s, the last moments slowed (no cut between the two parts).
  // The full two-angle replay stays for "Tekrarı uzat" and post-match highlights (o.full).
  if (!o.full) {
    const t0 = e.t - (o.compact ? 3.2 : 4.5), ts = e.t - 1.2;
    return [
      { t0, t1: ts, cam: 'tv', zoom: 2, rate: 1, label: 'Tekrar' },
      { t0: ts, t1: e.t + (o.compact ? 0.6 : 1.0), cam: 'tv', zoom: 2, rate: 0.6, label: 'Tekrar · ağır çekim', cont: true },
    ];
  }
  // set-piece goals (penalty, direct free kick) have no open-play build-up worth showing: start at the run-up
  const setPiece = e.how === 'pen' || e.how === 'fk';
  const t0 = o.compact || setPiece ? e.t - 3 : Math.min(e.t - 3, Math.max(e.t - 9, o.buildUp));
  return [
    { t0, t1: e.t + (o.compact ? 0.9 : 1.3), cam: 'tv', zoom: 2, rate: 1, label: 'Tekrar' },
    { t0: e.t - (o.compact ? 2.2 : 3.4), t1: e.t + (o.compact ? 0.7 : 1.0), cam: o.goalX > 52 ? 'endR' : 'endL', zoom: 1, rate: 0.5, label: 'Kale arkası · ağır çekim' },
  ];
}

/** Capture goal tapes once they are complete (call each frame; cheap). */
export function captureGoals(director) {
  for (const gl of director.goals) if (!gl.frames && director.tape.end >= gl.t1) gl.frames = director.tape.slice(gl.t0, gl.t1);
}

/**
 * Highlight reel from captured goals (post-match): one broadcast clip per goal, chronological.
 * @param {{e:any, frames:any[]|null, t0:number, t1:number}[]} goals
 */
export function buildReel(goals) {
  return goals.filter(g => g.frames && g.frames.length > 5).map(g => ({ e: g.e, frames: g.frames, t0: g.frames[0].t, t1: g.frames[g.frames.length - 1].t, cam: 'tv', zoom: 1, rate: 1 }));
}

/**
 * Compact event log stored with the result (T2: "store the event log for replays", since the same seed can diverge
 * between Node and browsers). Keeps what the result screen, shot map, momentum and a later re-watch need: goals, shots,
 * cards, substitutions, penalties and saves, with times, minutes, players and positions. Pure.
 * @param {any[]} events normalised events (render/adapter.js)
 * @returns {{t:number, min:any, type:string, side?:number, by?:any, pid?:any, ast?:any, in?:any, out?:any, x?:number, y?:number, xg?:number, outcome?:string, og?:boolean, how?:string, card?:string}[]}
 */
export function compactLog(events) {
  const KEEP = new Set(['goal', 'shot', 'card', 'sub', 'penalty', 'save']);
  const r2 = (v) => (v == null ? undefined : Math.round(v * 100) / 100);
  const out = [];
  for (const e of events || []) {
    if (!KEEP.has(e.type)) continue;
    const raw = e.raw || {};
    const o = { t: r2(e.t), min: e.min, type: e.type };
    for (const k of ['side', 'by', 'pid', 'ast', 'in', 'out', 'outcome', 'og', 'how', 'card']) if (e[k] != null && e[k] !== false) o[k] = e[k];
    if (e.type === 'shot' || e.type === 'goal') { const x = e.x ?? raw.x, y = e.y ?? raw.y; if (x != null) { o.x = r2(x); o.y = r2(y); } if (e.xg != null) o.xg = r2(e.xg); }
    out.push(o);
  }
  return out;
}

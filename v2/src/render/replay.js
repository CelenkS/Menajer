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

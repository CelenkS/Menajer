/**
 * Picks real engine moments for the T3 demo reel (skill move → shot, two different goalkeeper saves, a goal).
 * Runs the wrapped engine headless with the same seed the page will use, so the segments match exactly.
 */
import { wrapEngine } from '../../src/render/adapter.js';

/**
 * @param {(o:any)=>any} createMatch @param {any} home @param {any} away @param {number} seed
 * @returns {{segs:number[][], picks:any[]}|null}
 */
export function findDemoSegs(createMatch, home, away, seed) {
  const w = wrapEngine(createMatch({ home, away, seed, attendance: 21400, pauseAtBreaks: true }), { home, away });
  const ev = []; w.on((e) => ev.push(e));
  let g = 0; while (w.state.phase !== 'ft' && g++ < 120000) { w.step(0.1); if (w.state.phase === 'ht') w.resume(); }
  const shots = ev.filter((e) => e.type === 'shot');
  const shotBefore = (t) => shots.filter((x) => x.t <= t && t - x.t < 3).pop();
  // (a) successful skill then a shot by the same player within 6 s
  let a = null;
  for (const s of ev) { if (s.type !== 'skill' || !s.success || !s.raw || s.raw.y < 22) continue; // readable: not on the far touchline
    const sh = shots.find((x) => x.side === s.side && x.t > s.t && x.t - s.t < 7);
    const cand = sh ? { t0: s.t - 2, t1: sh.t + 2, skillShot: true } : { t0: s.t - 2, t1: s.t + 3 }; if (!a || (cand.skillShot && !a.skillShot)) a = cand; if (a.skillShot) break; }
  if (!a) return null;
  // (b)(c) two saves of different kinds (a diving save and a catch/smother), each with its shot
  const far = (t, list) => list.every((p) => Math.abs(t - p.t0) > 15);
  const picks = [a];
  const dive = ev.find((x) => x.type === 'save' && x.dive && x.kind !== a.saveKind && far(x.t, picks) && shotBefore(x.t));
  if (!dive) return null; picks.push({ t0: shotBefore(dive.t).t - 2.2, t1: dive.t + 1.8, saveKind: dive.kind + (dive.z > 1.55 ? '-high' : dive.z < 0.5 ? '-low' : '') });
  const hold = ev.find((x) => x.type === 'save' && !x.dive && (x.kind === 'catch' || x.kind === 'smother') && far(x.t, picks) && shotBefore(x.t));
  if (hold) picks.push({ t0: shotBefore(hold.t).t - 2.2, t1: hold.t + 2.2, saveKind: hold.kind });   // optional: engine balance changes make held saves rarer
  const gl = ev.find((x) => x.type === 'goal' && far(x.t, picks));
  if (!gl) return null; picks.push({ t0: gl.t - 3.5, t1: gl.t + 3, goal: true });
  picks.sort((x, y) => x.t0 - y.t0);
  return { segs: picks.map((p) => [+p.t0.toFixed(1), +p.t1.toFixed(1)]), picks };
}

/**
 * Segment around the first event matching a predicate (for checking one animation in the harness: ?find=gather).
 * @param {(o:any)=>any} createMatch @param {any} home @param {any} away @param {number} seed @param {(e:any)=>boolean} pred
 * @returns {{segs:number[][], picks:any[]}|null}
 */
export function findEventSeg(createMatch, home, away, seed, pred) {
  const w = wrapEngine(createMatch({ home, away, seed, attendance: 21400, pauseAtBreaks: true }), { home, away });
  let hit = null; w.on((e) => { if (!hit && pred(e)) hit = e; });
  let g = 0; while (!hit && w.state.phase !== 'ft' && g++ < 120000) { w.step(0.1); if (w.state.phase === 'ht') w.resume(); }
  return hit ? { segs: [[+(hit.t - 4).toFixed(1), +(hit.t + 4).toFixed(1)]], picks: [{ t0: hit.t - 4, t1: hit.t + 4, type: hit.type, k: hit.k }] } : null;
}

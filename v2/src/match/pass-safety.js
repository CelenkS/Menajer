// Pass safety: an interception-time model (the RoboCup "strict pass check" idea, written from scratch for this engine).
// For a candidate pass the ball's flight is the one the engine will actually play (doPass: firm ground ball that slows
// with friction, or a lofted parabola), and for every opponent we compare the time he needs to reach points along the
// lane (reaction + acceleration-limited run from his current velocity) with the time the ball needs to get there. The
// margin goes through the same sigmoid the engine's lane roll uses, so the passer's estimate tracks what will happen.
// The receiver's own arrival, the passer's execution scatter (passing / technique / composure) and the receiver's first
// touch complete P(success). Deterministic: the only randomness is one perception draw per candidate from the match rng.
import { L, W, CY, clamp, hyp, sig, segDist } from './geom.js';
import { ATTR } from './attr-model.js';
import { PASS_SD } from './brain.js'; // (cycle is safe: read at call time)

/** Ground paces the passer can choose (× the engine's standard strike for the distance). */
export const PACES = [1, 1.16, 0.86];
const K_INT = 4.2, B_INT = -0.6; // engine laneRisks: sig((tb − td)·4.2 − 0.6)
const LANE_C = [0.08, 0.16, 0.25, 0.34, 0.43, 0.52, 0.61, 0.7, 0.79, 0.87];
const Z_REACH = 2.4; // a lofted ball is playable below this height
const tbs = new Float64Array(16), zs = new Float64Array(16); // per-call scratch (single-threaded, not re-entrant across awaits)

/** The engine's flight for a pass of length d (doPass). */
export function ballFlight(d, lofted, pace = 1) {
  if (lofted) { const speed = clamp(13 + d * 0.22, 14, 28); return { lofted: true, d, speed, T: 0.6 + d / speed * 1.05, h: clamp(1.5 + d * 0.11, 2, 14) }; }
  const speed = clamp(12.5 + d * 0.36, 11, 27) * pace;
  return { lofted: false, d, speed, T: d / speed * 1.18 + 0.1, h: 0 };
}
/** Time at which the ball has covered fraction c of the lane (ground: s = 1 − (1 − u)^1.35). */
export function ballTimeAt(fl, c) {
  if (fl.lofted) return c * fl.T;
  const cc = Math.min(c, 0.999);
  return (1 - Math.pow(1 - cc, 1 / 1.35)) * fl.T;
}
export function ballZAt(fl, c) { return fl.lofted ? 4 * fl.h * c * (1 - c) : 0; }

/**
 * Time for player pl to get within `reach` of (x, y): reaction, then an acceleration-limited run that starts from the
 * component of his current velocity towards the point (a man running the other way first has to stop).
 */
export function runTime(pl, x, y, react, reach = 1) {
  const dx = x - pl.x, dy = y - pl.y; const dist = hyp(dx, dy);
  const s = dist - reach; if (s <= 0) return Math.max(0, react * 0.5);
  const vmax = pl.vmax || 7, a = (pl.amax || 4) * 1.25; // a dash for a loose / passed ball is all-out
  let v0 = ((pl.vx || 0) * dx + (pl.vy || 0) * dy) / (dist || 1);
  let turn = 0; if (v0 < 0) { turn = -v0 / a; v0 = 0; } // brake first
  v0 = Math.min(v0, vmax);
  const sa = (vmax * vmax - v0 * v0) / (2 * a);
  const t = s <= sa ? (-v0 + Math.sqrt(v0 * v0 + 2 * a * s)) / a : (vmax - v0) / a + (s - sa) / vmax;
  return react + turn + t;
}

/**
 * Pass safety for p → q at world (tx, ty).
 * o: {lofted, thr, press, pace, throwIn, noise(σ seconds, already drawn), passErr, ctx}
 * Returns {ps, keep, pRecv, acc, ctrl, inter:{d,x,y,p}|null, ix, iy, slack, fl}
 */
export function passSafety(m, p, q, tx, ty, o = {}) {
  const lofted = !!o.lofted, press = o.press ?? 9;
  const d = hyp(tx - p.x, ty - p.y);
  const fl = ballFlight(d, lofted, lofted ? 1 : o.pace || 1);
  const O = m.teams[1 - p.side];
  const noise = o.noise || 0; // perception: + makes him think the lane is safer than it is
  let keep = 1, wx = 0, wy = 0, wp = 0, best = null, bestP = 0;
  const NC = LANE_C.length; for (let k = 0; k < NC; k++) { tbs[k] = ballTimeAt(fl, LANE_C[k]); zs[k] = ballZAt(fl, LANE_C[k]); }
  const [tOwnA, tOwnY] = m.tf(1 - p.side, tx, ty); const boxBall = tOwnA < 18 && Math.abs(tOwnY - CY) < 17;
  // ── lane: every opponent near the line, sampled along the flight
  for (const dd of O.xi) {
    if (dd.off || dd.lockT > 0) continue;
    const [sd, c0] = segDist(dd.x, dd.y, p.x, p.y, tx, ty);
    if (sd > 11 || c0 < 0.02 || c0 > 1.15) continue;
    if (dd.isGK && !m.gkCanCome(dd, tx, ty)) continue;
    const react = ATTR.react(dd.e, dd.beaten > 0) - (boxBall && !dd.isGK ? 0.06 : 0);
    const reach = (lofted ? 0.9 : 1.05) + (dd.isGK ? 0.9 : 0) + (boxBall && !dd.isGK ? 0.5 : 0);
    let mBest = 9, cB = 0;
    for (let k = 0; k < NC; k++) {
      if (lofted && zs[k] > Z_REACH + (dd.isGK ? 0.4 : 0)) continue;
      const c = LANE_C[k];
      if (Math.abs(c - c0) > 0.45 && sd > 4) continue; // far along the lane from him: never his ball
      const px = p.x + (tx - p.x) * c, py = p.y + (ty - p.y) * c;
      const mg = runTime(dd, px, py, react, reach) - tbs[k];
      if (mg < mBest) { mBest = mg; cB = c; }
    }
    if (mBest > 2.5) continue;
    let pi = sig(-K_INT * (mBest + noise) + B_INT) * ATTR.readGame(dd.e);
    pi = clamp(pi, 0, 0.95);
    if (pi < 0.01) continue;
    const contrib = keep * pi; keep *= 1 - pi;
    wx += contrib * (p.x + (tx - p.x) * cB); wy += contrib * (p.y + (ty - p.y) * cB); wp += contrib;
    if (contrib > bestP) { bestP = contrib; best = dd; }
  }
  // ── the target: can the receiver get there before (or with) the ball, and before the nearest opponent?
  const Tb = ballTimeAt(fl, 1);
  let tR = 0, slack = 1;
  if (q) {
    tR = runTime(q, tx, ty, 0.2 - 0.12 * q.e.ant, 1.0);
    let tO = 9, nearO = 9;
    for (const dd of O.xi) {
      if (dd.off) continue; const dz = hyp(dd.x - tx, dd.y - ty); if (dz < nearO) nearO = dz; if (dz > 14) continue;
      if (dd.isGK && !m.gkCanCome(dd, tx, ty)) continue;
      const t = runTime(dd, tx, ty, ATTR.react(dd.e, dd.beaten > 0), 1.0 + (dd.isGK ? 0.6 : 0)); if (t < tO) tO = t;
    }
    // the receiver collects at max(his arrival, ball arrival); an opponent arriving before that contests it
    const tGet = Math.max(tR, Tb);
    slack = tO - tGet + noise;
    var pRecv = sig(4 * slack + 1.6) * (tR > Tb + 1.2 ? sig(3 * (Tb + 1.8 - tR)) : 1); // a ball he cannot reach rolls on
    var tight = nearO < 1.6;
  } else { pRecv = 0.5; tight = false; }
  if (o.throwIn) pRecv = Math.max(pRecv, 0.55);
  // ── execution: the engine's scatter for this passer, pace and pressure. How much of his true scatter (PEX, the
  // badly hit ball) he allows for is his self-knowledge: good decision-makers price it, poor ones are overconfident.
  const skill = ATTR.passSkill(p.e, lofted, o.thr ? 'through' : '');
  const pace = lofted ? 1 : o.pace || 1;
  const pex = 1 + ((m.kPex ?? 1) - 1) * ATTR.selfKnow(p.e);
  const sd = (m.kPsd ?? 1) * pex * PASS_SD * ATTR.sdBase(d, lofted) * (1.45 - skill) * ATTR.pressErr(p.e.cmp, press) * (o.passErr ?? p.T.P.passErr) * (1 + 0.6 * (pace - 1)) * (1 + (p.weakPen || 0)) * (o.restart ? 0.85 : 1);
  const pBad = ATTR.selfKnow(p.e) * (m.kPbad ?? 1) * (0.02 + 0.09 * (1 - skill)) * (press < 2 ? 1.6 : 1) * (lofted ? 1.6 : 1) * (o.passErr ?? p.T.P.passErr);
  // the receiver collects within ~1.7 m of where the ball arrives; a little spare time lets him adjust a step
  const tol = q ? (lofted ? 1.8 + 1.1 * clamp(Tb - tR, 0, 3) : 1.8 + 0.5 * clamp(Tb - tR, 0, 1)) : 2.6; // a high ball is read in flight
  const accOf = (s2) => 1 - Math.exp(-(tol * tol) / (2 * s2 * s2 + 1e-6));
  const acc = (1 - pBad) * accOf(sd) + pBad * accOf(sd * 4.2);
  const ctrl = q ? ATTR.control(q.e, fl.speed * (lofted ? 0.4 : 0.55), lofted && fl.h > 3, tight) : 0.9;
  let ps = keep * pRecv * (0.15 + 0.85 * acc) * ctrl; // a ball off target is sometimes still ours (the loose ball)
  if (o.thr) ps *= 0.9; // a ball in behind also needs the run timed and onside
  if (o.throwIn) ps = Math.max(ps, 0.3);
  ps = clamp(ps, 0, 0.995);
  const ix = wp > 0 ? wx / wp : (p.x + tx) / 2, iy = wp > 0 ? wy / wp : (p.y + ty) / 2;
  return { ps, keep, pRecv, acc, ctrl, inter: best ? { d: best, p: bestP } : null, ix, iy, slack, fl, tR, Tb, sd, tol };
}

/** Best ground pace for this pass (fixed order, ties keep the standard strike). Lofted balls have one pace. */
export function bestPace(m, p, q, tx, ty, o) {
  if (o.lofted || o.throwIn) return { pace: 1, r: passSafety(m, p, q, tx, ty, o) };
  let bp = 1, br = null;
  const d = hyp(tx - p.x, ty - p.y);
  for (const pace of PACES) {
    if (pace < 1 && d > 18) continue; // a soft ball over 18 m is a gift
    o.pace = pace; const r = passSafety(m, p, q, tx, ty, o);
    if (!br || r.ps > br.ps + 0.01) { br = r; bp = pace; }
    if (pace === 1 && (r.keep > 0.97 && r.pRecv > 0.95)) break; // nobody near the lane or the target: the standard strike
  }
  return { pace: bp, r: br };
}

void L; void W;

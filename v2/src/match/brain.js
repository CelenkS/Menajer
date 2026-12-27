// Off-ball movement (team shape, pressing, marking, runs, overlaps) and on-ball decisions.
// Works in team frames: a side always attacks toward ax = 105.
import { L, W, CY, clamp, hyp, segDist, BOX_D, BOX_HW } from './geom.js';
import { laneOf, zoneOf } from './roles2.js';
import { pv, goalDist } from './model.js';
import { STAFF_FX } from './staff-fx.js';
import { setPieceFlight } from './setpieces.js';
import { offBallTargetsV2 } from './offball-v2.js';
import { TEAMBRAIN_V, formationMap, queryMap, teamState, pressTrigger, pressState, lineOffset, markSpot, commit, tb } from './teambrain.js';
import { bestPace, passSafety } from './pass-safety.js';
import { ATTR } from './attr-model.js';
import { PB, lookAhead, chooseOnBall, dangerMul, runFactor, pressWill } from './player-brain.js';
/** angle (degrees) the goal mouth subtends from team-frame (a, y) (v5 player brain) */
const goalAngle = (a, y) => { const dx = Math.max(0.3, L - a); return Math.abs(Math.atan2(y - CY + 3.66, dx) - Math.atan2(y - CY - 3.66, dx)) * 57.2958; };

/** Shot appetite calibration (shots per match). */
export const K_SHOT = 0.155; // 0.165 before carries and holds inside the box were valued on the shot scale; 0.14 before body facing/turn rate; 0.2 before close-range finishing (shots in front of goal taken early); 0.215 before the balance round (presets with team instructions, press-broken counters, home 0.045 lifted goals to 2.95); 0.27 before snappy restarts
/** Global pass-error scale (calibrated: completion 80–84%). */
export const PASS_SD = 0.88;
/** Decision temperature base. */
const TAU = 0.0045;

/** Per-team context, refreshed every 0.2 s. */
export function teamContext(m, side) {
  const b = m.ball; const T = m.teams[side];
  const owner = b.owner; const fl = b.flight;
  const [bax, bay] = m.tf(side, b.x, b.y);
  const inPoss = owner ? owner.side === side : fl && fl.by ? fl.by.side === side && fl.kind !== 'shot' : m.poss === side;
  const offL = m.offLine(side);
  // our own last line (own frame)
  let back = 999; for (const p of T.xi) { if (p.off || p.isGK) continue; const a = m.ax(p); if (a < back) back = a; }
  // the block's reference point trails the ball a little (time constant ~0.7 s, at most 7 m/s): a team shifts with the play,
  // it does not slide 1:1 behind every pass, which had all twenty outfielders running continuously (~200 m/min)
  const dtS = T.sbT == null ? 9 : m.clock - T.sbT; T.sbT = m.clock;
  if (dtS > 1.5 || T.sbx == null || m.phase !== 'play') { T.sbx = bax; T.sby = bay; }
  else { const k = Math.min(1, dtS / 0.7), cap = 7 * dtS; T.sbx += clamp((bax - T.sbx) * k, -cap, cap); T.sby += clamp((bay - T.sby) * k, -cap, cap); }
  return { side, bax, bay, sbx: T.sbx, sby: T.sby, inPoss, offL, back, owner, carrierPress: owner ? m.pressureOn(owner) : 9 };
}

/** Opponent/own position in `side`'s frame from cached own-frame coords (fx, fy). */
const fxIn = (q, side) => (q.side === side ? q.fx : L - q.fx);
const fyIn = (q, side) => (q.side === side ? q.fy : W - q.fy);

/** Compute targets for every off-ball player (one team per call when `only` is given). */
export function offBallTargets(m, only = -1) {
  if (m.engineV < TEAMBRAIN_V) return offBallTargetsV2(m, only); // a match saved on an older engine replays its own shape
  for (const p of m.ps) { p.fx = m.ax(p); p.fy = m.ay(p); }
  for (const side of [0, 1]) {
    if (only >= 0 && side !== only) continue;
    const T = m.teams[side]; const c = m.ctx[side];
    // players still reacting to the change of possession keep their old target (familiarity lag, a few tenths of a second)
    let saved = null;
    for (const p of T.xi) if (p.lagUntil > m.clock && !p.off) (saved ||= []).push([p, p.tx, p.ty, p.urg]);
    if (c.inPoss) attackShape(m, T, c); else defendShape(m, T, c);
    if (saved) for (const [p, tx, ty, u] of saved) if (m.ball.owner !== p) { p.tx = tx; p.ty = ty; p.urg = u; }
  }
  // a set-piece delivery in the air (engine v2): the routine's runs, markers and zones have the last word
  if (m.ball.flight && m.ball.flight.spr) setPieceFlight(m, m.ball.flight);
}

/** Run timing from off-the-ball, anticipation and decisions (0..1). */
function offTiming(p) { return (0.45 * p.e.otb + 0.35 * p.e.ant + 0.2 * p.e.dec) * (1 - FAM_RUN * (p.famD ? p.famD.ip : 0)); }
/** Familiarity sizes (mirrors engine.js FAM; kept local to avoid an import cycle). */
const FAM_RUN = 0.12, FAM_JIT = 1.5, FAM_LINE = 1.1, FAM_TRAP = 0.25, FAM_PDIST = 0.08, FAM_PURG = 0.05, FAM_TAU = 0.08;
/** Small positional error of a player unfamiliar with the shape/role, redrawn every 3 s (metres, team frame). */
function famJitter(m, p, d, amp) {
  if (!(d > 0)) return null;
  if (!p.famJ || p.famJ.until < m.clock) { const r = m.rng; p.famJ = { until: m.clock + 3 + r(), dx: clamp(r.gauss() * amp * d, -4, 4), dy: clamp(r.gauss() * amp * d, -4, 4) }; }
  return p.famJ;
}
/**
 * How far behind the offside line an attacker waits. Sharp movers sit on the shoulder (≈0.3 m) and rarely stray;
 * poor ones either hang too deep or drift past the last defender (a fresh drift is drawn every few seconds).
 */
function onsideMargin(m, p) {
  const t = offTiming(p);
  if (!p.offD || p.offD.until < m.clock) {
    const u = m.rng();
    p.offD = { until: m.clock + 3 + 4 * u, v: u < 0.45 * (1.1 - t) * (1.1 - t) ? -(0.4 + 1.6 * (1 - t)) : 0.25 + 0.9 * t };
  }
  return p.offD.v;
}
/**
 * Set an off-ball target (team frame in, world out) through the team brain's commitment filter: a small move is not re-issued,
 * a bigger one glides there at a bounded speed (calm jobs slower than urgent ones); `snap` jobs (a run in behind, the man going to
 * a loose ball, a keeper's sweep, a cross runner) take the fresh spot at once.
 */
function setT(m, p, ax, ay, urg, snap = false) {
  const [x, y] = m.tf(p.side, clamp(ax, 0.5, L - 0.5), clamp(ay, 0.8, W - 0.8));
  commit(m, p, x, y, urg, snap);
}

// ───────────────────────── in possession ─────────────────────────
function attackShape(m, T, c) {
  const P = T.P; const r = m.rng; const owner = m.ball.owner;
  const bax = c.bax, bay = c.bay;
  const shout = T.shout === 'attack' ? 4 : T.shout === 'tighten' ? -4 : 0;
  const push = P.push + shout + 6 * (T.urgency || 0); // score state after 75': chasers commit bodies, leaders sit
  // the back line follows the ball up at ~0.72 of its travel (a 1:1 follow made all ten outfielders chase every pass up and down
  // the pitch; real teams stretch to 40-50 m when the ball is high)
  const sbx = c.sbx, sby = c.sby;
  // (visual pass: 0.72·x − 17 left the centre-backs 40+ m behind a ball in the final third — a split team on screen;
  // real back lines hold ~28–35 m behind the ball once it is in the opponents' half)
  // a settled attack in the final third (ball there for a few seconds): the midfield arrives at the box edge, the ball-side
  // full-back joins in and the back line squeezes up behind them
  if (m.poss === T.side && bax > 66) { if (T.finIn == null) T.finIn = m.clock; } else if (m.poss !== T.side || bax < 58) T.finIn = null;
  const sust = T.finIn != null ? clamp((m.clock - T.finIn - 2.5) / 4, 0, 1) * (m.kSust ?? 1) : 0;
  // base home spots: the formation map at the smoothed ball (static shape of this tactic, see teambrain.js); the score state,
  // shouts and a settled attack move the band as a whole: the back of the shape by 0.6 of the extra push (+6 m when settled),
  // the front by 0.4 of it; the front never goes past the offside line
  const F = formationMap(m, T), Q = queryMap(F, sbx, sby), S = teamState(m, T, c);
  const xPush = push - P.push;
  const back = clamp(Q.ipBack + 0.6 * xPush + 6 * sust, 12, 58);
  const front = clamp(Math.max(Q.ipFront + 0.4 * xPush, back + 28), 30, c.offL - 0.8);
  const squash = Q.ipFront > Q.ipBack + 1 ? (front - back) / (Q.ipFront - Q.ipBack) : 1;
  const halfW = clamp(30 * P.width * (P.focus === 'centre' ? 0.88 : 1), 20, 33.5);
  const wideFinal = bax > 70 && Math.abs(bay - CY) > 14;
  const boxSlots = wideFinal ? boxTargets(bay, P) : null; let bi = 0;
  const mAtk = P.m * (m.kMentAtk ?? 0); // mentality's attacking output (bodies in the box, runs)
  const mSet = P.m * (m.kMentSet ?? 0); // mentality in a settled attack (box-edge bodies)
  const boxCap = boxSlots ? clamp(Math.round(boxSlots.length + 2 * Math.min(0, mAtk)), 2, boxSlots.length) : 0;
  const carrierFree = c.carrierPress > 3.5;
  const counter = T.counterUntil > m.clock;
  let nSupport = 0;
  // forward cap (§4 #1): with 6 players already beyond the ball, extra run starts are halved
  let nAhead = 0; for (const q of T.xi) if (!q.off && !q.isGK && m.ax(q) > bax + 5) nAhead++;
  const capMul = nAhead >= 6 ? 0.5 : 1;
  const lm = laneTeamMods(m, T, c); const s3w = hasS(T, 'S3');
  const placed = [];
  // a cross in the air: the box runners attack the landing area (near post, far post, spot, edge). The offside line no longer
  // applies once the ball is played, so nobody hangs back on it while the ball is in the air
  const flC = m.ball.flight && m.ball.flight.by && m.ball.flight.by.side === T.side && m.ball.flight.kind === 'cross' ? m.ball.flight : null;
  const crossJob = new Map();
  if (flC) {
    const [lx, ly] = m.tf(T.side, flC.to.x, flC.to.y); const near = ly < CY ? -1 : 1;
    const slots = [[lx, ly], [L - 5.5, CY + near * 3], [L - 7, CY - near * 5], [L - 11, CY], [L - 16, CY - near * 3]];
    const cand = T.xi.filter((q) => !q.off && !q.isGK && q !== flC.target && q !== flC.by && m.ax(q) > L - 32 && ((q.sdI || q.sd).d > 0.45 || q.rp.runType === 'box' || q.rp.runType === 'late'));
    cand.sort((a, b) => hyp(m.ax(a) - lx, m.ay(a) - ly) - hyp(m.ax(b) - lx, m.ay(b) - ly));
    const free = slots.slice(flC.target ? 1 : 0);
    for (const q of cand) { if (!free.length) break; let bk = 0, bd = 1e9; for (let k = 0; k < free.length; k++) { const d = hyp(m.ax(q) - free[k][0], m.ay(q) - free[k][1]); if (d < bd) { bd = d; bk = k; } } crossJob.set(q, free[bk]); free.splice(bk, 1); }
  }
  // ball deep in a wide channel (cut-back moment): one central midfielder / No. 10 arrives late at the penalty spot,
  // away from the defenders running at their own goal (the classic cut-back chance), instead of joining the crowd at the line
  let spotRun = null;
  if (owner && owner.side === T.side && bax > L - 22 && Math.abs(bay - CY) > 8 && !counter) {
    let bd = 1e9;
    for (const q of T.xi) {
      if (q.off || q.isGK || q === owner) continue; const g = (q.sdI || q.sd).g;
      if (!(g === 'CM' || g === 'AM' || (g === 'DM' && mAtk > 0.4)) || q.duty === 'de' || clamp(q.rp.rest + P.restBias, 0, 1) > 0.5) continue;
      const dd = hyp(m.ax(q) - (L - 12), m.ay(q) - CY); if (dd < bd && dd < 30) { bd = dd; spotRun = q; }
    }
  }
  // support: the nearest outfielders (centre-backs only in build-up) offer the carrier angles — four in midfield, three in the
  // final third (the rest attack the box). While our pass is in the air they already move to angles around its target spot
  // (stand-in carrier `_sup`), so the receiver has options on his first touch instead of after it
  const supSet = new Set();
  const flS = m.ball.flight && m.ball.flight.kind === 'pass' && m.ball.flight.by && m.ball.flight.by.side === T.side && m.ball.flight.target ? m.ball.flight : null;
  if (flS && !flS._sup) { const [fx, fy] = m.tf(T.side, flS.to.x, flS.to.y); flS._sup = { x: flS.to.x, y: flS.to.y, fx, fy, q: flS.target, id: -1 }; }
  const sOwn = owner && owner.side === T.side ? owner : flS ? flS._sup : null;
  if (sOwn) {
    // the supporters already offering this carrier an angle keep the job while he has the ball (no swapping every update)
    const prevSup = T.supOwner === sOwn || (T.supOwner && T.supOwner.q === sOwn) ? T.supIds : null;
    const near = []; for (const q of T.xi) { if (q.off || q.isGK || q === sOwn || q === sOwn.q || (q.sd.g === 'CB' && bax > 45)) continue; const kept = prevSup && prevSup.has(q.id) && !(q.run && q.run.go); const d = hyp(q.x - sOwn.x, q.y - sOwn.y); if (d < (kept ? 32 : 26)) near.push([q, kept ? -1 : d]); }
    near.sort((a, b) => a[1] - b[1]); const nSup = bax > 70 ? m.kSupNF ?? 3 : m.kSupN ?? 4;
    for (let k = 0; k < Math.min(nSup, near.length); k++) supSet.add(near[k][0]);
    T.supOwner = sOwn; T.supIds = new Set([...supSet].map((q) => q.id));
  } else T.supOwner = null;
  // (v5) the wide carrier in the final third is not left alone: a midfielder arrives at the edge of the box for the cut-back
  // and the nearest men still offer him a short angle (the box runners alone left a winger at the byline with nobody to
  // lay it off to: watch review #2 / #8)
  let wfEdge = null;
  if (T.brainV && boxSlots && sOwn && PB.WFSUP) {
    const near = bay < CY ? -1 : 1; const ex = L - 16, ey = CY + near * 3; let bd = 1e9;
    for (const q of T.xi) { if (q.off || q.isGK || q === sOwn || q === spotRun || q.rp.box || (q.run && q.run.go)) continue; const g = q.sd.g; if (!(g === 'CM' || g === 'AM' || g === 'DM')) continue; const dd = hyp(q.fx - ex, q.fy - ey) + (q.duty === 'de' ? 10 : 0) + (g === 'AM' ? 25 : 0); if (dd < bd) { bd = dd; wfEdge = q; } }
  }
  for (const p of T.xi) {
    if (p.off || p === owner) continue;
    if (m.ball.flight && (m.ball.flight.target === p)) continue;
    const sd = p.sdI || p.sd, rp = p.rp;
    if (crossJob.has(p)) { const [cx, cy] = crossJob.get(p); placed.push([p, cx, cy, 1]); p.crossRun = true; continue; }
    p.crossRun = false;
    if (p.isGK) { // GK: stays home, steps up behind a high line (the build-up keeper steps much higher)
      // (v5) even a sweeper-keeper stays within reach of his goal: 30 m off his line left the net open to a lob (watch review #9)
      const ax = T.brainV ? (rp.gkHigh ? clamp(back - 18, 6, 20) : rp.keeper ? clamp(back - 24, 4, 16) : clamp(back - 30, 3, 11))
        : rp.gkHigh ? clamp(back - 14, 6, 30) : rp.keeper ? clamp(back - 22, 4, 22) : clamp(back - 28, 3, 12);
      setT(m, p, ax, CY + (bay - CY) * 0.15, 0.4); continue;
    }
    // home spot from the formation map (slot depth and lateral, role movement, tuck roles, rest defence), the band stretched to
    // this moment's back/front; right after winning the ball the spot slides over from the out-of-possession map
    const ix = F.ids.indexOf(p.id);
    let [ax, ay] = Q.ip(ix); ax = back + (ax - Q.ipBack) * squash;
    if (S.blend < 1) { const [ox, oy] = Q.oop(ix); const k = S.blend * S.blend * (3 - 2 * S.blend); ax = ox + (ax - ox) * k; ay = oy + (ay - oy) * k; }
    const tucked = rp.channels || (rp.tuck && (rp.tuck.legacy || rp.tuck.when === 'all' || (rp.tuck.when === 'build' ? sbx < 62 : sbx >= 50)));
    // roaming: free roles (and expressive teams) drift toward pockets of space, re-chosen every few seconds
    if (tucked) { /* channel runners and tuck roles keep their lane */ }
    else if (rp.roam > 0 && bax > 30) {
      if (!p.roamD || p.roamD.until < m.clock) {
        let bestV = -1e9, bdx = 0, bdy = 0;
        for (let k = 0; k < 4; k++) {
          const dx = (r() - 0.3) * 14 * rp.roam, dy = (r() - 0.5) * 22 * rp.roam;
          let near = 12; for (const d of m.teams[1 - p.side].xi) { if (d.off) continue; const dd = hyp(L - d.fx - (ax + dx), W - d.fy - (ay + dy)); if (dd < near) near = dd; }
          const v = near - 0.05 * hyp(dx, dy); if (v > bestV) { bestV = v; bdx = dx; bdy = dy; }
        }
        p.roamD = { until: m.clock + 3 + 3 * r(), dx: bdx, dy: bdy };
      }
      ax += p.roamD.dx; ay += p.roamD.dy;
    }
    // finding space (every attacking player, not only free roles): once the ball is past halfway the forward line looks for
    // the pocket nearest its spot that is furthest from any defender (and a little nearer goal), re-read every 2–3 s, so
    // the carrier has someone open between the lines instead of men standing on their markers
    else if (sd.d > 0.55 && bax > 45 && !(p.run && p.run.go) && !supSet.has(p)) {
      if (!p.pocket || p.pocket.until < m.clock) {
        let bestV = -1e9, bdx = 0, bdy = 0;
        for (const [dx, dy] of [[0, 0], [5, 0], [-4, 0], [0, 6], [0, -6], [4, 5], [4, -5], [-3, 7], [-3, -7]]) {
          const cx = ax + dx, cy = ay + dy; if (cy < 2 || cy > W - 2) continue;
          let near = 14; for (const d of m.teams[1 - p.side].xi) { if (d.off) continue; const dd = hyp(L - d.fx - cx, W - d.fy - cy); if (dd < near) near = dd; }
          let mate = 14; for (const q of T.xi) { if (q === p || q.off) continue; const dd = hyp(q.fx - cx, q.fy - cy); if (dd < mate) mate = dd; }
          const v = near + 0.12 * dx - 0.05 * hyp(dx, dy) - Math.max(0, 6 - mate) * 0.5 + r() * 0.6; if (v > bestV) { bestV = v; bdx = dx; bdy = dy; }
        }
        p.pocket = { until: m.clock + 2 + r() * 1.2 * (1.2 - offTiming(p)), dx: bdx, dy: bdy };
      }
      const k = 0.5 + 0.5 * offTiming(p); ax += p.pocket.dx * k; ay += p.pocket.dy * k;
    }
    if (sust > 0 && !rp.legacy && !(p.run && p.run.go)) {
      if ((sd.g === 'CM' || sd.g === 'AM' || sd.g === 'DM') && p.duty !== 'de') ax = Math.max(ax, ax + (L - 24 - ax) * sust * (sd.g === 'DM' ? 0.45 : 0.8));
      if ((sd.g === 'FB' || sd.g === 'WB') && Math.abs(bay - CY) > 10 && Math.sign(bay - CY) === Math.sign(sd.l)) ax = Math.max(ax, bax - 14 + 6 * sust);
    }
    // rest-defence: holders stay behind the ball (mentality reduces it)
    const rest = clamp(rp.rest + P.restBias + 0.25 * Math.max(0, -mAtk), 0, 1); // a very defensive side keeps more men behind the ball
    if (rest > 0.5) ax = Math.min(ax, Math.max(bax - 8 - 8 * rest, 12)); // rest defence stays goal-side, but never on its own goal line when the ball is deep
    // counter: everybody with forward roles sprints
    let urg = 0.45 + (counter ? 0.4 : 0);
    // poacher: once the ball is in the final third he lives between the penalty spot and the six-yard box, central
    if (rp.box && bax > 62 && !(p.run && p.run.go)) { ax = Math.max(ax, L - 10 - 4 * clamp((88 - bax) / 26, 0, 1)); ay = CY + (ay - CY) * 0.35; urg = Math.max(urg, 0.7); }
    let gotBox = false;
    // box presence when crossing
    // mentality decides how many arrive: a very attacking side also sends a supporting central midfielder, a very defensive one
    // keeps two of the five box slots empty (the rest stays behind the ball)
    if (boxSlots && (sd.g === 'ST' || ((sd.g === 'W' || sd.g === 'WM' || sd.g === 'AM') && Math.abs(m.ay(p) - bay) > 15) || (p.duty === 'at' && sd.g === 'CM') || (mAtk > 0.4 && sd.g === 'CM' && p.duty !== 'de' && rest <= 0.5) || rp.runType === 'box' || rp.runType === 'late') && bi < boxCap) {
      const [bx, by] = rp.box ? boxSlots[0] : boxSlots[bi++]; if (rp.box && bi === 0) bi++; ax = bx; ay = by; urg = 0.85; gotBox = true;
    } else if (p === wfEdge) { ax = L - 16; ay = CY + (bay < CY ? -1 : 1) * 3; urg = 0.9; gotBox = true; }
    // S3 (false 9 + inside forwards): the wingers leave the touchline, so the full-backs push on and hold the width
    // whenever their wing has been empty for a moment (they still drop when the ball is lost)
    if (owner && s3w && (sd.g === 'FB' || sd.g === 'WB') && !rp.legacy && !rp.tuck && !(rp.inside > 0.3) && bax > 38 && bax < 90 && (T.lane?.emptyT?.[sideK(sd.l)] || 0) > 0.5) {
      ax = Math.max(ax, Math.min(bax + 3, 88)); ay = CY + Math.sign(sd.l) * (halfW - 2); urg = Math.max(urg, 0.85);
    }
    // overlap / underlap with the wide carrier
    if (owner && rp.overlap > 0 && Math.abs(bay - CY) > 15 && Math.sign(bay - CY) === Math.sign(sd.l) && bax > 40 && bax < 88 && m.ax(p) < bax + 2) {
      if (!p.ovl && r() < rp.overlap * 0.08 * (rp.legacy ? 1 : laneOvlMul(T, sd))) p.ovl = m.clock + 5;
      if (p.ovl > m.clock) { ax = bax + 9; ay = rp.inside || rp.under ? CY + Math.sign(sd.l) * 11 : bay + Math.sign(sd.l) * 5; urg = 0.95; } // underlap: inside the wide carrier
    }
    // runs in behind
    if (owner && rp.run > 0 && !boxSlots) {
      const run = p.run;
      const rt = rp.runType || 'behind';
      const startOk = rt === 'late' ? bax > 60 && m.ax(p) < bax + 2 : rt === 'box' ? bax > 55 && m.ax(p) > bax - 20 : bax > 35 && m.ax(p) > bax - 15;
      if (!run && carrierFree && startOk && r() < rp.run * 0.03 * (m.kRun ?? 1) * (m.brainV ? runFactor(m, p) : 1) * (P.runMul || 1) * (1 - 0.3 * Math.max(0, -P.m) * (m.kDefMent || 0) - 0.25 * Math.max(0, -mAtk) + 0.4 * Math.max(0, mAtk)) * (counter ? 2 : 1) * (T.shout === 'attack' ? 1.3 : 1) * (rp.legacy ? 1 : capMul * (lm.runMul || 1))) {
        const timing = 0.45 * p.e.otb + 0.35 * p.e.ant + 0.2 * p.e.dec;
        const side = Math.sign(sd.l || (m.ay(p) - CY) || 1);
        if (rt === 'late' || rt === 'box') p.run = { type: rt, t0: m.clock, go: true, goT: m.clock, early: false, ay: CY + side * (rt === 'late' ? 4 : 3) };
        else p.run = { type: rt, bend: r() < 0.1 + 0.85 * timing, t0: m.clock, hold: 0.25 + 0.9 * r() * (1.2 - timing), early: r() < 0.5 * Math.pow(Math.max(0, 1.05 - timing), 1.5), ay: rt === 'channel' ? CY + side * 11 : rp.channels ? CY + Math.sign(m.ay(p) - CY || 1) * 12 : clamp(m.ay(p) + (CY - m.ay(p)) * 0.4 + (r() - 0.5) * 8, 8, W - 8) };
      }
      if (p.run) {
        const age = m.clock - p.run.t0;
        if (age > 4.5 || bax < 30) p.run = null;
        else if (p.run.type === 'late' || p.run.type === 'box') { ax = p.run.type === 'late' ? L - 14 : Math.min(L - 8, c.offL + 6); ay = p.run.ay; urg = 0.92; }
        else if (age < p.run.hold && !p.run.early) { ax = c.offL - onsideMargin(m, p); ay = p.run.ay; urg = 0.7; p.run.go = false; }
        else if (p.run.bend && !p.run.early && owner && m.ball.owner === owner) {
          // a well-timed runner bends his run along the line until the pass is played, then goes (poor timers run straight through)
          ax = c.offL - 0.3; ay = p.run.ay; urg = 0.95; if (!p.run.go) { p.run.go = true; p.run.goT = m.clock; }
        } else { ax = Math.min(L - 6, c.offL + 14); ay = p.run.ay; urg = 1; if (!p.run.go) { p.run.go = true; p.run.goT = m.clock; } }
      }
    }
    // settled central attack (no cross on): a very attacking side floods the box edge, the far-side wide man attacks the far post
    // and a supporting central midfielder steps up to the D; a defensive side keeps them a line deeper
    if (owner && !boxSlots && !counter && bax > 66 && Math.abs(bay - CY) < 20 && mSet !== 0 && !(p.run && p.run.go) && p.ovl <= m.clock && rest <= 0.5) {
      if (mSet > 0) {
        if ((sd.g === 'W' || sd.g === 'WM') && Math.abs(m.ay(p) - bay) > 12) { ax = Math.max(ax, Math.min(L - 12, c.offL - 1)); ay = CY + (ay - CY) * (1 - 0.5 * mSet); urg = Math.max(urg, 0.8); }
        else if ((sd.g === 'AM' || (sd.g === 'CM' && p.duty !== 'de')) && m.ax(p) < bax + 6) { ax = Math.max(ax, Math.min(L - 17, bax + 4 + 6 * mSet)); urg = Math.max(urg, 0.75); }
      } else if (sd.g === 'CM' || sd.g === 'AM' || sd.g === 'WM') ax = Math.min(ax, bax - 4 + 6 * (1 + mSet));
    }
    if (p === spotRun) { const nr = bay < CY ? -1 : 1; ax = L - 12.5; ay = CY - nr * 1.5; urg = Math.max(urg, 0.9); }
    // ball in the final third: the attackers (not the rest defence) get there at a run, not a jog
    if (bax > 62 && sd.d > 0.45 && rest <= 0.5) urg = Math.max(urg, 0.68);
    // centre-forwards play on the shoulder of the last defender once the ball is in the final third (they do not wait 15 m short of it)
    if (sd.g === 'ST' && bax > 62 && !rp.drop && !(p.run && p.run.go) && !rp.box) { ax = Math.max(ax, c.offL - 1.5); urg = Math.max(urg, 0.8); }
    // progression: a centre-forward without a dropping role pins their centre-backs (stays within a few metres of the last line
    // instead of coming short into the midfield crowd), which keeps their back line deep and the space between the lines open
    else if (sd.g === 'ST' && bax > 35 && !rp.drop && !(p.run && p.run.go) && !rp.box && !(rp.roam > 0.6)) ax = Math.max(ax, c.offL - tb(m).PINS);
    // stay onside (non-runners)
    if (!(p.run && p.run.go)) ax = Math.min(ax, c.offL - onsideMargin(m, p));
    // support: nearest players offer an angle
    if (sOwn && !p.run && (!boxSlots || (T.brainV && PB.WFSUP && !gotBox)) && supSet.has(p) && p !== spotRun) {
      nSupport++; const owner = sOwn;
      // the angle is re-read every ~0.75 s for the same carrier (it is sticky anyway; halves the cost of the search)
      const ps0 = p.supSpot && p.supSpot.o === owner ? p.supSpot : null;
      const best = ps0 && m.clock - ps0.t < 0.75 ? [ps0.x, ps0.y] : supportSpot(m, p, owner, ax, ay, rp.legacy ? 1 : 1 + clamp(rp.roam || 0, 0, 1), ps0);
      // far from the angle: hurry (a supporter who jogs arrives after the carrier has had to decide)
      if (best) { ax = best[0]; ay = best[1]; urg = Math.max(urg, clamp(0.7 + (hyp(m.ax(p) - ax, m.ay(p) - ay) - 3) * 0.04, 0.7, m.kSupU ?? 0.95)); if (!ps0 || ps0.x !== best[0] || ps0.y !== best[1]) p.supSpot = { o: owner, x: best[0], y: best[1], t: m.clock }; }
    }
    if (!(p.run && p.run.go)) {
      const j = famJitter(m, p, p.famD?.ip, FAM_JIT); if (j && !p.ovl) { ax += j.dx; ay += j.dy; }
      ax = Math.min(ax, c.offL - onsideMargin(m, p)); if (m.ax(p) > c.offL - 0.3 && r() < 0.35 + 0.6 * offTiming(p)) urg = Math.max(urg, 0.8); // step back onside briskly (not a sprint)
    }
    // keeper holding the ball in his hands: build-up shape — centre-backs split towards the corners of the box, the full-backs
    // push high and wide (instead of the open-play shape compressed around the keeper)
    if (owner && owner.isGK && m.ball.held && bax < 20 && !m.restart) {
      const g = sd.g, sg = Math.sign(sd.l || (p.si % 2 ? 1 : -1));
      if (g === 'CB' && !rp.wideCB && Math.abs(sd.l) > 0.1) { ax = 10; ay = CY + sg * 16; urg = Math.max(urg, 0.7); }
      else if ((g === 'FB' || g === 'WB') && !rp.tuck) { ax = Math.max(ax, 26); ay = CY + sg * 27; urg = Math.max(urg, 0.7); }
    }
    // the block moves up with the ball: a player left far behind his spot (centre-backs after a quick break) steps up briskly
    { const gap = ax - m.ax(p); if (gap > 8 && !(p.run && p.run.go)) urg = Math.max(urg, clamp(0.45 + gap / 40, 0.45, 0.8)); }
    placed.push([p, ax, ay, urg]);
  }
  spread(placed, m.kSep ?? 0, owner && owner.side === T.side ? owner : null, m.kSepO ?? 4);
  for (const [p, ax, ay, urg] of placed) setT(m, p, clamp(ax, 3, L - 3), clamp(ay, 1.5, W - 1.5), urg, p.crossRun || !!(p.run && p.run.go));
}

/**
 * Minimum separation (§ no clumping): two settled team-mates (no run, no cross job) whose targets are closer than `sep` metres
 * are pushed apart along the line between them, the lower-priority one taking most of the move.
 */
function spread(placed, sep, own = null, sepO = 4) {
  if (!(sep > 0)) return;
  const free = (p) => !p.isGK && !(p.run && p.run.go) && !p.crossRun && !(p.ovl > 0);
  for (let it = 0; it < 2; it++) {
  // the carrier is a fixed point too: a team-mate parked a metre off him only brings his marker onto the ball (a supporter
  // whose angle went stale as the carrier dribbled at him was left standing beside him)
  if (own && sepO > 0) for (const A of placed) {
    if (!free(A[0])) continue; let dx = A[1] - own.fx, dy = A[2] - own.fy; let d = hyp(dx, dy); if (d >= sepO) continue;
    if (d < 0.1) { dx = -1; dy = 0; d = 1; }
    A[1] = own.fx + dx / d * sepO; A[2] = own.fy + dy / d * sepO;
  }
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const A = placed[i], B = placed[j]; if (!free(A[0]) || !free(B[0])) continue;
    let dx = B[1] - A[1], dy = B[2] - A[2]; let d = hyp(dx, dy); if (d >= sep) continue;
    if (d < 0.1) { dx = 0; dy = A[0].si < B[0].si ? 1 : -1; d = 1; }
    const push = sep - d, wA = A[0].si < B[0].si ? 0.35 : 0.65;
    A[1] -= dx / d * push * wA; A[2] -= dy / d * push * wA; B[1] += dx / d * push * (1 - wA); B[2] += dy / d * push * (1 - wA);
  }
  }
}

/** Box positions for a crossing situation (team frame). */
function boxTargets(bay, P) {
  const near = bay < CY ? -1 : 1;
  const list = [[L - 6, CY + near * 2.5], [L - 7, CY - near * 4.5], [L - 11, CY], [L - 9, CY - near * 9], [L - 17, CY + near * 2]];
  void P; return list;
}

/**
 * Search for a support spot near the shape position: an open passing lane from the carrier, space from the nearest defender,
 * threat (possession value gained over the carrier's spot; plain forwardness in midfield, where the value map is flat),
 * a useful distance (~11 m), room from team-mates (no two in one spot), and a spot he can reach soon.
 */
function supportSpot(m, p, owner, ax, ay, sc = 1, prev = null) {
  const O = m.teams[1 - p.side].xi;
  const oa = owner.fx, oy = owner.fy;
  let best = null, bv = -1e9;
  const cands = [[ax, ay], [ax + 5 * sc, ay], [ax - 5 * sc, ay], [ax, ay + 6 * sc], [ax, ay - 6 * sc], [ax + 4 * sc, ay + 4 * sc], [ax + 4 * sc, ay - 4 * sc]];
  // angles off the carrier: diagonal forward either side, square, straight ahead, and back diagonals (the safe ball when the
  // forward angles are shut)
  for (const [fx, fy] of [[9, 9], [9, -9], [2, 12], [2, -12], [13, 3], [13, -3], [-6, 10], [-6, -10], [-9, 5], [-9, -5]]) { const cx = oa + fx, cy = oy + fy; if (cy > 1.5 && cy < W - 1.5 && hyp(cx - ax, cy - ay) < 30) cands.push([cx, cy]); }
  // final third: the pockets that make chances (box edge, half-spaces, the penalty spot)
  if (oa > 66) for (const [cx, cy] of [[L - 17, CY], [L - 15, CY - 10], [L - 15, CY + 10], [L - 11, CY - 5], [L - 11, CY + 5]]) if (hyp(cx - ax, cy - ay) < 22 && hyp(cx - oa, cy - oy) > 6) cands.push([cx, cy]);
  { const dx = ax - oa, dy = ay - oy, dn = hyp(dx, dy) || 1; if (dn > 13) for (const rot of [0, 0.45, -0.45]) { const c = Math.cos(rot), s = Math.sin(rot); const ux = (dx * c - dy * s) / dn, uy = (dx * s + dy * c) / dn; const cy = oy + uy * 11; if (cy > 1.5 && cy < W - 1.5) cands.push([oa + ux * 11, cy]); } } // come towards the ball along his own lane
  const offL = m.offLine(p.side);
  const pv0 = pv(oa, oy);
  for (const [cx0, cy] of cands) {
    const cx = Math.min(cx0, offL - 0.6);
    let lane = 9, near = 15;
    for (const d of O) {
      if (d.off) continue;
      const dx = L - d.fx, dy = W - d.fy;
      const [s, t] = segDist(dx, dy, oa, oy, cx, cy); if (t > 0 && t < 1 && s < lane) lane = s;
      const dd = hyp(dx - cx, dy - cy); if (dd < near) near = dd;
    }
    const dist = hyp(cx - oa, cy - oy);
    let mate = 99; for (const q of m.teams[p.side].xi) { if (q.off || q === p || q === owner || q === owner.q) continue; const tx = q.supSpot && q.supSpot.o === owner ? q.supSpot.x : q.fx, ty = q.supSpot && q.supSpot.o === owner ? q.supSpot.y : q.fy; const dd = hyp(tx - cx, ty - cy); if (dd < mate) mate = dd; }
    const threat = (m.kSupT ?? 120) * (pv(cx, cy) - pv0);
    const v = Math.min(lane, 5) * (m.kSupL ?? 1.3) + Math.min(near, 8) * 0.5 + (cx - oa) * 0.12 + clamp(threat, -3, 5) - Math.abs(dist - 11) * 0.3 - hyp(cx - ax, cy - ay) * 0.05
      - Math.max(0, 8 - mate) * 0.8 // spread: no two in one spot
      - (prev ? Math.min(hyp(cx - prev.x, cy - prev.y), 12) * 0.15 : 0) // commit to the angle already chosen (no flip-flopping between equal spots)
      - (m.kSupR ?? 0.15) * Math.max(0, hyp(cx - p.fx, cy - p.fy) - 3); // a spot he can reach soon beats a far one
    if (v > bv) { bv = v; best = [cx, cy]; }
  }
  return best;
}

// ───────────────────────── out of possession ─────────────────────────
/** Presser selection weight: press-heavy roles step out first (legacy slots: distance only). */
const pw = (p) => (p.rpO && !p.rpO.legacy ? 1 / (1 + 0.5 * (p.rp.press - 1)) : 1) / (p.T.brainV ? pressWill(p) : 1); // pressWill: player brain (work rate, stamina, condition)
/** Opponent build-up quality 0..1 (outfield passing, first touch, composure, technique; keeper's kicking), cached per match. */
export function buildQ(O) {
  if (O._buildQ != null) return O._buildQ;
  const out = O.xi.filter((q) => !q.isGK); const k = (q) => (q.src.n.pas + q.src.n.fir + q.src.n.cmp + q.src.n.tec) / 4;
  const gk = O.xi.find((q) => q.isGK);
  O._buildQ = 0.8 * out.reduce((a, q) => a + k(q), 0) / Math.max(1, out.length) + 0.2 * (gk ? (gk.src.n.kic + gk.src.n.cmp) / 2 : 0.5);
  return O._buildQ;
}
/**
 * Role-trigger press success (§4 #6, press costs): a tiring presser (condition < 75) steps in less often, and a technical
 * opponent with a good kicking keeper plays through the trigger more often (counter-play); a poor build-up side is pressed more.
 */
/** Analyst's preparation: the press is triggered a little more readily on the opponent's scouted playmaker. */
function prepPress(T, carrier) { return T.prep && carrier && carrier.id === T.prep.hub ? 1 + STAFF_FX.PRESS * T.prep.a : 1; }
function pressTrigMul(m, p, O) {
  const tired = clamp((75 - p.cond) / 40, 0, 0.5);
  const q = buildQ(O); // engine-scale squads: about 0.45 (poor) … 0.75 (elite)
  return clamp((1 - tired) * (1 + 2.2 * (0.58 - q)), 0.25, 1.2);
}

function defendShape(m, T, c) {
  const P = T.P; const side = T.side;
  const bd = c.bax, by = c.bay; // ball in our frame (0 = our goal)
  const O = m.teams[1 - side];
  const carrier = m.ball.owner && m.ball.owner.side !== side ? m.ball.owner : null;
  const cpress = T.cpressUntil > m.clock;
  const free = carrier && c.carrierPress > 4;
  // squeeze: an opponent recycling the ball in its own half for a long time draws our whole block up (lines and pressers)
  const oStall = m.poss !== side && !m.restart ? m.clock - Math.max(m.lastPossChange, O.progT || 0) : 0;
  const stallT = P.stallT ?? 8;
  const squeeze = oStall > stallT && bd > 45 ? clamp((oStall - stallT) * 1.2, 0, 18) : 0;
  // carrier facing his own goal (back pass, poor touch): a pressing trigger, and a cue for the line to step up
  const backward = carrier && Math.cos(carrier.face) * m.dirOf(carrier.side) < -0.3;
  // the block's home spots come from the formation map at the smoothed ball (line height, compactness, width, shift, the role's
  // band; see teambrain.js). What the moment adds is one line offset, rate-limited so the block steps as one: a shout or the
  // score, the squeeze on a stalling opponent, dropping off an unpressured passer, stepping up to a carrier facing his own goal,
  // the offside trap and the attackers' lane problems
  const sbd = c.sbx, sby = c.sby;
  const F = formationMap(m, T), Q = queryMap(F, sbd, sby), S = teamState(m, T, c);
  let want = (T.shout === 'tighten' ? -4 : 0) + 4 * (T.urgency || 0) + squeeze * 0.6;
  if (free && !P.trap && bd < 80) want += P.dropFree ?? -4; // drop off an unpressured passer (step-up setting)
  if (backward && bd > 35) want += P.stepBack ?? 1.5;
  // offside trap: the back line steps up together as the passer looks up; how well depends on the defenders' positioning/teamwork
  if (P.trap && carrier && bd > 28) {
    let cs = 0, cn = 0; for (const q of T.xi) if (!q.off && (q.sd.g === 'CB' || q.sd.g === 'FB' || q.sd.g === 'WB')) { cs += 0.4 * q.e.pos + 0.3 * q.e.tea + 0.3 * q.e.dec; cn++; }
    want += (3 + 5 * (cn ? cs / cn : 0.5)) * (1 - FAM_TRAP * (T.famD?.line || 0)) * (T.xi.some((q) => !q.off && q.rpO && !q.rpO.legacy && q.rpO.cover > 0) ? 0.5 : 1); // a covering CB halves the trap
  }
  // the attackers' lane problems let us defend higher and narrower (K4 empty box, K5 no runs in behind; capped at +5 m)
  const OL = O.lane?.act; let laneFront = 0;
  if (OL) { want += Math.min(5, 3 * (OL.K4 || 0) + 4 * (OL.K5 || 0)); laneFront = 2 * (OL.K5 || 0); }
  let line = Math.max(Q.line + lineOffset(m, S, want), P.lineMin);
  // the real ball (the map reads the smoothed one) still caps the line: never upfield of it near our goal, the box edge against
  // a carrier inside 40 m, penalty-spot depth against a wide ball in our final third
  line = clamp(Math.min(line, Math.abs(by - CY) > 18 ? Math.max(bd - 6, 6) : bd - 6), 3, 52);
  if (bd < 40 && m.poss !== side) line = Math.min(line, Math.max(bd - 6 - (m.kLDrop ?? 0) * clamp((40 - bd) / 15, 0, 1), 12));
  const wideDanger = bd < 34 && Math.abs(by - CY) > 14 && m.poss !== side;
  if (wideDanger) line = Math.min(line, Math.max(6, 6 + 0.45 * bd));
  const dmk = Math.max(0, -P.m) * (m.kDefMent || 0);
  const dLine = line - Q.line; // the whole block moves with its line
  const front = clamp(Math.min(Q.oFront + dLine + Math.max(squeeze + laneFront - Math.max(0, dLine), 0), 80), line + 12, 80);
  const halfW = 34 * P.dwidth;
  const oStretch = Q.oFront > Q.line + 1 ? (front - line) / (Q.oFront - Q.line) : 1;
  // pressing decisions
  // pressing trigger: an opponent recycling the ball deep for a long time draws the block up
  const oi = carrier && P.opp ? (P.opp[carrier.sd?.slot] || P.opp[carrier.sd?.g]) : null; // opposition instructions on this carrier
  let engage = cpress || bd < P.engageX + (oStall > stallT ? clamp((oStall - stallT) * 2, 0, 30) : 0) + (backward ? 6 * (P.trigPress ?? 0) + 4 : 0) || bd < 28;
  // team pressing triggers (teambrain): a back pass, a heavy touch, a carrier trapped on the touchline or turned to his goal set
  // the press off for a committed second and a half, as far as the tactic's press intensity reacts to that cue
  if (pressState(m, T, S, tb(m).PTRIG && bd > 28 && bd < P.engageX + 14 ? pressTrigger(m, T, carrier, bd, backward) : '')) engage = true;
  if (oi && oi.press > 0) engage = true; else if (oi && oi.press < 0 && bd > 28) engage = false;
  const xi = T.xi.filter((p) => !p.off);
  const bx = m.ball.x, byA = m.ball.y;
  // the men already pressing keep the job unless someone else is clearly closer (no hand-over every update)
  const prevP = T.pressPrev || null, kP = tb(m).PRSK;
  const nearest = xi.filter((p) => !p.isGK); for (const p of nearest) p._bd = hyp(p.x - bx, p.y - byA) - (prevP && prevP.has(p) ? kP : 0); nearest.sort((a, b) => a._bd * pw(a) - b._bd * pw(b));
  for (const p of nearest) if (prevP && prevP.has(p)) p._bd += kP;
  let nPress = engage ? (cpress ? 4 : P.pressers + (T.shout === 'press' ? 1 : 0) + (squeeze > 8 ? 1 : 0) + (backward && (P.trigPress ?? 0) > 0 ? 1 : 0)) : 1;
  if (oi && oi.press < 0 && bd > 28) nPress = 0;
  const collapse = carrier && bd < m.kCollapse + 8 * dmk && Math.abs(by - CY) < 22; // near our box: two players close the ball down
  if (collapse) nPress = Math.max(nPress, dmk > 0.5 ? 3 : 2);
  const pressers = new Set();
  let primary = null;
  for (const p of nearest) { if (pressers.size >= nPress) break; if (p.sd.g === 'CB' && bd > 30 && pressers.size > 0) continue; if (!primary) primary = p; pressers.add(p); }
  let looseCover = null; for (const p of pressers) if (p !== primary) { looseCover = p; break; }
  T.pressPrev = pressers;
  // role pressing triggers (o_stp, o_wpr, o_bwm, o_cbs, o_fbp, ...): one extra presser per tick when his cue appears;
  // first-line roles may engage up to 8 m beyond the line of engagement. Familiarity: an unfamiliar player spots it later.
  const trig = new Set();
  if (carrier && !(oi && oi.press < 0)) {
    let best = null, bdT = 1e9;
    for (const p of nearest) {
      const ro = p.rpO; if (!ro || ro.legacy || !ro.trigger.length || pressers.has(p) || p._bd > 22) continue;
      if (!(engage || (ro.line1 && bd < P.engageX + 8) || (ro.trigger.includes('receive') && p._bd < 11))) continue;
      const ca = L - carrier.fx, cy = W - carrier.fy;
      const ok = ro.trigger.some((t) => t === 'back' ? backward : t === 'wide' ? Math.abs(cy - CY) > 22 && Math.sign(cy - CY) === Math.sign(p.sd.l) : t === 'gk' ? carrier.isGK
        : t === 'touch' ? m.clock - (carrier.gotAt ?? m.clock) > 1.0 : t === 'receive' ? m.clock - (carrier.gotAt ?? -9) < 0.8 && p._bd < 11 && ca > m.ax(p) - 1 : false);
      if (ok && p._bd < bdT) { bdT = p._bd; best = p; }
    }
    if (best && m.rng() < (1 - 0.4 * (best.famD?.oop || 0)) * pressTrigMul(m, best, O) * prepPress(T, carrier)) { pressers.add(best); trig.add(best); if (!primary) primary = best; }
  }
  // secondary pressers do not double-team: they cut the passing lane to the carrier's nearest options (cover shadow)
  const lanes = [];
  // K1 on the attackers' crowded wing: our second presser doubles the carrier instead of cutting a lane
  const dbl = carrier && OL && OL.K1 && (OL.K1[0] > 0 || OL.K1[1] > 0) && laneOf(carrier.fy - CY) % 4 === 0;
  if (carrier && pressers.size > 1 && (!collapse || (T.brainV && PB.CUTL > 0 && Math.abs(carrier.fy - CY) > PB.CUTL)) && !dbl) { // (v5: near our box too, out wide (CUTL m off the centre line) the second and third pressers cut the passing lanes instead of escorting the carrier; in front of goal they still close him and the shot)
    const ca = L - carrier.fx, cy = W - carrier.fy;
    const opts = [];
    for (const q of O.xi) { if (q.off || q === carrier || q.isGK) continue; const qa = L - q.fx, qy = W - q.fy; const dd = hyp(qa - ca, qy - cy); if (dd < 28) opts.push([dd - (ca - qa) * 0.15, qa, qy]); }
    opts.sort((a, b) => a[0] - b[0]);
    for (const o of opts) lanes.push([ca + (o[1] - ca) * 0.7, cy + (o[2] - cy) * 0.7]);
  }
  let laneI = 0;
  for (const p of T.xi) { p.press = false; p.contain = false; }
  // box danger: when the ball is in our final third, every attacker in/near the box gets a marker
  const boxMark = new Map();
  if (bd < 38 + 8 * dmk) {
    const threats = [];
    for (const q of O.xi) { if (q.off || q.isGK || q === carrier) continue; const qa = L - q.fx, qy = W - q.fy; if (qa < 22 + (m.kDmz ?? 10) * dmk && Math.abs(qy - CY) < 22) threats.push([q, qa, qy]); } // a deep block also picks up the men arriving at the box edge (DMZ)
    threats.sort((a, b) => a[1] - b[1]);
    const free = xi.filter((p) => !p.isGK && !pressers.has(p) && ['CB', 'FB', 'WB', 'DM', 'CM', 'WM'].includes(p.sd.g));
    // a marker keeps the man he already has (BOXK m head start): two defenders swapping men every update read as panic
    const prevB = T.boxPrev || new Map(), kB = tb(m).BOXK;
    for (const [q, qa, qy] of threats) {
      let best = null, bdd = 1e9;
      for (const p of free) { if (boxMark.has(p)) continue; const dd = hyp(p.fx - qa, p.fy - qy) + (p.sd.g === 'CB' ? -3 : 0) - (prevB.get(q) === p ? kB : 0); if (dd < bdd) { bdd = dd; best = p; } }
      if (best) boxMark.set(best, [qa, qy, q]);
    }
  }
  T.boxPrev = new Map([...boxMark].map(([p, v]) => [v[2], p]));
  // man-marking: each marker is given an opponent at the start of the opponents' possession (team 'man' or a player's markPos)
  if ((P.man || T.hasMarkPos) && T.markT !== m.lastPossChange) {
    T.markT = m.lastPossChange; const taken = new Set();
    for (const p of xi) { p.mark = null; const mp = p.rp.markPos; if (!mp) continue; const q = O.xi.find((o) => !o.off && (o.sd?.slot === mp || o.sd?.g === mp) && !taken.has(o)); if (q) { p.mark = q; taken.add(q); } }
    if (P.man) for (const p of xi) {
      if (p.mark || p.isGK || p.sd.g === 'ST' || p.sd.g === 'W' || p.sd.g === 'AM') continue; // forwards stay zonal for the counter
      const za = line + Math.max(0, p.sd.d) * (front - line), zy = CY + p.sd.l * halfW;
      let best = null, bdd = 26; for (const q of O.xi) { if (q.off || q.isGK || taken.has(q)) continue; const dd = hyp(L - q.fx - za, W - q.fy - zy); if (dd < bdd) { bdd = dd; best = q; } }
      if (best) { p.mark = best; taken.add(best); }
    }
  }
  // prevent short distribution: on their goal kick / keeper in hands, our front players stand on their defenders
  const shortBan = P.preventShort && (m.restart ? m.restart.type === 'gk' && m.restart.side !== side : m.ball.held && m.ball.owner && m.ball.owner.side !== side);
  const banned = new Map();
  if (shortBan) {
    const fw = xi.filter((p) => ['ST', 'W', 'AM', 'WM'].includes(p.sd.g)); const used = new Set();
    for (const p of fw) { let best = null, bdd = 1e9; for (const q of O.xi) { if (q.off || q.isGK || used.has(q) || !['CB', 'FB', 'WB', 'DM'].includes(q.sd.g)) continue; const dd = hyp(L - q.fx - p.fx, W - q.fy - p.fy); if (dd < bdd) { bdd = dd; best = q; } } if (best) { used.add(best); banned.set(p, best); } }
  }
  // opponents' runners, for tracking
  const runners = []; for (const q of O.xi) if (!q.off && q.run && q.run.go) runners.push(q);
  let stayUp = null;
  const stayers = xi.filter((q) => q.rpO && !q.rpO.legacy && q.rpO.stayUp >= 0.5).sort((a, b) => b.rpO.stayUp - a.rpO.stayUp || a.si - b.si).slice(0, 2);
  const fin = [];
  for (const p of xi) {
    if (m.ball.flight && m.ball.flight.res && m.ball.flight.res.inter === p) continue;
    if (p.isGK) { gkPos(m, p, c, line); continue; }
    const sd = p.sd, rp = p.rp;
    // out of possession the midfield band drops in front of the back line (two compact banks; no hole between the lines)
    const ro = p.rpO && !p.rpO.legacy ? p.rpO : null;
    let dD = ro && ro.band != null ? ro.band : sd.d >= 0.4 && sd.d < 0.65 ? 0.33 + (sd.d - 0.4) * 0.6 : sd.d;
    // wing-backs of a back three drop into a back five as the ball comes into our half (an aggressive o_fbp stays a little higher)
    if (sd.g === 'WB' && dD > 0.12 && !(ro && ro.band != null)) dD += (0.03 - dD) * clamp((70 - bd) / 25, 0, 1) * (ro && ro.step > 0 ? 0.7 : 1);
    // home spot from the formation map (band depth, the centre-back pair kept close, the far full-back and weak-side wide man
    // tucked in, the role's depth / narrowness / cover), stretched to this moment's line and front; right after losing the ball
    // the spot slides over from the in-possession map
    const ix = F.ids.indexOf(p.id);
    let [ax, ay] = Q.oop(ix); const zoneX = line + (ax - Q.line) * oStretch, zoneY = ay; ax = zoneX;
    if (S.blend < 1) { const [ix0, iy0] = Q.ip(ix); const k = S.blend * S.blend * (3 - 2 * S.blend); ax = ix0 + (ax - ix0) * k; ay = iy0 + (ay - iy0) * k; }
    let urg = 0.55;
    // K2: the attackers' empty wing lets our players on that side tuck in (attacker's left = our right)
    if (OL && OL.K2) { const kL = OL.K2[0], kR = OL.K2[1]; if (kL > 0 && ay > CY) ay = CY + (ay - CY) * (1 - 0.1 * kL); if (kR > 0 && ay < CY) ay = CY + (ay - CY) * (1 - 0.1 * kR); }
    // an unfamiliar back line does not step as one: each defender's line offset wanders a little (redrawn every 3 s)
    if (dD <= 0.15 && (T.famD?.line || p.famD?.oop)) { const j = famJitter(m, p, 0.5 * (T.famD?.line || 0) + 0.5 * (p.famD?.oop || 0), FAM_LINE); if (j) { ax += j.dx; ay += 0.4 * j.dy; } }
    else if (p.famD?.oop) { const j = famJitter(m, p, p.famD.oop, FAM_LINE * 0.8); if (j) { ax += j.dx; ay += j.dy; } }
    if (banned.has(p)) {
      const q = banned.get(p); const qa = L - q.fx, qy = W - q.fy;
      setT(m, p, clamp(qa + 1.5, 1, L - 1), clamp(qy, 1.2, W - 1.2), 0.95); continue;
    }
    if (pressers.has(p) && carrier && p !== primary && lanes.length > laneI && !trig.has(p)) {
      const [lx, ly] = lanes[laneI++];
      ax = lx; ay = ly; urg = engage ? 0.9 : 0.7; p.press = false;
    } else if (pressers.has(p) && carrier) {
      p.press = true;
      const ca = L - carrier.fx, cy = W - carrier.fy;
      // close down from the goal side
      const gx = 0, gy = CY; let dx = gx - ca, dy = gy - cy; let dn = hyp(dx, dy) || 1;
      // not pressing: the nearest man still jockeys the carrier once he is in our half (closes to ~2.5 m, stays goal-side and
      // steps in when the carrier gets close) instead of backing off all the way to the box
      const contain = !engage && p === primary && bd < 56;
      const dist = (bd < 30 ? 1.8 : engage ? P.pressDist * (rp.press >= 1.3 ? 0.8 : 1) * (squeeze > 8 ? 0.6 : 1) : contain ? 2.6 : 4.5) * (1 + FAM_PDIST * (p.famD?.press || 0));
      // show outside / inside: the presser stays goal-side (an earlier version rotated his approach and opened the
      // straight route to goal: +1.2 xGA); the steer is in the carrier's options (decide: carries the blocked way are riskier)
      // a carrier who stands on it (no progress, time on the ball) is not given the yard for ever: the jockeying man steps in
      // to challenge (a winger shielding on the touchline for 15 s with a man 3 m off him was a stand-off nobody broke)
      const tOn = carrier.gotAt != null ? m.clock - carrier.gotAt : 0;
      // (out of the contain zone the nearest man stands off 4.5 m; on the touchline he closes the carrier who stands on it to
      // the contain distance first, then steps in as above: half the pitch is shut behind the line, a stand-off there is free time)
      const stand = clamp((tOn - 1.5) / 3, 0, 1);
      const lineC = p === primary && !engage && !contain ? clamp((10 - Math.min(cy, W - cy)) / 4, 0, 1) * stand * (m.kCstL ?? 1) : 0;
      const dist1 = dist + (2.6 * (1 + FAM_PDIST * (p.famD?.press || 0)) - dist) * lineC;
      let dStep = bd < 30 || !(engage || contain || lineC > 0) ? dist : Math.max(1.4, dist1 * (1 - (m.kCst ?? 0.5) * stand * (engage || contain ? 1 : lineC)));
      // and a man shielding it for many seconds is challenged: from 6 s on the ball the jockeying man closes to tackling range
      if (dStep > 1.6 && bd >= 30 && (engage || contain || lineC > 0)) dStep -= (dStep - 1.6) * clamp((tOn - 6) / 3, 0, 1) * (m.kCsl ?? 1);
      ax = ca + dx / dn * dStep; ay = cy + dy / dn * dStep;
      urg = Math.max(engage ? 0.95 : 0.7, 0.7 + 0.25 * lineC) * (1 - FAM_PURG * (p.famD?.press || 0)); // (stepping in is brisk, not a jog behind him)
      p.press = engage; p.contain = contain;
      // near our box the second man does not double the carrier: he covers goal-side (closes the shot, picks up the dribble)
      if (collapse && p !== primary && !trig.has(p)) { const cd = (m.kCover ?? 4.5) * (pressers.size > 2 && p !== looseCover ? 1.6 : 1); ax = ca + dx / dn * cd; ay = cy + dy / dn * cd; urg = 0.85; p.press = false; p.contain = false; }
    } else if (pressers.has(p) && !carrier && m.phase === 'play' && (p === primary || p === looseCover)) { // ball loose / in flight
      // one man goes for it; the second backs him up goal-side (5 m behind the ball), everybody else keeps his job (no swarm)
      // (a ball in the air: his target follows it at the glide speed instead of racing along with it at pass speed)
      if (p === primary) { ax = bd; ay = by; urg = 1; p._snap = !m.ball.flight; }
      else { const gx = -bd, gy = CY - by, gn = hyp(gx, gy) || 1; ax = bd + gx / gn * 5; ay = by + gy / gn * 5; urg = 0.85; }
    } else if (boxMark.has(p)) {
      let [qa, qy, mq] = boxMark.get(p);
      // a marker reacts to his man's movement a beat late (anticipation): a run across or a check away buys the attacker a yard
      if ((m.kMLag ?? 0) > 0 && m.ball.owner && hyp(mq.vx, mq.vy) > 2) { const lag = m.kMLag * (1.3 - p.e.ant) * (1 - 0.6 * dmk); /* a deep, defensive block marks the box tighter */ [qa, qy] = m.tf(side, mq.x - mq.vx * lag, mq.y - mq.vy * lag); }
      // tight, goal-side and slightly ball-side
      const gx = -qa, gy = CY - qy; const gn = hyp(gx, gy) || 1;
      // late in the game tired / less focused markers leave more room (concentration and condition); a deep, defensive block
      // stands tighter on the men in its box (DMS): that is what it sits back for
      const slack = (m.kSlack ?? 1) * 1.1 * (1 - (m.kDms ?? 1) * dmk) + (m.period === 2 ? clamp((m.clock - 4200) / 1200, 0, 1) : m.period >= 3 ? 1 : 0) * (m.kLateSlack ?? 1) * (2.2 - 1.2 * p.e.con) * (1.3 - clamp(p.cond / 100, 0, 1));
      ax = qa + gx / gn * slack + (bd - qa) * 0.04; ay = qy + gy / gn * slack + (by - qy) * 0.05;
      // (v5) the line holds while the ball is out wide or at the box edge: a man drifting onto the six-yard line is left offside,
      // not followed there by three centre-backs (watch review #6); the line drops only once the ball is played in
      if (T.brainV && PB.HOLDL > 0 && bd > 18 && !(m.ball.flight && m.ball.flight.kind === 'cross')) ax = Math.max(ax, clamp(bd - PB.HOLDL, 6, 15));
      urg = 0.8; // box marking: stays with his man; a sprint only when the man is moving (urgency below follows the gap)
      if (hyp(mq.vx, mq.vy) > 4) urg = 1;
    } else {
      // marking: goal-side of nearest dangerous opponent in my zone
      let tgt = null, td = ro ? ro.leash + (P.man || rp.tight ? 2 : 0) : P.man || rp.tight ? 13 : 11;
      let shadow = null;
      if (ro && carrier && (ro.mark === 'pivot' || ro.mark === 'lane') && !(P.man && p.mark)) {
        // pivot: stand in the cover shadow of their most central midfielder; lane: cut the carrier's nearest pass near my zone
        const ca = L - carrier.fx, cy = W - carrier.fy; let bq = null, bv = 1e9;
        for (const q of O.xi) {
          if (q.off || q.isGK || q === carrier) continue; const qa = L - q.fx, qy = W - q.fy;
          if (ro.mark === 'pivot') { if (!['DM', 'CM'].includes(q.sd?.g) || qa > ca + 2) continue; const v = Math.abs(qy - CY) + 0.2 * hyp(qa - ax, qy - ay); if (v < bv) { bv = v; bq = [qa, qy]; } }
          else { const v = hyp(qa - ax, qy - ay); if (v < Math.min(bv, ro.leash + 4)) { bv = v; bq = [qa, qy]; } }
        }
        if (bq && hyp(ca + (bq[0] - ca) * 0.6 - ax, cy + (bq[1] - cy) * 0.6 - ay) < ro.leash + 6) shadow = [ca + (bq[0] - ca) * 0.6, cy + (bq[1] - cy) * 0.6];
      }
      if (shadow) { ax = ax * 0.25 + shadow[0] * 0.75; ay = ay * 0.25 + shadow[1] * 0.75; }
      else if ((P.man || rp.markPos) && p.mark && !p.mark.off) tgt = p.mark;
      else {
        // zonal marking keeps its man while he stays in the zone (3 m head start): no swapping between two equidistant attackers
        const pm = p.zMark && !p.zMark.off ? p.zMark : null;
        for (const q of O.xi) {
          if (q.off || q.isGK) continue;
          const qa = L - q.fx, qy = W - q.fy;
          const dd = hyp(qa - ax, qy - ay) - (q === pm ? 3 : 0); if (dd < td) { td = dd; tgt = q; }
        }
        p.zMark = tgt;
      }
      if (tgt) {
        const qa = L - tgt.fx, qy = W - tgt.fy;
        const danger = qa < 22 && Math.abs(qy - CY) < 20;
        const oiT = P.opp && (P.opp[tgt.sd?.slot] || P.opp[tgt.sd?.g]);
        let w = (rp.markPos && p.mark === tgt ? 0.85 : P.man && p.mark === tgt ? 0.72 : rp.tight || (oiT && oiT.tight) ? 0.75 : danger ? 0.7 : 0.45) * (0.55 + 0.45 * clamp((p.cond - 40) / 50, 0, 1)); // tired legs lose their man
        if (T.prep && tgt.id === T.prep.threat) w = Math.min(0.9, w + STAFF_FX.MARK * T.prep.a); // analyst: their main threat is picked up a little tighter
        // the marking spot: goal-side, a little towards the ball, tighter near the ball and our goal (teambrain.markSpot)
        const [mx, my] = tb(m).MSPOT ? markSpot(qa, qy, bd, by) : [qa - qa / (hyp(qa, CY - qy) || 1) * 1.6, qy + (CY - qy) / (hyp(qa, CY - qy) || 1) * 1.6];
        ax = ax * (1 - w) + mx * w; ay = ay * (1 - w) + my * w;
      }
      // track runners in behind
      for (const q of runners) {
        const qa = L - q.fx, qy = W - q.fy;
        const backLine = sd.g === 'CB' || sd.g === 'FB' || sd.g === 'WB';
        if ((rp.track > 0.4 || backLine) && hyp(qa - ax, qy - ay) < (ro && ro.mark === 'runner' ? ro.leash : backLine ? 15 : 12) && (backLine || sd.g === 'DM' || (ro && ro.mark === 'runner'))) {
          // go with the runner and stay goal-side of him (a good reader of the game gets there first; a poor one trails)
          const lag = (1 - p.e.ant) * 2.5 + (1 - p.e.pos) * 1.2; ax = qa - 2.2 + lag; ay = qy + (CY - qy) * 0.12; urg = 1; break;
        }
      }
      // forwards with little defensive work stay up for the counter
      // (only one stays up; a strike partner drops into the space in front of the midfield)
      if (!ro && sd.g === 'ST' && !engage) {
        if (rp.track < 0.3 && !stayUp) { stayUp = p; ax = Math.max(ax, Math.min(front, 60)); }
        else if (stayUp && stayUp !== p) { ax = Math.min(ax, line + 0.72 * (front - line)); ay = CY + (ay - CY) * 0.5; }
      } else if (ro && !engage && ro.stayUp >= 0.5 && stayers.includes(p)) ax = Math.max(ax, Math.min(front, 60)); // stay-up roles (cap 2)
      // stepping defenders (o_cbs, o_fbp, o_bwm): jump onto a receiver just in front of them (one step per 3 s per team)
      if (ro && ro.step > 0 && carrier && (T.stepT ?? -9) < m.clock - 3 && m.clock - (carrier.gotAt ?? -9) < 1) {
        const ca = L - carrier.fx, cy = W - carrier.fy;
        if (ca > ax - 1 && ca - ax < 12 && Math.abs(cy - ay) < 8 && m.rng() < ro.step * 0.75) { T.stepT = m.clock; ax = ca - 1.2; ay = cy + (CY - cy) * 0.05; urg = 1; p.press = true; }
      }
      urg = Math.max(urg, clamp(hyp(m.ax(p) - ax, m.ay(p) - ay) / 20, 0.4, 0.9)); // 20 m adrift: a hard run; a few metres: a jog (visual pass: /16 → 1 had the whole block sprinting to every re-shuffle)
    }
    // goal-side recovery: if I'm upfield of the ball, sprint back
    const meOwn = m.ax(p);
    // goal-side recovery: sprint when caught upfield in a transition or far from the spot, otherwise a brisk run
    // (visual pass: only the back line and the men near the ball sprint; the rest run back hard but not flat out — before,
    // all ten outfielders sprinted for six seconds after every lost ball: ~500 m of sprinting per player per match)
    const keyMan = dD <= 0.15 || meOwn - bd < 18;
    if (meOwn > bd + 3 && ax < meOwn) urg = Math.max(urg, (m.clock - m.lastPossChange < 6 || meOwn - ax > 10 ? (keyMan ? 0.9 : 0.8) : 0.7) * (ro ? ro.recover : 1));
    // a back-line player caught upfield of his spot sprints back into the line (no jogging back after a lost ball)
    if (dD <= 0.15 && meOwn > ax + 7 && !pressers.has(p)) urg = Math.max(urg, clamp(0.75 + (meOwn - ax) / 40, 0.75, 1) * (ro ? Math.max(0.85, ro.recover) : 1));
    if (ro && m.clock - m.lastPossChange < 4 && m.poss !== side && meOwn > bd - 5) urg = Math.max(urg, 0.85 * ro.recover); // just lost it: get back into shape
    // ball in our half and moving at us: the block is switched on (no jogging while the opponent runs at the back line)
    if (bd < 48 && m.poss !== side && dD < 0.55) urg = Math.max(urg, 0.55 + 0.25 * clamp((48 - bd) / 25, 0, 1));
    // late in the game tired, low-work-rate outfielders jog back instead of sprinting (space opens after 75')
    if (sd.g !== 'CB' && sd.g !== 'FB' && m.clock > 4200) {
      const tired = (m.period === 2 ? clamp((m.clock - 4200) / 1200, 0, 1) : 1) * clamp((78 - p.cond) / 38, 0, 1) * (1.25 - 0.5 * p.e.wor) * m.kLateRec;
      if (tired > 0) urg *= 1 - clamp(tired, 0, 0.6);
    }
    // a very attacking side has men committed upfield when it loses the ball: the midfielders and forwards caught beyond it
    // get back a beat later (the cost of bodies forward), so the counter meets fewer men around the box
    if (P.m > 0 && dD > 0.15 && m.poss !== side && m.clock - m.lastPossChange < 6 && meOwn > bd + 3) urg *= 1 - 0.3 * P.m * (m.kMentAtk ?? 0);
    // back-line defenders do not follow their man out of the line while the ball is wide near our box (they mark goal-side
    // from the line; a winger's cross is defended from the box, not from 22 m)
    if (wideDanger && dD <= 0.15 && !pressers.has(p)) ax = Math.min(ax, line + 2.5);
    // back-line defenders on their zone step with the line as one (urgent hysteresis and glide, at their own pace): a calm
    // target held a metre short of the line left the last line ragged and the offside line a step deep
    if (tb(m).LHOLD && dD <= 0.15 && !pressers.has(p) && !boxMark.has(p)) p._line = true;
    fin.push([p, ax, ay, urg, zoneX, zoneY]);
  }
  // no swarming: around the ball one man presses, one covers (plus a lane cutter at most); everybody else whose job drew him
  // within 8 m of the ball (zonal marking, a second lane, the step-out) holds his zone. Box markers on a man inside the box stay.
  if (carrier && m.phase === 'play' && bd < 55) { // (in their half a pressing side may swarm: counter-press, high regains)
    const cap = m.kSwarm ?? (bd < 30 ? (dmk > 0.5 ? 4 : 3) : P.pressers >= 3 || cpress ? 4 : 3);
    const near = fin.filter((f) => hyp(f[1] - bd, f[2] - by) < 8 && !(boxMark.has(f[0]) && boxMark.get(f[0])[0] < 16.5 && Math.abs(boxMark.get(f[0])[1] - CY) < 20.16));
    if (near.length > cap) {
      const rank = (f) => (f[0] === primary ? -100 : pressers.has(f[0]) ? -50 : 0) + hyp(f[1] - bd, f[2] - by);
      near.sort((a, b) => rank(a) - rank(b));
      for (const f of near.slice(cap)) {
        let zx = f[4], zy = f[5]; const dz = hyp(zx - bd, zy - by);
        if (dz < 9) { const ux = dz > 0.1 ? (zx - bd) / dz : -1, uy = dz > 0.1 ? (zy - by) / dz : 0; zx = bd + ux * 9; zy = by + uy * 9; }
        f[1] = Math.min(zx, Math.max(f[1], zx - 4)); f[2] = zy; f[0].press = false;
      }
    }
  }
  // back line discipline: a full-back never leaves his channel by more than 15 m (no full-back marking in the centre circle);
  // with the ball central near our box one centre-back steps out to block, the other holds at penalty-spot depth behind him
  if (!m.restart) {
    for (const f of fin) { const g = f[0].sd.g; if ((g === 'FB' || g === 'WB') && !pressers.has(f[0])) f[2] = clamp(f[2], f[5] - (m.kFbLeash ?? 99), f[5] + (m.kFbLeash ?? 99)); }
    if (carrier && bd < 28 && Math.abs(by - CY) < 16 && (m.kCbStep ?? 0) > 0) {
      const cbs = fin.filter((f) => f[0].sd.g === 'CB' && !f[0].press);
      if (cbs.length >= 2) {
        cbs.sort((a, b) => hyp(a[0].fx - bd, a[0].fy - by) - hyp(b[0].fx - bd, b[0].fy - by));
        const st = cbs[0]; const gx = -bd, gy = CY - by, gn = hyp(gx, gy) || 1;
        if (!pressers.size || bd < 22) { st[1] = bd + gx / gn * 2.8; st[2] = by + gy / gn * 2.8; st[3] = Math.max(st[3], 0.9); }
        for (const f of cbs.slice(1)) { f[1] = Math.min(f[1], Math.max(9, Math.min(12, bd - 9))); f[3] = Math.max(f[3], 0.75); }
      }
    }
  }
  // set target: convert our-frame (own goal at 0) to attacking frame (ax' = L - ax)
  for (const [p, ax, ay, urg] of fin) { setT(m, p, clamp(ax, 1, L - 1), clamp(ay, 1.2, W - 1.2), urg, p._snap ? true : p._line ? 'line' : false); p._snap = false; p._line = false; }
}

function gkPos(m, p, c, line) {
  const bd = c.bax, by = c.bay; // our frame (0 = our goal)
  const dx = bd, dy = by - CY; const dn = hyp(dx, dy) || 1;
  let depth = clamp(1 + dn * 0.06, 1, 5);
  if (p.rp.keeper && bd > 45) depth = clamp(line - 14, 4, m.brainV ? 15 : 18);
  else if (bd > 60) depth = clamp(line - 17, 4, 13); // ball in their half: the keeper stands well off his line behind the back four
  else if (bd > 35 && line > 26) depth = clamp(line - 15, 3, 13); // behind a high line the keeper stays ~16 m behind it to sweep
  const ax = clamp(dx / dn * depth, 0.5, 30), ay = CY + dy / dn * Math.min(depth, 4);
  // sweep: through ball beyond the line
  const fl = m.ball.flight;
  if (fl && fl.by && fl.by.side !== p.side && fl.kind === 'pass') {
    const [tOwn, tyOwn] = m.tf(p.side, fl.to.x, fl.to.y);
    if (tOwn < 34 && Math.abs(tyOwn - CY) < 22 && tOwn < line - 3) { // a ball played in behind the line: the keeper reads it and sweeps
      const reach = hyp(tOwn - ax, tyOwn - ay) / p.vmax; const left = fl.T - fl.t;
      if (reach < left + 0.7 * (p.rp.keeper ? 1.5 : 1) * (0.5 + p.e.ecc + p.e.one * 0.5)) { setT(m, p, tOwn, tyOwn, 1, true); p.sweep = true; return; }
    }
  }
  // (v5) a cross dropping into his six-yard box: he comes for it (claim or punch in engine.arriveCross)
  if (m.brainV && fl && fl.by && fl.by.side !== p.side && fl.kind === 'cross' && !m.restart) {
    const [tOwn, tyOwn] = m.tf(p.side, fl.to.x, fl.to.y);
    if (tOwn < 7.5 && Math.abs(tyOwn - CY) < 10) { setT(m, p, Math.max(0.8, tOwn), tyOwn, 1, true); p.sweep = true; return; }
  }
  p.sweep = false;
  setT(m, p, ax, ay, 0.6);
}

// ───────────────────────── on-ball decisions ─────────────────────────
/**
 * Decide and execute an action for the ball carrier.
 *
 * One currency for every option: the chance that this possession ends in a goal (`pv`, the engine-calibrated possession
 * value; a shot is its expected goals) minus the chance of losing the ball × what the opponent is worth from where they
 * win it (× the risk aversion LOSE). Shot = xG (shot model × finishing) + rebound value − (1 − xG) × the loss there;
 * pass = P(complete) × value at the receiver (his own shot when he gets it in range) − P(lost) × their value there;
 * carry / hold = P(keep) × value of the new spot (time on the ball in the box costs: the box closes) − P(lose) × theirs.
 * Tactics, roles and instructions add small terms in the same unit (`u` scales the legacy sizes to this scale).
 * The pick is a softmax whose temperature falls with decisions/composure (better players take the best option more often).
 * @param {any} m match
 * @param {any} p carrier
 * @param {{restart?:any, gkHands?:boolean, short?:boolean}} [o]
 */
/**
 * The tactic as the on-ball decision sees it. Mentality reaches a decision through several channels at once (risk, loss
 * tolerance, settled-attack forcing, shot appetite, patience); summed at full weight they made a mentality 4 side shoot
 * ~60% more than a mentality 2 one (real sides differ far less), so the decision layer reads mentality at MS of its weight.
 * Off-ball shape (push, rest defence, line, engagement) keeps the full tactic.
 */
function decP(m, T) {
  const P = T.P, k = m.kMs ?? 1;
  if (k === 1) return P;
  if (T._decP && T._decP.src === P && T._decP.k === k) return T._decP.P;
  const mm = P.m * k;
  const D = { ...P, m: mm, risk: 1 + (P.risk - 1) * k, loseCost: 1 + (P.loseCost - 1) * k, shoot: P.shoot / (1 + 0.2 * P.m) * (1 + 0.2 * mm) };
  T._decP = { src: P, k, P: D };
  return D;
}
export function decide(m, p, o = {}) {
  const r = m.rng; const T = p.T, P = decP(m, T); const nb = !!m.brainV; // engine v5 player brain
  const ax = m.ax(p), ay = m.ay(p);
  const press = m.pressureOn(p);
  const rs = o.restart;
  const opts = [];
  const u = m.kVU; // legacy bonus unit → possession-value unit
  const offL = m.offLine(p.side);
  const lam = m.kLose; // risk aversion: a lost ball weighs λ × the opponent's value from there
  // opponent's value of winning the ball at our team-frame point (counter-attacks: a ball lost high is worth more than the static map)
  const lcA = 1 + (m.kLca ?? 1) * (P.loseCost - 1); // mentality's loss tolerance (LCA share of the tactic's loseCost)
  const vOpp = (pa, py) => lcA * pv(L - pa, W - py) * (1 + (m.kTrn ?? 0.5) * clamp((pa - 40) / 50, 0, 1));
  const open = (x, y, side) => { let nd = 30; for (const d of m.teams[1 - side].xi) { if (d.off) continue; const dd = hyp(d.x - x, d.y - y); if (dd < nd) nd = dd; } return nd; };
  /** our possession value at team-frame (a, y) for a man with `op` metres of space */
  // (v5) the strip wide of the goal at the byline is a dead end in this engine (no angle, the cross and the cut-back are what is
  // left): the distance-only map rated the corner flag above the edge of the box, so carries ran there (watch review #2)
  // (carries and holding only: a ball played out there is still the start of a cross)
  const V = (a, y, op) => pv(a, y) * (0.6 + 0.4 * clamp(op / 7, 0, 1));
  const Vb = nb ? (a, y, op) => V(a, y, op) * (1 - PB.BYV * clamp((a - (L - 20)) / 15, 0, 1) * clamp((Math.abs(y - CY) - 9) / 12, 0, 1)) : V;
  const counter = T.counterUntil > m.clock;
  const mSetP = P.m * (m.kMentSet ?? 0); // mentality in a settled attack (final-ball risk)
  // patience runs out: the longer a possession stalls in our own half, the more forward options are valued
  const stall = m.clock - Math.max(m.lastPossChange, T.progT || 0);
  const stallBonus = ax < 55 ? clamp(stall - 8, 0, 25) * 0.00028 * (1.2 - 0.4 * P.m) : 0;
  const restartType = rs ? rs.type : null;
  const throwIn = restartType === 'throw';
  const gkRestart = restartType === 'gk' || o.gkHands;
  const O = m.teams[1 - p.side], OP = O.P;
  // opposition instruction 'show onto weaker foot': a close presser from that team degrades this player's passes, crosses and shots
  p.weakPen = 0;
  if (OP.opp && press < 3.5) { const oi = OP.opp[p.sd?.slot] || OP.opp[p.sd?.g]; if (oi && oi.foot) { const f = p.src.feet || { l: 10, r: 18 }; const wk = Math.min(f.l, f.r), st = Math.max(f.l, f.r, 1); p.weakPen = 0.35 * (1 - wk / st); } }
  const dHere = goalDist(ax, ay);
  const prime = !rs && !p.isGK && dHere <= 12.5 && Math.abs(ay - CY) <= 10;
  const onBall = clamp(m.clock - (p.gotAt ?? m.clock), 0, 3);
  // pinned: a man on him (< 4 m: a marker 3 m off a winger on the line still shuts him in) while he has had the ball a while (open play)
  const wideF = clamp((Math.min(ay, W - ay) - 8) / 8, 0, 1); // 0 within 8 m of the touchline, 1 from 16 m in
  const pin0 = !rs && !o.gkHands && !p.isGK && press < (m.kPinD ?? 4) ? clamp((m.clock - (p.gotAt ?? m.clock) - (m.kPin0 ?? 1.5)) / (m.kPinT ?? 2.5), 0, 1.5) * clamp(((m.kPinD ?? 4) - press) / 1.8, 0, 1) * (1 - (1 - (m.kPinC ?? 1)) * wideF) : 0; // full on the touchline (half the pitch shut behind it), PINC of it in the middle
  // the box closes while he takes touches: every extra touch there loses value (first touch in front of goal is the chance)
  const boxT = (a, y) => { const g = goalDist(a, y); return g < 20 && Math.abs(y - CY) < 16 ? clamp((20 - g) / 10, 0, 1) : 0; };
  /** expected goals of q shooting from team-frame (a, y) with the nearest defender `pd` away (shot model × finishing) */
  const eg = (q, a, y, pd, header) => {
    const sm = m.shotModel(q, a, y, pd, header ? { header: true } : {});
    const fs = m.finishSkill(q, sm.d, header, undefined, sm.pBlock, sm.gk);
    return { g: clamp(sm.xgRep * fs.sk, 0.003, 0.9), pBlock: sm.pBlock, d: sm.d };
  };
  const shM = (d) => (d > 17 ? (P.shoot / (1 + 0.2 * P.m)) * (1 + 0.2 * P.m * (1 - 0.7 * (m.kMentAtk ?? 0))) : P.shoot);
  /** shooting appetite (roles, instructions, mentality, long-shot skill): a perception multiplier on the xG, softened */
  const appetite = (q, d) => {
    let a = q.rp.shoot * shM(d) * (T.shout === 'attack' ? 1.1 : 1);
    if (d > 20) a *= q.rp.long * (0.7 + 0.6 * q.e.lon) * (P.longShot ?? 1) * (q.rp.flair ? 1.2 : 1);
    else a *= 0.85 + 0.3 * q.e.fin;
    return 1 + (m.kApp ?? 0.7) * (a - 1);
  };
  /** value of a shot worth `g` expected goals: + rebound / corner kept, − the ball lost (blocked near us, or a goal kick) */
  // mentality's loss tolerance reaches a shot only in part (LCS): its appetite is already in appetite(); at full weight an
  // all-out chase (mentality 5, loseCost 0.55) halved the price of a speculative shot and late shots exploded
  const lcS = lcA > 0 ? (1 + (m.kLcs ?? 0.35) * (P.loseCost - 1)) / lcA : 1;
  // (v5) the rebound / corner term needs a ball that can come back into play: from a tight angle a miss runs wide for a goal kick,
  // so the term shrinks with the angle the goal mouth subtends (a 10° shot from the byline was the 'least bad' option: watch review #3)
  const angF = (a, y) => (nb ? clamp((goalAngle(a, y) - 7) / 16, 0.1, 1) : 1);
  const shotV = (g, pBlock, a, y) => g + (1 - g) * ((m.kReb ?? 0.2) * pv(L - 8, CY) * angF(a, y) - lam * lcS * (pBlock * vOpp(a, y) + (1 - pBlock) * 0.6 * vOpp(L - 3, CY)));
  let myShotV = -1;
  // ─ shooting
  if (!rs || restartType === 'fk') {
    const d = dHere;
    if (d < (rs ? 36 : p.e.lon > 0.75 || p.rp.long > 1.2 ? 32 : 29) && ax > 70) { // open play: nobody shoots from 30 m+ except a long-range specialist
      const e0 = eg(p, ax, ay, press, false);
      // a packed box (a low block, five or more men back): the way in is shut, so a real side tries its luck from the edge —
      // a blocked hit there mostly runs out for a corner or a throw, or drops to a team-mate, rather than springing a break.
      // LSW: value (possession units, × shooting appetite) added to such a shot, full with 4 + LSG defenders in the box (7)
      const packed = !rs && ax < L - BOX_D && Math.abs(ay - CY) < BOX_HW && (m.kLsw ?? 0) > 0 ? clamp((countBox(m, p.side).def - 4) / (m.kLsg ?? 4), 0, 1) : 0;
      const app = appetite(p, d);
      let v = shotV(e0.g * app, e0.pBlock, ax, ay);
      // outside the box into a wall of bodies (e.g. after a corner): a hopeful hit, rarely worth it
      // (v5) the packed-box term no longer cancels the wall-of-bodies price, and its bonus shrinks with the bodies in the line
      // of the shot: a 25 m hit into a box of fourteen was the most attractive shot on the pitch (watch review)
      if (d > 17 && e0.pBlock > 0.6) v -= 0.5 * (1 - packed * (nb ? PB.LSP : m.kLsp ?? 0)) * Math.abs(v);
      if (packed > 0) v += (m.kLsw ?? 0) * packed * app * (nb ? PB.LSB * clamp(1 - e0.pBlock, 0, 1) : 1); // (v5 LSB: a low block concedes the edge of the box)
      if (nb && v > 0) v *= PB.SHOT; // the brain also sees what the ball could do next (look-ahead), so a speculative shot is worth a little less
      myShotV = v;
      opts.push({ k: 'shoot', v, xg: e0.g });
    }
  }
  // ─ passing
  const mates = T.xi;
  const visP = 0.35 + 0.65 * Math.max(p.e.vis, p.rp.playmaker * 0.8);
  // (v5) a dead end: wide of the goal near the byline, closed down. The ball back to a free man is the move, not an aimless pass
  const deadEnd = nb && PB.LAYOFF > 0 && !rs && ax > L - 20 && goalAngle(ax, ay) < 16 && press < 4;
  for (const q of mates) {
    if (q === p || q.off) continue;
    if (q.isGK && (ax > 45 || press > 4 || throwIn)) continue;
    if (o.gkHands && open(q.x, q.y, p.side) < 7 && hyp(q.x - p.x, q.y - p.y) < 40) continue; // keeper won't throw to a marked man
    if (restartType === 'gk' && open(q.x, q.y, p.side) < 5 && hyp(q.x - p.x, q.y - p.y) < 35) continue; // nor play a short goal kick to one
    // players see (most) offside positions; poor vision/decisions sometimes miss it
    if (!throwIn && !gkRestart && restartType !== 'corner' && m.isOffside(q, p) && r() < (q.run && q.run.go ? 0.55 : 0.78) + 0.25 * Math.max(p.e.dec, p.e.vis) + (m.kOffSee ?? 0) + (nb ? PB.OFFS : 0)) continue; // a runner on the move is hard to judge
    const variants = [];
    const lead = P.lead ?? 0.55; // to feet vs into space
    variants.push([q.x + q.vx * lead, q.y + q.vy * lead, false]);
    if (q.run && q.run.go) {
      // ball in behind: played to where the runner can actually arrive during the flight
      const [qa, qy] = m.tf(p.side, q.x, q.y); const tf = hyp(q.x - p.x, q.y - p.y) / 16 + 0.25;
      const lead = clamp(q.vmax * 0.8 * tf, 3, 9);
      const [tx, ty] = m.tf(p.side, Math.min(L - 4, Math.max(qa + lead, m.offLine(p.side) + 2)), qy); variants.push([tx, ty, true]);
    }
    for (const [tx0, ty0, thr] of variants) {
      const tx = clamp(tx0, 1, L - 1), ty = clamp(ty0, 1, W - 1);
      const d = hyp(tx - p.x, ty - p.y);
      if (d < 4) continue;
      const maxD = throwIn ? (p.src.traits.has('longthrow') ? 32 : 22) : 75;
      if (d > maxD) continue;
      if ((d > 28 || thr) && r() > visP) continue;
      const [ta, tyy] = m.tf(p.side, tx, ty);
      const lofted = !throwIn && (d > 34 || (d > 18 && laneBlocked(m, p, tx, ty)));
      // pass safety: interception-time model over the engine's own flight, best ground pace, perceived with his vision
      const sf = nb ? bestPace(m, p, q, tx, ty, { lofted, thr, press, throwIn, noise: r.gauss() * ATTR.perceive(p.e.vis) * PB.PERCEIVE }) : null;
      const ps = nb ? sf.r.ps : passProbLegacy(m, p, q, tx, ty, d, lofted, thr, press, throwIn);
      if (ps < (thr ? (nb ? PB.THR : 0.35) : 0.08)) continue; // (the safety model prices a ball in behind about 30 % lower than the old estimate did) // a ball in behind is played when it can arrive, not as a hopeful punt
      const qOpen = open(tx, ty, p.side);
      // a free man is worth where he can take the ball (space in front of him), not only the spot he receives it on: a full-back
      // alone on the far side is a real option, a marked man in the same zone is not
      const adv = (m.kPadv ?? 0.6) * clamp(qOpen - 5, 0, 12) * clamp((ta - ax + 5) / 10, 0, 1);
      let vrec = V(Math.min(ta + adv, Math.max(ta, offL - 1)), tyy, qOpen);
      // a man receiving in range is worth the shot he gets on his first touch (cut-back, square ball, ball in behind)
      if (!throwIn && !q.isGK && goalDist(ta, tyy) < 24 && ta > 75) {
        const hdr = lofted && goalDist(ta, tyy) < 14;
        const er = eg(q, ta, tyy, Math.max(0.5, qOpen - 1.2), hdr);
        vrec = Math.max(vrec, shotV(er.g * (hdr ? 0.6 : m.kRcv ?? 0.8) * clamp((qOpen - 0.8) / 3, 0.25, 1), er.pBlock, ta, tyy));
      }
      if (thr) vrec *= 1.12 * (P.thrMul ?? 1);
      if (q.isGK) vrec *= 0.5;
      // the loss point is about where defenders sit along the lane
      // (where it would be lost: the expected interception point of the safety model, × who controls the space there)
      const [la, ly] = nb ? m.tf(p.side, sf.r.ix, sf.r.iy) : [(ax + ta) / 2, (ay + tyy) / 2];
      // a failed pass is not always a lost ball: about a third of off-target / deflected balls stay ours (PB.KEEPF)
      // (v5 DIRL) directness is also a risk appetite: a direct side plays the long ball forward even when it may not stick, a short
      // side keeps it unless the ball is safe (without it the safety model filtered the direct side's risk away and it kept more of the ball)
      const dirL = nb && P.direct && ta > ax ? 1 - PB.DIRL * P.direct * clamp((d - 18) / 16, 0, 1) : 1;
      let v = !nb ? ps * vrec - (1 - ps) * lam * vOpp(la, ly) : ps * vrec - (1 - ps) * ((1 - PB.KEEPF) * lam * vOpp(la, ly) * dangerMul(m, p.side, sf.r.ix, sf.r.iy) * dirL - PB.KEEPF * 0.5 * V(ax, ay, press));
      const fwd = ta - ax;
      let b = 0; // style / role terms in legacy units (× u below)
      // directness graded by length: direct sides value the long forward ball, short-passing sides the short one (and recycle)
      // (DIR: the style terms are in legacy units × u; directness is a headline instruction, so it keeps a visible share)
      b += (m.kDir ?? 1) * P.direct * 0.0042 * clamp((d - 18) / 16, -0.6, 1) * (fwd > 0 ? 1 : 0.3) - 0.0018 * P.m * (d > 26 && fwd > 0 ? 1 : 0);
      // settled attack: a very attacking side forces the final ball into the box (cut-backs, balls in behind), a defensive one recycles
      if (mSetP && !counter && ax > 62 && ta > L - 18 && Math.abs(tyy - CY) < 20 && fwd > 0) b += 0.006 * mSetP * (mSetP > 0 ? 1 : 0.5);
      if (fwd > 8) b += 0.004 * (T.urgency || 0) + 0.018 * (P.risk - 1) * (P.risk < 1 ? 0.35 : 1) * (thr ? 1.5 : 1) * p.rp.risk + (counter ? (P.counter ? 0.008 : 0.004) : 0) + stallBonus;
      // a deep block has few bodies ahead of the ball: once the first counter window is gone it looks for the outlet ball rather than recycling
      if (P.lineX < 30 && ax < 55 && fwd > 18) b += 0.002 + clamp(stall - 3, 0, 10) * 0.0006;
      if (fwd < -5 && press > 4) b -= 0.0015;
      // tempo: a sideways or backward ball that gains nothing costs a little more the longer the move has stalled (fewer aimless passes)
      // (a ball to a clearly freer man is relief or a switch, not an aimless pass: it is not charged)
      if (deadEnd && fwd < 0 && qOpen > 3.5 && !lofted) b += PB.LAYOFF * clamp((qOpen - 3.5) / 4, 0, 1);
      else if (fwd < 4 && !gkRestart && !throwIn && restartType !== 'corner' && (qOpen < press + 3 || fwd < -3)) b -= (m.kPside ?? 0) * (nb ? (P.direct < 0 ? PB.PSMS : PB.PSM) : 1) * (1 + clamp(stall - 6, 0, 20) * 0.08) * (P.direct < 0 ? 0.5 : 1) * (qOpen < press + 3 ? 1 : (m.kPback ?? 1) * (1 - (m.kPinR ?? 0.7) * Math.min(1, pin0))); // a ball back to a clearly freer man (recycling under pressure) pays PBK of it; a pinned man's relief ball less
      // from the back, a long ball forward over the first line is a normal option (real teams play ~10% of passes long)
      if (lofted && fwd > 20 && ax < 45 && !throwIn) b += 0.005 + (q.rp.aerial > 0 || q.sd.g === 'ST' || q.sd.g === 'W' ? 0.0015 : 0);
      const plan = restartType === 'gk' ? rs.gkPlan : null; // the goal-kick shape the team set up for
      if (gkRestart && (P.playOut || plan === 'short')) b += d < 30 ? 0.006 : -0.004;
      if (gkRestart && !P.playOut && plan !== 'short' && d > 35) b += P.gkLong || plan === 'long' ? 0.008 : 0.003;
      // distribution target from the keeper / back line
      if ((gkRestart || (ax < 40 && (p.sd.g === 'CB' || p.isGK))) && P.distTo && P.distTo !== 'mixed') {
        const g = q.sd.g; const hit = P.distTo === 'cbs' ? g === 'CB' : P.distTo === 'fbs' ? g === 'FB' || g === 'WB' : P.distTo === 'playmaker' ? q.rp.playmaker >= 0.5 : (q.rp.hold > 0 || q.rp.aerial > 0 || g === 'ST');
        if (hit) b += 0.005;
      }
      // team-mates look for the playmaker; attacking focus pulls the ball to one side or the centre
      if (q.rp.playmaker > 0 && !gkRestart) b += 0.0012 * q.rp.playmaker;
      if (q.rp.aerial > 0.5 && lofted && fwd > 10 && !gkRestart) b += 0.007 * q.rp.aerial; // a target man is the outlet for the long ball
      if (P.focus === 'left' || P.focus === 'right') { if (Math.sign(tyy - CY) === (P.focus === 'left' ? -1 : 1) && Math.abs(tyy - CY) > 12) b += 0.0012; }
      else if (P.focus === 'centre' && Math.abs(tyy - CY) < 12 && fwd > 0) b += 0.0012;
      if (P.wideBias && ta > 55 && Math.abs(tyy - CY) > 16 && fwd > -4 && !gkRestart) b += 0.0035 * P.wideBias;
      // the overlapping full-back on the outside is the natural ball for the wide carrier
      if (q.ovl > m.clock && !gkRestart && fwd > 0) b += 0.002;
      // switch of play: the ball side is crowded and a team-mate is free on the far side
      if (!gkRestart && !throwIn && Math.abs(tyy - ay) > 25 && qOpen > 8 && press < 6) b += (m.kSwitch ?? 0.006) * (nb ? PB.SWITCH : 1) * clamp((qOpen - 8) / 6, 0, 1); // (the old estimate under-rated the switch ~0.4 vs 0.7 realised; the bonus made up for it)
      v += b * u;
      const kind = throwIn ? 'throw' : thr ? 'through' : lofted ? (Math.abs(tyy - ay) > 30 ? 'switch' : 'long') : fwd < -3 ? 'back' : 'short';
      opts.push({ k: 'pass', v, vr: vrec, bu: b * u, to: q, x: tx, y: ty, lofted, kind, ps, pace: nb ? sf.pace : 1, sfr: nb ? sf.r : null, gk: gkRestart, noOff: throwIn || gkRestart || restartType === 'corner' });
    }
  }
  if (throwIn && !opts.length) { // never stuck: throw down the line
    const [tx, ty] = m.tf(p.side, clamp(ax + 14, 2, L - 2), ay < CY ? 4 : W - 4);
    opts.push({ k: 'pass', v: 0, to: null, x: tx, y: ty, lofted: false, kind: 'throw', ps: 0.4, noOff: true });
  }
  // ─ open-play only: dribble, cross, clear, hold
  if (!rs && !o.gkHands) {
    const myOpen = press;
    const hereShot = myShotV > -1 ? opts.find((x) => x.k === 'shoot').xg : 0;
    // carries / take-ons
    const dirs = [[1, 0], [0.8, ay < CY ? 0.6 : -0.6], [0.75, ay < CY ? -0.65 : 0.65]];
    const edge0 = Math.min(ay, W - ay);
    if ((p.rp.inside && ax > 55) || edge0 < 9) dirs.push([0.6, (CY - ay) > 0 ? 0.8 : -0.8]); // inside roles, and anyone near the touchline, can come inside
    if (ax > 60) dirs.push([0, ay < CY ? 1 : -1]); // across the box edge / inside: opens a shooting angle or a pass
    const dribMul = p.rp.dribble * P.dribble * (P.flairMul ?? 1);
    // traffic around the carrier: each close defender makes any carry riskier
    let traffic = 1; for (const d of O.xi) { if (d.off || d.beaten > 0 || d.isGK) continue; const dz = hyp(d.x - p.x, d.y - p.y); if (dz < 3.2) traffic *= 0.8 + 0.05 * dz; }
    let crowd = 0; for (const d of O.xi) { if (!d.off && !d.isGK && hyp(d.x - p.x, d.y - p.y) < 5) crowd++; }   // three men round him: a real player lays it off rather than run into them
    let tight = 0; if (prime) for (const d of O.xi) { if (!d.off && !d.isGK && hyp(d.x - p.x, d.y - p.y) < 3) tight++; }
    const lossC = lam * vOpp(ax, ay) * (m.kLoseC ?? 0.75);
    const mk0 = press < 2.2 ? m.nearestOpp(p)[0] : null; const mkW = mk0 ? m.tackleOdds(mk0, p).pWin : 0; // a lost carry: the man is still near, often a foul or a loose ball
    for (const [dx, dy] of dirs) {
      if (prime && tight >= 2) break; // two men on him in front of goal: no dribbling into them
      const len = press < 2.5 ? 5 : 8;
      const na = clamp(ax + dx * len, 1, L - 2), ny = clamp(ay + dy * len, 2, W - 2);
      if (nb && p.isGK && na > BOX_D - 1) continue; // (v5) a keeper does not dribble up the pitch (one carried it 40 m out: watch review #9)
      if (hyp(na - ax, ny - ay) < 0.4 * len) continue; // a carry into the corner flag that the lines cut short is standing still (a hold in disguise)
      const [nx, nyA] = m.tf(p.side, na, ny);
      // defender in path?
      let def = null, dd = 99;
      for (const d of O.xi) { if (d.off || d.isGK) continue; const [s, t] = segDist(d.x, d.y, p.x, p.y, nx, nyA); if (t > 0 && s < 2.2) { const dz = hyp(d.x - p.x, d.y - p.y); if (dz < dd) { dd = dz; def = d; } } }
      let pk, pHeld = 0, pFoul = 0;
      if (def) {
        // the take-on is priced with the duel the engine will play (tackle odds: his man, the men round him, the times he was
        // already held up), read with a dribbler's confidence: he beats him, is read and checks back (keeps it), is fouled, or loses it
        const od = m.tackleOdds(def, p, { bonus: 0 });
        const pRead = clamp(0.3 + 0.3 * (def.e.pos - 0.5) + 0.2 * (def.e.ant - 0.5), 0, 1);
        const pW = clamp(od.pWin - (m.kToc ?? 0.06) * (dribMul - 1 + p.e.fla - 0.5), 0.02, 0.98); // flair / dribbling roles back themselves a little
        pFoul = od.pFoul; pk = (1 - pFoul) * (1 - pW) * (1 - pRead); pHeld = (1 - pFoul) * (1 - pW) * pRead;
      } else pk = 0.97 - 0.1 * clamp((3 - press) / 3, 0, 1);
      // defenders converging on the end point
      let nOpen = 30;
      for (const d of O.xi) { if (d.off || d === def) continue; const dz = hyp(d.x - nx, d.y - nyA); if (dz < nOpen) nOpen = dz; if (d === def || d.beaten > 0 || d.isGK) continue; if (dz < 3.5) pk *= 0.72 + 0.08 * dz; else if (dz < 6) pk *= 0.9 + 0.1 * (dz - 3.5) / 2.5; }
      if (!def) pk *= traffic; // (the duel odds already count the men round him)
      // a tight marker beside or behind him is not in the path but goes with him: a carry away from him still has to survive
      // his challenges (the hold-up / tackle odds the engine plays), so a pinned man does not simply dribble along the line
      if (!def && press < 2.2 && mk0) pk *= 1 - (m.kMkh ?? 0.35) * (1 - (1 - (m.kMkc ?? 1)) * wideF) * clamp((2.2 - press) / 1.2, 0, 1) * mkW; // (in the middle a turn away from him opens the pitch: MKC of it)
      // the defence shows us outside / inside: carries the other way run into the presser's body
      if (OP.force !== 'mixed' && OP.force && press < 4) { const inward = Math.abs(ny - CY) < Math.abs(ay - CY) - 0.5, outward = Math.abs(ny - CY) > Math.abs(ay - CY) + 0.5; if ((OP.force === 'outside' && inward) || (OP.force === 'inside' && outward)) pk *= 0.85; else if ((OP.force === 'outside' && outward) || (OP.force === 'inside' && inward)) pk = Math.min(0.97, pk * 1.03); }
      // in the attacking third the carry ends where defenders have had time to close: the man on him stays about as close as now
      // a man beaten is out of the play: the space behind him counts without him (his pressure leaves with him)
      const op2 = ax > 66 && !def ? Math.min(nOpen, Math.max(0.8, press) + 2) : nOpen;
      let vrec = Vb(na, ny, op2);
      const bz = boxT(na, ny);
      if (bz > 0 && na > 75) { const e1 = eg(p, na, ny, op2, false); const sv = shotV(e1.g * appetite(p, goalDist(na, ny)), e1.pBlock, na, ny); vrec = nb ? vrec + Math.max(0, sv - vrec) * clamp((goalAngle(na, ny) - 9) / 10, 0, 1) : Math.max(vrec, sv); } // (v5: a carry to a tight angle buys no shot)
      vrec *= (1 - (1 - (m.kCar ?? 0.8)) * clamp((ax - 50) / 30, 0, 1)) * (1 - (m.kBoxTime ?? 0.3) * Math.max(bz, boxT(ax, ay))); // a carry into the attacking third takes time (the defence there is set and closes); in the box the chance closes
      let v;
      if (def) { const pL = Math.max(0, 1 - pk - ((m.kToh ?? 0) > 0 ? pHeld : 0) - ((m.kTof ?? 0) > 0 ? pFoul : 0)); v = pk * vrec + pHeld * (m.kToh ?? 0.5) * V(ax, ay, press) + pFoul * (m.kTof ?? 0) * pv(ax, ay) - pL * lossC * (m.kTkl ?? 0.6); } // a lost duel is often a loose ball / a throw (TKL)
      else v = pk * vrec - (1 - pk) * lossC;
      // take-ons follow the instruction and the role clearly: 'less' all but stops them, 'more' makes them a habit
      let b = def ? (dribMul - (m.kTkb ?? 1.32)) * 0.016 + (p.e.dri - 0.6) * 0.01 : (dribMul - 1) * 0.004;
      // along the touchline (not inward): half the pitch is shut behind the line, the ball can run out, the defence shows him there
      { const edge = Math.min(ny, W - ny); if (edge < 8 && (na < 88 || nb) && Math.abs(ny - CY) > Math.abs(ay - CY) - 1) b -= (m.kEdge ?? 0.008) * (8 - edge) / 8; }
      // (v5) down the line to the byline, wide of the goal: the angle only closes and the corner flag is a dead end (watch review #2)
      if (nb && na > L - 17 && Math.abs(ny - CY) > 9 && na > ax + 0.5) b -= PB.BYL * clamp((na - (L - 17)) / 12, 0, 1) * (1 + 0.5 * Math.max(0, crowd - 1));
      if (crowd >= 3) b -= (def ? 0.012 : 0.006) * (crowd - 2) * (1.3 - p.e.dec * 0.6) * (nb ? PB.CROWD : 1); // into three men: a real player lays it off
      if (counter && !def) b += P.counter ? 0.007 : 0.004;
      if (!def && press > 3 && dx > -0.2 && bz === 0) b += 0.003 * (nb ? (ax < PB.FREEX ? PB.FREEC : 1) : 1); // (v5 FREEC: more of it, a run into space instead of the next short pass; not in the final third, where the space in front of a low block is bait) // free space ahead: real players run with it instead of laying it off at once
      if (p.rp.carry && !def && dx > 0.7 && ax < 70) b += 0.007 * p.rp.carry * (press > 3 ? 1 : 0.35); // ball-carrying defender: steps into the space in front
      v += b * u;
      opts.push({ k: 'carry', v, x: nx, y: nyA, def, len, fast: !def && press > 5 });
    }
    // crossing: P(first contact ours) × the value of a header / touch at the landing spot − the clearance
    if (ax > (P.crossX ?? 68) - (p.rp.high && (p.sd.g === 'FB' || p.sd.g === 'WB') ? 6 : 0) && Math.abs(ay - CY) > 12) { // attacking full-backs cross from deeper
      const inBox = countBox(m, p.side);
      if (inBox.att > 0) {
        const share = inBox.att / (inBox.att + inBox.def * 0.9 + 0.8);
        const focusMul = P.focus === 'centre' ? 0.8 : (P.focus === 'left' && ay < CY) || (P.focus === 'right' && ay > CY) ? 1.15 : 1;
        const wd = clamp((P.width - 1) / 0.13, -1, 1), ofb = p.rp.high && (p.sd.g === 'FB' || p.sd.g === 'WB') ? 1 : 0;
        const crossMul = (1 + 0.22 * wd + 0.25 * ofb) * p.rp.cross * P.cross * (0.6 + 0.6 * p.e.cro) * focusMul * (ax < 68 ? 0.85 : 1);
        const types = P.crossType === 'low' ? ['low'] : P.crossType === 'high' ? ['high'] : P.crossType === 'whipped' ? ['whip'] : ['high', 'low'];
        for (const k of types) {
          // a lofted ball into a box with one man in it is a hopeful punt: a real winger checks back, cuts in or waits for the runners
          let lone = inBox.att <= 1 ? (k === 'high' || k === 'whip' ? 0.3 : 0.6) : 1;
          if (lone < 1 && (wd > 0 || ofb)) lone += (1 - lone) * 0.35 * Math.max(wd, ofb); // a wide side plays for the cross: the runners are expected to arrive
          const pW = clamp(share * lone * crossMul * (m.kCross ?? 0.35) * 1.6 * (nb ? PB.CRX : 1), 0, 0.8) * (inBox.att * 2.5 < inBox.def ? 0.5 : 1); // two men against six: recycle
          const vLand = (m.kCrossV ?? 0.1) * (k === 'high' ? 1 : k === 'whip' ? 0.95 : 0.8);
          const v = pW * vLand - (1 - pW) * lam * 0.5 * vOpp(L - 10, CY);
          opts.push({ k: 'cross', v, kind: k });
        }
      }
    }
    // cut-back: from the byline or the wide channel of the box, pulled back to the free man arriving at the penalty spot
    const cbw = nb && PB.CBW > 0;
    if (ax > L - (cbw ? 21 : 18) && Math.abs(ay - CY) > (cbw ? 7 : 8) && (P.crossType !== 'high' || cbw)) {
      let best = null, bv = -1;
      for (const q of mates) {
        if (q === p || q.off || q.isGK) continue;
        const qa = m.ax(q), qy = m.ay(q); if (qa < L - (cbw ? 25 : 18) || qa > L - 4 || Math.abs(qy - CY) > (cbw ? 14 : 10) || qa > ax + (cbw ? -1 : 1)) continue;
        const [tx, ty] = [q.x + q.vx * 0.4, q.y + q.vy * 0.4]; const dd = hyp(tx - p.x, ty - p.y); if (dd < 4 || dd > 26) continue;
        const qo = open(tx, ty, p.side); if (qo < 1.8) continue;
        const ps = nb ? passSafety(m, p, q, tx, ty, { lofted: false, press, noise: r.gauss() * ATTR.perceive(p.e.vis) * PB.PERCEIVE }).ps : passProbLegacy(m, p, q, tx, ty, dd, false, false, press, false);
        const er = eg(q, qa, qy, Math.max(0.5, qo - 1), false);
        const v = ps * Math.max(V(qa, qy, qo), shotV(er.g * (m.kRcv ?? 0.8) * clamp((qo - 0.8) / 3, 0.25, 1), er.pBlock, qa, qy)) - (1 - ps) * (nb ? 1 - PB.KEEPF : 1) * lam * vOpp(ax, ay);
        if (v > bv) { bv = v; best = { q, x: tx, y: ty }; }
      }
      if (best) opts.push({ k: 'cross', v: bv + (P.crossType === 'low' || P.crossType === 'whipped' ? 0.001 * u : 0), kind: 'cutback', to: best.q, x: best.x, y: best.y });
    }
    // clearance in own third under pressure: the ball goes 40-50 m up, a contested second ball (only when really closed down:
    // a composed defender looks for a pass first, a panicky one hoofs it)
    if (ax < 30 && press < 1.9) {
      const vc = 0.4 * pv(60, CY) - 0.6 * lam * 0.6 * vOpp(60, CY);
      opts.push({ k: 'clear', v: vc + u * ((press < 1.1 ? 0.0055 : 0) + (ax < 16 ? 0.003 : 0) - (P.playOut ? 0.004 : 0) + (1 - p.e.cmp) * 0.005 - (p.e.pas - 0.5) * 0.004) });
    }
    // hold / shield: keep it and look again (in the box the chance closes while he waits)
    let keep = press > 3 ? 0.99 : clamp(0.55 + 0.25 * p.e.str + 0.2 * p.e.bal + 0.15 * p.e.tec - (3 - press) * 0.08, 0.3, 0.95);
    // two or more men on him: shielding works for a moment, then the ball goes (lay it off or lose it)
    let n35 = 0; for (const d of O.xi) if (!d.off && !d.isGK && !(d.beaten > 0) && hyp(d.x - p.x, d.y - p.y) < 3.5) n35++;
    const smo = n35 >= 2 ? clamp((onBall - 0.6) / 1.2, 0, 1) : 0;
    keep *= 1 - (m.kSmo ?? 0.2) * smo * (n35 - 1);
    const holdT = T.P.waste && m.score[p.side] > m.score[1 - p.side] && m.clock > 4800 ? 0.0008 * T.P.waste : 0;
    const bzH = boxT(ax, ay);
    const vh = Math.max(Vb(ax, ay, myOpen), hereShot ? myShotV * (m.kHoldS ?? 0.7) : 0) * (1 - (m.kBoxTime ?? 0.3) * bzH * (1 + 0.5 * onBall)) * (1 - 0.5 * smo);
    // pinned: a man on him and the ball held. Standing on it buys nothing: the marker's chance grows with each hold-up, the runs
    // die and the angles close, so holding pays the tempo price of an aimless pass, growing with his time on the ball (he
    // recycles it, beats the man or plays forward instead of shielding for seconds on the touchline)
    const pin = pin0 > 0 && !bzH && !holdT ? pin0 : 0;
    const pinC = pin * (m.kHld ?? 1) * (m.kPside ?? 0) * (1 + clamp(stall - 6, 0, 20) * 0.08) * (p.rp.hold ? 0.6 : 1);
    if (pin > 0 && p.heldN && m.clock - (p.heldT ?? -9) <= 4) keep *= 1 - 0.06 * Math.min(3, p.heldN); // held up already: the next challenge is likelier to take it
    opts.push({ k: 'hold', v: keep * vh - (1 - keep) * lossC + u * (-0.002 + (p.rp.hold && !bzH ? 0.002 : 0) + holdT - pinC) });
  }
  if (!opts.length) { // GK in hands with nobody: kick long
    const [tx, ty] = m.tf(p.side, 65, CY + (r() - 0.5) * 30);
    opts.push({ k: 'pass', v: 0, to: null, x: tx, y: ty, lofted: true, kind: 'long', ps: 0.5, gk: true, noOff: true });
  }
  if (!rs) laneAdjust(m, p, opts, ax, ay, u);
  // one-step look-ahead: the best K passes (K from vision) are worth what the receiver can do next
  if (nb && !o.gkHands && restartType !== 'gk') lookAhead(m, p, opts, { V, open, lam, vOpp });
  // choose: softmax; better decision-makers (and composed ones near goal) pick the best more often. The temperature follows
  // the size of what is at stake (a box decision is between chances worth 0.1, a midfield one between 0.01s)
  let mx = -1e9; for (const op of opts) if (op.v > mx) mx = op.v;
  const tau = TAU * u * (nb ? ATTR.decTemp(p.e.dec, p.e.cmp, prime || dHere < 20) : 1.5 - (prime || dHere < 20 ? 0.5 * p.e.dec + 0.5 * p.e.cmp : p.e.dec)) * (1 + 0.25 * clamp((3.6 - press) / 2.4, 0, 1)) * P.rush * (P.tauMul ?? 1) * (1 + FAM_TAU * (p.famD?.tempo || 0)) * (1 + Math.max(0, mx) / (m.kTauV ?? 0.03)); // fast tempo: hurried, noisier choices; expressive: freer
  mx = -1e9; for (const op of opts) { op.v += r.gauss() * 0.0025 * u * (nb ? ATTR.decNoise(p.e.dec) : 1.3 - p.e.dec) * (P.noiseMul ?? 1) * (1 + Math.max(0, op.v) / (m.kTauV ?? 0.03)); if (op.v > mx) mx = op.v; }
  // Yuka Think: evaluators per family, softmax arbitration with commitment (player-brain.js)
  const ch = nb ? chooseOnBall(m, p, opts, tau, r) : opts[r.wpick(opts.map((op) => Math.exp((op.v - mx) / tau)))];
  if (globalThis.__decLog) globalThis.__decLog(m, p, ch, opts, ax, ay, press);
  execute(m, p, ch, o);
}

function laneBlocked(m, p, tx, ty) {
  for (const d of m.teams[1 - p.side].xi) { if (d.off) continue; const [s, t] = segDist(d.x, d.y, p.x, p.y, tx, ty); if (t > 0.1 && t < 0.9 && s < 2) return true; }
  return false;
}

/** The old crude estimate (segment distance + sigmoid): engine versions below 5 (frozen), and the lab's before/after. */
export function passProbLegacy(m, p, q, tx, ty, d, lofted, thr, press, throwIn) {
  let keep = 1;
  const speed = lofted ? clamp(13 + d * 0.22, 14, 28) : clamp(11 + d * 0.32, 10, 24);
  const Tm = lofted ? 0.6 + d / speed * 1.05 : d / speed * 1.18 + 0.1;
  for (const o of m.teams[1 - p.side].xi) {
    if (o.off) continue;
    const [s, c] = segDist(o.x, o.y, p.x, p.y, tx, ty);
    if (c < 0.04 || s > 9) continue;
    const cc = Math.min(1, c);
    if (lofted && cc > 0.15 && cc < 0.82) continue;
    const tb = cc * Tm, td = 0.32 - 0.18 * o.e.ant + Math.max(0, s - 1.05) / (o.vmax * 0.82);
    let pi = 1 / (1 + Math.exp(-((tb - td) * 4.2 - 0.6))) * (0.55 + 0.4 * o.e.ant + 0.1 * o.e.pos);
    if (cc >= 0.98) { const dq = hyp(q.x - tx, q.y - ty), dop = hyp(o.x - tx, o.y - ty); pi *= clamp(0.5 + (dq - dop) * 0.25, 0.1, 1); }
    keep *= 1 - Math.min(0.95, pi);
  }
  // receiver tightly marked at the target
  let mk = 0; for (const o of m.teams[1 - p.side].xi) { if (!o.off && hyp(o.x - tx, o.y - ty) < 2.2) mk++; }
  keep *= Math.pow(0.82, mk);
  const skill = lofted ? 0.5 * p.e.pas + 0.25 * p.e.tec + 0.25 * p.e.vis : 0.62 * p.e.pas + 0.25 * p.e.tec + 0.13 * p.e.cmp;
  const sd = (m.kPsd ?? 1) * PASS_SD * (0.35 + d * (lofted ? 0.095 : 0.042)) * (1.45 - skill) * (1 + 0.5 * clamp((3.6 - press) / 2.4, 0, 1)) * p.T.P.passErr * (p.T.counterUntil > m.clock ? 1.06 : 1);
  const acc = 1 - Math.exp(-(2.6 * 2.6) / (2 * sd * sd + 1e-6));
  const ctrl = clamp(0.985 - (lofted ? 0.06 : 0) * (1.2 - q.e.fir), 0.6, 0.99);
  let ps = keep * (0.35 + 0.65 * acc) * ctrl;
  if (thr) ps *= 0.95;
  if (throwIn) ps = Math.max(ps, 0.3);
  // perception noise: poor vision misjudges
  ps *= 1 + m.rng.gauss() * 0.08 * (1.2 - p.e.vis);
  return clamp(ps, 0, 1);
}

function countBox(m, side) {
  let att = 0, def = 0;
  for (const p of m.ps) { if (p.off || p.isGK) continue; const [a, b] = m.tf(side, p.x, p.y); if (a > L - BOX_D && Math.abs(b - CY) < BOX_HW) { if (p.side === side) att++; else def++; } }
  return { att, def };
}

const SKILLS = {
  feint: (e) => 0.5 + e.dri, stepover: (e) => e.fla + e.tec * 0.5, dragback: (e) => e.tec + e.bal * 0.5, roulette: (e) => (e.agi + e.bal + e.fla) / 2 - 0.4, croqueta: (e) => e.tec + e.agi - 0.9,
  nutmeg: (e) => e.fla + e.tec - 0.8, heel: (e) => e.fla * 1.2 - 0.5, elastico: (e) => (e.fla > 0.72 ? e.fla + e.tec - 1.1 : 0), rabona: (e) => (e.fla > 0.78 ? e.fla - 0.7 : 0),
};
/** Pick a skill move from attributes + traits, or null. */
function pickSkill(m, p) {
  const e = p.e; const tr = p.src.traits;
  const flair = 0.5 * e.fla + 0.3 * e.tec + 0.2 * e.dri;
  let pr = Math.pow(flair, 2.2) * 0.4 * (p.rp.dribble > 1.1 ? 1.25 : 1) * (p.T.P.flairMul ?? 1) * (p.rp.flair ? 1.3 : 1);
  let hasTrait = false; for (const k in SKILLS) if (tr.has(k)) hasTrait = true;
  if (hasTrait) pr *= 1.25;
  if (m.rng() > pr) return null;
  const ks = Object.keys(SKILLS); const w = ks.map((k) => Math.max(0, SKILLS[k](e)) * (tr.has(k) ? 4 : 1));
  return ks[m.rng.wpick(w)];
}

function execute(m, p, ch, o) {
  const r = m.rng;
  switch (ch.k) {
    case 'shoot': return m.doShot(p, {});
    case 'pass': return m.doPass(p, ch);
    case 'cross': {
      const ay = m.ay(p); const near = ay < CY ? -1 : 1; const ax = m.ax(p);
      let tx, ty;
      if (ch.kind === 'cutback' && ch.to) return m.doPass(p, { to: ch.to, x: ch.x, y: ch.y, lofted: false, kind: 'cutback' });
      if (ch.kind === 'cutback') { tx = L - 11 - r() * 4; ty = CY + near * (r() * 4); }
      else if (ch.kind === 'low') { tx = L - 5 - r() * 3; ty = CY + near * (r() * 4 - 1); }
      else { const zone = r(); tx = zone < 0.4 ? L - 6 : zone < 0.75 ? L - 7 : L - 11; ty = zone < 0.4 ? CY + near * 3 : zone < 0.75 ? CY - near * 4 : CY; }
      if (ch.kind === 'whip') { tx = L - 5.5 - r() * 3; ty = CY + near * (r() * 5 - 2); } // whipped into the corridor between keeper and defenders
      void ax;
      // player instruction: cross target zone
      const ct = p.rp.crossTgt;
      if (ct === 'near') { tx = L - 5.5; ty = CY + near * 3; } else if (ct === 'far') { tx = L - 7; ty = CY - near * 5; } else if (ct === 'centre') { tx = L - 11; ty = CY; }
      // aim at a team-mate attacking the box (better crossers pick the right man more often)
      const tg = []; for (const q of p.T.xi) { if (q === p || q.off || q.isGK) continue; const qa = m.ax(q), qy = m.ay(q); if (qa > L - 19 && Math.abs(qy - CY) < 17) tg.push(q); }
      let aim = null;
      if (tg.length && (ct === 'tm' || (!ct && r() < 0.45 + 0.5 * p.e.cro))) { aim = tg[r.wpick(tg.map((q) => (ch.kind === 'low' ? 0.5 + q.e.otb : m.aerialScore(q) * (ct === 'tm' ? 3 + 4 * (q.rp.aerial || 0) : 1 + 2 * (q.rp.aerial || 0))) + 0.3))]; const qa = m.ax(aim) + (m.dirOf(p.side) * aim.vx) * 0.7, qy = m.ay(aim) + m.dirOf(p.side) * aim.vy * 0.7; tx = clamp(qa + 0.5, L - 16, L - 2.5); ty = clamp(qy, CY - 12, CY + 12); }
      const [x, y] = m.tf(p.side, tx, ty);
      if (ch.kind === 'cutback') { const q = nearestMate(m, p, x, y); return m.doPass(p, { to: q, x, y, lofted: false, kind: 'cutback' }); }
      return m.doCross(p, { x, y, kind: ch.kind === 'low' ? 'low' : ch.kind === 'whip' ? 'whip' : 'high', to: aim });
    }
    case 'clear': {
      // clear long and wide: safety first (often into touch)
      // a calm defender knocks it towards a forward (outlet); otherwise long and wide, often into touch
      let fw = null; for (const q of p.T.xi) { if (q.off || q.isGK || q === p) continue; if (!fw || m.ax(q) > m.ax(fw)) fw = q; }
      let x, y;
      if (fw && m.ax(fw) > 50 && r() < 0.35 + 0.5 * p.e.cmp * p.e.pas) [x, y] = m.tf(p.side, clamp(m.ax(fw) + 3 + r() * 6, 40, L - 12), clamp(m.ay(fw) + (r() - 0.5) * 10, 3, W - 3));
      else { const wide = r() < 0.5; [x, y] = m.tf(p.side, 45 + r() * 35, wide ? (m.ay(p) < CY ? -2 + r() * 14 : W + 2 - r() * 14) : CY + (r() - 0.5) * 40); }
      m.emit({ type: 'clearance', side: p.side, by: p.id, x: p.x, y: p.y }); p.st.clear++;
      const q = nearestMate(m, p, x, y);
      return m.doPass(p, { to: q, x, y, lofted: true, kind: 'clear', noOff: false });
    }
    case 'carry': {
      p.carry = { x: ch.x, y: ch.y, fast: ch.fast };
      p.decT = clamp((0.35 + 0.45 * r()) * p.T.P.hold * (m.brainV ? ATTR.thinkDelay(p.e) : 1), 0.3, 1.0);
      if (ch.def && hyp(ch.def.x - p.x, ch.def.y - p.y) < 3.2 && ch.def.beaten <= 0) takeOn(m, p, ch.def);
      return;
    }
    default: { // hold
      p.carry = null; p.decT = clamp((0.3 + 0.4 * r()) * p.T.P.hold * (m.brainV ? ATTR.thinkDelay(p.e) : 1), 0.25, 0.9);
      // nobody near: a real player conducts the ball forward at a jog while he looks for the pass, he does not stand on it
      const pr = m.pressureOn(p);
      if (pr > 5.5 && !p.isGK && m.ax(p) < 75) { const ax = m.ax(p), ay = m.ay(p); const [x, y] = m.tf(p.side, clamp(ax + 4, 1, L - 2), clamp(ay + (CY - ay) * 0.1, 2, W - 2)); p.carry = { x, y, fast: false, slow: true }; }
    }
      void o;
  }
}

function nearestMate(m, p, x, y) { let b = null, bd = 1e9; for (const q of p.T.xi) { if (q === p || q.off) continue; const d = hyp(q.x - x, q.y - y); if (d < bd) { bd = d; b = q; } } return b; }

/** Take-on with an optional skill move; emits {type:'skill', k, by, vs, success, x, y, dir}. */
function takeOn(m, p, d) {
  const k = pickSkill(m, p);
  const q = k ? 0.5 * p.e.fla + 0.3 * p.e.tec + 0.2 * p.e.agi : 0;
  const bonus = k ? (q - 0.55) * 0.9 + 0.12 : 0;
  m.tackle(d, p, { bonus });
  const success = m.ball.owner === p;
  if (k) { p.st.skills++; m.emit({ type: 'skill', k, side: p.side, by: p.id, vs: d.id, success, x: +p.x.toFixed(1), y: +p.y.toFixed(1), dir: +p.face.toFixed(2) }); }
  p.st.dribbles = (p.st.dribbles || 0) + 1;
}

// ───────────────────────── lanes: dynamic occupancy, conflicts K1–K7, synergies S1–S4 (§3B) ─────────────────────────
const sideK = (s) => (s < 0 ? 0 : 1);
/** Strength of an active conflict for team T (0 when inactive). */
const actK = (T, id, side = 0) => { const a = T.lane?.act?.[id]; return a ? (Array.isArray(a) ? a[sideK(side)] : a) : 0; };
const hasS = (T, id, side) => T.lanesStatic?.synergies?.some((x) => x.id === id && (!side || x.side === side));

/**
 * Dynamic lane scan for the team in possession (every 0.5 s): wide-lane crowding, empty wings, box presence, runs in
 * behind. A conflict found by the static check only bites while the play is actually there; active seconds are logged.
 */
export function laneScan(m, T, c) {
  const LS = T.lanesStatic; if (!LS) return;
  if ((T.laneScanT ?? -9) > m.clock - 0.5) return; T.laneScanT = m.clock;
  const Ln = T.lane || (T.lane = { nearW: [99, 99], emptyT: [0, 0], box: 0, behindT: m.clock, possT: -1, act: {} });
  if (Ln.possT !== m.lastPossChange) { Ln.emptyT = [0, 0]; Ln.possT = m.lastPossChange; Ln.behindT = m.clock; }
  const wide = [[], []]; let box = 0; const pm = [];
  for (const q of T.xi) {
    if (q.off || q.isGK) continue;
    const ax = m.ax(q), dy = m.ay(q) - CY; const ln = laneOf(dy);
    if ((ln === 0 || ln === 4) && ax > 35 && ax < 90) wide[ln ? 1 : 0].push([ax, dy]);
    if (zoneOf(ax, dy) === 3 || (q.run && q.run.go && (q.run.type === 'box' || q.run.type === 'late'))) box++;
    if (q.run && q.run.go && q.run.type !== 'late' && q.run.type !== 'box') Ln.behindT = m.clock;
    if (!q.rp.legacy && ((q.rp.playmaker || 0) >= 0.8 || (q.rp.drop || 0) >= 7)) pm.push([ax, dy, q]);
  }
  for (let k = 0; k < 2; k++) {
    let nd = 99; const w = wide[k]; for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) nd = Math.min(nd, hyp(w[i][0] - w[j][0], w[i][1] - w[j][1]));
    Ln.nearW[k] = nd;
    Ln.emptyT[k] = w.some((x) => x[0] > c.bax - 10) ? 0 : Ln.emptyT[k] + 0.5;
  }
  Ln.box = box;
  const midPlay = c.bax > 35 && c.bax < 88; const bs = c.bay < CY ? 0 : 1;
  const act = {}; const K = (id, side) => LS.conflicts.find((x) => x.id === id && !x.warnOnly && (side === undefined || x.side === side));
  const mul = (x) => (x ? x.k * (x.mul || 1) : 0);
  act.K1 = [0, 0]; act.K2 = [0, 0];
  for (const s of [-1, 1]) {
    const k = sideK(s);
    const k1 = K('K1', s); if (k1 && midPlay && bs === k && Ln.nearW[k] < (T.P.width < 1 ? 12 : 10)) act.K1[k] = mul(k1);
    const k2 = K('K2', s); if (k2 && midPlay && Ln.emptyT[k] > 4) act.K2[k] = mul(k2) * (T.P.focus === 'centre' ? 1.3 : 1);
  }
  const k3 = K('K3'); if (k3 && midPlay && pm.some((a, i) => pm.some((b, j) => j > i && hyp(a[0] - b[0], a[1] - b[1]) < 7))) act.K3 = mul(k3);
  const k4 = K('K4'); if (k4 && c.bax > 70 && box <= 1) act.K4 = mul(k4) * (box === 0 ? 1 : 0.6);
  const k5 = K('K5'); if (k5 && midPlay && m.clock - Ln.behindT > 10) act.K5 = mul(k5) * (T.P.direct > 1.1 && !T.xi.some((q) => q.ipRole === 'i_tm') ? 1.3 : 1);
  Ln.act = act;
  const st = T.laneStats;
  const add = (id, v) => { if (v > 0) st[id] = (st[id] || 0) + 0.5; };
  add('K1L', act.K1[0]); add('K1R', act.K1[1]); add('K2L', act.K2[0]); add('K2R', act.K2[1]); add('K3', act.K3); add('K4', act.K4); add('K5', act.K5);
}

/** Team-level lane modifiers for attackShape (run chance from the false-9 synergy). */
function laneTeamMods(m, T, c) {
  laneScan(m, T, c);
  let runMul = 1;
  if (hasS(T, 'S3') && T.xi.some((q) => !q.off && q.ipRole === 'i_f9' && m.ax(q) < c.offL - 12)) runMul = 1.3;
  return { runMul };
}
/** Overlap / underlap trigger multiplier for a full-back on side sd.l (K1 blocks it, S1/S2 encourage it). */
function laneOvlMul(T, sd) {
  const s = sd.l < 0 ? -1 : 1; let k = 1;
  const k1 = actK(T, 'K1', s); if (k1 > 0) k *= 1 - 0.5 * k1;
  if (hasS(T, 'S1', s) || hasS(T, 'S2', s)) k *= 1.3;
  if (hasS(T, 'S3')) k *= 1.8; // the false-9 shape needs its full-backs for width
  return k;
}

/**
 * Lane effects on the carrier's options (decide): K1 crowded wing, K2 empty wing, K3 playmakers on top of each other,
 * K4 empty box, K5 no runs in behind, K6 counter into the wide space behind high full-backs (for the opponent),
 * plus S1 cutbacks. The combined multiplier on any single option is clamped to ×0.6..×1.25 (§3B.6).
 */
function laneAdjust(m, p, opts, ax, ay, u = 1) {
  const T = p.T; const O = m.teams[1 - p.side];
  const k6 = O.k6Until > m.clock;
  if (!T.lane && !k6) return;
  const k1 = T.lane ? actK(T, 'K1', ay < CY ? -1 : 1) : 0;
  const myLane = laneOf(ay - CY);
  for (const op of opts) {
    let mul = 1, add = 0;
    if (op.k === 'pass' && op.to) {
      const [qa, qy] = m.tf(p.side, op.x, op.y); const ql = laneOf(qy - CY);
      if ((ql === 0 || ql === 4)) {
        const kq = actK(T, 'K1', ql === 0 ? -1 : 1);
        if (kq > 0 && T.xi.some((z) => z !== op.to && z !== p && !z.off && laneOf(m.ay(z) - CY) === ql && hyp(z.x - op.to.x, z.y - op.to.y) < 10)) mul *= 1 - 0.15 * kq;
        if (op.kind === 'switch') { const k2 = actK(T, 'K2', ql === 0 ? -1 : 1); if (k2 > 0) add -= 0.002 * k2; }
      }
      const k3 = actK(T, 'K3'); if (k3 > 0 && (p.rp.playmaker >= 0.8 || p.rp.drop >= 7) && (op.to.rp.playmaker >= 0.8 || op.to.rp.drop >= 7)) mul *= 0.85;
      const k5 = actK(T, 'K5'); if (k5 > 0 && op.kind === 'through') mul *= 1 - 0.3 * k5;
      // K6 (opponent's high full-backs just lost the ball): a forward ball into the open wide lane
      if (k6 && (ql === 0 || ql === 4) && qa > m.ax(p) + 5 && qa > 35 && qa < 88) {
        let near = 99; for (const d of O.xi) if (!d.off) near = Math.min(near, hyp(d.x - op.x, d.y - op.y));
        if (near > 12) add += 0.004;
      }
    } else if (op.k === 'cross') {
      const k2 = actK(T, 'K2', ay < CY ? -1 : 1); if (k2 > 0) mul *= 1 - 0.5 * k2;
      const k4 = actK(T, 'K4'); if (k4 > 0) mul *= 1 - 0.45 * k4;
      if (op.kind === 'cutback' && !p.rp.legacy) { mul *= p.rp.cutback || 1; if (p.rp.under && hasS(T, 'S1', ay < CY ? -1 : 1)) mul *= 1.2; }
    }
    if (k1 > 0 && (myLane === 0 || myLane === 4) && op.k === 'carry') mul *= 1 - 0.1 * k1;
    if (mul !== 1 || add) { mul = clamp(mul, 0.6, 1.25); op.v = op.v - Math.abs(op.v) * (1 - mul) + add * u; }
  }
}

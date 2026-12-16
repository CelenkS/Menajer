// Off-ball movement (team shape, pressing, marking, runs, overlaps) and on-ball decisions.
// Works in team frames: a side always attacks toward ax = 105.
import { L, W, CY, clamp, hyp, segDist, BOX_D, BOX_HW } from './geom.js';
import { xgBase, xT, goalDist } from './model.js';

/** Shot appetite calibration (shots per match). */
export const K_SHOT = 0.27;
/** Global pass-error scale (calibrated: completion 80–84%). */
export const PASS_SD = 0.88;
/** Decision temperature base. */
const TAU = 0.0045;

/** Per-team context, refreshed every 0.2 s. */
export function teamContext(m, side) {
  const b = m.ball; const T = m.teams[side];
  const [bax, bay] = m.tf(side, b.x, b.y);
  const owner = b.owner; const fl = b.flight;
  const inPoss = owner ? owner.side === side : fl && fl.by ? fl.by.side === side && fl.kind !== 'shot' : m.poss === side;
  const offL = m.offLine(side);
  // our own last line (own frame)
  let back = 999; for (const p of T.xi) { if (p.off || p.isGK) continue; const a = m.ax(p); if (a < back) back = a; }
  return { side, bax, bay, inPoss, offL, back, owner, carrierPress: owner ? m.pressureOn(owner) : 9 };
}

/** Opponent/own position in `side`'s frame from cached own-frame coords (fx, fy). */
const fxIn = (q, side) => (q.side === side ? q.fx : L - q.fx);
const fyIn = (q, side) => (q.side === side ? q.fy : W - q.fy);

/** Compute targets for every off-ball player (one team per call when `only` is given). */
export function offBallTargets(m, only = -1) {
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
}

/** Run timing from off-the-ball, anticipation and decisions (0..1). */
function offTiming(p) { return (0.45 * p.e.otb + 0.35 * p.e.ant + 0.2 * p.e.dec) * (1 - FAM_RUN * (p.famD ? p.famD.ip : 0)); }
/** Familiarity sizes (mirrors engine.js FAM; kept local to avoid an import cycle). */
const FAM_RUN = 0.12, FAM_JIT = 2.2, FAM_LINE = 2.2, FAM_TRAP = 0.25, FAM_PDIST = 0.22, FAM_PURG = 0.12, FAM_TAU = 0.08;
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
    p.offD = { until: m.clock + 3 + 4 * u, v: u < 0.6 * (1.1 - t) * (1.1 - t) ? -(0.4 + 1.6 * (1 - t)) : 0.25 + 0.9 * t };
  }
  return p.offD.v;
}
function setT(m, p, ax, ay, urg) {
  const [x, y] = m.tf(p.side, clamp(ax, 0.5, L - 0.5), clamp(ay, 0.8, W - 0.8));
  p.tx = x; p.ty = y; p.urg = urg;
}

// ───────────────────────── in possession ─────────────────────────
function attackShape(m, T, c) {
  const P = T.P; const r = m.rng; const owner = m.ball.owner;
  const bax = c.bax, bay = c.bay;
  const shout = T.shout === 'attack' ? 4 : T.shout === 'tighten' ? -4 : 0;
  const push = P.push + shout + 6 * (T.urgency || 0); // score state after 75': chasers commit bodies, leaders sit
  const back = clamp(bax - 34 + push * 0.6, 12, 54);
  const front = clamp(Math.max(bax + 12 + push * 0.4, back + 28), 30, c.offL - 0.8);
  const halfW = clamp(30 * P.width * (P.focus === 'centre' ? 0.88 : 1), 20, 33.5);
  const shift = clamp((bay - CY) * 0.18, -6, 6) + (P.focus === 'left' ? -3 : P.focus === 'right' ? 3 : 0);
  const wideFinal = bax > 70 && Math.abs(bay - CY) > 14;
  const boxSlots = wideFinal ? boxTargets(bay, P) : null; let bi = 0;
  const carrierFree = c.carrierPress > 3.5;
  const counter = T.counterUntil > m.clock;
  let nSupport = 0;
  for (const p of T.xi) {
    if (p.off || p === owner) continue;
    if (m.ball.flight && (m.ball.flight.target === p)) continue;
    const sd = p.sd, rp = p.rp;
    if (p.isGK) { // GK: stays home, steps up behind a high line
      const ax = rp.keeper ? clamp(back - 22, 4, 22) : clamp(back - 28, 3, 12);
      setT(m, p, ax, CY + (bay - CY) * 0.15, 0.4); continue;
    }
    // in possession wide midfielders of a flat midfield push up to join the attack; a strike pair splits
    const d = sd.g === 'WM' ? Math.max(sd.d, 0.7) : sd.d;
    let ax = back + d * (front - back);
    ax += (rp.push + (P.push > 0 ? P.push * 0.3 : 0)) * (0.35 + 0.65 * clamp(bax / 70, 0, 1));
    ax -= rp.drop;
    let l = sd.g === 'ST' && Math.abs(sd.l) > 0.1 ? sd.l * 1.8 : sd.l;
    if (rp.width > 0) l = l + (Math.sign(l || 1) - l) * rp.width * 0.55; else if (rp.width < 0) l = l * (1 + rp.width * 0.6);
    if (rp.inside && bax > 55) l *= 1 - 0.45 * rp.inside;
    let ay = CY + l * halfW + shift;
    // roaming: free roles (and expressive teams) drift toward pockets of space, re-chosen every few seconds
    if (rp.roam > 0 && bax > 30) {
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
    // channel runner: lives in the gap between centre-back and full-back
    if (rp.channels) ay = CY + Math.sign(l || (p.si % 2 ? 1 : -1)) * 13;
    // inverted full-back: tucks into midfield
    if (rp.id === 'ifb') { ax = Math.max(ax, back + 10); ay = CY + sd.l * 10; }
    // rest-defence: holders stay behind the ball (mentality reduces it)
    const rest = clamp(rp.rest + P.restBias, 0, 1);
    if (rest > 0.5) ax = Math.min(ax, bax - 8 - 8 * rest);
    // counter: everybody with forward roles sprints
    let urg = 0.45 + (counter ? 0.4 : 0);
    // box presence when crossing
    if (boxSlots && (sd.g === 'ST' || ((sd.g === 'W' || sd.g === 'WM' || sd.g === 'AM') && Math.abs(m.ay(p) - bay) > 15) || (p.duty === 'at' && sd.g === 'CM')) && bi < boxSlots.length) {
      const [bx, by] = boxSlots[bi++]; ax = bx; ay = by; urg = 0.85;
    }
    // overlap / underlap with the wide carrier
    if (owner && rp.overlap > 0 && Math.abs(bay - CY) > 15 && Math.sign(bay - CY) === Math.sign(sd.l) && bax > 40 && bax < 88 && m.ax(p) < bax + 2) {
      if (!p.ovl && r() < rp.overlap * 0.08) p.ovl = m.clock + 5;
      if (p.ovl > m.clock) { ax = bax + 9; ay = rp.inside || rp.under ? CY + Math.sign(sd.l) * 11 : bay + Math.sign(sd.l) * 5; urg = 0.95; } // underlap: inside the wide carrier
    }
    // runs in behind
    if (owner && rp.run > 0 && !boxSlots) {
      const run = p.run;
      if (!run && carrierFree && bax > 35 && m.ax(p) > bax - 15 && r() < rp.run * 0.03 * (P.runMul || 1) * (counter ? 2 : 1) * (T.shout === 'attack' ? 1.3 : 1)) {
        const timing = 0.45 * p.e.otb + 0.35 * p.e.ant + 0.2 * p.e.dec;
        p.run = { bend: r() < 0.1 + 0.85 * timing, t0: m.clock, hold: 0.25 + 0.9 * r() * (1.2 - timing), early: r() < 0.5 * Math.pow(Math.max(0, 1.05 - timing), 1.5), ay: rp.channels ? CY + Math.sign(m.ay(p) - CY || 1) * 12 : clamp(m.ay(p) + (CY - m.ay(p)) * 0.4 + (r() - 0.5) * 8, 8, W - 8) };
      }
      if (p.run) {
        const age = m.clock - p.run.t0;
        if (age > 4.5 || bax < 30) p.run = null;
        else if (age < p.run.hold && !p.run.early) { ax = c.offL - onsideMargin(m, p); ay = p.run.ay; urg = 0.7; p.run.go = false; }
        else if (p.run.bend && !p.run.early && owner && m.ball.owner === owner) {
          // a well-timed runner bends his run along the line until the pass is played, then goes (poor timers run straight through)
          ax = c.offL - 0.3; ay = p.run.ay; urg = 0.95; if (!p.run.go) { p.run.go = true; p.run.goT = m.clock; }
        } else { ax = Math.min(L - 6, c.offL + 14); ay = p.run.ay; urg = 1; if (!p.run.go) { p.run.go = true; p.run.goT = m.clock; } }
      }
    }
    // stay onside (non-runners)
    if (!(p.run && p.run.go)) ax = Math.min(ax, c.offL - onsideMargin(m, p));
    // support: nearest players offer a short option
    if (owner && !p.run && !boxSlots && nSupport < 3 && hyp(p.x - owner.x, p.y - owner.y) < 20) {
      nSupport++;
      const best = supportSpot(m, p, owner, ax, ay);
      if (best) { ax = best[0]; ay = best[1]; urg = Math.max(urg, 0.65); }
    }
    if (!(p.run && p.run.go)) {
      const j = famJitter(m, p, p.famD?.ip, FAM_JIT); if (j && !p.ovl) { ax += j.dx; ay += j.dy; }
      ax = Math.min(ax, c.offL - onsideMargin(m, p)); if (m.ax(p) > c.offL - 0.3 && r() < 0.35 + 0.6 * offTiming(p)) urg = Math.max(urg, 0.95);
    }
    setT(m, p, clamp(ax, 3, L - 3), clamp(ay, 1.5, W - 1.5), urg);
  }
}

/** Box positions for a crossing situation (team frame). */
function boxTargets(bay, P) {
  const near = bay < CY ? -1 : 1;
  const list = [[L - 6, CY + near * 2.5], [L - 7, CY - near * 4.5], [L - 11, CY], [L - 9, CY - near * 9], [L - 17, CY + near * 2]];
  void P; return list;
}

/** Search for an open spot near the shape position offering a passing lane. */
function supportSpot(m, p, owner, ax, ay) {
  const O = m.teams[1 - p.side].xi;
  const oa = owner.fx, oy = owner.fy;
  let best = null, bv = -1e9;
  const cands = [[ax, ay], [ax + 5, ay], [ax - 5, ay], [ax, ay + 6], [ax, ay - 6], [ax + 4, ay + 4], [ax + 4, ay - 4]];
  for (const [cx, cy] of cands) {
    let lane = 9, near = 15;
    for (const d of O) {
      if (d.off) continue;
      const dx = L - d.fx, dy = W - d.fy;
      const [s, t] = segDist(dx, dy, oa, oy, cx, cy); if (t > 0 && t < 1 && s < lane) lane = s;
      const dd = hyp(dx - cx, dy - cy); if (dd < near) near = dd;
    }
    const dist = hyp(cx - oa, cy - oy);
    const v = Math.min(lane, 5) * 1.0 + Math.min(near, 8) * 0.5 + (cx - oa) * 0.12 - Math.abs(dist - 13) * 0.15 - hyp(cx - ax, cy - ay) * 0.15;
    if (v > bv) { bv = v; best = [cx, cy]; }
  }
  return best;
}

// ───────────────────────── out of possession ─────────────────────────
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
  let line = P.lineX + (T.shout === 'tighten' ? -4 : 0) + 4 * (T.urgency || 0) + squeeze * 0.6;
  if (bd > 60) line += (bd - 60) * 0.25;
  if (free && !P.trap && bd < 80) line += P.dropFree ?? -4; // drop off an unpressured passer (step-up setting)
  if (backward && bd > 35) line += P.stepBack ?? 1.5;
  // offside trap: the back line steps up together as the passer looks up; how well depends on the defenders' positioning/teamwork
  if (P.trap && carrier && bd > 28) {
    let cs = 0, cn = 0; for (const q of T.xi) if (!q.off && (q.sd.g === 'CB' || q.sd.g === 'FB' || q.sd.g === 'WB')) { cs += 0.4 * q.e.pos + 0.3 * q.e.tea + 0.3 * q.e.dec; cn++; }
    line += (3 + 5 * (cn ? cs / cn : 0.5)) * (1 - FAM_TRAP * (T.famD?.line || 0));
  }
  line = Math.max(line, P.lineMin);
  // never stand upfield of the ball when it is near our goal (wide balls: hold the six-yard line)
  line = clamp(Math.min(line, Math.abs(by - CY) > 18 ? Math.max(bd - 6, 6) : bd - 6), 3, 52);
  // compactness: the block shrinks as the ball gets closer to our goal
  const depth = clamp(bd * 0.62 + 6, 15, 34);
  const front = clamp(Math.min(P.frontX + squeeze, line + depth), line + 12, 80);
  const halfW = 34 * P.dwidth;
  const shift = clamp((by - CY) * 0.5, -13, 13);
  // pressing decisions
  // pressing trigger: an opponent recycling the ball deep for a long time draws the block up
  const oi = carrier && P.opp ? (P.opp[carrier.sd?.slot] || P.opp[carrier.sd?.g]) : null; // opposition instructions on this carrier
  let engage = cpress || bd < P.engageX + (oStall > stallT ? clamp((oStall - stallT) * 2, 0, 30) : 0) + (backward ? 6 * (P.trigPress ?? 0) + 4 : 0) || bd < 28;
  if (oi && oi.press > 0) engage = true; else if (oi && oi.press < 0 && bd > 28) engage = false;
  const xi = T.xi.filter((p) => !p.off);
  const bx = m.ball.x, byA = m.ball.y;
  const nearest = xi.filter((p) => !p.isGK); for (const p of nearest) p._bd = hyp(p.x - bx, p.y - byA); nearest.sort((a, b) => a._bd - b._bd);
  let nPress = engage ? (cpress ? 3 : P.pressers + (T.shout === 'press' ? 1 : 0) + (squeeze > 8 ? 1 : 0) + (backward && (P.trigPress ?? 0) > 0 ? 1 : 0)) : 1;
  if (oi && oi.press < 0 && bd > 28) nPress = 0;
  const collapse = carrier && bd < m.kCollapse && Math.abs(by - CY) < 22; // near our box: two players close the ball down
  if (collapse) nPress = Math.max(nPress, 2);
  const pressers = new Set();
  let primary = null;
  for (const p of nearest) { if (pressers.size >= nPress) break; if (p.sd.g === 'CB' && bd > 30 && pressers.size > 0) continue; if (!primary) primary = p; pressers.add(p); }
  // secondary pressers do not double-team: they cut the passing lane to the carrier's nearest options (cover shadow)
  const lanes = [];
  if (carrier && pressers.size > 1 && !collapse) {
    const ca = L - carrier.fx, cy = W - carrier.fy;
    const opts = [];
    for (const q of O.xi) { if (q.off || q === carrier || q.isGK) continue; const qa = L - q.fx, qy = W - q.fy; const dd = hyp(qa - ca, qy - cy); if (dd < 28) opts.push([dd - (ca - qa) * 0.15, qa, qy]); }
    opts.sort((a, b) => a[0] - b[0]);
    for (const o of opts) lanes.push([ca + (o[1] - ca) * 0.7, cy + (o[2] - cy) * 0.7]);
  }
  let laneI = 0;
  for (const p of T.xi) p.press = false;
  // box danger: when the ball is in our final third, every attacker in/near the box gets a marker
  const boxMark = new Map();
  if (bd < 38) {
    const threats = [];
    for (const q of O.xi) { if (q.off || q.isGK || q === carrier) continue; const qa = L - q.fx, qy = W - q.fy; if (qa < 22 && Math.abs(qy - CY) < 22) threats.push([q, qa, qy]); }
    threats.sort((a, b) => a[1] - b[1]);
    const free = xi.filter((p) => !p.isGK && !pressers.has(p) && ['CB', 'FB', 'WB', 'DM', 'CM', 'WM'].includes(p.sd.g));
    for (const [q, qa, qy] of threats) {
      let best = null, bdd = 1e9;
      for (const p of free) { if (boxMark.has(p)) continue; const dd = hyp(p.fx - qa, p.fy - qy) + (p.sd.g === 'CB' ? -3 : 0); if (dd < bdd) { bdd = dd; best = p; } }
      if (best) boxMark.set(best, [qa, qy]);
    }
  }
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
  for (const p of xi) {
    if (m.ball.flight && m.ball.flight.res && m.ball.flight.res.inter === p) continue;
    if (p.isGK) { gkPos(m, p, c, line); continue; }
    const sd = p.sd, rp = p.rp;
    // out of possession the midfield band drops in front of the back line (two compact banks; no hole between the lines)
    const dD = sd.d >= 0.4 && sd.d < 0.65 ? 0.33 + (sd.d - 0.4) * 0.6 : sd.d;
    let ax = line + Math.max(0, dD) * (front - line);
    let ay = CY + sd.l * halfW + shift;
    let urg = 0.55;
    // an unfamiliar back line does not step as one: each defender's line offset wanders a little (redrawn every 3 s)
    if (dD <= 0.15 && (T.famD?.line || p.famD?.oop)) { const j = famJitter(m, p, 0.5 * (T.famD?.line || 0) + 0.5 * (p.famD?.oop || 0), FAM_LINE); if (j) { ax += j.dx; ay += 0.4 * j.dy; } }
    else if (p.famD?.oop) { const j = famJitter(m, p, p.famD.oop, FAM_LINE * 0.8); if (j) { ax += j.dx; ay += j.dy; } }
    if (banned.has(p)) {
      const q = banned.get(p); const qa = L - q.fx, qy = W - q.fy;
      setT(m, p, clamp(qa + 1.5, 1, L - 1), clamp(qy, 1.2, W - 1.2), 0.95); continue;
    }
    if (pressers.has(p) && carrier && p !== primary && lanes.length > laneI) {
      const [lx, ly] = lanes[laneI++];
      ax = lx; ay = ly; urg = engage ? 0.9 : 0.7; p.press = false;
    } else if (pressers.has(p) && carrier) {
      p.press = true;
      const ca = L - carrier.fx, cy = W - carrier.fy;
      // close down from the goal side
      const gx = 0, gy = CY; let dx = gx - ca, dy = gy - cy; let dn = hyp(dx, dy) || 1;
      const dist = (bd < 30 ? 1.8 : engage ? P.pressDist * (rp.press >= 1.3 ? 0.8 : 1) * (squeeze > 8 ? 0.6 : 1) : 4.5) * (1 + FAM_PDIST * (p.famD?.press || 0));
      // show outside / inside: the presser stays goal-side (an earlier version rotated his approach and opened the
      // straight route to goal: +1.2 xGA); the steer is in the carrier's options (decide: carries the blocked way are riskier)
      ax = ca + dx / dn * dist; ay = cy + dy / dn * dist;
      urg = (engage ? 0.95 : 0.7) * (1 - FAM_PURG * (p.famD?.press || 0));
      p.press = engage;
    } else if (pressers.has(p) && !carrier && m.phase === 'play') { // ball loose / in flight: go for it
      ax = bd; ay = by; urg = 1;
    } else if (boxMark.has(p)) {
      const [qa, qy] = boxMark.get(p);
      // tight, goal-side and slightly ball-side
      const gx = -qa, gy = CY - qy; const gn = hyp(gx, gy) || 1;
      // late in the game tired / less focused markers leave more room (concentration and condition)
      const slack = 1.1 + (m.period === 2 ? clamp((m.clock - 4200) / 1200, 0, 1) : m.period >= 3 ? 1 : 0) * (2.2 - 1.2 * p.e.con) * (1.3 - clamp(p.cond / 100, 0, 1));
      ax = qa + gx / gn * slack + (bd - qa) * 0.04; ay = qy + gy / gn * slack + (by - qy) * 0.05;
      urg = 1;
    } else {
      // marking: goal-side of nearest dangerous opponent in my zone
      let tgt = null, td = P.man || rp.tight ? 13 : 11;
      if ((P.man || rp.markPos) && p.mark && !p.mark.off) tgt = p.mark;
      else for (const q of O.xi) {
        if (q.off || q.isGK) continue;
        const qa = L - q.fx, qy = W - q.fy;
        const dd = hyp(qa - ax, qy - ay); if (dd < td) { td = dd; tgt = q; }
      }
      if (tgt) {
        const qa = L - tgt.fx, qy = W - tgt.fy;
        const danger = qa < 22 && Math.abs(qy - CY) < 20;
        const oiT = P.opp && (P.opp[tgt.sd?.slot] || P.opp[tgt.sd?.g]);
        const w = (rp.markPos && p.mark === tgt ? 0.85 : P.man && p.mark === tgt ? 0.72 : rp.tight || (oiT && oiT.tight) ? 0.75 : danger ? 0.7 : 0.45) * (0.55 + 0.45 * clamp((p.cond - 40) / 50, 0, 1)); // tired legs lose their man
        const gs = 1.6; const dx = -qa, dy = CY - qy; const dn = hyp(dx, dy) || 1;
        ax = ax * (1 - w) + (qa + dx / dn * gs) * w; ay = ay * (1 - w) + (qy + dy / dn * gs) * w;
      }
      // track runners in behind
      for (const q of runners) {
        const qa = L - q.fx, qy = W - q.fy;
        if (rp.track > 0.4 && hyp(qa - ax, qy - ay) < 12 && (sd.g === 'CB' || sd.g === 'FB' || sd.g === 'WB' || sd.g === 'DM')) {
          const lag = (1 - p.e.ant) * 2.5; ax = qa - 1 - lag * 0.3 + q.vx * 0; ay = qy; urg = 1; break;
        }
      }
      // forwards with little defensive work stay up for the counter
      // (only one stays up; a strike partner drops into the space in front of the midfield)
      if (sd.g === 'ST' && !engage) {
        if (rp.track < 0.3 && !stayUp) { stayUp = p; ax = Math.max(ax, Math.min(front, 60)); }
        else if (stayUp && stayUp !== p) { ax = Math.min(ax, line + 0.72 * (front - line)); ay = CY + (ay - CY) * 0.5; }
      }
      urg = Math.max(urg, clamp(hyp(m.ax(p) - ax, m.ay(p) - ay) / 10, 0.4, 1));
    }
    // goal-side recovery: if I'm upfield of the ball, sprint back
    const meOwn = m.ax(p);
    if (meOwn > bd + 3 && ax < meOwn) urg = Math.max(urg, 0.9);
    // late in the game tired, low-work-rate outfielders jog back instead of sprinting (space opens after 75')
    if (sd.g !== 'CB' && sd.g !== 'FB' && m.clock > 4200) {
      const tired = (m.period === 2 ? clamp((m.clock - 4200) / 1200, 0, 1) : 1) * clamp((78 - p.cond) / 38, 0, 1) * (1.25 - 0.5 * p.e.wor) * m.kLateRec;
      if (tired > 0) urg *= 1 - clamp(tired, 0, 0.6);
    }
    // set target: convert our-frame (own goal at 0) to attacking frame (ax' = L - ax)
    setT(m, p, clamp(ax, 1, L - 1), clamp(ay, 1.2, W - 1.2), urg);
  }
}

function gkPos(m, p, c, line) {
  const bd = c.bax, by = c.bay; // our frame (0 = our goal)
  const dx = bd, dy = by - CY; const dn = hyp(dx, dy) || 1;
  let depth = clamp(1 + dn * 0.06, 1, 5);
  if (p.rp.keeper && bd > 45) depth = clamp(line - 14, 4, 18);
  else if (bd > 60) depth = clamp(line - 18, 3, 12);
  const ax = clamp(dx / dn * depth, 0.5, 30), ay = CY + dy / dn * Math.min(depth, 4);
  // sweep: through ball beyond the line
  const fl = m.ball.flight;
  if (fl && fl.by && fl.by.side !== p.side && fl.kind === 'pass') {
    const [tOwn, tyOwn] = m.tf(p.side, fl.to.x, fl.to.y);
    if (tOwn < 26 && Math.abs(tyOwn - CY) < 22 && tOwn < line - 3) {
      const reach = hyp(tOwn - ax, tyOwn - ay) / p.vmax; const left = fl.T - fl.t;
      if (reach < left + 0.4 * (p.rp.keeper ? 1.5 : 1) * (0.5 + p.e.ecc + p.e.one * 0.5)) { setT(m, p, tOwn, tyOwn, 1); p.sweep = true; return; }
    }
  }
  p.sweep = false;
  setT(m, p, ax, ay, 0.6);
}

// ───────────────────────── on-ball decisions ─────────────────────────
/**
 * Decide and execute an action for the ball carrier.
 * @param {any} m match
 * @param {any} p carrier
 * @param {{restart?:any, gkHands?:boolean, short?:boolean}} [o]
 */
export function decide(m, p, o = {}) {
  const r = m.rng; const T = p.T, P = T.P;
  const ax = m.ax(p), ay = m.ay(p);
  const press = m.pressureOn(p);
  const rs = o.restart;
  const opts = [];
  const lc = (pa, py) => P.loseCost * (0.012 + 0.85 * xT(L - pa, W - py)); // our turnover → their chance from there
  const open = (x, y, side) => { let nd = 30; for (const d of m.teams[1 - side].xi) { if (d.off) continue; const dd = hyp(d.x - x, d.y - y); if (dd < nd) nd = dd; } return nd; };
  const myOpen = clamp(press / 7, 0, 1);
  const V0 = xT(ax, ay) * (0.6 + 0.4 * myOpen);
  const counter = T.counterUntil > m.clock;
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
  // ─ shooting
  if (!rs || restartType === 'fk') {
    const d = goalDist(ax, ay);
    if (d < 36 && ax > 70) {
      let xg = xgBase(ax, ay, false) * (press < 0.8 ? 0.5 : press < 1.6 ? 0.65 : press < 2.6 ? 0.8 : press < 4 ? 0.92 : 1);
      // blockers in the cone (perceived)
      let nb = 0; for (const dd of m.teams[1 - p.side].xi) { if (dd.off || dd.isGK) continue; const [bx, by] = m.tf(p.side, dd.x, dd.y); if (bx <= ax) continue; const [s] = segDist(bx, by, ax, ay, L, CY); if (s < 1.2 + 3.66 * (bx - ax) / (L - ax)) nb++; }
      const xgEff = xg * Math.pow(0.85, nb);
      let mul = m.kShot * p.rp.shoot * P.shoot * (T.shout === 'attack' ? 1.1 : 1);
      if (d > 20) mul *= 0.75 * p.rp.long * (0.55 + 0.9 * p.e.lon) * (press < 3 ? 0.8 : 1.15) * (P.longShot ?? 1) * (p.rp.flair ? 1.3 : 1);
      else mul *= 0.75 + 0.5 * p.e.fin;
      // long-range shooting: a real option when the box is crowded (players do shoot from 20-28 m)
      const longBonus = d > 17 && d < 30 && Math.abs(ay - CY) < 16 ? 0.017 * p.rp.long * (0.4 + 1.2 * p.e.lon) * P.shoot * (nb <= 1 ? 1.3 : 1) * (P.longShot ?? 1) * (p.rp.flair ? 1.25 : 1) : 0;
      const v = xgEff * mul * 1.0 + longBonus - (1 - xgEff) * (d > 17 ? 0.007 : m.kShotPen * (P.boxPatience ?? 1) * (nb >= 2 ? 1.3 : 1)); // low-value blocked-lane shots inside the box are worked rather than snatched
      opts.push({ k: 'shoot', v: v + (d < 9 ? 0.05 : 0) });
    }
  }
  // ─ passing
  const mates = T.xi;
  const visP = 0.35 + 0.65 * Math.max(p.e.vis, p.rp.playmaker * 0.8);
  for (const q of mates) {
    if (q === p || q.off) continue;
    if (q.isGK && (ax > 45 || press > 4 || throwIn)) continue;
    if (o.gkHands && open(q.x, q.y, p.side) < 7 && hyp(q.x - p.x, q.y - p.y) < 40) continue; // keeper won't throw to a marked man
    // players see (most) offside positions; poor vision/decisions sometimes miss it
    if (!throwIn && !gkRestart && restartType !== 'corner' && m.isOffside(q, p) && r() < (q.run && q.run.go ? 0.3 : 0.65) + 0.3 * Math.max(p.e.dec, p.e.vis)) continue; // a runner on the move is hard to judge
    const variants = [];
    const lead = P.lead ?? 0.55; // to feet vs into space
    variants.push([q.x + q.vx * lead, q.y + q.vy * lead, false]);
    if (q.run && q.run.go) { const [qa, qy] = m.tf(p.side, q.x, q.y); const [tx, ty] = m.tf(p.side, Math.min(L - 4, Math.max(qa + 7, m.offLine(p.side) + 6)), qy); variants.push([tx, ty, true]); }
    for (const [tx0, ty0, thr] of variants) {
      const tx = clamp(tx0, 1, L - 1), ty = clamp(ty0, 1, W - 1);
      const d = hyp(tx - p.x, ty - p.y);
      if (d < 4) continue;
      const maxD = throwIn ? (p.src.traits.has('longthrow') ? 32 : 22) : 75;
      if (d > maxD) continue;
      if ((d > 28 || thr) && r() > visP) continue;
      const [ta, tyy] = m.tf(p.side, tx, ty);
      const lofted = !throwIn && (d > 34 || (d > 18 && laneBlocked(m, p, tx, ty)));
      const ps = passProb(m, p, q, tx, ty, d, lofted, thr, press, throwIn);
      if (ps < 0.08) continue;
      const qOpen = open(tx, ty, p.side);
      let vrec = xT(ta, tyy) * (0.55 + 0.45 * clamp(qOpen / 7, 0, 1));
      if (thr) vrec *= 1.25 * (P.thrMul ?? 1);
      if (q.isGK) vrec *= 0.5;
      // the loss point is about where defenders sit along the lane
      const la = (ax + ta) / 2, ly = (ay + tyy) / 2;
      let v = ps * vrec - (1 - ps) * lc(la, ly);
      const fwd = ta - ax;
      // style: directness, tempo, risk, counters
      v += P.longBias * 0.004 * (d > 26 ? 1 : 0) * (fwd > 0 ? 1 : 0) + P.shortBias * 0.003 * (d > 26 ? 1 : 0);
      if (fwd > 8) v += 0.004 * (T.urgency || 0) + 0.018 * (P.risk - 1) * (P.risk < 1 ? 0.35 : 1) * (thr ? 1.5 : 1) * p.rp.risk + (counter ? 0.004 : 0) + stallBonus;
      // a deep block has few bodies ahead of the ball: once the first counter window is gone it looks for the outlet ball rather than recycling
      if (P.lineX < 30 && ax < 55 && fwd > 18) v += 0.002 + clamp(stall - 3, 0, 10) * 0.0006;
      if (fwd < -5 && press > 4) v -= 0.0015;
      if (gkRestart && P.playOut) v += d < 30 ? 0.006 : -0.004;
      if (gkRestart && !P.playOut && d > 35) v += P.gkLong ? 0.008 : 0.003;
      // distribution target from the keeper / back line
      if ((gkRestart || (ax < 40 && (p.sd.g === 'CB' || p.isGK))) && P.distTo && P.distTo !== 'mixed') {
        const g = q.sd.g; const hit = P.distTo === 'cbs' ? g === 'CB' : P.distTo === 'fbs' ? g === 'FB' || g === 'WB' : P.distTo === 'playmaker' ? q.rp.playmaker >= 0.5 : (q.rp.hold > 0 || q.rp.aerial > 0 || g === 'ST');
        if (hit) v += 0.005;
      }
      // team-mates look for the playmaker; attacking focus pulls the ball to one side or the centre
      if (q.rp.playmaker > 0 && !gkRestart) v += 0.0012 * q.rp.playmaker;
      if (P.focus === 'left' || P.focus === 'right') { if (Math.sign(tyy - CY) === (P.focus === 'left' ? -1 : 1) && Math.abs(tyy - CY) > 12) v += 0.0012; }
      else if (P.focus === 'centre' && Math.abs(tyy - CY) < 12 && fwd > 0) v += 0.0012;
      const kind = throwIn ? 'throw' : thr ? 'through' : lofted ? (Math.abs(tyy - ay) > 30 ? 'switch' : 'long') : fwd < -3 ? 'back' : 'short';
      opts.push({ k: 'pass', v, to: q, x: tx, y: ty, lofted, kind, ps, gk: gkRestart, noOff: throwIn || gkRestart || restartType === 'corner' });
    }
  }
  if (throwIn && !opts.length) { // never stuck: throw down the line
    const [tx, ty] = m.tf(p.side, clamp(ax + 14, 2, L - 2), ay < CY ? 4 : W - 4);
    opts.push({ k: 'pass', v: 0, to: null, x: tx, y: ty, lofted: false, kind: 'throw', ps: 0.4, noOff: true });
  }
  // ─ open-play only: dribble, cross, clear, hold
  if (!rs && !o.gkHands) {
    // carries / take-ons
    const dirs = [[1, 0], [0.8, ay < CY ? 0.6 : -0.6], [0.75, ay < CY ? -0.65 : 0.65]];
    if (p.rp.inside && ax > 55) dirs.push([0.6, (CY - ay) > 0 ? 0.8 : -0.8]);
    const dribMul = p.rp.dribble * P.dribble * (P.flairMul ?? 1);
    // traffic around the carrier: each close defender makes any carry riskier
    let traffic = 1; for (const d of m.teams[1 - p.side].xi) { if (d.off || d.beaten > 0 || d.isGK) continue; const dz = hyp(d.x - p.x, d.y - p.y); if (dz < 3.2) traffic *= 0.8 + 0.05 * dz; }
    for (const [dx, dy] of dirs) {
      const len = press < 2.5 ? 5 : 8;
      const na = clamp(ax + dx * len, 1, L - 2), ny = clamp(ay + dy * len, 2, W - 2);
      const [nx, nyA] = m.tf(p.side, na, ny);
      // defender in path?
      let def = null, dd = 99;
      for (const d of m.teams[1 - p.side].xi) { if (d.off || d.isGK) continue; const [s, t] = segDist(d.x, d.y, p.x, p.y, nx, nyA); if (t > 0 && s < 2.2) { const dz = hyp(d.x - p.x, d.y - p.y); if (dz < dd) { dd = dz; def = d; } } }
      let pk;
      if (def) { const att = 0.45 * p.e.dri + 0.2 * p.e.agi + 0.15 * p.e.acc + 0.1 * p.e.fla + 0.1 * p.e.bal; const dv = 0.45 * def.e.tck + 0.2 * def.e.ant + 0.2 * def.e.pos + 0.15 * def.e.acc; pk = clamp(0.38 + (att - dv) * 1.3 + (def.beaten > 0 ? 0.35 : 0), 0.12, 0.9); }
      else pk = 0.97 - 0.1 * clamp((3 - press) / 3, 0, 1);
      // defenders converging on the end point
      for (const d of m.teams[1 - p.side].xi) { if (d.off || d === def || d.beaten > 0) continue; const dz = hyp(d.x - nx, d.y - nyA); if (dz < 3.5) pk *= 0.72 + 0.08 * dz; }
      pk *= traffic;
      // the defence shows us outside / inside: carries the other way run into the presser's body
      if (OP.force !== 'mixed' && OP.force && press < 4) { const inward = Math.abs(ny - CY) < Math.abs(ay - CY) - 0.5, outward = Math.abs(ny - CY) > Math.abs(ay - CY) + 0.5; if ((OP.force === 'outside' && inward) || (OP.force === 'inside' && outward)) pk *= 0.85; else if ((OP.force === 'outside' && outward) || (OP.force === 'inside' && inward)) pk = Math.min(0.97, pk * 1.03); }
      const nOpen = open(nx, nyA, p.side);
      const vrec = xT(na, ny) * (0.55 + 0.45 * clamp(nOpen / 7, 0, 1));
      let v = pk * vrec - (1 - pk) * lc(ax, ay);
      v *= 1; v += (dribMul - 1) * 0.006 + (def ? (p.e.dri - 0.6) * 0.01 : 0);
      if (counter && !def) v += 0.004;
      opts.push({ k: 'carry', v, x: nx, y: nyA, def, len, fast: !def && press > 5 });
    }
    // crossing
    if (ax > (P.crossX ?? 68) && Math.abs(ay - CY) > 12) {
      const inBox = countBox(m, p.side);
      if (inBox.att > 0) {
        const share = inBox.att / (inBox.att + inBox.def * 0.9 + 0.8);
        const focusMul = P.focus === 'centre' ? 0.8 : (P.focus === 'left' && ay < CY) || (P.focus === 'right' && ay > CY) ? 1.15 : 1;
        const crossMul = p.rp.cross * P.cross * (0.6 + 0.6 * p.e.cro) * focusMul * (ax < 68 ? 0.85 : 1);
        const types = P.crossType === 'low' ? ['low', 'cutback'] : P.crossType === 'high' ? ['high'] : P.crossType === 'whipped' ? ['whip', 'cutback'] : ['high', 'low', 'cutback'];
        for (const k of types) {
          if (k === 'cutback' && ax < L - 14) continue;
          const v = share * (k === 'high' ? 0.16 : k === 'whip' ? 0.15 : k === 'low' ? 0.105 : 0.095) * crossMul - 0.55 * lc(ax, ay) * 0.4;
          opts.push({ k: 'cross', v, kind: k });
        }
      }
    }
    // clearance in own third under pressure
    if (ax < 30 && press < 3) opts.push({ k: 'clear', v: 0.004 + (press < 1.5 ? 0.008 : 0) - (P.playOut ? 0.004 : 0) + (1 - p.e.cmp) * 0.004 });
    // hold / shield
    const keep = press > 3 ? 0.99 : clamp(0.55 + 0.25 * p.e.str + 0.2 * p.e.bal + 0.15 * p.e.tec - (3 - press) * 0.08, 0.3, 0.95);
    const holdT = T.P.waste && m.score[p.side] > m.score[1 - p.side] && m.clock > 4800 ? 0.0008 * T.P.waste : 0;
    opts.push({ k: 'hold', v: keep * V0 - (1 - keep) * lc(ax, ay) - 0.002 + (p.rp.hold ? 0.002 : 0) + holdT });
  }
  if (!opts.length) { // GK in hands with nobody: kick long
    const [tx, ty] = m.tf(p.side, 65, CY + (r() - 0.5) * 30);
    opts.push({ k: 'pass', v: 0, to: null, x: tx, y: ty, lofted: true, kind: 'long', ps: 0.5, gk: true, noOff: true });
  }
  // choose: softmax; better decision-makers pick the best more often
  const tau = TAU * (1.5 - p.e.dec) * (1 + 0.25 * clamp((3.6 - press) / 2.4, 0, 1)) * P.rush * (P.tauMul ?? 1) * (1 + FAM_TAU * (p.famD?.tempo || 0)); // fast tempo: hurried, noisier choices; expressive: freer
  let mx = -1e9; for (const op of opts) { op.v += r.gauss() * 0.0025 * (1.3 - p.e.dec) * (P.noiseMul ?? 1); if (op.v > mx) mx = op.v; }
  const w = opts.map((op) => Math.exp((op.v - mx) / tau));
  const ch = opts[r.wpick(w)];
  if (globalThis.__decLog) globalThis.__decLog(m, p, ch, opts, ax, ay, press);
  execute(m, p, ch, o);
}

function laneBlocked(m, p, tx, ty) {
  for (const d of m.teams[1 - p.side].xi) { if (d.off) continue; const [s, t] = segDist(d.x, d.y, p.x, p.y, tx, ty); if (t > 0.1 && t < 0.9 && s < 2) return true; }
  return false;
}

/** Estimated pass success probability. */
function passProb(m, p, q, tx, ty, d, lofted, thr, press, throwIn) {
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
  const sd = PASS_SD * (0.35 + d * (lofted ? 0.095 : 0.042)) * (1.45 - skill) * (1 + 0.5 * clamp((3.6 - press) / 2.4, 0, 1)) * p.T.P.passErr * (p.T.counterUntil > m.clock ? 1.15 : 1);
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
      if (tg.length && (ct === 'tm' || (!ct && r() < 0.45 + 0.5 * p.e.cro))) { aim = tg[r.wpick(tg.map((q) => (ch.kind === 'low' ? 0.5 + q.e.otb : m.aerialScore(q) * (ct === 'tm' ? 3 + 4 * (q.rp.aerial || 0) : 1)) + 0.3))]; const qa = m.ax(aim) + (m.dirOf(p.side) * aim.vx) * 0.7, qy = m.ay(aim) + m.dirOf(p.side) * aim.vy * 0.7; tx = clamp(qa + 0.5, L - 16, L - 2.5); ty = clamp(qy, CY - 12, CY + 12); }
      const [x, y] = m.tf(p.side, tx, ty);
      if (ch.kind === 'cutback') { const q = nearestMate(m, p, x, y); return m.doPass(p, { to: q, x, y, lofted: false, kind: 'cutback' }); }
      return m.doCross(p, { x, y, kind: ch.kind === 'low' ? 'low' : ch.kind === 'whip' ? 'whip' : 'high', to: aim });
    }
    case 'clear': {
      // clear long and wide: safety first (often into touch)
      const wide = r() < 0.5; const [x, y] = m.tf(p.side, 45 + r() * 35, wide ? (m.ay(p) < CY ? -2 + r() * 14 : W + 2 - r() * 14) : CY + (r() - 0.5) * 40);
      m.emit({ type: 'clearance', side: p.side, by: p.id, x: p.x, y: p.y }); p.st.clear++;
      const q = nearestMate(m, p, x, y);
      return m.doPass(p, { to: q, x, y, lofted: true, kind: 'clear', noOff: false });
    }
    case 'carry': {
      p.carry = { x: ch.x, y: ch.y, fast: ch.fast };
      p.decT = clamp((0.35 + 0.45 * r()) * p.T.P.hold, 0.3, 1.0);
      if (ch.def && hyp(ch.def.x - p.x, ch.def.y - p.y) < 3.2 && ch.def.beaten <= 0) takeOn(m, p, ch.def);
      return;
    }
    default: // hold
      p.carry = null; p.decT = clamp((0.3 + 0.4 * r()) * p.T.P.hold, 0.25, 0.9);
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

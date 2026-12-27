// Player brain: Yuka's Think / GoalEvaluator pattern around the engine's option scoring (brain.js decide()).
//  • On the ball, decide() still prices every option in possession-value (xG-scale) units. Each GoalEvaluator owns one
//    family (shoot, pass, through ball, cross, carry, dribble, hold-up, clear) and reports its best option as its
//    desirability; PlayerThink.arbitrate() is overridden: it keeps the calibrated softmax (temperature from decisions and
//    composure), adds commitment (the current goal is kept for a minimum time unless an option is clearly better) and
//    stores the chosen goal as Think's subgoal.
//  • One-step look-ahead: the best K pass options (K from vision) are re-valued by the receiver's best next action
//    (onward pass with its own safety, or a carry into space read from the pitch-control grid), depth 2, ≤ 40 nodes.
//  • Off the ball, an OffBallThink with support-run, run-in-behind, press, mark, cover, recover and hold-shape
//    evaluators gives each player an intent with commitment and a reaction delay. Shape targets stay the team brain's:
//    it reads the intent through runFactor() / pressWill() / supportCell(), it is never moved from here.
// Deterministic: Yuka's Think/Goal/GoalEvaluator use no clock or randomness; every draw comes from the match rng, and
// evaluators run in a fixed order.
import { Think, Goal, GoalEvaluator } from '../../vendor/yuka/yuka.module.js';
import { L, CY, clamp, hyp } from './geom.js';
import { pv } from './model.js';
import { ATTR } from './attr-model.js';
import { passSafety } from './pass-safety.js';
import { controlAt, lossDanger, bestSupportCell } from './pitch-control.js';

/** Tunables of the player brain (exposed for the calibration / balance labs). */
/** KEEPF: share of failed passes that stay ours (measured: off-target 36 %, deflected interceptions 34 %, heavy touch 79 %; weighted ≈ 0.4). */
// Calibrated against main (engine v4) over 200 matches: LA 0.3→0.2, KEEPF 0.4→0.5 (passes back to ~main), SHOT 0.85→0.7,
// PERCEIVE 1→0.6, BIASU 0.02→0.04 (take-ons back), THR 0.25→0.35, OFFS −0.22 (offsides 2.6→~3.5, toward real 3.5–4)
// v5 watch-review keys (oturum 5): BYL byline-carry price, CROWD ×crowd penalty, LAYOFF dead-end layoff, BYV byline-strip discount
// (carry / hold), HOLDL line-hold depth, WFSUP wide-carrier support, CBW wider cut-back window, CRX ×cross odds, PSM ×tempo price
// session 6: FREEC ×carry into free space (below x FREEX), DIRL direct side's risk appetite on the long ball, PSMS short-passing side's
// tempo price, LSB ×low-block long-shot bonus, CUTL lanes cut near our box only with the carrier this far off the centre line (m)
// session 8: COMFR / COMFP share of runs in behind / pressing a side drops at full comfort (T.comfort: 3+ goals up, engine COMF)
export const PB = { LA: 0.2, LA_NODES: 40, COMMIT: 1, DANGER: 1, PERCEIVE: 0.6, KEEPF: 0.35, SWITCH: 0.3, BIASU: 0.04, SHOT: 0.6, RUN: 1, OFFS: -0.09, THR: 0.35, STALL: 0.03, STALL_T: 1.5, LSP: 0.3, BYL: 0.004, CROWD: 2.5, LAYOFF: 0.001, BYV: 0.45, HOLDL: 14, WFSUP: 1, CBW: 0, CRX: 1.1, PSM: 2.4, FREEC: 8, DIRL: 1, LSB: 2, PSMS: 0.8, FREEX: 60, CUTL: 26, COMFR: 0.4, COMFP: 0.3 };
const PB0 = { ...PB };
let pbTuned = false;
/** Calibration hook: `tune.BRAIN` overrides PB for the next match (back to the defaults when a match comes without it). */
export function tunePB(t) {
  if (!t && !pbTuned) return;
  for (const k in PB) PB[k] = PB0[k];
  if (t) Object.assign(PB, t);
  pbTuned = !!t;
}

export const ON_BALL = ['shoot', 'pass', 'through', 'cross', 'carry', 'dribble', 'hold', 'clear'];
export const OFF_BALL = ['support', 'runBehind', 'press', 'mark', 'cover', 'recover', 'shape'];
/** Family of an option scored by decide(). */
export function famOf(op) {
  if (op.k === 'pass') return op.kind === 'through' ? 'through' : 'pass';
  if (op.k === 'carry') return op.def ? 'dribble' : 'carry';
  return op.k;
}

// ───────────── goals ─────────────
class ActionGoal extends Goal {
  constructor(owner, fam, t, op) { super(owner); this.fam = fam; this.t0 = t; this.op = op; }
  activate() { this.status = Goal.STATUS.ACTIVE; }
  execute() { /* the engine executes the action (brain.js execute); the goal records what he is committed to */ }
}

// ───────────── on-ball evaluators ─────────────
class FamilyEvaluator extends GoalEvaluator {
  constructor(fam, bias = 1) { super(bias); this.fam = fam; }
  /** best option of this family (xG units, × characterBias on its positive part); −∞ when he has none */
  calculateDesirability(host) {
    let b = -Infinity; for (const op of host.opts) if (famOf(op) === this.fam && op.v > b) b = op.v;
    return b + (this.characterBias - 1) * PB.BIASU * (host.m.kVU ?? 0.35);
  }
  setGoal(host) {
    // the same family chosen again continues the goal (its start time stays): commitment runs out after commitT instead of
    // renewing itself on every re-decision, and the time he has spent holding the ball keeps counting
    const cur = host.think.current(); const t0 = cur && cur.fam === this.fam ? cur.t0 : host.m.clock;
    host.think.clearSubgoals(); host.think.addSubgoal(new ActionGoal(host.p, this.fam, t0, host.chosen));
  }
}

/** Think with a softmax + commitment arbitration in place of Yuka's arg-max. */
class PlayerThink extends Think {
  constructor(p) { super(p); for (const f of ON_BALL) this.addEvaluator(new FamilyEvaluator(f, f === 'dribble' && p.e ? ATTR.dribbleBias(p.e) : 1)); }
  current() { return this.subgoals.length ? this.subgoals[0] : null; }
  /**
   * host = {m, p, opts, tau, r}. Applies characterBias and commitment to option values, picks by softmax, sets the goal.
   */
  arbitrate(host) {
    if (!host) return;
    const { m, p, opts, r } = host;
    const des = {}; for (const ev of this.evaluators) des[ev.fam] = ev.calculateDesirability(host);
    // commitment: the family he is executing keeps a bonus for commitT seconds (a dribble is not dropped for a pass
    // that is only marginally better), unless something clearly better (> hysteresis) has appeared
    const cur = this.current();
    // trapped (two or more opponents within 3.5 m): no commitment to keeping the ball, and holding costs from half a second on
    let n35 = 0; if (m.teams) for (const d of m.teams[1 - p.side].xi) if (!d.off && !d.isGK && Math.hypot(d.x - p.x, d.y - p.y) < 3.5) n35++;
    const trapped = n35 >= 2;
    if (!trapped && cur && PB.COMMIT > 0 && m.clock - cur.t0 < ATTR.commitT(p.e) && m.clock >= cur.t0) {
      const hy = ATTR.hysteresis(p.e) * PB.COMMIT;
      for (const op of opts) if (famOf(op) === cur.fam && (cur.fam === 'carry' || cur.fam === 'dribble' || cur.fam === 'hold')) op.v += hy * Math.abs(op.v) + 0.0004 * hy;
    }
    // characterBias (from attributes, e.g. a confident dribbler): additive in decision units so it also reaches options
    // whose value is negative (a take-on is usually priced below zero by its loss risk)
    const u = m.kVU ?? 0.35;
    for (const ev of this.evaluators) if (ev.characterBias !== 1) for (const op of opts) if (famOf(op) === ev.fam) op.v += (ev.characterBias - 1) * PB.BIASU * u;
    // standing on the ball: after STALL_T seconds of holding, every further second costs (a real player does not shield it
    // for eight seconds at the corner flag; he lays it off, crosses or takes the man on)
    if (cur && (cur.fam === 'hold' || (trapped && cur.fam === 'carry')) && PB.STALL > 0) { const over = m.clock - cur.t0 - (trapped ? 0.5 : PB.STALL_T); if (over > 0) for (const op of opts) if (op.k === cur.fam && !op.def) op.v -= PB.STALL * u * over; }
    let mx = -1e9; for (const op of opts) if (op.v > mx) mx = op.v;
    const w = opts.map((op) => Math.exp((op.v - mx) / host.tau));
    const ch = opts[r.wpick(w)];
    host.chosen = ch; host.des = des;
    for (const ev of this.evaluators) if (ev.fam === famOf(ch)) { ev.setGoal(host); break; }
    this.status = Goal.STATUS.ACTIVE;
    return ch;
  }
}

/** The player's Think (created on first use; not serialized: a resumed match rebuilds it empty). */
export function thinkOf(p) { return p._think || (p._think = new PlayerThink(p)); }

/** On-ball arbitration entry used by decide(). Mutates option values (commitment), returns the chosen option. */
export function chooseOnBall(m, p, opts, tau, r) {
  const th = thinkOf(p);
  const host = { m, p, opts, tau, r, think: th, chosen: null };
  return th.arbitrate(host);
}

// ───────────── look-ahead ─────────────
/** A stand-in for the receiver at the pass target (pass-safety reads x, y, e, T, side, weakPen, vx, vy). */
function proxy(q, x, y) { return { x, y, vx: 0, vy: 0, e: q.e, T: q.T, side: q.side, weakPen: 0, vmax: q.vmax, amax: q.amax, id: q.id }; }

/**
 * Re-value the best pass options by the receiver's best next action (depth 2, ≤ PB.LA_NODES nodes in all).
 * ctx: {V(a,y,open), open(x,y,side), lam, vOpp(a,y)}.
 * value = P(success) · max(V_receive, γ · V_next) − P(fail) · danger(loss point)   (danger already in op.v)
 */
export function lookAhead(m, p, opts, ctx) {
  if (!(PB.LA > 0)) return 0;
  const passes = opts.filter((op) => op.k === 'pass' && op.to && !op.to.isGK && op.ps > 0.25);
  if (!passes.length) return 0;
  passes.sort((a, b) => b.v - a.v);
  const K = Math.min(passes.length, ATTR.lookK(Math.max(p.e.vis, (p.rp.playmaker || 0) * 0.8)));
  const gamma = ATTR.lookGamma(p.e.vis);
  const per = Math.max(1, Math.floor((PB.LA_NODES - K) / K));
  let nodes = K;
  const O = m.teams[1 - p.side];
  for (let i = 0; i < K; i++) {
    const op = passes[i], q = op.to;
    const [ta, ty] = m.tf(p.side, op.x, op.y);
    const qOpen = ctx.open(op.x, op.y, p.side);
    const rx = proxy(q, op.x, op.y);
    // onward pass: team-mates ahead of the receiver, most threatening first
    const cand = [];
    for (const r2 of p.T.xi) {
      if (r2 === q || r2 === p || r2.off || r2.isGK) continue;
      const [ra, ry] = m.tf(p.side, r2.x, r2.y);
      if (ra < ta + 2 || hyp(r2.x - op.x, r2.y - op.y) > 40 || m.isOffside(r2, p)) continue;
      cand.push([r2, ra, ry, pv(ra, ry)]);
    }
    cand.sort((a, b) => b[3] - a[3]);
    let next = -1;
    for (let k = 0; k < cand.length && k < per && nodes < PB.LA_NODES; k++) {
      const [r2, ra, ry] = cand[k]; nodes++;
      const d2 = hyp(r2.x - op.x, r2.y - op.y); const lofted = d2 > 34;
      const s = passSafety(m, rx, r2, r2.x + r2.vx * 0.5, r2.y + r2.vy * 0.5, { lofted, press: qOpen, pace: 1 });
      const [ia, iy] = m.tf(p.side, s.ix, s.iy);
      const v2 = s.ps * ctx.V(ra, ry, ctx.open(r2.x, r2.y, p.side)) - (1 - s.ps) * (1 - PB.KEEPF) * ctx.lam * ctx.vOpp(ia, iy);
      if (v2 > next) next = v2;
    }
    // carry into the space in front of him (pitch control decides whether it is his)
    if (nodes < PB.LA_NODES) {
      nodes++;
      const ca = Math.min(L - 3, ta + 8), cy = ty + (CY - ty) * 0.15;
      const [wx, wy] = m.tf(p.side, ca, cy);
      const ctl = controlAt(m, p.side, wx, wy);
      const vc = ctl * ctx.V(ca, cy, Math.max(qOpen, 4)) - (1 - ctl) * ctx.lam * ctx.vOpp(ta, ty) * 0.6;
      if (vc > next) next = vc;
    }
    void O;
    const best = Math.max(op.vr, gamma * next);
    const gain = op.ps * (best - op.vr) * PB.LA;
    if (gain > 0) { op.v += gain; op.la = gain; }
  }
  return nodes;
}

/** Danger of losing the ball at world (x, y): decide()'s vOpp at that point, scaled by who controls the space there. */
export function dangerMul(m, side, x, y) {
  if (!(PB.DANGER > 0)) return 1;
  const ctl = controlAt(m, 1 - side, x, y); // opponent's control around the loss point
  return 1 + PB.DANGER * 0.4 * (ctl - 0.5);
}

// ───────────── off the ball ─────────────
class OffEvaluator extends GoalEvaluator {
  constructor(key, f) { super(1); this.key = key; this.f = f; }
  calculateDesirability(s) { return this.f(s) * this.characterBias; }
  setGoal(s) { const th = s.think; th.clearSubgoals(); th.addSubgoal(new ActionGoal(s.p, this.key, s.m.clock, null)); }
}
const OFF_EVALS = [
  // support: in possession, near the ball, space worth having around him
  ['support', (s) => (s.inPoss && !s.owner ? clamp(1 - s.dBall / 30, 0, 1) * (0.4 + 0.6 * s.ctl) * (0.6 + 0.4 * s.p.e.tea) : 0)],
  // run in behind: in possession, in the front line, space behind the defence, timing and pace
  ['runBehind', (s) => (s.inPoss && !s.owner && s.a > 45 ? clamp((s.a - 45) / 40, 0, 1) * s.behind * ATTR.runWill(s.p.e) * (0.6 + 0.4 * s.p.e.pac) * ((s.p.rp?.run || 0) > 0 ? 1.2 : 0.6) : 0)],
  // press: out of possession, close to the ball, willing and fit
  ['press', (s) => (!s.inPoss ? clamp(1 - s.dBall / 18, 0, 1) * ATTR.pressWill(s.p.e, s.p.cond) : 0)],
  // mark: out of possession, an opponent near him in our half
  ['mark', (s) => (!s.inPoss ? clamp(1 - s.dOpp / 8, 0, 1) * (0.5 + 0.5 * s.p.e.mar) * (s.a < 55 ? 1 : 0.5) : 0)],
  // cover: out of possession, goal-side space to protect behind the ball
  ['cover', (s) => (!s.inPoss ? clamp((s.ballA - s.a) / 25, 0, 1) * (0.5 + 0.5 * s.p.e.pos) * 0.8 : 0)],
  // recover: out of possession and caught upfield of the ball
  ['recover', (s) => (!s.inPoss ? clamp((s.a - s.ballA) / 20, 0, 1) * (0.6 + 0.4 * s.p.e.wor) : 0)],
  // hold the shape: the default
  ['shape', () => 0.25],
];
class OffBallThink extends Think {
  constructor(p) { super(p); for (const [k, f] of OFF_EVALS) this.addEvaluator(new OffEvaluator(k, f)); this.t = -9; }
  current() { return this.subgoals.length ? this.subgoals[0] : null; }
  arbitrate(s) {
    if (!s) return;
    const cur = this.current(); let best = null, bv = -1;
    for (const ev of this.evaluators) { // fixed order
      let v = ev.calculateDesirability(s);
      if (cur && cur.fam === ev.key && s.m.clock - cur.t0 < ATTR.commitT(s.p.e) * 1.6) v *= 1 + ATTR.hysteresis(s.p.e) * PB.COMMIT; // commitment
      if (v > bv) { bv = v; best = ev; }
    }
    if (!cur || cur.fam !== best.key) best.setGoal(s);
    this.status = Goal.STATUS.ACTIVE; this.v = bv;
  }
}

/**
 * Off-ball intent of p ({goal, t0, v}), re-thought every 0.2 s × his reaction delay (decisions, anticipation).
 * Cheap and lazy: computed when a reader asks, cached on the player.
 */
export function offBallIntent(m, p) {
  const th = p._offThink || (p._offThink = new OffBallThink(p));
  const every = 0.2 * ATTR.thinkDelay(p.e);
  if (m.clock - th.t < every && m.clock >= th.t && th.current()) { const c = th.current(); return { goal: c.fam, t0: c.t0, v: th.v }; }
  th.t = m.clock;
  const b = m.ball; const inPoss = m.poss === p.side; const owner = b.owner === p;
  const [a] = m.tf(p.side, p.x, p.y); const [ballA] = m.tf(p.side, b.x, b.y);
  let dOpp = 30; for (const o of m.teams[1 - p.side].xi) { if (o.off) continue; const dz = hyp(o.x - p.x, o.y - p.y); if (dz < dOpp) dOpp = dz; }
  // space behind the defensive line on his side of the pitch (our control of the cell 8 m past the line)
  let behind = 0;
  if (inPoss && a > 45) { const off = m.offLine(p.side); const [wx, wy] = m.tf(p.side, Math.min(L - 4, off + 8), m.tf(p.side, p.x, p.y)[1]); behind = controlAt(m, p.side, wx, wy); }
  const s = { m, p, think: th, inPoss, owner, a, ballA, dBall: hyp(b.x - p.x, b.y - p.y), dOpp, behind, ctl: controlAt(m, p.side, p.x, p.y) };
  th.arbitrate(s);
  const c = th.current(); return { goal: c.fam, t0: c.t0, v: th.v };
}

/**
 * Multiplier on the team brain's run-in-behind trigger for p (≈1 on average): his off-ball reading (otb, ant) and the
 * space behind the line now. A man whose intent is already a run in behind starts it sooner.
 */
export function runFactor(m, p) {
  const it = offBallIntent(m, p);
  const base = ATTR.runWill(p.e);
  return clamp(base * (it.goal === 'runBehind' ? 1.25 : 0.9), 0.5, 1.6) * PB.RUN * (1 - PB.COMFR * (p.T.comfort || 0));
}
/** Individual press willingness (work rate, stamina, condition): divides his distance when pressers are picked. */
export function pressWill(p) { return ATTR.pressWill(p.e, p.cond) * (1 - PB.COMFP * (p.T.comfort || 0)); }
/** Best open cell for a support run by p (pitch control × threat), for the team brain. */
export function supportCell(m, p, rad) { return bestSupportCell(m, p, rad); }
/** Opponent value of a ball lost at world (x, y), pitch-control aware (for readers outside decide()). */
export { lossDanger };
void pv;

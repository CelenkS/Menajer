/**
 * Player locomotion on Yuka (vendor/yuka, MIT): every player is a FootballerVehicle, a Yuka Vehicle whose update() is
 * overridden to add what a running footballer has and a steering vehicle has not:
 *   - acceleration, braking and lateral (cornering) limits from pace, acceleration and agility, applied as a friction
 *     ellipse around the current velocity: at speed a player curves (turn radius v² / a_lat) or brakes; he cannot
 *     reverse his velocity in one step;
 *   - a plant-and-turn: a cut of more than ~100° from a run is a hard brake, a short planted step (the turn), then
 *     the new run (the old model let a player stop and run back the other way within a few tenths of a second);
 *   - target hysteresis: small moves of the brain's spot (a few tenths of a metre when he is far from it) are not
 *     re-issued every tick, so a re-plan does not twitch his run.
 * Steering behaviours (Yuka): ArriveBehavior to the spot (slows down inside its radius instead of a dead zone),
 * OffsetPursuitBehavior when the brain's spot is an offset from a moving man (pressing the carrier, marking), and
 * SeparationBehavior from team-mates (a force, so the push is part of his velocity; the old position push was
 * not and read as a slide).
 *
 * Determinism: the engine calls update() itself, in its own fixed order, every 0.1 s tick. No EntityManager, Time,
 * Regulator, Wander, UUIDs or other Math.random paths of Yuka are used (tests/match-locomotor.test.mjs checks).
 * Pitch (x, y) maps to Yuka (x, 0, y); the engine's player object stays the source of truth (sync() before, write back after).
 * @module match/locomotor
 */
import { Vehicle, Vector3, ArriveBehavior, OffsetPursuitBehavior, SeparationBehavior } from '../../vendor/yuka/yuka.module.js';

const HALF_PI = Math.PI / 2;
/** Below this speed (m/s) the run has no direction yet: any way at full acceleration (a first step). */
const V_DIR = 1.2;
const F = new Vector3();

/**
 * Arrive with a gait: desired speed = min(maxSpeed, k·d + c), so the slowdown radius is (maxSpeed − c) / k. With c = 0
 * this is Yuka's ArriveBehavior (speed = d / deceleration, deceleration = 1 / k); c > 0 is the walked small
 * adjustment (a slow player stepping up a metre does not stop dead short of it). stop: stand (a settled player).
 */
class GaitArrive extends ArriveBehavior {
  constructor() { super(new Vector3(), 1 / 1.8, 0.05); this.k = 1.8; this.c = 0; this.stop = false; this.dReal = 0; }
  calculate(vehicle, force, delta) {
    if (this.stop) return force.set(-vehicle.velocity.x, 0, -vehicle.velocity.z);
    const dx = this.target.x - vehicle.position.x, dz = this.target.z - vehicle.position.z, d0 = Math.sqrt(dx * dx + dz * dz);
    // pace from the distance to the brain's spot (dReal), direction from the held / glided spot: a glided spot must not
    // make a sprint to a new job start as a stroll
    const d = Math.max(d0, this.dReal || 0);
    // braking-aware: never faster than he can still stop from in the distance left (√(2·b·d), b = 80% of his braking),
    // so a long run eases off in time instead of overshooting and coming back (a reversal)
    const vStop = Math.sqrt(2 * ARR_B * vehicle.brake * d);
    if (this.c === 0 && vStop >= this.k * d && d === d0) { this.deceleration = 1 / this.k; return super.calculate(vehicle, force, delta); }
    const s = d > this.tolerance && d0 > 1e-6 ? Math.min(vehicle.maxSpeed, this.k * d + this.c, vStop) / d0 : 0;
    return force.set(dx * s - vehicle.velocity.x, 0, dz * s - vehicle.velocity.z);
  }
}

/**
 * Yuka's OffsetPursuitBehavior with a prediction factor (as its PursuitBehavior has): the leader's velocity is scaled
 * before the look-ahead, so a presser leans toward where the carrier is going without reading his run perfectly (the
 * full look-ahead won the ball far too often: +12% tackles, −30% goals over 200 matches).
 */
class PredictedOffsetPursuit extends OffsetPursuitBehavior {
  constructor() {
    super(null, new Vector3()); this.predictionFactor = 1; const self = this;
    this._view = { velocity: new Vector3(), get worldMatrix() { return self._real.worldMatrix; }, getSpeed() { return self._real.getSpeed(); } };
    this._real = null;
  }
  calculate(vehicle, force, delta) {
    const L = this.leader; this._real = L; this._view.velocity.copy(L.velocity).multiplyScalar(this.predictionFactor);
    this.leader = this._view; try { super.calculate(vehicle, force, delta); } finally { this.leader = L; }
    return force;
  }
}

export class FootballerVehicle extends Vehicle {
  /** @param {any} pl engine player */
  constructor(pl) {
    super();
    this.pl = pl;
    this.updateOrientation = false;   // the engine keeps the body facing (pl.face) itself, rate-limited
    this.mass = 0.1;                  // force = wanted change of velocity this tick → acceleration = force / one tick
    this.maxForce = 1e6;              // no budget truncation: our own limits below shape the acceleration
    this.arrive = new GaitArrive();
    this.pursuit = new PredictedOffsetPursuit(); this.pursuit.active = false;
    this.pursuit._arrive = new GaitArrive();   // the same braking-aware arrival as the plain arrive (Yuka's default: 1.5 s, a stroll)
    this.separation = new SeparationBehavior(); this.separation.weight = SEP_W;
    this.steering.add(this.arrive).add(this.pursuit).add(this.separation);
    // limits (m/s²), refreshed from the attributes by setLimits()
    this.acc = 4; this.brake = 6; this.lat = 6; this.vCap = 9;
    // plant-and-turn state
    this.cut = false; this.plantT = 0; this.gait = 0;
    // target hysteresis
    this.sx = null; this.sy = null; this.holdT = 0; this.free = false;
  }
  /** Pitch → Yuka state (the engine moves players outside locomotion too: kick-offs, restarts, substitutions). */
  sync() {
    const pl = this.pl; this.position.set(pl.x, 0, pl.y); this.velocity.set(pl.vx, 0, pl.vy);
    this.rotation.fromEuler(0, HALF_PI - pl.face, 0);   // Yuka forward is +Z: heading θ (pitch) → yaw π/2 − θ
    return this;
  }
  /**
   * Limits from the engine's effective attributes (fatigue included): acceleration as before (pl.amax), braking LOCO.BRAKE×,
   * cornering 4.5–8 m/s² by agility and balance, a hard cap a little over his top speed.
   */
  setLimits(icp, urgent) {
    const pl = this.pl, e = pl.e; const agi = e.agi ?? e.acc ?? 0.5, bal = e.bal ?? agi;
    this.acc = pl.amax * (icp ? 1.5 : 1);
    // an urgent job (a ball to reach, a man to stop) is an athletic cut: harder braking, a shorter planted step; a
    // positional shuffle turns at an easy pace
    this.urgent = !!urgent;
    this.brake = pl.amax * (urgent ? BRAKE_U : BRAKE) * (icp ? 1.3 : 1);
    this.lat = (LAT0 + LAT1 * (0.7 * agi + 0.3 * bal)) * (icp ? 1.3 : 1) * (pl.knock ? 0.9 : 1);
    this.vCap = pl.vmax * 1.15;
  }
  /**
   * The spot to steer to, with hysteresis: a new spot replaces the one held only when it moved more than h (urgent jobs
   * 0.25 m; else 0.35–1.2 m growing with the distance still to go) or the held one is older than 0.8 s.
   * @returns {boolean} whether the held spot changed
   */
  aim(tx, ty, urgent, exact) {
    if (this.sx == null || exact) { this.sx = tx; this.sy = ty; this.holdT = 0; return true; }
    const j = Math.hypot(tx - this.sx, ty - this.sy);
    const d = Math.hypot(tx - this.position.x, ty - this.position.z);
    const h = urgent ? 0.25 : Math.min(1.2, Math.max(0.35, 0.1 * d));
    if (j > h || (j > 0.02 && this.holdT >= 0.8)) {
      // a moved spot is glided to (at most GLIDE m/s, urgent jobs GLIDE_U) rather than jumped to: a re-plan moved the
      // spot 3–10 m in one tick when the ball reference moved (a pass in flight); a new job far away (> SNAP) still snaps
      const cap = (urgent ? GLIDE_U : GLIDE) * 0.1;
      if (j > cap && j < SNAP) { const k = cap / j; this.sx += (tx - this.sx) * k; this.sy += (ty - this.sy) * k; }
      else { this.sx = tx; this.sy = ty; }
      this.holdT = 0; return true;
    }
    this.holdT += 0.1; return false;
  }
  /**
   * One step (the engine's tick). Steering force → wanted acceleration, then shaped by the friction ellipse
   * (forward acc / brake along the run, cornering across it) and the plant-and-turn; integrated like Yuka's Vehicle.
   */
  update(delta) {
    this.steering.calculate(delta, F);
    let ax = F.x / this.mass, az = F.z / this.mass;
    const vx = this.velocity.x, vz = this.velocity.z, sp = Math.sqrt(vx * vx + vz * vz);
    // where the steering wants the velocity to be after this tick (the cut test reads its direction)
    const wx = vx + ax * delta, wz = vz + az * delta, ws = Math.sqrt(wx * wx + wz * wz);
    if (this.free) {   // v1-style step (calibration switch): isotropic, braking 1.6×
      const a = Math.sqrt(ax * ax + az * az), m = this.acc * (ws < sp ? 1.6 : 1); if (a > m) { ax *= m / a; az *= m / a; }
      this.cut = false; this.plantT = 0; this.gait = 0;
      this.velocity.x += ax * delta; this.velocity.z += az * delta; this.position.x += this.velocity.x * delta; this.position.z += this.velocity.z * delta; return this;
    }
    if (sp > CUT_V && ws > 0.5 && (wx * vx + wz * vz) / (ws * sp) < CUT_COS) this.cut = true;   // wants to go back the other way: brake for a cut
    if (this.cut) {
      if (sp < PLANT_V) { this.cut = false; this.plantT = (PLANT_T0 + PLANT_T1 * (1 - (this.pl.e.agi ?? 0.5))) * (this.urgent ? PLANT_U : 1); }
      else if (ws > 0.5 && (wx * vx + wz * vz) / (ws * sp) > 0.2) this.cut = false;   // the spot came back ahead of him: carry on
    }
    this.gait = this.plantT > 0 ? 2 : this.cut ? 1 : 0;
    if (this.cut && sp > 1e-6) {   // braking for the cut: straight along the run (a little lean, no curving off)
      const ux = vx / sp, uz = vz / sp; let al = ax * ux + az * uz; let ap = -ax * uz + az * ux;
      al = Math.max(-this.brake, Math.min(al, 0)); ap = Math.max(-0.35 * this.lat, Math.min(ap, 0.35 * this.lat));
      ax = al * ux - ap * uz; az = al * uz + ap * ux;
    } else if (sp > V_DIR) {
      const ux = vx / sp, uz = vz / sp; let al = ax * ux + az * uz, ap = -ax * uz + az * ux;
      const Lm = al >= 0 ? this.acc : this.brake;
      // cornering share grows from the first-step (any direction) to the full ellipse by 2.5 m/s
      const w = Math.min(1, (sp - V_DIR) / 1.3); const Pm = this.lat * w + Math.max(this.lat, this.acc) * (1 - w);
      const e = (al / Lm) * (al / Lm) + (ap / Pm) * (ap / Pm); if (e > 1) { const k = 1 / Math.sqrt(e); al *= k; ap *= k; }
      ax = al * ux - ap * uz; az = al * uz + ap * ux;
    } else { const a = Math.sqrt(ax * ax + az * az), m = Math.max(this.acc, this.brake * (ax * vx + az * vz < 0 ? 1 : 0)); if (a > m) { ax *= m / a; az *= m / a; } }
    if (this.plantT > 0) { this.plantT -= delta; const a = Math.sqrt(ax * ax + az * az), m = this.acc * PLANT_A; if (a > m) { ax *= m / a; az *= m / a; } }   // the planted step: the turn, little push yet
    this.velocity.x += ax * delta; this.velocity.z += az * delta;
    const s2 = this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z;
    if (s2 > this.vCap * this.vCap) this.velocity.multiplyScalar(this.vCap / Math.sqrt(s2));
    this.position.x += this.velocity.x * delta; this.position.z += this.velocity.z * delta;
    return this;
  }
}

/** Tunables (see tests/match-calibrate.mjs). BRAKE × amax: braking; LAT0 + LAT1·agility: cornering (m/s²). */
export const LOCO = { BRAKE: 1.0, LAT0: 4.5, LAT1: 3.5, SEP_W: 1.2, SEP_R: 1.5, CUT_V: 2.5, CUT_COS: -0.17, PLANT_V: 0.8, PLANT_T0: 0.2, PLANT_T1: 0.15, PLANT_A: 0.25, ARR_B: 0.8, GLIDE: 12, GLIDE_U: 25, SNAP: 14, PURSUE: 1, OWNER: 1, FACEPEN: 1, PREDICT: 0.25, RECV: 1, FREE_ALL: 0, HYST: 1, FACEV: 1, BRAKE_U: 1.0, PLANT_U: 1 };
let { BRAKE, LAT0, LAT1, SEP_W, CUT_V, CUT_COS, PLANT_V, PLANT_T0, PLANT_T1, PLANT_A, ARR_B, GLIDE, GLIDE_U, SNAP, PREDICT, BRAKE_U, PLANT_U } = LOCO;
/** Calibration scripts only: override the tunables (o.tune.LOCO). */
export function tuneLoco(o) {
  const t = { ...LOCO, ...(o || {}) }; ({ BRAKE, LAT0, LAT1, SEP_W, CUT_V, CUT_COS, PLANT_V, PLANT_T0, PLANT_T1, PLANT_A, ARR_B, GLIDE, GLIDE_U, SNAP, PREDICT, BRAKE_U, PLANT_U } = t); return t;
}

/** The player's vehicle (created on first use; not enumerable, so it never ends up in JSON or timer resets). */
export function vehicleOf(pl) {
  let v = pl.veh; if (v) return v;
  v = new FootballerVehicle(pl); Object.defineProperty(pl, 'veh', { value: v, writable: true, enumerable: false, configurable: true });
  return v;
}

/**
 * Point a vehicle's steering at the spot (gx, gy): plain arrive, or an offset pursuit of a moving man (leader) when the
 * spot is an offset from him; separation from the given team-mates. k, c: arrive gait (see GaitArrive), stop: stand.
 */
export function steer(v, gx, gy, o) {
  const A = v.arrive; A.k = o.k; A.c = o.c; A.stop = !!o.stop; A.dReal = o.dReal || 0; v.free = !!o.free;
  const L = o.leader ? o.leader.veh : null;
  if (L && !o.stop) {
    // the offset in the leader's own frame (Yuka's OffsetPursuit takes it there): his heading cancels out, what is kept
    // is the look-ahead (where he will be when we get there)
    const ox = gx - L.position.x, oz = gy - L.position.z; const ry = HALF_PI - o.leader.face, c = Math.cos(ry), s = Math.sin(ry);
    v.pursuit.leader = L; v.pursuit.predictionFactor = o.predict ?? PREDICT; v.pursuit.offset.set(c * ox - s * oz, 0, s * ox + c * oz); v.pursuit.active = true; A.active = false;
  } else { v.pursuit.active = false; v.pursuit.leader = null; A.active = true; A.target.set(gx, 0, gy); }
  const nb = v.neighbors; nb.length = 0;
  if (o.mates && SEP_W > 0) { const r2 = LOCO_SEP_R2; for (const q of o.mates) { if (q === v.pl || q.off) continue; const ex = q.x - v.pl.x, ey = q.y - v.pl.y; if (ex * ex + ey * ey < r2) nb.push(vehicleOf(q)); } }
  v.separation.weight = SEP_W; v.separation.active = nb.length > 0;
}
const LOCO_SEP_R2 = LOCO.SEP_R * LOCO.SEP_R;

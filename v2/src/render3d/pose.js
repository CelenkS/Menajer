/**
 * Procedural player animation (pure maths, no three.js). A pose is a small Float32Array of named channels (joint
 * angles in radians, a few root values in metres for a 1.80 m figure); render3d/body.js turns it into bone rotations.
 *
 *   const P = newPose();
 *   locomotion(P, phase, speed, { t });           // idle → walk → jog → run → sprint, phase from the odometer
 *   clipPose(P, 'shot', 0.55, { side: 'L' });     // one-shot clips from render/anim.js (contact at the clip's fraction)
 *   blendPose(out, a, b, w);
 *
 * Joint conventions (figure faces +Z, left = +X, up = +Y): leg/arm flexion positive forward, knee/elbow flexion
 * positive, abduction positive outward, lean positive forward, twist/roll/lat positive toward the figure's left.
 * Feet never slide: the thigh swing amplitude is derived from the stride length so the stance foot's speed matches the
 * ground speed at mid-stance, and the pelvis height comes from leg forward kinematics (the lower foot stays on the turf).
 * Pure functions, zero allocation; not shared between threads.
 * @module render3d/pose
 */

export const CH = { thL: 0, knL: 1, ftL: 2, abtL: 3, thR: 4, knR: 5, ftR: 6, abtR: 7, shL: 8, elL: 9, abL: 10, shR: 11, elR: 12, abR: 13,
  lean: 14, tw: 15, side: 16, hd: 17, hy: 18, pitch: 19, roll: 20, yaw: 21, fwd: 22, lat: 23, yA: 24, yw: 25, lift: 26, y: 27 };
export const NCH = 28;
/** Segment lengths (m) of the 1.80 m figure: thigh, shin, ankle-to-sole, hip joint below the pelvis bone. */
export const LEG = { LT: 0.44, LS: 0.43, AH: 0.08, HJ: 0.05 };
export const STAND_Y = LEG.HJ + LEG.LT + LEG.LS + LEG.AH;   // 1.0

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
/** angle wrapped to −π..π */
const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

/** @returns {Float32Array} */
export function newPose() { const P = new Float32Array(NCH); neutral(P); return P; }
/** Relaxed standing pose. */
export function neutral(P) {
  P.fill(0); P[CH.knL] = P[CH.knR] = 0.06; P[CH.thL] = P[CH.thR] = 0.03; P[CH.abL] = P[CH.abR] = 0.12; P[CH.elL] = P[CH.elR] = 0.18;
  P[CH.abtL] = P[CH.abtR] = 0.04; P[CH.lean] = 0.03; P[CH.y] = STAND_Y; return P;
}
/**
 * Stride (metres per full two-step cycle) at a ground speed (m/s). `dir` is the travel direction relative to the facing
 * (0 forward, π backward, ±π/2 sideways): back-pedals and side-shuffles take shorter, quicker steps. Pure.
 */
/** Dribbling steps are this much shorter (and quicker): callers advance the phase by odometer / (cycleLen · DRIB_K). */
export const DRIB_K = 0.88;
export function cycleLen(sp, dir = 0) {
  let c;
  if (sp <= 1.5) c = 0.55 + 0.55 * sp;   // slow walking: short, quick steps (a long slow step had to be shortened on the legs and slid)
  else if (sp <= 4) c = 1.375 + (sp - 1.5) * 0.5;
  else c = Math.min(4.0, 2.625 + (sp - 4) * 0.28);
  if (dir) { const cx = Math.cos(dir); c *= 1 - 0.42 * Math.abs(Math.sin(dir)) - 0.3 * Math.max(0, -cx); }
  return c;
}
/** Vertical drop hip joint → ankle for a thigh flexion th and knee flexion kn (sagittal plane). */
export const legDrop = (th, kn) => LEG.LT * Math.cos(th) + LEG.LS * Math.cos(th - kn);
/** Forward reach hip joint → ankle. */
export const legReach = (th, kn) => LEG.LT * Math.sin(th) + LEG.LS * Math.sin(th - kn);

/**
 * Pelvis height from the legs (the lower foot on the turf) unless the pose sets an explicit height (yw weight),
 * plus any lift. Writes P[CH.y]. Pure.
 */
export function settle(P) {
  const fk = LEG.HJ + Math.max(legDrop(P[CH.thL], P[CH.knL]) * Math.cos(P[CH.abtL]), legDrop(P[CH.thR], P[CH.knR]) * Math.cos(P[CH.abtR])) + LEG.AH;
  const w = clamp(P[CH.yw], 0, 1); P[CH.y] = fk + (P[CH.yA] - fk) * w + P[CH.lift]; return P;
}

// ---- two-bone leg IK (hip joint → ankle), results in module scratch (no allocation) ----
const LL = LEG.LT + LEG.LS; let ikTh = 0, ikKn = 0, ikAb = 0;
const HIP_X = 0.1;   // hip joints' half spacing (render3d/body.js HIPX)
/** Thigh flexion / knee flexion that put the ankle dx forward and dy below the hip joint (sagittal). */
function ik2(dx, dy) {
  let d = Math.sqrt(dx * dx + dy * dy); if (d > LL * 0.997) d = LL * 0.997; if (d < 0.3) d = 0.3;
  const T2 = LEG.LT * LEG.LT, S2 = LEG.LS * LEG.LS;
  ikKn = Math.acos(clamp((d * d - T2 - S2) / (2 * LEG.LT * LEG.LS), -1, 1));
  ikTh = Math.atan2(dx, dy) + Math.acos(clamp((T2 + d * d - S2) / (2 * LEG.LT * d), -1, 1));
}
/**
 * 3D target: fwd (m, along the facing), out (m, away from the body's midline for that leg), down (m below the hip joint).
 * Solved for the rig's joint order (thigh Euler XYZ: the abduction turns the bent leg first, then the flexion swings it):
 * the knee from the hip–ankle distance, the abduction from the bent leg's own length along the thigh (not the
 * straight-line reach, which put the foot short of its spot by the knee bend: a sideways slide on wide side-steps),
 * then the flexion from what is left in the sagittal plane.
 */
function ik3(fwd, out, down) {
  let d = Math.sqrt(fwd * fwd + out * out + down * down); d = clamp(d, 0.3, LL * 0.997);
  const T2 = LEG.LT * LEG.LT, S2 = LEG.LS * LEG.LS;
  ikKn = Math.acos(clamp((d * d - T2 - S2) / (2 * LEG.LT * LEG.LS), -1, 1));
  const a = LEG.LT + LEG.LS * Math.cos(ikKn), b = LEG.LS * Math.sin(ikKn);
  ikAb = Math.asin(clamp(out / a, -0.95, 0.95));
  ikTh = Math.atan2(fwd, down) + Math.atan2(b, a * Math.cos(ikAb));
}
/** knee flexion → hip-joint height over the ankle with the ankle straight below the hip */
const dropAt = (kn) => Math.sqrt(LEG.LT * LEG.LT + LEG.LS * LEG.LS + 2 * LEG.LT * LEG.LS * Math.cos(kn));
const frac = (x) => x - Math.floor(x);
/** smooth ease from a to b over u (0..1) */
const ease = (a, b, u) => a + (b - a) * sstep(u);

/**
 * Locomotion pose: idle (sp ≈ 0) through walk, jog and run to sprint, plus back-pedal and side-shuffle.
 * ph = cycle phase (radians, advanced by odometer / cycleLen(sp, dir) · 2π by the caller), sp = ground speed m/s.
 * Built like a gait, not a sine wave: each foot is planted for the stance part of its cycle (the duty factor falls from
 * 0.6 walking to ~0.27 sprinting, so a run has a real flight phase) and is placed by leg IK, so it stays on its spot
 * while the body passes over it; the swing is a joint-space path (heel recovery under the hips, knee drive, the shin
 * reaching out and pawing back before the strike). Arms swing from the shoulder against the legs with a ~90° elbow
 * (more open behind, more closed in front at speed). Torso lean follows speed and acceleration (o.acc m/s², braking
 * leans back and sits the hips down).
 * o.dir: travel direction relative to the facing (0 forward, π back-pedal, +π/2 toward the figure's left).
 * Dribbling (o.dribble) adds a touch once a cycle with o.foot ('L'|'R', default 'R') at phase ≈ 3π/2 for the right foot
 * (π/2 for the left): the foot meets the ball as it reaches out (see dribbleOffset).
 * @param {Float32Array} P @param {number} ph @param {number} sp
 * o.scale: how many times life size the figure is drawn (the stride shrinks on its own legs so the planted foot holds).
 * o.lock: per foot [mode, a, b] from createFootLock (1: planted target fwd, X; 2: lift-off offset); FEET reports the feet.
 * o.tch: scheduled touches from render3d/dribble.js ({nPh, nS, lPh, lS, cut, lCut}: phases and feet of the next and the
 * last touch, cut +1 inside / −1 outside of the boot); without it a dribble touches once a cycle with o.foot.
 * @param {{t?:number, dribble?:boolean, gk?:boolean, foot?:string, dir?:number, acc?:number, scale?:number, lock?:Float32Array, tch?:any}} [o]
 * @example const P = newPose(); locomotion(P, 1.2, 6.5); // a running frame
 */
export function locomotion(P, ph, sp, o = {}) {
  neutral(P);
  const t = o.t || 0; const dir = o.dir || 0; const cx = Math.cos(dir), cz = Math.sin(dir);
  const w = sstep(sp / 1.2); const run = sstep((sp - 1.8) / 1.7); const spr = sstep((sp - 5.6) / 2.4);
  const jw = sstep(cx * 1.4 - 0.2);             // forward gait share (joint-space swing, knee drive, big arm swing)
  const lw = Math.abs(cz), bw = Math.max(0, -cx); const ath = Math.max(lw, bw);   // athletic (shuffle / back-pedal) share
  const acc = clamp(o.acc || 0, -8, 6) * jw; const brake = sstep(-acc / 5);
  const C = cycleLen(sp, dir); const dr = o.dribble ? 1 : 0; const tf = o.foot === 'L' ? 0 : 1; const T = dr ? o.tch : null; let tk = 0;
  // duty factor and contact length: walk ≈ 0.6 (double support), run → a flight phase
  const Smax = (0.84 + 0.08 * spr) * (1 - 0.25 * ath);
  let D = 0.6 + (clamp(Smax / C, 0.22, 0.6) - 0.6) * run; D = clamp(Math.min(D, Smax / C) + 0.06 * brake, 0.2, 0.62);
  // metres the body travels over a planted foot, in the figure's own units: a figure drawn o.scale times life size
  // covers the same ground per cycle (cadence from the real speed), so its stride is that much shorter on its own legs,
  // else the planted foot slides back by (scale − 1) × speed; dribbling: shorter, quicker steps (the caller's
  // cycle is DRIB_K shorter too)
  const S = D * C * sstep(sp / 0.3) * (dr ? DRIB_K : 1) / Math.max(0.5, o.scale || 1);
  const aTd = 0.42 - 0.04 * spr;                        // share of the contact ahead of the hip
  const xTd = S * aTd, xTo = xTd - S;
  // hip-joint height: mid-stance knee flexion sets it; walking vaults over the leg (highest mid-stance), running
  // compresses (lowest mid-stance, highest in flight)
  const km = 0.1 + 0.12 * w + run * (0.42 - 0.1 * spr) + 0.25 * ath * w + 0.2 * brake;
  const amp = w * ((1 - run) * -0.018 + run * (0.034 - 0.01 * spr)) * (1 - 0.7 * ath);
  const ftTo = (0.35 + 0.3 * run) * w * (1 - 0.5 * ath);   // toe-off plantar flexion (heel up, the ankle rises)
  const liftTo = 0.12 * Math.sin(ftTo);
  const Lm = LL * 0.985;
  let hb = LEG.AH + dropAt(km) + amp;                    // hip height at mid-stance = hb − amp
  const cD = Math.cos(TAU * D);                         // touchdown / toe-off sit at step phase 0 and 2D
  hb = Math.min(hb, LEG.AH + Math.sqrt(Math.max(0.01, Lm * Lm - xTd * xTd)) + amp * cD, LEG.AH + liftTo + Math.sqrt(Math.max(0.01, Lm * Lm - xTo * xTo)) + amp * cD);
  if (dr) hb -= (0.05 + 0.03 * run) * w;   // on the ball: knees softer, hips a few cm lower (the shorter stride would raise them)
  const uL = frac((ph - Math.PI / 2) / TAU);            // left foot's cycle position, 0 = its touchdown
  const q = frac(uL * 2);                               // step phase (each foot's stance starts at 0)
  const h = hb - amp * Math.cos(TAU * (q - D));
  // pelvis: sways over the stance foot when walking (feet stay put: the IK targets compensate)
  const lat = 0.016 * w * (1 - run) * Math.cos(TAU * (uL - D / 2));
  // touchdown / toe-off joint angles (forward gait), the ends of the swing path
  const hTd = hb - amp * cD;
  ik2(xTd, hTd - LEG.AH); const thTd = ikTh, knTd = ikKn;
  ik2(xTo, hTd - LEG.AH - liftTo); const thTo = ikTh, knTo = ikKn;
  const thPk = thTd + (0.05 + 0.12 * run + 0.5 * spr) * w;           // knee drive
  const knPk = (0.95 + 0.62 * run + 0.72 * spr) * w + 0.1;            // heel recovery (≈ 2.3 rad sprinting: heel to the seat)
  const sk = 0.3 + 0.08 * run;                                         // swing share where the knee is most folded
  const ftHs = (-0.22 * (1 - run) - 0.08 * run * (1 - spr) + 0.12 * spr) * w;   // heel strike (walk/jog) → forefoot (sprint)
  // the legs hang from the pelvis, which turns (yaw) and tilts (roll) through the step: the planted foot's target is
  // taken back through that turn, else it swung with the pelvis (a sideways slide of a few cm per step, the most
  // visible slip left at a walk)
  const swL0 = Math.cos(TAU * (uL - D - 0.03));
  const yaw0 = (0.06 * w + 0.03 * run) * swL0 * (1 - 0.6 * ath), roll0 = 0.028 * w * (1 - 0.6 * run) * Math.cos(TAU * (uL - (D + 1) / 2)) + (w < 1 ? (1 - w) * 0.025 * Math.sin(t * 0.45) : 0);
  const cyw = Math.cos(yaw0), syw = Math.sin(yaw0), crl = Math.cos(roll0), srl = Math.sin(roll0);
  const plant = (fwd, out, down, side) => {   // figure-space target → pelvis-space (inverse of Ry(yaw)·Rz(−roll)), then ik3
    const tx = side * (HIP_X + out), ty = -LEG.HJ - down, tz = fwd;
    const ax = tx * cyw - tz * syw, az = tx * syw + tz * cyw;            // Ry(−yaw)
    const bx = ax * crl - ty * srl, by = ax * srl + ty * crl;            // Rz(+roll)
    ik3(az, side * bx - HIP_X, -by - LEG.HJ);
  };
  for (let s = 0; s < 2; s++) {
    const u = s ? frac(uL + 0.5) : uL; const side = s ? -1 : 1;   // side: +1 left (+X), −1 right
    let th, kn, ab, ft;
    const latOut = -lat * side;   // keep the foot under its spot while the pelvis sways
    // sideways share of the step: side-steps, not a cross-over (carioca). Each foot's sideways travel is moved outward
    // so it runs from about under its own hip out to a full step, the feet meet but never cross (leading foot: its
    // toe-off spot under the hip; trailing foot: its touchdown spot)
    const lead = cz * side > 0; const wide = Math.abs(cz) * Math.max(0, (lead ? -xTo : xTd) - 0.035);
    const lk = o.lock, fb = s * 6;
    if (u < D) {   // stance: foot planted, the body passes over it
      const v = u / D; const x = xTd - S * v;
      ft = v < 0.18 ? ease(ftHs, 0, v / 0.18) : v > 0.55 ? ease(0, ftTo, (v - 0.55) / 0.45) : 0;
      const lift = ft > 0 ? 0.12 * Math.sin(ft) : 0.05 * Math.sin(-ft);
      let fwd = x * cx, out = x * cz * side + wide + latOut + 0.012 * ath;
      FEET[fb] = 1; FEET[fb + 1] = v; FEET[fb + 2] = fwd; FEET[fb + 3] = lat + side * (HIP_X + out);
      // world-space foot lock (createFootLock): the planted foot stays on its spot while the body turns or changes pace
      if (lk && lk[s * 3] === 1) { fwd = lk[s * 3 + 1]; out = side * (lk[s * 3 + 2] - lat) - HIP_X; }
      FEET[fb + 4] = fwd; FEET[fb + 5] = lat + side * (HIP_X + out);
      const hh = h; plant(fwd, out, hh - LEG.AH - lift, side); th = ikTh; kn = ikKn; ab = ikAb;
    } else {       // swing
      const sw = (u - D) / (1 - D);
      // joint-space path (forward running / walking)
      const thJ = sw < 0.7 ? ease(thTo, thPk, sw / 0.7) : ease(thPk, thTd, (sw - 0.7) / 0.3);
      const knJ = sw < sk ? knTo + (knPk - knTo) * Math.sin(Math.PI / 2 * sstep(sw / sk)) : ease(knPk, knTd, (sw - sk) / (0.92 - sk));
      // foot-space path (back-pedal, shuffle): low step from the toe-off spot to the next touchdown spot
      const xs = xTo + (xTd - xTo) * sstep(sw); const fl = (0.06 + 0.05 * run) * w * Math.sin(Math.PI * sw);
      // a foot released from its lock leaves from where it was held, then joins the normal swing path
      let oF = 0, oX = 0; if (lk && lk[s * 3] === 2) { const kk = 1 - sstep(sw / 0.35); oF = lk[s * 3 + 1] * kk; oX = side * lk[s * 3 + 2] * kk; }
      FEET[fb] = 0; FEET[fb + 1] = sw;
      ik3(xs * cx + oF, xs * cz * side + wide + latOut + 0.012 * ath + (lw > 0.3 ? 0.03 * Math.sin(Math.PI * sw) : 0) + oX, h - LEG.AH - fl);
      th = thJ * jw + ikTh * (1 - jw); kn = knJ * jw + ikKn * (1 - jw); ab = ikAb * (1 - jw);
      ft = sw < 0.35 ? ease(ftTo, 0.28 * w, sw / 0.35) : ease(0.28 * w, ftHs, (sw - 0.35) / 0.65);
      // never through the turf
      const ah = h - legDrop(th, kn) * Math.cos(ab);
      if (ah < LEG.AH + 0.01) { ik2(legReach(th, kn), h - LEG.AH - 0.01); th = ikTh; kn = ikKn; }
    }
    // dribble touch: late in the swing the touch foot reaches a little further, ankle locked, toe down. With o.tch
    // (render3d/dribble.js) the touches are the scheduled ones (every N steps, either foot), and a cut touch turns the
    // foot in (inside of the boot, the leg across the body) or out (outside of the boot)
    if (dr) { let k = 0, cut = 0;
      if (T) { const kn1 = s === T.nS ? Math.exp(-((ph - T.nPh + 0.06) ** 2) * 7) : 0, kl = s === T.lS ? Math.exp(-((ph - T.lPh + 0.06) ** 2) * 7) : 0;
        k = Math.max(kn1, kl); cut = kn1 >= kl ? T.cut || 0 : T.lCut || 0; }
      else if (s === tf) { const e = wrapPi(TAU * (u + 0.01)); k = Math.exp(-e * e * 7); }
      k *= 0.6 + 0.4 * w; tk = Math.max(tk, k);
      th += 0.12 * k; kn = kn * (1 - 0.35 * k) + 0.1 * k; ft = ft * (1 - k) + 0.32 * k; ab -= 0.05 * k + (cut > 0 ? 0.3 : cut < 0 ? -0.18 : 0) * k; }
    const b = s ? 4 : 0; P[b] = th; P[b + 1] = kn; P[b + 2] = ft; P[b + 3] = ab + 0.02;
    // arms: swing against the same-side leg (forward-most as that leg leaves the ground); elbow ≈ 90° jogging, at a
    // sprint more closed in front (hand to the chin) and open behind (hand past the hip)
    const a = s ? 11 : 8; const sg = Math.cos(TAU * (u - D - 0.03));
    const shF = (0.28 * (1 - run) + run * (0.52 + 0.55 * spr)) * w, shB = (0.32 * (1 - run) + run * (0.82 + 0.4 * spr)) * w;   // a full, athletic arm drive
    const k2 = jw + (1 - jw) * 0.35;
    P[a] = (sg > 0 ? shF * sg : shB * sg) * k2 + 0.04 * run + 0.25 * ath * w;
    P[a + 1] = 0.22 + w * ((1 - run) * (0.2 + 0.12 * sg) + run * (1.18 + 0.12 * spr + (0.3 + 0.12 * spr) * sg)) * (1 - 0.3 * ath) + 0.25 * ath * w;
    P[a + 2] = 0.13 + 0.1 * run - 0.04 * run * Math.max(0, sg) + (dr ? 0.2 : 0) + 0.22 * ath * w;   // elbows away from the body (balance on the ball)
  }
  // torso and head: lean with speed and acceleration (back when braking); pelvis turns with the legs, shoulders against
  P[CH.lean] = 0.03 + 0.06 * w + 0.1 * run + 0.12 * spr + acc * 0.05 + (dr ? 0.12 : 0) + 0.12 * ath * w - 0.05 * bw * w;
  const swL = Math.cos(TAU * (uL - D - 0.03));
  P[CH.yaw] = yaw0;
  P[CH.tw] = -(0.12 * w + 0.08 * run) * swL * (1 - 0.6 * ath);
  P[CH.roll] = 0.028 * w * (1 - 0.6 * run) * Math.cos(TAU * (uL - (D + 1) / 2));
  P[CH.lat] = lat;
  P[CH.side] = 0.08 * cz * w * ath;   // shuffling: shoulders lean a touch into the move
  // on the ball: eyes down to the ball around each touch, up to scan between touches
  P[CH.hd] = -P[CH.lean] * 0.85 + (dr ? (T ? 0.08 + 0.36 * tk : 0.3) : 0); P[CH.hy] = -(P[CH.yaw] + P[CH.tw]) * 0.8;
  P[CH.y] = h + LEG.HJ;
  if (w < 1) {   // idle: breathing, a slow weight shift and a glance round (blended in as the figure slows down)
    const k = 1 - w; P[CH.lean] += k * 0.015 * Math.sin(t * 1.7); P[CH.roll] += k * 0.025 * Math.sin(t * 0.45); P[CH.lat] += k * 0.02 * Math.sin(t * 0.45);
    P[CH.shL] += k * 0.03 * Math.sin(t * 1.7); P[CH.shR] += k * 0.03 * Math.sin(t * 1.7 + 0.4);
    P[CH.abtL] += k * 0.05; P[CH.abtR] += k * 0.05; P[CH.knL] += k * 0.05 * (1 + Math.sin(t * 0.45)); P[CH.knR] += k * 0.05 * (1 - Math.sin(t * 0.45));
    if (o.gk) { P[CH.knL] += k * 0.25; P[CH.knR] += k * 0.25; P[CH.thL] += k * 0.18; P[CH.thR] += k * 0.18; P[CH.lean] += k * 0.12; P[CH.abL] += k * 0.18; P[CH.abR] += k * 0.18; P[CH.elL] += k * 0.4; P[CH.elR] += k * 0.4; P[CH.shL] += k * 0.25; P[CH.shR] += k * 0.25; P[CH.abtL] += k * 0.08; P[CH.abtR] += k * 0.08; }
    const y0 = P[CH.y]; settle(P); P[CH.y] = y0 * w + P[CH.y] * k;
  }
  return P;
}

/**
 * Feet of the last locomotion() call, per foot (left, right) × 6: stance (1/0), stance or swing progress (0..1),
 * the gait's own planted target (fwd, lateral X from the root, figure metres) and the target actually used.
 */
export const FEET = new Float32Array(12);

/**
 * World-space foot lock for one figure (pure maths, no three.js). Each frame: lock = fl.pre(x, y, ang, scale) before
 * locomotion(P, …, { lock }), then fl.post(x, y, ang, scale). When a foot touches down its world spot is kept; while it
 * stays planted locomotion aims the leg at that spot taken back into the figure's frame, so turning the body (the
 * engine heading) or a change of pace does not drag the foot round with it. A spot further than REL from where the
 * gait would put the foot is pulled along (a step adjustment, not a stretched leg); on lift-off the swing starts from
 * the held spot. Root (x, y) and heading ang in pitch metres / radians (figure +Z = (cos ang, sin ang)); scale: drawn size.
 */
export function createFootLock(REL = 0.16) {
  const on = [false, false], W = [0, 0, 0, 0], used = [0, 0, 0, 0], nat = [0, 0, 0, 0], prog = [0, 0];
  const lock = new Float32Array(6);
  return {
    lock,
    reset() { on[0] = on[1] = false; lock.fill(0); },
    pre(x, y, ang, scale) {
      const c = Math.cos(ang), sn = Math.sin(ang), k = 1 / Math.max(0.1, scale);
      for (let s = 0; s < 2; s++) {
        if (on[s]) {
          const dx = (W[s * 2] - x) * k, dy = (W[s * 2 + 1] - y) * k;
          let f = dx * c + dy * sn, X = dx * sn - dy * c;
          const ef = f - nat[s * 2], eX = X - nat[s * 2 + 1], e = Math.hypot(ef, eX);
          if (e > REL) { f = nat[s * 2] + ef / e * REL; X = nat[s * 2 + 1] + eX / e * REL;   // pulled along: move the held spot too
            W[s * 2] = x + (f * c + X * sn) / k; W[s * 2 + 1] = y + (f * sn - X * c) / k; }
          lock[s * 3] = 1; lock[s * 3 + 1] = f; lock[s * 3 + 2] = X;
        } else if (lock[s * 3] !== 2) lock[s * 3] = 0;
      }
      return lock;
    },
    post(x, y, ang, scale) {
      const c = Math.cos(ang), sn = Math.sin(ang);
      for (let s = 0; s < 2; s++) {
        const b = s * 6, st = FEET[b] === 1;
        if (st) {
          nat[s * 2] = FEET[b + 2]; nat[s * 2 + 1] = FEET[b + 3]; used[s * 2] = FEET[b + 4]; used[s * 2 + 1] = FEET[b + 5];
          const fresh = !on[s] || FEET[b + 1] < prog[s] - 0.02; prog[s] = FEET[b + 1];   // (a whole step between two frames: a new spot)
          if (fresh) { const f = FEET[b + 2], X = FEET[b + 3]; W[s * 2] = x + scale * (f * c + X * sn); W[s * 2 + 1] = y + scale * (f * sn - X * c); on[s] = true; }
        } else if (on[s]) {   // lift-off: the swing leaves from the held spot
          on[s] = false; lock[s * 3] = 2; lock[s * 3 + 1] = used[s * 2] - nat[s * 2]; lock[s * 3 + 2] = used[s * 2 + 1] - nat[s * 2 + 1];
        } else if (lock[s * 3] === 2 && FEET[b + 1] > 0.4) lock[s * 3] = 0;
      }
    },
  };
}

/**
 * Where a dribbled ball sits relative to the carrier for a cycle phase and speed (pure): out[0] metres ahead of the
 * pelvis, out[1] metres toward the figure's left. Nearest at the touch (the touch foot reaching out, see locomotion),
 * then it rolls ahead and the player catches up with it.
 * @param {number} ph @param {number} sp @param {string} [foot] 'L'|'R' @param {number[]} [out]
 * @example dribbleOffset(1.5 * Math.PI, 5)[0] // ≈ 0.42 (touch)
 */
export function dribbleOffset(ph, sp, foot = 'R', out = [0, 0]) {
  // running with the ball: a firmer touch every second stride of the touch foot that knocks it 1.5–2 m ahead, then he
  // runs onto it; walking or close control: a soft touch every stride, the ball kept near the boots
  const run = sp > 3.6; const tp = foot === 'L' ? Math.PI / 2 : 1.5 * Math.PI; const u = (((ph - tp) / (run ? 2 * TAU : TAU)) % 1 + 1) % 1;   // 0 at the touch
  const k = clamp(sp / 4.5, 0, 1); const reach = 0.3 + 0.16 * k;
  out[0] = reach + (run ? 0.5 + 1.1 * clamp((sp - 3.6) / 3, 0, 1) + 0.5 : 0.18 + 0.55 * k) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 1.2);
  out[1] = (foot === 'L' ? 1 : -1) * (0.07 - 0.04 * u);
  return out;
}

// ---------------- clips: keyframed channels (u = 0..1 over the clip; smoothstep between keys) ----------------
/**
 * Value of flat key list [u0, v0, u1, v1, ...] at u: a monotone cubic through the keys (Fritsch–Carlson tangents), so
 * motion flows through a key that is not a turning point (a kick passes the contact at speed instead of stopping on
 * it) and never overshoots a key; held at the ends. Pure.
 */
export function kf(k, u) {
  if (u <= k[0]) return k[1]; const n = k.length;
  for (let i = 2; i < n; i += 2) if (u <= k[i]) {
    const u0 = k[i - 2], u1 = k[i], v0 = k[i - 1], v1 = k[i + 1]; const h = Math.max(1e-6, u1 - u0); const d = (v1 - v0) / h;
    const m0 = i >= 4 ? slope(k[i - 4], k[i - 3], u0, v0, d) : 0, m1 = i + 2 < n ? slope(u1, v1, k[i + 2], k[i + 3], d) : 0;
    const t = (u - u0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * v1 + (t3 - t2) * h * m1;
  }
  return k[n - 1];
}
/** tangent at the shared key between a segment of slope d and its neighbour (zero at a turning point, limited). */
function slope(ua, va, ub, vb, d) {
  const e = (vb - va) / Math.max(1e-6, ub - ua); if (e * d <= 0) return 0;
  const m = (e + d) / 2; const lim = 3 * Math.min(Math.abs(e), Math.abs(d)); return Math.sign(m) * Math.min(Math.abs(m), lim);
}
const both = (o, ch, keys) => { o[ch + 'L'] = keys; o[ch + 'R'] = keys; return o; };
/** Clip channel keys. Missing channels keep the neutral value. `ground` false: the clip sets the height (yA/yw). */
export const CLIPS = {
  // inside-foot pass: plant beside the ball, short backswing, the leg swings across with the ankle locked (toe up),
  // the hips open to the target
  pass: { thL: [0, 0.18, 0.3, 0.26, 0.5, 0.18, 0.8, 0.06, 1, 0.04], knL: [0, 0.3, 0.3, 0.38, 0.5, 0.42, 1, 0.1],
    thR: [0, -0.12, 0.3, -0.42, 0.5, 0.24, 0.72, 0.55, 1, 0.05], knR: [0, 0.35, 0.3, 0.9, 0.5, 0.26, 0.72, 0.32, 1, 0.1],
    abtR: [0, 0.03, 0.3, 0.2, 0.5, -0.13, 0.72, -0.1, 1, 0.02], ftR: [0, 0.1, 0.3, 0.15, 0.5, -0.18, 0.8, -0.05, 1, 0],
    yaw: [0, 0, 0.3, 0.08, 0.5, -0.17, 0.72, -0.12, 1, 0], roll: [0, 0, 0.5, 0.08, 1, 0], lean: [0, 0.1, 0.3, 0.05, 0.5, 0.14, 1, 0.06],
    tw: [0, 0, 0.3, 0.12, 0.5, -0.1, 1, 0], abL: [0, 0.2, 0.5, 0.62, 1, 0.15], shL: [0, 0.1, 0.5, 0.28, 1, 0], elL: [0, 0.5, 1, 0.45],
    shR: [0, 0, 0.3, -0.28, 0.5, -0.05, 0.72, 0.2, 1, 0], abR: [0, 0.15, 0.5, 0.36, 1, 0.15], elR: [0, 0.55, 1, 0.45], hd: [0, 0.25, 0.5, 0.45, 1, 0.15] },
  // driven shot: last stride onto the plant foot beside the ball, long backswing (heel to the seat), the laces through
  // the ball with the body over it, a high follow-through that carries him off the plant foot and lands him on the
  // kicking foot
  shot: { thL: [0, -0.25, 0.2, 0.45, 0.38, 0.3, 0.55, 0.15, 0.72, -0.18, 0.86, -0.38, 1, 0.04], knL: [0, 0.7, 0.2, 0.25, 0.38, 0.42, 0.55, 0.45, 0.72, 0.25, 0.86, 0.85, 1, 0.12],
    thR: [0, 0.35, 0.2, -0.08, 0.36, -0.74, 0.47, -0.12, 0.55, 0.45, 0.63, 1.05, 0.72, 1.25, 0.86, 0.32, 1, 0.08], knR: [0, 0.3, 0.2, 0.85, 0.36, 1.95, 0.47, 1.25, 0.55, 0.18, 0.63, 0.08, 0.72, 0.3, 0.86, 0.32, 1, 0.12],
    ftR: [0, 0, 0.38, 0.5, 0.55, 0.85, 0.72, 0.6, 0.86, 0.1, 1, 0], ftL: [0, 0, 0.2, -0.22, 0.38, 0, 0.72, 0.35, 1, 0], abtR: [0, 0.02, 0.38, 0.12, 0.55, 0, 1, 0.03],
    lean: [0, 0.12, 0.2, -0.02, 0.38, -0.08, 0.55, 0.24, 0.72, 0.2, 1, 0.06], roll: [0, 0, 0.38, 0.12, 0.55, 0.16, 0.72, 0.05, 1, 0],
    tw: [0, 0, 0.36, -0.3, 0.55, 0.04, 0.72, 0.12, 1, 0], yaw: [0, 0, 0.36, -0.24, 0.55, 0.05, 0.72, 0.12, 1, 0],
    abL: [0, 0.2, 0.38, 1.25, 0.55, 1.05, 0.72, 0.7, 1, 0.15], shL: [0, -0.2, 0.38, 0.55, 0.55, 0.35, 0.72, 0.1, 1, 0], elL: [0, 0.5, 0.38, 0.35, 1, 0.4],
    shR: [0, 0.3, 0.38, -0.5, 0.55, -0.15, 0.72, 0.45, 1, 0], abR: [0, 0.15, 0.38, 0.55, 0.55, 0.45, 1, 0.15], elR: [0, 0.6, 0.38, 0.5, 0.72, 0.9, 1, 0.4],
    hd: [0, 0.2, 0.38, 0.45, 0.55, 0.55, 0.72, 0.25, 1, 0.1], lift: [0, 0.02, 0.2, 0.04, 0.38, 0, 0.55, 0, 0.66, 0.08, 0.76, 0.06, 0.86, 0, 1, 0],
    fwd: [0, 0, 0.55, 0.1, 0.86, 0.2, 1, 0.08] },
  // header: crouch and arm swing back, drive up (arms up and out, elbows as a guard), arch back at the top and snap the
  // neck through the ball, land on both feet and absorb
  header: both(both(both({ lift: [0, 0, 0.18, 0, 0.32, 0.14, 0.5, 0.44, 0.68, 0.2, 0.8, 0, 1, 0],
    lean: [0, 0.1, 0.18, 0.3, 0.32, 0.05, 0.43, -0.32, 0.56, 0.38, 0.8, 0.22, 1, 0.06], hd: [0, -0.1, 0.18, 0.1, 0.43, -0.45, 0.56, 0.6, 0.8, 0.2, 1, 0.05],
    thL: [0, 0.1, 0.18, 0.6, 0.32, 0.1, 0.5, 0.6, 0.8, 0.5, 1, 0.05], knL: [0, 0.3, 0.18, 0.95, 0.32, 0.2, 0.5, 1.25, 0.8, 0.75, 1, 0.1],
    thR: [0, 0.1, 0.18, 0.55, 0.32, 0.05, 0.5, 0.25, 0.8, 0.45, 1, 0.05], knR: [0, 0.3, 0.18, 0.9, 0.32, 0.15, 0.5, 0.75, 0.8, 0.7, 1, 0.1],
    ftL: [0, 0, 0.32, 0.5, 0.6, 0.4, 0.8, 0, 1, 0], ftR: [0, 0, 0.32, 0.5, 0.6, 0.4, 0.8, 0, 1, 0] },
  'sh', [0, 0.2, 0.18, -0.6, 0.32, 1.15, 0.5, 1.3, 0.8, 0.45, 1, 0.1]), 'ab', [0, 0.2, 0.18, 0.3, 0.5, 0.8, 0.8, 0.4, 1, 0.12]), 'el', [0, 0.4, 0.18, 0.3, 0.32, 1.0, 0.5, 1.4, 0.8, 0.6, 1, 0.25]),
  // standing tackle: plant, a low lunge with the leg reaching across (inside of the foot as a block), arms out
  tackle: { thL: [0, 0.2, 0.25, 0.35, 0.5, 0.15, 0.75, 0.2, 1, 0.05], knL: [0, 0.3, 0.25, 0.55, 0.5, 1.05, 0.75, 0.6, 1, 0.1],
    thR: [0, -0.1, 0.25, -0.2, 0.5, 0.9, 0.75, 0.45, 1, 0.08], knR: [0, 0.5, 0.25, 0.9, 0.5, 0.1, 0.75, 0.3, 1, 0.12], abtR: [0, 0.02, 0.5, -0.16, 1, 0.02], ftR: [0, 0, 0.5, -0.3, 1, 0],
    lean: [0, 0.15, 0.25, 0.25, 0.5, 0.42, 0.75, 0.25, 1, 0.08], roll: [0, 0, 0.5, 0.12, 1, 0], yaw: [0, 0, 0.5, -0.22, 1, 0], tw: [0, 0, 0.5, 0.15, 1, 0],
    abL: [0, 0.2, 0.5, 0.75, 1, 0.15], shL: [0, 0, 0.5, 0.35, 1, 0], elL: [0, 0.4, 0.5, 0.5, 1, 0.3], abR: [0, 0.2, 0.5, 0.5, 1, 0.15], shR: [0, 0, 0.5, -0.3, 1, 0], elR: [0, 0.4, 1, 0.35],
    hd: [0, 0.2, 0.5, 0.45, 1, 0.1], fwd: [0, 0, 0.5, 0.25, 1, 0.05] },
  // slide tackle: last stride, drop onto the left hip with the right leg shooting through, left leg folded under, left
  // hand trailing on the turf, right arm up for balance; slides on, then lies there (getup_b follows)
  slide: { pitch: [0, 0.16, 0.12, 0.02, 0.26, -0.62, 0.42, -1.0, 0.7, -1.1, 1, -1.12], roll: [0, 0, 0.12, 0.08, 0.26, 0.36, 0.42, 0.5, 1, 0.55],
    yw: [0, 0, 0.1, 0.5, 0.22, 1, 1, 1], yA: [0, 0.93, 0.12, 0.82, 0.26, 0.5, 0.42, 0.27, 0.7, 0.2, 1, 0.2],
    thL: [0, 0.3, 0.18, 0.2, 0.32, 0.6, 0.45, 0.85, 1, 0.85], knL: [0, 0.5, 0.18, 0.9, 0.32, 1.45, 0.45, 1.45, 1, 1.4], abtL: [0, 0.03, 0.32, 0.28, 1, 0.24],
    thR: [0, -0.3, 0.18, 0.2, 0.32, 1.15, 0.45, 1.28, 1, 1.25], knR: [0, 0.9, 0.18, 0.9, 0.32, 0.12, 0.45, 0.05, 1, 0.08], ftR: [0, 0, 0.32, -0.25, 1, -0.15],
    shL: [0, 0.2, 0.32, -0.55, 0.45, -0.62, 1, -0.45], abL: [0, 0.15, 0.32, 0.85, 1, 0.7], elL: [0, 0.6, 0.32, 0.25, 1, 0.3],
    shR: [0, -0.2, 0.32, 0.7, 0.45, 0.65, 1, 0.4], abR: [0, 0.15, 0.32, 0.7, 1, 0.5], elR: [0, 0.6, 0.32, 0.7, 1, 0.6],
    lean: [0, 0.42, 0.14, 0.5, 0.32, 0.5, 0.45, 0.55, 1, 0.45], hd: [0, -0.05, 0.45, 0.35, 1, 0.4], fwd: [0, 0, 0.32, 0.25, 0.45, 0.5, 0.7, 0.68, 1, 0.72] },
  // fouled / brought down: knees buckle, the torso pitches, hands out to break the fall, face down
  fall: { pitch: [0, 0, 0.35, 0.45, 0.7, 1.15, 1, 1.42], yw: [0, 0, 0.25, 1, 1, 1], yA: [0, 1, 0.35, 0.75, 0.7, 0.36, 1, 0.17],
    thL: [0, 0.1, 0.35, 0.45, 0.7, 0.15, 1, -0.05], knL: [0, 0.2, 0.35, 0.9, 0.7, 0.5, 1, 0.3], thR: [0, -0.2, 0.35, 0.1, 1, 0.1], knR: [0, 0.4, 0.35, 0.7, 0.7, 0.9, 1, 0.55],
    shL: [0, 0.2, 0.35, 1.2, 0.7, 2.0, 1, 2.3], shR: [0, 0.2, 0.35, 1.0, 0.7, 1.9, 1, 2.25], elL: [0, 0.3, 0.7, 0.35, 1, 0.75], elR: [0, 0.3, 0.7, 0.4, 1, 0.65],
    abL: [0, 0.2, 0.5, 0.5, 1, 0.35], abR: [0, 0.2, 0.5, 0.5, 1, 0.35], lean: [0, 0.1, 0.5, 0.2, 1, 0], hd: [0, 0, 0.5, -0.3, 1, -0.7] },
  // getting up from face down: push up on the hands, a knee under, up on one knee, stand
  getup: { pitch: [0, 1.42, 0.28, 1.1, 0.58, 0.32, 0.85, 0.08, 1, 0], yw: [0, 1, 0.78, 1, 1, 0], yA: [0, 0.17, 0.28, 0.33, 0.58, 0.58, 0.85, 0.85, 1, 1],
    thL: [0, -0.05, 0.28, 0.9, 0.58, 1.45, 0.85, 0.5, 1, 0.03], knL: [0, 0.3, 0.28, 1.7, 0.58, 1.75, 0.85, 0.5, 1, 0.06],
    thR: [0, 0.1, 0.28, 0.7, 0.58, 0.1, 0.85, 0.15, 1, 0.03], knR: [0, 0.5, 0.28, 1.9, 0.58, 1.65, 0.85, 0.4, 1, 0.06],
    shL: [0, 2.3, 0.28, 1.45, 0.58, 0.5, 1, 0], shR: [0, 2.25, 0.28, 1.45, 0.58, 0.3, 1, 0], elL: [0, 0.75, 0.28, 0.2, 0.58, 0.4, 1, 0.18], elR: [0, 0.65, 0.28, 0.2, 0.58, 0.4, 1, 0.18],
    abL: [0, 0.35, 0.28, 0.4, 1, 0.12], abR: [0, 0.35, 0.28, 0.4, 1, 0.12], lean: [0, 0, 0.58, 0.45, 0.85, 0.15, 1, 0.04], hd: [0, -0.7, 0.28, -0.4, 0.58, 0, 1, 0] },
  // getting up after a slide (on the back / hip): sit up with a hand pushing, feet under, rise
  getup_b: { pitch: [0, -1.12, 0.35, -0.4, 0.65, 0.15, 1, 0], roll: [0, 0.55, 0.35, 0.25, 0.65, 0.05, 1, 0], yw: [0, 1, 0.75, 1, 1, 0],
    yA: [0, 0.2, 0.35, 0.28, 0.65, 0.6, 1, 1], fwd: [0, 0.72, 0.5, 0.5, 1, 0],
    thL: [0, 0.85, 0.35, 1.45, 0.65, 1.2, 1, 0.03], knL: [0, 1.4, 0.35, 2.05, 0.65, 1.6, 1, 0.06], thR: [0, 1.25, 0.35, 1.05, 0.65, 0.9, 1, 0.03], knR: [0, 0.08, 0.35, 1.6, 0.65, 1.25, 1, 0.06],
    shL: [0, -0.45, 0.35, -0.5, 0.65, 0.2, 1, 0], abL: [0, 0.7, 0.35, 0.5, 1, 0.12], elL: [0, 0.3, 1, 0.18], shR: [0, 0.4, 0.35, 0.6, 1, 0], abR: [0, 0.5, 1, 0.12], elR: [0, 0.6, 1, 0.18],
    lean: [0, 0.45, 0.35, 0.6, 0.65, 0.5, 1, 0.04], hd: [0, 0.4, 0.5, 0.2, 1, 0] },
  // tripped: lurching catch step, arms flung forward, recovers
  stumble: { lean: [0, 0.05, 0.3, 0.5, 0.65, 0.25, 1, 0.05], abL: [0, 0.2, 0.3, 0.8, 1, 0.12], abR: [0, 0.2, 0.3, 0.65, 1, 0.12], shL: [0, 0, 0.3, 0.7, 1, 0], shR: [0, 0, 0.3, 0.45, 1, 0],
    elL: [0, 0.3, 0.3, 0.2, 1, 0.3], elR: [0, 0.3, 0.3, 0.3, 1, 0.3], hd: [0, 0, 0.3, -0.3, 1, 0],
    thL: [0, 0, 0.35, 0.6, 0.65, 0.2, 1, 0.03], knL: [0, 0.1, 0.35, 0.55, 1, 0.06], thR: [0, 0, 0.3, -0.35, 0.65, 0.1, 1, 0.03], knR: [0, 0.2, 0.3, 0.9, 1, 0.06], fwd: [0, 0, 0.5, 0.3, 1, 0] },
  def_beaten: { yaw: [0, 0, 0.4, 0.85, 1, 0.3], lean: [0, 0.1, 0.3, -0.2, 1, 0.05], thL: [0, 0, 0.4, 0.3, 1, 0], knL: [0, 0.1, 0.4, 0.55, 1, 0.06],
    abL: [0, 0.15, 0.4, 0.55, 1, 0.12], abR: [0, 0.15, 0.4, 0.5, 1, 0.12] },
  throwin: both(both(both({ lean: [0, -0.15, 0.45, -0.32, 0.62, 0.25, 1, 0.08], thR: [0, 0, 0.62, 0.32, 1, 0.03], knR: [0, 0.1, 0.62, 0.2, 1, 0.06], hd: [0, -0.2, 0.62, 0.1, 1, 0] },
    'sh', [0, 2.85, 0.45, 3.0, 0.62, 2.1, 1, 0.6]), 'el', [0, 1.35, 0.45, 1.6, 0.62, 0.25, 1, 0.3]), 'ab', [0, 0.15, 1, 0.12]),
  gkthrow: { shR: [0, 0.3, 0.35, -0.9, 0.6, 2.4, 1, 0.6], abR: [0, 0.3, 0.35, 0.9, 0.6, 0.3, 1, 0.15], elR: [0, 0.3, 0.35, 0.4, 0.6, 0.1, 1, 0.2],
    shL: [0, 0.3, 0.5, 1.2, 1, 0.2], lean: [0, 0, 0.4, -0.2, 0.7, 0.35, 1, 0.08], tw: [0, 0, 0.4, 0.5, 0.7, -0.4, 1, 0], thL: [0, 0, 0.6, 0.5, 1, 0.1], knL: [0, 0.1, 0.6, 0.4, 1, 0.1] },
  gk_roll: { lean: [0, 0.1, 0.6, 0.85, 1, 0.15], thL: [0, 0.1, 0.6, 0.9, 1, 0.08], knL: [0, 0.2, 0.6, 1.1, 1, 0.1], thR: [0, 0, 0.6, -0.35, 1, 0], knR: [0, 0.2, 0.6, 0.6, 1, 0.1],
    shR: [0, 0.3, 0.35, -0.6, 0.62, 0.6, 1, 0.3], elR: [0, 0.2, 1, 0.2], shL: [0, 0.2, 0.6, 0.5, 1, 0.1] },
  // keeper gathers at the chest: knees give, hands low and forward (palms behind the ball), then pulled into the body
  gkcatch: both(both(both(both(both({ lean: [0, 0.1, 0.4, 0.45, 0.55, 0.42, 0.8, 0.3, 1, 0.2], hd: [0, 0, 0.5, 0.35, 1, 0.15] },
    'sh', [0, 0.4, 0.4, 0.95, 0.55, 1.05, 0.8, 0.75, 1, 0.65]), 'el', [0, 0.5, 0.4, 0.6, 0.55, 1.15, 0.8, 1.75, 1, 1.85]), 'ab', [0, 0.2, 0.4, 0.06, 0.55, 0.02, 1, -0.02]),
    'kn', [0, 0.2, 0.4, 0.7, 0.55, 0.65, 1, 0.3]), 'th', [0, 0.1, 0.4, 0.55, 0.55, 0.5, 1, 0.2]),
  gk_hold: both(both(both({ lean: [0, 0.06, 1, 0.06], hd: [0, 0.1, 1, 0.1] }, 'sh', [0, 0.6, 1, 0.6]), 'el', [0, 1.9, 1, 1.9]), 'ab', [0, -0.04, 1, -0.04]),
  gk_ready: both(both(both(both(both(both({ lean: [0, 0.35, 1, 0.35], hd: [0, -0.25, 1, -0.25] }, 'kn', [0, 0.6, 1, 0.6]), 'th', [0, 0.45, 1, 0.45]), 'sh', [0, 0.45, 1, 0.45]),
    'ab', [0, 0.5, 1, 0.5]), 'el', [0, 0.55, 1, 0.55]), 'abt', [0, 0.16, 1, 0.16]),
  // punch: two-footed take-off with one knee driven up for protection, both fists through the ball at full stretch
  gk_punch: both(both({ lift: [0, 0, 0.25, 0, 0.6, 0.46, 0.85, 0.1, 1, 0], lean: [0, 0.1, 0.25, 0.3, 0.6, -0.15, 1, 0.05], hd: [0, 0, 0.5, -0.45, 1, 0],
    thR: [0, 0.1, 0.25, 0.5, 0.6, 1.05, 0.85, 0.4, 1, 0.05], knR: [0, 0.2, 0.25, 0.9, 0.6, 1.55, 0.85, 0.6, 1, 0.1], thL: [0, 0.1, 0.25, 0.55, 0.6, 0.15, 0.85, 0.4, 1, 0.05], knL: [0, 0.2, 0.25, 0.95, 0.6, 0.25, 0.85, 0.6, 1, 0.1] },
    'sh', [0, 0.5, 0.25, -0.3, 0.45, 1.7, 0.6, 2.95, 1, 0.4]), 'el', [0, 1.4, 0.25, 0.6, 0.45, 1.9, 0.6, 0, 1, 0.3]),
  // claim: up off one foot with the other knee driven up, hands high (the W behind the ball), pulled down into the chest
  gk_claim: both(both({ lift: [0, 0, 0.3, 0.05, 0.65, 0.5, 0.88, 0.08, 1, 0], lean: [0, 0.1, 0.3, 0.25, 0.65, -0.1, 1, 0.1], hd: [0, 0, 0.65, -0.5, 1, 0.1],
    thR: [0, 0.1, 0.3, 0.3, 0.65, 0.95, 0.88, 0.35, 1, 0.05], knR: [0, 0.2, 0.3, 0.6, 0.65, 1.5, 0.88, 0.6, 1, 0.08], thL: [0, 0.1, 0.3, 0.45, 0.65, 0.12, 0.88, 0.35, 1, 0.05], knL: [0, 0.2, 0.3, 0.8, 0.65, 0.2, 0.88, 0.55, 1, 0.08] },
    'sh', [0, 0.4, 0.3, 0.2, 0.65, 2.75, 0.85, 1.2, 1, 0.75]), 'el', [0, 1, 0.3, 0.8, 0.65, 0.3, 0.85, 1.3, 1, 1.8]),
  gk_smother: both(both(both(both({ pitch: [0, 0, 0.45, 1.4, 1, 1.45], yw: [0, 0, 0.35, 1, 1, 1], yA: [0, 1, 0.45, 0.26, 1, 0.18], roll: [0, 0, 0.45, 0.35, 1, 0.4] },
    'sh', [0, 0.5, 0.45, 2.5, 1, 1.4]), 'el', [0, 0.3, 0.45, 0.6, 1, 1.6]), 'kn', [0, 0.2, 0.45, 1.2, 1, 1.25]), 'th', [0, 0.1, 0.45, 0.85, 1, 0.9]),
  gkspread: both(both(both(both(both({ lean: [0, 0.2, 0.4, 0.3, 1, 0.25] }, 'ab', [0, 0.3, 0.4, 1.35, 1, 1.25]), 'sh', [0, 0.3, 0.4, 0.45, 1, 0.4]), 'abt', [0, 0.05, 0.4, 0.48, 1, 0.42]),
    'kn', [0, 0.3, 0.4, 0.55, 1, 0.5]), 'th', [0, 0.2, 0.4, 0.3, 1, 0.3]),
  gkpar: both(both(both(both({ lean: [0, 0.3, 0.6, 0.1, 1, 0.2] }, 'sh', [0, 0.5, 0.6, 1.6, 1, 0.8]), 'el', [0, 0.6, 0.6, 0.1, 1, 0.5]), 'kn', [0, 0.4, 1, 0.3]), 'th', [0, 0.3, 1, 0.25]),
  gkblk: both(both({ knL: [0, 0.3, 0.4, 1.85, 1, 1.85], thL: [0, 0.2, 0.4, 0.15, 1, 0.15], knR: [0, 0.3, 0.4, 1.0, 1, 1.0], thR: [0, 0.2, 0.4, 0.9, 1, 0.9], lean: [0, 0.2, 0.4, 0.35, 1, 0.3],
    yw: [0, 0, 0.3, 1, 1, 1], yA: [0, 0.95, 0.4, 0.55, 1, 0.55] }, 'ab', [0, 0.3, 0.4, 0.9, 1, 0.85]), 'sh', [0, 0.3, 0.4, 0.4, 1, 0.4]),
  gkdC: both(both(both(both(both({ roll: [0, 1.5, 1, 1.5], yw: [0, 1, 1, 1], yA: [0, 0.22, 1, 0.2], lean: [0, 0.3, 1, 0.5] }, 'sh', [0, 1.6, 1, 1.15]), 'el', [0, 0.8, 1, 1.9]),
    'ab', [0, 0.1, 1, -0.05]), 'kn', [0, 0.6, 1, 1.3]), 'th', [0, 0.5, 1, 1.1]),
  gkup: { roll: [0, 1.5, 0.45, 0.7, 1, 0], yw: [0, 1, 0.75, 1, 1, 0], yA: [0, 0.2, 0.45, 0.45, 0.75, 0.8, 1, 1], knL: [0, 1.2, 0.45, 1.7, 1, 0.06], thL: [0, 1.0, 0.45, 1.3, 1, 0.03],
    knR: [0, 0.6, 0.45, 1.2, 1, 0.06], thR: [0, 0.5, 0.45, 0.9, 1, 0.03], lean: [0, 0.3, 0.5, 0.6, 1, 0.04], shL: [0, 0.6, 1, 0], shR: [0, 0.8, 1, 0], abL: [0, 0.6, 1, 0.12], abR: [0, 0.6, 1, 0.12] },
  kneeslide: both(both(both({ yw: [0, 0, 0.2, 1, 1, 1], yA: [0, 1, 0.2, 0.56, 1, 0.56], pitch: [0, 0, 0.3, -0.35, 1, -0.4], hd: [0, 0, 1, -0.45],
    thL: [0, 0, 0.2, 0.05, 1, 0.05], thR: [0, 0, 0.2, 0.05, 1, 0.05], knL: [0, 0.2, 0.2, 1.55, 1, 1.55], knR: [0, 0.2, 0.2, 1.55, 1, 1.55], fwd: [0, 0, 0.6, 1.6, 1, 2] },
    'ab', [0, 0.3, 0.3, 1.45, 1, 1.5]), 'sh', [0, 0.2, 0.3, 0.7, 1, 0.8]), 'el', [0, 0.3, 1, 0.15]),
  skill: { thR: [0, 0, 0.3, 0.5, 0.5, 0.1, 0.7, 0.45, 1, 0], abtR: [0, 0, 0.3, 0.4, 0.5, -0.2, 1, 0], knR: [0, 0.2, 0.3, 0.8, 0.6, 0.3, 1, 0.1],
    tw: [0, 0, 0.3, 0.3, 0.6, -0.3, 1, 0], lean: [0, 0.15, 1, 0.15], roll: [0, 0, 0.3, -0.12, 0.6, 0.12, 1, 0], abL: [0, 0.2, 0.5, 0.6, 1, 0.15], abR: [0, 0.2, 0.5, 0.6, 1, 0.15] },
};
/**
 * Re-time a clip's keys so its contact moves from fraction c0 to c1 (piecewise linear in u): used to give a strike a longer
 * follow-through (contact earlier in a longer clip) without re-authoring the pose sequence. Pure.
 * @param {Object<string, number[]>} clip @param {number} c0 @param {number} c1 @param {Object<string, number[]>} [over] channels replaced after
 */
export function retime(clip, c0, c1, over) {
  const m = (u) => (u <= c0 ? u * c1 / c0 : c1 + (u - c0) * (1 - c1) / (1 - c0)); const o = {};
  for (const k of Object.keys(clip)) { const a = clip[k].slice(); for (let i = 0; i < a.length; i += 2) a[i] = m(a[i]); o[k] = a; }
  return Object.assign(o, over || {});
}
// driven shot: the same strike with the contact at 0.45 of a 0.9 s clip (render/anim.js CLIP): a longer follow-through,
// the kicking leg carried high and landed forward, the opposite arm out wide for balance through it
CLIPS.shot = retime(CLIPS.shot, 0.55, 0.45, {
  abL: [0, 0.2, 0.3, 1.3, 0.45, 1.15, 0.62, 0.85, 0.85, 0.35, 1, 0.15], shL: [0, -0.2, 0.3, 0.6, 0.45, 0.4, 0.62, 0.15, 1, 0],
  shR: [0, 0.3, 0.3, -0.55, 0.45, -0.25, 0.62, 0.5, 0.85, 0.2, 1, 0], abR: [0, 0.15, 0.3, 0.6, 0.45, 0.5, 0.7, 0.3, 1, 0.15],
  lift: [0, 0.02, 0.16, 0.04, 0.31, 0, 0.45, 0, 0.56, 0.09, 0.66, 0.07, 0.8, 0, 1, 0], fwd: [0, 0, 0.45, 0.1, 0.8, 0.28, 1, 0.12] });
// placed side-foot finish: a shorter backswing, the hips and the kicking foot opened to the target (inside of the foot
// through the ball), body over it, a short follow-through toward the corner
CLIPS.shot_place = { thL: [0, 0.2, 0.3, 0.3, 0.5, 0.2, 0.75, 0.1, 1, 0.04], knL: [0, 0.35, 0.3, 0.42, 0.5, 0.5, 0.75, 0.25, 1, 0.1],
  thR: [0, -0.1, 0.3, -0.55, 0.5, 0.32, 0.68, 0.7, 0.85, 0.3, 1, 0.05], knR: [0, 0.35, 0.3, 1.2, 0.5, 0.3, 0.68, 0.35, 1, 0.1],
  abtR: [0, 0.03, 0.3, 0.28, 0.5, -0.2, 0.68, -0.18, 1, 0.02], ftR: [0, 0.1, 0.3, 0.2, 0.5, -0.25, 0.8, -0.05, 1, 0],
  yaw: [0, 0, 0.3, 0.14, 0.5, -0.26, 0.7, -0.2, 1, 0], roll: [0, 0, 0.5, 0.1, 1, 0], lean: [0, 0.1, 0.3, 0.06, 0.5, 0.2, 0.75, 0.12, 1, 0.06],
  tw: [0, 0, 0.3, 0.18, 0.5, -0.16, 1, 0], abL: [0, 0.2, 0.4, 0.95, 0.6, 0.85, 1, 0.15], shL: [0, 0.1, 0.4, 0.35, 1, 0], elL: [0, 0.5, 1, 0.45],
  shR: [0, 0, 0.3, -0.35, 0.5, -0.05, 0.7, 0.25, 1, 0], abR: [0, 0.15, 0.5, 0.45, 1, 0.15], elR: [0, 0.55, 1, 0.45], hd: [0, 0.3, 0.5, 0.55, 1, 0.15] };
// volley: the plant knee bent, the body leaning away from the kicking side, the leg swung round and over the ball from the side
CLIPS.volley = Object.assign({}, CLIPS.shot, {
  thR: [0, 0.3, 0.2, -0.05, 0.31, -0.5, 0.45, 0.85, 0.58, 1.2, 0.75, 0.55, 1, 0.08], knR: [0, 0.3, 0.2, 0.9, 0.31, 1.6, 0.45, 0.25, 0.58, 0.35, 0.8, 0.4, 1, 0.12],
  abtR: [0, 0.02, 0.31, 0.45, 0.45, 0.62, 0.6, 0.4, 1, 0.03], side: [0, 0, 0.31, -0.25, 0.45, -0.45, 0.65, -0.25, 1, 0], roll: [0, 0, 0.31, -0.18, 0.45, -0.3, 0.7, -0.1, 1, 0],
  knL: [0, 0.6, 0.2, 0.4, 0.31, 0.55, 0.45, 0.62, 0.7, 0.35, 1, 0.12], lean: [0, 0.1, 0.31, -0.05, 0.45, 0.08, 0.7, 0.12, 1, 0.06],
  abL: [0, 0.2, 0.31, 1.35, 0.45, 1.45, 0.7, 0.8, 1, 0.15], abR: [0, 0.15, 0.31, 0.9, 0.45, 1.0, 0.7, 0.4, 1, 0.15], lift: [0, 0, 1, 0] });
// cross: approach at an angle, the hips open, the foot wrapped round the ball (the leg swings across the body) and the
// follow-through finishing across the standing leg, arms out
CLIPS.cross = Object.assign({}, CLIPS.shot, {
  abtR: [0, 0.02, 0.31, 0.3, 0.45, -0.12, 0.6, -0.38, 0.8, -0.2, 1, 0.02], yaw: [0, 0, 0.31, 0.3, 0.45, -0.1, 0.62, -0.38, 1, 0],
  tw: [0, 0, 0.31, 0.25, 0.45, -0.15, 0.62, -0.3, 1, 0], roll: [0, 0, 0.31, 0.15, 0.45, 0.22, 0.7, 0.08, 1, 0], lean: [0, 0.1, 0.31, -0.12, 0.45, 0.02, 0.62, 0.1, 1, 0.06],
  thR: [0, 0.35, 0.16, -0.08, 0.3, -0.7, 0.39, -0.12, 0.45, 0.45, 0.52, 1.0, 0.6, 1.1, 0.76, 0.35, 1, 0.08] });
// header (contact at 0.55 of 0.8 s): two-footed crouch and arm swing, take-off at 0.3, the apex at the contact (height
// scaled by o.hz, the ball's height), arched back then the neck and chest snapped through the ball, landing absorbed
CLIPS.header = both(both(both({ lift: [0, 0, 0.3, 0, 0.42, 0.75, 0.55, 1, 0.68, 0.75, 0.8, 0, 1, 0],
  lean: [0, 0.1, 0.2, 0.32, 0.3, 0.1, 0.46, -0.36, 0.6, 0.45, 0.8, 0.25, 1, 0.06], hd: [0, -0.1, 0.2, 0.12, 0.46, -0.5, 0.6, 0.62, 0.8, 0.2, 1, 0.05],
  thL: [0, 0.15, 0.2, 0.62, 0.3, 0.12, 0.55, 0.55, 0.8, 0.5, 1, 0.05], knL: [0, 0.3, 0.2, 1.0, 0.3, 0.2, 0.55, 1.15, 0.8, 0.8, 1, 0.1],
  thR: [0, 0.15, 0.2, 0.58, 0.3, 0.08, 0.55, 0.25, 0.8, 0.45, 1, 0.05], knR: [0, 0.3, 0.2, 0.95, 0.3, 0.15, 0.55, 0.7, 0.8, 0.75, 1, 0.1],
  ftL: [0, 0, 0.3, 0.55, 0.65, 0.4, 0.8, 0, 1, 0], ftR: [0, 0, 0.3, 0.55, 0.65, 0.4, 0.8, 0, 1, 0] },
  'sh', [0, 0.2, 0.2, -0.65, 0.33, 1.15, 0.55, 1.3, 0.8, 0.45, 1, 0.1]), 'ab', [0, 0.2, 0.2, 0.3, 0.55, 0.85, 0.8, 0.4, 1, 0.12]), 'el', [0, 0.4, 0.2, 0.3, 0.33, 1.0, 0.55, 1.4, 0.8, 0.6, 1, 0.25]);
// clearing header: the same jump, the head snapped up and through (height and distance, not down), arms wide
CLIPS.header_clear = Object.assign({}, CLIPS.header, { lean: [0, 0.1, 0.2, 0.3, 0.3, 0.05, 0.46, -0.42, 0.6, 0.12, 0.8, 0.15, 1, 0.06],
  hd: [0, -0.1, 0.2, 0.1, 0.46, -0.6, 0.6, 0.1, 0.8, 0.1, 1, 0.05] });
// diving header: a low ball met with the body launched flat, arms forward to land, then down on the turf (getup follows)
CLIPS.header_dive = both(both(both({ pitch: [0, 0.1, 0.25, 0.4, 0.45, 1.3, 0.75, 1.42, 1, 1.42], yw: [0, 0, 0.2, 0.6, 0.35, 1, 1, 1], yA: [0, 0.95, 0.25, 0.7, 0.45, 0.55, 0.75, 0.25, 1, 0.17],
  fwd: [0, 0, 0.45, 0.6, 0.8, 1.1, 1, 1.2], hd: [0, 0.1, 0.4, -0.55, 0.5, -0.3, 1, -0.6], lean: [0, 0.2, 0.45, 0.05, 1, 0],
  thL: [0, 0.4, 0.25, 0.7, 0.45, -0.1, 1, -0.05], knL: [0, 0.6, 0.25, 1.1, 0.45, 0.4, 1, 0.3], thR: [0, 0.2, 0.25, -0.3, 0.45, -0.15, 1, 0.05], knR: [0, 0.4, 0.25, 0.6, 0.45, 0.5, 1, 0.5] },
  'sh', [0, 0.3, 0.25, 0.9, 0.45, 2.3, 0.75, 2.5, 1, 2.3]), 'ab', [0, 0.2, 0.45, 0.45, 1, 0.35]), 'el', [0, 0.4, 0.45, 0.35, 0.75, 0.6, 1, 0.7]);
CLIPS.gkkick = CLIPS.shot; CLIPS.longpass = CLIPS.shot; CLIPS.parry = CLIPS.gkpar; CLIPS.gk_claimC = CLIPS.gk_claim;
const CH_NAMES = Object.keys(CH);
/** Clips struck with one foot (authored for the right; o.foot 'L' mirrors them). */
export const KICKS = /^(shot|shot_place|volley|cross|longpass|pass|gkkick)$/;
// compile: name → [[channel index, keys], ...]
const COMPILED = new Map();
function compiled(name) {
  let c = COMPILED.get(name); if (c) return c; const src = CLIPS[name]; if (!src) return null;
  c = []; for (const k of CH_NAMES) if (src[k]) c.push([CH[k], src[k]]); COMPILED.set(name, c); return c;
}

/**
 * Dive styles: the keeper flies along the goal line (render/anim.js keeperAt moves the body); contact at u = 0.55.
 * h: hip-height keys (a crouch to load, the push, the flight, the landing); r: body roll at full stretch (π/2 =
 * horizontal); one: a one-handed tip.
 */
const DIVE = {
  gkdM: { h: [0, STAND_Y, 0.15, 0.82, 0.3, 0.95, 0.55, 0.88, 0.85, 0.3, 1, 0.2], r: 1.42 },
  gkdL: { h: [0, STAND_Y, 0.15, 0.78, 0.3, 0.7, 0.55, 0.36, 0.85, 0.2, 1, 0.18], r: 1.5 },
  gkdH: { h: [0, STAND_Y, 0.15, 0.82, 0.3, 1.15, 0.55, 1.45, 0.85, 0.55, 1, 0.22], r: 1.3 },
  gktip: { h: [0, STAND_Y, 0.15, 0.82, 0.3, 1.2, 0.55, 1.5, 0.85, 0.6, 1, 0.22], r: 1.22, one: true },
};
DIVE.dive = DIVE.gkdM; DIVE.tip = DIVE.gktip;
// shared dive keys (u: 0 set, .15 load on the near leg, .3 push-off, .55 full stretch at the ball, .85 land, 1 settle)
const DK = {
  arm: [0, 0.45, 0.15, 0.25, 0.3, 1.5, 0.55, 3.02, 0.85, 2.9, 1, 2.75], el: [0, 0.6, 0.15, 0.5, 0.3, 0.45, 0.55, 0.04, 0.85, 0.15, 1, 0.3],
  thN: [0, 0.2, 0.15, 0.62, 0.3, 0.12, 0.55, 0.02, 0.85, 0.2, 1, 0.35], knN: [0, 0.35, 0.15, 1.05, 0.3, 0.15, 0.55, 0.06, 0.85, 0.45, 1, 0.75],
  thF: [0, 0.2, 0.15, 0.4, 0.3, 0.85, 0.55, 0.55, 0.85, 0.5, 1, 0.6], knF: [0, 0.35, 0.15, 0.75, 0.3, 1.25, 0.55, 0.85, 0.85, 0.95, 1, 1.05],
  abtF: [0, 0.08, 0.3, 0.38, 0.55, 0.42, 1, 0.15], lean: [0, 0.3, 0.15, 0.42, 0.3, 0.15, 0.55, 0, 0.85, 0.15, 1, 0.25],
  side: [0, 0, 0.3, 0.12, 0.55, 0.3, 1, 0.15], hd: [0, -0.2, 0.3, -0.05, 0.55, -0.12, 1, 0.1],
};

/**
 * One-shot clip pose. u = 0..1 phase of the clip (render/anim.js `phase`); o.side 'L'|'R' (keeper's own left/right),
 * o.t seconds (loops), o.seed (style), o.dv (legacy dive direction ±1). Unknown names fall back to idle.
 * @returns {boolean} true when the clip was recognised
 */
export function clipPose(P, name, u, o = {}) {
  neutral(P);
  const D = DIVE[name];
  if (D) {
    const s = (o.side ? (o.side === 'L' ? 1 : -1) : (o.dv || 1) > 0 ? -1 : 1);
    P[CH.roll] = s * kf([0, 0, 0.15, 0.06, 0.3, 0.42, 0.55, D.r, 0.85, D.r + 0.08, 1, D.r + 0.14], u);
    P[CH.yw] = kf([0, 0, 0.1, 1, 1, 1], u); P[CH.yA] = kf(D.h, u);
    const arm = kf(DK.arm, u), el = kf(DK.el, u);
    // the arm on the dive side leads at full stretch; the other comes over the top to the ball (a tip uses one hand)
    const arm2 = D.one ? kf([0, 0.45, 0.3, 0.9, 0.55, 0.7, 1, 0.6], u) : arm * 0.9, el2 = D.one ? 0.45 : el + 0.18; const ab2 = D.one ? 0.3 : kf([0, 0.1, 0.3, 0.2, 0.55, 0.5, 1, 0.35], u);
    if (s > 0) { P[CH.shL] = arm; P[CH.elL] = el; P[CH.shR] = arm2; P[CH.elR] = el2; P[CH.abL] = 0.22; P[CH.abR] = ab2; }
    else { P[CH.shR] = arm; P[CH.elR] = el; P[CH.shL] = arm2; P[CH.elL] = el2; P[CH.abR] = 0.22; P[CH.abL] = ab2; }
    // the near leg loads and pushes; the far leg drives up and over
    const near = s > 0 ? 0 : 4, far = s > 0 ? 4 : 0;
    P[near] = kf(DK.thN, u); P[near + 1] = kf(DK.knN, u); P[near + 2] = kf([0, 0, 0.3, 0.6, 0.55, 0.4, 1, 0.2], u);
    P[far] = kf(DK.thF, u); P[far + 1] = kf(DK.knF, u); P[far + 3] = kf(DK.abtF, u); P[far + 2] = 0.3;
    P[CH.lean] = kf(DK.lean, u); P[CH.side] = s * kf(DK.side, u); P[CH.hd] = kf(DK.hd, u); P[CH.hy] = s * 0.25 * sstep(u / 0.4);
    settle(P); return true;
  }
  if (name === 'celeb') {
    const t = o.t || 0; const st = (o.seed || 0) % 7; const j = Math.max(0, Math.sin(t * 6.5));
    if (st === 5 || st === 6) {   // 5: both arms up pointing to the sky, a slow jog; 6: a hand cupped to the ear at the crowd
      const ph = t * 7; for (let s = 0; s < 2; s++) { const f = ph + s * Math.PI; P[s ? 4 : 0] = 0.32 * Math.sin(f) + 0.12; P[s ? 5 : 1] = 0.3 + 0.75 * Math.max(0, Math.cos(f + 0.6)); }
      if (st === 5) { P[CH.shL] = P[CH.shR] = 2.85; P[CH.abL] = P[CH.abR] = 0.3 + 0.05 * Math.sin(t * 2); P[CH.elL] = P[CH.elR] = 0.15; P[CH.hd] = -0.6; P[CH.lean] = -0.12; }
      else { P[CH.shR] = 1.55; P[CH.abR] = 1.25; P[CH.elR] = 2.35; P[CH.shL] = 0.5; P[CH.abL] = 0.9; P[CH.elL] = 0.5; P[CH.hy] = -0.45 + 0.15 * Math.sin(t * 1.3); P[CH.side] = -0.12; P[CH.lean] = -0.05; }
      settle(P); P[CH.y] = Math.max(P[CH.y], 0.95); P[CH.lift] = 0.03 * j; P[CH.y] += P[CH.lift]; return true;
    }
    if (st === 3) {   // aeroplane: arms out, banking from side to side as he runs off
      P[CH.abL] = P[CH.abR] = 1.45; P[CH.shL] = P[CH.shR] = 0.15; P[CH.elL] = P[CH.elR] = 0.1; P[CH.side] = 0.3 * Math.sin(t * 2.2); P[CH.roll] = 0.12 * Math.sin(t * 2.2);
      P[CH.lean] = 0.12; P[CH.hd] = -0.2; const ph = t * 9; for (let s = 0; s < 2; s++) { const f = ph + s * Math.PI; P[s ? 4 : 0] = 0.45 * Math.sin(f) + 0.1; P[s ? 5 : 1] = 0.25 + 0.9 * Math.max(0, Math.cos(f + 0.6)); }
      settle(P); P[CH.y] = Math.max(P[CH.y], 0.92); return true;
    }
    if (st === 4) {   // fist pump: a crouch, the right fist driven down twice, a roar
      const pump = Math.pow(Math.max(0, Math.sin(t * 5)), 2); P[CH.thL] = P[CH.thR] = 0.45; P[CH.knL] = P[CH.knR] = 0.8; P[CH.abtL] = P[CH.abtR] = 0.2; P[CH.lean] = 0.25 - 0.3 * pump; P[CH.hd] = -0.5 * pump;
      P[CH.shR] = 0.6 + 0.9 * pump; P[CH.elR] = 1.9 - 0.5 * pump; P[CH.abR] = 0.4; P[CH.shL] = 0.4 + 0.8 * pump; P[CH.elL] = 1.7; P[CH.abL] = 0.5; P[CH.tw] = 0.25 * pump;
      settle(P); return true;
    }
    if (st === 0) { P[CH.shL] = P[CH.shR] = 2.7 + 0.2 * Math.sin(t * 6.5); P[CH.abL] = P[CH.abR] = 0.45; P[CH.elL] = P[CH.elR] = 0.35 + 0.35 * j; P[CH.lift] = 0.12 * j; }
    else if (st === 1) { P[CH.shR] = 2.8; P[CH.elR] = 0.6 + 0.6 * j; P[CH.abL] = 0.9; P[CH.shL] = 0.3; P[CH.lift] = 0.08 * j; P[CH.lean] = -0.1; }
    else { P[CH.abL] = P[CH.abR] = 1.35 + 0.1 * Math.sin(t * 3); P[CH.shL] = P[CH.shR] = 0.3; P[CH.lean] = -0.12; P[CH.hd] = -0.35; P[CH.yaw] = 0.25 * Math.sin(t * 1.6); }
    P[CH.thL] = 0.25 * j; P[CH.knL] = 0.5 * j; P[CH.thR] = 0.15 * j; P[CH.knR] = 0.35 * j;
    settle(P); return true;
  }
  const c = compiled(/^skill_/.test(name) ? 'skill' : name);
  if (!c) { settle(P); return false; }
  for (let i = 0; i < c.length; i++) P[c[i][0]] = kf(c[i][1], u);
  // headers: the jump reaches the ball (o.hz its height in metres: 0.12–0.62 m of lift; a ball at head height barely leaves the turf)
  if (/^header(_clear)?$/.test(name)) P[CH.lift] *= (o.hz != null ? clamp((o.hz - 1.55) / 0.9, 0.12, 0.62) : 0.36);
  if (o.side === 'R' && /^gk(blk|up|dC)$/.test(name)) mirror(P);
  if (o.foot === 'L' && KICKS.test(name)) mirror(P);   // struck with the left foot
  settle(P); return true;
}

/** Swap left and right (and negate sided values). Pure, in place. */
export function mirror(P) {
  for (const [l, r] of [[0, 4], [1, 5], [2, 6], [3, 7], [8, 11], [9, 12], [10, 13]]) { const a = P[l]; P[l] = P[r]; P[r] = a; }
  P[CH.tw] = -P[CH.tw]; P[CH.side] = -P[CH.side]; P[CH.roll] = -P[CH.roll]; P[CH.yaw] = -P[CH.yaw]; P[CH.lat] = -P[CH.lat]; P[CH.hy] = -P[CH.hy];
  return P;
}
/** out = a + (b − a)·w per channel. Pure apart from out. */
export function blendPose(out, a, b, w) { for (let i = 0; i < NCH; i++) out[i] = a[i] + (b[i] - a[i]) * w; return out; }

/**
 * Goal staging layered over the pose already in P (locomotion or a clip): the channels move toward a target by weight w.
 * role 1 scorer on his run (style 0/2: arms out like wings, banking; 1: one arm up pointing at the crowd), 2 a team-mate
 * holding the scorer (arms round him, leaning in, head on his shoulder), 3 the side that conceded (head down; o.seed picks
 * head dropped / hands on the head / a slump / hands on the knees). o.t seconds (sway). Pure apart from P.
 * @param {Float32Array|number[]} P @param {number} role @param {{w:number, style?:number, seed?:number, t?:number, sp?:number}} o sp: m/s (role 3: hands on knees only when standing)
 */
export function goalPose(P, role, o) {
  const w = Math.max(0, Math.min(1, o.w || 0)); if (w <= 0) return P; const t = o.t || 0;
  const to = (ch, v) => { P[ch] += (v - P[ch]) * w; };
  if (role === 1) {
    if (o.style === 1) { to(CH.shR, 2.75); to(CH.elR, 0.22); to(CH.abR, 0.3); to(CH.shL, 0.35); to(CH.abL, 1.05); to(CH.elL, 0.35); to(CH.hd, -0.3); }
    else { to(CH.abL, 1.42); to(CH.abR, 1.42); to(CH.shL, 0.18); to(CH.shR, 0.18); to(CH.elL, 0.12); to(CH.elR, 0.12); to(CH.hd, -0.22);
      P[CH.side] += 0.24 * Math.sin(t * 2.3) * w; P[CH.roll] += 0.1 * Math.sin(t * 2.3) * w; }
  } else if (role === 2) {
    const b = 0.06 * Math.sin(t * 5.5);
    to(CH.shL, 1.3 + b); to(CH.shR, 1.25 - b); to(CH.abL, 0.5); to(CH.abR, 0.45); to(CH.elL, 1.15); to(CH.elR, 1.05);
    to(CH.lean, 0.26); to(CH.hd, 0.22); to(CH.tw, 0.12); P[CH.y] -= P[CH.lift] * w; P[CH.lift] *= 1 - w;   // feet on the ground while holding him
  } else if (role === 3) {
    // silhouettes that read at broadcast distance: a stoop with the head dropped, hands on the head, a deep slump,
    // and (standing only) bent double with the hands on the knees
    let k = (o.seed || 0) % 4; if (k === 3 && (o.sp || 0) > 1.2) k = 2;
    if (k === 0) { to(CH.shL, 0.05); to(CH.shR, 0.05); to(CH.abL, 0.78); to(CH.abR, 0.78); to(CH.elL, 1.75); to(CH.elR, 1.75); to(CH.hd, 0.72); to(CH.lean, 0.2); }
    else if (k === 1) { to(CH.shL, 2.35); to(CH.shR, 2.35); to(CH.abL, 1.1); to(CH.abR, 1.1); to(CH.elL, 2.45); to(CH.elR, 2.45); to(CH.hd, 0.48); to(CH.lean, 0.08); }
    else if (k === 2) { to(CH.shL, 0.04); to(CH.shR, 0.04); to(CH.abL, 0.12); to(CH.abR, 0.12); to(CH.elL, 0.25); to(CH.elR, 0.25); to(CH.hd, 0.85); to(CH.lean, 0.32); to(CH.tw, 0.08 * Math.sin(t * 0.7)); }
    else { const y0 = P[CH.y]; to(CH.thL, 0.62); to(CH.thR, 0.58); to(CH.knL, 0.95); to(CH.knR, 0.9); to(CH.lean, 0.82); to(CH.hd, 0.3);
      to(CH.shL, 0.95); to(CH.shR, 0.95); to(CH.abL, 0.22); to(CH.abR, 0.22); to(CH.elL, 0.15); to(CH.elR, 0.15); to(CH.yw, 0);
      settle(P); P[CH.y] = y0 + (P[CH.y] - y0) * w; }
  }
  return P;
}

/** Head-coach gestures (render3d/pitch3d.js touchline coaches): COACH_G[name] = id for coachPose. */
export const COACH_G = { none: 0, fold: 1, point: 2, clap: 3, spread: 4, fists: 5, head: 6, behind: 7, hips: 8 };
/**
 * A head coach's touchline gesture layered over his standing / walking pose (P from locomotion), by weight o.w:
 * 1 forearms folded across the waist, 2 pointing out to the pitch with the right arm (a short beckon), 3 clapping, 4 both arms spread
 * ("come on!"), 5 both fists up (his side scored, with a pump), 6 hands on the head (a miss / conceding), 7 hands
 * behind the back, 8 hands on the hips. o.t seconds (pump, claps, beckon). Pure apart from P.
 * @param {Float32Array|number[]} P @param {number} g @param {{w:number, t?:number}} o
 */
export function coachPose(P, g, o) {
  const w = clamp(o.w || 0, 0, 1); if (w <= 0 || !g) return P; const t = o.t || 0;
  const to = (ch, v) => { P[ch] += (v - P[ch]) * w; };
  if (g === 1) { to(CH.shL, -0.12); to(CH.shR, -0.12); to(CH.abL, 0.72); to(CH.abR, 0.72); to(CH.elL, 1.7); to(CH.elR, 1.7); to(CH.lean, -0.02); }
  else if (g === 2) { const b = 0.18 * Math.max(0, Math.sin(t * 5.2)); to(CH.shR, 1.42 + b * 0.3); to(CH.abR, 0.38); to(CH.elR, 0.1 + b); to(CH.shL, 0.05); to(CH.abL, 0.2); to(CH.elL, 0.5); to(CH.tw, -0.18); to(CH.lean, 0.06); }
  else if (g === 3) { const c = 0.5 + 0.5 * Math.cos(t * 2 * Math.PI * 2.1); to(CH.shL, 0.95); to(CH.shR, 0.95); to(CH.elL, 1.25); to(CH.elR, 1.25); to(CH.abL, 0.04 + 0.3 * c); to(CH.abR, 0.04 + 0.3 * c); }
  else if (g === 4) { to(CH.shL, 0.55); to(CH.shR, 0.55); to(CH.abL, 0.55); to(CH.abR, 0.55); to(CH.elL, 0.45); to(CH.elR, 0.45); to(CH.lean, -0.04); to(CH.hd, -0.12); }
  else if (g === 5) { const pm = 0.16 * Math.sin(t * 7.5); to(CH.shL, 2.7 + pm); to(CH.shR, 2.7 - pm); to(CH.abL, 0.42); to(CH.abR, 0.42); to(CH.elL, 0.55); to(CH.elR, 0.55); to(CH.hd, -0.3); to(CH.lean, -0.08); }
  else if (g === 6) { to(CH.shL, 2.35); to(CH.shR, 2.35); to(CH.abL, 1.1); to(CH.abR, 1.1); to(CH.elL, 2.45); to(CH.elR, 2.45); to(CH.hd, 0.3); to(CH.lean, 0.05); }
  else if (g === 8) { to(CH.shL, -0.35); to(CH.shR, -0.35); to(CH.abL, 0.68); to(CH.abR, 0.68); to(CH.elL, 1.95); to(CH.elR, 1.95); to(CH.lean, -0.02); }
  else if (g === 7) { to(CH.shL, -0.42); to(CH.shR, -0.42); to(CH.abL, 0.1); to(CH.abR, 0.1); to(CH.elL, 0.9); to(CH.elR, 0.9); to(CH.lean, 0.03); }
  return P;
}

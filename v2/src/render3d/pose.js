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
/** Stride (metres per full two-step cycle) at a ground speed (m/s). Pure. */
export function cycleLen(sp) {
  if (sp <= 1.5) return 1.0 + 0.37 * sp;
  if (sp <= 4) return 1.555 + (sp - 1.5) * 0.56;
  return Math.min(4.0, 2.955 + (sp - 4) * 0.2);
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

/**
 * Locomotion pose: idle (sp ≈ 0) through walk, jog and run to sprint. ph = cycle phase (radians, advanced by
 * odometer / cycleLen(sp) · 2π by the caller), sp = ground speed m/s.
 * Dribbling (o.dribble) adds a touch once a cycle with o.foot ('L'|'R', default 'R') at phase ≈ 3π/2 for the right foot
 * (π/2 for the left): the foot meets the ball as it reaches out (see dribbleOffset).
 * @param {Float32Array} P @param {number} ph @param {number} sp @param {{t?:number, dribble?:boolean, gk?:boolean, foot?:string}} [o]
 * @example const P = newPose(); locomotion(P, 1.2, 6.5); // a running frame
 */
export function locomotion(P, ph, sp, o = {}) {
  neutral(P);
  const t = o.t || 0; const w = sstep(sp / 1.4); const run = sstep((sp - 2.4) / 2.4); const spr = sstep((sp - 6.2) / 1.8);
  const C = cycleLen(sp); const dr = o.dribble ? 1 : 0; const tf = o.foot === 'L' ? 0 : 1;   // touch foot (0 left, 1 right)
  const A = clamp(C / (TAU * (LEG.LT + LEG.LS)), 0, 0.8) * w * (dr ? 0.85 : 1);
  for (let s = 0; s < 2; s++) {
    const f = ph + s * Math.PI; const sw = Math.max(0, Math.cos(f + 0.5 + 0.45 * run));   // swing: knee folds after toe-off, reaches out before the strike
    let th = A * Math.sin(f) + run * 0.14; let kn = 0.07 + (0.1 * w + 0.28 * run) * Math.max(0, -Math.cos(f)) + (0.6 * w + 1.15 * run + 0.3 * spr) * Math.pow(sw, 1.2);
    // ankle: toe-off push (plantar flexion behind the body), heel first at the strike (dorsiflexion as the foot reaches out)
    let ft = (0.3 * w + 0.35 * run) * Math.max(0, Math.sin(-f)) * Math.max(0, Math.cos(f + 0.6));
    const strike = Math.exp(-Math.pow(wrapPi(f - Math.PI / 2 + 0.25), 2) * 6); ft -= (0.22 * w - 0.08 * spr) * strike;
    let abt = 0.04 - 0.02 * run;
    // dribble touch: once a cycle the touch foot reaches a little further, ankle locked and toe down, inside of the foot
    if (dr && s === tf) { const k = Math.exp(-Math.pow(wrapPi(f - Math.PI / 2), 2) * 5) * (0.6 + 0.4 * w);
      th += 0.16 * k; kn = kn * (1 - 0.45 * k) + 0.12 * k; ft = ft * (1 - k) + 0.32 * k; abt -= 0.06 * k; }
    const b = s ? 4 : 0; P[b] = th; P[b + 1] = kn; P[b + 2] = ft; P[b + 3] = abt;
    // arms swing against the same-side leg from the shoulder; the elbow folds more on the forward swing; at speed the
    // hands come across the body a little (never exaggerated)
    const a = s ? 11 : 8; const armA = 0.24 * w + 0.32 * run + 0.22 * spr; const fwd = Math.max(0, -Math.sin(f));
    P[a] = -armA * Math.sin(f) + 0.05 * run - 0.04 * w; P[a + 1] = 0.2 + 0.18 * w + 0.85 * run + 0.15 * spr + (0.1 * w + 0.3 * run) * fwd;
    P[a + 2] = 0.1 + 0.07 * run - 0.07 * run * fwd + (dr ? 0.12 : 0);
  }
  P[CH.lean] = 0.04 + 0.08 * w + 0.1 * run + 0.12 * spr + (dr ? 0.07 : 0);
  // pelvis turns with the forward leg, shoulders counter-rotate; the hip drops a touch on the swing side; a little sway
  P[CH.yaw] = -(0.07 * w + 0.05 * run) * Math.sin(ph);
  P[CH.tw] = (0.17 * w + 0.11 * run) * Math.sin(ph);
  P[CH.roll] = 0.03 * w * Math.cos(ph) * (1 - 0.6 * run);
  P[CH.lat] = 0.012 * w * (1 - run) * Math.cos(ph);
  P[CH.hd] = -P[CH.lean] * 0.55 + (dr ? 0.22 : 0); P[CH.hy] = -(P[CH.yaw] + P[CH.tw]) * 0.8;
  P[CH.lift] = run * 0.05 * Math.max(0, -Math.cos(2 * ph)) - 0.02 * run;
  if (w < 1) {   // idle: breathing, a slow weight shift and a glance round
    const k = 1 - w; P[CH.lean] += k * 0.015 * Math.sin(t * 1.7); P[CH.roll] += k * 0.025 * Math.sin(t * 0.45); P[CH.lat] += k * 0.02 * Math.sin(t * 0.45);
    P[CH.shL] += k * 0.03 * Math.sin(t * 1.7); P[CH.shR] += k * 0.03 * Math.sin(t * 1.7 + 0.4);
    P[CH.abtL] += k * 0.05; P[CH.abtR] += k * 0.05; P[CH.knL] += k * 0.05 * (1 + Math.sin(t * 0.45)); P[CH.knR] += k * 0.05 * (1 - Math.sin(t * 0.45));
    if (o.gk) { P[CH.knL] += k * 0.25; P[CH.knR] += k * 0.25; P[CH.thL] += k * 0.18; P[CH.thR] += k * 0.18; P[CH.lean] += k * 0.12; P[CH.abL] += k * 0.18; P[CH.abR] += k * 0.18; P[CH.elL] += k * 0.4; P[CH.elR] += k * 0.4; P[CH.shL] += k * 0.25; P[CH.shR] += k * 0.25; P[CH.abtL] += k * 0.08; P[CH.abtR] += k * 0.08; }
  }
  settle(P);
  // flight phase of a run: both legs are folded, so the lower-foot rule would sink the body; it floats instead
  if (run > 0) P[CH.y] = Math.max(P[CH.y], 0.9 - 0.03 * spr + P[CH.lift] * 0.5);
  return P;
}

/**
 * Where a dribbled ball sits relative to the carrier for a cycle phase and speed (pure): out[0] metres ahead of the
 * pelvis, out[1] metres toward the figure's left. Nearest at the touch (the touch foot reaching out, see locomotion),
 * then it rolls ahead and the player catches up with it.
 * @param {number} ph @param {number} sp @param {string} [foot] 'L'|'R' @param {number[]} [out]
 * @example dribbleOffset(1.5 * Math.PI, 5)[0] // ≈ 0.42 (touch)
 */
export function dribbleOffset(ph, sp, foot = 'R', out = [0, 0]) {
  const tp = foot === 'L' ? Math.PI / 2 : 1.5 * Math.PI; const u = (((ph - tp) / TAU) % 1 + 1) % 1;   // 0 at the touch
  const k = clamp(sp / 4.5, 0, 1); const reach = 0.3 + 0.16 * k;
  out[0] = reach + (0.18 + 0.55 * k) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 1.3);
  out[1] = (foot === 'L' ? 1 : -1) * (0.07 - 0.04 * u);
  return out;
}

// ---------------- clips: keyframed channels (u = 0..1 over the clip; smoothstep between keys) ----------------
/** Value of flat key list [u0, v0, u1, v1, ...] at u (smoothstep between neighbours, held at the ends). Pure. */
export function kf(k, u) {
  if (u <= k[0]) return k[1]; const n = k.length;
  for (let i = 2; i < n; i += 2) if (u <= k[i]) { const u0 = k[i - 2]; return k[i - 1] + (k[i + 1] - k[i - 1]) * sstep((u - u0) / Math.max(1e-6, k[i] - u0)); }
  return k[n - 1];
}
const both = (o, ch, keys) => { o[ch + 'L'] = keys; o[ch + 'R'] = keys; return o; };
const ARMS_BAL = { abL: [0, 0.15, 0.5, 0.75, 1, 0.15], abR: [0, 0.15, 0.5, 0.45, 1, 0.15], elL: [0, 0.3, 1, 0.3], elR: [0, 0.3, 1, 0.3] };
/** Clip channel keys. Missing channels keep the neutral value. `ground` false: the clip sets the height (yA/yw). */
export const CLIPS = {
  pass: Object.assign({ thR: [0, 0, 0.3, -0.45, 0.5, 0.35, 0.72, 0.62, 1, 0.05], knR: [0, 0.1, 0.3, 1.25, 0.5, 0.15, 0.72, 0.3, 1, 0.08], abtR: [0, 0, 0.45, 0.12, 1, 0],
    thL: [0, 0.05, 0.5, 0.22, 1, 0.04], knL: [0, 0.1, 0.5, 0.32, 1, 0.08], shL: [0, 0, 0.5, 0.3, 1, 0], shR: [0, 0, 0.5, -0.3, 1, 0],
    lean: [0, 0.08, 0.5, 0.04, 1, 0.06], tw: [0, 0, 0.35, -0.22, 0.6, 0.18, 1, 0], hd: [0, 0.2, 0.5, 0.35, 1, 0.12] }, ARMS_BAL),
  shot: { thR: [0, 0, 0.35, -0.6, 0.55, 0.55, 0.78, 1.2, 1, 0.08], knR: [0, 0.1, 0.35, 1.55, 0.55, 0.12, 0.78, 0.25, 1, 0.08],
    thL: [0, 0.05, 0.55, 0.32, 0.8, 0.18, 1, 0.04], knL: [0, 0.1, 0.55, 0.42, 1, 0.08], abL: [0, 0.2, 0.55, 1.05, 1, 0.15], shL: [0, 0, 0.55, 0.45, 1, 0],
    shR: [0, 0, 0.4, 0.3, 0.55, -0.45, 1, 0], abR: [0, 0.2, 0.55, 0.55, 1, 0.15], elL: [0, 0.3, 1, 0.3], elR: [0, 0.3, 1, 0.3],
    lean: [0, 0.1, 0.45, 0, 0.6, -0.1, 0.8, 0.14, 1, 0.06], tw: [0, 0, 0.4, -0.32, 0.62, 0.28, 1, 0], hd: [0, 0.2, 0.55, 0.38, 1, 0.1], fwd: [0, 0, 0.6, 0.18, 1, 0] },
  header: both(both(both({ lift: [0, 0, 0.5, 0.36, 1, 0], lean: [0, 0.1, 0.42, -0.25, 0.55, 0.35, 1, 0.08], hd: [0, -0.2, 0.45, -0.4, 0.55, 0.55, 1, 0.1],
    thL: [0, 0.1, 0.5, 0.55, 1, 0.05], knL: [0, 0.3, 0.5, 1.1, 1, 0.1], thR: [0, 0.1, 0.5, 0.3, 1, 0.05], knR: [0, 0.3, 0.5, 0.8, 1, 0.1] },
  'sh', [0, 0.3, 0.5, 1.3, 1, 0.1]), 'ab', [0, 0.2, 0.5, 0.55, 1, 0.12]), 'el', [0, 0.4, 0.5, 0.9, 1, 0.2]),
  tackle: { thR: [0, 0, 0.5, 0.95, 1, 0.15], knR: [0, 0.3, 0.5, 0.1, 1, 0.15], thL: [0, 0.1, 0.5, -0.2, 1, 0.05], knL: [0, 0.2, 0.5, 0.95, 1, 0.1],
    lean: [0, 0.15, 0.5, 0.35, 1, 0.1], abL: [0, 0.2, 0.5, 0.6, 1, 0.15], abR: [0, 0.2, 0.5, 0.4, 1, 0.15], shL: [0, 0, 0.5, 0.35, 1, 0], fwd: [0, 0, 0.5, 0.25, 1, 0] },
  slide: { pitch: [0, 0, 0.3, -1.05, 1, -1.2], roll: [0, 0, 0.35, 0.45, 1, 0.55], yw: [0, 0, 0.25, 1, 1, 1], yA: [0, 1, 0.3, 0.38, 0.5, 0.22, 1, 0.2],
    thR: [0, 0, 0.45, 1.25, 1, 1.25], knR: [0, 0.2, 0.45, 0.05, 1, 0.08], thL: [0, 0, 0.45, 0.9, 1, 0.85], knL: [0, 0.3, 0.45, 1.4, 1, 1.4],
    shL: [0, 0, 0.45, -0.55, 1, -0.45], abL: [0, 0.2, 0.45, 0.8, 1, 0.7], shR: [0, 0, 0.45, 0.6, 1, 0.4], abR: [0, 0.2, 0.45, 0.5, 1, 0.5],
    lean: [0, 0.2, 0.45, 0.55, 1, 0.45], hd: [0, 0, 1, 0.3], fwd: [0, 0, 0.5, 1.2, 1, 1.5] },
  fall: both(both({ pitch: [0, 0, 1, 1.42], yw: [0, 0, 0.3, 1, 1, 1], yA: [0, 1, 1, 0.17], thL: [0, 0, 1, -0.05], thR: [0, 0, 1, 0.1], knL: [0, 0.1, 1, 0.3], knR: [0, 0.1, 1, 0.5], hd: [0, 0, 1, -0.7] },
    'sh', [0, 0.2, 1, 2.3]), 'el', [0, 0.3, 1, 0.7]),
  getup: { pitch: [0, 0.5, 0.6, 0.25, 1, 0], yw: [0, 1, 0.7, 1, 1, 0], yA: [0, 0.35, 0.5, 0.6, 1, 1], thL: [0, 1.6, 0.6, 1.0, 1, 0.03], knL: [0, 1.9, 0.6, 1.4, 1, 0.06],
    thR: [0, 1.2, 0.6, 0.6, 1, 0.03], knR: [0, 1.9, 0.6, 1.0, 1, 0.06], lean: [0, 0.6, 1, 0.04], shL: [0, 0.6, 1, 0], shR: [0, 0.4, 1, 0], abL: [0, 0.4, 1, 0.12], abR: [0, 0.4, 1, 0.12] },
  stumble: { lean: [0, 0, 0.3, 0.45, 1, 0.05], abL: [0, 0.2, 0.3, 0.7, 1, 0.12], abR: [0, 0.2, 0.3, 0.7, 1, 0.12], shL: [0, 0, 0.3, 0.4, 1, 0], shR: [0, 0, 0.3, 0.4, 1, 0],
    thL: [0, 0, 0.35, 0.45, 1, 0.03], knL: [0, 0.1, 0.35, 0.6, 1, 0.06], fwd: [0, 0, 0.5, 0.3, 1, 0] },
  def_beaten: { yaw: [0, 0, 0.4, 0.85, 1, 0.3], lean: [0, 0.1, 0.3, -0.2, 1, 0.05], thL: [0, 0, 0.4, 0.3, 1, 0], knL: [0, 0.1, 0.4, 0.55, 1, 0.06],
    abL: [0, 0.15, 0.4, 0.55, 1, 0.12], abR: [0, 0.15, 0.4, 0.5, 1, 0.12] },
  throwin: both(both(both({ lean: [0, -0.15, 0.45, -0.32, 0.62, 0.25, 1, 0.08], thR: [0, 0, 0.62, 0.32, 1, 0.03], knR: [0, 0.1, 0.62, 0.2, 1, 0.06], hd: [0, -0.2, 0.62, 0.1, 1, 0] },
    'sh', [0, 2.85, 0.45, 3.0, 0.62, 2.1, 1, 0.6]), 'el', [0, 1.35, 0.45, 1.6, 0.62, 0.25, 1, 0.3]), 'ab', [0, 0.15, 1, 0.12]),
  gkthrow: { shR: [0, 0.3, 0.35, -0.9, 0.6, 2.4, 1, 0.6], abR: [0, 0.3, 0.35, 0.9, 0.6, 0.3, 1, 0.15], elR: [0, 0.3, 0.35, 0.4, 0.6, 0.1, 1, 0.2],
    shL: [0, 0.3, 0.5, 1.2, 1, 0.2], lean: [0, 0, 0.4, -0.2, 0.7, 0.35, 1, 0.08], tw: [0, 0, 0.4, 0.5, 0.7, -0.4, 1, 0], thL: [0, 0, 0.6, 0.5, 1, 0.1], knL: [0, 0.1, 0.6, 0.4, 1, 0.1] },
  gk_roll: { lean: [0, 0.1, 0.6, 0.85, 1, 0.15], thL: [0, 0.1, 0.6, 0.9, 1, 0.08], knL: [0, 0.2, 0.6, 1.1, 1, 0.1], thR: [0, 0, 0.6, -0.35, 1, 0], knR: [0, 0.2, 0.6, 0.6, 1, 0.1],
    shR: [0, 0.3, 0.35, -0.6, 0.62, 0.6, 1, 0.3], elR: [0, 0.2, 1, 0.2], shL: [0, 0.2, 0.6, 0.5, 1, 0.1] },
  gkcatch: both(both(both(both(both({ lean: [0, 0.1, 0.55, 0.45, 1, 0.2] }, 'sh', [0, 0.4, 0.55, 1.1, 1, 0.75]), 'el', [0, 0.5, 0.55, 1.4, 1, 1.75]), 'ab', [0, 0.2, 0.55, 0.02, 1, -0.02]),
    'kn', [0, 0.2, 0.55, 0.6, 1, 0.3]), 'th', [0, 0.1, 0.55, 0.5, 1, 0.2]),
  gk_hold: both(both(both({ lean: [0, 0.06, 1, 0.06], hd: [0, 0.1, 1, 0.1] }, 'sh', [0, 0.6, 1, 0.6]), 'el', [0, 1.9, 1, 1.9]), 'ab', [0, -0.04, 1, -0.04]),
  gk_ready: both(both(both(both(both(both({ lean: [0, 0.35, 1, 0.35], hd: [0, -0.25, 1, -0.25] }, 'kn', [0, 0.6, 1, 0.6]), 'th', [0, 0.45, 1, 0.45]), 'sh', [0, 0.45, 1, 0.45]),
    'ab', [0, 0.5, 1, 0.5]), 'el', [0, 0.55, 1, 0.55]), 'abt', [0, 0.16, 1, 0.16]),
  gk_punch: both(both(both(both({ lift: [0, 0, 0.6, 0.42, 1, 0], lean: [0, 0.1, 0.6, -0.1, 1, 0.05] }, 'sh', [0, 0.5, 0.6, 2.9, 1, 0.4]), 'el', [0, 1.5, 0.6, 0, 1, 0.3]),
    'th', [0, 0.1, 0.6, 0.4, 1, 0.05]), 'kn', [0, 0.2, 0.6, 0.8, 1, 0.08]),
  gk_claim: both(both({ lift: [0, 0, 0.65, 0.48, 1, 0], thR: [0, 0.1, 0.65, 0.65, 1, 0.05], knR: [0, 0.2, 0.65, 1.05, 1, 0.08], thL: [0, 0.1, 0.65, 0.2, 1, 0.05], knL: [0, 0.2, 0.65, 0.35, 1, 0.08] },
    'sh', [0, 0.4, 0.65, 2.75, 1, 0.9]), 'el', [0, 1, 0.65, 0.3, 1, 1.6]),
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
CLIPS.gkkick = CLIPS.shot; CLIPS.longpass = CLIPS.shot; CLIPS.parry = CLIPS.gkpar; CLIPS.gk_claimC = CLIPS.gk_claim;
const CH_NAMES = Object.keys(CH);
// compile: name → [[channel index, keys], ...]
const COMPILED = new Map();
function compiled(name) {
  let c = COMPILED.get(name); if (c) return c; const src = CLIPS[name]; if (!src) return null;
  c = []; for (const k of CH_NAMES) if (src[k]) c.push([CH[k], src[k]]); COMPILED.set(name, c); return c;
}

/** Dive styles: keeper flies along the goal line; contact at u = 0.55. */
const DIVE = {
  gkdM: { h: [0, STAND_Y, 0.3, 1.0, 0.55, 0.85, 0.85, 0.3, 1, 0.2], r: 1.4 },
  gkdL: { h: [0, STAND_Y, 0.3, 0.7, 0.55, 0.36, 1, 0.18], r: 1.5 },
  gkdH: { h: [0, STAND_Y, 0.3, 1.2, 0.55, 1.45, 0.85, 0.55, 1, 0.22], r: 1.3 },
  gktip: { h: [0, STAND_Y, 0.3, 1.25, 0.55, 1.5, 0.85, 0.6, 1, 0.22], r: 1.25, one: true },
};
DIVE.dive = DIVE.gkdM; DIVE.tip = DIVE.gktip;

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
    P[CH.roll] = s * kf([0, 0, 0.18, 0.25, 0.55, D.r, 1, 1.55], u);
    P[CH.yw] = kf([0, 0, 0.12, 1, 1, 1], u); P[CH.yA] = kf(D.h, u);
    const arm = kf([0, 0.4, 0.42, 2.9, 1, 2.75], u); const el = kf([0, 0.5, 0.5, 0.08, 1, 0.3], u);
    // the arm on the dive side reaches furthest; a tip-over uses that arm only
    if (s > 0) { P[CH.shL] = arm; P[CH.elL] = el; P[CH.shR] = D.one ? 0.6 : arm * 0.92; P[CH.elR] = D.one ? 0.4 : el + 0.1; P[CH.abL] = 0.25; P[CH.abR] = 0.1; }
    else { P[CH.shR] = arm; P[CH.elR] = el; P[CH.shL] = D.one ? 0.6 : arm * 0.92; P[CH.elL] = D.one ? 0.4 : el + 0.1; P[CH.abR] = 0.25; P[CH.abL] = 0.1; }
    const lead = s > 0 ? 0 : 4, trail = s > 0 ? 4 : 0;
    P[lead] = kf([0, 0.1, 0.3, 0.5, 0.6, 0.15, 1, 0.2], u); P[lead + 1] = kf([0, 0.4, 0.3, 0.9, 0.6, 0.2, 1, 0.35], u);
    P[trail] = kf([0, 0.1, 0.55, 0.35, 1, 0.5], u); P[trail + 1] = kf([0, 0.4, 0.55, 0.9, 1, 1.0], u);
    P[CH.lean] = kf([0, 0.25, 0.55, 0.05, 1, 0.2], u); P[CH.side] = s * kf([0, 0, 0.55, 0.25, 1, 0.1], u); P[CH.hd] = -0.2;
    settle(P); return true;
  }
  if (name === 'celeb') {
    const t = o.t || 0; const st = (o.seed || 0) % 5; const j = Math.max(0, Math.sin(t * 6.5));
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
  if (o.side === 'R' && /^gk(blk|up|dC)$/.test(name)) mirror(P);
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

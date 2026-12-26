/**
 * Ball at the carrier's feet in the 3D view (pure maths, no three.js; rendering only, the engine is untouched).
 *
 * The ball is a small rolling body in pitch space: between touches it rolls ahead with friction, and each touch is
 * timed to a foot contact of the run cycle (pose.js locomotion: the left foot lands at phase π/2, the right at 3π/2,
 * modulo 2π). At a touch the foot meets the ball and knocks it so that it rolls to where the same foot will meet it N
 * steps later (where the carrier will be then, read ahead on the tape when it is there):
 *   walking or closely marked: a touch every step or two, the ball kept at the boots
 *   jogging: every 2–4 steps; sprinting into space: 4–5 steps, a longer knock-on
 *   turning: an early touch, the ball cut with the inside or the outside of the foot into the new line
 *   take-on (engine 'dribble' event): a shoulder drop toward the defender, then a burst knock past him the other way
 * The drawn ball never strays more than BOUND metres from the engine's ball (the sim keeps it 0.55 m ahead of the
 * carrier), so passes and shots still start where the sim says.
 *
 *   const D = createDribble();
 *   stepDribble(D, { pid, px, py, ang, sp, ph, vx, vy, ex, ey, foot, press, ks, t, ahead, take }, dt);   // D.x, D.y; D.nPh / D.nS (next touch)
 * @module render3d/dribble
 */
import { cycleLen, DRIB_K } from './pose.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const shortest = (a, b) => { let d = b - a; d -= TAU * Math.round(d / TAU); return d; };

/** Rolling deceleration on grass (m/s²), the most the drawn ball strays from the engine ball (m), the body's front (m). */
export const DRB = { A: 3, BOUND: 0.6, FRONT: 0.32 };

/** Phase of the first contact of foot s (0 left, 1 right) at or after phase ph (absolute, unwrapped). Pure. */
export function nextContact(ph, s) { const c = Math.PI / 2 + s * Math.PI; return c + Math.ceil((ph - c) / TAU - 1e-9) * TAU; }

/** Seconds per step (half a run cycle) at speed sp, with the shorter dribbling stride. Pure. */
export function stepTime(sp) { const s = Math.max(0.3, sp); return cycleLen(s) * DRIB_K / 2 / s; }

/**
 * Where foot s meets the ball for a carrier at (px, py) facing ang (pitch radians) at speed sp, drawn ks times life
 * size: reaching ahead of the pelvis (as pose.js dribbleOffset) and a few cm to that foot's side. Writes out[0..1].
 */
export function footPoint(px, py, ang, sp, s, ks, out) {
  const reach = (0.3 + 0.16 * clamp(sp / 4.5, 0, 1)) * ks, lat = (s ? -0.07 : 0.07) * ks;   // figure left = (sin a, −cos a)
  const c = Math.cos(ang), n = Math.sin(ang);
  out[0] = px + c * reach + n * lat; out[1] = py + n * reach - c * lat; return out;
}

/**
 * Launch speed for a ball that should cover d metres in T seconds rolling at deceleration a; a short knock that would
 * stop on the way is given the speed to stop exactly there (it waits for the foot). Pure.
 */
export function knockSpeed(d, T, a = DRB.A) { const u = d / T + a * T / 2; return u >= a * T ? u : Math.sqrt(2 * a * Math.max(0, d)); }

/**
 * Steps until the next touch (pure): walking or closely marked: 1–2; jogging: 2–3 (more in space); sprinting into
 * space: 4–5. press: metres to the nearest opponent; turning: the run is bending (close control).
 */
export function touchSteps(sp, press, turning) {
  let n = sp < 1.6 ? 2 : sp < 4.6 ? 2 + (press > 5 ? 1 : 0) + (sp > 3.6 && press > 9 ? 1 : 0) : 3 + (press > 6 ? 1 : 0) + (press > 11 ? 1 : 0);
  if (press < 2.6) n = Math.max(1, n - 1);
  if (turning) n = Math.min(n, 2);
  return n;
}

/** Fresh state for one carrier at a time. */
export function createDribble() {
  return { pid: /** @type {number|null} */ (null), x: 0, y: 0, vx: 0, vy: 0, nPh: 0, nS: 1, lPh: -1e9, lS: 1, cut: 0, lCut: 0, lAng: 0, takeT: -1, fT: -1, feint: 0, fSide: 0, burst: 0, live: false, t: 0 };
}

const F = [0, 0], A = [0, 0, 0];
/**
 * One frame of the carried ball. I: pid, drawn carrier (px, py), heading ang, speed sp, run phase ph (absolute),
 * velocity (vx, vy), engine ball (ex, ey) in the drawn frame, preferred foot ('L'|'R'), press (m to the nearest
 * opponent), ks (drawn size), t (view time), ahead(T) → [x, y, ang] of the carrier T s ahead (or null), take
 * ({t, side, ok} take-on at view time t, defender on the figure's left side = +1) or null, bx/by (drawn ball, for the
 * first frame). Returns D.
 */
export function stepDribble(D, I, dt) {
  const pref = I.foot === 'L' ? 0 : 1, ks = I.ks || 1;
  if (D.pid !== I.pid || !D.live || I.reset) {   // picked up: from where the drawn ball is now, first touch with the preferred foot
    D.pid = I.pid; D.live = true; D.x = I.bx != null ? I.bx : I.ex; D.y = I.by != null ? I.by : I.ey; D.vx = I.vx; D.vy = I.vy;
    D.nS = pref; D.nPh = nextContact(I.ph + 0.9, pref); D.lPh = -1e9; D.cut = 0; D.lCut = 0; D.lAng = I.ang; D.feint = 0; D.burst = 0; D.takeT = -1; D.fT = -1;
  }
  D.t = I.t;
  // roll with friction
  const v = Math.hypot(D.vx, D.vy);
  if (v > 1e-4) { const v1 = Math.max(0, v - DRB.A * dt), k = v1 / v, m = (1 + k) / 2; D.x += D.vx * dt * m; D.y += D.vy * dt * m; D.vx *= k; D.vy *= k; }
  const c = Math.cos(I.ang), n = Math.sin(I.ang);
  if (I.sp < 0.5) {   // standing on the ball: it settles in front of the preferred foot
    footPoint(I.px, I.py, I.ang, 0, pref, ks, F); const k = Math.min(1, dt * 5); D.x += (F[0] - D.x) * k; D.y += (F[1] - D.y) * k; D.vx *= 1 - k; D.vy *= 1 - k;
    if (D.nPh < I.ph + 0.9) { D.nS = pref; D.nPh = nextContact(I.ph + 0.9, pref); }
  } else {
    // a bend in the run since the last touch: an early touch with the next foot down, inside or outside of it
    const dA = shortest(D.lAng, I.ang);
    if (Math.abs(dA) > 0.55 && D.nPh - I.ph > Math.PI + 0.4) {
      const c0 = nextContact(I.ph + 0.6, 0), c1 = nextContact(I.ph + 0.6, 1); D.nS = c0 < c1 ? 0 : 1; D.nPh = Math.min(c0, c1);
    }
    // turning toward the figure's right (angle up): the left foot cuts it with the inside, the right with the outside
    if (!D.burst) D.cut = Math.abs(dA) > 0.3 ? ((D.nS === 0) === (dA > 0) ? 1 : -1) : 0;
    // take-on: shoulder drop toward the defender before it, burst knock past him the other way at the next contact
    const tk = I.take; if (tk && (tk.t !== D.fT)) { D.fT = tk.t; D.fSide = tk.side || 1; }
    if (tk && tk.t !== D.takeT && I.t > tk.t - 0.22 && I.t < tk.t + 0.3) {
      D.takeT = tk.t; D.burst = tk.ok === false ? 0 : 1;   // read and blocked: the feint, then he checks back
      const c0 = nextContact(Math.max(I.ph + 0.5, D.lPh + Math.PI - 0.1), 0), c1 = nextContact(Math.max(I.ph + 0.5, D.lPh + Math.PI - 0.1), 1);
      D.nS = c0 < c1 ? 0 : 1; D.nPh = Math.min(c0, c1); D.cut = (D.nS === 0) === (D.fSide > 0) ? 1 : -1;   // pushed away from him: inside of the far foot, outside of the near one
    }
    // the foot reaching the ball: in the last stretch of the swing the ball is drawn onto the boot
    footPoint(I.px, I.py, I.ang, I.sp, D.nS, ks, F);
    const left = D.nPh - I.ph; if (left < 1.1) { const w = ss01(1 - left / 1.1) * Math.min(1, dt * 18); D.x += (F[0] - D.x) * w; D.y += (F[1] - D.y) * w; }
    if (I.ph >= D.nPh) {   // the touch
      const turning = Math.abs(shortest(D.lAng, I.ang)) > 0.35 || D.cut !== 0;
      let N = touchSteps(I.sp, I.press, turning); const close = I.press < 2.6 || turning || I.sp < 1.6;
      if (D.burst) N += 1;
      if (!close && !D.burst && I.sp > 4.6 && (D.nS + N) % 2 !== pref) N += N >= 5 ? -1 : 1;   // running into space he keeps it on his stronger foot (jogging: either foot)
      const T = Math.min(1.5, N * stepTime(I.sp)); const s1 = (D.nS + N) % 2;
      const fut = I.ahead ? I.ahead(T) : null;
      if (fut) { A[0] = fut[0]; A[1] = fut[1]; A[2] = fut[2]; } else { A[0] = I.px + I.vx * T; A[1] = I.py + I.vy * T; A[2] = I.ang; }
      footPoint(A[0], A[1], A[2], I.sp, s1, ks, F);
      if (D.burst) { const k = -D.fSide * 0.35 * ks; F[0] += Math.sin(A[2]) * k; F[1] -= Math.cos(A[2]) * k; }   // away from the defender
      const dx = F[0] - D.x, dy = F[1] - D.y, d = Math.hypot(dx, dy), u = knockSpeed(d, T);
      D.vx = d > 1e-4 ? dx / d * u : 0; D.vy = d > 1e-4 ? dy / d * u : 0;
      D.lPh = D.nPh; D.lS = D.nS; D.lCut = D.cut; D.nPh += N * Math.PI; D.nS = s1; D.cut = 0; D.lAng = I.ang; D.burst = 0;
    }
  }
  D.feint = D.fT >= 0 && I.t < D.fT + 0.4 ? ss01((I.t - (D.fT - 0.45)) / 0.25) * (1 - ss01((I.t - D.fT + 0.02) / 0.18)) : 0;
  // never through the carrier's legs: kept in front of the body
  { const rx = D.x - I.px, ry = D.y - I.py, f = rx * c + ry * n, l = rx * n - ry * c, fr = DRB.FRONT * ks;
    if (f < fr && Math.abs(l) < 0.35 * ks) { const k = Math.min(1, dt * 14); const df = (fr - f) * k; D.x += c * df; D.y += n * df; const vf = D.vx * c + D.vy * n; if (vf < 0) { D.vx -= vf * c; D.vy -= vf * n; } } }
  // faithful to the sim: within BOUND of the engine ball (scaled up only for figures drawn well over life size)
  { const B = DRB.BOUND * Math.max(1, ks / 1.25); const ex = D.x - I.ex, ey = D.y - I.ey, e = Math.hypot(ex, ey);
    if (e > B) { D.x = I.ex + ex / e * B; D.y = I.ey + ey / e * B; const vo = (D.vx * ex + D.vy * ey) / e; if (vo > 0) { D.vx -= vo * ex / e; D.vy -= vo * ey / e; } } }
  return D;
}

/**
 * Carrier position and heading T seconds ahead on a tape (render/tape.js frames, linear), or null past the tape's end
 * or once he no longer has the ball. Writes out[0..2] = x, y, heading. Pure (reads only).
 */
export function tapeAhead(tape, pid, t, out) {
  const Fr = tape && tape.frames; if (!Fr || !Fr.length || t > tape.end) return null;
  const i = tape.index(t); const a = Fr[i], b = Fr[Math.min(Fr.length - 1, i + 1)]; if (a.owner !== pid && b.owner !== pid) return null;
  const ka = a.ids.indexOf(pid), kb = b.ids.indexOf(pid); if (ka < 0) return null;
  const u = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0; const j = kb < 0 ? ka : kb, B = kb < 0 ? a : b;
  out[0] = a.P[ka * 3] + (B.P[j * 3] - a.P[ka * 3]) * u; out[1] = a.P[ka * 3 + 1] + (B.P[j * 3 + 1] - a.P[ka * 3 + 1]) * u;
  const h0 = a.H ? a.H[ka] : NaN, h1 = B.H ? B.H[j] : NaN;
  out[2] = h0 === h0 ? h0 + (h1 === h1 ? shortest(h0, h1) : 0) * u : Math.atan2(B.P[j * 3 + 1] - a.P[ka * 3 + 1], B.P[j * 3] - a.P[ka * 3]);
  return out;
}

/**
 * Ball offset during a skill clip (pure): out = [ahead, left] in figure metres for clip phase u with contact cf. The
 * feet work round the ball before the contact (it barely moves), then it is knocked past: forward and to one side.
 */
export function skillBall(u, cf, side, out = [0, 0]) {
  const pre = ss01(u / Math.max(0.05, cf)), post = ss01((u - cf) / Math.max(0.05, 1 - cf));
  out[0] = 0.42 - 0.06 * pre * (1 - post) + 0.55 * post; out[1] = side * (0.05 * Math.sin(Math.PI * pre) * (1 - post) + 0.22 * post); return out;
}

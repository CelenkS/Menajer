/**
 * 3D match cameras (pure maths, no three.js): broadcast pan camera, the low close "yakın kamera" (near) that rides
 * along the touchline side of play, tactical high view, behind-the-goal views and the ceremony's cinematic shots. World metres: x 0..105, y 0..68 (far → near touchline), z up.
 *
 *   const c = createCam3d('tv', 1);
 *   follow3d(c, { x, y, vx, vy }, dt, { zoomBoost, snap });   // springs toward the focus
 *   const s = c.shot;   // { px, py, pz, lx, ly, lz, fov (vertical, degrees) }: hand to the renderer
 *
 * Not thread-safe (plain objects, main thread only). Zero allocation per frame.
 * @module render3d/cam3d
 */
import { situZoom } from '../render/camera.js';

export const MODES3D = ['tv', 'high', 'near', 'top', 'endR', 'endL'];
/** Horizontal metres visible at the focus for zoom 0..2, per mode. */
const VIS = { tv: [44, 29, 20], high: [62, 46, 34], near: [26, 18, 12.5], top: [128, 88, 60], endR: [56, 42, 30], endL: [56, 42, 30] };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Critically damped spring step of c[k] (velocity c[kv]) toward target, in place (no allocation). */
function springIn(c, k, kv, target, omega, dt) {
  const e = Math.exp(-omega * dt), d = c[k] - target, v = c[kv];
  c[k] = target + (d + (v + omega * d) * dt) * e; c[kv] = (v - omega * (v + omega * d) * dt) * e;
}

/**
 * Camera shot for a mode and focus (pure). aspect = width / height.
 * @param {string} mode @param {number} zoom 0..2 (fractional allowed) @param {number} fx @param {number} fy focus
 * @param {number} aspect @param {number} [boost] extra zoom (0 none, 0.5 = 1.5x tighter)
 * @param {any} [out] @param {number} [lead] −1..1: which way play is going along x (the near camera trails it a little)
 * @returns {{px:number,py:number,pz:number,lx:number,ly:number,lz:number,fov:number}}
 * @example shotFor('tv', 1, 52.5, 34, 16 / 9).pz // ≈ 22 (gantry height)
 */
export function shotFor(mode, zoom, fx, fy, aspect, boost = 0, out = {}, lead = 0) {
  const V = VIS[mode] || VIS.tv; const zi = clamp(zoom, 0, 2); const i0 = Math.floor(zi), i1 = Math.min(2, i0 + 1);
  const vis = (V[i0] + (V[i1] - V[i0]) * (zi - i0)) / (1 + boost);
  if (mode === 'top') {
    // tactical: high and steep from the near side, panning with play; zoom 0 shows the whole pitch
    const lx = vis > 110 ? 52.5 : clamp(fx, vis / 2 - 6, 111 - vis / 2), ly = vis > 110 ? 35.5 : clamp(fy, 18, 50);
    out.lx = lx; out.ly = ly; out.lz = 0; out.px = lx; out.py = ly + vis * 0.36; out.pz = vis * 0.95;
  } else if (mode === 'high') {
    // broadcast-game camera: about 45 degrees up from the near side, close enough to read each player and the ball at his feet,
    // and it follows the ball (the camera stays over the near touchline, so the stands never block it)
    const lx = clamp(fx, vis / 2 - 8, 113 - vis / 2), ly = clamp(fy, 10, 58);
    out.lx = lx; out.ly = ly; out.lz = 0; out.px = lx; out.py = Math.min(ly + vis * 0.72, 76); out.pz = (out.py - ly) * 0.58 + 3;   // ≈ 33° down: between the broadcast gantry and the old steep view
  } else if (mode === 'endR' || mode === 'endL') {
    const s = mode === 'endR' ? 1 : -1; const gx = s > 0 ? 105 : 0;
    out.px = gx + s * 12.5; out.py = 34 + (clamp(fy, 6, 62) - 34) * 0.35; out.pz = 9;
    out.lx = clamp(fx, 8, 97); out.ly = 34 + (fy - 34) * 0.8; out.lz = 0.6;
    if (Math.abs(out.lx - out.px) < 14) out.lx = out.px - s * 14;
  } else if (mode === 'near') {
    // close follow: low (6 m) and ~16 m off the ball on the near side, trailing play a little so the runner is seen
    // from behind his shoulder; aims at chest height so figures fill the frame
    const lx = clamp(fx, 2, 103), ly = clamp(fy, 1, 67) - 0.5;
    out.lx = lx; out.ly = ly; out.lz = 0.9;
    out.px = clamp(lx - clamp(lead, -1, 1) * 6.5, -6, 111); out.py = Math.min(ly + 14.5 + 2 * (1 - zi / 2), 77); out.pz = 6.2 - 0.6 * zi / 2 + Math.max(0, ly - 60) * 0.25;   // by the near touchline: stay over the track (dugouts), a little higher
  } else {
    // broadcast: a camera high in the main stand near halfway that pans (dollies a little) with play
    const lx = clamp(fx, 4, 101); const ly = 34 + (clamp(fy, 2, 66) - 34) * 0.85 + 3.5 * clamp(fy / 34, 0, 1);   // aim a little short of the ball: play sits above centre, less roof in frame
    out.lx = lx; out.ly = ly; out.lz = 0.6; out.px = 52.5 + (lx - 52.5) * 0.5; out.py = 68 + 16.5; out.pz = 11.8 - 1.2 * Math.min(1, zi / 2);
  }
  const d = Math.hypot(out.px - out.lx, out.py - out.ly, out.pz - out.lz);
  const hfov = 2 * Math.atan(vis / 2 / d); out.fov = 2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.3, aspect)) * 180 / Math.PI;
  out.fov = clamp(out.fov, 6, 75);
  return out;
}

/** A middling stadium's stands (render3d/stadium.js standShell(bowlPlan(25000))) for callers without a built stadium. */
const SHELL0 = { x0: -11, x1: 116, y0: -9, y1: 77, r0: 9, back: 28.7, top: 22, roof: 'partial', roofIn: 12.8, roofH: 26.2,
  tiers: [{ d0: 0, h0: 1.3, depth: 0.8, rise: 0.42, rows: 20, fb: 0 }, { d0: 12.8, h0: 15.4, depth: 0.82, rise: 0.6, rows: 10, fb: 12.6 }] };
/** Signed distance (m) of a point behind the stands' inner edge (a rounded rectangle): < 0 pitch side, > 0 in the stands. Pure. */
export function standDepth(B, x, y) {
  const r = B.r0, hx = (B.x1 - B.x0) / 2 - r, hy = (B.y1 - B.y0) / 2 - r;
  const qx = Math.abs(x - (B.x0 + B.x1) / 2) - hx, qy = Math.abs(y - (B.y0 + B.y1) / 2) - hy;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
/** Height of the stands' solid at depth d behind the edge (treads, plus 1.3 m of seated fans); Infinity behind the back wall. */
export function standTop(B, d) {
  if (d < 0) return 0; if (d > B.back) return Infinity;
  let h = 0; for (const T of B.tiers) { if (d < T.d0) continue; const k = Math.min(T.rows - 1, Math.max(0, (d - T.d0) / T.depth)); h = Math.max(h, T.h0 + k * T.rise + 1.3); }
  return h;
}
/** Is a camera at (x, y, z) clear of the stands by m metres (pitch side, or above the seats and under the roof)? Pure. */
export function standClear(B, x, y, z, m = 1.2) {
  const d = standDepth(B, x, y); if (d < -m) return z > 0.4;
  if (z < standTop(B, d + m) + m) return false;
  return !(B.roof !== 'none' && d + m > B.roofIn && z > B.roofH - 1.5);
}
/** Clear line of sight from the camera to its look-at (no tread or fan in between): samples along the view line. */
function sightClear(B, s) {
  for (let i = 1; i < 24; i++) { const t = i / 24; const x = s.px + (s.lx - s.px) * t, y = s.py + (s.ly - s.py) * t, z = s.pz + (s.lz - s.pz) * t;
    const d = standDepth(B, x, y); if (d >= -0.3 && z < standTop(B, Math.max(0, d)) + 0.3) return false; }
  return true;
}
/**
 * Keep a free camera out of the stands: when it (or its view of the look-at) is inside the seating bowl, slide it along
 * its own view line toward the look-at until it is clear: the composition stays, only the distance (and so the
 * field of view the caller derives) changes. In place; returns the fraction moved. Pure maths. @param {any} s shot @param {any} [B] standShell
 */
export function keepInBowl(s, B = SHELL0) {
  const px = s.px, py = s.py, pz = s.pz;
  for (let i = 0; i <= 48; i++) { const t = i / 50;
    s.px = px + (s.lx - px) * t; s.py = py + (s.ly - py) * t; s.pz = pz + (s.lz - pz) * t;
    if (standClear(B, s.px, s.py, s.pz) && sightClear(B, s)) return t; }
  return 0.96;
}

/**
 * Cinematic shot from the 2D ceremony/cutaway format {px,py,pz,lx,ly,lz,visW}: same position and look-at, the field of
 * view from the metres visible at the look-at point. The 2D shots sit where the 3D stands are: the camera slides along
 * its view line until it is clear of this stadium's stands (B = stadium.shell; tiers vary with style and capacity). Pure.
 */
export function cineShot(q, aspect, out = {}, B = SHELL0) {
  out.px = q.px; out.py = q.py; out.pz = q.pz; out.lx = q.lx; out.ly = q.ly; out.lz = q.lz || 0;
  keepInBowl(out, B || SHELL0);
  const d = Math.hypot(out.px - out.lx, out.py - out.ly, out.pz - out.lz); const hfov = 2 * Math.atan((q.visW || 60) / 2 / d);
  out.fov = clamp(2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.3, aspect)) * 180 / Math.PI, 6, 75); return out;
}

/** @returns {any} camera state */
export function createCam3d(mode = 'tv', zoom = 1) {
  return { mode: MODES3D.includes(mode) ? mode : 'tv', zoom, x: 52.5, y: 34, vx: 0, vy: 0, z: zoom, zv: 0, b: 0, bv: 0, aspect: 16 / 9, shake: 0, shT: 0, init: false, ld: 0, fvx: 0, fvy: 0, shot: { px: 52.5, py: 108, pz: 22, lx: 52.5, ly: 34, lz: 0, fov: 30 }, sm: null };
}

/**
 * Spring the camera toward a focus (ball + lead). dt = wall seconds.
 * @param {any} c @param {{x:number,y:number,vx?:number,vy?:number}} f @param {number} dt @param {{snap?:boolean, zoomBoost?:number}} [o]
 */
export function follow3d(c, f, dt, o = {}) {
  const near = c.mode === 'near'; const lead = c.mode === 'top' ? 0.3 : 0.55;
  // the focus velocity is low-passed first (a pass changes it in one frame; the frame should glide, not lurch); the
  // near camera filters faster: it is tight, a long ball would leave the frame before a slow filter caught up
  const snap = o.snap || !c.init; const kv = snap ? 1 : 1 - Math.exp(-dt * (near ? 6 : 3.5));
  c.fvx += ((f.vx || 0) - c.fvx) * kv; c.fvy += ((f.vy || 0) - c.fvy) * kv;
  let tx = f.x + c.fvx * lead, ty = f.y + c.fvy * lead * 0.6; const tb = o.zoomBoost || 0;
  // near camera: a spring trailing a moving target lags by 2v/ω, so aim that far ahead along the ball's travel
  // (focus velocity is ball velocity × 0.3) and stiffen the spring on a fast ball; capped so a stopped pass settles
  const wx = near ? 2.7 + clamp((Math.hypot(c.fvx, c.fvy) / 0.3 - 8) * 0.12, 0, 2.3) : c.mode === 'top' ? 2.6 : 2.5, wy = near ? wx * 0.95 : 2.2;
  if (near) { tx += clamp(c.fvx / 0.3 * 2 / wx * 0.85, -14, 14); ty += clamp(c.fvy / 0.3 * 2 / wy * 0.6, -8, 8); }
  // which way play runs (for the near camera's trailing angle): slow, and only from real movement
  const ldT = Math.abs(c.fvx) > 1.5 ? clamp(c.fvx / 6, -1, 1) : c.ld * 0.98; c.ld = snap ? ldT : c.ld + (ldT - c.ld) * Math.min(1, dt * 0.7);
  if (snap) { c.x = tx; c.y = ty; c.vx = c.vy = 0; c.z = c.zoom; c.zv = 0; c.b = tb; c.bv = 0; c.init = true; }
  else {
    springIn(c, 'x', 'vx', tx, wx, dt); springIn(c, 'y', 'vy', ty, wy, dt);
    springIn(c, 'z', 'zv', c.zoom, 3, dt); springIn(c, 'b', 'bv', tb, 1.6, dt);
  }
  // situational zoom (wider on a long ball, tighter by the box), low-passed so the frame breathes rather than pumps
  const sz = c.mode === 'tv' || near ? situZoom(f) : 1; c.sz = o.snap || c.sz == null ? sz : c.sz + (sz - c.sz) * Math.min(1, dt * 0.9);
  shotFor(c.mode, c.z, c.x, c.y, c.aspect, Math.max(-0.3, (1 + Math.max(0, near ? c.b * 0.5 : c.b)) * c.sz - 1), c.shot, c.ld);
  if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 1.8); c.shT += dt * 43; c.shot.pz += Math.sin(c.shT) * c.shake * 0.12; }
  return c.shot;
}

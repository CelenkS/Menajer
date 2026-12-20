/**
 * 3D match cameras (pure maths, no three.js): broadcast pan camera, tactical high view, behind-the-goal views and the
 * ceremony's cinematic shots. World metres: x 0..105, y 0..68 (far → near touchline), z up.
 *
 *   const c = createCam3d('tv', 1);
 *   follow3d(c, { x, y, vx, vy }, dt, { zoomBoost, snap });   // springs toward the focus
 *   const s = c.shot;   // { px, py, pz, lx, ly, lz, fov (vertical, degrees) }: hand to the renderer
 *
 * Not thread-safe (plain objects, main thread only). Zero allocation per frame.
 * @module render3d/cam3d
 */
import { spring, situZoom } from '../render/camera.js';

export const MODES3D = ['tv', 'top', 'endR', 'endL'];
/** Horizontal metres visible at the focus for zoom 0..2, per mode. */
const VIS = { tv: [46, 31, 22], top: [128, 88, 60], endR: [56, 42, 30], endL: [56, 42, 30] };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Camera shot for a mode and focus (pure). aspect = width / height.
 * @param {string} mode @param {number} zoom 0..2 (fractional allowed) @param {number} fx @param {number} fy focus
 * @param {number} aspect @param {number} [boost] extra zoom (0 none, 0.5 = 1.5x tighter)
 * @param {any} [out]
 * @returns {{px:number,py:number,pz:number,lx:number,ly:number,lz:number,fov:number}}
 * @example shotFor('tv', 1, 52.5, 34, 16 / 9).pz // ≈ 22 (gantry height)
 */
export function shotFor(mode, zoom, fx, fy, aspect, boost = 0, out = {}) {
  const V = VIS[mode] || VIS.tv; const zi = clamp(zoom, 0, 2); const i0 = Math.floor(zi), i1 = Math.min(2, i0 + 1);
  const vis = (V[i0] + (V[i1] - V[i0]) * (zi - i0)) / (1 + boost);
  if (mode === 'top') {
    // tactical: high and steep from the near side, panning with play; zoom 0 shows the whole pitch
    const lx = vis > 110 ? 52.5 : clamp(fx, vis / 2 - 6, 111 - vis / 2), ly = vis > 110 ? 35.5 : clamp(fy, 18, 50);
    out.lx = lx; out.ly = ly; out.lz = 0; out.px = lx; out.py = ly + vis * 0.36; out.pz = vis * 0.95;
  } else if (mode === 'endR' || mode === 'endL') {
    const s = mode === 'endR' ? 1 : -1; const gx = s > 0 ? 105 : 0;
    out.px = gx + s * 12.5; out.py = 34 + (clamp(fy, 6, 62) - 34) * 0.35; out.pz = 9;
    out.lx = clamp(fx, 8, 97); out.ly = 34 + (fy - 34) * 0.8; out.lz = 0.6;
    if (Math.abs(out.lx - out.px) < 14) out.lx = out.px - s * 14;
  } else {
    // broadcast: a camera high in the main stand near halfway that pans (dollies a little) with play
    const lx = clamp(fx, 4, 101); const ly = 34 + (clamp(fy, 2, 66) - 34) * 0.85 + 3.5 * clamp(fy / 34, 0, 1);   // aim a little short of the ball: play sits above centre, less roof in frame
    out.lx = lx; out.ly = ly; out.lz = 0.6; out.px = 52.5 + (lx - 52.5) * 0.45; out.py = 68 + 21; out.pz = 14 - 1.2 * Math.min(1, zi / 2);
  }
  const d = Math.hypot(out.px - out.lx, out.py - out.ly, out.pz - out.lz);
  const hfov = 2 * Math.atan(vis / 2 / d); out.fov = 2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.3, aspect)) * 180 / Math.PI;
  out.fov = clamp(out.fov, 6, 75);
  return out;
}

/**
 * Cinematic shot from the 2D ceremony/cutaway format {px,py,pz,lx,ly,lz,visW}: same position and look-at, the field of
 * view from the metres visible at the look-at point. Pure.
 */
export function cineShot(q, aspect, out = {}) {
  out.px = q.px; out.py = q.py; out.pz = q.pz; out.lx = q.lx; out.ly = q.ly; out.lz = q.lz || 0;
  // the 2D shots sit where the 3D stands are: slide the camera along its view line to the front of the bowl
  const X0 = -8.5, X1 = 113.5, Y0 = -6.5, Y1 = 89; let k = 0;
  const need = (p, l, lo, hi) => (p > hi ? (p - hi) / Math.max(1e-6, p - l) : p < lo ? (lo - p) / Math.max(1e-6, l - p) : 0);
  k = Math.max(need(q.px, q.lx, X0, X1), need(q.py, q.ly, Y0, Y1)); if (k > 0) { k = Math.min(0.85, k);
    out.px += (q.lx - q.px) * k; out.py += (q.ly - q.py) * k; out.pz += ((q.lz || 0) - q.pz) * k * 0.5; }
  if ((out.py > 72 || out.px < -4 || out.px > 109) && out.pz > 20) out.pz = 20;   // under the roofs, never above them
  const d = Math.hypot(out.px - out.lx, out.py - out.ly, out.pz - out.lz); const hfov = 2 * Math.atan((q.visW || 60) / 2 / d);
  out.fov = clamp(2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.3, aspect)) * 180 / Math.PI, 6, 75); return out;
}

/** @returns {any} camera state */
export function createCam3d(mode = 'tv', zoom = 1) {
  return { mode: MODES3D.includes(mode) ? mode : 'tv', zoom, x: 52.5, y: 34, vx: 0, vy: 0, z: zoom, zv: 0, b: 0, bv: 0, aspect: 16 / 9, shake: 0, shT: 0, init: false, shot: { px: 52.5, py: 108, pz: 22, lx: 52.5, ly: 34, lz: 0, fov: 30 }, sm: null };
}

/**
 * Spring the camera toward a focus (ball + lead). dt = wall seconds.
 * @param {any} c @param {{x:number,y:number,vx?:number,vy?:number}} f @param {number} dt @param {{snap?:boolean, zoomBoost?:number}} [o]
 */
export function follow3d(c, f, dt, o = {}) {
  const lead = c.mode === 'top' ? 0.3 : 0.55;
  const tx = f.x + (f.vx || 0) * lead, ty = f.y + (f.vy || 0) * lead * 0.6; const tb = o.zoomBoost || 0;
  if (o.snap || !c.init) { c.x = tx; c.y = ty; c.vx = c.vy = 0; c.z = c.zoom; c.zv = 0; c.b = tb; c.bv = 0; c.init = true; }
  else {
    [c.x, c.vx] = spring(c.x, c.vx, tx, c.mode === 'top' ? 2.6 : 2.5, dt); [c.y, c.vy] = spring(c.y, c.vy, ty, 2.2, dt);
    [c.z, c.zv] = spring(c.z, c.zv, c.zoom, 3, dt); [c.b, c.bv] = spring(c.b, c.bv, tb, 1.6, dt);
  }
  // situational zoom (wider on a long ball, tighter by the box), low-passed so the frame breathes rather than pumps
  const sz = c.mode === 'tv' ? situZoom(f) : 1; c.sz = o.snap || c.sz == null ? sz : c.sz + (sz - c.sz) * Math.min(1, dt * 0.9);
  shotFor(c.mode, c.z, c.x, c.y, c.aspect, Math.max(-0.3, (1 + Math.max(0, c.b)) * c.sz - 1), c.shot);
  if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 1.8); c.shT += dt * 43; c.shot.pz += Math.sin(c.shT) * c.shake * 0.12; }
  return c.shot;
}

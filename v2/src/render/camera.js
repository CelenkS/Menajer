/**
 * Match cameras. World: metres, x 0..105 (left→right), y 0..68 (far → near touchline), z up.
 *  - 'top'  : 2D tactical view (orthographic; heights drawn at cos 35° to match the baked sprites)
 *  - 'tv'   : tilted broadcast rail camera on the near side, true perspective, follows the ball along x
 *  - 'endR' / 'endL' : behind-the-goal replay cameras (perspective, looking along −x / +x)
 * Zoom levels 0 (Geniş), 1 (Orta), 2 (Yakın). Follow uses a critically damped spring, so motion is smooth at any fps.
 * @module render/camera
 */

const COS35 = Math.cos(35 * Math.PI / 180);
export const ZOOMS = ['Geniş', 'Orta', 'Yakın'];

/** Basis for each perspective mode: forward (horizontal unit) and right (unit). */
const BASIS = { tv: { F: [0, -1], R: [1, 0] }, endR: { F: [-1, 0], R: [0, -1] }, endL: { F: [1, 0], R: [0, 1] } };

/**
 * @typedef {{mode:string, zoom:number, W:number, H:number, x:number, y:number, vx:number, vy:number, zf:number, zv:number,
 *   px:number, py:number, pz:number, th:number, f:number, cx0:number, cy0:number, k:number, shake:number}} Cam
 */
/** @returns {Cam} */
export function createCamera(mode = 'top', zoom = 1) {
  return { mode, zoom, W: 800, H: 500, x: 52.5, y: 34, vx: 0, vy: 0, zf: zoomFactor(mode, zoom), zv: 0, px: 0, py: 0, pz: 0, th: 0.5, f: 800, cx0: 400, cy0: 250, k: 8, shake: 0, shT: 0, sin: 0, cos: 1, F: [0, -1], R: [1, 0], dist: 60 };
}
function zoomFactor(mode, z) { return mode === 'top' ? [1, 1.6, 2.4][z] : mode === 'tv' ? [1.3, 1.9, 2.5][z] : [1.1, 1.6, 2.2][z]; }

/**
 * Broadcast zoom by situation (pure): the director widens on a long ball in flight and tightens when play is in or near
 * a penalty box. focus = actionFocus() output (vx, vy are 0.3 × the ball's velocity). Returns a factor around 1.
 * @param {{x:number,y:number,vx?:number,vy?:number}} f
 */
export function situZoom(f) {
  const sp = Math.hypot(f.vx || 0, f.vy || 0) / 0.3; const wide = Math.max(0, Math.min(1, (sp - 11) / 13)) * 0.2;
  const dx = Math.min(f.x, 105 - f.x), dy = Math.abs(f.y - 34); const box = dx < 24 && dy < 26 ? (1 - dx / 24) * (1 - Math.max(0, dy - 14) / 12) : 0;
  return 1 + box * 0.16 - wide;
}

/** Spring a value toward a target (critically damped). Returns [pos, vel]. */
export function spring(x, v, target, omega, dt) {
  const k = omega * dt, e = Math.exp(-k), d = x - target; const nx = target + (d + (v + omega * d) * dt) * e; const nv = (v - omega * (v + omega * d) * dt) * e; return [nx, nv];
}

/**
 * Advance the camera toward a focus point.
 * @param {Cam} c @param {{x:number,y:number,vx?:number,vy?:number}} focus ball (or event) position in metres
 * @param {number} dt seconds of wall time (not match time) @param {{snap?:boolean, zoomBoost?:number}} [o]
 */
export function follow(c, focus, dt, o = {}) {
  const lead = c.mode === 'top' ? 0.35 : 0.5;
  let tx = focus.x + (focus.vx || 0) * lead, ty = focus.y + (focus.vy || 0) * lead * 0.6;
  // situational zoom, low-passed (seconds) so the frame breathes with play instead of pumping
  const sz = c.mode === 'tv' ? situZoom(focus) : 1; c.sz = o.snap || c.sz == null ? sz : c.sz + (sz - c.sz) * Math.min(1, dt * 0.9);
  const zt = zoomFactor(c.mode, c.zoom) * c.sz * (1 + (o.zoomBoost || 0));
  if (o.snap) { c.x = tx; c.y = ty; c.vx = c.vy = 0; c.zf = zt; c.zv = 0; }
  else { [c.x, c.vx] = spring(c.x, c.vx, tx, c.mode === 'top' ? 3.2 : 2.6, dt); [c.y, c.vy] = spring(c.y, c.vy, ty, 2.4, dt); [c.zf, c.zv] = spring(c.zf, c.zv, zt, 3, dt); }
  if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 1.8); c.shT += dt * 43; }
  setup(c);
}

/** Resize (CSS px). */
export function resize(c, W, H) { c.W = W; c.H = H; setup(c); }

/** Recompute projection parameters from the current focus/zoom and clamp the view to the stadium. */
export function setup(c) {
  const { W, H } = c;
  if (c.mode === 'top') {
    const fit = Math.min(W / 121, H / 84); c.k = fit * c.zf;
    const hw = W / 2 / c.k, hh = H / 2 / c.k;
    // keep the view inside the stadium box (x −10..115, y −18..80) unless the box is smaller than the view
    c.vxc = hw * 2 >= 125 ? 52.5 : Math.min(115 - hw, Math.max(-10 + hw, c.x));
    c.vyc = hh * 2 >= 98 ? 31 : Math.min(80 - hh, Math.max(-18 + hh, c.y));
    return;
  }
  const B = BASIS[c.mode] || BASIS.tv; c.F = B.F; c.R = B.R;
  if (c.cine) {
    // cinematic shot (pre-match ceremony): free position and look-at on the mode's axis, field of view in metres
    const q = c.cine; c.px = q.px; c.py = q.py; c.pz = q.pz; c.lx = q.lx; c.ly = q.ly; c.x = q.lx; c.y = q.ly;
    const dh = c.mode === 'tv' ? Math.abs(c.py - q.ly) : Math.abs(c.px - q.lx); c.th = Math.atan2(c.pz - (q.lz || 0), dh); c.dist = Math.hypot(dh, c.pz - (q.lz || 0));
    c.f = W / q.visW * c.dist; c.cx0 = W / 2; c.cy0 = H * (q.cy || 0.5);
  } else if (c.mode === 'tv') {
    const lx = Math.min(98, Math.max(7, c.x)); // look-at follows the ball across the pitch more closely the tighter the shot, so a zoomed-in subject never slides off the frame
    const fy = Math.min(0.9, Math.max(0.55, 0.55 + (c.zf - 1.45) * 0.3)); const ly = 34 + (Math.min(64, Math.max(4, c.y)) - 34) * fy;
    c.px = lx; c.py = 68 + 30; c.pz = 17; c.lx = lx; c.ly = ly;
    const dh = c.py - ly; c.th = Math.atan2(c.pz, dh); c.dist = Math.hypot(dh, c.pz);
    const visW = 78 / c.zf; c.f = W / visW * c.dist; c.cx0 = W / 2; c.cy0 = H * 0.54;
  } else {
    const sgn = c.mode === 'endR' ? 1 : -1; const gx = sgn > 0 ? 105 : 0;
    c.px = gx + sgn * 16; c.py = 34 + (Math.min(60, Math.max(8, c.y)) - 34) * 0.35; c.pz = 11;
    const lx = gx - sgn * 18 / c.zf * 1.0, ly = c.py; c.lx = lx; c.ly = ly;
    const dh = Math.abs(c.px - lx); c.th = Math.atan2(c.pz, dh); c.dist = Math.hypot(dh, c.pz);
    const visW = 44 / c.zf; c.f = W / visW * c.dist; c.cx0 = W / 2; c.cy0 = H * 0.56;
  }
  c.sin = Math.sin(c.th); c.cos = Math.cos(c.th);
}

/**
 * Project a world point. Returns [sx, sy, s] (s = px per metre at that depth) or null behind the camera.
 * @param {Cam} c
 */
export function project(c, x, y, z = 0) {
  if (c.mode === 'top') { const s = c.k; return [c.W / 2 + (x - c.vxc) * s, c.H / 2 + (y - c.vyc) * s - z * s * COS35, s]; }
  const dx = x - c.px, dy = y - c.py, dz = z - c.pz;
  const h = dx * c.F[0] + dy * c.F[1], r = dx * c.R[0] + dy * c.R[1];
  const depth = h * c.cos - dz * c.sin; if (depth < 0.5) return null;
  const up = h * c.sin + dz * c.cos; const s = c.f / depth;
  return [c.cx0 + r * s, c.cy0 - up * s + (c.shake > 0 ? Math.sin(c.shT) * c.shake * 3 : 0), s];
}
/** Screen-space direction of a world velocity at a point (for sprite facing). */
export function screenDir(c, x, y, vx, vy) {
  if (c.mode === 'top') return [vx, vy];
  const a = project(c, x, y, 0), b = project(c, x + vx * 0.25, y + vy * 0.25, 0); if (!a || !b) return [vx, vy];
  return [b[0] - a[0], (b[1] - a[1]) / Math.max(0.35, c.sin) * 0.57];   // un-foreshorten toward the sprites' 35° view
}
/**
 * Inverse for a screen row on the ground plane (perspective modes): returns { a, s0, s1, s } where `a` is the world
 * coordinate along the forward axis (y for tv, x for end cams) and s0..s1 the right-axis extent covering [0, W].
 */
export function groundRow(c, sy) {
  const q = (c.cy0 - sy) / c.f; const den = c.sin - q * c.cos; if (den <= 1e-4) return null;
  const h = c.pz * (c.cos + q * c.sin) / den; const depth = h * c.cos + c.pz * c.sin; const s = c.f / depth;
  const r0 = (0 - c.cx0) / s, r1 = (c.W - c.cx0) / s;
  return { h, s, r0, r1 };
}
/** Horizon screen y (rows above it never hit the ground). */
export function horizon(c) { return c.mode === 'top' ? -1e9 : c.cy0 - c.f * Math.tan(c.th); }
export function setMode(c, mode) { c.mode = mode; setup(c); }
/**
 * Cinematic camera for the ceremony: mode 'tv' (looking −y) or 'endR'/'endL' (looking along x), free position.
 * Pass null to hand back to the match camera.
 * @param {Cam} c @param {{mode:string, px:number, py:number, pz:number, lx:number, ly:number, lz?:number, visW:number, cy?:number}|null} q
 */
export function setCine(c, q) { c.cine = q || null; if (q) c.mode = q.mode; setup(c); }
/** Interpolate two shots of the same mode (smoothstep). */
export function lerpShot(a, b, u) {
  const e = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u); const o = Object.assign({}, a);
  for (const k of ['px', 'py', 'pz', 'lx', 'ly', 'lz', 'visW', 'cy']) if (a[k] != null && b[k] != null) o[k] = a[k] + (b[k] - a[k]) * e;
  return o;
}
export function setZoom(c, z) { c.zoom = Math.max(0, Math.min(2, z)); }

/** Small vertical shake on big moments (net bulge). */
export function kick(c, amt) { c.shake = Math.max(c.shake, amt); }

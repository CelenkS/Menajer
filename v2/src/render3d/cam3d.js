/**
 * 3D match cameras (pure maths, no three.js): broadcast pan camera, the low close "yakın kamera" (near) that rides
 * along the touchline side of play, tactical high view, behind-the-goal views and the ceremony's cinematic shots. World metres: x 0..105, y 0..68 (far → near touchline), z up.
 *
 *   const c = createCam3d('tv', 1);
 *   follow3d(c, { x, y, vx, vy }, dt, { zoomBoost, snap });   // springs toward the focus
 *   follow3d(c, focus, dt, { ball, tape, t, players });       // open play: the director's main camera (see follow3d)
 *   const s = c.shot;   // { px, py, pz, lx, ly, lz, fov (vertical, degrees) }: hand to the renderer
 *
 * Not thread-safe (plain objects, main thread only). Zero allocation per frame.
 * @module render3d/cam3d
 */
import { situZoom } from '../render/camera.js';

export const MODES3D = ['tv', 'high', 'near', 'top', 'end', 'endR', 'endL', 'rep', 'repEnd'];
/** Horizontal metres visible at the focus for zoom 0..2, per mode. tv: the main-stand broadcast camera (metres across
 * at the centre spot; players about 6-7.5 % of the frame height at zoom 1); rep / repEnd: the replay close-ups (low side, low behind the goal). */
const VIS = { tv: [64, 45, 35], high: [62, 46, 34], near: [26, 18, 12.5], top: [128, 88, 60], endR: [62, 46, 34], endL: [62, 46, 34], rep: [24, 17, 12], repEnd: [34, 25, 18], repS: [16, 12, 9.5] };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth01 = (t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const smoother01 = (t) => { const u = clamp(t, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };
/** Critically damped spring step of c[k] (velocity c[kv]) toward target, in place (no allocation). */
/** Second-order low-pass (critically damped spring, about tau to cover 63 %): unlike a first-order filter its output
 * never changes speed in one frame when the input steps (the 10 Hz tape makes many inputs step). In place. */
function ease2(c, k, kv, target, tau, dt, snap) { if (snap || c[k] == null || !Number.isFinite(c[k])) { c[k] = target; c[kv] = 0; return; } springIn(c, k, kv, target, 2.15 / tau, dt); }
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
 * @example shotFor('tv', 1, 52.5, 34, 16 / 9).pz // ≈ 17 (gantry height in a middling stadium)
 */
export function shotFor(mode, zoom, fx, fy, aspect, boost = 0, out = {}, lead = 0, B = null, nearY = null, yawX = 0, keep = null) {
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
    // behind the goal, raised (about 15 m up, 25 m behind the line): set pieces and the replay's second angle; the stands
    // behind the goal pull it in (keepInBowl below) without changing the angle
    const s = mode === 'endR' ? 1 : -1; const gx = s > 0 ? 105 : 0;
    out.px = gx + s * 25; out.py = 34 + (clamp(fy, 6, 62) - 34) * 0.3; out.pz = 15.5;
    out.lx = clamp(fx, 6, 99); out.ly = 34 + (fy - 34) * 0.85; out.lz = 0.5;
    if (Math.abs(out.lx - gx) < 16) out.lx = gx - s * 16;   // the goalmouth sits in the lower third, the box in view
  } else if (mode === 'repEnd') {
    // replay reverse angle: low behind the net, a little off-centre, looking back up at the ball
    const s = fx > 52.5 ? 1 : -1; const gx = s > 0 ? 105 : 0;
    out.px = gx + s * 7.5; out.py = 34 + (clamp(fy, 8, 60) - 34) * 0.35 + 5; out.pz = 2.4;
    out.lx = clamp(fx, 4, 101); out.ly = clamp(fy, 2, 66); out.lz = 3.4;   // looks a little up: the far stand, its roof edge and the sky over it frame the players
    if (Math.abs(out.lx - out.px) < 6) out.lx = out.px - s * 6;
  } else if (mode === 'repS') {
    // goal replay, the slow-motion shot: low (about 2.3 m, hip height) and close on the near side, a little behind the
    // shooter (lead = which way he shoots), so the ball runs away from the lens toward the goal; it backs off and widens
    // only as far as the ball has travelled from the shooter (vis grows with that span, see follow3d)
    const lx = clamp(fx, 2, 103), ly = clamp(fy, 1, 67) - 0.3; const back = Math.max(9.5, vis * 1.02);
    out.lx = lx; out.ly = ly; out.lz = 0.85;
    out.px = clamp(lx - clamp(lead, -1, 1) * back * 0.55, -6, 111); out.py = Math.min(ly + back, 79);
    out.pz = 2.1 + 0.04 * vis + Math.max(0, ly - 60) * 0.2;
  } else if (mode === 'near' || mode === 'rep') {
    // close follow: low (6 m) and ~16 m off the ball on the near side, trailing play a little so the runner is seen
    // from behind his shoulder; aims at chest height so figures fill the frame. rep: the replay's version, lower and tighter
    const r = mode === 'rep'; const lx = clamp(fx, 2, 103), ly = clamp(fy, 1, 67) - 0.5;
    out.lx = lx; out.ly = ly; out.lz = r ? 1.0 : 0.9;
    out.px = clamp(lx - clamp(lead, -1, 1) * (r ? 8 : 6.5), -6, 111); out.py = Math.min(ly + (r ? 17 : 14.5 + 2 * (1 - zi / 2)), 79);
    out.pz = (r ? 4.4 : 6.2 - 0.6 * zi / 2) + Math.max(0, ly - 60) * 0.25;   // by the near touchline: stay over the track (dugouts), a little higher
  } else {
    return tvShot(out, fx, fy, vis, aspect, B || SHELL0, nearY, yawX, keep);
  }
  if (B && (mode === 'endR' || mode === 'endL' || mode === 'repEnd')) keepInBowl(out, B, true);
  // the broadcast lens is set between play at the middle of the pitch and the actual distance: when play comes to the
  // near touchline the players grow (as on television) instead of the lens going wide-angle to keep the same metres in frame
  let d = Math.hypot(out.px - out.lx, out.py - out.ly, out.pz - out.lz); let visE = vis;
  // behind the goal looking far up the pitch: a wider lens tilted up, the ball drops towards the lower third and the far
  // stand, its roof and (at night) the floodlit sky come into the top of the frame instead of only the advertising boards
  const far = mode === 'endR' || mode === 'endL' ? smooth01((Math.abs(out.px - out.lx) - 36) / 40) : 0;
  if (far > 0) visE = vis * (1 + 0.16 * far);
  const hfov = 2 * Math.atan(visE / 2 / d); out.fov = 2 * Math.atan(Math.tan(hfov / 2) / Math.max(0.3, aspect)) * 180 / Math.PI;
  out.fov = clamp(out.fov, 6, 75);
  if (far > 0) { const dh = Math.hypot(out.px - out.lx, out.py - out.ly); const a = Math.atan2(out.lz - out.pz, dh) + 0.64 * far * out.fov * D2R / 2; out.lz = out.pz + dh * Math.tan(a); }
  return out;
}

const D2R = Math.PI / 180;
/** Gantry (camera rail) of the broadcast camera per stand shell: the farthest point back in the main stand (above the
 * seats, under the roof) that still sees the near touchline over the rows in front and looks down on the centre spot
 * at 14-20 degrees (flatter than the old 22, so the far stand rises behind the pitch; 18 pulled the rail 7-11 m forward in
 * most bowls, which made the near corners leave the frame). Far and high is what keeps the picture flat: from there the angle between the ball and the far
 * touchline stays small, so the lens never has to go wide-angle to hold both. Found once per shell (cached). */
const GANTRY = new WeakMap();
function gantry(B) {
  let g = GANTRY.get(B); if (g) return g;
  let best = null; const s = { px: 52.5, py: 0, pz: 0, lx: 52.5, ly: 68, lz: 0 };
  for (let py = B.y1 + B.back; py >= 80; py -= 0.5) {
    for (let pz = Math.min(30, (B.roof !== 'none' ? B.roofH : 30.5) - 0.5); pz >= 8; pz -= 0.25) {
      if (!standClear(B, 52.5, py, pz)) continue;
      s.py = py; s.pz = pz; s.ly = 68; if (!sightClear(B, s)) continue;
      const a = Math.atan2(pz, py - 34) / D2R; if (a > TV_ANG) continue; if (a < 14) break;
      const d = Math.hypot(py - 34, pz); if (!best || d > best.d0) best = { py, pz, d0: d };
      break;   // the highest clear spot at this distance
    }
  }
  if (!best) { const t = { px: 52.5, py: 100, pz: 20, lx: 52.5, ly: 34, lz: 0 }; keepInBowl(t, B, true); best = { py: t.py, pz: t.pz, d0: Math.hypot(t.py - 34, t.pz) }; }
  g = best; GANTRY.set(B, g); return g;
}
/**
 * The broadcast shot (pure): the camera rides a fixed rail (height and distance never change), slides a little along it
 * (36 % of the pan, at most 16 m) and pans; the yaw is capped at 19 degrees so the picture never turns diagonal. The
 * tilt keeps the far touchline in the upper part of the frame with a band of the far stand above it and the ball in the
 * frame; the lens only widens when both cannot hold (at most 1.8x; in the near-side corners, where the ball comes close to
 * the rail, up to 2.1x so it stays inside 80 % of the half-width on screen). Players grow a
 * little toward the near touchline (lens 40 % distance-compensated: about 4 % far side, 5 % midfield, 6.5 % near side), as on television.
 */
// broadcast framing (NDC, +1 = top edge): the far touchline aims at 0.40 (held in 0.28..0.58, below the score bug), so a
// band of the far stand shows above the boards; the ball stays between -0.72 and +0.58
const TV_F = 0.4, TV_F0 = 0.28, TV_F1 = 0.58, TV_BT = 0.58, TV_BB = 0.72, TV_ANG = 20, TV_YAW = 19, TV_YK = 8, TV_X = 0.72, TV_WC = 2.1, TV_SOFT = 0.06, TV_ND = 16.5, TV_NM = 26, TV_NW = 1.15;
/** clamp(v, lo, hi) with rounded corners (width k): the tilt eases onto a limit instead of stopping dead on it (a kink there
 * jerked the pan when the ball crossed into the limit). Exact in the middle and well past either limit; continuous slope. */
function smoothMax(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / (k || 1); return Math.max(a, b) + h * h * k * 0.25; }
function softClamp(v, lo, hi, k) {
  if (hi - lo < 2 * k) k = Math.max(0, (hi - lo) / 2);
  return -smoothMax(-smoothMax(v, lo, k), -hi, k);
}
function tvShot(out, fx, fy, vis, aspect, B, nearY, yawX = 0, keep = null) {
  const g = gantry(B); const py = g.py, pz = g.pz;
  const bx = clamp(fx, -2, 107), by = clamp(fy, -1, 69);
  const px = 52.5 + clamp((bx - 52.5) * 0.36, -16, 16);
  const dB = Math.hypot(bx - px, py - by);                       // ground distance to the ball
  // lens: horizontal half-angle from the metres across at the reference distance, partly compensated for distance
  let th = vis / 2 / g.d0 * Math.pow(g.d0 / Math.hypot(dB, pz), 0.4); let tv = th / Math.max(0.3, aspect);
  // pan: yaw toward the ball, capped (yawX: extra pan allowed while the ball is in the net, follow3d o.net); the ball may
  // then sit off-centre (it must stay inside 80 % of the half-width)
  const yawB = Math.atan2(bx - px, py - by);
  // the ball (keep) toward a goal line: the pan may swing up to TV_YK degrees past the cap (eased in from 3 degrees before
  // the cap, smooth to the second derivative: a kink here jerked the pan), so the lens has less to open there and the players stay big
  const yawKd = keep ? Math.abs(Math.atan2(clamp(keep.x, -2, 107) - px, py - clamp(keep.y, -1, 69))) / D2R : 0;
  const YAW = (TV_YAW + yawX + (keep ? TV_YK * smoother01((yawKd - TV_YAW - yawX + 3) / (TV_YK / 0.7 + 6)) : 0)) * D2R; const ya = Math.abs(yawB), yaw = Math.sign(yawB) * (ya < 0.8 * YAW ? ya : YAW * (0.8 + 0.2 * Math.tanh((ya - 0.8 * YAW) / (0.2 * YAW))));   // soft cap (no kink in the pan)
  const offH = Math.abs(yawB - yaw); let wide = Math.max(1, Math.tan(offH) / (0.8 * th));
  // keep (the ball, when the focus leads it or sits on the play's centre): the lens also opens for it, so near the
  // goal lines (yaw at its cap) the ball keeps the same margin as a ball the camera is aimed at
  const kx = keep ? clamp(keep.x, -2, 107) : bx, ky = keep ? clamp(keep.y, -1, 69) : by;
  if (keep) { const offK = Math.abs(Math.atan2(kx - px, py - ky) - yaw); wide = Math.max(wide, Math.tan(offK) / (TV_X * th)); }
  // tilt (depression angle of the centre ray): the far touchline sits at 0.4 of the half-height above centre (the boards
  // and a band of the far stand above it, clear of the score bug), held between 0.28 and 0.58; the ball stays within -0.72..+0.58
  const cy = Math.cos(yaw);
  const aB = Math.atan2(pz - 1, dB), aF = Math.atan2(pz, (py - 0) / cy);
  // the ball held up and down too (keep): the band rules apply to the nearer (lower) and the farther (higher) of the two
  const aK = keep ? Math.atan2(pz - 1, Math.hypot(kx - px, py - ky)) : aB, aLo = Math.max(aB, aK), aHi = Math.min(aB, aK);
  // near-side corner (x < 14 or > 91, y > 56): the far touchline may leave the top; blended in over 3 m around those
  // lines (a hard switch there stepped the tilt and the zoom in one frame)
  const cw = smoother01(Math.max(14 - bx, bx - 91) / 3 + 0.5) * smoother01((by - 56) / 3 + 0.5), corner = cw >= 1;
  const solve = (hv) => {
    const lo = Math.max(aLo - TV_BT * hv, aF + TV_F0 * hv), hi = Math.min(aHi + TV_BB * hv, aF + TV_F1 * hv);
    if (cw <= 0) return [lo, hi];
    return [lo + (aLo - 0.7 * hv - lo) * cw, hi + (aHi + TV_BB * hv - hi) * cw];
  };
  let hv = Math.atan(tv); let [lo, hi] = solve(hv);
  // (tested on the open-play band alone, so the widening starts from 1 exactly where that band runs out)
  if (Math.max(aLo - TV_BT * hv, aF + TV_F0 * hv) > Math.min(aHi + TV_BB * hv, aF + TV_F1 * hv) && !corner) { // widen exactly as far as the constraints need (continuous: a stepped search made the frame twitch)
    const hvMin = Math.max((aF - aHi) / (TV_BB - TV_F0), (aLo - aF) / (TV_BT + TV_F1), (aLo - aHi) / (TV_BT + TV_BB)) * 1.0005; wide = Math.max(wide, 1 + (Math.tan(hvMin) / Math.tan(hv) - 1) * (1 - cw));
  }
  wide = Math.min(1.8, wide); hv = Math.atan(Math.tan(hv) * wide); th = th * wide;
  // the tilt aims the far touchline at TV_F but rises (far touchline toward TV_F1 at most) to keep the pitch in front of
  // the ball above the bottom edge: TV_ND m of it, or as far as the nearest player in the picture (nearY, low-passed by
  // follow3d; at most TV_NM m in front of the ball), so the near full-backs are not cut off at the knees
  const yN = Math.min(69, by + clamp(nearY != null ? nearY + 1.2 - by : 0, TV_ND, TV_NM));
  const aN = Math.atan2(pz, Math.hypot(bx - px, py - yN));
  // a player nearer than the tilt can hold with the far touchline at its TV_F1 limit (small grounds, where the rail is low
  // and close): the lens opens just enough for both, at most TV_NW (players about 13 % smaller for those moments)
  // (eased in over the first 3 m past TV_ND: switching it on at a threshold stepped the zoom by up to 7 % in one frame)
  if (yN > by + TV_ND + 0.01) { const hvN = (aN - aF) / (0.95 + TV_F1) * 1.0005; if (hvN > hv) { const k = 1 + (Math.min(TV_NW, Math.tan(hvN) / Math.tan(hv)) - 1) * smoother01((yN - by - TV_ND) / 3); wide *= k; th *= k; hv = Math.atan(Math.tan(hv) * k); } }
  const aim = (hv) => smoothMax(aF + TV_F * hv, aN - 0.95 * hv, TV_SOFT * hv);
  [lo, hi] = solve(hv); let c = softClamp(aim(hv), lo, Math.max(lo, hi), TV_SOFT * hv);
  // the yaw allowance above is measured on the ground; a ball low in the frame and close to the rail (near-side corners)
  // sits nearer the lens plane, so on screen it lands wider than that. Measure it on screen and open the lens by the
  // overshoot (continuous in the ball position, so the zoom never steps; same 1.8x cap)
  const sy = Math.sin(yaw), cyw = Math.cos(yaw), dx = bx - px, dy = by - py, dz = 0.4 - pz, ex = kx - px, ey = ky - py;
  const wMax = 1.8 + (TV_WC - 1.8) * cw;
  for (let it = 0; it < 3 && wide < wMax; it++) {
    const zc = (dx * sy - dy * cyw) * Math.cos(c) - dz * Math.sin(c), zk = (ex * sy - ey * cyw) * Math.cos(c) - dz * Math.sin(c);
    const xr = Math.max(Math.abs(dx * cyw + dy * sy) / Math.max(1, zc), keep ? Math.abs(ex * cyw + ey * sy) / Math.max(1, zk) : 0);
    const k = Math.min(wMax / wide, xr / (TV_X * th)); if (k <= 1) break;
    wide *= k; th *= k; hv = Math.atan(Math.tan(hv) * k); [lo, hi] = solve(hv); c = softClamp(aim(hv), lo, Math.max(lo, hi), TV_SOFT * hv);
  }
  const gd = pz / Math.tan(Math.max(4 * D2R, c));               // ground distance of the centre ray's hit
  out.px = px; out.py = py; out.pz = pz;
  out.lx = px + Math.sin(yaw) * gd; out.ly = py - Math.cos(yaw) * gd; out.lz = 0;
  out.fov = clamp(2 * hv / D2R, 6, 75);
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
export function keepInBowl(s, B = SHELL0, fine = false) {
  const px = s.px, py = s.py, pz = s.pz; const at = (t) => { s.px = px + (s.lx - px) * t; s.py = py + (s.ly - py) * t; s.pz = pz + (s.lz - pz) * t; return standClear(B, s.px, s.py, s.pz) && sightClear(B, s); };
  for (let i = 0; i <= 48; i++) { const t = i / 50;
    if (at(t)) {
      if (!fine || i === 0) return t;
      // a following camera: refine the step (bisection) so the distance changes continuously as the camera pans
      let lo = (i - 1) / 50, hi = t; for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (at(m)) hi = m; else lo = m; }
      at(hi); return hi;
    } }
  at(0.96); return 0.96;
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

/** @returns {any} camera state. mode = the viewer's camera; dir = a director's cut over it (set pieces, replays), or null. */
/**
 * Broadcast tightening for a crowded phase (pure): how much the director zooms in when the players around the ball are
 * packed (a scramble in the box, a press in a corner), as on television, where the main camera closes in on the action
 * and lets the empty grass go. r6 = distance (m) from the ball to the sixth-nearest player (either side, keepers
 * included); x = ball along the pitch. Full tightening (+TV_CZ, players about 40 % taller) with r6 <= 10 m in the final
 * third, a third of it at midfield; nothing once r6 >= 20 m or the ball is travelling fast (a long ball needs the wide shot).
 * @param {number} r6 @param {number} x @param {number} [speed] ball speed m/s @returns {number} zoom boost 0..TV_CZ
 * @example crowdZoom(8, 95) // 0.4 ; crowdZoom(22, 95) // 0
 */
export function crowdZoom(r6, x, speed = 0) {
  if (!Number.isFinite(r6)) return 0;
  const tight = smooth01((20 - r6) / 10), third = smooth01((Math.abs(x - 52.5) - 14) / 18), calm = 1 - smooth01((speed - 9) / 8);
  return TV_CZ * tight * (0.35 + 0.65 * third) * calm;
}
const TV_CZ = 0.4;

// ---------- broadcast director's main camera: where to aim (prediction from the tape), safe frame ----------
/** Follow-camera tuning. LA: look-ahead (s) at rest and per m/s of ball speed (capped); H: how far the tape is read ahead
 * (s); CM: pull toward the play's centre of mass (players within CR m); AT: metres of extra room ahead of the side in
 * possession; DZ: dead zone (fraction of the visible width across, metres up/down the pitch); SAFE: the ball's hard
 * frame (NDC: ±0.8 across = 10..90 % of the width, -0.8..+0.76 up/down); SOFT: where the soft catch-up starts. */
const AIM = { LA0: 0.3, LAK: 0.035, LA1: 1.15, H: 1.8, CM: 0.2, CR: 16, AT: 3.2, DZX: 0.07, DZY: 1.5, SAFE: 0.8, SAFEB: 0.8, SAFET: 0.76, SOFT: 0.6, SOFTB: 0.7, SOFTT: 0.6 };
const FOLLOW_MODES = { tv: 1, high: 1, top: 1, near: 1 };
const PRED = { x: 0, y: 0, lx: 0, ly: 0, land: false, far: 0, sp: 0 };
/**
 * Where the ball is going (pure, zero allocation): reads the tape's frames ahead of t (the tape runs a little ahead of
 * the picture). Fills out: x, y = the ball's ground position after the look-ahead (longer for a faster ball); land =
 * the ball is in the air (a lofted pass, a clearance, a cross) and lx, ly = where it comes down (or is next controlled);
 * far = metres it travels within the read window; sp = speed now (m/s). Stops at a teleport (a set-piece placement), so
 * the camera never pans toward the next restart before the cut. Without a tape: ball + velocity × look-ahead.
 * @param {any} tape render/tape.js tape (frames[], index()) or null @param {number} t view time
 * @param {{x:number,y:number,z?:number,vx?:number,vy?:number}} b drawn ball @param {any} [out]
 */
export function predictBall(tape, t, b, out = PRED) {
  let vx = b.vx || 0, vy = b.vy || 0; const F = tape && tape.frames;
  out.x = b.x; out.y = b.y; out.lx = b.x; out.ly = b.y; out.land = false; out.far = 0;
  if (!F || F.length < 2 || typeof tape.index !== 'function') {
    const sp = Math.hypot(vx, vy); out.sp = sp; const la = Math.min(AIM.LA1, AIM.LA0 + AIM.LAK * sp);
    out.x = b.x + vx * la; out.y = b.y + vy * la; out.lx = out.x; out.ly = out.y; out.far = sp * la; return out;
  }
  const i0 = tape.index(t); const a = F[i0], n = F[Math.min(F.length - 1, i0 + 1)];
  if (n !== a && n.t > a.t) { vx = (n.ball[0] - a.ball[0]) / (n.t - a.t); vy = (n.ball[1] - a.ball[1]) / (n.t - a.t); }
  const sp = Math.hypot(vx, vy); out.sp = sp; const la = Math.min(AIM.LA1, AIM.LA0 + AIM.LAK * sp);
  let px = b.x, py = b.y, pt = t, got = false, air = (b.z || 0) > 1.2, peak = b.z || 0, landed = false;
  for (let j = i0 + 1; j < F.length; j++) {
    const f = F[j]; const dt = f.t - t; if (dt <= 0) continue; if (dt > AIM.H) break;
    const x = f.ball[0], y = f.ball[1], z = f.ball[2];
    if (Math.hypot(x - px, y - py) > 4.5 * Math.max(1, (f.t - pt) / 0.1)) break;   // teleport (restart placement, replay seam)
    // the look-ahead point (linear between the frames around it)
    if (!got && dt >= la) { const u = clamp((la - (pt - t)) / Math.max(1e-3, f.t - pt), 0, 1); out.x = px + (x - px) * u; out.y = py + (y - py) * u; got = true; }
    out.far = Math.max(out.far, Math.hypot(x - b.x, y - b.y));
    if (z > 1.2) { air = true; peak = Math.max(peak, z); }
    if (air && !landed && (z < 0.45 && peak > 1.2 || f.owner != null && f.owner !== a.owner && j > i0 + 1)) { out.lx = x; out.ly = y; landed = true; }
    px = x; py = y; pt = f.t;
  }
  if (!got) { out.x = px; out.y = py; }
  if (air && peak > 1.6 && landed) out.land = true; else { out.lx = out.x; out.ly = out.y; }
  return out;
}

/** Ball position on screen for a shot (NDC: x, y in -1..1 inside the frame; z = depth, m). Pure, zero allocation. */
const NDC = { x: 0, y: 0, z: 0 };
export function screenOf(s, x, y, z, aspect, out = NDC) {
  let fx = s.lx - s.px, fy = s.ly - s.py, fz = s.lz - s.pz; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  const rl = Math.hypot(fx, fy) || 1; const rx = fy / rl, ry = -fx / rl;   // right (horizontal)
  const ux = ry * fz, uy = -rx * fz, uz = rx * fy - ry * fx;                // up = right × forward
  const dx = x - s.px, dy = y - s.py, dz = z - s.pz; const d = dx * fx + dy * fy + dz * fz; const th = Math.tan(s.fov * D2R / 2);
  const dd = Math.max(0.1, d); out.x = (dx * rx + dy * ry) / dd / th / Math.max(0.3, aspect); out.y = (dx * ux + dy * uy + dz * uz) / dd / th; out.z = d; return out;
}

/**
 * The director's aim for the main camera (pure; zero allocation): the predicted ball (look-ahead along its path, the
 * landing point of a lofted ball, weighted toward it the longer the flight), pulled a little toward the play's centre
 * of mass (the carrier and the players around the ball) and shifted toward the goal the side in possession attacks.
 * @param {{x:number,y:number}} P predictBall() result @param {any} b ball {x, y, owner?} @param {ArrayLike<any>|null} ps players {x, y, side, id}
 * @param {any} out
 */
export function directorAim(P, b, ps, out, owner = b.owner) {
  let ax = P.x, ay = P.y;
  if (P.land) { const w = clamp(Math.hypot(P.lx - b.x, P.ly - b.y) / 30, 0.35, 0.7); ax = b.x + (P.lx - b.x) * w; ay = b.y + (P.ly - b.y) * w; }
  if (ps && ps.length) {
    let sw = 0, sx = 0, sy = 0, own = -1, gx = 52.5, gd = -1;
    for (let i = 0; i < ps.length; i++) { const q = ps[i]; const d = Math.hypot(q.x - b.x, q.y - b.y); if (owner != null && q.id === owner) own = q.side;
      if (d < AIM.CR) { const w = 1 - d / AIM.CR; sw += w; sx += q.x * w; sy += q.y * w; } }
    if (sw > 0.8) { ax += (sx / sw - ax) * AIM.CM; ay += (sy / sw - ay) * AIM.CM * 0.7; }
    // the side in possession attacks away from its own keeper (its deepest player, any frame): room ahead of the play
    if (own >= 0) { for (let i = 0; i < ps.length; i++) { const q = ps[i]; if (q.side !== own) continue; const e = Math.abs(q.x - 52.5); if (e > gd) { gd = e; gx = q.x; } }
      if (gd > 30) { const s = gx < 52.5 ? 1 : -1; ax += s * AIM.AT * smooth01((Math.abs((s > 0 ? 105 : 0) - b.x) - 8) / 20); } }
  }
  out.x = clamp(ax, -2, 107); out.y = clamp(ay, -1, 69); return out;
}
const AIMO = { x: 0, y: 0 };

export function createCam3d(mode = 'tv', zoom = 1) {
  return { mode: MODES3D.includes(mode) ? mode : 'tv', dir: null, zoom, x: 52.5, y: 34, vx: 0, vy: 0, ax: 52.5, ay: 34, z: zoom, zv: 0, b: 0, bv: 0, aspect: 16 / 9, shake: 0, shT: 0, init: false, ld: 0, fvx: 0, fvy: 0, endS: 1, eff: mode, shell: null, shot: { px: 52.5, py: 108, pz: 22, lx: 52.5, ly: 34, lz: 0, fov: 30 }, sm: null };
}
/** The shot the camera actually takes: the director's cut if any, and 'end' resolved to the goal play is nearer. */
function effMode(c) { const m = c.dir || c.mode; return m === 'end' ? (c.endS > 0 ? 'endR' : 'endL') : m; }

/**
 * Spring the camera toward a focus (ball + lead). dt = wall seconds. A change of shot (the viewer's camera, a director's
 * cut, the 'end' camera swapping goals) is a cut, as on television: the new shot starts framed, it never swoops across.
 * @param {any} c @param {{x:number,y:number,vx?:number,vy?:number}} f @param {number} dt
 * @param {{snap?:boolean, zoomBoost?:number, span?:number, goalS?:number, nearY?:number, crowd?:number, net?:number, ball?:any, tape?:any, t?:number, players?:any, owner?:any, rest?:boolean}} [o] span / goalS (replay shot 'repS'): metres from the
 *   shooter to the ball, and which way he shoots (+1 toward x=105); crowd: broadcast tightening (crowdZoom); net: the ball is in the back of the net (push-in)
 *   ball {x, y, z}: the drawn ball in open play. With it the tv / high / top cameras work as a broadcast director's main
 *   camera (aim from tape + t: predictBall / directorAim, players: the sample's players, owner: the ball carrier's id,
 *   rest: a set piece is being taken, keep the focus' framing) and every follow camera (tv, high, top, near) keeps the
 *   ball inside its safe frame (safeFrame). Without it the camera follows f as before.
 */
export function follow3d(c, f, dt, o = {}) {
  if (c.mode === 'end' || c.dir === 'end') { if (f.x > 52.5 + 14) c.endS = 1; else if (f.x < 52.5 - 14) c.endS = -1; }   // hysteresis: no flip-flop at halfway
  const mode = effMode(c); const cut = mode !== c.eff; c.eff = mode;
  const near = mode === 'near' || mode === 'rep' || mode === 'repS'; const lead = mode === 'top' ? 0.3 : 0.55;
  // the focus velocity is low-passed first (a pass changes it in one frame; the frame should glide, not lurch); the
  // near camera filters faster: it is tight, a long ball would leave the frame before a slow filter caught up
  const snap = o.snap || !c.init || cut; const kv = snap ? 1 : 1 - Math.exp(-dt * (near ? 6 : 3.5));
  c.fvx += ((f.vx || 0) - c.fvx) * kv; c.fvy += ((f.vy || 0) - c.fvy) * kv;
  let tx = f.x + c.fvx * lead, ty = f.y + c.fvy * lead * 0.6; const tb = mode === 'tv' ? Math.min(0.12, (o.zoomBoost || 0) * 0.4) : o.zoomBoost || 0;   // broadcast: zoom changes stay gentle
  // director's main camera (tv, high, top in open play, o.ball given): aim at where the ball is going (the tape is read
  // ahead), the landing point of a lofted ball, pulled toward the play and with room ahead of the attack; a set piece
  // (o.rest) keeps the focus' own framing (taker and box). The spring then needs no velocity lead of its own.
  const dirCam = !!o.ball && (mode === 'tv' || mode === 'high' || mode === 'top');
  let P = null;
  if (dirCam) { P = predictBall(o.tape || null, o.t || 0, o.ball); c.psp = P.sp; c.pfar = P.far;
    if (!o.rest) { directorAim(P, o.ball, o.players || null, AIMO, o.owner != null ? o.owner : o.ball.owner); tx = AIMO.x; ty = AIMO.y; }
    // the aim steps (the tape's 10 Hz frames, a pass picking out its landing point, possession changing hands): a short
    // pre-filter turns each step into a ramp, so the spring after it never jerks
    const kt = snap || c.atx == null ? 1 : 1 - Math.exp(-dt / 0.22); c.atx = c.atx == null || snap ? tx : c.atx + (tx - c.atx) * kt; c.aty = c.aty == null || snap ? ty : c.aty + (ty - c.aty) * kt; tx = c.atx; ty = c.aty; }
  else { c.atx = null; c.aty = null; }
  // near camera: a spring trailing a moving target lags by 2v/ω, so aim that far ahead along the ball's travel
  // (focus velocity is ball velocity × 0.3) and stiffen the spring on a fast ball; capped so a stopped pass settles
  let wx = near ? 2.7 + clamp((Math.hypot(c.fvx, c.fvy) / 0.3 - 8) * 0.12, 0, 2.3) : mode === 'top' ? 2.6 : mode === 'tv' ? 2.1 : 2.5, wy = near ? wx * 0.95 : mode === 'tv' ? 1.7 : 2.2;
  if (near) { tx += clamp(c.fvx / 0.3 * 2 / wx * 0.85, -14, 14); ty += clamp(c.fvy / 0.3 * 2 / wy * 0.6, -8, 8); }
  if (dirCam) {
    // velocity-adaptive stiffness: a calm build-up pans slowly (time constant about .55 s), a long ball or a switch of
    // play catches up quicker (down to about .25 s); the stiffness itself eases (no step in the pan's acceleration)
    const k = smooth01((P.sp - 7) / 16) * 0.75 + smooth01((P.far - 14) / 24) * 0.25;
    const wT = 1.8 + 2.4 * k; c.wk = snap || c.wk == null ? wT : c.wk + (wT - c.wk) * (1 - Math.exp(-dt / (wT > c.wk ? 0.15 : 0.6)));
    wx = c.wk * (mode === 'top' ? 1.1 : 1); wy = c.wk * 0.8;
  }
  // which way play runs (for the near camera's trailing angle): slow, and only from real movement
  const ldT = mode === 'repS' && o.goalS ? o.goalS : Math.abs(c.fvx) > 1.5 ? clamp(c.fvx / 6, -1, 1) : c.ld * 0.98; c.ld = snap ? ldT : c.ld + (ldT - c.ld) * Math.min(1, dt * 0.7);
  // dead zone (wide cameras): small touches around the ball do not move the frame; only the excess beyond it does
  // (director's camera: a central window 7 % of the frame width across and 1.5 m up/down the pitch, growing to 12 % and
  // 2.5 m while the ball is still or barely rolling, so a team passing it about in a calm spell does not keep the frame drifting)
  if (snap) { c.ax = tx; c.ay = ty; }
  else if (!near) { const vw = (VIS[mode] || VIS.tv)[1] / (1 + Math.max(0, c.b || 0)); const calm = dirCam ? 1 - smooth01((P.sp - 1) / 5) : 0; const dzx = dirCam ? Math.max(1.6, (AIM.DZX + 0.05 * calm) * vw) * (mode === 'top' ? 1.6 : 1) : mode === 'top' ? 3 : 1.6, dzy = dirCam ? (AIM.DZY + calm) * (mode === 'top' ? 1.4 : 1) : mode === 'top' ? 2 : 1.1; const ex = tx - c.ax, ey = ty - c.ay;
    if (Math.abs(ex) > dzx) c.ax += ex - Math.sign(ex) * dzx; if (Math.abs(ey) > dzy) c.ay += ey - Math.sign(ey) * dzy; tx = c.ax; ty = c.ay; }
  if (snap) { c.x = tx; c.y = ty; c.vx = c.vy = 0; c.z = c.zoom; c.zv = 0; c.b = tb; c.bv = 0; c.init = true; }
  else {
    // leash (wide cameras): on a fast switch of play the spring lags and the ball could leave the frame; as the gap to
    // the ball grows past a margin the spring stiffens (smoothly: the frame speeds up, it never jumps). Director's
    // camera: measured on screen instead (where the ball was in the last frame): past 58 % of the half-frame the
    // spring stiffens, up to 4x at the safe frame's edge
    let lx = 1, ly = 1;
    if (dirCam || (o.ball && FOLLOW_MODES[mode])) { const ux = Math.max(0, (Math.abs(c.bnx || 0) - AIM.SOFT) / (AIM.SAFE - AIM.SOFT)), by = c.bny || 0, uy = by < 0 ? Math.max(0, (-by - AIM.SOFTB) / (AIM.SAFEB - AIM.SOFTB)) : Math.max(0, (by - AIM.SOFTT) / (AIM.SAFET - AIM.SOFTT));
      lx = 1 + 3 * smooth01(ux); ly = 1 + 3 * smooth01(uy); }
    else if (!near) { const vw = (VIS[mode] || VIS.tv)[1], mx = vw * (mode === 'top' ? 0.3 : 0.2), my = vw * (mode === 'top' ? 0.2 : 0.11);
      const rx = Math.max(0, Math.abs(f.x - c.x) / mx - 1), ry = Math.max(0, Math.abs(f.y - c.y) / my - 1);
      lx = 1 + 2 * Math.min(1, rx * rx + rx); ly = 1 + 2 * Math.min(1, ry * ry + ry); }
    springIn(c, 'x', 'vx', tx, wx * lx, dt); springIn(c, 'y', 'vy', ty, wy * ly, dt);
    springIn(c, 'z', 'zv', c.zoom, 3, dt); springIn(c, 'b', 'bv', tb, 1.6, dt);
  }
  // situational zoom (wider on a long ball, tighter by the box), low-passed so the frame breathes rather than pumps
  let sz = mode === 'tv' ? 1 + (situZoom(f) - 1) * 0.45 : near ? situZoom(f) : 1;
  // director's camera: wider on a fast transition or a long ball (by the ball's speed and how far it goes in the next
  // two seconds), tighter on a slow build-up and around the box; widening is quick (about .5 s), closing in slow (about
  // 1.8 s), and the whole range is small (about -17 % .. +8 %), so the frame breathes instead of pumping
  if (dirCam && mode === 'tv') { const fast = smooth01((P.sp - 11) / 13) * 0.11 + smooth01((P.far - 18) / 22) * 0.07;
    const bx = o.ball.x, by = o.ball.y, dx = Math.min(bx, 105 - bx), box = dx < 24 && Math.abs(by - 34) < 26 ? (1 - dx / 24) * (1 - Math.max(0, Math.abs(by - 34) - 14) / 12) : 0;
    const calm = (1 - smooth01((P.sp - 2) / 6)) * (1 - smooth01((P.far - 8) / 10)); sz = clamp(1 + box * 0.06 + calm * 0.03 - fast, 0.83, 1.09); }
  ease2(c, 'sz', 'szv', sz, dirCam ? (sz < c.sz ? 0.5 : 1.8) : 1.1, dt, snap);
  let bst = Math.max(-0.3, (1 + Math.max(0, near ? c.b * 0.5 : c.b)) * c.sz - 1);
  if (mode === 'repS') {   // replay shot: tight on the shooter, then opening up just enough to keep him and the ball in frame
    const V = VIS.repS, zi = clamp(c.z, 0, 2), i0 = Math.floor(zi), i1 = Math.min(2, i0 + 1), v0 = V[i0] + (V[i1] - V[i0]) * (zi - i0);
    const need = (o.span || 0) * 1.25 + 6; const sp = snap || c.spn == null ? need : c.spn + (need - c.spn) * Math.min(1, dt * 4); c.spn = sp;
    bst = Math.max(-0.65, Math.min(0, v0 / Math.max(v0, sp) - 1));
  } else c.spn = null;
  // live goal close-up: opens up (eased, about .6 s) to hold the team-mates running in to the scorer (o.grp: the farthest
  // of them, m), at most 1.35x the shot's own width
  if (mode === 'rep' && o.grp != null) { const V = VIS.rep, v0 = V[1]; const need = Math.min(v0 * 1.35, o.grp > 0 ? o.grp * 1.2 + 5 : 0); const gT = Math.max(0, need / v0 - 1);
    c.gw = snap || c.gw == null ? gT : c.gw + (gT - c.gw) * (1 - Math.exp(-dt / 0.6)); bst = (1 + bst) / (1 + c.gw) - 1; } else c.gw = null;
  // broadcast: tighter on a crowded phase (o.crowd, from crowdZoom), low-passed slowly (in about 1.2 s, out about 2 s) so
  // the frame closes in on a scramble and eases back as play opens, never pumping with each touch
  if (mode === 'tv') { const ct = Math.max(0, o.crowd || 0); ease2(c, 'cz', 'czv', ct, ct > (c.cz || 0) ? 1.2 : 2, dt, snap); c.cz = Math.max(0, c.cz);
    bst = (1 + bst) * (1 + c.cz) - 1; } else c.cz = 0;
  // broadcast: the ball in the back of the net (o.net): the operator pushes in a touch on the goalmouth (about 5 %, in
  // about .3 s, easing back over about 1.2 s) and pans on into the goal (shotFor yawX below), so the net taking the ball
  // reads from the main camera; no snap, no shake
  if (mode === 'tv') { const nt = o.net ? 0.05 : 0; if (snap || c.pn == null) { c.pn = 0; c.pnv = 0; } else springIn(c, 'pn', 'pnv', nt, 2.15 / (nt > c.pn ? 0.3 : 1.2), dt); c.pn = Math.max(0, c.pn);
    bst = (1 + bst) * (1 + c.pn) - 1; } else c.pn = 0;
  // broadcast: how far toward the camera the play reaches (o.nearY, the nearest outfield player across the picture's
  // width), low-passed (about 1.5 s) so a full-back stepping up or back does not bob the frame
  if (o.nearY != null && Number.isFinite(o.nearY)) ease2(c, 'ny', 'nyv', o.nearY, 1.5, dt, snap || c.ny == null);
  else if (snap) c.ny = null;
  // (with the push-in the pan may also swing up to 5 degrees further, so the goal and its net come inside the frame
  // instead of sitting on its edge: the operator follows the ball into the goal)
  const yx = mode === 'tv' ? (c.pn || 0) / 0.05 * 5 : 0, ny = mode === 'tv' ? c.ny : null;
  // the safe frame's own lens opening (safeFrame, when even a shot on the ball cannot hold it) closes again gently
  if (o.ball && FOLLOW_MODES[mode]) { ease2(c, 'gwd', 'gwdv', 0, 1.0, dt, snap || c.gwd == null); c.gwd = Math.max(0, c.gwd); bst = (1 + bst) / (1 + c.gwd) - 1; } else { c.gwd = 0; c.gwdv = 0; }
  // the ball the composition makes room for (lens, pan allowance): second-order smoothed (about .15 s), since the
  // 10 Hz tape gives the ball a corner in its path every frame of the tape and the frame must not inherit them
  let kp = null; if (o.ball && FOLLOW_MODES[mode]) { ease2(c, 'kx', 'kxv', clamp(o.ball.x, -2, 107), 0.15, dt, snap || c.kx == null); ease2(c, 'ky', 'kyv', clamp(o.ball.y, -1, 69), 0.15, dt, snap || c.ky == null); kp = KP; kp.x = c.kx; kp.y = c.ky; }
  shotFor(mode, c.z, c.x, c.y, c.aspect, bst, c.shot, c.ld, c.shell, ny, yx, kp);
  if (kp) safeFrame(c, mode, bst, o.ball, dt, ny, yx, snap, kp);
  if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 1.8); c.shT += dt * 43; c.shot.pz += Math.sin(c.shT) * c.shake * 0.12; }
  return c.shot;
}

/**
 * Hard guarantee of the follow cameras: the ball stays inside the safe frame (10..90 % of the width, the vertical band
 * AIM.SAFEB..SAFET; a lofted ball counts at 2.2 m at most, so a high ball may rise out of the top while its landing area
 * stays in). If the shot would lose it, the camera's focus is moved toward the ball just as far as needed (bisection;
 * the shot keeps its own composition rules at every step), carrying that move into the spring's velocity so the next
 * frames keep pace instead of being pulled back; if even a shot centred on the ball cannot hold it (the yaw limit in a
 * corner), the lens opens just enough. Records the ball's place on screen (c.bnx, c.bny) for the soft leash. In place.
 */
function safeFrame(c, mode, bst, b0, dt, ny, yx, snap, kp) {
  // a ball out of play (over a touchline for a throw, in the net) is held where the shot itself can reach: on the lines
  const b = SFB; b.x = clamp(b0.x, -2, 107); b.y = clamp(b0.y, -1, 68.6); const A = c.aspect, bz = Math.min(2.2, b0.z || 0) + 0.15;
  SFB.z = bz; SFB.a = A; const inside = insideSafe;
  let p = screenOf(c.shot, b.x, b.y, bz, A);
  if (Math.abs(p.x) <= AIM.SAFE && p.y >= -AIM.SAFEB && p.y <= AIM.SAFET && p.z > 0) { c.bnx = p.x; c.bny = p.y; c.gx = 0; return; }
  const x0 = c.x, y0 = c.y; let lo = 0, hi = 1;
  shotFor(mode, c.z, b.x, b.y, A, bst, c.shot, c.ld, c.shell, ny, yx, kp);
  if (inside(c.shot)) {
    for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; shotFor(mode, c.z, x0 + (b.x - x0) * m, y0 + (b.y - y0) * m, A, bst, c.shot, c.ld, c.shell, ny, yx, kp); if (inside(c.shot)) hi = m; else lo = m; }
    c.x = x0 + (b.x - x0) * hi; c.y = y0 + (b.y - y0) * hi;
  } else {   // centred on the ball and still out: open the lens just enough (at most 1.6x wider in all), from where the
    // camera was if that is enough (a clamped shot, the high camera in a corner, may hold the ball better from there),
    // else on the ball; it stays open and eases shut
    // (not for the high and tactical views: their look-at is held off the goal lines by the frame width, so a wider lens there pulls it further in)
    const cap = mode === 'high' || mode === 'top' ? 0 : Math.max(0, 1.6 / (1 + (c.gwd || 0)) - 1); let fx = x0, fy = y0;
    shotFor(mode, c.z, fx, fy, A, (1 + bst) / (1 + cap) - 1, c.shot, c.ld, c.shell, ny, yx, kp); if (!inside(c.shot)) { fx = b.x; fy = b.y; }
    let wl = 0, wh = cap;
    for (let k = 0; k < 8 && cap > 0.001; k++) { const m = (wl + wh) / 2; shotFor(mode, c.z, fx, fy, A, (1 + bst) / (1 + m) - 1, c.shot, c.ld, c.shell, ny, yx, kp); if (inside(c.shot)) wh = m; else wl = m; }
    c.x = fx; c.y = fy; bst = (1 + bst) / (1 + wh) - 1; c.gwd = Math.min(0.6, (1 + (c.gwd || 0)) * (1 + wh) - 1); c.gwdv = 0;
  }
  // the move becomes the spring's velocity (only ever speeding it up toward the ball), so the pan carries on smoothly
  if (!snap && dt > 0) { const vx = (c.x - x0) / dt, vy = (c.y - y0) / dt; if (vx * c.vx <= 0 || Math.abs(vx) > Math.abs(c.vx)) c.vx = vx; if (vy * c.vy <= 0 || Math.abs(vy) > Math.abs(c.vy)) c.vy = vy; }
  shotFor(mode, c.z, c.x, c.y, A, bst, c.shot, c.ld, c.shell, ny, yx, kp);
  p = screenOf(c.shot, b.x, b.y, bz, A); c.bnx = p.x; c.bny = p.y; c.gx = (c.gx || 0) + 1;
}
const SFB = { x: 0, y: 0, z: 0, a: 1 }, KP = { x: 0, y: 0 };
/** Is the ball (SFB) inside the safe frame of shot s? */
function insideSafe(s) { const p = screenOf(s, SFB.x, SFB.y, SFB.z, SFB.a); return Math.abs(p.x) <= AIM.SAFE && p.y >= -AIM.SAFEB && p.y <= AIM.SAFET && p.z > 0; }

/**
 * Camera height (m) that clears the line of sight over figures standing between a low camera and what it looks at
 * (goal replay close-ups: a team-mate walking across the near side of the shot used to fill the middle of the frame with
 * the back of his head). s: {px, py, pz, lx, ly, lz, fov?} (pitch metres, z up, fov vertical degrees); pts: [x, y, ...]
 * figure positions; head: the height to clear (m); r: how near the sightline (m, across the ground) counts as in the
 * way. A figure near the lens (within 40 % of the way) must drop out of the bottom of the frame altogether and counts
 * across the middle of the picture's width; one further on only has to stay under the line to the subject; the last
 * 25 % (the subject and those beside him) is ignored. Returns at least s.pz. Pure.
 * @param {{px:number, py:number, pz:number, lx:number, ly:number, lz:number, fov?:number}} s @param {ArrayLike<number>} pts @param {number} [head] @param {number} [r] @param {number} [aspect]
 */
export function sightLift(s, pts, head = 2.15, r = 0.9, aspect = 16 / 9) {
  const dx = s.lx - s.px, dy = s.ly - s.py, D = Math.hypot(dx, dy); if (D < 1) return s.pz;
  const ux = dx / D, uy = dy / D; let pz = s.pz; const th = Math.tan((s.fov || 30) * Math.PI / 360);
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const ox = pts[i] - s.px, oy = pts[i + 1] - s.py; const a = ox * ux + oy * uy; const u = a / D; if (u < 0.03 || u > 0.75) continue;
    const near = Math.max(0, 1 - u / 0.4); const off = Math.abs(ox * uy - oy * ux); if (off > Math.max(r, 0.5 * a * th * aspect * near)) continue;
    const z = s.lz - D * th * 0.95 * near;   // the point the sightline must clear him toward: the subject, or for a near figure the bottom edge under it
    const need = (head - z * u) / (1 - u); if (need > pz) pz = need;   // the line's height at the figure: pz + (z - pz) * u >= head
  }
  return pz;
}

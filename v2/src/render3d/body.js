/**
 * Procedural skinned footballer (no external assets): a 17-bone skeleton and one low/mid-poly SkinnedMesh built from
 * lofted rings, one draw call per player. Kit (shirt with stripes and the number on the back, shorts, socks, boots),
 * skin and hair come from a small per-player canvas atlas.
 *
 *   const fig = createFigure(THREE, { kit, gk, num, look });  // look = render/sprites.js lookFor(p)
 *   scene.add(fig.root);
 *   applyPose(fig, P);          // P from render3d/pose.js
 *   fig.dispose();
 *
 * The figure faces +Z with its left at +X; 1.80 m tall at scale 1. Main thread only.
 * @module render3d/body
 */
import { CH, LEG, STAND_Y } from './pose.js';
import { patternSlot2, numberInk } from '../render/kits.js';

export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];
// bind positions (world, figure space) of each bone's joint
const SH = 0.222, HIPX = 0.1;
const POS = [
  [0, STAND_Y, 0], [0, 1.1, 0], [0, 1.28, -0.01], [0, 1.5, -0.02], [0, 1.58, -0.01],
  [SH, 1.43, -0.02], [SH + 0.012, 1.15, -0.02], [SH + 0.02, 0.89, -0.01],
  [-SH, 1.43, -0.02], [-SH - 0.012, 1.15, -0.02], [-SH - 0.02, 0.89, -0.01],
  [HIPX, STAND_Y - LEG.HJ, 0], [HIPX, STAND_Y - LEG.HJ - LEG.LT, 0.005], [HIPX, LEG.AH, 0],
  [-HIPX, STAND_Y - LEG.HJ, 0], [-HIPX, STAND_Y - LEG.HJ - LEG.LT, 0.005], [-HIPX, LEG.AH, 0],
];
// atlas (logical 256 × 384 px, 0 = top): torso band 0..128 is the shirt wrap, then flat rows, then the head band
// 256..320 (face, hairline, beard) wrapped round the head, then the hair band 320..384 (strands running crown → edge,
// wrapped round the hair shell). ROW values are pixel centres / 256 (as before the head band).
const AH = 384;
const ROW = { sleeve: 0.53, shorts: 0.585, socks: 0.65, skin: 0.71, hair: 0.77, boot: 0.83, glove: 0.89, collar: 0.95, sockTop: 0.62 };
// flat rows with their own v (pixel rows): shorts waist -> hem, boot heel -> toe, glove wrist -> fingertips
const SHORTS_PX = ROW.shorts * 256 - 6.5, BOOT_PX = ROW.boot * 256 - 6, GLOVE_PX = ROW.glove * 256 - 6;
/** head band pixel row for a height on the head (figure metres) */
const headPx = (y) => 318 - (y - 1.5) * 187.5;

/**
 * Lofted ring geometry. rings: {cx, cy, cz, rx, rr, rb?, b, b2, w2, row|tv|px} along an axis ('y' rings lie in XZ, 'z'
 * in XY). rr is the depth toward +Z (front), rb toward −Z (back, defaults to rr). u wraps round the ring (front = 0,
 * back = 0.5); a ring's v is its atlas row (×256 px), torso v (tv, ×256 px) or a head-band pixel (px).
 */
function loft(out, rings, seg, axis, cap) {
  const base = out.p.length / 3;
  const vOf = (r) => 1 - (r.px != null ? r.px : (r.tv != null ? r.tv : r.row) * 256) / AH;
  for (const r of rings) {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2; let s = Math.sin(a), c = Math.cos(a); const d = c < 0 && r.rb != null ? r.rb : r.rr;
      const q = c >= 0 ? r.sq : r.sqb; if (q && axis === 'y') { const e = 2 / q; s = Math.sign(s) * Math.pow(Math.abs(s), e); c = Math.sign(c) * Math.pow(Math.abs(c), e); }   // superellipse: flatter face / chest
      if (axis === 'y') out.p.push(r.cx + s * r.rx, r.cy + (r.tilt ? r.tilt * c : 0), r.cz + c * d), out.n.push(s / r.rx, 0, c / d);
      else out.p.push(r.cx + s * r.rx, r.cy + c * d, r.cz), out.n.push(s / r.rx, c / d, 0);
      out.uv.push(i / seg, vOf(r));
      out.si.push(r.b, r.b2 ?? r.b, 0, 0); const w2 = r.b2 != null ? r.w2 || 0 : 0; out.sw.push(1 - w2, w2, 0, 0);
    }
  }
  const n = seg + 1; const P = out.p;
  const V = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const nrm = (i0, i1, i2) => { const a = V(i0), b = V(i1), c = V(i2); const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  // winding: outward normals whichever way the rings run (checked on a quad of the widest ring pair)
  let jm = 0; for (let j = 1; j < rings.length - 1; j++) if (rings[j].rx > rings[jm].rx) jm = j;
  const q0 = base + jm * n + 1; const rc = rings[jm]; const out0 = [P[q0 * 3] - rc.cx, P[q0 * 3 + 1] - rc.cy, P[q0 * 3 + 2] - rc.cz];
  if (axis === 'y') out0[1] = 0; else out0[2] = 0;
  const flipW = dot(nrm(q0, q0 + 1, q0 + n), out0) < 0;
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = base + j * n + i, b2 = a + n;
    if (flipW) out.ix.push(a, b2, a + 1, a + 1, b2, b2 + 1); else out.ix.push(a, a + 1, b2, a + 1, b2 + 1, b2);
  }
  if (cap) for (const [ri] of cap) {   // fan cap on the first/last ring, facing away from its neighbour
    const r = rings[ri]; const nb = rings[ri === 0 ? 1 : ri - 1]; const ci = P.length / 3;
    out.p.push(r.cx, r.cy, r.cz); const d = [r.cx - nb.cx, r.cy - nb.cy, r.cz - nb.cz]; out.n.push(d[0], d[1], d[2]);
    out.uv.push(0.5, vOf(r)); out.si.push(r.b, r.b2 ?? r.b, 0, 0); const w2 = r.b2 != null ? r.w2 || 0 : 0; out.sw.push(1 - w2, w2, 0, 0);
    const s0 = base + ri * n; const f = dot(nrm(ci, s0, s0 + 1), d) < 0;
    for (let i = 0; i < seg; i++) f ? out.ix.push(ci, s0 + i + 1, s0 + i) : out.ix.push(ci, s0 + i, s0 + i + 1);
  }
}

/**
 * Smoother silhouettes: insert k rings between each pair of neighbouring rings that share bones and atlas row (a hem or
 * colour step is left sharp), placed on a Catmull-Rom curve through the profile (radii, centre, atlas v, weights); the
 * coordinate along the loft axis stays between the pair, so rings never fold. Pure.
 */
function smooth(rings, k, axis = 'y') {
  if (!k) return rings; const A = axis === 'y' ? 'cy' : 'cz';
  const F = ['cx', 'cy', 'cz', 'rx', 'rr', 'rb', 'px', 'tv', 'tilt', 'sq', 'sqb'];
  const val = (r, f) => (f === 'rb' ? (r.rb ?? r.rr) : r[f] ?? 0);
  const out = [];
  for (let j = 0; j < rings.length; j++) {
    const a = rings[j], b = rings[j + 1]; out.push(a); if (!b) break;
    const wa = a.b2 != null ? a.w2 || 0 : 0, wb = b.b2 != null ? b.w2 || 0 : 0;
    const same = a.b === b.b && (a.b2 === b.b2 || !wa || !wb) && a.row === b.row && (a.px == null) === (b.px == null) && (a.tv == null) === (b.tv == null);
    if (!same) continue;
    const p0 = rings[j - 1] || a, p3 = rings[j + 2] || b;
    for (let i = 1; i <= k; i++) {
      const t = i / (k + 1), t2 = t * t, t3 = t2 * t; const r = Object.assign({}, a);
      for (const f of F) { if (a[f] == null && b[f] == null && f !== 'rb') continue;
        const v0 = val(p0, f), v1 = val(a, f), v2 = val(b, f), v3 = val(p3, f);
        r[f] = 0.5 * (2 * v1 + (v2 - v0) * t + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 + (3 * v1 - v0 - 3 * v2 + v3) * t3); }
      const lo = Math.min(a[A], b[A]), hi = Math.max(a[A], b[A]); r[A] = clampN(r[A], lo, hi);
      for (const f of ['rx', 'rr', 'rb']) r[f] = Math.max(0.002, r[f]);
      r.b2 = wa ? a.b2 : wb ? b.b2 : undefined; r.w2 = wa + (wb - wa) * t; out.push(r);
    }
  }
  return out;
}
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);

const smoothstep = (a, b, x) => { const t = clampN((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/**
 * Hairline height (bind metres, before the head scale) at angle a round the head (0 = front, ±π the back; the loft's
 * u angle): a forehead line with slightly receding corners, temples, sideburns in front of the ears, a line over each
 * ear, then down to the nape. Shared by the hair surface and the painted hairline under it. Pure.
 * @param {number} a @param {string} st @param {number} v style variant 0..2
 */
export function hairEdge(a, st, v = 0) {
  const d = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 180 / Math.PI;
  const back = st === 'long' || st === 'locks' ? 1.585 : st === 'afro' ? 1.61 : 1.6;
  const fr = st === 'buzz' ? 1.768 : st === 'afro' ? 1.758 : 1.762 - (v === 2 ? 0.006 : 0);
  // [degrees, height]: centre, corners (receding a little), temple, sideburn, over the ear, behind the ear, nape
  const K = [[0, fr], [22, fr - 0.002], [38, fr + (st === 'afro' ? -0.004 : 0.004)], [56, 1.728], [70, 1.672], [79, 1.648], [86, 1.7], [97, 1.716], [110, 1.7], [126, 1.652], [148, back + 0.008], [180, back]];
  for (let i = 1; i < K.length; i++) if (d <= K[i][0]) { const t = (d - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); const e = t * t * (3 - 2 * t); return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * e; }
  return back;
}
/** Hair thickness (m) over the scalp: a = angle round the head, s = 0 crown .. 1 hairline. Per style, with clumps. */
function hairThick(st, v, a, s) {
  const f = Math.cos(a), sd = Math.sin(a); const top = 1 - s * s; const ph = v * 2.1; const cr = smoothstep(0.04, 0.3, s);   // cr: no clumps at the crown (they would meet in a star)
  const taper = 1 - smoothstep(st === 'afro' ? 0.8 : 0.62, 1, s) * 0.94;   // thins to the hairline
  let t;
  if (st === 'buzz') t = 0.0032 + 0.0006 * Math.sin(a * 31 + s * 17 + ph) * cr;
  else if (st === 'afro') {
    t = 0.03 + 0.008 * top + 0.004 * Math.max(0, f) * top;
    t += (0.0065 * Math.abs(Math.sin(a * 7 + ph) * Math.sin(s * 9 + 1.3 * ph)) + 0.003 * Math.abs(Math.sin(a * 17 - s * 13 + ph))) * (0.4 + 0.6 * cr);
  } else if (st === 'locks') t = 0.009 + 0.004 * top + 0.0045 * Math.abs(Math.sin(a * 13 + ph)) * cr;
  else if (st === 'bun') t = 0.0045 + 0.0012 * Math.sin(a * 29 + ph) * cr;
  else if (st === 'long') t = 0.008 + 0.006 * top + 0.0018 * Math.sin(a * 15 + s * 3 + ph) * cr;
  else {   // short / side: volume on top and toward the front, faded sides and back, combed clumps running crown → edge
    const fade = smoothstep(0.35, 0.85, s) * (1 - Math.max(0, f) * 0.7);
    t = (0.007 + 0.011 * top + 0.006 * Math.max(0, f) * cr * top * (v === 1 ? 1.5 : 1)) * (1 - 0.6 * fade);
    t += (0.0024 * Math.sin(a * 11 + s * 4 + ph) + 0.0016 * Math.sin(a * 23 - s * 6 + 2 * ph)) * (0.35 + 0.65 * top) * (1 - 0.7 * fade) * cr;
    t += 0.002 * Math.sin(a * 6 + ph) * Math.sin(s * 8 + ph) * cr;
    if (st === 'side') { const ap = v === 1 ? -0.75 : 0.75; const da = Math.atan2(Math.sin(a - ap), Math.cos(a - ap));
      t -= 0.007 * Math.exp(-(da * da) / 0.012) * (1 - smoothstep(0.5, 0.75, s));   // the parting
      t += 0.004 * Math.max(0, -Math.sign(ap) * sd) * top * Math.max(0, f + 0.3); }   // swept over to the other side
  }
  return Math.max(0.0012, t * taper);
}
/**
 * Hair surface from the head profile rings R (ascending y, loft fields rx/rr/rb/cz/sq): rows from the crown down to
 * the hairline (hairEdge), each vertex on the scalp pushed out along its normal by hairThick. u = angle / 2π, v = the
 * hair band (crown → edge), all on the head bone.
 */
function hairShell(out, R, st, v, hi) {
  const SEG = hi ? 40 : 22, ROWS = hi ? 15 : 9; const base = out.p.length / 3;
  const ring = (y) => { let j = 0; while (j < R.length - 2 && R[j + 1].cy < y) j++; const A = R[j], Bq = R[j + 1]; const t = clampN((y - A.cy) / (Bq.cy - A.cy), 0, 1);
    const L = (f) => (A[f] ?? (f === 'rb' ? A.rr : 2)) + ((Bq[f] ?? (f === 'rb' ? Bq.rr : 2)) - (A[f] ?? (f === 'rb' ? A.rr : 2))) * t;
    return { rx: L('rx'), rr: L('rr'), rb: L('rb'), cz: L('cz'), sq: L('sq') }; };
  const S = (a, y) => { const r = ring(y); let s = Math.sin(a), c = Math.cos(a); const d = c < 0 ? r.rb : r.rr;
    if (c >= 0) { const e = 2 / r.sq; s = Math.sign(s) * Math.pow(Math.abs(s), e); c = Math.sign(c) * Math.pow(Math.abs(c), e); }
    return [s * r.rx, y, r.cz + c * d]; };
  const yTop = R[R.length - 1].cy, yT = yTop - 0.004;
  for (let k = 0; k <= ROWS; k++) {
    const s = k / ROWS;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2; const ye = hairEdge(a, st, v);
      let P, N;
      if (k === 0) { const c = R[R.length - 1]; P = [0, yTop, c.cz]; N = [0, 1, 0]; }
      else {
        const y = yT - (yT - ye) * Math.pow(s, 1.7);
        P = S(a, y); const da = 0.01, dy = 0.003; const pa = S(a + da, y), py = S(a, Math.min(yTop, y + dy)), pm = S(a, y - dy);
        const ua = [pa[0] - P[0], pa[1] - P[1], pa[2] - P[2]], uy = [py[0] - pm[0], py[1] - pm[1], py[2] - pm[2]];
        N = [ua[1] * uy[2] - ua[2] * uy[1], ua[2] * uy[0] - ua[0] * uy[2], ua[0] * uy[1] - ua[1] * uy[0]];
        const rad = [P[0], 0, P[2] - R[R.length - 1].cz]; if (N[0] * rad[0] + N[2] * rad[2] + N[1] * 0.02 < 0) N = N.map((x) => -x);
        const l = Math.hypot(N[0], N[1], N[2]) || 1; N = N.map((x) => x / l);
        if (y > yTop - 0.03) { const w = (y - (yTop - 0.03)) / 0.03; N = [N[0] * (1 - w), N[1] * (1 - w) + w, N[2] * (1 - w)]; const l2 = Math.hypot(...N); N = N.map((x) => x / l2); }
      }
      const th = hairThick(st, v, a, s);
      out.p.push(P[0] + N[0] * th, P[1] + N[1] * th, P[2] + N[2] * th); out.n.push(N[0], N[1], N[2]);
      out.uv.push(i / SEG, 1 - (321 + s * 62) / AH); out.si.push(B.head, B.head, 0, 0); out.sw.push(1, 0, 0, 0);
    }
  }
  const n = SEG + 1;   // outward winding: crown row first, angle increasing toward +X (the figure's left)
  for (let k = 0; k < ROWS; k++) for (let i = 0; i < SEG; i++) { const q = base + k * n + i; out.ix.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); }
}

/**
 * Sculpt the face on the head loft's vertices (bind metres, before the head scale): a brow ridge, eye sockets set in
 * under it, cheekbones, a slight hollow below them, a fuller mouth area, the chin forward, temples and the jaw corner,
 * each a soft gaussian push along the vertex's direction from the head axis. Only the front of the head moves. In place.
 */
const FACE = [   // [x, y, σx, σy, push m]
  [0.03, 1.703, 0.024, 0.0075, 0.0045], [-0.03, 1.703, 0.024, 0.0075, 0.0045], [0, 1.7, 0.012, 0.01, 0.002],
  [0.031, 1.684, 0.014, 0.008, -0.0075], [-0.031, 1.684, 0.014, 0.008, -0.0075],
  [0.054, 1.658, 0.02, 0.013, 0.0025], [-0.054, 1.658, 0.02, 0.013, 0.0025],
  [0.05, 1.622, 0.018, 0.014, -0.002], [-0.05, 1.622, 0.018, 0.014, -0.002],
  [0, 1.612, 0.022, 0.014, 0.0035], [0, 1.578, 0.02, 0.011, 0.006],
  [0.072, 1.716, 0.012, 0.014, -0.003], [-0.072, 1.716, 0.012, 0.014, -0.003],
  [0.066, 1.59, 0.016, 0.012, 0.0035], [-0.066, 1.59, 0.016, 0.012, 0.0035],
];
function sculptFace(P, i0, i1) {
  for (let i = i0; i < i1; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2]; if (z < 0.01) continue;
    let d = 0; for (const [fx, fy, sx, sy, k] of FACE) { const u = (x - fx) / sx, w = (y - fy) / sy; d += k * Math.exp(-0.5 * (u * u + w * w)); }
    if (!d) continue; const ox = x, oz = z + 0.01; const l = Math.hypot(ox, oz) || 1; const f = smoothstep(0.01, 0.05, z) * d;
    P[i] += (ox / l) * f; P[i + 2] += (oz / l) * f;
  }
}
/** Build the bind-pose geometry arrays (an athletic build: V-shaped torso, deltoids, quads and calves). @param {{gk?:boolean, style?:string}} o */
function buildArrays(o) {
  const out = { p: [], n: [], uv: [], si: [], sw: [], ix: [] };
  // hi: rounder figures (more segments round each ring, one extra ring between profile keys); lite keeps the old mesh
  const hi = !!o.hi; const SG = (n) => (hi ? Math.round(n * 1.5) : n); const SM = hi ? 1 : 0;
  const LF = (rings, seg, axis, cap) => { const r = smooth(rings, SM, axis); const c = cap && cap.map(([i, f]) => [i === 0 ? 0 : r.length - 1, f]); loft(out, r, SG(seg), axis, c); };
  const ring = (cy, rx, rr, b, extra) => Object.assign({ cx: 0, cy, cz: 0, rx, rr, b }, extra);
  const tvAt = (y) => Math.max(0.02, Math.min(0.5, 0.5 * (1.48 - y) / 0.58));
  // torso: pelvis → waist → ribcage → chest → shoulder line → trapezius → neck (shirt band 0.5 at the hem .. 0 collar)
  const T = [[0.9, 0.163, 0.1, 0.118, B.hips], [0.97, 0.16, 0.096, 0.112, B.hips], [1.04, 0.148, 0.094, 0.098, B.spine, B.hips, 0.4],
    [1.12, 0.152, 0.104, 0.096, B.spine], [1.2, 0.166, 0.118, 0.1, B.chest, B.spine, 0.4], [1.28, 0.18, 0.128, 0.106, B.chest],
    [1.35, 0.192, 0.124, 0.108, B.chest], [1.41, 0.198, 0.104, 0.104, B.chest], [1.455, 0.172, 0.078, 0.088, B.chest], [1.49, 0.1, 0.058, 0.066, B.chest]];
  LF(T.map(([y, rx, rf, rb, b, b2, w2]) => ring(y, rx, rf, b, { rb, b2, w2, cz: -0.012, tv: tvAt(y), sq: y < 1.44 ? 2.35 : 2, sqb: y < 1.44 ? 2.25 : 2 })), 16, 'y', null);
  LF([ring(1.485, 0.075, 0.06, B.neck, { b2: B.chest, w2: 0.5, row: ROW.collar, cz: -0.015 }), ring(1.53, 0.06, 0.058, B.neck, { b2: B.chest, w2: 0.2, row: ROW.collar, cz: -0.01 })], 12, 'y', null);
  // shorts: pelvis block with the glutes, closing the crotch between the legs
  LF([ring(0.94, 0.16, 0.1, B.hips, { rb: 0.12, row: ROW.shorts, cz: -0.012 }), ring(0.87, 0.165, 0.102, B.hips, { rb: 0.132, row: ROW.shorts, cz: -0.014 }), ring(0.825, 0.11, 0.075, B.hips, { rb: 0.09, row: ROW.shorts, cz: -0.012 })], 16, 'y', [[2, true]]);
  // neck + head: skin, with a jaw, cheekbones and the back of the skull; the head band carries the face
  const hd = [[1.5, 0.058, 0.054, 0.058, 0, B.neck], [1.548, 0.06, 0.06, 0.06, 0.004, B.head, B.neck, 0.3], [1.572, 0.068, 0.08, 0.064, 0.008, B.head], [1.6, 0.077, 0.09, 0.076, 0.007, B.head],
    [1.63, 0.082, 0.096, 0.09, 0.005, B.head], [1.66, 0.085, 0.098, 0.1, 0.003, B.head], [1.69, 0.087, 0.097, 0.104, 0.001, B.head], [1.72, 0.087, 0.093, 0.104, 0, B.head], [1.75, 0.082, 0.083, 0.098, -0.004, B.head],
    [1.78, 0.069, 0.066, 0.082, -0.008, B.head], [1.803, 0.046, 0.042, 0.056, -0.01, B.head], [1.818, 0.014, 0.012, 0.016, -0.01, B.head]];
  // (hi: a finer head, so the sculpted face below has the vertices to show its brow, sockets and cheekbones)
  const h0 = out.p.length;
  { const r = smooth(hd.map(([y, rx, rf, rb, cz, b, b2, w2]) => ring(y, rx, rf, b, { rb, cz, b2, w2, px: headPx(y), sq: y > 1.56 && y < 1.77 ? 2.22 : 2 })), hi ? 2 : 0); loft(out, r, hi ? 34 : 16, 'y', [[r.length - 1, false]]); }
  sculptFace(out.p, h0, out.p.length);
  // ears
  // ears: thin, rounded, set a little back and flared at the top (the rim catches the light)
  for (const s of [1, -1]) LF([ring(1.632, 0.004, 0.008, B.head, { cx: s * 0.082, cz: -0.01, row: ROW.skin }), ring(1.645, 0.008, 0.015, B.head, { cx: s * 0.085, cz: -0.012, row: ROW.skin }),
    ring(1.67, 0.009, 0.019, B.head, { cx: s * 0.088, cz: -0.015, row: ROW.skin }), ring(1.695, 0.009, 0.018, B.head, { cx: s * 0.09, cz: -0.018, row: ROW.skin }), ring(1.712, 0.004, 0.01, B.head, { cx: s * 0.088, cz: -0.019, row: ROW.skin })], 8, 'y', [[0, true], [4, false]]);
  const st = o.style || 'short';
  if (st !== 'bald') {
    const flow = st === 'long' || st === 'locks';
    // hair: a surface grown from the scalp (the head's own rings, offset along their normal by a per-style thickness
    // with clumps), ending on a shaped hairline (forehead, temples, sideburns, round the ears, the nape) where it
    // thins to nothing, so it reads as hair on a head and not a helmet
    hairShell(out, smooth(hd.map(([y, rx, rf, rb, cz]) => ({ cy: y, rx, rr: rf, rb, cz, sq: y > 1.56 && y < 1.77 ? 2.22 : 2, b: B.head, px: 0 })), 3), st, o.hv || 0, hi);
    // long hair and locks: a fall behind the head, from the crown down past the nape to the shoulders, framing the face
    // from behind (the shell alone reads as a bowl cut); strands of the hair band run down it
    if (flow) {
      const lk = st === 'locks' ? 1.08 : 1; const fl = [[1.775, 0.07, 0.03, 0.07, -0.03], [1.72, 0.1, 0.045, 0.1, -0.035], [1.66, 0.104, 0.045, 0.1, -0.045], [1.6, 0.1, 0.035, 0.09, -0.055], [1.535, 0.092, 0.028, 0.072, -0.066], [1.49, 0.084, 0.022, 0.056, -0.072]];
      LF(fl.map(([y, rx, rf, rb, cz], i) => ring(y, rx * lk, rf, B.head, { rb: rb * lk, cz, px: 336 + i * 9, sq: 2.2 })), 14, 'y', [[fl.length - 1, false]]);
    }
    if (st === 'bun') LF([ring(1.735, 0.012, 0.012, B.head, { cz: -0.1, row: ROW.hair }), ring(1.76, 0.034, 0.034, B.head, { cz: -0.108, row: ROW.hair }), ring(1.79, 0.03, 0.03, B.head, { cz: -0.1, row: ROW.hair }), ring(1.8, 0.008, 0.008, B.head, { cz: -0.096, row: ROW.hair })], 8, 'y', [[0, true], [3, false]]);
  }
  // nose (a small wedge), so the head reads which way it faces
  // (rounded: nostril wings, a soft tip, the bridge running up between the eyes)
  // (no contour on the nose: the outline hull would draw a dark line down its side; see aOL)
  const n0 = out.p.length / 3;
  LF([ring(1.631, 0.014, 0.005, B.head, { row: ROW.skin, cz: 0.095 }), ring(1.64, 0.016, 0.011, B.head, { row: ROW.skin, cz: 0.096 }), ring(1.652, 0.012, 0.012, B.head, { row: ROW.skin, cz: 0.098 }),
    ring(1.668, 0.008, 0.006, B.head, { row: ROW.skin, cz: 0.097 }), ring(1.688, 0.006, 0.003, B.head, { row: ROW.skin, cz: 0.094 })], 8, 'y', [[0, true], [4, false]]);
  out.noOL = [n0, out.p.length / 3];
  // arms: deltoid cap, sleeve, biceps, elbow, forearm taper; hands flattened like a relaxed palm (gloves for keepers)
  for (const s of [1, -1]) {
    const A = s > 0 ? [B.armL, B.foreL, B.handL] : [B.armR, B.foreR, B.handR]; const x0 = s * SH;
    const sk = o.gk ? ROW.sleeve : ROW.skin;   // keepers wear long sleeves
    const arm = [[1.475, 0.042, A[0], B.chest, 0.45, ROW.sleeve], [1.445, 0.058, A[0], B.chest, 0.2, ROW.sleeve], [1.4, 0.061, A[0], null, 0, ROW.sleeve], [1.34, 0.055, A[0], null, 0, ROW.sleeve],
      [1.27, 0.052, A[0], null, 0, ROW.sleeve], [1.262, o.gk ? 0.05 : 0.045, A[0], null, 0, sk], [1.22, o.gk ? 0.049 : 0.044, A[0], null, 0, sk], [1.175, 0.04, A[0], A[1], 0.25, sk],
      [1.15, 0.038, A[1], A[0], 0.5, sk], [1.12, 0.041, A[1], A[0], 0.15, sk], [1.06, 0.04, A[1], null, 0, sk], [1.0, 0.034, A[1], null, 0, sk], [0.935, 0.027, A[1], null, 0, sk], [0.905, 0.025, A[1], A[2], 0.3, sk]];
    const ar = arm.map(([y, r, b, b2, w2, row]) => ring(y, r, r * (y > 1.3 ? 1.02 : 0.96), b, { cx: x0 + s * (1.47 - y) * 0.06, cz: -0.02, b2: b2 ?? undefined, w2, row }));
    LF(ar, 10, 'y', [[0, true]]);   // capped at the shoulder (no hole into the sleeve)
    // hand: palm (thick at the heel, flat across the knuckles), fingers that curl in toward the thigh, a thumb in front;
    // keepers' gloves bigger, fingers straighter, with a cuff. ~90 triangles a hand.
    const hr = o.gk ? ROW.glove : ROW.skin; const hx = x0 + s * 0.035; const g = o.gk ? 1.32 : 1; const cu = o.gk ? 0.4 : 1;   // curl
    const H = (y, rx, rr, dx, cz) => ring(0.905 - (0.905 - y) * g, rx * g, rr * g, A[2], { cx: hx - s * dx * cu, row: hr, cz: cz * g, px: o.gk ? GLOVE_PX + (0.905 - y) / 0.123 * 12 : undefined });
    LF([H(0.905, o.gk ? 0.028 : 0.021, o.gk ? 0.036 : 0.03, 0, -0.012), H(0.885, 0.022, 0.04, 0, -0.008), H(0.85, 0.018, 0.045, -0.002, -0.002),
      H(0.828, 0.017, 0.043, 0.002, 0.002), H(0.8, 0.014, 0.037, 0.012, 0.0), H(0.782, 0.01, 0.028, 0.022, -0.006)], 6, 'y', [[5, false]]);
    LF([H(0.892, 0.013, 0.016, -0.006, 0.022), H(0.865, 0.011, 0.012, 0.0, 0.036), H(0.845, 0.008, 0.008, 0.008, 0.04)], 5, 'y', [[2, false]]);
  }
  // legs: shorts over the thigh (a hem step), quads, kneecap, calves in the socks, ankles; boots
  const KN = STAND_Y - LEG.HJ - LEG.LT;   // knee joint height (0.51)
  for (const s of [1, -1]) {
    const L = s > 0 ? [B.thighL, B.shinL, B.footL] : [B.thighR, B.shinR, B.footR]; const x0 = s * HIPX;
    const leg = [[0.9, 0.094, 0.098, 0.104, L[0], B.hips, 0.5, ROW.shorts], [0.84, 0.096, 0.1, 0.104, L[0], B.hips, 0.15, ROW.shorts], [0.76, 0.092, 0.095, 0.096, L[0], null, 0, ROW.shorts],
      [0.712, 0.09, 0.093, 0.092, L[0], null, 0, ROW.shorts], [0.705, 0.079, 0.084, 0.076, L[0], null, 0, ROW.skin], [0.64, 0.072, 0.08, 0.066, L[0], null, 0, ROW.skin],
      [KN + 0.06, 0.058, 0.064, 0.056, L[0], L[1], 0.2, ROW.skin], [KN + 0.02, 0.054, 0.062, 0.054, L[1], L[0], 0.5, ROW.skin], [KN - 0.035, 0.05, 0.052, 0.058, L[1], L[0], 0.12, ROW.skin],
      [KN - 0.06, 0.053, 0.053, 0.064, L[1], null, 0, ROW.sockTop], [KN - 0.1, 0.057, 0.054, 0.074, L[1], null, 0, ROW.socks], [0.33, 0.05, 0.048, 0.06, L[1], null, 0, ROW.socks],
      [0.22, 0.039, 0.04, 0.042, L[1], null, 0, ROW.socks], [0.14, 0.034, 0.036, 0.036, L[1], null, 0, ROW.socks], [0.1, 0.036, 0.04, 0.04, L[2], L[1], 0.4, ROW.socks]];
    LF(leg.map(([y, rx, rf, rb, b, b2, w2, row]) => ring(y, rx, rf, b, { rb, cx: x0 + (y > 0.8 ? s * 0.01 : y > 0.6 ? s * 0.004 : 0), cz: y > 0.25 && y < 0.45 ? -0.004 : 0, b2: b2 ?? undefined, w2, row, px: row === ROW.shorts ? SHORTS_PX + (0.9 - y) / 0.188 * 13 : undefined })), 12, 'y', null);
    // boot: lofted along +Z from heel to toe (a slim modern boot with a raised heel counter)
    const bt = [[-0.08, 0.034, 0.04, 0.066], [-0.06, 0.045, 0.056, 0.06], [-0.01, 0.047, 0.052, 0.05], [0.05, 0.048, 0.04, 0.038], [0.11, 0.044, 0.03, 0.03], [0.15, 0.035, 0.022, 0.026], [0.175, 0.02, 0.014, 0.024], [0.188, 0.006, 0.005, 0.024]];
    LF(bt.map(([z, rx, rr, cy]) => ({ cx: x0, cy, cz: z, rx, rr, b: L[2], row: ROW.boot, px: BOOT_PX + (z + 0.08) / 0.268 * 12 })), 10, 'z', [[0, true], [bt.length - 1, false]]);   // v heel -> toe; u = 0 on top, 0.5 the sole
  }
  // stylised proportions (readable from the tactical camera): a slightly larger head and fuller limbs. The head grows
  // about the top of the neck; limbs and torso thicken about their bone axis (bind pose, so the joints stay put)
  // (an athletic, slightly heroic build: big head, broad chest and shoulders, solid thighs and calves, so a player
  // reads as a body and not a stick figure at the tactical camera's ~40 px)
  const P = out.p; const HK = 1.2, AK = 1.22, LK = 1.28, TK = 1.12;
  for (let i = 0, v = 0; i < P.length; i += 3, v += 4) {
    const b = out.si[v], w = out.sw[v];
    if (b === B.head) { const k = 1 + (HK - 1) * w; P[i] *= k; P[i + 1] = 1.56 + (P[i + 1] - 1.56) * k; P[i + 2] = -0.01 + (P[i + 2] + 0.01) * k; }
    else if (b === B.chest || b === B.spine || (b === B.hips && P[i + 1] > 0.86 && P[i + 1] < 1.05)) {   // torso: wider and a little deeper toward the chest
      const y = P[i + 1]; const t = clampN((y - 0.9) / 0.45, 0, 1); const kx = 1 + (TK - 1) * (0.55 + 0.45 * t); P[i] *= kx; P[i + 2] = -0.012 + (P[i + 2] + 0.012) * (1 + (kx - 1) * 0.6);
    }
    else if (b >= B.armL && b <= B.footR && b !== B.footL && b !== B.footR && !(b === B.handL || b === B.handR)) {
      const K = b <= B.handR ? AK : LK; const j = POS[b]; const ax = j[0], az = j[2]; P[i] = ax + (P[i] - ax) * K; P[i + 2] = az + (P[i + 2] - az) * K;
    }
  }
  return out;
}
const CACHE = new Map();
/** Hair variant 0..2 of a look (fringe volume, parting side, hairline): from its colours, stable per player. */
function hairVariant(look) { let h = 5; for (const ch of `${look.hair || ''}${look.style || ''}${look.tall || ''}`) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return h % 3; }

/** Shade a hex colour by k (−1 darker .. 1 lighter). */
function shade(hex, k) {
  const n = parseInt(String(hex).slice(1, 7), 16); let R = n >> 16, G = (n >> 8) & 255, Bc = n & 255;
  const f = (v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); R = f(R); G = f(G); Bc = f(Bc);
  return '#' + ((1 << 24) | (R << 16) | (G << 8) | Bc).toString(16).slice(1);
}
/**
 * Head band (rows 256..320): skin with soft modelling (eye sockets, cheeks, under the nose and jaw), eyes with sclera,
 * iris, upper lid and a catch-light, shaped brows, nostrils, two-tone lips, ears' shading, a hairline and (for some
 * players) a stubble or a full beard. The face is centred on the wrap's seam (u = 0 / 1 → x = 0 and 256), drawn on both
 * edges. Then the hair band (rows 320..384): strands from the crown to the edge with a sheen, wrapped round the shell.
 */
function faceBand(g, o, r) {
  const skin = o.look.skin || '#C68E66', hair = o.look.hair || '#2E1E14', st = o.look.style || 'short';
  g.fillStyle = skin; g.fillRect(0, 256, 256, 64);
  // broad modelling round the head: the face lit, the sides a touch darker (the geometry does the rest)
  const sh = g.createLinearGradient(0, 0, 256, 0); sh.addColorStop(0, 'rgba(255,240,225,.05)'); sh.addColorStop(0.2, 'rgba(0,0,0,.05)'); sh.addColorStop(0.5, 'rgba(0,0,0,.08)'); sh.addColorStop(0.8, 'rgba(0,0,0,.05)'); sh.addColorStop(1, 'rgba(255,240,225,.05)');
  g.fillStyle = sh; g.fillRect(0, 256, 256, 64);
  const both = (fn) => { fn(0); fn(256); };
  const ell = (x, y, rx, ry, col, rot = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); };
  let hsh = 7; for (const ch of `${skin}${hair}${st}${o.num ?? ''}${o.name || ''}`) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  const beard = hsh % 5 === 0 ? 2 : hsh % 5 === 1 ? 1 : 0;   // 2 full beard, 1 stubble
  const Y = headPx; const L = lum(skin); const deep = L < 0.4;
  // soft tonal modelling (blurred, low alpha, so nothing reads as a painted disc): warmth across the cheeks and nose,
  // shadow in the eye sockets and under the brow, under the nose, below the lower lip and under the jaw; the forehead
  // and the cheekbone tops catch the light
  g.filter = 'blur(2.2px)';
  both((x) => {
    ell(x, Y(1.645), 30, 8, deep ? 'rgba(120,30,20,.08)' : 'rgba(200,70,55,.09)');
    for (const d of [-16, 16]) ell(x + d, Y(1.688), 9, 4.2, `rgba(40,18,10,${deep ? 0.2 : 0.16})`);
    ell(x, Y(1.732), 24, 6, 'rgba(255,245,230,.06)'); for (const d of [-20, 20]) ell(x + d, Y(1.662), 7, 3, 'rgba(255,245,230,.07)');
    ell(x, Y(1.636), 7, 2, 'rgba(30,12,6,.16)'); ell(x, Y(1.594), 6, 2, 'rgba(30,12,6,.12)'); ell(x, Y(1.568), 34, 4, 'rgba(0,0,0,.05)');
  });
  g.filter = 'none';
  // beard: a full beard follows the jaw up to the sideburns; stubble is a speckle of the hair colour
  if (beard) {
    const by = (y) => Y(y); const path = (x) => { g.beginPath(); g.moveTo(x - 42, by(1.655)); g.quadraticCurveTo(x - 40, by(1.6), x - 22, by(1.565)); g.quadraticCurveTo(x, by(1.545), x + 22, by(1.565)); g.quadraticCurveTo(x + 40, by(1.6), x + 42, by(1.655)); g.lineTo(x + 37, by(1.652)); g.quadraticCurveTo(x + 28, by(1.63), x + 14, by(1.64)); g.quadraticCurveTo(x, by(1.648), x - 14, by(1.64)); g.quadraticCurveTo(x - 28, by(1.63), x - 37, by(1.652)); g.closePath(); };
    const bc = lum(hair) > 0.3 ? shade(hair, -0.35) : hair;
    if (beard === 2) { g.fillStyle = bc; g.globalAlpha = 0.5; g.filter = 'blur(1.4px)'; both((x) => { path(x); g.fill(); }); g.filter = 'none'; g.globalAlpha = 1; }
    g.fillStyle = beard === 2 ? shade(bc, 0.15) : bc; const rr = ((n) => () => { n = (n * 48271) % 2147483647; return n / 2147483647; })(hsh % 9973 + 3);
    for (let i = 0; i < (beard === 2 ? 140 : 260); i++) { const dx = (rr() - 0.5) * 84, y = 1.55 + rr() * 0.11; const lim = 1.6 + 0.07 * Math.abs(dx) / 42; if (y > lim) continue;
      g.globalAlpha = beard === 2 ? 0.35 : 0.22; both((x) => g.fillRect(x + dx, Y(y), 1, 1.4)); }
    g.globalAlpha = 1;
  }
  // features, drawn small and soft so they sit in the face: lips with no outline (upper in shade, lower lit), the mouth
  // line, nostrils; eyes a slit of sclera under a lid shadow with a dark iris, no lash; brows short soft strokes
  const lip = shade(skin, deep ? -0.22 : -0.2), lipLo = shade(skin, deep ? -0.08 : -0.06);
  const browC = shade(hair, -0.2); const eyeW = deep ? '#D9CFC4' : '#E4DCD3';
  both((x) => {
    const my = Y(1.607);
    g.filter = 'blur(0.5px)';
    g.fillStyle = lip; g.beginPath(); g.moveTo(x - 8, my); g.quadraticCurveTo(x - 3.5, my - 2.4, x, my - 1.3); g.quadraticCurveTo(x + 3.5, my - 2.4, x + 8, my); g.closePath(); g.fill();
    g.fillStyle = lipLo; g.beginPath(); g.moveTo(x - 6.5, my + 0.3); g.quadraticCurveTo(x, my + 3.6, x + 6.5, my + 0.3); g.closePath(); g.fill();
    g.fillStyle = 'rgba(30,10,6,.38)'; g.fillRect(x - 7.5, my - 0.25, 15, 0.8);
    for (const d of [-3.2, 3.2]) ell(x + d, Y(1.645), 1.5, 0.9, 'rgba(25,10,6,.5)');
    for (const d of [-16.5, 16.5]) {
      const ex = x + d, ey = Y(1.685); const sg = Math.sign(d);
      g.save(); g.beginPath(); g.ellipse(ex, ey + 0.3, 4.6, 1.75, 0, 0, Math.PI * 2); g.clip();
      g.fillStyle = eyeW; g.fillRect(ex - 6, ey - 3, 12, 6);
      ell(ex - sg * 0.5, ey + 0.4, 1.9, 1.9, '#2A1D14'); ell(ex - sg * 0.5, ey + 0.4, 0.9, 0.9, '#090605');
      g.fillStyle = 'rgba(30,14,8,.45)'; g.fillRect(ex - 6, ey - 2.2, 12, 1.4);   // lid shadow on the eyeball
      g.restore();
      ell(ex - sg * 0.5 + 0.7, ey - 0.2, 0.45, 0.45, 'rgba(255,255,255,.75)');
      g.strokeStyle = 'rgba(22,12,8,.85)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(ex - 4.8, ey + 0.5); g.quadraticCurveTo(ex, ey - 2.2, ex + 4.8, ey + 0.4); g.stroke();   // upper lid line
      g.strokeStyle = 'rgba(40,18,10,.22)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(ex - 4.4, ey - 2.4); g.quadraticCurveTo(ex, ey - 4.4, ex + 4.4, ey - 2.4); g.stroke();   // lid crease
      g.fillStyle = browC; g.globalAlpha = 0.9; g.beginPath(); const bi = ex - sg * 6, bo = ex + sg * 7, by = Y(1.702);
      g.moveTo(bi, by + 0.6); g.quadraticCurveTo(ex - sg * 0.5, by - 2.2, bo, by + 1.0); g.quadraticCurveTo(ex, by - 0.4, bi, by + 2.3); g.closePath(); g.fill(); g.globalAlpha = 1;
    }
    g.filter = 'none';
  });
  // hairline under the hair surface's thin edge (same line, hairEdge): hair colour above it, a soft fringe of fine
  // hair just below, and clipper stipple on the sides and back
  if (st !== 'bald') {
    const hv = hairVariant(o.look); const ex = (x) => headPx(hairEdge(x / 256 * Math.PI * 2, st, hv));
    const line = (dy) => { g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 256; x += 2) g.lineTo(x, ex(x) + dy); g.lineTo(256, 256); g.closePath(); };
    g.fillStyle = shade(hair, -0.05); g.globalAlpha = 0.35; g.filter = 'blur(1.2px)'; line(1.6); g.fill();
    g.globalAlpha = st === 'buzz' ? 0.85 : 1; g.filter = 'blur(0.5px)'; line(0.2); g.fill(); g.globalAlpha = 1; g.filter = 'none';
    const rr = ((n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; })(hsh % 4999 + 5);
    for (let i = 0; i < 700; i++) { const x = rr() * 256, e = ex(x); const y = 256 + rr() * (e + 1.5 - 256);
      g.fillStyle = rr() < 0.5 ? shade(hair, 0.22) : shade(hair, -0.3); g.globalAlpha = y > e - 1 ? 0.3 : 0.2; g.fillRect(x, y, 0.8, 1.5); }
    g.globalAlpha = 1;
  }
  hairBand(g, hair, st, hsh);
}
/** Hair band (rows 320..384, crown at the top, the shell's edge at the bottom): strands, clumps and a sheen. */
function hairBand(g, hair, st, seed) {
  g.fillStyle = hair; g.fillRect(0, 320, 256, 64);
  const rr = ((n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; })(seed % 7919 + 11);
  const lite = shade(hair, 0.28), deep = shade(hair, -0.4);
  if (st === 'afro' || st === 'buzz') {   // tight curls / clipper: a fine stipple
    const mid = shade(hair, 0.12); g.lineWidth = 0.9;
    for (let i = 0; i < (st === 'afro' ? 900 : 1400); i++) { const x = rr() * 256, y = 320 + rr() * 64;
      if (st === 'afro') { g.strokeStyle = rr() < 0.6 ? deep : mid; g.globalAlpha = 0.22 + rr() * 0.2; g.beginPath(); g.arc(x, y, 0.6 + rr() * 0.8, rr() * 6, rr() * 6 + 3.5); g.stroke(); }
      else { g.fillStyle = rr() < 0.6 ? deep : mid; g.globalAlpha = 0.3 + rr() * 0.2; g.fillRect(x, y, 1, 1.6); } }
  } else {
    g.lineCap = 'round';
    for (let i = 0; i < 220; i++) { const x = rr() * 256, y0 = 320 + rr() * 10, l = 30 + rr() * 34, sw = (rr() - 0.5) * (st === 'side' ? 22 : 10);
      g.strokeStyle = rr() < 0.55 ? deep : lite; g.globalAlpha = 0.18 + rr() * 0.22; g.lineWidth = st === 'locks' ? 3 + rr() * 2 : 0.8 + rr() * 1.4;
      g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + sw * 0.5, y0 + l * 0.5, x + sw, Math.min(384, y0 + l)); g.stroke(); }
  }
  g.globalAlpha = 1;
  // sheen across the upper crown (floodlights from above), darker toward the edge
  const sg = g.createLinearGradient(0, 320, 0, 384); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.35, 'rgba(255,255,255,.13)'); sg.addColorStop(0.55, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(0,0,0,.22)');
  g.fillStyle = sg; g.fillRect(0, 320, 256, 64);
}

/** Per-player atlas: shirt wrap with stripes, collar and the number on the back; flat colour rows below. */
const lum = (h) => { const n = parseInt(String(h).slice(1, 7), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
/** A player's own skin: the look's tone with a slight shift in warmth (redder / more olive) and lightness. Pure. */
function skinTint(hex, seed) {
  const n = parseInt(String(hex).slice(1, 7), 16); const w = ((seed % 1000) / 1000) * 2 - 1, l = (((seed >>> 10) % 1000) / 1000) * 2 - 1;
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))); const k = 1 + l * 0.035;
  const R = c(((n >> 16) + w * 7) * k), G = c((((n >> 8) & 255) + w * 1.5) * k), Bc = c(((n & 255) - w * 6) * k);
  return '#' + ((1 << 24) | (R << 16) | (G << 8) | Bc).toString(16).slice(1);
}
function atlas(o) {
  { let h = 11; for (const ch of `${o.name || ''}${o.num ?? ''}${o.look.hair || ''}`) h = (h * 131 + ch.charCodeAt(0)) >>> 0;
    o = Object.assign({}, o, { look: Object.assign({}, o.look, { skin: skinTint(o.look.skin || '#C68E66', h) }) }); }
  const S = o.hi ? 512 : 256; const c = document.createElement('canvas'); c.width = S; c.height = S * AH / 256; const g = c.getContext('2d'); g.scale(S / 256, S / 256);
  const k = o.kit; const shirt = o.gk ? k.gk : k.main; const sec = o.gk ? (k.gkSec || '#14181F') : (k.sec || '#FFFFFF');
  g.fillStyle = shirt; g.fillRect(0, 0, 256, 128);
  const pat = o.gk ? 'plain' : (k.pattern || (k.stripes ? 'stripes' : 'plain'));
  if (pat === 'stripes') { g.fillStyle = sec; for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 4, 0, 12, 128); }
  else if (pat === 'gradient') { const gg = g.createLinearGradient(0, 30, 0, 128); gg.addColorStop(0, shirt); gg.addColorStop(1, sec); g.fillStyle = gg; g.fillRect(0, 0, 256, 128); }
  else if (pat !== 'plain' && pat !== 'sleeves') {
    // hoops / halves / sash / pinstripes from render/kits.js, wrapped round the torso (u = 0 front, 0.5 back; the
    // figure's left is +X, so the viewer's left-to-right across the chest is 0.5 − sin(angle) / 2)
    const pc = document.createElement('canvas'); pc.width = 256; pc.height = 64; const pg = pc.getContext('2d'); const im = pg.createImageData(256, 64);
    const sc2 = parseInt(String(sec).slice(1, 7), 16); const R = sc2 >> 16, G = (sc2 >> 8) & 255, Bc = sc2 & 255;
    for (let x = 0; x < 256; x++) { const u = 0.5 - Math.sin(x / 256 * Math.PI * 2) / 2; const front = Math.cos(x / 256 * Math.PI * 2) > 0;
      for (let y = 0; y < 64; y++) { const v = y / 64; const on = pat === 'pinstripes' ? (x % 14) < 2 : patternSlot2(pat, front ? u : 1 - u, v);
        if (on) { const i = (y * 256 + x) * 4; im.data[i] = R; im.data[i + 1] = G; im.data[i + 2] = Bc; im.data[i + 3] = 255; } } }
    pg.putImageData(im, 0, 0); g.drawImage(pc, 0, 0, 256, 128);
  }
  // subtle fabric shading: side seams darker, chest lighter
  const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(255,255,255,.07)'); gr.addColorStop(0.25, 'rgba(0,0,0,.12)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(0.75, 'rgba(0,0,0,.12)'); gr.addColorStop(1, 'rgba(255,255,255,.07)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  // fabric folds: soft creases at the waist, under the arms and across the back
  const r = ((n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; })(17 + (o.num || 0) * 31);
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const x = r() * 256, y = 70 + r() * 52, l = 8 + r() * 22, a = -0.5 + r() * 1.0; g.strokeStyle = r() < 0.5 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.06)'; g.lineWidth = 1.5 + r() * 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.4); g.stroke(); }
  for (const x0 of [58, 186]) for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(0,0,0,.09)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 - 10 + i * 5, 8); g.quadraticCurveTo(x0 + (i - 2) * 6, 30, x0 - 6 + i * 4, 52); g.stroke(); }
  // hi: a fine knit (performance mesh) over the shirt and sleeves, only seen close up; at a distance it averages out
  const knit = () => { if (!o.hi) return null; const pc = document.createElement('canvas'); pc.width = pc.height = 4; const pg = pc.getContext('2d');
    pg.fillStyle = 'rgba(0,0,0,.09)'; pg.fillRect(0, 0, 2, 2); pg.fillRect(2, 2, 2, 2); pg.fillStyle = 'rgba(255,255,255,.06)'; pg.fillRect(2, 0, 1, 1); pg.fillRect(0, 2, 1, 1);
    const pt = g.createPattern(pc, 'repeat'); pt.setTransform && pt.setTransform(new DOMMatrix().scale(0.5)); return pt; };
  const KN = knit(); if (KN) { g.fillStyle = KN; g.fillRect(0, 0, 256, 124); }
  const trim = o.gk ? (k.gkTrim || sec) : (k.trim || sec);
  g.fillStyle = trim; g.fillRect(0, 0, 256, k.collar === 'mandarin' && !o.gk ? 10 : 7); g.fillRect(0, 124, 256, 4);   // collar and hem trim
  // the front of the wrap is at x = 0 / 256 (u = 0.5 − sin / 2): collars are drawn on both edges
  const col = o.gk ? 'round' : k.collar;
  if (col === 'v') { g.beginPath(); for (const cx of [0, 256]) { g.moveTo(cx - 22, 0); g.lineTo(cx, 22); g.lineTo(cx + 22, 0); } g.lineWidth = 5; g.strokeStyle = trim; g.stroke(); }
  else if (col === 'wrap') { g.beginPath(); for (const cx of [0, 256]) { g.moveTo(cx - 20, 0); g.lineTo(cx + 6, 24); g.moveTo(cx + 20, 0); g.lineTo(cx - 6, 24); } g.lineWidth = 5; g.strokeStyle = trim; g.stroke(); }
  else if (col === 'polo') { g.fillStyle = trim; for (const cx of [0, 256]) { g.beginPath(); g.moveTo(cx - 24, 0); g.lineTo(cx - 4, 16); g.lineTo(cx - 14, 20); g.closePath(); g.moveTo(cx + 24, 0); g.lineTo(cx + 4, 16); g.lineTo(cx + 14, 20); g.closePath(); g.fill(); g.fillRect(cx - 3, 8, 6, 22); } }
  // club crest on the left chest (u ≈ 0.9, x ≈ 230), drawn from the crest's own paths (ui/ds/crest.js crestBadge)
  if (!o.gk && k.badge && typeof Path2D !== 'undefined') {
    try {
      const b = k.badge; g.save(); g.translate(218, 22); g.scale(0.24, 0.24);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fill(new Path2D(b.shape)); g.translate(0, -2);
      g.fillStyle = b.rim; g.fill(new Path2D(b.shape));
      g.save(); g.translate(50, 50); g.scale(0.82, 0.82); g.translate(-50, -50); g.fillStyle = b.field; g.fill(new Path2D(b.shape));
      if (b.division === 'pale' || b.division === 'perbend') { g.clip(new Path2D(b.shape)); g.fillStyle = b.field2; if (b.division === 'pale') g.fillRect(50, 0, 50, 100); else g.fill(new Path2D('M100 0V100H0Z')); }
      g.restore();
      if (b.sym) { g.save(); g.translate(50, 50); g.scale(0.6, 0.6); g.translate(-50, -50); g.fillStyle = b.ink; g.fill(new Path2D(b.sym)); if (b.symStrokes) { g.strokeStyle = b.ink; g.lineWidth = b.symStrokes.w; g.stroke(new Path2D(b.symStrokes.d)); } g.restore(); }
      g.restore();
    } catch (e) { /* no badge */ }
  }
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 7, 256, 2);
  const panel = !o.gk && (pat === 'stripes' || pat === 'hoops' || pat === 'halves' || pat === 'sash');
  const ink = o.gk ? (lum(shirt) > 0.55 ? '#15181C' : '#F4F6F5') : panel ? (lum(shirt) > 0.55 ? '#15181C' : '#F4F6F5') : numberInk(k);
  if (o.num != null) {
    const t = String(o.num); g.font = `800 64px "Sofia Sans Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (panel) { g.fillStyle = shirt; g.fillRect(92, 18, 72, 74); }   // a plain number panel on patterned shirts
    g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = lum(ink) > 0.5 ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.25)'; g.strokeText(t, 128, 56, 84); g.fillStyle = ink; g.fillText(t, 128, 56, 84);
    g.font = '800 18px "Sofia Sans Condensed", "Arial Narrow", sans-serif'; g.fillText(t, 26, 40);   // small front number (u≈0.1: right chest)
    if (o.name && !o.gk) { g.font = '800 13px "Sofia Sans Condensed", "Arial Narrow", sans-serif'; g.lineWidth = 3; const nm = String(o.name).toLocaleUpperCase('tr'); g.strokeText(nm, 128, 18, 92); g.fillStyle = ink; g.fillText(nm, 128, 18, 92); }   // name across the shoulders
  }
  const row = (v, col, h = 14) => { g.fillStyle = col; g.fillRect(0, v * 256 - h / 2, 256, h); };
  row(ROW.sleeve, o.gk ? shirt : (k.sleeve || shirt)); g.fillStyle = trim; g.fillRect(0, ROW.sleeve * 256 + 4, 256, k.cuff === 'band' && !o.gk ? 4 : 3);
  if (k.cuff === 'double' && !o.gk) g.fillRect(0, ROW.sleeve * 256 + 0.5, 256, 2);
  const shorts = o.gk ? (k.gkShorts || '#1B1F25') : (k.shorts || '#FFFFFF'); row(ROW.shorts, shorts, 16);
  const sAcc = o.gk ? sec : (k.sec !== k.shorts ? k.sec : k.main);
  g.fillStyle = sAcc; g.fillRect(60, ROW.shorts * 256 - 8, 6, 16); g.fillRect(190, ROW.shorts * 256 - 8, 6, 16);   // side stripes
  g.fillRect(0, SHORTS_PX + 11.5, 256, 1.5);   // hem piping
  if (KN) { g.fillStyle = KN; g.globalAlpha = 0.6; g.fillRect(0, SHORTS_PX - 1, 256, 14); g.globalAlpha = 1; }
  if (o.num != null) {   // number on the front of the left leg (u ≈ 0.11, low on the leg)
    g.save(); g.font = '800 9px "Sofia Sans Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = lum(shorts) > 0.55 ? (lum(sAcc) < 0.55 ? sAcc : '#15181C') : (lum(sAcc) > 0.55 ? sAcc : '#F4F6F5'); g.fillText(String(o.num), 28, SHORTS_PX + 7.5, 16); g.restore();
  }
  const socks = o.gk ? shirt : (k.socks || k.main); row(ROW.socks, socks, 16); row(ROW.sockTop, o.gk ? sec : (k.sec || socks), 12);
  row(ROW.skin, o.look.skin || '#C68E66', 16); row(ROW.hair, o.look.hair || '#2E1E14', 16);
  g.fillStyle = 'rgba(0,0,0,.10)'; for (let y = ROW.socks * 256 - 8; y < ROW.socks * 256 + 8; y += 3) g.fillRect(0, y, 256, 1);   // ribbing
  const BOOTS = ['#16181B', '#16181B', '#F2F3F1', '#E8FF3A', '#FF5A36', '#2F6BFF', '#16181B'];
  const boot = o.boot || BOOTS[((o.num || 0) * 7 + (o.look.skin || '').length) % BOOTS.length];
  // boot (u: 0 top, 0.25 / 0.75 the sides, 0.5 the sole; v: heel -> toe): upper, a contrasting sweep along each side,
  // laces on top, a sole plate with studs, a darker heel counter
  row(ROW.boot, boot, 14); const bl = lum(boot) > 0.5; const B0 = BOOT_PX;
  g.fillStyle = shade(boot, bl ? -0.25 : 0.18); g.fillRect(0, B0 - 1, 256, 3.5);   // heel counter
  g.strokeStyle = bl ? '#1A1C20' : '#F2F3F1'; g.lineWidth = 2.2; g.beginPath(); for (const x of [64, 192]) { g.moveTo(x - 10, B0 + 2); g.quadraticCurveTo(x, B0 + 6, x + 12, B0 + 9); } g.stroke();   // side sweep
  g.fillStyle = shade(boot, bl ? -0.35 : 0.35); for (let i = 0; i < 4; i++) { g.fillRect(0, B0 + 3 + i * 1.6, 7, 0.7); g.fillRect(249, B0 + 3 + i * 1.6, 7, 0.7); }   // laces
  const sole = bl ? '#2A2D31' : (boot === '#16181B' ? '#E8ECEA' : '#1F2226'); g.fillStyle = sole; g.fillRect(96, B0 - 1, 64, 14);   // sole plate
  g.fillStyle = shade(sole, lum(sole) > 0.5 ? -0.45 : 0.45); for (const [x, y] of [[112, 1.5], [144, 1.5], [108, 6], [128, 5.5], [148, 6], [112, 10], [144, 10]]) { g.beginPath(); g.arc(x, B0 + y, 1.6, 0, Math.PI * 2); g.fill(); }   // studs
  row(ROW.glove, o.gk ? '#EDEFF0' : (o.look.skin || '#C68E66'), 14); row(ROW.collar, o.look.skin || '#C68E66', 12);
  if (o.gk) {   // keeper gloves (v: wrist -> fingertips): dark cuff, a strap in the keeper's colour, white fingers with coloured tips, grey latex palm
    const G0 = GLOVE_PX, gc = k.gkSec && lum(k.gk) > 0.75 ? k.gkSec : (k.gk || '#2A8');
    g.fillStyle = '#1C2229'; g.fillRect(0, G0 - 1.5, 256, 3.5); g.fillStyle = gc; g.fillRect(0, G0 + 2, 256, 3); g.fillRect(0, G0 + 10, 256, 3);
    g.fillStyle = 'rgba(40,46,52,.45)'; g.fillRect(100, G0 + 5, 56, 5); g.fillStyle = '#F7F8F8'; for (let x = 6; x < 256; x += 22) g.fillRect(x, G0 + 5.5, 2, 4); }
  faceBand(g, o, r);
  return c;
}

/**
 * Average the normals of vertices that share a position (the u = 0 / 1 seam of every ring runs down the front of the
 * figure and the face: without this it shows as a crease). In place.
 */
function weldNormals(geo) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array; const m = new Map();
  for (let i = 0; i < P.length; i += 3) { const k = `${Math.round(P[i] * 1e4)},${Math.round(P[i + 1] * 1e4)},${Math.round(P[i + 2] * 1e4)}`; const l = m.get(k); if (l) l.push(i); else m.set(k, [i]); }
  for (const l of m.values()) { if (l.length < 2) continue; let x = 0, y = 0, z = 0; for (const i of l) { x += N[i]; y += N[i + 1]; z += N[i + 2]; }
    const d = Math.hypot(x, y, z) || 1; for (const i of l) { N[i] = x / d; N[i + 1] = y / d; N[i + 2] = z / d; } }
  geo.attributes.normal.needsUpdate = true;
}
/**
 * Shared figure lighting terms (one uniform set for every player): rim = a fresnel edge light that lifts the silhouette
 * off the grass (stronger on edges that face up, toward the floodlights / sky); ao = a cheap height-based occlusion in
 * bind-pose metres (boots and socks sit in the grass, a touch darker than the shirt). Set per scene with figureLight().
 */
let FIGU = null;
/** @param {any} THREE @param {{rim?:number, color?:number, ao?:number, sat?:number}} [o] */
export function figureLight(THREE, o) {
  if (!FIGU) FIGU = { uRim: { value: new THREE.Color(0xffffff).multiplyScalar(0.35) }, uAO: { value: 0.3 }, uSat: { value: 1.14 }, uRimS: { value: new THREE.Vector3(2.4, 0, 0.8) }, uBounce: { value: new THREE.Color(0, 0, 0) } };
  if (o) { if (o.color != null) FIGU.uRim.value.setHex(o.color); if (o.rim != null) FIGU.uRim.value.multiplyScalar(o.rim); if (o.ao != null) FIGU.uAO.value = o.ao; if (o.sat != null) FIGU.uSat.value = o.sat; if (o.rimS) FIGU.uRimS.value.fromArray(o.rimS); if (o.bounce) FIGU.uBounce.value.setHex(o.bounce[0]).multiplyScalar(o.bounce[1]); }
  return FIGU;
}
function figureShading(THREE, mat) {
  const U = figureLight(THREE);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = U.uRim; sh.uniforms.uAO = U.uAO; sh.uniforms.uSat = U.uSat;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBY;\nuniform vec3 uRim;\nuniform float uAO;\nuniform float uSat;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n      diffuseColor.rgb = max(vec3(0.0), mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, uSat));\n      diffuseColor.rgb = min(diffuseColor.rgb, vec3(0.8)) + max(diffuseColor.rgb - 0.8, 0.0) * 0.35;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      float fAO = 1.0 - uAO * (1.0 - smoothstep(0.0, 0.62, vBY));
      float fUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      reflectedLight.indirectDiffuse *= fAO * (0.55 + 0.45 * smoothstep(-0.8, 0.6, fUp)); reflectedLight.directDiffuse *= mix(1.0, fAO, 0.5);
      float fFr = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
      totalEmissiveRadiance += uRim * (fFr * fFr * fFr) * (0.35 + 0.65 * saturate(normal.y + 0.45)) * (0.3 + diffuseColor.rgb);`);
  };
  mat.customProgramCacheKey = () => 'fig-rim-2';
}

let OUTLINE = null;
function outlineMat(THREE) {
  if (OUTLINE) return OUTLINE;
  OUTLINE = new THREE.MeshBasicMaterial({ color: 0x0c1410, side: THREE.BackSide });
  OUTLINE.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOL;').replace('#include <project_vertex>', `#include <project_vertex>
      vec3 oN = normalize(normalMatrix * objectNormal); float oW = min(0.0014 * -mvPosition.z, 0.018) * aOL;
      gl_Position = projectionMatrix * vec4(mvPosition.xyz + oN * oW, 1.0);`);
  };
  OUTLINE.customProgramCacheKey = () => 'fig-outline-3';
  return OUTLINE;
}

/**
 * Create one figure. @param {any} THREE @param {{kit:any, gk?:boolean, num?:number, name?:string, look:any, boot?:string, shadow?:boolean}} o
 * @example const f = createFigure(THREE, { kit, gk: false, num: 9, look }); scene.add(f.root);
 */
export function createFigure(THREE, o) {
  const look = o.look || {}; const hi = o.hi ? 1 : 0; const hv = hairVariant(look); const key = `${o.gk ? 1 : 0}|${look.style || 'short'}|${hv}|${hi}`;
  let geo = CACHE.get(key);
  if (!geo) {
    const a = buildArrays({ gk: o.gk, style: look.style, hv, hi: !!hi }); geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
    { const ol = new Float32Array(a.p.length / 3).fill(1); if (a.noOL) ol.fill(0, a.noOL[0], a.noOL[1]); geo.setAttribute('aOL', new THREE.BufferAttribute(ol, 1)); }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a.si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(a.sw, 4)); geo.setIndex(a.ix);
    geo.computeVertexNormals(); weldNormals(geo); geo.computeBoundingSphere(); CACHE.set(key, geo); geo.userData.refs = 0;
  }
  geo.userData.refs++;
  const tex = new THREE.CanvasTexture(atlas({ kit: o.kit, gk: o.gk, num: o.num, name: o.name, look, boot: o.boot, hi: o.hi })); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0 });
  if (o.hi) figureShading(THREE, mat);
  const bones = BONES.map(() => new THREE.Bone());
  bones.forEach((b, i) => { const p = PARENT[i]; const P0 = POS[i]; const Q = p >= 0 ? POS[p] : [0, 0, 0]; b.position.set(P0[0] - Q[0], P0[1] - Q[1], P0[2] - Q[2]); if (p >= 0) bones[p].add(b); b.name = BONES[i]; });
  bones[B.hips].rotation.order = 'YXZ';
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = o.shadow !== false; mesh.receiveShadow = false; mesh.frustumCulled = false;
  const root = new THREE.Group(); root.add(mesh);
  // hi: a thin dark contour (inverted hull on the same skeleton, ~1.3 px wide at any distance) so figures separate
  // from the grass and from each other at the tactical camera. One extra draw call a player, no shadow.
  let line = null;
  if (o.hi) { line = new THREE.SkinnedMesh(geo, outlineMat(THREE)); line.bind(mesh.skeleton, mesh.bindMatrix); line.frustumCulled = false; line.castShadow = false; line.renderOrder = -1; root.add(line); } const sc = look.tall || 1; root.scale.setScalar(sc);
  return {
    root, mesh, bones, scale: sc,
    /** world position of a bone (e.g. 'handL') into v */
    bonePos(name, v) { return bones[B[name]].getWorldPosition(v); },
    setNumber(num) { const c = atlas({ kit: o.kit, gk: o.gk, num, name: o.name, look, boot: o.boot, hi: o.hi }); tex.image = c; tex.needsUpdate = true; },
    dispose() { tex.dispose(); mat.dispose(); if (--geo.userData.refs <= 0) { geo.dispose(); CACHE.delete(key); } root.removeFromParent(); },
  };
}

/**
 * Pose the figure's bones from a channel pose. The caller places fig.root (x, z world, yaw).
 * @param {{bones:any[]}} fig @param {Float32Array} P
 */
export function applyPose(fig, P) {
  const b = fig.bones;
  const h = b[B.hips]; h.position.set(P[CH.lat], P[CH.y], P[CH.fwd]); h.rotation.set(P[CH.pitch], P[CH.yaw], -P[CH.roll]);
  b[B.spine].rotation.set(P[CH.lean] * 0.45, P[CH.tw] * 0.4, -P[CH.side] * 0.5);
  b[B.chest].rotation.set(P[CH.lean] * 0.55, P[CH.tw] * 0.6, -P[CH.side] * 0.5);
  b[B.neck].rotation.set(P[CH.hd] * 0.4, P[CH.hy] * 0.4, 0); b[B.head].rotation.set(P[CH.hd] * 0.6, P[CH.hy] * 0.6, 0);
  // legs: flexion forward = −x on a down-pointing bone; knee +x; foot kept level, plus plantar flexion
  b[B.thighL].rotation.set(-P[CH.thL], 0, P[CH.abtL]); b[B.shinL].rotation.set(P[CH.knL], 0, 0); b[B.footL].rotation.set(P[CH.thL] - P[CH.knL] + P[CH.ftL], 0, -P[CH.abtL]);
  b[B.thighR].rotation.set(-P[CH.thR], 0, -P[CH.abtR]); b[B.shinR].rotation.set(P[CH.knR], 0, 0); b[B.footR].rotation.set(P[CH.thR] - P[CH.knR] + P[CH.ftR], 0, P[CH.abtR]);
  b[B.armL].rotation.set(-P[CH.shL], 0, P[CH.abL]); b[B.foreL].rotation.set(-P[CH.elL], 0, 0);
  b[B.armR].rotation.set(-P[CH.shR], 0, -P[CH.abR]); b[B.foreR].rotation.set(-P[CH.elR], 0, 0);
}

/** The per-player kit atlas and its row layout, shared with the MakeHuman-based figures (render3d/athlete.js). */
export { atlas as kitAtlas, ROW, AH, SHORTS_PX, BOOT_PX, GLOVE_PX, PARENT };

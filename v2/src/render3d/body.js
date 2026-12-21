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
const SH = 0.205, HIPX = 0.095;
const POS = [
  [0, STAND_Y, 0], [0, 1.1, 0], [0, 1.28, -0.01], [0, 1.5, -0.02], [0, 1.58, -0.01],
  [SH, 1.43, -0.02], [SH + 0.012, 1.15, -0.02], [SH + 0.02, 0.89, -0.01],
  [-SH, 1.43, -0.02], [-SH - 0.012, 1.15, -0.02], [-SH - 0.02, 0.89, -0.01],
  [HIPX, STAND_Y - LEG.HJ, 0], [HIPX, STAND_Y - LEG.HJ - LEG.LT, 0.005], [HIPX, LEG.AH, 0],
  [-HIPX, STAND_Y - LEG.HJ, 0], [-HIPX, STAND_Y - LEG.HJ - LEG.LT, 0.005], [-HIPX, LEG.AH, 0],
];
// atlas (logical 256 × 320 px, 0 = top): torso band 0..128 is the shirt wrap, then flat rows, then the head band
// 256..320 (face, hairline, beard) wrapped round the head. ROW values are pixel centres / 256 (as before the head band).
const AH = 320;
const ROW = { sleeve: 0.53, shorts: 0.585, socks: 0.65, skin: 0.71, hair: 0.77, boot: 0.83, glove: 0.89, collar: 0.95, sockTop: 0.62 };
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
      const a = (i / seg) * Math.PI * 2; const s = Math.sin(a), c = Math.cos(a); const d = c < 0 && r.rb != null ? r.rb : r.rr;
      if (axis === 'y') out.p.push(r.cx + s * r.rx, r.cy, r.cz + c * d), out.n.push(s / r.rx, 0, c / d);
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

/** Build the bind-pose geometry arrays (an athletic build: V-shaped torso, deltoids, quads and calves). @param {{gk?:boolean, style?:string}} o */
function buildArrays(o) {
  const out = { p: [], n: [], uv: [], si: [], sw: [], ix: [] };
  const ring = (cy, rx, rr, b, extra) => Object.assign({ cx: 0, cy, cz: 0, rx, rr, b }, extra);
  const tvAt = (y) => Math.max(0.02, Math.min(0.5, 0.5 * (1.48 - y) / 0.58));
  // torso: pelvis → waist → ribcage → chest → shoulder line → trapezius → neck (shirt band 0.5 at the hem .. 0 collar)
  const T = [[0.9, 0.163, 0.1, 0.118, B.hips], [0.97, 0.16, 0.096, 0.112, B.hips], [1.04, 0.148, 0.094, 0.098, B.spine, B.hips, 0.4],
    [1.12, 0.152, 0.104, 0.096, B.spine], [1.2, 0.166, 0.118, 0.1, B.chest, B.spine, 0.4], [1.28, 0.18, 0.128, 0.106, B.chest],
    [1.35, 0.192, 0.124, 0.108, B.chest], [1.41, 0.198, 0.104, 0.104, B.chest], [1.455, 0.172, 0.078, 0.088, B.chest], [1.49, 0.1, 0.058, 0.066, B.chest]];
  loft(out, T.map(([y, rx, rf, rb, b, b2, w2]) => ring(y, rx, rf, b, { rb, b2, w2, cz: -0.012, tv: tvAt(y) })), 16, 'y', null);
  loft(out, [ring(1.485, 0.075, 0.06, B.neck, { b2: B.chest, w2: 0.5, row: ROW.collar, cz: -0.015 }), ring(1.53, 0.056, 0.055, B.neck, { b2: B.chest, w2: 0.2, row: ROW.collar, cz: -0.01 })], 12, 'y', null);
  // shorts: pelvis block with the glutes, closing the crotch between the legs
  loft(out, [ring(0.94, 0.16, 0.1, B.hips, { rb: 0.12, row: ROW.shorts, cz: -0.012 }), ring(0.87, 0.165, 0.102, B.hips, { rb: 0.132, row: ROW.shorts, cz: -0.014 }), ring(0.825, 0.11, 0.075, B.hips, { rb: 0.09, row: ROW.shorts, cz: -0.012 })], 16, 'y', [[2, true]]);
  // neck + head: skin, with a jaw, cheekbones and the back of the skull; the head band carries the face
  const hd = [[1.5, 0.052, 0.05, 0.052, 0, B.neck], [1.555, 0.056, 0.058, 0.056, 0.004, B.head, B.neck, 0.3], [1.585, 0.066, 0.084, 0.064, 0.008, B.head], [1.62, 0.077, 0.096, 0.082, 0.006, B.head],
    [1.65, 0.083, 0.1, 0.096, 0.004, B.head], [1.685, 0.087, 0.098, 0.104, 0.002, B.head], [1.715, 0.087, 0.094, 0.104, 0, B.head], [1.75, 0.082, 0.082, 0.098, -0.004, B.head],
    [1.78, 0.069, 0.064, 0.082, -0.008, B.head], [1.803, 0.046, 0.04, 0.056, -0.01, B.head], [1.818, 0.014, 0.012, 0.016, -0.01, B.head]];
  loft(out, hd.map(([y, rx, rf, rb, cz, b, b2, w2]) => ring(y, rx, rf, b, { rb, cz, b2, w2, px: headPx(y) })), 14, 'y', [[hd.length - 1, false]]);
  // ears
  for (const s of [1, -1]) loft(out, [ring(1.64, 0.008, 0.014, B.head, { cx: s * 0.084, cz: -0.012, row: ROW.skin }), ring(1.67, 0.014, 0.024, B.head, { cx: s * 0.088, cz: -0.014, row: ROW.skin }), ring(1.705, 0.008, 0.014, B.head, { cx: s * 0.085, cz: -0.016, row: ROW.skin })], 6, 'y', [[0, true], [2, false]]);
  const st = o.style || 'short';
  if (st !== 'bald') {
    const big = st === 'afro' ? 1.3 : st === 'locks' ? 1.12 : st === 'buzz' ? 1.0 : st === 'long' ? 1.08 : 1.06; const lo = st === 'long' || st === 'locks' ? 1.6 : st === 'buzz' ? 1.7 : 1.665;
    const top = st === 'side' || st === 'short' ? 0.012 : st === 'afro' ? 0.02 : 0;   // a little volume on top
    // hair: a shell over the crown, set back so the forehead and face stay skin (no cap: the head closes it)
    const hr = [[lo, 0.09, 0.07, 0.106, -0.02], [1.705, 0.094, 0.09, 0.112, -0.012], [1.75, 0.09, 0.09, 0.108, -0.008], [1.785, 0.075, 0.072, 0.092, -0.008], [1.812 + top * 0.6, 0.05, 0.045, 0.062, -0.01], [1.83 + top, 0.012, 0.01, 0.014, -0.01]];
    loft(out, hr.map(([y, rx, rf, rb, cz], i) => ring(y + (i ? (big - 1) * 0.06 : 0), rx * big, rf * (i ? big : 1), B.head, { rb: rb * big, row: ROW.hair, cz: cz - (big - 1) * 0.03 })), 14, 'y', null);
    if (st === 'bun') loft(out, [ring(1.735, 0.012, 0.012, B.head, { cz: -0.1, row: ROW.hair }), ring(1.76, 0.034, 0.034, B.head, { cz: -0.108, row: ROW.hair }), ring(1.79, 0.03, 0.03, B.head, { cz: -0.1, row: ROW.hair }), ring(1.8, 0.008, 0.008, B.head, { cz: -0.096, row: ROW.hair })], 8, 'y', [[0, true], [3, false]]);
  }
  // nose (a small wedge), so the head reads which way it faces
  loft(out, [ring(1.632, 0.016, 0.01, B.head, { px: headPx(1.64), cz: 0.096 }), ring(1.65, 0.013, 0.02, B.head, { px: headPx(1.65), cz: 0.1 }), ring(1.685, 0.007, 0.008, B.head, { px: headPx(1.66), cz: 0.096 })], 6, 'y', [[0, true], [2, false]]);
  // arms: deltoid cap, sleeve, biceps, elbow, forearm taper; hands flattened like a relaxed palm (gloves for keepers)
  for (const s of [1, -1]) {
    const A = s > 0 ? [B.armL, B.foreL, B.handL] : [B.armR, B.foreR, B.handR]; const x0 = s * SH;
    const sk = o.gk ? ROW.sleeve : ROW.skin;   // keepers wear long sleeves
    const arm = [[1.475, 0.042, A[0], B.chest, 0.45, ROW.sleeve], [1.445, 0.058, A[0], B.chest, 0.2, ROW.sleeve], [1.4, 0.061, A[0], null, 0, ROW.sleeve], [1.34, 0.055, A[0], null, 0, ROW.sleeve],
      [1.27, 0.052, A[0], null, 0, ROW.sleeve], [1.262, o.gk ? 0.05 : 0.045, A[0], null, 0, sk], [1.22, o.gk ? 0.049 : 0.044, A[0], null, 0, sk], [1.175, 0.04, A[0], A[1], 0.25, sk],
      [1.15, 0.038, A[1], A[0], 0.5, sk], [1.12, 0.041, A[1], A[0], 0.15, sk], [1.06, 0.04, A[1], null, 0, sk], [1.0, 0.034, A[1], null, 0, sk], [0.935, 0.027, A[1], null, 0, sk], [0.905, 0.025, A[1], A[2], 0.3, sk]];
    const ar = arm.map(([y, r, b, b2, w2, row]) => ring(y, r, r * (y > 1.3 ? 1.02 : 0.96), b, { cx: x0 + s * (1.47 - y) * 0.06, cz: -0.02, b2: b2 ?? undefined, w2, row }));
    loft(out, ar, 10, 'y', null);
    // hand: palm (thick at the heel, flat across the knuckles), fingers that curl in toward the thigh, a thumb in front;
    // keepers' gloves bigger, fingers straighter, with a cuff. ~90 triangles a hand.
    const hr = o.gk ? ROW.glove : ROW.skin; const hx = x0 + s * 0.035; const g = o.gk ? 1.32 : 1; const cu = o.gk ? 0.4 : 1;   // curl
    const H = (y, rx, rr, dx, cz) => ring(0.905 - (0.905 - y) * g, rx * g, rr * g, A[2], { cx: hx - s * dx * cu, row: hr, cz: cz * g });
    loft(out, [H(0.905, o.gk ? 0.028 : 0.021, o.gk ? 0.036 : 0.03, 0, -0.012), H(0.885, 0.022, 0.04, 0, -0.008), H(0.85, 0.018, 0.045, -0.002, -0.002),
      H(0.828, 0.017, 0.043, 0.002, 0.002), H(0.8, 0.014, 0.037, 0.012, 0.0), H(0.782, 0.01, 0.028, 0.022, -0.006)], 6, 'y', [[5, false]]);
    loft(out, [H(0.892, 0.013, 0.016, -0.006, 0.022), H(0.865, 0.011, 0.012, 0.0, 0.036), H(0.845, 0.008, 0.008, 0.008, 0.04)], 5, 'y', [[2, false]]);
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
    loft(out, leg.map(([y, rx, rf, rb, b, b2, w2, row]) => ring(y, rx, rf, b, { rb, cx: x0 + (y > 0.8 ? s * 0.01 : y > 0.6 ? s * 0.004 : 0), cz: y > 0.25 && y < 0.45 ? -0.004 : 0, b2: b2 ?? undefined, w2, row })), 12, 'y', null);
    // boot: lofted along +Z from heel to toe (a slim modern boot with a raised heel counter)
    const bt = [[-0.08, 0.034, 0.04, 0.066], [-0.06, 0.045, 0.056, 0.06], [-0.01, 0.047, 0.052, 0.05], [0.05, 0.048, 0.04, 0.038], [0.11, 0.044, 0.03, 0.03], [0.15, 0.035, 0.022, 0.026], [0.175, 0.02, 0.014, 0.024], [0.188, 0.006, 0.005, 0.024]];
    loft(out, bt.map(([z, rx, rr, cy]) => ({ cx: x0, cy, cz: z, rx, rr, b: L[2], row: ROW.boot })), 10, 'z', [[0, true], [bt.length - 1, false]]);
  }
  return out;
}
const CACHE = new Map();

/** Shade a hex colour by k (−1 darker .. 1 lighter). */
function shade(hex, k) {
  const n = parseInt(String(hex).slice(1, 7), 16); let R = n >> 16, G = (n >> 8) & 255, Bc = n & 255;
  const f = (v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); R = f(R); G = f(G); Bc = f(Bc);
  return '#' + ((1 << 24) | (R << 16) | (G << 8) | Bc).toString(16).slice(1);
}
/**
 * Head band (rows 256..320): skin with soft shading, eyes, brows, mouth, a hairline and (for some players) a beard or
 * stubble. The face is centred on the wrap's seam (u = 0 / 1 → x = 0 and 256), drawn on both edges.
 */
function faceBand(g, o, r) {
  const skin = o.look.skin || '#C68E66', hair = o.look.hair || '#2E1E14', st = o.look.style || 'short';
  g.fillStyle = skin; g.fillRect(0, 256, 256, 64);
  const sh = g.createLinearGradient(0, 0, 256, 0); sh.addColorStop(0, 'rgba(255,255,255,.06)'); sh.addColorStop(0.3, 'rgba(0,0,0,.10)'); sh.addColorStop(0.5, 'rgba(0,0,0,.06)'); sh.addColorStop(0.7, 'rgba(0,0,0,.10)'); sh.addColorStop(1, 'rgba(255,255,255,.06)');
  g.fillStyle = sh; g.fillRect(0, 256, 256, 64);
  const dark = shade(skin, -0.55), lip = shade(skin, -0.28);
  const both = (fn) => { fn(0); fn(256); };
  // beard / stubble from a stable hash of the look and number
  let hsh = 7; for (const ch of `${skin}${hair}${st}${o.num ?? ''}${o.name || ''}`) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
  const beard = hsh % 5 === 0 ? 0.75 : hsh % 5 === 1 ? 0.3 : 0;
  if (beard) { g.globalAlpha = beard; g.fillStyle = hair; both((x) => { g.beginPath(); g.ellipse(x, 304, 34, 12, 0, 0, Math.PI * 2); g.fill(); }); g.globalAlpha = 1; }
  // mouth, eyes (with a bright sclera hint), brows
  g.fillStyle = lip; both((x) => g.fillRect(x - 9, headPx(1.608) - 1.5, 18, 3));
  for (const dx of [-17, 17]) both((x) => {
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(x + dx, headPx(1.684), 5.5, 2.6, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#20160F'; g.beginPath(); g.ellipse(x + dx, headPx(1.684), 3, 2.6, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = shade(hair, -0.1); g.fillRect(x + dx - 7, headPx(1.708) - 1.5, 14, 3);
  });
  g.fillStyle = 'rgba(0,0,0,.12)'; both((x) => g.fillRect(x - 3, headPx(1.655), 6, 5));   // under the nose
  g.fillStyle = dark; g.globalAlpha = 0.12; g.fillRect(0, headPx(1.56), 256, 8); g.globalAlpha = 1;   // under the jaw
  // hairline: crown everywhere, lower at the back and the sides (the hair shell sits on top of it)
  if (st !== 'bald') {
    g.fillStyle = hair; g.globalAlpha = st === 'buzz' ? 0.8 : 1;
    const front = headPx(st === 'buzz' ? 1.77 : 1.755), back = headPx(st === 'long' || st === 'locks' ? 1.58 : st === 'buzz' ? 1.64 : 1.62);
    g.beginPath(); g.moveTo(0, 256); g.lineTo(0, front); g.bezierCurveTo(30, front + 2, 40, headPx(1.69), 52, headPx(1.67));
    g.lineTo(76, back); g.lineTo(180, back); g.lineTo(204, headPx(1.67)); g.bezierCurveTo(216, headPx(1.69), 226, front + 2, 256, front); g.lineTo(256, 256); g.closePath(); g.fill();
    g.globalAlpha = 1;
  }
}

/** Per-player atlas: shirt wrap with stripes, collar and the number on the back; flat colour rows below. */
function atlas(o) {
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
  const lum = (h) => { const n = parseInt(String(h).slice(1, 7), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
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
  g.fillStyle = o.gk ? sec : (k.sec !== k.shorts ? k.sec : k.main); g.fillRect(60, ROW.shorts * 256 - 8, 6, 16); g.fillRect(190, ROW.shorts * 256 - 8, 6, 16);   // side stripes
  const socks = o.gk ? shirt : (k.socks || k.main); row(ROW.socks, socks, 16); row(ROW.sockTop, o.gk ? sec : (k.sec || socks), 12);
  row(ROW.skin, o.look.skin || '#C68E66', 16); row(ROW.hair, o.look.hair || '#2E1E14', 16);
  g.fillStyle = 'rgba(0,0,0,.10)'; for (let y = ROW.socks * 256 - 8; y < ROW.socks * 256 + 8; y += 3) g.fillRect(0, y, 256, 1);   // ribbing
  const BOOTS = ['#16181B', '#16181B', '#F2F3F1', '#E8FF3A', '#FF5A36', '#2F6BFF', '#16181B'];
  const boot = o.boot || BOOTS[((o.num || 0) * 7 + (o.look.skin || '').length) % BOOTS.length];
  row(ROW.boot, boot, 14); g.fillStyle = lum(boot) > 0.5 ? '#1A1C20' : '#F2F3F1'; g.fillRect(20, ROW.boot * 256 - 3, 26, 4); g.fillRect(146, ROW.boot * 256 - 3, 26, 4);   // side swoosh (generic stripe)
  g.fillStyle = '#2A2C2F'; g.fillRect(0, ROW.boot * 256 + 4, 256, 3);   // sole edge
  row(ROW.glove, o.gk ? '#EDEFF0' : (o.look.skin || '#C68E66'), 14); row(ROW.collar, o.look.skin || '#C68E66', 12);
  if (o.gk) { g.fillStyle = '#1C2229'; g.fillRect(0, ROW.glove * 256 - 7, 256, 3); g.fillStyle = k.gk || '#2A8'; g.fillRect(0, ROW.glove * 256 + 4, 256, 3); }   // glove cuff and palm seam
  faceBand(g, o, r);
  return c;
}

/**
 * Create one figure. @param {any} THREE @param {{kit:any, gk?:boolean, num?:number, name?:string, look:any, boot?:string, shadow?:boolean}} o
 * @example const f = createFigure(THREE, { kit, gk: false, num: 9, look }); scene.add(f.root);
 */
export function createFigure(THREE, o) {
  const look = o.look || {}; const key = `${o.gk ? 1 : 0}|${look.style || 'short'}`;
  let geo = CACHE.get(key);
  if (!geo) {
    const a = buildArrays({ gk: o.gk, style: look.style }); geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a.si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(a.sw, 4)); geo.setIndex(a.ix);
    geo.computeVertexNormals(); geo.computeBoundingSphere(); CACHE.set(key, geo); geo.userData.refs = 0;
  }
  geo.userData.refs++;
  const tex = new THREE.CanvasTexture(atlas({ kit: o.kit, gk: o.gk, num: o.num, name: o.name, look, boot: o.boot, hi: o.hi })); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0 });
  const bones = BONES.map(() => new THREE.Bone());
  bones.forEach((b, i) => { const p = PARENT[i]; const P0 = POS[i]; const Q = p >= 0 ? POS[p] : [0, 0, 0]; b.position.set(P0[0] - Q[0], P0[1] - Q[1], P0[2] - Q[2]); if (p >= 0) bones[p].add(b); b.name = BONES[i]; });
  bones[B.hips].rotation.order = 'YXZ';
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = o.shadow !== false; mesh.receiveShadow = false; mesh.frustumCulled = false;
  const root = new THREE.Group(); root.add(mesh); const sc = look.tall || 1; root.scale.setScalar(sc);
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

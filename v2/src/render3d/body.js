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
// atlas rows (v centre, 0 = top of the canvas): torso band 0..0.5 is the shirt wrap
const ROW = { sleeve: 0.53, shorts: 0.585, socks: 0.65, skin: 0.71, hair: 0.77, boot: 0.83, glove: 0.89, collar: 0.95, sockTop: 0.62 };

/**
 * Lofted ring geometry. rings: {y|z, cx, cy, cz, rx, rr, b, b2, w2, row|tv} along an axis ('y' rings lie in XZ, 'z' in XY).
 * u wraps round the ring (front = 0, back = 0.5); a ring's v is its atlas row or torso v (tv).
 */
function loft(out, rings, seg, axis, cap) {
  const base = out.p.length / 3;
  for (const r of rings) {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2; const s = Math.sin(a), c = Math.cos(a);
      if (axis === 'y') out.p.push(r.cx + s * r.rx, r.cy, r.cz + c * r.rr), out.n.push(s / r.rx, 0, c / r.rr);
      else out.p.push(r.cx + s * r.rx, r.cy + c * r.rr, r.cz), out.n.push(s / r.rx, c / r.rr, 0);
      const v = r.tv != null ? r.tv : r.row; out.uv.push(i / seg, 1 - v);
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
    out.uv.push(0.5, 1 - (r.tv != null ? r.tv : r.row)); out.si.push(r.b, r.b2 ?? r.b, 0, 0); const w2 = r.b2 != null ? r.w2 || 0 : 0; out.sw.push(1 - w2, w2, 0, 0);
    const s0 = base + ri * n; const f = dot(nrm(ci, s0, s0 + 1), d) < 0;
    for (let i = 0; i < seg; i++) f ? out.ix.push(ci, s0 + i + 1, s0 + i) : out.ix.push(ci, s0 + i, s0 + i + 1);
  }
}

/** Build the bind-pose geometry arrays. @param {{gk?:boolean, hair?:string}} o */
function buildArrays(o) {
  const out = { p: [], n: [], uv: [], si: [], sw: [], ix: [] };
  const ring = (cy, rx, rr, b, extra) => Object.assign({ cx: 0, cy, cz: 0, rx, rr, b }, extra);
  // torso: pelvis → waist → chest → shoulders → neck (tv: shirt band, 0.5 bottom .. 0 collar)
  const T = [
    ring(0.9, 0.165, 0.115, B.hips, { tv: 0.5, row: 0 }), ring(0.98, 0.16, 0.112, B.hips, { tv: 0.47 }), ring(1.06, 0.148, 0.105, B.spine, { b2: B.hips, w2: 0.35, tv: 0.4 }),
    ring(1.16, 0.152, 0.11, B.spine, { tv: 0.32 }), ring(1.26, 0.17, 0.12, B.chest, { b2: B.spine, w2: 0.35, tv: 0.24 }), ring(1.36, 0.19, 0.125, B.chest, { tv: 0.15 }),
    ring(1.43, 0.195, 0.115, B.chest, { tv: 0.08 }), ring(1.48, 0.13, 0.085, B.chest, { tv: 0.03 }), ring(1.52, 0.06, 0.055, B.neck, { b2: B.chest, w2: 0.4, row: ROW.collar }),
  ];
  T.forEach((r) => { r.cz = -0.012; }); T[T.length - 1].cz = -0.02;
  loft(out, T, 14, 'y', null);
  // shorts: pelvis block under the shirt hem, closing the crotch between the legs
  loft(out, [ring(0.93, 0.158, 0.11, B.hips, { row: ROW.shorts, cz: -0.012 }), ring(0.86, 0.16, 0.112, B.hips, { row: ROW.shorts, cz: -0.012 }), ring(0.835, 0.11, 0.08, B.hips, { row: ROW.shorts, cz: -0.012 })], 14, 'y', [[2, true]]);
  // shorts: a wider skirt over the top of the thighs is part of each leg (below)
  // neck + head (skin) and hair cap
  const hd = [[1.5, 0.05, 0.05, B.neck], [1.58, 0.052, 0.055, B.head], [1.6, 0.085, 0.095, B.head], [1.66, 0.098, 0.11, B.head], [1.72, 0.095, 0.105, B.head], [1.77, 0.075, 0.085, B.head], [1.805, 0.035, 0.04, B.head]];
  loft(out, hd.map(([y, rx, rr, b]) => ring(y, rx, rr, b, { row: ROW.skin, cz: 0.005 })), 12, 'y', [[hd.length - 1, false]]);
  const st = o.style || 'short';
  if (st !== 'bald') {
    const big = st === 'afro' ? 1.32 : st === 'locks' || st === 'bun' ? 1.12 : st === 'buzz' ? 1.02 : 1.08; const lo = st === 'long' || st === 'locks' ? 1.6 : st === 'buzz' ? 1.69 : 1.66;
    // hair: a shell over the crown, set back so the forehead and face stay skin (no cap: the head closes it)
    const hr = [[lo, 0.098, 0.106, -0.03], [1.71, 0.1, 0.112, -0.022], [1.76, 0.088, 0.1, -0.016], [1.8, 0.058, 0.066, -0.012], [1.822, 0.02, 0.024, -0.01]];
    loft(out, hr.map(([y, rx, rr, cz], i) => ring(y + (i ? (big - 1) * 0.07 : 0), rx * big, rr * big, B.head, { row: ROW.hair, cz: cz - (big - 1) * 0.04 })), 12, 'y', null);
  }
  // nose (a small wedge), so the head reads which way it faces
  loft(out, [ring(1.645, 0.014, 0.01, B.head, { row: ROW.skin, cz: 0.105 }), ring(1.665, 0.012, 0.016, B.head, { row: ROW.skin, cz: 0.11 }), ring(1.69, 0.006, 0.006, B.head, { row: ROW.skin, cz: 0.1 })], 6, 'y', [[0, true], [2, false]]);
  // arms: sleeve (shirt) then skin; hands (gloves for keepers)
  for (const s of [1, -1]) {
    const A = s > 0 ? [B.armL, B.foreL, B.handL] : [B.armR, B.foreR, B.handR]; const x0 = s * SH;
    const sk = o.gk ? ROW.sleeve : ROW.skin;   // keepers wear long sleeves
    const arm = [[1.46, 0.045, 0.05, A[0], B.chest, 0.35, ROW.sleeve], [1.41, 0.056, 0.058, A[0], B.chest, 0.1, ROW.sleeve], [1.27, 0.054, 0.055, A[0], null, 0, ROW.sleeve], [1.21, 0.052, 0.053, A[0], null, 0, ROW.sleeve],
      [1.2, 0.046, 0.047, A[0], null, 0, sk], [1.15, 0.042, 0.043, A[1], A[0], 0.5, sk], [1.05, 0.04, 0.04, A[1], null, 0, sk], [0.94, 0.031, 0.031, A[1], null, 0, sk]];
    const ar = arm.map(([y, rx, rr, b, b2, w2, row]) => ring(y, rx, rr, b, { cx: x0 + s * (1.47 - y) * 0.06, cz: -0.02, b2: b2 ?? undefined, w2, row }));
    loft(out, ar, 8, 'y', null);
    const hr = o.gk ? ROW.glove : ROW.skin; const hx = x0 + s * 0.034;
    loft(out, [ring(0.93, 0.034, 0.028, A[2], { cx: hx, row: hr, cz: -0.01 }), ring(0.88, 0.04, 0.03, A[2], { cx: hx, row: hr, cz: 0 }), ring(0.82, 0.035, 0.025, A[2], { cx: hx, row: hr, cz: 0.005 }), ring(0.79, 0.015, 0.012, A[2], { cx: hx, row: hr, cz: 0.005 })], 7, 'y', [[3, false]]);
  }
  // legs: shorts over the thigh, skin knee, socks, boots
  for (const s of [1, -1]) {
    const L = s > 0 ? [B.thighL, B.shinL, B.footL] : [B.thighR, B.shinR, B.footR]; const x0 = s * HIPX;
    const leg = [[0.9, 0.09, 0.095, L[0], B.hips, 0.5, ROW.shorts], [0.84, 0.092, 0.098, L[0], B.hips, 0.15, ROW.shorts], [0.71, 0.085, 0.088, L[0], null, 0, ROW.shorts], [0.69, 0.072, 0.075, L[0], null, 0, ROW.skin],
      [0.56, 0.058, 0.062, L[1], L[0], 0.5, ROW.skin], [0.5, 0.052, 0.056, L[1], null, 0, ROW.sockTop], [0.36, 0.055, 0.06, L[1], null, 0, ROW.socks], [0.17, 0.038, 0.042, L[1], null, 0, ROW.socks], [0.1, 0.037, 0.04, L[2], L[1], 0.4, ROW.socks]];
    loft(out, leg.map(([y, rx, rr, b, b2, w2, row]) => ring(y, rx * (y > 0.8 ? 1 : 1), rr, b, { cx: x0 + (y > 0.8 ? s * 0.008 : 0), b2: b2 ?? undefined, w2, row })), 10, 'y', null);
    // boot: lofted along +Z from heel to toe
    const bt = [[-0.075, 0.036, 0.04, 0.062], [-0.05, 0.045, 0.055, 0.058], [0.0, 0.046, 0.05, 0.048], [0.06, 0.047, 0.038, 0.038], [0.12, 0.042, 0.028, 0.03], [0.16, 0.03, 0.02, 0.026], [0.18, 0.012, 0.01, 0.024]];
    loft(out, bt.map(([z, rx, rr, cy]) => ({ cx: x0, cy, cz: z, rx, rr, b: L[2], row: ROW.boot })), 8, 'z', [[0, true], [bt.length - 1, false]]);
  }
  return out;
}
const CACHE = new Map();

/** Per-player atlas: shirt wrap with stripes, collar and the number on the back; flat colour rows below. */
function atlas(o) {
  const S = o.hi ? 512 : 256; const c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d'); g.scale(S / 256, S / 256);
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

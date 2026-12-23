/**
 * Offline build of the 3D footballer mesh (v2/assets/3d/player.bin) from the MakeHuman CC0 assets (base mesh hm08,
 * macro targets, default weights). Run once; the game never runs this file.
 *
 *   node tools/player-mesh/build.mjs <makehuman-data-dir> assets/3d/player.bin
 *
 * <makehuman-data-dir> holds base.obj, default_weights.mhw and the *.target files from
 * https://github.com/makehumancommunity/makehuman (makehuman/data/...), all CC0 1.0 (see assets/3d/LICENSES.md).
 *
 * Steps: athletic young male (targets), metres with the sole at y = 0 and the hip joints at z = 0, leg heights warped to
 * the pose rig (render3d/pose.js LEG), MakeHuman weights folded onto the game's 17 bones (render3d/body.js BONES),
 * kit masks (arm / leg / limb coordinate / eye), garments puffed out from the skin (shirt, shorts, socks, boots),
 * two face/body morphs, hair shells per style, then three LODs (meshoptimizer, bundled with three.js, MIT).
 */
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptSimplifier } from './meshopt_simplifier.module.js';

const SRC = process.argv[2], OUT = process.argv[3];
if (!SRC || !OUT) { console.error('usage: build.mjs <src> <out.bin>'); process.exit(1); }
const rd = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

// ---------- base mesh ----------
const V0 = []; const groups = {}; let g = '';
for (const l of rd('base.obj').split('\n')) {
  if (l.startsWith('v ')) V0.push(l.trim().split(/\s+/).slice(1).map(Number));
  else if (l.startsWith('g ')) g = l.slice(2).trim();
  else if (l.startsWith('f ')) (groups[g] ||= []).push(l.trim().split(/\s+/).slice(1).map((x) => +x.split('/')[0] - 1));
}
const NV = V0.length;
const P = new Float64Array(NV * 3); V0.forEach((v, i) => { P[i * 3] = v[0]; P[i * 3 + 1] = v[1]; P[i * 3 + 2] = v[2]; });
function target(f) { const d = new Float64Array(NV * 3); for (const l of rd(f).split('\n')) { if (!l || l[0] === '#') continue; const a = l.trim().split(/\s+/).map(Number); if (a.length < 4) continue; d[a[0] * 3] = a[1]; d[a[0] * 3 + 1] = a[2]; d[a[0] * 3 + 2] = a[3]; } return d; }
const add = (d, w) => { for (let i = 0; i < P.length; i++) P[i] += d[i] * w; };
const tC = target('caucasian-male-young.target'), tA = target('african-male-young.target'), tS = target('asian-male-young.target');
add(tC, 1); add(target('universal-male-young-maxmuscle-averageweight.target'), 0.55); add(target('universal-male-young-averagemuscle-minweight.target'), 0.35);
add(target('male-young-averagemuscle-averageweight-idealproportions.target'), 0.7);
const MA = new Float64Array(NV * 3), MB = new Float64Array(NV * 3); for (let i = 0; i < P.length; i++) { MA[i] = tA[i] - tC[i]; MB[i] = tS[i] - tC[i]; }

const vs = (gr) => { const s = new Set(); for (const f of groups[gr]) for (const i of f) s.add(i); return [...s]; };
const cen = (gr) => { const ids = vs(gr); const c = [0, 0, 0]; for (const i of ids) for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k] / ids.length; return c; };
const body = vs('body'); let top = -1e9; for (const i of body) top = Math.max(top, P[i * 3 + 1]);
const J0 = {}; for (const n of ['ground', 'pelvis', 'spine-3', 'spine-2', 'spine-1', 'neck', 'head', 'l-upper-leg', 'l-knee', 'l-ankle', 'l-shoulder', 'l-elbow', 'l-hand', 'l-clavicle', 'r-upper-leg', 'r-knee', 'r-ankle', 'r-shoulder', 'r-elbow', 'r-hand']) J0[n] = cen('joint-' + n);
J0.leye = cen('helper-l-eye'); J0.reye = cen('helper-r-eye'); J0.mouth = cen('helper-upper-teeth');
// ---------- metres, sole at 0, hips at z 0, legs warped to the rig ----------
const S = 1.8 / (top - J0.ground[1]); const gy = J0.ground[1], hz = J0['l-upper-leg'][2];
const toM = (p) => [p[0] * S, (p[1] - gy) * S, (p[2] - hz) * S];
for (let i = 0; i < NV; i++) { const q = toM([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; MA[i * 3] *= S; MA[i * 3 + 1] *= S; MA[i * 3 + 2] *= S; MB[i * 3] *= S; MB[i * 3 + 1] *= S; MB[i * 3 + 2] *= S; }
const J = {}; for (const k in J0) J[k] = toM(J0[k]);
const LEG = { LT: 0.44, LS: 0.43, AH: 0.08, HJ: 0.05 }; const HIPY = LEG.AH + LEG.LS + LEG.LT;
const ya = J['l-ankle'][1], yk = J['l-knee'][1], yh = J['l-upper-leg'][1];
const KUP = (1.8 - HIPY) / (1.8 - yh);
const warp = (y) => y <= ya ? y / ya * LEG.AH : y <= yk ? LEG.AH + (y - ya) / (yk - ya) * LEG.LS : y <= yh ? LEG.AH + LEG.LS + (y - yk) / (yh - yk) * LEG.LT : HIPY + (y - yh) * KUP;
const dwarp = (y) => y <= ya ? LEG.AH / ya : y <= yk ? LEG.LS / (yk - ya) : y <= yh ? LEG.LT / (yh - yk) : KUP;
for (let i = 0; i < NV; i++) { const y = P[i * 3 + 1]; const k = dwarp(y); P[i * 3 + 1] = warp(y); MA[i * 3 + 1] *= k; MB[i * 3 + 1] *= k; }
for (const k in J) J[k][1] = warp(J[k][1]);
console.log('scale', S.toFixed(4), 'ankle/knee/hip before', ya.toFixed(3), yk.toFixed(3), yh.toFixed(3), 'kup', KUP.toFixed(3));
for (const k of ['l-shoulder', 'l-elbow', 'l-hand', 'neck', 'head', 'spine-3', 'spine-2', 'pelvis', 'leye', 'mouth']) console.log(k, J[k].map((x) => x.toFixed(3)).join(' '));

// ---------- weights onto the 17 bones ----------
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const BI = Object.fromEntries(BONES.map((n, i) => [n, i]));
function mapBone(n) {
  const s = n.endsWith('.L') ? 'L' : n.endsWith('.R') ? 'R' : ''; const b = n.replace(/\.[LR]$/, '');
  if (/^(root|pelvis|spine05|spine04)$/.test(b)) return 'hips';
  if (b === 'spine03') return 'spine';
  if (/^(spine02|spine01|clavicle|breast)$/.test(b)) return 'chest';
  if (/^neck/.test(b)) return 'neck';
  if (/^(shoulder01|upperarm0[12])$/.test(b)) return 'arm' + s;
  if (/^lowerarm/.test(b)) return 'fore' + s;
  if (/^(wrist|metacarpal|finger)/.test(b)) return 'hand' + s;
  if (/^upperleg/.test(b)) return 'thigh' + s;
  if (/^lowerleg/.test(b)) return 'shin' + s;
  if (/^(foot|toe)/.test(b)) return 'foot' + s;
  return 'head';   // head, jaw, eyes, tongue and the face muscles
}
const W = Array.from({ length: NV }, () => new Float64Array(17));
const wj = JSON.parse(rd('default_weights.mhw')).weights;
for (const [bn, list] of Object.entries(wj)) { const b = BI[mapBone(bn)]; for (const [vi, w] of list) W[vi][b] += w; }
for (const gr of ['helper-l-eye', 'helper-r-eye']) for (const i of vs(gr)) { W[i].fill(0); W[i][BI.head] = 1; }

// ---------- mesh: body + eyes ----------
const tri = []; const eyeSet = new Set([...vs('helper-l-eye'), ...vs('helper-r-eye')]);
for (const gr of ['body', 'helper-l-eye', 'helper-r-eye']) for (const f of groups[gr]) { tri.push(f[0], f[1], f[2]); if (f.length === 4) tri.push(f[0], f[2], f[3]); }
const used = [...new Set(tri)].sort((a, b) => a - b); const remap = new Map(used.map((v, i) => [v, i])); const N = used.length;
const pos = new Float32Array(N * 3), mA = new Float32Array(N * 3), mB = new Float32Array(N * 3);
used.forEach((v, i) => { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = P[v * 3 + k]; mA[i * 3 + k] = MA[v * 3 + k]; mB[i * 3 + k] = MB[v * 3 + k]; } });
const idx = new Uint32Array(tri.map((v) => remap.get(v)));
// morphs change the face and build, not the skeleton: remove each vertex's skin-weighted joint motion
{ const JN = { hips: 'pelvis', spine: 'spine-3', chest: 'spine-2', neck: 'neck', head: 'head', armL: 'l-shoulder', foreL: 'l-elbow', handL: 'l-hand', armR: 'r-shoulder', foreR: 'r-elbow', handR: 'r-hand', thighL: 'l-upper-leg', shinL: 'l-knee', footL: 'l-ankle', thighR: 'r-upper-leg', shinR: 'r-knee', footR: 'r-ankle' };
  for (const M of [MA, MB]) { const dj = BONES.map((b) => { const ids = vs('joint-' + JN[b]); const c = [0, 0, 0]; for (const i of ids) for (let k = 0; k < 3; k++) c[k] += M[i * 3 + k] / ids.length; return c; });
    used.forEach((v, i) => { const w = W[v]; let s = 0; for (let b = 0; b < 17; b++) s += w[b]; if (!s) return; const o = M === MA ? mA : mB;
      for (let b = 0; b < 17; b++) if (w[b]) for (let k = 0; k < 3; k++) o[i * 3 + k] -= dj[b][k] * w[b] / s; }); } }
function normals(p, ix) { const n = new Float32Array(p.length); for (let t = 0; t < ix.length; t += 3) { const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const o of [a, b, c]) { n[o] += nx; n[o + 1] += ny; n[o + 2] += nz; } } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n; }
let nor = normals(pos, idx);
// winding check: normals should point away from the body axis on the chest
{ let s = 0; for (let i = 0; i < N; i++) if (Math.abs(pos[i * 3 + 1] - 1.3) < 0.05 && pos[i * 3 + 2] > 0.05) s += nor[i * 3 + 2]; if (s < 0) { for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; } nor = normals(pos, idx); console.log('flipped winding'); } }

// skin (top 4) and kit masks
const sIdx = new Uint8Array(N * 4), sW = new Uint8Array(N * 4), kit = new Uint8Array(N * 4);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function chainT(p, a, b, c) {   // 0 at a, 0.5 at b, 1 at c, beyond 1 past c (projected on the two segments)
  const ab = sub(b, a), bc = sub(c, b); const t1 = dot(sub(p, a), ab) / dot(ab, ab); const t2 = dot(sub(p, b), bc) / dot(bc, bc);
  return t1 < 1 ? Math.max(-0.2, t1) * 0.5 : 0.5 + t2 * 0.5;
}
const T = new Float32Array(N); const ARM = new Float32Array(N), LEGM = new Float32Array(N), FOOT = new Float32Array(N);
used.forEach((v, i) => {
  const w = W[v]; const order = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4); let s = 0; for (const b of order) s += w[b];
  if (s <= 0) { order[0] = BI.chest; w[BI.chest] = 1; s = 1; }
  const q = order.map((b) => Math.floor(w[b] / s * 255)); q[0] += 255 - q.reduce((a, b) => a + b, 0);   // sums to exactly 255
  order.forEach((b, k) => { sIdx[i * 4 + k] = b; sW[i * 4 + k] = q[k]; });
  const L = pos[i * 3] > 0 ? 'L' : 'R'; const lc = L === 'L' ? 'l' : 'r';
  const arm = w[BI['arm' + L]] + w[BI['fore' + L]] + w[BI['hand' + L]]; const leg = w[BI['thigh' + L]] + w[BI['shin' + L]] + w[BI['foot' + L]];
  const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  let t = 0; if (arm > 0.02) t = chainT(p, J[lc + '-shoulder'], J[lc + '-elbow'], J[lc + '-hand']); else if (leg > 0.02) t = chainT(p, J[lc + '-upper-leg'], J[lc + '-knee'], J[lc + '-ankle']);
  ARM[i] = arm; LEGM[i] = leg; FOOT[i] = w[BI['foot' + L]]; T[i] = t;
  kit[i * 4] = Math.round(Math.min(1, arm) * 255); kit[i * 4 + 1] = Math.round(Math.min(1, leg) * 255); kit[i * 4 + 2] = Math.round(Math.max(0, Math.min(1.6, t)) / 1.6 * 255); kit[i * 4 + 3] = eyeSet.has(v) ? 255 : 0;
});
// ---------- garments: puff the cloth out from the skin ----------
const sst = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const WAIST = 0.94;   // shirt hem / shorts line on the torso (bind metres; render3d/athlete.js HEM)
const NECK = J.neck[1];
for (let i = 0; i < N; i++) {
  if (kit[i * 4 + 3]) continue; const y = pos[i * 3 + 1]; const a = ARM[i], l = LEGM[i], t = T[i];
  let d = 0;
  const torso = (1 - Math.min(1, a)) * (1 - Math.min(1, l));
  if (y < NECK - 0.035) { // shirt on the torso (looser low down), shorts below the waist
    const shirt = torso * sst(WAIST - 0.012, WAIST, y); d += shirt * (0.006 + 0.006 * (1 - sst(WAIST, WAIST + 0.3, y)) + 0.003 * Math.max(0, -nor[i * 3 + 2]) + 0.003 * (1 - sst(WAIST, WAIST + 0.03, y)));   // a slim, tailored fit
    d += torso * (1 - sst(WAIST - 0.012, WAIST, y)) * 0.007;
  }
  if (a > 0.3) d += Math.min(1, a) * (t < 0.24 ? 0.005 + 0.009 * sst(0.0, 0.24, t) : t < 0.27 ? 0.014 * (1 - sst(0.24, 0.27, t)) : 0);   // short sleeve flaring to the hem
  if (l > 0.3) { const L = Math.min(1, l);
    if (t < 0.36) d += L * (0.006 + 0.009 * sst(0.0, 0.36, t)); else if (t < 0.39) d += L * 0.017 * (1 - sst(0.36, 0.39, t));   // shorts flare to the hem
    else if (t > 0.6 && t < 0.97) d += L * 0.004 * sst(0.6, 0.64, t);   // socks
    if (FOOT[i] > 0.4 || t > 0.97) d += 0.006 * Math.min(1, FOOT[i] + sst(0.95, 1.0, t)); }   // boots
  if (d > 0) for (let k = 0; k < 3; k++) pos[i * 3 + k] += nor[i * 3 + k] * d;
}
nor = normals(pos, idx);

// ---------- hair shells ----------
const headV = []; for (let i = 0; i < N; i++) if (!kit[i * 4 + 3] && sIdx[i * 4] === BI.head && sW[i * 4] > 200) headV.push(i);
const eyeY = (J.leye[1] + J.reye[1]) / 2, eyeZ = J.leye[2]; let hTop = 0; for (const i of headV) hTop = Math.max(hTop, pos[i * 3 + 1]);
const HC = [0, eyeY + 0.01, eyeZ - 0.09];   // head centre for the hair angle
function hairThick(st, a, s) {   // s: 0 crown .. 1 hairline
  const f = Math.cos(a); const top = 1 - s * s; const taper = 1 - sst(0.8, 1, s) * 0.7;
  let t;
  if (st === 'buzz') t = 0.0035;
  else if (st === 'afro') t = 0.032 + 0.012 * top + 0.006 * Math.max(0, f) * top;
  else if (st === 'locks') t = 0.012 + 0.006 * top + 0.004 * Math.abs(Math.sin(a * 13));
  else if (st === 'long') t = 0.011 + 0.008 * top;
  else if (st === 'bun') t = 0.005 + 0.002 * top;
  else if (st === 'side') t = 0.007 + 0.012 * top + 0.004 * Math.max(0, f * Math.sin(a + 0.8));
  else t = 0.006 + 0.013 * top + 0.006 * Math.max(0, f) * top;   // short
  return 0.0015 + t * (st === 'buzz' ? 1 : taper * 0.85 + 0.15);
}
const STYLES = ['short', 'buzz', 'side', 'afro', 'long', 'locks', 'bun'];
const headSet = new Set(headV); const neckV = []; for (let i = 0; i < N; i++) if (!kit[i * 4 + 3] && (sIdx[i * 4] === BI.neck || sIdx[i * 4] === BI.head)) neckV.push(i);
const hair = {};
for (const st of STYLES) {
  // the shell covers the whole upper head (the hairline itself is cut per pixel in the shader, render3d/athlete.js)
  const inS = new Map(); const pool = neckV; const low = st === 'long' || st === 'locks' ? 1.5 : eyeY - 0.075;
  for (const i of pool) { const y = pos[i * 3 + 1]; if (y >= low && !(pos[i * 3 + 2] > HC[2] + 0.06 && y < eyeY + 0.02)) inS.set(i, Math.max(0, Math.min(1.3, (hTop - y) / (hTop - eyeY - 0.03)))); }
  const hp = [], hn = [], hs = [], hi = [], ha = [], hb = []; const m = new Map();
  for (const [i, s] of inS) { const a = Math.atan2(pos[i * 3] - HC[0], pos[i * 3 + 2] - HC[2]); const t = Math.max(0.0055, s > 1 ? 0.0055 : hairThick(st, a, s)); m.set(i, hp.length / 3); for (let k = 0; k < 3; k++) { hp.push(pos[i * 3 + k] + nor[i * 3 + k] * t); hn.push(nor[i * 3 + k]); ha.push(mA[i * 3 + k]); hb.push(mB[i * 3 + k]); } hs.push(s); }
  for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (m.has(a) && m.has(b) && m.has(c)) hi.push(m.get(a), m.get(b), m.get(c)); }
  if (st === 'bun') {   // a bun at the back of the crown
    const c = [0, hTop - 0.035, HC[2] - 0.095]; const R = 0.042; const base = hp.length / 3; const SEG = 12, RG = 8;
    for (let r = 0; r <= RG; r++) for (let q = 0; q <= SEG; q++) { const th = r / RG * Math.PI, ph = q / SEG * Math.PI * 2; const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; hp.push(c[0] + n[0] * R, c[1] + n[1] * R * 0.9, c[2] + n[2] * R); hn.push(...n); hs.push(0.3); ha.push(0, 0, 0); hb.push(0, 0, 0); }
    for (let r = 0; r < RG; r++) for (let q = 0; q < SEG; q++) { const a = base + r * (SEG + 1) + q, b = a + SEG + 1; hi.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const hpos = new Float32Array(hp); const hnor = normals(hpos, hi); hair[st] = { pos: hpos, nor: hnor, s: new Float32Array(hs), idx: new Uint32Array(hi), mA: new Float32Array(ha), mB: new Float32Array(hb) };
  console.log('hair', st, hpos.length / 3, 'v', hi.length / 3, 't');
}

// ---------- LODs ----------
await MeshoptSimplifier.ready;
const attr = new Float32Array(N * 7); for (let i = 0; i < N; i++) { attr.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], kit[i * 4] / 255, kit[i * 4 + 1] / 255, kit[i * 4 + 2] / 255 * 1.6, kit[i * 4 + 3] / 255], i * 7); }
const lock = new Uint8Array(N); for (let i = 0; i < N; i++) if (kit[i * 4 + 3]) lock[i] = 0;
const LODS = [];
for (const [tris, err] of [[9000, 0.02], [4200, 0.05], [1900, 0.12]]) {
  const [ix, e] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, 7, [0.6, 0.6, 0.6, 1.5, 1.5, 3, 2], lock, Math.min(idx.length, tris * 3), err, ['LockBorder']);
  console.log('lod', tris, '->', ix.length / 3, 'err', e.toFixed(4)); LODS.push(ix);
}
// ---------- write ----------
const parts = []; const hdr = { v: 2, hairC: HC, bones: BONES, joints: J, waist: WAIST, neck: NECK, eyeY, hTop, headC: HC, buffers: {} };
let off = 0; const put = (name, arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const pad = (4 - (off % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); off += pad; } hdr.buffers[name] = { off, len: arr.length, type: arr.constructor.name }; parts.push(b); off += b.length; };
const q16 = (a, s) => Int16Array.from(a, (x) => Math.round(x * s));
LODS.forEach((ix, k) => {   // each LOD keeps only its own vertices
  const u = [...new Set(ix)].sort((a, b) => a - b); const m = new Map(u.map((v, i) => [v, i]));
  const pick = (a, n) => { const o = new a.constructor(u.length * n); u.forEach((v, i) => { for (let j = 0; j < n; j++) o[i * n + j] = a[v * n + j]; }); return o; };
  put(k + 'pos', q16(pick(pos, 3), 16384)); put(k + 'nor', Int8Array.from(pick(nor, 3), (x) => Math.round(x * 127))); put(k + 'skinIndex', pick(sIdx, 4)); put(k + 'skinWeight', pick(sW, 4)); put(k + 'kit', pick(kit, 4));
  put(k + 'morphA', q16(pick(mA, 3), 16384)); put(k + 'morphB', q16(pick(mB, 3), 16384)); put(k + 'idx', Uint16Array.from(ix, (v) => m.get(v)));
  console.log('lod', k, u.length, 'verts');
});
for (const st of STYLES) { const h = hair[st]; put('h_' + st + '_pos', q16(h.pos, 16384)); put('h_' + st + '_nor', Int8Array.from(h.nor, (x) => Math.round(x * 127))); put('h_' + st + '_s', Uint8Array.from(h.s, (x) => Math.round(x * 255))); put('h_' + st + '_idx', Uint16Array.from(h.idx)); put('h_' + st + '_mA', q16(h.mA, 16384)); put('h_' + st + '_mB', q16(h.mB, 16384)); }
const hj = Buffer.from(JSON.stringify(hdr)); const hl = Buffer.alloc(4); const hpad = (4 - (hj.length % 4)) % 4; hl.writeUInt32LE(hj.length + hpad);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.concat([hl, hj, Buffer.alloc(hpad, 32), ...parts]));
console.log('wrote', OUT, fs.statSync(OUT).size, 'bytes,', N, 'verts');

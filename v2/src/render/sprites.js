/**
 * Player sprite runtime: Blender-baked footballers stored as opaque RGB "data planes" and tinted at runtime.
 *
 * Atlas format (assets/sprites/players_atlas.json, version 2, per-page):
 *   scales['1'|'2'] = { w, refH, pages:{core|act|skill|gk:{h, files[3]}}, regions:{anim:{page,w,bodyY,bodyH,hairY,hairH}},
 *                       frames:{`${anim}_${dir}_${i}`:{a, b:[x,y,w,h,ox,oy], h?:[x,y,w,h,ox,oy]}} }
 *   Plane channels: body P0=(lum, base, shirt) P1=(stripe, trim, shorts) P2=(socks, boots, hands);
 *                   hair P0=(short.l, short.a, afro.l) P1=(afro.a, long.l, long.a) P2=(buzz.l, buzz.a, -).
 * Pages load lazily; 2x pages are only used on high-DPI/zoomed desktop for core anims (run/idle/dribble/fall).
 * Tinted sheets (one per anim region × kit/skin/hair) are cached in an LRU with a byte budget.
 * @module render/sprites
 */

import { kitDesign, awayDesign, kitSet, patternSlot2, numberInk } from './kits.js';
import { crestBadge } from '../ui/ds/crest.js';

export const DIRS = ['r', 'dr', 'd', 'ur', 'u'];
const BOOT = [27, 28, 32];
const HAIRMAP = { short: 'short', side: 'short', afro: 'afro', long: 'long', locks: 'long', bun: 'long', buzz: 'buzz', bald: null };
const HAIR_IDX = { short: 0, afro: 1, long: 2, buzz: 3 };
const LOOP = { run: 1, dribble: 1, celeb: 1 };
/** One-shot animations whose few frames are cross-blended. */
const BLEND = { shot: 1, pass: 1, header: 1, tackle: 1 };
const SIDED = /^(gkd[MLHC]|gktip|gkup|gkblk)[LR]$/;
const ALIAS = { kick: 'shot', feint: 'skill_feint', fallen: 'fall', celebrate: 'celeb' };
const NEAR = { r: ['r', 'dr', 'ur', 'd', 'u'], dr: ['dr', 'r', 'd', 'ur', 'u'], ur: ['ur', 'r', 'u', 'dr', 'd'], d: ['d', 'dr', 'r', 'ur', 'u'], u: ['u', 'ur', 'r', 'dr', 'd'] };
const TAU = Math.PI * 2;

/** '#rrggbb' | 'rgb(..)' | [r,g,b] → [r,g,b] */
export function rgb(h) {
  if (Array.isArray(h)) return h;
  h = String(h || '#808080');
  if (h[0] === '#') { if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; const n = parseInt(h.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  const m = h.match(/\d+(\.\d+)?/g); return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
}
/** Load an image; rejects on error or after 25 s (a stalled request must not hang the renderer). */
export const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; const to = setTimeout(() => rej(new Error(`zaman aşımı: ${src}`)), 25000);
  i.onload = () => { clearTimeout(to); res(i); }; i.onerror = () => { clearTimeout(to); rej(new Error(`yüklenemedi: ${src}`)); }; i.src = src; });
export const mkCanvas = (w, h) => { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Decode N opaque RGB PNGs into 3N single-channel planes.
 * @param {string} base @param {number} W @param {number} H @param {string[]} files
 */
export async function loadPlanes(base, W, H, files) {
  const imgs = await Promise.all(files.map(f => loadImg(base + f)));
  const c = mkCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); const ch = [];
  for (const im of imgs) {
    g.clearRect(0, 0, W, H); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, W, H).data;
    for (let k = 0; k < 3; k++) { const a = new Uint8Array(W * H); for (let i = 0, j = k; i < a.length; i++, j += 4) a[i] = d[j]; ch.push(a); }
  }
  return { W, H, ch };
}

/** Pick one of the 5 baked view directions (+ mirror flag) from a screen-space velocity. */
export function pickDir(vx, vy) {
  const m = vx < 0, a = Math.atan2(vy, Math.abs(vx)) * 57.2958;
  return [a > 67.5 ? 'd' : a > 22.5 ? 'dr' : a > -22.5 ? 'r' : a > -67.5 ? 'ur' : 'u', m];
}

/**
 * Frame key for an animation. Pure (needs only the anims table), exported for tests.
 * @param {Record<string,{n:number,dirs:string[]}>} anims
 * @param {string} anim @param {number} phase loops: radians; idle: seconds·1.4; one-shots: 0..1
 * @param {number} vx @param {number} vy screen facing
 * @returns {[string, boolean]}
 */
export function frameKey(anims, anim, phase, vx, vy) {
  let a = ALIAS[anim] || anim; if (a === 'dive') a = vy < 0 ? 'diveN' : 'diveS';
  if (!anims[a]) a = 'idle';
  const AN = anims[a];
  let [d, m] = pickDir(vx, vy); if (a === 'diveN' || a === 'diveS') d = 'r';
  // keeper sprites baked to HIS left/right: a mirrored drawing swaps his sides, so draw the other one mirrored
  if (m && SIDED.test(a)) { const o = a.slice(0, -1) + (a.endsWith('L') ? 'R' : 'L'); if (anims[o]) a = o; }
  d = NEAR[d].find(x => AN.dirs.includes(x)) || AN.dirs[0];
  const n = AN.n; let i;
  if (a === 'idle') i = Math.floor(phase) & 1;
  else if (LOOP[a]) i = Math.floor((((phase / TAU) % 1) + 1) % 1 * n) % n;
  else i = Math.min(n - 1, Math.max(0, Math.floor(phase * n)));
  return [`${a}_${d}_${i}`, m];
}

/** Sprite runtime state (one per page). */
const S = { atlas: null, base: '', data: {}, loading: {}, sheets: new Map(), bytes: 0, budget: 28 << 20, ready: false, hi: false, lite: false, stats: { builds: 0, buildMs: 0 }, gc: 0 };

/**
 * Load the atlas JSON and the core 1x page. Everything else streams in on demand.
 * @param {string} base url prefix ending with '/'
 * @param {{hi?:boolean, budgetMB?:number}} [opts] hi: allow 2x core pages (desktop, DPR ≥ 1.5 or close zoom)
 */
export async function load(base, opts = {}) {
  if (S.ready && S.base === base) { S.hi = !!opts.hi; return S; }
  S.base = base; if (opts.budgetMB) S.budget = opts.budgetMB << 20; S.lite = !!opts.lite;
  S.atlas = await (await fetch(base + 'players_atlas.json')).json();
  pageData('1', 'core'); await S.loading['1:core'];
  S.ready = true; S.hi = !!opts.hi;
  if (!S.gc) S.gc = setInterval(gcPages, 4000);
  return S;
}
export const ready = () => S.ready;
/** Is the 1x core page decoded (players can be drawn)? */
export const hasCore = () => !!S.data['1:core'];
/** Forget a failed load so the next load() starts again (atlas and pages). */
export function reset() { S.ready = false; S.atlas = null; S.base = null; for (const k in S.loading) delete S.loading[k]; }
export const anims = () => (S.atlas ? S.atlas.anims : {});

function pageData(sc, pg) {
  const k = sc + ':' + pg, d = S.data[k]; if (d) { d.t = now(); return d; }
  if (!S.loading[k] && S.atlas) {
    const A = S.atlas.scales[sc], P = A && A.pages[pg]; if (!P) return null;
    S.loading[k] = loadPlanes(S.base, A.w, P.h, P.files).then(d => { d.t = now(); S.data[k] = d; delete S.loading[k]; })
      .catch(() => { delete S.loading[k]; if (sc === '2') S.hi = false; });
  }
  return null;
}
/** Free decoded planes of the rarer pages (skill, gk, 2x) unused for 8 s. 1x core and act stay resident: passes, shots and
 * tackles happen every few seconds and re-decoding a page is a visible hitch on phones. Tinted sheets stay cached. */
const RESIDENT = new Set(['1:core', '1:act', '2:core']);
function gcPages() { const t = now(); for (const k in S.data) if (!RESIDENT.has(k) && t - S.data[k].t > 8000) delete S.data[k]; }
/** Ask for a page in advance (e.g. 'skill' when a dribble duel approaches). */
export function prefetch(pg, sc = '1') { if (S.atlas) pageData(sc, pg); }

function cacheGet(key, build, sc, pg) {
  const e = S.sheets.get(key), t = now();
  if (e) { e.t = t; S.sheets.delete(key); S.sheets.set(key, e); return e.c; }
  const D = pageData(sc, pg); if (!D) return null;
  const c = build(D); const bytes = c.width * c.height * 4; S.stats.builds++; S.stats.buildMs += now() - t;
  S.sheets.set(key, { c, bytes, t }); S.bytes += bytes;
  for (const [k, v] of S.sheets) { if (S.bytes <= S.budget || k === key || t - v.t < 2000) break; S.sheets.delete(k); S.bytes -= v.bytes; }
  return c;
}
/** Scene grade: the sprites are rendered under a neutral studio light; this takes them into the stadium's light so they
 * sit on the turf (night floodlights: a little dimmer and cooler; day: warm sun), with a touch less saturation. */
const GRADE = { night: { m: [0.9, 0.95, 1.0], sat: 0.86, lift: [6, 10, 12] }, day: { m: [1.02, 1.0, 0.94], sat: 0.9, lift: [4, 7, 3] } };
let grade = GRADE.night;
/** Set the stadium light (call when a match view is created); clears the tinted-sheet cache when it changes. */
export function setLight(night) { const g = night === false ? GRADE.day : GRADE.night; if (g !== grade) { grade = g; S.sheets.clear(); S.bytes = 0; } }
function applyGrade(o) {
  const [m0, m1, m2] = grade.m, sat = grade.sat, [l0, l1, l2] = grade.lift;
  for (let j = 0; j < o.length; j += 4) {
    if (!o[j + 3]) continue; const r = o[j], gg = o[j + 1], b = o[j + 2], y = 0.3 * r + 0.59 * gg + 0.11 * b;
    o[j] = (y + (r - y) * sat) * m0 + l0; o[j + 1] = (y + (gg - y) * sat) * m1 + l1; o[j + 2] = (y + (b - y) * sat) * m2 + l2;
  }
}
function compose(D, y0, h, w, fn) {
  h = Math.max(1, h); w = Math.max(1, Math.min(D.W, w || D.W)); const c = mkCanvas(w, h), g = c.getContext('2d'); const im = g.createImageData(w, h);
  fn(im.data, y0, w, h, D.W); applyGrade(im.data); g.putImageData(im, 0, 0); return c;
}
/** Shirt bounds of one frame (frame-local px, from the shirt plane), cached: anchors kit patterns and the back number. */
const TORSO = new Map();
function torsoBox(sc, key, D) {
  const k = sc + key; if (TORSO.has(k)) return TORSO.get(k);
  const F = S.atlas.scales[sc].frames[key]; if (!F || !D) return null;
  const b = F.b, SH = D.ch[2], W = D.W; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = 0; y < b[3]; y++) for (let x = 0, p = (b[1] + y) * W + b[0]; x < b[2]; x++, p++) if (SH[p] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const t = x1 < 0 ? null : { x0, y0, x1, y1 }; TORSO.set(k, t); return t;
}
/** Per-pixel pattern slot (1 = second colour) over an animation region, for hoops / halves / sash / sleeves / pinstripes. */
const PMAPS = new Map();
function patternMap(sc, an, pattern, D, w, h) {
  const k = sc + an + pattern; if (PMAPS.has(k)) return PMAPS.get(k);
  const A = S.atlas.scales[sc], P = A.regions[an]; const M = new Uint8Array(w * h);
  for (const key in A.frames) { const F = A.frames[key]; if (F.a !== an) continue; const tb = torsoBox(sc, key, D); if (!tb) continue;
    const dir = key.split('_').slice(-2, -1)[0], back = dir === 'u' || dir === 'ur', side = dir === 'r'; const b = F.b; const tw = tb.x1 - tb.x0 + 1, th = tb.y1 - tb.y0 + 1;
    for (let yy = 0; yy < b[3]; yy++) { const py = b[1] + yy - P.bodyY; if (py < 0 || py >= h) continue;
      for (let xx = 0; xx < b[2]; xx++) { const px = b[0] + xx; if (px >= w) continue;
        let u = (xx - tb.x0) / tw; const v = (yy - tb.y0) / th; if (back) u = 1 - u;
        M[py * w + px] = pattern === 'sleeves' ? (!side && Math.abs(u - 0.5) > 0.33 && v < 0.62 ? 1 : 0) : patternSlot2(pattern, u, v); } } }
  PMAPS.set(k, M); return M;
}
const MAPPED = { hoops: 1, halves: 1, sash: 1, sleeves: 1, pinstripes: 1, chevron: 1, quarters: 1, gradient: 1, sidepanels: 1, band: 1, thinhoops: 1 };
function kitSheet(sc, an, kit, gk) {
  const P = S.atlas.scales[sc].regions[an];
  const pat = gk ? 'plain' : (kit.pattern || (kit.stripes ? 'stripes' : 'plain'));
  const main = rgb(gk ? kit.gk : kit.main), sec = rgb(gk ? kit.gkSec : pat === 'sleeves' ? (kit.sleeve || kit.sec) : kit.sec), trim = rgb(gk ? (kit.gkTrim || kit.gkSec) : (kit.trim || kit.sec));
  const shorts = gk ? (kit.gkShorts ? rgb(kit.gkShorts) : rgb(kit.gk).map(v => Math.round(v * 0.75))) : rgb(kit.shorts), socks = rgb(gk ? kit.gk : kit.socks);
  const stripes = !gk && pat === 'stripes', glove = gk ? rgb(kit.gkSec) : [0, 0, 0];
  return cacheGet(`k${sc}${an}|${main}|${sec}|${trim}|${shorts}|${socks}|${pat}|${gk ? 1 : 0}`, D => compose(D, P.bodyY, P.bodyH, P.w, (o, y0, w, h, DW) => {
    const [L, , SH, ST, TR, SO, SK, BT, HD] = D.ch;
    const PM = MAPPED[pat] ? patternMap(sc, an, pat, D, w, h) : null;
    for (let y = 0, j = 0; y < h; y++) for (let x = 0, p = (y0 + y) * DW; x < w; x++, p++, j += 4) {
      const s = SH[p], t = TR[p], hh = SO[p], q = SK[p], b = BT[p], gl = gk ? HD[p] : 0;
      const A = s + t + hh + q + b + gl; if (!A) continue;
      const st = stripes ? Math.min(ST[p], s) : PM && PM[j >> 2] ? s : 0, sm = s - st, l = L[p] / 255 / A;
      o[j] = (sm * main[0] + st * sec[0] + t * trim[0] + hh * shorts[0] + q * socks[0] + b * BOOT[0] + gl * glove[0]) * l;
      o[j + 1] = (sm * main[1] + st * sec[1] + t * trim[1] + hh * shorts[1] + q * socks[1] + b * BOOT[1] + gl * glove[1]) * l;
      o[j + 2] = (sm * main[2] + st * sec[2] + t * trim[2] + hh * shorts[2] + q * socks[2] + b * BOOT[2] + gl * glove[2]) * l;
      o[j + 3] = A > 255 ? 255 : A;
    }
  }), sc, P.page);
}
/** Shirt number on a player seen from behind (canvas text over the torso; skipped while it would be under ~6 px). */
function drawNumber(g, x, y, s, sc, key, mir, kit, isGK, num) {
  const A = S.atlas.scales[sc], F = A.frames[key]; if (!F) return; const D = S.data[sc + ':' + A.regions[F.a].page]; const tb = torsoBox(sc, key, D); if (!tb) return;
  const th = (tb.y1 - tb.y0) * s; const fs = th * 0.4; if (fs < 6) return;
  let cx = (-F.b[4] + (tb.x0 + tb.x1) / 2) * s; if (mir) cx = -cx; const cy = (-F.b[5] + tb.y0) * s + th * 0.36;
  const ink = isGK ? (lum(kit.gk) > 0.3 ? '#14181F' : '#EEF0F0') : numberInk(kit);
  g.save(); g.font = `800 ${fs.toFixed(1)}px "Sofia Sans Condensed","Arial Narrow",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = Math.max(1, fs * 0.12); g.strokeStyle = lum(ink) > 0.3 ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.3)'; g.strokeText(String(num), x + cx, y + cy);
  g.fillStyle = ink; g.fillText(String(num), x + cx, y + cy); g.restore();
}
function baseSheet(sc, an, skin) {
  const P = S.atlas.scales[sc].regions[an]; const c0 = rgb(skin);
  return cacheGet(`s${sc}${an}|${c0}`, D => compose(D, P.bodyY, P.bodyH, P.w, (o, y0, w, h, DW) => {
    const [L, B] = D.ch, OL = [22, 40, 30], OA = 0.34; // soft turf-dark rim (a black cartoon outline made them look pasted on)
    for (let y = 0, j = 0; y < h; y++) for (let x = 0, p = (y0 + y) * DW; x < w; x++, p++, j += 4) {
      const a = B[p] / 255;
      const nb = Math.max(y > 0 ? B[p - DW] : 0, y + 1 < h ? B[p + DW] : 0, x > 0 ? B[p - 1] : 0, x + 1 < w ? B[p + 1] : 0) / 255;
      const oa = nb * OA * (1 - a), A = a + oa; if (A <= 0) continue; const l = L[p] / 255;
      o[j] = (a * c0[0] * l + oa * OL[0]) / A; o[j + 1] = (a * c0[1] * l + oa * OL[1]) / A; o[j + 2] = (a * c0[2] * l + oa * OL[2]) / A; o[j + 3] = A * 255;
    }
  }), sc, P.page);
}
function hairSheet(sc, an, style, col) {
  const P = S.atlas.scales[sc].regions[an]; const c0 = rgb(col), idx = HAIR_IDX[style];
  const li = [0, 2, 4, 6][idx], ai = [1, 3, 5, 7][idx];
  return cacheGet(`h${sc}${an}|${style}|${c0}`, D => compose(D, P.hairY, P.hairH, P.w, (o, y0, w, h, DW) => {
    const Lc = D.ch[li], Ac = D.ch[ai];
    for (let y = 0, j = 0; y < h; y++) for (let x = 0, p = (y0 + y) * DW; x < w; x++, p++, j += 4) { const a = Ac[p]; if (!a) continue; const l = Lc[p] / 255; o[j] = c0[0] * l; o[j + 1] = c0[1] * l; o[j + 2] = c0[2] * l; o[j + 3] = a; }
  }), sc, P.page);
}

/**
 * Draw one player with its feet at (x,y). h = standing height in canvas px.
 * @param {CanvasRenderingContext2D} g
 * @param {{main:string,sec:string,shorts:string,socks:string,stripes?:boolean,gk:string,gkSec:string}} kit
 * @param {{skin?:string,hair?:string,style?:string,tall?:number}} look
 * @returns {boolean} false while the atlas is not ready (caller draws a fallback)
 */
/** Device pixels per drawing unit (canvas transform), so the 2x sheets kick in on high-DPI screens and close zoom. */
function devScale(g) { try { const m = g.getTransform(); return Math.hypot(m.a, m.b) || 1; } catch (e) { return 1; } }
export function drawPlayer(g, x, y, h, vx, vy, anim, phase, kit, look, isGK, num) {
  if (!S.ready) return false; look = look || {}; const tall = look.tall || 1; const hh = h * tall;
  const A1 = S.atlas.scales['1'];
  let sc = '1';
  const [key0] = frameKey(S.atlas.anims, anim, phase, vx || 0, vy || 0); const a0 = A1.frames[key0] && A1.frames[key0].a;
  if (S.hi && hh * devScale(g) > A1.refH * 1.02 && a0 && S.atlas.scales['2'] && S.atlas.scales['2'].regions[a0] && S.atlas.scales['2'].regions[a0].page === 'core' && pageData('2', 'core')) sc = '2';
  const [key, mir] = frameKey(S.atlas.anims, anim, phase, vx || 0, vy || 0);
  if (drawFrame(g, x, y, hh, sc, key, mir, kit, look, isGK)) {
    if (num != null && /_(u|ur)_/.test(key)) drawNumber(g, x, y, hh / S.atlas.scales[sc].refH * (ANIM_FIX[S.atlas.scales[sc].frames[key]?.a] || 1), sc, key, mir, kit, isGK, num);
    // short one-shot kicks/headers have only 3–4 baked frames: blend towards the next one so the leg swings instead of jumping
    const AN = S.atlas.anims[ALIAS[anim] || anim];
    if (AN && BLEND[ALIAS[anim] || anim] && phase > 0 && phase < 1) {
      const f = phase * AN.n, fr = f - Math.floor(f);
      if (fr > 0.35 && Math.floor(f) < AN.n - 1) {
        const [k2, m2] = frameKey(S.atlas.anims, anim, Math.min(0.999, (Math.floor(f) + 1) / AN.n + 1e-4), vx || 0, vy || 0);
        const ga = g.globalAlpha; g.globalAlpha = ga * Math.min(0.6, (fr - 0.35) * 1.4); drawFrame(g, x, y, hh, sc, k2, m2, kit, look, isGK); g.globalAlpha = ga;
      }
    }
    return true;
  }
  if (sc === '2' && drawFrame(g, x, y, hh, '1', key, mir, kit, look, isGK)) return true;
  // page still streaming: fall back to a core pose so the player never disappears
  const fb = frameKey(S.atlas.anims, Math.hypot(vx || 0, vy || 0) > 0.3 ? 'run' : 'idle', phase || 0, vx || 1, vy || 0);
  drawFrame(g, x, y, hh, '1', fb[0], fb[1], kit, look, isGK);
  return true;
}
/**
 * Screen box of a drawn frame relative to the feet anchor (same maths as drawFrame), or null while loading.
 * Used to find the keeper's glove at a save, so the ball can meet it. @returns {{x0:number,y0:number,x1:number,y1:number}|null}
 */
export function frameBox(anim, phase, vx, vy, h, look) {
  if (!S.ready) return null; const A = S.atlas.scales['1']; const [key, mir] = frameKey(S.atlas.anims, anim, phase, vx || 0, vy || 0);
  const F = A.frames[key]; if (!F) return null; const s = h * ((look && look.tall) || 1) / A.refH * (ANIM_FIX[F.a] || 1); const b = F.b;
  let x0 = -b[4] * s, x1 = x0 + b[2] * s; if (mir) { const t = -x1; x1 = -x0; x0 = t; }
  return { x0, y0: -b[5] * s, x1, y1: -b[5] * s + b[3] * s };
}
/** Some keeper poses were baked at a larger body scale than the outfield set (head ~1.1–1.3× bigger): this brings them
 *  back to the same body size, so the keeper does not swell when he sets himself or claims a ball. Measured from head boxes. */
const ANIM_FIX = { gkcatch: 1 / 1.24, gk_ready: 1 / 1.28, gk_punch: 1 / 1.22, gk_claim: 1 / 1.2, gk_roll: 1 / 1.2, gk_smother: 1 / 1.13, gkpar: 1 / 1.11, gkblkL: 1 / 1.07, gkblkR: 1 / 1.07, gkspread: 1 / 1.07 };
function drawFrame(g, x, y, h, sc, key, mir, kit, look, isGK) {
  const A = S.atlas.scales[sc], F = A.frames[key] || A.frames['idle_d_0']; if (!F) return false;
  const an = F.a, P = A.regions[an]; if (!P) return false;
  const bs = baseSheet(sc, an, skinFor(look.skin)); if (!bs) return false;
  const ks = kitSheet(sc, an, kit, !!isGK); if (!ks) return false;
  const st = HAIRMAP[look.style || 'short'], hr = F.h; const hs = st && hr ? hairSheet(sc, an, st, look.hair || '#2E1E14') : null;
  const s = h / A.refH * (ANIM_FIX[an] || 1), b = F.b, sy = b[1] - P.bodyY;
  g.save(); g.translate(x, y); if (mir) g.scale(-1, 1);
  const dx = -b[4] * s, dy = -b[5] * s, dw = b[2] * s, dh = b[3] * s;
  g.drawImage(bs, b[0], sy, b[2], b[3], dx, dy, dw, dh); g.drawImage(ks, b[0], sy, b[2], b[3], dx, dy, dw, dh);
  if (hs) g.drawImage(hs, hr[0], hr[1] - P.hairY, hr[2], hr[3], -hr[4] * s, -hr[5] * s, hr[2] * s, hr[3] * s);
  g.restore(); return true;
}

/** Phones (lite) share 3 skin tones so the skin-tinted body sheets (the largest) fit the cache: 7 → 3 sheets per anim. */
const SKIN3 = { '#F3D2B8': '#E8BE9C', '#E8BE9C': '#E8BE9C', '#D6A27B': '#B97F57', '#B97F57': '#B97F57', '#8E5B3A': '#6B4228', '#6B4228': '#6B4228', '#4C2E1C': '#6B4228' };
export function skinFor(skin, lite = S.lite) { const c = skin || '#C68E66'; return lite ? (SKIN3[c] || c) : c; }

/**
 * Warm the tinted-sheet cache for a set of kits during idle time (avoids first-sight hitches).
 * @param {{kit:any, gk:boolean, look:any}[]} combos @param {string[]} anims
 */
export function prewarm(combos, animList) {
  if (!S.ready) return Promise.resolve(0);
  const jobs = []; const seen = new Set();
  for (const an of animList) for (const c of combos) {
    const sk = skinFor(c.look.skin), st = HAIRMAP[c.look.style || 'short'], hc = c.look.hair || '#2E1E14';
    const key = an + '|' + JSON.stringify(c.kit) + c.gk + sk + st + hc; if (seen.has(key)) continue; seen.add(key);
    jobs.push(() => { const P = S.atlas.scales['1'].regions[an]; if (!P) return true; const D = pageData('1', P.page); if (!D) return false;
      baseSheet('1', an, sk); kitSheet('1', an, c.kit, c.gk); if (st) hairSheet('1', an, st, hc); return true; });
  }
  // runs in ~10 ms slices on timers (not idle callbacks): it is meant for the intro card, where the main thread is ours
  const total = jobs.length;
  return new Promise((res) => {
    const run = () => { const t0 = now(); let waited = 0;
      while (jobs.length && now() - t0 < 10) { const j = jobs[0]; if (j()) { jobs.shift(); waited = 0; } else { jobs.push(jobs.shift()); if (++waited >= jobs.length) break; } }
      if (!jobs.length) res(total); else setTimeout(run, waited >= jobs.length ? 40 : 0);   // every remaining job waits for a page still decoding
    };
    setTimeout(run, 0);
  });
}
/** Distinct looks of the players in a sample (for prewarm). */
export function looksOf(players) { const m = new Map(); for (const q of players || []) { const l = lookFor(q); const k = skinFor(l.skin) + l.style + l.hair; if (!m.has(k)) m.set(k, l); } return [...m.values()]; }

/** Memory/cost report for the debug overlay and notes. */
export function memory() {
  let d = 0; for (const k in S.data) d += S.data[k].ch.length * S.data[k].W * S.data[k].H;
  return { dataBytes: d, sheetBytes: S.bytes, sheets: S.sheets.size, builds: S.stats.builds, buildMs: +S.stats.buildMs.toFixed(1), pages: Object.keys(S.data) };
}
/** Drop all tinted sheets (call when leaving the match: iOS memory). */
export function release() { S.sheets.clear(); S.bytes = 0; for (const k in S.data) if (!k.endsWith(':core')) delete S.data[k]; }

// ---------------- looks & kits ----------------
const SKIN = ['#F3D2B8', '#E8BE9C', '#D6A27B', '#B97F57', '#8E5B3A', '#6B4228', '#4C2E1C'];
const HAIRC = ['#17110D', '#2E1E14', '#4B3020', '#6E4A2B', '#A0743F', '#D2B272', '#8A3B1E'];
const STY = ['short', 'short', 'afro', 'long', 'buzz', 'side', 'bald', 'locks', 'bun', 'buzz'];
/** Deterministic look from a player id (+ optional nationality region bias). */
let faceSrc = null; const lookCache = new Map();
/** Where match sprites read a player's face params (skin 0..5, hairColor, hair, bald) by id; null for id-hashed looks. */
export function setFaceSource(fn) { faceSrc = fn || null; lookCache.clear(); }
const TONE_SKIN = [0, 1, 2, 3, 5, 6];
/** Sprite look from world face params: the same skin and hair as the player's portrait. Pure. */
export function lookFromFace(f, id = 0) {
  const tone = Math.max(0, Math.min(5, f.skin ?? 2)); const dark = tone >= 4;
  const hc = tone >= 3 ? 0 : [0, 3, 5, 6][f.hairColor ?? 0] ?? 1;
  const st = dark ? ['buzz', 'afro', 'short', 'locks', 'buzz', 'short'] : ['short', 'side', 'buzz', 'long', 'short', 'side', 'bun'];
  const style = f.bald ? 'bald' : st[(f.hair ?? 0) % st.length];
  const u = (((f.seed ?? id) * 2654435761) >>> 0) / 4294967296;
  return { skin: SKIN[TONE_SKIN[tone]], hair: HAIRC[hc], style, tall: 0.95 + u * 0.1 };
}
export function lookFor(p) {
  if (p && p.look) return p.look;
  const f = p && (p.face || (faceSrc && p.id != null ? faceSrc(p.id) : null));
  if (f) { const k = p.id ?? f.seed; let l = lookCache.get(k); if (!l) { l = lookFromFace(f, p.id); lookCache.set(k, l); } return l; }
  let h = (p && p.id != null ? p.id : 1) * 2654435761 >>> 0; const r = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
  const sk = Math.floor(r() * 7); const hc = sk >= 4 ? Math.floor(r() * 2) : Math.floor(r() * 7);
  let style = STY[Math.floor(r() * STY.length)]; if (style === 'afro' && sk < 3) style = 'short';
  return { skin: SKIN[sk], hair: HAIRC[hc], style, tall: 0.95 + r() * 0.1 };
}
function lum(c) { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function cdist(a, b) { const A = rgb(a), B = rgb(b); const rm = (A[0] + B[0]) / 2; const dr = A[0] - B[0], dg = A[1] - B[1], db = A[2] - B[2]; return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db); }
/** Hue (degrees) and saturation of a colour. */
function hs(c) { const [r, g, b] = rgb(c).map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return [0, 0];
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, d / mx]; }
/** Shirts clash when close in colour, or when both are saturated in the same hue family (claret vs red reads as one team on a small sprite). */
function clash(x, y) { if (cdist(x, y) < 160) return true; const [h1, s1] = hs(x), [h2, s2] = hs(y); const dh = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
  return s1 > 0.45 && s2 > 0.45 && dh < 28 && cdist(x, y) < 240; }
const GKPAL = ['#D8DC4A', '#2A2F36', '#E06A9A', '#3FBF8E', '#F08A2E', '#6B5BD6'];
/**
 * Resolve both kits with clash logic: if the away shirt is too close to the home shirt, the away side wears its
 * second colour (or a neutral change kit); goalkeepers get distinct colours from both outfields.
 * @param {any} home team {kit?, colors?} @param {any} away
 */
export function resolveKits(home, away) {
  const base = (t, i) => {
    const c = (t && t.colors) || (i ? ['#1D4ED8', '#FFFFFF'] : ['#C8102E', '#FFFFFF']);
    return Object.assign({ main: c[0], sec: c[1] || '#FFFFFF', shorts: c[2] || c[1] || '#FFFFFF', socks: c[0], stripes: false }, (t && t.kit) || {});
  };
  const h = kitDesign(home, base(home, 0)); let a = kitDesign(away, base(away, 1));
  // a striped / hooped / halved shirt reads as both its colours: either one close to the other side's shirt is a clash
  const two = (k) => (k.pattern === 'stripes' || k.pattern === 'hoops' || k.pattern === 'halves' || k.pattern === 'quarters' || k.pattern === 'thinhoops' ? [k.main, k.sec] : [k.main]);
  const clashes = (k) => two(h).some((x) => two(k).some((y) => clash(x, y)));
  if (clashes(a)) {
    // the club's own change strips first (render/kits.js kitSet), then a neutral one
    let set = null; try { set = away && away.colors ? kitSet(away) : null; } catch (e) { set = null; }
    const own = set && [set.away, set.third].find((k) => !clashes(k));
    if (own) a = Object.assign({}, a, own, { gk: a.gk, gkSec: a.gkSec });
  }
  if (clashes(a)) {
    const alt = a.sec && cdist(h.main, a.sec) > 200 && !clash(h.main, a.sec) && !two(h).some((x) => clash(x, a.sec)) ? a.sec : (lum(h.main) > 0.5 ? '#1A1C20' : '#F2F0EB');
    a = awayDesign(away, a, alt);
  }
  const pickGK = (avoid) => GKPAL.find(c => avoid.every(x => cdist(c, x) > 170)) || '#3FBF8E';
  h.gk = h.gk && [h.main, a.main].every(x => cdist(h.gk, x) > 170) ? h.gk : pickGK([h.main, a.main]);
  a.gk = a.gk && [h.main, a.main, h.gk].every(x => cdist(a.gk, x) > 170) ? a.gk : pickGK([h.main, a.main, h.gk]);
  h.gkSec = h.gkSec || '#14181F'; a.gkSec = a.gkSec || '#14181F';
  // keepers: their own strip (shirt, darker shorts, contrast trim), never one of the outfield colours
  // chest badge for the 3D shirts (render3d/body.js draws it with Path2D)
  for (const [k, t] of [[h, home], [a, away]]) if (t && t.name && !k.badge) { try { k.badge = crestBadge(t); } catch (e) { /* no badge */ } }
  for (const k of [h, a]) { k.gkShorts = k.gkShorts || (lum(k.gk) > 0.4 ? '#1B1F25' : '#2B3038'); k.gkTrim = k.gkTrim || (lum(k.gk) > 0.45 ? '#14181F' : '#E9ECEF'); }
  return [h, a];
}
export { lum as luminance, cdist as colorDistance };
export { refereeKit } from './kits.js';

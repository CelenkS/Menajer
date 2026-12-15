/**
 * Stadium crowd: Blender-baked fan figures composited onto the baked stand tile, tinted with club colours.
 *
 *  const cr = createCrowd({ fill, awayFill, hc, hc2, ac, ac2, atmo, seed, widthM, ppm, back, name })
 *  await cr.ready        // stand base is usable at once; fans are composited in idle-time chunks (no frame hitch)
 *  cr.react(kind, o)     // 'goal'|'awayGoal'|'chance'|'miss'|'boo'|'save'|'kickoff'|'card' (+ {x} metres for waves)
 *  cr.setTension(0..1)   // home fans stand up as an attack builds
 *  const cv = cr.frame(t)  // canvas in texture space (x: widthM metres from x0, y: stand rows, back rows on top)
 *
 * Density follows attendance (fill), the away end is a section on the right with its own colours and fill,
 * flags/scarves/banners scale with atmosphere. Phone: lower ppm and 4 frames.
 * @module render/crowd
 */
import { loadPlanes, loadImg, mkCanvas, rgb } from './sprites.js';
import { stadiumPalette, seatColors, NEUTRALS, MUTED, TROUSERS, boardFont } from './palette.js';

/**
 * A neutral (non-club) clothing colour from two uniform draws: ~4 % denim, ~4 % tan, otherwise the cool neutrals
 * dark → light, weighted toward dark night-time jackets. Pure.
 * @param {number} u0 @param {number} u1 @returns {string}
 */
export function neutralWear(u0, u1) { if (u0 < 0.04) return MUTED[0]; if (u0 < 0.08) return MUTED[1]; return NEUTRALS[Math.min(NEUTRALS.length - 1, Math.floor(Math.pow(u1, 1.6) * NEUTRALS.length))]; }
const FSKIN = ['#F3D2B8', '#E8BE9C', '#D6A27B', '#B97F57', '#8E5B3A', '#6B4228', '#4C2E1C'];
const FHAIR = ['#17110D', '#2E1E14', '#4B3020', '#6E4A2B', '#A0743F', '#D2B272', '#9A9A9A'];
const BOOT = [27, 28, 32];
const HAIRS = ['short', 'afro', 'long', 'buzz'];
/** Frames: 0,1 idle · 2,3 cheer · 4,5 everyone standing (tension) */
const NF = 6;

let SHARED = null;   // decoded fan planes + stand tile (loaded once)
/** @param {string} base sprites url prefix */
export async function loadCrowdAssets(base) {
  if (SHARED) return SHARED;
  const fa = await (await fetch(base + 'fans_atlas.json')).json(); const A1 = fa.scales['1'];
  const fans = await loadPlanes(base, A1.w, A1.pages.fan.h, A1.pages.fan.files); fans.A = A1;
  const sj = await (await fetch(base + 'stand.json')).json(); const im = await loadImg(base + 'stand_1x.png');
  const c = mkCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  SHARED = { fans, stand: { W: im.width, H: im.height, d: g.getImageData(0, 0, im.width, im.height).data, meta: sj } };
  return SHARED;
}

function rng(seed) { let s = (seed * 2654435761 >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const idle = (f) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 120 }) : setTimeout(() => f({ timeRemaining: () => 6, didTimeout: true }), 16));

/**
 * @param {{fill:number, awayFill?:number, hc:string, hc2?:string, ac:string, ac2?:string, atmo?:number, seed?:number,
 *   widthM?:number, back?:boolean, lite?:boolean, name?:string, awayName?:string, away0?:number, away1?:number, noAway?:boolean}} o
 */
export function createCrowd(o) {
  const lite = !!o.lite;
  const st = { fill: Math.max(0.02, Math.min(1, o.fill == null ? 0.8 : o.fill)), awayFill: o.awayFill == null ? 0.6 : o.awayFill, atmo: o.atmo == null ? 0.6 : o.atmo };
  const hc = rgb(o.hc || '#B22222'), hc2 = rgb(o.hc2 || '#F2F2F2'), ac = rgb(o.ac || '#1D4ED8'), ac2 = rgb(o.ac2 || '#E9ECEF');
  const A0 = o.noAway ? 2 : (o.away0 != null ? o.away0 : 0.8), A1 = o.noAway ? 2 : (o.away1 != null ? o.away1 : 0.985);
  const widthM = o.widthM || 133, back = !!o.back;
  const out = { cv: null, w: 0, h: 0, ppm: 16, widthM, done: false, fans: 0, buildMs: 0, ready: null, frames: [] };
  // react state
  const R = { goalT: -1e9, goalX: 0, awayT: -1e9, booT: -1e9, booLv: 0, ohT: -1e9, tension: 0, ten: 0, lastT: 0, kickT: -1e9 };

  out.ready = loadCrowdAssets(o.base || 'assets/sprites/').then((S) => build(S));

  function build(S) {
    const t0 = performance.now(); const T = S.stand, F = S.fans, FA = F.A, Hn = T.H, TW = T.W;
    const ppm = T.meta.ppm2x / 2; out.ppm = ppm;
    const Wn = Math.round(widthM * ppm); out.w = Wn; out.h = Hn;
    // seats: the home club's colour mixed into the seat base (palette: never above L* 60 at night); the away block has the
    // stadium's grey seats and is fenced off by an empty segregation strip under netting. Concrete stair aisles every 9 m
    // split the stand into blocks, with a 1 px handrail down the middle and a front rail.
    const PAL = stadiumPalette(o.night), SC = seatColors(o.hc || '#B22222', o.night);
    const conc = rgb(PAL.conc), lip = rgb(PAL.lip), shd = rgb(PAL.shadow), rail = rgb(PAL.rail), netC = PAL.net.match(/[\d.]+/g).map(Number);
    const seatH = SC.home, seatA = SC.away, seatSeg = SC.seg;
    const aisle = (x) => { const m = (x / ppm) % 9; return m >= 0 && m < 1.1; };
    const railX = (x) => { const m = (x / ppm) % 9; return Math.abs(m - 0.55) * ppm < 0.5; };
    const segW = 0.022;
    /** concrete shade from the baked luminance: shadow → concrete → tier lip */
    const concAt = (l, k) => (l < 0.55 ? shd[k] + (conc[k] - shd[k]) * Math.max(0, (l - 0.1) / 0.45) : conc[k] + (lip[k] - conc[k]) * Math.min(1, (l - 0.55) / 0.3));
    const base = new Float32Array(Wn * Hn * 4);
    for (let y = 0; y < Hn; y++) { const sy = back ? Hn - 1 - y : y; const roof = 0.85 + 0.15 * (back ? 1 - y / Hn : y / Hn);
      for (let x = 0; x < Wn; x++) { const si = (sy * TW + (x % TW)) * 4, l = T.d[si] / 255 * roof, sc = T.d[si + 1] / 255, al = T.d[si + 2] / 255, xr = x / Wn, aw = xr >= A0 && xr <= A1;
        const seg = !o.noAway && Math.abs(xr - A0) < segW, isle = aisle(x), q = (y * Wn + x) * 4; const s3 = isle ? null : seg ? seatSeg : aw ? seatA : seatH; const ls = Math.min(1.15, l / 0.72);
        for (let k = 0; k < 3; k++) { const cc = concAt(l, k); let v = s3 ? cc * (1 - sc) + s3[k] * ls * sc : cc;
          if (isle && railX(x) && sc > 0.2) v = rail[k];
          if (seg && ((x + y) % 7 === 0 || (x - y + 700) % 7 === 0)) v += (netC[k] - v) * netC[3];
          base[q + k] = v * al; }
        base[q + 3] = al * 255; } }
    if (!back) for (let x = 0; x < Wn; x++) { const q = ((Hn - 3) * Wn + x) * 4; if (base[q + 3] > 0) for (let k = 0; k < 3; k++) base[q + k] = rail[k]; }
    const bufs = []; for (let i = 0; i < (lite ? 4 : NF); i++) bufs.push(new Float32Array(base));
    const flush = () => { out.frames = bufs.map((b, i) => toCanvas(b, Wn, Hn, out.frames[i])); if (!out.cv) out.cv = mkCanvas(Wn, Hn); };
    flush();
    // fans: one per seat, back rows first so front rows overlap
    const r = rng(o.seed || 1), rows = T.meta.rows2x.map(q => ({ sit: q.sit / 2, stand: q.stand / 2 })), seats = T.meta.seatsX2x.map(x => x / 2);
    const fans = []; const nT = Math.ceil(Wn / TW) + 1;
    for (let ri = rows.length - 1; ri >= 0; ri--) for (let t = 0; t < nT; t++) for (const sx of seats) {
      const x = t * TW + sx + (r() - 0.5) * 1.2; if (x < -8 || x > Wn + 8) { r(); continue; }
      const xr = x / Wn; if (Math.abs(xr - A0) < segW || aisle(x)) continue; const away = xr >= A0 && xr <= A1;
      const occ = away ? st.awayFill : Math.min(1, st.fill * (1.1 - Math.abs(xr - 0.42) * 0.4) * (1 - ri * 0.025));
      const rr = r(); if (r() > occ) continue;
      const c1 = away ? ac : hc, c2 = away ? ac2 : hc2;
      // realistic mix: the ultras behind the goal and the away end are mostly in club colours; the main stands are a minority in
      // shirts and a majority in dark night-time jackets
      const ultraZ = away || xr < 0.12 || ri < 2; const pShirt = ultraZ ? 0.62 : 0.3, pSec = ultraZ ? 0.14 : 0.09;
      const shirt = rr < pShirt ? c1 : rr < pShirt + pSec ? c2 : rgb(neutralWear(r(), r()));
      const scarf = r() < 0.2 + st.atmo * 0.32; const ultra = away || ri < 3 || (xr < 0.12);
      const stand = r() < (away ? 0.85 : ultra ? 0.35 + st.atmo * 0.45 : 0.06 + st.atmo * 0.14);
      const hs = r();
      fans.push({ x: Math.round(x), ri, away, stand, scarf, shirt, trim: scarf ? (r() < 0.5 ? c1 : c2) : shirt,
        pants: rgb(TROUSERS[Math.floor(r() * 4)]), skin: rgb(FSKIN[Math.floor(r() * 7)]),
        hair: hs < 0.55 ? 'short' : hs < 0.68 ? 'long' : hs < 0.85 ? 'buzz' : null, hcol: rgb(FHAIR[Math.floor(r() * 7)]), ph: r(), clap: r() < 0.3,
        dim: 0.84 + 0.16 * (1 - ri / rows.length * 0.6) });
    }
    out.fans = fans.length;
    const view = back ? 'u' : 'd';
    const yOf = (f, standing) => { const row = rows[f.ri]; const v = standing ? row.stand : row.sit; return Math.round(back ? Hn - v + 26 : v); };
    const animFor = (f, fi) => {
      const k = fi & 1;
      if (fi < 2) return f.stand ? (f.scarf && f.away && st.atmo > 0.5 ? `scarf_${view}_${k ? 2 : 0}` : f.clap ? `clap_${view}_${k}` : `stand_${view}_${(k + (f.ph > 0.5)) & 1}`) : `sit_${view}_${(k + (f.ph > 0.5)) & 1}`;
      if (fi < 4) return f.scarf && f.ph < 0.35 ? `scarf_${view}_${k ? 0 : 2}` : `cheer_${view}_${f.ph < 0.7 ? (k ? 1 : 2) : (k ? 2 : 0)}`;
      return f.scarf && f.ph < 0.3 ? `scarf_${view}_${k ? 2 : 1}` : f.clap && f.ph > 0.6 ? `clap_${view}_${k}` : `stand_${view}_${(k + (f.ph > 0.5)) & 1}`;
    };
    const ch = F.ch, FW = F.W; let fi = 0;
    function paint(buf, f, key, fy) {
      const fr = FA.frames[key]; if (!fr) return; const b = fr.b, ox = f.x - Math.round(b[4]), oy = fy - Math.round(b[5]);
      for (let yy = 0; yy < b[3]; yy++) { const ty = oy + yy; if (ty < 0 || ty >= Hn) continue;
        for (let xx = 0; xx < b[2]; xx++) { const tx = ox + xx; if (tx < 0 || tx >= Wn) continue; const p = (b[1] + yy) * FW + b[0] + xx;
          const a = ch[1][p]; if (!a) continue; const sh = ch[2][p], tr = ch[4][p], pa = ch[5][p] + ch[6][p], bt = ch[7][p]; const sk = Math.max(0, a - sh - tr - pa - bt);
          const l = ch[0][p] / 65025 * f.dim, q = (ty * Wn + tx) * 4, ia = 1 - a / 255;
          for (let k = 0; k < 3; k++) buf[q + k] = (sh * f.shirt[k] + tr * f.trim[k] + pa * f.pants[k] + bt * BOOT[k] + sk * f.skin[k]) * l + buf[q + k] * ia;
          buf[q + 3] = a + buf[q + 3] * ia; } }
      const hr = fr.h; if (f.hair && hr) { const hi = HAIRS.indexOf(f.hair), li = [0, 2, 4, 6][hi], ai = [1, 3, 5, 7][hi]; const hx = f.x - Math.round(hr[4]), hy = fy - Math.round(hr[5]);
        for (let yy = 0; yy < hr[3]; yy++) { const ty = hy + yy; if (ty < 0 || ty >= Hn) continue;
          for (let xx = 0; xx < hr[2]; xx++) { const tx = hx + xx; if (tx < 0 || tx >= Wn) continue; const p = (hr[1] + yy) * FW + hr[0] + xx, a = ch[ai][p]; if (!a) continue;
            const l = ch[li][p] / 255 * f.dim * (a / 255), q = (ty * Wn + tx) * 4, ia = 1 - a / 255; for (let k = 0; k < 3; k++) buf[q + k] = f.hcol[k] * l + buf[q + k] * ia; buf[q + 3] = a + buf[q + 3] * ia; } } }
    }
    return new Promise((res) => {
      const work = (dl) => {
        // out.urgent: the intro card is up and the main thread is ours, so build in larger timer slices
        const tEnd = performance.now() + (out.urgent ? 16 : Math.max(4, Math.min(12, dl.timeRemaining ? dl.timeRemaining() : 8)));
        while (fi < fans.length && performance.now() < tEnd) {
          const f = fans[fi++];
          for (let k = 0; k < bufs.length; k++) { const standing = k >= 4 || (k < 2 ? f.stand : true); paint(bufs[k], f, animFor(f, k), yOf(f, standing)); }
        }
        if (fi % 600 < 60 || fi >= fans.length) flush();
        if (fi < fans.length) { if (out.urgent) setTimeout(() => work({}), 0); else idle(work); } else { flush(); out.done = true; out.buildMs = +(performance.now() - t0).toFixed(1); makeSlices(); res(out); }
      };
      makeSlices(); idle(work);
    });
  }
  function toCanvas(buf, W, H, reuse) {
    const c = reuse || mkCanvas(W, H), g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const a = buf[i + 3]; if (a <= 0) continue; const ia = 255 / a; d[i] = buf[i] * ia; d[i + 1] = buf[i + 1] * ia; d[i + 2] = buf[i + 2] * ia; d[i + 3] = a; }
    g.putImageData(im, 0, 0); return c;
  }
  // animation slices (home sections and the away end react independently)
  let slices = [], flags = [];
  function makeSlices() {
    const Wn = out.w, n = lite ? 10 : 20, nA = 4, xA0 = Math.round(Math.min(1, A0) * Wn), xA1 = Math.round(Math.min(1, A1) * Wn); slices = [];
    const rr = rng((o.seed || 1) + 7);
    for (let i = 0; i < n; i++) slices.push({ x0: Math.round(i * xA0 / n), x1: Math.round((i + 1) * xA0 / n), away: false, ph: rr(), nz: rr() });
    if (A0 < 1) for (let i = 0; i < nA; i++) slices.push({ x0: Math.round(xA0 + i * (xA1 - xA0) / nA), x1: Math.round(xA0 + (i + 1) * (xA1 - xA0) / nA), away: true, ph: rr(), nz: rr() });
    if (xA1 < Wn) slices.push({ x0: xA1, x1: Wn, away: false, ph: rr(), nz: rr() });
    // flags: home end gets most; size/count by atmosphere and fill
    flags = []; const nH = Math.round((lite ? 5 : 10) * st.atmo * (0.4 + st.fill * 0.6)), nAw = A0 < 1 ? Math.round(2 + st.awayFill * 3) : 0;
    for (let i = 0; i < nH; i++) { const xr = rr() * Math.min(0.78, A0 - 0.03); flags.push({ x: xr * Wn, y: out.h * (0.25 + rr() * 0.55), w: 10 + rr() * 14, h: 7 + rr() * 6, c1: rr() < 0.5 ? hc : hc2, c2: rr() < 0.5 ? hc2 : hc, ph: rr() * 6, away: false, big: rr() < 0.25 }); }
    for (let i = 0; i < nAw; i++) { const xr = A0 + 0.01 + rr() * (Math.min(1, A1) - A0 - 0.02); flags.push({ x: xr * Wn, y: out.h * (0.3 + rr() * 0.4), w: 9 + rr() * 8, h: 6 + rr() * 4, c1: ac, c2: ac2, ph: rr() * 6, away: true }); }
  }

  /** Feed crowd reactions. x: pitch metres of the event (goal side → wave origin). */
  out.react = (kind, e = {}) => {
    const t = R.lastT;
    if (kind === 'goal') { R.goalT = t; R.goalX = e.x != null ? e.x : 52.5; }
    else if (kind === 'awayGoal') R.awayT = t;
    else if (kind === 'boo') { R.booT = t; R.booLv = e.lv || 0.6; }
    else if (kind === 'miss' || kind === 'save' || kind === 'chance') R.ohT = t;
    else if (kind === 'kickoff') R.kickT = t;
  };
  out.setTension = (v) => { R.tension = Math.max(0, Math.min(1, v)); };
  out.state = () => ({ tension: R.ten, goal: R.lastT - R.goalT < 9, away: R.lastT - R.awayT < 8, boo: R.lastT - R.booT < 7 });

  /**
   * Compose the animated crowd for time t (seconds, wall/match time) into out.cv.
   * @param {number} t @param {number} [x0m] texture x origin in pitch metres (for wave origin mapping)
   */
  out.frame = (t, x0m = -14) => {
    if (!out.frames.length) return null; R.lastT = t;
    R.ten += (R.tension - R.ten) * 0.06;
    const cv = out.cv, g = cv.getContext('2d'), Hn = out.h, FR = out.frames; g.clearRect(0, 0, cv.width, Hn);
    const goalAge = t - R.goalT, awayAge = t - R.awayT, booAge = t - R.booT, ohAge = t - R.ohT, kickAge = t - R.kickT;
    for (const s of slices) {
      const cxm = x0m + (s.x0 + s.x1) / 2 / out.ppm;
      let mode = 0, rate = 0.6;
      if (!s.away) {
        const wave = Math.abs(cxm - R.goalX) * 0.018;                // cheer spreads from the goal end
        if (goalAge > wave && goalAge < 9 + wave * 0.5) { mode = 2; rate = 3.2; }
        else if (awayAge < 8) { mode = 0; rate = 0.15; }                // home end falls silent
        else if (ohAge < 2.2 && s.nz < 0.85) { mode = 4; rate = 1.2; }  // up on their feet, then sit
        else if (R.ten > 0.15 && s.nz < R.ten * 1.2) { mode = 4; rate = 1 + R.ten; }
        else if (booAge < 6) { mode = 0; rate = 0.35; }
        else if (kickAge < 3) { mode = 4; rate = 1.4; }
      } else {
        if (awayAge < 9) { mode = 2; rate = 3.4; } else if (goalAge < 8) { mode = 0; rate = 0.1; } else { mode = R.ten < 0.1 ? 0 : 0; rate = 0.9; }
      }
      if (mode >= FR.length) mode = 0;
      const k = ((t * rate + s.ph) % 1) < 0.5 ? 0 : 1; const fr = FR[mode + k] || FR[0];
      g.drawImage(fr, s.x0, 0, s.x1 - s.x0, Hn, s.x0, 0, s.x1 - s.x0, Hn);
    }
    // flags & banners
    const exc = Math.max(goalAge < 10 ? 1 : 0, R.ten * 0.7, ohAge < 2 ? 0.6 : 0);
    for (const f of flags) {
      const up = f.away ? (awayAge < 10 ? 1 : 0.55) : (booAge < 6 ? 0.2 : 0.5 + exc * 0.5); if (up < 0.3) continue;
      const amp = 1.5 + up * 2.5, sp = 3 + up * 5, w = f.w * (f.big ? 1.8 : 1), h = f.h * (f.big ? 1.5 : 1);
      const px = f.x + Math.sin(t * 1.3 + f.ph) * 3 * up, py = f.y - up * 4;
      g.strokeStyle = 'rgba(14,20,22,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, py + h + 6); g.lineTo(px, py - 1); g.stroke();
      const N = 5; for (let i = 0; i < N; i++) {
        const u0 = i / N, u1 = (i + 1) / N; const o0 = Math.sin(t * sp + f.ph - u0 * 3) * amp * u0, o1 = Math.sin(t * sp + f.ph - u1 * 3) * amp * u1;
        const sh = 0.78 + 0.22 * Math.cos(t * sp + f.ph - (u0 + u1) * 1.5);
        const col = (i % 2 === 0 || !f.big) ? f.c1 : f.c2; const half = f.big ? null : f.c2;
        g.fillStyle = `rgb(${col[0] * sh | 0},${col[1] * sh | 0},${col[2] * sh | 0})`;
        g.beginPath(); g.moveTo(px + u0 * w, py + o0); g.lineTo(px + u1 * w, py + o1); g.lineTo(px + u1 * w, py + o1 + h); g.lineTo(px + u0 * w, py + o0 + h); g.fill();
        if (half) { g.fillStyle = `rgb(${half[0] * sh | 0},${half[1] * sh | 0},${half[2] * sh | 0})`; g.beginPath(); g.moveTo(px + u0 * w, py + o0 + h * 0.5); g.lineTo(px + u1 * w, py + o1 + h * 0.5); g.lineTo(px + u1 * w, py + o1 + h); g.lineTo(px + u0 * w, py + o0 + h); g.fill(); }
      }
    }
    // front-rail banner (home end, club colours, name) — a cue of the home support, not a real logo
    if (o.name && !back) { const bw = Math.min(out.w * 0.22, 240), bx = out.w * 0.06, by = Hn - 12;
      g.fillStyle = `rgb(${hc})`; g.fillRect(bx, by, bw, 9); g.fillStyle = `rgb(${hc2})`; g.fillRect(bx, by + 7, bw, 2);
      g.fillStyle = `rgb(${hc2})`; boardFont(g, 7); g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(String(o.name).toLocaleUpperCase('tr'), bx + bw / 2, by + 4); if ('fontStretch' in g) g.fontStretch = 'normal'; }
    return cv;
  };
  out.dispose = () => { out.frames = []; out.cv = null; };
  return out;
}

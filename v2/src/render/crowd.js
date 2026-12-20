/**
 * Stadium crowd: Blender-baked fan figures composited onto the baked stand tile, tinted with club colours.
 *
 *  const cr = createCrowd({ fill, awayFill, hc, hc2, ac, ac2, atmo, seed, widthM, ppm, back, name })
 *  await cr.ready        // stand base is usable at once; fans are composited in idle-time chunks (no frame hitch)
 *  cr.react(kind, o)     // 'goal'|'awayGoal'|'chance'|'miss'|'boo'|'save'|'kickoff'|'card' (+ {x} metres for waves)
 *  cr.setTension(0..1)   // home fans stand up as an attack builds
 *  cr.setTifo(plan, {colours, crest, t0}) // card mosaics (see render/tifo.js); cr.dropTifo(t) lowers the cards
 *  cr.react('wave') / cr.burst(kind, x)   // Mexican wave; confetti / flares / smoke in a stand
 *  cr.endFrame()         // the end-stand texture (its own mosaic) for the stands behind the goals
 *  const cv = cr.frame(t)  // canvas in texture space (x: widthM metres from x0, y: stand rows, back rows on top)
 *
 * Density follows attendance (fill), the away end is a section on the right with its own colours and fill,
 * flags/scarves/banners scale with atmosphere. Phone: lower ppm and 4 frames.
 * @module render/crowd
 */
import { loadPlanes, loadImg, mkCanvas, rgb } from './sprites.js';
import { stadiumPalette, seatColors, NEUTRALS, MUTED, TROUSERS, boardFont } from './palette.js';
import { paintDesign, flipAt } from './tifo.js';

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

/**
 * What the crowd does about a match event, independent of the sound: the stands must react even when the stadium
 * sound is off (the sound module returns nothing without an audio context). Pure.
 * @param {any} e display event @param {{sideOf?:(pid:number)=>number}} [ctx]
 * @returns {'goal'|'awayGoal'|'chance'|'miss'|'save'|'boo'|'kickoff'|null}
 */
export function crowdKindOf(e, ctx = {}) {
  const side = e.side != null ? e.side : ctx.sideOf && e.by != null ? ctx.sideOf(e.by) : null;
  switch (e.type) {
    case 'goal': return side === 1 ? 'awayGoal' : 'goal';
    case 'penkick': return e.scored === (side === 0) ? (e.scored ? 'goal' : 'save') : e.scored ? 'awayGoal' : 'miss';
    case 'shot': return side === 0 ? 'chance' : null;
    case 'post': return side === 0 ? 'miss' : null;
    case 'save': case 'miss': { const shooterHome = e.type === 'save' ? side === 1 : side === 0; return shooterHome && Math.min(1, (e.xg || 0) * 2.5 + (e.hard ? 0.3 : 0)) > 0.25 ? 'miss' : null; }
    case 'card': return side === 0 ? 'boo' : null;
    case 'penalty': return side === 1 ? 'boo' : 'chance';
    case 'whistle': return e.k === 'start' ? 'kickoff' : null;
    default: return null;
  }
}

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
  const R = { goalT: -1e9, goalX: 0, awayT: -1e9, booT: -1e9, booLv: 0, ohT: -1e9, tension: 0, ten: 0, lastT: 0, kickT: -1e9, waveT: -1e9 };

  // retried with back-off: a failed fetch must not leave the ground without stands for the whole match
  out.ready = (async () => { for (let i = 0; i < 40; i++) { try { return build(await loadCrowdAssets(o.base || 'assets/sprites/')); }
    catch (e) { console.error('[maç görüntüsü] tribün çizimleri (deneme ' + (i + 1) + '):', (e && e.message) || e); await new Promise((r) => setTimeout(r, Math.min(5000, 1000 * 2 ** i))); } } })();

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
        // two passes: the idle frames for every fan first (the stands fill three times sooner), then the cheer/standing frames
        while (fi < fans.length * 2 && performance.now() < tEnd) {
          const pass = fi >= fans.length ? 1 : 0; const f = fans[fi - pass * fans.length]; fi++;
          for (let k = pass ? 2 : 0; k < (pass ? bufs.length : 2); k++) { const standing = k >= 4 || (k < 2 ? f.stand : true); paint(bufs[k], f, animFor(f, k), yOf(f, standing)); }
        }
        if (fi === fans.length || fi % 600 < 60 || fi >= fans.length * 2) flush();
        out.full = fi >= fans.length * 2;
        if (fi < fans.length * 2) { if (out.urgent) setTimeout(() => work({}), 0); else idle(work); } else { flush(); out.done = true; out.buildMs = +(performance.now() - t0).toFixed(1); makeSlices(); res(out); }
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
    else if (kind === 'wave') R.waveT = t;
    if (kind === 'goal' && st.atmo > 0.3) { out.burst('confetti', R.goalX, e.c); if (tifoS && tifoS.flares) out.burst('flare', R.goalX); if (tifoS && tifoS.smoke) out.burst('smoke', R.goalX); }
    if (kind === 'awayGoal' && tifoS && tifoS.flares) out.burst('flare', null);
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
        const wp = (t - R.waveT) * 0.16, xr = (s.x0 + s.x1) / 2 / out.w;     // the wave crosses the stand in ~6 s, twice
        if (wp > 0 && wp < 2 && Math.abs((wp % 1) - xr) < 0.045) { mode = 2; rate = 0.01; }
        if (tifoS && tifoS.up) { mode = 4; rate = 0.9; }                 // everyone stands for the choreography
      } else {
        if (awayAge < 9) { mode = 2; rate = 3.4; } else if (goalAge < 8) { mode = 0; rate = 0.1; } else { mode = R.ten < 0.1 ? 0 : 0; rate = 0.9; }
      }
      if (mode >= FR.length || (mode >= 2 && !out.full)) mode = 0;
      const k = ((t * rate + s.ph) % 1) < 0.5 ? 0 : 1; const fr = FR[mode + k] || FR[0];
      g.drawImage(fr, s.x0, 0, s.x1 - s.x0, Hn, s.x0, 0, s.x1 - s.x0, Hn);
    }
    if (tifoS) drawTifo(g, t);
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
    drawParts(g, t, 0);
    return cv;
  };

  // ---------------- choreography: cards held up over the fans ----------------
  /** @type {any} */ let tifoS = null; let cvEnd = null; let dropAt = 1e9;   // a drop asked for before the crowd was built is kept
  const CW = 4, CH = 4;                    // one card per 4 × 4 texture px (0.25 m): finer than the baked rows, as in a real stand
  /**
   * Prepare the card mosaics of a plan (see render/tifo.js planTifo). Cards sample the design once each; two shimmer
   * variants (per-card brightness and a 1 px lift) alternate per section so the mosaic is held by living people.
   * @param {any} plan @param {{home:string[], away:string[], crest?:CanvasImageSource|null, t0:number, mainDelay?:number}} o2
   */
  out.setTifo = (plan, o2) => {
    tifoS = null; if (!plan || !plan.level || !out.w) return;
    const Wn = out.w, Hn = out.h, y0 = Math.round(Hn * 0.09), y1 = Math.round(Hn * 0.84), rows = Math.floor((y1 - y0) / CH);
    const r = rng((o.seed || 1) + 31); const xA0 = Math.round(Math.min(1, A0) * Wn), xA1 = Math.round(Math.min(1, A1) * Wn);
    const mkStand = (spec, cols3, x0, x1, d = 0) => {
      if (!spec) return null; const cols = Math.floor((x1 - x0) / CW); if (cols < 8) return null;
      const des = paintDesign(spec, cols, rows, cols3, o2.crest || null, mkCanvas).getContext('2d').getImageData(0, 0, cols, rows).data;
      const v = [0, 1].map((k) => { const c = mkCanvas(cols * CW, rows * CH), g = c.getContext('2d');
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          if (r() < 0.035 * (1 - st.fill)) continue;                     // an empty seat: a gap in the mosaic
          const q = (j * cols + i) * 4, sh = 0.86 + r() * 0.2 - (rows - j) / rows * 0.06, lift = k && r() < 0.3 ? -1 : 0;
          g.fillStyle = `rgb(${des[q] * sh | 0},${des[q + 1] * sh | 0},${des[q + 2] * sh | 0})`; g.fillRect(i * CW, j * CH + lift, CW - 1, CH - 1); }
        return c; });
      const back = mkCanvas(cols * CW, rows * CH), gb = back.getContext('2d'); const bc = rgb(cols3[1]);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const sh = 0.7 + r() * 0.2; gb.fillStyle = `rgb(${bc[0] * sh | 0},${bc[1] * sh | 0},${bc[2] * sh | 0})`; gb.fillRect(i * CW, j * CH, CW - 1, CH - 1); }
      return { x0, y0, cols, rows, v, back, reveal: spec.reveal || 'rise', d };
    };
    const H3 = o2.home, A3 = o2.away;
    // the main-stand mosaic is a block behind halfway (about 55 m of the 133 m stand), not a stand-wide billboard
    const main = mkStand(plan.main, H3, Math.round(Wn * 0.29), Math.min(xA0 - Math.round(Wn * 0.03), Math.round(Wn * 0.71)), o2.mainDelay || 0);
    const away = A0 < 1 ? mkStand(plan.away, A3, xA0 + Math.round(Wn * 0.012), Math.min(Wn, xA1) - 4, o2.mainDelay || 0) : null;
    const endSpec = plan.end; const ex0 = Math.round(Wn * (133 - 84) / 2 / 133), ex1 = Wn - ex0;
    const end = mkStand(endSpec, H3, ex0 + 6, ex1 - 6);
    // smoke (country pyro culture, render/broadcast.js) follows the flares setting (menajer2_match_flares)
    let pyroOk = true; try { pyroOk = localStorage.getItem('menajer2_match_flares') !== 'off'; } catch (e) { /* private mode */ }
    tifoS = { t0: o2.t0, main, away, end, flares: !!plan.flares, smoke: !!plan.smoke && pyroOk, up: true, drop: dropAt };
    if (end && !lite) cvEnd = cvEnd || mkCanvas(Wn, Hn);
  };
  /** Lower the cards (from time t, over a second). */
  out.dropTifo = (t) => { dropAt = Math.min(dropAt, t); if (tifoS) tifoS.drop = Math.min(tifoS.drop, t); };
  out.tifo = () => tifoS;
  function drawStand(g, S, t) {
    if (!S) return; const age = t - tifoS.t0 - S.d; if (age < 0) return;
    const dropA = Math.max(0, Math.min(1, 1 - (t - tifoS.drop)));
    if (dropA <= 0) return;
    g.save(); g.globalAlpha = dropA; const k = ((t * 2.2) | 0) & 1; const cw = S.cols * CW, chh = S.rows * CH;
    if (S.reveal === 'flip' && age < 4.2) {
      // card flip: rows turn front row first, a ripple across each row (chunks), each card squashes through edge-on
      const NCH = lite ? 4 : 8, cwc = cw / NCH;
      for (let j = 0; j < S.rows; j++) { const fromFront = S.rows - 1 - j;
        for (let c2 = 0; c2 < NCH; c2++) { const p = flipAt(fromFront, S.rows, (c2 + 0.5) / NCH, age, 3);
          const src = p < 0.5 ? S.back : S.v[k]; const sc = Math.abs(Math.cos(p * Math.PI)); if (sc < 0.08) continue;
          const hh = CH * sc; g.drawImage(src, c2 * cwc, j * CH, cwc, CH, S.x0 + c2 * cwc, S.y0 + j * CH + (CH - hh) / 2, cwc, hh); } }
    } else {
      // rise: the cards come up over a second from the front rows back
      const up = S.reveal === 'flip' ? 1 : Math.min(1, age / 1.2); const n = Math.ceil(S.rows * up);
      g.drawImage(S.v[k], 0, (S.rows - n) * CH, cw, n * CH, S.x0, S.y0 + (S.rows - n) * CH, cw, n * CH);
    }
    g.restore();
  }
  function drawTifo(g, t) {
    if (t - tifoS.drop > 1.2) { tifoS.up = false; return; }
    drawStand(g, tifoS.main, t); drawStand(g, tifoS.away, t);
    if (cvEnd && tifoS.end) { const ge = cvEnd.getContext('2d'); ge.clearRect(0, 0, out.w, out.h); ge.drawImage(out.cv, 0, 0); drawStand(ge, tifoS.end, t); drawParts(ge, t, 1); }
  }
  /** The end-stand texture: its own mosaic while a choreography is up, otherwise the shared crowd. */
  out.endFrame = () => (cvEnd && tifoS && tifoS.up && tifoS.end ? cvEnd : out.cv);

  // ---------------- particles: confetti, flares and smoke (texture space) ----------------
  const parts = []; let flareSpr = null, smokeSpr = null;
  /**
   * @param {'confetti'|'flare'|'smoke'} kind @param {number|null} xm pitch metres (null = the away end)
   * @param {string[]} [cols] confetti colours
   */
  out.burst = (kind, xm, cols) => {
    if (!out.w) return; const r = Math.random; const Wn = out.w, Hn = out.h;
    const cx = xm == null ? (Math.min(1, A0) + Math.min(1, A1)) / 2 * Wn : (xm + 14) * out.ppm; const t = R.lastT;
    if (kind === 'confetti') { const cc = (cols && cols.length ? cols : [o.hc || '#B22222', o.hc2 || '#F2F2F2']).map(rgb); const n = lite ? 140 : 420;
      for (let i = 0; i < n; i++) parts.push({ k: 0, t0: t + r() * 0.6, x: cx + (r() - 0.5) * Wn * 0.3, y: -10 - r() * 30, vx: (r() - 0.5) * 12, vy: 18 + r() * 22, c: cc[i % cc.length], ph: r() * 6, life: 5 }); }
    else if (kind === 'flare') { const n = lite ? 2 : 5; for (let i = 0; i < n; i++) { const x = cx + (r() - 0.5) * Wn * 0.12, y = Hn * (0.3 + r() * 0.45);
      parts.push({ k: 1, t0: t + r() * 1.5, x, y, life: 14, ph: r() * 6 });
      for (let j = 0; j < (lite ? 3 : 7); j++) parts.push({ k: 2, t0: t + 0.8 + j * 1.6 + r(), x: x + (r() - 0.5) * 8, y, vx: (r() - 0.3) * 4, vy: -5 - r() * 3, life: 9, ph: r() }); } }
    while (parts.length > 700) parts.shift();
  };
  function drawParts(g, t, end) {
    if (!parts.length) return;
    if (!flareSpr) { flareSpr = mkCanvas(32, 32); const f = flareSpr.getContext('2d'); const gr = f.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,240,220,1)'); gr.addColorStop(0.25, 'rgba(255,92,72,.9)'); gr.addColorStop(1, 'rgba(255,60,40,0)'); f.fillStyle = gr; f.fillRect(0, 0, 32, 32);
      smokeSpr = mkCanvas(48, 48); const s2 = smokeSpr.getContext('2d'); const gs = s2.createRadialGradient(24, 24, 0, 24, 24, 24); gs.addColorStop(0, 'rgba(206,196,200,.55)'); gs.addColorStop(1, 'rgba(206,196,200,0)'); s2.fillStyle = gs; s2.fillRect(0, 0, 48, 48); }
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; const a = t - p.t0; if (a > p.life) { if (!end) parts.splice(i, 1); continue; } if (a < 0) continue;
      if (p.k === 0) { const x = p.x + p.vx * a + Math.sin(a * 5 + p.ph) * 4, y = p.y + p.vy * a; if (y > out.h) continue; const w = 2 + Math.abs(Math.sin(a * 7 + p.ph)) * 4;   // paper turning in the air
        g.fillStyle = `rgb(${p.c[0]},${p.c[1]},${p.c[2]})`; g.fillRect(x, y, w, 3); }
      else if (p.k === 1) { const fl = 0.75 + 0.25 * Math.sin(a * 23 + p.ph) * Math.sin(a * 7.3); const s = 22 + fl * 10; g.globalAlpha = Math.min(1, a * 2, (p.life - a) / 2); g.globalCompositeOperation = 'lighter'; g.drawImage(flareSpr, p.x - s / 2, p.y - s / 2, s, s); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
      else { const s = 20 + a * 9, al = Math.min(1, a) * Math.max(0, 1 - a / p.life) * 0.9; g.globalAlpha = al; g.drawImage(smokeSpr, p.x + p.vx * a - s / 2, p.y + p.vy * a - s / 2, s, s); g.globalAlpha = 1; } }
  }
  out.dispose = () => { out.frames = []; out.cv = null; cvEnd = null; tifoS = null; parts.length = 0; };
  return out;
}

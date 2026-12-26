/**
 * Match pitch renderer (canvas 2D). Draws stands + crowd, grass with mowing stripes and wear, chalk lines, boards,
 * Blender goals with rippling nets, Blender-baked players with event-driven animation, ball with height, labels.
 *
 *   const pr = createPitch(canvas, { base, kits, teams, crowd, night, big, lite })
 *   await pr.ready
 *   pr.render(view, dtWall)  // view = { s: tape sample, t, track, info(pid), focus?, labels[], nets[], receiver, emphasis, replay }
 *   pr.setView('top'|'tv'|'endR'|'endL'); pr.setZoom(0..2); pr.resize(); pr.destroy()
 *
 * Players never pop: run-cycle phase follows the odometer (feet planted), turns go through intermediate view
 * directions, animation changes cross-fade over ~90 ms, the ball sits at the dribbler's feet in time with the cycle
 * and leaves the boot on the contact frame (clips are aligned to engine event times by render/anim.js).
 * @module render/pitch
 */
import * as SP from './sprites.js';
import * as CAM from './camera.js';
import { actionFocus } from './focus.js';
const FOC = { x: 52.5, y: 34, vx: 0, vy: 0 };
import { createCrowd } from './crowd.js';
import { spriteAnim, spritePhase, fadeKey } from './anim.js';
import { AR, offsideLine, flagPose, arFor } from './officials.js';
import { offiWalkAt, TUNNEL_NEAR } from './ceremony.js';
import { stadiumPalette, INK, FONT, TAG_FONT, fontsReady, boardFont } from './palette.js';
import { createCarrierLabel, placeLabel } from './carrier.js';
import { tagParts, tagSize, drawTag, declutter, tagFontReady } from './nametag.js';
import { analyse, controlRuns, trailOf, kmh, mText } from './analysis.js';

/** Canvas colour set ("Çini Gece" stadium palette, render/palette.js; night turf by default). */
export const PITCH = {
  runoff: '#1A4630', base: '#1D4F35', stripeA: 'rgba(255,255,255,.055)', stripeB: 'rgba(0,0,0,.05)',
  line: INK.line, lineSoft: 'rgba(244,248,246,.16)', wear: 'rgba(92,74,40,.10)',
  board: INK.board, boardInk: INK.boardInk, net: 'rgba(244,248,246,.28)', post: INK.post,
  shadow: 'rgba(4,10,10,.30)', vignette: 'rgba(4,10,12,.24)', label: INK.label, labelTx: INK.labelTx, ok: INK.ok, bad: INK.bad, warn: INK.warn, bg: '#0E1416',
};
/**
 * Multiply tint that takes the grass tile (mean #2D6A44) to the palette turf (night #1B4A31/#205338, day #24603F/#2A6A46).
 * @param {boolean} night @returns {string}
 */
export function turfTint(night) { return night === false ? 'rgb(228,246,236)' : 'rgb(180,204,200)'; }
/** Player and event label font: Sofia Sans Condensed 600 at 11 px (small) / 700 at 12 px. */
export function labelFont(small) { return `${small ? 600 : 700} ${small ? 11 : 12}px ${FONT}`; }
/**
 * Ad-board panels along a 120 m strip of 8 m panels: ink panels with the game's name and the city, one in four in çini
 * ink, and two home-club panels (club-1 face, club-2 ink). No real sponsors. Pure.
 * @param {string} [city] @param {string} [club] home club short name @param {{main:string, sec?:string}} [kit]
 * @returns {{i:number, text:string, ink:string, face:string|null}[]}
 */
export function boardPanels(city, club, kit) {
  const up = (t) => (t ? String(t).toLocaleUpperCase('tr') : '');
  const out = [];
  for (let i = 0; i < 15; i++) {
    if (club && kit && (i === 4 || i === 10)) { out.push({ i, text: up(club), ink: kit.sec && kit.sec !== kit.main ? kit.sec : '#E9F0EE', face: kit.main }); continue; }
    const w = i % 4 === 1 ? 'MENAJER 26' : i % 4 === 3 ? up(city) : i % 4 === 0 ? 'MENAJER 26' : '';
    out.push({ i, text: w, ink: i % 4 === 1 ? INK.cini : INK.boardInk, face: null });
  }
  return out;
}
const TEX = { X0: -16, X1: 121, Y0: -9, Y1: 77 };
const STAND = { far: { y: -5.6, depth: 26, rise: 15 }, nearY: 73 };
const TAU = Math.PI * 2;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ base?:string, kits:any[], teams?:any[], crowd?:any, night?:boolean, big?:boolean, lite?:boolean, view?:string, zoom?:number, city?:string }} o
 */
export function createPitch(canvas, o) {
  const lite = !!o.lite;
  const base = o.base || 'assets/sprites/';
  const g = canvas.getContext('2d', { alpha: false });
  const cam = CAM.createCamera(o.view || 'tv', o.zoom != null ? o.zoom : 1);
  const vis = new Map();
  const carrierL = createCarrierLabel(); const tagPos = { x: 0, y: 0, pid: null };
  // assistant referees: x along their touchline, smoothed; charcoal kit with lime trim (neutral, not a club colour)
  const ars = AR.map((a, i) => ({ x: a.half === 'R' ? 78 : 27, vx: 0, y: a.y, half: a.half, ph: 0, look: SP.lookFor({ id: 9001 + i * 7 }) }));
  // the referee: keeps a diagonal off the ball (as in 3D, render3d/pitch3d.js updateOfficials), the assistants' strip
  const refo = { x: 47.7, y: 23, vx: 0, vy: 0, ph: 0, look: SP.lookFor({ id: 9031 }), stg: false };
  const REFKIT = SP.refereeKit(o.kits);   // charcoal, or another strip when a team or keeper wears something close to it
  const ball = { x: 52.5, y: 34, z: 0, rot: 0, init: false, trail: [] };
  const stats = { ms: 0, n: 0, avg: 0, p95: [], frames: 0 };
  // adaptive quality: a Retina laptop asks for 4x the pixels. Start under a pixel budget, then step down while frames
  // run long (and back up once if there is plenty of headroom). Level → device-pixel cap, ground row step, stand slices.
  const QL = [{ d: 2, step: 2, n: 40, sm: 'high' }, { d: 1.5, step: 2, n: 30, sm: 'medium' }, { d: 1.25, step: 3, n: 22, sm: 'low' }, { d: 1, step: 3, n: 16, sm: 'low' }, { d: 0.8, step: 4, n: 12, sm: 'low' }];
  let ql = lite ? 2 : 0, qWall = 0, qEma = 0, qN = 0, qSlow = 0, qFast = 0, qUp = 0;
  function adaptQuality() {
    const now = performance.now(), dtw = qWall ? now - qWall : 0; qWall = now;
    if (!dtw || dtw > 250) return;   // first frame, or the tab was hidden
    qEma = qEma ? qEma * 0.9 + dtw * 0.1 : dtw; if (++qN < 40) return;
    if (qEma > 24) { qSlow += dtw; qFast = 0; } else if (qEma < 17.5) { qFast += dtw; qSlow = 0; } else { qSlow = 0; qFast = 0; }
    if (qSlow > 900 && ql < QL.length - 1) { ql++; qSlow = 0; qN = 20; resize(); }
    else if (qFast > 8000 && ql > (lite ? 2 : 0) && qUp < 1) { ql--; qUp++; qFast = 0; qN = 20; resize(); }
  }
  let dpr = 1, W = 800, H = 500, tex = null, texRot = null, ppm = lite ? 9 : 18, goals = { L: null, R: null, meta: null };
  let crowdFar = null, crowdNear = null, boardsTex = null, lastT = 0, destroyed = false;
  const kits = o.kits; const night = o.night !== false; const PAL = stadiumPalette(night);
  SP.setLight(night);
  // soft contact shadow (pre-rendered radial falloff): a flat dark ellipse reads as a sticker under the player
  let SHADOW = null; const mkShadow = () => { const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(128, 48) : document.createElement('canvas'); c.width = 128; c.height = 48; const x = c.getContext('2d'); x.translate(64, 24); x.scale(1, 0.375);
    const gr = x.createRadialGradient(0, 0, 0, 0, 0, 64); gr.addColorStop(0, 'rgba(4,12,8,.62)'); gr.addColorStop(0.45, 'rgba(4,12,8,.42)'); gr.addColorStop(0.8, 'rgba(4,12,8,.12)'); gr.addColorStop(1, 'rgba(4,12,8,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 64, 0, TAU); x.fill(); return c; };
  const softShadow = (cx, cy, rx, ry, ang) => { if (!SHADOW) SHADOW = mkShadow(); if (ang) { g.save(); g.translate(cx, cy); g.rotate(ang); g.drawImage(SHADOW, -rx, -ry, rx * 2, ry * 2); g.restore(); } else g.drawImage(SHADOW, cx - rx, cy - ry, rx * 2, ry * 2); };

  // ---------------- assets ----------------
  // Each part loads on its own: a failure in one (a network hiccup on the sprite atlas, a font) must never leave the
  // match on the plain fallback for 90 minutes. The sprites are retried with back-off; problems are reported in the
  // console and in pr.diag so a user's screenshot of the console tells us what broke.
  const diag = { sprites: 'loading', tries: 0, errors: /** @type {string[]} */ ([]) };
  const fail = (what, e) => { const m = `${what}: ${(e && e.message) || e}`; diag.errors.push(m); console.error('[maç görüntüsü]', m); };
  const step = (what, fn) => { try { return fn(); } catch (e) { fail(what, e); return null; } };
  step('zemin', () => { tex = bakeGround(); }); step('reklam panoları', () => { boardsTex = bakeBoards(); });
  tagFontReady();   // name tags: start loading Instrument Sans (the canvas picks it up on the next frame)
  fontsReady().then(() => { if (!destroyed) step('reklam panoları', () => { boardsTex = bakeBoards(); }); }, () => {});
  async function loadSprites() {
    const hi = !lite;   // desktop: sharp 2x player sheets whenever a player is drawn larger than the 1x frames
    for (let i = 0; !destroyed; i++) {
      diag.tries = i + 1;
      try { await SP.load(base, { hi, lite, budgetMB: lite ? 28 : 32 }); if (!SP.hasCore()) throw new Error('oyuncu sayfası çözülemedi'); diag.sprites = 'ok'; return; }
      catch (e) { fail(`oyuncu çizimleri (deneme ${i + 1})`, e); diag.sprites = 'retrying'; SP.reset(); await new Promise((r) => setTimeout(r, Math.min(5000, 1000 * 2 ** i))); }
    }
    throw new Error('kapatıldı');
  }
  const ready = (async () => {
    (async () => { try { const gm = await (await fetch(base + 'goal.json')).json(); const sfx = lite ? '1x' : '2x';
      const [L, R] = await Promise.all(['L', 'R'].map(s => SP.loadImg(`${base}goal_${s}_${sfx}.png`))); goals = { L, R, meta: gm, scale: lite ? 0.5 : 1 }; } catch (e) { fail('kaleler (çizimle sürüyor)', e); } })();
    if (o.crowd) step('tribünler', () => {
      const c = o.crowd; crowdFar = createCrowd(Object.assign({ base, lite, seed: 3, night }, c, { noAway: true }));   // the far stand is one block: the whole stand carries the choreography
      if (!lite) crowdNear = createCrowd(Object.assign({ base, lite: true, seed: 9, back: true, night }, c, { name: null }));   // away fans sit in the near stand
    });
    await loadSprites();
    // the first-seconds anims are tinted while the intro card shows (see warm()), so play starts without build hitches
  })();
  /** Build the tinted sheets for these players' real looks and both kits. Resolves when done. */
  let warmP = null;
  function warm(players) {
    if (warmP) return warmP;
    warmP = ready.then(() => {
      const looks = SP.looksOf(players), combos = [];
      for (const t of [0, 1]) for (const l of looks) combos.push({ kit: kits[t], gk: false, look: l });
      const gkC = (players || []).filter((q) => q.gk).map((q) => ({ kit: kits[q.side], gk: true, look: SP.lookFor(q) }));
      return SP.prewarm(combos, ['run', 'idle', 'dribble', 'pass', 'tackle']).then(() => SP.prewarm(gkC, ['idle', 'run', 'gk_ready', 'gkcatch', 'gk_hold', 'gkdML', 'gkdMR', 'gkupL', 'gkupR']));
    });
    return warmP;
  }

  function bakeGround() {
    const tw = Math.round((TEX.X1 - TEX.X0) * ppm), th = Math.round((TEX.Y1 - TEX.Y0) * ppm);
    const c = SP.mkCanvas(tw, th), x = c.getContext('2d');
    const P = (wx) => (wx - TEX.X0) * ppm, Q = (wy) => (wy - TEX.Y0) * ppm;
    x.fillStyle = PITCH.runoff; x.fillRect(0, 0, tw, th);
    const img = new Image(); img.src = base + (lite ? 'grass_tile_256.png' : 'grass_tile.png');
    const paintGrass = () => {
      if (img.naturalWidth) { const pat = x.createPattern(img, 'repeat'); const sc = 10.5 * ppm / img.naturalWidth; pat.setTransform(new DOMMatrix().translate(P(0), Q(0)).scale(sc)); x.fillStyle = pat; x.fillRect(P(-3), Q(-3), 111 * ppm, 74 * ppm);
        x.globalCompositeOperation = 'multiply'; x.fillStyle = turfTint(night); x.fillRect(0, 0, tw, th); x.globalCompositeOperation = 'source-over';
        x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(0, 0, tw, Q(-3)); x.fillRect(0, Q(71), tw, th - Q(71)); x.fillRect(0, Q(-3), P(-3), Q(71) - Q(-3)); x.fillRect(P(108), Q(-3), tw - P(108), Q(71) - Q(-3)); }   // runoff 6 % darker
      else { x.fillStyle = night ? PITCH.base : '#276542'; x.fillRect(P(-3), Q(-3), 111 * ppm, 74 * ppm); }
      // mowing: 20 vertical bands of 5.25 m, ±3.5 % luminance
      for (let i = 0; i < 20; i++) { x.fillStyle = i % 2 ? PITCH.stripeB : PITCH.stripeA; x.fillRect(P(i * 5.25), Q(-3), 5.25 * ppm + 0.5, 74 * ppm); }
      if (o.big) for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? 'rgba(0,0,0,.015)' : 'rgba(255,255,255,.015)'; x.fillRect(P(0), Q(i * 5.23), 105 * ppm, 5.23 * ppm); }
      // wear: goalmouths, penalty spots, centre circle (tones of dry turf)
      const wear = (wx, wy, rx, ry, a) => { const gr = x.createRadialGradient(P(wx), Q(wy), 0, P(wx), Q(wy), rx * ppm); gr.addColorStop(0, `rgba(118,96,54,${a})`); gr.addColorStop(1, 'rgba(118,96,54,0)'); x.save(); x.translate(P(wx), Q(wy)); x.scale(1, ry / rx); x.translate(-P(wx), -Q(wy)); x.fillStyle = gr; x.beginPath(); x.arc(P(wx), Q(wy), rx * ppm, 0, TAU); x.fill(); x.restore(); };
      wear(2.2, 34, 5, 2.6, 0.26); wear(102.8, 34, 5, 2.6, 0.26); wear(11, 34, 2.2, 1.6, 0.16); wear(94, 34, 2.2, 1.6, 0.16); wear(52.5, 34, 6, 6, 0.08);
      wear(30, 34, 14, 20, 0.04); wear(75, 34, 14, 20, 0.04);
      // fine noise (break CG flatness)
      const n = SP.mkCanvas(128, 128), nx = n.getContext('2d'), id = nx.createImageData(128, 128); for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 10; } nx.putImageData(id, 0, 0);
      x.fillStyle = x.createPattern(n, 'repeat'); x.fillRect(0, 0, tw, th);
      texRot = null;
    };
    paintGrass(); img.onload = paintGrass;
    return c;
  }
  function rotTex() { if (texRot) return texRot; const c = SP.mkCanvas(tex.height, tex.width), x = c.getContext('2d'); x.setTransform(0, 1, 1, 0, 0, 0); x.drawImage(tex, 0, 0); texRot = c; return c; }
  function bakeBoards() {
    // one long board strip of 8 m panels: ink panels, one in four in çini ink (the game's own boards), the home club's
    // panel in club colours. No real sponsors.
    const pp = 24, L = 120, c = SP.mkCanvas(L * pp, Math.round(0.9 * pp)), x = c.getContext('2d');
    x.fillStyle = PITCH.board; x.fillRect(0, 0, c.width, c.height);
    boardFont(x, Math.round(pp * 0.46)); x.textBaseline = 'middle'; x.textAlign = 'center';
    for (const P0 of boardPanels(o.city, o.crowd && o.crowd.name, kits[0])) { const px = P0.i * 8 * pp;
      if (P0.face) { x.fillStyle = P0.face; x.fillRect(px, 0, 8 * pp, c.height); }
      x.fillStyle = 'rgba(233,240,238,.05)'; x.fillRect(px, 0, 1, c.height);
      if (P0.text) { x.fillStyle = P0.ink; x.fillText(P0.text, px + 4 * pp, c.height / 2 + 1, 7.4 * pp); } }
    x.fillStyle = 'rgba(233,240,238,.10)'; x.fillRect(0, 0, c.width, 1);
    return c;
  }

  // ---------------- sizing ----------------
  function resize() {
    const r = canvas.getBoundingClientRect(); W = Math.max(200, Math.round(r.width)); H = Math.max(140, Math.round(r.height));
    const budget = lite ? 1.6e6 : 3.4e6;   // device pixels we start from; adaptQuality() trims further when frames run long
    dpr = Math.min(QL[ql].d, window.devicePixelRatio || 1, Math.max(0.8, Math.sqrt(budget / (W * H))));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); CAM.resize(cam, W, H);
  }
  resize();

  // ---------------- drawing helpers ----------------
  const P = (x, y, z) => CAM.project(cam, x, y, z || 0);
  function poly(pts, close) { let first = true; for (const p of pts) { const q = P(p[0], p[1], p[2]); if (!q) { first = true; continue; } if (first) { g.moveTo(q[0], q[1]); first = false; } else g.lineTo(q[0], q[1]); } if (close) g.closePath(); }
  function arcPts(cx, cy, r, a0, a1, n) { const o2 = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o2.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return o2; }
  const LINES = (() => {
    const L = [];
    L.push([[0, 0], [105, 0], [105, 68], [0, 68], [0, 0]]); L.push([[52.5, 0], [52.5, 68]]); L.push(arcPts(52.5, 34, 9.15, 0, TAU, 56));
    for (const s of [0, 1]) { const x0 = s ? 105 : 0, d = s ? -1 : 1;
      L.push([[x0, 13.84], [x0 + d * 16.5, 13.84], [x0 + d * 16.5, 54.16], [x0, 54.16]]); L.push([[x0, 24.84], [x0 + d * 5.5, 24.84], [x0 + d * 5.5, 43.16], [x0, 43.16]]);
      const a = Math.acos(5.5 / 9.15); L.push(s ? arcPts(94, 34, 9.15, Math.PI - a, Math.PI + a, 18) : arcPts(11, 34, 9.15, -a, a, 18)); }
    for (const [cx, cy, a0] of [[0, 0, 0], [105, 0, Math.PI / 2], [105, 68, Math.PI], [0, 68, -Math.PI / 2]]) L.push(arcPts(cx, cy, 1, a0, a0 + Math.PI / 2, 6));
    return L;
  })();
  function drawLines() {
    g.lineJoin = 'round'; g.lineCap = 'butt';
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? PITCH.line : PITCH.lineSoft;
      for (const L of LINES) { const m = L[Math.floor(L.length / 2)]; const q = P(m[0], m[1]); if (!q) continue; g.lineWidth = Math.max(pass ? 1 : 1.6, q[2] * (pass ? 0.11 : 0.3)); g.beginPath(); poly(L, false); g.stroke(); }
    }
    g.fillStyle = PITCH.line; for (const [x, y] of [[52.5, 34], [11, 34], [94, 34]]) { const q = P(x, y); if (!q) continue; g.beginPath(); g.ellipse(q[0], q[1], Math.max(1.2, 0.22 * q[2]), Math.max(1, 0.22 * q[2] * (cam.mode === 'top' ? 1 : cam.sin)), 0, 0, TAU); g.fill(); }
  }

  // ground: one image in top view; exact perspective by row slicing in the broadcast/replay cameras
  function drawGround() {
    if (!tex) { g.fillStyle = PITCH.base; g.fillRect(0, 0, W, H); return; }
    if (cam.mode === 'top') { const a = P(TEX.X0, TEX.Y0), b = P(TEX.X1, TEX.Y1); g.drawImage(tex, a[0], a[1], b[0] - a[0], b[1] - a[1]); return; }
    const end = cam.mode !== 'tv'; const T = end ? rotTex() : tex;
    const C0 = end ? TEX.Y0 : TEX.X0, C1 = end ? TEX.Y1 : TEX.X1, A0 = end ? TEX.X0 : TEX.Y0, A1 = end ? TEX.X1 : TEX.Y1;
    const Pc = end ? cam.py : cam.px, Rs = end ? cam.R[1] : cam.R[0];
    const hz = Math.max(0, CAM.horizon(cam) + 2); const step = QL[ql].step;
    const aOf = (h) => (cam.mode === 'tv' ? cam.py - h : cam.mode === 'endR' ? cam.px - h : cam.px + h);
    g.save(); if (Rs < 0) { g.translate(W, 0); g.scale(-1, 1); }
    for (let sy = Math.floor(hz); sy < H; sy += step) {
      const r0 = CAM.groundRow(cam, sy), r1 = CAM.groundRow(cam, sy + step); if (!r0 || !r1) continue;
      const a0 = aOf(r0.h), a1 = aOf(r1.h); const amin = Math.min(a0, a1), amax = Math.max(a0, a1); if (amax < A0 || amin > A1) continue;
      const s = r0.s; // px per metre on this row
      // screen x ↔ cross-axis world value c:  sx = cx0 + Rs·(c − Pc)·s
      const e0 = Pc + (0 - cam.cx0) / (Rs * s), e1 = Pc + (W - cam.cx0) / (Rs * s);
      const lo = Math.max(C0, Math.min(e0, e1)), hi = Math.min(C1, Math.max(e0, e1)); if (hi <= lo) continue;
      const srcX = (lo - C0) * ppm, srcW = (hi - lo) * ppm, srcY = (Math.max(A0, amin) - A0) * ppm, srcH = Math.max(0.6, (Math.min(A1, amax) - Math.max(A0, amin)) * ppm);
      // in the mirrored context (Rs < 0) x' = W − x, so the texture's first column lands at W − cx0 + (lo − Pc)·s
      const destX = Rs > 0 ? cam.cx0 + (lo - Pc) * s : W - cam.cx0 + (lo - Pc) * s;
      g.drawImage(T, srcX, srcY, srcW, srcH, destX, sy, (hi - lo) * s, step + 0.6);
    }
    g.restore();
  }

  // stands: far side plane (tv), end plane (replay cams), flat strips (top)
  let roofY = null;   // screen y of the highest roof edge drawn this frame (masts are clipped above it)
  function drawStands(t) {
    roofY = null;
    // sky behind everything (broadcast views): the end stands and masts rise into it beside the main roof
    if (cam.mode === 'top') { g.fillStyle = PAL.bg; g.fillRect(0, 0, W, H); }
    else { if (!skyG || skyH !== H) { skyH = H; skyG = g.createLinearGradient(0, 0, 0, H * 0.5); skyG.addColorStop(0, PAL.sky[0]); skyG.addColorStop(1, PAL.sky[1]); } g.fillStyle = skyG; g.fillRect(0, 0, W, H); }
    const cv = crowdFar && crowdFar.frame(t, -14);
    if (cam.mode === 'top') {
      const fy = STAND.far.y; const a = P(-14, fy - 13), b = P(119, fy);
      g.fillStyle = PAL.soffit; g.fillRect(a[0], a[1] - 12 * cam.k, b[0] - a[0], 12 * cam.k);
      if (cv) g.drawImage(cv, a[0], a[1], b[0] - a[0], b[1] - a[1]);
      const nv = crowdNear && crowdNear.frame(t, -14); const c = P(-14, STAND.nearY), d = P(119, STAND.nearY + 13);
      g.fillStyle = PAL.soffit; g.fillRect(c[0], c[1], d[0] - c[0], d[1] - c[1] + 40);
      if (nv) g.drawImage(nv, c[0], c[1], d[0] - c[0], d[1] - c[1]);
      // end stands: the same terraces turned to face the pitch
      if (cv) for (const s of [0, 1]) { const x0 = s ? 109.5 : -4.5; const p0 = P(x0, -6), p1 = P(x0 + (s ? 13 : -13), 74);
        g.save(); g.translate((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2); g.rotate(s ? -Math.PI / 2 : Math.PI / 2);
        const len = Math.abs(p1[1] - p0[1]), dep = Math.abs(p1[0] - p0[0]); const srcW = cv.width * 80 / 133;
        g.drawImage(cv, s ? cv.width - srcW : 0, 0, srcW, cv.height, -len / 2, -dep / 2, len, dep); g.restore(); }
      return;
    }
    if (!cv) return;
    if (cam.mode === 'tv') {
      // end stands first (behind the goals), only when the camera looks toward that end
      const sw = cv.width * 84 / 133, sx = (cv.width - sw) / 2;
      const ce = crowdFar.endFrame ? crowdFar.endFrame() : cv;
      for (const e of [1, -1]) { if (e > 0 ? cam.x <= 62 : cam.x >= 43) continue;
        if (o.big) {
          // big grounds: an upper tier set back above the lower one (ordinary crowd), the lower tier carries the mosaic
          const D = STAND.far.depth, Hs = STAND.far.rise;
          endStand(cv, e, cv.width * (e > 0 ? 0.52 : 0.06), cv.width * 0.42, { D: D * 0.62, Hs: Hs * 0.62, z0: 1 + Hs + 2.2, back: D + 1.5 });
          endStand(ce, e, sx, sw, { D, Hs, z0: 1, back: 0, fascia: true });
        } else endStand(ce, e, sx, sw);
      }
      if (o.big) {
        // a second tier for big grounds: set back and above the lower one, with the roof on top; during a choreography
        // it carries the end-stand mosaic, so the two tiers show different pictures
        const D = STAND.far.depth, Hs = STAND.far.rise, up = crowdFar.endFrame ? crowdFar.endFrame() : cv;
        standPlane(up, 'y', STAND.far.y - D - 1.5, -1, -14, 119, up === cv ? cv.width * 0.31 : 0, up === cv ? cv.width * 0.69 : cv.width, { D: D * 0.62, Hs: Hs * 0.62, z0: 1 + Hs + 2.2 });
        standPlane(cv, 'y', STAND.far.y, -1, -14, 119, 0, cv.width, { D, Hs, z0: 1, noRoof: true });
      } else standPlane(cv, 'y', STAND.far.y, -1, -14, 119, 0, cv.width);
    }
    else { const s = cam.mode === 'endR' ? -1 : 1; const x0 = s < 0 ? -6 : 111; const ce = crowdFar.endFrame ? crowdFar.endFrame() : cv; const sw = ce.width * 92 / 133;
      if (o.big) {
        const D = STAND.far.depth, Hs = STAND.far.rise;
        standPlane(cv, 'x', x0 + s * (D + 1.5), s, -12, 80, cv.width * 0.12, cv.width * 0.76, { D: D * 0.62, Hs: Hs * 0.62, z0: 1 + Hs + 2.2 });
        standPlane(ce, 'x', x0, s, -12, 80, (ce.width - sw) / 2, sw, { D, Hs, z0: 1, noRoof: true });
      } else standPlane(ce, 'x', x0, s, -12, 80, (ce.width - sw) / 2, sw); }
    drawMasts();
  }
  /**
   * Floodlight masts at the four corners of the ground: a lattice pole and a tilted bank of lamps, lit at night.
   * Drawn after the stands and clipped above the roof line, so only the part that rises over the roof shows.
   */
  const MASTS = o.big ? [[-28, -50], [133, -50], [-28, 118], [133, 118]] : [[-22, -38], [127, -38], [-22, 106], [127, 106]], MAST_H = o.big ? 66 : 54;
  function drawMasts() {
    if (roofY == null || roofY <= 0) return;
    g.save(); g.beginPath(); g.rect(0, 0, W, roofY + 1); g.clip();
    for (const [mx, my] of MASTS) {
      // only masts in front of the camera (behind it they would project wrongly)
      const base = P(mx, my, 20), top = P(mx, my, MAST_H); if (!base || !top) continue;
      if (cam.mode === 'tv' && my > 68) continue; if (cam.mode === 'endR' && mx > 105) continue; if (cam.mode === 'endL' && mx < 0) continue;
      const k = top[2]; const w = Math.max(1.2, k * 0.55);
      g.strokeStyle = PAL.girder; g.lineWidth = w; g.beginPath(); g.moveTo(base[0], base[1]); g.lineTo(top[0], top[1]); g.stroke();
      // lattice: short cross ties up the pole
      g.lineWidth = Math.max(0.6, w * 0.35); g.beginPath(); for (let z = 24; z < MAST_H - 2; z += 4) { const a = P(mx, my, z), b = P(mx, my, z + 4); if (a && b) { g.moveTo(a[0] - w, a[1]); g.lineTo(b[0] + w, b[1]); } } g.stroke();
      // headframe: a lamp bank facing the centre spot, 4×3 lamps
      const fx = 52.5 - mx, fy = 34 - my, fl = Math.hypot(fx, fy) || 1, px = -fy / fl, py = fx / fl, hw = 5.2, hh = 3.2;
      const C = (u, v) => P(mx + px * hw * u, my + py * hw * u, MAST_H + hh * v);
      const q = [C(-1, 0), C(1, 0), C(1, 1), C(-1, 1)]; if (q.some((x) => !x)) continue;
      g.fillStyle = PAL.fascia; g.beginPath(); g.moveTo(q[0][0], q[0][1]); for (const x of q.slice(1)) g.lineTo(x[0], x[1]); g.closePath(); g.fill();
      if (night) { const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, R = Math.max(40, k * 26); const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R); gr.addColorStop(0, PAL.glow); gr.addColorStop(0.35, 'rgba(207,231,224,.10)'); gr.addColorStop(1, 'rgba(207,231,224,0)'); g.fillStyle = gr; g.fillRect(cx - R, cy - R, R * 2, R * 2); }
      g.fillStyle = PAL.flood; const ls = Math.max(1, k * 0.7);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const l = C(-0.75 + i * 0.5, 0.2 + j * 0.3); if (l) g.fillRect(l[0] - ls / 2, l[1] - ls / 2, ls, ls); }
    }
    g.restore();
  }
  /**
   * End stand behind a goal in the broadcast view: the crowd texture mapped onto the inclined quad with affine
   * triangles (perspective is approximated per cell, 6×5 cells, so there is no visible warping).
   * @param {HTMLCanvasElement} cv @param {number} s +1 right end, −1 left end
   */
  function endStand(cv, s, sx, sw, geo) {
    const D = geo ? geo.D : STAND.far.depth, Hs = geo ? geo.Hs : STAND.far.rise, z0 = geo ? geo.z0 : 1, x0 = (s > 0 ? 110 : -5) + s * (geo ? geo.back : 0), y0 = -8, y1 = 76;
    const pt = (u, v) => P(x0 + s * D * v, y1 + (y0 - y1) * u, z0 + Hs * v);
    const NU = lite ? 4 : 6, NV = lite ? 3 : 5, th = cv.height;
    // concrete backing so the gaps between cells never show the void
    const c00 = pt(0, 0), c10 = pt(1, 0), c11 = pt(1, 1), c01 = pt(0, 1);
    if (!c00 || !c10 || !c11 || !c01) return;
    g.fillStyle = PAL.shadow; g.beginPath(); g.moveTo(c00[0], c00[1]); g.lineTo(c10[0], c10[1]); g.lineTo(c11[0], c11[1]); g.lineTo(c01[0], c01[1]); g.closePath(); g.fill();
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const u0 = i / NU, u1 = (i + 1) / NU, v0 = j / NV, v1 = (j + 1) / NV;
      const a = pt(u0, v0), b = pt(u1, v0), c = pt(u1, v1), d = pt(u0, v1); if (!a || !b || !c || !d) continue;
      const tx0 = sx + sw * u0, tx1 = sx + sw * u1, ty0 = th * (1 - v0), ty1 = th * (1 - v1);
      tri(cv, a, b, c, tx0, ty0, tx1, ty0, tx1, ty1); tri(cv, a, c, d, tx0, ty0, tx1, ty1, tx0, ty1);
    }
    if (geo && geo.fascia) { tierFascia('x', x0 + s * D, z0 + Hs, y1, y0); return; }
    // its own roof: a slab rising over the back of the stand, fascia edge toward the pitch
    { const r0 = P(x0 + s * (D + 1), y1, z0 + Hs + 4.5), r1 = P(x0 + s * (D + 1), y0, z0 + Hs + 4.5), t0 = pt(0, 1), t1 = pt(1, 1);
      if (r0 && r1 && t0 && t1) { g.fillStyle = PAL.soffit; g.beginPath(); g.moveTo(t0[0], t0[1]); g.lineTo(t1[0], t1[1]); g.lineTo(r1[0], r1[1]); g.lineTo(r0[0], r0[1]); g.closePath(); g.fill();
        g.strokeStyle = PAL.girder; g.lineWidth = 1; g.beginPath(); for (let i = 1; i < 8; i++) { const a = P(x0 + s * D, y1 + (y0 - y1) * i / 8, z0 + Hs), b = P(x0 + s * (D + 1), y1 + (y0 - y1) * i / 8, z0 + Hs + 4.5); if (a && b) { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } } g.stroke();
        roofY = roofY == null ? Math.min(r0[1], r1[1]) : Math.min(roofY, r0[1], r1[1]); } }
    const top0 = pt(0, 1), top1 = pt(1, 1); if (top0 && top1) { g.strokeStyle = PAL.fascia; g.lineWidth = Math.max(2, top0[2] * 0.6); g.beginPath(); g.moveTo(top0[0], top0[1]); g.lineTo(top1[0], top1[1]); g.stroke(); }
  }
  /** Draw a textured triangle (affine). Screen points a,b,c ↔ texture (u,v) pairs. */
  function tri(img, a, b, c, u0, v0, u1, v1, u2, v2) {
    const den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (Math.abs(den) < 1e-6) return;
    const m11 = ((b[0] - a[0]) * (v2 - v0) - (c[0] - a[0]) * (v1 - v0)) / den, m12 = ((b[1] - a[1]) * (v2 - v0) - (c[1] - a[1]) * (v1 - v0)) / den;
    const m21 = ((c[0] - a[0]) * (u1 - u0) - (b[0] - a[0]) * (u2 - u0)) / den, m22 = ((c[1] - a[1]) * (u1 - u0) - (b[1] - a[1]) * (u2 - u0)) / den;
    const dx = a[0] - m11 * u0 - m21 * v0, dy = a[1] - m12 * u0 - m22 * v0;
    // expand the clip triangle by ~0.6 px so neighbouring cells overlap (no seams)
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3; const ex = (p) => { const vx = p[0] - cx, vy = p[1] - cy, l = Math.hypot(vx, vy) || 1; return [p[0] + vx / l * 0.6, p[1] + vy / l * 0.6]; };
    const A = ex(a), B = ex(b), C = ex(c);
    g.save(); g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.closePath(); g.clip();
    g.transform(m11, m12, m21, m22, dx, dy);
    const ux = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 1), uy = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - 1);
    const uw = Math.min(img.width - ux, Math.ceil(Math.max(u0, u1, u2)) + 1 - ux), uh = Math.min(img.height - uy, Math.ceil(Math.max(v0, v1, v2)) + 1 - uy);
    if (uw > 0 && uh > 0) g.drawImage(img, ux, uy, uw, uh, ux, uy, uw, uh); g.restore();
  }
  /**
   * Map the crowd canvas onto an inclined stand plane rising away from the pitch.
   * axis 'y': plane at y = a0 + dir*depth*v (tv far stand); 'x': end stand. Cross range c0..c1 metres ↔ texture sx..sx+sw.
   */
  function standPlane(cv, axis, a0, dir, c0, c1, sx, sw, geo) {
    const N = Math.min(lite ? 18 : 40, QL[ql].n), D = geo ? geo.D : STAND.far.depth, Hs = geo ? geo.Hs : STAND.far.rise; const z0 = geo ? geo.z0 : 1.0;
    let prev = null;
    // roof/backdrop line first
    for (let i = 0; i <= N; i++) {
      const v = i / N; const a = a0 + dir * D * v, z = z0 + Hs * v; const mid = (c0 + c1) / 2;
      const q = axis === 'y' ? P(mid, a, z) : P(a, mid, z); if (!q) continue;
      const qa = axis === 'y' ? P(c0, a, z) : P(a, c0, z), qb = axis === 'y' ? P(c1, a, z) : P(a, c1, z); if (!qa || !qb) continue;
      if (prev) {
        const yTop = q[1], yBot = prev.y; if (yBot - yTop > 0.2) {
          const ty0 = cv.height * (1 - v), ty1 = cv.height * (1 - prev.v);
          const xl = Math.min(qa[0], qb[0]), xr = Math.max(qa[0], qb[0]); const flip = qa[0] > qb[0];
          if (flip) { g.save(); g.translate(xl + xr, 0); g.scale(-1, 1); }
          g.drawImage(cv, sx, ty0, sw, Math.max(0.5, ty1 - ty0), xl, yTop, xr - xl, yBot - yTop + 0.7);
          if (flip) g.restore();
        }
      }
      prev = { y: q[1], v };
    }
    // roof: sky, soffit with girders, fascia with floodlight panels (glow at night only)
    if (geo && geo.noRoof) { tierFascia(axis, a0 + dir * D, z0 + Hs, c0, c1); return; }
    const top = axis === 'y' ? P(52.5, a0 + dir * D, z0 + Hs) : P(a0 + dir * D, 34, z0 + Hs);
    if (top && top[1] > 0) drawRoof(top[1], top[2], (cc) => (axis === 'y' ? P(cc, a0 + dir * D, z0 + Hs + 0.6) : P(a0 + dir * D, cc, z0 + Hs + 0.6)), c0, c1);
  }
  /** the band between two tiers: a dark fascia with a thin club-colour line (big grounds only) */
  function tierFascia(axis, a, z, c0, c1) {
    const q0 = axis === 'y' ? P(c0, a, z) : P(a, c0, z), q1 = axis === 'y' ? P(c1, a, z) : P(a, c1, z), r0 = axis === 'y' ? P(c0, a, z + 1.6) : P(a, c0, z + 1.6), r1 = axis === 'y' ? P(c1, a, z + 1.6) : P(a, c1, z + 1.6);
    if (!q0 || !q1 || !r0 || !r1) return;
    g.fillStyle = PAL.fascia; g.beginPath(); g.moveTo(q0[0], q0[1]); g.lineTo(q1[0], q1[1]); g.lineTo(r1[0], r1[1]); g.lineTo(r0[0], r0[1]); g.closePath(); g.fill();
    g.strokeStyle = kits[0].main; g.lineWidth = Math.max(1, q0[2] * 0.12); g.beginPath(); g.moveTo((q0[0] + r0[0]) / 2, (q0[1] + r0[1]) / 2); g.lineTo((q1[0] + r1[0]) / 2, (q1[1] + r1[1]) / 2); g.stroke();
  }
  let skyG = null, skyH = -1;
  function drawRoof(yTop, k, at, c0, c1) {
    const rh = Math.max(14, k * 5), fh = Math.max(4, k * 0.9), yR = yTop - rh; roofY = roofY == null ? yR : Math.min(roofY, yR);
    // the roof spans the stand's own length: past its ends the sky (and an end stand) shows
    const e0 = at(c0), e1 = at(c1); let xl = 0, xr = W;
    if (e0 && e1) { xl = Math.max(0, Math.min(e0[0], e1[0]) - k * 2); xr = Math.min(W, Math.max(e0[0], e1[0]) + k * 2); }
    if (yR > 0) { g.fillStyle = skyG || PAL.sky[0]; g.fillRect(xl, 0, xr - xl, yR); }
    g.fillStyle = PAL.soffit; g.fillRect(xl, Math.max(0, yR), xr - xl, yTop - Math.max(0, yR));
    // girders: trusses across the soffit, converging slightly with the perspective
    g.strokeStyle = PAL.girder; g.lineWidth = Math.max(1, k * 0.18); g.beginPath();
    for (let i = 0; i <= 24; i++) { const q = at(c0 + (c1 - c0) * i / 24); if (!q) continue; g.moveTo(q[0], yTop - fh); g.lineTo(q[0] + (q[0] - W / 2) * 0.08, yR); }
    g.moveTo(xl, yR + (rh - fh) * 0.5); g.lineTo(xr, yR + (rh - fh) * 0.5); g.stroke();
    g.fillStyle = PAL.fascia; g.fillRect(xl, yTop - fh, xr - xl, fh); g.fillStyle = PAL.fasciaEdge; g.fillRect(xl, yTop - fh, xr - xl, 2);
    const n = lite ? 4 : 6; const pw = Math.max(10, k * 2.6), ph = Math.max(3, k * 0.55);
    for (let i = 0; i < n; i++) { const q = at(c0 + (c1 - c0) * (i + 0.5) / n); if (!q) continue; const cx = q[0], cy = yTop - fh - ph * 0.6;
      if (night) { const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 190); gr.addColorStop(0, PAL.glow); gr.addColorStop(0.3, 'rgba(207,231,224,.12)'); gr.addColorStop(1, 'rgba(207,231,224,0)'); g.fillStyle = gr; g.fillRect(cx - 190, cy - 190, 380, 380); }
      g.fillStyle = PAL.flood; g.fillRect(cx - pw / 2, cy - ph / 2, pw, ph); }
  }
  function drawBoards() {
    if (!boardsTex) return;
    const bh = 0.9;
    const seg = (x0, y0, x1, y1, flipText) => { // vertical board between two ground points
      const a = P(x0, y0, 0), b = P(x1, y1, 0), c = P(x0, y0, bh), d = P(x1, y1, bh); if (!a || !b || !c || !d) return;
      if (cam.mode === 'top') { g.fillStyle = PITCH.board; const x = Math.min(a[0], b[0]), w = Math.abs(b[0] - a[0]) || cam.k * 1.2, y = Math.min(c[1], a[1]), hh = Math.abs(a[1] - c[1]) || cam.k;
        g.drawImage(boardsTex, 0, 0, boardsTex.width * Math.min(1, Math.hypot(x1 - x0, y1 - y0) / 120), boardsTex.height, x, y, Math.max(w, 2), Math.max(hh, cam.k * 1.1)); return; }
      g.save(); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(d[0], d[1]); g.lineTo(c[0], c[1]); g.closePath(); g.fillStyle = PITCH.board; g.fill(); g.clip();
      const len = Math.hypot(x1 - x0, y1 - y0); const sw = boardsTex.width * Math.min(1, len / 120);
      g.drawImage(boardsTex, 0, 0, sw, boardsTex.height, Math.min(c[0], d[0]), Math.min(c[1], d[1]), Math.abs(d[0] - c[0]), Math.abs(a[1] - c[1]) + 1); g.restore();
    };
    if (cam.mode === 'top') { seg(-3, -4.6, 108, -4.6); seg(-3, 72.6, 108, 72.6); return; }
    if (cam.mode === 'tv') { seg(-3, -4.2, 108, -4.2); seg(-4.2, -4.2, -4.2, 72); seg(109.2, -4.2, 109.2, 72); }
    else if (cam.mode === 'endR') { seg(-4.2, -6, -4.2, 74); seg(-4, -4.2, 108, -4.2); seg(-4, 72.2, 108, 72.2); }
    else { seg(109.2, -6, 109.2, 74); seg(-3, -4.2, 109, -4.2); seg(-3, 72.2, 109, 72.2); }
  }

  // ---------------- goals ----------------
  function netDisp(net, t, gy, gz) {
    if (!net) return 0; const age = t - net.t0; if (age < 0 || age > 2.2) return 0;
    const d2 = ((gy - net.y) / 1.6) ** 2 + ((gz - net.z) / 1.1) ** 2; return net.amp * Math.exp(-d2) * Math.exp(-age * 2.2) * Math.cos(age * 13) * (age < 0.12 ? age / 0.12 : 1);
  }
  function drawGoalTop(side, net, t) {
    const im = side ? goals.R : goals.L, m = goals.meta && goals.meta[side ? 'R' : 'L']; if (!im || !m) return drawGoal3d(side, net, t);
    const s = cam.k / (goals.meta.ppm2x / 2) * (goals.scale === 0.5 ? 2 : 1); const sc = goals.scale || 1;
    const ax = m.anchor2x[0] * sc, ay = m.anchor2x[1] * sc; const gx = side ? 105 : 0; const q = P(gx, 34); const ox = q[0] - ax * s, oy = q[1] - ay * s;
    const age = net ? t - net.t0 : 99;
    if (age > 2.2) { g.drawImage(im, ox, oy, im.width * s, im.height * s); return; }
    // ripple: rows of the net stretched outward from the goal line, posts/frame left static
    const lineX = ax, netW = side ? im.width - ax : ax; const rows = 48, rh = im.height / rows;
    for (let i = 0; i < rows; i++) {
      const sy = i * rh, wy = 34 + (sy + rh / 2 - ay) / (goals.meta.ppm2x / 2) / sc; const d = Math.max(0, netDisp(net, t, wy, 1.0)); const st = 1 + d;
      if (side) g.drawImage(im, lineX, sy, netW, rh, ox + lineX * s, oy + sy * s, netW * s * st, rh * s + 0.5);
      else g.drawImage(im, 0, sy, netW, rh, ox + (lineX - netW * st) * s, oy + sy * s, netW * s * st, rh * s + 0.5);
    }
  }
  function drawGoal3d(side, net, t) {
    const gx = side ? 105 : 0, d = side ? 1 : -1, HW = 3.66, HT = 2.44, DEP = 2.0, TOP = 0.9;
    const bulge = (y, z) => d * netDisp(net, t, y, z);
    // shadow
    g.fillStyle = 'rgba(0,0,0,.16)'; g.beginPath(); poly([[gx, 34 - HW], [gx + d * DEP, 34 - HW], [gx + d * DEP + 0.6, 34 + HW + 0.8], [gx + 0.8, 34 + HW + 0.8]], true); g.fill();
    // net mesh
    g.strokeStyle = PITCH.net; g.lineWidth = 1;
    const back = (u, v) => { const y = 34 - HW + 2 * HW * u, z = HT * (1 - v); const x = gx + d * (TOP + (DEP - TOP) * v) + bulge(y, z) * 1.2; return [x, y, z]; };
    const roof = (u, v) => { const y = 34 - HW + 2 * HW * u; return [gx + d * TOP * v + bulge(y, HT) * 0.4 * v, y, HT - 0.06 * Math.sin(Math.PI * u)]; };
    const NU = lite ? 10 : 18, NV = 6;
    g.beginPath();
    for (let i = 0; i <= NU; i++) { const L = []; for (let j = 0; j <= NV; j++) L.push(back(i / NU, j / NV)); poly(L); const R2 = []; for (let j = 0; j <= 3; j++) R2.push(roof(i / NU, j / 3)); poly(R2); }
    for (let j = 0; j <= NV; j++) { const L = []; for (let i = 0; i <= NU; i++) L.push(back(i / NU, j / NV)); poly(L); }
    for (const sy of [34 - HW, 34 + HW]) for (let j = 0; j <= 4; j++) { const z = HT * j / 4; const dep = z > HT - 0.01 ? TOP : TOP + (DEP - TOP) * (1 - z / HT); poly([[gx, sy, z], [gx + d * dep, sy, z]]); }
    g.stroke();
    // frame
    const q = P(gx, 34, HT); const lw = Math.max(1.5, (q ? q[2] : 10) * 0.12);
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = lw; g.beginPath(); poly([[gx + 0.15, 34 - HW + 0.2, 0], [gx + 0.15, 34 - HW + 0.2, HT - 0.1]]); g.stroke();
    g.strokeStyle = PITCH.post; g.lineWidth = lw; g.lineCap = 'round';
    g.beginPath(); poly([[gx, 34 - HW, 0], [gx, 34 - HW, HT], [gx, 34 + HW, HT], [gx, 34 + HW, 0]]); g.stroke(); g.lineCap = 'butt';
  }

  // ---------------- players ----------------
  function hm() { const z = cam.zf; return cam.mode === 'top' ? 4.3 / Math.pow(z, 0.42) : 2.9 / Math.pow(z, 0.25); }
  const hasAnim = (a) => !!SP.anims()[a];
  function shortest(a, b) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

  /**
   * Resolve pose for a sampled player. Returns everything needed to draw and to place the ball.
   */
  function pose(q, view, dt, info) {
    let v = vis.get(q.id); const t = view.t;
    if (!v || view.jumped) { v = v || {}; Object.assign(v, { ang: Math.atan2(q.vy || 0, (q.vx || 0) || (q.side ? -1 : 1)), ph: Math.random() * TAU, odo: q.odo, run: false, key: '', prev: null, fade: 0, idleOff: Math.random() * 3 }); vis.set(q.id, v); }
    const sp = Math.hypot(q.vx, q.vy);
    if (v.run ? sp < 0.55 : sp > 1.0) v.run = !v.run;
    const dOdo = q.odo - v.odo; v.odo = q.odo;
    const cyc = Math.min(3.5, Math.max(1.7, (1.55 + sp * 0.21) * ((info.look && info.look.tall) || 1)));
    if (Math.abs(dOdo) < 3) v.ph += dOdo / cyc * TAU;
    const clip = view.track ? view.track.query(q.id, t) : null;
    const owner = view.owner === q.id;
    let anim, phase, face = null, oneShot = false;
    if (clip && (!clip.soft || sp < 2.4)) {
      anim = spriteAnim(clip, hasAnim); phase = spritePhase(clip); face = clip.face; oneShot = true;
      if (!hasAnim(anim)) anim = anim === 'gk_hold' ? 'idle' : /^gk/.test(anim) ? 'gkcatch' : 'idle';
    } else if (v.run) { anim = owner ? 'dribble' : 'run'; phase = v.ph; }
    else if (info.gk && (view.gkAlert === q.side || Math.hypot(view.ball.x - q.x, view.ball.y - q.y) < 26)) { anim = SP.anims().gk_ready ? 'gk_ready' : 'idle'; phase = sp > 0.25 ? 0.75 : 0.1; }
    else { anim = 'idle'; phase = t * 1.4 + v.idleOff; }
    // keeper with the ball in his hands (claim, pick-up, smother) and no other clip running: clutch it to the chest, never the open-armed ready stance
    if (view.holder === q.id && info.gk && sp < 2.4 && (!oneShot || anim === 'gk_hold')) { anim = hasAnim('gk_hold') ? 'gk_hold' : 'idle'; phase = 0.2; oneShot = true; face = [52.5 - q.x, (34 - q.y) * 0.5]; }   // ball clasped to the chest, facing the pitch
    // throw-in taker waiting on the line: ball held up behind the head in both hands, facing into the pitch
    const trs = view.s && view.s.frame && view.s.frame.restart;
    if (!oneShot && sp < 0.8 && trs && /^thr/.test(String(trs.kind || '')) && trs.taker != null && (trs.taker.id ?? trs.taker) === q.id && Math.hypot(view.ball.x - q.x, view.ball.y - q.y) < 2.5 && hasAnim('throwin')) {
      anim = 'throwin'; phase = 0.22; oneShot = true; face = [0, q.y < 34 ? 1 : -1];
    }
    // facing (world space), smoothed through intermediate directions
    let fx, fy;
    if (face && (face[0] || face[1])) { fx = face[0]; fy = face[1]; }
    else if (sp > 0.6) { fx = q.vx; fy = q.vy; }
    else { fx = view.ball.x - q.x; fy = view.ball.y - q.y; if (Math.hypot(fx, fy) < 0.3) { fx = Math.cos(v.ang); fy = Math.sin(v.ang); } }
    const ta = Math.atan2(fy, fx); const rate = oneShot ? 16 : sp > 4 ? 6 : 9;
    const da = shortest(v.ang, ta); v.ang += Math.sign(da) * Math.min(Math.abs(da), rate * dt);
    if (view.jumped) v.ang = ta;
    // cross-fade between different animations
    const key = fadeKey(anim, oneShot, clip);
    if (key !== v.key) { if (v.key && v.last) { v.prev = v.last; v.fade = 0.09; } v.key = key; }
    if (v.fade > 0) v.fade -= dt;
    // keeper dives: drawn position travels along the goal line (blends back to the engine position as he gets up); set hop
    let px = q.x, py = q.y; const w = clip && clip.at ? clip.w : 0;
    if (w > 0) { let ay = clip.at[1];
      // the sprite is drawn larger than life and its stretched arm reads in screen pixels, while the goal line runs into
      // the depth of a broadcast camera (foreshortened): place the body so that the drawn glove meets the ball
      if (clip.rch && clip.lat && clip.tgt != null && clip.y0 != null) { const ly = clip.lat[1]; const a0 = P(clip.at[0], clip.tgt, 0), a1 = P(clip.at[0], clip.tgt - ly, 0);
        if (a0 && a1) { const dpx = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1; const reachW = Math.min(3.6, clip.rch / 1.85 * hm() * a0[2] / dpx);
          const want = clip.tgt - ly * reachW; const lo = Math.min(clip.y0, clip.tgt), hi = Math.max(clip.y0, clip.tgt);
          const full = Math.max(lo, Math.min(hi, want)); const base = clip.tgt - ly * clip.rch;   // the engine's own pelvis target at the contact
          if (Math.abs(base - clip.y0) > 0.05) ay = clip.y0 + (clip.at[1] - clip.y0) * Math.max(0, Math.min(1.6, (full - clip.y0) / (base - clip.y0))); } }
      px += (clip.at[0] - q.x) * w; py += (ay - q.y) * w; }
    return { v, anim, phase, owner, sp, px, py, lift: (clip && clip.lift) || 0, lying: !!(clip && clip.lying), lat: clip && clip.lat, cdt: clip && clip.cdt != null ? clip.cdt : null };
  }
  /** Extra body motion for a drawn pose (screen px / radians), or null. Pure apart from reading ps. */
  function bodyMotion(ps, hpx, dx) {
    const side = dx < -0.15 ? -1 : dx > 0.15 ? 1 : 0; const a = ps.anim;
    if (a === 'run' || a === 'dribble') {
      const k = Math.min(1, Math.max(0, (ps.sp - 3.2) / 4.5));   // jog → full sprint
      const bob = hpx * (0.006 + 0.012 * k) * Math.abs(Math.sin(ps.phase));
      return { x: 0, y: bob, r: side * 0.06 * k };   // the baked sprint already leans; this adds the push of top speed
    }
    if (a === 'shot' || a === 'pass') {
      const u = Math.min(1, Math.max(0, ps.phase || 0)); const big = a === 'shot' ? 1 : 0.5;
      // weight back on the plant (u < 0.5), snap through the ball at the contact (~0.55), land on the kicking foot
      const lean = u < 0.5 ? -0.07 * Math.sin(u / 0.5 * Math.PI / 2) : -0.07 + 0.19 * Math.sin(Math.min(1, (u - 0.5) / 0.3) * Math.PI / 2) - 0.06 * Math.max(0, (u - 0.8) / 0.2);
      const hop = u > 0.5 && u < 0.85 ? hpx * 0.025 * Math.sin((u - 0.5) / 0.35 * Math.PI) : 0;
      const lunge = hpx * 0.06 * Math.max(0, Math.min(1, (u - 0.45) / 0.35));
      return { x: side * lunge * big, y: hop * big, r: side * lean * big };
    }
    if (a === 'header') { const u = Math.min(1, Math.max(0, ps.phase || 0)); return { x: 0, y: hpx * 0.06 * Math.sin(u * Math.PI), r: side * (u < 0.5 ? -0.08 : 0.12) * Math.sin(u * Math.PI) }; }
    return null;
  }
  function drawPlayer(q, info, ps, sx, sy, s, ground) {
    const hpx = s * hm(); const kit = kits[q.side]; const look = info.look;
    const [dx, dy] = CAM.screenDir(cam, q.x, q.y, Math.cos(ps.v.ang), Math.sin(ps.v.ang));
    // shadow on the turf (light from top-left)
    const u = hpx / 100, lying = ps.lying || /dive|fall|slide|smother|kneeslide|tip|gkd|gkup/.test(ps.anim);
    const gx0 = ground ? ground[0] : sx, gy0 = ground ? ground[1] : sy;
    let shA = 0; if (ps.lying && ps.lat) { const [lx, ly] = CAM.screenDir(cam, q.x, q.y, ps.lat[0], ps.lat[1]); shA = Math.atan2(ly * 0.45, lx); }   // body lies along the goal line
    softShadow(gx0 + 7 * u, gy0 + 2 * u, (lying ? 50 : 30) * u, (lying ? 13 : 9.5) * u, shA);
    if (ps.owner) { g.strokeStyle = INK.owner; g.fillStyle = INK.ownerFill; g.lineWidth = Math.max(1.5, 2 * u); g.beginPath(); g.ellipse(sx, sy, 22 * u, 7 * u, 0, 0, TAU); g.fill(); g.stroke(); }
    else if (ps.recv) { g.strokeStyle = kit.main; g.lineWidth = Math.max(1.2, 1.6 * u); g.globalAlpha = 0.8; g.beginPath(); g.ellipse(sx, sy, 20 * u, 6.2 * u, 0, 0, TAU); g.stroke(); g.globalAlpha = 1; }
    // body motion on top of the baked frames: lean into a sprint, a stride bob in time with the feet,
    // and a shot's wind-up (weight back) and follow-through (weight over the ball)
    const bm = bodyMotion(ps, hpx, dx);
    if (bm) { g.save(); g.translate(sx + bm.x, sy - bm.y); g.rotate(bm.r); g.translate(-sx, -sy); }
    let ok = SP.drawPlayer(g, sx, sy, hpx, dx, dy, ps.anim, ps.phase, kit, look, info.gk, info.num);
    if (ps.v.fade > 0 && ps.v.prev) { g.globalAlpha = Math.max(0, ps.v.fade / 0.09) * 0.85; const p = ps.v.prev; SP.drawPlayer(g, sx, sy, hpx, p.dx, p.dy, p.anim, p.phase, kit, look, info.gk); g.globalAlpha = 1; }
    if (bm) g.restore();
    ps.v.last = { anim: ps.anim, phase: ps.phase, dx, dy };
    if (!ok) {   // sprites not (yet) loaded: a simple standing figure on its spot, shirt colour body and a head
      const w = Math.max(3, hpx * 0.2), hh = Math.max(8, hpx * 0.62), hr = Math.max(2, hpx * 0.09);
      g.fillStyle = info.gk ? kit.gk : kit.main; g.beginPath(); g.roundRect ? g.roundRect(sx - w / 2, sy - hh, w, hh, w / 2) : g.rect(sx - w / 2, sy - hh, w, hh); g.fill();
      g.fillStyle = '#D9B79A'; g.beginPath(); g.arc(sx, sy - hh - hr * 0.9, hr, 0, TAU); g.fill(); }
    return { dx, dy, hpx };
  }


  // ---------------- assistant referees ----------------
  // view.offi {kind:'cere'|'walk', t}: the ceremony / second-half walk-out stages the three officials out of the near
  // tunnel ahead of the teams (render/ceremony.js offiWalkAt): into the middle of the line-up, or the referee to the
  // centre circle and each assistant to his touchline. Positions are clamped like the players' so the canopy hides them.
  function stageOffi(a, i, view, dt) {
    const w = offiWalkAt(i, view.offi.t, view.offi.kind, TUNNEL_NEAR);
    a.x = w.x; a.sy = Math.min(70.8, w.y); a.vx = w.vx; a.vy = w.vy; a.stg = true;
    a.ph += Math.hypot(w.vx, w.vy) * Math.min(0.1, dt) / 2.2 * TAU;
  }
  function updateARs(view, poses, dt) {
    const pl = []; for (const [id, ps] of poses) pl.push({ x: ps.px, side: ps.info.side, gk: !!ps.info.gk }); void pl.length;
    ars.forEach((a, i) => { if (view.offi) stageOffi(a, i, view, dt); });
    if (view.offi) stageOffi(refo, 2, view, dt);
    else {   // the referee in play
      const tx = Math.max(12, Math.min(93, ball.x - 8 * Math.sign(ball.x - 52.5 || 1) * 0.6)), ty = Math.max(6, Math.min(62, ball.y + (ball.y < 34 ? 11 : -11)));
      if (view.jumped || refo.stg) { refo.x = tx; refo.y = ty; refo.vx = refo.vy = 0; refo.stg = false; }
      const k = Math.min(1, dt * 3), h = Math.min(0.1, dt);
      refo.vx += (Math.max(-7, Math.min(7, (tx - refo.x) * 1.8)) - refo.vx) * k; refo.vy += (Math.max(-6, Math.min(6, (ty - refo.y) * 1.2)) - refo.vy) * k;
      refo.x += refo.vx * h; refo.y += refo.vy * h; refo.ph += Math.hypot(refo.vx, refo.vy) * h / 2.2 * TAU;
    }
    for (const a of ars) {
      if (view.offi) continue;
      const tx = offsideLine(pl, a.half, ball.x);
      if (view.jumped || a.stg) { a.x = tx; a.vx = 0; a.vy = 0; a.stg = false; a.sy = null; continue; }
      const k = Math.min(1, dt * 3.2); const nvx = (tx - a.x) * 2.2; a.vx += (Math.max(-7.5, Math.min(7.5, nvx)) - a.vx) * k; a.x += a.vx * Math.min(0.1, dt);
      a.ph += Math.abs(a.vx) * Math.min(0.1, dt) / 2.2 * TAU;
    }
  }
  /** the referee: running with play, or walking out in the staging; facing the ball when standing */
  function drawRef(view) {
    const a = refo; const ry = a.stg ? a.sy : a.y; const p = P(a.x, ry, 0); if (!p) return; const hpx = p[2] * hm(); const u = hpx / 100;
    const sp = Math.hypot(a.vx, a.vy), moving = sp > (a.stg ? 0.3 : 1.2);
    const fx = a.stg ? (moving ? a.vx : 0) : moving ? a.vx : ball.x - a.x, fy = a.stg ? (moving ? a.vy : view.offi && view.offi.kind === 'cere' ? 1 : 34 - ry) : moving ? a.vy : ball.y - ry;
    const [dx, dy] = CAM.screenDir(cam, a.x, ry, fx || 0.001, fy);
    softShadow(p[0] + 7 * u, p[1] + 2 * u, 28 * u, 9 * u, 0);
    SP.drawPlayer(g, p[0], p[1], hpx, dx, dy, moving ? 'run' : 'idle', moving ? a.ph : view.t * 1.4 + 2, REFKIT, a.look, false);
  }
  function drawAR(i, view) {
    const a = ars[i]; const ay = a.stg ? a.sy : a.y; const p = P(a.x, ay, 0); if (!p) return; const hpx = p[2] * hm(); const u = hpx / 100;
    const f = view.track && view.track.flagAt ? view.track.flagAt(view.t) : null; const fl = !a.stg && f && arFor(f.x) === i ? flagPose(f.u) : null;
    const toPitch = ay < 34 ? 1 : -1; const moving = a.stg ? Math.hypot(a.vx, a.vy) > 0.3 : Math.abs(a.vx) > 1.6 && !fl;
    const [dx, dy] = a.stg ? (moving ? CAM.screenDir(cam, a.x, ay, a.vx, a.vy) : CAM.screenDir(cam, a.x, ay, 0, view.offi && view.offi.kind === 'cere' ? 1 : toPitch))
      : moving ? CAM.screenDir(cam, a.x, a.y, Math.sign(a.vx), 0) : CAM.screenDir(cam, a.x, a.y, 0, toPitch);
    softShadow(p[0] + 7 * u, p[1] + 2 * u, 28 * u, 9 * u, 0);
    SP.drawPlayer(g, p[0], p[1], hpx, dx, dy, moving ? 'run' : 'idle', moving ? a.ph : view.t * 1.4 + i, REFKIT, a.look, false);
    // flag: down by his side, or raised (straight up, then pointing at the pitch)
    const [px, py] = CAM.screenDir(cam, a.x, ay, 0, toPitch); const pn = Math.hypot(px, py) || 1;
    const hx = p[0] + (px / pn) * hpx * 0.1, hy = p[1] - hpx * (fl ? 0.82 : 0.48);
    let ex, ey; if (fl) { const L = hpx * 0.5; ex = hx + Math.sin(fl.a) * (px / pn) * L; ey = hy - Math.cos(fl.a) * L + Math.sin(fl.a) * (py / pn) * L * 0.4; } else { ex = hx + hpx * 0.04; ey = hy + hpx * 0.3; }
    g.strokeStyle = '#D9DEDC'; g.lineWidth = Math.max(1, 1.6 * u); g.beginPath(); g.moveTo(hx, hy); g.lineTo(ex, ey); g.stroke();
    const fw = hpx * (fl ? 0.17 : 0.1), fh = hpx * (fl ? 0.13 : 0.08); const fx0 = fl ? ex : ex - fw * 0.1, fy0 = fl ? ey : ey - fh;
    g.fillStyle = '#F4C744'; g.fillRect(fx0, fy0, fw, fh); g.fillStyle = '#FF7D5E'; g.fillRect(fx0, fy0, fw / 2, fh / 2); g.fillRect(fx0 + fw / 2, fy0 + fh / 2, fw / 2, fh / 2);
  }
  // ---------------- ball ----------------
  function ballTarget(view, poses, dt) {
    const B = view.ball; const t = view.t;
    // throw-in: the taker holds the ball in both hands above his head on the touchline until he releases it
    const rs = view.s && view.s.frame && view.s.frame.restart;
    if (rs && /^thr/.test(String(rs.kind || '')) && rs.taker != null) {
      const tid = rs.taker.id ?? rs.taker; const q = view.byId.get(tid);
      if (q && Math.hypot(q.x - B.x, q.y - B.y) < 2.5) { const ps = poses.get(tid); const a = ps ? ps.v.ang : 0; return [q.x, q.y, 3.1]; }
    }
    if (B.owner != null) { const ps = poses.get(B.owner); if (ps && ps.anim === 'throwin' && ps.phase < 0.6) { const q = view.byId.get(B.owner); if (q) return [q.x, q.y, 3.1 - 1.3 * ps.phase]; } }
    // goalkeeper holding: in the hands
    if (view.holder != null) { const q = view.byId.get(view.holder); const ps = poses.get(view.holder); if (q && ps) { const a = ps.v.ang;
      if (ps.lying && ps.lat) return [ps.px + Math.cos(a) * 0.3 + ps.lat[0] * 0.25, ps.py + Math.sin(a) * 0.3 + ps.lat[1] * 0.25, 0.32];   // clutched to the chest on the turf
      const kz = ps.anim === 'gk_hold' ? 1.75 : ps.anim === 'gkcatch' ? 1.6 : 1.0;   // standing clasp vs. still crouched from the pick-up
      return [ps.px + Math.cos(a) * 0.3, ps.py + Math.sin(a) * 0.3, kz + ps.lift]; } }
    if (B.owner != null && B.z < 0.4) {
      const q = view.byId.get(B.owner), ps = poses.get(B.owner);
      if (q && ps && Math.hypot(q.x - B.x, q.y - B.y) < 2.2 && !(ps.anim && /^(shot|pass|header|throwin|gkthrow)$/.test(ps.anim) && ps.phase > 0.5)) {
        const a = ps.v.ang; let off = 0.42;
        if (ps.anim === 'dribble' || ps.anim === 'run') { const fr = (((ps.phase / TAU) % 1) + 1) % 1; off = 0.32 + 0.5 * Math.sin(Math.PI * fr) * Math.min(1, ps.sp / 4); }
        else if (/^skill_/.test(ps.anim)) off = 0.25 + 0.2 * Math.sin(ps.phase * Math.PI);
        else if (ps.anim === 'idle') off = 0.38;
        return [q.x + Math.cos(a) * off, q.y + Math.sin(a) * off * 0.9, 0];
      }
    }
    // around a save the ball is drawn reaching the keeper at the height it was struck at (render/anim.js saveLift)
    return [B.x, B.y, B.z + (view.track && view.track.ballLift ? view.track.ballLift(view.t, B.z) : 0)];
  }
  /**
   * Diving save: around the contact the drawn ball is pulled onto the keeper's outstretched glove (the sprite is larger
   * than life and the goal line is foreshortened, so the engine's contact point and the drawn glove do not coincide).
   * Screen-space offset only: the ball's path in the engine is untouched. @returns {number[]|null} [dx, dy, ballScreen]
   */
  const ease01 = (u) => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x); };
  function gloveOffset(poses) {
    if (cam.mode === 'top') return null;
    for (const ps of poses.values()) {
      if (ps.cdt == null || !ps.info || !ps.info.gk || !ps.lat) continue; const c = ps.cdt; if (c < -0.16 || c > 0.14) continue;
      const bq = P(ball.x, ball.y, ball.z); const p = P(ps.px, ps.py, 0); if (!bq || !p) continue;
      if (Math.hypot(ball.x - ps.px, ball.y - ps.py) > 6) continue;
      const hpx = p[2] * hm(); const [vx, vy] = CAM.screenDir(cam, ps.px, ps.py, Math.cos(ps.v.ang), Math.sin(ps.v.ang));
      const B = SP.frameBox && SP.frameBox(ps.anim, ps.phase, vx, vy, hpx, ps.info.look); if (!B) continue;
      // the glove: the frame's far edge in the dive direction on screen (along the goal line, lifted for a high ball)
      const p1 = P(ps.px, ps.py + ps.lat[1], 0); if (!p1) continue; let ux = p1[0] - p[0], uy = p1[1] - p[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
      const cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, hw = (B.x1 - B.x0) / 2, hh = (B.y1 - B.y0) / 2;
      const tt = Math.min(Math.abs(ux) > 1e-3 ? hw / Math.abs(ux) : 1e9, Math.abs(uy) > 1e-3 ? hh / Math.abs(uy) : 1e9) * 0.9;
      const gx = p[0] + cx + ux * tt, gy = p[1] + cy + uy * tt;
      const k = c < 0 ? 1 - ease01(-c / 0.16) : 1 - ease01(c / 0.14);
      return [(gx - bq[0]) * k, (gy - bq[1]) * k];
    }
    return null;
  }
  function drawBall(bx, by, bz, speed, held, go) {
    const qg = P(bx, by, 0); const q0 = P(bx, by, bz); if (!q0 || !qg) return; const q = go ? [q0[0] + go[0], q0[1] + go[1], q0[2]] : q0;
    const r = Math.max(2.6, 0.13 * q[2] * (cam.mode === 'top' ? 1.6 : 1.35)) * (1 + bz * 0.03);
    // shadow offset with height (same light as players)
    const sh = held ? null : P(bx + bz * 0.35, by + bz * 0.45, 0) || qg; if (sh) { g.fillStyle = `rgba(0,0,0,${Math.max(0.1, 0.32 - bz * 0.03)})`; g.beginPath(); g.ellipse(sh[0] + r * 0.3, sh[1] + r * 0.2, r * (1 + bz * 0.05), r * 0.55, 0, 0, TAU); g.fill(); }
    if (!held && speed > 17 && ball.trail.length > 2) { for (let i = 0; i < Math.min(3, ball.trail.length - 1); i++) { const tp = ball.trail[ball.trail.length - 2 - i]; const tq = P(tp[0], tp[1], tp[2]); if (!tq) continue; g.fillStyle = `rgba(255,255,255,${[0.4, 0.2, 0.1][i]})`; g.beginPath(); g.arc(tq[0], tq[1], r * 0.9, 0, TAU); g.fill(); } }
    const gr = g.createRadialGradient(q[0] - r * 0.35, q[1] - r * 0.4, r * 0.1, q[0], q[1], r); gr.addColorStop(0, INK.ball[0]); gr.addColorStop(0.7, INK.ball[1]); gr.addColorStop(1, INK.ball[2]);
    g.fillStyle = gr; g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.fill();
    if (r > 3) { g.fillStyle = 'rgba(30,32,36,.75)'; for (let i = 0; i < 3; i++) { const a = ball.rot + i * TAU / 3; const px = q[0] + Math.cos(a) * r * 0.48, py = q[1] + Math.sin(a) * r * 0.48 * 0.8; g.beginPath(); g.arc(px, py, r * 0.24, 0, TAU); g.fill(); } }
    g.strokeStyle = 'rgba(20,22,24,.45)'; g.lineWidth = 0.8; g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.stroke();
  }

  // ---------------- labels ----------------
  function label(x, y, text, edge, small) {
    g.font = labelFont(small); const w = g.measureText(text).width + 12, h = small ? 17 : 19;
    const lx = Math.round(x - w / 2), ly = Math.round(y - h);
    g.fillStyle = PITCH.label; g.beginPath(); if (g.roundRect) g.roundRect(lx, ly, w, h, 4); else g.rect(lx, ly, w, h); g.fill();
    g.save(); g.clip(); g.fillStyle = edge; g.fillRect(lx, ly, small ? 2 : 3, h); g.restore();
    g.fillStyle = PITCH.labelTx; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, lx + 7, ly + h / 2 + 0.5);
  }

  /** Broadcast name tag (render/nametag.js): dark pill, team-colour bar, number + short name, kept clear of the ball. */
  function tagRect(x, y, text, edge, alpha, small, bq, br, pri) {
    const p = tagParts(text); const sz = tagSize(g, p, small);
    const [lx, ly] = bq ? placeLabel(x, y, sz.w, sz.h, bq[0], bq[1], br) : [Math.round(x - sz.w / 2), Math.round(y - sz.h - 4)];
    return { x: lx, y: ly, w: sz.w, h: sz.h, pri, a: 1, p, sz, edge, alpha, small };
  }
  function drawTags(L) { declutter(L); for (const t of L) if (t.a) drawTag(g, t.x, t.y, t.p, t.edge, t.alpha, t.small, t.sz); }

  // ---------------- touchline furniture: the players' tunnel and the two benches (near side, under the main stand) ----------------
  const BENCHES = [{ x: 38, y: 70.2, w: 9, h: 1.7, side: 0 }, { x: 51.2, y: 69.6, w: 2.6, h: 2.3, tunnel: true }, { x: 58, y: 70.2, w: 9, h: 1.7, side: 1 }];
  /** a box of perspex and steel: back wall, sloped roof, side panels; the tunnel is a dark extendable canopy */
  function drawBench(b) {
    const y0 = b.y, y1 = b.y + 2.2, x0 = b.x, x1 = b.x + b.w, hz = b.h;
    const quad = (pts, fill, stroke) => { const q = pts.map((p) => P(p[0], p[1], p[2])); if (q.some((v) => !v)) return; g.beginPath(); g.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) g.lineTo(q[i][0], q[i][1]); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); } };
    if (b.tunnel) {
      quad([[x0, y1, 0], [x1, y1, 0], [x1, y1, hz], [x0, y1, hz]], '#05090A');
      for (const xx of [x0, x1]) quad([[xx, y0, 0], [xx, y1, 0], [xx, y1, hz], [xx, y0, hz * 0.92]], kits[0].main, 'rgba(0,0,0,.35)');
      quad([[x0, y0, hz * 0.92], [x1, y0, hz * 0.92], [x1, y1, hz], [x0, y1, hz]], kits[0].sec || '#E9F0EE', 'rgba(0,0,0,.3)');
      return;
    }
    quad([[x0, y1, 0], [x1, y1, 0], [x1, y1, hz], [x0, y1, hz]], 'rgba(20,28,31,.95)');
    quad([[x0 + 0.3, y0 + 0.9, 0.45], [x1 - 0.3, y0 + 0.9, 0.45], [x1 - 0.3, y1 - 0.2, 0.45], [x0 + 0.3, y1 - 0.2, 0.45]], kits[b.side].main);
    for (const xx of [x0, x1]) quad([[xx, y0, 0], [xx, y1, 0], [xx, y1, hz], [xx, y0, hz * 0.8]], 'rgba(200,220,226,.18)', 'rgba(220,235,238,.5)');
    quad([[x0, y0, hz * 0.8], [x1, y0, hz * 0.8], [x1, y1, hz], [x0, y1, hz]], 'rgba(200,220,226,.22)', 'rgba(220,235,238,.55)');
  }

  // ---------------- analysis view ("Analiz görünümü") ----------------
  const AN = { t: -1e9, res: null, cv: null, cvFor: null };
  const teamInk = (side) => (kits[side].main === '#FFFFFF' || /^#F[0-9A-F]F[0-9A-F]F/i.test(kits[side].main) ? '#DCE4E2' : kits[side].main);
  /** own goal x of a side at this moment (tape frames carry the attack directions) */
  function ownGoal(S, side, view) {
    const d = S.frame && S.frame.dir; if (d) return d[side] > 0 ? 0 : 105;
    const k = S.players.find((q) => q.side === side && (view.info(q.id) || {}).gk); return k ? (k.x < 52.5 ? 0 : 105) : (side ? 105 : 0);
  }
  /** Ground overlays under the players: heat, space control, team shape, defensive lines, trails. */
  function drawAnalysis(view, S, poses) {
    const an = view.an; if (!an || !an.on) { AN.res = null; return; }
    if (view.jumped || Math.abs(view.t - AN.t) > 0.25 || !AN.res || (an.control && !AN.res.control)) {
      const pl = S.players.map((q) => { const ps = poses.get(q.id); return { id: q.id, side: q.side, x: ps ? ps.px : q.x, y: ps ? ps.py : q.y }; });
      AN.res = analyse(pl, (id) => !!(view.info(id) || {}).gk, (sd) => ownGoal(S, sd, view), { control: an.control }); AN.t = view.t;
    }
    const R = AN.res; g.save();
    const quad = (x0, y0, x1, y1) => { const a = P(x0, y0), b = P(x1, y0), c = P(x1, y1), d = P(x0, y1); if (!a || !b || !c || !d) return; g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath(); };
    // heat (whole match so far, from the sampler; grids are in the attacking frame of their side)
    const hg = an.heatGrid;
    if (hg && hg.g && hg.g.length === 96) {
      const mx = Math.max(1, ...hg.g); const cw = 105 / 12, rh = 68 / 8; const flip = ownGoal(S, hg.side, view) === 105;
      g.fillStyle = teamInk(hg.side);
      for (let r = 0; r < 8; r++) for (let c = 0; c < 12; c++) { const v = hg.g[r * 12 + c] / mx; if (v < 0.04) continue;
        let x0 = c * cw, y0 = r * rh; if (flip) { x0 = 105 - x0 - cw; y0 = 68 - y0 - rh; }
        g.globalAlpha = 0.06 + v * 0.5; g.beginPath(); quad(x0, y0, x0 + cw, y0 + rh); g.fill(); }
      g.globalAlpha = 1;
    }
    // space control: nearest player owns the cell, tinted in team colour
    if (an.control && R.control && cam.mode === 'top') {
      // 2D camera: the grid as a tiny image, scaled up with smoothing (one draw, soft borders between the areas)
      const cg = R.control; if (AN.cvFor !== cg) { AN.cvFor = cg; AN.cv = AN.cv || document.createElement('canvas'); AN.cv.width = cg.nx; AN.cv.height = cg.ny;
        const x = AN.cv.getContext('2d'), im = x.createImageData(cg.nx, cg.ny), d = im.data; const C = [0, 1].map((sd) => { const n = parseInt(teamInk(sd).slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; });
        for (let i = 0; i < cg.g.length; i++) { const sd = cg.g[i]; if (sd < 0) continue; d[i * 4] = C[sd][0]; d[i * 4 + 1] = C[sd][1]; d[i * 4 + 2] = C[sd][2]; d[i * 4 + 3] = 51; }
        x.putImageData(im, 0, 0); }
      const a = P(0, 0), b = P(105, 68); if (a && b) { g.imageSmoothingEnabled = true; g.drawImage(AN.cv, a[0], a[1], b[0] - a[0], b[1] - a[1]); }
    } else if (an.control && R.control) {
      const cg = R.control, c = cg.cell, ch = 68 / cg.ny;
      for (const sd of [0, 1]) { g.fillStyle = teamInk(sd); g.globalAlpha = 0.2; g.beginPath();
        for (const [j, i0, i1, s2] of controlRuns(cg)) if (s2 === sd) quad(i0 * c, j * ch, (i1 + 1) * c, (j + 1) * ch);
        g.fill(); }
      g.globalAlpha = 1;
    }
    // team shape: convex hull of the outfield players
    if (an.shape) for (const sd of [0, 1]) { const sh = R.sides[sd].shape; if (!sh) continue;
      g.beginPath(); poly(sh.hull, true); g.fillStyle = teamInk(sd); g.globalAlpha = 0.12; g.fill(); g.globalAlpha = 0.85; g.strokeStyle = teamInk(sd); g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke(); g.globalAlpha = 1; }
    // defensive lines: last outfield defender, height from his own goal line
    if (an.lines) for (const sd of [0, 1]) { const ln = R.sides[sd].line; if (!ln) continue;
      const a = P(ln.x, 0), b = P(ln.x, 68); if (!a || !b) continue;
      g.strokeStyle = teamInk(sd); g.lineWidth = 2; g.setLineDash([8, 6]); g.globalAlpha = 0.9; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      const txt = mText(ln.h); g.font = `700 13px ${TAG_FONT}`; const w = g.measureText(txt).width + 10; const lx = b[0] + 4, ly = Math.min(H - 22, b[1] - 20);
      g.fillStyle = 'rgba(9,15,16,.74)'; g.fillRect(lx, ly, w, 17); g.fillStyle = teamInk(sd); g.fillRect(lx, ly, 2, 17); g.fillStyle = '#E9F0EE'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(txt, lx + 6, ly + 9); }
    // movement trails: the last few seconds of tape
    if (an.trails && view.tape) { g.lineWidth = 2; g.lineCap = 'round';
      for (const q of S.players) { const tr = trailOf(view.tape, q.id, view.t, 4); if (tr.length < 3) continue;
        g.strokeStyle = teamInk(q.side);
        for (let k = 1; k < tr.length; k++) { g.globalAlpha = 0.08 + 0.6 * k / tr.length; g.beginPath(); poly([tr[k - 1], tr[k]]); g.stroke(); } }
      g.globalAlpha = 1; }
    g.restore();
  }
  /** Per-player speed under the feet (km/sa), from the smoothed tape velocity. */
  function drawSpeeds(view, heads) {
    if (!view.an || !view.an.on || !view.an.speed) return;
    g.save(); g.font = `600 11px ${TAG_FONT}`; g.textAlign = 'center'; g.textBaseline = 'top';
    for (const h of heads) { const v = kmh(h.q.vx, h.q.vy); const p = P(h.q.x, h.q.y, 0); if (!p) continue;
      const txt = `${Math.round(v)} km/sa`; const w = g.measureText(txt).width + 8;
      g.fillStyle = 'rgba(9,15,16,.62)'; g.fillRect(p[0] - w / 2, p[1] + 3, w, 14); g.fillStyle = v > 24 ? '#F4C744' : '#DCE4E2'; g.fillText(txt, p[0], p[1] + 4.5); }
    g.restore();
  }

  // ---------------- ceremony: the centre-circle banner and the choreography hook ----------------
  /** Giant flag over the centre circle in the home colours with the home crest, held flat by volunteers round the edge. */
  function drawCereBanner(view) {
    const c = view.cere; const R = 9.15 * Math.min(1, Math.max(0.05, c.flag)); if (R < 0.6) return;
    const ring = (r) => { const pts = []; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; pts.push([52.5 + Math.cos(a) * r, 34 + Math.sin(a) * r, 0.05]); } return pts; };
    const wob = (pts, k) => pts.map((p, i) => [p[0], p[1], p[2] + Math.sin(view.t * 2.2 + i * 0.7) * 0.12 * k]);
    g.save(); g.fillStyle = kits[0].main; g.beginPath(); poly(wob(ring(R), 1), true); g.fill();
    g.fillStyle = kits[0].sec || '#F2F2F2'; g.beginPath(); poly(wob(ring(R * 0.86), 1), true); g.fill();
    g.fillStyle = kits[0].main; g.beginPath(); poly(wob(ring(R * 0.8), 0.8), true); g.fill();
    // crest: affine map of the image square onto the ground (three projected corners)
    const im = c.crest; const s = R * 0.62;
    const a = P(52.5 - s, 34 - s, 0.08), b = P(52.5 + s, 34 - s, 0.08), d = P(52.5 - s, 34 + s, 0.08);
    if (im && a && b && d) { const iw = im.width || 64, ih = im.height || 64; g.setTransform(dpr * (b[0] - a[0]) / iw, dpr * (b[1] - a[1]) / iw, dpr * (d[0] - a[0]) / ih, dpr * (d[1] - a[1]) / ih, dpr * a[0], dpr * a[1]); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, iw, ih); g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    // volunteers round the edge: small dots in bibs
    g.fillStyle = '#E9F0EE'; for (let i = 0; i < 28; i++) { const an = i / 28 * TAU; const q = P(52.5 + Math.cos(an) * (R + 0.5), 34 + Math.sin(an) * (R + 0.5), 0); if (q) { const r2 = Math.max(1.2, q[2] * 0.28); g.fillRect(q[0] - r2 / 2, q[1] - r2 * 3, r2, r2 * 3); } }
    g.restore();
  }
  /** Card mosaics in the stands (plan from render/tifo.js); waits for the crowd texture. */
  let tifoPending = null;
  function setTifo(plan, o2) { tifoPending = { plan, o2 }; applyTifo(); }
  function applyTifo() { if (!tifoPending || destroyed) return; if (!crowdFar || !crowdFar.w) { setTimeout(applyTifo, 250); return; } crowdFar.setTifo(tifoPending.plan, tifoPending.o2); tifoPending = null; }

  // ---------------- main render ----------------
  /**
   * @param {any} view see module doc. Required: s (tape sample), t, info(pid). Optional: track, focus, labels, nets,
   *   receiver, holder, emphasis {pid,label,success}, jumped (snap camera/state), names ('carrier'|'all'|'none'), zoomBoost.
   * @param {number} dt wall seconds since last render
   */
  function render(view, dt) {
    if (destroyed) return; const t0 = performance.now();
    const S = view.s; if (!S) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = lite ? 'low' : QL[ql].sm; adaptQuality();
    // index & poses first (ball placement needs facing)
    const byId = view.byId || (view.byId = new Map()); byId.clear(); for (const q of S.players) byId.set(q.id, q);
    view.ball = S.ball; view.owner = S.ball.owner;
    if (view.holder == null && view.track && S.ball.owner != null && view.track.holding(S.ball.owner, view.t)) view.holder = S.ball.owner;
    if (view.holder == null && S.ball.held && S.ball.owner != null) view.holder = S.ball.owner; // keeper has it in his hands (claim, pick-up), not at his feet
    const poses = new Map();
    for (const q of S.players) { const info = view.info(q.id) || { side: q.side, gk: false, look: SP.lookFor(q) }; const ps = pose(q, view, dt, info); ps.info = info; ps.recv = view.receiver === q.id; poses.set(q.id, ps); }
    // ball
    const bt = ballTarget(view, poses, dt);
    if (!ball.init || view.jumped || Math.hypot(bt[0] - ball.x, bt[1] - ball.y) > 6) { ball.x = bt[0]; ball.y = bt[1]; ball.z = bt[2]; ball.init = true; ball.trail.length = 0; }
    else { const k = 1 - Math.exp(-dt / (S.ball.owner != null ? 0.045 : 0.03)); ball.x += (bt[0] - ball.x) * k; ball.y += (bt[1] - ball.y) * k; ball.z += (bt[2] - ball.z) * k; }
    const bsp = Math.hypot(S.ball.vx || 0, S.ball.vy || 0); ball.rot += bsp * dt / 0.11 * 0.5; ball.trail.push([ball.x, ball.y, ball.z]); if (ball.trail.length > 5) ball.trail.shift();
    // camera
    const f = view.focus || actionFocus(S, FOC);
    if (view.cine) CAM.setCine(cam, view.cine);
    else { if (cam.cine) { CAM.setCine(cam, null); view.jumped = true; } CAM.follow(cam, f, Math.min(0.1, dt), { snap: !!view.jumped, zoomBoost: view.zoomBoost || 0 }); }
    // scene
    drawStands(view.t);
    drawGround(); drawLines(); drawBoards();
    // set-piece marks (wall foam line at 9.15 m)
    const rs = S.frame && S.frame.restart;
    if (rs && (rs.kind === 'freekick' || rs.kind === 'fk') && rs.at && Math.hypot((rs.at[0] > 52.5 ? 105 : 0) - rs.at[0], 34 - rs.at[1]) < 36) { const [ax, ay] = rs.at; const gx = rs.side === (S.frame.dirs ? 0 : 0) ? (ax > 52.5 ? 105 : 0) : 0; const dx = (ax > 52.5 ? 105 : 0) - ax, dy = 34 - ay, dl = Math.hypot(dx, dy) || 1;
      const mx = ax + dx / dl * 9.15, my = ay + dy / dl * 9.15; const px = -dy / dl, py = dx / dl; g.strokeStyle = 'rgba(244,248,246,.55)'; g.lineWidth = 2; g.beginPath(); poly([[mx - px * 3, my - py * 3], [mx + px * 3, my + py * 3]]); g.stroke(); void gx; }
    drawAnalysis(view, S, poses);
    if (view.cere) drawCereBanner(view);
    // pass prediction: dashed çini line from the ball to the receiver while the pass is on its way
    const rq = view.receiver != null ? byId.get(view.receiver) : null;
    if (rq && !view.replay && Math.hypot(rq.x - ball.x, rq.y - ball.y) > 4) { const a0 = P(ball.x, ball.y, 0), b0 = P(rq.x, rq.y, 0);
      if (a0 && b0) { g.save(); g.strokeStyle = INK.predict; g.lineWidth = 2; g.setLineDash([6, 6]); g.lineDashOffset = -view.t * 24; g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(b0[0], b0[1]); g.stroke(); g.restore(); } }
    // draw list (depth sorted)
    const list = [];
    const depth = (x, y) => cam.mode === 'top' ? y : cam.mode === 'tv' ? y : cam.mode === 'endR' ? x : -x;
    for (const q of S.players) { const ps = poses.get(q.id); let x = Math.max(-2.8, Math.min(107.8, ps.px)), y = Math.max(-2.8, Math.min(70.8, ps.py)); list.push({ d: depth(x, y), k: 0, q, x, y }); }
    const nets = view.nets || [];
    const netFor = (side) => nets.filter(n => n.side === side).slice(-1)[0];
    list.push({ d: cam.mode === 'top' ? -1e3 : depth(side0x(0), 34) + (cam.mode === 'endL' ? -1 : 0), k: 2, side: 0 });
    list.push({ d: cam.mode === 'top' ? -1e3 : depth(side0x(1), 34) + (cam.mode === 'endR' ? 1 : 0), k: 2, side: 1 });
    const hp = view.holder != null ? poses.get(view.holder) : null;   // ball in the keeper's hands: always drawn over him, whichever way he faces
    list.push({ d: hp ? depth(Math.max(-2.8, Math.min(107.8, hp.px)), Math.max(-2.8, Math.min(70.8, hp.py))) + 0.001 : depth(ball.x, ball.y) + (ball.z > 1.2 ? 500 : 0.01), k: 1 });   // in the keeper's hands: always drawn over him, so a catch reads as a catch   // in the keeper's hands: sorted with him, hidden when he faces away
    if (cam.mode !== 'top') for (const b of BENCHES) list.push({ d: depth(b.x + b.w / 2, b.y + 2.2), k: 4, b });
    if ((cam.mode !== 'top' || view.officials) && (!view.cere || view.offi)) { updateARs(view, poses, dt); ars.forEach((a, i) => list.push({ d: depth(a.x, a.stg ? a.sy : a.y), k: 3, i })); list.push({ d: depth(refo.x, refo.stg ? refo.sy : refo.y), k: 5 }); }
    list.sort((a, b) => a.d - b.d);
    const heads = [];
    for (const it of list) {
      if (it.k === 2) { if (cam.mode === 'top') drawGoalTop(it.side, netFor(it.side), view.t); else drawGoal3d(it.side, netFor(it.side), view.t); continue; }
      if (it.k === 1) { const go = gloveOffset(poses); drawBall(ball.x, ball.y, ball.z, bsp, !!(hp && !hp.lying), go); continue; }
      if (it.k === 3) { drawAR(it.i, view); continue; }
      if (it.k === 5) { drawRef(view); continue; }
      if (it.k === 4) { drawBench(it.b); continue; }
      const q = it.q, ps = poses.get(q.id); const p = P(it.x, it.y, 0); if (!p) continue;
      if (p[0] < -60 || p[0] > W + 60 || p[1] < -40 || p[1] > H + 140) continue;
      const pl = ps.lift > 0 ? P(it.x, it.y, ps.lift) || p : p;
      const r = drawPlayer(Object.assign({}, q, { x: it.x, y: it.y }), ps.info, ps, pl[0], pl[1], p[2], p);
      heads.push({ q, ps, x: p[0], y: p[1] - r.hpx * 1.02 });
    }
    drawSpeeds(view, heads);
    // labels: event labels; name tags (setting: 'none' | 'carrier' (default) | 'all'), same in replays and highlights
    const names = view.names || 'carrier';
    const edgeOf = (side) => kits[side].main;
    const tagText = (ps) => (ps.info.num ? ps.info.num + ' ' : '') + ps.info.short;
    const cl = carrierL.update(Math.min(0.1, dt), names === 'none' ? null : (view.holder != null ? view.holder : S.ball.owner));
    const bq = P(ball.x, ball.y, ball.z); const br = bq ? Math.max(2.6, 0.13 * bq[2] * 1.35) : 0;
    const tagL = [];
    if (names !== 'none') for (const h of heads) {
      const lab = (view.labels || []).find(l => l.pid === h.q.id && view.t >= l.t0 && view.t < l.t0 + (l.dur || 1.6));
      if (lab) { label(h.x, h.y - 2, lab.text, lab.edge || PITCH.ok, false); continue; }
      if ((names === 'all' || (names === 'near' && Math.hypot(h.q.x - ball.x, h.q.y - ball.y) < 9)) && h.q.id !== cl.pid && h.ps.info.short) { const bd = Math.hypot(h.q.x - ball.x, h.q.y - ball.y);
        tagL.push(tagRect(h.x, h.y, tagText(h.ps), edgeOf(h.q.side), names === 'all' ? Math.max(0.5, Math.min(0.9, 1.1 - bd / 45)) : 0.85, true, bq, br, 1 - bd / 200)); }
    }
    if (cl.pid != null && cl.a > 0.01) { const h = heads.find((x) => x.q.id === cl.pid);
      if (h && h.ps.info.short) { const k = view.jumped || tagPos.pid !== cl.pid ? 1 : 1 - Math.exp(-Math.min(0.1, dt) / 0.05);
        tagPos.x += (h.x - tagPos.x) * k; tagPos.y += (h.y - tagPos.y) * k; tagPos.pid = cl.pid;
        tagL.push(tagRect(tagPos.x, tagPos.y, tagText(h.ps), edgeOf(h.q.side), cl.a, false, bq, br, 3)); } }
    drawTags(tagL);
    // skill emphasis: short label + soft focus ring
    const em = view.emphasis;
    if (em && byId.get(em.pid)) { const q = byId.get(em.pid); const p = P(q.x, q.y, 0); if (p) { const hh = p[2] * hm(); label(p[0], p[1] - hh * 1.15 - 22, em.label.toLocaleUpperCase('tr'), em.success ? PITCH.ok : PITCH.bad, false); } }
    // lighting: night floodlight pools / day vignette
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vg = g.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.42, W / 2, H * 0.55, Math.max(W, H) * 0.78); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, night ? PITCH.vignette : 'rgba(4,10,12,.15)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    if (view.replay) { g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(0, 0, W, 24); g.fillRect(0, H - 24, W, 24); }
    if (view.cere) { const lv = view.cere.lights; if (lv < 1) { g.fillStyle = `rgba(2,5,8,${(1 - lv) * 0.72})`; g.fillRect(0, 0, W, H); }
      g.fillStyle = 'rgba(0,0,0,.55)'; const bar = Math.round(H * 0.075); g.fillRect(0, 0, W, bar); g.fillRect(0, H - bar, W, bar); }
    // perf
    const ms = performance.now() - t0; stats.frames++; stats.p95.push(ms); if (stats.p95.length > 240) stats.p95.shift(); stats.avg = stats.avg ? stats.avg * 0.95 + ms * 0.05 : ms; lastT = view.t;
  }
  const side0x = (s) => (s ? 105 : 0);

  return {
    ready, warm, cam, render, resize, diag,
    setView(m) { CAM.setMode(cam, m); }, setZoom(z) { CAM.setZoom(cam, z); }, get view() { return cam.mode; }, get zoom() { return cam.zoom; },
    shake(a) { CAM.kick(cam, a); },
    crowd: () => crowdFar, crowdNear: () => crowdNear,
    /** Latest analysis numbers for the HUD panel: {sides:[{shape,line}], control:{share}} or null when the view is off. */
    analysis: () => AN.res,
    setTifo, dropTifo: (t) => crowdFar && crowdFar.dropTifo && crowdFar.dropTifo(t),
    react: (k, e) => { for (const c of [crowdFar, crowdNear]) if (c) c.react(k, e); },
    burst: (k, x, cols) => crowdFar && crowdFar.burst(k, x, cols),
    stats() { const s = stats.p95.slice().sort((a, b) => a - b); return { avg: +stats.avg.toFixed(2), p95: +(s[Math.floor(s.length * 0.95)] || 0).toFixed(2), frames: stats.frames, mem: SP.memory(), crowdMs: crowdFar ? crowdFar.buildMs : 0, quality: ql, dpr }; },
    destroy() { destroyed = true; SP.release(); if (crowdFar) crowdFar.dispose(); if (crowdNear) crowdNear.dispose(); tex = texRot = null; canvas.width = canvas.height = 1; },
  };
}

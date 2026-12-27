/**
 * Live 2D board pitch ("Pano"): the match as moving discs on a flat, top-down pitch, like a classic manager game's 2D
 * view. Draws from the director's sample every frame (positions are already interpolated by the tape), so it costs
 * a few hundred canvas calls; no sprites, no WebGL. Main thread only.
 *
 *   const b = createBoard2d(canvas, { kits, info: (id) => ({ num, gk, side, name }) });
 *   b.draw(sample, { owner, userSide, names: true }); b.resize(); b.destroy();
 * @module render/board2d
 */

const L = 105, W = 68;
const hex = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? String(c) : d);
/** perceived lightness 0..1 (for the number colour on a disc) */
function light(c) {
  let s = String(c).slice(1); if (s.length === 3) s = s.split('').map((x) => x + x).join('');
  const n = parseInt(s.slice(0, 6), 16); if (!Number.isFinite(n)) return 0.5;
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/**
 * Name labels that never overlap (pure). Each label tries below its disc, then above, right and left; it is skipped
 * when every spot hits a label already placed or another player's disc. Labels are placed in priority order (lowest
 * `pri` first: the ball carrier, then the players nearest the ball), so in a crowd the names that matter stay.
 * The `must` label (the ball carrier) is always placed, at its first spot if nothing fits.
 * @param {{id:any, x:number, y:number, w:number, h:number, r:number, pri:number, must?:boolean}[]} items disc centre, label size, disc radius
 * @param {{x:number, y:number, r:number, id:any}[]} discs every disc on the pitch
 * @param {{w:number, h:number}} [bounds] canvas size (labels stay inside)
 * @returns {Map<any, {x:number, y:number}>} label centre per placed id
 */
export function placeLabels(items, discs, bounds) {
  const out = new Map(); const boxes = [];
  const hitBox = (a) => boxes.some((b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b);
  const hitDisc = (a, id) => discs.some((d) => d.id !== id && d.x + d.r > a.l && d.x - d.r < a.r && d.y + d.r > a.t && d.y - d.r < a.b);
  const inside = (a) => !bounds || (a.l >= 0 && a.t >= 0 && a.r <= bounds.w && a.b <= bounds.h);
  for (const it of items.slice().sort((a, b) => a.pri - b.pri)) {
    const g = it.r + 2; const spots = [[0, g + it.h / 2], [0, -(g + it.h / 2)], [g + it.w / 2, 0], [-(g + it.w / 2), 0]];
    let pick = null;
    for (const [dx, dy] of spots) {
      const cx = it.x + dx, cy = it.y + dy; const a = { l: cx - it.w / 2, r: cx + it.w / 2, t: cy - it.h / 2, b: cy + it.h / 2 };
      if (inside(a) && !hitBox(a) && !hitDisc(a, it.id)) { pick = [cx, cy, a]; break; }
    }
    if (!pick && it.must) { const cx = it.x, cy = it.y + g + it.h / 2; pick = [cx, cy, { l: cx - it.w / 2, r: cx + it.w / 2, t: cy - it.h / 2, b: cy + it.h / 2 }]; }
    if (pick) { boxes.push(pick[2]); out.set(it.id, { x: pick[0], y: pick[1] }); }
  }
  return out;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{kits:any[], info:(id:number)=>({num?:number, gk?:boolean, side?:number, name?:string}|null)}} o
 */
export function createBoard2d(canvas, o) {
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  let cw = 0, ch = 0, dpr = 1, sc = 1, sx = 1, sy = 1, ox = 0, oy = 0;
  const trail = [];   // recent ball spots (pitch metres) for a short fading trail
  function resize() {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (w !== canvas.width || h !== canvas.height) { canvas.width = w; canvas.height = h; }
    cw = w; ch = h; const m = 3.2;   // metres of run-off around the lines
    // the pitch fills the box: each axis scales on its own, the stretch capped at 2.6 so a very flat box still letterboxes a little
    sx = cw / (L + 2 * m); sy = ch / (W + 2 * m); sc = Math.min(sx, sy);
    if (sx > sy * 2.6) sx = sy * 2.6; else if (sy > sx * 2.6) sy = sx * 2.6;
    ox = (cw - L * sx) / 2; oy = (ch - W * sy) / 2;
  }
  const X = (x) => ox + x * sx, Y = (y) => oy + y * sy;
  const ring = (x, y, r, a0 = 0, a1 = Math.PI * 2) => { g.beginPath(); g.ellipse(X(x), Y(y), r * sx, r * sy, 0, a0, a1); g.stroke(); };
  function pitch() {
    g.fillStyle = '#17331F'; g.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#1E4428' : '#21492C'; g.fillRect(X(i * L / 12), Y(0), L / 12 * sx + 0.5, W * sy); }
    g.strokeStyle = 'rgba(236,244,238,.55)'; g.lineWidth = Math.max(1, 0.16 * sc);
    g.strokeRect(X(0), Y(0), L * sx, W * sy);
    g.beginPath(); g.moveTo(X(L / 2), Y(0)); g.lineTo(X(L / 2), Y(W)); g.stroke();
    ring(L / 2, W / 2, 9.15);
    g.fillStyle = 'rgba(236,244,238,.6)'; g.beginPath(); g.arc(X(L / 2), Y(W / 2), Math.max(1.5, 0.3 * sc), 0, Math.PI * 2); g.fill();
    for (const s of [0, 1]) {
      const x0 = s ? L : 0, d = s ? -1 : 1;
      g.strokeRect(Math.min(X(x0), X(x0 + d * 16.5)), Y(W / 2 - 20.16), 16.5 * sx, 40.32 * sy);
      g.strokeRect(Math.min(X(x0), X(x0 + d * 5.5)), Y(W / 2 - 9.16), 5.5 * sx, 18.32 * sy);
      g.beginPath(); g.arc(X(x0 + d * 11), Y(W / 2), Math.max(1.2, 0.25 * sc), 0, Math.PI * 2); g.fill();
      ring(x0 + d * 11, W / 2, 9.15, s ? Math.PI - 0.93 : -0.93, s ? Math.PI + 0.93 : 0.93);
      g.fillStyle = 'rgba(236,244,238,.85)'; g.fillRect(s ? X(L) : X(0) - 1.6 * sx, Y(W / 2 - 3.66), 1.6 * sx, 7.32 * sy); g.fillStyle = 'rgba(236,244,238,.6)';
    }
  }
  /**
   * @param {{players:any[], ball:any}} s director sample
   * @param {{owner?:number|null, userSide?:number, names?:boolean, focus?:number|null}} [v]
   */
  function draw(s, v = {}) {
    if (!s) return; if (!cw || canvas.clientWidth * dpr !== cw && Math.abs(canvas.clientWidth * dpr - cw) > 1 || Math.abs(canvas.clientHeight * dpr - ch) > 1) resize(); if (cw < 4) return;
    pitch();
    const B = s.ball; trail.push([B.x, B.y]); if (trail.length > 10) trail.shift();
    const r = Math.max(6, Math.min(15, 1.5 * sc)), fs = Math.round(r * 1.05);
    // ball trail
    for (let i = 1; i < trail.length; i++) { const a = trail[i - 1], b = trail[i]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 6) continue; g.strokeStyle = `rgba(255,255,255,${(i / trail.length) * 0.35})`; g.lineWidth = Math.max(1, r * 0.35); g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const owner = v.owner != null ? v.owner : B.owner;
    // our side drawn last (on top) so it is never hidden in a crowd
    const order = s.players.slice().sort((a, b) => (a.side === v.userSide ? 1 : 0) - (b.side === v.userSide ? 1 : 0));
    const labels = []; const discs = []; const nf = Math.round(Math.max(10 * dpr, r * 0.95));
    for (const p of order) {
      const inf = o.info(p.id) || {}; const kit = o.kits[p.side] || o.kits[0];
      const fill = hex(inf.gk ? kit.gk : kit.main, p.side ? '#C9D2CF' : '#6E9BE6'), edge = hex(inf.gk ? kit.gkSec || '#14191B' : kit.sec, '#FFFFFF');
      const x = X(p.x), y = Y(p.y);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x + r * 0.18, y + r * 0.28, r, r * 0.9, 0, 0, Math.PI * 2); g.fill();
      if (p.id === owner) { g.strokeStyle = '#FFE066'; g.lineWidth = Math.max(2, r * 0.32); g.beginPath(); g.arc(x, y, r * 1.45, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = edge; g.lineWidth = Math.max(1.5, r * 0.2); g.stroke();
      if (inf.num != null) { g.fillStyle = light(fill) > 0.62 ? '#14191B' : '#F4F7F5'; g.font = `800 ${fs}px system-ui, sans-serif`; g.fillText(String(inf.num), x, y + fs * 0.05); }
      discs.push({ id: p.id, x, y, r: p.id === owner ? r * 1.45 : r });
      if (v.names && inf.name && (p.id === owner || p.id === v.focus || sc > 7.5)) {
        g.font = `600 ${nf}px system-ui, sans-serif`;
        labels.push({ id: p.id, name: inf.name, x, y, w: g.measureText(inf.name).width + nf * 0.7, h: nf * 1.24, r: p.id === owner ? r * 1.45 : r, must: p.id === owner,
          pri: p.id === owner ? -2 : p.id === v.focus ? -1 : Math.hypot(p.x - B.x, p.y - B.y) + (p.side === v.userSide ? 0 : 0.5) });
      }
    }
    // names after every disc, decluttered: in a crowd only the ones that fit are shown (ball carrier and nearest first)
    if (labels.length) {
      const at = placeLabels(labels, discs, { w: cw, h: ch }); g.font = `600 ${nf}px system-ui, sans-serif`;
      for (const L of labels) { const q = at.get(L.id); if (!q) continue;
        g.fillStyle = 'rgba(9,15,16,.78)'; g.fillRect(q.x - L.w / 2, q.y - L.h / 2, L.w, L.h);
        g.fillStyle = L.must ? '#FFE066' : '#E9F0EE'; g.fillText(L.name, q.x, q.y + nf * 0.04); }
    }
    // the ball (lifted: bigger, with its shadow left on the grass)
    const z = Math.max(0, B.z || 0), br = Math.max(3.5, 0.55 * sc) * (1 + Math.min(0.8, z / 6));
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(X(B.x) + z * sc * 0.25, Y(B.y) + z * sc * 0.35, Math.max(3, 0.5 * sc), 0, Math.PI * 2); g.fill();
    g.fillStyle = '#FFFFFF'; g.strokeStyle = '#14191B'; g.lineWidth = Math.max(1, br * 0.28); g.beginPath(); g.arc(X(B.x), Y(B.y), br, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  return { draw, resize, clearTrail() { trail.length = 0; }, destroy() { trail.length = 0; } };
}

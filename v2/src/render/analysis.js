/**
 * "Analiz görünümü": analysis overlays for the live match, replays and highlights — space control, defensive lines,
 * team shape, movement trails, speeds, heat — plus the running/top-speed tally for the match stats.
 * Everything works from tape samples (10 Hz engine snapshots), so replays and the highlight reel show the same thing.
 *
 * The overlay set follows the ideas of pitch-replay (MIT licence, Sujar Henry): nearest-player space control,
 * last-defender line height, convex-hull team shape with width × length. This is an independent JavaScript
 * implementation for our tape format and camera; credit is listed in the credits screen.
 * Pitch metres: x 0..105, y 0..68.
 * @module render/analysis
 */

const L = 105, W = 68;

/** Overlay switches. heat: 0 off, 1 home, 2 away, 3 the player on the ball (last carrier). */
export const AN_OFF = Object.freeze({ on: false, control: false, lines: false, trails: false, shape: false, speed: false, heat: 0 });
/** What one tap on "Analiz" turns on. */
export const AN_PRESET = Object.freeze({ on: true, control: true, lines: true, trails: false, shape: true, speed: true, heat: 0 });
/** Desktop keys while the analysis view is on (the same letters as pitch-replay: C, D, T, H, S; K for speeds). */
export const AN_KEYS = Object.freeze({ c: 'control', d: 'lines', t: 'trails', h: 'heat', s: 'shape', k: 'speed' });
export const AN_TR = Object.freeze({ control: 'Alan kontrolü', lines: 'Savunma çizgisi', trails: 'Koşu izleri', shape: 'Takım şekli', speed: 'Hız', heat: 'Isı haritası' });
export const HEAT_TR = ['Kapalı', 'Ev sahibi', 'Deplasman', 'Topu süren'];

/**
 * Toggle one overlay (heat cycles off → home → away → carrier → off).
 * @param {typeof AN_OFF} o @param {string} k
 */
export function toggleAn(o, k) {
  if (k === 'heat') return Object.assign({}, o, { heat: ((o.heat | 0) + 1) % 4 });
  if (!(k in o)) return o;
  return Object.assign({}, o, { [k]: !o[k] });
}

/** Convex hull (Andrew's monotone chain), counter-clockwise, without collinear points. @param {number[][]} pts */
export function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/**
 * Team shape of the outfield players: width (across the pitch, y) × length (along it, x) in metres and the hull.
 * Fewer than 4 players (a red-card collapse, a set-piece wall) has no meaningful shape: null.
 * @param {number[][]} pts outfield positions [x, y]
 * @returns {{n:number, w:number, l:number, hull:number[][]}|null}
 */
export function shapeOf(pts) {
  if (pts.length < 4) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { n: pts.length, w: y1 - y0, l: x1 - x0, hull: hull(pts) };
}

/**
 * Defensive line: the outfield player nearest his own goal line; its height is his distance from that line.
 * @param {number[][]} pts outfield positions @param {number} ownGoalX 0 or 105
 * @returns {{x:number, h:number}|null}
 */
export function defLine(pts, ownGoalX) {
  if (pts.length < 4) return null;
  let best = null;
  for (const [x] of pts) { const h = Math.abs(x - ownGoalX); if (!best || h < best.h) best = { x, h }; }
  return best;
}

/**
 * Space control: each cell belongs to the side of the nearest player (keepers included); equal distance → nobody.
 * @param {{x:number,y:number,side:number}[]} players
 * @param {number} [cell] cell size in metres
 * @returns {{nx:number, ny:number, cell:number, g:Int8Array, share:number[]}|null}
 */
export function controlGrid(players, cell = 1.5) {
  if (players.filter((p) => p.side === 0).length < 3 || players.filter((p) => p.side === 1).length < 3) return null;
  const nx = Math.round(L / cell), ny = Math.round(W / cell), cx = L / nx, cy = W / ny;
  const g = new Int8Array(nx * ny); const n = [0, 0];
  for (let j = 0; j < ny; j++) {
    const y = (j + 0.5) * cy;
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * cx; let d0 = Infinity, d1 = Infinity;
      for (const p of players) { const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (p.side) { if (d < d1) d1 = d; } else if (d < d0) d0 = d; }
      const s = d0 < d1 ? 0 : d1 < d0 ? 1 : -1; g[j * nx + i] = s; if (s >= 0) n[s]++;
    }
  }
  const tot = n[0] + n[1] || 1;
  return { nx, ny, cell: cx, g, share: [n[0] / tot, n[1] / tot] };
}

/**
 * Merge a control grid into horizontal runs (row, first column, last column, side) so the overlay is a few hundred
 * ground quads instead of thousands of cells.
 * @param {{nx:number, ny:number, g:Int8Array}} cg @returns {number[][]}
 */
export function controlRuns(cg) {
  const out = [];
  for (let j = 0; j < cg.ny; j++) {
    let i0 = 0;
    for (let i = 1; i <= cg.nx; i++) {
      const s = cg.g[j * cg.nx + i0];
      if (i === cg.nx || cg.g[j * cg.nx + i] !== s) { if (s >= 0) out.push([j, i0, i - 1, s]); i0 = i; }
    }
  }
  return out;
}

/** Speed in km/h from a velocity in m/s. */
export const kmh = (vx, vy) => Math.hypot(vx || 0, vy || 0) * 3.6;

/**
 * Trail of one player over the last `secs` seconds of tape (frames are 0.1 s apart; jumps of a reset are cut).
 * @param {{frames:any[], index:(t:number)=>number}} tape @param {number} id @param {number} t @param {number} [secs]
 * @returns {number[][]} oldest first
 */
export function trailOf(tape, id, t, secs = 4) {
  const out = []; const F = tape.frames; let i = tape.index(t); if (i < 0) return out;
  let j = -1, last = null;
  for (; i >= 0 && F[i].t >= t - secs; i--) {
    const f = F[i]; j = f.ids[j] === id ? j : f.ids.indexOf(id); if (j < 0) break;
    const x = f.P[j * 3], y = f.P[j * 3 + 1];
    if (last && Math.hypot(x - last[0], y - last[1]) > 3) break;
    last = [x, y]; out.push(last);
  }
  return out.reverse();
}

/**
 * Distance covered and top speed per player, from tape frames as they are recorded. Top speed is taken over a 1 s
 * window (raw 0.1 s steps jitter), capped at a human 36 km/h; teleports (> 3 m in one frame) are ignored.
 */
export function createRunStats() {
  /** @type {Map<number,{m:number, top:number, side:number, hist:number[][]}>} */
  const R = new Map(); let lastT = -1;
  return {
    /** @param {{t:number, ids:number[], sides:Uint8Array|number[], P:Float32Array|number[], phase?:string}} f */
    push(f) {
      if (f.t <= lastT) return; lastT = f.t;
      for (let k = 0; k < f.ids.length; k++) {
        const id = f.ids[k], x = f.P[k * 3], y = f.P[k * 3 + 1];
        let r = R.get(id); if (!r) { r = { m: 0, top: 0, side: f.sides[k], hist: [] }; R.set(id, r); }
        const h = r.hist; const p = h[h.length - 1];
        if (p) { const d = Math.hypot(x - p[1], y - p[2]); if (d > 3) h.length = 0; else r.m += d; }
        h.push([f.t, x, y]); while (h.length > 11) h.shift();
        if (h.length === 11 && f.phase !== 'goal') { const a = h[0], dt = f.t - a[0]; if (dt > 0.5) r.top = Math.max(r.top, Math.min(36, kmh((x - a[1]) / dt, (y - a[2]) / dt))); }
      }
    },
    /** @param {number} id */
    get(id) { const r = R.get(id); return r ? { m: r.m, top: r.top } : { m: 0, top: 0 }; },
    /** Team distance in metres. @param {number} side */
    team(side) { let m = 0; for (const r of R.values()) if (r.side === side) m += r.m; return m; },
    /** Compact rows for the viz block: [[id, metres, km/h]]. */
    rows() { return [...R.entries()].filter(([, r]) => r.m > 0).map(([id, r]) => [id, Math.round(r.m), Math.round(r.top * 10) / 10]); },
    clear() { R.clear(); lastT = -1; },
  };
}

/**
 * Everything the overlay needs for one moment: per side the outfield points, shape, line and the control grid.
 * @param {{id:number,x:number,y:number,side:number}[]} players
 * @param {(id:number)=>boolean} isGk
 * @param {(side:number)=>number} ownGoalX
 * @param {{control?:boolean}} [o]
 */
export function analyse(players, isGk, ownGoalX, o = {}) {
  const sides = [0, 1].map((s) => {
    const pts = players.filter((p) => p.side === s && !isGk(p.id)).map((p) => [p.x, p.y]);
    return { shape: shapeOf(pts), line: defLine(pts, ownGoalX(s)) };
  });
  return { sides, control: o.control ? controlGrid(players) : null };
}

/** Turkish metres label: "25 m". */
export const mText = (v) => `${Math.round(v)} m`;
/** Turkish km label with a decimal comma: "10,4 km". */
export const kmText = (m) => `${(m / 1000).toFixed(1).replace('.', ',')} km`;

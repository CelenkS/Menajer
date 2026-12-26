// Pitch control + threat grid (our own, xT-style). An ~8.8 × 8.5 m grid (12 × 8 cells) holds, for each cell, who gets there
// first (time-to-reach of the nearest man of each side: reaction + run at his top speed) as a control value 0..1 for
// side 0, refreshed at most every 0.6 s of match time. Threat per cell is the possession value of the cell in each
// side's attacking frame (model.pv). The look-ahead reads "how much is there to gain / lose here", and support runs can
// ask for the best open cell near a player (bestSupportCell; the team brain may call it). Pure apart from the cache.
import { L, W, clamp, hyp, sig } from './geom.js';
import { pv } from './model.js';

export const PC = { NX: 12, NY: 8, DX: L / 12, DY: W / 8, EVERY: 0.6, K: 2.2 };
const PX = new Float64Array(22), PY = new Float64Array(22), PR = new Float64Array(22), PV = new Float64Array(22), PS = new Int8Array(22);

function compute(m) {
  const { NX, NY, DX, DY, K } = PC; const g = new Float32Array(NX * NY);
  let n = 0; for (const p of m.ps) { if (p.off || n >= 22) continue; PX[n] = p.x; PY[n] = p.y; PR[n] = 0.3 - 0.15 * (p.e.ant || 0.5); PV[n] = 1 / (p.vmax || 7); PS[n] = p.side; n++; }
  for (let j = 0; j < NY; j++) {
    const y = (j + 0.5) * DY;
    for (let i = 0; i < NX; i++) {
      const x = (i + 0.5) * DX; let t0 = 99, t1 = 99;
      for (let k = 0; k < n; k++) {
        const dx = PX[k] - x, dy = PY[k] - y; const t = PR[k] + Math.sqrt(dx * dx + dy * dy) * PV[k];
        if (PS[k] === 0) { if (t < t0) t0 = t; } else if (t < t1) t1 = t;
      }
      g[j * NX + i] = sig(K * (t1 - t0));
    }
  }
  return g;
}

/** The control grid for the current moment (cached for PC.EVERY seconds). */
export function controlGrid(m) {
  const c = m._pc;
  if (c && m.clock - c.t < PC.EVERY && c.t <= m.clock) return c.g;
  const g = compute(m); m._pc = { t: m.clock, g }; return g;
}

/** Control of side at world (x, y): 0..1 (bilinear-free nearest cell; cheap). */
export function controlAt(m, side, x, y) {
  const g = controlGrid(m);
  const i = clamp(Math.floor(x / PC.DX), 0, PC.NX - 1), j = clamp(Math.floor(y / PC.DY), 0, PC.NY - 1);
  const v = g[j * PC.NX + i]; return side === 0 ? v : 1 - v;
}

/** Threat of world (x, y) for side: its possession value there in the side's attacking frame. */
export function threatAt(m, side, x, y) { const [a, b] = m.tf(side, x, y); return pv(a, b); }

/**
 * Danger of losing the ball at world (x, y) for side: the opponent's value of a ball won there, raised where the
 * opponent also controls the space around it (a counter has room), lowered where we do (we win it back).
 */
export function lossDanger(m, side, x, y) {
  const [a, b] = m.tf(1 - side, x, y);
  const ctl = controlAt(m, 1 - side, x, y);
  return pv(a, b) * (0.75 + 0.5 * ctl);
}

/**
 * Best open cell for a supporting run by p: within `rad` metres, high our-control × threat, not offside-deep. Returns
 * {x, y, v} in world coordinates or null. The team brain can call this; it does not move anyone itself.
 */
export function bestSupportCell(m, p, rad = 18, maxA = L - 6) {
  const g = controlGrid(m); const { NX, NY, DX, DY } = PC; let best = null, bv = -1;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = (i + 0.5) * DX, y = (j + 0.5) * DY; const d = hyp(x - p.x, y - p.y); if (d > rad) continue;
    const [a] = m.tf(p.side, x, y); if (a > maxA) continue;
    const c = p.side === 0 ? g[j * NX + i] : 1 - g[j * NX + i];
    const v = c * threatAt(m, p.side, x, y) * (1 - 0.012 * d);
    if (v > bv) { bv = v; best = { x, y, v }; }
  }
  return best;
}

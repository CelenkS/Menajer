// Menajer 26 match engine: shared geometry, constants and seeded RNG.
// All simulation randomness goes through makeRng (deterministic, seedable).

/** Pitch length (m), width (m), centre y. */
export const L = 105, W = 68, CY = 34;
/** Goal half-width (m) and crossbar height (m). */
export const GOAL_HW = 3.66, BAR = 2.44;
/** Penalty area depth and half-width; six-yard box. */
export const BOX_D = 16.5, BOX_HW = 20.16, SIX_D = 5.5, SIX_HW = 9.16;
/** Engine tick in seconds of match time (state is updated at 10 Hz). */
export const DT = 0.1;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sig = (x) => 1 / (1 + Math.exp(-x));
export const hyp = (a, b) => Math.sqrt(a * a + b * b);
export const dist = (a, b) => hyp(a.x - b.x, a.y - b.y);
export const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };

/**
 * Distance from point P to segment A-B and the projection parameter (0..1 clamped, raw).
 * @returns {[number, number]} [distance, rawParam]
 */
export function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
  const vv = vx * vx + vy * vy || 1e-9;
  const c = (vx * wx + vy * wy) / vv;
  const t = c < 0 ? 0 : c > 1 ? 1 : c;
  return [hyp(px - (ax + t * vx), py - (ay + t * vy)), c];
}

/** Is a team-frame point inside the opponent penalty area (attacking toward x=105)? */
export const inBox = (ax, ay) => ax >= L - BOX_D && Math.abs(ay - CY) <= BOX_HW;
export const inOwnBox = (ax, ay) => ax <= BOX_D && Math.abs(ay - CY) <= BOX_HW;

/**
 * Small, fast seeded PRNG (sfc32) with helpers.
 * @param {number|string} seed
 */
export function makeRng(seed) {
  let h = 1779033703 ^ String(seed).length;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  const mix = () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; };
  let a = mix(), b = mix(), c = mix(), d = mix();
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  const r = /** @type {any} */ (next);
  r.range = (lo, hi) => lo + (hi - lo) * next();
  r.int = (lo, hi) => lo + Math.floor((hi - lo + 1) * next());
  r.pick = (arr) => arr[Math.floor(next() * arr.length)];
  r.chance = (p) => next() < p;
  r.gauss = () => { let u = 0, v = 0; while (u === 0) u = next(); v = next(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * v); };
  /** Weighted pick: items[i] chosen with weight w[i]. Returns index. */
  r.wpick = (w) => { let s2 = 0; for (const x of w) s2 += x > 0 ? x : 0; let u = next() * s2; for (let i = 0; i < w.length; i++) { const x = w[i] > 0 ? w[i] : 0; if ((u -= x) <= 0) return i; } return w.length - 1; };
  r.fork = (tag) => makeRng(String(seed) + ':' + tag);
  return r;
}

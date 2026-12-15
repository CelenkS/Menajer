/**
 * Deterministic seeded RNG with named, split streams (T1).
 *
 * Every simulation random number goes through here. Streams are independent so that, for example,
 * adding a transfer-AI roll does not change match results. Stream state lives inside the World
 * (`W.rng[name] = {s}`), so saves resume the exact sequence.
 *
 * Usage:
 *   import { stream, seedFor, rngFrom } from '../core/rng.js';
 *   const r = stream(W, 'transfers');  r.int(1, 6);  r.pick(arr);  r.chance(0.3);
 *   const matchSeed = seedFor(W, 'match', fixture.id);   // order-independent, replayable
 *   const local = rngFrom(matchSeed);                      // ephemeral stream (not saved)
 * @module core/rng
 */

/** FNV-1a 32-bit hash over any number of parts (strings/numbers). */
export function hash32(...parts) {
  let h = 2166136261 >>> 0;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= 0x7c; h = Math.imul(h, 16777619); // separator
  }
  // final avalanche (murmur3 fmix)
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Small fast PRNG (mulberry32). State = one uint32 stored in `holder.s`.
 */
export class Rng {
  /** @param {{s:number}} holder mutable state holder (may live inside the World) */
  constructor(holder) { this.h = holder; }
  /** @returns {number} float in [0,1) */
  next() {
    let a = (this.h.s = (this.h.s + 0x6D2B79F5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** integer in [a, b] inclusive */
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  /** float in [a, b) */
  float(a = 0, b = 1) { return a + this.next() * (b - a); }
  /** true with probability p */
  chance(p) { return this.next() < p; }
  /** random element (undefined for empty) */
  pick(arr) { return arr.length ? arr[Math.floor(this.next() * arr.length)] : undefined; }
  /**
   * Weighted pick.
   * @template T @param {T[]} arr @param {(x:T, i:number)=>number} [w] weight fn (default: x is [item, weight] pair → returns item)
   */
  weighted(arr, w) {
    let tot = 0; const ws = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) { const v = w ? w(arr[i], i) : arr[i][1]; ws[i] = v > 0 ? v : 0; tot += ws[i]; }
    if (tot <= 0) return w ? arr[0] : arr[0] && arr[0][0];
    let r = this.next() * tot;
    for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r < 0) return w ? arr[i] : arr[i][0]; }
    return w ? arr[arr.length - 1] : arr[arr.length - 1][0];
  }
  /** in-place Fisher–Yates shuffle; returns arr */
  shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }
  /** standard normal × sd + mean (Box–Muller) */
  normal(mean = 0, sd = 1) { let u = 0; while (u === 0) u = this.next(); const v = this.next(); return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  /** normal clamped to [lo, hi] */
  normalC(mean, sd, lo, hi) { const x = this.normal(mean, sd); return x < lo ? lo : x > hi ? hi : x; }
  /** Poisson sample (Knuth; fine for small lambda) */
  poisson(lambda) { const L = Math.exp(-lambda); let k = 0, p = 1; do { k++; p *= this.next(); } while (p > L); return k - 1; }
  /** derive an independent child Rng (ephemeral) */
  split(name) { return new Rng({ s: hash32(this.h.s, name) | 0 }); }
}

/** Ephemeral Rng from a seed (not saved anywhere). */
export function rngFrom(seed) { return new Rng({ s: (seed >>> 0) | 0 }); }

const cache = new WeakMap();
/**
 * Named persistent stream bound to the World. State is stored in W.rng[name].
 * @param {{seed:number, rng:Object<string,{s:number}>}} W
 * @param {string} name e.g. 'world', 'transfers', 'injuries', 'draw', 'match', 'news', 'youth', 'ai'
 * @returns {Rng}
 */
export function stream(W, name) {
  let m = cache.get(W);
  if (!m) { m = new Map(); cache.set(W, m); }
  let r = m.get(name);
  if (r && r.h === W.rng[name]) return r;
  if (!W.rng[name]) W.rng[name] = { s: hash32(W.seed, 'stream', name) | 0 };
  r = new Rng(W.rng[name]);
  m.set(name, r);
  return r;
}

/** Order-independent deterministic seed from the world seed plus parts (e.g. match seed per fixture). */
export function seedFor(W, ...parts) { return hash32(W.seed, ...parts); }

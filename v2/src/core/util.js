/**
 * Small pure helpers (T1).
 * @module core/util
 */
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const round = (v, step = 1) => Math.round(v / step) * step;
export const sum = (arr, f = x => x) => { let s = 0; for (const x of arr) s += f(x); return s; };
export const avg = (arr, f = x => x) => (arr.length ? sum(arr, f) / arr.length : 0);
export const by = (f, dir = 1) => (a, b) => (f(a) < f(b) ? -dir : f(a) > f(b) ? dir : 0);
export function groupBy(arr, f) { const m = {}; for (const x of arr) { const k = f(x); (m[k] || (m[k] = [])).push(x); } return m; }
export function topN(arr, n, f) { return arr.slice().sort((a, b) => f(b) - f(a)).slice(0, n); }
/** Round money to a "nice" value (2 significant-ish digits). */
export function niceMoney(v) {
  if (v <= 0) return 0;
  const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1));
  return Math.round(v / mag) * mag;
}
/** Age in whole years at an ISO date. */
export function ageOn(born, date) {
  const by = +born.slice(0, 4), bm = +born.slice(5, 7), bd = +born.slice(8, 10);
  const y = +date.slice(0, 4), m = +date.slice(5, 7), d = +date.slice(8, 10);
  let a = y - by; if (m < bm || (m === bm && d < bd)) a--; return a;
}
/** Deep clone for plain JSON data. */
export const clone = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

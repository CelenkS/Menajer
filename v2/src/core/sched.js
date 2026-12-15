/**
 * Cooperative scheduling helpers (T1): long jobs are written as generators that `yield` at safe points;
 * runSliced runs them in ~sliceMs slices and gives the event loop (UI paint, input) a turn in between.
 * Synchronous callers use drain() and get the same result without yielding.
 * @module core/sched
 */

/** Yield to the event loop (browser: lets the UI paint; node: next macrotask). */
export const yieldNow = () => new Promise(r => (typeof setTimeout === 'function' ? setTimeout(r, 0) : r()));

/** Run a generator to completion synchronously. */
export function drain(gen) { let r; do r = gen.next(); while (!r.done); return r.value; }

/**
 * Run a generator, yielding to the event loop every ~sliceMs.
 * @param {Generator} gen
 * @param {{sliceMs?:number, onTick?:(v:any)=>void}} [o] onTick receives the last yielded value at each pause
 */
export async function runSliced(gen, { sliceMs = 40, onTick } = {}) {
  let t = Date.now(), r;
  for (;;) {
    r = gen.next();
    if (r.done) return r.value;
    if (Date.now() - t >= sliceMs) { if (onTick) onTick(r.value); await yieldNow(); t = Date.now(); }
  }
}

// Pure helpers for kx tables (no DOM): multi-column sort, header-click sort rules, saved column sets.
// Unit-tested in tests/ui-units.test.mjs.

/** @typedef {{k:string, dir:1|-1}} SortKey */

/**
 * Sort rows by a list of keys (first is primary). Missing values (null/undefined/NaN) always go last.
 * @param {any[]} rows @param {{k:string, sort?:(r:any)=>any}[]} cols @param {SortKey[]} keys
 */
export function sortRows(rows, cols, keys) {
  const fs = (keys || []).map((s) => ({ f: cols.find((c) => c.k === s.k)?.sort, d: s.dir })).filter((x) => x.f);
  if (!fs.length) return rows.slice();
  const miss = (v) => v == null || (typeof v === 'number' && Number.isNaN(v));
  return rows.map((r, i) => ({ r, i })).sort((A, B) => {
    for (const { f, d } of fs) {
      const x = f(A.r), y = f(B.r);
      if (miss(x) || miss(y)) { if (miss(x) && miss(y)) continue; return miss(x) ? 1 : -1; }
      const c = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'tr') : x < y ? -1 : x > y ? 1 : 0;
      if (c) return c * d;
    }
    return A.i - B.i;
  }).map((x) => x.r);
}

/**
 * The sort after a header click. Plain click: that column becomes the only key (clicking the primary again flips it).
 * Shift click: add the column as a further key, or flip it if already there; at most three keys.
 * First click direction: numbers high to low, text A to Z.
 * @param {SortKey[]} cur @param {string} k @param {{shift?:boolean, num?:boolean}} [o] @returns {SortKey[]}
 */
export function nextSort(cur, k, o = {}) {
  const first = /** @type {1|-1} */ (o.num ? -1 : 1);
  const list = (cur || []).slice();
  const i = list.findIndex((s) => s.k === k);
  if (o.shift) {
    if (i >= 0) { list[i] = { k, dir: /** @type {1|-1} */ (-list[i].dir) }; return list; }
    return [...list, { k, dir: first }].slice(-3);
  }
  if (i === 0) return [{ k, dir: /** @type {1|-1} */ (-list[0].dir) }];
  return [{ k, dir: first }];
}

/**
 * Turn a column on or off in a saved set. Turning on puts it back where the catalogue has it relative to its neighbours.
 * Sticky (always shown) columns cannot be turned off.
 * @param {string[]} show @param {string} k @param {boolean} on @param {{k:string, sticky?:boolean}[]} cols
 */
export function toggleCol(show, k, on, cols) {
  if (!on) return cols.find((c) => c.k === k)?.sticky ? show.slice() : show.filter((x) => x !== k);
  if (show.includes(k)) return show.slice();
  const order = cols.map((c) => c.k); const at = order.indexOf(k);
  const out = show.slice();
  let idx = out.length;
  for (let j = 0; j < out.length; j++) { if (order.indexOf(out[j]) > at) { idx = j; break; } }
  out.splice(idx, 0, k);
  return out;
}

/** Read a saved column set; falls back to `def` and drops keys the catalogue no longer has. */
export function loadCols(store, id, def, cols) {
  try {
    const v = JSON.parse(store?.getItem('menajer2_kxcols_' + id) || 'null');
    if (Array.isArray(v)) { const ok = v.filter((k) => cols.some((c) => c.k === k)); if (ok.length) return ok; }
  } catch { /* default */ }
  return def.slice();
}
export function saveCols(store, id, show) { try { store?.setItem('menajer2_kxcols_' + id, JSON.stringify(show)); } catch { /* storage full or blocked */ } }
export function resetCols(store, id) { try { store?.removeItem('menajer2_kxcols_' + id); } catch { /* ignore */ } }

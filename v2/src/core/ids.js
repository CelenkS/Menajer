/**
 * Integer ids (T1). One global sequence per World (`W.seq`), so an id is unique across all tables.
 * @module core/ids
 */

/** @param {{seq:number}} W @returns {number} a fresh id */
export function nextId(W) { return W.seq++; }

/** Reserve `n` consecutive ids; returns the first. */
export function reserveIds(W, n) { const first = W.seq; W.seq += n; return first; }

/** Make sure W.seq is above every id in the world tables (after imports/migrations). */
export function fixSeq(W) {
  let max = 0;
  for (const t of ['clubs', 'players', 'people', 'comps', 'fixtures']) for (const k in W[t]) if (+k > max) max = +k;
  for (const m of W.inbox || []) if (m.id > max) max = m.id;
  for (const n of W.news || []) if (n.id > max) max = n.id;
  if (W.seq <= max) W.seq = max + 1;
  return W.seq;
}

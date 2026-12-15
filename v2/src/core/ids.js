/**
 * Integer ids (T1). One global sequence per World (`W.seq`), so an id is unique across all tables.
 * `W.nextId` is kept equal to `W.seq` because T4's career code (career/util.js newEntityId) allocates
 * player/person ids from `W.nextId++`; both counters always move together.
 * @module core/ids
 */

/** @param {{seq:number, nextId?:number}} W @returns {number} a fresh id */
export function nextId(W) {
  const id = Math.max(W.seq, W.nextId || 0);
  W.seq = W.nextId = id + 1;
  return id;
}

/** Reserve `n` consecutive ids; returns the first. */
export function reserveIds(W, n) { const first = Math.max(W.seq, W.nextId || 0); W.seq = W.nextId = first + n; return first; }

/** Re-sync after other code used `W.nextId++`. */
export function syncSeq(W) { const v = Math.max(W.seq, W.nextId || 0); W.seq = W.nextId = v; return v; }

/** Make sure W.seq is above every id in the world tables (after imports/migrations). */
export function fixSeq(W) {
  let max = 0;
  for (const t of ['clubs', 'players', 'people', 'comps', 'fixtures']) for (const k in W[t]) if (+k > max) max = +k;
  for (const m of W.inbox || []) if (m.id > max) max = m.id;
  for (const n of W.news || []) if (n.id > max) max = n.id;
  if (W.seq <= max) W.seq = max + 1;
  syncSeq(W);
  return W.seq;
}

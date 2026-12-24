/**
 * Culturally appropriate name generation (T1) from data/names/<style>.json (original lists).
 * @module world/names
 */

/**
 * @param {import('../core/rng.js').Rng} rng
 * @param {{first:string[], last:string[], nick?:string[]}} pool
 * @param {{used?:Set<string>, nickChance?:number, avoid?:Set<string>}} [opt] used = last names already in the squad (avoid duplicates);
 *   avoid = full names never to produce (real players' names: generated people stay fictional)
 * @returns {{first:string, last:string, name:string, short:string}}
 */
export function makeName(rng, pool, opt = {}) {
  if (opt.avoid && opt.avoid.size) {
    const { avoid, ...rest } = opt;
    let n = makeName(rng, pool, rest);
    for (let i = 0; i < 8 && avoid.has(n.name); i++) n = makeName(rng, pool, rest);
    return n;
  }
  if (pool.nick && rng.chance(opt.nickChance ?? 0.12)) {
    const n = rng.pick(pool.nick);
    if ((!opt.used || !opt.used.has(n)) && !famous(n)) { opt.used && opt.used.add(n); return { first: '', last: n, name: n, short: n }; }
  }
  let last = rng.pick(pool.last);
  for (let i = 0; i < 6 && ((opt.used && opt.used.has(last)) || famous(last)); i++) last = rng.pick(pool.last);
  if (famous(last)) { const ok = pool.last.filter((x) => !famous(x)); if (ok.length) last = rng.pick(ok); }
  opt.used && opt.used.add(last);
  const first = rng.pick(pool.first);
  // Spanish-speaking double surnames occasionally; Brazilian two-word first names occasionally
  return { first, last, name: `${first} ${last}`, short: `${first[0]}. ${last}` };
}

/**
 * Distinctive surnames of the best-known real players: a generated "first name + one of these" reads like a real
 * star with the first name swapped, so generated people never take them (re-picked like a squad duplicate).
 * Derived from the data pack, no list in code: the FAMOUS_TOP most valuable players (peak value) whose surname is
 * rare in the pack (at most FAMOUS_RARE players carry it; common surnames such as a García stay in the pools). One-word
 * names (nicknames) of those players are left out of the nickname draw the same way.
 */
const FAMOUS_TOP = 600, FAMOUS_RARE = 6;
let FAMOUS = new Set(); let famousOf = null;
/** A surname (or its last word: "da Silva", double surnames) on the famous list. */
const famous = (l) => FAMOUS.size > 0 && (FAMOUS.has(l) || FAMOUS.has(l.slice(l.lastIndexOf(' ') + 1)));
/** @param {{players:Array}} [db] data/db.json (rows [id, name, born, pos, foot, height, nat, value, peakValue, …]) */
export function setFamous(db) {
  if (!db || !Array.isArray(db.players)) return FAMOUS;
  if (famousOf === db) return FAMOUS;
  const lastOf = (nm) => { const w = String(nm || '').trim().split(/\s+/); return w[w.length - 1]; };
  const n = new Map();
  for (const r of db.players) { const l = lastOf(r[1]); if (l) n.set(l, (n.get(l) || 0) + 1); }
  const top = db.players.slice().sort((a, b) => (b[8] || 0) - (a[8] || 0)).slice(0, FAMOUS_TOP);
  const out = new Set();
  for (const r of top) { const l = lastOf(r[1]); if (l && (n.get(l) || 0) <= FAMOUS_RARE) out.add(l); }
  FAMOUS = out; famousOf = db;
  return FAMOUS;
}

/** Pick a name style for a nationality code via W.countries. */
export const styleOf = (W, nat) => (W.countries[nat] && W.countries[nat].nameStyle) || 'en';

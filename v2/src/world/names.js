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
    if (!opt.used || !opt.used.has(n)) { opt.used && opt.used.add(n); return { first: '', last: n, name: n, short: n }; }
  }
  let last = rng.pick(pool.last);
  for (let i = 0; i < 6 && opt.used && opt.used.has(last); i++) last = rng.pick(pool.last);
  opt.used && opt.used.add(last);
  const first = rng.pick(pool.first);
  // Spanish-speaking double surnames occasionally; Brazilian two-word first names occasionally
  return { first, last, name: `${first} ${last}`, short: `${first[0]}. ${last}` };
}

/** Pick a name style for a nationality code via W.countries. */
export const styleOf = (W, nat) => (W.countries[nat] && W.countries[nat].nameStyle) || 'en';

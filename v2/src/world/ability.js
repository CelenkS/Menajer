/**
 * Ability model (T1): how attributes turn into current ability (CA, 1–200) per position.
 *
 * CA = CA_PER_POINT × M + CA_OFFSET = 15 × M − 30, where M is the importance-weighted mean of the 1–20 attributes
 * for the player's best natural position (attribute scale v2, Dec 2026: before it was CA = 10 × M, which put the
 * whole world's key attributes near 20). So CA 190 (world elite) ≈ M 14.7, key attributes 17–19; CA 165 (top Süper Lig
 * star) ≈ M 13, key 15–17; CA 125 (mid-table) ≈ M 10.3, key 12–14; CA 95 ≈ M 8.3. Use levelOfCA()/caOfLevel()
 * and CA_PER_POINT instead of "÷ 10". Every team must use these functions instead of re-deriving ability:
 *   - computeCA(p)            → number 1..200 (store it in p.ca after changing attributes)
 *   - abilityAt(p, pos)       → ability in a given position incl. familiarity penalty (for lineups/AI)
 *   - rawAbility(at, pos)     → no familiarity penalty
 *   - fitAttributes(...)      → build/scale an attribute set so that computeCA hits a target exactly (generation, regens)
 * @module world/ability
 */
import { ATTRS, ATTR_GK, POSITIONS } from './schema.js';

const W = (o, rest = 0.05) => { const w = {}; for (const k of ATTRS) w[k] = o[k] ?? (ATTR_GK.includes(k) ? 0 : rest); return w; };
const SIDE_BACK = { tck: .8, mar: .7, pos: .75, cro: .65, pac: .85, acc: .8, sta: .85, wor: .8, ant: .6, dec: .55, tea: .65, dri: .45, pas: .55, fir: .5, tec: .45, agi: .55, otb: .4, con: .6, bal: .45, str: .35, hea: .35, jum: .3, nat: .35, cmp: .4, bra: .4 };
const WING_BACK = { cro: .8, dri: .6, pac: .85, acc: .85, sta: .95, wor: .85, tck: .6, mar: .5, pos: .55, otb: .6, pas: .55, tec: .55, fir: .55, tea: .65, dec: .5, agi: .6, ant: .55, bal: .45, nat: .4, vis: .35 };
const WIDE_MID = { cro: .85, pas: .7, dri: .7, pac: .8, acc: .8, sta: .85, wor: .8, tec: .65, fir: .65, tea: .7, otb: .65, dec: .6, tck: .4, agi: .65, vis: .55, cmp: .45, bal: .5, ant: .5, fla: .45, nat: .4, pos: .35, lon: .4, fin: .35 };
const WINGER = { dri: .95, acc: .9, pac: .9, tec: .8, fir: .75, agi: .8, otb: .75, fla: .75, cro: .65, fin: .65, pas: .6, vis: .55, bal: .65, cmp: .6, dec: .6, lon: .5, wor: .45, sta: .55, ant: .5, tea: .4, nat: .35, str: .25, hea: .2 };

/** Importance (0..1) of each attribute per position. Unlisted outfield attributes weigh 0.05; GK attributes weigh 0 for outfielders. */
export const POS_WEIGHTS = {
  GK: (() => { const w = W({ ref: 1, han: .9, one: .85, aer: .8, cmd: .75, kic: .5, thr: .45, com: .6, pos: .8, con: .7, dec: .6, ant: .55, cmp: .55, agi: .8, jum: .5, acc: .35, rus: .3, pun: .05, ecc: 0, bra: .4, fir: .2, pas: .25, str: .3, bal: .3, sta: .2, pac: .2, nat: .3 }, 0.02); return w; })(),
  DC: W({ mar: .95, tck: .95, hea: .9, pos: 1, jum: .8, str: .8, ant: .8, con: .75, dec: .65, bra: .65, cmp: .55, com: .5, pac: .55, acc: .5, agg: .45, bal: .45, pas: .4, fir: .35, tec: .25, tea: .5, wor: .45, sta: .45, nat: .3, ldr: .3, agi: .35 }),
  DL: W(SIDE_BACK), DR: W(SIDE_BACK), WBL: W(WING_BACK), WBR: W(WING_BACK),
  DM: W({ tck: .85, mar: .7, pos: .95, ant: .85, pas: .75, dec: .85, tea: .8, wor: .8, con: .75, sta: .75, str: .6, fir: .6, cmp: .7, vis: .5, tec: .5, agg: .5, bal: .5, hea: .45, bra: .5, jum: .35, acc: .4, pac: .35, nat: .35, com: .4, agi: .4 }),
  MC: W({ pas: .95, dec: .85, vis: .75, fir: .8, tec: .75, tea: .8, wor: .75, sta: .8, ant: .65, cmp: .7, pos: .6, otb: .6, lon: .5, tck: .5, dri: .55, bal: .5, agi: .5, fla: .45, acc: .45, pac: .4, con: .55, str: .4, nat: .4, mar: .3 }),
  ML: W(WIDE_MID), MR: W(WIDE_MID), AML: W(WINGER), AMR: W(WINGER),
  AMC: W({ pas: .85, vis: .95, tec: .9, fir: .85, dri: .75, fla: .8, dec: .8, cmp: .75, otb: .8, lon: .65, fin: .6, agi: .7, acc: .6, bal: .6, ant: .65, tea: .55, wor: .45, sta: .5, pac: .5, str: .25, nat: .35 }),
  ST: W({ fin: 1, otb: .9, cmp: .85, fir: .75, hea: .7, ant: .8, dec: .65, tec: .65, acc: .8, pac: .75, str: .65, dri: .6, bal: .6, agi: .6, jum: .55, lon: .45, pas: .45, bra: .45, tea: .35, wor: .4, sta: .5, vis: .35, nat: .35, fla: .4 })
};
// precomputed arrays for speed
const PW = {};
for (const pos of POSITIONS) {
  const w = POS_WEIGHTS[pos]; const keys = [], ws = []; let tot = 0;
  for (const k of ATTRS) if (w[k] > 0) { keys.push(k); ws.push(w[k]); tot += w[k]; }
  PW[pos] = { keys, ws, tot };
}

/** CA points per point of the weighted attribute mean (attribute scale v2). */
export const CA_PER_POINT = 15;
/** CA at weighted mean 0 (attribute scale v2). */
export const CA_OFFSET = -30;
/** Attribute scale version stored in W.ext.atScale. */
export const AT_SCALE = 2;
/** CA of a weighted attribute mean M (1..20). */
export const caOfLevel = m => CA_PER_POINT * m + CA_OFFSET;
/** Weighted attribute mean M that gives a CA. */
export const levelOfCA = ca => (ca - CA_OFFSET) / CA_PER_POINT;

/** Weighted attribute mean (1..20) of an attribute set in a position. */
export function attrLevel(at, pos) {
  const { keys, ws, tot } = PW[pos] || PW.MC;
  let s = 0; for (let i = 0; i < keys.length; i++) s += at[keys[i]] * ws[i];
  return s / tot;
}

/** Ability (1..200) of an attribute set in a position, ignoring familiarity. */
export function rawAbility(at, pos) {
  return Math.max(1, caOfLevel(attrLevel(at, pos)));
}

/** Familiarity factor from posR (1..20): 20 → 1, 18 → .97, 15 → .91, 10 → .82, 5 → .70, missing → .55 */
export function famFactor(r) { if (!r || r < 1) return 0.55; if (r >= 20) return 1; return 0.55 + 0.45 * Math.pow((r - 1) / 19, 0.7); }

/** Ability in a position including familiarity (1..200). */
export function abilityAt(p, pos) {
  let a = rawAbility(p.at, pos) * famFactor(p.posR ? p.posR[pos] : (p.pos[0] === pos ? 20 : 0));
  if (pos !== 'GK' && p.pos[0] === 'GK') a *= 0.5;
  return a;
}

/** CA: best raw ability among natural positions (posR ≥ 18), rounded, 1..200. */
export function computeCA(p) {
  let best = 0;
  const cand = p.posR ? Object.keys(p.posR).filter(k => p.posR[k] >= 18) : p.pos;
  for (const pos of cand.length ? cand : p.pos) { const a = rawAbility(p.at, pos); if (a > best) best = a; }
  return Math.max(1, Math.min(200, Math.round(best)));
}

/** Positions sorted by ability (with familiarity), best first: [{pos, a}] */
export function bestPositions(p, n = 3) {
  return POSITIONS.map(pos => ({ pos, a: abilityAt(p, pos) })).sort((x, y) => y.a - x.a).slice(0, n);
}

/**
 * Shift a "shape" (attribute → real value before rounding) by a common offset so computeCA of the rounded,
 * clamped result equals `target` (binary search). Mutates and returns `at` with integers 1..20.
 * Attributes listed in `fixed` keep their value (e.g. GK attributes of outfielders).
 * @param {Object<string,number>} shape
 * @param {string} pos
 * @param {number} target CA 1..200
 * @param {Set<string>} [fixed]
 */
const SOFT_TOP = 16, SOFT_K = 0.8;
export function fitAttributes(shape, pos, target, fixed) {
  const at = {};
  // soft ceiling: above SOFT_TOP each extra point counts SOFT_K, so 19–20 stay rare (world-class specialities only)
  const top = x => (x > SOFT_TOP ? SOFT_TOP + (x - SOFT_TOP) * SOFT_K : x);
  const apply = off => { for (const k of ATTRS) { if (fixed && fixed.has(k)) { at[k] = Math.max(1, Math.min(20, Math.round(shape[k]))); continue; } const v = Math.round(top(shape[k] + off)); at[k] = v < 1 ? 1 : v > 20 ? 20 : v; } return rawAbility(at, pos); };
  let lo = -20, hi = 20;
  for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (apply(mid) < target) lo = mid; else hi = mid; }
  apply(hi);
  return at;
}

/**
 * Save migration to attribute scale v2: each player keeps his CA and his relative profile (strengths and weaknesses,
 * widened by 15 %), but the attributes are refitted to the v2 scale, so a CA 170 player drops from key 20s to 15–17.
 * GK attributes of outfielders keep their (low) values. Mutates W; sets W.ext.atScale. About 0.2 s for 33 k players.
 * @returns {number} players migrated
 */
export function migrateAttributeScale(W) {
  W.ext ||= {};
  if (W.ext.atScale === AT_SCALE) return 0;
  let n = 0;
  for (const id in W.players) {
    const p = W.players[id]; if (!p || !p.at || !p.pos) continue;
    const gk = p.pos[0] === 'GK';
    // the position computeCA uses
    const cand = p.posR ? Object.keys(p.posR).filter(k => p.posR[k] >= 18) : p.pos;
    let pos = p.pos[0], best = -1;
    for (const q of cand.length ? cand : p.pos) { const a = attrLevel(p.at, q); if (a > best) { best = a; pos = q; } }
    const oldM = best, newM = levelOfCA(p.ca ?? caOfLevel(oldM));
    const shape = {}, fixed = new Set();
    for (const k of ATTRS) {
      const v = p.at[k]; if (v == null) continue;
      if (!gk && ATTR_GK.includes(k)) { shape[k] = v; fixed.add(k); continue; }
      // integer attributes share fractions, so they would all round at the same offset (CA jumps of 5+):
      // a small deterministic jitter per player and attribute spreads the rounding points
      const j = ((Math.imul(+id + 1, 2654435761) ^ Math.imul(ATTRS.indexOf(k) + 7, 40503)) >>> 0) / 4294967296 - 0.5;
      shape[k] = newM + (v - oldM) * 1.15 + j * 0.8;
    }
    const target = p.ca ?? computeCA(p);
    p.at = fitAttributes(shape, pos, target, fixed);
    // rounding steps can overshoot by a few CA: nudge single attributes (most important first) to land within ±1
    const order = PW[pos].keys.map((k, i) => [k, PW[pos].ws[i]]).filter(([k]) => !fixed.has(k)).sort((a, b) => b[1] - a[1]);
    for (let step = 0, i = 0; step < 60; step++) {
      const d = computeCA(p) - target; if (Math.abs(d) <= 1) break;
      for (let tries = 0; tries < order.length; tries++, i++) {
        const k = order[i % order.length][0], v = p.at[k];
        if (d > 0 ? v > 1 : v < 20) { p.at[k] = v - Math.sign(d); i++; break; }
      }
    }
    p.ca = computeCA(p);
    n++;
  }
  W.ext.atScale = AT_SCALE;
  return n;
}

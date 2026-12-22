/**
 * The assistant's line-up advice for the user's club ("En iyi 11" on the tactics screen).
 * Compares the CURRENT XI with the available squad and proposes only meaningful changes, ranked by impact:
 * an empty slot or an unavailable starter (injured / suspended / gone) always; otherwise a newcomer only when he is
 * clearly better in that slot (role rating × condition, the same measure the engine's picker uses) or the starter is
 * clearly tired and a fresher option exists. Moving players around inside the XI never counts as a change.
 * The assistant's quality sets how big a gap he calls (a good one sees smaller real gaps, a poor one only the obvious),
 * and at most MAX_OPTIONAL optional changes are suggested (holes are always filled).
 * @module game/xi-advice
 */
import { roleRating } from '../match/roles.js';
import { availablePlayers } from './tactics.js';
import { unavailable } from './selectors.js';

export const MAX_OPTIONAL = 4;
/** Rating gap (1–20 scale) the assistant calls a real upgrade, by his quality (1..20, 10 = average). */
export const gapFor = (q = 10) => Math.max(0.5, Math.min(1.6, 0.9 - (q - 10) * 0.05));

const val = (p, s) => roleRating(p, s.g, s.role) * (0.88 + 0.12 * (p.cond ?? 100) / 100);
const r1 = (x) => String(Math.round(x * 10) / 10).replace('.', ',');

/**
 * @param {any} W world
 * @param {number} clubId
 * @param {{slots:{slot:string,g:string,role?:string,pid:number|null}[]}} t current tactic (slots carry g from the view)
 * @param {{q?:number}} [o] assistant quality
 * @returns {{slot:string, pid:number, cur:number|null, gap:number, kind:'empty'|'unavail'|'tired'|'better', reason:string}[]}
 */
export function xiAdvice(W, clubId, t, o = {}) {
  const q = o.q ?? 10, GAP = gapFor(q);
  const pool = availablePlayers(W, clubId);
  const okIds = new Set(pool.map((p) => p.id));
  const name = (p) => p?.name || 'Oyuncu';
  const curOf = (s) => (s.pid != null ? W.players[s.pid] : null);
  const isOk = (p) => !!p && p.clubId === clubId && okIds.has(p.id);
  const inXI = new Set(t.slots.map((s) => s.pid).filter((id) => id != null && isOk(W.players[id])));
  const free = pool.filter((p) => !inXI.has(p.id));
  const out = [];
  const take = (s, p, gap, kind, reason) => { out.push({ slot: s.slot, pid: p.id, cur: s.pid ?? null, gap, kind, reason }); free.splice(free.indexOf(p), 1); };
  const bestFor = (s) => { let b = null, bv = -1; for (const p of free) { const v = val(p, s); if (v > bv) { bv = v; b = p; } } return b ? { p: b, v: bv } : null; };

  // 1) holes: empty slots and starters who cannot play — always, most constrained (goalkeeper) first
  const holes = t.slots.filter((s) => !isOk(curOf(s))).sort((a, b) => (a.g === 'GK' ? -1 : 0) - (b.g === 'GK' ? -1 : 0));
  for (const s of holes) {
    const b = bestFor(s); if (!b) continue;
    const cur = curOf(s), why = cur ? unavailable(W, cur) : null;
    const reason = !cur ? `${s.slot} boş; ${name(b.p)} bu mevkide en uygun seçenek.`
      : why === 'inj' ? `${name(cur)} sakat; yerine ${name(b.p)}.`
      : why === 'ban' ? `${name(cur)} cezalı; yerine ${name(b.p)}.`
      : `${name(cur)} bu maçta forma giyemiyor; yerine ${name(b.p)}.`;
    take(s, b.p, 99, cur ? 'unavail' : 'empty', reason);
  }
  // 2) optional upgrades: repeatedly the single biggest real gap, until none is big enough or the cap is reached
  const filled = new Set(out.map((x) => x.slot));
  for (let n = 0; n < MAX_OPTIONAL; n++) {
    let best = null;
    for (const s of t.slots) {
      if (filled.has(s.slot)) continue;
      const cur = curOf(s); if (!isOk(cur)) continue;
      const b = bestFor(s); if (!b) continue;
      const cv = val(cur, s), gap = b.v - cv;
      const tired = (cur.cond ?? 100) < 75 && (b.p.cond ?? 100) >= (cur.cond ?? 100) + 15 && gap > 0;
      if ((gap >= GAP || tired) && (!best || gap > best.gap)) best = { s, p: b.p, gap, tired, cur, cv, bv: b.v };
    }
    if (!best) break;
    const reason = best.tired && best.gap < GAP
      ? `${name(best.cur)} yorgun (kondisyon %${Math.round(best.cur.cond)}); ${name(best.p)} daha dinç (%${Math.round(best.p.cond ?? 100)}).`
      : `${name(best.p)} ${best.s.slot} mevkisinde belirgin şekilde daha iyi (${r1(best.bv)} / ${r1(best.cv)} ${name(best.cur)}).`;
    take(best.s, best.p, best.gap, best.tired && best.gap < GAP ? 'tired' : 'better', reason);
    filled.add(best.s.slot);
  }
  return out.sort((a, b) => b.gap - a.gap);
}

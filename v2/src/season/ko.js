/**
 * Knockout ties (T1): creation, aggregate resolution, knockout context for the match engine.
 * @module season/ko
 */
import { nextId } from '../core/ids.js';
import { tieFixtures } from './fixtures.js';

/** Create a tie in a stage (+ fixtures). a = home in leg 1. */
export function addTie(W, comp, stageIdx, a, b, o) {
  const st = comp.stages[stageIdx];
  const tie = { id: nextId(W), a, b, legs: st.legs, fixtures: [], winner: null, ...(o.from ? { from: o.from } : {}) };
  st.ties.push(tie);
  tieFixtures(W, comp, stageIdx, tie, { dates: o.dates, rname: o.rname || st.name, neutral: o.neutral, venue: o.venue });
  return tie;
}

/** Find a tie by id within a comp. */
export function tieOf(comp, f) {
  const st = comp.stages[f.stage]; if (!st || !st.ties) return null;
  return st.ties.find(t => t.id === f.tieId) || null;
}

/**
 * Knockout context for a fixture (what the engine needs to know before kick-off).
 * @returns {{ko:boolean, deciding:boolean, et:boolean, pens:boolean, agg:[number,number]|null, name:string}}
 */
export function koContext(W, f) {
  const comp = W.comps[f.compId];
  if (!comp || f.tieId == null) return { ko: false, deciding: false, et: false, pens: false, agg: null, name: comp ? comp.name : '' };
  const tie = tieOf(comp, f);
  const st = comp.stages[f.stage];
  const deciding = !tie || tie.legs === 1 || f.leg === 2;
  let agg = null;
  if (tie && tie.legs === 2 && f.leg === 2) {
    const l1 = W.fixtures[tie.fixtures[0]];
    if (l1 && l1.result) agg = [l1.result.ag, l1.result.hg]; // from this (leg-2) home side's view
  }
  const straightPens = comp.kind === 'supercup';
  return { ko: true, deciding, et: deciding && !straightPens && st.extraTime !== false, pens: deciding, agg, name: `${comp.name} — ${st.name}` };
}

/** Winner of a finished tie, or null if legs remain. */
export function tieWinner(W, tie) {
  const fx = tie.fixtures.map(id => W.fixtures[id]);
  if (fx.some(f => !f || !f.result)) return null;
  if (tie.legs === 1) {
    const r = fx[0].result;
    if (r.hg !== r.ag) return r.hg > r.ag ? fx[0].home : fx[0].away;
    if (r.pens) return r.pens.h > r.pens.a ? fx[0].home : fx[0].away;
    return fx[0].home; // should not happen (sim always resolves)
  }
  const [l1, l2] = fx;
  const ta = l1.result.hg + l2.result.ag, tb = l1.result.ag + l2.result.hg; // a = home leg 1
  if (ta !== tb) return ta > tb ? tie.a : tie.b;
  if (l2.result.pens) return l2.result.pens.h > l2.result.pens.a ? l2.home : l2.away;
  return tie.b;
}

/** Mark finished ties; returns true when every tie of the stage has a winner. */
export function settleStage(W, st) {
  let all = true;
  for (const t of st.ties) {
    if (t.winner == null) t.winner = tieWinner(W, t);
    if (t.winner == null) all = false;
  }
  return all;
}
export const loserOf = t => (t.winner === t.a ? t.b : t.a);

/** Turkish round name by number of teams left in the round. */
export function roundName(n, idx) {
  return n === 2 ? 'Final' : n === 4 ? 'Yarı final' : n === 8 ? 'Çeyrek final' : n === 16 ? 'Son 16 turu' : n === 32 ? 'Son 32 turu' : `${idx + 1}. tur`;
}

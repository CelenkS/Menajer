// Menajer 26 — AI squad building (T4). Fixes the series' never-fixed problem: AI clubs plan by NEED.
// Each club keeps a needs list by slot (depth, quality gap, age profile), judges fee + wages as one total cost,
// respects budgets, wage structure, squad size and foreign-player limits, never hoards (hard caps per slot and squad),
// sells surplus, loans out youngsters who need minutes, and signs age/value-appropriate players for its size
// (no 30-year-old stars arriving at small clubs: their wage demand and the club's age policy both forbid it).
import { clamp, ageOf, money, slotOf, squadOf, SLOT_DEPTH, daysBetween, seasonOf, seasonEnd } from './util.js';
import { rulesFor, clubWealth } from './config.js';
import { teamLevel, caOf, paOf, playerValue, wageDemand, interestIn } from './valuation.js';
import { wageBill, init as initFinance } from './finance.js';
import { askingPrice, aiDeal, isOpen, isDeadlineDay, ensure as ensureTransfers, makeOffer } from './transfers.js';
import { autoRoles } from './contracts.js';

/** Squad plan for one club. */
export function plan(W, clubId) {
  const club = W.clubs[clubId];
  const sq = squadOf(W, clubId);
  const lvl = teamLevel(W, clubId);
  const by = {};
  for (const s in SLOT_DEPTH) by[s] = [];
  for (const p of sq) (by[slotOf(p)] = by[slotOf(p)] || []).push(p);
  for (const s in by) by[s].sort((a, b) => caOf(b) - caOf(a));
  const needs = [], surplus = [], loanOut = [];
  const useful = (p) => caOf(p) >= lvl - 15 || (ageOf(W, p) <= 21 && paOf(p) >= lvl);
  for (const s in SLOT_DEPTH) {
    const [min, ideal] = SLOT_DEPTH[s];
    const u = by[s].filter(useful);
    if (u.length < min) needs.push({ slot: s, pr: 3 + (min - u.length), kind: 'depth', minCa: lvl - 10, text: 'Kadro derinliği eksik' });
    else if (u.length < ideal && s !== 'GK') needs.push({ slot: s, pr: 1, kind: 'depth', minCa: lvl - 8, text: 'Rotasyon oyuncusu' });
    const best = by[s][0];
    if (best && caOf(best) < lvl - 6 && s !== 'AM' && s !== 'DM') needs.push({ slot: s, pr: 2, kind: 'quality', minCa: caOf(best) + 5, text: 'İlk 11 kalitesi düşük' });
    const top2 = by[s].slice(0, 2);
    if (top2.length === 2 && top2.every((p) => ageOf(W, p) >= 31)) needs.push({ slot: s, pr: 1, kind: 'succession', minCa: lvl - 8, maxAge: 24, text: 'Yaşlanan mevki için genç halef' });
    // surplus: beyond ideal+1 at the slot, or dead weight
    by[s].forEach((p, i) => {
      if (p.loan && p.loan.to === clubId) return;
      const age = ageOf(W, p);
      if (age <= 21 && i >= 2 && paOf(p) >= lvl - 5 && caOf(p) < lvl - 4) loanOut.push(p);
      else if (i >= ideal + 1 || (caOf(p) < lvl - 22 && age >= 23)) surplus.push(p);
    });
  }
  needs.sort((a, b) => b.pr - a.pr);
  const rules = rulesFor(W, club.country);
  const foreign = sq.filter((p) => p.nat !== club.country).length;
  return { lvl, needs, surplus, loanOut, size: sq.length, rules, foreign, bySlot: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length])) };
}

/** Max age a club will buy for a fee, by club size and need (owner rule: no old stars to small clubs). */
export function agePolicy(club, need) {
  if (need.maxAge) return need.maxAge;
  const r = club.rep || 50;
  return r >= 80 ? 30 : r >= 65 ? 29 : r >= 50 ? 28 : 27;
}

// ---------- player index (per daily call) ----------
function buildIndex(W) {
  const idx = {};
  for (const id in W.players) {
    const p = W.players[id];
    if (p.retired || p.preContract) continue;
    const s = slotOf(p);
    (idx[s] = idx[s] || []).push(p);
  }
  for (const s in idx) idx[s].sort((a, b) => caOf(a) - caOf(b));
  return idx;
}
function lowerBound(arr, ca) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (caOf(arr[m]) < ca) lo = m + 1; else hi = m; } return lo; }

/**
 * Find the best affordable target for a need. Total cost = fee + 3 seasons of wages (FM26 complaint answered).
 * Free agents and listed players are preferred when they fit.
 */
export function findTarget(W, clubId, need, idx, ctx, opts = {}) {
  const club = W.clubs[clubId]; const f = initFinance(W, club);
  const lvl = opts.lvl ?? teamLevel(W, clubId);
  const arr = idx[need.slot] || [];
  const lo = lowerBound(arr, Math.max(need.minCa, lvl - 10));
  const hiCa = lvl + (club.rep >= 75 ? 14 : 10);
  const room = Math.max(0, (f.wageBudget || 0) - wageBill(W, clubId));
  const budget = Math.max(0, f.transferBudget || 0);
  const maxAge = agePolicy(club, need);
  const rules = opts.rules || rulesFor(W, club.country);
  const foreignFull = rules.foreignMax != null && opts.foreign >= rules.foreignMax;
  let best = null, bs = -Infinity;
  let checked = 0;
  for (let i = lo; i < arr.length && checked < 60; i++) {
    const p = arr[i];
    if (caOf(p) > hiCa) break;
    if (ctx.rng() < 0.45) continue; // sample: AI does not see every player (scouting is imperfect)
    if (p.clubId === clubId || (p.loan && p.loan.from === clubId)) continue;
    if (p.inj && p.inj.until > W.date) continue;
    if (foreignFull && p.nat !== club.country) continue;
    const age = ageOf(W, p);
    const free = p.clubId == null;
    if (!free && age > maxAge) continue;
    if (free && age > maxAge + 4) continue;
    if (p.clubId != null && W.me && p.clubId === W.me.clubId && ctx.rng() < 0.6) continue; // fewer bids for the user's players
    checked++;
    const seller = p.clubId != null ? W.clubs[p.clubId] : null;
    if (seller && seller.rep > club.rep + 20 && !(p.listed && p.listed.transfer)) continue; // big clubs don't sell to small ones unless listed
    const a = free ? { price: 0, notForSale: false } : askingPrice(W, p, clubId);
    if (a.notForSale) continue;
    const fee = a.price;
    if (fee > budget) continue;
    const wage = wageDemand(W, p, club);
    if (wage > room || wage > (f.wageBudget || 1) * 0.16) continue; // wage structure: no single player > 16% of wage budget
    const it = interestIn(W, p, club);
    if (it.v < 0.35) continue;
    const years = age <= 27 ? 4 : age <= 29 ? 3 : 2;
    const total = fee + wage * 52 * years;
    const gain = caOf(p) - (need.kind === 'quality' ? need.minCa - 5 : lvl - 10);
    const potential = age <= 23 ? (paOf(p) - caOf(p)) * 0.3 : 0;
    const agePenalty = Math.max(0, age - 28) * 2.5;
    const s = (gain + potential - agePenalty) / Math.pow(total / 1e6 + 0.2, 0.35) + it.v * 2 + (p.listed ? 2 : 0) + (free ? 1.5 : 0);
    if (s > bs) { bs = s; best = { p, fee, wage, s, free, total }; }
  }
  return best;
}

/**
 * One AI club's transfer step. Buys at most one player for the top need, then handles surplus/loans.
 * @returns {object|null} deal record
 */
export function clubStep(W, ctx, clubId, idx) {
  const club = W.clubs[clubId];
  if (W.me && W.me.clubId === clubId) return null;
  const pl = plan(W, clubId);
  const cap = Math.min(pl.rules.squadMax, 28);
  club.aiWin = club.aiWin || { key: '', n: 0 };
  const wkey = seasonOf(W.date) + (W.date.slice(5) < '07-01' ? 'w' : 's');
  if (club.aiWin.key !== wkey) club.aiWin = { key: wkey, n: 0 };
  const maxBuys = club.rep >= 70 ? 5 : 4;
  let rec = null;
  const need = pl.needs[0];
  if (need && pl.size < cap && club.aiWin.n < maxBuys && (need.pr >= 2 || ctx.rng() < 0.35)) {
    const t = findTarget(W, clubId, need, idx, ctx, { lvl: pl.lvl, rules: pl.rules, foreign: pl.foreign });
    if (t) {
      const r = aiDeal(W, ctx, { pid: t.p.id, to: clubId, kind: 'transfer', fee: t.fee, maxFee: money(t.fee * 1.1) });
      if (r.ok) { club.aiWin.n++; rec = r.record || { pending: true }; }
    } else if (need.pr >= 3 && (club.finance?.transferBudget || 0) < 5e5) {
      rec = loanIn(W, ctx, clubId, need, idx);
    }
  }
  // surplus: list; deadline/late window: accept smaller fees
  for (const p of pl.surplus) if (!p.listed) p.listed = { transfer: true, loan: ageOf(W, p) <= 24, fee: null, since: W.date, ai: true };
  for (const p of pl.loanOut) if (!p.listed) p.listed = { transfer: false, loan: true, fee: null, since: W.date, ai: true };
  return rec;
}
/** Low-budget clubs fill depth with loans of youngsters from bigger clubs (wage split 50–100%). */
function loanIn(W, ctx, clubId, need, idx) {
  const club = W.clubs[clubId];
  const lvl = teamLevel(W, clubId);
  const arr = idx[need.slot] || [];
  const lo = lowerBound(arr, lvl - 8);
  for (let i = lo; i < arr.length && caOf(arr[i]) <= lvl + 6; i++) {
    const p = arr[i];
    if (!p.listed || !p.listed.loan || p.clubId == null || p.clubId === clubId || p.loan) continue;
    if (W.me && p.clubId === W.me.clubId) continue;
    const share = clamp(0.5 + (club.rep - W.clubs[p.clubId].rep) / 100, 0.4, 1);
    const r = aiDeal(W, ctx, { pid: p.id, to: clubId, kind: 'loan', loan: { until: seasonEnd(seasonOf(W.date)), wageShare: share, fee: 0, recall: ctx.rng() < 0.4 } });
    if (r.ok) return r.record;
  }
  return null;
}

/** Daily AI transfer activity during windows (each club ~every 4 days; deadline day: every club). */
export function daily(W, ctx) {
  ensureTransfers(W);
  const rng = ctx.rng;
  const open = {};
  let any = false;
  for (const code of new Set(Object.values(W.clubs).map((c) => c.country))) { open[code] = isOpen(W, code); any = any || open[code]; }
  if (!any) return;
  const idx = buildIndex(W);
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    if (!open[club.country]) continue;
    const dd = isDeadlineDay(W, club.country);
    if (!dd && rng() > 0.25) continue;
    clubStep(W, ctx, +cid, idx);
    autoRoles(W, +cid);
  }
  // emergency: any AI club under the registration minimum signs free agents (allowed outside windows too)
}
/** Outside windows: squads below minimum sign free agents (any time). Weekly. */
export function weeklyFreeAgents(W, ctx) {
  const idx = buildIndex(W);
  for (const cid in W.clubs) {
    if (W.me && W.me.clubId === +cid) continue;
    const pl = plan(W, +cid);
    if (pl.size >= pl.rules.squadMin && !pl.needs.some((n) => n.pr >= 4)) continue;
    const need = pl.needs[0] || { slot: 'MC', minCa: pl.lvl - 15, pr: 3 };
    const arr = (idx[need.slot] || []).filter((p) => p.clubId == null && caOf(p) >= pl.lvl - 20 && caOf(p) <= pl.lvl + 8);
    for (const p of arr.slice(-6)) {
      const r = aiDeal(W, ctx, { pid: p.id, to: +cid, kind: 'free', fee: 0 });
      if (r.ok) break;
    }
  }
}
/** Bids from AI clubs for the user's listed/attractive players happen through clubStep → makeOffer (seller = user). */
export { makeOffer, daysBetween, clubWealth, playerValue };

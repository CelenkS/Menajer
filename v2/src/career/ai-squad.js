// Menajer 26 — AI squad building (T4). Fixes the series' never-fixed problem: AI clubs plan by NEED.
// Each club keeps a needs list by slot (depth, quality gap, age profile), judges fee + wages as one total cost,
// respects budgets, wage structure, squad size and foreign-player limits, never hoards (hard caps per slot and squad),
// sells surplus, loans out youngsters who need minutes, and signs age/value-appropriate players for its size
// (no 30-year-old stars arriving at small clubs: their wage demand and the club's age policy both forbid it).
import { clamp, ageOf, money, slotOf, squadOf, SLOT_DEPTH, daysBetween, seasonOf, seasonEnd, isHuman, setListed, loanOf } from './util.js';
import { rulesFor, clubWealth } from './config.js';
import { teamLevel, caOf, paOf, playerValue, wageDemand, interestIn, rankAtSlot } from './valuation.js';
import { wageBill, init as initFinance } from './finance.js';
import { askingPrice, aiDeal, isOpen, isDeadlineDay, ensure as ensureTransfers, makeOffer } from './transfers.js';
import { autoRoles } from './contracts.js';
import { mail } from './events.js';
import { L, inBoth } from './text.js';
import { retire } from './development.js';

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
  const useful = (p) => caOf(p) >= lvl - 20 || (ageOf(W, p) <= 21 && paOf(p) >= lvl);
  for (const s in SLOT_DEPTH) {
    const [min, ideal] = SLOT_DEPTH[s];
    const u = by[s].filter(useful);
    if (u.length < min) needs.push({ slot: s, pr: 3 + (min - u.length), kind: 'depth', minCa: lvl - 10, text: 'Kadro derinliği eksik' });
    else if (u.length < ideal && s !== 'GK' && sq.length < 25) needs.push({ slot: s, pr: 1, kind: 'depth', minCa: lvl - 8, text: 'Rotasyon oyuncusu' });
    const best = by[s][0];
    if (best && caOf(best) < lvl - 6 && s !== 'AM' && s !== 'DM') needs.push({ slot: s, pr: 2, kind: 'quality', minCa: caOf(best) + 5, text: 'İlk 11 kalitesi düşük' });
    const top2 = by[s].slice(0, 2);
    if (top2.length === 2 && top2.every((p) => ageOf(W, p) >= 31)) needs.push({ slot: s, pr: 1, kind: 'succession', minCa: lvl - 8, maxAge: 24, text: 'Yaşlanan mevki için genç halef' });
    // surplus: beyond ideal+1 at the slot, or dead weight
    by[s].forEach((p, i) => {
      if (loanOf(p) && loanOf(p).toClubId === clubId) return;
      if (p.lastMove && daysBetween(p.lastMove.date, W.date) < 180) return;
      const age = ageOf(W, p);
      if (age <= 21 && i >= 2 && paOf(p) >= lvl - 5 && caOf(p) < lvl - 4) loanOut.push(p);
      else if (i >= ideal + 1 || (caOf(p) < lvl - 22 && age >= 23)) surplus.push(p);
    });
  }
  // upgrade: a club with money looks to improve its weakest regular starter (normal churn, FM-like ambition)
  const tb = club.finance ? club.finance.transferBudget || 0 : 0;
  if (!needs.some((n) => n.kind === 'quality') && tb > playerValue(W, { ca: lvl, pa: lvl, born: `${seasonOf(W.date) - 25}-01-01`, clubId: clubId, con: { until: seasonEnd(seasonOf(W.date) + 3) } }) * 0.6) {
    const starters = [['GK', 1], ['DC', 2], ['FB', 2], ['MC', 2], ['W', 2], ['ST', 1]];
    let worst = null;
    for (const [s, n] of starters) { const p = by[s][n - 1]; if (p && (!worst || caOf(p) < caOf(worst.p))) worst = { s, p }; }
    if (worst && caOf(worst.p) < lvl - 1) needs.push({ slot: worst.s, pr: 0.5, kind: 'quality', minCa: caOf(worst.p) + 4, text: 'İlk 11 için takviye' });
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
const IDX = new WeakMap();
/** Players by slot sorted by CA. Cached for up to 7 days (entries are live player objects; clubs are read live). */
export function buildIndex(W, force = false) {
  const c = IDX.get(W);
  if (!force && c && c.ref === W.players && Math.abs(Date.parse(W.date) - Date.parse(c.date)) < 7 * 864e5) return c.idx;
  const idx = buildIndexRaw(W); IDX.set(W, { ref: W.players, date: W.date, idx }); return idx;
}
function buildIndexRaw(W) {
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
  const budget = Math.max(0, Math.min(f.transferBudget || 0, Math.max(0, f.balance) + 0.1 * (f.model?.revenue || 0)));
  const maxAge = agePolicy(club, need);
  const rules = opts.rules || rulesFor(W, club.country);
  const foreignFull = rules.foreignMax != null && opts.foreign >= rules.foreignMax;
  let best = null, bs = -Infinity;
  let checked = 0; const D = opts.diag || null;
  for (let i = lo; i < arr.length && checked < 60; i++) {
    const p = arr[i];
    if (caOf(p) > hiCa) break;
    if (ctx.rng() < 0.45) continue; // sample: AI does not see every player (scouting is imperfect)
    if (p.retired || W.players[p.id] !== p || p.preContract) continue;
    if (p.clubId === clubId || (loanOf(p) && loanOf(p).fromClubId === clubId)) continue;
    if (p.inj && p.inj.until > W.date) { if (D) D['inj'] = (D['inj'] || 0) + 1; continue; }
    if (foreignFull && p.nat !== club.country) { if (D) D['foreign'] = (D['foreign'] || 0) + 1; continue; }
    const age = ageOf(W, p);
    const free = p.clubId == null;
    if (!free && age > maxAge) { if (D) D['age'] = (D['age'] || 0) + 1; continue; }
    if (free && age > maxAge + ((club.rep || 50) >= 65 ? 2 : 4)) { if (D) D['age'] = (D['age'] || 0) + 1; continue; }
    if (p.clubId != null && (W.me && W.me.clubId != null && p.clubId === W.me.clubId) && ctx.rng() < 0.6) continue; // fewer bids for the user's players
    checked++;
    const seller = p.clubId != null ? W.clubs[p.clubId] : null;
    if (seller && seller.rep > club.rep + 20 && !(p.listed && p.listed.transfer)) { if (D) D['bigSeller'] = (D['bigSeller'] || 0) + 1; continue; } // big clubs don't sell to small ones unless listed
    if (p.lastMove && p.lastMove.from === clubId && daysBetween(p.lastMove.date, W.date) < 365) continue; // never buy back a player just sold
    // cheap pre-filter on the cached market value before the costly price/interest/wage evaluation
    if (!free && (p.value || 0) * 0.8 > budget) { if (D) D['budget'] = (D['budget'] || 0) + 1; continue; }
    const listed = p.listed && p.listed.transfer;
    // depth/succession needs: no poaching of regular starters from clubs of similar or bigger size
    if (!opts.panic && seller && need.kind !== 'quality' && !listed && seller.rep >= club.rep - 5 && rankAtSlot(W, seller.id, p) <= 1) { if (D) D['starter'] = (D['starter'] || 0) + 1; continue; }
    const a = free ? { price: 0, notForSale: false } : askingPrice(W, p, clubId);
    if (a.notForSale) { if (D) D['nfs'] = (D['nfs'] || 0) + 1; continue; }
    if (!free && a.price > a.value * (opts.panic ? 2.4 : need.kind === 'quality' ? 2 : 1.5)) { if (D) D['price'] = (D['price'] || 0) + 1; continue; } // value for money
    const fee = a.price;
    if (fee > budget) { if (D) D['budget'] = (D['budget'] || 0) + 1; continue; }
    const wage = wageDemand(W, p, club);
    if (wage > room || wage > (f.wageBudget || 1) * 0.16) { if (D) D['wage'] = (D['wage'] || 0) + 1; continue; } // wage structure: no single player > 16% of wage budget
    const it = interestIn(W, p, club);
    if (it.v < 0.35) { if (D) D['interest'] = (D['interest'] || 0) + 1; continue; }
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
const addDaysU = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function clubStep(W, ctx, clubId, idx, opts = {}) {
  const club = W.clubs[clubId];
  if (isHuman(W, clubId)) return null;
  const pl = plan(W, clubId);
  const cap = Math.min(pl.rules.squadMax, 28);
  club.aiWin = club.aiWin || { key: '', n: 0 };
  const wkey = seasonOf(W.date) + (W.date.slice(5) < '07-01' ? 'w' : 's');
  if (club.aiWin.key !== wkey) club.aiWin = { key: wkey, n: 0 };
  const maxBuys = club.rep >= 70 ? 5 : 4;
  let rec = null;
  const need = pl.needs.find((n) => (pl.bySlot[n.slot] || 0) < SLOT_DEPTH[n.slot][1] + 2);
  // scheduling: a club with nothing to do (or nothing affordable found) rests for a while; a club that bought comes back soon
  const rest = (d) => { club.aiWin.next = addDaysU(W.date, d); };
  if (!need || club.aiWin.n >= maxBuys) rest(need ? 30 : 9);
  if (need && pl.size - pl.surplus.length < cap && club.aiWin.n < maxBuys && (need.pr >= 2 || ctx.rng() < 0.35)) {
    const t = findTarget(W, clubId, need, idx, ctx, { lvl: pl.lvl, rules: pl.rules, foreign: pl.foreign });
    if (t) {
      const r = aiDeal(W, ctx, { pid: t.p.id, to: clubId, kind: 'transfer', fee: t.fee, maxFee: money(t.fee * 1.1) });
      if (r.ok) { club.aiWin.n++; rec = r.record || { pending: true }; rest(2); } else rest(4);
    } else { rest(6); }
    if (!t && need.pr >= 3 && (club.finance?.transferBudget || 0) < 5e5) {
      rec = loanIn(W, ctx, clubId, need, idx);
    }
  }
  // surplus: list; deadline/late window: accept smaller fees
  for (const p of pl.surplus) if (!p.listed) setListed(p, { transfer: true, loan: ageOf(W, p) <= 24, fee: null, since: W.date, ai: true });
  for (const p of pl.loanOut) if (!p.listed) setListed(p, { transfer: false, loan: true, fee: null, since: W.date, ai: true });
  // deadline day: unsold surplus beyond 28 senior players (the registration limit) is released by mutual consent (50% of the remaining contract)
  // (only cheap terminations: ≤ 1 season left or a small wage; expensive dead weight stays and is loaned/sold later)
  if ((opts.forceDeadline || isDeadlineDay(W, club.country)) && pl.size > 28) {
    const cheap = (p) => p.con && (daysBetween(W.date, p.con.until) <= 365 || p.con.wage * 52 < (club.finance?.model?.revenue || 1e7) * 0.004);
    const extra = pl.surplus.filter((p) => !(loanOf(p) && loanOf(p).toClubId === clubId) && cheap(p)).sort((a, b) => caOf(a) - caOf(b)).slice(0, pl.size - 28);
    for (const p of extra) release(W, clubId, p);
  }
  return rec;
}
/** Mutual termination: pay half the remaining contract, player becomes a free agent. */
export function release(W, clubId, p) {
  const club = W.clubs[clubId];
  const weeks = p.con ? Math.max(0, daysBetween(W.date, p.con.until) / 7) : 0;
  const pay = money((p.con ? p.con.wage : 0) * weeks * 0.5);
  if (club.finance) { club.finance.balance -= pay; club.finance.spend.wages = (club.finance.spend.wages || 0) + pay; }
  club.squad = club.squad.filter((x) => x !== p.id);
  p.clubId = null; p.con = null; p.freeSince = W.date; setListed(p, null); p.lastMove = { from: clubId, to: null, date: W.date };
  return pay;
}
/** Low-budget clubs fill depth with loans of youngsters from bigger clubs (wage split 50–100%). */
function loanIn(W, ctx, clubId, need, idx) {
  const club = W.clubs[clubId];
  const lvl = teamLevel(W, clubId);
  const arr = idx[need.slot] || [];
  const lo = lowerBound(arr, lvl - 8);
  for (let i = lo; i < arr.length && caOf(arr[i]) <= lvl + 6; i++) {
    const p = arr[i];
    if (!p.listed || !p.listed.loan || p.clubId == null || p.clubId === clubId || loanOf(p)) continue;
    if (W.me && W.me.clubId != null && p.clubId === W.me.clubId) continue;
    const share = clamp(0.5 + (club.rep - W.clubs[p.clubId].rep) / 100, 0.4, 1);
    const r = aiDeal(W, ctx, { pid: p.id, to: clubId, kind: 'loan', loan: { until: seasonEnd(seasonOf(W.date)), wageShare: share, fee: 0, recall: ctx.rng() < 0.4 } });
    if (r.ok) return r.record;
  }
  return null;
}

const FOREIGN_STEPS = 40;
/** Daily AI transfer activity during windows (each club ~every 4 days; deadline day: every club). */
export function daily(W, ctx) {
  ensureTransfers(W);
  const rng = ctx.rng;
  // finish a live deadline day the user left early (its hours run with yesterday's window still counted open)
  const D = W.career.deadline;
  if (D && D.date !== W.date && D.hour < DEADLINE_HOURS) { while (D.hour < DEADLINE_HOURS) deadlineHour(W, ctx, true); }
  const open = {};
  let any = false;
  for (const code of new Set(Object.values(W.clubs).map((c) => c.country))) { open[code] = isOpen(W, code); any = any || open[code]; }
  if (!any) return;
  const idx = buildIndex(W);
  const userCountry = W.me && W.me.clubId != null ? W.clubs[W.me.clubId].country : null;
  // cost budget: clubs abroad take at most FOREIGN_STEPS turns a day (the opening rush is spread over the first weeks;
  // clubs left out keep their place and act on a later day). The user's country and deadline days are never throttled.
  const ids = Object.keys(W.clubs); const n = ids.length;
  const off = n ? (Math.floor(Date.parse(W.date + 'T12:00:00Z') / 864e5) * 97) % n : 0;
  let foreign = 0;
  for (let j = 0; j < n; j++) {
    const cid = ids[(j + off) % n];
    const club = W.clubs[cid];
    if (!open[club.country]) continue;
    const dd = isDeadlineDay(W, club.country);
    if (dd && club.country === userCountry) continue; // handled hour by hour (live deadline day)
    if (!dd && club.aiWin && club.aiWin.next && club.aiWin.next > W.date) continue;
    if (!dd && rng() > 0.4) continue;
    if (!dd && club.country !== userCountry && ++foreign > FOREIGN_STEPS) continue;
    const rec = clubStep(W, ctx, +cid, idx);
    if (rec && !isHuman(W, +cid)) autoRoles(W, +cid);
  }
  if (userCountry && open[userCountry] && isDeadlineDay(W, userCountry)) {
    W.career.deadline = { date: W.date, country: userCountry, hour: 0, feed: [] };
    // the morning hours run now; the rest is played live from the deadline screen (action 'deadline.hour') or
    // automatically at the start of the next day
    while (W.career.deadline.hour < 4) deadlineHour(W, ctx);
    if (W.me.clubId != null) mail(W, ctx, { ...inBoth(() => ({ from: L('Sportif direktörlük', 'Director of Football'), subject: L('Transfer döneminde son gün!', 'Transfer deadline day!'), body: L('Bugün gece yarısı transfer dönemi kapanıyor. Son gün ekranından saat saat gelişmeleri takip edebilir, son dakika teklifleri yapabilirsiniz.', 'The transfer window closes at midnight tonight. Follow the day hour by hour on the Deadline day screen and make late offers there.') })), kind: 'deadline', refs: {} });
  }
}

/** Live deadline day: 12 "hours" (10:00 → 23:59). Each hour a twelfth of the country's clubs act; deals go to a feed. */
export const DEADLINE_HOURS = 12;
export function deadlineHour(W, ctx, late = false) {
  const D = W.career.deadline; if (!D || D.hour >= DEADLINE_HOURS) return null;
  const idx = buildIndex(W);
  const before = W.transfers.log.length;
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    if (club.country !== D.country || isHuman(W, +cid)) continue;
    // each club has its own hour, and some come back later in the day (late business is common on deadline day)
    if (cid % DEADLINE_HOURS !== D.hour && ctx.rng() > 0.12 + D.hour * 0.035) continue; // more comebacks as midnight nears
    let rec = clubStep(W, ctx, +cid, idx, { forceDeadline: true });
    D.moves = D.moves || {};
    if (!rec && (D.moves[cid] || 0) < (D.hour >= 8 ? 3 : 2)) { rec = deadlineMove(W, ctx, +cid, idx, D.hour); if (rec) D.moves[cid] = (D.moves[cid] || 0) + 1; }
    if (rec && !isHuman(W, +cid)) autoRoles(W, +cid);
  }
  const time = `${String(10 + Math.floor(D.hour * 14 / DEADLINE_HOURS)).padStart(2, '0')}:${D.hour === DEADLINE_HOURS - 1 ? '59' : '00'}`;
  for (const t of W.transfers.log.slice(before)) D.feed.push(Object.assign({ time }, t));
  D.hour++;
  if (D.hour >= DEADLINE_HOURS) D.closed = true;
  return { hour: D.hour, time, feed: D.feed.slice(-20), closed: !!D.closed, late };
}
/**
 * Deadline-day business for a club whose normal step did nothing (squads are usually full by then):
 * 1) a young surplus player goes out on loan to a smaller club in the country that would play him;
 * 2) an unwanted senior is sold cheaply (deadline discount) to a smaller club that needs depth;
 * 3) late in the day, a club with money and a real need makes a panic buy (premium accepted, starters poached).
 * @returns {object|null} deal record
 */
export function deadlineMove(W, ctx, clubId, idx, hour = 0) {
  const club = W.clubs[clubId]; const pl = plan(W, clubId);
  const pool = Object.values(W.clubs).filter((c) => c.country === club.country && c.id !== clubId && !isHuman(W, c.id) && (c.rep || 50) < (club.rep || 50) + 3);
  const room = (c) => (c.squad || []).length < 30; // hard squad ceiling (registration rules are about the 25 named, not the club's players)
  // same league first, then the tier below (that is where deadline loans and cheap sales usually go)
  const tierOf = (c) => W.comps?.[c.compId]?.tier ?? 9; const myTier = tierOf(club);
  const shuffled = pool.map((c) => [ctx.rng() - (c.compId === club.compId ? 0.35 : tierOf(c) === myTier + 1 ? 0.2 : 0), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]).slice(0, 30);
  if (hour >= 8) { const pb = panicBuy(W, ctx, clubId, idx, pl, hour); if (pb) return pb; }
  // 1) loans out
  const young = pl.loanOut.concat(pl.surplus.filter((p) => ageOf(W, p) <= 23)).filter((p) => !loanOf(p) && !p.preContract && !(p.inj && p.inj.until > W.date));
  for (const p of young.slice(0, 2)) {
    for (const b of shuffled) {
      if (!room(b) || caOf(p) < teamLevel(W, b.id) - 8) continue;
      const share = clamp(0.3 + ((club.rep || 50) - (b.rep || 50)) / 150, 0.2, 0.8); // on deadline day the parent club pays more of the wage
      const r = aiDeal(W, ctx, { pid: p.id, to: b.id, kind: 'loan', loan: { until: seasonEnd(seasonOf(W.date)), wageShare: share, fee: 0, recall: ctx.rng() < 0.5 }, relax: true });
      if (r.ok) return r.record || { pending: true };
      break; // one try per player per hour
    }
  }
  // 2) cheap sale of an unwanted senior
  const old = pl.surplus.filter((p) => ageOf(W, p) > 23 && !loanOf(p) && !p.preContract && p.con).sort((a, b) => caOf(b) - caOf(a));
  for (const p of old.slice(0, 2)) {
    const val = p.value || playerValue(W, p);
    for (const b of shuffled) {
      if (!room(b) || caOf(p) < teamLevel(W, b.id) - 6) continue;
      const ask = askingPrice(W, p, b.id).price || val; // listed surplus: the seller's own (already discounted) ask
      const fee = money(Math.min(ask, val * 0.9) * (0.85 + ctx.rng() * 0.1));
      if ((b.finance?.transferBudget || 0) < fee) continue;
      const r = aiDeal(W, ctx, { pid: p.id, to: b.id, kind: 'transfer', fee, maxFee: money(ask), relax: true });
      if (r.ok) return r.record || { pending: true };
      break;
    }
  }
  // 3) panic buy (afternoon/evening)
  if (hour >= 4 && hour < 8) return panicBuy(W, ctx, clubId, idx, pl, hour);
  return null;
}
function panicBuy(W, ctx, clubId, idx, pl, hour) {
  const club = W.clubs[clubId];
  const need = pl.needs.find((n) => n.pr >= 2) || (hour >= 6 ? pl.needs[0] : null);
  if (!need || (club.finance?.transferBudget || 0) <= 0 || pl.size >= 30) return null;
  const t = findTarget(W, clubId, need, idx, ctx, { lvl: pl.lvl, rules: pl.rules, foreign: pl.foreign, panic: true });
  if (!t) return null;
  const r = aiDeal(W, ctx, { pid: t.p.id, to: clubId, kind: 'transfer', fee: t.fee, maxFee: money(t.fee * 1.3) });
  if (!r.ok) return null;
  club.aiWin = club.aiWin || {}; club.aiWin.n = (club.aiWin.n || 0) + 1;
  const rec = r.record || { pending: true }; rec.panic = true; return rec;
}
/** Outside windows: squads below minimum sign free agents (any time). Weekly. */
/** Free agents grouped by slot, rebuilt every 3 days (users of the list re-check clubId). */
const FA = new WeakMap();
function freeIndex(W) {
  let c = FA.get(W);
  if (c && c.ref === W.players && daysBetween(c.date, W.date) < 3) return c.idx;
  const idx = {};
  for (const id in W.players) { const p = W.players[id]; if (p.clubId == null && !p.retired && !p.preContract) (idx[slotOf(p)] = idx[slotOf(p)] || []).push(p); }
  for (const s in idx) idx[s].sort((a, b) => caOf(a) - caOf(b));
  FA.set(W, { ref: W.players, date: W.date, idx });
  return idx;
}
/**
 * Weekly (sharded by club id % 7): AI clubs sign free agents.
 * - short squads (below the league minimum) or urgent needs: up to 3 signings, wider age/quality band;
 * - lower-reputation clubs (rep < 55) with room (< 26) also pick up bargains: an experienced free agent at least as good
 *   as their best-XI level − 5, or a young prospect (≤ 21, PA ≥ level, CA ≥ level − 35). This is where the free market drains.
 */
export function weeklyFreeAgents(W, ctx, shard = -1) {
  let idx = null;
  for (const cid in W.clubs) {
    if (shard >= 0 && cid % 7 !== shard) continue;
    if (isHuman(W, +cid)) continue;
    const club = W.clubs[cid];
    const n0 = (club.squad || []).length;
    const low = (club.rep ?? 50) < 55;
    if (n0 >= (low ? 26 : 23)) continue; // quick exit before planning
    const pl = plan(W, +cid);
    const short = pl.size < pl.rules.squadMin;
    const thin = pl.size < 22; // a full season needs about 22–24 senior players
    const urgent = short || thin || pl.needs.some((n) => n.pr >= 4);
    if (!urgent && !low) continue;
    if (!idx) idx = freeIndex(W);
    const maxAge = short ? (club.rep >= 70 ? 32 : 35) : club.rep >= 50 ? 31 : 34;
    const lo = urgent ? pl.lvl - (short ? 35 : 20) : pl.lvl - 5;
    const ok = (p) => p.clubId == null && W.players[p.id] === p && !p.preContract && caOf(p) <= pl.lvl + 8 && ageOf(W, p) <= maxAge &&
      (caOf(p) >= lo || (low && ageOf(W, p) <= 21 && (p.pa ?? 0) >= pl.lvl && caOf(p) >= pl.lvl - 35));
    const want = short ? Math.min(3, Math.max(pl.rules.squadMin, 22) - pl.size) : thin ? Math.min(2, 23 - pl.size) : 1;
    let signed = 0;
    // needed slots first (priority order), then any slot
    const slots = [...new Set(pl.needs.map((n) => n.slot).concat(Object.keys(idx)))];
    for (const slot of slots) {
      const arr = (idx[slot] || []).filter(ok);
      for (const p of arr.slice(-6).reverse()) {
        const r = aiDeal(W, ctx, { pid: p.id, to: +cid, kind: 'free', fee: 0 });
        if (r.ok) { signed++; break; }
      }
      if (signed >= want) break;
    }
  }
}
/**
 * Monthly: free agents who stay unemployed leave professional football (amateur level, other jobs, retirement).
 * Below the weakest clubs' level (P10 best-XI − 15, young prospects excepted): 50% per month after 4 weeks. Others after 3
 * months without a club: per month 25% (≤ 22 or ≥ 30), 12% otherwise, 40% from 33; good players (CA ≥ 140) wait longer (×0.4). Keeps the free pool to a few hundred realistic names instead of a growing pile.
 */
export function faDropout(W, ctx) {
  const rng = ctx.rng; let n = 0;
  // below the weakest clubs' level (10th percentile best-XI, −15) nobody in our world will sign them: they leave after a month
  const lv = Object.keys(W.clubs).map((id) => teamLevel(W, +id)).sort((a, b) => a - b);
  const floor = (lv[Math.floor(lv.length * 0.1)] || 100) - 15;
  for (const id in W.players) {
    const p = W.players[id];
    if (p.clubId != null || p.retired || p.preContract) continue;
    if (!p.freeSince) { p.freeSince = W.date; continue; }
    const free = daysBetween(p.freeSince, W.date);
    if (free < 28) continue;
    const age = ageOf(W, p);
    let pr;
    if (caOf(p) < floor && !(age <= 20 && (p.pa ?? 0) >= floor + 25)) pr = 0.5;
    else if (free < 90) continue;
    else pr = age >= 33 ? 0.4 : age <= 22 || age >= 30 ? 0.25 : 0.12;
    if (caOf(p) >= 140) pr *= 0.4;
    if (rng() < pr) { retire(W, p); n++; }
  }
  W.career.faDropouts = (W.career.faDropouts || 0) + n;
  return n;
}
/** Bids from AI clubs for the user's listed/attractive players happen through clubStep → makeOffer (seller = user). */
export { makeOffer, daysBetween, clubWealth, playerValue };

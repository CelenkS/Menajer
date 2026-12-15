// Menajer 26 — T4 balance measurement over N simulated seasons on the career sandbox.
// Usage: node v2/tests/career-measure.mjs [seasons=5] [seed=11]   (also imported by career-balance.test.mjs)
import { createWorld, runDay, table } from '../src/career/sandbox.js';
import { ageOf, squadOf, slotOf, avg } from '../src/career/util.js';
import { teamLevel, caOf } from '../src/career/valuation.js';
import { wageBill } from '../src/career/finance.js';
import { needRep } from '../src/career/jobs.js';

const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const r1 = (v) => Math.round(v * 10) / 10;

export function measure(seasons = 5, seed = 11, opts = {}) {
  const { W, ctx } = createWorld({ seed, ...opts });
  const out = { seasons: [], dayMs: [], careerOf: {} };
  // track a cohort of youngsters (≤19) and everyone's peak age
  const born = {}; const peak = {};
  for (const id in W.players) born[id] = W.players[id].born;
  const caStart = avg(Object.values(W.players), caOf);
  let lastSeason = W.season;
  const t0 = Date.now();
  const end = `${W.season + seasons}-07-01`;
  let seasonStats = newSeasonStats(W);
  while (W.date < end) {
    const d0 = Date.now();
    runDay(W, ctx);
    if (W.date.slice(5) === '09-15') { const z = Object.values(W.clubs).map((c) => c.squad.length).sort((a, b) => a - b); seasonStats.faSep = faProfile(W); seasonStats.sizesSep = { min: z[0], p10: z[Math.floor(z.length * 0.1)], p50: z[z.length >> 1], max: z[z.length - 1] }; }
    const dt = Date.now() - d0;
    if (W.date.slice(5) !== '07-02') out.dayMs.push(dt);
    for (const id in W.players) { const p = W.players[id]; const a = ageOf(W, p); const pk = peak[id]; if (!pk || p.ca > pk.ca) peak[id] = { ca: p.ca, age: a }; }
    if (W.season !== lastSeason) { out.seasons.push(closeSeason(W, seasonStats, lastSeason)); seasonStats = newSeasonStats(W); lastSeason = W.season; }
  }
  out.totalMs = Date.now() - t0;
  out.caStart = r1(caStart); out.caEnd = r1(avg(Object.values(W.players), caOf));
  // peak ages of players whose career we observed through their peak (born such that they were 24–31 during the run, still alive)
  const peaks = Object.entries(peak).filter(([id, pk]) => W.players[id] && pk.age >= 22 && ageOf(W, W.players[id]) >= pk.age + 2 && ageOf(W, W.players[id]) >= 31).map(([, pk]) => pk.age);
  out.peakAgeMedian = pct(peaks, 0.5); out.peakAgeP25 = pct(peaks, 0.25); out.peakAgeP75 = pct(peaks, 0.75); out.peakSample = peaks.length;
  out.W = W; out.ctx = ctx;
  return out;
}
function newSeasonStats(W) {
  return { logStart: W.transfers.log.length, sackStart: (W.career.sackings || []).length, injStart: { ...(W.career.injStats || { match: 0, training: 0, illness: 0, days: 0 }) }, intakeStart: (W.career.intakeStats || []).length, caBy: snapshotCa(W) };
}
/** Top-end stability: best-XI level of the 10 strongest clubs, median club, and the best 100 / 10 players. */
export function topEnd(W) {
  const lv = Object.keys(W.clubs).map((id) => teamLevel(W, +id)).sort((a, b) => b - a);
  const ca = Object.values(W.players).filter((p) => !p.retired).map(caOf).sort((a, b) => b - a);
  return { lvlTop10: r1(avg(lv.slice(0, 10))), lvlMedian: r1(pct(lv, 0.5)), lvlP10: r1(pct(lv, 0.1)), caTop10: r1(avg(ca.slice(0, 10))), caTop100: r1(avg(ca.slice(0, 100))), caTop1000: r1(avg(ca.slice(0, 1000))) };
}
/** Who the free agents are. */
export function faProfile(W) {
  const fa = Object.values(W.players).filter((p) => p.clubId == null && !p.retired);
  const ages = fa.map((p) => ageOf(W, p)), cas = fa.map(caOf);
  return { n: fa.length, medAge: pct(ages, 0.5), share32plus: r1(ages.filter((a) => a >= 32).length / Math.max(1, fa.length) * 100), medCa: pct(cas, 0.5), shareUnder21: r1(ages.filter((a) => a <= 20).length / Math.max(1, fa.length) * 100), longFree: fa.filter((p) => p.freeSince && (Date.parse(W.date) - Date.parse(p.freeSince)) > 180 * 864e5).length };
}
function snapshotCa(W) { const m = {}; for (const id in W.players) m[id] = W.players[id].ca; return m; }
function closeSeason(W, s, season) {
  const clubs = Object.values(W.clubs);
  const log = W.transfers.log.slice(s.logStart).filter((t) => t.kind !== 'loanBuy' || true);
  const byTier = { big: [], mid: [], small: [] };
  for (const t of log) { const c = W.clubs[t.to]; const k = c.rep >= 70 ? 'big' : c.rep >= 45 ? 'mid' : 'small'; byTier[k].push(t); }
  const tierStats = {};
  for (const k in byTier) {
    const L = byTier[k];
    tierStats[k] = { n: L.length, avgAge: r1(avg(L, (t) => t.age)), share30plus: r1(L.filter((t) => t.age >= 30).length / Math.max(1, L.length) * 100), avgFee: Math.round(avg(L, (t) => t.fee) / 1e3) * 1e3, old30PaidOver1M: L.filter((t) => t.age >= 30 && t.fee > 1e6).length, caMinusLvl: r1(avg(L, (t) => t.ca - teamLevel(W, t.to))) };
  }
  const sizes = clubs.map((c) => c.squad.length);
  const maxAtSlot = clubs.map((c) => { const m = {}; for (const p of squadOf(W, c.id)) m[slotOf(p)] = (m[slotOf(p)] || 0) + 1; return Math.max(...Object.values(m)); });
  const sack = (W.career.sackings || []).slice(s.sackStart);
  const leagues = Object.values(W.comps);
  const sackPerLeague = {}; for (const c of leagues) sackPerLeague[c.name] = sack.filter((x) => x.compId === c.id).length;
  const inj = W.career.injStats; const injN = (inj.match - s.injStart.match) + (inj.training - s.injStart.training) + (inj.illness - s.injStart.illness);
  const intakes = (W.career.intakeStats || []).slice(s.intakeStart);
  const fin = clubs.map((c) => ({ rep: c.rep, bal: c.finance.balance, wr: wageBill(W, c.id) * 52 / c.finance.model.revenue }));
  const foreignViol = clubs.filter((c) => c.country === 'TR' && squadOf(W, c.id).filter((p) => p.nat !== 'TR').length > 14).length;
  const caDelta = Object.keys(s.caBy).filter((id) => W.players[id]).map((id) => W.players[id].ca - s.caBy[id]);
  const youngGrowth = Object.keys(s.caBy).filter((id) => W.players[id] && ageOf(W, W.players[id]) <= 20).map((id) => W.players[id].ca - s.caBy[id]);
  return {
    season, transfers: log.length, perClub: r1(log.length / clubs.length), byTier: tierStats,
    squadSize: { min: Math.min(...sizes), p50: pct(sizes, 0.5), max: Math.max(...sizes) }, squadSizeSep15: s.sizesSep || null, maxPerSlot: Math.max(...maxAtSlot),
    sackings: sack.length, sackingsUser: sack.filter((x) => x.user).length, sackPerLeague,
    injuries: injN, injPerClub: r1(injN / clubs.length), injMatch: inj.match - s.injStart.match, injTraining: inj.training - s.injStart.training,
    intake: { clubs: intakes.length, avgN: r1(avg(intakes, (x) => x.n)), avgMaxPa: r1(avg(intakes, (x) => x.maxPa)), golden: intakes.filter((x) => x.golden).length },
    finance: { negBalance: fin.filter((f) => f.bal < 0).length, medWageRatio: r1(pct(fin.map((f) => f.wr), 0.5) * 100), p90WageRatio: r1(pct(fin.map((f) => f.wr), 0.9) * 100) },
    foreignViolationsTR: foreignViol, caDeltaMedian: r1(pct(caDelta, 0.5)), youngGrowthMedian: r1(pct(youngGrowth, 0.5)), youngGrowthP90: r1(pct(youngGrowth, 0.9)),
    players: Object.keys(W.players).length, freeAgents: Object.values(W.players).filter((p) => p.clubId == null).length,
    top: topEnd(W), fa: faProfile(W), faSep15: s.faSep || null, faDropouts: W.career.faDropouts || 0,
  };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const n = +(process.argv[2] || 5), seed = +(process.argv[3] || 11);
  const r = measure(n, seed);
  const { W } = r; delete r.W; delete r.ctx;
  const ms = r.dayMs; r.dayMsAvg = r1(avg(ms)); r.dayMsP95 = pct(ms, 0.95); r.dayMsMax = Math.max(...ms); delete r.dayMs;
  console.log(JSON.stringify(r, null, 1));
  void W; void needRep; void table;
}

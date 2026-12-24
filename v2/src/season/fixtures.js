/**
 * Fixture generation (T1): round robins with balanced home/away, league date planning around international breaks,
 * winter breaks, cup and continental weeks; knockout tie fixtures.
 * @module season/fixtures
 */
import { createFixture } from '../world/schema.js';
import { nextId } from '../core/ids.js';
import { addDays, weekday, inIntlBreak, inWinterBreak, onOrAfter, diffDays } from '../core/time.js';

/**
 * Circle-method round robin. Returns rounds of [home, away] pairs. Each team alternates H/A as evenly as possible;
 * the second half mirrors the first (double round robin).
 * @param {number[]} teams @param {import('../core/rng.js').Rng} rng @param {boolean} double
 */
export function roundRobin(teams, rng, double = true) {
  const t = rng.shuffle(teams.slice());
  if (t.length % 2) t.push(null);
  const n = t.length, rounds = [];
  const fixed = t[0]; let rest = t.slice(1);
  for (let r = 0; r < n - 1; r++) {
    const all = [fixed, ...rest], pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = all[i], b = all[n - 1 - i];
      if (a == null || b == null) continue;
      // alternate the fixed team, and flip pairs by round parity for balance
      // (a fixed per-slot parity: teams move one slot a round, so their home/away alternates every round)
      const flip = i === 0 ? r % 2 === 1 : i % 2 === 1;
      pairs.push(flip ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    rest = [rest[rest.length - 1], ...rest.slice(0, -1)];
  }
  if (double) {
    const second = rounds.map(rd => rd.map(([h, a]) => [a, h]));
    // shuffle round order of the second half slightly but keep derbies apart from round 1 mirror
    return rounds.concat(second);
  }
  return rounds;
}

/**
 * Plan R league round dates (Saturdays + free midweeks) for a country.
 * @returns {{date:string, midweek:boolean}[]}
 */
export function leagueDates(cal, country, R) {
  const weekends = [];
  for (let d = cal.leagueStart; d <= cal.leagueEnd; d = addDays(d, 7)) {
    if (inIntlBreak(cal, d) || inWinterBreak(cal, country, d) || inWinterBreak(cal, country, addDays(d, 1))) continue;
    weekends.push(d);
  }
  let out = weekends.map(d => ({ date: d, midweek: false }));
  if (out.length > R) {
    // drop evenly spread weekends (keep first and last)
    const keep = new Set();
    for (let i = 0; i < R; i++) keep.add(Math.round(i * (out.length - 1) / (R - 1)));
    out = out.filter((_, i) => keep.has(i));
  } else if (out.length < R) {
    const free = cal.freeMidweeks.filter(d => !inWinterBreak(cal, country, d) && d > addDays(cal.leagueStart, 10) && d < addDays(cal.leagueEnd, -3));
    const need = R - out.length;
    const picks = [];
    for (let i = 0; i < need && free.length; i++) picks.push(free.splice(Math.floor((i + 0.5) * free.length / (need - i + 0.5)) % free.length, 1)[0]);
    out = out.concat(picks.map(d => ({ date: d, midweek: true })));
    // still short (long winter breaks + many teams): extend past leagueEnd on weekends
    let d = addDays(cal.leagueEnd, 6);
    while (out.length < R) { out.push({ date: d, midweek: false }); d = addDays(d, 7); }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Spread a round's matches over Fri–Mon (weekend) or Tue–Wed (midweek). */
export function matchDay(base, idx, n, midweek, rng) {
  if (midweek) return addDays(base, idx % 2 === 0 ? 0 : -1); // Wed / Tue
  // Saturday base: ~45% Sat, 40% Sun, Fri/Mon for the rest in bigger leagues
  const r = (idx * 7 + 3) % 20;
  if (n >= 16 && r === 0) return addDays(base, -1);
  if (n >= 16 && r === 1) return addDays(base, 2);
  return addDays(base, r % 2 ? 1 : 0);
}

/** Create league fixtures for a competition stage. */
export function scheduleLeague(W, comp, rng) {
  const st = comp.stages[0];
  const double = comp.format.rr !== 1;
  const rounds = roundRobin(comp.teams, rng, double);
  const dates = leagueDates(W.cal, comp.country, rounds.length);
  st.dates = dates.map(d => d.date);
  const ids = [];
  rounds.forEach((pairs, r) => {
    pairs.forEach(([h, a], i) => {
      const f = createFixture({ id: nextId(W), compId: comp.id, season: comp.season, stage: 0, round: r + 1, rname: `${r + 1}. hafta`,
        date: matchDay(dates[r].date, i, comp.teams.length, dates[r].midweek, rng), home: h, away: a });
      W.fixtures[f.id] = f; ids.push(f.id); fxChanged(W);
    });
  });
  return ids;
}

/**
 * Fixtures for a knockout tie.
 * @param {{neutral?:boolean, dates:string[], rname:string, venue?:Object}} o dates[0] = leg 1 (or single), dates[1] = leg 2
 */
export function tieFixtures(W, comp, stageIdx, tie, o) {
  const legs = tie.legs;
  for (let leg = 1; leg <= legs; leg++) {
    const home = leg === 1 ? tie.a : tie.b, away = leg === 1 ? tie.b : tie.a;
    const f = createFixture({ id: nextId(W), compId: comp.id, season: comp.season, stage: stageIdx, round: leg, leg: legs === 1 ? 0 : leg,
      rname: legs === 1 ? o.rname : `${o.rname} ${leg === 1 ? 'ilk maç' : 'rövanş'}`, date: o.dates[leg - 1] || o.dates[0], home, away, neutral: !!o.neutral, tieId: tie.id });
    if (o.venue) f.venue = o.venue;
    W.fixtures[f.id] = f; tie.fixtures.push(f.id); fxChanged(W);
  }
}
export { onOrAfter, weekday, diffDays };

/** Mark that fixtures were added or removed (date indexes rebuild lazily). Call after any W.fixtures insert/delete. */
export function fxChanged(W) { W.ext = W.ext || {}; W.ext.fxv = (W.ext.fxv || 0) + 1; }

/**
 * Season rollover archive (run once the new season's fixtures exist) so a save does not grow by a whole season of
 * results every year. Fixtures of `keepClubs` (the user's club and the clubs he managed before), the fixtures named in
 * W.history.records and finals are never touched. Every other fixture of the previous season keeps only the score
 * (extra time, penalties) and its goals (`slim: 2`): enough for form strips and "last five" lines that reach back over
 * the summer. Fixtures two or more seasons old are removed: nothing on screen lists them any more (tables, winners and
 * awards live in W.history.seasons, player numbers in p.stats[season]).
 * @param {Object} W @param {Set<number>} keepClubs @returns {{compacted:number, removed:number}}
 */
export function archiveOldSeasons(W, keepClubs) {
  const keepFx = new Set(); const rec = (W.history && W.history.records) || {};
  for (const k in rec) if (rec[k] && rec[k].fixtureId != null) keepFx.add(rec[k].fixtureId);
  let compacted = 0, removed = 0;
  for (const id in W.fixtures) {
    const f = W.fixtures[id];
    if (f.season == null || f.season >= W.season || keepClubs.has(f.home) || keepClubs.has(f.away) || keepFx.has(f.id)) continue;
    const fin = f.neutral && /Final/.test(f.rname || '');
    if (!fin && (f.season < W.season - 1 || !f.result)) { delete W.fixtures[id]; removed++; continue; }
    const r = f.result; if (!r || r.slim === 2) continue;
    const goals = (r.ev || []).filter((e) => e.t === 'g' || e.t === 'og' || e.t === 'pen');
    f.result = { hg: r.hg, ag: r.ag, et: !!r.et, pens: r.pens || null, ...(goals.length ? { ev: goals } : {}), ...(r.motm != null ? { motm: r.motm } : {}), ...(r.src ? { src: r.src } : {}), slim: 2 };
    delete f.att; compacted++;
  }
  if (removed) fxChanged(W);
  return { compacted, removed };
}
/**
 * Archive detail of old results to keep saves small: AI-vs-AI results older than `cutoff` keep score, goals,
 * cards, team stats and man of the match, but drop per-player ratings, line-ups and substitutions (those already
 * live on in each player's season stats). Fixtures of `keepClubs` and finals keep everything.
 * @param {Object} W @param {string} cutoff ISO date @param {Set<number>} keepClubs
 * @returns {number} fixtures slimmed
 */
export function slimOldResults(W, cutoff, keepClubs, vizCutoff = null) {
  let n = 0;
  for (const id in W.fixtures) {
    const f = W.fixtures[id], r = f.result;
    // match-viz blocks (≈1.5 KB) live on the user's fixtures for a year, then go like the other details
    if (r && r.viz && (vizCutoff == null ? f.date < cutoff && !keepClubs.has(f.home) && !keepClubs.has(f.away) : f.date < vizCutoff)) delete r.viz;
    if (!r || r.slim || f.date >= cutoff || keepClubs.has(f.home) || keepClubs.has(f.away) || (f.neutral && /Final/.test(f.rname || ''))) continue;
    delete r.ratings; delete r.lineups;
    if (r.ev) r.ev = r.ev.filter(e => e.t !== 'sub');
    r.slim = 1; n++;
  }
  return n;
}

/**
 * Domestic cups, super cups and end-of-season play-offs (T1).
 *   Cup: all clubs of the country's leagues except B teams; single matches, extra time + penalties, byes for the
 *        strongest top-tier clubs when the field is not a power of two, lower-tier side at home, neutral final.
 *   Super cup: last season's champion v cup winner (runner-up if the same club), neutral, straight to penalties.
 *   Promotion play-off: tier-2 positions after the automatic places (3v6, 4v5 two legs, neutral one-match final).
 *   Relegation play-off: tier-1 (n−relegate) v tier-2 (promote+1), two legs.
 * @module season/cups
 */
import { createCompetition, createStage } from '../world/schema.js';
import { nextId } from '../core/ids.js';
import { addDays } from '../core/time.js';
import { addTie, settleStage, roundName, loserOf } from './ko.js';

const tierOf = (W, id) => { const c = W.clubs[id]; const L = c && W.comps[c.compId]; return L ? L.tier : 9; };

/** Create (once) the cup and super-cup comps of a country. */
export function createCups(W, code, cfg) {
  const country = W.countries[code];
  const cup = createCompetition({ id: nextId(W), key: code + '-CUP', name: cfg.cup, short: cfg.cup, kind: 'cup', country: code, tier: 1,
    prize: { perRound: { 1: 60000, 2: 120000, 3: 250000, 4: 500000, 5: 900000, 6: 1500000, 7: 2500000 }, winner: Math.round(4e6 * cfg.money) } });
  const sc = createCompetition({ id: nextId(W), key: code + '-SC', name: cfg.superCup, short: cfg.superCup, kind: 'supercup', country: code, tier: 1,
    prize: { winner: Math.round(1.5e6 * cfg.money) } });
  W.comps[cup.id] = cup; W.comps[sc.id] = sc;
  country.cupId = cup.id; country.superCupId = sc.id;
}

/** New season: build the cup bracket and draw the first round. */
export function startCup(W, code, Y, rng) {
  const country = W.countries[code], comp = W.comps[country.cupId];
  const teams = country.leagues.flatMap(id => W.comps[id].teams).filter(id => !W.clubs[id].bTeam);
  comp.season = Y; comp.winner = null; comp.cur = 0; comp.active = teams.length >= 2; comp.teams = teams; comp.stages = []; comp.table = [];
  if (!comp.active) return;
  let P = 1; while (P < teams.length) P *= 2;
  const rounds = Math.log2(P);
  // late rounds keep their fixed dates (QF/SF/final), early rounds take the earliest cup midweeks
  const cd = W.cal.cupDates, tail = Math.min(rounds, 3);
  let dates = cd.slice(0, Math.min(rounds - tail, cd.length - 3)).concat(cd.slice(-tail));
  while (dates.length < rounds) dates.unshift(addDays(dates[0], -14));
  const byes = P - teams.length;
  // strongest top-tier clubs get the byes
  const ranked = teams.slice().sort((a, b) => tierOf(W, a) - tierOf(W, b) || W.clubs[b].rep - W.clubs[a].rep);
  const byeSet = new Set(ranked.slice(0, byes));
  for (let r = 0; r < rounds; r++) {
    const n = P >> r;
    comp.stages.push(createStage({ key: 'R' + (r + 1), name: roundName(n, r), type: 'ko', legs: 1, dates: [dates[r]], neutralFinal: n === 2 }));
  }
  comp.ext = { byes: [...byeSet] };
  const first = teams.filter(id => !byeSet.has(id));
  comp.stages[0].teams = first;
  if (first.length) drawCupRound(W, comp, 0, first, rng);
  else { comp.stages[0].done = true; comp.cur = 1; drawCupRound(W, comp, 1, [...byeSet], rng); }
}

function drawCupRound(W, comp, idx, teams, rng) {
  const st = comp.stages[idx];
  st.teams = teams.slice();
  const s = rng.shuffle(teams.slice());
  const final = idx === comp.stages.length - 1;
  for (let k = 0; k + 1 < s.length; k += 2) {
    let a = s[k], b = s[k + 1];
    if (!final) { const ta = tierOf(W, a), tb = tierOf(W, b); if (tb > ta) [a, b] = [b, a]; }
    addTie(W, comp, idx, a, b, { dates: st.dates, neutral: final, venue: final ? cupVenue(W, a, b) : undefined });
  }
}
function cupVenue(W, a, b) {
  const code = W.clubs[a].country;
  const big = Object.values(W.clubs).filter(c => c.country === code && c.id !== a && c.id !== b && c.stadium).sort((x, y) => y.stadium.seats - x.stadium.seats)[0];
  return big ? { name: big.stadium.name, city: big.city, country: code, seats: big.stadium.seats } : null;
}

/** Progress after results. Returns events. */
export function progressCup(W, comp, rng) {
  const ev = [];
  const st = comp.stages[comp.cur];
  if (!st || st.done || !st.ties.length) return ev;
  if (!settleStage(W, st)) return ev;
  st.done = true;
  const winners = st.ties.map(t => t.winner);
  if (comp.cur === comp.stages.length - 1) { comp.winner = winners[0]; ev.push({ type: 'trophy', compId: comp.id, clubId: comp.winner }); return ev; }
  comp.cur++;
  const next = comp.cur === 1 && comp.ext && comp.ext.byes ? winners.concat(comp.ext.byes) : winners;
  drawCupRound(W, comp, comp.cur, next, rng);
  ev.push({ type: 'draw', compId: comp.id, stage: comp.stages[comp.cur].key });
  return ev;
}

/** Super cup fixture for the season (prev = {league, cup, runnerUp}). */
export function startSuperCup(W, code, Y, prev) {
  const country = W.countries[code], comp = W.comps[country.superCupId];
  comp.season = Y; comp.winner = null; comp.cur = 0; comp.stages = []; comp.teams = []; comp.active = false;
  const order = prev.league[code] || [];
  const champ = order[0]; let other = prev.cup[code];
  if (other == null || other === champ || !W.clubs[other]) other = order[1];
  if (champ == null || other == null) return;
  comp.active = true; comp.teams = [champ, other];
  comp.stages = [createStage({ key: 'F', name: 'Final', type: 'ko', legs: 1, dates: [W.cal.superCupDomestic], neutralFinal: true, extraTime: false })];
  addTie(W, comp, 0, champ, other, { dates: [W.cal.superCupDomestic], neutral: true, rname: 'Final', venue: cupVenue(W, champ, other) });
}
export function progressSuperCup(W, comp) {
  const st = comp.stages[0];
  if (!st || st.done || !settleStage(W, st)) return [];
  st.done = true; comp.winner = st.ties[0].winner;
  return [{ type: 'trophy', compId: comp.id, clubId: comp.winner }];
}

/**
 * Create the end-of-season play-offs of a country once its leagues are finished.
 * @returns {number[]} comp ids created
 */
export function startPlayoffs(W, code, rng) {
  const country = W.countries[code];
  const out = [];
  for (let t = 1; t < country.leagues.length; t++) {
    const up = W.comps[country.leagues[t - 1]], low = W.comps[country.leagues[t]];
    const pl = low.places;
    const lastDate = maxDate(W, [up.id, low.id]);
    const eligible = low.table.map(r => r.clubId).filter(id => !W.clubs[id].bTeam);
    const autoUp = eligible.slice(0, pl.promote);
    if (pl.promotePlayoff >= 2) {
      const cands = eligible.slice(pl.promote, pl.promote + 4);
      if (cands.length < 4) continue;
      const comp = playoffComp(W, code, low, 'PO', `${low.name} Play-off`);
      comp.teams = cands;
      const d1 = addDays(lastDate, 3), d2 = addDays(lastDate, 7), d3 = addDays(lastDate, 13);
      comp.stages = [createStage({ key: 'SF', name: 'Yarı final', type: 'ko', legs: 2, dates: [d1, d2], teams: cands }),
        createStage({ key: 'F', name: 'Final', type: 'ko', legs: 1, dates: [d3], neutralFinal: true })];
      // 3 v 6, 4 v 5 — better-placed side at home in the 2nd leg
      addTie(W, comp, 0, cands[3], cands[0], { dates: [d1, d2] });
      addTie(W, comp, 0, cands[2], cands[1], { dates: [d1, d2] });
      comp.ext = { kind: 'promotion', up: up.id, low: low.id, autoUp };
      out.push(comp.id);
    } else if (pl.promotePlayoff === 1 && up.places.relegatePlayoff) {
      const n = up.table.length;
      const top = up.table[n - up.places.relegate - 1]?.clubId, bot = eligible[pl.promote];
      if (top == null || bot == null) continue;
      const comp = playoffComp(W, code, up, 'RPO', `${up.name} Play-off`);
      comp.teams = [top, bot];
      const d1 = addDays(lastDate, 4), d2 = addDays(lastDate, 8);
      comp.stages = [createStage({ key: 'F', name: 'Final', type: 'ko', legs: 2, dates: [d1, d2], teams: [top, bot] })];
      addTie(W, comp, 0, bot, top, { dates: [d1, d2] });
      comp.ext = { kind: 'relegation', up: up.id, low: low.id, autoUp, upTeam: top };
      out.push(comp.id);
    }
  }
  return out;
}
function playoffComp(W, code, base, suffix, name) {
  const key = `${base.key}-${suffix}`;
  let comp = Object.values(W.comps).find(c => c.key === key);
  if (!comp) { comp = createCompetition({ id: nextId(W), key, name, short: 'Play-off', kind: 'playoff', country: code, tier: base.tier }); W.comps[comp.id] = comp; }
  comp.season = W.season; comp.winner = null; comp.cur = 0; comp.active = true; comp.table = [];
  return comp;
}
function maxDate(W, compIds) {
  let d = '';
  const set = new Set(compIds);
  for (const k in W.fixtures) { const f = W.fixtures[k]; if (set.has(f.compId) && f.season === W.season && f.date > d) d = f.date; }
  return d || W.cal.leagueEnd;
}

export function progressPlayoff(W, comp) {
  const ev = [];
  const st = comp.stages[comp.cur];
  if (!st || st.done || !settleStage(W, st)) return ev;
  st.done = true;
  if (comp.cur === comp.stages.length - 1) { comp.winner = st.ties[0].winner; ev.push({ type: 'playoff', compId: comp.id, clubId: comp.winner }); return ev; }
  comp.cur++;
  const [x, y] = st.ties.map(t => t.winner);
  const nx = comp.stages[comp.cur];
  addTie(W, comp, comp.cur, x, y, { dates: nx.dates, neutral: true, venue: cupVenue(W, x, y), rname: 'Final' });
  return ev;
}
export { loserOf };

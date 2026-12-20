/**
 * Season running (T1): applies results to tables/ties, progresses competitions, runs date-driven draws,
 * closes the season (play-offs, awards, history, finals for the career layer) and rolls over to the next one.
 * Pure world logic: the game loop (game/game.js) calls `seasonDay` each morning and `afterResults` after matches.
 * @module season/run
 */
import { stream } from '../core/rng.js';
import { applyToTable, sortTable, markZones } from './tables.js';
import { progressCup, progressSuperCup, startPlayoffs, progressPlayoff } from './cups.js';
import { drawLeaguePhases, progressContinental, contComp, reached } from './continental.js';
import { matchCoeff, closeSeason as closeCoeff } from './coefficients.js';
import { tieOf } from './ko.js';
import { giveAwards } from './awards.js';
import { recordHistory } from './history.js';
import { startSeason } from './setup.js';

/**
 * Morning processing for W.date. Returns events [{type,...}] for news/mail.
 * Rollover happens on cal.rollover (Jun 30) → the next morning (Jul 1) starts the new season.
 */
export function seasonDay(W) {
  const rng = stream(W, 'season'), cal = W.cal, ev = [];
  const d = W.date;
  if (!cal.flags.lp && d >= cal.lpDraw) { drawLeaguePhases(W, rng); cal.flags.lp = true; ev.push({ type: 'lpDraw' }); }
  if (!cal.flags.closed && (d >= cal.awardsDay && allDone(W) || d >= cal.rollover)) {
    forceFinish(W, rng);
    const res = closeSeasonComps(W, rng);
    cal.flags.closed = true;
    ev.push({ type: 'seasonClosed', finals: res.finals, awards: res.awards, moves: res.moves });
  }
  if (cal.flags.closed && !cal.flags.rolled && d >= cal.rollover) {
    applyMoves(W, W.cal.moves || []);
    closeCoeff(W);
    cal.flags.rolled = true;
    ev.push({ type: 'rollover' });
  }
  if (d > cal.end) {
    startSeason(W, W.season + 1);
    ev.push({ type: 'seasonStart', season: W.season });
  }
  return ev;
}

/**
 * Apply a list of fixtures that just got results. Returns {events, leagues:Set<compId>}.
 */
export function afterResults(W, fixtures) {
  const rng = stream(W, 'season');
  const touched = new Map(), ev = [], leagues = new Set();
  for (const f of fixtures) {
    const comp = W.comps[f.compId]; if (!comp || !f.result) continue;
    if (comp.kind === 'league') { applyToTable(comp.table, f); leagues.add(comp.id); }
    else if (comp.kind === 'continental' && comp.stages[f.stage] && comp.stages[f.stage].type === 'leaguePhase') applyToTable(comp.stages[f.stage].table, f);
    if (comp.kind === 'continental') matchCoeff(W, comp, f);
    touched.set(comp.id, comp);
    recordBigResult(W, comp, f);
  }
  for (const comp of touched.values()) {
    if (comp.kind === 'league') {
      sortTable(W, comp, comp.table); markZones(comp, comp.table, comp.places.continental);
      const st = comp.stages[0];
      if (!st.done && comp.table.every(r => r.p >= expectedGames(comp))) {
        st.done = true; comp.winner = comp.table[0].clubId;
        ev.push({ type: 'leagueDone', compId: comp.id, clubId: comp.winner });
        const country = W.countries[comp.country];
        if (!W.cal.flags.po[comp.country] && country.leagues.every(id => W.comps[id].stages[0].done)) {
          W.cal.flags.po[comp.country] = true;
          const ids = startPlayoffs(W, comp.country, rng);
          for (const id of ids) ev.push({ type: 'playoffDraw', compId: id });
        }
      }
    } else if (comp.kind === 'cup') ev.push(...progressCup(W, comp, rng));
    else if (comp.kind === 'supercup') ev.push(...progressSuperCup(W, comp));
    else if (comp.kind === 'continental') ev.push(...progressContinental(W, comp, rng));
    else if (comp.kind === 'playoff') ev.push(...progressPlayoff(W, comp));
  }
  return { events: ev, leagues };
}
const expectedGames = comp => (comp.teams.length - 1) * (comp.format.rr === 1 ? 1 : 2);

/** Was this fixture the deciding match of a KO tie, and who went out? */
export function knockedOut(W, f) {
  const comp = W.comps[f.compId]; if (!comp || f.tieId == null) return null;
  const tie = tieOf(comp, f); if (!tie || tie.winner == null) return null;
  return tie.winner === tie.a ? tie.b : tie.a;
}

function recordBigResult(W, comp, f) {
  const r = W.history.records; const m = Math.abs(f.result.hg - f.result.ag);
  const key = 'bigWin:' + (comp.country || comp.key);
  if (!r[key] || m > r[key].margin) r[key] = { margin: m, fixtureId: f.id, home: f.home, away: f.away, hg: f.result.hg, ag: f.result.ag, season: f.season, compId: comp.id, date: f.date };
}

/** Everything of this season done (leagues, cups, play-offs, continental)? */
export function allDone(W) {
  for (const k in W.fixtures) { const f = W.fixtures[k]; if (f.season === W.season && !f.result) return false; }
  return true;
}

/** Safety net: resolve any unfinished fixture by a coin-flip result (should not happen in a normal season). */
function forceFinish(W, rng) {
  const left = Object.values(W.fixtures).filter(f => f.season === W.season && !f.result);
  if (!left.length) return;
  for (let guard = 0; guard < 20; guard++) {
    const open = Object.values(W.fixtures).filter(f => f.season === W.season && !f.result);
    if (!open.length) break;
    for (const f of open) { const h = rng.int(0, 2), a = rng.int(0, 2); f.result = { hg: h, ag: a, src: 'stub', forced: true, ...(h === a && f.tieId != null ? { pens: { h: 5, a: 4 } } : {}) }; }
    afterResults(W, open);
  }
}

/** Season close: movements, finals for career.seasonEnd, awards, history, next season's qualification ("prev"). */
function closeSeasonComps(W, rng) {
  const moves = computeMoves(W);
  W.cal.moves = moves;
  const moved = new Map(moves.map(m => [m.club, m]));
  const finals = {};
  const prev = { season: W.season, league: {}, cup: {}, ask: contComp(W, 'ASK').winner, ak: contComp(W, 'AK').winner };
  const contKeys = ['ASK', 'AK', 'AFK'].map(k => contComp(W, k));
  for (const code in W.countries) {
    const country = W.countries[code]; if (!country.leagues.length) continue;
    const cup = country.cupId ? W.comps[country.cupId] : null;
    if (cup) prev.cup[code] = cup.winner;
    country.leagues.forEach((lid, ti) => {
      const comp = W.comps[lid];
      const n = comp.table.length;
      if (ti === 0) prev.league[code] = comp.table.map(r => r.clubId);
      for (const r of comp.table) {
        const mv = moved.get(r.clubId);
        const relZone = comp.places.relegate + (comp.places.relegatePlayoff ? 1 : 0);
        let cont = null;
        for (const c of contKeys) { const x = reached(W, c, r.clubId); if (x) { cont = `${c.key}:${x}`; break; } }
        finals[r.clubId] = {
          pos: r.pos, n, tier: comp.tier, compId: comp.id, champion: r.pos === 1, relegated: !!(mv && mv.dir < 0), promoted: !!(mv && mv.dir > 0),
          survived: !mv && relZone > 0 && r.pos > n - relZone - 3, cupWin: !!(cup && cup.winner === r.clubId), cupQF: !!(cup && cupReached(cup, r.clubId) >= cup.stages.length - 3),
          continental: cont, youthMins: 0
        };
      }
    });
  }
  const awards = giveAwards(W);
  recordHistory(W, finals, awards);
  W.history.prev = prev;
  return { finals, awards, moves };
}
function cupReached(cup, id) {
  let last = -1;
  cup.stages.forEach((st, i) => { if (st.ties && st.ties.some(t => t.a === id || t.b === id)) last = i; });
  return last;
}

/** Promotion/relegation list [{club, from, to, dir}] after leagues and play-offs. */
export function computeMoves(W) {
  const out = [];
  const poOf = (key) => Object.values(W.comps).find(c => c.kind === 'playoff' && c.key === key && c.active);
  for (const code in W.countries) {
    const ls = W.countries[code].leagues.map(id => W.comps[id]);
    for (let t = 1; t < ls.length; t++) {
      const up = ls[t - 1], low = ls[t];
      const upRows = up.table.map(r => r.clubId), lowElig = low.table.map(r => r.clubId).filter(id => !W.clubs[id].bTeam);
      const down = upRows.slice(upRows.length - up.places.relegate);
      const ups = lowElig.slice(0, low.places.promote);
      const po = poOf(`${low.key}-PO`), rpo = poOf(`${up.key}-RPO`);
      if (po && po.winner != null) ups.push(po.winner);
      if (rpo && rpo.winner != null && rpo.ext.upTeam !== rpo.winner) { ups.push(rpo.winner); down.push(rpo.ext.upTeam); }
      // keep league sizes: as many down as up
      while (down.length > ups.length) down.shift();
      for (const id of down) out.push({ club: id, from: up.id, to: low.id, dir: -1 });
      for (const id of ups.slice(0, down.length)) out.push({ club: id, from: low.id, to: up.id, dir: 1 });
    }
    const pool = W.countries[code].poolId != null ? W.comps[W.countries[code].poolId] : null;
    if (pool && ls.length) out.push(...exitMoves(W, ls[ls.length - 1], pool, out));
  }
  return out;
}

/**
 * Bottom division ↔ non-league pool (England: League Two's last two drop out of the league system, two non-league
 * clubs come up). Pool clubs that have sat out at least one season are eligible; reputation plus time waited decides
 * (deterministic, so a just-relegated club rarely bounces straight back). A club managed by the player is never
 * dropped out (it is re-elected, as clubs once were): the next club up goes instead.
 */
function exitMoves(W, last, pool, moves) {
  const n = last.places.exit || 0; if (!n) return [];
  const moving = new Set(moves.map(m => m.club));
  const human = W.me && W.me.clubId != null ? W.me.clubId : null;
  const rows = last.table.map(r => r.clubId);
  const outs = [];
  for (let i = rows.length - 1; i >= 0 && outs.length < n; i--) if (rows[i] !== human && !moving.has(rows[i])) outs.push(rows[i]);
  const since = id => W.clubs[id].ext?.poolSince ?? W.season - 1;
  const score = id => (W.clubs[id].rep || 0) + 8 * (W.season - since(id));
  const ins = pool.teams.filter(id => W.clubs[id] && since(id) < W.season).sort((a, b) => score(b) - score(a) || a - b).slice(0, outs.length);
  outs.length = ins.length;
  return outs.map(id => ({ club: id, from: last.id, to: pool.id, dir: -1, out: true }))
    .concat(ins.map(id => ({ club: id, from: pool.id, to: last.id, dir: 1, out: true })));
}

function applyMoves(W, moves) {
  for (const m of moves) {
    const from = W.comps[m.from], to = W.comps[m.to], club = W.clubs[m.club];
    from.teams = from.teams.filter(x => x !== m.club);
    if (!to.teams.includes(m.club)) to.teams.push(m.club);
    club.compId = to.id;
    if (to.kind === 'pool') (club.ext ||= {}).poolSince = W.season;
    else if (from.kind === 'pool') {
      if (club.ext) delete club.ext.poolSince;
      // a season without league income: the club comes back restructured, without an overdraft
      if (club.finance && club.finance.balance < 0) { club.finance.balance = 0; club.finance.debt = 0; }
    }
  }
}
export { contComp };

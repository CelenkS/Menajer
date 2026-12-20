/**
 * Season setup (T1): creates the persistent competitions of a new world and starts each season
 * (calendar, league fixtures, cups, super cups, continental qualifying, coefficient bookkeeping).
 *
 * Competitions are persistent objects keyed by `key` ('TR1', 'TR-CUP', 'ASK'…); each season resets their stages,
 * teams and fixtures. Fixtures older than the previous season are pruned at season start (results live on in
 * W.history and player stats).
 * @module season/setup
 */
import { createCompetition, createStage } from '../world/schema.js';
import { nextId } from '../core/ids.js';
import { stream } from '../core/rng.js';
import { buildCalendar, addDays } from '../core/time.js';
import { calendarConfig } from '../world/countries.js';
import { scheduleLeague, fxChanged } from './fixtures.js';
import { initTable, markZones } from './tables.js';
import { createCups, startCup, startSuperCup } from './cups.js';
import { createContinental, startContinental, slotsForRank } from './continental.js';
import { initCoefficients } from './coefficients.js';

/**
 * Create competitions for a freshly generated world and start its first season.
 * @param {Object} W
 * @param {{initial:boolean, leagueDefs:{key:string,country:string,tier:number,teams:number[]}[], data:Object}} opt
 */
export function setupWorldSeason(W, opt) {
  const rng = stream(W, 'season');
  if (opt.initial) {
    const lc = opt.data.countries.leagueCountries;
    markBTeams(W, opt.data);
    createLeagues(W, opt.leagueDefs.filter(d => !d.pool), lc);
    createPools(W, opt.leagueDefs.filter(d => d.pool), lc);
    for (const code in lc) if (W.countries[code].leagues.length) createCups(W, code, lc[code]);
    createContinental(W);
    initCoefficients(W, opt.data, rng);
    W.history.prev = initialPrev(W, rng);
  }
  startSeason(W, W.season);
  return W;
}

/** B / II teams (and the data pack's other reserve sides, e.g. "Jong Ajax"): cannot be promoted to their parent's tier, no cup, no Europe. */
function markBTeams(W, data) {
  const byName = {};
  const named = (W.mode === 'real' && data && data.realclubs && data.realclubs.bTeams) || {};
  for (const c of Object.values(W.clubs)) byName[c.country + '|' + c.name] = c;
  for (const c of Object.values(W.clubs)) {
    const m = /^(.*\S)\s+(B|II)$/.exec(c.name);
    const parentName = m ? m[1] : named[c.name];
    if (!parentName) continue;
    const parent = byName[c.country + '|' + parentName];
    c.bTeam = parent ? parent.id : true;
  }
}

/**
 * Non-league pools (England): an inactive competition below the bottom division. It has no fixtures or table; clubs
 * relegated out of the bottom division wait here and pool clubs are promoted back in (season/run.js computeMoves).
 */
function createPools(W, defs, lc) {
  for (const d of defs) {
    const cfg = lc[d.country].nonLeague || {};
    const comp = createCompetition({ id: nextId(W), key: d.key, name: cfg.name || `${W.countries[d.country].name} Lig Dışı`, short: cfg.short || 'LİG DIŞI',
      kind: 'pool', country: d.country, tier: d.tier, teams: d.teams.slice(), format: {}, places: { promote: 0, promotePlayoff: 0, relegate: 0, relegatePlayoff: 0, continental: [] } });
    comp.active = false;
    W.comps[comp.id] = comp;
    for (const id of d.teams) W.clubs[id].compId = comp.id;
    W.countries[d.country].poolId = comp.id;
  }
}

function createLeagues(W, defs, lc) {
  const byCountry = {};
  for (const d of defs) if (d.teams.length >= 2) (byCountry[d.country] ||= []).push(d);
  for (const code in byCountry) {
    const list = byCountry[code].sort((a, b) => a.tier - b.tier);
    const cfg = lc[code];
    const comps = list.map((d, i) => {
      const tier = i + 1;
      const base = (cfg.places && cfg.places[tier - 1]) || {};
      const comp = createCompetition({ id: nextId(W), key: `${code}${tier}`, name: cfg.names[tier - 1] || `${W.countries[code].name} ${tier}. Ligi`, short: (cfg.short && cfg.short[tier - 1]) || `${code} ${tier}`,
        kind: 'league', country: code, tier, teams: d.teams.slice(), format: { rr: d.teams.length > 24 ? 1 : 2 },
        places: { promote: base.promote || 0, promotePlayoff: base.promotePlayoff || 0, relegate: base.relegate || 0, relegatePlayoff: base.relegatePlayoff || 0, exit: base.exit || 0, continental: [] },
        tiebreak: cfg.tiebreak === 'h2h' ? { h2h: 1 } : {}, prize: { tvPool: (cfg.tv && cfg.tv[tier - 1]) || 0 } });
      comp.ext = { srcKey: d.key };
      W.comps[comp.id] = comp;
      for (const id of d.teams) W.clubs[id].compId = comp.id;
      return comp;
    });
    // make promotion/relegation consistent between adjacent tiers
    comps.forEach((c, i) => {
      const upper = comps[i - 1], lower = comps[i + 1];
      c.up = upper ? upper.id : null; c.down = lower ? lower.id : null;
      if (!upper) { c.places.promote = 0; c.places.promotePlayoff = 0; }
      if (!lower) { c.places.relegate = 0; c.places.relegatePlayoff = 0; } else c.places.exit = 0; // only the bottom division drops clubs out of the league system
    });
    for (let i = 1; i < comps.length; i++) {
      const up = comps[i - 1].places, lo = comps[i].places;
      if (lo.promotePlayoff === 1 && !up.relegatePlayoff) lo.promotePlayoff = 0;
      if (up.relegatePlayoff && lo.promotePlayoff !== 1) up.relegatePlayoff = 0;
      if (lo.promotePlayoff === 1 && comps[i].teams.length < lo.promote + 1) { lo.promotePlayoff = 0; up.relegatePlayoff = 0; }
      if (lo.promotePlayoff >= 2 && comps[i].teams.length < lo.promote + 4) lo.promotePlayoff = 0;
      const upCount = lo.promote + (lo.promotePlayoff >= 2 ? 1 : 0);
      up.relegate = Math.min(upCount, Math.max(0, comps[i - 1].teams.length - 4));
      lo.promote = Math.min(lo.promote, up.relegate);
      if (lo.promote + (lo.promotePlayoff >= 2 ? 1 : 0) > up.relegate) lo.promotePlayoff = 0;
    }
    W.countries[code].leagues = comps.map(c => c.id);
  }
}

/** "Last season" for the first season: league order by reputation with noise, cup winner among the top clubs. */
function initialPrev(W, rng) {
  const prev = { season: W.season - 1, league: {}, cup: {}, ask: null, ak: null };
  for (const code in W.countries) {
    const c = W.countries[code]; if (!c.leagues.length) continue;
    const L = W.comps[c.leagues[0]];
    const order = L.teams.slice().map(id => [id, W.clubs[id].rep + rng.normal(0, 3.5)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    prev.league[code] = order;
    const top = order.slice(0, 8);
    prev.cup[code] = rng.weighted(top.map((id, i) => [id, 8 - i]));
  }
  const eu = Object.values(W.clubs).filter(c => W.coeff.countries[c.country] && c.compId && W.comps[c.compId].tier === 1).sort((a, b) => b.rep - a.rep);
  prev.ask = rng.weighted(eu.slice(0, 6).map((c, i) => [c.id, 6 - i]));
  const rest = eu.slice(3, 24).filter(c => c.id !== prev.ask);
  prev.ak = rng.weighted(rest.map((c, i) => [c.id, 21 - i]));
  return prev;
}

/**
 * Start season Y: calendar, prune old fixtures, league fixtures, cups, super cups, continental qualifying.
 * Clubs must already sit in their new leagues (season/run.js rollover moves them).
 */
export function startSeason(W, Y) {
  const rng = stream(W, 'season');
  W.season = Y;
  W.cal = buildCalendar(Y, calendarConfig(W));
  W.cal.lpDraw = addDays([W.cal.ASK.po[1], W.cal.AK.po[1], W.cal.AFK.po[1]].sort().pop(), 1);
  W.cal.flags = { lp: false, po: {}, closed: false, rolled: false };
  for (const id in W.fixtures) if (W.fixtures[id].season < Y - 1) delete W.fixtures[id];
  fxChanged(W);
  const prev = W.history.prev;
  for (const c of Object.values(W.comps)) if (c.kind === 'playoff') { c.active = false; c.teams = []; c.stages = []; c.table = []; }
  for (const code in W.countries) {
    const country = W.countries[code];
    if (!country.leagues.length) continue;
    const cc = W.coeff.countries[code];
    for (const lid of country.leagues) {
      const comp = W.comps[lid];
      comp.season = Y; comp.winner = null; comp.cur = 0; comp.active = comp.teams.length >= 2;
      comp.stages = [createStage({ key: 'L', name: 'Lig', type: 'league', teams: comp.teams.slice() })];
      delete comp.stages[0].table;
      comp.table = initTable(comp.teams);
      comp.format.rr = comp.teams.length > 24 ? 1 : 2;
      comp.places.continental = comp.tier === 1 && cc ? continentalZones(cc.rank) : [];
      if (comp.active) comp.fx = scheduleLeague(W, comp, rng);
      markZones(comp, comp.table, comp.places.continental);
    }
    if (country.cupId) { startCup(W, code, Y, rng); startSuperCup(W, code, Y, prev); }
  }
  startContinental(W, Y, prev, rng);
  return W;
}

/** League positions → continental zones for display ([{comp, zone, from, to}]). */
export function continentalZones(rank) {
  const z = [];
  for (const [comp, kind, pos] of slotsForRank(rank)) {
    if (kind !== 'L') continue;
    const zone = comp.toLowerCase();
    const last = z[z.length - 1];
    if (last && last.comp === comp && last.to === pos - 1) last.to = pos; else z.push({ comp, zone, from: pos, to: pos });
  }
  return z;
}

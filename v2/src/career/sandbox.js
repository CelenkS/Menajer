// Menajer 26 — career sandbox: a small virtual world + season driver with a stub match model (T4, dev/test only).
// Used by tests/career*.test.mjs to measure 5-season balance until T1's world/season modules land.
// It follows the ARCHITECTURE §2 schema so the same career code runs on T1's world unchanged.
import { makeRng, clamp, gauss, addDays, dow, seasonOf, seasonEnd as seasonEndDate, slotOf, squadOf, pick, poisson, money, ageOf } from './util.js';
import { genPlayer, nameFor } from './playergen.js';
import { leagueWealth, clubWealth } from './config.js';
import { marketWage, teamLevel, caOf } from './valuation.js';
import * as career from './index.js';
import { isInjured, riskMult } from './injuries.js';
import { teamModifiers } from './dynamics.js';
import { contracts } from './index.js';

export const LEAGUES = [
  { id: 1, code: 'TR', tier: 1, n: 18, rep: [42, 86], name: 'Süper Lig' },
  { id: 2, code: 'TR', tier: 2, n: 18, rep: [22, 50], name: '1. Lig' },
  { id: 3, code: 'EN', tier: 1, n: 20, rep: [58, 93], name: 'Premier' },
  { id: 4, code: 'EN', tier: 2, n: 24, rep: [40, 66], name: 'Championship' },
  { id: 5, code: 'ES', tier: 1, n: 20, rep: [52, 92], name: 'Primera' },
  { id: 6, code: 'NL', tier: 1, n: 18, rep: [38, 80], name: 'Eredivisie' },
];
const COUNTRIES = { TR: { code: 'TR', name: 'Türkiye', rep: 72 }, EN: { code: 'EN', name: 'İngiltere', rep: 95 }, ES: { code: 'ES', name: 'İspanya', rep: 91 }, NL: { code: 'NL', name: 'Hollanda', rep: 76 }, BR: { code: 'BR', name: 'Brezilya', rep: 74 }, DE: { code: 'DE', name: 'Almanya', rep: 89 } };
const TEMPLATE = ['GK', 'GK', 'GK', 'DC', 'DC', 'DC', 'DC', 'DL', 'DL', 'DR', 'DR', 'DM', 'DM', 'MC', 'MC', 'MC', 'MC', 'ML', 'MR', 'AML', 'AMR', 'AMC', 'ST', 'ST', 'ST'];
const CITY = ['Kartal', 'Deniz', 'Yıldız', 'Anadolu', 'Ege', 'Karadeniz', 'Bozkır', 'Liman', 'Dağ', 'Ova', 'Çınar', 'Kale', 'Pınar', 'Rüzgar', 'Güneş', 'Ay', 'Tuna', 'Fırat', 'Toros', 'Uludağ', 'Akdeniz', 'Marmara', 'Kızıl', 'Gök'];
const SUFFIX = { TR: ['spor', ' FK', ' SK', ' Gücü', ' İdman Yurdu'], EN: [' United', ' City', ' Rovers', ' Town', ' Athletic'], ES: [' CF', ' Real', ' Deportivo', ' Atlético', ' UD'], NL: [' FC', ' Vitesse', ' Sparta', ' VV', ' Go Ahead'] };

/** Level (team CA) for a club rep in a league: 70 + 0.7·rep + 6·log2(M). */
export const levelFor = (W, code, tier, rep) => 92 + 0.8 * rep + 7 * Math.log2(Math.max(0.01, leagueWealth(W, code, tier)));

/** Build a sandbox world. opts: { seed, freeAgents, userClubId? (null = unemployed user), userRep, licence } */
export function createWorld(opts = {}) {
  const seed = opts.seed ?? 7;
  const rng = makeRng(seed);
  const W = { v: 1, seed, mode: 'virtual', date: '2026-07-01', season: 2026, me: { personId: null, clubId: null, unemployedSince: null }, countries: JSON.parse(JSON.stringify(COUNTRIES)), clubs: {}, players: {}, people: {}, comps: {}, fixtures: {}, transfers: { log: [], offers: {}, rumours: [] }, news: [], inbox: [], history: { seasons: [], records: {} }, coeff: {}, ui: { shortlist: [], searches: [], settings: {} }, knowledge: {}, career: {}, nextId: 1, seq: 1, rng: {}, ext: {}, cal: {}, meta: { log: [], created: '2026-07-01' } };
  for (const L of LEAGUES) W.comps[L.id] = { id: L.id, name: L.name, kind: 'league', country: L.code, tier: L.tier, teams: [], places: { promote: L.tier === 2 ? 3 : 0, relegate: L.tier === 1 && LEAGUES.some((x) => x.code === L.code && x.tier === 2) ? 3 : 0 }, season: 2026 };
  let cid = 1000;
  const usedNames = new Set();
  for (const L of LEAGUES) {
    for (let i = 0; i < L.n; i++) {
      const t = i / (L.n - 1);
      const rep = Math.round(L.rep[1] - (L.rep[1] - L.rep[0]) * Math.pow(t, 0.8) + gauss(rng) * 2);
      let name; do { name = pick(rng, CITY) + pick(rng, SUFFIX[L.code]); } while (usedNames.has(name)); usedNames.add(name);
      const id = cid++;
      const club = { id, name, short: name.split(' ')[0], abbr: name.slice(0, 3).toUpperCase(), colors: ['#c00', '#fff', '#000'], city: name.split(' ')[0], country: L.code, compId: L.id, rep: clamp(rep, 5, 99), stadium: { name: name + ' Stadı', seats: Math.round((5000 + rep * rep * 7) * (L.code === 'EN' ? 1.3 : 1) / 500) * 500, kind: 'modern', age: 20 }, finance: null, facilities: null, chairmanId: null, managerId: null, staffIds: [], squad: [], youthSquad: [], loanedOut: [], board: null, fans: null, rivals: [], tactics: { formation: '4-3-3' } };
      W.clubs[id] = club; W.comps[L.id].teams.push(id);
      const lvl = levelFor(W, L.code, L.tier, club.rep);
      for (let k = 0; k < TEMPLATE.length; k++) {
        const pos = TEMPLATE[k];
        const starter = k % 2 === 0 || pos === 'ST';
        const age = clamp(Math.round(26 + gauss(rng) * 4), 18, 35);
        let ca = lvl + (starter ? 2 : -9) + gauss(rng) * 6;
        if (age >= 32) ca -= (age - 31) * 3;
        ca = clamp(Math.round(ca), 40, 195);
        const pa = age <= 23 ? clamp(Math.round(ca + (24 - age) * (2 + rng() * 3)), ca, 198) : ca;
        const nat = rng() < 0.72 ? L.code : pick(rng, Object.keys(COUNTRIES).filter((c) => c !== L.code));
        const p = genPlayer(W, rng, { age, ca, pa, pos, nat, clubId: id });
        p.con = { wage: money(marketWage(W, p, leagueWealth(W, L.code, L.tier)) * (0.8 + rng() * 0.4)), until: seasonEndDate(2026 + Math.floor(rng() * 4)), release: null, bonuses: {}, role: 'rotation', since: '2025-07-01' };
        club.squad.push(p.id);
      }
      for (let k = 0; k < 8; k++) {
        const age = 16 + Math.floor(rng() * 3);
        const pa = clamp(Math.round(lvl * 0.75 + 12 + gauss(rng) * 18), 45, 190);
        const p = genPlayer(W, rng, { age, ca: clamp(Math.round(pa * 0.5), 25, pa), pa, nat: L.code, clubId: id });
        p.con = { wage: 200, until: seasonEndDate(2027), role: 'youth', bonuses: {} };
        club.youthSquad.push(p.id);
      }
    }
    const ids = W.comps[L.id].teams;
    for (let r = 0; r < 3; r++) { const a = ids[Math.floor(rng() * ids.length)], b = ids[Math.floor(rng() * ids.length)]; if (a !== b) { W.clubs[a].rivals.push(b); W.clubs[b].rivals.push(a); } }
  }
  // free agents
  for (let i = 0; i < (opts.freeAgents ?? 120); i++) {
    const L = pick(rng, LEAGUES); const lvl = levelFor(W, L.code, L.tier, (L.rep[0] + L.rep[1]) / 2);
    const age = clamp(Math.round(27 + gauss(rng) * 4), 19, 35);
    const p = genPlayer(W, rng, { age, ca: clamp(Math.round(lvl - 8 + gauss(rng) * 8), 60, 195), pa: 0, nat: L.code });
    p.pa = p.ca; p.freeSince = '2026-06-01';
  }
  const ctx = { rng, emit: null, nameFn: nameFor };
  // user manager
  if (opts.user !== false) {
    const id = W.nextId++;
    W.people[id] = { id, name: 'Oyuncu Menajer', born: '1985-05-05', nat: 'TR', role: 'manager', rep: opts.userRep ?? 30, clubId: null, contract: null, history: [], style: 'balanced', sat: { tactical: 12, manMgmt: 12, motivation: 12, youth: 10, discipline: 10, negotiation: 10 }, licence: opts.licence ?? 'b', achievements: { titles: 0, promotions: 0, cups: 0, seasons: 0 } };
    W.me.personId = id;
  }
  career.initWorld(W, ctx);
  if (opts.userClubId === 'tier2') opts.userClubId = W.comps[2].teams[8];
  if (opts.userClubId != null) {
    const club = W.clubs[opts.userClubId];
    const old = W.people[club.managerId]; if (old) { old.clubId = null; old.contract = null; }
    club.managerId = W.me.personId; W.me.clubId = club.id; W.people[W.me.personId].clubId = club.id; W.people[W.me.personId].contract = { wage: 3000, until: '2028-06-30' };
  }
  if (opts.autopilot) W.career.autopilot = true;
  makeFixtures(W);
  return { W, ctx };
}

/** Double round robin; Saturdays from Aug 8, winter break, midweek rounds for big leagues. */
export function makeFixtures(W) {
  W.fixtures = {};
  let fid = 1;
  const season = W.season;
  for (const comp of Object.values(W.comps)) {
    const teams = comp.teams.slice();
    const n = teams.length; const rounds = (n - 1) * 2;
    const dates = []; let d = `${season}-08-08`;
    while (dow(d) !== 6) d = addDays(d, 1);
    while (dates.length < rounds) {
      const md = d.slice(5);
      const brk = md >= '12-22' || md <= '01-08';
      if (!brk) { dates.push(d); if (rounds - dates.length > 0 && dates.length < 18 && rounds > 38 && dates.length % 2 === 1) dates.push(addDays(d, 3)); }
      d = addDays(d, 7);
    }
    dates.sort();
    const arr = teams.slice(); const fixed = arr.shift();
    for (let r = 0; r < n - 1; r++) {
      const all = [fixed, ...arr];
      for (let i = 0; i < n / 2; i++) {
        const a = all[i], b = all[n - 1 - i];
        const [h1, a1] = (r + i) % 2 ? [a, b] : [b, a];
        W.fixtures[fid] = { id: fid++, compId: comp.id, date: dates[r], home: h1, away: a1, result: null };
        W.fixtures[fid] = { id: fid++, compId: comp.id, date: dates[r + n - 1], home: a1, away: h1, result: null };
      }
      arr.unshift(arr.pop());
    }
  }
}

/** Pick an XI (4-3-3 slots) — injured excluded, tired players rested. */
export function pickXI(W, clubId) {
  const sq = squadOf(W, clubId).filter((p) => !isInjured(W, p));
  const slots = ['GK', 'FB', 'FB', 'DC', 'DC', 'DM', 'MC', 'MC', 'W', 'W', 'ST'];
  const used = new Set(); const xi = [];
  const sc = (p) => caOf(p) * (0.75 + 0.25 * ((p.cond ?? 90) / 100)) + ((p.sharp ?? 60) - 60) * 0.05;
  for (const s of slots) {
    const c = sq.filter((p) => !used.has(p.id)).sort((a, b) => (sc(b) - (slotOf(b) === s ? 0 : 15)) - (sc(a) - (slotOf(a) === s ? 0 : 15)))[0];
    if (c) { used.add(c.id); xi.push(c); }
  }
  const bench = sq.filter((p) => !used.has(p.id)).sort((a, b) => sc(b) - sc(a)).slice(0, 7);
  return { xi, bench };
}

/** Stub match: Poisson goals from XI strength, morale/cohesion modifiers, in-match injuries ≈ 0.3/team/match. */
export function playMatch(W, ctx, fx) {
  const rng = ctx.rng;
  const H = pickXI(W, fx.home), A = pickXI(W, fx.away);
  const str = (t, id) => (t.xi.reduce((s, p) => s + caOf(p), 0) / Math.max(1, t.xi.length)) * teamModifiers(W, id, t.xi.map((p) => p.id)).morale;
  const d = str(H, fx.home) - str(A, fx.away) + 3;
  const hg = poisson(rng, 1.45 * Math.exp(d / 30)), ag = poisson(rng, 1.12 * Math.exp(-d / 30));
  const players = {};
  const rate = (t, side, gf, ga) => {
    const subs = t.bench.slice(0, 3);
    t.xi.forEach((p, i) => { const off = i >= 8 && subs[i - 8] && rng() < 0.85; players[p.id] = { side, mins: off ? 60 + Math.floor(rng() * 25) : 90, started: true, rating: 6.6 + (gf - ga) * 0.15 + gauss(rng) * 0.5, goals: 0 }; });
    subs.forEach((p, i) => { if (players[t.xi[8 + i]?.id]?.mins < 90) players[p.id] = { side, mins: 90 - players[t.xi[8 + i].id].mins, started: false, rating: 6.6 + gauss(rng) * 0.4, goals: 0 }; });
    for (let g = 0; g < gf; g++) { const w = t.xi.map((p) => ({ GK: 0, DC: 0.5, FB: 0.6, DM: 0.8, MC: 1.2, W: 2.5, AM: 2.5, ST: 4 }[slotOf(p)])); let r = rng() * w.reduce((s, x) => s + x, 0); for (let i = 0; i < t.xi.length; i++) { r -= w[i]; if (r <= 0) { players[t.xi[i].id].goals++; players[t.xi[i].id].rating += 0.7; break; } } }
    // in-match injury: ≈ 0.3 per team per match
    if (rng() < 0.3) { const ws = t.xi.map((p) => riskMult(W, p)); let r = rng() * ws.reduce((s, x) => s + x, 0); for (let i = 0; i < t.xi.length; i++) { r -= ws[i]; if (r <= 0) { players[t.xi[i].id].inj = {}; break; } } }
  };
  rate(H, 'h', hg, ag); rate(A, 'a', ag, hg);
  // compact events like T1's MatchResult (goal minutes, injuries) so press/talks can read late goals and comebacks
  const ev = [];
  for (const pid in players) { const r = players[pid]; for (let g = 0; g < (r.goals || 0); g++) ev.push({ t: 'g', m: 1 + Math.floor(rng() * 94), side: r.side, p: +pid }); if (r.inj) ev.push({ t: 'inj', m: 10 + Math.floor(rng() * 80), side: r.side, p: +pid }); }
  ev.sort((x, y) => x.m - y.m);
  const lineups = { h: H.xi.map((p) => p.id), a: A.xi.map((p) => p.id) };
  fx.result = { hg, ag, ev, lineups };
  const res = { fixture: fx, hg, ag, players };
  career.onMatch(W, ctx, res);
  return res;
}

/** League table rows sorted. */
export function table(W, compId) {
  const t = {};
  for (const id of W.comps[compId].teams) t[id] = { id, p: 0, pts: 0, gd: 0, gf: 0 };
  for (const f of Object.values(W.fixtures)) {
    if (f.compId !== compId || !f.result) continue;
    const h = t[f.home], a = t[f.away]; if (!h || !a) continue;
    h.p++; a.p++; h.gf += f.result.hg; a.gf += f.result.ag; h.gd += f.result.hg - f.result.ag; a.gd += f.result.ag - f.result.hg;
    if (f.result.hg > f.result.ag) h.pts += 3; else if (f.result.hg < f.result.ag) a.pts += 3; else { h.pts++; a.pts++; }
  }
  return Object.values(t).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf).map((r, i) => ({ ...r, pos: i + 1 }));
}

/** Run one day: career tick, matches of the day, tables. */
export function runDay(W, ctx) {
  career.tick(W, ctx);
  const today = Object.values(W.fixtures).filter((f) => f.date === W.date && !f.result);
  const comps = new Set();
  for (const f of today) { playMatch(W, ctx, f); comps.add(f.compId); }
  for (const c of comps) career.setTable(W, c, table(W, c));
  // season end: after the last round (first day of June)
  if (W.date.slice(5) === '06-01') endSeason(W, ctx);
  W.date = addDays(W.date, 1);
  if (W.date.slice(5) === '07-01') newSeason(W, ctx);
}
function endSeason(W, ctx) {
  const finals = {};
  for (const comp of Object.values(W.comps)) {
    const t = table(W, comp.id); const n = t.length;
    const lower = Object.values(W.comps).find((c) => c.country === comp.country && c.tier === comp.tier + 1);
    const upper = Object.values(W.comps).find((c) => c.country === comp.country && c.tier === comp.tier - 1);
    for (const r of t) finals[r.id] = { pos: r.pos, n, champion: r.pos === 1, relegated: !!lower && r.pos > n - 3, promoted: !!upper && r.pos <= 3, survived: !!lower && r.pos <= n - 3 && r.pos >= n - 6 };
  }
  W.career.finalsLog = W.career.finalsLog || []; W.career.finalsLog.push({ season: W.season, finals });
  career.seasonEnd(W, ctx, finals);
  // club reputation drift (T1 owns reputation.js in the real game)
  for (const id in finals) { const f = finals[id], c = W.clubs[id]; const e = c.board?.expectation; c.rep = clamp(c.rep + (e ? (e.pos - f.pos) / f.n * 4 : 0) + (f.promoted ? 4 : 0) - (f.relegated ? 5 : 0) + (f.champion ? 2 : 0), 5, 99); }
  W._pendingMoves = finals;
}
function newSeason(W, ctx) {
  const finals = W._pendingMoves || {}; delete W._pendingMoves;
  for (const id in finals) {
    const c = W.clubs[id]; const comp = W.comps[c.compId];
    const to = finals[id].relegated ? Object.values(W.comps).find((x) => x.country === comp.country && x.tier === comp.tier + 1) : finals[id].promoted ? Object.values(W.comps).find((x) => x.country === comp.country && x.tier === comp.tier - 1) : null;
    if (to) { comp.teams = comp.teams.filter((x) => x !== +id); to.teams.push(+id); c.compId = to.id; }
  }
  W.season++;
  makeFixtures(W);
  W.career.lastTable = {};
  career.seasonStart(W, ctx);
}

/** Run n days. */
export function runDays(W, ctx, n) { for (let i = 0; i < n; i++) runDay(W, ctx); }
/** Run until a date (exclusive). */
export function runUntil(W, ctx, date) { while (W.date < date) runDay(W, ctx); }
export { contracts, ageOf, teamLevel, clubWealth };

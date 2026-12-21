/**
 * Read-only selectors over the World (T1). The UI (T5) reads ONLY through functions in game/ (this file + game.js).
 * All functions are pure: (W, …) → plain data. Never mutate what they return if it is a live entity.
 * Need another selector? → studio/requests/t1.md.
 * @module game/selectors
 */
import { ageOn, clamp } from '../core/util.js';
import { abilityAt, bestPositions } from '../world/ability.js';
import { POS_LABEL, ATTRS } from '../world/schema.js';
import { windowState, formatDate, seasonLabel, diffDays } from '../core/time.js';

// ------------------------------------------------------------------ entities
export const club = (W, id) => W.clubs[id] || null;
export const player = (W, id) => W.players[id] || null;
export const person = (W, id) => W.people[id] || null;
export const comp = (W, id) => W.comps[id] || null;
export const fixture = (W, id) => W.fixtures[id] || null;
export const country = (W, code) => W.countries[code] || null;
export const compByKey = (W, key) => Object.values(W.comps).find(c => c.key === key) || null;

export const me = W => W.me;
export const myClub = W => (W.me.clubId != null ? W.clubs[W.me.clubId] : null);
export const myPerson = W => W.people[W.me.personId] || null;
export const today = W => W.date;
export const seasonName = W => seasonLabel(W.season);
export const dateLabel = (W, d = W.date, opt) => formatDate(d, opt);

/** Age in years today. */
export const age = (W, p) => ageOn(p.born, W.date);
/** Is the player unavailable (injured or banned for compId)? */
export function unavailable(W, p, compId = null) {
  if (p.inj && p.inj.until > W.date) return 'inj';
  if (p.ban > 0 && (p.banComp == null || compId == null || p.banComp === compId)) return 'ban';
  return null;
}

// ------------------------------------------------------------------ squads
/**
 * Players of a club.
 * @param {{youth?:boolean, loanedOut?:boolean}} [opt]
 * @returns {Object[]} Player objects
 */
export function squad(W, clubId, opt = {}) {
  const c = W.clubs[clubId]; if (!c) return [];
  const out = c.squad.map(id => W.players[id]);
  if (opt.youth) for (const id of c.youthSquad) out.push(W.players[id]);
  if (opt.loanedOut) for (const id of c.loanedOut) if (W.players[id]) out.push(W.players[id]);
  return out;
}

/** Formation slot lists (also used by the fast sim). T2's tactics.js is the authority for real formations. */
export const FORMATIONS = {
  '4-4-2': ['GK', 'DL', 'DC', 'DC', 'DR', 'ML', 'MC', 'MC', 'MR', 'ST', 'ST'],
  '4-3-3': ['GK', 'DL', 'DC', 'DC', 'DR', 'DM', 'MC', 'MC', 'AML', 'AMR', 'ST'],
  '4-2-3-1': ['GK', 'DL', 'DC', 'DC', 'DR', 'DM', 'DM', 'AML', 'AMC', 'AMR', 'ST'],
  '4-1-4-1': ['GK', 'DL', 'DC', 'DC', 'DR', 'DM', 'ML', 'MC', 'MC', 'MR', 'ST'],
  '3-5-2': ['GK', 'DC', 'DC', 'DC', 'WBL', 'WBR', 'DM', 'MC', 'MC', 'ST', 'ST'],
  '3-4-3': ['GK', 'DC', 'DC', 'DC', 'WBL', 'MC', 'MC', 'WBR', 'AML', 'AMR', 'ST'],
  '5-3-2': ['GK', 'WBL', 'DC', 'DC', 'DC', 'WBR', 'MC', 'MC', 'MC', 'ST', 'ST'],
  '4-4-1-1': ['GK', 'DL', 'DC', 'DC', 'DR', 'ML', 'MC', 'MC', 'MR', 'AMC', 'ST']
};

/** abilityAt memo per player object; invalidated when CA or familiarity changes (development is weekly). */
const AB = new WeakMap();
function abilityCached(p, pos) {
  let c = AB.get(p);
  const ver = p.ca * 1000 + (p.posR ? Object.keys(p.posR).length : 0);
  if (!c || c.v !== ver || c.at !== p.at) { c = { v: ver, at: p.at, m: {} }; AB.set(p, c); }
  const x = c.m[pos];
  if (x !== undefined) return x;
  return (c.m[pos] = abilityAt(p, pos));
}

/**
 * Simple best XI for a club (AI default and the fast sim). Greedy by scarcity, skips unavailable players,
 * condition below 50 costs a little. Returns slots in formation order.
 * @returns {{formation:string, xi:{pos:string, id:number, a:number}[], bench:number[]}}
 */
export function pickXI(W, clubId, formation = null, compId = null) {
  const c = W.clubs[clubId];
  formation = formation || (c.tactics && c.tactics.formation) || (W.people[c.managerId]?.style?.formation) || '4-2-3-1';
  const pool = squad(W, clubId).filter(p => !unavailable(W, p, compId));
  if (pool.length < 14) for (const id of c.youthSquad) { const p = W.players[id]; if (p && !unavailable(W, p, compId)) pool.push(p); }
  return pickXIFrom(W, pool, formation);
}

/** Best XI + bench from any list of available players (clubs and national teams). */
export function pickXIFrom(W, pool, formation = '4-2-3-1') {
  const slots = FORMATIONS[formation] || FORMATIONS['4-2-3-1'];
  const used = new Set(), xi = [];
  const order = slots.map((pos, i) => ({ pos, i })).sort((a, b) => (a.pos === 'GK' ? -1 : b.pos === 'GK' ? 1 : 0));
  const res = new Array(slots.length);
  for (const { pos, i } of order) {
    let best = null, bestA = -1;
    for (const p of pool) {
      if (used.has(p.id)) continue;
      const a = abilityCached(p, pos) * (p.cond < 50 ? 0.85 : p.cond < 75 ? 0.96 : 1);
      if (a > bestA) { bestA = a; best = p; }
    }
    if (best) { used.add(best.id); res[i] = { pos, id: best.id, a: bestA }; } else res[i] = { pos, id: null, a: 0 };
  }
  for (const r of res) xi.push(r);
  const bench = pool.filter(p => !used.has(p.id)).sort((a, b) => b.ca - a.ca).slice(0, 9).map(p => p.id);
  return { formation, xi, bench };
}

/**
 * Team strength summary used by fast sims, previews and odds.
 * @returns {{xi:number, att:number, mid:number, def:number, gk:number, depth:number}} ability numbers (1..200 scale)
 */
export function teamStrength(W, clubId, compId = null) {
  const { xi, bench } = pickXI(W, clubId, null, compId);
  const g = { G: [], D: [], M: [], A: [] };
  const grp = pos => (pos === 'GK' ? 'G' : /^(DL|DC|DR|WBL|WBR)$/.test(pos) ? 'D' : /^(DM|ML|MC|MR)$/.test(pos) ? 'M' : 'A');
  let tot = 0;
  for (const s of xi) { g[grp(s.pos)].push(s.a); tot += s.a; }
  const m = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 60);
  const depth = bench.length ? bench.slice(0, 5).reduce((s, id) => s + W.players[id].ca, 0) / Math.min(5, bench.length) : 50;
  return { xi: tot / 11, att: m(g.A), mid: m(g.M), def: m(g.D), gk: m(g.G), depth };
}

// ------------------------------------------------------------------ fixtures
/** All fixtures of a club (current season by default), sorted by date. */
export function fixturesOf(W, clubId, { season = W.season, compId = null, from = null, to = null, played = null } = {}) {
  const out = [];
  for (const id in W.fixtures) {
    const f = W.fixtures[id];
    if (f.home !== clubId && f.away !== clubId) continue;
    if (season != null && f.season !== season) continue;
    if (compId != null && f.compId !== compId) continue;
    if (from && f.date < from) continue;
    if (to && f.date > to) continue;
    if (played === true && !f.result) continue;
    if (played === false && f.result) continue;
    out.push(f);
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
}
export function nextFixture(W, clubId) { return fixturesOf(W, clubId, { from: W.date, played: false })[0] || null; }
export function lastResults(W, clubId, n = 5) { const f = fixturesOf(W, clubId, { played: true, season: null }); return f.slice(-n); }
/** Fixtures on a date (index built lazily by game.js; this is the slow path). */
export function fixturesOn(W, date) { return Object.values(W.fixtures).filter(f => f.date === date); }

/** 'G' | 'B' | 'M' for clubId in a played fixture (Turkish: galibiyet / beraberlik / mağlubiyet). Penalty shoot-outs count as draws. */
export function outcome(f, clubId) {
  if (!f.result) return null;
  const { hg, ag } = f.result; const mine = f.home === clubId ? hg : ag, theirs = f.home === clubId ? ag : hg;
  return mine > theirs ? 'G' : mine < theirs ? 'M' : 'B';
}
/** Who advanced/won the fixture (incl. penalties); null for a draw without shoot-out. */
export function winnerOf(f) {
  const r = f.result; if (!r) return null;
  if (r.hg !== r.ag) return r.hg > r.ag ? f.home : f.away;
  if (r.pens) return r.pens.h > r.pens.a ? f.home : f.away;
  return null;
}
/** "2-1" or "1-1 (4-3 pen.)" */
export function scoreText(f) {
  const r = f.result; if (!r) return '-';
  let s = `${r.hg}-${r.ag}`; if (r.et && !r.pens) s += ' (uz.)'; if (r.pens) s += ` (${r.pens.h}-${r.pens.a} pen.)`; return s;
}

// ------------------------------------------------------------------ competitions
/** League table rows with club display data. */
export function table(W, compId, stageIdx = null) {
  const c = W.comps[compId]; if (!c) return [];
  const st = c.stages[stageIdx ?? (c.kind === 'league' ? 0 : c.cur)];
  const rows = (c.kind === 'league' || c.kind === 'playoff' ? c.table : st && st.table) || c.table || [];
  return rows.map(r => ({ ...r, gd: r.gf - r.ga, name: W.clubs[r.clubId].name, short: W.clubs[r.clubId].short, colors: W.clubs[r.clubId].colors }));
}
/** Competitions a club takes part in this season. */
export function compsOfClub(W, clubId) {
  return Object.values(W.comps).filter(c => c.active && c.teams.includes(clubId)).sort((a, b) => order(a) - order(b));
}
const KIND_ORDER = { league: 0, cup: 2, continental: 1, supercup: 3, playoff: 4 };
const order = c => KIND_ORDER[c.kind] * 100 + c.tier;
/** Leagues of a country, top tier first. */
export function leaguesOf(W, code) { const c = W.countries[code]; return c ? c.leagues.map(id => W.comps[id]) : []; }
/** All countries that have leagues, by reputation. */
export function leagueCountries(W) { return Object.values(W.countries).filter(c => c.leagues.length).sort((a, b) => b.rep - a.rep); }

/** Top scorers of a competition (this season): [{playerId, name, clubId, g, a, apps}] */
export function topScorers(W, compId, n = 20) {
  const out = [];
  const c = W.comps[compId]; if (!c) return out;
  const clubs = new Set(c.teams);
  for (const id in W.players) {
    const p = W.players[id];
    const st = p.stats[c.season]; if (!st || !st.byComp) continue;
    const s = st.byComp[compId]; if (!s || (!s.g && !s.a)) continue;
    out.push({ playerId: p.id, name: p.name, clubId: p.clubId, g: s.g, a: s.a, apps: s.apps, inComp: clubs.has(p.clubId) });
  }
  return out.sort((a, b) => b.g - a.g || b.a - a.a || a.apps - b.apps).slice(0, n);
}

// ------------------------------------------------------------------ inbox, news
export const inbox = (W, { unread = false } = {}) => W.inbox.filter(m => !unread || !m.read).slice().reverse();
export const unreadCount = W => W.inbox.reduce((s, m) => s + (m.read ? 0 : 1), 0);
export const news = (W, { cat = null, limit = 50, country = null } = {}) => {
  const out = [];
  for (let i = W.news.length - 1; i >= 0 && out.length < limit; i--) { const n = W.news[i]; if ((!cat || n.cat === cat) && (!country || n.country === country)) out.push(n); }
  return out;
};

// ------------------------------------------------------------------ transfers & calendar
export function transferWindow(W, code = null) {
  code = code || (myClub(W) ? myClub(W).country : 'TR');
  return windowState(W.cal, code, W.date);
}
/** Upcoming key dates for the calendar strip: [{date, kind, label}] */
export function keyDates(W, days = 60, from = W.date) {
  const cal = W.cal, out = [], to = addD(from, days);
  const add = (date, kind, label) => { if (date && date >= from && date <= to) out.push({ date, kind, label }); };
  const code = myClub(W) ? myClub(W).country : 'TR';
  const w = cal.windows[code] || cal.windows['*'];
  add(w.summer.close, 'deadline', 'Yaz transfer dönemi son gün'); add(w.winter.open, 'window', 'Ara transfer dönemi açılıyor'); add(w.winter.close, 'deadline', 'Ara transfer dönemi son gün');
  for (const b of cal.intl) add(b.start, 'intl', b.name);
  if (cal.winter[code]) add(cal.winter[code].start, 'winter', 'Devre arası');
  add(cal.youthIntake[code], 'youth', 'Altyapı alım günü');
  add(cal.leagueStart, 'league', 'Lig başlıyor');
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// ------------------------------------------------------------------ player search
/**
 * Detailed player search (transfer centre). All filters optional.
 * @param {Object} f
 * @param {Object<string,[number,number]>} [f.attrs]  e.g. { fin:[15,20], dri:[15,20] }
 * @param {[number,number]} [f.age]
 * @param {string[]} [f.pos]            natural position codes (any of)
 * @param {string[]} [f.nat]
 * @param {number[]} [f.compIds]        league comp ids
 * @param {[number,number]} [f.value]
 * @param {[number,number]} [f.wage]    weekly
 * @param {string} [f.contractBefore]   contract ends on/before this date
 * @param {'any'|'free'|'listed'|'loanListed'} [f.status]  listed flags live in p.ext.career (T4)
 * @param {boolean} [f.excludeMine]
 * @param {[number,number]} [f.ca]      only for debug/assistant views; UI should not expose true CA
 * @param {string} [f.text]             name contains
 * @param {number} [f.limit]
 * @param {(p:Object)=>number} [f.sort] descending key
 * @returns {Object[]} players
 */
export function searchPlayers(W, f = {}) {
  const out = [], lim = f.limit ?? 200, mine = W.me.clubId;
  const comps = f.compIds ? new Set(f.compIds) : null;
  const text = f.text ? f.text.toLocaleLowerCase('tr') : null;
  const ak = f.attrs ? Object.keys(f.attrs).filter(k => ATTRS.includes(k)) : [];
  for (const id in W.players) {
    const p = W.players[id];
    if (p.retired) continue;
    if (f.excludeMine && p.clubId === mine && mine != null) continue;
    if (f.status === 'free' && p.clubId != null) continue;
    if (f.status === 'listed' && !(p.ext && p.ext.career && p.ext.career.listed)) continue;
    if (f.status === 'loanListed' && !(p.ext && p.ext.career && p.ext.career.loanListed)) continue;
    if (f.pos && !p.pos.some(x => f.pos.includes(x))) continue;
    if (f.nat && !f.nat.includes(p.nat) && !(p.nat2 && f.nat.includes(p.nat2))) continue;
    if (comps && !(p.clubId != null && comps.has(W.clubs[p.clubId].compId))) continue;
    if (f.value && (p.value < f.value[0] || p.value > f.value[1])) continue;
    if (f.wage && p.con && (p.con.wage < f.wage[0] || p.con.wage > f.wage[1])) continue;
    if (f.contractBefore && p.con && p.con.until > f.contractBefore) continue;
    if (f.ca && (p.ca < f.ca[0] || p.ca > f.ca[1])) continue;
    if (f.age) { const a = ageOn(p.born, W.date); if (a < f.age[0] || a > f.age[1]) continue; }
    let ok = true; for (const k of ak) { const v = p.at[k], [lo, hi] = f.attrs[k]; if (v < lo || v > hi) { ok = false; break; } }
    if (!ok) continue;
    if (text && !p.name.toLocaleLowerCase('tr').includes(text)) continue;
    out.push(p);
  }
  const key = f.sort || (p => p.value);
  out.sort((a, b) => key(b) - key(a));
  return out.slice(0, lim);
}

// ------------------------------------------------------------------ presentation helpers
/** "STP, DOS" from natural positions. */
export const posText = p => p.pos.map(x => POS_LABEL[x]).join(', ');
/** Best positions with ability for the profile's position map. */
export const positionMap = p => bestPositions(p, 14).map(x => ({ pos: x.pos, label: POS_LABEL[x.pos], a: Math.round(x.a), r: p.posR[x.pos] || 0 }));
/** 1..5 notch level of an ability number relative to a reference (e.g. league average). For UI meters. */
export const notch = (a, ref) => clamp(Math.round(3 + (a - ref) / 12), 1, 5);
/** Days until a date. */
export const daysUntil = (W, d) => diffDays(W.date, d);

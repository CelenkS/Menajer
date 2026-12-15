/**
 * National teams (T1): squads, qualifiers and friendlies in the international breaks, and a summer tournament
 * every season. The tournament alternates: "Dünya Şampiyonası" (32 teams, all confederations) in even
 * years and "Avrupa Uluslar Şampiyonası" (16 European teams) in odd years. Both names are generic, not licensed.
 *
 * Model:
 *  - a nation has a team when at least 23 senior players (3 goalkeepers) hold its nationality;
 *  - squads (23: 3 GK + 20 best outfield by CA, injured players left out) are named on the first day of each break;
 *  - Sep/Oct/Nov breaks: 6 qualifier rounds (groups of 2–5 per confederation, pots by team rating);
 *    March: 2 friendlies against similar-strength teams;
 *  - qualified teams (group winners, then the best runners-up per confederation slot) play in June
 *    (groups of 4 → knockout, neutral venues, extra time and penalties).
 *  - matches use the same fast model as club matches (game/results.quickSim) with national line-ups.
 *  - players: p.ext.intl = {caps, goals}; playing costs condition; the call-up list is mailed to the human manager.
 * Stored in W.intl (plain JSON, saved with the world).
 * @module season/nations
 */
import { stream } from '../core/rng.js';
import { addDays } from '../core/time.js';
import { roundRobin } from './fixtures.js';

const MIN_SQUAD = 23;
const WORLD_SLOTS = { EU: 14, SA: 6, AF: 5, AS: 4, NA: 2, OC: 1 };
const CONF_NAME = { EU: 'Avrupa', SA: 'Güney Amerika', AF: 'Afrika', AS: 'Asya', NA: 'Kuzey ve Orta Amerika', OC: 'Okyanusya' };

/** Tournament of the summer that ends season Y (played June Y+1). */
export function tournamentOf(Y) {
  const year = Y + 1;
  return year % 2 === 0
    ? { kind: 'world', year, name: `${year} Dünya Şampiyonası`, size: 32, slots: WORLD_SLOTS }
    : { kind: 'euro', year, name: `${year} Avrupa Uluslar Şampiyonası`, size: 16, slots: { EU: 16 } };
}

/** Eligible nations with their current squad pools. */
function nationPools(W) {
  const by = {};
  for (const id in W.players) {
    const p = W.players[id];
    if (p.youth || p.retired) continue;
    (by[p.nat] ||= []).push(p);
  }
  const out = {};
  for (const code in by) {
    const list = by[code];
    if (list.length < MIN_SQUAD || list.filter(p => p.pos[0] === 'GK').length < 3 || !W.countries[code]) continue;
    out[code] = list;
  }
  return out;
}

/** 23-man squad: 3 GK + 20 outfield, best CA, fit players first. */
function pickSquad(W, list) {
  const fit = p => !(p.inj && p.inj.until > W.date);
  const sorted = list.slice().sort((a, b) => (fit(b) - fit(a)) || b.ca - a.ca);
  const gk = sorted.filter(p => p.pos[0] === 'GK').slice(0, 3);
  const out = sorted.filter(p => p.pos[0] !== 'GK').slice(0, MIN_SQUAD - gk.length);
  return gk.concat(out).map(p => p.id);
}
const rating = (W, ids) => { const c = ids.map(id => W.players[id]?.ca || 0).sort((a, b) => b - a).slice(0, 11); return Math.round(c.reduce((s, x) => s + x, 0) / Math.max(1, c.length)); };

/** Create or refresh W.intl.teams (called at world creation and each season start). */
export function refreshTeams(W) {
  W.intl ||= { teams: {}, seq: 0, matches: {}, history: [], season: null, cur: null };
  const pools = nationPools(W);
  for (const code in W.intl.teams) if (!pools[code]) W.intl.teams[code].active = false;
  for (const code in pools) {
    const t = W.intl.teams[code] ||= { code, active: true, squad: [], rating: 0, rec: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }, titles: [] };
    t.active = true;
    t.squad = pickSquad(W, pools[code]);
    t.rating = rating(W, t.squad);
  }
  return W.intl;
}

const teamsOf = (W, conf) => Object.values(W.intl.teams).filter(t => t.active && (!conf || W.countries[t.code].conf === conf)).sort((a, b) => b.rating - a.rating);

/** Split n sorted teams into groups of 2–5 (pots by rating, snake order). */
function makeGroups(teams, rng) {
  const n = teams.length;
  if (n <= 1) return n ? [[teams[0].code]] : [];
  let sizes;
  if (n <= 5) sizes = [n];
  else {
    const g = Math.floor(n / 4), r = n % 4;
    sizes = Array(g).fill(4);
    if (r === 1) sizes[0] = 5;
    else if (r === 2) { sizes[0] = 3; sizes.push(3); }
    else if (r === 3) sizes.push(3);
  }
  const groups = sizes.map(() => []);
  // pots: draw the k-th best remaining into each group that still has room
  let i = 0;
  while (i < n) {
    const open = groups.map((g, gi) => gi).filter(gi => groups[gi].length < sizes[gi]);
    const pot = teams.slice(i, i + open.length);
    const order = rng.shuffle(open.slice());
    pot.forEach((t, k) => groups[order[k]].push(t.code));
    i += pot.length;
  }
  return groups;
}

/** Match dates of a season's breaks: two per break (Thursday, Sunday). */
function breakDates(W) {
  return W.cal.intl.map(b => [addDays(b.start, 3), addDays(b.start, 6)]);
}

function newMatch(W, o) {
  const id = 'i' + (++W.intl.seq);
  W.intl.matches[id] = { id, season: W.season, result: null, neutral: false, ...o };
  return id;
}

/** Plan a season: qualifier groups for the coming summer tournament, friendlies, and the tournament shell. */
export function planSeason(W) {
  const rng = stream(W, 'intl');
  refreshTeams(W);
  // keep only this and last season's matches
  for (const id in W.intl.matches) if (W.intl.matches[id].season < W.season - 1) delete W.intl.matches[id];
  const T = tournamentOf(W.season);
  const dates = breakDates(W);
  const qualDates = dates.slice(0, 3).flat(); // 6 rounds Sep–Nov
  const cur = { season: W.season, ...T, groups: {}, qualified: null, tour: null, friendlyDates: dates.slice(3).flat() };
  const confs = Object.keys(T.slots);
  const inQual = new Set();
  for (const conf of confs) {
    const teams = teamsOf(W, conf);
    const groups = makeGroups(teams, rng);
    cur.groups[conf] = groups.map((codes, gi) => {
      codes.forEach(c => inQual.add(c));
      const rounds = codes.length >= 5 ? roundRobin(codes, rng, false) : roundRobin(codes, rng, true);
      const ids = [];
      rounds.forEach((pairs, r) => pairs.forEach(([h, a]) => ids.push(newMatch(W, { kind: 'qual', conf, group: gi, round: r + 1, date: qualDates[Math.min(r, qualDates.length - 1)], home: h, away: a, name: `${T.name} Elemeleri` }))));
      return { name: `${CONF_NAME[conf]} ${String.fromCharCode(65 + gi)} Grubu`, codes, ids };
    });
  }
  // nations without qualifiers this season play friendlies in the autumn too
  const idle = teamsOf(W).filter(t => !inQual.has(t.code)).map(t => t.code);
  qualDates.forEach((d, k) => { if (k % 1 === 0) friendlies(W, rng, idle, d); });
  // March: everyone
  for (const d of cur.friendlyDates) friendlies(W, rng, teamsOf(W).map(t => t.code), d);
  W.intl.cur = cur;
  W.intl.season = W.season;
}

/** Pair teams of similar strength for friendlies on a date. */
function friendlies(W, rng, codes, date) {
  const list = codes.slice().sort((a, b) => W.intl.teams[b].rating - W.intl.teams[a].rating);
  for (let i = 0; i + 1 < list.length; i += 2) {
    const [h, a] = rng.chance(0.5) ? [list[i], list[i + 1]] : [list[i + 1], list[i]];
    newMatch(W, { kind: 'friendly', date, home: h, away: a, name: 'Hazırlık maçı' });
  }
}

/** Group table rows for a list of match ids. */
export function groupTable(W, codes, ids) {
  const rows = Object.fromEntries(codes.map(c => [c, { code: c, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  for (const id of ids) {
    const m = W.intl.matches[id]; if (!m || !m.result) continue;
    const H = rows[m.home], A = rows[m.away], r = m.result;
    H.p++; A.p++; H.gf += r.hg; H.ga += r.ag; A.gf += r.ag; A.ga += r.hg;
    if (r.hg > r.ag) { H.w++; A.l++; H.pts += 3; } else if (r.hg < r.ag) { A.w++; H.l++; A.pts += 3; } else { H.d++; A.d++; H.pts++; A.pts++; }
  }
  return Object.values(rows).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || (W.intl.teams[b.code].rating - W.intl.teams[a.code].rating));
}

/** Qualified teams once all qualifiers are played. */
function resolveQualified(W) {
  const cur = W.intl.cur, q = [];
  for (const conf in cur.slots) {
    const slots = cur.slots[conf];
    const groups = (cur.groups[conf] || []).map(g => groupTable(W, g.codes, g.ids));
    const byPlace = k => groups.map(t => t[k]).filter(Boolean).sort((a, b) => (b.pts / Math.max(1, b.p)) - (a.pts / Math.max(1, a.p)) || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
    const picked = [];
    for (let k = 0; k < 5 && picked.length < slots; k++) for (const r of byPlace(k)) if (picked.length < slots) picked.push(r.code);
    q.push(...picked);
  }
  // fill from the best teams if a confederation could not use its slots
  for (const t of teamsOf(W)) if (q.length < cur.size && !q.includes(t.code)) q.push(t.code);
  cur.qualified = q.slice(0, cur.size);
}

/** Tournament draw: groups of 4 by pots, at most two European teams in a group (world). */
function drawTournament(W) {
  const rng = stream(W, 'intl');
  const cur = W.intl.cur, year = cur.year;
  const teams = cur.qualified.slice().sort((a, b) => W.intl.teams[b].rating - W.intl.teams[a].rating);
  const G = cur.size / 4, groups = Array.from({ length: G }, () => []);
  for (let pot = 0; pot < 4; pot++) {
    const potTeams = rng.shuffle(teams.slice(pot * G, pot * G + G));
    for (const c of potTeams) {
      const conf = W.countries[c].conf;
      const ok = gi => groups[gi].length === pot && groups[gi].filter(x => W.countries[x].conf === conf).length < (conf === 'EU' ? 2 : 1);
      let gi = groups.findIndex((g, i) => ok(i));
      if (gi < 0) gi = groups.findIndex(g => g.length === pot);
      groups[gi].push(c);
    }
  }
  const gd = [`${year}-06-10`, `${year}-06-14`, `${year}-06-18`];
  const tour = { groups: groups.map((codes, gi) => {
    const rounds = roundRobin(codes, rng, false), ids = [];
    rounds.forEach((pairs, r) => pairs.forEach(([h, a]) => ids.push(newMatch(W, { kind: 'tour', stage: 'group', group: gi, round: r + 1, date: gd[r], home: h, away: a, neutral: true, name: `${cur.name}, ${String.fromCharCode(65 + gi)} Grubu` }))));
    return { name: `${String.fromCharCode(65 + gi)} Grubu`, codes, ids };
  }), ko: [], winner: null, runnerUp: null };
  tour.koDates = cur.size === 32 ? [`${year}-06-21`, `${year}-06-24`, `${year}-06-26`, `${year}-06-28`] : [`${year}-06-22`, `${year}-06-25`, `${year}-06-28`];
  cur.tour = tour;
}

const KO_NAME = n => (n === 2 ? 'Final' : n === 4 ? 'Yarı final' : n === 8 ? 'Çeyrek final' : 'Son 16');

/** After group matches: first knockout round; after a knockout round: the next one. */
function progressTournament(W) {
  const cur = W.intl.cur, tour = cur.tour; if (!tour || tour.winner) return [];
  const ev = [];
  const groupIds = tour.groups.flatMap(g => g.ids);
  if (!tour.ko.length) {
    if (!groupIds.every(id => W.intl.matches[id].result)) return ev;
    const tabs = tour.groups.map(g => groupTable(W, g.codes, g.ids));
    const pairs = [];
    for (let i = 0; i < tabs.length; i += 2) { pairs.push([tabs[i][0].code, tabs[i + 1][1].code]); pairs.push([tabs[i + 1][0].code, tabs[i][1].code]); }
    addKoRound(W, pairs);
    return ev;
  }
  const last = tour.ko[tour.ko.length - 1];
  if (!last.ids.every(id => W.intl.matches[id].result)) return ev;
  const winners = last.ids.map(id => winnerOf(W.intl.matches[id]));
  if (winners.length === 1) {
    const f = W.intl.matches[last.ids[0]];
    tour.winner = winners[0]; tour.runnerUp = f.home === winners[0] ? f.away : f.home;
    W.intl.teams[tour.winner].titles.push(cur.name);
    W.intl.history.push({ season: cur.season, year: cur.year, kind: cur.kind, name: cur.name, winner: tour.winner, runnerUp: tour.runnerUp, top: topScorer(W, [...groupIds, ...tour.ko.flatMap(k => k.ids)]) });
    ev.push({ type: 'intlTrophy', name: cur.name, code: tour.winner, runnerUp: tour.runnerUp });
    return ev;
  }
  const pairs = []; for (let i = 0; i < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
  addKoRound(W, pairs);
  return ev;
}
function addKoRound(W, pairs) {
  const tour = W.intl.cur.tour, k = tour.ko.length, n = pairs.length * 2;
  const name = KO_NAME(n);
  const ids = pairs.map(([h, a]) => newMatch(W, { kind: 'tour', stage: 'ko', round: k + 1, date: tour.koDates[k], home: h, away: a, neutral: true, deciding: true, name: `${W.intl.cur.name}, ${name}` }));
  tour.ko.push({ name, ids });
}
const winnerOf = m => { const r = m.result; if (r.hg !== r.ag) return r.hg > r.ag ? m.home : m.away; return r.pens && r.pens[0] > r.pens[1] ? m.home : m.away; };
function topScorer(W, ids) {
  const g = {};
  for (const id of ids) for (const e of W.intl.matches[id]?.result?.goals || []) if (e[3] != null && e[0] !== 'og') g[e[3]] = (g[e[3]] || 0) + 1;
  const best = Object.entries(g).sort((a, b) => b[1] - a[1])[0];
  return best ? { playerId: +best[0], goals: best[1] } : null;
}

/**
 * Morning: plan the season, name squads on the first day of a break, resolve qualifiers, draw the tournament.
 * @returns {Object[]} events for news/mail
 */
export function intlMorning(W) {
  const ev = [];
  if (!W.intl || W.intl.season !== W.season) { planSeason(W); }
  const cur = W.intl.cur, d = W.date;
  const brk = W.cal.intl.find(b => b.start === d);
  if (brk) {
    refreshTeams(W);
    ev.push({ type: 'intlCallups', name: brk.name });
  }
  if (!cur.qualified && d > addDays(W.cal.intl[2].end, 0)) {
    resolveQualified(W);
    ev.push({ type: 'intlQualified', name: cur.name, codes: cur.qualified });
  }
  if (cur.qualified && !cur.tour && d >= `${cur.year}-06-01`) {
    refreshTeams(W);
    drawTournament(W);
    ev.push({ type: 'intlDraw', name: cur.name });
  }
  return ev;
}

/** Squad players still in the world (lineupFor picks the XI and leaves out injured players). */
const squadPlayers = (W, code) => W.intl.teams[code].squad.map(id => W.players[id]).filter(Boolean);

/**
 * Play today's national-team matches.
 * @param {Object} W
 * @param {(m:Object, lineups:{h:Object,a:Object}, ko:Object) => {result:Object, players:Object}} sim fast-model adapter
 * @param {(players:Object[]) => {formation:string, xi:Object[], bench:number[]}} lineupFor
 * @returns {Object[]} events
 */
export function intlPlay(W, sim, lineupFor) {
  if (!W.intl) return [];
  const today = Object.values(W.intl.matches).filter(m => m.date === W.date && !m.result);
  if (!today.length) return [];
  for (const m of today) {
    const lineups = { h: lineupFor(squadPlayers(W, m.home)), a: lineupFor(squadPlayers(W, m.away)) };
    const ko = m.deciding ? { ko: true, deciding: true, et: true, pens: true, agg: null, name: m.name } : { ko: false, deciding: false, et: false, pens: false, agg: null, name: m.name };
    const s = sim(m, lineups, ko);
    const r = s.result;
    m.result = { hg: r.hg, ag: r.ag, et: !!r.et, pens: r.pens ? [r.pens.h ?? r.pens[0], r.pens.a ?? r.pens[1]] : null,
      goals: (r.ev || []).filter(e => e.t === 'g' || e.t === 'pen' || e.t === 'og').map(e => [e.t, e.m, e.side, e.p ?? null, e.a ?? null]), motm: r.motm ?? null };
    for (const [code, side, gf, ga] of [[m.home, 'h', r.hg, r.ag], [m.away, 'a', r.ag, r.hg]]) {
      const rec = W.intl.teams[code].rec; rec.p++; rec.gf += gf; rec.ga += ga; if (gf > ga) rec.w++; else if (gf < ga) rec.l++; else rec.d++;
    }
    for (const pid in s.players) {
      const row = s.players[pid], p = W.players[pid]; if (!p) continue;
      const x = ((p.ext ||= {}).intl ||= { caps: 0, goals: 0 });
      x.caps++; x.goals += row.goals || 0;
      if (row.mins) p.cond = Math.max(40, (p.cond ?? 100) - Math.round(row.mins / 9));
    }
  }
  return progressTournament(W);
}

/** View helpers for the UI port. */
export function intlView(W) {
  if (!W.intl || !W.intl.cur) return null;
  const cur = W.intl.cur;
  return {
    name: cur.name, kind: cur.kind, year: cur.year,
    groups: Object.entries(cur.groups).flatMap(([conf, gs]) => gs.map(g => ({ conf, name: g.name, table: groupTable(W, g.codes, g.ids), matches: g.ids.map(id => W.intl.matches[id]) }))),
    qualified: cur.qualified,
    tour: cur.tour && { groups: cur.tour.groups.map(g => ({ name: g.name, table: groupTable(W, g.codes, g.ids), matches: g.ids.map(id => W.intl.matches[id]) })), ko: cur.tour.ko.map(k => ({ name: k.name, matches: k.ids.map(id => W.intl.matches[id]) })), winner: cur.tour.winner, runnerUp: cur.tour.runnerUp },
    history: W.intl.history
  };
}

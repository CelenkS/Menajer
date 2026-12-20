// Menajer 26 — career systems entry point (T4).
// T1's game loop integrates through `register(game)` (processors in the ARCHITECTURE order) and calls
// `onMatch` after every fixture, `seasonEnd` after the last league round and `seasonStart` on Jul 1.
// Without T1, `tick(W, ctx)` runs one day (daily + Monday weekly + 1st-of-month monthly) — used by the sandbox and tests.
import { clamp, dow, day, squadOf, ageOf, seasonOf, seasonEnd as seasonEndDate, gauss, money, slotOf, loanOf } from './util.js';
import { clubWealth } from './config.js';
import * as injuries from './injuries.js';
import * as training from './training.js';
import * as development from './development.js';
import * as youth from './youth.js';
import * as transfers from './transfers.js';
import * as aiSquad from './ai-squad.js';
import * as contracts from './contracts.js';
import * as scouting from './scouting.js';
import * as finance from './finance.js';
import * as board from './board.js';
import * as jobs from './jobs.js';
import * as press from './press.js';
import './lines-tr.js';
import * as staff from './staff.js';
import * as agents from './agents.js';
import * as morale from './morale.js';
import * as dynamics from './dynamics.js';
import * as promises from './promises.js';
import * as news from './news.js';
import * as fans from './fans.js';
import * as familiarity from './familiarity.js';
import * as progress from './progress.js';
import * as delegation from './delegation.js';
import * as reports from './reports.js';
import * as projects from './projects.js';
import * as briefing from './briefing.js';
import { refreshValues, refreshValuesSlice, marketWage, playerValue, teamLevel, caOf } from './valuation.js';
import { seedText } from './text.js';
import { stream } from '../core/rng.js';

/** Day number % 7: weekly work is spread over the week by club/player id (no Monday spike). */
export const dayShard = (W) => Math.floor(Date.parse(W.date + 'T12:00:00Z') / 864e5) % 7;
/** Daily processors in ARCHITECTURE order (lower runs first). */
export const DAILY = [
  ['career.injuries', injuries.daily, 20],
  ['career.delegation', delegation.daily, 29],
  ['career.training', training.daily, 30],
  ['career.development', development.daily, 32],
  ['career.progress', (W) => progress.weekly(W), 33],
  ['career.reports.training', (W, ctx) => reports.weeklyTraining(W, ctx), 34],
  ['career.morale.weekly', (W, ctx) => morale.weekly(W, ctx, dayShard(W)), 94],
  ['career.dynamics.weekly', (W, ctx) => dynamics.weekly(W, ctx, dayShard(W)), 98],
  ['career.freeAgents', (W, ctx) => aiSquad.weeklyFreeAgents(W, ctx, dayShard(W)), 42],
  ['career.youth', youth.daily, 31],
  ['career.transfers', transfers.daily, 40],
  ['career.aiSquad', aiSquad.daily, 41],
  ['career.contracts', contracts.daily, 50],
  ['career.scouting', scouting.daily, 60],
  ['career.finance', finance.daily, 70],
  ['career.projects', projects.daily, 71],
  ['career.jobs', jobs.daily, 80],
  ['career.promises', promises.daily, 95],
  ['career.morale', morale.daily, 96],
  ['career.dynamics', dynamics.daily, 97],
  ['career.values', (W) => refreshValuesSlice(W), 99],
  ['career.fans', (W, ctx) => fans.daily(W, ctx), 99],
  ['career.briefing', (W, ctx) => briefing.daily(W, ctx), 99],
  ['career.textHist', (W) => { if (dayShard(W) === 0) press.saveTextHistory(W); }, 100],
];
export const WEEKLY = [
  ['career.rumours', transfers.weeklyRumours, 40],
];
export const MONTHLY = [
  ['career.board', (W, ctx) => board.monthly(W, ctx, positions(W)), 10],
  ['career.reports.review', (W, ctx) => reports.monthlyReview(W, ctx, positions(W)), 11],
  ['career.staff', staff.monthly, 20],
  ['career.agents', agents.monthly, 30],
  ['career.scouting.monthly', scouting.monthly, 40],
  ['career.youth.monthly', youth.monthly, 50],
  ['career.faDropout', aiSquad.faDropout, 60],
  ['career.jobRumours', jobs.monthlyRumours, 70],
];

/** Mail kinds → T1 STOP_REASONS (world/schema.js). */
const STOP_REASON = { transferOffer: 'offer', transferReply: 'offer', termsReply: 'offer', medical: 'offer', contractTalk: 'offer', jobOffer: 'job', interview: 'job', sackedUser: 'job',
  board: 'board', contractExpiry: 'contract', deadline: 'deadline', promiseDue: 'event', youth: 'youthIntake' };

/**
 * Career ctx for T1's game object: seeded rng from T1's persistent 'career' stream (saved in W.rng), and an emit
 * that forwards mail/news to the bus and asks the loop to stop for decision mails. Storage stays in W.inbox/W.news.
 */
export function ctxFor(game) {
  if (game.__careerCtx && game.__careerCtx.W === game.W) return game.__careerCtx;
  const W = game.W;
  const r = stream(W, 'career');
  const ctx = {
    W, rng: () => r.next(),
    nameFn: game.nameFn || null,
    emit: (evt) => {
      if (evt.type === 'mail') {
        game.bus && game.bus.emit('mail', { mail: evt });
        if (evt.stop && typeof game.requestStop === 'function') game.requestStop(STOP_REASON[evt.kind] || 'mail', evt.id);
      } else if (evt.type === 'news') game.bus && game.bus.emit('news', { news: evt });
    },
  };
  game.__careerCtx = ctx;
  return ctx;
}

/**
 * Register with T1's game object. Processors are adapted to T1's signature fn(game, date).
 * Hooks used when present: registerDaily/Weekly/Monthly(name, fn, order), registerSeasonEnd/SeasonStart(name, fn),
 * bus 'match:result' {fixture} (every fixture, AI included). Calls initWorld once.
 */
export function register(game) {
  // T1's loop calls hooks as fn(W, ctx) with its own ctx (rng + emit → its stop queue); fn(game, date) is accepted too.
  const wrap = (f) => (a, b) => {
    if (a && a.players && b && typeof b.rng === 'function') { if (b.seeded !== a.date) { seedText(b.rng); b.seeded = a.date; } return f(a, b); }
    const G = a && a.W ? a : game; const c = ctxFor(G); if (c.seeded !== G.W.date) { seedText(c.rng); c.seeded = G.W.date; } return f(G.W, c);
  };
  initWorld(game.W, ctxFor(game));
  for (const [n, f, o] of DAILY) game.registerDaily(n, wrap(f), o);
  if (game.registerWeekly) for (const [n, f, o] of WEEKLY) game.registerWeekly(n, wrap(f), o);
  else for (const [n, f, o] of WEEKLY) game.registerDaily(n, (g) => { const G = g && g.W ? g : game; if (dow(G.W.date) === 1) wrap(f)(G); }, o + 100);
  if (game.registerMonthly) for (const [n, f, o] of MONTHLY) game.registerMonthly(n, wrap(f), o);
  else for (const [n, f, o] of MONTHLY) game.registerDaily(n, (g) => { const G = g && g.W ? g : game; if (day(G.W.date) === 1) wrap(f)(G); }, o + 200);
  if (game.registerSeasonEnd) game.registerSeasonEnd('career.seasonEnd', (g, info) => { const G = g && g.W ? g : game; seasonEnd(G.W, ctxFor(G), (info && info.finals) || (G.W.cal && G.W.cal.finals) || info || {}); });
  if (game.registerSeasonStart) game.registerSeasonStart('career.seasonStart', (g) => { const G = g && g.W ? g : game; seasonStart(G.W, ctxFor(G)); });
  if (game.bus) game.bus.on('match:result', (d) => {
    const f = d && (d.fixture || d); if (!f || !f.result) return;
    try { onMatch(game.W, ctxFor(game), fromT1Result(game.W, f)); } catch (e) { console.error('[career.onMatch]', e); }
  });
  return game;
}

/**
 * Convert T1's fixture + MatchResult ({hg, ag, ev:[{t,m,side,p,a}], ratings:{pid:r×10}, lineups:{h:[XI..subs], a}, att})
 * into the career result contract used by onMatch. Tolerant: missing parts just mean fewer details.
 */
export function fromT1Result(W, f) {
  const R = f.result || {};
  if (R.players) return Object.assign({ fixture: f }, R);
  const players = {};
  const comp = W.comps && W.comps[f.compId];
  for (const side of ['h', 'a']) {
    const ids = (R.lineups && R.lineups[side]) || [];
    ids.forEach((pid, i) => { players[pid] = { side, mins: i < 11 ? 90 : 0, started: i < 11, rating: null, goals: 0, assists: 0, yellow: 0, red: 0 }; });
  }
  const row = (pid, side) => players[pid] || (players[pid] = { side, mins: 0, started: false, rating: null, goals: 0, assists: 0, yellow: 0, red: 0 });
  for (const e of R.ev || []) {
    if (e.p == null) continue;
    const r = row(e.p, e.side);
    if (e.t === 'g' || e.t === 'pen') { r.goals++; if (e.a != null) row(e.a, e.side).assists++; }
    else if (e.t === 'yc') r.yellow++;
    else if (e.t === 'rc') { r.red++; r.mins = Math.min(r.mins || 90, e.m); }
    else if (e.t === 'inj') r.inj = { type: e.k || null };
    else if (e.t === 'sub') {
      // p = player coming on, a = player going off (either order tolerated)
      const on = r.started && e.a != null ? row(e.a, e.side) : r; const off = on === r ? (e.a != null ? row(e.a, e.side) : null) : r;
      on.mins = Math.max(on.mins, 90 - e.m); if (off) off.mins = Math.min(off.mins || 90, e.m);
    }
  }
  for (const pid in R.ratings || {}) if (players[pid]) players[pid].rating = R.ratings[pid] / 10;
  return {
    fixture: { id: f.id, home: f.home, away: f.away, date: f.date, compId: f.compId, cup: !!(comp && comp.kind !== 'league') },
    hg: R.hg, ag: R.ag, att: f.att ?? R.att, derby: f.derby, players,
    late: (R.ev || []).some((e) => (e.t === 'g' || e.t === 'pen') && e.m >= 85),
  };
}

/** One career day (standalone driver: sandbox/tests). Weekly hooks on Monday, monthly on the 1st. */
export function tick(W, ctx) {
  seedText(ctx.rng);
  for (const [, f] of DAILY) f(W, ctx);
  if (dow(W.date) === 1) for (const [, f] of WEEKLY) f(W, ctx);
  if (day(W.date) === 1) for (const [, f] of MONTHLY) f(W, ctx);
}

/** League positions {clubId: pos} from W.career.lastTable (kept fresh by T1 via setTable or by the sandbox). */
export function positions(W) {
  const out = {};
  for (const id in W.comps || {}) { const c = W.comps[id]; if (c.kind === 'league' && c.table && c.table.length && c.table[0].clubId != null) for (const r of c.table) out[r.clubId] = r.pos; }
  for (const comp in W.career?.lastTable || {}) for (const r of W.career.lastTable[comp]) out[r.id] = r.pos;
  return out;
}
/** T1 calls this after each league round: rows [{id, pos, p, pts, gd}] sorted by position. */
export function setTable(W, compId, rows) {
  W.career = W.career || {}; W.career.lastTable = W.career.lastTable || {};
  const top = rows[0] ? rows[0].pts : 0;
  W.career.lastTable[compId] = rows.map((r, i) => ({ id: r.id, pos: r.pos ?? i + 1, p: r.p ?? 0, pts: r.pts ?? 0, gap: top - (r.pts ?? 0) }));
}

/**
 * Prepare a freshly generated world (T1 gen-real / gen-virtual output) for career play. Idempotent.
 * Fills: contracts, values, condition/morale defaults, finance model, staff, managers, agents, training, budgets.
 */
export function initWorld(W, ctx) {
  const rng = ctx.rng;
  W.career = W.career || {}; W.people = W.people || {}; W.knowledge = W.knowledge || {}; W.ui = W.ui || {};
  transfers.ensure(W);
  press.restoreTextHistory(W); // the text library's no-repeat memory travels with the save
  // saves from before the loan field moved to T1's con.loan: convert p.loan once
  if (!W.career.loanMigrated) {
    for (const id in W.players) {
      const p = W.players[id], L = p.loan; if (!L) continue;
      if (p.con) p.con.loan = { fromClubId: L.from, until: L.until, wageShare: L.wageShare ?? 1, fee: 0, option: L.option ? L.option.fee : null, obligation: !!L.obligation, recall: !!L.recall,
        toClubId: L.to, since: L.since, apps: L.apps || 0, offerId: L.offerId, obligationApps: L.obligation ? L.obligation.apps || 0 : 0, obligationFee: L.obligation ? L.obligation.fee : null, convert: L.convert, obligationDone: L.obligationDone };
      delete p.loan;
    }
    W.career.loanMigrated = true;
  }
  if (W.career.initDone) return W;
  agents.ensurePool(W, rng, ctx.nameFn);
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    club.squad = club.squad || []; club.youthSquad = club.youthSquad || []; club.loanedOut = club.loanedOut || []; club.staffIds = club.staffIds || [];
    club.facilities = club.facilities || { train: clamp(Math.round(4 + club.rep / 7), 3, 20), youth: clamp(Math.round(4 + club.rep / 7), 3, 20), recruit: clamp(Math.round(3 + club.rep / 7), 3, 20) };
    club.fans = club.fans || { mood: 60, base: clamp(45 + club.rep / 4, 40, 75) };
    training.ensure(club);
    for (const pid of club.squad.concat(club.youthSquad)) {
      const p = W.players[pid]; if (!p) continue;
      p.clubId = +cid;
      p.hid = Object.assign({ prof: 10, amb: 10, loy: 10, pres: 10, temp: 10, cons: 10, imp: 10, inj: 10, adapt: 10 }, p.hid || {});
      p.cond = p.cond ?? 100; p.sharp = p.sharp ?? 65; p.morale = p.morale ?? 62; // p.happy is created on first use (absent fields cost nothing in saves)
      if (!p.con || !p.con.wage) {
        const yrs = 1 + Math.floor(rng() * 4);
        p.con = Object.assign({ wage: money(marketWage(W, p, clubWealth(W, club)) * (0.8 + rng() * 0.4)), until: seasonEndDate(seasonOf(W.date) + yrs - 1), release: null, bonuses: {}, role: 'rotation', since: W.date }, p.con || {});
      }
      p.con.since = p.con.since || W.date;
    }
  }
  for (const cid in W.clubs) { contracts.autoRoles(W, +cid); finance.init(W, W.clubs[cid]); staff.fillStaff(W, rng, +cid, ctx.nameFn); }
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    if (club.managerId == null || !W.people[club.managerId]) { if (W.me && W.me.clubId != null && W.me.clubId === +cid) continue; const m = jobs.genManager(W, rng, clamp(jobs.needRep(W, club) + 5 + gauss(rng) * 5, 3, 92), club.country, ctx.nameFn); m.clubId = +cid; m.since = W.date; m.contract = { wage: jobs.managerWage(W, club, m.rep), until: seasonEndDate(seasonOf(W.date) + Math.floor(rng() * 3)) }; club.managerId = m.id; }
  }
  staff.topUpMarket(W, rng, 24, ctx.nameFn);
  for (const cid in W.clubs) staff.grandfather(W, W.clubs[cid]); W.career.staffGrandV = 1;
  jobs.seasonRollover(W, { rng, emit: null });
  refreshValues(W);
  seasonStart(W, ctx, { silent: true });
  W.career.initDone = true;
  return W;
}

/** Jul 1 (after T1 has moved promoted/relegated clubs): expectations, budgets, roles, staff/manager market. */
export function seasonStart(W, ctx, opts = {}) {
  const comps = new Set(Object.values(W.clubs).map((c) => c.compId));
  for (const comp of comps) { const ranks = board.strengthRanks(W, comp); for (const id of board.leagueTeams(W, comp)) board.setExpectation(W, id, ranks); }
  for (const cid in W.clubs) {
    board.setBudgets(W, ctx, +cid, { silent: opts.silent });
    if (!(W.me && W.me.clubId != null && W.me.clubId === +cid) || W.career.autopilot) contracts.autoRoles(W, +cid);
    const b = W.clubs[cid].board; b.played = 0; b.form = '';
  }
  if (!opts.silent) { for (const cid in W.clubs) staff.grandfather(W, W.clubs[cid]); W.career.staffGrandV = 1; staff.seasonRollover(W, ctx.rng); staff.topUpMarket(W, ctx.rng, 24, ctx.nameFn); jobs.seasonRollover(W, ctx); }
  if (W.me && W.me.clubId != null && !opts.silent) {
    const club = W.clubs[W.me.clubId];
    const e = club.board.expectation;
    ctx.emit && ctx.emit({ type: 'seasonStart', clubId: club.id, expectation: e });
  }
}

/**
 * Season end (after the last league match, before Jun 30). finals: { [clubId]: { pos, n, champion, relegated,
 * promoted, survived, cupWin, cupQF, continental, youthMins } } built by T1's season module.
 */
export function seasonEnd(W, ctx, finals) {
  const standings = {}; for (const id in finals) standings[id] = { pos: finals[id].pos, n: finals[id].n };
  news.seasonNews(W, ctx, finals);
  board.seasonReview(W, ctx, finals);
  jobs.seasonReputation(W, ctx, finals);
  finance.seasonEnd(W, ctx, standings);
  youth.seasonEnd(W, ctx);
  for (const id in finals) if (finals[id].promoted) for (const p of squadOf(W, +id)) transfers.addonProgress(W, ctx, p.id, 'promotion', 1);
  for (const id in finals) if (finals[id].champion) for (const p of squadOf(W, +id)) transfers.addonProgress(W, ctx, p.id, 'trophy', 1);
  contracts.seasonEndClauses(W, ctx, finals, finance.debit);
  const retired = development.retirements(W, ctx);
  W.career.seasonLog = W.career.seasonLog || [];
  W.career.seasonLog.push({ season: seasonOf(W.date), retired: retired.length });
}

/**
 * After every fixture (AI and user). result:
 *  { fixture:{id, home, away, date, cup?:bool, compId}, hg, ag, att?, derby?,
 *    players: { [pid]: { side:'h'|'a', mins, started, rating, goals, assists, yellow, red, cond?, inj?:{type?} } },
 *    late?, comeback?, knockedOut?:clubId }
 */
export function onMatch(W, ctx, result) {
  const fx = result.fixture; const rows = result.players || {};
  // idempotent per fixture (T1 may call directly and/or through the bus)
  if (fx && fx.id != null) { const seen = W.career.onMatchSeen = W.career.onMatchSeen || []; if (seen.includes(fx.id)) return; seen.push(fx.id); if (seen.length > 600) seen.splice(0, 200); }
  const sides = [[fx.home, result.hg, result.ag, true, fx.away], [fx.away, result.ag, result.hg, false, fx.home]];
  const derby = result.derby ?? !!(W.clubs[fx.home].rivals || []).includes(fx.away);
  for (const [cid, gf, ga, home, opp] of sides) {
    const club = W.clubs[cid];
    for (const p of squadOf(W, cid)) {
      const r = rows[p.id];
      if (injuries.isInjured(W, p) && !r) continue;
      const mins = r ? r.mins || 0 : 0;
      development.recordMinutes(p, mins, !!(r && r.started));
      if (mins > 0) {
        const sta = (p.at && p.at.sta) || 10;
        p.cond = clamp(r.cond != null ? r.cond : (p.cond ?? 95) - mins / 90 * (34 - sta * 0.9), 20, 100);
        p.sharp = clamp((p.sharp ?? 60) + mins / 90 * 9, 0, 100);
        p.form = p.form == null ? r.rating ?? 6.7 : p.form * 0.7 + (r.rating ?? 6.7) * 0.3;
        if (loanOf(p) && loanOf(p).toClubId === cid) loanOf(p).apps = (loanOf(p).apps || 0) + 1;
        transfers.addonProgress(W, ctx, p.id, 'apps', 1);
        if (r.goals) transfers.addonProgress(W, ctx, p.id, 'goals', r.goals);
        if (r.started && p.returnedAt && !(p.happy && p.happy.firstStartAfterInjury >= p.returnedAt)) p.happy = Object.assign(p.happy || {}, { firstStartAfterInjury: W.date });
        const b = p.con && p.con.bonuses; if (b && club.finance) { const pay = (b.apps || 0) + (b.goals || 0) * (r.goals || 0); if (pay) finance.debit(club, 'bonuses', pay); }
      }
      if (r && r.inj) injuries.inflict(W, ctx, p, 'match', r.inj.type || null);
    }
    morale.afterMatch(W, cid, { gf, ga, derby }, rows);
    familiarity.afterMatch(W, cid, rows);
    const res = { gf, ga, home, oppId: opp, derby, cup: !!fx.cup, knockedOut: result.knockedOut === cid };
    board.afterMatch(W, ctx, cid, res);
    jobs.afterMatch(W, cid, gf, ga, opp);
    news.matchNews(W, ctx, cid, fx, Object.assign({}, res, { late: result.late, comeback: result.comeback }));
    if (W.me && W.me.clubId != null && W.me.clubId === cid) {
      W.career.lastResult = { clubId: cid, gf, ga, late: result.late, fixture: fx }; news.streakNews(W, ctx, cid);
      let scorer = null, best = 0; for (const p of squadOf(W, cid)) { const g = rows[p.id] && rows[p.id].goals; if (g > best) { best = g; scorer = p.name; } }
      fans.afterMatch(W, ctx, cid, fx, { gf, ga, home, late: result.late, scorer });
    }
  }
  finance.matchday(W, W.clubs[fx.home], { att: result.att, derby, cup: !!fx.cup });
  const t = W.clubs[fx.home].training; if (t && t.prep) t.prep = null;
  const ta = W.clubs[fx.away].training; if (ta && ta.prep) ta.prep = null;
}

export { reports, familiarity, progress, delegation, injuries, training, development, youth, transfers, aiSquad, contracts, scouting, finance, board, jobs, staff, agents, morale, dynamics, promises, news, teamLevel, caOf, playerValue, slotOf, ageOf };

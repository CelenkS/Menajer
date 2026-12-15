// Menajer 26 — career systems entry point (T4).
// T1's game loop integrates through `register(game)` (processors in the ARCHITECTURE order) and calls
// `onMatch` after every fixture, `seasonEnd` after the last league round and `seasonStart` on Jul 1.
// Without T1, `tick(W, ctx)` runs one day (daily + Monday weekly + 1st-of-month monthly) — used by the sandbox and tests.
import { clamp, dow, day, squadOf, ageOf, seasonOf, seasonEnd as seasonEndDate, gauss, money, slotOf } from './util.js';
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
import * as staff from './staff.js';
import * as agents from './agents.js';
import * as morale from './morale.js';
import * as dynamics from './dynamics.js';
import * as promises from './promises.js';
import * as news from './news.js';
import { refreshValues, marketWage, playerValue, teamLevel, caOf } from './valuation.js';
import { seedText } from './text.js';

/** Daily processors in ARCHITECTURE order (lower runs first). */
export const DAILY = [
  ['career.injuries', injuries.daily, 20],
  ['career.training', training.daily, 30],
  ['career.development', development.daily, 32],
  ['career.youth', youth.daily, 31],
  ['career.transfers', transfers.daily, 40],
  ['career.aiSquad', aiSquad.daily, 41],
  ['career.contracts', contracts.daily, 50],
  ['career.scouting', scouting.daily, 60],
  ['career.finance', finance.daily, 70],
  ['career.jobs', jobs.daily, 80],
  ['career.promises', promises.daily, 95],
  ['career.morale', morale.daily, 96],
  ['career.dynamics', dynamics.daily, 97],
];
export const WEEKLY = [
  ['career.morale.weekly', morale.weekly, 20],
  ['career.dynamics.weekly', dynamics.weekly, 30],
  ['career.rumours', transfers.weeklyRumours, 40],
  ['career.freeAgents', aiSquad.weeklyFreeAgents, 50],
];
export const MONTHLY = [
  ['career.board', (W, ctx) => board.monthly(W, ctx, positions(W)), 10],
  ['career.staff', staff.monthly, 20],
  ['career.agents', agents.monthly, 30],
  ['career.scouting.monthly', scouting.monthly, 40],
  ['career.youth.monthly', youth.monthly, 50],
  ['career.values', (W) => refreshValues(W), 60],
];

/** Register with T1's game object (game.registerDaily/Weekly/Monthly(name, fn(W, ctx), order)). */
export function register(game) {
  for (const [n, f, o] of DAILY) game.registerDaily(n, f, o);
  if (game.registerWeekly) for (const [n, f, o] of WEEKLY) game.registerWeekly(n, f, o);
  if (game.registerMonthly) for (const [n, f, o] of MONTHLY) game.registerMonthly(n, f, o);
}
/** One career day (standalone driver). Weekly hooks on Monday, monthly on the 1st. */
export function tick(W, ctx) {
  seedText(ctx.rng);
  for (const [, f] of DAILY) f(W, ctx);
  if (dow(W.date) === 1) for (const [, f] of WEEKLY) f(W, ctx);
  if (day(W.date) === 1) for (const [, f] of MONTHLY) f(W, ctx);
}

/** League positions {clubId: pos} from W.career.lastTable (kept fresh by T1 via setTable or by the sandbox). */
export function positions(W) {
  const out = {};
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
      p.cond = p.cond ?? 100; p.sharp = p.sharp ?? 65; p.morale = p.morale ?? 62; p.happy = p.happy || {};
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
  staff.topUpMarket(W, rng, 14, ctx.nameFn);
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
  if (!opts.silent) { staff.seasonRollover(W, ctx.rng); staff.topUpMarket(W, ctx.rng, 14, ctx.nameFn); jobs.seasonRollover(W, ctx); }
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
        if (p.loan && p.loan.to === cid) p.loan.apps++;
        transfers.addonProgress(W, ctx, p.id, 'apps', 1);
        if (r.goals) transfers.addonProgress(W, ctx, p.id, 'goals', r.goals);
        if (r.started && p.returnedAt && !(p.happy && p.happy.firstStartAfterInjury >= p.returnedAt)) p.happy = Object.assign(p.happy || {}, { firstStartAfterInjury: W.date });
        const b = p.con && p.con.bonuses; if (b && club.finance) { const pay = (b.apps || 0) + (b.goals || 0) * (r.goals || 0); if (pay) finance.debit(club, 'bonuses', pay); }
      }
      if (r && r.inj) injuries.inflict(W, ctx, p, 'match', r.inj.type || null);
    }
    morale.afterMatch(W, cid, { gf, ga, derby }, rows);
    const res = { gf, ga, home, oppId: opp, derby, cup: !!fx.cup, knockedOut: result.knockedOut === cid };
    board.afterMatch(W, ctx, cid, res);
    jobs.afterMatch(W, cid, gf, ga, opp);
    news.matchNews(W, ctx, cid, fx, Object.assign({}, res, { late: result.late, comeback: result.comeback }));
    if (W.me && W.me.clubId != null && W.me.clubId === cid) { W.career.lastResult = { clubId: cid, gf, ga, late: result.late, fixture: fx }; news.streakNews(W, ctx, cid); }
  }
  finance.matchday(W, W.clubs[fx.home], { att: result.att, derby, cup: !!fx.cup });
  const t = W.clubs[fx.home].training; if (t && t.prep) t.prep = null;
  const ta = W.clubs[fx.away].training; if (ta && ta.prep) ta.prep = null;
}

export { injuries, training, development, youth, transfers, aiSquad, contracts, scouting, finance, board, jobs, staff, agents, morale, dynamics, promises, news, teamLevel, caOf, playerValue, slotOf, ageOf };

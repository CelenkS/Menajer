/**
 * The game (T1): owns the World, runs the day loop and wires the other teams' systems.
 *
 *   const game = await newCareer({ mode: 'real', seed: 42, clubId, manager: { name: 'Ad Soyad', nat: 'TR', born: '1985-03-01' } });
 *   const r = game.continue();             // → { stop: 'match'|'offer'|'mail'|'onboarding'|'day'|'seasonEnd'|'gameOver', fixture?, mail?, offer?, days }
 *   game.quickMatch(r.fixture.id);         // engine (T2) or fast model, then continue()
 *   game.finishMatch(fixtureId, engineResult) // after the live match screen (T3)
 *   await game.save();                     // IndexedDB 'menajer2' (core/store.js), autosave weekly
 *
 * Day order: morning (season draws/rollover → daily hooks → weekly on Monday → monthly on the 1st), matches (AI with the
 * fast model; the human club's match stops the loop), evening (tables, competition progress, T4 onMatch), date + 1.
 * `continue()` stops only for user-relevant events: the human's match day, mail with `stop` (offers, board, job,
 * deadline…), season end. Ordinary mail and news never stop.
 * @module game/game
 */
import { generateWorld } from '../world/generate.js';
import { shortName } from '../world/gen-common.js';
import { migrateAttributeScale } from '../world/ability.js';
import * as famM from '../career/familiarity.js';
import * as staffM from '../career/staff.js';
const safe = fn => { try { return fn(); } catch { return null; } };
import { createPerson, validate } from '../world/schema.js';
import { stream, rngFrom, seedFor } from '../core/rng.js';
import { nextId, syncSeq } from '../core/ids.js';
import { addDays, weekday, formatDate, seasonLabel } from '../core/time.js';
import { L, dataName } from '../career/text.js';
import { EXPECT_EN } from '../career/board.js';
import { Bus } from '../core/bus.js';
import { openStore, metaOf } from '../core/store.js';
import { drain, runSliced, yieldNow } from '../core/sched.js';
import { makeName, setFamous } from '../world/names.js';
import { seasonDay, afterResults, knockedOut } from '../season/run.js';
import { koContext } from '../season/ko.js';
import { slimOldResults, archiveOldSeasons } from '../season/fixtures.js';
import { intlMorning, intlPlay } from '../season/nations.js';
import { quickSim, applyResult, fromEngine, normViz, setTeamModifiers, compactOldStats } from './results.js';
import { repairTactics, matchTactics, aiMatchTactics, blankTactics, xiComplete } from './tactics.js';
import { teamStrength, pickXIFrom, unavailable } from './selectors.js';
import { loadData } from '../world/data.js';
import { ek } from '../core/text.js';
import * as career from '../career/index.js';
import { teamModifiers } from '../career/dynamics.js';
import { attendance as attendanceModel } from '../career/attendance.js';
import { mail as careerMail, news as careerNews } from '../career/events.js';

setTeamModifiers(teamModifiers);

let NAMES = null; // name pools for T4's nameFn

/** @typedef {{stop:string, fixture?:Object, mail?:Object, offer?:Object, days:number, date:string, events?:Object[]}} StopInfo */

export class Game {
  /** @param {Object} W @param {{store?:Object, slot?:string}} [o] */
  constructor(W, o = {}) {
    this.W = W;
    this.bus = new Bus();
    this.store = o.store || null;
    this.slot = o.slot || W.me.slot || null;
    this.hooks = { daily: [], weekly: [], monthly: [] };
    this.dirty = false;
    this.pending = []; // stop-worthy events collected during the current day
    this._lock = Promise.resolve(); // serialises sliced jobs (continueAsync, save)
    this.engine = null; // T2 engine module (lazy)
    this.useCareer = o.career !== false; // false: T1-only world simulation (tests/benchmarks)
    if (this.useCareer) career.register(this);
    this.ctx = this.makeCtx();
  }

  // ------------------------------------------------------------------------------------------ hooks
  registerDaily(name, fn, order = 50) { this.hooks.daily.push({ name, fn, order }); this.hooks.daily.sort((a, b) => a.order - b.order); }
  registerWeekly(name, fn, order = 50) { this.hooks.weekly.push({ name, fn, order }); this.hooks.weekly.sort((a, b) => a.order - b.order); }
  registerMonthly(name, fn, order = 50) { this.hooks.monthly.push({ name, fn, order }); this.hooks.monthly.sort((a, b) => a.order - b.order); }

  makeCtx() {
    const W = this.W;
    const r = stream(W, 'career');
    return {
      rng: () => r.next(),
      emit: evt => this.onEvent(evt),
      nameFn: (nat, rf) => nameFor(W, nat, rf)
    };
  }

  /** Events from T4 (mail/news/other). Mail with stop → the loop stops at the end of the day. */
  onEvent(evt) {
    if (!evt) return;
    if (evt.type === 'mail' && evt.stop) this.pending.push({ stop: evt.kind === 'transferOffer' ? 'offer' : 'mail', mail: evt });
    if (evt.type === 'sacked' && evt.user) this.pending.push({ stop: 'mail', sacked: true });
    this.bus.emit('event', evt);
  }

  // ------------------------------------------------------------------------------------------ queries
  get me() { return this.W.me; }
  myClubId() { return this.W.me.clubId; }
  /** Fixtures on a date (index rebuilt when fixtures are added/removed: W.seq or count changes). */
  fixturesOn(date) {
    const W = this.W;
    let ix = this._fx;
    const v = W.ext.fxv || 0;
    if (!ix || ix.v !== v || ix.fx !== W.fixtures) {
      const m = new Map();
      for (const k in W.fixtures) { const f = W.fixtures[k]; (m.get(f.date) || m.set(f.date, []).get(f.date)).push(f.id); }
      ix = this._fx = { v, fx: W.fixtures, m };
    }
    return (ix.m.get(date) || []).map(id => W.fixtures[id]).filter(Boolean).sort((a, b) => a.id - b.id);
  }
  userFixtureToday() {
    const me = this.W.me.clubId; if (me == null) return null;
    for (const f of this.fixturesOn(this.W.date)) if (!f.result && (f.home === me || f.away === me)) return f;
    return null;
  }

  // ------------------------------------------------------------------------------------------ the loop
  /**
   * Advance until something needs the user.
   * @param {{maxDays?:number, ignoreOnboarding?:boolean, autoMatch?:boolean}} [o] autoMatch = quick-sim the human's matches (tests/holiday)
   * @returns {StopInfo}
   */
  continue(o = {}) { return drain(this.continueGen(o)); }

  /**
   * Same as continue() but runs in short slices so the page keeps painting; o.onProgress({date, days, maxDays})
   * is called at each pause. Use this from the UI.
   * @param {{maxDays?:number, ignoreOnboarding?:boolean, autoMatch?:boolean, sliceMs?:number, onProgress?:Function}} [o]
   * @returns {Promise<StopInfo>}
   */
  continueAsync(o = {}) {
    return this.exclusive(() => runSliced(this.continueGen(o), { sliceMs: o.sliceMs ?? 40, onTick: o.onProgress ? v => v && o.onProgress(v) : undefined }));
  }

  /**
   * Run sliced jobs one at a time: a save never packs the world while a sliced Devam is changing it (and vice versa).
   * @template T @param {() => Promise<T>} fn @returns {Promise<T>}
   */
  exclusive(fn) {
    const run = this._lock.then(fn, fn);
    this._lock = run.then(() => {}, () => {});
    return run;
  }

  /** The loop as a generator: yields {date, days, maxDays} at safe points (between hooks, match batches and days). */
  *continueGen(o = {}) {
    const W = this.W, maxDays = o.maxDays ?? 120;
    const ob = W.ui.onboarding || {};
    if (!o.ignoreOnboarding && W.me.clubId != null && ob.active && !ob.done && !(ob.squad && ob.tactics && ob.training)) return { stop: 'onboarding', days: 0, date: W.date };
    // a blocking message (contract talks after an agreed transfer) must be resolved before any day passes
    if (this.useCareer && !o.autoMatch && W.transfers) {
      const bm = career.transfers.blockingMail(W);
      if (bm) { return { stop: 'mail', mail: bm, blocked: true, days: 0, date: W.date, offer: W.transfers.offers[bm.refs && bm.refs.offerId] }; }
    }
    let days = 0;
    const weekStart = W.date;
    while (days < maxDays) {
      if (W.ext.game?.morningOf !== W.date) {
        yield* this.morningGen({ days, maxDays });
        if (this.pending.length) return this.flushStop(days);
      }
      const uf = this.userFixtureToday();
      if (uf) {
        if (o.autoMatch) this.quickMatch(uf.id, { engine: false, advance: false });
        else { this.weekSummary(weekStart); return { stop: 'match', fixture: uf, days, date: W.date }; }
      }
      const seasonEnded = yield* this.eveningGen({ days, maxDays });
      days++;
      if (this.pending.length) return this.flushStop(days);
      if (seasonEnded && W.me.clubId != null && !o.autoMatch) return { stop: 'seasonEnd', days, date: W.date };
      if (W.me.gameOver) return { stop: 'gameOver', days, date: W.date };
    }
    // o.wake: open the new day before stopping (its morning mail, deadlines and talks arrive now, so a one-day Devam
    // lands on a day whose messages are already in the inbox; a stopping message stops here as it would mid-jump)
    if (o.wake && days > 0 && W.ext.game?.morningOf !== W.date) {
      yield* this.morningGen({ days, maxDays });
      if (this.pending.length) return this.flushStop(days);
    }
    return { stop: 'day', days, date: W.date };
  }

  flushStop(days) {
    const s = this.pending[0]; this.pending = [];
    return { ...s, days, date: this.W.date, ...(s.mail && s.mail.refs && s.mail.refs.offerId ? { offer: this.W.transfers.offers[s.mail.refs.offerId] } : {}) };
  }

  /** Season processing + career hooks for W.date (once per date). */
  morning() { drain(this.morningGen()); }
  *morningGen(pr = {}) {
    const W = this.W, ctx = this.ctx;
    const tick = () => ({ date: W.date, days: pr.days || 0, maxDays: pr.maxDays || 0 });
    W.ext.game = W.ext.game || {};
    W.ext.game.morningOf = W.date;
    const evs = seasonDay(W);
    evs.push(...intlMorning(W));
    yield tick();
    for (const e of evs) this.seasonEvent(e);
    for (const h of this.hooks.daily) { h.fn(W, ctx); yield tick(); }
    if (weekday(W.date) === 1) {
      for (const h of this.hooks.weekly) { h.fn(W, ctx); yield tick(); }
      slimOldResults(W, addDays(W.date, -28), new Set(W.me.clubId != null ? [W.me.clubId] : []), addDays(W.date, -365));
    }
    if (W.date.endsWith('-01')) for (const h of this.hooks.monthly) { h.fn(W, ctx); yield tick(); }
    syncSeq(W);
    if (W.me.clubId != null && W.clubs[W.me.clubId].tactics) repairTactics(W, W.me.clubId, false);
  }

  /** Play the day's remaining matches, progress competitions, advance the date. Returns true if the season closed today. */
  evening() { return drain(this.eveningGen()); }
  *eveningGen(pr = {}) {
    const W = this.W, ctx = this.ctx;
    const tick = () => ({ date: W.date, days: pr.days || 0, maxDays: pr.maxDays || 0 });
    // national teams first (international breaks have no club fixtures, June tournaments come after the season)
    for (const e of intlPlay(W, (m, lineups, ko) => quickSim(W, m, { lineups, ko }), pl => pickXIFrom(W, pl.filter(p => !unavailable(W, p, null)), '4-2-3-1'))) this.seasonEvent(e);
    const todays = this.fixturesOn(W.date).filter(f => !f.result);
    const payloads = [];
    for (let i = 0; i < todays.length; i++) {
      const f = todays[i];
      const sim = quickSim(W, f);
      payloads.push([f, applyResult(W, f, sim)]);
      if (i % 40 === 39) yield tick();
    }
    yield* this.finishBatchGen(payloads, tick);
    W.date = addDays(W.date, 1);
    W.meta.playDays = (W.meta.playDays || 0) + 1;
    this.dirty = true;
    this.bus.emit('day', W.date);
    return !!W.ext.game.seasonClosedOn && W.ext.game.seasonClosedOn === addDays(W.date, -1);
  }

  /** Tables/ties after results, then T4 onMatch (needs knockout info), then league tables to T4. */
  finishBatch(payloads) { drain(this.finishBatchGen(payloads, () => null)); }
  *finishBatchGen(payloads, tick) {
    const W = this.W, ctx = this.ctx;
    if (!payloads.length) return;
    const { events, leagues } = afterResults(W, payloads.map(x => x[0]));
    yield tick();
    let i = 0;
    for (const [f, pl] of payloads) {
      const ko = knockedOut(W, f); if (ko != null) pl.knockedOut = ko;
      if (this.useCareer) { career.onMatch(W, ctx, pl); if (++i % 40 === 0) yield tick(); }
    }
    if (this.useCareer) for (const id of leagues) {
      const c = W.comps[id];
      career.setTable(W, id, c.table.map(r => ({ id: r.clubId, pos: r.pos, p: r.p, pts: r.pts - (r.ded || 0), gd: r.gf - r.ga })));
    }
    for (const e of events) this.seasonEvent(e);
    syncSeq(W);
  }

  /** Competition events → news / mail (never stopping, except season end handled by the loop). */
  seasonEvent(e) {
    const W = this.W, ctx = this.ctx, me = W.me.clubId;
    const comp = e.compId != null ? W.comps[e.compId] : null;
    const club = e.clubId != null ? W.clubs[e.clubId] : null;
    if (e.type === 'trophy' && comp && club) {
      careerNews(W, ctx, { kind: 'competition', title: `${comp.name} ${ek(club.name, 'ın')}`, body: `${club.name}, ${seasonLabel(comp.season)} sezonunda ${ek(comp.name, 'ı')} kazandı.`, clubIds: [club.id], importance: comp.kind === 'continental' ? 3 : 2 });
    } else if (e.type === 'leagueDone' && comp && club) {
      careerNews(W, ctx, { kind: 'competition', title: `${comp.name} şampiyonu ${club.name}`, body: `${club.name}, ${seasonLabel(comp.season)} sezonunu zirvede tamamladı.`, clubIds: [club.id], importance: comp.tier === 1 ? 3 : 2 });
    } else if (e.type === 'lpDraw') {
      for (const c of Object.values(W.comps)) if (c.kind === 'continental' && c.stages[1] && c.stages[1].teams && c.stages[1].teams.includes(me)) {
        careerMail(W, ctx, { from: c.name, kind: 'competition', subject: `${c.name} lig aşaması kurası çekildi`, body: `${ek(c.name, 'ın')} lig aşamasında rakiplerimiz belli oldu. Fikstürü takvimden inceleyebilirsiniz.`, refs: { compId: c.id } });
      }
    } else if (e.type === 'draw' && comp && comp.teams.includes(me)) {
      const st = comp.stages[comp.cur], tie = st && st.ties && st.ties.find(t => t.a === me || t.b === me);
      if (tie) { const opp = W.clubs[tie.a === me ? tie.b : tie.a]; careerMail(W, ctx, { from: comp.name, kind: 'competition', subject: L(`${comp.name} ${st.name}: rakibimiz ${opp.name}`, `${dataName(comp.name)}, ${dataName(st.name)}: we face ${opp.name}`), body: L(`${comp.name} ${st.name.toLocaleLowerCase('tr')} kurasında ${opp.name} ile eşleştik. Maç ${formatDate(st.dates[0])} tarihinde ${tie.a === me ? 'kendi sahamızda' : 'deplasmanda'} oynanacak.`, `${dataName(comp.name)}, ${dataName(st.name)} draw: we have been paired with ${opp.name}. The match will be played ${tie.a === me ? 'at home' : 'away'} on ${new Date(st.dates[0] + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.`), refs: { compId: comp.id } }); }
    } else if (e.type === 'intlCallups') {
      if (me != null) {
        const called = [];
        for (const t of Object.values(W.intl.teams)) if (t.active) for (const id of t.squad) { const p = W.players[id]; if (p && p.clubId === me) called.push(`${p.name} (${W.countries[t.code].name})`); }
        if (called.length) careerMail(W, ctx, { from: L('Teknik ekip', 'Coaching staff'), kind: 'squad', subject: L(`${e.name}: ${called.length} oyuncumuz milli takımda`, `${dataName(e.name)}: ${called.length} of our players called up`), body: L(`Milli takımlara çağrılan oyuncularımız: ${called.join(', ')}. Ara dönüşünde kondisyonlarını takip edeceğiz.`, `Our players called up for international duty: ${called.map(dataName).join(', ')}. We will watch their fitness when they return.`), refs: { clubId: me } });
      }
    } else if (e.type === 'intlQualified') {
      const names = e.codes.map(c => W.countries[c].name);
      careerNews(W, ctx, { kind: 'competition', title: `${e.name} katılımcıları belli oldu`, body: `Turnuvaya katılacak ${names.length} takım: ${names.join(', ')}.`, importance: 2 });
    } else if (e.type === 'intlDraw') {
      careerNews(W, ctx, { kind: 'competition', title: `${e.name} kurası çekildi`, body: `${W.intl.cur.tour.groups.map(g => `${g.name}: ${g.codes.map(c => W.countries[c].name).join(', ')}`).join('. ')}.`, importance: 2 });
    } else if (e.type === 'intlTrophy') {
      careerNews(W, ctx, { kind: 'competition', title: `${e.name} ${ek(W.countries[e.code].name, 'ın')}`, body: `${W.countries[e.code].name}, finalde ${ek(W.countries[e.runnerUp].name, 'ı')} yenerek ${ek(e.name, 'ı')} kazandı.`, importance: 3 });
    } else if (e.type === 'seasonClosed') {
      W.ext.game.seasonClosedOn = W.date;
      if (this.useCareer) career.seasonEnd(W, ctx, e.finals);
      const f = me != null ? e.finals[me] : null;
      if (f) {
        const c = W.comps[f.compId];
        careerMail(W, ctx, { from: 'Kulüp', kind: 'competition', subject: `${seasonLabel(W.season)} sezonu sona erdi`, body: `${ek(c.name, 'ı')} ${f.pos}. sırada tamamladık${f.promoted ? ' ve bir üst lige yükseldik' : f.relegated ? ' ve küme düştük' : ''}.`, refs: { compId: c.id } });
      }
      this.bus.emit('seasonEnd', e);
    } else if (e.type === 'seasonStart') {
      if (this.useCareer) career.seasonStart(W, ctx);
      { const mp = W.people && W.people[W.me.personId]; const keep = new Set([W.me.clubId, ...((mp && mp.history) || []).map((x) => x.clubId)].filter((x) => x != null)); archiveOldSeasons(W, keep); compactOldStats(W); }
      if (W.me.clubId != null && W.clubs[W.me.clubId].tactics) repairTactics(W, W.me.clubId, false);
      this.bus.emit('seasonStart', W.season);
    }
  }

  // ------------------------------------------------------------------------------------------ the human's matches
  /** Engine input for a fixture (T2 simulateMatch/createMatch options). */
  engineOptions(fid) {
    const W = this.W, f = W.fixtures[fid];
    const ko = koContext(W, f);
    const sH = teamStrength(W, f.home, f.compId).xi, sA = teamStrength(W, f.away, f.compId).xi;
    const team = (cid, rel) => {
      const c = W.clubs[cid];
      // an unfinished XI on match day: the assistant fills only the empty places
      if (cid === W.me.clubId && c.tactics && !xiComplete(c.tactics)) repairTactics(W, cid, true);
      const human = cid === W.me.clubId && c.tactics;
      // injured/suspended picks are covered for this match only; the saved XI stays as the user set it
      const tactics = human ? matchTactics(W, cid, f.compId) : aiMatchTactics(W, cid, rel / 8, f);
      const players = c.squad.concat(c.squad.length < 18 ? c.youthSquad : []).map(id => W.players[id]).filter(Boolean);
      // backroom staff the engine reads (set pieces, fatigue, goalkeeping, opponent analysis, assistant): T4 staff.matchStaff
      const staff = safe(() => staffM.matchStaff(W, cid)) || {};
      const familiarity = safe(() => famM.engineFamiliarity(W, cid, human ? tactics : null)) || undefined;
      // T2: the engine re-reads familiarity on mid-match tactic changes; T4's engineFamiliarity is pure (no writes into W)
      const familiarityFor = human ? (t) => famM.engineFamiliarity(W, cid, t) : undefined;
      return { id: c.id, name: c.name, short: c.short, abbr: c.abbr, colors: c.colors, founded: c.founded, design: c.design, country: c.country, rep: c.rep, players, tactics, staff, familiarity, familiarityFor,
        xi: human ? tactics.slots.map(s => s.pid).filter(x => x != null) : undefined, bench: human ? tactics.bench : undefined, ai: !human };
    };
    return {
      home: team(f.home, sH - sA), away: team(f.away, sA - sH), seed: seedFor(W, 'engine', f.id) >>> 0, neutral: !!f.neutral,
      // one attendance model for the live match, the result and the gate (career/attendance.js)
      attendance: attendanceModel(W, f).att,
      comp: { ko: ko.ko, et: ko.et, pens: ko.pens, agg: ko.agg, name: ko.name, derby: (W.clubs[f.home].rivals || []).includes(f.away) }
    };
  }

  /**
   * Quick-sim the human's match (match.quick). `engine: true` runs T2's engine headless (≈0.5–2 s); default is the fast
   * model because the engine currently scores ≈5.7 goals/match on generated worlds (reported to T2). The live match
   * screen always uses the engine and reports back through finishMatch().
   * @returns {Object} fixture
   */
  quickMatch(fid, o = {}) {
    const W = this.W, f = W.fixtures[fid];
    if (!f || f.result) return f;
    let sim = null;
    if (o.engine === true && this.engine) {
      try { const { result } = this.engine.simulateMatch(this.engineOptions(fid)); sim = fromEngine(result, f); } catch (err) { sim = null; this.bus.emit('error', err); }
    }
    if (!sim) sim = quickSim(W, f);
    this.commitUserMatch(f, sim);
    return f;
  }

  /** Apply a finished live match (match.finish). Accepts an engine result or a schema MatchResult+players. */
  finishMatch(fid, res) {
    const f = this.W.fixtures[fid]; if (!f || f.result) return f;
    const sim = res && res.apps ? fromEngine(res, f) : res && res.result ? res : quickSim(this.W, f);
    // position data for the result screen (shot/heat/pass maps) is kept on the user's fixtures only
    const viz = normViz(res && (res.viz ?? res.result?.viz));
    if (viz) sim.result.viz = viz; else if (sim.result) delete sim.result.viz;
    this.commitUserMatch(f, sim);
    return f;
  }

  commitUserMatch(f, sim) {
    const W = this.W;
    const pl = applyResult(W, f, sim);
    // the rest of today's fixtures are played in the same batch so tables move together
    const others = this.fixturesOn(W.date).filter(x => !x.result && x.id !== f.id && !(x.home === W.me.clubId || x.away === W.me.clubId));
    const payloads = [[f, pl]];
    for (const x of others) payloads.push([x, applyResult(W, x, quickSim(W, x))]);
    this.finishBatch(payloads);
    ((W.ext ||= {}).game ||= {}).lastMatchId = f.id;
    this.dirty = true;
    this.bus.emit('match', f);
  }

  /** Lazy-load T2's engine (browser and node). */
  async loadEngine() {
    if (this.engine) return this.engine;
    try { this.engine = await import('../match/engine.js'); } catch { this.engine = null; }
    return this.engine;
  }

  // ------------------------------------------------------------------------------------------ summary
  /** Week summary payload (stored in W.ext.game.week) for the UI's "Bu hafta" panel. */
  weekSummary(from) {
    const W = this.W, me = W.me.clubId; if (me == null) return null;
    const club = W.clubs[me], comp = W.comps[club.compId];
    const played = Object.values(W.fixtures).filter(f => f.result && f.date >= addDays(W.date, -7) && (f.home === me || f.away === me)).map(f => f.id);
    const row = comp.table.find(r => r.clubId === me);
    const prev = W.ext.game.week;
    const s = { from: addDays(W.date, -7), to: W.date, results: played, pos: row ? row.pos : null, prevPos: prev ? prev.pos : null, pts: row ? row.pts : 0, n: comp.table.length,
      unavailable: club.squad.filter(id => { const p = W.players[id]; return p && ((p.inj && p.inj.until > W.date) || p.ban > 0); }),
      news: W.news.slice(-8).map(n => n.id), unread: W.inbox.filter(m => !m.read).length, board: club.board ? club.board.confidence : null };
    W.ext.game.week = s;
    void from;
    return s;
  }

  // ------------------------------------------------------------------------------------------ persistence
  save() {
    return this.exclusive(async () => {
      if (!this.store) this.store = await openStore();
      // storage was unavailable when the career opened (busy or blocked): try again so this save lands on disk
      // the slot id came from the store that was open then: in the real store it may belong to another career, so a
      // career moving off a temporary store takes a slot id that is free there (never overwrites a save it did not load)
      if (this.store.kind !== 'idb' && !this.store.forced && Date.now() >= (this.storeRetryAt || 0)) {
        this.storeRetryAt = Date.now() + 30000;
        try {
          const s2 = await openStore();
          if (s2.kind === 'idb') { this.store = s2; if (this.slot && (await s2.be.get('slots', this.slot) || await s2.be.get('worlds', this.slot))) { this.slot = await s2.newSlotId(); this.W.me.slot = this.slot; } }
        } catch { /* keep the temporary store */ }
      }
      if (!this.slot) { this.slot = await this.store.newSlotId(); this.W.me.slot = this.slot; }
      await this.store.save(this.slot, this.W);
      this.dirty = false;
      this.bus.emit('saved', this.slot);
      return metaOf(this.W, this.slot);
    });
  }
}

// ------------------------------------------------------------------------------------------------ careers
/** T4 nameFn(nat, rng) → "First Last" from data/names pools. */
function nameFor(W, nat, rf) {
  const style = W.countries[nat]?.nameStyle || 'en';
  const pool = NAMES && (NAMES[style] || NAMES.en);
  if (!pool) return 'Yeni Oyuncu';
  const r = { next: rf, chance: p => rf() < p, pick: a => a[Math.floor(rf() * a.length)] };
  return makeName(r, pool).name;
}

/**
 * Start a new career.
 * @param {{mode:'real'|'virtual', seed?:number, clubId?:number|null, clubAbbr?:string, clubName?:string,
 *          manager:{name:string, nat?:string, born?:string, style?:string, lic?:string, past?:string, look?:Object},
 *          store?:Object, slot?:string, data?:Object, world?:Object}} o  world: a pre-generated World (tests)
 * @returns {Promise<Game>}
 */
export async function newCareer(o) {
  const data = o.data || await loadData();
  NAMES = data.names; setFamous(data.db);
  const prog = o.onProgress || (() => {});
  const W = o.world || await generateWorld({ mode: o.mode || 'real', seed: o.seed ?? (Date.now() >>> 0), data, onProgress: (f, l) => prog(f * 0.85, l) });
  prog(0.86, 'Kariyer hazırlanıyor'); await yieldNow();
  const game = new Game(W, { store: o.store, slot: o.slot, career: o.career });
  if (game.useCareer) career.initWorld(W, game.ctx);
  prog(0.95, 'Kulübün hazırlanıyor'); await yieldNow();
  syncSeq(W);
  // the human manager
  const m = o.manager || {};
  const parts = String(m.name || 'Teknik Direktör').trim().split(/\s+/);
  const person = createPerson({ id: nextId(W), role: 'manager', first: parts.length > 1 ? parts.slice(0, -1).join(' ') : '', last: parts[parts.length - 1], nat: m.nat || 'TR', born: m.born || '1982-05-01',
    rep: 35, human: true, style: m.style ? { philosophy: m.style } : null, bg: { badge: m.lic || 'A', playedAt: m.past || null }, sat: { tactical: 12, motivation: 12, manMgmt: 12, attacking: 11, defending: 11, judgingAbility: 11, judgingPotential: 11, discipline: 11, adaptability: 12, determination: 13, youth: 10, mental: 11 } });
  person.licence = licenceKey(m.lic);
  person.achievements = { titles: 0, promotions: 0, cups: 0, seasons: 0 };
  if (m.look) person.ext.look = m.look;
  W.people[person.id] = person;
  let clubId = o.clubId ?? null;
  if (clubId == null && (o.clubAbbr || o.clubName)) {
    const c = Object.values(W.clubs).find(x => (o.clubName && x.name === o.clubName) || (o.clubAbbr && x.abbr === o.clubAbbr));
    clubId = c ? c.id : null;
  }
  W.me = { ...W.me, personId: person.id, clubId: null, name: person.name, slot: o.slot || null, startSeason: W.season, flags: {} };
  if (clubId != null) takeJob(W, game.ctx, person, clubId);
  else W.me.unemployedSince = W.date;
  W.ui.onboarding = { active: clubId != null, squad: false, tactics: false, training: false, done: false };
  W.meta.created = W.date;
  game.engine = await game.loadEngine();
  prog(1, 'Hazır');
  return game;
}

/** Wizard licence ('none'|'c'|'b'|'a'|'pro', any case, or old badge 'A') → career LICENCES key; default 'a'. */
export function licenceKey(lic) {
  const k = String(lic ?? 'a').trim().toLowerCase();
  return ['none', 'c', 'b', 'a', 'pro'].includes(k) ? k : 'a';
}

/** Put the human in charge of a club: old manager leaves, contract, tactics, welcome mail. */
export function takeJob(W, ctx, person, clubId) {
  const club = W.clubs[clubId];
  const old = club.managerId != null ? W.people[club.managerId] : null;
  if (old && old.id !== person.id) { old.clubId = null; old.contract = null; old.history = old.history || []; }
  club.managerId = person.id;
  person.clubId = clubId;
  const wage = Math.round((2000 + club.rep * club.rep * 6) / 100) * 100;
  person.contract = { wage, until: `${W.season + 2}-06-30` };
  person.rep = Math.max(person.rep, Math.round(club.rep * 0.45));
  W.me.clubId = clubId; W.me.unemployedSince = null;
  club.tactics = blankTactics('4-2-3-1'); // the user builds the XI and tactic from scratch
  for (const id of club.squad) W.knowledge[id] = 1;
  for (const id of club.youthSquad) W.knowledge[id] = 1;
  const chair = W.people[club.chairmanId];
  const exp = club.board && club.board.expectation;
  const expEn = exp && EXPECT_EN[exp.k];
  careerMail(W, ctx, { stop: false, from: chair ? chair.name : L('Yönetim Kurulu', 'The board'), kind: 'board', subject: L(`${club.short} ailesine hoş geldiniz`, `Welcome to ${club.short}`),
    body: L(`Sayın ${person.name}, yönetim kurulu adına sizi ${club.name} teknik direktörü olarak görmekten mutluluk duyuyoruz.${exp && exp.text ? ` Bu sezon beklentimiz: ${exp.text.toLocaleLowerCase('tr')}.` : ''} Kadroyu tanımanızı ve hazırlık dönemini planlamanızı rica ederiz.`,
      `Dear ${person.name}, on behalf of the board, welcome to ${club.name} as manager.${expEn ? ` This season we expect ${expEn}.` : ''} Please get to know the squad and plan the pre-season.`), refs: { clubId } });
  careerNews(W, ctx, { kind: 'job', title: `${club.name} yeni teknik direktörünü açıkladı`, body: `${club.name}, teknik direktörlük görevine ${ek(person.name, 'ı')} getirdi.`, clubIds: [clubId], importance: 3 });
}

/** Load a saved career. */
export async function loadCareer(slot, o = {}) {
  const store = o.store || await openStore();
  const prog = o.onProgress || (() => {});
  prog(0.05, 'Kayıt okunuyor');
  const W = await store.load(slot, { onTick: () => prog(0.5, 'Kayıt açılıyor') });
  if (!W) return null;
  prog(0.9, 'Kariyer hazırlanıyor'); await yieldNow();
  // attribute scale v2 (Dec 2026): older saves are refitted once, keeping every player's CA and profile
  migrateAttributeScale(W);
  // older worlds cut club.short at 14 characters mid-word: rebuild those word-safe
  for (const c of Object.values(W.clubs)) {
    if (c.name && c.name.length > 14 && c.short === c.name.replace(/^(FC|AC|AS|SC|SV|SK|FK|NK|HNK|KV|CD|UD|RC)\s+/, '').slice(0, 14)) c.short = shortName(c.name);
  }
  const data = o.data || await loadData();
  NAMES = data.names; setFamous(data.db);
  const game = new Game(W, { store, slot, career: o.career });
  game.engine = await game.loadEngine();
  prog(1, 'Hazır');
  return game;
}

export { validate, rngFrom };

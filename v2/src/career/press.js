// Menajer 26 — press conferences (pre/post-match) with real effects; skippable (assistant attends) (T4).
// Questions come from script-tr (situation-aware topics, anti-repeat). Effects: team morale, board confidence, fan mood,
// media relationship, rival manager reaction, harmony, single-player morale, fines for referee criticism.
import { eur } from './util.js';
import { clamp, squadOf, slotOf, ageOf, daysBetween, seasonOf, dow } from './util.js';
import { FACTOR_TR } from './morale.js';
import { registerLines } from './lines-tr.js';
import { S, scriptPlayer } from './text.js';
import { mail } from './events.js';
import { teamLevel, caOf } from './valuation.js';
import { isInjured } from './injuries.js';
import { leagueTeams } from './board.js';

/** Fixture lookup: an id, an object, or the user's next (pre) / last played (post) fixture. */
export function findFixture(W, clubId, phase, fixture) {
  if (fixture && typeof fixture === 'object') return fixture;
  if (fixture != null && W.fixtures && W.fixtures[fixture]) return W.fixtures[fixture];
  let best = null;
  for (const id in W.fixtures || {}) {
    const f = W.fixtures[id]; if (f.home !== clubId && f.away !== clubId) continue;
    if (phase === 'post') { if (f.result && f.date <= W.date && (!best || f.date > best.date)) best = f; }
    else if (!f.result && f.date >= W.date && (!best || f.date < best.date)) best = f;
  }
  return best;
}

/**
 * What happened in a played fixture, from the user's side: score, late decisive goal, comeback, red cards, hat-trick,
 * injuries, young player shining. Works with T1's compact MatchResult (ev g/og/pen/rc/inj, ratings ×10).
 */
export function matchFacts(W, clubId, f) {
  const R = f && f.result; if (!R) return {};
  const home = f.home === clubId, us = home ? 'h' : 'a';
  const gf = home ? R.hg : R.ag, ga = home ? R.ag : R.hg;
  const out = { gf, ga };
  const ev = (R.ev || []).slice().sort((a, b) => a.m - b.m);
  const goals = ev.filter((e) => e.t === 'g' || e.t === 'pen' || e.t === 'og');
  let a = 0, b = 0, behind = false, lastLead = null;
  for (const e of goals) {
    if (e.side === us) a++; else b++;
    if (a < b) behind = true;
    const res = Math.sign(a - b);
    if (e.m >= 85) lastLead = { m: e.m, us: e.side === us, res };
  }
  if (a === gf && b === ga) {
    const final = Math.sign(gf - ga);
    // late: the result was decided by a goal from the 85th minute on (winner, equaliser or a late defeat)
    if (lastLead && lastLead.res === final) {
      const before = lastLead.us ? Math.sign(a - 1 - b) : Math.sign(a - (b - 1));
      if (before !== final && (gf + ga) > 0) { out.late = true; out.dakika = String(lastLead.m); }
    }
    if (behind && gf > ga) out.comeback = true;
  }
  const reds = ev.filter((e) => e.t === 'rc'); out.redsUs = reds.filter((e) => e.side === us).length; out.redsThem = reds.length - out.redsUs;
  const scorers = {}; for (const e of goals) if (e.side === us && e.t !== 'og' && e.p != null) scorers[e.p] = (scorers[e.p] || 0) + 1;
  const top = Object.entries(scorers).sort((x, y) => y[1] - x[1])[0];
  if (top && W.players[top[0]]) { out.golcu = W.players[top[0]].name; if (top[1] >= 3) out.hatTrick = true; }
  const inj = ev.find((e) => e.t === 'inj' && e.side === us && W.players[e.p]);
  if (inj) { out.injuryInMatch = true; out.sakatOyuncu = W.players[inj.p].name; }
  const lineup = (R.lineups && R.lineups[us]) || [];
  const young = lineup.map((id) => W.players[id]).filter((p) => p && ageOf(W, p) <= 21 && ((R.ratings && R.ratings[p.id] >= 75) || scorers[p.id]));
  if (young.length) { out.youngShine = true; out.youngP = young[0]; }
  const red = ev.find((e) => e.t === 'rc' && e.side === us && W.players[e.p]); if (red) out.redP = W.players[red.p];
  return out;
}

/** The user's last result before date (for "the week after" topics). */
function lastResult(W, clubId, before) {
  let best = null;
  for (const id in W.fixtures || {}) { const f = W.fixtures[id]; if ((f.home === clubId || f.away === clubId) && f.result && f.date < before && (!best || f.date > best.date)) best = f; }
  return best;
}

/** Players behind each player-specific topic (only the user's squad; one per topic). */
function topicPlayers(W, clubId) {
  const sq = squadOf(W, clubId); const lvl = teamLevel(W, clubId);
  const P = {};
  // unhappy about minutes: playing-time factor ≤ −5 (weekly happiness), or an open transfer request over minutes
  const pt = sq.filter((p) => !isInjured(W, p) && ((p.happy && p.happy.f && p.happy.f.playtime <= -5) || (p.happy && p.happy.wantAway && p.happy.wantAwayWhy === FACTOR_TR.playtime)))
    .sort((a, b) => caOf(b) - caOf(a))[0];
  if (pt) P.pt = pt;
  // transfer talk about one of ours in the last 3 weeks
  const rum = ((W.transfers && W.transfers.rumours) || []).filter((r) => r.fromId === clubId && W.players[r.pid] && W.players[r.pid].clubId === clubId && daysBetween(r.date, W.date) <= 21).slice(-1)[0];
  if (rum) { P.rumour = W.players[rum.pid]; P.rumourClub = W.clubs[rum.clubId]; }
  const slump = sq.filter((p) => caOf(p) >= lvl + 3 && p.form != null && p.form < 6.3).sort((a, b) => caOf(b) - caOf(a))[0];
  if (slump) P.slump = slump;
  const standoff = sq.filter((p) => p.con && caOf(p) >= lvl && daysBetween(W.date, p.con.until) < 200 && !(p.happy && p.happy.renewOfferedAt)).sort((a, b) => caOf(b) - caOf(a))[0];
  if (standoff) P.contract = standoff;
  const young = sq.filter((p) => p.pt && p.pt.hist && p.pt.hist.slice(-3).includes(2) && ageOf(W, p) <= 20).sort((a, b) => caOf(b) - caOf(a))[0];
  if (young && caOf(young) < lvl) P.young = young;
  return P;
}
const TOPIC_PLAYER = { transferSoylenti: 'rumour', soylentiPost: 'rumour', yildizFormsuz: 'slump', yildizKotu: 'slump', sozlesme: 'contract', gencYildiz: 'young', gencParladi: 'youngP', sureSikayet: 'pt', sureSikayetPost: 'pt', kirmiziKart: 'redP' };

/** Build a Script ctx for the user's club around a fixture. extra: {gf, ga, late, comeback, redUs, ...} */
// pre-match lines say when the game is: the conference is usually held on match day, but the pre-match screen
// (and its press button) is open in the days before too
const DOW_TR = ['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi'];
const DOW_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** {gun} / {gunki} slots of the pre-match press lines (today / tomorrow / on Saturday / on match day). */
export function matchDayWords(today, date) {
  const d = daysBetween(today, date); const en = S()?.lang === 'en'; const w = dow(date);
  if (en) return d <= 0 ? { gun: 'today', gunki: "today's" } : d === 1 ? { gun: 'tomorrow', gunki: "tomorrow's" } : d < 7 ? { gun: `on ${DOW_EN[w]}`, gunki: `${DOW_EN[w]}'s` } : { gun: 'on match day', gunki: 'the coming' };
  return d <= 0 ? { gun: 'bugün', gunki: 'bugünkü' } : d === 1 ? { gun: 'yarın', gunki: 'yarınki' } : d < 7 ? { gun: DOW_TR[w], gunki: `${DOW_TR[w]} günkü` } : { gun: 'maç günü', gunki: 'o günkü' };
}
export function buildCtx(W, clubId, fixture, extra = {}, phase = 'pre') {
  const club = W.clubs[clubId];
  const oppId = fixture ? (fixture.home === clubId ? fixture.away : fixture.home) : null;
  const opp = oppId != null ? W.clubs[oppId] : null;
  const me = W.people[W.me?.personId];
  const table = (W.comps && W.comps[club.compId] && W.comps[club.compId].table) || (W.career.lastTable && W.career.lastTable[club.compId]);
  const ri = table ? table.findIndex((r) => (r.clubId ?? r.id) === clubId) : -1;
  const row = ri >= 0 ? table[ri] : null;
  const n = leagueTeams(W, club.compId).length;
  const sq = squadOf(W, clubId);
  const lvl = teamLevel(W, clubId);
  const injured = sq.filter((p) => isInjured(W, p) && caOf(p) >= lvl - 3).length;
  const comp = fixture && W.comps ? W.comps[fixture.compId] : null;
  const pts = row ? (row.pts ?? (row.w * 3 + row.d)) : null;
  const leaderPts = table && table[0] ? (table[0].pts ?? (table[0].w * 3 + table[0].d)) : null;
  const chairman = club.chairmanId != null && W.people[club.chairmanId] ? W.people[club.chairmanId].name : undefined;
  const ctx = {
    kulup: club.name, kisa: club.short || club.name, rakip: opp ? opp.name : '', hoca: me ? me.name : '', rakipHoca: opp && W.people[opp.managerId] ? W.people[opp.managerId].name : '',
    baskan: chairman,
    home: fixture ? fixture.home === clubId : true, derby: !!(opp && ((club.rivals || []).includes(opp.id) || (fixture && fixture.derby))),
    fav: opp ? Math.round((lvl - teamLevel(W, opp.id)) / 2 + (fixture && fixture.home === clubId ? 4 : -4)) : 0,
    conf: Math.round(club.board?.confidence ?? 60), fans: Math.round(club.fans?.mood ?? 60), media: Math.round(W.career.media ?? 50),
    pos: row ? ri + 1 : undefined, n, played: row ? row.p ?? ((row.w || 0) + (row.d || 0) + (row.l || 0)) : 0,
    gap: pts != null && leaderPts != null ? leaderPts - pts : undefined, form: club.board?.form || '', injured, sakatSayi: injured ? String(injured) : undefined,
    cup: !!(comp && comp.kind !== 'league'), round: fixture ? fixture.round : undefined, rounds: n ? (n - 1) * 2 : undefined,
    window: !!(W.career.windowOpenUser), newManager: !!(club.board && club.board.played < 2),
    rivalTalked: !!(W.career.rivalStir && daysBetween(W.career.rivalStir.date, W.date) <= 7),
  };
  if (phase === 'pre' && fixture && fixture.date) Object.assign(ctx, matchDayWords(W.date, fixture.date));
  if (comp && comp.kind !== 'league' && fixture && /final/i.test(fixture.rname || '') && !/yarı|çeyrek/i.test(fixture.rname || '')) ctx.final = true;
  if (ctx.derby && opp) ctx.derbi = S()?.lang === 'en' ? `the ${opp.name} derby` : `${opp.name} derbisi`;
  // board pressure: ultimatum or critical confidence
  if (club.board && (club.board.ultimatum || (club.board.confidence ?? 60) < 22)) ctx.boardCritical = true;
  // last week: heavy defeat / big win / late winner
  const last = lastResult(W, clubId, phase === 'post' && fixture ? fixture.date : W.date);
  if (last && daysBetween(last.date, W.date) <= 10) {
    const lf = matchFacts(W, clubId, last);
    if (lf.gf - lf.ga <= -3) ctx.lastBigLoss = true; else if (lf.gf - lf.ga >= 3) ctx.lastBigWin = true; else if (lf.late && lf.gf > lf.ga) ctx.lastLateWin = true;
    ctx.sonSkor = `${lf.gf}-${lf.ga}`;
  }
  // a run that has just ended (≥3 same results, then the opposite)
  const fm = ctx.form; if (fm.length >= 4) { const prev = fm.slice(0, -1); const lastC = fm.slice(-1); const run = prev.match(/(G+|M+)$/); if (run && run[0].length >= 3 && run[0][0] !== lastC) { ctx.streakEnded = true; ctx.seriBitenSayi = String(run[0].length); } }
  if (phase === 'post' && fixture && fixture.result) Object.assign(ctx, matchFacts(W, clubId, fixture));
  if (phase === 'post' && fixture) {
    const nx = findFixture(W, clubId, 'pre', null); if (nx && nx.id !== fixture.id) { const o = W.clubs[nx.home === clubId ? nx.away : nx.home]; if (o) ctx.sonrakiRakip = o.name; }
    const att = fixture.att ?? (fixture.result && fixture.result.att); if (att && fixture.home === clubId) ctx.seyirci = Number(att).toLocaleString('tr-TR');
  }
  const P = topicPlayers(W, clubId);
  if (P.pt) ctx.ptUnhappy = true;
  if (P.rumour) { ctx.rumour = true; ctx.talipKulup = P.rumourClub ? P.rumourClub.name : undefined; }
  if (P.slump) ctx.starSlump = true;
  if (P.contract) ctx.contractStandoff = true;
  if (P.young) ctx.youngBreak = true;
  Object.defineProperty(ctx, '_players', { value: Object.assign({}, P, { youngP: ctx.youngP, redP: ctx.redP }), enumerable: false });
  delete ctx.youngP; delete ctx.redP;
  return Object.assign(ctx, extra);
}
/** Ctx for one topic: the player the question is about (pl effects then target him). */
function topicCtx(W, base, topic) {
  const key = TOPIC_PLAYER[topic]; const P = base._players || {};
  const p = key ? P[key] : (P.pt || P.slump || P.young || P.rumour || P.contract);
  const c = Object.assign({}, base);
  if (p) { c.player = scriptPlayer(W, p); c.oyuncu = p.name; c.oyuncuId = p.id; }
  return c;
}

/** Text of a question, normalised for the season's no-repeat memory. */
// names and numbers are masked so the same template with another opponent still counts as a repeat
const MASK = ['rakip', 'kulup', 'kisa', 'oyuncu', 'golcu', 'sonrakiRakip', 'talipKulup', 'rakipHoca', 'hoca', 'seri', 'sira', 'sonSkor', 'sakatSayi', 'seyirci', 'skor', 'derbi', 'dakika', 'baskan'];
const qKey = (q, c) => {
  let t = String(q.q || '');
  for (const k of MASK) { const v = c && c[k]; if (v != null && String(v).length >= 2 && !/^\d+$/.test(String(v))) t = t.split(String(v)).join('#'); }
  return t.replace(/\d+/g, '#').replace(/#([\s\-–.:]*#)+/g, '#').replace(/#[’'][a-zçğıöşü]+/gi, '#').replace(/\s+/g, ' ').slice(0, 160);
};

/**
 * Start a conference; stores it in W.career.press and returns it. Questions are chosen by situation weight (derby,
 * runs, big results, late goals, injuries, rumours, board pressure, unhappy players…) and no question text is asked
 * twice in the same season (W.career.pressSeen).
 */
export function conference(W, ctx, phase, fixture, extra = {}) {
  if (!W.me || W.me.clubId == null) return null;
  registerLines();
  const clubId = W.me.clubId;
  const fx = findFixture(W, clubId, phase, fixture);
  const base = buildCtx(W, clubId, fx, extra, phase);
  const Sc = S();
  const season = W.season ?? seasonOf(W.date);
  const seen = W.career.pressSeen && W.career.pressSeen.season === season ? W.career.pressSeen : (W.career.pressSeen = { season, q: [] });
  // pre: 2 questions on an ordinary week, 3 when there is a story (derby, final, crisis, run), post: 2 (3 for a derby)
  const story = base.derby || base.final || base.boardCritical || /MMM$/.test(base.form || '') || base.ptUnhappy || base.rumour || base.lastBigLoss;
  const n = phase === 'post' ? (base.derby ? 3 : 2) : (base.derby || base.final ? 4 : story ? 3 : 2);
  const qs = [];
  try {
    const listCtx = topicCtx(W, base, null);
    const topics = Sc.press.topics(phase, listCtx).map((t) => ({ k: t.k, w: t.w * (0.75 + ctx.rng() * 0.5) })).sort((a, b) => b.w - a.w);
    for (const t of topics) {
      if (qs.length >= n) break;
      const c = topicCtx(W, base, t.k);
      let q = null;
      for (let tries = 0; tries < 6; tries++) { const cand = Sc.press.question(phase, t.k, c, ctx.rng); if (!cand) break; if (!seen.q.includes(qKey(cand, c))) { q = cand; break; } }
      if (!q) continue;
      seen.q.push(qKey(q, c)); if (seen.q.length > 400) seen.q.shift();
      qs.push(q);
    }
  } catch (e) { /* text library missing: empty conference */ }
  // last resort (a very long season with the same story every week): one generic question rather than an empty room
  if (!qs.length) { try { const q = Sc.press.question(phase, phase === 'post' ? 'haftaninMaci' : 'kadroDurumu', topicCtx(W, base, null), ctx.rng); if (q) { qs.push(q); seen.repeats = (seen.repeats || 0) + 1; } } catch (e) { /* ignore */ } }
  W.career.press = { phase, fixtureId: fx ? fx.id : null, date: W.date, ctx: Object.assign({}, base), qs, answers: [], done: false };
  saveTextHistory(W);
  return W.career.press;
}
/** Persist the text library's anti-repeat memory in the save (restored by restoreTextHistory). */
export function saveTextHistory(W) { try { W.career.scriptHist = S().history(); } catch (e) { /* ignore */ } }
export function restoreTextHistory(W) { try { if (W.career && W.career.scriptHist) S().loadHistory(W.career.scriptHist); } catch (e) { /* ignore */ } }
/**
 * Answer question qi with option ai. Applies effects immediately and returns them (UI shows a short result line).
 */
export function answer(W, ctx, qi, ai) {
  const pc = W.career.press; if (!pc || pc.done) return { ok: false, msg: 'Basın toplantısı yok.' };
  const q = pc.qs[qi]; if (!q || pc.answers[qi] != null) return { ok: false, msg: 'Geçersiz soru.' };
  const a = q.a[ai]; if (!a) return { ok: false, msg: 'Geçersiz cevap.' };
  pc.answers[qi] = ai;
  // Script returns e = parsed effects (object) and fx = the DSL string
  const fx = a.e && typeof a.e === 'object' ? a.e : S().effects(typeof a.fx === 'string' ? a.fx : (a.e || ''), pc.ctx);
  apply(W, ctx, fx, pc);
  if (pc.answers.filter((x) => x != null).length >= pc.qs.length) finish(W, ctx);
  return { ok: true, fx, tone: a.tone };
}
/** Skip: the assistant answers blandly. Small media cost, nothing else (press must never be a chore). */
export function skip(W, ctx) {
  const pc = W.career.press; if (!pc || pc.done) return { ok: false };
  W.career.media = clamp((W.career.media ?? 50) - 1, 0, 100);
  pc.done = true; pc.skipped = true;
  return { ok: true, msg: 'Basın toplantısına yardımcınız katıldı.' };
}
function apply(W, ctx, fx, pc) {
  const club = W.clubs[W.me.clubId];
  if (fx.team) for (const p of squadOf(W, club.id)) p.morale = clamp((p.morale ?? 60) + fx.team * 0.8, 0, 100);
  if (fx.board && club.board) club.board.confidence = clamp(club.board.confidence + fx.board * 0.8, 0, 100);
  if (fx.fans) { club.fans = club.fans || { mood: 60 }; club.fans.mood = clamp(club.fans.mood + fx.fans, 0, 100); }
  if (fx.media) W.career.media = clamp((W.career.media ?? 50) + fx.media * 2, 0, 100);
  if (fx.harmony) { club.dyn = club.dyn || {}; club.dyn.harmonyShock = (club.dyn.harmonyShock || 0) + fx.harmony; }
  if (fx.pl) { const [pid, v] = fx.pl; const p = W.players[pid]; if (p) p.morale = clamp((p.morale ?? 60) + v, 0, 100); }
  if (fx.rival) { W.career.pressRisk = (W.career.pressRisk || 0) + Math.max(0, fx.rival - 1); W.career.rivalStir = { oppQuote: true, date: W.date }; }
  if (fx.fine && ctx.rng() < fx.fine) {
    const amt = Math.round(Math.max(10000, (club.finance?.model?.revenue || 1e7) * 0.0015));
    if (club.finance) { club.finance.balance -= amt; club.finance.spend.other = (club.finance.spend.other || 0) + amt; }
    mail(W, ctx, { from: 'Disiplin Kurulu', subject: 'Hakem açıklaması cezası', body: `Basın toplantısındaki hakem eleştiriniz nedeniyle ${eur(amt)} para cezası verildi.`, kind: 'board', stop: false, important: true });
  }
  if (fx.risk) W.career.pressRisk = (W.career.pressRisk || 0) + fx.risk;
  pc.fxTotal = pc.fxTotal || {};
  for (const k of ['team', 'board', 'fans', 'media', 'harmony', 'rival']) if (fx[k]) pc.fxTotal[k] = (pc.fxTotal[k] || 0) + fx[k];
}
function finish(W, ctx) {
  const pc = W.career.press; pc.done = true;
  void ctx;
}
/** Media meter label for the UI. */
export const mediaText = (v) => (v >= 70 ? 'Basınla araları çok iyi' : v >= 45 ? 'Basınla ilişkiler normal' : v >= 25 ? 'Basın mesafeli' : 'Basın düşmanca');
export { slotOf };

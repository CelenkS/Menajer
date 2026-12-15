// Menajer 26 — press conferences (pre/post-match) with real effects; skippable (assistant attends) (T4).
// Questions come from script-tr (situation-aware topics, anti-repeat). Effects: team morale, board confidence, fan mood,
// media relationship, rival manager reaction, harmony, single-player morale, fines for referee criticism.
import { clamp, squadOf, slotOf } from './util.js';
import { S, scriptPlayer } from './text.js';
import { mail } from './events.js';
import { teamLevel, caOf } from './valuation.js';
import { isInjured } from './injuries.js';
import { leagueTeams } from './board.js';

/** Build a Script ctx for the user's club around a fixture. extra: {gf, ga, late, comeback, redUs, ...} */
export function buildCtx(W, clubId, fixture, extra = {}) {
  const club = W.clubs[clubId];
  const oppId = fixture ? (fixture.home === clubId ? fixture.away : fixture.home) : null;
  const opp = oppId != null ? W.clubs[oppId] : null;
  const me = W.people[W.me?.personId];
  const table = W.career.lastTable && W.career.lastTable[club.compId];
  const row = table ? table.find((r) => r.id === clubId) : null;
  const n = leagueTeams(W, club.compId).length;
  const sq = squadOf(W, clubId);
  const injured = sq.filter((p) => isInjured(W, p) && caOf(p) >= teamLevel(W, clubId) - 3).length;
  const lvl = teamLevel(W, clubId);
  const young = sq.filter((p) => p.pt && p.pt.hist && p.pt.hist.slice(-3).includes(2) && (W.date.slice(0, 4) - p.born.slice(0, 4)) <= 20).sort((a, b) => caOf(b) - caOf(a))[0];
  const ctx = {
    kulup: club.name, kisa: club.short || club.name, rakip: opp ? opp.name : '', hoca: me ? me.name : '', rakipHoca: opp && W.people[opp.managerId] ? W.people[opp.managerId].name : '',
    home: fixture ? fixture.home === clubId : true, derby: !!(opp && (club.rivals || []).includes(opp.id)),
    fav: opp ? Math.round((teamLevel(W, clubId) - teamLevel(W, opp.id)) / 2 + (fixture && fixture.home === clubId ? 4 : -4)) : 0,
    conf: Math.round(club.board?.confidence ?? 60), fans: Math.round(club.fans?.mood ?? 60), media: Math.round(W.career.media ?? 50),
    pos: row ? row.pos : undefined, n, played: row ? row.p : 0, gap: row ? row.gap : undefined, form: club.board?.form || '', injured,
    cup: !!(fixture && fixture.cup), window: !!W.career.windowOpenUser, newManager: !!(club.board && club.board.played < 2),
  };
  if (young && caOf(young) < lvl) { ctx.youngBreak = true; ctx.player = scriptPlayer(W, young); }
  return Object.assign(ctx, extra);
}

/** Start a conference; stores it in W.career.press and returns the questions. */
export function conference(W, ctx, phase, fixture, extra = {}) {
  if (!W.me || W.me.clubId == null) return null;
  const sctx = buildCtx(W, W.me.clubId, fixture, extra);
  let qs = [];
  try { qs = S().press.conference(phase, sctx, null, ctx.rng) || []; } catch (e) { qs = []; }
  W.career.press = { phase, fixtureId: fixture ? fixture.id : null, date: W.date, ctx: sctx, qs, answers: [], done: false };
  return W.career.press;
}
/**
 * Answer question qi with option ai. Applies effects immediately and returns them (UI shows a short result line).
 */
export function answer(W, ctx, qi, ai) {
  const pc = W.career.press; if (!pc || pc.done) return { ok: false, msg: 'Basın toplantısı yok.' };
  const q = pc.qs[qi]; if (!q || pc.answers[qi] != null) return { ok: false, msg: 'Geçersiz soru.' };
  const a = q.a[ai]; if (!a) return { ok: false, msg: 'Geçersiz cevap.' };
  pc.answers[qi] = ai;
  const fx = a.fx || S().effects(a.e || '', pc.ctx);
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
    mail(W, ctx, { from: 'Disiplin Kurulu', subject: 'Hakem açıklaması cezası', body: `Basın toplantısındaki hakem eleştiriniz nedeniyle ${amt.toLocaleString('tr-TR')} € para cezası verildi.`, kind: 'board', stop: false, important: true });
  }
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

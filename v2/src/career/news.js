// Menajer 26 — news & fan feed built on script-tr (T4).
// Match reports (user always; AI for top-flight big clubs and derbies), streaks, derby build-up with rival quotes,
// season-end titles/relegations/promotions, records, awards (T1 computes awards and calls awardNews), fan feed.
import { squadOf } from './util.js';
import { S, scriptTx } from './text.js';
import { news } from './events.js';
import { buildCtx } from './press.js';
import { teamLevel } from './valuation.js';

/** Match news for one club's point of view. r: {gf, ga, home, oppId, derby, cup, late, comeback, scorer, hatTrick, redUs, redThem} */
export function matchNews(W, ctx, clubId, fixture, r) {
  const club = W.clubs[clubId]; const opp = W.clubs[r.oppId];
  const user = (W.me && W.me.clubId != null && W.me.clubId === clubId);
  const notable = user || r.derby || ((club.rep >= 75 || opp.rep >= 75) && Math.abs(r.gf - r.ga) >= 3);
  if (!notable) return null;
  if (!user && r.gf < r.ga) return null; // one report per AI match (from the winner's or home side's view)
  if (!user && r.gf === r.ga && !r.home) return null;
  const base = user ? buildCtx(W, clubId, fixture, {}, fixture && fixture.result ? 'post' : 'pre') : { kulup: club.name, rakip: opp.name, home: r.home, derby: r.derby };
  const def = (o) => { for (const k in o) if (o[k] === undefined) delete o[k]; return o; };
  const sctx = Object.assign(base, def({ gf: r.gf, ga: r.ga, late: r.late, comeback: r.comeback, hatTrick: r.hatTrick, golcu: r.scorer, cup: r.cup, redUs: r.redUs, redThem: r.redThem, fav: Math.round((teamLevel(W, clubId) - teamLevel(W, r.oppId)) / 2 + (r.home ? 4 : -4)) }));
  let rep = null;
  try { rep = S().matchReport(sctx, ctx.rng); } catch (e) { rep = null; }
  if (!rep) return null;
  const tx = scriptTx(rep.path || 'news.match.' + rep.type, sctx, rep);
  return news(W, ctx, { kind: 'match', title: rep.title, body: rep.body, ...(tx ? { tx } : {}), clubIds: [clubId, r.oppId], importance: user ? 2 : 1, refs: { fixtureId: fixture && fixture.id } });
}
/** Streak and record news after a user match. */
export function streakNews(W, ctx, clubId) {
  const club = W.clubs[clubId]; const form = club.board?.form || '';
  const m = form.match(/(G+)$/), l = form.match(/(M+)$/);
  if (m && m[1].length >= 5 && m[1].length % 1 === 0 && (club.dyn?.lastStreakNews || 0) !== m[1].length) {
    club.dyn = club.dyn || {}; club.dyn.lastStreakNews = m[1].length;
    const t = safe('news.match.winStreak', { kulup: club.name, seri: String(m[1].length) });
    if (t) news(W, ctx, { kind: 'record', ...t, clubIds: [clubId], importance: 2 });
  }
  if (l && l[1].length >= 4) { const t = safe('news.match.loseStreak', { kulup: club.name, seri: String(l[1].length) }); if (t) news(W, ctx, { kind: 'match', ...t, clubIds: [clubId] }); }
}
/** Day-before-derby build-up with a rival manager quote. */
export function derbyBuild(W, ctx, clubId, oppId) {
  const club = W.clubs[clubId], opp = W.clubs[oppId];
  let quote = '';
  try { quote = S().pick(W.career.rivalStir ? 'news.rival.quotes.jibe' : 'news.rival.quotes.respect', { kulup: club.name, rakip: opp.name }, ctx.rng) || ''; } catch (e) { quote = ''; }
  const t = safe('news.derbyBuild', { kulup: club.name, rakip: opp.name, derbi: `${club.short || club.name} - ${opp.short || opp.name}`, rakipSoz: quote, rakipHoca: W.people[opp.managerId]?.name || '' });
  if (t) news(W, ctx, { kind: 'derby', ...t, clubIds: [clubId, oppId], importance: 2 });
  W.career.rivalStir = null;
}
/** Season-end headlines. finals: {clubId: {pos, champion, relegated, promoted}} */
export function seasonNews(W, ctx, finals) {
  for (const cid in finals) {
    const f = finals[cid]; const club = W.clubs[cid]; if (!club) continue;
    const big = club.rep >= 60 || (W.me && W.me.clubId != null && W.me.clubId === +cid);
    const c = { kulup: club.name, yil: String(W.date.slice(0, 4)), hoca: W.people[club.managerId]?.name || '' };
    let t = null;
    if (f.champion) t = safe('news.title.champion', c);
    else if (f.promoted) t = safe('news.relegation.promoted', c);
    else if (f.relegated) t = safe('news.relegation.relegated', c);
    else if (f.survived && big) t = safe('news.relegation.survived', c);
    if (t) news(W, ctx, { kind: 'season', ...t, clubIds: [+cid], importance: f.champion || (W.me && W.me.clubId != null && W.me.clubId === +cid) ? 3 : 2 });
  }
}
/** Awards (T1 decides winners; this formats). kind: potm|pots|young|topScorer|manager */
export function awardNews(W, ctx, kind, d) {
  const t = safe('news.award.' + kind, { oyuncu: d.playerName || '', kulup: d.clubName || '', hoca: d.managerName || '', ay: d.month || '', golSayisi: d.goals != null ? String(d.goals) : '' });
  if (t) news(W, ctx, { kind: 'award', ...t, clubIds: d.clubId != null ? [d.clubId] : [], playerIds: d.playerId != null ? [d.playerId] : [], importance: 2 });
}
export function recordNews(W, ctx, d) {
  const t = safe('news.record', { kulup: d.clubName || '', rekor: d.text || '', oyuncu: d.playerName || '', sayi: d.n != null ? String(d.n) : '' });
  if (t) news(W, ctx, { kind: 'record', ...t, clubIds: d.clubId != null ? [d.clubId] : [], importance: 2 });
}
/** Fan feed for the user's club (4–6 posts); uses the latest result if any. */
export function fanFeed(W, rng, n = 5) {
  if (!W.me || W.me.clubId == null) return [];
  const club = W.clubs[W.me.clubId];
  const last = W.career.lastResult && W.career.lastResult.clubId === club.id ? W.career.lastResult : null;
  const ctx = buildCtx(W, club.id, last ? last.fixture : null, last ? { gf: last.gf, ga: last.ga, late: last.late } : {});
  const recent = (W.transfers?.log || []).slice(-10).reverse().find((t) => t.to === club.id);
  if (recent) ctx.yeniOyuncu = recent.name;
  const star = squadOf(W, club.id).sort((a, b) => (b.ca || 0) - (a.ca || 0))[0];
  if (star && star.inj && star.inj.until > W.date) { ctx.injuredStar = true; ctx.oyuncu = star.name; }
  try { return S().fanFeed(ctx, n, rng) || []; } catch (e) { return []; }
}
function safe(path, ctx) {
  try { const r = S().news(path, ctx); if (!r || !r.title) return null; const o = { title: r.title, body: r.body || '' }; const tx = scriptTx(path, ctx, r); if (tx) o.tx = tx; return o; } catch (e) { return null; }
}

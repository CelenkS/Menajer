// Menajer 26 — supporter voices ("Tribünden") for the user's club (T4).
// A short, persistent feed built from what happened: results (derbies, late winners, heavy defeats), runs, the table,
// the manager (praise, resignation calls), the board, transfers in and out, a quiet window, injuries to the best
// player and staff hires. When things go badly the stands boo and protest; a minority still asks for patience.
// Lines come from Script.data.fans plus the career extras in lines-tr.js; Script's history keeps lines from repeating.
import { S } from './text.js';
import { buildCtx, findFixture } from './press.js';
import { squadOf, daysBetween, makeRng, hash } from './util.js';
import { teamLevel, caOf } from './valuation.js';
import { windowOf } from './transfers.js';
import './lines-tr.js';

const MAX = 40;
const ANGRY = new Set(['bigLoss', 'loss', 'derbyLoss', 'managerOut', 'boo', 'protest', 'boardOut', 'loseStreak', 'quietWindow', 'starSold', 'relegation', 'transferOut', 'rivalTaunt']);
const HAPPY = new Set(['bigWin', 'win', 'lateWin', 'derbyWin', 'managerPraise', 'winStreak', 'awayWin', 'champion', 'title', 'transferIn', 'topScorer', 'cleanSheet', 'staffHire', 'youth', 'managerIn']);
export const toneOf = (type) => (ANGRY.has(type) ? 'angry' : HAPPY.has(type) ? 'happy' : 'neutral');

/** The user's feed store (reset when the user changes club). */
function store(W) {
  const cid = W.me && W.me.clubId != null ? W.me.clubId : null;
  let F = W.career.fanFeed;
  if (!F || F.clubId !== cid) {
    const fresh = !F || F.clubId == null;
    F = W.career.fanFeed = { clubId: cid, posts: [], seq: F ? F.seq || 0 : 0, logAt: (W.transfers?.log || []).length, pre: null, inj: null, quiet: null };
    if (cid != null && !fresh) F.newManager = true; // the manager moved clubs: greet him at the next tick
    if (cid != null && fresh && W.career.fanFeedStarted) F.newManager = true;
    W.career.fanFeedStarted = true;
  }
  return F;
}
const slug = (x) => String(x || '').replace(/ı/g, 'i').replace(/İ/g, 'I').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
const rngFor = (W, k) => makeRng(hash('fans', W.seed ?? 0, W.date, k));

/** Context for the supporters: press ctx + mood, runs and names. */
function fanCtx(W, clubId, fixture, extra, phase) {
  const club = W.clubs[clubId];
  const c = buildCtx(W, clubId, fixture, extra, phase);
  const fm = (club.board && club.board.form) || '';
  const lose = (fm.match(/M+$/) || [''])[0].length, win = (fm.match(/G+$/) || [''])[0].length;
  const noWin = (fm.match(/[BM]+$/) || [''])[0].length;
  c.seri = lose >= 3 ? lose : win >= 3 ? win : noWin >= 4 ? noWin : undefined;
  if (noWin >= 5) c.loseStreak = true;
  c.boardLow = (club.board?.confidence ?? 60) < 35 || (club.fans?.mood ?? 60) < 30;
  try { const nc = S().ctx(c); c.relegation = !!nc.relegation; c.titleRace = !!nc.titleRace; } catch (e) { /* text optional */ }
  return c;
}

/** Make n posts of the listed types (first type first), append to the feed. */
function post(W, F, ctx, types, n, rng, extra = {}) {
  const Sc = S(); if (!Sc || !Sc.fanPost) return [];
  const out = [];
  for (let i = 0, g = 0; out.length < n && g < n * 4; g++, i++) {
    const t = i < types.length ? types[i] : types[Math.floor(rng() * types.length)];
    let p = null; try { p = Sc.fanPost(t, ctx, rng); } catch (e) { p = null; }
    if (p && p.text && ((/küme|düşme|düşür|düşeriz/i.test(p.text) && !ctx.relegation && t !== 'relegation') || (/şampiyon/i.test(p.text) && !ctx.titleRace && !['title', 'champion'].includes(t)))) continue;
    if (!p || !p.text || out.some((x) => x.text === p.text) || F.posts.some((x) => x.text === p.text)) continue;
    // no line twice in a season: better a quieter feed than a repeated voice
    const hk = hash(p.text) % 1000003;
    if (F.used) { if (F.usedSeason !== W.season) { F.used = []; F.usedSeason = W.season; } if (F.used.includes(hk)) continue; F.used.push(hk); }
    let handle = p.handle;
    if (extra.rivalOf && t === 'rivalTaunt') { const a = slug(ctx.kisa), b = slug(extra.rivalOf); if (a && b) handle = handle.replace(a, b); }
    const angry = ANGRY.has(t);
    // likes follow the mood: angry posts trend when the stands are angry, celebrations when they are happy
    const mood = ctx.fans ?? 60; const heat = angry ? (100 - mood) / 50 : HAPPY.has(t) ? mood / 60 : 0.7;
    out.push({ id: 'f' + (++F.seq), date: W.date, user: p.name, name: p.name, handle, text: p.text, type: t, tone: toneOf(t),
      likes: Math.round(p.likes * (0.5 + heat)), rt: Math.round(p.rt * (0.5 + heat)), ...(extra.rivalOf && t === 'rivalTaunt' ? { rival: true } : {}) });
  }
  F.posts.push(...out);
  if (F.posts.length > MAX) F.posts.splice(0, F.posts.length - MAX);
  return out;
}

/** After a user match: result voices, then mood (boos, protest, patience, praise, runs). */
export function afterMatch(W, ctx, clubId, fixture, r) {
  if (!W.me || W.me.clubId !== clubId) return [];
  const F = store(W); F.used = F.used || []; const rng = ctx && ctx.rng ? ctx.rng : rngFor(W, fixture && fixture.id);
  const club = W.clubs[clubId];
  const c = fanCtx(W, clubId, fixture, { gf: r.gf, ga: r.ga, late: r.late }, 'post');
  if (r.scorer) c.golcu = r.scorer;
  const d = r.gf - r.ga; const mood = club.fans?.mood ?? 60; const conf = club.board?.confidence ?? 60;
  const main = c.derby ? (d > 0 ? 'derbyWin' : d < 0 ? 'derbyLoss' : 'draw') : r.late && d > 0 ? 'lateWin' : d >= 3 ? 'bigWin' : d > 0 ? (r.home ? 'win' : 'awayWin') : d === 0 ? 'draw' : d <= -3 ? 'bigLoss' : 'loss';
  const types = [main];
  const noWin = (((club.board && club.board.form) || '').match(/[BM]+$/) || [''])[0].length;
  const bad = d < 0 || (d === 0 && (mood < 35 || noWin >= 4));
  if (bad) {
    if ((r.home && (mood < 50 || d <= -2 || main === 'derbyLoss')) || d <= -3) types.push('boo');
    if (mood < 35 || c.loseStreak || noWin >= 5 || (conf < 35 && mood < 55)) types.push('protest');
    if (mood < 30 || conf < 30 || noWin >= 6) types.push('managerOut');
    if (mood < 25 || (windowOf(W, club.country) && !recentIn(W, clubId, 30) && conf < 50 && mood < 50)) types.push('boardOut');
    if (c.loseStreak && (c.seri || 0) >= 3) types.push('loseStreak');
    if (types.length > 1 && rng() < 0.55) types.push('patience');
  } else if (d > 0) {
    if (c.winStreak) types.push('winStreak');
    if (c.goodForm) types.push('managerPraise');
    if (r.scorer && rng() < 0.6) types.push('topScorer');
    if (r.ga === 0 && rng() < 0.5) types.push('cleanSheet');
  }
  if (c.titleRace && d >= 0) types.push('title');
  if (c.relegation && d <= 0) types.push('relegation');
  if (main === 'derbyLoss') types.push('rivalTaunt');
  const n = Math.min(c.derby || Math.abs(d) >= 3 || types.length >= 3 ? 4 : 3, types.length + 1);
  return post(W, F, c, types, n, rng, { rivalOf: c.derby ? (W.clubs[fixture.home === clubId ? fixture.away : fixture.home]?.short || '') : '' });
}
function recentIn(W, clubId, days) {
  const L = W.transfers?.log || [];
  for (let i = L.length - 1; i >= 0 && i >= L.length - 400; i--) { const t = L[i]; if (daysBetween(t.date, W.date) > days) break; if (t.to === clubId) return true; }
  return false;
}

/** Daily (user club only; cheap): transfers in/out, the day before a match, a star injury, a quiet window, a new manager. */
export function daily(W, ctx) {
  if (!W.me || W.me.clubId == null) return;
  const F = store(W); F.used = F.used || []; const clubId = W.me.clubId; const club = W.clubs[clubId]; if (!club) return;
  const rng = rngFor(W, 'd');
  if (F.newManager || !F.posts.length) {
    const c = fanCtx(W, clubId, null, {}, 'pre');
    post(W, F, c, F.newManager || (club.board && club.board.played < 2) ? ['managerIn', 'preMatch'] : ['preMatch'], 2, rng);
    F.newManager = false;
  }
  // transfers since the last look
  const L = W.transfers?.log || [];
  if (F.logAt > L.length) F.logAt = Math.max(0, L.length - 50); // log trimmed
  const lvl = teamLevel(W, clubId);
  for (let i = F.logAt; i < L.length; i++) {
    const t = L[i];
    if (t.to === clubId && t.kind !== 'loanReturn') {
      const c = fanCtx(W, clubId, null, {}, 'pre'); c.yeniOyuncu = t.name; if (t.fee) c.ucret = fmtFee(t.fee);
      post(W, F, c, ['transferIn'], (t.ca || 0) >= lvl ? 2 : 1, rng);
    } else if (t.from === clubId && (t.kind === 'transfer' || t.kind === 'free' || t.kind === 'loanBuy') && ((t.ca || 0) >= lvl - 4 || (t.fee || 0) > 0)) {
      const c = fanCtx(W, clubId, null, {}, 'pre'); c.oyuncu = t.name; if (t.fee) c.ucret = fmtFee(t.fee);
      const star = (t.ca || 0) >= lvl + 2;
      post(W, F, c, star ? ['starSold', 'transferOut'] : ['transferOut'], star ? 2 : 1, rng);
    }
  }
  F.logAt = L.length;
  // the day before a match: build-up (derbies get more voices)
  const fx = findFixture(W, clubId, 'pre', null);
  if (fx && fx.date && daysBetween(W.date, fx.date) === 1 && F.pre !== fx.id) {
    F.pre = fx.id;
    const c = fanCtx(W, clubId, fx, {}, 'pre');
    const xi = squadOf(W, clubId).filter((p) => !(p.inj && p.inj.until > W.date)).sort((a, b) => caOf(b) - caOf(a));
    if (xi[0]) c.oyuncu = xi[0].name;
    post(W, F, c, c.derby ? ['derbyPre', 'derbyPre'] : ['preMatch'], c.derby ? 2 : 1, rng);
  }
  // the best player gets injured
  const star = squadOf(W, clubId).sort((a, b) => caOf(b) - caOf(a))[0];
  if (star && star.inj && star.inj.until > W.date && daysBetween(W.date, star.inj.until) >= 14 && F.inj !== star.id + ':' + star.inj.until) {
    F.inj = star.id + ':' + star.inj.until;
    const c = fanCtx(W, clubId, null, {}, 'pre'); c.oyuncu = star.name;
    post(W, F, c, ['injury'], 1, rng);
  }
  // a window closing in 10 days with no signing in it
  const win = windowOf(W, club.country);
  if (win && daysBetween(W.date, win.closeDate) === 10 && F.quiet !== win.closeDate && !recentIn(W, clubId, 45)) {
    F.quiet = win.closeDate;
    post(W, F, fanCtx(W, clubId, null, {}, 'pre'), ['quietWindow'], 2, rng);
  }
}
const fmtFee = (v) => (v >= 1e6 ? `${(Math.round(v / 1e5) / 10).toLocaleString('tr-TR')} milyon €` : `${Math.round(v / 1e3)} bin €`);

/** A staff member joined the user's club. */
export function staffHired(W, s, roleName) {
  if (!W.me || W.me.clubId == null) return;
  const F = store(W); F.used = F.used || []; const c = fanCtx(W, W.me.clubId, null, {}, 'pre');
  c.personel = s.name; c.gorev = roleName.toLocaleLowerCase('tr-TR');
  post(W, F, c, ['staffHire'], 1, rngFor(W, 'staff' + s.id));
}

/**
 * The feed for the hub, newest first: [{id, date, user, name, handle, text, type, tone:'angry'|'happy'|'neutral', likes, rt, rival?}].
 * Pure read (posts are made by the daily tick and after matches).
 */
export function feed(W, n = 20) {
  if (!W.me || W.me.clubId == null) return [];
  const F = W.career && W.career.fanFeed;
  return F && F.clubId === W.me.clubId ? F.posts.slice(-n).reverse() : [];
}

// Menajer 26 — season review ("Sezon değerlendirmesi"): one plain view of how the user's season ended, built from
// what the season close already recorded (W.history.seasons[], awards, board review, finance history, retirements,
// youth intake). The first time a season is viewed, the view is kept in W.ui.reviews[season] so it still reads right
// after contracts expire and the new season starts (players may retire or move; their names stay in the snapshot).
import { AWARD_LABEL } from '../season/awards.js';
import { EXPECT_TR } from './board.js';
import { LINE_TR } from './finance.js';
import { ageOf, seasonEnd } from './util.js';
import { ROLE_TR } from './config.js';

const label = (Y) => `${Y}/${String((Y + 1) % 100).padStart(2, '0')}`;
const POS_GROUP = (pos) => (pos === 'GK' ? 'GK' : /^(DL|DC|DR|WBL|WBR)$/.test(pos) ? 'D' : /^(DM|ML|MC|MR|AMC)$/.test(pos) ? 'M' : 'A');
const REC_TR = { mostPts: 'Bir sezonda en çok puan', mostGoals: 'Bir sezonda en çok gol', scorer: 'Bir sezonda en çok gol atan oyuncu' };

/** Name of a player who may have retired since: the world, the name kept with the award or record, the retired list, the transfer log. */
function playerName(W, id, nm) {
  const p = W.players[id]; if (p) return p.name;
  if (nm) return nm;
  const r = (W.career && W.career.retired || []).find((x) => x.id === id); if (r) return r.name;
  const log = W.transfers && W.transfers.log || []; for (let i = log.length - 1; i >= 0; i--) if (log[i].pid === id && log[i].name) return log[i].name;
  return 'Bilinmeyen oyuncu';
}
const clubName = (W, id) => (id != null && W.clubs[id] ? W.clubs[id].name : '–');

/** The club the review is about: the current club, or the one the user was sacked from at the season end. */
function reviewClub(W, rec) {
  if (W.me && W.me.clubId != null) return { id: W.me.clubId, sacked: false };
  const last = (W.me && W.me.sackedFrom || []).slice(-1)[0];
  if (last == null) return { id: null, sacked: false };
  const inSeason = Object.values(rec.leagues || {}).some((l) => l.rows.some((r) => r[0] === last));
  return { id: inSeason ? last : null, sacked: inSeason };
}

/** Seasons that can be reviewed (newest first): [{season, label}]. */
export function reviewSeasons(W) {
  return (W.history && W.history.seasons || []).map((s) => ({ season: s.season, label: s.label || label(s.season) })).reverse();
}

/** Season number whose review the user has not seen yet (null when none). */
export function pendingReview(W) {
  const ss = W.history && W.history.seasons || []; if (!ss.length || !W.me) return null;
  const last = ss[ss.length - 1].season;
  const seen = W.ui && W.ui.reviewSeen;
  if (seen != null && seen >= last) return null;
  // only a season the user lived through with a club (careers started later have nothing to review)
  if (W.me.startSeason != null && last < W.me.startSeason) return null;
  if (W.me.clubId == null && !(W.me.sackedFrom || []).length) return null;
  return last;
}
export function markReviewSeen(W, season) {
  W.ui = W.ui || {};
  W.ui.reviewSeen = Math.max(W.ui.reviewSeen ?? -Infinity, season);
  return { ok: true };
}

/** Full review for a season (default: the last one). Kept in W.ui.reviews once built. */
export function seasonReview(W, season = null) {
  const ss = W.history && W.history.seasons || []; if (!ss.length) return null;
  const rec = season == null ? ss[ss.length - 1] : ss.find((s) => s.season === +season);
  if (!rec) return null;
  W.ui = W.ui || {};
  const store = W.ui.reviews = W.ui.reviews || {};
  if (store[rec.season]) return store[rec.season];
  const v = build(W, rec);
  // snapshot only while the season's own data is still around (before the next season begins)
  const fresh = ss[ss.length - 1] === rec && W.season === rec.season;
  if (fresh && v.clubId != null) { store[rec.season] = v; const ks = Object.keys(store).map(Number).sort((a, b) => a - b); while (ks.length > 12) delete store[ks.shift()]; }
  return v;
}

function build(W, rec) {
  const Y = rec.season;
  const { id: cid, sacked } = reviewClub(W, rec);
  const club = cid != null ? W.clubs[cid] : null;
  const out = { season: Y, label: rec.label || label(Y), clubId: cid, clubName: club ? club.name : null, sacked, built: W.date };
  // ------------------------------------------------------------------ league
  const myLeague = Object.entries(rec.leagues || {}).find(([, l]) => l.rows.some((r) => r[0] === cid));
  const moves = new Map((rec.moves || []).map(([c, d]) => [c, d]));
  if (myLeague) {
    const [key, l] = myLeague; const comp = W.comps[l.compId];
    const rows = l.rows.map((r, i) => ({ pos: i + 1, clubId: r[0], name: clubName(W, r[0]), p: r[1], w: r[2], d: r[3], l: r[4], gf: r[5], ga: r[6], pts: r[7], me: r[0] === cid, move: moves.get(r[0]) || 0 }));
    const mine = rows.find((r) => r.me);
    out.league = { key, compId: l.compId, name: l.name, tier: comp ? comp.tier : 1, n: rows.length, rows, pos: mine.pos, pts: mine.pts, w: mine.w, d: mine.d, l: mine.l, gf: mine.gf, ga: mine.ga,
      champion: rows[0] ? { clubId: rows[0].clubId, name: rows[0].name } : null, move: mine.move, champ: mine.pos === 1 };
  }
  // ------------------------------------------------------------------ cups
  const country = club ? club.country : null;
  out.cups = [];
  for (const [bucket, kind] of [[rec.cups, 'cup'], [rec.continental, 'continental']]) {
    for (const k in bucket || {}) {
      const c = bucket[k]; const comp = W.comps[c.compId];
      if (kind === 'cup' && comp && comp.country && country && comp.country !== country) continue;
      if (comp && comp.kind === 'playoff' && !(c.winner === cid || c.runnerUp === cid)) continue;
      out.cups.push({ key: k, name: c.name, kind, winner: { clubId: c.winner, name: clubName(W, c.winner) }, runnerUp: c.runnerUp != null ? { clubId: c.runnerUp, name: clubName(W, c.runnerUp) } : null, won: c.winner === cid, final: c.runnerUp === cid });
    }
  }
  out.trophies = club ? Object.entries(club.trophies || {}).filter(([, ys]) => (ys || []).includes(Y)).map(([k]) => { const c = Object.values(W.comps).find((x) => x.key === k); return c ? c.name : k; }) : [];
  // ------------------------------------------------------------------ board
  if (club) {
    const b = club.board || {}; const h = (b.hist || []).filter((x) => x.season === Y).slice(-1)[0];
    const e = b.expectation || null;
    const pos = out.league ? out.league.pos : h ? h.pos : null;
    const expK = h ? h.exp : e ? e.k : null;
    const expPos = e && e.k === expK ? e.pos : null;
    let verdict = 'neutral';
    if (sacked) verdict = 'sacked';
    else if (out.league && out.league.move < 0) verdict = 'bad';
    else if (out.league && (out.league.champ || out.league.move > 0)) verdict = 'great';
    else if (expPos != null && pos != null) verdict = pos <= expPos - 2 ? 'great' : pos <= expPos ? 'good' : pos <= expPos + 2 ? 'neutral' : 'bad';
    out.board = { expectation: expK ? (EXPECT_TR[expK] || expK) : null, expPos, pos, verdict, confidence: Math.round(h ? h.conf : b.confidence ?? 60),
      vision: (b.vision || []).map((x) => ({ text: x.text || x.k, met: x.met === true ? true : x.met === false ? false : null })), text: VERDICT_TEXT[verdict] };
  }
  // ------------------------------------------------------------------ awards (own league; a lower league shows its country's top flight)
  const aw = rec.awards || { leagues: {}, world: {} };
  let lid = out.league ? out.league.compId : null;
  if (lid == null || !aw.leagues[lid]) { const top = country && W.countries[country] ? W.countries[country].leagues[0] : null; lid = top != null && aw.leagues[top] ? top : lid; }
  const A = lid != null ? aw.leagues[lid] : null;
  out.awards = { compName: lid != null && W.comps[lid] ? W.comps[lid].name : null, own: !!(out.league && lid === out.league.compId), items: [], team: [], world: [] };
  if (A) {
    for (const k of ['player', 'topScorer', 'topAssists', 'young', 'goalkeeper']) {
      const x = A[k]; if (!x) continue;
      out.awards.items.push({ k, label: AWARD_LABEL[k], playerId: x.playerId, name: playerName(W, x.playerId, x.name), clubId: x.clubId, clubName: clubName(W, x.clubId), mine: x.clubId === cid,
        value: k === 'topScorer' ? `${x.n} gol` : k === 'topAssists' ? `${x.n} asist` : k === 'goalkeeper' ? `${x.cs} gol yemediği maç` : x.avg != null ? `Ortalama ${x.avg.toFixed(2)}` : '' });
    }
    if (A.manager) out.awards.items.push({ k: 'manager', label: AWARD_LABEL.manager, personId: A.manager.personId, name: W.people[A.manager.personId] ? W.people[A.manager.personId].name : A.manager.name || '–', clubId: A.manager.clubId, clubName: clubName(W, A.manager.clubId), mine: !!(W.me && A.manager.personId === W.me.personId), value: `${A.manager.pos}. sıra` });
    // the club he played the season for: a player whose deal ran out on 30 June has no club when the review opens
    const seasonClub = (p) => { const hx = (p.history || []).slice().reverse().find((x) => x.how === 'contractEnd' && x.to === seasonEnd(Y)); return hx ? hx.clubId : p.clubId; };
    out.awards.team = (A.team || []).map((id, ti) => { const p = W.players[id]; const c = p ? seasonClub(p) : null; return { playerId: id, name: playerName(W, id, A.tn && A.tn[ti]), pos: p ? p.pos[0] : null, g: p ? POS_GROUP(p.pos[0]) : 'M', clubId: c, clubName: c != null ? clubName(W, c) : '', mine: c != null && c === cid }; });
  }
  if (aw.world && aw.world.ballon) out.awards.world.push(...aw.world.ballon.slice(0, 3).map((x, i) => ({ k: 'ballon', label: i === 0 ? AWARD_LABEL.ballon : `Yılın Futbolcusu ${i + 1}.`, rank: i + 1, playerId: x.playerId, name: playerName(W, x.playerId, x.name), clubId: x.clubId, clubName: clubName(W, x.clubId), mine: x.clubId === cid })));
  if (aw.world && aw.world.boot) out.awards.world.push({ k: 'boot', label: AWARD_LABEL.boot, playerId: aw.world.boot.playerId, name: playerName(W, aw.world.boot.playerId, aw.world.boot.name), clubId: aw.world.boot.clubId, clubName: clubName(W, aw.world.boot.clubId), value: `${aw.world.boot.n} gol`, mine: aw.world.boot.clubId === cid });
  // ------------------------------------------------------------------ our players' season
  if (club) {
    const ps = club.squad.concat(club.loanedOut || []).map((id) => W.players[id]).filter((p) => p && p.stats && p.stats[Y]);
    const st = (p) => p.stats[Y];
    const best = (f, min = 0) => { let b = null; for (const p of ps) { const v = f(p); if (v > min && (!b || v > b.v)) b = { p, v }; } return b; };
    const pack = (b, fmt) => (b ? { playerId: b.p.id, name: b.p.name, pos: b.p.pos[0], value: fmt(b) } : null);
    out.team = {
      scorer: pack(best((p) => st(p).g || 0), (b) => `${b.v} gol`),
      assists: pack(best((p) => st(p).a || 0), (b) => `${b.v} asist`),
      rated: pack(best((p) => (st(p).apps >= 10 && st(p).rN ? st(p).rSum / st(p).rN / 10 : 0)), (b) => `Ortalama ${b.v.toFixed(2)}`),
      apps: pack(best((p) => st(p).apps || 0), (b) => `${b.v} maç`),
    };
  }
  // ------------------------------------------------------------------ records and the club's road
  const R = W.history && W.history.records || {};
  out.records = [];
  for (const k in R) {
    const [kind, ck] = k.split(':'); if (!REC_TR[kind]) continue;
    if (out.league && ck !== out.league.key) continue;
    if (!out.league) continue;
    const r = R[k];
    out.records.push({ k: kind, label: REC_TR[kind], value: kind === 'mostPts' ? `${r.pts} puan` : kind === 'mostGoals' ? `${r.gf} gol` : `${r.n} gol`, who: kind === 'scorer' ? playerName(W, r.playerId, r.name) : clubName(W, r.clubId), clubName: clubName(W, r.clubId), season: r.season, seasonLabel: label(r.season), fresh: r.season === Y, mine: r.clubId === cid });
  }
  out.road = club ? (club.hist || []).slice(-6).map((x) => ({ season: x.season, label: label(x.season), pos: x.pos, tier: x.tier, pts: x.pts, comp: (Object.values(W.comps).find((c) => c.key === x.compKey) || {}).name || x.compKey })) : [];
  // ------------------------------------------------------------------ squad changes: expiring contracts, retirements, youth intake
  const end = seasonEnd(Y);
  out.contracts = club ? club.squad.map((id) => W.players[id]).filter((p) => p && p.con && !p.con.loan && p.con.until <= end && p.con.role !== 'youth')
    .map((p) => ({ playerId: p.id, name: p.name, pos: p.pos[0], age: ageOf(W, p), role: ROLE_TR[p.con.role] || '', until: p.con.until, apps: (p.stats && p.stats[Y] && p.stats[Y].apps) || 0, renewing: Object.values(W.career && W.career.talks || {}).some((t) => t.pid === p.id && t.kind === 'renew' && t.status === 'open') }))
    .sort((a, b) => b.apps - a.apps) : [];
  // viewed after 30 June (the review opens on the rollover day): the players whose deals ran out have already gone
  if (club) for (const id in W.players) {
    const p = W.players[id]; const hx = (p.history || []).find((x) => x.how === 'contractEnd' && x.clubId === club.id && x.to === end);
    if (hx && !out.contracts.some((c) => c.playerId === p.id)) out.contracts.push({ playerId: p.id, name: p.name, pos: p.pos[0], age: ageOf(W, p), role: '', until: end, apps: (p.stats && p.stats[Y] && p.stats[Y].apps) || 0, renewing: false, left: true });
  }
  out.contracts.sort((a, b) => (a.left ? 1 : 0) - (b.left ? 1 : 0) || b.apps - a.apps);
  const from = `${Y + 1}-05-01`;
  const ret = (W.career && W.career.retired || []).filter((x) => x.date >= from && x.date <= end);
  out.retired = ret.filter((x) => x.clubId === cid).map((x) => ({ playerId: x.id, name: x.name }));
  const log = (W.career && W.career.seasonLog || []).filter((x) => x.season === Y).slice(-1)[0];
  out.retiredTotal = log ? log.retired : ret.length;
  out.youth = club ? (club.youthSquad || []).concat(club.squad).map((id) => W.players[id]).filter((p) => p && p.youthIntake && p.youthIntake >= `${Y}-07-01` && p.youthIntake <= end)
    .map((p) => ({ playerId: p.id, name: p.name, pos: p.pos[0], age: ageOf(W, p) })) : [];
  const is = (W.career && W.career.intakeStats || []).filter((x) => x.clubId === cid && x.season === Y).slice(-1)[0];
  out.youthGolden = !!(is && is.golden);
  // ------------------------------------------------------------------ money
  if (club && club.finance) {
    const fh = (club.finance.history || []).filter((x) => x.season === Y).slice(-1)[0];
    if (fh) {
      const top = (o) => Object.entries(o || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => ({ k, label: (LINE_TR || {})[k] || k, v: Math.round(v) }));
      out.finance = { income: Math.round(fh.totIn), spend: Math.round(fh.totOut), net: Math.round(fh.totIn - fh.totOut), balance: Math.round(fh.balance), topIn: top(fh.income), topOut: top(fh.spend) };
    }
  }
  return out;
}

const VERDICT_TEXT = {
  great: 'Yönetim kurulu sezonu beklentilerin üzerinde buldu. Başkan, yeni sezon için desteğinin tam olduğunu söyledi.',
  good: 'Yönetim kurulu hedefin tutturulmasından memnun. Yeni sezonda aynı çizginin sürmesini bekliyor.',
  neutral: 'Yönetim kurulu sezonu idare eder buldu. Yeni sezonda daha net bir ilerleme görmek istiyor.',
  bad: 'Yönetim kurulu sezondan memnun değil. Yeni sezona baskı altında başlayacaksın.',
  sacked: 'Yönetim kurulu sezon sonu değerlendirmesinde yollarınızı ayırma kararı aldı.',
};

/** Club honours for the history book: trophies by competition, player awards won at the club, seasons with a review. */
export function clubHonours(W, clubId = W.me && W.me.clubId) {
  const club = clubId != null ? W.clubs[clubId] : null; if (!club) return null;
  const trophies = Object.entries(club.trophies || {}).filter(([, ys]) => (ys || []).length).map(([k, ys]) => { const c = Object.values(W.comps).find((x) => x.key === k); return { key: k, name: c ? c.name : k, kind: c ? c.kind : 'cup', seasons: ys.slice().sort((a, b) => b - a).map(label), n: ys.length }; }).sort((a, b) => b.n - a.n);
  // individual awards won while at this club (from the season archive, so retired and sold players stay)
  const awards = [];
  for (const s of W.history && W.history.seasons || []) {
    const A = s.awards || { leagues: {}, world: {} };
    for (const lid in A.leagues) for (const k of ['player', 'topScorer', 'topAssists', 'young', 'goalkeeper', 'manager']) {
      const x = A.leagues[lid][k]; if (!x || x.clubId !== clubId) continue;
      awards.push({ season: s.season, seasonLabel: s.label || label(s.season), k, label: AWARD_LABEL[k], name: k === 'manager' ? (W.people[x.personId] || {}).name || x.name || '–' : playerName(W, x.playerId, x.name), playerId: x.playerId ?? null });
    }
    if (A.world && A.world.ballon && A.world.ballon[0] && A.world.ballon[0].clubId === clubId) awards.push({ season: s.season, seasonLabel: s.label || label(s.season), k: 'ballon', label: AWARD_LABEL.ballon, name: playerName(W, A.world.ballon[0].playerId, A.world.ballon[0].name), playerId: A.world.ballon[0].playerId });
    if (A.world && A.world.boot && A.world.boot.clubId === clubId) awards.push({ season: s.season, seasonLabel: s.label || label(s.season), k: 'boot', label: AWARD_LABEL.boot, name: playerName(W, A.world.boot.playerId, A.world.boot.name), playerId: A.world.boot.playerId });
  }
  awards.sort((a, b) => b.season - a.season);
  const seasons = (W.history && W.history.seasons || []).slice().reverse().map((s) => {
    const l = Object.values(s.leagues || {}).find((x) => x.rows.some((r) => r[0] === clubId));
    const row = l ? l.rows.findIndex((r) => r[0] === clubId) : -1;
    const myTop = club.country && W.countries[club.country] ? W.countries[club.country].leagues[0] : null;
    const topL = Object.values(s.leagues || {}).find((x) => x.compId === myTop);
    const cups = Object.values(s.cups || {}).concat(Object.values(s.continental || {})).filter((c) => { const cp = W.comps[c.compId]; return cp && cp.kind !== 'playoff' && (cp.kind === 'continental' || cp.country === club.country); })
      .map((c) => ({ name: c.name, winner: clubName(W, c.winner), winnerId: c.winner, mine: c.winner === clubId }));
    const A = s.awards && s.awards.leagues && myTop != null ? s.awards.leagues[myTop] : null;
    return { season: s.season, label: s.label || label(s.season), comp: l ? l.name : null, pos: row >= 0 ? row + 1 : null, n: l ? l.rows.length : null, pts: row >= 0 ? l.rows[row][7] : null,
      move: (s.moves || []).find(([c]) => c === clubId)?.[1] || 0, champion: topL ? { clubId: topL.champion, name: clubName(W, topL.champion), comp: topL.name } : null, cups,
      player: A && A.player ? { name: playerName(W, A.player.playerId, A.player.name), clubName: clubName(W, A.player.clubId) } : null,
      scorer: A && A.topScorer ? { name: playerName(W, A.topScorer.playerId, A.topScorer.name), n: A.topScorer.n, clubName: clubName(W, A.topScorer.clubId) } : null,
      reviewed: !!(W.ui && W.ui.reviews && W.ui.reviews[s.season]) };
  });
  const R = W.history && W.history.records || {};
  const leagueKeys = new Set(W.countries[club.country] ? W.countries[club.country].leagues.map((id) => W.comps[id] && W.comps[id].key) : []);
  const records = Object.entries(R).filter(([k]) => { const [kind, ck] = k.split(':'); return REC_TR[kind] && leagueKeys.has(ck); }).map(([k, r]) => {
    const [kind, ck] = k.split(':'); const comp = Object.values(W.comps).find((c) => c.key === ck);
    return { label: REC_TR[kind], comp: comp ? comp.name : ck, value: kind === 'mostPts' ? `${r.pts} puan` : kind === 'mostGoals' ? `${r.gf} gol` : `${r.n} gol`, who: kind === 'scorer' ? playerName(W, r.playerId, r.name) : clubName(W, r.clubId), seasonLabel: label(r.season), mine: r.clubId === clubId };
  });
  return { clubId, clubName: club.name, trophies, awards, seasons, records };
}

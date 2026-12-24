// Menajer 26 — board: expectations, confidence, budgets, meetings, objectives, ultimatums and sacking (T4).
// Same rules for the user and for AI managers; patience comes from the country culture table.
import { eur } from './util.js';
import { clamp, money, seasonOf, avg } from './util.js';
import { patienceOf, clubWealth } from './config.js';
import { teamLevel } from './valuation.js';
import { init as initFinance, wageBill, staffBill, summary as finSummary, forecast } from './finance.js';
import { mail, news } from './events.js';
import { newsText, ek, VALS } from './text.js';

export const EXPECT_TR = { title: 'Şampiyonluk', top3: 'İlk üç', europe: 'Avrupa kupası', topHalf: 'Ligin ilk yarısı', midTable: 'Orta sıralar', avoidRel: 'Ligde kalmak', promotion: 'Şampiyon olup çıkmak', playoff: 'Play-off', promoChallenge: 'Üst sıralar' };
/** English words for the same targets ("Ligin ilk yarısı" is the top half of the table, not a match half). */
export const EXPECT_EN = { title: 'win the title', top3: 'a top-three finish', europe: 'European qualification', topHalf: 'a top-half finish', midTable: 'mid-table', avoidRel: 'avoiding relegation', promotion: 'the title and promotion', playoff: 'a play-off place', promoChallenge: 'a place near the top' };
// stored news values (the hired manager's target) switch language with the career (text.js relang)
for (const k in EXPECT_TR) VALS.push([EXPECT_TR[k].toLocaleLowerCase('tr'), EXPECT_EN[k]]);

export function leagueTeams(W, compId) {
  const comp = W.comps && W.comps[compId];
  return comp && comp.teams && comp.teams.length ? comp.teams.slice() : Object.keys(W.clubs).filter((k) => W.clubs[k].compId === compId).map(Number);
}
/** Pre-season strength rank in league (0 = strongest): squad level 70%, reputation 30%. */
export function strengthRanks(W, compId) {
  const ids = leagueTeams(W, compId);
  const sc = ids.map((id) => ({ id, s: teamLevel(W, id) + (W.clubs[id].rep || 50) * 0.35 }));
  sc.sort((a, b) => b.s - a.s);
  const out = {}; sc.forEach((x, i) => { out[x.id] = i; });
  return out;
}
/** Set the season expectation for a club from its predicted rank. */
export function setExpectation(W, clubId, ranks = null) {
  const club = W.clubs[clubId];
  const comp = W.comps && W.comps[club.compId];
  const tier = comp ? comp.tier || 1 : 1;
  ranks = ranks || strengthRanks(W, club.compId);
  const n = leagueTeams(W, club.compId).length;
  const r = ranks[clubId] ?? Math.floor(n / 2);
  let k, pos;
  if (tier === 1) {
    if (r === 0) { k = 'title'; pos = 1; } else if (r <= 2) { k = 'top3'; pos = 3; } else if (r <= 4) { k = 'europe'; pos = 5; }
    else if (r < n * 0.5) { k = 'topHalf'; pos = Math.ceil(n / 2); } else if (r < n - 4) { k = 'midTable'; pos = n - 4; } else { k = 'avoidRel'; pos = n - 3; }
  } else {
    if (r <= 1) { k = 'promotion'; pos = 2; } else if (r <= 5) { k = 'playoff'; pos = 6; } else if (r < n * 0.5) { k = 'promoChallenge'; pos = Math.ceil(n / 2); }
    else if (r < n - 4) { k = 'midTable'; pos = n - 4; } else { k = 'avoidRel'; pos = n - 3; }
  }
  const b = ensure(W, club);
  b.expectation = { k, pos, rank: r + 1, n, text: EXPECT_TR[k] };
  b.vision = visionFor(W, club);
  return b.expectation;
}
function visionFor(W, club) {
  const v = [];
  const f = club.finance;
  if (f && f.model && wageBill(W, club.id) * 52 > f.model.revenue * 0.7) v.push({ k: 'wages', text: 'Maaş yükünü gelirin %70\'inin altına indirmek', target: 0.7 });
  if ((club.facilities?.youth || 10) >= 13) v.push({ k: 'youth', text: 'Altyapıdan gelen gençlere süre vermek (sezonda toplam 1500+ dakika)', target: 1500 });
  if ((club.rep || 50) >= 60) v.push({ k: 'cup', text: 'Kupada en az çeyrek final', target: 'qf' });
  return v.slice(0, 2);
}
export function ensure(W, club) {
  club.board = club.board || {};
  const b = club.board;
  if (b.confidence == null) b.confidence = 60;
  b.hist = b.hist || [];
  return b;
}

/** Expected points for a match from levels (used by board & fans). */
export function expectedPoints(W, clubId, oppId, home) {
  const d = teamLevel(W, clubId) - teamLevel(W, oppId) + (home ? 4 : -4);
  const pw = 1 / (1 + Math.exp(-d / 9)) * 0.75 + 0.02;
  const pd = 0.27 - Math.abs(d) * 0.003;
  return 3 * clamp(pw, 0.05, 0.85) + clamp(pd, 0.12, 0.3);
}

/**
 * After a league/cup match. result: {gf, ga, home, oppId, derby, cup, knockedOut}
 * Updates board confidence and fan mood; may trigger an AI or user sacking check.
 */
export function afterMatch(W, ctx, clubId, r) {
  const club = W.clubs[clubId]; const b = ensure(W, club);
  const pts = r.gf > r.ga ? 3 : r.gf === r.ga ? 1 : 0;
  const E = expectedPoints(W, clubId, r.oppId, r.home);
  let k = r.derby ? 3.6 : 2.5;
  if (r.cup) k *= 0.6;
  b.confidence = clamp(b.confidence + (pts - E) * k, 0, 100);
  if (r.cup && r.knockedOut) { const lower = (W.clubs[r.oppId]?.rep || 50) < (club.rep || 50) - 12; b.confidence = clamp(b.confidence - (lower ? 5 : 1.5), 0, 100); if (lower) b.cupShocks = (b.cupShocks || 0) + 1; }
  // fans
  club.fans = club.fans || { mood: 60, base: 60 };
  club.fans.mood = clamp(club.fans.mood + (pts - E) * (r.derby ? 6 : 3) + (r.gf - r.ga >= 3 ? 2 : 0), 0, 100);
  b.played = (b.played || 0) + 1;
  b.form = ((b.form || '') + (pts === 3 ? 'G' : pts === 1 ? 'B' : 'M')).slice(-6);
  trail(W, club, { r: pts === 3 ? 'G' : pts === 1 ? 'B' : 'M', o: r.oppId, s: `${r.gf}-${r.ga}`, c: r.cup ? 1 : 0 });
  return checkSack(W, ctx, clubId, 'match');
}

/**
 * Confidence trail of the user's club (Kulüp screen trend): one point after each match ({r, o, s, c}) and one per monthly
 * review (k:'m'); at most 60 points; other clubs keep none.
 */
function trail(W, club, x) {
  const b = club.board;
  if (!(W.me && W.me.clubId != null && W.me.clubId === club.id)) { if (b.trail) delete b.trail; return; }
  (b.trail = b.trail || []).push({ d: W.date, v: Math.round(b.confidence * 10) / 10, ...x });
  if (b.trail.length > 60) b.trail.splice(0, b.trail.length - 60);
}
/** Monthly drift: table position vs target, finances, fans. Board confidence regresses slowly toward 55 (memory fades). */
export function monthly(W, ctx, positions = {}) {
  for (const cid in W.clubs) {
    const club = W.clubs[cid]; const b = ensure(W, club);
    const pos = positions[cid];
    if (pos && b.expectation && (b.played || 0) >= 6) {
      const n = b.expectation.n;
      b.confidence += clamp((b.expectation.pos - pos) / n * 10, -4, 4);
    }
    const f = club.finance;
    if (f && f.model) {
      if (f.balance < -0.15 * f.model.revenue) b.confidence -= 2;
      if (f.loan && f.loan.principal > 0.6 * f.model.revenue) b.confidence -= 1; // a heavy loan weighs on the board
      if (f.wageBudget && wageBill(W, +cid) > f.wageBudget * 1.1) b.confidence -= 1.5;
    }
    b.confidence += (55 - b.confidence) * 0.03;
    b.confidence = clamp(b.confidence, 0, 100);
    if (club.fans) club.fans.mood = clamp(club.fans.mood + (60 - club.fans.mood) * 0.08 /* drift to neutral; fans.base is an attendance figure, not a mood */, 0, 100);
    // on course in the table (within one place of the target, out of the drop zone): the board does not panic
    const onCourse = onCourseAt(W, club, pos);
    if (onCourse && b.confidence < 45) b.confidence += (45 - b.confidence) * 0.15;
    const user = (W.me && W.me.clubId != null && W.me.clubId === +cid);
    if (user && !onCourse && b.confidence < threshold(W, club) + 12 && !b.ultimatum && (b.played || 0) >= 6) {
      b.ultimatum = { since: W.date, matches: 6, playedAt: b.played || 0 };
      mail(W, ctx, { from: 'Yönetim kurulu', subject: 'Yönetimden uyarı', body: `Sonuçlar beklentimizin (${b.expectation ? b.expectation.text.toLowerCase() : 'hedef'}) altında. Önümüzdeki 6 maçta toparlanma görmek istiyoruz.`, kind: 'board' });
      news(W, ctx, Object.assign({ kind: 'board', clubIds: [+cid], importance: 2 }, newsText('news.board.ultimatum', { kulup: club.name, hoca: W.people[W.me.personId]?.name || 'Teknik direktör' }, `${club.name} yönetiminden ültimatom`)));
    }
    if (b.ultimatum && b.confidence > threshold(W, club) + 20) b.ultimatum = null;
    if (user || b.trail) trail(W, club, { k: 'm' });
  }
}
/** Sack threshold from chairman patience (TR ≈ 21, DE ≈ 18). Big clubs are less patient. */
export function threshold(W, club) {
  return 31 - patienceOf(W, club) * 10 + ((club.rep || 50) - 60) * 0.1;
}
/** League position from the latest table (T1 setTable rows, else the comp table); null when unknown. */
export function tablePos(W, club) {
  const rows = W.career && W.career.lastTable && W.career.lastTable[club.compId];
  if (rows) { const r = rows.find((x) => x.id === club.id); if (r) return r.pos; }
  const t = W.comps && W.comps[club.compId] && W.comps[club.compId].table;
  if (t && t.length) { const r = t.find((x) => x.clubId === club.id); if (r) return r.pos; }
  return null;
}
/** League rounds still to play from the latest T1 table (played count p); Infinity when unknown. */
export function roundsLeft(W, club) {
  const rows = W.career && W.career.lastTable && W.career.lastTable[club.compId];
  const r = rows && rows.find((x) => x.id === club.id);
  const comp = W.comps && W.comps[club.compId];
  if (!r || r.p == null || !comp || !comp.teams || comp.teams.length < 2) return Infinity;
  return (comp.teams.length - 1) * ((comp.format && comp.format.rr) || 2) - r.p;
}
/** In the relegation places (relegation + play-off spot) of the club's league. */
export function inDropZone(W, club, pos) {
  if (pos == null) return false;
  const comp = W.comps && W.comps[club.compId];
  const n = comp && comp.teams ? comp.teams.length : 20;
  const drop = comp && comp.places ? (comp.places.relegate || 0) + (comp.places.relegatePlayoff ? 1 : 0) : 3;
  return drop > 0 && pos > n - drop;
}
/**
 * Fair-board rule: a club within one place of its expected finish and outside the relegation places is on course.
 * Such a manager is not warned or sacked mid-season (user and AI alike); at season end only other failures count.
 */
export function onCourseAt(W, club, pos) {
  const e = club.board && club.board.expectation;
  if (pos == null || !e || inDropZone(W, club, pos)) return false;
  return pos <= e.pos + 1;
}
/**
 * Season-end failures beyond the table (each counts 1): heavy financial losses, promises broken this season,
 * a cup exit to a clearly smaller club, and a second season in a row ending with the board near its limit.
 */
export function seasonFailures(W, club) {
  const b = ensure(W, club); const out = [];
  const f = club.finance;
  if (f && f.model) {
    const R = f.model.revenue || 1;
    const sum = (o) => Object.entries(o || {}).reduce((s, [k, v]) => s + (k === 'loans' ? 0 : v || 0), 0);
    const net = sum(f.income) - sum(f.spend);
    if (f.balance < -0.2 * R || net < -0.2 * R) out.push('finance');
  }
  const since = (+W.date.slice(0, 4) - (+W.date.slice(5, 7) >= 7 ? 0 : 1)) + '-07-01';
  const broken = (W.career.promises || []).filter((x) => x.clubId === club.id && x.status === 'broken' && (x.resolved || '') >= since).length;
  if (broken >= 2) out.push('promises');
  if ((b.cupShocks || 0) >= 1) out.push('cup');
  const prev = b.hist.filter((h) => h.season != null).at(-1);
  if (prev && prev.conf < threshold(W, club) + 10) out.push('twoSeasons');
  return out;
}
/**
 * Sacking check. Never in the first 5 league matches or the final 2 rounds (unless relegation looms).
 * Probability rises the further confidence is below the threshold.
 */
export function checkSack(W, ctx, clubId, when = 'match') {
  const club = W.clubs[clubId]; const b = ensure(W, club);
  if (club.managerId == null) return false;
  if ((b.played || 0) < 5 && when === 'match') return false;
  if (b.protectedUntil && b.protectedUntil > W.date) return false;
  // the board's warning promised the user six matches to recover (mail "Önümüzdeki 6 maçta…"): keep that word
  if (when === 'match' && b.ultimatum && W.me && W.me.clubId === clubId) {
    if (b.ultimatum.playedAt == null) b.ultimatum.playedAt = b.played || 0; // older saves: the grace starts now
    if ((b.played || 0) - b.ultimatum.playedAt < (b.ultimatum.matches || 6)) return false;
  }
  const pos = tablePos(W, club);
  if (onCourseAt(W, club, pos)) return false;
  // the last two league rounds: the board waits for its season review, unless relegation looms
  if (when === 'match' && roundsLeft(W, club) <= 2 && !inDropZone(W, club, pos)) return false;
  const th = threshold(W, club);
  // a terrible run (5 defeats in the last 6) can end it even above the line, more so at impatient clubs
  const losses = ((b.form || '').match(/M/g) || []).length;
  if (b.confidence >= th) {
    if (when === 'match' && losses >= 5 && b.confidence < th + 12 && ctx.rng() < 0.1 + (1 - patienceOf(W, club)) * 0.35) { sack(W, ctx, clubId, when); return true; }
    return false;
  }
  const p = clamp(0.15 + (th - b.confidence) / th * 0.7, 0, 0.9);
  if (ctx.rng() < p) { sack(W, ctx, clubId, when); return true; }
  return false;
}
/** Remove the manager. The jobs module opens the vacancy. */
export function sack(W, ctx, clubId, reason = 'match') {
  const club = W.clubs[clubId]; const mid = club.managerId;
  const user = W.me && W.me.personId === mid;
  const m = W.people[mid];
  const hoca = m ? m.name : 'Teknik direktör';
  // compensation: 30% of remaining contract
  if (m && m.contract && m.contract.until > W.date && club.finance) {
    const weeks = (new Date(m.contract.until) - new Date(W.date)) / 6048e5;
    const comp = Math.round(m.contract.wage * weeks * 0.3);
    club.finance.balance -= comp; club.finance.spend.other = (club.finance.spend.other || 0) + comp;
  }
  if (m) { (m.history = m.history || []).push({ clubId, from: m.since || null, to: W.date, left: 'sacked' }); m.clubId = null; m.contract = null; m.sackedAt = W.date; }
  club.managerId = null; club.vacantSince = W.date;
  const b = ensure(W, club); b.ultimatum = null; b.hist.push({ d: W.date, ev: 'sacked', mid });
  W.career.sackings = W.career.sackings || [];
  W.career.sackings.push({ date: W.date, season: seasonOf(W.date), clubId, compId: club.compId, managerId: mid, user, reason, conf: Math.round(b.confidence) });
  news(W, ctx, Object.assign({ kind: 'job', clubIds: [clubId], importance: user ? 3 : (club.rep >= 70 ? 2 : 1) }, newsText('news.board.sacked', { kulup: club.name, hoca, baskan: W.people[club.chairmanId]?.name || 'Başkan' }, `${club.name} ${hoca} ile yollarını ayırdı`)));
  if (user) {
    W.me.clubId = null; W.me.unemployedSince = W.date; W.me.sackedFrom = (W.me.sackedFrom || []).concat([clubId]);
    mail(W, ctx, { from: 'Yönetim kurulu', subject: 'Görevinize son verildi', body: `${club.name} yönetimi, sonuçların beklentinin altında kalması nedeniyle görevinize son verdi. İş piyasasından yeni bir kulüp arayabilirsiniz.`, kind: 'sackedUser' });
  }
  ctx.emit && ctx.emit({ type: 'sacked', clubId, managerId: mid, user, date: W.date });
}

/** Season-end review (before the new season): final position vs expectation, promotion/relegation, objectives. */
export function seasonReview(W, ctx, finals = {}) {
  for (const cid in W.clubs) {
    const club = W.clubs[cid]; const b = ensure(W, club);
    const fin = finals[cid]; if (!fin || !b.expectation) continue;
    const e = b.expectation;
    const near = !fin.relegated && fin.pos <= e.pos + 1;
    const fails = near && club.managerId != null ? seasonFailures(W, club) : [];
    let d = clamp((e.pos - fin.pos) / e.n * 40, -25, 25);
    if (near) d = Math.max(d, 0);
    if (fin.champion) d += 15;
    if (fin.relegated) d -= 35;
    if (fin.promoted) d += 25;
    for (const v of b.vision || []) { const ok = visionMet(W, club, v, fin); d += ok ? 4 : -3; v.met = ok; }
    b.confidence = clamp(b.confidence + d, 0, 100);
    const low = b.confidence < threshold(W, club) + 10;
    // the season was close enough: unless the job is lost below, the new season starts with a supportive board
    // (above the panel's "Yönetim tedirgin" band, threshold + 20), never with the worry of the old one
    const fresh = Math.max(50, threshold(W, club) + 22);
    if (near && b.confidence < fresh) b.confidence = fresh;
    if (near) b.ultimatum = null; // a warning from a season that ended on course does not carry into the next one
    b.hist.push({ season: seasonOf(W.date) - (+W.date.slice(5, 7) >= 7 ? 1 : 0) /* runs before 30 June: the season that is ending */, pos: fin.pos, exp: e.k, conf: Math.round(b.confidence) });
    if (b.hist.length > 30) b.hist.shift();
    b.played = 0;
    b.cupShocks = 0;
    // a near miss only costs the job together with at least two other failures; a real miss as before
    if (club.managerId != null && (near ? low && fails.length >= 2 : low) && ctx.rng() < 0.75) sack(W, ctx, +cid, 'season');
  }
}
function visionMet(W, club, v, fin) {
  if (v.k === 'wages') return wageBill(W, club.id) * 52 <= club.finance.model.revenue * v.target;
  if (v.k === 'youth') return (fin.youthMins || 0) >= v.target;
  if (v.k === 'cup') return !!fin.cupQF;
  return true;
}

/**
 * Season budgets from projected revenue (never from wages):
 *   wageBudget (weekly) = revenue · wageRatio / 52     wageRatio 0.55..0.70 by ambition and finances
 *   transferBudget       = max(0, 0.5·projected surplus + 0.35·positive balance) · ambition, debt cuts it
 */
export function setBudgets(W, ctx, clubId, opts = {}) {
  const club = W.clubs[clubId]; const f = initFinance(W, club); const b = ensure(W, club);
  const R = f.model.revenue;
  const amb = clamp(0.85 + ((club.rep || 50) - 50) / 200 + (b.confidence - 55) / 300, 0.7, 1.25);
  const owed = f.balance - 0.3 * ((f.loan && f.loan.principal) || 0); // a long-term loan counts at 30% (it is spread over years)
  const debtF = owed < 0 ? clamp(1 + owed / (0.3 * R), 0, 1) : 1;
  const ratio = clamp(0.58 + (amb - 1) * 0.2 - (f.balance < 0 ? 0.05 : 0), 0.5, 0.7);
  const fc = forecast(W, clubId);
  const wb = wageBill(W, clubId), sb = staffBill(W, clubId);
  // Headroom above the current bill so a new signing is possible without a budget shift:
  // 4% for a stretched club, up to ~12% for a solvent one with cash; none when the debt is heavy.
  const head = debtF < 0.5 ? 0 : clamp(0.04 + (debtF - 0.5) * 0.08 + (f.balance > 0.1 * R ? 0.03 : 0) + (amb - 1) * 0.05, 0.03, 0.12);
  f.wageBudget = money(Math.max(R * ratio / 52, wb * (1 + head)));
  const surplus = fc.income - (wb + sb) * 52 - (fc.costs - (wb + sb) * 52);
  f.transferBudget = money(Math.max(0, (0.5 * Math.max(0, surplus) + 0.35 * Math.max(0, f.balance)) * amb * debtF + (opts.newManager ? R * 0.03 : 0)));
  f.salesShare = clamp(0.5 + (debtF - 0.5) * 0.4, 0.3, 0.8); // share of sales returned to transfer budget
  b.budgetSet = W.date;
  if ((W.me && W.me.clubId != null && W.me.clubId === clubId) && !opts.silent) {
    mail(W, ctx, { from: 'Yönetim kurulu', subject: 'Sezon bütçesi belirlendi', body: `Transfer bütçesi: ${fmt(f.transferBudget)}. Haftalık maaş bütçesi: ${fmt(f.wageBudget)} (şu anki maaş yükü ${fmt(wb)}). Satışlardan gelen paranın ${ek(`%${Math.round(f.salesShare * 100)}`, 'sı')} transfer bütçesine eklenecek.`, kind: 'board', stop: false, important: true });
  }
  return { transferBudget: f.transferBudget, wageBudget: f.wageBudget };
}
const fmt = (v) => eur(v);

/** Budget shift (user): move transfer money into weekly wages or back. 1 € weekly wage ≡ 78 € of transfer budget (1.5 seasons). */
export const SHIFT_RATE = 78;
export function shiftBudget(W, clubId, toWagesWeekly) {
  const f = W.clubs[clubId].finance;
  if (toWagesWeekly > 0) {
    const cost = toWagesWeekly * SHIFT_RATE;
    if (cost > f.transferBudget) return { ok: false, msg: 'Transfer bütçesi bu kaydırma için yetersiz.' };
    f.transferBudget -= cost; f.wageBudget += toWagesWeekly;
  } else {
    const w = -toWagesWeekly;
    const room = f.wageBudget - wageBill(W, clubId);
    if (w > room) return { ok: false, msg: 'Kullanılmayan maaş bütçesi bu kadar değil.' };
    f.wageBudget -= w; f.transferBudget += w * SHIFT_RATE;
  }
  return { ok: true, transferBudget: f.transferBudget, wageBudget: f.wageBudget };
}

/**
 * Board meeting (user). Requests: 'transfer' | 'wage' | 'facility:train|youth|recruit' | 'staff' | 'stadium'.
 * Cooldown 60 days. Success depends on confidence, finances and the request size. Asking too often costs confidence.
 */
export function meeting(W, ctx, clubId, request) {
  const club = W.clubs[clubId]; const b = ensure(W, club); const f = initFinance(W, club);
  if (b.lastMeeting && (new Date(W.date) - new Date(b.lastMeeting)) / 864e5 < 60) { b.confidence = clamp(b.confidence - 2, 0, 100); return { ok: false, msg: 'Başkan: "Daha geçen ay konuştuk hocam. Sonuçlara odaklanalım."' }; }
  b.lastMeeting = W.date;
  const rich = f.balance > 0.1 * f.model.revenue;
  const p = clamp((b.confidence - 40) / 50 + (rich ? 0.2 : -0.25), 0.02, 0.95);
  const yes = ctx.rng() < p;
  let msg = '';
  if (request === 'transfer') {
    if (yes) { const add = money(Math.max(f.model.revenue * 0.04, f.transferBudget * 0.25)); f.transferBudget += add; msg = `Yönetim transfer bütçesine ${fmt(add)} ekledi.`; } else msg = 'Yönetim şu an ek transfer bütçesi veremeyeceğini söyledi.';
  } else if (request === 'wage') {
    if (yes) { const add = money(f.wageBudget * 0.08); f.wageBudget += add; msg = `Haftalık maaş bütçesi ${fmt(add)} artırıldı.`; } else msg = 'Yönetim maaş bütçesini artırmayı reddetti.';
  } else if (request && request.startsWith('facility:')) {
    const k = request.split(':')[1]; const fac = (club.facilities = club.facilities || { train: 10, youth: 10, recruit: 10 });
    const cost = money(Math.pow(fac[k] || 10, 2) * 60000 * Math.sqrt(clubWealth(W, club)));
    if (yes && f.balance > cost && (fac[k] || 10) < 20) { f.balance -= cost; f.spend.facilities += cost; fac[k] = (fac[k] || 10) + 1; msg = `Yönetim ${k === 'train' ? 'antrenman tesislerini' : k === 'youth' ? 'altyapı tesislerini' : 'gözlem ağını'} geliştirmeyi onayladı (${fmt(cost)}).`; }
    else msg = `Yönetim tesis yatırımını (${fmt(cost)}) şimdilik uygun görmüyor.`;
  } else if (request === 'staff') {
    if (yes) { b.staffBonus = (b.staffBonus || 0) + 1; msg = 'Yönetim bir ek antrenör kadrosunu onayladı.'; } else msg = 'Yönetim teknik ekibin yeterli olduğunu düşünüyor.';
  } else return { ok: false, msg: 'Bilinmeyen talep.' };
  b.hist.push({ d: W.date, ev: 'meeting', request, yes });
  return { ok: yes, msg };
}

/** Selector for UI: board panel. */
export function panel(W, clubId) {
  const club = W.clubs[clubId]; const b = ensure(W, club);
  const conf = Math.round(b.confidence);
  const th = threshold(W, club);
  return {
    confidence: conf, meter: Math.round(conf / 10), expectation: b.expectation, vision: b.vision || [], ultimatum: b.ultimatum || null,
    patienceText: conf < th + 5 ? 'Başkanın sabrı tükenmek üzere' : conf < th + 20 ? 'Yönetim tedirgin' : conf > 75 ? 'Yönetim çok memnun' : 'Yönetim destekliyor',
    fans: club.fans ? Math.round(club.fans.mood) : 60, finance: finSummary(W, clubId), form: b.form || '',
  };
}
export const avgConfidence = (W) => avg(Object.values(W.clubs), (c) => c.board?.confidence ?? 60);

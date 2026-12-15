// Menajer 26 — manager job market: vacancies, candidates, applications, approaches, interviews, offers, reputation (T4).
// Balance rule (owner): rise gradually. A club only considers managers whose reputation reaches its need
// (need = 0.9·club rep − 8, −4 below the top flight) and whose licence allows the club's level. Reputation itself
// moves toward the level of the club you manage plus over-performance, so a second-tier manager cannot jump to elite.
import { eurWk } from './util.js';
import { clamp, gauss, pick, addDays, daysBetween, seasonOf, seasonEnd, money, ageAt, newEntityId } from './util.js';
import { LICENCES, repText, clubWealth } from './config.js';
import { teamLevel } from './valuation.js';
import { mail, news } from './events.js';
import { newsText } from './text.js';
import { setExpectation, setBudgets, ensure as ensureBoard } from './board.js';
import { nameFor } from './playergen.js';

export const STYLES = ['possession', 'pressing', 'counter', 'direct', 'balanced', 'wing'];
export const STYLE_TR = { possession: 'Topa sahip olma', pressing: 'Önde baskı', counter: 'Kontra atak', direct: 'Direkt oyun', balanced: 'Dengeli', wing: 'Kanat oyunu' };

export const tierOf = (W, club) => (W.comps && W.comps[club.compId] ? W.comps[club.compId].tier || 1 : 1);
/** Minimum manager reputation a club considers. */
export const needRep = (W, club) => clamp(Math.round((club.rep || 50) * 0.9 - 8 - (tierOf(W, club) >= 2 ? 4 : 0)), 0, 95);
export const licenceOf = (W, person) => LICENCES.find((l) => l.k === (person.licence || 'none')) || LICENCES[0];

/** Generate an AI manager person. */
export function genManager(W, rng, rep, nat = 'TR', nameFn = null) {
  const id = newEntityId(W);
  const age = clamp(Math.round(38 + rep / 6 + gauss(rng) * 7), 30, 72);
  const sat = { tactical: clamp(Math.round(rep / 6 + 3 + gauss(rng) * 2), 1, 20), manMgmt: clamp(Math.round(rep / 7 + 4 + gauss(rng) * 2.5), 1, 20), motivation: clamp(Math.round(rep / 7 + 4 + gauss(rng) * 2.5), 1, 20), youth: clamp(Math.round(10 + gauss(rng) * 3.5), 1, 20), discipline: clamp(Math.round(10 + gauss(rng) * 3.5), 1, 20), negotiation: clamp(Math.round(9 + gauss(rng) * 3), 1, 20) };
  const p = { id, name: (nameFn || nameFor)(nat, rng), born: `${seasonOf(W.date) - age}-0${1 + Math.floor(rng() * 9)}-1${Math.floor(rng() * 9)}`, nat, role: 'manager', rep: clamp(Math.round(rep), 1, 99), clubId: null, contract: null, history: [], style: pick(rng, STYLES), sat, licence: rep >= 45 ? 'pro' : rep >= 30 ? 'a' : 'b', achievements: { titles: 0, promotions: 0, cups: 0, seasons: 0 } };
  W.people[id] = p;
  return p;
}
export function managerWage(W, club, rep) {
  const R = club.finance?.model?.revenue || 2e7 * clubWealth(W, club);
  return money(Math.max(500, R * 0.012 / 52 * (0.7 + rep / 100)));
}
/** Appoint a manager (AI or user). */
export function appoint(W, ctx, clubId, personId, terms = {}) {
  const club = W.clubs[clubId]; const m = W.people[personId];
  if (m.clubId != null && m.clubId !== clubId) {
    const old = W.clubs[m.clubId];
    if (old) { old.managerId = null; old.vacantSince = W.date; openVacancy(W, ctx, old.id, 'poached'); }
    (m.history = m.history || []).push({ clubId: m.clubId, from: m.since, to: W.date, left: 'left' });
  }
  if (club.managerId != null && club.managerId !== personId) { const prev = W.people[club.managerId]; if (prev) { prev.clubId = null; prev.contract = null; } }
  club.managerId = personId; club.vacantSince = null;
  m.clubId = clubId; m.since = W.date;
  const years = terms.years || 2;
  m.contract = { wage: terms.wage || managerWage(W, club, m.rep), until: seasonEnd(seasonOf(W.date) + years - 1) };
  const b = ensureBoard(W, club);
  b.confidence = 60 + clamp((m.rep - needRep(W, club)) / 2, -5, 10);
  b.protectedUntil = addDays(W.date, 45); b.ultimatum = null; b.played = 0;
  setExpectation(W, clubId);
  delete (W.career.vacancies || {})[clubId];
  const user = W.me && W.me.personId === personId;
  if (user) {
    W.me.clubId = clubId; W.me.unemployedSince = null;
    setBudgets(W, ctx, clubId, { newManager: true });
  }
  news(W, ctx, Object.assign({ kind: 'job', clubIds: [clubId], importance: user ? 3 : club.rep >= 70 ? 2 : 1 }, newsText('news.manager.hired', { kulup: club.name, hoca: m.name, baskan: W.people[club.chairmanId]?.name || 'Kulüp başkanı', hedef: (b.expectation?.text || 'başarı').toLowerCase() }, `${club.name} ${m.name} ile anlaştı`)));
  (W.career.appointments = W.career.appointments || []).push({ date: W.date, clubId, personId, user, rep: m.rep, need: needRep(W, club) });
  return { ok: true };
}

/** Vacancy lifecycle */
export function openVacancy(W, ctx, clubId, reason = 'sacked') {
  W.career.vacancies = W.career.vacancies || {};
  if (W.career.vacancies[clubId]) return W.career.vacancies[clubId];
  const club = W.clubs[clubId];
  const v = { clubId, since: W.date, reason, decideOn: addDays(W.date, 6 + Math.floor(ctx.rng() * 14)), applicants: [], approached: false, need: needRep(W, club) };
  W.career.vacancies[clubId] = v;
  if (W.me && W.me.clubId !== clubId && club.rep >= 25) {
    const t = newsText('news.jobs.vacancy', { kulup: club.name }, `${club.name} teknik direktör arıyor`);
    news(W, ctx, { kind: 'jobVacancy', title: t.title, body: (t.body ? t.body + ' ' : '') + `Kulüp en az "${repText(v.need).toLowerCase()}" düzeyde bir itibar arıyor.`, clubIds: [clubId], importance: club.rep >= 70 ? 2 : 1 });
  }
  return v;
}

/**
 * Candidate score for a vacancy (higher is better). Hard filters return -Infinity.
 * rep fit (capped), recent achievements, style fit, nationality, licence, sacked-from history.
 */
export function candidateScore(W, club, m, rng = null, isUser = false) {
  const need = needRep(W, club);
  if (m.rep < need - (isUser ? 3 : 6)) return -Infinity;
  if (licenceOf(W, m).maxClubRep < (club.rep || 50)) return -Infinity;
  if (isUser && (W.me.sackedFrom || []).includes(club.id)) return -Infinity;
  if (m.sackedAt && daysBetween(m.sackedAt, W.date) < 20) return -Infinity;
  const a = m.achievements || {};
  let s = clamp((m.rep - need) / 8, -0.8, 2) + (a.recentScore || 0) * 0.25 + (m.nat === club.country ? 0.3 : 0);
  if (club.styleWanted && club.styleWanted === m.style) s += 0.35;
  if (m.clubId != null) { const cur = W.clubs[m.clubId]; if (!cur || cur.rep >= club.rep - 3) return -Infinity; s -= 0.25; }
  if (rng) s += gauss(rng) * 0.35;
  return s;
}
/** User's chance label for the vacancies list. */
export function userChance(W, clubId) {
  const club = W.clubs[clubId]; const me = W.people[W.me.personId];
  const s = candidateScore(W, club, me, null, true);
  if (s === -Infinity) return { k: 'none', text: me.rep < needRep(W, club) - 3 ? 'İtibarınız yetersiz' : licenceOf(W, me).maxClubRep < club.rep ? 'Lisansınız yetersiz' : 'Şansınız yok' };
  return s > 0.9 ? { k: 'high', text: 'Yüksek' } : s > 0.2 ? { k: 'mid', text: 'Orta' } : { k: 'low', text: 'Düşük' };
}

export function vacancies(W) {
  return Object.values(W.career.vacancies || {}).map((v) => ({ ...v, club: W.clubs[v.clubId]?.name, rep: W.clubs[v.clubId]?.rep, chance: W.me && W.me.personId != null ? userChance(W, v.clubId) : null, applied: v.applicants.includes('me') })).sort((a, b) => b.rep - a.rep);
}

/** User applies for a vacancy. */
export function apply(W, ctx, clubId) {
  const v = (W.career.vacancies || {})[clubId];
  if (!v) return { ok: false, msg: 'Bu kulüpte açık pozisyon yok.' };
  if (v.applicants.includes('me')) return { ok: false, msg: 'Zaten başvurdunuz.' };
  if (W.me.clubId === clubId) return { ok: false, msg: 'Zaten bu kulüptesiniz.' };
  v.applicants.push('me');
  return { ok: true, msg: `${W.clubs[clubId].name} yönetimine başvurunuz iletildi. Karar ${v.decideOn} civarında açıklanacak.` };
}

/** Daily: decide vacancies, approach the user, expire offers. */
export function daily(W, ctx) {
  const rng = ctx.rng;
  W.career.vacancies = W.career.vacancies || {};
  // any club without manager gets a vacancy record
  for (const cid in W.clubs) if (W.clubs[cid].managerId == null && !W.career.vacancies[cid] && !(W.me && W.me.clubId != null && W.me.clubId === +cid)) openVacancy(W, ctx, +cid);
  const me = W.me && W.me.personId != null ? W.people[W.me.personId] : null;
  for (const cid in W.career.vacancies) {
    const v = W.career.vacancies[cid]; const club = W.clubs[cid];
    if (!club || club.managerId != null) { delete W.career.vacancies[cid]; continue; }
    // approach the user (FM-like: clubs come to you when your profile fits)
    if (me && !v.approached && W.me.clubId !== +cid && daysBetween(v.since, W.date) >= 2) {
      v.approached = true;
      const s = candidateScore(W, club, me, rng, true);
      const cur = W.me.clubId != null ? W.clubs[W.me.clubId] : null;
      const step = cur ? club.rep >= cur.rep + 4 : true;
      if (s > 0.4 && step && rng() < 0.55) offerToUser(W, ctx, +cid, 'approach');
    }
    if (!v.listed && daysBetween(v.since, W.date) >= 3 && club.rep >= 35) jobShortlist(W, ctx, +cid, v, me);
    if (v.shortlist && !v.front && club.rep >= 55 && daysBetween(W.date, v.decideOn) === 2) {
      v.front = true; const m = W.people[v.shortlist.find((id) => !me || id !== me.id)];
      if (m) news(W, ctx, Object.assign({ kind: 'jobRumour', clubIds: [+cid], importance: club.rep >= 70 ? 2 : 1 }, newsText('news.jobs.frontrunner', { kulup: club.name, hoca: m.name }, `${club.name} için favori ${m.name}`)));
    }
    if (W.date < v.decideOn) continue;
    if ((W.career.jobOffers || []).some((o) => o.clubId === +cid && o.status === 'open')) continue;
    decide(W, ctx, +cid, v, me);
  }
  for (const o of W.career.jobOffers || []) if (o.status === 'open' && o.until < W.date) { o.status = 'expired'; const v = W.career.vacancies[o.clubId]; if (v) v.decideOn = W.date; }
}
/**
 * Job-market news: three days into a vacancy the press publishes the club's shortlist (by the club's own candidate
 * score, so names are realistic for its level). If the user's manager is on it, a rumour links him to the job.
 */
function jobShortlist(W, ctx, clubId, v, me) {
  v.listed = true;
  const club = W.clubs[clubId]; const rng = ctx.rng;
  const pool = [];
  for (const m of managersList(W)) { if (m.retired || (me && m.id === me.id)) continue; const sc = candidateScore(W, club, m, null); if (sc > -Infinity) pool.push({ m, sc }); }
  pool.sort((a, b) => b.sc - a.sc);
  const names = pool.slice(0, 3).map((x) => x.m);
  const userIn = me && W.me.clubId !== clubId && candidateScore(W, club, me, null, true) > 0.25 && rng() < 0.7;
  if (userIn) names.splice(Math.min(names.length, 1 + Math.floor(rng() * 2)), 0, me);
  v.shortlist = names.map((m) => m.id);
  const userCountry = W.me && W.me.clubId != null ? W.clubs[W.me.clubId]?.country : (me && me.nat) || null;
  if (names.length >= 2 && (club.rep >= 60 || club.country === userCountry || userIn)) {
    const t = newsText('news.jobs.shortlist', { kulup: club.name, adaylar: listTr(names.map((m) => m.name)) }, `${club.name} için adaylar belli oldu`);
    news(W, ctx, Object.assign({ kind: 'jobRumour', clubIds: [clubId], importance: club.rep >= 70 ? 2 : 1 }, t));
  }
  if (userIn) {
    const cur = W.me.clubId != null ? W.clubs[W.me.clubId] : null;
    const t = newsText(cur ? 'news.jobs.linkedUser' : 'news.jobs.linkedUserFree', { kulup: club.name, hoca: me.name, eskiKulup: cur ? cur.name : '' }, `${me.name} ${club.name} listesinde`);
    news(W, ctx, Object.assign({ kind: 'jobRumour', clubIds: [clubId], importance: 3, user: true }, t));
    (W.career.userLinks = W.career.userLinks || []).push({ date: W.date, clubId, kind: 'shortlist' });
  }
}
const listTr = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' ve ' + a[a.length - 1]);

/**
 * Monthly job rumours (user's manager and AI managers), driven by reputation:
 * - the user is linked to a club one step up (club rep between current + 3 and his reach), more often after good form;
 *   an unemployed user is linked to clubs his reputation fits (no elite links for a low-reputation manager);
 * - one AI manager under pressure elsewhere in the user's country is linked with a move.
 */
export function monthlyRumours(W, ctx) {
  const rng = ctx.rng; const me = W.me && W.me.personId != null ? W.people[W.me.personId] : null;
  if (!me) return null;
  const cur = W.me.clubId != null ? W.clubs[W.me.clubId] : null;
  const form = cur && cur.board ? cur.board.form || '' : '';
  const good = (form.match(/G/g) || []).length;
  const chance = cur ? 0.12 + good * 0.05 + (me.rep >= 60 ? 0.05 : 0) : 0.3;
  let out = null;
  if (rng() < chance) {
    const reach = (c) => candidateScore(W, c, me, null, true) > 0;
    // vacant clubs, or clubs whose manager is under some pressure (confidence < 55; < 65 when the user is free)
    const cands = Object.values(W.clubs).filter((c) => c.id !== (cur && cur.id) && reach(c) && (!cur || (c.rep >= cur.rep + 3)) && (c.managerId == null || !c.board || (c.board.confidence ?? 60) < (cur ? 55 : 65)));
    if (cands.length) {
      cands.sort((a, b) => b.rep - a.rep);
      const c = cands[Math.floor(rng() * Math.min(4, cands.length))];
      const t = newsText(cur ? 'news.jobs.linkedUser' : 'news.jobs.linkedUserFree', { kulup: c.name, hoca: me.name, eskiKulup: cur ? cur.name : '' }, `${me.name} ${c.name} ile anılıyor`);
      out = news(W, ctx, Object.assign({ kind: 'jobRumour', clubIds: [c.id], importance: 2, user: true }, t));
      (W.career.userLinks = W.career.userLinks || []).push({ date: W.date, clubId: c.id, kind: 'rumour' });
      if (W.career.userLinks.length > 60) W.career.userLinks.shift();
    }
  }
  // AI manager links in the user's country: a club whose manager is under pressure eyes a manager doing well elsewhere
  const country = cur ? cur.country : me.nat;
  const shaky = Object.values(W.clubs).filter((c) => c.country === country && c.managerId != null && (!cur || c.id !== cur.id) && c.board && (c.board.confidence ?? 60) < 40);
  if (shaky.length && rng() < 0.6) {
    const c = shaky[Math.floor(rng() * shaky.length)];
    const pool = managersList(W).filter((m) => m.clubId != null && m.clubId !== c.id && m.id !== me.id && candidateScore(W, c, m, null) > -Infinity && W.clubs[m.clubId] && W.clubs[m.clubId].rep < c.rep);
    if (pool.length) {
      const m = pool.sort((a, b) => b.rep - a.rep)[Math.floor(rng() * Math.min(3, pool.length))];
      const t = newsText('news.jobs.linkedAI', { kulup: c.name, hoca: m.name, eskiKulup: W.clubs[m.clubId].name }, `${c.name} ${m.name} ile ilgileniyor`);
      news(W, ctx, Object.assign({ kind: 'jobRumour', clubIds: [c.id, m.clubId], importance: 1 }, t));
    }
  }
  return out;
}

const MGR = new WeakMap();
/** All manager persons (cached per day). */
function managersList(W) {
  const c = MGR.get(W);
  if (c && c.date === W.date) return c.list;
  const list = []; for (const id in W.people) if (W.people[id].role === 'manager') list.push(W.people[id]);
  MGR.set(W, { date: W.date, list }); return list;
}
function decide(W, ctx, clubId, v, me) {
  const rng = ctx.rng; const club = W.clubs[clubId];
  const pool = [];
  for (const m of managersList(W)) {
    if (m.role !== 'manager' || m.retired || (me && m.id === me.id)) continue;
    if (m.clubId != null && rng() > 0.25) continue; // only some employed managers are realistic targets
    const s = candidateScore(W, club, m, rng);
    if (s > -Infinity) pool.push({ m, s });
  }
  if (me && v.applicants.includes('me')) { const s = candidateScore(W, club, me, rng, true); if (s > -Infinity) pool.push({ m: me, s: s + 0.15, user: true }); else mail(W, ctx, { from: club.name, subject: 'Başvurunuz hakkında', body: `${club.name} başvurunuz için teşekkür ediyor; ancak aradıkları profil için itibarınızın ya da lisansınızın yeterli olmadığını belirtti.`, kind: 'job' }); }
  pool.sort((a, b) => b.s - a.s);
  let best = pool[0];
  if (!best) { best = { m: genManager(W, rng, clamp(needRep(W, club) + 4 + gauss(rng) * 5, 5, 90), club.country, ctx.nameFn), s: 0 }; }
  if (best.user) { offerToUser(W, ctx, clubId, 'application'); return; }
  if (me && v.applicants.includes('me')) mail(W, ctx, { from: club.name, subject: 'Başvurunuz hakkında', body: `${club.name} teknik direktörlük için ${best.m.name} ile anlaştığını bildirdi.`, kind: 'job' });
  if (best.m.clubId != null) { const from = W.clubs[best.m.clubId]; if (from && from.finance) { const comp = money((best.m.contract?.wage || 5000) * 26); club.finance.balance -= comp; from.finance.balance += comp; } }
  appoint(W, ctx, clubId, best.m.id, { years: 1 + Math.floor(rng() * 3) });
}

/** Job offer to the user (mail that stops Devam; respond via respondOffer). */
export function offerToUser(W, ctx, clubId, via) {
  const club = W.clubs[clubId]; const me = W.people[W.me.personId];
  W.career.jobOffers = W.career.jobOffers || [];
  if (W.career.jobOffers.some((o) => o.clubId === clubId && o.status === 'open')) return null;
  setExpectation(W, clubId);
  const o = { id: W.career.jobOffers.length + 1, clubId, via, date: W.date, until: addDays(W.date, 6), status: 'open', wage: managerWage(W, club, me.rep), years: 2, expectation: club.board.expectation, interview: via === 'approach' ? 'pending' : 'done' };
  W.career.jobOffers.push(o);
  (W.career.offerLog = W.career.offerLog || []).push({ date: W.date, clubId, clubRep: club.rep, tier: tierOf(W, club), userRep: me.rep, via });
  mail(W, ctx, { from: `${club.name} başkanlığı`, subject: via === 'approach' ? `${club.name} sizinle görüşmek istiyor` : `${club.name} başvurunuzu kabul etti`, body: `${club.name} teknik direktörlük görevi için size ${o.years} yıllık, haftalık ${eurWk(o.wage)} teklif ediyor. Yönetimin beklentisi: ${o.expectation.text}. ${W.me.clubId != null ? 'Mevcut kulübünüz tazminatı karşılanırsa sizi bırakmak zorunda.' : ''}`, kind: 'jobOffer', refs: { clubId, jobOfferId: o.id }, actions: [{ id: 'accept', label: 'Kabul et' }, { id: 'reject', label: 'Reddet' }] });
  return o;
}
/** User responds to a job offer. */
export function respondOffer(W, ctx, offerId, accept) {
  const o = (W.career.jobOffers || []).find((x) => x.id === offerId);
  if (!o || o.status !== 'open') return { ok: false, msg: 'Teklif geçerli değil.' };
  if (!accept) {
    o.status = 'rejected';
    const v = W.career.vacancies[o.clubId]; if (v) { v.decideOn = W.date; v.applicants = v.applicants.filter((x) => x !== 'me'); }
    return { ok: true, msg: 'Teklifi reddettiniz.' };
  }
  o.status = 'accepted';
  const me = W.people[W.me.personId];
  if (W.me.clubId != null) {
    const old = W.clubs[W.me.clubId];
    (me.history = me.history || []).push({ clubId: old.id, from: me.since, to: W.date, left: 'left' });
    old.managerId = null; openVacancy(W, ctx, old.id, 'poached');
    news(W, ctx, Object.assign({ kind: 'job', clubIds: [old.id], importance: 2 }, newsText('news.manager.poached', { kulup: old.name, yeniKulup: W.clubs[o.clubId].name, hoca: me.name }, `${me.name} ${old.name}'dan ayrıldı`)));
  }
  appoint(W, ctx, o.clubId, me.id, { wage: o.wage, years: o.years });
  for (const x of W.career.jobOffers) if (x.status === 'open') x.status = 'void';
  return { ok: true, msg: `${W.clubs[o.clubId].name} ile anlaştınız.` };
}

/**
 * Reputation update at season end for every manager (user included).
 *   target = 0.85·club rep + over-performance + trophies
 *   rep moves 35% of the way up (20% down). Unemployed: −2 per season.
 */
export function seasonReputation(W, ctx, finals = {}) {
  for (const id in W.people) {
    const m = W.people[id];
    if (m.role !== 'manager' || m.retired) continue;
    if (m.clubId == null) { m.rep = clamp(m.rep - 2, 1, 99); continue; }
    const club = W.clubs[m.clubId]; const fin = finals[m.clubId]; const b = club.board || {};
    m.achievements = m.achievements || { titles: 0, promotions: 0, cups: 0, seasons: 0 };
    m.achievements.seasons++;
    let perf = 0;
    if (fin && b.expectation) perf = clamp((b.expectation.pos - fin.pos) / b.expectation.n * 22, -10, 12);
    const tier = tierOf(W, club);
    if (fin && fin.champion) { perf += tier === 1 ? 10 : 5; m.achievements.titles++; }
    if (fin && fin.promoted) { perf += 6; m.achievements.promotions++; }
    if (fin && fin.cupWin) { perf += 4; m.achievements.cups++; }
    if (fin && fin.relegated) perf -= 8;
    if (fin && fin.continental) perf += fin.continental;
    const target = 0.85 * (club.rep || 50) + perf;
    m.rep = clamp(m.rep + (target - m.rep) * (target > m.rep ? 0.35 : 0.2), 1, 99);
    m.achievements.recentScore = clamp(perf / 6, -2, 3);
    // licence progress: one step every two seasons in work, to the user and AI alike
    if (m.achievements.seasons % 2 === 0) { const i = LICENCES.findIndex((l) => l.k === (m.licence || 'none')); if (i < LICENCES.length - 1) { m.licence = LICENCES[i + 1].k; if (W.me && W.me.personId === m.id) mail(W, ctx, { from: 'Federasyon', subject: 'Yeni belge', body: `${LICENCES[i + 1].n} kursunu tamamladınız. Artık itibarı ${LICENCES[i + 1].maxClubRep > 100 ? 'her düzeydeki' : LICENCES[i + 1].maxClubRep + "'e kadar olan"} kulüpleri çalıştırabilirsiniz.`, kind: 'career' }); } }
  }
}
/** Small per-match reputation nudge for the manager (big wins vs stronger teams matter). */
export function afterMatch(W, clubId, gf, ga, oppId) {
  const club = W.clubs[clubId]; const m = W.people[club.managerId]; if (!m) return;
  const d = teamLevel(W, oppId) - teamLevel(W, clubId);
  const res = gf > ga ? 1 : gf === ga ? 0 : -1;
  m.rep = clamp(m.rep + (res * 0.05 + (res > 0 && d > 6 ? 0.12 : 0)) * (club.rep >= 70 ? 1.3 : 1), 1, 99);
}
/** AI resignations (rare) and retirements; keeps a pool of unemployed managers ≈ 25% of clubs. */
export function seasonRollover(W, ctx) {
  const rng = ctx.rng;
  for (const id in W.people) {
    const m = W.people[id]; if (m.role !== 'manager') continue;
    const age = ageAt(m.born, W.date);
    if (W.me && W.me.personId === m.id) continue;
    if (age >= 70 || (m.clubId == null && age >= 64 && rng() < 0.3)) { if (m.clubId != null) { W.clubs[m.clubId].managerId = null; openVacancy(W, ctx, m.clubId, 'retired'); } m.retired = true; delete W.people[id]; continue; }
    if (m.clubId != null && m.contract && m.contract.until < W.date) {
      const club = W.clubs[m.clubId]; const ok = (club.board?.confidence ?? 60) >= 45;
      if (ok || rng() < 0.3) m.contract.until = seasonEnd(seasonOf(W.date) + 1 + Math.floor(rng() * 2));
      else { (m.history = m.history || []).push({ clubId: m.clubId, from: m.since, to: W.date, left: 'contract' }); club.managerId = null; m.clubId = null; m.contract = null; openVacancy(W, ctx, club.id, 'contract'); }
    } else if (m.clubId != null && rng() < 0.02) { const club = W.clubs[m.clubId]; club.managerId = null; m.clubId = null; m.contract = null; openVacancy(W, ctx, club.id, 'resigned'); news(W, ctx, Object.assign({ kind: 'job', clubIds: [club.id] }, newsText('news.manager.resigned', { kulup: club.name, hoca: m.name }, `${m.name} istifa etti`))); }
  }
  const n = Object.keys(W.clubs).length;
  let free = 0; for (const id in W.people) if (W.people[id].role === 'manager' && W.people[id].clubId == null) free++;
  const reps = Object.values(W.clubs).map((c) => needRep(W, c));
  while (free < n * 0.25) { genManager(W, rng, clamp(pick(rng, reps) + gauss(rng) * 6, 3, 85), pick(rng, Object.keys(W.countries || { TR: 1 })), ctx.nameFn); free++; }
}
/** User's manager profile selector. */
export function profile(W) {
  const m = W.people[W.me.personId];
  return { name: m.name, rep: Math.round(m.rep), repText: repText(m.rep), licence: licenceOf(W, m), achievements: m.achievements || {}, history: m.history || [], style: m.style, clubId: W.me.clubId, unemployedSince: W.me.unemployedSince };
}
export { teamLevel };

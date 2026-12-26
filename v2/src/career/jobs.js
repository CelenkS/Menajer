// Menajer 26 — manager job market: vacancies, candidates, applications, approaches, interviews, offers, reputation (T4).
// Balance rule (owner): rise gradually. A club only considers managers whose reputation reaches its need
// (need = 0.9·club rep − 8, −4 below the top flight) and whose licence allows the club's level. Reputation itself
// moves toward the level of the club you manage plus over-performance, so a second-tier manager cannot jump to elite.
import { eurWk } from './util.js';
import { clamp, gauss, pick, addDays, daysBetween, seasonOf, seasonEnd, money, ageAt, newEntityId } from './util.js';
import { LICENCES, repText, clubWealth } from './config.js';
import { teamLevel } from './valuation.js';
import { mail, news } from './events.js';
import { newsText, L, ek, inBoth } from './text.js';
import { setExpectation, setBudgets, strengthRanks, ensure as ensureBoard, EXPECT_EN } from './board.js';
import { nameFor } from './playergen.js';
import { sack } from './board.js';
import * as fam from './familiarity.js';
import { benchFor, xiComplete } from '../game/tactics.js';
import { dow } from './util.js';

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
  if (W.me && personId !== W.me.personId) for (const x of (W.career?.jobOffers || [])) if (x.clubId === clubId && x.status === 'open') x.status = 'void';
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
    setupUserClub(W, ctx, clubId, m);
  }
  news(W, ctx, Object.assign({ kind: 'job', clubIds: [clubId], importance: user ? 3 : club.rep >= 70 ? 2 : 1 }, newsText('news.manager.hired', { kulup: club.name, hoca: m.name, baskan: W.people[club.chairmanId]?.name || 'Kulüp başkanı', hedef: globalThis.MJ_LANG === 'en' ? (EXPECT_EN[b.expectation?.k] || 'success') : (b.expectation?.text || 'başarı').toLocaleLowerCase('tr') }, `${club.name} ${m.name} ile anlaştı`)));
  (W.career.appointments = W.career.appointments || []).push({ date: W.date, clubId, personId, user, rep: m.rep, need: needRep(W, club) });
  return { ok: true };
}

const REP_EN = { 'Dünya çapında': 'World-class', Kıtasal: 'Continental', Ulusal: 'National', Bölgesel: 'Regional', Yerel: 'Local', Tanınmıyor: 'Unknown' };
/** Vacancy lifecycle */
export function openVacancy(W, ctx, clubId, reason = 'sacked') {
  W.career.vacancies = W.career.vacancies || {};
  if (W.career.vacancies[clubId]) return W.career.vacancies[clubId];
  const club = W.clubs[clubId];
  const v = { clubId, since: W.date, reason, decideOn: addDays(W.date, 6 + Math.floor(ctx.rng() * 14)), applicants: [], approached: false, need: needRep(W, club) };
  W.career.vacancies[clubId] = v;
  if (W.me && W.me.clubId !== clubId && club.rep >= 25) {
    const t = newsText('news.jobs.vacancy', { kulup: club.name }, L(`${club.name} teknik direktör arıyor`, `${club.name} are looking for a manager`));
    news(W, ctx, { kind: 'jobVacancy', title: t.title, ...(t.tx ? { tx: { ...t.tx, b: -1 } } : {}), body: (t.body ? t.body + ' ' : '') + L(`Kulüp en az "${repText(v.need).toLowerCase()}" düzeyde bir itibar arıyor.`, `The club wants a manager with at least a${/^[UEIO]/.test(REP_EN[repText(v.need)] || '') ? 'n' : ''} ${(REP_EN[repText(v.need)] || '').toLowerCase()} reputation.`), clubIds: [clubId], importance: club.rep >= 70 ? 2 : 1 });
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
  if (isUser && W.comps && W.comps[club.compId] && W.comps[club.compId].kind === 'pool') return -Infinity; // non-league pool: no fixtures to manage
  if (m.sackedAt && daysBetween(m.sackedAt, W.date) < 20) return -Infinity;
  const a = m.achievements || {};
  let s = clamp((m.rep - need) / 8, -0.8, 2) + (a.recentScore || 0) * 0.25 + (m.nat === club.country ? (isUser ? 0.1 : 0.3) : 0);
  if (club.styleWanted && club.styleWanted === m.style) s += 0.35;
  if (m.clubId != null) { const cur = W.clubs[m.clubId]; if (!cur || cur.rep >= club.rep - 3) return -Infinity; s -= 0.25; }
  // a manager who has never worked (new career, unemployed start): top-flight boards hesitate
  if (isUser && isFresh(W, m) && tierOf(W, club) === 1 && (club.rep || 50) >= 50) s -= 0.3;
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
  const meP = W.me && W.me.personId != null ? W.people[W.me.personId] : null;
  if (meP && W.me.clubId == null) {
    // a career started without a club (T1's newCareer with clubId null) gets its start on the first day
    if (!W.me.jobStart && isFresh(W, meP)) startUnemployed(W, ctx, {});
    // while the user is out of work, lower-league turnover keeps a couple of jobs within reach (weekly, after two weeks)
    else if (dow(W.date) === 1 && W.me.unemployedSince && daysBetween(W.me.unemployedSince, W.date) >= 14 && rng() < 0.5) ensureMarket(W, ctx, 2, 1);
  }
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
  if ((W.career.jobOffers || []).some((o) => o.clubId === clubId && o.status === 'open')) return;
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
  const tc = W.clubs[o.clubId];
  if (tc.managerId != null && tc.managerId !== W.me.personId) { o.status = 'void'; return { ok: false, msg: `${tc.name} bu arada başka bir teknik direktörle anlaştı.` }; }
  o.status = 'accepted';
  const me = W.people[W.me.personId];
  if (W.me.clubId != null) {
    const old = W.clubs[W.me.clubId];
    (me.history = me.history || []).push({ clubId: old.id, from: me.since, to: W.date, left: 'left' });
    old.managerId = null; openVacancy(W, ctx, old.id, 'poached');
    news(W, ctx, Object.assign({ kind: 'job', clubIds: [old.id], importance: 2 }, newsText('news.manager.poached', { kulup: old.name, yeniKulup: W.clubs[o.clubId].name, hoca: me.name }, `${me.name} ${ek(old.name, 'dan')} ayrıldı`)));
  }
  appoint(W, ctx, o.clubId, me.id, { wage: o.wage, years: o.years });
  // terms won at the table: extra transfer budget the board promised
  if (o.boost > 0 && tc.finance) tc.finance.transferBudget = money(Math.round((tc.finance.transferBudget || 0) * (1 + o.boost) + (tc.finance.transferBudget ? 0 : 50000 * o.boost * 10)));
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

// ------------------------------------------------------------------------------------------------ unemployed start
/** Starting reputation of a manager with no managerial record: licence + playing past (the wizard's Geçmiş step). */
export const START_LIC = { none: 0, c: 3, b: 6, a: 9, pro: 12 };
export const START_PAST = { none: 0, amat: 2, semi: 4, pro: 7, intl: 11 };
export const startRep = (lic, past) => 22 + (START_LIC[lic] ?? START_LIC.a) + (START_PAST[past] ?? 0);
/** Never managed: no seasons, no clubs, never sacked. */
export const isFresh = (W, m) => !(m.history && m.history.length) && !(m.achievements && m.achievements.seasons) && !((W.me && W.me.sackedFrom) || []).length;
const PAST_TR = { none: 'oyunculuk geçmişi olmayan', amat: 'amatör futbol geçmişi olan', semi: 'alt liglerde oynamış', pro: 'profesyonel futbol oynamış', intl: 'milli formalı eski futbolcu' };

/**
 * Start (or restart) a career out of work: reputation from licence and playing past, a note on how the market
 * works, and a few vacancies within reach (summer turnover at small clubs, preferring the manager's country).
 * @param {{lic?:string, past?:string}} o  wizard values; default: what newCareer stored on the person
 */
export function startUnemployed(W, ctx, o = {}) {
  const me = W.me && W.me.personId != null ? W.people[W.me.personId] : null;
  if (!me) return { ok: false, msg: 'Teknik direktör bulunamadı.' };
  if (W.me.clubId != null) return { ok: false, msg: 'Zaten bir kulübünüz var.' };
  if (o.lic && o.lic in START_LIC) me.licence = o.lic;
  const past = o.past ?? (me.bg && me.bg.playedAt) ?? 'none';
  // the wizard's person (T1: human, bg) gets the start reputation; test sandboxes keep their explicit rep
  if (me.human || me.bg || o.lic || o.past) me.rep = startRep(me.licence || 'none', past);
  me.achievements = me.achievements || { titles: 0, promotions: 0, cups: 0, seasons: 0 };
  W.me.unemployedSince = W.me.unemployedSince || W.date;
  W.me.jobStart = { date: W.date, rep: me.rep, past };
  const lic = licenceOf(W, me);
  mail(W, ctx, { from: 'Kariyer danışmanı', kind: 'career', subject: 'İş arıyorsunuz',
    body: `${PAST_TR[past] || 'Yeni'} bir teknik direktör olarak işe ${repText(me.rep).toLowerCase()} bir itibarla başlıyorsunuz. ${lic.n} ile itibarı en fazla ${Math.min(100, lic.maxClubRep)} olan kulüpleri çalıştırabilirsiniz. Boş kulüplere İş piyasası ekranından başvurabilirsiniz; profilinize uyan kulüpler size kendileri de ulaşır. İlk iş genelde alt liglerden ya da küçük kulüplerden gelir.` });
  const opened = ensureMarket(W, ctx, 3, 3);
  return { ok: true, rep: Math.round(me.rep), opened };
}

/** A manager leaves without a sacking (resigns or agrees to part); opens the vacancy with news. */
function managerLeaves(W, ctx, clubId) {
  const club = W.clubs[clubId]; const m = W.people[club.managerId];
  if (m) { (m.history = m.history || []).push({ clubId, from: m.since || null, to: W.date, left: 'resigned' }); m.clubId = null; m.contract = null; }
  club.managerId = null; club.vacantSince = W.date;
  news(W, ctx, Object.assign({ kind: 'job', clubIds: [clubId], importance: 1 }, newsText('news.manager.resigned', { kulup: club.name, hoca: m ? m.name : 'Teknik direktör' }, `${m ? m.name : 'Teknik direktör'} istifa etti`)));
  openVacancy(W, ctx, clubId, 'resigned');
}
/**
 * Keep `want` vacancies within the user's reach while he is unemployed, opening at most `maxNew`: at clubs he could
 * get (candidate score > 0), his own country first (75%), the shakiest board first. A board that has lost
 * confidence after a few matches sacks; otherwise the manager resigns. Returns the number opened.
 */
export function ensureMarket(W, ctx, want = 2, maxNew = 1) {
  const me = W.me && W.me.personId != null ? W.people[W.me.personId] : null;
  if (!me || W.me.clubId != null) return 0;
  const vac = W.career.vacancies = W.career.vacancies || {};
  const open = Object.keys(vac).filter((cid) => W.clubs[cid] && candidateScore(W, W.clubs[cid], me, null, true) > -Infinity).length;
  let n = Math.min(maxNew, want - open); if (n <= 0) return 0;
  const sacked = W.me.sackedFrom || [];
  const pool = Object.values(W.clubs).filter((c) => c.managerId != null && c.managerId !== me.id && !vac[c.id] && !sacked.includes(c.id) && candidateScore(W, c, me, null, true) > 0);
  const rng = ctx.rng; let opened = 0;
  while (n-- > 0 && pool.length) {
    // home country about a third of the time; otherwise a random other country, so offers come from abroad too
    const home = pool.filter((c) => c.country === me.nat);
    const abroadC = [...new Set(pool.filter((c) => c.country !== me.nat).map((c) => c.country))];
    let from = pool;
    if (home.length && (rng() < 0.35 || !abroadC.length)) from = home;
    else if (abroadC.length) { const k = abroadC[Math.floor(rng() * abroadC.length)]; from = pool.filter((c) => c.country === k); }
    from.sort((a, b) => (a.board?.confidence ?? 60) - (b.board?.confidence ?? 60));
    const c = from[Math.floor(rng() * Math.min(5, from.length))];
    pool.splice(pool.indexOf(c), 1);
    if (c.board && (c.board.played || 0) >= 3 && (c.board.confidence ?? 60) < 50) { sack(W, ctx, c.id, 'match'); openVacancy(W, ctx, c.id, 'sacked'); }
    else managerLeaves(W, ctx, c.id);
    opened++;
  }
  return opened;
}

/** Withdraw an application. */
export function withdraw(W, clubId) {
  const v = (W.career.vacancies || {})[clubId];
  if (!v || !v.applicants.includes('me')) return { ok: false, msg: 'Bu kulübe başvurunuz yok.' };
  v.applicants = v.applicants.filter((x) => x !== 'me');
  return { ok: true, msg: `${W.clubs[clubId].name} başvurunuzu geri çektiniz.` };
}

/** The user takes a job (offer accepted): the predecessor's system, the squad known, staff areas back to him, new-job familiarity. */
function setupUserClub(W, ctx, clubId, person) {
  const club = W.clubs[clubId];
  if (!club.tactics || !club.tactics.slots) club.tactics = fam.inheritedTactics(W, clubId);
  // the inherited XI comes with the assistant's bench (a keeper first, the strongest free players, at most 9); a bench already set is kept
  if (xiComplete(club.tactics) && (!Array.isArray(club.tactics.bench) || !club.tactics.bench.length)) club.tactics.bench = benchFor(W, clubId, club.tactics);
  W.knowledge = W.knowledge || {};
  for (const id of club.squad || []) W.knowledge[id] = 1;
  for (const id of club.youthSquad || []) W.knowledge[id] = 1;
  const D = W.career.deleg; if (D) { for (const a in D.who) D.who[a] = 'user'; D.last = {}; }
  fam.sync(W, clubId); // new manager → takeover reset (inherited system ≈ 50)
  const chair = W.people[club.chairmanId]; const exp = club.board && club.board.expectation;
  const expEn = exp && EXPECT_EN[exp.k];
  mail(W, ctx, { kind: 'board', stop: false, refs: { clubId }, ...inBoth(() => ({ from: chair ? chair.name : L('Yönetim kurulu', 'The board'), subject: L(`${club.short || club.name} ailesine hoş geldiniz`, `Welcome to ${club.short || club.name}`),
    body: L(`Sayın ${person.name}, ${club.name} teknik direktörü olarak göreve başladınız.${exp && exp.text ? ` Yönetimin beklentisi: ${exp.text.toLocaleLowerCase('tr')}.` : ''} Takım şimdilik önceki hocanın sistemini oynuyor; değişiklikleri antrenmanda yavaş yavaş oturtabilirsiniz.`,
      `Dear ${person.name}, you have started as ${club.name} manager.${expEn ? ` The board expects ${expEn}.` : ''} For now the team still plays the previous manager's system; you can bring in changes gradually in training.`) })) });
  ctx.emit && ctx.emit({ type: 'hired', clubId, date: W.date });
}

// ------------------------------------------------------------------------------------------------ selectors
const REASON_TR = { sacked: 'Hocasını görevden aldı', resigned: 'Hocası istifa etti', poached: 'Hocası başka kulübe geçti', contract: 'Hocasının sözleşmesi bitti', retired: 'Hocası emekli oldu' };
const REASON_EN = { sacked: 'Sacked their manager', resigned: 'Manager resigned', poached: 'Manager left for another club', contract: "Manager's contract ended", retired: 'Manager retired' };
const VIA_TR = { approach: 'Kulüp size ulaştı', application: 'Başvurunuz kabul edildi' };
const clubRow = (W, c) => ({ clubId: c.id, name: c.name, short: c.short || c.name, country: c.country, comp: (W.comps[c.compId] && W.comps[c.compId].name) || null, tier: tierOf(W, c), rep: Math.round(c.rep || 0), repText: repText(c.rep || 0) });
/** Highest club reputation the user can manage now (reputation and licence). */
function reachOf(W, me) {
  const lic = licenceOf(W, me);
  // needRep = 0.9·rep − 8 (−4 below the top flight); the user is considered up to 3 below the need
  const top = Math.floor((me.rep + 3 + 8) / 0.9), lower = Math.floor((me.rep + 3 + 12) / 0.9);
  const cap = Math.min(100, lic.maxClubRep);
  return { maxRep: Math.min(cap, lower), maxRepTop: Math.min(cap, top), byLicence: lic.maxClubRep <= lower, licence: { k: lic.k, n: lic.n, maxClubRep: cap } };
}
/**
 * What a job ad tells a candidate about the club: board expectation, transfer/wage budget, squad strength rank in its league
 * and the current league position (null before the first match). `ranks` caches strengthRanks per competition.
 */
function clubBrief(W, c, ranks = {}) {
  const b = c.board || {}; const f = c.finance || {};
  let rank = null, of = null;
  if (c.compId != null && W.comps[c.compId]) {
    const r = ranks[c.compId] || (ranks[c.compId] = strengthRanks(W, c.compId));
    if (r[c.id] != null) { rank = r[c.id] + 1; of = Object.keys(r).length; }
  }
  const row = W.career.lastTable && W.career.lastTable[c.compId] ? W.career.lastTable[c.compId].find((x) => x.id === c.id) : null;
  return { expectation: b.expectation ? b.expectation.text || null : null, budget: f.transferBudget ?? null, wageBudget: f.wageBudget ?? null,
    squadRank: rank, squadOf: of, pos: row && row.p ? row.pos : null, played: row ? row.p : 0 };
}
const offerRow = (W, o) => { const c = W.clubs[o.clubId]; return { offerId: o.id, ...clubRow(W, c), brief: clubBrief(W, c), via: o.via, viaText: VIA_TR[o.via] || '', wage: o.wage, wageText: eurWk(o.wage), years: o.years, expectation: o.expectation ? o.expectation.text : null, until: o.until, daysLeft: Math.max(0, daysBetween(W.date, o.until)) }; };

/**
 * Job market list for the user: every open vacancy with the user's chance and what he can do.
 * @param {{reachable?:boolean, country?:string}} [o]
 * @returns {{rows:Array, total:number, reachable:number}} rows: {clubId, name, short, country, comp, tier, rep, repText,
 *   since, reason, reasonText, decideOn, daysLeft, need, needText, chance:{k,text}, canApply, applied, status:'open'|'applied'|'offer',
 *   offerId, shortlisted, home, brief:{expectation, budget, wageBudget, squadRank, squadOf, pos, played}}
 */
export function jobMarket(W, o = {}) {
  const me = W.me && W.me.personId != null ? W.people[W.me.personId] : null;
  const offers = (W.career.jobOffers || []).filter((x) => x.status === 'open');
  const ranks = {};
  let rows = Object.values(W.career.vacancies || {}).filter((v) => W.clubs[v.clubId] && W.me.clubId !== v.clubId).map((v) => {
    const c = W.clubs[v.clubId]; const ch = me ? userChance(W, c.id) : { k: 'none', text: '' };
    const offer = offers.find((x) => x.clubId === c.id); const applied = v.applicants.includes('me');
    return { ...clubRow(W, c), since: v.since, reason: v.reason, reasonText: globalThis.MJ_LANG === 'en' ? REASON_EN[v.reason] || 'Looking for a manager' : REASON_TR[v.reason] || 'Teknik direktör arıyor', decideOn: v.decideOn, daysLeft: Math.max(0, daysBetween(W.date, v.decideOn)),
      need: v.need, needText: repText(v.need), chance: ch, canApply: ch.k !== 'none' && !applied && !offer, applied, status: offer ? 'offer' : applied ? 'applied' : 'open',
      offerId: offer ? offer.id : null, brief: clubBrief(W, c, ranks), shortlisted: !!(me && (v.shortlist || []).includes(me.id)), home: !!(me && c.country === me.nat) };
  });
  const total = rows.length, reachable = rows.filter((r) => r.chance.k !== 'none').length;
  if (o.reachable) rows = rows.filter((r) => r.chance.k !== 'none');
  if (o.country) rows = rows.filter((r) => r.country === o.country);
  const rank = (r) => (r.status === 'offer' ? 0 : r.status === 'applied' ? 1 : r.chance.k !== 'none' ? 2 : 3);
  rows.sort((a, b) => rank(a) - rank(b) || (b.home - a.home) || b.rep - a.rep);
  return { rows, total, reachable };
}

/**
 * The unemployed hub (null when there is no manager; {unemployed:false} when he has a club).
 * state: 'offers' (an offer is waiting) | 'waiting' (applications pending) | 'open' (jobs within reach) | 'none' (İş bulunamadı, see `empty`).
 */
export function unemployedView(W) {
  const me = W.me && W.me.personId != null ? W.people[W.me.personId] : null;
  if (!me) return null;
  if (W.me.clubId != null) return { unemployed: false, clubId: W.me.clubId };
  const days = W.me.unemployedSince ? daysBetween(W.me.unemployedSince, W.date) : 0;
  const market = jobMarket(W);
  const offers = (W.career.jobOffers || []).filter((x) => x.status === 'open' && W.clubs[x.clubId]).map((x) => offerRow(W, x));
  const applications = market.rows.filter((r) => r.applied);
  const reach = reachOf(W, me);
  const state = offers.length ? 'offers' : applications.length ? 'waiting' : market.reachable ? 'open' : 'none';
  const tips = [L('Kulüpler kötü sonuçlardan sonra hocalarını değiştirir; yeni ilanlar haber akışına düşer.', 'Clubs change managers after bad results; new vacancies show up in the news feed.'), L('Alt liglerdeki ve küçük kulüplerdeki işler sizin için daha gerçekçi.', 'Jobs in the lower leagues and at smaller clubs are more realistic for you.')];
  if (reach.byLicence) tips.push(`${reach.licence.n} ile itibarı en fazla ${reach.licence.maxClubRep} olan kulüpleri çalıştırabilirsiniz; lisansınız bir kulüpte çalışırken ilerler.`);
  if (days >= 120) tips.push('Uzun süre boşta kalmak itibarınızı sezon sonunda biraz düşürür.');
  const links = (W.career.userLinks || []).slice(-5).reverse().filter((l) => W.clubs[l.clubId]).map((l) => ({ date: l.date, kind: l.kind, ...clubRow(W, W.clubs[l.clubId]) }));
  return {
    unemployed: true, since: W.me.unemployedSince || null, days, fresh: isFresh(W, me),
    sackedFrom: (W.me.sackedFrom || []).map((id) => W.clubs[id] && W.clubs[id].name).filter(Boolean),
    rep: Math.round(me.rep), repText: repText(me.rep), licence: reach.licence, reach: { maxRep: reach.maxRep, maxRepTop: reach.maxRepTop, text: reach.maxRepTop === reach.maxRep ? L(`İtibarı en fazla ${reach.maxRep} olan kulüplerin işlerine adaysınız.`, `You are in the running for clubs with a reputation of up to ${reach.maxRep}.`) : L(`Üst ligde itibarı en fazla ${reach.maxRepTop}, alt liglerde ${reach.maxRep} olan kulüplerin işlerine adaysınız.`, `You are in the running for top-flight clubs with a reputation of up to ${reach.maxRepTop}, and up to ${reach.maxRep} in the lower leagues.`) },
    offers, applications, links, market: { total: market.total, reachable: market.reachable }, state,
    headline: state === 'offers' ? `${offers[0].name} size teklif yaptı.` : state === 'waiting' ? `${applications.length} başvurunuz değerlendiriliyor.` : state === 'open' ? `Size uygun ${market.reachable} iş ilanı var.` : 'İş bulunamadı',
    empty: state === 'none' ? { title: 'İş bulunamadı', text: L('Şu an itibarınıza ve lisansınıza uygun boş bir kulüp yok. Günleri ilerletin; ilanlar ve teklifler gelen kutunuza düşer.', 'No vacant club fits your reputation and licence right now. Keep advancing the days; vacancies and offers arrive in your inbox.'), tips } : null,
    history: (me.history || []).map((h) => ({ ...h, club: W.clubs[h.clubId] ? W.clubs[h.clubId].name : null })),
  };
}
/** One job offer for the mail reader (any status), or null. */

// ---------------- job contract talks ----------------
/** How far the board can go for this manager: wage ceiling, extra budget share, years they accept. */
export function jobRoom(W, o) {
  const me = W.people[W.me.personId]; const club = W.clubs[o.clubId];
  const base = o.base || { wage: o.wage, years: o.years };
  const lev = clamp(((me?.rep ?? 40) - needRep(W, club)) / 25 + 0.25, 0, 1); // how much they want you
  return { lev, base, maxWage: Math.round(base.wage * (1.1 + 0.4 * lev)), maxBoost: +(0.06 + 0.24 * lev).toFixed(2), minYears: Math.max(1, base.years - 1), maxYears: base.years + (lev > 0.5 ? 2 : 1), rounds: 3 };
}
/** The board's read of a request: strain 0..; ≤1 accepted, ≤1.45 counter-offer, above that a refusal. */
export function judgeJobAsk(W, o, ask) {
  const R = jobRoom(W, o);
  const wage = ask.wage ?? R.base.wage, boost = ask.boost ?? 0, years = ask.years ?? R.base.years;
  const wr = Math.max(0, wage - R.base.wage) / Math.max(1, R.maxWage - R.base.wage);
  const br = boost / Math.max(0.01, R.maxBoost);
  const yr = years > R.maxYears || years < R.minYears ? 1.2 : Math.abs(years - R.base.years) * 0.15;
  const strain = +(0.65 * wr + 0.45 * br + yr - 0.1 * (wr > 0 && br > 0 ? 0 : 0)).toFixed(2);
  const verdict = strain <= 1 ? 'yes' : strain <= 1.45 ? 'counter' : 'no';
  // counter: what they would sign today, inside the room
  const k = Math.min(1, 1 / Math.max(1, strain));
  const counter = { wage: Math.round(R.base.wage + (Math.min(wage, R.maxWage) - R.base.wage) * k), boost: +(Math.min(boost, R.maxBoost) * k).toFixed(2), years: clamp(years, R.minYears, R.maxYears) };
  return { verdict, strain, counter, room: R };
}
/** Put a request to the board. Accepted terms become the offer; three refusals and they walk away. */
export function negotiateJob(W, offerId, ask) {
  const o = (W.career.jobOffers || []).find((x) => x.id === offerId);
  if (!o || o.status !== 'open') return { ok: false, msg: 'Teklif artık geçerli değil.' };
  if (!o.base) o.base = { wage: o.wage, years: o.years };
  if (o.final) return { ok: false, verdict: 'final', msg: 'Yönetim son teklifini yaptı; kabul et ya da reddet.' };
  const club = W.clubs[o.clubId]; const j = judgeJobAsk(W, o, ask);
  o.rounds = (o.rounds || 0) + 1;
  if (j.verdict === 'yes') {
    Object.assign(o, { wage: Math.round(ask.wage ?? o.wage), years: ask.years ?? o.years, boost: ask.boost ?? 0, agreed: true });
    return { ok: true, verdict: 'yes', msg: `${club.name} yönetimi şartlarını kabul etti. Şimdi imzalayabilirsin.` };
  }
  if (j.verdict === 'counter' || o.rounds < 3) {
    const c = j.verdict === 'counter' ? j.counter : { wage: Math.round((o.wage + j.counter.wage) / 2), boost: +(j.counter.boost / 2).toFixed(2), years: j.counter.years };
    Object.assign(o, { wage: c.wage, years: c.years, boost: c.boost });
    if (o.rounds >= 3) o.final = true;
    return { ok: true, verdict: 'counter', counter: c, msg: o.final ? `Son teklif: ${eurWk(c.wage)}, ${c.years} yıl${c.boost ? `, transfer bütçesine +%${Math.round(c.boost * 100)}` : ''}. Yönetim daha fazla görüşmeyecek.` : j.verdict === 'counter' ? `Yönetim karşı teklif yaptı: ${eurWk(c.wage)}, ${c.years} yıl${c.boost ? `, transfer bütçesine +%${Math.round(c.boost * 100)}` : ''}.` : 'İstediğin rakamlar yönetimi rahatsız etti. Bir kez daha aşırı istersen masadan kalkarlar.' };
  }
  o.status = 'void';
  const v = W.career.vacancies?.[o.clubId]; if (v) v.applicants = (v.applicants || []).filter((x) => x !== 'me');
  return { ok: false, verdict: 'walk', msg: `${club.name} yönetimi görüşmeyi bitirdi ve teklifini geri çekti.` };
}

export function jobOfferView(W, offerId) {
  const o = (W.career && W.career.jobOffers || []).find((x) => x.id === offerId);
  if (!o || !W.clubs[o.clubId]) return null;
  return { ...offerRow(W, o), status: o.status, base: o.base || { wage: o.wage, years: o.years }, boost: o.boost || 0, rounds: o.rounds || 0, final: !!o.final, agreed: !!o.agreed, room: (() => { const r = jobRoom(W, o); return { maxWage: r.maxWage, maxBoost: r.maxBoost, minYears: r.minYears, maxYears: r.maxYears }; })(), budget: W.clubs[o.clubId]?.finance?.transferBudget ?? null };
}
export { teamLevel };

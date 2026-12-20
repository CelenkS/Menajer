// Menajer 26 — scouting: knowledge fog, scouts with judging ability/potential and regional knowledge, assignments,
// reports with ranges and recommendation, attribute ranges for the detailed player search, analyst opposition reports (T4).
//
// Knowledge kn ∈ 0..1 is per player for the USER's club (W.knowledge[pid]); base knowledge is derived, not stored:
//   own squad 1 · same league 0.45 · same country 0.3 · scout region knowledge ×0.5 · famous players 0.4
// Stored knowledge fades 0.08/month toward base (WLF's 1-year memory).
// Fog rules (ui-v2-notes §5): kn < 0.25 → attributes hidden and never match attribute filters;
// range width = round((1−kn)·8) attribute points, stable offset per player+attribute, always contains the true value;
// potential known only with a report or kn ≥ 0.7.
import { eur, clamp, ageOf, noise, snoise, addDays, daysBetween, slotOf, ALL_ATTR, ATTR_TR, ATTR, KEY_ATTR, squadOf, avg, money, loanOf } from './util.js';
import { quality as staffQuality, staffOf } from './staff.js';
import { teamLevel, caOf, paOf, playerValue, marketWage, interestIn, INTEREST_TR } from './valuation.js';
import { askingPrice } from './transfers.js';
import { mail } from './events.js';
import { STYLE_TR } from './jobs.js';
import { rawStars, refLevel, scaleFor } from './stars.js';
import { levelOfCA } from '../world/ability.js';
import { IP_ROLES, OOP_ROLES, roleRatingPhase } from '../match/roles2.js';
import { posFit } from '../match/roles1.js';
/** Opposition report: a keeper below this (scale v2; was 11 on the old CA = 10 × M scale) is called weak. */
const WEAK_GK = levelOfCA(110);
/** Opposition-report threshold tuned on the old scale (CA = 10 × M), on scale v2 (same CA). */
const OT = (t) => levelOfCA(10 * t);

export const MIN_KN_ATTR = 0.25, POT_KN = 0.7;

function S(W) { W.career = W.career || {}; W.career.scouting = W.career.scouting || { assign: [], reports: {}, nextId: 1, regionKnow: {} }; W.knowledge = W.knowledge || {}; return W.career.scouting; }
const userClub = (W) => (W.me && W.me.clubId != null ? W.clubs[W.me.clubId] : null);

/** Base knowledge (derived). */
export function baseKnowledge(W, p) {
  const uc = userClub(W);
  if (!uc) return p.clubId == null ? 0.15 : 0.2;
  if (p.clubId === uc.id) return 1;
  if (loanOf(p) && loanOf(p).fromClubId === uc.id) return 0.9;
  const c = p.clubId != null ? W.clubs[p.clubId] : null;
  let b = 0.12;
  if (c && c.compId === uc.compId) b = 0.45; else if (c && c.country === uc.country) b = 0.3; else if (!c && p.nat === uc.country) b = 0.25;
  const sc = S(W);
  const rk = c ? sc.regionKnow[c.country] || 0 : 0;
  b = Math.max(b, rk * 0.5);
  if ((p.rep && p.rep.world >= 75) || caOf(p) >= 185) b = Math.max(b, 0.4);
  return Math.min(1, b + (uc.facilities?.recruit ?? 10) / 200);
}
export const knowledge = (W, pid) => { const p = W.players[pid]; if (!p) return 0; return Math.max(baseKnowledge(W, p), (W.knowledge && W.knowledge[pid]) || 0); };
function gain(W, pid, g) { S(W); W.knowledge[pid] = clamp(Math.max(W.knowledge[pid] || 0, baseKnowledge(W, W.players[pid])) + g, 0, 1); }

/** Attribute range [lo, hi] or null if hidden. Always contains the true value. */
export function attrRange(W, pid, key, kn = null) {
  const p = W.players[pid]; if (!p || !p.at || p.at[key] == null) return null;
  kn = kn ?? knowledge(W, pid);
  if (kn >= 0.999) return [p.at[key], p.at[key]];
  if (kn < MIN_KN_ATTR) return null;
  const w = Math.max(0, Math.round((1 - kn) * 8));
  const v = p.at[key];
  const off = Math.floor(noise(pid, key, 'off') * (w + 1));
  let lo = clamp(v - off, 1, 20), hi = clamp(lo + w, 1, 20);
  if (hi - lo < w) lo = clamp(hi - w, 1, 20);
  return [lo, hi];
}
/** Rough first impression for a player nobody has watched (shown as a wide estimate, never used by filters):
 * a 9-point window that contains the true value. @returns {[number,number]|null} */
export function roughRange(W, pid, key) {
  const p = W.players[pid]; if (!p || !p.at || p.at[key] == null) return null;
  const w = 8, v = p.at[key], off = Math.floor(noise(pid, key, 'rough') * (w + 1));
  let lo = clamp(v - off, 1, 20); const hi = clamp(lo + w, 1, 20); if (hi - lo < w) lo = clamp(hi - w, 1, 20);
  return [lo, hi];
}
/** CA range (in CA units) for OVR badges; width = max(2, round((1−kn)·20))·… Never hidden. */
export function caRange(W, pid, kn = null) {
  const p = W.players[pid]; kn = kn ?? knowledge(W, pid);
  if (kn >= 0.999) return [Math.round(caOf(p)), Math.round(caOf(p))];
  const w = Math.max(2, Math.round((1 - kn) * 36));
  const off = Math.floor(noise(pid, 'ca') * (w + 1));
  return [Math.round(caOf(p) - off), Math.round(caOf(p) - off + w)];
}
/** Potential range or null (needs report or kn ≥ 0.7). Report estimates are scout-biased; this "true" range is for kn ≥ 0.7. */
export function paRange(W, pid, kn = null) {
  const p = W.players[pid]; kn = kn ?? knowledge(W, pid);
  const rep = S(W).reports[pid];
  if (rep) return rep.paEst;
  if (kn < POT_KN) return null;
  const w = Math.max(4, Math.round((1 - kn) * 50));
  const off = Math.floor(noise(pid, 'pa') * (w + 1));
  return [Math.round(paOf(p) - off), Math.round(paOf(p) - off + w)];
}
/** Suggested display scale for T5 (same as db rating scale). */
/** 0–99 rating shown in lists (same mapping as T5's UI: 0.45·CA + 2). */
export const ovrOf = (ca) => Math.max(25, Math.min(96, Math.round(ca * 0.45 + 2)));


// ---------------- role scouting ----------------
/** Name of a role target {phase:'ip'|'oop', role, g}. */
export const roleName = (t) => (t ? ((t.phase === 'oop' ? OOP_ROLES : IP_ROLES)[t.role]?.name || '') : '');
/** Suitability 0..20 of a world player for a role target. */
export const roleFitOf = (p, t) => roleRatingPhase(p, t.g, t.role, t.phase === 'oop' ? 'oop' : 'ip');
/**
 * Players a role search can find, best fits first: a natural for the position group, within reach of the club
 * (level band around the squad, young players with the potential to grow into it, price inside the budget, not at a
 * club far above ours). Limits come from the user's club, so a third-tier side gets third-tier answers.
 */
export function roleCandidates(W, t, f = {}) {
  const uc = userClub(W); const lvl = uc ? teamLevel(W, uc.id) : 120;
  const budget = uc ? (uc.finance?.transferBudget || 0) : 0;
  const maxV = f.maxValue || Math.max(budget * 1.25, 150000);
  const out = [];
  for (const id in W.players) {
    const p = W.players[id];
    if (!p || p.retired || (uc && p.clubId === uc.id)) continue;
    if (posFit(p.pos, t.g) < 0.75) continue;
    const age = ageOf(W, p);
    if (f.ageMax && age > f.ageMax) continue;
    if (f.ageMin && age < f.ageMin) continue;
    const ca = caOf(p), pa = paOf(p);
    const young = age <= 21 && pa >= lvl - 2 && ca >= lvl - 30;
    if (!young && (ca < lvl - 12 || ca > lvl + 18)) continue;
    if (p.clubId != null) {
      if (playerValue(W, p) > maxV) continue;
      const c = W.clubs[p.clubId]; if (c && teamLevel(W, c.id) > lvl + 24) continue;
    }
    out.push({ id: +id, r: roleFitOf(p, t) });
  }
  return out.sort((a, b) => b.r - a.r).slice(0, 140);
}

// ---------------- scouts & assignments ----------------
/** Scout's daily knowledge gain multiplier: 0.5 + ja/20, times region familiarity 0.6 + 0.4·rk. */
export function scoutSpeed(W, scout, country) {
  const rk = (scout.regions && scout.regions[country]) || 0;
  return (0.5 + (scout.sat.judgingAbility || 1) / 20) * (0.6 + 0.4 * rk);
}
/**
 * Create an assignment (user). kind: 'player' (target=pid) | 'region' (target=country code) | 'comp' (target=compId) |
 * 'nextOpp' | 'focus' (filters only, anywhere in known regions). filters: {slot, ageMax, maxValue, minCa}
 */
export function assign(W, scoutId, kind, target = null, filters = {}, days = 21) {
  const sc = S(W);
  if (scoutId == null) scoutId = pickScout(W, kind, target);
  const s = W.people[scoutId];
  if (!s || s.role !== 'scout' || !W.me || s.clubId !== W.me.clubId) return { ok: false, msg: 'Gözlemci kulübünüzde değil.' };
  if (kind === 'role' && !(target && roleName(target))) return { ok: false, msg: 'Önce bir rol seç.' };
  if (kind === 'player') {
    if (!W.players[target]) return { ok: false, msg: 'Oyuncu yok.' };
    days = Math.min(days, 14);
  }
  const prev = sc.assign.find((a) => a.scoutId === scoutId && !a.done);
  sc.assign = sc.assign.filter((a) => a.scoutId !== scoutId || a.done);
  const a = { id: sc.nextId++, scoutId, kind, target, filters, since: W.date, until: addDays(W.date, days), seen: [], done: false };
  if (kind === 'player') a.knFrom = +knowledge(W, target).toFixed(2);
  sc.assign.push(a);
  const who = kind === 'role' ? `${roleName(target)} arayışı` : kind === 'player' ? W.players[target].name : kind === 'region' ? (W.countries?.[target]?.name || target) : kind === 'comp' ? (W.comps?.[target]?.name || 'lig') : kind === 'nextOpp' ? 'sıradaki rakip' : 'genel tarama';
  return { ok: true, assignment: a, scoutId, msg: `${s.name} göreve çıktı: ${who} (${days} gün).${prev ? ' Önceki görevi bırakıldı.' : ''}` };
}
/**
 * Best scout of the user's club for a job: a free one first, then the one whose job ends soonest; among those the
 * best judge, with region familiarity for the target's country.
 */
export function pickScout(W, kind, target) {
  const uc = userClub(W); if (!uc) return null;
  const list = staffOf(W, uc.id, 'scout'); if (!list.length) return null;
  const sc = S(W);
  const country = kind === 'player' ? (() => { const p = W.players[target]; return p ? (p.clubId != null ? W.clubs[p.clubId].country : p.nat) : uc.country; })() : kind === 'region' ? target : uc.country;
  const busyUntil = (id) => { const a = sc.assign.find((x) => x.scoutId === id && !x.done); return a ? a.until : ''; };
  return list.slice().sort((a, b) => busyUntil(a.id).localeCompare(busyUntil(b.id)) || scoutSpeed(W, b, country) - scoutSpeed(W, a, country))[0].id;
}
export function cancelAssign(W, id) { const sc = S(W); sc.assign = sc.assign.filter((a) => a.id !== id); return { ok: true }; }

function matchesFilter(W, p, f) {
  if (f.slot && slotOf(p) !== f.slot) return false;
  if (f.ageMax && ageOf(W, p) > f.ageMax) return false;
  if (f.ageMin && ageOf(W, p) < f.ageMin) return false;
  if (f.maxValue && playerValue(W, p) > f.maxValue) return false;
  if (f.minCa && caOf(p) < f.minCa - 10) return false; // scouts look around the level, not exactly
  return true;
}
/** Daily scouting work. */
export function daily(W, ctx) {
  const sc = S(W); const rng = ctx.rng;
  const uc = userClub(W);
  for (const a of sc.assign) {
    if (a.done) continue;
    const s = W.people[a.scoutId];
    if (!s || !uc || s.clubId !== uc.id) { a.done = true; continue; }
    if (a.kind === 'player') {
      const p = W.players[a.target]; if (!p) { a.done = true; continue; }
      const country = p.clubId != null ? W.clubs[p.clubId].country : p.nat;
      gain(W, p.id, 0.08 * scoutSpeed(W, s, country));
      if (knowledge(W, p.id) >= 0.85 || a.until <= W.date) { a.done = true; const r = report(W, s.id, p.id); mail(W, ctx, { from: `Gözlemci ${s.name}`, subject: `Rapor: ${p.name} (${r.grade})`, body: r.summary, kind: 'scout', stop: false, refs: { playerId: p.id, reportPid: p.id } }); }
      continue;
    }
    // region / comp / focus / nextOpp: look at several players a day
    let pool = [];
    if (a.kind === 'nextOpp') { const opp = nextOpponent(W, uc.id); if (opp != null) pool = (W.clubs[opp].squad || []).map((id) => W.players[id]); }
    else if (a.kind === 'role') {
      const key = a.id + ':' + W.date.slice(0, 7);
      if (!a._c || a._c.key !== key) Object.defineProperty(a, '_c', { value: { key, list: roleCandidates(W, a.target, a.filters || {}) }, enumerable: false, configurable: true, writable: true });
      const list = a._c.list; const n = list.length ? 3 + Math.round((s.sat.judgingAbility || 8) / 6) : 0;
      // a good judge finds the right players sooner: picks lean to the best fits
      const lean = 1.2 + (s.sat.judgingAbility || 8) / 12;
      for (let i = 0; i < n * 3 && pool.length < n; i++) { const c = list[Math.floor(Math.pow(rng(), lean) * list.length)]; const p = c && W.players[c.id]; if (p && !pool.includes(p)) pool.push(p); }
    }
    else {
      const ids = sc._regionCache && sc._regionCache.key === a.kind + a.target + W.date.slice(0, 7) ? sc._regionCache.ids : null;
      let list = ids;
      if (!list) {
        list = [];
        for (const id in W.players) { const p = W.players[id]; const c = p.clubId != null ? W.clubs[p.clubId] : null; if (a.kind === 'region' ? (c ? c.country === a.target : p.nat === a.target) : a.kind === 'comp' ? c && c.compId === a.target : true) list.push(+id); }
        Object.defineProperty(sc, '_regionCache', { value: { key: a.kind + a.target + W.date.slice(0, 7), ids: list }, enumerable: false, configurable: true, writable: true });
      }
      for (let i = 0; i < 40 && pool.length < 8; i++) { const p = W.players[list[Math.floor(rng() * list.length)]]; if (p && p.clubId !== uc.id && matchesFilter(W, p, a.filters || {})) pool.push(p); }
    }
    const country = a.kind === 'region' ? a.target : uc.country;
    for (const p of pool) { gain(W, p.id, 0.12 * scoutSpeed(W, s, p.clubId != null ? W.clubs[p.clubId].country : country)); if (!a.seen.includes(p.id)) a.seen.push(p.id); }
    if (a.kind === 'region') { s.regions = s.regions || {}; s.regions[a.target] = clamp((s.regions[a.target] || 0) + 0.006 * (0.5 + (s.sat.adaptability || 10) / 20), 0, 1); sc.regionKnow[a.target] = Math.max(sc.regionKnow[a.target] || 0, s.regions[a.target]); }
    if (a.until <= W.date) {
      a.done = true;
      const lvl = teamLevel(W, uc.id);
      let recs;
      if (a.kind === 'role') {
        const ja = s.sat.judgingAbility || 8;
        recs = a.seen.map((id) => W.players[id]).filter(Boolean).map((p) => { const r = report(W, s.id, p.id); r.roleFit = +(roleFitOf(p, a.target) + snoise(s.id, p.id, 'role') * (21 - ja) * 0.12 * (1 - r.kn)).toFixed(1); return r; })
          .filter((r) => r.stars.cur >= 2.5 || r.stars.pot >= 3.5).sort((x, y) => (y.roleFit * 0.45 + y.stars.cur * 0.8 + y.score * 0.4) - (x.roleFit * 0.45 + x.stars.cur * 0.8 + x.score * 0.4));
        // a mix: ready players first, at most half of the list for prospects (21 and under)
        const ready = recs.filter((r) => r.age > 21), young = recs.filter((r) => r.age <= 21);
        const nR = Math.min(ready.length, 8 - Math.min(4, young.length)); const nY = Math.min(young.length, 8 - nR);
        recs = [...ready.slice(0, nR), ...young.slice(0, nY)];
        a.fits = Object.fromEntries(recs.map((r) => [r.pid, r.roleFit]));
      } else recs = a.seen.map((id) => W.players[id]).filter(Boolean).map((p) => report(W, s.id, p.id)).filter((r) => r.stars.cur >= 3 || r.stars.pot >= 4).sort((x, y) => y.score - x.score).slice(0, 8);
      a.recs = recs.map((r) => r.pid);
      mail(W, ctx, { from: `Gözlemci ${s.name}`, subject: a.kind === 'role' ? `${roleName(a.target)} arayışı bitti: ${recs.length} aday` : `Gözlem görevi tamamlandı: ${recs.length} öneri`, body: recs.length ? recs.map((r) => `• ${r.name} (${r.age}, ${r.pos}) — ${r.grade}: ${r.recText}`).join('\n') : `Takım seviyenize (${Math.round(lvl)}) uygun oyuncu bulunamadı.`, kind: 'scout', stop: false, refs: { assignmentId: a.id } });
    }
  }
  sc.assign = sc.assign.filter((a) => !a.done || daysBetween(a.until, W.date) < 30);
}
/** Monthly: knowledge fades toward base for players not watched. */
export function monthly(W) {
  S(W);
  for (const pid in W.knowledge) { const p = W.players[pid]; if (!p) { delete W.knowledge[pid]; continue; } const b = baseKnowledge(W, p); W.knowledge[pid] = Math.max(b, W.knowledge[pid] - 0.08); if (W.knowledge[pid] <= b + 0.01) delete W.knowledge[pid]; }
}
/** Manager's own scouting trip (WLF idea): +0.35 knowledge on up to 20 players of a country, costs a week away. */
export function managerTrip(W, country, pids = []) {
  const uc = userClub(W); if (!uc) return { ok: false, msg: 'Kulübünüz yok.' };
  const sc = S(W);
  if (sc.tripUntil && sc.tripUntil > W.date) return { ok: false, msg: 'Zaten bir gözlem gezisindesiniz.' };
  const ids = pids.length ? pids : Object.keys(W.players).filter((id) => { const p = W.players[id]; return p.clubId != null && W.clubs[p.clubId].country === country; }).slice(0, 20);
  for (const id of ids.slice(0, 20)) gain(W, +id, 0.35);
  sc.regionKnow[country] = Math.max(sc.regionKnow[country] || 0, 0.25);
  sc.tripUntil = addDays(W.date, 7);
  return { ok: true, msg: `${country} gezisi: ${Math.min(20, ids.length)} oyuncu yakından izlendi. Bir hafta boyunca antrenmanları yardımcınız yönetecek.` };
}
function nextOpponent(W, clubId) {
  let best = null, bd = '9999';
  for (const id in W.fixtures || {}) { const f = W.fixtures[id]; if (f.result || f.date < W.date) continue; if ((f.home === clubId || f.away === clubId) && f.date < bd) { bd = f.date; best = f.home === clubId ? f.away : f.home; } }
  return best;
}

// ---------------- reports ----------------
const GRADE = (s) => (s >= 4.5 ? 'A+' : s >= 4 ? 'A' : s >= 3.5 ? 'B+' : s >= 3 ? 'B' : s >= 2.5 ? 'C' : 'D');
const REC = { 'A+': 'Kaçırmayın, hemen teklif yapın', A: 'Kesinlikle alınmalı', 'B+': 'Kadroya katkı verir', B: 'Rotasyon oyuncusu olur', C: 'Seviyemizin altında', D: 'Önermiyorum' };
/**
 * Scout report. Estimates are biased by the scout's judging ability/potential (stable per scout+player) and shrink with
 * knowledge: weak scouts write confident reports about the wrong players (FM truth), but ranges show their uncertainty.
 */
export function report(W, scoutId, pid) {
  const sc = S(W); const s = W.people[scoutId]; const p = W.players[pid];
  const uc = userClub(W); const lvl = uc ? teamLevel(W, uc.id) : 120;
  const kn = knowledge(W, pid);
  const ja = s ? s.sat.judgingAbility || 8 : 6, jp = s ? s.sat.judgingPotential || 8 : 6;
  const biasCa = snoise(scoutId, pid, 'ca') * (21 - ja) * 0.9 * (1 - kn * 0.6);
  const biasPa = snoise(scoutId, pid, 'pa') * (21 - jp) * 1.4 * (1 - kn * 0.5);
  const caE = caOf(p) + biasCa, paE = Math.max(caE, paOf(p) + biasPa);
  const wCa = Math.round(4 + (1 - kn) * 14 + (21 - ja) * 0.3), wPa = Math.round(6 + (1 - kn) * 20 + (21 - jp) * 0.5);
  const cur = clamp(2.5 + (caE - lvl) / 8, 0.5, 5), pot = clamp(2.5 + (paE - lvl) / 8, 0.5, 5);
  const age = ageOf(W, p);
  const score = cur * 0.65 + pot * (age <= 23 ? 0.5 : 0.15) - Math.max(0, age - 29) * 0.25;
  const grade = GRADE(score);
  const keys = KEY_ATTR[slotOf(p)];
  const known = keys.map((k) => [k, attrRange(W, pid, k, kn)]).filter((x) => x[1]);
  const pros = known.filter(([, r]) => (r[0] + r[1]) / 2 >= 14).slice(0, 3).map(([k]) => ATTR_TR[k]);
  const cons = known.filter(([, r]) => (r[0] + r[1]) / 2 <= 9).slice(0, 3).map(([k]) => ATTR_TR[k]);
  if ((p.hid?.inj ?? 10) >= 15 && kn > 0.6) cons.push('Sakatlığa yatkın');
  if ((p.hid?.prof ?? 10) >= 15 && kn > 0.5) pros.push('Çok profesyonel');
  if ((p.hid?.temp ?? 10) <= 6 && kn > 0.5) cons.push('Sinirli mizaç');
  const ask = p.clubId != null ? askingPrice(W, p, uc ? uc.id : null) : { price: 0 };
  const it = uc ? interestIn(W, p, uc) : { v: 0.5 };
  const r = {
    pid, name: p.name, age, pos: p.pos[0], date: W.date, scoutId, scout: s ? s.name : 'Ekip', kn: +kn.toFixed(2),
    caEst: [Math.round(caE - wCa / 2), Math.round(caE + wCa / 2)], paEst: [Math.round(paE - wPa / 2), Math.round(paE + wPa / 2)],
    stars: (() => { const R = uc ? refLevel(W, uc.id) : lvl; const sf = uc ? scaleFor(W, uc.id) : 1; const h = (x) => Math.max(0.5, Math.min(5, Math.round(x * 2) / 2)); const c = h(rawStars(caE, R, sf)); return { cur: c, pot: Math.max(c, h(rawStars(paE, R, sf))) }; })(), grade, recText: REC[grade], score: +score.toFixed(2),
    confidence: kn >= 0.8 ? 'Yüksek' : kn >= 0.5 ? 'Orta' : 'Düşük', pros, cons,
    valueEst: money(playerValue(W, p) * (1 + snoise(scoutId, pid, 'v') * (1 - kn) * 0.3)), askEst: money(ask.price * (1 + snoise(scoutId, pid, 'a') * (1 - kn) * 0.2)),
    wageEst: marketWage(W, p), interest: INTEREST_TR(it.v),
  };
  r.summary = `${p.name} (${age}, ${r.pos}) — ${grade}: ${r.recText}. Şu anki seviye ${r.stars.cur}★, potansiyel ${r.stars.pot}★ (güven: ${r.confidence}). Artıları: ${pros.join(', ') || '-'}. Eksileri: ${cons.join(', ') || '-'}. Tahmini bedel ~${eur(r.askEst)}.`;
  const asg = sc.assign.find((a) => a.kind === 'player' && a.target === pid && a.scoutId === scoutId);
  if (asg && asg.knFrom != null) r.knFrom = asg.knFrom;
  sc.reports[pid] = r;
  return r;
}
/**
 * A report with the LIVE fog: attribute values the club knows now ({key: n | [lo, hi] | null}, the shape T5's
 * attr() cell takes), CA/potential ranges, knowledge now and when the job started, and how many attributes are
 * hidden / ranged / exact. Knowledge fades 0.08 a month, so an old report's attributes widen again.
 */
export function reportView(W, pid) {
  const p = W.players[pid]; if (!p) return null;
  const r = S(W).reports[pid] || null;
  const kn = knowledge(W, pid);
  const at = {}; let hidden = 0, ranged = 0, exact = 0;
  for (const k in p.at || {}) { const x = attrRange(W, pid, k, kn); at[k] = x == null ? null : x[0] === x[1] ? x[0] : x; if (x == null) hidden++; else if (x[0] === x[1]) exact++; else ranged++; }
  return { ...(r || {}), pid, name: p.name, kn: +kn.toFixed(2), knFrom: r && r.knFrom != null ? r.knFrom : null, at, ca: caRange(W, pid, kn), pa: paRange(W, pid, kn),
    width: kn >= 0.999 ? 0 : kn < MIN_KN_ATTR ? null : Math.max(0, Math.round((1 - kn) * 8)), fog: { hidden, ranged, exact }, stale: !!(r && daysBetween(r.date, W.date) > 90) };
}
export const getReport = (W, pid) => S(W).reports[pid] || null;
export const assignments = (W) => S(W).assign.map((a) => {
  const total = Math.max(1, daysBetween(a.since, a.until)), done = clamp(daysBetween(a.since, W.date), 0, total);
  const x = { ...a, scout: W.people[a.scoutId]?.name, recs: (a.recs || []).map((id) => S(W).reports[id]).filter(Boolean), progress: a.done ? 1 : done / total, daysLeft: a.done ? 0 : total - done };
  if (a.kind === 'role') {
    x.roleName = roleName(a.target);
    // while the job runs, the players the scout has liked so far (best fits among those seen)
    if (!a.done) x.top = a.seen.map((id) => W.players[id]).filter(Boolean).map((p) => ({ pid: p.id, fit: roleFitOf(p, a.target) })).sort((p, q) => q.fit - p.fit).slice(0, 5);
  }
  return x;
});
export function scouts(W) {
  const uc = userClub(W); if (!uc) return [];
  return staffOf(W, uc.id, 'scout').map((s) => ({ id: s.id, name: s.name, eye: s.sat.judgingAbility, foresight: s.sat.judgingPotential, network: s.sat.adaptability, q: staffQuality(s), regions: s.regions || {}, busy: S(W).assign.some((a) => a.scoutId === s.id && !a.done) }));
}

// ---------------- detailed player search ----------------
const CACHE = new Map();
export const PRESETS = {
  finisher: { label: 'Bitirici forvet', positions: ['ST'], attrs: [{ k: 'fin', min: 15 }, { k: 'cmp', min: 13 }] },
  winger: { label: 'Hızlı kanat', positions: ['AML', 'AMR', 'ML', 'MR'], attrs: [{ k: 'pac', min: 15 }, { k: 'dri', min: 14 }] },
  youngTalent: { label: 'Genç yetenek', ageMax: 20, potMin: 130 },
  aerialCB: { label: 'Hava hakimi stoper', positions: ['DC'], attrs: [{ k: 'hea', min: 15 }, { k: 'jum', min: 14 }], heightMin: 186 },
  free: { label: 'Bonservissiz', status: 'free' },
};
/**
 * Search players with fog of war. filters:
 *  name, positions[], attrs:[{k,min,max}], overlap (default true: range overlap counts, flagged '~'),
 *  ageMin/ageMax, potMin, valueMin/valueMax, wageMax, contract:'all'|'season'|'year', status:'all'|'listed'|'loan'|'free',
 *  compId, clubId, nat, heightMin, foot:'L'|'R'|'B', reachable, sort:{k,dir}, limit (≤200)
 * @returns {{count:number, rows:object[]}}
 */
export function search(W, filters = {}) {
  const key = W.date + JSON.stringify(filters) + (W.me?.clubId ?? '');
  if (CACHE.has(key)) return CACHE.get(key);
  const f = Object.assign({ overlap: true, limit: 200 }, filters);
  const uc = userClub(W);
  const budget = uc ? (uc.finance?.transferBudget || 0) : 0;
  const name = f.name ? f.name.toLocaleLowerCase('tr') : null;
  const rows = [];
  const season = W.date.slice(5) >= '07-01' ? +W.date.slice(0, 4) + 1 : +W.date.slice(0, 4);
  for (const id in W.players) {
    const p = W.players[id];
    if (uc && p.clubId === uc.id && !f.includeOwn) continue;
    if (name && !p.name.toLocaleLowerCase('tr').includes(name)) continue;
    if (f.positions && f.positions.length && !p.pos.some((x) => f.positions.includes(x))) continue;
    const age = ageOf(W, p);
    if (f.ageMin && age < f.ageMin) continue;
    if (f.ageMax && age > f.ageMax) continue;
    if (f.nat && p.nat !== f.nat && p.nat2 !== f.nat) continue;
    if (f.heightMin && (p.height || 0) < f.heightMin) continue;
    if (f.foot && p.foot !== f.foot) continue;
    const club = p.clubId != null ? W.clubs[p.clubId] : null;
    if (f.compId != null && (!club || club.compId !== f.compId)) continue;
    if (f.clubId != null && p.clubId !== f.clubId) continue;
    if (f.status === 'free' && p.clubId != null) continue;
    if (f.status === 'listed' && !(p.listed && p.listed.transfer) && !(p.happy && p.happy.wantAway)) continue;
    if (f.status === 'loan' && !(p.listed && p.listed.loan)) continue;
    if (f.contract === 'season' && !(p.con && +p.con.until.slice(0, 4) <= season)) continue;
    if (f.contract === 'year' && !(p.con && daysBetween(W.date, p.con.until) <= 365)) continue;
    const value = p.value || playerValue(W, p);
    if (f.valueMin != null && value < f.valueMin) continue;
    if (f.valueMax != null && value > f.valueMax) continue;
    if (f.wageMax != null && p.con && p.con.wage > f.wageMax) continue;
    const kn = knowledge(W, +id);
    let approx = false, ok = true; const ar = {};
    for (const a of f.attrs || []) {
      const r = attrRange(W, +id, a.k, kn);
      if (!r) { ok = false; break; }
      ar[a.k] = r;
      const min = a.min ?? 1, max = a.max ?? 20;
      const strict = r[0] >= min && r[1] <= max;
      const over = r[1] >= min && r[0] <= max;
      if (strict) continue;
      if (f.overlap && over) { approx = true; continue; }
      ok = false; break;
    }
    if (!ok) continue;
    const pr = f.potMin || f.showPot ? paRange(W, +id, kn) : null;
    if (f.potMin && (!pr || pr[1] < f.potMin)) continue;
    if (f.reachable && uc && (value > budget * 2 || interestIn(W, p, uc).v < 0.25)) continue;
    rows.push({ id: +id, name: p.name, age, pos: p.pos, club: club ? club.name : 'Serbest', clubId: p.clubId, nat: p.nat, kn: +kn.toFixed(2), ca: caRange(W, +id, kn), pa: pr, attrs: ar, approx, value, wage: p.con ? p.con.wage : null, until: p.con ? p.con.until : null, listed: !!p.listed, shortlisted: !!(W.ui && W.ui.shortlist && W.ui.shortlist.includes(+id)) });
  }
  const sk = (f.sort && f.sort.k) || (f.attrs && f.attrs[0] ? 'attr:' + f.attrs[0].k : 'ca');
  const dir = (f.sort && f.sort.dir) === 'asc' ? 1 : -1;
  const val = (r) => (sk.startsWith('attr:') ? (r.attrs[sk.slice(5)] ? (r.attrs[sk.slice(5)][0] + r.attrs[sk.slice(5)][1]) / 2 : 0) : sk === 'ca' ? (r.ca[0] + r.ca[1]) / 2 : sk === 'pa' ? (r.pa ? (r.pa[0] + r.pa[1]) / 2 : 0) : r[sk] ?? 0);
  rows.sort((a, b) => (val(a) - val(b)) * dir);
  const out = { count: rows.length, rows: rows.slice(0, Math.min(200, f.limit)), note: 'Gözlemci gönderdikçe aralıklar daralır.' };
  if (CACHE.size > 30) CACHE.clear();
  CACHE.set(key, out);
  return out;
}
/** Saved searches per career (W.ui.searches). */
export function saveSearch(W, name, filters) { W.ui = W.ui || {}; W.ui.searches = (W.ui.searches || []).filter((s) => s.name !== name); W.ui.searches.push({ name, filters }); return { ok: true }; }
export function deleteSearch(W, name) { W.ui.searches = (W.ui.searches || []).filter((s) => s.name !== name); return { ok: true }; }
export function toggleShortlist(W, pid) { W.ui = W.ui || {}; W.ui.shortlist = W.ui.shortlist || []; const i = W.ui.shortlist.indexOf(pid); if (i >= 0) W.ui.shortlist.splice(i, 1); else W.ui.shortlist.push(pid); return { ok: true, on: i < 0 }; }

// ---------------- analyst: opposition report ----------------
/**
 * Pre-match opposition report. Without an analyst the assistant gives formation + form only.
 * Insights = analyst insights count (1 + floor(q/5)); weak analysts (q < 8) may include one misleading insight.
 * Each insight carries a `tip` key the tactics UI can offer as a one-tap instruction.
 */
export function oppositionReport(W, clubId, oppId, rng = null) {
  const opp = W.clubs[oppId]; const sq = squadOf(W, oppId);
  const an = staffOf(W, clubId, 'analyst').sort((a, b) => staffQuality(b) - staffQuality(a))[0];
  const q = an ? staffQuality(an) : 0;
  const n = an ? 1 + Math.floor(q / 5) : 0;
  const by = (s) => sq.filter((p) => slotOf(p) === s).sort((a, b) => caOf(b) - caOf(a));
  const dcs = by('DC').slice(0, 2), fbs = by('FB').slice(0, 2), gk = by('GK')[0];
  const all = [];
  const a2 = (arr, k) => avg(arr, (p) => (p.at && p.at[k]) || 10);
  if (dcs.length && a2(dcs, 'pac') < OT(11)) all.push({ k: 'slowCB', w: OT(11) - a2(dcs, 'pac'), text: 'Stoperleri yavaş: savunma arkasına atılan toplara açıklar.', tip: 'throughBalls' });
  if (dcs.length && (a2(dcs, 'hea') + a2(dcs, 'jum')) / 2 < OT(11.5)) all.push({ k: 'weakAir', w: OT(11.5) - (a2(dcs, 'hea') + a2(dcs, 'jum')) / 2, text: 'Hava toplarında zayıflar: orta ve kornerler etkili olur.', tip: 'crossMore' });
  if (fbs.length && a2(fbs, 'tck') < OT(11)) all.push({ k: 'weakFB', w: OT(11) - a2(fbs, 'tck'), text: 'Bek oyuncuları savunmada zayıf: kanatlardan yüklenin.', tip: 'attackFlanks' });
  if (gk && ((gk.at?.ref || 10) + (gk.at?.one || 10)) / 2 < WEAK_GK) all.push({ k: 'weakGK', w: WEAK_GK - ((gk.at?.ref || 10) + (gk.at?.one || 10)) / 2, text: 'Kalecileri zayıf: uzaktan şut deneyin.', tip: 'shootOnSight' });
  if (a2(sq, 'sta') < OT(11)) all.push({ k: 'lowSta', w: OT(11) - a2(sq, 'sta'), text: 'Kondisyonları düşük: son 20 dakikada tempoyu artırın.', tip: 'lateTempo' });
  if (a2(sq, 'agg') > OT(12.5)) all.push({ k: 'aggressive', w: a2(sq, 'agg') - OT(12.5), text: 'Sert oynuyorlar: top saklayın, duran top fırsatları doğar.', tip: 'keepBall' });
  if (a2(sq, 'pas') < OT(11)) all.push({ k: 'poorPassing', w: OT(11) - a2(sq, 'pas'), text: 'Pas kaliteleri düşük: önde baskı top kazandırır.', tip: 'pressHigh' });
  all.sort((a, b) => b.w - a.w);
  const insights = all.slice(0, n);
  if (an && q < 8 && rng && rng() < 0.5) insights.push({ k: 'misread', text: 'Orta sahada çok kalabalık oynuyorlar; kanatları boş bırakıyorlar.', tip: 'attackFlanks', unsure: true });
  const key = sq.slice().sort((a, b) => caOf(b) - caOf(a)).slice(0, 3).map((p) => ({ id: p.id, name: p.name, pos: p.pos[0] }));
  const mgr = W.people[opp.managerId];
  return { oppId, opp: opp.name, by: an ? an.name : 'Yardımcı antrenör', quality: q, formation: opp.tactics?.formation || '4-4-2', style: mgr ? STYLE_TR[mgr.style] || '' : '', form: opp.board?.form || '', keyPlayers: n ? key : key.slice(0, 1), insights, prepBonus: q > 8 ? +((q - 8) * 0.004).toFixed(3) : 0 };
}
export { ATTR, ALL_ATTR, ATTR_TR };

// Menajer 26 — youth academy: annual intake day, golden generations, mentoring, promotion/release (T4).
import { computeCA } from '../world/ability.js';
import { clamp, gauss, ageOf, seasonEnd, seasonOf, squadOf, money, isHuman } from './util.js';
import { effects } from './staff.js';
import { countryRep, clubWealth, minWage } from './config.js';
import { teamLevel } from './valuation.js';
import { genPlayer } from './playergen.js';
import { mail, news } from './events.js';
import { newsText, L, inBoth } from './text.js';

/** Intake day per country (MM-DD). */
export const INTAKE_DAY = { DEFAULT: '03-20', TR: '03-15', EN: '03-25' };
export const intakeDay = (code) => INTAKE_DAY[code] || INTAKE_DAY.DEFAULT;

/**
 * Generate one club's intake. Quantity: 3 + youth facilities/5 + recruitment/8 + head-of-youth bonus (≈4–9).
 * Quality: PA mean ≈ 0.7·team level + 12 + youth staff/facility bonus + country, sd 18; 4% "cevher" +35 PA;
 * 3% golden generation (+15 PA to the whole intake).
 */
export function intake(W, ctx, clubId) {
  const rng = ctx.rng;
  const club = W.clubs[clubId];
  const fx = effects(W, clubId);
  const fac = club.facilities || { youth: 10, recruit: 10 };
  const n = clamp(Math.round(3 + (fac.youth || 10) / 5 + (fac.recruit || 10) / 8 + fx.youthIntakeCount + gauss(rng) * 0.8 - 2), 2, 10);
  const lvl = teamLevel(W, clubId);
  const golden = rng() < 0.03;
  const paMean = 0.74 * lvl + 17 + fx.youthIntakeCA + (countryRep(W, club.country) - 72) * 0.3 + (golden ? 15 : 0);
  const out = [];
  club.youthSquad = club.youthSquad || [];
  for (let i = 0; i < n; i++) {
    const age = rng() < 0.6 ? 16 : 15;
    let pa = paMean + gauss(rng) * 20; // wide tail: each year a few academies produce a real wonderkid (keeps the top end stocked)
    if (rng() < 0.04) pa += 35;
    pa = clamp(Math.round(pa), 45, 195);
    const ca = clamp(Math.round(pa * (0.42 + rng() * 0.12)), 25, pa);
    const nat = rng() < 0.9 ? club.country : club.country;
    const p = genPlayer(W, rng, { age, ca, pa, nat, clubId, nameFn: ctx.nameFn });
    p.hid.prof = clamp(p.hid.prof + Math.round((fx.q.youth - 10) / 4), 1, 20);
    p.con = { wage: money(minWage(clubWealth(W, club)) * 0.3), until: seasonEnd(seasonOf(W.date) + 3), release: null, bonuses: {}, role: 'youth' };
    p.youthIntake = W.date;
    club.youthSquad.push(p.id);
    out.push(p);
  }
  const best = out.slice().sort((a, b) => b.pa - a.pa)[0];
  const user = (W.me && W.me.clubId != null && W.me.clubId === clubId);
  (W.career.intakeStats = W.career.intakeStats || []).push({ season: seasonOf(W.date), clubId, n, maxPa: best ? best.pa : 0, meanPa: Math.round(out.reduce((s, p) => s + p.pa, 0) / Math.max(1, n)), golden });
  if (W.career.intakeStats.length > 3000) W.career.intakeStats.splice(0, 1000);
  if (user) {
    const yq = fx.q.youth;
    const sts = out.map((p) => starsFromPa(p.pa, lvl, yq, rng));
    const lines = () => out.map((p, i) => { const st = sts[i]; return L(`• ${p.name} (${ageOf(W, p)}, ${p.pos[0]}) — altyapı sorumlusuna göre ${st} potansiyel`, `• ${p.name} (${ageOf(W, p)}, ${p.pos[0]}) — potential ${st} by the head of youth's view`); }).join('\n');
    mail(W, ctx, { ...inBoth(() => ({ from: L('Altyapı sorumlusu', 'Head of youth development'), subject: golden ? L('Altın nesil geliyor!', 'A golden generation is coming!') : L('Altyapı seçmeleri tamamlandı', 'Youth intake complete'), body: L(`Bu yılın altyapı grubu (${n} oyuncu):\n${lines()}\n\nEn umut vadeden isim: ${best.name}.`, `This year's youth intake (${n} players):\n${lines()}\n\nMost promising: ${best.name}.`) })), kind: 'youth', important: true, refs: { clubId } });
    news(W, ctx, Object.assign({ kind: 'youth', clubIds: [clubId], playerIds: out.map((p) => p.id), importance: golden ? 2 : 1 }, newsText('news.youth.intake', { kulup: club.name, oyuncu: best.name, sayi: String(n) }, `${club.name} altyapısından ${n} yeni isim`)));
  }
  return out;
}
/** Youth head's star estimate (judging potential adds noise for weak heads). */
function starsFromPa(pa, lvl, q, rng) {
  const est = pa + gauss(rng) * (21 - q) * 1.2;
  const r = est - lvl;
  const s = r >= 20 ? 5 : r >= 8 ? 4 : r >= -5 ? 3 : r >= -20 ? 2 : 1;
  return '★'.repeat(s) + '☆'.repeat(5 - s);
}

/** Daily: run intakes on each country's intake day (each club once per season). */
export function daily(W, ctx) {
  const md = W.date.slice(5);
  const season = seasonOf(W.date);
  W.career.intakeDone = W.career.intakeDone || {};
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    if (intakeDay(club.country) !== md) continue;
    const key = cid + ':' + season;
    if (W.career.intakeDone[key]) continue;
    W.career.intakeDone[key] = 1;
    intake(W, ctx, +cid);
  }
  if (md === '07-01') W.career.intakeDone = {};
}

/** Monthly: mentoring (pairs set in club.mentors = { youngId: seniorId }). Young player's prof/det drift toward mentor's. */
export function monthly(W, ctx) {
  const rng = (ctx && ctx.rng) || (() => 0.5);
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    for (const yid in club.mentors || {}) {
      const y = W.players[yid], m = W.players[club.mentors[yid]];
      if (!y || !m || y.clubId !== +cid || m.clubId !== +cid) { delete club.mentors[yid]; continue; }
      const step = (a, b) => (b > a ? Math.min(b, a + 0.25) : a);
      y.hid._prof = step(y.hid._prof ?? y.hid.prof, m.hid.prof); y.hid.prof = Math.round(y.hid._prof);
      // mentoring: one point of determination about every 5 months while the mentor's is higher (no fractional state)
      if (y.at && m.at && m.at.det > y.at.det && rng() < 0.2) { y.at.det = Math.min(20, y.at.det + 1); y.ca = computeCA(y); }
    }
  }
}
export function setMentor(W, clubId, youngId, seniorId) {
  const club = W.clubs[clubId]; const y = W.players[youngId], m = W.players[seniorId];
  if (!y || !m || y.clubId !== clubId || m.clubId !== clubId) return { ok: false, msg: 'Oyuncular kulübünüzde olmalı.' };
  if (ageOf(W, y) > 21) return { ok: false, msg: 'Mentorluk 21 yaş ve altı oyuncular içindir.' };
  if (ageOf(W, m) < 24) return { ok: false, msg: 'Mentor en az 24 yaşında olmalı.' };
  club.mentors = club.mentors || {}; club.mentors[youngId] = seniorId;
  return { ok: true, msg: `${m.name}, ${y.name} için ağabeylik yapacak.` };
}

/** Promote a youth player to the senior squad (user action or AI). */
export function promote(W, clubId, pid) {
  const club = W.clubs[clubId];
  if (!(club.youthSquad || []).includes(pid)) return { ok: false, msg: 'Oyuncu altyapıda değil.' };
  club.youthSquad = club.youthSquad.filter((x) => x !== pid);
  club.squad.push(pid);
  const p = W.players[pid];
  if (p.con) { p.con.role = 'youth'; p.con.wage = Math.max(p.con.wage, money(minWage(clubWealth(W, club)))); }
  return { ok: true, msg: `${p.name} A takıma yükseltildi.` };
}

/** Season end (AI): promote ready youngsters, release those who will not make it. User clubs only get advice. */
export function seasonEnd_(W, ctx) {
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    const user = isHuman(W, +cid);
    const lvl = teamLevel(W, +cid);
    for (const pid of (club.youthSquad || []).slice()) {
      const p = W.players[pid]; if (!p) { club.youthSquad = club.youthSquad.filter((x) => x !== pid); continue; }
      const age = ageOf(W, p);
      if (user) continue;
      const size = squadOf(W, +cid).length;
      if (age >= 17 && (p.ca >= lvl - 28 || (age >= 18 && size < 22 && p.ca >= lvl - 45) || (age >= 18 && p.pa >= lvl - 5 && size < 28))) promote(W, +cid, pid);
      else if (age >= 19) {
        club.youthSquad = club.youthSquad.filter((x) => x !== pid);
        // most released academy players leave professional football; only real prospects (PA ≥ level − 10 and ≥ 120, CA ≥ 75) enter the free market
        if (p.pa < Math.max(lvl - 10, 120) || p.ca < 75) { delete W.players[pid]; if (W.knowledge) delete W.knowledge[pid]; continue; }
        p.clubId = null; p.con = null; p.freeSince = W.date;
      }
    }
    if ((club.youthSquad || []).length > 22) {
      const ys = club.youthSquad.map((id) => W.players[id]).sort((a, b) => a.pa - b.pa);
      while (club.youthSquad.length > 22) { const p = ys.shift(); club.youthSquad = club.youthSquad.filter((x) => x !== p.id); delete W.players[p.id]; if (W.knowledge) delete W.knowledge[p.id]; }
    }
  }
  void ctx;
}
export { seasonEnd_ as seasonEnd };

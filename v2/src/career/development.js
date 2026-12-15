// Menajer 26 — player development and decline (T4).
// Weekly growth toward PA: age curve × personality × playing time × coaches (by trained area) × facilities × league ×
// individual intensity, with noise. Decline from ~30, physical attributes first. Every week stores a "why" record so
// the UI can say: "+2 Pas bu ay: antrenör 4★, odak Teknik, 820 dakika" (competitors.md §3b-E).
import { clamp, ageOf, gauss, slotOf, AREA_ATTR, KEY_ATTR, ATTR, ALL_ATTR, month } from './util.js';
import { effects } from './staff.js';
import { clubWealth } from './config.js';
import { isInjured } from './injuries.js';
import { INTENSITY, ensure as ensureTraining } from './training.js';

/** Fraction of the (PA − CA) gap closed per year at multiplier 1, by age. */
export const GROW = (age) => (age <= 16 ? 0.17 : age <= 18 ? 0.21 : age <= 20 ? 0.2 : age === 21 ? 0.17 : age === 22 ? 0.14 : age === 23 ? 0.11 : age === 24 ? 0.085 : age === 25 ? 0.065 : age === 26 ? 0.045 : age === 27 ? 0.03 : age === 28 ? 0.015 : 0);
/** CA points lost per year from age (before natural fitness / professionalism modifiers). */
export const DECLINE = (age) => (age <= 29 ? 0 : age === 30 ? 1.5 : age === 31 ? 2.5 : age === 32 ? 3.5 : age === 33 ? 5 : age === 34 ? 6.5 : age === 35 ? 8 : 10);
/** Key-attribute points per CA point (db scale: 17 CA ≈ 1 key attribute point). */
export const ATTR_PER_CA = 0.058;
/** "Full-time" minutes in the rolling playing-time window (≈ 90 min/week steady state with 0.88 weekly decay). */
export const FULL_MINS = 650;

/** Record match minutes (called by onMatch). */
export function recordMinutes(p, mins, started) {
  p.pt = p.pt || { recent: 0, hist: [] };
  p.pt.recent += mins;
  p.pt.n = (p.pt.n || 0) + 1; p.pt.apps = (p.pt.apps || 0) + (mins > 0 ? 1 : 0); p.pt.starts = (p.pt.starts || 0) + (started ? 1 : 0); p.pt.mins = (p.pt.mins || 0) + mins;
  p.pt.hist.push(started ? 2 : mins > 0 ? 1 : 0);
  if (p.pt.hist.length > 20) p.pt.hist.shift();
}

/** Personality multiplier from professionalism and determination (1.0 at 10/10, 1.45 at 20/20, 0.6 at 1/1). */
export function personalityMult(p) {
  const prof = p.hid?.prof ?? 10, det = (p.at && p.at.det) || 10;
  return 0.55 + (0.6 * prof + 0.4 * det) / 20 * 0.9;
}

/**
 * Compute this week's development multipliers and CA delta for one player (pure; no mutation).
 * @returns {{delta:number, grow:number, decline:number, why:object}}
 */
export function weekDelta(W, p, fx, rng) {
  const age = ageOf(W, p);
  const ca = p.ca ?? 100, pa = Math.max(p.pa ?? ca, ca);
  const club = p.clubId != null ? W.clubs[p.clubId] : null;
  const injured = isInjured(W, p);
  const youthTeam = club && (club.youthSquad || []).includes(p.id);
  // playing time
  let r = (p.pt ? p.pt.recent : 0) / FULL_MINS;
  if (youthTeam || age <= 18) r = Math.max(r, 0.55);
  const ptF = age <= 23 ? 0.5 + 0.55 * Math.min(1, r) : 0.75 + 0.25 * Math.min(1, r);
  // coaches by trained area
  let coachF = 1, tot = 0;
  if (p.tp) { let acc = 0; for (const k in p.tp) { if (k.startsWith('focus:')) continue; const a = k; if (fx && fx.train[a] != null) { acc += p.tp[k] * fx.train[a]; tot += p.tp[k]; } } if (tot > 0) coachF = acc / tot; }
  if (!club) coachF = 0.8;
  if (fx && age <= 19) coachF *= fx.youthDev;
  const facF = club ? (youthTeam ? 0.85 + ((club.facilities?.youth) || 10) / 66 : fx.facilities) : 0.85;
  const leagueF = club && age <= 23 ? clamp(1 + 0.03 * Math.log2(Math.max(0.01, clubWealth(W, club))), 0.9, 1.08) : 1;
  const ind = club && club.training && club.training.ind[p.id];
  const intF = ind && ind.intensity ? INTENSITY[ind.intensity].dev : 1;
  const persF = personalityMult(p);
  const grow = injured ? 0 : GROW(age) * (pa - ca) * persF * ptF * coachF * facF * leagueF * intF / 52 * clamp(1 + 0.6 * gauss(rng), 0, 2.6);
  // decline: natural fitness and professionalism slow it; long injuries speed it
  const nat = (p.at && p.at.nat) || 10, prof = p.hid?.prof ?? 10;
  let decline = DECLINE(age) * clamp(1.3 - (nat + prof) / 40 * 0.6, 0.7, 1.3) / 52;
  if (injured && p.inj.days >= 60) decline += 0.04;
  const delta = grow - decline;
  return { delta, grow, decline, why: { ptF: +ptF.toFixed(2), coachF: +coachF.toFixed(2), facF: +facF.toFixed(2), persF: +persF.toFixed(2), leagueF: +leagueF.toFixed(2), intF, mins: Math.round(p.pt ? p.pt.recent : 0) } };
}

/**
 * Distribute a CA change over attributes. Growth: key attributes of the slot ×2, trained areas ×1.5, focus ×3.
 * Decline: physical ×3 first, technical ×1, mental may still rise slightly (experience).
 */
export function applyCaDelta(p, delta, focusWeights = null) {
  if (!p.at) { p.ca = clamp((p.ca ?? 100) + delta, 1, 200); return; }
  const slot = slotOf(p), gk = slot === 'GK';
  const key = new Set(KEY_ATTR[slot] || []);
  const w = {};
  for (const k of ALL_ATTR) {
    if (p.at[k] == null) continue;
    const isGkAttr = ATTR.gk.includes(k);
    if (gk !== isGkAttr && !ATTR.ment.includes(k) && !ATTR.phys.includes(k)) { w[k] = 0.15; continue; }
    let x = key.has(k) ? 2 : 0.6;
    if (delta >= 0) { if (focusWeights && focusWeights[k]) x *= 1 + focusWeights[k]; if (k === 'nat') x *= 0.4; }
    else { x = ATTR.phys.includes(k) ? (k === 'str' ? 1 : 3) : ATTR.ment.includes(k) ? -0.3 : 1; }
    w[k] = x;
  }
  const ws = Object.values(w); const mean = ws.reduce((s, x) => s + Math.abs(x), 0) / Math.max(1, ws.length);
  p.atx = p.atx || {};
  for (const k in w) {
    const d = delta * ATTR_PER_CA * (w[k] / mean);
    const acc = (p.atx[k] || 0) + d;
    const whole = acc >= 1 ? Math.floor(acc) : acc <= -1 ? Math.ceil(acc) : 0;
    if (whole) {
      const nv = clamp(p.at[k] + whole, 1, 20);
      p.atx[k] = nv === p.at[k] + whole ? acc - whole : 0;
      p.at[k] = nv;
    } else p.atx[k] = acc;
  }
  p.ca = clamp((p.ca ?? 100) + delta, 1, 200);
}

function focusWeightsFrom(p) {
  const fw = {};
  if (!p.tp) return fw;
  let tot = 0; for (const k in p.tp) tot += p.tp[k];
  if (!tot) return fw;
  for (const k in p.tp) {
    const share = p.tp[k] / tot;
    if (k.startsWith('focus:')) { const f = k.slice(6); const attrs = AREA_ATTR[f] || [f]; for (const a of attrs) fw[a] = (fw[a] || 0) + share * 3; }
    else for (const a of AREA_ATTR[k] || []) fw[a] = (fw[a] || 0) + share * 1.5;
  }
  return fw;
}

/** Weekly processor: development for all players, playing-time window decay, monthly "why" log. */
export function weekly(W, ctx) {
  const rng = ctx.rng;
  const fxCache = {};
  const logMonth = month(W.date) !== month(addDaysLocal(W.date, -7));
  for (const id in W.players) {
    const p = W.players[id];
    if (p.retired) continue;
    const fx = p.clubId != null ? (fxCache[p.clubId] = fxCache[p.clubId] || effects(W, p.clubId)) : null;
    const r = weekDelta(W, p, fx, rng);
    const before = p.ca ?? 100;
    applyCaDelta(p, r.delta, focusWeightsFrom(p));
    if ((p.pa ?? 0) < p.ca) p.pa = Math.round(p.ca);
    p.devAcc = (p.devAcc || 0) + (p.ca - before);
    p.lastWhy = r.why;
    if (p.pt) p.pt.recent *= 0.88;
    p.tpLast = p.tp; p.tp = {};
    if (logMonth) {
      p.devHist = p.devHist || [];
      p.devHist.push({ m: W.date.slice(0, 7), d: +(p.devAcc || 0).toFixed(2), ...r.why });
      if (p.devHist.length > 24) p.devHist.shift();
      p.devAcc = 0;
    }
  }
}
function addDaysLocal(s, n) { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/** Plain-Turkish explanation of the last month for the player profile. */
export function explainDev(W, p) {
  const h = (p.devHist || []).slice(-1)[0] || { d: 0, ...(p.lastWhy || {}) };
  const parts = [];
  if (h.mins != null) parts.push(`${h.mins} dakika (son haftalar)`);
  if (h.coachF) parts.push(`antrenör etkisi ${h.coachF >= 1 ? '+' : '−'}%${Math.abs(Math.round((h.coachF - 1) * 100))}`);
  if (h.persF) parts.push(`kişilik ${h.persF >= 1 ? '+' : '−'}%${Math.abs(Math.round((h.persF - 1) * 100))}`);
  if (h.facF) parts.push(`tesis ${h.facF >= 1 ? '+' : '−'}%${Math.abs(Math.round((h.facF - 1) * 100))}`);
  return { delta: h.d, text: `${h.d >= 0 ? 'Gelişim' : 'Düşüş'} ${Math.abs(h.d).toFixed(1)} puan: ` + parts.join(', ') };
}

/**
 * Season-end retirements. Older and weaker players retire; unemployed veterans retire sooner.
 * Returns list of retired player ids.
 */
export function retirements(W, ctx) {
  const rng = ctx.rng; const out = [];
  for (const id in W.players) {
    const p = W.players[id]; const age = ageOf(W, p);
    if (age < 32) continue;
    let pr = age >= 38 ? 1 : age >= 34 ? 0.3 + (age - 34) * 0.18 : 0.06;
    if (p.clubId == null) pr += 0.35;
    if ((p.ca ?? 100) < 70) pr += 0.15;
    if (W.me && p.clubId === W.me.clubId && p.con && p.con.until > W.date && age < 36) pr *= 0.3;
    if (rng() < pr) { out.push(+id); retire(W, p); }
  }
  return out;
}
export function retire(W, p) {
  if (p.clubId != null) { const c = W.clubs[p.clubId]; if (c) { c.squad = (c.squad || []).filter((x) => x !== p.id); c.youthSquad = (c.youthSquad || []).filter((x) => x !== p.id); } }
  if (p.loan && p.loan.from != null) { const f = W.clubs[p.loan.from]; if (f) f.loanedOut = (f.loanedOut || []).filter((x) => x !== p.id); }
  (W.career.retired = W.career.retired || []).push({ id: p.id, name: p.name, date: W.date, clubId: p.clubId });
  if (W.career.retired.length > 400) W.career.retired.shift();
  delete W.players[p.id];
  if (W.knowledge) delete W.knowledge[p.id];
}
export { ensureTraining };

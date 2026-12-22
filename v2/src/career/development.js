// Menajer 26 — player development and decline (T4).
// Weekly growth toward PA: age curve × personality × playing time × coaches (by trained area) × facilities × league ×
// individual intensity, with noise. Decline from ~30, physical attributes first. Every week stores a "why" record so
// the UI can say: "+2 Pas bu ay: antrenör 4★, odak Teknik, 820 dakika" (competitors.md §3b-E).
import { clamp, ageOf, gauss, slotOf, AREA_ATTR, ATTR, ALL_ATTR, month, loanOf } from './util.js';
import { POS_WEIGHTS, computeCA, CA_PER_POINT } from '../world/ability.js';
import { effects } from './staff.js';
import { clubWealth } from './config.js';
import { isInjured } from './injuries.js';
import { INTENSITY, ensure as ensureTraining } from './training.js';

/** Fraction of the (PA − CA) gap closed per year at multiplier 1, by age. */
export const GROW = (age) => (age <= 16 ? 0.15 : age <= 18 ? 0.18 : age <= 20 ? 0.17 : age === 21 ? 0.15 : age === 22 ? 0.13 : age === 23 ? 0.11 : age === 24 ? 0.09 : age === 25 ? 0.075 : age === 26 ? 0.06 : age === 27 ? 0.045 : age === 28 ? 0.03 : age === 29 ? 0.012 : 0);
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
const r2 = (x) => Math.round(x * 100) / 100;
// per-club caches: youth-squad membership (keyed by array identity + length) and the league wealth factor (monthly)
const YS = new WeakMap(), WF = new WeakMap();
function inYouth(club, id) {
  const ys = club.youthSquad; if (!ys || !ys.length) return false;
  let c = YS.get(club);
  if (!c || c.ref !== ys || c.n !== ys.length) { c = { ref: ys, n: ys.length, set: new Set(ys) }; YS.set(club, c); }
  return c.set.has(id);
}
function wealthF(W, club) {
  const m = W.date.slice(0, 7); let c = WF.get(club);
  if (!c || c.m !== m) { c = { m, v: clamp(1 + 0.03 * Math.log2(Math.max(0.01, clubWealth(W, club))), 0.9, 1.08) }; WF.set(club, c); }
  return c.v;
}
export function weekDelta(W, p, fx, rng, withWhy = true) {
  const age = ageOf(W, p);
  const ca = p.ca ?? 100, pa = Math.max(p.pa ?? ca, ca);
  const club = p.clubId != null ? W.clubs[p.clubId] : null;
  const injured = isInjured(W, p);
  const youthTeam = club && inYouth(club, p.id);
  // playing time
  let r = (p.pt ? p.pt.recent : 0) / FULL_MINS;
  if (youthTeam || age <= 18) r = Math.max(r, 0.55);
  const ptF = age <= 23 ? 0.5 + 0.55 * Math.min(1, r) : 0.75 + 0.25 * Math.min(1, r);
  // coaches by trained area
  let coachF = 1, tot = 0;
  const tps = teamTp(W, p);
  if (tps) { let acc = 0; for (const a in tps) { if (fx && fx.train[a] != null) { acc += tps[a] * fx.train[a]; tot += tps[a]; } } if (tot > 0) coachF = acc / tot; }
  if (!club) coachF = 0.8;
  if (fx && age <= 19) coachF *= fx.youthDev;
  const facF = club ? (youthTeam ? 0.85 + ((club.facilities?.youth) || 10) / 66 : fx.facilities) : 0.85;
  const leagueF = club && age <= 23 ? wealthF(W, club) : 1;
  const ind = club && club.training && club.training.ind[p.id];
  // intensity: the team setting (Hafif −16% / Yoğun +16%, as the training screen says) times the player's own
  const teamInt = club && club.training && INTENSITY[club.training.intensity] ? INTENSITY[club.training.intensity].dev : 1;
  const intF = teamInt * (ind && ind.intensity ? INTENSITY[ind.intensity].dev : 1);
  // training volume: the rolling ~7-day team training points (a normal in-season week ≈ 11–24). Below 11 growth from
  // training thins out, down to 60% for a squad that only rests (age and playing time still count); never above 1
  let volF = 1;
  if (club && !youthTeam && tps) { let tp = 0; for (const a in tps) tp += tps[a]; volF = clamp(0.6 + 0.4 * tp / 11, 0.6, 1); }
  const persF = personalityMult(p);
  const grow = injured ? 0 : GROW(age) * (pa - ca) * persF * ptF * coachF * facF * leagueF * intF * volF / 52 * clamp(1 + 0.6 * gauss(rng), 0, 2.6);
  // decline: natural fitness and professionalism slow it; long injuries speed it
  const nat = (p.at && p.at.nat) || 10, prof = p.hid?.prof ?? 10;
  let decline = DECLINE(age) * clamp(1.3 - (nat + prof) / 40 * 0.6, 0.7, 1.3) / 52;
  if (injured && p.inj.days >= 60) decline += 0.04;
  const delta = grow - decline;
  // the explanation object is only built when asked for (user-country players, monthly log): saves allocation/GC
  return { delta, grow, decline, why: withWhy ? { ptF: r2(ptF), coachF: r2(coachF), facF: r2(facF), persF: r2(persF), leagueF: r2(leagueF), intF: r2(intF), volF: r2(volF), mins: Math.round(p.pt ? p.pt.recent : 0) } : null };
}

/**
 * Distribute a CA change over attributes. Growth: key attributes of the slot ×2, trained areas ×1.5, focus ×3.
 * Decline: physical ×3 first, technical ×1, mental may still rise slightly (experience).
 */
export function applyCaDelta(p, delta, focusWeights = null, rng = null) {
  if (!p.at) { p.ca = clamp((p.ca ?? 100) + delta, 1, 200); return; }
  if (p.atx) delete p.atx; // older saves: fractional carry is no longer kept (smaller saves)
  const pos = (p.pos && p.pos[0]) || 'MC';
  const base = baseWeights(pos, delta >= 0);
  const keys = base.keys, bw = base.w, pw = base.pw, at = p.at;
  const w = WBUF; let dot = 0;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (at[k] == null) { w[i] = 0; continue; }
    let x = bw[i];
    if (delta >= 0 && focusWeights) { const f = focusWeights[k]; if (f) x *= 1 + f; }
    // attributes already at the ceiling/floor cannot carry the change
    if ((delta > 0 && at[k] >= 20 && x > 0) || (delta < 0 && at[k] <= 1 && x > 0)) x = 0;
    w[i] = x; dot += pw[i] * x;
  }
  if (dot <= 0) return;
  // d_k = c·w_k would move the position's weighted mean by delta/CA_PER_POINT (T1: CA = CA_PER_POINT × weighted mean + offset). Attributes are
  // integers, so instead of storing fractional carry per attribute (≈0.8 MB per save), whole points are sampled:
  // the expected change of every attribute is exactly c·w_k (unbiased), with no per-player state.
  const c = delta * base.pwSum / (CA_PER_POINT * dot);
  const R = rng || hashRng(p.id * 7919 + (++HC) * 104729);
  let changed = false;
  for (const sign of [1, -1]) {
    let tot = 0;
    for (let i = 0; i < keys.length; i++) { const v = c * w[i] * sign; if (v > 0) tot += v; }
    if (tot <= 0) continue;
    let n = Math.floor(tot); if (R() < tot - n) n++;
    for (let j = 0; j < n; j++) {
      let r = R() * tot, i = 0;
      for (; i < keys.length; i++) { const v = c * w[i] * sign; if (v > 0) { r -= v; if (r <= 0) break; } }
      if (i >= keys.length) i = keys.length - 1;
      const k = keys[i]; const step = sign;
      const nv = clamp(at[k] + step, 1, 20);
      if (nv !== at[k]) { at[k] = nv; changed = true; }
    }
  }
  if (changed) p.ca = computeCA(p);
}
let HC = 0;
/** Small deterministic generator for callers without a seeded stream (tests, UI previews). */
function hashRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; s ^= s >>> 13; return ((s >>> 0) % 1e6) / 1e6; };
}

const BASE_W = {};
const WBUF = new Float64Array(64);
/**
 * Static per-position weights, computed once. Growth follows T1's position importance (POS_WEIGHTS) with a floor
 * so every attribute moves a little; decline hits physical attributes first, technique slower, mental may still rise.
 */
function baseWeights(pos, grow) {
  const k0 = pos + (grow ? '+' : '-');
  if (BASE_W[k0]) return BASE_W[k0];
  const P = POS_WEIGHTS[pos] || POS_WEIGHTS.MC; const gk = pos === 'GK';
  const keys = [], w = [], pw = []; let pwSum = 0;
  for (const k of ALL_ATTR) {
    const isGkAttr = ATTR.gk.includes(k);
    const imp = P[k] || 0; pwSum += imp;
    if (gk !== isGkAttr && !ATTR.ment.includes(k) && !ATTR.phys.includes(k)) { keys.push(k); w.push(grow ? 0.05 : 0); pw.push(imp); continue; }
    let x;
    if (grow) { x = 0.25 + imp * 1.5; if (k === 'nat') x *= 0.4; }
    else x = ATTR.phys.includes(k) ? (k === 'str' ? 1 : 3) : ATTR.ment.includes(k) ? -0.3 : 1;
    keys.push(k); w.push(x); pw.push(imp);
  }
  return (BASE_W[k0] = { keys, w, pw, pwSum });
}
/** The club's rolling team-training points relevant to this player (goalkeepers get the GK variant). */
export function teamTp(W, p) {
  const t = p.clubId != null && W.clubs[p.clubId] && W.clubs[p.clubId].training;
  if (!t) return null;
  return p.pos && p.pos[0] === 'GK' ? t.tpGk : t.tpOut;
}
function focusWeightsFrom(W, p) {
  const fw = {};
  const team = teamTp(W, p) || {}; const own = p.tp || {};
  let tot = 0; for (const k in team) tot += team[k]; for (const k in own) tot += own[k];
  if (!tot) return fw;
  const all = Object.assign({}, team, own);
  for (const k in all) {
    const share = all[k] / tot;
    if (k.startsWith('focus:')) { const f = k.slice(6); const attrs = AREA_ATTR[f] || [f]; for (const a of attrs) fw[a] = (fw[a] || 0) + share * 3; }
    else for (const a of AREA_ATTR[k] || []) fw[a] = (fw[a] || 0) + share * 1.5;
  }
  return fw;
}

/** Weekly processor: development for all players, playing-time window decay, monthly "why" log. */
export function weekly(W, ctx) { runDev(W, ctx, -1); }
/**
 * Sharded variant registered as a DAILY processor: each day handles the players whose id % 7 matches the
 * day number, so every player still develops exactly once a week but the cost is spread evenly (no Monday spike).
 */
export function daily(W, ctx) { runDev(W, ctx, Math.floor(Date.parse(W.date + 'T12:00:00Z') / 864e5) % 7); }
const SHARDS = new WeakMap();
/** Player ids of one shard (id % 7). The index is rebuilt on shard 0 days or when missing; new players join within a week. */
function shardIds(W, shard) {
  if (shard < 0) return Object.keys(W.players);
  let c = SHARDS.get(W);
  if (!c || (shard === 0 && c.date !== W.date) || c.ref !== W.players) {
    const sh = [[], [], [], [], [], [], []];
    for (const id in W.players) sh[id % 7].push(+id);
    c = { date: W.date, ref: W.players, sh }; SHARDS.set(W, c);
  }
  return c.sh[shard];
}
/**
 * Players the user can see in detail: his squad and academy, his players out on loan, his shortlist and players his
 * scouts know well (knowledge ≥ 0.5). Built once per call.
 */
export function visibleSet(W) {
  const set = new Set();
  const me = W.me && W.me.clubId != null ? W.clubs[W.me.clubId] : null;
  if (me) { for (const id of me.squad || []) set.add(+id); for (const id of me.youthSquad || []) set.add(+id); for (const id of me.loanedOut || []) set.add(+id); }
  for (const id of (W.ui && W.ui.shortlist) || []) set.add(+id);
  if (W.knowledge) for (const id in W.knowledge) if (W.knowledge[id] >= 0.5) set.add(+id);
  return set;
}
function runDev(W, ctx, shard) {
  const rng = ctx.rng;
  const fxCache = {}, fwCache = {};
  const ym = W.date.slice(0, 7);
  // level of detail: players outside the user's country develop every 4th week with a 4× step (same expectation)
  const wk = Math.floor(Date.parse(W.date + 'T12:00:00Z') / 6048e5);
  const uc = W.me && W.me.clubId != null && W.clubs[W.me.clubId] ? W.clubs[W.me.clubId].country : null;
  const vis = visibleSet(W);
  for (const id of shardIds(W, shard)) {
    const p = W.players[id];
    if (!p || p.retired) continue;
    const club = p.clubId != null ? W.clubs[p.clubId] : null;
    const full = shard < 0 || (club ? club.country === uc : p.nat === uc);
    if (!full && (wk + id) % 4) continue;
    const k = full ? 1 : 4;
    const logMonth = !p.devHist || !p.devHist.length || p.devHist[p.devHist.length - 1].m !== ym;
    const fx = p.clubId != null ? (fxCache[p.clubId] = fxCache[p.clubId] || effects(W, p.clubId)) : null;
    const seen = vis.has(id);
    const r = weekDelta(W, p, fx, rng, seen);
    // attributes are integers: the weekly change is pooled and distributed once it is worth ≥0.5 CA (same expected
    // outcome, ~10× cheaper on a 30k-player world)
    const pend = (p.devPend || 0) + r.delta * k;
    if (pend >= 0.5 || pend <= -0.5) {
      // focus weights depend only on the club's team training unless the player has individual focus points
      let fw;
      if (p.tp || p.clubId == null) fw = focusWeightsFrom(W, p);
      else { const key = p.clubId + (p.pos && p.pos[0] === 'GK' ? 'g' : 'o'); fw = fwCache[key] || (fwCache[key] = focusWeightsFrom(W, p)); }
      applyCaDelta(p, pend, fw, rng); p.devPend = 0;
    } else p.devPend = pend;
    if ((p.pa ?? 0) < p.ca) p.pa = Math.round(p.ca);
    p.devAcc = (p.devAcc || 0) + r.delta * k;
    if (r.why) p.lastWhy = r.why; else if (p.lastWhy) delete p.lastWhy;
    if (p.pt) p.pt.recent *= k === 1 ? 0.88 : 0.59969536;
    p.tp = null;
    if (logMonth) {
      // full monthly history (12 rows with the "why") only for players the user can see in detail; everyone else
      // keeps one compact row {m, d} (save size: ≈0.9 MB less on the real world)
      if (seen) {
        p.devHist = p.devHist || [];
        p.devHist.push(Object.assign({ m: ym, d: r2(p.devAcc || 0) }, r.why));
        if (p.devHist.length > 12) p.devHist.shift();
      } else p.devHist = [{ m: ym, d: r2(p.devAcc || 0) }];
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
    // long-unemployed young/mid-career free agents drop out of professional football
    if (age < 32) { if (p.clubId == null && p.freeSince && (Date.parse(W.date) - Date.parse(p.freeSince)) > 360 * 864e5 && rng() < 0.6) { out.push(+id); retire(W, p); } continue; }
    let pr = age >= 38 ? 1 : age >= 34 ? 0.3 + (age - 34) * 0.18 : 0.06;
    if (p.clubId == null) pr += 0.35;
    if (p.clubId == null && p.freeSince && (Date.parse(W.date) - Date.parse(p.freeSince)) > 300 * 864e5) pr += 0.3;
    if ((p.ca ?? 100) < 90) pr += 0.15;
    if ((W.me && W.me.clubId != null && p.clubId === W.me.clubId) && p.con && p.con.until > W.date && age < 36) pr *= 0.3;
    if (rng() < pr) { out.push(+id); retire(W, p); }
  }
  return out;
}
export function retire(W, p) {
  if (p.clubId != null) { const c = W.clubs[p.clubId]; if (c) { c.squad = (c.squad || []).filter((x) => x !== p.id); c.youthSquad = (c.youthSquad || []).filter((x) => x !== p.id); } }
  if (loanOf(p) && loanOf(p).fromClubId != null) { const f = W.clubs[loanOf(p).fromClubId]; if (f) f.loanedOut = (f.loanedOut || []).filter((x) => x !== p.id); }
  (W.career.retired = W.career.retired || []).push({ id: p.id, name: p.name, date: W.date, clubId: p.clubId });
  if (W.career.retired.length > 400) W.career.retired.shift();
  delete W.players[p.id];
  if (W.knowledge) delete W.knowledge[p.id];
}
export { ensureTraining };

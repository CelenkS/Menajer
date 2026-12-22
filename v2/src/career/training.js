// Menajer 26 — training: weekly schedule, sessions, intensity, individual focus, workload, sharpness, familiarity (T4).
// Rules made visible to the player (ui-v2-notes §4): each session states ETKİSİ and BEDELİ; injury risk from training
// load only exists when the DAILY load is above 4; individual intensity: Hafif dev −16% risk −25%, Yoğun dev +16% risk +70%.
import { clamp, addDays, dow, slotOf, AREAS, daysBetween } from './util.js';
import { effects } from './staff.js';
import { inflict, isInjured, riskMult } from './injuries.js';
import { trainDay, evaluate, famWord, SESSION_UNITS, AREA_DEF } from './familiarity.js';

/** Most sessions a day (3 slots). */
export const MAX_SESSIONS = 3;

/** Session catalogue. load: 0..3 per slot. areas: training points per area. */
export const SESSIONS = {
  attack: { n: 'Hücum', load: 2, areas: { attack: 1 }, fx: 'Bitiricilik, topsuz oyun, soğukkanlılık', cost: 'Orta yük' },
  defence: { n: 'Savunma', load: 2, areas: { defence: 1 }, fx: 'Top kapma, markaj, pozisyon alma', cost: 'Orta yük' },
  technical: { n: 'Teknik', load: 2, areas: { technical: 1 }, fx: 'Pas, ilk kontrol, teknik, orta', cost: 'Orta yük' },
  tactical: { n: 'Taktik', load: 1, areas: { tactical: 1 }, fx: 'Karar verme, takım oyunu; taktiğin bütün alanlarında ve oyuncu rollerinde uyum artar', cost: 'Hafif yük' },
  physical: { n: 'Fiziksel', load: 3, areas: { physical: 1 }, fx: 'Hız, dayanıklılık, güç', cost: 'Ağır yük: kondisyon belirgin düşer' },
  setpiece: { n: 'Duran top', load: 1, areas: { setpiece: 1 }, fx: 'Frikik, korner, kafa; duran top uyumu (hücum ve savunma) artar', cost: 'Hafif yük' },
  matchPrep: { n: 'Maç hazırlığı', load: 1, areas: { tactical: 0.4 }, prep: true, fx: 'Rakibe özel hazırlık (maça 3 gün kala geçerli); savunma şekli, pres ve geçiş uyumu artar', cost: 'Hafif yük, gelişime katkısı az' },
  mental: { n: 'Zihinsel', load: 1, areas: { mental: 1 }, fx: 'Kararlılık, konsantrasyon, liderlik', cost: 'Hafif yük' },
  teamBond: { n: 'Takım kaynaşması', load: 1, areas: { mental: 0.3 }, cohesion: 0.6, fx: 'Takım uyumu ve moral', cost: 'Hafif yük, gelişime katkısı az' },
  recovery: { n: 'Toparlanma', load: 0, areas: {}, recover: 7, fx: 'Kondisyon toparlanır, sakatlık riski düşer', cost: 'Gelişime katkısı yok' },
  rest: { n: 'Dinlenme', load: 0, areas: {}, recover: 5, morale: 0.3, fx: 'Kondisyon ve moral', cost: 'Maç formu düşer' },
};
export const INTENSITY = { low: { n: 'Hafif', dev: 0.84, risk: 0.75, load: 0.75 }, normal: { n: 'Normal', dev: 1, risk: 1, load: 1 }, high: { n: 'Yoğun', dev: 1.16, risk: 1.7, load: 1.3 } };
/** Default balanced week (Mon..Sun, 3 slots); match-aware auto plan overrides days around fixtures. */
export const DEFAULT_WEEK = [
  ['technical', 'tactical', 'rest'], ['attack', 'defence', 'rest'], ['physical', 'technical', 'rest'],
  ['tactical', 'setpiece', 'rest'], ['matchPrep', 'setpiece', 'rest'], ['rest', 'rest', 'rest'], ['recovery', 'rest', 'rest'],
];

export function ensure(club) {
  if (!club.training) club.training = { schedule: DEFAULT_WEEK.map((d) => d.slice()), intensity: 'normal', auto: true, ind: {}, fam: { tactical: 0.55, setpiece: 0.45 }, cohesionPts: 0, prep: null };
  return club.training;
}

// ---- fixtures index (not stored in W) ----
const FX = new WeakMap();
/** Map clubId → sorted array of match dates; rebuilt lazily when the fixture count changes. */
export function matchDates(W) {
  let c = FX.get(W);
  if (c && c.date === W.date && c.ref === W.fixtures) return c.m;
  const n = W.fixtures ? Object.keys(W.fixtures).length : 0;
  if (c && c.n === n && c.ref === W.fixtures) { c.date = W.date; return c.m; }
  {
    const m = {};
    for (const id in W.fixtures || {}) { const f = W.fixtures[id]; (m[f.home] = m[f.home] || []).push(f.date); (m[f.away] = m[f.away] || []).push(f.date); }
    for (const k in m) m[k].sort();
    c = { n, m, ref: W.fixtures, date: W.date }; FX.set(W, c);
  }
  return c.m;
}
export function daysToNextMatch(W, clubId, from = W.date) {
  const arr = matchDates(W)[clubId]; if (!arr) return 99;
  for (const d of arr) if (d >= from) return daysBetween(from, d);
  return 99;
}
export function daysSinceMatch(W, clubId, at = W.date) {
  const arr = matchDates(W)[clubId]; if (!arr) return 99;
  let best = 99; for (const d of arr) if (d < at) best = daysBetween(d, at); else break;
  return best;
}

/** Today's sessions for a club: the user's schedule, or the match-aware auto plan. */
export function sessionsToday(W, clubId, date = W.date) {
  const club = W.clubs[clubId]; const t = ensure(club);
  const toMatch = daysToNextMatch(W, clubId, date);
  if (toMatch === 0) return ['match'];
  const idx = (dow(date) + 6) % 7; // Monday = 0
  // delegated: the assistant's dated plan (delegation.planWeek) for the days he runs
  if (t.plan && t.plan.days && t.plan.days[date]) return t.plan.days[date].slice(0, MAX_SESSIONS);
  if (!t.auto) return (t.schedule[idx] || []).slice(0, MAX_SESSIONS);
  const since = daysSinceMatch(W, clubId, date);
  if (since === 1) return ['recovery', 'rest', 'rest'];
  if (toMatch === 1) return ['matchPrep', 'setpiece', 'rest'];
  if (since === 2 && toMatch <= 3) return ['tactical', 'rest', 'rest'];
  const day = (t.schedule[idx] || []).slice(0, MAX_SESSIONS);
  // match prep only makes sense when a match is near (its effect lasts 3 days); otherwise a normal tactical session
  return toMatch > 3 ? day.map((s) => (s === 'matchPrep' ? 'tactical' : s)) : day;
}
export function dayLoad(sessions, intensity = 'normal') {
  let l = 0; for (const s of sessions) l += SESSIONS[s] ? SESSIONS[s].load : 0;
  return l * INTENSITY[intensity].load;
}

/** Daily training processor for all clubs. Updates cond, sharp, training points, familiarity; rolls training injuries. */
export function daily(W, ctx) {
  const rng = ctx.rng;
  const stats = (W.career = W.career || {}).trainStats = W.career.trainStats || { sessions: 0, injuries: 0 };
  // level of detail: clubs outside the user's country train every 3rd day (missed days are folded in with k ≤ 4);
  // the day before a match is always simulated so condition going into it is exact
  const dn = Math.floor(Date.parse(W.date + 'T12:00:00Z') / 864e5);
  const userCountry = W.me && W.me.clubId != null && W.clubs[W.me.clubId] ? W.clubs[W.me.clubId].country : null;
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    const full = club.country === userCountry;
    if (!full && (+cid + dn) % 3 && daysToNextMatch(W, +cid) > 1) continue; // LOD skip before any other work
    const t = ensure(club);
    const ss = sessionsToday(W, +cid);
    if (ss[0] === 'match') { t.lastTrain = dn; continue; } // match load handled in onMatch
    const k = Math.max(1, Math.min(4, t.lastTrain != null ? dn - t.lastTrain : 1));
    t.lastTrain = dn;
    const fx = effects(W, +cid);
    const load = dayLoad(ss, t.intensity);
    let recover = 0, cohesion = 0, morale = 0, prep = false;
    const areaPts = {};
    for (const s of ss) {
      const S = SESSIONS[s]; if (!S) continue;
      recover += S.recover || 0; morale += S.morale || 0; cohesion += S.cohesion || 0; if (S.prep) prep = true;
      for (const a in S.areas) areaPts[a] = (areaPts[a] || 0) + S.areas[a] * S.load;
    }
    // tactical familiarity per area (team and, for the user's club, per player) — familiarity.js
    trainDay(W, +cid, ss, k, INTENSITY[t.intensity].dev);
    t.cohesionPts = (t.cohesionPts || 0) + cohesion * k;
    if (prep && daysToNextMatch(W, +cid) <= 3) t.prep = { until: addDays(W.date, daysToNextMatch(W, +cid)), bonus: 0.015 + fx.prepBonus };
    stats.sessions++;
    // per-club precomputed training points: outfield and goalkeeper variants (GKs turn attack/defence/technical into gk work)
    const ptsGk = {};
    for (const a in areaPts) { const ga = a === 'attack' || a === 'defence' || a === 'technical' ? 'gk' : a; ptsGk[ga] = (ptsGk[ga] || 0) + areaPts[a]; }
    // team training points as a rolling ~7-day sum (players share them; only individual focus is stored per player)
    const tpo = t.tpOut || (t.tpOut = {}), tpg = t.tpGk || (t.tpGk = {});
    const dec = Math.pow(6 / 7, k);
    for (const a in tpo) tpo[a] *= dec; for (const a in tpg) tpg[a] *= dec;
    for (const a in areaPts) tpo[a] = (tpo[a] || 0) + areaPts[a] * k;
    for (const a in ptsGk) tpg[a] = (tpg[a] || 0) + ptsGk[a] * k;
    // team intensity multiplies the risk too (×0.75 / ×1.7), exactly as weekForecast shows it
    const riskBase = load > 0 ? (0.00012 + 0.0007 * Math.max(0, load - 4)) * INTENSITY[t.intensity || 'normal'].risk : 0;
    for (const pid of club.squad || []) {
      const p = W.players[pid]; if (!p) continue;
      if (isInjured(W, p)) continue;
      const ind = t.ind[pid] || {};
      const it = INTENSITY[ind.intensity || 'normal'];
      const nat = (p.at && p.at.nat) || 10;
      // condition
      const rec = 8 * fx.recovery * (0.8 + nat / 50) + recover;
      p.cond = clamp((p.cond ?? 90) + k * (rec - load * 2.2 * it.load), 20, 100);
      // sharpness: training keeps it up to ~72; only matches take it higher
      const sh = p.sharp ?? 60;
      if (load > 0) p.sharp = sh < 72 ? Math.min(72, sh + 0.45 * k) : sh - 0.35 * k; else p.sharp = Math.max(15, sh - 0.6 * k);
      if (morale) p.morale = clamp((p.morale ?? 60) + morale * k, 0, 100);
      // training points for development (GKs convert technical/attack/defence work into goalkeeping)
      if (ind.focus) { p.tp = p.tp || {}; p.tp['focus:' + ind.focus] = (p.tp['focus:' + ind.focus] || 0) + 1.2 * it.dev * k; }
      // injury risk: small ambient (non-contact) + extra only above daily load 4
      if (riskBase > 0) {
        // draw first; the (costlier) individual multiplier is only evaluated when the roll could matter (mult ≤ 6)
        const u = rng(); const lim = riskBase * it.risk * k;
        if (u < lim * 6 && u < lim * riskMult(W, p, fx)) { inflict(W, ctx, p, 'training'); stats.injuries++; }
      }
    }
  }
}

/**
 * Week forecast for the UI gauge: per day load, injury chance (≥1 injury this week), sharpness trend, reasons.
 */
export function weekForecast(W, clubId) {
  const club = W.clubs[clubId]; const t = ensure(club);
  const fx = effects(W, clubId);
  const days = [];
  let pNone = 1;
  const sq = (club.squad || []).map((id) => W.players[id]).filter((p) => p && !isInjured(W, p));
  const avgRisk = sq.length ? sq.reduce((s, p) => s + riskMult(W, p, fx), 0) / sq.length : 1;
  for (let i = 0; i < 7; i++) {
    const d = addDays(W.date, i);
    const ss = sessionsToday(W, clubId, d);
    const load = ss[0] === 'match' ? 0 : dayLoad(ss, t.intensity);
    const r = ss[0] === 'match' ? 0 : (0.00012 + 0.0007 * Math.max(0, load - 4)) * avgRisk * INTENSITY[t.intensity].risk;
    pNone *= Math.pow(1 - r, sq.length);
    days.push({ date: d, sessions: ss, load: +load.toFixed(1), heavy: load > 4, risk: r });
  }
  const chance = Math.round((1 - pNone) * 100);
  const heavy = days.filter((d) => d.heavy);
  return {
    days, chance, meter: clamp(Math.round(chance / 6), 0, 10),
    reasons: heavy.map((d) => `${d.date}: günlük yük ${d.load} (4'ün üstü). O güne toparlanma koymayı düşünün.`),
    fam: { ...t.fam }, familiarity: famSummary(W, clubId), intensity: t.intensity, plannedBy: t.plan && t.plan.to >= W.date ? t.plan.by : null,
  };
}

/** Explain a session in plain Turkish (ETKİSİ / BEDELİ). */
export function explain(key) {
  const S = SESSIONS[key]; if (!S) return null;
  const u = SESSION_UNITS[key] || {};
  const fam = AREA_DEF.filter((a) => u[a.id]).map((a) => ({ id: a.id, name: a.n, units: u[a.id] })).concat(u.roles ? [{ id: 'roles', name: 'Oyuncu rolleri', units: u.roles }] : []);
  return { name: S.n, effect: S.fx, cost: S.cost, fam, load: S.load, loadWord: S.load >= 3 ? 'Ağır' : S.load === 2 ? 'Orta' : S.load === 1 ? 'Hafif' : 'Yüksüz' };
}

/** Set the user's schedule/intensity/individual focus. Validates keys. */
export function setSchedule(club, schedule) {
  const t = ensure(club);
  if (!Array.isArray(schedule) || schedule.length !== 7) return { ok: false, msg: 'Program 7 gün olmalı.' };
  for (const d of schedule) {
    if (!Array.isArray(d)) return { ok: false, msg: 'Her gün bir seans listesi olmalı.' };
    if (d.length > MAX_SESSIONS) return { ok: false, msg: `Bir güne en fazla ${MAX_SESSIONS} seans konabilir.` };
    for (const s of d) if (!SESSIONS[s]) return { ok: false, msg: `Bilinmeyen seans: ${s}` };
  }
  t.schedule = schedule.map((d) => d.slice()); t.auto = false;
  return { ok: true };
}
/** Overall familiarity for the forecast card. */
function famSummary(W, clubId) {
  const e = evaluate(W, clubId); if (!e) return null;
  return { overall: Math.round(e.overall), word: famWord(e.overall) };
}
export function setIndividual(club, pid, opts) {
  const t = ensure(club);
  const cur = t.ind[pid] || {};
  if (opts.intensity && !INTENSITY[opts.intensity]) return { ok: false, msg: 'Geçersiz yoğunluk.' };
  if (opts.focus && !AREAS.includes(opts.focus) && !/^[a-z]{2,3}$/.test(opts.focus)) return { ok: false, msg: 'Geçersiz odak.' };
  t.ind[pid] = Object.assign(cur, opts);
  return { ok: true };
}

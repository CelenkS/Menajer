// Menajer 26 — squad dynamics: hierarchy, harmony/cohesion, gelling, social groups, dressing-room panel with fix paths,
// match modifiers for T2, and the assistant's lineup/sub suggestions (never applied silently) (T4).
import { clamp, ageOf, daysBetween, squadOf, slotOf, avg } from './util.js';
import { teamLevel, caOf } from './valuation.js';
import { isInjured } from './injuries.js';
import { effects } from './staff.js';
import { ensure as ensureTraining } from './training.js';
import { evaluate as famEvaluate } from './familiarity.js';
const famOverall = (W, cid) => { const e = famEvaluate(W, cid); return e ? Math.round(e.overall) / 100 : 0.8; };
import { FACTOR_TR } from './morale.js';

/** Influence score: tenure, age, leadership, ability vs team, role. */
export function influence(W, p, lvl) {
  const tenure = p.con && p.con.since ? Math.min(6, daysBetween(p.con.since, W.date) / 365) : 1;
  const age = ageOf(W, p);
  const ldr = (p.at && p.at.ldr) || 10;
  const role = { star: 8, first: 5, rotation: 2, backup: 0, youth: -3 }[p.con?.role || 'rotation'];
  return tenure * 3 + Math.max(0, age - 22) * 0.8 + ldr * 1.3 + (caOf(p) - lvl) * 0.25 + role;
}
/** Hierarchy tiers: Takım lideri (3), Etkili oyuncu (5), Diğer. */
export function hierarchy(W, clubId) {
  const lvl = teamLevel(W, clubId);
  const rows = squadOf(W, clubId).map((p) => ({ id: p.id, name: p.name, s: influence(W, p, lvl), morale: Math.round(p.morale ?? 60) })).sort((a, b) => b.s - a.s);
  rows.forEach((r, i) => { r.tier = i < 3 ? 'leader' : i < 8 ? 'influential' : 'other'; });
  return rows;
}
/** Social groups (nationality blocs and age cohorts) — the UI shows them as chips. */
export function groups(W, clubId) {
  const club = W.clubs[clubId];
  const sq = squadOf(W, clubId);
  const by = {};
  for (const p of sq) { const k = p.nat === club.country ? 'yerli' : p.nat; (by[k] = by[k] || []).push(p.id); }
  const out = Object.entries(by).filter(([, v]) => v.length >= 3).map(([k, v]) => ({ k, label: k === 'yerli' ? 'Yerli oyuncular' : `${k} grubu`, ids: v }));
  const young = sq.filter((p) => ageOf(W, p) <= 21).map((p) => p.id); if (young.length >= 3) out.push({ k: 'young', label: 'Gençler', ids: young });
  const vets = sq.filter((p) => ageOf(W, p) >= 30).map((p) => p.id); if (vets.length >= 3) out.push({ k: 'vets', label: 'Tecrübeliler', ids: vets });
  return out;
}

/**
 * Harmony 0..100: influence-weighted morale, plus gelling (drops with each new signing, recovers ~0.004/day),
 * team-bonding sessions, harmony shocks from promises; an unhappy leader weighs triple.
 */
export function harmony(W, clubId) {
  const club = W.clubs[clubId];
  const h = hierarchy(W, clubId);
  if (!h.length) return 60;
  let num = 0, den = 0;
  h.forEach((r, i) => { const w = i < 3 ? 3 : i < 8 ? 1.6 : 1; num += r.morale * w; den += w; });
  const dyn = club.dyn || {};
  const gel = dyn.gel ?? 0.85;
  return clamp(num / den * 0.75 + gel * 30 + (dyn.harmonyShock || 0) + (dyn.bond || 0) - 8, 0, 100);
}
export function daily(W) {
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    club.dyn = club.dyn || { gel: 0.85, harmonyShock: 0, bond: 0 };
    club.dyn.gel = clamp((club.dyn.gel ?? 0.85) + 0.004, 0.4, 1);
    club.dyn.harmonyShock = (club.dyn.harmonyShock || 0) * 0.97;
    const t = ensureTraining(club);
    if (t.cohesionPts) { club.dyn.bond = clamp((club.dyn.bond || 0) + t.cohesionPts * 0.5, 0, 6); t.cohesionPts = 0; }
    club.dyn.bond = (club.dyn.bond || 0) * 0.99;
  }
}
/** Weekly: store harmony and propagate leader moods (an unhappy captain drags the room; a happy one lifts it). */
export function weekly(W, ctx, shard = -1) {
  const wk = Math.floor(Date.parse(W.date + 'T12:00:00Z') / 6048e5);
  const uc = W.me && W.me.clubId != null && W.clubs[W.me.clubId] ? W.clubs[W.me.clubId].country : null;
  for (const cid in W.clubs) {
    if (shard >= 0 && cid % 7 !== shard) continue;
    // level of detail: clubs outside the user's country are re-evaluated every 3rd week (k = 3 folds the skipped weeks)
    const k = W.clubs[cid].country === uc ? 1 : 3;
    if (k === 3 && (wk + +cid) % 3) continue;
    const club = W.clubs[cid];
    club.dyn = club.dyn || {};
    club.dyn.harmony = Math.round(harmony(W, +cid));
    const h = hierarchy(W, +cid).slice(0, 3);
    const leaderMood = avg(h, (r) => r.morale);
    for (const p of squadOf(W, +cid)) p.morale = clamp((p.morale ?? 60) + (leaderMood - 60) * 0.02 * k, 0, 100);
  }
}

/**
 * Dressing-room panel. Every unhappy player has fix paths (never a dead end).
 */
export function dressingRoom(W, clubId) {
  const h = hierarchy(W, clubId);
  const unhappy = [];
  for (const p of squadOf(W, clubId)) {
    if ((p.morale ?? 60) >= 45 && !(p.happy && p.happy.wantAway)) continue;
    const f = (p.happy && p.happy.f) || {};
    const worst = Object.entries(f).sort((a, b) => a[1] - b[1])[0];
    const why = worst ? worst[0] : 'team';
    const fixes = [{ k: 'talk', label: 'Birebir görüşme' }];
    if (why === 'playtime') fixes.push({ k: 'promise', key: 'sure4', label: 'Forma sözü ver (4 hafta)' }, { k: 'role', label: 'Rolünü güncelle' }, { k: 'loan', label: 'Kiralık gönder' });
    if (why === 'contract') fixes.push({ k: 'renew', label: 'Yeni sözleşme teklif et' });
    if (why === 'club' || why === 'transfer') fixes.push({ k: 'list', label: 'Satış listesine koy (anlaşmalı ayrılık)' }, { k: 'promise', key: 'takviye', label: 'Takviye sözü ver' });
    if (why === 'promises') fixes.push({ k: 'talk', label: 'Özür dile ve güven tazele' });
    fixes.push({ k: 'list', label: 'Ayrılığına izin ver' });
    unhappy.push({ id: p.id, name: p.name, morale: Math.round(p.morale ?? 60), reason: FACTOR_TR[why] || 'Genel moral', wantAway: !!(p.happy && p.happy.wantAway), fixes: dedupe(fixes) });
  }
  return { harmony: Math.round(harmony(W, clubId)), meter: Math.round(harmony(W, clubId) / 10), leaders: h.filter((r) => r.tier === 'leader'), influential: h.filter((r) => r.tier === 'influential'), groups: groups(W, clubId), unhappy, gel: Math.round(((W.clubs[clubId].dyn || {}).gel ?? 0.85) * 100) };
}
const dedupe = (a) => { const s = new Set(); return a.filter((x) => { const k = x.k + (x.key || ''); if (s.has(k)) return false; s.add(k); return true; }); };

/**
 * Team modifiers handed to the match engine (T2). All are small multipliers around 1 (or additive around 0).
 *  morale     0.97..1.03  avg morale of the XI
 *  cohesion   0.97..1.02  harmony + gelling
 *  tacticalFam / setPieceFam  0.3..1 (derived from the per-area familiarity)
 *  familiarity 0..1 overall, famMul 0.97..1.01 strength factor for the fast model
 *  setPiece   additive (set-piece coach), prep additive (match preparation + analyst, valid until the match)
 */
function talkToday(W, clubId) {
  if (!W.me || W.me.clubId !== clubId || !W.career || !W.career.talkHints) return null;
  for (const fid in W.career.talkHints) { const h = W.career.talkHints[fid]; if (h.date === W.date) return Object.assign({ fixtureId: +fid }, h); }
  return null;
}
export function teamModifiers(W, clubId, xi = null) {
  const club = W.clubs[clubId];
  const t = ensureTraining(club);
  const fx = effects(W, clubId);
  const ps = (xi || club.squad || []).map((id) => W.players[id]).filter(Boolean);
  const m = avg(ps, (p) => p.morale ?? 60);
  const harm = harmony(W, clubId);
  const prep = t.prep && t.prep.until >= W.date ? t.prep.bonus : 0;
  return {
    morale: clamp(1 + (m - 60) / 1300, 0.97, 1.03),
    cohesion: clamp(1 + (harm - 60) / 1500, 0.97, 1.02),
    tacticalFam: t.fam.tactical, setPieceFam: t.fam.setpiece,
    // per-area familiarity (familiarity.js): overall 0..1 and a strength factor for the fast model (0.976 at 30%, 1.0 at 80%, 1.006 at 95%)
    familiarity: famOverall(W, clubId), famMul: clamp(0.968 + 0.04 * famOverall(W, clubId), 0.97, 1.01),
    setPiece: fx.setPiece, prep,
    sharpness: avg(ps, (p) => p.sharp ?? 60), condition: avg(ps, (p) => p.cond ?? 90),
    // today's team talk (user club): mood and match hints {agg, focus, press, calm, tempo} for the engine
    talk: talkToday(W, clubId),
  };
}

/**
 * Assistant's XI suggestion (never applied). Quality of advice depends on the assistant: a weak assistant judges
 * on noisy ability; a good one also weighs condition, sharpness and morale. Returns {xi:[{slot,pid}], notes:[]}.
 * formation: array of 11 slot codes, e.g. ['GK','FB','DC','DC','FB','DM','MC','MC','W','ST','W'].
 */
export function suggestXI(W, clubId, formation = ['GK', 'FB', 'DC', 'DC', 'FB', 'MC', 'MC', 'MC', 'W', 'ST', 'W']) {
  const fx = effects(W, clubId);
  const q = fx.assistantQ;
  const sq = squadOf(W, clubId).filter((p) => !isInjured(W, p) && !(p.ban > 0));
  const err = (p) => (Math.sin(p.id * 12.9898 + q) * 43758.5453 % 1) * (21 - q) * 0.6;
  const score = (p) => caOf(p) + err(p) + (q >= 10 ? ((p.cond ?? 90) - 90) * 0.25 + ((p.sharp ?? 60) - 70) * 0.08 + ((p.morale ?? 60) - 60) * 0.05 : 0);
  const used = new Set(); const xi = []; const notes = [];
  for (const slot of formation) {
    const c = sq.filter((p) => !used.has(p.id)).map((p) => ({ p, s: score(p) - (slotOf(p) === slot ? 0 : slot === 'FB' && slotOf(p) === 'DC' ? 8 : 18) })).sort((a, b) => b.s - a.s)[0];
    if (!c) { xi.push({ slot, pid: null }); continue; }
    used.add(c.p.id); xi.push({ slot, pid: c.p.id });
    if ((c.p.cond ?? 90) < 75 && q >= 10) notes.push(`${c.p.name} yorgun (%${Math.round(c.p.cond)}); dinlendirmeyi düşünün.`);
  }
  const bench = sq.filter((p) => !used.has(p.id)).sort((a, b) => score(b) - score(a)).slice(0, 9).map((p) => p.id);
  return { xi, bench, notes: notes.slice(0, 3), quality: q, applied: false };
}
/**
 * Assistant's in-match substitution advice (T2/T3 call it). Never before minute 55 unless injury/red-card risk;
 * at most 3 suggestions with reasons. rows: { [pid]: { mins, rating, cond, yellow, onPitch } }
 */
export function suggestSubs(W, clubId, minute, rows, benchIds) {
  const fx = effects(W, clubId); const q = fx.assistantQ;
  const out = [];
  const bench = benchIds.map((id) => W.players[id]).filter(Boolean).sort((a, b) => caOf(b) - caOf(a));
  for (const pid in rows) {
    const r = rows[pid]; if (!r.onPitch) continue;
    const p = W.players[pid];
    let reason = null;
    if (r.yellow && (p.hid?.temp ?? 10) <= 8 && minute >= 50) reason = 'Sarı kartlı ve sinirli; kırmızı riski var';
    else if ((r.cond ?? 90) < 62 && minute >= 55) reason = `Kondisyonu düştü (%${Math.round(r.cond)})`;
    else if (q >= 12 && (r.rating ?? 6.7) < 6.0 && minute >= 60) reason = 'Maçta kötü gidiyor';
    if (!reason) continue;
    const sub = bench.find((b) => slotOf(b) === slotOf(p) && !out.some((o) => o.in === b.id)) || bench.find((b) => !out.some((o) => o.in === b.id));
    if (sub) out.push({ out: +pid, in: sub.id, reason });
    if (out.length >= 3) break;
  }
  return out;
}

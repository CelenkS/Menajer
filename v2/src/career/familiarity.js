// Menajer 26 — tactical familiarity (T4): per-area familiarity 0..100 at team and player level.
//
// Model (all deterministic; no rng):
//  • 12 team areas (ids shared with T5's familiarity screen) + player roles. Each area depends on a set of tactic
//    options (AREA_DEF.keys). The team's familiarity for an area is stored PER OPTION SET ("signature"), e.g. the
//    pressing area remembers its value for {press 2, trigger 2, tackle 2, preventShort 0} and separately for {press 3…}.
//    So saved tactics keep their familiarity when switching between them, and going back to an old setting restores it.
//  • Changing an option activates a new signature. Its starting value is seeded from the closest remembered one minus
//    a loss that grows with the size of the change: v' = 20 + (v − 20)·(1 − loss), loss = min(.9, .1 + .7·dist).
//    Pressing Orta→Yüksek (dist .5) from 85 → 56; Düşük→Yüksek (dist 1) → 35. A new formation moves both shape areas.
//  • Growth per day: dv = B · units · staff · mind · intensity · (1 − v/100). Units come from today's sessions
//    (SESSION_UNITS: tactical, match prep, set pieces, and a little from attack/defence/technical/teamBond/physical)
//    and from matches played with the setup (MATCH_UNITS per 90'). staff = assistant (tactical areas) or set-piece
//    coach (set pieces): staff.effects tacFamiliarity / spFamiliarity (1.0 for an average 10). mind = XI's decisions,
//    teamwork and adaptability (1.0 at 10/10/10). Each area decays slowly when its training units over the last
//    week are low; remembered but inactive signatures fade slowly too.
//  • Player level (the user's club): each player has an understanding ratio k per area (0.3..1.1) relative to the
//    team, and a familiarity 0..100 per role he has been asked to play. New signings start at k ≈ .35–.75 (adaptability,
//    decisions), established players ≈ .85–1. k grows with training and minutes (faster with dec/tea/adapt).
//    The user's team value for an area = collective value × mean k of the XI. AI clubs keep only the collective (LOD).
//  • A new manager drops every area (new ideas): loss .3.
//  • Overall = weighted mean (AREA_DEF.w), word: Yetersiz < 35 ≤ Vasat < 50 ≤ Yeterli < 65 ≤ İyi < 80 ≤ Çok iyi < 92 ≤ Tam uyum.
import { clamp, avg, dow, daysBetween, hash } from './util.js';
import { effects } from './staff.js';
import { isInjured } from './injuries.js';
import { FORMATIONS, ROLES } from '../match/roles.js';
import { normTactics, defaultTactics } from '../match/tactics.js';

/** k: [key, type, weight]. type n:a:b numeric range, b boolean, c categorical ('mixed' is half-way), F formation, R roles, O object. */
export const AREA_DEF = [
  { id: 'mentality', n: 'Mentalite', w: 1, keys: [['mentality', 'n', 1, 5, 1], ['creative', 'n', 1, 3, 0.4]] },
  { id: 'passing', n: 'Pas yapısı', w: 1, keys: [['direct', 'n', 1, 3, 1], ['passStyle', 'c', 0, 0, 0.8]] },
  { id: 'tempo', n: 'Tempo', w: 0.8, keys: [['tempo', 'n', 1, 3, 1], ['gkSpeed', 'c', 0, 0, 0.3]] },
  { id: 'shapeIn', n: 'Top bizdeyken şekil', w: 1.3, keys: [['formation', 'F', 0, 0, 1], ['width', 'n', 1, 3, 0.5], ['overlapL', 'n', -1, 1, 0.25], ['overlapR', 'n', -1, 1, 0.25], ['roles', 'R', 0, 0, 0.5]] },
  { id: 'shapeOut', n: 'Top rakipteyken şekil', w: 1.3, keys: [['formation', 'F', 0, 0, 1], ['dwidth', 'n', 1, 3, 0.5], ['marking', 'c', 0, 0, 0.6], ['force', 'c', 0, 0, 0.3]] },
  { id: 'press', n: 'Pres yoğunluğu', w: 1, keys: [['press', 'n', 1, 3, 1], ['trigger', 'n', 1, 3, 0.6], ['tackle', 'n', 1, 3, 0.3], ['preventShort', 'b', 0, 0, 0.3]] },
  { id: 'engage', n: 'Karşılama çizgisi', w: 0.7, keys: [['engage', 'n', 1, 3, 1]] },
  { id: 'line', n: 'Savunma çizgisi', w: 1, keys: [['line', 'n', 1, 3, 1], ['trap', 'b', 0, 0, 0.6], ['stepUp', 'n', 1, 3, 0.5]] },
  { id: 'buildup', n: 'Oyun kurma', w: 0.9, keys: [['gkDist', 'c', 0, 0, 1], ['distTo', 'c', 0, 0, 0.6], ['direct', 'n', 1, 3, 0.4]] },
  { id: 'chances', n: 'Pozisyon üretme', w: 0.9, keys: [['focus', 'c', 0, 0, 0.6], ['cross', 'n', 0, 2, 0.6], ['crossType', 'c', 0, 0, 0.4], ['shoot', 'n', 0, 2, 0.5], ['dribble', 'n', 0, 2, 0.5], ['workBox', 'b', 0, 0, 0.5], ['earlyCross', 'b', 0, 0, 0.3]] },
  { id: 'transition', n: 'Geçişler', w: 0.8, keys: [['counter', 'b', 0, 0, 1], ['cpress', 'b', 0, 0, 1], ['gkSpeed', 'c', 0, 0, 0.3]] },
  { id: 'setpieces', n: 'Duran toplar', w: 0.7, keys: [['setDef', 'c', 0, 0, 0.8], ['routines', 'O', 0, 0, 0.8]] },
];
export const AREA_IDS = AREA_DEF.map((a) => a.id);
const AI = Object.fromEntries(AREA_IDS.map((id, i) => [id, i]));
export const ROLES_W = 1.2; // weight of the player-roles area in the overall
export const WORDS = [[92, 'Tam uyum'], [80, 'Çok iyi'], [65, 'İyi'], [50, 'Yeterli'], [35, 'Vasat'], [0, 'Yetersiz']];
export const famWord = (v) => WORDS.find(([t]) => v >= t)[1];
export const famLevel = (v) => 5 - WORDS.findIndex(([t]) => v >= t); // 0 Yetersiz .. 5 Tam uyum

/** Training units per session (per session slot) for each area; 'roles' trains each player's role familiarity. */
export const SESSION_UNITS = {
  tactical: { mentality: 0.9, passing: 0.8, tempo: 0.8, shapeIn: 1, shapeOut: 1, press: 0.8, engage: 0.8, line: 0.9, buildup: 0.8, chances: 0.7, transition: 0.8, roles: 1 },
  matchPrep: { shapeOut: 0.7, press: 0.7, engage: 0.6, line: 0.7, transition: 0.6, mentality: 0.5, tempo: 0.3, setpieces: 0.4, roles: 0.3 },
  setpiece: { setpieces: 1.5 },
  attack: { chances: 0.4, transition: 0.2, roles: 0.25 },
  defence: { shapeOut: 0.35, line: 0.4, press: 0.25, roles: 0.25 },
  technical: { passing: 0.35, buildup: 0.4, tempo: 0.15 },
  teamBond: { shapeIn: 0.1, shapeOut: 0.1, transition: 0.1 },
  physical: { press: 0.15 },
};
/** Units from a full match played with the setup. */
export const MATCH_UNITS = Object.assign(Object.fromEntries(AREA_IDS.map((id) => [id, 1])), { setpieces: 0.6, roles: 1.2 });
const B = 4.3; // points per unit at v = 0 for an average staff/squad (calibrated: new tactic → İyi in ≈ 5–7 weeks)
const FLOOR = 20;
const MEM_MAX = 5; // remembered signatures per area

// ------------------------------------------------------------------ signatures and distances
const optVal = (t, key) => {
  if (key === 'formation') return t.formation;
  if (key === 'roles') return (t.slots || []).map((s) => s.role || '').join(',');
  if (key === 'routines') { const r = t.routines || {}; return Object.keys(r).sort().map((k) => `${k}:${r[k]}`).join(','); }
  const v = t[key];
  return typeof v === 'boolean' ? (v ? 1 : 0) : v;
};
/** Signature values of every area for a tactic → {area: string}. */
export function signatures(tactics) {
  const t = tactics && tactics.slots ? tactics : normTactics(tactics || {});
  const out = {};
  for (const a of AREA_DEF) out[a.id] = JSON.stringify(a.keys.map(([k]) => optVal(t, k)));
  return out;
}
const FD = new Map();
/** Shape distance of two formations 0..1 (greedy nearest-slot matching on the engine's base positions). */
export function formationDist(f1, f2) {
  if (f1 === f2) return 0;
  const key = f1 < f2 ? f1 + '/' + f2 : f2 + '/' + f1;
  if (FD.has(key)) return FD.get(key);
  const A = FORMATIONS[f1], Bf = FORMATIONS[f2];
  let d = 1;
  if (A && Bf) {
    const used = new Set(); let s = 0;
    for (const a of A) {
      let best = 9, bi = -1;
      Bf.forEach((b, i) => { if (used.has(i)) return; const x = Math.hypot((a.d - b.d) * 1.2, a.l - b.l) + (a.g === b.g ? 0 : 0.15); if (x < best) { best = x; bi = i; } });
      used.add(bi); s += best;
    }
    d = clamp(s / 11 / 0.32, 0.15, 1);
  }
  FD.set(key, d); return d;
}
const catDist = (a, b) => (a === b ? 0 : a === 'mixed' || b === 'mixed' ? 0.5 : 1);
const listDist = (a, b) => { const x = String(a).split(','), y = String(b).split(','); const n = Math.max(x.length, y.length) || 1; let d = 0; for (let i = 0; i < n; i++) if (x[i] !== y[i]) d++; return d / n; };
/** Distance 0..1 between two signatures of one area. */
export function sigDist(areaId, s1, s2) {
  if (s1 === s2) return 0;
  const a = AREA_DEF[AI[areaId]]; const x = JSON.parse(s1), y = JSON.parse(s2);
  let mx = 0, tot = 0;
  a.keys.forEach(([k, type, lo, hi, w], i) => {
    let d;
    if (type === 'n') d = Math.abs((+x[i]) - (+y[i])) / (hi - lo);
    else if (type === 'b') d = x[i] === y[i] ? 0 : 1;
    else if (type === 'c') d = catDist(x[i], y[i]);
    else if (type === 'F') d = formationDist(x[i], y[i]);
    else d = listDist(x[i], y[i]);
    const e = w * d; tot += e; if (e > mx) mx = e;
  });
  return clamp(mx + 0.35 * (tot - mx), 0, 1);
}
/** Loss of familiarity for a change of the given distance. */
export const changeLoss = (d) => (d <= 0 ? 0 : Math.min(0.9, 0.1 + 0.7 * d));
const seeded = (v, d) => FLOOR + Math.max(0, v - FLOOR) * (1 - changeLoss(d));

// ------------------------------------------------------------------ state
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
/** Base familiarity of a club's established system at career start (deterministic per club). */
function baseValue(cid, area) { return area === 'setpieces' ? 52 + (hash('fam', cid, area) % 12) : 58 + (hash('fam', cid, area) % 14); }
/**
 * Familiarity state on club.training.fm:
 *  { v:1, a:{area:value} collective values of the active setup, mem:{area:{sig:v}} (detail clubs), cur:{area:sig},
 *    use:{area: rolling 7-day units}, mgr, p:{pid:{k:[12], r:{role:v}}} (detail clubs), hist:[[date, overall, ...areas]] }
 */
export function ensureFam(club) {
  const t = club.training;
  if (!t.fm) {
    const a = {}; for (const id of AREA_IDS) a[id] = baseValue(club.id, id);
    // carry over the old two-number familiarity if a save had moved it away from the defaults
    if (t.fam && (t.fam.tactical !== 0.55 || t.fam.setpiece !== 0.45)) {
      const tv = clamp((t.fam.tactical - 0.3) / 0.7 * 100, 15, 100), sv = clamp((t.fam.setpiece - 0.3) / 0.7 * 100, 15, 100);
      for (const id of AREA_IDS) a[id] = id === 'setpieces' ? sv : tv;
    }
    t.fm = { v: 1, a, use: {}, mgr: club.managerId ?? null };
  }
  return t.fm;
}
const isDetail = (W, cid) => !!(W.me && W.me.clubId != null && +W.me.clubId === +cid);

/** The tactic the familiarity is measured against: the club's tactics, or a default one in the manager's formation. */
export function activeTactics(W, cid) {
  const c = W.clubs[cid];
  if (c.tactics && c.tactics.slots) return c.tactics;
  const f = (W.people && W.people[c.managerId] && W.people[c.managerId].style && W.people[c.managerId].style.formation) || '4-2-3-1';
  return normTactics(defaultTactics(FORMATIONS[f] ? f : '4-2-3-1'));
}

/** Value remembered for a signature, or seeded from the closest remembered one (not stored). */
export function lookup(fm, area, sig) {
  const m = fm.mem && fm.mem[area];
  if (!m) return fm.cur && fm.cur[area] !== undefined && fm.cur[area] !== sig ? seeded(fm.a[area], sigDist(area, fm.cur[area], sig)) : fm.a[area];
  if (m[sig] != null) return m[sig];
  let best = FLOOR;
  for (const s in m) best = Math.max(best, seeded(m[s], sigDist(area, s, sig)));
  return best;
}

/** Bring the detail state (memory per signature, players) in line with the club's current tactic and squad. */
export function sync(W, cid) {
  const club = W.clubs[cid]; const fm = ensureFam(club);
  // a new manager brings new ideas
  if ((club.managerId ?? null) !== (fm.mgr ?? null)) {
    if (fm.mgr != null && club.managerId != null) {
      for (const id of AREA_IDS) fm.a[id] = seeded(fm.a[id], 0.29);
      if (fm.mem) for (const id in fm.mem) for (const s in fm.mem[id]) fm.mem[id][s] = r1(seeded(fm.mem[id][s], 0.29));
    }
    fm.mgr = club.managerId ?? null;
  }
  if (!isDetail(W, cid)) return fm;
  const sig = signatures(activeTactics(W, cid));
  if (!fm.mem) { // first time in detail mode: the current setup is the one the club knows
    fm.mem = {}; fm.cur = {};
    for (const id of AREA_IDS) { fm.mem[id] = { [sig[id]]: r1(fm.a[id]) }; fm.cur[id] = sig[id]; }
  }
  for (const id of AREA_IDS) {
    if (fm.cur[id] === sig[id]) continue;
    const m = fm.mem[id];
    if (m[sig[id]] == null) {
      m[sig[id]] = r1(lookup(fm, id, sig[id]));
      const ks = Object.keys(m);
      if (ks.length > MEM_MAX) { ks.sort((x, y) => m[x] - m[y]); for (const k of ks) { if (Object.keys(m).length <= MEM_MAX) break; if (k !== sig[id]) delete m[k]; } }
    }
    fm.cur[id] = sig[id]; fm.a[id] = m[sig[id]];
  }
  // players: new arrivals start lower, leavers are dropped
  const first = !fm.p; fm.p = fm.p || {};
  const ids = new Set((club.squad || []).concat(club.youthSquad || []));
  for (const pid in fm.p) if (!ids.has(+pid) && !ids.has(pid)) delete fm.p[pid];
  for (const pid of ids) if (!fm.p[pid]) fm.p[pid] = newPlayerFam(W, W.players[pid], first);
  if (first) { // established players know the roles they already play in the club's system
    for (const s of activeTactics(W, cid).slots || []) { const P = fm.p[s.pid], p = W.players[s.pid]; if (P && p) P.r[roleKey(s)] = r1(Math.min(92, roleStart(p, s) + 28)); }
  }
  return fm;
}
/** Understanding ratio for a player who has just appeared in the squad. */
function newPlayerFam(W, p, first) {
  if (!p) return { k: AREA_IDS.map(() => 0.6), r: {} };
  const at = p.at || {}, adapt = (p.hid && p.hid.adapt) || 10;
  const tenure = p.con && p.con.since ? daysBetween(p.con.since, W.date) : 999;
  const youth = p.clubId != null && W.clubs[p.clubId] && (W.clubs[p.clubId].youthSquad || []).includes(p.id);
  const mind = ((at.dec || 10) + (at.tea || 10)) / 2;
  let k;
  if (first || tenure > 60) k = clamp(0.8 + Math.min(tenure, 900) / 4500 + (mind - 10) / 100, 0.75, 1.02); // established
  else k = clamp(0.3 + adapt * 0.018 + (mind - 10) * 0.01 + (youth ? 0.15 : 0), 0.3, 0.8); // new signing
  return { k: AREA_IDS.map((_, i) => r2(clamp(k + ((hash('k', p.id, i) % 9) - 4) / 100, 0.3, 1.1))), r: {} };
}

// ------------------------------------------------------------------ growth
const mindOf = (p) => { const at = (p && p.at) || {}; return 0.8 + ((at.dec || 10) + (at.tea || 10)) / 100 + (((p && p.hid && p.hid.adapt) || 10) - 10) / 100; };
function xiIds(W, cid) {
  const c = W.clubs[cid];
  const ids = c.tactics && c.tactics.slots ? c.tactics.slots.map((s) => s.pid).filter((id) => id != null && W.players[id]) : [];
  if (ids.length >= 9) return ids;
  return (c.squad || []).map((id) => W.players[id]).filter(Boolean).sort((a, b) => (b.ca || 0) - (a.ca || 0)).slice(0, 11).map((p) => p.id);
}
function grow(fm, area, units, mul) {
  const v = fm.a[area];
  const nv = clamp(v + B * units * mul * (1 - v / 100), 0, 100);
  fm.a[area] = nv;
  if (fm.mem && fm.cur) fm.mem[area][fm.cur[area]] = r1(nv);
}

/**
 * One training day (called from training.daily with the day's sessions, after LOD folding: k = days represented).
 * @param {string[]} sessions  today's sessions
 * @param {number} k           days represented (LOD)
 * @param {number} intensityDev INTENSITY[...].dev
 */
export function trainDay(W, cid, sessions, k = 1, intensityDev = 1) {
  const club = W.clubs[cid]; const fm = sync(W, cid);
  const fx = effects(W, cid);
  const units = {};
  for (const s of sessions) { const u = SESSION_UNITS[s]; if (u) for (const a in u) units[a] = (units[a] || 0) + u[a]; }
  const xi = xiIds(W, cid).map((id) => W.players[id]).filter(Boolean);
  const mind = xi.length ? avg(xi, mindOf) : 1;
  const intM = Math.sqrt(intensityDev);
  const dec = Math.pow(6 / 7, k);
  for (const id of AREA_IDS) {
    const u = units[id] || 0;
    fm.use[id] = r2((fm.use[id] || 0) * dec + u * k);
    if (u > 0) grow(fm, id, u * k, (id === 'setpieces' ? fx.spFamiliarity : fx.tacFamiliarity) * mind * intM);
    // slow decay when the area is hardly trained (< 1 unit over the last week); never below the floor
    if (fm.use[id] < 1) { fm.a[id] = Math.max(FLOOR, fm.a[id] - k * 0.004 * (fm.a[id] - FLOOR)); if (fm.mem) fm.mem[id][fm.cur[id]] = r1(fm.a[id]); }
  }
  // remembered but inactive signatures fade slowly (≈ 10% of the gap above the floor in 4 weeks)
  if (fm.mem) for (const id of AREA_IDS) { const m = fm.mem[id]; for (const s in m) if (s !== fm.cur[id]) m[s] = r1(Math.max(FLOOR, m[s] - k * 0.0035 * (m[s] - FLOOR))); }
  if (fm.p && isDetail(W, cid)) {
    const tac = activeTactics(W, cid);
    const roleOf = {}; (tac.slots || []).forEach((s) => { if (s.pid != null) roleOf[s.pid] = s; });
    for (const pid in fm.p) {
      const p = W.players[pid]; if (!p || isInjured(W, p)) continue;
      const P = fm.p[pid]; const pm = mindOf(p) * fx.tacFamiliarity * intM;
      const cap = 1 + ((p.at && p.at.dec) || 10) / 200; // smart players can read the plan a bit better than the team
      for (let i = 0; i < AREA_IDS.length; i++) {
        const u = units[AREA_IDS[i]] || 0; if (!u) continue;
        P.k[i] = r2(Math.min(cap, P.k[i] + 0.018 * u * k * pm * Math.max(0, cap - P.k[i])));
      }
      const s = roleOf[pid];
      if (s && units.roles) roleGain(W, P, p, s, units.roles * k * pm * 0.8);
    }
  }
  legacy(W, cid);
}
function roleKey(s) { return `${s.role}@${slotPos(s.slot)}`; }
function roleGain(W, P, p, s, u) {
  const key = roleKey(s);
  if (P.r[key] == null) { P.r[key] = roleStart(p, s); const ks = Object.keys(P.r); if (ks.length > 6) { ks.sort((a, b) => P.r[a] - P.r[b]); delete P.r[ks[0] === key ? ks[1] : ks[0]]; } }
  P.r[key] = r1(clamp(P.r[key] + B * u * (1 - P.r[key] / 100), 0, 100));
}
/** Starting role familiarity: position rating at the slot's position plus his adaptability. */
function roleStart(p, s) {
  const pr = posRating(p, slotPos(s.slot));
  return r1(clamp(8 + pr * 2.1 + (((p.hid && p.hid.adapt) || 10) - 10) * 0.8, 5, 60));
}
export function posRating(p, pos) { if (!p) return 0; if (p.posR && p.posR[pos] != null) return p.posR[pos]; return (p.pos || [])[0] === pos ? 20 : (p.pos || []).includes(pos) ? 17 : 0; }
/** Engine slot name ('DCL', 'MCR', 'STL') → schema position. */
export const slotPos = (sl) => (!sl ? 'MC' : /^DC/.test(sl) ? 'DC' : /^MC/.test(sl) ? 'MC' : /^DM/.test(sl) ? 'DM' : /^ST/.test(sl) ? 'ST' : sl);

/** After a match: the setup used gets match units; players who played gain understanding and role familiarity. */
export function afterMatch(W, cid, rows = {}) {
  const club = W.clubs[cid]; if (!club || !club.training) return;
  const fm = sync(W, cid); const fx = effects(W, cid);
  const xi = xiIds(W, cid).map((id) => W.players[id]).filter(Boolean);
  const mind = xi.length ? avg(xi, mindOf) : 1;
  for (const id of AREA_IDS) { grow(fm, id, MATCH_UNITS[id], (id === 'setpieces' ? fx.spFamiliarity : fx.tacFamiliarity) * mind); fm.use[id] = r2((fm.use[id] || 0) + MATCH_UNITS[id]); }
  if (fm.p && isDetail(W, cid)) {
    const tac = activeTactics(W, cid);
    const slotOfPid = {}; (tac.slots || []).forEach((s) => { if (s.pid != null) slotOfPid[s.pid] = s; });
    for (const pid in rows) {
      const P = fm.p[pid]; const p = W.players[pid]; const mins = (rows[pid] && rows[pid].mins) || 0;
      if (!P || !p || mins <= 0) continue;
      const f = mins / 90, pm = mindOf(p);
      const cap = 1 + ((p.at && p.at.dec) || 10) / 200;
      for (let i = 0; i < AREA_IDS.length; i++) P.k[i] = r2(Math.min(cap, P.k[i] + 0.03 * f * pm * Math.max(0, cap - P.k[i])));
      const s = slotOfPid[pid]; if (s) roleGain(W, P, p, s, MATCH_UNITS.roles * f * pm * 0.9);
    }
  }
  legacy(W, cid);
}

// ------------------------------------------------------------------ reading
/** Keeps club.training.fam {tactical, setpiece} 0.3..1 (older readers: dynamics, UI) derived from the areas. */
function legacy(W, cid) {
  const t = W.clubs[cid].training; const fm = t.fm;
  let s = 0, w = 0; for (const a of AREA_DEF) if (a.id !== 'setpieces') { s += fm.a[a.id] * a.w; w += a.w; }
  t.fam = { tactical: r2(0.3 + 0.7 * (s / w) / 100), setpiece: r2(0.3 + 0.7 * fm.a.setpieces / 100) };
}
function overallOf(areas, roles) {
  let s = 0, w = 0; for (const a of AREA_DEF) { s += areas[a.id] * a.w; w += a.w; }
  if (roles != null) { s += roles * ROLES_W; w += ROLES_W; }
  return s / w;
}
/** Role fit of a player in a slot 0..100: position rating (×5) 40% and familiarity with the role there 60%. */
function roleFit(P, p, s) {
  const pos = posRating(p, slotPos(s.slot)) * 5;
  const rv = P && P.r[roleKey(s)] != null ? P.r[roleKey(s)] : roleStart(p, s);
  return { fit: Math.round(0.4 * pos + 0.6 * rv), pos: Math.round(pos), role: Math.round(rv) };
}
/**
 * Effective familiarity of a club for a tactic (default: its active one). Pure read.
 * @returns {{overall:number, areas:Object<string,number>, roles:number|null, players:Object<string,{k:number[],fit:number,pos:number,role:number,slot:string,roleId:string}>}}
 */
export function evaluate(W, cid, tactics = null) {
  const club = W.clubs[cid]; if (!club || !club.training) return null;
  const fm = ensureFam(club);
  const tac = tactics ? (tactics.slots ? tactics : normTactics(tactics)) : activeTactics(W, cid);
  const sig = signatures(tac);
  const coll = {}; for (const id of AREA_IDS) coll[id] = fm.cur && fm.cur[id] === sig[id] ? fm.a[id] : lookup(fm, id, sig[id]);
  const areas = {}; const players = {};
  let roles = null;
  if (fm.p && isDetail(W, cid)) {
    const slots = (tac.slots || []).filter((s) => s.pid != null && W.players[s.pid]);
    const xi = slots.length >= 9 ? slots.map((s) => s.pid) : xiIds(W, cid);
    const kMean = AREA_IDS.map((_, i) => avg(xi, (pid) => (fm.p[pid] ? fm.p[pid].k[i] : 0.6)));
    AREA_IDS.forEach((id, i) => { areas[id] = clamp(coll[id] * Math.min(1.05, kMean[i]), 0, 100); });
    const fits = [];
    for (const s of slots) { const f = roleFit(fm.p[s.pid], W.players[s.pid], s); fits.push(f.fit); players[s.pid] = Object.assign({ k: fm.p[s.pid] ? fm.p[s.pid].k : AREA_IDS.map(() => 0.6), slot: s.slot, roleId: s.role, duty: s.duty }, f); }
    roles = fits.length ? avg(fits) : null;
  } else for (const id of AREA_IDS) areas[id] = coll[id];
  return { overall: overallOf(areas, roles), areas, roles, players, collective: coll };
}

/**
 * Engine parameter (for T2): familiarity 0..1 per area for the team and per player.
 * { v:1, overall, areas:{mentality..setpieces}, roles, players:{[pid]:{role, pos, areas:{…}}} } — players only for the
 * user's club (AI clubs: {} → the engine uses the team areas for everyone).
 */
export function engineFamiliarity(W, cid, tactics = null) {
  const e = evaluate(W, cid, tactics); if (!e) return null;
  const areas = {}; for (const id of AREA_IDS) areas[id] = r2(e.areas[id] / 100);
  const players = {};
  for (const pid in e.players) {
    const x = e.players[pid]; const pa = {};
    AREA_IDS.forEach((id, i) => { pa[id] = r2(clamp(e.collective[id] * x.k[i], 0, 100) / 100); });
    players[pid] = { role: r2(x.fit / 100), pos: r2(x.pos / 100), areas: pa };
  }
  return { v: 1, overall: r2(e.overall / 100), areas, roles: e.roles == null ? null : r2(e.roles / 100), players };
}

/** Weekly team familiarity history (user club; Mondays). Keeps 156 weeks. */
export function weekly(W, cid) {
  const club = W.clubs[cid]; if (!club || !club.training) return;
  const fm = ensureFam(club); const e = evaluate(W, cid);
  fm.hist = fm.hist || [];
  if (fm.hist.length && fm.hist[fm.hist.length - 1][0] === W.date) return;
  fm.hist.push([W.date, Math.round(e.overall)].concat(AREA_IDS.map((id) => Math.round(e.areas[id])), [e.roles == null ? null : Math.round(e.roles)]));
  if (fm.hist.length > 156) fm.hist.splice(0, fm.hist.length - 156);
}
export const isMonday = (W) => dow(W.date) === 1;
export { FLOOR };

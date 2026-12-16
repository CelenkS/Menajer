// Menajer 26 — tactical familiarity (T4): per-area familiarity 0..100 at team and player level.
//
// Model (all deterministic; no rng):
//  • 12 team areas (ids shared with T5's familiarity screen) + player roles. Each area depends on a set of tactic
//    options (AREA_DEF.keys). The team's familiarity for an area is stored PER OPTION SET ("signature"), e.g. the
//    pressing area remembers its value for {press 2, trigger 2, tackle 2, preventShort 0} and separately for {press 3…}.
//    So saved tactics keep their familiarity when switching between them, and going back to an old setting restores it.
//  • Changing an option activates a new signature. Its starting value is seeded from the closest remembered one minus
//    a loss that grows with the size of the change: v' = 20 + (v − 20)·(1 − loss), loss = min(.9, .15 + .75·dist).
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
import { IP_FORMATIONS, IP_ROLES, OOP_ROLES } from '../match/roles2.js';
import { caOfLevel } from '../world/ability.js';
/** Attribute in the units the learning rates were tuned on (old scale, CA = 10 × M): same CA → same value. T1 scale v2. */
const atT = (at, k) => (at && at[k] != null ? caOfLevel(at[k]) / 10 : 10);
import { normTactics, defaultTactics, pickXI, aiTactics } from '../match/tactics.js';

/** k: [key, type, weight]. type n:a:b numeric range, b boolean, c categorical ('mixed' is half-way), F formation, R roles, O object. */
export const AREA_DEF = [
  { id: 'mentality', n: 'Mentalite', w: 1, keys: [['mentality', 'n', 1, 5, 1], ['creative', 'n', 1, 3, 0.4]] },
  { id: 'passing', n: 'Pas yapısı', w: 1, keys: [['direct', 'n', 1, 3, 1], ['passStyle', 'c', 0, 0, 0.8]] },
  { id: 'tempo', n: 'Tempo', w: 0.8, keys: [['tempo', 'n', 1, 3, 1], ['gkSpeed', 'c', 0, 0, 0.3]] },
  { id: 'shapeIn', n: 'Top bizdeyken şekil', w: 1.3, keys: [['ipShape', 'F', 0, 0, 1], ['width', 'n', 1, 3, 0.5], ['overlapL', 'n', -1, 1, 0.25], ['overlapR', 'n', -1, 1, 0.25]] },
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
  matchPrep: { shapeOut: 0.7, press: 0.7, engage: 0.6, line: 0.7, transition: 0.6, mentality: 0.5, tempo: 0.3, setpieces: 0.4, roles: 0.6 },
  setpiece: { setpieces: 1.5 },
  attack: { chances: 0.4, shapeIn: 0.3, transition: 0.2, roles: 0.25 },
  defence: { shapeOut: 0.35, line: 0.4, press: 0.25, roles: 0.25 },
  technical: { passing: 0.35, buildup: 0.4, tempo: 0.15 },
  teamBond: { shapeIn: 0.1, shapeOut: 0.1, transition: 0.1 },
  physical: { press: 0.15 },
};
/** Units from a full match played with the setup. */
export const MATCH_UNITS = Object.assign(Object.fromEntries(AREA_IDS.map((id) => [id, 1])), { setpieces: 0.6, roles: 1.2 });
const B = 6; // points per unit at v = 0 for an average staff/squad (calibrated: new career → İyi in ≈ 5 weeks, 70–80 at 6 weeks)
const FLOOR = 15;
const MEM_MAX = 5; // remembered signatures per area

// ------------------------------------------------------------------ signatures and distances
const optVal = (t, key) => {
  if (key === 'formation') return t.formation;
  if (key === 'ipShape') return t.ipFormation || t.formation; // design ip-oop-roles §1.1: null = same as the OOP shape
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
  const A = IP_FORMATIONS[f1] || FORMATIONS[f1], Bf = IP_FORMATIONS[f2] || FORMATIONS[f2];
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
export const changeLoss = (d) => (d <= 0 ? 0 : Math.min(0.9, 0.15 + 0.75 * d));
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
    // a save from before per-area familiarity in which the user had already worked with the squad keeps its level
    t.fm = { v: 1, a, use: {}, mgr: club.managerId ?? null, legacy: !!(t.fam && (t.fam.tactical !== 0.55 || t.fam.setpiece !== 0.45)) };
  }
  return t.fm;
}
const isDetail = (W, cid) => !!(W.me && W.me.clubId != null && +W.me.clubId === +cid);

/** The setup a manager drills (AI clubs, and the squad's knowledge when the user takes over): his style's tactic with
 *  deterministic personal details (pass style, pressing triggers, focus, routines…), so two managers rarely match. */
export function managerTactics(W, cid, mgrId) {
  const m = W.people && W.people[mgrId];
  const st = m && m.style && (m.style.philosophy || m.style);
  const STY = { possession: 'possession', gegenpress: 'pressing', counter: 'counter', direct: 'counter', wing: 'wing', balanced: 'balanced', defensive: 'defensive' };
  const seed = mgrId != null ? mgrId : 'club' + cid;
  let n = 0; const rng = () => (hash('mgrTac', seed, n++) % 100000) / 100000;
  const t = aiTactics({ style: STY[st] || ['balanced', 'counter', 'pressing', 'possession', 'wing', 'defensive'][hash('mgrSty', seed) % 6], rel: 0, rng });
  const f = m && m.style && m.style.formation; if (f && FORMATIONS[f]) t.formation = f;
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  Object.assign(t, { passStyle: pick(['mixed', 'feet', 'space']), trigger: pick([1, 2, 2, 3]), creative: pick([1, 2, 2, 3]), focus: pick(['mixed', 'mixed', 'left', 'right', 'centre']),
    gkDist: t.gkDist !== 'mixed' ? t.gkDist : pick(['mixed', 'short', 'long']), stepUp: pick([1, 2, 2, 3]), marking: pick(['zonal', 'zonal', 'man']), tempo: t.tempo !== 2 ? t.tempo : pick([1, 2, 2, 3]),
    routines: { corner: pick(['near', 'far', 'short']), fk: pick(['auto', 'direct', 'cross']), throw: pick(['short', 'long']) }, playOut: undefined });
  return normTactics(t);
}
/** The tactic the familiarity is measured against: the club's tactics, or (AI) its manager's setup. */
export function activeTactics(W, cid) {
  const c = W.clubs[cid];
  if (c.tactics && c.tactics.slots) return c.tactics;
  if (!isDetail(W, cid)) return managerTactics(W, cid, c.managerId);
  // the user's club before any tactic is saved: default tactic with the best XI (cached per day and squad)
  const key = W.date + '|' + (c.squad || []).length;
  if (c.__famT && c.__famT.key === key) return c.__famT.t;
  const t = normTactics(defaultTactics('4-2-3-1'));
  withXI(W, c, t);
  Object.defineProperty(c, '__famT', { value: { key, t }, enumerable: false, configurable: true, writable: true });
  return t;
}
/**
 * The setup a manager inherits on taking a job: the last manager's system (kept through a vacancy) with the best fit XI.
 * Keeping it starts at the "unchanged predecessor" familiarity (≈ 50); changing it costs as usual.
 */
export function inheritedTactics(W, cid) {
  const c = W.clubs[cid]; const fm = c.training && c.training.fm;
  const prev = fm && fm.mgr != null && fm.mgr !== (W.me && W.me.personId) ? fm.mgr : null;
  return withXI(W, c, managerTactics(W, cid, prev));
}
function withXI(W, c, t) {
  const xi = pickXI((c.squad || []).map((id) => W.players[id]).filter((p) => p && !isInjured(W, p)), t);
  t.slots.forEach((s, i) => { s.pid = xi[i] ? xi[i].id : null; });
  return t;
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
  const prevMgr = fm.mgr ?? null;
  // a new manager brings new ideas (a vacancy does not count: the caretaker keeps the last manager's system)
  if (club.managerId != null && club.managerId !== prevMgr) {
    if (prevMgr != null && club.managerId != null) {
      for (const id of AREA_IDS) fm.a[id] = seeded(fm.a[id], 0.29);
      if (fm.mem) for (const id in fm.mem) for (const s in fm.mem[id]) fm.mem[id][s] = r1(seeded(fm.mem[id][s], 0.29));
    }
    fm.mgr = club.managerId;
  }
  if (!isDetail(W, cid)) {
    if (fm.taken) { delete fm.mem; delete fm.cur; delete fm.pk; delete fm.p; fm.taken = false; } // the user left: back to the light model
    return fm;
  }
  let took = false;
  if (!fm.taken) {
    if (fm.legacy) legacyStart(W, cid, fm); else { takeover(W, cid, fm, prevMgr); took = true; }
    fm.taken = true;
  }
  const sig = signatures(activeTactics(W, cid));
  // churn: areas changed over the last ~2 weeks. Many changes at once (a new system), or changing often, confuse the
  // squad beyond each area's own loss: newly seeded setups lose another 3.5% per recent change (max 50%).
  const changed = AREA_IDS.filter((id) => fm.cur[id] !== sig[id]);
  if (changed.length) {
    const ch = fm.chg || { d: W.date, n: 0 };
    ch.n = r2(ch.n * Math.pow(0.93, Math.max(0, daysBetween(ch.d, W.date))) + changed.length); ch.d = W.date; fm.chg = ch;
  }
  const churn = clamp(1 - 0.035 * ((fm.chg && fm.chg.n) || 0), 0.5, 1);
  for (const id of changed) {
    const m = fm.mem[id];
    if (m[sig[id]] == null) {
      m[sig[id]] = r1(FLOOR + (lookup(fm, id, sig[id]) - FLOOR) * churn);
      const ks = Object.keys(m);
      if (ks.length > MEM_MAX) { ks.sort((x, y) => m[x] - m[y]); for (const k of ks) { if (Object.keys(m).length <= MEM_MAX) break; if (k !== sig[id]) { delete m[k]; if (fm.pk && fm.pk[id]) delete fm.pk[id][k]; } } }
    }
    fm.cur[id] = sig[id]; fm.a[id] = m[sig[id]];
  }
  // players: new arrivals start lower, leavers are dropped
  const first = !fm.p; fm.p = fm.p || {};
  const ids = new Set((club.squad || []).concat(club.youthSquad || []));
  for (const pid in fm.p) if (!ids.has(+pid) && !ids.has(pid)) delete fm.p[pid];
  for (const pid of ids) if (!fm.p[pid]) fm.p[pid] = newPlayerFam(W, W.players[pid], first);
  if (took) capTakeover(W, cid, fm);
  return fm;
}
/**
 * Day one under a new manager stays under 40 unless he keeps the predecessor's setup unchanged: whatever carries over
 * from a similar system (same formation, similar instructions) is the squad's habit, not the new manager's plan.
 * A same-system takeover therefore sits at 36–39, a different system lower (25–35).
 */
export const TAKEOVER_MAX = 39;
function capTakeover(W, cid, fm) {
  const ps = fm.prevSetup && fm.prevSetup.sig; if (!ps) return;
  const diff = AREA_IDS.filter((id) => fm.cur[id] !== ps[id]).length;
  if (diff < 2) return; // the predecessor's setup kept as it was (≈ 49–54, design rule)
  const target = TAKEOVER_MAX - 1.5 - (hash('cap', cid) % 20) / 10; // 35.5–37.5 before rounding effects
  for (let it = 0; it < 8; it++) {
    const o = evaluate(W, cid).overall; if (o < TAKEOVER_MAX) break;
    const k = clamp((target - FLOOR) / Math.max(1, o - FLOOR), 0.5, 0.98);
    for (const id of AREA_IDS) { const v = r1(FLOOR + (fm.a[id] - FLOOR) * k); fm.a[id] = v; fm.mem[id][fm.cur[id]] = v; }
  }
}
/**
 * The user takes over (new career or job change): the squad knows the PREVIOUS manager's setup, moderately
 * (48–55 per area: they have not worked with the new coach yet), and each player knows the roles he played in it.
 * The user's own tactic is then seeded from that setup by distance: kept options stay ≈ 48–55, changed ones ≈ 15–40.
 */
function takeover(W, cid, fm, prevMgr) {
  const club = W.clubs[cid];
  const prevT = withXI(W, club, managerTactics(W, cid, prevMgr != null && prevMgr !== (W.me && W.me.personId) ? prevMgr : null));
  const ps = signatures(prevT);
  fm.mem = {}; fm.cur = {}; fm.pk = {}; delete fm.p;
  for (const id of AREA_IDS) { const v = r1(clamp(0.8 * fm.a[id], 48, 55)); fm.a[id] = v; fm.mem[id] = { [ps[id]]: v }; fm.cur[id] = ps[id]; notePeak(fm, id, ps[id], v); }
  fm.prevSetup = { formation: prevT.formation, mgr: prevMgr, sig: ps };
  // roles each player actually played for the previous manager: 50 + 4 per year at the club, max 62
  const by = slotsByPid(prevT);
  for (const pid of club.squad || []) {
    const p = W.players[pid]; const s = by[pid]; if (!p || !s) continue;
    const yrs = p.con && p.con.since ? Math.max(0, daysBetween(p.con.since, W.date) / 365) : 0;
    const v = Math.min(62, Math.round(50 + 4 * yrs));
    p.roleFam = p.roleFam || {}; p.roleFamPk = p.roleFamPk || {};
    for (const r of s.roles) { if (!(p.roleFam[r] >= v)) p.roleFam[r] = v; if (!(p.roleFamPk[r] >= v)) p.roleFamPk[r] = v; }
  }
}
/** Old save in which the user already worked with the squad: keep the level (design §5.2 migration). */
function legacyStart(W, cid, fm) {
  const club = W.clubs[cid]; const sig = signatures(activeTactics(W, cid));
  const lf = club.tactics && typeof club.tactics.familiarity === 'number' ? club.tactics.familiarity : null;
  if (lf != null) fm.a.shapeIn = fm.a.shapeOut = clamp(lf <= 1 ? lf * 100 : lf, FLOOR, 100);
  fm.mem = {}; fm.cur = {}; fm.pk = {};
  for (const id of AREA_IDS) { fm.mem[id] = { [sig[id]]: r1(fm.a[id]) }; fm.cur[id] = sig[id]; notePeak(fm, id, sig[id], fm.a[id]); }
  migrateRoles(W, cid);
}
/** Understanding ratio for a player who has just appeared in the squad. */
function newPlayerFam(W, p, first) {
  if (!p) return { k: AREA_IDS.map(() => 0.6) };
  const at = p.at || {}, adapt = (p.hid && p.hid.adapt) || 10;
  const tenure = p.con && p.con.since ? daysBetween(p.con.since, W.date) : 999;
  const youth = p.clubId != null && W.clubs[p.clubId] && (W.clubs[p.clubId].youthSquad || []).includes(p.id);
  const mind = (atT(at, 'dec') + atT(at, 'tea')) / 2;
  let k;
  if (first || tenure > 60) k = clamp(0.8 + Math.min(tenure, 900) / 4500 + (mind - 10) / 100, 0.75, 1.02); // established
  else k = clamp(0.3 + adapt * 0.018 + (mind - 10) * 0.01 + (youth ? 0.15 : 0), 0.3, 0.8); // new signing
  return { k: AREA_IDS.map((_, i) => r2(clamp(k + ((hash('k', p.id, i) % 9) - 4) / 100, 0.3, 1.1))) };
}

// ------------------------------------------------------------------ growth
/** Coaching multiplier: assistant manager for tactical areas and roles, set-piece coach for set pieces (10 → 1.0, 5 → .78, 20 → 1.45). */
export const staffMul = (fx, area) => 0.55 + (area === 'setpieces' ? fx.q.setpiece : fx.q.assistant) / 22;
const mindOf = (p) => { const at = p && p.at; return 0.8 + (atT(at, 'dec') + atT(at, 'tea')) / 100 + (((p && p.hid && p.hid.adapt) || 10) - 10) / 100; };
function xiIds(W, cid) {
  const c = W.clubs[cid];
  const ids = c.tactics && c.tactics.slots ? c.tactics.slots.map((s) => s.pid).filter((id) => id != null && W.players[id]) : [];
  if (ids.length >= 9) return ids;
  return (c.squad || []).map((id) => W.players[id]).filter(Boolean).sort((a, b) => (b.ca || 0) - (a.ca || 0)).slice(0, 11).map((p) => p.id);
}
/** Ceiling a club can reach in an area: coaching and the XI's football intelligence (avg staff/squad → 84; best ≈ 99). */
export const ceilOf = (fx, area, mind) => clamp(98 + (((area === 'setpieces' ? fx.q.setpiece : fx.q.assistant) || 10) - 10) * 0.5 + (mind - 1) * 15, 88, 100);
function grow(fm, area, units, mul, ceil = 100) {
  const v = fm.a[area];
  const nv = clamp(v + B * units * mul * (1 - v / ceil), 0, 100);
  fm.a[area] = nv;
  if (fm.mem && fm.cur) { fm.mem[area][fm.cur[area]] = r1(nv); notePeak(fm, area, fm.cur[area], nv); }
}
function notePeak(fm, area, sig, v) { const pk = (fm.pk = fm.pk || {}); const m = (pk[area] = pk[area] || {}); if (!(m[sig] >= v)) m[sig] = r1(v); }
/** Decay floor of a remembered setup: 50% of its peak (design §5.2), never below FLOOR. */
const floorOf = (fm, area, sig) => Math.max(FLOOR, 0.5 * ((fm.pk && fm.pk[area] && fm.pk[area][sig]) || 0));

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
  // diminishing returns within one day: beyond one session's worth an area gains a third as much
  for (const a in units) if (units[a] > 1) units[a] = 1 + (units[a] - 1) * 0.35;
  const xi = xiIds(W, cid).map((id) => W.players[id]).filter(Boolean);
  const mind = xi.length ? avg(xi, mindOf) : 1;
  const intM = Math.sqrt(intensityDev);
  const dec = Math.pow(6 / 7, k);
  for (const id of AREA_IDS) {
    const u = units[id] || 0;
    fm.use[id] = r2((fm.use[id] || 0) * dec + u * k);
    if (u > 0) grow(fm, id, u * k, staffMul(fx, id) * mind * intM, ceilOf(fx, id, mind));
    // slow decay when the area is hardly trained (< 1 unit over the last week); never below the floor
    if (fm.use[id] < 1) { const fl = fm.mem ? floorOf(fm, id, fm.cur[id]) : FLOOR; fm.a[id] = Math.max(fl, fm.a[id] - k * 0.004 * Math.max(0, fm.a[id] - FLOOR)); if (fm.mem) fm.mem[id][fm.cur[id]] = r1(fm.a[id]); }
  }
  // remembered but inactive signatures fade slowly (≈ 10% of the gap above the floor in 4 weeks)
  if (fm.mem) for (const id of AREA_IDS) { const m = fm.mem[id]; for (const s in m) if (s !== fm.cur[id]) m[s] = r1(Math.max(floorOf(fm, id, s), m[s] - k * 0.0035 * (m[s] - FLOOR))); }
  if (fm.p && isDetail(W, cid)) {
    const tac = activeTactics(W, cid);
    const roleOf = slotsByPid(tac);
    for (const pid in fm.p) {
      const p = W.players[pid]; const P = fm.p[pid];
      if (!p) continue;
      if (isInjured(W, p)) { P.out = (P.out || 0) + k; continue; }
      if (P.out >= 28) { // back from a long injury: a little of the plan has slipped
        const f = P.out >= 90 ? 0.9 : 0.95;
        P.k = P.k.map((x) => r2(x * f));
        if (p.roleFam) for (const r in p.roleFam) p.roleFam[r] = r1(p.roleFam[r] * (f + 0.03));
      }
      if (P.out) delete P.out; const pm = mindOf(p) * staffMul(fx, 'roles') * intM;
      const cap = 1 + atT(p.at, 'dec') / 200; // smart players can read the plan a bit better than the team
      for (let i = 0; i < AREA_IDS.length; i++) {
        const u = units[AREA_IDS[i]] || 0; if (!u) continue;
        P.k[i] = r2(Math.min(cap, P.k[i] + 0.04 * u * k * pm * Math.max(0, cap - P.k[i])));
      }
      const s = roleOf[pid];
      if (s && units.roles) for (const r of s.roles) roleGain(p, r, s.pos, units.roles * k * pm * 0.8);
    }
  }
  legacy(W, cid);
}
// ------------------------------------------------------------------ IP / OOP role familiarity (design ip-oop-roles §5)
// Stored on the player (it travels with him): p.roleFam = {roleId: 0..100}, p.roleFamPk = {roleId: peak}.
// Role ids are the design's i_* (in possession) and o_* (out of possession) ids. Until T2's v2 tactics land
// (slots with ip/oop), a slot's legacy role+duty is mapped through LEGACY_MAP (§1.5).
const LM = {
  gk: { '*': ['i_gk', 'o_gkl'] }, sk: { '*': ['i_gkb', 'o_gks'] },
  cd: { '*': ['i_cb', 'o_cbz'], st: ['i_cb', 'o_cbs'], co: ['i_cb', 'o_cbc'] }, bpd: { '*': ['i_bpd', 'o_cbz'], st: ['i_bpd', 'o_cbs'], co: ['i_bpd', 'o_cbc'] },
  ncb: { '*': ['i_cb', 'o_cbz'], st: ['i_cb', 'o_cbs'] },
  fb: { de: ['i_sfb', 'o_fbd'], su: ['i_fb', 'o_fbd'], at: ['i_ofb', 'o_fbd'] }, wb: { de: ['i_fb', 'o_fbd'], su: ['i_wb', 'o_fbd'], at: ['i_wb', 'o_fbp'] },
  ifb: { '*': ['i_ifb', 'o_fbn'] }, nfb: { '*': ['i_sfb', 'o_fbn'] }, cwb: { '*': ['i_wb', 'o_fbd'], at: ['i_wb', 'o_fbp'] },
  anc: { '*': ['i_anc', 'o_scr'] }, dlp: { '*': ['i_dlp', 'o_scr'], su: ['i_dlp', 'o_mz'] }, bwm: { '*': ['i_cm', 'o_bwm'] }, reg: { '*': ['i_reg', 'o_mz'] },
  cm: { de: ['i_cm', 'o_scr'], '*': ['i_cm', 'o_mz'], at: ['i_box', 'o_mz'] }, b2b: { '*': ['i_box', 'o_bwm'] }, ap: { '*': ['i_ap', 'o_mz'] },
  mez: { '*': ['i_hs', 'o_mz'], at: ['i_hs', 'o_wcv'] }, car: { '*': ['i_cm', 'o_wcv'] },
  wm: { '*': ['i_wm', 'o_wtr'], at: ['i_w', 'o_wtr'] }, w: { '*': ['i_w', 'o_wtr'], at: ['i_w', 'o_whi'] }, dw: { '*': ['i_wm', 'o_wtr'], su: ['i_wm', 'o_wpr'] },
  wp: { '*': ['i_wp', 'o_wtr'] }, if: { '*': ['i_if', 'o_wtr'], at: ['i_if', 'o_whi'] }, iw: { '*': ['i_iw', 'o_wtr'] },
  am: { '*': ['i_am', 'o_amd'], at: ['i_am', 'o_amp'] }, ss: { '*': ['i_ss', 'o_amp'] }, trq: { '*': ['i_fr', 'o_amp'] },
  af: { '*': ['i_af', 'o_sth'] }, p: { '*': ['i_p', 'o_sth'] }, tm: { '*': ['i_tm', 'o_sts'], at: ['i_tm', 'o_sth'] }, f9: { '*': ['i_f9', 'o_sts'] },
  pf: { '*': ['i_st', 'o_stp'], at: ['i_af', 'o_stp'] }, cf: { '*': ['i_st', 'o_sts'], at: ['i_st', 'o_sth'] }, dlf: { '*': ['i_dlf', 'o_sts'], at: ['i_dlf', 'o_sth'] },
};
const GROUP_DEFAULT = { GK: ['i_gk', 'o_gkl'], CB: ['i_cb', 'o_cbz'], FB: ['i_fb', 'o_fbd'], WB: ['i_wb', 'o_fbd'], DM: ['i_anc', 'o_scr'], CM: ['i_cm', 'o_mz'], WM: ['i_wm', 'o_wtr'], W: ['i_w', 'o_wtr'], AM: ['i_am', 'o_amd'], ST: ['i_st', 'o_sts'] };
const POS_GROUP = { GK: 'GK', DC: 'CB', DL: 'FB', DR: 'FB', WBL: 'WB', WBR: 'WB', DM: 'DM', MC: 'CM', ML: 'WM', MR: 'WM', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' };
/** [ipRoleId, oopRoleId] of a slot: v2 slots carry them; legacy role/duty goes through LEGACY_MAP. */
export function slotRoles(s, g) {
  if (s.ip && s.oop) return [s.ip, s.oop];
  const m = LM[s.role];
  let pair = m ? m[s.duty] || m['*'] || Object.values(m)[0] : null;
  if (s.role === 'ap' && s.duty === 'at' && g === 'AM') pair = ['i_ap', 'o_amd'];
  return pair || GROUP_DEFAULT[g] || GROUP_DEFAULT.CM;
}
const FAMILIES = {
  width: 'i_fb i_ofb i_wb i_wm i_w i_wcm i_sfb', inside: 'i_ifb i_pwb i_ufb i_iw i_if i_wp i_hw i_hs', build: 'i_cb i_bpd i_ccb i_hb i_anc i_dlp i_reg i_gkb',
  runner: 'i_box i_ss i_af i_p i_cf', link: 'i_ap i_am i_fr i_f9 i_dlf i_tm i_st i_cm', block: 'o_cbz o_cbc o_fbd o_fbn o_mz o_scr o_wtr o_amd o_std',
  press: 'o_cbs o_fbp o_bwm o_wpr o_amh o_stp', mark: 'o_trk o_amp o_sts o_wcv', counter: 'o_whi o_sth', gk: 'i_gk i_gkb o_gkl o_gks',
};
/** Pitch area of each role (G keeper, D defence, M midfield, A attack) for the similarity rule. */
const AREA_OF = {};
for (const [a, ids] of Object.entries({ G: 'i_gk i_gkb o_gkl o_gks', D: 'i_fb i_ofb i_wb i_sfb i_ifb i_pwb i_ufb i_cb i_bpd i_ccb o_cbz o_cbc o_fbd o_fbn o_cbs o_fbp',
  M: 'i_wm i_wcm i_hw i_hs i_hb i_anc i_dlp i_reg i_box i_cm o_mz o_scr o_wtr o_bwm o_wpr o_trk o_wcv', A: 'i_w i_iw i_if i_wp i_ss i_af i_p i_cf i_ap i_am i_fr i_f9 i_dlf i_tm i_st o_amd o_std o_amh o_stp o_amp o_sts o_whi o_sth' })) for (const id of ids.split(' ')) AREA_OF[id] = a;
const FAMILY_OF = {}; for (const [f, ids] of Object.entries(FAMILIES)) for (const id of ids.split(' ')) if (!FAMILY_OF[id] || f !== 'gk') FAMILY_OF[id] = FAMILY_OF[id] || f;
/** Similarity of two roles (design §5.2): same family .8 · same area & phase .55 · same area, other phase .35 · else .15. */
export function roleSim(a, b) {
  if (a === b) return 1;
  if (FAMILY_OF[a] && FAMILY_OF[a] === FAMILY_OF[b]) return 0.8;
  if (AREA_OF[a] && AREA_OF[a] === AREA_OF[b]) return a[0] === b[0] ? 0.55 : 0.35;
  return 0.15;
}
/** Role familiarity words (player cards): Yeni < 40 ≤ Öğreniyor < 65 ≤ Alışık < 85 ≤ Ustalaştı (T5's role picker bands). */
export const ROLE_NEW_MAX = 38;
export const roleWord = (v) => (v < 40 ? 'Yeni' : v < 65 ? 'Öğreniyor' : v < 85 ? 'Alışık' : 'Ustalaştı');
/** Start value for a role a player has never played: position fit at the slot, or transfer from a similar known role. */
export function roleStart(p, roleId, pos) {
  const base = 15 + 20 * clamp(posRating(p, pos) / 20, 0, 1);
  let best = 0; const rf = (p && p.roleFam) || {};
  for (const r in rf) best = Math.max(best, rf[r] * roleSim(roleId, r));
  return r1(clamp(Math.max(base, best), 10, ROLE_NEW_MAX)); // a role he has never played is always 'Yeni'
}
/** Current familiarity of a player with a role (start value when never played; nothing is stored by reading). */
export const roleFamOf = (p, roleId, pos) => (p && p.roleFam && p.roleFam[roleId] != null ? p.roleFam[roleId] : roleStart(p, roleId, pos));
function roleGain(p, roleId, pos, u) {
  const rf = (p.roleFam = p.roleFam || {}); const pk = (p.roleFamPk = p.roleFamPk || {});
  if (rf[roleId] == null) rf[roleId] = roleStart(p, roleId, pos);
  rf[roleId] = r1(clamp(rf[roleId] + B * u * (1 - rf[roleId] / 110), 0, 100));
  if (!(pk[roleId] >= rf[roleId])) pk[roleId] = rf[roleId];
}
/** pid → {pos, g, roles:[ip, oop]} for the slots of a tactic. */
function slotsByPid(tac) {
  const shape = FORMATIONS[tac.formation] || [];
  const out = {};
  (tac.slots || []).forEach((s, i) => { if (s.pid == null) return; const g = (shape[i] && shape[i].g) || 'CM'; out[s.pid] = { slot: s.slot, pos: slotPos(s.slot), g, roles: slotRoles(s, g), role: s.role, duty: s.duty }; });
  return out;
}
/** Save migration (design §5.2): each player's current (or position-default) IP and OOP role start at 70 + 10 × years at the club, max 90. */
function migrateRoles(W, cid) {
  const club = W.clubs[cid]; const bySlot = slotsByPid(activeTactics(W, cid));
  for (const pid of (club.squad || []).concat(club.youthSquad || [])) {
    const p = W.players[pid]; if (!p || p.roleFam) continue;
    const yrs = p.con && p.con.since ? Math.max(0, daysBetween(p.con.since, W.date) / 365) : 0;
    const v = Math.min(90, Math.round(70 + 10 * yrs));
    const s = bySlot[pid];
    const pair = s ? s.roles : GROUP_DEFAULT[POS_GROUP[(p.pos || [])[0]] || 'CM'];
    p.roleFam = { [pair[0]]: v, [pair[1]]: v }; p.roleFamPk = { ...p.roleFam };
  }
}
/** Weekly: roles a player is not set to fade −0.5 a week, never below half their peak (design §5.2). */
function decayRoles(W, cid) {
  const club = W.clubs[cid]; const bySlot = slotsByPid(activeTactics(W, cid));
  for (const pid of club.squad || []) {
    const p = W.players[pid]; if (!p || !p.roleFam) continue;
    const used = bySlot[pid] ? bySlot[pid].roles : [];
    for (const r in p.roleFam) if (!used.includes(r)) p.roleFam[r] = r1(Math.max(0.5 * ((p.roleFamPk && p.roleFamPk[r]) || p.roleFam[r]), p.roleFam[r] - 0.5));
  }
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
  for (const id of AREA_IDS) { grow(fm, id, MATCH_UNITS[id], staffMul(fx, id) * mind, ceilOf(fx, id, mind)); fm.use[id] = r2((fm.use[id] || 0) + MATCH_UNITS[id]); }
  if (fm.p && isDetail(W, cid)) {
    const tac = activeTactics(W, cid);
    const slotOfPid = slotsByPid(tac);
    for (const pid in rows) {
      const P = fm.p[pid]; const p = W.players[pid]; const mins = (rows[pid] && rows[pid].mins) || 0;
      if (!P || !p || mins <= 0) continue;
      const f = mins / 90, pm = mindOf(p);
      const cap = 1 + atT(p.at, 'dec') / 200;
      for (let i = 0; i < AREA_IDS.length; i++) P.k[i] = r2(Math.min(cap, P.k[i] + 0.03 * f * pm * Math.max(0, cap - P.k[i])));
      const s = slotOfPid[pid]; if (s && mins >= 30) for (const r of s.roles) roleGain(p, r, s.pos, MATCH_UNITS.roles * f * pm * 0.9);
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
/** Role fit 0..100 of a player in a slot: position rating (×5) 20%, IP role familiarity 40%, OOP role familiarity 40%. */
function roleFit(p, s) {
  const pos = posRating(p, s.pos) * 5;
  const ip = roleFamOf(p, s.roles[0], s.pos), oop = roleFamOf(p, s.roles[1], s.pos);
  return { fit: Math.round(0.2 * pos + 0.4 * ip + 0.4 * oop), pos: Math.round(pos), ip: Math.round(ip), oop: Math.round(oop), ipRole: s.roles[0], oopRole: s.roles[1] };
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
    const bySlot = slotsByPid(tac);
    for (const s of slots) { const S = bySlot[s.pid]; const f = roleFit(W.players[s.pid], S); fits.push(f.fit); players[s.pid] = Object.assign({ k: fm.p[s.pid] ? fm.p[s.pid].k : AREA_IDS.map(() => 0.6), slot: s.slot, roleId: s.role, duty: s.duty }, f); }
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
    players[pid] = { ip: r2(x.ip / 100), oop: r2(x.oop / 100), ipRole: x.ipRole, oopRole: x.oopRole, role: r2(x.fit / 100), pos: r2(x.pos / 100), areas: pa };
  }
  return { v: 1, overall: r2(e.overall / 100), shapeIn: areas.shapeIn, shapeOut: areas.shapeOut, transition: areas.transition, areas, roles: e.roles == null ? null : r2(e.roles / 100), players };
}

/** Weekly team familiarity history (user club; Mondays). Keeps 156 weeks. */
export function weekly(W, cid) {
  const club = W.clubs[cid]; if (!club || !club.training) return;
  const fm = ensureFam(club); const e = evaluate(W, cid);
  fm.hist = fm.hist || [];
  if (fm.hist.length && fm.hist[fm.hist.length - 1][0] === W.date) return;
  if (isDetail(W, cid)) decayRoles(W, cid);
  fm.hist.push([W.date, Math.round(e.overall)].concat(AREA_IDS.map((id) => Math.round(e.areas[id])), [e.roles == null ? null : Math.round(e.roles)]));
  if (fm.hist.length > 156) fm.hist.splice(0, fm.hist.length - 156);
}
export const isMonday = (W) => dow(W.date) === 1;
export { FLOOR };

// ------------------------------------------------------------------ UI views
const KEY_TR = { mentality: 'mentalite', creative: 'yaratıcılık özgürlüğü', direct: 'pas uzunluğu', passStyle: 'pas tipi', tempo: 'tempo', gkSpeed: 'kalecinin oyunu başlatma hızı',
  formation: 'diziliş', width: 'hücum genişliği', overlapL: 'sol bindirme', overlapR: 'sağ bindirme', roles: 'roller', dwidth: 'savunma genişliği', marking: 'markaj', force: 'rakibi yönlendirme',
  press: 'pres yoğunluğu', trigger: 'pres tetikleyicisi', tackle: 'müdahale sertliği', preventShort: 'kısa oyun kurulumunu engelle', engage: 'karşılama çizgisi', line: 'savunma çizgisi',
  trap: 'ofsayt taktiği', stepUp: 'çizgiyi öne çıkarma', gkDist: 'kaleci dağıtımı', distTo: 'dağıtım hedefi', focus: 'hücum yönü', cross: 'orta sıklığı', crossType: 'orta tipi',
  shoot: 'şut sıklığı', dribble: 'dribling sıklığı', workBox: 'ceza sahasına kadar işle', earlyCross: 'erken orta', counter: 'kontratak', cpress: 'top kaybında baskı',
  setDef: 'duran top savunması', routines: 'duran top senaryoları' };
const SESSION_TR = { tactical: 'Taktik', matchPrep: 'Maç hazırlığı', setpiece: 'Duran top', attack: 'Hücum', defence: 'Savunma', technical: 'Teknik', teamBond: 'Takım kaynaşması', physical: 'Fiziksel' };
const trainedBy = (id) => Object.keys(SESSION_UNITS).filter((s) => SESSION_UNITS[s][id]).sort((a, b) => SESSION_UNITS[b][id] - SESSION_UNITS[a][id]).map((s) => SESSION_TR[s]);

/**
 * Familiarity screen data for a club (default: the user's) and tactic (default: its active one). Pure read.
 * Shape (T5): { overall, word, level, areas:[{id,name,v,word,team,trend,dependsOn,trainedBy}], roles:{v,word},
 *   players:[{pid,name,slot,pos,role,roleName,duty,v,fit,posFit,roleFam,isNew,weakest}], trend:[{date,v}],
 *   history:[{date,overall,areas,roles}], staff:{assistant,setpiece,tactical,setpieceMul}, words }
 */
export function view(W, cid = W.me && W.me.clubId, tactics = null) {
  if (cid == null || !W.clubs[cid]) return null;
  const club = W.clubs[cid]; if (!club.training) return null;
  if (isDetail(W, cid)) sync(W, cid);
  const e = evaluate(W, cid, tactics); const fm = club.training.fm;
  const H = fm.hist || [];
  const ago = H.length ? H[Math.max(0, H.length - 5)] : null;
  const areas = AREA_DEF.map((a, i) => ({
    id: a.id, name: a.n, v: Math.round(e.areas[a.id]), word: famWord(e.areas[a.id]), team: Math.round(e.collective[a.id]),
    trend: ago ? Math.round(e.areas[a.id]) - ago[2 + i] : 0,
    dependsOn: a.keys.map(([k]) => KEY_TR[k] || k), trainedBy: trainedBy(a.id),
  }));
  const fx = effects(W, cid);
  const players = Object.keys(e.players).map((pid) => {
    const x = e.players[pid]; const p = W.players[pid];
    const pv = AREA_IDS.map((id, i) => clamp(e.collective[id] * x.k[i], 0, 100));
    const weakest = AREA_IDS.map((id, i) => ({ id, name: AREA_DEF[i].n, v: Math.round(pv[i]) })).sort((a, b) => a.v - b.v).slice(0, 2);
    const tenure = p.con && p.con.since ? daysBetween(p.con.since, W.date) : 999;
    return { pid: +pid, name: p.name, slot: x.slot, pos: slotPos(x.slot), role: x.roleId, roleName: (ROLES[x.roleId] && ROLES[x.roleId].name) || x.roleId, duty: x.duty,
      v: Math.round(avg(pv)), fit: x.fit, posFit: x.pos, ipRole: x.ipRole, oopRole: x.oopRole, ip: x.ip, oop: x.oop, roleFam: Math.round((x.ip + x.oop) / 2), ipWord: roleWord(x.ip), oopWord: roleWord(x.oop), isNew: tenure < 90 && avg(x.k) < 0.8, weakest };
  });
  return {
    overall: Math.round(e.overall), word: famWord(e.overall), level: famLevel(e.overall),
    areas, roles: e.roles == null ? null : { v: Math.round(e.roles), word: famWord(e.roles) },
    players,
    trend: H.map((h) => ({ date: h[0], v: h[1] })),
    history: H.map((h) => ({ date: h[0], overall: h[1], areas: Object.fromEntries(AREA_IDS.map((id, i) => [id, h[2 + i]])), roles: h[2 + AREA_IDS.length] })),
    staff: { assistant: Math.round(fx.q.assistant), setpiece: Math.round(fx.q.setpiece), tactical: r2(staffMul(fx, 'tactical')), setpieceMul: r2(staffMul(fx, 'setpieces')) },
    words: WORDS.map(([t, w]) => ({ min: t, word: w })).reverse(),
  };
}

/**
 * What a tactic change would do to familiarity, before applying it: patch = partial tactics (as act.setTactics).
 * @returns {{before:number, after:number, word:string, areas:[{id,name,before,after,d}]}}
 */
export function preview(W, cid, patch = {}) {
  if (cid == null || !W.clubs[cid]) return null;
  if (isDetail(W, cid)) sync(W, cid);
  const cur = activeTactics(W, cid);
  const next = normTactics({ ...cur, ...patch, slots: patch.slots || (patch.formation && patch.formation !== cur.formation ? undefined : cur.slots) });
  if (!patch.slots && next.formation === cur.formation) next.slots.forEach((s, i) => { s.pid = cur.slots[i] && cur.slots[i].pid; });
  else if (!patch.slots) { // keep the same players, in order, where the new shape has room
    const ids = (cur.slots || []).map((s) => s.pid); next.slots.forEach((s, i) => { s.pid = ids[i]; });
  }
  const a = evaluate(W, cid, cur), b = evaluate(W, cid, next);
  const areas = AREA_DEF.map((d) => ({ id: d.id, name: d.n, before: Math.round(a.areas[d.id]), after: Math.round(b.areas[d.id]) })).map((x) => Object.assign(x, { d: x.after - x.before })).filter((x) => x.d);
  if (a.roles != null && b.roles != null && Math.round(b.roles) !== Math.round(a.roles)) areas.push({ id: 'roles', name: 'Oyuncu rolleri', before: Math.round(a.roles), after: Math.round(b.roles), d: Math.round(b.roles) - Math.round(a.roles) });
  const players = [];
  for (const pid in b.players) {
    const x = a.players[pid], y = b.players[pid];
    if (!x || x.ip !== y.ip || x.oop !== y.oop || x.fit !== y.fit) players.push({ pid: +pid, name: W.players[pid] && W.players[pid].name, before: x ? x.fit : null, after: y.fit, ipRole: y.ipRole, oopRole: y.oopRole, ip: y.ip, oop: y.oop });
  }
  return { before: Math.round(a.overall), after: Math.round(b.overall), word: famWord(b.overall), areas, players };
}

/** Turkish name of an IP / OOP role id (T2's role tables). */
export const roleName = (id) => (IP_ROLES[id] && IP_ROLES[id].name) || (OOP_ROLES[id] && OOP_ROLES[id].name) || id;
const roleRow = (p, id, pos, cur) => { const v = roleFamOf(p, id, pos); return { id, name: roleName(id), phase: id.startsWith('o_') ? 'oop' : 'ip', v: Math.round(v), word: roleWord(v), peak: p.roleFamPk && p.roleFamPk[id] != null ? Math.round(p.roleFamPk[id]) : null, learnt: !!(p.roleFam && p.roleFam[id] != null), current: !!cur }; };
/**
 * Role familiarity of one player (default club: the user's): his current slot's IP and OOP role, and every role he
 * has learnt, newest knowledge first. Pure read.
 * With a role id instead of a club (roleFamView(W, pid, 'i_cb')) it returns that one role row.
 * @returns {{pid, name, slot, pos, ip:{id,name,phase,v,word,peak,learnt,current}|null, oop:{…}|null, fit:number|null, roles:Array}}
 */
export function roleFamView(W, pid, cid = W.me && W.me.clubId) {
  const p = W.players[pid]; if (!p) return null;
  if (typeof cid === 'string') return roleFamOne(W, p, cid); // (pid, roleId) form
  const tac = cid != null && W.clubs[cid] ? activeTactics(W, cid) : null;
  const s = tac ? slotsByPid(tac)[pid] : null;
  const ip = s ? roleRow(p, s.roles[0], s.pos, true) : null, oop = s ? roleRow(p, s.roles[1], s.pos, true) : null;
  const pos = s ? s.pos : (p.pos || [])[0];
  const roles = Object.keys(p.roleFam || {}).filter((id) => !s || !s.roles.includes(id)).map((id) => roleRow(p, id, pos, false)).sort((a, b) => b.v - a.v);
  return { pid: +pid, name: p.name, slot: s ? s.slot : null, pos, ip, oop, fit: s ? roleFit(p, s).fit : null, roles: [ip, oop].filter(Boolean).concat(roles) };
}
/** One role id (i_* / o_*) for a player: {id, name, phase, v, word, peak, learnt, current}, at his current slot if he has one. */
function roleFamOne(W, p, roleId) {
  const me = W.me && W.me.clubId, tac = me != null && W.clubs[me] ? activeTactics(W, me) : null;
  const s = tac ? slotsByPid(tac)[p.id] : null;
  return roleRow(p, roleId, s ? s.pos : (p.pos || [])[0], !!(s && s.roles.includes(roleId)));
}
/** The XI in slot order with each player's IP / OOP role familiarity (for the tactics pitch). */
export function roleFamXI(W, cid = W.me && W.me.clubId) {
  if (cid == null || !W.clubs[cid]) return [];
  const tac = activeTactics(W, cid);
  return (tac.slots || []).filter((x) => x.pid != null && W.players[x.pid]).map((x) => { const v = roleFamView(W, x.pid, cid); return { pid: v.pid, name: v.name, slot: v.slot, pos: v.pos, ip: v.ip, oop: v.oop, fit: v.fit }; });
}

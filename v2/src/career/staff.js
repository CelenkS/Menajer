// Menajer 26 — backroom staff: roles, quality, hiring, contracts and MEASURABLE effects (T4).
// Every role maps to 1–2 numbers the UI can show in the "Personel etkisi" panel (competitors.md §3b-C).
import { eur, eurWk, clamp, avg, pick, gauss, money, addDays, ageAt, newEntityId, seasonEnd, seasonOf, AREAS, daysBetween } from './util.js';
import { clubWealth } from './config.js';
import { mail, news } from './events.js';
import { staffHired } from './fans.js';
import { inRed } from './finance.js';

/** Staff attribute keys (1..20). */
export const SAT = ['determination', 'attacking', 'defending', 'technical', 'tactical', 'fitness', 'goalkeeping', 'setPieces', 'mental', 'youth', 'motivation', 'manMgmt', 'discipline', 'judgingAbility', 'judgingPotential', 'analysis', 'physio', 'sportsScience', 'negotiation', 'adaptability'];
export const SAT_TR = { attacking: 'Hücum çalıştırma', defending: 'Savunma çalıştırma', technical: 'Teknik çalıştırma', tactical: 'Taktik bilgi', fitness: 'Kondisyon', goalkeeping: 'Kaleci çalıştırma', setPieces: 'Duran top', mental: 'Zihinsel çalıştırma', youth: 'Gençlerle çalışma', motivation: 'Motivasyon', manMgmt: 'İnsan yönetimi', discipline: 'Disiplin', judgingAbility: 'Yetenek değerlendirme', judgingPotential: 'Potansiyel değerlendirme', analysis: 'Analiz', physio: 'Fizyoterapi', sportsScience: 'Spor bilimi', negotiation: 'Pazarlık', adaptability: 'Uyum' };

/** Role definitions: key attributes (weights sum 1), Turkish name, max count is board-limited (see limits()). */
export const ROLES = {
  assistant: { n: 'Yardımcı antrenör', key: { tactical: 0.35, judgingAbility: 0.3, manMgmt: 0.2, motivation: 0.15 }, fx: 'Kadro ve oyuncu değişikliği önerileri, taktik uyum hızı' },
  coach: { n: 'Antrenör', key: { attacking: 0.2, defending: 0.2, technical: 0.2, tactical: 0.2, mental: 0.1, motivation: 0.1 }, fx: 'Atandığı antrenman alanlarında gelişim hızı' },
  gkcoach: { n: 'Kaleci antrenörü', key: { goalkeeping: 0.85, motivation: 0.15 }, fx: 'Kalecilerin gelişimi' },
  setpiece: { n: 'Duran top antrenörü', key: { setPieces: 0.75, tactical: 0.25 }, fx: 'Duran top etkinliği ve uyum hızı' },
  fitness: { n: 'Kondisyoner', key: { fitness: 0.6, sportsScience: 0.4 }, fx: 'Toparlanma, fiziksel gelişim, antrenman sakatlık riski' },
  physio: { n: 'Fizyoterapist', key: { physio: 0.85, sportsScience: 0.15 }, fx: 'Sakatlık süreleri ve tekrar sakatlanma riski' },
  scout: { n: 'Gözlemci', key: { judgingAbility: 0.45, judgingPotential: 0.4, adaptability: 0.15 }, fx: 'Bilgi kazanma hızı ve rapor doğruluğu' },
  analyst: { n: 'Performans analisti', key: { analysis: 0.7, tactical: 0.3 }, fx: 'Rakip raporu derinliği, maç hazırlığı bonusu' },
  dof: { n: 'Sportif direktör', key: { negotiation: 0.4, judgingAbility: 0.3, judgingPotential: 0.2, manMgmt: 0.1 }, fx: 'Devredilen pazarlıklarda kazanç, kadro planı önerileri' },
  youthcoach: { n: 'Altyapı sorumlusu', key: { youth: 0.5, judgingPotential: 0.3, discipline: 0.2 }, fx: 'Altyapı grubunun sayısı ve kalitesi, gençlerin gelişimi' },
};
/** Which staff attribute drives each training area. */
export const AREA_SAT = { attack: 'attacking', technical: 'technical', defence: 'defending', tactical: 'tactical', physical: 'fitness', setpiece: 'setPieces', gk: 'goalkeeping', mental: 'mental' };

/** Role quality 1..20 (weighted key attributes). */
export function quality(s, role = s.role) {
  const R = ROLES[role]; if (!R || !s.sat) return 1;
  let q = 0; for (const k in R.key) q += (s.sat[k] || 1) * R.key[k];
  return Math.round(q * 10) / 10;
}
export const stars = (q) => clamp(Math.round(q / 2) / 2, 0.5, 5);

/** Board-approved staff limits by club rep. */
export function limits(club) {
  const base = baseLimits(club);
  // grandfathered: a club that starts (or is handed) more staff than its rep allows keeps those slots until they leave
  const g = club.staffGrand; if (g) for (const k in g) if (g[k] > (base[k] ?? 0)) base[k] = g[k];
  return base;
}
/**
 * Record roles where a club holds more staff than its rep-based limit (world generation, promotions/relegations).
 * Called at career init for every club and again at each season start. The extra slots shrink as people leave.
 */
export function grandfather(W, club) {
  const base = baseLimits(club); const have = {};
  for (const id of club.staffIds || []) { const s = W.people[id]; if (s && ROLES[s.role]) have[s.role] = (have[s.role] || 0) + 1; }
  const g = {}; for (const k in have) if (have[k] > (base[k] ?? 0)) g[k] = have[k];
  if (Object.keys(g).length) club.staffGrand = g; else delete club.staffGrand;
}
/** One-time pass for worlds/saves made before grandfathering existed (cheap; flag in W.career). */
export function ensureGrand(W) {
  if (!W.career || W.career.staffGrandV) return;
  for (const id in W.clubs) grandfather(W, W.clubs[id]);
  W.career.staffGrandV = 1;
}
function shrinkGrand(W, club, role) {
  const g = club.staffGrand; if (!g || g[role] == null) return;
  const have = staffOf(W, club.id, role).length;
  if (have <= (baseLimits(club)[role] ?? 0)) delete g[role]; else g[role] = Math.min(g[role], have);
  if (!Object.keys(g).length) delete club.staffGrand;
}
function baseLimits(club) {
  const r = club.rep || 50;
  return { assistant: 1, coach: clamp(2 + Math.floor(r / 18), 2, 7), gkcoach: r >= 25 ? 1 : 0, setpiece: r >= 40 ? 1 : 0, fitness: clamp(1 + Math.floor(r / 60), 1, 2), physio: clamp(1 + Math.floor(r / 55), 1, 2), scout: clamp(1 + Math.floor(r / 20), 1, 6), analyst: r >= 35 ? clamp(Math.floor(r / 45), 1, 2) : 0, dof: r >= 45 ? 1 : 0, youthcoach: 1 };
}

export const staffOf = (W, clubId, role) => (W.clubs[clubId]?.staffIds || []).map((id) => W.people[id]).filter((s) => s && (!role || s.role === role));
const best = (arr, role) => arr.reduce((b, s) => Math.max(b, quality(s, role)), 0);

/**
 * Effective coaching quality per training area (1..20).
 * Coaches are assigned to areas in club.staffAssign[area] = [ids]; unassigned → auto (best fit).
 * Workload: a coach covering more than 2 areas loses 1.5 quality per extra area (FM-like dilution, but visible).
 * No coach → 4 (the manager runs it).
 */
export function areaQuality(W, clubId) {
  const club = W.clubs[clubId];
  const coaches = staffOf(W, clubId).filter((s) => s.role === 'coach' || s.role === 'gkcoach' || s.role === 'fitness' || s.role === 'setpiece' || s.role === 'assistant');
  const assign = (club.staffAssign && Object.keys(club.staffAssign).length) ? club.staffAssign : autoAssign(W, clubId);
  const load = {}; for (const a in assign) for (const id of assign[a]) load[id] = (load[id] || 0) + 1;
  const out = {};
  for (const area of AREAS) {
    const ids = assign[area] || [];
    const vals = ids.map((id) => W.people[id]).filter(Boolean).map((s) => (s.sat[AREA_SAT[area]] || 1) - Math.max(0, (load[s.id] || 1) - 2) * 1.5);
    out[area] = vals.length ? clamp(Math.max(...vals) * 0.75 + avg(vals) * 0.25, 1, 20) : 4;
  }
  void coaches;
  return out;
}
/** Default assignment: each area to the best available coach by that area's attribute, spreading load. */
export function autoAssign(W, clubId) {
  const pool = staffOf(W, clubId).filter((s) => ['coach', 'gkcoach', 'fitness', 'setpiece', 'assistant'].includes(s.role));
  const load = {}; const out = {};
  const order = ['gk', 'physical', 'setpiece', 'defence', 'attack', 'technical', 'tactical', 'mental'];
  for (const area of order) {
    const k = AREA_SAT[area];
    let cand = pool.filter((s) => (area === 'gk' ? s.role === 'gkcoach' || s.role === 'coach' : area === 'physical' ? s.role === 'fitness' || s.role === 'coach' : area === 'setpiece' ? s.role !== 'assistant' : s.role === 'coach' || s.role === 'assistant'));
    cand.sort((a, b) => ((b.sat[k] || 0) - Math.max(0, (load[b.id] || 0) - 1) * 1.5) - ((a.sat[k] || 0) - Math.max(0, (load[a.id] || 0) - 1) * 1.5));
    if (cand[0]) { out[area] = [cand[0].id]; load[cand[0].id] = (load[cand[0].id] || 0) + 1; } else out[area] = [];
  }
  return out;
}

/**
 * The single source of staff effects. Formulas (q = quality 1..20, average staff = 10 → neutral 1.0):
 *  train[area]     development multiplier          0.75 + q/40         (q20 → 1.25, none → 0.85)
 *  facilities      development multiplier          0.85 + train/66
 *  recovery        daily condition recovery mult   0.86 + fit/72
 *  injuryRisk      training/match injury risk mult 1.25 − fit/40      (fitness coach blended with sportsScience)
 *  injuryDays      injury length multiplier        1.3 − phy/33
 *  reinjury        re-injury risk mult             1.2 − phy/50
 *  setPiece        in-match delivery & marking add (sp − 10) · 0.035  → T2 hook
 *  spFamiliarity   set-piece familiarity growth    0.7 + sp/33
 *  tacFamiliarity  tactical familiarity growth     0.75 + asst/40
 *  scoutSpeed      knowledge gain mult (best scout) 0.5 + ja/20
 *  analyst         opposition-report insights      1 + floor(q/5); prep bonus when q > 8
 *  youthIntake     intake quality add / count add  (q−10)·1.2 CA, +round((q−10)/6)
 *  youthDev        youth (≤19) development mult    0.78 + q/45
 *  negotiation     DoF fee discount (delegated)    (neg−10)·0.6 %
 *  assistantQ      quality of suggestions (1..20)  → lineup/sub advice accuracy
 *  match.*         what reaches the match engine (1..20, 10 = neutral; see matchStaff / MATCH_FX)
 */
const FX_CACHE = new WeakMap();
/**
 * Measurable staff effects for a club (cached per club per day; the key includes the staff list and the
 * area assignment, so hiring/releasing/reassigning takes effect immediately).
 */
export function effects(W, clubId) {
  const club = W.clubs[clubId]; if (!club) return computeEffects(W, clubId);
  // staff attributes change slowly: cache per month, invalidated at once by any staff/assignment/facility change
  let c = FX_CACHE.get(W);
  const mk = W.date.slice(0, 7);
  if (!c || c.date !== mk) { c = { date: mk, m: new Map() }; FX_CACHE.set(W, c); }
  const key = (club.staffIds || []).join(',') + '|' + (club.staffAssign ? JSON.stringify(club.staffAssign) : '') + '|' + (club.facilities ? JSON.stringify(club.facilities) : '');
  const hit = c.m.get(clubId);
  if (hit && hit.key === key) return hit.fx;
  const fx = computeEffects(W, clubId); c.m.set(clubId, { key, fx });
  return fx;
}
function computeEffects(W, clubId) {
  const club = W.clubs[clubId];
  const all = staffOf(W, clubId);
  const by = (r) => all.filter((s) => s.role === r);
  const aq = areaQuality(W, clubId);
  const train = {}; for (const a of AREAS) train[a] = 0.75 + aq[a] / 40;
  const fitQ = by('fitness').length ? avg(by('fitness').map((s) => (s.sat.fitness || 1) * 0.6 + (s.sat.sportsScience || 1) * 0.4)) : 5;
  const phyQ = best(by('physio'), 'physio') || 5;
  const spQ = best(by('setpiece'), 'setpiece') || Math.max(5, best(by('coach').concat(by('assistant')), 'setpiece') - 2); // no set-piece coach: a coach or the assistant covers it
  const asstQ = best(by('assistant'), 'assistant') || 5;
  const scouts = by('scout');
  const scoutJA = scouts.length ? Math.max(...scouts.map((s) => s.sat.judgingAbility || 1)) : 4;
  const anQ = best(by('analyst'), 'analyst') || 0;
  const yQ = best(by('youthcoach'), 'youthcoach') || 5;
  const dofQ = by('dof').length ? Math.max(...by('dof').map((s) => s.sat.negotiation || 1)) : 0;
  const fac = club.facilities || { train: 10, youth: 10, recruit: 10 };
  return {
    q: { areas: aq, fitness: fitQ, physio: phyQ, setpiece: spQ, assistant: asstQ, scout: scoutJA, analyst: anQ, youth: yQ, dof: dofQ },
    train,
    facilities: 0.85 + (fac.train || 10) / 66,
    recovery: 0.86 + fitQ / 72,
    injuryRisk: clamp(1.25 - fitQ / 40, 0.7, 1.25),
    injuryDays: clamp(1.3 - phyQ / 33, 0.68, 1.3),
    reinjury: clamp(1.2 - phyQ / 50, 0.8, 1.2),
    setPiece: (spQ - 10) * 0.035,
    spFamiliarity: 0.7 + spQ / 33,
    tacFamiliarity: 0.75 + asstQ / 40,
    scoutSpeed: 0.5 + scoutJA / 20,
    analystInsights: anQ ? 1 + Math.floor(anQ / 5) : 0,
    prepBonus: anQ > 8 ? (anQ - 8) * 0.004 : 0,
    youthIntakeCA: (yQ - 10) * 1.2 + ((fac.youth || 10) - 10) * 1.5,
    youthIntakeCount: Math.round((yQ - 10) / 6),
    youthDev: 0.78 + yQ / 45,
    negotiation: dofQ ? (dofQ - 10) * 0.006 : 0,
    assistantQ: asstQ,
    match: { setpiece: spQ, fitness: fitQ, gk: aq.gk, analyst: anQ, assistant: asstQ },
  };
}

/**
 * One line per role: what the role changes INSIDE a match (staff screen). Roles without a match effect say so.
 * Engine effects are deliberately small (best vs no/poor staff ≈ 0.1 xG difference per match; numbers in tests/staff-match.test.mjs).
 */
export const MATCH_FX = {
  assistant: 'Maçta: devre arası konuşmasına küçük moral katkısı; oyuncu değişikliği önerileri daha erken ve isabetli gelir',
  coach: 'Maçta doğrudan etkisi yok; oyuncuların gelişimiyle dolaylı',
  gkcoach: 'Maçta: kalecilerin topu tutması, yer tutması ve çıkışları biraz daha istikrarlı olur',
  setpiece: 'Maçta: korner ve serbest vuruşlarda daha isabetli orta, daha iyi adam paylaşımı',
  fitness: 'Maçta: oyuncular daha geç yorulur',
  physio: 'Maçta doğrudan etkisi yok; sakatlık sürelerini kısaltır',
  scout: 'Maçta etkisi yok',
  analyst: 'Maçta: rakibin en tehlikeli oyuncusu biraz daha sıkı markajlanır, oyun kurucusuna daha erken pres yapılır',
  dof: 'Maçta etkisi yok',
  youthcoach: 'Maçta etkisi yok',
};

/**
 * Staff values the match engine reads (adapt.js `team.staff`), all 1..20 with 10 = neutral:
 *  setpiece / fitness / physio  best staff member's main attribute (unchanged from before; set pieces and fatigue are tuned on it)
 *  gk         effective goalkeeper coaching quality (areaQuality.gk: GK coach, else a coach covering it; none → 4)
 *  analyst    best analyst's role quality (0 = no analyst → no opponent-specific preparation)
 *  assistant  assistant manager's role quality (none → 5)
 */
export function matchStaff(W, clubId) {
  const all = staffOf(W, clubId);
  const top = (role, k) => all.filter((s) => s.role === role).reduce((b, s) => Math.max(b, s.sat?.[k] || 0), 0) || undefined;
  const e = effects(W, clubId);
  const out = { gk: Math.round(e.match.gk * 10) / 10, analyst: e.match.analyst, assistant: e.match.assistant };
  const sp = top('setpiece', 'setPieces'), fit = top('fitness', 'fitness'), phy = top('physio', 'physio');
  if (sp != null) out.setpiece = sp; if (fit != null) out.fitness = fit; if (phy != null) out.physio = phy;
  return out;
}

/** Plain-Turkish "Personel etkisi" lines for the UI (each against an average staff member). */
export function effectLines(W, clubId) {
  const e = effects(W, clubId);
  const pct = (m) => `${m >= 1 ? '+' : '−'}%${Math.abs(Math.round((m - 1) * 100))}`;
  const lines = [];
  const AR = { attack: 'Hücum', technical: 'Teknik', defence: 'Savunma', tactical: 'Taktik', physical: 'Fiziksel', setpiece: 'Duran top', gk: 'Kaleci', mental: 'Zihinsel' };
  for (const a in e.train) lines.push({ k: 'train.' + a, label: `${AR[a]} gelişimi`, value: pct(e.train[a]), good: e.train[a] >= 1 });
  lines.push({ k: 'recovery', label: 'Toparlanma hızı', value: pct(e.recovery), good: e.recovery >= 1 });
  lines.push({ k: 'injuryRisk', label: 'Sakatlık riski', value: pct(e.injuryRisk), good: e.injuryRisk <= 1 });
  lines.push({ k: 'injuryDays', label: 'Sakatlık süresi', value: pct(e.injuryDays), good: e.injuryDays <= 1 });
  lines.push({ k: 'setPiece', label: 'Duran top etkinliği', value: `${e.setPiece >= 0 ? '+' : '−'}%${Math.abs(Math.round(e.setPiece * 100))}`, good: e.setPiece >= 0 });
  lines.push({ k: 'scoutSpeed', label: 'Gözlem hızı', value: pct(e.scoutSpeed), good: e.scoutSpeed >= 1 });
  lines.push({ k: 'analyst', label: 'Rakip raporu', value: e.analystInsights ? `${e.analystInsights} içgörü` : 'Analist yok', good: e.analystInsights >= 2 });
  lines.push({ k: 'youthDev', label: 'Genç gelişimi', value: pct(e.youthDev), good: e.youthDev >= 1 });
  return lines;
}

// ---------------- generation & market ----------------
const FIRST = ['Ahmet', 'Mehmet', 'Mustafa', 'Emre', 'Burak', 'Can', 'Kaan', 'Arda', 'Kerem', 'Yusuf', 'Serkan', 'Hakan', 'Oğuz', 'Tolga', 'Volkan', 'Sinan', 'Cenk', 'Levent', 'Erkan', 'Tamer', 'Murat', 'Orhan', 'Selçuk', 'Bülent', 'Gökhan'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Yıldız', 'Öztürk', 'Aydın', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özkan', 'Polat', 'Korkmaz', 'Güneş', 'Aktaş', 'Tekin', 'Keskin', 'Turan', 'Bozkurt'];

/** Generate a staff Person of target quality q (1..20). Names come from T1's name packs if the world provides `nameFn`. */
export function genStaff(W, rng, role, q, nat = 'TR', nameFn = null) {
  const R = ROLES[role];
  const sat = {};
  for (const k of SAT) sat[k] = clamp(Math.round(q * 0.55 + gauss(rng) * 2.5 + 2), 1, 20);
  for (const k in R.key) sat[k] = clamp(Math.round(q + gauss(rng) * 1.6 * (1.2 - R.key[k])), 1, 20);
  const age = role === 'scout' ? 28 + Math.floor(rng() * 32) : 32 + Math.floor(rng() * 30);
  const born = `${seasonOf(W.date) - age}-${String(1 + Math.floor(rng() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rng() * 28)).padStart(2, '0')}`;
  const id = newEntityId(W);
  const s = { id, name: nameFn ? nameFn(nat, rng) : `${pick(rng, FIRST)} ${pick(rng, LAST)}`, born, nat, role, sat, rep: 0, clubId: null, contract: null, history: [] };
  if (role === 'scout') s.regions = { [nat]: 0.6 + rng() * 0.3 };
  s.rep = clamp(Math.round(quality(s) * 4.6 + gauss(rng) * 6), 3, 98);
  W.people[id] = s;
  return s;
}

/** Weekly wage a staff member asks from a club. */
export function staffWageDemand(W, s, club) {
  const q = quality(s);
  const roleMul = s.role === 'assistant' || s.role === 'dof' ? 1.6 : s.role === 'scout' ? 0.75 : 1;
  const M = clubWealth(W, club);
  return money(Math.max(250, (120 + Math.pow(q, 2.5) * 2.4) * roleMul * clamp(Math.pow(M, 0.35), 0.35, 2.2)));
}
/** Will this person work for this club? Good staff refuse much smaller clubs. 0..1 */
export function staffInterest(W, s, club) {
  const need = quality(s) * 4.2 - 10; // q15 → wants rep ≥ ~53
  // the club's name counts most; the manager's own reputation a little (good staff want to work with a good manager)
  const m = club.managerId != null && W.people ? W.people[club.managerId] : null;
  const mRep = m && typeof m.rep === 'number' ? m.rep : club.rep;
  const pull = club.rep * 0.8 + mRep * 0.2;
  // out of work for a long time → less choosy
  const idle = s.clubId == null && s.history && s.history.length ? Math.min(0.15, daysBetween(s.history[s.history.length - 1].to, W.date) / 2400) : 0;
  return clamp(0.6 + (pull - need) / 40 + idle, 0, 1);
}

/**
 * Hire (user or AI). Validates limits, budget and interest.
 * @returns {{ok:boolean, msg:string}}
 */
export function hire(W, ctx, clubId, personId, terms = {}) {
  const club = W.clubs[clubId], s = W.people[personId];
  if (!club || !s) return { ok: false, msg: 'Kişi bulunamadı.' };
  if (s.clubId != null && s.clubId !== clubId) {
    // poaching: needs compensation, only for staff whose current club is smaller
    const cur = W.clubs[s.clubId];
    if (cur && cur.rep >= club.rep) return { ok: false, msg: `${s.name} şu an ${cur.name} ile sözleşmeli ve ayrılmak istemiyor.` };
  }
  const lim = limits(club)[s.role] ?? 1;
  if (staffOf(W, clubId, s.role).length >= lim) return { ok: false, msg: `Yönetim bu görev için en fazla ${lim} kişiye izin veriyor.` };
  if (staffInterest(W, s, club) < 0.25) return { ok: false, msg: `${s.name} kulübünüzün projesini yeterli bulmuyor.` };
  const demand = staffWageDemand(W, s, club);
  const wage = terms.wage ?? demand;
  if (wage < demand * 0.9) return { ok: false, msg: `${s.name} haftalık en az ${eurWk(demand * 0.9)} istiyor.`, demand };
  const years = clamp(terms.years ?? 2, 1, 4);
  if (s.clubId != null && s.clubId !== clubId) release(W, s.clubId, personId);
  s.clubId = clubId; s.contract = { wage, until: seasonEnd(seasonOf(W.date) + years - 1), since: W.date };
  club.staffIds = club.staffIds || []; if (!club.staffIds.includes(personId)) club.staffIds.push(personId);
  if (club.staffAssign) club.staffAssign = {}; // re-auto-assign
  return { ok: true, msg: `${s.name} ${ROLES[s.role].n.toLowerCase()} olarak göreve başladı.`, wage };
}
/** Board-approved weekly staff wage room: about 16% of the weekly wage budget (never below the current staff bill). */
export function staffRoom(W, club) {
  const f = club.finance || {};
  const bill = (club.staffIds || []).reduce((t, id) => t + ((W.people[id] && W.people[id].contract && W.people[id].contract.wage) || 0), 0);
  const cap = Math.max(bill, (f.wageBudget || 0) * 0.16 + 1500);
  return { bill, cap: Math.round(cap), room: Math.max(0, Math.round(cap - bill)) };
}

/**
 * How a staff member answers your club before any offer (no state change).
 * code: ok | notFound | notStaff | same | contracted | limit | interest | budget | money | wage
 * ask = what he wants (more when he is only half interested); interest 0..1; years offered 1..4.
 */
export function offer(W, clubId, personId, terms = {}) {
  ensureGrand(W);
  const club = W.clubs[clubId], s = W.people[personId];
  if (!club || !s) return { ok: false, code: 'notFound', msg: 'Kişi bulunamadı.' };
  const R = ROLES[s.role]; if (!R) return { ok: false, code: 'notStaff', msg: `${s.name} teknik ekip için uygun değil.` };
  if (s.clubId === clubId) return { ok: false, code: 'same', msg: `${s.name} zaten ekibinizde.` };
  const base = { name: s.name, role: s.role, roleName: R.n, q: quality(s), stars: stars(quality(s)) };
  if (s.clubId != null) { const cur = W.clubs[s.clubId]; if (cur && cur.rep >= club.rep) return { ok: false, code: 'contracted', msg: `${s.name} şu an ${cur.name} ile sözleşmeli ve ayrılmak istemiyor.`, ...base }; }
  const lim = limits(club)[s.role] ?? 1, have = staffOf(W, clubId, s.role).length;
  const interest = Math.round(staffInterest(W, s, club) * 100) / 100;
  const demand = staffWageDemand(W, s, club);
  const ask = money(demand * (1 + Math.max(0, 0.6 - interest) * 0.6));
  const years = clamp(Math.round(terms.years ?? (quality(s) >= 14 ? 3 : 2)), 1, 4);
  const room = staffRoom(W, club);
  const out = { ...base, interest, demand, ask, years, limit: lim, have, room: room.room };
  if (lim === 0) return { ok: false, code: 'limit', msg: `Yönetim kulübün bu seviyesinde ${R.n.toLocaleLowerCase('tr-TR')} kadrosu onaylamıyor.`, ...out };
  if (have >= lim) return { ok: false, code: 'limit', msg: `Yönetim bu görev için en fazla ${lim} kişiye izin veriyor. Önce ekipten birini serbest bırakın.`, ...out };
  if (interest < 0.25) {
    const why = club.rep < quality(s) * 4.2 - 20 ? 'daha büyük bir kulüpte çalışmak istiyor' : 'kulübünüzün projesini yeterli bulmuyor';
    return { ok: false, code: 'interest', msg: `${s.name} ${why}.`, ...out };
  }
  const wage = Math.round(terms.wage ?? ask);
  if (wage > room.room) return { ok: false, code: 'budget', msg: `Yönetim teknik ekip maaşları için haftalık ${eurWk(room.room)} daha onaylıyor; ${s.name} ${eurWk(ask)} istiyor.`, ...out };
  if (wage < ask * 0.9) return { ok: false, code: 'wage', msg: `${s.name} haftalık en az ${eurWk(ask * 0.9)} istiyor.`, ...out };
  // the board's stance: a club in the red may still hire inside the approved wage room, but the board says so
  const red = inRed(club);
  const warning = red ? 'Yönetim onay verdi ama kulübün borç yükü nedeniyle her harcamayı yakından izliyor.' : null;
  return { ok: true, code: 'ok', msg: `${s.name} haftalık ${eurWk(wage)} ve ${years} yıllık sözleşmeyi kabul ediyor.`, ...out, wage, warning };
}

/** The main effect a role changes, for "what do I gain" in the market (vs the current staff). */
const MAIN_FX = { assistant: ['tacFamiliarity', 'Taktik öğrenme'], coach: ['train', 'Antrenman gelişimi'], gkcoach: ['train.gk', 'Kaleci gelişimi'], setpiece: ['setPiece', 'Duran top etkinliği'],
  fitness: ['recovery', 'Toparlanma'], physio: ['injuryDays', 'Sakatlık süresi', -1], scout: ['scoutSpeed', 'Gözlem hızı'], analyst: ['analystInsights', 'Rakip raporu'],
  dof: ['negotiation', 'Pazarlık'], youthcoach: ['youthDev', 'Genç gelişimi'] };
function mainGain(W, clubId, s) {
  const M = MAIN_FX[s.role]; if (!M) return null;
  const d = compare(W, clubId, s.id);
  let v;
  if (M[0] === 'train') { const ks = Object.keys(d).filter((k) => k.startsWith('train.')); v = ks.length ? ks.reduce((t, k) => t + d[k], 0) / ks.length : 0; }
  else v = d[M[0]] ?? 0;
  const pct = M[0] === 'analystInsights' ? v : Math.round(v * 1000) / 10;
  const good = (M[2] || 1) * v > 0.0005;
  const txt = M[0] === 'analystInsights' ? `${v >= 0 ? '+' : '−'}${Math.abs(v)} içgörü` : `${pct >= 0 ? '+' : '−'}%${Math.abs(pct).toLocaleString('tr-TR')}`;
  return { k: M[0], label: M[1], v: pct, text: txt, good };
}

/** Hire for the human's club: the staff member's answer (offer) decides; news and a fan voice follow. */
export function hireForUser(W, ctx, personId, terms = {}) {
  const clubId = W.me && W.me.clubId; if (clubId == null) return { ok: false, msg: 'Şu an bir kulübün yok.' };
  const ev = offer(W, clubId, personId, terms);
  if (!ev.ok) return ev;
  const s = W.people[personId];
  const gain = mainGain(W, clubId, s);
  const r = hire(W, ctx, clubId, personId, { wage: ev.wage, years: ev.years });
  if (!r.ok) return r;
  autoAssign(W, clubId);
  if (ctx) {
    const club = W.clubs[clubId];
    news(W, ctx, { kind: 'staff', title: `${s.name} ${club.name} teknik ekibinde`, body: `${club.name}, ${ROLES[s.role].n.toLocaleLowerCase('tr-TR')} olarak ${s.name} ile ${ev.years} yıllık sözleşme imzaladı.`, clubIds: [clubId], importance: 1 });
  }
  staffHired(W, s, ROLES[s.role].n);
  return { ok: true, msg: ev.warning ? `${r.msg} ${ev.warning}` : r.msg, warning: ev.warning, wage: ev.wage, years: ev.years, until: s.contract.until, gain };
}
/** Release from the human's club; pays half the remaining contract. */
export function releaseForUser(W, ctx, personId) {
  const clubId = W.me && W.me.clubId; if (clubId == null) return { ok: false, msg: 'Şu an bir kulübün yok.' };
  const s = W.people[personId];
  if (!s || s.clubId !== clubId || !(W.clubs[clubId].staffIds || []).includes(personId)) return { ok: false, msg: 'Bu kişi teknik ekibinizde değil.' };
  const paid = release(W, clubId, personId);
  autoAssign(W, clubId);
  return { ok: true, paid, msg: paid ? `${s.name} ile yollar ayrıldı. Sözleşme tazminatı: ${eur(paid)}.` : `${s.name} ile yollar ayrıldı.` };
}
/**
 * Staff market rows for the human's club (free staff, best first): the person's fields plus
 * {q, stars, roleName, ask, demand, interest, willing, why, code, years, gain:{label,text,good}}.
 */
export function marketRows(W, clubId, o = {}) {
  const club = W.clubs[clubId]; if (!club) return [];
  const rows = [];
  for (const id in W.people) {
    const s = W.people[id];
    if (s.clubId != null || !ROLES[s.role] || s.retired || (o.role && s.role !== o.role)) continue;
    rows.push(s);
  }
  rows.sort((a, b) => quality(b) - quality(a));
  return rows.slice(0, o.limit || 150).map((s) => {
    const ev = offer(W, clubId, s.id);
    return { ...s, q: ev.q, stars: ev.stars, roleName: ev.roleName, ask: ev.ask, demand: ev.demand, interest: ev.interest, willing: ev.ok, why: ev.ok ? null : ev.msg, code: ev.code, years: ev.years,
      gain: o.gain === false ? null : mainGain(W, clubId, s) };
  });
}

/** Release a staff member. Pays off 50% of remaining contract (compensation). */
export function release(W, clubId, personId) {
  const club = W.clubs[clubId], s = W.people[personId];
  if (!club || !s) return 0;
  club.staffIds = (club.staffIds || []).filter((x) => x !== personId);
  let comp = 0;
  if (s.contract && s.contract.until > W.date) {
    const weeks = Math.max(0, (new Date(s.contract.until) - new Date(W.date)) / 6048e5);
    comp = Math.round(s.contract.wage * weeks * 0.5);
    if (club.finance) { club.finance.balance -= comp; club.finance.spend = club.finance.spend || {}; club.finance.spend.staffComp = (club.finance.spend.staffComp || 0) + comp; }
  }
  (s.history = s.history || []).push({ clubId, to: W.date });
  s.clubId = null; s.contract = null;
  if (s.role) shrinkGrand(W, club, s.role);
  if (club.staffAssign) for (const a in club.staffAssign) club.staffAssign[a] = club.staffAssign[a].filter((x) => x !== personId);
  return comp;
}

/** Staff candidates for a role, sorted by quality (free agents first, then poachable from smaller clubs). */
export function candidates(W, clubId, role, limit = 30) {
  const club = W.clubs[clubId];
  const out = [];
  for (const id in W.people) {
    const s = W.people[id];
    if (s.role !== role || s.clubId === clubId) continue;
    if (s.clubId != null) { const c = W.clubs[s.clubId]; if (!c || c.rep >= club.rep - 5) continue; }
    out.push({ id: s.id, name: s.name, q: quality(s), stars: stars(quality(s)), free: s.clubId == null, wage: staffWageDemand(W, s, club), interest: staffInterest(W, s, club) });
  }
  out.sort((a, b) => (b.interest >= 0.25) - (a.interest >= 0.25) || b.q - a.q);
  return out.slice(0, limit);
}
/** Delta of effects if `personId` replaced the current worst staff member of that role (or filled an empty slot). */
export function compare(W, clubId, personId) {
  const s = W.people[personId]; const club = W.clubs[clubId];
  const before = effects(W, clubId);
  const saved = { ids: club.staffIds.slice(), sClub: s.clubId, assign: club.staffAssign };
  const same = staffOf(W, clubId, s.role).sort((a, b) => quality(a) - quality(b));
  if (same.length && same.length >= (limits(club)[s.role] ?? 1)) club.staffIds = club.staffIds.filter((x) => x !== same[0].id);
  club.staffIds.push(s.id); s.clubId = clubId; club.staffAssign = {};
  const after = effects(W, clubId);
  club.staffIds = saved.ids; s.clubId = saved.sClub; club.staffAssign = saved.assign;
  const d = {};
  for (const k of ['facilities', 'recovery', 'injuryRisk', 'injuryDays', 'setPiece', 'scoutSpeed', 'analystInsights', 'youthDev', 'tacFamiliarity', 'negotiation']) d[k] = +(after[k] - before[k]).toFixed(3);
  for (const a in after.train) d['train.' + a] = +(after.train[a] - before.train[a]).toFixed(3);
  return d;
}

/** Ensure every club has a sensible staff (AI and initial worlds). Quality scales with club rep and wealth. */
export function fillStaff(W, rng, clubId, nameFn = null) {
  const club = W.clubs[clubId];
  club.staffIds = club.staffIds || [];
  const lim = limits(club);
  const baseQ = clamp(3 + (club.rep || 50) / 7, 3, 17);
  const want = { assistant: 1, coach: Math.max(2, lim.coach - 1), gkcoach: lim.gkcoach, setpiece: lim.setpiece, fitness: 1, physio: 1, scout: Math.max(1, lim.scout - 1), analyst: lim.analyst ? 1 : 0, dof: lim.dof, youthcoach: 1 };
  for (const role in want) {
    let have = staffOf(W, clubId, role).length;
    while (have < want[role]) {
      const s = genStaff(W, rng, role, clamp(baseQ + gauss(rng) * 2, 1, 20), club.country, nameFn);
      s.clubId = clubId; s.contract = { wage: staffWageDemand(W, s, club), until: seasonEnd(seasonOf(W.date) + Math.floor(rng() * 3)), since: W.date };
      club.staffIds.push(s.id); have++;
    }
  }
}

/** Generate the free-agent staff pool (call at world creation and each summer to top up). */
export function topUpMarket(W, rng, perRole = 14, nameFn = null) {
  const counts = {};
  for (const id in W.people) { const s = W.people[id]; if (s.clubId == null && ROLES[s.role]) counts[s.role] = (counts[s.role] || 0) + 1; }
  const nats = Object.keys(W.countries || { TR: 1 });
  for (const role in ROLES) {
    for (let i = counts[role] || 0; i < perRole; i++) genStaff(W, rng, role, clamp(4 + rng() * 14 + (rng() < 0.1 ? 3 : 0), 1, 20), pick(rng, nats), nameFn);
  }
}

/** Monthly: staff contract expiry (AI renews good staff, user gets a mail 2 months before). */
export function monthly(W, ctx) {
  ensureGrand(W);
  const rng = ctx.rng; const warn = [];
  for (const id in W.people) {
    const s = W.people[id];
    if (!ROLES[s.role] || s.clubId == null || !s.contract) continue;
    const club = W.clubs[s.clubId]; if (!club) continue;
    const left = (new Date(s.contract.until) - new Date(W.date)) / 864e5;
    const user = (W.me && W.me.clubId != null && W.me.clubId === s.clubId);
    if (user && left > 0 && left <= 62 && !s.contract.warned) {
      s.contract.warned = true; warn.push(s);
    }
    if (left <= 0) {
      if (!user && quality(s) >= 7 && rng() < 0.7) { s.contract.until = seasonEnd(seasonOf(W.date) + 1 + Math.floor(rng() * 2)); s.contract.warned = false; }
      else if (user && s.contract.autoRenew) { s.contract.until = seasonEnd(seasonOf(W.date) + 1); s.contract.warned = false; }
      else release(W, s.clubId, s.id);
    }
  }
  // the user's staff running out of contract: one message (a whole backroom used to arrive as ten stopping mails on 1 May)
  if (warn.length === 1) { const s = warn[0]; mail(W, ctx, { from: 'Sportif direktörlük', subject: `${s.name} sözleşmesi bitiyor`, body: `${ROLES[s.role].n} ${s.name} ile sözleşme ${s.contract.until} tarihinde bitiyor. Teknik ekip ekranından uzatabilir ya da yolları ayırabilirsiniz.`, kind: 'staff', stop: true, link: '#/ekip', refs: { personId: s.id } }); }
  else if (warn.length) mail(W, ctx, { from: 'Sportif direktörlük', subject: `${warn.length} teknik ekip üyesinin sözleşmesi bitiyor`,
    body: `Sözleşmesi iki ay içinde bitecek teknik ekip: ${warn.map((s) => `${s.name} (${ROLES[s.role].n.toLocaleLowerCase('tr')})`).join(', ')}. Teknik ekip ekranından uzatabilir ya da yolları ayırabilirsiniz.`,
    kind: 'staff', stop: true, link: '#/ekip', refs: { personIds: warn.map((s) => s.id) } });
  // AI fills vacancies (from an index of free staff by role, sorted by quality: no per-club scan of all people)
  const pool = {};
  for (const id in W.people) { const s = W.people[id]; if (s.clubId == null && ROLES[s.role] && !s.retired) (pool[s.role] = pool[s.role] || []).push(s); }
  for (const r in pool) pool[r].sort((a, b) => quality(b) - quality(a));
  for (const cid in W.clubs) {
    if (W.me && W.me.clubId != null && W.me.clubId === +cid) continue;
    const club = W.clubs[cid];
    if (rng() < 0.25) aiFill(W, rng, +cid, club, pool);
  }
}
function aiFill(W, rng, clubId, club, pool) {
  const lim = limits(club);
  for (const role of ['assistant', 'coach', 'fitness', 'physio', 'scout', 'gkcoach', 'youthcoach']) {
    if (staffOf(W, clubId, role).length >= Math.max(1, role === 'coach' ? lim.coach - 1 : lim[role])) continue;
    const list = pool[role] || [];
    // best free candidate that is interested (pool is quality-sorted; check the first 40)
    let pick = -1;
    for (let i = 0; i < Math.min(list.length, 40); i++) if (list[i].clubId == null && staffInterest(W, list[i], club) >= 0.4) { pick = i; break; }
    if (pick >= 0) { const c = list[pick]; list.splice(pick, 1); hire(W, null, clubId, c.id, {}); }
  }
}

/** Retire very old staff and age the pool (called each summer). */
export function seasonRollover(W, rng) {
  for (const id in W.people) {
    const s = W.people[id];
    if (!ROLES[s.role]) continue;
    const age = ageAt(s.born, W.date);
    if (age >= 68 || (s.clubId == null && age >= 63 && rng() < 0.4)) { if (s.clubId != null) release(W, s.clubId, s.id); s.retired = true; delete W.people[id]; }
  }
}
export { addDays };

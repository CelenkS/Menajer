// Menajer 26 — player market model: value, wages, interest (T4).
// Calibrated against the db scale (value doubles every ~9 CA points; ca 130 ≈ 10M €, ca 160 ≈ 100M €).
import { clamp, ageOf, yearsLeft, avg, slotOf, money, squadOf, loanOf, idShard } from './util.js';
import { VALUE_ANCHOR, AGE_VALUE, CONTRACT_VALUE, clubWealth, leagueWealth, minWage } from './config.js';

export const caOf = (p) => p.ca ?? 100;
export const paOf = (p) => Math.max(p.pa ?? caOf(p), caOf(p));
const rawValue = (ca) => VALUE_ANCHOR.value * Math.pow(2, (ca - VALUE_ANCHOR.ca) / VALUE_ANCHOR.doubling);

/** Expected CA a young player reaches (55% of the remaining gap, what clubs pay for). */
export function expectedPeak(W, p) {
  const age = ageOf(W, p);
  if (age >= 27) return caOf(p);
  const share = age <= 18 ? 0.5 : age <= 21 ? 0.55 : age <= 24 ? 0.65 : 0.8;
  return caOf(p) + (paOf(p) - caOf(p)) * share;
}

/**
 * Market value in euros.
 * value = 10M·2^((ca−130)/9) · age · contract · market, young players blend toward their expected peak (discounted).
 */
export function playerValue(W, p) {
  const age = ageOf(W, p);
  let v = rawValue(caOf(p)) * AGE_VALUE(age);
  if (age < 24) {
    const potV = rawValue(expectedPeak(W, p)) * (age <= 18 ? 0.35 : age <= 21 ? 0.5 : 0.7);
    v = Math.max(v, potV);
  }
  const club = p.clubId != null ? W.clubs[p.clubId] : null;
  const M = club ? clubWealth(W, club) : 0.5;
  v *= clamp(Math.pow(M, 0.15), 0.6, 1.4);
  v *= p.clubId == null ? 0 : CONTRACT_VALUE(yearsLeft(W, p.con && p.con.until));
  if (p.inj && p.inj.until && p.inj.until > W.date) v *= 0.85;
  return Math.max(0, money(v));
}

/**
 * Weekly market wage (what a player of this level earns on average).
 * Annual wage ≈ 0.25·V·(V/10M)^−0.12 with V the value ignoring contract and with a gentle age factor,
 * so veterans still want wages that small clubs cannot pay.
 */
export function marketWage(W, p, M = null) {
  const age = ageOf(W, p);
  let V = rawValue(caOf(p)) * Math.pow(AGE_VALUE(age), 0.35);
  if (age < 21) V = Math.min(V, rawValue(caOf(p)));
  const annual = 0.25 * V * Math.pow(Math.max(V, 1e4) / 1e7, -0.12);
  const m = M == null ? 1 : M;
  const wk = annual / 52 * clamp(Math.pow(m, 0.12), 0.7, 1.35);
  return Math.max(money(wk), minWage(m));
}

/**
 * Wage the player demands from `club` (before negotiation).
 * Richer clubs pay a premium; players dropping a level want compensation; reputation-hungry youngsters accept less.
 */
export function wageDemand(W, p, club, opts = {}) {
  const M = clubWealth(W, club);
  let w = marketWage(W, p, M);
  const cur = p.con && p.con.wage ? p.con.wage : 0;
  const repGap = ((W.clubs[p.clubId]?.rep ?? club.rep) - club.rep) / 100; // >0 moving down
  w *= 1 + clamp(repGap, -0.3, 0.5) * 0.8;
  // Never ask less than ~current wage when moving (a pay rise is the norm), unless free agent long unemployed.
  if (cur && p.clubId != null) w = Math.max(w, cur * (opts.renewal ? 1.0 : 1.08));
  if (p.clubId == null && opts.daysFree > 60) w *= clamp(1 - (opts.daysFree - 60) / 300, 0.6, 1);
  // ambition and greed (hidden attrs)
  const amb = p.hid?.amb ?? 10;
  w *= 1 + (amb - 10) * 0.01;
  return Math.max(minWage(M), money(w));
}

/** Club's position strength: best players per slot. Returns {slot: [ca sorted desc]} */
export function slotTable(W, clubId) {
  const t = {};
  for (const p of squadOf(W, clubId)) { const s = slotOf(p); (t[s] = t[s] || []).push(caOf(p)); }
  for (const s in t) t[s].sort((a, b) => b - a);
  return t;
}
/** Average CA of a club's best 11 by a 4-4-2-ish slot template; the "team level" used by AI, board and players. */
const TL = new WeakMap();
/** Per-club cache for the day, keyed by a squad signature: {lvl, slots:{slot:[ca desc]}}. */
function clubCache(W, clubId) {
  const club = W.clubs[clubId]; const sqIds = (club && club.squad) || [];
  let sig = sqIds.length; for (let i = 0; i < sqIds.length; i++) sig = (sig * 31 + sqIds[i]) % 1e9;
  // CA moves slowly: entries live for a week unless the squad changes (signature)
  const wk = Math.floor(Date.parse(W.date) / 6048e5);
  let c = TL.get(W); if (!c || c.date !== wk) { c = { date: wk, m: new Map() }; TL.set(W, c); }
  let hit = c.m.get(clubId);
  if (!hit || hit.sig !== sig) { hit = { sig, lvl: null, slots: null }; c.m.set(clubId, hit); }
  return hit;
}
export function teamLevel(W, clubId) {
  const h = clubCache(W, clubId);
  if (h.lvl == null) h.lvl = teamLevelRaw(W, clubId);
  return h.lvl;
}
/** Cached slot table (CA sorted descending per planning slot). */
export function slotTableCached(W, clubId) {
  const h = clubCache(W, clubId);
  if (!h.slots) h.slots = slotTable(W, clubId);
  return h.slots;
}
function teamLevelRaw(W, clubId) {
  const sq = squadOf(W, clubId).filter((p) => !(loanOf(p) && loanOf(p).fromClubId === clubId));
  if (!sq.length) return 80;
  const cas = sq.map(caOf).sort((a, b) => b - a);
  const gk = sq.filter((p) => slotOf(p) === 'GK').map(caOf).sort((a, b) => b - a)[0] ?? cas[0] - 20;
  const out = sq.filter((p) => slotOf(p) !== 'GK').map(caOf).sort((a, b) => b - a).slice(0, 10);
  return (gk + out.reduce((s, x) => s + x, 0)) / (1 + out.length);
}

/**
 * Player's interest (0..1) in joining `club`. FM-style reasons, readable by the UI.
 * Considers reputation gap, league level, playing-time prospects, age/career stage, wages and continental football.
 * @returns {{ v:number, reasons:string[], refuses:boolean }}
 */
export function interestIn(W, p, club, opts = {}) {
  const reasons = [];
  const cur = p.clubId != null ? W.clubs[p.clubId] : null;
  const age = ageOf(W, p);
  const lvl = teamLevel(W, club.id);
  const ca = caOf(p);
  let v = 0.55;
  const repGap = (club.rep - (cur ? cur.rep : club.rep - 5)) / 100;
  v += repGap * 1.4;
  if (repGap > 0.1) reasons.push('Daha büyük bir kulübe gitmek istiyor');
  if (repGap < -0.15) reasons.push('Kulübünüzü kariyeri için bir adım geri görüyor');
  // player much better than team: worried about ambitions unless old/money
  const over = (ca - lvl) / 20;
  if (over > 0.5) { v -= (over - 0.5) * 0.35 * (age >= 31 ? 0.5 : 1); reasons.push('Takımın seviyesini düşük buluyor'); }
  // playing time
  const rank = rankAtSlot(W, club.id, p);
  if (rank === 0) { v += 0.08; reasons.push('İlk 11 şansı görüyor'); } else if (rank >= 3) { v -= 0.12 * (age <= 21 ? 0.5 : 1); reasons.push('Forma şansı bulamayacağını düşünüyor'); }
  // league wealth / level
  const Mc = cur ? clubWealth(W, cur) : 0.3, Mn = clubWealth(W, club);
  v += clamp(Math.log2(Mn / Math.max(0.01, Mc)) * 0.05, -0.15, 0.15);
  // youngsters chase development, veterans chase money/status
  if (age >= 31 && Mn < Mc * 0.5) { v -= 0.1; reasons.push('Kariyerinin sonunu üst seviyede geçirmek istiyor'); }
  if (cur && p.happy && p.happy.wantAway) { v += 0.2; reasons.push('Kulübünden ayrılmak istiyor'); }
  if (p.clubId == null) { v += 0.1; reasons.push('Serbest; kulüp arıyor'); }
  const loy = p.hid?.loy ?? 10;
  if (cur && !p.happy?.wantAway) v -= (loy - 10) * 0.012;
  // rival clubs
  if (cur && cur.rivals && cur.rivals.includes(club.id)) { v -= 0.25; reasons.push('Ezeli rakibe geçmek istemiyor'); }
  if (opts.continental) { v += 0.05; reasons.push('Avrupa kupalarında oynamak istiyor'); }
  v = clamp(v, 0, 1);
  const refuses = v < 0.18;
  // a refusal lists only what puts him off, not what attracts him
  const POS = ['Daha büyük bir kulübe gitmek istiyor', 'İlk 11 şansı görüyor', 'Kulübünden ayrılmak istiyor', 'Serbest; kulüp arıyor', 'Avrupa kupalarında oynamak istiyor'];
  return { v, reasons: (refuses ? reasons.filter((r) => !POS.includes(r)) : reasons).slice(0, 3), refuses };
}
export const INTEREST_TR = (v) => (v < 0.18 ? 'Reddediyor' : v < 0.35 ? 'İsteksiz' : v < 0.55 ? 'Kararsız' : v < 0.75 ? 'İlgili' : 'Çok istekli');

/** Where the player would rank at his slot in `clubId` (0 = best). */
export function rankAtSlot(W, clubId, p) {
  const arr = slotTableCached(W, clubId)[slotOf(p)]; if (!arr) return 0;
  const ca = caOf(p); let n = 0;
  while (n < arr.length && arr[n] > ca) n++;
  return n;
}

/** Recompute and store values for a set of players (monthly). */
export function refreshValues(W, ids = Object.keys(W.players)) {
  for (const id of ids) { const p = W.players[id]; if (p && !p.retired) p.value = playerValue(W, p); }
}
/** Daily slice of the monthly value refresh (players with id % 28 === day − 1). */
export function refreshValuesSlice(W) {
  const dd = +W.date.slice(8); if (dd > 28) return;
  for (const id of idShard(W, 28, dd - 1)) { const p = W.players[id]; if (p && !p.retired) p.value = playerValue(W, p); }
}
export { leagueWealth };
export const avgCa = (arr) => avg(arr, caOf);

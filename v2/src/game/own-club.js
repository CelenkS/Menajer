/**
 * "Kendi takımını kur": the user founds a club of their own and it takes the league place of an existing club.
 *
 * The new club takes over the replaced club's world id. Every place the slot has (league table row, fixtures, cup
 * draw, continental qualification, last season's finishing order) stays valid, so the season goes on unchanged.
 * Everything that belonged to the old club is cleared:
 *   - its players become free agents (loaned-in players go back to their owners, loaned-out players stay at the club
 *     they were loaned to, as their own player), its staff and manager are released, its chairman is removed;
 *   - pending offers, rumours, talks, job vacancies, news and mail about it, rival links, coefficient and history rows are dropped.
 * The new club gets a generated squad of fictional players (never a real player's full name), staff, money within the
 * league's range and the user's identity, crest, kit and stadium choices.
 *
 *   const info = ownClubBounds(W, compId)                 // ranges for every setting in that league
 *   const spec = defaultSpec(W, compId, replaceId, 'investor')
 *   const r = createOwnClub(W, ctx, spec, data)           // → {ok, clubId, notes} | {ok:false, msg}
 *
 * Design choices the crest and kit generators cannot draw yet live in club.design (see DESIGN below).
 * @module game/own-club
 */
import { createClub } from '../world/schema.js';
import { stream } from '../core/rng.js';
import { clamp } from '../core/util.js';
import { makeName } from '../world/names.js';
import { genPlayer, genPerson, ageAt, assignSquadRoles, assignNumbers, staffPlan, staffLevel, repFor, shortName, lum } from '../world/gen-common.js';
import { teamLevel, refreshValues } from '../career/valuation.js';
import { autoRoles } from '../career/contracts.js';
import { init as initFinance, wageBill } from '../career/finance.js';
import { setExpectation, setBudgets, ensure as ensureBoard, EXPECT_TR } from '../career/board.js';
import { ensure as ensureTraining } from '../career/training.js';
import { grandfather, fillStaff } from '../career/staff.js';
import { setListed } from '../career/util.js';
import { CREST_OPTIONS } from '../ui/ds/crest.js';
import { KIT_OPTIONS } from '../render/kits.js';

// ------------------------------------------------------------------------------------------------ design vocabulary
/**
 * Crest and kit vocabulary: the editors' option lists of the crest generator (ui/ds/crest.js CREST_OPTIONS, which reads
 * club.design.crest) and of the kit generator (render/kits.js KIT_OPTIONS, which reads club.design.kits). Both modules
 * are pure (no DOM).
 */
export const CREST = CREST_OPTIONS;
export const KITS = KIT_OPTIONS;
export const STADIUM_KINDS = [['modern', 'Modern'], ['classic', 'Klasik'], ['small', 'Küçük ve yakın'], ['athletics', 'Atletizm pistli']];
export const STADIUM_ROOFS = [['none', 'Açık tribünler'], ['partial', 'Kısmen kapalı'], ['full', 'Tamamen kapalı']];
export const PITCHES = [['natural', 'Doğal çim', 14], ['hybrid', 'Hibrit çim', 18], ['worn', 'Yıpranmış çim', 9]];

/** Colour presets: [name, primary, secondary, accent]. */
export const COLOR_PRESETS = [
  ['Sarı lacivert', '#F2C230', '#14285A', '#FFFFFF'], ['Kırmızı beyaz', '#C8102E', '#FFFFFF', '#111827'], ['Siyah beyaz', '#111317', '#F4F4F2', '#9AA0A6'],
  ['Bordo mavi', '#7A1C2E', '#4FA3DE', '#F2F2F2'], ['Yeşil beyaz', '#137A3E', '#FFFFFF', '#0B2A18'], ['Lacivert beyaz', '#13234B', '#F5F5F5', '#C9A227'],
  ['Turuncu siyah', '#EF6A16', '#14161A', '#FFFFFF'], ['Mor beyaz', '#4B2B83', '#FFFFFF', '#E4B83A'], ['Gök mavi', '#6CB4E4', '#FFFFFF', '#13234B'],
  ['Sarı kırmızı', '#F5C518', '#B3141E', '#111111'], ['Bordo beyaz', '#6B1023', '#FFFFFF', '#D9B45B'], ['Yeşil siyah', '#0E8A55', '#111317', '#F2F2F2'],
];

// ------------------------------------------------------------------------------------------------ situations
/**
 * Club situation presets. Numbers are positions inside the league's range (0 = league minimum, 1 = league maximum):
 * rep, tb (transfer budget), wb (weekly wage budget), debt (long-term loan), cash (bank balance), fans, fac (facilities),
 * strength (squad tier −2..+2 against the league), mood (fan mood), wealth (chairman's wealth 1..20), patience 1..20, expect (board expectation level).
 */
export const SITUATIONS = [
  { k: 'investor', name: 'Zengin yatırımcı', text: 'Yeni sahibin cebi derin; kasada para var, beklenti yüksek.', rep: 0.45, tb: 0.9, wb: 0.85, debt: 0, cash: 0.85, fans: 0.35, fac: 0.65, strength: 1, mood: 70, wealth: 18, patience: 6, expect: 'high' },
  { k: 'historic', name: 'Köklü ama borçlu', text: 'Taraftarı kalabalık, tarihi ağır; ama kasada borç var.', rep: 0.8, tb: 0.12, wb: 0.6, debt: 0.75, cash: 0.08, fans: 0.9, fac: 0.55, strength: 0, mood: 55, wealth: 6, patience: 9, expect: 'mid' },
  { k: 'ambitious', name: 'Yeni kurulmuş iddialı', text: 'Genç bir proje: taraftar azınlıkta, ama hedef büyük.', rep: 0.18, tb: 0.6, wb: 0.6, debt: 0.1, cash: 0.55, fans: 0.08, fac: 0.45, strength: 1, mood: 72, wealth: 14, patience: 12, expect: 'high' },
  { k: 'family', name: 'Mütevazı aile kulübü', text: 'Kuruşu kuruşuna hesap; borç yok, sabır çok.', rep: 0.3, tb: 0.08, wb: 0.28, debt: 0, cash: 0.35, fans: 0.3, fac: 0.3, strength: -1, mood: 64, wealth: 7, patience: 17, expect: 'low' },
  { k: 'crisis', name: 'Kriz içinde', text: 'Borç yükü ağır, kasa boş, kadro zayıf. Kurtarıcı aranıyor.', rep: 0.42, tb: 0, wb: 0.22, debt: 0.95, cash: 0, fans: 0.5, fac: 0.2, strength: -2, mood: 38, wealth: 3, patience: 8, expect: 'low' },
  { k: 'average', name: 'Ligin ortalaması', text: 'Her şey ligin ortasında; sürpriz yok.', rep: 0.5, tb: 0.35, wb: 0.5, debt: 0.15, cash: 0.3, fans: 0.5, fac: 0.5, strength: 0, mood: 60, wealth: 10, patience: 11, expect: 'mid' },
];
export const STRENGTH_LABEL = { '-2': 'Ligin en zayıfları', '-1': 'Ortalamanın altı', 0: 'Lig ortalaması', 1: 'Ortalamanın üstü', 2: 'Ligin en güçlüleri' };

/** Board expectation keys by tier (same keys and Turkish texts as career/board.js). */
export function expectKeys(tier) {
  return tier === 1 ? ['title', 'top3', 'europe', 'topHalf', 'midTable', 'avoidRel'] : ['promotion', 'playoff', 'promoChallenge', 'midTable', 'avoidRel'];
}
/** Finishing position a board expectation asks for in a league of n clubs. */
function expectPos(k, n) {
  return { title: 1, top3: 3, europe: 5, topHalf: Math.ceil(n / 2), midTable: n - 4, avoidRel: n - 3, promotion: 2, playoff: 6, promoChallenge: Math.ceil(n / 2) }[k] ?? Math.ceil(n / 2);
}
function expectFromLevel(level, tier) {
  const ks = expectKeys(tier);
  return level === 'high' ? ks[tier === 1 ? 2 : 1] : level === 'low' ? ks[ks.length - 1] : ks[ks.length - 2];
}

// ------------------------------------------------------------------------------------------------ league ranges
const q = (arr, p) => { if (!arr.length) return 0; const s = arr.slice().sort((a, b) => a - b); const i = clamp(p, 0, 1) * (s.length - 1); const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
const round = (v, u) => Math.round(v / u) * u;
const moneyUnit = (v) => (v >= 5e6 ? 1e5 : v >= 5e5 ? 1e4 : 1e3);

/** Leagues a club can be founded in: active domestic leagues with at least two clubs. */
export function ownClubLeagues(W) {
  return Object.values(W.comps).filter((c) => c.kind === 'league' && c.active !== false && (c.teams || []).length >= 2)
    .map((c) => ({ id: c.id, name: c.name, short: c.short, country: c.country, tier: c.tier || 1, teams: c.teams.length }));
}

/**
 * Ranges of every setting for a new club in this league, from the league's own clubs (so a created club can be as rich,
 * as big or as strong as the league's best, a little more at most, never more).
 * @returns {{compId:number, country:string, tier:number, n:number, clubs:Object[], rep:number[], level:number[], tb:number[], wb:number[], debt:number[],
 *   cash:number[], fans:number[], seats:number[], train:number[], youth:number[], revenue:number, expect:string[], levels:Object<string,number>, cities:string[]}}
 */
export function ownClubBounds(W, compId) {
  const comp = W.comps[compId];
  if (!comp) return null;
  const clubs = comp.teams.map((id) => W.clubs[id]).filter(Boolean);
  const col = (f) => clubs.map(f).filter((v) => Number.isFinite(v));
  const reps = col((c) => c.rep), levels = clubs.map((c) => teamLevel(W, c.id));
  const tbs = col((c) => c.finance?.transferBudget || 0), wbs = col((c) => c.finance?.wageBudget || 0), cash = col((c) => c.finance?.balance || 0);
  const rev = col((c) => c.finance?.model?.revenue || c.finance?.revenueEst || 0);
  const fans = col((c) => c.fans?.base || 0), seats = col((c) => c.stadium?.seats || 0);
  const tr = col((c) => c.facilities?.train || 10), yo = col((c) => c.facilities?.youth || 10);
  const R = q(rev, 0.5) || 1e6;
  const mx = (a) => Math.max(...a), mn = (a) => Math.min(...a);
  const tbHi = Math.max(round(mx(tbs) * 1.25, moneyUnit(mx(tbs) || R)), round(R * 0.15, moneyUnit(R)));
  const wbLo = round(Math.max(500, mn(wbs) * 0.8), 100), wbHi = round(mx(wbs) * 1.25, 100);
  const seatsLo = round(Math.max(1000, mn(seats) * 0.6), 100), seatsHi = round(Math.max(seatsLo + 1000, mx(seats) * 1.2), 100);
  return {
    compId, country: comp.country, tier: comp.tier || 1, n: clubs.length, name: comp.name,
    clubs: clubs.map((c, i) => ({ id: c.id, name: c.name, short: c.short, abbr: c.abbr, city: c.city, colors: c.colors, rep: c.rep, seats: c.stadium?.seats || 0, level: Math.round(levels[i]),
      sil: c.sil, div: c.div, charge: c.charge, emblem: c.emblem, managerId: c.managerId, inEurope: !!inContinental(W, c.id), user: W.me?.clubId === c.id })),
    rep: [clamp(Math.round(mn(reps) - 4), 3, 99), clamp(Math.round(mx(reps) + 3), 3, 99)],
    level: [Math.round(mn(levels)), Math.round(mx(levels))],
    levels: { '-2': q(levels, 0.04), '-1': q(levels, 0.25), 0: q(levels, 0.5), 1: q(levels, 0.75), 2: q(levels, 0.96) },
    tb: [0, tbHi], wb: [wbLo, Math.max(wbLo + 1000, wbHi)],
    debt: [0, round(R * 0.9, moneyUnit(R))], cash: [-round(R * 0.1, moneyUnit(R)), Math.max(round(R * 0.3, moneyUnit(R)), round(mx(cash) * 1.2, moneyUnit(R)))],
    fans: [round(Math.max(300, mn(fans) * 0.6), 100), round(Math.max(1000, mx(fans) * 1.3), 100)],
    seats: [seatsLo, seatsHi],
    train: [clamp(mn(tr) - 2, 1, 20), clamp(mx(tr) + 2, 1, 20)], youth: [clamp(mn(yo) - 2, 1, 20), clamp(mx(yo) + 2, 1, 20)],
    revenue: R, expect: expectKeys(comp.tier || 1), cities: (W.countries[comp.country]?.cities || []).slice(0, 40),
  };
}
const inContinental = (W, id) => Object.values(W.comps).some((c) => c.kind === 'continental' && c.active !== false && (c.teams || []).includes(id));

const lerp = (r, t) => r[0] + (r[1] - r[0]) * clamp(t, 0, 1);
/** Settings of a situation preset inside the league ranges. */
export function situationValues(b, key) {
  const s = SITUATIONS.find((x) => x.k === key) || SITUATIONS[SITUATIONS.length - 1];
  const R = b.revenue;
  return {
    situation: s.k, rep: Math.round(lerp(b.rep, s.rep)), strength: s.strength,
    transferBudget: round(lerp(b.tb, s.tb), moneyUnit(b.tb[1])), wageBudget: round(lerp(b.wb, s.wb), 100),
    debt: round(lerp(b.debt, s.debt), moneyUnit(R)), balance: round(lerp(b.cash, s.cash), moneyUnit(R)),
    fans: round(lerp(b.fans, s.fans), 100), train: Math.round(lerp(b.train, s.fac)), youth: Math.round(lerp(b.youth, s.fac)),
    mood: s.mood, wealth: s.wealth, patience: s.patience, expect: expectFromLevel(s.expect, b.tier),
  };
}

/** A complete default spec for founding a club in place of `replaceId` (UI starting point and tests). */
export function defaultSpec(W, compId, replaceId, situation = 'average') {
  const b = ownClubBounds(W, compId);
  const old = W.clubs[replaceId];
  const city = old?.city || b.cities[0] || 'Merkez';
  const colors = ['#F2C230', '#14285A', '#FFFFFF'];
  return {
    compId, replaceId, name: `${city} Gücü`, abbr: 'GÜC', city, founded: 2026, nickname: '',
    colors, crest: { shape: 'heater', division: 'pale', symbol: 'star', layout: 'emblem', rim: 'gold', stars: 0, text: '' },
    kits: { home: { pattern: 'stripes', collar: 'round', cuff: 'band', c1: colors[0], c2: colors[1], trim: colors[1], shorts: colors[1], socks: colors[0] },
      away: { pattern: 'plain', collar: 'v', cuff: 'plain', c1: '#F4F4F2', c2: colors[0], trim: colors[0], shorts: '#F4F4F2', socks: '#F4F4F2' } },
    stadium: { name: `${city} Arena`, seats: round(lerp(b.seats, 0.45), 100), kind: 'modern', roof: 'partial', pitch: 'natural', owned: true },
    ...situationValues(b, situation),
  };
}

/** Clamp a spec into the league's ranges; fills missing fields from the default. @returns {{spec:Object, errors:string[]}} */
export function normalizeSpec(W, spec) {
  const errors = [];
  const comp = W.comps[spec?.compId];
  if (!comp || comp.kind !== 'league') return { spec, errors: ['Lig bulunamadı.'] };
  if (!comp.teams.includes(+spec.replaceId)) return { spec, errors: ['Yerine geçilecek kulüp bu ligde değil.'] };
  const b = ownClubBounds(W, comp.id);
  const d = defaultSpec(W, comp.id, +spec.replaceId, spec.situation || 'average');
  const s = { ...d, ...spec, crest: { ...d.crest, ...(spec.crest || {}) }, kits: { home: { ...d.kits.home, ...(spec.kits?.home || {}) }, away: { ...d.kits.away, ...(spec.kits?.away || {}) } }, stadium: { ...d.stadium, ...(spec.stadium || {}) } };
  s.replaceId = +s.replaceId;
  s.name = String(s.name || '').replace(/\s+/g, ' ').trim().slice(0, 32);
  if (s.name.length < 3) errors.push('Kulüp adı en az üç harf olmalı.');
  const taken = Object.values(W.clubs).find((c) => c.id !== s.replaceId && c.name.toLocaleLowerCase('tr') === s.name.toLocaleLowerCase('tr'));
  if (taken) errors.push(`"${s.name}" adında bir kulüp zaten var.`);
  s.abbr = String(s.abbr || '').toLocaleUpperCase('tr').replace(/[^A-ZÇĞİÖŞÜÄËÏÉÈÁÍÓÚÑ0-9]/g, '').slice(0, 3);
  if (s.abbr.length !== 3) errors.push('Kısa ad üç harf olmalı.');
  s.city = String(s.city || '').trim().slice(0, 28) || d.city;
  s.nickname = String(s.nickname || '').trim().slice(0, 28);
  s.founded = clamp(Math.round(+s.founded || 2026), 1857, +W.date.slice(0, 4));
  const hex = (v, f) => (/^#[0-9a-fA-F]{6}$/.test(v || '') ? v.toUpperCase() : f);
  s.colors = [0, 1, 2].map((i) => hex(s.colors?.[i], d.colors[i]));
  const pick = (v, list, f) => (list.some((x) => x[0] === v) ? v : f);
  const one = (v, list, f) => (list.includes(v) ? v : f);
  const C = CREST_OPTIONS;
  s.crest.shape = one(s.crest.shape, C.shapes, 'heater'); s.crest.division = one(s.crest.division, C.divisions, 'plain');
  s.crest.symbol = one(s.crest.symbol, C.symbols, 'star'); s.crest.layout = one(s.crest.layout, C.layouts, 'emblem'); s.crest.rim = one(s.crest.rim, C.rims, 'gold');
  if (s.crest.symbol === 'none') s.crest.layout = 'monogram';
  s.crest.stars = clamp(Math.round(+s.crest.stars || 0), 0, 5);
  s.crest.text = String(s.crest.text || '').trim().slice(0, 24);
  for (const side of ['home', 'away']) {
    const k = s.kits[side];
    k.pattern = one(k.pattern, KIT_OPTIONS.patterns, 'plain'); k.collar = one(k.collar, KIT_OPTIONS.collars, 'round'); k.cuff = one(k.cuff, KIT_OPTIONS.cuffs, 'plain');
    for (const f of ['c1', 'c2', 'trim', 'shorts', 'socks']) k[f] = hex(k[f], d.kits[side][f]);
    if (k.sleeve != null) k.sleeve = hex(k.sleeve, null); if (k.sleeve == null) delete k.sleeve;
  }
  const st = s.stadium;
  st.name = String(st.name || '').trim().slice(0, 40) || `${s.city} Stadı`;
  st.seats = round(clamp(+st.seats || b.seats[0], b.seats[0], b.seats[1]), 100);
  st.kind = pick(st.kind, STADIUM_KINDS, 'modern'); st.roof = pick(st.roof, STADIUM_ROOFS, 'none'); st.pitch = pick(st.pitch, PITCHES, 'natural'); st.owned = st.owned !== false;
  s.rep = clamp(Math.round(+s.rep), b.rep[0], b.rep[1]);
  s.strength = clamp(Math.round(+s.strength || 0), -2, 2);
  s.transferBudget = clamp(Math.round(+s.transferBudget || 0), b.tb[0], b.tb[1]);
  s.wageBudget = clamp(Math.round(+s.wageBudget || 0), b.wb[0], b.wb[1]);
  s.debt = clamp(Math.round(+s.debt || 0), b.debt[0], b.debt[1]);
  s.balance = clamp(Math.round(+s.balance || 0), b.cash[0], b.cash[1]);
  s.fans = clamp(Math.round(+s.fans || 0), b.fans[0], Math.min(b.fans[1], Math.round(st.seats * 1.1)));
  s.train = clamp(Math.round(+s.train || 10), b.train[0], b.train[1]);
  s.youth = clamp(Math.round(+s.youth || 10), b.youth[0], b.youth[1]);
  s.mood = clamp(Math.round(+s.mood || 60), 25, 85);
  s.wealth = clamp(Math.round(+s.wealth || 10), 1, 20); s.patience = clamp(Math.round(+s.patience || 10), 1, 20);
  if (!b.expect.includes(s.expect)) s.expect = expectFromLevel('mid', b.tier);
  if (W.me?.clubId === s.replaceId) errors.push('Kendi kulübünün yerine kulüp kurulamaz.');
  const played = Object.values(W.fixtures).some((f) => (f.home === s.replaceId || f.away === s.replaceId) && f.result && f.season === W.season);
  if (played) errors.push('Sezon başladı; kulüp yalnızca kariyerin ilk gününde kurulabilir.');
  return { spec: s, errors };
}

// ------------------------------------------------------------------------------------------------ removing the old club
const has = (a, id) => Array.isArray(a) && a.includes(id);
/** Does a news item, mail or log row point at club `id`? */
function mentions(o, id) {
  if (!o || typeof o !== 'object') return false;
  if (o.clubId === id || o.from === id || o.to === id || o.fromClubId === id || o.toClubId === id || o.buyer === id || o.seller === id) return true;
  if (has(o.clubIds, id)) return true;
  if (Array.isArray(o.refs)) return o.refs.some((r) => r && r.id === id && (r.t === 'club' || r.kind === 'club'));
  if (o.refs && typeof o.refs === 'object' && o.refs.clubId === id) return true;
  return false;
}
const touchesPlayers = (o, set) => o && (set.has(o.playerId) || set.has(o.pid) || set.has(o.p));

/**
 * Remove club `id` from the world but keep its id and its league slot: players freed (or returned to their owners),
 * staff released, chairman deleted, all pending business and records about it dropped. The club object stays as an
 * empty shell for createOwnClub to fill.
 * @returns {{released:number[], returned:number[], kept:number[], staff:number[]}}
 */
export function detachClub(W, id) {
  const club = W.clubs[id];
  const out = { released: [], returned: [], kept: [], staff: [] };
  const own = new Set([...(club.squad || []), ...(club.youthSquad || []), ...(club.loanedOut || [])]);
  for (const pid of [...(club.squad || []), ...(club.youthSquad || [])]) {
    const p = W.players[pid]; if (!p) continue;
    const L = p.con && p.con.loan;
    const parent = L && L.fromClubId !== id ? W.clubs[L.fromClubId] : null;
    if (parent) { // loaned in: back to the owner
      p.con.loan = null; p.clubId = parent.id; p.youth = false; p.squadNo = null;
      parent.loanedOut = (parent.loanedOut || []).filter((x) => x !== pid);
      if (!parent.squad.includes(pid)) parent.squad.push(pid);
      out.returned.push(pid); continue;
    }
    p.clubId = null; p.con = null; p.squadNo = null; p.youth = false; p.freeSince = W.date; setListed(p, null);
    delete p.lastMove;
    out.released.push(pid);
  }
  for (const pid of club.loanedOut || []) { // out on loan: the borrowing club keeps the player for good
    const p = W.players[pid]; if (!p) continue;
    if (p.con && p.con.loan) { p.con.loan = null; p.con.role = p.con.role || 'rotation'; }
    out.kept.push(pid);
  }
  for (const sid of [...(club.staffIds || []), club.managerId].filter((x) => x != null)) {
    const s = W.people[sid]; if (!s || s.human) continue;
    s.clubId = null; s.contract = null; (s.history ||= []).push({ season: W.season, clubId: null, role: s.role, note: 'kulüp ligden çekildi' });
    out.staff.push(sid);
  }
  if (club.chairmanId != null) delete W.people[club.chairmanId];
  club.squad = []; club.youthSquad = []; club.loanedOut = []; club.staffIds = []; club.managerId = null; club.chairmanId = null;
  // pending business and records
  const T = W.transfers || {};
  if (T.offers) for (const k of Object.keys(T.offers)) { const o = T.offers[k]; if (mentions(o, id) || touchesPlayers(o, own)) delete T.offers[k]; }
  for (const k of ['rumours', 'loans', 'log']) if (Array.isArray(T[k])) T[k] = T[k].filter((o) => !mentions(o, id) && !(k !== 'log' && touchesPlayers(o, own)));
  const C = W.career || {};
  if (C.vacancies) delete C.vacancies[id];
  for (const k of Object.keys(C)) {
    const v = C[k];
    if (Array.isArray(v) && v.some((o) => o && typeof o === 'object')) C[k] = v.filter((o) => !mentions(o, id) && !touchesPlayers(o, own));
    else if (v && typeof v === 'object' && !Array.isArray(v) && ['talks', 'jobOffers', 'mandates', 'appointments'].includes(k)) for (const kk of Object.keys(v)) if (mentions(v[kk], id) || touchesPlayers(v[kk], own)) delete v[kk];
  }
  W.news = (W.news || []).filter((n) => !mentions(n, id));
  W.inbox = (W.inbox || []).filter((m) => !mentions(m, id));
  for (const c of Object.values(W.clubs)) {
    if (c.id === id) continue;
    if (has(c.rivals, id)) c.rivals = c.rivals.filter((x) => x !== id);
    if (c.bTeam === id) c.bTeam = true; // its reserve side stays a reserve side, without a parent
  }
  if (W.coeff?.clubs) delete W.coeff.clubs[id];
  if (W.coeff?.curClubs) delete W.coeff.curClubs[id];
  if (W.history?.clubs) delete W.history.clubs[id];
  for (const pid of out.released) delete W.knowledge?.[pid];
  return out;
}

// ------------------------------------------------------------------------------------------------ squad
const NEED = [['GK', 3], ['DC', 4], ['DL', 2], ['DR', 2], ['DM', 2], ['MC', 3], ['AMC', 2], ['AML', 2], ['AMR', 2], ['ST', 3]];
const YOUTH_POS = [['GK', 1], ['DC', 2], ['DL', 1], ['DR', 1], ['DM', 1], ['MC', 2], ['AMC', 1], ['AML', 1], ['AMR', 1], ['ST', 2]];

/** Nationality mix of the league (sampled from its squads), so a created club looks like its neighbours. */
function natSampler(W, rng, compId, code) {
  const nats = [];
  for (const cid of W.comps[compId].teams) for (const pid of W.clubs[cid]?.squad || []) { const p = W.players[pid]; if (p && W.countries[p.nat]) nats.push(p.nat); }
  return () => (nats.length && rng.chance(0.85) ? rng.pick(nats) : code);
}

/** Generate the senior squad around a first-XI level; returns player ids. */
function genSquad(W, rng, club, level, ctx) {
  const ids = [];
  for (const [pos, n] of NEED) {
    for (let i = 0; i < n; i++) {
      const starter = i < Math.ceil(n / 2);
      const age = clamp(Math.round(rng.normal(starter ? 26.5 : 23.5, starter ? 3.2 : 4)), 17, 35);
      const ca = clamp(Math.round(level + (starter ? rng.normal(0, 5) : rng.normal(-11, 7)) - (age < 21 ? (21 - age) * 3 : 0)), 35, 190);
      const nat = ctx.nat();
      const p = genPlayer(W, rng, { avoid: ctx.avoid, pos, age, ca, nat, clubId: club.id, pool: ctx.pool(nat), league: ctx.lg, used: ctx.used, untilYear: 2027 + rng.int(0, 3), repBase: club.rep });
      ids.push(p.id);
    }
  }
  return ids;
}

/** Squad with its first XI (teamLevel: best keeper + best ten outfielders) close to `target`. */
function buildSquad(W, rng, club, target, ctx) {
  let level = target, ids = [];
  for (let it = 0; it < 4; it++) {
    for (const id of ids) delete W.players[id];
    ctx.used.clear();
    club.squad = ids = genSquad(W, rng, club, level, ctx);
    const got = teamLevel(W, club.id);
    if (Math.abs(got - target) <= 1.5) break;
    level += (target - got) * 0.9;
  }
  return ids;
}

// ------------------------------------------------------------------------------------------------ founding
const SCHEMA_SHAPE = { heater: 'shield', english: 'shield', germanic: 'shield', modern: 'shield', french: 'classic', iberian: 'badge', pentagon: 'badge', cut: 'badge', round: 'round', roundel: 'round', oval: 'oval', lozenge: 'diamond' };
const SCHEMA_DIV = { plain: 'plain', pale: 'halves', perbend: 'halves', bend: 'band', stripes: 'stripes', pinstripes: 'stripes', hoops: 'band', fess: 'band', chief: 'band', chevron: 'chevron', quarters: 'quarters', checky: 'quarters', saltire: 'saltire', cross: 'saltire' };
const SCHEMA_SYM = ['star', 'ball', 'eagle', 'lion', 'wolf', 'anchor', 'tower', 'crown', 'wave', 'bull', 'sun'];
/** Schema crest params (world/schema.js CrestParams) from the designer's choice, for code that reads club.crest. */
function crestParams(s) {
  const c = s.crest;
  return { shape: SCHEMA_SHAPE[c.shape] || 'shield', field: s.colors[0], c1: s.colors[0], c2: s.colors[1], c3: s.colors[2], division: SCHEMA_DIV[c.division] || 'plain',
    symbol: SCHEMA_SYM.includes(c.symbol) ? c.symbol : 'none', stars: c.stars, initials: s.abbr, ring: c.shape === 'roundel', year: s.founded };
}
/** club.kit side (schema Kit) from a designer kit. */
function kitOf(k, accent) {
  return { pattern: k.pattern, c1: k.c1, c2: k.c2, c3: accent, shorts: k.shorts, socks: k.socks, trim: k.trim, collar: k.collar, cuff: k.cuff };
}

/**
 * Found the user's club in place of spec.replaceId. Does not hire the manager (the caller signs the user next).
 * @param {Object} W @param {{rng:()=>number, nameFn?:Function}} ctx career context
 * @param {Object} spec see defaultSpec @param {{names:Object, db?:Object, countries:Object}} data world/data.js loadData()
 * @returns {{ok:true, clubId:number, notes:string[], removed:{id:number,name:string}, detached:Object}|{ok:false, msg:string, errors?:string[]}}
 */
export function createOwnClub(W, ctx, spec, data) {
  const { spec: s, errors } = normalizeSpec(W, spec);
  if (errors.length) return { ok: false, msg: errors[0], errors };
  const id = s.replaceId;
  const old = W.clubs[id];
  const comp = W.comps[old.compId] || W.comps[s.compId];
  const b = ownClubBounds(W, comp.id);
  const target = b.levels[String(s.strength)];
  const removed = { id, name: old.name, city: old.city };
  const keep = { compId: old.compId, country: old.country, tactics: null };
  const detached = detachClub(W, id);
  const notes = [];
  const rng = stream(W, 'ownclub');
  const code = keep.country;
  // the club itself: a fresh object on the old id
  const c = createClub({ id, name: s.name, short: shortName(s.name), abbr: s.abbr, full: s.name, colors: s.colors.slice(), country: code, city: s.city, compId: keep.compId, founded: s.founded, rep: s.rep });
  c.kit = { home: kitOf(s.kits.home, s.colors[2]), away: kitOf(s.kits.away, s.colors[2]),
    third: { pattern: 'plain', c1: '#14161A', c2: s.colors[0], c3: s.colors[1], shorts: '#14161A', socks: '#14161A', trim: s.colors[0] },
    gk: { pattern: 'plain', c1: lum(s.colors[0]) > 0.5 ? '#16A34A' : '#F59E0B', c2: '#0B0B0B', c3: '#FFFFFF', shorts: '#0B0B0B', socks: '#0B0B0B' } };
  c.crest = crestParams(s);
  // club.design: the crest generator (ui/ds/crest.js) and the kit generator (render/kits.js) read these choices;
  // nickname, roof and pitch type have no drawing yet
  const crestD = { ...s.crest, colors: s.colors.slice(), initials: s.abbr, year: s.founded };
  if (!crestD.text) delete crestD.text;
  c.design = { v: 1, nickname: s.nickname || null, crest: crestD,
    kits: { home: { ...s.kits.home }, away: { ...s.kits.away } }, stadium: { roof: s.stadium.roof, pitch: s.stadium.pitch } };
  const pitch = (PITCHES.find((x) => x[0] === s.stadium.pitch) || PITCHES[0])[2];
  c.stadium = { name: s.stadium.name, seats: s.stadium.seats, kind: s.stadium.kind, age: s.situation === 'historic' ? 60 : s.situation === 'ambitious' || s.situation === 'investor' ? 1 : 20, owned: !!s.stadium.owned, pitch, roof: s.stadium.roof };
  c.identity = { nameStyle: W.countries[code]?.nameStyle || 'en', youthNat: code, profile: 'balanced' };
  c.ext = { own: { created: W.date, situation: s.situation, replaced: removed } };
  c.facilities = { train: s.train, youth: s.youth, recruit: clamp(Math.round((s.train + s.youth) / 2), 1, 20), juniorCoaching: s.youth };
  c.fans = { mood: s.mood, base: s.fans, ultras: clamp(Math.round(4 + s.fans / Math.max(1, b.fans[1]) * 14), 3, 18) };
  W.clubs[id] = c;
  // rivals: same-city clubs of the country, else the closest club in the league by reputation
  const same = Object.values(W.clubs).filter((x) => x.id !== id && x.country === code && x.city && x.city.toLocaleLowerCase('tr') === s.city.toLocaleLowerCase('tr')).sort((x, y) => y.rep - x.rep).slice(0, 3);
  for (const x of same) { c.rivals.push(x.id); if (x.rivals.length < 4 && !x.rivals.includes(id)) x.rivals.push(id); }
  if (!c.rivals.length) { const near = comp.teams.filter((x) => x !== id).map((x) => W.clubs[x]).sort((x, y) => Math.abs(x.rep - s.rep) - Math.abs(y.rep - s.rep))[0]; if (near) c.rivals.push(near.id); }
  // squad: fictional players only, around the league's level for the chosen strength
  const lc = data.countries.leagueCountries[code] || { valueLevel: 1, wage: 0.5, money: 0.3 };
  const pools = data.names;
  const avoid = new Set(data.db ? data.db.players.map((p) => p[1]) : []);
  const pool = (nat) => pools[W.countries[nat]?.nameStyle] || pools.en;
  const sctx = { avoid, pool, used: new Set(), nat: natSampler(W, rng, comp.id, code), lg: { valueLevel: lc.valueLevel, wage: lc.wage, money: lc.money } };
  buildSquad(W, rng, c, target, sctx);
  const yN = clamp(Math.round(7 + s.youth / 3), 7, 14);
  for (let i = 0; i < yN; i++) {
    const age = rng.int(15, 18);
    const ca = clamp(Math.round(30 + c.rep * 0.45 + (age - 15) * 9 + rng.normal(0, 9)), 25, 120);
    const nat = rng.chance(0.9) ? code : sctx.nat();
    const p = genPlayer(W, rng, { avoid, pos: rng.weighted(YOUTH_POS), age, ca, nat, clubId: id, pool: pool(nat), league: sctx.lg, youth: true, talentBias: (s.youth - 10) / 40, untilYear: 2027 + rng.int(0, 2) });
    c.youthSquad.push(p.id);
  }
  for (const pid of c.squad.concat(c.youthSquad)) { const p = W.players[pid]; p.rep = repFor(p, ageAt(p.born, W.date), c.rep, 0); p.con.since = W.date; p.con.signed = W.date; }
  refreshValues(W, c.squad.concat(c.youthSquad));
  // wages inside the wage budget: scale contracts down (never below 60 %) and raise the budget if the squad still needs more
  const wb0 = wageBill(W, id);
  const room = s.wageBudget * 0.94;
  if (wb0 > room) {
    const f = Math.max(0.6, room / wb0);
    for (const pid of c.squad.concat(c.youthSquad)) { const p = W.players[pid]; p.con.wage = Math.max(100, Math.round(p.con.wage * f / 25) * 25); }
  }
  assignSquadRoles(W, c);
  assignNumbers(W, c, rng);
  // people: chairman and backroom staff (fictional names as well)
  const nm = () => makeName(rng, pool(code), { nickChance: 0, avoid });
  const lvl = staffLevel(c.rep); const payShift = clamp(c.rep / 5.2 + 1, 3, 19) - lvl;
  const ch = genPerson(W, rng, { role: 'chairman', nat: code, level: clamp(lvl, 2, 20), clubId: id, payShift, pool: pool(code), name: nm() });
  ch.chair = { wealth: s.wealth, patience: s.patience, ambition: s.expect === expectKeys(b.tier)[0] || s.expect === expectKeys(b.tier)[1] ? 17 : s.expect === 'avoidRel' ? 6 : 11, meddling: rng.int(3, 14) };
  c.chairmanId = ch.id;
  const plan = staffPlan(c.rep);
  for (const role in plan) for (let i = 0; i < plan[role]; i++) {
    const q = genPerson(W, rng, { role, nat: code, level: clamp(lvl + rng.normal(-0.5, 2), 2, 20), clubId: id, payShift, pool: pool(code), wageMul: lc.wage, name: nm() });
    q.contract.since = W.date;
    c.staffIds.push(q.id);
  }
  const career = !!W.career;
  if (career) {
    const nameFn = (nat) => makeName({ next: ctx.rng, chance: (p) => ctx.rng() < p, pick: (a) => a[Math.floor(ctx.rng() * a.length)] }, pool(nat), { nickChance: 0, avoid }).name;
    fillStaff(W, ctx.rng, id, nameFn);
    grandfather(W, c);
    ensureTraining(c);
    autoRoles(W, id);
  }
  // money: the career finance model first (revenue from reputation and the wage bill), then the chosen budgets on top
  const R = b.revenue;
  c.finance = { balance: s.balance, transferBudget: 0, wageBudget: 0, income: {}, spend: {}, debt: Math.max(0, -s.balance),
    loan: s.debt > 0 ? { principal: s.debt, rate: s.situation === 'crisis' ? 0.065 : 0.045, until: `${W.season + (s.debt > R * 0.5 ? 10 : 6)}-06-30` } : null,
    sponsor: { name: '', yearly: 0, until: `${W.season + 2}-06-30` }, ticket: Math.round(8 + c.rep * 0.55), revenueEst: 0, history: [] };
  if (career) {
    initFinance(W, c);
    c.finance.revenueEst = c.finance.model.revenue;
    c.finance.sponsor.yearly = c.finance.model.sponsor;
    ensureBoard(W, c);
    setExpectation(W, id);
    setBudgets(W, ctx, id, { silent: true });
  } else {
    c.finance.revenueEst = Math.round(R / 1e5) * 1e5;
    c.finance.sponsor.yearly = Math.round(R * 0.14 / 1e4) * 1e4;
  }
  c.finance.balance = s.balance;
  c.finance.debt = Math.max(0, -s.balance);
  c.finance.transferBudget = s.transferBudget;
  const bill = wageBill(W, id);
  c.finance.wageBudget = Math.max(s.wageBudget, Math.ceil(bill * 1.02 / 100) * 100);
  if (c.finance.wageBudget > s.wageBudget) notes.push('Maaş bütçesi kadronun maaş yüküne göre yükseltildi.');
  c.finance.squadValue = c.squad.reduce((t, pid) => t + (W.players[pid].value || 0), 0);
  const board = ensureBoard(W, c);
  board.confidence = s.situation === 'crisis' ? 55 : 65;
  board.patience = s.patience; board.ambition = ch.chair.ambition;
  const n = comp.teams.length;
  board.expectation = { ...(board.expectation || {}), k: s.expect, pos: Math.max(1, Math.min(n, expectPos(s.expect, n))), n, text: EXPECT_TR[s.expect] || '', chosen: true };
  board.budgetSet = W.date;
  return { ok: true, clubId: id, notes, removed, detached };
}


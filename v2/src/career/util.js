// Menajer 26 — career systems: shared helpers (T4).
// Pure functions only. Randomness: every simulation function receives an `rng()` (0..1) from the caller
// (T1's core/rng.js in the game, `makeRng(seed)` in tests). `noise()` gives stable per-entity jitter without
// consuming the stream, so repeated reports on the same player stay consistent.
import { ATTR_TECH, ATTR_MENT, ATTR_PHYS, ATTR_GK, ATTRS } from '../world/schema.js';

/** @param {number} v @param {number} a @param {number} b */
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const round = (v, step = 1) => Math.round(v / step) * step;
export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0);
export const avg = (arr, f = (x) => x) => (arr.length ? sum(arr, f) / arr.length : 0);

/** Seeded PRNG (mulberry32). Used by tests and the sandbox driver; the game passes T1's rng instead. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return f;
}
/** FNV-1a hash of any keys. */
export function hash(...keys) {
  let h = 2166136261;
  const s = keys.join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Stable noise in [0,1) for the given keys (does not consume the rng stream). */
export const noise = (...keys) => (hash(...keys) % 1000003) / 1000003;
/** Stable signed noise in [-1,1). */
export const snoise = (...keys) => noise(...keys) * 2 - 1;
/** Approximately normal (mean 0, sd 1) from an rng. */
export function gauss(rng) { return (rng() + rng() + rng() + rng() + rng() + rng() - 3) / 0.7071; }
export const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
export function weightedPick(rng, items, w) {
  let t = 0; for (const it of items) t += Math.max(0, w(it));
  if (t <= 0) return items[0];
  let r = rng() * t;
  for (const it of items) { r -= Math.max(0, w(it)); if (r <= 0) return it; }
  return items[items.length - 1];
}
/** Poisson sample (small lambda). */
export function poisson(rng, lambda) {
  const L = Math.exp(-lambda); let k = 0, p = 1;
  do { k++; p *= rng(); } while (p > L && k < 30);
  return k - 1;
}

// ---------- dates (ISO 'YYYY-MM-DD', UTC) ----------
const D = (s) => new Date(s + 'T12:00:00Z');
// day number cache: date strings repeat constantly in the day tick (contract ends, birthdays, W.date)
const DN = new Map();
/** Days since epoch for an ISO date (memoised). */
export function dayNum(s) {
  let v = DN.get(s);
  if (v === undefined) { v = Math.round(Date.parse(s + 'T12:00:00Z') / 864e5); if (DN.size > 200000) DN.clear(); DN.set(s, v); }
  return v;
}
export const iso = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const addMonths = (s, n) => { const d = D(s); d.setUTCMonth(d.getUTCMonth() + n); return iso(d); };
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);
export const dow = (s) => D(s).getUTCDay(); // 0 = Sunday
export const month = (s) => +s.slice(5, 7);
export const day = (s) => +s.slice(8, 10);
export const year = (s) => +s.slice(0, 4);
/** Season year that a date belongs to (season runs Jul 1 → Jun 30). */
export const seasonOf = (s) => (month(s) >= 7 ? year(s) : year(s) - 1);
/** Age in whole years at date. */
export function ageAt(born, date) {
  if (!born) return 25;
  let a = year(date) - year(born);
  const md = date.slice(5), mb = born.slice(5);
  if (md < mb) a--;
  return a;
}
export const ageOf = (W, p) => ageAt(p.born, W.date);
/**
 * The player's active loan, stored on the contract as in T1's schema: con.loan {fromClubId, until, wageShare, fee,
 * option (buy fee | null), obligation (bool), recall (bool)} plus T4 fields {toClubId, since, apps, offerId,
 * obligationApps, obligationFee, convert, obligationDone}. While on loan p.clubId is the borrowing club.
 */
/**
 * Player ids with id % mod === r, from a cached split of W.players (rebuilt every 7 days or when W.players is replaced;
 * new players join at the next rebuild). Avoids a for-in over 30k+ players for sliced daily work.
 */
const SHARD = new WeakMap();
export function idShard(W, mod, r) {
  let m = SHARD.get(W); if (!m || m.ref !== W.players) { m = { ref: W.players }; SHARD.set(W, m); }
  let c = m[mod];
  const dn = dayNum(W.date);
  if (!c || dn - c.dn >= 7 || dn < c.dn) {
    const sh = Array.from({ length: mod }, () => []);
    for (const id in W.players) sh[id % mod].push(+id);
    c = m[mod] = { dn, sh };
  }
  return c.sh[r];
}
export const loanOf = (p) => (p && p.con && p.con.loan) || null;
/** Contract years left (fractional) from W.date to contract end. */
export const yearsLeft = (W, until) => (until ? daysBetween(W.date, until) / 365 : 0);
export const seasonEnd = (season) => `${season + 1}-06-30`;

// ---------- money ----------
/** Round money to a sensible step for display/storage. */
/** Money for messages, mail and news in the game's short form (identical to the UI's fmt.money): €12,5M · €617B · €850. */
export function eur(v) {
  if (v == null || isNaN(v)) return '–';
  const a = Math.abs(v), sg = v < 0 ? '−' : '';
  const en = globalThis.MJ_LANG === 'en';
  if (a >= 1e6) return `${sg}€${(a / 1e6).toLocaleString(en ? 'en-GB' : 'tr-TR', { maximumFractionDigits: a >= 1e8 ? 0 : 1 })}M`;
  if (a >= 1e3) return `${sg}€${Math.round(a / 1e3).toLocaleString(en ? 'en-GB' : 'tr-TR')}${en ? 'K' : ' bin'}`;
  return `${sg}€${Math.round(a)}`;
}
/** Weekly wage, short form (fmt.wage): €45B/hf. */
export const eurWk = (v) => `${v != null && Math.abs(v) < 2e4 ? `€${Math.round(v).toLocaleString(globalThis.MJ_LANG === 'en' ? 'en-GB' : 'tr-TR')}` : eur(v)}${globalThis.MJ_LANG === 'en' ? ' p/w' : '/hf'}`;
export function money(v) {
  const a = Math.abs(v);
  const step = a < 10000 ? 100 : a < 100000 ? 1000 : a < 1e6 ? 5000 : a < 1e7 ? 25000 : a < 5e7 ? 100000 : 500000;
  return Math.round(v / step) * step;
}
/** Bid-entry step from ux spec: 25k <1M, 100k <5M, 250k <20M, 500k <50M, 1M above. */
export const feeStep = (v) => (v < 1e6 ? 25000 : v < 5e6 ? 100000 : v < 2e7 ? 250000 : v < 5e7 ? 500000 : 1e6);

// ---------- positions and attributes ----------
export const POSITIONS = ['GK', 'DC', 'DL', 'DR', 'DM', 'MC', 'ML', 'MR', 'AMC', 'AML', 'AMR', 'ST'];
/** Squad-planning slots used by AI needs and dynamics. */
export const SLOT_OF = { GK: 'GK', DC: 'DC', DL: 'FB', DR: 'FB', WBL: 'FB', WBR: 'FB', DM: 'DM', MC: 'MC', ML: 'W', MR: 'W', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' };
export const GROUP_OF = { GK: 'GK', DC: 'DEF', DL: 'DEF', DR: 'DEF', WBL: 'DEF', WBR: 'DEF', DM: 'MID', MC: 'MID', ML: 'MID', MR: 'MID', AMC: 'ATT', AML: 'ATT', AMR: 'ATT', ST: 'ATT' };
/** Minimum depth per slot (senior players) and ideal; total ideal = 24. */
export const SLOT_DEPTH = { GK: [2, 3], DC: [3, 4], FB: [3, 4], DM: [1, 2], MC: [3, 4], W: [3, 4], AM: [1, 2], ST: [2, 3] };
export const slotOf = (p) => SLOT_OF[(p.pos && p.pos[0]) || 'MC'] || 'MC';

/** Attribute groups — T1's schema lists (world/schema.js). */
export const ATTR = { tech: ATTR_TECH, ment: ATTR_MENT, phys: ATTR_PHYS, gk: ATTR_GK };
export const ALL_ATTR = ATTRS;
/** Turkish labels for UI / search. */
export const ATTR_TR = {
  fin: 'Bitiricilik', lon: 'Uzaktan şut', pas: 'Pas', cro: 'Orta', dri: 'Dribling', fir: 'İlk kontrol', tec: 'Teknik', hea: 'Kafa vuruşu', tck: 'Top kapma', mar: 'Markaj', fk: 'Serbest vuruş', pen: 'Penaltı', cor: 'Korner',
  dec: 'Karar verme', ant: 'Önsezi', pos: 'Pozisyon alma', otb: 'Topsuz oyun', vis: 'Vizyon', com: 'İletişim', cmp: 'Soğukkanlılık', con: 'Konsantrasyon', wor: 'Çalışkanlık', agg: 'Agresiflik', bra: 'Cesaret', ldr: 'Liderlik', tea: 'Takım oyunu', fla: 'Yaratıcılık', det: 'Kararlılık',
  pac: 'Hız', acc: 'Hızlanma', sta: 'Dayanıklılık', str: 'Güç', agi: 'Çeviklik', bal: 'Denge', jum: 'Zıplama', nat: 'Doğal kondisyon',
  ref: 'Refleks', han: 'Elle kontrol', one: 'Bire bir', aer: 'Hava hakimiyeti', kic: 'Degaj', thr: 'Oyuna sokma', cmd: 'Alan hakimiyeti', ecc: 'Sıradışılık',
};
/** Training areas → attributes they develop. */
export const AREA_ATTR = {
  attack: ['fin', 'otb', 'cmp', 'lon', 'dri', 'fla'],
  technical: ['pas', 'fir', 'tec', 'cro', 'vis', 'dri'],
  defence: ['tck', 'mar', 'pos', 'hea', 'ant', 'con', 'bra'],
  tactical: ['dec', 'ant', 'pos', 'otb', 'tea', 'wor'],
  physical: ['pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum'],
  setpiece: ['fk', 'cor', 'pen', 'hea', 'cro'],
  gk: ['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd'],
  mental: ['det', 'cmp', 'con', 'ldr', 'tea', 'wor'],
};
export const AREAS = Object.keys(AREA_ATTR);
/** Key attributes by slot (position importance) — used for growth distribution and fit. */
export const KEY_ATTR = {
  GK: ['ref', 'han', 'one', 'aer', 'cmd', 'kic', 'pos', 'con', 'agi'],
  DC: ['tck', 'mar', 'hea', 'pos', 'jum', 'str', 'ant', 'con', 'bra'],
  FB: ['tck', 'mar', 'pac', 'acc', 'sta', 'cro', 'pos', 'wor', 'tea'],
  DM: ['tck', 'pos', 'ant', 'pas', 'dec', 'tea', 'wor', 'sta', 'mar'],
  MC: ['pas', 'dec', 'vis', 'fir', 'tec', 'tea', 'wor', 'sta', 'cmp'],
  W: ['dri', 'cro', 'pac', 'acc', 'tec', 'fir', 'agi', 'otb', 'fla'],
  AM: ['pas', 'vis', 'tec', 'fir', 'dri', 'fla', 'dec', 'otb', 'cmp'],
  ST: ['fin', 'otb', 'cmp', 'fir', 'hea', 'ant', 'acc', 'pac', 'str'],
};

// ---------- world accessors (tolerant to partially built worlds) ----------
export const P = (W, id) => W.players[id];
export const C = (W, id) => W.clubs[id];
export const person = (W, id) => (W.people ? W.people[id] : undefined);
export const squadOf = (W, clubId) => (W.clubs[clubId]?.squad || []).map((id) => W.players[id]).filter(Boolean);
export const isUserClub = (W, clubId) => !!(W.me && W.me.clubId != null && W.me.clubId === clubId);
export const compOf = (W, club) => (club && W.comps ? W.comps[club.compId] : undefined);
export const countryOf = (W, club) => (W.countries ? W.countries[club.country] : undefined);
export const nextId = (W, kind = 'career') => {
  W.career = W.career || {};
  W.career.ids = W.career.ids || {};
  W.career.ids[kind] = (W.career.ids[kind] || 0) + 1;
  return W.career.ids[kind];
};
/** Integer id for a new world entity (players/people). Uses T1's W.nextId counter if present. */
export function newEntityId(W) {
  if (typeof W.seq === 'number' || typeof W.nextId === 'number') { const id = Math.max(W.seq || 0, W.nextId || 0); W.seq = W.nextId = id + 1; return id; }
  W._maxId = W._maxId || Math.max(0, ...Object.keys(W.players).map(Number), ...Object.keys(W.people || {}).map(Number));
  return ++W._maxId;
}
/** Club "level" 0..1 used everywhere: club rep blended with league quality. */
export function clubLevel(W, club) { return clamp((club.rep || 50) / 100, 0, 1); }
/** True when the club is run by the human (autopilot in tests makes the user's club behave like AI). */
export const isHuman = (W, clubId) => !!(W.me && W.me.clubId != null && W.me.clubId === clubId && !(W.career && W.career.autopilot));

/** Set a player's transfer/loan listing; mirrored into p.ext.career for T1's selectors (searchPlayers status filter). */
export function setListed(p, v) {
  p.listed = v || null;
  p.ext = p.ext || {};
  p.ext.career = Object.assign(p.ext.career || {}, { listed: !!(v && v.transfer), loanListed: !!(v && v.loan) });
  return p.listed;
}

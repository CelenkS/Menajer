// Menajer 26 — career balance tables and economic scales (T4).
// Every number that shapes balance lives here so it can be tuned and tested in one place.
import { clamp, avg } from './util.js';

/** Transfer windows per country (month-day). Countries without an entry use DEFAULT. */
export const WINDOWS = {
  DEFAULT: [{ id: 'summer', open: '07-01', close: '08-31' }, { id: 'winter', open: '01-02', close: '01-31' }],
  TR: [{ id: 'summer', open: '07-01', close: '09-05' }, { id: 'winter', open: '01-05', close: '02-05' }],
};

/** Squad registration rules (fictional, per country). `foreignMax` counts non-nationals in the senior squad. */
export const RULES = {
  DEFAULT: { squadMax: 28, squadMin: 20, foreignMax: null, loanInMax: 6, u21LoanInMax: 4 },
  TR: { squadMax: 28, squadMin: 20, foreignMax: 14, loanInMax: 6, u21LoanInMax: 4 },
  RU: { squadMax: 28, squadMin: 20, foreignMax: 10, loanInMax: 6, u21LoanInMax: 4 },
};
export function rulesFor(W, countryCode) {
  const c = W.countries && W.countries[countryCode];
  const r = Object.assign({}, RULES.DEFAULT, RULES[countryCode] || {});
  if (c && c.rules) { // T1 shape {maxForeign, minHomegrown, squadMax}
    if (c.rules.squadMax) r.squadMax = c.rules.squadMax;
    if ('maxForeign' in c.rules) r.foreignMax = c.rules.maxForeign;
    if (c.rules.minHomegrown != null) r.minHomegrown = c.rules.minHomegrown;
  }
  return r;
}
export function windowsFor(W, countryCode) {
  const c = W.countries && W.countries[countryCode];
  if (c && c.windows && c.windows.summer) { // T1 shape {summer:['MM-DD','MM-DD'], winter:[...]}
    if (!c.__win) Object.defineProperty(c, '__win', { value: [{ id: 'summer', open: c.windows.summer[0], close: c.windows.summer[1] }, { id: 'winter', open: c.windows.winter[0], close: c.windows.winter[1] }], enumerable: false });
    return c.__win;
  }
  return (c && Array.isArray(c.windows) && c.windows) || WINDOWS[countryCode] || WINDOWS.DEFAULT;
}

/** Default country reputation when the world has none (fictional universe uses W.countries[].rep). */
export const COUNTRY_REP = { EN: 95, ES: 91, DE: 89, IT: 88, FR: 83, PT: 77, NL: 76, BE: 70, TR: 72, RU: 66, BR: 74, AR: 72, SC: 60, GR: 60, AT: 62, CH: 62, US: 64 };
export const countryRep = (W, code) => (W.countries?.[code]?.rep ?? COUNTRY_REP[code] ?? 60);

/** League tier multipliers for money (tier 1 = 1). */
export const TIER_MONEY = [1, 1, 0.2, 0.06, 0.02, 0.01];

/**
 * League wealth index M: Turkey top flight = 1, England top flight ≈ 7.3, Turkey second tier ≈ 0.2.
 * Drives TV money, ticket prices, sponsor deals and (mildly) transfer market prices.
 */
export function leagueWealth(W, countryCode, tier = 1) {
  return Math.pow(2, (countryRep(W, countryCode) - 72) / 8) * (TIER_MONEY[tier] ?? 0.01);
}
export function clubWealth(W, club) {
  const comp = W.comps && W.comps[club.compId];
  return leagueWealth(W, club.country, comp ? comp.tier || 1 : 1);
}
/** Average club rep of a league (cached per call site via W.career.cache). */
export function leagueAvgRep(W, compId) {
  const comp = W.comps && W.comps[compId];
  const ids = comp && comp.teams && comp.teams.length ? comp.teams : Object.keys(W.clubs).filter((k) => W.clubs[k].compId === compId);
  return avg(ids.map((id) => W.clubs[id]).filter(Boolean), (c) => c.rep || 50) || 50;
}

// ---------- player market ----------
/** Value anchor: a 26-year-old with ca 130 on a long contract ≈ 10M €. Value doubles every 9 ca points. */
/** T1 scale (world/valuation.js): €10M ≈ CA 150 for a 25-year-old, value doubles every ≈9.35 CA. */
export const VALUE_ANCHOR = { ca: 150, value: 10e6, doubling: 9.35 };
export const AGE_VALUE = (age) => (age <= 27 ? 1 : age === 28 ? 0.9 : age === 29 ? 0.8 : age === 30 ? 0.65 : age === 31 ? 0.5 : age === 32 ? 0.38 : age === 33 ? 0.28 : age === 34 ? 0.2 : 0.12);
export const CONTRACT_VALUE = (yl) => (yl < 0.5 ? 0.45 : yl < 1 ? 0.65 : yl < 2 ? 0.88 : 1);
/** Minimum weekly wage by league wealth. */
export const minWage = (M) => clamp(Math.round(1500 * Math.pow(M, 0.6) / 50) * 50, 150, 20000);

// ---------- squad roles ----------
/** Expected share of starts by squad role (contract `role`). */
export const ROLE_SHARE = { star: 0.85, first: 0.65, rotation: 0.4, backup: 0.15, youth: 0.05 };
export const ROLE_TR = { star: 'Yıldız', first: 'İlk 11', rotation: 'Rotasyon', backup: 'Yedek', youth: 'Genç' };

// ---------- board ----------
/** Chairman patience by country culture (0 impatient .. 1 patient). Fictional default table. */
export const BOARD_PATIENCE = { TR: 0.35, RU: 0.45, IT: 0.45, ES: 0.55, EN: 0.6, DE: 0.65, FR: 0.55, NL: 0.7, PT: 0.5, DEFAULT: 0.55 };
export const patienceOf = (W, club) => {
  const c = W.countries && W.countries[club.country];
  return c && typeof c.cult === 'object' && c.cult.patience != null ? c.cult.patience : BOARD_PATIENCE[club.country] ?? BOARD_PATIENCE.DEFAULT;
};

// ---------- reputation ----------
/** Manager rep labels (0..100). */
export const repText = (r) => (r >= 85 ? 'Dünya çapında' : r >= 70 ? 'Kıtasal' : r >= 55 ? 'Ulusal' : r >= 40 ? 'Bölgesel' : r >= 25 ? 'Yerel' : 'Tanınmıyor');
/** Fictional coaching licence ladder (no real-world tiers). */
export const LICENCES = [
  { k: 'none', n: 'Lisans yok', rep: 0, maxClubRep: 45 },
  { k: 'c', n: 'Antrenör Belgesi C', rep: 3, maxClubRep: 55 },
  { k: 'b', n: 'Antrenör Belgesi B', rep: 7, maxClubRep: 65 },
  { k: 'a', n: 'Antrenör Belgesi A', rep: 12, maxClubRep: 80 },
  { k: 'pro', n: 'Profesyonel Teknik Direktör Belgesi', rep: 20, maxClubRep: 101 },
];

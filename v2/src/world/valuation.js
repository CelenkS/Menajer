/**
 * Ability ↔ market value ↔ wage calibration (T1).
 *
 * Calibrated on the real-teams pack (transfermarkt-datasets CC0 values): log-linear value→CA with age corrections,
 * league value inflation (`valueLevel`, e.g. England 1.35) and league wage levels (`wage`, e.g. Saudi 1.55).
 * Anchors: €200M at 25 → CA≈190 · €1.5M at 26 → CA≈124 · €500k → CA≈109 · €100k → CA≈87.
 * T4 may use these for dynamic valuation (career/transfers.js) so both sides of the market agree.
 * @module world/valuation
 */
import { clamp } from '../core/util.js';

const A = 25.35, B = 31.06;

/** CA implied by a market value in k€ (before age correction). */
export const caFromValueK = vk => A + B * Math.log10(Math.max(5, vk));
/** Market value in k€ implied by an "effective" CA. */
export const valueKFromCA = ca => Math.pow(10, (ca - A) / B);

/**
 * Real data → CA estimate.
 * @param {{vk:number, peakK:number, age:number, mins:number, apps:number, caps:number, valueLevel:number}} r
 */
export function caFromReal(r) {
  let ca = caFromValueK(r.vk / (r.valueLevel || 1));
  if (r.age < 24) ca -= 3.6 * (24 - r.age) * (r.vk > 20000 ? 0.85 : 1);
  if (r.age > 29) {
    const ratio = Math.max(1, (r.peakK || r.vk) / Math.max(1, r.vk));
    ca += Math.min(20, (r.age - 29) * 1.8 + 9 * Math.log10(ratio));
  }
  if (r.mins > 1500) ca += 2; else if (r.mins < 300 && r.age > 21) ca -= 3;
  ca += 2 * Math.log10(1 + (r.caps || 0));
  return clamp(Math.round(ca), 30, 195);
}

/** Expected CA of a typical professional at an age (used for talent estimates). */
export const typicalCA = age => (age < 16 ? 55 : age > 24 ? 118 : 70 + 6 * (age - 16));

/**
 * Potential from CA and age.
 * @param {number} ca @param {number} age @param {import('../core/rng.js').Rng} rng @param {number} [talentBias] -0.5..+0.5 (club youth level, real-data signals)
 */
export function derivePA(ca, age, rng, talentBias = 0) {
  if (age >= 30) return Math.min(200, ca + rng.int(0, 2));
  const talent = clamp((ca - typicalCA(age)) / 30 + 0.5 + talentBias, 0, 1.5);
  let grow = Math.max(0, 27 - age) * (2.2 + 2.5 * talent) * rng.float(0.55, 1.25);
  if (age <= 21 && rng.chance(0.05)) grow *= 1.6; // hidden gem
  if (age >= 27) grow = rng.int(0, 4);
  grow = Math.min(grow, (200 - ca) * 0.88);
  return clamp(Math.round(ca + grow), ca, 200);
}

/**
 * Market value (€) for a player profile.
 * @param {{ca:number, pa:number, age:number, valueLevel?:number, yearsLeft?:number, rep?:number}} x
 */
export function marketValue(x) {
  let eff = x.ca;
  if (x.age < 24) eff += Math.min(Math.max(0, x.pa - x.ca), 3.6 * (24 - x.age)) * 0.9;
  if (x.age > 29) eff -= Math.min(22, (x.age - 29) * 2.4);
  let v = valueKFromCA(eff) * 1000 * (x.valueLevel || 1);
  if (x.yearsLeft != null) v *= x.yearsLeft <= 0 ? 0.35 : x.yearsLeft < 1 ? 0.6 : x.yearsLeft < 2 ? 0.85 : 1;
  return niceValue(v);
}

/** Round a value to transfermarkt-like steps. */
export function niceValue(v) {
  if (v < 50000) return Math.max(10000, Math.round(v / 5000) * 5000);
  if (v < 1e6) return Math.round(v / 25000) * 25000;
  if (v < 1e7) return Math.round(v / 100000) * 100000;
  return Math.round(v / 500000) * 500000;
}

/**
 * Weekly wage (€) from a value basis, league wage level and age.
 * yearly ≈ 15.7 · V^0.748 (England-level), × league wage multiplier.
 * @param {{value:number, peak?:number, age:number, wageMul:number, money:number, role?:string}} x
 */
export function wageFor(x) {
  const basis = Math.max(x.value, (x.peak || 0) * 0.35, 20000);
  let yearly = 15.7 * Math.pow(basis, 0.748) * x.wageMul;
  if (x.age < 21) yearly *= 0.55; else if (x.age < 23) yearly *= 0.8;
  if (x.age >= 31) yearly *= 1.1;
  const floor = (350 + 2600 * x.money) * 52;
  yearly = Math.max(yearly, floor * (x.age < 19 ? 0.35 : 1));
  const w = yearly / 52;
  return w < 2000 ? Math.round(w / 25) * 25 : w < 20000 ? Math.round(w / 100) * 100 : Math.round(w / 1000) * 1000;
}

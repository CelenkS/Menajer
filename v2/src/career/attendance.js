// Menajer 26 — one attendance model for every home match: the live match (crowd density in 2D/3D, stadium sound),
// the result (fixture.att, match report) and the gate receipts (finance.matchday) all read the same numbers.
// Pure and deterministic: the same fixture on the same day always gives the same crowd.
//
// demand = supporters' base × league tier × opponent size × derby × form × fan mood × ticket price × competition/round
//          × month (weather) × a small per-fixture wobble
// attendance = min(demand, usable capacity); usable capacity drops while a stand is closed for building work.
import { clamp, hash } from './util.js';

/** Ticket price policies the user can choose (club.finance.ticketPolicy). m = price multiplier. */
export const TICKET_POLICIES = [
  { v: 'low', l: 'Ucuz', m: 0.75, hint: 'Tribünler dolar, gelir düşer' },
  { v: 'normal', l: 'Normal', m: 1, hint: 'Lig ortalaması' },
  { v: 'high', l: 'Pahalı', m: 1.3, hint: 'Bilet başına gelir artar, seyirci azalır' },
  { v: 'premium', l: 'Çok pahalı', m: 1.6, hint: 'Yalnız dolup taşan stadyumlarda mantıklı' },
];
/** Price multiplier of the club's ticket policy (1 = the finance model's normal price). */
export function ticketMult(club) {
  const p = TICKET_POLICIES.find((x) => x.v === (club && club.finance && club.finance.ticketPolicy));
  return p ? p.m : 1;
}
/** Seats that can be sold today (a closed stand during building work is not). */
export function capacity(club) {
  const st = (club && club.stadium) || {};
  return Math.max(500, (st.seats || 10000) - (st.closed || 0));
}

/** Points per game over the last (up to) five league results in board.form ('G','B','M'). null when unknown. */
function formPpg(club) {
  const fm = String((club && club.board && club.board.form) || '').slice(-5);
  if (!fm.length) return null;
  let p = 0; for (const c of fm) p += c === 'G' ? 3 : c === 'B' ? 1 : 0;
  return p / fm.length;
}

/** How big the occasion is from the competition and the round: 0.6 (early domestic cup round) .. 1.35 (continental final). */
export function occasion(comp, f) {
  if (!comp || comp.kind === 'league') return 1;
  const n = (comp.stages && comp.stages.length) || 1;
  const stIdx = f && f.stage != null ? f.stage : 0;
  const prog = n > 1 ? clamp(stIdx / (n - 1), 0, 1) : 1;           // 0 = first round, 1 = final
  if (comp.kind === 'cup') return 0.62 + 0.5 * prog;                  // early rounds are half empty, the final is full
  if (comp.kind === 'supercup') return 1.05;
  if (comp.kind === 'continental' || comp.kind === 'supercontinental') return 1.12 + 0.23 * prog - ((comp.tier || 1) - 1) * 0.06;
  return 1;
}

/**
 * Attendance and atmosphere of a fixture (pure).
 * @param {any} W world
 * @param {{id:any, home:number, away:number, compId:number, date?:string, stage?:number, neutral?:boolean, venue?:{seats:number}}} f
 * @returns {{att:number, cap:number, seats:number, fill:number, atmo:number, awayFill:number, derby:boolean, sellout:boolean, demand:number,
 *   factors:Object<string,number>}}
 */
export function attendance(W, f) {
  const home = W.clubs[f.home], away = W.clubs[f.away] || {};
  const comp = W.comps && W.comps[f.compId];
  const neutral = !!(f.neutral && f.venue && f.venue.seats);
  const seats = neutral ? f.venue.seats : (home.stadium && home.stadium.seats) || 10000;
  const cap = neutral ? seats : capacity(home);
  const rep = home.rep || 50, aRep = away.rep || 50;
  const derby = (home.rivals || []).includes(f.away);
  const tier = (W.comps && W.comps[home.compId] && W.comps[home.compId].tier) || 1;

  // supporters: the club's typical crowd; a base already pressed against the old capacity hides more demand
  // fans.base is the crowd on a good day; an ordinary one draws ≈ 82 % of it. A base already pressed against the old
  // capacity hides more demand (what a bigger stadium would draw).
  let base = home.fans && home.fans.base ? home.fans.base * 0.82 : seats * clamp(0.3 + rep / 160, 0.15, 1);
  if (home.fans && home.fans.base && home.fans.base >= seats * 1.02) base *= 1 + rep / 800;
  if (neutral) base = ((home.fans && home.fans.base) || base) * 0.5 + ((away.fans && away.fans.base) || base) * 0.45;
  const F = {
    tier: [1, 1, 0.94, 0.88, 0.84][Math.min(4, tier)] || 0.84,
    opponent: 1 + clamp((aRep - 50) / 260, -0.12, 0.2) + (aRep > rep + 8 ? 0.06 : 0),
    derby: derby ? 1.3 : 1,
    form: (() => { const p = formPpg(home); return p == null ? 1 : clamp(1 + (p - 1.4) * 0.07, 0.9, 1.12); })(),
    mood: clamp(1 + (((home.fans && home.fans.mood) ?? 60) - 60) / 170, 0.7, 1.25),
    price: Math.pow(ticketMult(home), -0.75),
    occasion: occasion(comp, f),
    weather: (() => { const m = +(String(f.date || W.date || '').slice(5, 7)) || 9; return m === 12 || m === 1 || m === 2 ? 0.94 : m === 8 || m === 5 ? 1.03 : 1; })(),
    wobble: 0.95 + ((hash('att', f.id, f.home, f.away) % 1000) / 1000) * 0.1,
  };
  let demand = base; for (const k in F) demand *= F[k];
  demand = Math.round(demand);
  const att = Math.floor(clamp(demand, cap * 0.06, cap) / 10) * 10;
  const fill = clamp(att / Math.max(1, seats), 0, 1);
  const sellout = demand >= cap;
  const ultras = (home.fans && home.fans.ultras) ?? 10;
  const ko = !!(comp && comp.kind !== 'league');
  const atmo = clamp(0.22 + 0.42 * (att / Math.max(1, cap)) + (derby ? 0.15 : 0) + (ultras - 10) / 120 + ((((home.fans && home.fans.mood) ?? 60) - 60) / 320)
    + (ko ? 0.04 + 0.06 * (F.occasion - 1) : 0) + (sellout ? 0.05 : 0) + clamp(Math.log10(Math.max(1000, att)) - 4, -0.6, 0.7) * 0.08, 0.12, 1);
  const awayFill = clamp(0.2 + aRep / 260 + (derby ? 0.25 : 0) - (comp && comp.kind === 'continental' ? 0.08 : 0), 0.08, 1);
  return { att, cap, seats, fill, atmo: Math.round(atmo * 100) / 100, awayFill: Math.round(awayFill * 100) / 100, derby, sellout, demand, factors: F };
}

/** Turkish word for an atmosphere value 0..1 (same scale as the stadium sound). */
export const atmoWord = (a) => (a >= 0.85 ? 'Cehennem gibi' : a >= 0.72 ? 'Ateşli' : a >= 0.58 ? 'Canlı' : a >= 0.45 ? 'Ilımlı' : 'Sessiz');

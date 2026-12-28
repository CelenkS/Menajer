// Menajer 26 — ability / potential stars relative to the viewer's club (FM-style, 0.5 … 5 in half steps) (T4).
//
// Reference level R (CA units) = 0.75 · (club best-XI level − 4) (valuation.teamLevel: best GK + top 10 outfield)
//                               + 0.25 · average best-XI level of the club's league (cached per week).
// Mapping (smooth, saturating at both ends; x = ca − R; continuous at 0, a little gentler below so a squad spreads):
//   x ≥ 0: stars = 3 + 2.0 · tanh(f · x / 15)      x < 0: stars = 3 + 2.5 · tanh(x / 42)
//   f = clamp(10 / sd, 0.85, 1.5): sd = standard deviation of the viewer league's best-XI levels (scaleFor). A flat
//   league (small sd: most virtual and 2nd-tier leagues) gets a tighter upper scale, so its good players read 4–5★;
//   a wide top league (large sd) a looser one, so top clubs do not fill up with 5★. f only stretches the upper side.
//   f = 1 (rounded to half stars): x = 0 → 3★ (a regular starter at the viewer's club), +2 → 3.5★, +6 → 4★, +11 → 4.5★, ≥ +20 → 5★
//   x = −10 → 2.5★, −15 → 2★, −25 → 1.5★, −40 → 1★, ≤ −70 → 0.5★ (far below)
// The same player therefore shows more stars to a weaker club.
//
// Fog (the USER's knowledge, scouting.knowledge): ability comes from scouting.caRange; potential from the scout report
// (if any), else from a stable range around the true PA whose width shrinks with knowledge and the best scout's
// judging potential. Ranges always contain the true value (except a scout report, which is the scout's own opinion).
// Potential is never shown below ability. Own players (and kn ≥ 0.999) are exact.
import { clamp, noise } from './util.js';
import { teamLevel, caOf, paOf } from './valuation.js';
import { knowledge, caRange, POT_KN, getReport } from './scouting.js';
import { staffOf } from './staff.js';

export const STAR_UP = 15, STAR_DOWN = 42, STAR_SHIFT = 4;
/** Raw (unrounded) stars for a CA against a reference level. */
export const rawStars = (ca, R, f = 1) => { const x = ca - R; return x >= 0 ? 3 + 2 * Math.tanh((x * f) / STAR_UP) : 3 + 2.5 * Math.tanh(x / STAR_DOWN); }; // f stretches only the upper side (keeps the order across viewers below the anchor)
const half = (x) => clamp(Math.round(x * 2) / 2, 0.5, 5);

const LG = new WeakMap();
/** Best-XI level statistics of a league {mean, sd} (cached per week per world). */
function leagueStats(W, compId) {
  const wk = Math.floor(Date.parse(W.date + 'T12:00:00Z') / 6048e5);
  let c = LG.get(W); if (!c || c.wk !== wk) { c = { wk, m: new Map() }; LG.set(W, c); }
  if (c.m.has(compId)) return c.m.get(compId);
  const comp = W.comps && W.comps[compId];
  const ids = comp && comp.teams && comp.teams.length ? comp.teams : Object.values(W.clubs).filter((x) => x.compId === compId).map((x) => x.id);
  const L = []; for (const id of ids) if (W.clubs[id]) L.push(teamLevel(W, id));
  let v = null;
  if (L.length) { const m = L.reduce((a, b) => a + b, 0) / L.length; v = { mean: m, sd: Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / L.length) }; }
  c.m.set(compId, v); return v;
}
function leagueLevel(W, compId) { const st = leagueStats(W, compId); return st ? st.mean : null; }
/**
 * Scale factor for a viewer: flatter leagues (small spread of best-XI levels) get a tighter scale, so a lower league's
 * good players still read as clearly good. f = clamp(SD_REF / league sd, 0.85, 1.5); SD_REF = 10 (the median league).
 */
export const SD_REF = 10;
export function scaleFor(W, viewerClubId) {
  const club = viewerClubId != null ? W.clubs[viewerClubId] : null;
  const st = club && club.compId != null ? leagueStats(W, club.compId) : null;
  if (!st || !(st.sd > 0)) return 1;
  return clamp(SD_REF / st.sd, 0.85, 1.5);
}
/** Reference level (CA) of a viewer club. Without a club: the user's country's top league average (or 120). */
export function refLevel(W, viewerClubId) {
  const club = viewerClubId != null ? W.clubs[viewerClubId] : null;
  if (!club) {
    const code = (W.me && W.people && W.people[W.me.personId] && W.people[W.me.personId].nat) || 'TR';
    const top = Object.values(W.comps || {}).filter((c) => c.kind === 'league' && c.country === code).sort((a, b) => a.tier - b.tier)[0];
    return (top && leagueLevel(W, top.id)) || 120;
  }
  // the 3★ point is a regular starter: a little under the best-XI average (the XI's weaker half are regulars too)
  const xi = teamLevel(W, club.id) - STAR_SHIFT;
  const lg = club.compId != null ? leagueLevel(W, club.compId) : null;
  return lg == null ? xi : xi * 0.75 + lg * 0.25;
}

/** Best judging-potential of the user's scouts (1..20; 6 with none). */
function scoutJP(W) {
  if (!W.me || W.me.clubId == null) return 6;
  let jp = 6; for (const s of staffOf(W, W.me.clubId, 'scout')) jp = Math.max(jp, (s.sat && s.sat.judgingPotential) || 1);
  return jp;
}

function oneStar(W, p, R, jp, f = 1) {
  const own = W.me && W.me.clubId != null && p.clubId === W.me.clubId;
  const kn = own ? 1 : knowledge(W, p.id);
  const ca = caOf(p), pa = paOf(p);
  // ability
  let aLo, aHi;
  if (kn >= 0.999) { aLo = aHi = ca; } else { const r = caRange(W, p.id, kn); aLo = r[0]; aHi = r[1]; }
  // potential (CA units)
  let pLo, pHi, src = 'fog';
  const rep = own ? null : getReport(W, p.id);
  if (kn >= 0.999) { pLo = pHi = pa; src = 'known'; }
  else if (rep && rep.paEst) { pLo = rep.paEst[0]; pHi = rep.paEst[1]; src = 'report'; }
  else {
    // wider than ability: potential is the hardest thing to judge (narrows with knowledge and the scouts' eye)
    const w = Math.max(4, Math.round((1 - kn) * 70 * (1.3 - jp / 33) + (kn >= POT_KN ? 0 : 6)));
    const off = Math.floor(noise(p.id, 'paStar') * (w + 1));
    pLo = pa - off; pHi = pa - off + w;
  }
  const A = [half(rawStars(aLo, R, f)), half(rawStars(aHi, R, f))];
  const P = [half(rawStars(Math.max(pLo, aLo), R, f)), half(rawStars(Math.max(pHi, aHi), R, f))];
  const mid = (lo, hi) => half((lo + hi) / 2);
  const ability = A[0] === A[1] ? A[0] : mid(A[0], A[1]);
  let potential = P[0] === P[1] ? P[0] : mid(P[0], P[1]);
  if (potential < ability) potential = ability;
  return {
    ability, abilityRange: A[0] === A[1] ? null : A,
    potential, potentialRange: P[0] === P[1] ? null : [Math.max(P[0], A[0]), Math.max(P[1], A[1])],
    kn: Math.round(kn * 100) / 100, src,
  };
}

/**
 * Stars for one player as seen by a viewer club (default: the user's club).
 * @returns {{ability:number, abilityRange:[number,number]|null, potential:number, potentialRange:[number,number]|null, kn:number, src:'known'|'report'|'fog'}|null}
 */
export function starsFor(W, playerId, viewerClubId = W.me ? W.me.clubId : null) {
  const p = W.players[playerId]; if (!p) return null;
  return oneStar(W, p, refLevel(W, viewerClubId), scoutJP(W), scaleFor(W, viewerClubId));
}
/**
 * Stars for a player in one role, on the SAME scale as his ability stars: in his best natural role it equals his ability,
 * elsewhere it drops by the CA his role rating loses there (role rating is on the attribute-mean scale: 1 point = 15 CA).
 * @param {number} rr role rating (0..20) in that role  @param {number} best his best role rating
 */
export function roleStarsFor(W, playerId, rr, best, viewerClubId = W.me ? W.me.clubId : null) {
  const p = W.players[playerId]; if (!p || !Number.isFinite(rr)) return null;
  const s = starsFor(W, playerId, viewerClubId); if (!s) return null;
  const R = refLevel(W, viewerClubId), f = scaleFor(W, viewerClubId), ca = caOf(p);
  const d = Math.min(0, rr - (best || rr)) * 15;
  return half(s.ability + rawStars(ca + d, R, f) - rawStars(ca, R, f));
}
/** Batch version for lists: one reference level and scout lookup for all rows. → {id: stars} */
export function starsMany(W, ids, viewerClubId = W.me ? W.me.clubId : null) {
  const R = refLevel(W, viewerClubId), jp = scoutJP(W), f = scaleFor(W, viewerClubId); const out = {};
  for (const id of ids) { const p = W.players[id]; if (p) out[id] = oneStar(W, p, R, jp, f); }
  return out;
}

// Fast match model for AI-vs-AI fixtures: same inputs as createMatch, ~0.05 ms per match.
// Calibrated against the full engine (tests/match-fast-fit.mjs). Shares the strength model:
// unit ratings (attack, midfield, defence, keeper) with the engine's team-gap compression.
import { makeRng, clamp } from './geom.js';
import { adaptTeam } from './adapt.js';
import { teamParams } from './tactics.js';

/** Calibration constants (fitted against the full engine; see t2-notes.md). */
export const FAST = {
  base: 1.50,      // goals-equivalent rate per team at equal strength, neutral venue (refitted on 300 T1-world engine matches, round 2)
  home: 0.30,      // log-rate home advantage per unit crowd (engine home/away ratio, round 2)
  kAtt: 4.8,       // attack vs defence (normalized attribute units); regression slope 3.7 corrected for attenuation
  kMid: 2.9,       // midfield control (0.6 × kAtt)
  kGk: 2.4,        // keeper quality (0.5 × kAtt)
  tcmp: 0.55,      // team-gap compression
  xgPerShot: 0.105,
  disp: 0.12,      // day-form noise (log sd)
};

const G = { ST: 1, W: 1, AM: 1, WM: 0.6, CM: 0.4, WB: 0.3, FB: 0.2, DM: 0.15, CB: 0.05, GK: 0 };
const avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);

/** Unit ratings (0..1) of an adapted team. */
export function unitRatings(A) {
  const xi = A.xi; const slots = A.tactics.slots; const n = (p, k) => p.n[k];
  const att = [], mid = [], def = []; let gk = 0.5;
  xi.forEach((p, i) => {
    const g = groupOf(A.tactics.formation, i);
    if (g === 'GK') { gk = 0.45 * n(p, 'ref') + 0.2 * n(p, 'han') + 0.15 * n(p, 'one') + 0.1 * n(p, 'pos') + 0.1 * n(p, 'cmd'); return; }
    const a = 0.25 * n(p, 'fin') + 0.15 * n(p, 'otb') + 0.12 * n(p, 'cmp') + 0.12 * n(p, 'dri') + 0.1 * n(p, 'pac') + 0.1 * n(p, 'fir') + 0.08 * n(p, 'pas') + 0.08 * n(p, 'tec');
    const md = 0.22 * n(p, 'pas') + 0.15 * n(p, 'dec') + 0.14 * n(p, 'fir') + 0.13 * n(p, 'tec') + 0.12 * n(p, 'vis') + 0.1 * n(p, 'cmp') + 0.08 * n(p, 'wor') + 0.06 * n(p, 'sta');
    const df = 0.2 * n(p, 'tck') + 0.18 * n(p, 'mar') + 0.18 * n(p, 'pos') + 0.12 * n(p, 'ant') + 0.12 * n(p, 'hea') + 0.1 * n(p, 'str') + 0.1 * n(p, 'pac');
    const w = G[g] ?? 0.4;
    att.push([a, w]); mid.push([md, g === 'CM' || g === 'DM' || g === 'AM' ? 1 : 0.35]); def.push([df, 1 - w]);
  });
  const wavg = (arr) => { let s = 0, ws = 0; for (const [v, w] of arr) { s += v * w; ws += w; } return ws ? s / ws : 0.5; };
  void slots; void avg;
  return { att: wavg(att), mid: wavg(mid), def: wavg(def), gk };
}

import { FORMATIONS } from './roles.js';
function groupOf(f, i) { return FORMATIONS[f][i]?.g || 'CM'; }

/** Tactic modifiers (log xG for / against), from the measured instruction-effects table. */
export function tacticMods(t, opp) {
  const P = teamParams(t), O = teamParams(opp);
  let f = 0, a = 0, poss = 0;
  f += 0.1 * P.m; a += 0.09 * P.m;                 // mentality: more for, more against
  f += 0.03 * (t.tempo - 2); a += 0.02 * (t.tempo - 2);
  poss += -4 * (t.direct - 2) + 3 * (t.press - 2) + 2 * (t.engage - 2) - 3 * (t.tempo - 2);
  a += 0.04 * (t.line - 2) * (opp.direct - 2 + 0.5);  // high line vs direct opponents
  f += 0.03 * (t.press - 2) * (1 - 0.5 * (opp.playOut ? 1 : 0));
  void O;
  return { f, a, poss };
}

/**
 * Quick result.
 * @param {any} home team input (same as createMatch)
 * @param {any} away
 * @param {{seed?:any, neutral?:boolean, attendance?:number, tactics?:{home?:any,away?:any}, comp?:any, detail?:boolean}} [o]
 */
export function quickResult(home, away, o = {}) {
  const r = makeRng(o.seed ?? 1);
  const A = prep(home, o.tactics?.home), B = prep(away, o.tactics?.away);
  const ua = A._u, ub = B._u;
  const c = FAST.tcmp;
  const crowd = o.neutral ? 0 : clamp(0.45 + 0.55 * Math.min(1, (o.attendance ?? 20000) / 30000), 0, 1);
  const ma = tacticMods(A.tactics, B.tactics), mb = tacticMods(B.tactics, A.tactics);
  const form = () => r.gauss() * FAST.disp;
  const la = Math.log(FAST.base) + FAST.home * crowd + c * (FAST.kAtt * (ua.att - ub.def) + FAST.kMid * (ua.mid - ub.mid) - FAST.kGk * (ub.gk - 0.6)) + ma.f + mb.a + form();
  const lb = Math.log(FAST.base) + c * (FAST.kAtt * (ub.att - ua.def) + FAST.kMid * (ub.mid - ua.mid) - FAST.kGk * (ua.gk - 0.6)) + mb.f + ma.a + form();
  const xa = Math.exp(la), xb = Math.exp(lb);
  // simulate chances: Poisson shots with skewed xG per shot (gives realistic 0-0 / blowout rates)
  const res = { hg: 0, ag: 0, xg: [0, 0], shots: [0, 0], sot: [0, 0], goals: [], cards: [], injuries: [] };
  for (const [side, xg, T] of [[0, xa, A], [1, xb, B]]) {
    const nShots = poisson(r, xg / FAST.xgPerShot);
    for (let i = 0; i < nShots; i++) {
      const q = FAST.xgPerShot * xg / Math.max(0.1, nShots * FAST.xgPerShot) * Math.exp(r.gauss() * 0.9 - 0.4);
      const pq = clamp(q, 0.01, 0.85);
      res.xg[side] += pq; res.shots[side]++;
      const goal = r() < pq; if (goal || r() < 0.3) res.sot[side]++;
      if (goal) { res[side ? 'ag' : 'hg']++; res.goals.push({ side, by: pickScorer(r, T), min: 1 + Math.floor(r() * 93) }); }
    }
  }
  res.goals.sort((x, y) => x.min - y.min);
  for (const g of res.goals) g.assist = r() < 0.72 ? pickAssist(r, g.side ? B : A, g.by) : null;
  // cards & injuries at engine-calibrated rates
  for (const [side, T] of [[0, A], [1, B]]) {
    const ny = poisson(r, 1.85 * (T.tactics.tackle === 3 ? 1.25 : T.tactics.tackle === 1 ? 0.75 : 1));
    for (let i = 0; i < ny; i++) res.cards.push({ side, by: T.xi[1 + Math.floor(r() * 10)].id, color: 'Y', min: 1 + Math.floor(r() * 90) });
    if (r() < 0.07) res.cards.push({ side, by: T.xi[1 + Math.floor(r() * 10)].id, color: 'R', min: 20 + Math.floor(r() * 70) });
    if (r() < 0.28) { const p = T.xi[Math.floor(r() * 11)]; res.injuries.push({ side, pid: p.id, type: 'Kas zorlanması', days: 3 + Math.floor(r() * 25), severity: r() < 0.55 ? 'off' : 'knock' }); }
  }
  res.score = [res.hg, res.ag];
  res.xg = res.xg.map((v) => +v.toFixed(2));
  res.poss = Math.round(clamp(50 + 60 * (ua.mid - ub.mid) * c * 2 + ma.poss - mb.poss + r.gauss() * 4, 25, 75));
  res.winner = res.hg > res.ag ? 0 : res.ag > res.hg ? 1 : null;
  // knockout ties: extra time + penalties
  const ko = o.comp?.ko; const agg = o.comp?.agg || [0, 0];
  if (ko && res.hg + agg[0] === res.ag + agg[1]) {
    res.et = true;
    const eh = poisson(r, xa * 0.3), ea = poisson(r, xb * 0.3); res.hg += eh; res.ag += ea; res.score = [res.hg, res.ag];
    if (res.hg + agg[0] === res.ag + agg[1]) { let a = 0, b = 0; for (let i = 0; i < 5; i++) { a += r() < 0.76 ? 1 : 0; b += r() < 0.76 ? 1 : 0; } while (a === b) { a += r() < 0.76 ? 1 : 0; b += r() < 0.76 ? 1 : 0; } res.pens = [a, b]; res.winner = a > b ? 0 : 1; }
    else res.winner = res.hg + agg[0] > res.ag + agg[1] ? 0 : 1;
  } else if (o.comp?.agg) res.winner = res.hg + agg[0] > res.ag + agg[1] ? 0 : res.ag + agg[1] > res.hg + agg[0] ? 1 : null;
  res.done = true; res.fast = true;
  return res;
}

const CACHE = new WeakMap();
/** Adapt + rate a team once (cached per input object and tactics object). */
export function prep(team, tac) {
  let c = CACHE.get(team);
  if (c && c.tac === tac) return c.A;
  const A = team.xi && team.tactics?.slots && team.xi[0]?.n ? team : adaptTeam(team, tac);
  A._u = unitRatings(A); CACHE.set(team, { tac, A });
  return A;
}

function poisson(r, l) { if (l <= 0) return 0; const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= r(); } while (p > L && k < 60); return k - 1; }
function pickScorer(r, T) {
  const w = T.xi.map((p, i) => { const g = groupOf(T.tactics.formation, i); return ({ ST: 6, W: 3, AM: 3, WM: 1.6, CM: 1.2, DM: 0.5, CB: 0.6, FB: 0.4, WB: 0.5, GK: 0 }[g] ?? 1) * (0.4 + p.n.fin); });
  return T.xi[r.wpick(w)].id;
}
function pickAssist(r, T, by) {
  const w = T.xi.map((p, i) => (p.id === by ? 0 : ({ ST: 2, W: 3, AM: 3, WM: 2.4, CM: 1.8, DM: 0.8, CB: 0.4, FB: 1.3, WB: 1.6, GK: 0.05 }[groupOf(T.tactics.formation, i)] ?? 1) * (0.4 + p.n.pas)));
  return T.xi[r.wpick(w)].id;
}

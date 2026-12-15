/**
 * Continental competitions (T1): Avrupa Şampiyonlar Kupası (ASK), Avrupa Kupası (AK), Avrupa Federasyon Kupası (AFK)
 * and Avrupa Süper Kupası (ESC).
 *
 * Format (modern, 36-team league phase):
 *   - Slots by 5-year country rank (see SLOTS). Cup winners take an AK place; if already qualified, the place passes down the table.
 *   - One two-legged qualifying play-off round (late August) for the lowest-ranked entrants of each competition.
 *     ASK qualifying losers drop into the AK league phase, AK losers into the AFK league phase.
 *   - League phase: ASK/AK 4 pots × 9, two opponents from each pot (one home, one away) = 8 matches;
 *     AFK 6 pots × 6, one opponent from each pot = 6 matches. No same-country opponents, max two from one country.
 *     Matchdays come from an edge colouring of the draw graph (Kempe-chain repair, redraw on failure;
 *     relaxed rules and then a round-robin fallback, so the draw never fails).
 *   - 1–8 → last 16; 9–24 → knockout play-off (9 v 24 … 16 v 17, seeded side at home in the 2nd leg);
 *     fixed bracket to a single-match neutral final. ESC: last season's ASK winner v AK winner.
 * @module season/continental
 */
import { createCompetition, createStage } from '../world/schema.js';
import { nextId } from '../core/ids.js';
import { addDays } from '../core/time.js';
import { addTie, settleStage, loserOf } from './ko.js';
import { initTable, sortTable, markZones } from './tables.js';
import { createFixture } from '../world/schema.js';
import { fxChanged } from './fixtures.js';
import { clubCoeff, entered, lpBonus, addClubPts } from './coefficients.js';

export const CONT = {
  ASK: { name: 'Avrupa Şampiyonlar Kupası', short: 'ASK', look: { bg: '#0B1F4B', fg: '#FFFFFF', accent: '#C9D6FF' }, pots: 4, perPot: 2, lpMatches: 8, poTies: 4,
    prize: { participation: 18600000, perWin: 2100000, perDraw: 700000, perRound: { KPO: 1000000, R16: 11000000, QF: 12500000, SF: 15000000, F: 18500000 }, winner: 6500000 } },
  AK: { name: 'Avrupa Kupası', short: 'AK', look: { bg: '#3A1A00', fg: '#FFFFFF', accent: '#FF8A00' }, pots: 4, perPot: 2, lpMatches: 8, poTies: 3,
    prize: { participation: 4300000, perWin: 450000, perDraw: 150000, perRound: { KPO: 300000, R16: 1750000, QF: 2700000, SF: 4600000, F: 7000000 }, winner: 6000000 } },
  AFK: { name: 'Avrupa Federasyon Kupası', short: 'AFK', look: { bg: '#00382B', fg: '#FFFFFF', accent: '#2EE6A6' }, pots: 6, perPot: 1, lpMatches: 6, poTies: 7,
    prize: { participation: 3200000, perWin: 400000, perDraw: 133000, perRound: { KPO: 200000, R16: 800000, QF: 1300000, SF: 2500000, F: 4000000 }, winner: 3000000 } },
  ESC: { name: 'Avrupa Süper Kupası', short: 'ASüK', look: { bg: '#1B1B1B', fg: '#FFFFFF', accent: '#E5C55A' }, prize: { participation: 4000000, winner: 1000000 } }
};

/** Slots per country rank: list of [comp, kind, pos] where kind 'L' = league position, 'C' = cup winner. */
export function slotsForRank(r) {
  const L = (c, ...ps) => ps.map(p => [c, 'L', p]);
  if (r <= 4) return [...L('ASK', 1, 2, 3, 4), ['AK', 'C', 0], ...L('AK', 5), ...L('AFK', 6)];
  if (r === 5) return [...L('ASK', 1, 2, 3), ['AK', 'C', 0], ...L('AK', 4), ...L('AFK', 5)];
  if (r === 6) return [...L('ASK', 1, 2), ['AK', 'C', 0], ...L('AK', 3), ...L('AFK', 4)];
  if (r <= 8) return [...L('ASK', 1, 2), ['AK', 'C', 0], ...L('AK', 3), ...L('AFK', 4, 5)];
  if (r <= 12) return [...L('ASK', 1), ['AK', 'C', 0], ...L('AK', 2), ...L('AFK', 3, 4)];
  return [...L('ASK', 1), ['AK', 'C', 0], ...L('AFK', 2, 3)];
}

/** Create the four continental competitions (once). */
export function createContinental(W) {
  for (const key of ['ASK', 'AK', 'AFK', 'ESC']) {
    const d = CONT[key];
    const comp = createCompetition({ id: nextId(W), key, name: d.name, short: d.short, kind: 'continental', country: null, tier: key === 'ASK' ? 1 : key === 'AK' ? 2 : key === 'AFK' ? 3 : 0,
      look: d.look, prize: d.prize, format: key === 'ESC' ? { single: true } : { size: 36, matches: d.lpMatches, pots: d.pots } });
    W.comps[comp.id] = comp;
  }
}
export const contComp = (W, key) => Object.values(W.comps).find(c => c.key === key && c.kind === 'continental');

/** Who qualifies for next season from `prev` = {league:{country: [clubIds by final pos]}, cup:{country: clubId}}. */
export function allocate(W, prev) {
  const out = { ASK: [], AK: [], AFK: [] };
  const ranked = Object.entries(W.coeff.countries).sort((a, b) => a[1].rank - b[1].rank);
  for (const [code, cc] of ranked) {
    const order = (prev.league[code] || []).filter(id => W.clubs[id] && !W.clubs[id].bTeam);
    if (!order.length) continue;
    const taken = new Set();
    let slot = 0;
    for (const [comp, kind, pos] of slotsForRank(cc.rank)) {
      let pick = null;
      if (kind === 'C') { const cw = prev.cup[code]; if (cw != null && W.clubs[cw] && !W.clubs[cw].bTeam && !taken.has(cw)) pick = cw; }
      // cup place passes to the best-placed team not yet qualified; league places to the next free position
      if (pick == null) pick = order.slice(kind === 'C' ? 0 : pos - 1).find(id => !taken.has(id)) ?? null;
      if (pick == null) continue;
      taken.add(pick);
      out[comp].push({ club: pick, rank: cc.rank, slot: slot++ });
    }
  }
  // title holders: ASK holder is guaranteed an ASK league-phase place, AK holder an ASK place too
  for (const [hk, target] of [['ask', 'ASK'], ['ak', 'ASK']]) {
    const h = prev[hk]; if (h == null || !W.clubs[h] || W.clubs[h].country && !W.coeff.countries[W.clubs[h].country]) continue;
    for (const k of ['ASK', 'AK', 'AFK']) { const i = out[k].findIndex(e => e.club === h); if (i >= 0) out[k].splice(i, 1); }
    out[target].unshift({ club: h, rank: 0, slot: -1, holder: true });
  }
  return out;
}

/** New season: reset comps, qualifying draws, ESC fixture. */
export function startContinental(W, Y, prev, rng) {
  const cal = W.cal, alloc = allocate(W, prev);
  // exact entrant counts: N = 36 − drop-ins + qualifying ties (ASK 40, AK 35, AFK 40); excess flows down, shortfalls pull up
  const NEED = { ASK: 36 + CONT.ASK.poTies, AK: 36 - CONT.ASK.poTies + CONT.AK.poTies, AFK: 36 - CONT.AK.poTies + CONT.AFK.poTies };
  const lists = { ASK: alloc.ASK.slice(), AK: alloc.AK.slice(), AFK: alloc.AFK.slice() };
  const keys = ['ASK', 'AK', 'AFK'];
  const used = new Set(keys.flatMap(k => lists[k].map(e => e.club)));
  for (let ki = 0; ki < 3; ki++) {
    const k = keys[ki], L = lists[k].sort((a, b) => (b.holder ? 1 : 0) - (a.holder ? 1 : 0) || a.rank - b.rank || a.slot - b.slot);
    while (L.length > NEED[k]) { const e = L.pop(); if (ki < 2) lists[keys[ki + 1]].push(e); }
    while (L.length < NEED[k]) {
      let e = null;
      for (let kj = ki + 1; kj < 3 && !e; kj++) if (lists[keys[kj]].length) e = lists[keys[kj]].shift();
      if (!e) {
        const spare = Object.values(W.clubs).filter(c => W.coeff.countries[c.country] && !c.bTeam && !used.has(c.id) && c.compId != null && W.comps[c.compId].tier === 1)
          .sort((a, b) => b.rep - a.rep)[0];
        if (!spare) break;
        used.add(spare.id); e = { club: spare.id, rank: W.coeff.countries[spare.country].rank, slot: 9 };
      }
      L.push(e);
    }
  }
  for (const key of keys) {
    const comp = contComp(W, key), d = CONT[key], c = cal[key];
    comp.season = Y; comp.winner = null; comp.cur = 0; comp.active = true; comp.table = [];
    const ent = lists[key];
    const nPO = d.poTies * 2;
    const direct = ent.slice(0, Math.max(0, ent.length - nPO)).map(e => e.club);
    const po = ent.slice(direct.length).map(e => e.club);
    comp.teams = ent.map(e => e.club);
    for (const id of comp.teams) entered(W, id);
    comp.ext = { direct, po, drop: [], lpDrawn: false };
    comp.stages = [
      createStage({ key: 'PO', name: 'Play-off turu', type: 'ko', legs: 2, teams: po, dates: c.po }),
      createStage({ key: 'LP', name: 'Lig aşaması', type: 'leaguePhase', legs: 1, dates: c.lp }),
      createStage({ key: 'KPO', name: 'Eleme play-off turu', type: 'ko', legs: 2, dates: c.kpo }),
      createStage({ key: 'R16', name: 'Son 16 turu', type: 'ko', legs: 2, dates: c.r16 }),
      createStage({ key: 'QF', name: 'Çeyrek final', type: 'ko', legs: 2, dates: c.qf }),
      createStage({ key: 'SF', name: 'Yarı final', type: 'ko', legs: 2, dates: c.sf }),
      createStage({ key: 'F', name: 'Final', type: 'ko', legs: 1, dates: [c.final], neutralFinal: true })
    ];
    drawSeededPairs(W, comp, 0, po, rng, c.po);
    if (!po.length) comp.stages[0].done = true;
  }
  // Avrupa Süper Kupası
  const esc = contComp(W, 'ESC');
  esc.season = Y; esc.winner = null; esc.cur = 0;
  let a = prev.ask, b = prev.ak;
  if (a == null || b == null || a === b || !W.clubs[a] || !W.clubs[b]) { esc.active = false; esc.teams = []; esc.stages = []; return; }
  esc.active = true; esc.teams = [a, b];
  esc.stages = [createStage({ key: 'F', name: 'Final', type: 'ko', legs: 1, dates: [cal.superCupContinental], neutralFinal: true, extraTime: false })];
  addTie(W, esc, 0, a, b, { dates: [cal.superCupContinental], neutral: true, rname: 'Final', venue: neutralVenue(W, [a, b], rng) });
}

/** Seeded random pairing avoiding same-country ties (seeded team hosts the 2nd leg). */
function drawSeededPairs(W, comp, stageIdx, teams, rng, dates) {
  if (!teams.length) return;
  const sorted = teams.slice().sort((x, y) => clubCoeff(W, y) - clubCoeff(W, x));
  const half = sorted.length / 2, seeded = sorted.slice(0, half);
  let unseeded = null;
  for (let t = 0; t < 200; t++) {
    const u = rng.shuffle(sorted.slice(half));
    if (u.every((x, i) => W.clubs[x].country !== W.clubs[seeded[i]].country)) { unseeded = u; break; }
  }
  unseeded ||= rng.shuffle(sorted.slice(half));
  seeded.forEach((s, i) => addTie(W, comp, stageIdx, unseeded[i], s, { dates }));
}

function neutralVenue(W, exclude, rng) {
  const big = Object.values(W.clubs).filter(c => c.stadium && c.stadium.seats >= 45000 && !exclude.includes(c.id) && W.coeff.countries[c.country]);
  const c = big.length ? rng.pick(big) : null;
  return c ? { name: c.stadium.name, city: c.city, country: c.country, seats: c.stadium.seats } : null;
}

/** After all qualifying play-offs: league-phase draws for ASK → AK → AFK. */
export function drawLeaguePhases(W, rng) {
  const ask = contComp(W, 'ASK'), ak = contComp(W, 'AK'), afk = contComp(W, 'AFK');
  for (const c of [ask, ak, afk]) settleStage(W, c.stages[0]);
  const winners = c => c.stages[0].ties.map(t => t.winner).filter(x => x != null);
  const losers = c => c.stages[0].ties.filter(t => t.winner != null).map(loserOf);
  const lists = {
    ASK: ask.ext.direct.concat(winners(ask)),
    AK: ak.ext.direct.concat(winners(ak), losers(ask)),
    AFK: afk.ext.direct.concat(winners(afk), losers(ak))
  };
  for (const comp of [ask, ak, afk]) {
    const teams = lists[comp.key];
    for (const id of teams) if (!comp.teams.includes(id)) { comp.teams.push(id); }
    comp.stages[0].done = true; comp.cur = 1;
    const st = comp.stages[1]; st.teams = teams;
    st.table = initTable(teams);
    leaguePhaseDraw(W, comp, teams, rng);
    for (const id of teams) lpBonus(W, comp, id);
    comp.ext.lpDrawn = true;
  }
}

// ------------------------------------------------------------------------------------------------
// League-phase draw
// ------------------------------------------------------------------------------------------------
/** Build the opponent graph: edges [home, away]. Returns null on failure. */
function buildDraw(W, pots, perPot, rng, level = 0) {
  const country = id => W.clubs[id].country;
  const cap = level >= 1 ? 99 : 2;
  const cnt = new Map(); // team → {country: n}
  const opp = new Map();
  const all = pots.flat();
  for (const t of all) { cnt.set(t, {}); opp.set(t, new Set()); }
  // level 0: no same-country opponent, max two from one country; 1: no cap; 2: same country allowed once
  const ok = (a, b) => a !== b && !opp.get(a).has(b) && (country(a) !== country(b) ? (cnt.get(a)[country(b)] || 0) < cap && (cnt.get(b)[country(a)] || 0) < cap
    : level >= 2 && (cnt.get(a)[country(b)] || 0) < 1 && (cnt.get(b)[country(a)] || 0) < 1);
  const add = (edges, a, b) => { edges.push([a, b]); opp.get(a).add(b); opp.get(b).add(a); cnt.get(a)[country(b)] = (cnt.get(a)[country(b)] || 0) + 1; cnt.get(b)[country(a)] = (cnt.get(b)[country(a)] || 0) + 1; };
  const undo = (edges, n) => { while (edges.length > n) { const [a, b] = edges.pop(); opp.get(a).delete(b); opp.get(b).delete(a); cnt.get(a)[country(b)]--; cnt.get(b)[country(a)]--; } };
  const edges = [];
  const P = pots.length;
  // pairs of pots in random order, including (i,i)
  const tasks = [];
  for (let i = 0; i < P; i++) for (let j = i; j < P; j++) tasks.push([i, j]);
  rng.shuffle(tasks);
  // randomised backtracking with a node budget per search (no blind redraws: crowded pots still resolve)
  let budget = 0;
  const spend = () => ++budget <= 4000;
  const bip = (A, B, flip) => { // perfect matching A↔B, edges A→B (or B→A when flip)
    const used = new Set();
    const rec = k => {
      if (k === A.length) return true;
      if (!spend()) return false;
      for (const b of rng.shuffle(B.slice())) {
        if (used.has(b) || !ok(A[k], b)) continue;
        const m = edges.length; add(edges, flip ? b : A[k], flip ? A[k] : b); used.add(b);
        if (rec(k + 1)) return true;
        undo(edges, m); used.delete(b);
      }
      return false;
    };
    return rec(0);
  };
  const within = S => { // perfect matching inside one pot
    const free = new Set(S);
    const rec = () => {
      if (!free.size) return true;
      if (!spend()) return false;
      const a = free.values().next().value; free.delete(a);
      for (const b of rng.shuffle([...free])) {
        if (!ok(a, b)) continue;
        const m = edges.length; add(edges, a, b); free.delete(b);
        if (rec()) return true;
        undo(edges, m); free.add(b);
      }
      free.add(a); return false;
    };
    return rec();
  };
  const cycle = S => { // Hamiltonian cycle inside one pot: two opponents each, one home, one away
    const s = rng.shuffle(S.slice()), path = [s[0]], inPath = new Set(path);
    const rec = () => {
      if (!spend()) return false;
      const last = path[path.length - 1];
      if (path.length === s.length) {
        if (!ok(last, s[0])) return false;
        add(edges, last, s[0]); return true;
      }
      for (const b of rng.shuffle(s.filter(x => !inPath.has(x)))) {
        if (!ok(last, b)) continue;
        const m = edges.length; add(edges, last, b); path.push(b); inPath.add(b);
        if (rec()) return true;
        undo(edges, m); path.pop(); inPath.delete(b);
      }
      return false;
    };
    return s.length >= 3 && rec();
  };
  for (const [i, j] of tasks) {
    let done = false;
    for (let tries = 0; tries < 6 && !done; tries++) {
      const mark = edges.length; budget = 0;
      if (i === j) done = perPot === 2 ? cycle(pots[i]) : within(pots[i]);
      else {
        done = bip(pots[i], pots[j], false);
        if (done && perPot === 2) { budget = 0; done = bip(pots[i], pots[j], true); }
      }
      if (!done) undo(edges, mark);
    }
    if (!done) return null;
  }
  return edges;
}

/** Orient an even-regular undirected edge list so every vertex has equal home/away (Euler circuits). */
function eulerOrient(edges) {
  const adj = new Map();
  edges.forEach(([a, b], i) => { (adj.get(a) || adj.set(a, []).get(a)).push(i); (adj.get(b) || adj.set(b, []).get(b)).push(i); });
  const used = new Array(edges.length).fill(false), out = [];
  for (const start of adj.keys()) {
    const stack = [start], ptr = new Map();
    while (stack.length) {
      const v = stack[stack.length - 1], list = adj.get(v);
      let p = ptr.get(v) || 0;
      while (p < list.length && used[list[p]]) p++;
      ptr.set(v, p);
      if (p === list.length) { stack.pop(); continue; }
      const e = list[p]; used[e] = true;
      const [a, b] = edges[e], w = a === v ? b : a;
      out.push([v, w]); stack.push(w);
    }
  }
  return out;
}

/** Proper edge colouring with K colours (Kempe chains). Returns colour per edge or null. */
export function colourEdges(edges, K, rng) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const at = new Map(); // vertex → array K of edge idx or -1
    const slot = v => at.get(v) || at.set(v, new Array(K).fill(-1)).get(v);
    const col = new Array(edges.length).fill(-1);
    const order = rng.shuffle(edges.map((_, i) => i));
    let fail = false;
    for (const e of order) {
      const [u, v] = edges[e], su = slot(u), sv = slot(v);
      let c = -1;
      for (let k = 0; k < K; k++) if (su[k] < 0 && sv[k] < 0) { c = k; break; }
      if (c < 0) {
        const freeU = [], freeV = [];
        for (let k = 0; k < K; k++) { if (su[k] < 0) freeU.push(k); if (sv[k] < 0) freeV.push(k); }
        let fixed = false;
        for (const a of freeU) {
          for (const b of freeV) {
            // Kempe chain from v alternating a, b
            const path = []; let x = v, cur = a, reachedU = false;
            while (true) {
              const ed = slot(x)[cur]; if (ed < 0) break;
              path.push(ed);
              const [p, q] = edges[ed]; x = p === x ? q : p;
              if (x === u) { reachedU = true; break; }
              cur = cur === a ? b : a;
              if (path.length > edges.length) { reachedU = true; break; }
            }
            if (reachedU) continue;
            // flip colours along the path
            for (const ed of path) { const [p, q] = edges[ed]; const old = col[ed]; slot(p)[old] = -1; slot(q)[old] = -1; }
            for (const ed of path) { const [p, q] = edges[ed]; const nw = col[ed] === a ? b : a; col[ed] = nw; slot(p)[nw] = ed; slot(q)[nw] = ed; }
            if (su[a] < 0 && sv[a] < 0) { c = a; fixed = true; break; }
          }
          if (fixed) break;
        }
        if (c < 0) { fail = true; break; }
      }
      col[e] = c; su[c] = e; sv[c] = e;
    }
    if (!fail) return col;
  }
  return null;
}

/**
 * Last-resort draw that always succeeds: a circle-method round robin (1-factorisation of K_n) on a shuffled
 * order; K of its n−1 rounds become the matchdays. Several shuffles are scored (same-country meetings weigh
 * most, then >2 opponents from one country, then missing pot spread) and the best one is kept.
 * Home/away is balanced with Euler orientation. Odd n gets a bye (that team plays one match fewer).
 * @returns {{edges: Array<[number, number]>, colours: number[]}}
 */
export function fallbackDraw(W, teams, K, rng, potOf = () => 0) {
  const BYE = -1, country = id => id === BYE ? '~bye' : W.clubs[id]?.country;
  let best = null;
  for (let t = 0; t < 40; t++) {
    const ids = rng.shuffle(teams.slice()); if (ids.length % 2) ids.push(BYE);
    const n = ids.length, rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        const a = i === 0 ? ids[0] : ids[1 + (r + i - 1) % (n - 1)], b = ids[1 + (r + n - 2 - i) % (n - 1)];
        pairs.push([a ?? BYE, b ?? BYE]);
      }
      rounds.push(pairs);
    }
    // greedy round choice: lowest penalty given the rounds already taken
    const cnt = new Map(teams.concat(BYE).map(id => [id, {}])), pots = new Map(teams.concat(BYE).map(id => [id, {}]));
    const pen = pairs => pairs.reduce((s, [a, b]) => s + (country(a) === country(b) ? 100 : 0)
      + ((cnt.get(a)[country(b)] || 0) >= 2 ? 5 : 0) + ((cnt.get(b)[country(a)] || 0) >= 2 ? 5 : 0)
      + (pots.get(a)[potOf(b)] || 0) + (pots.get(b)[potOf(a)] || 0), 0);
    const left = rng.shuffle(rounds.slice()), chosen = []; let score = 0;
    for (let k = 0; k < Math.min(K, left.length); k++) {
      let bi = 0, bp = Infinity;
      left.forEach((pairs, i) => { const p = pen(pairs); if (p < bp) { bp = p; bi = i; } });
      const pairs = left.splice(bi, 1)[0]; score += bp; chosen.push(pairs);
      for (const [a, b] of pairs) {
        cnt.get(a)[country(b)] = (cnt.get(a)[country(b)] || 0) + 1; cnt.get(b)[country(a)] = (cnt.get(b)[country(a)] || 0) + 1;
        pots.get(a)[potOf(b)] = (pots.get(a)[potOf(b)] || 0) + 1; pots.get(b)[potOf(a)] = (pots.get(b)[potOf(a)] || 0) + 1;
      }
    }
    if (!best || score < best.score) best = { score, chosen };
    if (score === 0) break;
  }
  const colourOf = new Map(), und = [];
  best.chosen.forEach((pairs, r) => pairs.forEach(([a, b]) => { colourOf.set(a < b ? a + ':' + b : b + ':' + a, r); und.push([a, b]); }));
  // the bye vertex keeps every degree even, so Euler orientation balances home and away exactly
  const edges = eulerOrient(und).filter(([a, b]) => a !== BYE && b !== BYE);
  return { edges, colours: edges.map(([a, b]) => colourOf.get(a < b ? a + ':' + b : b + ':' + a)) };
}

/**
 * League-phase draw. Never throws: strict rules first (80 redraws), then the country cap is dropped,
 * then one same-country opponent is allowed, and finally {@link fallbackDraw} builds a valid schedule.
 * `st.meta.relaxed` records which level was needed (0 = strict).
 */
export function leaguePhaseDraw(W, comp, teams, rng) {
  const d = CONT[comp.key], st = comp.stages[1];
  const holderFirst = teams.slice().sort((a, b) => clubCoeff(W, b) - clubCoeff(W, a));
  const P = d.pots, size = teams.length / P;
  const pots = []; for (let i = 0; i < P; i++) pots.push(holderFirst.slice(Math.round(i * size), Math.round((i + 1) * size)));
  let edges = null, colours = null, level = 0;
  if (Number.isInteger(size)) {
    for (const [lv, tries] of [[0, 80], [1, 30], [2, 30]]) {
      for (let attempt = 0; attempt < tries && !colours; attempt++) {
        edges = buildDraw(W, pots, d.perPot, rng, lv);
        if (!edges) continue;
        if (d.perPot === 1) edges = eulerOrient(edges);
        colours = colourEdges(edges, d.lpMatches, rng);
      }
      if (colours) { level = lv; break; }
    }
  }
  if (!colours) {
    const potIx = new Map(); pots.forEach((p, i) => p.forEach(id => potIx.set(id, i)));
    ({ edges, colours } = fallbackDraw(W, teams, d.lpMatches, rng, id => potIx.get(id)));
    level = 3;
  }
  st.meta = { pots, relaxed: level };
  edges.forEach(([h, a], i) => {
    const r = colours[i];
    const f = createFixture({ id: nextId(W), compId: comp.id, season: comp.season, stage: 1, round: r + 1, rname: `Lig aşaması ${r + 1}. maç`, date: st.dates[r], home: h, away: a });
    W.fixtures[f.id] = f; fxChanged(W);
  });
}

/** Called after results: progress continental comps when stages finish. Returns news-worthy events. */
export function progressContinental(W, comp, rng) {
  const ev = [];
  const cal = W.cal[comp.key];
  if (comp.key === 'ESC') {
    const st = comp.stages[0];
    if (st && !st.done && settleStage(W, st)) { st.done = true; comp.winner = st.ties[0].winner; ev.push({ type: 'trophy', compId: comp.id, clubId: comp.winner }); }
    return ev;
  }
  const S = k => comp.stages.findIndex(s => s.key === k);
  const lp = comp.stages[S('LP')];
  if (comp.ext.lpDrawn && !lp.done) {
    sortTable(W, comp, lp.table, 1); markZones(comp, lp.table);
    const left = Object.values(W.fixtures).some(f => f.compId === comp.id && f.stage === 1 && !f.result && f.season === comp.season);
    if (!left) {
      lp.done = true; comp.cur = S('KPO');
      const order = lp.table.map(r => r.clubId);
      const kpo = comp.stages[S('KPO')];
      kpo.teams = order.slice(8, 24);
      for (let k = 0; k < 8; k++) addTie(W, comp, S('KPO'), order[23 - k], order[8 + k], { dates: cal.kpo });
      for (const id of order.slice(0, 8)) addClubPts(W, id, 1);
      ev.push({ type: 'stage', compId: comp.id, stage: 'LP' });
    }
    return ev;
  }
  for (const key of ['KPO', 'R16', 'QF', 'SF', 'F']) {
    const i = S(key), st = comp.stages[i];
    if (!st.ties.length || st.done) continue;
    if (!settleStage(W, st)) return ev;
    st.done = true;
    for (const t of st.ties) if (key !== 'F') addClubPts(W, t.winner, 1);
    ev.push({ type: 'stage', compId: comp.id, stage: key });
    if (key === 'F') { comp.winner = st.ties[0].winner; addClubPts(W, comp.winner, 2); ev.push({ type: 'trophy', compId: comp.id, clubId: comp.winner }); return ev; }
    const nx = comp.stages[i + 1]; comp.cur = i + 1;
    const lpOrder = lp.table.map(r => r.clubId), lpPos = id => lpOrder.indexOf(id);
    const host2 = (x, y) => (lpPos(x) <= lpPos(y) ? [y, x] : [x, y]); // better LP position hosts leg 2
    if (key === 'KPO') {
      for (let k = 0; k < 8; k++) { const top = lpOrder[k], w = st.ties[7 - k].winner; addTie(W, comp, i + 1, w, top, { dates: cal.r16, from: `W:${st.ties[7 - k].id}` }); }
    } else if (key === 'R16') {
      for (let j = 0; j < 4; j++) { const [a, b] = host2(st.ties[j].winner, st.ties[7 - j].winner); addTie(W, comp, i + 1, a, b, { dates: cal.qf }); }
    } else if (key === 'QF') {
      for (const [x, y] of [[0, 3], [1, 2]]) { const [a, b] = host2(st.ties[x].winner, st.ties[y].winner); addTie(W, comp, i + 1, a, b, { dates: cal.sf }); }
    } else if (key === 'SF') {
      const a = st.ties[0].winner, b = st.ties[1].winner;
      addTie(W, comp, i + 1, a, b, { dates: [cal.final], neutral: true, rname: 'Final', venue: neutralVenue(W, [a, b], rng) });
    }
    nx.teams = nx.ties.flatMap(t => [t.a, t.b]);
    return ev;
  }
  return ev;
}

/** Stage a club reached in a continental comp this season (for finals/board). */
export function reached(W, comp, clubId) {
  if (!comp.teams.includes(clubId)) return null;
  if (comp.winner === clubId) return 'W';
  let last = null;
  for (const st of comp.stages) {
    const inSt = st.type === 'leaguePhase' ? (st.teams || []).includes(clubId) : (st.ties || []).some(t => t.a === clubId || t.b === clubId);
    if (inSt) last = st.key;
  }
  return last;
}
export { addDays };

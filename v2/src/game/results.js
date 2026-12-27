/**
 * Match results (T1): the fast statistical match model used for AI fixtures (and quick-sim when the engine is not
 * wanted), conversion of T2 engine results, and applying a result to the world (player stats, bans, attendance).
 *
 * Fast model: Poisson goals from first-XI ability (selectors.pickXI) with home advantage and morale, extra time and
 * penalties for deciding knockout matches; scorers/assisters weighted by position and attributes; cards, injuries
 * (≈0.12 per team per match; type chosen by T4 injuries.inflict), ratings 4.5..10 and man of the match.
 * Calibration targets (European top flights): ≈2.7 goals/match, home 45% / draw 26% / away 29%.
 * @module game/results
 */
import { rngFrom, seedFor } from '../core/rng.js';
import { blankStats } from '../world/schema.js';
import { pickXI, unavailable } from './selectors.js';
import { koContext } from '../season/ko.js';
import { clamp } from '../core/util.js';
import { attendance as attendanceModel } from '../career/attendance.js';
import { abilityAt } from '../world/ability.js';
import { FORMATIONS as ENGINE_FORMATIONS } from '../match/roles.js';

const ATT_W = { GK: 0, DL: 0.35, DR: 0.35, DC: 0.45, WBL: 0.5, WBR: 0.5, DM: 0.7, ML: 1.6, MR: 1.6, MC: 1.1, AML: 2.6, AMR: 2.6, AMC: 2.4, ST: 4.2 };
const AST_W = { GK: 0.05, DL: 0.9, DR: 0.9, DC: 0.3, WBL: 1.1, WBR: 1.1, DM: 0.7, ML: 1.6, MR: 1.6, MC: 1.3, AML: 2, AMR: 2, AMC: 2.2, ST: 1.4 };

let teamMods = null;
/** Optional hook: (W, clubId, xiIds) → {morale:number} (T4 dynamics). Set by game.js. */
export function setTeamModifiers(fn) { teamMods = fn; }

/** XI (ids) + bench for a club: user's saved tactics slots when complete, else selectors.pickXI. */
export function lineupOf(W, clubId, compId) {
  const club = W.clubs[clubId], t = club.tactics;
  if (t && Array.isArray(t.slots) && t.slots.length === 11) {
    const ids = t.slots.map(s => s.pid).filter(id => id != null && W.players[id] && W.players[id].clubId === clubId && !unavailable(W, W.players[id], compId));
    if (ids.length >= 9 && ids.length < 11) { // one or two picks out: keep the rest of the user's XI, cover only those places
      const have = new Set(ids); const shape = ENGINE_FORMATIONS[t.formation] || [];
      const free = pickXI(W, clubId, null, compId); const pool = free.xi.map(x => x.id).concat(free.bench).filter(id => !have.has(id));
      const xi = t.slots.map((s, i) => { let id = s.pid; if (!have.has(id)) { id = pool.shift(); } return { pos: slotPos(s.slot || (shape[i] && shape[i].slot)) || gToPos(s.g || (shape[i] && shape[i].g)), id, a: 0 }; }).filter(x => x.id != null);
      if (xi.length === 11) {
        for (const x of xi) x.a = abilityAt(W.players[x.id], x.pos);
        const used = new Set(xi.map(x => x.id));
        let bench = (t.bench || []).filter(id => W.players[id] && W.players[id].clubId === clubId && !unavailable(W, W.players[id], compId) && !used.has(id)).slice(0, 9);
        if (!bench.length) bench = pool.filter(id => !used.has(id)).slice(0, 9); // no bench set: the assistant's subs for this match
        return { formation: t.formation, xi, bench };
      }
    }
    if (ids.length === 11) {
      const shape = ENGINE_FORMATIONS[t.formation] || [];
      const xi = t.slots.map((s, i) => ({ pos: slotPos(s.slot || (shape[i] && shape[i].slot)) || gToPos(s.g || (shape[i] && shape[i].g)), id: s.pid, a: 0 }));
      for (const x of xi) x.a = abilityAt(W.players[x.id], x.pos); // same scale as pickXI (position-adjusted)
      let bench = (t.bench || []).filter(id => W.players[id] && W.players[id].clubId === clubId && !unavailable(W, W.players[id], compId) && !ids.includes(id)).slice(0, 9);
      if (!bench.length) { const free = pickXI(W, clubId, null, compId); bench = free.xi.map(x => x.id).concat(free.bench).filter(id => !ids.includes(id)).slice(0, 9); } // no bench set: the assistant's subs for this match
      return { formation: t.formation, xi, bench };
    }
  }
  return pickXI(W, clubId, null, compId);
}
const G2P = { GK: 'GK', CB: 'DC', FB: 'DR', WB: 'WBR', DM: 'DM', CM: 'MC', WM: 'MR', W: 'AMR', AM: 'AMC', ST: 'ST' };
const gToPos = g => G2P[g] || 'MC';
/** Engine slot name ('DCL', 'MCR', 'STL', 'AML'…) → schema position. */
const slotPos = sl => (!sl ? null : /^DC/.test(sl) ? 'DC' : /^MC/.test(sl) ? 'MC' : /^DM/.test(sl) ? 'DM' : /^ST/.test(sl) ? 'ST' : ['GK', 'DL', 'DR', 'WBL', 'WBR', 'ML', 'MR', 'AML', 'AMR', 'AMC'].includes(sl) ? sl : null);

/**
 * Simulate a fixture with the fast model. Pure: does not touch W.
 * @returns {{result:Object, players:Object}} result (schema MatchResult) and T4 per-player rows
 */
export function quickSim(W, f, o = {}) {
  const rng = rngFrom(seedFor(W, 'fx', f.id, f.date));
  const H = o.lineups ? o.lineups.h : lineupOf(W, f.home, f.compId), A = o.lineups ? o.lineups.a : lineupOf(W, f.away, f.compId);
  const str = (L, id) => {
    const xi = L.xi.filter(s => s.id != null);
    let s = xi.reduce((t, x) => t + x.a, 0) / 11; // missing players count as zero
    if (teamMods && !o.lineups) { try { const m = teamMods(W, id, xi.map(x => x.id)); s *= (m.morale || 1) * (m.famMul || 1); } catch { /* optional */ } }
    return s;
  };
  const home = f.neutral ? 0 : 5.5;
  // big gaps are damped (tanh): giants win most games but minnows still collect ~20–30 points a season
  const d = 40 * Math.tanh((str(H, f.home) - str(A, f.away) + home) / 40);
  const noise = () => Math.exp(rng.normal(0, 0.13));
  // bivariate Poisson: a shared component (c) lifts the draw rate to the observed ≈26%
  const c = 0.16;
  let lh = 1.34 * Math.exp(d / 54) * noise(), la = 1.34 * Math.exp(-d / 54) * noise();
  lh = clamp(lh - c, 0.1, 5.5); la = clamp(la - c, 0.1, 5.5);
  const ev = [];
  const players = {};
  const side = (L, sd) => ({ L, sd, xi: L.xi.filter(s => s.id != null), subs: [] });
  const T = [side(H, 'h'), side(A, 'a')];
  // lineups & substitutions
  for (const t of T) {
    for (const s of t.xi) players[s.id] = { side: t.sd, mins: 90, started: true, rating: 6.6, goals: 0, assists: 0, yellow: 0, red: 0, pos: s.pos };
    const nSubs = Math.min(t.L.bench.length, 3 + (rng.chance(0.55) ? 1 : 0) + (rng.chance(0.35) ? 1 : 0));
    const outs = rng.shuffle(t.xi.filter(s => s.pos !== 'GK').slice()).slice(0, nSubs);
    outs.forEach((o, i) => {
      const inId = t.L.bench.find(id => !players[id] && W.players[id].pos[0] !== 'GK'); if (inId == null) return;
      const m = rng.int(55, 85);
      players[o.id].mins = m;
      players[inId] = { side: t.sd, mins: 90 - m, started: false, rating: 6.5, goals: 0, assists: 0, yellow: 0, red: 0, pos: o.pos };
      t.subs.push(inId); ev.push({ t: 'sub', m, side: t.sd, p: inId, a: o.id });
    });
  }
  const onPitch = (t, minute) => Object.keys(players).map(Number).filter(id => {
    const r = players[id]; if (r.side !== t.sd) return false;
    return r.started ? r.mins >= minute : 90 - r.mins <= minute;
  });
  const pickW = (ids, wf) => { const ws = ids.map(wf); let x = rng.next() * ws.reduce((a, b) => a + b, 0); for (let i = 0; i < ids.length; i++) { x -= ws[i]; if (x <= 0) return ids[i]; } return ids[ids.length - 1]; };
  const goal = (t, m) => {
    const ids = onPitch(t, m); if (!ids.length) return;
    const pen = rng.chance(0.09), og = !pen && rng.chance(0.03);
    if (og) { ev.push({ t: 'og', m, side: t.sd }); return; } // own goal by the opponents, credited to side t
    const by = pickW(ids, id => (ATT_W[players[id].pos] ?? 1) * (0.5 + (W.players[id].at.fin || 8) / 14));
    players[by].goals++;
    let a = null;
    if (!pen && rng.chance(0.74)) { const cands = ids.filter(x => x !== by); if (cands.length) { a = pickW(cands, id => (AST_W[players[id].pos] ?? 1) * (0.5 + ((W.players[id].at.pas || 8) + (W.players[id].at.vis || 8)) / 28)); players[a].assists++; } }
    ev.push({ t: pen ? 'pen' : 'g', m, side: t.sd, p: by, ...(a != null ? { a } : {}) });
  };
  const play = (lam, t, m0, m1) => { const n = rng.poisson(lam * (m1 - m0) / 90); for (let i = 0; i < n; i++) goal(t, rng.int(m0 + 1, m1)); return n; };
  const shared = rng.poisson(c);
  let hg = play(lh, T[0], 0, 90) , ag = play(la, T[1], 0, 90);
  for (let i = 0; i < shared; i++) { goal(T[0], rng.int(1, 90)); goal(T[1], rng.int(1, 90)); hg++; ag++; }
  const ko = o.ko || koContext(W, f);
  let et = false, pens = null;
  const level = () => (ko.agg ? hg + ko.agg[0] === ag + ko.agg[1] : hg === ag);
  if (ko.deciding && level()) {
    if (ko.et) {
      et = true;
      for (const id in players) if (players[id].mins === 90 && players[id].started) players[id].mins = 120; else if (!players[id].started) players[id].mins += 30;
      const h2 = play(lh * 0.85, T[0], 90, 120), a2 = play(la * 0.85, T[1], 90, 120);
      hg += h2 - 0; ag += a2;
    }
    if (level()) pens = shootout(rng);
  }
  // cards
  for (const t of T) {
    const ny = rng.poisson(1.9);
    for (let i = 0; i < ny; i++) { const ids = onPitch(t, 45); if (!ids.length) break; const id = pickW(ids, x => 0.5 + (W.players[x].at.agg || 8) / 10); const r = players[id]; r.yellow++; const m = rng.int(5, 90); ev.push({ t: 'yc', m, side: t.sd, p: id }); if (r.yellow === 2) { r.red = 1; ev.push({ t: 'rc', m: Math.min(90, m + rng.int(1, 30)), side: t.sd, p: id }); } }
    if (rng.chance(0.045)) { const ids = onPitch(t, 30); if (ids.length) { const id = rng.pick(ids); if (!players[id].red) { players[id].red = 1; ev.push({ t: 'rc', m: rng.int(20, 88), side: t.sd, p: id }); } } }
    // injuries
    if (rng.chance(0.12)) { const ids = onPitch(t, 30); if (ids.length) { const id = pickW(ids, x => 0.5 + (W.players[x].hid.inj || 10) / 10); players[id].inj = {}; ev.push({ t: 'inj', m: rng.int(5, 88), side: t.sd, p: id }); } }
  }
  // ratings
  const ga = { h: ag, a: hg }, gf = { h: hg, a: ag };
  const ratings = {};
  for (const id in players) {
    const r = players[id], p = W.players[id];
    let x = 6.55 + (gf[r.side] - ga[r.side]) * 0.17 + rng.normal(0, 0.42) + (p.ca - 130) / 160 + r.goals * 0.8 + r.assists * 0.45 - r.red * 1.3 - r.yellow * 0.1;
    if (r.pos === 'GK' || /^(DL|DC|DR|WBL|WBR)$/.test(r.pos)) x += ga[r.side] === 0 ? 0.45 : -0.14 * ga[r.side];
    if (r.mins < 20) x = 6.3 + (x - 6.3) * 0.4;
    r.rating = Math.round(clamp(x, 4.5, 10) * 10) / 10;
    ratings[id] = Math.round(r.rating * 10);
  }
  let motm = null, best = -1;
  for (const id in ratings) if (ratings[id] > best && players[id].mins >= 45) { best = ratings[id]; motm = +id; }
  ev.sort((a, b) => a.m - b.m);
  const shots = (g, l) => Math.max(g + 1, Math.round(5 + l * 5 + rng.int(0, 5)));
  const possH = clamp(Math.round(50 + d / 2.2 + rng.normal(0, 4)), 28, 72);
  const sH = shots(hg, lh), sA = shots(ag, la);
  const stats = {
    h: { poss: possH, shots: sH, sot: Math.max(hg, Math.round(sH * 0.36)), xg: +(lh * 0.95 + rng.float(-0.2, 0.2)).toFixed(2), corners: rng.int(2, 9), fouls: rng.int(7, 16) },
    a: { poss: 100 - possH, shots: sA, sot: Math.max(ag, Math.round(sA * 0.36)), xg: +(la * 0.95 + rng.float(-0.2, 0.2)).toFixed(2), corners: rng.int(1, 8), fouls: rng.int(7, 17) }
  };
  for (const k of ['h', 'a']) if (stats[k].xg < 0.05) stats[k].xg = 0.05;
  const lineups = { h: T[0].xi.map(s => s.id).concat(T[0].subs), a: T[1].xi.map(s => s.id).concat(T[1].subs) };
  const result = { hg, ag, et, pens, ev, stats, ratings, lineups, motm, src: 'fast' };
  // late winner / comeback flags for T4 news
  const lastGoal = ev.filter(e => e.t === 'g' || e.t === 'pen' || e.t === 'og').pop();
  const late = !!(lastGoal && lastGoal.m >= 85 && Math.abs(hg - ag) === 1);
  return { result, players, late, comeback: false };
}

function shootout(rng) {
  let h = 0, a = 0;
  for (let i = 0; i < 5; i++) {
    if (rng.chance(0.76)) h++;
    if (h > a + (5 - i)) break;
    if (rng.chance(0.76)) a++;
    if (a > h + (4 - i)) break;
  }
  while (h === a) { const x = rng.chance(0.75), y = rng.chance(0.75); h += x; a += y; }
  return { h, a };
}

/**
 * Compact match-viz block for the result screen (format agreed with T5/T2, requests/t2.md):
 * {v:1, shots:[[side,min,x,y,xg,o,by]], heat:[[96],[96]], avg:[[[id,x,y]],[...]], links:[[[a,b,n]],[...]]}.
 * Also accepts T2's report shapes (shot objects with outcome; passNet as {'a>b': n} or per side) and converts them.
 * Returns null when there is nothing usable or the block is implausibly big (> 12 KB as JSON).
 * @param {any} v @returns {Object|null}
 */
export function normViz(v) {
  if (!v || typeof v !== 'object') return null;
  const r1 = x => Math.round(+x * 2) / 2, OUT = { goal: 'g', saved: 's', save: 's', blocked: 'b', block: 'b' };
  const out = { v: 1 };
  if (Array.isArray(v.shots)) out.shots = v.shots.map(s => Array.isArray(s) ? [s[0], mins(s[1]).m, ...s.slice(2)]
    : [s.side === 'a' || s.side === 1 ? 1 : 0, mins(s.min ?? s.m).m, r1(s.x ?? 0), r1(s.y ?? 0), Math.round((+s.xg || 0) * 100) / 100,
      OUT[s.outcome ?? s.o] || (s.goal ? 'g' : 'o'), s.by ?? s.pid ?? null]);
  if (Array.isArray(v.heat)) out.heat = v.heat;
  if (Array.isArray(v.avg)) out.avg = v.avg;
  const linksOf = n => Array.isArray(n) ? n : Object.entries(n || {}).map(([k, c]) => { const [a, b] = k.split('>'); return [+a, +b, c]; });
  const L = v.links ?? v.passNet;
  if (Array.isArray(L) && (L.length === 0 || Array.isArray(L[0]) && (L[0].length === 0 || Array.isArray(L[0][0])))) out.links = L;
  else if (L && typeof L === 'object' && !Array.isArray(L)) out.links = ('h' in L || 'a' in L || 0 in L) ? [linksOf(L.h ?? L[0]), linksOf(L.a ?? L[1])] : [linksOf(L), []];
  if (v.ph && typeof v.ph === 'object' && !Array.isArray(v.ph)) out.ph = v.ph;
  if (Array.isArray(v.run)) out.run = v.run;
  if (Object.keys(out).length === 1) return null;
  return JSON.stringify(out).length > 12000 ? null : out;
}

/**
 * Event minute → {m, ad?}: `m` is always a number (base minute, 45 for '45+2'), `ad` the added minutes.
 * Accepts numbers, '45+2', '90+4', '67'. @returns {{m:number, ad?:number}}
 */
export function mins(v) {
  if (typeof v === 'number') return { m: v };
  const mt = /^\s*(\d+)\s*(?:\+\s*(\d+))?/.exec(String(v ?? ''));
  if (!mt) return { m: 0 };
  return mt[2] ? { m: +mt[1], ad: +mt[2] } : { m: +mt[1] };
}

/**
 * Convert a T2 engine result (simulateMatch().result / createMatch().result()) to {result, players}.
 * Engine shape: {hg, ag, et, pens:[h,a]|null, goals:[{side,by,assist,min,og,pen}], cards:[{side,by,color,min}],
 * injuries:[{side,pid,type,days}], stats:[h,a], ratings:{pid:r}, apps:[{side,pid,min,rating,goals,assists,yel,red,cond}], motm}
 */
export function fromEngine(r, f) {
  const S = s => (s === 0 || s === 'h' || s === 'home' ? 'h' : 'a');
  const players = {}, ratings = {}, ev = [];
  for (const a of r.apps || []) {
    players[a.pid] = { side: S(a.side), mins: Math.max(0, Math.round(a.min || 0)), started: !!a.started || (a.minIn == null ? true : a.minIn === 0), rating: +(a.rating || 6.5), goals: a.goals || 0, assists: a.assists || 0, yellow: a.yel || 0, red: a.red ? 1 : 0, ...(a.cond != null ? { cond: a.cond } : {}) };
    ratings[a.pid] = Math.round((+a.rating || 6.5) * 10);
  }
  for (const g of r.goals || []) ev.push({ t: g.og ? 'og' : g.pen ? 'pen' : 'g', ...mins(g.min), side: S(g.side), p: g.by, ...(g.assist != null ? { a: g.assist } : {}) });
  for (const c of r.cards || []) ev.push({ t: /^r/i.test(String(c.color)) ? 'rc' : 'yc', ...mins(c.min), side: S(c.side), p: c.by });
  for (const i of r.injuries || []) { ev.push({ t: 'inj', ...mins(i.min), side: S(i.side), p: i.pid }); if (players[i.pid]) players[i.pid].inj = { engineType: i.type || null, days: i.days }; /* T4 picks its own injury type */ }
  ev.sort((a, b) => a.m - b.m || (a.ad || 0) - (b.ad || 0));
  const st = Array.isArray(r.stats) ? { h: r.stats[0], a: r.stats[1] } : r.stats || null;
  const pens = Array.isArray(r.pens) ? { h: r.pens[0], a: r.pens[1] } : r.pens || null;
  const lineups = { h: [], a: [] };
  for (const a of r.apps || []) lineups[S(a.side)].push(a.pid);
  const result = { hg: r.hg ?? r.score?.[0] ?? 0, ag: r.ag ?? r.score?.[1] ?? 0, et: !!r.et, pens, ev, stats: st, ratings, lineups, motm: r.motm != null ? +r.motm : null, src: 'engine' };
  const viz = normViz(r.viz);
  if (viz) result.viz = viz;
  return { result, players };
}

/**
 * Write a result into the world: fixture, attendance, player season stats, suspensions.
 * Returns the T4 onMatch payload.
 */
export function applyResult(W, f, sim) {
  const { result, players } = sim;
  f.result = result;
  const comp = W.comps[f.compId];
  const home = W.clubs[f.home];
  if (f.att == null) {
    // same model as the live match and the gate receipts (career/attendance.js)
    const A = attendanceModel(W, f);
    f.att = A.att;
    if (W.me && W.me.clubId != null && (f.home === W.me.clubId || f.away === W.me.clubId)) f.atmo = A.atmo; // the user's report shows it
    if (A.derby) f.derby = true;
  }
  // suspensions served: players of both clubs who were banned and did not play
  for (const cid of [f.home, f.away]) for (const id of W.clubs[cid].squad) { const p = W.players[id]; if (p && p.ban > 0 && !players[id] && (p.banComp == null || p.banComp === f.compId)) { p.ban--; if (!p.ban) delete p.banComp; } }
  const Y = f.season;
  const conceded = { h: result.ag, a: result.hg };
  for (const id in players) {
    const p = W.players[id]; if (!p) continue;
    const r = players[id];
    const s = p.stats[Y] || (p.stats[Y] = blankStats());
    const b = s.byComp[f.compId] || (s.byComp[f.compId] = { apps: 0, g: 0, a: 0, min: 0 });
    if (r.mins > 0) { s.apps++; b.apps++; if (!r.started) s.subs++; }
    s.min += r.mins; b.min += r.mins; s.g += r.goals; b.g += r.goals; s.a += r.assists; b.a += r.assists;
    s.yc += r.yellow ? 1 : 0; s.rc += r.red ? 1 : 0;
    if (r.rating && r.mins >= 10) { s.rSum += Math.round(r.rating * 10); s.rN++; }
    if (result.motm === +id) s.motm++;
    if (r.started && r.mins >= 60 && conceded[r.side] === 0 && (p.pos[0] === 'GK' || /^(DL|DC|DR|WBL|WBR)$/.test(p.pos[0]))) s.cs++;
    // discipline
    if (r.red) { p.ban = (p.ban || 0) + (r.yellow >= 2 ? 1 : r.rating < 5 ? 2 : 1); p.banComp = f.compId; }
    else if (r.yellow && comp.kind === 'league') {
      p.ext = p.ext || {}; const k = 'yc' + Y; p.ext[k] = (p.ext[k] || 0) + 1;
      if (p.ext[k] % 5 === 0) { p.ban = (p.ban || 0) + 1; p.banComp = f.compId; }
    }
  }
  const payload = { fixture: { id: f.id, home: f.home, away: f.away, date: f.date, cup: comp.kind !== 'league', compId: f.compId }, hg: result.hg, ag: result.ag, att: f.att, derby: !!f.derby,
    players, late: !!sim.late, comeback: !!sim.comeback };
  return payload;
}

/**
 * Season rollover: player stats of seasons before the previous one keep only their season totals. The competition
 * split (byComp, read for the current season only: player Form tab, top scorers, awards at the season close) and
 * zero counters go; everything the career history shows stays (apps, subs, min, g, a, rSum/rN, motm, yc, rc, cs:
 * player-insight careerOf, season review). Old league yellow-card counters (p.ext.yc<season>) go too.
 * @returns {number} seasons compacted
 */
export function compactOldStats(W) {
  let n = 0; const keep = W.season - 1;
  for (const id in W.players) {
    const p = W.players[id];
    for (const y in p.stats || {}) {
      const s = p.stats[y]; if (+y >= keep || !s || typeof s !== 'object' || s.byComp === undefined) continue;
      delete s.byComp; for (const k in s) if (!s[k]) delete s[k]; n++;
    }
    if (p.ext) for (const k in p.ext) if (/^yc\d{4}$/.test(k) && +k.slice(2) < W.season) delete p.ext[k];
  }
  return n;
}

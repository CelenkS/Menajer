// Player and squad insight selectors for the squad list and the player profile (Kadro, Oyuncu profili).
// Pure reads of the world: nothing here changes game state. Everything is built from data the game really keeps:
//   match ratings, minutes, goals, man of the match      fixture.result (ratings ×10, lineups, events, motm)
//   season and competition stats                         p.stats[season] (+ byComp)
//   position competence (1–20) and ability per position  p.posR, world/ability.abilityAt
//   happiness factors and playing-time share             p.happy.f, p.pt.hist (career/morale)
//   injury history                                       p.injHist, p.inj
//   attribute and ability history                        career/progress (weekly snapshots of the user's squad)
//   transfers                                            W.transfers.log
//   registration rules, wage budget                      career/config.rulesFor, club.finance
import { abilityAt } from '../world/ability.js';
import { ovrOf } from '../career/scouting.js';
import { rulesFor, ROLE_SHARE } from '../career/config.js';
import { injuryName } from '../career/injuries.js';
import { FACTOR_TR, startShare } from '../career/morale.js';
import { playerProgress } from '../career/progress.js';
import { KEY, posFit, slotSide, roleRating, ROLES } from '../match/roles1.js';

const DAY = 864e5;
const dnum = (s) => Math.floor(Date.parse(`${s}T12:00:00Z`) / DAY);
const daysBetween = (a, b) => dnum(b) - dnum(a);
const ageAt = (born, date) => { const b = new Date(`${born}T12:00:00Z`), d = new Date(`${date}T12:00:00Z`); let a = d.getUTCFullYear() - b.getUTCFullYear(); if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) a--; return a; };
const seasonOf = (s) => (+s.slice(5, 7) >= 7 ? +s.slice(0, 4) : +s.slice(0, 4) - 1);

/** Fourteen pitch positions, back to front. */
export const POS14 = ['GK', 'DR', 'DC', 'DL', 'WBR', 'WBL', 'DM', 'MR', 'MC', 'ML', 'AMR', 'AMC', 'AML', 'ST'];

// ------------------------------------------------------------------------------------------ match log
/** Per-world cache: one pass over the played fixtures per game day builds every player's match log. */
const LOG = new WeakMap();
function logIndex(W) {
  let c = LOG.get(W);
  const n = Object.keys(W.fixtures).length;
  if (c && c.date === W.date && c.n === n) return c.idx;
  const idx = new Map();
  const list = Object.values(W.fixtures).filter((f) => f.result && f.result.ratings).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  for (const f of list) {
    const r = f.result; const L = r.lineups || {};
    const ev = r.ev || [];
    for (const k in r.ratings) {
      const pid = +k;
      const side = L.h && L.h.includes(pid) ? 'h' : L.a && L.a.includes(pid) ? 'a' : null;
      const sideKey = side || (W.players[pid] && W.players[pid].clubId === f.away ? 'a' : 'h');
      const start = L[sideKey] ? L[sideKey].indexOf(pid) : -1;
      const started = start >= 0 ? start < 11 : true;
      let on = started ? 0 : null, off = null;
      for (const e of ev) if (e.t === 'sub') { if (e.p === pid) on = e.m; if (e.a === pid) off = e.m; }
      const end = r.et ? 120 : 90;
      if (ev.some((e) => e.t === 'rc' && e.p === pid)) off = Math.min(off ?? end, ev.find((e) => e.t === 'rc' && e.p === pid).m);
      const mins = Math.max(1, (off ?? end) - (on ?? 0));
      const gf = sideKey === 'h' ? r.hg : r.ag, ga = sideKey === 'h' ? r.ag : r.hg;
      const row = {
        fid: f.id, date: f.date, season: f.season, compId: f.compId, home: sideKey === 'h', opp: sideKey === 'h' ? f.away : f.home,
        clubId: sideKey === 'h' ? f.home : f.away, gf, ga, res: gf > ga ? 'W' : gf < ga ? 'L' : (r.pens ? ((sideKey === 'h' ? r.pens.h > r.pens.a : r.pens.a > r.pens.h) ? 'W' : 'L') : 'D'),
        pens: !!r.pens, rating: r.ratings[k] / 10, started, mins,
        g: ev.filter((e) => (e.t === 'g' || e.t === 'pen') && e.p === pid).length, a: ev.filter((e) => (e.t === 'g' || e.t === 'pen') && e.a === pid).length,
        motm: r.motm === pid, yc: ev.some((e) => e.t === 'yc' && e.p === pid), rc: ev.some((e) => e.t === 'rc' && e.p === pid),
      };
      let a = idx.get(pid); if (!a) idx.set(pid, a = []); a.push(row);
    }
  }
  LOG.set(W, { date: W.date, n, idx });
  return idx;
}
/** The player's last n rated matches, oldest first (current and previous season; older fixtures are pruned). */
export function matchLog(W, pid, n = 10) { const a = logIndex(W).get(+pid) || []; return n ? a.slice(-n) : a.slice(); }

/** Form summary: last n ratings and their mean, or null mean when he has not played. */
export function formOf(W, pid, n = 5) {
  const log = matchLog(W, pid, n);
  const r = log.map((x) => x.rating);
  return { ratings: r, log, avg: r.length ? r.reduce((s, x) => s + x, 0) / r.length : null };
}

// ------------------------------------------------------------------------------------------ status
/** Squad status in words: contract role, with "hot prospect" for young players far below a high potential. */
export const STATUS_TR = { star: 'Kilit oyuncu', first: 'İlk 11 oyuncusu', rotation: 'Rotasyon oyuncusu', backup: 'Yedek', youth: 'Genç oyuncu', prospect: 'Parlayan genç' };
export function squadStatus(W, p) {
  const role = p.con && p.con.role || null;
  const age = ageAt(p.born, W.date);
  const prospect = age <= 21 && p.pa - p.ca >= 18 && role !== 'star' && role !== 'first';
  const k = prospect ? 'prospect' : role || null;
  const share = startShare(p);
  const want = role ? ROLE_SHARE[role] : null;
  return { k, l: k ? STATUS_TR[k] : '', role, share, want, // share of starts in the last 10 recorded club matches vs what the role expects
    gap: share != null && want != null ? share - want : null };
}

/** Happiness breakdown (own squad only: the game keeps the factors for the user's players). */
export function happinessOf(p) {
  const f = p.happy && p.happy.f; if (!f) return null;
  return { target: p.happy.target ?? null, wantAway: !!(p.happy.wantAway || p.happy.wantsAway), why: p.happy.wantAwayWhy || null,
    factors: Object.keys(FACTOR_TR).map((k) => ({ k, l: FACTOR_TR[k], v: Math.round((f[k] || 0) * 10) / 10 })) };
}

// ------------------------------------------------------------------------------------------ positions
/** Competence word from the 1–20 position rating. */
export const COMP_TR = { nat: 'Doğal', acc: 'Usta', com: 'Yeterli', unc: 'Zayıf' };
export const compOf = (r) => (r >= 18 ? 'nat' : r >= 15 ? 'acc' : r >= 10 ? 'com' : r >= 5 ? 'unc' : null);
/**
 * Competence at every pitch position, and (when the ability is known) the position-adjusted strength on the 25–96 scale.
 * @returns {{pos:string, r:number, k:string|null, ovr:number|null}[]}
 */
export function positionsOf(p, known = true) {
  return POS14.map((pos) => {
    const r = p.posR ? (p.posR[pos] || 0) : (p.pos[0] === pos ? 20 : p.pos.includes(pos) ? 15 : 0);
    return { pos, r, k: compOf(r), ovr: known ? ovrOf(abilityAt(p, pos)) : null };
  });
}

// ------------------------------------------------------------------------------------------ report
const groupOfPos = { GK: 'GK', DC: 'CB', DL: 'FB', DR: 'FB', WBL: 'WB', WBR: 'WB', DM: 'DM', MC: 'CM', ML: 'WM', MR: 'WM', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' };
const mid = (v) => (v == null ? null : Array.isArray(v) ? (v[0] + v[1]) / 2 : v);
/**
 * Strengths and weaknesses from the attributes as the viewer sees them (exact or scouted ranges), weighted by how much
 * each attribute matters in his main position. Strength: high value in a relevant attribute (or very high anywhere).
 * Weakness: low value in an attribute that matters for the position.
 * @param {{pos:string[], at:Record<string, number|number[]|null>}} pv
 */
export function strengthsOf(pv) {
  const g = groupOfPos[pv.pos[0]] || 'CM';
  const w = KEY[g] || {};
  const gk = pv.pos[0] === 'GK';
  const rows = Object.entries(pv.at).map(([k, v]) => ({ k, v: mid(v), w: w[k] || 0, ranged: Array.isArray(v) })).filter((x) => typeof x.v === 'number')
    .filter((x) => gk || !['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc'].includes(x.k));
  if (rows.length < 8) return null;
  const strong = rows.filter((x) => x.v >= 15 || (x.w >= 1 && x.v >= 14)).sort((a, b) => (b.v + b.w) - (a.v + a.w)).slice(0, 5);
  const keyAvg = (() => { const r = rows.filter((x) => x.w > 0); const tw = r.reduce((s, x) => s + x.w, 0); return tw ? r.reduce((s, x) => s + x.v * x.w, 0) / tw : null; })();
  let weak = rows.filter((x) => x.w >= 1 && x.v <= 10).sort((a, b) => (a.v - a.w) - (b.v - b.w)).slice(0, 4);
  // no outright weakness: the relevant attributes clearly below his own level (marked rel, "görece zayıf")
  const rel = !weak.length && keyAvg != null;
  if (rel) weak = rows.filter((x) => x.w >= 0.8 && x.v <= keyAvg - 3).sort((a, b) => a.v - b.v).slice(0, 3);
  return { group: g, strong, weak, rel: rel && weak.length > 0, keyAvg };
}

/**
 * How the player would rank for us: position-adjusted strength at his best position against our players there.
 * Words: Kilit oyuncu / İlk 11 oyuncusu / Rotasyon oyuncusu / Yedek / Seviyemizin altında; young players with a high
 * potential and a low rank read "Geleceğe yatırım".
 */
export function fitForUs(W, p, clubId, known = true) {
  const club = clubId != null ? W.clubs[clubId] : null; if (!club || !known) return null;
  const best = positionsOf(p).filter((x) => x.k === 'nat' || x.k === 'acc').sort((a, b) => b.ovr - a.ovr)[0];
  if (!best) return null;
  const pos = best.pos;
  const need = { GK: 1, DC: 2, DM: 1, MC: 2, ST: 1 }[pos] || 1;
  const mates = club.squad.filter((id) => id !== p.id).map((id) => W.players[id]).filter(Boolean)
    .map((q) => ovrOf(abilityAt(q, pos))).sort((a, b) => b - a);
  const rank = 1 + mates.filter((v) => v > best.ovr).length;
  const age = ageAt(p.born, W.date);
  const young = age <= 21 && p.pa - p.ca >= 18;
  const k = rank === 1 && (mates[0] == null || best.ovr - mates[0] >= 3) ? 'key' : rank <= need ? 'first' : rank <= need + 1 ? 'rot' : young ? 'future' : rank <= need + 2 ? 'backup' : 'below';
  const L = { key: 'Kilit oyuncu', first: 'İlk 11 oyuncusu', rot: 'Rotasyon oyuncusu', backup: 'Yedek', future: 'Geleceğe yatırım', below: 'Seviyemizin altında' };
  return { k, l: L[k], pos, ovr: best.ovr, rank, of: mates.length + 1, top: mates[0] ?? null };
}

/**
 * Attribute weights the match engine uses for a role (read back from roleRating by nudging one attribute at a time),
 * normalised so the heaviest is 1. Used to highlight the attributes that matter for a chosen role.
 */
const RW = new Map();
export function roleWeights(g, roleId) {
  const key = `${g}|${roleId}`; if (RW.has(key)) return RW.get(key);
  const keys = ['fin', 'lon', 'pas', 'cro', 'dri', 'fir', 'tec', 'hea', 'tck', 'mar', 'fk', 'pen', 'cor', 'dec', 'ant', 'pos', 'otb', 'vis', 'com', 'cmp', 'con', 'wor', 'agg', 'bra', 'ldr', 'tea', 'fla', 'det',
    'pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum', 'nat', 'ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc'];
  const base = Object.fromEntries(keys.map((k) => [k, 10]));
  const pl = { at: base, pos: [] };
  const r0 = roleRating(pl, g, roleId); const out = {}; let max = 0;
  for (const k of keys) { pl.at = { ...base, [k]: 11 }; const d = roleRating(pl, g, roleId) - r0; if (d > 1e-9) { out[k] = d; max = Math.max(max, d); } }
  for (const k in out) out[k] = Math.round(out[k] / max * 100) / 100;
  RW.set(key, out); return out;
}
/** Thresholds on roleWeights (share of the role's heaviest weight): ana (primary) and yardımcı (secondary) attributes. */
export const ROLE_KEY_CUT = { primary: 0.6, secondary: 0.3 };
/**
 * Key attributes of a role, straight from the engine weights (roleWeights): primary ≥ .6 and secondary ≥ .3 of the
 * heaviest weight, each heaviest first (ties by key). Attributes below .3 barely move the rating and are not listed.
 * @param {string} g slot group @param {string} roleId
 * @returns {{ w: Record<string, number>, primary: string[], secondary: string[] }}
 */
export function roleKeyAttrs(g, roleId) {
  const w = roleWeights(g, roleId);
  const ks = Object.keys(w).sort((a, b) => w[b] - w[a] || (a < b ? -1 : 1));
  return { w, primary: ks.filter((k) => w[k] >= ROLE_KEY_CUT.primary), secondary: ks.filter((k) => w[k] >= ROLE_KEY_CUT.secondary && w[k] < ROLE_KEY_CUT.primary) };
}
/** Roles that can be chosen for the highlight: the engine's role list with its slot groups. */
export const roleList = () => Object.values(ROLES).map((r) => ({ id: r.id, name: r.name, g: r.g }));

// ------------------------------------------------------------------------------------------ history
/** Season rows (newest first) from the stats the game keeps per season; the club per season comes from the transfer log. */
export function careerOf(W, pid) {
  const p = W.players[pid]; if (!p) return { seasons: [], transfers: [] };
  const moves = (W.transfers && W.transfers.log || []).filter((x) => (x.pid ?? x.playerId) === p.id).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const clubAt = (Y) => { // club at the end of season Y
    const end = `${Y + 1}-06-30`;
    const before = moves.filter((m) => m.date <= end); if (before.length) return before[before.length - 1].to;
    return moves.length ? moves[0].from : p.clubId;
  };
  const seasons = Object.keys(p.stats || {}).map(Number).filter((Y) => Number.isFinite(Y)).sort((a, b) => b - a).map((Y) => {
    const s = p.stats[Y];
    return { season: Y, clubId: clubAt(Y), apps: s.apps || 0, subs: s.subs || 0, g: s.g || 0, a: s.a || 0, min: s.min || 0, avgR: s.rN ? s.rSum / s.rN / 10 : null, motm: s.motm || 0, yc: s.yc || 0, rc: s.rc || 0, cs: s.cs || 0 };
  });
  for (const c of p.career || []) if (c && c.season != null && !seasons.some((x) => x.season === c.season)) seasons.push({ season: c.season, clubId: c.clubId ?? null, apps: c.apps || 0, g: c.g || 0, a: c.a || 0, min: null, avgR: c.avgR ?? null, motm: 0 });
  seasons.sort((a, b) => b.season - a.season);
  const transfers = moves.slice().reverse().map((m) => ({ date: m.date, season: m.season ?? seasonOf(m.date), from: m.from ?? null, to: m.to ?? null, fee: m.fee || 0, kind: m.kind || 'transfer' }));
  return { seasons, transfers };
}

/** This season split by competition. */
export function compSplit(W, pid, season = W.season) {
  const s = W.players[pid] && W.players[pid].stats && W.players[pid].stats[season];
  if (!s || !s.byComp) return [];
  const log = matchLog(W, pid, 0).filter((x) => x.season === season);
  return Object.entries(s.byComp).map(([cid, b]) => {
    const rs = log.filter((x) => x.compId === +cid);
    return { compId: +cid, apps: b.apps || 0, g: b.g || 0, a: b.a || 0, min: b.min || 0, avgR: rs.length ? rs.reduce((t, x) => t + x.rating, 0) / rs.length : null, motm: rs.filter((x) => x.motm).length };
  }).sort((a, b) => b.apps - a.apps);
}

/** Injury history, newest first, with days missed in the last two years. */
export function medicalOf(W, p) {
  const list = (p.injHist || []).slice().reverse().map((x) => ({ name: injuryName(x.k), date: x.d, days: x.days }));
  const recent = (p.injHist || []).filter((x) => daysBetween(x.d, W.date) < 730);
  const cur = p.inj && p.inj.until > W.date ? { name: p.inj.name || injuryName(p.inj.type), since: p.inj.since || null, until: p.inj.until, days: p.inj.days || null, left: daysBetween(W.date, p.inj.until) } : null;
  return { list, cur, days2y: recent.reduce((s, x) => s + x.days, 0), n2y: recent.length, returned: p.returnedAt && daysBetween(p.returnedAt, W.date) < 21 ? p.returnedAt : null };
}

/**
 * Recent attribute movement from the weekly snapshots of the user's squad: net change per attribute over the last
 * `days` days. Empty when there is no history (other clubs' players, or a new career).
 */
export function attrTrend(W, pid, days = 56) {
  const pr = W.me && W.me.clubId != null && W.players[pid] && W.players[pid].clubId === W.me.clubId ? playerProgress(W, pid) : null;
  const out = {}; if (!pr) return out;
  const from = new Date(Date.parse(`${W.date}T12:00:00Z`) - days * DAY).toISOString().slice(0, 10);
  const first = {};
  for (const c of pr.changes) { if (!c.date || c.date < from) continue; if (!(c.attr in first)) first[c.attr] = c.from; out[c.attr] = c.to - (first[c.attr] ?? c.to); }
  for (const k in out) if (!out[k]) delete out[k];
  return out;
}

/** Ability over time (weekly snapshots, on the 25–96 scale) for the development chart. */
export function abilitySeries(W, pid) {
  const p = W.players[pid];
  const pr = W.me && W.me.clubId != null && p && p.clubId === W.me.clubId ? playerProgress(W, pid) : null;
  if (!pr || !pr.weeks.length) return null;
  return { weeks: pr.weeks, ovr: pr.ca.map((x) => ovrOf(x)), pot: ovrOf(p.pa), changes: pr.changes.slice(-12).reverse(), months: (p.devHist || []).slice(-12) };
}

// ------------------------------------------------------------------------------------------ squad
/** Slot code of a formation → pitch position (DCL → DC, STL → ST, MCR → MC, DML → DM …). */
export function slotPos(slot, g) {
  if (POS14.includes(slot)) return slot;
  const side = slotSide(slot);
  const byG = { GK: 'GK', CB: 'DC', FB: side < 0 ? 'DL' : 'DR', WB: side < 0 ? 'WBL' : 'WBR', DM: 'DM', CM: 'MC', WM: side < 0 ? 'ML' : 'MR', W: side < 0 ? 'AML' : 'AMR', AM: 'AMC', ST: 'ST' };
  return byG[g] || slot.replace(/[LRC]$/, '');
}

/**
 * Squad depth for the club's formation: for each position of the shape (back to front), the players ranked by their
 * position-adjusted strength among those at least competent there (unavailable players stay in the list, flagged).
 * gap: fewer fit, available players than the shape needs plus one cover.
 */
export function squadDepth(W, clubId, slots) {
  const club = W.clubs[clubId]; if (!club) return [];
  const sq = club.squad.map((id) => W.players[id]).filter(Boolean);
  const groups = [];
  for (const s of slots || []) {
    const pos = slotPos(s.slot, s.g);
    let gr = groups.find((x) => x.pos === pos);
    if (!gr) groups.push(gr = { pos, g: s.g, slots: [], d: s.d ?? 0, l: s.l ?? 0 });
    gr.slots.push(s.slot);
  }
  for (const gr of groups) {
    const ranked = sq.map((p) => { const r = p.posR ? (p.posR[gr.pos] || 0) : (p.pos.includes(gr.pos) ? 18 : p.pos.some((x) => slotPos(x, null) === gr.pos) ? 15 : 0); return { id: p.id, r, k: compOf(r), ovr: ovrOf(abilityAt(p, gr.pos)), out: !!((p.inj && p.inj.until > W.date) || p.ban), fit: posFit(p.pos, gr.g) }; })
      .filter((x) => x.r >= 10).sort((a, b) => b.ovr - a.ovr);
    const avail = ranked.filter((x) => !x.out).length;
    gr.list = ranked;
    gr.need = gr.slots.length;
    gr.state = avail < gr.need ? 'hole' : avail < gr.need + 1 ? 'thin' : 'ok';
  }
  return groups;
}

/** Squad planner figures: size against the registration rules, foreigners, ages, wages against the budget, expiring deals, loans. */
export function squadPlan(W, clubId) {
  const club = W.clubs[clubId]; if (!club) return null;
  const sq = club.squad.map((id) => W.players[id]).filter(Boolean);
  const rules = rulesFor(W, club.country);
  const ages = sq.map((p) => ageAt(p.born, W.date));
  const wages = sq.reduce((s, p) => s + (p.con ? p.con.wage : 0), 0);
  const end = `${W.season + 1}-06-30`;
  const expiring = sq.filter((p) => p.con && p.con.until && p.con.until <= end && !(p.con.loan && p.con.loan.fromClubId !== clubId));
  return {
    n: sq.length, max: rules.squadMax, min: rules.squadMin,
    foreign: sq.filter((p) => p.nat !== club.country).length, foreignMax: rules.foreignMax ?? null,
    avgAge: ages.length ? ages.reduce((s, x) => s + x, 0) / ages.length : 0,
    u21: ages.filter((a) => a <= 21).length, over30: ages.filter((a) => a >= 30).length,
    wages, wageBudget: club.finance ? club.finance.wageBudget || null : null,
    expiring: expiring.map((p) => p.id), expiringEnd: end,
    loansIn: sq.filter((p) => p.con && p.con.loan && p.con.loan.fromClubId !== clubId).map((p) => p.id),
    loansOut: (club.loanedOut || []).length,
    injured: sq.filter((p) => p.inj && p.inj.until > W.date).length, banned: sq.filter((p) => p.ban).length,
    value: sq.reduce((s, p) => s + (p.value || 0), 0),
  };
}

/** A loan the player is on (to or from the given club), as words for markers. */
export function loanState(p, clubId) {
  const L = p.con && p.con.loan; if (!L) return null;
  return { in: p.clubId === clubId && L.fromClubId !== clubId, until: L.until || null, from: L.fromClubId ?? null };
}

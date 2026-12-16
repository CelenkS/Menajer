// Menajer 26 — training progress history (T4): weekly attribute snapshots of the user's squad and team familiarity.
//
// Storage (W.career.prog), compact for saves (< 60 KB a season for a 30-man squad):
//   { cid, off, weeks:[date…] (≤ 156), pl:{ [pid]: { w0, at0:{attr:v}, ca:[…], ch:[[weekIdx, attr, value]…] } } }
//   weekIdx is absolute (off + position in weeks). at0 is the attribute set at week w0; ch holds only changes, so a
//   week's full attribute set is at0 with every change up to that week applied. Players who leave are dropped.
// Team familiarity history lives in club.training.fm.hist (familiarity.weekly), recorded in the same weekly step.
import { ATTR_TR, AREA_ATTR, ageOf, daysBetween } from './util.js';
import { ATTRS } from '../world/schema.js';
import * as fam from './familiarity.js';

const MAX_WEEKS = 156;

function state(W, cid) {
  W.career = W.career || {};
  let S = W.career.prog;
  if (!S || S.cid !== cid) S = W.career.prog = { cid, off: 0, weeks: [], pl: {} };
  return S;
}

/** Monday snapshot (called daily; acts on Mondays for the user's club). */
export function weekly(W) {
  const cid = W.me && W.me.clubId; if (cid == null || !W.clubs[cid]) return;
  if (!fam.isMonday(W)) return;
  snapshot(W, cid);
  fam.weekly(W, cid);
}

/** Record this week's attributes for the club's squad (idempotent per date). */
export function snapshot(W, cid) {
  const S = state(W, cid); const club = W.clubs[cid];
  if (S.weeks.length && S.weeks[S.weeks.length - 1] === W.date) return S;
  S.weeks.push(W.date);
  const idx = S.off + S.weeks.length - 1;
  const ids = new Set((club.squad || []).concat(club.youthSquad || []).map(String));
  for (const pid in S.pl) if (!ids.has(pid)) delete S.pl[pid];
  for (const pid of ids) {
    const p = W.players[pid]; if (!p || !p.at) continue;
    let R = S.pl[pid];
    if (!R) { R = S.pl[pid] = { w0: idx, at0: { ...p.at }, ca: [], ch: [], cur: { ...p.at } }; }
    else for (const a of ATTRS) { const v = p.at[a]; if (v != null && v !== R.cur[a]) { R.ch.push([idx, a, v]); R.cur[a] = v; } }
    R.ca.push(p.ca ?? null);
  }
  trim(S);
  return S;
}
function trim(S) {
  const drop = S.weeks.length - MAX_WEEKS; if (drop <= 0) return;
  S.weeks.splice(0, drop); S.off += drop;
  for (const pid in S.pl) {
    const R = S.pl[pid];
    if (R.w0 >= S.off) continue;
    const cut = S.off - R.w0;
    for (const c of R.ch) if (c[0] < S.off) R.at0[c[1]] = c[2];
    R.ch = R.ch.filter((c) => c[0] >= S.off); R.ca.splice(0, cut); R.w0 = S.off;
  }
}
/** Full attribute set of a record at absolute week index i. */
function attrsAt(R, i) { const at = { ...R.at0 }; for (const c of R.ch) { if (c[0] > i) break; at[c[1]] = c[2]; } return at; }

/** Range → absolute week index range. range: number of weeks | '4w' | '12w' | 'season' | 'all'. */
function weekRange(W, S, range) {
  const last = S.off + S.weeks.length - 1;
  if (!S.weeks.length) return [0, -1];
  let n;
  if (range === 'all') return [S.off, last];
  if (range === 'season') { const y = +W.date.slice(0, 4) - (+W.date.slice(5, 7) >= 7 ? 0 : 1); const start = `${y}-07-01`; let i = S.weeks.findIndex((d) => d >= start); if (i < 0) i = S.weeks.length - 1; return [S.off + i, last]; }
  if (typeof range === 'string' && /^\d+w$/.test(range)) n = +range.slice(0, -1); else n = Number(range) || 4;
  return [Math.max(S.off, last - n), last];
}

/**
 * Training progress over a range.
 * @returns {{from:string,to:string,weeks:number, improvers:Array, decliners:Array, players:Array, team:Object}}
 */
export function trainingProgress(W, range = '4w') {
  const cid = W.me && W.me.clubId; if (cid == null) return null;
  const S = state(W, cid);
  const [a, b] = weekRange(W, S, range);
  const players = [];
  for (const pid in S.pl) {
    const R = S.pl[pid]; const p = W.players[pid]; if (!p) continue;
    const i0 = Math.max(a, R.w0); if (i0 > b) continue;
    const A = attrsAt(R, i0), Z = attrsAt(R, b);
    const deltas = {}; let tot = 0;
    for (const k in Z) { const d = (Z[k] ?? 0) - (A[k] ?? 0); if (d) { deltas[k] = d; tot += d; } }
    const ca0 = R.ca[i0 - R.w0], ca1 = R.ca[b - R.w0];
    const top = Object.entries(deltas).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 4).map(([k, d]) => ({ attr: k, name: ATTR_TR[k] || k, d }));
    players.push({ pid: +pid, name: p.name, pos: (p.pos || [])[0], age: ageOf(W, p), ca: { from: ca0, to: ca1, d: ca1 != null && ca0 != null ? ca1 - ca0 : 0 }, sum: tot, deltas, top, since: S.weeks[i0 - S.off] });
  }
  const score = (x) => x.ca.d * 2 + x.sum * 0.5;
  const improvers = players.filter((x) => score(x) > 0).sort((x, y) => score(y) - score(x)).slice(0, 5);
  const decliners = players.filter((x) => score(x) < 0).sort((x, y) => score(x) - score(y)).slice(0, 5);
  // team familiarity trend from the weekly history
  const club = W.clubs[cid]; const H = (club.training && club.training.fm && club.training.fm.hist) || [];
  const from = S.weeks[a - S.off] || W.date, to = S.weeks[b - S.off] || W.date;
  const hs = H.filter((h) => h[0] >= from && h[0] <= to);
  const h0 = hs[0], h1 = hs[hs.length - 1];
  const areas = fam.AREA_DEF.map((d, i) => ({ id: d.id, name: d.n, from: h0 ? h0[2 + i] : null, to: h1 ? h1[2 + i] : null, d: h0 && h1 ? h1[2 + i] - h0[2 + i] : 0 }));
  const ri = 2 + fam.AREA_IDS.length;
  areas.push({ id: 'roles', name: 'Oyuncu rolleri', from: h0 ? h0[ri] : null, to: h1 ? h1[ri] : null, d: h0 && h1 && h0[ri] != null && h1[ri] != null ? h1[ri] - h0[ri] : 0 });
  return {
    from, to, weeks: b - a, range,
    improvers, decliners,
    players: players.sort((x, y) => score(y) - score(x)),
    team: { attrAreas: attrAreas(W, S, a, b), overall: { from: h0 ? h0[1] : null, to: h1 ? h1[1] : null, d: h0 && h1 ? h1[1] - h0[1] : 0 }, areas, history: hs.map((h) => ({ date: h[0], v: h[1] })) },
  };
}

const ATTR_AREAS = [['attack', 'Hücum'], ['technical', 'Teknik'], ['defence', 'Savunma'], ['physical', 'Fiziksel'], ['mental', 'Zihinsel'], ['gk', 'Kalecilik']];
/** Squad average per attribute area per week (outfield players; Kalecilik: goalkeepers) → [{id, name, series:[{date, v}]}]. */
function attrAreas(W, S, a, b) {
  const out = ATTR_AREAS.map(([id, name]) => ({ id, name, series: [] }));
  const recs = Object.entries(S.pl).map(([pid, R]) => ({ R, gk: ((W.players[pid] && W.players[pid].pos) || [])[0] === 'GK', at: null, ci: 0 }));
  for (let i = a; i <= b; i++) {
    const acc = out.map(() => [0, 0]);
    for (const x of recs) {
      if (i < x.R.w0 || i - x.R.w0 >= x.R.ca.length) continue;
      if (!x.at) x.at = { ...x.R.at0 };
      while (x.ci < x.R.ch.length && x.R.ch[x.ci][0] <= i) { x.at[x.R.ch[x.ci][1]] = x.R.ch[x.ci][2]; x.ci++; }
      ATTR_AREAS.forEach(([id], j) => {
        if ((id === 'gk') !== x.gk) return;
        const ks = AREA_ATTR[id]; let s = 0; for (const k of ks) s += x.at[k] || 0;
        acc[j][0] += s / ks.length; acc[j][1]++;
      });
    }
    out.forEach((o, j) => o.series.push({ date: S.weeks[i - S.off], v: acc[j][1] ? Math.round(acc[j][0] / acc[j][1] * 10) / 10 : null }));
  }
  return out;
}

/** Attribute history of one player for charts: weekly dates, CA and each attribute per week, plus the change list. */
export function playerProgress(W, pid) {
  const cid = W.me && W.me.clubId; const p = W.players[pid]; if (cid == null || !p) return null;
  const S = state(W, cid); const R = S.pl[pid];
  if (!R) return { pid: +pid, name: p.name, weeks: [], ca: [], attrs: {}, changes: [] };
  const n = R.ca.length; const weeks = S.weeks.slice(R.w0 - S.off, R.w0 - S.off + n);
  const attrs = {}; const cur = { ...R.at0 };
  for (const k in cur) attrs[k] = [];
  let ci = 0;
  for (let i = 0; i < n; i++) {
    const wi = R.w0 + i;
    while (ci < R.ch.length && R.ch[ci][0] <= wi) { cur[R.ch[ci][1]] = R.ch[ci][2]; if (!attrs[R.ch[ci][1]]) attrs[R.ch[ci][1]] = new Array(i).fill(null); ci++; }
    for (const k in attrs) attrs[k].push(cur[k] ?? null);
  }
  const prev = { ...R.at0 }; const changes = [];
  for (const [wi, k, v] of R.ch) { changes.push({ date: S.weeks[wi - S.off], attr: k, name: ATTR_TR[k] || k, from: prev[k] ?? null, to: v }); prev[k] = v; }
  return { pid: +pid, name: p.name, weeks, ca: R.ca.slice(), attrs, changes, since: weeks[0] || null, days: weeks[0] ? daysBetween(weeks[0], W.date) : 0 };
}

/**
 * Season awards (T1): per top-tier league — Gol Kralı, Asist Kralı, Sezonun Oyuncusu, Sezonun Genç Oyuncusu,
 * Sezonun Kalecisi, Sezonun Teknik Direktörü, Sezonun Takımı (4-3-3); world — Yılın Futbolcusu (Altın Top equivalent)
 * and Altın Ayakkabı (top scorer across leagues, weighted by league strength).
 * Uses p.stats[season] (apps, g, a, min, rSum, rN, cs, byComp) maintained by game/results.js.
 * @module season/awards
 */
import { ageOn } from '../core/util.js';

const POS_GROUP = pos => (pos === 'GK' ? 'GK' : /^(DL|DC|DR|WBL|WBR)$/.test(pos) ? 'D' : /^(DM|ML|MC|MR|AMC)$/.test(pos) ? 'M' : 'A');

export function giveAwards(W) {
  const Y = W.season, out = { season: Y, leagues: {}, world: {} };
  const byLeague = new Map();
  for (const id in W.players) {
    const p = W.players[id], s = p.stats && p.stats[Y];
    if (!s || !s.byComp || p.clubId == null) continue;
    const club = W.clubs[p.clubId]; const lid = club && club.compId;
    const ls = lid != null && s.byComp[lid];
    if (!ls || !ls.apps) continue;
    (byLeague.get(lid) || byLeague.set(lid, []).get(lid)).push({ p, s, ls, avg: s.rN ? s.rSum / s.rN / 10 : 6.5 });
  }
  const strength = {};
  for (const [lid, list] of byLeague) {
    const comp = W.comps[lid];
    const top = list.slice().sort((a, b) => b.p.ca - a.p.ca).slice(0, 60);
    strength[lid] = top.reduce((x, y) => x + y.p.ca, 0) / Math.max(1, top.length);
    if (comp.tier !== 1) continue;
    const games = (comp.teams.length - 1) * (comp.format.rr === 1 ? 1 : 2);
    const regular = list.filter(x => x.ls.apps >= games * 0.45);
    const posOf = x => POS_GROUP(x.p.pos[0]);
    const champ = comp.table[0] && comp.table[0].clubId;
    const score = x => x.avg + (x.ls.g || 0) * 0.025 + (x.ls.a || 0) * 0.015 + (x.p.clubId === champ ? 0.12 : 0);
    const pick = (arr, key) => { let b = null, bv = -Infinity; for (const x of arr) { const v = key(x); if (v > bv) { bv = v; b = x; } } return b; };
    const a = {};
    const sc = pick(list, x => (x.ls.g || 0) * 1000 - (x.ls.min || 0) / 100); if (sc && sc.ls.g) a.topScorer = { playerId: sc.p.id, name: sc.p.name, clubId: sc.p.clubId, n: sc.ls.g };
    const as = pick(list, x => (x.ls.a || 0) * 1000 - (x.ls.min || 0) / 100); if (as && as.ls.a) a.topAssists = { playerId: as.p.id, name: as.p.name, clubId: as.p.clubId, n: as.ls.a };
    const best = pick(regular, score); if (best) a.player = { playerId: best.p.id, name: best.p.name, clubId: best.p.clubId, avg: +best.avg.toFixed(2) };
    const young = pick(regular.filter(x => ageOn(x.p.born, W.date) <= 21), score); if (young) a.young = { playerId: young.p.id, name: young.p.name, clubId: young.p.clubId, avg: +young.avg.toFixed(2) };
    const gk = pick(regular.filter(x => x.p.pos[0] === 'GK'), x => x.avg + (x.s.cs || 0) * 0.02); if (gk) a.goalkeeper = { playerId: gk.p.id, name: gk.p.name, clubId: gk.p.clubId, cs: gk.s.cs || 0 };
    // manager: champion's manager unless someone beat expectations by far more
    let mgr = null, mBest = -99;
    for (const r of comp.table) {
      const club = W.clubs[r.clubId]; if (club.managerId == null) continue;
      const exp = club.board && club.board.expectation && club.board.expectation.pos ? club.board.expectation.pos : (club.board?.expectation?.league ?? r.pos);
      const v = (exp - r.pos) / comp.teams.length * 10 + (r.pos === 1 ? 4 : 0);
      if (v > mBest) { mBest = v; mgr = { personId: club.managerId, name: W.people[club.managerId]?.name, clubId: club.id, pos: r.pos }; }
    }
    if (mgr) a.manager = mgr;
    // team of the season 4-3-3
    const need = { GK: 1, D: 4, M: 3, A: 3 }, team = [];
    for (const x of regular) x.sc = score(x);
    for (const g of ['GK', 'D', 'M', 'A']) team.push(...regular.filter(x => posOf(x) === g).sort((x, y) => y.sc - x.sc).slice(0, need[g]).map(x => x.p.id));
    a.team = team; a.tn = team.map((id) => W.players[id].name); // names stay readable after players retire
    out.leagues[lid] = a;
    for (const [k, v] of Object.entries(a)) if (v && v.playerId != null) honour(W.players[v.playerId], { season: Y, award: k, compId: lid });
    for (const pid of team) honour(W.players[pid], { season: Y, award: 'team', compId: lid });
  }
  // world awards: rating × league strength × team success
  const all = [];
  for (const [lid, list] of byLeague) for (const x of list) if (x.s.apps >= 25) all.push({ x, lid });
  const tro = trophyCounts(W);
  for (const e of all) e.w = e.x.avg * (strength[e.lid] / 150) + (e.x.s.g || 0) * 0.01 + (e.x.s.a || 0) * 0.006 + ((tro.get(e.x.p.clubId) || 0) * 0.08);
  const gold = all.sort((a, b) => b.w - a.w).slice(0, 10);
  if (gold.length) { out.world.ballon = gold.map(({ x }) => ({ playerId: x.p.id, name: x.p.name, clubId: x.p.clubId })); honour(gold[0].x.p, { season: Y, award: 'ballon' }); }
  const shoe = all.slice().sort((a, b) => (b.x.ls.g || 0) * strength[b.lid] - (a.x.ls.g || 0) * strength[a.lid])[0];
  if (shoe && shoe.x.ls.g) { out.world.boot = { playerId: shoe.x.p.id, name: shoe.x.p.name, clubId: shoe.x.p.clubId, n: shoe.x.ls.g }; honour(shoe.x.p, { season: Y, award: 'boot' }); }
  return out;
}
function honour(p, h) { if (!p) return; p.ext = p.ext || {}; (p.ext.honours ||= []).push(h); }
function trophyCounts(W) {
  const m = new Map();
  for (const c of Object.values(W.comps)) if (c.active && c.winner != null && c.season === W.season && c.kind !== 'supercup') m.set(c.winner, (m.get(c.winner) || 0) + (c.kind === 'continental' ? 2 : 1));
  return m;
}
export const AWARD_LABEL = { topScorer: 'Gol Kralı', topAssists: 'Asist Kralı', player: 'Sezonun Oyuncusu', young: 'Sezonun Genç Oyuncusu', goalkeeper: 'Sezonun Kalecisi',
  manager: 'Sezonun Teknik Direktörü', team: 'Sezonun Takımı', ballon: 'Yılın Futbolcusu', boot: 'Altın Ayakkabı' };

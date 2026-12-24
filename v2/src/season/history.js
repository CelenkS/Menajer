import { achieve } from '../core/achieve.js';
/**
 * Season history & records (T1). W.history.seasons[] keeps a compact archive per season:
 *   { season, label, leagues: {compKey: {compId, name, champion, runnerUp, rows:[[clubId,p,w,d,l,gf,ga,pts]]}},
 *     cups: {compKey: {winner, runnerUp}}, continental: {key: {winner, runnerUp}}, awards, moves }
 * Clubs get club.hist [{season, compKey, tier, pos, pts}] and club.trophies {compKey: [seasons]}.
 * Records: most points / most goals in a league season, biggest wins per country (season/run.js), all-time champions.
 * @module season/history
 */
import { seasonLabel } from '../core/time.js';

export function recordHistory(W, finals, awards) {
  const Y = W.season;
  const rec = { season: Y, label: seasonLabel(Y), leagues: {}, cups: {}, continental: {}, awards, moves: (W.cal.moves || []).map(m => [m.club, m.dir]) };
  const R = W.history.records;
  for (const c of Object.values(W.comps)) {
    if (!c.active || c.season !== Y) continue;
    if (c.kind === 'league') {
      const rows = c.table.map(r => [r.clubId, r.p, r.w, r.d, r.l, r.gf, r.ga, r.pts]);
      rec.leagues[c.key] = { compId: c.id, name: c.name, champion: c.table[0]?.clubId ?? null, runnerUp: c.table[1]?.clubId ?? null, rows };
      for (const r of c.table) {
        const club = W.clubs[r.clubId];
        club.hist.push({ season: Y, compKey: c.key, tier: c.tier, pos: r.pos, pts: r.pts, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga });
        if (club.hist.length > 60) club.hist.shift();
      }
      if (c.table[0]) trophy(W, c.table[0].clubId, c.key, Y);
      const top = c.table[0];
      if (top) {
        const kp = 'mostPts:' + c.key, kg = 'mostGoals:' + c.key;
        if (!R[kp] || top.pts > R[kp].pts) R[kp] = { pts: top.pts, clubId: top.clubId, season: Y };
        const mg = c.table.reduce((a, b) => (b.gf > a.gf ? b : a), c.table[0]);
        if (!R[kg] || mg.gf > R[kg].gf) R[kg] = { gf: mg.gf, clubId: mg.clubId, season: Y };
      }
    } else if (c.winner != null) {
      const fin = c.stages[c.stages.length - 1], tie = fin && fin.ties && fin.ties[0];
      const runnerUp = tie ? (tie.winner === tie.a ? tie.b : tie.a) : null;
      const bucket = c.kind === 'continental' ? rec.continental : rec.cups;
      bucket[c.key] = { compId: c.id, name: c.name, winner: c.winner, runnerUp };
      if (c.kind !== 'playoff') trophy(W, c.winner, c.key, Y);
    }
  }
  // individual season records (goals in a league season)
  if (awards) for (const lid in awards.leagues) {
    const a = awards.leagues[lid], key = 'scorer:' + W.comps[lid].key;
    if (a.topScorer && (!R[key] || a.topScorer.n > R[key].n)) R[key] = { ...a.topScorer, season: Y };
  }
  W.history.seasons.push(rec);
  return rec;
}
function trophy(W, clubId, key, Y) {
  const c = W.clubs[clubId]; if (!c) return;
  if (W.me && clubId === W.me.clubId) { const k = W.comps && Object.values(W.comps).find(x => x.key === key); achieve(k && k.kind === 'league' ? 'TITLE' : k && k.kind === 'continental' ? 'CONTINENTAL' : 'CUP'); }
  (c.trophies[key] ||= []).push(Y);
}

/** All-time winners of a competition key: [{season, clubId}] */
export function winners(W, key) {
  const out = [];
  for (const s of W.history.seasons) {
    const x = s.leagues[key] ? s.leagues[key].champion : (s.cups[key] || s.continental[key] || {}).winner;
    if (x != null) out.push({ season: s.season, clubId: x });
  }
  return out;
}

/** Older saves kept only player ids with awards and records: add the names while they can still be found
 * (the world, the retired list, the transfer log), so a player who has since left the world keeps his name. */
export function backfillNames(W) {
  if (!W.history) return 0;
  const log = (W.transfers && W.transfers.log) || [], ret = (W.career && W.career.retired) || [];
  const nameOf = (id) => { if (id == null) return null; const p = W.players[id]; if (p) return p.name; const r = ret.find((x) => x.id === id); if (r) return r.name; for (let i = log.length - 1; i >= 0; i--) if (log[i].pid === id && log[i].name) return log[i].name; return null; };
  let n = 0; const fix = (x) => { if (x && x.playerId != null && !x.name) { const nm = nameOf(x.playerId); if (nm) { x.name = nm; n++; } } };
  for (const k in W.history.records || {}) fix(W.history.records[k]);
  for (const s of W.history.seasons || []) {
    const A = s.awards; if (!A) continue;
    for (const lid in A.leagues || {}) { const a = A.leagues[lid]; for (const k in a) if (k !== 'team' && k !== 'tn') fix(a[k]);
      if (a.manager && !a.manager.name && W.people[a.manager.personId]) { a.manager.name = W.people[a.manager.personId].name; n++; }
      if (Array.isArray(a.team) && !a.tn) { const tn = a.team.map(nameOf); if (tn.some(Boolean)) { a.tn = tn; n++; } } }
    if (A.world) { for (const x of A.world.ballon || []) fix(x); fix(A.world.boot); }
  }
  return n;
}

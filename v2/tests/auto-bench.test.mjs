// The assistant names the bench whenever it builds the XI: a hire by job offer (inherited XI), "En iyi 11" finishing a
// partly picked XI, and the match-day copy of a saved XI without substitutes. A bench the user picked is kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sel, act } from '../src/game/ui-port.js';
import * as jobs from '../src/career/jobs.js';
import { matchTactics, availablePlayers, xiComplete } from '../src/game/tactics.js';
import { lineupOf } from '../src/game/results.js';
import { unavailable } from '../src/game/selectors.js';

const wantBench = (W, cid, t) => Math.min(9, availablePlayers(W, cid).filter(p => !t.slots.some(s => s.pid === p.id)).length);
function checkBench(W, cid, t, label) {
  assert.ok(xiComplete(t), `${label}: XI complete`);
  assert.equal(t.bench.length, wantBench(W, cid, t), `${label}: full bench`);
  const p0 = W.players[t.bench[0]];
  if (availablePlayers(W, cid).some(p => p.pos[0] === 'GK' && !t.slots.some(s => s.pid === p.id))) assert.equal(p0.pos[0], 'GK', `${label}: keeper first`);
  for (const id of t.bench) { assert.ok(!t.slots.some(s => s.pid === id), `${label}: bench player not in XI`); assert.ok(!unavailable(W, W.players[id]), `${label}: bench player available`); }
  assert.equal(new Set(t.bench).size, t.bench.length, `${label}: no duplicates`);
}

test('auto bench: job-offer hire, best XI, match-day copy; a picked bench is kept', { timeout: 300000 }, async () => {
  await act.newCareer({ mode: 'virtual', seed: 5, manager: { name: 'Ege Aksoy', nat: 'TR', lic: 'b' } });
  const W = sel.world();
  assert.ok((await act.startUnemployed({ name: 'Ege Aksoy', nat: 'TR', lic: 'B', past: 'semi' })).ok);
  const mk = sel.jobMarket({ reachable: true });
  const o = jobs.offerToUser(W, sel.game().ctx, mk.rows[0].clubId, 'approach');
  assert.ok(act.acceptOffer(o.id).ok);
  const cid = W.me.clubId; const c = W.clubs[cid];
  // the hire brings the predecessor's system with the best XI: the bench is filled too
  checkBench(W, cid, c.tactics, 'job-offer hire');
  checkBench(W, cid, sel.tactics(), 'tactics screen');

  // a saved XI with no bench (older save, or emptied by hand) still goes into a match with substitutes
  c.tactics.bench = [];
  const mt = matchTactics(W, cid);
  checkBench(W, cid, mt, 'match-day copy');
  assert.equal(c.tactics.bench.length, 0, 'the saved tactic is not changed by the match-day copy');
  assert.ok(lineupOf(W, cid, null).bench.length > 0, 'fast model lineup has substitutes');

  // "En iyi 11" finishing a partly picked XI names the bench as well
  for (const s of c.tactics.slots) if (s.slot !== 'GK') s.pid = null;
  act.applyBestXI();
  if (xiComplete(c.tactics)) checkBench(W, cid, c.tactics, 'best XI from a partial XI');

  // a bench the user picked is kept as it is
  act.fillXI();
  const mine = c.tactics.bench.slice(0, 3); c.tactics.bench = mine.slice();
  act.applyBestXI(); act.fillXI();
  assert.deepEqual(c.tactics.bench.slice(0, 3), mine, 'picked bench kept');
  assert.deepEqual(matchTactics(W, cid).bench, mine, 'picked bench used on match day');
});

test('auto bench: new-career wizard club, assistant builds the XI', { timeout: 300000 }, async () => {
  await act.newCareer({ mode: 'virtual', seed: 21, manager: { name: 'Deniz Yalçın', nat: 'TR', lic: 'pro' } });
  const W = sel.world();
  const club = Object.values(W.clubs).filter(c => c.compId != null && W.comps[c.compId].tier === 1).sort((a, b) => b.rep - a.rep)[3];
  assert.ok(await act.takeJob(club.id, { lic: 'pro', tactics: { formation: '4-3-3', patch: {} } }));
  assert.equal(club.tactics.bench.length, 0, 'blank setup before onboarding');
  act.applyBestXI(); checkBench(W, club.id, club.tactics, 'En iyi 11');
  for (const s of club.tactics.slots) s.pid = null; club.tactics.bench = [];
  act.skipOnboarding(); checkBench(W, club.id, club.tactics, 'Yardımcıma bırak');
  for (const s of club.tactics.slots) s.pid = null; club.tactics.bench = [];
  act.fillXI(); checkBench(W, club.id, club.tactics, 'Yardımcım doldursun');
  // Devam with an empty XI: the match-day engine input carries a full bench
  for (const s of club.tactics.slots) s.pid = null; club.tactics.bench = [];
  const f = Object.values(W.fixtures).filter(x => (x.home === club.id || x.away === club.id) && !x.played).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const eo = sel.game().engineOptions(f.id); const side = f.home === club.id ? eo.home : eo.away;
  assert.equal(side.xi.length, 11); assert.equal(side.bench.length, 9, 'engine input bench');
});

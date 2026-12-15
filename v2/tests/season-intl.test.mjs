// T1 national teams: qualifiers in the breaks, summer tournament, caps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCareer } from '../src/game/game.js';
import { openStore } from '../src/core/store.js';
import { loadData } from '../src/world/data.js';
import { inIntlBreak } from '../src/core/time.js';

test('national teams: one season of qualifiers, friendlies and a summer tournament', { timeout: 300000 }, async () => {
  const data = await loadData();
  const game = await newCareer({ mode: 'virtual', seed: 21, manager: { name: 'Test Hoca', nat: 'TR' }, store: await openStore({ backend: 'memory' }), slot: 's', data, career: false });
  const W = game.W;
  const Y = W.season;
  let cal = W.cal;
  while (W.date < `${Y + 1}-06-29`) game.continue({ maxDays: 5, autoMatch: true });
  const ms = Object.values(W.intl.matches).filter(m => m.season === Y);
  assert.ok(Object.values(W.intl.teams).filter(t => t.active).length >= 40);
  for (const m of ms) {
    assert.ok(m.result, `unplayed ${m.id} ${m.date}`);
    if (m.kind !== 'tour') assert.ok(inIntlBreak(cal, m.date), `${m.kind} outside a break: ${m.date}`);
  }
  const cur = W.intl.cur;
  assert.ok(cur.qualified, `not resolved: date ${W.date} season ${W.season} cur ${cur.season} ${cur.name}`);
  assert.equal(cur.qualified.length, cur.size);
  assert.equal(new Set(cur.qualified).size, cur.size);
  assert.ok(cur.tour.winner && cur.tour.runnerUp && cur.tour.winner !== cur.tour.runnerUp);
  assert.equal(W.intl.history.length, 1);
  const capped = Object.values(W.players).filter(p => p.ext && p.ext.intl && p.ext.intl.caps > 0);
  assert.ok(capped.length > 500);
  const gpm = ms.reduce((s, m) => s + m.result.hg + m.result.ag, 0) / ms.length;
  assert.ok(gpm > 2 && gpm < 3.4, `goals per match ${gpm}`);
});

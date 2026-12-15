// T1 game loop with the career layer (T4): new career, continue stops, quick match, save/load roundtrip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCareer, loadCareer } from '../src/game/game.js';
import { openStore } from '../src/core/store.js';
import { loadData } from '../src/world/data.js';
import { validate } from '../src/world/schema.js';

test('career: continue → match → quick → save/load', { timeout: 300000 }, async () => {
  const data = await loadData();
  const store = await openStore({ backend: 'memory' });
  const game = await newCareer({ mode: 'real', seed: 5, clubName: 'Galatasaray', manager: { name: 'Test Hoca', nat: 'TR' }, store, slot: 'slot1', data });
  const W = game.W;
  assert.ok(W.me.clubId != null && W.clubs[W.me.clubId].managerId === W.me.personId);
  assert.equal(game.continue().stop, 'onboarding');
  W.ui.onboarding.done = true;
  let r, matches = 0;
  for (let i = 0; i < 40 && matches < 2; i++) {
    r = game.continue({ maxDays: 60 });
    assert.ok(['match', 'mail', 'offer', 'day', 'seasonEnd'].includes(r.stop), r.stop);
    if (r.mail && r.mail.stop) { assert.ok(r.mail.stop, 'only stopping mail stops'); r.mail.read = true; }
    if (r.stop === 'match') { assert.equal(r.fixture.date, W.date); game.quickMatch(r.fixture.id); assert.ok(W.fixtures[r.fixture.id].result); matches++; }
  }
  assert.equal(matches, 2);
  assert.deepEqual(validate(W), []);
  await game.save();
  const g2 = await loadCareer('slot1', { store, data });
  assert.equal(g2.W.date, W.date);
  assert.equal(Object.keys(g2.W.players).length, Object.keys(W.players).length);
  assert.deepEqual(g2.W.comps[W.clubs[W.me.clubId].compId].table, W.comps[W.clubs[W.me.clubId].compId].table);
  const r2 = g2.continue({ maxDays: 3 });
  assert.ok(r2.stop);
});

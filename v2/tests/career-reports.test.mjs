// Weekly training report and monthly board assessment reach the user's inbox with the data the inbox renders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCareer } from '../src/game/game.js';
import { openStore } from '../src/core/store.js';
import { loadData } from '../src/world/data.js';

test('reports: weekly training report and monthly board review', { timeout: 400000 }, async () => {
  const data = await loadData();
  const store = await openStore({ backend: 'memory' });
  const game = await newCareer({ mode: 'real', seed: 7, clubName: 'Galatasaray', manager: { name: 'Test Hoca', nat: 'TR' }, store, slot: 'slot1', data });
  const W = game.W;
  game.continue(); W.ui.onboarding.done = true;
  const has = (k) => (W.inbox || []).filter((m) => m.kind === k);
  for (let i = 0; i < 120 && !(has('review').length && has('training').length >= 2); i++) {
    const r = game.continue({ maxDays: 60 });
    if (r.mail && r.mail.stop) r.mail.read = true;
    if (r.stop === 'match') game.quickMatch(r.fixture.id);
    if (r.stop === 'seasonEnd') break;
  }
  const tr = has('training'); const rv = has('review');
  assert.ok(tr.length >= 2, 'training reports');
  const t = tr[tr.length - 1].training;
  assert.ok(t.avg >= 1 && t.avg <= 10);
  assert.equal(t.best.length, 5); assert.equal(t.worst.length, 5);
  for (const x of [...t.best, ...t.worst]) { assert.ok(W.players[x.pid], 'known player'); assert.ok(x.r >= 1 && x.r <= 10); }
  assert.ok(t.best[0].r >= t.worst[0].r);
  assert.ok(!tr.some((m) => m.stop), 'reports never stop Devam');
  assert.ok(rv.length >= 1, 'board review');
  const v = rv[0].review;
  assert.ok(v.overall && v.overall.text && /^[A-E]/.test(v.overall.grade));
  assert.ok(v.items.length >= 3);
  for (const it of v.items) { assert.ok(/^[A-E][+]?$/.test(it.grade), it.grade); assert.ok(it.text.length > 10); }
  assert.ok(!rv[0].stop);
});

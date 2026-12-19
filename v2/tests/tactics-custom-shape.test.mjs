import test from 'node:test';
import assert from 'node:assert/strict';
import { sel, act } from '../src/game/ui-port.js';
import { buildShape, FORMATIONS } from '../src/match/roles.js';

test('buildShape: names lines, back to front', () => {
  const s = buildShape(['GK', 'DCL', 'DC', 'DCR', 'WBL', 'MCL', 'MCR', 'WBR', 'AML', 'ST', 'AMR']);
  assert.equal(s.name, '3-4-3 özel'); assert.equal(s.defs.length, 11); assert.equal(s.defs[0].slot, 'GK');
  assert.equal(buildShape(['GK', 'DL', 'DCL', 'DCR']), null);
});

test('moveSlot: back four to back three, a custom shape that plays', { timeout: 300000 }, async () => {
  await act.newCareer({ mode: 'virtual', seed: 7, manager: { name: 'Test Hoca', nat: 'TR', lic: 'pro' } });
  const W = sel.world();
  const club = Object.values(W.clubs).filter(c => c.compId != null && W.comps[c.compId].tier === 1).sort((a, b) => b.rep - a.rep)[5];
  assert.ok(await act.takeJob(club.id, { lic: 'pro' }));
  act.setFormation('4-4-2');
  const pid = sel.tactics().slots.find(s => s.slot === 'DL').pid;
  assert.equal(act.moveSlot('GK', 'DM').ok, false);
  assert.equal(act.moveSlot('DL', 'DCR').ok, false); // occupied
  const r = act.moveSlot('DL', 'AMC');
  assert.ok(r.ok, r.msg);
  const t = sel.tactics();
  assert.equal(t.formation, '3-4-1-2 özel');
  assert.ok(FORMATIONS[t.formation]);
  assert.equal(t.slots.find(s => s.slot === 'AMC').pid, pid);
  assert.ok(t.slots.every(s => s.ip && s.oop));
  assert.equal(t.shape.name, t.formation);
  // moving back to a stock spot set gives the stock name again
  const r2 = act.moveSlot('AMC', 'DL'); assert.ok(r2.ok); assert.equal(sel.tactics().formation, '4-4-2'); assert.ok(!sel.tactics().shape);
  act.moveSlot('DL', 'AMC');
  for (let i = 0; i < 6; i++) { const x = await act.cont({ ignoreOnboarding: true, autoMatch: true, maxDays: 21 }); if (x.stop === 'gameOver') break; }
  assert.equal(sel.tactics().formation, '3-4-1-2 özel');
});

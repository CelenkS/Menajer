// Tactics, roles and formations: normalisation, parameter direction, costs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultTactics, normTactics, teamParams, aiTactics, SHOUTS, PLAYER_INSTR } from '../src/match/tactics.js';
import { FORMATIONS, ROLES, DEFAULT_ROLE } from '../src/match/roles.js';
import { makeRng } from '../src/match/geom.js';

test('every formation has 11 slots incl. one GK and valid default roles', () => {
  for (const [id, slots] of Object.entries(FORMATIONS)) {
    assert.equal(slots.length, 11, id);
    assert.equal(slots.filter((s) => s.g === 'GK').length, 1, id);
    for (const s of slots) assert.ok(ROLES[DEFAULT_ROLE[s.g][0]], `${id} ${s.slot}`);
  }
});

test('normTactics clamps and fills', () => {
  const t = normTactics({ formation: 'nope', mentality: 9, tempo: -3, cross: 7, marking: 'x', slots: [{ role: 'sk', duty: 'at' }] });
  assert.equal(t.formation, '4-2-3-1'); assert.equal(t.mentality, 5); assert.equal(t.tempo, 1); assert.equal(t.cross, 2); assert.equal(t.marking, 'zonal');
  assert.equal(t.slots.length, 11); assert.equal(t.slots[0].role, 'sk');
});

test('mentality moves risk and bodies forward in the right direction; defensive does not worsen passing', () => {
  const p1 = teamParams(normTactics({ mentality: 1 })), p3 = teamParams(normTactics({ mentality: 3 })), p5 = teamParams(normTactics({ mentality: 5 }));
  assert.ok(p1.risk < p3.risk && p3.risk < p5.risk);
  assert.ok(p1.push < p3.push && p3.push < p5.push);
  assert.ok(p1.passErr <= p3.passErr, 'defensive mentality must not raise pass error');
});

test('each instruction carries a cost as well as a benefit', () => {
  const b = teamParams(normTactics({}));
  const hiPress = teamParams(normTactics({ press: 3 }));
  assert.ok(hiPress.pressDist < b.pressDist && hiPress.staminaP > b.staminaP); // closer pressing, more running
  const fast = teamParams(normTactics({ tempo: 3 }));
  assert.ok(fast.hold < b.hold && fast.passErr > b.passErr && fast.staminaT > b.staminaT);
  const hard = teamParams(normTactics({ tackle: 3 }));
  assert.ok(hard.tackleWin > b.tackleWin && hard.foulMul > b.foulMul);
  const high = teamParams(normTactics({ line: 3 }));
  assert.ok(high.lineX > b.lineX);
});

test('aiTactics is deterministic for a seeded rng and always valid', () => {
  const a = aiTactics({ style: 'counter', rel: 2, rng: makeRng(5) });
  const b = aiTactics({ style: 'counter', rel: 2, rng: makeRng(5) });
  assert.deepEqual(a, b);
  for (const st of ['possession', 'counter', 'pressing', 'wing', 'balanced', 'defensive', undefined]) {
    const t = aiTactics({ style: st, rel: 0, rng: makeRng(st || 'x') });
    assert.ok(FORMATIONS[t.formation]);
  }
});

test('shouts and player instructions are defined with Turkish labels', () => {
  for (const s of Object.values(SHOUTS)) assert.ok(s.name && s.dur > 0);
  assert.ok(Object.keys(PLAYER_INSTR).length >= 8);
});

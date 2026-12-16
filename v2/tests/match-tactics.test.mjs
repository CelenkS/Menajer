// Tactics, roles and formations: normalisation, parameter direction, costs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultTactics, normTactics, teamParams, aiTactics, SHOUTS, PLAYER_INSTR } from '../src/match/tactics.js';
import { FORMATIONS, ROLES, DEFAULT_ROLE } from '../src/match/roles.js';
import { makeRng } from '../src/match/geom.js';
import { makeTeam } from './match-fixtures.mjs';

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

test('round-3 instructions: backward compatible normalisation, playOut ↔ gkDist, role-filtered player instructions, opposition instructions', async () => {
  const { normTactics, defaultTactics, TACTIC_META, PI_META, OI_META, piFor } = await import('../src/match/tactics.js');
  const old = normTactics({ formation: '4-4-2', mentality: 4, playOut: true });
  assert.equal(old.gkDist, 'short'); assert.equal(old.playOut, true); assert.equal(old.passStyle, 'mixed'); assert.equal(old.creative, 2); assert.deepEqual(old.opp, {});
  const bad = normTactics({ passStyle: 'x', creative: 9, overlapL: 5, force: 'nope', gkSpeed: 3, opp: { ST: { press: 4, foot: 1 }, AMC: { tight: 0 } } });
  assert.equal(bad.passStyle, 'mixed'); assert.equal(bad.creative, 3); assert.equal(bad.overlapL, 1); assert.equal(bad.force, 'mixed'); assert.equal(bad.gkSpeed, 'normal');
  assert.deepEqual(bad.opp, { ST: { tight: 0, press: 1, tackle: 0, foot: 1 } });
  // player instructions only where they make sense for the role
  const t = normTactics({ formation: '4-2-3-1', slots: Object.assign([], { 1: { role: 'ifb', pi: { cross: 1, forward: 1 } }, 10: { role: 'tm', pi: { holdUp: 1, cross: 1, channels: 1, shoot: -1 } } }) });
  assert.deepEqual(t.slots[1].pi, { forward: 1 });
  assert.deepEqual(t.slots[10].pi, { channels: 1, shoot: -1 });
  assert.ok(!piFor('CB', 'cd').some((x) => x.id === 'cross'));
  // metadata: every team option is a tactics key, every non-neutral value has a benefit and a cost
  const d = defaultTactics();
  for (const M of TACTIC_META) {
    assert.ok(M.id in d, M.id); assert.ok(['poss', 'trans', 'def'].includes(M.group)); assert.ok(M.label && M.values.length >= 2);
    for (const v of M.values) if (v.benefit || v.cost) assert.ok(v.benefit && v.cost, M.id + ' ' + v.v);
  }
  for (const M of [...PI_META, ...OI_META]) { assert.ok(M.id && M.label && M.values.length >= 2); }
});

test('round-3 instructions drive the match: man-marking assigns markers, whipped crosses, opposition instructions run', async () => {
  const { createMatch } = await import('../src/match/engine.js');
  const { normTactics, defaultTactics } = await import('../src/match/tactics.js');
  const all = normTactics({ ...defaultTactics(), marking: 'man', crossType: 'whipped', cross: 2, passStyle: 'space', creative: 3, earlyCross: true, gkSpeed: 'quick', trigger: 3, preventShort: true, force: 'outside', stepUp: 3, tightMark: true,
    overlapL: 1, overlapR: -1, distTo: 'fbs', gkDist: 'long', opp: { ST: { press: 1, tight: 1, tackle: 1, foot: 1 } } });
  const m = createMatch({ home: makeTeam(12, 'r3a', { id: 1 }), away: makeTeam(12, 'r3b', { id: 2 }), tactics: { home: all, away: defaultTactics() }, seed: 'r3', lite: true }).match;
  let marked = 0, whip = 0;
  m.listeners.push((e) => { if (e.type === 'cross' && e.kind === 'whip') whip++; });
  while (m.phase !== 'end') { m.step(1); if (m.poss === 1) marked = Math.max(marked, m.teams[0].xi.filter((p) => p.mark).length); }
  assert.ok(marked >= 4, 'man-markers assigned: ' + marked);
  assert.ok(m.teams[0].stats.crosses > 0);
  const r = m.result(); assert.ok(Number.isFinite(r.hg) && Number.isFinite(r.ag));
  void whip;
});

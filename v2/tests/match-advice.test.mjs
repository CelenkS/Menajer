// In-match tactical advice (game/match-advice.js): priorities, thresholds by assistant quality and throttling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidates, adviceCfg, createMatchAdvisor, snapshotOf, assistantD } from '../src/game/match-advice.js';
import { defaultTactics } from '../src/match/tactics.js';

const snap = (o = {}) => Object.assign({ min: 30, score: [0, 0], xg: [0.3, 0.3], shots: [3, 3], poss: [50, 50], reds: [0, 0], yellows: 0, cond: 90, tac: defaultTactics() }, o);
const ids = (s, q = 10) => candidates(s, adviceCfg(q)).map((a) => a.id);

test('assistant quality maps to the throttle', () => {
  assert.equal(assistantD(10), 0); assert.equal(assistantD(20), 1); assert.equal(assistantD(0), -1);
  assert.equal(adviceCfg(20).firstMin, 12); assert.equal(adviceCfg(1).firstMin, 15);
  assert.equal(adviceCfg(20).gap, 9); assert.equal(adviceCfg(10).gap, 14); assert.equal(adviceCfg(6).flank, false);
});

test('a quiet level match gives no advice', () => { assert.deepEqual(ids(snap()), []); });

test('red cards come first, then the late lead, then trailing', () => {
  const s = snap({ min: 80, score: [1, 0], reds: [1, 0] });
  assert.deepEqual(ids(s).slice(0, 2), ['redUs', 'protect']);
  assert.equal(ids(snap({ reds: [0, 1] }))[0], 'redThem');
  assert.deepEqual(ids(snap({ min: 62, score: [0, 1] })), ['chase']);
  assert.deepEqual(ids(snap({ min: 62, score: [0, 1] }), 4), [], 'a weak assistant waits until 65');
});

test('patches move one notch and only carry changed fields', () => {
  const [p] = candidates(snap({ min: 80, score: [2, 1] }), adviceCfg(10));
  assert.equal(p.id, 'protect'); assert.deepEqual(p.patch, { tempo: 1, waste: 2, mentality: 2 });
  const [c] = candidates(snap({ min: 70, score: [0, 2] }), adviceCfg(10));
  assert.deepEqual(c.patch, { mentality: 4, press: 3, tempo: 3 }); assert.match(c.text, /İki gol/);
});

test('advice the tactic already follows is skipped', () => {
  const tac = Object.assign(defaultTactics(), { tempo: 1, waste: 2, mentality: 2 });
  assert.deepEqual(ids(snap({ min: 80, score: [1, 0], tac })), []);
});

test('xG domination, flank load, fatigue and yellows', () => {
  assert.deepEqual(ids(snap({ xg: [0.2, 1.4], shots: [2, 8] })), ['dominated']);
  assert.deepEqual(ids(snap({ xg: [0.2, 1.0], shots: [2, 8] }), 2), [], 'weak assistant needs a bigger gap');
  assert.deepEqual(ids(snap({ flank: { left: 40, right: 10 } })), ['flankR']);
  assert.deepEqual(ids(snap({ flank: { left: 8, right: 40 } })), ['flankL']);
  assert.deepEqual(ids(snap({ flank: { left: 40, right: 10 } }), 5), [], 'weak assistant reads no flanks');
  assert.deepEqual(ids(snap({ flank: { left: 14, right: 3 } })), [], 'too few samples');
  const hard = Object.assign(defaultTactics(), { press: 3 });
  assert.deepEqual(ids(snap({ cond: 55, tac: hard })), ['tired']);
  assert.deepEqual(ids(snap({ cond: 55 })), [], 'normal press, not yet exhausted');
  assert.deepEqual(ids(snap({ yellows: 2 })), ['cards']); assert.deepEqual(ids(snap({ yellows: 2 }), 3), []);
});

test('advisor throttles: first minute, gap, no repeats, max five; red card is urgent', () => {
  const A = createMatchAdvisor({ side: 0, assistant: 10 });
  const tired = Object.assign(defaultTactics(), { press: 3 });
  assert.equal(A.next(snap({ min: 10, yellows: 3 })), null, 'too early');
  assert.equal(A.next(snap({ min: 14, yellows: 3 })).id, 'cards');
  assert.equal(A.next(snap({ min: 20, yellows: 3, cond: 50, tac: tired })), null, 'gap of 14 minutes');
  assert.equal(A.next(snap({ min: 21, reds: [1, 0] })).id, 'redUs', 'red card ignores the gap');
  assert.equal(A.next(snap({ min: 36, yellows: 3, cond: 50, tac: tired })).id, 'tired', 'cards not repeated');
  assert.equal(A.next(snap({ min: 62, score: [0, 1] })).id, 'chase');
  assert.equal(A.next(snap({ min: 80, score: [0, 1], xg: [0.1, 2], shots: [1, 9] })).id, 'dominated');
  assert.equal(A.count, 5);
  assert.equal(A.next(snap({ min: 89, reds: [0, 1] })), null, 'five a match at most');
});

test('observe counts the opponent final-third attacks per flank in its own direction', () => {
  const A = createMatchAdvisor({ side: 0, assistant: 14 });
  const E = { poss: 1, restart: null, clock: 0, ball: { x: 10, y: 60 }, dirOf: (s) => (s === 0 ? 1 : -1) };
  // the opponent attacks towards x = 0: world y = 60 is its left (attacking y = 68 − 60 = 8)
  for (let i = 0; i < 12; i++) { E.clock = i * 3; A.observe(E); }
  A.observe(E); // same 3 s bucket: not counted twice
  assert.deepEqual({ ...A.flank }, { left: 12, right: 0 });
  E.poss = 0; E.clock = 99; A.observe(E); assert.equal(A.flank.left, 12, 'our possession is ignored');
});

test('snapshotOf reads the engine shape', () => {
  const p = (o) => Object.assign({ off: false, red: false, isGK: false, cond: 80, yel: 0 }, o);
  const E = { score: [1, 2], minNum: () => 55, state: { possPct: [40, 60] },
    teams: [{ stats: { xg: 0.5, shots: 4 }, tac: defaultTactics(), xi: [p({ isGK: true, cond: 100 }), p({ cond: 60, yel: 1 }), p({ red: true })] },
      { stats: { xg: 1.5, shots: 9 }, tac: defaultTactics(), xi: [p({})] }] };
  const s = snapshotOf(E, 1);
  assert.deepEqual([s.min, s.score, s.xg, s.shots, s.poss, s.reds], [55, [2, 1], [1.5, 0.5], [9, 4], [60, 40], [0, 1]]);
  const s0 = snapshotOf(E, 0); assert.equal(s0.cond, 60); assert.equal(s0.yellows, 1);
});

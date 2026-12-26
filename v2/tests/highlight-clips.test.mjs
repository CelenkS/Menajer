// Highlight modes (render/highlights.js): what each mode selects, where a clip starts, and that the clips play forward
// once each (merged, monotonic, never re-shown), with every jump hidden at the peak of a transition veil.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../src/match/engine.js';
import { wrapEngine } from '../src/render/adapter.js';
import { createDirector, moment, buildUpStart, segsMonotonic, veilAt, VEIL, HL, DEAD } from '../src/render/highlights.js';
import { makeTeam } from './match-fixtures.mjs';

globalThis.performance = globalThis.performance || { now: () => Date.now() };

test('moment: Önemli anlar and Genel özet are distinct sets', () => {
  const both = [{ type: 'goal' }, { type: 'penalty' }, { type: 'shot', xg: 0.42, outcome: 'miss' }, { type: 'shot', xg: 0.22, outcome: 'save' }, { type: 'shot', xg: 0.05, outcome: 'post' }, { type: 'card', card: 'r' }, { type: 'shot', pen: true, xg: 0.76, outcome: 'save' }];
  for (const e of both) { assert.ok(moment(e, 'key'), `key: ${JSON.stringify(e)}`); assert.ok(moment(e, 'ext'), `ext: ${JSON.stringify(e)}`); }
  const extOnly = [{ type: 'shot', xg: 0.08, outcome: 'save' }, { type: 'shot', xg: 0.14, outcome: 'miss' }, { type: 'shot', xg: 0.03, fk: true, outcome: 'miss' }, { type: 'card', card: 'y' }];
  for (const e of extOnly) { assert.equal(moment(e, 'key'), null, `key leaves out ${JSON.stringify(e)}`); assert.ok(moment(e, 'ext'), `ext keeps ${JSON.stringify(e)}`); }
  assert.ok(moment({ type: 'shot', xg: 0.06, outcome: 'block' }, 'ext', { setPiece: true }), 'a shot from a corner is a set-piece moment');
  assert.equal(moment({ type: 'shot', xg: 0.06, outcome: 'block' }, 'ext'), null, 'the same shot from open play is not');
  for (const e of [{ type: 'sub' }, { type: 'skill', success: true }, { type: 'shot', xg: 0.02, outcome: 'miss' }]) { assert.equal(moment(e, 'ext'), null); assert.equal(moment(e, 'key'), null); }
  assert.equal(moment({ type: 'goal' }, 'full'), null);
});

/** a synthetic tape: frames every 0.1 s from fn(t) → partial frame */
function tapeOf(t0, t1, fn) {
  const frames = []; for (let t = t0; t <= t1 + 1e-9; t = +(t + 0.1).toFixed(1)) frames.push(Object.assign({ t, phase: 'live', poss: 0, ball: [80, 34, 0], dir: [1, -1], restart: null }, fn(t)));
  return { frames, index(time) { let lo = 0, hi = frames.length - 1; if (time <= frames[0].t) return 0; if (time >= frames[hi].t) return hi; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (frames[m].t <= time) lo = m; else hi = m; } return lo; } };
}

test('buildUpStart: the clip opens where the attack began, clamped, never inside a dead ball', () => {
  // ball won at 92: open a second before
  let tp = tapeOf(70, 100, (t) => ({ poss: t < 92 ? 1 : 0 }));
  assert.equal(buildUpStart(tp, { t: 100 }, 0), 91);
  // the ball was back near halfway (more than HL.FAR m from the goal at x=105) until 93.5
  tp = tapeOf(70, 100, (t) => ({ ball: [t < 93.5 ? 40 : 80, 34, 0] }));
  assert.equal(buildUpStart(tp, { t: 100 }, 0), 92.4);
  // one long spell in the final third: the maximum lead
  tp = tapeOf(70, 100, () => ({}));
  assert.equal(buildUpStart(tp, { t: 100 }, 0), 100 - HL.MAX_LEAD);
  // a corner kicked at 96.0, the header at 99: start just before the kick (the delivery), even under the minimum lead
  tp = tapeOf(70, 100, (t) => (t >= 80 && t < 96 ? { phase: 'restart', restart: { kind: 'corner', side: 0 } } : {}));
  const t0 = buildUpStart(tp, { t: 99 }, 0); assert.ok(Math.abs(t0 - (96 - DEAD.LEAD_OUT.corner)) < 1e-6, String(t0));
  // the clamp would land in the middle of a long dead ball: moved to just before the kick
  tp = tapeOf(70, 110, (t) => (t >= 85 && t < 97 ? { phase: 'restart', restart: { kind: 'freekick', side: 0 } } : t < 85 ? { poss: 1 } : {}));
  const t1 = buildUpStart(tp, { t: 108 }, 0); assert.ok(t1 >= 97 - DEAD.LEAD_OUT.fk - 1e-6 && t1 <= 108 - HL.MIN_LEAD + 1e-6, `opens at most LEAD_OUT before the kick: ${t1}`);
});

test('segsMonotonic and veilAt: forward clips; the veil peaks black at the jump and is clear at both ends', () => {
  assert.ok(segsMonotonic([{ t0: 1, t1: 5 }, { t0: 9, t1: 12 }]));
  assert.ok(!segsMonotonic([{ t0: 1, t1: 5 }, { t0: 4, t1: 12 }]), 'overlap = the same footage twice');
  assert.ok(!segsMonotonic([{ t0: 6, t1: 5 }]));
  for (const k of Object.keys(VEIL)) { if (k === 'BLACK') continue; const V = VEIL[k];
    assert.equal(veilAt({ t: 0, at: V.at, dur: V.dur }).a, 0, k); assert.equal(veilAt({ t: V.at, at: V.at, dur: V.dur }).a, 1, k);
    assert.ok(veilAt({ t: V.dur, at: V.at, dur: V.dur }).a < 1e-9, k); assert.ok(V.at < V.dur); }
});

/** Play a whole match through the director, logging what reaches the screen. */
function watch(seed, mode) {
  const home = makeTeam(13, 'hc' + seed, { id: 1300 + seed, name: 'Ev' }), away = makeTeam(13, 'ac' + seed, { id: 1400 + seed, name: 'Dep' });
  const m = wrapEngine(createMatch({ home, away, seed, attendance: 20000, pauseAtBreaks: true }), { home, away });
  const D = createDirector(m, { mode, replays: true }); D.board = true;
  const r = { D, m, backs: [], repeats: [], unveiled: [], clips: 0, shownMax: -1, wall: 0 };
  let lastCut = D.cut, prev = 0;
  for (let i = 0; i < 400000 && D.state !== 'ft'; i++) {
    if (D.state === 'ht') { D.resume(); continue; }
    const ph0 = D.ph; D.update(0.05); r.wall += 0.05;
    if (!D.replay && D.ph < prev - 1e-6) r.backs.push([prev, D.ph]);
    if (D.cut !== lastCut) { lastCut = D.cut; r.clips++; if (D.veil().a < 0.999) r.unveiled.push(D.ph);
      if (D.ph < r.shownMax - 0.05) r.repeats.push([D.ph, r.shownMax]); }
    else if (D.jumped && !D.replay && Math.abs(D.ph - ph0) > 2 && D.onClip && D.veil().a < 0.999) r.unveiled.push(D.ph);   // a dead-ball cut inside a clip
    if (D.stage === 'pitch' && !D.replay) r.shownMax = Math.max(r.shownMax, D.ph);
    prev = D.ph;
  }
  return r;
}

for (const mode of ['key', 'ext']) {
  test(`director (${mode}): clips are merged and monotonic, nothing is shown twice, every jump is under the veil, every goal is shown`, () => {
    const r = watch(77, mode); const D = r.D;
    assert.equal(D.state, 'ft');
    assert.ok(segsMonotonic(D.segs), JSON.stringify(D.segs.map((s) => [s.t0, s.t1])));
    assert.deepEqual(r.backs, [], 'the live playhead never runs backwards');
    assert.deepEqual(r.repeats, [], 'no clip re-opens footage already shown');
    assert.deepEqual(r.unveiled, [], 'every cut happens at the black peak of a transition');
    assert.ok(r.clips > 0);
    for (const e of D.events.filter((x) => x.type === 'goal')) assert.ok(D.segs.some((s) => e.t >= s.t0 && e.t <= s.t1), `goal at ${e.t} has a clip`);
    for (let i = 1; i < D.segs.length; i++) assert.ok(D.segs[i].t0 - D.segs[i - 1].t1 > HL.MERGE_GAP, 'clips this close are merged into one');
  });
}

test('Genel özet shows more than Önemli anlar, and both leave out most of the match', () => {
  const k = watch(5, 'key'), x = watch(5, 'ext');
  assert.ok(x.D.segs.length > k.D.segs.length, `ext ${x.D.segs.length} vs key ${k.D.segs.length}`);
  const len = (D) => D.segs.reduce((a, s) => a + s.t1 - s.t0, 0);
  assert.ok(len(k.D) < len(x.D) && len(x.D) < 0.35 * x.D.tape.end, `${len(k.D)} / ${len(x.D)} / ${x.D.tape.end}`);
});

test('the highlight modes are view only: the engine result is the same as an undrawn run', () => {
  const run = (useDirector) => {
    const home = makeTeam(13, 'hv', { id: 1501, name: 'Ev' }), away = makeTeam(13, 'av', { id: 1502, name: 'Dep' });
    const m = wrapEngine(createMatch({ home, away, seed: 31, attendance: 20000, pauseAtBreaks: true }), { home, away });
    if (useDirector) { const D = createDirector(m, { mode: 'key' }); D.board = true; for (let i = 0; i < 400000 && D.state !== 'ft'; i++) { if (D.state === 'ht') { D.resume(); continue; } D.update(0.05); } }
    else { let n = 0; while (m.state.phase !== 'ft' && n++ < 200000) { if (m.state.phase === 'ht') m.resume(); m.step(0.1); } }
    return JSON.stringify({ score: m.state.score, t: m.state.t, stats: m.state.teams.map((T) => T.stats) });
  };
  assert.equal(run(true), run(false));
});

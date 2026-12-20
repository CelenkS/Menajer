// Resumable live match (ui/screens/match-resume.js + director seek): a match saved part-way and rebuilt from its seed,
// kick-off inputs and the user's commands reaches the same state and ends with the same result as the uninterrupted one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../src/match/engine.js';
import { wrapEngine } from '../src/render/adapter.js';
import { createDirector } from '../src/render/highlights.js';
import { makeTeam } from './match-fixtures.mjs';
import { recordCommands, fastForward, captureInputs, applyInputs, matchesSetup, setupIds, tickOf } from '../src/ui/screens/match-resume.js';

const setup = () => ({ home: makeTeam(13, 'rh', { id: 901, name: 'Ev' }), away: makeTeam(13, 'ra', { id: 902, name: 'Dep' }), seed: 4242, attendance: 20000 });
function mk(s) { const api = createMatch({ home: s.home, away: s.away, seed: s.seed, attendance: s.attendance, pauseAtBreaks: true }); return wrapEngine(api, { home: s.home, away: s.away }); }
const benchOf = (m, side) => m.state.teams[side].bench || [];
const xiOf = (m, side) => m.state.players.filter((p) => p.side === side && !p.gk);
const fp = (m) => { const S = m.state; return JSON.stringify({ t: S.t, sc: S.score, b: [S.ball.x, S.ball.y].map((v) => +v.toFixed(4)), p: S.players.map((p) => [p.id, +p.x.toFixed(4), +p.y.toFixed(4)]) }); };
const finish = (m) => { let g = 0; while (m.state.phase !== 'ft' && g++ < 200000) { if (m.state.phase === 'ht') m.resume(); m.step(0.1); } return m.result(); };

/** Plays the "user" part of a match: ticks, a tactic change, a shout, a substitution and the half-time restart. */
function playUser(m, upTo) {
  let g = 0;
  while (tickOf(m) < upTo && g++ < 100000) {
    const n = tickOf(m);
    if (n === 3000) m.setTactics(0, { mentality: 4 });
    if (n === 4200) m.shout(0, 'press');
    if (m.state.phase === 'ht') { const o = xiOf(m, 0)[3], i = benchOf(m, 0)[2]; if (o && i) m.sub(0, o.id, i.id); m.resume(); continue; }
    if (n === 33000) { const o = xiOf(m, 0)[5], i = benchOf(m, 0)[4]; if (o && i) m.sub(0, o.id, i.id); }
    if (m.state.phase === 'ft') break;
    m.step(0.1);
  }
}

test('resume: replaying the command log reaches the same tick, state and final result', () => {
  const s = setup();
  const A = mk(s); const log = recordCommands(A);
  playUser(A, 36000);   // into the second half (half time, a sub at the break and one after it)
  assert.ok(log.some((c) => c.op === 'resume'), 'the half-time restart is logged');
  assert.ok(log.some((c) => c.op === 'sub'), 'the substitution is logged');
  const snap = { tick: tickOf(A), cmds: JSON.parse(JSON.stringify(log)) };

  const B = mk(s); const r = fastForward(B, snap);
  assert.equal(r.tick, snap.tick); assert.equal(r.applied, log.length);
  assert.equal(fp(B), fp(A), 'same positions, clock and score at the saved tick');
  assert.deepEqual(finish(B).score, finish(A).score);
});

test('resume with the director: tape and events rebuilt, playhead on the saved minute, no replay queued', () => {
  const s = setup();
  const A = mk(s); const log = recordCommands(A); playUser(A, 20000);
  const snap = { tick: tickOf(A), cmds: log.slice() };
  const seen = []; const B = mk(s); const D = createDirector(B, { mode: 'full', onDisplay: (e, inf) => seen.push(inf.skipped) });
  fastForward(B, snap, D);
  assert.equal(tickOf(B), snap.tick);
  assert.ok(Math.abs(D.ph - B.state.t) < 0.11, `playhead ${D.ph} at the engine clock ${B.state.t}`);
  assert.ok(D.ph > 60 * 30, 'well past kick-off: the match does not start again');
  assert.equal(D.replay, null); assert.equal(D.pendingReplay, null);
  assert.ok(D.events.length > 50, 'the event log is rebuilt');
  assert.ok(seen.length > 50 && seen.every(Boolean), 'fast-forwarded events are shown as skipped (no cards, sounds or replays)');
  assert.deepEqual(B.state.score, A.state.score);
  // the next frames carry on from there, never back to 0
  const t0 = D.ph; for (let i = 0; i < 30; i++) D.update(0.1); assert.ok(D.ph >= t0);
});

test('resume at half time stops at the break; the half-time flow runs again from there', () => {
  const s = setup();
  const A = mk(s); const log = recordCommands(A);
  let g = 0; while (A.state.phase !== 'ht' && g++ < 100000) A.step(0.1);
  const snap = { tick: tickOf(A), cmds: log.slice() };
  const B = mk(s); const phases = []; const D = createDirector(B, { mode: 'full', onPhase: (k) => phases.push(k) });
  fastForward(B, snap, D);
  assert.equal(B.state.phase, 'ht');
  D.update(0.1); assert.deepEqual(phases, ['ht']);
});

test('highlight mode changes never move the playhead back', () => {
  const s = setup(); const m = mk(s); const D = createDirector(m, { mode: 'full' });
  let last = 0; const modes = ['key', 'ext', 'full', 'key', 'full', 'ext'];
  for (let k = 0; k < modes.length; k++) {
    D.setMode(modes[k]);
    for (let i = 0; i < 400; i++) { D.update(0.1); if (D.state === 'ht') D.resume(); if (D.replay) D.skipReplay(); assert.ok(D.ph >= last - 1e-9, `${modes[k]}: ${D.ph} < ${last}`); last = D.ph; }
  }
  assert.ok(last > 60, 'the match moved on');
});

test('kick-off inputs: saved values win over the world, world objects untouched', () => {
  const s = setup(); s.home.players[0].morale = 50; s.home.tactics = { formation: '4-4-2', mentality: 3 };
  const inp = captureInputs(s);
  s.home.players[0].morale = 95; s.home.tactics = { formation: '3-5-2', mentality: 5 };   // half-time talk / tactic edited elsewhere
  const r = applyInputs(s, inp);
  assert.equal(r.home.players[0].morale, 50); assert.equal(r.home.tactics.formation, '4-4-2');
  assert.equal(s.home.players[0].morale, 95, 'the world player is not changed');
  assert.ok(matchesSetup({ fid: 7, seed: s.seed, tick: 100, inputs: inp }, 7, s));
  assert.ok(!matchesSetup({ fid: 7, seed: s.seed, tick: 0, inputs: inp }, 7, s), 'nothing to resume at kick-off');
  assert.ok(!matchesSetup({ fid: 8, seed: s.seed, tick: 100, inputs: inp }, 7, s));
  assert.ok(!matchesSetup({ fid: 7, seed: 1, tick: 100, inputs: inp }, 7, s));
  assert.equal(inp.ids, setupIds(s));
});

test('resume lands on the saved playhead behind the engine; later events still play out live', () => {
  const s = setup();
  const A = mk(s); const log = recordCommands(A); playUser(A, 12000);
  const snap = { tick: tickOf(A), ph: 1150, cmds: log.slice() };
  const shown = []; const B = mk(s); const D = createDirector(B, { mode: 'full', onDisplay: (e, inf) => shown.push([e.t, inf.skipped]) });
  fastForward(B, snap, D);
  assert.equal(tickOf(B), snap.tick, 'the engine is at the saved tick (commands applied exactly)');
  assert.equal(D.ph, 1150, 'the screen is where the user left it');
  assert.ok(shown.every(([t]) => t <= 1150), 'nothing after the playhead was shown yet');
  for (let i = 0; i < 100; i++) D.update(0.1);
  assert.ok(shown.some(([t, sk]) => t > 1150 && !sk), 'the minutes after the playhead play out normally');
});

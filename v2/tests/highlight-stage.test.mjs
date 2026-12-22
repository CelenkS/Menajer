// Highlight modes switch the screen between the live 2D board (clock rolling between highlights) and the match view
// (3D when available) for every chance, goal and replay (render/highlights.js stageFor + director.stage).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../src/match/engine.js';
import { wrapEngine } from '../src/render/adapter.js';
import { createDirector, stageFor, rollRate, BOARD_ROLL } from '../src/render/highlights.js';
import { makeTeam } from './match-fixtures.mjs';

test('stageFor: full match keeps the user choice; highlight modes show the board between moments', () => {
  assert.equal(stageFor('full', { skipping: true }), null);
  for (const m of ['ext', 'key']) {
    assert.equal(stageFor(m, { skipping: true }), 'board');
    assert.equal(stageFor(m, { skipping: false, inSeg: true }), 'pitch');
    assert.equal(stageFor(m, { skipping: true, replay: true }), 'pitch', 'a goal replay is always watched on the pitch');
    assert.equal(stageFor(m, { skipping: false }), 'pitch', 'dead-ball tail of a moment stays on the pitch');
    assert.equal(stageFor(m, { skipping: true, ended: true }), null);
  }
});

test('rollRate: slower, watchable roll while the board is shown; speed scales it', () => {
  assert.equal(rollRate('ext', 1, false), 45);
  assert.equal(rollRate('ext', 1, true), BOARD_ROLL.ext);
  assert.equal(rollRate('key', 1, true), BOARD_ROLL.key);
  assert.equal(rollRate('ext', 8, true), BOARD_ROLL.ext * 4);
  assert.ok(BOARD_ROLL.ext < 45 && BOARD_ROLL.key < 45);
});

test('director: in Genel özet the stage alternates board → pitch (moment) → board, pitch for every highlight', () => {
  const home = makeTeam(13, 'sh', { id: 911, name: 'Ev' }), away = makeTeam(13, 'sa', { id: 912, name: 'Dep' });
  const m = wrapEngine(createMatch({ home, away, seed: 77, attendance: 20000, pauseAtBreaks: true }), { home, away });
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  const D = createDirector(m, { mode: 'ext', replays: false }); D.board = true;
  const seen = []; let segPitch = 0, segTotal = 0, lastSeg = null;
  for (let i = 0; i < 60000 && D.state !== 'ht'; i++) {
    D.update(0.1);
    if (seen[seen.length - 1] !== D.stage) seen.push(D.stage);
    const sg = D.segs.find((s) => D.ph >= s.t0 && D.ph <= s.t1);
    if (sg && sg !== lastSeg) { lastSeg = sg; segTotal++; if (D.stage === 'pitch') segPitch++; }
  }
  assert.equal(seen[0], 'board', 'kick-off roll is shown on the board');
  assert.ok(segTotal > 0, 'the first half has highlights');
  assert.equal(segPitch, segTotal, 'every highlight is shown on the pitch');
  assert.ok(seen.filter((x) => x === 'board').length >= 2, 'back to the board after a highlight');
});

test('director: Tümü never asks for the board', () => {
  const home = makeTeam(13, 'fh', { id: 921, name: 'Ev' }), away = makeTeam(13, 'fa', { id: 922, name: 'Dep' });
  const m = wrapEngine(createMatch({ home, away, seed: 5, attendance: 20000, pauseAtBreaks: true }), { home, away });
  const D = createDirector(m, { mode: 'full', replays: false });
  for (let i = 0; i < 3000; i++) { D.update(0.1); assert.equal(D.stage, null); }
});

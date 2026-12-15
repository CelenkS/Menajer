// fast.js quickResult: shape, determinism, speed, strength ordering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quickResult } from '../src/match/fast.js';
import { makeTeam } from './match-fixtures.mjs';

test('quickResult shape and determinism', () => {
  const h = makeTeam(12, 'qh', { id: 1 }), a = makeTeam(12, 'qa', { id: 2 });
  const r1 = quickResult(h, a, { seed: 9 }), r2 = quickResult(h, a, { seed: 9 });
  assert.deepEqual(r1, r2);
  for (const k of ['hg', 'ag', 'score', 'winner', 'xg', 'shots', 'goals', 'cards', 'injuries', 'poss', 'done']) assert.ok(k in r1, k);
  assert.equal(r1.goals.length, r1.hg + r1.ag);
});

test('10k quick matches in a few seconds', () => {
  const teams = Array.from({ length: 20 }, (_, i) => makeTeam(9 + (i % 7), 'qt' + i, { id: i + 1 }));
  const t0 = performance.now();
  let goals = 0;
  for (let i = 0; i < 10000; i++) { const r = quickResult(teams[i % 20], teams[(i * 7 + 3) % 20], { seed: i }); goals += r.hg + r.ag; }
  const ms = performance.now() - t0;
  assert.ok(ms < 5000, `took ${ms} ms`);
  assert.ok(goals / 10000 > 2 && goals / 10000 < 3.5);
});

test('stronger team wins clearly more often', () => {
  const s = makeTeam(15, 'qs', { id: 1 }), w = makeTeam(10, 'qw', { id: 2 });
  let sw = 0, ww = 0;
  for (let i = 0; i < 2000; i++) { const r = quickResult(s, w, { seed: i, neutral: true }); if (r.winner === 0) sw++; else if (r.winner === 1) ww++; }
  assert.ok(sw > 3 * ww, `${sw} vs ${ww}`);
});

test('knockout ties produce a winner', () => {
  const h = makeTeam(12, 'k1', { id: 1 }), a = makeTeam(12, 'k2', { id: 2 });
  for (let i = 0; i < 200; i++) { const r = quickResult(h, a, { seed: i, comp: { ko: true } }); assert.ok(r.winner === 0 || r.winner === 1); }
});

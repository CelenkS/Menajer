// Tactical familiarity in the match engine: a new tactic makes a team slightly out of sync, never broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulateMatch, normFam, FAM } from '../src/match/engine.js';
import { defaultTactics } from '../src/match/tactics.js';
import { makeTeam } from './match-fixtures.mjs';

test('familiarity input: a number or the T4 object normalises to areas and players; 90%+ means no effect', () => {
  const n = normFam(0.7); assert.equal(n.overall, 0.7); assert.equal(n.areas.press, 0.7); assert.deepEqual(n.players, {});
  assert.equal(normFam(70).overall, 0.7);
  assert.equal(normFam(undefined).overall, 0.9);
  const o = normFam({ v: 1, overall: 0.6, shapeIn: 0.5, areas: { passing: 0.4 }, players: { 7: { ip: 0.3, oop: 0.9 } } });
  assert.equal(o.areas.passing, 0.4); assert.equal(o.areas.shapeIn, 0.5); assert.equal(o.areas.line, 0.6); assert.equal(o.players[7].ip, 0.3);
  // every size is a small coordination effect
  assert.ok(FAM.passErr <= 0.35 && FAM.lag <= 0.45 && FAM.pressEager <= 0.1 && FAM.pressDist <= 0.2);
  assert.ok(FAM.lag * 1.4 <= 0.6, 'the transition lag at 30% is a few tenths of a second');
});

test('familiarity never touches individual quality: shooting, finishing and tackling code paths do not read it', () => {
  const src = readFileSync(new URL('../src/match/engine.js', import.meta.url), 'utf8');
  const body = (name) => { const i = src.indexOf(`\n  ${name}(`); const j = src.indexOf('\n  }\n', i); return src.slice(i, j); };
  for (const fn of ['doShot', 'tackle', 'arriveCross']) { const b = body(fn); assert.ok(b.length > 100, fn); assert.ok(!b.includes('famD') && !b.includes('FAM.'), `${fn} reads familiarity`); }
});

test('30% vs 90% familiarity on the same teams and seeds: slightly out of sync, not broken (pass% −0…4 pp, regains −25% at most, transition +0.8 s at most, xGD within 0.6)', () => {
  const N = 24; const acc = { 0.3: [], 0.9: [] };
  for (const f of [0.3, 0.9]) for (let i = 0; i < N; i++) {
    const me = makeTeam(12, 'fm' + i, { id: 1 }), op = makeTeam(12, 'fo' + i, { id: 2 }); me.familiarity = f;
    const home = i % 2 === 0;
    const { result } = simulateMatch({ home: home ? me : op, away: home ? op : me, tactics: { home: defaultTactics(), away: defaultTactics() }, seed: 'fam' + i, lite: true });
    const s = home ? 0 : 1; const S = result.stats;
    acc[f].push({ pass: S[s].passOk / Math.max(1, S[s].passes), xgd: S[s].xg - S[1 - s].xg, shots: S[s].shots, reg: S[s].regHigh, trans: S[s].transSum / Math.max(1, S[s].transN) });
  }
  const mean = (a, k) => a.reduce((x, r) => x + r[k], 0) / a.length;
  const dPass = 100 * (mean(acc[0.9], 'pass') - mean(acc[0.3], 'pass'));
  const dXgd = mean(acc[0.9], 'xgd') - mean(acc[0.3], 'xgd');
  assert.ok(dPass >= -0.5 && dPass <= 4, `pass% drop ${dPass.toFixed(2)} pp`);
  assert.ok(Math.abs(dXgd) <= 0.6, `xGD gap ${dXgd.toFixed(2)} (noise band for ${N} pairs, sd about 0.3; the 100-match measurement is in t2-notes)`);
  const dReg = 1 - mean(acc[0.3], 'reg') / Math.max(1, mean(acc[0.9], 'reg'));
  assert.ok(dReg <= 0.25, `high regains fall ${(100 * dReg).toFixed(0)}% (target 5–10% over 100 matches; 24 pairs are noisy)`);
  const dTrans = mean(acc[0.3], 'trans') - mean(acc[0.9], 'trans');
  assert.ok(dTrans <= 0.8, `transition reaction +${dTrans.toFixed(2)} s`);
  // never broken: passing and chance creation stay football-like at 30%
  for (const r of acc[0.3]) { assert.ok(r.pass > 0.7, `pass ${r.pass}`); }
  assert.ok(mean(acc[0.3], 'shots') >= 6, 'shots at 30%');
});

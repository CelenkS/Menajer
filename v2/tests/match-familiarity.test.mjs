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
  const N = 72; const acc = { 0.3: [], 0.9: [] }; // 24 pairs (sd ~0.3) failed on a lucky draw: 120-pair gap is 0.33 (old engine) vs 0.42 (current)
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

test('mid-match tactic change re-reads familiarity: changed areas drop, changing back restores, a provider wins; swapSlots swaps and re-reads', async () => {
  const { createMatch, FAM_CHANGE } = await import('../src/match/engine.js');
  const mk = (extra = {}) => { const a = makeTeam(12, 'mc1', { id: 1 }), b = makeTeam(12, 'mc2', { id: 2 }); Object.assign(a, { familiarity: 0.8 }, extra); return createMatch({ home: a, away: b, tactics: { home: defaultTactics(), away: defaultTactics() }, seed: 'mc' }); };
  // no provider: only the changed area is cut, to FAM_CHANGE × its kick-off value
  let M = mk(); const T = M.match.teams[0]; for (let i = 0; i < 300; i++) M.step(0.1);
  const d0 = { ...T.famD };
  M.setTactics(0, { press: 3 });
  assert.ok(Math.abs(T.famN.areas.press - 0.8 * FAM_CHANGE) < 1e-9 && T.famN.areas.passing === 0.8, 'press area cut, passing untouched');
  assert.ok(T.famD.press > d0.press && T.famD.pass === d0.pass);
  assert.ok(T.xi.filter((p) => !p.off && !p.isGK).every((p) => p.famD.press > 0), 'player deficits refreshed');
  M.setTactics(0, { press: 2 });
  assert.equal(T.famD.press, d0.press, 'changing back restores');
  // a provider (T4 engineFamiliarity for the new tactic) is used when given
  const seen = []; M = mk({ familiarityFor: (t) => { seen.push(t.press); return { overall: 0.5, areas: { press: 0.4 } }; } });
  M.setTactics(0, { press: 3 });
  assert.deepEqual(seen, [3]); assert.equal(M.match.teams[0].famN.areas.press, 0.4);
  // swapSlots: the two players exchange slots and roles; their role familiarity is re-read; a keeper cannot be swapped out
  M = mk({ familiarity: { overall: 0.8, areas: {}, players: {} } }); const U = M.match.teams[0];
  const a = U.xi[1], b = U.xi[4]; const sa = a.sd.slot, sb = b.sd.slot;
  assert.deepEqual(M.swapSlots(0, a.id, b.id), { ok: true });
  assert.equal(a.sd.slot, sb); assert.equal(b.sd.slot, sa); assert.equal(U.xi[1], b);
  assert.equal(M.swapSlots(0, U.xi[0].id, a.id).ok, false);
  assert.equal(typeof M.match.swapSlots, 'function', 'live-tactics calls the Match instance directly');
});

test('the familiarity provider sees the live line-up: slot pids follow subs and swaps; the caller tactic is never mutated', async () => {
  const { createMatch } = await import('../src/match/engine.js');
  const a = makeTeam(12, 'sp1', { id: 1 }), b = makeTeam(12, 'sp2', { id: 2 });
  const seen = []; a.familiarityFor = (t) => { seen.push(t.slots.map((u) => u.pid)); return { overall: 0.8, areas: {}, players: {} }; };
  const tac = defaultTactics(); const M = createMatch({ home: a, away: b, tactics: { home: tac, away: defaultTactics() }, seed: 'sp' });
  const T = M.match.teams[0]; const live = () => T.tac.slots.map((_, i) => T.xi.find((p) => !p.off && p.si === i)?.id ?? null);
  for (let i = 0; i < 50; i++) M.step(0.1);
  const out = T.xi[5], inn = T.bench.find((p) => !p.used);
  M.match.phase = 'ht'; assert.equal(M.sub(0, out.id, inn.id).ok, true);
  assert.deepEqual(seen.at(-1), live(), 'provider called after the sub with the live pids');
  assert.equal(seen.at(-1)[inn.si], inn.id); assert.ok(!seen.at(-1).includes(out.id));
  const p1 = T.xi[2], p2 = T.xi[3]; M.swapSlots(0, p1.id, p2.id);
  assert.deepEqual(seen.at(-1), live(), 'provider called after the swap with the live pids');
  M.setTactics(0, { formation: '4-3-3' });
  assert.deepEqual(seen.at(-1), live(), 'and after a formation remap');
  assert.ok(!tac.slots || tac.slots.every((u) => u.pid == null || u.pid !== inn.id), 'caller tactic untouched');
});

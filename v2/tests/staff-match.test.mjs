// Backroom staff inside the match: goalkeeping coach, analyst and assistant reach the engine, subtly.
// Measured sizes (paired simulations, tests/match-staff.mjs) are in the comment of src/match/staff-fx.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Match, STAFF_FX, simulateMatch } from '../src/match/engine.js';
import { aiManage } from '../src/match/manager.js';
import { makeTeam } from './match-fixtures.mjs';
import { createWorld } from '../src/career/sandbox.js';
import * as staff from '../src/career/staff.js';

const mk = (staffH, staffA, o = {}) => new Match({ home: { ...makeTeam(12, 'stH', { id: 1, staff: staffH }), ...(o.home || {}) }, away: makeTeam(12, 'stA', { id: 2, staff: staffA }), seed: o.seed || 'st1', lite: true });

test('no staff input and average staff are the same match (defaults are neutral)', () => {
  // Arrange: one fixture without staff, one with explicitly average staff and no analyst
  const a = { home: makeTeam(11, 'n1', { id: 1 }), away: makeTeam(11, 'n2', { id: 2 }), seed: 'neutral', lite: true };
  const b = { home: makeTeam(11, 'n1', { id: 1, staff: { gk: 10, analyst: 0, assistant: 10, setpiece: 10, fitness: 10 } }), away: makeTeam(11, 'n2', { id: 2 }), seed: 'neutral', lite: true };
  // Act
  const ra = simulateMatch(a).result, rb = simulateMatch(b).result;
  // Assert
  assert.deepEqual(rb.score, ra.score); assert.equal(rb.stats[0].xg, ra.stats[0].xg); assert.equal(rb.stats[1].passes, ra.stats[1].passes);
});

test('goalkeeping coach lifts only the keeper\'s handling, positioning and command, by a few percent', () => {
  // Arrange
  const good = mk({ gk: 20 }), poor = mk({ gk: 1 });
  // Act
  const gg = good.teams[0].gk.e, gp = poor.teams[0].gk.e;
  const og = good.teams[0].xi[5].e, op = poor.teams[0].xi[5].e;
  // Assert: handling/positioning differ by ≈ 2·GK, reflexes are not touched (not a raw save boost); outfielders unchanged
  assert.ok(gg.han > gp.han && gg.pos > gp.pos && gg.cmd > gp.cmd);
  assert.ok(gg.han / gp.han - 1 < 2.1 * STAFF_FX.GK, 'small');
  assert.equal(gg.ref, gp.ref); assert.equal(gg.one, gp.one);
  assert.equal(og.pos, op.pos); assert.equal(og.tck, op.tck);
});

test('analyst scouts the opponent\'s main threat and playmaker; no analyst means no preparation', () => {
  // Arrange / Act
  const m = mk({ analyst: 18 }, { analyst: 0 });
  const [T, O] = m.teams;
  // Assert
  assert.ok(T.prep && T.prep.a > 0 && T.prep.a <= 1);
  const ids = O.xi.filter((p) => !p.isGK).map((p) => p.id);
  assert.ok(ids.includes(T.prep.threat) && ids.includes(T.prep.hub));
  const threat = O.xi.find((p) => p.id === T.prep.threat);
  assert.ok(['ST', 'AM', 'W'].includes(threat.sd.g), `threat is an attacker (${threat.sd.g})`);
  assert.equal(O.prep, null);
});

test('assistant\'s half-time talk nudges team morale slightly, a poor one costs a little', () => {
  // Arrange
  const good = mk({ assistant: 20 }), poor = mk({ assistant: 1 }), avg = mk({ assistant: 10 });
  // Act
  for (const m of [good, poor, avg]) m.halfTimeTalk();
  // Assert
  const mg = good.teams[0].morale, mp = poor.teams[0].morale, ma = avg.teams[0].morale;
  assert.ok(mg > ma && ma > mp); assert.equal(ma, 0.6);
  assert.ok(mg / ma - 1 <= STAFF_FX.HT * 1.25 + 1e-9 && mg / ma - 1 < 0.15, 'tiny');
  assert.equal(good.teams[1].morale, 0.6, 'the opponent is not touched');
});

test('in-match substitution advice depends on the assistant: a good one flags fatigue earlier, a poor one misses it', () => {
  // Arrange: a human side at minute 40 with one midfielder at 64% condition
  const run = (q) => {
    const m = mk({ assistant: q }, undefined, { home: { ai: false } });
    const T = m.teams[0]; const p = T.xi.find((x) => !x.isGK && x.sd.g !== 'GK');
    p.cond = 64; m.clock = 40 * 60; const evs = [];
    m.listeners.push((e) => { if (e.type === 'advice') evs.push(e); });
    // Act
    aiManage(m);
    return evs.filter((e) => e.pid === p.id && e.reason === 'tired').length;
  };
  // Assert
  assert.equal(run(20), 1, 'good assistant: tired at 64%');
  assert.equal(run(10), 0, 'average assistant: waits until 62%');
  assert.equal(run(1), 0);
});

test('staff effects stay out of individual quality paths: shooting, tackling and crosses do not read staff', () => {
  const src = readFileSync(new URL('../src/match/engine.js', import.meta.url), 'utf8');
  const body = (name) => { const i = src.indexOf(`\n  ${name}(`); const j = src.indexOf('\n  }\n', i); return src.slice(i, j); };
  for (const fn of ['doShot', 'tackle', 'arriveCross']) { const b = body(fn); assert.ok(b.length > 100, fn); assert.ok(!b.includes('staff') && !b.includes('prep') && !b.includes('STAFF_FX'), `${fn} reads staff`); }
  assert.ok(STAFF_FX.GK <= 0.05 && STAFF_FX.MARK <= 0.15 && STAFF_FX.PRESS <= 0.3 && STAFF_FX.HT <= 0.1, 'every size is small');
});

test('career → engine: matchStaff reports goalkeeping, analyst and assistant quality, and hiring a better GK coach raises it', () => {
  // Arrange
  const { W } = createWorld({ seed: 31, userClubId: 1005, userRep: 55, licence: 'a' });
  const club = W.clubs[W.me.clubId];
  // Act
  const before = staff.matchStaff(W, club.id);
  for (const s of staff.staffOf(W, club.id, 'gkcoach')) staff.release(W, club.id, s.id);
  for (const s of staff.staffOf(W, club.id, 'analyst')) staff.release(W, club.id, s.id);
  const none = staff.matchStaff(W, club.id);
  club.rep = 90; const star = staff.genStaff(W, () => 0.5, 'gkcoach', 19, 'TR'); staff.hire(W, null, club.id, star.id, { wage: 1e5 }); club.staffAssign = {};
  const after = staff.matchStaff(W, club.id);
  // Assert
  for (const k of ['gk', 'analyst', 'assistant']) assert.equal(typeof before[k], 'number', k);
  assert.equal(none.analyst, 0, 'no analyst → no preparation');
  assert.ok(after.gk > none.gk + 3, `gk ${none.gk} → ${after.gk}`);
  for (const r of ['assistant', 'gkcoach', 'analyst']) assert.ok(/^Maçta/.test(staff.MATCH_FX[r]), r);
});

test('in-match substitution advice stays a short, ranked list: never "change everyone"', () => {
  // Arrange: four full matches with a human home side and an average assistant
  for (const seed of ['adv1', 'adv2', 'adv3']) {
    const m = new Match({ home: { ...makeTeam(12, 'h' + seed, { id: 1 }), ai: false }, away: makeTeam(12, 'a' + seed, { id: 2 }), seed, lite: true });
    const evs = [];
    m.listeners.push((e) => { if (e.type === 'advice' && e.side === 0) evs.push({ ...e, min: m.clock / 60 }); });
    // Act
    m.runToEnd();
    // Assert: no more players flagged than substitutions exist, few messages overall, no duel verdict before half-time
    const pids = new Set(evs.map((e) => e.pid));
    assert.ok(pids.size <= 5, `${seed}: ${pids.size} players advised off`);
    assert.ok(evs.length <= 6, `${seed}: ${evs.length} advice messages`);
    assert.ok(!evs.some((e) => e.reason === 'duel' && e.min < 45), `${seed}: duel advice before half-time`);
  }
});

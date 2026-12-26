// Player and squad insight selectors (src/game/player-insight.js) on a small hand-built world. No DOM, no generation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchLog, formOf, compOf, slotPos, strengthsOf, roleWeights, roleKeyAttrs, ROLE_KEY_CUT, squadStatus, careerOf, medicalOf, squadDepth, squadPlan, positionsOf } from '../src/game/player-insight.js';

const at = (v = 10, o = {}) => Object.assign(Object.fromEntries(['fin', 'lon', 'pas', 'cro', 'dri', 'fir', 'tec', 'hea', 'tck', 'mar', 'fk', 'pen', 'cor', 'dec', 'ant', 'pos', 'otb', 'vis', 'com', 'cmp', 'con', 'wor', 'agg', 'bra', 'ldr', 'tea', 'fla', 'det', 'pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum', 'nat', 'ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc'].map((k) => [k, v])), o);
const player = (id, o = {}) => ({ id, name: `P${id}`, born: '2000-01-01', nat: 'EN', pos: ['ST'], posR: { ST: 20 }, at: at(), ca: 120, pa: 140, clubId: 1, con: { wage: 1000, until: '2028-06-30', role: 'first' }, stats: {}, ...o });
function world() {
  const players = { 1: player(1), 2: player(2, { pos: ['DC'], posR: { DC: 20, DM: 12 }, inj: { type: 'calf', until: '2026-10-01', since: '2026-09-01', days: 30 }, injHist: [{ k: 'calf', d: '2026-09-01', days: 30 }] }), 3: player(3, { pos: ['DC'], posR: { DC: 18 }, nat: 'TR' }) };
  const fixtures = {
    10: { id: 10, date: '2026-08-10', season: 2026, compId: 5, home: 1, away: 9, result: { hg: 2, ag: 1, ratings: { 1: 78, 2: 66 }, lineups: { h: [1, 2] }, ev: [{ t: 'g', m: 20, side: 'h', p: 1, a: 2 }], motm: 1 } },
    11: { id: 11, date: '2026-08-17', season: 2026, compId: 5, home: 9, away: 1, result: { hg: 1, ag: 0, ratings: { 1: 61 }, lineups: { a: [3, 2, 4, 5, 6, 7, 8, 12, 13, 14, 15, 1] }, ev: [{ t: 'sub', m: 60, side: 'a', p: 1, a: 3 }] } },
    12: { id: 12, date: '2026-08-24', season: 2026, compId: 5, home: 1, away: 8, result: null },
  };
  return { date: '2026-09-10', season: 2026, players, fixtures, clubs: { 1: { id: 1, country: 'EN', squad: [1, 2, 3], loanedOut: [], finance: { wageBudget: 5000 } } }, countries: {}, transfers: { log: [{ pid: 3, date: '2026-07-15', from: 7, to: 1, fee: 5e6, kind: 'transfer' }] }, me: { clubId: 1 } };
}

test('match log lists rated matches oldest first with result, minutes, goals and man of the match', () => {
  // Arrange
  const W = world();
  // Act
  const log = matchLog(W, 1, 10);
  // Assert
  assert.equal(log.length, 2);
  assert.deepEqual(log.map((x) => [x.rating, x.res, x.started, x.mins, x.g, x.motm, x.home]), [[7.8, 'W', true, 90, 1, true, true], [6.1, 'L', false, 30, 0, false, false]]);
  assert.equal(matchLog(W, 2)[0].a, 1, 'assist credited from the goal event');
  assert.equal(formOf(W, 1, 5).avg, (7.8 + 6.1) / 2);
});

test('competence words follow the 1–20 position rating and slots map to pitch positions', () => {
  assert.deepEqual([20, 18, 17, 15, 14, 10, 9, 5, 4].map(compOf), ['nat', 'nat', 'acc', 'acc', 'com', 'com', 'unc', 'unc', null]);
  assert.deepEqual(['DCL', 'STR', 'DL', 'MCR', 'AMR', 'DML'].map((s, i) => slotPos(s, ['CB', 'ST', 'FB', 'CM', 'W', 'DM'][i])), ['DC', 'ST', 'DL', 'MC', 'AMR', 'DM']);
  const pos = positionsOf(world().players[2]);
  assert.equal(pos.find((x) => x.pos === 'DC').k, 'nat'); assert.equal(pos.find((x) => x.pos === 'DM').k, 'com'); assert.equal(pos.find((x) => x.pos === 'ST').k, null);
});

test('strengths are high attributes that matter for the position, weaknesses low ones that matter', () => {
  // Arrange: a striker who finishes well and cannot head
  const pv = { pos: ['ST'], at: at(12, { fin: 18, otb: 16, hea: 6, tck: 3 }) };
  // Act
  const r = strengthsOf(pv);
  // Assert
  assert.deepEqual(r.strong.slice(0, 2).map((x) => x.k), ['fin', 'otb']);
  assert.ok(r.weak.some((x) => x.k === 'hea'), 'heading matters for a striker');
  assert.ok(!r.weak.some((x) => x.k === 'tck'), 'tackling does not matter for a striker');
});

test('role weights read the engine weights back: a target forward needs heading and strength', () => {
  const w = roleWeights('ST', 'tm');
  assert.equal(w.hea, 1); assert.ok(w.str > 0.8); assert.equal(w.tck, undefined);
});

test('role key attributes split the engine weights into ana (≥ .6) and yardımcı (≥ .3), heaviest first', () => {
  // Arrange: a target forward and a goalkeeper, read from the same weights roleRating uses
  const tm = roleKeyAttrs('ST', 'tm'); const gk = roleKeyAttrs('GK', 'gk');
  // Assert: the split follows the weights exactly
  assert.deepEqual(tm.w, roleWeights('ST', 'tm'));
  for (const k of tm.primary) assert.ok(tm.w[k] >= ROLE_KEY_CUT.primary, k);
  for (const k of tm.secondary) assert.ok(tm.w[k] >= ROLE_KEY_CUT.secondary && tm.w[k] < ROLE_KEY_CUT.primary, k);
  for (const k in tm.w) if (tm.w[k] < ROLE_KEY_CUT.secondary) assert.ok(!tm.primary.includes(k) && !tm.secondary.includes(k), k);
  assert.equal(tm.primary[0], 'hea'); assert.ok(tm.primary.includes('str')); assert.ok(!tm.primary.includes('tck') && !tm.secondary.includes('tck'));
  for (let i = 1; i < tm.primary.length; i++) assert.ok(tm.w[tm.primary[i - 1]] >= tm.w[tm.primary[i]]);
  // goalkeepers get their own attributes: reflexes first, no outfield finishing
  assert.equal(gk.primary[0], 'ref'); assert.ok(gk.primary.includes('han')); assert.ok(!gk.primary.includes('fin') && !gk.secondary.includes('fin'));
  // a role's extra weights change the list: the sweeper keeper puts one-on-ones first
  assert.equal(roleKeyAttrs('GK', 'sk').primary[0], 'one');
});

test('squad status marks a young player far below a high potential as a hot prospect', () => {
  const W = world();
  assert.equal(squadStatus(W, W.players[1]).k, 'first');
  const kid = player(9, { born: '2008-03-01', ca: 80, pa: 150, con: { role: 'backup' } });
  assert.equal(squadStatus(W, kid).k, 'prospect');
});

test('career rows take the club from the transfer log; medical lists the current injury and history', () => {
  const W = world(); W.players[3].stats = { 2025: { apps: 30, g: 2, a: 1, min: 2600, rSum: 2100, rN: 30, motm: 1 }, 2026: { apps: 2, g: 0, a: 0, min: 180, rSum: 140, rN: 2 } };
  const c = careerOf(W, 3);
  assert.deepEqual(c.seasons.map((s) => [s.season, s.clubId]), [[2026, 1], [2025, 7]]);
  assert.equal(c.seasons[1].avgR, 7); assert.equal(c.transfers[0].fee, 5e6);
  const m = medicalOf(W, W.players[2]);
  assert.equal(m.cur.left, 21); assert.equal(m.list.length, 1); assert.equal(m.days2y, 30);
});

test('squad depth ranks competent players per position and flags a thin position; planner counts against rules', () => {
  const W = world();
  const d = squadDepth(W, 1, [{ slot: 'DCL', g: 'CB' }, { slot: 'DCR', g: 'CB' }, { slot: 'ST', g: 'ST' }]);
  const dc = d.find((x) => x.pos === 'DC');
  assert.equal(dc.need, 2); assert.deepEqual(dc.list.map((x) => x.id).sort(), [2, 3]);
  assert.equal(dc.state, 'hole', 'one of two centre-backs is injured');
  assert.equal(d.find((x) => x.pos === 'ST').state, 'thin');
  const plan = squadPlan(W, 1);
  assert.equal(plan.n, 3); assert.equal(plan.foreign, 1); assert.equal(plan.wages, 3000); assert.equal(plan.wageBudget, 5000); assert.equal(plan.injured, 1);
});

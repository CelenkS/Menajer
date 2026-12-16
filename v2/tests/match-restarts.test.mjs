// Restarts: penalty positions (nobody in the box or the D, both teams mixed along the edge) and snappy dead-ball times.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, restartTime, RESTART_T } from '../src/match/engine.js';
import { defaultTactics } from '../src/match/tactics.js';
import { makeTeam } from './match-fixtures.mjs';
import { L, CY, BOX_D, BOX_HW } from '../src/match/geom.js';

/** Play 5 minutes, force a restart for side 0 at (ax, ay) in its attacking frame, return the positions when it is taken. */
function forced(type, ax, ay, seed, tac = {}) {
  const api = createMatch({ home: makeTeam(12, 'ra' + seed, { id: 1 }), away: makeTeam(12, 'rb' + seed, { id: 2 }), tactics: { home: { ...defaultTactics(), ...tac }, away: defaultTactics() }, seed: 'r' + seed });
  const m = api.match;
  for (let i = 0; i < 3000; i++) m.tick();
  while (m.phase !== 'play') m.tick();
  const [x, y] = m.tf(0, ax, ay);
  m.setRestart({ type, side: 0, x, y });
  let out = null; const ex = m.executeRestart.bind(m);
  m.executeRestart = (r) => {
    out = { t: m.clock - r.t0, rows: m.ps.filter((p) => !p.off).map((p) => { const [px, py] = m.tf(0, p.x, p.y); return { att: p.side === 0, gk: p.isGK, taker: p === r.taker, x: px, y: py }; }) };
    m.executeRestart = ex; return ex(r);
  };
  for (let g = 0; !out && g < 2000; g++) m.tick();
  return out;
}

test('penalty: nobody but the taker and the keeper is inside the box or the D, and both teams stand mixed along the edge', () => {
  for (const seed of [1, 2, 3]) {
    // Arrange / Act
    const { rows, t } = forced('pen', 94, 34, seed);
    const spot = [L - 11, CY];
    // Assert: positions
    const others = rows.filter((q) => !q.taker && !q.gk);
    for (const q of others) {
      const inBox = q.x > L - BOX_D && Math.abs(q.y - CY) < BOX_HW;
      assert.ok(!inBox, `player inside the box at ${q.x.toFixed(1)},${q.y.toFixed(1)}`);
      assert.ok(Math.hypot(q.x - spot[0], q.y - spot[1]) >= 9.15 - 0.3, 'player inside the D');
    }
    // near the box: at least 4 of each team, and most players have an opponent as their nearest neighbour (no two queues)
    const near = others.filter((q) => q.x > L - 26 && Math.abs(q.y - CY) < BOX_HW + 4);
    assert.ok(near.filter((q) => q.att).length >= 4 && near.filter((q) => !q.att).length >= 4, 'both teams around the box');
    let mixed = 0;
    for (const q of near) { const nb = near.filter((o) => o !== q).sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0]; if (nb && nb.att !== q.att) mixed++; }
    assert.ok(mixed / near.length >= 0.6, `only ${mixed}/${near.length} stand next to an opponent`);
    // the two teams are not on separate sides of the box
    const side = (att) => near.filter((q) => q.att === att).reduce((s, q) => s + Math.sign(q.y - CY), 0);
    assert.ok(Math.abs(side(true)) <= 2 && Math.abs(side(false)) <= 2, 'each team spread over both sides of the D');
    assert.ok(t >= 22 && t <= 28, `penalty taken after ${t.toFixed(1)} s`);
  }
});

test('goal kick: short build-up splits the centre-backs to the box corners, long pushes the team up; never a crowd around the keeper', () => {
  const inBox = (q) => q.x < BOX_D && Math.abs(q.y - CY) < BOX_HW;
  for (const [tac, plan] of [[{ playOut: true }, 'short'], [{ gkDist: 'long' }, 'long'], [{}, 'mixed']]) for (const seed of [4, 5]) {
    // Arrange / Act
    const { rows } = forced('gk', 5, 30, seed, tac);
    const mates = rows.filter((q) => q.att && !q.gk);
    // Assert: at most 3 team-mates in our box, none within 6 m of the keeper, nobody on the goal line
    assert.ok(mates.filter(inBox).length <= 3, `${plan}: ${mates.filter(inBox).length} team-mates in the box`);
    const gk = rows.find((q) => q.att && q.gk);
    for (const q of mates) { assert.ok(Math.hypot(q.x - gk.x, q.y - gk.y) >= 6, `${plan}: team-mate bunched by the keeper`); assert.ok(q.x >= 6, `${plan}: outfielder on the goal line`); }
    // opponents wait outside our box
    for (const q of rows.filter((r) => !r.att && !r.gk)) assert.ok(!inBox(q), `${plan}: opponent in our box at a goal kick`);
    if (plan === 'short') {
      assert.ok(mates.filter(inBox).length >= 2, 'short: the centre-backs split inside the box');
      assert.ok(mates.some((q) => q.x > 15 && q.x < 26 && Math.abs(q.y - CY) < 10), 'short: a pivot drops in front of the box');
      assert.ok(mates.filter((q) => Math.abs(q.y - CY) > 24 && q.x > 24).length >= 2, 'short: full-backs high and wide');
    }
    if (plan === 'long') {
      assert.equal(mates.filter(inBox).length, 0, 'long: nobody stays in the box');
      assert.ok(mates.filter((q) => q.x > 45).length >= 5, 'long: the team pushes up towards the landing zone');
    }
  }
});

test('dead-ball times are snappy: throw-in 3–6 s, goal kick 6–10, free kick 8–20, corner 11–19, penalty about 25', () => {
  // pure ranges
  for (const u of [0, 0.5, 1]) {
    const t = (type, ax, direct) => restartTime(type, ax, u, false, 1, 1, direct).tm;
    assert.ok(t('throw', 50) >= 3 && t('throw', 50) <= 6);
    assert.ok(t('gk', 5) >= 6 && t('gk', 5) <= 10);
    for (const [ax, d] of [[30, false], [80, false], [85, true]]) assert.ok(t('fk', ax, d) >= 8 && t('fk', ax, d) <= 20);
    assert.ok(t('corner', 105) >= 11 && t('corner', 105) <= 19);
    assert.ok(t('pen', 94) >= 23 && t('pen', 94) <= 27);
  }
  assert.ok(restartTime('fk', 85, 0.5, false, 1, 1, true).tm > restartTime('fk', 30, 0.5).tm, 'a dangerous free kick takes longer');
  assert.ok(restartTime('throw', 80, 0.5, false, 1, 0.8).tm < restartTime('throw', 80, 0.5).tm, 'chasing the game is quicker');
  assert.ok(restartTime('gk', 5, 0.5, false, 1.5).tm > restartTime('gk', 5, 0.5).tm, 'time-wasting is slower');
  assert.ok(RESTART_T.throw[1] <= 6);
  // in a played match (the taker may need a moment to reach the ball)
  const api = createMatch({ home: makeTeam(12, 'da', { id: 1 }), away: makeTeam(12, 'db', { id: 2 }), tactics: { home: defaultTactics(), away: defaultTactics() }, seed: 'dur1' });
  const m = api.match; const dur = {}; const ex = m.executeRestart.bind(m);
  m.executeRestart = (r) => { (dur[r.type] ||= []).push(m.clock - r.t0 - (r.stop || 0)); return ex(r); }; // the restart itself, without natural stoppages (treatment, booking, subs)
  m.runToEnd();
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const lim = { throw: [3, 6.5], gk: [6, 11], fk: [8, 21], corner: [11, 20] };
  for (const k in lim) if (dur[k]?.length) { const v = med(dur[k]); assert.ok(v >= lim[k][0] && v <= lim[k][1], `${k} median ${v.toFixed(1)} s`); }
  assert.ok(dur.throw.length >= 20, 'throw-ins happen');
});

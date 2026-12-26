// 3D carried ball (render3d/dribble.js): touches on the run cycle's foot contacts, a rolling ball between them, kept
// within 0.6 m of the engine ball. Pure: a carrier is driven along a line or an arc at a set speed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDribble, stepDribble, footPoint, nextContact, knockSpeed, touchSteps, tapeAhead, skillBall, DRB } from '../src/render3d/dribble.js';
import { newPose, locomotion, cycleLen, DRIB_K, legReach, CH } from '../src/render3d/pose.js';
import { createTape } from '../src/render/tape.js';

/** Drive a carrier for `secs` at speed sp (turning at `turn` rad/s, marked at `press` m); returns what the ball did. */
function run(sp, { press = 20, turn = 0, secs = 8, ks = 1.2, take = null } = {}) {
  const D = createDribble(); const dt = 1 / 60; let x = 20, y = 30, ang = 0, ph = 0, t = 0; const F = [0, 0];
  const r = { touches: 0, steps: 0, err: 0, minAhead: 9, maxAhead: -9, atFoot: 0, cuts: 0, feint: 0, lat: [] };
  for (let i = 0; i < secs / dt; i++) {
    ang += turn * dt; const vx = Math.cos(ang) * sp, vy = Math.sin(ang) * sp; x += vx * dt; y += vy * dt; t += dt;
    ph += sp * dt / (cycleLen(sp) * DRIB_K) * 2 * Math.PI;
    const ex = x + Math.cos(ang) * 0.55, ey = y + Math.sin(ang) * 0.55;   // the engine keeps its ball 0.55 m ahead along the heading
    const n0 = D.nPh, s0 = D.nS;
    const ahead = (T) => (turn ? [x + (Math.sin(ang + turn * T) - Math.sin(ang)) * sp / turn, y - (Math.cos(ang + turn * T) - Math.cos(ang)) * sp / turn, ang + turn * T] : [x + vx * T, y + vy * T, ang]);
    stepDribble(D, { pid: 7, px: x, py: y, ang, sp, ph, vx, vy, ex, ey, foot: 'R', press, ks, t, ahead, take: take && t > take.t - 0.8 && t < take.t + 0.8 ? take : null }, dt);
    if (i > 0 && D.lPh === n0 && D.nPh !== n0) { r.touches++; footPoint(x, y, ang, sp, s0, ks, F); r.atFoot = Math.max(r.atFoot, Math.hypot(D.x - F[0], D.y - F[1])); if (D.lCut) r.cuts++; }
    r.feint = Math.max(r.feint, D.feint);
    if (t > 1) { r.err = Math.max(r.err, Math.hypot(D.x - ex, D.y - ey)); const a = (D.x - x) * Math.cos(ang) + (D.y - y) * Math.sin(ang); r.minAhead = Math.min(r.minAhead, a); r.maxAhead = Math.max(r.maxAhead, a);
      r.lat.push((D.x - x) * Math.sin(ang) - (D.y - y) * Math.cos(ang)); }
  }
  r.steps = ph / Math.PI; r.every = r.steps / Math.max(1, r.touches); return r;
}

test('dribble: a touch every 2-4 steps jogging in space, every step or two walking or tightly marked, longer knock-ons sprinting', () => {
  // Arrange / Act
  const jog = run(3.5), walk = run(1.2), marked = run(3.5, { press: 1.8 }), sprint = run(7.2);
  // Assert
  assert.ok(jog.every >= 2 && jog.every <= 4, `jog: every ${jog.every.toFixed(1)} steps`);
  assert.ok(walk.every <= 2.2 && marked.every <= 1.6, `walk every ${walk.every.toFixed(1)}, marked every ${marked.every.toFixed(1)}`);
  assert.ok(sprint.every >= 3.2, `sprint: every ${sprint.every.toFixed(1)} steps`);
  assert.ok(sprint.maxAhead > jog.maxAhead - 0.05 && jog.maxAhead > marked.maxAhead + 0.1, `knock-on ${sprint.maxAhead.toFixed(2)} / ${jog.maxAhead.toFixed(2)} / ${marked.maxAhead.toFixed(2)} m ahead`);
});

test('dribble: each touch meets the touch foot, the ball rolls ahead between touches and never goes through the legs', () => {
  for (const sp of [1.2, 3.5, 7.2]) {
    const r = run(sp);
    assert.ok(r.atFoot < 0.12, `${sp} m/s: ball ${r.atFoot.toFixed(2)} m from the boot at the touch`);
    assert.ok(r.minAhead > 0.3, `${sp} m/s: ball stays in front (${r.minAhead.toFixed(2)} m)`);
    assert.ok(r.maxAhead - r.minAhead > 0.08 || sp < 1.5, `${sp} m/s: it rolls away and is caught up (${r.minAhead.toFixed(2)}..${r.maxAhead.toFixed(2)})`);
  }
});

test('dribble: the drawn ball stays within 0.6 m of the engine ball (straight, sprinting, turning, take-on)', () => {
  for (const r of [run(3.5), run(7.2), run(3.5, { turn: 1.8 }), run(5, { turn: -2.4, press: 3 }), run(4, { take: { t: 3, side: 1, ok: true } })])
    assert.ok(r.err <= DRB.BOUND + 1e-6, `strayed ${r.err.toFixed(3)} m`);
});

test('dribble: a bend in the run brings an early cut touch (inside or outside of the boot)', () => {
  const r = run(3.5, { turn: 1.8 });
  assert.ok(r.cuts >= 2 && r.every <= 2.2, `cuts ${r.cuts}, every ${r.every.toFixed(1)} steps`);
});

test('dribble: a take-on drops the shoulder toward the defender, then knocks the ball past him the other way', () => {
  const r = run(4, { take: { t: 3, side: 1, ok: true } }), base = run(4);
  assert.ok(r.feint > 0.8, `feint ${r.feint.toFixed(2)}`);
  const minLat = (q) => Math.min(...q.lat);
  assert.ok(minLat(r) < minLat(base) - 0.12, `knocked to the far side: ${minLat(r).toFixed(2)} vs ${minLat(base).toFixed(2)}`);
});

test('dribble helpers: contacts at the gait phases, knock speed rolls the distance in time, fewer steps when marked', () => {
  assert.ok(Math.abs(nextContact(0, 0) - Math.PI / 2) < 1e-9 && Math.abs(nextContact(0, 1) - 1.5 * Math.PI) < 1e-9 && Math.abs(nextContact(Math.PI, 0) - 2.5 * Math.PI) < 1e-9);
  const u = knockSpeed(3, 1, DRB.A); assert.ok(Math.abs(u * 1 - DRB.A / 2 - 3) < 1e-9);   // d = uT − aT²/2
  const s = knockSpeed(0.2, 1.4, DRB.A); assert.ok(Math.abs(s * s / (2 * DRB.A) - 0.2) < 1e-9);   // a soft touch stops where the foot will be
  assert.ok(touchSteps(3.5, 1.5, false) < touchSteps(3.5, 12, false) && touchSteps(7, 12, false) > touchSteps(3.5, 12, false) && touchSteps(7, 12, true) <= 2);
});

test('dribble pose: the scheduled touch foot reaches out at its touch, the other foot does not, a cut turns the leg in', () => {
  const sp = 3.5; const tch = { nPh: 1.5 * Math.PI, nS: 1, lPh: -1e9, lS: 0, cut: 0, lCut: 0 };
  const P = newPose(), Q = newPose(), W = newPose();
  locomotion(P, tch.nPh, sp, { dribble: true, tch }); locomotion(Q, tch.nPh, sp, { dribble: true, tch: { ...tch, nPh: 1e9 } }); locomotion(W, tch.nPh, sp);
  assert.ok(legReach(P[CH.thR], P[CH.knR]) > legReach(Q[CH.thR], Q[CH.knR]) + 0.02, 'touch foot reaches further');
  const P2 = newPose(); locomotion(P2, tch.nPh, sp, { dribble: true, tch: { ...tch, nS: 0 } });
  assert.ok(Math.abs(legReach(P2[CH.thR], P2[CH.knR]) - legReach(Q[CH.thR], Q[CH.knR])) < 0.02, 'no touch on this foot');
  const C = newPose(); locomotion(C, tch.nPh, sp, { dribble: true, tch: { ...tch, cut: 1 } });
  assert.ok(C[CH.abtR] < P[CH.abtR] - 0.15, 'inside cut: the leg comes across the body');
  assert.ok(Q[CH.y] < W[CH.y], 'lower on the ball');
});

test('tapeAhead reads the carrier further on the tape, null past its end or once the ball has gone', () => {
  const tape = createTape(); for (let i = 0; i <= 10; i++) tape.push({ t: i * 0.1, players: [{ id: 7, side: 0, x: 10 + i * 0.4, y: 30, face: 0 }, { id: 8, side: 1, x: 40, y: 30, face: Math.PI }], ball: { x: 10.55 + i * 0.4, y: 30, z: 0, owner: i < 8 ? 7 : null } });
  const o = [0, 0, 0]; assert.ok(tapeAhead(tape, 7, 0.35, o) && Math.abs(o[0] - 11.4) < 1e-6 && o[2] === 0);
  assert.equal(tapeAhead(tape, 7, 0.95, o), null); assert.equal(tapeAhead(tape, 7, 2, o), null);
});

test('skill move ball: barely moves while the feet work round it, knocked past after the contact', () => {
  const pre = skillBall(0.4, 0.6, 1), at = skillBall(0.6, 0.6, 1), post = skillBall(1, 0.6, 1);
  assert.ok(Math.abs(pre[0] - 0.42) < 0.08 && Math.abs(at[0] - pre[0]) < 0.08 && post[0] > 0.9 && post[1] > 0.15);
});

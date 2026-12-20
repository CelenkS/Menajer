// 3D match view: pure parts (camera shots, procedural poses). The WebGL view itself is checked in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shotFor, createCam3d, follow3d, cineShot } from '../src/render3d/cam3d.js';
import { newPose, locomotion, clipPose, cycleLen, legDrop, legReach, dribbleOffset, CH, NCH, STAND_Y, CLIPS, kf, mirror } from '../src/render3d/pose.js';

test('broadcast camera: low gantry close to the touchline, about 29 m wide at the default zoom (TV-close), tighter with zoom', () => {
  const w = (z) => { const s = shotFor('tv', z, 52.5, 34, 16 / 9); const d = Math.hypot(s.px - s.lx, s.py - s.ly, s.pz - s.lz); return 2 * d * Math.tan(Math.atan(Math.tan(s.fov * Math.PI / 360) * 16 / 9)); };
  const s = shotFor('tv', 1, 52.5, 34, 16 / 9); assert.ok(s.pz >= 10 && s.pz <= 13, `height ${s.pz}`); assert.ok(s.py > 80, 'behind the near touchline');
  assert.ok(Math.abs(w(1) - 29) < 1.5, `width ${w(1)}`); assert.ok(w(0) > w(1) && w(1) > w(2));
});
test('every camera mode looks at the pitch from outside it and keeps a sane field of view', () => {
  for (const m of ['tv', 'near', 'top', 'endR', 'endL']) for (const z of [0, 1, 2]) for (const [x, y] of [[0, 0], [52.5, 34], [105, 68]]) {
    const s = shotFor(m, z, x, y, 1.6); for (const v of Object.values(s)) assert.ok(Number.isFinite(v), m);
    assert.ok(s.fov >= 6 && s.fov <= 75, `${m} fov ${s.fov}`); assert.ok(s.pz > 5, m);
  }
  assert.ok(shotFor('endR', 1, 90, 34, 1.6).px > 105); assert.ok(shotFor('endL', 1, 10, 34, 1.6).px < 0);
});
test('the follow camera springs toward the ball and snaps on a cut', () => {
  const c = createCam3d('tv', 1); follow3d(c, { x: 20, y: 34 }, 0.016, { snap: true }); assert.equal(Math.round(c.x), 20);
  for (let i = 0; i < 30; i++) follow3d(c, { x: 80, y: 34 }, 0.016); assert.ok(c.x > 20 && c.x < 80, 'moves smoothly, not a jump');
  const q = cineShot({ px: 52.5, py: 100, pz: 20, lx: 52.5, ly: 46, lz: 1, visW: 66 }, 1.6); assert.ok(q.fov > 10 && q.fov < 60);
});
test('stride and swing amplitude keep the stance foot planted (no foot sliding)', () => {
  assert.ok(cycleLen(1.4) > 1.3 && cycleLen(1.4) < 1.7); assert.ok(cycleLen(8) > 3.4 && cycleLen(8) <= 4);
  for (const sp of [1.4, 4, 7]) {   // forward foot speed relative to the hip at mid-stance ≈ ground speed
    const C = cycleLen(sp), dph = 2 * Math.PI * sp / C * 1e-3; const P0 = newPose(), P1 = newPose();
    locomotion(P0, Math.PI, sp); locomotion(P1, Math.PI + dph, sp);
    const reach = (P) => 0.44 * Math.sin(P[CH.thL]) + 0.43 * Math.sin(P[CH.thL] - P[CH.knL]);
    const v = (reach(P0) - reach(P1)) / 1e-3; assert.ok(Math.abs(v - sp) / sp < 0.35, `speed ${sp}: foot ${v.toFixed(2)}`);
  }
});
test('locomotion keeps a foot on the turf and the pelvis at a human height', () => {
  const P = newPose();
  for (const sp of [0, 1, 3, 6, 9]) for (let ph = 0; ph < 6.3; ph += 0.3) {
    locomotion(P, ph, sp, { t: ph }); for (let i = 0; i < NCH; i++) assert.ok(Number.isFinite(P[i]));
    assert.ok(P[CH.y] > 0.8 && P[CH.y] <= STAND_Y + 0.06, `y ${P[CH.y]} at ${sp}`);
    const low = Math.min(legDrop(P[CH.thL], P[CH.knL]), legDrop(P[CH.thR], P[CH.knR])); assert.ok(low < 0.9);
  }
});
test('every clip the animation track emits has a pose, finite and in range', () => {
  const names = [...Object.keys(CLIPS), 'gkdM', 'gkdL', 'gkdH', 'gktip', 'dive', 'tip', 'celeb', 'skill_stepover', 'skill_roulette'];
  const P = newPose();
  for (const n of names) for (const u of [0, 0.3, 0.55, 0.8, 1]) for (const side of ['L', 'R', undefined]) {
    assert.ok(clipPose(P, n, u, { side, t: u * 3, seed: 2 }), n);
    for (let i = 0; i < NCH; i++) assert.ok(Number.isFinite(P[i]), `${n} ch ${i}`);
    assert.ok(P[CH.y] > 0.1 && P[CH.y] < 1.7, `${n} y ${P[CH.y]}`);
  }
  // a dive to the keeper's left rolls left, to the right rolls right
  clipPose(P, 'gkdM', 0.6, { side: 'L' }); const l = P[CH.roll]; clipPose(P, 'gkdM', 0.6, { side: 'R' }); assert.ok(l > 1 && P[CH.roll] < -1);
  assert.equal(kf([0, 1, 1, 3], 0.5), 2); const M = newPose(); M[CH.thL] = 0.4; mirror(M); assert.equal(+M[CH.thR].toFixed(3), 0.4);
});
test('near camera: low and close, trails the run, springs smoothly', () => {
  const s = shotFor('near', 1, 60, 30, 16 / 9, 0, {}, 1); assert.ok(s.pz > 4 && s.pz < 8, `height ${s.pz}`);
  const d = Math.hypot(s.px - s.lx, s.py - s.ly, s.pz - s.lz); assert.ok(d > 12 && d < 22, `distance ${d}`); assert.ok(s.px < 60, 'behind play going right');
  const c = createCam3d('near', 1); follow3d(c, { x: 30, y: 30, vx: 6, vy: 0 }, 0.016, { snap: true }); const x0 = c.shot.px;
  follow3d(c, { x: 30, y: 30, vx: -6, vy: 0 }, 0.016); assert.ok(Math.abs(c.shot.px - x0) < 1, 'a sudden reversal does not jerk the frame');
});
test('dribble: the ball is nearest the touch foot as it reaches out, then rolls ahead', () => {
  const P = newPose(); const sp = 5; const tp = 1.5 * Math.PI;
  locomotion(P, tp, sp, { dribble: true }); const reach = legReach(P[CH.thR], P[CH.knR]);
  const near = dribbleOffset(tp, sp)[0], far = dribbleOffset(tp + Math.PI, sp)[0];
  assert.ok(Math.abs(near - reach) < 0.2, `ball ${near.toFixed(2)} foot ${reach.toFixed(2)}`); assert.ok(far > near + 0.3, 'rolls ahead between touches');
  assert.ok(dribbleOffset(tp, sp, 'R')[1] < 0 && dribbleOffset(Math.PI / 2, sp, 'L')[1] > 0, 'on the touch foot side');
});

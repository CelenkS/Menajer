// 3D match view: pure parts (camera shots, procedural poses). The WebGL view itself is checked in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shotFor, createCam3d, follow3d, cineShot, crowdZoom } from '../src/render3d/cam3d.js';
import { newPose, locomotion, clipPose, cycleLen, legDrop, legReach, dribbleOffset, CH, NCH, STAND_Y, CLIPS, kf, mirror, goalPose } from '../src/render3d/pose.js';
import { setSunShade, sunShadeJs, shadeIris } from '../src/render3d/sunshade.js';

test('broadcast camera: a fixed gantry high and far back in the main stand, about 46 m wide across the centre spot at the default zoom (players ~8 % of the frame), tighter with zoom', () => {
  const w = (z) => { const s = shotFor('tv', z, 52.5, 34, 16 / 9); const d = Math.hypot(s.px - 52.5, s.py - 34, s.pz); return 2 * d * Math.tan(Math.atan(Math.tan(s.fov * Math.PI / 360) * 16 / 9)); };
  const s = shotFor('tv', 1, 52.5, 34, 16 / 9); assert.ok(s.pz >= 15 && s.pz <= 30, `height ${s.pz}`); assert.ok(s.py > 85, 'behind the near touchline');
  assert.ok(Math.abs(w(1) - 46) < 3, `width ${w(1)}`); assert.ok(w(0) > w(1) && w(1) > w(2));
});
test('broadcast camera keeps one framing in open play: rail fixed, yaw capped, far touchline and ball always in frame', () => {
  const A = 16 / 9; const s0 = shotFor('tv', 1, 52.5, 34, A);
  const proj = (s, P) => { const f = [s.lx - s.px, s.ly - s.py, s.lz - s.pz]; const fl = Math.hypot(...f); for (let i = 0; i < 3; i++) f[i] /= fl;
    const rl = Math.hypot(f[1], f[0]); const r = [f[1] / rl, -f[0] / rl, 0]; const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const d = [P[0] - s.px, P[1] - s.py, P[2] - s.pz]; const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; const t = Math.tan(s.fov / 2 * Math.PI / 180);
    return [(d[0] * r[0] + d[1] * r[1]) / z / t / A, (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / z / t]; };
  for (let x = 0; x <= 105; x += 7.5) for (let y = 0; y <= 68; y += 6.8) {
    const s = shotFor('tv', 1, x, y, A);
    assert.equal(s.py, s0.py); assert.equal(s.pz, s0.pz); assert.ok(Math.abs(s.px - 52.5) <= 16, 'slide capped');
    assert.ok(Math.abs(Math.atan2(s.lx - s.px, s.py - s.ly)) <= 19.01 * Math.PI / 180, `yaw at ${x},${y}`);
    const b = proj(s, [x, y, 0.5]); assert.ok(Math.abs(b[0]) < 0.9 && Math.abs(b[1]) < 0.9, `ball in frame at ${x},${y}: ${b}`);
    const f = proj(s, [s.lx, 0, 0])[1]; assert.ok(f > 0.3 && f < 0.85, `far touchline at ${x},${y}: ${f}`);
  }
});
test('broadcast camera on a fast switch of play: the ball stays well inside the frame and the pan stays smooth', () => {
  const A = 16 / 9;
  const proj = (s, P) => { const f = [s.lx - s.px, s.ly - s.py, s.lz - s.pz]; const fl = Math.hypot(...f); for (let i = 0; i < 3; i++) f[i] /= fl;
    const rl = Math.hypot(f[1], f[0]); const r = [f[1] / rl, -f[0] / rl, 0]; const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const d = [P[0] - s.px, P[1] - s.py, P[2] - s.pz]; const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; const t = Math.tan(s.fov / 2 * Math.PI / 180);
    return [(d[0] * r[0] + d[1] * r[1]) / z / t / A, (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / z / t]; };
  for (const [a, b, v] of [[[20, 60], [75, 10], 28], [[30, 10], [85, 62], 30], [[52, 34], [10, 34], 32], [[80, 64], [25, 64], 26], [[15, 34], [90, 30], 34]]) {
    const c = createCam3d('tv', 1); follow3d(c, { x: a[0], y: a[1] }, 1 / 60, { snap: true }); for (let i = 0; i < 60; i++) follow3d(c, { x: a[0], y: a[1] }, 1 / 60);
    const T = Math.hypot(b[0] - a[0], b[1] - a[1]) / v; let prev = null, pv = null;
    for (let i = 0; i < 180; i++) { const k = Math.min(1, i / 60 / T), mv = k < 1, bx = a[0] + (b[0] - a[0]) * k, by = a[1] + (b[1] - a[1]) * k;
      const s = follow3d(c, { x: bx, y: by, vx: mv ? (b[0] - a[0]) / T * 0.3 : 0, vy: mv ? (b[1] - a[1]) / T * 0.3 : 0 }, 1 / 60);
      const p = proj(s, [bx, by, 0.3]); assert.ok(Math.abs(p[0]) < 0.8 && Math.abs(p[1]) < 0.88, `ball at ${bx.toFixed(1)},${by.toFixed(1)}: ${p}`);
      const cur = [s.lx, s.ly]; if (prev) { const vel = [(cur[0] - prev[0]) * 60, (cur[1] - prev[1]) * 60]; if (pv) assert.ok(Math.hypot(vel[0] - pv[0], vel[1] - pv[1]) * 60 < 1000, 'pan jerk'); pv = vel; } prev = cur; }
  }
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
test('a figure drawn larger than life (o.scale) shortens its stride on its own legs so the planted foot holds; cadence from the real speed', () => {
  const reach = (P) => legReach(P[CH.thL], P[CH.knL]);
  for (const sp of [3, 6.5]) for (const k of [1.2, 1.32]) {
    const C = cycleLen(sp), dph = 2 * Math.PI * sp / C * 1e-3; const A0 = newPose(), A1 = newPose(), B0 = newPose(), B1 = newPose();
    locomotion(A0, Math.PI, sp); locomotion(A1, Math.PI + dph, sp); locomotion(B0, Math.PI, sp, { scale: k }); locomotion(B1, Math.PI + dph, sp, { scale: k });
    const va = (reach(A0) - reach(A1)) / 1e-3, vb = (reach(B0) - reach(B1)) / 1e-3;
    assert.ok(Math.abs(vb * k / va - 1) < 0.06, `speed ${sp}, scale ${k}: drawn foot ${(vb * k).toFixed(2)} vs ${va.toFixed(2)}`);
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

// ---- gait, clips and camera lead (animation pass 2) ----
const ankle = (P, s) => { const th = P[s ? CH.thR : CH.thL], kn = P[s ? CH.knR : CH.knL], ab = P[s ? CH.abtR : CH.abtL];
  return [legReach(th, kn), P[CH.y] - 0.05 - legDrop(th, kn) * Math.cos(ab)]; };
/** share of a cycle with neither ankle on the turf, and the worst slide of a planted ankle (m) */
function gait(sp, dir = 0) {
  const P = newPose(); const C = cycleLen(sp, dir); const N = 360; let air = 0, slide = 0; let prev = null;
  for (let i = 0; i <= N; i++) {
    locomotion(P, i / N * 2 * Math.PI, sp, { dir }); const d = i / N * C; const a = [ankle(P, 0), ankle(P, 1)];
    // lowest point of each boot (ball of the foot 12 cm ahead of the ankle, heel 5 cm behind) above the turf
    const sole = (s) => { const f = P[s ? CH.ftR : CH.ftL]; return a[s][1] - 0.08 - Math.max(0.12 * Math.sin(f), -0.05 * Math.sin(f)); };
    if (sole(0) > 0.012 && sole(1) > 0.012) air++;
    if (prev) for (let s = 0; s < 2; s++) if (a[s][1] < 0.084 && prev[s][1] < 0.084) slide = Math.max(slide, Math.abs((a[s][0] + d * Math.cos(dir)) - prev[s][0]));
    prev = a.map((x) => [x[0] + d * Math.cos(dir), x[1]]);
  }
  return { air: air / N, slide };
}
test('gait: walking keeps a foot down, a run has a flight phase that grows to a sprint; planted feet do not slide', () => {
  const w = gait(1.4), j = gait(3.2), s = gait(8);
  assert.equal(w.air, 0, 'walk: always a foot on the turf'); assert.ok(j.air > 0.08, `jog flight ${j.air}`); assert.ok(s.air > j.air + 0.15, `sprint flight ${s.air} vs jog ${j.air}`);
  for (const g of [w, j, s]) assert.ok(g.slide < 0.004, `slide ${g.slide}`);
  // cadence (steps per second) rises with speed; stride too
  assert.ok(8 / cycleLen(8) > 3.2 / cycleLen(3.2) * 1.3 && cycleLen(8) > cycleLen(3.2) * 1.4);
});
test('gait: sprint arms pump from the shoulder with an elbow that closes in front and opens behind; heel comes up to the seat', () => {
  const P = newPose(); const rng = (sp) => { let lo = 9, hi = -9, elF = 0, elB = 9, kn = 0;
    for (let i = 0; i < 64; i++) { locomotion(P, i / 64 * 2 * Math.PI, sp); lo = Math.min(lo, P[CH.shL]); hi = Math.max(hi, P[CH.shL]); kn = Math.max(kn, P[CH.knL]);
      if (P[CH.shL] > 0.3) elF = Math.max(elF, P[CH.elL]); if (P[CH.shL] < -0.3) elB = Math.min(elB, P[CH.elL]); }
    return { amp: hi - lo, elF, elB, kn }; };
  const j = rng(3.2), s = rng(8.2);
  assert.ok(s.amp > j.amp * 1.4 && s.amp > 1.6, `arm swing sprint ${s.amp} jog ${j.amp}`);
  assert.ok(s.elF > s.elB + 0.3 && s.elB > 0.8, `elbow front ${s.elF} back ${s.elB}`);
  assert.ok(s.kn > 2.0 && j.kn < s.kn - 0.4, `heel recovery ${s.kn} vs ${j.kn}`);
  // braking leans back, accelerating leans forward
  locomotion(P, 1, 6, { acc: 4 }); const f = P[CH.lean]; locomotion(P, 1, 6, { acc: -6 }); assert.ok(P[CH.lean] < f - 0.3);
});
test('gait: back-pedal and side-shuffle take short quick steps with the feet planted', () => {
  assert.ok(cycleLen(2.5, Math.PI) < cycleLen(2.5) * 0.8 && cycleLen(2.5, Math.PI / 2) < cycleLen(2.5) * 0.7);
  assert.ok(gait(2.2, Math.PI).slide < 0.004);
  const P = newPose(); let ab = 0;
  for (let i = 0; i < 32; i++) { locomotion(P, i / 32 * 6.283, 2.2, { dir: Math.PI / 2 }); for (let k = 0; k < NCH; k++) assert.ok(Number.isFinite(P[k])); ab = Math.max(ab, Math.abs(P[CH.abtL])); }
  assert.ok(ab > 0.15, `shuffle steps out to the side (${ab})`);
});
test('clip keys: motion flows through a key that is not a turning point and never overshoots', () => {
  const k = [0, 0, 0.5, 1, 1, 3]; const v = (u) => kf(k, u);
  assert.ok((v(0.52) - v(0.48)) / 0.04 > 1, 'still moving at the middle key');
  const t = [0, 0, 0.5, 2, 1, 0]; for (let u = 0; u <= 1; u += 0.01) assert.ok(kf(t, u) <= 2 + 1e-9 && kf(t, u) >= -1e-9);
  // the shot: the kicking foot is still travelling forward fast at the contact (render/anim.js CLIP.shot: 0.9 s, contact 0.45)
  const P = newPose(); clipPose(P, 'shot', 0.43, {}); const a = legReach(P[CH.thR], P[CH.knR]); clipPose(P, 'shot', 0.47, {}); const b = legReach(P[CH.thR], P[CH.knR]);
  assert.ok((b - a) / (0.04 * 0.9) > 5, `foot speed at contact ${((b - a) / 0.036).toFixed(1)} m/s`);
  // after a slide the get-up starts on the back; new celebrations are finite
  clipPose(P, 'getup_b', 0, {}); assert.ok(P[CH.pitch] < -0.8); for (const seed of [5, 6]) { clipPose(P, 'celeb', 0.3, { seed, t: 1 }); for (let i = 0; i < NCH; i++) assert.ok(Number.isFinite(P[i])); }
});
test('driven shot: plant step, full backswing, a near-straight leg at the contact, a follow-through square to the target', () => {
  // Arrange
  const P = newPose(); const at = (u) => { clipPose(P, 'shot', u, {}); return Float64Array.from(P); };
  // Act (the clip is re-timed to its contact at 0.45, pose.js CLIPS.shot = retime(..., 0.55, 0.45))
  const plant = at(0.164), back = at(0.295), hit = at(0.45), follow = at(0.658);
  // Assert
  assert.ok(plant[CH.thL] > 0.35, 'the last stride reaches forward onto the plant foot');
  assert.ok(back[CH.knR] > 1.8 && back[CH.thR] < -0.6, 'backswing: heel up behind, thigh back');
  assert.ok(back[CH.knR] - plant[CH.knR] > 0.8, 'the backswing builds up during the clip instead of starting wound up');
  assert.ok(hit[CH.knR] < 0.3 && hit[CH.thR] > 0.3, 'the leg is almost straight and swinging through at the contact');
  assert.ok(follow[CH.thR] > 1, 'high follow-through');
  assert.ok(Math.abs(follow[CH.yaw]) + Math.abs(follow[CH.tw]) < 0.35, 'hips and shoulders stay square to the target (no spin round)');
});
test('near camera leads a fast ball: a 25 m/s pass stays in frame', () => {
  const c = createCam3d('near', 1); let x = 20; follow3d(c, { x, y: 30, vx: 0, vy: 0 }, 1 / 60, { snap: true });
  let worst = 0;
  for (let i = 0; i < 90; i++) { x += 25 / 60; follow3d(c, { x, y: 30, vx: 25 * 0.3, vy: 0 }, 1 / 60); if (i > 30) worst = Math.max(worst, Math.abs(c.shot.lx - x)); }
  assert.ok(worst < 6, `look-at ${worst.toFixed(1)} m off the ball (frame is ~18 m wide)`);
  const t = createCam3d('near', 1); follow3d(t, { x: 50, y: 30, vx: 0, vy: 0 }, 1 / 60, { snap: true }); for (let i = 0; i < 120; i++) follow3d(t, { x: 50, y: 30, vx: 0, vy: 0 }, 1 / 60);
  assert.ok(Math.abs(t.shot.lx - 50) < 0.5, 'settles on a still ball');
});

// ---------- post-goal cinematic camera stays out of the stands; visual ball curl ----------
import { standShell, bowlPlan, stadiumStyleFor } from '../src/render3d/stadium.js';
import { standDepth, standTop, standClear } from '../src/render3d/cam3d.js';
import { curlFlight, curlAt, curlShape, footOf } from '../src/render3d/curl.js';
import { createTape } from '../src/render/tape.js';

test('cinematic shots: the camera is never inside the stands, for every stadium style and size', () => {
  const shots = [];   // the post-goal close-ups (screens/match.js cutShot) along the near touchline, plus the ceremony's
  for (let lx = 6; lx <= 99; lx += 7) for (const ly of [3, 20, 40, 52, 64]) for (const e of [0, 0.5, 1]) for (const side of [1, -1])
    shots.push({ px: lx - side * (5 - e * 7), py: ly + 27, pz: 8.5, lx, ly, lz: 1.2, visW: 23 - e * 4 });
  shots.push({ px: 131, py: 34, pz: 24, lx: 10, ly: 34, lz: 6, visW: 86 }, { px: 22, py: 112, pz: 38, lx: 26, ly: 8, lz: 6, visW: 92 }, { px: 52.5, py: 94, pz: 13, lx: 52.5, ly: 51, lz: 1.2, visW: 40 });
  let n = 0;
  for (const cc of ['GB', 'SE', 'DE', 'IT', 'ES', 'TR', 'AR', 'AU', 'RU', 'US', 'FR', 'NO']) for (const id of [1, 2, 3]) for (const kind of [undefined, 'small', 'athletics']) for (const cap of [5000, 15000, 28000, 45000, 85000]) {
    const st = stadiumStyleFor(cc, { id, stadium: kind ? { kind } : null });
    const B = standShell(bowlPlan(cap, { geo: st.geo, steep: st.steep, tierBias: st.tierBias, roof: st.roof }), st.geo);
    for (const q of shots) { const s = cineShot(q, 16 / 9, {}, B); n++;
      assert.ok(standClear(B, s.px, s.py, s.pz, 1), `${cc}/${kind}/${cap}: camera in the stands at ${s.px.toFixed(1)},${s.py.toFixed(1)},${s.pz.toFixed(1)}`);
      // and nothing of the stands between the camera and what it looks at
      for (let i = 1; i < 20; i++) { const t = i / 20; const x = s.px + (s.lx - s.px) * t, y = s.py + (s.ly - s.py) * t, z = s.pz + (s.lz - s.pz) * t; const d = standDepth(B, x, y);
        if (d >= 0) assert.ok(z >= standTop(B, d), `${cc}/${cap}: view blocked`); }
      assert.ok(s.fov >= 6 && s.fov <= 75 && Number.isFinite(s.px + s.py + s.pz));
      // same view line: the look-at is kept and the camera only moved toward it
      const a = [q.px - q.lx, q.py - q.ly, q.pz - (q.lz || 0)], b = [s.px - s.lx, s.py - s.ly, s.pz - s.lz]; const cr = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / Math.hypot(...a) / Math.hypot(...b);
      assert.ok(cr < 1e-6 && s.lx === q.lx && s.ly === q.ly, 'composition kept');
    } }
  assert.ok(n > 10000);
  // the old failure: a boxy stand right behind the near touchline and the cut's camera at py 91, 8.5 m up
  const st = stadiumStyleFor('SE', { id: 1, stadium: { kind: 'small' } }); const B = standShell(bowlPlan(6000, { geo: st.geo, steep: st.steep, tierBias: st.tierBias }), st.geo);
  assert.ok(!standClear(B, 60, 91, 8.5), 'that position is inside the seats'); const s = cineShot({ px: 60, py: 91, pz: 8.5, lx: 62, ly: 64, lz: 1.2, visW: 23 }, 16 / 9, {}, B);
  assert.ok(standDepth(B, s.px, s.py) < 0 || s.pz > standTop(B, standDepth(B, s.px, s.py)) + 1);
});

test('ball curl: drawn path bends sideways but meets the engine at the strike and at the end of every flight', () => {
  // a synthetic tape: player 7 strikes from (80, 40) toward goal; then a lofted cross; the engine flies straight
  const tape = createTape(400); let t = 0; const push = (x, y, z, owner) => { tape.push({ t, players: [], ball: { x, y, z, owner } }); t += 0.1; };
  for (let i = 0; i < 5; i++) push(78 + i * 0.4, 40, 0, 7);
  for (let i = 1; i <= 10; i++) push(80 + i * 2.6, 40 - i * 0.5, 0.4 + i * 0.05, null);   // a shot: crosses x = 105 between frames 9 and 10
  for (let i = 0; i < 4; i++) push(106.5, 35, 0.5, null);
  push(30, 10, 0, 12); for (let i = 1; i <= 20; i++) push(30 + i * 1.5, 10 + i * 1.2, Math.sin(i / 20 * Math.PI) * 6, null); push(60, 34, 0.3, 5);
  const F = tape.frames; const seen = [];
  for (let i = 0; i < F.length - 1; i++) { const fl = curlFlight(F, i); if (fl && !seen.some((s) => s.ts === fl.ts)) seen.push(fl); }
  assert.equal(seen.length, 2, 'the shot and the cross curl');
  const [shot, cross] = seen; assert.equal(shot.kind, 'shot'); assert.equal(cross.kind, 'lofted');
  for (const fl of seen) {
    assert.deepEqual(curlAt(fl, fl.ts).map((v) => Math.abs(v)), [0, 0], 'strike point exact');
    assert.deepEqual(curlAt(fl, fl.te).map((v) => Math.abs(v)), [0, 0], 'arrival exact');
    assert.ok(Math.abs(curlAt(fl, fl.ts + (fl.te - fl.ts) / 3)[0]) + Math.abs(curlAt(fl, fl.ts + (fl.te - fl.ts) / 3)[1]) > 0.2, 'bends in between');
    // continuous: no jump at any frame boundary
    let prev = curlAt(fl, fl.ts).slice(); for (let tt = fl.ts; tt <= fl.te + 0.2; tt += 0.01) { const o = curlAt(fl, tt); assert.ok(Math.hypot(o[0] - prev[0], o[1] - prev[1]) < 0.08); prev = o.slice(); }
  }
  // the shot ends exactly where it crosses the goal line, so in/out is the engine's
  assert.ok(shot.te > F[13].t && shot.te < F[14].t, `ends at the line ${shot.te}`);
  // sideways only: the offset is perpendicular to the flight; right-footers bend it left of travel (inside of the foot)
  const o = curlAt(cross, cross.ts + 0.5); const hx = 1.5, hy = 1.2; assert.ok(Math.abs(o[0] * hx + o[1] * hy) < 1e-9);
  assert.equal(footOf(12), footOf(12)); assert.ok([0, 0.3, 0.5, 0.9, 1].every((u) => curlShape(u) >= 0 && curlShape(u) <= 1.0001));
  // the ball the view draws while a player owns it, or a short pass, never bends
  assert.equal(curlFlight(F, 2), null);
});
test('behind the goal looking far up the pitch tilts up to the far stand but keeps the ball in the lower frame', () => {
  const near = shotFor('endR', 1, 92, 34, 16 / 9), far = shotFor('endR', 1, 40, 34, 16 / 9);
  assert.ok(near.lz < 1.5, `near look stays low ${near.lz}`); assert.ok(far.lz > 3, `far look tilts up ${far.lz}`);
  const f = [far.lx - far.px, far.ly - far.py, far.lz - far.pz]; const fl = Math.hypot(...f);
  const b = [40 - far.px, 34 - far.py, 0 - far.pz]; const bl = Math.hypot(...b);
  const down = Math.asin(f[2] / fl) - Math.asin(b[2] / bl);   // ball below the view axis (radians)
  const ndc = Math.tan(down) / Math.tan(far.fov * Math.PI / 360);
  assert.ok(ndc > 0.2 && ndc < 0.8, `ball at ${ndc.toFixed(2)} below centre`);
});

test('goal staging: the scorer runs with his arms out, a team-mate holds him, the beaten side drops its heads; weight 0 leaves the pose', () => {
  const base = () => { const P = newPose(); locomotion(P, 1.2, 6, { t: 0 }); return P; };
  const P0 = base(); const same = goalPose(base(), 3, { w: 0, seed: 0 }); for (let i = 0; i < NCH; i++) assert.equal(same[i], P0[i]);
  const s = goalPose(base(), 1, { w: 1, style: 2, t: 0 }); assert.ok(s[CH.abL] > 1.3 && s[CH.abR] > 1.3, 'arms out like wings');
  const u = goalPose(base(), 1, { w: 1, style: 1, t: 0 }); assert.ok(u[CH.shR] > 2.5, 'one arm up to the crowd');
  const h = goalPose(base(), 2, { w: 1, t: 0 }); assert.ok(h[CH.shL] > 1.1 && h[CH.elL] > 0.9 && h[CH.lean] > 0.2, 'arms round him, leaning in');
  for (let k = 0; k < 3; k++) { const c = goalPose(base(), 3, { w: 1, seed: k }); assert.ok(c[CH.hd] > 0.3, 'head down'); for (let i = 0; i < NCH; i++) assert.ok(Number.isFinite(c[i])); }
});

test('goal replay shot camera (repS): lower and closer than the replay close-up, behind the shooter, opening up with the ball path', () => {
  const A = 16 / 9; const r = shotFor('rep', 2, 90, 30, A, 0, {}, 1), s = shotFor('repS', 2, 90, 30, A, 0, {}, 1);
  assert.ok(s.pz < r.pz && s.pz < 3, `lower ${s.pz} < ${r.pz}`);
  assert.ok(Math.hypot(s.px - s.lx, s.py - s.ly) < Math.hypot(r.px - r.lx, r.py - r.ly), 'closer');
  assert.ok(s.px < s.lx, 'behind the shooter (shooting toward x=105)');
  const c = createCam3d('tv', 2); c.dir = 'repS'; follow3d(c, { x: 90, y: 30 }, 1 / 30, { snap: true, span: 0, goalS: 1 });
  const d0 = Math.hypot(c.shot.px - c.shot.lx, c.shot.py - c.shot.ly), w0 = c.shot.fov;
  for (let i = 0; i < 30; i++) follow3d(c, { x: 90, y: 30 }, 1 / 30, { span: 14, goalS: 1 });
  const d1 = Math.hypot(c.shot.px - c.shot.lx, c.shot.py - c.shot.ly);
  assert.ok(d1 > d0 + 2 || c.shot.fov > w0 + 5, `opens up for a 14 m ball path (${d0.toFixed(1)} -> ${d1.toFixed(1)} m, fov ${w0.toFixed(0)} -> ${c.shot.fov.toFixed(0)})`);
  for (const v of Object.values(c.shot)) assert.ok(Number.isFinite(v));
});
test('night pitch bounce lights the crowd: none on the pitch, strongest on the first rows, fading back and up the stand', async () => {
  const { floodBounceJs, floodAtJs } = await import('../src/render3d/floodlit.js');
  assert.equal(floodBounceJs(52.5, 0, 34), 0, 'not on the pitch');
  const row1 = floodBounceJs(52.5, 2, 72), row30 = floodBounceJs(52.5, 12, 95), upper = floodBounceJs(52.5, 28, 115);
  assert.ok(row1 > row30 && row30 > upper && upper > 0, `${row1} ${row30} ${upper}`);
  assert.ok(row1 > floodAtJs(52.5, 2, 72), 'the first rows get more from the turf than from the beams\' spill');
});
test('broadcast camera keeps the nearest player in the picture above the bottom edge (small ground: low, close rail)', () => {
  const S6 = { x0: -11, x1: 116, y0: -9, y1: 77, r0: 9, back: 12.8, top: 8.63, roof: 'full', roofIn: 1.5, roofH: 12.83, tiers: [{ d0: 0, h0: 1.3, depth: 0.8, rise: 0.4886, rows: 16, fb: 0 }] };
  const A = 2.12; const v = (s, P) => { const f = [s.lx - s.px, s.ly - s.py, s.lz - s.pz]; const fl = Math.hypot(...f); for (let i = 0; i < 3; i++) f[i] /= fl;
    const rl = Math.hypot(f[1], f[0]); const r = [f[1] / rl, -f[0] / rl, 0]; const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const d = [P[0] - s.px, P[1] - s.py, P[2] - s.pz]; const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; return (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / z / Math.tan(s.fov / 2 * Math.PI / 180); };
  const s0 = shotFor('tv', 1, 52.5, 34, A, 0, {}, 0, S6), s1 = shotFor('tv', 1, 52.5, 34, A, 0, {}, 0, S6, 56.4);
  assert.ok(v(s0, [22, 56.4, 0]) < -1, 'without the hint the near full-back is below the frame');
  assert.ok(v(s1, [22, 56.4, 0]) > -0.97, `with it his feet are in: ${v(s1, [22, 56.4, 0])}`);
  assert.ok(v(s1, [s1.lx, 0, 0]) < 0.62, 'far touchline stays below the score bug');
  const h = (s) => (v(s, [52.5, 34, 1.8]) - v(s, [52.5, 34, 0])) * 50; assert.ok(h(s0) >= 8 && h(s1) >= 7, `player height ${h(s0)} / ${h(s1)}`);
  assert.equal(shotFor('tv', 1, 52.5, 34, A, 0, {}, 0, S6, 40).fov, s0.fov, 'a player already in the picture changes nothing');
  // follow3d low-passes the hint: one frame of a far hint barely moves the frame
  const c = createCam3d('tv', 1); c.shell = S6; c.aspect = A; follow3d(c, { x: 52.5, y: 34 }, 1 / 60, { snap: true, nearY: 40 }); const f0 = c.shot.fov;
  follow3d(c, { x: 52.5, y: 34 }, 1 / 60, { nearY: 60 }); assert.ok(Math.abs(c.shot.fov - f0) < 0.3, 'no jump');
});

test('broadcast camera: closes in on a crowded phase in the final third (players bigger, ball still framed), eases back as play opens', () => {
  assert.equal(crowdZoom(22, 95), 0, 'open play: the wide shot');
  assert.ok(crowdZoom(8, 95) > 0.35, 'a scramble in the box: about 40 % tighter');
  assert.ok(crowdZoom(8, 52.5) < crowdZoom(8, 95) * 0.5, 'midfield: only a little');
  assert.ok(crowdZoom(8, 95, 25) < 0.02, 'a long ball in flight: no tightening');
  const A = 16 / 9; const c = createCam3d('tv', 1); c.aspect = A; follow3d(c, { x: 92, y: 30 }, 1 / 60, { snap: true }); const f0 = c.shot.fov;
  follow3d(c, { x: 92, y: 30 }, 1 / 60, { crowd: 0.4 }); assert.ok(Math.abs(c.shot.fov - f0) < 0.2, 'no jump in one frame');
  for (let i = 0; i < 300; i++) follow3d(c, { x: 92, y: 30 }, 1 / 60, { crowd: 0.4 });
  assert.ok(c.shot.fov < f0 * 0.8, `tighter after a few seconds: ${f0} -> ${c.shot.fov}`);
  const s = c.shot; const f = [s.lx - s.px, s.ly - s.py, s.lz - s.pz]; const fl = Math.hypot(...f); f.forEach((_, i) => { f[i] /= fl; });
  const r = [f[1], -f[0], 0].map((x) => x / Math.hypot(f[0], f[1])); const d = [92 - s.px, 30 - s.py, 0.4 - s.pz]; const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const bx = (d[0] * r[0] + d[1] * r[1]) / z / Math.tan(s.fov * Math.PI / 360) / A; assert.ok(Math.abs(bx) < 0.8, `ball inside the frame: ${bx}`);
  for (let i = 0; i < 600; i++) follow3d(c, { x: 92, y: 30 }, 1 / 60, { crowd: 0 });
  assert.ok(Math.abs(c.shot.fov - f0) < 0.3, 'back to the wide shot');
});
test('day stand shade on the CPU (iris): open bowl lit, a point deep in the far stand\'s shadow dark; the iris opens only part of the way', () => {
  const V = (x, y, z) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } });
  const u = { uSunD: { value: V(0, 1, 0) }, uShBox: { value: { x: 0, y: 0, z: 0, w: 0, set(a, b, c, d) { Object.assign(this, { x: a, y: b, z: c, w: d }); } } }, uShH: { value: 0 }, uShOn: { value: 0 } };
  const k = Math.hypot(-0.45, 0.5, -0.66); const dir = { x: -0.45 / k, y: 0.5 / k, z: -0.66 / k };
  setSunShade(u, dir, { x0: -8, x1: 113, y0: -10, y1: 78, roof: 'full', roofIn: 2, roofH: 30 }, true);
  assert.equal(sunShadeJs(u, 52.5, 0, 75), 1, 'near touchline in sun');
  assert.equal(sunShadeJs(u, 52.5, 0, 2), 0, 'under the far stand in shade');
  setSunShade(u, dir, { x0: -8, x1: 113, y0: -10, y1: 78, roof: 'full', roofIn: 2, roofH: 30 }, false); assert.equal(sunShadeJs(u, 52.5, 0, 2), 1, 'off at night');
  assert.equal(shadeIris(1), 1); assert.ok(shadeIris(0) > 1.15 && shadeIris(0) < 1.4); assert.ok(shadeIris(0.5) < shadeIris(0));
});

import { seatOccupancy } from '../src/render3d/stadium.js';
import { loadRetry } from '../src/render3d/pitch3d.js';
test('seat occupancy: the expected head count is the attendance; fuller at halfway and low rows, no empty blocks', () => {
  // a synthetic far stand (z -20..-9, 20 rows) and an end (x 117..128): [x, y, z, rot, tier, away, depthFrac, roofed, corner, standing, block]
  const seats = []; for (let r = 0; r < 20; r++) { for (let x = -5; x <= 110; x += 0.5) seats.push([x, 1 + r * 0.45, -9 - r * 0.8, 0, 0, 0, r / 20, 0, 0, 0, 0]);
    for (let z = 0; z <= 68; z += 0.5) seats.push([117 + r * 0.8, 1 + r * 0.45, z, 0, 0, r < 8 && z > 40 ? 1 : 0, r / 20, 0, 0, 0, 0]); }
  for (const fill of [0.3, 0.6, 0.86, 0.97]) {
    const p = seatOccupancy(seats, fill, 0.6); const tot = p.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(tot / seats.length - fill) < 0.002, `fill ${fill}: ${tot / seats.length}`);
    const mean = (f) => { let s = 0, n = 0; seats.forEach((q, i) => { if (f(q)) { s += p[i]; n++; } }); return s / n; };
    const mid = mean((q) => q[2] < 0 && Math.abs(q[0] - 52.5) < 10 && q[6] < 0.3), flank = mean((q) => q[2] < 0 && Math.abs(q[0] - 52.5) > 50 && q[6] > 0.7);
    assert.ok(mid > flank * (fill < 0.9 ? 1.6 : 1.2), `fill ${fill}: halfway low ${mid.toFixed(2)} vs flank top ${flank.toFixed(2)}`);
    // no hard blank: every 5 m x 4 rows patch of the far stand keeps a share of the fill
    for (let x = -5; x < 105; x += 5) for (let r = 0; r < 20; r += 4) { const m = mean((q) => q[2] < 0 && q[0] >= x && q[0] < x + 5 && q[6] * 20 >= r && q[6] * 20 < r + 4);
      assert.ok(m > fill * 0.2, `fill ${fill}: patch x${x} r${r} ${m.toFixed(2)}`); }
    seats.forEach((q, i) => { if (q[5]) assert.ok(Math.abs(p[i] - 0.85) < 1e-6); });
  }
  { const p1 = seatOccupancy(seats, 1, 0.6); assert.ok(seats.every((q, i) => q[5] || p1[i] > 0.99)); }
});
test('loadRetry: a dropped load is retried (post finish, body mesh), the last error surfaces', async () => {
  let n = 0; const v = await loadRetry((i) => { n++; return i < 1 ? Promise.reject(new Error('drop')) : Promise.resolve(i); }); assert.equal(v, 1); assert.equal(n, 2);
  let m = 0; await assert.rejects(loadRetry(() => { m++; return Promise.reject(new Error('down')); }, () => false, 2), /down/); assert.equal(m, 2);
  let k = 0; await assert.rejects(loadRetry(() => { k++; return Promise.reject(new Error('x')); }, () => true), /x/); assert.equal(k, 1);
});

import { coachPose, COACH_G } from '../src/render3d/pose.js';
test('touchline coach gestures: weight 0 is a no-op, each gesture moves the arms, fists up for a goal', () => {
  const base = () => { const P = newPose(); locomotion(P, 0, 0, { t: 0 }); return P; };
  const P0 = base(); const same = coachPose(base(), COACH_G.point, { w: 0 }); for (let i = 0; i < NCH; i++) assert.equal(same[i], P0[i]);
  const none = coachPose(base(), COACH_G.none, { w: 1 }); for (let i = 0; i < NCH; i++) assert.equal(none[i], P0[i]);
  for (const g of Object.values(COACH_G)) { if (!g) continue; const p = coachPose(base(), g, { w: 1, t: 0.7 }); let moved = 0;
    for (let i = 0; i < NCH; i++) { assert.ok(Number.isFinite(p[i])); moved += Math.abs(p[i] - P0[i]); } assert.ok(moved > 0.5, `gesture ${g} moves`);
    assert.equal(p[CH.y], P0[CH.y], 'feet stay on the ground'); }
  const f = coachPose(base(), COACH_G.fists, { w: 1, t: 0 }); assert.ok(f[CH.shL] > 2.4 && f[CH.shR] > 2.4, 'both arms up');
  const pt = coachPose(base(), COACH_G.point, { w: 1, t: 0 }); assert.ok(pt[CH.shR] > 1.2 && pt[CH.elR] < 0.5, 'right arm out straight');
});

import { sightLift } from '../src/render3d/cam3d.js';
test('replay close-up cranes up over a figure between the lens and the subject', () => {
  const s = { px: 50, py: 50, pz: 2.3, lx: 50, ly: 34, lz: 0.85 };
  assert.equal(sightLift(s, []), 2.3, 'clear view: unchanged');
  assert.equal(sightLift(s, [53, 44]), 2.3, 'off to the side: unchanged');
  assert.equal(sightLift(s, [50, 35]), 2.3, 'beside the subject: unchanged');
  const z = sightLift(s, [50.3, 42]); const u = 8 / 16; assert.ok(z > 2.3, 'in the way: higher');
  assert.ok(Math.abs(z + (s.lz - z) * u - 2.15) < 1e-9, 'the line to the subject just clears his head');
  const zn = sightLift(Object.assign({ fov: 30 }, s), [50.6, 48.5]); assert.ok(zn > 2.3 && zn < 7, 'beside the lens, low in the frame: up until he drops out of the bottom');
});

test('goal celebration staging: team-mates reach the scorer within about 3 s (the live close-up shows them together, not a lone runner)', async () => {
  const { createMatch } = await import('../src/match/engine.js'); const { wrapEngine } = await import('../src/render/adapter.js'); const { makeTeam } = await import('./match-fixtures.mjs');
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  let n = 0, ok = 0;
  for (const seed of [3, 21, 33, 11]) { if (n >= 4) break;
    const home = makeTeam(14, 'h' + seed, { id: 100 + seed, name: 'E' }), away = makeTeam(13, 'a' + seed, { id: 200 + seed, name: 'D' });
    const m = wrapEngine(createMatch({ home, away, seed, attendance: 20000 }), { home, away }); const goals = [];
    m.on((e) => { if (e.type === 'goal' && !e.og) goals.push({ t: m.state.t, by: e.by, side: e.side, done: false }); });
    for (let i = 0; i < 33000 && !(goals.length >= 2 && goals.every((g) => g.done)); i++) { m.step(0.1); const S = m.state;
      for (const g of goals) { if (g.done || S.t - g.t < 3.2) continue; g.done = true; const sc = S.players.find((p) => p.id === g.by); if (!sc || sc.gk) continue;
        let near = 99; for (const p of S.players) if (p.side === g.side && p.id !== g.by && !p.gk) near = Math.min(near, Math.hypot(p.x - sc.x, p.y - sc.y));
        n++; if (near < 3.5) ok++; } }
  }
  assert.ok(n >= 3, `goals ${n}`); assert.ok(ok >= Math.ceil(n * 0.6), `${ok}/${n} with a team-mate at the scorer by 3.2 s`);
});
test('gait: the planted foot holds through the pelvis turn and tilt (full leg chain), side-steps never cross the feet', () => {
  // forward kinematics of render3d/body.js applyPose: hips at (lat, y, fwd) turned Ry(yaw)·Rz(−roll), thigh Rx(−th)·Rz(±ab), knee Rx(kn)
  const rx = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
  const ry = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  const rz = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const foot = (P, side) => { const th = P[side > 0 ? CH.thL : CH.thR], kn = P[side > 0 ? CH.knL : CH.knR], ab = P[side > 0 ? CH.abtL : CH.abtR];
    const leg = rx(rz(add([0, -0.44, 0], rx([0, -0.43, 0], kn)), side * ab), -th);
    return add([P[CH.lat], P[CH.y], P[CH.fwd]], ry(rz(add([side * 0.1, -0.05, 0], leg), -P[CH.roll]), P[CH.yaw])); };
  for (const [sp, dir] of [[1.2, 0], [2.5, 0], [1.2, Math.PI / 2], [1.2, Math.PI]]) {
    const P = newPose(); const dt = 1 / 120; let ph = 0; const cx = Math.cos(dir), cz = Math.sin(dir); const rec = []; let gap = 9;
    for (let f = 0; f < 480; f++) { ph += sp * dt / cycleLen(sp, dir) * 2 * Math.PI; locomotion(P, ph, sp, { dir, t: f * dt });
      const a = foot(P, 1); rec.push([f * dt * sp * cz + a[0], a[1], f * dt * sp * cx + a[2]]); gap = Math.min(gap, a[0] - foot(P, -1)[0]); }
    let mn = 9; for (const r of rec) mn = Math.min(mn, r[1]);
    const sl = []; for (let f = 1; f < rec.length; f++) if (rec[f][1] < mn + 0.015 && rec[f - 1][1] < mn + 0.015) sl.push(Math.hypot(rec[f][0] - rec[f - 1][0], rec[f][2] - rec[f - 1][2]) / dt / sp);
    sl.sort((x, y) => x - y); const med = sl[sl.length >> 1];
    assert.ok(med < 0.05, `sp ${sp} dir ${dir.toFixed(2)}: planted foot moves at ${med.toFixed(3)} x body speed`);
    assert.ok(gap > 0.1, `sp ${sp} dir ${dir.toFixed(2)}: feet ${gap.toFixed(2)} m apart at the closest (crossed if < 0)`);
  }
});

import { walkFarAt, walkOrder, walkoutAt, TUNNEL_FAR, TUNNEL_NEAR, WALK2_DUR, CERE_DUR as CERE_D } from '../src/render/ceremony.js';
test('3D ceremony: the teams come out of the far-side canopy and stand in a line facing the main stand before the hand-over', () => {
  // Arrange
  const ps = [...Array(11)].map((_, i) => ({ id: i + 1, side: 0, gk: i === 0, num: i + 1 })).concat([...Array(11)].map((_, i) => ({ id: 20 + i, side: 1, gk: i === 0, num: 12 - i })));
  const idx = walkOrder(ps);
  // Act
  const at = (t) => ps.map((p) => ({ p, w: walkFarAt(p.side, idx.get(p.id), t) }));
  // Assert
  assert.equal(idx.get(1), 0); assert.equal(idx.get(20), 0, 'keepers first');
  assert.ok(at(0).every(({ w }) => w.y < TUNNEL_FAR.y0), 'everyone behind the tunnel mouth at the start');
  assert.ok(at(3.2).some(({ w }) => w.y > TUNNEL_FAR.y1), 'the first ones are out of the canopy by 3.2 s');
  const end = at(CERE_D - 0.3);
  assert.ok(end.every(({ w }) => w.done && Math.abs(w.y - 9.5) < 1e-9), 'all lined up 9.5 m in from the far touchline');
  for (const sd of [0, 1]) { const xs = end.filter(({ p }) => p.side === sd).map(({ w }) => w.x).sort((a, b) => a - b);
    assert.ok(xs.every((x) => (sd ? x > 52.5 : x < 52.5))); for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] > 0.9); }
  for (let t = 0; t < CERE_D; t += 0.05) for (const { p } of at(0)) { const a = walkFarAt(p.side, idx.get(p.id), t), b = walkFarAt(p.side, idx.get(p.id), t + 0.05); assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 0.2, 'no jumps'); }
});

test('second-half walk-out: out of the tunnel on the side each team kicks off from, towards the kick-off spot, for both tunnels', () => {
  for (const tun of [TUNNEL_FAR, TUNNEL_NEAR]) {
    const dir = tun.y1 > tun.y0 ? 1 : -1;
    // Arrange: home kicks off from the right half this time
    const spot = { x: 70, y: 40 };
    // Act
    const a0 = walkoutAt(spot, 0, 0, 0, tun, 1), a1 = walkoutAt(spot, 0, 0, 2, tun, 1), aEnd = walkoutAt(spot, 0, 10, WALK2_DUR, tun, 1), far = walkoutAt(spot, 0, 0, 60, tun, 1);
    // Assert
    assert.ok((a0.y - tun.y1) * dir < 0, 'starts inside the tunnel'); assert.ok(a0.x > tun.x, 'in the right-hand column');
    assert.ok((a1.y - tun.y1) * dir > 0, 'the keeper is out of the canopy within 2 s');
    assert.ok((aEnd.y - tun.y1) * dir > 0, 'the last one is out before the cut');
    assert.ok(Math.hypot(a1.vx, a1.vy) > 3 && Math.hypot(a1.vx, a1.vy) < 4.5, 'at a jog'); assert.ok(far.done && far.x === 70 && far.y === 40);
  }
});

test('director: the second-half walk-out holds the clock at the kick-off, can be skipped, then play resumes', async () => {
  const { createDirector } = await import('../src/render/highlights.js');
  const { createMatch: mockMatch } = await import('./fixtures/mock-match.js');
  const { HOME, AWAY } = await import('./fixtures/teams.js');
  for (const skip of [false, true]) {
    // Arrange: a full match played to half-time
    const m = mockMatch({ seed: 3, home: HOME, away: AWAY }); const D = createDirector(m, { mode: 'full', speed: 1, walkout: true, replays: false });
    for (let i = 0; i < 40000 && D.state !== 'ht'; i++) D.update(0.1);
    assert.equal(D.state, 'ht');
    // Act
    D.resume(); const ph0 = D.ph; const s = D.update(0.1);
    // Assert
    assert.ok(D.walk && s.walk && s.walk.t > 0, 'walk-out running'); assert.equal(D.ph, ph0, 'clock held');
    assert.equal(s.frame.half, 2, 'the kick-off frame (second-half spots)');
    if (skip) s.walk.skip(); let s2 = null, n = 0; while (D.walk && n++ < 100) s2 = D.update(0.1);
    assert.ok(n <= (skip ? 1 : 66), `walk-out ends on time (${n} frames)`); assert.equal(D.walk, null); assert.ok(!s2.walk, 'live sample again'); assert.ok(D.jumped, 'a cut to the kick-off');
    for (let i = 0; i < 30; i++) D.update(0.1); assert.ok(D.ph > ph0 + 2, 'play goes on');
  }
  // off by default outside the browser, and never in the highlight modes
  const m2 = mockMatch({ seed: 3, home: HOME, away: AWAY }); const D2 = createDirector(m2, { mode: 'full', speed: 1, replays: false });
  for (let i = 0; i < 40000 && D2.state !== 'ht'; i++) D2.update(0.1); D2.resume(); D2.update(0.1); assert.equal(D2.walk, null);
});

test('gait: wide side-steps at 4-6 m/s keep the planted foot (leg IK solved in the rig\'s joint order)', () => {
  const rx = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
  const ry = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
  const rz = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const foot = (P) => { const leg = rx(rz(add([0, -0.44, 0], rx([0, -0.43, 0], P[CH.knL])), P[CH.abtL]), -P[CH.thL]);
    return add([P[CH.lat], P[CH.y], P[CH.fwd]], ry(rz(add([0.1, -0.05, 0], leg), -P[CH.roll]), P[CH.yaw])); };
  for (const sp of [4, 6]) for (const dir of [Math.PI / 2, -Math.PI / 2]) {
    const P = newPose(); const dt = 1 / 120, K = 1.2; let ph = 0; const rec = [];
    for (let f = 0; f < 720; f++) { ph += sp * dt / cycleLen(sp, dir) * 2 * Math.PI; locomotion(P, ph, sp, { dir, t: f * dt, scale: K }); const a = foot(P); rec.push([f * dt * sp * Math.sin(dir) + a[0] * K, a[1] * K, f * dt * sp * Math.cos(dir) + a[2] * K]); }
    let mn = 9; for (const r of rec) mn = Math.min(mn, r[1]);
    const sl = []; for (let f = 1; f < rec.length; f++) if (rec[f][1] < mn + 0.015 && rec[f - 1][1] < mn + 0.015) sl.push(Math.hypot(rec[f][0] - rec[f - 1][0], rec[f][2] - rec[f - 1][2]) / dt / sp);
    sl.sort((x, y) => x - y); const med = sl[sl.length >> 1];
    assert.ok(med < 0.03, `sp ${sp} dir ${dir.toFixed(2)}: planted foot moves at ${med.toFixed(3)} x body speed`);
  }
});
import { offiWalkAt, coachWalkAt, COACH_AREA, ceremonyShotFar, walkoutShot2d } from '../src/render/ceremony.js';
test('goal: the ball carries on into the back of the net (never a frame on the centre spot), rides the net out, drops and stays in', async () => {
  const { createMatch } = await import('../src/match/engine.js'); const { wrapEngine, netPath } = await import('../src/render/adapter.js'); const { makeTeam } = await import('./match-fixtures.mjs');
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  // pure path: a 14 m/s shot at knee height
  const c = { x0: 104.6, y0: 36.8, z0: 0.47, v: 14, gx: 105, dir: 1, ny: 36.9, nz: 0.3 }; let maxD = 0;
  for (let u = 0; u <= 5; u += 0.02) { const p = netPath(c, u); const d = p[0] - 105; maxD = Math.max(maxD, d); if (u > 0.15) assert.ok(d > 0.8 && d < 2.6 && Math.abs(p[1] - 36.9) < 0.2, `in the net at ${u.toFixed(2)}: ${p}`); assert.ok(p[2] >= 0); }
  assert.ok(maxD > 2.0 + 0.2 && maxD < 2.0 + 0.6, `pushes the net out: ${maxD}`); assert.equal(netPath(c, 4.9)[2], 0);
  // in the match: from the goal tick on, the ball is past the line and off the centre spot for 5 s
  let n = 0;
  for (const seed of [3, 21, 33]) {
    const home = makeTeam(14, 'h' + seed, { id: 100 + seed, name: 'E' }), away = makeTeam(13, 'a' + seed, { id: 200 + seed, name: 'D' });
    const m = wrapEngine(createMatch({ home, away, seed, attendance: 20000 }), { home, away }); let g = null; let deep = 0;
    m.on((e) => { if (e.type === 'goal' && !g) g = { t: m.state.t }; });
    for (let i = 0; i < 33000; i++) { m.step(0.1); const S = m.state; if (!g) continue; const u = S.t - g.t; if (u > 5) break;
      const b = S.ball; const d = b.x > 52.5 ? b.x - 105 : -b.x; assert.ok(Math.hypot(b.x - 52.5, b.y - 34) > 40, `seed ${seed}: ball at ${b.x.toFixed(1)},${b.y.toFixed(1)} ${u.toFixed(1)} s after the goal`);
      if (u >= 0.3) assert.ok(d > 0.5, `seed ${seed}: past the line at ${u.toFixed(1)} s (${b.x.toFixed(2)})`); deep = Math.max(deep, d); }
    if (g) { n++; assert.ok(deep > 1.9, `seed ${seed}: reaches the back net (${deep.toFixed(2)})`); }
  }
  assert.ok(n >= 2, `goals ${n}`);
});
test('walk-outs: the officials lead the teams out (ceremony: into the middle of the line; second half: referee to the centre circle), the coaches walk to their technical areas', () => {
  const tun = TUNNEL_FAR;
  // ceremony: out of the canopy before the first keeper, then in the gap between the two teams on the line
  const tOut = (f) => { for (let t = 0; t < 20; t += 0.05) if (f(t).y > tun.y1) return t; return 99; };
  const kOut = tOut((t) => walkFarAt(0, 0, t, tun));
  for (const i of [0, 1, 2]) { assert.ok(tOut((t) => offiWalkAt(i, t, 'cere', tun)) < kOut - 0.8, `official ${i} ahead of the keepers`);
    const e = offiWalkAt(i, CERE_D, 'cere', tun); assert.ok(e.done && Math.abs(e.y - walkFarAt(0, 0, CERE_D, tun).y) < 0.01, 'on the line');
    assert.ok(e.x > walkFarAt(0, 0, CERE_D, tun).x + 0.4 && e.x < walkFarAt(1, 0, CERE_D, tun).x - 0.4, `between the teams: ${e.x}`); }
  // second half: out ahead of the keepers; the referee heads for the centre circle, the assistants for their touchlines
  const kOut2 = tOut((t) => walkoutAt({ x: 40, y: 30 }, 0, 0, t, tun, -1));
  for (const i of [0, 1, 2]) assert.ok(tOut((t) => offiWalkAt(i, t, 'walk', tun)) < kOut2 - 0.5, `official ${i} first`);
  const r = offiWalkAt(2, 60, 'walk', tun); assert.ok(Math.hypot(r.x - 52.5, r.y - 34) < 10.5, `referee by the centre circle: ${r.x},${r.y}`);
  assert.ok(Math.abs(offiWalkAt(0, 60, 'walk', tun).y - tun.y1) < 2 && offiWalkAt(0, 60, 'walk', tun).x > 60, 'far assistant on his touchline, right half');
  assert.ok(offiWalkAt(1, 60, 'walk', tun).y > 68 && offiWalkAt(1, 60, 'walk', tun).x < 45, 'near assistant on his touchline, left half');
  for (const k of [0, 1]) for (const kind of ['cere', 'walk']) { const e = coachWalkAt(k, 60, kind, tun); assert.ok(e.done && Math.hypot(e.x - COACH_AREA[k][0], e.y - COACH_AREA[k][1]) < 1.2, `coach ${k} ${kind}: ${e.x},${e.y}`); }
  // the ceremony's coaches come out behind the last player (no one walks through them in the canopy)
  for (const k of [0, 1]) for (let t = 0; t < CERE_D; t += 0.1) { const c = coachWalkAt(k, t, 'cere', tun); for (let i = 0; i < 11; i++) for (const sd of [0, 1]) { const p = walkFarAt(sd, i, t, tun); if (c.y > tun.y0 - 0.5) assert.ok(Math.hypot(p.x - c.x, p.y - c.y) > 0.6, `coach ${k} meets player ${sd}/${i} at ${t.toFixed(1)}`); } }
});
test('ceremony first shot: down the players\' tunnel when there is no end-stand choreography, the end-stand shot with one; 2D second-half walk-out camera frames the near tunnel', () => {
  const a = ceremonyShotFar(2, false), b = ceremonyShotFar(2, true);
  assert.ok(a.ly < 0 && Math.abs(a.lx - TUNNEL_FAR.x) < 1 && a.pz < 3, `tunnel shot ${JSON.stringify(a)}`); assert.equal(b.mode, 'endR');
  assert.deepEqual(ceremonyShotFar(6, false), ceremonyShotFar(6, true));
  const s0 = walkoutShot2d(0), s1 = walkoutShot2d(WALK2_DUR); assert.ok(s0.ly > 58 && s0.ly < TUNNEL_NEAR.y1 && s0.visW < 45, '2D: on the tunnel at the start'); assert.ok(s1.visW > s0.visW && s1.ly < s0.ly, '2D: opens up as they spread');
});
test('2D walk-outs: the officials come out of the near tunnel (ceremony: into the middle of the 2D line-up; second half: referee to the centre circle, each assistant to his own touchline)', () => {
  const tun = TUNNEL_NEAR;
  for (const i of [0, 1, 2]) { const e = offiWalkAt(i, CERE_D, 'cere', tun); assert.ok(e.done && Math.abs(e.y - 58.5) < 0.01 && Math.abs(e.x - 52.5) < 1, `cere ${i}: ${e.x},${e.y}`);
    const s = offiWalkAt(i, 0, 'cere', tun); assert.ok(s.y > tun.y1, `cere ${i} starts in the tunnel`); }
  const r = offiWalkAt(2, 60, 'walk', tun); assert.ok(Math.hypot(r.x - 52.5, r.y - 34) < 10.5, `referee by the centre circle: ${r.x},${r.y}`);
  const a0 = offiWalkAt(0, 60, 'walk', tun), a1 = offiWalkAt(1, 60, 'walk', tun);
  assert.ok(Math.abs(a0.y - (-1.4)) < 0.01 && a0.x > 60, `assistant 0 on the far touchline, right half: ${a0.x},${a0.y}`);
  assert.ok(Math.abs(a1.y - 69.4) < 0.01 && a1.x < 45, `assistant 1 on the near touchline, left half: ${a1.x},${a1.y}`);
  // the far tunnel (3D) is unchanged
  assert.deepEqual(offiWalkAt(2, 60, 'walk', TUNNEL_FAR), { x: 56.5, y: 25, vx: 0, vy: 0, done: true });
});
test('broadcast camera: a small push-in and a few degrees more pan while the ball is in the back of the net, easing back after', () => {
  const run = (net) => { const c = createCam3d('tv', 1); follow3d(c, { x: 100, y: 34 }, 1 / 60, { snap: true }); let s = null; for (let i = 0; i < 60; i++) s = follow3d(c, { x: 100, y: 34 }, 1 / 60, { net }); return [{ ...s }, c]; };
  const [a] = run(0), [b, c] = run(1);
  const k = b.fov / a.fov; assert.ok(k < 0.97 && k > 0.85, `push-in ${k.toFixed(3)}`);
  assert.ok(b.lx > a.lx + 3 && b.lx < 102, `pans on toward the goal, not centred on it: ${a.lx.toFixed(1)} -> ${b.lx.toFixed(1)}`);
  for (let i = 0; i < 300; i++) follow3d(c, { x: 100, y: 34 }, 1 / 60, { net: 0 }); assert.ok(c.pn < 0.01, 'eases back');
});

// ---------- director's main camera: look-ahead from the tape, safe frame, dead zone ----------
import { predictBall, screenOf } from '../src/render3d/cam3d.js';
/** a tape of a ball path f(t) -> [x, y, z, owner] at 10 Hz (one player standing still so the frame is valid) */
function pathTape(f, T = 8) { const tp = createTape(400); for (let i = 0; i <= T * 10; i++) { const t = i / 10; const [x, y, z, ow] = f(t); tp.push({ t, players: [{ id: 1, side: 0, x: 50, y: 30, on: true }], ball: { x, y, z, owner: ow ?? null } }); } return tp; }
test('predictBall: looks further ahead along a faster ball, finds where a lofted ball comes down and stops at a teleport', () => {
  const slow = pathTape((t) => [30 + 3 * t, 34, 0]), fast = pathTape((t) => [30 + 22 * t, 34, 0]);
  const a = predictBall(slow, 1, { x: 33, y: 34, z: 0 }, {}), b = predictBall(fast, 1, { x: 52, y: 34, z: 0 }, {});
  assert.ok(a.x - 33 > 0.5 && a.x - 33 < 2, `slow look-ahead ${a.x - 33}`); assert.ok(b.x - 52 > 15, `fast look-ahead ${b.x - 52}`); assert.ok(Math.abs(b.sp - 22) < 0.5);
  // a 1.6 s lofted pass from x=20 to x=52 (peak about 8 m): the landing point is known as soon as it is in the air
  const lob = pathTape((t) => { const u = clamp01((t - 1) / 1.6); return [20 + 32 * u, 30, u > 0 && u < 1 ? 4 * 8 * u * (1 - u) : 0, u >= 1 ? 7 : null]; });
  const c = predictBall(lob, 1.2, { x: 24, y: 30, z: 3.6 }, {}); assert.ok(c.land, 'lofted'); assert.ok(Math.abs(c.lx - 52) < 3, `lands at ${c.lx}`);
  // the ball is placed for a free kick 30 m away 0.5 s from now: the prediction never runs across to it
  const tel = pathTape((t) => (t < 1.5 ? [40 + 2 * t, 34, 0] : [75, 20, 0]));
  const d = predictBall(tel, 1.1, { x: 42.2, y: 34, z: 0 }, {}); assert.ok(d.x < 46 && d.far < 6, `stopped at the teleport: ${d.x}, far ${d.far}`);
});
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
test('director camera: on long balls, switches and clearances the ball stays inside 10..90 % of the frame, without jerks, at any aspect', () => {
  for (const A of [16 / 9, 0.75]) for (const zoom of [0, 1, 2]) for (const [a, b, v, z] of [[[20, 60], [75, 10], 28, 0], [[30, 10], [85, 62], 30, 0], [[52, 34], [3, 34], 32, 0], [[80, 64], [25, 64], 26, 0], [[15, 34], [104, 30], 34, 9], [[60, 40], [101, 66], 24, 0], [[95, 6], [4, 62], 30, 12]]) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), T = L / v, t0 = 2;
    const pos = (t) => { const u = clamp01((t - t0) / T); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, z * 4 * u * (1 - u)]; };
    const tape = pathTape((t) => pos(t), t0 + T + 4); const c = createCam3d('tv', zoom); c.aspect = A;
    let pv = null, prev = null, worst = 0;
    for (let i = 0; i <= (t0 + T + 3) * 60; i++) { const t = i / 60; const [x, y, h] = pos(t);
      const s = follow3d(c, { x, y }, 1 / 60, { snap: i === 0, ball: { x, y, z: h }, tape, t });
      const p = screenOf(s, x, y, Math.min(2.2, h) + 0.15, A); worst = Math.max(worst, Math.abs(p.x));
      assert.ok(Math.abs(p.x) <= 0.801 && p.y >= -0.801 && p.y <= 0.761, `A ${A.toFixed(2)} z${zoom} ball at ${x.toFixed(1)},${y.toFixed(1)}: ${p.x.toFixed(3)},${p.y.toFixed(3)}`);
      const yaw = Math.atan2(s.lx - s.px, s.py - s.ly) * 180 / Math.PI; if (prev != null) { const vel = (yaw - prev) * 60; if (pv != null) assert.ok(Math.abs(vel - pv) * 60 < 900, `pan jerk ${((vel - pv) * 60).toFixed(0)} deg/s² at ${x.toFixed(1)},${y.toFixed(1)}`); pv = vel; } prev = yaw; }
  }
});
test('director camera: a dead zone holds the frame while the ball is nudged about in midfield', () => {
  const tape = pathTape((t) => [50 + Math.sin(t * 3) * 1.2, 34 + Math.cos(t * 2.3) * 0.6, 0], 12); const c = createCam3d('tv', 1); c.aspect = 16 / 9;
  let lx0 = null, mx = 0;
  for (let i = 0; i < 600; i++) { const t = i / 60; const x = 50 + Math.sin(t * 3) * 1.2, y = 34 + Math.cos(t * 2.3) * 0.6; const s = follow3d(c, { x, y }, 1 / 60, { snap: i === 0, ball: { x, y, z: 0 }, tape, t });
    if (i === 180) lx0 = s.lx; if (i > 180) mx = Math.max(mx, Math.abs(s.lx - lx0)); }
  assert.ok(mx < 0.6, `frame drifted ${mx.toFixed(2)} m`);
});

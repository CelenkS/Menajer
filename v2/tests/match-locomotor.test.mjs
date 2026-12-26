// Locomotion on Yuka vehicles (match/locomotor.js, engine v2): determinism, no Math.random paths, turn and braking
// limits, engine version for half-way saves, engine heading on the tape and the world-space foot lock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMatch, ENGINE_V } from '../src/match/engine.js';
import { vehicleOf, steer, LOCO } from '../src/match/locomotor.js';
import { aiTactics } from '../src/match/tactics.js';
import { makeRng } from '../src/match/geom.js';
import { createTape } from '../src/render/tape.js';
import { locomotion, newPose, createFootLock, cycleLen, FEET } from '../src/render3d/pose.js';
import { engineOf } from '../src/ui/screens/match-resume.js';
import { makeTeam } from './match-fixtures.mjs';

const mkMatch = (seed, o = {}) => {
  const r = makeRng('loco' + seed);
  const home = makeTeam(12, 'lh' + seed, { id: 1 }), away = makeTeam(12, 'la' + seed, { id: 2 });
  const th = aiTactics({ style: 'balanced', rel: 0, rng: r }), ta = aiTactics({ style: 'pressing', rel: 0, rng: r, oppTactics: th });
  return createMatch({ home, away, tactics: { home: th, away: ta }, seed: 'loco' + seed, attendance: 20000, lite: true, ...o }).match;
};
const fp = (m) => JSON.stringify([m.score, m.ball.x.toFixed(6), m.ps.map((p) => [p.id, p.x.toFixed(6), p.y.toFixed(6), p.face.toFixed(6)])]);

test('locomotion: same seed, same match (tick for tick), and no Math.random on any path', () => {
  const rnd = Math.random; let calls = 0; Math.random = () => { calls++; return rnd(); };
  try {
    const A = mkMatch(1), B = mkMatch(1);
    for (let i = 0; i < 6000; i++) { A.tick(); B.tick(); if (i % 500 === 0) assert.equal(fp(A), fp(B), 'tick ' + i); }
    assert.equal(fp(A), fp(B));
    assert.ok(A.ps.every((p) => p.off || p.veh), 'every player on the pitch moves as a Yuka vehicle');
  } finally { Math.random = rnd; }
  assert.equal(calls, 0, 'the engine and Yuka paths it uses never call Math.random');
});

test('locomotion: none of Yuka\'s non-deterministic parts are used', () => {
  const src = readFileSync(new URL('../src/match/locomotor.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  for (const bad of ['EntityManager', 'Time', 'Regulator', 'Wander', 'uuid', 'MathUtils', 'randFloat', 'randInt', 'Math.random', 'performance.now', 'Date.now']) assert.ok(!src.includes(bad), bad);
});

const runner = (o = {}) => {
  const pl = { x: 50, y: 34, vx: 7, vy: 0, face: 0, e: { agi: 0.5, bal: 0.5, acc: 0.5 }, amax: 4.7, vmax: 8, T: { xi: [] }, ...o };
  const v = vehicleOf(pl); v.sync(); v.setLimits(false); return { pl, v };
};
const stepTo = ({ pl, v }, gx, gy, n, cb) => {
  for (let i = 0; i < n; i++) {
    v.maxSpeed = pl.vmax; steer(v, gx, gy, { k: 1.8, c: 0 }); v.update(0.1);
    pl.x = v.position.x; pl.y = v.position.z; pl.vx = v.velocity.x; pl.vy = v.velocity.z; if (cb) cb(i, pl, v);
  }
};

test('locomotion: no instant reversal: a spot behind a runner is a brake, a planted turn, then the new run', () => {
  const R = runner(); let minSp = 9, planted = false, tBack = null;
  stepTo(R, 20, 34, 40, (i, pl, v) => { const sp = Math.hypot(pl.vx, pl.vy); minSp = Math.min(minSp, sp); if (v.gait === 2) planted = true; if (tBack == null && pl.vx < -2.5) tBack = (i + 1) * 0.1; });
  assert.ok(minSp < LOCO.PLANT_V, 'he slows right down before turning (' + minSp.toFixed(2) + ' m/s)');
  assert.ok(planted, 'the turn is a planted step');
  assert.ok(tBack > 1.2, 'back up to 2.5 m/s the other way only after ' + tBack + ' s (> 1.2 s from 7 m/s)');
});

test('locomotion: at speed a turn is a curve (cornering limit), not a snap', () => {
  let maxLat = 0; const R2 = runner(); let prev = [7, 0];   // spot off to the side: he curves round
  stepTo(R2, 52, 60, 12, (i, pl) => { const sp = Math.hypot(prev[0], prev[1]); if (sp > 3) { const ux = prev[0] / sp, uy = prev[1] / sp; const ap = Math.abs((-(pl.vx - prev[0]) * uy + (pl.vy - prev[1]) * ux) / 0.1); maxLat = Math.max(maxLat, ap); } prev = [pl.vx, pl.vy]; });
  const v = R2.v; assert.ok(maxLat <= v.lat + 1e-6, 'lateral acceleration within the cornering limit (' + maxLat.toFixed(2) + ' ≤ ' + v.lat.toFixed(2) + ')');
});

test('locomotion: arrive slows down inside its radius and stops on the spot', () => {
  const R = runner({ vx: 0 }); stepTo(R, 70, 34, 80);
  assert.ok(Math.abs(R.pl.x - 70) < 0.3 && Math.hypot(R.pl.vx, R.pl.vy) < 0.3, 'on the spot, stopped: ' + R.pl.x.toFixed(2));
});

test('locomotion: target hysteresis and glide: small moves held, big re-plans glided, a new job far away snaps', () => {
  const { v } = runner({ vx: 0 });
  assert.equal(v.aim(60, 34, false), true);
  assert.equal(v.aim(60.3, 34.1, false), false, 'a 0.3 m nudge is not re-issued');
  v.aim(66, 34, false); assert.ok(Math.abs(v.sx - 61.2) < 1e-9, 'a 6 m re-plan glides (1.2 m this tick)');
  v.aim(90, 34, false); assert.equal(v.sx, 90, 'a spot > 14 m away snaps');
});

test('engine version: v3 is current; saves from engines 1–2 replay with the old locomotion', () => {
  assert.ok(ENGINE_V >= 3); // 5: player brain (match-player-brain.test.mjs checks that versions below 5 skip it)
  assert.equal(engineOf({}), 1); assert.equal(engineOf({ ev: 2 }), 2);
  const A = mkMatch(3, { engineV: 2 }), B = mkMatch(3);
  for (let i = 0; i < 1500; i++) { A.tick(); B.tick(); }
  assert.ok(A.ps.every((p) => !p.veh), 'v2 does not use the vehicles');
  assert.notEqual(fp(A), fp(B));
  const A2 = mkMatch(3, { engineV: 2 }); for (let i = 0; i < 1500; i++) A2.tick(); assert.equal(fp(A2), fp(A), 'v2 is deterministic too');
});

test('tape: the engine heading is stored and interpolated the short way round; staged players have none', () => {
  const tape = createTape();
  const S = (t, f0, f1) => ({ t, phase: 'live', players: [{ id: 1, side: 0, x: 10, y: 10, face: f0 }, { id: 2, side: 1, x: 20, y: 20, face: f1 }], ball: { x: 0, y: 0 } });
  tape.push(S(0, 3.0, null)); tape.push(S(0.1, -3.0, null));
  const s = tape.sample(0.05);
  const want = 3.0 + (2 * Math.PI - 6.0) / 2; let d = s.players[0].face - want; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
  assert.ok(Math.abs(d) < 1e-6, 'through ±π, not back across 0'); assert.equal(s.players[1].face, undefined);
});

test('foot lock: the planted foot holds its world spot while the body turns', () => {
  // a figure jogging at 3 m/s round a tight curve (body heading turning 2.5 rad/s): planted-foot world slip
  const slip = (useLock) => {
    const P = newPose(), fl = createFootLock(); let x = 0, y = 0, ang = 0, ph = 0; const prev = [null, null]; const out = [];
    for (let i = 0; i < 300; i++) {
      const dt = 1 / 60, sp = 3, w = 2.5; ang += w * dt; x += Math.cos(ang) * sp * dt; y += Math.sin(ang) * sp * dt; ph += sp * dt / cycleLen(sp, 0) * 2 * Math.PI;
      const o = { t: 0, dir: 0, acc: 0, scale: 1, lock: useLock ? fl.pre(x, y, ang, 1) : null }; locomotion(P, ph, sp, o); if (useLock) fl.post(x, y, ang, 1);
      for (let s = 0; s < 2; s++) { const b = s * 6; if (FEET[b] !== 1) { prev[s] = null; continue; }
        const f = FEET[b + 4], X = FEET[b + 5]; const wx = x + f * Math.cos(ang) + X * Math.sin(ang), wy = y + f * Math.sin(ang) - X * Math.cos(ang);
        if (prev[s] && i > 30) out.push(Math.hypot(wx - prev[s][0], wy - prev[s][1]) / dt); prev[s] = [wx, wy]; }
    }
    out.sort((a, b) => a - b); return out[Math.floor(out.length * 0.95)];
  };
  const off = slip(false), on = slip(true);
  assert.ok(on < 0.05, 'locked: p95 planted-foot slip ' + on.toFixed(3) + ' m/s');
  assert.ok(on < off / 4, 'much less than unlocked (' + off.toFixed(3) + ' m/s)');
});

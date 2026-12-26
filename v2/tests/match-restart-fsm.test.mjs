// Restart state machine (engine v2) and set-piece routines: the ball is never moved by hand when it goes dead or when the
// restart is taken (it rolls out, lies, is carried or tossed back to the spot), nobody is teleported, every corner /
// wide free kick is aimed at a runner's arrival point, and the old engine (engineV 1, for half-played saved matches)
// still plays exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Match, simulateMatch, createMatch, ENGINE_V } from '../src/match/engine.js';
import { makeTeam } from './match-fixtures.mjs';
import { L, W, CY } from '../src/match/geom.js';
import { engineOf, resumable } from '../src/ui/screens/match-resume.js';

/** Play a match tick by tick, watching the ball and the players through every dead ball. */
function watch(seed, mins = 90) {
  const m = new Match({ home: makeTeam(12, 'fh' + seed, { id: 1 }), away: makeTeam(12.5, 'fa' + seed, { id: 2 }), seed: 'fsm' + seed, lite: true });
  const out = { restarts: 0, setJump: 0, exeJump: 0, deadJump: 0, tele: 0, deliveries: [], dur: {} };
  const oSet = m.setRestart.bind(m), oExe = m.executeRestart.bind(m), oCross = m.doCross.bind(m);
  let cur = null;
  m.setRestart = (r) => { const bx = m.ball.x, by = m.ball.y; oSet(r); if (!(r.type === 'ko' && !r.afterGoal)) { out.restarts++; out.setJump = Math.max(out.setJump, Math.hypot(m.ball.x - bx, m.ball.y - by)); } cur = { r, t0: m.clock }; };
  m.executeRestart = (r) => {
    const bx = m.ball.x, by = m.ball.y;
    if (cur && cur.r === r && !(r.type === 'ko' && !r.afterGoal)) (out.dur[r.type] ||= []).push(m.clock - cur.t0);
    if (r.type === 'corner' || (r.type === 'fk' && r.cross)) m._sp = r;
    oExe(r); m._sp = null;
    if (!(r.type === 'ko' && !r.afterGoal)) out.exeJump = Math.max(out.exeJump, Math.hypot(r.x - bx, r.y - by));
  };
  m.doCross = (p, tgt) => { if (m._sp) out.deliveries.push({ type: m._sp.type, tgt, runs: m._sp.runs, aimRunner: !!(tgt.to && m._sp.runs && m._sp.runs.has(tgt.to)) || tgt.zone === 'edge', zone: tgt.zone, att: m.tf(p.side, tgt.x, tgt.y) }); return oCross(p, tgt); };
  const prev = new Map();
  while (m.phase !== 'end' && m.clock < mins * 60) {
    const ph0 = m.phase, r0 = m.restart, bx = m.ball.x, by = m.ball.y;
    for (const p of m.ps) prev.set(p, [p.x, p.y]);
    m.tick();
    const startKo = r0 && r0.type === 'ko' && !r0.afterGoal;
    if (ph0 === 'dead' && !startKo) {
      if (m.phase === 'dead') out.deadJump = Math.max(out.deadJump, Math.hypot(m.ball.x - bx, m.ball.y - by));
      for (const p of m.ps) { if (p.off) continue; const q = prev.get(p); if (q && Math.hypot(p.x - q[0], p.y - q[1]) > 1.6) out.tele++; }
    }
  }
  return { m, out };
}

test('engine v2: the ball rolls out and back (no jump at the whistle, at the kick or in between), nobody is teleported', () => {
  assert.ok(ENGINE_V >= 2);   // (v3: locomotion on Yuka vehicles keeps these restarts)
  const { out } = watch(3);
  assert.ok(out.restarts > 40, `restarts played (${out.restarts})`);
  assert.equal(out.setJump, 0, 'the ball stays where it is when it goes dead');
  assert.ok(out.exeJump < 1e-9, `the ball is on the spot when the restart is taken (${out.exeJump})`);
  assert.ok(out.deadJump <= 3, `the ball moves at most 3 m a tick while dead (${out.deadJump.toFixed(2)})`);
  assert.equal(out.tele, 0, 'no player moves more than 1.6 m in a tick at a dead ball (the 6 s taker teleport is gone)');
  // dead-ball times stay in the RESTART_T ranges (medians)
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
  if (out.dur.throw) { const t = med(out.dur.throw); assert.ok(t >= 4.3 && t <= 7, `throw-in median ${t.toFixed(1)} s`); }
  if (out.dur.gk) { const t = med(out.dur.gk); assert.ok(t >= 7.8 && t <= 11.5, `goal kick median ${t.toFixed(1)} s`); }
  if (out.dur.corner) { const t = med(out.dur.corner); assert.ok(t >= 13.5 && t <= 20, `corner median ${t.toFixed(1)} s`); }
});

test('set pieces: corners and wide free kicks are aimed at a runner\'s arrival point in the box (near post, far post, spot, six-yard box, edge)', () => {
  const all = [];
  for (const seed of [3, 5]) all.push(...watch(seed).out.deliveries);
  assert.ok(all.length >= 12, `deliveries (${all.length})`);
  for (const d of all) {
    assert.ok(d.aimRunner, `${d.type} ${d.zone}: aimed at a runner`);
    assert.ok(['near', 'far', 'centre', 'six', 'edge'].includes(d.zone), `zone ${d.zone}`);
    const [ax, ay] = d.att;
    assert.ok(ax > L - 21 && ax < L - 1 && Math.abs(ay - CY) < 12, `${d.type} ${d.zone}: target in or at the edge of the box (${ax.toFixed(1)}, ${ay.toFixed(1)})`);
    assert.ok(d.tgt.sd > 0.5 && d.tgt.sd < 5, 'spread from the taker\'s delivery');
  }
  // runners start away from their arrival point (they time a run), several zones are used
  const runs = all.filter((d) => d.runs).flatMap((d) => [...d.runs.values()]).filter((r) => r.k !== 'screen');
  assert.ok(runs.length > 20 && runs.every((r) => Math.hypot(r.e[0] - r.s[0], r.e[1] - r.s[1]) > 2), 'runs from a start to an arrival point');
  assert.ok(new Set(all.map((d) => d.zone)).size >= 3, 'mixed routines use several zones');
});

test('corner routine from tactics: near-post routine always goes to the near post; defenders mark (mixed) with a near-post player', () => {
  const api = createMatch({ home: makeTeam(12, 'ch', { id: 1, tactics: { routines: { corner: 'near' } } }), away: makeTeam(12, 'ca', { id: 2 }), seed: 'corner-near' });
  const m = api.match; m.teams[0].tac.routines = { corner: 'near' };
  for (let i = 0; i < 1200; i++) m.tick();
  while (m.phase !== 'play') m.tick();
  const [x, y] = m.tf(0, L, 0);
  m.setRestart({ type: 'corner', side: 0, x, y });
  const r = m.restart;
  assert.equal(r.delivery.zone, 'near');
  const near = [...r.runs.entries()].find(([, v]) => v.k === 'near');
  assert.ok(near, 'a near-post runner');
  const [ex, ey] = m.tf(0, near[1].e[0], near[1].e[1]);
  assert.ok(ex > L - 7 && ey < CY, `near-post arrival on the ball side (${ex.toFixed(1)}, ${ey.toFixed(1)})`);
  assert.ok(r.marks.size >= 2 && r.zones.size >= 2, 'man-markers and zonal players');
  const post = [...r.zones.values()].some((z) => { const [zx, zy] = m.tf(1, z[0], z[1]); return zx < 1 && Math.abs(zy - CY) < 4; });
  assert.ok(post, 'a near-post player');
});

test('engine v1 (saved matches from before v2) plays exactly as the old engine did (golden fingerprint)', () => {
  const { match, result } = simulateMatch({ home: makeTeam(12.5, 'v1h', { id: 1 }), away: makeTeam(12, 'v1a', { id: 2 }), seed: 'v1-golden', lite: true, engineV: 1 });
  let h = 0; for (const e of match.events) { const s = e.type + ':' + Math.round(e.t * 10) + ':' + (e.by ?? ''); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; }
  assert.deepEqual({ score: result.score, n: match.events.length, h, bx: +match.ball.x.toFixed(6) }, { score: [1, 3], n: 688, h: 295880448, bx: 2.388022 });
});

test('engine v2 is deterministic for a seed', () => {
  const a = simulateMatch({ home: makeTeam(12, 'dh', { id: 1 }), away: makeTeam(12, 'da', { id: 2 }), seed: 'det2', lite: true });
  const b = simulateMatch({ home: makeTeam(12, 'dh', { id: 1 }), away: makeTeam(12, 'da', { id: 2 }), seed: 'det2', lite: true });
  const strip = (ev) => JSON.stringify(ev.map(({ id, ...e }) => e));   // event ids are a process-wide counter
  assert.equal(strip(a.match.events), strip(b.match.events));
});

test('saved live match: engine version of the save (none = 1), and which saves this build can replay', () => {
  assert.equal(engineOf({}), 1); assert.equal(engineOf({ ev: 2 }), 2); assert.equal(engineOf(null), 1);
  assert.ok(resumable({}, 2) && resumable({ ev: 2 }, 2)); assert.ok(!resumable({ ev: 3 }, 2));
});

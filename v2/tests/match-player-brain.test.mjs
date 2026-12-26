// Player brain: pass-safety (interception-time model), attribute mappings, Yuka Think arbitration, look-ahead budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ATTR } from '../src/match/attr-model.js';
import { ballFlight, ballTimeAt, runTime, passSafety, bestPace } from '../src/match/pass-safety.js';
import { chooseOnBall, famOf, lookAhead, PB, thinkOf } from '../src/match/player-brain.js';
import { makeRng, L, W } from '../src/match/geom.js';

const E = (v, o = {}) => { const e = {}; for (const k of ['pas', 'tec', 'vis', 'cmp', 'dec', 'ant', 'pos', 'fir', 'otb', 'wor', 'sta', 'agg', 'con', 'pac', 'acc', 'mar', 'tea', 'dri', 'agi', 'fla']) e[k] = v; return { ...e, ...o }; };
function pl(side, x, y, e = E(0.6), o = {}) { return { side, x, y, vx: 0, vy: 0, e, vmax: 5.1 + 4.4 * (e.pac ?? 0.6), amax: 2.2 + 5 * (e.acc ?? 0.6), off: false, lockT: 0, beaten: 0, isGK: false, rp: {}, weakPen: 0, ...o }; }
/** A minimal match: side 0 attacks +x, no keepers in reach. */
function mockMatch(ps) {
  const T = [{ side: 0, xi: [], P: { passErr: 1 } }, { side: 1, xi: [], P: { passErr: 1 } }];
  for (const p of ps) { p.T = T[p.side]; T[p.side].xi.push(p); }
  return { teams: T, ps, clock: 10, kPsd: 1, kPex: 1.8, kPbad: 1, tf: (s, x, y) => (s === 0 ? [x, y] : [L - x, W - y]), gkCanCome: () => false, isOffside: () => false, offLine: () => 80, poss: 0, ball: { x: 0, y: 0 } };
}

test('attribute mappings are monotone and bounded (moderate)', () => {
  const lo = E(0.25), hi = E(0.95);
  assert.ok(ATTR.lookK(1) === 6 && ATTR.lookK(0) === 2 && ATTR.lookK(0.95) >= ATTR.lookK(0.25));
  assert.ok(ATTR.lookGamma(0.95) > ATTR.lookGamma(0.25) && ATTR.lookGamma(1) < 0.9);
  assert.ok(ATTR.perceive(0.95) < ATTR.perceive(0.25) && ATTR.perceive(0.25) < 0.2);
  assert.ok(ATTR.decNoise(0.95) < ATTR.decNoise(0.25) && ATTR.decTemp(0.95) < ATTR.decTemp(0.25));
  assert.ok(ATTR.pressErr(0.95, 1) < ATTR.pressErr(0.5, 1) && ATTR.pressErr(0.5, 1) < ATTR.pressErr(0.25, 1));
  assert.equal(ATTR.pressErr(0.2, 9), 1, 'no pressure, no penalty');
  assert.ok(Math.abs(ATTR.pressErr(0.5, 1) - 1.55) < 1e-9, 'a 10 keeps the engine\'s old pressure step');
  assert.ok(ATTR.passSkill(hi, false) > ATTR.passSkill(lo, false));
  assert.ok(ATTR.control(hi, 12, false, true) > ATTR.control(lo, 12, false, true));
  assert.ok(ATTR.react(hi) < ATTR.react(lo) && ATTR.readGame(hi) > ATTR.readGame(lo));
  assert.ok(ATTR.runWill(hi) > ATTR.runWill(lo) && ATTR.runWill(hi) <= 1.25 && ATTR.runWill(lo) >= 0.75);
  assert.ok(ATTR.pressWill(hi, 95) > ATTR.pressWill(lo, 95) && ATTR.pressWill(hi, 40) < ATTR.pressWill(hi, 95));
  assert.ok(ATTR.tackleEager(E(0.5, { agg: 0.95 })) > ATTR.tackleEager(E(0.5, { agg: 0.25 })));
  assert.ok(ATTR.thinkDelay(hi) < ATTR.thinkDelay(lo) && ATTR.commitT(hi) < ATTR.commitT(lo));
  assert.ok(ATTR.dribbleBias(hi) > ATTR.dribbleBias(lo) && ATTR.dribbleBias(hi) <= 1.4);
  assert.ok(ATTR.selfKnow(hi) > ATTR.selfKnow(lo) && ATTR.selfKnow(lo) >= 0.1);
});

test('ball flight matches the engine strike and timing law', () => {
  const g = ballFlight(20, false), l = ballFlight(40, true);
  assert.ok(Math.abs(g.speed - (12.5 + 20 * 0.36)) < 1e-9 && Math.abs(g.T - (20 / g.speed * 1.18 + 0.1)) < 1e-9);
  assert.ok(Math.abs(l.T - (0.6 + 40 / l.speed * 1.05)) < 1e-9 && l.h > 2);
  let prev = -1; for (let c = 0.05; c <= 0.95; c += 0.1) { const t = ballTimeAt(g, c); assert.ok(t > prev); prev = t; }
  assert.ok(ballTimeAt(g, 0.5) < g.T * 0.5, 'a ground ball covers the first half fastest (friction)');
  assert.ok(ballFlight(20, false, 1.16).T < g.T, 'a firmer pace arrives sooner');
});

test('runTime: reaction, pace and current heading', () => {
  const a = pl(1, 0, 0, E(0.5)), fast = pl(1, 0, 0, E(0.5, { pac: 0.95, acc: 0.95 }));
  assert.ok(runTime(fast, 10, 0, 0.2) < runTime(a, 10, 0, 0.2));
  const towards = pl(1, 0, 0, E(0.5)); towards.vx = 5; const away = pl(1, 0, 0, E(0.5)); away.vx = -5;
  assert.ok(runTime(towards, 10, 0, 0.2) < runTime(a, 10, 0, 0.2) && runTime(away, 10, 0, 0.2) > runTime(a, 10, 0, 0.2));
  assert.ok(runTime(a, 0.5, 0, 0.3) <= 0.3, 'already in reach');
});

test('pass safety: a defender in the lane, his reading of the game, the passer and the lofted ball', () => {
  const mk = (defE, passE = E(0.6), dy = 0.5) => { const p = pl(0, 30, 34, passE), q = pl(0, 50, 34), d = pl(1, 40, 34 + dy, defE); const m = mockMatch([p, q, d]); return { m, p, q }; };
  const open = (() => { const p = pl(0, 30, 34), q = pl(0, 50, 34), d = pl(1, 40, 50); const m = mockMatch([p, q, d]); return passSafety(m, p, q, 50, 34, { press: 9 }); })();
  const { m, p, q } = mk(E(0.5));
  const blocked = passSafety(m, p, q, 50, 34, { press: 9 });
  assert.ok(open.ps > 0.65, 'open lane: ' + open.ps);
  assert.ok(blocked.ps < open.ps - 0.3, 'defender on the line cuts it out: ' + blocked.ps);
  assert.ok(blocked.inter && blocked.inter.d.side === 1, 'names the interceptor');
  assert.ok(Math.abs(blocked.ix - 40) < 6, 'expected loss point near him: ' + blocked.ix);
  // a defender 5 m off the lane: a sharp reader (ant/pos) gets there more often
  const r1 = (() => { const o = mk(E(0.3), E(0.6), 5); return passSafety(o.m, o.p, o.q, 50, 34, { press: 9 }).ps; })();
  const r2 = (() => { const o = mk(E(0.95), E(0.6), 5); return passSafety(o.m, o.p, o.q, 50, 34, { press: 9 }).ps; })();
  assert.ok(r2 < r1, `anticipation reads the lane (${r2} < ${r1})`);
  // a 40 m ball: the better passer's scatter is smaller
  const long = (e) => { const p = pl(0, 20, 34, e), q = pl(0, 60, 20), d = pl(1, 90, 60); const mm = mockMatch([p, q, d]); return passSafety(mm, p, q, 60, 20, { press: 9, lofted: true }); };
  assert.ok(long(E(0.95)).ps > long(E(0.3)).ps + 0.03, 'passing / technique / vision scale the execution');
  // lofted over a man standing mid-lane at 20 m from both: the ground ball dies, the chip does not
  const p1 = pl(0, 20, 34), q2 = pl(0, 56, 34), d1 = pl(1, 38, 34); const m2 = mockMatch([p1, q2, d1]);
  assert.ok(passSafety(m2, p1, q2, 56, 34, { lofted: true, press: 9 }).keep > passSafety(m2, p1, q2, 56, 34, { press: 9 }).keep + 0.3);
  // pressure hurts the composed man less
  const pr = (c) => { const pp = pl(0, 30, 34, E(0.6, { cmp: c })), qq = pl(0, 52, 30), dd = pl(1, 80, 60); const mm = mockMatch([pp, qq, dd]); return passSafety(mm, pp, qq, 52, 30, { press: 1 }).acc; };
  assert.ok(pr(0.95) > pr(0.25), 'composure');
  // pure: same inputs, same answer
  assert.equal(passSafety(m, p, q, 50, 34, { press: 9 }).ps, blocked.ps);
  // pace: a firmer ball beats a defender racing the ball across the lane
  const bp = bestPace(m, p, q, 50, 34, { press: 9 }); assert.ok([1, 1.16, 0.86].includes(bp.pace) && bp.r.ps >= blocked.ps - 1e-9);
});

test('Yuka Think: softmax arbitration, families, commitment and determinism', () => {
  const mkOpts = () => [{ k: 'pass', kind: 'short', v: 0.010 }, { k: 'carry', def: null, v: 0.012 }, { k: 'carry', def: {}, v: 0.004 }, { k: 'shoot', v: -0.01 }, { k: 'hold', v: 0.002 }];
  assert.deepEqual(mkOpts().map(famOf), ['pass', 'carry', 'dribble', 'shoot', 'hold']);
  const run = () => { const p = { e: E(0.7), id: 1 }; const m = { clock: 5 }; const r = makeRng('t'); const out = []; for (let i = 0; i < 40; i++) { m.clock += 0.3; out.push(famOf(chooseOnBall(m, p, mkOpts(), 0.002, r))); } return out; };
  const a = run(), b = run();
  assert.deepEqual(a, b, 'deterministic with the seeded rng');
  assert.ok(a.filter((x) => x === 'carry').length > a.filter((x) => x === 'hold').length, 'picks the better option more often');
  // commitment: a carry he has just started gets a bonus over a marginally better pass
  const p = { e: E(0.5), id: 2 }; const m = { clock: 1 }; const r = makeRng('c');
  chooseOnBall(m, p, [{ k: 'carry', def: null, v: 0.02 }], 0.001, r);
  assert.equal(thinkOf(p).current().fam, 'carry');
  m.clock = 1.2; const op = [{ k: 'pass', kind: 'short', v: 0.0201 }, { k: 'carry', def: null, v: 0.02 }];
  chooseOnBall(m, p, op, 0.001, r); assert.ok(op[1].v > op[0].v, 'hysteresis keeps the carry');
  m.clock = 3; const op2 = [{ k: 'pass', kind: 'short', v: 0.0201 }, { k: 'carry', def: null, v: 0.02 }];
  chooseOnBall(m, p, op2, 0.001, r); assert.equal(op2[1].v, 0.02, 'commitment expires');
});

test('look-ahead stays within its node budget and only raises passes with a real next action', () => {
  const ps = [pl(0, 40, 34)]; for (let i = 0; i < 9; i++) ps.push(pl(0, 45 + i * 5, 10 + i * 6));
  for (let i = 0; i < 10; i++) ps.push(pl(1, 50 + i * 4, 8 + i * 6));
  const m = mockMatch(ps); const p = ps[0]; p.rp = { playmaker: 0 };
  let calls = 0; const realV = (a, y) => { calls++; return 0.01 + a * 0.0002 + y * 0; };
  const opts = ps.slice(1, 10).map((q) => ({ k: 'pass', to: q, x: q.x, y: q.y, ps: 0.85, v: 0.01, vr: 0.01 }));
  const ctx = { V: realV, open: () => 5, lam: 4, vOpp: () => 0.01 };
  const nodes = lookAhead(m, p, opts, ctx);
  assert.ok(nodes <= PB.LA_NODES && nodes > 0, 'nodes ' + nodes);
  assert.ok(opts.every((o) => o.v >= 0.01), 'never lowers a pass');
  assert.ok(calls > 0);
});

test('new brain code is deterministic by construction (no Math.random / clock, no Yuka Time/Regulator/Wander)', () => {
  for (const f of ['attr-model.js', 'pass-safety.js', 'pitch-control.js', 'player-brain.js']) {
    const s = fs.readFileSync(new URL('../src/match/' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/Math\.random|performance\.now|Date\.now|new Time\b|Regulator|Wander/.test(s), f);
    const imp = s.match(/import \{([^}]*)\} from '\.\.\/\.\.\/vendor\/yuka\/yuka\.module\.js'/);
    if (imp) assert.deepEqual(imp[1].split(',').map((x) => x.trim()).sort(), ['Goal', 'GoalEvaluator', 'Think'], 'only the goal-driven-agent classes');
  }
  assert.ok(fs.existsSync(new URL('../vendor/yuka/LICENSE', import.meta.url)), 'Yuka MIT licence vendored');
});

test('engine version gate: v5 runs the player brain, v3 saves replay without it (old brain frozen)', async () => {
  const { Match, ENGINE_V } = await import('../src/match/engine.js');
  const { makeTeam } = await import('./match-fixtures.mjs');
  assert.ok(ENGINE_V >= 5);
  const run = (engineV) => { const m = new Match({ home: makeTeam(12, 'g1', { id: 1 }), away: makeTeam(12, 'g2', { id: 2 }), seed: 'gate', lite: true, ...(engineV ? { engineV } : {}) }); for (let i = 0; i < 1200; i++) m.tick(); return m; };
  const old = run(3), cur = run(0);
  assert.equal(old.brainV, false); assert.equal(cur.brainV, true);
  assert.ok(old.ps.every((p) => !p._think), 'no Think objects below v5');
  assert.ok(cur.ps.some((p) => p._think), 'Think objects in v5');
});

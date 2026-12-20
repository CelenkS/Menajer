// Tactics screen, matchday squad list: the lineup moves (tactics-lineup.js) and that a swap made through the port's
// setTactics is the XI and bench the match engine gets (game.engineOptions).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lineupOp, lineupPatch, where, BENCH_MAX } from '../src/ui/screens/tactics-lineup.js';

const mk = (bench = [12, 13, 14]) => ({ slots: ['GK', 'DL', 'DCL', 'DCR', 'DR', 'MCL', 'MCR', 'AML', 'AMC', 'AMR', 'ST'].map((slot, i) => ({ slot, pid: i + 1 })), bench });

test('swapping a substitute with a starter exchanges their places and keeps the bench order', () => {
  const t = mk();
  const r = lineupOp(t, { kind: 'swap', a: 13, b: 11 });
  assert.ok(r.ok);
  assert.equal(r.pids[10], 13);
  assert.deepEqual(r.bench, [12, 11, 14]);
});

test('swapping a left-out player with a starter sends the starter out of the squad', () => {
  const r = lineupOp(mk(), { kind: 'swap', a: 40, b: 2 });
  assert.ok(r.ok);
  assert.equal(r.pids[1], 40);
  assert.ok(!r.bench.includes(2));
  assert.equal(where({ slots: r.pids.map((pid, i) => ({ slot: String(i), pid })), bench: r.bench }, 2).kind, 'out');
});

test('a left-out player put into a slot moves the starter to the bench when there is room, else out', () => {
  const room = lineupOp(mk(), { kind: 'slot', pid: 40, slot: 'ST' });
  assert.ok(room.ok); assert.equal(room.pids[10], 40); assert.deepEqual(room.bench, [12, 13, 14, 11]);
  const fullBench = Array.from({ length: BENCH_MAX }, (_, i) => 20 + i);
  const full = lineupOp(mk(fullBench), { kind: 'slot', pid: 40, slot: 'ST' });
  assert.ok(full.ok); assert.equal(full.bench.length, BENCH_MAX); assert.ok(!full.bench.includes(11));
});

test('two starters swapped through a slot move exchange their slots', () => {
  const r = lineupOp(mk(), { kind: 'slot', pid: 2, slot: 'DR' });
  assert.ok(r.ok); assert.equal(r.pids[1], 5); assert.equal(r.pids[4], 2);
});

test('adding to a full bench is refused with a Turkish message and nothing changes', () => {
  const t = mk(Array.from({ length: BENCH_MAX }, (_, i) => 20 + i));
  const r = lineupOp(t, { kind: 'bench', pid: 40 });
  assert.equal(r.ok, false); assert.equal(r.code, 'full'); assert.match(r.msg, /Yedek kulübesi dolu \(9\/9\)/);
  const r2 = lineupOp(t, { kind: 'bench', pid: 3 });
  assert.equal(r2.ok, false, 'a starter cannot drop to a full bench either');
});

test('leaving a starter or substitute out empties the slot or the bench place', () => {
  const a = lineupOp(mk(), { kind: 'out', pid: 3 }); assert.ok(a.ok); assert.equal(a.pids[2], null);
  const b = lineupOp(mk(), { kind: 'out', pid: 13 }); assert.ok(b.ok); assert.deepEqual(b.bench, [12, 14]);
  assert.deepEqual(lineupPatch(b).slots[0], { pid: 1 });
});

test('a swap applied through the port is the XI and bench the match engine receives', { timeout: 300000 }, async () => {
  const { sel, act } = await import('../src/game/ui-port.js');
  await act.newCareer({ mode: 'virtual', seed: 11, manager: { name: 'Deneme Hoca' } });
  const W = sel.world();
  const club = Object.values(W.clubs).filter((c) => c.compId != null && W.comps[c.compId].tier === 1).sort((a, b) => b.rep - a.rep)[3];
  assert.ok(await act.takeJob(club.id, { lic: 'pro' }));
  act.applyBestXI();
  const t = sel.tactics();
  const sub = t.bench[0]; const starter = t.slots[t.slots.length - 1].pid;
  const xi0 = new Set(t.slots.map((s) => s.pid));
  const out = sel.squad().find((p) => !xi0.has(p.id) && !t.bench.includes(p.id));
  assert.ok(sub != null && starter != null && out, 'fixture has a bench and players left out');

  // act: bench player in for the striker, then a left-out player for the substitute who went to the bench
  const r1 = lineupOp(sel.tactics(), { kind: 'swap', a: sub, b: starter }); assert.ok(r1.ok); act.setTactics(lineupPatch(r1));
  const r2 = lineupOp(sel.tactics(), { kind: 'swap', a: out.id, b: starter }); assert.ok(r2.ok); act.setTactics(lineupPatch(r2));

  const f = sel.nextFixture(); assert.ok(f, 'a next fixture exists');
  const o = sel.game().engineOptions(f.id); const me = o.home.id === club.id ? o.home : o.away;
  assert.ok(me.xi.includes(sub), 'the substitute starts');
  assert.ok(!me.xi.includes(starter) && !me.bench.includes(starter), 'the old starter is out of the matchday squad');
  assert.ok(me.bench.includes(out.id), 'the left-out player is now on the bench');
  assert.equal(me.xi.length, 11);
  assert.ok(me.bench.length <= BENCH_MAX);
});

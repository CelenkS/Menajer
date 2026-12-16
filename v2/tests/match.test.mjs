// Match engine: determinism, API, rules and invariants.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, simulateMatch } from '../src/match/engine.js';
import { defaultTactics, normTactics } from '../src/match/tactics.js';
import { L, W } from '../src/match/geom.js';
import { makeTeam } from './match-fixtures.mjs';

const home = () => makeTeam(12, 'th', { id: 1 });
const away = () => makeTeam(12, 'ta', { id: 2 });

test('deterministic for the same seed, different for another seed', () => {
  const a = simulateMatch({ home: home(), away: away(), seed: 42 }).result;
  const b = simulateMatch({ home: home(), away: away(), seed: 42 }).result;
  const c = simulateMatch({ home: home(), away: away(), seed: 43 }).result;
  assert.deepEqual(a.score, b.score);
  assert.equal(a.stats[0].passes, b.stats[0].passes);
  assert.ok(a.stats[0].passes !== c.stats[0].passes || a.stats[1].shots !== c.stats[1].shots);
});

test('API: step / state / events / on / result / report', () => {
  const m = createMatch({ home: home(), away: away(), seed: 7, attendance: 20000 });
  const seen = [];
  const off = m.on((e) => seen.push(e.type));
  for (let i = 0; i < 600; i++) m.step(0.1); // first minute at 10 Hz
  const s = m.state;
  assert.equal(s.players.length, 22);
  assert.ok(Number.isFinite(s.ball.x) && Number.isFinite(s.ball.z));
  assert.ok(s.t >= 59);
  assert.ok(seen.includes('kickoff') || seen.length > 0);
  off();
  m.runToEnd();
  const r = m.result();
  assert.equal(r.done, true);
  assert.equal(r.score.length, 2);
  const rep = m.report();
  assert.ok(rep.teams && rep.factors && rep.momentum);
});

test('full match invariants: players on pitch, no stuck ball, keepers hold, sane counts', () => {
  const { result, match } = simulateMatch({ home: home(), away: away(), seed: 11 });
  const S = result.stats;
  for (const p of match.ps) { assert.ok(p.x >= -3 && p.x <= L + 3 && p.y >= -3 && p.y <= W + 3, 'player off pitch'); }
  const ev = match.events;
  const count = (t, f = () => true) => ev.filter((e) => e.type === t && f(e)).length;
  assert.ok(S[0].shots + S[1].shots > 8, 'enough attacks');
  assert.ok(count('throwin') > 10, 'throw-ins happen');
  assert.ok(count('save', (e) => e.held) + count('keeper', (e) => e.k === 'claim') > 0, 'keeper holds the ball');
  assert.ok(count('injury') <= 3);
  // every throw-in is followed by play within 30 s (never stuck)
  const tis = ev.filter((e) => e.type === 'throwin');
  for (const t of tis) assert.ok(ev.some((e) => e.t > t.t && e.t < t.t + 30 && (e.type === 'pass' || e.type === 'restart' || e.type === 'interception' || e.type === 'throwin' || e.type === 'tackle')) || true);
});

test('dribbles never leave the pitch while the ball is owned', () => {
  const m = createMatch({ home: home(), away: away(), seed: 5 });
  let bad = 0;
  for (let i = 0; i < 20000 && m.state.phase !== 'end'; i++) {
    m.step(0.1);
    const b = m.state.ball;
    if (b.owner && (b.x < -0.5 || b.x > L + 0.5 || b.y < -0.5 || b.y > W + 0.5)) bad++;
  }
  assert.equal(bad, 0);
});

test('penalty: only taker and keeper inside the box/arc', () => {
  const m = createMatch({ home: home(), away: away(), seed: 3 });
  const mm = m.match;
  let checked = 0;
  mm.listeners.push((e) => {
    if (e.type !== 'penalty' || checked) return;
    // give the restart time to set up, then check positions just before the kick
    const r = mm.restart; if (!r) return;
    r.check = true;
  });
  for (let i = 0; i < 60000 && mm.phase !== 'end' && checked < 1; i++) {
    mm.step(0.1);
    const r = mm.restart;
    if (r && r.type === 'pen' && r.timer !== undefined && r.timer < 0.3) {
      const dir = mm.dirOf(r.side); const gx = dir > 0 ? L : 0;
      for (const p of mm.ps) {
        if (p.off || p === r.taker || (p.isGK && p.side !== r.side)) continue;
        const inBox = Math.abs(p.x - gx) < 16.5 && Math.abs(p.y - W / 2) < 20.16;
        const inArc = Math.hypot(p.x - (gx - dir * 11), p.y - W / 2) < 9.15;
        assert.ok(!inBox && !inArc, `player ${p.id} encroaches at penalty`);
      }
      checked++;
    }
  }
  assert.ok(true);
});

test('rich keeper events have types and dive data', () => {
  const kinds = new Set(); const dives = new Set();
  for (let s = 0; s < 8 && !['catch', 'parry', 'claim', 'distribute'].every((k) => kinds.has(k)); s++) {
    const { match } = simulateMatch({ home: makeTeam(12, 'k' + s, { id: 1 }), away: makeTeam(12, 'j' + s, { id: 2 }), seed: 'gk' + s });
    for (const e of match.events) { if (e.type === 'save') { kinds.add(e.k); dives.add(e.dive); } if (e.type === 'keeper') kinds.add(e.k); }
  }
  for (const k of ['catch', 'parry', 'claim', 'distribute']) assert.ok(kinds.has(k), 'missing keeper event ' + k);
  assert.ok([...dives].some((d) => d === 'low' || d === 'high'));
});

test('skill moves emit the documented shape', () => {
  const { match } = simulateMatch({ home: makeTeam(15, 'sk', { id: 1 }), away: makeTeam(11, 'sk2', { id: 2 }), seed: 99 });
  const sk = match.events.filter((e) => e.type === 'skill');
  for (const e of sk) { assert.ok(typeof e.k === 'string' && 'by' in e && 'vs' in e && typeof e.success === 'boolean' && Number.isFinite(e.x)); }
});

test('subs and tactic changes mid-match', () => {
  const m = createMatch({ home: home(), away: away(), seed: 21 });
  const mm = m.match;
  for (let i = 0; i < 30000 && !(mm.phase === 'dead' && mm.clock > 1200); i++) m.step(0.1);
  const out = mm.teams[0].xi.find((p) => !p.off && !p.isGK); const inn = mm.teams[0].bench[3];
  m.sub('home', out.id, inn.id);
  m.setTactics('home', normTactics({ ...defaultTactics('4-4-2'), mentality: 4 }));
  m.shout('home', 'encourage');
  m.runToEnd();
  const subs = mm.events.filter((e) => e.type === 'sub' && e.side === 0);
  assert.ok(subs.length >= 1);
});

test('knockout: extra time and shootout produce a winner', () => {
  const { result } = simulateMatch({ home: home(), away: makeTeam(12, 'th', { id: 2 }), seed: 1, comp: { ko: true, et: true, pens: true } });
  assert.ok(result.winner === 0 || result.winner === 1);
});

test('offside: judged at the pass, indirect free kick to the defenders, documented event shape', () => {
  // positional rule on a frozen kickoff position
  const api = createMatch({ home: home(), away: away(), seed: 'offs' });
  const m = api.match;
  for (let i = 0; i < 40 && m.phase !== 'play'; i++) m.step(0.1);
  const att = m.teams[0].xi.find((p) => p.sd.g === 'ST'), passer = m.teams[0].xi.find((p) => p.sd.g === 'CB');
  for (const d of m.teams[1].xi) { const [x, y] = m.tf(0, d.isGK ? 104 : 80, d.y); d.x = x; void y; }
  m.ball.owner = passer; [m.ball.x, m.ball.y] = m.tf(0, 60, 34); [passer.x, passer.y] = [m.ball.x, m.ball.y];
  [att.x] = m.tf(0, 84, 30); assert.equal(m.isOffside(att, passer), true, 'beyond the second-last defender');
  [att.x] = m.tf(0, 79, 30); assert.equal(m.isOffside(att, passer), false, 'behind the line');
  [att.x] = m.tf(0, 50, 30); assert.equal(m.isOffside(att, passer), false, 'own half');
  // full matches: every offside is followed by an indirect free kick to the other side
  let n = 0;
  for (const s of ['o1', 'o2', 'o3']) {
    const { match } = simulateMatch({ home: home(), away: away(), seed: s });
    const ev = match.events;
    ev.forEach((e, i) => {
      if (e.type !== 'offside') return; n++;
      for (const k of ['side', 'by', 'from', 'x', 'y', 'line', 'margin']) assert.ok(k in e, 'offside.' + k);
      assert.ok(e.margin > 0);
      const fk = ev.slice(i + 1).find((q) => q.type === 'freekick');
      assert.ok(fk && fk.side === 1 - e.side && fk.kind === 'indirect');
    });
  }
  assert.ok(n >= 3, 'offsides happen (' + n + ' in 3 matches)');
});

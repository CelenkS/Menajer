// Takım beyni: formasyon haritası (Delaunay + barisentrik ara değer), takım durumu ve taktiklerin şekle etkisi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../src/match/engine.js';
import { normTactics } from '../src/match/tactics.js';
import { FORMATIONS } from '../src/match/roles.js';
import { SAMPLES, TRIS, locate, delaunay, formationMap, queryMap, shapeSummary } from '../src/match/teambrain.js';
import { makeTeam } from './match-fixtures.mjs';

const mk = (th, ta, seed = 'tb') => createMatch({ home: makeTeam(12, 'tbh', { id: 1 }), away: makeTeam(12, 'tba', { id: 2 }), tactics: { home: th, away: ta }, seed, lite: true }).match;

test('the sample triangulation covers the pitch exactly and every point is reproduced by its barycentric weights', () => {
  let area = 0;
  for (const [a, b, c] of TRIS) { const [ax, ay] = SAMPLES[a], [bx, by] = SAMPLES[b], [cx, cy] = SAMPLES[c]; area += ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2; }
  assert.ok(Math.abs(area - 105 * 68) < 1e-6, `alan ${area}`);
  for (let i = 0; i < 2000; i++) {
    const x = (i * 37.1) % 105, y = (i * 13.7) % 68; const { t, w } = locate(x, y);
    const px = w[0] * SAMPLES[t[0]][0] + w[1] * SAMPLES[t[1]][0] + w[2] * SAMPLES[t[2]][0], py = w[0] * SAMPLES[t[0]][1] + w[1] * SAMPLES[t[1]][1] + w[2] * SAMPLES[t[2]][1];
    assert.ok(Math.hypot(px - x, py - y) < 1e-6 && Math.min(...w) >= 0);
  }
  // a square with its centre: four triangles
  assert.equal(delaunay([[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.45]]).length, 4);
});

test('every formation gets a map whose home spots move continuously with the ball (no jumps between neighbouring ball spots)', () => {
  for (const f of Object.keys(FORMATIONS)) {
    const t = normTactics({ formation: f }); const m = mk(t, normTactics({}), 'tb-' + f); const T = m.teams[0];
    const F = formationMap(m, T); let worst = 0;
    for (let x = 0; x <= 104; x += 2) for (let y = 0; y <= 66; y += 3) {
      const a = queryMap(F, x, y), b = queryMap(F, x + 1, y + 1);
      for (let i = 0; i < T.xi.length; i++) for (const ph of ['ip', 'oop']) { const [ax, ay] = a[ph](i), [bx, by] = b[ph](i); worst = Math.max(worst, Math.hypot(ax - bx, ay - by)); }
    }
    assert.ok(worst < 3, `${f}: 1,4 m top hareketinde en büyük kayma ${worst.toFixed(2)} m`);
    // possession vs out of possession: the team is higher and wider with the ball
    const s = shapeSummary(m, T);
    assert.ok(s.ip.x > s.oop.x + 4, `${f}: top bizdeyken ${s.ip.x.toFixed(1)} m, rakipteyken ${s.oop.x.toFixed(1)} m`);
  }
});

test('a high line with a wide shape sits higher and wider than a deep line with a narrow shape (map and match)', () => {
  const hi = normTactics({ formation: '4-3-3', line: 3, width: 3, dwidth: 3, engage: 3 }), lo = normTactics({ formation: '4-3-3', line: 1, width: 1, dwidth: 1, engage: 1 });
  const opp = normTactics({ formation: '4-4-2' });
  const mh = mk(hi, opp, 'tb-shape'), ml = mk(lo, opp, 'tb-shape');
  const sh = shapeSummary(mh, mh.teams[0]), sl = shapeSummary(ml, ml.teams[0]);
  assert.ok(sh.oop.x > sl.oop.x + 8, `savunma bloğu ${sl.oop.x.toFixed(1)} → ${sh.oop.x.toFixed(1)} m`);
  assert.ok(sh.oop.w > sl.oop.w + 4, `savunma genişliği ${sl.oop.w.toFixed(1)} → ${sh.oop.w.toFixed(1)} m`);
  assert.ok(sh.ip.w > sl.ip.w + 4, `hücum genişliği ${sl.ip.w.toFixed(1)} → ${sh.ip.w.toFixed(1)} m`);
  // the same in play over the first half: the back line's height (mean of the four deepest outfielders) with the ball in midfield
  // (35–70 m from our goal, so territory does not decide it) and the outfield width in and out of possession
  const meas = (m) => {
    const T = m.teams[0]; const acc = { ip: [0, 0, 0], oop: [0, 0, 0] };
    while (m.clock < 2700 && m.phase !== 'end') {
      m.tick(); if (m.phase !== 'play' || m.tickN % 5) continue;
      const k = m.poss === 0 ? 'ip' : 'oop'; const bx = m.tf(0, m.ball.x, m.ball.y)[0]; if (bx < 35 || bx > 70) continue;
      const xs = [], ys = [];
      for (const p of T.xi) if (!p.off && !p.isGK) { xs.push(m.ax(p)); ys.push(m.ay(p)); }
      xs.sort((u, v) => u - v);
      acc[k][0] += (xs[0] + xs[1] + xs[2] + xs[3]) / 4; acc[k][1] += Math.max(...ys) - Math.min(...ys); acc[k][2]++;
    }
    return { ipW: acc.ip[1] / acc.ip[2], oopX: acc.oop[0] / acc.oop[2], oopW: acc.oop[1] / acc.oop[2] };
  };
  const a = meas(mk(hi, opp, 'tb-play')), b = meas(mk(lo, opp, 'tb-play'));
  if (process.env.TB_DEBUG) console.log(JSON.stringify({ sh, sl, a, b }));
  assert.ok(a.oopX > b.oopX + 4, `maçta savunma hattı ${b.oopX.toFixed(1)} → ${a.oopX.toFixed(1)} m`);
  assert.ok(a.ipW > b.ipW + 2, `maçta hücum genişliği ${b.ipW.toFixed(1)} → ${a.ipW.toFixed(1)} m`);
  assert.ok(a.oopW > b.oopW + 2, `maçta savunma genişliği ${b.oopW.toFixed(1)} → ${a.oopW.toFixed(1)} m`);
});

test('the team state names a phase on both sides and the engine stays deterministic', () => {
  const run = () => {
    const m = mk(normTactics({ formation: '4-2-3-1', press: 3, trigger: 3 }), normTactics({ formation: '4-4-2' }), 'tb-det'); const seen = new Set();
    while (m.clock < 900) { m.tick(); if (m.teams[0].tb) seen.add(m.teams[0].tb.phase); }
    return { seen, sig: m.ps.map((p) => p.x.toFixed(3) + ',' + p.y.toFixed(3)).join(';') + m.score.join('-') };
  };
  const a = run(), b = run();
  assert.equal(a.sig, b.sig);
  for (const ph of ['build', 'prog']) assert.ok(a.seen.has(ph), `faz ${ph} görülmedi (${[...a.seen]})`);
  assert.ok(['high', 'mid', 'low'].some((ph) => a.seen.has(ph)));
});

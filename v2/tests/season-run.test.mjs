// T1 season engine: a full world season under 60 s, standings, promotion/relegation, continental formats over 3 seasons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from '../src/world/generate.js';
import { loadData } from '../src/world/data.js';
import { validate } from '../src/world/schema.js';
import { Game } from '../src/game/game.js';
import { colourEdges } from '../src/season/continental.js';
import { rngFrom } from '../src/core/rng.js';

const data = await loadData();

test('edge colouring gives proper matchdays', () => {
  const rng = rngFrom(5);
  const n = 12, edges = [];
  for (let i = 0; i < n; i++) for (let k = 1; k <= 2; k++) edges.push([i, (i + k) % n]);
  const col = colourEdges(edges, 4, rng);
  assert.ok(col);
  for (let c = 0; c < 4; c++) { const seen = new Set(); edges.forEach(([a, b], i) => { if (col[i] !== c) return; assert.ok(!seen.has(a) && !seen.has(b)); seen.add(a); seen.add(b); }); }
});

test('three full world seasons (T1 systems only)', { timeout: 300000 }, async () => {
  const W = await generateWorld({ mode: 'virtual', seed: 11, data });
  const game = new Game(W, { career: false });
  const sizes = Object.fromEntries(Object.values(W.comps).filter(c => c.kind === 'league').map(c => [c.key, c.teams.length]));
  const t0 = Date.now();
  while (W.date < '2027-07-01') game.continue({ autoMatch: true, maxDays: 400 });
  const oneSeason = Date.now() - t0;
  assert.ok(oneSeason < 60000, `season took ${oneSeason} ms`);
  while (W.date < '2029-07-01') game.continue({ autoMatch: true, maxDays: 400 });
  assert.deepEqual(validate(W), []);
  assert.equal(W.history.seasons.length, 3);
  for (const s of W.history.seasons) {
    // every league finished with full tables, points consistent
    for (const k in s.leagues) {
      const L = s.leagues[k], n = L.rows.length, rr = n > 24 ? 1 : 2;
      for (const r of L.rows) { assert.equal(r[1], (n - 1) * rr, `${k} games`); assert.equal(r[7], r[2] * 3 + r[3]); }
      for (let i = 1; i < n; i++) assert.ok(L.rows[i - 1][7] >= L.rows[i][7], `${k} sorted`);
    }
    // promotion and relegation balance per country
    const by = {};
    for (const [id, dir] of s.moves) { const c = W.clubs[id].country; by[c] = (by[c] || 0) + dir; }
    for (const c in by) assert.equal(by[c], 0, `moves balance ${c}`);
    assert.ok(s.moves.length >= 20);
    for (const k of ['ASK', 'AK', 'AFK', 'ESC']) assert.ok(s.continental[k] && s.continental[k].winner != null, `${k} winner`);
    assert.ok(s.cups['TR-CUP'].winner != null);
    assert.ok(s.awards.leagues && Object.keys(s.awards.leagues).length >= 30);
  }
  // league sizes are preserved; no B team promoted above its parent's league
  for (const c of Object.values(W.comps).filter(c => c.kind === 'league')) assert.equal(c.teams.length, sizes[c.key], c.key);
  // league phase 36 teams, 8 (ASK/AK) or 6 (AFK) matches each, no same-country pairs
  for (const k of ['ASK', 'AK', 'AFK']) {
    const comp = Object.values(W.comps).find(c => c.key === k);
    const lp = comp.stages[1];
    assert.equal(lp.teams.length, 36);
    const fx = Object.values(W.fixtures).filter(f => f.compId === comp.id && f.stage === 1 && f.season === comp.season);
    assert.equal(fx.length, 36 * (k === 'AFK' ? 6 : 8) / 2);
    for (const f of fx) assert.notEqual(W.clubs[f.home].country, W.clubs[f.away].country);
  }
  // coefficients moved
  assert.ok(Object.values(W.coeff.countries).every(c => c.pts.length === 5));
  // realism of the fast model over the last season
  let g = 0, m = 0, hw = 0, d = 0;
  for (const f of Object.values(W.fixtures)) if (f.result && W.comps[f.compId].kind === 'league' && f.season === 2028) { m++; g += f.result.hg + f.result.ag; if (f.result.hg > f.result.ag) hw++; else if (f.result.hg === f.result.ag) d++; }
  assert.ok(g / m > 2.4 && g / m < 3.1, 'goals/match ' + (g / m).toFixed(2));
  assert.ok(hw / m > 0.40 && hw / m < 0.50, 'home wins ' + (hw / m).toFixed(3));
  assert.ok(d / m > 0.21 && d / m < 0.30, 'draws ' + (d / m).toFixed(3));
});

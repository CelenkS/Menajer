// T1: the continental league-phase draw must never fail (season 2+ crash regression), and real-mode worlds
// must run three seasons through with every draw made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leaguePhaseDraw, fallbackDraw, CONT } from '../src/season/continental.js';
import { rngFrom } from '../src/core/rng.js';
import { generateWorld } from '../src/world/generate.js';
import { loadData } from '../src/world/data.js';
import { Game } from '../src/game/game.js';

/** Fake world: n clubs, countries given per club index. */
function fakeWorld(countries) {
  const W = { seq: 1000, nextId: 1000, clubs: {}, fixtures: {}, coeff: { clubs: {}, curClubs: {} }, ext: {} };
  countries.forEach((c, i) => { W.clubs[i + 1] = { id: i + 1, country: c }; W.coeff.clubs[i + 1] = { total: 200 - i }; });
  return W;
}
function check(W, key, teams, { strictCountry }) {
  const d = CONT[key], fx = Object.values(W.fixtures);
  const games = new Map(teams.map(id => [id, { h: 0, a: 0, opp: new Set(), rounds: new Set() }]));
  for (const f of fx) {
    const h = games.get(f.home), a = games.get(f.away);
    assert.ok(h && a && f.home !== f.away, 'unknown or self pairing');
    assert.ok(!h.opp.has(f.away), 'rematch');
    assert.ok(!h.rounds.has(f.round) && !a.rounds.has(f.round), 'two matches in one matchday');
    h.opp.add(f.away); a.opp.add(f.home); h.rounds.add(f.round); a.rounds.add(f.round); h.h++; a.a++;
    if (strictCountry) assert.notEqual(W.clubs[f.home].country, W.clubs[f.away].country);
    assert.ok(f.round >= 1 && f.round <= d.lpMatches);
  }
  const even = teams.length % 2 === 0;
  for (const [, g] of games) {
    assert.ok(g.h + g.a === d.lpMatches || (!even && g.h + g.a === d.lpMatches - 1), `plays ${g.h + g.a}`);
    assert.ok(Math.abs(g.h - g.a) <= 1, 'home/away balance');
  }
}
const comp = key => ({ key, id: 900, season: 2027, stages: [{}, { dates: Array.from({ length: 8 }, (_, i) => `2027-09-${10 + i}`) }] });

test('league-phase draw: normal countries use strict rules', () => {
  for (let s = 1; s <= 10; s++) {
    // coefficient order mixes countries, as in real seasons (4 GB/ES/IT/DE, 3 FR, 2 PT/NL/TR …)
    const C = ['GB', 'ES', 'IT', 'DE', 'GB', 'ES', 'IT', 'DE', 'FR', 'GB', 'ES', 'IT', 'DE', 'FR', 'PT', 'NL', 'GB', 'ES', 'IT', 'DE', 'PT', 'NL', 'TR', 'BE', 'FR', 'TR', 'AT', 'CZ', 'SC', 'GR', 'CH', 'UA', 'DK', 'NO', 'PL', 'HR'];
    for (const key of ['ASK', 'AK', 'AFK']) {
      const W = fakeWorld(C), teams = C.map((_, i) => i + 1), c = comp(key);
      leaguePhaseDraw(W, c, teams, rngFrom(s));
      assert.equal(c.stages[1].meta.relaxed, 0);
      check(W, key, teams, { strictCountry: true });
    }
  }
});

test('league-phase draw never throws: crowded pot, one-country field, odd size', () => {
  const crowded = Array.from({ length: 36 }, (_, i) => i < 7 ? 'GB' : ['ES', 'IT', 'DE', 'FR', 'PT', 'NL', 'TR', 'BE', 'AT', 'CZ'][i % 10]);
  const cases = [crowded, Array(36).fill('GB'), crowded.slice(0, 35), Array(20).fill('ES').concat(crowded.slice(20))];
  for (const C of cases) for (const key of ['ASK', 'AK', 'AFK']) for (let s = 1; s <= 3; s++) {
    const W = fakeWorld(C), teams = C.map((_, i) => i + 1), c = comp(key);
    assert.doesNotThrow(() => leaguePhaseDraw(W, c, teams, rngFrom(s)));
    check(W, key, teams, { strictCountry: false });
  }
});

test('fallback draw keeps countries apart when it can', () => {
  const C = Array.from({ length: 36 }, (_, i) => 'C' + (i % 12));
  const W = fakeWorld(C), teams = C.map((_, i) => i + 1);
  const { edges, colours } = fallbackDraw(W, teams, 8, rngFrom(3));
  assert.equal(edges.length, 36 * 4);
  assert.equal(edges.filter(([a, b]) => C[a - 1] === C[b - 1]).length, 0);
  assert.ok(colours.every(c => c >= 0 && c < 8));
});

test('real world (seed 7) runs three seasons through, all league phases drawn', { timeout: 600000 }, async () => {
  const data = await loadData();
  const W = await generateWorld({ mode: 'real', seed: 7, data });
  const game = new Game(W, { career: false });
  for (const until of ['2027-10-01', '2028-10-01', '2029-10-01']) {
    while (W.date < until) game.continue({ autoMatch: true, maxDays: 400 });
    for (const key of ['ASK', 'AK', 'AFK']) {
      const c = Object.values(W.comps).find(x => x.key === key);
      assert.ok(c.ext.lpDrawn, `${key} drawn by ${until}`);
      const n = Object.values(W.fixtures).filter(f => f.compId === c.id && f.stage === 1 && f.season === c.season).length;
      assert.equal(n, 36 * CONT[key].lpMatches / 2, `${key} ${c.season} fixtures`);
    }
  }
});

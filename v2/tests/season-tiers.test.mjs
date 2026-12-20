// League depth: England tiers 3–4 with the non-league pool, second tiers for NL/PT/BE/SC (real data pack) and for every
// country in the virtual world; generated (fictional) squads with a sensible ladder of ability, money and size by tier;
// two full seasons of promotion/relegation (play-offs, drop-out to non-league) with constant club counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from '../src/world/generate.js';
import { loadData } from '../src/world/data.js';
import { validate } from '../src/world/schema.js';
import { computeMoves } from '../src/season/run.js';
import { Game } from '../src/game/game.js';

const data = await loadData();
const leagueByKey = (W, key) => Object.values(W.comps).find(c => c.key === key && (c.kind === 'league' || c.kind === 'pool'));
const xi = (W, id) => { const cas = W.clubs[id].squad.map(p => W.players[p].ca).sort((a, b) => b - a); return cas.slice(0, 11).reduce((s, x) => s + x, 0) / 11; };
const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
const counts = W => Object.fromEntries(Object.values(W.comps).filter(c => c.kind === 'league' || c.kind === 'pool').map(c => [c.key, c.teams.length]));

test('real world: England has four divisions plus a non-league pool; NL/PT/BE/SC have second tiers', async () => {
  const W = await generateWorld({ mode: 'real', seed: 21, data, sync: true });
  const tiers = code => W.countries[code].leagues.map(id => W.comps[id]);
  assert.deepEqual(tiers('EN').map(c => [c.key, c.tier, c.teams.length]), [['EN1', 1, 20], ['EN2', 2, 24], ['EN3', 3, 24], ['EN4', 4, 24]]);
  for (const code of ['NL', 'PT', 'BE', 'SC']) assert.equal(tiers(code).length, 2, code);
  assert.equal(leagueByKey(W, 'SC2').teams.length, 10);
  // real-structure places: Championship ↔ League One 2 + play-off (3–6); League One ↔ League Two 3 + play-off (4–7)
  const [en1, en2, en3, en4] = tiers('EN');
  assert.deepEqual([en2.places.relegate, en3.places.promote, en3.places.promotePlayoff], [3, 2, 4]);
  assert.deepEqual([en3.places.relegate, en4.places.promote, en4.places.promotePlayoff, en4.places.exit], [4, 3, 4, 2]);
  assert.equal(en1.places.relegate, 3);
  const pool = W.comps[W.countries.EN.poolId];
  assert.equal(pool.kind, 'pool'); assert.equal(pool.active, false); assert.equal(pool.teams.length, 6);
  // club names follow the data pack; their players are generated (no real-player link, no real names)
  const realNames = new Set(data.db.players.map(p => p[1]));
  const lowerClubs = [en3, en4, leagueByKey(W, 'NL2'), leagueByKey(W, 'PT2'), leagueByKey(W, 'BE2'), leagueByKey(W, 'SC2'), pool].flatMap(c => c.teams);
  assert.ok(en3.teams.some(id => W.clubs[id].name === 'Bolton Wanderers') && en4.teams.some(id => W.clubs[id].name === 'Notts County'));
  for (const id of lowerClubs) for (const pid of W.clubs[id].squad.concat(W.clubs[id].youthSquad)) {
    const p = W.players[pid];
    assert.ok(!p.real, `${p.name} has real data`); assert.ok(!realNames.has(p.name), `${p.name} is a real player's name`);
  }
  // reserve sides are B teams (no promotion, no cup)
  for (const n of ['Benfica B', 'Porto B', 'Jong Ajax', 'Jong PSV', 'Club NXT']) { const c = Object.values(W.clubs).find(x => x.name === n); assert.ok(c && c.bTeam, n); }
  assert.ok(!W.comps[W.countries.PT.cupId].teams.some(id => W.clubs[id].bTeam));
  // the domestic cup takes in every division
  const cupTiers = new Set(W.comps[W.countries.EN.cupId].teams.map(id => W.comps[W.clubs[id].compId].tier));
  assert.deepEqual([...cupTiers].sort(), [1, 2, 3, 4]);
  // a sensible ladder: ability, reputation, ground, wage bill and budget fall tier by tier
  const prof = c => ({
    xi: avg(c.teams.map(id => xi(W, id))), rep: avg(c.teams.map(id => W.clubs[id].rep)), seats: avg(c.teams.map(id => W.clubs[id].stadium.seats)),
    wages: avg(c.teams.map(id => W.clubs[id].squad.reduce((s, p) => s + W.players[p].con.wage, 0))), tb: avg(c.teams.map(id => W.clubs[id].finance.transferBudget))
  });
  const P = [en1, en2, en3, en4, pool].map(prof);
  for (let i = 1; i < P.length; i++) for (const k of ['xi', 'rep', 'wages', 'tb']) assert.ok(P[i][k] < P[i - 1][k], `EN tier ${i + 1} ${k} ${P[i][k]} < ${P[i - 1][k]}`);
  assert.ok(P[3].seats < P[1].seats && P[4].seats < P[3].seats);
  assert.ok(P[2].xi > 90 && P[2].xi < 115 && P[3].xi > 78 && P[3].xi < 100, `EN3 ${P[2].xi} EN4 ${P[3].xi}`);
  for (const code of ['NL', 'PT', 'BE', 'SC']) {
    const [a, b] = tiers(code).map(prof);
    assert.ok(b.xi < a.xi - 15 && b.rep < a.rep && b.wages < a.wages / 2, code);
  }
  assert.deepEqual(validate(W), []);
});

test('the player-managed club is never dropped out of the league system', async () => {
  const W = await generateWorld({ mode: 'real', seed: 22, data, sync: true });
  const en4 = W.comps[W.countries.EN.leagues[3]];
  const rows = en4.table.map(r => r.clubId);
  const out = me => computeMoves(W).filter(m => m.out && m.dir < 0).map(m => m.club).sort();
  assert.deepEqual(out(), rows.slice(-2).sort());
  W.me = { clubId: rows[rows.length - 1] };
  assert.deepEqual(out(), [rows[rows.length - 2], rows[rows.length - 3]].sort());
  const ins = computeMoves(W).filter(m => m.out && m.dir > 0);
  assert.equal(ins.length, 2); assert.ok(ins.every(m => W.comps[m.from].kind === 'pool' && m.to === en4.id));
});

test('virtual world: every country has at least two divisions', async () => {
  const W = await generateWorld({ mode: 'virtual', seed: 23, data, sync: true });
  const lc = data.countries.leagueCountries;
  for (const code in lc) {
    const ls = W.countries[code].leagues.map(id => W.comps[id]);
    assert.ok(ls.length >= 2, code);
    const [a, b] = ls;
    assert.ok(avg(b.teams.map(id => xi(W, id))) < avg(a.teams.map(id => xi(W, id))) - 15, `${code} tier gap`);
    assert.ok(a.places.relegate > 0 && b.places.promote + (b.places.promotePlayoff >= 2 ? 1 : 0) === a.places.relegate, `${code} places`);
  }
  assert.equal(W.comps[W.countries.EN.poolId].teams.length, 6);
  assert.deepEqual(validate(W), []);
});

test('two real seasons: promotion, play-offs, drop-out to non-league, constant club counts', { timeout: 600000 }, async () => {
  const W = await generateWorld({ mode: 'real', seed: 24, data, sync: true });
  const game = new Game(W, { career: false });
  const nClubs = Object.keys(W.clubs).length, sizes = counts(W);
  const en = () => W.countries.EN.leagues.map(id => W.comps[id]);
  for (let s = 0; s < 2; s++) {
    while (W.date < `${2027 + s}-07-01`) game.continue({ autoMatch: true, maxDays: 400 });
    const H = W.history.seasons[s];
    const rows = k => H.leagues[k].rows.map(r => r[0]);
    const dir = new Map(H.moves);
    const where = id => W.comps[W.clubs[id].compId];
    const [, en2, en3, en4] = en();
    // League One: top 2 up + play-off winner from 3rd–6th; Championship bottom 3 down
    const r3 = rows('EN3'), po3 = H.cups['EN3-PO'].winner;
    assert.ok(r3.slice(2, 6).includes(po3), 'EN3 play-off winner from 3–6');
    for (const id of [...r3.slice(0, 2), po3]) { assert.equal(dir.get(id), 1); assert.equal(where(id).id, en2.id); }
    for (const id of rows('EN2').slice(-3)) { assert.equal(dir.get(id), -1); assert.equal(where(id).id, en3.id); }
    // League Two: top 3 up + play-off winner from 4th–7th; League One bottom 4 down
    const r4 = rows('EN4'), po4 = H.cups['EN4-PO'].winner;
    assert.ok(r4.slice(3, 7).includes(po4), 'EN4 play-off winner from 4–7');
    for (const id of [...r4.slice(0, 3), po4]) { assert.equal(dir.get(id), 1); assert.equal(where(id).id, en3.id); }
    for (const id of r3.slice(-4)) { assert.equal(dir.get(id), -1); assert.equal(where(id).id, en4.id); }
    // League Two bottom 2 leave the league system; two non-league clubs replace them
    for (const id of r4.slice(-2)) { assert.equal(dir.get(id), -1); assert.equal(where(id).kind, 'pool'); }
    const up = H.moves.filter(([id, d]) => d > 0 && where(id).id === en4.id).map(([id]) => id);
    assert.equal(up.length, 2);
    assert.ok(up.every(id => !r4.includes(id)), 'replacements come from outside League Two');
    // the new tiers in other countries moved too
    for (const k of ['NL', 'PT', 'BE', 'SC']) assert.ok(H.moves.some(([id, d]) => d > 0 && W.clubs[id].country === k), k);
    // nothing is gained or lost
    assert.deepEqual(counts(W), sizes);
    assert.equal(Object.keys(W.clubs).length, nClubs);
    for (const c of Object.values(W.comps)) if (c.kind === 'league') for (const id of c.teams) assert.ok(!(W.clubs[id].bTeam && c.tier < W.comps[W.clubs[W.clubs[id].bTeam]?.compId]?.tier), 'B team above parent');
    const by = {}; for (const [id, d] of H.moves) by[W.clubs[id].country] = (by[W.clubs[id].country] || 0) + d;
    for (const c in by) assert.equal(by[c], 0, `moves balance ${c}`);
    // cup: lower-division clubs played in it
    assert.ok(Object.values(W.fixtures).some(f => f.season === 2026 + s && W.comps[f.compId]?.key === 'EN-CUP' && [f.home, f.away].some(id => H.leagues.EN4.rows.some(r => r[0] === id))));
  }
  assert.deepEqual(validate(W), []);
});

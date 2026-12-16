// T4: FM-style ability / potential stars (0.5–5, half steps) relative to the viewer's club, with scouting fog.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDay } from '../src/career/sandbox.js';
import { rawStars, starsFor, starsMany, refLevel } from '../src/career/stars.js';
import { teamLevel } from '../src/career/valuation.js';
import { ACTIONS, sel } from '../src/career/api.js';

const world = (seed = 31) => createWorld({ seed, userClubId: 1005, userRep: 55, licence: 'a' });
const isHalf = (x) => x >= 0.5 && x <= 5 && Math.abs(x * 2 - Math.round(x * 2)) < 1e-9;

test('mapping: a regular starter is 3 stars, far above is 5, far below is 1 or less, smooth and monotonic', () => {
  // Arrange
  const R = 140;
  // Act
  const at = (dx) => rawStars(R + dx, R);
  // Assert
  assert.equal(at(0), 3);
  assert.ok(at(12) > 3.75 && at(12) < 4.5, 'well above the XI ≈ 4★');
  assert.ok(at(30) >= 4.75, 'far above ≈ 5★');
  assert.ok(at(-15) > 1.75 && at(-15) < 2.5, 'squad player ≈ 2★');
  assert.ok(at(-40) <= 1.25, 'far below ≈ 1★');
  let prev = -1; for (let dx = -90; dx <= 60; dx += 1) { const v = at(dx); assert.ok(v > prev); assert.ok(v > 0 && v < 5); prev = v; }
  // no jump at the reference point (the two halves meet)
  assert.ok(Math.abs(at(0.5) - at(-0.5)) < 0.1);
});

test('the same player shows more stars to a weaker club', () => {
  // Arrange: three viewer clubs from strong to weak
  const { W } = world();
  const clubs = Object.values(W.clubs).sort((a, b) => teamLevel(W, b.id) - teamLevel(W, a.id));
  const strong = clubs[0], mid = clubs[Math.floor(clubs.length / 2)], weak = clubs[clubs.length - 1];
  const sample = Object.values(W.players).filter((p) => p.clubId != null).slice(0, 300).map((p) => p.id);
  // Act
  const s = starsMany(W, sample, strong.id), m = starsMany(W, sample, mid.id), w = starsMany(W, sample, weak.id);
  // Assert: never fewer stars for a weaker viewer, and clearly more on average
  assert.ok(refLevel(W, strong.id) > refLevel(W, mid.id) && refLevel(W, mid.id) > refLevel(W, weak.id));
  let up = 0;
  for (const id of sample) {
    assert.ok(m[id].ability >= s[id].ability && w[id].ability >= m[id].ability, `player ${id}`);
    up += w[id].ability - s[id].ability;
  }
  assert.ok(up / sample.length >= 1, 'average gain strong→weak viewer ' + (up / sample.length).toFixed(2));
});

test('own squad: exact half stars spread from fringe to stars, potential never below ability', () => {
  // Arrange
  const { W } = world();
  const ids = W.clubs[W.me.clubId].squad;
  // Act
  const s = sel.starsMany(W, ids);
  // Assert
  const ab = ids.map((id) => s[id].ability);
  for (const id of ids) {
    const x = s[id];
    assert.ok(isHalf(x.ability) && isHalf(x.potential));
    assert.equal(x.abilityRange, null); assert.equal(x.potentialRange, null); assert.equal(x.src, 'known');
    assert.ok(x.potential >= x.ability);
  }
  assert.ok(Math.min(...ab) <= 2 && Math.max(...ab) >= 3.5, 'spread ' + Math.min(...ab) + '–' + Math.max(...ab));
  assert.ok(ab.filter((x) => x >= 2.5 && x <= 4).length >= 8, 'the core of the squad sits around 3★');
});

test('fog: unknown players show star ranges; a scouting job narrows them; ranges hold the true stars', () => {
  // Arrange: a far-away player
  const { W, ctx } = world(5);
  const club = W.clubs[W.me.clubId];
  const R = refLevel(W, club.id);
  const far = Object.values(W.players).find((p) => p.clubId != null && W.clubs[p.clubId].country !== club.country && Math.abs(p.ca - R) < 12 && sel.stars(W, p.id).kn < 0.35);
  assert.ok(far, 'a little-known foreign player near our level');
  const before = sel.stars(W, far.id);
  const trueA = Math.round(rawStars(far.ca, R) * 2) / 2;
  // Assert (before): uncertain, and the range contains the truth
  assert.ok(before.abilityRange && before.potentialRange, JSON.stringify(before));
  assert.ok(before.abilityRange[0] <= Math.max(0.5, trueA) && Math.max(0.5, trueA) <= before.abilityRange[1]);
  assert.ok(before.potential >= before.ability && before.potentialRange[0] >= before.abilityRange[0]);
  // Act: scout him
  const r = ACTIONS['scout.assign'].run({ W }, { kind: 'player', target: far.id });
  assert.equal(r.ok, true);
  for (let i = 0; i < 14; i++) runDay(W, ctx);
  const after = sel.stars(W, far.id);
  // Assert (after): narrower or exact
  const w = (x) => (x ? x[1] - x[0] : 0);
  assert.ok(w(after.abilityRange) < w(before.abilityRange) || after.abilityRange === null, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  assert.ok(after.kn > before.kn);
  // potential never below ability, for every player in the world
  const all = sel.starsMany(W, Object.keys(W.players));
  for (const id in all) assert.ok(all[id].potential >= all[id].ability && (!all[id].potentialRange || all[id].potentialRange[0] >= (all[id].abilityRange ? all[id].abilityRange[0] : all[id].ability)));
});

test('speed: 500 list rows in well under a frame', () => {
  // Arrange
  const { W } = world();
  const ids = Object.keys(W.players).slice(0, 500);
  starsMany(W, ids); // warm the weekly caches
  // Act
  const t = performance.now(); for (let i = 0; i < 10; i++) starsMany(W, ids); const ms = (performance.now() - t) / 10;
  // Assert
  assert.ok(ms < 16, `starsMany(500) took ${ms.toFixed(1)} ms`);
  assert.ok(starsFor(W, ids[0]).ability >= 0.5);
});

test('league spread: flatter leagues get a tighter scale, so every squad\'s best player reads 4–5★', async () => {
  const { scaleFor } = await import('../src/career/stars.js');
  // Arrange
  const { W } = world();
  const clubs = Object.values(W.clubs).filter((c) => c.squad && c.squad.length >= 18);
  // Act
  const best = clubs.map((c) => { const s = starsMany(W, c.squad, c.id); return Math.max(...c.squad.map((id) => s[id].ability)); });
  const fives = clubs.map((c) => { const s = starsMany(W, c.squad, c.id); return c.squad.filter((id) => s[id].ability === 5).length; });
  // Assert: the best player is clearly good everywhere, and no squad is full of 5★ players
  assert.ok(best.every((b) => b >= 4), 'best per club ' + best.join(','));
  assert.ok(fives.every((n) => n <= 3), '5★ per club ' + fives.join(','));
  // the factor follows the league's spread of best-XI levels (smaller spread → larger factor), within its bounds
  const byComp = {}; for (const c of clubs) byComp[c.compId] = scaleFor(W, c.id);
  for (const f of Object.values(byComp)) assert.ok(f >= 0.85 && f <= 1.5);
  // and the anchor stays put: a player exactly at the reference level is 3★ for any factor
  assert.equal(rawStars(150, 150, 0.85), 3); assert.equal(rawStars(150, 150, 1.5), 3);
});

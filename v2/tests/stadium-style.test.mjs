// Stadium builder, pure parts: national style profiles, the bowl plan from capacity, the bowl path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stadiumStyleFor, bowlPlan, bowlPath } from '../src/render3d/stadium.js';

test('stadium style: each country family has its own look, deterministic per club', () => {
  const fam = (c) => stadiumStyleFor(c, { id: 7 }).family;
  assert.equal(fam('EN'), 'english'); assert.equal(fam('DE'), 'german'); assert.equal(fam('BR'), 'latin'); assert.equal(fam('NO'), 'nordic');
  assert.equal(fam('JP'), 'asian'); assert.equal(fam('RU'), 'eastern'); assert.equal(fam('TR'), 'turkish'); assert.equal(fam('AU'), 'oval');
  assert.deepEqual(stadiumStyleFor('IT', { id: 3 }), stadiumStyleFor('IT', { id: 3 }), 'same club, same stadium');
  assert.equal(stadiumStyleFor('NO', { id: 1 }).weather, 'snow'); assert.equal(stadiumStyleFor('BR', { id: 1 }).terrace, 'all');
  assert.equal(stadiumStyleFor('EN', { id: 1 }).arch, 'boxy');
  // a country object (W.countries entry) uses its naming culture; an unknown one still gets a valid style
  assert.equal(stadiumStyleFor({ code: 'XX', cult: 'fi' }, {}).family, 'nordic');
  assert.equal(stadiumStyleFor({ code: 'QQ', climate: 'arid desert' }, {}).family, 'desert');
  const u = stadiumStyleFor('ZZ', { id: 2 }); assert.ok(u.family && u.geo && u.sky && u.sky.n.length === 4);
  // the designer's choice wins over the national default
  assert.equal(stadiumStyleFor('EN', { id: 1, stadium: { kind: 'athletics' } }).arch, 'track');
  // across a league, clubs of one country differ in details
  const set = new Set(Array.from({ length: 20 }, (_, i) => JSON.stringify(stadiumStyleFor('IT', { id: i })))); assert.ok(set.size > 5);
});

test('bowl plan: tiers and roof by capacity, steeper styles rise faster', () => {
  assert.equal(bowlPlan(6000).tiers.length, 1); assert.equal(bowlPlan(25000).tiers.length, 2); assert.equal(bowlPlan(60000).tiers.length, 3);
  assert.equal(bowlPlan(6000).roof, 'none'); assert.equal(bowlPlan(50000).roof, 'full');
  assert.ok(bowlPlan(25000, { steep: 1.25 }).top > bowlPlan(25000).top);
  for (const cap of [5000, 25000, 70000]) { const p = bowlPlan(cap); assert.ok(p.est > cap * 0.75 && p.est < cap * 1.6, `${cap}: ${p.est}`); }
});

test('bowl path: eight pieces around the pitch, never on it', () => {
  for (const c of ['EN', 'RU', 'TR']) { const g = stadiumStyleFor(c, { id: 1 }).geo; const S = bowlPath(g);
    assert.equal(S.length, 8); assert.ok(g.x0 < -5 && g.x1 > 110 && g.z0 < -5 && g.z1 > 73, c);
    for (const s of S) assert.ok(s.iv.length > 0 && s.iv.every((I) => I.u1 > I.u0)); }
});

// Save growth over seasons: the season rollover archives old fixtures (season/fixtures.js archiveOldSeasons).
// Checks what the archive keeps and that old (full-result) and archived saves both round-trip through the codec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveOldSeasons } from '../src/season/fixtures.js';
import { packSave, unpackSave } from '../src/core/store.js';

const fx = (id, season, home, away, result, extra = {}) => ({ id, compId: 1, season, stage: 0, round: 1, rname: '1. hafta', date: `${season}-09-0${(id % 9) + 1}`, home, away, neutral: false, leg: 0, tieId: null, att: 20000, result, ...extra });
const full = () => ({ hg: 2, ag: 1, et: false, pens: null, ev: [{ t: 'g', m: 10, side: 'h', p: 1 }, { t: 'yc', m: 20, side: 'a', p: 2 }, { t: 'pen', m: 50, side: 'h', p: 3 }, { t: 'og', m: 70, side: 'a', p: 4 }], stats: { h: { poss: 50 }, a: { poss: 50 } }, motm: 1, src: 'fast', ratings: { 1: 70 } });

test('archiveOldSeasons: last season compact, older seasons gone, the user, records and finals untouched', async () => {
  const W = { season: 2028, fixtures: {}, history: { records: { 'bigWin:EN': { fixtureId: 6 } } }, ext: {} };
  const add = (f) => { W.fixtures[f.id] = f; };
  add(fx(1, 2027, 10, 11, full()));                     // AI, last season → compact
  add(fx(2, 2027, 7, 11, full()));                      // the user's club → kept as is
  add(fx(3, 2026, 10, 11, full()));                     // AI, two seasons back → removed
  add(fx(4, 2026, 5, 10, full()));                      // a club the user managed before → kept
  add(fx(5, 2028, 10, 11, null));                       // this season → untouched
  add(fx(6, 2026, 12, 13, full()));                     // named in a record → kept
  add(fx(7, 2027, 12, 13, full(), { neutral: true, rname: 'Final' }));  // a final → compact but kept
  add(fx(8, 2026, 12, 13, full(), { neutral: true, rname: 'Final' }));  // an old final → compact, kept
  const r = archiveOldSeasons(W, new Set([7, 5]));
  assert.deepEqual(r, { compacted: 3, removed: 1 });
  assert.equal(W.fixtures[3], undefined);
  const c = W.fixtures[1].result;
  assert.deepEqual(c, { hg: 2, ag: 1, et: false, pens: null, ev: [{ t: 'g', m: 10, side: 'h', p: 1 }, { t: 'pen', m: 50, side: 'h', p: 3 }, { t: 'og', m: 70, side: 'a', p: 4 }], motm: 1, src: 'fast', slim: 2 });
  assert.equal(W.fixtures[1].att, undefined);
  for (const id of [2, 4, 6]) assert.ok(W.fixtures[id].result.ratings && W.fixtures[id].result.stats, `fixture ${id} kept whole`);
  assert.equal(W.fixtures[5].result, null);
  assert.equal(W.fixtures[7].result.slim, 2); assert.equal(W.fixtures[8].result.slim, 2);
  assert.equal(W.ext.fxv, 1, 'date index rebuild flagged');
  // idempotent
  assert.deepEqual(archiveOldSeasons(W, new Set([7, 5])), { compacted: 0, removed: 0 });
  // an old save (full results) and an archived one both round-trip through the codec
  const W0 = { season: 2027, date: '2027-06-20', fixtures: { 1: fx(1, 2026, 10, 11, full()) }, players: {}, people: {}, clubs: {} };
  const back = await unpackSave(await packSave(W0));
  assert.deepEqual(back.fixtures[1].result.ev, full().ev);
  archiveOldSeasons(Object.assign(back, { season: 2027 }), new Set());
  const back2 = await unpackSave(await packSave(back));
  assert.equal(back2.fixtures[1].result.slim, 2);
});

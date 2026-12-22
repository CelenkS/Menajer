// Board ultimatum: the warning mail promises the user six matches to recover, and the board keeps that word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/career/sandbox.js';
import * as board from '../src/career/board.js';

test('after the board\'s warning the user is not sacked inside the promised six matches, and can be after', () => {
  // Arrange: the user's board at rock bottom, warned in its monthly review
  const { W, ctx } = createWorld({ seed: 5, userClubId: 1005, userRep: 55, licence: 'a' });
  const id = W.me.clubId, club = W.clubs[id], b = board.ensure(W, club);
  b.played = 10; b.confidence = 5; b.form = 'MMMMMM';
  board.monthly(W, ctx, {});
  assert.ok(b.ultimatum, 'a warning was given');
  assert.match(W.inbox.at(-1).body, /6 maçta/);
  b.confidence = 0;
  const sure = { ...ctx, rng: () => 0 };
  // Act + Assert: five more matches lost, still in the job
  for (let i = 0; i < 5; i++) { b.played++; assert.equal(board.checkSack(W, sure, id, 'match'), false, `match ${i + 1} of the grace`); }
  assert.equal(W.me.clubId, id);
  b.played++;
  assert.equal(board.checkSack(W, sure, id, 'match'), true, 'after six matches the board may act');
});

test('the season-end board review is filed under the season that just ended (the season review page reads it)', () => {
  // Arrange: the 2026/27 season closes in late May 2027
  const { W, ctx } = createWorld({ seed: 5, userClubId: 1005, userRep: 55, licence: 'a' });
  const id = W.me.clubId, club = W.clubs[id], b = board.ensure(W, club);
  board.setExpectation(W, id);
  b.confidence = 70; W.date = '2027-05-28';
  // Act
  board.seasonReview(W, { ...ctx, rng: () => 0.99 }, { [id]: { pos: 4, n: 18 } });
  // Assert
  assert.equal(b.hist.at(-1).season, 2026);
  assert.equal(b.hist.at(-1).pos, 4);
});

// Board fairness: the table matters. A manager within one place of the target keeps the job mid-season; at season end
// the board only acts on a near miss when other things are bad too. Real underperformance still costs the job.
function tableWith(W, compId, clubId, pos) {
  const ids = W.comps[compId].teams.filter((x) => x !== clubId);
  ids.splice(pos - 1, 0, clubId);
  W.career.lastTable = { [compId]: ids.map((id, i) => ({ id, pos: i + 1, p: 20, pts: 60 - i * 2 })) };
}
function titleFavourite() {
  const { W, ctx } = createWorld({ seed: 5, userClubId: 1005, userRep: 55, licence: 'a' });
  const id = W.me.clubId, club = W.clubs[id], b = board.ensure(W, club);
  const n = W.comps[club.compId].teams.length;
  b.expectation = { k: 'title', pos: 1, rank: 1, n, text: 'Şampiyonluk' };
  b.played = 30; b.confidence = 2; b.form = 'MMMMMG';
  return { W, ctx, id, club, b, n, sure: { ...ctx, rng: () => 0 } };
}

test('mid-season: second place when the title was expected is no reason to warn or sack', () => {
  const { W, ctx, id, club, b, sure } = titleFavourite();
  tableWith(W, club.compId, id, 2);
  board.monthly(W, ctx, { [id]: 2 });
  assert.equal(b.ultimatum, undefined, 'no warning while on course');
  b.confidence = 2;
  assert.equal(board.checkSack(W, sure, id, 'match'), false);
  assert.equal(W.me.clubId, id);
});

test('mid-season: far below the target (6th for a title favourite) can still be sacked', () => {
  const { W, id, club, sure } = titleFavourite();
  tableWith(W, club.compId, id, 6);
  assert.equal(board.checkSack(W, sure, id, 'match'), true);
});

test('mid-season: a relegation-zone place is never protected, even one place from the target', () => {
  const { W, id, club, b, n, sure } = titleFavourite();
  b.expectation = { k: 'avoidRel', pos: n - 3, rank: n, n, text: 'Ligde kalmak' };
  tableWith(W, club.compId, id, n - 2);
  assert.equal(board.checkSack(W, sure, id, 'match'), true);
});

test('season end: runner-up of a title-expecting club with nothing else wrong keeps the job', () => {
  const { W, id, b, n, sure } = titleFavourite();
  W.date = '2027-05-28'; b.ultimatum = { since: '2027-01-01', matches: 6, playedAt: 15 };
  board.seasonReview(W, sure, { [id]: { pos: 2, n } });
  assert.equal(W.me.clubId, id);
  assert.equal(b.ultimatum, null, 'the old warning is lifted');
  // the new season starts with a board that supports the manager, not a worried one
  const pn = board.panel(W, id);
  assert.equal(pn.patienceText, 'Yönetim destekliyor', `confidence ${pn.confidence}`);
  assert.ok(b.confidence > 2, 'a near miss does not sink confidence further');
});

test('season end: a near miss with heavy losses and a second poor season in a row ends it', () => {
  const { W, id, club, b, n, sure } = titleFavourite();
  W.date = '2027-05-28';
  b.hist.push({ season: 2025, pos: 5, exp: 'title', conf: 10 });
  const f = club.finance; f.balance = -0.4 * f.model.revenue;
  board.seasonReview(W, sure, { [id]: { pos: 2, n } });
  assert.equal(W.me.clubId, null);
});

test('season end: finishing far below the target still gets the sack', () => {
  const { W, id, n, sure } = titleFavourite();
  W.date = '2027-05-28';
  board.seasonReview(W, sure, { [id]: { pos: 8, n } });
  assert.equal(W.me.clubId, null);
});

test('no sacking in the last two league rounds, unless the club sits in the drop zone', () => {
  const { W, id, club, b, n, sure } = titleFavourite();
  const total = (n - 1) * 2;
  tableWith(W, club.compId, id, 6);
  for (const r of W.career.lastTable[club.compId]) r.p = total - 2;
  assert.equal(board.checkSack(W, sure, id, 'match'), false, 'two rounds left: the board waits for the season review');
  b.expectation = { k: 'avoidRel', pos: n - 3, rank: n, n, text: 'Ligde kalmak' };
  tableWith(W, club.compId, id, n - 1);
  for (const r of W.career.lastTable[club.compId]) r.p = total - 2;
  assert.equal(board.checkSack(W, sure, id, 'match'), true, 'relegation looming: the board can still act');
});

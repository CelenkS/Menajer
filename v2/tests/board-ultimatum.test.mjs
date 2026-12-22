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

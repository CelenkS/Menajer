// Day-by-day Devam (src/ui/advance-run.js + game.continue({wake})): one press is one day, "Şu güne git" stops on the
// date or earlier on a stopping message, "Maça git" stops on match day, "Sonraki olaya kadar" stops on a key date.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runAdvance } from '../src/ui/advance-run.js';
import { newCareer } from '../src/game/game.js';
import { openStore } from '../src/core/store.js';
import { loadData } from '../src/world/data.js';

const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/** A fake world: step() moves one day; `stops` maps a date (reached) to the StopInfo the game would return there. */
function fakeWorld(start, stops = {}) {
  const w = { date: start, steps: 0 };
  w.io = {
    date: () => w.date,
    step: () => { w.steps++; w.date = add(w.date, 1); return stops[w.date] ? { ...stops[w.date], days: 1, date: w.date } : { stop: 'day', days: 1, date: w.date }; },
    wait: () => Promise.resolve(),
  };
  return w;
}

test('one-day mode moves exactly one day and stops on the next day', async () => {
  // Arrange
  const w = fakeWorld('2026-08-03');
  // Act
  const r = await runAdvance({ mode: 'day', pace: 0 }, w.io);
  // Assert
  assert.equal(w.date, '2026-08-04');
  assert.equal(w.steps, 1);
  assert.equal(r.reason, 'target');
  assert.equal(r.advDays, 1);
});

test('go-to-date stops on the chosen date when nothing interrupts', async () => {
  // Arrange
  const w = fakeWorld('2026-08-03');
  // Act
  const r = await runAdvance({ mode: 'date', until: '2026-08-12', pace: 0 }, w.io);
  // Assert
  assert.equal(w.date, '2026-08-12');
  assert.equal(r.reason, 'target');
  assert.equal(r.advDays, 9);
});

test('go-to-date stops earlier on a stopping message, a match day or a UI interrupt', async () => {
  // Arrange: a contract talk mail on the 6th, a match on the 9th
  const w = fakeWorld('2026-08-03', { '2026-08-06': { stop: 'mail', mail: { id: 7, subject: 'Sözleşme görüşmesi' } }, '2026-08-09': { stop: 'match', fixture: { id: 1 } } });
  // Act
  const r1 = await runAdvance({ mode: 'date', until: '2026-08-20', pace: 0 }, w.io);
  const r2 = await runAdvance({ mode: 'date', until: '2026-08-20', pace: 0 }, w.io);
  const w3 = fakeWorld('2026-08-03');
  const r3 = await runAdvance({ mode: 'date', until: '2026-08-20', pace: 0 }, { ...w3.io, interrupt: () => w3.date === '2026-08-05' });
  // Assert
  assert.equal(r1.stop, 'mail'); assert.equal(r1.reason, 'stop'); assert.equal(w.date < '2026-08-20', true);
  assert.equal(r2.stop, 'match'); assert.equal(r2.reason, 'stop');
  assert.equal(r3.reason, 'interrupt'); assert.equal(w3.date, '2026-08-05');
});

test('go-to-date to today or a past date does not move', async () => {
  // Arrange
  const w = fakeWorld('2026-08-03');
  // Act
  const r = await runAdvance({ mode: 'date', until: '2026-08-03', pace: 0 }, w.io);
  // Assert
  assert.equal(w.steps, 0); assert.equal(r.advDays, 0);
});

test('next-event mode stops on the first key date; cancel stops after the current day', async () => {
  // Arrange
  const w = fakeWorld('2026-08-03');
  const ctl = { mode: 'event', pace: 0 };
  // Act
  const r = await runAdvance(ctl, { ...w.io, keyDay: (d) => d === '2026-08-07' });
  const ctl2 = { mode: 'match', pace: 0 };
  const r2 = await runAdvance(ctl2, { ...w.io, onDay: () => { ctl2.cancel = true; } });
  // Assert
  assert.equal(w.date, '2026-08-08');
  assert.equal(r.reason, 'target');
  assert.equal(r2.reason, 'cancel'); assert.equal(r2.advDays, 1);
});

test('the pace waits between days, minus the time the day took', async () => {
  // Arrange
  const w = fakeWorld('2026-08-03'); const waits = []; let t = 0;
  // Act
  await runAdvance({ mode: 'date', until: '2026-08-06', pace: 500 }, { ...w.io, now: () => (t += 100), wait: (ms) => { waits.push(ms); return Promise.resolve(); } });
  // Assert: two waits between three days, none after the last
  assert.equal(waits.length, 2);
  for (const ms of waits) assert.ok(ms > 300 && ms <= 500, String(ms));
});

test('real career: one day, go to a date, go to match', { timeout: 300000 }, async () => {
  // Arrange: a new career, onboarding done
  const data = await loadData();
  const store = await openStore({ backend: 'memory' });
  const game = await newCareer({ mode: 'real', seed: 7, clubName: 'Galatasaray', manager: { name: 'Test Hoca', nat: 'TR' }, store, slot: 'a1', data });
  const W = game.W; W.ui.onboarding.done = true;
  const io = { date: () => W.date, step: () => game.continueAsync({ maxDays: 1, wake: true }), wait: () => Promise.resolve() };
  const clear = (r) => { if (r.mail) r.mail.read = true; if (r.stop === 'match') game.quickMatch(r.fixture.id); };

  // Act + Assert 1: one day moves exactly one day and opens it (its morning mail is in), or stops on the same day
  let oneDay = null;
  for (let i = 0; i < 20 && !oneDay; i++) {
    const d0 = W.date;
    const r = await runAdvance({ mode: 'day', pace: 0 }, io);
    if (r.stop === 'day') oneDay = { d0, r };
    else clear(r);
  }
  assert.ok(oneDay, 'a plain day happened');
  assert.equal(W.date, add(oneDay.d0, 1));
  assert.equal(W.ext.game.morningOf, W.date, 'the new day is already open');

  // Act + Assert 2: go to a date 10 days ahead stops on it, or earlier on a stop that the game reported
  const target = add(W.date, 10);
  for (let i = 0; i < 30 && W.date < target; i++) {
    const r = await runAdvance({ mode: 'date', until: target, pace: 0 }, io);
    assert.ok(W.date <= target);
    if (r.reason === 'target') { assert.equal(W.date, target); break; }
    assert.equal(r.reason, 'stop'); assert.notEqual(r.stop, 'day'); clear(r);
  }
  assert.equal(W.date, target);

  // Act + Assert 3: go to match stops on the next match day with the fixture
  const next = Object.values(W.fixtures).filter((f) => !f.result && (f.home === W.me.clubId || f.away === W.me.clubId)).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  let r = null;
  for (let i = 0; i < 30; i++) {
    r = await runAdvance({ mode: 'match', pace: 0 }, io);
    if (r.stop === 'match') break;
    clear(r);
  }
  assert.equal(r.stop, 'match');
  assert.equal(r.fixture.id, next.id);
  assert.equal(W.date, next.date);
});

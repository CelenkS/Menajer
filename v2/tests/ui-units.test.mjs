// UI unit tests (T5): pure helpers that the screens rely on. No DOM needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fmt, styleOf, expText, teamMood, ageOf, addDays } from '../src/ui/ds/football.js';
import { catalogue, SESSIONS, weekRisk } from '../src/ui/screens/training-data.js';

test('dates format in Turkish', () => {
  assert.equal(fmt.dm('2026-08-15'), '15 Ağu');
  assert.equal(fmt.long('2026-08-15'), '15 Ağustos 2026');
  assert.equal(fmt.rel('2026-08-15', '2026-08-15'), 'Bugün');
  assert.equal(fmt.rel('2026-08-15', '2026-08-16'), 'Yarın');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(ageOf('1986-04-12', '2026-07-01'), 40);
});

test('styleOf accepts the mock string and the game object, and translates keys', () => {
  assert.equal(styleOf({ style: 'Kontra atak' }), 'Kontra atak');
  assert.equal(styleOf({ style: { philosophy: 'counter' } }), 'Kontra atak');
  assert.equal(styleOf({ style: 'gegenpress' }), 'Yüksek pres');
  assert.equal(styleOf({}), '');
  assert.equal(styleOf(null), '');
});

test('expText never returns an object', () => {
  assert.equal(expText('Şampiyonluk'), 'Şampiyonluk');
  assert.equal(expText({ text: 'Avrupa kupası', league: 4 }), 'Avrupa kupası');
  assert.equal(expText({ league: 6 }), '6. sıra ve üstü');
  assert.equal(typeof expText(undefined), 'string');
});

test('teamMood uses club values when present and derives them otherwise', () => {
  assert.deepEqual(teamMood({ morale: 70, harmony: 55 }, [], 2026), { morale: 70, harmony: 55 });
  const sq = [{ morale: 80 }, { morale: 60 }, { morale: 40 }];
  const m = teamMood({}, sq, 2026);
  assert.equal(m.morale, 60);
  assert.ok(Number.isFinite(m.harmony) && m.harmony >= 0 && m.harmony <= 100);
  assert.ok(m.harmony < m.morale, 'an unhappy player lowers harmony');
});

test('training catalogue normalises the game sessions and keeps the match entry', () => {
  assert.equal(catalogue(null), SESSIONS);
  const c = catalogue({ sessions: { press: { n: 'Pres', load: 3, areas: { tactical: 1 }, fx: 'pres; uyum', cost: 'yorgunluk' }, rest: { n: 'Toparlanma', load: 0, recover: true } } });
  assert.equal(c.press.n, 'Pres');
  assert.deepEqual(c.press.fx, ['Pres', 'Uyum']);
  assert.equal(c.rest.cat, 'rec');
  assert.ok(c.match);
});

test('week risk is higher at high intensity than at low intensity', () => {
  // Arrange: a heavy week with two loaded sessions every day.
  const keys = Object.keys(SESSIONS).filter((k) => k !== 'match').sort((a, b) => (SESSIONS[b].load || 0) - (SESSIONS[a].load || 0));
  const week = Array.from({ length: 7 }, () => [keys[0], keys[1], keys[2]]);
  // Act
  const lo = weekRisk(week, 'low'), hi = weekRisk(week, 'high');
  // Assert
  assert.ok(hi.p > lo.p, `high ${hi.p} should exceed low ${lo.p}`);
  assert.ok(hi.p <= 0.95);
});

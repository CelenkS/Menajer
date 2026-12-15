// T1 core: rng determinism, ids, calendar, text helpers, store save/load roundtrip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rngFrom, stream, seedFor } from '../src/core/rng.js';
import { nextId } from '../src/core/ids.js';
import { buildCalendar, weekday, addDays, windowState } from '../src/core/time.js';
import { ek, para } from '../src/core/text.js';
import { openStore, encodeWorld, decodeWorld } from '../src/core/store.js';
import { createWorld, createPlayer } from '../src/world/schema.js';

test('rng is deterministic and streams are independent', () => {
  const a = rngFrom(42), b = rngFrom(42);
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
  const W = { seed: 7, rng: {} };
  const s1 = stream(W, 'x'), s2 = stream(W, 'y');
  assert.notEqual(s1.next(), s2.next());
  assert.equal(seedFor(W, 'a', 1), seedFor(W, 'a', 1));
});

test('ids are unique and shared with W.nextId (T4)', () => {
  const W = { seq: 10 };
  const a = nextId(W); W.nextId++; const b = nextId(W);
  assert.equal(a, 10); assert.equal(b, 12); assert.equal(W.seq, 13); assert.equal(W.nextId, 13);
});

test('calendar: weekends, breaks, windows', () => {
  const cal = buildCalendar(2026, { TR: { windows: { summer: ['07-01', '09-12'], winter: ['01-12', '02-09'] }, winterBreak: { start: '12-23', end: '01-15' }, youthIntake: '04-20' } });
  assert.equal(weekday(cal.leagueStart), 6);
  assert.equal(weekday(cal.leagueEnd), 0);
  assert.equal(cal.intl.length, 4);
  assert.ok(cal.ASK.lp.length === 8 && cal.AFK.lp.length === 6);
  assert.ok(windowState(cal, 'TR', '2026-09-12').deadline);
  assert.ok(!windowState(cal, 'TR', '2026-10-01').open);
  assert.ok(cal.freeMidweeks.length > 5);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('Turkish suffixes and money', () => {
  assert.equal(ek('Galatasaray', 'ı'), "Galatasaray'ı");
  assert.equal(ek('Fenerbahçe', 'a'), "Fenerbahçe'ye");
  assert.match(para(12500000), /12,5 milyon/);
});

test('store: save → load roundtrip (memory backend) with backups', async () => {
  const W = createWorld({ seed: 1, mode: 'virtual', date: '2026-07-01', season: 2026 });
  W.players[5] = createPlayer({ id: 5, name: 'A' }); W.players[5].at.fin = 12;
  W.seq = 6;
  const X = decodeWorld(encodeWorld(W));
  assert.deepEqual(X.players[5].at, W.players[5].at);
  const st = await openStore({ backend: 'memory' });
  await st.save('slot1', W);
  W.date = '2026-07-08';
  await st.save('slot1', W);
  const L = await st.load('slot1');
  assert.equal(L.date, '2026-07-08');
  assert.deepEqual(L.players[5], W.players[5]);
  const list = await st.list();
  assert.equal(list.length, 1);
  const b = await st.restoreBackup('slot1', 0);
  assert.ok(b);
});

test('save codec: columnar + gzip roundtrip of a full generated world (< 5 MB)', { timeout: 120000 }, async () => {
  const { generateWorld } = await import('../src/world/generate.js');
  const { loadData } = await import('../src/world/data.js');
  const { packSave, unpackSave } = await import('../src/core/store.js');
  const W = await generateWorld({ mode: "real", seed: 3, data: await loadData() });
  // a few float fields like the career layer writes
  const ids = Object.keys(W.players).slice(0, 50);
  for (const id of ids) { const p = W.players[id]; p.morale = 61.23456; p.atx = { fin: 0.123, pas: -0.31 }; p.devHist = [{ m: '2026-08', d: 0.4, coachF: 1.21 }, { m: '2026-09', d: -0.2 }]; }
  const rec = await packSave(W);
  assert.ok(rec.size < 5e6, `save ${(rec.size / 1e6).toFixed(2)} MB`);
  const L = await unpackSave(rec);
  const X = JSON.parse(JSON.stringify(W));
  let bad = 0;
  const cmp = (a, b) => {
    if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 0.0101) bad++; return; }
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { if (a !== b) bad++; return; }
    if (Array.isArray(a) !== Array.isArray(b)) { bad++; return; }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) cmp(a[k], b[k]);
  };
  cmp(L, X);
  assert.equal(bad, 0);
  assert.deepEqual(L.players[ids[0]].devHist, [{ m: '2026-08', d: 0.4, coachF: 1.21 }, { m: '2026-09', d: -0.2 }]);
  assert.equal(L.players[ids[0]].morale, 61.235);
});

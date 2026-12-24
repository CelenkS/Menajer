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

test('match viz block parses compact arrays and the full engine report shape', async () => {
  const { vizOf } = await import('../src/ui/ds/pitchviz.js');
  assert.equal(vizOf({ events: {} }), null);
  const heat = new Array(96).fill(1);
  const v = vizOf({ events: { viz: { v: 1, shots: [[0, 12, 95, 30, 0.31, 'g', 7], [1, 40, 80, 20, 0.05, 'b', 9]], heat: [heat, heat], avg: [[[7, 60, 34]], [[9, 40, 30]]], links: [[[7, 8, 5]], []] } } });
  assert.equal(v.shots.length, 2); assert.deepEqual(v.shots[0], { side: 0, min: 12, x: 95, y: 30, xg: 0.31, o: 'g', by: 7 });
  assert.equal(v.heat.length, 2); assert.deepEqual(v.avg[0][0], { id: 7, x: 60, y: 34 }); assert.deepEqual(v.links[0][0], { a: 7, b: 8, n: 5 });
  const r = vizOf({ events: { viz: { shots: [{ side: 1, min: 3, x: 90, y: 40, xg: 0.1, outcome: 'saved', by: 4 }, { side: 0, x: null, y: 1 }], links: [{ '1>2': 3 }, {}] } } });
  assert.equal(r.shots.length, 1); assert.equal(r.shots[0].o, 's'); assert.deepEqual(r.links[0][0], { a: 1, b: 2, n: 3 });
});

// ---------- round 8: Diziliş ve roller v2 (src/ui/screens/ipoop.js) ----------
test('lane fix: the suggested single role change clears the conflict and adds none', async () => {
  // Arrange: "Önde pres" with the left back overlapping behind a touchline winger (K1) and no right winger width (K2)
  const R2 = await import('../src/match/roles2.js'); const { normTactics } = await import('../src/match/tactics.js');
  const ip = await import('../src/ui/screens/ipoop.js');
  const ps = R2.presetSlots('onde-pres');
  const set = { DL: 'i_ofb', AMR: 'i_if', DR: 'i_sfb' };
  const n = normTactics({ formation: ps.formation, ipFormation: ps.ipFormation, ipMap: `${ps.formation}>${ps.ipFormation || ps.formation}`, slots: ps.slots.map((s) => (set[s.slot] ? { ...s, ip: set[s.slot], mig: undefined } : s)) });
  const before = R2.laneStatic(n);
  assert.ok(before.conflicts.length > 0, 'the setup has a lane conflict');
  for (const c of before.conflicts) {
    // Act
    const f = ip.fixFor(n, c);
    if (!f || f.focus) continue;
    const after = R2.laneStatic({ ...n, slots: n.slots.map((x, j) => (j === f.i ? { ...x, ip: f.role } : x)) });
    // Assert
    assert.ok(!after.conflicts.some((x) => x.id === c.id && x.side === c.side), `${c.id} is cleared`);
    assert.ok(after.conflicts.length < before.conflicts.length, 'no new conflict replaces it');
    assert.ok(R2.ipRoleOk(f.role, ip.defsOf(n).ipOf[f.i], ip.defsOf(n).ip), 'the role is valid for the slot');
  }
});

test('transitions are the IP→OOP runs, longest first, keeper excluded', async () => {
  // Arrange
  const R2 = await import('../src/match/roles2.js'); const { normTactics } = await import('../src/match/tactics.js');
  const ip = await import('../src/ui/screens/ipoop.js');
  const ps = R2.presetSlots('pozisyon');
  const n = normTactics({ formation: ps.formation, ipFormation: ps.ipFormation, ipMap: `${ps.formation}>${ps.ipFormation}`, slots: ps.slots });
  // Act
  const tr = ip.transitions(n);
  // Assert
  assert.ok(tr.length > 0 && tr.length <= 10);
  for (let i = 1; i < tr.length; i++) assert.ok(tr[i - 1].m >= tr[i].m);
  assert.ok(tr.every((x) => ip.defsOf(n).oop[x.i].g !== 'GK'));
});

test('per-player role familiarity has four words', async () => {
  // Arrange
  const { roleFamWord } = await import('../src/ui/screens/familiarity.js');
  // Act / Assert
  assert.deepEqual([10, 39, 40, 64, 65, 84, 85, 100].map(roleFamWord), ['Yeni', 'Yeni', 'Öğreniyor', 'Öğreniyor', 'Alışık', 'Alışık', 'Ustalaştı', 'Ustalaştı']);
});

test('kx table: multi-column sort keeps missing values last and ties stable', async () => {
  const { sortRows, nextSort, toggleCol, loadCols, saveCols, resetCols } = await import('../src/ui/ds/kxsort.js');
  const cols = [{ k: 'a', sort: (r) => r.a }, { k: 'b', sort: (r) => r.b }, { k: 'n', sort: (r) => r.n }, { k: 'x', sticky: true }];
  const rows = [{ id: 1, a: 2, b: 1, n: 'Çağrı' }, { id: 2, a: 1, b: 5, n: 'Ali' }, { id: 3, a: 2, b: 3, n: 'Zeki' }, { id: 4, a: null, b: 9, n: 'Can' }];
  assert.deepEqual(sortRows(rows, cols, [{ k: 'a', dir: -1 }, { k: 'b', dir: -1 }]).map((r) => r.id), [3, 1, 2, 4]);
  assert.deepEqual(sortRows(rows, cols, [{ k: 'a', dir: 1 }]).map((r) => r.id), [2, 1, 3, 4]);
  assert.deepEqual(sortRows(rows, cols, [{ k: 'n', dir: 1 }]).map((r) => r.n), ['Ali', 'Can', 'Çağrı', 'Zeki']);
  // header clicks: plain replaces, again flips, shift adds (max three), shift on a key flips it
  assert.deepEqual(nextSort([], 'a', { num: true }), [{ k: 'a', dir: -1 }]);
  assert.deepEqual(nextSort([{ k: 'a', dir: -1 }], 'a'), [{ k: 'a', dir: 1 }]);
  assert.deepEqual(nextSort([{ k: 'a', dir: -1 }], 'b', { shift: true }), [{ k: 'a', dir: -1 }, { k: 'b', dir: 1 }]);
  assert.deepEqual(nextSort([{ k: 'a', dir: -1 }, { k: 'b', dir: 1 }], 'b', { shift: true }), [{ k: 'a', dir: -1 }, { k: 'b', dir: -1 }]);
  assert.equal(nextSort([{ k: 'a', dir: 1 }, { k: 'b', dir: 1 }, { k: 'n', dir: 1 }], 'x', { shift: true }).length, 3);
  assert.deepEqual(nextSort([{ k: 'a', dir: 1 }, { k: 'b', dir: 1 }], 'b'), [{ k: 'b', dir: 1 }]);
  // column sets: on goes back to catalogue order, sticky cannot go off, saved sets drop unknown keys
  assert.deepEqual(toggleCol(['a', 'n'], 'b', true, cols), ['a', 'b', 'n']);
  assert.deepEqual(toggleCol(['a', 'x'], 'x', false, cols), ['a', 'x']);
  assert.deepEqual(toggleCol(['a', 'b'], 'a', false, cols), ['b']);
  const mem = new Map(); const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.deepEqual(loadCols(store, 't', ['a'], cols), ['a']);
  saveCols(store, 't', ['b', 'gone']); assert.deepEqual(loadCols(store, 't', ['a'], cols), ['b']);
  resetCols(store, 't'); assert.deepEqual(loadCols(store, 't', ['a'], cols), ['a']);
});

test('Turkish suffixes after names and numbers follow how the word is said (one helper: ek, and {x:ın} in tl)', async () => {
  await import('../src/text/script-tr.js');
  const { ek, tl } = await import('../src/i18n/i18n.js');
  // English names with a silent final e or a final y, French names with a silent e
  assert.equal(ek('Rory Price', 'ın'), "Rory Price'ın");
  assert.equal(ek('Rory', 'ın'), "Rory'nin");
  assert.equal(ek('Luke Clarke', 'a'), "Luke Clarke'a");
  assert.equal(ek('Pierre', 'ı'), "Pierre'i");
  // Turkish and other names keep the written sound
  assert.equal(ek('Emre', 'ın'), "Emre'nin");
  assert.equal(ek('Göztepe', 'da'), "Göztepe'de");
  assert.equal(ek('Koray', 'ın'), "Koray'ın");
  // numbers, minutes and percentages
  assert.equal(ek(3, 'a'), "3'e");
  assert.equal(ek(45, 'da'), "45'te");
  assert.equal(ek('%40', 'sı'), "%40'ı");
  assert.equal(ek('%50', 'sı'), "%50'si");
  assert.equal(tl('{p:ın} sözleşmesi bitiyor', "{p}'s contract is running out", { p: 'Rory Price' }), "Rory Price'ın sözleşmesi bitiyor");
  assert.equal(tl('Sezon {d:da} başlıyor', 'Season starts {d}', { d: '8 Ağustos' }), "Sezon 8 Ağustos'ta başlıyor");
});

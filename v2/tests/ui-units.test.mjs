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

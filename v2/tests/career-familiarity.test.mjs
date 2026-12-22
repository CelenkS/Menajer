// T4: tactical familiarity per area (team + player, IP/OOP roles), training limits and training progress history.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDays } from '../src/career/sandbox.js';
import { normTactics, defaultTactics, pickXI } from '../src/match/tactics.js';
import * as fam from '../src/career/familiarity.js';
import * as training from '../src/career/training.js';
import { staffOf } from '../src/career/staff.js';
import { sel } from '../src/career/api.js';

const CID = 1005;
const world = (seed = 7, q = 10) => {
  const w = createWorld({ seed, userClubId: CID });
  if (q != null) for (const st of staffOf(w.W, CID)) if (st.role === 'assistant' || st.role === 'setpiece') for (const k in st.sat) st.sat[k] = q;
  return w;
};
const setTactics = (W, o) => {
  const c = W.clubs[CID]; const t = normTactics({ ...defaultTactics(o.formation || '4-2-3-1'), ...o });
  const xi = pickXI(c.squad.map((id) => W.players[id]), t); t.slots.forEach((s, i) => { s.pid = xi[i] && xi[i].id; });
  c.tactics = t; return t;
};
const NEW = { formation: '3-5-2', mentality: 4, press: 3, line: 3, engage: 3, direct: 1, tempo: 3, counter: true, cpress: true, gkDist: 'short', focus: 'centre', setDef: 'zonal',
  marking: 'man', passStyle: 'feet', routines: { corner: 'far', fk: 'direct', throw: 'long' }, width: 1, dwidth: 1, trigger: 3, stepUp: 3, cross: 0, shoot: 2 };
/** Days until a brand-new tactic (mid-career) reaches "İyi" (65) with the given assistant / set-piece coach quality. */
function daysToGood(seed, q) {
  const { W, ctx } = world(seed, q);
  setTactics(W, { formation: '4-2-3-1' }); runDays(W, ctx, 70);
  setTactics(W, NEW); fam.sync(W, CID);
  const start = fam.evaluate(W, CID).overall;
  for (let d = 1; d <= 120; d++) { runDays(W, ctx, 1); if (fam.evaluate(W, CID).overall >= 65) return { d, start }; }
  return { d: 999, start };
}
/** A new career at `cid` with the default 4-2-3-1 (or the previous manager's own setup): overall by day. */
function newCareer(cid, { keepPrevious = false, days = 42, seed = 7 } = {}) {
  const { W, ctx } = createWorld({ seed, userClubId: cid });
  for (const st of staffOf(W, cid)) if (st.role === 'assistant' || st.role === 'setpiece') for (const k in st.sat) st.sat[k] = 10;
  const c = W.clubs[cid];
  const t = keepPrevious ? fam.managerTactics(W, cid, null) : normTactics(defaultTactics('4-2-3-1'));
  const xi = pickXI(c.squad.map((id) => W.players[id]), t); t.slots.forEach((s, i) => { s.pid = xi[i] && xi[i].id; }); c.tactics = t;
  fam.sync(W, cid);
  const curve = [fam.evaluate(W, cid).overall];
  for (let d = 1; d <= days; d++) { runDays(W, ctx, 1); curve.push(fam.evaluate(W, cid).overall); }
  return { W, curve, prev: c.training.fm.prevSetup };
}

test('a new career starts below 40% and reaches 70–82% after six weeks of normal training and matches (average staff)', () => {
  // Arrange: clubs whose previous manager used another formation than the user's default 4-2-3-1
  const clubs = [1000, 1004, 1010, 1012, 1018];
  // Act
  const runs = clubs.map((cid) => newCareer(cid));
  const kept = newCareer(1005, { keepPrevious: true, days: 0 });
  // Assert
  for (const r of runs) {
    assert.notEqual(r.prev.formation, '4-2-3-1');
    assert.ok(r.curve[0] < 40, `day one ${r.curve[0].toFixed(1)}`);
    // pre-season Fridays without a match train tactics instead of an (opponent-less) match prep: slightly faster
    assert.ok(r.curve[42] >= 69 && r.curve[42] <= 82, `six weeks ${r.curve[42].toFixed(1)}`);
    for (let d = 7; d <= 42; d += 7) assert.ok(r.curve[d] > r.curve[d - 7], 'climbs every week');
  }
  assert.ok(kept.curve[0] >= 45 && kept.curve[0] < 65, `keeping the previous setup starts moderate, never İyi (${kept.curve[0].toFixed(1)})`);
});

test('day one is under 40 at every club; a predecessor with the same system leaves a bit more, keeping his exact setup more still', () => {
  // Arrange
  const clubs = [1000, 1002, 1004, 1006, 1008, 1010, 1012, 1014, 1016, 1018, 1020, 1024, 1030];
  // Act
  const runs = clubs.map((cid) => ({ cid, ...newCareer(cid, { days: 0 }) }));
  const same = runs.filter((r) => r.prev.formation === '4-2-3-1'), other = runs.filter((r) => r.prev.formation !== '4-2-3-1');
  const avg = (a) => a.reduce((x, r) => x + r.curve[0], 0) / a.length;
  const kept = newCareer(1002, { keepPrevious: true, days: 0 });
  // Assert
  for (const r of runs) assert.ok(r.curve[0] < 40 && r.curve[0] >= 15, `club ${r.cid} day one ${r.curve[0].toFixed(1)}`);
  assert.ok(same.length >= 1 && other.length >= 5);
  assert.ok(avg(same) > avg(other), `same system ${avg(same).toFixed(1)} > different ${avg(other).toFixed(1)}`);
  assert.ok(kept.curve[0] >= 45 && kept.curve[0] < 65, `exact setup kept ${kept.curve[0].toFixed(1)}`);
  assert.equal(fam.TAKEOVER_MAX, 39);
});

test('a day holds at most 3 sessions: manual schedule is rejected above 3, the auto plan never exceeds 3', () => {
  // Arrange
  const { W, ctx } = world();
  const club = W.clubs[CID];
  const week = training.DEFAULT_WEEK.map((d) => d.slice());
  // Act
  const four = training.setSchedule(club, week.map((d, i) => (i === 0 ? ['tactical', 'tactical', 'setpiece', 'rest'] : d)));
  const three = training.setSchedule(club, week);
  // Assert
  assert.equal(four.ok, false); assert.match(four.msg, /en fazla 3/);
  assert.equal(three.ok, true);
  training.ensure(club).auto = true;
  let max = 0;
  for (let i = 0; i < 120; i++) { for (const cid in W.clubs) max = Math.max(max, training.sessionsToday(W, +cid).length); runDays(W, ctx, 1); }
  assert.ok(max <= 3, `auto plan used ${max} sessions in a day`);
});

test('a full tactic change mid-career drops familiarity hard; it recovers to İyi in 2–8 weeks, faster with better coaches', () => {
  // Arrange / Act
  const avg = [7, 11].map((s) => daysToGood(s, 10));
  const weak = daysToGood(7, 5), good = daysToGood(7, 18);
  // Assert
  for (const r of avg) { assert.ok(r.start < 40, `new tactic starts low (${r.start.toFixed(0)})`); assert.ok(r.d >= 14 && r.d <= 56, `average staff: ${r.d} days`); }
  assert.ok(weak.d > avg[0].d && good.d < avg[0].d, `weak ${weak.d} > avg ${avg[0].d} > good ${good.d}`);
});

test('changing an option drops only its area, bigger jumps drop more, and each setup keeps its own familiarity', () => {
  // Arrange
  const { W, ctx } = world();
  setTactics(W, { press: 2 }); runDays(W, ctx, 60);
  const base = fam.evaluate(W, CID).areas;
  // Act
  const p3 = fam.preview(W, CID, { press: 3 }), p1 = fam.preview(W, CID, { press: 1 }), p13 = fam.evaluate(W, CID, normTactics({ ...W.clubs[CID].tactics, press: 3, trigger: 3, tackle: 3 }));
  const ipOnly = fam.evaluate(W, CID, { ...W.clubs[CID].tactics, ipFormation: '4-3-3' });
  W.clubs[CID].tactics.press = 3; fam.sync(W, CID); runDays(W, ctx, 14);
  W.clubs[CID].tactics.press = 2; fam.sync(W, CID);
  const back = fam.evaluate(W, CID).areas;
  // Assert
  assert.deepEqual(p3.areas.map((a) => a.id), ['press']);
  assert.ok(p3.areas[0].after < p3.areas[0].before - 15, 'Orta → Yüksek pres drops the pressing area');
  assert.equal(p1.areas[0].after, p3.areas[0].after, 'one step either way costs the same');
  assert.ok(p13.areas.press < p3.areas[0].after - 5, 'a bigger jump (press + trigger + tackle) drops more');
  assert.ok(Math.abs(ipOnly.areas.shapeOut - base.shapeOut) < 0.01 && ipOnly.areas.shapeIn < base.shapeIn - 15, 'a new IP shape leaves the OOP shape intact');
  assert.ok(back.press > base.press - 4, `going back to the old setting restores it (${base.press.toFixed(0)} → ${back.press.toFixed(0)})`);
});

test('areas decay slowly without training, never below half their peak', () => {
  // Arrange
  const { W, ctx } = world();
  setTactics(W, {}); runDays(W, ctx, 30);
  const club = W.clubs[CID]; const before = fam.evaluate(W, CID).areas.setpieces;
  // Act: a schedule without set-piece work; matches still give a little
  training.setSchedule(club, training.DEFAULT_WEEK.map(() => ['technical', 'rest', 'rest']));
  for (const fx of Object.values(W.fixtures)) if (fx.home === CID || fx.away === CID) fx.date = '2099-01-01'; // no matches either
  training.matchDates(W); W.fixtures = { ...W.fixtures };
  runDays(W, ctx, 56);
  const after = fam.evaluate(W, CID).areas.setpieces;
  // Assert
  assert.ok(after < before - 3, `unused set pieces decay (${before.toFixed(0)} → ${after.toFixed(0)})`);
  assert.ok(after > before * 0.5, 'slowly');
});

test('player level: new signings understand less; IP and OOP role familiarity start values, learning and decay', () => {
  // Arrange
  const { W, ctx } = world();
  const t = setTactics(W, {}); runDays(W, ctx, 7);
  const fm = W.clubs[CID].training.fm;
  const est = Object.values(fm.p).map((P) => P.k[0]);
  // a new signing from another club
  const other = W.clubs[1040]; const pid = other.squad.find((id) => W.players[id].pos[0] === 'MC');
  other.squad = other.squad.filter((x) => x !== pid); W.clubs[CID].squad.push(pid); W.players[pid].clubId = CID; W.players[pid].con.since = W.date;
  fam.sync(W, CID);
  const p = W.players[pid];
  // Act: role start values
  delete p.roleFam;
  const natural = fam.roleStart(p, 'i_cm', 'MC'), wrong = fam.roleStart(p, 'i_cb', 'DC');
  p.roleFam = { i_cm: 45 }; const similar = fam.roleStart(p, 'i_ap', 'DC'), sameArea = fam.roleStart(p, 'i_box', 'DC');
  p.roleFam = { i_cm: 90 }; const capped = fam.roleStart(p, 'i_ap', 'MC'); delete p.roleFam;
  // Assert
  assert.ok(Math.min(...est) >= 0.7, 'established players start near full understanding');
  assert.ok(avgOf(fm.p[pid].k) < 0.8 && avgOf(fm.p[pid].k) < avgOf(est) - 0.15, 'a new signing understands less');
  assert.ok(natural >= 30 && natural < 40 && fam.roleWord(natural) === 'Yeni', `natural position start ${natural}: a new role is always Yeni`);
  assert.ok(wrong < 20, `wrong position start ${wrong}`);
  assert.ok(Math.abs(similar - 0.8 * 45) < 0.06, `a role of the same family transfers 80% (${similar})`);
  assert.ok(capped < 40, 'but never above Yeni');
  assert.ok(sameArea < similar, 'another family in the same area transfers less');
  assert.deepEqual(fam.slotRoles({ role: 'fb', duty: 'at' }, 'FB'), ['i_ofb', 'o_fbd'], 'legacy role/duty map');
  // learning: put the signing in the XI for 4 weeks
  const slot = t.slots.findIndex((s) => /^MC|^DM/.test(s.slot)); t.slots[slot].pid = pid;
  const [ipR, oopR] = fam.slotRoles(t.slots[slot], 'DM');
  const k0 = avgOf(fm.p[pid].k);
  runDays(W, ctx, 28);
  assert.ok(avgOf(fm.p[pid].k) > k0 + 0.08, 'understanding grows');
  assert.ok(p.roleFam[ipR] > 50 && p.roleFam[oopR] > 50, `roles learnt ${JSON.stringify(p.roleFam)}`);
  // decay: out of the XI for 8 weeks — −0.5 a week, floor at half the peak
  t.slots[slot].pid = null; const v = p.roleFam[ipR];
  runDays(W, ctx, 56);
  assert.ok(p.roleFam[ipR] < v && p.roleFam[ipR] >= v - 4.01 && p.roleFam[ipR] >= 0.5 * p.roleFamPk[ipR]);
});
const avgOf = (a) => a.reduce((s, x) => s + x, 0) / a.length;

test('selectors: familiarity view, engine params, training progress and player history', () => {
  // Arrange
  const { W, ctx } = world();
  setTactics(W, {});
  // Act
  runDays(W, ctx, 120);
  while (new Date(W.date + 'T12:00:00Z').getUTCDay() !== 2) runDays(W, ctx, 1); // the last processed day is a Monday (snapshot day)
  const v = sel.familiarity(W), eng = sel.engineFamiliarity(W, CID), aiEng = sel.engineFamiliarity(W, 1040);
  const tp = sel.trainingProgress(W, '12w'), all = sel.trainingProgress(W, 'all');
  const pid = all.players[0].pid; const pp = sel.playerProgress(W, pid);
  // Assert: view
  assert.equal(v.areas.length, 12); assert.ok(v.players.length === 11 && v.trend.length >= 16);
  assert.ok(['Yetersiz', 'Vasat', 'Yeterli', 'İyi', 'Çok iyi', 'Tam uyum'].includes(v.word));
  for (const a of v.areas) assert.ok(a.v >= 0 && a.v <= 100 && a.trainedBy.length && a.dependsOn.length);
  for (const x of v.players) assert.ok(x.ipRole.startsWith('i_') && x.oopRole.startsWith('o_') && x.fit >= 0 && x.fit <= 100);
  // engine param shape
  for (const k of ['overall', 'shapeIn', 'shapeOut', 'transition']) assert.ok(eng[k] >= 0 && eng[k] <= 1, k);
  assert.equal(Object.keys(eng.areas).length, 12); assert.equal(Object.keys(eng.players).length, 11);
  for (const x of Object.values(eng.players)) assert.ok(x.ip >= 0 && x.ip <= 1 && x.oop >= 0 && x.oop <= 1 && Object.keys(x.areas).length === 12);
  assert.deepEqual(aiEng.players, {}); assert.ok(aiEng.overall > 0.5);
  // progress
  assert.equal(tp.weeks, 12); assert.ok(tp.improvers.length > 0 && tp.team.areas.length === 13);
  assert.deepEqual(tp.team.attrAreas.map((x) => x.id), ['attack', 'technical', 'defence', 'physical', 'mental', 'gk']);
  for (const x of tp.team.attrAreas) assert.ok(x.series.length === 13 && x.series.every((y) => y.v > 0 && y.v <= 20));
  assert.ok(all.players.every((x) => typeof x.ca.d === 'number'));
  assert.equal(pp.weeks.length, pp.ca.length); assert.ok(pp.weeks.length >= 16);
  for (const k in pp.attrs) assert.equal(pp.attrs[k].length, pp.weeks.length);
  const lastAt = Object.fromEntries(Object.entries(pp.attrs).map(([k, a]) => [k, a[a.length - 1]]));
  for (const k in lastAt) assert.equal(lastAt[k], W.players[pid].at[k], `${k} history ends at today's value`);
  // compact in the save
  assert.ok(JSON.stringify(W.career.prog).length < 40000 && JSON.stringify(W.clubs[CID].training.fm).length < 12000);
  // legacy readers still get the two numbers
  const t = W.clubs[CID].training.fam; assert.ok(t.tactical >= 0.3 && t.tactical <= 1 && t.setpiece >= 0.3 && t.setpiece <= 1);
});

test('role familiarity selectors: one player and the XI, in four words', () => {
  // Arrange
  const { W, ctx } = world();
  setTactics(W, { formation: '4-2-3-1' });
  runDays(W, ctx, 3);
  // Act
  const xi = sel.roleFamXI(W);
  const one = sel.roleFam(W, xi[4].pid);
  const p = W.players[xi[4].pid]; p.roleFam[one.ip.id] = 85; p.roleFam[one.oop.id] = 72;
  const after = sel.roleFam(W, xi[4].pid);
  // Assert
  assert.equal(xi.length, 11);
  for (const r of xi) { assert.ok(r.ip && r.oop && r.ip.phase === 'ip' && r.oop.phase === 'oop'); assert.ok(typeof r.ip.name === 'string' && r.ip.name.length > 2); assert.ok(r.fit >= 0 && r.fit <= 100); }
  assert.equal(one.slot, xi[4].slot); assert.equal(one.roles[0].id, one.ip.id);
  assert.equal(after.ip.word, 'Ustalaştı'); assert.equal(after.oop.word, 'Alışık');
  assert.deepEqual([10, 45, 70, 90].map(fam.roleWord), ['Yeni', 'Öğreniyor', 'Alışık', 'Ustalaştı']);
  assert.equal(sel.roleFam(W, -1), null);
  const r = sel.roleFam(W, xi[4].pid, one.ip.id); assert.equal(r.v, 85); assert.equal(r.word, 'Ustalaştı'); assert.equal(r.current, true);
  const other = sel.roleFam(W, xi[4].pid, 'i_tm'); assert.equal(other.current, false); assert.ok(other.v >= 10 && other.v < 40, 'an unplayed role is Yeni');
  assert.deepEqual([39, 40, 64, 65, 84, 85].map(fam.roleWord), ['Yeni', 'Öğreniyor', 'Öğreniyor', 'Alışık', 'Alışık', 'Ustalaştı']);
});

test('words follow the six steps', () => {
  assert.deepEqual([20, 40, 55, 70, 85, 95].map(fam.famWord), ['Yetersiz', 'Vasat', 'Yeterli', 'İyi', 'Çok iyi', 'Tam uyum']);
});

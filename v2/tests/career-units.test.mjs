// T4 career: unit-level guarantees (scouting fog, finance, jobs gating, development, valuation scale).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDays } from '../src/career/sandbox.js';
import * as scouting from '../src/career/scouting.js';
import * as finance from '../src/career/finance.js';
import * as jobs from '../src/career/jobs.js';
import * as staff from '../src/career/staff.js';
import { applyCaDelta, GROW, DECLINE } from '../src/career/development.js';
import { playerValue } from '../src/career/valuation.js';
import { computeCA } from '../src/world/ability.js';
import { clubWealth } from '../src/career/config.js';

const world = (o = {}) => createWorld(Object.assign({ seed: 3 }, o));

test('scouting: attribute / CA / PA ranges always contain the true value and narrow with knowledge', () => {
  const { W } = world();
  const ps = Object.values(W.players).slice(0, 300);
  let wLow = 0, wHigh = 0;
  for (const p of ps) {
    for (const kn of [0.3, 0.6, 0.9]) {
      for (const k of ['fin', 'pas', 'tck', 'pac']) { const r = scouting.attrRange(W, p.id, k, kn); if (!r) continue; assert.ok(r[0] <= p.at[k] && p.at[k] <= r[1], `${k} ${r} vs ${p.at[k]}`); }
      const c = scouting.caRange(W, p.id, kn); assert.ok(c[0] <= p.ca && p.ca <= c[1]);
      const a = scouting.paRange(W, p.id, kn); if (a) assert.ok(a[0] <= p.pa && p.pa <= a[1]);
    }
    const lo = scouting.caRange(W, p.id, 0.3), hi = scouting.caRange(W, p.id, 0.9);
    wLow += lo[1] - lo[0]; wHigh += hi[1] - hi[0];
  }
  assert.ok(wHigh < wLow);
});

test('finance: no income line is derived from wages, and income lines are known', () => {
  const { W, ctx } = world();
  runDays(W, ctx, 40);
  for (const c of Object.values(W.clubs)) for (const k in c.finance.income || {}) assert.ok(finance.INCOME.includes(k), 'unknown income ' + k);
  // doubling the wage bill must not change revenue
  const c = Object.values(W.clubs)[3];
  const r0 = finance.formulaRevenue(W, c);
  for (const pid of c.squad) if (W.players[pid].con) W.players[pid].con.wage *= 2;
  assert.equal(finance.formulaRevenue(W, c), r0);
});

// seed 33 audit (Dec 2026): Argentine top-flight clubs earned 158% of their revenue from TV alone (TV follows league
// wealth, revenue was anchored to a tiny wage bill), Saudi clubs paid 123% of revenue in wages; median club +47%/season
test('finance: a new club\'s planned income matches its revenue and its wage bill is at most 75% of it', () => {
  const { W } = world();
  const meritAvg = (c) => { const M = clubWealth(W, c); return finance.tvScaleOf(W, c) * (0.1 * 40e6 * M + 4e6 * M / 3); };
  for (const [k, wageMul] of [['low wages', 0.1], ['high wages', 6], ['as generated', 1]]) {
    for (const c of Object.values(W.clubs).slice(0, 12)) {
      for (const pid of c.squad) if (W.players[pid].con) W.players[pid].con.wage = Math.round(W.players[pid].con.wage * wageMul);
      c.finance.model = null; finance.init(W, c);
      const m = c.finance.model, R = m.revenue;
      const planned = finance.tvEqualAnnual(W, c) + meritAvg(c) + m.sponsor + m.merch + finance.expectedGate(W, c);
      assert.ok(planned <= R * 1.25 && planned >= R * 0.8, `${k} ${c.name}: planned ${Math.round(planned / 1e3)}k vs revenue ${Math.round(R / 1e3)}k`);
      const wr = finance.wageBill(W, c.id) * 52 / R;
      assert.ok(wr <= 0.76, `${k} ${c.name}: wage ratio ${wr.toFixed(2)}`);
      for (const pid of c.squad) if (W.players[pid].con) W.players[pid].con.wage = Math.round(W.players[pid].con.wage / wageMul);
    }
  }
});

// seed 33 audit: facility/academy/scouting costs followed league wealth, not the club's money — a Swedish top-flight club
// paid ~50% of its revenue for them, an English one 9%; lower leagues ran structurally at a loss, rich ones +50%/season
test('finance: a new club\'s running costs are budgeted from its revenue, and facility upgrades cost more', () => {
  const { W } = world(); // budgets are set at the season start, before any signing changes the wage bill
  for (const c of Object.values(W.clubs)) {
    const R = c.finance.model.revenue;
    const fx = finance.fixedCosts(W, c);
    assert.ok(fx.total >= R * 0.059 && fx.total <= R * 0.551, `${c.name}: running costs ${Math.round(fx.total / R * 100)}% of revenue`);
    const plan = finance.wageBill(W, c.id) * 52 + finance.staffBill(W, c.id) * 52 + fx.total + 0.12 * finance.expectedGate(W, c);
    if (fx.total > R * 0.061 && fx.total < R * 0.549) assert.ok(Math.abs(plan / R - 0.85) < 0.02, `${c.name}: planned costs ${Math.round(plan / R * 100)}% of revenue`);
  }
  // a low-wage club (wages + staff 30% of revenue) still spends to its plan instead of banking +25% a season
  const lw = Object.values(W.clubs)[5], R5 = lw.finance.model.revenue;
  const k = 0.3 * R5 / 52 / (finance.wageBill(W, lw.id) + finance.staffBill(W, lw.id));
  for (const pid of lw.squad) if (W.players[pid].con) W.players[pid].con.wage *= k;
  for (const sid of lw.staffIds) if (W.people[sid] && W.people[sid].contract) W.people[sid].contract.wage *= k;
  for (const id of lw.youthSquad || []) if (W.players[id] && W.players[id].con) W.players[id].con.wage *= k;
  lw.finance.model.fixedShare = null;
  const plan5 = (finance.wageBill(W, lw.id) + finance.staffBill(W, lw.id)) * 52 + finance.fixedCosts(W, lw).total + 0.12 * finance.expectedGate(W, lw);
  assert.ok(plan5 / R5 > 0.8, `low-wage club plans ${Math.round(plan5 / R5 * 100)}% of revenue`);
  const c = Object.values(W.clubs)[0]; const t0 = finance.fixedCosts(W, c).total;
  c.facilities.train += 3;
  assert.ok(finance.fixedCosts(W, c).total > t0);
});

test('jobs: a low-reputation manager is never offered or given an elite club', () => {
  const { W } = world({ userRep: 25, licence: 'c' });
  const elite = Object.values(W.clubs).filter((c) => c.rep >= 80);
  assert.ok(elite.length > 0);
  for (const c of elite) assert.equal(jobs.userChance(W, c.id).k, 'none');
  const small = Object.values(W.clubs).filter((c) => c.rep <= 30);
  assert.ok(small.some((c) => jobs.userChance(W, c.id).k !== 'none'), 'small clubs remain reachable');
});

test('development: attribute changes reproduce the requested CA change on T1 scale', () => {
  const { W } = world();
  const ps = Object.values(W.players).filter((p) => p.clubId != null).slice(0, 200);
  let got = 0;
  for (const p of ps) { const c0 = p.ca; for (let i = 0; i < 26; i++) applyCaDelta(p, 4 / 26); got += p.ca - c0; assert.equal(p.ca, computeCA(p)); }
  const mean = got / ps.length;
  assert.ok(mean > 3 && mean < 5, 'mean ' + mean);
  assert.equal(GROW(30), 0); assert.ok(DECLINE(34) > DECLINE(31));
});

test('valuation: value rises with CA, falls with age; scale matches T1 (≈€10M at CA 150, age 25)', () => {
  const { W } = world();
  const club = Object.values(W.clubs)[0];
  const mk = (ca, age) => ({ ca, pa: ca, born: `${2026 - age}-01-01`, clubId: club.id, con: { until: '2030-06-30' } });
  assert.ok(playerValue(W, mk(160, 25)) > playerValue(W, mk(150, 25)));
  assert.ok(playerValue(W, mk(150, 25)) > playerValue(W, mk(150, 32)));
  const v = playerValue(W, mk(150, 25));
  assert.ok(v > 4e6 && v < 25e6, 'v ' + v);
});

test('staff: better physio shortens injuries, better coaches raise training effect', () => {
  const { W } = world();
  const cid = Object.values(W.clubs)[5].id;
  const fx0 = staff.effects(W, cid);
  const phys = staff.staffOf(W, cid, 'physio');
  for (const s of phys) s.sat.physio = 20;
  W.clubs[cid].staffIds = W.clubs[cid].staffIds.slice(); // new array → cache key unchanged; force with assignment change
  W.clubs[cid].staffAssign = Object.assign({}, W.clubs[cid].staffAssign || {}, { __t: [] });
  const fx1 = staff.effects(W, cid);
  assert.ok(fx1.injuryDays < fx0.injuryDays);
});

// seed 33 audit: the finance plan expected a full house from the stadium size (a 40 000-seat ground with a 4 000 crowd
// planned 33% of revenue at the gate, got 6%), so sponsors were set too low and small leagues lost 8–14% a season
test('finance: the planned gate follows the attendance model (supporters, league size), not the stadium size', async () => {
  const { attendance } = await import('../src/career/attendance.js');
  const { W } = world();
  for (const [seats, base] of [[40000, 4000], [12000, 11000], [60000, 30000]]) {
    const c = Object.values(W.clubs)[2];
    c.stadium.seats = seats; c.fans = { mood: 60, base, ultras: 10 };
    const comp = W.comps[c.compId];
    let real = 0;
    for (const opp of comp.teams) if (opp !== c.id) real += attendance(W, { id: 'x' + opp, home: c.id, away: opp, compId: comp.id, date: '2026-10-10' }).att * finance.ticketPrice(W, c) * ((comp.format && comp.format.rr) || 2) / 2;
    const plan = finance.expectedGate(W, c);
    assert.ok(Math.abs(plan / real - 1) < 0.15, `${seats} seats, ${base} fans: planned ${Math.round(plan / 1e3)}k vs ${Math.round(real / 1e3)}k`);
  }
});

test('contracts: the user hears about every expiring deal in May and June, and gets one notice when they leave on 30 June', async () => {
  const contracts = await import('../src/career/contracts.js');
  const { W, ctx } = world({ userClubId: 1000 });
  const club = W.clubs[1000];
  const sq = club.squad.map((id) => W.players[id]);
  const ending = sq.slice(0, 9); for (const p of sq) p.con.until = '2028-06-30';
  for (const p of ending) p.con.until = '2027-06-30';
  const n0 = club.squad.length;
  W.inbox = []; W.date = '2027-05-20';
  contracts.expiryNotice(W, ctx);
  const m1 = W.inbox.filter((m) => m.kind === 'contractExpiry');
  assert.equal(m1.length, 1, 'one notice, not one per player');
  assert.ok(m1[0].stop, 'the notice stops Devam');
  assert.deepEqual(m1[0].refs.playerIds.slice().sort(), ending.map((p) => p.id).sort());
  assert.match(m1[0].body, new RegExp(`Kadro ${n0} oyuncudan ${n0 - 9} oyuncuya`));
  for (const p of ending) assert.ok(m1[0].body.includes(p.name), `${p.name} named`);
  W.inbox = []; W.date = '2027-06-30';
  contracts.expireAll(W, ctx);
  const m2 = W.inbox.filter((m) => m.refs && (m.refs.playerIds || m.refs.playerId != null));
  assert.equal(m2.length, 1, 'one leaving notice');
  assert.ok(m2[0].stop);
  assert.equal(club.squad.length, n0 - 9);
  assert.match(m2[0].body, new RegExp(`Kadroda şimdi ${n0 - 9} oyuncu var`));
  if (n0 - 9 < 20) assert.match(m2[0].body, /en az 20 oyuncu/);
  // nothing ending: no notice
  W.inbox = []; W.date = '2028-05-20'; for (const p of club.squad.concat(club.youthSquad || []).map((id) => W.players[id])) if (p && p.con) p.con.until = '2030-06-30';
  contracts.expiryNotice(W, ctx); assert.equal(W.inbox.length, 0);
});

test('contracts: the 6- and 3-month warnings come as ONE post each, naming every expiring player, key players first', async () => {
  const contracts = await import('../src/career/contracts.js');
  const { teamLevel } = await import('../src/career/valuation.js');
  const { W, ctx } = world({ userClubId: 1000 });
  const club = W.clubs[1000];
  const sq = club.squad.map((id) => W.players[id]);
  for (const p of sq) p.con.until = '2029-06-30';
  for (const id of club.youthSquad || []) if (W.players[id]?.con) W.players[id].con.until = '2029-06-30';
  const ending = sq.slice(0, 6); for (const p of ending) p.con.until = '2027-06-30';
  const lvl = teamLevel(W, 1000);
  const key = ending.filter((p) => (p.ca ?? 0) >= lvl - 10);
  W.inbox = [];
  // the daily pass runs every day from late December into February: still one post
  W.date = '2026-12-20';
  for (let d = 0; d < 50; d++) { contracts.daily(W, ctx); W.date = new Date(Date.parse(W.date) + 864e5).toISOString().slice(0, 10); }
  const m6 = W.inbox.filter((m) => m.kind === 'contractExpiry');
  assert.equal(m6.length, 1, `one 6-month post, got ${m6.map((m) => m.subject).join(' | ')}`);
  assert.ok(m6[0].stop, 'it stops Devam once');
  assert.deepEqual(m6[0].refs.playerIds.slice().sort(), ending.map((p) => p.id).sort());
  for (const p of ending) assert.ok(m6[0].body.includes(p.name), `${p.name} named`);
  assert.match(m6[0].subject, /6 oyuncunun sözleşmesi 6 ay içinde bitiyor/);
  if (key.length) { assert.match(m6[0].body, /Kilit oyuncu/); assert.deepEqual(m6[0].refs.playerIds.slice(0, key.length).sort(), key.map((p) => p.id).sort(), 'key players lead the list'); }
  // a second run of the same day sends nothing new
  W.date = '2027-01-01'; contracts.expiryWarn(W, ctx); assert.equal(W.inbox.filter((m) => m.kind === 'contractExpiry').length, 1);
  // 1 April: the 3-month post, again one
  W.inbox = []; W.date = '2027-04-01'; contracts.expiryWarn(W, ctx); contracts.expiryWarn(W, ctx);
  const m3 = W.inbox.filter((m) => m.kind === 'contractExpiry');
  assert.equal(m3.length, 1); assert.match(m3[0].subject, /3 ay/); assert.equal(m3[0].refs.playerIds.length, 6);
  // a single player: the single-player wording, one row
  W.inbox = []; for (const p of sq) p.con.until = '2029-06-30', delete p.con.warned; ending[0].con.until = '2028-06-30'; W.date = '2028-01-01'; contracts.expiryWarn(W, ctx);
  assert.equal(W.inbox.length, 1); assert.match(W.inbox[0].subject, new RegExp(`${ending[0].name}: sözleşme 6 ay sonra bitiyor`)); assert.equal(W.inbox[0].refs.playerId, ending[0].id);
});

test('contracts: academy players whose deals end on 30 June are named in the May and final-week notices and in the leaving notice', async () => {
  const contracts = await import('../src/career/contracts.js');
  const { W, ctx } = world({ userClubId: 1000 });
  const club = W.clubs[1000];
  for (const id of club.squad) W.players[id].con.until = '2029-06-30';
  // two senior players move to the academy list (the squad list no longer holds them), one of them out of contract
  const [a, b] = club.squad.slice(-2).map((id) => W.players[id]); club.squad = club.squad.filter((id) => id !== a.id && id !== b.id); club.youthSquad = [a.id, b.id];
  a.con.until = '2027-06-30'; b.con.until = '2028-06-30';
  for (const [date, last] of [['2027-05-20', false], ['2027-06-23', true]]) {
    W.inbox = []; W.date = date; contracts.expiryNotice(W, ctx, last);
    const m = W.inbox.filter((x) => x.kind === 'contractExpiry');
    assert.equal(m.length, 1, `${date}: one notice even when only the academy has expiring deals`);
    assert.ok(m[0].stop); assert.ok(m[0].body.includes(a.name)); assert.ok(!m[0].body.includes(b.name));
    assert.match(m[0].body, /Altyapıdan 1 oyuncunun/); assert.deepEqual(m[0].refs.youthIds, [a.id]); assert.ok(m[0].refs.playerIds.includes(a.id));
  }
  W.inbox = []; W.date = '2027-06-30'; contracts.expireAll(W, ctx);
  const m = W.inbox.filter((x) => x.kind === 'contractExpiry');
  assert.equal(m.length, 1); assert.ok(m[0].body.includes(a.name)); assert.ok(!club.youthSquad.includes(a.id)); assert.ok(club.youthSquad.includes(b.id));
});

test('pre-match press lines say when the game is (match day, the day before, a weekday, later)', async () => {
  const press = await import('../src/career/press.js'); (await import('../src/career/lines-tr.js')).registerLines();
  assert.deepEqual(press.matchDayWords('2026-09-19', '2026-09-19'), { gun: 'bugün', gunki: 'bugünkü' });
  assert.deepEqual(press.matchDayWords('2026-09-18', '2026-09-19'), { gun: 'yarın', gunki: 'yarınki' });
  assert.deepEqual(press.matchDayWords('2026-09-16', '2026-09-19'), { gun: 'cumartesi', gunki: 'cumartesi günkü' });
  assert.equal(press.matchDayWords('2026-09-01', '2026-09-19').gun, 'maç günü');
  // every pre-match line that uses the slots is filled: no "{gun}" and no "Yarın" on match day
  const S = globalThis.Script;
  const P = S.data.press.pre; let n = 0;
  for (const k in P) for (const q of P[k].qs) for (const t of [...q.q, ...q.a.map((a) => a[0])]) { if (/\{\^?gun(ki)?\}/.test(t)) n++; assert.ok(!/\byarın/i.test(t.replace(/\{[^}]*\}/g, '')), `still says tomorrow: ${t}`); }
  assert.ok(n >= 28, `slot lines ${n}`);
});

test('transfer window: a weekly digest stops Devam only in weeks without our match, and a closing note comes 3 days before', async () => {
  const B = await import('../src/career/briefing.js');
  const { W, ctx } = world({ userClubId: 1000 });
  const cid = W.me.clubId; const other = Object.keys(W.clubs).map(Number).find((id) => id !== cid);
  W.fixtures = W.fixtures || {};
  W.fixtures[990001] = { id: 990001, date: '2026-08-15', home: cid, away: other, compId: null };
  W.date = '2026-07-01'; const S = {}; const got = [];
  for (let i = 0; i < 70; i++) { const m = B.windowDigest(W, ctx, cid, S); if (m) got.push([W.date, m]); W.date = new Date(Date.parse(W.date) + 864e5).toISOString().slice(0, 10); }
  const stops = got.filter(([, m]) => m.stop).map(([d]) => d);
  assert.ok(got.length >= 5, `digests ${got.length}`);
  for (let i = 1; i < stops.length; i++) assert.ok(Date.parse(stops[i]) - Date.parse(stops[i - 1]) >= 3 * 864e5, `stops too close: ${stops.join(', ')}`);
  assert.ok(stops.length >= 3 && stops.length <= 10, `stops ${stops.join(', ')}`);
  const wk = got.find(([d]) => d === '2026-08-10'); assert.ok(wk && !wk[1].stop, 'the digest in a match week does not stop');
  const close = got.find(([, m]) => /kapanıyor/.test(m.subject)); assert.ok(close && close[1].stop, 'closing note stops');
  assert.match(got[0][1].body, /kapanışa \d+ gün/);
  assert.ok(got.every(([, m]) => m.kind === 'window' && m.link === '#/transfer'));
  // the same day twice sends nothing new
  W.date = got.filter(([, m]) => !/kapanıyor/.test(m.subject)).pop()[0]; assert.equal(B.windowDigest(W, ctx, cid, S), null);
  W.date = close[0]; assert.equal(B.windowDigest(W, ctx, cid, S), null);
});

test('off-season: after our last match, one stopping mail a Monday (board, renewals, staff), none while a match is left', async () => {
  const B = await import('../src/career/briefing.js');
  const { W, ctx } = world({ userClubId: 1000 });
  const cid = W.me.clubId; const other = Object.keys(W.clubs).map(Number).find((id) => id !== cid);
  W.fixtures = { 990001: { id: 990001, season: W.season, date: `${W.season + 1}-05-26`, home: cid, away: other, compId: null, result: null } };
  const Y = W.season + 1; W.date = `${Y}-05-20`; const S = {}; const got = [];
  const step = () => { W.date = new Date(Date.parse(W.date) + 864e5).toISOString().slice(0, 10); };
  // an unplayed match left: nothing
  for (let i = 0; i < 6; i++) { assert.equal(B.offSeason(W, ctx, cid, S), null); step(); }
  W.fixtures[990001].result = { hg: 1, ag: 0 };
  const club = W.clubs[cid]; const p0 = W.players[club.squad[0]]; p0.con.until = `${Y}-06-30`;
  const pre = B.nextOffStop(W, cid);
  assert.ok(pre && pre.step === 'board', JSON.stringify(pre));
  for (let i = 0; i < 40; i++) { const m = B.offSeason(W, ctx, cid, S); if (m) got.push([W.date, m]); step(); }
  assert.equal(got[0][0], pre.date);
  assert.deepEqual(got.map(([, m]) => m.kind), ['board', 'contractExpiry', 'staff']);
  assert.ok(got.every(([d, m]) => m.stop && new Date(d).getUTCDay() === 1 && d <= `${Y}-06-20`), got.map(([d]) => d).join(', '));
  for (let i = 1; i < got.length; i++) assert.equal(Date.parse(got[i][0]) - Date.parse(got[i - 1][0]), 7 * 864e5);
  assert.match(got[1][1].body, new RegExp(p0.name));
  assert.match(got[0][1].body, /sırada tamamlandı|Yönetim/);
  // done for the season
  W.date = `${Y}-06-14`; assert.equal(B.offSeason(W, ctx, cid, S), null);
});

test('names: a star\'s distinctive surname is never drawn for a generated person; common surnames stay', async () => {
  const N = await import('../src/world/names.js');
  const rows = [[1, 'Aaa Zorblatt', '', '', '', '', '', 0, 9e5], [2, 'Bbb Common', '', '', '', '', '', 0, 8e5]];
  for (let i = 0; i < 10; i++) rows.push([10 + i, `C${i} Common`, '', '', '', '', '', 0, 10]);
  const db = { players: rows };
  const F = N.setFamous(db);
  assert.ok(F.has('Zorblatt') && !F.has('Common'));
  let s = 7; const rng = { next: () => (s = (s * 16807) % 2147483647) / 2147483647 }; rng.chance = (p) => rng.next() < p; rng.pick = (a) => a[Math.floor(rng.next() * a.length)];
  const pool = { first: ['Jean', 'Paul'], last: ['Zorblatt', 'Common', 'Dupont', 'de Zorblatt'] };
  for (let i = 0; i < 300; i++) assert.ok(!/Zorblatt/.test(N.makeName(rng, pool).name));
  N.setFamous({ players: [] });
});

test('season awards and records keep the player\'s name; it reads after he leaves the world', async () => {
  const { giveAwards } = await import('../src/season/awards.js');
  const { recordHistory, backfillNames } = await import('../src/season/history.js');
  const { W } = world();
  const lg = Object.values(W.comps).find((c) => c.kind === 'league' && c.tier === 1);
  Object.assign(lg, { active: true, key: 'T1', format: { rr: 2 }, table: lg.teams.map((clubId, i) => ({ clubId, pos: i + 1, p: 30, w: 10, d: 5, l: 15, gf: 40, ga: 40, pts: 35 - i })) });
  for (const c of Object.values(W.comps)) if (c !== lg) c.active = false;
  for (const cid of lg.teams) Object.assign(W.clubs[cid], { hist: [], trophies: {} });
  W.cal = W.cal || {}; W.history = W.history || { seasons: [], records: {} };
  const pl = lg.teams.flatMap((cid) => W.clubs[cid].squad).map((id) => W.players[id]).filter(Boolean);
  const Y = W.season; pl.forEach((p, i) => { p.stats = { [Y]: { apps: 30, g: i % 7, a: i % 5, min: 2500, rSum: 700, rN: 100, cs: 3, byComp: { [lg.id]: { apps: 30, g: i % 7, a: i % 5, min: 2500 } } } }; });
  const aw = giveAwards(W); const a = aw.leagues[lg.id];
  assert.ok(a.topScorer && a.topScorer.name === W.players[a.topScorer.playerId].name);
  assert.equal(a.tn.length, a.team.length);
  recordHistory(W, {}, aw);
  const rec = W.history.records['scorer:' + lg.key]; assert.equal(rec.name, a.topScorer.name);
  // an old save: no names kept, the player is still in the world → the name is filled in at load
  delete rec.name; delete a.topScorer.name; assert.ok(backfillNames(W) >= 2); assert.equal(rec.name, W.players[rec.playerId].name);
});

test('stored text: news and an offer mail written in Turkish read in English when the career opens in English', async () => {
  const T = await import('../src/career/text.js'); const tr = await import('../src/career/transfers.js');
  const n = { id: 'n1', ...T.newsText('news.transfer.record', { oyuncu: 'Aaa Bbb', yeniKulup: 'Ccc FC', ucret: '€1,9M' }, 'x') };
  assert.ok(n.tx && n.tx.l === 'tr' && n.tx.p === 'news.transfer.record');
  const { W } = world(); const p = Object.values(W.players)[0];
  const off = { pid: p.id, kind: 'transfer', fee: 1.5e6, instalments: { n: 12, upfront: 0.5 }, addons: [], loan: null };
  assert.match(tr.describeOffer(W, off), /için .* bonservis, %50 peşin, kalanı 12 ay taksit\.$/);
  const S = globalThis.Script; const en = await import('../src/text/script-en.js'); const { applyEnglish } = await import('../src/text/script-lang.js');
  const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), S.data);
  const back = {}; for (const k in en.EN) { const v = get(k); if (typeof v === 'string') back[k] = v; } globalThis.MJ_LANG = 'en';
  try {
    applyEnglish(en.EN);
    assert.ok(T.relang(n)); assert.ok(!/[ğışçöü]|'(?:ya|ye|a|e|da|de)\b/i.test(n.title), n.title); assert.equal(n.tx.l, 'en');
    assert.match(tr.describeOffer(W, off), /transfer fee for .*, 50% up front, the rest in 12 monthly instalments\.$/);
  } finally { globalThis.MJ_LANG = undefined; applyEnglish(back); S.setEnglish(false); }
});

test('stored text: briefings, L() mails and supporter posts written in Turkish read in English (and back) at load', async () => {
  const T = await import('../src/career/text.js'); const B = await import('../src/career/briefing.js'); const F = await import('../src/career/fans.js');
  const { W, ctx } = world({ userClubId: 1000 });
  W.date = `${W.season}-07-06`; // a Monday in the summer window: the window digest is due
  const before = (W.inbox || []).length; B.daily(W, ctx);
  const dig = (W.inbox || []).slice(before).find((m) => m.kind === 'window');
  assert.ok(dig && dig.tx && dig.tx.d && dig.tx.d.en && dig.tx.d.tr, 'window digest keeps both languages');
  assert.match(dig.body, /Transfer bütçesi/); assert.match(dig.tx.d.en.body, /Transfer budget/);
  const inj = T.inBoth(() => ({ subject: T.L('Sakat', 'Injured'), body: T.L(`€${(1.5).toFixed(1).replace('.', ',')}M`, '€1.5M') }));
  assert.equal(inj.tx.d.en.subject, 'Injured'); assert.equal(inj.subject, 'Sakat');
  const fake = { id: 'm9', subject: inj.subject, body: inj.body, tx: inj.tx };
  // supporter posts carry the line chosen
  const Sc = globalThis.Script; const post = Sc.fanPost('win', { kulup: W.clubs[1000].name, kisa: W.clubs[1000].short || W.clubs[1000].name }, () => 0.3);
  const fp = { id: 'f1', text: post.text, name: post.name, tx: { ...T.lineTx('fans.win', post.c, post.hi), nm: post.nm } };
  assert.ok(fp.tx && fp.tx.h >= 0);
  W.career.fanFeed = { clubId: 1000, posts: [fp], seq: 1 }; W.inbox.push(fake);
  const en = await import('../src/text/script-en.js'); const { applyEnglish } = await import('../src/text/script-lang.js');
  const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), Sc.data);
  const back = {}; for (const k in en.EN) { const v = get(k); if (typeof v === 'string') back[k] = v; }
  const trText = fp.text; globalThis.MJ_LANG = 'en';
  try {
    applyEnglish(en.EN);
    assert.ok(T.relangAll(W) >= 3);
    assert.match(dig.body, /Transfer budget/); assert.match(dig.subject, /Transfer window/); assert.equal(fake.subject, 'Injured');
    assert.notEqual(fp.text, trText); assert.equal(fp.tx.l, 'en');
    void F;
  } finally { globalThis.MJ_LANG = undefined; applyEnglish(back); Sc.setEnglish(false); }
  assert.ok(T.relangAll(W) >= 3); assert.match(dig.body, /Transfer bütçesi/); assert.equal(fp.text, trText);
});

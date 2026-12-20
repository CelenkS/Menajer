// One attendance model (career/attendance.js) for the live match, the result and the gate; stadium expansion and
// facility upgrades (career/projects.js); music helpers (anthem, route moods) and competition logos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDays } from '../src/career/sandbox.js';
import { attendance, capacity, ticketMult, occasion } from '../src/career/attendance.js';
import * as projects from '../src/career/projects.js';
import * as finance from '../src/career/finance.js';
import { applyResult } from '../src/game/results.js';
import { anthemScore, barNotes, phraseMelody } from '../src/audio/music.js';
import { moodFor } from '../src/audio/director.js';
import { compSpec, compLogoSvg } from '../src/ui/ds/complogo.js';

const CID = 1005;
function world() {
  const { W, ctx } = createWorld({ seed: 11, userClubId: CID });
  const me = W.clubs[CID];
  const opp = W.clubs[me.compId != null ? W.comps[me.compId].teams.find((id) => id !== CID) : 1000];
  const fx = (o = {}) => ({ id: o.id ?? 900001, home: CID, away: o.away ?? opp.id, compId: o.compId ?? me.compId, date: o.date ?? '2026-09-12', stage: o.stage });
  return { W, ctx, me, opp, fx };
}
const clone = (x) => JSON.parse(JSON.stringify(x));

test('attendance: bounded by usable capacity, deterministic, atmosphere 0..1', () => {
  const { W, me, fx } = world();
  const a = attendance(W, fx()), b = attendance(W, fx());
  assert.deepEqual(a, b, 'same fixture, same crowd');
  assert.ok(a.att > 0 && a.att <= a.cap && a.cap === capacity(me));
  assert.ok(a.atmo >= 0 && a.atmo <= 1 && a.awayFill > 0 && a.awayFill <= 1);
  assert.equal(a.sellout, a.demand >= a.cap);
  // a closed stand: fewer seats to sell, never more people than seats
  me.stadium.closed = Math.round(me.stadium.seats * 0.4);
  const c = attendance(W, fx());
  assert.equal(c.cap, me.stadium.seats - me.stadium.closed);
  assert.ok(c.att <= c.cap && c.att <= a.att);
});

test('attendance: derby, big opponent, mood, form and ticket price move the demand the right way', () => {
  const { W, me, opp, fx } = world();
  const d0 = attendance(W, fx()).demand;
  me.rivals = [opp.id];
  const dDerby = attendance(W, fx());
  assert.ok(dDerby.demand > d0 * 1.2 && dDerby.derby);
  me.rivals = [];
  const small = clone(opp.rep); opp.rep = 95; const dBig = attendance(W, fx()).demand; opp.rep = 15; const dSmall = attendance(W, fx()).demand; opp.rep = small;
  assert.ok(dBig > dSmall);
  me.fans = me.fans || { mood: 60, base: 10000, ultras: 10 };
  me.fans.mood = 90; const happy = attendance(W, fx()); me.fans.mood = 20; const angry = attendance(W, fx());
  assert.ok(happy.demand > angry.demand && happy.atmo > angry.atmo);
  me.fans.mood = 60;
  me.board = me.board || {}; me.board.form = 'GGGGG'; const hot = attendance(W, fx()).demand; me.board.form = 'MMMMM'; const cold = attendance(W, fx()).demand;
  assert.ok(hot > cold);
  me.finance = me.finance || {}; me.finance.ticketPolicy = 'premium'; const dear = attendance(W, fx()).demand; me.finance.ticketPolicy = 'low'; const cheap = attendance(W, fx()).demand;
  assert.ok(cheap > dear); assert.equal(ticketMult(me), 0.75);
  delete me.finance.ticketPolicy; assert.equal(ticketMult(me), 1);
});

test('attendance: an early cup round draws fewer than the final; continental nights more than the league', () => {
  const cup = { kind: 'cup', stages: [{}, {}, {}, {}, {}] }, cont = { kind: 'continental', tier: 1, stages: [{}, {}, {}, {}] };
  assert.ok(occasion(cup, { stage: 0 }) < occasion(cup, { stage: 4 }));
  assert.ok(occasion(cont, { stage: 0 }) > occasion({ kind: 'league' }, {}));
});

test('one model: the result and the gate use the same attendance', () => {
  const { W, me, fx } = world();
  finance.init(W, me);
  const f = { ...fx({ id: 900002 }), season: 2026, result: null, att: null };
  W.fixtures[f.id] = f;
  applyResult(W, f, { result: { hg: 1, ag: 0, ev: [] }, players: {} });
  assert.equal(f.att, attendance(W, f).att);
  // the ticket policy changes the price per head: same crowd, 30 % more gate
  const g0 = me.finance.income.gate; const r1 = finance.matchday(W, me, { att: 10000 }); const g1 = me.finance.income.gate - g0;
  me.finance.ticketPolicy = 'high'; const r2 = finance.matchday(W, me, { att: 10000 });
  assert.equal(r1.att, 10000); assert.ok(Math.abs(r2.gate / r1.gate - 1.3) < 0.01, `${r2.gate} / ${r1.gate}`); assert.equal(g1, r1.gate);
});

test('stadium expansion: board check, deposit, closed stand, weekly instalments, bigger stadium and news when done', () => {
  const { W, ctx, me, fx } = world();
  W.me.clubId = CID;
  finance.init(W, me);
  me.board = me.board || {}; me.board.confidence = 20;
  const opts = projects.stadiumOptions(W, me);
  assert.ok(opts.length >= 2 && opts[0].add === 2000 && opts[1].cost > opts[0].cost && opts[1].weeks > opts[0].weeks);
  const no = projects.request(W, ctx, CID, 'stadium', 0);
  assert.equal(no.ok, false); assert.match(no.msg, /güven/);
  me.board.confidence = 70; me.finance.balance = opts[0].cost * 3;
  const seats0 = me.stadium.seats, bal0 = me.finance.balance, base0 = me.fans?.base ?? 0;
  const capBefore = attendance(W, fx()).cap;
  const ok = projects.request(W, ctx, CID, 'stadium', 0);
  assert.equal(ok.ok, true, ok.msg);
  const p = me.projects[0];
  assert.equal(Math.round(bal0 - me.finance.balance), Math.round(p.paid));
  assert.ok(p.paid < p.cost && me.stadium.closed === p.closed && p.closed > 0);
  assert.equal(attendance(W, fx()).cap, capBefore - p.closed, 'the closed stand is not sold');
  assert.equal(projects.request(W, ctx, CID, 'stadium', 0).ok, false, 'one stadium project at a time');
  const days = p.weeks * 7 + 2; const end = p.end;
  runDays(W, ctx, days);
  assert.ok(W.date > end);
  assert.equal(me.stadium.seats, seats0 + 2000);
  assert.ok(!me.stadium.closed && !me.projects);
  assert.ok(me.fans.base >= base0);
  assert.equal(me.projectsDone.at(-1).to, seats0 + 2000);
  assert.ok((W.news || []).some((n) => /kişilik/.test(n.title)), 'news when finished');
});

test('facility upgrade: one level, cost from the level, money check, top level stops', () => {
  const { W, ctx, me } = world();
  W.me.clubId = CID;
  finance.init(W, me);
  me.board = me.board || {}; me.board.confidence = 70;
  me.facilities = { train: 9, youth: 12, recruit: 10, juniorCoaching: 20 };
  assert.equal(projects.facilityOption(W, me, 'juniorCoaching'), null);
  assert.ok(projects.facilityOption(W, me, 'youth').cost > projects.facilityOption(W, me, 'train').cost * 0.9);
  me.finance.balance = -1e9; me.finance.model.revenue = 1e6;
  assert.equal(projects.request(W, ctx, CID, 'facility', 'train').ok, false, 'no money, no deposit');
  me.finance.balance = 5e8; me.finance.model.revenue = 5e8;
  const r = projects.request(W, ctx, CID, 'facility', 'train'); assert.equal(r.ok, true, r.msg);
  assert.equal(projects.request(W, ctx, CID, 'facility', 'train').ok, false, 'same facility twice');
  runDays(W, ctx, r.project.weeks * 7 + 2);
  assert.equal(me.facilities.train, 10);
  const v = projects.view(W, CID);
  assert.equal(v.facilities.find((x) => x.key === 'train').level, 10);
  assert.equal(v.done.length, 1);
});

test('music: four-chord cycle, phrases change, club anthem is fixed per club and ends on the tonic', () => {
  assert.deepEqual(barNotes('menu', 0), barNotes('menu', 4));
  assert.notDeepEqual(phraseMelody(0), phraseMelody(1));
  const a = anthemScore('Örnekspor'), b = anthemScore('Örnekspor'), c = anthemScore('Başka Kulüp');
  assert.deepEqual(a, b); assert.notDeepEqual(a, c);
  const lastNote = a.bars.at(-1).notes.at(-1)[0];
  assert.equal(((lastNote - a.key) % 12 + 12) % 12, 0, 'ends on the key note');
  const beats = a.bars.map((x) => x.notes.reduce((s, n) => s + n[1], 0));
  assert.ok(beats.every((n) => n === 4), `4/4 bars: ${beats}`);
  assert.ok(a.bpm >= 100 && a.bpm < 116);
});

test('audio moods by route and competition logos', () => {
  assert.equal(moodFor('#/merkez'), 'menu');
  assert.equal(moodFor('#/mac/123'), 'prematch');
  assert.equal(moodFor('#/mac/123/canli'), 'match');
  assert.equal(moodFor('#/mac/123/sonuc'), 'menu');
  const key = (c) => JSON.stringify(compSpec(c));
  assert.equal(compSpec({ key: 'TR1', kind: 'league', country: 'TR', tier: 1 }).family, 'crownball');
  assert.notEqual(compLogoSvg({ key: 'TR1', kind: 'league', country: 'TR', tier: 1 }, 96), compLogoSvg({ key: 'TR2', kind: 'league', country: 'TR', tier: 2 }, 96), 'tiers differ');
  assert.equal(compSpec({ key: 'ASK', kind: 'continental' }).type, 'cont1');
  assert.notEqual(compSpec({ key: 'AK', kind: 'continental' }).type, compSpec({ key: 'AFK', kind: 'continental' }).type);
  const k = key({ key: 'XX1', kind: 'league', country: 'XX', tier: 1 });
  assert.equal(k, key({ key: 'XX1', kind: 'league', country: 'XX', tier: 1 }));
  assert.notEqual(k, key({ key: 'XX2', kind: 'league', country: 'XX', tier: 2 }), 'two tiers of one country look different');
});

test('board monthly drift keeps fan mood near neutral instead of pulling it toward the attendance figure', async () => {
  // Arrange: a club whose typical crowd (fans.base) is in the thousands and whose fans are unhappy
  const { monthly } = await import('../src/career/board.js');
  const { W, ctx, me } = world();
  me.fans = { mood: 30, base: 25000, ultras: 10 };
  // Act: one month passes
  monthly(W, ctx, {});
  // Assert: the mood moved a little toward 60, not to 100
  assert.ok(me.fans.mood > 30 && me.fans.mood < 35, `mood ${me.fans.mood}`);
});

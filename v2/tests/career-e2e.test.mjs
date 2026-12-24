// T4 career: end-to-end flows through T1's dispatcher with a minimal game object (sandbox world).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDays } from '../src/career/sandbox.js';
import { makeRng } from '../src/career/util.js';
import { dispatch } from '../src/game/actions.js';
import '../src/career/api.js';
import { sel } from '../src/career/api.js';
import * as career from '../src/career/index.js';
import { Bus } from '../src/core/bus.js';

function makeGame(opts = {}) {
  const { W, ctx } = createWorld(Object.assign({ seed: 21, userClubId: 1005, userRep: 60, licence: 'a' }, opts));
  W.rng = W.rng || {};
  const procs = []; const stops = [];
  const game = { W, bus: new Bus(), registerDaily: (n, f, o) => procs.push([n, f, o]), requestStop: (r, ref) => stops.push([r, ref]) };
  return { game, W, ctx, procs, stops };
}

test('register() adapts processors to T1 signature and runs a day', () => {
  const { game, W, procs } = makeGame();
  career.register(game);
  assert.ok(procs.length >= 12);
  for (const [, f] of procs.sort((a, b) => a[2] - b[2])) f(game, W.date);
  assert.ok(W.career.initDone);
});

test('fromT1Result converts compact events into career rows', () => {
  const { W } = makeGame();
  const home = 1005, away = 1006;
  const h = W.clubs[home].squad.slice(0, 14), a = W.clubs[away].squad.slice(0, 11);
  const f = { id: 99, compId: W.clubs[home].compId, home, away, date: W.date, result: { hg: 2, ag: 1, ev: [{ t: 'g', m: 12, side: 'h', p: h[9], a: h[8] }, { t: 'sub', m: 60, side: 'h', p: h[11], a: h[3] }, { t: 'rc', m: 70, side: 'a', p: a[4] }, { t: 'g', m: 88, side: 'h', p: h[10] }], ratings: { [h[9]]: 78 }, lineups: { h: h.slice(0, 11).concat([h[11]]), a } } };
  const r = career.fromT1Result(W, f);
  assert.equal(r.players[h[9]].goals, 1);
  assert.equal(r.players[h[8]].assists, 1);
  assert.equal(r.players[h[11]].mins, 30);
  assert.equal(r.players[h[3]].mins, 60);
  assert.equal(r.players[a[4]].red, 1);
  assert.equal(r.players[h[9]].rating, 7.8);
  assert.ok(r.late);
  career.onMatch(W, { rng: Math.random }, r); // must not throw
});

test('user transfer: bid → clubs agree → personal terms → medical → player joins', () => {
  const { game, W } = makeGame();
  const myId = W.me.clubId;
  // a cheap, willing target from a smaller club
  const target = Object.values(W.players).find((p) => p.clubId != null && p.clubId !== myId && W.clubs[p.clubId].rep < W.clubs[myId].rep - 10 && p.ca > 100 && (2026 - +p.born.slice(0, 4)) <= 27 && !(p.inj));
  assert.ok(target, 'target found');
  W.clubs[myId].finance.transferBudget = 5e8; W.clubs[myId].finance.balance = 5e8; W.clubs[myId].finance.wageBudget = 5e7;
  const ask = sel.askingPrice(W, target.id);
  const bid = dispatch(game, 'transfer.bid', { pid: target.id, fee: Math.round(ask.price * 1.3) });
  assert.ok(bid.ok, bid.error);
  const offer = bid.result.offer;
  // the seller answers on a later day: run days until a decision exists
  let o = W.transfers.offers[offer.id];
  const rng = makeRng(43); // seeded: with Math.random a rival club outbid us in about 1 run of 3 (a legitimate outcome, but not this test's subject)
  for (let i = 0; i < 10 && ['pending', 'open', 'sent'].includes(o.status); i++) { runDays(W, { rng, nameFn: null }, 1); o = W.transfers.offers[offer.id]; }
  if (o.status === 'countered') assert.ok(dispatch(game, 'transfer.acceptCounter', { offerId: o.id }).ok);
  o = W.transfers.offers[offer.id];
  assert.equal(o.status, 'agreed', 'status ' + o.status + ' ' + (o.reason || ''));
  const st = dispatch(game, 'transfer.startTerms', { offerId: o.id });
  assert.ok(st.ok, st.error);
  const talkId = st.result.talk.id;
  let t = sel.talk(W, talkId);
  // meet the agent's demand
  const pr = dispatch(game, 'contract.propose', { talkId, offer: Object.assign({}, t.demand, { wage: Math.round(t.demand.wage * 1.05) }) });
  assert.ok(pr.ok, pr.error);
  t = sel.talk(W, talkId);
  assert.equal(t.status, 'accepted');
  const fin = dispatch(game, 'transfer.finishTerms', { offerId: o.id });
  if (fin.ok && fin.result && fin.result.needsDecision) dispatch(game, 'transfer.medical', { offerId: o.id, choice: 'proceed' });
  if (!fin.ok) assert.match(fin.error, /sağlık/i); // a failed medical is a legitimate outcome
  else assert.equal(W.players[target.id].clubId, myId);
});

test('AI never buys 30+ players for big fees into small clubs over a summer window', () => {
  const { W, ctx } = createWorld({ seed: 5, autopilot: true });
  runDays(W, ctx, 62);
  const bad = W.transfers.log.filter((x) => x.fee > 1e6 && W.clubs[x.to] && W.clubs[x.to].rep < 55 && x.age >= 30);
  assert.equal(bad.length, 0);
  assert.ok(W.transfers.log.length > 60, 'market is alive: ' + W.transfers.log.length);
});

test('live deadline day: morning hours run in the day tick, the rest hour by hour through the action', () => {
  const { game, W, ctx } = makeGame({ seed: 8 });
  const country = W.clubs[W.me.clubId].country;
  const win = sel.window(W, country);
  W.date = (win && win.closeDate) || '2026-09-05';
  runDays(W, ctx, 1); // runs the deadline-day morning, then advances the date
  W.date = W.career.deadline.date; // back on deadline day for the live screen
  assert.equal(W.career.deadline.hour, 4);
  let last = null;
  for (let h = 4; h < 12; h++) { const r = dispatch(game, 'deadline.hour', {}); assert.ok(r.ok, r.error); last = r.result; }
  assert.ok(last.closed);
  assert.equal(dispatch(game, 'deadline.hour', {}).ok, false);
});

test('loan lives on con.loan (T1 schema): wage split, then the player returns to the parent club when it ends', async () => {
  // Arrange: an AI-to-AI loan with an unmet obligation (5 apps) so the end of the loan sends him home
  const transfers = await import('../src/career/transfers.js');
  const { wageBill } = await import('../src/career/finance.js');
  const { W, ctx } = makeGame();
  const parent = W.clubs[1006], borrower = W.clubs[1007];
  const p = W.players[parent.squad[3]];
  const until = '2026-12-31';
  const wage = p.con.wage, bBefore = wageBill(W, borrower.id), pBefore = wageBill(W, parent.id);
  // Act: complete the loan
  const o = { id: 990001, pid: p.id, from: parent.id, to: borrower.id, kind: 'loan', fee: 0, loan: { until, wageShare: 0.5, fee: 0, option: null, obligation: { apps: 5, fee: 2e6 }, recall: true } };
  const r = transfers.complete(W, ctx, o);
  // Assert: T1 fields on the contract, no legacy p.loan, wages split between the clubs
  assert.notEqual(r && r.ok, false, r && r.msg);
  const L = p.con.loan;
  assert.equal(p.loan, undefined);
  assert.equal(L.fromClubId, parent.id); assert.equal(L.until, until); assert.equal(L.wageShare, 0.5);
  assert.equal(L.obligation, true); assert.equal(L.recall, true); assert.equal(L.option, null);
  assert.equal(p.clubId, borrower.id); assert.ok(parent.loanedOut.includes(p.id)); assert.ok(borrower.squad.includes(p.id));
  assert.ok(Math.abs(wageBill(W, borrower.id) - bBefore - wage * 0.5) < 1, 'borrower pays half');
  assert.ok(Math.abs(pBefore - wageBill(W, parent.id) - wage * 0.5) < 1, 'parent keeps paying half');
  // Act: the loan ends with the obligation unmet
  W.date = '2027-01-01';
  transfers.daily(W, ctx);
  // Assert: home again, loan cleared
  assert.equal(p.clubId, parent.id);
  assert.equal(p.con.loan, null);
  assert.ok(!parent.loanedOut.includes(p.id)); assert.ok(!borrower.squad.includes(p.id)); assert.ok(parent.squad.includes(p.id));
});

test('listed players draw bids within a few weeks of an open window, one open bid per player at a time', async () => {
  const { W } = makeGame();
  const transfers = await import('../src/career/transfers.js');
  const myId = W.me.clubId;
  assert.ok(transfers.isOpen(W, W.clubs[myId].country), 'window open at the start ' + W.date);
  const sq = Object.values(W.players).filter((p) => p.clubId === myId && !p.inj).sort((a, b) => b.ca - a.ca).slice(3, 6);
  for (const p of sq) assert.ok(transfers.listPlayer(W, p.id, { transfer: true }).ok);
  const rng = makeRng(7); const first = {};
  for (let d = 1; d <= 28; d++) {
    runDays(W, { rng, nameFn: null }, 1);
    for (const o of Object.values(W.transfers.offers)) {
      if (o.from !== myId || !sq.some((p) => p.id === o.pid)) continue;
      if (first[o.pid] == null) first[o.pid] = d;
      if (o.status === 'pending') transfers.respondAsSeller(W, { rng }, o.id, 'reject');
    }
    for (const p of sq) assert.ok(Object.values(W.transfers.offers).filter((o) => o.pid === p.id && o.from === myId && o.status === 'pending').length <= 1);
  }
  assert.ok(Object.keys(first).length >= 2, 'bids for listed players: ' + JSON.stringify(first));
});

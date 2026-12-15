// T4 career: end-to-end flows through T1's dispatcher with a minimal game object (sandbox world).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDays } from '../src/career/sandbox.js';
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
  for (let i = 0; i < 10 && ['pending', 'open', 'sent'].includes(o.status); i++) { runDays(W, { rng: Math.random, nameFn: null }, 1); o = W.transfers.offers[offer.id]; }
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

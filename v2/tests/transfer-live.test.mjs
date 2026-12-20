// Live transfer talks: the selling club answers at once (accept / reject / counter / end), counters stay inside sane
// bounds, an agreed fee opens a blocking contract-talk message that holds Devam until signed, walked out or cancelled,
// AI bids for our players are countered live, and the whole thing is deterministic without touching the career stream.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/career/sandbox.js';
import * as live from '../src/career/live-nego.js';
import * as T from '../src/career/transfers.js';
import * as contracts from '../src/career/contracts.js';
import { playerValue } from '../src/career/valuation.js';
import { Game } from '../src/game/game.js';
import { drain } from '../src/core/sched.js';

function world(seed = 21) {
  const { W, ctx } = createWorld({ seed, userClubId: 1005, userRep: 60, licence: 'a' });
  const me = W.me.clubId;
  Object.assign(W.clubs[me].finance, { transferBudget: 5e8, balance: 5e8, wageBudget: 5e7 });
  const targets = Object.values(W.players).filter((p) => p.clubId != null && p.clubId !== me && W.clubs[p.clubId].rep < W.clubs[me].rep - 5 && p.ca > 95 && !p.inj).slice(0, 14);
  return { W, ctx, me, targets };
}
const worthOf = (W, o, terms) => T.offerWorth(W, Object.assign({}, o, terms), W.players[o.pid]);

test('club answer: counters are above our bid, below the opening demand, patience falls, at most 4 rounds', () => {
  const { W, ctx, me, targets } = world();
  let counters = 0, ends = 0, accepts = 0;
  for (const p of targets) {
    const st = live.sellerStance(W, p, me);
    assert.ok(st.floor <= st.ask, 'floor ≤ ask');
    let fee = Math.round(st.ask * 0.72 / 1e4) * 1e4; let pat = st.patience + 1e-9; let rounds = 0;
    for (;;) {
      const r = live.liveBid(W, ctx, { pid: p.id, to: me, fee });
      assert.ok(r.ok, r.msg);
      const o = r.offer; rounds = o.round;
      assert.ok(o.round <= live.MAX_ROUNDS, 'round limit');
      if (o.status === 'countered') {
        counters++;
        const mine = worthOf(W, o, {}); const theirs = worthOf(W, o, o.counter);
        assert.ok(theirs > mine, `counter worth ${theirs} > bid worth ${mine}`);
        assert.ok(theirs <= st.ask * 1.06 + 2e5, `counter worth ${theirs} ≤ opening demand ${st.ask}`);
        assert.ok(o.counter.fee >= 0);
        assert.ok(o.live.patience < pat, 'patience falls each round'); pat = o.live.patience;
        fee = Math.round((fee + o.counter.fee) / 2 / 1e4) * 1e4;
        continue;
      }
      if (o.status === 'agreed') accepts++; else { assert.equal(o.status, 'rejected'); ends++; assert.ok(o.coolUntil > W.date); }
      break;
    }
    assert.ok(rounds >= 1 && rounds <= live.MAX_ROUNDS);
  }
  assert.ok(counters > 5, `counters ${counters}`);
  assert.ok(accepts + ends === targets.length);
});

test('insulting bid ends talks at once and the club will not talk again for a while', () => {
  const { W, ctx, me, targets } = world();
  const p = targets[0]; const st = live.sellerStance(W, p, me);
  const r = live.liveBid(W, ctx, { pid: p.id, to: me, fee: Math.round(st.ask * 0.3 / 1e4) * 1e4 });
  assert.equal(r.offer.status, 'rejected');
  assert.match(r.offer.reason, /hakaret|masaya/i);
  const again = live.liveBid(W, ctx, { pid: p.id, to: me, fee: st.ask * 2 });
  assert.equal(again.ok, false);
  assert.match(again.msg, /görüşmek istemiyor/);
});

test('deterministic: same world, same bids → same answers; the career rng stream is not used by the club answer', () => {
  const run = () => {
    const { W, ctx, me, targets } = world(33);
    const out = [];
    for (const p of targets.slice(0, 6)) {
      const st = live.sellerStance(W, p, me);
      let fee = Math.round(st.ask * 0.8 / 1e4) * 1e4;
      for (let i = 0; i < 4; i++) {
        const r = live.liveBid(W, ctx, { pid: p.id, to: me, fee });
        out.push([p.id, r.offer.status, r.offer.counter?.fee ?? null, Math.round((r.offer.live.patience || 0) * 1000)]);
        if (r.offer.status !== 'countered') break;
        fee = r.offer.counter.fee;
      }
    }
    return out;
  };
  assert.deepEqual(run(), run());
  const { W, ctx, me, targets } = world(33);
  const r = live.liveBid(W, ctx, { pid: targets[1].id, to: me, fee: 1e5 });
  const o = r.offer; o.status = 'pending'; o.round = 1; o.live.patience = 1;
  const rngBefore = JSON.stringify(W.rng);
  const a = live.clubAnswer(W, o), b = live.clubAnswer(W, o);
  assert.deepEqual(a, b, 'pure for the same state');
  assert.equal(JSON.stringify(W.rng), rngBefore, 'persistent streams untouched');
});

test('accepting creates the blocking "Sözleşme görüşmesi" message; Devam stays shut until signed', () => {
  const { W, ctx, me, targets } = world();
  const p = targets.find((x) => !live.sellerStance(W, x, me).notForSale);
  const st = live.sellerStance(W, p, me);
  const r = live.liveBid(W, ctx, { pid: p.id, to: me, fee: Math.round(st.ask * 1.05 / 1e4) * 1e4 });
  assert.equal(r.offer.status, 'agreed');
  const m = W.inbox.find((x) => x.kind === 'contractTalk' && x.refs.offerId === r.offer.id);
  assert.ok(m, 'blocking message created');
  assert.equal(m.subject, `Sözleşme görüşmesi: ${p.name}`);
  assert.equal(m.stop, true); assert.equal(m.block, 'terms');
  assert.equal(T.blockingMail(W)?.id, m.id);
  // Devam (the game loop) refuses to move a day
  const fake = { W, useCareer: true, pending: [] };
  const stop = drain(Game.prototype.continueGen.call(fake, { ignoreOnboarding: true }));
  assert.equal(stop.stop, 'mail'); assert.equal(stop.blocked, true); assert.equal(stop.days, 0); assert.equal(stop.mail.id, m.id);
  assert.equal(W.date, '2026-07-01');
  // contract talks with the agent: counter first, then meet the (moved) demand
  const s = T.startTerms(W, ctx, r.offer.id); assert.ok(s.ok, s.msg);
  const t = s.talk; const d0 = { ...t.demand };
  const c1 = contracts.propose(W, ctx, t.id, { ...d0, wage: Math.round(d0.wage * 0.9), years: Math.max(1, d0.years - 2), agentFee: Math.round(d0.agentFee * 0.8) });
  if (c1.status === 'counter') {
    assert.ok(c1.demand.wage <= d0.wage && c1.demand.wage >= d0.wage * 0.9 - 1, 'agent moves toward us on wage');
    assert.ok(Array.isArray(c1.changes) && c1.changes.length > 0, 'counter lists what moved');
    assert.ok(T.blockingMail(W), 'still blocked mid-talks');
  }
  const t2 = W.career.talks[t.id];
  if (t2.status === 'open') {
    const ok = contracts.propose(W, ctx, t.id, { ...t2.demand, wage: Math.round(t2.demand.wage * 1.05) });
    assert.equal(ok.status, 'accepted');
    const f = live.afterTalk(W, ctx, t.id, ok);
    assert.ok(['done', 'waiting', 'medical', 'collapsed'].includes(f.deal), f.deal);
    if (f.deal === 'medical') live.medicalChoice(W, ctx, r.offer.id, 'proceed');
    if (W.transfers.offers[r.offer.id].status === 'done') assert.equal(W.players[p.id].clubId, me);
  }
  assert.equal(T.blockingMail(W), null, 'Devam free again');
  assert.equal(W.inbox.find((x) => x.id === m.id).done, true);
});

test('agent walks out or the user cancels: the deal is released with news and Devam is free', () => {
  const { W, ctx, me, targets } = world();
  const ok = targets.filter((x) => !live.sellerStance(W, x, me).notForSale);
  // walk-out
  const a = ok[0]; const ra = live.liveBid(W, ctx, { pid: a.id, to: me, fee: live.sellerStance(W, a, me).ask * 1.1 });
  assert.equal(ra.offer.status, 'agreed');
  const sa = T.startTerms(W, ctx, ra.offer.id); assert.ok(sa.ok);
  const w = contracts.propose(W, ctx, sa.talk.id, { ...sa.talk.demand, wage: Math.round(sa.talk.demand.wage * 0.3), agentFee: 0 });
  assert.equal(w.status, 'walked');
  const fa = live.afterTalk(W, ctx, sa.talk.id, w);
  assert.equal(fa.deal, 'collapsed');
  assert.ok(W.news.some((n) => n.title === `${a.name} transferi gerçekleşmedi`));
  // cancel
  const b = ok[1]; const rb = live.liveBid(W, ctx, { pid: b.id, to: me, fee: live.sellerStance(W, b, me).ask * 1.1 });
  assert.equal(rb.offer.status, 'agreed');
  assert.ok(T.blockingMail(W));
  const c = live.cancelDeal(W, ctx, rb.offer.id); assert.ok(c.ok);
  assert.equal(W.transfers.offers[rb.offer.id].status, 'collapsed');
  assert.equal(T.blockingMail(W), null);
  assert.notEqual(W.players[b.id].clubId, me);
});

test('accepting a counter also opens the blocking message; closing the screen leaves the counter for 3 days', () => {
  const { W, ctx, me, targets } = world();
  const p = targets.find((x) => !live.sellerStance(W, x, me).notForSale);
  const r = live.liveBid(W, ctx, { pid: p.id, to: me, fee: Math.round(live.sellerStance(W, p, me).ask * 0.8 / 1e4) * 1e4 });
  assert.equal(r.offer.status, 'countered');
  const n = W.inbox.length;
  assert.ok(live.liveLeave(W, ctx, r.offer.id).ok);
  assert.equal(W.inbox.length, n + 1); assert.equal(W.inbox[n].stop, false);
  assert.equal(r.offer.respondOn, '2026-07-04');
  const acc = live.liveAccept(W, ctx, r.offer.id);
  assert.ok(acc.ok, acc.msg);
  assert.equal(W.transfers.offers[r.offer.id].status, 'agreed');
  assert.ok(T.blockingMail(W));
});

test('player-plus-cash: the swapped player moves to the seller on completion', () => {
  const { W, ctx, me, targets } = world();
  const p = targets[2]; const seller = p.clubId;
  const q = W.players[W.clubs[me].squad.find((id) => W.players[id].pos[0] === p.pos[0]) ?? W.clubs[me].squad[5]];
  const o = { id: 'oswap', pid: p.id, to: me, from: seller, kind: 'transfer', fee: 1e6, instalments: null, addons: [], sellOn: null, swap: { pid: q.id, value: 2e6 }, buyerUser: true, history: [], terms: null };
  W.transfers.offers[o.id] = o;
  assert.ok(T.offerWorth(W, o, p) > 1e6 + 1.5e6, 'swap counts in the worth');
  const res = T.complete(W, ctx, o);
  assert.ok(res.ok, res.msg);
  assert.equal(W.players[p.id].clubId, me);
  assert.equal(q.clubId, seller);
  assert.ok(W.clubs[seller].squad.includes(q.id) && !W.clubs[me].squad.includes(q.id));
});

test('selling: an AI bid is countered live — accept within its limit, improve, or walk away', () => {
  const { W, ctx, me } = world();
  const mine = W.clubs[me].squad.map((id) => W.players[id]).filter((p) => p.ca > 80);
  const buyer = Object.values(W.clubs).find((c) => c.id !== me && c.rep > 50);
  const bid = (p) => { const v = playerValue(W, p); const r = T.makeOffer(W, ctx, { pid: p.id, to: buyer.id, kind: 'transfer', fee: Math.round(v * 0.9), maxFee: v * 1.3 }); assert.ok(r.ok, r.msg); return r.offer; };
  const o1 = bid(mine[0]); const v1 = playerValue(W, mine[0]);
  const a = live.liveSellerCounter(W, ctx, o1.id, v1 * 1.2);
  assert.equal(a.action, 'accept'); assert.equal(o1.status, 'agreed'); assert.ok(o1.fee >= v1 * 1.19);
  const o2 = bid(mine[1]); const v2 = playerValue(W, mine[1]);
  const b = live.liveSellerCounter(W, ctx, o2.id, v2 * 1.6);
  assert.equal(b.action, 'improve'); assert.ok(o2.fee > v2 * 0.9 && o2.fee <= v2 * 1.3 + 1, `improved to ${o2.fee}`); assert.equal(o2.status, 'pending');
  const o3 = bid(mine[2]); const c = live.liveSellerCounter(W, ctx, o3.id, playerValue(W, mine[2]) * 4);
  assert.equal(c.action, 'walk'); assert.equal(o3.status, 'withdrawn');
});

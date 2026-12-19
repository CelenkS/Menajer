// T4: starting a career out of work ("Boşta başla"): reputation, job market, approaches, applications, the hire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDays } from '../src/career/sandbox.js';
import * as jobs from '../src/career/jobs.js';
import * as fam from '../src/career/familiarity.js';
import { ACTIONS, sel } from '../src/career/api.js';

/** Sandbox career with no club; the manager is a wizard-made person (human, playing past) unless `raw`. */
function unemployed({ seed = 7, lic = 'b', past = 'semi', raw = false, rep = 30 } = {}) {
  const { W, ctx } = createWorld({ seed, userRep: rep, licence: lic });
  const me = W.people[W.me.personId];
  if (!raw) { me.human = true; me.bg = { playedAt: past }; }
  return { W, ctx, me };
}
const game = (W, ctx) => ({ W, __careerCtx: { W, ...ctx } });
const openOffers = (W) => (W.career.jobOffers || []).filter((o) => o.status === 'open');

test('an unemployed start takes its reputation from licence and playing past and has jobs within reach on day one', () => {
  // Arrange
  const runs = [7, 8, 9].map((seed) => unemployed({ seed }));
  // Act
  for (const r of runs) runDays(r.W, r.ctx, 1);
  const views = runs.map((r) => sel.unemployed(r.W));
  // Assert
  assert.deepEqual([['none', 'none'], ['b', 'semi'], ['pro', 'intl']].map(([l, p]) => jobs.startRep(l, p)), [22, 32, 45]);
  for (const [i, v] of views.entries()) {
    assert.equal(v.unemployed, true); assert.equal(v.rep, 32); assert.ok(runs[i].W.me.jobStart);
    assert.ok(['open', 'offers'].includes(v.state), v.state);
    assert.ok(v.market.reachable >= 2, `reachable jobs ${v.market.reachable}`);
    const m = sel.jobMarket(runs[i].W, { reachable: true });
    assert.ok(m.rows.every((r) => r.rep <= (r.tier === 1 ? v.reach.maxRepTop : v.reach.maxRep) && r.reasonText), 'reachable jobs are within his reach');
    assert.ok(runs[i].W.inbox.some((x) => x.subject === 'İş arıyorsunuz'));
  }
});

test('days advance with no club: news, inbox and the market keep working; a newcomer only hears from small clubs', () => {
  // Arrange: three worlds (one seed swings 30–80 days with a job in reach and 1–6 approaches; the totals are stable)
  let offers = 0, totMs = 0, withJob = 0; const offerReps = []; let W, ctx, reach;
  for (const seed of [8, 9, 10]) {
  ({ W, ctx } = unemployed({ seed }));
  reach = () => sel.unemployed(W).reach.maxRep;
  // Act: 90 days, every offer declined
  for (let d = 0; d < 90; d++) {
    const t = Date.now(); runDays(W, ctx, 1); totMs += Date.now() - t;
    if (sel.jobMarket(W).reachable) withJob++;
    for (const o of openOffers(W)) { offers++; offerReps.push(W.clubs[o.clubId].rep); assert.equal(ACTIONS['job.reject'].run(game(W, ctx), { offerId: o.id }).ok, true); }
  }
  const v = sel.unemployed(W);
  // Assert (per world)
  assert.equal(W.me.clubId, null); assert.equal(v.unemployed, true); assert.equal(v.days, 90);
  assert.ok(W.news.filter((n) => n.kind === 'jobVacancy').length >= 3, 'vacancies make the news');
  }
  // Assert (both worlds)
  assert.ok(offers >= 2, `offers in 3×90 days: ${offers}`);
  assert.ok(offerReps.every((r) => r <= reach()), `offers from clubs he can reach: ${offerReps.join(',')}`);
  assert.ok(offerReps.every((r) => r < 55), 'no big club offers a newcomer a job');
  assert.ok(withJob >= 108, `a job within reach on ${withJob} of 270 days (the market stays alive while he waits)`);
  // the sandbox's own matchdays (whole world) can pass 150 ms under machine load, with or without a club; the average is the budget here
  assert.ok(totMs / 270 < 75, `average day ${(totMs / 270).toFixed(1)} ms`);
});

test('apply, the club decides, accept: contract, the predecessor\'s system and the new-job familiarity reset', () => {
  // Arrange: a club may well pick another candidate, so up to three newcomers try (each in his own world)
  let W, ctx, me, applied, offer = null;
  for (const seed of [9, 7, 8]) {
    ({ W, ctx, me } = unemployed({ seed }));
    runDays(W, ctx, 1);
    // Act: apply everywhere he can, decline approaches, wait for an answer to an application
    for (const r of sel.jobMarket(W, { reachable: true }).rows) assert.equal(ACTIONS['job.apply'].run(game(W, ctx), { clubId: r.clubId }).ok, true);
    applied = sel.unemployed(W);
    for (let d = 0; d < 60 && !offer; d++) {
      runDays(W, ctx, 1);
      offer = sel.unemployed(W).offers.find((o) => o.via === 'application') || sel.unemployed(W).offers[0] || null;
    }
    if (offer) break;
  }
  assert.ok(offer, 'an offer within 60 days in one of three worlds');
  const r = ACTIONS['job.accept'].run(game(W, ctx), { offerId: offer.offerId });
  const club = W.clubs[offer.clubId];
  const f0 = fam.evaluate(W, club.id).overall;
  runDays(W, ctx, 14);
  const f14 = fam.evaluate(W, club.id).overall;
  // Assert
  assert.equal(applied.state, 'waiting'); assert.ok(applied.applications.length >= 2);
  assert.ok(r.ok, r.error);
  assert.equal(W.me.clubId, club.id); assert.equal(club.managerId, me.id); assert.ok(me.contract && me.contract.until > W.date);
  assert.equal(club.tactics.slots.filter((s) => s.pid != null).length, 11, 'he inherits a full XI');
  assert.ok(f0 >= 40 && f0 < 60, `day one familiarity with the predecessor's system ${f0.toFixed(1)}`);
  assert.ok(f14 > f0 + 5, `learning under the new manager ${f14.toFixed(1)}`);
  assert.deepEqual(sel.unemployed(W), { unemployed: false, clubId: club.id });
  assert.ok(openOffers(W).length === 0, 'other offers void');
  assert.ok(W.inbox.some((x) => /ailesine hoş geldiniz/.test(x.subject)));
});

test('withdrawing an application and rejecting an offer', () => {
  // Arrange
  const { W, ctx } = unemployed({ seed: 7 });
  runDays(W, ctx, 1);
  const row = sel.jobMarket(W, { reachable: true }).rows.find((x) => x.status === 'open');
  // Act
  const a = ACTIONS['job.apply'].run(game(W, ctx), { clubId: row.clubId });
  const again = ACTIONS['job.apply'].run(game(W, ctx), { clubId: row.clubId });
  const w = ACTIONS['job.withdraw'].run(game(W, ctx), { clubId: row.clubId });
  const w2 = ACTIONS['job.withdraw'].run(game(W, ctx), { clubId: row.clubId });
  // Assert
  assert.equal(a.ok, true); assert.match(again.error, /Zaten/);
  assert.equal(w.ok, true); assert.match(w2.error, /başvurunuz yok/);
  assert.equal(sel.jobMarket(W).rows.find((x) => x.clubId === row.clubId).applied, false);
});

test('no job within reach: "İş bulunamadı" with tips', () => {
  // Arrange: no licence and no reputation; even the smallest club needs more
  const { W, ctx } = unemployed({ raw: true, rep: 3, lic: 'none' });
  // Act
  runDays(W, ctx, 1);
  const v = sel.unemployed(W);
  // Assert
  assert.equal(v.state, 'none'); assert.equal(v.headline, 'İş bulunamadı');
  assert.equal(v.empty.title, 'İş bulunamadı'); assert.ok(v.empty.tips.length >= 2);
  assert.equal(v.market.reachable, 0); assert.ok(v.market.total >= 1, 'other jobs are still listed');
  assert.ok(sel.jobMarket(W).rows.every((r) => r.chance.k === 'none' && !r.canApply));
});

test('a career created without a club in T1\'s world starts its job search on the first day', { timeout: 300000 }, async () => {
  // Arrange
  const { newCareer } = await import('../src/game/game.js');
  const { openStore } = await import('../src/core/store.js');
  const { loadData } = await import('../src/world/data.js');
  const game1 = await newCareer({ mode: 'virtual', seed: 5, manager: { name: 'Test Hoca', nat: 'TR', lic: 'b', past: 'semi' }, store: await openStore({ backend: 'memory' }), slot: 's1', data: await loadData() });
  const W = game1.W;
  // Act
  let r = null;
  for (let i = 0; i < 10 && !(r && r.mail && r.mail.kind === 'jobOffer'); i++) { r = game1.continue({ maxDays: 30 }); if (r.mail) r.mail.read = true; }
  const v = sel.unemployed(W);
  // Assert
  assert.equal(W.me.clubId, null);
  assert.equal(W.people[W.me.personId].rep, jobs.startRep('b', 'semi'));
  assert.equal(r.mail.kind, 'jobOffer', 'a club gets in touch');
  assert.equal(v.state, 'offers'); assert.ok(v.offers[0].rep <= v.reach.maxRep);
});

// T4 career text layer: context-aware press conferences, no repetition across a season, balanced effects,
// dressing-room team talks with fading repetition, and the manager job-market news feed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDay } from '../src/career/sandbox.js';
import * as press from '../src/career/press.js';
import * as teamtalk from '../src/career/teamtalk.js';
import * as jobs from '../src/career/jobs.js';
import { S } from '../src/career/text.js';
import '../src/career/lines-tr.js';

const seasonOfConferences = () => {
  const { W, ctx } = createWorld({ seed: 21, userClubId: 1005, userRep: 60, licence: 'a' });
  const myId = W.me.clubId; const out = [];
  const myFixtures = Object.values(W.fixtures).filter((f) => f.home === myId || f.away === myId).sort((a, b) => (a.date < b.date ? -1 : 1));
  const last = myFixtures[myFixtures.length - 1].date;
  while (W.date <= last) {
    const played = myFixtures.find((f) => f.date === W.date);
    runDay(W, ctx);
    if (played && played.result) {
      const pc = press.conference(W, ctx, 'post', played.id);
      out.push({ f: played, pc, facts: press.matchFacts(W, myId, played) });
    }
  }
  return { W, ctx, out };
};

test('post-match press over a full season: no question repeats, topics follow the result', () => {
  // Arrange + Act
  const { out } = seasonOfConferences();
  // Assert: every match had a conference with questions
  assert.ok(out.length >= 20, 'matches ' + out.length);
  const texts = out.flatMap((x) => x.pc.qs.map((q) => q.q));
  assert.equal(new Set(texts).size, texts.length, 'a question text was asked twice in one season');
  assert.ok(out.every((x) => x.pc.qs.length >= 1));
  // topics follow the context: a heavy defeat is asked about, a derby is asked about, wins are never treated as losses
  const lossTopics = ['agirYenilgi', 'zayifaYenilgi', 'yenilgi', 'derbiYenilgi', 'kotuSeriSurdu', 'yonetimSonrasi', 'kupaElendi', 'sakatlikKriziPost'];
  for (const x of out) {
    const topics = x.pc.qs.map((q) => q.topic);
    if (x.facts.gf > x.facts.ga) assert.ok(!topics.some((t) => lossTopics.includes(t)), 'win asked as a loss: ' + topics);
    if (x.facts.ga - x.facts.gf >= 3 && !x.pc.ctx.derby) assert.ok(topics.includes('agirYenilgi'), 'heavy defeat not asked: ' + topics);
  }
  const distinct = new Set(out.flatMap((x) => x.pc.qs.map((q) => q.topic)));
  assert.ok(distinct.size >= 8, 'topic variety ' + distinct.size);
});

test('late winner and comeback are read from match events', () => {
  // Arrange: a 2-1 win with the winner in the 90th minute after trailing
  const { W } = createWorld({ seed: 5, userClubId: 1005 });
  const f = { id: 1, home: 1005, away: 1006, date: W.date, result: { hg: 2, ag: 1, ev: [{ t: 'g', m: 10, side: 'a', p: 1 }, { t: 'g', m: 60, side: 'h', p: 2 }, { t: 'g', m: 90, side: 'h', p: 3 }] } };
  // Act
  const facts = press.matchFacts(W, 1005, f);
  // Assert
  assert.equal(facts.late, true); assert.equal(facts.comeback, true); assert.equal(facts.dakika, '90');
  const awayView = press.matchFacts(W, 1006, f);
  assert.equal(awayView.late, true); assert.equal(awayView.gf, 1);
});

test('new press answers are balanced: every answer costs something somewhere or is modest', () => {
  // Arrange
  const D = S().data.press;
  const topics = ['sureSikayet', 'seriMaglubiyet', 'agirYenilgiSonrasi', 'buyukGalibiyetSonrasi', 'sonDakikaSonrasi', 'baskanBaskisi'].map((k) => D.pre[k])
    .concat(['sureSikayetPost', 'seriSurdu', 'kotuSeriSurdu', 'sakatlikKriziPost', 'baskiAltindaGalibiyet', 'soylentiPost'].map((k) => D.post[k]));
  // Act + Assert
  for (const T of topics) {
    assert.ok(T, 'topic registered');
    for (const q of T.qs) {
      const sums = q.a.map(([, , e]) => { const fx = S().effects(e, { oyuncuId: 1 }); return ['team', 'board', 'fans', 'media', 'harmony'].reduce((s, k) => s + (fx[k] || 0), 0) + (fx.pl ? fx.pl[1] : 0); });
      for (const [, , e] of q.a) { const neg = /-\d/.test(e); const fx = S().effects(e, { oyuncuId: 1 }); const tot = ['team', 'board', 'fans', 'media', 'harmony'].reduce((s, k) => s + Math.max(0, fx[k] || 0), 0); assert.ok(neg || tot <= 6, 'one-sided answer: ' + e); }
      assert.ok(Math.max(...sums) - Math.min(...sums) <= 16, 'spread too wide');
    }
  }
});

test('team talk: personalities react differently and the same speech fades when repeated', () => {
  // Arrange
  const { W, ctx } = createWorld({ seed: 9, userClubId: 1005 });
  const o = teamtalk.options(W, 'pre');
  assert.ok(o && o.options.length >= 3, 'options');
  const key = o.options[0].k;
  // Act
  const first = teamtalk.give(W, ctx, 'pre', key);
  teamtalk.give(W, ctx, 'pre', key); teamtalk.give(W, ctx, 'pre', key);
  const fourth = teamtalk.give(W, ctx, 'pre', key);
  // Assert
  assert.ok(first.ok && first.reactions.length >= 11);
  assert.ok(new Set(first.reactions.map((r) => r.v)).size >= 3, 'everyone reacted the same');
  const mag = (r) => r.reactions.reduce((s, x) => s + Math.abs(x.v), 0);
  assert.ok(mag(fourth) < mag(first), 'repetition did not fade: ' + mag(first) + ' → ' + mag(fourth));
  assert.equal(fourth.repeated, 3);
  assert.ok(W.career.talkHints && Object.keys(W.career.talkHints).length >= 1);
});

test('job market news: vacancies get a shortlist, rumours link the user only to clubs his reputation reaches', () => {
  // Arrange: unemployed low-reputation manager vs a high-reputation one
  const low = createWorld({ seed: 13, userClubId: null, userRep: 20, licence: 'b' });
  const high = createWorld({ seed: 13, userClubId: null, userRep: 80, licence: 'pro' });
  const linked = (w) => {
    for (let i = 0; i < 12; i++) jobs.monthlyRumours(w.W, w.ctx);
    return (w.W.career.userLinks || []).map((l) => w.W.clubs[l.clubId].rep);
  };
  // Act
  const lo = linked(low), hi = linked(high);
  // Assert
  assert.ok(lo.every((r) => r < 50), 'low-rep manager linked to rep ' + Math.max(...lo));
  assert.ok(hi.length >= 1 && Math.max(...hi) > Math.max(0, ...lo), 'high-rep manager not linked upward');
  // a vacancy gets a shortlist story after a few days
  const { W, ctx } = high; const club = Object.values(W.clubs).find((c) => c.rep >= 60 && c.managerId != null);
  W.people[club.managerId].clubId = null; club.managerId = null; jobs.openVacancy(W, ctx, club.id, 'sacked');
  for (let i = 0; i < 4; i++) runDay(W, ctx);
  const v = W.career.vacancies[club.id];
  assert.ok(!v || v.listed, 'shortlist not published');
  assert.ok((W.news || []).some((n) => n.kind === 'jobRumour' || n.kind === 'jobVacancy'));
});

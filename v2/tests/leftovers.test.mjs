// Leftover fixes: kick-off possession reads 50/50 (never 0/100) and stays hidden until enough ball time is sampled,
// the calendar's key dates include past days, the offer screen's acceptance meter uses the live-talk rules, the
// selling director's line names what the counter actually changed, and staff briefings are written in English when
// the interface language is English. (The deadline-day clock held by contract talks is checked in the browser.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch } from '../src/match/engine.js';
import { makeTeam } from './match-fixtures.mjs';
import { statPairs } from '../src/render/hud.js';
import { keyDates } from '../src/game/selectors.js';
import { createWorld } from '../src/career/sandbox.js';
import * as live from '../src/career/live-nego.js';
import * as T from '../src/career/transfers.js';
import { newCareer } from '../src/game/game.js';
import { openStore } from '../src/core/store.js';
import { loadData } from '../src/world/data.js';

test('possession at kick-off is 50/50 and the share waits for enough ball time', () => {
  // Arrange
  const m = createMatch({ home: makeTeam(12, 'lh', { id: 1 }), away: makeTeam(12, 'la', { id: 2 }), seed: 5 });
  // Act: the first tenth of a second (kick-off, nobody has had the ball yet)
  m.step(0.1);
  // Assert
  assert.deepEqual(m.state.possPct, [50, 50]);
  for (let i = 0; i < 1200; i++) m.step(0.1);
  assert.ok(m.state.possN > 20, 'ball time sampled');
  assert.equal(m.state.possPct[0] + m.state.possPct[1], 100);
  // the HUD/stat rows read "–" while the adapter leaves possession unset, real numbers after
  const early = statPairs([{ stats: { poss: null, passes: 3, passOk: 3 } }, { stats: { poss: null, passes: 1, passOk: 1 } }]);
  assert.equal(early.find((r) => r.k === 'poss').fa, '–');
  assert.equal(early.find((r) => r.k === 'passPct').fa, '%100');
});

test('calendar key dates can start in the past', () => {
  // Arrange: a calendar with a league start, transfer windows and an international break; today is 20 days later
  const W = { date: '2026-08-28', me: { clubId: 1 }, clubs: { 1: { country: 'EN' } },
    cal: { leagueStart: '2026-08-08', windows: { '*': { summer: { close: '2026-09-01' }, winter: { open: '2027-01-01', close: '2027-02-01' } } }, intl: [{ start: '2026-08-31', name: 'Eylül milli arası' }], winter: {}, youthIntake: { EN: '2027-03-01' } } };
  // Act
  const fromToday = keyDates(W, 30);
  const fromPast = keyDates(W, 40, '2026-08-01');
  // Assert
  assert.ok(!fromToday.some((k) => k.date < W.date), 'default: from today on');
  assert.deepEqual(fromToday.map((k) => k.kind), ['intl', 'deadline']);
  assert.ok(fromPast.some((k) => k.kind === 'league' && k.date === '2026-08-08'), 'the past league start is listed');
});

function sandbox(seed = 21) {
  const { W, ctx } = createWorld({ seed, userClubId: 1005, userRep: 60, licence: 'a' });
  const me = W.me.clubId;
  Object.assign(W.clubs[me].finance, { transferBudget: 5e8, balance: 5e8, wageBudget: 5e7 });
  const targets = Object.values(W.players).filter((p) => p.clubId != null && p.clubId !== me && W.clubs[p.clubId].rep < W.clubs[me].rep - 5 && p.ca > 95 && !p.inj).slice(0, 14);
  return { W, ctx, me, targets };
}

test('offer meter (bidOutlook) agrees with the club\'s live answer', () => {
  const { W, ctx, me, targets } = sandbox();
  let checked = 0;
  for (const p of targets) {
    const st = live.sellerStance(W, p, me);
    for (const k of [0.3, 0.8, 1.02]) {
      const fee = Math.round(st.ask * k / 1e4) * 1e4;
      // Act
      const lo = live.bidOutlook(W, { pid: p.id, to: me, fee });
      const r = live.liveBid(W, ctx, { pid: p.id, to: me, fee });
      // Assert: certain outcomes match exactly; the meter's demand is the club's current one
      assert.ok(lo.ask > 0 && lo.round >= 1);
      if (lo.outcome === 'accept' || lo.outcome === 'release') assert.equal(r.offer.status, 'agreed', `${p.name} ${k}`);
      if (lo.outcome === 'end' && !lo.ending) assert.equal(r.offer.status, 'rejected', `${p.name} ${k}: insult ends talks`);
      if (lo.chance === 0) assert.notEqual(r.offer.status, 'agreed', `${p.name} ${k}: no chance, no deal`);
      checked++;
      if (r.offer.status !== 'countered') break;
    }
    // close whatever is open so the next player starts clean
    for (const o of Object.values(W.transfers.offers)) if (o.pid === p.id && ['countered', 'pending'].includes(o.status)) live.liveWalk(W, ctx, o.id);
  }
  assert.ok(checked >= 10, `checked ${checked}`);
});

test('director lines name only what the counter changed', () => {
  const { W, ctx, me, targets } = sandbox(33);
  let n = 0;
  for (const p of targets) {
    const st = live.sellerStance(W, p, me);
    // a bid with a low upfront share and large add-ons gives the club things to ask for
    const fee = Math.round(st.ask * 0.82 / 1e4) * 1e4;
    const r = live.liveBid(W, ctx, { pid: p.id, to: me, fee, instalments: { n: 36, upfront: 0.2 }, addons: [{ k: 'apps', n: 25, amount: Math.round(fee * 0.3) }] });
    const o = r.offer; if (o.status !== 'countered' || !o.counter) continue;
    const txt = o.live.text || ''; const c = o.counter; n++;
    const upfrontUp = !!(c.instalments && c.instalments.upfront > 0.2);
    const sellOn = !!(c.sellOn && !o.sellOn);
    assert.equal(/[Pp]eşinat/.test(txt), upfrontUp, `upfront: "${txt}"`);
    assert.equal(/satıştan/.test(txt), sellOn, `sell-on: "${txt}"`);
    if (/Bonservis rakamı bizim için tamam/.test(txt)) assert.ok(c.fee <= fee, `"fee is fine" but the fee rose: ${txt}`);
    if (c.fee > fee && r.view.action === 'counter') assert.match(txt, /rakamımız|altında/, `fee rose, the line should name it: ${txt}`);
    live.liveWalk(W, ctx, o.id);
  }
  assert.ok(n >= 4, `counters seen ${n}`);
});

test('staff briefings are written in English when the interface is English', { timeout: 300000 }, async () => {
  // Arrange
  const data = await loadData();
  const store = await openStore({ backend: 'memory' });
  const game = await newCareer({ mode: 'virtual', seed: 5, store, slot: 'en1', data, manager: { name: 'Test', nat: 'EN' } });
  const W = game.W; W.ui.onboarding.done = true;
  if (W.me.clubId == null) return;
  const n0 = W.inbox.length, d0 = W.date;
  const prev = globalThis.MJ_LANG; globalThis.MJ_LANG = 'en';
  try {
    // Act
    while ((Date.parse(W.date) - Date.parse(d0)) / 864e5 < 21) { const x = game.continue({ maxDays: 7, autoMatch: true }); if (x.mail) x.mail.read = true; }
  } finally { globalThis.MJ_LANG = prev; }
  // Assert
  const kinds = new Set(['trainingNote', 'preview', 'matchReport', 'health', 'league', 'youth', 'fans']);
  const mails = W.inbox.slice(n0).filter((m) => kinds.has(m.kind));
  assert.ok(mails.length >= 5, `briefings ${mails.length}`);
  const TR = /\b(Hocam|maç|için|sakat|antrenman|puan|sıra|Taraftar|haftanın|oyuncu|gol)\b/i;
  for (const m of mails) { assert.ok(!TR.test(m.subject), `subject: ${m.subject}`); assert.ok(!TR.test(m.body), `${m.kind}: ${m.body}`); assert.ok(!/undefined|NaN|null/.test(m.body), m.body); }
});

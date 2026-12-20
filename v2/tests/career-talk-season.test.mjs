// One-to-one player talks (topics, options, personality-aware replies, morale), the season review view and the
// national-teams view used by the UI (career/season-review.js, season/intl-view.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/career/sandbox.js';
import * as morale from '../src/career/morale.js';
import { addDays } from '../src/career/util.js';
import { S } from '../src/career/text.js';
import '../src/career/lines-tr.js';
import { seasonReview, pendingReview, markReviewSeen, clubHonours, reviewSeasons } from '../src/career/season-review.js';
import { intlScreen, playerIntl, homeNation } from '../src/season/intl-view.js';

const world = () => createWorld({ seed: 7, userClubId: 1005, userRep: 60, licence: 'a' });
const squad = (W) => W.clubs[W.me.clubId].squad.map((id) => W.players[id]);

test('talk: nine topics from the script, every topic and option is accepted and answered', () => {
  const { W, ctx } = world();
  const p = squad(W).find((x) => !(x.inj && x.inj.until > W.date));
  const topics = morale.talkTopics(W, p.id);
  assert.deepEqual(topics.map((t) => t.k), ['praise', 'criticism', 'playingTime', 'contract', 'transferRequest', 'discipline', 'injuryReturn', 'role', 'mood']);
  assert.equal(topics.find((t) => t.k === 'injuryReturn').ok, false, 'a fit player has no injury talk');
  for (const t of topics) {
    if (!t.ok) continue;
    const opts = morale.talkOptions(W, p.id, t.k);
    assert.ok(opts.length >= 2, `${t.k} has options`);
    for (const o of opts) {
      assert.ok(o.k && o.n && typeof o.t === 'string' && o.t.length > 10 && !/[{}]/.test(o.t), `${t.k}.${o.k} is a filled sentence`);
      const save = JSON.stringify({ m: p.morale, h: p.happy, con: p.con, listed: p.listed, pr: W.career.promises || [] });
      const r = morale.talk(W, ctx, p.id, t.k, o.k);
      assert.equal(r.ok, true, `${t.k}.${o.k}: ${r.msg}`);
      assert.ok(typeof r.v === 'number' && typeof r.reply === 'string' && r.reply.length > 3 && r.label, `${t.k}.${o.k} answered`);
      assert.equal(r.morale.after - r.morale.before, r.morale.d);
      // undo, so every option starts from the same state (and the weekly limit does not block the next one)
      const s = JSON.parse(save); p.morale = s.m; p.happy = s.h; p.con = s.con; p.listed = s.listed; W.career.promises = s.pr;
    }
  }
});

test('talk: personality and form decide the reaction; one talk a week', () => {
  const { W, ctx } = world();
  const [a, b] = squad(W).filter((x) => !(x.inj && x.inj.until > W.date));
  // a calm professional with poor form vs a hothead with poor form, same "hard criticism"
  Object.assign(a.hid, { prof: 18, temp: 16, pres: 14 }); Object.assign(b.hid, { prof: 6, temp: 3, pres: 14 });
  a.form = 6.0; b.form = 6.0; a.morale = 60; b.morale = 60;
  let pro = 0, hot = 0;
  for (let i = 0; i < 6; i++) {
    a.happy = {}; b.happy = {}; a.morale = 60; b.morale = 60;
    pro += morale.talk(W, ctx, a.id, 'criticism', 'hard').v; hot += morale.talk(W, ctx, b.id, 'criticism', 'hard').v;
  }
  assert.ok(pro > hot + 30, `professional takes criticism better (${pro} vs ${hot})`);
  // praise lifts morale when the form backs it up
  a.happy = {}; a.form = 7.4; a.morale = 50;
  const r = morale.talk(W, ctx, a.id, 'praise', 'warm');
  assert.ok(r.v > 0 && r.morale.after > 50, 'deserved praise raises morale');
  // a second talk in the same week is refused, and the topics say so
  const again = morale.talk(W, ctx, a.id, 'mood', 'ask');
  assert.equal(again.ok, false);
  assert.ok(morale.talkTopics(W, a.id).every((t) => !t.ok && /görüştünüz/.test(t.why)));
  W.date = addDays(W.date, 8);
  assert.equal(morale.talk(W, ctx, a.id, 'mood', 'ask').ok, true);
  // personality-specific replies exist and are used (hothead line for a hothead)
  const hotLines = S().talk.reply('criticism', -10, { player: { name: 'X Y', age: 25, ps: { tmp: 3, prof: 10, prs: 10, amb: 10, loy: 10 }, a: {} } }, () => 0.1);
  assert.ok(['Bu tonla konuşmanızı kabul etmiyorum hocam.', 'Herkesin sorununu bana mı yüklüyorsunuz?'].includes(hotLines), hotLines);
});

test('talk: role options change the squad status, captaincy, promises are made once', () => {
  const { W, ctx } = world();
  const p = squad(W).find((x) => x.con && x.con.role === 'rotation');
  const r = morale.talk(W, ctx, p.id, 'role', 'up');
  assert.equal(r.ok, true); assert.equal(p.con.role, 'first'); assert.equal(r.roleName, 'İlk 11');
  const q = squad(W).find((x) => x !== p && !(x.inj && x.inj.until > W.date));
  assert.equal(morale.talk(W, ctx, q.id, 'role', 'captain').ok, true);
  assert.equal(W.clubs[W.me.clubId].captainId, q.id);
  assert.ok(!morale.talkOptions(W, q.id, 'role').some((o) => o.k === 'captain'), 'no captaincy offer to the captain');
  const z = squad(W).find((x) => x !== p && x !== q && !(x.inj && x.inj.until > W.date));
  const pr = morale.talk(W, ctx, z.id, 'playingTime', 'promise4');
  assert.equal(pr.ok, true); assert.ok(pr.promise && pr.promise.until, 'a promise with a deadline');
  assert.ok(!morale.talkOptions(W, z.id, 'playingTime').some((o) => o.promise), 'no second promise while one is open');
  assert.equal(morale.talk(W, ctx, z.id, 'nope', 'x').ok, false);
});

/** A small finished season: two clubs in a league, awards, a retirement, a youth intake, finance history. */
function seasonWorld() {
  const W = {
    date: '2027-06-30', season: 2026, me: { clubId: 1, personId: 50, startSeason: 2026 }, ui: {},
    countries: { TR: { name: 'Türkiye', leagues: [10], conf: 'EU' }, DE: { name: 'Almanya', leagues: [], conf: 'EU' } },
    comps: { 10: { id: 10, key: 'TR1', kind: 'league', tier: 1, name: 'Süper Lig', country: 'TR' }, 11: { id: 11, key: 'TR-CUP', kind: 'cup', name: 'Türkiye Kupası', country: 'TR' } },
    clubs: {
      1: { id: 1, name: 'Bizimspor', country: 'TR', squad: [100, 101], youthSquad: [102], trophies: { 'TR-CUP': [2026] }, hist: [{ season: 2026, compKey: 'TR1', tier: 1, pos: 2, pts: 70 }],
        board: { confidence: 72, expectation: { k: 'top3', pos: 3, n: 3 }, vision: [{ k: 'cup', text: 'Kupada en az çeyrek final', met: true }], hist: [{ season: 2026, pos: 2, exp: 'top3', conf: 72 }] },
        finance: { history: [{ season: 2026, income: { gate: 5e6, tv: 8e6 }, spend: { wages: 9e6 }, totIn: 13e6, totOut: 9e6, balance: 20e6 }] } },
      2: { id: 2, name: 'Rakipspor', country: 'TR', squad: [200], youthSquad: [], trophies: { TR1: [2026] }, hist: [] },
      3: { id: 3, name: 'Üçüncüspor', country: 'TR', squad: [], youthSquad: [], trophies: {}, hist: [] },
    },
    players: {
      100: { id: 100, name: 'Ali Golcü', pos: ['ST'], born: '1998-01-01', nat: 'TR', clubId: 1, con: { until: '2027-06-30', role: 'first' }, stats: { 2026: { apps: 30, g: 18, a: 4, rSum: 2200, rN: 30 } }, ext: { intl: { caps: 12, goals: 5 } } },
      101: { id: 101, name: 'Veli Orta', pos: ['MC'], born: '2000-01-01', nat: 'DE', clubId: 1, con: { until: '2029-06-30', role: 'first' }, stats: { 2026: { apps: 28, g: 2, a: 9, rSum: 2000, rN: 28 } } },
      102: { id: 102, name: 'Genç Can', pos: ['DC'], born: '2011-01-01', nat: 'TR', clubId: 1, youthIntake: '2027-03-15', con: { until: '2030-06-30', role: 'youth' }, stats: {} },
      200: { id: 200, name: 'Rakip Yıldız', pos: ['AMC'], born: '1996-01-01', nat: 'TR', clubId: 2, con: { until: '2028-06-30', role: 'star' }, stats: { 2026: { apps: 33, g: 10, a: 12, rSum: 2500, rN: 33 } } },
    },
    people: { 50: { id: 50, name: 'Hoca Bey' } },
    career: { retired: [{ id: 999, name: 'Emekli Kaleci', date: '2027-06-29', clubId: 1 }], intakeStats: [{ season: 2026, clubId: 1, n: 1, golden: false }], talks: {}, seasonLog: [{ season: 2026, retired: 37 }] },
    history: {
      records: { 'mostPts:TR1': { pts: 74, clubId: 2, season: 2026 }, 'scorer:TR1': { playerId: 100, clubId: 1, n: 18, season: 2026 } },
      seasons: [{ season: 2026, label: '2026/27', moves: [[3, -1]],
        leagues: { TR1: { compId: 10, name: 'Süper Lig', champion: 2, runnerUp: 1, rows: [[2, 34, 23, 5, 6, 60, 30, 74], [1, 34, 21, 7, 6, 58, 31, 70], [3, 34, 3, 4, 27, 20, 70, 13]] } },
        cups: { 'TR-CUP': { compId: 11, name: 'Türkiye Kupası', winner: 1, runnerUp: 2 } }, continental: {},
        awards: { season: 2026, leagues: { 10: { topScorer: { playerId: 100, clubId: 1, n: 18 }, player: { playerId: 200, clubId: 2, avg: 7.58 }, manager: { personId: 50, clubId: 1, pos: 2 }, team: [100, 200, 999] } }, world: { boot: { playerId: 100, clubId: 1, n: 18 } } } }],
    },
    cal: { intl: [{ name: 'Eylül milli arası', start: '2026-08-31', end: '2026-09-09' }, { name: 'Mart milli arası', start: '2027-03-15', end: '2027-03-24' }] },
  };
  return W;
}

test('season review: table, board verdict, awards, squad changes, money; pending until seen; kept as a snapshot', () => {
  const W = seasonWorld();
  assert.equal(pendingReview(W), 2026);
  const v = seasonReview(W);
  assert.equal(v.clubName, 'Bizimspor');
  assert.equal(v.league.pos, 2); assert.equal(v.league.pts, 70); assert.equal(v.league.champion.name, 'Rakipspor');
  assert.equal(v.league.rows.find((r) => r.clubId === 3).move, -1, 'relegated club marked');
  assert.deepEqual(v.trophies, ['Türkiye Kupası']);
  assert.ok(v.cups.find((c) => c.key === 'TR-CUP').won);
  assert.equal(v.board.expectation, 'İlk üç'); assert.equal(v.board.verdict, 'good'); assert.equal(v.board.vision[0].met, true);
  const sc = v.awards.items.find((a) => a.k === 'topScorer');
  assert.equal(sc.name, 'Ali Golcü'); assert.equal(sc.mine, true); assert.equal(sc.value, '18 gol');
  assert.equal(v.awards.items.find((a) => a.k === 'manager').mine, true);
  assert.equal(v.awards.team.length, 3); assert.equal(v.awards.team[2].name, 'Emekli Kaleci', 'retired players keep their name');
  assert.equal(v.awards.world.find((a) => a.k === 'boot').mine, true);
  assert.equal(v.team.scorer.name, 'Ali Golcü'); assert.equal(v.team.assists.name, 'Veli Orta');
  assert.deepEqual(v.contracts.map((c) => c.name), ['Ali Golcü'], 'contract running out on 30 June');
  assert.deepEqual(v.retired.map((r) => r.name), ['Emekli Kaleci']); assert.equal(v.retiredTotal, 37);
  assert.deepEqual(v.youth.map((y) => y.name), ['Genç Can']);
  assert.equal(v.finance.net, 4e6); assert.equal(v.finance.topIn[0].label, 'Yayın geliri');
  assert.ok(v.records.some((r) => r.k === 'scorer' && r.mine && r.fresh));
  // snapshot: later changes (player retires) do not rewrite the page
  delete W.players[100];
  assert.equal(seasonReview(W, 2026).team.scorer.name, 'Ali Golcü');
  markReviewSeen(W, 2026);
  assert.equal(pendingReview(W), null);
  assert.deepEqual(reviewSeasons(W).map((s) => s.season), [2026]);
  const H = clubHonours(W, 1);
  assert.equal(H.trophies[0].name, 'Türkiye Kupası');
  assert.ok(H.awards.some((a) => a.k === 'topScorer') && H.awards.some((a) => a.k === 'boot') && H.awards.some((a) => a.k === 'manager'));
  assert.equal(H.seasons[0].pos, 2); assert.equal(H.seasons[0].champion.name, 'Rakipspor'); assert.ok(H.seasons[0].reviewed);
});

test('season review: a manager sacked at the season end still gets the page, and a relegation is "bad"', () => {
  const W = seasonWorld();
  W.me.clubId = null; W.me.sackedFrom = [1];
  W.history.seasons[0].moves = [[1, -1]];
  const v = seasonReview(W);
  assert.equal(v.clubId, 1); assert.equal(v.sacked, true); assert.equal(v.board.verdict, 'sacked');
  assert.equal(pendingReview(W), 2026);
  const W2 = seasonWorld(); W2.history.seasons[0].moves = [[1, -1]];
  assert.equal(seasonReview(W2).board.verdict, 'bad');
  const W3 = seasonWorld(); W3.me.startSeason = 2027;
  assert.equal(pendingReview(W3), null, 'nothing to review for a career that started later');
});

test('national teams view: our call-ups with the next match, squad, group, breaks', () => {
  const W = seasonWorld(); W.date = '2026-09-02'; W.season = 2026;
  W.intl = {
    teams: { TR: { code: 'TR', active: true, squad: [100, 102, 200], rating: 150, rec: { p: 1, w: 1, d: 0, l: 0, gf: 2, ga: 0 }, titles: [] }, DE: { code: 'DE', active: true, squad: [101], rating: 160, rec: { p: 1, w: 0, d: 0, l: 1, gf: 0, ga: 2 }, titles: ['2026 Dünya Şampiyonası'] } },
    matches: {
      i1: { id: 'i1', season: 2026, kind: 'qual', date: '2026-09-03', home: 'TR', away: 'DE', result: { hg: 2, ag: 0, goals: [['g', 12, 'h', 100, null]] }, name: 'Eleme' },
      i2: { id: 'i2', season: 2026, kind: 'qual', date: '2026-09-06', home: 'DE', away: 'TR', result: null, name: 'Eleme' },
    },
    cur: { season: 2026, name: '2027 Avrupa Uluslar Şampiyonası', kind: 'euro', year: 2027, size: 16, groups: { EU: [{ name: 'Avrupa A Grubu', codes: ['TR', 'DE'], ids: ['i1', 'i2'] }] }, qualified: null, tour: null },
    history: [],
  };
  assert.equal(homeNation(W), 'TR');
  const v = intlScreen(W);
  assert.equal(v.code, 'TR'); assert.ok(v.nowBreak && v.nowBreak.name === 'Eylül milli arası');
  assert.equal(v.nextBreak.name, 'Mart milli arası');
  assert.deepEqual(v.callups.map((c) => c.name).sort(), ['Ali Golcü', 'Genç Can', 'Veli Orta']);
  const ali = v.callups.find((c) => c.playerId === 100);
  assert.equal(ali.away, true); assert.equal(ali.next.id, 'i2'); assert.equal(ali.caps, 12);
  assert.equal(v.team.squad.length, 3); assert.ok(v.team.squad.find((p) => p.id === 100).ours);
  assert.equal(v.team.results[0].scorers[0].name, 'Ali Golcü');
  assert.equal(v.comp.group.table[0].code, 'TR');
  assert.equal(intlScreen(W, 'DE').team.titles.length, 1);
  assert.deepEqual(playerIntl(W, 100), { code: 'TR', nation: 'Türkiye', caps: 12, goals: 5, inSquad: true, hasTeam: true });
});

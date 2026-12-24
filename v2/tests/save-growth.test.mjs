// Save growth over seasons: the season rollover archives old fixtures (season/fixtures.js archiveOldSeasons).
// Checks what the archive keeps and that old (full-result) and archived saves both round-trip through the codec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveOldSeasons } from '../src/season/fixtures.js';
import { packSave, unpackSave } from '../src/core/store.js';

const fx = (id, season, home, away, result, extra = {}) => ({ id, compId: 1, season, stage: 0, round: 1, rname: '1. hafta', date: `${season}-09-0${(id % 9) + 1}`, home, away, neutral: false, leg: 0, tieId: null, att: 20000, result, ...extra });
const full = () => ({ hg: 2, ag: 1, et: false, pens: null, ev: [{ t: 'g', m: 10, side: 'h', p: 1 }, { t: 'yc', m: 20, side: 'a', p: 2 }, { t: 'pen', m: 50, side: 'h', p: 3 }, { t: 'og', m: 70, side: 'a', p: 4 }], stats: { h: { poss: 50 }, a: { poss: 50 } }, motm: 1, src: 'fast', ratings: { 1: 70 } });

test('archiveOldSeasons: last season compact, older seasons gone, the user, records and finals untouched', async () => {
  const W = { season: 2028, fixtures: {}, history: { records: { 'bigWin:EN': { fixtureId: 6 } } }, ext: {} };
  const add = (f) => { W.fixtures[f.id] = f; };
  add(fx(1, 2027, 10, 11, full()));                     // AI, last season → compact
  add(fx(2, 2027, 7, 11, full()));                      // the user's club → kept as is
  add(fx(3, 2026, 10, 11, full()));                     // AI, two seasons back → removed
  add(fx(4, 2026, 5, 10, full()));                      // a club the user managed before → kept
  add(fx(5, 2028, 10, 11, null));                       // this season → untouched
  add(fx(6, 2026, 12, 13, full()));                     // named in a record → kept
  add(fx(7, 2027, 12, 13, full(), { neutral: true, rname: 'Final' }));  // a final → compact but kept
  add(fx(8, 2026, 12, 13, full(), { neutral: true, rname: 'Final' }));  // an old final → compact, kept
  const r = archiveOldSeasons(W, new Set([7, 5]));
  assert.deepEqual(r, { compacted: 3, removed: 1 });
  assert.equal(W.fixtures[3], undefined);
  const c = W.fixtures[1].result;
  assert.deepEqual(c, { hg: 2, ag: 1, et: false, pens: null, ev: [{ t: 'g', m: 10, side: 'h', p: 1 }, { t: 'pen', m: 50, side: 'h', p: 3 }, { t: 'og', m: 70, side: 'a', p: 4 }], motm: 1, src: 'fast', slim: 2 });
  assert.equal(W.fixtures[1].att, undefined);
  for (const id of [2, 4, 6]) assert.ok(W.fixtures[id].result.ratings && W.fixtures[id].result.stats, `fixture ${id} kept whole`);
  assert.equal(W.fixtures[5].result, null);
  assert.equal(W.fixtures[7].result.slim, 2); assert.equal(W.fixtures[8].result.slim, 2);
  assert.equal(W.ext.fxv, 1, 'date index rebuild flagged');
  // idempotent
  assert.deepEqual(archiveOldSeasons(W, new Set([7, 5])), { compacted: 0, removed: 0 });
  // an old save (full results) and an archived one both round-trip through the codec
  const W0 = { season: 2027, date: '2027-06-20', fixtures: { 1: fx(1, 2026, 10, 11, full()) }, players: {}, people: {}, clubs: {} };
  const back = await unpackSave(await packSave(W0));
  assert.deepEqual(back.fixtures[1].result.ev, full().ev);
  archiveOldSeasons(Object.assign(back, { season: 2027 }), new Set());
  const back2 = await unpackSave(await packSave(back));
  assert.equal(back2.fixtures[1].result.slim, 2);
});

test('compactOldStats: seasons before the previous one keep the totals the career history shows, nothing else', async () => {
  const { compactOldStats } = await import('../src/game/results.js');
  const { careerOf } = await import('../src/game/player-insight.js');
  const st = (o) => ({ apps: 0, subs: 0, min: 0, g: 0, a: 0, cs: 0, yc: 0, rc: 0, rSum: 0, rN: 0, motm: 0, byComp: { 1: { apps: 3, g: 1, a: 0, min: 200 } }, ...o });
  const p = { id: 1, name: 'A', pos: ['MC'], clubId: 5, born: '2000-01-01', ext: { yc2026: 3, yc2027: 2, yc2028: 1, career: { x: 1 } },
    stats: { 2026: st({ apps: 30, subs: 4, min: 2500, g: 7, a: 5, yc: 3, rSum: 2100, rN: 30, motm: 2 }), 2027: st({ apps: 20, g: 2 }), 2028: st({ apps: 1 }) } };
  const W = { season: 2028, date: '2028-07-20', players: { 1: p }, transfers: { log: [] } };
  const before = careerOf(W, 1).seasons;
  assert.equal(compactOldStats(W), 1);
  assert.deepEqual(p.stats[2026], { apps: 30, subs: 4, min: 2500, g: 7, a: 5, yc: 3, rSum: 2100, rN: 30, motm: 2 });
  assert.ok(p.stats[2027].byComp && p.stats[2027].cs === 0, 'the previous season is untouched');
  assert.ok(p.stats[2028].byComp, 'this season is untouched');
  assert.deepEqual(Object.keys(p.ext).sort(), ['career', 'yc2028']);
  assert.deepEqual(careerOf(W, 1).seasons, before, 'the career history reads the same');
  assert.equal(compactOldStats(W), 0, 'idempotent');
});

// Two seasons of real play (seed 33, quick-played): ~6 min. Season 2 holds two seasons of player history (the career
// pages show every season's totals) where season 1 holds one, so the save still grows ~12 % (GÖREV 8 measure:
// 6.53 → 7.29 MB gz); the limit is ×1.20, not ±10 %. SAVE_GROWTH=0 skips it.
test('the gzip save after season 2 stays within ×1.20 of the size after season 1', { skip: process.env.SAVE_GROWTH === '0', timeout: 60 * 60 * 1000 }, async () => {
  const { act, sel } = await import('../src/game/ui-port.js');
  await act.newCareer({ mode: 'virtual', seed: 33, manager: { name: 'Deneme Hoca', nat: 'TR', lic: 'pro' } });
  const lg = sel.comps().filter((c) => c.kind === 'league').sort((a, b) => a.tier - b.tier)[0];
  const id = lg.teams.map((t) => sel.club(t)).sort((a, b) => b.rep - a.rep)[5].id; await act.takeJob(id, { lic: 'pro' }); act.skipOnboarding();
  const runTo = async (until) => {
    for (let i = 0; i < 3000 && sel.date() < until; i++) {
      const r = await act.cont({ maxDays: Math.max(1, Math.min(30, Math.round((Date.parse(until) - Date.parse(sel.date())) / 864e5))), save: false });
      if (r.stop === 'match' && r.fixture) act.playMatch(r.fixture.id);
      if (r.mail) { act.markRead?.(r.mail.id); r.mail.read = true; }
      const oid = r.offer?.id ?? r.mail?.refs?.offerId; if (r.stop === 'offer' && oid != null) try { act.respondOffer(oid, 'reject'); } catch {}
      if (r.blocked && r.mail?.refs?.offerId != null) try { act.dealCancel?.(r.mail.refs.offerId); } catch {}
      if (r.stop === 'gameOver') break;
    }
  };
  await runTo('2027-07-15'); const s1 = (await packSave(sel.world())).size; const d1 = sel.date();
  await runTo('2028-07-15'); const s2 = (await packSave(sel.world())).size; const d2 = sel.date();
  const W = sel.world();
  assert.ok(!Object.values(W.fixtures).some((f) => f.season < W.season - 1 && f.home !== id && f.away !== id && !(f.neutral && /Final/.test(f.rname || ''))), 'no AI fixtures two seasons back');
  const old = Object.values(W.players).filter((p) => p.stats && p.stats[W.season - 2]);
  assert.ok(old.length > 1000 && old.every((p) => p.stats[W.season - 2].byComp === undefined), 'stats two seasons back keep totals only');
  const ratio = s2 / s1;
  console.log(`save gz ${d1} ${s1} → ${d2} ${s2} (×${ratio.toFixed(3)})`);
  assert.ok(ratio > 0.9 && ratio < 1.2, `season 2 save ${s2} vs season 1 ${s1} (×${ratio.toFixed(3)})`);
});

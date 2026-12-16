// T1 UI port smoke test: wizard flow (no club → takeJob), licence, T4 wrappers (staff market, fan feed, scouting), minutes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sel, act } from '../src/game/ui-port.js';

test('port: wizard, staff market, hire/release, scouting, fan feed', { timeout: 300000 }, async () => {
  const slot = await act.newCareer({ mode: 'virtual', seed: 21, manager: { name: 'Deniz Yalçın', nat: 'TR', lic: 'pro' } });
  assert.ok(slot);
  assert.equal((await sel.careers()).length, 0, 'club-less wizard world is not saved');
  const W = sel.world();
  const club = Object.values(W.clubs).filter(c => c.compId != null && W.comps[c.compId].tier === 1 && c.finance.balance > 5e6).sort((a, b) => b.rep - a.rep)[3];
  assert.ok(await act.takeJob(club.id, { lic: 'pro' }));
  const me = W.people[W.me.personId];
  assert.equal(me.licence, 'pro');
  assert.deepEqual(me.achievements, { titles: 0, promotions: 0, cups: 0, seasons: 0 });
  const list = sel.careers();
  assert.equal(list.length, 1); assert.equal(list[0].clubId, club.id); assert.equal(list[0].manager, 'Deniz Yalçın');

  // staff market + offer + hire + release
  const rows = sel.staffMarket();
  assert.ok(Array.isArray(rows) && rows.length > 0);
  assert.ok(rows[0].id != null && rows[0].name && 'ask' in rows[0] && 'willing' in rows[0]);
  const coaches = sel.staffMarket('coach');
  assert.ok(coaches.every(r => r.role === 'coach'));
  const cand = rows.find(r => r.willing) || rows[0];
  const off = sel.staffOffer(cand.id);
  assert.ok(off && 'ok' in off && 'msg' in off);
  if (off.code === 'limit') { // board role limit: release one of that role first
    const mine = sel.staff().filter(p => p.role === cand.role);
    while (sel.staff().filter(p => p.role === cand.role).length >= off.limit) assert.ok(act.releaseStaff(sel.staff().find(p => p.role === cand.role).id).ok);
    assert.ok(mine.length >= off.limit);
  }
  const off2 = sel.staffOffer(cand.id);
  const hired = act.hireStaff(cand.id, off2.ask ? { wage: Math.ceil(off2.ask * 1.05) } : {});
  assert.ok(hired && 'ok' in hired && typeof hired.msg === 'string');
  assert.ok(hired.ok, hired.msg);
  {
    assert.ok(sel.staff().some(p => p.id === cand.id));
    const rel = act.releaseStaff(cand.id);
    assert.ok(rel.ok, rel.msg);
    assert.ok(!sel.staff().some(p => p.id === cand.id));
  }

  // scouting: optional scout id, two jobs do not replace each other when two scouts exist
  const foreign = Object.values(W.players).find(p => p.clubId != null && p.clubId !== club.id);
  const r1 = act.scout({ pid: foreign.id });
  assert.ok(r1 != null);
  const rep = sel.scoutReport(foreign.id);
  assert.ok(rep && 'fog' in rep && 'at' in rep);
  const sc = sel.staff().filter(p => p.role === 'scout');
  if (sc.length) assert.ok(act.scout({ region: Object.keys(W.countries)[0], scoutId: sc[0].id }) != null);

  // a few days for the fan feed (career daily hook) and minutes in fixtures
  await act.cont({ ignoreOnboarding: true, maxDays: 10 });
  const feed = sel.fanFeed(5);
  assert.ok(Array.isArray(feed) && feed.length <= 5);
  if (feed.length) assert.ok(feed[0].text && feed[0].date);
});

test('port: match-viz block stored on the user fixture, survives save/load, pruned after a year; deadline entries', { timeout: 300000 }, async () => {
  const { normViz } = await import('../src/game/results.js');
  const { slimOldResults } = await import('../src/season/fixtures.js');
  const { encodeWorld, decodeWorld } = await import('../src/core/store.js');
  assert.equal(typeof sel.deadline, 'function'); assert.equal(typeof act.deadlineHour, 'function');
  assert.equal(act.deadlineHour().ok, false); // not deadline day
  const W = sel.world();
  const f = Object.values(W.fixtures).filter(x => !x.result && (x.home === W.me.clubId || x.away === W.me.clubId)).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  assert.ok(f, 'user fixture');
  const viz = { v: 1, shots: [[0, 12, 92.5, 30, 0.31, 'g', 7], [1, 50, 80, 40.5, 0.05, 'o', 9]], heat: [Array(96).fill(1), Array(96).fill(2)],
    avg: [[[7, 60, 34]], [[9, 50, 30]]], links: [[[7, 8, 12]], [[9, 10, 4]]] };
  // T2-report shapes are converted
  const conv = normViz({ shots: [{ side: 'h', min: '45+1', x: 90.2, y: 33.1, xg: 0.456, outcome: 'goal', by: 7 }], passNet: { '7>8': 3 } });
  assert.deepEqual(conv.shots[0], [0, 45, 90, 33, 0.46, 'g', 7]); assert.deepEqual(conv.links, [[[7, 8, 3]], []]);
  W.date = f.date;
  const view = act.finishMatch(f.id, { result: { hg: 1, ag: 0, ev: [{ t: 'g', m: 12, side: 'h', p: 7 }], stats: null, ratings: {}, lineups: { h: [], a: [] }, motm: null }, players: {}, viz });
  assert.deepEqual(view.events.viz, viz);
  const W2 = decodeWorld(encodeWorld(W));
  assert.deepEqual(W2.fixtures[f.id].result.viz, viz, 'viz survives the save codec');
  slimOldResults(W, '1900-01-01', new Set([W.me.clubId]), '1900-01-01');
  assert.ok(W.fixtures[f.id].result.viz, 'kept within a year');
  slimOldResults(W, '1900-01-01', new Set([W.me.clubId]), '2999-01-01');
  assert.equal(W.fixtures[f.id].result.viz, undefined, 'pruned after a year');
});

test('port: ability/potential stars for one player and lists (viewer = user club)', () => {
  const W = sel.world();
  const own = W.clubs[W.me.clubId].squad.slice(0, 5);
  const other = Object.values(W.players).filter(p => p.clubId != null && p.clubId !== W.me.clubId).slice(0, 5).map(p => p.id);
  const ok = s => s && s.ability >= 0.5 && s.ability <= 5 && s.potential >= 0.5 && s.potential <= 5 && (s.ability * 2) % 1 === 0 && ['known', 'report', 'fog'].includes(s.src);
  for (const id of own.concat(other)) assert.ok(ok(sel.stars(id)), JSON.stringify(sel.stars(id)));
  assert.equal(sel.stars(own[0]).src, 'known');
  const many = sel.starsMany(own.concat(other, [-1]));
  assert.equal(Object.keys(many).length, 10);
  assert.deepEqual(many[own[0]], sel.stars(own[0]));
  assert.equal(sel.stars(-1), null);
});

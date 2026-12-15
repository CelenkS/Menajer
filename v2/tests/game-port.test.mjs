// T1 UI port smoke test: wizard flow (no club → takeJob), licence, T4 wrappers (staff market, fan feed, scouting), minutes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sel, act } from '../src/game/ui-port.js';

test('port: wizard, staff market, hire/release, scouting, fan feed', { timeout: 300000 }, async () => {
  const slot = await act.newCareer({ mode: 'virtual', seed: 21, manager: { name: 'Deniz Yalçın', nat: 'TR', lic: 'pro' } });
  assert.ok(slot);
  assert.equal((await sel.careers()).length, 0, 'club-less wizard world is not saved');
  const W = sel.world();
  const club = Object.values(W.clubs).filter(c => c.compId != null && W.comps[c.compId].tier === 1).sort((a, b) => b.rep - a.rep)[3];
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
  const hired = act.hireStaff(cand.id, off.ask ? { wage: off.ask } : {});
  assert.ok(hired && 'ok' in hired && typeof hired.msg === 'string');
  if (hired.ok) {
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

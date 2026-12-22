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

  // the tactic wizard sets the manager's philosophy; an old string style is replaced, unknown ids are refused
  me.style = 'counter';
  assert.equal(act.setManagerStyle('pres', { formation: '4-3-3' }), true);
  assert.equal(me.style.philosophy, 'gegenpress'); assert.equal(me.style.formation, '4-3-3');
  assert.equal(act.setManagerStyle('yok'), false); assert.equal(me.style.philosophy, 'gegenpress');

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

test('port: familiarity, training progress, opponent setup, saved tactic slots', { timeout: 300000 }, async () => {
  const { encodeWorld, decodeWorld } = await import('../src/core/store.js');
  const { FORMATIONS } = await import('../src/match/roles.js');
  const W = sel.world();
  // familiarity and progress (T4) through the port
  const fam = sel.familiarity();
  assert.ok(fam && fam.overall >= 0 && fam.overall <= 100 && typeof fam.word === 'string' && fam.areas.length >= 10 && Array.isArray(fam.players));
  const pv = sel.familiarityPreview({ formation: '3-5-2' });
  assert.ok(pv && 'before' in pv && 'after' in pv);
  assert.ok(sel.trainingProgress('4w') != null && sel.trainingProgress('season') != null);
  assert.ok(sel.playerProgress(W.clubs[W.me.clubId].squad[0]) != null);
  assert.equal(sel.playerProgress(-1), null);

  // the next opponent's likely setup: real formation, 11 slots with slot codes, deterministic, same tactic the engine gets
  const o = sel.oppTactics();
  assert.ok(o && FORMATIONS[o.formation], JSON.stringify(o && o.formation));
  assert.equal(o.slots.length, 11);
  const opp = W.clubs[o.clubId];
  for (const s of o.slots) { assert.ok(s.slot && s.g && s.role); assert.ok(s.pid == null || opp.squad.concat(opp.youthSquad).includes(s.pid)); }
  assert.ok(o.slots.filter(s => s.pid != null).length >= 10);
  assert.deepEqual(sel.oppTactics(o.clubId, o.fixtureId).slots, o.slots);
  const { Game } = await import('../src/game/game.js');
  const eng = Game.prototype.engineOptions.call({ W }, o.fixtureId);
  const side = eng.home.id === o.clubId ? eng.home : eng.away;
  assert.equal(side.tactics.formation, o.formation);
  // human side gets a live familiarity provider for mid-match changes (T2); pure, AI side has none
  const mine = eng.home.id === W.me.clubId ? eng.home : eng.away;
  assert.equal(typeof mine.familiarityFor, 'function'); assert.equal(side.familiarityFor, undefined);
  const snap = JSON.stringify(W);
  const live = mine.familiarityFor(JSON.parse(JSON.stringify(mine.tactics)));
  assert.deepEqual(live, mine.familiarity, 'same tactic → same familiarity as kick-off');
  const alt = mine.familiarityFor({ ...JSON.parse(JSON.stringify(mine.tactics)), mentality: (mine.tactics.mentality % 5) + 1, formation: mine.tactics.formation === '4-4-2' ? '3-5-2' : '4-4-2' });
  assert.ok(alt && alt.overall <= live.overall, 'a changed tactic is not more familiar');
  assert.equal(JSON.stringify(W), snap, 'provider does not write into W');

  // saved tactic slots live in the career save, each keeps its own familiarity
  assert.deepEqual(sel.savedTactics(), [null, null, null]);
  const f0 = sel.tactics().formation;
  assert.ok(act.saveTactic(0, 'Ana plan').ok);
  act.setFormation(f0 === '3-5-2' ? '5-4-1' : '3-5-2'); // an unfamiliar shape, so the two slots differ
  const f1 = sel.tactics().formation;
  assert.ok(act.saveTactic(1, 'Kanat oyunu').ok);
  const saved = sel.savedTactics();
  assert.equal(saved[0].formation, f0); assert.equal(saved[1].formation, f1); assert.equal(saved[2], null);
  assert.ok(saved[0].fam && saved[1].fam && saved[0].fam.overall !== saved[1].fam.overall, 'each slot has its own familiarity');
  assert.equal(act.loadTactic(2).ok, false);
  assert.ok(act.loadTactic(0).ok);
  assert.equal(sel.tactics().formation, f0);
  assert.equal(sel.tactics().slots.filter(s => s.pid != null).length, 11);
  const W2 = decodeWorld(encodeWorld(W));
  assert.deepEqual(W2.ui.tacticSlots[W.me.clubId].map(x => x && x.name), ['Ana plan', 'Kanat oyunu', null]);
  // in-match panel reads a deep copy of a slot body; role familiarity selectors
  const body = sel.savedTacticBody(0);
  assert.equal(body.formation, f0); assert.equal(body.slots.length, 11);
  body.formation = 'x'; assert.equal(sel.savedTacticBody(0).formation, f0, 'copy, not a reference');
  assert.equal(sel.savedTacticBody(2), null);
  const s0 = sel.tactics().slots.find(s => s.pid != null && s.slot !== 'GK');
  const rf = sel.roleFam(s0.pid, s0.ip || s0.role, s0.slot);
  assert.ok(Number.isInteger(rf) && rf >= 0 && rf <= 100, 'roleFam ' + rf);
  assert.equal(sel.roleFam(-1, s0.role, s0.slot), null);
  assert.ok(sel.roleFamView(s0.pid) != null); assert.equal(sel.roleFamView(-1), null);
  assert.ok(sel.roleFamXI() != null);
  assert.ok(act.deleteTactic(1).ok);
  assert.equal(sel.savedTactics()[1], null);
});

test('port: setTactics keeps extra keys, merges takers/routines/opp, passes IP/OOP fields; delegation wrappers', async () => {
  const { IP_FORMATIONS, OOP_ROLES, oopRoleOk } = await import('../src/match/roles2.js');
  const { FORMATIONS } = await import('../src/match/roles.js');
  const { normViz } = await import('../src/game/results.js');
  const W = sel.world();
  act.setFormation('4-2-3-1');
  const pids = sel.tactics().slots.map(s => s.pid);
  const xi = pids.filter(Boolean);
  act.setTactics({ takers: { corner: xi[5], cornerR: xi[6], fkShort: xi[7], captain: xi[1] }, routines: { back: 3 } });
  act.setTactics({ takers: { pen: xi[9] }, routines: { corner: 'far' }, setDef: 'zonal', tempo: 3, futureKey: 'x' });
  let t = sel.tactics();
  assert.deepEqual([t.takers.corner, t.takers.cornerR, t.takers.fkShort, t.takers.captain, t.takers.pen], [xi[5], xi[6], xi[7], xi[1], xi[9]]);
  assert.equal(t.routines.back, 3); assert.equal(t.routines.corner, 'far');
  assert.equal(t.tempo, 3); assert.equal(t.setDef, 'zonal'); assert.equal(t.futureKey, 'x');
  assert.deepEqual(t.slots.map(s => s.pid), pids, 'players stay in their slots');
  // opposition instructions merge per key
  act.setTactics({ opp: { ST: { tight: true } } }); act.setTactics({ opp: { DCL: { press: 'always' } } });
  assert.ok(sel.tactics().opp && Object.keys(sel.tactics().opp).length >= 1);
  // IP shape and per-slot OOP role pass through to T2's v2 model
  const ipf = Object.keys(IP_FORMATIONS).find(k => k !== '4-2-3-1' && (act.setTactics({ ipFormation: k }), sel.tactics().ipFormation === k));
  assert.ok(ipf, 'some IP shape is accepted for 4-2-3-1');
  t = sel.tactics();
  assert.equal(t.v, 2); assert.ok(t.slots.every(s => s.ip && s.oop && s.ipSlot));
  const shape = FORMATIONS['4-2-3-1'];
  const i = t.slots.findIndex((s, k) => shape[k].g === 'FB' || shape[k].g === 'CM');
  const alt = Object.keys(OOP_ROLES).find(r => r !== t.slots[i].oop && oopRoleOk(r, shape[i]));
  act.setTactics({ slots: { [i]: { oop: alt } } });
  assert.equal(sel.tactics().slots[i].oop, alt); assert.equal(sel.tactics().ipFormation, ipf);
  assert.deepEqual(sel.tactics().slots.map(s => s.pid), pids);
  // formation through setTactics keeps the players
  act.setTactics({ formation: '4-3-3' });
  assert.equal(sel.tactics().formation, '4-3-3');
  assert.equal(sel.tactics().slots.filter(s => s.pid != null).length, 11);
  assert.equal(sel.tactics().familiarity, undefined, 'no fixed 75 % familiarity on the tactic');
  // delegation (T4)
  const d = sel.delegation();
  assert.ok(d);
  const r = act.setDelegation('training', 'staff');
  assert.ok('ok' in r);
  if (r.ok) { act.setIntensity(2); assert.equal(sel.delegation().areas.find(a => a.id === 'training').who, 'user', 'editing training takes it back'); }
  assert.equal(act.setDelegation('nope', 'staff').ok, false);
  // direct set-piece / opposition edits take the area back from staff at once (T4 round 5d)
  const who = id => sel.delegation().areas.find(a => a.id === id).who;
  const sp = sel.tactics().slots.find(s => s.pid != null && s.slot !== 'GK').pid;
  const edits = [['setpieces', () => act.setTaker('pen', sp)], ['setpieces', () => act.setRoutine('corner', 'near')],
    ['setpieces', () => act.setTactics({ setDef: 'zonal' })], ['opposition', () => act.setTactics({ opp: {} })]];
  let tried = 0;
  for (const [area, edit] of edits) {
    if (!act.setDelegation(area, 'staff').ok) continue;
    tried++; assert.equal(who(area), 'staff');
    edit(); assert.equal(who(area), 'user', area + ' taken back');
  }
  if (act.setDelegation('setpieces', 'staff').ok) { act.setTactics({ mentality: sel.tactics().mentality }); assert.equal(who('setpieces'), 'staff', 'non-set-piece edit keeps it delegated'); act.setDelegation('setpieces', 'user'); }
  assert.ok(tried > 0, 'club has staff for set pieces or opposition');
  // viz extras from T3
  const v = normViz({ shots: [], ph: { 7: '0'.repeat(96) }, run: [[7, 10450, 33.1]] });
  assert.ok(v.ph && v.run);
});

test('port: "Boşta başla" — start unemployed (saved), job market, apply/withdraw, reject/accept offers, onboarding after hire', { timeout: 300000 }, async () => {
  const jobs = await import('../src/career/jobs.js');
  assert.equal(sel.startReputation('B', 'semi'), 22 + 6 + 4);
  assert.equal(sel.startReputation('pro', 'intl'), 45);
  const before = (await sel.careers()).length;
  await act.newCareer({ mode: 'virtual', seed: 5, manager: { name: 'Ege Aksoy', nat: 'TR', lic: 'b' } });
  assert.equal((await sel.careers()).length, before, 'club-less wizard world is not saved yet');
  const W = sel.world();
  const r = await act.startUnemployed({ name: 'Ege Aksoy', nat: 'TR', lic: 'B', past: 'semi', style: 'counter' });
  assert.ok(r.ok, r.msg); assert.equal(r.rep, 32);
  assert.equal((await sel.careers()).length, before + 1, 'startUnemployed saves');
  assert.equal(W.ui.onboarding.active, false);
  assert.equal(W.people[W.me.personId].licence, 'b');
  const u = sel.unemployed();
  assert.equal(u.unemployed, true); assert.equal(u.rep, 32);
  const mk = sel.jobMarket({ reachable: true });
  assert.ok(mk.rows.length >= 2, 'vacancies within reach: ' + mk.reachable);
  const row = mk.rows.find(x => x.canApply);
  const ap = act.applyJob(row.clubId); assert.ok(ap.ok !== false, ap.msg);
  assert.equal(sel.jobMarket().rows.find(x => x.clubId === row.clubId).status, 'applied');
  assert.ok(act.withdrawJob(row.clubId).ok);
  assert.equal(act.withdrawJob(row.clubId).ok, false);
  // offers: one turned down, one accepted
  const g = sel.game();
  const [a, b] = mk.rows;
  const o1 = jobs.offerToUser(W, g.ctx, a.clubId, 'approach'), o2 = jobs.offerToUser(W, g.ctx, b.clubId, 'approach');
  assert.equal(sel.unemployed().state, 'offers');
  assert.ok(act.rejectOffer(o1.id).ok);
  assert.equal(act.rejectOffer(o1.id).ok, false);
  const acc = act.acceptOffer(o2.id);
  assert.ok(acc.ok, acc.msg);
  assert.equal(W.me.clubId, b.clubId);
  assert.equal(sel.unemployed().unemployed, false);
  assert.deepEqual(W.ui.onboarding, { active: true, squad: false, tactics: false, training: false, done: false }, 'onboarding starts after a hire');
  assert.equal((await act.startUnemployed({})).ok, false, 'not while employed');
});

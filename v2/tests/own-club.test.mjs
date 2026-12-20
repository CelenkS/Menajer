// "Kendi takımını kur": founding the user's club in place of an existing one (game/own-club.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCareer, loadCareer, takeJob } from '../src/game/game.js';
import { openStore } from '../src/core/store.js';
import { loadData } from '../src/world/data.js';
import { validate } from '../src/world/schema.js';
import { createOwnClub, defaultSpec, ownClubBounds, normalizeSpec, SITUATIONS } from '../src/game/own-club.js';
import { teamLevel } from '../src/career/valuation.js';
import { wageBill } from '../src/career/finance.js';
import { crestSpec } from '../src/ui/ds/crest.js';
import { kitSet } from '../src/render/kits.js';

/** Every place a world can still point at a club or at the old squad. */
function danglingRefs(W, id, oldPlayers, oldStaff, chairmanId, oldNews = new Set()) {
  const out = [];
  for (const pid of oldPlayers) {
    const p = W.players[pid];
    if (!p) { out.push(`player ${pid} deleted`); continue; }
    if (p.clubId === id) out.push(`old player ${pid} still at the club`);
    if (p.con && p.con.loan && (p.con.loan.fromClubId === id || p.con.loan.toClubId === id)) out.push(`old player ${pid} loan points at the club`);
    if (p.clubId != null && !W.clubs[p.clubId].squad.includes(pid) && !W.clubs[p.clubId].youthSquad.includes(pid)) out.push(`old player ${pid} not in his club's squad`);
  }
  for (const sid of oldStaff) if (W.people[sid] && W.people[sid].clubId === id) out.push(`old staff ${sid} still at the club`);
  if (chairmanId != null && W.people[chairmanId]) out.push('old chairman kept');
  for (const c of Object.values(W.clubs)) {
    if (c.chairmanId != null && !W.people[c.chairmanId]) out.push(`club ${c.id} chairman missing`);
    for (const pid of c.loanedOut || []) if (!W.players[pid]) out.push(`club ${c.id} loanedOut missing ${pid}`);
    for (const r of c.rivals || []) if (!W.clubs[r]) out.push(`club ${c.id} rival missing`);
  }
  const club = W.clubs[id];
  for (const pid of club.squad.concat(club.youthSquad)) if (oldPlayers.has(pid)) out.push(`old player ${pid} in new squad`);
  for (const o of Object.values(W.transfers.offers || {})) if (oldPlayers.has(o.playerId) && (o.from === id || o.to === id)) out.push(`offer ${o.id} about old squad`);
  for (const n of W.news) if (oldNews.has(n.id)) out.push(`news ${n.id} about the old club`);
  if (W.career && W.career.vacancies && W.career.vacancies[id]) out.push('vacancy of the old club kept');
  return out;
}

async function freshCareer(mode, seed) {
  const data = await loadData();
  const store = await openStore({ backend: 'memory' });
  const game = await newCareer({ mode, seed, manager: { name: 'Kurucu Hoca', nat: 'TR' }, store, slot: 'own1', data });
  return { game, data, store };
}

function found(game, data, compId, replaceId, extra = {}) {
  const W = game.W;
  const spec = { ...defaultSpec(W, compId, replaceId, extra.situation || 'average'), name: 'Kuzey Yıldızı FK', abbr: 'KYZ', city: 'Kuzeykent', founded: 2026, ...extra };
  const r = createOwnClub(W, game.ctx, spec, data);
  assert.ok(r.ok, r.msg);
  takeJob(W, game.ctx, W.people[W.me.personId], r.clubId);
  W.ui.onboarding = { active: false, done: true };
  return r;
}

test('real mode: replace an English third-tier club, no dangling references, save/load roundtrip', { timeout: 300000 }, async () => {
  const { game, data, store } = await freshCareer('real', 11);
  const W = game.W;
  const comp = Object.values(W.comps).find((c) => c.kind === 'league' && c.country === 'EN' && c.tier === 3);
  const old = W.clubs[comp.teams[5]];
  const oldId = old.id, oldName = old.name;
  const oldPlayers = new Set([...old.squad, ...old.youthSquad]);
  const oldStaff = [...old.staffIds, old.managerId].filter((x) => x != null);
  const chairmanId = old.chairmanId;
  const fxBefore = Object.values(W.fixtures).filter((f) => f.home === oldId || f.away === oldId).length;
  const b = ownClubBounds(W, comp.id);
  const r = found(game, data, comp.id, oldId, { situation: 'investor', strength: 0,
    crest: { shape: 'roundel', division: 'stripes', symbol: 'lighthouse', layout: 'scroll', rim: 'silver', stars: 2 },
    kits: { home: { pattern: 'hoops', collar: 'polo', cuff: 'double', c1: '#7A1C2E', c2: '#4FA3DE', trim: '#4FA3DE', shorts: '#FFFFFF', socks: '#7A1C2E' } } });
  const club = W.clubs[r.clubId];
  assert.equal(r.clubId, oldId, 'the new club takes the old slot');
  assert.equal(r.removed.name, oldName);
  assert.equal(club.name, 'Kuzey Yıldızı FK');
  assert.equal(club.compId, comp.id);
  assert.ok(comp.teams.includes(club.id));
  assert.equal(Object.values(W.fixtures).filter((f) => f.home === oldId || f.away === oldId).length, fxBefore, 'fixtures stay with the slot');
  assert.ok(!Object.values(W.clubs).some((c) => c.id !== oldId && c.name === oldName), 'old club gone');
  assert.deepEqual(validate(W), []);
  assert.deepEqual(danglingRefs(W, oldId, oldPlayers, oldStaff, chairmanId), []);
  // released players are free agents
  for (const pid of oldPlayers) { const p = W.players[pid]; assert.ok(p.clubId == null || W.clubs[p.clubId].squad.includes(pid)); }
  // squad: size, positions, fictional names, strength near the league's middle
  assert.ok(club.squad.length >= 24 && club.squad.length <= 27, `squad ${club.squad.length}`);
  assert.ok(club.youthSquad.length >= 7);
  const gk = club.squad.filter((id) => W.players[id].pos[0] === 'GK').length;
  assert.ok(gk >= 2 && gk <= 4);
  const real = new Set(data.db.players.map((p) => p[1]));
  for (const pid of club.squad.concat(club.youthSquad)) assert.ok(!real.has(W.players[pid].name), `real name ${W.players[pid].name}`);
  for (const sid of club.staffIds) assert.ok(!real.has(W.people[sid].name));
  const lvl = teamLevel(W, club.id);
  assert.ok(Math.abs(lvl - b.levels[0]) <= 4, `level ${lvl} vs league median ${b.levels[0]}`);
  // money inside the league's range, wages inside the budget
  const f = club.finance;
  assert.ok(f.transferBudget >= b.tb[0] && f.transferBudget <= b.tb[1]);
  assert.ok(f.balance >= b.cash[0] && f.balance <= b.cash[1]);
  assert.ok(!f.loan || f.loan.principal <= b.debt[1]);
  assert.ok(wageBill(W, club.id) <= f.wageBudget, 'wage bill within budget');
  assert.ok(f.wageBudget <= b.wb[1] * 1.2);
  assert.ok(club.rep >= b.rep[0] && club.rep <= b.rep[1]);
  assert.ok(club.stadium.seats >= b.seats[0] && club.stadium.seats <= b.seats[1]);
  assert.ok(club.fans.base <= club.stadium.seats * 1.1);
  assert.ok(club.design && club.design.kits.home.pattern && club.design.crest.shape && club.design.crest.symbol);
  assert.equal(W.me.clubId, club.id);
  // the crest and kit generators draw the user's choices
  const cs = crestSpec(club);
  assert.deepEqual([cs.shape, cs.division, cs.symbol, cs.layout, cs.rim, cs.stars], ['roundel', 'stripes', 'lighthouse', 'scroll', 'silver', 2]);
  const ks = kitSet(club).home;
  assert.deepEqual([ks.pattern, ks.collar, ks.cuff, ks.main, ks.sec], ['hoops', 'polo', 'double', '#7A1C2E', '#4FA3DE']);
  // play a few days, save, load
  for (let i = 0; i < 6; i++) { const s = game.continue({ maxDays: 3 }); if (s.mail && s.mail.stop) s.mail.read = true; if (s.stop === 'match') game.quickMatch(s.fixture.id); }
  assert.deepEqual(validate(W), []);
  await game.save();
  const g2 = await loadCareer('own1', { store, data });
  const c2 = g2.W.clubs[club.id];
  assert.equal(c2.name, 'Kuzey Yıldızı FK');
  assert.deepEqual(c2.design, club.design);
  assert.deepEqual(c2.squad, club.squad);
  assert.equal(g2.W.me.clubId, club.id);
  assert.deepEqual(validate(g2.W), []);
});

test('virtual mode: strength tiers and budgets stay within the league ranges', { timeout: 300000 }, async () => {
  const { game, data } = await freshCareer('virtual', 23);
  const W = game.W;
  const comp = Object.values(W.comps).find((c) => c.kind === 'league' && c.country === 'TR' && c.tier === 1);
  const b = ownClubBounds(W, comp.id);
  // out-of-range input is clamped, not trusted
  const wild = normalizeSpec(W, { ...defaultSpec(W, comp.id, comp.teams[0]), transferBudget: 9e12, wageBudget: -5, debt: 1e15, rep: 500, strength: 9, stadium: { seats: 1e7 }, name: 'Deneme Spor', abbr: 'dsp' }).spec;
  assert.equal(wild.transferBudget, b.tb[1]); assert.equal(wild.wageBudget, b.wb[0]); assert.equal(wild.debt, b.debt[1]);
  assert.equal(wild.rep, b.rep[1]); assert.equal(wild.strength, 2); assert.equal(wild.stadium.seats, b.seats[1]); assert.equal(wild.abbr, 'DSP');
  assert.ok(normalizeSpec(W, { ...defaultSpec(W, comp.id, comp.teams[0]), name: W.clubs[comp.teams[1]].name }).errors.length, 'name clash refused');
  for (const s of SITUATIONS) { const v = defaultSpec(W, comp.id, comp.teams[0], s.k); assert.ok(v.transferBudget <= b.tb[1] && v.debt <= b.debt[1]); }
  // a club whose manager has just left: its vacancy and the news about it must go with it
  const vac = Object.keys(W.career.vacancies || {}).map(Number).find((id) => W.clubs[id].compId != null && W.comps[W.clubs[id].compId].kind === 'league');
  const target = vac ?? comp.teams[3];
  const tComp = W.comps[W.clubs[target].compId];
  const old = W.clubs[target];
  const oldPlayers = new Set([...old.squad, ...old.youthSquad]);
  const oldStaff = [...old.staffIds, old.managerId].filter((x) => x != null);
  const chairmanId = old.chairmanId;
  assert.ok(vac == null || W.news.some((n) => (n.clubIds || []).includes(target)), 'fixture: the vacancy club has news');
  const oldNews = new Set(W.news.filter((n) => (n.clubIds || []).includes(target)).map((n) => n.id));
  const r0 = found(game, data, tComp.id, target, { situation: 'family', name: 'Bozkır Gençlik', abbr: 'BZG' });
  assert.deepEqual(danglingRefs(W, r0.clubId, oldPlayers, oldStaff, chairmanId, oldNews), []);
  W.me.clubId = null; W.people[W.me.personId].clubId = null; W.clubs[r0.clubId].managerId = null; // sign again below
  const weak = comp.teams.find((id) => id !== r0.clubId && id !== comp.teams[0]);
  const r = found(game, data, comp.id, weak, { situation: 'crisis', strength: 2, name: 'Güney Şimşekleri', abbr: 'GŞM' });
  const lvl = teamLevel(W, r.clubId);
  assert.ok(lvl >= b.levels[1] && lvl <= b.level[1] + 6, `top-tier strength ${lvl} (league ${b.level})`);
  assert.ok(W.clubs[r.clubId].finance.loan.principal > 0, 'crisis club carries debt');
  assert.deepEqual(validate(W), []);
  for (let i = 0; i < 4; i++) { const s = game.continue({ maxDays: 3 }); if (s.mail && s.mail.stop) s.mail.read = true; if (s.stop === 'match') game.quickMatch(s.fixture.id); }
  assert.deepEqual(validate(W), []);
});

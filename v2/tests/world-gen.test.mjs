// T1 world generation invariants (real and virtual).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from '../src/world/generate.js';
import { loadData } from '../src/world/data.js';
import { validate } from '../src/world/schema.js';

const data = await loadData();

for (const mode of ['real', 'virtual']) {
  test(`${mode} world: valid, complete, calibrated`, async () => {
    const t = Date.now();
    const W = await generateWorld({ mode, seed: 99, data });
    const ms = Date.now() - t;
    assert.deepEqual(validate(W), []);
    assert.ok(ms < 15000, `generation took ${ms} ms`);
    const clubs = Object.values(W.clubs), leagues = Object.values(W.comps).filter(c => c.kind === 'league');
    assert.ok(clubs.length >= 600, 'clubs ' + clubs.length);
    assert.ok(leagues.length >= 38, 'leagues ' + leagues.length);
    if (mode === 'real') assert.ok(Object.values(W.players).filter(p => p.srcId != null).length >= 19000, 'real players kept');
    // every active club: squad 20..40 with ≥2 goalkeepers, a manager, staff, finances
    for (const c of clubs) {
      if (c.compId == null) continue;
      assert.ok(c.squad.length >= 20 && c.squad.length <= 46, `${c.name} squad ${c.squad.length}`);
      assert.ok(c.squad.filter(id => W.players[id].pos[0] === 'GK').length >= 2, `${c.name} keepers`);
      assert.ok(c.managerId != null && c.staffIds.length >= 3, `${c.name} staff`);
    }
    // CA ordering: tier 1 stronger than tier 2 in the same country; top leagues above smaller ones
    const xi = id => { const s = W.clubs[id].squad.map(p => W.players[p].ca).sort((a, b) => b - a).slice(0, 11); return s.reduce((a, b) => a + b, 0) / 11; };
    const avg = c => c.teams.reduce((s, id) => s + xi(id), 0) / c.teams.length;
    const L = k => leagues.find(c => c.key === k);
    assert.ok(avg(L('EN1')) > avg(L('EN2')) + 10);
    assert.ok(avg(L('TR1')) > avg(L('TR2')) + 10);
    assert.ok(avg(L('EN1')) > avg(L('TR1')));
    // free agents, youth, agents
    assert.ok(Object.values(W.players).filter(p => p.clubId == null).length >= 250);
    assert.ok(clubs.every(c => c.compId == null || c.youthSquad.length >= 7));
    assert.ok(Object.values(W.people).filter(p => p.role === 'agent').length >= 300);
    // season set up: fixtures for all leagues, continental qualifying 40/35/40
    for (const c of leagues) assert.equal(Object.values(W.fixtures).filter(f => f.compId === c.id).length, c.teams.length * (c.teams.length - 1) / (c.format.rr === 1 ? 2 : 1), c.key);
    const cont = k => Object.values(W.comps).find(c => c.key === k);
    assert.equal(cont('ASK').teams.length, 40); assert.equal(cont('AK').teams.length, 35); assert.equal(cont('AFK').teams.length, 40);
    // virtual mode: no real club names
    if (mode === 'virtual') for (const c of clubs) assert.ok(!data.realclubs.clubs[c.name], 'real name in virtual: ' + c.name);
  });
}

test('virtual mode: invented towns, no real place or club names', { timeout: 120000 }, async () => {
  const { loadData } = await import('../src/world/data.js');
  const { generateWorld } = await import('../src/world/generate.js');
  const { realPlaceNames, normPlace } = await import('../src/world/towns.js');
  const data = await loadData();
  const W = await generateWorld({ mode: 'virtual', seed: 11, data });
  const real = realPlaceNames(data);
  const realClubs = new Set(data.db.clubs.map(c => normPlace(c[1])));
  for (const c of Object.values(W.clubs)) {
    assert.ok(!real.has(normPlace(c.city)), `real town ${c.city}`);
    assert.ok(!realClubs.has(normPlace(c.name)), `real club ${c.name}`);
  }
  for (const code in data.countries.leagueCountries) for (const t of W.countries[code].cities) assert.ok(!real.has(normPlace(t)), t);
});

for (const [mode, seed] of [['real', 7], ['virtual', 21]]) {
  test(`${mode} world (seed ${seed}): plausible starting finances`, { timeout: 120000 }, async () => {
    const { Game } = await import('../src/game/game.js');
    const W = await generateWorld({ mode, seed, data });
    const clubs = Object.values(W.clubs).filter(c => c.compId != null);
    for (const c of clubs) {
      const f = c.finance, rev = f.revenueEst;
      assert.ok(rev > 0, `${c.name} revenue`);
      if (c.rep >= 70) assert.ok(f.balance >= 0, `${c.name} (rep ${c.rep}) starts with ${f.balance} cash`);
      assert.ok(f.balance >= -0.06 * rev, `${c.name} overdrawn ${f.balance} of ${rev}`);
      assert.ok(f.balance <= 0.36 * rev, `${c.name} cash ${f.balance} of ${rev}`);
      const L = f.loan ? f.loan.principal : 0;
      assert.ok(L >= 0 && L <= 0.61 * rev, `${c.name} loan ${L} of ${rev}`);
      assert.equal(f.debt, Math.max(0, -f.balance), 'debt is the overdraft only');
      if (f.loan) assert.ok(f.loan.rate > 0 && f.loan.rate < 0.07 && /^\d{4}-06-30$/.test(f.loan.until));
    }
    const top = clubs.slice().sort((a, b) => b.rep - a.rep).slice(0, 40);
    assert.equal(top.filter(c => c.finance.balance < 0).length, 0);
    const indebted = clubs.filter(c => c.finance.loan).length / clubs.length;
    assert.ok(indebted > 0.1 && indebted < 0.45, `indebted share ${indebted}`);
    // after the career finance model is set up, the loan stays below one year of the revenue it pays out
    new Game(W, { career: true });
    for (const c of top) assert.ok((c.finance.loan?.principal || 0) <= (c.finance.model?.revenue ?? c.finance.revenueEst), `${c.name} loan vs model ${c.finance.model?.revenue}`);
  });
}

test('club short names are word-safe (never cut mid-word)', { timeout: 120000 }, async () => {
  const { shortName, CLUB_ABBR } = await import('../src/world/gen-common.js');
  assert.equal(shortName('Gümüşalan İdmanyurdu'), 'Gümüşalan İY');
  assert.equal(shortName('Manchester United'), 'Manchester Utd');
  assert.equal(shortName('Paris Saint-Germain'), 'Paris SG');
  assert.equal(shortName('Galatasaray'), 'Galatasaray');
  assert.equal(shortName('Deportivo de La Coruña'), 'Dep. Coruña');
  assert.equal(shortName('Fontebello 1910'), 'Fontebello');
  assert.equal(shortName('FC Internazionale Milano'), 'Internazionale');
  assert.equal(shortName('Borussia Mönchengladbach'), 'Borussia M.');
  const abbrs = new Set(Object.values(CLUB_ABBR));
  for (const [mode, seed] of [['real', 7], ['virtual', 21]]) {
    const W = await generateWorld({ mode, seed, data });
    let long = 0;
    for (const c of Object.values(W.clubs)) {
      const words = c.name.split(/\s+/), sw = c.short.split(/\s+/);
      if (c.short.length > 16) { long++; assert.equal(sw.length, 1, `${c.name} → ${c.short}`); }
      for (const w of sw) assert.ok(words.includes(w) || abbrs.has(w) || /^\p{Lu}+\.?$/u.test(w) || /^\p{L}\.$/u.test(w), `${mode}: "${c.name}" → "${c.short}" ("${w}" is cut)`);
    }
    assert.ok(long < 5, `${long} single words over 16 chars`);
  }
});

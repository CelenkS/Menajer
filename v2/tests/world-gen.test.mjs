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
    // every country plays all its divisions in both modes; a 2nd tier without data (Denmark...) is invented in real mode:
    // invented clubs, generated players, never a real club name or a real player's full name
    const lc = data.countries.leagueCountries; const realNames = new Set(data.db.players.map(p => p[1]));
    for (const code in lc) for (let t = 1; t <= lc[code].virtual.length; t++) assert.ok(leagues.some(c => c.country === code && c.tier === t), `${mode}: ${code} tier ${t}`);
    if (mode === 'real') {
      const dk2 = leagues.find(c => c.country === 'DK' && c.tier === 2);
      assert.equal(dk2.teams.length, lc.DK.virtual[1]);
      for (const id of dk2.teams) { const c = W.clubs[id]; assert.ok(!data.realclubs.clubs[c.name], 'real club name ' + c.name); for (const pid of c.squad) { const p = W.players[pid]; assert.ok(p.srcId == null && !realNames.has(p.name), 'real player ' + p.name); } }
    }
    // every active club: squad 20..40 with ≥2 goalkeepers, a manager, staff, finances
    for (const c of clubs) {
      if (c.compId == null) continue;
      assert.ok(c.squad.length >= 20 && c.squad.length <= 28, `${c.name} squad ${c.squad.length} (registration limit 28: more meant a mass release on the first deadline day)`);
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

for (const [mode, seed] of [['real', 7], ['virtual', 21]]) {
  test(`${mode} world (seed ${seed}): attribute scale is realistic (rare 18+, position profiles, club tiers)`, { timeout: 120000 }, async () => {
    const { ATTRS } = await import('../src/world/schema.js');
    const { AT_SCALE, computeCA } = await import('../src/world/ability.js');
    const W = await generateWorld({ mode, seed, data });
    assert.equal(W.ext.atScale, AT_SCALE);
    const P = Object.values(W.players).filter(p => p.clubId != null && !p.youth);
    let n18 = 0, n20 = 0; const per20 = {};
    for (const p of P) for (const k of ATTRS) { if (p.at[k] >= 18) n18++; if (p.at[k] >= 20) { n20++; per20[k] = (per20[k] || 0) + 1; } }
    const tot = P.length * ATTRS.length;
    assert.ok(n18 / tot < 0.002, `18+ share ${(100 * n18 / tot).toFixed(2)} %`);
    assert.ok(n20 <= 120, `${n20} twenties`);
    assert.ok(Object.values(per20).every(v => v <= 15), `twenties per attribute ${JSON.stringify(per20)}`);
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
    const by = pos => P.filter(p => p.pos[0] === pos);
    const m = (ps, k) => ps.reduce((s, p) => s + p.at[k], 0) / ps.length;
    // position profiles
    const dc = by('DC'), st = by('ST'), gk = by('GK'), w = P.filter(p => /^(AML|AMR)$/.test(p.pos[0]));
    assert.ok(med(dc.map(p => p.at.fin)) <= 6 && med(dc.map(p => p.at.pas)) >= 7 && med(dc.map(p => p.at.pas)) <= 11, 'CB: low finishing, modest passing');
    assert.ok(m(dc, 'tck') > m(dc, 'pas') + 2 && m(dc, 'hea') > m(dc, 'dri') + 5, 'CB: defending above passing/dribbling');
    assert.ok(m(st, 'fin') > m(st, 'tck') + 6, 'ST: finishing far above tackling');
    assert.ok(m(w, 'dri') > m(w, 'tck') + 5 && m(w, 'pac') > m(w, 'mar') + 5, 'wingers: pace and dribbling');
    const gkOut = gk.flatMap(p => ['fin', 'dri', 'tck', 'mar', 'cro', 'otb']).length;
    assert.ok(gk.every(p => ['fin', 'dri', 'tck', 'mar', 'cro'].every(k => p.at[k] <= 9)), 'keepers: outfield skills 1–9');
    assert.ok(gkOut > 0 && m(gk, 'ref') > m(gk, 'fin') + 8);
    // club tiers: a top club's best key attributes 14–19, mid-table 11–16, elite players rarely at 20
    const key = p => { const ks = { GK: ['ref', 'han'], DC: ['tck', 'mar', 'hea'], ST: ['fin', 'otb'], MC: ['pas', 'dec'], AML: ['dri', 'pac'], AMR: ['dri', 'pac'] }[p.pos[0]]; return ks ? Math.max(...ks.map(k => p.at[k])) : null; };
    const clubs = Object.values(W.clubs).filter(c => c.compId != null && W.comps[c.compId].tier === 1);
    const best = c => c.squad.map(id => W.players[id]).filter(p => p && key(p) != null).map(key).sort((a, b) => b - a).slice(0, 5);
    const top = clubs.sort((a, b) => b.rep - a.rep);
    for (const c of top.slice(0, 5)) { const b = best(c); assert.ok(b[0] >= 15 && b[0] <= 20 && b[4] >= 13, `${c.name} best ${b}`); }
    const mid = top.filter(c => c.country === 'TR').slice(6, 12);
    for (const c of mid) { const b = best(c); assert.ok(b[0] <= 18 && b[2] >= 11, `${c.name} best ${b}`); }
    // CA is unchanged in meaning: computeCA agrees with stored CA, and the top of the world sits where it was
    assert.ok(P.slice(0, 500).every(p => Math.abs(computeCA(p) - p.ca) <= 1));
    const cas = P.map(p => p.ca).sort((a, b) => b - a);
    assert.ok(cas[0] >= 180 && cas[99] >= 160 && med(cas) >= 100 && med(cas) <= 125, `CA ${cas[0]} ${cas[99]} ${med(cas)}`);
  });
}

test('save migration to attribute scale v2 keeps CA and the profile, removes inflated 20s', async () => {
  const { migrateAttributeScale, computeCA, AT_SCALE } = await import('../src/world/ability.js');
  const { ATTRS, ATTR_GK } = await import('../src/world/schema.js');
  const W = await generateWorld({ mode: 'virtual', seed: 3, data });
  // rebuild an old-scale (CA = 10 × mean) version of every player: same CA, attributes ~4 points higher, 20s everywhere
  const old = {};
  for (const p of Object.values(W.players)) {
    for (const k of ATTRS) if (p.pos[0] === 'GK' || !ATTR_GK.includes(k)) p.at[k] = Math.max(1, Math.min(20, Math.round(p.at[k] * 1.35)));
    old[p.id] = p.ca;
  }
  delete W.ext.atScale;
  const t = Date.now(); const n = migrateAttributeScale(W); const ms = Date.now() - t;
  assert.ok(n > 1000 && ms < 3000, `${n} players in ${ms} ms`);
  assert.equal(W.ext.atScale, AT_SCALE);
  const P = Object.values(W.players);
  assert.ok(P.every(p => Math.abs(p.ca - old[p.id]) <= 2), 'CA kept');
  const n20 = P.reduce((s, p) => s + ATTRS.filter(k => p.at[k] >= 20).length, 0);
  assert.ok(n20 < P.length * 0.01, `${n20} twenties after migration`);
  const st = P.filter(p => p.pos[0] === 'ST'); const m = k => st.reduce((s, p) => s + p.at[k], 0) / st.length;
  assert.ok(m('fin') > m('tck') + 6, 'profile kept');
  assert.equal(migrateAttributeScale(W), 0, 'runs once');
  assert.ok(P.slice(0, 200).every(p => computeCA(p) === p.ca));
});

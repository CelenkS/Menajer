// Tactic-creation wizard planning (game/tactic-plan.js): squad profile, style fit, plan ranking and the assistant's XI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { squadProfile, styleFits, planXI, planFits, pickReason, MENTALITY, STYLE_NEEDS } from '../src/game/tactic-plan.js';
import { PRESETS } from '../src/match/roles.js';
import { makeTeam } from './match-fixtures.mjs';

const squad = (mod) => makeTeam(12, 'plan', { id: 7, mod }).players;

test('planXI fields eleven different players and never an injured one', () => {
  const ps = squad(); ps[0].inj = { type: 'x' };
  for (const P of PRESETS) {
    const x = planXI(ps, P.id);
    assert.equal(x.xi.length, 11, P.id);
    const ids = x.xi.map((s) => s.pid); assert.equal(new Set(ids).size, 11, P.id);
    assert.ok(!ids.includes(ps[0].id), 'injured player picked');
    assert.ok(x.avg > 0 && x.stars >= 0 && x.stars <= 5);
  }
  const k = planXI(ps, 'dengeli').xi.find((s) => s.g === 'GK'); assert.ok(ps.find((p) => p.id === k.pid).pos.includes('GK'), 'keeper in goal');
});

test('planFits ranks by XI quality, best plan fit 100, scores bounded', () => {
  const f = planFits(squad());
  assert.equal(f.length, PRESETS.length);
  for (let i = 1; i < f.length; i++) assert.ok(f[i - 1].avg >= f[i].avg);
  assert.equal(f[0].fit, 100); assert.ok(f.every((x) => x.fit > 0 && x.fit <= 100));
  const sub = planFits(squad(), ['kanat', 'uclu']); assert.equal(sub.length, 2);
});

test('styleFits follows the squad: runners suit pressing, technicians suit possession', () => {
  const run = styleFits(squad({ sta: 5, wor: 5, agg: 4, acc: 3, pac: 3, pas: -3, tec: -3, fir: -3, vis: -3 }));
  const tech = styleFits(squad({ pas: 5, tec: 5, fir: 5, vis: 5, dec: 3, sta: -3, wor: -3, agg: -3 }));
  const s = (L, id) => L.find((x) => x.id === id).score;
  assert.ok(s(run, 'pres') > s(run, 'sahip'), 'pressing over possession for runners');
  assert.ok(s(tech, 'sahip') > s(tech, 'pres'), 'possession over pressing for technicians');
  assert.equal(run.length, Object.keys(STYLE_NEEDS).length);
  for (const x of run) assert.ok(x.score >= 10 && x.score <= 95);
});

test('squadProfile: areas, families, key players; an empty area is flagged', () => {
  const ps = squad().filter((p) => !p.pos.includes('GK'));
  const pr = squadProfile(ps);
  assert.equal(pr.areas.find((a) => a.id === 'GK').verdict, 'Oyuncu yok');
  assert.equal(pr.key.length, 5); assert.ok(pr.fams.length >= 8);
  assert.ok(pr.areas.find((a) => a.id === 'CB').count >= 1);
});

test('pickReason names attributes in Turkish; mentality table covers 1..5', () => {
  const p = squad()[2]; const r = pickReason(p, planXI(squad(), 'dengeli').xi[2].ip);
  assert.match(r, /[a-zçğıöşü]+ \d+/);
  assert.deepEqual(MENTALITY.map((m) => m.v), [1, 2, 3, 4, 5]);
});

test('vsOpponent suggests a counter-style only when the squad can play it', async () => {
  const { vsOpponent, STYLE_PHILO } = await import('../src/game/tactic-plan.js');
  assert.equal(vsOpponent('pressing').style, 'direkt');
  assert.equal(vsOpponent('balanced'), null);
  assert.equal(vsOpponent('counter', [{ id: 'denge', score: 80 }, { id: 'sahip', score: 70 }]).style, 'sahip');
  assert.equal(vsOpponent('counter', [{ id: 'denge', score: 80 }, { id: 'sahip', score: 60 }]), null, 'too far below the best fit');
  for (const v of Object.values(STYLE_PHILO)) assert.ok(['possession', 'gegenpress', 'counter', 'direct', 'wing', 'balanced', 'defensive'].includes(v));
});

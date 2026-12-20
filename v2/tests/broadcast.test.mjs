// Broadcast identity (render/broadcast.js): deterministic per country, diverse across countries, safe without metadata;
// and the parameterised crowd sound / tifo / commentary keep their old behaviour without a profile.
import test from 'node:test';
import assert from 'node:assert/strict';
import { broadcastFor, matchConditions, flavourLine, introLines, forFixture, diversity, REAL_CODES, SHAPES, ARCH, setActive, clearActive, activeBroadcast, clockFor, teamLabel, cssVars, sunsetAt, inkOn } from '../src/render/broadcast.js';
import { venueModel } from '../src/audio/sfx.js';
import { planTifo, tifoLevel } from '../src/render/tifo.js';
import { lineFor } from '../src/render/commentary.js';

test('profile is deterministic and JSON-safe', () => {
  for (const c of ['TR', 'EN', 'BR', 'JP', 'ZZ']) {
    const a = broadcastFor({ country: c, key: `${c}1`, tier: 1, mode: 'real' }), b = broadcastFor({ country: c, key: `${c}1`, tier: 1, mode: 'real' });
    assert.deepEqual(a, b); assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
    const v1 = broadcastFor({ country: c, mode: 'virtual', seed: 77, countries: REAL_CODES }), v2 = broadcastFor({ country: c, mode: 'virtual', seed: 77, countries: REAL_CODES });
    assert.deepEqual(v1, v2);
  }
  const B = broadcastFor({ country: 'DE' });
  assert.deepEqual(matchConditions(B, { date: '2026-11-08', seed: 4, fid: 12, pitch: 16, clubId: 3 }), matchConditions(B, { date: '2026-11-08', seed: 4, fid: 12, pitch: 16, clubId: 3 }));
});

test('real countries: every league country has its own scoreboard and crowd', () => {
  const list = REAL_CODES.map((c) => broadcastFor({ country: c, mode: 'real' }));
  const d = diversity(list);
  assert.equal(d.n, 32); assert.equal(d.looks, 32, 'shape × palette unique'); assert.equal(d.atmo, 32, 'atmosphere vectors unique');
  assert.equal(d.shapes, SHAPES.length, 'all bug shapes in use'); assert.ok(d.archs >= 8, `fan cultures used: ${d.archs}`);
  // a few cultural anchors
  const P = (c) => broadcastFor({ country: c });
  assert.ok(P('TR').atmo.drums > 0.8 && P('TR').atmo.whistle > 0.8);
  assert.ok(P('EN').atmo.sing > P('ES').atmo.sing && P('EN').atmo.flares < 0.1);
  assert.ok(P('AR').atmo.horns > 0.5 && P('JP').atmo.flares === 0);
  assert.equal(P('BR').climate.south, true); assert.equal(P('NO').climate.type, 'nordic');
});

test('virtual worlds: distinct looks per country, reshuffled by seed', () => {
  for (const seed of [1, 2, 99, 123456]) {
    const list = REAL_CODES.map((c) => broadcastFor({ country: c, mode: 'virtual', seed, countries: REAL_CODES }));
    const d = diversity(list);
    assert.equal(d.looks, 32, `seed ${seed}: shape × palette unique`); assert.ok(d.atmo >= 30, `seed ${seed}: atmo ${d.atmo}`); assert.ok(d.archs >= 8);
    assert.ok(list.every((B) => B.generated && B.mode === 'virtual'));
  }
  const a = REAL_CODES.map((c) => broadcastFor({ country: c, mode: 'virtual', seed: 1, countries: REAL_CODES }).look.shape + broadcastFor({ country: c, mode: 'virtual', seed: 1, countries: REAL_CODES }).look.pal);
  const b = REAL_CODES.map((c) => broadcastFor({ country: c, mode: 'virtual', seed: 2, countries: REAL_CODES }).look.shape + broadcastFor({ country: c, mode: 'virtual', seed: 2, countries: REAL_CODES }).look.pal);
  assert.ok(a.filter((x, i) => x !== b[i]).length >= 24, 'another world, other broadcasts');
  // climate stays the real country's
  assert.equal(broadcastFor({ country: 'NO', mode: 'virtual', seed: 5 }).climate.type, 'nordic');
});

test('leagues within a country and competitions differ', () => {
  const t1 = broadcastFor({ country: 'TR', key: 'TR1', tier: 1 }), t2 = broadcastFor({ country: 'TR', key: 'TR2', tier: 2 }), cup = broadcastFor({ country: 'TR', key: 'TR-CUP', kind: 'cup' });
  assert.notEqual(t1.look.shape, t2.look.shape); assert.notEqual(t1.look.pal, cup.look.pal);
  const ask = broadcastFor({ key: 'ASK', kind: 'continental', venueCountry: 'TR' }), ak = broadcastFor({ key: 'AK', kind: 'continental', venueCountry: 'EN' });
  assert.notEqual(ask.look.shape + ask.look.pal, ak.look.shape + ak.look.pal);
  assert.equal(ask.atmo.drums, t1.atmo.drums, 'the crowd is the venue country\'s');
});

test('missing metadata never crashes', () => {
  for (const o of [undefined, null, {}, { country: 'ZZ' }, { kind: 'world' }, { country: 'tr', tier: 0 }, { venueCountry: 'XX', mode: 'virtual' }]) {
    const B = broadcastFor(o); assert.ok(B && B.look && B.atmo && B.kickoffs.length);
    const C = matchConditions(B, {}); assert.match(C.kickoff, /^\d\d:\d\d$/); assert.ok(C.weather.label && C.pitch.label);
    assert.equal(typeof flavourLine('kickoff', B, C), 'string'); assert.ok(Array.isArray(introLines(B, null)));
  }
  assert.ok(matchConditions(null, { date: 'kötü' }));
  assert.equal(forFixture(null, null), null); assert.equal(forFixture({}, { id: 1 }) !== undefined, true);
  const W = { seed: 3, mode: 'virtual', countries: { TR: { code: 'TR', leagues: [1], conf: 'EU' } }, comps: { 1: { key: 'TR1', kind: 'league', tier: 1, country: 'TR' } }, clubs: { 5: { country: 'TR', stadium: { pitch: 14 } } } };
  const r = forFixture(W, { id: 9, compId: 1, home: 5, away: 6, date: '2026-09-01' }); assert.ok(r.broadcast && r.conditions);
});

test('conditions: kick-off light, weather by climate', () => {
  assert.ok(sunsetAt(53, 12) < 16.5 && sunsetAt(53, 6) > 20.2 && sunsetAt(-34, 1) > 19.5);
  const EN = broadcastFor({ country: 'EN' });
  assert.equal(matchConditions(EN, { date: '2026-12-12', kickoff: '15:00' }).night, true);
  assert.equal(matchConditions(EN, { date: '2026-08-15', kickoff: '15:00' }).night, false);
  const kinds = (c, month) => { const B = broadcastFor({ country: c }); const k = {}; for (let i = 0; i < 400; i++) { const w = matchConditions(B, { date: `2026-${month}-10`, fid: i, seed: 7 }).weather.kind; k[w] = (k[w] || 0) + 1; } return k; };
  assert.ok((kinds('NO', '12').snow || 0) > 40, 'Norwegian winter snows'); assert.equal(kinds('SA', '12').snow || 0, 0);
  assert.ok((kinds('EN', '11').rain || 0) + (kinds('EN', '11').heavyRain || 0) > (kinds('ES', '11').rain || 0) + (kinds('ES', '11').heavyRain || 0));
});

test('flavour lines are Turkish, filled and per culture; English UI gets none', () => {
  const C = matchConditions(broadcastFor({ country: 'TR' }), { date: '2026-10-10' });
  for (const a of Object.keys(ARCH)) {
    const B = Object.assign(broadcastFor({ country: 'TR' }), { arch: a, id: `x${a}` });
    for (const m of ['kickoff', 'ambient', 'ft']) { const t = flavourLine(m, B, C, { kulup: 'Liman SK', sehir: 'Mersin' }); assert.ok(t.length > 10, `${a}/${m}`); assert.ok(!/[{}]/.test(t), t); }
    const t0 = flavourLine('kickoff', B, C, {}); assert.ok(!/^ |  /.test(t0), `no empty slots: ${t0}`);
  }
  globalThis.MJ_LANG = 'en'; try { assert.equal(flavourLine('kickoff', broadcastFor({ country: 'TR' }), C), ''); } finally { delete globalThis.MJ_LANG; }
});

test('look helpers', () => {
  assert.equal(clockFor('min', '22:14', '23'), "23'"); assert.equal(clockFor('min', "45+2'", '45+2'), "45+2'"); assert.equal(clockFor('mmss', '22:14'), '22:14');
  assert.equal(teamLabel({ short: 'Kuzeyşehir Gücü' }, 'title', 'KUZ'), 'Kuzeyşehir.'); assert.equal(teamLabel({ short: 'Liman' }, 'upper3', 'LİM'), 'LİM');
  const v = cssVars(broadcastFor({ country: 'DE' }), ['#FFFFFF', '#0A1A6E']); assert.equal(v['--bc-k0i'], '#111418'); assert.equal(v['--bc-k1i'], '#FFFFFF');
  assert.equal(inkOn('#F4C744'), '#111418');
});

test('crowd sound, tifo and commentary: unchanged without a profile, flavoured with one', () => {
  clearActive();
  const st = { fill: 0.8, atmo: 0.7 }, att = { n: 20000, seats: 25000 };
  const neutral = venueModel(st, att); assert.deepEqual(neutral.cul, { noise: 1, chant: 1, drums: 0, horns: 0, whistle: 0, clap: 0 });
  assert.ok(venueModel(Object.assign({ culture: broadcastFor({ country: 'AR' }).atmo }, st), att).loud > neutral.loud);
  const o = { level: 2, seed: 5, home: { name: 'Liman', city: 'Mersin' } };
  const plain = planTifo(o); assert.equal(plain.smoke, undefined);
  assert.equal(tifoLevel({ fill: 0.9, seats: 30000, atmo: 0.6 }), tifoLevel({ fill: 0.9, seats: 30000, atmo: 0.6, culture: null }));
  const banner = planTifo(Object.assign({ culture: broadcastFor({ country: 'DE' }).atmo }, o)); assert.equal(banner.main.pattern, 'textBand'); assert.equal(banner.style, 'banner');
  const pyro = planTifo(Object.assign({ culture: broadcastFor({ country: 'RS' }).atmo, derby: true }, o, { level: 3 })); assert.ok(pyro.flares && pyro.smoke);
  const jp = planTifo(Object.assign({ culture: broadcastFor({ country: 'JP' }).atmo }, o, { level: 3 })); assert.equal(jp.flares, false);
  const c = { name: () => 'X', team: (s) => (s ? 'B' : 'A'), score: [0, 0] };
  assert.equal(lineFor({ type: 'whistle', k: 'start' }, c).txt, 'Hakemin düdüğüyle maç başladı!');
  const B = broadcastFor({ country: 'TR' }); setActive(B, matchConditions(B, { date: '2026-10-10' }));
  try { assert.equal(activeBroadcast(), B); const t = lineFor({ type: 'whistle', k: 'start' }, c).txt; assert.ok(t.startsWith('Hakemin düdüğüyle maç başladı! ') && t.length > 40, t); }
  finally { clearActive(B); }
  assert.equal(activeBroadcast(), null);
});

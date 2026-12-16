// Separate in-possession / out-of-possession roles (design note ip-oop-roles, phase A): data, mapping, migration, lanes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORMATIONS, ROLES, roleParams, IP_ROLES, OOP_ROLES, IP_FORMATIONS, IP_EXTRA, SUGGEST_IP, mapSlots, LEGACY_MAP, REVERSE_MAP, DEFAULT_IP, DEFAULT_OOP,
  ipRoleOk, oopRoleOk, ipParams, oopParams, ADJ_FIELDS, laneStatic, PRESETS, presetSlots, ROLE_FAMILY, roleRatingPhase, slotRating, KEY_PHASE, ipRoleList, oopRoleList, LANE_META,
} from '../src/match/roles.js';
import { normTactics, defaultTactics } from '../src/match/tactics.js';

test('role tables: 38 in-possession + 23 out-of-possession roles, unique ids, Turkish text, key attributes, groups, occupancy', () => {
  assert.equal(Object.keys(IP_ROLES).length, 38); assert.equal(Object.keys(OOP_ROLES).length, 23);
  const ids = [...Object.keys(IP_ROLES), ...Object.keys(OOP_ROLES)]; assert.equal(new Set(ids).size, 61);
  for (const R of [...Object.values(IP_ROLES), ...Object.values(OOP_ROLES)]) {
    assert.ok(R.name && R.desc && R.key && R.g.length && R.pros && R.cons && R.fam, R.id);
    assert.ok(ROLE_FAMILY[R.fam].includes(R.id));
  }
  for (const R of Object.values(IP_ROLES)) assert.ok(R.occ && Array.isArray(R.occ.build) && Array.isArray(R.occ.final), R.id);
  for (const g of Object.keys(DEFAULT_IP)) { assert.ok(IP_ROLES[DEFAULT_IP[g]].g.includes(g), g); assert.ok(OOP_ROLES[DEFAULT_OOP[g]].g.includes(g), g); }
  assert.equal(Object.keys(IP_EXTRA).length, 4);
  for (const [id, defs] of Object.entries(IP_FORMATIONS)) { assert.equal(defs.length, 11, id); assert.equal(defs.filter((s) => s.g === 'GK').length, 1, id); }
  for (const [f, list] of Object.entries(SUGGEST_IP)) { assert.ok(FORMATIONS[f], f); for (const ip of list) assert.ok(IP_FORMATIONS[ip], ip); }
  assert.equal(ipRoleList().length, 38); assert.equal(oopRoleList().length, 23);
  for (const k of ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'S1', 'S2', 'S3', 'S4']) assert.ok(LANE_META[k].msg, k);
  for (const g of Object.keys(KEY_PHASE.oop)) assert.ok(Object.keys(KEY_PHASE.oop[g]).length, g);
});

test('mapSlots: deterministic, GK to GK, never crosses sides, golden mappings', () => {
  const name = (a, b) => { const m = mapSlots(FORMATIONS[a], IP_FORMATIONS[b]); return Object.fromEntries(FORMATIONS[a].map((s, i) => [s.slot, IP_FORMATIONS[b][m[i]].slot])); };
  assert.deepEqual(name('4-2-3-1', '3-2-5'), { GK: 'GK', DL: 'DCL', DCL: 'DC', DCR: 'DCR', DR: 'DMR', DML: 'DML', DMR: 'AMCR', AML: 'AML', AMC: 'AMCL', AMR: 'AMR', ST: 'ST' });
  assert.deepEqual(name('4-3-3', '2-3-5'), { GK: 'GK', DL: 'DML', DCL: 'DCL', DCR: 'DCR', DR: 'DMR', DM: 'DM', MCL: 'AMCL', MCR: 'AMCR', AML: 'AML', ST: 'ST', AMR: 'AMR' });
  assert.deepEqual(name('5-4-1', '3-4-2-1'), { GK: 'GK', WBL: 'WBL', DCL: 'DCL', DC: 'DC', DCR: 'DCR', WBR: 'WBR', ML: 'AML', MCL: 'MCL', MCR: 'MCR', MR: 'AMR', ST: 'ST' });
  for (const a of Object.keys(FORMATIONS)) for (const b of Object.keys(IP_FORMATIONS)) {
    const m1 = mapSlots(FORMATIONS[a], IP_FORMATIONS[b]), m2 = mapSlots(FORMATIONS[a], IP_FORMATIONS[b]);
    assert.deepEqual(m1, m2);
    if (!m1) continue;
    assert.equal(new Set(m1).size, 11, `${a}>${b}`);
    FORMATIONS[a].forEach((s, i) => {
      const d = IP_FORMATIONS[b][m1[i]];
      if (s.g === 'GK') assert.equal(d.g, 'GK');
      if (Math.abs(s.l) > 0.3 && Math.abs(d.l) > 0.3) assert.ok(Math.sign(s.l) === Math.sign(d.l), `${a}>${b} ${s.slot}>${d.slot}`);
    });
    if (a === b) assert.deepEqual(m1, FORMATIONS[a].map((_, i) => i));
  }
  for (const [a, list] of Object.entries(SUGGEST_IP)) for (const b of list) assert.ok(mapSlots(FORMATIONS[a], IP_FORMATIONS[b]), `${a}>${b}`);
});

test('migration: every legacy role × duty gives valid roles and reproduces the legacy numbers through the private adj', () => {
  for (const [f, defs] of Object.entries(FORMATIONS)) defs.forEach((s, i) => {
    for (const R of Object.values(ROLES)) {
      if (!R.g.includes(s.g)) continue;
      for (const duty of R.duties) {
        const slots = []; slots[i] = { role: R.id, duty };
        const t = normTactics({ formation: f, slots });
        const u = t.slots[i];
        assert.ok(ipRoleOk(u.ip, s, defs), `${f} ${s.slot} ${R.id}/${duty} ip ${u.ip}`);
        assert.ok(oopRoleOk(u.oop, s), `${f} ${s.slot} ${R.id}/${duty} oop ${u.oop}`);
        assert.equal(u.role, R.id); assert.equal(u.duty, duty);
        const L0 = roleParams(R.id, duty), ip = ipParams(u.ip, {}, new Set(), u.adj), op = oopParams(u.oop, {}, new Set(), u.adj);
        for (const k of ['push', 'width', 'run', 'shoot', 'dribble', 'cross', 'risk', 'hold', 'drop', 'rest', 'aerial', 'overlap', 'playmaker', 'roam', 'inside']) assert.ok(Math.abs(ip[k] - L0[k]) < 1e-6, `${R.id}/${duty} ${k} ${ip[k]} vs ${L0[k]}`);
        for (const k of ['press', 'track']) assert.ok(Math.abs(op[k] - L0[k]) < 1e-6, `${R.id}/${duty} ${k}`);
        assert.equal(op.keeper, L0.keeper);
        // a second pass is stable
        assert.deepEqual(normTactics(JSON.parse(JSON.stringify(t))).slots[i], u);
      }
    }
  });
  assert.ok(ADJ_FIELDS.includes('stayUp'));
  for (const [role, m] of Object.entries(LEGACY_MAP)) { assert.ok(ROLES[role], role); for (const d of Object.keys(m)) assert.ok(ROLES[role].duties.includes(d), `${role}/${d}`); }
  for (const [ip, [r, d]] of Object.entries(REVERSE_MAP)) { assert.ok(IP_ROLES[ip], ip); assert.ok(ROLES[r] && ROLES[r].duties.includes(d), ip); }
});

test('v2 tactics survive normTactics; IP shape, swaps, invalid roles and legacy edits are handled', () => {
  const t = normTactics({ ...defaultTactics('4-2-3-1'), ipFormation: '3-2-5' });
  assert.equal(t.v, 2); assert.equal(t.ipFormation, '3-2-5');
  assert.deepEqual(t.slots.map((s) => s.ipSlot), ['GK', 'DCL', 'DC', 'DCR', 'DMR', 'DML', 'AMCR', 'AML', 'AMCL', 'AMR', 'ST']);
  // the right back is now a DM in possession: his old full-back IP role is replaced by a valid DM role
  assert.ok(IP_ROLES[t.slots[4].ip].g.includes('DM'));
  const again = normTactics(JSON.parse(JSON.stringify(t)));
  assert.deepEqual(again.slots, t.slots); assert.equal(again.ipFormation, '3-2-5');
  // user swap of two IP slots (left CB ↔ right CB) is kept while both shapes stay the same
  const sw = JSON.parse(JSON.stringify(t)); [sw.slots[2].ipSlot, sw.slots[3].ipSlot] = [sw.slots[3].ipSlot, sw.slots[2].ipSlot];
  const s2 = normTactics(sw); assert.equal(s2.slots[2].ipSlot, 'DCR'); assert.equal(s2.slots[3].ipSlot, 'DC');
  // a v2 pick: invalid roles fall back to the group default, adj is dropped, the mirror follows REVERSE_MAP
  const v = JSON.parse(JSON.stringify(normTactics(defaultTactics('4-2-3-1'))));
  v.slots[1].ip = 'i_ufb'; v.slots[10].ip = 'i_ss'; v.slots[10].oop = 'o_stp';
  const n = normTactics(v);
  assert.equal(n.slots[1].ip, 'i_ufb'); assert.equal(n.slots[1].adj, undefined); assert.ok(ROLES[n.slots[1].role].g.includes('FB') && ROLES[n.slots[1].role].duties.includes(n.slots[1].duty));
  assert.equal(n.slots[10].ip, DEFAULT_IP.ST); assert.equal(n.slots[10].oop, 'o_stp');
  // an old reader changing role/duty re-migrates the slot
  const o = JSON.parse(JSON.stringify(n)); o.slots[10].role = 'tm'; o.slots[10].duty = 'su';
  const m = normTactics(o); assert.equal(m.slots[10].ip, 'i_tm'); assert.equal(m.slots[10].oop, 'o_sts');
  // unknown IP shape → null; same as OOP → null
  assert.equal(normTactics({ formation: '4-4-2', ipFormation: 'x' }).ipFormation, null);
  assert.equal(normTactics({ formation: '4-4-2', ipFormation: '4-4-2' }).ipFormation, null);
});

test('suitability: phase ratings and the combined slot rating', () => {
  const at = {}; for (const k of ['fin', 'otb', 'cmp', 'fir', 'ant', 'pac', 'acc', 'hea', 'dri', 'str', 'tec', 'wor', 'sta', 'agg', 'tea', 'pas', 'vis', 'dec', 'pos', 'tck', 'mar', 'jum', 'bra']) at[k] = 12;
  const st = { at: { ...at, wor: 18, sta: 18, agg: 17, acc: 16 }, pos: ['ST'] };
  assert.ok(roleRatingPhase(st, 'ST', 'o_stp', 'oop') > roleRatingPhase(st, 'ST', 'o_sth', 'oop'));
  const r = slotRating(st, FORMATIONS['4-2-3-1'][10], FORMATIONS['4-2-3-1'][10], { ip: 'i_st', oop: 'o_stp' });
  assert.ok(r > 10 && r < 20);
  const cb = { at, pos: ['DC'] };
  assert.ok(roleRatingPhase(cb, 'ST', 'i_st', 'ip') < roleRatingPhase(st, 'ST', 'i_st', 'ip'));
});

/** Build a v2 tactic from {slotCode: [ip, oop?]} on top of the default roles. */
function mk(formation, roles = {}, extra = {}) {
  const t0 = normTactics({ formation, ...extra });
  return normTactics({ ...t0, slots: t0.slots.map((s) => (roles[s.slot] ? { ...s, ip: roles[s.slot][0], oop: roles[s.slot][1] || s.oop } : s)) });
}
const ids = (t) => { const L = laneStatic(t); return { c: L.conflicts.map((c) => c.id + (c.side < 0 ? 'L' : c.side > 0 ? 'R' : '')).sort(), s: L.synergies.map((c) => c.id + (c.side < 0 ? 'L' : c.side > 0 ? 'R' : '')).sort() }; };

test('laneStatic: conflicts and synergies for hand-built tactics (incl. the three examples from the brief)', () => {
  const cases = [
    ['default 4-2-3-1', mk('4-2-3-1'), [], []],
    ['K1: touchline winger + overlapping back (example 1)', mk('4-2-3-1', { DL: ['i_ofb'], AML: ['i_w'] }), ['K1L'], []],
    ['S1: touchline winger + underlapping back (example 3)', mk('4-2-3-1', { DL: ['i_ufb'], AML: ['i_w'] }), [], ['S1L']],
    ['K2: inside forward + inverted back (example 2)', mk('4-2-3-1', { DL: ['i_ifb'], AML: ['i_if'] }), ['K2L'], []],
    ['S2: inside forward + overlapping back', mk('4-2-3-1', { DL: ['i_ofb'], AML: ['i_if'] }), [], ['S2L']],
    ['K2 both sides', mk('4-2-3-1', { DL: ['i_ifb'], AML: ['i_if'], DR: ['i_ifb'], AMR: ['i_if'] }), ['K2L', 'K2R'], []],
    ['K5: nobody runs in behind', mk('4-2-3-1', { ST: ['i_tm'], AML: ['i_iw'], AMR: ['i_iw'] }), ['K5'], []],
    ['K6: both backs high, no cover', mk('4-3-3', { DL: ['i_ofb'], DR: ['i_ofb'], AML: ['i_if'], AMR: ['i_if'] }), ['K6'], ['S2L', 'S2R']],
    ['S4: one high, one home', mk('4-3-3', { DL: ['i_ofb'], DR: ['i_sfb'], AML: ['i_if'] }), [], ['S2L', 'S4L']],
    ['K7: empty left + focus left', mk('4-2-3-1', { DL: ['i_ifb'], AML: ['i_if'] }, { focus: 'left' }), ['K2L', 'K7L'], []],
    // S3 empties both wings: a warnOnly K2 per side without a wide forward (UI warning; the engine ignores warnOnly)
    ['S3: false 9 + two inside forwards', mk('4-2-3-1', { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_if'] }), ['K2L', 'K2R'], ['S3']],
    ['S3 with one touchline winger', mk('4-2-3-1', { ST: ['i_f9'], AMC: ['i_ss'], AML: ['i_if'], AMR: ['i_w'] }), ['K2L'], ['S3']],
    ['ctl: false 9 + deep runner', mk('4-4-2', { STL: ['i_f9'], STR: ['i_af'] }), [], []],
  ];
  for (const [n, t, c, s] of cases) { const r = ids(t); assert.deepEqual(r.c, c.sort(), n + ' ' + JSON.stringify(r)); if (s.length) assert.deepEqual(r.s, s.sort(), n); }
  const s3 = laneStatic(mk('4-2-3-1', { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_if'] })).conflicts;
  assert.ok(s3.every((c) => c.warnOnly && c.why === 'S3' && c.k === 0.6), 'S3 K2 is a warning only, k 0.6 with balanced backs');
  assert.ok(laneStatic(mk('4-2-3-1', { DL: ['i_ifb'], AML: ['i_if'] })).conflicts.every((c) => !c.warnOnly), 'ordinary K2 stays a real conflict');
  // the S3 fix text's advice (one winger to Açık kanat + the AM to Gölge forvet) keeps S3 and adds no new conflict;
  // the winger alone would break S3 and empty the box (K4)
  const before = ids(mk('4-2-3-1', { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_if'] }));
  const fixed = ids(mk('4-2-3-1', { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_w'], AMC: ['i_ss'] }));
  assert.ok(fixed.c.every((c) => before.c.includes(c)) && fixed.c.length < before.c.length && fixed.s.includes('S3'), 'S3 fix: ' + JSON.stringify(fixed));
  assert.ok(ids(mk('4-2-3-1', { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_w'] })).c.includes('K4'), 'winger alone empties the box');
  assert.match(LANE_META.K2.fixS3, /Gölge forvet/);
  // K3 and K4 (both droppers): playmakers in one cell and nobody in the box
  const k = ids(mk('4-4-2', { STL: ['i_f9'], STR: ['i_dlf'] })).c; assert.ok(k.includes('K3') && k.includes('K4'));
  assert.ok(ids(mk('4-2-3-1', { ST: ['i_f9'], AMC: ['i_ap'] })).c.includes('K3'));
  // K1 strength is 1 for winger + overlapping back; K6 example also crowds the flank when wingers stay wide
  assert.equal(laneStatic(mk('4-2-3-1', { DL: ['i_ofb'], AML: ['i_w'] })).conflicts[0].k, 1);
});

test('presets: valid shapes and roles, no lane conflict', () => {
  for (const P of PRESETS) {
    const ps = presetSlots(P.id);
    const t = normTactics({ formation: ps.formation, ipFormation: ps.ipFormation, slots: ps.slots, ipMap: `${ps.formation}>${ps.ipFormation || ps.formation}` });
    t.slots.forEach((u, i) => { const r = P.roles[u.slot]; if (r) { assert.equal(u.ip, r[0], `${P.id} ${u.slot}`); assert.equal(u.oop, r[1], `${P.id} ${u.slot}`); if (r[2]) assert.equal(u.ipSlot, r[2], `${P.id} ${u.slot}`); } void i; });
    assert.deepEqual(laneStatic(t).conflicts, [], P.id);
  }
});

test('validateShape and shapePreview: presets and AI tactics pass, a flip warns about debt, broken roles are errors', async () => {
  const { validateShape, shapePreview, teamDebt, DEBT0 } = await import('../src/match/shape.js');
  const { aiTactics } = await import('../src/match/tactics.js');
  for (const P of PRESETS) {
    const ps = presetSlots(P.id);
    const v = validateShape(normTactics({ formation: ps.formation, ipFormation: ps.ipFormation, slots: ps.slots, ipMap: `${ps.formation}>${ps.ipFormation || ps.formation}` }));
    assert.equal(v.errors.length, 0, P.id + JSON.stringify(v.errors));
    assert.ok(['kısa', 'orta', 'uzun'].includes(v.debtWord));
  }
  for (const style of ['possession', 'counter', 'pressing', 'wing', 'balanced', 'defensive']) for (let k = 0; k < 4; k++) {
    const t = aiTactics({ style, rel: 0, rng: (() => { let x = k + 1; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); })() });
    assert.equal(t.v, 2); assert.ok(t.slots.every((u) => u.ip && u.oop && !u.adj), style);
    assert.equal(validateShape(t).errors.length, 0, style);
  }
  const f0 = normTactics({ formation: '5-4-1', ipFormation: '2-3-5' });
  const flip = validateShape(normTactics({ ...f0, slots: f0.slots.map(({ adj, adjFor, ...u }) => u) })); // v2 roles (no legacy adj)
  assert.ok(flip.warnings.some((w) => w.id === 'debt'));
  const legacy = normTactics({ formation: '4-2-3-1' });
  assert.ok(teamDebt(legacy) > 60 && teamDebt(legacy) < DEBT0 * 1.25);
  const bad = JSON.parse(JSON.stringify(legacy)); bad.slots[10].ip = 'i_cb'; // normTactics repairs it; validate the raw object
  bad.v = 2; assert.ok(!validateShape(bad).ok);
  const p0 = normTactics({ formation: '4-2-3-1', ipFormation: '3-2-5' });
  const prev = shapePreview(normTactics({ ...p0, slots: p0.slots.map(({ adj, adjFor, ...u }) => u) }));
  assert.equal(prev.length, 11); assert.equal(prev[4].slot, 'DR'); assert.equal(prev[4].ipSlot, 'DMR');
  assert.ok(prev[4].ip.y < prev[4].oop.y - 5, 'the inverting right back is more central in possession');
});

test('engine: v2 roles play a match (IP slot, merged params, lanes, report fields); migrated legacy keeps legacy params', async () => {
  const { simulateMatch } = await import('../src/match/engine.js');
  const { makeTeam } = await import('./match-fixtures.mjs');
  const ps = presetSlots('pozisyon');
  const t = normTactics({ ...defaultTactics(ps.formation), formation: ps.formation, ipFormation: ps.ipFormation, slots: ps.slots, ipMap: `${ps.formation}>${ps.ipFormation}` });
  const { result, match } = simulateMatch({ home: makeTeam(12, 'v2a', { id: 1 }), away: makeTeam(12, 'v2b', { id: 2 }), tactics: { home: t, away: defaultTactics() }, seed: 'v2', lite: true });
  const T = match.teams[0];
  const dr = T.xi.find((p) => p.sd.slot === 'DR');
  assert.equal(dr.sdI.slot, 'DMR'); assert.equal(dr.ipRole, 'i_anc'); assert.equal(dr.oopRole, 'o_fbd'); assert.equal(dr.rp.legacy, undefined);
  assert.ok(T.lanesStatic && !T.legacyOnly); assert.ok(match.teams[1].legacyOnly && !match.teams[1].lanesStatic);
  assert.ok(match.teams[1].xi.every((p) => p.rp.legacy && p.rpO.legacy));
  const rep = match.report ? match.report() : null;
  if (rep) { assert.equal(rep.teams[0].shapes.oop, ps.formation); assert.ok([ps.ipFormation, '2-3-5'].includes(rep.teams[0].shapes.ip)) /* the AI manager may switch to 2-3-5 when chasing late */; assert.ok(rep.players.some((p) => p.ipRole === 'i_anc')); }
  assert.ok(result.stats[0].passes > 200);
});

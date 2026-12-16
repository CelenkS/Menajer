// T4: delegation to staff — assistant runs training / match prep / individual focus / opposition instructions,
// set-piece coach runs set pieces; quality follows the staff member's attributes; user overrides take an area back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDays } from '../src/career/sandbox.js';
import { normTactics, defaultTactics, pickXI } from '../src/match/tactics.js';
import * as deleg from '../src/career/delegation.js';
import * as training from '../src/career/training.js';
import * as fam from '../src/career/familiarity.js';
import { staffOf } from '../src/career/staff.js';
import { isInjured } from '../src/career/injuries.js';
import { ACTIONS, sel } from '../src/career/api.js';

const CID = 1005;
/** Sandbox career with a 4-2-3-1 XI; the assistant's decision attributes set to q; no set-piece coach unless keepSp. */
function world(q, { seed = 7, keepSp = false } = {}) {
  const { W, ctx } = createWorld({ seed, userClubId: CID });
  const c = W.clubs[CID];
  if (!keepSp) c.staffIds = c.staffIds.filter((id) => W.people[id].role !== 'setpiece');
  const a = staffOf(W, CID).find((s) => s.role === 'assistant');
  for (const k of ['tactical', 'fitness', 'manMgmt', 'analysis', 'setPieces', 'attacking', 'defending', 'technical']) a.sat[k] = q;
  const t = normTactics(defaultTactics('4-2-3-1')); const xi = pickXI(c.squad.map((id) => W.players[id]), t); t.slots.forEach((s, i) => { s.pid = xi[i] && xi[i].id; }); c.tactics = t;
  return { W, ctx, c, a };
}
const game = (W, ctx) => ({ W, __careerCtx: { W, ...ctx } });
const delegateAll = (W, ctx) => { for (const a of deleg.DELEG_AREAS) assert.equal(deleg.setDelegation(W, ctx, a.id, 'staff').ok, true, a.id); };
/** Days in the next n whose plan breaks a rule: load > 4 within two days of a match. */
function heavyBeforeMatches(W, ctx, n) {
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const toM = training.daysToNextMatch(W, CID);
    const ss = training.sessionsToday(W, CID);
    if (ss[0] !== 'match' && toM <= 2 && training.dayLoad(ss, training.ensure(W.clubs[CID]).intensity) > 4) bad++;
    assert.ok(ss.length <= 3);
    runDays(W, ctx, 1);
  }
  return bad;
}

test('delegation view, validation, and a manual change takes the area back', () => {
  // Arrange
  const { W, ctx } = world(12);
  // Act
  const bad = deleg.setDelegation(W, ctx, 'cooking', 'staff');
  const ok = deleg.setDelegation(W, ctx, 'training', 'assistant');
  const v = sel.delegation(W);
  const planned = !!training.ensure(W.clubs[CID]).plan;
  const r = ACTIONS['training.setIntensity'].run(game(W, ctx), { intensity: 'low' });
  // Assert
  assert.equal(bad.ok, false);
  assert.equal(ok.ok, true);
  assert.deepEqual(v.areas.map((a) => a.id), ['training', 'matchPrep', 'individual', 'setpieces', 'opposition']);
  const tr = v.areas.find((a) => a.id === 'training');
  assert.equal(tr.who, 'staff'); assert.equal(tr.staff.role, 'assistant'); assert.ok(tr.staff.quality > 10 && tr.options.length === 2);
  assert.equal(v.areas.find((a) => a.id === 'setpieces').staff.role, 'assistant', 'no set-piece coach → the assistant');
  assert.ok(planned, 'the assistant planned the week at once');
  assert.ok(r && !r.error);
  assert.equal(sel.delegation(W).areas[0].who, 'user', 'the override took training back');
  assert.equal(training.ensure(W.clubs[CID]).plan, undefined);
  assert.match(sel.delegation(W).notes[0].text, /yeniden sizde/);
});

test('a good assistant keeps the load down before matches and explains his week; a poor one overloads', () => {
  // Arrange
  const good = world(18), poor = world(4);
  for (const w of [good, poor]) { deleg.setDelegation(w.W, w.ctx, 'training', 'staff'); deleg.setDelegation(w.W, w.ctx, 'matchPrep', 'staff'); }
  // Act: 10 weeks from 1 Jul (pre-season, then the league)
  const g = heavyBeforeMatches(good.W, good.ctx, 70), p = heavyBeforeMatches(poor.W, poor.ctx, 70);
  const notes = sel.delegation(good.W).notes.filter((n) => n.area === 'training');
  // Assert
  assert.equal(g, 0, 'good assistant: never above load 4 within two days of a match');
  assert.ok(p >= 2 && p > g, `poor assistant overloads before matches (${p} of about 10 days; 3–5 across seeds)`);
  assert.ok(notes.length >= 8 && notes.some((n) => /maçı var/.test(n.text)) && notes.some((n) => /yoğunluk/.test(n.text)), notes.slice(0, 3).map((n) => n.text).join(' / '));
});

test('a good assistant works on the familiarity gaps: the new tactic is learnt faster than with a poor one', () => {
  // Arrange
  const good = world(17), poor = world(5);
  for (const w of [good, poor]) for (const a of ['training', 'matchPrep', 'individual']) deleg.setDelegation(w.W, w.ctx, a, 'staff');
  // Act
  runDays(good.W, good.ctx, 28); runDays(poor.W, poor.ctx, 28); // four weeks: the clearest gap (both near the ceiling by six)
  const fg = fam.evaluate(good.W, CID).overall, fp = fam.evaluate(poor.W, CID).overall;
  const gap = sel.delegation(good.W).notes.find((n) => /uyumu zayıf/.test(n.text));
  // Assert
  assert.ok(fg > fp + 4, `familiarity after 4 weeks: good ${fg.toFixed(0)} vs poor ${fp.toFixed(0)}`);
  assert.ok(fg - fp < 25, 'clear but not decisive');
  assert.ok(gap, 'he says which area he is working on');
  // individual focus: a good assistant picks each player's weakest key attribute
  const t = training.ensure(good.W.clubs[CID]);
  // (each pick has a 3% slip even for a good assistant, so this is checked across the squad)
  const KEY = { DC: ['tck', 'mar', 'hea', 'pos', 'jum', 'str', 'ant', 'con', 'bra'] };
  const dcs = good.W.clubs[CID].squad.map((id) => good.W.players[id]).filter((p) => p.pos[0] === 'DC');
  const sq = good.W.clubs[CID].squad.map((id) => good.W.players[id]).filter((p) => p.at && t.ind[p.id]);
  const weakest = sq.filter((p) => { const f = t.ind[p.id].focus; return f && Object.values(p.at).length && (KEY[p.pos[0]] ? KEY[p.pos[0]].includes(f) : true); });
  assert.ok(dcs.some((p) => t.ind[p.id] && KEY.DC.includes(t.ind[p.id].focus)), 'centre-backs work on a defensive key attribute');
  assert.ok(weakest.length >= sq.length * 0.85, `${weakest.length}/${sq.length} players have a key-attribute focus`);
});

test('the set-piece coach picks takers and routines from the squad; a poor coach misjudges; editing takes it back', () => {
  // Arrange
  const { W, ctx, c } = world(10, { keepSp: true });
  const sp = staffOf(W, CID).find((s) => s.role === 'setpiece'); for (const k in sp.sat) sp.sat[k] = 19;
  const xi = c.tactics.slots.map((s) => W.players[s.pid]).filter((p) => p.pos[0] !== 'GK');
  const bestCorner = xi.slice().sort((a, b) => (b.at.cor * 0.6 + b.at.cro * 0.25 + b.at.tec * 0.15) - (a.at.cor * 0.6 + a.at.cro * 0.25 + a.at.tec * 0.15))[0];
  const bestPen = xi.slice().sort((a, b) => (b.at.pen * 0.6 + b.at.cmp * 0.3 + b.at.fin * 0.1) - (a.at.pen * 0.6 + a.at.cmp * 0.3 + a.at.fin * 0.1))[0];
  // Act
  deleg.setDelegation(W, ctx, 'setpieces', 'staff');
  const takers = { ...c.tactics.takers }; const note = sel.delegation(W).notes[0];
  // poor coaches on 40 different XIs: how often do they miss the best corner taker?
  let miss = 0, missGood = 0;
  for (let i = 0; i < 40; i++) {
    const pool = xi.map((p, j) => ({ ...p, id: p.id * 100 + i, at: { ...p.at, cor: Math.max(1, Math.min(20, p.at.cor + ((i * 7 + j * 13) % 9) - 4)) } }));
    // a miss = a clearly worse taker (half a point of corner score); near-ties are not misjudgements (scale v2 packs them)
    const sc = (p) => p.at.cor * 0.6 + p.at.cro * 0.25 + p.at.tec * 0.15, top = Math.max(...pool.filter((p) => p.pos[0] !== 'GK').map(sc));
    const worse = (id) => sc(pool.find((p) => p.id === id)) < top - 0.5;
    if (worse(deleg.spPlan(pool, { id: 'weak', sat: { setPieces: 4, tactical: 4 } }).takers.corner)) miss++;
    if (worse(deleg.spPlan(pool, { id: 'good', sat: { setPieces: 19, tactical: 19 } }).takers.corner)) missGood++;
  }
  const same = deleg.spPlan(xi, { id: 'weak', sat: { setPieces: 4, tactical: 4 } });
  // the user edits the routines on the tactics screen
  c.tactics.routines = { ...c.tactics.routines, corner: 'edge' };
  runDays(W, ctx, 1);
  // Assert
  assert.equal(takers.corner, bestCorner.id); assert.equal(takers.pen, bestPen.id);
  assert.match(note.text, /Kornerleri .+ kullanacak/);
  assert.ok(miss >= 8 && missGood <= 3, `poor coach misses the best corner taker ${miss}/40, good ${missGood}/40`);
  assert.deepEqual(deleg.spPlan(xi, { id: 'weak', sat: { setPieces: 4, tactical: 4 } }), same, 'stable for the same XI');
  assert.equal(sel.delegation(W).areas.find((a) => a.id === 'setpieces').who, 'user');
  assert.equal(c.tactics.routines.corner, 'edge', 'the user\'s choice stays');
});

test('opposition instructions are set the day before a match', () => {
  // Arrange
  const { W, ctx, c } = world(16);
  deleg.setDelegation(W, ctx, 'opposition', 'staff');
  // Act: run until the day after the first match
  let set = null;
  for (let i = 0; i < 60 && !set; i++) { runDays(W, ctx, 1); if (Object.keys(c.tactics.opp || {}).length) set = { ...c.tactics.opp }; }
  // Assert
  assert.ok(set, 'instructions set');
  for (const v of Object.values(set)) assert.ok(v.tight === 1 || v.press === 1 || v.foot === 1);
  assert.ok(sel.delegation(W).notes.some((n) => n.area === 'opposition' && /maçı için/.test(n.text)));
});

test('season slice, 5/20 vs 17/20 assistant on the same squad: better familiarity, fewer training injuries', () => {
  // Arrange
  const runs = [5, 17].map((q) => { const w = world(q); delegateAll(w.W, w.ctx); return w; });
  // Act
  const out = runs.map(({ W, ctx, c }) => {
    let tinj = 0; const was = new Set(); const famAt = [];
    for (let d = 1; d <= 112; d++) {
      runDays(W, ctx, 1);
      for (const id of c.squad) { const p = W.players[id]; const i = isInjured(W, p); if (i && !was.has(id)) { if (p.inj.context === 'training') tinj++; was.add(id); } if (!i) was.delete(id); }
      if (d % 28 === 0) famAt.push(fam.evaluate(W, CID).overall);
    }
    return { tinj, famAt };
  });
  // Assert
  const [weak, good] = out;
  assert.ok(good.famAt[0] >= weak.famAt[0] && good.famAt[1] > weak.famAt[1] + 2 && good.famAt[2] > weak.famAt[2], `familiarity ${weak.famAt.map(Math.round)} vs ${good.famAt.map(Math.round)}`);
  assert.ok(good.tinj <= weak.tinj, `training injuries weak ${weak.tinj} vs good ${good.tinj}`);
});

test('edits made directly on the training screen (not through actions) also take the area back', () => {
  // Arrange
  const { W, ctx, c } = world(12);
  deleg.setDelegation(W, ctx, 'training', 'staff'); deleg.setDelegation(W, ctx, 'individual', 'staff');
  runDays(W, ctx, 3);
  // Act: the port writes club.training directly
  const t = training.ensure(c); t.schedule = t.schedule.map((d) => d.slice()); t.schedule[2] = ['attack', 'attack', 'rest'];
  const pid = c.squad[0]; t.ind[pid] = { ...(t.ind[pid] || {}), focus: 'fin' };
  runDays(W, ctx, 1);
  // Assert
  const v = sel.delegation(W);
  assert.equal(v.areas.find((a) => a.id === 'training').who, 'user');
  assert.equal(v.areas.find((a) => a.id === 'individual').who, 'user');
  assert.equal(t.ind[pid].focus, 'fin');
});

test('tactics-screen edits through the port take set pieces / opposition back at once (tacticsEdited)', () => {
  // Arrange
  const { W, ctx } = world(10);
  delegateAll(W, ctx);
  // Act
  const none = deleg.tacticsEdited(W, { mentality: 'positive' });
  const sp = deleg.tacticsEdited(W, { takers: { corner: 1 } });
  const again = deleg.tacticsEdited(W, { routines: { corner: 'near' } });
  const opp = deleg.tacticsEdited(W, { opp: {} });
  const who = Object.fromEntries(sel.delegation(W).areas.map((a) => [a.id, a.who]));
  // Assert
  assert.deepEqual(none, []); assert.deepEqual(sp, ['setpieces']); assert.deepEqual(again, [], 'already the user\'s');
  assert.deepEqual(opp, ['opposition']);
  assert.equal(who.setpieces, 'user'); assert.equal(who.opposition, 'user'); assert.equal(who.training, 'staff');
  assert.match(sel.delegation(W).notes[0].text, /yeniden sizde/);
});

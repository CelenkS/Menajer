// The assistant's line-up advice (game/xi-advice.js via sel.suggestXI / act.applyBestXI): only meaningful changes
// against the CURRENT XI, ranked and capped — never "change everyone", never count moves inside the XI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sel, act } from '../src/game/ui-port.js';
import { MAX_OPTIONAL, gapFor } from '../src/game/xi-advice.js';

test('line-up advice: holes always, otherwise few ranked upgrades; swaps inside the XI are not changes', { timeout: 300000 }, async () => {
  await act.newCareer({ mode: 'virtual', seed: 21, manager: { name: 'Deniz Yalçın', nat: 'TR', lic: 'pro' } });
  const W = sel.world();
  const club = Object.values(W.clubs).filter(c => c.compId != null && W.comps[c.compId].tier === 1).sort((a, b) => b.rep - a.rep)[3];
  assert.ok(await act.takeJob(club.id, { lic: 'pro' }));
  // empty XI: every slot is a hole and "En iyi 11" fills all of them
  assert.equal(sel.suggestXI().length, 11);
  act.applyBestXI();
  assert.deepEqual(sel.suggestXI(), [], 'the best XI needs no change');
  const t = sel.tactics(), xi = t.slots.map(s => s.pid);
  // two centre-backs swap places: same players, so nothing to change
  const a = t.slots.find(s => s.slot === 'DCL'), b = t.slots.find(s => s.slot === 'DCR');
  [a.pid, b.pid] = [b.pid, a.pid];
  assert.ok(sel.suggestXI().every(c => !xi.includes(c.pid)), 'a player already in the XI is never "brought in"');
  // the worst eleven outfielders + keeper: the advice is capped and ranked, each with a Turkish reason
  const rest = W.clubs[club.id].squad.map(id => W.players[id]).filter(p => !xi.includes(p.id) && !p.inj);
  const gk = rest.find(p => p.pos[0] === 'GK'), out = rest.filter(p => p !== gk).sort((x, y) => x.ca - y.ca);
  t.slots.forEach((s, i) => { s.pid = i === 0 ? (gk || W.players[xi[0]]).id : (out[i - 1] || W.players[xi[i]]).id; });
  const ch = sel.suggestXI();
  assert.ok(ch.length >= 1 && ch.length <= MAX_OPTIONAL, `${ch.length} changes`);
  for (let i = 1; i < ch.length; i++) assert.ok(ch[i - 1].gap >= ch[i].gap, 'ranked by impact');
  assert.ok(ch.every(c => typeof c.reason === 'string' && /mevki|yorgun|sakat|cezalı|boş/.test(c.reason)), ch.map(c => c.reason).join(' | '));
  assert.ok(ch.every(c => c.kind !== 'better' || c.gap >= gapFor(10) - 0.6), 'only clear gaps');
  // applying changes only the advised slots; the replaced starters go to the bench
  const before = t.slots.map(s => s.pid);
  act.applyBestXI();
  const after = sel.tactics().slots.map(s => s.pid);
  const moved = after.filter((pid, i) => pid !== before[i]).length;
  assert.equal(moved, ch.length);
  // an injured starter is always flagged first, with the reason
  act.applyBestXI(); act.applyBestXI();
  const t2 = sel.tactics(), st = W.players[t2.slots[10].pid];
  st.inj = { until: '2099-01-01', type: 'test', days: 30 };
  const c2 = sel.suggestXI();
  assert.equal(c2[0].slot, t2.slots[10].slot); assert.equal(c2[0].kind, 'unavail'); assert.match(c2[0].reason, /sakat/);
});

// "İlgi %" in the transfer search: the shown percentage comes from the same rules that decide a signing, so it has to
// predict what happens when a manager actually tries: the agent refuses to talk (interest), personal terms fail, or the
// board vetoes the wage (wage budget). Low % → mostly refused, high % → mostly signed; a refusal reads 0 and "Reddeder".
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/career/sandbox.js';
import * as contracts from '../src/career/contracts.js';
import { wageBill } from '../src/career/finance.js';
import { SHIFT_RATE } from '../src/career/board.js';
import { signOutlook, outlookFor, outlookTone } from '../src/career/outlook.js';

/**
 * What a sensible manager gets when he tries to sign `p` (personal terms only; the selling club is another matter):
 * opens talks, offers the demand, then +10% and +20% wage while the agent stays at the table; a wage that does not fit
 * the room is covered from the transfer budget when the fee leaves enough, else the board vetoes it.
 */
function tryToSign(W, ctx, p, club) {
  const kind = p.clubId == null ? 'free' : 'transfer';
  const r = contracts.openTalk(W, ctx, p.id, club.id, kind, {});
  if (!r.ok) return false;
  const t = r.talk; let agreed = null;
  for (const up of [1, 1.1, 1.2]) {
    const offer = { ...t.demand, wage: Math.round(t.demand.wage * up) };
    const res = contracts.propose(W, ctx, t.id, offer);
    if (res.status === 'accepted') { agreed = res.terms; break; }
    if (res.status === 'walked') break;
  }
  delete W.career.talks[t.id];
  if (!agreed) return false;
  const f = club.finance; const room = f.wageBudget - wageBill(W, club.id);
  const shift = Math.max(0, f.transferBudget - (p.clubId == null ? 0 : p.value || 0)) / SHIFT_RATE;
  return agreed.wage <= room + shift;
}

function sample(seed, userClubId, tight) {
  const { W, ctx } = createWorld({ seed, userClubId, userRep: 45, licence: 'a' });
  const club = W.clubs[W.me.clubId];
  // a tighter wage budget makes the board's veto part of the sample
  if (tight) Object.assign(club.finance, { wageBudget: wageBill(W, club.id) + 25000, transferBudget: 2e6 });
  const ps = Object.values(W.players).filter((p) => !p.retired && !p.youth && p.clubId !== club.id).filter((_, i) => i % 7 === 0).slice(0, 260);
  return ps.map((p) => { const o = signOutlook(W, p, club); return { o, ok: tryToSign(W, ctx, p, club) }; });
}

test('İlgi %: low shown percentages refuse, high ones sign, refusals read 0', () => {
  const rows = [...sample(21, 1005, false), ...sample(21, 1026, false), ...sample(9, 1026, true)];
  const rate = (xs) => (xs.length ? xs.filter((x) => x.ok).length / xs.length : NaN);
  const low = rows.filter((x) => x.o.pct < 30), mid = rows.filter((x) => x.o.pct >= 30 && x.o.pct <= 70), high = rows.filter((x) => x.o.pct > 70);
  assert.ok(low.length >= 20 && high.length >= 20, `enough of both ends (low ${low.length}, high ${high.length})`);
  assert.ok(rate(low) <= 0.2, `under 30% mostly refuse (signed ${(rate(low) * 100).toFixed(0)}% of ${low.length})`);
  assert.ok(rate(high) >= 0.85, `over 70% mostly sign (signed ${(rate(high) * 100).toFixed(0)}% of ${high.length})`);
  if (mid.length >= 10) assert.ok(rate(mid) >= rate(low) && rate(mid) <= rate(high) + 1e-9, 'the middle sits in between');
  // a hard refusal is exact: 0%, "refuse" tone, never signs
  for (const x of rows.filter((r) => r.o.refuses)) { assert.equal(x.o.pct, 0); assert.equal(x.o.tone, 'refuse'); assert.equal(x.ok, false); }
  // every row explains itself in Turkish, at most three reasons
  for (const x of rows) { assert.ok(x.o.reasons.length <= 3); if (x.o.pct < 70) assert.ok(x.o.reasons.some((r) => r.neg), 'a low figure names what puts him off'); }
});

test('İlgi %: tone bands and the memoised list reader', () => {
  assert.equal(outlookTone(85, false), 'ok'); assert.equal(outlookTone(70, false), 'ok');
  assert.equal(outlookTone(55, false), 'warn'); assert.equal(outlookTone(39, false), 'neg'); assert.equal(outlookTone(90, true), 'refuse');
  const { W } = createWorld({ seed: 21, userClubId: 1026, userRep: 45, licence: 'a' });
  const p = Object.values(W.players).find((x) => x.clubId != null && x.clubId !== W.me.clubId);
  const a = outlookFor(W, p.id), b = outlookFor(W, p.id);
  assert.equal(a, b, 'same day and budgets: cached');
  W.clubs[W.me.clubId].finance.wageBudget = 1;
  const c = outlookFor(W, p.id);
  assert.notEqual(a, c, 'a budget change recomputes');
  assert.ok(c.pct <= 35 || c.refuses, 'no wage room: low');
  assert.equal(outlookFor(W, W.clubs[W.me.clubId].squad[0]), null, 'own players have no outlook');
});

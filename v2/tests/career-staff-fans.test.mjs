// T4 round 3: staff market (hire/release with reputation, limits, wage room and real effects), the supporters' feed
// (results, derbies, runs, transfers, anger when it goes badly) and scouting jobs that lift the attribute fog.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, runDay, runDays } from '../src/career/sandbox.js';
import * as staff from '../src/career/staff.js';
import * as fans from '../src/career/fans.js';
import * as scouting from '../src/career/scouting.js';
import { ACTIONS, sel } from '../src/career/api.js';

const world = (o = {}) => createWorld({ seed: o.seed ?? 31, userClubId: o.club ?? 1005, userRep: o.rep ?? 55, licence: 'a' });
const game = (W) => ({ W });
const run = (g, type, p) => { const a = ACTIONS[type]; const err = a.validate && a.validate(g, p); return err ? { error: err } : a.run(g, p); };
const freeOf = (W, role) => Object.values(W.people).filter((s) => s.clubId == null && s.role === role && !s.retired);

test('staff market: each role hired through the action changes its real effect; release pays compensation', () => {
  // Arrange: a mid club; make the wage room generous so only the person's answer decides
  const { W, ctx } = world();
  const g = game(W); const club = W.clubs[W.me.clubId];
  club.finance.wageBudget = 1e6; club.finance.balance = 5e7;
  const cases = [['physio', 'injuryDays', -1], ['fitness', 'recovery', 1], ['setpiece', 'setPiece', 1], ['gkcoach', 'train', 1], ['assistant', 'tacFamiliarity', 1], ['scout', 'scoutSpeed', 1]];
  for (const [role, key, dir] of cases) {
    // make room in the role, then put a top-class free agent on the market
    const mine = club.staffIds.map((id) => W.people[id]).filter((s) => s.role === role);
    for (const s of mine) run(g, 'staff.release', { personId: s.id });
    const before = staff.effects(W, club.id);
    const star = staff.genStaff(W, () => 0.5, role, 19, 'TR');
    club.rep = 90; // a big club: the star is interested
    // Act
    const r = run(g, 'staff.hire', { personId: star.id });
    // Assert
    assert.equal(r.ok, true, role + ': ' + (r.error || r.msg));
    assert.equal(W.people[star.id].clubId, club.id);
    assert.ok(W.people[star.id].contract.wage >= r.wage && r.years >= 1 && r.years <= 4);
    const after = staff.effects(W, club.id);
    const v = (e) => (key === 'train' ? e.train.gk : e[key]);
    assert.ok((v(after) - v(before)) * dir > 0, `${role}: ${key} ${v(before)} → ${v(after)}`);
  }
  // release with time left on the contract costs half the rest
  const someone = club.staffIds.map((id) => W.people[id]).find((s) => s.contract && s.contract.until > W.date);
  const bal = club.finance.balance;
  const rel = run(g, 'staff.release', { personId: someone.id });
  assert.equal(rel.ok, true);
  assert.ok(rel.paid > 0 && club.finance.balance === bal - rel.paid);
  // money in the game's short form (as the UI's fmt.money), never a raw '616.857 €'
  assert.match(rel.msg, /Sözleşme tazminatı: €[\d.,]+(?:M| bin|K)?\./); assert.doesNotMatch(rel.msg, /\d \u20ac/);
  assert.equal(W.people[someone.id].clubId, null);
  assert.ok(run(g, 'staff.release', { personId: someone.id }).error, 'releasing someone not on the staff is refused');
});

test('staff market: reputation, role limit, board wage room and wage are all answered in Turkish', () => {
  // Arrange
  const { W } = world();
  const g = game(W); const club = W.clubs[W.me.clubId];
  club.finance.wageBudget = 1e6; club.finance.balance = 5e7;
  // Act + Assert: a world-class coach turns a small club down
  club.rep = 20;
  const star = staff.genStaff(W, () => 0.5, 'fitness', 20, 'TR');
  const mine = club.staffIds.filter((id) => W.people[id].role === 'fitness'); for (const id of mine) run(g, 'staff.release', { personId: id });
  const o1 = sel.staffOffer(W, star.id);
  assert.equal(o1.ok, false); assert.equal(o1.code, 'interest'); assert.match(o1.msg, /kulüp/);
  assert.ok(run(g, 'staff.hire', { personId: star.id }).error);
  // the same coach accepts a big club, but asks for what he is worth
  club.rep = 92;
  const o2 = sel.staffOffer(W, star.id); assert.equal(o2.ok, true, o2.msg);
  const low = run(g, 'staff.hire', { personId: star.id, terms: { wage: Math.round(o2.ask * 0.5) } });
  assert.match(low.error, /en az/);
  // board wage room: a tiny budget blocks the hire
  club.finance.wageBudget = 1000;
  const o3 = sel.staffOffer(W, star.id); assert.equal(o3.code, 'budget'); assert.match(o3.msg, /Yönetim/);
  club.finance.wageBudget = 1e6;
  // role limit: fill the role, then one more is refused
  const lim = staff.limits(club).fitness;
  for (let i = 0; i < lim; i++) { const s = staff.genStaff(W, () => 0.5, 'fitness', 8, 'TR'); assert.equal(run(g, 'staff.hire', { personId: s.id }).ok, true); }
  const o4 = sel.staffOffer(W, star.id); assert.equal(o4.code, 'limit'); assert.match(o4.msg, /serbest bırakın/);
  // the market rows carry the answer for the UI
  const rows = sel.staffMarket(W, null, 60);
  assert.ok(rows.length > 0 && rows.every((r) => r.id != null && r.name && r.role && r.sat && typeof r.ask === 'number' && typeof r.willing === 'boolean' && r.code));
  assert.ok(rows.every((r) => r.willing || r.why));
});

test('fan feed: a season of varied Turkish voices that follow results; anger, boos and protest in a bad run', () => {
  // Arrange: a weak user club in a long losing run (CA cut), so the stands turn
  const { W, ctx } = world({ seed: 7 });
  const club = W.clubs[W.me.clubId];
  const all = [];
  let seen = 0;
  const collect = () => { const F = W.career.fanFeed; if (!F) return; const fresh = F.posts.filter((p) => +p.id.slice(1) > seen); all.push(...fresh); if (F.posts.length) seen = Math.max(seen, ...F.posts.map((p) => +p.id.slice(1))); };
  // a full season; the manager is kept in post (sacking is not under test here and depends on the AI clubs' signings)
  for (let i = 0; i < 330; i++) { club.board.confidence = Math.max(club.board.confidence, 40); runDay(W, ctx); collect(); }
  // Assert: content, shape, variety
  assert.ok(all.length >= 25, 'posts ' + all.length);
  assert.ok(all.every((p) => p.id && p.date && p.user && p.handle.startsWith('@') && p.text && p.type && ['angry', 'happy', 'neutral'].includes(p.tone)));
  const texts = all.map((p) => p.text);
  assert.equal(new Set(texts).size, texts.length, 'a fan line repeated within the season');
  assert.ok(new Set(all.map((p) => p.type)).size >= 6, 'types ' + [...new Set(all.map((p) => p.type))]);
  // voices follow the result: after a win no one boos; after a loss nobody celebrates the result
  const byDate = {}; for (const p of all) (byDate[p.date] = byDate[p.date] || []).push(p);
  for (const f of Object.values(W.fixtures).filter((x) => x.result && (x.home === club.id || x.away === club.id))) {
    const posts = byDate[f.date] || []; const us = f.home === club.id;
    const gf = us ? f.result.hg ?? f.result[0] : f.result.ag ?? f.result[1], ga = us ? f.result.ag ?? f.result[1] : f.result.hg ?? f.result[0];
    if (gf > ga) assert.ok(!posts.some((p) => ['boo', 'protest', 'loss', 'bigLoss'].includes(p.type)), 'win booed');
    if (gf < ga) assert.ok(!posts.some((p) => ['win', 'bigWin', 'lateWin', 'derbyWin', 'winStreak'].includes(p.type)), 'loss celebrated');
  }
  // Act: a bad run (heavy defeats) with an angry crowd
  club.fans.mood = 22; club.board.confidence = 28; club.board.form = 'MMMM';
  const opp = Object.values(W.clubs).find((c) => c.id !== club.id && c.compId === club.compId);
  const fx = { id: 'bad-run', compId: club.compId, date: W.date, home: club.id, away: opp.id, result: { hg: 0, ag: 4 } };
  const fresh = fans.afterMatch(W, ctx, club.id, fx, { gf: 0, ga: 4, home: true });
  // Assert: boos and resignation calls, newest first in the selector
  assert.ok(fresh.some((p) => p.type === 'boo'), 'no boos: ' + fresh.map((p) => p.type));
  assert.ok(fresh.some((p) => ['protest', 'managerOut', 'boardOut'].includes(p.type)), 'no protest: ' + fresh.map((p) => p.type));
  assert.ok(fresh.filter((p) => p.tone === 'angry').length >= 3);
  const feed = sel.fanFeed(W, 5);
  assert.equal(feed[0].id, fresh[fresh.length - 1].id);
});

test('fan feed: result voices fit how the match went (no lukewarm line after a dominant win, no wall after conceding)', () => {
  // Arrange: a user home win, dominant on xG and shots, with a goal conceded
  const { W, ctx } = world({ seed: 11 });
  const club = W.clubs[W.me.clubId]; club.fans.mood = 70; club.board.form = 'GB';
  const opp = Object.values(W.clubs).find((c) => c.id !== club.id && c.compId === club.compId);
  const dominant = { hg: 3, ag: 1, ev: [{ t: 'g', m: 20, side: 'h' }, { t: 'g', m: 50, side: 'h' }, { t: 'g', m: 70, side: 'a' }, { t: 'g', m: 80, side: 'h' }],
    stats: { h: { xg: 2.6, shots: 17, poss: 61 }, a: { xg: 0.5, shots: 5, poss: 39 } } };
  const facts = { d: 2, gf: 3, ga: 1, home: true, st: { xgF: 2.6, xgA: 0.5, shF: 17, shA: 5, poss: 61 }, us1: 1, us2: 2, th1: 0, th2: 1, sunday: false, noWin: 0, injured: 0 };
  // Assert: the rule table
  assert.equal(fans.fitsMatch('Oyun eh işte ama puan tablosuna oyun yazılmıyor. Devam.', facts), false);
  assert.equal(fans.fitsMatch('Defans bugün duvardı. Herkes forvetleri konuşacak ama asıl iş arkada bitti.', facts), false);
  assert.equal(fans.fitsMatch('Galibiyet galibiyettir, devam #x', facts), true);
  assert.equal(fans.fitsMatch('Oyun eh işte ama puan tablosuna oyun yazılmıyor. Devam.', { ...facts, d: 1, st: { xgF: 0.6, xgA: 1.7, shF: 6, shA: 15, poss: 40 } }), true);
  // Act: many such matches through the real feed
  const texts = [];
  for (let k = 0; k < 30; k++) {
    const id = 900000 + k; W.fixtures[id] = { id, compId: club.compId, date: W.date, home: club.id, away: opp.id, result: dominant };
    texts.push(...fans.afterMatch(W, ctx, club.id, W.fixtures[id], { gf: 3, ga: 1, home: true }).map((p) => p.text));
    delete W.fixtures[id];
  }
  // Assert: plenty of voices, none of them describing a poor game or a clean sheet
  assert.ok(texts.length >= 10, 'posts ' + texts.length); // a line is used once a season, so the pool runs dry
  assert.ok(!texts.some((t) => /eh işte|duvardı|kale gibiydi|Kalemizi gole kapattık|Zor maçtı|Bu yenilgiyi/.test(t)), texts.filter((t) => /eh işte|duvardı|kale gibiydi|Zor maçtı/.test(t)).join(' | '));
});

test('fan feed: transfers in and out and a new manager get their own voices', () => {
  // Arrange
  const { W, ctx } = world({ seed: 9 });
  const club = W.clubs[W.me.clubId];
  runDay(W, ctx);
  assert.ok(W.career.fanFeed.posts.length >= 1, 'pre-season voices');
  const seq0 = W.career.fanFeed.seq;
  // Act: a signing and a sale land in the transfer log
  const other = Object.values(W.clubs).find((c) => c.id !== club.id && c.compId === club.compId);
  const pIn = W.players[other.squad[0]], pOut = W.players[club.squad.slice().sort((a, b) => W.players[b].ca - W.players[a].ca)[0]];
  W.transfers.log.push({ date: W.date, pid: pIn.id, name: pIn.name, ca: pIn.ca, from: other.id, to: club.id, fee: 2.5e6, kind: 'transfer' });
  W.transfers.log.push({ date: W.date, pid: pOut.id, name: pOut.name, ca: pOut.ca + 20, from: club.id, to: other.id, fee: 9e6, kind: 'transfer' });
  runDay(W, ctx);
  // Assert
  const posts = W.career.fanFeed.posts.filter((p) => +p.id.slice(1) > seq0);
  assert.ok(posts.some((p) => p.type === 'transferIn' && p.text.length > 0));
  assert.ok(posts.some((p) => p.type === 'starSold' || p.type === 'transferOut'));
  // the manager moves to another club: the feed starts again there with a welcome
  const to = other; const me = W.people[W.me.personId];
  W.me.clubId = to.id; me.clubId = to.id; to.managerId = me.id;
  runDay(W, ctx);
  assert.equal(W.career.fanFeed.clubId, to.id);
  assert.ok(W.career.fanFeed.posts.some((p) => p.type === 'managerIn'), W.career.fanFeed.posts.map((p) => p.type).join());
});

test('scouting job: an action with a report that lifts the fog (ranges narrow and contain the truth), then fades', () => {
  // Arrange
  const { W, ctx } = world({ seed: 5 });
  const g = game(W); const club = W.clubs[W.me.clubId];
  // a far-away player: attributes hidden at first
  const far = Object.values(W.players).find((p) => p.clubId != null && W.clubs[p.clubId].country !== club.country && scouting.knowledge(W, p.id) < 0.25);
  assert.ok(far, 'a foreign player');
  const v0 = sel.reportView(W, far.id);
  assert.ok(v0.fog.hidden > 0 && v0.fog.exact === 0, JSON.stringify(v0.fog));
  assert.ok(Object.values(v0.at).every((x) => x === null));
  // Act: assign (no scout named → the best free scout is picked)
  const r = run(g, 'scout.assign', { kind: 'player', target: far.id });
  assert.equal(r.ok, true, r.error || r.msg); assert.ok(r.scoutId != null);
  let mid = null;
  for (let i = 0; i < 14; i++) { runDay(W, ctx); if (i === 3) mid = sel.reportView(W, far.id); }
  const v1 = sel.reportView(W, far.id);
  // Assert: knowledge rose, a report exists, the ranges narrowed step by step and always hold the true value
  assert.ok(v1.kn > v0.kn + 0.4, `kn ${v0.kn} → ${v1.kn}`);
  assert.ok(v1.grade && v1.knFrom != null && v1.knFrom < v1.kn);
  assert.ok(mid.width > v1.width, `width ${mid.width} → ${v1.width}`);
  for (const k in far.at) { const x = v1.at[k]; assert.ok(x != null); const lo = Array.isArray(x) ? x[0] : x, hi = Array.isArray(x) ? x[1] : x; assert.ok(lo <= far.at[k] && far.at[k] <= hi, k); }
  assert.ok(v1.fog.hidden === 0);
  // knowledge fades month by month when nobody watches
  runDays(W, ctx, 95);
  const v2 = sel.reportView(W, far.id);
  assert.ok(v2.kn < v1.kn && v2.width >= v1.width, `fade ${v1.kn} → ${v2.kn}`);
  assert.equal(v2.stale, true);
});

test('staff market: a club deep in the red can still hire a cheap scout inside the wage room, with a board warning', () => {
  // Arrange: a big club that starts with a negative balance and a large debt (as T1's generator allows)
  const { W } = world({ seed: 21 });
  const g = game(W); const club = W.clubs[W.me.clubId];
  club.rep = 95; club.finance.balance = -17.6e6; club.finance.debt = 591e6; club.finance.wageBudget = 2e5;
  for (const id of club.staffIds.filter((x) => W.people[x].role === 'scout')) run(g, 'staff.release', { personId: id });
  const scout = staff.genStaff(W, () => 0.5, 'scout', 12, 'TR');
  // Act
  const o = sel.staffOffer(W, scout.id);
  const r = run(g, 'staff.hire', { personId: scout.id });
  // Assert
  assert.equal(o.ok, true, o.code + ': ' + o.msg);
  assert.equal(r.ok, true, r.error);
  assert.match(r.warning, /borç/);
  // the wage room still binds: a tiny wage budget refuses with the budget code, not a cash code
  club.finance.wageBudget = 100;
  const other = staff.genStaff(W, () => 0.5, 'scout', 12, 'TR');
  assert.equal(sel.staffOffer(W, other.id).code, 'budget');
});

test('staff limits: generated clubs keep their extra staff (grandfathered) until someone leaves', () => {
  // Arrange: every club in a fresh world fits its limits
  const { W } = world({ seed: 4 });
  for (const c of Object.values(W.clubs)) {
    const lim = staff.limits(c); const have = {};
    for (const id of c.staffIds) { const r = W.people[id].role; have[r] = (have[r] || 0) + 1; }
    for (const r in have) assert.ok(have[r] <= (lim[r] ?? 0), `${c.name} ${r} ${have[r]}/${lim[r]}`);
  }
  // a club handed one scout more than its rep allows (as T1's generator does)
  const g = game(W); const club = W.clubs[W.me.clubId]; club.finance.wageBudget = 1e6;
  const base = staff.limits(club).scout;
  while (club.staffIds.filter((id) => W.people[id].role === 'scout').length < base + 1) { const s = staff.genStaff(W, () => 0.5, 'scout', 8, 'TR'); s.clubId = club.id; s.contract = { wage: 500, until: '2028-06-30' }; club.staffIds.push(s.id); }
  // Act
  staff.grandfather(W, club);
  // Assert: the extra slot is kept, so the club is full but not "over the limit"
  assert.equal(staff.limits(club).scout, base + 1);
  const cand = staff.genStaff(W, () => 0.5, 'scout', 10, 'TR');
  const full = sel.staffOffer(W, cand.id);
  assert.equal(full.code, 'limit'); assert.equal(full.have, full.limit);
  // one leaves: the extra slot goes with him, the rep-based limit is back and a hire fits again only after a second leaves
  const scouts = club.staffIds.filter((id) => W.people[id].role === 'scout');
  run(g, 'staff.release', { personId: scouts[0] });
  assert.equal(staff.limits(club).scout, base);
  assert.equal(sel.staffOffer(W, cand.id).code, 'limit');
  run(g, 'staff.release', { personId: scouts[1] });
  assert.equal(run(g, 'staff.hire', { personId: cand.id }).ok, true);
});

test('club loan: monthly interest, repaid to zero by its end date, counted as debt by the board and the staff market', async () => {
  const finance = await import('../src/career/finance.js');
  // Arrange: a club with cash but a big long-term loan ending next summer
  const { W, ctx } = world({ seed: 12 });
  const club = W.clubs[W.me.clubId]; const f = club.finance; const R = f.model.revenue;
  f.balance = 0.05 * R; f.loan = { principal: Math.round(0.8 * R), rate: 0.05, until: '2027-06-30' };
  const P0 = f.loan.principal; const i0 = f.spend.interest || 0, r0 = f.spend.loanRepay || 0;
  const s0 = finance.summary(W, club.id);
  // Assert: the finance screen data and the red check see the loan
  assert.equal(s0.loan.principal, P0); assert.ok(s0.loanMonthly > P0 / 12); assert.ok(s0.totalDebt >= P0); assert.equal(s0.inRed, true);
  assert.ok(finance.forecast(W, club.id).costs > 0);
  const scout = staff.genStaff(W, () => 0.5, 'scout', 6, 'TR'); club.finance.wageBudget = 1e6;
  for (const id of club.staffIds.filter((x) => W.people[x].role === 'scout')) run(game(W), 'staff.release', { personId: id });
  const o = sel.staffOffer(W, scout.id);
  assert.equal(o.ok, true, o.msg); assert.match(o.warning, /borç/);
  // Act: play through to the end date (Jul 2026 → Jul 2027: 12 monthly payments)
  runDays(W, ctx, 366);
  // Assert: paid off on time, interest charged on the falling balance, the loan field cleared
  assert.equal(club.finance.loan, null);
  const paid = (club.finance.spend.loanRepay || 0) - r0, interest = (club.finance.spend.interest || 0) - i0;
  // season-end may reset the spend lines: use the history if it did
  const hist = (club.finance.history || []).reduce((t, h) => t + ((h.spend && h.spend.loanRepay) || 0), 0);
  assert.ok(Math.abs(paid + hist - P0) <= 12, `repaid ${paid + hist} of ${P0}`);
  assert.ok(interest + (club.finance.history || []).reduce((t, h) => t + ((h.spend && h.spend.interest) || 0), 0) >= P0 * 0.05 * 0.45, 'interest charged');
  assert.equal(finance.summary(W, club.id).loan, null);
});

test('deadline day: the user league keeps doing deals through the late hours (loans, cheap sales, panic buys)', async () => {
  const { deadlineHour } = await import('../src/career/ai-squad.js');
  const { isDeadlineDay } = await import('../src/career/transfers.js');
  const career = await import('../src/career/index.js');
  // Arrange: play to the morning of deadline day in the user's country (squads are full by then)
  const { W, ctx } = world({ seed: 31 });
  const code = W.clubs[W.me.clubId].country; const lg = W.clubs[W.me.clubId].compId;
  while (!isDeadlineDay(W, code)) runDay(W, ctx);
  career.tick(W, ctx); // the morning hours run in the daily tick
  const D = W.career.deadline;
  assert.ok(D && D.hour === 4 && !D.closed);
  // Act: the eight live hours (14:00 → 23:59)
  const perHour = []; const inCountry = [];
  while (!D.closed) {
    const n = D.feed.length; deadlineHour(W, ctx);
    const fresh = D.feed.slice(n);
    perHour.push(fresh.filter((t) => [t.from, t.to].some((c) => c != null && W.clubs[c].compId === lg)).length);
    inCountry.push(fresh.length);
  }
  // Assert: the user's league is alive in the late hours, spread across the evening, with more than one kind of deal
  const total = perHour.reduce((a, b) => a + b, 0);
  assert.ok(total >= 8, 'user-league deadline deals ' + perHour);
  assert.ok(perHour.filter((x) => x > 0).length >= 5, 'deals spread over the hours ' + perHour);
  assert.ok(inCountry.slice(4).some((x) => x > 0), 'something happens near midnight ' + inCountry);
  const kinds = new Set(D.feed.map((t) => t.kind));
  assert.ok(kinds.has('loan') && kinds.has('transfer'), [...kinds].join());
  // every deal is real: the player is at the buying club
  for (const t of D.feed) assert.equal(W.players[t.pid] ? W.players[t.pid].clubId : t.to, t.to);
});

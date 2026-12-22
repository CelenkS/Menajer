// Staff briefings between matches (career/briefing.js): enough routine mail per week, none of it stops Devam,
// match previews and post-match notes appear around the user's matches, and the inbox stays bounded.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newCareer } from '../src/game/game.js';
import { openStore } from '../src/core/store.js';
import { loadData } from '../src/world/data.js';
import { prune, INBOX_CAP } from '../src/career/briefing.js';

const ROUTINE = new Set(['trainingNote', 'preview', 'matchReport', 'health', 'league', 'youth', 'fans']);

test('eight weeks of Devam bring 4–25 routine messages a week and none of them stops the loop', { timeout: 300000 }, async () => {
  // Arrange: a new career, onboarding done
  const data = await loadData();
  const store = await openStore({ backend: 'memory' });
  const game = await newCareer({ mode: 'real', seed: 11, clubName: 'Galatasaray', manager: { name: 'Test Hoca', nat: 'TR' }, store, slot: 'b1', data });
  const W = game.W; W.ui.onboarding.done = true;
  const n0 = W.inbox.length, d0 = W.date;
  // Act: run 56 days, quick-simming the user's matches
  while ((Date.parse(W.date) - Date.parse(d0)) / 864e5 < 56) {
    const r = game.continue({ maxDays: 7, autoMatch: true });
    if (r.mail) r.mail.read = true;
  }
  // Assert
  const fresh = W.inbox.slice(n0);
  const routine = fresh.filter((m) => ROUTINE.has(m.kind));
  const weeks = 8;
  assert.ok(routine.length >= 4 * weeks && routine.length <= 25 * weeks, `routine mails: ${routine.length}`);
  for (const m of routine) assert.equal(m.stop, false, `${m.kind} "${m.subject}" must not stop Devam`);
  const perDay = fresh.length / 56;
  assert.ok(perDay >= 0.7 && perDay <= 3.5, `mails per day: ${perDay.toFixed(2)}`);
  const kinds = new Set(routine.map((m) => m.kind));
  for (const k of ['trainingNote', 'preview', 'matchReport', 'health', 'league']) assert.ok(kinds.has(k), `missing ${k}`);
  // every message has real text, not an empty template
  for (const m of routine) { assert.ok(m.subject && m.subject.length > 5, m.kind); assert.ok(m.body && m.body.length > 30 && !/undefined|NaN|null/.test(m.body), `${m.kind}: ${m.body}`); }
  // a post-match note follows each user match by one day
  const played = Object.values(W.fixtures).filter((f) => f.result && (f.home === W.me.clubId || f.away === W.me.clubId) && f.date >= d0 && f.date < W.date);
  const reports = routine.filter((m) => m.kind === 'matchReport');
  assert.ok(reports.length >= played.length - 1 && reports.length <= played.length, `${reports.length} reports for ${played.length} matches`);
});

test('pruning a crowded inbox keeps unread and important mail and caps the rest', () => {
  // Arrange: 500 mails, every tenth unread, every 25th important
  const W = { inbox: [], transfers: { offers: {} } };
  for (let i = 0; i < 500; i++) W.inbox.push({ id: 'm' + i, read: i % 10 !== 0, important: i % 25 === 0, refs: {} });
  const keep = W.inbox.filter((m) => !m.read || m.important).length;
  // Act
  const removed = prune(W);
  // Assert
  assert.equal(W.inbox.length, INBOX_CAP);
  assert.equal(removed, 500 - INBOX_CAP);
  assert.equal(W.inbox.filter((m) => !m.read || m.important).length, keep);
  assert.equal(W.inbox[W.inbox.length - 1].id, 'm499', 'newest mail kept');
});

test('pruning an inbox nobody reads still stops at the hard limit', () => {
  // Arrange: 600 unread routine mails
  const W = { inbox: Array.from({ length: 600 }, (_, i) => ({ id: 'm' + i, read: false, important: false, refs: {} })), transfers: { offers: {} } };
  // Act
  prune(W);
  // Assert
  assert.equal(W.inbox.length, INBOX_CAP + 120);
  assert.equal(W.inbox[0].id, 'm' + (600 - INBOX_CAP - 120), 'oldest dropped first');
});

test('an empty medical report only claims what was checked: nobody injured or worn out right now', async () => {
  // Arrange: a fit first team, nobody injured at report time
  const { createWorld } = await import('../src/career/sandbox.js');
  const { medical } = await import('../src/career/briefing.js');
  const { W, ctx } = createWorld({ seed: 5, userClubId: 1005, userRep: 55, licence: 'a' });
  for (const id of W.clubs[1005].squad) { const p = W.players[id]; p.inj = null; p.cond = 100; }
  // Act
  medical(W, ctx, 1005, { last: {}, said: {} });
  // Assert: no claim about the whole week or every session
  const m = W.inbox.at(-1);
  assert.equal(m.kind, 'health');
  assert.match(m.body, /Şu an/);
  assert.doesNotMatch(m.body, /bu hafta|tamamladı/i);
});

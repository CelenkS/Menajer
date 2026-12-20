// Regression: "Maça çık" showed no pitch, the clock read NaN' and shots/corners/fouls NaN, nothing moved.
// Cause: the live screen (screens/match.js) did not load in the installed app — modules added in the last release
// (render/kits.js, screens/match-resume.js, match/staff-fx.js, …) were missing from the service worker's precache, so an
// offline/slow start could not import them — and the replay fallback then ran its clock from a state without `min`.
// These tests pin the three layers: precache covers the module graph, the fallback clock state is finite, and the
// engine plays a real match with junk staff/morale values (old saves, half-built clubs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { watchState, evMinute } from '../src/ui/screens/watch-state.js';
import { simulateMatch } from '../src/match/engine.js';
import { staffNum } from '../src/match/adapt.js';
import { makeTeam } from './match-fixtures.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Every module reachable from the app entry through static imports and literal dynamic imports. */
function moduleGraph(entry) {
  const RE = /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s+['"]([^'"]+)['"]/gm;
  const seen = new Set(); const q = [entry];
  while (q.length) {
    const f = q.pop(); if (seen.has(f)) continue; seen.add(f);
    const src = readFileSync(join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of src.matchAll(RE)) {
      const t = m[1] || m[2] || m[3]; if (!t.startsWith('.')) continue;
      const p = normalize(join(dirname(f), t)).replace(/\\/g, '/'); if (existsSync(join(ROOT, p))) q.push(p);
    }
  }
  return seen;
}

test('service worker precaches every module the app and the live match screen import', () => {
  // Arrange: the app's module graph, plus the two modules port-config.js loads by variable path
  const files = moduleGraph('src/ui/app.js');
  for (const f of ['src/game/ui-port.js', 'src/ui/screens/match.js']) for (const g of moduleGraph(f)) files.add(g);
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  // Act
  const missing = [...files].filter((f) => !sw.includes(`'./${f}'`) && !sw.includes(`"./${f}"`));
  // Assert
  assert.ok(files.has('src/render/kits.js') && files.has('src/ui/screens/match-resume.js') && files.has('src/match/staff-fx.js'), 'graph reaches the new modules');
  assert.deepEqual(missing, [], 'add these to WARM in sw.js (and bump VERSION)');
});

test('replay viewer state from kick-off has a finite clock (no NaN minute)', () => {
  // Arrange: the state kickoff() used to leave behind (no min), and a fresh one
  const old = { fid: 7, t0: 123, speed: 1, ht: false, done: false };
  // Act
  const w = watchState(old, 7), fresh = watchState(null, 7), other = watchState({ fid: 3, min: 50, speed: 2 }, 7);
  const after = w.min + 0.016 * 3 * w.speed;   // one frame of the viewer's clock
  // Assert
  assert.ok(Number.isFinite(after) && after > 0);
  assert.equal(fresh.min, 0); assert.equal(other.min, 0); assert.equal(other.fid, 7);
  assert.equal(watchState({ fid: 7, min: 30, speed: 4 }, 7).min, 30, 'a running replay keeps its minute');
  assert.equal(evMinute({ min: '45+2' }), 45); assert.equal(evMinute({ min: 67 }), 67);
});

test('engine plays a full match with missing or non-numeric staff, morale and condition values', () => {
  // Arrange: lower-league level team whose staff and morale are junk (NaN, null, empty string)
  const junk = { gk: NaN, analyst: 'x', assistant: null, setpiece: NaN, fitness: '', physio: undefined };
  const home = makeTeam(8, 'low1', { id: 1, staff: junk }); home.morale = NaN;
  for (const p of home.players.slice(0, 4)) { p.cond = NaN; p.morale = undefined; p.hid = { cons: NaN }; }
  const ref = simulateMatch({ home: makeTeam(8, 'low1', { id: 1 }), away: makeTeam(8, 'low2', { id: 2 }), seed: 'lowleague', lite: true }).result;
  // Act
  const { result, match } = simulateMatch({ home, away: makeTeam(8, 'low2', { id: 2 }), seed: 'lowleague', lite: true });
  // Assert: the clock reached full time and every stat is a finite number; play happened (a NaN froze it at one pass)
  assert.ok(Number.isFinite(match.clock) && match.clock >= 5400);
  for (const s of result.stats) for (const k of ['shots', 'sot', 'corners', 'fouls', 'passes', 'xg']) assert.ok(Number.isFinite(s[k]), `${k} ${s[k]}`);
  assert.ok(result.stats[0].passes > 200 && result.stats[1].passes > 200, `passes ${result.stats[0].passes}/${result.stats[1].passes}`);
  assert.ok(Math.abs(result.stats[0].passes - ref.stats[0].passes) < ref.stats[0].passes * 0.5, 'junk values fall back to neutral defaults');
  assert.equal(staffNum(NaN, 10), 10); assert.equal(staffNum('12', 10), 12); assert.equal(staffNum(null, 0), 0); assert.equal(staffNum(25, 10), 20);
});

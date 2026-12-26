// Match presentation (T3) unit tests: pure helpers of the renderer, director, adapter, HUD and sound.
// Run: node --test tests/render/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameKey, pickDir, resolveKits } from '../../src/render/sprites.js';
import { createTape } from '../../src/render/tape.js';
import { CLIP, createAnimTrack, gkSaveKind, diveAnim, gkSide, saveStyle, gkTimeline, keeperAt, spriteAnim, fadeKey } from '../../src/render/anim.js';
import { highlightTail, buildUpStart, HL } from '../../src/render/highlights.js';
import { planGoalReplay } from '../../src/render/replay.js';
import { normalizeEvent, wrapEngine } from '../../src/render/adapter.js';
import { clockText, pensRows, hudFrame, abbrOf, uniqueAbbrs, clubUi, pendingReceiver, keyEvents, momentumSeries, statPairs, addedText, compLine, roundLabel } from '../../src/render/hud.js';
import { seatColors, lstar, mix, hex, stadiumPalette, NEUTRALS } from '../../src/render/palette.js';
import { boardPanels, labelFont, PITCH } from '../../src/render/pitch.js';
import { neutralWear } from '../../src/render/crowd.js';
import { compactLog } from '../../src/render/replay.js';
import { displayNames } from '../../src/render/names.js';
import { createVizSampler } from '../../src/render/viz.js';
import { lineFor, momentum } from '../../src/render/commentary.js';
import { venueModel, displeasure } from '../../src/audio/sfx.js';
import { barNotes } from '../../src/audio/music.js';
import { createMatch as mockMatch } from '../fixtures/mock-match.js';
import { createMatch } from '../../src/match/engine.js';
import { HOME, AWAY } from '../fixtures/teams.js';

const ANIMS = { run: { n: 8, dirs: ['r', 'dr', 'd', 'ur', 'u'] }, shot: { n: 4, dirs: ['r', 'dr', 'd', 'ur', 'u'] }, diveS: { n: 2, dirs: ['r'] } };

test('frameKey picks the contact frame of a one-shot from its phase', () => {
  // Arrange: shot has 4 frames, phase 0.55 is the contact point
  // Act
  const [key, mirror] = frameKey(ANIMS, 'shot', 0.55, 1, 0);
  // Assert
  assert.equal(key, 'shot_r_2'); assert.equal(mirror, false);
});

test('pickDir mirrors left-facing directions', () => {
  const right = pickDir(1, 0); const left = pickDir(-1, 0); const down = pickDir(0.1, 1);
  assert.deepEqual(right, ['r', false]); assert.deepEqual(left, ['r', true]); assert.equal(down[0], 'd');
});

test('resolveKits changes the away kit when both teams wear red', () => {
  const k = resolveKits({ colors: ['#C8102E', '#FFFFFF'] }, { colors: ['#D01020', '#FFFFFF'] });
  assert.notEqual(k[1].main.toLowerCase(), '#d01020');
});

test('tape interpolates positions between 10 Hz snapshots and accumulates the odometer', () => {
  // Arrange
  const tape = createTape(100);
  const st = (t, x) => ({ t, players: [{ id: 1, side: 0, x, y: 10, on: true }], ball: { x, y: 10, z: 0, owner: 1 } });
  for (let i = 0; i <= 5; i++) tape.push(st(i / 10, i));
  // Act
  const s = tape.sample(0.25);
  // Assert
  const p = s.players.find((q) => q.id === 1);
  assert.ok(Math.abs(p.x - 2.5) < 0.05, `x=${p.x}`);
  assert.ok(p.odo > 2.4 && p.odo < 2.6, `odo=${p.odo}`);
});

test('anim clips align the contact frame with the engine event time', () => {
  // Arrange
  const tr = createAnimTrack({ isGK: () => false, pos: () => [50, 34], goalX: () => 105, teamOf: () => 0, mates: () => [] });
  // Act
  tr.add({ type: 'shot', by: 7, t: 100, to: [34, 1] });
  const q = tr.query(7, 100);
  // Assert: at the event time the phase equals the contact fraction
  assert.equal(q.anim, 'shot'); assert.ok(Math.abs(q.phase - CLIP.shot.contact) < 1e-6);
});

test('goalkeeper save events map to catch, tip, parry and smother', () => {
  assert.equal(gkSaveKind({ kind: 'smother' }), 'smother');
  assert.equal(gkSaveKind({ catch: true }), 'catch');
  assert.equal(gkSaveKind({ dive: 'N', z: 2.1 }), 'tip');
  assert.equal(gkSaveKind({ dive: 'S', z: 0.4 }), 'parry');
});

test('dive height chooses high, low or mid dive frames', () => {
  const has = () => true;
  assert.equal(diveAnim('dive', -1, 2.0, has), 'diveHN');
  assert.equal(diveAnim('dive', 1, 0.2, has), 'diveLS');
  assert.equal(diveAnim('dive', 1, 1.0, has), 'diveS');
  assert.equal(diveAnim('tip', 1, 2.2, has), 'tipS');
  assert.equal(diveAnim('dive', -1, 2.0, (a) => a === 'diveN'), 'diveN');
});

test('a caught ball stays in the keeper hands until the distribution', () => {
  const tr = createAnimTrack({ isGK: () => true, pos: () => [3, 34], goalX: () => 0, teamOf: () => 1, mates: () => [] });
  tr.add({ type: 'save', by: 1, vs: 9, t: 50, catch: true, kind: 'catch', z: 1 });
  assert.equal(tr.holding(1, 52), true);
  tr.add({ type: 'pass', by: 1, t: 54, how: 'throw', x1: 30, y1: 20 });
  assert.equal(tr.holding(1, 55), false);
  assert.equal(tr.query(1, 54).anim, 'gkthrow');
});

test('skill moves create an emphasis window with a Turkish label and a beaten defender', () => {
  const tr = createAnimTrack({ isGK: () => false, pos: () => [60, 30], goalX: () => 105, teamOf: () => 0, mates: () => [] });
  tr.add({ type: 'skill', k: 'stepover', by: 4, vs: 20, success: true, t: 30 });
  const em = tr.emphasisAt(30);
  assert.equal(em.label, 'Makas');
  assert.equal(tr.query(20, 30).anim, 'def_beaten');
});

test('highlight tails keep goals in every mode and leave dribbles out of both summaries', () => {
  assert.ok(highlightTail({ type: 'goal' }, 'key') > 0);
  assert.equal(highlightTail({ type: 'skill', success: true }, 'key'), 0);
  assert.equal(highlightTail({ type: 'skill', success: true }, 'ext'), 0);
  assert.equal(highlightTail({ type: 'goal' }, 'full'), 0);
});

test('highlight build-up starts MIN_LEAD to MAX_LEAD seconds before the event (no tape: the engine chain hint)', () => {
  const tape = { frames: [], index: () => 0 };
  assert.equal(buildUpStart(tape, { t: 100, chainStart: 70 }, 0), 100 - HL.MAX_LEAD);
  assert.equal(buildUpStart(tape, { t: 100, chainStart: 99 }, 0), 100 - HL.MIN_LEAD);
  assert.equal(buildUpStart(tape, { t: 100, chainStart: 91 }, 0), 89.5);
});

test('the extended goal replay shows two angles, the second behind the goal in slow motion', () => {
  const p = planGoalReplay({ t: 200 }, { buildUp: 190, goalX: 105, full: true });
  assert.equal(p.length, 2); assert.equal(p[0].cam, 'tv'); assert.equal(p[1].cam, 'endR'); assert.equal(p[1].rate, 0.5);
  assert.ok(p[0].t0 <= 197);
});

test('adapter maps an engine catch to a held save with the shot height', () => {
  const c = { t: 10, ball: { x: 2, y: 36, z: 0 }, flight: null, lastShot: { by: 9, dist: 18, header: false, xg: 0.2, z: 1.9 }, held: new Set(), chainStart: [0, 0], minute: 5, gkOf: () => null, posOf: () => ({ x: 1, y: 34, gk: true }) };
  const [e] = normalizeEvent({ type: 'save', side: 1, by: 1, shooter: 9, held: true, k: 'catch', xg: 0.2 }, c);
  assert.equal(e.type, 'save'); assert.equal(e.kind, 'catch'); assert.equal(e.z, 1.9); assert.equal(e.dive, 'S'); assert.ok(c.held.has(1));
});

test('adapter turns a keeper pass after a catch into a roll or throw', () => {
  const c = { t: 12, ball: { x: 2, y: 34, z: 0 }, flight: null, lastShot: null, held: new Set([1]), chainStart: [0, 0], minute: 5, gkOf: () => null, posOf: () => ({ gk: true }) };
  const [e] = normalizeEvent({ type: 'pass', by: 1, to: 2, x: 3, y: 34, tx: 18, ty: 30, kind: 'short' }, c);
  assert.equal(e.how, 'roll'); assert.equal(c.held.has(1), false);
});

test('wrapped real engine produces monotonic event times through half time', () => {
  // Arrange
  const w = wrapEngine(createMatch({ home: HOME, away: AWAY, seed: 4, pauseAtBreaks: true }), { home: HOME, away: AWAY });
  let last = -1, mono = true, n = 0, ht = false;
  w.on((e) => { if (e.t < last) mono = false; last = e.t; n++; });
  // Act: first 3000 ticks covers half time
  for (let i = 0; i < 31000 && w.state.phase !== 'ft'; i++) { w.step(0.1); if (w.state.phase === 'ht') { ht = true; w.resume(); } if (i > 30000) break; }
  // Assert
  assert.ok(n > 500); assert.equal(mono, true); assert.equal(ht, true);
  assert.equal(w.state.teams[0].name, HOME.name);
});

test('mock engine is deterministic for a seed', () => {
  const run = () => { const m = mockMatch({ home: HOME, away: AWAY, seed: 11 }); let g = 0; while (m.state.phase !== 'ft' && g++ < 20000) { m.step(0.1); if (m.state.phase === 'ht') m.resume(); } return m.state.score.join('-') + ':' + m.events.length; };
  assert.equal(run(), run());
});

test('clock text shows mm:ss and stoppage minutes', () => {
  assert.equal(clockText(754, '13'), '12:34');
  assert.equal(clockText(2790, '45+2'), "45+2'");
});

test('shoot-out board has at least five kicks per side', () => {
  const r = pensRows([[1, 0], [1]]);
  assert.deepEqual(r[0], ['g', 'x', '-', '-', '-']); assert.equal(r[1].length, 5);
});

test('commentary names the scorer and the assist with a Turkish suffix', () => {
  const l = lineFor({ type: 'goal', by: 1, ast: 2, how: 'header', score: [1, 0], t: 10 }, { name: (id) => (id === 1 ? 'Kaya' : 'Demir'), team: () => 'Mersin', score: [1, 0] });
  assert.equal(l.kind, 'goal'); assert.match(l.txt, /Kaya/); assert.match(l.txt, /Demir'in pasında/); assert.match(l.txt, /kafayla/);
});

test('momentum leans to the side that shot recently', () => {
  const ev = [{ type: 'shot', side: 0, xg: 0.3, t: 90 }, { type: 'shot', side: 0, xg: 0.2, t: 95 }];
  assert.ok(momentum(ev, 100) > 0.2); assert.ok(momentum(ev, 2000) < 0.01);
});

test('venue model makes big full stadiums louder with longer reverb', () => {
  const small = venueModel({ fill: 0.4, atmo: 0.5 }, { n: 2000, seats: 5000 });
  const big = venueModel({ fill: 0.95, atmo: 0.8 }, { n: 50000, seats: 52000 });
  assert.ok(big.loud > small.loud); assert.ok(big.reverbSec > small.reverbSec);
});

test('home crowd boos when losing late and is calm when winning', () => {
  assert.ok(displeasure({ diff: -2, minute: 80, fav: 0, atmo: 0.7, homeShots: 3 }) > 0.38);
  assert.ok(displeasure({ diff: 1, minute: 80, fav: 0, atmo: 0.7, homeShots: 8 }) < 0.2);
});

test('music bars cycle through the four chords', () => {
  assert.deepEqual(barNotes('menu', 0), barNotes('menu', 4));
  assert.notDeepEqual(barNotes('menu', 0), barNotes('menu', 1));
});

test('a close-range save above the waist is not a smother at the feet', () => {
  // Arrange: shot from 7 m aimed 2.1 m high (regression: was mapped to a smother)
  const c = { t: 20, ball: { x: 2, y: 34, z: 0 }, flight: null, lastShot: { by: 9, dist: 7, header: false, xg: 0.4, z: 2.1 }, held: new Set(), chainStart: [0, 0], minute: 9, gkOf: () => null, posOf: () => ({ x: 1, y: 34, gk: true }) };
  // Act
  const [e] = normalizeEvent({ type: 'save', side: 1, by: 1, shooter: 9, held: true, k: 'catch', xg: 0.4 }, c);
  // Assert
  assert.equal(e.kind, 'catch');
});

test('the beaten keeper dives toward the corner the goal went in', () => {
  // Arrange: scorer 4 (side 0), keeper 12 (side 1) standing at y 34, ball goes in low at y 31
  const tr = createAnimTrack({ isGK: (p) => p === 12, pos: (p) => (p === 12 ? [104, 34] : [92, 30]), goalX: (s) => (s === 0 ? 105 : 0), teamOf: (p) => (p === 12 ? 1 : 0), mates: (s) => (s === 1 ? [12, 13] : [4, 5]) });
  // Act
  tr.add({ type: 'goal', side: 0, by: 4, t: 80, net: { y: 31, z: 0.4 } });
  // Assert
  const q = tr.query(12, 79.9);
  assert.match(q.anim, /^gkd/, 'a keeper dive');
  assert.equal(q.side, gkSide(-1, 0, 0, -1), 'towards the corner at y 31');
});

/** keeper 12 (side 1) at y 34; outfield 4, 5 on side 0 and 13 on side 1 */
const goalTrack = () => createAnimTrack({ isGK: (p) => p === 12 || p === 2, pos: (p) => (p === 12 ? [104, 34] : p === 2 ? [1, 34] : [92, 30]), goalX: (s) => (s === 0 ? 105 : 0), teamOf: (p) => (p === 12 || p === 13 ? 1 : 0), mates: (s) => (s === 1 ? [12, 13] : [2, 4, 5]) });
/** is the keeper visibly moving (a dive or reach, not the rooted ready stance) at some moment around the goal? */
const keeperMoves = (tr, id, t) => { for (let u = t - 0.4; u <= t + 0.3; u += 0.02) { const q = tr.query(id, u); if (q && /^gk(d|tip|blk)/.test(q.anim) && q.phaseLock == null) return true; } return false; };

test('the beaten keeper reacts on every goal: no reaction time, the ball close to him, no net spot', () => {
  for (const [label, e] of [['no time to react', { gkd: { dive: 'none', dir: 1 }, net: { y: 37.2, z: 0.3 } }], ['ball right at him', { net: { y: 34.3, z: 0.6 } }], ['stood still in the engine', { gkd: { dive: 'stand', dir: 0 }, net: { y: 33.8, z: 1.1 } }], ['no net spot', {}]]) {
    // Arrange
    const tr = goalTrack();
    // Act
    tr.add(Object.assign({ type: 'goal', side: 0, by: 4, t: 80 }, e));
    // Assert
    assert.ok(keeperMoves(tr, 12, 80), `${label}: the keeper dives or reaches`);
  }
});

test('an own goal: the keeper of the side that concedes dives, and only the side credited with the goal celebrates', () => {
  // Arrange: defender 13 (side 1) turns it into his own net, guarded by keeper 12
  const tr = goalTrack();
  // Act
  tr.add({ type: 'goal', side: 0, by: 13, og: true, t: 60, net: { y: 31.5, z: 0.5 } });
  // Assert
  assert.ok(keeperMoves(tr, 12, 60), 'his own keeper goes for it');
  assert.ok(!keeperMoves(tr, 2, 60), 'the other keeper does not dive');
  assert.notEqual(tr.query(13, 63)?.anim, 'celeb', 'the unlucky defender does not celebrate');
  assert.equal(tr.query(4, 63)?.anim, 'celeb', 'the side credited with the goal celebrates');
});

test('the first frame of a goal replay shows the replay start, not the live kick-off', async () => {
  // Arrange: mock match in full mode with replays; play until a replay starts
  const { createDirector } = await import('../../src/render/highlights.js');
  const m = mockMatch({ seed: 3, home: HOME, away: AWAY });
  const D = createDirector(m, { mode: 'full', speed: 1 });
  let s = null, n = 0;
  // Act
  while (!D.replay && n++ < 200000) s = D.update(0.1);
  // Assert: the sample returned on the frame the replay begins is taken at the replay time
  assert.ok(D.replay, 'a replay started');
  assert.ok(Math.abs(s.t - D.replay.t) < 0.11, `sample t ${s.t} vs replay t ${D.replay.t}`);
});

test('a zoomed-in tv camera keeps a player on the near touchline inside the frame', async () => {
  // Arrange
  const CAM = await import('../../src/render/camera.js');
  const c = CAM.createCamera('tv', 1); CAM.resize(c, 920, 590);
  // Act: skill emphasis zoom on a player 6 m from the near touchline
  CAM.follow(c, { x: 50, y: 62 }, 0.016, { snap: true, zoomBoost: 0.8 });
  const p = CAM.project(c, 50, 62, 0); const head = CAM.project(c, 50, 62, 1.9);
  // Assert: feet and head both on screen with a margin
  assert.ok(p && p[1] < 590 - 40, `feet at ${p && p[1]}`);
  assert.ok(head && head[1] > 40, `head at ${head && head[1]}`);
});

test('the score bug keeps the live score while a goal replay runs', () => {
  // Arrange: live frame after the goal (1-0), replay sample from before it (0-0)
  const live = { score: [1, 0], clock: 790 }; const old = { frame: { score: [0, 0], clock: 760 } };
  // Act
  const during = hudFrame({ replay: { t: 760 }, frame: live }, old);
  const after = hudFrame({ replay: null, frame: live }, { frame: live });
  // Assert
  assert.deepEqual(during.score, [1, 0]);
  assert.deepEqual(after.score, [1, 0]);
});

test('after a parry the keeper springs onto the spilled ball instead of collecting it like an outfield player', () => {
  // Arrange: real engine through the adapter, with a parry injected at a known moment (engine tuning cannot remove the case):
  // the engine hands the parried ball straight back to the keeper on the next tick
  const api = createMatch({ home: HOME, away: AWAY, seed: 1, attendance: 20000 }); const m = api.match;
  let inject = null; const fake = Object.assign({}, api, { step: (dt) => { api.step(dt); if (inject) inject(); } });
  const W = wrapEngine(fake, { home: HOME, away: AWAY });
  let save = null, gather = null, spill = null;
  W.on((e) => { if (e.type === 'save') save = e; if (e.type === 'gk' && e.k === 'gather' && !gather) gather = e; });
  for (let i = 0; i < 60; i++) W.step(0.1);
  const gk = m.ps.find((p) => p.isGK && p.side === 1), shooter = m.ps.find((p) => !p.isGK && p.side === 0);
  let k = 0;
  inject = () => { k++;
    if (k === 1) { m.ball.owner = null; m.ball.x = gk.x + 0.5; m.ball.y = gk.y; m.events.push({ type: 'save', side: 1, by: gk.id, shooter: shooter.id, held: false, k: 'parry', to: 'rebound', t: m.clock }); }
    else if (k < 30) { m.ball.owner = gk; m.ball.held = true; gk.decT = 9; m.ball.x = gk.x; m.ball.y = gk.y; } else inject = null; };
  // Act
  for (let i = 0; i < 20; i++) { W.step(0.1); if (save && !spill && W.state.t - save.t > 0.25) spill = { owner: W.state.ball.owner, x: W.state.ball.x, gx: gk.x }; }
  // Assert: the ball is loose off his hands for a moment, then a gather (spring onto it) that leaves it in his hands
  assert.ok(save && gather, 'parry then gather');
  assert.ok(gather.t - save.t > 0.5 && gather.t - save.t < 1.2, `gather after ${gather.t - save.t}s`);
  assert.equal(spill.owner, null);
  const tr = createAnimTrack({ isGK: () => true, pos: () => [3, 34], goalX: () => 105, teamOf: () => 1, mates: () => [] });
  tr.add(gather);
  assert.equal(tr.query(gather.by, gather.t).anim, 'gk_smother');
  assert.equal(tr.holding(gather.by, gather.t + 2), true);
});

test('a keeper distribution is shown as the throw or kick the engine names, never as a claim', () => {
  // Arrange: adapter context with the keeper (id 1) in possession
  const c = { t: 10, minute: 1, ball: { x: 5, y: 34, z: 0 }, flight: null, lastShot: null, held: new Set([1]), gkHow: new Map(), chainStart: [0, 0], gkOf: () => null, posOf: (id) => (id === 1 ? { gk: true } : { gk: false }) };
  // Act
  const d = normalizeEvent({ type: 'keeper', side: 0, by: 1, k: 'distribute', how: 'throw' }, c);
  const p = normalizeEvent({ type: 'pass', side: 0, by: 1, to: 4, x: 5, y: 34, tx: 50, ty: 20, kind: 'short', ok: true }, c);
  // Assert: no keeper animation event for the distribution; the pass carries the throw even though it is 47 m long
  assert.equal(d.length, 0);
  assert.equal(p[0].how, 'throw');
});

test('a claret home kit and a red away kit clash, so the away side changes', () => {
  // Arrange: Trabzonspor-like claret vs Antalyaspor-like red (far enough apart in RGB, same hue family on a small sprite)
  const home = { colors: ['#7A0A2E', '#5FB4E5'] }, away = { colors: ['#E30613', '#FFFFFF'] };
  // Act
  const [, a] = resolveKits(home, away);
  // Assert
  assert.equal(a.alt, true);
  assert.equal(a.main, '#FFFFFF');
});

// ---------- round 3: stadium palette, Archivo, live HUD ----------
test('home seats follow the palette formula: 55 % club colour mixed into the night seat base', () => {
  // Arrange: a mid red club, whose mix stays under L* 60
  const club = '#B22222';
  // Act
  const { home, away } = seatColors(club, true);
  // Assert
  assert.equal(hex(home), hex(mix(club, '#1C262A', 0.45)));
  assert.equal(hex(away), '#3E4A4D');
});

test('a very bright club never pushes a night seat above L* 60', () => {
  // Arrange: white and yellow clubs
  for (const club of ['#FFFFFF', '#FFE600', '#9EE8FF']) {
    // Act
    const { home } = seatColors(club, true);
    // Assert
    assert.ok(lstar(home) <= 60, `${club} → ${hex(home)} L*=${lstar(home).toFixed(1)}`);
  }
});

test('day seats use the lighter base and a 25 % mix', () => {
  // Arrange
  const club = '#1D4ED8';
  // Act
  const { home, away } = seatColors(club, false);
  // Assert
  assert.equal(hex(home), hex(mix(club, '#6E7775', 0.25)));
  assert.equal(hex(away), '#9AA3A1');
  assert.equal(stadiumPalette(false).bg, '#2B3436');
});

test('crowd neutrals never include maroon and give denim and tan about 4 % each', () => {
  // Arrange: a dense deterministic grid of draws
  const n = 100; const got = {};
  // Act
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const c = neutralWear((i + 0.5) / n, (j + 0.5) / n); got[c] = (got[c] || 0) + 1; }
  // Assert
  assert.equal(got['#6C1F2A'], undefined);
  assert.ok(Math.abs(got['#3D4B6B'] / (n * n) - 0.04) < 0.005);
  assert.ok(Math.abs(got['#5A4A3A'] / (n * n) - 0.04) < 0.005);
  for (const c of Object.keys(got)) assert.ok(NEUTRALS.includes(c) || c === '#3D4B6B' || c === '#5A4A3A', c);
});

test('ad boards: one panel in four in çini ink, home panels in club colours, no other names', () => {
  // Arrange
  const kit = { main: '#B22222', sec: '#F2F2F2' };
  // Act
  const P = boardPanels('Mersin', 'Mersin İY', kit);
  // Assert
  assert.equal(P.length, 15);
  assert.ok(P.filter((p) => p.ink === '#38D3B7').length <= Math.ceil(15 / 4));
  const home = P.filter((p) => p.face === '#B22222');
  assert.equal(home.length, 2); assert.equal(home[0].ink, '#F2F2F2'); assert.equal(home[0].text, 'MERSİN İY');
  for (const p of P) assert.ok(['', 'MENAJER 26', 'MERSİN', 'MERSİN İY'].includes(p.text), p.text);
});

test('canvas labels use Sofia Sans Condensed (the UI face; Archivo and Barlow are no longer used) and the palette event colours', () => {
  // Arrange / Act
  const big = labelFont(false), small = labelFont(true);
  // Assert
  assert.match(big, /^700 12px "Sofia Sans Condensed"/); assert.match(small, /^600 11px "Sofia Sans Condensed"/);
  assert.doesNotMatch(big + small, /Archivo/);
  assert.doesNotMatch(big + small, /Barlow/);
  assert.equal(PITCH.ok, '#38D3B7'); assert.equal(PITCH.bad, '#FF7D5E'); assert.equal(PITCH.warn, '#F4C744');
});

test('score bug abbreviations are upper case with Turkish rules (isi → İSİ)', () => {
  // Arrange / Act / Assert
  assert.equal(abbrOf({ abbr: 'isi' }), 'İSİ');
  assert.equal(abbrOf({ abbr: 'çor' }), 'ÇOR');
  assert.equal(abbrOf({ name: 'Iğdır İdman Yurdu' }), 'IİY');
});

test('club UI colour is lightened until it reads on the HUD glass', () => {
  // Arrange: a navy kit that would vanish on the dark glass
  const navy = '#0B1F4A';
  // Act
  const c = clubUi(navy);
  // Assert: contrast against #151D20 ≥ 3 and a light colour is kept as is
  const L = (h) => { const v = h.slice(1).match(/../g).map((x) => { x = parseInt(x, 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  assert.ok((L(c) + 0.05) / (L('#151D20') + 0.05) >= 3, c);
  assert.equal(clubUi('#6E9BE6'), '#6E9BE6');
});

test('pass prediction line: the receiver while the ball travels, nothing once it is held or after a shot', () => {
  // Arrange
  const ev = [{ t: 10, type: 'pass', by: 1, to: 7, ok: true }, { t: 14, type: 'shot', by: 7 }];
  // Act / Assert
  assert.equal(pendingReceiver(ev, 10.6, null), 7);
  assert.equal(pendingReceiver(ev, 10.6, 1), null);
  assert.equal(pendingReceiver(ev, 14.2, null), null);
  assert.equal(pendingReceiver([{ t: 10, type: 'pass', by: 1, to: 7, ok: false }], 10.5, null), null);
});

test('key events list keeps goals, cards and substitutions up to the view time', () => {
  // Arrange
  const ev = [{ t: 1, type: 'pass' }, { t: 2, type: 'goal' }, { t: 3, type: 'card' }, { t: 4, type: 'sub' }, { t: 9, type: 'goal' }];
  // Act
  const k = keyEvents(ev, 5);
  // Assert
  assert.deepEqual(k.map((e) => e.type), ['goal', 'card', 'sub']);
});

test('momentum series samples up to now and clamps to −1..1', () => {
  // Arrange
  const fn = (t) => (t < 100 ? 2 : -0.5);
  // Act
  const s = momentumSeries(fn, 150, 600, 12);
  // Assert
  assert.equal(s.length, 4); assert.equal(s[0].v, 1); assert.equal(s[3].v, -0.5); assert.ok(s.every((p) => p.t <= 150));
});

test('the event log stored with the result keeps key events with positions and drops the rest', () => {
  // Arrange
  const ev = [{ t: 1.234, min: 1, type: 'pass', by: 2 }, { t: 60.5, min: 2, type: 'shot', by: 9, side: 0, xg: 0.123, raw: { x: 90.12, y: 30.5 }, outcome: 'saved' },
    { t: 61, min: 2, type: 'goal', by: 9, side: 0, ast: 7, how: 'header', og: false }, { t: 70, min: 3, type: 'card', pid: 4, side: 1, card: 'y' }];
  // Act
  const L = compactLog(ev);
  // Assert
  assert.deepEqual(L.map((e) => e.type), ['shot', 'goal', 'card']);
  assert.deepEqual(L[0], { t: 60.5, min: 2, type: 'shot', side: 0, by: 9, outcome: 'saved', x: 90.12, y: 30.5, xg: 0.12 });
  assert.equal(L[1].og, undefined); assert.equal(L[1].ast, 7);
  assert.doesNotThrow(() => JSON.stringify(L));
});

test('engine advice events reach the presentation (assistant whisper)', () => {
  // Arrange
  const ctx = { held: new Set() };
  // Act
  const out = normalizeEvent({ type: 'advice', side: 0, k: 'sub', pid: 5, reason: 'tired', cond: 58, t: 3000 }, ctx);
  // Assert
  const a = (Array.isArray(out) ? out : [out]).find((e) => e && e.type === 'advice');
  assert.ok(a, JSON.stringify(out)); assert.equal(a.reason, 'tired'); assert.equal(a.cond, 58); assert.equal(a.pid, 5);
});

test('team-mates who share a surname are shown with their first initial, others by surname', () => {
  // Arrange: two Doğans in one squad, a Polat in each team, a lone Kaya
  const P = [{ id: 1, side: 0, name: 'Batuhan Doğan', short: 'Doğan' }, { id: 2, side: 0, name: 'Arda Doğan', short: 'Doğan' },
    { id: 3, side: 0, name: 'Yusuf Polat', short: 'Polat' }, { id: 4, side: 1, name: 'Batuhan Polat', short: 'Polat' }, { id: 5, side: 0, name: 'Emre Kaya', short: 'Kaya' }];
  // Act
  const N = displayNames(P);
  // Assert
  assert.equal(N.get(1), 'B. Doğan'); assert.equal(N.get(2), 'A. Doğan');
  assert.equal(N.get(3), 'Polat'); assert.equal(N.get(4), 'Polat'); assert.equal(N.get(5), 'Kaya');
});

test('when initials collide too, the full first name is used; Turkish initials are upper-cased', () => {
  // Arrange
  const P = [{ id: 1, side: 1, name: 'Batuhan Doğan', short: 'Doğan' }, { id: 2, side: 1, name: 'Barış Doğan', short: 'Doğan' }, { id: 3, side: 1, name: 'ilker Aslan', short: 'Aslan' }, { id: 4, side: 1, name: 'Umut Aslan', short: 'Aslan' }];
  // Act
  const N = displayNames(P);
  // Assert
  assert.equal(N.get(1), 'Batuhan Doğan'); assert.equal(N.get(2), 'Barış Doğan');
  assert.equal(N.get(3), 'İ. Aslan'); assert.equal(N.get(4), 'U. Aslan');
});

test('the fixture squads have colliding surnames and the live screen tells them apart', async () => {
  // Arrange: the real engine through the adapter, all players of both squads
  const w = wrapEngine(createMatch({ home: HOME, away: AWAY, seed: 1 }), { home: HOME, away: AWAY });
  const all = [...w.state.players, ...w.state.teams.flatMap((t) => t.bench || [])];
  // Act
  const N = displayNames(all);
  // Assert: within a team no two players share a display name
  for (const side of [0, 1]) { const shown = all.filter((p) => p.side === side).map((p) => N.get(p.id)); assert.equal(new Set(shown).size, shown.length, shown.join(', ')); }
});

test('possession and pass accuracy read "–" until the first pass, not %100 / %0', () => {
  // Arrange: kick-off, the home side touched the ball first
  const teams = [{ stats: { poss: 100, passes: 0, passOk: 0 } }, { stats: { poss: 0, passes: 0, passOk: 0 } }];
  // Act
  const r = statPairs(teams); const poss = r.find((x) => x.k === 'poss'), pp = r.find((x) => x.k === 'passPct');
  // Assert
  assert.equal(poss.fa, '–'); assert.equal(poss.fb, '–'); assert.equal(pp.fa, '–'); assert.equal(pp.fb, '–');
  assert.equal(poss.a, 0); assert.equal(poss.b, 0);
  // and real numbers once the ball has been passed
  const later = statPairs([{ stats: { poss: 58, passes: 10, passOk: 8 } }, { stats: { poss: 42, passes: 6, passOk: 3 } }]);
  assert.equal(later[0].fa, '%58'); assert.equal(later.find((x) => x.k === 'passPct').fb, '%50');
});

test('the stoppage chip is not repeated once the clock itself reads 90+7', () => {
  // Arrange / Act / Assert
  assert.equal(addedText("90+7'", 6), '');
  assert.equal(addedText('89:12', 6), '+6');
  assert.equal(addedText('45:00', 0), '');
});

test('a full live match yields the compact viz block for the post-match maps', () => {
  // Arrange
  const w = wrapEngine(createMatch({ home: HOME, away: AWAY, seed: 4, pauseAtBreaks: true }), { home: HOME, away: AWAY });
  // Act
  for (let i = 0; i < 80000 && w.state.phase !== 'ft'; i++) { w.step(0.1); if (w.state.brk) w.resume(); }
  const v = typeof w.viz === 'function' ? w.viz() : null;
  // Assert
  assert.ok(v, 'wrapped match exposes viz()');
  assert.equal(v.v, 1);
  assert.equal(v.heat.length, 2); for (const g of v.heat) { assert.equal(g.length, 96); assert.ok(g.reduce((a, b) => a + b, 0) > 500); }
  assert.ok(v.avg[0].length >= 10 && v.avg[1].length >= 10);
  for (const s of v.shots) { assert.equal(s.length, 7); assert.ok('gsob'.includes(s[5])); assert.ok(s[2] >= 52.5 && s[2] <= 105, 'shots normalised to attack x=105'); }
  assert.ok(v.links[0].length > 5 && v.links[0].every((l) => l.length === 3 && l[2] > 0));
  for (const side of v.avg) for (const [, x, y] of side) { assert.ok(x >= 0 && x <= 105 && y >= 0 && y <= 68); assert.equal(x * 2, Math.round(x * 2)); }
});

test('viz block keeps only players with enough time on the pitch in the average positions', () => {
  // Arrange
  const smp = createVizSampler();
  const a = { id: 1, side: 0 }, b = { id: 2, side: 0 };
  // Act: player 2 is sampled once in 10
  for (let i = 0; i < 10; i++) smp.sample(i ? [a] : [a, b], () => 80, () => 10);
  const v = smp.build({ shots: [{ side: 1, min: 12, x: 20, y: 30, xg: 0.1234, outcome: 'saved', by: 9 }], passNet: [{ '1>2': 3 }, {}] });
  // Assert
  assert.deepEqual(v.avg[0], [[1, 80, 10]]);
  assert.deepEqual(v.shots[0], [1, 12, 85, 38, 0.123, 's', 9]);
  assert.deepEqual(v.links, [[[1, 2, 3]], []]);
  assert.equal(v.heat[0][1 * 12 + 9], 11, "both players counted in the heat grid");
});

// ---------------- keeper dives (round 5) ----------------
const A5 = ['r', 'dr', 'd', 'ur', 'u'];
const GK_ANIMS = Object.assign({}, ...['gkdM', 'gkdL', 'gkdH', 'gktip', 'gkup', 'gkblk'].flatMap((k) => ['L', 'R'].map((s) => ({ [k + s]: { n: 6, dirs: A5 } }))),
  { gkdCL: { n: 2, dirs: A5 }, gkdCR: { n: 2, dirs: A5 }, gk_ready: { n: 2, dirs: A5 }, gkcatch: { n: 2, dirs: A5 }, diveN: { n: 2, dirs: ['r'] }, diveS: { n: 2, dirs: ['r'] }, idle: { n: 2, dirs: A5 } });
/** Screen-x direction a baked sided keeper frame travels in (+1 right, −1 left, 0 = into depth), from its key and mirror flag. */
function bakedScreenX(key, mirror) {
  const [an, d] = key.split('_'); const side = an.slice(-1); if (!/^gk/.test(an) || (side !== 'L' && side !== 'R')) return 0;
  // facing 'u' (away from camera): his left is screen-left; facing 'd': screen-right; side-on views dive into depth
  const s = d === 'u' || d === 'ur' ? (side === 'L' ? -1 : 1) : d === 'd' || d === 'dr' ? (side === 'L' ? 1 : -1) : 0;
  return mirror ? -s : s;
}
const gkCtx = (shooter = [92, 30]) => ({ isGK: (p) => p === 12, pos: (p) => (p === 12 ? [104, 34] : shooter), goalX: (s) => (s === 0 ? 105 : 0), teamOf: (p) => (p === 12 ? 1 : 0), mates: (s) => (s === 1 ? [12, 13] : [4, 5]) });
/** What pitch.js draws for a keeper at time t in a camera: [frame key, mirror]. */
async function keeperFrameIn(mode, tr, t) {
  const CAM = await import('../../src/render/camera.js'); const AN = await import('../../src/render/anim.js');
  const cam = CAM.createCamera(mode, 1); CAM.resize(cam, 1280, 720); cam.x = 95; cam.y = 34; CAM.setup(cam);
  const q = tr.query(12, t);
  const has = (a) => !!GK_ANIMS[a];
  const anim = AN.spriteAnim ? AN.spriteAnim(q, has) : (q.anim === 'dive' || q.anim === 'tip' ? diveAnim(q.anim, q.dv || 1, q.z ?? 1, has) : q.anim);
  const face = q.face || [-1, 0]; const [dx, dy] = CAM.screenDir(cam, 104, 34, face[0], face[1]);
  return frameKey(GK_ANIMS, anim, q.phase, dx, dy);
}

test('behind the goal, a keeper diving to the ball goes sideways across the screen, never backwards into depth', async () => {
  // Arrange: right-hand keeper at (104, 34); shot from (92, 30) saved at y 31 (towards the far touchline, world −y).
  // From the replay camera behind that goal (endR, screen-right = world −y) the dive must travel to screen-right.
  const tr = createAnimTrack(gkCtx());
  tr.add({ type: 'shot', by: 4, side: 0, t: 40, to: [31, 1.0] });
  tr.add({ type: 'save', by: 12, vs: 4, side: 1, t: 40.5, kind: 'parry', dive: 'N', z: 1.0, ty: 31 });
  // Act: full extension, just after the contact
  const [key, mirror] = await keeperFrameIn('endR', tr, 40.55);
  // Assert
  assert.match(key, /_u_/, `seen from behind, not side-on (${key})`);
  assert.equal(bakedScreenX(key, mirror), 1, `dive travels to screen-right (${key}, mirror ${mirror})`);
});

test('during a save the keeper faces the pitch and the shooter, not his own net', () => {
  // Arrange: keeper 12 guards the right-hand goal (his team attacks x = 0), shooter in front of him at x 92
  const tr = createAnimTrack(gkCtx());
  tr.add({ type: 'shot', by: 4, side: 0, t: 40, to: [31, 1.0] });
  tr.add({ type: 'save', by: 12, vs: 4, side: 1, t: 40.5, kind: 'parry', dive: 'N', z: 1.0, ty: 31 });
  // Act: set position before the strike, and the dive itself
  const set = tr.query(12, 39.9), dive = tr.query(12, 40.5);
  // Assert: facing points towards −x (the pitch), for the set and the dive
  assert.ok(set.face[0] < 0, `set faces the pitch (${set.face})`);
  assert.ok(dive.face[0] < 0, `dive faces the pitch (${dive.face})`);
});

test('save style follows the ball: low collapse, high stretch, near-post block, central catch or parry, one-on-one', () => {
  // Arrange / Act / Assert: one pure call per situation (lat = metres along the goal line, z = height)
  assert.equal(saveStyle({ kind: 'parry', lat: 2.5, z: 0.2 }), 'low');
  assert.equal(saveStyle({ kind: 'parry', lat: 2.8, z: 2.1 }), 'high');
  assert.equal(saveStyle({ kind: 'tip', lat: 2.8, z: 2.2 }), 'tip');
  assert.equal(saveStyle({ kind: 'parry', lat: 2.0, z: 1.0 }), 'mid');
  assert.equal(saveStyle({ kind: 'parry', lat: 1.4, z: 0.6, nearPost: true }), 'block');
  assert.equal(saveStyle({ kind: 'catch', catch: true, lat: 0.4, z: 1.1 }), 'chest');
  assert.equal(saveStyle({ kind: 'parry', lat: 0.3, z: 1.1 }), 'parry');
  assert.equal(saveStyle({ kind: 'catch', catch: true, lat: 0.2, z: 2.0 }), 'claim');
  assert.equal(saveStyle({ kind: 'smother', catch: true, lat: 0, z: 0 }), 'smother');
  assert.equal(saveStyle({ kind: 'parry', gd: 'smother', lat: 1, z: 0.3 }), 'spread');
});

test('save timing: the set hop lands as the shooter strikes, the push-off follows the strike, landing and getting up follow the contact', () => {
  // Arrange: strike at 10 s, contact at 10.7 s (and a point-blank 0.18 s flight)
  // Act
  const T = gkTimeline(10, 10.7, 'mid'); const pb = gkTimeline(10, 10.18, 'mid');
  // Assert
  assert.equal(T.hop1, 10); assert.ok(T.hop0 < T.hop1);
  assert.ok(T.push >= 10.1 && T.push < 10.7, `push-off after the strike (${T.push})`);
  assert.ok(T.land > 10.7 && T.rise > T.land && T.end > T.rise);
  assert.ok(pb.push - 10 < 0.06, 'point blank: reflex dive');
});

test('keeper travel along the goal line is smooth: no jump at the push-off, the landing or the hand-back', () => {
  // Arrange: dive to −y, 1.5 m of travel by the contact at 10.45 s, landing 10.8 s, up at 12 s
  const m = { x0: 104, y0: 34, ly: -1, amt: 1.5, extra: 0.3, t0: 10, t1: 10.45, tl: 10.8, t2: 12 };
  // Act: sample the drawn position (blended with the engine position at y 34) every 60 fps frame
  let prev = keeperAt(m, 9.9); let maxStep = 0;
  for (let t = 9.9; t <= 12.2; t += 1 / 60) { const k = keeperAt(m, t); const pos = k.at[1] * k.w + 34 * (1 - k.w); const pp = prev.at[1] * prev.w + 34 * (1 - prev.w); maxStep = Math.max(maxStep, Math.abs(pos - pp)); prev = k; }
  // Assert
  assert.ok(maxStep < 0.1, `largest per-frame step ${maxStep.toFixed(3)} m at 60 fps (6 m/s is a keeper's top lateral speed)`);
  assert.equal(keeperAt(m, 10.45).at[1], 32.5, 'the body has covered its travel at the contact');
  assert.equal(keeperAt(m, 10.8).at[1], 32.2, 'and slid a little further by the landing'); assert.equal(keeperAt(m, 12.2).w, 0);
});

test('a mirrored keeper sprite swaps his left and right, so the dive still goes to the ball', () => {
  // Arrange: a dive to his left, keeper facing screen-left (mirrored 'r') and screen-right
  // Act
  const [k1, m1] = frameKey(GK_ANIMS, 'gkdML', 0.6, -1, 0); const [k2, m2] = frameKey(GK_ANIMS, 'gkdML', 0.6, 1, 0);
  // Assert: the mirrored one is drawn with the right-dive frames, flipped
  assert.equal(m1, true); assert.match(k1, /^gkdMR_r_/); assert.equal(m2, false); assert.match(k2, /^gkdML_r_/);
});

test('each save type shows a different keeper action', () => {
  // Arrange: catch, parry, tip, punch and a central catch
  const kinds = [['catch', true, 2.5, 1.0], ['parry', false, 2.5, 1.0], ['tip', false, 2.8, 2.2], ['punch', false, 0.2, 2.1], ['catch', true, 0.2, 1.0]];
  // Act: the keeper's action at the contact and a third of a second later
  const seen = kinds.map(([kind, c, lat, z]) => {
    const tr = createAnimTrack(gkCtx()); tr.add({ type: 'shot', by: 4, side: 0, t: 40, to: [34 - lat, z] });
    tr.add({ type: 'save', by: 12, vs: 4, side: 1, t: 40.6, kind, catch: c, z, ty: 34 - lat });
    const late = tr.query(12, 40.95) || { anim: 'loco' }, at = tr.query(12, 40.6); return (at.anim + (at.side || '')) + '/' + (late.anim + (late.side || ''));
  });
  // Assert
  assert.equal(new Set(seen).size, kinds.length, seen.join(' '));
});

test('a diving catch keeps the ball in his hands on the turf and through getting up', () => {
  // Arrange
  const tr = createAnimTrack(gkCtx()); tr.add({ type: 'shot', by: 4, side: 0, t: 40, to: [31.5, 0.9] });
  // Act
  tr.add({ type: 'save', by: 12, vs: 4, side: 1, t: 40.6, kind: 'catch', catch: true, z: 0.9, ty: 31.5 });
  const q = tr.query(12, 41.2); const later = spriteAnim(tr.query(12, 41.8), (a) => !!GK_ANIMS[a]);
  // Assert
  assert.equal(tr.holding(12, 41.2), true); assert.equal(q.anim, 'gkdC'); assert.equal(q.lying, true); assert.equal(later.slice(0, 4), 'gkup');
});

test('the assistant referee keeps level with the second-last defender, or the ball when it is nearer the goal line', async () => {
  // Arrange: right half defended by side 1 (keeper 103, defenders 84 and 80)
  const { offsideLine } = await import('../../src/render/officials.js');
  const pl = [{ x: 103, side: 1, gk: true }, { x: 84, side: 1 }, { x: 80, side: 1 }, { x: 86, side: 0 }, { x: 2, side: 0, gk: true }];
  // Act / Assert
  assert.equal(offsideLine(pl, 'R', 60), 84);
  assert.equal(offsideLine(pl, 'R', 95), 95);
  assert.equal(offsideLine(pl, 'L', 60), 52.5, 'side 0 pushed up: the line in their half is the halfway line');
  assert.equal(offsideLine([{ x: 50, side: 0 }], 'R', 60), 78, 'no keeper in the half: stands mid-half');
});

test('an offside call raises the right assistant referee flag, then he points at the pitch, then lowers it', async () => {
  // Arrange
  const { flagPose, arFor } = await import('../../src/render/officials.js');
  const tr = createAnimTrack(gkCtx());
  // Act
  tr.add({ type: 'offside', by: 4, side: 0, t: 30, x: 88 }); const f = tr.flagAt(30.5);
  // Assert
  assert.ok(f); assert.equal(arFor(f.x), 0, 'far-side AR covers the right half');
  assert.equal(flagPose(0.5).a, 0); assert.ok(flagPose(2).a > 0.5); assert.equal(flagPose(4), null); assert.equal(tr.flagAt(34), null);
});

test('engine offside events reach the presentation with the position, a whistle and a commentary line', () => {
  // Arrange
  const c = { t: 12, ball: { x: 80, y: 30, z: 0 }, flight: null, lastShot: null, held: new Set(), chainStart: [0, 0], minute: 20, gkOf: () => null, posOf: () => null };
  // Act
  const out = normalizeEvent({ type: 'offside', side: 0, by: 7, from: 5, x: 88.4, y: 22, line: 87.9, margin: 0.5 }, c);
  // Assert
  assert.deepEqual(out.map((e) => e.type), ['offside', 'whistle']); assert.equal(out[0].x, 88.4);
  assert.match(lineFor(out[0], { name: () => 'Kurt', team: () => 'Mersin', score: [0, 0] }).txt, /ofsayt/);
});

// ---------------- ball-carrier name tag ----------------
test('the carrier name tag fades in on receiving, stays while he has the ball and fades out about 0.7–1 s after he loses it', async () => {
  // Arrange
  const { createCarrierLabel } = await import('../../src/render/carrier.js'); const L = createCarrierLabel(); const step = (n, c) => { let r; for (let i = 0; i < n; i++) r = L.update(1 / 60, c); return r; };
  // Act / Assert
  const a = step(6, 7); assert.equal(a.pid, 7); assert.ok(a.a > 0.3 && a.a < 1, 'fading in');
  assert.equal(step(30, 7).a, 1, 'fully shown while he has the ball');
  assert.equal(step(36, null).a, 1, 'still shown 0.6 s after the pass');
  const gone = step(30, null); assert.ok(gone.a === 0 && gone.pid === null, 'gone within a second');
});

test('only one name tag at a time: a new carrier replaces the old tag after a short fade-out', async () => {
  // Arrange
  const { createCarrierLabel } = await import('../../src/render/carrier.js'); const L = createCarrierLabel();
  for (let i = 0; i < 30; i++) L.update(1 / 60, 7);
  // Act: the ball goes straight to player 9
  const first = L.update(1 / 60, 9); let r = first; for (let i = 0; i < 20; i++) r = L.update(1 / 60, 9);
  // Assert
  assert.equal(first.pid, 7, 'old tag fades out first'); assert.equal(r.pid, 9); assert.ok(r.a > 0.5);
});

test('the name tag never covers the ball: it lifts above a ball at head height', async () => {
  // Arrange
  const { placeLabel } = await import('../../src/render/carrier.js');
  // Act
  const free = placeLabel(100, 200, 60, 20, 100, 260, 4); const lifted = placeLabel(100, 200, 60, 20, 104, 186, 4);
  // Assert
  assert.deepEqual(free, [70, 176]);
  assert.ok(lifted[1] + 20 < 186 - 4, `tag bottom ${lifted[1] + 20} is above the ball top ${186 - 4}`);
});

test('the names setting cycles off, ball carrier, near the ball, all players', async () => {
  // Arrange
  const { nextNames, NAMES_MODES } = await import('../../src/render/carrier.js');
  // Act / Assert
  assert.deepEqual(NAMES_MODES, ['none', 'carrier', 'near', 'all']);
  assert.equal(nextNames('carrier'), 'near'); assert.equal(nextNames('near'), 'all'); assert.equal(nextNames('all'), 'none'); assert.equal(nextNames('none'), 'carrier');
});

test('a diving catch switching to its landing frames keeps one fade key, so no ghost body is blended in', () => {
  // Arrange: the same dive clip (one key) drawn first with the dive sprite, then with the catch-landing sprite
  const clip = { key: 'gkdML12.5' };
  // Act
  const k0 = fadeKey('gkdML', true, clip), k1 = fadeKey('gkdCL', true, clip);
  // Assert
  assert.equal(k0, k1);
  assert.notEqual(fadeKey('run', false, null), fadeKey('idle', false, null));
});

// ---------- analysis view (T3 round 6) ----------
import { hull, shapeOf, defLine, controlGrid, controlRuns, trailOf, createRunStats, toggleAn, AN_OFF, AN_PRESET, analyse } from '../../src/render/analysis.js';

test('the convex hull of a square with an inner point keeps only the four corners', () => {
  // Arrange
  const pts = [[0, 0], [10, 0], [10, 10], [0, 10], [5, 5], [5, 0]];
  // Act
  const h = hull(pts);
  // Assert
  assert.equal(h.length, 4);
  assert.deepEqual(h.map((p) => p.join(',')).sort(), ['0,0', '0,10', '10,0', '10,10']);
});

test('team shape reports width across and length along the pitch, and needs at least four players', () => {
  // Arrange
  const back = [[30, 10], [30, 58], [45, 20], [55, 34]];
  // Act
  const s = shapeOf(back);
  // Assert
  assert.equal(s.w, 48); assert.equal(s.l, 25); assert.equal(s.n, 4);
  assert.equal(shapeOf(back.slice(0, 3)), null);
});

test('the defensive line is the outfield player nearest his own goal, measured from that goal line', () => {
  // Arrange: a team defending the right-hand goal (x = 105)
  const pts = [[80, 10], [78, 30], [60, 40], [50, 50]];
  // Act
  const a = defLine(pts, 105), b = defLine(pts, 0);
  // Assert
  assert.deepEqual(a, { x: 80, h: 25 });
  assert.deepEqual(b, { x: 50, h: 50 });
});

test('space control splits a symmetric line-up evenly and favours the side spread wider', () => {
  // Arrange
  const mk = (side, xs) => xs.map(([x, y]) => ({ side, x, y }));
  const home = mk(0, [[20, 17], [20, 51], [40, 34]]), away = mk(1, [[85, 17], [85, 51], [65, 34]]);
  const awayWide = mk(1, [[60, 5], [60, 63], [65, 34]]);
  // Act
  const even = controlGrid([...home, ...away]), lop = controlGrid([...home, ...awayWide]);
  // Assert
  assert.ok(Math.abs(even.share[0] - 0.5) < 0.02, `even split, got ${even.share[0]}`);
  assert.ok(lop.share[1] > lop.share[0] - 0.2);
  assert.ok(Math.abs(even.share[0] + even.share[1] - 1) < 1e-9);
});

test('control runs cover every owned cell exactly once', () => {
  // Arrange
  const mk = (side, xs) => xs.map(([x, y]) => ({ side, x, y }));
  const cg = controlGrid([...mk(0, [[10, 10], [30, 50], [50, 20]]), ...mk(1, [[70, 30], [90, 60], [60, 60]])], 3);
  // Act
  const runs = controlRuns(cg);
  // Assert
  const covered = runs.reduce((n, [, i0, i1]) => n + i1 - i0 + 1, 0);
  const owned = cg.g.reduce((n, v) => n + (v >= 0 ? 1 : 0), 0);
  assert.equal(covered, owned);
  for (const [j, i0, i1, s] of runs) for (let i = i0; i <= i1; i++) assert.equal(cg.g[j * cg.nx + i], s);
});

test('a trail stops at a teleport (a reset), so no line is drawn across the pitch', () => {
  // Arrange: 30 frames, the player jumps 40 m at frame 20 (kick-off reset)
  const tape = createTape(100);
  for (let i = 0; i < 30; i++) { const x = i < 20 ? 10 + i * 0.5 : 60 + (i - 20) * 0.5; tape.push({ t: i * 0.1, players: [{ id: 7, side: 0, x, y: 30 }], ball: {} }); }
  // Act
  const tr = trailOf(tape, 7, tape.end, 4);
  // Assert
  assert.equal(tr.length, 10);
  assert.ok(tr.every(([x]) => x >= 60));
});

test('run stats add up distance, ignore teleports and cap the top speed at a human 36 km/h', () => {
  // Arrange: 6 m/s for 5 s, then a 50 m teleport, then a glitchy 20 m/s burst
  const run = createRunStats(); const fr = (t, x) => ({ t, ids: [4], sides: [1], P: [x, 30, 0] });
  let x = 0, t = 0;
  for (let i = 0; i < 50; i++) { run.push(fr(t, x)); t += 0.1; x += 0.6; }
  x += 50; for (let i = 0; i < 15; i++) { run.push(fr(t, x)); t += 0.1; x += 2; }
  // Act
  const r = run.get(4);
  // Assert
  assert.ok(Math.abs(r.m - (49 * 0.6 + 14 * 2)) < 0.01, `distance ${r.m}`);
  assert.equal(r.top, 36);
  assert.equal(run.team(1), r.m); assert.equal(run.team(0), 0);
  assert.deepEqual(run.rows()[0].slice(0, 1), [4]);
});

test('analysis toggles: one tap turns the preset on, heat cycles through four states', () => {
  // Arrange
  let o = Object.assign({}, AN_OFF);
  // Act
  o = Object.assign({}, AN_PRESET); const h1 = toggleAn(o, 'heat'), h4 = toggleAn(toggleAn(toggleAn(h1, 'heat'), 'heat'), 'heat'); const noCtrl = toggleAn(o, 'control');
  // Assert
  assert.equal(o.on && o.control && o.lines && o.shape && o.speed, true);
  assert.equal(h1.heat, 1); assert.equal(h4.heat, 0); assert.equal(noCtrl.control, false); assert.equal(o.control, true);
});

test('analyse leaves the keepers out of the shape and the defensive line', () => {
  // Arrange: home keeper at x 2, back line at x 25
  const pl = [{ id: 1, side: 0, x: 2, y: 34 }, ...[10, 25, 43, 58].map((y, i) => ({ id: 2 + i, side: 0, x: 25, y })), { id: 9, side: 0, x: 40, y: 34 },
    { id: 20, side: 1, x: 103, y: 34 }, ...[10, 25, 43, 58].map((y, i) => ({ id: 21 + i, side: 1, x: 70, y }))];
  // Act
  const R = analyse(pl, (id) => id === 1 || id === 20, (s) => (s ? 105 : 0));
  // Assert
  assert.deepEqual(R.sides[0].line, { x: 25, h: 25 });
  assert.equal(R.sides[0].shape.l, 15);
  assert.deepEqual(R.sides[1].line, { x: 70, h: 35 });
});

test('the viz block carries per-player heat as 96 base-36 digits and the run rows, within the 12 KB budget', () => {
  // Arrange: 22 players sampled once a second for 90 minutes
  const vz = createVizSampler(); const ps = Array.from({ length: 22 }, (_, i) => ({ id: 100 + i, side: i < 11 ? 0 : 1, isGK: i % 11 === 0 }));
  for (let s = 0; s < 5400; s++) vz.sample(ps, (p) => (p.id * 7 + s * 0.3) % 105, (p) => (p.id * 3 + s * 0.2) % 68);
  const run = ps.map((p) => [p.id, 10234, 31.5]);
  // Act
  const v = vz.build({ shots: [], passNet: [] }, { run });
  // Assert
  assert.equal(Object.keys(v.ph).length, 22);
  for (const g of Object.values(v.ph)) { assert.equal(g.length, 96); assert.match(g, /^[0-9a-z]+$/); }
  assert.equal(v.run.length, 22);
  assert.ok(JSON.stringify(v).length < 12000, `size ${JSON.stringify(v).length}`);
  assert.equal(vz.heatOf({ id: 100 }).length, 96);
});

// ---------- choreography and ceremony (T3 round 6) ----------
import { tifoLevel, planTifo, patternSlot, flipAt, lineText, PATTERNS, LINES } from '../../src/render/tifo.js';
import { walkAt, ceremonyShot, lightsAt, createCeremony, CERE_DUR, introOn, flagAt } from '../../src/render/ceremony.js';

test('the choreography scales with the crowd: a half-empty small ground gets flags only, a full derby the full show', () => {
  // Arrange
  const small = { fill: 0.3, seats: 8000, atmo: 0.5 }, league = { fill: 0.85, seats: 25000, atmo: 0.8 }, derby = { fill: 0.95, seats: 40000, atmo: 0.9, derby: true };
  // Act
  const a = tifoLevel(small), b = tifoLevel(league), c = tifoLevel(derby), d = tifoLevel({ fill: 0.9, seats: 52000, final: true });
  // Assert
  assert.equal(a, 0); assert.ok(b >= 1 && b <= 2); assert.equal(c, 3); assert.equal(d, 3);
});

test('a full-show plan fills every stand and is the same for the same seed', () => {
  // Arrange
  const o = { level: 3, seed: 42, home: { name: 'Mersin', city: 'Mersin' }, derby: true };
  // Act
  const p1 = planTifo(o), p2 = planTifo(o), none = planTifo({ level: 0, seed: 42, home: {} });
  // Assert
  assert.deepEqual(p1, p2);
  assert.ok(p1.main && p1.end && p1.away); assert.equal(p1.main.reveal, 'flip'); assert.equal(p1.flares, true);
  assert.equal(none.main, null); assert.equal(none.end, null);
});

test('banner lines are filled with the city and club, upper-cased in Turkish, and fall back when a name is missing', () => {
  // Arrange / Act
  const a = lineText('{S} BİZİMDİR', { city: 'İzmir' }), b = lineText('{K} SONSUZA DEK', { name: 'Kartalspor' }), c = lineText('{S} BİZİMDİR', { name: 'Kartalspor' });
  // Assert
  assert.equal(a, 'İZMİR BİZİMDİR'); assert.equal(b, 'KARTALSPOR SONSUZA DEK'); assert.equal(c, 'KARTALSPOR SONSUZA DEK');
  assert.ok(LINES.length >= 6 && PATTERNS.length >= 8 && PATTERNS.length <= 12);
});

test('geometric patterns use both club colours across the stand', () => {
  for (const p of ['stripes', 'bands', 'checks', 'diagonal', 'chevron', 'halves', 'ring', 'stars']) {
    // Arrange
    const seen = new Set();
    // Act
    for (let i = 0; i < 40; i++) for (let j = 0; j < 12; j++) seen.add(patternSlot(p, (i + 0.5) / 40, (j + 0.5) / 12));
    // Assert
    assert.ok(seen.has(0) && seen.has(1), `${p} uses ${[...seen]}`);
  }
});

test('the card flip reveals the front row first and every card is turned by the end', () => {
  // Arrange
  const rows = 20;
  // Act
  const front = flipAt(0, rows, 0.5, 0.6), back = flipAt(rows - 1, rows, 0.5, 0.6), end = [0, 10, 19].map((r) => flipAt(r, rows, 1, 3.6));
  // Assert
  assert.ok(front > back); assert.equal(back, 0); assert.deepEqual(end, [1, 1, 1]);
});

test('teams walk out of the tunnel and end in two lines either side of halfway, facing the main stand', () => {
  // Arrange
  const players = [...Array(11)].map((_, i) => ({ id: i + 1, side: 0, gk: i === 0, num: i + 1 })).concat([...Array(11)].map((_, i) => ({ id: 20 + i, side: 1, gk: i === 0, num: i + 1 })));
  const cer = createCeremony({ players });
  // Act
  const start = cer.sample(0.5).players.map((p) => ({ ...p })), end = cer.sample(CERE_DUR).players;
  // Assert
  assert.ok(start.every((p) => p.y > 68), 'everyone is still in the tunnel at the start');
  assert.ok(cer.lined(CERE_DUR - 0.3), 'lined up before the camera hands over');
  for (const p of end) { assert.equal(p.vx, 0); assert.ok(p.side === 0 ? p.x < 52.5 : p.x > 52.5); }
  const xs = end.filter((p) => p.side === 0).map((p) => p.x).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] > 0.9, 'nobody stands inside a team-mate');
  assert.ok(Math.abs(walkAt(0, 3, 6).vx) + Math.abs(walkAt(0, 3, 6).vy) > 2, 'walking at a jog');
});

test('the ceremony camera blends within a shot, the lights strike up, and every shot is on a supported camera axis', () => {
  // Arrange / Act
  const a = ceremonyShot(5), b = ceremonyShot(5 + 1 / 60), modes = new Set([0, 2, 4.5, 8, 10, 13].map((t) => ceremonyShot(t).mode));
  // Assert
  assert.ok(Math.hypot(a.px - b.px, a.py - b.py, a.pz - b.pz) < 0.5, 'no jump between frames inside a shot');
  assert.ok([...modes].every((m) => ['tv', 'endR', 'endL'].includes(m)));
  assert.ok(lightsAt(0.2) < 0.5 && lightsAt(3) === 1);
});

import { crowdKindOf } from '../../src/render/crowd.js';
import * as SFXmod from '../../src/audio/sfx.js';
test('the stands react to a home goal even with the stadium sound off', () => {
  // Arrange: no audio context in Node, as for a player who muted the stadium sound
  const e = { type: 'goal', side: 0 }, ctx = { score: [1, 0], minute: 20, quiet: false, derby: false, attMood: 0.5 };
  // Act
  const sound = SFXmod.onEvent(e, ctx), crowd = crowdKindOf(e);
  // Assert: the sound module is silent, the crowd still erupts (it used to take its cue from the sound)
  assert.equal(sound, null);
  assert.equal(crowd, 'goal');
  assert.equal(crowdKindOf({ type: 'goal', side: 1 }), 'awayGoal');
  assert.equal(crowdKindOf({ type: 'save', side: 1, xg: 0.4 }), 'miss');
  assert.equal(crowdKindOf({ type: 'pass', side: 0 }), null);
});

// ---------- round 7: the presentation card and the centre-circle flag ----------
test('the ceremony presentation card is never up while the centre-circle flag is out, and is shown for at least 2 s with the lights on', () => {
  // Arrange: sample the whole ceremony at 20 Hz
  const ts = []; for (let t = 0; t <= CERE_DUR; t += 0.05) ts.push(+t.toFixed(2));
  // Act
  const overlap = ts.filter((t) => introOn(t) && flagAt(t) > 0);
  const shown = ts.filter((t) => introOn(t));
  // Assert
  assert.deepEqual(overlap, [], `card over the flag at t=${overlap.slice(0, 3).join(', ')}`);
  assert.ok(shown.length * 0.05 >= 2, 'card shown long enough to read');
  assert.ok(shown.every((t) => lightsAt(t) === 1), 'card only once the floodlights are fully up');
});

import { splitSvgText } from '../../src/render/crestbmp.js';
test('crest lettering is lifted out of the SVG so the canvas can draw it with the page fonts', () => {
  // Arrange: the shape of a design-system crest (viewBox 0 0 100 100, a squeezed three-letter monogram)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><rect x="0" y="0" width="100" height="100" fill="#C8102E"/>'
    + '<text x="50" y="58" text-anchor="middle" font-family="Sofia Sans Extra Condensed,Sofia Sans Condensed,sans-serif" font-weight="900" font-size="24" fill="#C8102E" textLength="40" lengthAdjust="spacingAndGlyphs">M&amp;R</text></svg>';
  // Act
  const r = splitSvgText(svg);
  // Assert
  assert.ok(!/<text/.test(r.svg) && /<rect/.test(r.svg), 'shapes kept, lettering removed');
  assert.deepEqual(r.vb, [0, 0, 100, 100]);
  assert.equal(r.texts.length, 1);
  assert.deepEqual({ ...r.texts[0], family: undefined }, { str: 'M&R', x: 50, y: 58, size: 24, weight: 900, fill: '#C8102E', anchor: 'middle', family: undefined, len: 40, rot: 0, baseline: 'alphabetic' });
});
test('ring lettering keeps each letter rotation and central baseline for the canvas', () => {
  // Arrange: one letter of a roundel's ring text
  const svg = '<svg viewBox="-4 -4 108 108"><text x="20.5" y="12" transform="rotate(-38.5 20.5 12)" text-anchor="middle" dominant-baseline="central" font-size="9.6" font-weight="800" fill="#F6F2E7">K</text></svg>';
  // Act
  const t = splitSvgText(svg).texts[0];
  // Assert
  assert.equal(t.rot, -38.5); assert.equal(t.baseline, 'middle'); assert.equal(t.str, 'K');
});

// ---------- dead-ball pacing (user bug: restarts wait far too long) ----------
import { createDirector, deadCut, DEAD } from '../../src/render/highlights.js';
/** A scripted match: live, then a dead ball of `dead` s of kind `kind` from t=10, then live again. */
function scriptedMatch(kind, dead) {
  const S = { t: 0, minute: 1, phase: 'live', ball: { x: 50, y: 34, z: 0, owner: null }, dir: [1, -1], teams: [{ bench: [] }, { bench: [] }], restart: null, score: [0, 0], poss: 0,
    players: [{ id: 1, side: 0, x: 40, y: 30, on: true }, { id: 2, side: 1, x: 60, y: 38, on: true }] };
  const L = [];
  return { state: S, on: (fn) => { L.push(fn); return () => {}; }, setTactics() {}, step(dt) {
    S.t = +(S.t + dt).toFixed(1); S.minute = Math.floor(S.t / 60) + 1;
    const dead0 = S.t >= 10 && S.t < 10 + dead;
    if (dead0 && S.phase !== 'restart') { S.phase = 'restart'; S.restart = { kind, side: 0, at: [50, 0] }; S.ball.x = 50; S.ball.y = 0; }
    else if (!dead0 && S.phase === 'restart') { S.phase = 'live'; S.restart = null; }
    if (S.phase === 'live') S.ball.x += 0.6;    // the ball moves only in play
    S.players[0].x += S.phase === 'restart' ? 0.15 : 0.3;   // walking into shape during the dead ball
  } };
}
/** Seconds of wall time to show tape time t0..t1 at speed sp (60 fps). */
function wallTime(D, from, to) { let w = 0; while (D.ph < from) D.update(0.1); const t0 = D.ph; while (D.ph < to && w < 120) { D.update(1 / 60); w += 1 / 60; } return { w, t0 }; }

test('a 30 s free-kick dead ball shows for a few seconds at 1x, cut to just before the kick', () => {
  // Arrange
  const D = createDirector(scriptedMatch('fk', 30), { mode: 'full', speed: 1 });
  // Act: from the ball going dead (t=10) to the kick (t=40)
  const { w } = wallTime(D, 10, 40.2);
  // Assert
  assert.ok(w < DEAD.HOLD_IN + DEAD.LEAD_OUT.fk + 0.6, `dead ball took ${w.toFixed(1)} s on screen`);
});
test('dead-ball cuts keep restarts snappy at 2x and 4x as well', () => {
  for (const sp of [2, 4]) {
    // Arrange
    const D = createDirector(scriptedMatch('throw', 14), { mode: 'full', speed: sp });
    // Act
    const { w } = wallTime(D, 10, 24.2);
    // Assert
    assert.ok(w < (DEAD.HOLD_IN + DEAD.LEAD_OUT.throw) / sp + 0.4, `${sp}x: throw-in took ${w.toFixed(1)} s on screen`);
  }
});
test('deadCut leaves short dead balls, the goal celebration and the first second of a stoppage alone', () => {
  // Arrange
  const mk = (kind, dead) => { const m = scriptedMatch(kind, dead); const tp = createTape(2000); for (let i = 0; i < 600; i++) { m.step(0.1); tp.push(m.state); } return tp; };
  const fk = mk('fk', 30), thr = mk('throw', 2.4), ko = mk('ko', 30);
  // Act + Assert
  assert.equal(deadCut(fk, 10.5), null, 'the ball going dead is shown');
  const c = deadCut(fk, 10 + DEAD.HOLD_IN + 0.2); assert.ok(c && Math.abs(c.to - (c.tk - DEAD.LEAD_OUT.fk)) < 1e-6 && c.tk > 39.9 && c.tk < 40.2, JSON.stringify(c));
  assert.equal(deadCut(fk, c.to + 0.1), null, 'no second cut after landing');
  assert.equal(deadCut(thr, 11.2), null, 'a quick throw-in plays out');
  assert.equal(deadCut(ko, 15), null, 'after a goal the celebration and replay keep their time');
  const k2 = deadCut(ko, 10 + DEAD.HOLD_KO + 0.2); assert.ok(k2 && k2.kind === 'ko', 'then the walk back for the kick-off is cut');
});
test('a player put in place for a set piece does not swing back toward where he was teleported from', () => {
  // Arrange: walking slowly along x, then reset 20 m away (set-piece placement), then standing
  const tp = createTape(100); const st = { t: 0, phase: 'live', ball: { x: 0, y: 0, z: 0, owner: null }, players: [{ id: 1, side: 0, x: 10, y: 30, on: true }] };
  const xs = [10, 10.1, 10.2, 30, 30, 30, 30];
  xs.forEach((x, i) => { st.t = i / 10; st.players[0].x = x; tp.push(st); });
  // Act: between the first two frames after the reset (both at 30 m)
  const got = [0.31, 0.35, 0.39].map((t) => tp.sample(t).players[0].x);
  // Assert
  for (const x of got) assert.ok(Math.abs(x - 30) < 0.05, `x=${x.toFixed(2)} (should stand on his mark)`);
});
import { penLine } from '../../src/render/adapter.js';
test('shoot-out line-up is one line across the centre circle, each team on its own half, nobody overlapping', () => {
  // Arrange: ten outfield players a side
  const pl = []; for (let i = 0; i < 20; i++) pl.push({ id: 700 + i * 3, side: i % 2 });
  // Act
  const L = penLine(pl); const pts = pl.map((p) => ({ side: p.side, at: L.get(p.id) }));
  // Assert
  for (const q of pts) { assert.ok(Math.abs(q.at[0] - 52.5) < 0.4, 'on the halfway line'); assert.ok(Math.hypot(q.at[0] - 52.5, q.at[1] - 34) < 9.15, 'inside the circle'); assert.ok(q.side ? q.at[1] > 34 : q.at[1] < 34, 'own half of the line'); }
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert.ok(Math.hypot(pts[i].at[0] - pts[j].at[0], pts[i].at[1] - pts[j].at[1]) > 0.6, 'no overlap');
});
test('after the goal replay the walk back to the kick-off is cut at once', () => {
  // Arrange
  const tp = createTape(2000); const sm = scriptedMatch('ko', 40); for (let i = 0; i < 600; i++) { sm.step(0.1); tp.push(sm.state); }
  // Act
  const before = deadCut(tp, 16), after = deadCut(tp, 16, true);
  // Assert
  assert.equal(before, null, 'celebration time is kept while no replay has run');
  assert.ok(after && after.kind === 'ko' && Math.abs(after.to - (after.tk - DEAD.LEAD_OUT.ko)) < 1e-6, JSON.stringify(after));
});

test('the in-match goal replay is one camera angle lasting 6 to 8 seconds of wall time', () => {
  // Arrange
  const p = planGoalReplay({ t: 200 }, { buildUp: 190, goalX: 105 });
  // Act
  const wall = p.reduce((s, c) => s + (c.t1 - c.t0) / c.rate + (c.cont ? 0 : 0.2), 0);
  // Assert
  assert.equal(new Set(p.map((c) => `${c.cam}/${c.zoom}`)).size, 1, 'one angle');
  assert.ok(p.slice(1).every((c) => c.cont), 'no cut inside the replay');
  assert.ok(wall >= 6 && wall <= 8, `replay ${wall.toFixed(1)} s`);
  assert.ok(p[p.length - 1].t1 > 200, 'shows the ball in the net');
});
test('a stoppage before a free kick (treatment or booking, restart.stop) is not shown at 2x and 4x', () => {
  for (const sp of [2, 4]) {
    // Arrange: 45 s dead, 30 s of it the stoppage
    const m = scriptedMatch('fk', 45); const step = m.step; m.step = (dt) => { step(dt); if (m.state.restart) m.state.restart.stop = 30; };
    const D = createDirector(m, { mode: 'full', speed: sp });
    // Act
    const { w } = wallTime(D, 10, 55.2);
    // Assert
    assert.ok(w < (DEAD.HOLD_IN + DEAD.LEAD_OUT.fk) / sp + 0.4, `${sp}x: stoppage + free kick took ${w.toFixed(1)} s on screen`);
  }
});

test('two clubs whose abbreviations collide get distinct ones that still start with their initial', async () => {
  // Arrange / Act
  const pair = uniqueAbbrs({ name: 'Wendbridge Athletic', short: 'Wendbridge Ath.', abbr: 'WEA' }, { name: 'Wendwick Athletic', short: 'Wendwick Ath.', abbr: 'WEA' });
  const same = uniqueAbbrs({ name: 'Mersin' }, { name: 'Mersin' });
  const kept = uniqueAbbrs({ abbr: 'SKA', name: 'Skelmouth Albion' }, { abbr: 'DRU', name: 'Drayhurst United' });
  // Assert
  assert.notEqual(pair[0], pair[1]); assert.deepEqual(pair.map((x) => x[0]), ['W', 'W']); assert.ok(pair.every((x) => x.length === 3));
  assert.notEqual(same[0], same[1]);
  assert.deepEqual(kept, ['SKA', 'DRU'], 'distinct abbreviations are left alone');
});

test('board name labels never overlap each other or another player, and the ball carrier always has his', async () => {
  // Arrange: a crowded box, eight discs within a few pixels of each other
  const { placeLabels } = await import('../../src/render/board2d.js');
  const discs = [[100, 100], [112, 104], [96, 118], [120, 120], [104, 132], [130, 98], [90, 92], [140, 130]].map(([x, y], i) => ({ id: i, x, y, r: 9 }));
  const items = discs.map((d, i) => ({ id: i, x: d.x, y: d.y, r: 9, w: 60, h: 14, pri: i, must: i === 3 }));
  // Act
  const at = placeLabels(items, discs, { w: 400, h: 300 });
  // Assert
  const box = (id) => { const q = at.get(id); return { l: q.x - 30, r: q.x + 30, t: q.y - 7, b: q.y + 7 }; };
  const ids = [...at.keys()];
  assert.ok(at.has(3), 'the ball carrier keeps his name');
  for (const a of ids) for (const b of ids) if (a < b) { const A = box(a), B = box(b); assert.ok(!(A.l < B.r && B.l < A.r && A.t < B.b && B.t < A.b), `labels ${a} and ${b} overlap`); }
  for (const id of ids) { if (id === 3) continue; const A = box(id); for (const d of discs) if (d.id !== id) assert.ok(!(d.x + d.r > A.l && d.x - d.r < A.r && d.y + d.r > A.t && d.y - d.r < A.b), `label ${id} covers player ${d.id}`); }
  assert.ok(ids.length < discs.length, 'in a crowd some names are left out rather than stacked');
});

test('goal celebration staging: the scorer and team-mates run at a human sprint and a pile forms around him', () => {
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  // the first seed whose match has a goal (a seed is only a fixture: an engine change can leave one scoreless)
  let g = null, checked = 0;
  for (const seed of [4, 5, 6, 7, 8]) {
  const w = wrapEngine(createMatch({ home: HOME, away: AWAY, seed, attendance: 20000 }), { home: HOME, away: AWAY });
  const prev = new Map(); checked = 0;
  w.on((e) => { if (e.type === 'goal' && !e.og && !g) g = { t: e.t, side: e.side, by: e.by, vmax: 0, pile: 0 }; });
  for (let i = 0; i < 60000 && !(g && w.state.t - g.t > 12); i++) {
    w.step(0.1); const S = w.state; if (w.state.phase === 'ft') break;
    if (g && S.t > g.t) { const u = S.t - g.t; const sc = S.players.find((q) => q.id === g.by);
      for (const q of S.players) { if (q.side !== g.side || q.gk) continue; const p = prev.get(q.id); if (p) { g.vmax = Math.max(g.vmax, Math.hypot(q.x - p[0], q.y - p[1]) / 0.1); checked++; } }
      if (u > 3.5 && u < 8.5 && sc) g.pile = Math.max(g.pile, S.players.filter((q) => q.side === g.side && !q.gk && q.id !== g.by && Math.hypot(q.x - sc.x, q.y - sc.y) < 3).length); }
    for (const q of S.players) prev.set(q.id, [q.x, q.y]);
  }
  if (g) break;
  }
  assert.ok(g, 'the seed scores a goal'); assert.ok(checked > 100);
  assert.ok(g.vmax <= 8.5, `nobody outruns a sprinter (${g.vmax.toFixed(1)} m/s)`);
  assert.ok(g.pile >= 2, `team-mates reach the scorer (${g.pile})`);
});

test('compLine splits a knockout name and localises the round (intro card, scoreboard)', () => {
  // Arrange: the game writes "İngiltere Kupası — 2. tur" (season/ko.js); translating it whole gave "England Cup —, round 2"
  const c = { name: 'İngiltere Kupası — 2. tur' };
  // Act / Assert
  assert.equal(compLine(c, 'tr').text, 'İngiltere Kupası · 2. Tur');
  assert.equal(compLine(c, 'en').round, 'Round 2');
  assert.ok(!/—|,\s*round/i.test(compLine(c, 'en').text));
  assert.equal(compLine({ name: 'X Kupası — Çeyrek final' }, 'en').round, 'Quarter-final');
  assert.equal(compLine({ name: 'X Kupası — Çeyrek final' }, 'tr').round, 'Çeyrek final');
  assert.equal(roundLabel('Son 16 turu', true), 'Round of 16');
  assert.equal(roundLabel('Yarı final', true), 'Semi-final');
  assert.equal(compLine({ name: 'Lig', round: '3. tur' }, 'tr').text, 'Lig · 3. Tur');
  assert.equal(compLine({ name: 'İngiltere Ligi' }, 'tr').text, 'İngiltere Ligi');
  assert.equal(compLine(null).text, '');
});
test('a ball going out of play rolls on past the line, then is rolled to the restart spot before the restart', async () => {
  // Arrange
  const { outPlan, outPath, outExit } = await import('../../src/render/adapter.js');
  const c = outPlan({ x0: 104.6, y0: 20, z0: 0, vx: 8, vy: 1, to: [104.7, 0.3] }, 14);
  const d = outPlan(outExit({ x0: 99, y0: 30, z0: 0, vx: 0, vy: 0, to: [104.7, 0.3] }, 'corner'), 14);
  const q = outPlan({ x0: 50, y0: 67.9, z0: 0, vx: 1, vy: 6, to: [50, 68] }, 1.2);
  // Act
  const at = (o, u) => outPath(o, u);
  // Assert
  assert.ok(at(c, c.tr)[0] > 105.5 && at(c, c.tr)[0] <= 105 + 3.6 + 1e-9, 'it carries on over the line and stops at the boards');
  const s1 = Math.hypot(at(c, 0.2)[0] - at(c, 0.1)[0], at(c, 0.2)[1] - at(c, 0.1)[1]), s2 = Math.hypot(at(c, c.tr)[0] - at(c, c.tr - 0.1)[0], at(c, c.tr)[1] - at(c, c.tr - 0.1)[1]);
  assert.ok(s2 < s1, 'and slows down');
  const e = at(c, c.T); assert.ok(Math.hypot(e[0] - 104.7, e[1] - 0.3) < 1e-6 && c.T < 14 - 0.39, 'on the spot in time');
  assert.ok(at(d, d.tr)[0] > 105, 'a parry for a corner runs out over the goal line');
  assert.ok(q.T <= 0.8 + 1e-9 && Math.hypot(at(q, q.T)[0] - 50, at(q, q.T)[1] - 68) < 1e-6, 'a short dead time squeezes the staging');
});

// Keeper save staging from the tape (render/anim.js readSave / saveLift), strike variants and the 2D phase re-map.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSave, saveLift, shotAnim, spritePhase, createAnimTrack, CLIP } from '../../src/render/anim.js';
import { newPose, clipPose, CH, retime, CLIPS } from '../../src/render3d/pose.js';

test('a parry pushed wide low is read as round the post, toward the side the ball leaves', () => {
  // Arrange: keeper at y 33.5, ball meets him at y 33.7 (0.2 m off, almost at him) and runs on to −y past the post
  const o = { gk: [103.6, 33.5], at: [103.9, 33.7, 0.2], post: [[104.3, 32.6, 0.3], [104.7, 31.6, 0.3], [105.1, 30.5, 0.2]], to: 'corner', k: 'parry', gz: 0.36 };
  // Act
  const r = readSave(o);
  // Assert
  assert.equal(r.type, 'round'); assert.equal(r.side, -1, 'goes to the side the ball is pushed to');
  assert.ok(Math.abs(r.cy - 33.7) < 1e-9 && r.cz >= 0.2 && r.cz < 0.5);
});

test('a ball tipped up for a corner, or aimed high, is read as over the bar', () => {
  // Arrange: contact at 1.0 m, the ball climbs 1.2 m after it
  const up = readSave({ gk: [102.7, 33.9], at: [103.4, 33.3, 1.0], post: [[104.2, 33.0, 1.6], [104.9, 32.7, 2.2]], to: 'corner', k: 'tip', gz: 1.98 });
  const aimedHigh = readSave({ gk: [102.7, 33.9], at: [103.4, 33.3, 1.0], post: [[104.2, 33.0, 1.0]], to: 'corner', k: 'parry', gz: 1.9 });
  // Act / Assert
  assert.equal(up.type, 'over'); assert.equal(aimedHigh.type, 'over');
  assert.ok(up.cz > 1.6, `drawn high at the contact (${up.cz})`); assert.equal(up.side, -1);
});

test('a parry back into play is a rebound; a punch stays a punch', () => {
  assert.equal(readSave({ gk: [102.9, 33.3], at: [102.9, 33.6, 0.7], post: [[102.3, 33.1, 0.3]], to: 'rebound', k: 'parry', gz: 1.42 }).type, 'rebound');
  assert.equal(readSave({ gk: [102.9, 33.3], at: [102.9, 33.6, 2.0], post: [[100, 33, 3]], to: 'rebound', k: 'punch', gz: 2.1 }).type, 'punch');
});

test('a held ball: the contact is where its path passed closest to the keeper, not the frame it is already in his hands', () => {
  // Arrange: the ball crosses in front of him (y 38 → 35.2) while he stands at y 36.1; on the event frame it is at his feet
  const r = readSave({ gk: [1.6, 36.1], pre2: [1.3, 36.6, 0.7], pre: [1.2, 35.2, 0.6], at: [1.6, 36.1, 0], held: true, gz: 0.94 });
  // Act / Assert
  assert.equal(r.type, 'catch'); assert.ok(Math.abs(r.lat) < 0.2, `caught at his body (lat ${r.lat.toFixed(2)})`); assert.equal(r.defl, null);
  assert.equal(readSave({ gk: [1.6, 36.1], pre: [1.2, 35.2, 0.1], at: [1.6, 36.1, 0], held: true, smother: true }).type, 'smother');
});

test('the drawn ball is lifted only around the save, to the struck height at the contact, and back on its recorded path after', () => {
  // Arrange: strike at 10 s, contact 10.6 s, the ball is drawn 0.7 m higher at the contact
  const r = { ts: 10, tc: 10.6, dz: 0.7, type: 'rebound' };
  // Act / Assert
  assert.equal(saveLift(r, 9.9), 0); assert.equal(saveLift(r, 10.1), 0, 'the early flight is the tape');
  assert.ok(Math.abs(saveLift(r, 10.6) - 0.7) < 1e-9, 'full lift at the contact'); assert.equal(saveLift(r, 11.0), 0, 'gone 0.3 s after');
  let prev = 0, maxStep = 0; for (let t = 10; t <= 11.8; t += 1 / 60) { const v = saveLift(r, t); maxStep = Math.max(maxStep, Math.abs(v - prev)); prev = v; }
  assert.ok(maxStep < 0.06, `smooth (${maxStep.toFixed(3)} m per frame)`);
  assert.equal(saveLift({ ...r, type: 'catch' }, 10.8), 0, 'a held ball is drawn in the hands');
  const over = { ts: 10, tc: 10.6, dz: 0.8, type: 'over' };
  assert.ok(saveLift(over, 10.95, 1.9) + 1.9 >= 2.7, 'a tipped ball is drawn clearing the bar');
  assert.equal(saveLift(over, 11.8, 1), 0);
});

test('with tape access, the track stages the save from the recorded frames once they are there', () => {
  // Arrange: tape with the ball meeting the keeper (y 34.1, 0.7 m) and leaving to +y for a corner; event target says y 33.0
  const frames = [[39.9, [99.4, 30.0, 1.0]], [40.0, [101.6, 32.0, 1.2]], [40.1, [103.8, 34.1, 0.7]], [40.2, [104.2, 35.2, 0.8]], [40.3, [104.6, 36.3, 0.8]], [40.4, [105.0, 37.4, 0.6]], [40.5, [105.4, 38.4, 0.6]], [40.6, [105.7, 39.2, 0.5]]];
  let end = 40.1;
  const ballAt = (t) => { let f = null; for (const x of frames) if (x[0] <= t + 0.02 && x[0] <= end + 1e-6) f = x; return f && { t: f[0], b: f[1], owner: null }; };
  const tr = createAnimTrack({ isGK: (p) => p === 12, pos: (p) => (p === 12 ? [103.3, 35.0] : [90, 30]), goalX: (s) => (s === 0 ? 105 : 0), teamOf: (p) => (p === 12 ? 1 : 0), mates: () => [], ballAt, tapeEnd: () => end });
  tr.add({ type: 'shot', by: 4, side: 0, t: 39.6, to: [33.0, 1.43] });
  // Act: the save event arrives with only its own frame on tape
  tr.add({ type: 'save', by: 12, vs: 4, side: 1, t: 40.1, kind: 'parry', catch: false, z: 1.43, ty: 33.0, raw: { k: 'parry', to: 'corner' } });
  const before = tr.saveAt(30);
  end = 40.6; const r = tr.saveAt(40.1);
  // Assert: staged later, at the recorded contact (0.9 m from him, not the 2 m to the event target)
  assert.equal(before, null); assert.ok(r, 'staged once the frames after the contact exist');
  assert.equal(r.type, 'round', 'pushed on for a corner at 1.2 m: round the post'); assert.equal(r.side, -1, 'reaches to the side the ball meets him');
  assert.ok(Math.abs(r.cy - 34.1) < 1e-9);
  // 0.9 m from him: a standing parry (not a 2 m dive to the event target), with no gap between the set and the save
  assert.equal(tr.query(12, 40.1).anim, 'gkpar'); for (let t = 39.4; t < 40.3; t += 0.02) assert.ok(tr.query(12, t), `keeper in an action at ${t.toFixed(2)}`);
});

test('strike variants: header, diving header, volley, placed finish, driven shot', () => {
  assert.equal(shotAnim({ header: true, z: 2.1 }), 'header'); assert.equal(shotAnim({ header: true, z: 0.6 }), 'header_dive');
  assert.equal(shotAnim({ header: true, z: null }), 'header');
  assert.equal(shotAnim({ z: 0.9, dist: 14 }), 'volley'); assert.equal(shotAnim({ z: 0, dist: 9, power: 0.6 }), 'shot_place');
  assert.equal(shotAnim({ z: 0, dist: 22, power: 0.9 }), 'shot'); assert.equal(shotAnim({ z: 0.9, pen: true }), 'shot');
});

test('the driven shot keeps its strike frame at the clip contact, with a longer follow-through; left-footed strikes are mirrored', () => {
  // Arrange
  const P = newPose(), Q = newPose();
  // Act: the kicking leg at the contact (right foot) and the same frame struck with the left
  clipPose(P, 'shot', CLIP.shot.contact, {}); clipPose(Q, 'shot', CLIP.shot.contact, { foot: 'L' });
  // Assert: the leg swings through the ball (thigh forward, knee nearly straight) at the contact
  assert.ok(P[CH.thR] > 0.3 && P[CH.knR] < 0.4, `strike at the contact (th ${P[CH.thR].toFixed(2)}, kn ${P[CH.knR].toFixed(2)})`);
  assert.ok(Math.abs(Q[CH.thL] - P[CH.thR]) < 1e-6 && Math.abs(Q[CH.tw] + P[CH.tw]) < 1e-6);
  assert.ok(CLIP.shot.dur * (1 - CLIP.shot.contact) >= 0.45, 'follow-through at least 0.45 s');
  const rt = retime({ a: [0, 1, 0.55, 2, 1, 3] }, 0.55, 0.45); assert.deepEqual(rt.a.filter((_, i) => i % 2 === 0), [0, 0.45, 1]);
});

test('header jump: take-off before the ball arrives, highest at the contact, reaching for a high ball', () => {
  const P = newPose(); const lift = (u, hz) => (clipPose(P, 'header', u, { hz }), P[CH.lift]);
  const c = CLIP.header.contact;
  assert.ok(lift(0.25, 2.3) < 0.02, 'still on the turf while crouching'); assert.ok(lift(0.4, 2.3) > 0.1, 'in the air before the contact');
  assert.ok(lift(c, 2.3) >= lift(c - 0.1, 2.3) && lift(c, 2.3) >= lift(c + 0.1, 2.3), 'apex at the contact');
  assert.ok(lift(c, 2.4) > lift(c, 1.7) + 0.2, 'jumps higher for a higher ball');
});

test('2D sprites keep their own contact frame when the 3D strike is re-timed', () => {
  assert.equal(spritePhase({ anim: 'shot', phase: 0.45, cf: 0.45 }), 0.55); assert.equal(spritePhase({ anim: 'volley', phase: 1, cf: 0.45 }), 1);
  assert.equal(spritePhase({ anim: 'pass', phase: 0.3, cf: 0.5 }), 0.3); assert.equal(spritePhase({ anim: 'header', phase: 0.55, cf: 0.55 }), 0.5);
  assert.ok(CLIPS.shot_place && CLIPS.cross && CLIPS.header_dive);
});

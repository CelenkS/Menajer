// Broadcast name tags (render/nametag.js): text parts, readable team tones, declutter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tagParts, tagEdge, numTone, declutter, tagCrowdK, tagLift } from '../src/render/nametag.js';

test('tag text splits into shirt number and short name', () => {
  assert.deepEqual(tagParts(9, 'Aslan'), { num: '9', name: 'Aslan' });
  assert.deepEqual(tagParts('10 Güneş'), { num: '10', name: 'Güneş' });
  assert.deepEqual(tagParts('Kafa vuruşu'), { num: '', name: 'Kafa vuruşu' });
  assert.deepEqual(tagParts(null, 'B. Doğan'), { num: '', name: 'B. Doğan' });
});
test('team colours stay readable on the dark pill', () => {
  assert.equal(tagEdge('#C8102E'), '#C8102E'); assert.notEqual(tagEdge('#FFFFFF'), '#FFFFFF'); assert.notEqual(tagEdge('#050505'), '#050505');
  assert.match(numTone('#C8102E'), /^rgb\(/);
});
test('declutter: the carrier keeps his place, an overlapping tag moves up, a hopeless one hides', () => {
  const L = [{ x: 100, y: 100, w: 70, h: 18, pri: 1 }, { x: 110, y: 102, w: 70, h: 18, pri: 3 }, { x: 400, y: 100, w: 60, h: 18, pri: 1 }];
  declutter(L);
  assert.equal(L[1].y, 102); assert.equal(L[1].a, 1);
  assert.ok(L[0].y + L[0].h <= L[1].y, 'moved above the carrier'); assert.equal(L[0].a, 1);
  assert.equal(L[2].y, 100);
  const crowd = Array.from({ length: 6 }, (_, i) => ({ x: 100, y: 100, w: 70, h: 18, pri: 1 - i * 0.01 })); declutter(crowd);
  assert.equal(crowd.filter((t) => t.a).length, 3, 'at most two steps up, the rest hidden');
});
test('declutter lift 0 (3D view): no stacking, the lower-priority tag of an overlapping pair hides, apart tags stay', () => {
  const L = [{ x: 100, y: 100, w: 70, h: 18, pri: 1 }, { x: 110, y: 102, w: 70, h: 18, pri: 3 }, { x: 400, y: 100, w: 60, h: 18, pri: 1 }];
  declutter(L, 0);
  assert.equal(L[0].a, 0); assert.equal(L[0].y, 100, 'not moved off its player');
  assert.equal(L[1].a, 1); assert.equal(L[2].a, 1);
});
test('3D tags sit lower over a crowd: 0.42 m in open play, 0.3 m in a scrum, eased between', () => {
  assert.equal(tagLift(tagCrowdK(30)), 0.42); assert.equal(tagLift(tagCrowdK(Infinity)), 0.42);
  assert.ok(Math.abs(tagLift(tagCrowdK(6)) - 0.3) < 1e-9);
  const mid = tagLift(tagCrowdK(12)); assert.ok(mid > 0.3 && mid < 0.42);
  assert.ok(tagLift(tagCrowdK(10)) < tagLift(tagCrowdK(14)), 'lower as the crowd tightens');
});

// Portrait system (visual): option sets, old-save mapping, determinism per person.
import test from 'node:test';
import assert from 'node:assert/strict';
import { faceSvg, normLook, lookOf, HAIRS, BEARDS, SHAPES } from '../src/ui/ds/face.js';

test('at least 16 hair styles and 10 beards, each renders a distinct portrait', () => {
  assert.ok(HAIRS.length >= 16 && BEARDS.length >= 10 && SHAPES.length >= 3);
  const base = { skin: 2, hairc: 1, shape: 'oval', brow: 1, glasses: 0 };
  const hs = new Set(HAIRS.map((h) => faceSvg(1, null, 40, { ...base, hair: h, beard: 'none' })));
  const bs = new Set(BEARDS.map((b) => faceSvg(1, null, 40, { ...base, hair: 'crew', beard: b })));
  assert.equal(hs.size, HAIRS.length); assert.equal(bs.size, BEARDS.length);
});
test('old saved looks map onto current options', () => {
  assert.deepEqual(normLook({ hair: 'short', beard: 'full' }), { hair: 'crew', beard: 'full' });
  assert.equal(normLook({ hair: 'curly' }).hair, 'curlys'); assert.equal(normLook({ hair: 'long' }).hair, 'wavy');
  assert.equal(normLook({ hair: 'nope', beard: 'nope' }).hair, 'crew'); assert.equal(normLook({ beard: 'nope' }).beard, 'none');
  assert.equal(faceSvg(1, null, 40, { hair: 'short', beard: 'stub' }), faceSvg(1, null, 40, { hair: 'crew', beard: 'stub' }));
});
test('squad faces are deterministic per person', () => {
  for (const id of [3, 77, 1024]) assert.equal(faceSvg(id, null, 40, {}), faceSvg(id, null, 40, {}));
  const pv = { id: 9, age: 35, face: { skin: 3, hair: 7, hairColor: 1, beard: 2, bald: false, seed: 4242 } };
  assert.deepEqual(lookOf(pv), lookOf({ ...pv })); assert.ok(HAIRS.includes(lookOf(pv).hair) && BEARDS.includes(lookOf(pv).beard));
});

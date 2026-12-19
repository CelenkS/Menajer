// Player appearance: skin tone and hair from nationality and name, applied to old saves by refreshAppearance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appearanceOf, refreshAppearance, FACE_V } from '../src/world/appearance.js';
import { lookFromFace } from '../src/render/sprites.js';

test('an African-origin name gets a dark tone in any nationality', () => {
  for (let id = 1; id <= 40; id++) {
    assert.ok(appearanceOf({ id, nat: 'FR', first: 'Ngolo', last: 'Kanté', srcId: 1 }).skin >= 3);
    assert.ok(appearanceOf({ id, nat: 'EN', first: 'Bukayo', last: 'Saka', srcId: 1 }).skin >= 3);
  }
});

test('Turkish and Nordic-named players are rarely given dark tones', () => {
  for (let id = 1; id <= 300; id++) {
    assert.ok(appearanceOf({ id, nat: 'TR', first: 'İsmail', last: 'Yüksek' }).skin <= 4);
  }
  const no = Array.from({ length: 400 }, (_, i) => appearanceOf({ id: i, nat: 'NO', first: 'Erling', last: 'Haaland', srcId: i }).skin);
  assert.ok(no.filter((s) => s >= 4).length <= 8, 'a known Nordic-named player is almost never drawn dark');
  const tr = Array.from({ length: 400 }, (_, i) => appearanceOf({ id: i, nat: 'TR', first: 'Kerem', last: 'Aktürk' }).skin);
  assert.ok(tr.filter((s) => s >= 4).length <= 8, 'dark tones are rare among Turkish players');
});

test('dark tones have black hair, and the match figure follows the face', () => {
  for (let id = 1; id <= 50; id++) { const a = appearanceOf({ id, nat: 'NG', first: 'Victor', last: 'Osimhen' }); if (a.skin >= 3) assert.equal(a.hairColor, 0); }
  const dark = lookFromFace({ skin: 5, hairColor: 2, hair: 1 }), fair = lookFromFace({ skin: 0, hairColor: 2, hair: 1 });
  assert.notEqual(dark.skin, fair.skin);
  assert.equal(dark.hair, lookFromFace({ skin: 5, hairColor: 0 }).hair, 'dark-skinned figures get black hair whatever the colour index');
});

test('refreshAppearance updates an old save once and marks the version', () => {
  const W = { ext: {}, countries: { FR: { conf: 'EU' } }, players: { 7: { id: 7, nat: 'FR', first: 'Ngolo', last: 'Kanté', face: { skin: 0, hairColor: 2 } } } };
  assert.equal(refreshAppearance(W), 1);
  assert.ok(W.players[7].face.skin >= 3);
  assert.equal(W.ext.faceV, FACE_V);
  assert.equal(refreshAppearance(W), 0);
});

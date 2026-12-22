// Lig fikstürü: iç saha / deplasman sırası dengeli olmalı (art arda en çok 3 aynı yer, herkes yarı yarıya iç saha).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundRobin } from '../src/season/fixtures.js';
import { rngFrom } from '../src/core/rng.js';

for (const n of [20, 18, 16, 10, 8]) {
  test(`çift devreli lig (${n} takım): iç saha/deplasman dengeli`, () => {
    const teams = [...Array(n).keys()];
    const rounds = roundRobin(teams, rngFrom(n * 7 + 1), true);
    for (const t of teams) {
      let s = '';
      for (const rd of rounds) { const p = rd.find((x) => x.includes(t)); s += p[0] === t ? 'H' : 'A'; }
      const streak = Math.max(...s.match(/H+|A+/g).map((x) => x.length));
      assert.ok(streak <= 3, `${t}: ${s}`);
      assert.equal(s.split('H').length - 1, n - 1);
    }
  });
}

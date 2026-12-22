// Training effects (career/training.js + development.js): team intensity changes growth and training-injury risk by
// the amounts the training screen shows (Hafif −16% / Yoğun +16% growth, risk ×0.75 / ×1.7), and a squad that only
// rests does not develop as if it trained.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/career/sandbox.js';
import * as training from '../src/career/training.js';
import { weekDelta } from '../src/career/development.js';
import { isInjured, daily as injDaily } from '../src/career/injuries.js';
import { effects } from '../src/career/staff.js';
import { addDays } from '../src/career/util.js';

const half = () => 0.5;
function youngster() {
  const { W, ctx } = createWorld({ seed: 5, userClubId: 1005, userRep: 55, licence: 'a' });
  W.fixtures = {};
  const club = W.clubs[1005]; const t = training.ensure(club);
  const p = W.players[club.squad[0]]; p.born = '2007-06-01'; p.pa = p.ca + 40; p.pt = { recent: 650, hist: [] }; p.inj = null;
  return { W, ctx, club, t, p };
}

test('team intensity changes player growth by the advertised 16%', () => {
  const { W, club, t, p } = youngster();
  for (let i = 0; i < 7; i++) { training.daily(W, { rng: () => 0.99 }); W.date = addDays(W.date, 1); }
  const g = {};
  for (const k of ['low', 'normal', 'high']) { t.intensity = k; g[k] = weekDelta(W, p, effects(W, club.id), half, false).grow; }
  assert.ok(g.normal > 0);
  assert.ok(Math.abs(g.high / g.normal - 1.16) < 0.01, `high ${g.high / g.normal}`);
  assert.ok(Math.abs(g.low / g.normal - 0.84) < 0.01, `low ${g.low / g.normal}`);
});

test('a squad that only rests grows clearly slower than one on the normal week', () => {
  const grow = (week) => {
    const { W, club, t, p } = youngster();
    if (week) training.setSchedule(club, week);
    for (let i = 0; i < 14; i++) { training.daily(W, { rng: () => 0.99 }); W.date = addDays(W.date, 1); }
    void t; return weekDelta(W, p, effects(W, club.id), half, false).grow;
  };
  const normal = grow(null), rest = grow(Array.from({ length: 7 }, () => ['rest', 'rest', 'rest']));
  assert.ok(rest < normal * 0.75, `rest ${rest} vs normal ${normal}`);
});

test('training injuries follow the team intensity multiplier the forecast uses', () => {
  const count = (intensity) => {
    let n = 0;
    for (const seed of [5, 6, 7, 8]) {
      const { W, ctx } = createWorld({ seed, userClubId: 1005, userRep: 55, licence: 'a' });
      W.fixtures = {};
      const club = W.clubs[1005]; training.setSchedule(club, Array.from({ length: 7 }, () => ['physical', 'technical', 'tactical']));
      club.training.intensity = intensity;
      for (let d = 0; d < 56; d++) {
        injDaily(W, ctx);
        const before = new Set(club.squad.filter((id) => isInjured(W, W.players[id])));
        training.daily(W, ctx);
        n += club.squad.filter((id) => !before.has(id) && isInjured(W, W.players[id])).length;
        for (const id of club.squad) W.players[id].cond = 95; // same fatigue for both runs: only intensity differs
        W.date = addDays(W.date, 1);
      }
    }
    return n;
  };
  const normal = count('normal'), high = count('high');
  // load 6 → 7.8 alone gives ×2.3 of the above-4 part; the ×1.7 risk factor on top makes it ≈ ×3.5
  assert.ok(high > normal * 2.7, `high ${high} vs normal ${normal}`);
});

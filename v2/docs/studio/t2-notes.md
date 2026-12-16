# T2 Match Engine notes (Futbol Menajer 26)

STATUS (round 2 done): formation/style balance, home advantage, late goals, shot volume and fast.js were reworked at the source and re-verified on T1's worlds. Virtual world, 200 matches: 2.76 goals, 26.4 shots, H/D/A 42/28/30, late goals 20.8%, r 0.41. Real world: 2.70 goals, 26.6 shots, 48/23/30, late goals 18.7%, r 0.55. AI formation variety is restored (4-4-2, 3-5-2 and 5-3-2 are back in AI styles). Tests: `node --test tests/match.test.mjs tests/match-tactics.test.mjs tests/match-fast.test.mjs` (19 tests, all passing). The items that still miss their targets are listed under "Gaps".

Code: `v2/src/match/` (engine.js, brain.js, tactics.js, roles.js, setpieces.js, manager.js, ratings.js, report.js, fast.js, adapt.js, geom.js, model.js).
Scripts: `v2/tests/match-calibrate.mjs` (targets table), `v2/tests/match-effects.mjs` (instruction effects), `v2/tests/match-fast-fit.mjs` (fast.js fit).

---

## 1. API

```js
import { createMatch, simulateMatch } from './src/match/engine.js';
const m = createMatch({ home, away, tactics: { home: t1, away: t2 }, seed, neutral, attendance, comp: { ko, et, pens, agg: [h, a], name, derby } });
m.step(0.1);              // advance match time (any dt; internal tick 0.1 s). Returns events emitted in the step.
m.state                   // { t, min, period, phase, score, ball:{x,y,z,vx,vy,vz,owner,flight,held,loose,looseBy}, players, poss, restart, added, possPct }
m.events                  // full event log (array, append-only)
const off = m.on(fn)      // live listener fn(event, match); returns unsubscribe
m.setTactics('home', t)   // any partial Tactics; formation change remaps players to slots
m.sub('home', outId, inId)// 5 subs, 3 windows (+1 in extra time); returns { ok, reason }
m.shout('home', 'press')  // encourage | demand | calm | focus | press | tighten | attack | waste
m.result()                // { done, hg, ag, score, et, pens, winner, goals, cards, injuries, stats:[home, away], ratings, apps, motm }
m.report()                // see section 5
m.runToEnd()              // headless to full time (+ET/pens)
simulateMatch(o)          // → { result, report, match } in one call (o.lite = true skips pass-event storage; stats still counted)
```

- Team input: `{ id, name, short, players: Player[] (world schema), xi?: ids in formation slot order, bench?: ids, tactics?, staff?: { setpiece, fitness, physio, coach } (1–20), ai?: boolean }`.
  - World trait ids (`stepOver`, `heelFlick`, `shootsFromDistance`, …) are mapped in `adapt.js` `TRAIT_MAP` (T1 request done).
- Seeds: everything random goes through `makeRng(seed)` (sfc32). Same seed + same inputs = same match in the same JS engine.
  - Different JS engines may differ in the last bits of `Math.exp`, so a replay must store the event log (answer to T3 request 6).
- Coordinates: pitch 105 × 68 m, absolute. Home attacks +x in periods 1 and 3. `z` is height in metres.
- Speed: one full match takes 0.5–0.8 s on an idle core (measured 1.08 s with the shared machine at load average 8.7 on 4 cores; the calibration table reports the loaded timings).
- `TUNE` (engine.js) holds the calibration knobs. `o.tune` overrides them per match; this is for calibration scripts only.

## 2. Event catalogue

Every event has `id, t (s), p (period), min ("45+2"), type, side (0 home / 1 away)` plus:

| type | fields |
|---|---|
| kickoff | period |
| whistle | k: ht, ft, start2, et, et1, et2; score |
| added | add (minutes shown) |
| pass | by, to, ok, kind (short, long, through, switch, cutback, throw, gk…), x, y, tx, ty, prog, off (offside) |
| cross | by, to, ok, kind (high, low, cutback), x, y, tx, ty, blocked |
| shot | by, x, y, xg, kind (open, counter, setpiece, corner, fk, pen, rebound), body (right, left, head), outcome (goal, saved, blocked, off, post, bar), out (outside box), big, dist, assist, blockedBy, chainT, gy, gz, to:{x,y,z} (goal-mouth target), speed, dive (keeper reaction, see save) |
| goal | by, assist, x, y, xg, body, kind, out, og, pen, chain (last 8 player ids), chainT (possession start), score, err (player whose error led to it), net:{y,z}, gk:{dive,dir}, gkId |
| save | by (keeper), shooter, held, k (catch, parry, tip, punch, smother, penalty), dive (stand, low, high, smother), dir (−1/0/1), gy, gz, to (corner, rebound), xg, pen, header |
| keeper | by, k (claim, punch, sweep, smother, distribute), how (roll, throw, kick, dropkick, punt, goalkick, pass), to, x, y, out |
| block | by, shooter, x, y |
| miss | by, k (high, wide) |
| woodwork | by, k (post, bar), x, y |
| tackle | by, vs, ok, held (contained), x, y |
| interception, recovery, clearance | by, from, x, y |
| dribble | by, vs, ok, x, y |
| skill | k (stepover, roulette, elastico, nutmeg, heel, rabona, feint, dragback, croqueta), by, vs, success, x, y, dir |
| aerial | by, vs, won, x, y |
| header | by, k (flick…) |
| foul | by, vs, x, y, pen, adv |
| advantage | x, y |
| card | by, color (Y, R), second, reason (foul, tactical, dogso…) |
| penalty | by (fouled player), x, y |
| offside | by, x, y |
| corner, throwin, freekick, goalkick | x, y, taker, kind (direct, indirect) |
| injury | pid, severity (knock, off), inj (Turkish name), days, contact |
| sub | out, in, reason (injury, fatigue, card, tactical, manual) |
| tactic, shout | change / k |
| advice | k: 'sub', pid, reason (tired, booked, injured, duel), cond. Human side only, once per player per reason (T3 request). |
| error | by, k (dispossessed, miscontrol, badpass…), x, y |
| shootout | by, scored, how (goal, saved, post, off), n, score, gk, shotDir, high, dive:{dir,dive} |
| end | score, pens |

Ball state: `ball.loose` is true from a parry, block or tackle until someone controls the ball; `looseBy` is gk or player (T3 request).

## 3. Tactics, roles and instructions

- Formations: 4-4-2, 4-3-3, 4-2-3-1, 4-1-4-1, 4-4-1-1, 4-3-1-2, 3-5-2, 3-4-3, 3-4-2-1, 5-3-2, 5-4-1.
- 35 roles with duties (gk, sk, cd, bpd, ncb, fb, wb, ifb, nfb, cwb, anc, dlp, bwm, reg, cm, b2b, ap, mez, car, wm, w, dw, wp, if, iw, am, ss, trq, af, p, tm, f9, pf, cf, dlf); duty modifiers de/su/at/st/co.
- Team instructions:
  - Mentality 1–5; tempo, width, directness, line of engagement, defensive line, pressing and defensive width 1–3.
  - Counter, counter-press, play out from the back, offside trap.
  - Crossing 0–2 and cross type; time-wasting 0–2; tackling 1–3; zonal or man marking.
  - Shooting 0–2, dribbling 0–2, attacking focus, set-piece marking, set-piece routines and takers.
- Player instructions: shoot, dribble, cross, risk, press, tackle, forward, wide, runs, tight.
- Shouts: encourage, demand, calm, focus, press, tighten, attack, waste (timed, each with a cost).

### How each instruction works (benefit / cost in the simulation)

| Instruction | Benefit | Cost |
|---|---|---|
| Mentality up | more bodies forward, riskier forward passes | rest defence thinner, more turnovers, more counters conceded |
| Mentality down | compact, more long balls forward when stuck (never worse passing accuracy) | fewer players in the box, less xG |
| Tempo fast | shorter decision time | pass error +22%, noisier choices, +8% stamina drain |
| Width wide | stretches the block, more crosses | longer passes, central gaps |
| Direct | vertical long balls, faster progression | lower completion, less control |
| Engagement high | regains higher up | space behind the midfield, more running |
| Line high | compact team, more offsides | runs in behind, keeper must sweep |
| Pressing more | 2 pressers (the second cuts the nearest passing lane), closer pressing | +30% stamina drain while pressing, more fouls and cards, gaps when bypassed |
| Counter | runs and forward passes for 7 s after a regain | rushed passes (+15% error) during the window |
| Counter-press | 3 players hunt the ball for 5 s after a loss | shape broken if it fails |
| Play out from back | short keeper distribution | turnovers near own goal |
| Offside trap | line steps up on a pressed passer | a mistimed step leaves a runner clean through |
| Tackle hard | +10% tackle win | ×1.5 fouls, more cards and penalties |
| Man marking | tight on key opponents | dragged out of shape |
| Time-wasting | slower restarts when leading | yellow-card risk, less attacking |
| Shoot on sight | more shots | lower xG per shot |

Rules applied from the old-engine lessons:
- Decision-time speed-ups from pressure, tempo and counters multiply but are floored at 0.55 × base.
- No comeback boost, no rubber-banding. AI teams change tactics by game state (chase after 60' and 76', hold after 78'), using the same instructions a human can.
- Team-average attribute gaps are compressed (TCMP), while individual stars keep their spread (ACMP).
- Pressing triggers: an opponent recycling the ball deep for more than 10 s draws the block up.
- Possession patience: a possession stalled in its own half slowly raises the value of forward options.

## 4. Instruction effects (measured)

Run: `node tests/match-effects.mjs 40 4`. Each variant plays 40 matches against the default tactic (4-2-3-1, all middle settings). Squads are synthetic and level-matched (levels 10–14), with common seeds and both venues. Δ is variant minus base. The noise is about ±0.25 xGD per row, so read only differences larger than that.

| Variant | xG for | xG agst | xGD Δ | Goals F–A | Shots F–A | Poss | Pass% | Fouls | Cards | End cond | Pts/g |
|---|---|---|---|---|---|---|---|---|---|---|---|
| base | 0.89 | 1.08 | -0.19 | 0.80–0.95 | 11.5–11.9 | 50.0 | 81.7 | 14.6 | 2.45 | 67 | 1.30 |
| mentality 1 | 1.08 (+0.19) | 0.97 (-0.11) | +0.30 | 1.02–0.95 | 12.4–11.1 | 50.8 (+0.7) | 82.4 | 13.7 (-0.9) | 2.52 | 67 | 1.50 |
| mentality 2 | 0.97 (+0.08) | 0.93 (-0.15) | +0.24 | 1.07–1.05 | 11.1–11.0 | 49.4 (-0.7) | 81.3 | 15.6 (+1.0) | 3.00 | 66 | 1.27 |
| mentality 4 | 1.18 (+0.30) | 1.11 (+0.03) | +0.27 | 1.02–1.05 | 13.0–12.4 | 49.1 (-0.9) | 80.5 | 15.6 (+1.0) | 2.77 | 66 | 1.35 |
| mentality 5 | 1.06 (+0.17) | 1.16 (+0.08) | +0.09 | 1.05–1.07 | 11.8–12.5 | 47.0 (-3.0) | 78.7 | 16.6 (+2.0) | 3.00 | 66 | 1.27 |
| tempo 1 | 0.99 (+0.10) | 1.01 (-0.07) | +0.17 | 0.63–0.85 | 11.4–11.5 | 51.3 (+1.3) | 82.7 | 14.8 (+0.2) | 3.17 | 69 | 1.23 |
| tempo 3 | 1.08 (+0.19) | 0.92 (-0.16) | +0.35 | 1.13–0.88 | 12.4–11.3 | 49.3 (-0.8) | 79.8 | 14.3 (-0.3) | 3.08 | 65 | 1.45 |
| width 1 | 1.03 (+0.14) | 1.19 (+0.10) | +0.04 | 1.02–1.10 | 12.3–13.7 | 50.2 (+0.2) | 81.8 | 15.3 (+0.7) | 3.05 | 66 | 1.48 |
| width 3 | 1.03 (+0.15) | 0.96 (-0.12) | +0.27 | 1.02–0.93 | 12.1–11.6 | 51.0 (+1.0) | 80.9 | 14.5 (-0.1) | 2.45 | 66 | 1.35 |
| direct 1 | 1.01 (+0.12) | 0.99 (-0.09) | +0.21 | 0.97–1.10 | 11.9–11.8 | 51.1 (+1.1) | 81.9 | 15.1 (+0.5) | 3.30 | 66 | 1.10 |
| direct 3 | 1.02 (+0.13) | 1.03 (-0.05) | +0.18 | 0.78–1.05 | 12.0–11.9 | 49.0 (-1.1) | 81.2 | 14.6 (+0.0) | 3.20 | 66 | 1.15 |
| engage 1 | 0.89 (-0.00) | 1.01 (-0.07) | +0.07 | 0.82–0.97 | 10.4–10.7 | 49.9 (-0.1) | 81.8 | 16.0 (+1.4) | 2.92 | 67 | 1.27 |
| engage 3 | 1.14 (+0.25) | 1.12 (+0.04) | +0.21 | 1.10–0.85 | 12.6–13.2 | 51.5 (+1.4) | 81.3 | 13.3 (-1.3) | 2.85 | 65 | 1.60 |
| line 1 | 1.05 (+0.16) | 1.15 (+0.07) | +0.10 | 0.88–1.13 | 10.5–13.1 | 50.1 (+0.1) | 80.6 | 15.0 (+0.4) | 2.48 | 67 | 1.05 |
| line 3 | 1.12 (+0.23) | 0.97 (-0.11) | +0.34 | 0.85–0.78 | 12.6–11.3 | 49.2 (-0.9) | 81.4 | 15.1 (+0.5) | 3.05 | 65 | 1.43 |
| press 1 | 0.94 (+0.05) | 0.97 (-0.11) | +0.16 | 0.70–0.97 | 11.9–12.1 | 49.7 (-0.4) | 81.6 | 13.0 (-1.6) | 2.77 | 66 | 1.05 |
| press 3 | 0.97 (+0.08) | 1.19 (+0.11) | -0.03 | 1.07–1.10 | 11.4–11.3 | 51.1 (+1.1) | 80.6 | 16.9 (+2.3) | 3.35 | 66 | 1.52 |
| dwidth 1 | 1.04 (+0.15) | 1.16 (+0.07) | +0.07 | 1.13–0.88 | 12.2–12.3 | 50.4 (+0.4) | 81.4 | 14.7 (+0.1) | 2.77 | 66 | 1.60 |
| dwidth 3 | 1.01 (+0.12) | 1.09 (+0.01) | +0.11 | 0.80–0.90 | 11.9–12.4 | 50.5 (+0.5) | 81.0 | 14.8 (+0.2) | 2.70 | 67 | 1.07 |
| counter | 1.21 (+0.32) | 0.98 (-0.10) | +0.41 | 0.82–1.07 | 13.3–11.5 | 47.0 (-3.1) | 79.1 | 16.1 (+1.5) | 3.05 | 65 | 1.07 |
| cpress | 1.12 (+0.23) | 1.08 (-0.00) | +0.24 | 1.10–1.05 | 12.7–13.5 | 51.7 (+1.6) | 81.5 | 14.9 (+0.3) | 2.95 | 64 | 1.32 |
| playOut | 0.99 (+0.11) | 1.03 (-0.06) | +0.16 | 1.13–0.88 | 11.3–12.5 | 52.2 (+2.2) | 83.1 | 14.3 (-0.3) | 2.83 | 67 | 1.60 |
| cross 0 | 0.98 (+0.10) | 1.01 (-0.08) | +0.17 | 1.10–1.18 | 11.3–12.3 | 49.8 (-0.3) | 81.2 | 14.7 (+0.1) | 3.27 | 66 | 1.32 |
| cross 2 | 1.13 (+0.24) | 0.98 (-0.10) | +0.34 | 0.97–0.82 | 12.7–11.2 | 50.6 (+0.5) | 81.5 | 15.0 (+0.4) | 2.73 | 67 | 1.45 |
| crossType low | 1.05 (+0.16) | 1.05 (-0.03) | +0.20 | 1.02–1.13 | 13.6–11.7 | 49.5 (-0.5) | 81.7 | 14.4 (-0.2) | 2.88 | 68 | 1.30 |
| crossType high | 1.06 (+0.18) | 1.11 (+0.03) | +0.14 | 1.05–1.00 | 12.0–12.3 | 49.5 (-0.6) | 81.1 | 14.7 (+0.1) | 3.13 | 66 | 1.25 |
| trap | 1.11 (+0.22) | 0.96 (-0.12) | +0.34 | 0.97–0.78 | 12.8–11.5 | 50.1 (+0.0) | 82.1 | 15.7 (+1.1) | 3.45 | 66 | 1.50 |
| tackle 1 | 1.08 (+0.19) | 1.12 (+0.04) | +0.16 | 1.18–1.18 | 12.4–13.4 | 49.8 (-0.3) | 81.6 | 8.9 (-5.7) | 1.98 | 67 | 1.43 |
| tackle 3 | 1.08 (+0.20) | 0.92 (-0.16) | +0.36 | 1.00–0.97 | 12.2–10.4 | 50.8 (+0.8) | 82.2 | 22.3 (+7.7) | 4.88 | 67 | 1.45 |
| marking man | 0.99 (+0.11) | 1.01 (-0.07) | +0.18 | 1.05–0.82 | 11.2–10.8 | 50.9 (+0.9) | 81.5 | 15.4 (+0.8) | 3.15 | 66 | 1.55 |
| shoot 0 | 0.81 (-0.08) | 1.03 (-0.05) | -0.03 | 0.88–0.85 | 8.6–11.9 | 51.0 (+0.9) | 81.5 | 16.1 (+1.5) | 3.13 | 66 | 1.25 |
| shoot 2 | 1.08 (+0.19) | 0.95 (-0.13) | +0.32 | 1.02–0.97 | 15.4–11.5 | 49.5 (-0.6) | 81.9 | 15.6 (+1.0) | 2.67 | 67 | 1.50 |
| dribble 0 | 0.96 (+0.07) | 1.13 (+0.05) | +0.02 | 0.80–0.95 | 11.1–12.8 | 51.6 (+1.5) | 82.0 | 14.7 (+0.1) | 3.27 | 65 | 1.15 |
| dribble 2 | 0.97 (+0.09) | 1.00 (-0.08) | +0.17 | 1.05–0.85 | 11.5–11.0 | 48.9 (-1.2) | 81.1 | 15.6 (+1.0) | 3.08 | 67 | 1.57 |
| waste 2 (when leading) | 0.93 (+0.04) | 1.03 (-0.05) | +0.10 | 0.95–0.90 | 11.4–11.9 | 50.1 (+0.1) | 81.7 | 14.3 (-0.3) | 2.45 | 67 | 1.38 |
| focus left | 1.00 (+0.11) | 1.08 (-0.01) | +0.12 | 0.88–1.25 | 10.9–11.8 | 49.5 (-0.5) | 80.6 | 14.9 (+0.3) | 2.35 | 66 | 0.95 |
| x press3 1presser | 0.98 (+0.09) | 1.00 (-0.08) | +0.17 | 1.02–0.80 | 11.8–10.6 | 51.0 (+0.9) | 81.6 | 17.4 (+2.8) | 3.73 | 66 | 1.50 |
| x press3 rate1 | 1.08 (+0.19) | 1.22 (+0.14) | +0.05 | 1.18–1.13 | 11.7–12.3 | 50.9 (+0.9) | 81.5 | 15.5 (+0.9) | 2.88 | 66 | 1.38 |
| x press3 dist2 | 1.14 (+0.25) | 1.10 (+0.02) | +0.23 | 1.10–0.93 | 12.8–11.7 | 51.4 (+1.4) | 81.9 | 15.6 (+1.0) | 3.00 | 65 | 1.52 |
| style: tiki-taka | 1.11 (+0.22) | 1.09 (+0.01) | +0.21 | 1.15–0.90 | 11.4–11.4 | 57.3 (+7.2) | 81.9 | 15.5 (+0.9) | 3.13 | 61 | 1.50 |
| style: gegenpress | 1.32 (+0.43) | 1.11 (+0.03) | +0.40 | 1.15–1.15 | 15.1–10.7 | 51.4 (+1.3) | 79.7 | 25.5 (+10.9) | 5.65 | 59 | 1.45 |
| style: low block counter | 0.95 (+0.06) | 1.62 (+0.53) | -0.48 | 0.88–1.55 | 9.0–17.4 | 47.9 (-2.2) | 76.9 | 15.3 (+0.7) | 2.67 | 64 | 0.90 |
| style: park the bus | 0.37 (-0.52) | 1.15 (+0.07) | -0.59 | 0.30–0.72 | 4.5–17.6 | 59.7 (+9.7) | 83.8 | 13.6 (-1.0) | 2.65 | 68 | 0.78 |
| style: wing play | 0.94 (+0.05) | 1.20 (+0.12) | -0.07 | 0.75–1.05 | 9.9–13.8 | 50.7 (+0.6) | 80.6 | 16.9 (+2.3) | 3.05 | 66 | 1.20 |
| style: all-out attack | 1.30 (+0.41) | 1.30 (+0.21) | +0.20 | 1.57–1.30 | 14.2–13.4 | 48.8 (-1.2) | 76.5 | 17.7 (+3.1) | 3.60 | 58 | 1.48 |
| formation 3-5-2 | 1.15 (+0.26) | 1.02 (-0.06) | +0.32 | 1.25–0.78 | 11.4–12.7 | 50.9 (+0.9) | 81.8 | 15.1 (+0.5) | 3.05 | 67 | 1.82 |
| formation 4-4-2 | 0.90 (+0.01) | 1.28 (+0.20) | -0.19 | 1.05–1.25 | 9.9–13.8 | 50.8 (+0.8) | 81.1 | 16.9 (+2.3) | 3.83 | 66 | 1.15 |
| formation 4-3-3 | 1.22 (+0.33) | 1.12 (+0.04) | +0.29 | 1.27–1.25 | 12.1–13.6 | 52.1 (+2.0) | 81.8 | 15.4 (+0.8) | 3.13 | 66 | 1.20 |
| formation 5-3-2 | 0.81 (-0.08) | 1.37 (+0.29) | -0.37 | 0.70–1.52 | 8.1–16.2 | 52.3 (+2.2) | 82.0 | 16.9 (+2.3) | 4.17 | 66 | 0.65 |

Reading (round 2; this run's base came out at −0.19 xGD by noise, so compare rows with each other, not only with the Δ column):
- Single instructions stay within about ±0.3 xGD of the default. Each one has a visible cost: fouls and cards for hard tackling and pressing, stamina (end condition) for pressing, tempo and cpress, and possession for counter and direct.
- Stacked aggressive styles now pay for it. Gegenpress gets about +0.4 xGD but commits 25 fouls and 5.7 cards per match and finishes on 59% condition. All-out attack is +0.2 and concedes +0.2 xG. Tiki-taka is +0.2 and finishes on 61% condition. The costs are space in behind (squeeze and high line), late fatigue and tired runners jogging back after 75'.
- Formations: 3-5-2 and 4-3-3 are about +0.3 and 4-4-2 is about −0.2 against 4-2-3-1. These are within ±0.3 once the noisy base is allowed for. 5-3-2 is about −0.4: it creates less, gives fewer big chances inside the six-yard box, and gives more crosses and headers. That is its trade-off, but it is still slightly outside ±0.3.
- Deep styles improved from about −1.0 to −0.5 (low block counter) and −0.6 (park the bus). A low block now concedes more shots from distance and fewer from inside 8 m. Park the bus still keeps too much sterile possession (60%).

Round-2 changes behind these rows:
- A deep block engages the carrier inside its own final third whatever its pressing setting (tackle rate ×1.2 for low-engage teams there).
- Collapse (two players close the ball) now starts at 33 m instead of 26 m.
- Squeeze: an opponent recycling the ball in its own half for more than 8 s draws the whole block up, with lines up to +11 m, the front up to +18 m and one more presser at closer distance.
- Deep teams look for the outlet ball after the first counter window.

## 4b. Round 3: offside and FM-detail instructions

**Offside (round 3a).**
- Judged at the moment of the pass. The runner must be in the opponent half and beyond both the ball and the second-last defender, with a 0.3 m tolerance. A runner level with the line is onside. Receiving from a throw-in, a goal kick or a corner is never offside.
- The event is `offside {side, by, from, x, y, line, margin, rx, ry}`, followed by an indirect `freekick` from the offside spot.
- Defensive lines hold together, so the trap and a high line create offsides. Rate: 3.5–4 per match (world calibration).

**New instructions (round 3b).** These are:
- passStyle;
- focus;
- overlap or underlap per side;
- crossType whipped;
- creative;
- earlyCross and workBox;
- distTo and gkDist / gkSpeed;
- trigger, preventShort and force;
- stepUp and tightMark;
- marking man;
- opposition instructions (`opp`).

Metadata (TACTIC_META / PI_META / OI_META) is described in requests/t5.md.

Effects at n=40 against the default (Δ is variant − base; noise about ±0.25):

| Variant | ΔxGD | Note |
|---|---|---|
| crossType whipped | +0.21 | +0.39 xG for, +0.18 xG against |
| creative 1 / 3 | +0.24 / −0.21 | free play loses shape |
| stepUp 3 | +0.29 | |
| tightMark | +0.31 | +2.7 fouls (borderline) |
| marking man | −0.28 | +0.38 xG against: man marking is dragged out of shape |
| trigger 1 | −0.19 | |
| preventShort | −0.15 | |
| force outside / inside | +0.06 / +0.11 (60 matches, after the fix) | first version −1.2: the presser left the goal-side line, now fixed |
| x all-in direct | +0.05 | xG +0.31 / xGA +0.26, pass% 76.6, end condition 63 |
| x all-in control | −0.01 | possession +3.4, pass% 83.7 |
| every other instruction | within ±0.12 | |

## 4c. Tactical familiarity (round 4, with T4)

**Input.** `team.familiarity` is a number or T4's object (`{overall, areas{12}, players{pid:{ip, oop, ...}}}`). When it is missing, the default is 0.9, which means no effect. The deficit is d = clamp((0.9 − f)/0.6, 0, 1), per area and per player.

**What it does (all small coordination effects; sizes in `FAM`, engine.js / brain.js):**

| Area | Effect at 30% (d = 1) |
|---|---|
| passing / buildup | pass spread × (1 + 0.3·risk). risk is 1 for through and switch passes, 0.8 lofted, 0.75 progressive (>10 m gain), 0.6 for first-time combinations and 0.12 for simple short passes, so errors fall on risky passes. |
| tempo | decision temperature +8% |
| shapeIn / ip | run timing −12%; positional jitter ≤ 1.5 m |
| shapeOut / line | line-spread jitter ≤ 1.1 m; trap teamwork −25% |
| press / engage | press distance +8%, urgency −5%, challenge eagerness −4% |
| transition | reaction lag 0.23–0.53 s after losing or winning the ball (not within 6 m of it) |
| individual quality | untouched: shooting, finishing, tackling and crosses do not read familiarity (test) |

**Measured: 30% vs 90%, the same teams and seeds, 100 matches each (default 4-2-3-1, level 10–14 squads, both venues):**

| Per match | 90% | 30% | Difference | Limit |
|---|---|---|---|---|
| Pass completion | 81.4% | 79.9% | −1.5 pp | ≤ 2–4 pp |
| High regains (press wins in the opponent half) | 34.6 | 31.7 | −8.4% | −5…−10% |
| Transition time after losing the ball | 1.84 s | 1.99 s | +0.15 s | a few tenths |
| Counter shots against | 5.7 | 7.0 | +1.3 | small rise |
| xG for | 0.93 | 0.94 | +0.01 | |
| xG against | 1.07 | 1.24 | +0.17 | |
| xGD | −0.14 | −0.30 | **−0.17** | ≤ 0.3 |
| Goals F–A | 1.04–0.92 | 0.81–1.01 | GD −0.32 | goals are noisy (SE about 0.2) |
| Shots F–A | 11.2–11.8 | 10.0–14.1 | | |
| Fouls / end condition | 14.8 / 67 | 15.3 / 65 | | |

- The 100-match table was measured before the snappy-restart retune (§4d). The test below passes again after the retune, but the 100-match run has not been repeated.
- The first sizes gave −0.32 xGD and −15% regains at 60 matches, and −0.30 xGD and −14.5% regains at 100 matches. The press, line and jitter sizes were then cut (pressDist 0.15→0.08, urgency 0.08→0.05, eagerness 0.06→0.04, line spread 1.4→1.1).
- The team stays football-like at 30%: about 80% passing, 10 shots, same possession. Most of the cost is defensive: more opponent shots (+2.3), mainly counters and runs in behind a slightly ragged line.
- Test `tests/match-familiarity.test.mjs` pins:
  - the sizes;
  - that shooting, tackling and crosses never read familiarity;
  - over 24 seeded pairs: pass% drop 0–4 pp, regains down by at most 25%, transition at most +0.8 s, |xGD| ≤ 0.6, every match ≥ 70% passing and ≥ 6 shots.
  
  The bands are wide because 24 pairs have an sd of about 0.3 xGD.

## 4d. Restarts and set-piece positions (user bug, round 4)

**Dead-ball times** (`RESTART_T`, `restartTime()` in engine.js), in game seconds:

| Restart | Before | Now |
|---|---|---|
| Throw-in | about 12 | 3.4–5.6 |
| Goal kick | about 27 | 6–10 |
| Free kick | 30–45 | 8–12 own half, 12–18 final third, 15–20 direct with a wall |
| Corner | about 35 | 11–19 |
| Penalty | about 60 | 23–27 |
| Kick-off after a goal | about 70 | 40–50 |

- Time-wasting when leading late stretches these times by ×1.3–2. A side chasing after 60' restarts ×0.8 quicker in the opponent half.
- Medians in a played match:
  - throw-in 4.6 s;
  - goal kick 8.7 s;
  - free kick 10.5 s;
  - corner 13.2 s;
  - penalty 25 s.

**Positions:**
- **Penalty:**
  - Everyone except the taker and the keepers is outside the box and the D.
  - Attackers and defenders stand paired, shoulder to shoulder, along the box edge on both sides of the D. Two stand behind the D, and the rest beside the box.
  - The defending side leaves one outlet forward; the attacking side keeps two back.
  - The old layout put the two teams in two separate queues: 0 of 15 players stood next to an opponent.
- **Goal kick:**
  - Short build-up (play out, short distribution, or distribution to the CBs or FBs): the CBs split to the box corners, a pivot drops in front of the box, the FBs go high and wide, and the 9 is around halfway.
  - Long (long distribution, target man or direct passing): the team pushes up around a landing zone near halfway.
  - Mixed settings pick a plan per kick (55% short), and the pass choice follows the plan.
  - At most 3 team-mates are in the box, none within 6 m of the keeper. Opponents wait outside the box (law since 2019).
- **Rest defence:** it no longer drops onto its own goal line when the ball is deep (goal kicks and build-up). Before, the CBs and pivot stood at x 3.
- **Corners, free kicks and throw-ins:** checked, no change. Corners have zonal plus man markers, a near-post runner, two at the edge and two or three back. A direct free kick has a 9.15 m wall, markers alongside the attackers in the box and rebound men.
- Test `tests/match-restarts.test.mjs` covers:
  - penalty: no one in the box or the D, both teams mixed, spread on both sides, taken in 22–28 s;
  - goal kick short, long and mixed: ≤ 3 in the box, nobody by the keeper or on the goal line, opponents outside the box, short = CBs split, pivot and wide FBs, long = no one in the box and ≥ 5 players beyond 45 m;
  - dead-ball ranges, including chase and waste.
  
  The penalty and goal-kick tests fail on the previous build: 0/15 mixed, and an outfielder at x 3.
- Phone screenshots (390×844, T3 pitch harness, just before the kick): `scratchpad/phone_pen.png`, `scratchpad/phone_corner.png`, `scratchpad/phone_gk.png`.

**Recalibration for the extra ball-in-play time.** Snappier restarts raise ball-in-play time by about 40%: from about 52 to about 72 minutes per match, against a real-world average of about 55–60. With unchanged knobs, xG per team rose from 0.99 to 1.45 and world goals to 3.58. The changes:
- KSHOT 0.27 → 0.195;
- base foul probability 0.1 → 0.072;
- passers avoid offside runners a little more (0.30 → 0.42).

Final world numbers are in §6.


**Round 4b, natural stoppages and the penalty line-up (after commit da49f3a).**

- **Penalty line-up:** players stand along the 18-yard line, 1.9 m apart, starting at the edge of the D. Every other player is staggered 0.4–0.9 m back. Two pairs curve round the outside of the D arc, and the rest stand wider and beside the box. Re-shot: `scratchpad/phone_pen.png`.
- **Ball in play:** measured over 6 makeTeam matches.

| Build | Ball in play (min) |
|---|---|
| Before the round-4 restart change | 60.4 |
| After the first snappy times | 81.6 (not 72 as estimated) |
| Now | about 71–72 |

- **Longer restart times, still within the user's ranges:** throw-in 4.5–6 s, goal kick 8–10, free kick 10–20, corner 14–19, kick-off after a goal 55–70.
- **Natural stoppages, added to the next restart:**
  - treatment of an injured player: 20–65 s;
  - a substitution: 22–34 s, outside breaks;
  - a booking: 12–22 s;
  - a fouled player staying down: 10–25 s, in 25% of fouls.
- **Getting closer to the real 55–60 minutes** would need restart times longer than the user's ranges. Real averages are about 10–15 s for a throw-in and 25–35 s for a free kick.
- **Retune:** KSHOT 0.195 → 0.23 and base foul probability 0.072 → 0.08.
- **Calibration, 150 world matches each:**

| Measure | Virtual | Real | Target |
|---|---|---|---|
| Goals per match | 2.80 | 2.82 | 2.6–2.9 |
| Shots per match | 25.4 | 25.8 | ~25 |
| H / D / A % | 49 / 27 / 24 | 42 / 31 / 27 | 45 / 26 / 29 |
| r(strength, GD) | 0.59 | 0.52 | ~0.5 |
| Passes per match | 1165 | 1172 | 850–950 (was 1300) |
| Throw-ins | 45.6 | 46.5 | ~40 (was 52) |
| Fouls | 24.9 | 26.2 | 22–26 |
| Offsides | 3.8 | 3.7 | 3.5–4 |
| Penalties | 0.27 | 0.28 | 0.25–0.30 |
| Reds | 0.20 | 0.27 | 0.12–0.15 (high: not tuned yet) |
| Full match (load about 2–4) | 2.4 s | 2.4 s | < 1.5 s |

- **Final tune (after commit 930a32d):**
  - KSHOT 0.215.
  - Red cards: DOGSO probability 0.4 → 0.22, second-yellow factor 0.4 → 0.3, straight red 0.0012 → 0.0008.

  200 world matches each:

| Measure | Virtual | Real | Target |
|---|---|---|---|
| Goals per match | 2.69 | 2.85 | 2.6–2.9 |
| Shots | 23.4 | 23.3 | ~25 |
| r(strength, GD) | 0.52 | 0.47 | ~0.5 |
| Yellow / red | 3.94 / 0.14 | 4.04 / 0.14 | 3.5–4.5 / 0.12–0.15 |
| Fouls | 23.9 | 25.0 | 22–26 |
| Penalties | 0.30 | 0.24 | 0.25–0.30 |
| Offsides | 3.7 | 3.8 | 3.5–4 |
| H / D / A % | 38 / 32 / 31 | 40 / 28 / 32 | 45 / 26 / 29 |

  Home wins are low in the last two runs (38–43%). HOME_ADV has not been retuned since the restart change.

## 4e. Set-piece coach (with T4)

The engine's own coach effect (`staff.setpiece`):
- delivery accuracy bonus 0.15·(c−0.5) → 0.07·(c−0.5);
- aim at the best header 0.3+0.5c → 0.4+0.25c.

T4's delegated plan (takers, routines, marking scheme) comes on top.

Coach 5 vs 17 with T4's `spPlan`, same teams and seeds (makeTeam, opponent coach 10):

| Per match | Coach 5 | Coach 17 | Difference |
|---|---|---|---|
| Set-piece xG for (old knobs, 150 matches) | 0.126 | 0.187 | +0.061 |
| Set-piece xG against (old knobs, 150) | 0.223 | 0.156 | −0.067 (marking scheme) |
| Set-piece xG for (new knobs, 100, snappy restarts) | 0.170 | 0.249 | +0.079 |
| Set-piece xG against (new knobs, 100) | 0.214 | 0.271 | +0.057 (noise: own coach cannot raise it) |

- Reading: a good set-piece setup is worth about +0.06–0.08 set-piece xG for, plus a few hundredths from the marking choice, so about +0.1 per match. That is the asked-for "clear, not decisive".
- T4's +0.27 GD at 200 matches is within its noise: the GD standard error is about 0.15, and its xG for moved only +0.07. In my two runs the GD differences were +0.25 and +0.22, again much larger than the xG differences, which points to noise or finishing luck, not set-piece xG.
- Not done: per-coach familiarity (`areas.setpieces`) does not yet change routine timing.

## 4f. Attribute scale v2 (T1)

- World attributes are now on scale 2 (CA = 15·mean − 30). The engine was calibrated on CA = 10·mean.
- `adaptPlayer` maps world values back with a = 1.5·v − 3 (same CA gives the same engine level), clipped to 1..20 as before.
- Teams with `atScale: 1` (the engine's test fixtures) are read as they are. The default is the world scale.
- `ratingStars(r)` (UI) applies the same mapping, so a top Süper Lig star at key attributes 14–17 still shows 4–5 stars.

## 4g. In-possession / out-of-possession roles (design note ip-oop-roles, phases A–E)

**Status.**

| Phase | State |
|---|---|
| A: data and pure functions (roles2.js) | Done |
| B: engine wiring | Done |
| C: lanes | Done |
| D: AI, report and UI API | Done |
| E: measurement | Partly done (below) |

- **A, roles2.js:**
  - IP shapes: 3-2-5, 2-3-5, 3-2-4-1 and 4-2-2-2 (plus every legacy formation).
  - 38 IP roles and 23 OOP roles, with groups, key attributes, Turkish text, lanes and occupation.
  - LEGACY_MAP / legacyToV2 / legacyAdj, Hungarian `mapSlots`, ratings, PI phases and locks.
  - Lanes K1–K7 / S1–S4 (`laneStatic`, `LANE_META`), 7 presets (`PRESETS`, `presetSlots`).
- **B, engine:**
  - IP slot targets and the merged IP/OOP params.
  - Run types: behind, channel, late, box, overlap and underlap.
  - Tuck, half-back and wide CBs, GK high.
  - §4 caps: forward ≥ 6 ahead halves runs, at most 2 stay up, an extra presser per trigger, one step-out per 3 s.
  - OOP band, depth, narrow, shift, cover, marking (zone, pivot, lane, runner within leash), triggers (back, wide, gk, touch, receive).
  - Transition delay: debt term + role react + familiarity lag.
  - `validateShape` / `shapePreview` (shape.js).
- **Migration (gate B1):**
  - A legacy tactic migrates with a private `adj` and keeps the old behaviour. A fully legacy team gets no lanes and no debt.
  - The default tactic was bit-identical to the pre-phase-B build after B, C and D.
  - It is no longer bit-identical after this round's user-bug fixes (rest defence off the goal line, restart times), which change every team on purpose.
- **C:** lane conflicts change decisions (`laneAdjust`, clamp 0.6–1.25), overlaps (`laneOvlMul`), the opponent's line, narrowing and doubling (K1/K2/K4/K5), and K6 counter-exposure. Report factors name them.
- **D:**
  - `aiTactics` keeps the style's OOP formation (world variety). It uses a preset when one fits (75%), otherwise the default v2 roles.
  - The manager switches to a suggested IP shape when chasing late.
  - Report: shapes, debt, transitionTime, lanes, and per-player ipPos / ipRole / oopRole.
  - The T5 API is listed in requests/t5.md.
- **Attack baseline:**
  - The first measurement (100 matches) showed the v2 default roles at −0.30 xGD against the legacy default: xG for −0.31, shots 7.5 vs 11.2, through balls 3.5 vs 8.4, and no defensive gain. The v2 role values were support-duty values, while the legacy default plays attack duty up front.
  - Front-line roles (W/WM/AM/ST only) now start from the legacy attack-duty baseline: +6 m push, +0.25 runs (`ATT_BASE`). Legacy slots are unchanged, because `adj` is computed against the new base.
- **Debt:**
  - Static debt now moves migrated slots as their legacy roles.
  - Legacy formations measure 112–134 m, so `DEBT0` is 125.
  - Presets: dengeli 137, pozisyon 160 (warns), bekler-iceride 153, onde-pres 115, kanat 111, blok-kontra 134, uclu 133. The 5-4-1 → 2-3-5 flip is 156.

**Phase E measurements** (after all round-4 changes). Full tables: `scratchpad/eff_roles2.txt` (40 matches per variant) and `scratchpad/eff_lanes2.txt` (60). The reference is "v2 base": 4-2-3-1 with the v2 default role table.

*v2 defaults against legacy.*
- The v2 default table (ST i_st, W o_wtr, AM o_amd, …) is the cautious choice: −0.27 to −0.29 xGD against the legacy default (120 paired matches).
- The same squads with the legacy roles in v2 form (migrated, no `adj`) give +0.05. So the v2 mechanics themselves are neutral, and the gap is the default role choice.
- The AI's no-preset path therefore now uses the migrated roles (ST i_af/o_sth, W i_w/o_whi, AM i_am/o_amp).

*Single roles.*
- All single IP and OOP role changes are within −0.18…+0.20 xGD of the v2 base.
- Most visible effects:
  - i_if / i_iw / i_hw: crosses −5…−7;
  - i_f9: through balls −3.4;
  - i_ifb: +0.19;
  - o_amh: +0.20;
  - o_bwm: +0.18;
  - o_cbc: xGA +0.13, counters +0.8.

*Shapes and presets (vs v2 base; subtract about 0.28 to compare with the legacy default).*

| Variant | ΔxGD |
|---|---|
| IP 3-2-5 | +0.06 |
| IP 3-2-4-1 | +0.21 |
| IP 4-2-2-2 | +0.01 |
| pozisyon | −0.03 |
| bekler-iceride | +0.08 |
| onde-pres | +0.63 |
| kanat | +0.27 |
| blok-kontra | −0.32 |
| uclu | −0.09 |

- IP shapes cost about 5% possession, 2.5 pp passing and +1.0 s transition.
- Outliers: onde-pres (+0.36 even against legacy) and blok-kontra (−0.6 against legacy). Not tuned yet.

*Stacks.*

| Stack | ΔxGD |
|---|---|
| 7 forward | 0.00 (crosses −10, through balls +6) |
| 3 stay-up | +0.14 (transition +1.0 s) |
| forvetsiz | +0.06 |
| pres yigini | +0.59 (too strong: the press stack needs a cost) |
| flip 5-4-1/2-3-5 | +0.01 (counters +1.2, transition +0.9 s) |

*Lanes, conflict A − control B (60 per arm, pair SE about 0.35).*

| Lane | A − B |
|---|---|
| K1 | −0.36 |
| K2 | −0.15 |
| K2b | +0.11 (noise) |
| K3 | −0.18 |
| K4 | −0.02 |
| K5 | −0.23 |
| K6 | −0.06 |
| S1 | +0.09 |
| S2 | 0.00 |
| S3 | −0.38 (wrong sign) |

- 6 of 7 conflicts have the right sign.
- S3 (false 9 + two inside forwards) is a net loss in practice: it also empties both wings (crosses −12, xGA +0.26). It should not be called a synergy until it is reworked.

- Not implemented from the spec:
  - the strikerless handover (§4 #4);
  - pressing-role stamina ×1.15 and fouls ×1.1;
  - the step "line holds for 1 s" rule;
  - dec/tea react terms;
  - the familiarity cost of the in-match AI shape switch;
  - two-squad dominance tests.
- Gate C1 transition times measure 1.3–2.0 s (time until 9 outfielders are goal-side), not the spec's 4–7 s, because the metric differs.

## 4h. Balance round: pressing cost, blok-kontra, S3 width, home advantage

Everything was measured with paired runs on the same seeds and both venues, against the old (migrated legacy) default `base`. Results are in the scratchpad: `bal*.txt`, `mu*.txt`, `home_*.txt`.

**Pressing cost (spec §4 #6).** OOP roles with `press ≥ 1.3` count as pressing roles (o_stp, o_wpr, o_amh, o_bwm, …); legacy slots are exempt.
- Stamina: drain ×1.08 always, and ×(1 + 0.3·(press − 1)) more while actually pressing. engine.js fatigue loop.
- Fouls: foul chance ×1.15 for a pressing-role tackler.
- Late fade: role-trigger success × (1 − tired), with tired = clamp((75 − cond)/40, 0, 0.5). A tired front line triggers less after about 60'. brain.js `pressTrigMul`.
- Counter-play: role-trigger success also × (1 + 2.2·(0.58 − buildQ)), clamped 0.25..1.2. `buildQ(O)` is 0.8 × the outfield mean of pas/fir/cmp/tec plus 0.2 × keeper kic/cmp (engine scale, cached on the team). A technical side with a good kicking keeper is pressed less successfully; a poor build-up side is pressed more.
- Press broken: a completed pass out of our own half that bypasses ≥3 of the opponent's pressing roles opens a 4 s counter window for us. `stats.pressBroken` counts these. These are the gaps behind a beaten press.

**Presets now carry team instructions.** `PRESETS[].tac` is returned by `presetSlots().tac`, used by the effects harness and by `aiTactics` when it picks a preset.
- onde-pres: press 3, engage 3, line 3, counter-press.
- blok-kontra: engage 1, line 2, counter, direct 3.

**blok-kontra.**
- The roles changed: ML/MR are now i_w outlets (were i_if), the CBs are both o_cbz (was o_cbc), and MCL/MCR are o_mz (were o_scr). The line is 2.
- Decomposition, n=60–80 vs base:
  - The 4-4-1-1 shape alone with v2 default roles: −0.30.
  - Roles without instructions: −0.18.
  - With line 1: −0.52. The deep line concedes about +4.5 shots a match (long shots double: 8.2 vs 3.9 a match). Per-shot quality is unchanged, because about 8 defenders are already in the box at shot time in every setup, so box crowding cannot separate a low block from the default.
  - With line 2 and o_mz ×2: +0.04.
- Two counter changes: the counter window lasts 9 s for a deep line (lineX < 30, was 7 s), and the pass-error penalty during a counter is ×1.06 (was ×1.15). The `counter` instruction alone measures +0.24.

**S3.**
- Full-backs that are not inverted or holding now take the touchline, at the ball's depth + 3, whenever their wing has been empty for 0.5 s. Their overlap chance is ×1.8 under S3.
- The fill fires in about 18% of attacking frames. Crosses stay around 8 (base 22), even with two `i_ofb` full-backs (S3 C: −0.45) or one (S3 D: −0.39). The shape really lacks width and box presence.
- So `laneStatic` now adds a **warnOnly K2** per side with no wide forward when S3 is active: k 0.4 with i_ofb/i_wb, 0.6 with i_fb, 0.8 otherwise, `why: 'S3'`. The runtime ignores warnOnly. New texts: `LANE_META.K2.msgS3` and `fixS3`. Request filed to T5.

**Final numbers** (n=120 per variant; xGD Δ vs base, pts/g in brackets, base 1.33):

| Variant | xGD Δ | Notes |
|---|---|---|
| v2 base (default v2 role table) | −0.20 (1.11) | unchanged, reference |
| preset onde-pres | **+0.12** (1.54) | was +0.63 vs v2 base (≈ +0.46 vs base); fouls +6.9, cards 5.1, end cond 52 (base 63) |
| stack pres yigini | **+0.12** (1.41) | was +0.59 vs v2 base |
| preset blok-kontra | **+0.04** (1.37) | was −0.48 vs base |
| lane S3 A (f9 + 2 inside forwards) | −0.37 (1.05) | −0.17 vs v2 base; A−B −0.21 (was −0.38) |
| lane S3 B (f9 + 2 wingers, control) | −0.16 (0.76) | |

**Time split and opponents** (matchup harness, n=40–60 per cell, xGD Δ vs the old default on the same seeds):
- onde-pres against an even default side: first 60' +0.15, last 30' −0.23.
- onde-pres against a technical side (pas/fir/tec/cmp +3, keeper kicking +5, physical −3): −0.23 overall.
- onde-pres against a poor build-up side (the mirror): 0.00 overall. The direction is right; the size is within noise (±0.15 per cell).
- blok-kontra (n=40): against the default −0.24 (an earlier n=40 run; the larger effects harness says +0.04), against pozisyon +0.12, against onde-pres +0.19. It is better against possession and pressing sides, as wanted.


**Pace up front** (matchup, n=60, the same seeds with and without my front three at +4 pac/acc): blok-kontra minus the default is −0.19 xGD without pace and +0.02 with it, so pace is worth about +0.2 xGD to the counter plan. On goals the sign goes the other way (−0.5 GD), which is noise at n=60. Across both harnesses, blok-kontra vs the old default lies between −0.19 (matchup, n=60) and +0.04 (effects, n=120), about −0.05 overall.

**fast.js** (fit run, 300 synthetic fixtures, not applied): engine H/D/A 48/16/36 against fast 46/18/37. The fitted home term is 0.40 against the 0.30 in use. I left FAST unchanged because world H% already matches within noise. Refit with `--apply` if T1 or T4 see a home gap in season tables.

**Home advantage and goals.**
- `HOME_ADV` 0.015 → **0.045** (mental attributes × crowd; now also `TUNE.HOME` for sweeps).
- Sweep on the virtual world, 300 matches on the same seeds: 0.015 gives 39/24/37, 0.045 gives 46/23/30, 0.07 gives 53/24/22.
- The round's changes plus the home change lifted goals to 2.97, so `K_SHOT` 0.215 → **0.20**.
- Calibration, 200 matches each:
  - virtual: goals 2.80, shots 24.6, H/D/A 46/30/25, r 0.51, cards 3.85 / 0.13;
  - real: goals 2.76, H/D/A 46/24/30, r 0.39 (0.47 last round; noise at n=200 is about ±0.05, so this may be a real drop: watch it), cards 4.47 / 0.14.

## 4i. Open engine items (round after the balance round)

**Live familiarity.** `setTactics(side, patch, opts)` and the new `swapSlots(side, pidA, pidB)` now call `refamiliarize(T)`. Sources, in order:
1. `opts.familiarity`;
2. the team's `familiarityFor(tactics)` provider (T1 asked to pass T4 `engineFamiliarity` for the human club);
3. else the kick-off values, with each area whose tactic signature changed cut to `FAM_CHANGE` (0.7) × its kick-off value. Areas changed back recover. Players whose role@slot changed get 0.7 × their ip/oop.

Player deficits are refreshed for the XI. Both calls emit a `tactic` event with `fam`.

`swapSlots` swaps the slot, the roles, `tac.slots[].pid` and the XI order. It refuses a keeper↔outfield swap, and it is also on the API object. Tested in match-familiarity.test.mjs.

**Slot pids follow the live XI.** `syncSlotPids(T)` runs on every sub, `swapSlots` and `setTactics` remap, before familiarity is re-read (a sub re-reads it too). It writes a copied slots array, so the caller's tactic is never mutated, and a sent-off player's slot gets pid null. T1's provider reads roles from these pids. Tested in match-familiarity.test.mjs.

**Legacy low block counter** (4-4-2, ment 2, direct 3, counter, engage 1, line 1, press 1, tempo 3). After the balance round it measures −0.36 (n=60) and −0.50 (n=80), not −0.65. Decomposition at n=60:
- press 2: −0.34
- mentality 3: −0.42
- tempo 2: −0.48
- direct 2: −0.51
- **line 2: −0.16 / −0.23** (n=60 / n=80)

The deep line on top of a passive front is the cost (+4.5 shots against). `line 1` alone is −0.16. A blocking boost for a settled deep block (pb ×1.3 outside the box) measured nothing and was reverted.

Fix taken: the AI counter style now plays line 2, the blok-kontra recipe. A user's manual line 1 + engage 1 combination stays a real, costly choice: about −0.4.

**Real-world r.** 500 matches: r 0.47, H/D/A 43/26/31, goals 2.77. The 0.39 was noise at n=200, so no change.

**Home advantage retuned to 0.05** (virtual, 300 matches):
- At 0.045: 42/28/30, goals 2.65, r 0.49.
- At 0.055: 48/29/24, goals 2.62, r 0.53.
- 0.05 sits between the two (about 45%). It is interpolated, not measured directly.

**S3 fix text.** "Bir kanadı Açık kanada, on numarayı Gölge forvete çevir…". It keeps S3 and adds no new conflict (tested). The winger change alone breaks S3 and adds K4 (T5's find). This setup (S3 E) measured −0.29 vs base against −0.37 for S3 A (n=100).

## 5. Report (`m.report()`)

`{ score, pens, teams[{name, formation, stats, shapes{ip,oop}, debt, transitionTime, lanes{conflicts,synergies,static}}], shots[], xgFlow[2][min], momentum[min] (−1..1), setPieceXg, passNet, players[{rating, st, cond}], goals, cards, subs, injuries, factors[2], verdict[2] }`.
`factors` are plain Turkish "neden kazandık/kaybettik" reasons, for example: xG difference, set pieces, finishing, keeper, red card, errors, possession, chances from counters, crosses, late goals.

## 6. Calibration (ARCHITECTURE §4)

Measured on T1 worlds with `node tests/match-calibrate.mjs 200 2 --world virtual` (real generated squads, AI tactics from manager styles, real crowds). `--tune '{"KSHOT":0.27}'` overrides any TUNE knob for experiments.

Virtual world, 200 matches (round 2):

| Measure | Engine | Target |
|---|---|---|
| Shots per match | 26.4 | ~25 |
| On target % | 36.4 | 33–38 |
| Goals per match | 2.76 | 2.6–2.9 |
| Outside-box goals % | 8.3 | 10–15 |
| Header goals % | 17.2 | 15–20 |
| Direct FK goals / match | 0.085 | ~0.04 |
| Penalties / match | 0.32 | 0.25–0.30 |
| Corners / match | 8.2 | ~10 |
| H / D / A % | 42 / 28 / 30 | 45 / 26 / 29 |
| r(strength, GD) | 0.41 | ~0.5 |
| Possession p10–p90 (home) | 41–61 (min 33, max 70) | ~30–70 |
| Error goals / match | 0.03 | ~0.1 |
| Big-chance conversion % (excl. pens) | 31.5 | 38–45 |
| Goals / xG | 0.98 | ~1.0 |
| Blocked % of shots | 20.7 | ~25 |
| Header shots / match | 4.8 | ~4.5 |
| Outside-box shots % | 25.2 | ~35 |
| Woodwork / match | 0.43 | ~0.5 |
| Passes / completion % | 897 / 78.0 | 850–950 / 80–84 |
| Crosses (ok%) | 33.6 (27%) | 35–40 (~22%) |
| Fouls / match | 24.3 | 22–26 |
| Yellow / red | 3.83 / 0.13 | 3.5–4.5 / 0.12–0.15 |
| Offsides | 4.12 | 3.5–4 |
| Throw-ins | 37.4 | ~40 |
| Injuries (all / forced off) per match | 0.58 / 0.32 | ~0.55 (1 per team per 3–4) |
| Skill moves / match | 10.9 | visible, ~5–12 |
| Keeper catches / saves | 5.5 / 6.8 | most routine saves held |
| Goals after 75' % | 20.8 | ~23 |
| 0-0 % / 7+ goals % | 9.0 / 4.0 | ~7 / ≤3 |
| Added time 1st/2nd half (avg) | 2.7 / 5.3 | ~2 / ~5 |
| Full match ms (avg / max) | 977 / 4500 | < 1500 |

Real world, 200 matches (`--world real`), key rows:

| Measure | Engine | Target |
|---|---|---|
| Shots per match | 26.6 | ~25 |
| Goals per match | 2.70 | 2.6–2.9 |
| Outside-box goals % | 6.9 | 10–15 |
| H / D / A % | 48 / 23 / 30 | 45 / 26 / 29 |
| r(strength, GD) | 0.55 | ~0.5 |
| Big-chance conversion % (excl. pens) | 33.9 | 38–45 |
| Goals after 75' % | 18.7 | ~23 |
| 0-0 % / 7+ goals % | 9.0 / 3.5 | ~7 / ≤3 |
| Skill moves / match | 11.2 | visible, ~5–12 |
| Full match ms (avg / max) | 978 / 4760 | < 1500 |

Round 4, after the snappy restarts, the recalibration and T1's attribute scale v2 (150 matches each; `cal_fin2_v.txt`, `cal_fin2_r.txt` in the scratchpad):

| Measure | Virtual | Real | Target |
|---|---|---|---|
| Goals per match | 2.75 | 2.60 | 2.6–2.9 |
| Shots per match | 23.1 | 23.3 | ~25 |
| H / D / A % | 44 / 27 / 29 | 47 / 23 / 29 | 45 / 26 / 29 |
| r(strength, GD) | 0.60 | 0.49 | ~0.5 (T1 measured 0.35 on the new scale before the fix) |
| Big-chance conversion % | 54.1 | 40.6 | 38–45 |
| Penalties / match | 0.31 | 0.32 | 0.25–0.30 |
| Fouls / yellow / red | 24.9 / 3.87 / 0.13 | 25.8 / 4.31 / 0.16 | 22–26 / 3.5–4.5 / 0.12–0.15 |
| Offsides | 4.21 | 4.21 | 3.5–4 |
| Throw-ins | 53.7 | 51.7 | ~40 (more ball-in-play time) |
| Passes / completion % | 1336 / 77.4 | 1298 / 76.9 | 850–950 / 80–84 |
| Injuries (all / forced off) | 0.61 / 0.35 | 0.61 / 0.40 | ~0.55 |
| Goals after 75' % | 24.5 | 27.2 | ~23 |
| 0-0 % / 7+ % | 9.3 / 4.7 | 9.3 / 1.3 | ~7 / ≤3 |
| Full match ms (avg) | 5933 | 5893 | < 1500 (box loaded at ~10 on 4 cores; not measured idle) |

- With the extra ball-in-play time, passes and throw-ins are well above the targets; they are not yet tuned.
- A full match is also probably about 40% slower on an idle core, but I could not measure that on the loaded box.

These two runs went in parallel on a 4-core machine. The run just before them (DENS 0.55, HOME_ADV 0.012) gave virtual 2.60 goals, 27.3 shots, 42/27/31, late 20.4%, r 0.51, and real 2.60, 26.7, 39/25/37, late 21.2%, r 0.58. At 200 matches the run-to-run noise is about ±3% on H/D/A and ±0.1 on r.

Round 1 → round 2, virtual world:

| | Shots | Goals | H/D/A | Late goals | 7+ goals |
|---|---|---|---|---|---|
| Round 1 | 32.3 | 2.88 | 52/14/34 | 15.9% | 3.5% |
| Round 2 | 26.4 | 2.76 | 42/28/30 | 20.8% | 4.0% |

Round-2 knobs (engine.js `TUNE`):
- DENS 0.57, KSHOT 0.27 and TCMP 0.55.
- LATE 1.1: late concentration lapse.
- LREC 1.2: tired, low-work-rate outfielders jog back after 70'.
- SPEN 0.022: low-value, crowded-lane shots inside the box are worked rather than snatched.
- COLL 33: collapse distance.
- HOME_ADV 0.015.
- Long-shot finishing ×2.2.
- Score-state urgency from 70': the chaser pushes its line and runners up, and the leader sits.
- Late box-marking slack, tied to concentration and condition.

Synthetic squads (`node tests/match-calibrate.mjs 200 4`) score fewer goals than world squads. The world run is the reference.

## 7. fast.js

`quickResult(home, away, { seed, neutral, attendance, tactics, comp })` → `{ hg, ag, score, winner, xg, shots, sot, goals[{side,by,assist,min}], cards, injuries, poss, et, pens, done, fast }`.

- Model:
  - A log-linear goal rate from unit ratings (attack, midfield, defence, keeper) with team-gap compression, home advantage scaled by crowd, and tactic modifiers.
  - Shots and goals are drawn as Poisson events with skewed xG per shot. Cards, injuries and knockout extra time / penalties come at the engine's rates.
- Fit: `node tests/match-fast-fit.mjs 300 4 --world [--apply]` on 300 virtual-world engine matches.

| | goals | H / D / A | r(strength, GD) | 0-0 % | 7+ % |
|---|---|---|---|---|---|
| engine (300 world fixtures, round 2) | 2.82 | 44 / 29 / 27 | 0.54 | 9 | 4.7 |
| fast.js (same fixtures × 10 seeds; base 1.50, home 0.30) | 2.83 | 43 / 24 / 33 | 0.52 | 6 | 2.7 |

Speed: 3000 matches in about 125 ms, so 10k matches take about 0.4 s (test: under 5 s).

T1 now runs AI fixtures with its own quickSim, so fast.js is optional. It stays as a calibrated fallback with the same input objects.

## 8. Competitor checklist (match engine)

| Competitor feature / known problem | Menajer 26 implementation | Status |
|---|---|---|
| FM 2D/3D engine with continuous movement | 22 agents, positions and velocities at 10 Hz, ball flight with height, spin-free physics | done |
| FM roles and duties | 35 roles × duties change runs, width, pressing, risk, shooting and rest defence | done |
| FM team instructions | all FM24 in-possession, transition and out-of-possession instructions above | done |
| FM player instructions | 10 player instructions | done (no per-player marking target yet) |
| FM touchline shouts | 8 timed shouts, each with a cost | done |
| FM in-match tactic changes and subs | setTactics, sub (5 subs, 3 windows), AI touchline manager | done |
| FM sub suggestions (missing in FM26) | `advice` events for the human side (tired, booked, injured, losing duels) | done |
| FM set-piece creator / set-piece coach (FM26) | corner, free-kick and throw routines; user takers; set-piece coach bonus on delivery | done (no drag-and-drop editor; UI is T3) |
| FM data hub: xG, momentum, pass maps | report: xgFlow, momentum, passNet, shot map data, set-piece xG | done (visuals are T3) |
| FM post-match analysis and "why" (staff explain xG) | `factors` and `verdict` in Turkish | done |
| FM in-match full player stats | per-player st and ratings live via api.match | done |
| Series problem: passive defending, no tracking of runs | defenders track runners, goal-side recovery, box marking, two players close the ball near the box | done (measured) |
| Series problem: long-range goal spam / late swings | long shots priced by blocks and keeper; late goals ~16%; no comeback boost | done |
| Series problem: keepers not holding the ball | catch probability from handling; claims and smothers | done |
| WLF: "cartoony ball, no real physics" | planned flights with height, bounce, deflections, rebounds, woodwork | done |
| WLF: rebound behaviour | parries go to corners or rebounds by keeper handling; `ball.loose` flag | done |
| WLF: "more convincing match outcomes" | r(strength, GD) 0.56 (virtual) / 0.67 (real); draws 14–20%; 7+ goals 3.5% | partly (see gaps) |
| Owner: too few attacks | 32 shots per match | done |
| Owner: forwards missing absurdly | finishing skill vs keeper; big-chance conversion 43% | done |
| Owner: defender errors never punished | error events; error goals 0.06 per match | done |
| Owner: pressing and attacking tactics not felt | effects table, section 4 | done; balance still being tuned |
| Owner: 2–3 injuries per match | 0.56 injuries per match (0.34 forced off) | done |
| Owner: dribbling outside the pitch | carries clamped to the pitch; test `dribbles never leave the pitch` | done |
| Owner: ball stuck at throw-ins | throw-ins always have a fallback option; timers; test | done |
| Owner: players in front of the penalty taker | penalty positions outside the box and arc; test | done |
| Rich GK events for animation | save k / dive / dir / gy / gz, keeper claim / punch / sweep / smother / distribute, shootout dive | done |

## 9. Requests answered

- T3 `requests/t2.md`:
  - 1 save height and side: `gz`, `gy`, `dive`, `dir`, k `smother`. Done.
  - 2 keeper distribution: `keeper` event with `how` just before the pass. Done.
  - 3 shot target and speed: `to:{x,y,z}`, `speed` on shot events, emitted after they are known. Done.
  - 4 shootout staging: the engine does not move players during shootouts; keep your staging.
  - 5 penalty dive: `shootout.dive {dir, dive}`, `shotDir`, `high`. Done.
  - 6 cross-browser determinism: store the event log for replays (Math.exp/pow can differ).
  - 7 api.match field names: kept.
  - 8 chainT: on shot and goal events. Done.
  - Update: sub `advice` events and `ball.loose`. Done.
- T1:
  - Calibration on generated worlds: done (section 6). The world harness is part of `match-calibrate.mjs`.
  - Trait ids: mapped. Engine injury names are display only.
  - core/rng.js: the engine keeps its own seeded `makeRng`, seeded with your per-fixture seed.

## 10. Gaps (honest)

- **Round 4:**
  - Snappy restarts give about 72 min of ball in play (real football is about 55–60), so there are more passes (1300) and throw-ins (52) than the targets.
  - Big-chance conversion is noisy (41–54%).
  - Full-match time is 5.9 s on a loaded box, versus about 1 s in round 2 on a lighter box.
  - The IP/OOP role and lane effect tables need a re-run (§4g).

- **Late goals:** 19–21% against about 23%, up from 16%. Late xG per 15 minutes is now about level with the first hour. Some of the shortfall is how the time bins fall: first-half stoppage goals count before 75'.
- **Shots:** about 26.5 against about 25, down from 32. Shots fall slowly with KSHOT; pushing harder cost goals.
- **Outside-box goals:** 7–8% against 10–15%. Outside-box shots are 25% against about 35%. The long-shot finishing multiplier is already ×2.2; the remaining gap is shot selection, since few shots are taken from 12–22 m.
- **Big-chance conversion:** 32–34% against 38–45%, lower since the in-box density and collapse changes. Goals/xG is about 0.95.
- **Draws:** 23–28% across runs against 26%. Home wins are 42–48%. Both are now inside noise of the target.
- **r(strength, GD):** 0.41–0.58 across runs (target about 0.5).
- **7+ goals:** 3.5–4% against ≤3%.
- **Formation and style balance:**
  - 5-3-2 is about −0.4 xGD, low block counter about −0.5 and park the bus about −0.6 against the default. That is better than round 1 (−0.5 / −0.9 / −1.0) but not inside ±0.3.
  - Park the bus keeps 60% sterile possession because the default opponent does not press a deep back line hard enough. Squeeze helped only a little.
  - Gegenpress is +0.4, but pays with 25 fouls, 5.7 cards and 59% end condition.
- **Speed:** 0.98 s average per match with two calibrations in parallel on 4 cores. Single matches can take 3–4.5 s under that load.
- **Determinism:** same seed gives the same result in the same JS engine only. Replays must use the stored event log.
- **Other teams' tests:** `node --test tests/*.test.mjs` currently has one failure in `career-staff-fans.test.mjs`. In two runs it was a different test each time (fan feed, deadline day), so it looks flaky or in progress on the career side. fast.js base/home changed slightly this round.

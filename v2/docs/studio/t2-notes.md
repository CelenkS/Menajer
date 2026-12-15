# T2 Match Engine notes (Futbol Menajer 26)

STATUS (end of night run; calibration on T1's actual worlds has landed): engine, tactics, set pieces, ratings, report and fast.js are done and callable. On T1 generated worlds (game.engineOptions, AI tactics, real squads), 200 matches give 2.88 (virtual) / 2.92 (real) goals and 32 shots per match (T1 had reported 5.67 / 38.4 before this round). Tests: `node --test tests/match.test.mjs tests/match-tactics.test.mjs tests/match-fast.test.mjs` (19 tests, all passing). Open items are listed under "Gaps" and are honest.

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
| base | 0.88 | 0.91 | -0.03 | 0.78–0.97 | 11.9–12.6 | 50.4 | 82.7 | 14.7 | 3.00 | 70 | 1.23 |
| mentality 1 | 0.98 (+0.10) | 0.90 (-0.02) | +0.12 | 1.00–1.05 | 13.3–11.4 | 50.7 (+0.3) | 83.1 | 13.9 (-0.8) | 2.90 | 71 | 1.38 |
| mentality 2 | 1.02 (+0.14) | 0.89 (-0.02) | +0.16 | 0.93–0.90 | 13.0–12.5 | 50.8 (+0.4) | 83.0 | 13.4 (-1.2) | 3.10 | 70 | 1.32 |
| mentality 4 | 0.97 (+0.09) | 0.95 (+0.04) | +0.05 | 0.93–1.20 | 12.4–12.9 | 47.9 (-2.5) | 80.3 | 14.9 (+0.2) | 3.10 | 70 | 1.18 |
| mentality 5 | 1.13 (+0.25) | 1.02 (+0.10) | +0.15 | 0.72–0.75 | 13.5–14.0 | 45.7 (-4.7) | 78.9 | 16.1 (+1.4) | 3.30 | 69 | 1.43 |
| tempo 1 | 0.90 (+0.03) | 1.00 (+0.09) | -0.06 | 0.78–0.95 | 12.2–12.6 | 50.5 (+0.1) | 83.4 | 14.8 (+0.1) | 3.33 | 72 | 1.18 |
| tempo 3 | 1.04 (+0.17) | 0.88 (-0.03) | +0.20 | 0.85–0.78 | 13.1–12.0 | 48.6 (-1.8) | 81.4 | 13.6 (-1.1) | 3.25 | 68 | 1.52 |
| width 1 | 0.87 (-0.00) | 1.08 (+0.17) | -0.17 | 0.90–0.95 | 12.6–13.3 | 49.3 (-1.1) | 83.2 | 14.8 (+0.2) | 3.20 | 70 | 1.43 |
| width 3 | 0.89 (+0.01) | 1.01 (+0.10) | -0.09 | 0.85–0.88 | 12.5–12.9 | 50.3 (-0.1) | 82.6 | 13.8 (-0.9) | 3.17 | 70 | 1.27 |
| direct 1 | 0.90 (+0.03) | 1.03 (+0.12) | -0.09 | 0.80–1.13 | 12.5–12.5 | 50.5 (+0.1) | 82.8 | 14.9 (+0.3) | 3.15 | 70 | 0.93 |
| direct 3 | 0.97 (+0.10) | 1.00 (+0.09) | +0.00 | 1.00–0.93 | 12.7–12.5 | 49.4 (-1.1) | 82.4 | 14.1 (-0.6) | 3.65 | 70 | 1.55 |
| engage 1 | 0.80 (-0.07) | 1.07 (+0.16) | -0.23 | 1.00–1.15 | 10.5–14.3 | 53.3 (+2.8) | 83.7 | 14.1 (-0.6) | 2.92 | 70 | 1.18 |
| engage 3 | 1.15 (+0.28) | 0.90 (-0.01) | +0.29 | 1.32–0.60 | 15.9–11.5 | 51.5 (+1.1) | 82.7 | 13.2 (-1.5) | 3.00 | 71 | 2.00 |
| line 1 | 0.86 (-0.02) | 1.06 (+0.15) | -0.17 | 0.63–1.23 | 12.1–15.3 | 52.6 (+2.2) | 82.8 | 13.6 (-1.1) | 2.95 | 70 | 0.93 |
| line 3 | 0.98 (+0.10) | 0.86 (-0.05) | +0.15 | 0.88–0.78 | 14.2–11.0 | 48.8 (-1.6) | 82.8 | 15.3 (+0.7) | 3.50 | 69 | 1.27 |
| press 1 | 0.88 (+0.00) | 1.05 (+0.14) | -0.13 | 0.75–1.10 | 12.4–14.5 | 48.8 (-1.6) | 82.4 | 11.7 (-3.0) | 3.00 | 70 | 0.90 |
| press 3 | 0.94 (+0.06) | 1.11 (+0.20) | -0.14 | 0.97–1.05 | 12.3–12.1 | 52.0 (+1.6) | 82.8 | 16.1 (+1.5) | 4.10 | 68 | 1.10 |
| dwidth 1 | 1.00 (+0.12) | 0.85 (-0.06) | +0.18 | 0.78–0.85 | 12.8–12.9 | 50.1 (-0.3) | 82.8 | 13.8 (-0.9) | 2.95 | 69 | 1.20 |
| dwidth 3 | 0.99 (+0.11) | 0.94 (+0.03) | +0.08 | 1.10–1.00 | 13.4–12.6 | 51.1 (+0.7) | 82.3 | 14.2 (-0.5) | 2.90 | 70 | 1.40 |
| counter | 1.12 (+0.24) | 0.96 (+0.05) | +0.19 | 0.95–0.78 | 14.2–12.4 | 48.1 (-2.3) | 81.4 | 15.0 (+0.3) | 3.70 | 68 | 1.55 |
| cpress | 1.01 (+0.14) | 1.05 (+0.14) | -0.00 | 1.05–1.15 | 13.7–13.4 | 52.1 (+1.7) | 82.5 | 13.7 (-1.0) | 3.05 | 69 | 1.30 |
| playOut | 0.82 (-0.05) | 0.79 (-0.12) | +0.06 | 0.78–0.60 | 11.3–11.6 | 52.0 (+1.6) | 83.8 | 15.2 (+0.5) | 3.67 | 70 | 1.20 |
| cross 0 | 0.89 (+0.01) | 0.93 (+0.02) | -0.00 | 0.60–1.02 | 11.8–11.9 | 49.8 (-0.6) | 82.2 | 14.3 (-0.4) | 2.85 | 70 | 1.13 |
| cross 2 | 0.95 (+0.07) | 0.95 (+0.04) | +0.04 | 0.57–0.93 | 12.3–12.5 | 50.1 (-0.3) | 82.6 | 13.4 (-1.2) | 3.45 | 70 | 1.23 |
| crossType low | 0.86 (-0.01) | 0.96 (+0.05) | -0.06 | 0.80–0.95 | 13.3–12.8 | 49.8 (-0.6) | 82.4 | 14.5 (-0.2) | 2.80 | 70 | 1.30 |
| crossType high | 0.98 (+0.10) | 0.96 (+0.05) | +0.05 | 0.85–1.13 | 13.6–13.4 | 49.9 (-0.5) | 82.1 | 14.3 (-0.4) | 3.23 | 70 | 1.00 |
| trap | 0.95 (+0.08) | 0.87 (-0.04) | +0.12 | 1.15–0.75 | 12.9–12.1 | 49.8 (-0.6) | 83.0 | 14.0 (-0.7) | 3.20 | 71 | 1.63 |
| tackle 1 | 0.96 (+0.09) | 1.01 (+0.10) | -0.02 | 1.02–0.93 | 12.8–14.1 | 49.1 (-1.3) | 82.5 | 8.6 (-6.1) | 1.60 | 70 | 1.30 |
| tackle 3 | 0.97 (+0.09) | 0.79 (-0.12) | +0.22 | 0.70–0.90 | 13.4–10.3 | 50.0 (-0.4) | 82.4 | 21.6 (+6.9) | 5.03 | 69 | 1.15 |
| marking man | 0.90 (+0.02) | 0.65 (-0.27) | +0.29 | 0.88–0.75 | 14.1–9.6 | 50.5 (+0.1) | 82.6 | 14.9 (+0.3) | 3.15 | 70 | 1.43 |
| shoot 0 | 0.82 (-0.06) | 0.97 (+0.06) | -0.11 | 0.93–1.00 | 9.6–12.6 | 51.0 (+0.6) | 82.5 | 15.1 (+0.5) | 3.50 | 70 | 1.35 |
| shoot 2 | 0.96 (+0.08) | 0.96 (+0.05) | +0.03 | 0.82–0.85 | 15.5–12.4 | 49.8 (-0.7) | 82.5 | 13.6 (-1.1) | 3.55 | 70 | 1.35 |
| dribble 0 | 0.74 (-0.14) | 0.85 (-0.06) | -0.09 | 0.65–0.63 | 10.8–12.3 | 51.6 (+1.2) | 83.3 | 13.3 (-1.3) | 2.65 | 71 | 1.30 |
| dribble 2 | 1.02 (+0.14) | 0.94 (+0.03) | +0.11 | 0.93–0.90 | 12.3–12.1 | 47.8 (-2.6) | 81.9 | 14.3 (-0.3) | 3.40 | 70 | 1.30 |
| waste 2 (when leading) | 0.89 (+0.01) | 0.92 (+0.01) | -0.01 | 0.68–1.15 | 11.7–12.8 | 49.6 (-0.8) | 82.6 | 14.4 (-0.3) | 3.13 | 70 | 0.93 |
| focus left | 0.92 (+0.05) | 0.86 (-0.05) | +0.10 | 0.90–0.85 | 11.9–12.4 | 50.3 (-0.1) | 82.4 | 15.6 (+0.9) | 3.70 | 70 | 1.55 |
| style: tiki-taka | 1.15 (+0.28) | 0.95 (+0.04) | +0.24 | 0.93–0.97 | 14.2–10.8 | 58.4 (+8.0) | 83.0 | 15.6 (+1.0) | 3.75 | 68 | 1.50 |
| style: gegenpress | 1.35 (+0.47) | 0.87 (-0.04) | +0.51 | 1.57–0.97 | 17.8–9.2 | 52.5 (+2.0) | 81.3 | 22.3 (+7.7) | 5.58 | 67 | 1.75 |
| style: low block counter | 0.75 (-0.13) | 1.72 (+0.81) | -0.93 | 0.78–1.73 | 9.3–23.7 | 50.5 (+0.1) | 80.3 | 12.6 (-2.1) | 3.20 | 68 | 0.70 |
| style: park the bus | 0.29 (-0.59) | 1.31 (+0.40) | -0.98 | 0.30–1.07 | 3.8–21.9 | 66.5 (+16.1) | 87.8 | 8.8 (-5.8) | 2.23 | 73 | 0.70 |
| style: wing play | 0.68 (-0.20) | 1.33 (+0.42) | -0.62 | 0.60–1.20 | 9.2–16.0 | 51.4 (+0.9) | 81.9 | 18.5 (+3.9) | 3.95 | 70 | 0.68 |
| style: all-out attack | 1.50 (+0.62) | 1.09 (+0.17) | +0.44 | 1.30–0.95 | 17.3–11.9 | 46.5 (-3.9) | 76.1 | 16.4 (+1.7) | 3.88 | 67 | 1.50 |
| formation 3-5-2 | 0.89 (+0.02) | 1.01 (+0.10) | -0.08 | 0.97–1.18 | 11.8–13.6 | 50.8 (+0.3) | 82.0 | 15.9 (+1.3) | 3.85 | 69 | 1.38 |
| formation 4-4-2 | 0.70 (-0.17) | 1.31 (+0.40) | -0.57 | 0.88–1.23 | 9.2–15.5 | 52.7 (+2.3) | 83.1 | 16.1 (+1.5) | 3.98 | 69 | 1.13 |
| formation 4-3-3 | 1.08 (+0.20) | 1.02 (+0.11) | +0.09 | 0.97–1.02 | 12.9–13.8 | 52.9 (+2.5) | 83.0 | 13.6 (-1.1) | 2.67 | 70 | 1.35 |
| formation 5-3-2 | 0.74 (-0.14) | 1.24 (+0.33) | -0.46 | 0.63–1.10 | 9.6–16.3 | 53.7 (+3.3) | 83.4 | 16.2 (+1.6) | 3.98 | 70 | 0.90 |

Reading:
- Single instructions stay within about ±0.3 xGD of the default, so no instruction dominates. Each one has a visible cost: fouls and cards for hard tackling and pressing, stamina (end condition) for pressing and tempo, and possession for counter and direct.
- Mentality moves xG for and against in the expected directions.
- Combined aggressive styles (tiki-taka, gegenpress, all-out attack) beat the default by about +0.5 xGD.
- Deep styles (low block counter, park the bus) lose by about −1.0 to −1.2 xGD against an equal side. Park the bus also keeps sterile possession.
- 4-4-2 and 5-3-2 lose about 0.5 xGD against 4-2-3-1. This is the main balance gap; see section 10.

## 5. Report (`m.report()`)

`{ score, pens, teams[{name, formation, stats}], shots[], xgFlow[2][min], momentum[min] (−1..1), setPieceXg, passNet, players[{rating, st, cond}], goals, cards, subs, injuries, factors[2], verdict[2] }`.
`factors` are plain Turkish "neden kazandık/kaybettik" reasons, for example: xG difference, set pieces, finishing, keeper, red card, errors, possession, chances from counters, crosses, late goals.

## 6. Calibration (ARCHITECTURE §4)

Measured on T1 worlds with `node tests/match-calibrate.mjs 200 4 --world virtual`. This uses real generated squads, AI tactics from manager styles, and real crowds.

Virtual world, 200 matches:

| Measure | Engine | Target |
|---|---|---|
| Shots per match | 32.3 | ~25 |
| On target % | 34.7 | 33–38 |
| Goals per match | 2.88 | 2.6–2.9 |
| Outside-box goals % | 7.3 | 10–15 |
| Header goals % | 19.8 | 15–20 |
| Direct FK goals / match | 0.080 | ~0.04 |
| Penalties / match | 0.34 | 0.25–0.30 |
| Corners / match | 9.4 | ~10 |
| H / D / A % | 52 / 14 / 34 | 45 / 26 / 29 |
| r(strength, GD) | 0.56 | ~0.5 |
| Possession p10–p90 (home) | 41–58 (min 34, max 67) | ~30–70 |
| Error goals / match | 0.06 | ~0.1 |
| Big-chance conversion % (excl. pens) | 42.9 | 38–45 |
| Goals / xG | 0.96 | ~1.0 |
| Blocked % of shots | 20.9 | ~25 |
| Header shots / match | 4.8 | ~4.5 |
| Outside-box shots % | 29.9 | ~35 |
| Woodwork / match | 0.69 | ~0.5 |
| Passes / completion % | 851 / 79.1 | 850–950 / 80–84 |
| Crosses (ok%) | 36.7 (25%) | 35–40 (~22%) |
| Fouls / match | 22.9 | 22–26 |
| Yellow / red | 4.36 / 0.16 | 3.5–4.5 / 0.12–0.15 |
| Offsides | 3.11 | 3.5–4 |
| Throw-ins | 36.9 | ~40 |
| Injuries (all / forced off) per match | 0.56 / 0.34 | ~0.55 (1 per team per 3–4) |
| Skill moves / match | 15.3 | visible, ~5–12 |
| Keeper catches / saves | 6.5 / 8.3 | most routine saves held |
| Goals after 75' % | 15.9 | ~23 |
| 0-0 % / 7+ goals % | 4.0 / 3.5 | ~7 / ≤3 |
| Added time 1st/2nd half (avg) | 2.7 / 5.1 | ~2 / ~5 |
| Full match ms (avg / max) | 762 / 2401 | < 1500 |

Real world, 200 matches (`--world real`), key rows:

| Measure | Engine | Target |
|---|---|---|
| Shots per match | 31.8 | ~25 |
| Goals per match | 2.92 | 2.6–2.9 |
| Outside-box goals % | 7.7 | 10–15 |
| Header goals % | 19.9 | 15–20 |
| H / D / A % | 50 / 20 / 31 | 45 / 26 / 29 |
| r(strength, GD) | 0.67 | ~0.5 |
| 0-0 % / 7+ goals % | 7.5 / 3.5 | ~7 / ≤3 |
| Full match ms (avg / max) | 893 / 2503 | < 1500 |

Synthetic squads (`node tests/match-calibrate.mjs 200 4`, my test fixtures) score fewer goals (2.51 per match). World attackers are relatively stronger than defenders, compared with the synthetic profiles. The world run is the reference.

## 7. fast.js

`quickResult(home, away, { seed, neutral, attendance, tactics, comp })` → `{ hg, ag, score, winner, xg, shots, sot, goals[{side,by,assist,min}], cards, injuries, poss, et, pens, done, fast }`.

- Model:
  - A log-linear goal rate from unit ratings (attack, midfield, defence, keeper) with team-gap compression, home advantage scaled by crowd, and tactic modifiers.
  - Shots and goals are drawn as Poisson events with skewed xG per shot. Cards, injuries and knockout extra time / penalties come at the engine's rates.
- Fit: `node tests/match-fast-fit.mjs 300 4 --world [--apply]` on 300 virtual-world engine matches.

| | goals | H / D / A | r(strength, GD) | 0-0 % | 7+ % |
|---|---|---|---|---|---|
| engine (300 world fixtures) | 2.89 | 38 / 26 / 37 | 0.49 | 9 | 4 |
| fast.js (same fixtures × 10 seeds) | 2.77 | 41 / 24 / 35 | 0.50 | 6 | 2.6 |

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

- **Shots are higher than the target:** 32 per match against about 25. Chance quality is lower to compensate (goals/xG 0.96). The owner asked for more attacks, but if 25 is a hard target, lower `TUNE.KSHOT` and raise `TUNE.DENS` together.
- **Draws are 14–20%** against a target of 26% (varies by run; SE ±3%). Late goals are 16% against about 23%. The late concentration lapse and AI chasing exist, but late goals are still too rare.
- **Outside-box goals are 7–8%** against a target of 10–15%. Corners 9.4, offsides 3.1, throw-ins 37 and blocked 21% are slightly under target. Direct FK goals are 0.08 against about 0.04, penalties 0.34 against 0.25–0.30, and reds 0.16 against 0.12–0.15.
- **Formation balance:** 4-4-2 and 5-3-2 are about 0.5 xGD weaker than 4-2-3-1 or 4-3-3 against equal opposition. AI styles no longer use 4-4-2, but a human picking it is handicapped. The cause is probably an unmarked AM between the lines and a thin midfield of two. Not fixed tonight.
- **Style balance:** deep low-block styles lose about 1 xGD against an equal side, and stacked aggressive styles gain about +0.5. Single instructions are balanced.
- **Synthetic vs world squads:** my test fixtures (`tests/match-fixtures.mjs`) have weaker attackers than T1 worlds and give 2.5 goals. The world run is the reference.
- **Skill moves:** 15 per match in the virtual world (target 5–12), because world squads carry many skill traits.
- **Determinism:** same seed gives the same result in the same JS engine only. Replays must use the stored event log.
- **Speed:** 0.76–0.9 s average per match with the machine at load average 8; the worst single match took 2.4 s under that load. That is under 1.5 s average, but not a hard per-match guarantee on a loaded machine.
- **Penalty-position test:** it checks positions only if the seed produces a penalty. Coverage of that invariant is weak.

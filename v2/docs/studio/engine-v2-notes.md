# Menajer match engine: tuning notes and spec for a rebuild

Author: gameplay programmer. Date: 2026-12-15.

**Status.** I tuned the v2 copy of `js/engine.js` (1441 lines, position-based simulation) in 14 measured iterations. Then the `v2/` folder was replaced by the fresh codebase, and my edited file was deleted with it. I rebuilt every engine change by replaying the exact edits onto the original file:
- `/tmp/claude-0/s/646580330050/scratchpad/studio/engine-v2-tuned.js` is the rebuilt file. It runs and passes the syntax check.
- `gp/rebuild/replay*.py` are the replay scripts.
- The post-match report code is described below and was not replayed.

Use this file as a reference. Use the numbers and lessons below as the spec for the new engine.

Harness (all in `/tmp/claude-0/s/646580330050/scratchpad/studio/gp/`):

| File | What it does |
|---|---|
| `real.js` | AI-vs-AI TR1 matches with random pairings. Waits for the `Game` global, not a CSS selector. Records starting-XI mean CA per side. Note: the original harness used only 17 fixed pairings. That made the samples correlated and badly misleading. |
| `run.sh tag N` | Two workers. Three Chromium workers got killed for lack of memory. |
| `an2.js` | Prints every target side by side, plus per-shot-type goalP/xG, overdispersion and strength buckets. |
| `tv2.js`, `vars.js`, `sweep.sh`, `tvsum.js` | Tactic sweep with common random seeds, giving deltas against base. |
| `dom.js` | One fixed matchup, with optional tactic overrides and engine options. |
| `probe.js` | Evaluates arbitrary code in the game. |

## 1. Measured before and after (AI vs AI, TR1, random pairs)

| Metric (per match, both teams) | Target | Before (n=94) | After, i14 (n=200) |
|---|---|---|---|
| Goals | 2.7–3.0 | 3.00 | **2.98** |
| Shots | 24–27 | 30.9 | **25.9** |
| On target % | 33–36 | 49.5 | **36.3** |
| Outside-box shots % | ~35 | 19.3 | **33.4** |
| Header share of goals % | 15–18 | 7.1 | 21.2 (17.6 in i12) |
| Headed shots | ~4.5 | 10.0 | 6.4 |
| Blocked % of shots | ~27 | 7.6 | 21.7 |
| Corners | ~10 | 13.2 | **10.0** |
| Fouls | 20–24 | 20.9 | **22.3** |
| Yellow / red | 3.5–4.5 / 0.12–0.15 | 3.57 / 0.21 | **3.86 / 0.13** |
| Penalties | ~0.3 | 0.23 | **0.34** |
| Direct free-kick goals | ≤0.06 | 0.15 | **0.04** |
| Possession p10–p90 | 36–64 | 43–58 | 42–61 |
| r(strength, possession) | positive | 0.18 | **0.48** |
| H / D / A % | 45 / 26 / 29 | 40 / 22 / 37 | **46.5 / 25.5 / 28** |
| r(strength, goal difference) | ~0.5 | 0.76 | **0.46** |
| Goals after 75' % | ~23 | 14.9 | 19.7 (20–23 across runs) |
| Defender-error goals | ~0.2 | 0.45 | **0.18** |
| Injuries | ≤0.3 | 0.32 | **0.21** |
| Big-chance conversion % | 38–45 | 55.7 | **45.7** (40–42 in i11/i12) |
| Goals / xG | ~1 | 1.04 | **1.02** (xG is now calibrated per shot type) |
| Pass completion % | 80–84 | 79.2 | **80.6** |
| Offsides | 3.5–4 | 2.5 | 3.2 |
| 0-0 % | ~7 | 14.9 | 11.0 |
| 7+ goals % | ≤3 | 13.8 | 6.0 |
| Goal variance / mean | ~1.1 | – | 1.59 (still overdispersed, see 3.3) |

**Run-to-run noise.** At n=200 the 1-sigma error is about ±0.12 for goals, ±3–4 points for H/D/A, ±2 points for late goals and ±0.08 for r. At n≤60 single runs swung late goals between 10% and 24%. Do not tune on fewer than 150 matches.

## 2. Changes made, in order, with the reason for each

Constants refer to the original code. Where a value was tuned again later, the last value is given.

### Shot selection (`decide`)
- In-box shot weight `xg^1.25 * 0.16` → **0.09**.
- Long-shot additive term. Before, it applied only when pressed (press>1.4 or 2), at 0.007 or 0.011, with a "mixed" factor of 0.55. Now:
  - It applies when press>1.2, goalD<30 (32 for shooters) and |dy|<17.
  - Base 0.011, or 0.016 when press>4.
  - Factor × lonF × shI × approach (shootSight 2.2, workBox 0.15, mixed 1) × shotFilter.
- `rhythm` was a shot-count rubber band: `shRatio^-0.8` clamped to [0.4, 1.9]. Now **`^-0.35` clamped to [0.75, 1.3]**. This was a hidden comeback mechanism.

### Shot outcome (`doShot`)
- Header xG multiplier in `xgOf`: 0.55 → **0.72**. Headers no longer take the pressure penalty (they always have a defender near), only ×0.9.
- Outside-box xG multiplier: 1.7 → **2.6**. Long-shot `sk` base: 0.34 → **0.5**.
- `goalP` is now `xg*(0.95+xg*0.35)*0.58*sk*gkF*nearK*gift*(long ? 3.4 : 1)`, clamped to [0.004, **0.62**].
  - The old curve was `xg*(0.8+0.9xg)*0.3` with clamp 0.9 and `nearK` up to 1.59. It was too convex and caused the 56% big-chance conversion.
  - Header `nearK` = 1.65. Open-play `nearK` = 1. The gift multiplier is 1.15 (was 1.45).
- Blocks:
  - **+0.34 per outfield defender within 2 m of the shot line**, plus 0.10 for long shots. Clamp 0.55, ×0.3 for headers.
  - Before: 0.15 per defender within 1.3 m, which gave 7.6% blocked.
  - A blocked shot goes for a corner with p=0.22 (was 0.38).
- On-target base: 0.74 → **0.66**.
- **Stat xG is now calibrated:** `xgS = goalP*(1-blockP)*0.96/sk*0.93/gkF`. This is the chance for an average shooter against an average keeper, with blocks included. It replaces the `xg*XGC` scale, which was mis-calibrated per type: long shots were under-stated ×2 and headers were wrong.
  - `bigCh` = xgS>0.3.
  - The shot, save, miss and goal events and the "Büyük fırsat" and "İnanılmaz kaçtı" lines all use xgS. `hard` = xgS>0.12.
  - The live UI reads `ev.xg` for sound and highlight thresholds (≥0.09), and those still work.

### Crosses and headers
- Defender bias when a cross is won: −0.45 → **−1.4**. Corner header bias: −0.65 → **−1.5**.
- "Weak touch fizzle" on high crosses: `0.3−hea*0.12` → **`0.42−hea*0.12`**.
- Cross weight: 0.16 → **0.14**.
- **Lesson:** header goals are about shot *count* × conversion. Cut the count first (defender wins), then raise conversion (`nearK`).

### Set pieces
- Corners:
  - Save to corner: 0.42/0.18 → **0.30/0.12**.
  - Blocked cross to corner: 0.7 → **0.45**.
  - Cross cleared to corner: 0.5 → **0.3**.
  - Corner re-cleared to corner: 0.3 → **0.2**.
- Direct free kick: `g` ×**0.4**.
- Penalties:
  - In-box tackle foul factor: 0.06 → **0.065**. The value went through 0.1 and 0.08 and overshot to 0.45 pens per match.
  - There are no handball penalties yet. A new engine should add them (~0.05 per match).
- Cards: the multiplier for a player already on a yellow was 0.4 and is now **0.22**. This took reds from 0.21–0.40 to 0.13. Second yellows were the red-card source.
- Injury per foul: 0.011 → **0.009**.

### Strength model (the most important lesson)
The engine **amplifies attribute gaps very convexly**. A 159-CA side against a 128-CA side, both on balanced tactics, gave 23–3 shots and 2.8–0.25 xG. With team gaps removed it gave 11–9. Global CA scaling was not the problem. These are the fixes:
- `eff()` normalisation: `v = matchMean*lvl + (teamMean − matchMean)*TCMP + (raw − teamMean)*ACMP`.
  - Means are per attribute, with goalkeepers and outfielders kept separate.
  - **ACMP 0.8** keeps individual stars distinct.
  - **TCMP** compresses the gap between team averages. It was 0.42 at i14, and the dom.js curve suggests **0.3**:

    | TCMP | Shots, 159 vs 128 | xG |
    |---|---|---|
    | 0.0 | 11–9 | 1.3–1.1 |
    | 0.2–0.3 | 17–5.5 | 2.05–0.7 (realistic for top vs mid-table) |
    | 0.42 | 23–3 | |

  - `lvl = clamp((138/meanCA)^1.3, 0.78, 1.6)` keeps low-CA matches from becoming 0-0 fests. Before this, matches with mean CA under 125 averaged 0.9–1.4 goals.
- Home advantage multiplier: `1 + (homeAdv−1)*2` (HADV). The crowd model gives 1.012–1.038, which was too weak: home wins were 39–40%.
- **Day form:** a per-team, per-match multiplier `1 ± 0.04` (uniform). It is a cheap source of upsets.
- Late-game concentration: defensive attributes (mar, tck, pos, cnc, wor, ant) fall linearly by up to −5% from 60' to 90'. This lifted the share of goals after 75' from 15% to about 21%.

### Defensive errors
- A "gift" now also needs `rng < clamp(1.25 − (cmp+dec+cnc)/60*1.1, 0.2, 0.8)` for the defender who lost the ball. Gift hold ×0.6 (was 0.5). This took error goals from 0.45 to about 0.2 and ties them to composure, decisions and concentration.

### Rubber-banding removed (the "feels rigged" fix)
- `updLift` no longer boosts the team being out-shot (it gave up to +11% attack and defence). Only small, explainable score-state psychology is left:
  - trailing by 2+: +5% attack;
  - trailing by 1 after 60': +3% attack;
  - leading by 2 or 3: −3% or −6% defence.
  - liftA is clamped to [0.95, 1.05] and liftD to [0.94, 1.02].
- `rhythm` was reduced (see shot selection).

### Tempo and press (these caused 10–0 blowouts)
- Full gegenpress (tempo 2, line 2, engagement 2, pressing 2, counter-press, counter, tackling 2) against a weak tiki side produced **9.9 goals per match and 76 high regains**. Leave-one-out tests showed that **decision speed (hold time) is the multiplier**: tempo 2 halves the hold time, `ctUntil` ×0.65 and gift ×0.5 stack, and defenders physically cannot reposition. Fixes:
  - tempo hold base [3.4, 2.6, **2.15**];
  - counter or high-regain hold ×**0.78**;
  - gift ×**0.6**;
  - the high-regain fast break triggers only past x>62 and lasts 4 s;
  - the press tackle-rate multipliers are now tackling [0.75, 1, 1.15] and pressing [0.85, 1, 1.12];
  - the tempo-2 pass penalty is now −0.05.

  The same matchup now gives about 3 goals. **Rule for a new engine:** any multiplier on decision time must be bounded globally, for example hold ≥ 0.55 × base, and must never stack multiplicatively.

### Pass accuracy
- Base pass probabilities: s/m/l = 0.975 / 0.915 / 0.75 (were 0.965 / 0.9 / 0.74).

## 3. Open problems and the next steps I would take

### 3.1 Mentality is inverted (root cause found, not fixed)
In `decide`, pass weights are `ps^aExp` with `aExp = 4.6/risk`. A lower mentality gives a *larger* exponent, which shrinks **every** pass weight against the shot, carry and take-on candidates. So "very defensive" teams dribble twice as much (76 take-ons against 40) and shoot more:

| Variant | xGD vs base |
|---|---|
| ment0 | +0.59 |
| ment1 | +0.49 |
| ment4 | +0.01 |

This also explains why "bus" and "meta" are dominant: both contain mentality 0.

**Fix:**
- Apply risk only *between* passes, for example `(ps/psBest)^aExp`, or rescale the non-pass candidates by the same factor.
- Make mentality move bodies through `targets()`: push, box-guard count and rest-defence.

### 3.2 Tactics sweep (i14 engine)
Club Aydın FK (CA 142) against the TR1 rotation, n=37 per variant, common seeds.
- Columns: Δ xG for and against, Δ xGD, Δ shots for and against, Δ xG/shot, Δ possession, Δ turnovers lost, Δ high regains, Δ fouls, Δ yellows, Δ offsides won, Δ crosses, Δ take-ons, Δ pass %, Δ condition at the end, Δ points per game.
- Base: xGF 1.78, xGA 1.33, 14.1–12.9 shots, 50.4% possession, 108 turnovers lost, 20 high regains, 8.2 fouls, 13.8 crosses, 40 take-ons, 79.2% passing, condition 85.9 at the end, 1.78 PPG.
- The 1-sigma error on xGD is about ±0.2.
- The full table is in `gp/s1.md`.

| Instruction | ΔxGF | ΔxGA | ΔxGD | ΔSh/ΔShA | ΔPoss | ΔTO | ΔHiWin | ΔFoul/ΔYC | ΔOffWon | ΔCross | ΔTakeOn | ΔPass% | ΔCond | ΔPPG | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mentality 0 | +.16 | −.43 | **+.59** | +5.1/−3.3 | +4.2 | −5 | 0 | 0/−.2 | −.4 | 0 | **+37** | +3.2 | 0 | +.49 | BROKEN (3.1) |
| mentality 1 | +.10 | −.39 | +.49 | +2.3/−2.4 | +2.7 | −1 | +3.5 | | | | +11 | | | +.22 | inverted |
| mentality 3 | −.12 | −.11 | −.01 | −.3/−1.7 | 0 | +4.5 | +2.7 | +1/0 | | +1 | −12 | | | −.38 | inverted |
| mentality 4 | −.19 | −.20 | +.01 | −1.5/−2.7 | +1.9 | +6.4 | +5.8 | | | +3.3 | −17 | −1.2 | | 0 | inverted |
| passing 0 (short) | +.02 | −.01 | +.03 | −.5/−1.3 | +2.5 | −2 | | +.8/+.2 | | −1.5 | −7.6 | **+4.1** | | +.08 | OK trade, weak |
| passing 2 (direct) | +.31 | −.28 | **+.59** | +3.2/−1.7 | −.9 | +11 | +5.1 | | | +2 | | −4.0 | | +.19 | too strong |
| tempo 0 | −.73 | −.35 | −.38 | −4.2/−2.8 | +2.4 | −3 | | | | −2.6 | −11.5 | +1.3 | +1.6 | −.38 | too weak |
| tempo 2 | +.42 | −.05 | **+.47** | +3.3/+.1 | −2.2 | +14 | +4 | | | +2 | +10 | −4.8 | −1.7 | −.08 | strong. Needs more conceded |
| width 0 | −.02 | −.24 | +.22 | | 0 | +4 | +2 | | | −1 | −5 | +1 | | −.11 | weak effect |
| width 2 | −.09 | −.05 | −.04 | +.4/−1.7 | +1.2 | | | | | +0.8 | | | | | **dead** (crosses only +0.8) |
| approach workBox | −.14 | −.18 | +.04 | −1.6/−1 | | +3 | | | | | | | | +.41 | OK (fewer shots, higher xG/shot) |
| approach shootSight | +.31 | −.19 | **+.50** | +3.8/−1.7 | | | | | | −1 | | | | −.24 | too strong (xG/shot only −0.009) |
| crossFreq 0 | −.22 | −.15 | −.07 | −1.2/−1.5 | | | | | | −7.8 | | | | −.16 | OK |
| crossFreq 2 | +.09 | −.07 | +.15 | | | | | | | **+1.2** | | | | +.14 | **nearly dead**: barely changes crosses |
| crossStyle low / high / early | +.06 / 0 / −.18 | | +.09 / +.18 / +.26 | | | | | | | +.8 / +2 / **+6.9** | | | | | early OK. low and high weak |
| focus left / centre | | | +.03 / −.17 | | | | | | | +1.3 / −2.7 | | | | | weak |
| buildUp short | **−.37** | 0 | −.36 | −1.7/−1.2 | +.6 | 0 | 0 | | | | | +2 | | −.11 | too costly. Short build-up must keep the ball better |
| buildUp long | +.04 | −.17 | +.21 | +1.8/−2.1 | +1.2 | +3.4 | +2 | | | +1.8 | | −1.3 | | +.11 | OK |
| fb overlap | +.02 | −.19 | +.21 | | +2 | | | | | **+10.5** | −7 | | | −.30 | crosses felt. Must concede more on the flank |
| fb underlap | −.26 | −.21 | −.04 | | +1.9 | | | | | −2.6 | | +1.3 | | | OK direction |
| fb stay | +.27 | −.15 | **+.41** | | | | | | | | | | | | wrong sign on attack (should lose attack) |
| wing hug / cutIn | −.08 / −.15 | | +.03 / −.18 | | +2.8 / +.6 | | | | | **+6.2** / −2.4 | −8 / −1 | | | | felt. cutIn slightly bad |
| mid runs stay / join | | | +.15 / −.02 | | +2.2 / +.3 | | | | +.7 off | −.6 / +2 | | | | | join gives too little |
| striker drop / behind | | | +.05 / +.34 | | | | | | | | | | | | behind too good |
| dribble 0 / 2 | +.14 / −.02 | | +.26 / +.13 | | | | | −.7 / +.2 | | | **−15 / +9.5** | | | | take-ons felt. Low dribble should not gain xG |
| creative 0 / 2 | | −.35 / −.18 | +.34 / +.32 | | | +1.1 / +6.3 | | | | | | +2.3 / −1.8 | | | both positive. Needs a cost |
| shotFilter 0 / 2 | −.16 / +.09 | | +.04 / +.19 | **−1.9 / +3.8** | | | | | | | | | | | xG/shot +.006 / −.022. **Good trade** |
| gkDist short / long | | | +.20 / +.07 | | | | | | | | | +.8 / −.7 | | | weak |
| counter-press | +.13 | −.12 | +.25 | +1.5/−2.2 | +1.2 | +7.5 | **+3.2** | +1 foul | | | | −.5 | **−2.1** | −.27 | OK trade |
| regroup | −.18 | −.21 | +.04 | | | | | | | | | | | | OK, weak |
| counter | +.22 | −.02 | +.24 | | +1.6 | | +2.4 | | | +2.8 | | | | | slightly strong |
| gkRelease fast / slow | | | −.03 / +.24 | | | | | | | | | | | | weak or noise |
| lineHeight 0 | +.01 | −.03 | +.04 | | −1 | −2 | **−3.6** | | **−.8** | | | | | | deep line should concede fewer chances in behind but more shots |
| lineHeight 2 | +.31 | +.05 | +.26 | +1.4/−2.1 | +1.5 | +8 | +3.4 | | **+1.05** | +2.4 | | | | +.14 | offsides felt. Too little cost |
| engagement 0 / 2 | | | +.17 / +.07 | | | | | −.5 / +.8 | | | | | +.95 / −1.7 | | weak |
| pressing 0 | −.08 | −.17 | +.09 | | +1.3 | | | −.6 / −.5 | | | | | **+2.9** | +.22 | OK |
| pressing 2 | +.03 | −.04 | +.07 | +1.2/−2.5 | +2 | +7 | **+4.7** | +.4 | | | | | **−8.3** | +.22 | good trade (big fatigue cost) |
| tackling 0 | +.20 | −.11 | +.31 | | | | | **−2.8 / −.7** | | | | | | | soft tackling must win fewer balls |
| tackling 2 | −.24 | −.03 | −.21 | | | | | **+5.0 / +.95** | | | | | | −.41 | good trade |
| offside trap | −.09 | −.05 | −.04 | | | | | | **+1.6** | | | | | | felt. Needs a beat-the-trap risk |
| tight marking | +.13 | −.03 | +.16 | 0/−2.1 | | | +2.8 | | | | | | | +.46 | free benefit. Needs a drag-out cost |
| prevent crosses | −.18 | −.20 | +.02 | | | | | | | | | | | | OK |
| defWidth 0 / 2 | | | +.16 / −.20 | | | | | | | | | | | | OK, small |
| pressTrap outside | | +.12 | −.13 | | | | **−2** | | | | | | | | OK |
| pressTrap inside | | **+.79** | **−.91** | /+4.0 | | | −1.9 | | | | | | | −.49 | BROKEN: hands the opponent the centre |
| bus preset | +.15 | **−.63** | **+.78** | +5/−4.6 | +.3 | −5.5 | −3.2 | | | | +34 | | +3.9 | +.59 | dominant (mentality bug) |
| tiki preset | **−.93** | +.45 | **−1.38** | **5.7 shots** | **+7** | | | +2 | | −9 | −16 | +6.8 | −10.8 | −1.0 | BROKEN: cannot progress |
| gegen preset | +.69 | +.48 | +.21 | +6.6/−.5 | −.8 | +23 | **+9.9** | +8.8 / +1.8 | | +4 | +12 | −5.3 | **−15.8** | 0 | good trade (after the tempo fix) |
| meta (direct + tempo 2 + mentality 0 + deep) | +.42 | −.55 | **+.97** | +8/−2.2 | −3.6 | | | | | −4.5 | **+48** | | | +.57 | still dominant (mentality bug) |
| önde baskı (press + high line + counter-press) | +.38 | +.23 | +.16 | +2/−1.2 | +2.8 | +16 | +6.3 | | +1.2 | | | −1 | **−10.9** | +.11 | good trade |

Individual player instructions and roles were not swept. The variant list is ready in `vars.js ins` (46 variants) and runs with `sweep.sh ins s2 40`.

**Balance targets for the rebuild.** Each option should move its signature stat clearly (for example crosses ±5, take-ons ±10, offsides ±1, condition ±5) and xGD by no more than about ±0.3 against base.

| Item | Status | What to do |
|---|---|---|
| Mentality | broken (3.1) | Fix the pass-weight exponent. |
| tiki, buildUp short | broken | Short passing needs press resistance: first touch, composure and a "bounce" pass under pressure. |
| pressTrap inside | broken | Fix the presser angle. |
| direct passing, tempo 2, shootSight | too strong | Raise their turnover and counter cost. |
| width 2, crossFreq 2, focus, engagement 2, gkRelease, gkDist | dead or weak | Give each a signature stat to move. |
| creative 0, tackling 0, fb stay, tight marking | free benefit | Give each a cost. |

### 3.3 Variance
Goal variance/mean is 1.6 (real ≈1.1), and 7+ goal games are 6%. The cause is chance creation that is too dispersed: team xG sd is 1.22 against about 0.8 in real football, and team shots sd is 7.8 against about 5. After the tempo fix the remaining driver is the size of the team gap.
- Lower TCMP to 0.3.
- Fix mentality, so that the AI's "d>14 → mentality+1" no longer piles on.
- The `hi` bucket (mean CA 150+) still averages 3.3–4.4 goals.

### 3.4 Other
- Possession spread is still narrow (p10–p90 42–61).
- Offsides are 3.2, against 3.5–4.
- Through-ball "completions" counted 17–49 per team. The `t` pass type is much broader than a real through ball, so counts like that need a stricter definition if they are shown in the UI.

## 4. Skill moves (owner request)

These are implemented in `engine-v2-tuned.js` (`MP.pickSkill`, `MP.rabona`, `SKN`).

**When a move happens.** Only on a take-on. A move is attempted with probability `pr = (clamp(((fla*1.2 + tec + dri*0.8)/3 − 11)/9, 0, 1))² × 0.6`, using raw 1–20 attributes so that character shows. This is multiplied by:
- ×0.08 for CB and GK;
- ×0.5 for LB, RB and DM.

A 20-flair winger does several per match. A centre-back almost never does.

**Which move.** Weight = situation factor × (move skill / 12)²:

| Move | Skill attributes | Situation factor |
|---|---|---|
| feint | agi + bal | 3 |
| stepover | dri + agi | 3 wide, 1.6 central |
| roulette | bal + tec + str/2 | 2 central, 0.7 wide |
| nutmeg | tec + cmp | 1.6 if the defender is within 2.4 m, else 0.3 |
| elastico | fla + tec | 0.6 + (fla − 15) × 0.25, only when fla and tec are both ≥15 |
| heel | fla + tec | 0.3 + (fla − 13) × 0.1, only when fla ≥13 |

**Effect.**
- Success logit += `(moveSkill − 13) × 0.08 − risk`.
- Risk by move: feint .08, stepover .12, roulette .15, nutmeg .25, elastico .30, heel .30.
- On failure the defender keeps the ball cleanly with p=0.8 (0.65 for a normal take-on).
- There is no change to xG or goals.

**Rabona.** Possible on a cross, a medium or long pass, or a shot within 26 m.
- Conditions: fla ≥15, tec ≥14, the ball on the weak-foot side (right-footer with y < CY−4 in team view, or the mirror), and `rng < 0.012 × (fla−14) × (tec−13)/3`.
- Effect is cosmetic only: cross quality += (tec−16) × 0.02, pass ps −0.03, shot on-target −0.06.

**Fields exposed.**
- `p.skill = { k, t: m.t, vs: defenderId, ok? }`. `k` is one of stepover, roulette, elastico, nutmeg, heel, feint, rabona. `ok` is set when the duel resolves. For rabona, `vs` is null and `via` is 'cross', 'pass' or 'shot'.
- `d.beatT = m.t` on a beaten defender.
- `p.duel.mv` holds the move during the duel animation.
- Event: `{ type: 'skill', k, name, side, pid, vs, ok, (via) }`. `name` is the Turkish name: Makas, 360 dönüş, Elastiko, Bacak arası, Topuk, Vücut çalımı, Rabona.
- Commentary:
  - success: "X Makas ile Y'yi geçti!" (kind 'att', extra `{ skill: k }`);
  - failure, 50% of the time: "X makas denedi, Y yemedi." (kind 'def');
  - rabona: "X rabona ile ortaladı / pas verdi / vurdu!".
- `dbg.sk<side>` counts moves and `dbg.rab<side>` counts rabonas.

**Not done.** I did not measure dribble success, goals or xG over a full sample with moves on before the codebase was removed. One sample match had 8 moves for a star-heavy side, 6 of them successful.

**Recommendation.** Verify that take-on success stays at 45–60% and that goals and xG do not move by more than 0.05.

## 5. Post-match report (`m.report`, also `result().report`)

This was implemented in the deleted file and was not replayed. The design:

- `rep`, collected live:
  - duels won/lost, ground and aerial: `duelW(winSide, air)` called from tackle, take-on, aerial long ball, cross contest and corner contest;
  - xG by phase: set piece if a corner, free kick or penalty by that side was taken within the last 10 s; else 'press' or 'counter' while `ctUntil` is active, with the kind set by whichever turnover rule fired; else 'open';
  - big chances and big chances scored;
  - shots and xG by zone (box, header, outside, set piece);
  - completed through passes;
  - flank crosses;
  - fatigue snapshot at 60' (mean outfield condition);
  - turnovers `dbg.to<side>`, high regains `dbg.hiw<side>`, skill moves.
- `report.sides[s]`: `{ xg, xgPhase: { open, setPiece, counter, pressing }, bigChances, bigMissed, duelsWonPct, aerialWonPct, pressRegains, turnovers, crosses, crossesDone, crossPct, shotsByZone: { box, header, outside, setPiece }, xgByZone, throughBalls, skillMoves, fatigue60, possession }`.
- `report.notes[s]`: Turkish "why" lines, triggered by these rules:

| Condition | Note |
|---|---|
| Opponent crosses ≥18 and our fullbacks are inverted or attacking | "Rakip kanatlardan N orta yaptı; beklerimiz hücumda olduğu için kanatlar boş kaldı." |
| High line and opponent through balls ≥4 | "Yüksek savunma hattımızın arkasına N ara pas atıldı." |
| Possession ≥60% and xG <1 | "Topa %N sahip olduk ama ceza sahasında etkili olamadık." |
| Opponent press regains ≥14 and we build up short | "Arkadan kısa kurarken rakip presine takıldık: N top kaybı …" |
| Condition at 60' <68 | "Yoğun tempo ve pres 60. dakikada oyuncuları yordu." |
| Opponent set-piece xG over 45% of their xG | "Rakibin tehlikesinin çoğu duran toplardan geldi." |
| Opponent counter plus press xG >0.8 | "Top kayıplarından sonra kontra yedik." |
| Big chances missed ≥2 | "N net fırsatı gole çeviremedik." |
| Duels won <42% | "İkili mücadelelerin yalnızca %N'sini kazandık." |

## 6. Lessons for the new engine

1. **Measure with random pairings and at least 150 matches.** Fixed pairings and n≈60 gave noise bigger than most effects. For tactics, use common random seeds per match index and at least 40 matches per variant.
2. **Separate the outcome model from the stat model.**
   - Outcome: goalP per shot from location, defender pressure, shooter skill and keeper skill.
   - Stat xG: the same model with average shooter and keeper, including blocks.
   - Then goals/xG ≈ 1 holds for every shot type by construction.
3. **Tune shot volume and location first, conversion second.** The original hit 3 goals per match only because it had too many shots at too high a conversion.
4. **Team gap compression has to be explicit.**
   - Pull team means together (TCMP about 0.3) while keeping individual differences (ACMP about 0.8).
   - Normalise the match level so that weak leagues still score.
   - The physical simulation amplifies small gaps non-linearly.
5. **Never let decision-time multipliers stack.** Tempo, counter and gift all shortened `hold`. Their product gave 10-goal games.
6. **No hidden rubber bands.** The shot-ratio `rhythm` and the out-shot lift hid the dominance problem and would feel rigged. Fix dominance at its source.
7. **Every tactic needs a signature stat and a cost.** Check both with a sweep table like the one in 3.2. The two biggest bugs (mentality inverted, tiki broken) only showed up in that table.
8. **Candidate weighting.** If a tactic changes the scale of one candidate family (passes), it silently changes the share of every other family (shots, dribbles). Normalise inside each family.

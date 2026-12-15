# Menajer: Game Design Review (lead designer)

Date: 2026-12-15. Scope: core loop, match-engine realism, tactic depth, and a prioritized backlog. This was analysis only. No project files were changed.

Harness (all in `/tmp/claude-0/s/646580330050/scratchpad/studio/gd/`):
- `real.js`: AI-vs-AI TR1 league matches. It records the full stat line, goal minutes, goal type, and set-piece origin (a goal within 9 physics-seconds of a corner, free kick or penalty by the scoring side).
- `an.js`: aggregates the results.
- `tv.js`: user-tactic variants against the same opponent rotation.
- Data: 113 AI-vs-AI matches (`real.json`), plus 18 variants × 47 matches and 6 variants × 75 matches.

---

## 1. Core loop and progression

**What exists (checked in code).** These systems are already broader than most indie football managers have:
- **Careers and jobs:** career with no club, job applications and offers, sacking, and AI board sackings (`world.js` 85–272).
- **Board:** board confidence is driven by results against expectation (`game.js` 76–87, 306–307, 718).
- **Players and dressing room:** player morale, squad harmony and hierarchy, promises and player talks (`game.js` 131–175, 500–522; `ptalk.js`).
- **Press:** context-aware press conferences with derbies (`press.js`).
- **Training:** weekly training calendar and individual training (`training.js`, `indtrain.js`).
- **Staff and scouting:** staff hiring, scouting assignments and knowledge fog (`staff.js`).
- **Transfers and contracts:** live negotiation, instalments, sell-on and add-ons, loans, pre-contracts, and a contract negotiation room (`transfer.js`, `contract.js`).
- **Youth, facilities and stadium:** youth intake and facilities (`game.js` 675–707), stadium building with a loan, and crowd, atmosphere and home advantage (`stadium.js`, `crowd.js`).
- **Competitions:** European and domestic cups with prize money, and promotion and relegation (`world.js` 281–417, `game.js` 710–752).

**What makes a manager game compelling over many seasons, and the gaps:**

| Pillar | Status | Gap |
|---|---|---|
| Long-term goals | Board sets one goal per season (league position only, `Game.expectation`) | No 3–5-year club vision. No secondary objectives (youth minutes, wage ratio, playing style, cup run, domestic-player quota). No mid-season meeting where you can ask for more budget or facilities. |
| Board and owner | Confidence moves per match ±3.5 and per season ±15 | Owner personality only affects sacking (`chair.pat`) and AI boards (`chair.amb`). No takeovers and no changes in board ambition. |
| Narrative and memory | Press, news and the inbox exist | **No awards at all.** The `world.js` header promises "ödüller" but none are implemented. No player or team of the season, no young player award, no manager of the month. No club records, Hall of Fame, legends or retired shirt numbers. No "former player returns" stories. The career only has `S.hist` rows. |
| Rivalries | A derby table in `press.js` 9–22 | Derbies only change attendance (+38% fill) and home advantage (+0.004, `crowd.js` 21). No match intensity (cards or aggression), no extra board or fan weight, no rival-specific objectives, no "beat the rival" morale swing. |
| Youth | Annual intake, a gem chance and facility levels | No youth or reserve fixtures for minutes. No youth coach or "hidden gem" reveal moments. Development needs `recentMins` but there is no loan-out minutes loop. |
| Finances | Wages, gate receipts, end-of-season TV money, prizes and stadium loan | Weekly income is `wages*0.62 + rep*4500` (`game.js` 385), so a higher wage bill pays for 62% of itself. This is an exploit and makes no sense. No monthly profit and loss forecast, sponsorship deals, merchandise or wage-to-turnover rule. Budget = 8% of squad value + 15% of balance (`game.js` 763), which is not tied to the season's income. |
| Staff | Coaches, scouts and physios with quality levels | Fine for now. Missing: assistant pre-match opposition report quality, and staff poaching. |
| World health | `aiYouth` and `fillSquad` regens | Not tested across 10+ seasons for quality drift (does average CA hold up?). AI transfers ignore age and value-for-money (`transfer.js` 224–249). |
| National team / international breaks | None | Low priority, but FM players expect call-ups, morale and fatigue from international duty. |

---

## 2. Match engine realism (113 AI-vs-AI matches)

| Metric (per match, both teams) | Menajer | Real (top-5/TR avg) | Verdict | Where to tune |
|---|---|---|---|---|
| Goals | 3.03 | 2.7–2.9 | slightly high | follows from shots and SOT below |
| Shots | **33.4** | 24–26 | +30% | `engine.js` 717 (`expSh`/`shRatio` shot pacing), 725–727 (shot weight in `decide`) |
| Shots on target | **16.3 (49%)** | 8.5–9 (33–35%) | ~2× | `engine.js` 1009 `onP` base 0.74 (→ ~0.58); 1000 block chance 0.15/defender (real ~27% of shots are blocked) |
| Shots from outside the box | **12%** (4.1/match), 70% from x ≥ 90 | 35–40% | far too box-centric | `engine.js` 725–727 long-shot weight (`lonF`, approach multipliers); 978 |
| xG / goals per xG | 2.99 / 1.01 | 2.6–2.8 / ~1.0 | OK | `XGC` 116 |
| Big-chance conversion (xG > 0.3) | 55% | 38–42% | generous already | `engine.js` 994 `nearK` / `goalP`. Do not buff strikers further; fix *which* chances occur. |
| Possession spread (home %) | mean 49.6, sd **6.4**, p10–p90 41–58, max 65 | sd ~10, p10–p90 36–64, extremes 25/75 | too compressed | `decide` pass weights 672–690; `aExp` 649–650. Possession barely correlates with strength (r=0.33). |
| Fouls | 20.7 | 22–26 (TR ~26) | OK, slightly low | `tackle` 605 `foulP` |
| Corners | **14.7** | 9.5–10.5 | +45% | corner sources: 1029 (save→corner 42%/18%), 1069–1070 (blocked cross→corner 70%), 1115 (lost cross→corner 50%), 1313 (re-cleared corner 30%) |
| Yellows / reds | 3.34 / **0.20** | 4.0–4.5 / 0.12–0.15 | reds high, yellows slightly low | `foul` 621–624 (`cp`, red `cp*0.015`) |
| Offsides | 3.0 | 3.5–4 | OK | 857 |
| Passes / completion | 758 / 78% | 850–950 / 80–84% | slightly low | — |
| Crosses | 35 | 35–40 | OK | 739 |
| Penalties awarded / scored | **0.22 / 68%** | 0.28–0.32 / 76% | few (small sample on conversion) | 605–606 in-box foul ×0.06; no handball penalties exist |
| **Header goals** | **6%** of goals (10.4 headed shots/match, ~2% converted) | 15–18% (≈4.5 headed shots, ~10% converted) | **broken** | `xgOf` 178 (`header *0.55`), 994 `goalP`, `resolveCross` 1121 (30% weak-touch fizzle), `mult 0.75+q*0.5` |
| **Direct free-kick goals** | **0.19/match (6.4%)** | ~0.06 (2–3%) | 3× | `freeKick` 1343–1347 (`xg` 0.085 base, `g=xg*(1.25-…)`; xG is unscaled) |
| Set-piece goal share (corner + FK + pen) | 28% (corner 13%, FK 11%, pen 5%) | 25–30% (corner ~11%, FK ~8%, pen ~9–10%) | total OK, mix wrong | as above |
| Goals by 15-minute block | 17/14/17/16/18/18 % | 12/14/17/15/19/23 % | early too high, late too low | `fatigue` 534, `aiManage` 1388–1403 (chasing logic only at 70'/80'), `updLift` |
| H/D/A | 39/25/36 | ~45/26/29 | home advantage weak | `game.js` 262 `homeAdv` default 1.025; `crowd.js` 19–21 (+0.8–3.2%) |
| 0-0 / 7+ goals | 12% / 10.6% | ~7% / ~2% | too much variance | mismatches below |
| Strength vs goal difference (r) | **0.72** | ~0.45–0.5 | too deterministic | engine attribute scaling `engAttr`/`calcNorm` 300; shot counts like 1–43, 52–11, 29–1 occur |
| Errors leading to a goal | 0.46/match (15% of goals, `dbg.gG`) | ~0.15–0.2 | owner's "silly errors" complaint is valid | `onTurnover` 271–277 (`defErr` → `giftUntil`); `gift` fires 7×/match |
| Injuries (in-match) | 0.24 | 0.3–0.5 | OK | `foul` 633; no non-contact injuries |

**Summary.** The engine generates **too many high-quality close-range shots** that are on target too often. It **under-produces long shots and headers** and over-produces corners and direct free-kick goals. Total goals hide this because the `XGC` and `goalP` constants were tuned to land around 3. The fix is in shot *selection* and *distribution*, not in conversion.

---

## 3. Tactic depth

Results for the user's club (TR1 index 5) against the AI opponent rotation. xGD is the main signal; its standard error is ~0.15–0.18 at n=47–75.

| Variant | n | Goals for–against | xG for–against | **xGD** | Shots | Poss | PPG |
|---|---|---|---|---|---|---|---|
| normal (default) | 75 | 1.79–1.56 | 1.95–1.41 | +0.54 | 18.5–14.5 | 51 | 1.63 |
| **"meta": direct passing + tempo 2 + no crosses + mentality 0 + line 0 + engagement 0** | 75 | 2.36–0.99 | 2.43–1.00 | **+1.43** | 25.0–12.7 | 48 | **2.28** |
| bus (full low block, counter, regroup, time-wasting) | 75 | 1.84–0.95 | 1.98–0.89 | +1.09 | 20.9–10.6 | 52 | 2.07 |
| mentality 0 | 75 | 1.88–1.31 | 1.99–1.21 | +0.79 | 20.6–13.9 | 54 | 1.81 |
| mentality 4 | 75 | 2.11–1.48 | 1.86–1.44 | +0.42 | 18.6–15.1 | 51 | 1.76 |
| tiki-taka (short, slow, high line, press, work into box, no crosses) | 75 | 1.85–2.17 | 1.60–2.03 | **−0.43** | 11.8–16.1 | 58 | 1.45 |
| passing 2 (direct) | 47 | 2.60–1.23 | 2.52–1.38 | +1.13 | 22.9–15.9 | 51 | 2.40 |
| passing 0 (short) | 47 | 2.36–1.28 | 1.87–1.52 | +0.35 | 17.1–16.8 | 55 | 1.94 |
| tempo 2 | 47 | | 2.44–1.50 | +0.94 | 24.3–16.8 | 49 | 2.09 |
| crossFreq 2 / 0 | 47 | | 2.01–1.32 / 2.50–1.46 | +0.69 / **+1.04** | | | |
| tackling 2 | 47 | | 2.14–1.52 | +0.62 | fouls 12.7 vs 8.3, yellows 2.28 vs 1.21 | | |
| önde baskı (press + high line + counter-press) | 47 | 2.70–1.55 | 2.46–1.83 | +0.63 | | 55 | 2.06 |

**Findings:**
1. **There is a dominant strategy: a deep block combined with fast, direct passing.** It nearly triples the default xGD and adds +0.65 points per game. Defending deep costs nothing in attack: the bus still has 52% possession and 21 shots. In real football a low block gives up possession (30–40%) and shot volume.
2. **Mentality is close to cosmetic, and inverted.** Mentality 0 vs 4 gives the same shots, possession within 3 points, and *better* xGD for mentality 0. The cause is that the positional push (`targets` 376, −11…+9 m) and risk (`decide` 649) are swamped by the box-guard logic (`targets` 380–394), which pulls every free defender back regardless of mentality, and by the `updLift` comeback boost (306–317), which gives the out-shot side up to +11% attack and defence. Attacking mentality needs to put bodies in the box and leave rest-defence exposed. Defensive mentality needs to cut bodies forward and slow transitions.
3. **Possession play is broken.** Tiki-taka gains only +7 possession points but loses half its shots and concedes more. The `passing==0` weights (`decide` 672–678: long passes ×0.5, through balls ×0.8, plus the `ax<38` safety penalty at 685) stop it from progressing, and the high line gets punished. The style that real data favours (high possession plus high press) is the worst one here.
4. **Crossing is a trap** (crossFreq 0 beats 2) because header conversion is about 2% (section 2). Fixing headers will restore wing play and target men as options.
5. **Some trade-offs do work and feel right.** Tackling 2 gives more fouls and cards, the press variants give more fouls, and tempo 2 gives more shots. Keep these.
6. **The AI cannot punish the meta.** `aiTactic` (`world.js` 159–187) is chosen from the manager's style and the rating difference only. In-match, `aiManage` only changes mentality at 70'/80' and never reacts to the opponent's shape (for example, pushing up against a low block or playing over a high line).

**Target balance rule.** Every axis should trade something:
- **Mentality:** xG for against xG conceded.
- **Line height / engagement:** possession and high turnovers against space in behind.
- **Passing directness:** progression against retention (possession −8…+8).
- **Crossing:** box presence against counter exposure.

Pass criterion: no single variant beats default by more than about +0.35 xGD in this harness across opponent strengths, and each variant should rank first against *some* opponent profile.

---

## 4. Prioritized backlog (top 12)

| # | Item | Why | Effort | Files / spots |
|---|---|---|---|---|
| 1 | **Make tactics trade off: low block must cost attack, mentality must change bodies forward and rest-defence** | Dominant meta (+1.43 xGD); mentality is inert | M | `engine.js` `targets` 376–394 (scale box-guard by mentality; fewer attackers past halfway at low mentality), `decide` 649–651, `updLift` 306–317 (remove the shots-based lift or cap it at ±3%), counter `ctUntil` 281 |
| 2 | **Shot volume and location rebalance**: ~25 shots, ~35% from outside the box, SOT 34%, ~27% blocked | Biggest realism gap; drives SOT ×2 | M | `engine.js` 717, 725–727, 1000, 1009; re-fit `XGC` 116 afterwards |
| 3 | **Fix headers and crossing value** (target 15–18% header goals) | Crossing and target men are useless; "strikers miss easy chances" | S | `engine.js` 178, 994 (`nearK` for headers), 1121, 1123 `mult` |
| 4 | **Set-piece mix**: direct FK goals ×1/3; penalties up to ~0.3/match with handball penalties; corners 14.7 → 10 | Realism; free-kick specialists are overpowered | S | `engine.js` 1343–1347, 605–606, 1029, 1069, 1115, 1313 |
| 5 | **Possession football that works**: short passing must keep the ball and progress, possession spread sd ~10 | Owner wants felt tactics; tiki is −0.43 xGD | M | `decide` 672–690, `passProb` 784, press resistance |
| 6 | **Reduce determinism and fix home advantage** (r 0.72 → ~0.5, H/D/A → 45/26/29, 7+ goals ≤ 3%) | Upsets, drama and believable scorelines | M | `game.js` 262, `crowd.js` 19–21, `calcNorm`/`engAttr` scaling 300, shot dominance clamp |
| 7 | **Cut defensive errors** (0.46 → ~0.2 goals/match) and tie them to composure/decisions/concentration | Owner complaint; currently 15% of goals | S | `engine.js` 271–277 (`defErr`, `giftUntil`), 994 `giftS ×1.45` |
| 8 | **Late-game drama**: more goals after 75', AI chasing logic and subs with intent, fatigue bite | 76–90' is 18% vs ~23% real; feel | S | `fatigue` 534, `aiManage` 1388–1403 |
| 9 | **Smarter AI tactics**: pre-match counter-tactic against the user's shape; in-match reaction to score, xG and opponent line | Punishes metas; makes the user's choices matter | M | `world.js` 159–187, `engine.js` 1388–1403 |
| 10 | **Board 2.0: multi-year vision and secondary objectives** (youth minutes, wage ratio, style, cups, rival), board meetings to request budget | Long-term goals across seasons | M–L | `game.js` 76–87, 300–310, 374–392, 710–722, 753–766; `ui-world.js` club tab |
| 11 | **Finances rework**: remove `wages*0.62` income, add sponsor/merch/TV per matchday, monthly P&L plus forecast, wage-to-turnover cap, budget derived from projected income | Owner complaint on budgets; exploit | M | `game.js` 313, 384–385, 763; `world.js` 436–444; `ui-world.js` Finans tab |
| 12 | **Season narrative: awards, records, club history and rivalry weight** (player/young player/manager of the season, team of the season, Hall of Fame, derby intensity in the engine and board) plus **AI transfer sanity** (age and value-aware buying, cheaper young options) and a 10-season world-health test | Retention, memory and a believable market ("too old/expensive") | M–L | `world.js` 1 (promised), 419–445; `game.js` 710–752; `press.js` 9–22, `crowd.js` 21, `engine.js` `foul` 621; `transfer.js` 224–249, 295–330 |

**Suggested order:**
1. Items 2, 3, 4 and 7 together. They are one tuning pass on `doShot`, `resolveCross` and set pieces. Re-run `real.js` after it.
2. Items 1 and 5, measured with `tv.js`. Stop when no variant beats default by more than 0.35 xGD.
3. Items 6, 8 and 9.
4. Career work: items 10–12.

Acceptance tests:
- `real.js` with NM ≥ 100 matches the table targets within ±10%.
- `tv.js` with NM ≥ 75 passes the balance rule in section 3.

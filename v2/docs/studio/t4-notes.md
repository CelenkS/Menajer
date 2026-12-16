STATUS: USABLE — all T4 career systems run inside T1's real game loop on the real 670-club / 32.6k-player world. A full real season runs with 0 errors at 114 ms/day all-in. Career share: about 55–61 ms/day outside windows, about 91–95 ms/day on window days. A real-world Galatasaray save after a full season is 4.80 MB (target 5). Press, team talks and job-market news are context-aware, and no press question repeats within a season. Tests: 18 career tests pass (career-e2e 6, career-units 6, career-text 5, T1 game-career 1), plus T1's core.test 6. Round 3: staff market (act.hireStaff/releaseStaff via career staff.hireForUser/releaseForUser), fan feed (career/fans.js, sel.fanFeed) and scouting fog (reportView, auto scout pick) are done on the career side; the port wrappers are requested from T1.

# T4 Career Systems: notes for T1, T2, T5

Code: `v2/src/career/*.js` (28 modules). Tests: `v2/tests/career-e2e.test.mjs`, `v2/tests/career-units.test.mjs`, `v2/tests/career-text.test.mjs`, `v2/tests/career-staff-fans.test.mjs`. Balance harness: `node v2/tests/career-measure.mjs <seasons> <seed>`.

## 1. Integration (T1)
- `career.register(game)` wires daily/weekly/monthly processors and runs `initWorld` once. Hooks accept T1's `fn(W, ctx)` and also `fn(game, date)`. Weekly and monthly work is spread across days (id % 7, id % 28), so there is no Monday or 1st-of-month spike.
- `career.onMatch(W, ctx, payload)` is called per fixture. It is idempotent per fixture id and accepts the career row format or T1's compact MatchResult (`fromT1Result`).
- Season calls: `career.seasonEnd(W, ctx, finals)` and then `career.seasonStart(W, ctx)` (after promotion and relegation).
- Tables come from `career.setTable`, or are read straight from `W.comps[*].table`.
- Mail and news are T1-shaped. Mail has `pri / stop / actions / due / done / refs`. `refs` is an object `{playerId, clubId, offerId, …}`, not an array. News has `cat / imp / refs[] / country`.
- These mail kinds stop "Devam": transferOffer, transferReply, termsReply, jobOffer, board, contractExpiry, deadline, interview, promiseDue, sackedUser, medical.
- Player generation (youth intake, regens) delegates to T1 `world/gen-common.genPlayer`. CA is T1's `computeCA` scale: development changes attributes with T1 `POS_WEIGHTS`, then recomputes `p.ca = computeCA(p)`.
- Country windows and rules come from `W.countries[code].windows` and `.rules` (T1 shape).
- Listing flags are mirrored to `p.ext.career.listed / loanListed` for T1 `searchPlayers`.

## 2. Actions (T5 → `dispatch(game, type, payload)`; registered by importing `src/career/api.js`)
Transfers:
- `transfer.bid {pid, fee, instalments:{n,upfront}, addons:[{k,n,amount}], sellOn:{pct,profitOnly}, buyBack:{fee,months}}`
- `transfer.loanBid {pid, loan:{until, wageShare, fee, option:{fee}, obligation:{fee,apps}, recall}}`
- `transfer.revise {offerId, changes}`, `transfer.acceptCounter {offerId}`, `transfer.withdraw {offerId}`
- `transfer.startTerms {offerId}` returns `{talk}`, then `contract.propose {talkId, offer:{wage, years, role, release, signingBonus, appsBonus, goalBonus, loyaltyBonus}}` until `talk.status === 'accepted'`
- `transfer.finishTerms {offerId}` (wage budget check → medical), `transfer.medical {offerId, choice:'proceed'|'renegotiate'|'withdraw'}`
- `transfer.respond {offerId, action:'accept'|'reject'|'counter', counter}`, `transfer.list {pid, transfer, loan, fee}`
- `loan.triggerOption`, `loan.recall`, `transfer.buyBack {pid}`
- `deadline.hour {}`: live deadline day, 12 "hours". Returns `{hour, time, feed, closed}`. The morning hours run in the day tick; hours left unplayed are finished automatically the next morning.

Contracts and people:
- `contract.open {pid, kind:'renew'|…}`, `contract.setRole {pid, role}`
- `player.talk {pid, topic, option}`, `promise.make {key, pid, extra}`

Scouting:
- `scout.assign {scoutId, kind:'player'|'region'|'comp'|'nextOpp'|'focus', target, filters, days}`
- `scout.cancel`, `scout.trip {country, pids}`, `scout.toggleShortlist`, `scout.saveSearch`, `scout.deleteSearch`

Training and youth:
- `training.setSchedule {schedule[7][3]}`, `training.setIntensity {intensity}`, `training.setAuto {auto}`, `training.setIndividual {pid, focus, intensity}`
- `youth.promote`, `youth.mentor {youngId, seniorId}`

Staff:
- `staff.hire {personId, terms}`, `staff.release`, `staff.assign {assign:{area:[ids]}}`

Board, jobs and press:
- `board.meeting {request}`, `finance.shiftBudget {toWagesWeekly}`
- `job.apply {clubId}`, `job.respond {offerId, accept}`
- `press.open {phase, fixture}`, `press.answer {q, a}`, `press.skip`

Selectors: `import { sel } from '../career/api.js'`. There are 42 read functions, including askingPrice, interest (meter + reasons), wageDemand, offers, describeOffer, talk, talkPreview (live acceptance meter), window, deadline, rumours, scouts, report, attrRange/caRange/paRange (fog), search, presets, opposition, trainingWeek, devExplain (the "why" of growth), medical, staffEffects, staffCandidates, staffCompare, dressingRoom, hierarchy, suggestXI, happiness, talkOptions, promises, board, finance, forecast, vacancies, jobChance, jobOffers, managerProfile and teamModifiers (T2 hook).

## 3. Measured balance and performance

### 3a. Sandbox (6 leagues, 118 clubs, seed 11, 5 seasons, AI only): `node v2/tests/career-measure.mjs 5 11`
(Final run after the academy-contract fix: the free-agent row and squad sizes 23/22/20/20/19 min are from it. The other rows are from the run before it and match within ±1.)

| metric | 2026 | 2027 | 2028 | 2029 | 2030 | target |
|---|---|---|---|---|---|---|
| sackings (118 clubs) | 31 | 28 | 24 | 33 | 40 | TR1 4–8/18, EN1 4–8/20 ✔ |
| squad size on Sep 15 (min / p50 / max) | 23/25/29 | 22/25/29 | 20/25/28 | 20/24/27 | 18/23/27 | 20–28 (one club at 18 in 2030) |
| avg fee by club tier, big / mid / small (€M) | 24.5 / 2.4 / 0.33 | 43.6 / 3.6 / 0.14 | 80 / 5.3 / 0.07 | 62 / 2.4 / 0.10 | 88 / 3.0 / 0.05 | scales with club size ✔ |
| 30+ signings for >€1M (big / mid / small) | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 2/0/0 | small and mid 0 ✔ |
| share of big-club signings aged 30+ | 0% | 0% | 0% | 9.8% | 17.9% | was 5.6 → 41.6% before the age cap ✔ |
| foreign-limit violations (TR) | 0 | 0 | 0 | 0 | 0 | 0 ✔ |
| injuries per club-season | 13.0 | 13.0 | 13.0 | 12.9 | 13.0 | 10–20 ✔ |
| youth intake (players / mean best PA / golden) | 5.2 / 151 / 1 | 5.3 / 155 / 4 | 5.3 / 152 / 4 | 5.4 / 153 / 3 | 5.3 / 148 / 1 | ✔ |
| young (≤20) CA growth per season (median / p90) | 7 / 13 | 8 / 15 | 9 / 15 | 9 / 15 | 9 / 15 | no runaway ✔ |
| **top end: best-XI level of top 10 clubs** | 184.9 | 184.4 | 183.8 | 183.0 | 183.0 | stable (−1%) ✔ |
| **top end: mean CA of best 100 / best 1000 players** | 186.9 / 167.0 | 187.0 / 166.5 | 187.2 / 166.1 | 187.2 / 165.1 | 186.8 / 163.6 | best 100 flat ✔; best 1000 −2% |
| **free agents on Sep 15 / at season end (Jul 1)** | 29 / 82 | 35 / 200 | 74 / 246 | 89 / 462 | 123 / 443 | no pile-up ✔ (was 146 → 892 and growing) |
| players in world | 4415 | 4639 | 4562 | 4657 | 4598 | stable ✔ |

- Peak age: median 27 (IQR 26–28) over 850 careers ✔.
- Average CA of all players goes 121 → 113. This is a population-mix effect: there are more academy players and the start world has no youth layer. The top end does not drift (see the rows above).
- Sandbox day: average 18 ms, p95 53 ms.

### 3b. Real world through T1's loop (Kasımpaşa, seed 9, Jul 1 2026 → Jul 2 2027, auto quick-match): `scratchpad/t4seasons.mjs`

| snapshot | top-10 best XI | median club best XI | best 100 / 1000 CA | free agents (median age / CA) | players |
|---|---|---|---|---|---|
| 2026-07-01 | 176.7 | 125.4 | 179.0 / 163.6 | 320 (28 / 97) | 32655 |
| 2026-09-20 | 176.9 | 125.5 | 179.1 / 163.7 | 2268 (24 / 81): one-off, oversized generated squads cut on deadline day | 32543 |
| 2027-01-19 | 177.0 | 125.5 | 179.4 / 164.1 | 518 (25 / 99) | 30809 |
| 2027-07-02 | 176.9 | 125.0 | 179.8 / 164.6 | 2573 (23 / 98): normal summer expiry market | 29920 |

Other real-world results:
- 2034 transfers in the season and 0 errors.
- Big clubs (rep ≥ 70) made 446 signings. 21 of them were aged 30+, and 7 of those were paid moves over €1M (1.6% of big-club signings). Small clubs paid over €1M for a 30+ player 0 times in 45 signings.
- 2402 free agents dropped out of football during the season.
- The population falls by 8% in the first year. That is the generated 25–49-player squads normalising toward the 28 cap. The sandbox shows a steady population after that.

### 3c. Day-tick cost, real world (`scratchpad/t4perf.mjs`, career hooks timed inside T1's loop, wall ms/day)

| period | career total | AI transfers | development | training | others | whole day incl. T1 matches |
|---|---|---|---|---|---|---|
| before this round, Jul 1 → Sep 12 (window) | 214 | 65 | 35 | 30 | 84 | ~240 |
| now, Jul 1 → Sep 12 (window) | 91–95 (136 at load 8) | 31–33 | 21 | 13 | 26 | 105–114 |
| now, Oct 1 → Nov 22 (no window) | 55–61 | 0.5 | 20 | 12 | 23 | 79–89 |
| now, full season Jul → Jul, all-in | – | – | – | – | – | 114 |

- **Verdict:** the ~80 ms target is met outside windows. On window days the career share is still about 90–95 ms. The 150 ms budget is met everywhere.
- Every number was taken on a shared 4-core box at load 5–8, so the same code varies by up to ±40% between runs.

**How the cost came down:**
- **Level of detail.** Clubs outside the user's country:
  - train every 3rd day, and always on the day before a match;
  - develop every 4th week;
  - update morale every 3rd day;
  - re-evaluate morale factors and dynamics every 3rd week.

  The skipped steps are folded in with a factor k, so the expected values are unchanged. The user's country runs at full detail.
- **AI transfer budget.** At most 40 AI club turns a day for clubs abroad, taken from a rotating start. This spreads the opening rush, which used to cost 240 ms on Jul 1. The user's country and deadline days are never throttled.
- **Resting clubs.** A club that bought comes back after 2 days, a club that found nothing after 6, a club with nothing to do after 9, and a club that has finished its window after 30.
- **Caches:**
  - weekly team level and slot rank (keyed by squad signature);
  - free-agent index;
  - injured-player set;
  - loaned-player walk via `loanedOut` lists;
  - cached id shards for monthly-sliced work (`idShard`);
  - memoised date numbers;
  - per-club youth set, wealth factor and focus weights in development;
  - the explanation object is built only when it is shown.

## Loan field (resolved with T1's schema)
- The active loan lives only on `p.con.loan`, which has T1's fields `{fromClubId, until, wageShare, fee, option (buy fee or null), obligation (bool), recall (bool)}`. T4 adds `{toClubId, since, apps, offerId, obligationApps, obligationFee, convert, obligationDone}`.
- `p.clubId` is the borrower. `p.loan` is gone, and old saves are converted once in `initWorld`. Helper: `loanOf(p)`. Renewals keep an active loan.
- Regression test: career-e2e "loan lives on con.loan". It was watched failing on the old code.

## Free-agent flow (new)
- **Monthly dropout** (`career.faDropout`):
  - Players below the weakest clubs' level (P10 best XI − 15), except young prospects, leave at 50% a month after 4 weeks.
  - Others leave after 3 months without a club, at 12–40% a month by age.
  - Players with CA ≥ 140 wait longer.
- **Academy releases:**
  - Only real prospects enter the market: PA ≥ max(level − 10, 120) and CA ≥ 75. The rest leave football.
  - Academy contracts roll over at Jun 30 for AI clubs, so youth are no longer dumped by contract expiry.
- **Lower-league absorption:** clubs with rep < 55 and fewer than 26 players also sign bargain free agents (CA ≥ their level − 5) or young prospects (≤ 21, PA ≥ level), one a week.
- **Big clubs:** may sign a free agent at most 2 years above their age policy (was 4).

## Save size (T1 request, round 2)
- **devHist:** the full 12-month history with its "why" is kept only for players the user can see in detail: his squad and academy, players he has loaned out, his shortlist, and players his scouts know well (knowledge ≥ 0.5). Everyone else keeps a single row `{m, d}`.
- **`lastWhy`:** kept only for those visible players.
- **atx removed:** development now samples whole attribute points with probability equal to the fractional change, so the expected change is exact and no per-player state is needed. The rng comes from the seeded stream. Old saves drop `atx` on the player's next development step. The unit test (asked +4 CA → mean 3–5) still passes.
- **Mentoring:** now gives +1 determination with a 20% chance a month instead of storing a fractional value.
- **Smaller defaults:**
  - `p.happy` is created on first use;
  - the factor breakdown `happy.f` is kept only for the user's squad;
  - `happy.target` is rounded to 0.1.
- **Measured** (`scratchpad/t4save.mjs`, real world, Galatasaray, Jul 1 2026 → Jul 12 2027, T1's `packSave`): **4.78–4.80 MB** (two runs), down from T1's 6.9 MB worst case.
  - Remaining career cost: devHist 0.04 MB, happy 0.05, `pt` 0.16, W.career 0.03, W.transfers 0.07, news + inbox 0.06.
  - atx and lastWhy are about 0.

## Press conferences, team talks, news (owner priority)
- **Checked against `src/text/script-tr.js`.**
  - Its pools were small: 156 question phrasings and 259 answers.
  - Several situations had no topic at all: a player unhappy about minutes, a losing run that continues, the week after a big result or a late winner, board ultimatums, injury crisis after a result, and rumours after a match.
  - The career layer never set the flags `rumour`, `starSlump`, `contractStandoff`, `late` or `comeback`.
  - It also passed the DSL string instead of the parsed effects to `apply()`, so answers had no effect. That is now fixed.
- **`career/lines-tr.js`** registers new content into `Script.data` without editing script-tr.js:
  - 14 pre-match topics: sureSikayet, seriMaglubiyet, agirYenilgiSonrasi, buyukGalibiyetSonrasi, sonDakikaSonrasi, baskanBaskisi, taktikSorusu, macOnemi, haftaninGundemi, rakipAnalizi, kadroDurumu, hedefSorusu, deplasmanZorlugu, evSahibi.
  - 13 post-match topics: sureSikayetPost, seriSurdu, kotuSeriSurdu, sakatlikKriziPost, baskiAltindaGalibiyet, soylentiPost, macAnaliziG/B/M, golcuSorusu, siradakiMac, taraftarSorusu, haftaninMaci.
  - 7 job-news templates.
  - Totals are now 296 question phrasings, 399 answers and 654 news templates.
- **Context (`press.buildCtx` / `matchFacts`):**
  - derby;
  - form runs, and a run that has just ended;
  - big win or big loss;
  - late decisive goal at 85'+ and comebacks, read from T1's compact events;
  - red cards, hat-trick, scorer, in-match injury, young player shining;
  - injury crisis (≥ 4 key players out);
  - a transfer rumour about one of our players in the last 3 weeks;
  - board pressure (ultimatum or confidence < 22);
  - an unhappy player (playing-time factor ≤ −5, or a transfer request over minutes);
  - star slump, contract standoff;
  - last week's result, next opponent, attendance.

  Each player-specific topic gets its own player, so `pl` effects hit the right person.
- **No repetition:**
  - `W.career.pressSeen` keeps every question asked this season. Names and numbers are masked, so the same template against another opponent still counts as a repeat.
  - The text library's own no-repeat memory is saved in `W.career.scriptHist`.
  - Measured on 3 sandbox seasons: 0 repeated questions.
  - Each conference asks 2 pre-match questions, or 3 when there is a story, and 2 post-match questions (3 for a derby).
  - About 3–7 of 34 pre-match conferences late in a season get only one question rather than repeat one.
- **Balanced effects:** the test checks that every new answer either costs something somewhere or is modest (≤ +6 total), and that the spread within one question is ≤ 16.
- **Team talks (`career/teamtalk.js`):**
  - Script.locker situation keys for pre-match, half-time and full-time, with per-player reactions by personality, rating and morale.
  - Morale changes are real (×0.8).
  - The same speech fades when repeated: ×1/(1 + 0.35 × uses in the last 6 talks).
  - Harmony, board and fan effects come from the option.
  - Match hints are stored for T2 (`W.career.talkHints`) and exposed as `dynamics.teamModifiers().talk`.
  - Action: `teamTalk.give {stage, option, fixture?, extra?}`. Selector: `sel.teamTalkOptions(W, stage, fixture, extra)`.
- **Match news** for the user's club now uses the post-match context, so late winners and comebacks are reported correctly.

## Manager job market news feed
- **Vacancy:** a `news.jobs.vacancy` story when a club opens a vacancy.
- **Shortlist:** after 3 days the press publishes the club's shortlist, made of the top 3 by the club's own candidate score, so the names are realistic. If the user's manager fits (score > 0.25, 70% chance), he is put on the list and a "linked" story runs: `linkedUser`, or `linkedUserFree` when he is unemployed.
- **Frontrunner:** two days before a big club decides, a frontrunner story.
- **Sackings:** "X sacked" uses the existing news.board.sacked.
- **Monthly rumours** (`career.jobRumours`):
  - The user is linked to a vacant club, or to a club whose manager is under pressure. It must be a club he can actually reach (reputation, licence) and at least 3 reputation points above his current club.
  - The chance is 12% + 5% per recent win, or 30% when unemployed.
  - One AI manager in the user's country is linked to a shaky bigger club.
- **Measured** (test, 12 months): a rep-20 manager is linked only to clubs below rep 50. A rep-80 manager is linked upward.
- Links are kept in `W.career.userLinks` (`sel.jobLinks`).

## Staff market, fan feed, scouting fog (round 3, for T5)
**Staff market** (`career/staff.js`): `offer(W, clubId, pid, terms)` is the person's answer without side effects; `hireForUser` / `releaseForUser` act on the human's club; `marketRows` feeds the UI table. Actions `staff.hire` {personId, terms} and `staff.release` {personId} use them. Selectors: `staffMarket(W, role)`, `staffOffer(W, pid, terms)`, `staffRoom(W)`.
- Acceptance: interest = 0.6 + (pull − need)/40, with pull = 0.8·club rep + 0.2·manager rep and need = 4.2·quality − 10. Staff out of work for a long time are a little less choosy (up to +0.15). Below 0.25 they refuse ("daha büyük bir kulüpte çalışmak istiyor" / "projesini yeterli bulmuyor"). Between 0.25 and 0.6 they ask up to 36% over their normal demand.
- Board limits per role come from `limits(club)` (unchanged). The board's staff-wage room is about 16% of the weekly wage budget + 1,500 €, and never below the current staff bill. The club must hold 8 weeks of the wage in cash. The wage offered must be at least 90% of the ask. Contract length is 1–4 years (default 3 for quality ≥ 14, else 2).
- A hire re-runs the coaching-area auto-assignment, posts a news item and a fan voice, and changes effects at once. A release pays 50% of the remaining contract.
- Real effects, consumed: physio → `injuryDays`/`reinjury` (injuries.js); fitness → `recovery`, `injuryRisk`, physical training (and T2's engine reads the fitness coach); set-piece coach → `spFamiliarity` (training.js) and `setPiece` (dynamics → T2) plus T2's set-piece delivery; GK coach → `train.gk`; assistant → `tacFamiliarity` and advice quality; scouts → `scoutSpeed`.
- Real world, start of 2026/27:
  - Galatasaray (rep 85): 25 of the top 150 free staff are willing; the other 125 are blocked by role limits, because the generated staff already fill or exceed several limits.
  - Kasımpaşa (rep 63): 71 of 150 are willing. Releasing a physio cost 179,893 €. Hiring the best willing physio moved injury days from ×0.942 to ×0.755.
  - `marketRows` over 150 rows takes 33–56 ms. It calls `compare` per row, so the UI should call it on screen open, not on every render.

- Round 3b (T1 port test):
  - Cash is no longer checked. A club in the red hires inside the staff-wage room, with a board `warning`.
  - Roles where a generated club exceeds its limit are grandfathered (`club.staffGrand`, set at init and each season start, migrated once for old saves). The extra slot shrinks as people leave.
  - Tests 6–7, both watched failing against the old code.

- Round 3c, T1's `finance.loan` = {principal, rate, until}:
  - Monthly interest ('interest') and an equal repayment ('loanRepay') reach 0 by `until`, then `loan = null`.
  - New helpers: `loanMonthly`, `totalDebt` and `inRed`, all in the finance summary; the forecast includes the loan.
  - Board: the loan counts at 30% in the budget squeeze, and a loan above 0.6 × revenue costs 1 board confidence a month.
  - Test 8 (watched failing without servicing).

- Round 3d: every career message, mail and news item formats money with `util.eur`/`eurWk`, the same short form as the UI's `fmt.money` (€617B, €12,5M, €45B/hf). Career's `para()` returns it too. No raw `toLocaleString` money is left in career.

- Round 3e, deadline day (T5 bug: 8 live hours, 0 deals in England):
  - Cause: by 1 Sep almost every club in the country is at the 28-player cap or out of need, so `clubStep` did nothing, and each club got only one turn a day.
  - New `deadlineMove`, used when `clubStep` does nothing, in this order:
    1. a young surplus player goes on loan to a smaller club in the same league or one tier down that would play him (the parent club pays more of the wage);
    2. a listed senior is sold at around his ask;
    3. a panic buy from 14:00, which accepts up to 2.4× value and poaches starters (before 18:00 only for a real need).
  - Listed players accept a step down (`aiTerms` relax).
  - Clubs come back more often as midnight nears. Each club gets at most 2 extra moves, 3 after 18:00.
  - Real virtual world, seeds 5 and 8 (England): 88–91 deadline-day deals (loans 42, transfers 39–42), of which 53–54 involve the user's league. Every late hour has deals (4–11). About 12 ms per hour.
  - Test 9 was watched failing (0,0,0,0,0,0,0,0) without the change.

**Fan feed** (`career/fans.js`, new): posts are made after each user match (onMatch) and by the daily hook `career.fans` (order 99).
- Daily-hook triggers: pre-season / new-manager voices, transfers in and out (from `W.transfers.log`), the day before a match (derbies get 2), a long injury to the best player, and a window 10 days from closing with no signing.
- What a result triggers: a main result voice (derby / late winner / big win / away win / draw / loss / big loss). After a bad result:
  - `boo` at home or after a heavy defeat;
  - `protest` when mood < 35, on a losing run, after 5+ games without a win, or with confidence < 35 and mood < 55;
  - `managerOut` when mood or confidence < 30, or 6+ games without a win;
  - `boardOut` when mood < 25, or the window is open with no signing and both mood and confidence are low;
  - `loseStreak`;
  - a 55% chance of a `patience` voice.
  
  Good results add `winStreak`, `managerPraise`, `topScorer` and `cleanSheet`. The table adds title or relegation voices. A derby loss brings a rival `rivalTaunt` (posted from a rival handle).
- Lines that mention relegation or the title only appear when the table supports them. No line repeats within a season (a hash set in `W.career.fanFeed.used`). The feed keeps 40 posts.
- 112 new fan lines are in `lines-tr.js` (boo, protest, boardOut, patience, win and lose streaks, awayWin, quietWindow, starSold, staffHire, topScorer, cleanSheet, plus more win, draw, loss, preMatch and bigWin lines), on top of Script's ~140.
- Measured over a full sandbox season (3 seeds): 117 / 124 / 121 posts, 0 repeats, 14–17 post types. The angry share follows the season: 29, 26 and 49 angry posts. The weakest form had the most anger.
- Before the no-repeat rule, 18–22% of the posts were repeats, mostly preMatch. The test was watched failing against that (106 unique of 132).
- Cost on the real world: 1.4 ms/day.

**Scouting fog**:
- Assignments are actions (`scout.assign` {scoutId?, kind, target, filters, days}). With no scoutId, `pickScout` chooses a free scout first, then the one finishing soonest, then the best judge for the target's country. It no longer silently drops another scout's running job.
- A player job stores `knFrom`, and the report carries it. `reportView(W, pid)` (selector `reportView`) returns the stored report plus the live fog: `at` {k: n | [lo,hi] | null} (T5's `attr()` input), CA/PA ranges, `kn`, `width`, `fog {hidden, ranged, exact}` and `stale`.
- Tested on a foreign player: all attributes hidden at the start. After the job, knowledge rose by more than 0.4, the ranges narrowed step by step and always held the true value, and none stayed hidden. After 95 more days the knowledge faded, the width grew and the report was marked stale.

## Ability / potential stars relative to the viewer's club (round 4, league-spread follow-up)
Code: `career/stars.js`. Selectors in career/api.js: `sel.stars(W, pid, viewerClubId?)` and `sel.starsMany(W, ids, viewerClubId?)`. The port wrappers are requested from T1.
- **Reference level R** (CA units): R = 0.75 · (club best-XI level − 4) + 0.25 · average best-XI level of its league.
  - The best-XI level is `teamLevel`: best GK + top 10 outfield players, cached weekly.
  - The −4 puts 3★ at a regular starter rather than at the XI's average.
  - Without a club, R is the average of the user's home top league.
- **League spread factor:** f = clamp(10 / sd of the league's best-XI levels, 0.85, 1.5). A flatter league gets a tighter scale; sd 10 is about the median league.
  - Examples: Süper Lig sd 12.2 → f 0.85. TR 1. Lig → f 1.11. Virtual England 1 sd 8.1 → f 1.23.
  - f stretches only the upper side. The 3★ anchor and everything below it are unchanged, which keeps the order between viewers.
- **Mapping**, with x = CA − R, rounded to half steps between 0.5 and 5:
  - x ≥ 0: 3 + 2·tanh(f·x/15). With f = 1: 3.5★ at +4, 4★ at +8, 4.5★ at +12, 5★ from about +19.
  - x < 0: 3 + 2.5·tanh(x/42). 2.5★ at −10, 2★ at −15, 1.5★ at −25, 1★ at −40, 0.5★ from about −70.
  - Round-4 values were 18 above and no f. Flat squads then topped out at 3.5★.
- **Fog** (the user's knowledge):
  - Ability: the `caRange` in stars.
  - Potential: the scout report if there is one; otherwise a stable range around the true PA. The range's width is (1 − kn) · 70 · (1.3 − best scout judging-potential / 33), plus 6 below kn 0.7, and it always contains the truth.
  - Potential is never shown below ability. Own players are exact.
  - Scout-report stars use the same mapping and factor. The shortlist filter is cur ≥ 3 / pot ≥ 4. Grades are unchanged.
- **Speed:** `starsMany` takes about 0.9 ms per 200 rows.

Measured at career start, 2026/27. The viewer is the user, so own squads are exact.
- "Own squad" includes registered teenagers.
- Probe = the 4th-best player of (top club / mid club / 2nd-tier club), seen by each viewer.

| world | viewer | club | XI lvl | R | n | min–max | median | histogram | probe A / B / C |
|---|---|---|---|---|---|---|---|---|---|
| real | top | Galatasaray | 166 | 156 | 32 | 0.5–5 | 2.5 | 0.5:3 1:4 1.5:4 2:5 2.5:2 3:3 3.5:2 4:4 4.5:4 5:1 | 4.5 / 2.5 (2–3) / 1 (0.5–1) |
| real | mid | Alanyaspor | 135 | 133 | 32 | 1–4 | 2.5 | 1:3 1.5:5 2:3 2.5:9 3:7 3.5:2 4:3 | 5 / 3.5 / 1.5 (1–1.5) |
| real | 2nd tier | Vanspor FK | 101 | 98 | 25 | 2–4 | 2.5 | 2:3 2.5:11 3:3 3.5:6 4:2 | 5 / 5 / 3.5 |
| virtual | top | Calderton Town | 181 | 174 | 32 | 0.5–4.5 | 3 | 0.5:5 1.5:3 2:3 2.5:3 3:5 3.5:4 4:4 4.5:5 | 4.5 / 2 (1.5–2.5) / 1 (0.5–1.5) |
| virtual | mid | Ellerley Town | 162 | 159 | 27 | 0.5–4 | 2 | 0.5:4 1:3 1.5:2 2:5 2.5:2 3:3 3.5:7 4:1 | 5 / 3.5 / 1.5 (1–2) |
| virtual | 2nd tier | Glenfield Rovers | 123 | 120 | 28 | 1–4.5 | 2.5 | 1:2 1.5:5 2:4 2.5:8 3:2 3.5:3 4:1 4.5:3 | 5 / 5 / 4 |

- **Targets:**
  - Best own player is 4–5★ in all 6 cases (before: 3.5★ at Vanspor and Ellerley).
  - Top real club: one 5★ player (Galatasaray), so no saturation.
- **Weaker viewer, more stars:**
  - Checked over 72,666 (viewer pair × CA) combinations on the real world, with the second club clearly weaker (≥ 3 CA lower R).
  - Same country: 0 violations in 5,874.
  - Across countries: 185 (0.25%), each half a star, where the weaker viewer sits in a much wider league. Before the upper-side-only rule it was 3.2%.
- **Foreign players:** 84–98% show a potential range, 1.4–1.6★ wide. Potential below ability: 0.
- **Sandbox (120 clubs):** every club's best player is ≥ 4★ and no club has more than three 5★ players. With the old scale, two clubs topped out at 3.5★; that test (6) was watched failing.
- Tests: `tests/career-stars.test.mjs` (6 tests).

## 4. Competitor checklist (FM24 and earlier, FM26, WLF) → Menajer 26 career systems

| competitor feature / complaint | our implementation | status |
|---|---|---|
| FM AI squad building (hoarding, ignored needs and foreign limits) | ai-squad.js: slot needs (depth / quality / succession / upgrade), per-slot cap, foreign limits, age policy by club size, surplus listing, U21 loans, cheap releases on deadline day, free-agent refills | done, measured |
| Rival bids on your targets (FM24) | maybeRival, rivalAwareDecision, shortlist alert mail | done |
| Deadline Day (FM24; dropped in FM26) | live hourly deadline day (`deadline.hour`) with feed | done (UI needed) |
| Clause set: instalments, add-ons, sell-on, buy-back, loan option and obligation, wage split, recall | transfers.js offers, add-on progress, sell-on payouts, buy-back trigger | done |
| Medical with renegotiate or walk away (WLF) | injuries.medical + transfers.medicalDecision | done |
| Live acceptance meter, at most 3 rounds, readable reasons | contracts.evaluate / preview / propose (Script nego lines) | done |
| Intermediaries and agents pitching players | agents.js monthly pitching, mandates (giveMandate / mandatesDaily) | done |
| U21 loan cap, squad max, foreign max | config RULES + T1 country rules | done |
| Fee + wages total-cost view | findTarget total cost; finance.forecast | partial (UI card needed) |
| 5-year amortisation of fees | not modelled (cash with instalments instead) | gap |
| Exile bids | not implemented | gap |
| Scouts with judging ability and potential, region knowledge, ranges that narrow | scouting.js knowledge 0..1, attr / CA / PA ranges (unit-tested to contain the truth) | done |
| Manager scouting trip (WLF) | scouting.managerTrip | done |
| Analyst opposition report | scouting.oppositionReport | done |
| Recruitment focus that returns nothing (FM26 bug) | focus assignments always return the best matches | done |
| Every staff role has a visible effect; staff impact panel; candidate compare | staff.effects / effectLines / compare (10 roles) | done |
| Coaching licence ladder (fictional) | config LICENCES, jobs licence gating, step every 2 seasons | done |
| Training with clear cause and effect, no injury clusters | training.js sessions, intensity, auto plan around matches, rolling team points; development "why" history | done |
| Youth intake day, golden generation, mentoring (FM20/24) | youth.js intake (4% gem, 3% golden), mentors, promotion | done |
| Club Vision (FM20), board confidence, sackings | board.js expectations, vision objectives, monthly drift, patience by country, bad-run sackings | done, measured |
| Job market: approaches by reputation, gradual rise | jobs.js needRep, licence, approaches, applications, interviews, offer log | done, measured |
| Promises as time-boxed cards with progress | promises.js with reminders, injury pause, trust | done |
| Dynamics: leaders, groups, harmony, a fix path for every problem | dynamics.dressingRoom (fix paths), morale.talk | done |
| Repetitive press (never fixed) | press.js context-built conferences from script-tr, skippable | done (pool size depends on script-tr) |
| AI rotation and substitutions (never fixed) | dynamics.suggestSubs / suggestXI exposed; rotation is T2's | handed to T2 |
| No wage-derived income, realistic finances | finance.js gate, TV, prize, merit, sponsor, merch; unit-tested | done |
| Broadcast and sponsorship economy (WLF) | TV equal share + merit + prize; sponsor line | partial (no negotiation) |
| International and national-team management (FM24) | not in T4 scope | gap (roadmap) |
| Individual player targets (FM24) | not implemented | gap |
| Life simulation (WLF; optional) | not implemented, intentionally | out of scope |

## 5. Gaps and requests
- **Window-day cost** is about 90–95 ms against the ~80 target.
  - Next step: an incremental per-slot transfer index; the weekly full rebuild costs about 30 ms.
  - Or lower `FOREIGN_STEPS` from 40 to 30. That costs about 10% of foreign transfers; already 2034 per real season.
- **Depth drift:** the best 1000 players lose about 2% over 5 sandbox seasons, while the top 100 and top-club levels are flat. The youth PA spread was widened from 18 to 20 to feed the tail. Re-check after 10 seasons.
- **First real season:** 8% fewer players, and 2.3k free agents on Sep 20. Both come from the generated oversized squads.
  - T1 request still open: move extras into youth or reserves at generation.
- **T1:** loan field resolved (see the request note). No open blocker.
- **T5:** build the deadline-day screen on `sel.deadline` + `deadline.hour`, and the deal card on `transfer.bid` + `sel.describeOffer` + `sel.talkPreview`.

## Round 5: tactical familiarity per area, IP/OOP role familiarity, training progress
Files: `src/career/familiarity.js` (new), `src/career/progress.js` (new), and changes to training.js, index.js, dynamics.js, api.js. Test: `tests/career-familiarity.test.mjs` (7 tests).

**Model**
- 12 team areas, using T5's ids: mentality, passing, tempo, shapeIn, shapeOut, press, engage, line, buildup, chances, transition, setpieces. Each depends on named tactic options (AREA_DEF).
  - shapeIn is keyed by `ipFormation ?? formation`; shapeOut by `formation` (design ip-oop-roles §5).
- Player roles form a 13th area: the XI's mean role fit.
- Memory is kept per option setting (signature): each area remembers up to 5 setups. Switching saved tactics, or going back to an old setting, restores the remembered value, so there is no per-slot key.
- A new setting is seeded from the closest remembered setup: `v' = 20 + (v − 20)(1 − loss)`, `loss = min(.9, .1 + .7·dist)`.
  - Example: press Orta→Yüksek from 82 → 53.
  - Bigger jumps drop more. A formation distance comes from the engine's slot geometry.
- Growth: `B·units·staff·mind·intensity·(1 − v/ceiling)`.
  - Units come from session units (tactical, matchPrep, setpiece, plus a little from attack/defence/technical/teamBond/physical) and from match units.
  - Staff: assistant (set-piece coach for set pieces), 0.55 + q/22.
  - Mind: the XI's decisions, teamwork and adaptability.
  - Ceiling: 84 for average staff and squad, up to 99.
  - Decay applies when an area is unused; the floor is 50% of its peak. A new manager costs loss .3 on every area.
- Player level (user's club):
  - an understanding ratio per area: established players 0.8–1.02, new signings 0.3–0.8 from adaptability and decisions;
  - IP and OOP role familiarity `p.roleFam`, using design §5.2:
    - start value: `max(25 + 30·posFit, best similar known role × SIM)`;
    - +gain from tactical/matchPrep sessions and matches of ≥ 30 min;
    - −0.5 a week when unused, with a floor of 50% of the peak;
    - migration: 70 + 10 × years at the club.
  - Legacy role/duty is mapped through the design's LEGACY_MAP until T2's v2 slots exist.
- AI clubs keep only the 12 collective numbers (LOD; about 0.5 KB each).
- Old two-number fields `t.fam.tactical/setpiece` and `teamModifiers.tacticalFam/setPieceFam` are kept (derived). `teamModifiers` now also has `familiarity` and `famMul`.

**Differences from the design's numbers**
- The design suggests +4 per match and +2–5 per training week. That is too slow for the coordinator's 4–8-week target (about 10 weeks to İyi). I kept the design's structure (shapes per formation, role rules, floors, migration) but calibrated growth to the target.
- The transition "debt" factor is not applied: debt is an engine concept, so I need T2 to expose it first.

**Measured (sandbox, 4-2-3-1 → a fully new 3-5-2 setup, weeks to İyi ≥ 65)**

| Assistant / set-piece coach | Weeks |
|---|---|
| q5 (weak) | 9.3 |
| q10 (average) | 6.4 |
| q15 | 4.9 |
| q20 | 3.9 |

- These are the final numbers with the ceiling in place: B 3.4, seed 7. Earlier runs on seeds 3/7/11 differed by ≤ 0.3 weeks. The test runs seeds 7/11 and checks that 28–56 days hold.
- A new tactic starts at 42–43 (Vasat). Established clubs settle at 83–93 after a season, so not every club sits at 100.
- Performance: `training.daily` all clubs ≈ 1.7 ms; sandbox ≈ 20 ms/day in total.
- Save size: `W.career.prog` 33 KB after 200 days (cap 156 weeks); user `fm` ≈ 6 KB.

**Session limit**: `setSchedule` rejects more than 3 sessions a day (I watched the test fail with the old slicing code). The auto plan never goes above 3; checked over 120 days for all clubs.

**Engine**: `engineFamiliarity` shape is in requests/t2.md. T1 has to pass it (requests/t1.md); until then the engine gets nothing new.

## Round 5b: familiarity starts low in a new career (user rule)
- **On taking over** (new career or job change), the squad knows the previous manager's setup (`managerTactics`: his style plus deterministic personal details) at 48–55% per area.
  - The user's tactic is seeded from that setup by distance, with loss .15 + .75·dist and floor 15.
  - "Churn" adds a further loss: −3.5% per area changed in the last ~2 weeks, at most −50%. So changing the system, or changing often, keeps familiarity low.
  - Players keep the roles they played for the previous manager (50 + 4/yr, max 62). A role a player has never played starts at "Yeni" (≤ 38: 15 + 20·posFit, or 80% of a similar known role, capped).
- **Growth** (B = 6, ceiling ≈ 98 for average staff and squad):
  - within a day, a second session on the same area adds a third as much;
  - a player back from an injury of ≥ 28 days loses 5% of his understanding (10% after 90 days).
- **Measured, sandbox, default 4-2-3-1, average staff (q10), normal auto training plus matches** (`scratchpad/t4dist.mjs`, `t4new.mjs`):

  | | day 1 | 6 weeks | İyi (65) | Tam uyum (92) |
  |---|---|---|---|---|
  | 13 clubs | 28–43 (12 of 13 under 40; 43 is a club whose previous manager also played 4-2-3-1) | 69–79 | 3.9–5.3 weeks | 12.3–13.9 weeks; never in one low-mind squad, which settles at 90 |

  Curve, club 1005 seed 7, by week:

  | Week | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 10 | 12 | 14 | 18 |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | Overall | 30 | 40 | 49 | 56 | 62 | 67 | 73 | 78 | 82 | 87 | 90 | 92 | 94 |

  Keeping the previous manager's own setup starts at 49–54 (Vasat/Yeterli, never İyi).
- **By staff quality** (same club, weeks to İyi / Tam uyum):

  | Staff | İyi | Tam uyum |
  |---|---|---|
  | weak q5 | 5.3 | never in 18 weeks (90) |
  | q18 | 2.9 | 7.9 |

- **Mid-career full system change**: 88 → 33. It is back to İyi in ≈ 3 weeks, faster than a new career because the players' roles and general understanding carry over.
- Tests: tests/career-familiarity.test.mjs (8).
  - Day one is under 40 and six weeks gives 69–80, on 5 clubs.
  - Keeping the previous setup starts at 45–64.

## Round 5c: delegation to staff
`src/career/delegation.js`.
- **Areas**: training, matchPrep, individual, setpieces (set-piece coach, else the assistant), opposition.
- **API**: `sel.delegation()` and the `delegation.set` action.
- **Decision quality**: dq from the staff member's attributes per area. The error rate per decision is (15 − dq)/14, clamped .03–.65.
- **Assistant's plan**: a dated 7-day plan, rebuilt on Mondays or when fixtures move.
  - The day after a match is recovery. Within 2 days of a match the load stays ≤ 4. One physical day a week, far from matches, at load ≤ 4. A matchless week gets a Sunday off.
  - A weekly priority list covers: the biggest familiarity gap, the squad's weakest area, tactics, the second gap, the second weakest area, and set pieces while they are below 90.
  - Intensity is low in two-match weeks, otherwise normal.
  - A poor assistant often ignores familiarity, picks random sessions, puts physical work after and before matches, and uses high intensity at random.
- **Individual focus**: the weakest key attribute for the player's position (a poor assistant picks at random or nothing).
- **Set pieces** (pure `spPlan`):
  - takers by attributes with judgement noise (20 − dq)·0.35;
  - routines from the XI: aerial strength → near/far post, a good free-kick taker → direct, a long thrower → long;
  - marking from mar/hea/pos.
  - A poor coach's mistakes are stable for a given XI, not weekly dice.
- **Opposition** (the day before a match): tight marking on their main attacker, press on their playmaker, show their best winger onto his weaker foot.
- **Notes** are plain Turkish (see requests/t5.md).
- **Overrides** (actions, or direct edits to `club.training` / `tactics.takers|routines|setDef|opp`) take the area back. I watched the direct-edit test fail with detection off.
- Without a set-piece coach, `staff.effects` now lets the assistant or a coach cover set pieces (spQ = best setPieces − 2).

**Season, same squad, assistant 5/20 vs 17/20, everything delegated, no set-piece coach** (sandbox, seeds 3/7/11, 330 days, `scratchpad/t4deleg.mjs`):

| | 5/20 | 17/20 |
|---|---|---|
| Familiarity at 4 weeks | 67 / 74 / 73 | 79 / 79 / 83 |
| Familiarity at 8 weeks | 84 / 87 / 87 | 94 / 95 / 95 |
| Familiarity at season end | 96–98 | 99–100 |
| Training injuries | 2 / 4 / 2 | 0 / 0 / 1 |
| All injuries | 13 / 12 / 14 | 8 / 13 / 14 |
| Squad CA change per player | +0.32 / +0.04 / −0.40 | +0.36 / +0.12 / −0.20 |
| Attribute sum change per player | +0.68 / −0.52 / −1.44 | +0.76 / −0.12 / −1.72 |
| Set-piece familiarity at season end | 96 / 87 / 88 | 90 / 89 / 90 |

- Familiarity, CA and attributes: a clear difference, not huge. On average CA is +0.11 per player per season. The attribute sum is mixed: a poor assistant trains more sessions overall, so total points are similar, but they are less targeted.
- Training injuries: 8 vs 1 over three seasons.
- Set-piece familiarity: no clear difference. Both end in the high 80s/90s. The 17/20 coach is faster during the season (week 10: 90 vs 51 in `scratchpad/t4spdbg.mjs`), but the poor plan's random sessions include many set-piece sessions.
- A delegated pre-season has no free weekends, so familiarity rises faster than with the default week (≈ 80 at 4 weeks with a good assistant). This is "heavy pre-season work is fastest".

**Set pieces on T2's engine**: set-piece coach 5/20 vs 17/20 picks takers, routines and marking and sets `staff.setpiece`. Opponent coach 10. 200 lite matches per arm on the same makeTeam fixtures and seeds (`scratchpad/t4sp.mjs`, 4 × 50).

| Per match | 5/20 | 17/20 | Difference |
|---|---|---|---|
| Set-piece xG | 0.111 | 0.191 | +0.08 |
| Goals for | 0.98 | 1.17 | |
| Goals against | 0.99 | 0.90 | |
| Goal difference | | | +0.27 |
| xG for | 0.98 | 1.05 | |

- The GD difference has a standard error of about ±0.15 at this sample size.
- My script counted set-piece goals as 0 in both arms: it read the wrong field on `report.shots`. I reported xG and total goals instead.
- The goal difference may be on the large side for "clear but not huge". It includes T2's own `staff.setpiece` effect on delivery and marking, not just T4's picks. I'm flagging it to T2 rather than tuning it from here.

**Tests (rounds 5 to 5c)**
- Full suite: 118 of 119 passed. The one failure was `career-e2e` "user transfer": my own test used `Math.random` while waiting for the seller's answer, so another club outbid us in about 1 run of 3. It now uses a seeded rng, and the file passed 3 of 3 runs. The full suite has not been re-run after that fix.
- New tests: career-familiarity (8) and career-delegation (7).

## Round 5d
- **Take-back:** `delegation.tacticsEdited(W, patch)` takes back set pieces (takers / routines / setDef / setPieces) and opposition (opp) immediately. Requested in T1's setTaker / setRoutine / setTactics; the daily detection remains as a fallback.
- **Role words (T5's bands):** Yeni < 40 ≤ Öğreniyor < 65 ≤ Alışık < 85 ≤ Ustalaştı. Also `sel.roleFam(W, pid, roleId)` → one row. `familiarity.roleFamView(W, pid)` / `roleFamXI(W)`; `sel.roleFam` / `sel.roleFamXI`. Role names come from roles2 IP_ROLES / OOP_ROLES. `formationDist` now also knows IP_FORMATIONS.
- **Day-one cap (capTakeover, TAKEOVER_MAX 39):** after the takeover seeding, unless the user keeps the predecessor's setup (fewer than 2 areas differ), area values are scaled toward FLOOR until the overall is under 39. The target is 35.5–37.5, hashed per club.
- Measured (seed 7, average staff), day one / day 42:

| Club | Previous formation | Day one | Day 42 |
|---|---|---|---|
| 1000 | 4-3-3 | 36 | 77 |
| 1002 | 4-2-3-1 | 37 | 77 |
| 1004 | 4-3-3 | 34 | 75 |
| 1006 | 4-3-3 | 29 | 73 |
| 1008 | 4-4-2 | 35 | 75 |
| 1010 | 4-1-4-1 | 26 | 71 |
| 1012 | 4-4-1-1 | 27 | 72 |
| 1014 | 4-4-1-1 | 31 | 72 |
| 1016 | 4-1-4-1 | 27 | 71 |
| 1018 | 4-4-2 | 29 | 70 |
| 1020 | 4-4-2 | 35 | 72 |
| 1024 | 4-3-3 | 28 | 69 |
| 1030 | 4-1-4-1 | 28 | 69 |

  Before the cap, 1008 was 42–43 and 1020/1024 were up to 43. Keeping the exact previous setup is about 50 (unchanged rule).

### Attribute scale v2 (T1, CA = 15·M − 30)
- **What I changed:**
  - `development.applyCaDelta` uses CA_PER_POINT (requested +4 CA was giving +6.2);
  - `playergen.keyLevel = levelOfCA(ca) + 2.5`;
  - familiarity `atT(at, k) = caOfLevel(x) / 10` for dec/tea (mind, new-player k, role cap);
  - delegation `spPlan` thresholds `AT(t) = levelOfCA(10t)` and noise × 10/CA_PER_POINT;
  - scouting opposition-report thresholds `OT(t)`.
- **Measured familiarity after the change (13 clubs):** day one 26–37, day 42 69–78; before the fix it was 67–75 at day 42.
- **Overload near matches:** assistants with an error rate ≤ 8% (about 14/20 and up) never overload. q18 0/10 near-match days and q4 3–5/10, over 4 seeds.
- **Delegation familiarity gap (3 seeds):**

| | q5 | q17 |
|---|---|---|
| 2 weeks | 47–59 | 56–63 |
| 4 weeks | 66–72 | 77–81 |
| 6 weeks | 76–80 | 86–90 |

- **Not converted (centred on 10 = average, which v2 now matches):** development det/nat personality, training nat recovery, dynamics ldr. Their CA-drift tests pass.
- **Order dependence:** `development.js` hashRng uses a module-level counter (HC), so results within one process depend on what ran before. It is deterministic per process order. Tests should not rely on single-seed knife edges.

## Round 6: career without a club ("Boşta başla")
- **Reused:** jobs.js vacancies, AI sackings (board.sack), applications, approaches (day 2 of a vacancy, score > 0.4, 55%), decisions, the offer mail, respondOffer and seasonReputation (−2 per season while out of work).
- **New in jobs.js:**
  - `startRep(lic, past)` = 22 + licence {0, 3, 6, 9, 12} + past {0, 2, 4, 7, 11}, so 22–45.
  - `startUnemployed(W, ctx, {lic, past})` sets the reputation, sends a mail and opens 3 vacancies within reach. It also runs lazily on the first day of a fresh human manager without a club.
  - `ensureMarket(W, ctx, want, maxNew)`: lower-league turnover while the user is unemployed. Mondays, after 14 days, with 50% chance, it opens 1 if fewer than 2 are within reach. It uses the home country 75% of the time and the shakiest board first; the board sacks if it is under 50 confidence after 3 or more matches, otherwise the manager resigns.
  - A never-employed user gets −0.3 at top-flight clubs with rep ≥ 50.
  - `withdraw`; `unemployedView`; `jobMarket`.
  - User `appoint` → `setupUserClub`: inherited tactics with the best XI, knowledge, delegation back to the user, `familiarity.sync` (the takeover reset), a welcome mail, and emit 'hired'.
- **familiarity.js:** a vacancy no longer clears `fm.mgr` (the caretaker keeps the system); `inheritedTactics(W, cid)`.
- **API:** `sel.unemployed`, `sel.jobMarket`, `sel.startReputation`; `job.accept`, `job.reject`, `job.withdraw`, `job.startUnemployed`.
- **Measured.**
  - Sandbox, 3 seeds over 180 days, rep 32, licence B, every offer declined:
    - a job is within reach on 94, 114 and 104 days of 180;
    - 7, 7 and 12 offers;
    - all offers are within reach, and none from a club of rep 55 or more.
  - T1 `newCareer` with clubId null (seed 5):

    | World | First offer | From |
    |---|---|---|
    | Real | 3 July | Bandırmaspor, rep 41, tier 2 |
    | Virtual | 3 July | rep 42, tier 2, TR |

  - Hire (seed 9 test): familiarity 40–60 on day one with the inherited system, then more than 5 points higher after 14 days. The seed-7 probe: 47.5, then 62.8.
  - Day time: the median day is about 15 ms. Full-world matchdays take 110–200 ms under load (≈10), the same with or without a club.
- **Tests:** `tests/career-unemployed.test.mjs` (6).

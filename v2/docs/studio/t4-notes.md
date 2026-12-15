STATUS: USABLE — all T4 career systems run inside T1's real game loop on the real 670-club / 32.6k-player world. A full real season runs with 0 errors at 114 ms/day all-in. Career share: about 55–61 ms/day outside windows, about 91–95 ms/day on window days. A real-world Galatasaray save after a full season is 4.80 MB (target 5). Press, team talks and job-market news are context-aware, and no press question repeats within a season. Tests: 18 career tests pass (career-e2e 6, career-units 6, career-text 5, T1 game-career 1), plus T1's core.test 6.

# T4 Career Systems: notes for T1, T2, T5

Code: `v2/src/career/*.js` (27 modules). Tests: `v2/tests/career-e2e.test.mjs`, `v2/tests/career-units.test.mjs`. Balance harness: `node v2/tests/career-measure.mjs <seasons> <seed>`.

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

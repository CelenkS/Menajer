STATUS: USABLE — all T4 career systems run inside T1's real game loop (game.js → career.register/onMatch/seasonEnd/seasonStart) on the real 670-club / 32.6k-player world. Tests pass: 12 (career-e2e, career-units, plus T1's game-career). Open items: performance on a busy machine, slow 5-season drift in average CA, deeper user-facing UI hooks (see Gaps).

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

## 3. Measured balance (sandbox: 6 leagues, 118 clubs, seed 11, 5 seasons, AI-only)

| metric | 2026 | 2027 | 2028 | 2029 | 2030 | target |
|---|---|---|---|---|---|---|
| sackings (118 clubs) | 32 | 24 | 23 | 28 | 34 | TR1 4–8/18, EN1 4–8/20 ✔ |
| squad size on Sep 15 (min / p50 / max) | 22/25/28 | 22/24/29 | 20/23/29 | 20/23/28 | 20/22/26 | 20–28 ✔ (July dips to 10–15 right after expiries, then refills) |
| avg fee by club tier, big / mid / small (€M) | 23.7 / 3.6 / 0.6 | 18 / 6.0 / 0.7 | 34 / 6.2 / 0.1 | 63 / 4.9 / 0.1 | 60 / 3.4 / 0.25 | scales with club size ✔ |
| 30+ signings for >€1M by mid/small clubs | 0 | 0 | 0 | 0 | 0 | 0 ✔ |
| foreign-limit violations (TR) | 0 | 0 | 0 | 0 | 0 | 0 ✔ |
| injuries per club-season (match + training) | 13.2 | 12.6 | 12.9 | 12.8 | 12.8 | 10–20 ✔ |
| youth intake per club (players / mean best PA / golden generations) | 5.2 / 149 / 6 | 5.2 / 148 / 2 | 5.0 / 148 / 4 | 5.3 / 151 / 5 | 5.1 / 151 / 1 | ✔ |
| young (≤20) CA growth per season (median / p90) | 7 / 13 | 8 / 14 | 7 / 14 | 8 / 14 | 8 / 14 | no runaway ✔ |

Other results:
- **Peak age:** median 27 (IQR 26–28) over 816 careers ✔.
- **Average CA of all players:** 121 → 111 over 5 seasons. This is drift, and it is flagged in Gaps.
- **Job offers to an unemployed user over 300 days (seed 13):**

  | user rep | licence | offers | club reps offering | highest reachable club rep |
  |---|---|---|---|---|
  | 20 | b | 1 | 28 | 38 |
  | 40 | b | 3 | 37–51 | 61 |
  | 60 | pro | 9 | 43–69 | 79 |
  | 80 | pro | 10 | 29–87 | 91 |

  A low-reputation manager is never offered an elite club (unit-tested).
- **Real world through T1's game loop (Kasımpaşa, Jul 1 → Sep 19):**
  - 944 transfers, mail stops only for decisions, 0 errors.
  - About 220 ms per day **including T1's AI match simulation**, on a 4-core box with load average 6–10 from other agents.
  - Career processors alone (harness without T1 matches, 70 days Jul 1 → Sep 8, same busy machine): sum of per-processor means is about 230 ms per day.
    - AI transfer step about 80 ms; training about 38; development about 35; morale about 33; dynamics about 12.
    - Outside windows that leaves an estimated 150 ms (no clean off-window run was made).
    - **The 150 ms budget is NOT met yet during windows**, and it needs re-measuring on an idle laptop.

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
- **Performance.** On the full world, career CPU is about 230 ms per day during windows on a contended 4-core box (budget 150). Next steps:
  - incremental transfer index per slot;
  - skip findTarget for clubs with no money and no need;
  - move training condition updates for AI clubs to every 2nd day.
- **CA drift.** Average player CA falls by about 2 per season in the sandbox. It is partly the population mix (more youth), but the top-XI level should be checked on the real world over 5 seasons with T1's loop.
- **T1 requests** are in `requests/t1.md` ("Requests from T4"):
  - squads in real mode start at 25–49 players;
  - a name pool for regens (T1 now passes nameFn ✔);
  - `p.loan` vs `con.loan`: career uses `p.loan {from, to, until, wageShare, option, obligation, apps}`. Please treat `con.loan` as derived, or ask us to mirror it.
- **T5:** build the deadline-day screen on `sel.deadline` + `deadline.hour`, and the deal card on `transfer.bid` + `sel.describeOffer` + `sel.talkPreview`.

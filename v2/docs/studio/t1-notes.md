STATUS: round 13 done — engineOptions passes familiarityFor (human club) to T2 engine; suite 139/139.

# T1 Core & World — notes

## How to run
```js
import { newCareer, loadCareer } from './src/game/game.js';
const game = await newCareer({ mode: 'real' | 'virtual', seed: 42, clubName: 'Galatasaray' /* or clubId / clubAbbr / none = unemployed */,
                               manager: { name: 'Ad Soyad', nat: 'TR', born: '1985-03-01' } });
await game.continueAsync({ maxDays, onProgress })   // UI: same loop in ~40 ms slices
game.continue()                 // → { stop: 'match'|'offer'|'mail'|'onboarding'|'day'|'seasonEnd'|'gameOver', fixture?, mail?, offer?, days, date }
game.quickMatch(fixtureId)      // fast model ({engine:true} = T2 engine headless)
game.finishMatch(fixtureId, engineResult)   // after the live screen
await game.save();  const g2 = await loadCareer('slot1');
```
UI: `src/game/ui-port.js` → `{ sel, act, on, meta }` (names of requests/t1.md; mock-compatible view shapes; see requests/t5.md).
Tests: `node --test tests/core.test.mjs tests/world-gen.test.mjs tests/season-run.test.mjs tests/game-career.test.mjs` (all pass; ≈2.5 min total).

## Published modules
- core: `rng.js` (mulberry32 streams in W.rng, seedFor), `ids.js` (W.seq == W.nextId, shared with T4), `bus.js`, `util.js`, `time.js` (Turkish dates, buildCalendar: pre-season, league weekends, 4 international breaks, per-country winter breaks, windows + deadline days, continental weeks, cup Wednesdays, free midweeks, youth intake, awards day, rollover), `text.js` (Script/ek/para), `store.js` (IndexedDB 'menajer2', slots, 2 rolling backups, codec, migrations, memory backend in node, autosaver, prefs 'menajer2_').
- world: `schema.js` (all shapes + validate), `ability.js`, `valuation.js`, `data.js`, `names.js`, `countries.js`, `gen-common.js`, `generate.js`.
- season: `fixtures.js` (circle round robin, date planner around breaks), `tables.js` (pts → h2h for h2h countries → gd → gf → wins → ga), `ko.js` (ties, aggregate, ET/pens context), `cups.js` (domestic cups with byes, super cups, promotion/relegation play-offs), `continental.js` (ASK/AK/AFK/ESC), `coefficients.js`, `awards.js`, `history.js`, `setup.js`, `run.js`.
- game: `game.js` (Game, newCareer, loadCareer, takeJob), `results.js` (fast model, engine conversion, applyResult), `tactics.js` (T2-format tactics for the human club, AI match tactics), `selectors.js`, `actions.js`, `ui-port.js`.


## Round 9 (USER BUG: inflated attributes): attribute scale v2
- ability.js: CA = 15 × M − 30 (was 10 × M). CA, values, stars and quickSim strength keep their meaning; attributes drop. Exports CA_PER_POINT, CA_OFFSET, AT_SCALE, caOfLevel, levelOfCA, attrLevel. fitAttributes has a soft ceiling above 16 (×0.8), so 19–20 stay rare.
- gen-common makeAttributes: level = levelOfCA(ca); concave position profile (imp^0.3, spread 11), so key skills are high, secondary a few points lower and unrelated ones clearly weak. Archetype follows height (tall strikers → target man, short → pacey).
- Real seed 7: 20s 4,921 → 40, 18+ share 1.84 % → 0.07 %. Best key attributes: Fenerbahçe 20,20,… → 14–18; Real Madrid ST 20,20,20,20 → 20,17,16,17; mid-table Kasımpaşa → 12–16; lower league about 9–12. CB passing median 8, finishing 4; keeper outfield mean 1.9. Virtual seed 21: 20s 4,905 → 8.
- Save migration: migrateAttributeScale(W) in loadCareer (W.ext.atScale = 2). Each player keeps his CA and profile, refitted and widened 15 %; about 0.2–0.5 s.
- Tests: world-gen "attribute scale is realistic" (real and virtual) plus "save migration".
- Engine quick calibration (80 real): goals 2.54, shots 24.5, r(strength, GD) 0.35. Asked T2 to re-tune. T4: keyLevel and the familiarity mind centre are still on the old scale.

## Round 8 (setTactics, IP/OOP, delegation, familiarity wiring)
- act.setTactics merges takers/routines/opp, keeps unknown keys, passes ipFormation and per-slot ip/oop/ipSlot/pi through T2's normTactics (v2), formation via setFormation; famM.sync after change.
- sel.delegation / act.setDelegation; training edits take the area back (delegation.takeBack).
- engineOptions passes T4 engineFamiliarity; quickSim uses famMul; autoTactics no longer writes familiarity 75; normViz keeps T3's ph/run.
- Test: game-port.test.mjs case 5. Full suite under load average 26: 109/113. Failures are T4 sandbox tests (pass alone), T2's match-familiarity (edited during the run) and T5's ui-smoke. None import the changed T1 code.

## Round 7 (familiarity, progress, opponent setup, saved tactics)
- ui-port: sel.familiarity / familiarityPreview (T4 familiarity.view / preview), sel.trainingProgress / playerProgress (T4 progress.js).
- game/tactics.js predictOpponent(): the AI tactic for the fixture (same seed as engineOptions) plus the probable XI from available players; sel.oppTactics / oppXI with slot codes for opposition instructions.
- Saved tactics in the career save: W.ui.tacticSlots[clubId] (3 slots); act.saveTactic / loadTactic / deleteTactic (+ T5 aliases); sel.savedTactics with per-slot familiarity from T4's signature memory.
- Test: game-port.test.mjs case 4 (shapes, opponent = engine formation, slots, save/load codec, per-slot familiarity).
- Full suite with other teams editing: 101/102. The only failure is T5's ui-smoke phone overflow on the tactics screen while T5 was editing it. Earlier attempts hit T2's roles.js → roles2.js split and T4's familiarity edits mid-change.

## Round 6 (stars, T2 notes)
- ui-port: sel.stars(pid), sel.starsMany(ids) (T4 career/stars.js, viewer = user club). Test in game-port.test.mjs.
- T2 notes: T1 does not use fast.js and sets no AI formations itself, so nothing to change. career-staff-fans runs on T4's sandbox only and passed 10/10 here; the flakiness is likely from concurrent edits. Answered in requests/t2.md.

## Round 5 (port items)
- ui-port: sel.deadline, act.deadlineHour (career ctxFor).
- Match viz: normViz() in results.js; finishMatch and fromEngine keep `result.viz` on user fixtures; fx().events.viz; slimOldResults drops viz after 365 days. Tests in game-port.test.mjs (store, codec roundtrip, prune, T2-shape conversion).

## Round 3e (word-safe club short names)
- gen-common `shortName()` replaces the hard 14-character cut, with the rules listed in requests/t5.md. loadCareer rebuilds old cut shorts.
- Test in world-gen.test.mjs: unit cases, plus every club in real seed 7 and virtual seed 21 has only whole words, known abbreviations, initials or upper-case acronyms in `short`.

## Round 3d (starting finances)
- Before: generator revenue ran 1.5–3.5× T4's model revenue. Top clubs could start with negative cash (7 of the top 60 in virtual seed 21, 10 in real seed 7), and structural debt sat in `finance.debt`, which T4 overwrites monthly with the overdraft.
- Now: revenue = √(market estimate × wage bill / 0.6), close to T4's model. Clubs with rep ≥ 70 start with +3 % to +25 % cash; others −5 % to +30 %. Long-term debt is in `finance.loan {principal, rate, until}` (20–35 % of clubs, 10–60 % of revenue, big clubs ≤ 45 %); `finance.debt` = overdraft only. T4 asked to service the loan.
- Test: tests/world-gen.test.mjs "plausible starting finances" (real 7, virtual 21).

## Round 3c (T4 wrappers in the port)
- ui-port: sel.fanFeed, sel.staffMarket(role) (T4 market rows), sel.staffOffer, sel.scoutReport; act.hireStaff, act.releaseStaff; act.scout with optional scoutId (null = best free scout) and region/target filters.
- tests/game-port.test.mjs: port smoke test (wizard without club → takeJob → licence and slot meta → staff market → offer → release to the limit → hire → release → scout and report → Devam → fan feed).
- Found and sent to T4: clubs starting with negative cash cannot hire any staff (code 'money'); generated staff can exceed the board limit.

## Round 3b (priority fixes)
- League-phase draw (season/continental.js): buildDraw now uses randomised backtracking (Hamiltonian cycle inside a pot, perfect matchings across pots, node budget) instead of blind redraws. If strict rules fail: level 1 drops the max-2-per-country cap, level 2 allows one same-country opponent, level 3 `fallbackDraw` (circle-method round robin, best of 40 shuffles, Euler-balanced home/away, bye for odd sizes). `st.meta.relaxed` records the level. Strict rules hold for realistic fields (20/20 seeds at level 0); a blocky AFK pot with 4 clubs of one country among 6 is infeasible strictly and resolves at level 2.
- T3's repro (real, seed 7, no club) did not crash in node with the old code either; the new code ran it with the career layer to 2029-10-02 (148 s) without error.
- tests/season-draw.test.mjs: strict draws, impossible fields (one-country field, crowded pot, odd size), fallback quality, and real seed 7 over three seasons (all 3 league phases drawn each season with 36×K/2 fixtures).
- Minutes: results.js `mins()` turns '45+2' into {m:45, ad:2}; fromEngine stores numbers; ui-port events give min/added/label.
- Licence: `licenceKey()` in game.js; newCareer and act.takeJob set person.licence and achievements.
- Clubless wizard saves: newCareer without club does not save; orphan never-played clubless slots are removed on refresh. Slot meta now has manager and colors.
- Devam: autosave marked due during the jump, run once after act.cont/simulateDays. Profile: most time in T4 processors (runDev, training.daily, clubCache/caOf, slotOf); sent to T4.

## Round 3 (browser run, fixes, national teams)
- **Browser flow** (Playwright, headless Chromium, `python3 -m http.server` from v2/). The script is studio scratch `t1save/e2e.mjs <real|virtual> <desktop|phone>`. All four runs pass every step with no console errors. Screenshots are in `t1save/shots/{real,virtual}-{desktop,phone}/01-start … 15-continue-after-load.png`.
- T1 fixes found in the run:
  - Autosave on the 'day' event packed the world while the sliced Devam was still changing it, which crashed with "Cannot read … atx". `Game.exclusive()` now serialises continueAsync and save.
  - `act.finishMatch` emitted 'world', the UI re-rendered the live route, and the match restarted from 00:00. It now emits 'match', and `talkDone` emits 'talk'.
  - Added `act.takeJob(clubId, manager)`. The wizard no longer runs a second newCareer on the same world: that called career.initWorld twice and left an extra human manager and a club-less slot.
- Reported to T5: the live screen re-renders on any 'world' event (needs a keepAlive guard); substitutions show as "undefined" in the quick viewer; raw floats in "Kulüp nabzı"; wizard card text runs together.
- **National teams** (`season/nations.js`):
  - 59 teams (real) / 52 (virtual). A nation qualifies with at least 23 senior players including 3 GKs.
  - Squads of 23 are named at each break.
  - Qualifier groups per confederation (2–5 teams, pots), 6 rounds Sep–Nov, friendlies in March.
  - Summer tournament: 32 teams (world, even years) or 16 (Europe, odd years). Groups → knockouts, neutral venues, ET and penalties.
  - Matches use the fast model with national line-ups (`quickSim(W, m, {lineups, ko})`, `pickXIFrom`).
  - Caps and goals in `p.ext.intl`. Playing costs condition. Call-up mail and tournament news. Port: `sel.intl()`, `sel.nationalTeam(code)`. Test: `tests/season-intl.test.mjs`.
  - One real season: 2.59 goals per match; the 2027 Europe title went to Ukraine over Portugal.
  - Gaps: no injuries from international matches, no national-team coach/manager job, nations with fewer than 23 players have no team (no generated domestic-league players for them).
- **Third tier**: db.json has only TR2, GB2, ES2, IT2, L2, FR2 below the top flights, so a third tier is not possible from data. A generated tier 3 would need new fictional clubs: decision for the coordinator.

## Round 2 (save size, no freezes, staff effects, invented towns)
- **Save codec v2** (core/store.js). Players, people, fixtures and clubs are stored column-major (one array per field path, nested objects flattened two levels deep, sparse columns, delta ids). Attributes are packed as characters. Derivable names and face seeds (now `faceSeed(id)`) are dropped. T4's development logs go into one table for the whole world. The JSON is then gzipped with CompressionStream and stored as bytes. Lossy only in: non-integer numbers stored to 1/1000, and `p.atx` stored to 1/50. Old v1 saves still load. `store.exportBytes(slot)` gives the gzip bytes. Old AI-vs-AI results lose ratings, line-ups and substitutions after 28 days (`slimOldResults`, every Monday). Season stats keep that information.
- **No freezes**: `core/sched.js` (drain/runSliced/yieldNow).
  - `generateWorld` is a sliced generator with `onProgress(f, label)`. The longest block is 91 ms (real) / 75 ms (virtual).
  - `Game.continueGen` yields between season processing, each career hook, every 40 matches and each day; `continueAsync` runs it in 40 ms slices.
  - Save and load are sliced too.
  - Port: `act.cont`/`simulateDays` are async; `'progress'` events have kind world/load/days.
  - The season-close day went from 1.9 s to under 200 ms: awards sorted with trophy counts computed once, and the h2h list uses comp.fx.
  - I chose slicing over a Web Worker: the game state lives on the main thread, and moving W back from a worker costs a structured clone of about 50 MB.
- **staffEffects** = T4 `career/staff.js effects()` mapped to the mock's shape (+ `staffEffectLines`).
- **Virtual towns**: `world/towns.js`. There are 18 language styles. Every name is checked against real places and club names (cities and districts from the data, words of db.json club names, a hand list). Clubs, towns, districts and `W.countries[c].cities` in virtual mode are all invented. Covered by a test.

## Numbers (measured in node 22 on this container)
- Generation: real ≈2.6–2.8 s (670 clubs, 32,660 players incl. generated tier-2/youth/free agents, 11,759 people, 106 comps, 11,218 fixtures); virtual ≈2.7 s (666 clubs, 30,238 players). validate(W) = 0 errors both modes.
- Calibration (real, first-XI mean CA top/median/bottom): EN1 178/163/152, ES1 180/149/136, DE1 177/148/135, IT1 173/154/138, FR1 183/151/139, TR1 169/137/128, TR2 123/99/90. Top players: Mbappé 193, Haaland 191, Kvaratskhelia 191, Vitinha 190, Olise 189.
- Full world season, T1 systems only (career:false): **5.4 s** for 367 days (14.8 ms/day average, no day above 200 ms, the season-close day included). Earlier: 8–10 s, with a 1.9 s close day.
- With career (real, 90 days, continueAsync): **102 ms/day**, of which T4 hooks are 79 ms and T1 + onMatch/setTable 23 ms. The longest slice is 208 ms (one weekly T4 hook).
- Fast model, one real season: 10,968 league matches, 2.79 goals/match, home 44–46 %, draws 22–25 %; champions 76–99 pts (ES1 had a 99 before the tanh damping, re-tuned since).
- Save (gzip):
  - virtual career, start: 3.2 MB
  - real world, T1 only: 4.4 MB in October, 4.5 MB on 5 August after a full season
  - real career: 6.9 MB worst case (3 July), of which T4's devHist and atx are ≈1.75 MB (request in requests/t4.md)
  - Before: ≈40 MB raw JSON
  - Pack ≈3 s and unpack ≈3.5 s for the biggest world, both sliced so the page keeps painting
- T2 engine on T1 worlds: 0.5–2 s per match, 5.67 goals / 38 shots per match (needs calibration, requests/t2.md).

## Competition model
- Leagues "{Ülke} Ligi"/"{Ülke} 2. Ligi" (TR: Süper Lig, 1. Lig); > 24 teams → single round robin; tiebreak h2h for ES IT TR PT GR PL CZ RU UA RO RS HR SA.
- Promotion/relegation per data/countries.json places, made consistent between tiers; tier-2 play-offs (3v6, 4v5 two legs, neutral final) or DE/FR relegation play-off (16th v 3rd, two legs); B teams never promoted, no cup, no Europe.
- Domestic cup (all league clubs, byes for strongest top-tier clubs, lower tier at home, ET + pens, neutral final at the country's biggest stadium); super cup (champion v cup winner, pens, no ET).
- Continental: slots by 5-year country coefficient (23 European league countries), cup winners into AK, title holders into ASK; one qualifying play-off round (ASK 4 ties, AK 3, AFK 7; ASK losers → AK league phase, AK losers → AFK); 36-team league phase (ASK/AK 8 matches from 4 pots, AFK 6 matches from 6 pots; country protection, max 2 opponents per country; matchdays by Kempe-chain edge colouring); 1–8 to last 16, 9–24 knockout play-off; fixed bracket; neutral single final; Avrupa Süper Kupası. Coefficients: win 2, draw 1 (qualifying ×0.5), league-phase bonus 4/2/1, +1 per KO round, +2 title.
- Awards per top league (Gol Kralı, Asist Kralı, Sezonun Oyuncusu/Genç Oyuncusu/Kalecisi/Teknik Direktörü, Sezonun Takımı 4-3-3) and world (Yılın Futbolcusu top 10, Altın Ayakkabı). History: per-season archive (tables, cups, continental finals, awards, moves), club.hist, club.trophies, records (most points/goals, biggest wins per country, scorer records).

## Integration contracts used
- T4: register(game) hooks; initWorld; onMatch (with knockedOut); setTable; seasonEnd(finals); seasonStart. ctx = { rng(), emit(evt), nameFn(nat, rng) }. Only mail with `stop` stops Devam.
- T2: engineOptions(fid) → simulateMatch/createMatch options; fromEngine(result) → MatchResult + per-player rows.
- T5: ui-port.js; GAME_PORT set to '../game/ui-port.js' (T5's request allowed T1 to set that line).

## Gaps (honest)
1. Career layer: ≈102 ms/day with career on (T4 79 ms) → a season ≈37 s. T1's share is 23 ms.
1b. A real career save is above 5 MB (6.9 MB worst case) until T4 trims devHist/atx (requests/t4.md). The T1 world alone is under 5 MB.
2. T2 engine over-scores on T1 worlds; quick-sim of the human's matches uses T1's fast model until T2 calibrates (live screen still uses the engine).
3. No relegation below tier 2 and no promotion into single-tier countries (data has no tier 3); non-European countries have league + cup only (no continental club competition for SA/NA/AS/OC yet).
4. No national teams / international tournaments yet (international breaks exist in the calendar, no matches).
5. Saves round non-integers to 1/1000 and `atx` to 1/50, so a reloaded game drifts very slightly from one that was never saved (no gameplay effect). Results of AI matches older than 28 days keep score/goals/cards/stats only.
6. Virtual names are checked against the real places the game knows plus a hand list. A tiny village somewhere may still share a name.
7. Not tested in a real browser this round (CompressionStream exists in Chrome 80+, Firefox 113+, Safari 16.4+; without it the save is stored as plain text).
8. Unpacking the biggest save takes ≈3.5 s in total, sliced so the page keeps painting. JSON.parse of ≈36 MB is still one block of ≈0.4 s.
9. Women's football, editor/mod tools, multiplayer: not started (not T1 scope today).

## Competitor checklist (competitors.md → T1 scope)
| Competitor feature | Our implementation | Status |
|---|---|---|
| WLF: huge unlicensed world (158 countries) | 32 league countries / 38 leagues, 160+ nations for players, real mode from db.json + fictional virtual mode with culturally right names, cities, stadiums, crests, kits | Done (fewer leagues than WLF; more depth per league) |
| FM licensing / WLF "database is the weakness" | Real mode: 670 real clubs, 19,920 real players with derived attributes, CA/PA, personalities, contracts, values; no licensed competition names | Done |
| FM: realistic competition formats | Leagues with country tiebreaks, promotion/relegation play-offs, cups with byes, super cups, 36-team continental league phase, KO play-offs, coefficients driving slots | Done |
| FM22 Deadline Day / FM: transfer windows | Per-country windows with deadline days in the calendar, `sel.window()`, keyDates | Done (deadline-day event flow is T4's) |
| FM: history, records, Hall of fame | Season archive, club history & trophies, records, awards, player honours | Done (Hall of fame screen: T5) |
| FM Data Hub (dropped in FM26) | Player season stats (apps, goals, assists, ratings, clean sheets, per competition), match stats (xG, shots, possession), top scorers | Partial (deep analytics views: T5/T2) |
| FM: Devam only stops when needed | continue() stops for the human's match, offers, decisions, season end; ordinary mail never stops | Done |
| FM/WLF complaint: matches feel random/rigged | Fast model calibrated to 2.7–2.8 goals, 45/25/30 split, damped giant-killing, ET + pens | Done for AI games; engine calibration requested (T2) |
| FM: AI squad building / rotation | AI XI by ability with injuries, bans and fitness; T4 owns AI transfers | Partial (T4) |
| FM: long-save structure (Club Vision) | Board expectations from T4; T1 provides finals (pos, cups, continental reach) each season | Done via T4 |
| FM: reliable saves (FM26 lost routines) | IndexedDB slots, 2 rolling backups, autosave (daily/weekly/monthly), migrations | Done |
| WLF: fast, light seasons | T1 season 5.4 s; with career ≈37 s; Devam never freezes the page (sliced, progress) | Done (T4 tuning continues) |
| Mobile-friendly saves | gzip columnar saves 3–7 MB | Partial (career save > 5 MB until T4 trims) |
| WLF: fictional world that feels local | invented towns/districts per language, no real names | Done |
| FM: staff screen with measurable effects | staffEffects from T4's formulas | Done |
| WLF/FM: international football | National teams: qualifiers, friendlies, 32/16-team summer tournaments, caps, call-up mail | Done (no NT manager job, no NT injuries) |
| FM: women's football | — | Gap (not scheduled) |
| WLF: mod support | Data-driven JSON (countries, names, club styles, real clubs) | Partial (no editor) |

## Round 10
- ui-port sel: roleFam(pid, roleId, slot), roleFamView(pid), roleFamXI(), savedTacticBody(i) (deep copy). Test in game-port (5/5 pass).
- requests/t5.md: remove port.js stopgaps. live-tactics: engine setTactics → normTactics, match-only, no W write-back; swap() fallback uses engine internals (harmless).
- Still open: T4 5d — call delegM.tacticsEdited in setTaker/setRoutine/setTactics.

## Round 11 (T4 5d)
- ui-port: setTaker, setRoutine, setTactics call delegM.tacticsEdited (wrapped in safe). Takers/routines/setDef/setPieces take back 'setpieces', opp takes back 'opposition'; other edits leave delegation alone.
- Test added to game-port (delegation block). T4 told in requests/t4.md that ui-port is mine.
- Full suite (node --test tests/*.test.mjs): 127/128. Failure: match-roles2.test.mjs:161, flip has no 'debt' warning (T2).

## Round 12 (T4 round 6, Boşta başla)
- ui-port: sel.unemployed, jobMarket, startReputation; act.startUnemployed (applies wizard values via shared applyManager, calls jobs.startUnemployed, onboarding inactive, saves, refreshCareers), acceptOffer (saves), rejectOffer, withdrawJob.
- Onboarding after any hire: bind() listens for T4's 'hired' event on the game bus.
- Test 'Boşta başla' in game-port (6/6). requests/t5.md updated. Full suite 139/139.

## Round 13
- game.js engineOptions team(): familiarityFor = human ? t => famM.engineFamiliarity(W, cid, t) : undefined. Port test checks function on human side only, same tactic = kick-off value, changed tactic not higher, W untouched. Suite 139/139.

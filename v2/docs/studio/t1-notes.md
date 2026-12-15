STATUS: PLAYABLE END TO END (T1 side) — createWorld (real + virtual), season fixtures/competitions, game.continue day loop, match.quick / match.finish, save/load and src/game/ui-port.js are published; GAME_PORT switched on (requested by T5). Open: T4 day-tick speed (~330 ms/day), T2 engine calibration (5.7 goals/match), save size (~40 MB).

# T1 Core & World — notes

## How to run
```js
import { newCareer, loadCareer } from './src/game/game.js';
const game = await newCareer({ mode: 'real' | 'virtual', seed: 42, clubName: 'Galatasaray' /* or clubId / clubAbbr / none = unemployed */,
                               manager: { name: 'Ad Soyad', nat: 'TR', born: '1985-03-01' } });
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

## Numbers (measured in node 22 on this container)
- Generation: real ≈2.6–2.8 s (670 clubs, 32,660 players incl. generated tier-2/youth/free agents, 11,759 people, 106 comps, 11,218 fixtures); virtual ≈2.7 s (666 clubs, 30,238 players). validate(W) = 0 errors both modes.
- Calibration (real, first-XI mean CA top/median/bottom): EN1 178/163/152, ES1 180/149/136, DE1 177/148/135, IT1 173/154/138, FR1 183/151/139, TR1 169/137/128, TR2 123/99/90. Top players: Mbappé 193, Haaland 191, Kvaratskhelia 191, Vitinha 190, Olise 189.
- Full world season, T1 systems only (career:false): ≈8 s for 13 months (≈25 ms/day avg; matchdays ≈100–250 ms; the Jun 30 close-of-season day ≈1.8 s). 3 seasons virtual test ≈72 s incl. generation.
- Fast model, one real season: 10,968 league matches, 2.79 goals/match, home 44–46 %, draws 22–25 %; champions 76–99 pts (ES1 had a 99 before the tanh damping, re-tuned since).
- With T4 career hooks: ≈330 ms per in-game day (T4 share ≈97 %, profile in requests/t4.md) → ≈2 min per season. Day-tick budget (150 ms) is met by T1 alone, not with career on.
- Save: encoded world ≈40 MB JSON (players 29 MB, people 7 MB), encode ≈0.75 s.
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
1. Career layer speed (T4) makes a season ≈2 min instead of < 60 s; requested optimisation (requests/t4.md).
2. T2 engine over-scores on T1 worlds; quick-sim of the human's matches uses T1's fast model until T2 calibrates (live screen still uses the engine).
3. No relegation below tier 2 and no promotion into single-tier countries (data has no tier 3); non-European countries have league + cup only (no continental club competition for SA/NA/AS/OC yet).
4. No national teams / international tournaments yet (international breaks exist in the calendar, no matches).
5. Save ≈40 MB per slot (IndexedDB copes; export JSON is large). Next step: strip default fields in the codec and prune old fixtures more aggressively.
6. staffEffects() selector returns [] (needs T4 numbers); training view is T4's club.training with aliases.
7. Season close day ≈1.8 s (awards + history over all players) — one stop per season, but above the 150 ms tick.
8. World gen is on the main thread in the browser (≈3 s + data fetch of db.json 2.3 MB); a worker would keep the UI responsive.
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
| WLF: fast, light seasons | T1 season ≈8 s; with career ≈2 min | Partial (T4 speed) |
| WLF/FM: international football | Calendar breaks only | Gap (future: national teams) |
| FM: women's football | — | Gap (not scheduled) |
| WLF: mod support | Data-driven JSON (countries, names, club styles, real clubs) | Partial (no editor) |

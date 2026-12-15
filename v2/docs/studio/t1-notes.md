STATUS: IN PROGRESS — schema.js, actions.js, selectors.js, core/* (rng, ids, bus, util, time, text, store) published. World gen, season, game loop in progress.

# T1 Core & World — notes

## Published contracts (code against these now)
- `src/world/schema.js` — every entity shape (JSDoc typedefs), factories `createPlayer/createClub/createPerson/createCompetition/createStage/createFixture/createMail/createNews/createWorld`, `validate(W)`, constants `ATTRS, ATTR_LABEL, POSITIONS, POS_LABEL, PERSON_ROLES, STAFF_ATTRS, TRAITS, MAIL_PRIORITY, STOP_REASONS`.
  - Money = integer €; wages are WEEKLY €. Dates 'YYYY-MM-DD'. Season = start year (2026 = 2026/27).
  - Extension buckets: `player.ext`, `club.ext`, `person.ext`, `comp.ext`, `W.ext.<team>` — put team-private state there (e.g. `p.ext.career.listed`).
- `src/world/ability.js` — `computeCA(p)`, `abilityAt(p,pos)`, `rawAbility(at,pos)`, `bestPositions(p)`, `fitAttributes(shape,pos,targetCA)`, `POS_WEIGHTS`. CA = 10 × importance-weighted attribute mean for the best natural position. After changing attributes call `p.ca = computeCA(p)`.
- `src/game/actions.js` — `defineAction(type,{validate,run,save,label})`, `dispatch(game,type,payload)`, `dispatchAsync`. T1 actions: game.continue, game.save, settings.set, onboarding.done, shortlist.add/remove, search.save/delete, mail.read/readAll/delete/done, match.finish {fixtureId,result}, match.quick {fixtureId}, tactics.set {tactics}.
- `src/game/selectors.js` — club/player/person/comp/fixture, myClub, squad, pickXI, teamStrength, fixturesOf, nextFixture, lastResults, outcome/winnerOf/scoreText, table, compsOfClub, leaguesOf, topScorers, inbox/unreadCount/news, transferWindow, keyDates, searchPlayers (attribute min/max etc.), posText, positionMap.
- `src/core/rng.js` — `stream(W,name)` persistent named streams, `seedFor(W,...parts)`, `rngFrom(seed)`, `Rng` (next,int,float,chance,pick,weighted,shuffle,normal,poisson,split).
- `src/core/bus.js` — `Bus`, events listed in file header.
- `src/core/time.js` — date math, `buildCalendar(Y)`, `windowState`, `formatDate` (Turkish).
- `src/core/text.js` — `Script` (script-tr.js loaded as module, API unchanged), `ek`, `para`, `fill`, `bindRng`.
- `src/core/store.js` — IndexedDB 'menajer2', slots, rolling backups, codec, migrations, memory fallback in node.

## Game API (src/game/game.js) — coming next
```js
import { newCareer, loadCareer } from './src/game/game.js';
const game = await newCareer({ mode:'real'|'virtual', seed, manager:{ first, last, born, nat }, clubId|null });
game.W            // the World
game.bus          // core/bus Bus
game.registerDaily(name, fn(game, date), order)   // T4 processors; order numbers documented in game.js
game.registerWeekly / registerMonthly / registerSeasonEnd / registerSeasonStart
await game.continue({ maxDays }) → { stopped: reason, ref, days, summary }   // "Devam"
game.applyResult(fixtureId, result)   // used by match.finish
game.playFixture(fixtureId)            // fast-sim one fixture
game.mail({...}) / game.newsItem({...}) / game.requestStop(reason, ref)
await game.save()
```

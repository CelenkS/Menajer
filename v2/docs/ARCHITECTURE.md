# Futbol Menajer 26 (v2): rebuilt from zero

**Name (owner decision):** "Futbol Menajer 26", short "Menajer 26". Never abbreviate it as "FM26", which clashes with Football Manager 26.

The owner's words: "oyunu en baştan 0dan yapmak istiyorum, sakın şurayı değiştireyim burayı değiştireyim diye az az yaptırma, 0dan en iyi oyunu yapıcaz".
So **no code is copied from the old game** (`/home/user/menajer/js`, or the old copy in `v2/js`). You may *read* the old code to learn what exists. Everything is written fresh against this document.

The bar is "better than FM24, and better than the Turkish FM-like game". Quality and balance come before feature count, but the feature list below is what the owner expects at launch.

## 0. Ground rules for every agent

- **Language:**
  - Player-facing text is Turkish and natural. Use `Script.ek` for suffixes, never hand-write `'e`/`'ye`.
  - Code identifiers are English. Comments may be Turkish or English.
- **Platforms:** the game runs in the browser as a PWA. PC first, mobile adapted without hurting PC, including landscape on phones. No server.
- **No build step:**
  - Native ES modules (`<script type="module">`) with JSDoc types.
  - Tests use `node --test` (files in `v2/tests/*.test.mjs`).
  - Visual checks use Playwright (`require('playwright')`, chromium preinstalled; screenshots at deviceScaleFactor 1 for yourself).
- **Isolation from the live game:**
  - Everything lives under `/home/user/menajer/v2/`. Never touch files outside it.
  - IndexedDB name `menajer2`, localStorage prefix `menajer2_`, service-worker cache prefix `mj2-`.
- **Originality:**
  - No FM / WLF look-alike; follow `studio/art-bible.md` ("Maç Programı" identity).
  - No real licensed competition names or anthems. Continental cups are "Avrupa Şampiyonlar Kupası", "Avrupa Kupası" and "Avrupa Federasyon Kupası", plus "Süper Kupa".
  - Don't fabricate real-world transfers.
- **Secrets and personal data:** never put the owner's name, email or any key in files or commits. Never put a model ID in files or commits.
- **Licences:** new assets must be CC0 or compatible, and their credits go into `src/ui/screens/credits.js`. Existing credits: Freesound sound list, Barlow/Outfit OFL, transfermarkt-datasets CC0 for calibration.
- **Determinism:** all simulation randomness goes through `core/rng.js` (seeded). The UI may use `Math.random` for cosmetics only.
- **Performance budgets:**
  - A full season of the whole world (all leagues, AI-vs-AI matches in fast mode) must simulate in under 60 s on a laptop.
  - A day tick with no user match must finish in under 150 ms.
  - The match view runs at 60 fps on a mid laptop and at 30 fps or better on a mid phone.
- **Ownership:** each agent owns its folders (section 5). Do not edit another team's files; if you need a change, write it in `studio/requests/<team>.md` and work around it.

## 1. Folder layout

```
v2/
  index.html  manifest.json  sw.js
  assets/      sprites/ (Blender players, goals, grass, fans), scenes/ (dressing room, office), audio/ (crowd SFX, music)
  data/        db.json (real-teams pack, read-only), countries.json, names/*.json
  src/
    core/      rng.js, ids.js, store.js (IndexedDB save/load, autosave, multi-career), bus.js (events), time.js (calendar), text.js (wraps script-tr), util.js
    world/     schema.js (factories + validation), gen-real.js, gen-virtual.js, names.js, countries.js, reputation.js
    season/    competitions.js (leagues, cups, continental), fixtures.js, tables.js, coefficients.js, draw.js, awards.js, history.js
    match/     engine.js (headless, deterministic), tactics.js, roles.js, ratings.js, setpieces.js, report.js, fast.js (quick-sim model calibrated to engine)
    career/    transfers.js, ai-squad.js, scouting.js, contracts.js, agents.js, finance.js, board.js, jobs.js (manager market), staff.js, training.js, development.js, youth.js, injuries.js, morale.js, dynamics.js, press.js, news.js, promises.js
    game/      game.js (owns the World object, day loop, "Devam"), inbox.js, actions.js (every user command goes through here)
    render/    pitch.js, sprites.js, crowd.js, camera.js, highlights.js, hud.js, replay.js
    audio/     sfx.js (sample crowd engine, venue model), music.js (separate on/off + volume)
    scenes/    dressing.js, negotiation.js, signing.js
    text/      script-tr.js (already written: press, news, dressing room, talks, negotiation, fan feed)
    ui/        app.js (router, shell), ds/ (design-system components), screens/*.js, css/*.css
  tests/
  docs/        copies of studio docs that ship with the repo (no personal data)
```

## 2. The World object (single source of truth)

`game/game.js` holds one plain-JSON `World` (`W`) and saves it with `core/store.js`. It contains no functions or class instances, so it serialises cleanly. Entities live in tables keyed by integer ids from `core/ids.js`.

```js
W = {
  v: 1, seed, mode: 'real' | 'virtual', date: '2026-07-01', season: 2026,
  me: { personId, clubId|null, unemployedSince|null },     // the human manager
  countries: { [code]: { code, name, rep, cult, leagues:[compId], nameStyle } },
  clubs:   { [id]: Club },   players: { [id]: Player },   people: { [id]: Person /* managers, staff, chairmen, agents, scouts */ },
  comps:   { [id]: Competition },  fixtures: { [id]: Fixture },
  transfers: { log: [], offers: { [id]: Offer }, rumours: [] },
  news: [ NewsItem ], inbox: [ Mail ], history: { seasons: [], records: {} },
  coeff: { countries: {}, clubs: {} },
  ui: { shortlist: [], searches: [], settings: {} }
}
```

Key entity fields. Extend them as needed, document the change in `world/schema.js`, and keep factories in sync.

- **Player:**
  - Identity: `id, name, short, born, nat, nat2, pos: ['DC','DR',…], foot, height, clubId, squadNo`.
  - Attributes `at`, an integer 1–20 for each of:
    - technical: `fin, lon, pas, cro, dri, fir, tec, hea, tck, mar, fk, pen, cor`
    - mental: `dec, ant, pos, otb, vis, com, cmp, con, wor, agg, bra, ldr, tea, fla, det`
    - physical: `pac, acc, sta, str, agi, bal, jum, nat`
    - goalkeeper: `ref, han, one, aer, kic, thr, cmd, ecc`
  - Hidden attributes: `hid: { prof, amb, loy, pres, temp, cons, imp, inj, adapt }`.
  - Development: `ca, pa` (computed ability and potential, 1–200 scale), `rep` (local and world).
  - Contract and money: `con: { wage, until, release, bonuses, role: 'star'|'first'|'rotation'|'backup'|'youth' }`, `value`.
  - State: `cond, sharp, morale, happy: { playtime, promises, club, manager }`, `inj: { type, until }`, `ban`.
  - Records: `stats: { [season]: { apps, g, a, avgR, … } }`, `traits: []` (player preferred moves, which feed match skill moves), `personality` (derived from hidden attributes).
  - Scouting state is per viewer: `W.knowledge[playerId] = 0..1`.
- **Club:**
  - Identity: `id, name, short, abbr, colors: [c1, c2, c3], kit, crest` (procedural crest params), `city, country, compId`.
  - Status: `rep` (0–100), `stadium: { name, seats, kind, age }`.
  - Money: `finance: { balance, transferBudget, wageBudget, income: {}, spend: {}, debt, sponsor }`.
  - Facilities: `facilities: { train, youth, recruit }`, all 1–20.
  - People: `chairmanId, managerId, staffIds: [], squad: [], youthSquad: [], loanedOut: []`.
  - Ambitions and context: `board: { confidence, expectation, vision: [] }`, `fans: { mood, base }`, `rivals: []`, `tactics` (AI club tactic).
- **Person** (manager, staff or agent):
  - `id, name, born, nat, role: 'manager'|'assistant'|'coach'|'gkcoach'|'setpiece'|'fitness'|'physio'|'scout'|'analyst'|'dof'|'chairman'|'agent'`.
  - Staff attributes `sat: { coaching areas…, judgingAbility, judgingPotential, motivation, manMgmt, tactical, youth, discipline, negotiation }` (1–20).
  - `rep, clubId, contract, history: [], style` (manager tactical identity).
- **Competition:**
  - `id, name, kind: 'league'|'cup'|'continental'|'supercup', country|null, tier`.
  - `teams: [], format: {…}, stages: [{ type: 'league'|'groups'|'ko'|'leaguePhase', legs, … }]`.
  - Prizes and places: `prize: {…}, places: { promote, relegate, continental: [] }, table` (derived), `season`.
- **Fixture:** `id, compId, stage, date, home, away, neutral, leg, result|null, att, events` (compact report kept for 1 season).

**World size:**
- Real mode loads `data/db.json`: 38 leagues, 670 clubs, 19,920 players, in compact arrays; see the old `v2/js/worldgen.js` and `db.js` for the field order.
- Virtual mode generates leagues for the same countries with fictional clubs, players and people.
- Both modes share every downstream system.

## 3. The game loop

`game.continue()` (the "Devam" button) advances day by day. It stops on anything that needs the user:
- the user's match day, a press conference
- a transfer offer or response
- deadline-day events, a contract expiry decision
- a job offer, a board meeting
- an important mail, by priority; ordinary mails must NOT stop the loop (this was a UX complaint)

Each day runs the registered daily processors in a fixed order: `time → injuries/recovery → training → transfers AI → contracts → scouting → finance (weekly/monthly) → board/jobs → matches of the day (fast sim for AI, full engine for the user) → tables/news → dynamics`. Weekly and monthly hooks are run by `core/time.js`.

After each step the processors push UI notifications through `core/bus.js`. Every UI action goes through `game/actions.js`, so it can be validated, logged and saved.

## 4. Hard requirements per system (owner's explicit asks)

### Match
- **Engine:** headless and deterministic, so it is replayable from its seed and inputs.
- **Positions and movement:** 22 players with continuous positions at 10 Hz and smooth interpolation in the renderer.
- **Decisions:** player decisions come from attributes, role, instructions and the situation.
- **Skill moves:** they come from attributes and traits: step-over, roulette, elastico, nutmeg, heel flick, rabona, feint. They emit events `{ type: 'skill', k, by, vs, success }` so the renderer can animate them and the user can "feel" the dribble.
- **Calibration targets** (measured over ≥200 AI-vs-AI matches; see `studio/game-design.md` and `studio/engine-v2-notes.md`):

  | Measure | Target |
  |---|---|
  | Shots per match (both teams) | ~25 |
  | On target | 33–38% |
  | Goals per match | 2.6–2.9 |
  | Outside-box goals | 10–15% |
  | Header goals | 15–20% |
  | Direct free-kick goals | 1 in ~25 matches |
  | Penalties per match | ~0.25–0.3 |
  | Corners per match | ~10 |
  | Home/draw/away % | 45 / 26 / 29 |

  - The strength-to-goal-difference correlation must be realistic but not deterministic.
  - Possession must spread realistically, roughly 30–70%.
  - Defender-error goals must be rare (~0.1 per match), and forwards must punish clear chances at a realistic rate.
- **Tactics:**
  - Every team instruction and player instruction must have a measurable, balanced effect.
  - Publish the effect table and the test that measures it.
  - No dominant strategy. Mentality must work in the right direction.
  - Tiki-taka must be viable when the squad suits it.
- **Fairness:** no hidden comeback boost and no rubber-banding.
- **Set pieces:** a set-piece coach and routines (corners, free kicks, throw-ins), with takers chosen by the user.
- **Injuries:** realistic rate, about one in-match injury every 3–4 matches per team.
- **Presentation:**
  - Visuals: Blender-rendered player sprites, grass and goals, and a crowd whose density follows attendance and colours follow the clubs.
  - Modes: 2D and 3D-tilt camera views, zoom, highlight levels (key moments / extended / full) with proper build-up before each chance, and goal replays.
  - In-match controls: shouts, substitutions, tactic changes and a live player-ratings panel.
- **Sound:**
  - Already built: a sample-based crowd that follows stadium size and attendance, home-crowd booing when the home team plays badly, goal-for and goal-against reactions that depend on home/away, whistle, kick, post and net.
  - Music and SFX each have their own toggle and volume.

### Career world
- **Transfers:**
  - Scouting assignments, scout reports and knowledge "fog".
  - Detailed player search: any attribute min/max, for example Bitiricilik ≥ 15 and Dribling ≥ 15, plus age, position, nationality, league, value, wage, contract and status, with saved searches.
  - A shortlist.
  - Offers with fee, instalments, add-ons, sell-on clause and loan terms.
  - Agent fees, then personal terms negotiation with a player and an agent.
  - Rival bids and a live Deadline Day.
  - AI clubs build squads by need, never hoarding, while respecting budgets and foreign-player rules.
  - Transfer value and fees are balanced to club size: no 30-year-old stars arriving at small clubs.
- **Contracts:** renewals, release clauses, wage structure, squad roles and promises (playtime, signings), with consequences when a promise is broken.
- **Staff:**
  - Assistant manager, coaches by area, GK coach, set-piece coach, fitness coach, physio, scouts, analyst and director of football.
  - Each has a real, balanced effect on training gain, injuries, set pieces, scouting accuracy and suggestions.
- **Training:**
  - A weekly schedule with session types, individual focus and workload.
  - Injury risk and match sharpness.
  - Development driven by age, potential, professionalism, playing time, coaches and facilities.
  - It must be measured: the effects table must be tested over several seasons, with no runaway growth.
  - A youth intake day each year.
- **Finance:**
  - Gate income by attendance, TV money by league, prize money, sponsors and merchandise.
  - Wages, transfer instalments, bonuses and facility costs.
  - Do not let wages produce income (the old exploit was `wages * 0.62`).
  - The board sets budgets and can shift money between the transfer and wage budgets.
- **Board, fans and the job market:**
  - Board confidence and fan mood.
  - Sacking, both for the user and for AI managers.
  - Vacancies appear in the news; the user can apply, and clubs can approach the user.
  - Offers depend on the manager's reputation and achievements. They rise gradually, with occasional chances, but a second-league manager must not get top clubs (FM-like balance).
- **Competitions:**
  - Domestic leagues with promotion and relegation, and domestic cups.
  - Continental cups in the new league-phase format, with draws, coefficients and slots by country.
  - A Super Cup.
  - Euro nights presented specially.
- **Narrative and atmosphere:**
  - The text comes from `src/text/script-tr.js`.
  - Press conferences, news, a fan feed, dressing-room talks before, at half-time and after the match, and one-to-one talks.
  - Every match result produces different text.
- **Animated scenes:** the dressing room (manager plus players reacting) and transfer negotiation and signing (director, agent and player). They use `studio/scenes`.
- **Records and long saves:** awards, records, derbies, history and a club "history book".

### UI
- **Identity:** follow `studio/art-bible.md`, the "Maç Programı" identity: dark and light themes, club colour used in only a few places, and notch meters instead of stars.
- **Navigation:** a desktop shell with top navigation, a context sub-nav, a "Devam" button that is always visible, a global search and keyboard shortcuts. Mobile gets a bottom tab bar and supports landscape.
- **Screens:**
  - Home/portal, inbox, news, squad, player profile (attributes, position map, role suitability, history, contract, compare), tactics, training
  - Transfers centre (search, shortlist, scouting, offers, deadline day), finance, club (facilities, board, history), competitions (tables, fixtures, cup brackets, continental)
  - Staff, job market, manager profile, press, settings (sound: music and SFX separately), credits, start / new-career / character creation, and both world modes
- **UX lessons** (from `studio/ux-review.md`):
  - The assistant suggests a lineup but never silently swaps it.
  - Never reset the user's lineup.
  - Ordinary mail doesn't stop "Devam".
  - Show a week summary.

## 5. Teams and ownership

| Team | Owns | First deliverable |
|---|---|---|
| T1 Core and World | `src/core`, `src/world`, `src/season`, `src/game`, `data/` (except `db.json`), `tests/core*`, `tests/world*`, `tests/season*` | Schema, both world modes generated, a whole season (leagues, cups, continental) simulable with a stub match result, save/load, "Devam" loop |
| T2 Match Engine | `src/match`, `tests/match*`, `studio/engine-v2-notes.md` | Headless engine hitting the calibration targets; a fast-sim model calibrated to it; an instruction-effects table with tests |
| T3 Match Presentation | `src/render`, `src/audio`, `assets/sprites`, `assets/audio`, `src/ui/screens/match*.js`, `src/ui/css/match.css` | Live match screen using the T2 engine events, Blender sprites, crowd, HUD, highlights, replays and sound |
| T4 Career Systems | `src/career`, `tests/career*` | Transfers, AI squads, scouting, contracts, staff, training, development, finance, board, jobs, morale, press, news, promises; measured over 5 simulated seasons |
| T5 UI and Design System | `index.html`, `sw.js`, `manifest.json`, `src/ui` (except match screens), `src/scenes`, `assets/scenes` | App shell, design system, every management screen wired to `game/actions.js` |

**Interfaces between teams:**
- T1 publishes `world/schema.js` first, within the first hour, and all teams code against it.
- T2 exposes `match/engine.js`:
  ```js
  createMatch({ home, away, tactics, seed, neutral, attendance, comp })
  ```
  It returns `{ step(dt), state, events, on(fn), result(), report() }`, plus `fast.js` with `quickResult(...)`. Until T2 lands, T1 uses a stub.
- T4 registers daily processors via `game.registerDaily(name, fn, order)`.
- T5 reads only through selectors in `game/` and acts only through `game/actions.js`. When T5 needs data, it asks T1/T4 through `studio/requests/`.

## 6. Definition of done (per team)

- `node --test v2/tests` passes.
- A Playwright smoke check shows no console errors on the team's screens.
- Simulation balance is measured and reported with numbers.
- No placeholder text is visible to the player.
- Notes are written to `studio/<team>-notes.md`: what was built, how to use it, and known gaps.

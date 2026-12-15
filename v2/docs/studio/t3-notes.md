# T3 — Match Presentation (Futbol Menajer 26)

**Status: done. It works on the real T2 engine and in the real career (live route end to end).**
- The match screen, pitch, crowd, highlights and replays, HUD, stadium sound and music all run.
- 31 unit tests pass: `node --test tests/render/render.test.mjs`. A browser check also passes: `NODE_PATH=$(npm root -g) node tests/render/mount.check.cjs` (needs the local server).
- **Real career, end to end (round 2):** tested in Playwright on real mode, seed 7, Trabzonspor vs Antalyaspor.
  - Route: new career → Devam to match day → `#/mac/:id/canli` → half time → second half → "Sonuca git" → `act.finishMatch` → result screen `#/mac/:id/sonuc`.
  - No console errors on the live screen.
  - Screenshots: `t3-shot-career-live.png`, `t3-shot-career-result.png`.
- Demo: `studio/t3-demo.mp4`, 28.7 s. It was captured frame-exact from a real engine match (seed 12) and reviewed frame by frame. It shows:
  - a parry save and a catch save;
  - a penalty goal: the keeper dives the wrong way, then the celebration with team-mates gathering;
  - the replay from behind the goal in slow motion;
  - a nutmeg skill move with zoom and a label, then a shot.
- Harness screenshots (no console errors or warnings): `studio/t3-shot-desktop.png` (1366×768), `t3-shot-phone-portrait.png` (390×844) and `t3-shot-phone-landscape.png` (844×390).
- Nothing was committed or pushed.

## Files (all under v2/)

**Rendering (`src/render/`):**
- `adapter.js`: `wrapEngine(engineApi,{home,away,attendance})` turns T2's engine into the presentation contract. It also stages the shoot-out and the goal celebration.
- `tape.js`: 10 Hz frames with Catmull–Rom interpolation, plus an odometer so feet plant in step with ground speed.
- `anim.js`: maps each event to animation clips, keeper animations included.
- `pitch.js`: draws the pitch. `camera.js`: top, tv and two behind-goal cameras. `sprites.js`: atlas pages, kit recolouring, lazy 2x.
- `crowd.js`, `highlights.js` (the director), `replay.js`, `hud.js`, `commentary.js`.

**Sound (`src/audio/`):**
- `sfx.js`: stadium sound, a clean port of the old prototype's behaviour.
- `music.js`: procedural menu and pre-match music.

**Screen and route (`src/ui/`):**
- `screens/match.js`: `mountMatch(root, opts)` plus the route `mac/:id/canli`.
- `css/match.css`.
- `port-config.js`: `MATCH_SCREEN`. This is T5's file; I changed it because its own comment invites it.

**Tests and harnesses (`tests/`):**
- `tests/render/render.test.mjs`.
- `pitch-harness.html` and `match-harness.html`. Harness parameters: `seed`, `euro`, `ko`, `et`, `att`, `mode`, `speed`, `demo=1`, `find=gather|goal|smother|skill`, `capture=1`.
- `mount-detached.html` + `mount.check.cjs`: browser regression check for the canvas size after the router's detached mount.
- `det-page.html`: determinism probe that lists Math calls differing between JS engines.
- `demo-segs.js`.
- `tests/fixtures/teams.js` and `mock-match.js`.

## API (short)

**`mountMatch(root, opts)`**
- Options: `{engine|match, home, away, seed, comp, venue, userSide, fav, mode:'full'|'extended'|'key', speed, lite, onHalfTime, onFullTime, onLeave, openSheet}`.
- Returns a controller. With `manualClock`, `advance(dt)` steps the screen by hand.

**`wrapEngine(api, ctx)`**
- Returns `{state, events, teams, on, step, resume, result, report, setTactics, sub, shout, ratings, raw}`.
- Events use the presentation vocabulary: pass, skill, dribble, tackle, shot, save, gk, goal, restart, card, whistle, penkick, and others.
- `save` carries `kind` (catch / tip / parry / smother), `z` (height) and `dive` (N or S).
- A keeper's `pass` carries `how` (roll / throw / kick / goalkick), taken from the engine's `keeper distribute` event.
- `gk` events have `k`: claim (high ball), pickup (loose ball in the box), punch, smother, sweep, or gather (springing onto a parried ball).

**Director (`createDirector(match,{mode,fixedSegs,compactReplay})`)**
- Highlight segments with real build-up: from 5 to 14 s before the event, or from the start of the possession chain.
- It skips between segments at 45×.
- Goal replays use 2 angles: TV, then behind the goal at 0.5×. Penalty and direct free-kick goals start the replay at the run-up.

**HUD:** `createHud(host,{home,away,comp,venue})` provides:
- score bug and clock;
- ticker and flashes;
- TEKRAR letterbox and skip note;
- shoot-out board;
- intro card, with a Euro-night variant.

**SFX:**
- Lifecycle: `init`, `setVenue(stadium, attendance, ctx)`, `stop`, `dispose`.
- Per event and per tick: `onEvent(e,ctx)` returns a crowd reaction; `update`.
- Settings: `setQuiet` (fast-forward), `setOn`, `setVolume`. Keys: `menajer2_sfx_on` and `menajer2_sfx_vol`.

**Music:** `play('menu'|'prematch'|'none')`, `sting`, `duck`. On/off and volume are separate settings: `menajer2_music_on` and `menajer2_music_vol`.

## Goalkeeper mapping (owner priority)

| Engine event | Presentation |
|---|---|
| Ball within 26 m, or a shot coming | `gk_ready` stance (weight on the toes), side-stepping with the shooter, camera tightens slightly |
| save held, close range, at the feet (dist < 9, z < 1.0) | `gk_smother` (spread, then hold), then get up holding the ball |
| save catch | Ready stance, then a dive or a mid-height catch (`gkcatch`). The keeper holds the ball visibly until he distributes it. |
| save tip | Fingertip dive, `tipS`/`tipN` |
| save parry | Low (`diveL*`), mid (`dive*`) or high (`diveH*`) dive by shot height, or a body parry |
| keeper claim / punch on a cross | `gk_claim` (catch high, then hold) or `gk_punch` |
| keeper claim of a loose ball on the ground | **New:** `gkcatch` pick-up, then hold. A high catch only when an aerial flight ended that tick. |
| parry / punch that runs loose and the keeper reaches it | **New:** `gk` gather: he springs onto it (`gk_smother`) and holds it. "X seken topun üzerine atlayıp kontrol etti." |
| parry the engine hands straight back to the keeper | **New:** the view spills the ball about 2 m off his hands for 0.75 s, he springs onto it, then holds it |
| keeper smother / sweep (engine `keeper` events) | smother: `gk_smother` and hold. Sweep (outside the box): plays it with his feet, no hand animation. |
| keeper distribution (`keeper distribute {how}`) | `gk_roll` / `gkthrow` / `gkkick` (punt, drop-kick, kick) / long-pass kick (goal kick). The ball leaves on the contact frame. Before this fix every distribution showed a claim. |
| penalty / shoot-out kick | Ready stance locked on the weight-shift frame (early shift), then a dive with height |
| goal conceded | **New:** a late dive toward the corner the ball went in; a near-body goal gets a catch reach. The ball stays in the net. |

## Assets and sizes (honest)

**Sprites** (`assets/sprites`): 11 MB on disk (10.5 MB of PNG).

| Item | 1x | 2x |
|---|---|---|
| core page | 0.46 MB | 1.25 MB |
| act page | 0.67 MB | 1.83 MB |
| skill page | 0.59 MB | 1.62 MB |
| gk page | 0.71 MB | 2.0 MB |
| goals | 0.19 MB | 0.75 MB |

- Atlas JSON is 75 KB.
- 2x pages load only on desktop with devicePixelRatio ≥ 1.25, and only for run, idle, dribble and fall.
- Phones use 1x and the 256 px grass tile.

**Audio** (`assets/audio`): 7.8 MB, 28 mp3 files. These are the existing Freesound recordings, already credited.

**T3 code:** about 236 KB of source, with no build step.

**Runtime memory:**
- Decoded sprite planes: 5.7 MB (core only) to 17 MB (core + act), up to 44 MB with the gk and skill pages.
- Recoloured sheet cache: 22–29 MB, with a budget of 28 MB (lite) or 32 MB. 1x core and act pages stay decoded; skill and gk pages are freed after 8 s unused.
- On phones the body sheets use 3 skin tones instead of 7, so they fit the cache with no evictions.
- **Intro card (round 2):** sprites load, then the tinted sheets for these players' real looks (`pitch.warm`) and the crowd build in 10–16 ms timer slices. Play starts when both are done; caps are 6 s for the crowd and 12 s overall.
  - Measured on the throttled phone: 4.2–5.9 s. On desktop it is under 2 s.

## Performance (honest)

The measurement machine is a headless Chromium on a 4-core VM with no GPU (software canvas).
- Desktop, 1366×768: steady state is **55 fps** (rAF). Canvas paint averages 2.8 ms (p95 4.4 ms). The rAF ceiling here comes from the headless compositor, not from our drawing.
- Phone, 390×844, touch, lite path, CPU throttled 4× (round 2):
  - per-second fps from the first second of play: **33–58, never under 30**. Best run: play at 4.2 s, then min 33 and typically 41–58 fps.
  - Paint averages 9–12 ms per frame.
  - The VM had load average 7–9 from other teams' jobs, so single-second dips are noise. Two earlier runs with a smaller cache had seconds at 23–29 fps, caused by evictions and page re-decodes; both are fixed.
  - Before round 2 the first ~10 s ran at 28 fps.
- No real device has been tested. A mid phone with a GPU canvas should do better than the throttled VM.
- Recording load: under capture, paint averages 4–5 ms with p95 10–20 ms.

## Credits (sent to T5, `requests/t5.md`)

- Keeper poses: Blender renders made by the team (CC0, our own).
- Procedural music: original, generated in code.
- Stadium audio: the existing Freesound list, unchanged.
- No new third-party assets.

## Gaps / known issues

- **Shoot-out:** the engine gives a result per kick only, so the adapter stages the runner and keeper positions. A dive side and height from the engine would be better (asked in `requests/t2.md`).
- **Determinism (measured, not fixed: not cheap and not in T3's files):** Node 22 (V8 12.4) and Chromium 158 return different last-bit results from `Math.atan2`, `exp`, `log`, `cos`, `pow`, `sin` and `atan`.
  - Over 12,000 ticks of seed 9: 6,340 atan2, 938 exp, 413 log, 194 cos, 56 pow, 12 sin and 1 atan calls differ. `sqrt` and `hypot` agree.
  - The first visible divergence is at tick 3150; events differ after that. The same will happen between browsers or Chrome versions.
  - Fix for T2: a pure-JS fdlibm `dmath.js` (about 250 lines) used in place of `Math.*` in the engine, or store event logs instead of re-simulating. Details and the probe are in `requests/t2.md`.
  - The demo and the harness therefore pick their moments in the page (`demo-segs.js`).
- **App integration (T5/T1 side, reported):**
  - `gameday.js` reads `globalThis.Script` at import, before T1's port loads it, so `openTeamTalk` returns null in the app. The live screen then uses its own "İkinci yarıya başla" button at half time.
  - The result screen's xG chart logs NaN SVG errors when a goal minute is `'45+2'`.
  - A Devam crash in July 2027: continental league-phase draw failed for ASK.
- **App re-render:** app.js re-renders the current screen on every `world` change. The live route keeps its running element across re-renders and destroys it on `hashchange`. A router teardown hook would be cleaner (asked in t5.md).
- **Stands (round 2):** the visual system (§10–11) has no stand palette ("always night", club colours on kits), so T3 chose:
  - seats in the home club's colour, dimmed for night;
  - concrete stair aisles every 9 m;
  - a realistic crowd mix: about 30% club shirts in the main stands and about 62% behind the goal and in the away end, the rest in mostly dark night jackets;
  - an away block in the away club's colours, with an empty segregation strip.
  - Concrete and roof tones are still T3's (#4A4843); visual can override them. The tv view shows dark sky corners at the extreme ends of the pitch.
- **Kit clash (round 2):** claret vs red (Trabzonspor vs Antalyaspor) was not detected. Same-hue saturated shirts now clash too, and the away side changes kit (tested).
- **Shared surnames** in commentary (two "Aslan"s) are not told apart. It would need first initials; this is in Script's area (asked in t1.md).
- **Gather visibility:** parries that the keeper reaches again are rare with T2's current rebound model: 3 in 12 seeded matches in Node.
- **Live route fixes (round 2):**
  - The canvas was drawn at 200 px and stretched (blurry), because the router mounts screens detached. Fixed with a ResizeObserver; browser check watched failing, then passing.
  - A finished fixture opened on `canli` now goes to the result screen instead of replaying.

## Competitor checklist

| Competitor feature | Our implementation | Status |
|---|---|---|
| WLF: readable 2D view with several views | top 2D, tv broadcast, behind-goal replay cameras, 3 zoom levels, follow with lead | Done |
| FM: 3D players / animations "look like real football" | Blender-rendered 8-direction sprites; run cycle locked to ground speed; contact-frame passes and shots; turns through intermediate directions; blending without pops | Done |
| FM: better goalkeepers | Ready stance, low/high/fingertip dives, catch and hold, parry, punch, claim, smother, roll/throw/kick, penalty weight shift, late dive on goals | Done |
| FM/WLF: skill moves | 9 engine skills, each with its own clip; slow-motion and zoom emphasis; Turkish chip ("BACAK ARASI"); defender `def_beaten` timed to the move | Done |
| FM: key / extended / full highlights | Önemli anlar / Genel özet / Tümü, with real build-up before each highlight | Done |
| FM/WLF: goal replays (WLF froze after replays) | 2 angles; skippable ("Tekrarı geç"); the live score stays on the bug during the replay; the replay's first frame cuts straight to the replay (tested) | Done |
| FM: celebrations | Scorer runs to the corner, team-mates gather, camera follows; the ball stays in the net | Done |
| FM: crowd and atmosphere | Fans scale with attendance; home-colour seats with stair aisles; realistic shirt/jacket mix; away block with a segregation strip; reactions | Done |
| FM: stadium sound | Real recordings; venue model (size, reverb); home boos when losing; chants (chant5 is a chant only); away end panned right; quiet in fast-forward; stops on leave | Done |
| FM: commentary text | Turkish ticker and feed using `ek()` suffixes. The full Script.live commentary is T1's (requested). | Done (T1 upgrade pending) |
| FM22–24 Data Hub: xG, momentum | Momentum bar; xG in stats; shot map (SVG) | Done |
| FM: in-match full player stats | Live ratings, condition and cards per player in Oyuncular | Done |
| FM24: touchline shouts (missing in FM26) | 8 shouts (Bağır…) | Done |
| FM: in-match tactics changes | Mentality / press / tempo segments; full sheet through `openSheet` (T5) | Done |
| FM: substitutions | Queue up to 3, applied at a stoppage or half-time; windows and subs left shown | Done |
| FM: substitution suggestions with reasons | Not built: needs assistant logic (T2/T4) | Requested in t2.md |
| FM: half-time / full-time team talk | Hooks `onHalfTime` / `onFullTime` → T5 `openTeamTalk`; the second half waits for the talk. The screen's own resume button is used when the scene is missing. | Done (the T5 scene needs its Script fix) |
| FM: penalty shoot-out view | Board with 5+ kicks per side; staged runner and keeper; dives | Done (staged) |
| FM: post-match heat and pass maps | End card with goal reel and match report link; heat/pass maps belong in T5's report screen | Partly (T5) |
| FM: Euro / European night presentation | Intro card with a Euro variant; night floodlight vignette | Done |
| WLF: offside presentation | Offside event in ticker and set-piece line; no 3D line | Partly |
| Speed control | 1x/2x/4x/8x; "Sonuca git" with confirm; keys Space, 1–4, S, T, H, V, Z, R/Esc | Done |
| FM26 / WLF performance complaints | Lazy 2x pages; sheets and crowd built behind the intro card; lite phone path with 3 skin tones; ≥30 fps from the first second on the throttled phone | Done |
| Phone play (FM Mobile) | Portrait and landscape layouts; touch controls; lite renderer | Done |
| WLF "ghost" players bug | Play starts only after sprites load (intro card), so no placeholder players | Done |

# T3 — Match Presentation (Futbol Menajer 26)

**Status: done and working on the real T2 engine.**
- The match screen, pitch, crowd, highlights and replays, HUD, stadium sound and music all run.
- 28 unit tests pass: `node --test tests/render/render.test.mjs`.
- Demo: `studio/t3-demo.mp4`, 28.7 s. It was captured frame-exact from a real engine match (seed 12) and reviewed frame by frame. It shows:
  - a parry save and a catch save;
  - a penalty goal: the keeper dives the wrong way, then the celebration with team-mates gathering;
  - the replay from behind the goal in slow motion;
  - a nutmeg skill move with zoom and a label, then a shot.
- Screenshots (no console errors or warnings): `studio/t3-shot-desktop.png` (1366×768), `t3-shot-phone-portrait.png` (390×844) and `t3-shot-phone-landscape.png` (844×390).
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
- `pitch-harness.html` and `match-harness.html`. Harness parameters: `seed`, `euro`, `ko`, `et`, `att`, `mode`, `speed`, `demo=1`, `capture=1`.
- `demo-segs.js`.
- `tests/fixtures/teams.js` and `mock-match.js`.

## API (short)

**`mountMatch(root, opts)`**
- Options: `{engine|match, home, away, seed, comp, venue, userSide, fav, mode:'full'|'extended'|'key', speed, lite, onHalfTime, onFullTime, onLeave, openSheet}`.
- Returns a controller. With `manualClock`, `advance(dt)` steps the screen by hand.

**`wrapEngine(api, ctx)`**
- Returns `{state, events, teams, on, step, resume, result, report, setTactics, sub, shout, ratings, raw}`.
- Events use the presentation vocabulary: pass, skill, dribble, tackle, shot, save, gk, goal, restart, card, whistle, penkick, and others.
- `save` carries `kind` (catch / tip / parry / smother), `z` (height) and `dive` (N or S). A keeper's `pass` carries `how` (roll / throw / kick).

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
| keeper distribution | `gk_roll` (< 22 m), `gkthrow` (< 40 m) or `gkkick`. The ball leaves on the contact frame. |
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
- Recoloured sheet cache: 15–29 MB, with a budget of 14 MB (lite) or 28 MB.
- The crowd builds in idle chunks: 0.6–6 s on desktop and up to 9 s on a throttled phone. An intro card covers the build, with a 6 s timeout.

## Performance (honest)

The measurement machine is a headless Chromium on a 4-core VM with no GPU (software canvas).
- Desktop, 1366×768: steady state is **55 fps** (rAF). Canvas paint averages 2.8 ms (p95 4.4 ms). The rAF ceiling here comes from the headless compositor, not from our drawing.
- Phone, 390×844, touch, lite path, CPU throttled 4×:
  - first 10 s, while kit sheets are still being built: **28 fps** (paint avg 21.7 ms);
  - steady state after that: **48 fps** (paint avg 10.5 ms, p95 18 ms).
- No real device has been tested. A mid phone with a GPU canvas should do better than the throttled VM.
- Recording load: under capture, paint averages 4–5 ms with p95 10–20 ms.

## Credits (sent to T5, `requests/t5.md`)

- Keeper poses: Blender renders made by the team (CC0, our own).
- Procedural music: original, generated in code.
- Stadium audio: the existing Freesound list, unchanged.
- No new third-party assets.

## Gaps / known issues

- **Shoot-out:** the engine gives a result per kick only, so the adapter stages the runner and keeper positions. A dive side and height from the engine would be better (asked in `requests/t2.md`).
- **Determinism:** the same seed gives different events in Node and in Chromium (floating-point differences). The demo therefore picks its moments in the page (`demo-segs.js`), not from fixed times.
- **Missing in the T1/T5 port:**
  - `sel.matchSetup(id)` and `act.finishMatch` do not exist yet. Until they do, the live route sends users without a career back to the home screen (requested in t1.md and t5.md).
  - The dressing-room scene at half-time is T5's. Our hook is `onHalfTime`.
- **Look placeholders:** stand concrete, seat, roof and board colours wait for visual (`requests/visual.md`). The tv view shows dark sky corners at the extreme ends of the pitch.
- **Shared surnames** in commentary (two "Aslan"s) are not told apart. It would need first initials; this is in Script's area (asked in t1.md).
- **Parry follow-up:** after a parry the engine gives the keeper the ball, so he collects it like a field player instead of diving on it.
- **Phone warm-up:** the first ~10 s run under 30 fps on the throttled VM while sheets build. Pre-warming the sheets during the intro card would fix it (next step).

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
| FM: crowd and atmosphere | Fans scale with attendance; club colours; away end; reactions | Done |
| FM: stadium sound | Real recordings; venue model (size, reverb); home boos when losing; chants (chant5 is a chant only); away end panned right; quiet in fast-forward; stops on leave | Done |
| FM: commentary text | Turkish ticker and feed using `ek()` suffixes. The full Script.live commentary is T1's (requested). | Done (T1 upgrade pending) |
| FM22–24 Data Hub: xG, momentum | Momentum bar; xG in stats; shot map (SVG) | Done |
| FM: in-match full player stats | Live ratings, condition and cards per player in Oyuncular | Done |
| FM24: touchline shouts (missing in FM26) | 8 shouts (Bağır…) | Done |
| FM: in-match tactics changes | Mentality / press / tempo segments; full sheet through `openSheet` (T5) | Done |
| FM: substitutions | Queue up to 3, applied at a stoppage or half-time; windows and subs left shown | Done |
| FM: substitution suggestions with reasons | Not built: needs assistant logic (T2/T4) | Requested in t2.md |
| FM: half-time / full-time team talk | Hooks `onHalfTime` / `onFullTime` → T5 `openTeamTalk` | Done (scene is T5's) |
| FM: penalty shoot-out view | Board with 5+ kicks per side; staged runner and keeper; dives | Done (staged) |
| FM: post-match heat and pass maps | End card with goal reel and match report link; heat/pass maps belong in T5's report screen | Partly (T5) |
| FM: Euro / European night presentation | Intro card with a Euro variant; night floodlight vignette | Done |
| WLF: offside presentation | Offside event in ticker and set-piece line; no 3D line | Partly |
| Speed control | 1x/2x/4x/8x; "Sonuca git" with confirm; keys Space, 1–4, S, T, H, V, Z, R/Esc | Done |
| FM26 / WLF performance complaints | Lazy 2x pages; chunked crowd build; lite phone path; fps figures above | Done (phone warm-up gap) |
| Phone play (FM Mobile) | Portrait and landscape layouts; touch controls; lite renderer | Done |
| WLF "ghost" players bug | Play starts only after sprites load (intro card), so no placeholder players | Done |

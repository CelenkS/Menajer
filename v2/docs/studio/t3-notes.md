# T3 — Match Presentation (Futbol Menajer 26)

**Status: done through round 3. It works on the real T2 engine and in the real career (live route end to end).**
- The match screen, pitch, crowd, highlights and replays, HUD, stadium sound and music all run.
- 51 unit tests pass: `node --test tests/render/render.test.mjs`. Three browser checks also pass: `NODE_PATH=$(npm root -g) node tests/render/mount.check.cjs` (needs the local server). A touch-phone check passes too: `NODE_PATH=$(npm root -g) node tests/render/phone.check.cjs`.
  - The canvas is sized after a detached mount.
  - No pane or control prints a stray null, undefined or NaN.
  - Team-mates who share a surname get distinct names.
- **Real career, end to end (re-run in round 3):** tested in Playwright on real mode, seed 7, Trabzonspor vs Antalyaspor.
  - Route: new career → Devam to match day → `#/mac/:id/canli` → T5's half-time dressing-room scene (it opens now) → second half → "Sonuca git" → `act.finishMatch` → `#/mac/:id/sonuc`.
  - Result 1–0 was recorded, with no console errors.
  - Screenshots: `t3-shot-career-live.png`, `t3-shot-career-result.png`.
- Demo: `studio/t3-demo.mp4`, 29.3 s, 1280×720, 30 fps, H.264, 7.5 MB, no audio track (canvas frames only). Re-recorded in round 4 with the round-3 palette, Archivo and the new HUD. It was captured frame-exact from a real engine match (harness `?seed=5&demo=1&capture=1`) and reviewed frame by frame. It shows:
  - an opponent's open-play goal (Çorum 0–1, Erdem 66', assist Bulut), the celebration, and the "Gol" event card on the lower third;
  - the TEKRAR replay from behind the goal in slow motion;
  - a skill move (KROKET label) leading to a shot;
  - a diving parry save at 81'.
  - Engine snapshot: `src/match/engine.js` as of 23:38:51 (T2's balance round). If T2 changes the engine again, the seed may stop producing these moments. To re-record: `t3_demofind.js <seeds>` to pick a seed, then `t3_cap.js "<harness>?seed=N&demo=1&capture=1" outDir`, then ffmpeg at 30 fps. `t3_cap.js` exits with code 2 if the seed has no demo moments.
- Post-match maps (T5 round 5): at full time the live screen puts `result.viz` on the result (format from requests/t2.md, built by `src/render/viz.js`, sampled every 5 s of match time in `wrapEngine`) and passes `report` as a third argument to `act.finishMatch`. Tests: 2 unit tests, plus a phone check that the full-time result carries the block.
- Harness screenshots (round 3, no console errors or warnings):
  - `studio/t3-shot-desktop.png` (1440×900, an opponent's goal card on the lower third);
  - `t3-shot-phone-portrait.png` (390×844);
  - `t3-shot-phone-landscape.png` (844×390).
- Nothing was committed or pushed.

## Round 3: stadium palette, Archivo, live HUD after the mockup, event log

**Palette (`src/render/palette.js`, the director's values from `requests/t3.md`):**
- Stands: concrete, tier lip and under-tier shadow come from the stand tile's baked luminance in three stops. Seats are `mix(club-1, #1C262A, 0.45)` at night and `mix(club-1, #6E7775, 0.25)` by day.
  - At night a seat is darkened toward the base until L* ≤ 60 (tested with white, yellow and light blue clubs).
  - Away block `#3E4A4D`. Segregation strip `#2A3437` under netting. 1 px railings `#7E8A8C` down the aisles and along the front.
- Roof: sky gradient, soffit, girders and fascia with a `#2F3E43` top edge, then floodlight panels. The glow (`rgba(234,246,242,.55)` → 0 over 190 px) is drawn at night only.
  - At the default broadcast zoom the stand fills the top of the frame, so the roof shows only in wide views and replay cameras.
- Crowd clothing: your nine neutrals, plus denim and tan at 4 % each (tested). Maroon is removed. Trousers use your four values.
- Boards: `#101719` face with `#5E6E70` ink. One panel in four uses çini ink; two home panels use club-1 with club-2 ink; texts are only MENAJER 26, the city and the home club (tested).
- Turf: the grass tile's mean is #2D6A44, so a multiply tint brings it to your night or day stripes. The runoff is 6 % darker.
- Chalk is `rgba(244,248,246,.86)`; posts are `#F4F7F2`.
- Canvas labels: `rgba(9,15,16,.86)`, text `#E9F0EE`, 4 px radius, kit-colour edge.
- Event label colours: success `#38D3B7`, fail `#FF7D5E`, cards `#F4C744`.
- The ball carrier ring is now çini (amber is reserved for cards).
- New: a dashed pass line `rgba(56,211,183,.75)`, 2 px, dash 6/6, from the ball to the receiver while a pass travels.

**Archivo:**
- Labels use Archivo 700 12 px, or 600 11 px when small (tested; no Barlow anywhere in T3 files).
- Boards and the front-rail banner use Archivo 800 with `ctx.fontStretch = 'expanded'` where the context supports it, and plain Archivo otherwise.
- `fontsReady()` loads the weights through `document.fonts.load`, and the boards are re-baked once the font is ready.

**Live HUD after `mockups/live.html` (`hud.js`, `match.js`, `match.css`):**
- Score bug: korner plate on `--hud-glass` with crest (`ui.js` `crest()`) and the three-letter abbreviation.
  - The abbreviation is upper-cased with Turkish rules (`abbrOf`: "isi" → "İSİ", tested). This fixes T5's lower-case report.
  - Wide black tabular digits, a turquoise clock block with stoppage time, and the own-team underline in `--club-ui`.
  - Desktop chips below: possession and the current set piece.
- `--club-ui`: the user's kit colour, lightened until it has 3:1 contrast on the glass. A white or pale kit falls back to the club colour. Bars, the underline and the momentum chart all share it.
- Momentum panel "Oyunun akışı", top right:
  - smooth area, our side up in `--club-ui`, the opponent down in grey;
  - goal dots in çini (ours) and coral (theirs);
  - "X baskıda" when one side is on top.
- Lower-third event card at the bottom centre, for events only:
  - goal: çini block for ours, `--ev-goal` block for the opponent's, crest, "Name, 67'", how, assist and the score;
  - red card, yellow card, penalty and substitution.
  - The old running ticker and the centre flash are gone; commentary lives in the Anlatım feed.
- Assistant whisper "Yardımcı antrenör", from T2's `advice` events (tired, booked, injured, duel): buttons "Değiştir" (opens Oyuncular with that player picked) and "Sonra".
- Side panel tabs İstatistik | Oyuncular | Anlatım. İstatistik shows:
  - stat rows: number, label over a split bar, number, our side first;
  - our XI with condition bars and ratings (low condition in yellow, ratings in çini or coral);
  - "Olaylar" (goals, cards, subs);
  - the shot map.
- Control bar: the korner play button, 1×/2×/4×/8×, Tümü/Genel özet/Önemli anlar, Değişiklik with "n / 5", Taktik, then shout chips (Baskı yap, Sakin ol, Hücum et, Topu tut). After that: camera, zoom, music, stadium sound and Sonuca git.
  - All four chips show at ≥1561 px and two at 1440 px. Below 1440 px they move to the Oyuncular pane, which already has every shout.
- Phone portrait: the bug overlays the top of the pitch at full width, and the lower third spans the stage. Below them come the side panel, then the controls in two rows.
- Phone landscape: the pitch is full-bleed, and the side panel slides in from a panel button, as in the mockup.

**T2 event log:**
- `render/replay.js` `compactLog(events)` keeps goals, shots (x/y/xG), cards, subs, penalties and saves (tested). It is about 2–6 KB per match as JSON.
- The live screen attaches it as `result.log` before `onFullTime`, so T1 can store it with the fixture. Asked in `requests/t1.md`.
- On screen, the shot map, momentum and "Olaylar" are read from the same normalised event log.
- `advice` events now pass through the adapter (test watched failing without it).

**Shared surnames (coordinator follow-up):**
- "Polat çıktı" twice in Olaylar was not a double substitution. Traced in Node: Mersin's Polat (#706) and Çorum's Polat (#911) were each replaced, and no player was subbed off twice in seeds 3, 7 or 11. Opponent events now carry the team name: "Aslan girdi, Polat çıktı (Çorum)".
- Team-mates who share a surname are now told apart everywhere on the live screen (event cards, Olaylar, commentary, pitch labels, player lists) by `render/names.js` `displayNames`:
  - "B. Doğan" / "A. Doğan";
  - the full first name if the initials collide too;
  - the shirt number if the full names are identical (the fixture squads have two "Barış Kurt").
- Three unit tests cover it. A browser check (player list has no duplicate names) failed on the old code with `["Aslan","Aslan","Demir","Kurt","Bulut","Doğan"]`, then passed.
- T1 is informed; no data is needed.

**Phone polish (T5 round 4), checked by `tests/render/phone.check.cjs`** (touch phone 390×844; it failed on the old code with skip 36×40, dialog 195 px, and the score on 3 lines; now it passes):
- The full-time card shows the crest and abbreviation on phones (full short name on desktop) and never wraps the score.
- The confirm dialog is a full-width bottom sheet on phone portrait.
- Possession and pass accuracy read "–" until the first pass.
- Touch targets are at least 44×44 px with a coarse pointer.
- Also fixed:
  - the double stoppage display "90+7' +6" (unit test watched failing first);
  - event cards no longer linger under the end card;
  - card timers now follow the screen's frame clock, not `setTimeout`, so frame-exact capture and slow devices keep a card for the same match time.

**Bug fixed with a regression check:** the Oyuncular pane printed "null" when no substitution was queued (`replaceChildren(null)`). The new browser check failed on the unfixed code (`nulls: ["players"]`), then passed.

## Files (all under v2/)

**Rendering (`src/render/`):**
- `adapter.js`: `wrapEngine(engineApi,{home,away,attendance})` turns T2's engine into the presentation contract. It also stages the shoot-out and the goal celebration.
- `tape.js`: 10 Hz frames with Catmull–Rom interpolation, plus an odometer so feet plant in step with ground speed.
- `anim.js`: maps each event to animation clips, keeper animations included.
- `pitch.js`: draws the pitch. `camera.js`: top, tv and two behind-goal cameras. `sprites.js`: atlas pages, kit recolouring, lazy 2x.
- `crowd.js`, `highlights.js` (the director), `replay.js`, `hud.js`, `commentary.js`, `palette.js` (stadium and canvas colours, Archivo helpers).

**Sound (`src/audio/`):**
- `sfx.js`: stadium sound, a clean port of the old prototype's behaviour.
- `music.js`: procedural menu and pre-match music.

**Screen and route (`src/ui/`):**
- `screens/match.js`: `mountMatch(root, opts)` plus the route `mac/:id/canli`.
- `css/match.css`.
- `port-config.js`: `MATCH_SCREEN`. This is T5's file; I changed it because its own comment invites it.

**Tests and harnesses (`tests/`):**
- `tests/render/render.test.mjs`.
- `pitch-harness.html` and `match-harness.html`. Harness parameters: `seed`, `euro`, `ko`, `et`, `att`, `mode`, `speed`, `demo=1`, `find=gather|goal|smother|skill`, `capture=1`, `day=1` (day palette).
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

**Round 3 re-measure (same VM, load average about 5–6):**
- Desktop 1366×768: play at 1.7 s, then 51–60 fps.
- Phone 390×844 with 4× throttle: play at 3.3–5.7 s, then 40–58 fps; every full second of play was ≥40.
- The roof and floodlight glow cost nothing at the default zoom, because they are off-screen.
- Desktop paint averages 2.8–3.9 ms (p95 4–6 ms).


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
  - Fixed by T5 since round 2: the half-time dressing-room scene now opens from the live screen. The screen's own "İkinci yarıya başla" button remains the fallback.
  - The result screen's xG chart logs NaN SVG errors when a goal minute is `'45+2'`.
  - A Devam crash in July 2027: continental league-phase draw failed for ASK.
- **App re-render:** app.js re-renders the current screen on every `world` change. The live route keeps its running element across re-renders and destroys it on `hashchange`. A router teardown hook would be cleaner (asked in t5.md).
- **Stands:** the round-3 palette replaced T3's own tones (see Round 3). Known limits:
  - the front-rail banner text (7 px on the crowd texture) smears slightly where the stand plane is sliced;
  - the replay cameras show the dark background beside the end stand.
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
| FM: commentary text | Turkish feed (Anlatım) using `ek()` suffixes, plus lower-third cards for events only. The full Script.live commentary is T1's (requested). | Done (T1 upgrade pending) |
| FM22–24 Data Hub: xG, momentum | "Oyunun akışı" momentum panel on the pitch with goal dots; xG in stats; shot map (SVG); the key-event log is stored with the result | Done |
| FM: in-match full player stats | Live ratings, condition and cards per player in İstatistik and Oyuncular | Done |
| FM24: touchline shouts (missing in FM26) | 4 shout chips in the control bar (all 8 in Oyuncular) | Done |
| FM: in-match tactics changes | Mentality / press / tempo segments; full sheet through `openSheet` (T5) | Done |
| FM: substitutions | Queue up to 3, applied at a stoppage or half-time; windows and subs left shown | Done |
| FM: substitution suggestions with reasons | "Yardımcı antrenör" whisper from T2's advice events (tired, booked, injured, duel) with "Değiştir" / "Sonra" | Done |
| FM: half-time / full-time team talk | Hooks `onHalfTime` / `onFullTime` → T5 `openTeamTalk`; the second half waits for the talk (it opens in the real career now). The screen's own resume button is the fallback. | Done |
| FM: penalty shoot-out view | Board with 5+ kicks per side; staged runner and keeper; dives | Done (staged) |
| FM: post-match heat and pass maps | End card with goal reel and match report link; heat/pass maps belong in T5's report screen | Partly (T5) |
| FM: Euro / European night presentation | Intro card with a Euro variant; night floodlight vignette | Done |
| WLF: offside presentation | Offside event in ticker and set-piece line; no 3D line | Partly |
| Speed control | 1x/2x/4x/8x; "Sonuca git" with confirm; keys Space, 1–4, S, T, H, V, Z, R/Esc | Done |
| FM26 / WLF performance complaints | Lazy 2x pages; sheets and crowd built behind the intro card; lite phone path with 3 skin tones; ≥30 fps from the first second on the throttled phone | Done |
| Phone play (FM Mobile) | Portrait and landscape layouts; touch controls; lite renderer | Done |
| WLF "ghost" players bug | Play starts only after sprites load (intro card), so no placeholder players | Done |

## Round 6 (keeper realism, offside, name tags, analysis view, ceremony and choreography)
**Keeper.** Root causes of "he jumps backwards": (1) the old dive frames were baked in the side view only and `frameKey` forced it, so the behind-goal cameras showed the dive going into depth; (2) `ctx.goalX(side)` is the goal a side *attacks*, but the keeper code treated it as his own, so he faced his own net. Now: dives are baked in all 5 views and on both sides (`gkdM/L/H`, `gktip`, `gkblk`, `gkdC`, `gkup` + L/R), `saveStyle` picks smother/spread/block/claim/punch/chest/parry/low/high/tip, `gkTimeline` gives set hop, push-off, contact, landing, getting up; `keeperAt` moves him along the goal line with smoothstep easing. A catch on landing no longer ghosts (`fadeKey`: one fade key per clip). Lab: `tests/render/gk-lab.html`.
**Offside.** Linesmen on both touchlines (`render/officials.js`) follow the second-last defender, raise the flag on T2's offside event and point it; whistle; HUD "Ofsayt".
**Name tags.** Pill over the ball carrier (`render/carrier.js`), Sofia Sans Condensed, fades in 0.18 s, out 0.7 s after he loses the ball, keeps clear of the ball, one at a time. Setting `menajer2_match_names` = none | carrier (default) | all; N key / tag button.
**Analysis view ("Analiz").** `render/analysis.js`: nearest-player space control (1 m grid, drawn as merged runs), defensive line height (last outfield player), convex-hull team shape with width × length, 4 s trails from the tape, speeds (km/sa), heat (home / away / player on the ball, from the 1 s sampler). Button "Analiz" or A; then C D T H S K toggle layers. Panel: possession, passes, space, shape, line. Same in replays and highlights (the tape). Off by default; on a phone the speed labels start off. Distance covered and top speed (`createRunStats`) are in the stats tab and in `viz.run`; per-player heat in `viz.ph` (requests/t1.md). Idea credit: pitch-replay (MIT, Sujar Henry), sent to T5.
**Ceremony + choreography.** `render/tifo.js` (12 patterns, 6 original Turkish lines, level 0–3 from fill × size, derby / final / decider), `render/crowd.js` (cards over the fans at 0.25 m, two shimmer variants, card-flip and rise reveals, end-stand texture of its own, Mexican wave, confetti, flares + smoke), `render/ceremony.js` (13.5 s: lights strike up, end-stand flip, pan along the main stand, walk-out from the tunnel, line-up, centre-circle crest flag), `camera.js` `setCine`. Two tiers when `seats > 30000`; tunnel and benches on the near touchline. Crowd cutaways after goals (2.6 s) and big chances (1.4 s). Settings for T5: `menajer2_match_cere` on/off, `menajer2_match_flares` on/off, `menajer2_match_quality` auto/high/low.

## Round 7 (T3)
**Restarts (user bug, done first)**
- The renderer added no holds: the tape shows engine positions as they are. The long waits were engine dead time (probe, seed 4, before T2's fix: free kick 32 s, corner 34 s, goal kick 29 s, throw-in 13 s; after it: 10.5, 16.8, 7.7 and 4.6 s).
- New dead-ball pacing in the director (`deadCut` and `DEAD` in render/highlights.js): it shows 1 s of the stoppage, then cuts to just before the kick (throw-in 1.4 s, goal kick 1.8, corner and free kick 2.4, penalty 3.2). After a goal, the celebration and replay play out, then the walk back is cut to 1.6 s before kick-off. This works in every mode and at every speed.
- On screen per dead ball:
  - 1×: free kick 3.4 s, goal kick 2.8, throw-in 2.4, corner 3.4, penalty 4.2;
  - 2×: about half of that;
  - 4×: 0.6 to 1.1 s.
- Probe: `node tests/render/restart-probe.mjs [seed] [minutes]`.
- Goal replays now run 1.5× at 2× speed (they already ran 2× at 4×).
- tape.js: a teleport (set-piece placement) no longer bends the Catmull–Rom curve of the next span (players swung up to 0.8 m back toward their old spot).
- The free-kick foam line now draws: the tape stores the restart x,y, and the engine kind 'fk' is accepted.
- Shoot-out line-up: one line across the centre circle on the halfway line, arm in arm, each team on its own half (`penLine`). The waiting keeper stands by the corner of the box.
- In-match penalty "two columns": these come from the engine's penSetup (x 17.4 and 17.8, along y). Sent to requests/t2.md.

**Ceremony card and crest**
- The card now shows at t 1.6–4.5 s (`INTRO`), before the flag starts at t 5 (`FLAG_T0`), so they never overlap (regression test). During the ceremony the card has no backdrop blur.
- Crest: render/crestbmp.js draws the shapes from the SVG at 256 px and the lettering with the page's own fonts. An SVG drawn through an `<img>` cannot use web fonts, so the monogram fell back to another font. The lettering gets a thin outline in the opposite tone so it stays legible on striped crests. It is drawn with high-quality smoothing.

**Tiers and masts (partial)**
- Big grounds: the end stands have an upper tier (ordinary crowd) above the lower tier (mosaic) with a fascia, in both the end cameras and the tv end view. Each end stand has its own roof slab.
- The main roof now spans only its stand, with sky beyond it.
- Floodlight masts at the four corners: a lattice pole and a lamp bank, glowing at night. They are drawn only above the roof line. I did not see them in any captured frame: the ceremony and live cameras do not show enough sky. Unverified.

**Not done**
- Substitution picker faces, overall and stars. The data path is clear (`sel.player(id)` gives the pview; engine ids are game player ids; `starsEl` needs `sel` and throws in the harness without the port).

**Archivo:** none in canvas code. palette.js FONT and TAG_FONT are Sofia Sans Condensed; the only mention left is a deprecated comment in ds/tokens.css (not ours).

## Round 8 (T3)
- **Goal replay:** the in-match replay is now one angle (the broadcast camera, close), about 7.3 s: real time to 1.2 s before the goal, then 0.6× slow motion with no cut. "Tekrarı uzat" (key E) restarts it as the full two-angle replay; "Tekrarı geç" (R or Esc) skips it. The replay starts 3.8 s after the goal (was 5.6), and the kick-off cut lands 1.2 s before the kick.
  - Goal to kick-off at 1×: 14.6 s (two goals, seeds 4 and 12), down from about 29 s.
  - The post-match highlight reel is unchanged.
  - Test: the default replay is one angle lasting 6–8 s; it fails on the previous plan (2 angles, 19.5 s).
- **Player list (side panel, "Oyuncular"):** each row shows a face, the overall and stars when the game supplies `sel.player` (passed as `o.pview` from routeRender). Every piece is guarded, so the list stays as before without game data.
  - T5's live-tactics panel (drag substitutions) already shows face, overall and stars and is what the "Değişiklik" button opens. I did not touch it; a note is in requests/t5.md.
  - mount.check: rows with a face and an overall, no page errors (harness `?pv=1` stand-in).
  - Stars are only verifiable with a running career; in the harness they are absent by design.
- **Masts:** checked with a high camera in day and night frames (t3-r8-masts-day.png, t3-r8-masts-night.png); they look right, so I kept them. In the end camera on big grounds the masts fall outside the frame; the two-tier end stand is in t3-r8-endstand-tiers.png.

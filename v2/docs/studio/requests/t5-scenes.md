# T5 handoff — cinematic scenes (dressing room, negotiation office, new-signing reveal)

Source: technical-art pass (Blender 5.3 Cycles renders + canvas runtime). Everything lives in
`/tmp/claude-0/s/646580330050/scratchpad/studio/scenes/`. Nothing has been copied into `/home/user/menajer`.

## Ship these
- `scenes/scenes.js`: runtime (~10 KB, no dependencies). It resolves assets from `<script dir>/assets/`.
- `scenes/assets/`: 56 files (57 counting `scenes.json`).
  - **hi** set: 5.78 MB. Plates are 1280x720; character atlases are at 0.75 of that basis.
  - **lo** set: 3.35 MB. Plates are 640x360; character atlases are at 0.5.
  - A client downloads only one set. It picks lo automatically when the canvas is ≤760 device px wide.
  - Each scene loads lazily. Only the plate and the current state are fetched; the next likely states prefetch in the background.

Suggested location in the app: `menajer/scenes/scenes.js` and `menajer/scenes/assets/`. Add both to the PWA cache list if you want offline support.

## API
```js
// dressing room. phase: pre | half | full (pre = tidy room, half/full = towels, bottles)
const dr = await MScenes.playScene(el, 'dressing', {
  clubColors: [club.main, club.sec],          // kit/scarf/crest tint (primary, secondary)
  phase: 'half',
  mood: MScenes.moodFor({ phase: 'half', talk: 'good' | 'ok' | 'bad', gf, ga }),  // or explicit
  playerNames: ['KAAN', 'BURAK', 'EMRE', 'YUSUF', 'OZAN', 'MERT'] // 6 locker plates, left -> right
});
dr.setMood('fired');      // focused | fired | dejected | celebrate  (300 ms crossfade)

// negotiation (transfer or contract renewal)
const of = await MScenes.playScene(el, 'office', { clubColors, state: 'talk' }); // idle talk loop
of.outcome('deal');   // player signs (2 loops) -> stands, handshake, handshake loops
of.outcome('fail');   // head shake -> stands -> walks out; characters fade, empty office remains

// new-signing reveal (after a deal)
await MScenes.playScene(el, 'signing', { clubColors, state: 'shirt' /* or 'scarf' */,
  playerNames: ['Emre Kaya'], number: 10, subline: '4 yıllık sözleşme · Bonservis 6,5 M€', kicker: 'YENİ TRANSFER' });

ctl.stop();   // always call when the view closes (frees canvases, observers)
```
- The canvas fills the container width at 16:9 (`aspect-ratio`). Set the container width; height follows.
- Redraws happen only when the frame changes (6–10 fps). The scene pauses when the canvas is off-screen or the tab is hidden.
- With `prefers-reduced-motion`, a single still frame is shown (the end frame for deal/fail).
- Names are drawn with Barlow Condensed (already in the art bible font set), uppercased with `tr-TR` rules (`İ`).
- `opts.res: 'hi' | 'lo'` forces a set.

## How club colour works (no per-club downloads)
Kits, the hanging shirts, the scarf, the wall crest and the director's tie are rendered in neutral white. Each frame also ships a lossless coverage mask: kA (primary) and kB (secondary). The runtime fills the masks with the club colours and multiplies them over the frame.

## Moods / loops
| scene.state | frames | fps | playback | content |
|---|---|---|---|---|
| dress.focused | 12 | 8 | loop | arms folded, nodding up at the manager, thinker pose, bouncing knee; captain standing |
| dress.fired | 12 | 10 | loop | standing, clapping, fist pump, captain roaring |
| dress.dejected | 12 | 6 | loop | heads down, hands on head, slumped staring up, towel over head; captain hands on hips, shaking head |
| dress.celebrate | 12 | 10 | loop | hops, arms up, clapping overhead, captain arms wide |
| office.talk | 12 | 8 | loop | director gestures, agent leans in, player hand-to-chin |
| office.sign | 8 | 8 | loop | player signs the contract, director watches, agent nods |
| office.deal | 12 | 8 | 0–5 once, 6–11 loop | both stand, handshake pump; agent applauds |
| office.fail | 12 | 7 | once + fade | head shake, stand, walk out; agent shrugs and follows; director hand to forehead |
| reveal.shirt / scarf | 8 | 6–7 | ping-pong | holds shirt (runtime prints name + number on it) / scarf overhead |

Suggested `moodFor` mapping (already in the code; adjust freely):
- **Full time:** win → celebrate, loss → dejected.
- **Pre-match and half-time:**
  - A good talk gives fired when we are behind (or ahead at half-time), otherwise focused.
  - A bad talk gives dejected.

## Visual identity notes
- **Dressing room:** first-person, from the manager's POV; the manager is never shown. Warm 3000–3300 K overhead light, LED strips in the lockers, graphite lockers with dark wood backs, chalk-coloured name plates. The one amber accent is the tunnel lamp on the left side wall.
- **Office:** over the director's shoulder at dusk, with stadium floodlights in the window, a trophy shelf and a framed club shirt. The amber accent is the desk lamp.
- **Reveal:** graphite cyclorama with chalk pitch lines and one amber light strip, laid out like a programme cover. Caption: amber hairline, small-caps kicker, condensed name.
- Club colour appears only on kits, scarves, the crest and the tie. No glows or gradients in the UI layer. Nothing borrowed from FIFA/FC or FM.

## Known limitations
- Characters are rigid-segment figures (no skinning), so they read as a premium figurine or maquette rather than photoreal. Close-up faces are simple, and elbows and knees show joint seams.
- Fired and celebrate: the left-most captain is partly cropped by the frame edge, which is intended for energy.
- Celebrate: a thin strip of shirt hem shows on one player's shorts.
- The office fail walk-out ends with the player still in frame. It is covered by the runtime fade.
- Loop fps uses `requestAnimationFrame` timing. Long-task jank on very old phones only drops frames; it never desyncs.
- Memory per active state: one atlas decode plus two small frame canvases (worst case about 7 MB decoded for hi).

## Rebuild (if poses or sets change)
`scenes/build/`:
- `char.py`: people, outfits, IK.
- `common.py`: render and set helpers.
- `dress.py`, `office.py`, `reveal.py`: sets and poses.
- `run2.sh`: character passes.
- `pack.py raw assets`: delta-tile atlases and masks.
- `review.py`: contact sheets.
- `shot.js`: screenshots (serve `scenes/` on :8772).

Full render time is about 1.5 h on the shared 4 CPUs.

Previews: `scenes/preview.html` (club colour switcher plus all states) and `scenes/preview_*.png`.

## From T5 UI (round 9): press room art missing
- `playScene(el, 'press')` asks for `bgs.press3` and the `press3.talk|tense|calm` states, but `assets/scenes/scenes.json` has no press entries and no press3 webp files, so it used to crash with "reading 'img'".
- The runtime now throws `Error('scene unavailable: press')` with `code: 'SCENE_MISSING'` before it touches the container. `MScenes.hasScene(name)` and `scenes.js` `hasScene(name)` tell the UI whether the art is installed.
- When press art lands: add `bgs.press3` and the `press3.*` states to scenes.json. The press screen will then use `hasScene('press')` and show the scene.
- The runtime also prefers `dress3`/`office3` when present; those are not in scenes.json yet either, so the dress/office scenes still use the original assets.

STATUS: PLAYABLE START TO FINISH ON THE REAL GAME PORT. All 37 screens are wired. 210 screenshots (desktop, portrait and landscape; dark and light) show zero console errors. The UI tests pass.

# T5 notes (UI, design system, brand use, scenes)

## How to run
- Serve `v2/` over HTTP (for example `python3 -m http.server` inside v2) and open `index.html`.
- Port switch: `v2/src/ui/port-config.js` sets `GAME_PORT = '../game/ui-port.js'` (T1's real port, now live).
  - Set it to `''` to run the UI on the mock (`src/ui/mock/api.js`). I checked the mock again today and it still loads.
- Live match: `MATCH_SCREEN = './match.js'` (T3). `index.html` now links `src/ui/css/match.css`.
- Tests:
  - `node --test tests/ui-units.test.mjs` runs the pure helpers.
  - `node --test tests/ui-smoke.test.mjs` takes about 30 s. It serves v2, starts a career on the real port and opens 31 screens. On each it checks for the "Bu ekran açılamadı" fallback, for raw `undefined`, `NaN` or `[object Object]` on screen, for collapsed layouts and for console errors. Then it continues to match day, plays the match and opens the result.
  - I watched the smoke test fail on two real bugs fixed today: dynamics showing `undefined`, and the search layout collapsing to 1 px. It passes now.

## Playable flow (verified today, real port, 1440x900, no console errors)
start → Yeni kariyer → wizard. Leaving step 2 builds the world, which takes about 8 s behind a busy indicator. Then: pick a club in the generated leagues → sign → Merkez → Devam (busy indicator, up to 21 days per press, stops on match day, mail and offers) → Maç önü → kick-off → T3 live screen → "Sonuca git" and confirm → `/sonuc` → Devam to the next match.
- Screens from that run: `/tmp/claude-0/s/646580330050/scratchpad/t5/shots/s_1wiz.png` … `s_7after.png` (wizard, home, pre-match, live, end, result, after). The quick path, which uses playMatch instead of the live screen, is in `f_*.png` in the same folder.

## Screenshot paths for review
Folder: `/tmp/claude-0/s/646580330050/scratchpad/t5/shots/`
- Naming: `<mode>_<theme>_<screen>.png`, with mode `d` = 1440x900, `p` = 390x844 portrait, `l` = 844x390 landscape, and theme `dark` or `light`.
- Screens: start, wizard, home, inbox, news, calendar, squad, dynamics, youth, player, tactics, instructions, setpieces, opponent, training, individual, fixtures, league, cup, europe, coeff, transfer, search, scouting, shortlist, offers, club, finance, staff, history, career, jobs, settings, credits, prematch. That is 35 screens × 6 = 210 files.
- Example: `d_dark_home.png`, `p_light_training.png`, `l_dark_league.png`.
- Contact sheets: `shots/sheet_d_dark_*.png`, `sheet_d_light_*.png`, `sheet_p_dark_*.png`, `sheet_l_light_*.png`. These were built before the last CSS fixes, so prefer the single files.

## Round-1 fix list: done
1. Brand "Korner" is used: logo-dark/light on start, mark in the rail, favicon and manifest. Manifest colours are #0E1416.
2. Credits list Source Serif 4 (Frank Grießhammer / Adobe, OFL) and Archivo (Omnibus-Type, OFL), plus every Freesound CC BY and CC0 author and transfermarkt-datasets (CC0).
3. The left rail is the default; the top bar is an option in Ayarlar.
4. Korner radius appears only on primary buttons, Devam, hero plates (stage panels, club and career hero, home stage, scenes), avatars and the start save card. I moved the inbox reader, squad preview, pitches, wizard world cards and the start left column to `--r-m`.
5. No tracked uppercase labels. No `·` in UI strings (commas instead). No `→` in button text.
6. Serif is used only for news and inbox bodies, the history book, contract clauses, credits prose and dialogue.
7. Start screen rebuilt per start.html: logo, lede, continue card, menu (Yeni kariyer, Kariyer yükle, Ayarlar, Yapımcılar ve lisanslar), one theme toggle with the `tema` icon and a label, a version footer, and a night corner-flag scene.
8. Wizard step 2: skin and hair colour swatches, hair style and beard as portrait thumbnails, and "Ad en az üç harf" next to the disabled button.
9. Grids use `minmax(0,1fr)`. Every `1fr` single column in my CSS was converted. Checked at 390x844 and 844x390: no page-level horizontal overflow. Tactics instructions now wrap segment labels on phone.
10. Icons: `icon()` maps to the director's sprite `assets/icons/sprite.svg`.
11. Crests and portraits come from the director's kit.js generators: 6 silhouettes × 9 divisions × 6 charges; bust portraits with skin, hair, beard and age.

## Scenes (done)
- `v2/src/scenes/runtime.js` is the scenes agent runtime. Changes: asset base via import.meta.url, Archivo font, accent #38D3B7, and it respects `data-motion=off` and reduced motion.
- `v2/src/scenes/scenes.js` is the wrapper (`mountScene`, `moodFor`). The 57 assets are in `v2/assets/scenes/`.
- Wired into: the dressing room at pre-match, half-time and full-time (`gameday.js`, phase and mood from the score), the contract negotiation office (talk, deal, fail), and the signing reveal (`transfer.js`).

## Competitor checklist (competitors.md UI items)
| Competitor item | Our screen | Status |
|---|---|---|
| FM26 "menu labyrinth": clear, flat navigation | Left rail with 8 sections and tabs per section; phone bottom bar plus "Diğer" | Done |
| Spacebar / Continue from anywhere (FM26 lost it) | Devam in the top bar and phone bar on every screen; Space shortcut; stops on match, mail and offers | Done |
| Customisable UI | Ayarlar: theme (dark, light, auto), nav (rail or top), density, text size, motion, column chooser per table (saved) | Done |
| Data hub (FM26 dropped it) | Merkez stage plus pulse; Maç sonu with xG timeline, shots, ratings, "Neden kazandık/kaybettik"; Rakip raporu | Done |
| In-match stats, heat and pass maps | T3 live screen tabs (Anlatım, İstatistik, Oyuncular); result screen xG flow and ratings | Partial: no heat or pass maps in my result screen |
| Saved searches and shortlists | Oyuncu arama: any attribute filter, presets, "Bu aramayı kaydet"; Takip listesi | Done |
| Scouting views with knowledge fog and ± ranges | Gözlem (scouts, assignments, reports); ranges such as "83–91" and "?" potential until known | Done |
| Alerts when a rival bids for a shortlisted player | Inbox via the game's mail | Depends on T4 mail; no special UI |
| Deadline Day | Transfer merkezi "Son gün" stage panel; calendar marks; Devam can stop on deadline day (Ayarlar) | Partial: no hourly clock |
| History book | Kulüp → Tarih kitabı (seasons, records, trophies; serif empty state) | Done (fills after season one) |
| Youth intake | Kadro → Altyapı (potential, development bar, "A takıma al") | Done |
| Player comparison | Player profile "Karşılaştır" sheet | Done |
| Tooltips (every staff attribute explained) | `data-tip` tooltips across tables and KPIs; staff panels state the effect of each role | Done |
| Onboarding | Season-prep checklist on Merkez ("Sezona hazırlık"), onboarding gate before Devam, empty states that say what to do | Done |
| Accessibility: text size and colour-blind-safe | Text size 3 steps; colour-blind mode (blue and orange instead of green and red; letters and shapes on form chips); visible focus; reduced motion | Done |
| Keyboard shortcuts | Space (Devam), `/` and Ctrl+K (search), Alt+1–8 (sections), Alt+← (back); listed in Ayarlar | Done |
| Phone portrait and landscape | Bottom bar plus compact top bar; checked at 390x844 and 844x390 | Done |
| Contract offers built from large chips, promises as cards | Negotiation sheet with office scene | Done for offer and counter; promise cards depend on T4 |
| Training simple but deep | Weekly 7×3 grid, session catalogue with effects and costs, risk meter with "Öneriyi uygula", individual focus | Done |
| Staff with effects | Teknik ekip panels (role, effect, key attributes), staff market | Partial: no hire action in the port (`act.hireStaff` missing) |
| Manager career and job market | Kariyer profile and İş ilanları with chance label and Başvur | Done (chance is blocked by T1 issue 1 below) |

## Known gaps (honest)
1. **Licence bug (T1):** the wizard licence is saved only as `bg.badge`, but `jobs.licenceOf` reads `person.licence`. Every vacancy therefore shows "Lisansınız yetersiz". Requested in requests/t1.md (round 2).
2. **No `act.takeJob`:** the wizard signs by calling `newCareer` again with the pre-built world and deleting the first slot. It works but saves twice.
   - A world built but never signed leaves a clubless save. It is hidden from the load list, and game routes redirect to the wizard. It is not deleted.
3. **Devam speed:** about 450 ms per day on the real world, so a 21-day jump takes about 9 s behind the busy indicator. Async or faster continue is requested from T1.
4. **Missing selectors and actions:** `act.hireStaff` (staff market is view only) and `sel.fanFeed` (Merkez fan voices fall back to nothing).
5. **Result screen:** the xG legend uses the game's `club.short`, which can be cut mid-word ("Pınarova Gençl").
6. The first page load shows a boot splash (logo plus loading bar) while the game modules load. On slow machines this can take a few seconds.
7. I retracted my earlier T3 note: the T3 skip works; my script had clicked the wrong button.

## Fixed today (selection)
- Search layout collapsed to 1 px everywhere. The class `.sr` clashed with the screen-reader utility; renamed to `.sr-lay`. Filters start collapsed on phones.
- Takım dinamikleri and Merkez pulse showed `undefined` morale and harmony. They now come from the club or are derived from the squad (`teamMood`).
- Table positions showed 0 before the season in league, home mini table, pre-match and opponent report.
- Job chance showed `%NaN` and English reason codes; it now shows the chance label and Turkish reasons.
- Wizard style was sent as a Turkish label; it is now an engine key (possession, gegenpress, …).
- Phone bottom-bar Devam text had the wrong colour (specificity).
- Club hero and pre-match names overlapped KPIs at 844 px.
- Post-match "Neden kazandık?" said "Dengeli maç" after a 6–1. Reasons now fit the scoreline (hat-trick, clinical finishing, heavy defeat, fine margins).
- `sw.js`: CORE shell plus best-effort WARM precache of all src modules, sprite, logos and fonts (VERSION `mj2-ui-2`); a renamed file can no longer break install. Theme `auto` is resolved before first paint.

## Round 3 + visual round 2 (P1–P3)
Shots for review: `scratchpad/t5/shots_r3/` (full tour, 210 PNGs: `d_`=1440x900, `p_`=390x844, `l_`=844x390, dark/light, e.g. `d_light_home.png`, `p_dark_squad.png`) and `scratchpad/t5/shots_r4/` (re-shots after fixes + match flow: `fd_6result.png`, `fd_8watchfb2.png` watch fallback, `fq_8watchfb2.png` phone watch, `fl_6result.png` light result, `p_dark_league.png`, `l_dark_squad.png`, `x_dark_start.png` 1280).
Round 3: lazy Script read (half-time talk opens); dressing room pre/HT/FT via T4 `teamTalk.give` + `sel.teamTalkOptions`; press via `sel.press` / `press.open|answer|skip` (bridged in `src/ui/port.js` `bridgeCareer()` until the port exposes them); negotiation office in contract/transfer talks; signing reveal after Devam when a non-youth player arrives; `clubShort()` word-safe names everywhere (no mid-word cuts); Devam progress bar from port `progress` events.
P1: 1 yellow bars removed; 2 own-row tint + 3px club inset; 3 dark rail in light theme; 4 sprite loaded before first paint, fallback icons deleted; 5 phone Devam centre cell, short date, no ellipsis; 6 landscape hides title/KPIs; 7 Ort./Durum hidden <1500px, squad cards on phone/landscape (≤900px), phone standings show #/Takım(short)/O/AV/P; 8 full-screen watch fallback.
P2: 9 result colours/ratings/red-card side/exactly three serif reasons; 10 pitch labels clamped, ΔE<15 disc swap, landscape pitch first; 11 no mid-word breaks; 12 rail short name + tooltip; 13 start checked at 1440 and 1280; 14 header Devam on `--korner-btn` kept; 15 morale in facts line; 16 training: yellow only risk line.
P3: 17 calendar crest+abbr, training dots, today outline; 18 history opening spread with drop cap; 19 serif empty states (title + sentence in one paragraph, one action); 20 tabular nums; 21 crest monogram margin.
Open: licence bug at T1 (`jobs.licenceOf` vs `bg.badge`); `world/generate.js` `club.short` is a hard 14-char cut (UI works around it); reveal uses "new squad ids after Devam" heuristic; watch fallback momentum is shot-based only (sparse early).
Tests: `node --test tests/ui-units.test.mjs tests/ui-smoke.test.mjs` (7/7 pass).

## Round 4
- Licence: verified, no "Lisansınız yetersiz" with wizard licence A (`t5/shots_r4/r4_d_jobs.png`).
- Fan feed (`sel.fanFeed`): `fanPost()` in home.js, left rule by tone (angry c3, happy c1, neutral rule2), rival tag, likes/shares on the full feed. Hub "Tribünden" (4 posts) and Haberler aside (20).
- Staff market (`sel.staffMarket`, `sel.staffOffer`, `act.hireStaff`, `act.releaseStaff`): club.js `staff()`.
  - Role filter, stars and quality, ask per week, status (Görüşmeye açık / Görev dolu / Bütçe yetmiyor / İlgilenmiyor), effect (green when good).
  - "Teklif" opens an offer sheet with wage stepper, years 1–4, a board box (role limit have/limit, staff-wage room, ask, interest) and a live preview (serif; turquoise ok or warn with the career's message).
  - When the role is full, the sheet lists that role's staff with "Serbest bırak" (confirm → act.releaseStaff → toast).
  - Each staff member also has a release button. Errors from hireStaff are shown as toasts.
- Scouting: player screen "Gözlem raporu" panel (knowledge from → now, exact/ranged/hidden bar, ± width, stale tag, re-scout). Search and shortlist "Bilgi" column with a 3-step fog meter and a one-tap scout button. All scout actions show the career's message. The scouting screen uses the new `{kind:'comp', target}` and staff `sat`.
- Phone live "Sonuca git" works by touch (polish items filed in requests/t3.md). club.short filed in requests/t1.md. Money format in the release message filed in requests/t4.md.
- Shots: `t5/shots_r4/r4_d_*.png` (desktop), `r4_p_*.png` (phone), `r4_tap_*.png` (touch test).

## Round 5
- Deadline day `#/transfer/son-gun` (transfer.js `deadlineDay`): hour clock 10:00→23:59 with 12 ticks, "Bir saat ilerle" / "Gece yarısına kadar" (act.deadlineHour), live deals feed (own deals tinted), KPIs, my open bids, incoming bids. Devam stops there on deadline day; transfer centre banner links to it; tab "Son gün". `sel.deadline`/`act.deadlineHour` bridged in port.js until T1 adds them. Deadline hours produce 0 deals in the user's country (filed to T4).
- Result maps (ds/pitchviz.js + gameday `mapsPanel`): shot map (both teams, xG-sized, goal/saved/off/blocked), heat map (12x8, thirds %), pass network (avg positions + links). Shown only when `fixture.events.viz` exists. Format and reference builder filed in requests/t2.md (`t5/viz.js`); T1 asked to store it, T3 to pass the report through. Screenshots use real engine data attached by the harness.
- Comparison `#/karsilastir?p=a,b,c` (screens/compare.js): 2–3 players, summary, attributes with best marked, group averages, role fit (any position group, /20, ~ estimate under fog), season stats incl. per-90. Tray + button in search and shortlist; "Karşılaştır" on the player screen; tab under Transfer.
- Player position map: best-role stars per playable position. Opponent report: club, manager, table position and every player name are links; full squad by line.
- `s()` SVG helper now supports style objects (CSS variables).
- Shots: `t5/shots_r5/d_*.png`, `p_*.png`.

## Round 6/7 (T5)
- Faces, overall ("Gen", same as `scouting.ovrOf`), key-attribute columns and stars (`sel.stars` / `starsMany`) across squad, tactics, profile, search, shortlist, compare and scout reports. Star filters in search. The deadline bridge in port.js is gone.
- Visual round 3, stage 1: Sofia Sans and Newsreader through the `--ty-*` roles, no font-stretch (also in scenes and the match.css font lines), grain, `--edge`, club theme vars, 62px top bar, a masthead with the tabs inside, round-3 tables, overall tiles and the matchday poster.
- Tactics rebuilt with 9 tabs. It renders from T2's `TACTIC_META`, `piFor`/`PI_META` and `OI_META`, merged over local text in screens/tactics-meta.js. Opposition instructions are written to `tactics.opp[group]`. Saved slots and presets are kept in localStorage until T1 adds actions.
- Familiarity badge and sheet (screens/familiarity.js) and the Gelişim tab plus the profile history (screens/progress.js) are stubs until T1 exposes T4's `fam.view`, `trainingProgress` and `playerProgress`. The adapters for T4's shapes are already in place.
- Hub: "Bu hafta" widget with 3 slots a day and the matchday poster.
- Fixes: `.k-shw` now uses `grid-template:minmax(0,1fr)/minmax(0,1fr)`, so long sheets no longer overflow the viewport (they did on every screen size). The tactics card no longer overflows in phone landscape. On light theme the night pitch keeps dark chips and tips.
- sw.js is `mj2-ui-6`. WARM is regenerated from the tree, with the Sofia/Newsreader fonts.
- Screenshots: scratchpad/t5/shots_r7 (d_ desktop, m_ 844x390, l_ light). Harness: scratchpad/t5/r7.js.

## Round 8 (T5): QA sweep, IP/OOP roles, diagrams, delegation
- **QA P0/P1/P2 fixes.** Details are in the final report.
  - Visual gate: `tests/ui-visual.test.mjs` runs `tests/ui-visual-check.mjs` (a QA copy) at 390, 844 landscape and 1440 in the dark theme.
  - Overflow gate: `ui-smoke` Act 1b.
- **Diziliş ve roller v2:** `src/ui/screens/ipoop.js` is an adapter over T2's `roles2.js`, through `normTactics` and `act.setTactics({v, ipFormation, ipMap, slots})`.
  - `tactics.js` `tacticsMain` uses it, and the Analiz screen has a Koridorlar card.
  - `snapshot()`/`applySnap()` keep the v2 fields, and the round-5 presets are joined by the "Rol planları" panel (`roles2.js` PRESETS).
- **Mini diagrams:** `src/ui/screens/tac-diagrams.js`, added to each `metaRow`.
- **Delegation:** `src/ui/screens/delegation.js` adds `delegBar`, `guard` and `responsibilities`.
- **Canvas font:** Sofia Sans Condensed. Archivo has been dropped from code, the preload, credits and the SW.

### Round 8 close
- vc3 (171 checks, phone390/land844/desk1440 dark): 0 hard. ui-smoke + ui-units 11/11, render 87/87.
- P2-3 tablet breadcrumb: search collapses to icon at 600–1023px; crumb shows full "Taktik › Rakip".
- Soft polish after vc3: lane label / strip caption contrast + 11px, landscape fam-badge 44px.
- Before/after phone montage: scratchpad/t5/ba1.png

# Menajer UI: lessons from the v2 restyle, written for the fresh rebuild

The v2 copy (/home/user/menajer/v2) was patched screen by screen and then frozen at the lead's request. I have stopped editing it.

This document records what the new codebase should carry over: design decisions, layouts, specs and UX fixes. It also records the traps the old code had.

Reference screenshots of the v2 result are in /tmp/claude-0/s/646580330050/scratchpad/studio/ui/fin/:
- dark_*, light_*, mob_*, land_* — every screen in dark, light, phone portrait and phone landscape;
- match_*, matchm_* — the match flow on desktop and phone (pre → live → subs → skip confirm → full time → week summary);
- start_*, startm_* — the new start screen and the career wizard.

Every run reported zero page errors.

---

## 1. Visual identity: "Maç Programı" (matchday programme). How the art bible was applied

### Tokens
Define exactly one dark set and one light set. Never write colour literals in components.

- **Dark:**
  - bg `#0E0F11`, s1 `#15171A`, s2 `#1B1E22`, s3 `#24282D`
  - rule `#2A2E33`, rule2 `#3A3F46`
  - tx `#ECE8E1`, tx2 `#B4AFA6`, mu `#8A867E`, dim `#5F5C56`
- **Light:** bg `#F2F0EB`, with matching paper-like surfaces.
- **Accent:** amber `#EBAA3A`. It is the only brand accent, with `--amberInk` (text on amber) and `--amberTx` (amber used as text).
- **Semantic:** pos, neg, warn and info, each with a `-bg` variant. Use them only for exceptions such as injured, banned, over budget or low morale.
- **Radii:** r0 0, r1 3px, r2 6px, r3 10px. Shapes are sharp; no pill-shaped cards.
- **Fonts:**
  - Barlow Condensed (display: headings and numbers);
  - Barlow Semi Condensed (UI labels, uppercase micro-labels with letter-spacing .08–.14em);
  - Outfit (body text).

### Club colour is a mark, never a wash
- Allowed uses:
  - a 6×26px **kit tab** split side by side (kit1 60%, kit2 40%) before the page h1;
  - a 2–3px inset rule on the own-team row or card;
  - a 3px underline under the score bug.
- Never a gradient, never a tinted background.
- Compute a contrast-safe `--clubUI` per theme: lighten very dark kits in dark mode and darken very light kits in light mode.

### Neutral by default, colour by exception
- Position chips are neutral, outlined for the goalkeeper. Never colour per position: red ST reads as an error.
- Status appears only when abnormal: condition shows only below 90, mood only when low.
- **Notch meter** instead of stars: 5 slanted bars, with on, half and off states.
- **Attribute numbers carry a band colour:** 1–5 neg, 6–10 tx2, 11–15 pos, 16–20 amber box.
  - Bars are shown only when the value is a range (fog of war).
  - Key attributes for the position get a 3px amber lead mark, not a coloured name.
- **OVR badge:** ≥80 amber; ≥70 s3 with a green underline; ≥55 s3; otherwise s2.

### Page header pattern (every screen)
- Layout: kit tab + condensed 34px h1 + one muted subline on the left; a KPI strip on the right.
- KPI strip: uppercase 11px label over a 26px condensed number, separated by 1px rules.
- Use it on Home, Squad, Transfer, Club and Staff. It replaces the old "budget boxes".

### Tables
One shared definition:
- 30px header row: uppercase 11px, muted; sortable columns marked ▲▼, active column in amber;
- tabular numbers;
- own row: club 10% tint plus a club inset; next-opponent row: amber inset;
- sticky header (beware any `overflow:hidden` ancestor: it breaks sticky);
- group separator rows when sorted by position (KALECİLER / SAVUNMA / …).

### Start screen: a programme cover (new layout, built as the last v2 increment)
- Top: a 64px masthead with a 3px full-width tx rule and the brand (amber block + "MENAJER"). Next to it: "2026/27 sezon programı · Sayı NN", where the issue number = saves + 1.
- Left:
  - kicker chip;
  - a giant uppercase condensed "MENAJER" (clamp 88–210px);
  - a lede with an amber left rule;
  - an **"İçindekiler"** (contents) list of rows: a big muted number 00–04, an uppercase title with a muted description, and a square arrow box.
  - Row 00 "Devam et" appears only if a save exists. The primary row has an amber number and an amber arrow.
- Right: a "Kapak" (cover) panel with the manager avatar, a huge "26/27" ghost numeral behind it, a 6px top rule in the club or amber colour, and an inverted (tx background) caption bar with name and club.
- Bottom: a stats strip with a 3px top rule (38 lig · 670 kulüp · 22.000+ oyuncu · 2D motor · sezon).
- Phone: the cover becomes a short horizontal band on top, then the masthead and contents list.

### Career wizard: accreditation card + programme page
- Step tabs are full-height (64px) uppercase. The number is a condensed amber numeral, the active step has a 3px amber underline, and finished steps have a green numeral.
- Left: the preview is a **press accreditation pass**: 6px amber top rule, the label "AKREDİTASYON · TEKNİK DİREKTÖR", a framed avatar, an uppercase name, a reputation bar and attribute bars (square).
- Right: the form sheet has a 3px tx top rule and a 44px uppercase heading. Square controls (r1).

### Desktop shell
- 56px top bar: back button, crest, condensed uppercase section links (MERKEZ KADRO TAKTİK ANTRENMAN REKABET TRANSFER EKİP KULÜP), search, mail with badge, menu, date block, then the amber **Devam** button.
- 40px sub-tab row under it, with breadcrumb and save on the right.

### Phone shell
- Top: crest + club + date line, then search, mail and menu.
- Sub-tabs row: section sub-pages such as Kadro → Oyuncular / Antrenman / Altyapı.
- Bottom nav: 5 items (Merkez, Kadro, Taktik, Rekabet, Transfer) and a docked **Devam** button (1.7fr cell) showing the next date ("1 TEM"), with a calendar button beside it. Training moved into Kadro.
- **Landscape phone:**
  - left icon rail;
  - Devam fixed in the top bar, right-aligned, 220px wide;
  - top bar padded so the icons stay visible;
  - compressed page headers.

---

## 2. Screen layouts designed

- **Home (portal):** a 12-column grid, main 8 + rail 4.
  - **Main:**
    - first-week checklist (only for a new career);
    - **programme band** for the next match: date column (big day number, month, weekday), competition and round label, both teams with crests, a form/strength "tape" with the own side in clubUI, and a foot line with opponent style, formation, manager and key player plus a "Rakip raporu" button;
    - inbox, at most 5 items;
    - news lead plus 3 headlines;
    - 6-fixture strip;
    - player stats, only once matches have been played.
  - **Rail:**
    - league table, showing ±3 rows around the own club in preseason;
    - "Kulüp nabzı": board, fans, morale and harmony as 10-segment meters;
    - this week's training mini-view.
- **Squad:** a header with KPIs (players, squad value, wages).
  - Position-group segment control.
  - **Column presets** as tabs:
    - Genel: pos, name, role, age, ovr, ability, potential, condition, value, contract;
    - Kondisyon ve moral: + sharpness, morale, status, influence;
    - İstatistik: apps, minutes, goals, assists, average;
    - Sözleşme: value, wage, contract, release clause, status.
  - Line-group separators; condition, mood and status shown only as exceptions.
- **Player profile:**
  - neutral header card with a kit inset (photo or avatar, position chip, condensed uppercase name, meta line, club, then Puan / Yetenek / Potansiyel);
  - right: 2×2 KPI tiles (condition, morale, form, season) and best roles;
  - one KPI strip: role or knowledge, wage, value, contract;
  - attributes in 3 columns of groups, shown as numbers.
- **Club:**
  - header: crest, name, stadium, chairman, plus KPIs (cash, transfer budget, wages/cap, reputation);
  - left column: board expectation (current position, confidence as a 10-segment meter, chairman's patience text), finance summary (wage-cap usage %, free wage room, instalment debt), last seasons;
  - right column: fans, harmony and morale as 10-segment meters that warn when low; **hierarchy grouped by tier** (Takım lideri / Etkili oyuncu / Diğer), each with names and a mood tag only when low.
- **Staff:** KPI tiles, then the **Personel etkisi** panel (see §4), then staff rows by group.
- **Training calendar:** 7 days × 3 slots.
  - Each cell is a neutral card: category icon tinted with a 2px category rule, name, top attributes ("Hız, Hızlanma"), and load pips with a "Ağır yük" label.
  - Today is marked with an amber underline and a "BUGÜN" chip. A match cell has an amber inset.
  - Daily load row.
  - Weekly effects panel and team-state panel.
- **Pre-match, one pane:**
  - header with a press-conference button and an amber "Soyunma odasına geç";
  - matchup line with attendance bar;
  - pitch with chips, where an empty slot shows the top-3 candidates;
  - tactic panel: formation select, mentality segment, "En iyi 11'i uygula", "Ayrıntılı düzenle";
  - assistant's suggestion;
  - bench rows with swap;
  - problems banner that blocks kick-off.
  - Phone: a fixed bottom CTA.
- **Live match HUD:**
  - Pitch first, with a **score bug** overlay: 3-letter codes, score, clock, set-piece label, aggregate.
  - Lower-third ticker that fades in, with a GOL label.
  - Controls in groups: [play + speed] | [Tümü / Genel özet / Önemli anlar] | [Değişiklik n + Taktik + alert chip] | [view, zoom, sound, skip].
  - Squad cards: face with OVR badge, position, name, condition bar (red <60), card, goal and injury pips, live rating.
  - Bench chips. Side panel tabs: Anlatım / İstatistik / Oyuncular.
  - The crowd strip is gone; the crowd is drawn on the canvas.
  - The HUD is always dark, whatever the theme.
- **Full-time screen:** result block, crowd line, **"Neden kazandık/kaybettik?" card**, man of the match (neutral card with a team inset), both team sheets, stats, then a CTA.
- **Week summary sheet** (after the press room): result; position with ▲▼ delta, or "ilk hafta"; board confidence; team morale; other results that day; unavailable players; next match.

---

## 3. UX fixes (all built in v2; carry them over as requirements)

1. **Kick-off blocked** while the XI has empty or banned slots. The banner lists the problems, and each empty slot offers its top-3 candidates. An injured starter gives a warning with "Yine de oynasın".
2. **Never silently reshuffle the XI.**
   - A departing player leaves a null slot (`dropFromXI`).
   - Arrivals don't reset the lineup.
   - A formation change keeps the same 11: same position slots first, then best fit, never pulling from the bench.
3. **"Sonuca git" (skip) asks for confirmation.** The "assistant makes subs" toggle defaults to OFF.
4. **Pre-match is one screen.** "Ayrıntılı düzenle" opens the full tactics screen as a sheet over the match.
5. **Onboarding:**
   - a first-week checklist (squad, tactics, training), each ticked when that screen is visited;
   - Continue shows the remaining steps with "Yine de devam et";
   - "Yardımcıma bırak" skips them all;
   - the checklist auto-closes after the first match.
6. **Screen-sheet system.** Any screen (profile, club, tactics) can open as a wide sheet with "Geri" and "Maça dön", during the pre-match or a paused live match. Navigation inside stays in the sheet.
7. **Subs:**
   - tap a pitch card or bench chip and the out-player is preselected;
   - rich bench cards (OVR, role notches, condition, sharpness, morale);
   - a compare panel that is always visible;
   - a **queue of up to 3 subs** applied together.
8. **HUD alert chip** "x sakat · y kartlı · z yorgun" opens subs.
9. **Continue stops only for important mail:** transfer offers, contract issues, board, an XI suggestion. Staff notes don't stop it.
10. **Space = Continue everywhere**, unless typing in a field or a button has keyboard focus. In the match: Space play/pause, 1–4 speed, S subs, T tactics, H highlights mode, Esc close, plus a key-help sheet. Competitor research: FM26 lost spacebar-continue and was hated for it, so keep every common action within 2 clicks.
11. **Week summary after every match** (see §2).
12. **Mobile Continue is docked in the nav** and never floats over content.
13. **No duplicate screen registrations:** one renderer per screen. v2 had three duplicated screens that had drifted apart.
14. **Bid entry:**
    - the fee is stored in euros, with a ± stepper whose step grows with size (25k <1M, 100k <5M, 250k <20M, 500k <50M, 1M above);
    - chips show exactly the amount that will be sent, plus "Bütçemin tamamı";
    - over-budget amounts in red with a message;
    - the slider range is budget-aware and shows a budget tick;
    - **the acceptance meter, "pay now" and total cost update live while dragging.**
15. **Search value filter** uses preset chips (Bütçeme uyan, ≤250k, ≤1M, ≤5M, ≤20M, Hepsi), not a free number box.

---

## 4. "Effect and cost in plain Turkish" (owner requirement)

- **Tactic instructions.** Every card shows:
  - a one-line purpose;
  - for the selected value: **+ benefit** (green +) and **− cost** (red −);
  - a tooltip on every option with that option's own +/−;
  - for the default value: "Varsayılan ayar: belirgin artısı ya da eksisi yok."
  - Example: Pres yoğunluğu = Yoğun → "+ Daha çok top kazanma, rakip hata yapar / − Kondisyon hızla düşer, maç sonu yorgunluk".
  - The full text table for all ~30 instructions is `FX` in v2/js/ui-tactics.js; reuse it. The engine owner should check the magnitudes; only the direction of each effect was verified against engine.js.
- **Training sessions:**
  - each session states **ETKİSİ**: which attributes improve, which familiarity rises, morale, recovery, and the opponent-prep rule (match within 3 days);
  - and **BEDELİ**: load word (Hafif / Orta / Ağır), how much condition drops, "aynı güne başka yüklü seans konursa sakatlık riski doğar", "gelişime katkısı yok";
  - the rule behind it: injury risk only exists when the **daily** load is above 4;
  - calendar cells carry a short version.
- **Weekly injury-risk gauge:** a 10-segment meter plus "%x chance of at least one injury this week". The **reason** names the risky days with their load and suggests putting recovery on that day.
- **Individual intensity, stated numerically:**
  - Hafif: gelişim −16%, risk −25%, yorgunluk yok;
  - Normal: baseline;
  - Yoğun: gelişim +16%, risk +70%, kondisyon her gün belirgin düşer.
- **Personel etkisi:** each role's effect against an average staff member, computed from the real multipliers:
  - assistant: tactic familiarity speed `0.75+q/40`;
  - attack, defence and GK coaches: development `q/42` delta;
  - fitness coach: recovery `0.86+fit/72`, prevents `(fit−4)/40` of training injuries;
  - physio: injury length `1.3−phy/33` (lower is better, coloured inversely);
  - set-piece coach: familiarity `0.7+sp/33` and in-match `+(sp−10)*0.035`;
  - analyst: prep bonus when above 8;
  - youth coach: `0.78+q/45` plus intake quality.
- **"Neden kazandık / kaybettik / berabere kaldık?"** At most 3 reasons, ranked by weight, from match stats:
  - xG gap ≥ 0.6;
  - finishing vs xG ±0.9;
  - keeper saves ≥ 4 (either side);
  - opponent over-performing xG;
  - red cards;
  - possession ≥ 60 / ≤ 40, with a tactical hint;
  - big chances ≥ 3 but ≤ 1 goal.
  Each reason is one plain sentence with a training or tactic suggestion.

---

## 5. Fog of war (scouting knowledge, 0–100)

- Never show "?" for a player we partly know. Show **ranges**:
  - OVR badge "64–72": width = max(2, round((100−kn)/5)), with a stable offset seeded by player id;
  - attribute "12–16" (from `Game.attrRange`);
  - ability and potential ranges on the profile.
- The range narrows as reports arrive.
- Knowledge below 25: attributes are hidden and never match attribute filters.
- Potential is known only with a scout report or knowledge ≥ 70.
- Wherever ranges appear (profile, search), add one explanatory line: "Gözlemci gönderdikçe aralıklar daralır."

---

## 6. Detailed player search spec (built in v2 as js/ui-search.js; rebuild it to this spec)

User request, verbatim: "özelliğini seçip arama yapabilirim mesela bitiricilikle dribling 15 oyuncular sonra yaş sınırı gibi şeyler".

- **Layout:**
  - Desktop: a sticky filter panel on the left (336px, inside a collapsible `<details>` "Filtreler (n) · N sonuç") and the results on the right.
  - Below 1100px: a single column.
  - Phone: the filter panel starts collapsed.
- **Filters:**
  - name text (debounced 380ms; keep focus and caret after re-render);
  - **positions:** multi-select grid of 12 chips; matches the natural position or fit ≥ 0.85;
  - **attributes:** "+ Özellik ekle…" grouped select (Teknik / Zihinsel / Fiziksel / Kalecilik). Each row shows "Name ≥ [min] ≤ [max] ×", with min defaulting to 15. Any number of rows, combined with AND. Adding the first attribute switches the sort to it;
  - "Tahmini aralığı tutanları da göster" (default on): a player matches if the range overlaps the filter. Such rows are flagged "~" and slightly dimmed. When the option is off, the whole range must satisfy the filter;
  - age min–max;
  - potential min (scout-known only, with an explanatory note);
  - value min–max (M€) and wage max (k€/week);
  - contract: Hepsi / Bu sezon bitiyor / 1 yıl içinde;
  - status: Hepsi / Satışta (listed, loan-listed or wants away) / Kiralık / Serbest;
  - league, then club (dependent select);
  - nationality (all distinct values);
  - height min and foot (Sol / Sağ / İki);
  - "Yalnızca ulaşılabilirler" (budget ×2 and interest ≥ 0.25);
  - "Filtreleri temizle (n)".
- **Presets:**
  - built-in: Bitirici forvet, Hızlı kanat, Genç yetenek, Hava hakimi stoper, Bonservissiz;
  - user presets saved per career (name + filter JSON), loadable and deletable.
- **Results:**
  - big condensed live count, "ilk 200 gösteriliyor";
  - sortable columns: Mvk, Oyuncu (face, name, club · nationality), Yaş, Puan (exact or range), Pot. (known or ?), **one column per chosen attribute** (band-coloured number or range), Değer, Maaş, Sözl. (red if expiring), and a shortlist eye toggle;
  - the active sort column is in amber;
  - click a row to open the profile;
  - Phone: wage and contract columns hidden, name column sticky.
- **Performance:** about 100ms over ~25k players with a single pass. Cache results by a JSON signature of the filters plus the game date.

---

## 7. Implementation traps found in the old code (avoid them in the new architecture)

- **Class-name collisions:**
  - table class `v2` against the value-colour class `.v2`, which made names pale in light mode;
  - `.ph` (page header) against `.motm .ph` (photo);
  - `.nm` (name) against a meter class.
  Namespace component classes.
- **CSS was nine layers of overrides (about 3000 lines).** Build one token file plus component styles from the start.
- **Uppercase transforms changed `innerText`,** which broke text-based tests and automation. Test against data attributes instead.
- **A custom select component hid the native `<select>`.** Automation needs to dispatch `change` on the native element. Design for testability.
- **The match canvas and its memory:** release the canvas on full time, because iOS memory ran out.
- **The service worker precache list must include every new script.**
- **A `.when` class was reused in two places,** and the docked Devam button inherited a card style. Avoid generic class names.

## 8. Not done in v2 (open for the rebuild)

- Tactics pitch as shirt-number discs (art bible §3.3); v2 still shows faces.
- Dedicated designs for the half-time, penalties, locker-room and press-room screens.
- World-choice cards in the wizard still have green and purple rules; switch them to the amber/neutral system.

## 9. Last start-screen screenshots (reviewed after the stop; v2 not edited)

- `ui/fin/start_0.png` (desktop): **bug.** The contents list starts at 02; the primary row **01 "Yeni kariyer" is missing on desktop.** It is present on phone. The automation then could not open the wizard, so `start_1`/`start_2` and the wizard shots were never produced. Likely cause: a desktop-only rule hides the first `.sm-tiles` child or the cover grid clips it. In the rebuild, make sure the primary row always renders.
- `ui/fin/startm_0.png` (phone): the cover band and list work. The masthead links "Aydınlık mod" and "Veri ve lisanslar" wrap onto two lines; make them icons or put them in a menu on phone.
- The wizard (accreditation card) has no verified screenshot.

# Menajer — Art Bible v1 ("Maç Programı")

Scope: full visual redesign of the browser PWA. PC first (1280–1920), mobile adapted.
Source of truth for tokens, components, screen layouts and the match canvas.
Evidence: latest tour captures `scratchpad/pw/v4_*.png` (desktop 1440x900), `v4m_*.png` (iPhone), `dk_player.png`, `lt_home.png` (light). `css/app.css` (2,246 lines), `js/ui-match.js`.

---

## 0. Concept in one paragraph

**The printed matchday programme, read under floodlights.** Graphite surfaces, warm chalk ink, hairline rules instead of boxed cards, condensed numerals as the heroes, and one amber signal colour that only means "act / elite". Club colour is a *mark* (crest, kit tab, your own row), never a wash. The look comes from typesetting discipline (rules, alignment, tabular figures, small-caps section labels), not from glows, gradients, blur or rounded pills — those are what currently read as "AI template".

What we deliberately avoid (to not resemble FM / EA FC):
- No club-colour header bars or full club-colour backgrounds (FM signature).
- No star ratings for ability/potential (FM signature) → replaced by the **notch meter**.
- No neon gradients, glass cards, diagonal hex patterns (EA FC signature).
- No navy-blue base (generic sports-app default) → warm graphite.

---

## 1. Diagnosis — the 12 biggest problems

| # | Screen | Problem | Where |
|---|---|---|---|
| 1 | All (desktop) | **Club colour floods the whole page.** Maroon/orange radial wash + diagonal "fabric" stripes behind everything; sub-bar gradient; light mode turns peach. Muddy, low-contrast, the #1 "templated" tell. | `body::before` (L326, L440, L563-565), `.dsub` gradient + `.dsub::after` kitband (L584-585), `:root[data-theme=light] body::before` |
| 2 | All | **CSS is 9 stacked redesigns.** `:root` redefined 4x (L2, L17, L318, L439); `.ovr`, `.seg`, `.btn`, `.tabs`, `.sq` redefined 3-4x; ~40 `--hXXXXXX`/`--dX-X-X` hack tokens exist only to flip dark literals to white in light mode; 27 `!important`. Every fix fights an older layer. | `css/app.css` whole file |
| 3 | Home | **Flat hierarchy: 4 equal columns, 10 panels, same header style.** Every panel title is uppercase condensed + club-colour underline, so nothing leads. The "Mesajlar" column is a full-height sticky panel holding 2 items (25% of width empty). An all-zero league table is the visual centre in preseason. | `.portal` grid (L622), `.pnl.tall` (L623), `.pnl-h h3` (L613-614) |
| 4 | Home, Pre-match | **Match card uses dashboard clichés:** two radial glows, 210px watermark crests at 7%, gradient "VS" panel, 46px countdown. Team names are underlined like hyperlinks. | `.mcard .glow`, `.mcard .wm` (L368-371), `.mcard .tm b`, pre-match header in `js/ui-match.js drawPre()` |
| 5 | All | **Underlines everywhere.** Panel titles, team names, player names, opponent key player — all underlined. Underline = link is noise in a game where everything is clickable. | `.pnl-h h3 button` (L614), name buttons in `js/ui.js` |
| 6 | Squad, Tactics, Pre-match | **Position badges in 5 hues** (amber KL, blue STP/SLB, green DOS/MO, red SNT). Collides with semantic colours: red SNT reads as "error", green DOS as "good". Rainbow column on the left of every table. | `.posb` + per-position inline colours (`js/ui-squad.js`, `js/ui-tactics.js`) |
| 7 | Squad | **Redundant encodings + dead columns.** Rating box + 5 stars + potential stars + "%100" green condition + sharpness bar + mood dot + 4 columns of "–". 17 columns at equal weight; eye has no anchor. | `.sq`/`.sq-h` grid (L605), `.stars`, `.ovr` |
| 8 | Tactics | **Pitch is a 380px strip** next to a 1000px table; each slot stacks face + rating badge + name + role + stars + fit dot (6 items x 11 = clutter). Table duplicates the pitch. | `.pitchv`, `.slot`, `.slot .rl`, `.slot .fit` (L481-498), tactics grid in `js/ui-tactics.js` |
| 9 | Transfers, Club | **Big empty boxes.** Two 340px budget cards holding one number each; Club "Yönetimin beklentisi" card is 70% empty; header banner 110px tall with three short lines. | `.tx-bar`, budget cards (`js/ui.js` transfers), `.pf-top.ch` (L501) |
| 10 | Live match | **Vertical space wasted above the pitch:** 124px pixel-crowd strip with fake "MENAJER LİG" boards sits between score and pitch; pitch is capped at `100vh-320px`. Ticker overlaps the pitch bottom and types letter-by-letter ("1' A"). | `.mstd` (L1798), `.mx.live>.ptch` max-height (L906), `.tick .tt` animation (L890) |
| 11 | Live match | **Canvas pitch reads as a toy:** 5-colour rainbow ad boards (yellow/blue/white/red/teal) all saying MENAJER, bright corner flags, white ring ellipse under every player, ghosted FX labels ("Auta") floating mid-pitch, names on all 22 players overlapping. | `drawPitch2d()` L631-651, `paint()` L697-712, `drawFooty()` in `js/ui-match.js` |
| 12 | Mobile | **Floating "Devam" bar covers content**, home card team names wrap to 3 lines at 28px, nav has 6 equal items with long Turkish labels ("Antrenman"). | `.go` (L475-478), `.mcard .tm b`, `.nav-in` (L59) |

Also noted: 11 different border radii in use (4/5/6/7/8/9/10/11/12/14/16/18px); 3 font families used interchangeably for the same role.

---

## 2. Visual identity

### 2.1 Colour tokens — Dark ("Gece", default)

Neutrals are warm graphite (slight yellow bias), not blue.

```css
:root{
  /* surfaces */
  --bg:#0E0F11;   /* page */
  --s1:#15171A;   /* panel */
  --s2:#1B1E22;   /* raised row / input / hover */
  --s3:#24282D;   /* active control, badge bg */
  --rule:#2A2E33; /* hairline */
  --rule2:#3A3F46;/* strong hairline, input border */
  /* ink */
  --tx:#ECE8E1;   /* primary text: warm chalk */
  --tx2:#B4AFA6;  /* secondary */
  --mu:#8A867E;   /* labels, meta */
  --dim:#5F5C56;  /* disabled, empty "–" */
  /* signal: the ONLY accent that is not club-derived */
  --amber:#EBAA3A; --amberInk:#1C1404; --amberTx:#F2BE5C; /* fill / text-on-fill / amber as text */
  /* semantic (never decorative) */
  --pos:#4DBA7C;  --pos-bg:rgba(77,186,124,.14);
  --neg:#E4574B;  --neg-bg:rgba(228,87,75,.14);
  --warn:#DE7438; --warn-bg:rgba(222,116,56,.14);  /* injury doubt, expiring, low */
  --info:#6FA2D4; --info-bg:rgba(111,162,212,.14);
  /* attribute bands 1–20 */
  --a1:#E4695E; --a2:#C9C4BB; --a3:#86CF8E; --a4:#EBAA3A; /* <8, 8–12, 13–15, 16+ */
  /* pitch (CSS mini-pitches; canvas mirrors these in JS, §4) */
  --turf:#2D6A44; --turf2:#29623F; --chalk:rgba(255,255,255,.88);
  /* club (set per career from JS) */
  --club:#8E1B3A; --club2:#FFFFFF;
  --clubUI:var(--club);   /* JS: if luminance(club)<0.18 → mix(club,#fff,35%); used for marks on dark */
  /* geometry */
  --r0:0; --r1:3px; --r2:6px; --r3:10px;
  --e1:0 8px 24px rgba(0,0,0,.45);
  --e2:0 18px 48px rgba(0,0,0,.55);
  --scrim:rgba(6,7,8,.66);
  color-scheme:dark;
}
```

### 2.2 Colour tokens — Light ("Gündüz", programme paper)

```css
:root[data-theme=light]{
  --bg:#F2F0EB; --s1:#FFFFFF; --s2:#F8F6F2; --s3:#ECE8E0;
  --rule:#E0DBD2; --rule2:#CBC5BA;
  --tx:#17181A; --tx2:#45474B; --mu:#6E6B65; --dim:#A19C93;
  --amber:#E6A12E; --amberInk:#1C1404; --amberTx:#8F5F00;
  --pos:#1E8A4F; --pos-bg:rgba(30,138,79,.10);
  --neg:#C33A2F; --neg-bg:rgba(195,58,47,.10);
  --warn:#B4561C; --warn-bg:rgba(180,86,28,.10);
  --info:#2E6CA8; --info-bg:rgba(46,108,168,.10);
  --a1:#C33A2F; --a2:#45474B; --a3:#1E8A4F; --a4:#E6A12E;
  --clubUI:var(--club);   /* JS: if luminance(club)>0.75 → mix(club,#000,40%) */
  --e1:0 6px 18px rgba(40,32,20,.12); --e2:0 16px 40px rgba(40,32,20,.18);
  --scrim:rgba(23,24,26,.40);
  color-scheme:light;
}
/* match HUD, pitch overlays, ticker are ALWAYS dark: wrap them in .on-dark */
.on-dark{ /* re-declare the dark ink set */ --tx:#ECE8E1;--tx2:#B4AFA6;--mu:#8A867E;--amberTx:#F2BE5C;--pos:#4DBA7C;--neg:#E4574B }
```

Delete all `--hXXXXXX` and `--dX-X-X` tokens. Every literal they cover becomes `var(--bg|--s1|--s2)`; anything that must stay dark in light mode gets `.on-dark`.

**Colour usage rules**
- Amber = primary action (one per screen: "Devam", "Teklif yap", "Maça çık") and elite values (attr 16+, top rating). Nothing else. Not for active tabs, not for chips.
- Active state (tab, segment, chip) = `--tx` text + `--s3` fill or a 2px `--tx` underline. Neutral, so it works with every club.
- Semantic colours only carry meaning (good/bad/warn/info). If removing the colour loses no information, remove it.
- Ratio target: 90% neutrals, ≤6% semantic, ≤3% amber, ≤1% club.

### 2.3 Club colour rules

Club colour appears in exactly these places:
1. Crest (always).
2. **Kit tab** — the signature mark: a 4px x 28px vertical two-colour notch (`--club` top 70%, `--club2` bottom 30%) at the left of the top bar, left of page titles (`h1`), and left edge of the player-profile header. 
3. Own-team row in any table: `box-shadow: inset 3px 0 0 var(--clubUI)` + background `color-mix(in srgb,var(--club) 10%,transparent)`.
4. Own team's side of two-team bars (power bar, possession, stats).
5. Canvas: kits only.

Never: page/background gradients, active tab underline, chips, buttons, panel headers, text.
Contrast guard: any club colour used as a mark on `--bg` must pass 3:1; JS computes `--clubUI` (rule in 2.1).

```css
.kt{display:inline-block;width:4px;height:28px;border-radius:1px;flex:none;
    background:linear-gradient(var(--club) 0 70%,var(--club2) 70%)}
```

### 2.4 Typography

Fonts already loaded (index.html L17). One role per family:

| Role | Family | Use |
|---|---|---|
| Display / numerals | **Barlow Condensed 700/800** | page titles, score, ratings, big KPIs, nav sections |
| UI / data | **Barlow Semi Condensed 500/600/700** | tables, labels, buttons, tabs, chips, badges — everything interactive or tabular |
| Prose | **Outfit 400/500** | news body, messages, commentary lines, press answers, tooltips longer than one line |

Update `index.html` font URL to add `Barlow+Semi+Condensed:wght@500;600;700` (500 already there) and `Barlow+Condensed:wght@600;700;800`.

```css
:root{
  --fd:"Barlow Condensed",system-ui,sans-serif;       /* display */
  --fu:"Barlow Semi Condensed",system-ui,sans-serif;  /* UI */
  --fp:"Outfit",system-ui,sans-serif;                 /* prose */
}
html,body{font:500 14px/1.4 var(--fu);font-variant-numeric:tabular-nums}
```

Scale (px / line-height / weight / family):

| Token | Size | LH | Wt | Fam | Use |
|---|---|---|---|---|---|
| `--t-hero` | 56 | 0.9 | 800 | fd | live score |
| `--t-d1` | 40 | 1.0 | 800 | fd | page title (h1), player name |
| `--t-d2` | 28 | 1.05 | 700 | fd | big KPI numbers, card titles |
| `--t-h` | 18 | 1.2 | 700 | fu | panel title (sentence case) |
| `--t-b` | 14 | 1.4 | 500 | fu | table cells, controls |
| `--t-p` | 15 | 1.55 | 400 | fp | prose |
| `--t-s` | 12.5 | 1.35 | 500 | fu | meta, secondary |
| `--t-lab` | 11 | 1.2 | 700 | fu | **section label**: uppercase, `letter-spacing:.09em`, `--mu` |

Rules:
- Uppercase only for `--t-lab` labels and nav sections. Panel titles are sentence case (`Sıradaki rakip`, not `SIRADAKİ RAKİP`). Turkish casing: always set `lang="tr"` on `<html>` so `text-transform:uppercase` gives İ/I correctly.
- Numbers always tabular; right-align numeric columns.
- No underlines except prose links inside news/messages. Clickable names get `:hover{color:var(--amberTx)}` and cursor.
- Max 3 sizes per panel.

### 2.5 Spacing

4px base. `--sp1:4 --sp2:8 --sp3:12 --sp4:16 --sp5:24 --sp6:32 --sp7:48`.
- Desktop grid: 12 columns, 16px gutter, content max-width 1600px, page padding 24px.
- Panel padding 16px; panel-to-panel 16px; section-to-section 32px.
- Table row: 36px desktop, 44px touch (`@media (pointer:coarse)`). Header row 32px.
- Mobile page padding 12px.

### 2.6 Radii

`--r0:0` tables, rules, pitch canvas inner · `--r1:3px` badges, rating boxes, position chips · `--r2:6px` buttons, inputs, segments, panels · `--r3:10px` sheets/modals only. **No other radius values.** Pill shapes only for toggles and count dots.

### 2.7 Elevation

- Level 0 (default): panels are `--s1` with 1px `--rule` border, **no shadow**. Hierarchy by type and rules, not depth.
- Level 1: popovers, dropdowns, tooltips: `--s2`, 1px `--rule2`, `--e1`.
- Level 2: sheets/modals: `--s1`, `--r3`, `--e2`, over `--scrim`.
- `backdrop-filter` allowed only on the sticky top bar (`blur(10px)`). Remove from everything else.
- No glows (`drop-shadow(... rgba(242,179,61,.9))`, coloured box-shadows on buttons).

### 2.8 Iconography

- Stroke icons, 1.75px stroke at 20px, round joins, square-ish caps; 16px and 20px sizes only; `currentColor`.
- Icons accompany labels; icon-only buttons need `aria-label` + tooltip.
- Colour icons only for match-event glyphs (goal ball, yellow `#F2C230`, red `#D9463E`, sub arrows, injury cross) — the set already in `ui-match.js` L435-442, keep but shrink to 16px in lists.
- No emoji, no filled/duotone mixes, no icons inside panel titles.

### 2.9 Data-encoding components (replace stars)

**Rating box `.ovr`** — the single "how good now" anchor.
```css
.ovr{font:700 16px/1 var(--fd);min-width:32px;height:24px;padding:0 6px;border-radius:var(--r1);
     display:inline-grid;place-items:center;background:var(--s3);color:var(--tx)}
.ovr.e{background:var(--amber);color:var(--amberInk)}      /* top 5% of league */
.ovr.g{box-shadow:inset 0 -2px 0 var(--pos)}               /* above team avg */
```
**Notch meter `.nm`** — replaces all star rows (ability, potential, role fit). 5 notches, half-notch allowed.
```css
.nm{display:inline-grid;grid-template-columns:repeat(5,7px);gap:2px;height:10px;align-items:end}
.nm i{height:10px;background:var(--rule2);transform:skewX(-14deg)}
.nm i.on{background:var(--tx)} .nm i.h{background:linear-gradient(90deg,var(--tx) 50%,var(--rule2) 50%)}
.nm.pa i.on{background:var(--tx2)}           /* potential: lighter ink */
.nm.pa i.r{background:repeating-linear-gradient(90deg,var(--tx2) 0 1px,transparent 1px 3px)} /* scouting range */
```
**Position chip `.posb`** — neutral, group shown by a tiny 2px top edge in *neutral greys*, not hues.
```css
.posb{font:700 11px/1 var(--fu);letter-spacing:.04em;min-width:34px;height:20px;border-radius:var(--r1);
      display:inline-grid;place-items:center;background:var(--s3);color:var(--tx);padding:0 5px}
.posb.gk{background:transparent;box-shadow:inset 0 0 0 1px var(--rule2)}  /* only GK differs */
```
Remove per-position inline colours in `js/ui-squad.js`, `js/ui-tactics.js`, `js/ui-match.js` (pre-match bench) and transfers.

**Exception-only status:** condition shows only if <90% (`--warn` <80, `--neg` <65); morale shows only if not "Mutlu/İyi"; dashes for empty stats become blank cells.

---

## 3. Per-screen specs

### 3.0 Shell (all desktop screens)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│▌[crest] MERKEZ KADRO TAKTİK ANTRENMAN REKABET TRANSFER EKİP KULÜP   ⌕ ✉² ≡ │ 1 Tem 2026 Çar  [ Devam → ]│ 56
├──────────────────────────────────────────────────────────────────────────────┤
│ Genel bakış   Mesajlar 2   Takvim   Haberler                     Kaydet      │ 40
└──────────────────────────────────────────────────────────────────────────────┘ (1px --rule, no gradient)
```
```css
.dtop{background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(10px)}
.dtop-in{height:56px;padding:0 24px;border-bottom:1px solid var(--rule)}
.dcrest::before{content:"";width:4px;height:28px;margin-right:12px;background:linear-gradient(var(--club) 0 70%,var(--club2) 70%)}
.dsect button{height:56px;padding:0 14px;font:700 16px/56px var(--fd);letter-spacing:.05em;color:var(--mu)}
.dsect button:hover{color:var(--tx)}
.dsect button.on{color:var(--tx)}
.dsect button.on::after{left:14px;right:14px;height:2px;background:var(--tx)}  /* was --club */
.dgo{height:40px;min-width:150px;border-radius:var(--r2);background:var(--amber);color:var(--amberInk);
     font:800 18px var(--fd);box-shadow:none}
.dgo.match{background:var(--amber);color:var(--amberInk)}   /* match day: label changes, colour doesn't */
.dsub{background:var(--bg);border-bottom:1px solid var(--rule)}
.dsub::after{display:none}
.dsub-t{display:none}                                      /* duplicate of active section */
.dsub button{height:40px;font:600 14px var(--fu);color:var(--mu)}
.dsub button.on::after{bottom:0;height:2px;background:var(--tx)}
.dsub .cnt,.pnl-h .cnt{background:var(--s3);color:var(--tx)}  /* unread count neutral; red only for urgent */
body::before{display:none}                                  /* kill all washes, every theme */
html,body{background:var(--bg)}
.main{max-width:1600px;padding:24px}
```
Page header pattern (all list screens):
```
▌Kadro                                   [context KPIs inline, right-aligned]
 29 oyuncu · Kadro değeri €180M
──────────────────────────────────────────────────────────── (1px --rule)
```
```css
.ph{display:flex;align-items:flex-end;gap:24px;padding-bottom:16px;margin-bottom:16px;border-bottom:1px solid var(--rule)}
.ph h1{font:800 40px/1 var(--fd);display:flex;align-items:center;gap:12px}
.ph h1::before{content:"";width:4px;height:30px;background:linear-gradient(var(--club) 0 70%,var(--club2) 70%)}
.ph .kpis{margin-left:auto;display:flex;gap:0}
.ph .kpis>div{padding:0 20px;border-left:1px solid var(--rule)}
.ph .kpis span{font:700 11px var(--fu);letter-spacing:.09em;text-transform:uppercase;color:var(--mu)}
.ph .kpis b{display:block;font:700 28px/1.05 var(--fd)}
```
Panels:
```css
.pnl,.card{background:var(--s1);border:1px solid var(--rule);border-radius:var(--r2);box-shadow:none}
.pnl-h{padding:12px 16px;border-bottom:1px solid var(--rule)}
.pnl-h h3{font:700 18px var(--fu);text-transform:none;letter-spacing:0}
.pnl-h h3 button{text-decoration:none}
.pnl-h .lnk{margin-left:auto;font:600 12.5px var(--fu);color:var(--mu)}  /* "Tümü →" */
.pnl-b{padding:12px 16px}
.lab{font:700 11px var(--fu);letter-spacing:.09em;text-transform:uppercase;color:var(--mu)}
```
Controls:
```css
.btn{height:36px;padding:0 14px;border-radius:var(--r2);background:var(--s2);border:1px solid var(--rule2);font:600 14px var(--fu)}
.btn:hover{background:var(--s3)}
.btn.pri{background:var(--amber);border-color:var(--amber);color:var(--amberInk)}
.seg{background:var(--bg);border:1px solid var(--rule);border-radius:var(--r2);padding:2px}
.seg button{height:30px;border-radius:4px;font:600 13px var(--fu);color:var(--mu)}
.seg button.on{background:var(--s3);color:var(--tx);box-shadow:none}
.tabs{border-bottom:1px solid var(--rule);gap:24px}
.tabs button{font:600 15px var(--fu);color:var(--mu);padding:10px 0}
.tabs button.on{color:var(--tx);border-color:var(--tx)}
.chip,.chips button{height:28px;padding:0 10px;border-radius:var(--r1);background:transparent;border:1px solid var(--rule2);font:600 13px var(--fu);color:var(--tx2)}
.chip.on,.chips button.on{background:var(--tx);border-color:var(--tx);color:var(--bg)}  /* inverted, club-neutral */
.pill,.tag{border-radius:var(--r1);background:var(--s3);border:0;font:600 11.5px var(--fu)}
```
Tables (one definition for `.dt`, `.sq`, tactics and transfer lists):
```css
.dt th,.sq-h{height:32px;font:700 11px var(--fu);letter-spacing:.09em;text-transform:uppercase;color:var(--mu);
             border-bottom:1px solid var(--rule2);position:sticky;top:96px;background:var(--s1);z-index:2}
.dt td,.sq{height:36px;border-bottom:1px solid var(--rule);font:500 14px var(--fu)}
.dt td.n,.sq .n{text-align:right;font-variant-numeric:tabular-nums}
.dt tr:hover td,.sq:hover{background:var(--s2)}
.dt tr.me td,.sq.me{background:color-mix(in srgb,var(--club) 10%,transparent);box-shadow:inset 3px 0 0 var(--clubUI)}
.dt tr.nx td{background:transparent;box-shadow:inset 3px 0 0 var(--amber)}
.dt td.zp::before{width:2px;background:var(--z)}  /* zones: --pos promotion, --info Europe, --neg relegation */
```

### 3.1 Home / Merkez portal

Kill the 4-column equal grid. 12-col: main 8 / rail 4. One lead element.

```
▌Mersin Demirspor — Merkez                        TRANSFER €16.2M │ MAAŞ €331b/€356b │ KASA €27.1M
───────────────────────────────────────────────────────────────────────────────────────────────
┌─ SIRADAKİ MAÇ ─────────────────────────────────────────────┐ ┌─ TÜRKİYE SÜPER LİGİ ─────────┐
│ 15  │ [MD] Mersin Demirspor   77 ███████░░░ 68  Çorum K. [ÇK]│ │ #  Takım         O  AV   P   │
│ AĞU │ Süper Lig · 1. hafta · İç saha · 45 gün               │ │ 9  Kırklareli    0   0   0   │
│ CMT │ Rakip: Gegenpress · 4-3-3 · Kilit: S. Pavlović        │ │▌11 Mersin D.     0   0   0   │ ← own row
│     │                                   [Maç önü →]         │ │ 12 Muğla D.      0   0   0   │
└───────────────────────────────────────────────────────────────┘ │ (±3 rows around you; "Tümü →")│
┌─ GELEN KUTUSU ──────────── Tümü → ┐┌─ HABERLER ──── Tümü → ┐ └──────────────────────────────┘
│● Yardımcı antrenör · Soyunma odası ││ [MD] Mersin Demirspor'un│ ┌─ KULÜP NABZI ────────────────┐
│● Başkan · Hoş geldiniz             ││ yeni teknik direktörü…  │ │ Yönetim 60 ▮▮▮▮▮▮▯▯▯▯ İzliyor │
│  (max 5, 44px rows)                ││ 3 headlines below        │ │ Taraftar 55 · Moral 65 · Uyum 60│
└────────────────────────────────────┘└──────────────────────────┘ └──────────────────────────────┘
┌─ FİKSTÜR (next 5, horizontal strip) ──────────────────────────┐ ┌─ BU HAFTA ANTRENMAN ─────────┐
│ 15 Ağu ÇK İ │ 22 Ağu ZG D │ 29 Ağu … │ …                       │ │ Pzt Sal [Çar] Per Cum Cts Paz │
└────────────────────────────────────────────────────────────────┘ └──────────────────────────────┘
```
CSS:
```css
.portal{grid-template-columns:repeat(12,minmax(0,1fr));gap:16px}
.portal .main8{grid-column:span 8} .portal .rail4{grid-column:span 4}
.pnl.tall{height:auto;position:static}                 /* inbox no longer full-height */
/* next match: programme band, no glows */
.mcard{background:var(--s1);border:1px solid var(--rule);border-radius:var(--r2);display:grid;grid-template-columns:88px 1fr}
.mcard .glow,.mcard .wm,.mcard .kit{display:none}
.mcard .dte{border-right:1px solid var(--rule);display:grid;place-content:center;text-align:center}
.mcard .dte b{font:800 40px/0.9 var(--fd)} .mcard .dte span{font:700 11px var(--fu);letter-spacing:.09em;color:var(--mu)}
.mcard .tm b{font:700 22px/1.05 var(--fd);text-decoration:none}
.tape .tb2{height:6px;border-radius:0;gap:2px}
.tape .tb2 i:first-child{background:var(--clubUI)} .tape .tb2 i:last-child{background:var(--rule2)}  /* opponent always neutral */
.mcard .foot .pill.gold{background:var(--s3);color:var(--tx)}   /* "Gegenpress" not amber */
```
Preseason rule: if no matches played, league panel shows only ±3 rows around own club + "Tümü →"; "Oyuncu istatistikleri" panel hidden until matchday 1.
Mobile: single column order = Next match → Inbox → Pulse → League → News. Team names max 2 lines at 20px (`.mcard .tm b{font-size:20px;-webkit-line-clamp:2}`); drop "Türkiye Süper Ligi" under each team (redundant with header).

### 3.2 Squad / Kadro

```
▌Kadro                                               OYUNCU 29 │ DEĞER €180M │ MAAŞ €299b/hf
────────────────────────────────────────────────────────────────────────────────────────
[Tümü|Kaleci|Savunma|Orta saha|Hücum]   Görünüm: [Genel|Fizik|Sezon|Sözleşme]     ⌕ Ara
 MVK  OYUNCU                 ROL            YAŞ  PUAN  YETENEK  POTANS.  KOND  DEĞER   SÖZL
 KALECİLER ─────────────────────────────────────────────────────────────────────────────
 KL ▏E. Valencia  🇦🇷        Kaleci          29   72   ▰▰▰▱▱    ▰▰▰▱▱          €8.8M  2030
 KL   E. Yavuz              Kaleci          22   73   ▰▰▰▱▱    ▰▰▰▰▱          €4.3M  2030
 SAVUNMA ───────────────────────────────────────────────────────────────────────────────
 STP▏O. Ateş                Stoper          29   73   ▰▰▰▱▱    ▰▰▰▱▱          €9.5M  2028
 ...                                                            78% (warn)
```
- `▏` = 2px `--tx2` left tick for İlk 11 (replaces "İlk 11" pill; Yedek = no tick; Dışarıda = name in `--tx2`).
- Group rows by line with a `.lab` separator row (sticky under header).
- Column presets via seg; Genel = 10 columns max. Season stats move to "Sezon" preset.
- Nationality: 16x11 flag or 3-letter code in `--mu`, on the same line as name (not a second line) → row 36px.
- Contract year in `--warn` if ≤ current season +1 (already red "2027" — change to warn, red is for loss).
```css
.sq,.sq-h{grid-template-columns:44px minmax(180px,1.6fr) 130px 44px 52px 76px 76px 56px 84px 56px;column-gap:12px}
.sq .nm{font:600 14px var(--fu)} .sq .nat{font:500 12px var(--fu);color:var(--mu);margin-left:8px}
.sq.xi{box-shadow:inset 2px 0 0 var(--tx2)}
.sq.out .nm{color:var(--tx2)}
.sq-grp{height:28px;display:flex;align-items:end;padding:0 12px 4px;border-bottom:1px solid var(--rule2)} /* uses .lab */
.cond.ok{visibility:hidden} .cond.w{color:var(--warn)} .cond.b{color:var(--neg)}
```
Mobile: row = `[posb] Name / role·age  [ovr]`; tap → profile. No horizontal scroll tables.

### 3.3 Tactics / Taktik

Pitch becomes the hero (5 cols ≈ 600px), roles table 7 cols.

```
▌Taktik                         UYUM %52 │ ROL UYUMU ▰▰▰▱▱ │ YOĞUNLUK Orta │ İLK 11 156 │ RAKİP Çorum K. (İ)
────────────────────────────────────────────────────────────────────────────────────────────
[4-3-3 ▾]  Mentalite [Çok def|Defansif|Dengeli|Hücum|Çok hücum]   Oyun tarzı: Dengeli ⓘ  [En iyi 11]
┌──────────── pitch 5/12 ────────────┐ ┌──── Kadro ve roller | Talimatlar | Duran toplar ────────┐
│              (9) Erdoğan            │ │ MVK ROL               OYUNCU        UYUM  KOND  ALT.   │
│              SNT·KF                 │ │ KL  Kaleci            E. Valencia   ▰▰▰▱▱       Yavuz  │
│ (11) Bozkurt           (7) Tunç     │ │ SLB Bek (destek)      K. Ekinci     ▰▰▱▱▱       Olive. │
│  ...  shirt-number discs only       │ │ ...                                                    │
│ [Diziliş|Topa sahipken|Top rakipte] │ │ Yedekler 9/9  ▸                                        │
└─────────────────────────────────────┘ └────────────────────────────────────────────────────────┘
```
Slot = 34px disc in kit colour with shirt number + surname below (12px, 600) + role abbreviation (10.5px `--mu`). Rating, stars, face, fit-dot appear only on hover/selected (tooltip card, `--e1`). Role-fit problems: disc gets 2px `--warn` ring (only when bad — exception-only).
```css
.pitchv{border-radius:var(--r2);background:
  repeating-linear-gradient(180deg,var(--turf) 0 8.333%,var(--turf2) 8.333% 16.666%);
  box-shadow:inset 0 0 0 1px rgba(255,255,255,.06)}
.pitchv .ln{stroke:var(--chalk);stroke-width:1.5}            /* lines as one SVG overlay */
.slot{width:88px}
.jer{width:34px;height:34px;border-radius:50%;background:var(--club);box-shadow:inset 0 0 0 2px var(--club2),0 2px 6px rgba(0,0,0,.35);filter:none}
.jer svg{display:none} .jer b{font:800 15px var(--fd);color:var(--club2);margin:0}
.jer.gk{background:#D8DC4A} .jer.gk b{color:#15171A}
.slot .ovb,.slot .stars,.slot .fit,.slot .face{display:none}
.slot:hover .ovb,.slot.sel .ovb{display:grid}
.slot.bad .jer{box-shadow:inset 0 0 0 2px var(--club2),0 0 0 2px var(--warn)}
.slot.sel .jer{box-shadow:inset 0 0 0 2px var(--club2),0 0 0 2px var(--tx)}   /* no gold glow */
.slot .lb{font:600 12px var(--fu);text-shadow:0 1px 2px rgba(0,0,0,.8)}
.slot .rl{font:600 10.5px var(--fu);color:rgba(255,255,255,.65);letter-spacing:.04em}
```
Alternatives column: one name + notch meter, not two cards with faces.

### 3.4 Transfers

```
▌Transfer                                  BÜTÇE €16.2M │ MAAŞ BOŞLUĞU €24b/hf │ PENCERE 1 Eyl'e kadar
────────────────────────────────────────────────────────────────────────────────────────────
Öneriler  Oyuncu ara  Takip listesi  Görüşmeler  Gelen teklifler  Gözlem raporları  Serbest  Dünya
────────────────────────────────────────────────────────────────────────────────────────────
KADRO DERİNLİĞİ  KL ▮▮▮  STP ▮▮▮▮▮  SLB ▮▮  SĞB ▮▮▮ ⚠ Zayıf  DOS ▮▮  MO ▮▮▮▮▮▮  … SNT ▮▮▮▮
[Yaş: Hepsi ▾] [Bütçe: Hepsi ▾] [Sırala: Uygunluk ▾]                      [Gözlemciye arama yaptır]
 MVK  OYUNCU                     NEDEN                         BONSERVİS  MAAŞ    PUAN  POT.   İLGİ
 STP  Yanis Sylla  33 · VfL M.   İlk 11'i güçlendirir           €12.5M    €27b    80   ▰▰▰▰▱  ▰▰▱▱▱
```
- Budget boxes removed → page-header KPIs.
- Needs cards → one-line **depth strip**: position code + count ticks; only problem positions get a text label in `--warn` (Zayıf/Yaşlanıyor). Click filters list.
- Three chip rows → three compact dropdown buttons (`.btn` with caret). Chips only for ≤4 options.
- "Neden" tags: plain `--tx2` text, comma-separated, not bordered pills.
- Secondary CTA "Gözlemciye arama yaptır" = `.btn` (not amber; amber stays for "Teklif yap" in the deal sheet).
```css
.depth{display:flex;gap:20px;align-items:center;padding:12px 0;border-bottom:1px solid var(--rule)}
.depth button{display:flex;gap:6px;align-items:center;font:700 12px var(--fu)}
.depth i{width:4px;height:12px;background:var(--tx2)} .depth .w{color:var(--warn);font-weight:600}
.tx-bar{background:none;border:0;padding:0}
```

### 3.5 Club / Kulüp

```
▌[crest 48] Mersin Demirspor          STADYUM 56.300 │ İTİBAR 72 │ BAŞKAN R. Çakır │ KURULUŞ ...
────────────────────────────────────────────────────────────────────────────────────
Genel  Finans  Tesisler  Tarihçe
┌─ Yönetimin beklentisi ───────────────┐┌─ Soyunma odası ───────────────────────────┐
│ Hedef  İlk 3        Şu an 11.        ││ Taraftar   55 ▮▮▮▮▮▯▯▯▯▯                   │
│ Güven  60/100  ▮▮▮▮▮▮▯▯▯▯ makul      ││ Uyum       60 …   Moral 65 …               │
│ [Yönetimden ek bütçe iste]           ││ HİYERARŞİ                                  │
├─ Finans özeti ───────────────────────┤│ Takım lideri  O. Ateş · D. Tunç · E. Strand │
│ Kasa €27.1M · Bütçe €16.2M · Maaş …  ││ Etkili        A. Wouters · E. Valencia · …  │
├─ Son 5 sezon (table) ────────────────┤└────────────────────────────────────────────┘
```
- Header banner → page header pattern (§3.0) with crest; no maroon gradient.
- Fill left column with Finance summary + season history (data already exists in Finans/Tarihçe).
- Hierarchy as two grouped lines, not 7 rows with tags + green dots.
- Bars: 10-segment `.segm` in `--tx2`; only values <40 turn `--warn`, <25 `--neg`. Remove orange/green fills keyed to nothing.

### 3.6 Player profile

```
▌┌────┐ Doğukan Tosun                                         [Karşılaştır] [Konuş] [Sözleşme] [⋯]
 │face│ KL · Kaleci · 33 · Türkiye · 189 cm · Sağ ayak · [crest] Konya Doğanspor
 └────┘
 PUAN 71 │ YETENEK ▰▰▰▱▱ │ POTANSİYEL ▰▰▰▱▱ │ DEĞER €2.82M │ SÖZLEŞME 2028 · €6b/hf │ KOND %100 │ MORAL Mutlu
────────────────────────────────────────────────────────────────────────────────────────────────
┌ KALECİLİK 13.5 ──────┐┌ ZİHİNSEL 12.9 ───────┐┌ FİZİKSEL 9.8 ────────┐┌ MEVKİ VE ROLLER ─────┐
│ Alan hakimiyeti   14 ││ Agresiflik       12  ││ Çeviklik        12   ││  mini pitch          │
│ Elle kontrol     [16]││ Karar verme     [16] ││ Hız              5   ││  KL ▰▰▰▱▱ Kaleci     │
│ …                    ││ …                    ││ …                    ││  KL ▰▰▱▱▱ Libero k.  │
└──────────────────────┘└──────────────────────┘└──────────────────────┘└──────────────────────┘
```
- Header: neutral `--s1`, kit tab on left edge, **no green/club gradient** (`.pf-top::before{display:none}`), no bottom kitband.
- One KPI row on rules (replaces 4 stat tiles + separate 4-cell strip + 3 small cards).
- Attributes: name + number only; number coloured by band `--a1..--a4`; 16+ gets amber box. Delete the bar (number already encodes it). Key attributes for role: name in `--tx` 600, others `--tx2` 500 (no gold names).
- Group header: `.lab` + group average right-aligned.
```css
.pf-top{background:var(--s1);border:1px solid var(--rule);border-radius:var(--r2);min-height:0;padding:20px 24px 16px 0}
.pf-top::before,.pf-top::after{display:none}
.pf-top h1{font:800 40px/1 var(--fd)}
.pf-photo{width:112px;height:140px;box-shadow:inset 4px 0 0 var(--club)}
.attrs{grid-template-columns:repeat(3,1fr) 300px;gap:16px}
.attrs h3{font:700 11px var(--fu);letter-spacing:.09em;text-transform:uppercase;color:var(--mu);border-bottom:1px solid var(--rule2);padding-bottom:6px}
.at{height:28px;border-bottom:1px solid var(--rule);font:500 14px var(--fu)}
.at .bar{display:none}
.at .v{font:700 16px var(--fd);width:28px;text-align:right}
.v1{color:var(--a1)} .v2{color:var(--a2)} .v3{color:var(--a3)}
.v4{color:var(--amberInk);background:var(--a4)!important;border-radius:var(--r1)}
.at.foc>span:first-child{color:var(--tx);font-weight:600}
```

### 3.7 Pre-match

Use the normal shell (top bar visible, section "Maç günü"), full content width; same programme language as home next-match band.
```
▌Maç önü · Türkiye Süper Ligi · 1. hafta                 [Basın toplantısı]  [ Maça çık → ] (amber)
 [MD] Mersin Demirspor  vs  Çorum Kartalspor [ÇK]   15 Ağu Cmt · Mersin Stadyumu · Beklenen 20.360/56.300 (ilgi düşük)
────────────────────────────────────────────────────────────────────────────────────────────────
Kadro ve taktik   Rakip raporu   Basın toplantısı
┌──── pitch 5/12 (same component as Tactics) ───┐┌─ Taktik ─────────────────────────────────┐
│                                                ││ Diziliş [4-3-3 ▾]  Mentalite [seg]        │
│                                                ││ Uyum %56 · Rakip Gegenpress   [En iyi 11] │
│                                                │├─ Yedekler 9 ─────────────────────────────┤
│                                                ││ KL  E. Yavuz              73  ▰▰▰▱▱       │
└────────────────────────────────────────────────┘└───────────────────────────────────────────┘
```
- Remove "VS" gradient card; matchup is a single 48px line with crests 32px.
- Bench rows use the global table row; drop "%100" unless <90.
- Attendance: text + 60px neutral bar; "İlgi düşük" as `--warn` text, no pill.

### 3.8 Live match HUD

```
┌───────────────────────────────── pitch canvas (max area) ─────────────────────────┐ ┌ Anlatım | İstatistik | Oyuncular ┐
│┌[MD] MER  0–0  ÇOR [ÇK]│ 23:14 ┐                                       [⏸][2D][Orta]│ │ MAÇ AKIŞI  ▁▂▃▅▂▁ (momentum)    │
││ ▔▔▔▔▔club▔▔▔▔▔▔▔▔opp▔▔▔▔▔▔▔▔▔ │                                                    │ │ ─────────────────────────────── │
│└───────────────────────────────┘                                                    │ │ 23' ● Yıldırım korneri arka …   │
│                                                                                    │ │ 22' ⚑ Mersin korner kazandı.    │
│                                                                                    │ │ ...                             │
│ ┃23'  Tunç Coman'ı çalımla geçti                                                   │ │                                 │
└────────────────────────────────────────────────────────────────────────────────────┘ │                                 │
[▶/⏸] [Hız: 1x 2x 4x 8x] [Tümü|Özet|Önemli] │ [⇄ Değişiklik 5] [Taktik] │ [🔈] [⏭ Sonuca git]  └─────────────────────────────────┘
```
- **Score bug inside the canvas area** (DOM overlay, top-left, 16px inset), not a separate 80px board: crest 20px, 3-letter code, score `--t-d2` 28px, clock in a separate cell `font:700 16px var(--fd)` `--tx` (not amber). Underline: 2px club bar left half / opponent kit right half.
- **Remove `.mstd` crowd strip from the default layout**; move it behind a "Tribün" toggle in the side panel or show it only at kickoff/goal (1.5s slide-down overlay). Pitch gets the freed 124px: `.mx.live>.ptch{max-height:calc(100vh - 128px)}`.
- Ticker = lower-third: left-aligned 16px inset, max 60% width, no typewriter (`.tick .tt{animation:none}`; fade-in 150ms instead). Goal variant: amber left bar 4px + "GOL" label in `--t-d2`, text stays chalk on dark (no full amber fill).
- Set-piece label (`.setp`) moves into the score bug's second line ("Korner · Mersin").
- Controls grouped into 4 clusters separated by 1px rules, ordered by frequency: playback | flow | management | utility. Remove the duplicate bottom segment (Tümü/Genel özet/Önemli anlar) — it already exists as hl seg.
- Commentary: past lines `--tx2` (not 40% grey); event glyph column 16px; minute column right-aligned tabular; kickoff/system lines in `--mu` italic Outfit.
```css
.mx.live{grid-template-columns:minmax(0,1fr) 380px;grid-template-areas:"ptch side" "ctl side";padding-top:16px}
.mx.live>.board{grid-area:ptch;align-self:start;justify-self:start;z-index:4;margin:16px;
  display:grid;grid-template-columns:auto auto auto auto;gap:0;padding:0;border-radius:var(--r1);
  background:rgba(14,15,17,.88);border:0;box-shadow:var(--e1)}
.mx.live>.board .tm{padding:0 10px;height:40px} .mx.live>.board .tm b{font:700 15px var(--fu);letter-spacing:.06em}
.mx.live>.board .sc{font:800 28px/40px var(--fd);padding:0 10px;background:rgba(255,255,255,.06)}
.mx.live>.board .clock{font:700 16px/40px var(--fd);color:var(--tx);padding:0 10px;border-left:1px solid rgba(255,255,255,.1);margin:0}
.board::after{height:2px}
.mx.live>.mstd{display:none}
.mx.live>.ptch{grid-area:ptch;max-height:calc(100vh - 128px);border-radius:var(--r2);border:0;box-shadow:none}
.tick{left:16px;transform:none;width:auto;max-width:60%;border-radius:var(--r1);border-left-width:3px;background:rgba(14,15,17,.88);backdrop-filter:none;font:500 15px var(--fp)}
.tick .tt{animation:none}
.tick.k-goal{background:rgba(14,15,17,.92);color:var(--tx);border-left-color:var(--amber)}
.mctl{gap:0;margin-top:12px}
.mctl>*{margin-right:8px} .mctl .sep{width:1px;height:24px;background:var(--rule);margin:0 12px}
.mctl .btn{height:36px;min-width:40px}
.flash{font:800 32px var(--fd);border:0;border-left:4px solid var(--amber);border-radius:var(--r1);background:rgba(14,15,17,.9);color:var(--tx)}
```
Mobile portrait: score bug full-width above pitch (40px), pitch, controls as one scroll row, commentary below. Landscape phone: keep current rail layout (L2163+), apply new tokens only.

### 3.9 Mobile shell

- `.go` Devam: dock it *into* the bottom nav as a 7th wide slot on the right (`grid-template-columns:repeat(5,1fr) 1.6fr`), not floating over content. Merge "Antrenman" into "Kadro" sub-tabs on mobile to keep 5 nav items: Merkez, Kadro, Taktik, Rekabet, Transfer + Devam.
- Nav labels 11px `--fu` 600; active = `--tx` + 2px top bar `--tx`.
- Page header: h1 28px, KPIs wrap under title as a 2-col grid.

---

## 4. Match pitch — canvas visual direction (`js/ui-match.js`)

Goal: **"Quiet broadcast"** — a well-groomed pitch seen from a fixed high camera, lit by one soft light; graphics are sparse, flat, and sit in safe areas. Premium = restraint + consistency + correct proportions, not more effects.

Move all canvas colours into one object at the top of `ui-match.js`:
```js
const PITCH = {
  runoff:'#22543A', base:'#2D6A44', stripeA:'rgba(255,255,255,.035)', stripeB:'rgba(0,0,0,.035)',
  line:'rgba(255,255,255,.90)', lineSoft:'rgba(255,255,255,.18)', wear:'rgba(92,74,40,.10)',
  board:'#15171A', boardInk:'#8A867E', net:'rgba(255,255,255,.28)', post:'#F4F2EE',
  shadow:'rgba(0,0,0,.28)', vignette:'rgba(0,0,0,.22)', label:'rgba(14,15,17,.86)'
};
```

**Grass**
- Base `#2D6A44` flat (drop the 2-stop vertical gradient, L635).
- Mowing: 20 vertical bands (5.25m), alternating `stripeA`/`stripeB` (±3.5% luminance) — currently 18 bands at +5% white only, which looks painted.
- Add a second, much fainter (±1.5%) diagonal or horizontal band set for a "double-cut" look on big matches only (derby / cup final) — a reward cue.
- Texture: pre-render once a 256x256 offscreen noise tile (per-pixel ±4 luminance, alpha .06) and `createPattern` it — keep `grassPat`, reduce alpha so stripes stay readable.
- Wear: two goalmouth patches (exists, L638) + a faint centre-circle patch; increase with matchday count late in season (optional).

**Lines**
- Width 0.12m (`k*0.12`, already) drawn twice: first `lineSoft` at 0.30m (bleed), then `line` at 0.11m. Gives chalk softness without blur.
- Corner arcs r=1m (exists), penalty spots r=0.22m (exists). Add 9.15m hash marks off corner arcs (tiny, `lineSoft`).
- Correct half-way line, D-arcs already correct — keep geometry.

**Goals**
- Posts/crossbar as a 0.12m `post` stroke with a 1px `shadow` offset down-right (light from top-left, matching player shadows).
- Net: 2m deep hatch at 0.5m spacing in `net`, with the back edge at 60% alpha (depth cue). Current is close; drop the white fill rect `rgba(230,240,245,.14)`.

**Stadium edge**
- Run-off: 3m band `runoff` (slightly darker turf, not a different hue).
- Boards: one continuous strip per touchline, `board` graphite, 1.2m deep; text in `boardInk`, sparse ("MENAJER" every 3rd panel, others blank or sponsor-neutral words like "Mersin" / city name). **One** segment of each club's colour in front of their dugout. Delete the 5-colour rainbow array (L632).
- Corner flags: 0.6m pole + small flag in neutral `#F4F2EE` with red/amber not needed; current bright yellow flags draw the eye to corners.
- Optional dugouts: two 6m x 1.5m dark rectangles on the near touchline with 3% club tint.

**Lighting**
- Single light direction for everything: shadows offset (+0.35, +0.45) in pitch units (ball already uses this). Player ground shadows: ellipse `shadow` offset same direction.
- Night matches: four faint floodlight pools (radial, white 4% at corners) instead of a uniform vignette; day matches: no pools, vignette 0.15.

**Players** (`drawFooty`)
- Keep the sprite style but: remove the white ellipse ring under every player (reads as "selected" on all 22). Replace with the ground shadow only. Ring appears **only** for: ball carrier (2px `--amber` ring, 30% opacity fill) and pass receiver (team colour, exists L678).
- Kits: main/secondary from `kitOf()` (good clash logic exists); add a 1px darker outline (`shade(main,-0.45)`) so light kits separate from chalk lines.
- GK colours: keep clash logic; pick from a fixed GK palette `['#D8DC4A','#2A2F36','#E06A9A','#3FBF8E']`.
- Numbers on back: show at Z≥1.55 only.
- Names: ball carrier only, plus any player in an active event; render as small flat label (`label` bg, 2px team-colour left edge — exists L701), 11px `Barlow Semi Condensed 600`. Remove names for all others at all zooms (currently all 22 at wide view → overlap cluster).

**Ball**
- Keep radial white + patches + height shadow. Add a 3-frame alpha trail (40/20/10%) when speed > 18 m/s (shots, long passes). Size floor 3.2px is right.

**Event graphics (FX labels)**
- Drop floating word labels for routine events (tackle, interception, beat, block). Keep only: Çalım (dribble success), Faul, Kurtarış, plus big events via ticker. Labels: flat, `label` bg, 12px `--fu` 700, text chalk, 3px coloured left edge (green success / blue defence / orange foul) — not coloured text.
- Pass trajectory dashed line: keep but use team colour at 70% for the dashed future path; ghost line white.

**Broadcast overlays (DOM, not canvas)**
- Score bug top-left (§3.8), lower-third ticker bottom-left, set-piece line in score bug. Safe area: 16px inset; nothing centred over play except goal flash (1.2s).
- Replay: label "TEKRAR" top-right in `--t-lab` with a 6px red record dot; letterbox bars 24px top/bottom (CSS `.rep-w::before/::after` black 70%) — signals replay without a third-party style wipe.
- No metallic gradients, no 3D-extruded score boxes, no network-style logos.

---

## 5. Priority list — top 10 by impact / effort

| # | Change | Impact | Effort | Files |
|---|---|---|---|---|
| 1 | **Kill background washes & kitband gradients** (`body::before`, `.dsub` gradient, `.dsub::after`, `.mcard .glow/.wm`, `.pf-top::before/::after`). Neutral graphite base. | Very high — removes the #1 "templated" tell instantly | XS (delete ~10 rules) | `css/app.css` |
| 2 | **Consolidate tokens**: one dark `:root`, one light `:root[data-theme=light]` (§2.1/2.2), delete `--h*`/`--d*` hacks, add `.on-dark`. Append a single "R1" layer at file end, then delete superseded v2–v4 duplicates for `.ovr/.seg/.btn/.tabs/.sq/.card`. | Very high — enables everything else, fixes light mode | M | `css/app.css` |
| 3 | **Neutral active states**: tabs/segments/chips/nav use `--tx` not `--club`/gold; amber reserved for the one primary CTA. | High | S | `css/app.css` |
| 4 | **Remove underlines & uppercase panel titles**; apply type roles (fd/fu/fp) and scale. | High | S | `css/app.css`, `index.html` font URL, `lang="tr"` |
| 5 | **Live HUD**: hide `.mstd`, score bug overlay on pitch, ticker as lower-third without typewriter, grouped controls, remove duplicate bottom seg. | High — the showcase screen | M | `css/app.css`, `js/ui-match.js` `drawLive/drawCtl` |
| 6 | **Canvas pitch pass**: PITCH colour object, graphite boards (no rainbow), double-stroke lines, remove per-player rings, names for carrier only, fewer FX labels. | High | M | `js/ui-match.js` `drawPitch2d/paint/drawFooty` |
| 7 | **Neutral position chips + notch meter replaces stars** everywhere. | High (de-FM-ifies, de-rainbows tables) | M (markup in several renderers) | `js/ui-squad.js`, `js/ui-tactics.js`, `js/ui.js`, `js/ui-match.js`, `css/app.css` |
| 8 | **Home portal 8/4 grid** with programme-band next match, inbox not full-height, preseason league ±3 rows. | High | M | `js/ui.js` home render, `css/app.css` `.portal/.mcard` |
| 9 | **Tables: exception-only status, column presets, grouped rows, 36px rows, sticky headers.** | Medium-high | M | `js/ui-squad.js`, `css/app.css` `.sq/.dt` |
| 10 | **Page-header KPI pattern** replaces empty budget/club boxes (Transfers, Club, Squad) + tactics pitch enlarged with number discs. | Medium | M | `js/ui.js`, `js/ui-tactics.js`, `css/app.css` |

Verification after each step: rerun the tour (`P=ad node .../pw/vt.js`, then `MOB=1`), compare against §1 items; check light mode (`data-theme=light`) and a dark-club career (e.g. black/navy) and a white-kit career for `--clubUI` contrast.

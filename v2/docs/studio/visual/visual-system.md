# Visual system "Çini Gece": Futbol Menajer 26

- **Owner:** visual design.
- **Tokens:** `v2/src/ui/ds/tokens.css` is the only source of values.
- **Reference implementation:** `studio/visual/mockups/kit.css` and `kit.js` (shell, components, crest and portrait generators, pitch). T5 ports these into `src/ui/css`, namespaced. Plain CSS/HTML/SVG, no build step.

## 1. Concept
The UI should look like a night match under floodlights, with the pitch's corner arc as its signature.

- **Accent.** Turquoise from Turkish çini tiles is the only accent. No big club owns it, and it is CVD-separable from coral.
- **Surfaces.** Cool ink surfaces: not navy, not graphite.
- **Signature shape.** The **korner** is one corner cut as a quarter circle, `--korner: 18px 6px 6px 6px`. Use it on stage elements only: hero plates, primary button, Devam, avatars, logo tile, score bug, lower third. Ordinary panels use `--r-m` (6 px). If everything has the korner, nothing does.

## 2. Colour
| Role | Dark | Light |
|---|---|---|
| bg / s1 / s2 / s3 / s4 | `#0E1416` `#151D20` `#1C262A` `#253236` `#2F3E43` | `#E8EEEC` `#FFFFFF` … |
| text tx / tx2 / mu / dim | `#E9F0EE` `#AEBDBA` `#82938F` `#566664` | `#0C191B` … `#5D6E70` |
| accent `--acc` (fills) / `--acc-tx` (text) / `--acc-on` | `#38D3B7` / `#62E2CB` / `#03211B` | `#2BC7AC` / `#06766A` / `#03211B` |
| negative `--neg` / `--neg-tx` | `#FF7D5E` / `#FF957A` | `#E0552F` / `#B93A17` |
| warning `--warn` | `#F4C744` | `#E9B400` (text `#8A6100`) |

Rules:
- Turquoise = positive / selected / primary action. Coral = negative only. Yellow = warning only (and yellow cards). There is no green-vs-red anywhere.
- Contrast, all ≥ 4.5:1 for text:
  - muted text on s1: 5.31 (dark) / 5.34 (light);
  - accent text: 10.79 / 5.52;
  - text on accent: 9.03 / 7.98.
- **Light theme.** The nav rail stays night ink. The match HUD, pitch and scenes are always night (`.on-pitch`, `.hud` scopes).
- **Club colour.** Use `--club-1`, `--club-2` and the computed `--club-ui` only in:
  - crests and kits;
  - the user's own table row (tint + 3 px inset);
  - the own side of two-team bars and lines (the opponent is neutral `--opp`);
  - pitch discs.
  A JS contrast guard picks `--club-ui` (lightened on dark, raw on light) so it always reaches 3:1 against the surface. Never use club colour in chrome, buttons or the logo.
- **Data palettes.**
  - Sequential `--q0..q5` (turquoise ramp) for attributes and heat.
  - Categorical `--c1..c5` (turquoise, yellow, periwinkle, coral, ink), validated with Machado CVD matrices and Lab ΔE.
  - Heat: `--heat-0..3`.

## 3. Typography
- **Archivo** (variable: wght 100–900, wdth 62–125). Width encodes hierarchy:
  - wide (125%) for page titles, hero numbers, scores and the wordmark;
  - normal for UI;
  - semi-condensed (87.5%) or narrow (75%) for dense tables.
- **Source Serif 4** for long reading only: news, inbox bodies, history book, dialogue, assistant notes, quotes.
- Scale (px): hero 64, d1 40, d2 30, d3 22, h 17, body 14, data 13, small 12, xs 11, prose 16. Weights 420/520/620/720/820.
- Numbers always use `font-variant-numeric: tabular-nums`.
- **Labels are sentence case.** No tracked uppercase eyebrows, no "A · B · C" strings, no arrows appended to button text.
- Lines are at most about 75 characters. Serif body uses 1.5–1.55 line height.
- Fonts are SIL OFL 1.1 (credits must go in `src/ui/screens/credits.js`):
  - *Archivo*, Omnibus-Type;
  - *Source Serif 4*, Frank Grießhammer / Adobe.
  - Files live in `v2/assets/brand/fonts/`.

## 4. Grid and density
- **Desktop.**
  - Left rail is 232 px: brand, club block, nav (Merkez, Gelen kutusu, Kadro, Taktik, Antrenman, Transfer, Rekabet | Finans, Kulüp, Ekip), next-match mini, and the **Devam** korner button at the bottom.
  - Page bar: wide h1, sub line, KPI strip, search (`/`), inbox.
  - Context tabs with a turquoise underline.
  - Page padding 28 px, gutter 20 px. Content uses a 12-column logic with a 340–360 px side column.
- **Phone portrait (≤760 px).** Top bar, plus a bottom nav of 5 cells whose centre cell is Devam (korner). Single column.
- **Phone landscape (height ≤520 px).** 72 px icon rail with a compact Devam. Secondary panels are hidden or collapsed.
- **Rows.** 36 px standard, 30 px dense, 44 px on touch (`pointer: coarse`).
- Always use `minmax(0,1fr)` columns and give page children `min-width: 0`, so nothing overflows horizontally.

## 5. Iconography
- 55 original icons on a 24 px grid: stroke 1.75, round caps and joins, `currentColor`.
- Files: `v2/assets/icons/<name>.svg` plus `sprite.svg` (`#i-<name>`). The generator is kept outside the repo.
- Icons sit at 20 px (16 small). They never carry meaning alone in nav or bottom nav, which always have labels.

## 6. Portraits and avatars
- Procedural flat portraits (reference: `portrait()` in kit.js), seeded per person so the same person always looks the same.
- Traits:
  - 8 skin tones;
  - 8 hair styles (buzz, short, side, curly, afro, bald, long, fade) with age-aware hair colour;
  - beards (none, stubble, full, moustache);
  - brows, eyes, nose, mouth;
  - kit collar in club colours.
- Square with the korner-s corner. Inside scenes, the background is transparent.
- No photographs, no real people.

## 7. Procedural crests
- Reference: `crest()` in kit.js.
- **Silhouettes (6):** kalkan, yuvarlak, rozet, fransız, kesik, oval.
- **Divisions (9):** dikey, kuşak, çizgi, çapraz, şevron, bant, çerçeve, dörtlü, plain.
- **Charges:**
  - monogram (club abbreviation);
  - emblem (ball, wave, tower, anchor, sun);
  - top band with abbreviation;
  - founding-year ribbon.
- Two club colours plus chalk. The outline is always visible on both themes.
- Seeded from the club name. Real crests and licensed competition marks are never used.

## 8. Data visualisation
- **Attribute cells (1–20)** in four bands:
  - a1 ≤5: muted text;
  - a2 6–10: normal text;
  - a3 11–15: tinted fill;
  - a4 16–20: solid turquoise fill.
  - Fogged values show as a hatched outlined range (`.at.rng`, e.g. 13–16).
- **Development line ("Gelişim çizgisi").**
  - Current ability: solid bar.
  - Potential: hollow bar.
  - Scouting fog: hatched.
- **OVR box.** Turquoise fill when ≥80. Ranges show as `82–86`.
- **Form chips.** G/B/M use letter + shape + colour. Never colour alone.
- **Meters.** 10-segment meters for condition and risk.
- **Charts.**
  - Direct labels instead of legends where possible.
  - Projections dashed; thresholds dashed in the warning or negative colour.
  - Own team in club-ui, opponent neutral.
  - Goals marked as dots on cumulative xG.
  - Shot size = xG; goals are filled turquoise.
  - Pass network: node size = involvement, line weight = pass count.

## 9. Motion
- Motion answers actions only: sheet in/out (`--t-3` 260 ms, ease-out), Devam advance (button press + date tick), goal card (`--t-4` with `--ease-kick`), value changes (number count, 420 ms).
- No idle animation in management screens.
- `prefers-reduced-motion` sets every duration token to 0.

## 10. Match HUD
- Always night. The pitch is the hero, rendered under a broadcast camera.
- HUD panels use `--hud-glass` with blur and sit only at edges and corners:
  - score bug at top-left (korner shape, crest + abbreviation, 32 px wide tabular digits, turquoise clock block, own-team underline in club-ui);
  - match flow (momentum) chart at top-right;
  - assistant prompt with actions at left;
  - lower-third event card (korner, turquoise label block, portrait) at bottom centre, for events only.
- Controls: one strip with play/pause (korner), speed segments, highlight mode, substitutions with count, tactics, touchline shout chips, view and sound.
- Side panel: stats, ratings, events. It is a tab area on phone portrait and hidden behind a button on phone landscape.

## 11. Scenes
- Dressing room, negotiation office and the start screen are flat SVG illustrations: cool ink, one warm practical light, wood accents (`#5A4334`) and club colours on kits only.
- Faces come from the portrait generator.
- UI text inside scenes uses glass chips. Reading text (dialogue) uses Source Serif.

## 12. Screens delivered as mockups
- Path: `studio/visual/mockups/`, renders in `png/` (`<screen>_<desk|port|land>_<dark|light>.png`, deviceScaleFactor 2).
- Screens:
  - start, newcareer, home, inbox;
  - squad, player, tactics, training;
  - transfers, search, negotiation;
  - competitions, finance, history;
  - prematch, dressing, live, postmatch.

## 13. Review notes and known gaps
- **Live HUD.** The pitch is an SVG broadcast-camera projection. In the game, T3's sprite renderer replaces the figures. The HUD layout is the deliverable.
- **Competitions on phone landscape.** The bracket is tight there. Prefer the table tab only.
- **Mockup data.** All names, clubs and numbers are fictional.

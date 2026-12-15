# Competitor visual analysis: Futbol Menajer 26

Sources:
- web search summaries of reviews and forum threads (2023–2026);
- the studio's `studio/competitors.md`;
- my own knowledge of the games.

Direct page fetches failed: footballmanager.com, digitec and sportsvideo.org did not resolve from this environment. Points marked *(reviews)* come from player and press reviews. Everything else is design judgement.

Goal: look professional and broadcast-grade without looking like any one competitor.

---

## Football Manager 2024
- **Strengths.** Dense but legible. Players love its attribute colouring, with user-picked colour sets for attributes. The skin ecosystem means players can make it their own *(reviews)*. Most information is one click away, and it has a stable left navigation.
- **Weaknesses.** Every screen is a grey box, with tiny type at 1080p. Hierarchy is flat: the most important number on a screen looks like every other number. Colour is used for decoration (team colours flood headers), so contrast changes per club. Red/green traffic-light attributes fail for colour-blind users.
- **Lesson.** Density is welcome if hierarchy is strong, and players want control over how data looks.
- **How we beat it.**
  1. A type scale where **width** carries hierarchy: wide Archivo for headline numbers, semi-condensed for tables. One hero number per panel.
  2. Attributes on a sequential turquoise ramp (4 bands, CVD-safe), with key attributes for the role marked by a left bar rather than colour.
  3. Club colour stays out of chrome. It appears only in the crest, kits, the user's own row and the own side of two-team bars. A contrast guard computes the UI version.

## Football Manager 26
- **Weaknesses** *(reviews)*:
  - widely compared to "a Power BI dashboard";
  - the portal has "loads of panels", and tiles hide information behind extra clicks;
  - "cold and bland… a blob of information";
  - feels "like a cheap mobile game";
  - 4K scaling problems;
  - attribute colour options were cut.
  - UI complaints appear in about a third of negative reviews; modders rebuilt the UI within weeks.
- **Strength.** SI's stated principles (Efficiency, Familiarity, Predictability) are right. Some new data visualisations are good.
- **Lesson.** Tiles and cards are not a design. A home screen must answer "what do I do next" in one glance, and users punish lost density.
- **How we beat it.**
  1. Home is built on the **next match** as a broadcast plate, then the table, the week, club pulse and inbox. These are typographic panels with hairline structure, not a grid of identical cards.
  2. No information is hidden behind tiles. Tables are real tables with sticky headers and sorting.
  3. Attribute colouring stays meaningful and the theme is switchable (dark/light/auto).
  4. Everything is vector and scales from 390 px phones to 4K. Rem/px tokens, no bitmaps in UI.

## FM2012–FM23 (classic era)
- **Strength.** Strong nostalgia for FM12–FM17 skins: high-contrast panels, clear section titles, tactics pitch as the centrepiece.
- **Weakness.** Ageing bitmap chrome, gradients and bevels.
- **Lesson.** People remember *pitch-centred* screens (tactics, match), not menus.
- **How we beat it.** The pitch is our second motif after the korner. There is a true-aspect pitch on tactics, pre-match, player position, pass network and shot map. Discs carry readable role names, with no squashed aspect ratios.

## World League Football (mobile/PC)
- **Strengths** *(studio competitors.md)*: about 95% positive reviews, with the UI called "lightyears ahead": clean 2D, readable, broadcast-style graphics that change per league.
- **Weakness.** Light on depth. Graphics depend on licences we don't have.
- **Lesson.** Broadcast language (score bugs, lower thirds, lineup graphics) reads as "professional" instantly.
- **How we beat it.** We use broadcast grammar *without* licensed marks:
  - korner-shaped score bug with crest and three-letter abbreviation, oversized tabular score digits, turquoise clock block;
  - lower-third goal card with portrait;
  - lineup bands on pre-match.
  - Competition identities are procedural and fictional.

## EA FC Career / Ultimate Team
- **Strength.** High production value: motion and photography.
- **Weaknesses** *(reviews)*: career menus "cumbersome", "laggy", "an eyesore", with too many stacked windows. UT is loud: neon gradients and card rarity bling.
- **Lesson.** Polish is not the same as clarity. Heavy motion and layered windows slow managers down.
- **How we beat it.**
  - Motion only answers actions: sheet open, Devam advance, goal card. Short eases (120–240 ms), all respecting reduced-motion.
  - There is one sheet level (a side sheet on desktop, full-screen on phone), never stacked modals.
  - No gradients as decoration; surfaces are flat ink steps.

## Motorsport Manager
- **Strengths** *(reviews)*: "clean and fluid" menus; the look and style were called its "best asset"; F1 Manager borrowed the language. Strong use of a single accent, bold condensed numerals and diagonal motifs.
- **Weakness.** Cramped on phones; small text in the mobile port.
- **Lesson.** One accent plus confident numerals gives identity. Make the phone layout a real layout, not a scaled desktop.
- **How we beat it.**
  1. A single accent (çini turquoise) with variable-width numerals.
  2. Our motif is the football **corner arc** (a quarter-round cut), not a diagonal, so we don't borrow motorsport's language.
  3. Three designed layouts per screen: desktop rail, phone portrait with bottom nav and a central Devam, and phone landscape with a compact rail.

## Out of the Park Baseball
- **Strengths.** Very dense "spreadsheet collator" with deep customisation; skins are loved. OOTP 19's modernisation was praised.
- **Weakness.** Newer UI criticised as a "mobile app" look.
- **Lesson.** Hardcore users accept density but reject a toy-like simplification.
- **How we beat it.**
  - Tables stay dense (36 px rows, 44 px on touch) with semi-condensed numerals.
  - Search has real filters: attribute minimums, ranges, saved searches.
  - Phone shows a curated subset with a path to the full table, never a dumbed-down version.

## Broadcast graphics (TV football)
- **Trends.** Crest + abbreviation score bugs; bigger score digits (CBS praised). Typography-only bugs criticised (Fox). The rule is "let the image breathe, show info only when useful".
- **How we use it.**
  - The live match HUD keeps the pitch dominant. HUD elements are glass panels at the corners: score bug, flow chart, assistant prompt.
  - Lower thirds appear for events only.
  - The control bar is a single strip.
  - The side panel collapses on phone landscape.

## Matchday programmes and club history books
- **Strength.** Warmth: serif body text, photography, ruled columns, drop caps, records tables.
- **Lesson.** A manager game is also a story. Reading moments deserve a reading typeface.
- **How we use it.** Source Serif 4 is used *only* for long reading: news, inbox bodies, history book, dialogue, assistant notes. The history book is a two-page spread with a drop cap, season timeline, trophy cabinet and legends.

---

## Summary: where Menajer 26 stands apart
1. **Identity.** Çini turquoise on cool night ink, with the korner cut as signature shape. Nobody in the genre uses either.
2. **Hierarchy through type width,** not through colour or boxes.
3. **Club-neutral chrome** with colour-blind-safe data colours (validated under deuteranopia, protanopia and tritanopia).
4. **Broadcast grammar without licences**: procedural crests, fictional competitions.
5. **Three real layouts per screen,** dark and light.
6. **Serif reading layer** for news, history and dialogue: the warmth FM and FC lack.

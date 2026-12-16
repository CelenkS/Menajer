# Futbol Menajer 26 brand: "Başlama noktası"

The short name is **Menajer 26**. Do not use "FM26".

## The mark
- The mark is a pitch-green tile (`#12352A`). It holds the centre circle and halfway line in chalk, framed by two pitch-corner brackets (top-left and bottom-right). The kick-off spot is the only accent, in çini turquoise.
- The idea is the moment a match starts: every season, every match, every decision begins at the spot.
- All lettering is outlined to paths, so the SVGs need no font. Wordmark: Sofia Sans Extra Condensed 800. Tagline: Sofia Sans Condensed 600.

## Files
| File | Use |
|---|---|
| `mark.svg` | Default mark: rounded green tile, chalk lines, turquoise spot. Sidebar, top bar, boot screen. |
| `mark-light.svg` | Mark for light surfaces (pale tile, green lines) |
| `mark-mono-light.svg` / `mark-mono-dark.svg` | One-colour mark, no tile, for dark / light backgrounds |
| `favicon.svg` | Heavier strokes, no corner brackets, for 16–24 px |
| `mark-fullbleed.svg` | Maskable art: full-bleed tile, symbol at 0.7 inside the safe zone |
| `apple-touch.svg` | Square full-bleed tile for iOS (the system rounds it) |
| `wordmark-dark.svg` / `wordmark-light.svg` | "Menajer 26" type only |
| `logo-dark.svg` / `logo-light.svg` | Mark + "Menajer 26" + "Futbol Menajer 26" tagline |
| `logo-mono-dark.svg` / `logo-mono-light.svg` | One-colour lockup (outlined tile) |
| `favicon-16/32/48.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-192/512.png`, `apple-touch-icon.png` (180) | PWA / manifest raster icons |

The file names are unchanged from round 2, so `index.html`, `manifest.json`, `app.js`, `start.js` and `sw.js` pick the new art up without edits. `mark-cini.svg` was removed; nothing referenced it.

## Colours
| Name | Hex | Role |
|---|---|---|
| Gece | `#0E1416` | Dark background |
| Saha | `#12352A` | Logo tile only |
| Çini | `#38D3B7` | Single accent, the kick-off spot; text-safe `#62E2CB` (dark), `#06766A` (light) |
| Tebeşir | `#E9F0EE` | Lines, text on dark |
| Mercan | `#FF7D5E` | Negative only |
| Kart sarısı | `#F4C744` | Warning only |

## Rules
- Below 24 px, use `favicon.svg`. Show the lockup at least 120 px wide.
- Leave clear space around the mark of a quarter of the tile.
- The spot is always çini (or the mono colour). Never recolour the mark in club colours.
- Do not stretch or rotate the mark. The brackets always sit top-left and bottom-right.
- Do not use real club crests or licensed competition marks anywhere.

## Fonts (SIL Open Font License 1.1)
The UI fonts live in `assets/fonts/` (round 3):
- **Sofia Sans** superfamily by Lettersoup (Botio Nikoltchev, Ani Petrova): licence in `assets/fonts/OFL-SofiaSans.txt`.
- **Newsreader** by Production Type: licence in `assets/fonts/OFL-Newsreader.txt`.

`assets/brand/fonts/` (Archivo, Source Serif 4) belongs to the round-2 type. Remove it once no file references it (index.html preload, sw.js, credits.js; see `requests/t5.md`).

Earlier brand files are archived by the visual director outside the repo.

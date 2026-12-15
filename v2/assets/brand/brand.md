# Futbol Menajer 26 brand: "Korner"

The short name is **Menajer 26**. Do not use "FM26".

## The mark
- The mark is a square tile with its top-left corner cut as a quarter circle (the "korner"). Inside it are a wide chalk **M** and a turquoise quarter arc: the pitch-corner arc.
- The same cut corner is used across the UI (`--korner` in `src/ui/ds/tokens.css`) on the primary button, Devam, hero plates and avatars. Logo and interface share one shape.
- The M is drawn in Archivo 840 weight at 118% width, outlined to paths, so the SVGs need no font.

## Files
| File | Use |
|---|---|
| `mark.svg` | Default mark: night tile, chalk M, çini arc |
| `mark-light.svg` | Mark for light surfaces (paper tile) |
| `mark-cini.svg` | Ink mark for a turquoise surface |
| `mark-mono-light.svg` / `mark-mono-dark.svg` | One-colour mark for dark / light backgrounds |
| `favicon.svg` | Heavier arc and M, for 16–24 px |
| `mark-fullbleed.svg`, `apple-touch.svg` | Art inside the maskable safe zone (scale 0.62) |
| `wordmark-dark.svg` / `wordmark-light.svg` | "FUTBOL / MENAJER 26" type only |
| `logo-dark.svg` / `logo-light.svg` | Mark + wordmark lockup |
| `favicon-16/32/48.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-192/512.png`, `apple-touch-icon.png` (180) | PWA / manifest raster icons |

The manifest should use `theme_color` and `background_color` `#0E1416`. Maskable icons carry `"purpose": "maskable"`.

## Colours
| Name | Hex | Role |
|---|---|---|
| Gece | `#0E1416` | Dark background, logo tile |
| Çini | `#38D3B7` | Single accent; text-safe variant `#62E2CB` (dark), `#06766A` (light) |
| Tebeşir | `#E9F0EE` | Text on dark |
| Kağıt | `#E8EEEC` | Light theme background |
| Mercan | `#FF7D5E` | Negative only |
| Kart sarısı | `#F4C744` | Warning only |

Çini against Mercan passes the deuteranopia, protanopia and tritanopia simulations.

## Rules
- Below 24 px, use `favicon.svg`. Show the wordmark at least 96 px wide.
- Leave clear space around the mark of a quarter of the tile.
- The arc is always çini (or the mono colour). Never recolour the mark in club colours; club colour belongs to crests, kits and the user's own row.
- Do not stretch or rotate the mark. The cut corner is always top-left.
- Do not use real club crests or licensed competition marks anywhere.

## Fonts (SIL Open Font License 1.1)
- **Archivo** by Omnibus-Type: `fonts/archivo-*.woff2`, licence in `fonts/OFL-Archivo.txt`.
- **Source Serif 4** by Adobe (Frank Grießhammer): `fonts/source-serif-4-*.woff2`, licence in `fonts/OFL-SourceSerif4.txt`. Used for long reading only (news, history book, dialogue).

The previous "Koşu çizgisi" files are archived by the visual director outside the repo. See `studio/visual/brand-preview.png` for the comparison.

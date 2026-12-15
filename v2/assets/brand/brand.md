# Futbol Menajer 26: brand sheet

Name: **Futbol Menajer 26**. Short form: **Menajer 26**. Never "FM26" (collides with another game's name).

## Mark: "Koşu çizgisi"
An M drawn in one stroke like a run on a tactics board, ending in a ball. The plan is yours, the finish happens on the pitch.
- `mark.svg`: Saha tile, Tebeşir stroke, Nar ball. Default everywhere.
- `mark-mono-dark.svg` / `mark-mono-light.svg`: one colour, no tile. Print, watermark, notification badge.
- `favicon.svg`: heavier stroke for 16–32 px.
- `mark-fullbleed.svg`, `apple-touch.svg`: square, no transparency, art inside the safe zone (maskable icons, iOS).
- Minimum size 16 px (favicon), 24 px elsewhere. Clear space around the mark: 1/4 of its width.

## Lockup
`logo-dark.svg` (for dark backgrounds), `logo-light.svg` (for light backgrounds), `wordmark-*.svg` without the mark.
"FUTBOL" small and tracked over "MENAJER", followed by "26" in Nar at regular weight. Text is outlined: no font needed.
Do not: recolour the M stroke, put the mark on a club colour, add a shield or star around it, stretch or skew it, set "26" in the same weight as "MENAJER".

## Colours
| Name | Hex | Role |
|---|---|---|
| Saha | `#0E3B2C` | brand tile, primary button in light theme |
| Gece | `#0A1411` | dark background, ink in light theme |
| Tebeşir | `#F3F4EE` | ink in dark theme, primary button in dark theme |
| Nar | `#F0463C` | the ball: brand moment, live/now marker, unread dot. Nothing else. |
| Çim | `#47C987` | positive values, our side |
| Kireç | `#ECEFE9` | light background |

## Type
**Archivo** (SIL OFL 1.1, Omnibus-Type), one variable family, widths 62–125 %, weights 100–900. Files in `fonts/`, licence in `fonts/OFL-Archivo.txt`.
- Display: width 125 %, weight 700–800 (page titles, scores, big numbers).
- UI: width 100 %, weight 500–650.
- Dense tables and attribute labels: width 75–85 %.
- Numbers always `font-variant-numeric: tabular-nums`.

## Files
icon-192.png, icon-512.png (any), icon-maskable-192.png, icon-maskable-512.png (maskable), apple-touch-icon.png (180), favicon-16.png, favicon-32.png, favicon.svg.

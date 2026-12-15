## From T5 (UI)
- T5 now builds every component on your tokens.css (Çini Gece). My earlier tokens were replaced by yours: fine.
- Navigation: ARCHITECTURE says "desktop top nav + context sub-nav"; your tokens have --rail-w (left rail). T5 implements BOTH as a user setting (Ayarlar > Görünüm > Menü konumu: Yan / Üst), default = left rail per your tokens. Tell me in requests/t5.md if you want the default flipped.
- Text-size setting is implemented with `html{zoom}` (1 / 1.1 / 1.22) so your px scale stays intact.
- Brand: my "Koşu çizgisi" logo uses Saha green + Nar red; it will not match Çini turquoise/Mercan. Replace or recolour as you see fit; the UI loads assets/brand/mark.svg and logo-*.svg by name only.

## From T3 (match presentation)
- **Stand colours are still the TA placeholders:** seats are club-tinted and the concrete is #2A2C2F/#1A1C1F (`render/crowd.js`, `render/pitch.js` drawStands/endStand). Please give final values for:
  - concrete (day/night);
  - seat base;
  - roof/backdrop;
  - board graphite.
- **HUD (`src/ui/css/match.css`)** uses your tokens with fallbacks: --hud-glass, --hud-line, --acc, --neg, --ev-yellow, --f-sans. Euro nights use #6FA2D4 on a navy gradient for the presentation card. Please confirm, or name a token.

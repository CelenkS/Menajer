# Futbol Menajer 26 (v2): visual QA findings

Story type: UI. Evidence: retained screenshots under `production/qa/evidence/` once T5 copies them (they are in the scratchpad for now). Gate: BLOCKING.
Date: 2026-12-16, build: working tree at /home/user/menajer/v2 around 03:10 UTC (`shell.css` modified 02:32, `screens.css` modified 03:08). T5 was editing during the run, so re-check against the current tree.

How the results were produced:
- Script: `/tmp/claude-0/s/646580330050/scratchpad/qa/visual-check.mjs`. It starts the smoke-test career (seed 11), then checks every route × viewport × theme, plus the sheets (familiarity, role picker, player hover card, compare, menu) and the match-day flow (pre-match, press, dressing room, live match, result).
- Output folders:
  - `run-raw/`: the source as it is, all 7 viewports and both themes. This run was still going when this report was written.
  - `run-patched/`: phone portrait only (390 and 360), with the P0-1 shell fix injected through `--inject-css`, so the bugs that P0-1 hides can be seen.
  - `trial/`: a first pass at phone 390 on the unpatched source.
- Screenshots: `<run>/shots/<route>__<viewport>__<theme>[__sN].png`. The `sN` frames are scrolled positions of `.sh-main`. Crops are in `crops/`, and side-by-side montages in `mont/`.
- Coverage so far:
  - Reviewed by eye: every phone 390 dark screenshot of the main screens, a sample of the tablet 768 and desktop 1440 screenshots, and the live match at phone 390.
  - Not yet reviewed by eye: landscape screenshots, the light theme, and the contrast and font numbers in `findings.json`. These were still being generated. Read `run-raw/summary.txt` when the run finishes.

Severity: P0 broken or unusable, P1 clearly visible, P2 polish.

---

## P0

### P0-1. Phone portrait: the whole app is squeezed into a 72 px column (every screen, rail navigation)
- **Durum (2026-12-20): ÇÖZÜLDÜ.** 390×844'te `.sh-main` 390 px genişliğinde, yatay taşma yok (yeniden ölçüldü). Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-d/before/*__p390.png`, `/tmp/claude-0/s/646580330050/scratchpad/mj-d/sonra/*__p390.png`.
- **Where:** every route, at phone 390×844 and 360×740, in both themes, with the default navigation setting "Sol menü".
- **What:** `.sh-main` is 72 px wide, and the content is clipped to a strip at the left edge (titles show as "Ta…"). The page cannot be used.
- **Evidence:**
  - `trial/shots/taktik_hucum__phone390__dark.png`
  - `run-raw/shots/*__phone390__*.png`
- **Measured:** the computed `.sh` has `grid-template-columns: 72px 318px` with `grid-template-areas: "top" "main" "bot"`, so `main` lands in the 72 px track.
- **Root cause:** `src/ui/css/shell.css`:
  - Line 265, inside `@media (max-width:1240px)`, sets `.sh{grid-template-columns:var(--rail-w-compact) minmax(0,1fr)}`.
  - It comes later in the file than the phone rule at line 94, which set `grid-template-columns:minmax(0,1fr)`, so it wins.
  - The round-3 phone rule at line 274 resets the rows and areas but not the columns.
- **Candidate fix (used for `run-patched`):** add `grid-template-columns:minmax(0,1fr)` to the rule at line 274. With it, phone layout works again.
- **Note:** "Üst çubuk" (`data-nav=top`) is not affected, because line 67 has higher specificity.

### P0-2. Tactics, "Diziliş ve roller": the role picker and side panel are off-screen on phone; the bench is broken
- **Durum (2026-12-20): ÇÖZÜLDÜ.** Yedekler telefonda tek sütunda, isim + mevki + Çıkar okunuyor; rol seçici artık bir mevkiye dokununca ekrana kaydırılıyor (tek sütun düzeninde `.fmt-ts__r` görünür alana gelir, `src/ui/screens/tactics.js` pick). Uzun rol adları ("Stoperler arasına inen ön libero") telefonda iki satıra iniyor, yıldızlarla çakışmıyor (`screens.css` `.rk-row__n b`). Saha tahtası büyütüldü, rozet etiketleri komşuya göre sığdırılıyor (`fitBoard`). Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-d/sonra/taktik_rolepicker__p390.png`, `/tmp/claude-0/s/646580330050/scratchpad/mj-d/sonra/taktik_yedek__p390.png`, `/tmp/claude-0/s/646580330050/scratchpad/mj-d/taktik-once-*.png` / `/tmp/claude-0/s/646580330050/scratchpad/mj-d/taktik-sonra-*.png`.
- **Where:** `#/taktik` and the role picker opened by tapping a pitch disc. Phone 390 and 360 (with the P0-1 fix), tablet 768 and landscape. Desktop is affected too, see P1-1.
- **What:**
  - The right column (`.tc-mid`: tabs "Oyuncu ve rol / Her mevkinin en iyisi" and the player panel with the Rol select, the Görev segment and the candidate list) starts at x≈345 and extends past the right edge of the screen. After tapping a player, the role picker cannot be seen or reached.
  - The "Yedekler" panel is about 150 px wide. Bench rows lose the names entirely, and the rating chips overlap the faces.
- **Evidence:**
  - `run-patched/shots/taktik__phone390__dark.png` and `__s1.png`
  - `mont/sheet_rolepicker__phone390__dark.png`
  - `crops/taktik-bench-phone390.png`
- **Root cause:** `src/ui/css/screens.css:1025`:
  - The rule `@media (max-width:1600px){ .tc{grid-template-columns:minmax(300px,380px) minmax(0,1fr)} .tc-side{grid-column:1/-1;grid-template-columns:minmax(0,1fr) minmax(0,1fr)} }` is the last rule in the file.
  - It overrides the single-column rule at line 370 (`@media (max-width:1100px){ .tc{grid-template-columns:minmax(0,1fr)} … }`) at every width below 1600, including phones.
  - The landscape rule at line 1017 is overridden in the same way.
- **Likely the bug the user reported:** the user saw tactics columns cut off on their phone. I did not reproduce the cut on the "Top bizdeyken" tab itself at 390 (see the note under P2). The cut is on the default "Diziliş ve roller" tab.

### P0-3. Tactics, "Rakip": the opposition-instruction selects overlap and run off the panel on phone
- **Durum (2026-12-20): ÇÖZÜLDÜ** (başka bir değişiklikle; yeniden doğrulandı). Satır telefonda tek sütun, dört seçim kutusu 2×2 ve değerleri okunuyor. Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-d/before/taktik_rakip__p390__s*.png`, `/tmp/claude-0/s/646580330050/scratchpad/mj-d/sonra/taktik_rakip__p390.png`.
- **Where:** `#/taktik/rakip`, the "Rakibe özel talimatlar" section, at phone 390 and 360.
- **What:**
  - Each row keeps a 200–260 px player column. The four selects (Markaj, Baskı, Müdahale, Ayak) are squeezed into about 70 px with two columns.
  - The labels print over each other ("MarBaşkı", "MüdAyak…").
  - The selects are about 35 px wide and show no value.
  - They extend past the panel edge.
- **Evidence:**
  - `crops/rakip-oi-phone390.png`
  - `mont/taktik_rakip__phone390__dark.png`
- **Root cause:** `src/ui/css/screens.css:995`. `.tc-oi__r{grid-template-columns:minmax(200px,260px) minmax(0,1fr)}` has no phone override. Line 1015 only reduces `.tc-oi__c` to 2 columns. At 760 px and below the row needs a single column.
- **Tablet 768:** fine.

---

## P1

### P1-1. Tactics bench ("Yedekler") is cramped on tablet and desktop, and its sibling column is empty
- **Durum (2026-12-20): ÇÖZÜLDÜ.** Takım yapısı sol sütunu genişledi (`fm-tactics.css` `.fmt-ts` 5fr/6fr, en az 440 px); yedek satırları masaüstünde ve 768'de tam isimle görünüyor. Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-d/sonra/taktik_yedek__d1440.png`.
- **Where:** `#/taktik`, tablet 768 and desktop 1440/1280 (same rule as P0-2).
- **What:**
  - At 768 the bench names are cut to 4–5 letters ("Lado", "Hann", "Said I") and the position chips are cut off.
  - At 1440 the bench takes the left half under the pitch and the right half is empty dead space.
  - The right "Oyuncu ve rol" panel holds a single line of text, and there is a large empty area to its right.
- **Evidence:**
  - `mont/taktik__tab768.png`
  - `run-raw/shots/taktik__desk1440__dark__s1.png`
- **Root cause:** `screens.css:1025` (`.tc-side` two columns) and `screens.css:306` (the bench `ul` has two more columns inside that).

### P1-2. Tactics pitch: the goalkeeper disc overlaps the centre-backs' name labels
- **Durum (2026-12-20): ÇÖZÜLDÜ.** Saha rozetleri artık yüz + forma numarası; `fitBoard` (tactics.js) yan komşuya göre genişlik verir, altındaki komşu yakınsa öbür faz etiketini ve yıldızları gizler, rozetleri saha içinde ve koridor şeridinin altında tutar. 4-2-3-1 / 4-4-2 / 4-3-3, 1440 ve 390'da ölçülen etiket çakışması 0, kesik etiket 0. Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-d/taktik-sonra-*-board.png`.
- **Where:** `#/taktik`, all viewports (seen at 1440, 768 and 390).
- **What:** the GK disc (number 12, "Didi") sits so high that its number badge and ring cover the "Janssens" and "Eze" labels and the "Stoper" captions.
- **Evidence:**
  - `run-raw/shots/taktik__desk1440__dark.png` (bottom of the pitch)
  - `mont/taktik__tab768.png`
- **Likely source:** the GK slot y position in the slot definitions (`slotDefs()` in `src/ui/screens/tactics.js`, or tactics-meta) and the `.tc-disc` size.

### P1-3. Position abbreviations are in English on the opposition screen
- **Durum (2026-12-20): ÇÖZÜLDÜ** (rakip satırları Türkçe mevki çipi gösteriyor; yeniden doğrulandı).
- **Where:** `#/taktik/rakip`, the "Rakibe özel talimatlar" rows, all viewports.
- **What:**
  - The rows show "DC", "DL", "DR", "GK", "ST", "MC", "AML" and "AMR".
  - The same players a few rows higher ("Dikkat edilecek oyuncular") use the Turkish chips "STP", "SLB" and "KL".
- **Evidence:** `mont/taktik_rakip__tab768.png` and `mont/taktik_rakip__phone390__dark.png`.
- **Source:** the `.tc-oi__p small` text in the opposition-instruction rows in `src/ui/screens/tactics.js`. It prints the raw position code instead of using `posChip` or the Turkish label.

### P1-4. Home: the match-hero action buttons are clipped at the card edge on phone
- **Durum (2026-12-20, cila turu): ÇÖZÜLDÜ** (merkez yeniden düzenlenmiş; "Sonraki rakip" kartında Rakip raporu + Taktik tek satırda, kart içinde). Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/once/sanal_merkez__p__s4.png`.
- **Where:** `#/merkez`, phone 390 (and 360).
- **What:** the third button, "Analiz", runs into and past the card's right edge (Rakip raporu / Taktik / Analiz in one row).
- **Evidence:** `crops/merkez-hero-buttons-phone390.png` and `run-patched/shots/merkez__phone390__dark.png`.
- **Fix needed:** the buttons should wrap or scroll.

### P1-5. Home, "Bu hafta": training session names are truncated to nothing on phone
- **Durum (2026-12-20, cila turu): ÇÖZÜLDÜ** (haftalık panel artık renk bloklu mini takvim + lejant; kesik seans adı yok). Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/once/sanal_merkez__p__s4.png`.
- **Where:** `#/merkez`, the week panel, phone 390.
- **What:**
  - Cells read "Hüc…", "Savu…", "Fizik…", "Dura…", "Maç …", "Dinl…" and "Topa…".
  - Each cell also repeats a tiny "Sabah" / "Öğleden sonra" label that duplicates the column header.
  - The "Ek seans" cells take a third of the width while empty.
- **Evidence:** `crops/merkez-week-phone390.png`.

### P1-6. Player profile: the "Değer" figure overflows the card on phone
- **Durum (2026-12-20): ÇÖZÜLDÜ** (profil özeti yeniden düzenlenmiş, "Değer" kartın içinde; yeniden doğrulandı). Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-d/before/oyuncu__p390.png`.
- **Where:** `#/oyuncu/70`, phone 390.
- **What:** "€182M" extends about 10 px past the right edge of the summary card. The "Güç" label is also vertically centred while the other three labels are top-aligned.
- **Evidence:** `crops/oyuncu-value-phone390.png`.

### P1-7. Transfer search: the striped ability-range chips are unreadable
- **Durum (2026-12-20, cila turu): ÇÖZÜLDÜ.** Aralık kutuları düz zemin + kesik çizgili çerçeve (`ds.css` `.k-ovr.k-ovr--r`); arama listesi artık yıldız gösteriyor, kulüp profilindeki "81–88" kutuları okunuyor. Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/once/sanal_kulupler_1__d.png`, `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/once/sanal_transfer_arama__d.png`.
- **Where:** `#/transfer/arama`, all phone sizes. Also check desktop.
- **What:** the hatched (uncertain) range chips ("72–80") put dark text on a teal/black stripe pattern, and at phone size the numbers cannot be read. The solid chip ("73–86") is readable.
- **Evidence:** `mont/transfer_arama__phone390__dark.png`.
- **Note:** the contrast checker skips backgrounds that use background-image, so it does not catch this.

### P1-8. Squad list: position groups repeat ("Orta saha", "Hücum", "Orta saha", "Hücum")
- **Durum (2026-12-20): ÇÖZÜLDÜ** (kadro listesi Kaleciler / Savunma / Orta saha / Hücum, her grup bir kez; yeniden doğrulandı). Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-d/before/kadro__p390__s*.png`.
- **Where:** `#/kadro`, phone 390. Probably every viewport, since it comes from the data.
- **What:** the group headings go "Savunma 12", "Orta saha 6", "Hücum 3", "Orta saha 2", "Hücum 6". The groups are split and out of order.
- **Evidence:** `mont/kadro__phone390__dark.png`, frames 3 and 4.
- **Likely source:** the grouping and sort in `src/ui/screens/squad.js`.

### P1-9. Wide tables on phone hide their key columns with no scroll cue
- **Durum (2026-12-20, cila turu): ÇÖZÜLDÜ.** Geniş tablolarda sağ kenarda solma + ok ipucu var (`ds.css` `.k-tblw[data-more]`); altyapı ve transfer aramada görünüyor. Sütun seçici ikonu artık başlığın üstüne binmiyor ve ok başlık satırının altına indi (U-4). Kanıt: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/sonra/sanal_altyapi__p.png`, `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/sonra/sanal_transfer_arama__p.png`.
- **Where:**
  - `#/antrenman/bireysel`: the focus and intensity controls are entirely off-screen; "Kond" and "%100" are cut.
  - `#/altyapi`: "Potansiyel" is cut.
  - `#/transfer/arama`: "Yıl" is cut.
- **Viewport:** phone 390 and 360.
- **What:**
  - The tables scroll sideways inside the panel, but nothing shows that they can.
  - The cut is in the middle of a word.
  - On "Bireysel" the columns the user came to edit are the hidden ones.
- **Evidence:**
  - `mont/antrenman_bireysel__phone390__dark.png`
  - `mont/altyapi__phone390__dark.png`
  - `mont/transfer_arama__phone390__dark.png`

### P1-10. Canvas pitch labels use an undeclared font (Archivo), so they render in the system font
- **Durum (2026-12-20): ÇÖZÜLDÜ** (`palette.js`, `pitch.js`, `index.html` ve `credits.js` içinde Archivo kalmadı; yeniden doğrulandı).
- **Where:** the live match pitch, and every canvas that uses `labelFont` or `boardFont`.
- **What:**
  - `src/render/palette.js:60` sets `FONT = '"Archivo",system-ui,sans-serif'`.
  - Line 70 is `boardFont`; `src/render/pitch.js:36` is `labelFont`.
  - `tokens.css` no longer declares an `@font-face` for Archivo, so these labels fall back to system-ui (DejaVu or Roboto).
  - `fontsReady()` (`palette.js:64`) waits for "Archivo", which never loads.
- **Related:**
  - `index.html:12` still preloads `assets/brand/fonts/archivo-latin-wdth-normal.woff2`. That is a wasted request and triggers Chrome's "preloaded but not used" warning.
  - `src/ui/screens/credits.js:36-37` still credits Archivo.
- **Required fix:** move these labels to Sofia Sans Condensed.

### P1-11. Phone landscape: the rail's last nav items (Kulüp, Kariyer) are hidden under the Ayarlar button
- **Durum (2026-12-20): ÇÖZÜLDÜ** (844×390'da sekiz bölümün hepsi Ayarlar düğmesinin üstünde bitiyor: son öğe 313–347, alt bölüm 347'de; yeniden ölçüldü).
- **Where:** every route, landscape 844×390, dark theme (932×430 not yet checked).
- **What:**
  - The 64 px rail shows only 6 of the 8 sections.
  - The `a.sh-nav__i` items overlap the `.sh-rail__f a.k-ibtn` "Ayarlar" button by 38×16 and 38×21 px.
  - As a result, Kulüp and Kariyer cannot be reached from the rail.
- **Evidence:** `run-land/shots/taktik__land844__dark.png`, and the `overlap` entries in `run-land/findings.json`.
- **Source:** `src/ui/css/shell.css`, the landscape block at line 281 and after. `.sh-nav` needs `overflow:auto` with `min-height:0` to work in the 48 px-row grid, or smaller items.

---

## P2

- **P2-1. Live match number format:** `#/mac/:id/canli` shows the xG as "0.00", with a decimal point, on phone. Turkish formatting is "0,00". Screenshot: `trial/shots/mac_canli__phone390__dark.png`.
- **P2-2. "Top bizdeyken" row layout is inconsistent:** on `#/taktik/hucum` at phone 390, the "Tempo" and "Orta tipi" rows put the "Varsayılan" pill in the middle and the hint on the right. Other rows put the pill on the right and the hint below. No overflow was found on this tab at 390 once P0-1 is fixed, but check 360 and landscape in `run-patched` / `run-raw`. Screenshot: `run-patched/shots/taktik_hucum__phone390__dark.png`.
- **P2-3. Tab strips cut a label mid-word with no fade:**
  - Tactics tabs on phone and tablet: "Oyuncu ta", "A".
  - Breadcrumb on tablet: "Taktik › R…", even though there is room.
  - Screenshots: `mont/taktik_rakip__tab768.png` and the phone tactics shots.
- **P2-4. "Teknik ekip" masthead layout:** at phone the title wraps below the crest, while other screens put the crest and title side by side. Screenshot: `mont/ekip__phone390__dark.png`.
- **P2-5. League table legend:** "Avrupa" appears twice with different colours (green and purple). Screenshot: `mont/maclar_lig__phone390__dark.png`.
- **P2-6. Settings on phone:** the "Klavye kısayolları" section is shown on touch devices, where it is irrelevant. Screenshot: `mont/ayarlar__phone390__dark.png`.
- **P2-7. Devam button in the phone bottom bar:** "Devam" is left-aligned italic while "9 Ağu" is centred, so the two lines don't align. Visible on every phone screenshot.
- **P2-8. Familiarity sheet player names:** long names ("Dennis Janssens") run up to the rating chip with no ellipsis at phone 390. Screenshot: `mont/sheet_familiarity__phone390__dark.png`.
- **P2-9. Header date and Devam date disagree:** the header shows "1 Temmuz 2026" while Devam says "9 Ağu". This is correct (the next match date), but the two dates side by side read as inconsistent. Low priority.

---

## Automated-check observations (raw run, desktop and tablet complete)

- **Desktop 1440/1280 and tablet 768, both themes:**
  - No page or `.sh-main` horizontal overflow.
  - No broken images, font load errors, raw values (undefined, NaN or [object Object]) or crashed screens.
  - Only one hard finding: on the familiarity sheet at tablet 768, the sheet body scrolls horizontally.
- **Driver timeout after the familiarity sheet:** opening the role picker right after it stalled until a 3-minute timeout. The script now uses 5 s timeouts. Probably harmless, but check whether closing the familiarity sheet with Escape leaves an overlay that intercepts taps.
- **Common soft findings on phone (in `findings.json` once the runs finish):**
  - Bottom-bar labels and the bell badge are under 11 px.
  - The masthead tabs and the top-bar brand link are tap targets under 32 px.
  - Contrast results are pending.

- **English-word check in the script:** the first runs reported false positives, because "Transfer", "Role göre" and "Tempo" are Turkish too. The list in `visual-check.mjs` has been fixed. The one real hit so far is the preset name "Gegenpress" on `#/taktik/kayitli` (P2, if a Turkish name is wanted).
- **Landscape quick run (`run-land/`, 844×390, tactics plus home):**
  - No main-area overflow.
  - The "Top bizdeyken" segment buttons are tap targets under 32 px.
  - Labels on the shape pitch (`.tc-shape__d`) are under 11 px.

## Not yet covered
- Landscape 844×390 and 932×430 screenshots. They were being generated by `run-raw` and have not been reviewed by eye.
- The light theme, reviewed by eye.
- Contrast and font-family numbers.
- Press, dressing-room and result screens beyond the phone 390 trial.

---

## Cila turu (2026-12-20)

Yöntem: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/cap.cjs` iki kariyer başlatır (sanal ve gerçek dünya, seed 11) ve `screens/index.js`'teki her rotayı (47 rota: kulüp profili, oyuncu, maç önü ve sezon sayfası dahil) 1440×900, 1280×720 ve 390×844'te çeker; telefonda kaydırılmış kareler de alınır. Önce: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/once/`, sonra: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/sonra/`, karşılaştırmalar: `/tmp/claude-0/s/646580330050/scratchpad/mj-ui/karsilastirma/`. Her rotada konsol hatası 0, ekranda `undefined/NaN/null` 0, sayfa yatay taşması 0. Ek denetimler: İngilizce kelime / ondalık nokta taraması (`scan.cjs`) ve Tab ile klavye odağı denetimi (`focus.cjs`).

Düzeltilenler (kurallar `ds.css`, `shell.css`, `screens.css` sonundaki "UI polish round" bloklarında, U-numaralarıyla):
- **U-1** Sol menü kulüp kartı adı "Skelmout…" diye kesiliyordu: iki satıra kadar tam ad (`shell.css`).
- **U-2** Başlık bandı başlıkları "Avrupa Şampiyon…", "Yapımcılar ve lisan…", 1280'de "Skelmouth …" diye kesiliyordu: en fazla iki satır, boyut kademeli küçülür; turnuva logolu başlıklarda kırpma metin span'ında (`shell.css`).
- **U-3** Panel alt başlıkları telefonda 4-5 satırlık dar sütuna sıkışıyordu: dar kalınca başlığın altına iner (`ds.css` `.k-pn__h`).
- **U-4** Sütun seçici ikonu kayan tabloda son sütun başlığının ("Dep", "Tavsiye", "Kulüp") üstüne basılıyordu; ikonun zemini var, kaydırma oku başlık satırının altına indi (`ds.css`).
- **U-5** Klavye odağı: `.k-btn--ghost`, seçiciler, diziliş düğmeleri, antrenman hücreleri, arama düğmesi gibi kendi `box-shadow`'unu kullanan bileşenlerde odak halkası kayboluyordu. Tek bir `outline` halkası eklendi (aynı 2 px boşluk / 2 px kalınlık); kayan şeritlerde içe çizilir; tablo satırında seçili satır çubuğu. `focus.cjs` ile 10 ekranda Tab: halkasız odak 0 (satırlar tasarım gereği zemin + çubuk).
- **U-6** Segment düğmelerine hover zemini.
- **U-7** Ekranın tek içeriği olan boş durumlar (Milli takımlar, Sezon değerlendirmesi) çıplak metin olarak duruyordu: panel yüzeyi aldı.
- **U-8** Bireysel gelişimde masaüstünde her ismin yanında ikinci bir mevki çipi vardı (`.k-cellname small` telefona özel çipi gösteriyordu).
- **U-9** Takım dinamikleri / kadro: moral ölçeri 70 px sütundan taşıp "İyi" yazısının altına giriyordu.
- **U-10** Oyuncu profili: 1280'de isim sütunu 28 px'e düşüp mevki çipleri "Güç" etiketinin üstüne biniyordu, 1440'ta isim iki satıra kırılıyordu. 761–1640 px arası KPI şeridi ismin altına iner.
- **U-11** Taktik üst şeridinde telefonda "4-2-3-1" iki satıra kırılıyordu ("4-2-/3-1"): kırılmaz, telefonda kısa etiket ("Bizde/Rakipte").
- **U-12** Kulüp > Yönetim: vizyon 150 px'lik bir bilgi sütununa sıkışıp 7 satır oluyordu: panel genişliğinde liste (`club.js`).
- **U-13** Telefonda kadro kartlarında isimler "Joaquín Zapa…" diye kesiliyordu: iki satıra kadar tam ad.
- **U-14** Avrupa > Eleme turları: 1440'ta Final kutusu panel kenarında kesiliyordu: sütunlar paneli paylaşır (en az 180 px).
- Tarih kitabı girişindeki büyük ilk harf kuruluş yılının "1"ini alıyordu ("1 925 yılında") ve "Station Road'nda" gibi yanlış ek vardı: cümle kulüp adıyla başlar, yabancı adlara ek getirilmez (`season.js`).
- Oyuncu profili ve uyruk filtresi "Uyruk EC/FI" gibi ham kod gösteriyordu: dünya verisindeki Türkçe ülke adı (`player.js` `natName`).
- Milyar düzeyindeki değerler "€1.629M" yazılıyordu (milyon içinde binlik noktası ondalık gibi okunuyordu): "€1,6 milyar" (`football.js` `fmt.money`).
- Yıldız `aria-label`'larında ondalık nokta ("4.5 yıldız"): virgül (`club.js`, `charts.js`).
- Maç önü "Hazır mısın?": on bir kez "… mevkisi boş" tekrarı yerine "11 mevki boş" (`gameday.js`).

Kalanlar / başka ajanların dosyalarında:
- Haber ve mesaj metinlerinde para "€617B" biçiminde (`src/career/util.js` `eur`; arayüz "€617 bin" yazıyor). `tests/career-staff-fans.test.mjs` bu biçimi doğruladığı için değiştirilmedi.
- Gerçek dünya puan durumu başlık bandında kulüp arması filigranı sağdaki KPI'ların ("Gol ortalaması") arkasına düşüyor (arma kodu başka ajanda).
- Gelen kutusu ekranı (`Tümünü okundu say` başlık bandında) ve merkez kapsam dışı bırakıldı; görsel kusur görülmedi.
- Kariyer, Kulüp, Kulüp profili, Oyuncu ve Milli takımlar ekranlarında başlık bandı yalnızca sekme şeridi (başlık yok); kendi kahraman kartları olduğu için tasarım gereği sayıldı.
- Takip listesi boşken tablo başlık satırı boş listenin üstünde duruyor (P2).
- Kariyer > Teknik direktör "Oyun anlayışı –" (betikle açılan kariyerde; sihirbazla açılanda dolu).

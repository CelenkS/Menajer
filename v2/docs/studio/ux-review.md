# UX review (ux-designer agent, code-read only) — condensed

## Critical / high
1. Any signing/loan/release/sale sets `S.lineup=null` (transfer.js L149/201/221, game.js L620-621) → Game.myXI re-picks whole XI. Fix: remove only that id, leave empty "Boş" slot, offer top-3 replacements. Same for S.bench.
2. game.js buildMatch L249 silently swaps banned starters, injured play capped 68%. Fix: red banner in drawPre with inline picker; remove silent swap.
3. ui-match.js skipToEnd sets teams[side].assist=true (auto subs). Fix: confirm sheet, default no.
4. subsSheet bench cards: add faceO OVR, role stars, cond, sharpness, morale; compare panel always visible; queue up to 3 subs.
5. drawXi bench strip: face+OVR+cond, tap → subsSheet preselected.
6. New career: first-week checklist (Kadro, Taktik, Antrenman); Continue routes to unchecked steps (S.onb).
7. MA.prof/club/edit leave match (UI.match=null). Use UI.playerSheet / sheets instead.
8. ui-world.js bidSheet L230-235: 0.1M steps → 0.0 for <50k asks; chip labels ≠ sent values. feeStep(v): <1M 25k; 1–5M 100k; 5–20M 250k; 20–50M 500k; >50M 1M.
9. ui-deal.js L155-156 slider ignores budget: cap, budget tick, "Bütçemin tamamı" chip, red over budget.
10. Transfer search value filter → presets [Bütçeme uyan][≤250k][≤1M][≤5M][≤20M][Hepsi].
11. UI.advance 'next' stops on every mail → only IMPORTANT kinds + match day.
12. Pre-match bench rows: faces/OVR, swappable.
13. drawXi: OVR badge, red cond <60, card pips.
14. finish(): "Hafta özeti" sheet (results, table delta, next fixture, injuries).
15. Game.myBench writes S.bench on view; changeFormation re-picks XI → keep matching slots, explicit "En iyi 11'i uygula".

## IA
Desktop sections: Merkez (Genel, Mesajlar, Haberler, Takvim) · Kadro (Oyuncular, Taktik, Antrenman, Altyapı) · Maç (Sıradaki maç hub any day, Rakip raporu, Fikstür, Son maçlar) · Rekabet · Transfer (Merkez, Öneriler, Arama, Takip, Görüşmeler, Teklifler, Raporlar) · Kulüp (Kulüp, Finans, Teknik ekip, Kariyer). Right rail ≥1400px: next match, mails, budget. Keys: / search, Esc back, Space continue.
Mobile: bottom nav 5 (Merkez, Kadro, Maç, Transfer, Daha). Flow-internal details open as sheets.

## Live match
HUD: score+clock, poss%, xG, subs left, "2 kartlı · 1 yorgun" alert → subs. Controls: primary Play/Pause, speed, Değişiklik, Taktik; overflow for view/zoom/sound/skip. Keys Space,1–4,S,T,Esc. Auto-pause options (goal conceded, red, injury, 60'/75' if cond<60). Commentary filter "Bizim takım"; event timeline on momentum bar. Stats period toggle; player stats sortable. HT: top/bottom 3 ratings + Game.asstAdvice.

## Notes
Duplicate screen registrations: tactics (ui-squad.js:225 & ui-tactics.js:156), inbox (ui.js:525 & ui-deal.js:89), news (ui.js:555 & ui-news.js:139); later wins; dead code drifted.

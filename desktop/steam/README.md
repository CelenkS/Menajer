# Steam hazırlığı

Bu klasör Steam'e çıkış için gerekenleri bir arada tutar.

## Kodda hazır olanlar
- `main.js` Steam'i yalnızca bir App ID varsa açar: bu klasöre `steam_appid.txt` (içinde yalnızca sayı) koy ya da
  `STEAM_APPID` ortam değişkenini ver. Dosya yoksa oyun Steam olmadan aynen çalışır.
- Paket alınırken `steam_appid.txt` oyunun yanına kopyalanır (`package.json` → `extraResources`).
- Başarımlar: `achievements.json`. Oyun `window.mjSteam.achieve(id)` çağırır, `main.js` bunu Steam'e iletir
  (steamworks.js, MIT). Steam katmanı (Shift+Tab) açık.
- Windows paketi: `npm run dist:win` → `dist/Futbol Menajer 26-<sürüm>-win-x64.zip`.

## Senin yapman gerekenler
1. Steamworks hesabı aç, uygulama ücretini öde, App ID al.
2. App ID'yi `steam_appid.txt` dosyasına yaz.
3. Steamworks'te başarımları `achievements.json` kimlikleriyle gir, simgelerini yükle.
4. Depot yükle: `dist/win-unpacked` klasörü (SteamPipe ile).
5. Mağaza sayfası: `magaza-tr.md` ve `magaza-en.md` metinleri, ekran görüntüleri (en az 5), kapsül görselleri, fragman.
6. Yaş derecelendirmesi anketi ve fiyat.
7. Önerilir: Windows kod imzalama sertifikası (SmartScreen uyarısı çıkmasın diye). Mac için Apple imzası ve onayı.
8. Steam Cloud: kayıtlar IndexedDB'de duruyor; Steamworks'te Auto-Cloud için uygulama verisi klasörünü
   (`%APPDATA%/Futbol Menajer 26`) tanımla.

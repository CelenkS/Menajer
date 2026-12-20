# Futbol Menajer 26 — masaüstü paketi

Sitedeki oyunun (`../v2`) Windows, macOS ve Linux için masaüstü sürümü. Electron ile paketlenir; oyun dosyaları
`app://` adresinden açılır, kariyer kayıtları bilgisayardaki uygulama verisi klasöründe durur.

## Geliştirirken

    npm install
    npm start              # ../v2 klasörünü doğrudan açar

## Paket alma

    npm run dist:win       # dist/Futbol Menajer 26-<sürüm>-win-x64.zip (+ dist/win-unpacked)
    npm run dist:mac       # dist/mac (macOS üzerinde alınmalı)
    npm run dist:linux     # dist/linux-unpacked

`sync-game.mjs` önce `../v2` içeriğini `game/` klasörüne kopyalar (testler ve belgeler hariç).

## Steam

Steam bağlantısı, başarımlar, mağaza metinleri ve yapılacaklar listesi: `steam/README.md`.

# Futbol Menajer 26 — masaüstü paketi

Sitedeki oyunun (`../v2`) Windows, macOS ve Linux için masaüstü sürümü. Electron ile paketlenir; oyun dosyaları
`app://` adresinden açılır, kariyer kayıtları bilgisayardaki uygulama verisi klasöründe durur.

## Geliştirirken

    npm install
    npm start              # ../v2 klasörünü doğrudan açar

## Paket alma

    npm run dist:win       # dist/win-unpacked
    npm run dist:mac       # dist/mac (macOS üzerinde alınmalı)
    npm run dist:linux     # dist/linux-unpacked

`sync-game.mjs` önce `../v2` içeriğini `game/` klasörüne kopyalar (testler ve belgeler hariç).

## Steam'e çıkış için kalanlar

- Steamworks hesabı ve uygulama numarası (App ID).
- `steamworks.js` ile başarımlar ve Steam Cloud (kayıt klasörü: uygulama verisi / IndexedDB).
- Mağaza görselleri, fragman, yaş derecelendirmesi anketi.
- Windows için kod imzalama (önerilir), macOS için Apple imzası ve onayı.

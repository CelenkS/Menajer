# "Stad" tasarım sistemi (v4 arayüz, varsayılan)
Onaylı yön: stadyum gecesi + oyun dokunuşu (Merkez maketi b3). Kurmay (v3) ve eski stiller Ayarlar > Stil'den seçilebilir.

## Zemin
Lacivertten bordoya gece gradyanı (`--night`), üstte üç projektör sıcak noktası ve köşelerden yumuşak ışık konisi, aşağı doğru belirginleşen çim biçme şeritleri, film greni (body::after, %7 overlay), pencerenin üst kenarında 3px kulüp rengi şeridi. Hepsi `.sh` ve body sözde öğelerinde; `.sh--bare` (başlangıç, maç) etkilenmez.

## Palet (skins.css `:root[data-skin=stad]`)
bg #070D22 · s1 #0E1734 · s2 #142043 · s3 #1B2952 · tx #F4EFE5 · tx2 #C3BBAC · mu #938D86
Altın vurgu --gold #D9B46A / --gold2 #F2D9A0 (yalnız birincil eylem, seçili öğe, kendi satırımız). İyi = yeşil --good #3CC48B, kötü = --neg #F06363, uyarı = turuncu --warn #F09A4B (altınla karışmasın diye). Kulüp renkleri yalnız ışıma (hale, hero arka planı, şerit).

## Yazı
Başlık ve rakamlar: Source Serif 4 (opsz, 600). Arayüz: Instrument Sans 400–700. Etiket: 10.5px 700 BÜYÜK HARF .16–.2em (göz alıcı başlık üstü altın, tablo başlığı soluk). Sayfa başlığı 34px serif üst çubukta.
Lisans: ikisi de SIL OFL 1.1 (assets/fonts/OFL-SourceSerif4.txt, OFL-InstrumentSans.txt), latin + latin-ext (Türkçe).

## Bileşenler (src/ui/css/stad.css)
- Cam panel: gradyan dolgu, 1px %10 beyaz kenar, 20px köşe, iç üst ışık + yumuşak gölge. Başlık: serif 20px + soluk alt satır + sağda altın bağlantı.
- Düğmeler: `k-btn--pri` altın oyun düğmesi (dudak, parlama, basınca 1–2px çöker); `--sec` altın çerçeveli; `--ghost` beyaz çerçeveli hap. Hepsi hap (radius 20).
- Devam: 58px altın hap, serif etiket, alt satır, üç ok, koyu ok diski; maç günü bordo disk; yanında seçenek oku.
- Çip/segment/sekme: cam hap; seçili = altın dolgu ya da altın çerçeve.
- Tablo: büyük harf soluk başlık, 44px satır, ince çizgi, kendi satır altın bant (yuvarlatılmış uçlar), sıradaki rakip sarı nokta.
- Halka gösterge `.gx-ring` (--v, --c), form dairesi `.gx-fc` (is-W/D/L/0), son tarih çipi `.gx-due--hi/md/ok/info`, ikon karosu `.gx-ico--*`, köşe çipi `.gx-chip`, skorbord plakası `.gx-plate`, alıntı `.gx-quote`.
- Bağlam menüsü, açılır menü, sayfa (sheet), bildirim: koyu lacivert cam, 16–22px köşe.

## Kabuk
Sol menü 248px: kulüp arması + adı (marka yerine), gruplu menü, seçili öğe altın bant + sol çizgi, altta menajer. Üst çubuk 88px: altın üst satır (Merkez'de gün · sezon evresi; diğerlerinde grup · bölüm) + serif sayfa adı (ekranın kendi başlığı varsa o), yuvarlak arama/bildirim, tarih hapı, Devam. Alt sekmeler cam hap şeridi (Merkez'de masaüstünde gizli, menü zaten içeriyor). Telefon: 64px üst, alt çubukta altın Devam.

## Merkez (home.js, stad-screens.css hm4-*)
Maç günü kartı (armalar, kulüp renginde hale, ışık huzmesi, saat plakası, tahmin çubuğu) · Yapılacaklar (ikon karosu + süre çipi; sakin günlerde pencere, sıradaki maç, yönetim istekleri) · Son form (oynanmamışlar rakip armasıyla) · Kadro durumu · Gündem (3 haber kartı) · Puan durumu · Kulüp nabzı (halkalar, beklenti durumu, başkanın sözü) · altta Fikstür, Bütçe, yıldızlar.
Not: oyunda maç saati tutulmadığı için plakadaki saat tarihe göre tutarlı biçimde türetilir (hafta sonu öğleden sonra/akşam, hafta içi gece).

## Açık tema (Stad · gündüz)
`<html data-skin="stad" data-theme="light">`, kurallar `src/ui/css/stad-light.css` (her kural `:root[data-skin=stad][data-theme=light]` kapsamında; koyu tema değişmez). Ayarlar > Görünüm > Tema: Koyu / Açık / Sistem (varsayılan Koyu, `settings.theme`); üst çubukta güneş/ay düğmesi (`src/ui/theme-toggle.js`, telefonda gizli).
Zemin: soluk gök mavisinden (#D2E0EC) sıcak taşa (#EAE6DC) gradyan, sağ üstte güneş, iki ışık huzmesi, alta doğru soluk çim şeritleri. Panel: buzlu fildişi (~#F7F5EF), ince lacivert kenar, yumuşak lacivert gölge. Yazı derin lacivert: tx #14204A · tx2 #3A4568 · mu #5A6380. Altın: --gold #94681A (bağlantı/çizgi), --gold2 #83570E (altın yazı); Devam ve birincil düğme aynı altın oyun düğmesi, pirinç kenar ve sıcak gölgeyle. Skorbord plakası koyu kalır (statta bir nesne). Kontrast (panelde): tx 14.4, tx2 8.6, mu 5.45, gold2 5.8, gold 4.5.
Ekranların koyu sabit renkleri (tablo başlıkları, opak tablolar, XI şeridi, menüler) aynı dosyada açık karşılıklarıyla ezilir; maç tuvali (2D/3D) değişmez, çevresindeki arayüz temaya uyar.

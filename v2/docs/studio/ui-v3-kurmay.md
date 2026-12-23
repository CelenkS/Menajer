# "Kurmay" tasarım sistemi (v3 arayüz)
Fikir: teknik ekibin analiz odası. Tebeşir rengi yazı, grafit masa, tek bir fosfor (antrenman yeleği) vurgusu. Veri önce; süs yok.

## Palet (koyu, varsayılan)
bg #0F1113 · s1 #15181B · s2 #1B1F23 · s3 #23282D · s4 #2D333A · rule #24292E · rule2 #343A41
tx #ECE9E2 · tx2 #B8B4AB · mu #8D8A83 · dim #5C5A55
Vurgu (fosfor) #C4EE4B / yazı #CFF26A / üstünde #172005 — yalnızca birincil eylem, seçili öğe, iyi değer.
neg #FF6A55 · warn #F0BF4C. Kulüp rengi yalnız işaret: 4px forma şeridi, kendi satırında 2px iç çizgi.
Açık tema: bg #ECEAE5, s1 #FFF, tx #15171A, vurgu #4E7A00 (yazı) / #B5E03A (dolgu).
## Yazı
Başlık + sayılar: Saira Condensed 600–800 (kare hatlı, teknik). Arayüz ve tablo: Barlow 400–700, tabular rakam. Uzun okuma (e-posta, haber): Newsreader.
Ölçek: 28 sayfa başlığı · 20 panel başlığı · 15 gövde · 13.5 tablo · 12 etiket (BÜYÜK HARF, .06em) · 11 alt sınır.
## Aralık / şekil
4px taban; panel iç 14px; satır 32px (sık 28px, dokunma 44px). Köşe 3px (panel 4px). Gölge yok; katman tonla.
## Bileşenler
- Sayfa başlığı (tek satır, 64px): forma şeridi + başlık + alt satır | KPI şeridi (etiket üstte, sayı Saira) | eylemler.
- Panel: başlık çubuğu 36px (BÜYÜK HARF etiket + sağda bağlantı), gövde.
- Tablo: yapışkan başlık, sıralanabilir sütun (▲▼, aktif sütun vurgu), sütun ön ayar sekmeleri (görünüm), sütun seç menüsü, grup ayırıcı satırları, satır sağ tık = bağlam menüsü.
- Özellik ızgarası: 1–20 değer bant rengiyle (1–5 neg, 6–10 tx2, 11–15 iyi, 16–20 vurgu kutusu); konum için kritik olanlara sol vurgu çizgisi.
- Oyuncu kartı / satırı: mevki çipi (nötr, kaleci çerçeveli), ad, yaş, durum ikonları (sakat, cezalı, sözleşme biter, transfer listesinde).
- Bağlam menüsü: oyuncu (profil, ilk 11/yedek/kadro dışı, takip, teklif, karşılaştır), kulüp, maç.
## Gezinme (bilgi mimarisi)
Sol menü gruplu: OYUN (Merkez, Gelen kutusu, Takvim) · TAKIM (Kadro, Taktik, Antrenman, Gelişim) · REKABET (Maçlar, Puan durumu) · PİYASA (Transfer, Gözlem) · KULÜP (Kulüp, Finans, Teknik ekip) · Kariyer.
Üst çubuk 52px: geri, yol (bölüm › sayfa), arama, bildirim, tarih, Devam (her zaman). Altında bölüm sekmeleri.
Telefon: üst çubuk + sekmeler kaydırmalı, alt menü (Merkez, Kadro, Devam, Taktik, Transfer), "Menü" tüm grupları açar.

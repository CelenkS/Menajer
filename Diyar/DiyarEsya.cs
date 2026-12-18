// Diyar: eşyalar, çanta, kuşanma, +9 yükseltme, görevler, kayıt
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Diyar
{
    public enum EsyaTur { Silah, Zirh, Kask, Iksir, Malzeme }

    public class EsyaTanim
    {
        public string id, ad, aciklama;
        public EsyaTur tur;
        public int saldiri, savunma, seviye, fiyat;
        public Color renk;
        public bool yigin => tur == EsyaTur.Iksir || tur == EsyaTur.Malzeme;
    }

    [Serializable]
    public class Esya
    {
        public string id;
        public int arti;
        public int adet = 1;
        public EsyaTanim T => Esyalar.Al(id);
        public string Ad => arti > 0 ? T.ad + " +" + arti : T.ad;
        public int Saldiri => T.saldiri == 0 ? 0 : Mathf.RoundToInt(T.saldiri * (1 + arti * 0.14f) + arti * arti * 0.6f);
        public int Savunma => T.savunma == 0 ? 0 : Mathf.RoundToInt(T.savunma * (1 + arti * 0.14f) + arti * arti * 0.4f);
    }

    public static class Esyalar
    {
        static Dictionary<string, EsyaTanim> t;

        static void E(string id, string ad, EsyaTur tur, int atk, int def, int sev, int fiyat, Color c, string acik)
            => t[id] = new EsyaTanim { id = id, ad = ad, tur = tur, saldiri = atk, savunma = def, seviye = sev, fiyat = fiyat, renk = c, aciklama = acik };

        public static EsyaTanim Al(string id)
        {
            if (t == null)
            {
                t = new Dictionary<string, EsyaTanim>();
                Color gri = new Color(0.75f, 0.78f, 0.82f), mavi = new Color(0.4f, 0.65f, 1f), mor = new Color(0.75f, 0.45f, 1f), altin = new Color(1f, 0.72f, 0.25f);
                E("kilic1", "Demir Kılıç", EsyaTur.Silah, 8, 0, 1, 100, gri, "Köy demircisinin sade işi.");
                E("kilic2", "Hilal Pala", EsyaTur.Silah, 17, 0, 8, 900, mavi, "Ağzı ay gibi kıvrık, hafif ve hızlı.");
                E("kilic3", "Ejder Dişi", EsyaTur.Silah, 29, 0, 15, 4000, mor, "Kabzasında ejder pulu var.");
                E("kilic4", "Kızıl Oni Kesici", EsyaTur.Silah, 42, 0, 20, 12000, altin, "Oni'nin öfkesi hâlâ içinde.");
                E("zirh1", "Keten Zırh", EsyaTur.Zirh, 0, 4, 1, 80, gri, "Kat kat dikilmiş keten.");
                E("zirh2", "Pullu Zırh", EsyaTur.Zirh, 0, 11, 8, 800, mavi, "Demir pullar deri üstüne perçinli.");
                E("zirh3", "Ejder Pulu Zırh", EsyaTur.Zirh, 0, 20, 15, 3800, mor, "Ok geçirmez, ateşe dayanır.");
                E("kask1", "Deri Başlık", EsyaTur.Kask, 0, 2, 1, 60, gri, "Basit ama iş görür.");
                E("kask2", "Demir Miğfer", EsyaTur.Kask, 0, 6, 8, 700, mavi, "Alnında kaplan işlemesi.");
                E("kask3", "Ejder Miğferi", EsyaTur.Kask, 0, 11, 15, 3500, mor, "Boynuzları gerçek ejder kemiği.");
                E("iksir_k", "Kırmızı İksir", EsyaTur.Iksir, 0, 0, 1, 30, new Color(1f, 0.3f, 0.3f), "Canın %40'ını yeniler. [Q]");
                E("iksir_m", "Mavi İksir", EsyaTur.Iksir, 0, 0, 1, 40, new Color(0.35f, 0.55f, 1f), "Ruhunun %50'sini yeniler. [R]");
                E("odun", "Odun", EsyaTur.Malzeme, 0, 0, 1, 4, new Color(0.7f, 0.5f, 0.3f), "Yakmak ve yapmak için.");
                E("demir", "Demir Cevheri", EsyaTur.Malzeme, 0, 0, 1, 8, new Color(0.7f, 0.7f, 0.75f), "Demirci yükseltmede kullanır.");
                E("ot", "Şifalı Ot", EsyaTur.Malzeme, 0, 0, 1, 5, new Color(0.5f, 0.85f, 0.4f), "Şifacı iksir yapar.");
                E("kurt_postu", "Kurt Postu", EsyaTur.Malzeme, 0, 0, 1, 12, new Color(0.65f, 0.6f, 0.55f), "Satılabilir.");
                E("haydut_nisani", "Haydut Nişanı", EsyaTur.Malzeme, 0, 0, 1, 25, new Color(0.8f, 0.6f, 0.4f), "Satılabilir.");
                E("golem_cekirdegi", "Golem Çekirdeği", EsyaTur.Malzeme, 0, 0, 1, 60, new Color(1f, 0.6f, 0.2f), "Hâlâ sıcak. Görev malzemesi.");
                E("ruh_tasi", "Ruh Taşı", EsyaTur.Malzeme, 0, 0, 1, 300, new Color(0.6f, 0.9f, 1f), "+5 üstü yükseltmede gerekir.");
                E("oni_boynuzu", "Oni Boynuzu", EsyaTur.Malzeme, 0, 0, 1, 1500, altin, "Efsanevi ganimet.");
            }
            return t.TryGetValue(id, out var e) ? e : t["odun"];
        }

        public static readonly int[] Sans = { 100, 95, 90, 80, 70, 60, 50, 40, 30 };
        public static int YukseltAkce(Esya e) => 150 * (e.arti + 1) * (e.arti + 1) + e.T.seviye * 40;
        public static int YukseltDemir(Esya e) => 2 + e.arti * 2;
        public static int YukseltRuh(Esya e) => e.arti >= 4 ? 1 + (e.arti - 4) / 2 : 0;
    }

    [Serializable]
    public class Kayit
    {
        public int seviye = 1, tp, akce = 200, guc = 6, can = 6, ceviklik = 5, zeka = 4, puan;
        public List<Esya> canta = new List<Esya>();
        public Esya silah, zirh, kask;
        public int gorev, gorevSayac;
        public int sancakSayisi;
    }

    public class Canta
    {
        public const int YUVA = 30;
        public Kayit k;
        public event Action Degisti;
        public Canta(Kayit k) { this.k = k; }
        public void Haber() => Degisti?.Invoke();

        public int Say(string id)
        {
            int n = 0;
            foreach (var e in k.canta) if (e.id == id) n += e.adet;
            return n;
        }

        public bool Ekle(string id, int adet = 1, int arti = 0)
        {
            var tn = Esyalar.Al(id);
            if (tn.yigin)
            {
                foreach (var e in k.canta)
                    if (e.id == id) { e.adet += adet; Haber(); return true; }
                if (k.canta.Count >= YUVA) return false;
                k.canta.Add(new Esya { id = id, adet = adet });
            }
            else
            {
                for (int i = 0; i < adet; i++)
                {
                    if (k.canta.Count >= YUVA) return false;
                    k.canta.Add(new Esya { id = id, arti = arti });
                }
            }
            Haber();
            return true;
        }

        public bool Harca(string id, int adet)
        {
            if (Say(id) < adet) return false;
            for (int i = k.canta.Count - 1; i >= 0 && adet > 0; i--)
            {
                var e = k.canta[i];
                if (e.id != id) continue;
                int al = Mathf.Min(adet, e.adet);
                e.adet -= al; adet -= al;
                if (e.adet <= 0) k.canta.RemoveAt(i);
            }
            Haber();
            return true;
        }

        public Esya Kusanili(EsyaTur tur) => tur == EsyaTur.Silah ? k.silah : tur == EsyaTur.Zirh ? k.zirh : tur == EsyaTur.Kask ? k.kask : null;

        public string Kusan(int yuva)
        {
            if (yuva < 0 || yuva >= k.canta.Count) return null;
            var e = k.canta[yuva];
            if (e.T.seviye > k.seviye) return e.T.ad + " için " + e.T.seviye + ". seviye gerekli.";
            var eski = Kusanili(e.T.tur);
            k.canta.RemoveAt(yuva);
            if (e.T.tur == EsyaTur.Silah) k.silah = e; else if (e.T.tur == EsyaTur.Zirh) k.zirh = e; else k.kask = e;
            if (eski != null && !string.IsNullOrEmpty(eski.id)) k.canta.Insert(Mathf.Min(yuva, k.canta.Count), eski);
            Haber();
            return null;
        }

        public void Cikar(EsyaTur tur)
        {
            var e = Kusanili(tur);
            if (e == null || string.IsNullOrEmpty(e.id) || k.canta.Count >= YUVA) return;
            k.canta.Add(e);
            if (tur == EsyaTur.Silah) k.silah = null; else if (tur == EsyaTur.Zirh) k.zirh = null; else k.kask = null;
            Haber();
        }

        public int Saldiri()
        {
            int s = 0;
            foreach (var e in new[] { k.silah, k.zirh, k.kask }) if (e != null && !string.IsNullOrEmpty(e.id)) s += e.Saldiri;
            return s;
        }

        public int Savunma()
        {
            int s = 0;
            foreach (var e in new[] { k.silah, k.zirh, k.kask }) if (e != null && !string.IsNullOrEmpty(e.id)) s += e.Savunma;
            return s;
        }

        // sonuç: 1 başarılı, 0 başarısız, -1 olmadı (malzeme yok vb.)
        public int Yukselt(Esya e, out string mesaj)
        {
            if (e == null || string.IsNullOrEmpty(e.id)) { mesaj = "Eşya yok."; return -1; }
            if (e.arti >= 9) { mesaj = e.Ad + " zaten en üst seviyede."; return -1; }
            int ak = Esyalar.YukseltAkce(e), dm = Esyalar.YukseltDemir(e), ru = Esyalar.YukseltRuh(e);
            if (k.akce < ak) { mesaj = "Yeterli akçen yok (" + ak + ")."; return -1; }
            if (Say("demir") < dm) { mesaj = "Demir cevheri yetmiyor (" + dm + " gerekli)."; return -1; }
            if (Say("ruh_tasi") < ru) { mesaj = "Ruh taşı yetmiyor (" + ru + " gerekli)."; return -1; }
            k.akce -= ak;
            Harca("demir", dm);
            if (ru > 0) Harca("ruh_tasi", ru);
            int sans = Esyalar.Sans[e.arti];
            if (UnityEngine.Random.Range(0, 100) < sans)
            {
                e.arti++;
                mesaj = "Başarılı! " + e.Ad;
                Haber();
                return 1;
            }
            if (e.arti >= 5)
            {
                e.arti--;
                mesaj = "Başarısız... Eşya bir seviye düştü: " + e.Ad;
            }
            else mesaj = "Başarısız... Malzemeler gitti, eşya sağlam.";
            Haber();
            return 0;
        }
    }

    public class GorevTanim
    {
        public string ad, metin, hedefId; // hedefId: canavar türü ya da eşya id ya da "sancak"
        public bool toplama;
        public int hedef, odulAkce, odulTp;
        public string odulEsya; public int odulAdet = 1;
    }

    public static class Gorevler
    {
        public static readonly GorevTanim[] Liste =
        {
            new GorevTanim { ad = "Kurt Sürüsü", metin = "Kuzeydoğu çayırındaki yaban kurtları sürüleri basıyor. 8 tanesini avla.", hedefId = "Yaban Kurdu", hedef = 8, odulAkce = 300, odulTp = 400, odulEsya = "iksir_k", odulAdet = 6 },
            new GorevTanim { ad = "Kış Odunu", metin = "Köyün çevresindeki kütüklerden 6 odun topla. [E] ile toplanır.", hedefId = "odun", toplama = true, hedef = 6, odulAkce = 400, odulTp = 500, odulEsya = "demir", odulAdet = 6 },
            new GorevTanim { ad = "Haydut Yatağı", metin = "Batıdaki haydutlar kervanları soyuyor. 10 haydut alt et.", hedefId = "Dağ Haydudu", hedef = 10, odulAkce = 900, odulTp = 1500, odulEsya = "kask2" },
            new GorevTanim { ad = "Taş Devler", metin = "Güneydeki dikili taşların golemlerinden 3 Golem Çekirdeği getir.", hedefId = "golem_cekirdegi", toplama = true, hedef = 3, odulAkce = 2000, odulTp = 4000, odulEsya = "ruh_tasi", odulAdet = 2 },
            new GorevTanim { ad = "Sancak Savaşı", metin = "Doğudaki Kızıl Sancak tapınağını ele geçir. Tapınakta rakip yokken bekle.", hedefId = "sancak", hedef = 1, odulAkce = 3000, odulTp = 6000, odulEsya = "zirh3" },
            new GorevTanim { ad = "Kızıl Oni", metin = "Güneydoğu arenasındaki Kızıl Oni'yi yen. Seviye 15+ önerilir.", hedefId = "Kızıl Oni", hedef = 1, odulAkce = 8000, odulTp = 15000, odulEsya = "kilic3" },
        };
    }
}

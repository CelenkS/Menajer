// Diyar: ana oyun (dünyayı kurar, canavarları ve NPC'leri yerleştirir, ganimet, görev, toplama, sancak savaşı, kayıt)
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;

namespace Diyar
{
    public class KaynakNoktasi : MonoBehaviour
    {
        public KaynakTur tur;
        public bool hazir = true;
        float geriGel;
        public GameObject gorsel;

        public string Ad => tur == KaynakTur.Odun ? "Kütük" : tur == KaynakTur.Demir ? "Demir Damarı" : "Şifalı Ot";
        public string EsyaId => tur == KaynakTur.Odun ? "odun" : tur == KaynakTur.Demir ? "demir" : "ot";

        public void Toplandi() { hazir = false; geriGel = 45; gorsel.SetActive(false); }

        void Update()
        {
            if (hazir) return;
            geriGel -= Time.deltaTime;
            if (geriGel <= 0) { hazir = true; gorsel.SetActive(true); }
        }

        public static KaynakNoktasi Kur(KaynakYeri y, Transform p)
        {
            var g = new GameObject("Kaynak_" + y.tur);
            g.transform.SetParent(p, false);
            g.transform.position = y.yer;
            var k = g.AddComponent<KaynakNoktasi>();
            k.tur = y.tur;
            var gor = new GameObject("Gorsel").transform;
            gor.SetParent(g.transform, false);
            k.gorsel = gor.gameObject;
            var r = new System.Random(y.yer.GetHashCode());
            switch (y.tur)
            {
                case KaynakTur.Odun:
                    for (int i = 0; i < 3; i++)
                        Y.Parca(PrimitiveType.Cylinder, gor, new Vector3(0, 0.3f + (i == 2 ? 0.5f : 0), (i == 2 ? 0 : (i - 0.5f)) * 0.55f), new Vector3(0.5f, 1.1f, 0.5f), Y.Mat(new Color(0.42f, 0.29f, 0.18f), 0.1f), new Vector3(0, 30, 90));
                    Y.Parca(PrimitiveType.Cylinder, gor, new Vector3(1.4f, 0.3f, 0.6f), new Vector3(0.9f, 0.3f, 0.9f), Y.Mat(new Color(0.5f, 0.38f, 0.25f), 0.1f));
                    break;
                case KaynakTur.Demir:
                    Y.MeshNesne("Kaya", DMesh.Kaya(r.Next(1000)), new[] { Y.Mat(new Color(0.32f, 0.3f, 0.3f), 0.15f) }, gor, new Vector3(0, 0.2f, 0), Quaternion.Euler(0, r.Next(360), 0), new Vector3(1.4f, 1.1f, 1.3f));
                    for (int i = 0; i < 5; i++)
                        Y.Parca(PrimitiveType.Cube, gor, new Vector3((float)r.NextDouble() - 0.5f, 0.6f + (float)r.NextDouble() * 0.4f, (float)r.NextDouble() - 0.5f) * 1.6f, Vector3.one * 0.25f,
                            Y.Mat(new Color(0.85f, 0.55f, 0.3f), 0.7f, 0.9f, new Color(0.5f, 0.2f, 0.05f)), new Vector3(r.Next(90), r.Next(90), r.Next(90)));
                    break;
                default:
                    for (int i = 0; i < 6; i++)
                    {
                        float a = i * 1.05f;
                        Y.Parca(PrimitiveType.Sphere, gor, new Vector3(Mathf.Cos(a) * 0.35f, 0.25f, Mathf.Sin(a) * 0.35f), new Vector3(0.35f, 0.5f, 0.35f), Y.Mat(new Color(0.25f, 0.55f, 0.2f), 0.2f));
                        Y.Parca(PrimitiveType.Sphere, gor, new Vector3(Mathf.Cos(a) * 0.35f, 0.55f, Mathf.Sin(a) * 0.35f), Vector3.one * 0.14f, Y.Mat(new Color(0.75f, 0.5f, 1f), 0.3f, 0, new Color(0.6f, 0.3f, 1.2f)));
                    }
                    break;
            }
            return k;
        }
    }

    public class DiyarOyun : MonoBehaviour
    {
        public static DiyarOyun O;
        public Oyuncu oyuncu;
        public Arayuz ui;
        public Kamera kamera;
        public readonly List<Birim> birimler = new List<Birim>();
        public readonly List<(Transform, string)> npcler = new List<(Transform, string)>();
        readonly List<KaynakNoktasi> kaynaklar = new List<KaynakNoktasi>();
        public string istem = "";
        Kayit kayit;
        float kayitSayac, sancakIlerleme, sancakSure;
        bool sancakBizde;
        MeshRenderer sancakBez;
        const string ANAHTAR = "diyar_kayit_v1";

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Baslat()
        {
            if (SceneManager.GetActiveScene().name != "Diyar") return;
            if (FindAnyObjectByType<DiyarOyun>() != null) return;
            new GameObject("DiyarOyun").AddComponent<DiyarOyun>();
        }

        void Awake()
        {
            O = this;
            Application.targetFrameRate = 60;
            QualitySettings.vSyncCount = 1;
            Dunya.Kur();

            // kayıt
            string js = PlayerPrefs.GetString(ANAHTAR, "");
            if (!string.IsNullOrEmpty(js)) { try { kayit = JsonUtility.FromJson<Kayit>(js); } catch { kayit = null; } }
            bool yeni = kayit == null;
            if (yeni)
            {
                kayit = new Kayit();
                kayit.silah = new Esya { id = "kilic1" };
                kayit.zirh = new Esya { id = "zirh1" };
                kayit.kask = new Esya { id = "kask1" };
                kayit.canta.Add(new Esya { id = "iksir_k", adet = 8 });
                kayit.canta.Add(new Esya { id = "iksir_m", adet = 4 });
            }

            // kamera
            var kg = new GameObject("Kamera");
            kg.tag = "MainCamera";
            var cam = kg.AddComponent<Camera>();
            cam.fieldOfView = 55; cam.nearClipPlane = 0.2f; cam.farClipPlane = 900;
            kg.AddComponent<AudioListener>();
            var ek = cam.GetUniversalAdditionalCameraData();
            ek.renderPostProcessing = true;
            ek.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;
            ek.antialiasingQuality = AntialiasingQuality.High;
            kamera = kg.AddComponent<Kamera>();

            oyuncu = Oyuncu.Olustur(kayit, Dunya.Koy + new Vector3(0, 0, -8));
            birimler.Add(oyuncu);
            kamera.hedef = oyuncu.transform;
            kamera.yaw = 0;

            Canavarlar();
            Npcler();
            var kk = new GameObject("Kaynaklar").transform;
            foreach (var y in Dunya.Kaynaklar) kaynaklar.Add(KaynakNoktasi.Kur(y, kk));
            Sancak();

            ui = new GameObject("ArayuzYonetici").AddComponent<Arayuz>();
            ui.Kur(oyuncu);
            if (!yeni) ui.Yaz("Kaldığın yerden devam: Seviye " + kayit.seviye, new Color(0.9f, 0.85f, 0.7f));
        }

        void Canavarlar()
        {
            var p = new GameObject("Canavarlar").transform;
            void Grup(CanavarTur t, Vector3 merkez, int adet, int sMin, int sMax, float yay)
            {
                for (int i = 0; i < adet; i++)
                {
                    float a = i * Mathf.PI * 2 / adet + Random.value * 0.5f, r = yay * (0.35f + Random.value * 0.65f);
                    birimler.Add(Canavar.Olustur(t, Random.Range(sMin, sMax + 1), merkez + new Vector3(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r), p));
                }
            }
            Grup(CanavarTur.Kurt, Dunya.KurtAlani, 10, 1, 4, 22);
            Grup(CanavarTur.Kurt, Dunya.Gol + new Vector3(55, 0, -30), 4, 2, 3, 10);
            Grup(CanavarTur.Haydut, Dunya.HaydutAlani, 9, 5, 9, 18);
            Grup(CanavarTur.Golem, Dunya.GolemAlani, 7, 10, 14, 14);
            birimler.Add(Canavar.Olustur(CanavarTur.Oni, 20, Dunya.OniAlani, p));
            string[] adlar = { "KaraBora", "Tulpar_07", "GeceKurdu", "Alpagu", "SisliYay", "DemirYumruk", "Kızılca" };
            for (int i = 0; i < adlar.Length; i++)
            {
                float a = i * Mathf.PI * 2 / adlar.Length, r = 8 + (i % 3) * 6;
                birimler.Add(Canavar.Olustur(CanavarTur.Rakip, 8 + i % 6, Dunya.SancakAlani + new Vector3(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r), p, adlar[i]));
            }
        }

        void Npcler()
        {
            var p = new GameObject("NPCler").transform;
            void N(Vector3 yer, string ad, Vector3 bak)
            {
                var g = new GameObject(ad);
                g.transform.SetParent(p, false);
                g.transform.position = Dunya.Yere(yer);
                Vector3 d = bak - yer; d.y = 0;
                if (d.sqrMagnitude > 0.01f) g.transform.rotation = Quaternion.LookRotation(d);
                Figur.Kur(FigurTipi.Koylu, g.transform);
                npcler.Add((g.transform, ad));
            }
            N(Dunya.Demirci, "Demirci Usta Bora", Dunya.Koy);
            N(Dunya.Sifaci, "Şifacı Nilay", Dunya.Koy);
            N(Dunya.Bilge, "Köy Bilgesi Ulu Han", Dunya.Koy);
            // kapı muhafızları
            foreach (var x in new[] { -4.5f, 4.5f })
            {
                var g = new GameObject("Muhafiz");
                g.transform.SetParent(p, false);
                g.transform.position = Dunya.Yere(Dunya.Koy + new Vector3(x, 0, -52));
                g.transform.rotation = Quaternion.Euler(0, 180, 0);
                Figur.Kur(FigurTipi.Savasci, g.transform);
            }
        }

        void Sancak()
        {
            var t = Dunya.SancakTasi;
            var direk = Y.Parca(PrimitiveType.Cylinder, Dunya.Kok, t + new Vector3(0, 4.5f, 0), new Vector3(0.18f, 4, 0.18f), Y.Mat(new Color(0.3f, 0.2f, 0.12f), 0.3f));
            var bez = Y.Parca(PrimitiveType.Cube, Dunya.Kok, t + new Vector3(1.3f, 7.4f, 0), new Vector3(2.4f, 1.6f, 0.05f), Y.Mat(new Color(0.7f, 0.1f, 0.08f), 0.2f));
            sancakBez = bez.GetComponent<MeshRenderer>();
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (Dunya.SuMat != null)
            {
                var off = new Vector2(Time.time * 0.012f, Time.time * 0.007f);
                Dunya.SuMat.SetTextureOffset("_BumpMap", off);
            }
            if (sancakBez != null) sancakBez.transform.localRotation = Quaternion.Euler(0, Mathf.Sin(Time.time * 2.1f) * 8, Mathf.Sin(Time.time * 3.3f) * 2);

            Etkilesim();
            SancakGuncelle(dt);

            kayitSayac += dt;
            if (kayitSayac > 20) { kayitSayac = 0; Kaydet(); }
        }

        void Etkilesim()
        {
            istem = "";
            if (oyuncu == null || oyuncu.olu || ui == null) return;
            if (ui.PanelAcik) return;
            var p = oyuncu.transform.position;
            bool e = Keyboard.current != null && Keyboard.current[Key.E].wasPressedThisFrame;
            foreach (var (tr, ad) in npcler)
            {
                if (Vector3.Distance(tr.position, p) > 3.6f) continue;
                istem = "[E] " + ad + " ile konuş";
                if (e)
                {
                    if (ad.StartsWith("Demirci")) ui.PanelAc("demirci");
                    else if (ad.StartsWith("Şifacı")) ui.PanelAc("sifaci");
                    else ui.PanelAc("bilge");
                }
                return;
            }
            if (oyuncu.kanalSure > 0) { istem = oyuncu.kanalAd + "..."; return; }
            foreach (var k in kaynaklar)
            {
                if (!k.hazir || Vector3.Distance(k.transform.position, p) > 2.8f) continue;
                istem = "[E] " + k.Ad + " topla";
                if (e)
                {
                    var kn = k;
                    oyuncu.Kanal(k.Ad + " toplanıyor", 2.2f, () =>
                    {
                        if (!kn.hazir) return;
                        int adet = kn.tur == KaynakTur.Ot ? Random.Range(1, 3) : Random.Range(1, 4);
                        if (!oyuncu.canta.Ekle(kn.EsyaId, adet)) { ui.Yaz("Çanta dolu!", Color.red); return; }
                        kn.Toplandi();
                        Efekt.Toz(kn.transform.position + Vector3.up * 0.5f, new Color(0.7f, 0.65f, 0.5f));
                        ui.Yaz("+" + adet + " " + Esyalar.Al(kn.EsyaId).ad, new Color(0.75f, 0.95f, 0.6f));
                        oyuncu.TpKazan(6 + oyuncu.k.seviye);
                    });
                }
                return;
            }
        }

        void SancakGuncelle(float dt)
        {
            if (oyuncu == null) return;
            if (sancakBizde)
            {
                sancakSure -= dt;
                if (sancakSure <= 0)
                {
                    sancakBizde = false;
                    sancakBez.sharedMaterial = Y.Mat(new Color(0.7f, 0.1f, 0.08f), 0.2f);
                    ui.Yaz("Kızıl Sancak tapınağı geri aldı!", new Color(1f, 0.4f, 0.3f));
                }
                return;
            }
            float d = Vector3.Distance(oyuncu.transform.position, Dunya.SancakTasi);
            bool rakipYakin = false;
            foreach (var b in birimler)
                if (b.takim == 2 && !b.olu && Vector3.Distance(b.transform.position, Dunya.SancakTasi) < 20) { rakipYakin = true; break; }
            if (d < 7.5f && !oyuncu.olu)
            {
                if (rakipYakin) { istem = "Tapınakta rakip var: önce onları temizle!"; sancakIlerleme = Mathf.Max(0, sancakIlerleme - dt); }
                else
                {
                    sancakIlerleme += dt;
                    istem = "Sancak ele geçiriliyor... %" + Mathf.RoundToInt(sancakIlerleme / 8 * 100);
                    if (sancakIlerleme >= 8)
                    {
                        sancakIlerleme = 0;
                        sancakBizde = true;
                        sancakSure = 180;
                        sancakBez.sharedMaterial = Y.Mat(new Color(0.15f, 0.3f, 0.75f), 0.2f);
                        kayit.sancakSayisi++;
                        var g = Gorev;
                        if (g != null && g.hedefId == "sancak") kayit.gorevSayac++;
                        kayit.akce += 500;
                        oyuncu.TpKazan(800 + kayit.seviye * 40);
                        Efekt.Sutun(Dunya.SancakTasi, new Color(0.4f, 0.6f, 1f));
                        ui.Duyuru("SANCAK SENİN!", new Color(0.5f, 0.75f, 1f));
                        ui.Yaz("Tapınak 3 dakika senin. +500 akçe", new Color(0.6f, 0.8f, 1f));
                    }
                }
            }
            else sancakIlerleme = Mathf.Max(0, sancakIlerleme - dt * 2);
        }

        public void CanavarOldu(Canavar c, Birim katil)
        {
            if (!(katil is Oyuncu o)) return;
            int fark = c.seviye - o.k.seviye;
            float carp = Mathf.Clamp(1 + fark * 0.12f, 0.15f, 1.6f);
            int tp = Mathf.RoundToInt(c.tp * carp);
            int akce = Random.Range(c.akceMin, c.akceMax + 1);
            o.k.akce += akce;
            ui.Yaz(c.ad + " yenildi.  +" + tp + " TP  +" + akce + " akçe", new Color(0.9f, 0.85f, 0.7f));
            o.TpKazan(tp);
            void Dus(string id, float sans, int adet = 1)
            {
                if (Random.value > sans) return;
                if (o.canta.Ekle(id, adet)) ui.Yaz("Ganimet: " + (adet > 1 ? adet + " " : "") + Esyalar.Al(id).ad, Esyalar.Al(id).renk);
            }
            switch (c.tur)
            {
                case CanavarTur.Kurt: Dus("kurt_postu", 0.6f); Dus("iksir_k", 0.12f); break;
                case CanavarTur.Haydut: Dus("haydut_nisani", 0.55f); Dus("iksir_k", 0.2f); Dus("iksir_m", 0.12f); Dus("kilic2", 0.03f); Dus("zirh2", 0.03f); break;
                case CanavarTur.Golem: Dus("golem_cekirdegi", 0.45f); Dus("demir", 0.6f, 2); Dus("ruh_tasi", 0.08f); Dus("kask3", 0.02f); break;
                case CanavarTur.Oni: Dus("oni_boynuzu", 1f); Dus("ruh_tasi", 1f, 3); Dus("kilic4", 0.35f); Dus("zirh3", 0.3f); ui.Duyuru("KIZIL ONİ DÜŞTÜ!", new Color(1f, 0.5f, 0.3f)); break;
                case CanavarTur.Rakip: Dus("iksir_k", 0.4f, 2); Dus("ruh_tasi", 0.05f); o.k.akce += 60; break;
            }
            var g = Gorev;
            if (g != null && !g.toplama && g.hedefId == c.ad) kayit.gorevSayac++;
        }

        public GorevTanim Gorev => kayit.gorev < Gorevler.Liste.Length ? Gorevler.Liste[kayit.gorev] : null;

        public int GorevIlerleme()
        {
            var g = Gorev;
            if (g == null) return 0;
            return g.toplama ? oyuncu.canta.Say(g.hedefId) : kayit.gorevSayac;
        }

        public string GorevOzet()
        {
            var g = Gorev;
            if (g == null) return "Görevler tamam.\nTapınağı korumaya devam et.";
            int s = GorevIlerleme();
            string d = s >= g.hedef ? "\n<color=#8f8>Bitti! Köy Bilgesine dön.</color>" : "";
            return "<b>" + g.ad + "</b>  (" + Mathf.Min(s, g.hedef) + "/" + g.hedef + ")\n<size=15>" + g.metin + "</size>" + d;
        }

        public void GorevTeslim()
        {
            var g = Gorev;
            if (g == null || GorevIlerleme() < g.hedef) return;
            if (g.toplama) oyuncu.canta.Harca(g.hedefId, g.hedef);
            kayit.akce += g.odulAkce;
            if (g.odulEsya != null) oyuncu.canta.Ekle(g.odulEsya, g.odulAdet);
            ui.Yaz("Görev tamam: " + g.ad + "  +" + g.odulAkce + " akçe", new Color(1f, 0.85f, 0.35f));
            ui.Duyuru("Görev Tamam!", new Color(1f, 0.85f, 0.35f));
            oyuncu.TpKazan(g.odulTp);
            kayit.gorev++;
            kayit.gorevSayac = 0;
            Kaydet();
        }

        public IEnumerable<Vector3> NpcYerleri()
        {
            foreach (var (t, _) in npcler) yield return t.position;
            yield return Dunya.SancakTasi;
        }

        public string BolgeAdi(Vector3 p)
        {
            float D(Vector3 c) => Vector2.Distance(new Vector2(p.x, p.z), new Vector2(c.x, c.z));
            if (D(Dunya.Koy) < 52) return "Huzur Köyü  (güvenli)";
            if (D(Dunya.SancakAlani) < 45) return "Kızıl Sancak Tapınağı  (savaş)";
            if (D(Dunya.OniAlani) < 35) return "Oni Arenası";
            if (D(Dunya.KurtAlani) < 45) return "Kurt Çayırı";
            if (D(Dunya.HaydutAlani) < 45) return "Haydut Yatağı";
            if (D(Dunya.GolemAlani) < 45) return "Dikili Taşlar";
            if (D(Dunya.Gol) < 70) return "Ayna Gölü";
            return "Yedi Vadi";
        }

        void Kaydet()
        {
            if (kayit == null) return;
            PlayerPrefs.SetString(ANAHTAR, JsonUtility.ToJson(kayit));
            PlayerPrefs.Save();
        }

        void OnApplicationQuit() => Kaydet();
        void OnDestroy() { Kaydet(); if (O == this) O = null; }
    }
}

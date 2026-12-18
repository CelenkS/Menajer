// Diyar: arayüz (can/ruh, beceri çubuğu, hedef, mini harita, görev, sohbet kaydı, paneller, hasar sayıları, isimler)
using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.UI;
using UnityEngine.UI;

namespace Diyar
{
    public class Arayuz : MonoBehaviour
    {
        static readonly Color Lake = new Color(0.07f, 0.06f, 0.055f, 0.9f);
        static readonly Color Altin = new Color(0.86f, 0.68f, 0.34f);
        static readonly Color Krem = new Color(0.95f, 0.9f, 0.8f);
        static readonly Color Soluk = new Color(0.7f, 0.66f, 0.58f);

        Font font;
        Sprite panelSp, doluSp, daireSp;
        RectTransform tuval;
        Oyuncu o;

        Image canDolu, mpDolu, tpDolu, hedefDolu;
        Text canYazi, mpYazi, tpYazi, seviyeYazi, akceYazi, hedefAd, hedefCan, bolgeYazi, gorevYazi, istemYazi, duyuruYazi;
        GameObject hedefKutu, kanalKutu;
        Image kanalDolu;
        readonly List<Text> kayit = new List<Text>();
        readonly List<(string, Color, float)> kayitSatir = new List<(string, Color, float)>();
        Image[] slotGolge; Text[] slotSayi; Image[] slotKilit;
        RawImage harita; Camera haritaKam; RenderTexture haritaRT; RectTransform haritaOk; float haritaSayac;
        readonly List<Image> haritaNokta = new List<Image>();
        float duyuruZaman;

        class Sayi { public Text t; public Vector3 yer; public float zaman, olcek; }
        readonly List<Sayi> sayilar = new List<Sayi>();
        readonly List<Text> isimler = new List<Text>();

        GameObject panel; RectTransform panelIcerik; Text panelBaslik, panelBilgi; string panelTur;
        public bool PanelAcik => panel != null && panel.activeSelf;
        public bool FareArayuzde => EventSystem.current != null && EventSystem.current.IsPointerOverGameObject();

        public void Kur(Oyuncu oyuncu)
        {
            o = oyuncu;
            font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            panelSp = Sp(true); doluSp = Sp(false); daireSp = Daire();

            if (FindAnyObjectByType<EventSystem>() == null)
            {
                var es = new GameObject("EventSystem");
                es.AddComponent<EventSystem>();
                es.AddComponent<InputSystemUIInputModule>();
            }
            var cg = new GameObject("Arayuz");
            var canvas = cg.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var sc = cg.AddComponent<CanvasScaler>();
            sc.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            sc.referenceResolution = new Vector2(1920, 1080);
            sc.matchWidthOrHeight = 0.5f;
            cg.AddComponent<GraphicRaycaster>();
            tuval = cg.GetComponent<RectTransform>();

            // katmanlar: isimler ve sayılar en altta
            var isimKat = Kutu(tuval, "Isimler", new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            for (int i = 0; i < 30; i++) { var t = Yazi(isimKat, "", 17, TextAnchor.MiddleCenter, Color.white, Vector2.zero, new Vector2(300, 24)); t.gameObject.SetActive(false); isimler.Add(t); }

            // sol üst: karakter
            var kk = Resim(tuval, panelSp, Lake, new Vector2(0, 1), new Vector2(0, 1), new Vector2(18, -18), new Vector2(470, 128));
            var sevD = Resim(kk, daireSp, new Color(0.15f, 0.1f, 0.08f), new Vector2(0, 0.5f), new Vector2(0, 0.5f), new Vector2(14, 0), new Vector2(96, 96));
            Resim(sevD, daireSp, Altin, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(88, 88)).color = new Color(0.55f, 0.16f, 0.1f);
            seviyeYazi = Yazi(sevD, "1", 40, TextAnchor.MiddleCenter, Krem, Vector2.zero, new Vector2(96, 96));
            Yazi(kk, "Savaşçı", 22, TextAnchor.MiddleLeft, Krem, new Vector2(124, 38), new Vector2(200, 30), new Vector2(0, 0.5f));
            akceYazi = Yazi(kk, "", 18, TextAnchor.MiddleRight, Altin, new Vector2(-16, 38), new Vector2(200, 30), new Vector2(1, 0.5f));
            canDolu = Cubuk(kk, new Vector2(124, 4), new Vector2(330, 26), new Color(0.78f, 0.16f, 0.12f), out canYazi);
            mpDolu = Cubuk(kk, new Vector2(124, -30), new Vector2(330, 18), new Color(0.2f, 0.42f, 0.85f), out mpYazi);

            // üst orta: hedef
            var hk = Resim(tuval, panelSp, Lake, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -18), new Vector2(420, 70));
            hedefKutu = hk.gameObject;
            hedefAd = Yazi(hk, "", 20, TextAnchor.MiddleCenter, Krem, new Vector2(0, 16), new Vector2(400, 26), new Vector2(0.5f, 0.5f));
            hedefDolu = Cubuk(hk, new Vector2(-180, -14), new Vector2(360, 18), new Color(0.75f, 0.15f, 0.1f), out hedefCan);
            hedefKutu.SetActive(false);

            // sağ üst: mini harita
            var hc = Resim(tuval, panelSp, Lake, new Vector2(1, 1), new Vector2(1, 1), new Vector2(-18, -18), new Vector2(262, 296));
            haritaRT = new RenderTexture(320, 320, 16) { name = "HaritaRT" };
            harita = new GameObject("Harita", typeof(RectTransform)).AddComponent<RawImage>();
            harita.transform.SetParent(hc.transform, false);
            Yerlestir(harita.rectTransform, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -11), new Vector2(240, 240));
            harita.texture = haritaRT;
            for (int i = 0; i < 40; i++)
            {
                var n = Resim(harita.rectTransform, daireSp, Color.red, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(8, 8));
                n.gameObject.SetActive(false); haritaNokta.Add(n);
            }
            haritaOk = Resim(harita.rectTransform, Ok(), Color.white, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(22, 22)).rectTransform;
            bolgeYazi = Yazi(hc, "", 17, TextAnchor.MiddleCenter, Altin, new Vector2(0, 22), new Vector2(250, 26), new Vector2(0.5f, 0));
            var hkg = new GameObject("HaritaKamera").AddComponent<Camera>();
            hkg.orthographic = true; hkg.orthographicSize = 55; hkg.targetTexture = haritaRT; hkg.enabled = false;
            hkg.clearFlags = CameraClearFlags.SolidColor; hkg.backgroundColor = new Color(0.1f, 0.12f, 0.1f);
            hkg.cullingMask = ~(1 << 2 | 1 << 5);
            haritaKam = hkg;

            // sağ: görev
            var gk = Resim(tuval, panelSp, new Color(0.07f, 0.06f, 0.055f, 0.72f), new Vector2(1, 1), new Vector2(1, 1), new Vector2(-18, -330), new Vector2(330, 150));
            gorevYazi = Yazi(gk, "", 17, TextAnchor.UpperLeft, Krem, new Vector2(14, -12), new Vector2(302, 130), new Vector2(0, 1));

            // alt orta: beceri çubuğu
            var bc = Resim(tuval, panelSp, Lake, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(0, 30), new Vector2(560, 100));
            slotGolge = new Image[6]; slotSayi = new Text[6]; slotKilit = new Image[6];
            string[] tus = { "1", "2", "3", "4", "Q", "R" };
            for (int i = 0; i < 6; i++)
            {
                float x = -225 + i * 90;
                Color c = i < 4 ? o.beceriler[i].renk : (i == 4 ? new Color(1, 0.3f, 0.3f) : new Color(0.35f, 0.55f, 1f));
                var s = Resim(bc, panelSp, new Color(0.16f, 0.13f, 0.11f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(x, 6), new Vector2(76, 76));
                var ic = Resim(s, i < 4 ? daireSp : doluSp, c * 0.85f, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(50, 50));
                Yazi(ic, i < 4 ? Kisalt(o.beceriler[i].ad) : (i == 4 ? "İksir" : "İksir"), 14, TextAnchor.MiddleCenter, new Color(0.08f, 0.06f, 0.05f), Vector2.zero, new Vector2(70, 50));
                var gl = Resim(s, doluSp, new Color(0, 0, 0, 0.7f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(72, 72));
                gl.type = Image.Type.Filled; gl.fillMethod = Image.FillMethod.Radial360; gl.fillOrigin = 2; gl.fillClockwise = false; gl.fillAmount = 0;
                slotGolge[i] = gl;
                var kl = Resim(s, doluSp, new Color(0, 0, 0, 0.75f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(72, 72));
                slotKilit[i] = kl;
                Yazi(s, tus[i], 18, TextAnchor.UpperLeft, Altin, new Vector2(6, -2), new Vector2(30, 24), new Vector2(0, 1));
                slotSayi[i] = Yazi(s, "", 16, TextAnchor.LowerRight, Krem, new Vector2(-6, 4), new Vector2(60, 22), new Vector2(1, 0));
            }
            // TP çubuğu
            var tpArka = Resim(tuval, doluSp, new Color(0, 0, 0, 0.6f), new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(0, 8), new Vector2(900, 14));
            tpDolu = Resim(tpArka, doluSp, new Color(0.95f, 0.75f, 0.25f), new Vector2(0, 0.5f), new Vector2(0, 0.5f), new Vector2(2, 0), new Vector2(896, 10));
            tpDolu.type = Image.Type.Filled; tpDolu.fillMethod = Image.FillMethod.Horizontal;
            tpYazi = Yazi(tpArka, "", 13, TextAnchor.MiddleCenter, Krem, Vector2.zero, new Vector2(900, 18));

            // sol alt: kayıt
            var kg = Resim(tuval, panelSp, new Color(0.05f, 0.045f, 0.04f, 0.55f), new Vector2(0, 0), new Vector2(0, 0), new Vector2(18, 30), new Vector2(560, 200));
            for (int i = 0; i < 8; i++) kayit.Add(Yazi(kg, "", 16, TextAnchor.MiddleLeft, Krem, new Vector2(14, 14 + i * 22), new Vector2(536, 22), new Vector2(0, 0)));
            Yazi(tuval, "WASD yürü  •  Sağ tık kamera  •  Boşluk saldır  •  1-4 beceri  •  Q/R iksir  •  E etkileşim  •  Tab hedef  •  I çanta  •  C karakter", 15, TextAnchor.MiddleCenter, Soluk, new Vector2(0, 148), new Vector2(1200, 22), new Vector2(0.5f, 0));

            // istem + kanal
            istemYazi = Yazi(tuval, "", 22, TextAnchor.MiddleCenter, Krem, new Vector2(0, 200), new Vector2(700, 30), new Vector2(0.5f, 0));
            var kn = Resim(tuval, panelSp, Lake, new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(0, 240), new Vector2(360, 26));
            kanalKutu = kn.gameObject;
            kanalDolu = Resim(kn, doluSp, new Color(0.9f, 0.75f, 0.35f), new Vector2(0, 0.5f), new Vector2(0, 0.5f), new Vector2(4, 0), new Vector2(352, 18));
            kanalDolu.type = Image.Type.Filled; kanalDolu.fillMethod = Image.FillMethod.Horizontal;
            kanalKutu.SetActive(false);

            duyuruYazi = Yazi(tuval, "", 54, TextAnchor.MiddleCenter, Altin, new Vector2(0, 170), new Vector2(1200, 80), new Vector2(0.5f, 0.5f));

            o.canta.Degisti += () => { if (PanelAcik) PanelYenile(); };
            Yaz("Diyar'a hoş geldin. Köy Bilgesi seni bekliyor [E].", Altin);
        }

        static string Kisalt(string s) { var p = s.Split(' '); return p[0]; }

        // ------------- her kare -------------
        void Update()
        {
            if (o == null) return;
            var kb = Keyboard.current;
            if (kb != null)
            {
                if (kb[Key.I].wasPressedThisFrame) PanelAcKapa("canta");
                if (kb[Key.C].wasPressedThisFrame) PanelAcKapa("karakter");
                if (kb[Key.Escape].wasPressedThisFrame && PanelAcik) panel.SetActive(false);
            }
            var k = o.k;
            seviyeYazi.text = k.seviye.ToString();
            akceYazi.text = k.akce.ToString("N0") + " akçe";
            canDolu.fillAmount = o.can / (float)o.maxCan; canYazi.text = o.can + " / " + o.maxCan;
            mpDolu.fillAmount = o.mp / (float)o.maxMp; mpYazi.text = o.mp + " / " + o.maxMp;
            int ger = Oyuncu.Gereken(k.seviye);
            tpDolu.fillAmount = k.tp / (float)ger;
            tpYazi.text = "TP  " + k.tp.ToString("N0") + " / " + ger.ToString("N0") + "  (%" + (100f * k.tp / ger).ToString("F1") + ")";

            for (int i = 0; i < 4; i++)
            {
                var b = o.beceriler[i];
                slotGolge[i].fillAmount = b.bekleme > 0 ? b.sayac / b.bekleme : 0;
                slotKilit[i].gameObject.SetActive(k.seviye < b.seviye);
                slotSayi[i].text = k.seviye < b.seviye ? "Sv" + b.seviye : (b.sayac > 0 ? Mathf.CeilToInt(b.sayac).ToString() : b.mp + " MP");
            }
            slotGolge[4].fillAmount = slotGolge[5].fillAmount = o.iksirSayac / 1.2f;
            slotSayi[4].text = o.canta.Say("iksir_k").ToString();
            slotSayi[5].text = o.canta.Say("iksir_m").ToString();
            slotKilit[4].gameObject.SetActive(o.canta.Say("iksir_k") == 0);
            slotKilit[5].gameObject.SetActive(o.canta.Say("iksir_m") == 0);

            var h = o.secili;
            hedefKutu.SetActive(h != null && !h.olu);
            if (h != null && !h.olu)
            {
                hedefAd.text = "Sv " + h.seviye + "  " + h.ad;
                hedefAd.color = h.adRengi;
                hedefDolu.fillAmount = h.can / (float)h.maxCan;
                hedefCan.text = h.can + " / " + h.maxCan;
            }

            bolgeYazi.text = DiyarOyun.O.BolgeAdi(o.transform.position);
            gorevYazi.text = DiyarOyun.O.GorevOzet();
            istemYazi.text = DiyarOyun.O.istem;
            kanalKutu.SetActive(o.kanalSure > 0);
            if (o.kanalSure > 0) kanalDolu.fillAmount = 1 - o.kanalSure / o.kanalToplam;

            float dz = Time.time - duyuruZaman;
            duyuruYazi.color = new Color(duyuruYazi.color.r, duyuruYazi.color.g, duyuruYazi.color.b, Mathf.Clamp01(2.5f - dz));
            duyuruYazi.rectTransform.localScale = Vector3.one * (1 + Mathf.Max(0, 0.3f - dz) * 1.2f);

            for (int i = 0; i < kayit.Count; i++)
            {
                int j = kayitSatir.Count - 1 - i;
                if (j < 0) { kayit[i].text = ""; continue; }
                var (m, c, t) = kayitSatir[j];
                kayit[i].text = m;
                kayit[i].color = new Color(c.r, c.g, c.b, Mathf.Clamp01(1.2f - (Time.time - t - 25) / 10f));
            }

            Haritala();
            Isimler();
            Sayilar();
            if (PanelAcik && Time.frameCount % 15 == 0 && panelTur == "karakter") PanelYenile();
        }

        void Haritala()
        {
            var p = o.transform.position;
            haritaKam.transform.position = new Vector3(p.x, 200, p.z);
            haritaKam.transform.rotation = Quaternion.Euler(90, 0, 0);
            haritaSayac -= Time.deltaTime;
            if (haritaSayac <= 0)
            {
                haritaSayac = 0.12f;
                bool sis = RenderSettings.fog;
                RenderSettings.fog = false;
                haritaKam.Render();
                RenderSettings.fog = sis;
            }
            haritaOk.localEulerAngles = new Vector3(0, 0, -o.transform.eulerAngles.y);
            int n = 0;
            float olc = 240f / (haritaKam.orthographicSize * 2);
            foreach (var b in DiyarOyun.O.birimler)
            {
                if (b == o || b.olu || n >= haritaNokta.Count) continue;
                Vector3 d = b.transform.position - p;
                if (Mathf.Abs(d.x) > 54 || Mathf.Abs(d.z) > 54) continue;
                var nk = haritaNokta[n++];
                nk.gameObject.SetActive(true);
                nk.rectTransform.anchoredPosition = new Vector2(d.x, d.z) * olc;
                nk.color = b.takim == 2 ? new Color(1, 0.2f, 0.2f) : new Color(1f, 0.6f, 0.2f);
                nk.rectTransform.sizeDelta = Vector2.one * (b == o.secili ? 12 : 8);
            }
            foreach (var npc in DiyarOyun.O.NpcYerleri())
            {
                if (n >= haritaNokta.Count) break;
                Vector3 d = npc - p;
                if (Mathf.Abs(d.x) > 54 || Mathf.Abs(d.z) > 54) continue;
                var nk = haritaNokta[n++];
                nk.gameObject.SetActive(true);
                nk.rectTransform.anchoredPosition = new Vector2(d.x, d.z) * olc;
                nk.color = new Color(1f, 0.9f, 0.3f);
                nk.rectTransform.sizeDelta = Vector2.one * 10;
            }
            for (int i = n; i < haritaNokta.Count; i++) haritaNokta[i].gameObject.SetActive(false);
        }

        bool Ekrana(Vector3 dunya, out Vector2 yerel)
        {
            var cam = Camera.main;
            yerel = Vector2.zero;
            if (cam == null) return false;
            Vector3 s = cam.WorldToScreenPoint(dunya);
            if (s.z < 0.5f) return false;
            return RectTransformUtility.ScreenPointToLocalPointInRectangle(tuval, s, null, out yerel);
        }

        void Isimler()
        {
            int n = 0;
            var cam = Camera.main;
            foreach (var b in DiyarOyun.O.birimler)
            {
                if (b == o || b.olu || n >= isimler.Count || cam == null) continue;
                float d = Vector3.Distance(b.transform.position, cam.transform.position);
                if (d > 38) continue;
                if (!Ekrana(b.transform.position + Vector3.up * ((b.figur != null ? b.figur.boy : 2) + 0.45f), out var y)) continue;
                var t = isimler[n++];
                t.gameObject.SetActive(true);
                t.rectTransform.anchoredPosition = y;
                t.text = "Sv " + b.seviye + " " + b.ad;
                t.color = b == o.secili ? new Color(1, 0.95f, 0.5f) : b.adRengi;
                t.fontSize = d < 15 ? 18 : 15;
            }
            foreach (var npc in DiyarOyun.O.npcler)
            {
                if (n >= isimler.Count || cam == null) break;
                if (Vector3.Distance(npc.Item1.position, cam.transform.position) > 40) continue;
                if (!Ekrana(npc.Item1.position + Vector3.up * 2.5f, out var y)) continue;
                var t = isimler[n++];
                t.gameObject.SetActive(true);
                t.rectTransform.anchoredPosition = y;
                t.text = npc.Item2;
                t.color = new Color(1f, 0.85f, 0.35f);
                t.fontSize = 18;
            }
            for (int i = n; i < isimler.Count; i++) isimler[i].gameObject.SetActive(false);
        }

        public void SayiGoster(Vector3 yer, string metin, Color c, float olcek)
        {
            Sayi s = null;
            foreach (var x in sayilar) if (!x.t.gameObject.activeSelf) { s = x; break; }
            if (s == null)
            {
                s = new Sayi { t = Yazi(tuval, "", 30, TextAnchor.MiddleCenter, Color.white, Vector2.zero, new Vector2(200, 50)) };
                s.t.fontStyle = FontStyle.Bold;
                sayilar.Add(s);
            }
            s.t.gameObject.SetActive(true);
            s.t.text = metin; s.t.color = c;
            s.yer = yer + new Vector3(UnityEngine.Random.Range(-0.4f, 0.4f), 0, UnityEngine.Random.Range(-0.4f, 0.4f));
            s.zaman = Time.time; s.olcek = olcek;
        }

        void Sayilar()
        {
            foreach (var s in sayilar)
            {
                if (!s.t.gameObject.activeSelf) continue;
                float t = Time.time - s.zaman;
                if (t > 1.1f) { s.t.gameObject.SetActive(false); continue; }
                if (!Ekrana(s.yer + Vector3.up * t * 1.3f, out var y)) { s.t.gameObject.SetActive(false); continue; }
                s.t.rectTransform.anchoredPosition = y;
                float pop = t < 0.12f ? 1.5f - t * 4 : 1;
                s.t.rectTransform.localScale = Vector3.one * s.olcek * pop;
                var c = s.t.color; c.a = Mathf.Clamp01(1.6f - t * 1.5f); s.t.color = c;
            }
        }

        public void Yaz(string m, Color c)
        {
            kayitSatir.Add((m, c, Time.time));
            if (kayitSatir.Count > 40) kayitSatir.RemoveAt(0);
        }

        public void Duyuru(string m, Color c)
        {
            duyuruYazi.text = m; duyuruYazi.color = c; duyuruZaman = Time.time;
        }

        // ------------- paneller -------------
        public void PanelAcKapa(string tur)
        {
            if (PanelAcik && panelTur == tur) { panel.SetActive(false); return; }
            PanelAc(tur);
        }

        public void PanelAc(string tur)
        {
            if (panel == null)
            {
                var p = Resim(tuval, panelSp, new Color(0.08f, 0.065f, 0.055f, 0.96f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 30), new Vector2(760, 600));
                panel = p.gameObject;
                panelBaslik = Yazi(p, "", 28, TextAnchor.MiddleCenter, Altin, new Vector2(0, -30), new Vector2(700, 40), new Vector2(0.5f, 1));
                Resim(p, doluSp, new Color(Altin.r, Altin.g, Altin.b, 0.4f), new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -56), new Vector2(700, 2));
                Dugme(p, "✕", new Vector2(1, 1), new Vector2(-36, -30), new Vector2(44, 40), () => panel.SetActive(false));
                panelIcerik = Kutu(p, "Icerik", new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -10), new Vector2(720, 470));
                panelBilgi = Yazi(p, "", 17, TextAnchor.MiddleCenter, Soluk, new Vector2(0, 26), new Vector2(720, 44), new Vector2(0.5f, 0));
            }
            panelTur = tur;
            panel.SetActive(true);
            panel.transform.SetAsLastSibling();
            panelBilgi.text = "";
            PanelYenile();
        }

        void Temizle() { for (int i = panelIcerik.childCount - 1; i >= 0; i--) Destroy(panelIcerik.GetChild(i).gameObject); }

        public void PanelYenile()
        {
            if (!PanelAcik) return;
            Temizle();
            var k = o.k;
            switch (panelTur)
            {
                case "canta": CantaPaneli(); break;
                case "karakter": KarakterPaneli(); break;
                case "demirci": DemirciPaneli(); break;
                case "sifaci": SifaciPaneli(); break;
                case "bilge": BilgePaneli(); break;
            }
        }

        void Slot(RectTransform p, Esya e, Vector2 yer, Action tik, string bosYazi = "")
        {
            bool dolu = e != null && !string.IsNullOrEmpty(e.id);
            var b = Dugme(p, "", new Vector2(0.5f, 0.5f), yer, new Vector2(66, 66), tik);
            b.GetComponent<Image>().color = dolu ? new Color(0.2f, 0.16f, 0.13f) : new Color(0.13f, 0.11f, 0.1f);
            if (dolu)
            {
                var ic = Resim(b.transform, e.T.tur <= EsyaTur.Kask ? doluSp : daireSp, e.T.renk, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(44, 44));
                ic.raycastTarget = false;
                Yazi(ic, e.T.ad.Substring(0, 1), 24, TextAnchor.MiddleCenter, new Color(0.1f, 0.08f, 0.06f), Vector2.zero, new Vector2(44, 44)).raycastTarget = false;
                if (e.arti > 0) Yazi(b.transform, "+" + e.arti, 16, TextAnchor.UpperRight, new Color(1f, 0.85f, 0.35f), new Vector2(-4, -2), new Vector2(40, 20), new Vector2(1, 1)).raycastTarget = false;
                if (e.T.yigin) Yazi(b.transform, e.adet.ToString(), 15, TextAnchor.LowerRight, Krem, new Vector2(-4, 2), new Vector2(50, 20), new Vector2(1, 0)).raycastTarget = false;
                var tr = b.gameObject.AddComponent<EventTrigger>();
                var giris = new EventTrigger.Entry { eventID = EventTriggerType.PointerEnter };
                giris.callback.AddListener(_ => panelBilgi.text = EsyaBilgi(e));
                tr.triggers.Add(giris);
            }
            else if (bosYazi != "") Yazi(b.transform, bosYazi, 13, TextAnchor.MiddleCenter, Soluk, Vector2.zero, new Vector2(66, 66)).raycastTarget = false;
        }

        string EsyaBilgi(Esya e)
        {
            var t = e.T;
            string s = e.Ad;
            if (t.saldiri > 0) s += "   Saldırı " + e.Saldiri;
            if (t.savunma > 0) s += "   Savunma " + e.Savunma;
            if (t.seviye > 1) s += "   (Sv " + t.seviye + ")";
            return s + "\n" + t.aciklama;
        }

        void CantaPaneli()
        {
            panelBaslik.text = "Çanta";
            var k = o.k;
            Yazi(panelIcerik, "Kuşanılan", 18, TextAnchor.MiddleLeft, Altin, new Vector2(-330, 215), new Vector2(160, 24));
            Slot(panelIcerik, k.silah, new Vector2(-300, 150), () => o.canta.Cikar(EsyaTur.Silah), "Silah");
            Slot(panelIcerik, k.zirh, new Vector2(-300, 74), () => o.canta.Cikar(EsyaTur.Zirh), "Zırh");
            Slot(panelIcerik, k.kask, new Vector2(-300, -2), () => o.canta.Cikar(EsyaTur.Kask), "Kask");
            Yazi(panelIcerik, "Saldırı " + o.Saldiri + "\nSavunma " + o.savunma + "\nAkçe " + k.akce.ToString("N0"), 17, TextAnchor.UpperLeft, Krem, new Vector2(-300, -110), new Vector2(150, 90));
            for (int i = 0; i < Canta.YUVA; i++)
            {
                int c = i % 6, r = i / 6;
                Esya e = i < k.canta.Count ? k.canta[i] : null;
                int yuva = i;
                Slot(panelIcerik, e, new Vector2(-150 + c * 74, 190 - r * 74), () =>
                {
                    if (yuva >= o.k.canta.Count) return;
                    var es = o.k.canta[yuva];
                    if (es.T.tur == EsyaTur.Iksir) { o.IksirIc(es.id); return; }
                    if (es.T.tur == EsyaTur.Malzeme) return;
                    string hata = o.canta.Kusan(yuva);
                    if (hata != null) panelBilgi.text = hata;
                    o.Hesapla();
                });
            }
            panelBilgi.text = "Tıkla: kuşan / kullan. Kuşanılanı çıkarmak için soldakine tıkla.";
        }

        void KarakterPaneli()
        {
            panelBaslik.text = "Karakter";
            var k = o.k;
            string[] ad = { "Güç", "Dayanıklılık", "Çeviklik", "Zeka" };
            string[] ack = { "Saldırı +2", "Can +16", "Kritik +%0.6", "Ruh +11, beceri gücü" };
            int[] deger = { k.guc, k.can, k.ceviklik, k.zeka };
            Yazi(panelIcerik, "Dağıtılacak puan: " + k.puan, 20, TextAnchor.MiddleLeft, k.puan > 0 ? new Color(0.5f, 1f, 0.5f) : Soluk, new Vector2(-170, 200), new Vector2(360, 30));
            for (int i = 0; i < 4; i++)
            {
                int ii = i;
                float y = 140 - i * 62;
                Yazi(panelIcerik, ad[i], 22, TextAnchor.MiddleLeft, Krem, new Vector2(-250, y), new Vector2(200, 30));
                Yazi(panelIcerik, deger[i].ToString(), 24, TextAnchor.MiddleRight, Altin, new Vector2(-60, y), new Vector2(80, 30));
                Yazi(panelIcerik, ack[i], 15, TextAnchor.MiddleLeft, Soluk, new Vector2(-250, y - 22), new Vector2(260, 20));
                if (k.puan > 0)
                    Dugme(panelIcerik, "+", new Vector2(0.5f, 0.5f), new Vector2(20, y), new Vector2(44, 40), () =>
                    {
                        if (o.k.puan <= 0) return;
                        o.k.puan--;
                        if (ii == 0) o.k.guc++; else if (ii == 1) o.k.can++; else if (ii == 2) o.k.ceviklik++; else o.k.zeka++;
                        o.Hesapla();
                        PanelYenile();
                    });
            }
            string ozet = "Seviye " + k.seviye + "\n\nSaldırı  " + o.Saldiri + "\nSavunma  " + o.savunma + "\nCan  " + o.maxCan + "\nRuh  " + o.maxMp +
                          "\nKritik  %" + (o.Kritik * 100).ToString("F1") + "\n\nEle geçirilen sancak  " + k.sancakSayisi;
            Yazi(panelIcerik, ozet, 20, TextAnchor.UpperLeft, Krem, new Vector2(170, 60), new Vector2(260, 330));
        }

        void DemirciPaneli()
        {
            panelBaslik.text = "Demirci Usta Bora";
            var k = o.k;
            Yazi(panelIcerik, "Kuşandığın eşyayı yükselt. +5'ten sonra başarısızlık eşyayı bir seviye düşürür.", 16, TextAnchor.MiddleCenter, Soluk, new Vector2(0, 215), new Vector2(700, 24));
            var liste = new[] { k.silah, k.zirh, k.kask };
            for (int i = 0; i < 3; i++)
            {
                var e = liste[i];
                float y = 150 - i * 100;
                Slot(panelIcerik, e, new Vector2(-300, y), null);
                if (e == null || string.IsNullOrEmpty(e.id)) { Yazi(panelIcerik, "Boş", 18, TextAnchor.MiddleLeft, Soluk, new Vector2(-120, y), new Vector2(200, 30)); continue; }
                string bilgi = e.Ad;
                if (e.arti >= 9) bilgi += "\nEn üst seviye.";
                else
                {
                    bilgi += "  →  +" + (e.arti + 1) + "   Şans %" + Esyalar.Sans[e.arti];
                    bilgi += "\n" + Esyalar.YukseltAkce(e).ToString("N0") + " akçe, " + Esyalar.YukseltDemir(e) + " demir (" + o.canta.Say("demir") + ")";
                    int ru = Esyalar.YukseltRuh(e);
                    if (ru > 0) bilgi += ", " + ru + " ruh taşı (" + o.canta.Say("ruh_tasi") + ")";
                }
                Yazi(panelIcerik, bilgi, 17, TextAnchor.MiddleLeft, Krem, new Vector2(-40, y), new Vector2(440, 60));
                var ee = e;
                if (e.arti < 9)
                    Dugme(panelIcerik, "Yükselt", new Vector2(0.5f, 0.5f), new Vector2(270, y), new Vector2(120, 46), () =>
                    {
                        int s = o.canta.Yukselt(ee, out string m);
                        panelBilgi.text = m;
                        if (s == 1) { Efekt.Sutun(o.transform.position, new Color(1, 0.85f, 0.3f)); Duyuru(ee.Ad, new Color(1, 0.85f, 0.3f)); }
                        if (s >= 0) Yaz(m, s == 1 ? new Color(0.6f, 1f, 0.5f) : new Color(1f, 0.5f, 0.4f));
                        o.Hesapla();
                        PanelYenile();
                    });
            }
            // satış ve alış
            int sat = o.canta.Say("kurt_postu") * 12 + o.canta.Say("haydut_nisani") * 25 + o.canta.Say("oni_boynuzu") * 1500;
            Dugme(panelIcerik, "Ganimeti sat (" + sat + ")", new Vector2(0.5f, 0.5f), new Vector2(-200, -170), new Vector2(240, 46), () =>
            {
                int s = o.canta.Say("kurt_postu") * 12 + o.canta.Say("haydut_nisani") * 25 + o.canta.Say("oni_boynuzu") * 1500;
                o.canta.Harca("kurt_postu", o.canta.Say("kurt_postu"));
                o.canta.Harca("haydut_nisani", o.canta.Say("haydut_nisani"));
                o.canta.Harca("oni_boynuzu", o.canta.Say("oni_boynuzu"));
                o.k.akce += s;
                panelBilgi.text = s + " akçe kazandın.";
                PanelYenile();
            });
            Dugme(panelIcerik, "5 demir al (60)", new Vector2(0.5f, 0.5f), new Vector2(60, -170), new Vector2(220, 46), () => Satinal("demir", 5, 60));
            foreach (var (id, x) in new[] { ("kilic2", -230f), ("zirh2", 0f), ("kask2", 230f) })
            {
                var t = Esyalar.Al(id);
                Dugme(panelIcerik, t.ad + " (" + t.fiyat + ")", new Vector2(0.5f, 0.5f), new Vector2(x, -225), new Vector2(220, 44), () => Satinal(id, 1, t.fiyat));
            }
        }

        void Satinal(string id, int adet, int fiyat)
        {
            if (o.k.akce < fiyat) { panelBilgi.text = "Akçen yetmiyor."; return; }
            if (!o.canta.Ekle(id, adet)) { panelBilgi.text = "Çanta dolu."; return; }
            o.k.akce -= fiyat;
            panelBilgi.text = Esyalar.Al(id).ad + " aldın.";
            PanelYenile();
        }

        void SifaciPaneli()
        {
            panelBaslik.text = "Şifacı Nilay";
            Yazi(panelIcerik, "Şifalı otlarını getir, iksir yapayım. Ya da hazırını al.", 18, TextAnchor.MiddleCenter, Soluk, new Vector2(0, 200), new Vector2(700, 26));
            Yazi(panelIcerik, "Şifalı ot: " + o.canta.Say("ot") + "     Kırmızı iksir: " + o.canta.Say("iksir_k") + "     Mavi iksir: " + o.canta.Say("iksir_m"), 20, TextAnchor.MiddleCenter, Krem, new Vector2(0, 150), new Vector2(700, 30));
            Dugme(panelIcerik, "3 ot → 3 kırmızı iksir", new Vector2(0.5f, 0.5f), new Vector2(-170, 70), new Vector2(300, 52), () => Yap("iksir_k", 3));
            Dugme(panelIcerik, "3 ot → 2 mavi iksir", new Vector2(0.5f, 0.5f), new Vector2(170, 70), new Vector2(300, 52), () => Yap("iksir_m", 2));
            Dugme(panelIcerik, "10 kırmızı iksir (300)", new Vector2(0.5f, 0.5f), new Vector2(-170, -20), new Vector2(300, 52), () => Satinal("iksir_k", 10, 300));
            Dugme(panelIcerik, "10 mavi iksir (400)", new Vector2(0.5f, 0.5f), new Vector2(170, -20), new Vector2(300, 52), () => Satinal("iksir_m", 10, 400));
        }

        void Yap(string id, int adet)
        {
            if (!o.canta.Harca("ot", 3)) { panelBilgi.text = "3 şifalı ot gerekli. Gölün çevresinde bulunur."; return; }
            o.canta.Ekle(id, adet);
            panelBilgi.text = adet + " " + Esyalar.Al(id).ad + " yaptım.";
            PanelYenile();
        }

        void BilgePaneli()
        {
            panelBaslik.text = "Köy Bilgesi Ulu Han";
            var g = DiyarOyun.O.Gorev;
            if (g == null)
            {
                Yazi(panelIcerik, "Bütün görevleri bitirdin evlat. Diyar sana minnettar.\n\nSancak tapınağını korumaya devam et.", 22, TextAnchor.MiddleCenter, Krem, new Vector2(0, 60), new Vector2(640, 200));
                return;
            }
            int say = DiyarOyun.O.GorevIlerleme();
            bool bitti = say >= g.hedef;
            Yazi(panelIcerik, g.ad, 26, TextAnchor.MiddleCenter, Altin, new Vector2(0, 190), new Vector2(640, 36));
            Yazi(panelIcerik, g.metin, 20, TextAnchor.UpperCenter, Krem, new Vector2(0, 110), new Vector2(620, 110));
            Yazi(panelIcerik, "İlerleme: " + Mathf.Min(say, g.hedef) + " / " + g.hedef, 22, TextAnchor.MiddleCenter, bitti ? new Color(0.5f, 1f, 0.5f) : Krem, new Vector2(0, 20), new Vector2(640, 30));
            string odul = "Ödül: " + g.odulAkce.ToString("N0") + " akçe, " + g.odulTp.ToString("N0") + " TP";
            if (g.odulEsya != null) odul += ", " + (g.odulAdet > 1 ? g.odulAdet + " " : "") + Esyalar.Al(g.odulEsya).ad;
            Yazi(panelIcerik, odul, 18, TextAnchor.MiddleCenter, Soluk, new Vector2(0, -30), new Vector2(640, 30));
            if (bitti) Dugme(panelIcerik, "Ödülü al", new Vector2(0.5f, 0.5f), new Vector2(0, -110), new Vector2(220, 54), () => { DiyarOyun.O.GorevTeslim(); PanelYenile(); });
        }

        // ------------- yapı taşları -------------
        static void Yerlestir(RectTransform r, Vector2 anchor, Vector2 pivot, Vector2 yer, Vector2 boyut)
        {
            r.anchorMin = r.anchorMax = anchor; r.pivot = pivot; r.anchoredPosition = yer; r.sizeDelta = boyut;
        }

        RectTransform Kutu(Component p, string ad, Vector2 anchor, Vector2 pivot, Vector2 yer, Vector2 boyut)
        {
            var g = new GameObject(ad, typeof(RectTransform));
            g.transform.SetParent(p.transform, false);
            var r = (RectTransform)g.transform;
            Yerlestir(r, anchor, pivot, yer, boyut);
            return r;
        }

        Image Resim(Component p, Sprite s, Color c, Vector2 anchor, Vector2 pivot, Vector2 yer, Vector2 boyut)
        {
            var r = Kutu(p, "Resim", anchor, pivot, yer, boyut);
            var i = r.gameObject.AddComponent<Image>();
            i.sprite = s; i.color = c;
            i.type = s == panelSp || s == doluSp ? Image.Type.Sliced : Image.Type.Simple;
            i.raycastTarget = s == panelSp;
            return i;
        }

        Text Yazi(Component p, string m, int boy, TextAnchor hiza, Color c, Vector2 yer, Vector2 boyut, Vector2? anchor = null)
        {
            var a = anchor ?? new Vector2(0.5f, 0.5f);
            var r = Kutu(p, "Yazi", a, a, yer, boyut);
            var t = r.gameObject.AddComponent<Text>();
            t.font = font; t.fontSize = boy; t.alignment = hiza; t.color = c; t.text = m;
            t.horizontalOverflow = HorizontalWrapMode.Wrap; t.verticalOverflow = VerticalWrapMode.Overflow;
            t.raycastTarget = false;
            var sh = r.gameObject.AddComponent<Shadow>();
            sh.effectColor = new Color(0, 0, 0, 0.85f); sh.effectDistance = new Vector2(1.5f, -1.5f);
            return t;
        }

        Image Cubuk(Component p, Vector2 yer, Vector2 boyut, Color c, out Text yazi)
        {
            var arka = Resim(p, doluSp, new Color(0, 0, 0, 0.65f), new Vector2(0, 0.5f), new Vector2(0, 0.5f), yer, boyut);
            var d = Resim(arka.transform, doluSp, c, new Vector2(0, 0.5f), new Vector2(0, 0.5f), new Vector2(2, 0), boyut - new Vector2(4, 4));
            d.type = Image.Type.Filled; d.fillMethod = Image.FillMethod.Horizontal;
            Resim(d.transform, doluSp, new Color(1, 1, 1, 0.14f), new Vector2(0.5f, 1), new Vector2(0.5f, 1), Vector2.zero, new Vector2(boyut.x - 4, boyut.y * 0.4f));
            yazi = Yazi(arka.transform, "", Mathf.RoundToInt(boyut.y * 0.62f) + 2, TextAnchor.MiddleCenter, Krem, Vector2.zero, boyut);
            return d;
        }

        Button Dugme(Component p, string m, Vector2 anchor, Vector2 yer, Vector2 boyut, Action tik)
        {
            var i = Resim(p, panelSp, new Color(0.3f, 0.12f, 0.08f), anchor, anchor, yer, boyut);
            i.raycastTarget = true;
            var b = i.gameObject.AddComponent<Button>();
            var cb = b.colors;
            cb.normalColor = Color.white; cb.highlightedColor = new Color(1.3f, 1.2f, 1.1f); cb.pressedColor = new Color(0.8f, 0.8f, 0.8f);
            b.colors = cb;
            if (tik != null) b.onClick.AddListener(() => tik());
            if (m != "") Yazi(i.transform, m, 18, TextAnchor.MiddleCenter, Krem, Vector2.zero, boyut);
            return b;
        }

        static Sprite Sp(bool kenar)
        {
            const int n = 48, r = 10;
            var t = new Texture2D(n, n, TextureFormat.RGBA32, false);
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float dx = Mathf.Max(0, Mathf.Max(r - x, x - (n - 1 - r))), dy = Mathf.Max(0, Mathf.Max(r - y, y - (n - 1 - r)));
                    float d = Mathf.Sqrt(dx * dx + dy * dy);
                    float a = Mathf.Clamp01(r - d + 0.5f);
                    Color c = Color.white;
                    if (kenar)
                    {
                        float ic = r - d; // kenara uzaklık
                        float kenarUzak = Mathf.Min(Mathf.Min(x, y), Mathf.Min(n - 1 - x, n - 1 - y));
                        if (d > 0) kenarUzak = ic;
                        if (kenarUzak < 2.2f) c = new Color(1.0f, 0.8f, 0.42f) * 1f; // altın kenar
                        else if (kenarUzak < 3.5f) c = new Color(0.25f, 0.2f, 0.15f);
                    }
                    c.a = a;
                    t.SetPixel(x, y, c);
                }
            t.Apply();
            t.filterMode = FilterMode.Bilinear;
            return Sprite.Create(t, new Rect(0, 0, n, n), new Vector2(0.5f, 0.5f), 100, 0, SpriteMeshType.FullRect, new Vector4(r + 4, r + 4, r + 4, r + 4));
        }

        static Sprite Daire()
        {
            const int n = 64;
            var t = new Texture2D(n, n, TextureFormat.RGBA32, false);
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float d = Vector2.Distance(new Vector2(x + 0.5f, y + 0.5f), new Vector2(n / 2f, n / 2f));
                    t.SetPixel(x, y, new Color(1, 1, 1, Mathf.Clamp01(n / 2f - d)));
                }
            t.Apply();
            return Sprite.Create(t, new Rect(0, 0, n, n), new Vector2(0.5f, 0.5f));
        }

        static Sprite Ok()
        {
            const int n = 32;
            var t = new Texture2D(n, n, TextureFormat.RGBA32, false);
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float u = (x + 0.5f) / n - 0.5f, v = (y + 0.5f) / n;
                    bool ic = v > 0.1f && v < 0.95f && Mathf.Abs(u) < (0.95f - v) * 0.5f && !(v < 0.35f && Mathf.Abs(u) < (0.35f - v) * 0.9f);
                    t.SetPixel(x, y, ic ? new Color(1, 0.92f, 0.5f, 1) : new Color(0, 0, 0, 0));
                }
            t.Apply();
            return Sprite.Create(t, new Rect(0, 0, n, n), new Vector2(0.5f, 0.5f));
        }
    }
}

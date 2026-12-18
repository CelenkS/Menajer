// Diyar: oyuncu karakteri (hareket, savaş, beceriler, iksirler, ölüm) ve üçüncü şahıs kamerası
using UnityEngine;
using UnityEngine.InputSystem;

namespace Diyar
{
    public class Beceri
    {
        public string ad, aciklama;
        public int mp, seviye;
        public float bekleme, sayac;
        public Key tus;
        public Color renk;
    }

    public class Oyuncu : Birim
    {
        public Kayit k;
        public Canta canta;
        public int maxMp, mp;
        public bool koyde = true;
        public Birim secili;
        public Beceri[] beceriler;
        public float iksirSayac;
        public float narasBitis;
        CharacterController cc;
        float dusme, saldiriSayac, vurusAni = -1, hamleSure, olumZamani;
        int kombo;
        Vector3 hamleYon;
        System.Collections.Generic.HashSet<Birim> hamleVurulan = new System.Collections.Generic.HashSet<Birim>();
        float hareket;
        public float kanalSure, kanalToplam; public string kanalAd; public System.Action kanalBitti;
        float rejen;

        public static Oyuncu Olustur(Kayit k, Vector3 yer)
        {
            var g = new GameObject("Oyuncu");
            g.layer = 2;
            g.transform.position = Dunya.Yere(yer) + Vector3.up * 0.1f;
            var o = g.AddComponent<Oyuncu>();
            o.k = k;
            o.canta = new Canta(k);
            o.ad = "Savaşçı";
            o.takim = 0;
            o.cc = g.AddComponent<CharacterController>();
            o.cc.height = 1.9f; o.cc.radius = 0.38f; o.cc.center = new Vector3(0, 0.95f, 0);
            o.cc.stepOffset = 0.5f; o.cc.slopeLimit = 50;
            o.figur = Figur.Kur(FigurTipi.Savasci, g.transform);
            foreach (var t in g.GetComponentsInChildren<Transform>()) t.gameObject.layer = 2;
            o.beceriler = new[]
            {
                new Beceri { ad = "Hilal Kesiği", aciklama = "Etrafındaki herkese dönerek vurur.", mp = 14, bekleme = 5, seviye = 1, tus = Key.Digit1, renk = new Color(0.6f, 0.85f, 1f) },
                new Beceri { ad = "Kaplan Hamlesi", aciklama = "İleri atılır, yolundakileri biçer.", mp = 20, bekleme = 8, seviye = 3, tus = Key.Digit2, renk = new Color(1f, 0.75f, 0.3f) },
                new Beceri { ad = "Savaş Narası", aciklama = "15 saniye saldırı +%35.", mp = 25, bekleme = 30, seviye = 6, tus = Key.Digit3, renk = new Color(1f, 0.35f, 0.25f) },
                new Beceri { ad = "Ejder Nefesi", aciklama = "Önüne ateş püskürtür.", mp = 40, bekleme = 14, seviye = 10, tus = Key.Digit4, renk = new Color(1f, 0.55f, 0.1f) },
            };
            o.Hesapla();
            o.can = o.maxCan; o.mp = o.maxMp;
            return o;
        }

        public int TemelSaldiri => 6 + k.seviye * 2 + k.guc * 2 + canta.Saldiri();
        public int Saldiri => Mathf.RoundToInt(TemelSaldiri * (Time.time < narasBitis ? 1.35f : 1f));
        public float Kritik => 0.05f + k.ceviklik * 0.006f;
        public static int Gereken(int sev) => Mathf.RoundToInt(80 * Mathf.Pow(sev, 1.75f));

        public void Hesapla()
        {
            maxCan = 110 + k.seviye * 26 + k.can * 16;
            maxMp = 50 + k.seviye * 8 + k.zeka * 11;
            savunma = k.seviye + canta.Savunma();
            saldiri = Saldiri;
            seviye = k.seviye;
            can = Mathf.Min(can, maxCan); mp = Mathf.Min(mp, maxMp);
        }

        public void TpKazan(int miktar)
        {
            k.tp += miktar;
            var ui = DiyarOyun.O.ui;
            while (k.tp >= Gereken(k.seviye))
            {
                k.tp -= Gereken(k.seviye);
                k.seviye++;
                k.puan += 3;
                Hesapla();
                can = maxCan; mp = maxMp;
                Efekt.Sutun(transform.position, new Color(1f, 0.85f, 0.35f));
                ui.Duyuru("SEVİYE " + k.seviye + "!", new Color(1f, 0.82f, 0.3f));
                ui.Yaz("Seviye atladın: " + k.seviye + ". 3 durum puanı kazandın [C].", new Color(1f, 0.85f, 0.4f));
                foreach (var b in beceriler)
                    if (b.seviye == k.seviye) ui.Yaz("Yeni beceri açıldı: " + b.ad + " [" + (System.Array.IndexOf(beceriler, b) + 1) + "]", new Color(0.6f, 0.9f, 1f));
            }
            canta.Haber();
        }

        bool Basti(Key t) => Keyboard.current != null && Keyboard.current[t].wasPressedThisFrame;
        bool Basili(Key t) => Keyboard.current != null && Keyboard.current[t].isPressed;

        void Update()
        {
            float dt = Time.deltaTime;
            var oyun = DiyarOyun.O;
            if (olu)
            {
                figur.Canlandir(0, dt);
                if (Time.time - olumZamani > 4) Canlan();
                return;
            }
            koyde = Vector3.Distance(new Vector3(transform.position.x, 0, transform.position.z), Dunya.Koy) < 52;
            saldiri = Saldiri;
            foreach (var b in beceriler) b.sayac = Mathf.Max(0, b.sayac - dt);
            iksirSayac = Mathf.Max(0, iksirSayac - dt);

            bool panel = oyun.ui != null && oyun.ui.PanelAcik;
            var kam = oyun.kamera;

            // hareket
            Vector2 g = Vector2.zero;
            if (!panel && Keyboard.current != null)
            {
                if (Basili(Key.W)) g.y += 1; if (Basili(Key.S)) g.y -= 1;
                if (Basili(Key.A)) g.x -= 1; if (Basili(Key.D)) g.x += 1;
            }
            Vector3 ileri = Quaternion.Euler(0, kam.yaw, 0) * Vector3.forward, sag = Quaternion.Euler(0, kam.yaw, 0) * Vector3.right;
            Vector3 yon = (ileri * g.y + sag * g.x);
            if (yon.sqrMagnitude > 1) yon.Normalize();
            float hiz = Basili(Key.LeftShift) ? 2.6f : 6.2f;
            if (saldiriSayac > 0.2f) hiz *= 0.45f;
            Vector3 hareketV = yon * hiz;
            if (hamleSure > 0)
            {
                hamleSure -= dt;
                hareketV = hamleYon * 34f;
                foreach (var b in oyun.birimler)
                    if (Dusman(b) && !hamleVurulan.Contains(b) && Vector3.Distance(b.transform.position, transform.position) < 2.4f && SaldirabilirMi(b))
                    {
                        hamleVurulan.Add(b);
                        b.Hasar(HasarHesap(saldiri, b.savunma, 2.3f, Kritik, out bool kr), this, kr);
                    }
            }
            if (yon.sqrMagnitude > 0.01f && hamleSure <= 0)
            {
                transform.rotation = Quaternion.Slerp(transform.rotation, Quaternion.LookRotation(yon), dt * 12);
                if (kanalSure > 0) KanalIptal();
            }
            if (cc.isGrounded) dusme = -1; else dusme -= 22 * dt;
            Vector3 eski = transform.position;
            cc.Move((hareketV + Vector3.up * dusme) * dt);
            // gölün derinine girme
            if (Dunya.Yuk(transform.position) < Dunya.SU - 1.4f) { cc.enabled = false; transform.position = eski; cc.enabled = true; }
            hareket = new Vector3(hareketV.x, 0, hareketV.z).magnitude;

            if (!panel)
            {
                // saldırı (boşluk ya da sol tık basılı)
                bool sald = Basili(Key.Space) || (Mouse.current != null && Mouse.current.leftButton.isPressed && !oyun.ui.FareArayuzde && secili != null && Dusman(secili) && Vector3.Distance(secili.transform.position, transform.position) < 4.5f);
                saldiriSayac -= dt;
                if (sald && saldiriSayac <= 0) TemelSaldir();
                for (int i = 0; i < beceriler.Length; i++) if (Basti(beceriler[i].tus)) BeceriKullan(i);
                if (Basti(Key.Q)) IksirIc("iksir_k");
                if (Basti(Key.R)) IksirIc("iksir_m");
                if (Basti(Key.Tab)) HedefDegistir();
            }
            if (vurusAni >= 0)
            {
                vurusAni -= dt;
                if (vurusAni < 0) VurusUygula();
            }
            if (secili != null && (secili.olu || Vector3.Distance(secili.transform.position, transform.position) > 45)) secili = null;

            // kanal (toplama)
            if (kanalSure > 0)
            {
                kanalSure -= dt;
                if (kanalSure <= 0) { var f = kanalBitti; kanalBitti = null; f?.Invoke(); }
            }

            // yenilenme
            rejen += dt;
            if (rejen >= 1)
            {
                rejen = 0;
                bool savasta = Time.time - sonHasarZamani < 6;
                can = Mathf.Min(maxCan, can + Mathf.CeilToInt(maxCan * (savasta ? 0.004f : koyde ? 0.06f : 0.025f)));
                mp = Mathf.Min(maxMp, mp + Mathf.CeilToInt(maxMp * (savasta ? 0.01f : 0.04f)));
            }
            figur.Canlandir(hareket, dt);
        }

        bool SaldirabilirMi(Birim b) => !(b.takim != 0 && koyde && b.takim == 2);

        void TemelSaldir()
        {
            // yakındaki seçili hedefe dön
            if (secili != null && Dusman(secili) && Vector3.Distance(secili.transform.position, transform.position) < 5)
            {
                Vector3 d = secili.transform.position - transform.position; d.y = 0;
                if (d.sqrMagnitude > 0.01f) transform.rotation = Quaternion.LookRotation(d);
            }
            kombo = (kombo + 1) % 3;
            saldiriSayac = kombo == 2 ? 0.7f : 0.48f;
            figur.Saldir(kombo, kombo == 2 ? 0.5f : 0.36f);
            vurusAni = 0.16f;
        }

        void VurusUygula()
        {
            bool vurdu = false;
            foreach (var b in DiyarOyun.O.birimler)
            {
                if (!Dusman(b) || !SaldirabilirMi(b)) continue;
                Vector3 d = b.transform.position - transform.position; d.y = 0;
                float men = 2.9f + (b is Canavar c && c.tur == CanavarTur.Oni ? 1.6f : 0);
                if (d.magnitude > men) continue;
                if (Vector3.Angle(transform.forward, d) > 75 && d.magnitude > 1.0f) continue;
                b.Hasar(HasarHesap(saldiri, b.savunma, kombo == 2 ? 1.5f : 1f, Kritik, out bool kr), this, kr);
                if (secili == null) secili = b;
                vurdu = true;
            }
            if (vurdu) DiyarOyun.O.kamera.Sars(0.08f);
        }

        void BeceriKullan(int i)
        {
            var b = beceriler[i];
            var ui = DiyarOyun.O.ui;
            if (k.seviye < b.seviye) { ui.Yaz(b.ad + " " + b.seviye + ". seviyede açılır.", Color.gray); return; }
            if (b.sayac > 0) return;
            if (mp < b.mp) { ui.Yaz("Yeterli ruh (MP) yok.", new Color(0.5f, 0.7f, 1f)); return; }
            mp -= b.mp;
            b.sayac = b.bekleme;
            var oyun = DiyarOyun.O;
            switch (i)
            {
                case 0:
                    figur.Saldir(1, 0.45f);
                    Efekt.Halka(transform.position, 4.2f, b.renk);
                    foreach (var h in oyun.birimler)
                        if (Dusman(h) && SaldirabilirMi(h) && Vector3.Distance(h.transform.position, transform.position) < 4.4f)
                            h.Hasar(HasarHesap(saldiri, h.savunma, 1.8f + k.zeka * 0.02f, Kritik, out bool kr), this, kr);
                    oyun.kamera.Sars(0.15f);
                    break;
                case 1:
                    hamleYon = transform.forward;
                    if (secili != null && Dusman(secili) && Vector3.Distance(secili.transform.position, transform.position) < 10)
                    {
                        hamleYon = secili.transform.position - transform.position; hamleYon.y = 0; hamleYon.Normalize();
                        transform.rotation = Quaternion.LookRotation(hamleYon);
                    }
                    hamleSure = 0.26f;
                    hamleVurulan.Clear();
                    figur.Saldir(0, 0.3f);
                    Efekt.Toz(transform.position, new Color(0.6f, 0.55f, 0.45f));
                    break;
                case 2:
                    narasBitis = Time.time + 15;
                    Efekt.Sutun(transform.position, b.renk);
                    ui.Yaz("Savaş Narası! Saldırı +%35 (15 sn)", b.renk);
                    break;
                case 3:
                    figur.Saldir(2, 0.5f);
                    Efekt.Nefes(transform.position + Vector3.up * 1.4f + transform.forward * 0.8f, transform.forward, 7);
                    foreach (var h in oyun.birimler)
                    {
                        if (!Dusman(h) || !SaldirabilirMi(h)) continue;
                        Vector3 d = h.transform.position - transform.position; d.y = 0;
                        if (d.magnitude < 7.5f && Vector3.Angle(transform.forward, d) < 35)
                            h.Hasar(HasarHesap(saldiri, h.savunma, 3.0f + k.zeka * 0.04f, Kritik, out bool kr), this, kr);
                    }
                    oyun.kamera.Sars(0.2f);
                    break;
            }
        }

        public void IksirIc(string id)
        {
            var ui = DiyarOyun.O.ui;
            if (iksirSayac > 0) return;
            if (!canta.Harca(id, 1)) { ui.Yaz(Esyalar.Al(id).ad + " kalmadı.", Color.gray); return; }
            iksirSayac = 1.2f;
            if (id == "iksir_k") { can = Mathf.Min(maxCan, can + Mathf.RoundToInt(maxCan * 0.4f)); Efekt.Sutun(transform.position, new Color(1, 0.3f, 0.3f)); }
            else { mp = Mathf.Min(maxMp, mp + Mathf.RoundToInt(maxMp * 0.5f)); Efekt.Sutun(transform.position, new Color(0.3f, 0.5f, 1f)); }
        }

        void HedefDegistir()
        {
            Birim en = null; float ed = 25;
            foreach (var b in DiyarOyun.O.birimler)
            {
                if (!Dusman(b) || b == secili) continue;
                float d = Vector3.Distance(b.transform.position, transform.position);
                if (d < ed) { ed = d; en = b; }
            }
            if (en != null) secili = en;
        }

        public void Kanal(string ad, float sure, System.Action bitti)
        {
            kanalAd = ad; kanalSure = kanalToplam = sure; kanalBitti = bitti;
        }

        void KanalIptal() { kanalSure = 0; kanalBitti = null; }

        protected override void VurulduTepki(Birim kaynak)
        {
            if (kanalSure > 0) KanalIptal();
            if (secili == null) secili = kaynak;
            DiyarOyun.O.kamera.Sars(0.06f);
        }

        protected override void Ol(Birim katil)
        {
            base.Ol(katil);
            olumZamani = Time.time;
            int kayip = Mathf.RoundToInt(Gereken(k.seviye) * 0.03f);
            k.tp = Mathf.Max(0, k.tp - kayip);
            DiyarOyun.O.ui.Duyuru("Yenildin...", new Color(0.9f, 0.3f, 0.3f));
            DiyarOyun.O.ui.Yaz("Köyde uyanacaksın. -" + kayip + " TP", new Color(0.9f, 0.4f, 0.4f));
        }

        void Canlan()
        {
            olu = false;
            can = maxCan / 2; mp = maxMp / 2;
            cc.enabled = false;
            transform.position = Dunya.Yere(Dunya.Koy + new Vector3(0, 0, -6)) + Vector3.up * 0.2f;
            cc.enabled = true;
            figur.Diril();
            secili = null;
        }
    }

    public class Kamera : MonoBehaviour
    {
        public Transform hedef;
        public float yaw = 0, pitch = 22, mesafe = 9;
        float sarsinti;
        Camera cam;

        void Awake() { cam = GetComponent<Camera>(); }

        public void Sars(float m) { sarsinti = Mathf.Max(sarsinti, m); }

        void LateUpdate()
        {
            if (hedef == null) return;
            var ui = DiyarOyun.O != null ? DiyarOyun.O.ui : null;
            var fare = Mouse.current;
            if (fare != null)
            {
                if (fare.rightButton.isPressed)
                {
                    Vector2 d = fare.delta.ReadValue();
                    yaw += d.x * 0.22f;
                    pitch = Mathf.Clamp(pitch - d.y * 0.18f, 5, 75);
                }
                float t = fare.scroll.ReadValue().y;
                if (Mathf.Abs(t) > 0.01f && (ui == null || !ui.FareArayuzde)) mesafe = Mathf.Clamp(mesafe - Mathf.Sign(t) * 1.1f, 3.5f, 22);
            }
            var kb = Keyboard.current;
            if (kb != null && !(ui != null && ui.PanelAcik))
            {
                if (kb[Key.LeftArrow].isPressed) yaw -= 90 * Time.deltaTime;
                if (kb[Key.RightArrow].isPressed) yaw += 90 * Time.deltaTime;
            }
            Vector3 odak = hedef.position + Vector3.up * 1.6f;
            Quaternion q = Quaternion.Euler(pitch, yaw, 0);
            float m = mesafe;
            var hits = Physics.SphereCastAll(odak, 0.3f, q * Vector3.back, mesafe, ~(1 << 2), QueryTriggerInteraction.Ignore);
            foreach (var h in hits)
                if (h.collider.GetComponentInParent<Birim>() == null && h.distance > 0.01f) m = Mathf.Min(m, h.distance);
            Vector3 p = odak + q * Vector3.back * m;
            float zemin = Dunya.Yuk(p) + 0.6f;
            if (p.y < zemin) p.y = zemin;
            if (sarsinti > 0)
            {
                p += Random.insideUnitSphere * sarsinti * 0.5f;
                sarsinti = Mathf.Max(0, sarsinti - Time.deltaTime * 1.5f);
            }
            transform.position = p;
            transform.rotation = Quaternion.LookRotation(odak - p);
        }
    }
}

// Diyar: canlılar (ortak can/hasar), canavar ve rakip krallık savaşçısı yapay zekası
using UnityEngine;

namespace Diyar
{
    public class Birim : MonoBehaviour
    {
        public string ad = "?";
        public int seviye = 1, maxCan = 100, can = 100, saldiri = 5, savunma = 0;
        public int takim; // 0 oyuncu, 1 canavar, 2 rakip krallık
        public bool olu;
        public Figur figur;
        public float sonHasarZamani = -99;
        public Color adRengi = Color.white;

        public virtual bool Dusman(Birim b) => b != null && b != this && !b.olu && b.takim != takim;

        public virtual void Hasar(int miktar, Birim kaynak, bool kritik)
        {
            if (olu) return;
            miktar = Mathf.Max(1, miktar);
            can -= miktar;
            sonHasarZamani = Time.time;
            var ui = DiyarOyun.O != null ? DiyarOyun.O.ui : null;
            if (ui != null)
            {
                Color c = takim == 0 ? new Color(1f, 0.35f, 0.3f) : (kritik ? new Color(1f, 0.8f, 0.2f) : Color.white);
                ui.SayiGoster(transform.position + Vector3.up * (figur != null ? figur.boy : 2f), (kritik ? "!" : "") + miktar, c, kritik ? 1.5f : 1f);
            }
            Efekt.Kivilcim(transform.position + Vector3.up * (figur != null ? figur.boy * 0.6f : 1.2f), takim == 1 && figur != null && figur.tip == FigurTipi.Golem ? new Color(0.9f, 0.7f, 0.4f) : new Color(1f, 0.3f, 0.2f), kritik ? 22 : 12);
            if (can <= 0) { can = 0; Ol(kaynak); }
            else VurulduTepki(kaynak);
        }

        protected virtual void VurulduTepki(Birim kaynak) { }

        protected virtual void Ol(Birim katil)
        {
            olu = true;
            if (figur != null) figur.Ol();
        }

        public static int HasarHesap(int saldiri, int savunma, float carpan, float kritikSans, out bool kritik)
        {
            kritik = Random.value < kritikSans;
            float h = saldiri * carpan * Random.Range(0.88f, 1.12f) - savunma * 0.55f;
            if (kritik) h *= 1.9f;
            return Mathf.Max(1, Mathf.RoundToInt(h));
        }

        protected void Yuz(Vector3 hedef, float dt, float hiz = 10f)
        {
            Vector3 d = hedef - transform.position; d.y = 0;
            if (d.sqrMagnitude < 0.001f) return;
            transform.rotation = Quaternion.Slerp(transform.rotation, Quaternion.LookRotation(d), dt * hiz);
        }
    }

    public enum CanavarTur { Kurt, Haydut, Golem, Oni, Rakip }

    public class Canavar : Birim
    {
        public CanavarTur tur;
        public Vector3 dogusYeri;
        public float gorus = 11, takipSiniri = 32, menzil = 2.2f, hiz = 3.4f, saldiriAraligi = 1.6f;
        public int tp, akceMin, akceMax;
        Birim hedef;
        Vector3 gezHedef;
        float bekle, saldiriSayac, olumZamani, dirilmeSure = 22, hareketHizi, ozelSayac;
        float vurusAni = -1;
        CapsuleCollider kapsul;

        public static Canavar Olustur(CanavarTur tur, int seviye, Vector3 yer, Transform ebeveyn, string ozelAd = null)
        {
            var g = new GameObject(tur.ToString());
            g.transform.SetParent(ebeveyn, false);
            g.transform.position = Dunya.Yere(yer);
            g.transform.rotation = Quaternion.Euler(0, Random.Range(0, 360f), 0);
            var c = g.AddComponent<Canavar>();
            c.tur = tur; c.seviye = seviye; c.dogusYeri = yer; c.takim = tur == CanavarTur.Rakip ? 2 : 1;
            float canC = 1, atkC = 1, olcek = 1;
            FigurTipi ft = FigurTipi.Kurt;
            switch (tur)
            {
                case CanavarTur.Kurt: c.ad = "Yaban Kurdu"; ft = FigurTipi.Kurt; c.hiz = 4.6f; c.gorus = 10; c.menzil = 2.0f; canC = 0.8f; atkC = 0.8f; c.adRengi = new Color(0.9f, 0.9f, 0.85f); break;
                case CanavarTur.Haydut: c.ad = "Dağ Haydudu"; ft = FigurTipi.Haydut; c.hiz = 3.6f; c.adRengi = new Color(0.95f, 0.85f, 0.7f); break;
                case CanavarTur.Golem: c.ad = "Taş Golem"; ft = FigurTipi.Golem; c.hiz = 2.6f; c.menzil = 2.6f; canC = 1.8f; atkC = 1.15f; olcek = 1.35f; c.saldiriAraligi = 2.2f; c.adRengi = new Color(0.85f, 0.8f, 0.7f); break;
                case CanavarTur.Oni: c.ad = "Kızıl Oni"; ft = FigurTipi.Oni; c.hiz = 3.4f; c.menzil = 3.6f; canC = 14f; atkC = 1.6f; olcek = 2.2f; c.gorus = 16; c.takipSiniri = 26; c.saldiriAraligi = 2.0f; c.dirilmeSure = 120; c.adRengi = new Color(1f, 0.45f, 0.3f); break;
                case CanavarTur.Rakip: c.ad = ozelAd ?? "Kızıl Sancak Askeri"; ft = FigurTipi.Rakip; c.hiz = 4.2f; c.gorus = 18; c.takipSiniri = 40; canC = 1.6f; atkC = 1.2f; c.dirilmeSure = 35; c.adRengi = new Color(1f, 0.35f, 0.3f); break;
            }
            c.maxCan = c.can = Mathf.RoundToInt((45 + seviye * 30) * canC);
            c.saldiri = Mathf.RoundToInt((5 + seviye * 3.2f) * atkC);
            c.savunma = Mathf.RoundToInt(seviye * 1.8f);
            c.tp = Mathf.RoundToInt((10 + seviye * 7) * (tur == CanavarTur.Oni ? 18 : canC));
            c.akceMin = 3 + seviye * 2; c.akceMax = 8 + seviye * 5;
            if (tur == CanavarTur.Oni) { c.akceMin *= 20; c.akceMax *= 25; }
            c.figur = Figur.Kur(ft, g.transform, olcek);
            c.kapsul = g.AddComponent<CapsuleCollider>();
            c.kapsul.center = new Vector3(0, c.figur.boy * 0.5f, 0);
            c.kapsul.height = c.figur.boy;
            c.kapsul.radius = tur == CanavarTur.Kurt ? 0.6f : 0.45f * olcek;
            c.gezHedef = yer;
            return c;
        }

        void Update()
        {
            float dt = Time.deltaTime;
            var oyun = DiyarOyun.O;
            if (oyun == null) return;
            if (olu)
            {
                figur.Canlandir(0, dt);
                if (Time.time - olumZamani > dirilmeSure) Diril();
                return;
            }
            hareketHizi = 0;

            // hedef seç
            if (hedef == null || hedef.olu || Vector3.Distance(transform.position, dogusYeri) > takipSiniri)
            {
                if (hedef != null && Vector3.Distance(transform.position, dogusYeri) > takipSiniri) { hedef = null; can = maxCan; }
                hedef = null;
                foreach (var b in oyun.birimler)
                {
                    if (!Dusman(b)) continue;
                    if (b.takim == 1 && takim == 2 || b.takim == 2 && takim == 1) continue; // canavarlarla rakip krallık birbirine dokunmaz
                    if (b.takim == 0 && oyun.oyuncu.koyde) continue;
                    if (Vector3.Distance(b.transform.position, transform.position) < gorus) { hedef = b; break; }
                }
            }

            if (hedef != null)
            {
                float d = Vector3.Distance(Duz(hedef.transform.position), Duz(transform.position));
                Yuz(hedef.transform.position, dt);
                if (d > menzil * 0.9f) Yuru(hedef.transform.position, hiz, dt);
                saldiriSayac -= dt;
                if (d <= menzil && saldiriSayac <= 0)
                {
                    saldiriSayac = saldiriAraligi * Random.Range(0.85f, 1.15f);
                    figur.Saldir(tur == CanavarTur.Oni ? 2 : Random.Range(0, 3), tur == CanavarTur.Golem ? 0.6f : 0.42f);
                    vurusAni = tur == CanavarTur.Golem ? 0.35f : 0.22f;
                }
                if (vurusAni >= 0)
                {
                    vurusAni -= dt;
                    if (vurusAni < 0 && hedef != null && Vector3.Distance(Duz(hedef.transform.position), Duz(transform.position)) <= menzil + 0.6f)
                    {
                        int h = HasarHesap(saldiri, hedef.savunma, 1f, 0.05f, out bool kr);
                        hedef.Hasar(h, this, kr);
                    }
                }
                // oni: yere vurma (alan saldırısı)
                if (tur == CanavarTur.Oni)
                {
                    ozelSayac += dt;
                    if (ozelSayac > 9)
                    {
                        ozelSayac = 0;
                        figur.Saldir(2, 0.7f);
                        Efekt.Halka(transform.position, 7, new Color(1, 0.4f, 0.15f));
                        foreach (var b in oyun.birimler)
                            if (Dusman(b) && b.takim != 1 && Vector3.Distance(b.transform.position, transform.position) < 7.5f)
                                b.Hasar(HasarHesap(saldiri, b.savunma, 1.8f, 0, out _), this, false);
                    }
                }
            }
            else
            {
                // eve dön ya da gez
                if (Vector3.Distance(Duz(transform.position), Duz(dogusYeri)) > 14) { Yuru(dogusYeri, hiz, dt); Yuz(dogusYeri, dt); }
                else
                {
                    bekle -= dt;
                    if (bekle <= 0)
                    {
                        bekle = Random.Range(3f, 8f);
                        gezHedef = dogusYeri + new Vector3(Random.Range(-9f, 9f), 0, Random.Range(-9f, 9f));
                    }
                    if (Vector3.Distance(Duz(transform.position), Duz(gezHedef)) > 1f) { Yuru(gezHedef, hiz * 0.35f, dt); Yuz(gezHedef, dt, 4); }
                }
                if (can < maxCan && Time.time - sonHasarZamani > 5) can = Mathf.Min(maxCan, can + Mathf.CeilToInt(maxCan * 0.1f * dt * 3));
            }
            figur.Canlandir(hareketHizi, dt);
        }

        static Vector3 Duz(Vector3 v) { v.y = 0; return v; }

        void Yuru(Vector3 hedefYer, float h, float dt)
        {
            Vector3 d = Duz(hedefYer) - Duz(transform.position);
            if (d.magnitude < 0.05f) return;
            Vector3 adim = d.normalized * h * dt;
            // diğer birimlerden ayrış
            foreach (var b in DiyarOyun.O.birimler)
            {
                if (b == this || b.olu) continue;
                Vector3 f = Duz(transform.position) - Duz(b.transform.position);
                float m = f.magnitude;
                if (m < 1.2f && m > 0.01f) adim += f.normalized * (1.2f - m) * dt * 3;
            }
            Vector3 yeni = transform.position + adim;
            yeni.y = Dunya.Yuk(yeni);
            if (yeni.y < Dunya.SU - 1f) return;
            transform.position = yeni;
            hareketHizi = h;
        }

        protected override void VurulduTepki(Birim kaynak)
        {
            if (kaynak != null && (hedef == null || hedef.olu)) hedef = kaynak;
            // sürü: yakındaki aynı türler de saldırır
            foreach (var b in DiyarOyun.O.birimler)
                if (b is Canavar c && c != this && !c.olu && c.tur == tur && c.hedef == null && Vector3.Distance(c.transform.position, transform.position) < 12)
                    c.hedef = kaynak;
        }

        protected override void Ol(Birim katil)
        {
            base.Ol(katil);
            olumZamani = Time.time;
            kapsul.enabled = false;
            hedef = null;
            DiyarOyun.O.CanavarOldu(this, katil);
        }

        void Diril()
        {
            olu = false;
            can = maxCan;
            transform.position = Dunya.Yere(dogusYeri + new Vector3(Random.Range(-5f, 5f), 0, Random.Range(-5f, 5f)));
            figur.Diril();
            kapsul.enabled = true;
            Efekt.Toz(transform.position, new Color(0.6f, 0.55f, 0.5f));
        }
    }
}

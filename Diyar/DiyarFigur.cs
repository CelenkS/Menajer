// Diyar: geçici figürler (gerçek 3D modeller gelene kadar) ve kodla animasyon
using UnityEngine;

namespace Diyar
{
    public enum FigurTipi { Savasci, Kurt, Haydut, Golem, Oni, Rakip, Koylu }

    public class Figur : MonoBehaviour
    {
        public FigurTipi tip;
        public Transform govde, bas, kolS, kolG, bacakS, bacakG, silah, silahUc;
        public Transform[] ayaklar; // dört ayaklılar için
        public float boy = 1.8f;
        float adim, saldiriT = -1, saldiriSure = 0.45f, olumT = -1, dusmeT;
        int saldiriTuru;
        public TrailRenderer iz;

        public void Saldir(int tur = 0, float sure = 0.45f)
        {
            saldiriT = 0; saldiriSure = sure; saldiriTuru = tur;
            if (iz != null) iz.emitting = true;
        }

        public void Ol() { olumT = 0; }
        public void Diril() { olumT = -1; transform.localRotation = Quaternion.identity; transform.localPosition = Vector3.zero; }

        // ---------- Higgsfield modeli (iskeletli GLB) ----------
        public Animation anim;
        string sonKlip;

        void Oynat(string ad, float gecis = 0.15f, float hizCarpan = 1f)
        {
            if (anim == null || anim.GetClip(ad) == null) return;
            anim[ad].speed = hizCarpan;
            if (sonKlip == ad && anim.IsPlaying(ad)) return;
            anim.CrossFade(ad, gecis);
            sonKlip = ad;
        }

        void ModelCanlandir(float hiz, float dt)
        {
            if (saldiriT >= 0)
            {
                if (saldiriT == 0 && anim.GetClip("vur") != null)
                {
                    anim["vur"].speed = 1.53f / Mathf.Max(0.2f, saldiriSure * 1.6f);
                    anim["vur"].time = 0.25f;
                    anim.CrossFade("vur", 0.06f); sonKlip = "vur";
                }
                saldiriT += dt;
                if (saldiriT >= saldiriSure * 1.4f) { saldiriT = -1; if (iz != null) iz.emitting = false; }
                return;
            }
            if (hiz > 0.4f) Oynat("kos", 0.15f, Mathf.Clamp(hiz / 6.5f, 0.55f, 1.3f));
            else Oynat("bekle", 0.25f);
        }

        static Figur ModelKur(string ad, Transform kok, Figur f)
        {
            var pf = Resources.Load<GameObject>("Modeller/" + ad);
            if (pf == null) return null;
            var m = Object.Instantiate(pf, kok, false);
            m.name = "Model";
            foreach (var c in m.GetComponentsInChildren<Collider>()) { if (Application.isPlaying) Object.Destroy(c); else Object.DestroyImmediate(c); }
            foreach (var r in m.GetComponentsInChildren<Renderer>())
            {
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
                if (r is SkinnedMeshRenderer sk) sk.updateWhenOffscreen = true;
                foreach (var mat in r.sharedMaterials)
                    if (mat != null && mat.HasProperty("_EmissionColor")) mat.SetColor("_EmissionColor", Color.black);
            }
            var a = m.GetComponentInChildren<Animation>();
            if (a == null) a = m.AddComponent<Animation>();
            a.playAutomatically = false;
            void Ekle(string dosya, string anahtar)
            {
                foreach (var k in Resources.LoadAll<AnimationClip>("Modeller/" + dosya))
                {
                    if (k == null) continue;
                    k.legacy = true;
                    if (anahtar != "vur") k.wrapMode = WrapMode.Loop;
                    a.AddClip(k, anahtar);
                    break;
                }
            }
            Ekle(ad, "vur");
            Ekle(ad + "_bekle", "bekle");
            Ekle(ad + "_kos", "kos");
            if (a.GetClip("vur") != null) a["vur"].wrapMode = WrapMode.Once;
            f.anim = a;
            // kılıç izi sağ ele
            foreach (var t in m.GetComponentsInChildren<Transform>())
                if (t.name == "RightHand") { f.silahUc = t; break; }
            if (Application.isPlaying) { if (a.GetClip("bekle") != null) a.Play("bekle"); }
            else { var k = a.GetClip("bekle") ?? a.GetClip("vur"); if (k != null) k.SampleAnimation(m, 0.4f); }
            return f;
        }

        public void Canlandir(float hiz, float dt)
        {
            if (anim != null && olumT < 0) { ModelCanlandir(hiz, dt); return; }
            if (olumT >= 0)
            {
                olumT += dt;
                float k = Mathf.Clamp01(olumT / 0.5f);
                transform.localRotation = Quaternion.Euler(-85 * k, 0, 0);
                transform.localPosition = new Vector3(0, -Mathf.Max(0, olumT - 2.5f) * 0.6f, 0);
                return;
            }
            adim += dt * (2.2f + hiz * 1.6f);
            float salinim = Mathf.Clamp01(hiz / 4f);
            float s = Mathf.Sin(adim * 2.2f) * 45f * salinim;
            if (ayaklar != null && ayaklar.Length == 4)
            {
                ayaklar[0].localRotation = Quaternion.Euler(s, 0, 0);
                ayaklar[3].localRotation = Quaternion.Euler(s, 0, 0);
                ayaklar[1].localRotation = Quaternion.Euler(-s, 0, 0);
                ayaklar[2].localRotation = Quaternion.Euler(-s, 0, 0);
                if (govde != null) govde.localPosition = new Vector3(0, govde.localPosition.y, 0) + Vector3.up * Mathf.Abs(Mathf.Sin(adim * 2.2f)) * 0.05f * salinim;
            }
            else
            {
                if (bacakS != null) bacakS.localRotation = Quaternion.Euler(s, 0, 0);
                if (bacakG != null) bacakG.localRotation = Quaternion.Euler(-s, 0, 0);
                if (kolG != null) kolG.localRotation = Quaternion.Euler(s * 0.7f, 0, 6);
            }
            if (bas != null && govde != null && ayaklar == null)
                bas.localRotation = Quaternion.Euler(Mathf.Sin(adim) * 2, 0, 0);

            // nefes
            if (govde != null && ayaklar == null)
                govde.localScale = new Vector3(govde.localScale.x, govde.localScale.y, govde.localScale.z);

            // sağ kol: saldırı
            if (saldiriT >= 0)
            {
                saldiriT += dt;
                float k = Mathf.Clamp01(saldiriT / saldiriSure);
                if (kolS != null)
                {
                    Quaternion q;
                    if (saldiriTuru == 1) // yatay savuruş
                        q = Quaternion.Euler(-80, Mathf.Lerp(-110, 90, Kolay(k)), 0);
                    else if (saldiriTuru == 2) // yukarıdan aşağı
                        q = Quaternion.Euler(Mathf.Lerp(-170, 20, Kolay(k)), 0, 0);
                    else // çapraz
                        q = Quaternion.Euler(Mathf.Lerp(-150, 10, Kolay(k)), Mathf.Lerp(-40, 40, k), 0);
                    kolS.localRotation = q;
                }
                if (ayaklar != null && govde != null) // kurt atılması
                    govde.localRotation = Quaternion.Euler(-Mathf.Sin(k * Mathf.PI) * 18, 0, 0);
                if (k >= 1)
                {
                    saldiriT = -1;
                    if (iz != null) iz.emitting = false;
                }
            }
            else if (kolS != null)
            {
                kolS.localRotation = Quaternion.Slerp(kolS.localRotation, Quaternion.Euler(-s * 0.6f - 8, 0, -6), dt * 10);
            }
        }

        static float Kolay(float k) => 1 - (1 - k) * (1 - k) * (1 - k);

        // ---------- kurucular ----------
        static Transform Bos(string ad, Transform p, Vector3 yer)
        {
            var g = new GameObject(ad).transform;
            g.SetParent(p, false);
            g.localPosition = yer;
            return g;
        }

        static GameObject P(PrimitiveType t, Transform p, Vector3 yer, Vector3 olcek, Color c, float parlak = 0.25f, float metal = 0f, Vector3 aci = default)
            => Y.Parca(t, p, yer, olcek, Y.Mat(c, parlak, metal), aci);

        public static Figur Kur(FigurTipi tip, Transform ebeveyn, float olcek = 1f)
        {
            var kok = new GameObject("Figur").transform;
            kok.SetParent(ebeveyn, false);
            var f = kok.gameObject.AddComponent<Figur>();
            f.tip = tip;
            if (tip == FigurTipi.Savasci && ModelKur("kahraman", kok, f) != null)
            {
                kok.localScale = Vector3.one * olcek;
                f.boy *= olcek;
                return f;
            }
            switch (tip)
            {
                case FigurTipi.Kurt: Kurt(f, kok); break;
                case FigurTipi.Golem: Insan(f, kok, new Color(0.42f, 0.4f, 0.38f), new Color(0.35f, 0.33f, 0.3f), new Color(0.3f, 0.29f, 0.27f), 1.45f, 0, true); break;
                case FigurTipi.Oni: Insan(f, kok, new Color(0.62f, 0.12f, 0.08f), new Color(0.18f, 0.12f, 0.1f), new Color(0.7f, 0.15f, 0.1f), 1.0f, 2, false); break;
                case FigurTipi.Haydut: Insan(f, kok, new Color(0.22f, 0.2f, 0.18f), new Color(0.3f, 0.22f, 0.14f), new Color(0.82f, 0.66f, 0.52f), 1.0f, 1, false); break;
                case FigurTipi.Rakip: Insan(f, kok, new Color(0.55f, 0.08f, 0.08f), new Color(0.2f, 0.14f, 0.12f), new Color(0.82f, 0.66f, 0.52f), 1.0f, 3, false); break;
                case FigurTipi.Koylu: Insan(f, kok, new Color(0.35f, 0.42f, 0.5f), new Color(0.3f, 0.26f, 0.2f), new Color(0.84f, 0.68f, 0.54f), 1.0f, -1, false); break;
                default: Insan(f, kok, new Color(0.14f, 0.28f, 0.5f), new Color(0.2f, 0.18f, 0.16f), new Color(0.84f, 0.68f, 0.54f), 1.0f, 0, false); break;
            }
            kok.localScale = Vector3.one * olcek;
            f.boy *= olcek;
            return f;
        }

        static void Insan(Figur f, Transform k, Color zirh, Color pantolon, Color ten, float kalin, int silahTur, bool tas)
        {
            Color altin = new Color(0.85f, 0.65f, 0.25f);
            float z = kalin;
            f.govde = Bos("govde", k, new Vector3(0, 1.0f, 0));
            P(PrimitiveType.Cube, f.govde, new Vector3(0, 0.28f, 0), new Vector3(0.52f * z, 0.6f, 0.3f * z), zirh, tas ? 0.05f : 0.45f, tas ? 0 : 0.35f);
            P(PrimitiveType.Cube, f.govde, new Vector3(0, -0.04f, 0), new Vector3(0.48f * z, 0.12f, 0.32f * z), tas ? zirh * 0.8f : altin, 0.6f, 0.7f);
            // omuzluk
            P(PrimitiveType.Sphere, f.govde, new Vector3(-0.32f * z, 0.52f, 0), new Vector3(0.26f, 0.2f, 0.3f) * z, zirh * 0.85f, 0.5f, 0.4f);
            P(PrimitiveType.Sphere, f.govde, new Vector3(0.32f * z, 0.52f, 0), new Vector3(0.26f, 0.2f, 0.3f) * z, zirh * 0.85f, 0.5f, 0.4f);
            f.bas = Bos("bas", f.govde, new Vector3(0, 0.72f, 0));
            P(PrimitiveType.Sphere, f.bas, new Vector3(0, 0.12f, 0), new Vector3(0.28f, 0.32f, 0.28f) * z, ten, 0.3f);
            if (!tas)
            {
                // saç topuzu / miğfer
                P(PrimitiveType.Sphere, f.bas, new Vector3(0, 0.24f, -0.03f), new Vector3(0.3f, 0.2f, 0.3f), new Color(0.08f, 0.07f, 0.07f), 0.3f);
                P(PrimitiveType.Sphere, f.bas, new Vector3(0, 0.33f, -0.1f), new Vector3(0.12f, 0.12f, 0.12f), new Color(0.08f, 0.07f, 0.07f), 0.3f);
                // gözler
                P(PrimitiveType.Sphere, f.bas, new Vector3(-0.06f, 0.14f, 0.13f), new Vector3(0.04f, 0.03f, 0.02f), Color.black, 0.8f);
                P(PrimitiveType.Sphere, f.bas, new Vector3(0.06f, 0.14f, 0.13f), new Vector3(0.04f, 0.03f, 0.02f), Color.black, 0.8f);
            }
            else
            {
                P(PrimitiveType.Sphere, f.bas, new Vector3(-0.07f, 0.14f, 0.13f), new Vector3(0.06f, 0.04f, 0.03f), Color.black, 0, 0);
                var g1 = P(PrimitiveType.Sphere, f.bas, new Vector3(-0.07f, 0.14f, 0.14f), new Vector3(0.05f, 0.03f, 0.02f), new Color(1, 0.5f, 0.1f));
                g1.GetComponent<MeshRenderer>().sharedMaterial = Y.Mat(new Color(1, 0.5f, 0.1f), 0, 0, new Color(4, 1.6f, 0.2f));
                var g2 = P(PrimitiveType.Sphere, f.bas, new Vector3(0.07f, 0.14f, 0.14f), new Vector3(0.05f, 0.03f, 0.02f), new Color(1, 0.5f, 0.1f));
                g2.GetComponent<MeshRenderer>().sharedMaterial = g1.GetComponent<MeshRenderer>().sharedMaterial;
            }
            if (silahTur == 2) // oni boynuzları
            {
                P(PrimitiveType.Capsule, f.bas, new Vector3(-0.12f, 0.36f, 0.02f), new Vector3(0.06f, 0.14f, 0.06f), new Color(0.92f, 0.88f, 0.75f), 0.4f, 0, new Vector3(0, 0, 25));
                P(PrimitiveType.Capsule, f.bas, new Vector3(0.12f, 0.36f, 0.02f), new Vector3(0.06f, 0.14f, 0.06f), new Color(0.92f, 0.88f, 0.75f), 0.4f, 0, new Vector3(0, 0, -25));
            }
            if (silahTur == 1) // haydut maskesi
                P(PrimitiveType.Cube, f.bas, new Vector3(0, 0.05f, 0.1f), new Vector3(0.3f, 0.1f, 0.12f), new Color(0.12f, 0.1f, 0.1f), 0.1f);

            // kollar (omuzdan dönüyor)
            f.kolS = Bos("kolS", f.govde, new Vector3(0.36f * z, 0.5f, 0));
            P(PrimitiveType.Capsule, f.kolS, new Vector3(0, -0.3f, 0), new Vector3(0.15f * z, 0.3f, 0.15f * z), zirh * 0.9f, 0.4f, 0.3f);
            P(PrimitiveType.Sphere, f.kolS, new Vector3(0, -0.62f, 0), new Vector3(0.13f, 0.13f, 0.13f) * z, ten, 0.3f);
            f.kolG = Bos("kolG", f.govde, new Vector3(-0.36f * z, 0.5f, 0));
            P(PrimitiveType.Capsule, f.kolG, new Vector3(0, -0.3f, 0), new Vector3(0.15f * z, 0.3f, 0.15f * z), zirh * 0.9f, 0.4f, 0.3f);
            P(PrimitiveType.Sphere, f.kolG, new Vector3(0, -0.62f, 0), new Vector3(0.13f, 0.13f, 0.13f) * z, ten, 0.3f);
            // bacaklar
            f.bacakS = Bos("bacakS", k, new Vector3(0.13f * z, 0.92f, 0));
            P(PrimitiveType.Capsule, f.bacakS, new Vector3(0, -0.44f, 0), new Vector3(0.18f * z, 0.44f, 0.18f * z), pantolon, 0.2f);
            P(PrimitiveType.Cube, f.bacakS, new Vector3(0, -0.86f, 0.05f), new Vector3(0.16f, 0.1f, 0.28f) * z, new Color(0.12f, 0.09f, 0.07f), 0.3f);
            f.bacakG = Bos("bacakG", k, new Vector3(-0.13f * z, 0.92f, 0));
            P(PrimitiveType.Capsule, f.bacakG, new Vector3(0, -0.44f, 0), new Vector3(0.18f * z, 0.44f, 0.18f * z), pantolon, 0.2f);
            P(PrimitiveType.Cube, f.bacakG, new Vector3(0, -0.86f, 0.05f), new Vector3(0.16f, 0.1f, 0.28f) * z, new Color(0.12f, 0.09f, 0.07f), 0.3f);

            // silah sağ elde
            if (silahTur >= 0 && !tas)
            {
                f.silah = Bos("silah", f.kolS, new Vector3(0, -0.64f, 0.02f));
                f.silah.localRotation = Quaternion.Euler(90, 0, 0);
                if (silahTur == 2) // gürz
                {
                    P(PrimitiveType.Cylinder, f.silah, new Vector3(0, 0.55f, 0), new Vector3(0.07f, 0.55f, 0.07f), new Color(0.25f, 0.16f, 0.1f), 0.2f);
                    P(PrimitiveType.Capsule, f.silah, new Vector3(0, 1.15f, 0), new Vector3(0.24f, 0.35f, 0.24f), new Color(0.2f, 0.18f, 0.17f), 0.5f, 0.7f);
                    f.silahUc = Bos("uc", f.silah, new Vector3(0, 1.35f, 0));
                }
                else
                {
                    P(PrimitiveType.Cylinder, f.silah, new Vector3(0, 0.05f, 0), new Vector3(0.05f, 0.12f, 0.05f), new Color(0.2f, 0.1f, 0.08f), 0.2f);
                    P(PrimitiveType.Cube, f.silah, new Vector3(0, 0.19f, 0), new Vector3(0.26f, 0.04f, 0.07f), altin, 0.7f, 0.9f);
                    P(PrimitiveType.Cube, f.silah, new Vector3(0, 0.75f, 0), new Vector3(0.07f, 1.05f, 0.018f), new Color(0.82f, 0.85f, 0.9f), 0.85f, 1f);
                    f.silahUc = Bos("uc", f.silah, new Vector3(0, 1.25f, 0));
                }
            }
            else if (tas) // golem: kaya yumruklar
            {
                P(PrimitiveType.Sphere, f.kolS, new Vector3(0, -0.66f, 0), new Vector3(0.3f, 0.3f, 0.3f), zirh * 0.9f, 0.05f);
                P(PrimitiveType.Sphere, f.kolG, new Vector3(0, -0.66f, 0), new Vector3(0.3f, 0.3f, 0.3f), zirh * 0.9f, 0.05f);
                f.silahUc = Bos("uc", f.kolS, new Vector3(0, -0.7f, 0));
            }
            if (f.silahUc != null && Application.isPlaying)
            {
                var iz = f.silahUc.gameObject.AddComponent<TrailRenderer>();
                iz.time = 0.16f;
                iz.minVertexDistance = 0.05f;
                iz.widthMultiplier = 0.35f;
                iz.widthCurve = new AnimationCurve(new Keyframe(0, 1), new Keyframe(1, 0));
                iz.sharedMaterial = Y.Parcacik(true);
                var gr = new Gradient();
                Color ic = silahTur == 3 ? new Color(1f, 0.35f, 0.25f) : new Color(0.75f, 0.9f, 1f);
                gr.SetKeys(new[] { new GradientColorKey(ic, 0), new GradientColorKey(ic, 1) }, new[] { new GradientAlphaKey(0.8f, 0), new GradientAlphaKey(0, 1) });
                iz.colorGradient = gr;
                iz.emitting = false;
                iz.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                f.iz = iz;
            }
            f.boy = 1.95f;
        }

        static void Kurt(Figur f, Transform k)
        {
            Color kurk = new Color(0.36f, 0.33f, 0.3f), koyu = new Color(0.2f, 0.18f, 0.17f), acik = new Color(0.62f, 0.58f, 0.52f);
            f.govde = Bos("govde", k, new Vector3(0, 0.72f, 0));
            P(PrimitiveType.Capsule, f.govde, Vector3.zero, new Vector3(0.48f, 0.62f, 0.5f), kurk, 0.15f, 0, new Vector3(90, 0, 0));
            P(PrimitiveType.Sphere, f.govde, new Vector3(0, 0.1f, 0.38f), new Vector3(0.5f, 0.5f, 0.45f), acik, 0.15f);
            f.bas = Bos("bas", f.govde, new Vector3(0, 0.22f, 0.62f));
            P(PrimitiveType.Sphere, f.bas, Vector3.zero, new Vector3(0.34f, 0.32f, 0.38f), kurk, 0.15f);
            P(PrimitiveType.Cube, f.bas, new Vector3(0, -0.06f, 0.24f), new Vector3(0.16f, 0.14f, 0.28f), acik, 0.15f);
            P(PrimitiveType.Sphere, f.bas, new Vector3(0, -0.02f, 0.39f), new Vector3(0.07f, 0.06f, 0.06f), Color.black, 0.8f);
            P(PrimitiveType.Cube, f.bas, new Vector3(-0.1f, 0.2f, -0.02f), new Vector3(0.07f, 0.16f, 0.05f), koyu, 0.1f, 0, new Vector3(0, 0, 15));
            P(PrimitiveType.Cube, f.bas, new Vector3(0.1f, 0.2f, -0.02f), new Vector3(0.07f, 0.16f, 0.05f), koyu, 0.1f, 0, new Vector3(0, 0, -15));
            var goz = Y.Mat(new Color(1, 0.8f, 0.2f), 0.6f, 0, new Color(2.5f, 1.6f, 0.2f));
            Y.Parca(PrimitiveType.Sphere, f.bas, new Vector3(-0.08f, 0.06f, 0.15f), new Vector3(0.05f, 0.035f, 0.03f), goz);
            Y.Parca(PrimitiveType.Sphere, f.bas, new Vector3(0.08f, 0.06f, 0.15f), new Vector3(0.05f, 0.035f, 0.03f), goz);
            var kuyruk = Bos("kuyruk", f.govde, new Vector3(0, 0.12f, -0.6f));
            P(PrimitiveType.Capsule, kuyruk, new Vector3(0, -0.1f, -0.2f), new Vector3(0.14f, 0.3f, 0.14f), koyu, 0.1f, 0, new Vector3(-55, 0, 0));
            f.ayaklar = new Transform[4];
            Vector3[] yer = { new Vector3(-0.17f, 0.62f, 0.38f), new Vector3(0.17f, 0.62f, 0.38f), new Vector3(-0.17f, 0.62f, -0.38f), new Vector3(0.17f, 0.62f, -0.38f) };
            for (int i = 0; i < 4; i++)
            {
                f.ayaklar[i] = Bos("ayak" + i, k, yer[i]);
                P(PrimitiveType.Capsule, f.ayaklar[i], new Vector3(0, -0.31f, 0), new Vector3(0.13f, 0.32f, 0.13f), i < 2 ? acik : kurk, 0.1f);
            }
            f.silahUc = f.bas;
            f.boy = 1.2f;
        }
    }
}

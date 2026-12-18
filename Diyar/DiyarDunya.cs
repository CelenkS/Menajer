// Diyar: dünyayı kodla kurar (arazi, dokular, çimen, ağaçlar, göl, köy, kamp alanları, ışık, gökyüzü, efektler)
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Diyar
{
    public enum KaynakTur { Odun, Demir, Ot }

    public struct KaynakYeri { public KaynakTur tur; public Vector3 yer; }

    public static class Dunya
    {
        public const float BOYUT = 600f, YUKSEK = 90f, SU = 6.2f;
        public static Terrain T;
        public static Transform Kok;
        public static readonly Vector3 Koy = new Vector3(300, 0, 300);
        public static readonly Vector3 KurtAlani = new Vector3(395, 0, 385);
        public static readonly Vector3 HaydutAlani = new Vector3(180, 0, 285);
        public static readonly Vector3 GolemAlani = new Vector3(300, 0, 150);
        public static readonly Vector3 OniAlani = new Vector3(420, 0, 175);
        public static readonly Vector3 SancakAlani = new Vector3(470, 0, 330);
        public static readonly Vector3 Gol = new Vector3(205, 0, 420);
        public static Vector3 Demirci, Sifaci, Bilge, SancakTasi;
        public static readonly List<KaynakYeri> Kaynaklar = new List<KaynakYeri>();
        public static Material SuMat;

        static readonly Vector3[][] Yollar =
        {
            new[] { Koy, KurtAlani }, new[] { Koy, HaydutAlani }, new[] { Koy, GolemAlani },
            new[] { Koy, SancakAlani }, new[] { Koy, Gol }, new[] { GolemAlani, OniAlani },
        };

        public static float Yuk(Vector3 p) => T != null ? T.SampleHeight(p) + T.transform.position.y : 0;
        public static Vector3 Yere(Vector3 p) { p.y = Yuk(p); return p; }

        static float XZ(Vector3 a, Vector3 b) => Vector2.Distance(new Vector2(a.x, a.z), new Vector2(b.x, b.z));

        static float YolUzak(float x, float z)
        {
            float m = 1e9f;
            var p = new Vector2(x, z);
            foreach (var y in Yollar)
            {
                Vector2 a = new Vector2(y[0].x, y[0].z), b = new Vector2(y[1].x, y[1].z);
                // yollar hafif kıvrılsın
                Vector2 ab = b - a;
                float t = Mathf.Clamp01(Vector2.Dot(p - a, ab) / ab.sqrMagnitude);
                Vector2 dik = new Vector2(-ab.y, ab.x).normalized;
                Vector2 q = a + ab * t + dik * Mathf.Sin(t * Mathf.PI * 2.3f) * 9f * Mathf.Sin(t * Mathf.PI);
                m = Mathf.Min(m, Vector2.Distance(p, q));
            }
            return m;
        }

        // metre cinsinden yükseklik
        public static float Yukseklik(float x, float z)
        {
            float h = 8.5f + 5f * (Y.Fbm(x * 0.007f, z * 0.007f) - 0.5f) * 2f + 1.6f * Y.Fbm(x * 0.035f, z * 0.035f, 3);
            float d = Vector2.Distance(new Vector2(x, z), new Vector2(300, 300)) / 300f;
            float dag = Y.Duz(0.6f, 0.97f, d) * (34f + 30f * Y.Fbm(x * 0.012f + 5, z * 0.012f + 5));
            float sirt = Mathf.Max(0, Y.Fbm(x * 0.02f + 40, z * 0.02f + 40, 3) - 0.55f) * 30f * Y.Duz(0.35f, 0.6f, d);
            h += dag + sirt;
            // köy düzlüğü
            float dk = Vector2.Distance(new Vector2(x, z), new Vector2(Koy.x, Koy.z));
            h = Mathf.Lerp(h, 9.5f, Y.Duz(62, 38, dk));
            // kamp/arena düzlükleri
            foreach (var c in new[] { KurtAlani, HaydutAlani, GolemAlani, OniAlani, SancakAlani })
            {
                float dc = Vector2.Distance(new Vector2(x, z), new Vector2(c.x, c.z));
                float yer = 8.5f + 5f * (Y.Fbm(c.x * 0.007f, c.z * 0.007f) - 0.5f) * 2f + 1.5f;
                h = Mathf.Lerp(h, yer, Y.Duz(34, 16, dc));
            }
            // yollar düzleşsin
            float yu = YolUzak(x, z);
            h = Mathf.Lerp(h, Mathf.Min(h, 14f), Y.Duz(10, 3, yu) * 0.7f);
            // göl çanağı
            float dg = Vector2.Distance(new Vector2(x, z), new Vector2(Gol.x, Gol.z)) + (Y.Fbm(x * 0.05f, z * 0.05f) - 0.5f) * 18f;
            h = Mathf.Lerp(h, 2.5f, Y.Duz(52, 24, dg));
            return h;
        }

        public static void Kur()
        {
            var eski = GameObject.Find("Dunya");
            if (eski != null) Y.Sil(eski);
            Kok = new GameObject("Dunya").transform;
            Kaynaklar.Clear();
            Arazi();
            Isik();
            Su();
            Agaclar();
            KoyKur();
            Kamplar();
        }

        // ---------------- arazi ----------------
        static TerrainLayer Katman(Texture2D renk, Texture2D normal, float boy, float parlak)
        {
            // URP arazi: maske haritası yoksa parlaklık rengin alfa kanalından okunur
            var px = renk.GetPixels();
            for (int i = 0; i < px.Length; i++) px[i].a = parlak;
            renk.SetPixels(px);
            renk.Apply(true);
            var k = new TerrainLayer { diffuseTexture = renk, normalMapTexture = normal, tileSize = new Vector2(boy, boy), smoothness = parlak, metallic = 0, normalScale = 0.8f };
            return k;
        }

        // Higgsfield ile üretilmiş gerçekçi doku varsa onu kullan (Resources/Dokular)
        static TerrainLayer HazirKatman(string ad, float boy, float parlak, float normalGuc)
        {
            var t = Resources.Load<Texture2D>("Dokular/" + ad);
            if (t == null || !t.isReadable) return null;
            // normal haritası: parlaklıktan, 512'ye küçültülmüş örnekle
            const int n = 512;
            var h = new float[n, n];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    var c = t.GetPixelBilinear((x + 0.5f) / n, (y + 0.5f) / n);
                    h[x, y] = c.grayscale;
                }
            var maske = new Texture2D(4, 4, TextureFormat.RGBA32, false, true);
            var mp = new Color[16];
            for (int i = 0; i < 16; i++) mp[i] = new Color(0, 1, 0.5f, parlak);
            maske.SetPixels(mp); maske.Apply();
            return new TerrainLayer
            {
                diffuseTexture = t, normalMapTexture = Y.NormalDoku(h, normalGuc), maskMapTexture = maske,
                tileSize = new Vector2(boy, boy), smoothness = parlak, metallic = 0, normalScale = 0.9f,
            };
        }

        static void Arazi()
        {
            const int N = 513;
            var td = new TerrainData { heightmapResolution = N };
            td.size = new Vector3(BOYUT, YUKSEK, BOYUT);
            var h = new float[N, N];
            for (int zi = 0; zi < N; zi++)
                for (int xi = 0; xi < N; xi++)
                {
                    float x = xi * BOYUT / (N - 1), z = zi * BOYUT / (N - 1);
                    h[zi, xi] = Mathf.Clamp01(Yukseklik(x, z) / YUKSEK);
                }
            td.SetHeights(0, 0, h);

            // dokular
            const int DN = 256;
            var cimH = new float[DN, DN]; var topH = new float[DN, DN]; var kayH = new float[DN, DN]; var kumH = new float[DN, DN];
            for (int y = 0; y < DN; y++)
                for (int x = 0; x < DN; x++)
                {
                    float u = x / (float)DN, v = y / (float)DN;
                    cimH[x, y] = Y.Dosek((a, b) => Y.Fbm(a * 9, b * 9, 4), u, v);
                    topH[x, y] = Y.Dosek((a, b) => Y.Fbm(a * 7, b * 7, 4) + Mathf.Max(0, Y.Fbm(a * 30, b * 30, 2) - 0.6f) * 2.5f, u, v);
                    kayH[x, y] = Y.Dosek((a, b) => Y.Fbm(a * 5, b * 5, 5) + 0.25f * Mathf.Sin(b * 38 + Y.Fbm(a * 4, b * 4) * 9), u, v);
                    kumH[x, y] = Y.Dosek((a, b) => Y.Fbm(a * 14, b * 14, 3), u, v);
                }
            var cim = Y.Doku(DN, (u, v) =>
            {
                float n = cimH[(int)(u * DN), (int)(v * DN)];
                float m = Y.Dosek((a, b) => Y.Fbm(a * 3, b * 3, 2), u, v);
                Color c = Color.Lerp(new Color(0.24f, 0.36f, 0.12f), new Color(0.44f, 0.54f, 0.2f), n);
                return Color.Lerp(c, new Color(0.5f, 0.5f, 0.22f), Y.Duz(0.55f, 0.75f, m) * 0.5f);
            });
            var top = Y.Doku(DN, (u, v) =>
            {
                float n = topH[(int)(u * DN), (int)(v * DN)];
                return Color.Lerp(new Color(0.33f, 0.25f, 0.17f), new Color(0.55f, 0.45f, 0.33f), n);
            });
            var kay = Y.Doku(DN, (u, v) =>
            {
                float n = kayH[(int)(u * DN), (int)(v * DN)];
                return Color.Lerp(new Color(0.3f, 0.3f, 0.31f), new Color(0.6f, 0.58f, 0.55f), Mathf.Clamp01(n));
            });
            var kum = Y.Doku(DN, (u, v) =>
            {
                float n = kumH[(int)(u * DN), (int)(v * DN)];
                return Color.Lerp(new Color(0.6f, 0.54f, 0.4f), new Color(0.75f, 0.7f, 0.55f), n);
            });
            td.terrainLayers = new[]
            {
                HazirKatman("cim", 7, 0.05f, 4) ?? Katman(cim, Y.NormalDoku(cimH, 3), 9, 0.06f),
                HazirKatman("toprak", 6, 0.08f, 6) ?? Katman(top, Y.NormalDoku(topH, 5), 7, 0.1f),
                HazirKatman("kaya", 12, 0.15f, 9) ?? Katman(kay, Y.NormalDoku(kayH, 7), 14, 0.18f),
                HazirKatman("kum", 6, 0.1f, 4) ?? Katman(kum, Y.NormalDoku(kumH, 2.5f), 8, 0.12f),
            };

            // boyama
            const int AN = 512;
            td.alphamapResolution = AN;
            var al = new float[AN, AN, 4];
            for (int zi = 0; zi < AN; zi++)
                for (int xi = 0; xi < AN; xi++)
                {
                    float x = (xi + 0.5f) * BOYUT / AN, z = (zi + 0.5f) * BOYUT / AN;
                    float yuk = Yukseklik(x, z);
                    float egim = td.GetSteepness((xi + 0.5f) / AN, (zi + 0.5f) / AN);
                    float n = Y.Fbm(x * 0.08f, z * 0.08f, 3);
                    float kaya = Mathf.Max(Y.Duz(26, 38, egim + n * 8), Y.Duz(34, 46, yuk + n * 6));
                    float dg = Vector2.Distance(new Vector2(x, z), new Vector2(Gol.x, Gol.z));
                    float kumW = Y.Duz(8.6f, 6.8f, yuk) * Y.Duz(80, 50, dg);
                    float yol = Y.Duz(4.5f + n * 2f, 1.5f, YolUzak(x, z));
                    float meydan = Y.Duz(24, 18, Vector2.Distance(new Vector2(x, z), new Vector2(Koy.x, Koy.z)));
                    foreach (var c in new[] { HaydutAlani, OniAlani, SancakAlani })
                        meydan = Mathf.Max(meydan, Y.Duz(14, 8, Vector2.Distance(new Vector2(x, z), new Vector2(c.x, c.z))) * 0.8f);
                    float toprak = Mathf.Clamp01(Mathf.Max(yol, meydan) + Y.Duz(0.62f, 0.75f, n) * 0.35f);
                    float w2 = kaya, w3 = kumW * (1 - kaya), w1 = toprak * (1 - kaya) * (1 - kumW);
                    float w0 = Mathf.Max(0, 1 - w1 - w2 - w3);
                    float t = w0 + w1 + w2 + w3;
                    al[zi, xi, 0] = w0 / t; al[zi, xi, 1] = w1 / t; al[zi, xi, 2] = w2 / t; al[zi, xi, 3] = w3 / t;
                }
            td.SetAlphamaps(0, 0, al);

            // çimen
            var cimDoku = Y.Doku(128, (u, v) =>
            {
                float a = 0;
                for (int i = 0; i < 9; i++)
                {
                    float cx = 0.08f + 0.84f * Y.Hash(i, 3), boy = 0.55f + 0.45f * Y.Hash(i, 9), egim = (Y.Hash(i, 5) - 0.5f) * 0.25f;
                    if (v > boy) continue;
                    float k = v / boy;
                    float gen = 0.035f * (1 - k);
                    if (Mathf.Abs(u - (cx + egim * k * k)) < gen) a = 1;
                }
                Color c = Color.Lerp(new Color(0.2f, 0.3f, 0.08f), new Color(0.62f, 0.72f, 0.3f), v);
                c.a = a;
                return c;
            }, false, false);
            td.SetDetailResolution(AN, 16);
            td.detailPrototypes = new[]
            {
                new DetailPrototype
                {
                    prototypeTexture = cimDoku, renderMode = DetailRenderMode.GrassBillboard, usePrototypeMesh = false,
                    healthyColor = new Color(0.62f, 0.72f, 0.38f), dryColor = new Color(0.72f, 0.68f, 0.38f),
                    minWidth = 0.6f, maxWidth = 1.1f, minHeight = 0.35f, maxHeight = 0.8f, noiseSpread = 0.3f,
                }
            };
            var det = new int[AN, AN];
            for (int zi = 0; zi < AN; zi++)
                for (int xi = 0; xi < AN; xi++)
                {
                    float c = al[zi, xi, 0];
                    if (c < 0.55f) continue;
                    float x = (xi + 0.5f) * BOYUT / AN, z = (zi + 0.5f) * BOYUT / AN;
                    float n = Y.Fbm(x * 0.05f + 9, z * 0.05f + 9, 2);
                    det[zi, xi] = Mathf.RoundToInt(Mathf.Clamp01((c - 0.55f) * 2.5f) * (4 + n * 10));
                }
            td.SetDetailLayer(0, 0, 0, det);
            td.wavingGrassAmount = 0.25f;
            td.wavingGrassSpeed = 0.4f;
            td.wavingGrassStrength = 0.35f;
            td.wavingGrassTint = new Color(0.8f, 0.85f, 0.6f);

            var go = Terrain.CreateTerrainGameObject(td);
            go.name = "Arazi";
            go.transform.SetParent(Kok, false);
            T = go.GetComponent<Terrain>();
            T.materialTemplate = new Material(Shader.Find("Universal Render Pipeline/Terrain/Lit"));
            T.detailObjectDistance = 130;
            T.detailObjectDensity = 1f;
            T.heightmapPixelError = 4;
            T.basemapDistance = 400;
            T.drawInstanced = true;
        }

        // ---------------- ışık + gökyüzü + son işleme ----------------
        static void Isik()
        {
            var g = new GameObject("Gunes");
            g.transform.SetParent(Kok, false);
            g.transform.rotation = Quaternion.Euler(30, -38, 0);
            var l = g.AddComponent<Light>();
            l.type = LightType.Directional;
            l.color = new Color(1f, 0.9f, 0.76f);
            l.intensity = 1.45f;
            l.shadows = LightShadows.Soft;
            l.shadowStrength = 0.85f;
            RenderSettings.sun = l;

            var gok = new Material(Shader.Find("Skybox/Procedural"));
            gok.SetFloat("_SunSize", 0.02f);
            gok.SetFloat("_SunSizeConvergence", 10f);
            gok.SetFloat("_AtmosphereThickness", 1.05f);
            gok.SetColor("_SkyTint", new Color(0.52f, 0.6f, 0.72f));
            gok.SetColor("_GroundColor", new Color(0.62f, 0.66f, 0.7f));
            gok.SetFloat("_Exposure", 1.25f);
            RenderSettings.skybox = gok;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.56f, 0.64f, 0.78f);
            RenderSettings.ambientEquatorColor = new Color(0.5f, 0.5f, 0.45f);
            RenderSettings.ambientGroundColor = new Color(0.24f, 0.22f, 0.18f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = 0.0024f;
            RenderSettings.fogColor = new Color(0.68f, 0.74f, 0.8f);

            if (GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset urp)
            {
                urp.shadowDistance = 140;
                urp.shadowCascadeCount = 4;
            }

            var v = new GameObject("SonIsleme").AddComponent<Volume>();
            v.transform.SetParent(Kok, false);
            v.isGlobal = true;
            v.priority = 10;
            var p = ScriptableObject.CreateInstance<VolumeProfile>();
            var bl = p.Add<Bloom>(true); bl.intensity.Override(0.55f); bl.threshold.Override(1.05f); bl.scatter.Override(0.65f);
            var tm = p.Add<Tonemapping>(true); tm.mode.Override(TonemappingMode.ACES);
            var ca = p.Add<ColorAdjustments>(true); ca.postExposure.Override(0.35f); ca.contrast.Override(12f); ca.saturation.Override(9f);
            var wb = p.Add<WhiteBalance>(true); wb.temperature.Override(8f);
            var vg = p.Add<Vignette>(true); vg.intensity.Override(0.22f); vg.smoothness.Override(0.45f);
            var lg = p.Add<LiftGammaGain>(true); lg.lift.Override(new Vector4(1f, 0.98f, 1.02f, 0f));
            v.sharedProfile = p;
        }

        // ---------------- göl ----------------
        static void Su()
        {
            const int n = 128;
            var hh = new float[n, n];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                    hh[x, y] = Y.Dosek((a, b) => Y.Fbm(a * 8, b * 8, 3), x / (float)n, y / (float)n);
            var nm = Y.NormalDoku(hh, 3);
            SuMat = Y.Saydam(new Color(0.12f, 0.3f, 0.34f, 0.82f), 0.93f, nm);
            SuMat.SetTextureScale("_BumpMap", new Vector2(14, 14));
            SuMat.SetTextureScale("_BaseMap", new Vector2(14, 14));
            var su = Y.Parca(PrimitiveType.Plane, Kok, new Vector3(Gol.x, SU, Gol.z), new Vector3(13, 1, 13), SuMat);
            su.name = "Gol";
            su.GetComponent<MeshRenderer>().shadowCastingMode = ShadowCastingMode.Off;
            // nilüferler
            for (int i = 0; i < 26; i++)
            {
                float a = Y.Hash(i, 77) * Mathf.PI * 2, r = 10 + Y.Hash(i, 78) * 28;
                var p = Gol + new Vector3(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r);
                if (Yuk(p) > SU - 0.6f) continue;
                Y.Parca(PrimitiveType.Cylinder, Kok, new Vector3(p.x, SU + 0.02f, p.z), new Vector3(1.1f, 0.01f, 1.1f), Y.Mat(new Color(0.2f, 0.42f, 0.16f), 0.4f));
                if (i % 3 == 0)
                    Y.Parca(PrimitiveType.Sphere, Kok, new Vector3(p.x + 0.2f, SU + 0.12f, p.z), new Vector3(0.3f, 0.18f, 0.3f), Y.Mat(new Color(0.95f, 0.7f, 0.8f), 0.3f));
            }
        }

        // ---------------- ağaçlar ve kayalar ----------------
        static void Agaclar()
        {
            var agacKok = new GameObject("Agaclar").transform;
            agacKok.SetParent(Kok, false);
            var meshler = new Mesh[4][];
            for (int t = 0; t < 4; t++)
            {
                meshler[t] = new Mesh[3];
                for (int i = 0; i < 3; i++) meshler[t][i] = DMesh.Agac(t, 100 + t * 10 + i);
            }
            var kabuk = Y.Mat(new Color(0.28f, 0.2f, 0.15f), 0.1f);
            var yap = new[]
            {
                Y.Mat(new Color(0.12f, 0.26f, 0.15f), 0.08f, 0, null, true),
                Y.Mat(new Color(0.78f, 0.24f, 0.1f), 0.1f, 0, null, true),
                Y.Mat(new Color(0.96f, 0.68f, 0.78f), 0.1f, 0, null, true),
                Y.Mat(new Color(0.3f, 0.46f, 0.16f), 0.08f, 0, null, true),
            };
            var kiraz2 = Y.Mat(new Color(1f, 0.82f, 0.88f), 0.1f, 0, null, true);
            var sonbahar = Y.Mat(new Color(0.88f, 0.5f, 0.12f), 0.1f, 0, null, true);

            var kampMerk = new[] { KurtAlani, HaydutAlani, GolemAlani, OniAlani, SancakAlani };
            var r = new System.Random(7);
            int adet = 0;
            for (int deneme = 0; deneme < 9000 && adet < 1100; deneme++)
            {
                float x = 20 + (float)r.NextDouble() * (BOYUT - 40), z = 20 + (float)r.NextDouble() * (BOYUT - 40);
                var p = new Vector3(x, 0, z);
                float orman = Y.Fbm(x * 0.012f + 70, z * 0.012f + 70, 3);
                float dk = XZ(p, Koy);
                bool koyCevresi = dk > 48 && dk < 95;
                if (orman < 0.5f && !(koyCevresi && r.NextDouble() < 0.18)) continue;
                if (dk < 46) continue;
                if (YolUzak(x, z) < 6) continue;
                bool kampta = false;
                foreach (var c in kampMerk) if (XZ(p, c) < 22) kampta = true;
                if (kampta) continue;
                float yuk = Yukseklik(x, z);
                if (yuk < SU + 0.6f) continue;
                float egim = T.terrainData.GetSteepness(x / BOYUT, z / BOYUT);
                if (egim > 32) continue;
                int tur;
                if (yuk > 20 || orman > 0.68f) tur = 0;
                else if (koyCevresi) tur = r.NextDouble() < 0.55 ? 2 : 1;
                else tur = r.NextDouble() < 0.6 ? 3 : (r.NextDouble() < 0.5 ? 1 : 0);
                string[] modelAd = { "agac_cam", "agac_akcaagac", "agac_kiraz", "agac_cam" };
                float[] modelBoy = { 15f, 10f, 8f, 12f };
                if (Y.ModelVar(modelAd[tur]))
                {
                    float sm = 0.75f + (float)r.NextDouble() * 0.5f;
                    p.y = Yuk(p) - 0.15f;
                    var ma = Y.HazirModel(modelAd[tur], agacKok, p, (float)r.NextDouble() * 360, modelBoy[tur] * sm, false, false, 0.012f);
                    var mc = ma.AddComponent<CapsuleCollider>();
                    mc.radius = 0.45f; mc.height = 5; mc.center = new Vector3(0, 2.5f, 0);
                    adet++;
                    continue;
                }
                var mesh = meshler[tur][r.Next(3)];
                var mat = yap[tur];
                if (tur == 2 && r.NextDouble() < 0.4) mat = kiraz2;
                if (tur == 1 && r.NextDouble() < 0.4) mat = sonbahar;
                float s = 0.8f + (float)r.NextDouble() * 0.55f;
                p.y = Yuk(p) - 0.2f;
                var g = Y.MeshNesne("Agac", mesh, new[] { kabuk, mat }, agacKok, p, Quaternion.Euler(0, (float)r.NextDouble() * 360, 0), Vector3.one * s);
                var cc = g.AddComponent<CapsuleCollider>();
                cc.radius = 0.4f; cc.height = 5; cc.center = new Vector3(0, 2.5f, 0);
                adet++;
            }

            // kayalar
            var kayaMesh = new Mesh[4];
            for (int i = 0; i < 4; i++) kayaMesh[i] = DMesh.Kaya(300 + i);
            var kayaMat = Y.Mat(new Color(0.46f, 0.45f, 0.43f), 0.12f);
            var yosun = Y.Mat(new Color(0.36f, 0.42f, 0.3f), 0.08f);
            for (int i = 0; i < 260; i++)
            {
                float x = 15 + (float)r.NextDouble() * (BOYUT - 30), z = 15 + (float)r.NextDouble() * (BOYUT - 30);
                var p = new Vector3(x, 0, z);
                if (XZ(p, Koy) < 45 || YolUzak(x, z) < 4) continue;
                float yuk = Yukseklik(x, z);
                if (yuk < SU) continue;
                float s = 0.5f + (float)r.NextDouble() * (yuk > 25 ? 3.5f : 1.6f);
                p.y = Yuk(p) - s * 0.25f;
                if (Y.ModelVar("kaya"))
                {
                    p.y = Yuk(p) - s * 0.2f;
                    var mk = Y.HazirModel("kaya", agacKok, p, (float)r.NextDouble() * 360, s * 2.2f, true, s > 1.2f, 0.01f);
                    continue;
                }
                var g = Y.MeshNesne("Kaya", kayaMesh[r.Next(4)], new[] { r.NextDouble() < 0.3 ? yosun : kayaMat }, agacKok, p,
                    Quaternion.Euler((float)r.NextDouble() * 20, (float)r.NextDouble() * 360, (float)r.NextDouble() * 20), new Vector3(s, s * (0.6f + (float)r.NextDouble() * 0.5f), s));
                if (s > 1.2f) g.AddComponent<SphereCollider>().radius = 0.8f;
            }

            // toplanabilir kaynaklar
            for (int i = 0; i < 14; i++)
            {
                float a = i * 0.9f + 0.3f, rr = 32 + Y.Hash(i, 2) * 30;
                var c = i < 7 ? GolemAlani : new Vector3(250, 0, 200);
                KaynakEkle(KaynakTur.Demir, c + new Vector3(Mathf.Cos(a) * rr, 0, Mathf.Sin(a) * rr));
            }
            for (int i = 0; i < 16; i++)
            {
                float a = i * 1.3f, rr = 58 + Y.Hash(i, 4) * 22;
                KaynakEkle(KaynakTur.Odun, Koy + new Vector3(Mathf.Cos(a) * rr, 0, Mathf.Sin(a) * rr));
            }
            for (int i = 0; i < 16; i++)
            {
                float a = i * 0.39f, rr = 55 + Y.Hash(i, 6) * 18;
                KaynakEkle(KaynakTur.Ot, Gol + new Vector3(Mathf.Cos(a) * rr, 0, Mathf.Sin(a) * rr));
            }
        }

        static void KaynakEkle(KaynakTur tur, Vector3 p)
        {
            p.x = Mathf.Clamp(p.x, 20, BOYUT - 20); p.z = Mathf.Clamp(p.z, 20, BOYUT - 20);
            if (Yukseklik(p.x, p.z) < SU + 0.3f) return;
            Kaynaklar.Add(new KaynakYeri { tur = tur, yer = Yere(p) });
        }

        // ---------------- köy ----------------
        static readonly Color KirmiziDirek = new Color(0.55f, 0.12f, 0.08f);
        static readonly Color Siva = new Color(0.86f, 0.82f, 0.74f);
        static readonly Color Ahsap = new Color(0.36f, 0.24f, 0.16f);
        static readonly Color CatiRenk = new Color(0.16f, 0.27f, 0.3f);

        public static GameObject Ev(Transform p, Vector3 yer, float aci, float g, float d, int kat, Color cati)
        {
            var ev = new GameObject("Ev");
            ev.transform.SetParent(p, false);
            ev.transform.position = Yere(yer);
            ev.transform.rotation = Quaternion.Euler(0, aci, 0);
            var t = ev.transform;
            var tas = Y.Mat(new Color(0.5f, 0.48f, 0.45f), 0.15f);
            Y.Parca(PrimitiveType.Cube, t, new Vector3(0, 0.25f, 0), new Vector3(g + 0.8f, 1.2f, d + 0.8f), tas, default, true);
            float y = 0.85f;
            var catiMat = Y.Mat(cati, 0.35f, 0.1f, null, true);
            for (int k = 0; k < kat; k++)
            {
                float s = 1 - k * 0.22f, kg = g * s, kd = d * s, h = k == 0 ? 3.0f : 2.2f;
                Y.Parca(PrimitiveType.Cube, t, new Vector3(0, y + h / 2, 0), new Vector3(kg, h, kd), Y.Mat(Siva, 0.1f), default, k == 0);
                // ahşap kuşaklar
                Y.Parca(PrimitiveType.Cube, t, new Vector3(0, y + h - 0.15f, 0), new Vector3(kg + 0.06f, 0.3f, kd + 0.06f), Y.Mat(Ahsap, 0.2f));
                Y.Parca(PrimitiveType.Cube, t, new Vector3(0, y + 0.12f, 0), new Vector3(kg + 0.06f, 0.24f, kd + 0.06f), Y.Mat(Ahsap, 0.2f));
                // köşe direkleri
                for (int i = 0; i < 4; i++)
                {
                    float sx = (i % 2 == 0 ? -1 : 1) * (kg / 2 + 0.05f), sz = (i < 2 ? -1 : 1) * (kd / 2 + 0.05f);
                    Y.Parca(PrimitiveType.Cylinder, t, new Vector3(sx, y + h / 2, sz), new Vector3(0.32f, h / 2, 0.32f), Y.Mat(KirmiziDirek, 0.35f));
                }
                // pencereler
                for (int i = -1; i <= 1; i += 2)
                {
                    Y.Parca(PrimitiveType.Cube, t, new Vector3(i * kg * 0.25f, y + h * 0.55f, kd / 2 + 0.02f), new Vector3(0.9f, 0.9f, 0.05f),
                        Y.Mat(new Color(0.95f, 0.85f, 0.6f), 0.1f, 0, new Color(1.2f, 0.85f, 0.4f)));
                    Y.Parca(PrimitiveType.Cube, t, new Vector3(i * kg * 0.25f, y + h * 0.55f, kd / 2 + 0.05f), new Vector3(0.06f, 0.95f, 0.04f), Y.Mat(Ahsap, 0.2f));
                }
                if (k == 0) // kapı
                    Y.Parca(PrimitiveType.Cube, t, new Vector3(0, y + 1.0f, kd / 2 + 0.03f), new Vector3(1.1f, 2.0f, 0.06f), Y.Mat(new Color(0.3f, 0.16f, 0.1f), 0.3f));
                var cm = DMesh.Cati(Mathf.Max(kg, kd) + 0.01f, Mathf.Min(kg, kd), k == kat - 1 ? 2.2f : 1.3f, 1.3f, 0.75f);
                Y.MeshNesne("Cati", cm, new[] { catiMat }, t, new Vector3(0, y + h, 0), kg >= kd ? Quaternion.identity : Quaternion.Euler(0, 90, 0), Vector3.one);
                y += h + 0.9f;
            }
            return ev;
        }

        static void Fener(Transform p, Vector3 yer, bool isikli)
        {
            yer = Yere(yer);
            var g = new GameObject("Fener").transform;
            g.SetParent(p, false);
            g.position = yer;
            Y.Parca(PrimitiveType.Cylinder, g, new Vector3(0, 1.1f, 0), new Vector3(0.12f, 1.1f, 0.12f), Y.Mat(Ahsap, 0.2f));
            Y.Parca(PrimitiveType.Cube, g, new Vector3(0, 2.15f, 0), new Vector3(0.9f, 0.08f, 0.08f), Y.Mat(Ahsap, 0.2f));
            Y.Parca(PrimitiveType.Sphere, g, new Vector3(0.38f, 1.85f, 0), new Vector3(0.34f, 0.44f, 0.34f), Y.Mat(new Color(0.75f, 0.2f, 0.1f), 0.2f, 0, new Color(1.4f, 0.4f, 0.12f)));
            if (isikli)
            {
                var l = new GameObject("Isik").AddComponent<Light>();
                l.transform.SetParent(g, false);
                l.transform.localPosition = new Vector3(0.38f, 1.7f, 0);
                l.type = LightType.Point; l.range = 9; l.intensity = 2.2f; l.color = new Color(1f, 0.6f, 0.3f);
                l.shadows = LightShadows.None;
            }
        }

        static void KoyKur()
        {
            var k = new GameObject("Koy").transform;
            k.SetParent(Kok, false);
            // evler halka şeklinde, meydana bakıyor
            float[] acilar = { 20, 62, 105, 150, 210, 250, 300, 338 };
            for (int i = 0; i < acilar.Length; i++)
            {
                float a = acilar[i] * Mathf.Deg2Rad;
                float r = 31 + (i % 2) * 5;
                var yer = Koy + new Vector3(Mathf.Sin(a) * r, 0, Mathf.Cos(a) * r);
                bool kule = i == 0;
                if (Y.ModelVar(kule ? "kosk" : "ev"))
                {
                    Y.HazirModel(kule ? "kosk" : "ev", k, Yere(yer) - Vector3.up * 0.3f, acilar[i] + 180, kule ? 11f : 10f + (i % 3), true, true);
                    continue;
                }
                Ev(k, yer, acilar[i] + 180, kule ? 7 : 8 + (i % 3), kule ? 7 : 6, kule ? 3 : (i % 3 == 0 ? 2 : 1), i % 4 == 2 ? new Color(0.22f, 0.2f, 0.2f) : CatiRenk);
            }
            // kapı (güneyde)
            var kapi = new GameObject("KoyKapisi").transform;
            kapi.SetParent(k, false);
            kapi.position = Yere(Koy + new Vector3(0, 0, -50));
            for (int i = -1; i <= 1; i += 2)
            {
                Y.Parca(PrimitiveType.Cylinder, kapi, new Vector3(i * 3.2f, 3, 0), new Vector3(0.6f, 3, 0.6f), Y.Mat(KirmiziDirek, 0.35f), default, true);
                Y.Parca(PrimitiveType.Cube, kapi, new Vector3(i * 3.2f, 0.3f, 0), new Vector3(1.2f, 0.6f, 1.2f), Y.Mat(new Color(0.45f, 0.43f, 0.4f), 0.1f));
            }
            Y.Parca(PrimitiveType.Cube, kapi, new Vector3(0, 5.4f, 0), new Vector3(8.6f, 0.45f, 0.6f), Y.Mat(KirmiziDirek, 0.35f));
            Y.Parca(PrimitiveType.Cube, kapi, new Vector3(0, 4.6f, 0.05f), new Vector3(2.4f, 0.9f, 0.12f), Y.Mat(new Color(0.12f, 0.1f, 0.08f), 0.4f));
            Y.MeshNesne("Cati", DMesh.Cati(8.8f, 1.6f, 1.0f, 0.6f, 0.5f), new[] { Y.Mat(CatiRenk, 0.35f, 0.1f, null, true) }, kapi, new Vector3(0, 5.65f, 0), Quaternion.identity, Vector3.one);

            // fenerler
            for (int i = 0; i < 12; i++)
            {
                float a = i * Mathf.PI * 2 / 12;
                Fener(k, Koy + new Vector3(Mathf.Sin(a) * 21, 0, Mathf.Cos(a) * 21), i % 2 == 0);
            }
            for (int i = 0; i < 6; i++) Fener(k, Koy + new Vector3(i % 2 == 0 ? -5 : 5, 0, -26 - i * 4), false);

            // meydan: kuyu + sancak
            Y.Parca(PrimitiveType.Cylinder, k, Yere(Koy) + new Vector3(0, 0.5f, 0), new Vector3(3, 0.5f, 3), Y.Mat(new Color(0.5f, 0.48f, 0.45f), 0.15f), default, true);
            Y.Parca(PrimitiveType.Cylinder, k, Yere(Koy) + new Vector3(0, 1.01f, 0), new Vector3(2.4f, 0.02f, 2.4f), Y.Mat(new Color(0.1f, 0.2f, 0.25f), 0.9f));

            // NPC yerleri
            Demirci = Yere(Koy + new Vector3(-12, 0, -8));
            Sifaci = Yere(Koy + new Vector3(12, 0, -8));
            Bilge = Yere(Koy + new Vector3(0, 0, 13));
            // demirci örsü ve ocak
            Y.Parca(PrimitiveType.Cube, k, Demirci + new Vector3(1.5f, 0.45f, 0.5f), new Vector3(1f, 0.9f, 0.5f), Y.Mat(new Color(0.18f, 0.18f, 0.2f), 0.6f, 0.8f));
            Y.Parca(PrimitiveType.Cube, k, Demirci + new Vector3(-1.6f, 0.6f, -0.4f), new Vector3(1.4f, 1.2f, 1.4f), Y.Mat(new Color(0.4f, 0.36f, 0.32f), 0.1f));
            Y.Parca(PrimitiveType.Cube, k, Demirci + new Vector3(-1.6f, 1.25f, -0.4f), new Vector3(1.0f, 0.15f, 1.0f), Y.Mat(new Color(1, 0.4f, 0.1f), 0.2f, 0, new Color(6, 2, 0.4f)));
            // şifacı tezgahı
            Y.Parca(PrimitiveType.Cube, k, Sifaci + new Vector3(0, 0.5f, 1.2f), new Vector3(2.4f, 1f, 0.8f), Y.Mat(Ahsap, 0.25f));
            for (int i = 0; i < 5; i++)
                Y.Parca(PrimitiveType.Sphere, k, Sifaci + new Vector3(-0.9f + i * 0.45f, 1.15f, 1.2f), new Vector3(0.22f, 0.3f, 0.22f),
                    Y.Mat(i % 2 == 0 ? new Color(0.85f, 0.1f, 0.15f) : new Color(0.15f, 0.35f, 0.9f), 0.9f, 0, i % 2 == 0 ? new Color(1.2f, 0.1f, 0.1f) : new Color(0.1f, 0.3f, 1.4f)));
        }

        // ---------------- kamp alanları ----------------
        static void Kamplar()
        {
            var k = new GameObject("Kamplar").transform;
            k.SetParent(Kok, false);
            // haydut çadırları + ateş
            for (int i = 0; i < 4; i++)
            {
                float a = i * Mathf.PI / 2 + 0.4f;
                var p = Yere(HaydutAlani + new Vector3(Mathf.Cos(a) * 11, 0, Mathf.Sin(a) * 11));
                var b = new MeshKurucu(1);
                DMesh.Koni(b, 0, Vector3.zero, 2.6f, 3.2f, 7, 40 + i);
                Y.MeshNesne("Cadir", b.Bitir(), new[] { Y.Mat(new Color(0.42f, 0.32f, 0.22f), 0.1f, 0, null, true) }, k, p + Vector3.up * 0.3f, Quaternion.Euler(0, i * 40, 0), Vector3.one);
            }
            AtesYeri(k, Yere(HaydutAlani));
            // golem alanı: dikili taşlar
            for (int i = 0; i < 7; i++)
            {
                float a = i * Mathf.PI * 2 / 7;
                var p = Yere(GolemAlani + new Vector3(Mathf.Cos(a) * 16, 0, Mathf.Sin(a) * 16));
                Y.Parca(PrimitiveType.Cube, k, p + new Vector3(0, 2.2f, 0), new Vector3(1.4f, 4.6f + (i % 3), 1.0f), Y.Mat(new Color(0.38f, 0.37f, 0.36f), 0.08f), new Vector3(0, i * 51, (i % 2) * 6), true);
            }
            // oni arenası: kırmızı kapılar halkası
            for (int i = 0; i < 6; i++)
            {
                float a = i * Mathf.PI / 3;
                var p = Yere(OniAlani + new Vector3(Mathf.Cos(a) * 15, 0, Mathf.Sin(a) * 15));
                Y.Parca(PrimitiveType.Cylinder, k, p + new Vector3(0, 2.5f, 0), new Vector3(0.5f, 2.5f, 0.5f), Y.Mat(new Color(0.3f, 0.05f, 0.04f), 0.3f), default, true);
                Y.Parca(PrimitiveType.Sphere, k, p + new Vector3(0, 5.2f, 0), new Vector3(0.7f, 0.7f, 0.7f), Y.Mat(new Color(1, 0.3f, 0.1f), 0.2f, 0, new Color(5, 1, 0.2f)));
            }
            AtesYeri(k, Yere(OniAlani));
            // sancak tapınağı (rakip krallık bölgesi)
            SancakTasi = Yere(SancakAlani);
            Y.Parca(PrimitiveType.Cylinder, k, SancakTasi + new Vector3(0, 0.35f, 0), new Vector3(9, 0.35f, 9), Y.Mat(new Color(0.5f, 0.48f, 0.44f), 0.15f), default, true);
            Y.Parca(PrimitiveType.Cylinder, k, SancakTasi + new Vector3(0, 0.75f, 0), new Vector3(6, 0.1f, 6), Y.Mat(new Color(0.45f, 0.42f, 0.38f), 0.2f));
            for (int i = 0; i < 4; i++)
            {
                float a = i * Mathf.PI / 2 + Mathf.PI / 4;
                Y.Parca(PrimitiveType.Cylinder, k, SancakTasi + new Vector3(Mathf.Cos(a) * 4, 2.5f, Mathf.Sin(a) * 4), new Vector3(0.45f, 2.2f, 0.45f), Y.Mat(KirmiziDirek, 0.35f), default, true);
            }
            Y.MeshNesne("Cati", DMesh.Cati(7.5f, 7.5f, 2.4f, 0.9f, 0.9f), new[] { Y.Mat(new Color(0.3f, 0.1f, 0.08f), 0.35f, 0.1f, null, true) }, k, SancakTasi + new Vector3(0, 4.7f, 0), Quaternion.identity, Vector3.one);
            if (Y.ModelVar("kosk"))
                Y.HazirModel("kosk", k, Yere(SancakAlani + new Vector3(0, 0, 17)) - Vector3.up * 0.3f, 180, 15f, true, true);
            // rakip krallık çadırları
            for (int i = 0; i < 3; i++)
            {
                var p = Yere(SancakAlani + new Vector3(18 + i * 7, 0, -12 + i * 12));
                var b = new MeshKurucu(1);
                DMesh.Koni(b, 0, Vector3.zero, 2.4f, 3.4f, 8, 60 + i);
                Y.MeshNesne("Cadir", b.Bitir(), new[] { Y.Mat(new Color(0.55f, 0.1f, 0.08f), 0.15f, 0, null, true) }, k, p + Vector3.up * 0.3f, Quaternion.identity, Vector3.one);
            }
        }

        public static void AtesYeri(Transform k, Vector3 p)
        {
            for (int i = 0; i < 8; i++)
            {
                float a = i * Mathf.PI / 4;
                Y.Parca(PrimitiveType.Sphere, k, p + new Vector3(Mathf.Cos(a) * 1.1f, 0.15f, Mathf.Sin(a) * 1.1f), new Vector3(0.5f, 0.35f, 0.5f), Y.Mat(new Color(0.35f, 0.34f, 0.33f), 0.1f));
            }
            Y.Parca(PrimitiveType.Sphere, k, p + new Vector3(0, 0.3f, 0), new Vector3(0.9f, 0.5f, 0.9f), Y.Mat(new Color(1, 0.45f, 0.1f), 0.2f, 0, new Color(8, 2.4f, 0.3f)));
            var l = new GameObject("Ates").AddComponent<Light>();
            l.transform.SetParent(k, false);
            l.transform.position = p + Vector3.up * 1.2f;
            l.type = LightType.Point; l.range = 12; l.intensity = 3; l.color = new Color(1, 0.55f, 0.2f);
            if (Application.isPlaying) Efekt.Ates(p + Vector3.up * 0.3f, k);
        }
    }
}

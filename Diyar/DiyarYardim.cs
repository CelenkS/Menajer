// Diyar: ortak yardımcılar (malzeme, gürültü, doku, mesh kurucu, parça oluşturma)
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Diyar
{
    public static class Y
    {
        static Shader lit;
        static readonly Dictionary<string, Material> mats = new Dictionary<string, Material>();
        public static Shader Lit => lit != null ? lit : (lit = Shader.Find("Universal Render Pipeline/Lit"));

        public static Material Mat(Color c, float parlak = 0.2f, float metal = 0f, Color? isik = null, bool ciftYuz = false)
        {
            string k = c.ToString("F3") + "|" + parlak + "|" + metal + "|" + (isik.HasValue ? isik.Value.ToString("F2") : "-") + ciftYuz;
            if (mats.TryGetValue(k, out var m) && m != null) return m;
            m = new Material(Lit) { enableInstancing = true };
            m.SetColor("_BaseColor", c);
            m.SetFloat("_Smoothness", parlak);
            m.SetFloat("_Metallic", metal);
            if (isik.HasValue)
            {
                m.EnableKeyword("_EMISSION");
                m.SetColor("_EmissionColor", isik.Value);
                m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
            }
            if (ciftYuz) m.SetFloat("_Cull", 0f);
            mats[k] = m;
            return m;
        }

        public static Material Saydam(Color c, float parlak, Texture2D normal = null)
        {
            var m = new Material(Lit);
            m.SetFloat("_Surface", 1f);
            m.SetFloat("_Blend", 0f);
            m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
            m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_SrcBlendAlpha", (float)BlendMode.One);
            m.SetFloat("_DstBlendAlpha", (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_ZWrite", 0f);
            m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            m.renderQueue = (int)RenderQueue.Transparent;
            m.SetOverrideTag("RenderType", "Transparent");
            m.SetColor("_BaseColor", c);
            m.SetFloat("_Smoothness", parlak);
            if (normal != null)
            {
                m.SetTexture("_BumpMap", normal);
                m.SetFloat("_BumpScale", 0.6f);
                m.EnableKeyword("_NORMALMAP");
            }
            return m;
        }

        static Texture2D yumusak;
        public static Texture2D Yumusak => yumusak != null ? yumusak : (yumusak = Doku(64, (u, v) =>
        {
            float d = Mathf.Clamp01(1 - Vector2.Distance(new Vector2(u, v), new Vector2(0.5f, 0.5f)) * 2);
            return new Color(1, 1, 1, d * d);
        }, false, false));

        static readonly Dictionary<string, Material> parc = new Dictionary<string, Material>();
        public static Material Parcacik(bool toplamali)
        {
            string k = toplamali ? "t" : "a";
            if (parc.TryGetValue(k, out var m) && m != null) return m;
            var sh = Shader.Find("Universal Render Pipeline/Particles/Unlit");
            m = new Material(sh);
            m.SetTexture("_BaseMap", Yumusak);
            m.SetFloat("_Surface", 1f);
            m.SetFloat("_Blend", toplamali ? 2f : 0f);
            m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
            m.SetFloat("_DstBlend", toplamali ? (float)BlendMode.One : (float)BlendMode.OneMinusSrcAlpha);
            m.SetFloat("_ZWrite", 0f);
            m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            m.renderQueue = (int)RenderQueue.Transparent;
            parc[k] = m;
            return m;
        }

        // ---- gürültü ----
        public static float Fbm(float x, float z, int oct = 4)
        {
            float s = 0, a = 0.5f, f = 1, top = 0;
            for (int i = 0; i < oct; i++)
            {
                s += a * Mathf.PerlinNoise(x * f + 13.1f * i + 100f, z * f + 7.7f * i + 100f);
                top += a; f *= 2.03f; a *= 0.5f;
            }
            return s / top;
        }

        public static float Hash(int a, int b)
        {
            float v = Mathf.Sin(a * 12.9898f + b * 78.233f) * 43758.5453f;
            return v - Mathf.Floor(v);
        }

        public static float Duz(float a, float b, float x)
        {
            float t = Mathf.Clamp01((x - a) / (b - a));
            return t * t * (3 - 2 * t);
        }

        // ---- doku ----
        public static Texture2D Doku(int n, System.Func<float, float, Color> f, bool dogrusal = false, bool tekrar = true)
        {
            var t = new Texture2D(n, n, TextureFormat.RGBA32, true, dogrusal);
            var px = new Color[n * n];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                    px[y * n + x] = f(x / (float)n, y / (float)n);
            t.SetPixels(px);
            t.Apply(true);
            t.wrapMode = tekrar ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
            t.filterMode = FilterMode.Trilinear;
            t.anisoLevel = 4;
            return t;
        }

        // kenarları birleşen (döşenebilir) gürültü
        public static float Dosek(System.Func<float, float, float> F, float u, float v)
        {
            return F(u, v) * (1 - u) * (1 - v) + F(u - 1, v) * u * (1 - v) + F(u, v - 1) * (1 - u) * v + F(u - 1, v - 1) * u * v;
        }

        // yükseklik alanından normal haritası
        public static Texture2D NormalDoku(float[,] h, float guc)
        {
            int n = h.GetLength(0);
            var t = new Texture2D(n, n, TextureFormat.RGBA32, true, true);
            var px = new Color[n * n];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float dx = h[(x + 1) % n, y] - h[(x - 1 + n) % n, y];
                    float dy = h[x, (y + 1) % n] - h[x, (y - 1 + n) % n];
                    var nn = new Vector3(-dx * guc, -dy * guc, 1).normalized;
                    px[y * n + x] = new Color(nn.x * 0.5f + 0.5f, nn.y * 0.5f + 0.5f, nn.z * 0.5f + 0.5f, 1);
                }
            t.SetPixels(px);
            t.Apply(true);
            t.wrapMode = TextureWrapMode.Repeat;
            t.filterMode = FilterMode.Trilinear;
            t.anisoLevel = 4;
            return t;
        }

        // ---- nesne ----
        public static void Sil(Object o)
        {
            if (o == null) return;
            if (Application.isPlaying) Object.Destroy(o); else Object.DestroyImmediate(o);
        }

        public static GameObject Parca(PrimitiveType tip, Transform ebeveyn, Vector3 yer, Vector3 olcek, Material m, Vector3 aci = default, bool carpisma = false)
        {
            var g = GameObject.CreatePrimitive(tip);
            if (!carpisma) Object.DestroyImmediate(g.GetComponent<Collider>());
            g.transform.SetParent(ebeveyn, false);
            g.transform.localPosition = yer;
            g.transform.localEulerAngles = aci;
            g.transform.localScale = olcek;
            var r = g.GetComponent<MeshRenderer>();
            r.sharedMaterial = m;
            return g;
        }

        public static GameObject MeshNesne(string ad, Mesh mesh, Material[] m, Transform ebeveyn, Vector3 yer, Quaternion aci, Vector3 olcek)
        {
            var g = new GameObject(ad);
            g.transform.SetParent(ebeveyn, false);
            g.transform.localPosition = yer;
            g.transform.localRotation = aci;
            g.transform.localScale = olcek;
            g.AddComponent<MeshFilter>().sharedMesh = mesh;
            g.AddComponent<MeshRenderer>().sharedMaterials = m;
            return g;
        }

        // ---------- Higgsfield hazır modelleri (Resources/Modeller/*.glb) ----------
        static readonly Dictionary<string, GameObject> modelOnb = new Dictionary<string, GameObject>();
        static readonly Dictionary<string, Bounds> sinirOnb = new Dictionary<string, Bounds>();
        static readonly HashSet<Material> temizMat = new HashSet<Material>();

        public static bool ModelVar(string ad) => ModelAl(ad) != null;

        static GameObject ModelAl(string ad)
        {
            if (!modelOnb.TryGetValue(ad, out var pf))
            {
                pf = Resources.Load<GameObject>("Modeller/" + ad);
                modelOnb[ad] = pf;
            }
            return pf;
        }

        // Modeli taban ortası 'yer'e oturacak, boyu (ya da genişliği) 'hedef' metre olacak şekilde koyar.
        public static GameObject HazirModel(string ad, Transform ebeveyn, Vector3 yer, float aci, float hedef, bool genislik = false, bool carpisma = false, float gorunurOran = 0f)
        {
            var pf = ModelAl(ad);
            if (pf == null) return null;
            var kap = new GameObject(ad);
            kap.transform.SetParent(ebeveyn, false);
            kap.transform.position = yer;
            kap.transform.rotation = Quaternion.Euler(0, aci, 0);
            var m = Object.Instantiate(pf);
            m.transform.position = Vector3.zero; m.transform.rotation = Quaternion.identity; m.transform.localScale = Vector3.one;
            if (!sinirOnb.TryGetValue(ad, out var b))
            {
                bool ilk = true;
                foreach (var r in m.GetComponentsInChildren<Renderer>())
                {
                    if (ilk) { b = r.bounds; ilk = false; } else b.Encapsulate(r.bounds);
                }
                sinirOnb[ad] = b;
            }
            float olcu = genislik ? Mathf.Max(b.size.x, b.size.z) : b.size.y;
            float s = hedef / Mathf.Max(0.01f, olcu);
            m.transform.SetParent(kap.transform, false);
            m.transform.localScale = Vector3.one * s;
            m.transform.localPosition = -new Vector3(b.center.x, b.min.y, b.center.z) * s;
            foreach (var c in m.GetComponentsInChildren<Collider>()) { if (Application.isPlaying) Object.Destroy(c); else Object.DestroyImmediate(c); }
            var rs = m.GetComponentsInChildren<Renderer>();
            foreach (var r in rs)
            {
                r.shadowCastingMode = ShadowCastingMode.On;
                foreach (var mt in r.sharedMaterials) EmisyonuKapat(mt);
            }
            if (carpisma)
            {
                var bc = kap.AddComponent<BoxCollider>();
                bc.center = new Vector3(0, b.size.y * s * 0.5f, 0);
                bc.size = new Vector3(b.size.x * s * 0.8f, b.size.y * s, b.size.z * s * 0.8f);
            }
            if (gorunurOran > 0)
            {
                var lg = kap.AddComponent<LODGroup>();
                lg.SetLODs(new[] { new LOD(gorunurOran, rs) });
                lg.RecalculateBounds();
            }
            return kap;
        }

        // Karakter malzemesini dünyanın ışığına uydur: ışıma yok, daha mat, hafif soluk
        static readonly HashSet<Material> uyumluMat = new HashSet<Material>();
        public static void OrtamaUydur(Material mt)
        {
            if (mt == null || uyumluMat.Contains(mt)) return;
            uyumluMat.Add(mt);
            EmisyonuKapat(mt);
            if (mt.HasProperty("metallicFactor")) mt.SetFloat("metallicFactor", 0.35f);
            if (mt.HasProperty("roughnessFactor")) mt.SetFloat("roughnessFactor", 1f);
            if (mt.HasProperty("_Metallic")) mt.SetFloat("_Metallic", Mathf.Min(mt.GetFloat("_Metallic"), 0.35f));
            if (mt.HasProperty("_Smoothness")) mt.SetFloat("_Smoothness", Mathf.Min(mt.GetFloat("_Smoothness"), 0.35f));
            if (mt.HasProperty("baseColorFactor")) mt.SetColor("baseColorFactor", new Color(0.93f, 0.9f, 0.86f, 1));
            else if (mt.HasProperty("_BaseColor")) mt.SetColor("_BaseColor", new Color(0.93f, 0.9f, 0.86f, 1));
        }

        static Material golgeMat;
        // Ayak altı yumuşak temas gölgesi (karakteri zemine oturtur)
        public static GameObject TemasGolgesi(Transform p, float yaricap)
        {
            if (golgeMat == null)
            {
                const int n = 64;
                var t = new Texture2D(n, n, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp };
                for (int y = 0; y < n; y++)
                    for (int x = 0; x < n; x++)
                    {
                        float d = new Vector2(x - n / 2f + 0.5f, y - n / 2f + 0.5f).magnitude / (n / 2f);
                        float a = Mathf.Pow(Mathf.Clamp01(1 - d), 1.6f) * 0.55f;
                        t.SetPixel(x, y, new Color(0, 0, 0, a));
                    }
                t.Apply();
                golgeMat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
                golgeMat.SetFloat("_Surface", 1); golgeMat.SetFloat("_Blend", 0);
                golgeMat.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha); golgeMat.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
                golgeMat.SetFloat("_ZWrite", 0);
                golgeMat.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                golgeMat.renderQueue = 2950;
                golgeMat.SetTexture("_BaseMap", t);
                golgeMat.SetColor("_BaseColor", Color.white);
            }
            var g = GameObject.CreatePrimitive(PrimitiveType.Quad);
            g.name = "TemasGolgesi";
            if (Application.isPlaying) Object.Destroy(g.GetComponent<Collider>()); else Object.DestroyImmediate(g.GetComponent<Collider>());
            g.transform.SetParent(p, false);
            g.transform.localPosition = new Vector3(0, 0.04f, 0);
            g.transform.localRotation = Quaternion.Euler(90, 0, 0);
            g.transform.localScale = Vector3.one * yaricap * 2;
            var r = g.GetComponent<MeshRenderer>();
            r.sharedMaterial = golgeMat;
            r.shadowCastingMode = ShadowCastingMode.Off;
            r.receiveShadows = false;
            return g;
        }

        public static void EmisyonuKapat(Material mt)
        {
            if (mt == null || temizMat.Contains(mt)) return;
            temizMat.Add(mt);
            // Meshy modelleri temel rengi ışıma olarak da veriyor; gece bile parlamasınlar
            if (mt.HasProperty("_EmissionColor")) mt.SetColor("_EmissionColor", Color.black);
            if (mt.HasProperty("emissiveFactor")) mt.SetColor("emissiveFactor", Color.black);
            mt.DisableKeyword("_EMISSION");
        }
    }

    // Düz gölgeli (low-poly) mesh kurucu. Saat yönündeki üçgenler öndür.
    public class MeshKurucu
    {
        public readonly List<Vector3> v = new List<Vector3>();
        public readonly List<Vector2> uv = new List<Vector2>();
        public readonly List<int>[] t;

        public MeshKurucu(int altSayi)
        {
            t = new List<int>[altSayi];
            for (int i = 0; i < altSayi; i++) t[i] = new List<int>();
        }

        public void Ucgen(int s, Vector3 a, Vector3 b, Vector3 c)
        {
            int i = v.Count;
            v.Add(a); v.Add(b); v.Add(c);
            uv.Add(new Vector2(a.x + a.z, a.y)); uv.Add(new Vector2(b.x + b.z, b.y)); uv.Add(new Vector2(c.x + c.z, c.y));
            t[s].Add(i); t[s].Add(i + 1); t[s].Add(i + 2);
        }

        public void Dortgen(int s, Vector3 a, Vector3 b, Vector3 c, Vector3 d)
        {
            Ucgen(s, a, b, c);
            Ucgen(s, a, c, d);
        }

        public Mesh Bitir()
        {
            var m = new Mesh();
            if (v.Count > 65000) m.indexFormat = IndexFormat.UInt32;
            m.SetVertices(v);
            m.SetUVs(0, uv);
            m.subMeshCount = t.Length;
            for (int i = 0; i < t.Length; i++) m.SetTriangles(t[i], i);
            m.RecalculateNormals();
            m.RecalculateBounds();
            return m;
        }
    }
}

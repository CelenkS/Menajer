// Diyar: editör araçları. Sahneyi oluşturur ve tanıtım görüntüleri alır (komut satırından da çalışır).
using System.IO;
using System.Linq;
using Diyar;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering.Universal;

public static class DiyarEditor
{
    const string SAHNE = "Assets/Diyar/Diyar.unity";

    [MenuItem("Diyar/Sahneyi Kur")]
    public static void SahneKur()
    {
        var s = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        EditorSceneManager.SaveScene(s, SAHNE);
        var liste = EditorBuildSettings.scenes.ToList();
        if (!liste.Any(x => x.path == SAHNE)) liste.Add(new EditorBuildSettingsScene(SAHNE, true));
        EditorBuildSettings.scenes = liste.ToArray();
        AssetDatabase.SaveAssets();
        Debug.Log("DIYAR: sahne hazır " + SAHNE);
    }

    [MenuItem("Diyar/Oyna")]
    public static void Oyna()
    {
        if (!File.Exists(SAHNE)) SahneKur();
        EditorSceneManager.OpenScene(SAHNE);
        EditorApplication.isPlaying = true;
    }

    // Unity -batchmode -projectPath . -executeMethod DiyarEditor.Goruntu -quit
    public static void Goruntu()
    {
        if (!File.Exists(SAHNE)) SahneKur();
        EditorSceneManager.OpenScene(SAHNE);
        Dunya.Kur();

        // vitrin figürleri
        var vitrin = new GameObject("Vitrin").transform;
        var oy = new GameObject("Oyuncu").transform; oy.SetParent(vitrin);
        oy.position = Dunya.Yere(Dunya.Koy + new Vector3(2, 0, -40));
        oy.rotation = Quaternion.Euler(0, 200, 0);
        Figur.Kur(FigurTipi.Savasci, oy);
        void Koy(FigurTipi t, Vector3 p, float aci, float olcek = 1)
        {
            var g = new GameObject(t.ToString()).transform; g.SetParent(vitrin);
            g.position = Dunya.Yere(p); g.rotation = Quaternion.Euler(0, aci, 0);
            Figur.Kur(t, g, olcek);
        }
        Koy(FigurTipi.Koylu, Dunya.Demirci, 20);
        Koy(FigurTipi.Koylu, Dunya.Bilge, 180);
        for (int i = 0; i < 5; i++) Koy(FigurTipi.Kurt, Dunya.KurtAlani + new Vector3(i * 3 - 6, 0, (i % 2) * 3), 200 + i * 20);
        for (int i = 0; i < 4; i++) Koy(FigurTipi.Haydut, Dunya.HaydutAlani + new Vector3(i * 2.5f - 4, 0, 3), 90 + i * 15);
        Koy(FigurTipi.Golem, Dunya.GolemAlani + new Vector3(2, 0, 4), 0, 1.35f);
        Koy(FigurTipi.Oni, Dunya.OniAlani, 220, 2.2f);

        var kg = new GameObject("Kamera");
        var cam = kg.AddComponent<Camera>();
        cam.fieldOfView = 55; cam.nearClipPlane = 0.2f; cam.farClipPlane = 900;
        var ek = cam.GetUniversalAdditionalCameraData();
        ek.renderPostProcessing = true;
        ek.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;

        string klasor = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "DiyarGoruntu"));
        Directory.CreateDirectory(klasor);
        Cek(cam, Dunya.Koy + new Vector3(-55, 38, -85), Dunya.Koy + new Vector3(0, 4, 0), Path.Combine(klasor, "1_koy.png"));
        Cek(cam, Dunya.Koy + new Vector3(6, 4, -46), oy.position + Vector3.up * 1.3f, Path.Combine(klasor, "2_kapi.png"));
        Cek(cam, Dunya.KurtAlani + new Vector3(-12, 5, -14), Dunya.KurtAlani + Vector3.up * 8, Path.Combine(klasor, "3_kurt.png"));
        Cek(cam, Dunya.Gol + new Vector3(40, 14, -50), Dunya.Gol + new Vector3(0, 6, 0), Path.Combine(klasor, "4_gol.png"));
        Cek(cam, Dunya.OniAlani + new Vector3(-16, 7, -14), Dunya.OniAlani + Vector3.up * 3, Path.Combine(klasor, "5_oni.png"));
        Cek(cam, new Vector3(120, 120, 60), new Vector3(330, 10, 330), Path.Combine(klasor, "6_vadi.png"));
        Debug.Log("DIYAR: görüntüler " + klasor);
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
    }

    static void Cek(Camera cam, Vector3 yer, Vector3 bak, string dosya)
    {
        float zemin = Dunya.Yuk(yer) + 1.5f;
        if (yer.y < zemin) yer.y = zemin;
        cam.transform.position = yer;
        cam.transform.rotation = Quaternion.LookRotation(bak - yer);
        const int W = 1600, H = 900;
        var rt = new RenderTexture(W, H, 24, RenderTextureFormat.ARGB32) { antiAliasing = 4 };
        cam.targetTexture = rt;
        for (int i = 0; i < 3; i++) cam.Render();
        RenderTexture.active = rt;
        var t = new Texture2D(W, H, TextureFormat.RGB24, false);
        t.ReadPixels(new Rect(0, 0, W, H), 0, 0);
        t.Apply();
        File.WriteAllBytes(dosya, t.EncodeToPNG());
        RenderTexture.active = null;
        cam.targetTexture = null;
        Object.DestroyImmediate(rt);
        Object.DestroyImmediate(t);
    }
}

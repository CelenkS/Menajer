// Diyar: Higgsfield dokuları içe aktarılırken okunabilir ve döşenebilir olsun
using UnityEditor;
using UnityEngine;

public class DiyarDokuAyar : AssetPostprocessor
{
    void OnPreprocessTexture()
    {
        if (!assetPath.Replace('\\', '/').Contains("Diyar/Resources/Dokular")) return;
        var ti = (TextureImporter)assetImporter;
        ti.isReadable = true;
        ti.wrapMode = TextureWrapMode.Repeat;
        ti.anisoLevel = 8;
        ti.maxTextureSize = 1024;
        ti.mipmapEnabled = true;
        ti.textureCompression = TextureImporterCompression.Uncompressed;
    }
}

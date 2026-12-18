// Diyar: parçacık efektleri (vuruş kıvılcımı, ateş, alan halkası, seviye ışığı, toplama tozu)
using UnityEngine;

namespace Diyar
{
    public static class Efekt
    {
        static ParticleSystem Yeni(string ad, Vector3 yer, Transform ebeveyn, bool toplamali, float omur)
        {
            var g = new GameObject(ad);
            if (ebeveyn != null) g.transform.SetParent(ebeveyn, false);
            g.transform.position = yer;
            var ps = g.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var r = g.GetComponent<ParticleSystemRenderer>();
            r.sharedMaterial = Y.Parcacik(toplamali);
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            var m = ps.main;
            m.playOnAwake = false;
            m.simulationSpace = ParticleSystemSimulationSpace.World;
            if (omur > 0) Object.Destroy(g, omur);
            return ps;
        }

        static void Patlat(ParticleSystem ps, int adet)
        {
            var e = ps.emission;
            e.rateOverTime = 0;
            e.SetBursts(new[] { new ParticleSystem.Burst(0, (short)adet) });
            ps.Play();
        }

        public static void Kivilcim(Vector3 yer, Color c, int adet = 14, float hiz = 6)
        {
            var ps = Yeni("Kivilcim", yer, null, true, 1.5f);
            var m = ps.main;
            m.duration = 0.2f; m.loop = false;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.15f, 0.45f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(hiz * 0.4f, hiz);
            m.startSize = new ParticleSystem.MinMaxCurve(0.08f, 0.22f);
            m.startColor = c;
            m.gravityModifier = 1.2f;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Sphere; sh.radius = 0.15f;
            var col = ps.colorOverLifetime; col.enabled = true;
            var gr = new Gradient();
            gr.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(c, 0.3f) }, new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0, 1) });
            col.color = gr;
            Patlat(ps, adet);
        }

        public static void Halka(Vector3 yer, float yaricap, Color c)
        {
            var ps = Yeni("Halka", yer + Vector3.up * 0.3f, null, true, 1.5f);
            var m = ps.main;
            m.duration = 0.2f; m.loop = false;
            m.startLifetime = 0.45f;
            m.startSpeed = yaricap * 2.2f;
            m.startSize = new ParticleSystem.MinMaxCurve(0.5f, 1.1f);
            m.startColor = c;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Circle; sh.radius = 0.3f; sh.rotation = new Vector3(90, 0, 0);
            var sz = ps.sizeOverLifetime; sz.enabled = true; sz.size = new ParticleSystem.MinMaxCurve(1, AnimationCurve.Linear(0, 1, 1, 0.2f));
            var col = ps.colorOverLifetime; col.enabled = true;
            var gr = new Gradient();
            gr.SetKeys(new[] { new GradientColorKey(c, 0), new GradientColorKey(c, 1) }, new[] { new GradientAlphaKey(0.9f, 0), new GradientAlphaKey(0, 1) });
            col.color = gr;
            Patlat(ps, 70);
        }

        public static void Nefes(Vector3 yer, Vector3 yon, float menzil)
        {
            var ps = Yeni("EjderNefesi", yer, null, true, 2.5f);
            ps.transform.rotation = Quaternion.LookRotation(yon);
            var m = ps.main;
            m.duration = 0.6f; m.loop = false;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.4f, 0.7f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(menzil * 1.2f, menzil * 1.7f);
            m.startSize = new ParticleSystem.MinMaxCurve(0.6f, 1.6f);
            m.startColor = new Color(1, 0.55f, 0.15f);
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = 26; sh.radius = 0.2f;
            var sz = ps.sizeOverLifetime; sz.enabled = true; sz.size = new ParticleSystem.MinMaxCurve(1, AnimationCurve.Linear(0, 0.6f, 1, 2.2f));
            var col = ps.colorOverLifetime; col.enabled = true;
            var gr = new Gradient();
            gr.SetKeys(new[] { new GradientColorKey(new Color(1, 0.95f, 0.6f), 0), new GradientColorKey(new Color(1, 0.4f, 0.1f), 0.4f), new GradientColorKey(new Color(0.3f, 0.1f, 0.05f), 1) },
                new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0.8f, 0.5f), new GradientAlphaKey(0, 1) });
            col.color = gr;
            var e = ps.emission; e.rateOverTime = 160;
            ps.Play();
        }

        public static void Ates(Vector3 yer, Transform ebeveyn)
        {
            var ps = Yeni("Ates", yer, ebeveyn, true, 0);
            var m = ps.main;
            m.loop = true;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.5f, 1.0f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(0.8f, 2.0f);
            m.startSize = new ParticleSystem.MinMaxCurve(0.4f, 0.9f);
            m.startColor = new Color(1, 0.55f, 0.15f);
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = 8; sh.radius = 0.45f; sh.rotation = new Vector3(-90, 0, 0);
            var sz = ps.sizeOverLifetime; sz.enabled = true; sz.size = new ParticleSystem.MinMaxCurve(1, AnimationCurve.Linear(0, 1, 1, 0.1f));
            var col = ps.colorOverLifetime; col.enabled = true;
            var gr = new Gradient();
            gr.SetKeys(new[] { new GradientColorKey(new Color(1, 0.9f, 0.5f), 0), new GradientColorKey(new Color(1, 0.35f, 0.08f), 0.6f) },
                new[] { new GradientAlphaKey(0.9f, 0), new GradientAlphaKey(0, 1) });
            col.color = gr;
            var e = ps.emission; e.rateOverTime = 40;
            ps.Play();
        }

        public static void Sutun(Vector3 yer, Color c)
        {
            var ps = Yeni("Sutun", yer, null, true, 3f);
            var m = ps.main;
            m.duration = 1.2f; m.loop = false;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.8f, 1.6f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(3, 8);
            m.startSize = new ParticleSystem.MinMaxCurve(0.15f, 0.4f);
            m.startColor = c;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Circle; sh.radius = 1.1f; sh.rotation = new Vector3(-90, 0, 0);
            var col = ps.colorOverLifetime; col.enabled = true;
            var gr = new Gradient();
            gr.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(c, 0.4f) }, new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0, 1) });
            col.color = gr;
            var e = ps.emission; e.rateOverTime = 120;
            ps.Play();
        }

        public static void Toz(Vector3 yer, Color c)
        {
            var ps = Yeni("Toz", yer, null, false, 1.5f);
            var m = ps.main;
            m.duration = 0.2f; m.loop = false;
            m.startLifetime = new ParticleSystem.MinMaxCurve(0.4f, 0.8f);
            m.startSpeed = new ParticleSystem.MinMaxCurve(1, 3);
            m.startSize = new ParticleSystem.MinMaxCurve(0.2f, 0.5f);
            m.startColor = c;
            m.gravityModifier = 0.6f;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Hemisphere; sh.radius = 0.4f; sh.rotation = new Vector3(-90, 0, 0);
            Patlat(ps, 12);
        }
    }
}

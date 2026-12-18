// Diyar: kodla üretilen meshler (ağaçlar, kayalar, kıvrık saçaklı çatılar)
using UnityEngine;

namespace Diyar
{
    public static class DMesh
    {
        // eksen boyunca incelen silindir (gövde/dal)
        public static void Govde(MeshKurucu b, int s, Vector3 a, Vector3 c, float r0, float r1, int seg)
        {
            Vector3 ek = (c - a).normalized;
            Vector3 u = Vector3.Cross(ek, Vector3.forward);
            if (u.sqrMagnitude < 0.01f) u = Vector3.Cross(ek, Vector3.right);
            u.Normalize();
            Vector3 w = Vector3.Cross(u, ek);
            for (int k = 0; k < seg; k++)
            {
                float p0 = k * Mathf.PI * 2 / seg, p1 = (k + 1) * Mathf.PI * 2 / seg;
                Vector3 d0 = Mathf.Cos(p0) * u + Mathf.Sin(p0) * w, d1 = Mathf.Cos(p1) * u + Mathf.Sin(p1) * w;
                b.Dortgen(s, c + d0 * r1, c + d1 * r1, a + d1 * r0, a + d0 * r0);
                b.Ucgen(s, c, c + d1 * r1, c + d0 * r1);
            }
        }

        // pürüzlü top (yaprak kümesi / kaya)
        public static void Top(MeshKurucu b, int s, Vector3 mer, Vector3 yaricap, int halka, int dilim, float puruz, int tohum)
        {
            Vector3 P(int i, int j)
            {
                j = ((j % dilim) + dilim) % dilim;
                float th = Mathf.PI * i / halka, ph = Mathf.PI * 2 * j / dilim;
                int jj = (i == 0 || i == halka) ? 0 : j;
                float r = 1 + (Y.Hash(i * 31 + tohum, jj * 17 + tohum * 7) - 0.5f) * 2 * puruz;
                var d = new Vector3(Mathf.Sin(th) * Mathf.Cos(ph), Mathf.Cos(th), Mathf.Sin(th) * Mathf.Sin(ph));
                return mer + Vector3.Scale(d * r, yaricap);
            }
            for (int i = 0; i < halka; i++)
                for (int j = 0; j < dilim; j++)
                {
                    if (i == 0) b.Ucgen(s, P(i, j), P(i + 1, j + 1), P(i + 1, j));
                    else if (i == halka - 1) b.Ucgen(s, P(i, j), P(i, j + 1), P(i + 1, j));
                    else b.Dortgen(s, P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j));
                }
        }

        // sarkık kenarlı koni (çam katı)
        public static void Koni(MeshKurucu b, int s, Vector3 taban, float r, float h, int seg, int tohum)
        {
            Vector3 tepe = taban + Vector3.up * h;
            Vector3 K(int k)
            {
                k %= seg;
                float p = k * Mathf.PI * 2 / seg;
                float rr = r * (0.85f + 0.3f * Y.Hash(k + tohum, tohum * 3));
                return taban + new Vector3(Mathf.Cos(p) * rr, -0.35f * Y.Hash(tohum, k * 5), Mathf.Sin(p) * rr);
            }
            for (int k = 0; k < seg; k++)
            {
                b.Ucgen(s, tepe, K(k + 1), K(k));
                b.Ucgen(s, taban + Vector3.up * 0.25f, K(k), K(k + 1));
            }
        }

        // tür: 0 çam, 1 akçaağaç, 2 kiraz, 3 yeşil yapraklı
        public static Mesh Agac(int tur, int tohum)
        {
            var b = new MeshKurucu(2);
            var r = new System.Random(tohum);
            float R() => (float)r.NextDouble();
            if (tur == 0)
            {
                float h = 8 + R() * 4;
                Govde(b, 0, Vector3.zero, new Vector3(0, h, 0), 0.38f, 0.1f, 7);
                int kat = 5 + r.Next(2);
                for (int i = 0; i < kat; i++)
                {
                    float t = i / (float)(kat - 1);
                    float y = 2.2f + t * (h - 2.6f);
                    Koni(b, 1, new Vector3(0, y, 0), 2.9f * (1 - t * 0.78f), 2.6f * (1 - t * 0.35f), 10, tohum + i * 13);
                }
            }
            else
            {
                float h = 3.6f + R() * 1.8f;
                Vector3 tepe = new Vector3((R() - 0.5f) * 0.8f, h, (R() - 0.5f) * 0.8f);
                Govde(b, 0, Vector3.zero, tepe, 0.34f, 0.2f, 7);
                float buyuk = tur == 2 ? 2.3f : 2.6f;
                Top(b, 1, tepe + Vector3.up * 1.4f, new Vector3(buyuk, buyuk * 0.75f, buyuk), 4, 8, 0.18f, tohum);
                int dal = 4 + r.Next(3);
                for (int i = 0; i < dal; i++)
                {
                    float a = (i + R() * 0.5f) * Mathf.PI * 2 / dal;
                    float uz = 1.6f + R() * 1.2f;
                    Vector3 bas = tepe * (0.55f + R() * 0.3f);
                    Vector3 uc = tepe + new Vector3(Mathf.Cos(a) * uz, 0.2f + R() * 0.9f, Mathf.Sin(a) * uz);
                    Govde(b, 0, bas, uc, 0.14f, 0.07f, 5);
                    float rr = 1.2f + R() * 0.8f;
                    Top(b, 1, uc + Vector3.up * 0.3f, new Vector3(rr, rr * 0.72f, rr), 4, 7, 0.2f, tohum + i * 7);
                }
            }
            return b.Bitir();
        }

        public static Mesh Kaya(int tohum, float puruz = 0.28f)
        {
            var b = new MeshKurucu(1);
            Top(b, 0, Vector3.zero, new Vector3(1, 0.7f, 1.15f), 5, 8, puruz, tohum);
            return b.Bitir();
        }

        // kıvrık saçaklı kırma çatı. g: genişlik (x), d: derinlik (z), g >= d olmalı
        public static Mesh Cati(float g, float d, float h, float tasma, float kalkis)
        {
            var b = new MeshKurucu(1);
            float W = g / 2 + tasma, D = d / 2 + tasma, r = Mathf.Max(0.01f, W - D);
            Yuz(b, new Vector2(W, D), new Vector2(-W, D), new Vector2(r, 0), new Vector2(-r, 0), h, kalkis);
            Yuz(b, new Vector2(-W, -D), new Vector2(W, -D), new Vector2(-r, 0), new Vector2(r, 0), h, kalkis);
            Yuz(b, new Vector2(W, -D), new Vector2(W, D), new Vector2(r, 0), new Vector2(r, 0), h, kalkis);
            Yuz(b, new Vector2(-W, D), new Vector2(-W, -D), new Vector2(-r, 0), new Vector2(-r, 0), h, kalkis);
            // mahya
            Govde(b, 0, new Vector3(-r - 0.3f, h + 0.05f, 0), new Vector3(r + 0.3f, h + 0.05f, 0), 0.16f, 0.16f, 6);
            return b.Bitir();
        }

        static void Yuz(MeshKurucu b, Vector2 e0, Vector2 e1, Vector2 r0, Vector2 r1, float h, float kalkis)
        {
            const int NU = 8, NV = 6;
            Vector3 P(int iu, int iv)
            {
                float u = iu / (float)NU, v = iv / (float)NV;
                Vector2 e = Vector2.Lerp(e0, e1, u), rr = Vector2.Lerp(r0, r1, u);
                Vector2 xz = Vector2.Lerp(e, rr, v);
                float uc = Mathf.Abs(u - 0.5f) * 2;
                float y = h * Mathf.Pow(v, 1.7f) + kalkis * uc * uc * uc * (1 - v) * (1 - v);
                return new Vector3(xz.x, y, xz.y);
            }
            for (int iu = 0; iu < NU; iu++)
                for (int iv = 0; iv < NV; iv++)
                    b.Dortgen(0, P(iu, iv + 1), P(iu + 1, iv + 1), P(iu + 1, iv), P(iu, iv));
        }
    }
}

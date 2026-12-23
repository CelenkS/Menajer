# 3D varlık lisansları (assets/3d)

## player.bin — oyuncu gövdesi, saç kabukları, yüz/vücut varyasyonları
Üretim: `v2/tools/player-mesh/build.mjs` (oyunda çalışmaz; bir kez çalıştırılıp çıktı depoya konur).

Kaynak dosyalar (hepsi **CC0 1.0 Universal**, MakeHuman projesi, Data Collection AB / Joel Palmius / Jonas Hauquier;
"These assets have been released under CC0 1.0 Universal" — https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md, bölüm C):

| Dosya | Yol (makehumancommunity/makehuman, master, `makehuman/data/`) | Lisans |
|---|---|---|
| base.obj (hm08 taban mesh) | 3dobjs/base.obj | CC0 1.0 (dosya başlığında: "explicitly released as CC0 in september 2020") |
| default_weights.mhw | rigs/default_weights.mhw | CC0 (dosyada `"license": "CC0"`) |
| caucasian-male-young.target, african-male-young.target, asian-male-young.target | targets/macrodetails/ | CC0 1.0 (dosya başlığı) |
| universal-male-young-maxmuscle-averageweight.target, universal-male-young-averagemuscle-minweight.target | targets/macrodetails/ | CC0 1.0 |
| male-young-averagemuscle-averageweight-idealproportions.target | targets/macrodetails/proportions/ | CC0 1.0 |

İndirme kaynağı: raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/...
Gerçek bir kişinin benzerliği kullanılmadı: taban mesh genel bir insan modelidir; yüzler hedeflerin rastgele
karışımıyla ve gölgelendiricide boyanan kaş/sakal ile çeşitlenir.

Forma, numara, arma: oyunun kendi üretimi (`src/render/kits.js`, `src/render3d/body.js` atlası). Gerçek kulüp forması,
logo veya marka yok.

## Kod kopyaları (MIT)
- `vendor/three/addons/postprocessing/*`, `vendor/three/addons/shaders/*`: three.js r187 (npm `three@0.187.0`,
  `examples/jsm/`), MIT — `vendor/three/LICENSE`. Tek değişiklik: `from 'three'` yerine göreli yol.
- `tools/player-mesh/meshopt_simplifier.module.js`: meshoptimizer (Arseny Kapoulkine), MIT; three.js r187
  `examples/jsm/libs/` içindeki kopya. Yalnız derleme aracında kullanılır, oyuna yüklenmez.

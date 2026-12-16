// In-possession / out-of-possession roles: UI-side STUB of the data T2 will export from src/match/roles2.js
// (spec: studio design ip-oop-roles.md §1–3B). Shapes match the spec so the adapter (ipoop.js) can switch to the
// engine tables without UI changes. Only names, descriptions, key attributes, lane declarations and the few
// geometry fields the static preview needs are here; the engine owns the real parameters.

/** @typedef {{id:string, n:string, g:string[], d:string, key:Record<string,number>, plus:string, minus:string, occ?:{build:string, final:string, run:string}, run?:[string,number]|null, fam:string, geo:Record<string,any>, phase:'ip'|'oop'}} RoleDef */

const kv = (s) => Object.fromEntries((s || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [k, v] = x.split(' '); return [k, +v]; }));
/**
 * Role row: id, name, groups, description, key ("pas 1.5, vis 1"), "Artı / Bedel", occ "build|final|run", run [type, rate], geometry.
 * @returns {RoleDef}
 */
const R = (phase, id, n, g, d, key, ab, occ, run, geo = {}, fam = '') => {
  const [plus, minus] = ab.split(' / ');
  const [build = '', final = '', rn = ''] = (occ || '').split('|');
  return { id, n, g, d, key: kv(key), plus: plus || '', minus: minus && minus !== '–' ? minus : '', occ: phase === 'ip' ? { build, final, run: rn } : undefined, run: run || null, fam, geo, phase };
};

const OUT = ['FB', 'WB'];
/** In-possession roles (38). occ cells: lanes W/H/C (own side), "/" for alternatives, zone digits; ":w" weight (default 1). */
export const IP_ROLES = Object.fromEntries([
  R('ip', 'i_gk', 'Kaleci', ['GK'], 'Güvenli oynar; baskı varsa uzun vurur.', 'kic 1, thr 1, cmp 0.5', 'Az hata / Pres altında top uzun gider, top kaybı', '||', null, {}, 'gk'),
  R('ip', 'i_gkb', 'Oyun kurucu kaleci', ['GK'], 'Stoperlerin arkasında yükselip kısa pasla oyunu kurar.', 'pas 1.5, cmp 1.5, fir 1, vis 0.5, kic 0.5', 'Pres kırar, kurulumda +1 adam / Kendi kalesi önünde top kaybı, lob riski', '||', null, { push: 8 }, 'gk'),
  R('ip', 'i_cb', 'Stoper', ['CB'], 'Geride kalır, basit ve güvenli pas verir.', 'pos 0.5, cmp 0.5', 'Sağlam arka / İleriye katkı yok', 'C1||', null, {}, 'build'),
  R('ip', 'i_bpd', 'Oyun kurucu stoper', ['CB'], 'Hatlar arasına dikine pas arar.', 'pas 1.5, vis 1, cmp 1, fir 0.6', 'İlerleme / Kendi yarı sahasında riskli kayıp', 'C1||', null, {}, 'build'),
  R('ip', 'i_ccb', 'Topla çıkan stoper', ['CB'], 'Önü boşsa topu sürerek orta sahaya taşır.', 'dri 1.5, cmp 1, fir 0.8, dec 0.8, pac 0.8', 'Bir rakibi üstüne çeker, sayı üstünlüğü / Kayıpta arkada 1 kişi eksik', 'C1|C2:0.5|', null, { push: 3 }, 'build'),
  R('ip', 'i_wcb', 'Kenar stoper', ['CB'], 'Üçlü savunmanın kenarında genişler, kanat bekin arkasından bindirir.', 'sta 1, pac 1, pas 0.8, cro 0.8, dri 0.8', 'Kanatta 2’ye 1 / Kanat arkası kontra', 'H1|H2|W3:0.4', ['overlap', 0.4], { push: 6, width: 0.6 }, 'width'),
  R('ip', 'i_fb', 'Bek', OUT, 'Dengeli: geniş durur, fırsat olursa bindirir.', '', 'Dengeli / –', 'W2|W2:0.6 W3:0.4|W3:0.4', ['overlap', 0.4], { push: 6, width: 0.9 }, 'width'),
  R('ip', 'i_ofb', 'Bindiren bek', OUT, 'Kanadın dışından sürekli bindirir, orta yapar.', 'sta 1.5, cro 1.5, pac 1, wor 1, otb 0.8', 'Kanatta adam fazlası, orta / Arkası boş, kondisyon', 'W2|W3|W34:0.8', ['overlap', 0.8], { push: 12, width: 1 }, 'width'),
  R('ip', 'i_ufb', 'İçeriden bindiren bek', OUT, 'Kanat oyuncusu kenardayken onun içinden, iç koridordan ceza sahasına koşar.', 'otb 1.2, sta 1.2, pas 1, dec 1, acc 0.8', 'Açık kanatla ideal, iç koridorda adam fazlası / Arkası boş, kayıpta kanat açık', 'W2|H2|H34:0.7', ['underlap', 0.7], { push: 10, width: 0.4 }, 'inside'),
  R('ip', 'i_ifb', 'İçe kayan bek', OUT, 'Oyun kurulurken ön liberonun yanına girer, orta sahada adam fazlası yaratır.', 'pas 1.5, dec 1, pos 1, fir 1, cmp 1, tec 0.6', 'Orta sahada üstünlük, kontraya karşı merkez kapalı / Kanat oyuncusu yalnız, kayıpta kanat açık', 'H/C2|H2|', null, { tuck: { d: 0.3, l: 0.22 } }, 'inside'),
  R('ip', 'i_sfb', 'Geride kalan bek', OUT, 'Stoperlerin yanında kalıp üçlü arka hat kurar.', 'pos 1.5, pas 1, dec 1, cmp 0.8', 'Güçlü geri dörtlü / Hücumda o kanatta genişlik yok', 'W1|W/H12|', null, { push: -2, width: 0.1 }, 'build'),
  R('ip', 'i_wb', 'Kanat bek', OUT, 'O kanadın tek genişlik kaynağı; kanat oyuncusu kadar yükselir.', 'sta 2, pac 1.5, cro 1.5, dri 1, wor 1', 'Sürekli genişlik / Geri dönüş mesafesi uzun', 'W2|W3|W34:0.6', ['overlap', 0.6], { push: 16, width: 1 }, 'width'),
  R('ip', 'i_pwb', 'Oyun kurucu bek', OUT, 'Son üçlükte iç koridora girip oyunu yönlendirir.', 'pas 1.5, vis 1.5, tec 1, fir 1, dec 1', 'Yaratıcılık iki kanalda / Kanat boş, kayıpta açıkta', 'W2|H3|H3:0.3', null, { push: 8, tuck: { d: 0.55, l: 0.45 } }, 'inside'),
  R('ip', 'i_anc', 'Çapa', ['DM'], 'Stoperlerin önünde sabit durur; kısa ve güvenli pas.', 'pos 1.5, pas 1, dec 1, cmp 1, tea 1', 'Kontraya karşı kalkan / İleri pas az', 'C12|C2|', null, { push: -4 }, 'build'),
  R('ip', 'i_dlp', 'Derin oyun kurucu', ['DM', 'CM'], 'Oyunu derinden kurar; uzun ve dikine pas atar.', 'pas 2, vis 2, tec 1, cmp 1, fir 1', 'İlerleme, uzun top / Hedef olur, riskli pas kaybı', 'C2|C/H2|', null, { push: -2, pm: 1 }, 'build'),
  R('ip', 'i_hb', 'Araya düşen ön libero', ['DM'], 'Kurulumda iki stoperin arasına iner, stoperler kenara açılır.', 'pos 1.5, pas 1.2, cmp 1, dec 1, hea 0.5', 'Pres kırma, kurulumda üçlü / Orta sahada 1 kişi eksik', 'C1|C2|', null, { tuck: { d: -0.03, l: 0 } }, 'build'),
  R('ip', 'i_reg', 'Regista', ['DM'], 'Topu sık ister, serbest dolaşır; riskli pas ve uzaktan şut.', 'pas 2, vis 2, fla 1, tec 1, fir 1', 'Oyun onun üstünden akar / Dolaştıkça merkez açılır, top kaybı', 'C2|C/H2|', null, { push: 2, pm: 1 }, 'build'),
  R('ip', 'i_cm', 'Merkez orta saha', ['CM'], 'Dengeli: pas bağlar, fırsatta ileri çıkar.', '', 'Dengeli / –', 'H/C2|H23:0.5|', null, {}, 'link'),
  R('ip', 'i_box', 'Koşucu orta saha', ['CM'], 'Geriden ceza sahasına geç koşular yapar.', 'otb 1.5, sta 1.5, fin 1, wor 1, lon 0.5', 'Ceza sahasında ekstra adam / Arka koruma zayıf, kondisyon', 'H2|H3|C/H4:0.4', ['late', 0.4], { push: 6 }, 'runner'),
  R('ip', 'i_ap', 'Oyun kurucu orta saha', ['CM'], 'Hatlar arasında topu ister, son pası arar.', 'vis 2, pas 1.5, tec 1, fir 1, dec 1', 'Fırsat yaratma / Top kaybı', 'H/C2|C3|', null, { push: 4, pm: 1 }, 'link'),
  R('ip', 'i_hs', 'Koridor orta sahası', ['CM'], 'İç koridora kayar, kanatla bek arasından ileri koşar.', 'dri 1.5, otb 1, tec 1, fir 1, pas 1', 'Yarım alanda üstünlük / Merkez boşalır', 'H2|H3|H4:0.35', ['channel', 0.35], { push: 8, width: -0.1 }, 'inside'),
  R('ip', 'i_wcm', 'Kanada açılan orta saha', ['CM'], 'Kanat oyuncusu içeri girince kanatta genişliği o verir.', 'sta 1.5, cro 1, pas 1, wor 1, pac 0.8', 'Ters kanat ya da iç forvetle uyum / Merkezde 1 kişi eksik', 'H2|W3|', null, { push: 4, width: 0.85 }, 'width'),
  R('ip', 'i_wm', 'Kanat orta saha', ['WM', 'W'], 'Dengeli: kanatta durur, hem pas hem orta.', '', 'Dengeli / –', 'W2|W3|', null, { width: 0.85 }, 'width'),
  R('ip', 'i_w', 'Açık kanat', ['WM', 'W'], 'Çizgide kalır, adam eksiltip orta yapar.', 'dri 2, pac 1.5, cro 1.5, acc 1', 'Bloğu genişletir, orta / Kutuda az adam', 'W2|W3|W34:0.2', ['behind', 0.2], { width: 1 }, 'width'),
  R('ip', 'i_iw', 'Ters kanat', ['WM', 'W'], 'İçe kat edip pas ya da şut arar.', 'dri 1.5, pas 1, vis 1, tec 1, fla 0.8', 'Merkeze tehdit / Kanat genişliği beke kalır', 'W2|W3:0.4 H3:0.6|', null, { width: 0.6, inside: 0.6 }, 'inside'),
  R('ip', 'i_if', 'İç forvet', ['WM', 'W'], 'İçe kat edip kaleye gider, savunma arkasına koşar.', 'fin 1.5, otb 1.2, dri 1, acc 1, cmp 0.8', 'Gol tehdidi / Orta azalır, bek yalnız kalır', 'W/H2|H3|H/C4:0.6', ['behind', 0.6], { width: 0.3, inside: 1 }, 'inside'),
  R('ip', 'i_wp', 'Kanat oyun kurucu', ['WM', 'W'], 'İç koridora kayar, oyunu oradan yönlendirir.', 'pas 1.5, vis 1.5, tec 1, fir 1, dec 1', 'Yaratıcılık / Genişlik yok, top kaybı', 'H2|H23|', null, { width: 0.35, pm: 0.8 }, 'inside'),
  R('ip', 'i_hw', 'Yarım kanat', ['WM', 'W', 'AM'], 'İç koridorda yüksekte durur; stoperle bek arasına koşar.', 'otb 1.5, acc 1.2, fin 1, dec 1, fir 0.8', 'Gol tehdidi iç koridordan / Kanadı başkası doldurmalı', 'H2|H3|H4:0.6', ['channel', 0.6], { push: 6, tuck: { d: 0.9, l: 0.45 } }, 'inside'),
  R('ip', 'i_am', 'On numara', ['AM'], 'Hatlar arasında durur; son pas ve şut.', '', 'Dengeli / –', 'C3|C3|C4:0.25', ['behind', 0.25], { push: 2 }, 'link'),
  R('ip', 'i_ss', 'Gölge forvet', ['AM'], 'Forvetin arkasından ceza sahasına koşar.', 'otb 2, fin 1.5, acc 1, cmp 0.8', 'İkinci golcü / Bağlantı oyunu azalır', 'C3|C3|C4:0.75', ['box', 0.75], { push: 9 }, 'runner'),
  R('ip', 'i_fr', 'Serbest on numara', ['AM'], 'Topu almak için sahanın her yerine gider.', 'vis 1.5, fla 1.5, tec 1, dri 1, fir 1', 'En yaratıcı rol / Yapı bozulur, savunmaya uzaktan döner', 'C3:0.5 H3:0.25|C3:0.5 H3:0.25|', null, { pm: 1 }, 'link'),
  R('ip', 'i_st', 'Santrfor', ['ST'], 'Dengeli: hem topu tutar hem arkaya koşar.', '', 'Dengeli / –', 'C34|C4|C4:0.5', ['behind', 0.5], {}, 'link'),
  R('ip', 'i_af', 'Derin koşu forveti', ['ST'], 'Sürekli son adamın omzunda durur, arkaya koşar.', 'acc 1.5, pac 1, otb 1, fin 0.5', 'Savunmayı geri iter / Bağlantı az, ofsayt', 'C4|C4|C/H4:0.9', ['behind', 0.9], { push: 2 }, 'runner'),
  R('ip', 'i_p', 'Fırsatçı golcü', ['ST'], 'Ceza sahasında bekler; tek dokunuşla bitirir.', 'fin 1, ant 1, cmp 0.5', 'Yüksek şut kalitesi / Oyuna katkı yok', 'C4|C4|C4:0.8', ['box', 0.8], { push: 2 }, 'runner'),
  R('ip', 'i_tm', 'Hedef santrfor', ['ST'], 'Uzun ve havadan topları tutar, takımı yukarı taşır.', 'hea 2, str 2, jum 1.5, bra 1', 'Uzun top ve orta hedefi / Yavaş, arkaya koşu yok', 'C4|C4|', ['behind', 0.15], {}, 'link'),
  R('ip', 'i_f9', 'Sahte 9', ['ST'], 'Orta sahaya geri gelir; stoperleri yerinden oynatır.', 'pas 1.5, vis 1.5, dri 1, tec 1', 'Orta sahada adam fazlası / Ceza sahasında kimse yok, koşucu ister', 'C3|C23|', null, { drop: 12, pm: 0.8 }, 'link'),
  R('ip', 'i_cf', 'Kanal forveti', ['ST'], 'Stoperle bek arasındaki kanala koşar, kenara çeker.', 'acc 1.5, otb 1.2, dri 1, wor 0.8', 'Stoperi kenara çeker / Merkezde kutu varlığı azalır', 'H34|H4|H4:0.8', ['channel', 0.8], { width: 0.1 }, 'runner'),
  R('ip', 'i_dlf', 'Bağlantı forveti', ['ST'], 'Topu geri gelip alır, oyunu bağlar.', 'pas 1, fir 1, str 1, dec 0.8', 'Bağlantı / Derin koşu yok', 'C3|C3|C4:0.2', ['behind', 0.2], { drop: 7, pm: 0.5 }, 'link'),
].map((r) => [r.id, r]));

const MID = ['DM', 'CM'], WIDE = ['WM', 'W', 'AM'];
/** Out-of-possession roles (23). geo: depth (m), band (block depth 0..1), narrow, stayUp. */
export const OOP_ROLES = Object.fromEntries([
  R('oop', 'o_gkl', 'Çizgi kalecisi', ['GK'], 'Kalesinde kalır; arkaya atılan toplara çıkmaz.', 'ref 1, han 1, pos 1', 'Lob ve uzaktan şutta güvenli / Yüksek savunmanın arkası açık', '', null, {}, 'gk'),
  R('oop', 'o_gks', 'Süpürücü kaleci', ['GK'], 'Savunma arkasına atılan topları önden karşılar.', 'one 2, acc 1.5, ant 1, com 1', 'Yüksek çizgiye izin verir / Yanlış çıkışta boş kale', '', null, { depth: 6 }, 'gk'),
  R('oop', 'o_cbz', 'Alan stoperi', ['CB'], 'Çizgiyi korur; bölgesine gireni alır.', 'pos 1, con 1', 'Dengeli / –', '', null, {}, 'block'),
  R('oop', 'o_cbs', 'Öne çıkan stoper', ['CB'], 'Önünde topla buluşan forvete hemen basar.', 'tck 1.5, agg 1, bra 1, acc 1, ant 0.8', 'Forvet dönemez / Arkası boşalır, faul', '', null, { depth: 2 }, 'press'),
  R('oop', 'o_cbc', 'Kollayan stoper', ['CB'], 'Çizginin biraz gerisinde kalıp derinliği kapatır.', 'pac 1.5, ant 1.5, pos 1, con 1', 'Arkaya top tehlikesi azalır / Ofsayt tuzağı bozulur, çizgi önü alan', '', null, { depth: -2 }, 'block'),
  R('oop', 'o_fbd', 'Savunan bek', OUT, 'Kanadını tutar, arkaya koşanı izler.', 'mar 1, ant 1, con 1', 'Dengeli / –', '', null, {}, 'block'),
  R('oop', 'o_fbp', 'Presçi bek', OUT, 'Rakip kanat topu alınca öne çıkıp erken basar.', 'acc 1.5, wor 1.5, tck 1.2, sta 1, agg 0.8', 'Kanatta top kazanma / Arkası boş, stoper kenara çekilir', '', null, { depth: 4 }, 'press'),
  R('oop', 'o_fbn', 'Daralan bek', OUT, 'Stoperin yanına sokulur; kanadı kanat oyuncusuna bırakır.', 'pos 2, mar 1.5, hea 1, con 1', 'Ceza sahası önü kapalı / Orta ve kanatta bire bir', '', null, { depth: -1, narrow: 0.6 }, 'block'),
  R('oop', 'o_mz', 'Alan orta sahası', MID, 'Bölgesini tutar; yakına gelen topa gider.', '', 'Dengeli / –', '', null, {}, 'block'),
  R('oop', 'o_scr', 'Perdeleyen orta saha', MID, 'Topa gitmez; pas kanallarını kapatır, savunmanın önünü korur.', 'pos 2, ant 1.5, tea 1, con 1, dec 1', 'Hatlar arası kapalı / Rakip orta saha rahat döner', '', null, { depth: -2 }, 'block'),
  R('oop', 'o_bwm', 'Presçi orta saha', MID, 'Bölgesine gelen topa saldırır, ikili mücadeleye girer.', 'tck 1.5, wor 1.5, agg 1.2, sta 1, acc 0.8', 'Top kazanma / Arkası açılır, faul, kondisyon', '', null, { depth: 3 }, 'press'),
  R('oop', 'o_wcv', 'Kenarı kapatan orta saha', MID, 'Topun olduğu kanada kayıp beke yardım eder.', 'wor 1.5, sta 1, pos 1, tea 1, pac 0.8', 'Kanatta 2’ye 1 savunma / Oyunun yönü değişince merkez açık', '', null, { depth: -1 }, 'mark'),
  R('oop', 'o_trk', 'Takipçi orta saha', MID, 'Bölgesinden koşanı ceza sahasına kadar takip eder.', 'mar 1.5, wor 1.5, sta 1, ant 1, pac 0.8', 'Geç koşular kapanır / Adamına çekilir, alan boşalır', '', null, {}, 'mark'),
  R('oop', 'o_wtr', 'Geri dönen kanat', WIDE, 'Bekin önüne iner; savunmada dörtlü ya da beşli hat kurar.', 'wor 1, sta 1, tea 0.8', 'Kanat kapalı / Kontra çıkışı uzak', '', null, { band: 0.33 }, 'block'),
  R('oop', 'o_wpr', 'Presçi kanat', WIDE, 'Rakip stoper ya da beke içeriden dışarı doğru basar.', 'acc 1.5, wor 1.5, sta 1.2, agg 0.8, ant 0.8', 'Önde top kazanma / Bek arkası boş, kondisyon', '', null, { depth: 6 }, 'press'),
  R('oop', 'o_whi', 'Yukarıda bekleyen kanat', WIDE, 'Savunmaya az katılır, kontra için kenarda bekler.', 'pac 1, acc 1, otb 0.5', 'Hızlı kontra / Savunmada 10 kişi, bek 2’ye 1 kalır', '', null, { stayUp: 0.8 }, 'counter'),
  R('oop', 'o_amd', 'Geri dönen on numara', ['AM'], 'Orta saha hattına iner; 4-5-1 kurar.', 'wor 1.5, tea 1.2, pos 1, sta 1', 'Kalabalık orta / Kontrada ilk pas uzak', '', null, { band: 0.4 }, 'block'),
  R('oop', 'o_amp', 'Pivotu kapatan on numara', ['AM'], 'Rakibin ön liberosunu gölgesinde tutar.', 'tea 1.5, pos 1.5, ant 1, wor 1, dec 1', 'Rakip merkezden kuramaz / Topa baskı yok', '', null, {}, 'mark'),
  R('oop', 'o_amh', 'Presçi on numara', ['AM'], 'Forvetle birlikte ilk pres hattına çıkar.', 'wor 1.5, sta 1.5, acc 1, agg 1', 'Önde pres ikilisi / Orta saha 1 eksik', '', null, { depth: 6 }, 'press'),
  R('oop', 'o_stp', 'Presçi forvet', ['ST'], 'Stoperlere ve kaleciye basar.', 'wor 2, sta 1.5, acc 1, agg 1, ant 0.5', 'Önde top kazanma / Kondisyon, pres kırılınca boşluk', '', null, { depth: 4 }, 'press'),
  R('oop', 'o_sts', 'Gölge kapatan forvet', ['ST'], 'Basmaz; ön liberoya giden pası keser.', 'tea 1.5, pos 1, ant 1, wor 1, dec 1', 'Rakibi kenara yönlendirir / Stoperler rahat', '', null, { depth: -3 }, 'mark'),
  R('oop', 'o_sth', 'Yukarıda bekleyen forvet', ['ST'], 'Savunmaya katılmaz; kontrada ilk pas için bekler.', 'pac 1, acc 1, otb 1', 'Kontra çıkış noktası / Savunmada 10 kişi', '', null, { stayUp: 1 }, 'counter'),
  R('oop', 'o_std', 'Geri dönen forvet', ['ST'], 'Orta saha hattının önüne iner.', 'wor 1.5, tea 1, sta 1, pos 0.8', 'Kompakt blok / Kontrada önde kimse yok', '', null, { band: 0.72 }, 'block'),
].map((r) => [r.id, r]));

export const DEFAULT_IP = { GK: 'i_gk', CB: 'i_cb', FB: 'i_fb', WB: 'i_wb', DM: 'i_anc', CM: 'i_cm', WM: 'i_wm', W: 'i_w', AM: 'i_am', ST: 'i_st' };
export const DEFAULT_OOP = { GK: 'o_gkl', CB: 'o_cbz', FB: 'o_fbd', WB: 'o_fbd', DM: 'o_scr', CM: 'o_mz', WM: 'o_wtr', W: 'o_wtr', AM: 'o_amd', ST: 'o_sth' };

/** Legacy (role, duty) → [IP, OOP]; '*' is the fallback for any duty. §1.5 */
export const LEGACY_MAP = {
  gk: { '*': ['i_gk', 'o_gkl'] }, sk: { '*': ['i_gkb', 'o_gks'] },
  cd: { '*': ['i_cb', 'o_cbz'], st: ['i_cb', 'o_cbs'], co: ['i_cb', 'o_cbc'] }, bpd: { '*': ['i_bpd', 'o_cbz'], st: ['i_bpd', 'o_cbs'], co: ['i_bpd', 'o_cbc'] }, ncb: { '*': ['i_cb', 'o_cbz'], st: ['i_cb', 'o_cbs'] },
  fb: { de: ['i_sfb', 'o_fbd'], su: ['i_fb', 'o_fbd'], at: ['i_ofb', 'o_fbd'], '*': ['i_fb', 'o_fbd'] },
  wb: { de: ['i_fb', 'o_fbd'], su: ['i_wb', 'o_fbd'], at: ['i_wb', 'o_fbp'], '*': ['i_wb', 'o_fbd'] },
  ifb: { '*': ['i_ifb', 'o_fbn'] }, nfb: { '*': ['i_sfb', 'o_fbn'] }, cwb: { at: ['i_wb', 'o_fbp'], '*': ['i_wb', 'o_fbd'] },
  anc: { '*': ['i_anc', 'o_scr'] }, dlp: { de: ['i_dlp', 'o_scr'], '*': ['i_dlp', 'o_mz'] }, bwm: { '*': ['i_cm', 'o_bwm'] }, reg: { '*': ['i_reg', 'o_mz'] },
  cm: { de: ['i_cm', 'o_scr'], at: ['i_box', 'o_mz'], '*': ['i_cm', 'o_mz'] }, b2b: { '*': ['i_box', 'o_bwm'] }, ap: { at: ['i_ap', 'o_amd'], '*': ['i_ap', 'o_mz'] },
  mez: { at: ['i_hs', 'o_wcv'], '*': ['i_hs', 'o_mz'] }, car: { '*': ['i_cm', 'o_wcv'] },
  wm: { at: ['i_w', 'o_wtr'], '*': ['i_wm', 'o_wtr'] }, w: { at: ['i_w', 'o_whi'], '*': ['i_w', 'o_wtr'] }, dw: { su: ['i_wm', 'o_wpr'], '*': ['i_wm', 'o_wtr'] },
  wp: { '*': ['i_wp', 'o_wtr'] }, if: { at: ['i_if', 'o_whi'], '*': ['i_if', 'o_wtr'] }, iw: { '*': ['i_iw', 'o_wtr'] },
  am: { at: ['i_am', 'o_amp'], '*': ['i_am', 'o_amd'] }, ss: { '*': ['i_ss', 'o_amp'] }, trq: { '*': ['i_fr', 'o_amp'] },
  af: { '*': ['i_af', 'o_sth'] }, p: { '*': ['i_p', 'o_sth'] }, tm: { at: ['i_tm', 'o_sth'], '*': ['i_tm', 'o_sts'] }, f9: { '*': ['i_f9', 'o_sts'] },
  pf: { at: ['i_af', 'o_stp'], '*': ['i_st', 'o_stp'] }, cf: { at: ['i_st', 'o_sth'], '*': ['i_st', 'o_sts'] }, dlf: { at: ['i_dlf', 'o_sth'], '*': ['i_dlf', 'o_sts'] },
};
/** IP role → nearest legacy [role, duty] (what the current engine plays until T2's v2 engine lands). */
export const REVERSE_MAP = {
  i_gk: ['gk', 'de'], i_gkb: ['sk', 'su'], i_cb: ['cd', 'de'], i_bpd: ['bpd', 'de'], i_ccb: ['bpd', 'de'], i_wcb: ['cd', 'de'],
  i_fb: ['fb', 'su'], i_ofb: ['fb', 'at'], i_ufb: ['fb', 'at'], i_ifb: ['ifb', 'de'], i_sfb: ['fb', 'de'], i_wb: ['wb', 'su'], i_pwb: ['ifb', 'de'],
  i_anc: ['anc', 'de'], i_dlp: ['dlp', 'de'], i_hb: ['anc', 'de'], i_reg: ['reg', 'su'], i_cm: ['cm', 'su'], i_box: ['b2b', 'su'], i_ap: ['ap', 'su'], i_hs: ['mez', 'su'], i_wcm: ['car', 'su'],
  i_wm: ['wm', 'su'], i_w: ['w', 'at'], i_iw: ['iw', 'su'], i_if: ['if', 'at'], i_wp: ['wp', 'su'], i_hw: ['if', 'su'],
  i_am: ['am', 'su'], i_ss: ['ss', 'at'], i_fr: ['trq', 'at'], i_st: ['cf', 'su'], i_af: ['af', 'at'], i_p: ['p', 'at'], i_tm: ['tm', 'su'], i_f9: ['f9', 'su'], i_cf: ['cf', 'at'], i_dlf: ['dlf', 'su'],
};
/** OOP roles that change the legacy mirror (the legacy engine has one role per slot). */
export const OOP_LEGACY = { o_stp: ['pf', 'su'], o_bwm: ['bwm', 'su'], o_cbs: ['cd', 'st'], o_cbc: ['cd', 'co'], o_fbn: ['nfb', 'de'] };

/** IP-only shapes (§1.2). */
const S = (slot, d, l, g) => ({ slot, d, l, g });
const BACK3 = [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB')];
const FIVE = [S('AML', 0.95, -0.92, 'W'), S('AMCL', 0.84, -0.38, 'AM'), S('ST', 1, 0, 'ST'), S('AMCR', 0.84, 0.38, 'AM'), S('AMR', 0.95, 0.92, 'W')];
export const IP_EXTRA = {
  '3-2-5': [...BACK3, S('DML', 0.3, -0.25, 'DM'), S('DMR', 0.3, 0.25, 'DM'), ...FIVE],
  '2-3-5': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.38, 'CB'), S('DCR', 0, 0.38, 'CB'), S('DML', 0.32, -0.48, 'DM'), S('DM', 0.26, 0, 'DM'), S('DMR', 0.32, 0.48, 'DM'), ...FIVE],
  '3-2-4-1': [...BACK3, S('DML', 0.3, -0.25, 'DM'), S('DMR', 0.3, 0.25, 'DM'), S('WBL', 0.7, -0.95, 'WB'), S('AML', 0.8, -0.36, 'AM'), S('AMR', 0.8, 0.36, 'AM'), S('WBR', 0.7, 0.95, 'WB'), S('ST', 1, 0, 'ST')],
  '4-2-2-2': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'), S('DML', 0.3, -0.27, 'DM'), S('DMR', 0.3, 0.27, 'DM'), S('AML', 0.78, -0.42, 'AM'), S('AMR', 0.78, 0.42, 'AM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
};
export const SUGGEST_IP = {
  '4-2-3-1': ['4-2-3-1', '3-2-5', '3-2-4-1'], '4-3-3': ['4-3-3', '3-2-5', '2-3-5'], '4-4-2': ['4-4-2', '4-2-2-2', '3-2-5'], '4-1-4-1': ['4-3-3', '3-2-5', '2-3-5'],
  '4-4-1-1': ['4-4-1-1', '4-2-3-1', '4-2-2-2'], '4-3-1-2': ['4-3-1-2', '4-2-2-2'], '3-5-2': ['3-5-2', '3-2-5', '3-2-4-1'], '3-4-3': ['3-4-3', '3-2-5', '3-2-4-1'],
  '3-4-2-1': ['3-4-2-1', '3-2-5', '3-2-4-1'], '5-3-2': ['3-5-2', '5-3-2', '3-2-5'], '5-4-1': ['3-4-3', '3-4-2-1', '5-4-1'],
};
/** Soft rule: which IP groups a slot may take from its OOP group (§3.1). */
export const ALLOWED_IP_GROUP = { GK: ['GK'], CB: ['CB', 'DM'], FB: ['FB', 'WB', 'CB', 'DM'], WB: ['WB', 'FB', 'CB', 'WM', 'W'], DM: ['DM', 'CB', 'CM'], CM: ['CM', 'DM', 'AM', 'W'], WM: ['WM', 'W', 'WB', 'AM'], W: ['W', 'WM', 'AM', 'ST'], AM: ['AM', 'CM', 'ST', 'W'], ST: ['ST', 'AM', 'W'] };

/** Phase attribute profiles (§2.0). IP = the legacy group profile with tackling and marking scaled by 0.3. */
const KEY = {
  GK: 'ref 3, han 2, one 2, aer 1.5, cmd 1, kic 1, pos 1, com 0.5, cmp 0.5', CB: 'tck 2, mar 2, hea 2, pos 2, jum 1.5, str 1.5, ant 1, cmp 1, pac 1, dec 0.5, con 1',
  FB: 'tck 1.5, mar 1.5, pos 1.5, pac 1.5, sta 1.2, cro 1, wor 1, pas 0.8, ant 0.8, acc 1', WB: 'pac 1.5, sta 1.5, cro 1.5, wor 1.2, tck 1, dri 1, acc 1.2, otb 0.8, mar 0.8, pas 0.8',
  DM: 'tck 1.5, pos 2, ant 1.5, pas 1.5, dec 1.2, mar 1, wor 1, tea 1, cmp 1, sta 0.8, str 0.7', CM: 'pas 2, dec 1.5, fir 1.2, tec 1.2, vis 1.2, wor 1, sta 1, cmp 1, otb 0.8, tck 0.8, tea 0.8',
  WM: 'cro 1.5, pas 1.2, sta 1.2, wor 1.2, dri 1.2, pac 1.2, tec 1, dec 0.8, otb 0.8, acc 1', W: 'dri 2, pac 1.8, acc 1.8, cro 1.2, tec 1.2, fla 1, agi 1.2, otb 1, fir 1, fin 0.6',
  AM: 'pas 1.5, vis 1.8, tec 1.5, fir 1.2, dri 1.2, dec 1.2, fla 1, otb 1, lon 0.8, fin 0.8, cmp 0.8', ST: 'fin 2.5, otb 1.8, cmp 1.5, fir 1.2, ant 1.2, pac 1.2, acc 1.2, hea 1, dri 0.8, str 0.8, tec 0.6',
};
const OOPK = {
  GK: 'one 2, ref 2, cmd 1.5, aer 1.5, pos 1.5, han 1, com 1, con 0.5', CB: 'mar 2, tck 2, pos 2, hea 1.5, jum 1.5, ant 1.5, str 1, con 1, pac 1',
  FB: 'pos 1.5, tck 1.5, mar 1.5, pac 1.5, ant 1, wor 1, con 1, acc 0.8', DM: 'pos 2, tck 1.5, ant 1.5, wor 1.5, tea 1, sta 1, mar 1, dec 1',
  WM: 'wor 2, sta 1.5, tea 1.2, pos 1, pac 1, tck 0.8, mar 0.8, ant 0.8', AM: 'wor 1.5, sta 1.2, tea 1.2, ant 1, pos 0.8, agg 0.8, pac 0.8', ST: 'wor 1.5, sta 1.2, agg 1, acc 1, ant 1, pac 1, tea 0.8',
};
OOPK.WB = OOPK.FB; OOPK.CM = OOPK.DM; OOPK.W = OOPK.WM;
export const KEY_PHASE = {
  ip: Object.fromEntries(Object.entries(KEY).map(([g, s]) => { const o = kv(s); if (o.tck) o.tck *= 0.3; if (o.mar) o.mar *= 0.3; return [g, o]; })),
  oop: Object.fromEntries(Object.entries(OOPK).map(([g, s]) => [g, kv(s)])),
};

/** Player-instruction keys by phase (§1.6) and the ones a role rules out. */
export const PI_PHASE = { ip: ['shoot', 'dribble', 'cross', 'risk', 'forward', 'wide', 'runs', 'crossTgt', 'roam', 'cutIn', 'channels', 'holdUp', 'flair'], oop: ['press', 'tackle', 'tight', 'markPos'] };
export const ROLE_PI_LOCK = { i_ifb: ['wide'], i_sfb: ['forward'], i_anc: ['forward'], i_hb: ['forward'], i_w: ['wide'], i_p: ['dribble'], i_tm: ['runs'], o_stp: ['press'], o_scr: ['tight'], o_sth: ['press'], o_whi: ['press'] };

/** Turkish copy for conflicts (§3B.7). side: -1 left, 1 right. */
export const LANE_TEXT = {
  K1: { t: (s) => `${s < 0 ? 'Sol' : 'Sağ'} kanat sıkışık`, m: (s) => `${s < 0 ? 'Sol' : 'Sağ'} kanatta iki oyuncu aynı koridora koşuyor: birbirlerinin yolunu kapatırlar.` },
  K2: { t: (s) => `${s < 0 ? 'Sol' : 'Sağ'} kanat boş`, m: (s) => `${s < 0 ? 'Sol' : 'Sağ'} kanat boş: hücum daralır, orta gelmez.` },
  K3: { t: () => 'Aynı bölgede iki oyun kurucu', m: (_, a, b) => `${a || 'İki oyun kurucu'} ve ${b || 'diğeri'} aynı yere geliyor.` },
  K4: { t: () => 'Ceza sahası boş', m: () => 'Ceza sahasına giren yok.' },
  K5: { t: () => 'Arkaya koşu yok', m: () => 'Savunma arkasına koşan yok; rakip çizgisini rahatça yükseltir.' },
  K6: { t: () => 'Bek arkası açık', m: () => 'İki bek de yükseliyor: kontrada kanatlar açık.' },
  K7: { t: (s) => `${s < 0 ? 'Sol' : 'Sağ'} odak boşa gidiyor`, m: (s, crowded) => `${s < 0 ? 'Sola' : 'Sağa'} yükleniyoruz ama ${crowded ? `${s < 0 ? 'sol' : 'sağ'} kanat sıkışık` : `${s < 0 ? 'solda' : 'sağda'} genişlik yok`}.` },
};
export const SYN_TEXT = {
  S1: (s) => `${s < 0 ? 'Sol' : 'Sağ'} bekin içeriden koşusu açık kanatla iyi çalışır.`,
  S2: (s) => `${s < 0 ? 'Sol' : 'Sağ'} kanatta içe kat eden kanat ile bindiren bek birbirini tamamlar.`,
  S3: () => 'Geri gelen forvet stoperi çekiyor, arkadan koşanlar o boşluğa giriyor.',
  S4: () => 'Beklerden biri yükselirken diğeri geride: kontraya karşı denge iyi.',
};

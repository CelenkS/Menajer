// Ayarlar: appearance (theme, navigation, density, text size, colour-blind palette, motion), sound (music and effects
// separately), game flow (autosave, what stops Devam, match highlights) and the keyboard shortcut list.
// Works from the start menu (no career loaded: bare page) and in game (inside the shell).
import { h, btn, panel, pageHead, seg, toggle, kbd } from '../ds/ui.js';
import { toast } from '../ds/overlay.js';
import { sel, act } from '../port.js';
import { register } from '../router.js';
import { LANG, setLang } from '../../i18n/i18n.js';
import * as MUS from '../../audio/music.js';

function row(label, hint, control) {
  return h('div', { class: 'st-row' }, h('div', { class: 'st-row__l' }, h('b', null, label), hint && h('small', null, hint)), h('div', { class: 'st-row__c' }, control));
}
function range(label, v, on) {
  return h('label', { class: 'st-range' }, h('span', { class: 'sr' }, label),
    h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(v * 100), 'aria-label': label, onchange: (e) => on(+/** @type {HTMLInputElement} */ (e.target).value / 100) }),
    h('output', { class: 'num' }, `%${Math.round(v * 100)}`));
}

function settingsScreen() {
  const s = sel.settings();
  const set = (patch) => act.setSettings(patch);
  const stops = s.continueStops || {};
  const inGame = sel.active();
  return h('div', { class: ['set', !inGame && 'set--bare'] },
    !inGame ? h('div', { class: 'set-top' }, btn('Başlangıç', { kind: 'quiet', icon: 'back', href: '#/baslangic' })) : null,
    pageHead({ title: 'Ayarlar', sub: 'Değişiklikler hemen uygulanır ve bu cihazda saklanır' }),
    h('div', { class: 'set-grid' },
      panel('Görünüm', {},
        row('Dil · Language', 'Arayüz dili; maç anlatımı ve haberler şimdilik Türkçe', seg([{ v: 'tr', l: 'Türkçe' }, { v: 'en', l: 'English' }], LANG, (v) => { if (v !== LANG) setLang(v); }, { label: 'Dil' })),
        row('Stil', 'Yazı tipi ve renk paleti', seg([{ v: 'stad', l: 'Stadyum' }, { v: 'kurmay', l: 'Kurmay' }, { v: 'cini', l: 'Çini' }, { v: 'gece', l: 'Gece' }, { v: 'saha', l: 'Saha' }, { v: 'gunduz', l: 'Gündüz' }], s.skin || 'stad', (v) => set({ skin: v }), { label: 'Stil' })),
        row('Tema', 'Stadyum gecesi ya da gündüzü; Sistem, cihazın ayarını izler', seg([{ v: 'dark', l: 'Koyu' }, { v: 'light', l: 'Açık' }, { v: 'auto', l: 'Sistem' }], s.theme, (v) => set({ theme: v }), { label: 'Tema' })),
        row('Gezinme', 'Sol menü ya da üst çubuk', seg([{ v: 'rail', l: 'Sol menü' }, { v: 'top', l: 'Üst çubuk' }], s.nav, (v) => set({ nav: v }), { label: 'Gezinme' })),
        row('Yoğunluk', 'Sıkı görünüm tablolara daha çok satır sığdırır', seg([{ v: 'comfortable', l: 'Rahat' }, { v: 'compact', l: 'Sıkı' }], s.density, (v) => set({ density: v }), { label: 'Yoğunluk' })),
        row('Yazı boyutu', 'Tüm arayüzü büyütür', seg([{ v: 'm', l: 'Normal' }, { v: 'l', l: 'Büyük' }, { v: 'xl', l: 'Çok büyük' }], s.text, (v) => set({ text: v }), { label: 'Yazı boyutu' })),
        row('Renk körlüğüne uygun renkler', 'Yeşil ve kırmızı yerine mavi ve turuncu; harf ve şekil farkları zaten var', toggle('Renk körlüğüne uygun renkler', !!s.cb, (v) => set({ cb: v }))),
        row('Hareket', 'Azaltılmış hareket geçişleri ve sahne animasyonlarını durdurur', seg([{ v: 'auto', l: 'Cihaza göre' }, { v: 'off', l: 'Azalt' }], s.motion, (v) => set({ motion: v }), { label: 'Hareket' }))),
      panel('Ses', {},
        row('Müzik', 'Menü ve maç öncesi müziği', h('div', { class: 'st-snd' }, toggle('Müzik', !!s.music, (v) => set({ music: v })), range('Müzik sesi', s.musicVol ?? 0.6, (v) => set({ musicVol: v })))),
        row('Efektler', 'Tribün, düdük ve gol sesleri', h('div', { class: 'st-snd' }, toggle('Efektler', !!s.sfx, (v) => set({ sfx: v })), range('Efekt sesi', s.sfxVol ?? 0.8, (v) => set({ sfxVol: v })))),
        inGame && sel.me()?.club ? row('Kulüp marşı', 'Her kulübün kendi marşı var; iç saha maçında takımlar sahaya çıkarken çalar', btn('Dinle', { kind: 'ghost', icon: 'play', onClick: () => { if (!s.music) { toast('Önce müziği aç'); return; } MUS.anthem(sel.me().club.name); } })) : null),
      panel('Oyun akışı', {},
        row('Otomatik kayıt', 'Kariyer bu sıklıkla kaydedilir; elle kayıt her zaman açık', seg([{ v: 'daily', l: 'Her gün' }, { v: 'weekly', l: 'Her hafta' }, { v: 'monthly', l: 'Her ay' }], s.autosave, (v) => set({ autosave: v }), { label: 'Otomatik kayıt' })),
        row('Devam düğmesi', 'Bir basışta ne kadar ilerlensin; diğerleri Devam yanındaki oktan her zaman seçilebilir', seg([{ v: 'day', l: '1 gün' }, { v: 'match', l: 'Maça kadar' }, { v: 'event', l: 'Sonraki olaya' }], s.advMode || 'event', (v) => set({ advMode: v }), { label: 'Devam düğmesi' })),
        row('İlerleme hızı', 'Birden çok gün ilerlerken her günün ekranda kalma süresi', seg([{ v: 'slow', l: 'Yavaş' }, { v: 'normal', l: 'Normal' }, { v: 'fast', l: 'Hızlı' }, { v: 'instant', l: 'Anında' }], s.advPace || 'normal', (v) => set({ advPace: v }), { label: 'İlerleme hızı' })),
        row('Devam şu durumlarda dursun: e-posta', 'Önemli: yalnız karar isteyen e-postalar', seg([{ v: 'important', l: 'Önemli' }, { v: 'all', l: 'Hepsi' }, { v: 'none', l: 'Hiçbiri' }], stops.mail || 'important', (v) => set({ continueStops: { ...stops, mail: v } }), { label: 'E-postada dur' })),
        row('Gözlem raporu gelince', null, toggle('Gözlem raporunda dur', stops.scout !== false, (v) => set({ continueStops: { ...stops, scout: v } }))),
        row('Transfer döneminin son günü', null, toggle('Son günde dur', stops.deadline !== false, (v) => set({ continueStops: { ...stops, deadline: v } }))),
        row('Maç anlatımı', 'Kariyer haberleri ve özetlerde gösterilecek anlar', seg([{ v: 'all', l: 'Tümü' }, { v: 'key', l: 'Önemli anlar' }, { v: 'goals', l: 'Yalnız goller' }], s.matchHighlights || 'key', (v) => set({ matchHighlights: v }), { label: 'Maç anlatımı' }))),
      matchPanel(),
      backupPanel(inGame),
      panel('Klavye kısayolları', { cls: 'set-kbdp' },
        h('dl', { class: 'set-keys' }, [
          [[kbd('Boşluk')], 'Devam'], [[kbd('/')], 'Arama'], [[kbd('Ctrl'), '+', kbd('K')], 'Arama'], [[kbd('Alt'), '+', kbd('1–8')], 'Bölümler arasında geç'],
          [[kbd('Alt'), '+', kbd('←')], 'Geri'], [[kbd('Esc')], 'Pencereyi kapat'], [[kbd('?')], 'Kısayol listesi'],
        ].map(([k, d]) => h('div', null, h('dt', null, k), h('dd', null, d))))),
      panel('Hakkında', {},
        h('p', { class: 'set-about' }, 'Futbol Menajer 26, sürüm 0.1. Oyun çevrimdışı çalışır; kariyerler yalnızca bu cihazda saklanır.'),
        h('div', { class: 'set-act' }, btn('Yapımcılar ve lisanslar', { kind: 'sec', icon: 'info', href: '#/lisanslar' }),
          btn('Varsayılan ayarlara dön', { kind: 'ghost', onClick: () => { act.setSettings({ skin: 'stad', theme: 'dark', nav: 'rail', density: 'comfortable', text: 'm', motion: 'auto', cb: false, music: true, musicVol: 0.6, sfx: true, sfxVol: 0.8, autosave: 'weekly', advMode: 'event', advPace: 'normal', continueStops: { mail: 'important', scout: true, deadline: true }, matchHighlights: 'key' }); toast('Ayarlar varsayılana döndü'); } })))));
}

/** Career backup: download the open career as a file, or bring a file back as a new career (survives a cleared browser). */
function backupPanel(inGame) {
  const file = h('input', { type: 'file', accept: '.mj2,.json,application/gzip,application/json', hidden: true, onchange: async (e) => {
    const f = /** @type {HTMLInputElement} */ (e.target).files?.[0]; if (!f) return;
    try { await act.importCareer(await f.arrayBuffer()); toast('Yedek yüklendi; kariyer Başlangıç ekranındaki listede', { tone: 'ok' }); location.hash = '#/baslangic'; }
    catch (err) { console.error(err); toast('Bu dosya bir Menajer yedeği değil ya da bozuk', { tone: 'warn' }); }
    /** @type {HTMLInputElement} */ (e.target).value = '';
  } });
  const exp = async () => {
    try { const r = await act.exportCareer(); if (!r) { toast('Yedeklenecek kariyer bulunamadı', { tone: 'warn' }); return; }
      const url = URL.createObjectURL(new Blob([r.bytes], { type: 'application/gzip' })); const a = h('a', { href: url, download: r.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('Yedek indirildi: ' + r.name, { tone: 'ok' }); }
    catch (err) { console.error(err); toast('Yedek alınamadı', { tone: 'warn' }); }
  };
  return panel('Kariyer yedeği', { sub: 'Tarayıcı verisi silinirse kariyer gider; yedek dosyası onu geri getirir' },
    inGame ? row('Yedeği indir', 'Açık kariyer önce kaydedilir, sonra .mj2 dosyası olarak iner', btn('Yedeği indir', { kind: 'sec', icon: 'save', onClick: exp })) : null,
    row('Yedekten yükle', 'Dosya yeni bir kariyer olarak eklenir; var olan kariyerlere dokunulmaz', h('div', null, file, btn('Dosya seç', { kind: 'ghost', icon: 'plus', onClick: () => file.click() }))),
    h('p', { class: 'set-about' }, 'Oyun kendi içinde de her kayıtta önceki kayıtların yedeğini tutar.'));
}

/** Live match settings (T3 match screen keys in localStorage, read when a match starts; the match screen can change most of them too). */
const MS = (k, d) => { try { return localStorage.getItem(`menajer2_match_${k}`) ?? d; } catch { return d; } };
const GFX = () => { try { return localStorage.getItem('menajer2_gfx3d') || (({ low: 'low', high: 'high' })[MS('quality', 'auto')] || 'auto'); } catch { return 'auto'; } };
function matchPanel() {
  const wrap = h('div', { style: { display: 'contents' } });
  const draw = () => {
    const put = (k) => (v) => { try { localStorage.setItem(`menajer2_match_${k}`, String(v)); } catch { /* private mode */ } draw(); toast('Maç ayarı kaydedildi'); };
    wrap.replaceChildren(panel('Canlı maç', { sub: 'Bir sonraki maçtan itibaren geçerli' },
      row('İzleme biçimi', 'Maç sırasında da değiştirebilirsin', seg([{ v: 'full', l: 'Tümü' }, { v: 'ext', l: 'Genel özet' }, { v: 'key', l: 'Önemli anlar' }], MS('hl', 'full'), put('hl'), { label: 'İzleme biçimi' })),
      row('Başlangıç hızı', null, seg([{ v: '1', l: '1×' }, { v: '2', l: '2×' }, { v: '4', l: '4×' }], String(MS('speed', '1')), put('speed'), { label: 'Başlangıç hızı' })),
      row('Oyuncu isimleri', 'Sahadaki oyuncuların üstünde', seg([{ v: 'none', l: 'Kapalı' }, { v: 'carrier', l: 'Topu taşıyan' }, { v: 'all', l: 'Hepsi' }], MS('names', 'carrier'), put('names'), { label: 'Oyuncu isimleri' })),
      row('Maç öncesi seremoni', 'Takımların sahaya çıkışı ve tribün gösterisi; her an geçilebilir', toggle('Maç öncesi seremoni', MS('cere', 'on') !== 'off', (v) => put('cere')(v ? 'on' : 'off'))),
      row('Meşale ve duman', 'Derbilerde tribün şovu', toggle('Meşale ve duman', MS('flares', 'on') !== 'off', (v) => put('flares')(v ? 'on' : 'off'))),
      // 3D tiers (render3d/quality.js 'menajer2_gfx3d'); the older match_quality key still drives the 2D pitch's lite mode
      row('Görüntü kalitesi', 'Düşük: telefonda daha akıcı, daha az seyirci ve efekt', seg([{ v: 'auto', l: 'Otomatik' }, { v: 'low', l: 'Düşük' }, { v: 'medium', l: 'Orta' }, { v: 'high', l: 'Yüksek' }], GFX(), (v) => { try { localStorage.setItem('menajer2_gfx3d', v); } catch { /* private mode */ } put('quality')(v === 'medium' ? 'high' : v); }, { label: 'Görüntü kalitesi' }))));
  };
  draw();
  return wrap;
}

register({ id: 'settings', path: 'ayarlar', section: '', title: 'Ayarlar', render: settingsScreen, needsWorld: false, noShell: () => !sel.active() });

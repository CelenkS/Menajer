// Ayarlar: appearance (theme, navigation, density, text size, colour-blind palette, motion), sound (music and effects
// separately), game flow (autosave, what stops Devam, match highlights) and the keyboard shortcut list.
// Works from the start menu (no career loaded: bare page) and in game (inside the shell).
import { h, btn, panel, pageHead, seg, toggle, kbd } from '../ds/ui.js';
import { toast } from '../ds/overlay.js';
import { sel, act } from '../port.js';
import { register } from '../router.js';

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
        row('Tema', 'Otomatik, cihazın ayarını izler', seg([{ v: 'dark', l: 'Koyu' }, { v: 'light', l: 'Açık' }, { v: 'auto', l: 'Otomatik' }], s.theme, (v) => set({ theme: v }), { label: 'Tema' })),
        row('Gezinme', 'Sol menü ya da üst çubuk', seg([{ v: 'rail', l: 'Sol menü' }, { v: 'top', l: 'Üst çubuk' }], s.nav, (v) => set({ nav: v }), { label: 'Gezinme' })),
        row('Yoğunluk', 'Sıkı görünüm tablolara daha çok satır sığdırır', seg([{ v: 'comfortable', l: 'Rahat' }, { v: 'compact', l: 'Sıkı' }], s.density, (v) => set({ density: v }), { label: 'Yoğunluk' })),
        row('Yazı boyutu', 'Tüm arayüzü büyütür', seg([{ v: 'm', l: 'Normal' }, { v: 'l', l: 'Büyük' }, { v: 'xl', l: 'Çok büyük' }], s.text, (v) => set({ text: v }), { label: 'Yazı boyutu' })),
        row('Renk körlüğüne uygun renkler', 'Yeşil ve kırmızı yerine mavi ve turuncu; harf ve şekil farkları zaten var', toggle('Renk körlüğüne uygun renkler', !!s.cb, (v) => set({ cb: v }))),
        row('Hareket', 'Azaltılmış hareket geçişleri ve sahne animasyonlarını durdurur', seg([{ v: 'auto', l: 'Cihaza göre' }, { v: 'off', l: 'Azalt' }], s.motion, (v) => set({ motion: v }), { label: 'Hareket' }))),
      panel('Ses', {},
        row('Müzik', 'Menü ve maç öncesi müziği', h('div', { class: 'st-snd' }, toggle('Müzik', !!s.music, (v) => set({ music: v })), range('Müzik sesi', s.musicVol ?? 0.6, (v) => set({ musicVol: v })))),
        row('Efektler', 'Tribün, düdük, gol sesi ve arayüz sesleri', h('div', { class: 'st-snd' }, toggle('Efektler', !!s.sfx, (v) => set({ sfx: v })), range('Efekt sesi', s.sfxVol ?? 0.8, (v) => set({ sfxVol: v }))))),
      panel('Oyun akışı', {},
        row('Otomatik kayıt', 'Kariyer bu sıklıkla kaydedilir; elle kayıt her zaman açık', seg([{ v: 'daily', l: 'Her gün' }, { v: 'weekly', l: 'Her hafta' }, { v: 'monthly', l: 'Her ay' }], s.autosave, (v) => set({ autosave: v }), { label: 'Otomatik kayıt' })),
        row('Devam şu durumlarda dursun: e-posta', 'Önemli: yalnız karar isteyen e-postalar', seg([{ v: 'important', l: 'Önemli' }, { v: 'all', l: 'Hepsi' }, { v: 'none', l: 'Hiçbiri' }], stops.mail || 'important', (v) => set({ continueStops: { ...stops, mail: v } }), { label: 'E-postada dur' })),
        row('Gözlem raporu gelince', null, toggle('Gözlem raporunda dur', stops.scout !== false, (v) => set({ continueStops: { ...stops, scout: v } }))),
        row('Transfer döneminin son günü', null, toggle('Son günde dur', stops.deadline !== false, (v) => set({ continueStops: { ...stops, deadline: v } }))),
        row('Maç anlatımı', 'Canlı maçta gösterilecek anlar', seg([{ v: 'all', l: 'Tümü' }, { v: 'key', l: 'Önemli anlar' }, { v: 'goals', l: 'Yalnız goller' }], s.matchHighlights || 'key', (v) => set({ matchHighlights: v }), { label: 'Maç anlatımı' }))),
      panel('Klavye kısayolları', { cls: 'set-kbdp' },
        h('dl', { class: 'set-keys' }, [
          [[kbd('Boşluk')], 'Devam'], [[kbd('/')], 'Arama'], [[kbd('Ctrl'), '+', kbd('K')], 'Arama'], [[kbd('Alt'), '+', kbd('1–8')], 'Bölümler arasında geç'],
          [[kbd('Alt'), '+', kbd('←')], 'Geri'], [[kbd('Esc')], 'Pencereyi kapat'], [[kbd('?')], 'Kısayol listesi'],
        ].map(([k, d]) => h('div', null, h('dt', null, k), h('dd', null, d))))),
      panel('Hakkında', {},
        h('p', { class: 'set-about' }, 'Futbol Menajer 26, sürüm 0.1. Oyun çevrimdışı çalışır; kariyerler yalnızca bu cihazda saklanır.'),
        h('div', { class: 'set-act' }, btn('Yapımcılar ve lisanslar', { kind: 'sec', icon: 'info', href: '#/lisanslar' }),
          btn('Varsayılan ayarlara dön', { kind: 'ghost', onClick: () => { act.setSettings({ theme: 'dark', nav: 'rail', density: 'comfortable', text: 'm', motion: 'auto', cb: false, music: true, musicVol: 0.6, sfx: true, sfxVol: 0.8, autosave: 'weekly', continueStops: { mail: 'important', scout: true, deadline: true }, matchHighlights: 'key' }); toast('Ayarlar varsayılana döndü'); } })))));
}

register({ id: 'settings', path: 'ayarlar', section: '', title: 'Ayarlar', render: settingsScreen, needsWorld: false, noShell: () => !sel.active() });

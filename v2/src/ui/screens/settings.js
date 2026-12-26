// Ayarlar: appearance (theme, navigation, density, text size, colour-blind palette, motion), sound (music and effects
// separately), game flow (autosave, what stops Devam, match highlights) and the keyboard shortcut list.
// Works from the start menu (no career loaded: bare page) and in game (inside the shell).
import { h, btn, panel, pageHead, seg, toggle, kbd, icon, chip, empty } from '../ds/ui.js';
import { toast, confirmBox } from '../ds/overlay.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { LANG, setLang } from '../../i18n/i18n.js';
import * as MUS from '../../audio/music.js';

// Defaults (mirror of DEF_SETTINGS in src/game/ui-port.js): rows that differ get a mark and their own reset.
const DEF = { skin: 'stad', theme: 'dark', nav: 'rail', density: 'comfortable', text: 'm', motion: 'auto', cb: false, music: true, musicVol: 0.6, sfx: true, sfxVol: 0.8,
  autosave: 'weekly', advMode: 'event', advPace: 'normal', continueStops: { mail: 'important', scout: true, deadline: true }, matchHighlights: 'key' };
const MDEF = { hl: 'full', speed: '1', names: 'carrier', cere: 'on', flares: 'on', rain: 'off' };
const SECS = [
  { id: 'gor', l: 'Görünüm', icon: 'eye' }, { id: 'ses', l: 'Ses', icon: 'mic' }, { id: 'akis', l: 'Oyun akışı', icon: 'next' },
  { id: 'mac', l: 'Canlı maç', icon: 'whistle' }, { id: 'yedek', l: 'Kayıt ve yedek', icon: 'save' }, { id: 'kbd', l: 'Klavye', icon: 'menu' }, { id: 'hak', l: 'Hakkında', icon: 'info' },
];
const ui = { q: '', onlyChg: false };

/** One setting: label, hint, control; `chg` marks a non-default value and offers a reset of just this row. */
function row(label, hint, control, o = {}) {
  return h('div', { class: ['st-row', o.chg && 'is-chg'], 'data-q': `${label} ${hint || ''} ${o.q || ''}`.toLocaleLowerCase('tr') },
    h('div', { class: 'st-row__l' }, h('b', null, label, o.chg ? h('i', { class: 'set5-dot', title: 'Varsayılandan farklı' }) : null), hint && h('small', null, hint)),
    h('div', { class: 'st-row__c' }, control,
      o.chg && o.reset ? h('button', { type: 'button', class: 'k-ibtn set5-rs', 'aria-label': `${label}: varsayılana dön`, 'data-tip': 'Varsayılana dön', onclick: o.reset }, icon('undo', { size: 14 })) : null));
}
function range(label, v, on) {
  return h('label', { class: 'st-range' }, h('span', { class: 'sr' }, label),
    h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(v * 100), 'aria-label': label, onchange: (e) => on(+/** @type {HTMLInputElement} */ (e.target).value / 100) }),
    h('output', { class: 'num' }, `%${Math.round(v * 100)}`));
}
const sec = (id, title, o, ...body) => { const p = panel(title, o, ...body); p.id = `set-${id}`; p.dataset.sec = id; return p; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Hide rows that do not match the search / the "changed only" filter; panels with nothing left hide too. */
function applyFilter(root) {
  const q = ui.q.trim().toLocaleLowerCase('tr'); let shown = 0;
  for (const p of root.querySelectorAll('[data-sec]')) {
    const rows = [...p.querySelectorAll('.st-row')]; let n = 0;
    for (const r of rows) { const ok = (!q || r.dataset.q.includes(q)) && (!ui.onlyChg || r.classList.contains('is-chg')); r.hidden = !ok; if (ok) n++; }
    const head = (p.querySelector('.k-pn__h')?.textContent || '').toLocaleLowerCase('tr');
    const keep = rows.length ? n > 0 || (!ui.onlyChg && q && head.includes(q)) : !ui.onlyChg && (!q || (p.textContent || '').toLocaleLowerCase('tr').includes(q));
    if (rows.length && keep && n === 0) rows.forEach((r) => { r.hidden = false; });
    p.hidden = !keep; if (keep) shown++;
  }
  const none = root.querySelector('.set5-none'); if (none) none.hidden = shown > 0;
  for (const a of root.querySelectorAll('.set5-nav a')) { const p = root.querySelector(`#set-${a.dataset.go}`); a.classList.toggle('is-off', !p || p.hidden); }
}

function settingsScreen() {
  const s = { ...DEF, ...sel.settings() };
  const set = (patch) => act.setSettings(patch);
  const stops = { ...DEF.continueStops, ...(s.continueStops || {}) };
  const inGame = sel.active();
  const c = (k) => !eq(s[k], DEF[k]); const rs = (k) => () => set({ [k]: DEF[k] });
  const cs = (k) => stops[k] !== DEF.continueStops[k]; const rss = (k) => () => set({ continueStops: { ...stops, [k]: DEF.continueStops[k] } });
  const chg = {
    gor: ['skin', 'theme', 'nav', 'density', 'text', 'cb', 'motion'].filter(c).length + (LANG !== 'tr' ? 1 : 0),
    ses: ['music', 'musicVol', 'sfx', 'sfxVol'].filter(c).length,
    akis: ['autosave', 'advMode', 'advPace', 'matchHighlights'].filter(c).length + ['mail', 'scout', 'deadline'].filter(cs).length,
    mac: Object.keys(MDEF).filter((k) => String(MS(k, MDEF[k])) !== MDEF[k]).length + (GFX() !== 'auto' ? 1 : 0),
  };
  const total = Object.values(chg).reduce((a, b) => a + b, 0);
  const resetSec = (id, patch, extra) => h('button', { type: 'button', class: 'k-link set5-rsec', onclick: () => { extra?.(); if (patch) set(patch); else refresh(); toast('Bölüm varsayılana döndü'); } }, 'Bölümü sıfırla');

  const root = h('div', { class: ['set', 'set5', !inGame && 'set--bare'] });
  const search = h('input', { type: 'search', class: 'k-in set5-q', placeholder: 'Ayarlarda ara', 'aria-label': 'Ayarlarda ara', value: ui.q,
    oninput: (e) => { ui.q = /** @type {HTMLInputElement} */ (e.target).value; applyFilter(root); } });
  const nav = h('nav', { class: 'set5-nav', 'aria-label': 'Ayar bölümleri', 'data-hscroll': '' }, SECS.filter((x) => x.id !== 'kbd' || !matchMedia('(hover:none) and (pointer:coarse)').matches).map((x) =>
    h('a', { href: `#set-${x.id}`, 'data-go': x.id, onclick: (e) => { e.preventDefault(); root.querySelector(`#set-${x.id}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); } },
      icon(x.icon, { size: 16 }), h('span', null, x.l), chg[x.id] ? h('b', { class: 'num', title: 'Varsayılandan farklı ayar' }, String(chg[x.id])) : null)));

  root.append(...[
    !inGame ? h('div', { class: 'set-top' }, btn('Başlangıç', { kind: 'quiet', icon: 'back', href: '#/baslangic' })) : null,
    pageHead({ title: 'Ayarlar', sub: 'Değişiklikler hemen uygulanır ve bu cihazda saklanır' }),
    h('div', { class: 'set5-bar' }, h('label', { class: 'set5-qw' }, icon('search', { size: 16 }), search),
      chip('Yalnız değiştirilenler', { on: ui.onlyChg, count: total || null, onClick: () => { ui.onlyChg = !ui.onlyChg; refresh(); } }),
      total ? h('small', { class: 'set5-tot' }, `${total} ayar varsayılandan farklı`) : h('small', { class: 'set5-tot' }, 'Tüm ayarlar varsayılan')),
    h('div', { class: 'set5-l' }, nav,
      h('div', { class: 'set5-main' },
        sec('gor', 'Görünüm', { action: chg.gor ? resetSec('gor', { skin: DEF.skin, theme: DEF.theme, nav: DEF.nav, density: DEF.density, text: DEF.text, cb: DEF.cb, motion: DEF.motion }) : null },
          row('Dil · Language', 'Arayüz dili; maç anlatımı ve haberler şimdilik Türkçe', seg([{ v: 'tr', l: 'Türkçe' }, { v: 'en', l: 'English' }], LANG, (v) => { if (v !== LANG) setLang(v); }, { label: 'Dil' }), { chg: LANG !== 'tr', q: 'language english' }),
          row('Stil', 'Yazı tipi ve renk paleti', seg([{ v: 'stad', l: 'Stadyum' }, { v: 'kurmay', l: 'Kurmay' }, { v: 'cini', l: 'Çini' }, { v: 'gece', l: 'Gece' }, { v: 'saha', l: 'Saha' }, { v: 'gunduz', l: 'Gündüz' }], s.skin || 'stad', (v) => set({ skin: v }), { label: 'Stil' }), { chg: c('skin'), reset: rs('skin'), q: 'tema font' }),
          row('Tema', 'Stadyum gecesi ya da gündüzü; Sistem, cihazın ayarını izler', seg([{ v: 'dark', l: 'Koyu' }, { v: 'light', l: 'Açık' }, { v: 'auto', l: 'Sistem' }], s.theme, (v) => set({ theme: v }), { label: 'Tema' }), { chg: c('theme'), reset: rs('theme'), q: 'karanlık aydınlık gece gündüz' }),
          row('Gezinme', 'Sol menü ya da üst çubuk', seg([{ v: 'rail', l: 'Sol menü' }, { v: 'top', l: 'Üst çubuk' }], s.nav, (v) => set({ nav: v }), { label: 'Gezinme' }), { chg: c('nav'), reset: rs('nav'), q: 'menü' }),
          row('Yoğunluk', 'Sıkı görünüm tablolara daha çok satır sığdırır', seg([{ v: 'comfortable', l: 'Rahat' }, { v: 'compact', l: 'Sıkı' }], s.density, (v) => set({ density: v }), { label: 'Yoğunluk' }), { chg: c('density'), reset: rs('density'), q: 'tablo satır' }),
          row('Yazı boyutu', 'Tüm arayüzü büyütür', seg([{ v: 'm', l: 'Normal' }, { v: 'l', l: 'Büyük' }, { v: 'xl', l: 'Çok büyük' }], s.text, (v) => set({ text: v }), { label: 'Yazı boyutu' }), { chg: c('text'), reset: rs('text'), q: 'erişilebilirlik font büyüt' }),
          row('Renk körlüğüne uygun renkler', 'Yeşil ve kırmızı yerine mavi ve turuncu; harf ve şekil farkları zaten var', toggle('Renk körlüğüne uygun renkler', !!s.cb, (v) => set({ cb: v })), { chg: c('cb'), reset: rs('cb'), q: 'erişilebilirlik' }),
          row('Hareket', 'Azaltılmış hareket geçişleri ve sahne animasyonlarını durdurur', seg([{ v: 'auto', l: 'Cihaza göre' }, { v: 'off', l: 'Azalt' }], s.motion, (v) => set({ motion: v }), { label: 'Hareket' }), { chg: c('motion'), reset: rs('motion'), q: 'animasyon erişilebilirlik' })),
        sec('ses', 'Ses', { action: chg.ses ? resetSec('ses', { music: DEF.music, musicVol: DEF.musicVol, sfx: DEF.sfx, sfxVol: DEF.sfxVol }) : null },
          row('Müzik', 'Menü ve maç öncesi müziği', h('div', { class: 'st-snd' }, toggle('Müzik', !!s.music, (v) => set({ music: v })), range('Müzik sesi', s.musicVol ?? 0.6, (v) => set({ musicVol: v }))), { chg: c('music') || c('musicVol'), reset: () => set({ music: DEF.music, musicVol: DEF.musicVol }), q: 'ses düzeyi' }),
          row('Efektler', 'Tribün, düdük ve gol sesleri', h('div', { class: 'st-snd' }, toggle('Efektler', !!s.sfx, (v) => set({ sfx: v })), range('Efekt sesi', s.sfxVol ?? 0.8, (v) => set({ sfxVol: v }))), { chg: c('sfx') || c('sfxVol'), reset: () => set({ sfx: DEF.sfx, sfxVol: DEF.sfxVol }), q: 'ses düzeyi' }),
          inGame && sel.me()?.club ? row('Kulüp marşı', 'Her kulübün kendi marşı var; iç saha maçında takımlar sahaya çıkarken çalar', btn('Dinle', { kind: 'ghost', icon: 'play', onClick: () => { if (!s.music) { toast('Önce müziği aç'); return; } MUS.anthem(sel.me().club.name); } })) : null),
        sec('akis', 'Oyun akışı', { action: chg.akis ? resetSec('akis', { autosave: DEF.autosave, advMode: DEF.advMode, advPace: DEF.advPace, matchHighlights: DEF.matchHighlights, continueStops: { ...DEF.continueStops } }) : null },
          row('Otomatik kayıt', 'Kariyer bu sıklıkla kaydedilir; elle kayıt her zaman açık', seg([{ v: 'daily', l: 'Her gün' }, { v: 'weekly', l: 'Her hafta' }, { v: 'monthly', l: 'Her ay' }], s.autosave, (v) => set({ autosave: v }), { label: 'Otomatik kayıt' }), { chg: c('autosave'), reset: rs('autosave') }),
          row('Devam düğmesi', 'Bir basışta ne kadar ilerlensin; diğerleri Devam yanındaki oktan her zaman seçilebilir', seg([{ v: 'day', l: '1 gün' }, { v: 'match', l: 'Maça kadar' }, { v: 'event', l: 'Sonraki olaya' }], s.advMode || 'event', (v) => set({ advMode: v }), { label: 'Devam düğmesi' }), { chg: c('advMode'), reset: rs('advMode') }),
          row('İlerleme hızı', 'Birden çok gün ilerlerken her günün ekranda kalma süresi', seg([{ v: 'slow', l: 'Yavaş' }, { v: 'normal', l: 'Normal' }, { v: 'fast', l: 'Hızlı' }, { v: 'instant', l: 'Anında' }], s.advPace || 'normal', (v) => set({ advPace: v }), { label: 'İlerleme hızı' }), { chg: c('advPace'), reset: rs('advPace') }),
          h('p', { class: 'set5-sub' }, 'Devam şu durumlarda dursun'),
          row('E-posta gelince', 'Önemli: yalnız karar isteyen e-postalar', seg([{ v: 'important', l: 'Önemli' }, { v: 'all', l: 'Hepsi' }, { v: 'none', l: 'Hiçbiri' }], stops.mail || 'important', (v) => set({ continueStops: { ...stops, mail: v } }), { label: 'E-postada dur' }), { chg: cs('mail'), reset: rss('mail'), q: 'devam dur mesaj' }),
          row('Gözlem raporu gelince', 'Gözlemcinin yeni raporu ilerlemeyi durdurur', toggle('Gözlem raporunda dur', stops.scout !== false, (v) => set({ continueStops: { ...stops, scout: v } })), { chg: cs('scout'), reset: rss('scout'), q: 'devam dur' }),
          row('Transfer döneminin son günü', 'Son gün sabahı ilerleme durur; son teklifler için', toggle('Son günde dur', stops.deadline !== false, (v) => set({ continueStops: { ...stops, deadline: v } })), { chg: cs('deadline'), reset: rss('deadline'), q: 'devam dur' }),
          row('Maç anlatımı', 'Kariyer haberleri ve özetlerde gösterilecek anlar', seg([{ v: 'all', l: 'Tümü' }, { v: 'key', l: 'Önemli anlar' }, { v: 'goals', l: 'Yalnız goller' }], s.matchHighlights || 'key', (v) => set({ matchHighlights: v }), { label: 'Maç anlatımı' }), { chg: c('matchHighlights'), reset: rs('matchHighlights') })),
        matchPanel(chg.mac),
        backupPanel(inGame),
        sec('kbd', 'Klavye kısayolları', { cls: 'set-kbdp' },
          h('dl', { class: 'set-keys' }, [
            [[kbd('Boşluk')], 'Devam'], [[kbd('/')], 'Arama'], [[kbd('Ctrl'), '+', kbd('K')], 'Arama'], [[kbd('Alt'), '+', kbd('1–8')], 'Bölümler arasında geç'],
            [[kbd('Alt'), '+', kbd('←')], 'Geri'], [[kbd('Alt'), '+', kbd('→')], 'İleri'], [[kbd('Esc')], 'Pencereyi kapat'], [[kbd('?')], 'Kısayol listesi'],
            [[kbd('Shift'), '+', kbd('F10')], 'Satırın işlem menüsü (sağ tık gibi)'], [[kbd('←'), kbd('→'), kbd('↑'), kbd('↓')], 'Takvimde günler arasında gez'],
          ].map(([k, d]) => h('div', null, h('dt', null, k), h('dd', null, d))))),
        sec('hak', 'Hakkında', {},
          h('p', { class: 'set-about' }, 'Futbol Menajer 26, sürüm 0.1. Oyun çevrimdışı çalışır; kariyerler yalnızca bu cihazda saklanır.'),
          h('div', { class: 'set-act' }, btn('Yapımcılar ve lisanslar', { kind: 'sec', icon: 'info', href: '#/lisanslar' }),
            btn('Tüm ayarları sıfırla', { kind: 'ghost', onClick: async () => {
              if (!(await confirmBox({ title: 'Tüm ayarlar sıfırlansın mı?', text: 'Görünüm, ses, oyun akışı ve canlı maç ayarları varsayılana döner. Kariyerlere ve kayıtlara dokunulmaz.', ok: 'Sıfırla', danger: true }))) return;
              resetMatch(); act.setSettings({ ...DEF, continueStops: { ...DEF.continueStops } }); toast('Ayarlar varsayılana döndü'); } }))),
        h('div', { class: 'set5-none', hidden: true }, empty('search', 'Eşleşen ayar yok', ui.onlyChg ? 'Değiştirilen ayar yok ya da aramaya uymuyor.' : 'Başka bir sözcük dene: tema, ses, kayıt, hız…',
          btn('Süzgeci temizle', { kind: 'ghost', size: 's', onClick: () => { ui.q = ''; ui.onlyChg = false; refresh(); } })))))].filter(Boolean));
  requestAnimationFrame(() => applyFilter(root));
  // the side list follows the section in view
  if (typeof IntersectionObserver !== 'undefined') requestAnimationFrame(() => {
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) root.querySelectorAll('.set5-nav a').forEach((a) => a.classList.toggle('is-on', a.dataset.go === e.target.dataset.sec)); }, { rootMargin: '-20% 0px -70% 0px' });
    root.querySelectorAll('[data-sec]').forEach((p) => io.observe(p));
  });
  return root;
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
  // save state: when this career was last written, whether the browser keeps it, how much room it takes
  const info = h('dl', { class: 'set5-sv' });
  const fill = async () => {
    const list = sel.careers ? sel.careers() || [] : [];
    const kind = act.storageKind ? await act.storageKind().catch(() => null) : null;
    let est = null; try { est = await navigator.storage?.estimate?.(); } catch { est = null; }
    const last = list[0]?.savedAt; const ago = last ? Math.max(0, Math.round((Date.now() - last) / 60000)) : null;
    const mb = (b) => `${(b / 1048576).toLocaleString(LANG === 'en' ? 'en-GB' : 'tr-TR', { maximumFractionDigits: b < 1048576 * 10 ? 1 : 0 })} MB`;
    info.replaceChildren(
      h('div', null, h('dt', null, 'Son kayıt'), h('dd', null, ago == null ? '–' : ago < 1 ? 'Az önce' : ago < 60 ? `${ago} dk önce` : ago < 1440 ? `${Math.round(ago / 60)} saat önce` : `${Math.round(ago / 1440)} gün önce`)),
      h('div', null, h('dt', null, 'Kariyerler'), h('dd', { class: 'num' }, String(list.length))),
      h('div', { class: kind === 'memory' ? 'is-warn' : null }, h('dt', null, 'Kayıt yeri'), h('dd', null, kind === 'memory' ? 'Geçici (kalıcı değil)' : kind ? 'Bu tarayıcı' : '–')),
      est && est.usage != null ? h('div', null, h('dt', null, 'Kullanılan alan'), h('dd', { class: 'num' }, mb(est.usage)), est.quota ? h('small', null, `%${Math.max(0.1, Math.round((est.usage / est.quota) * 1000) / 10).toLocaleString(LANG === 'en' ? 'en-GB' : 'tr-TR')} dolu`) : null) : null);
  };
  fill();
  const saveNow = async () => { const r = await act.save(); toast(r.msg, { tone: r.ok ? 'ok' : 'warn' }); fill(); };
  return sec('yedek', 'Kayıt ve yedek', { sub: 'Tarayıcı verisi silinirse kariyer gider; yedek dosyası onu geri getirir' },
    info,
    inGame ? row('Şimdi kaydet', 'Otomatik kaydı beklemeden kariyeri bu cihaza yazar', btn('Kaydet', { kind: 'sec', icon: 'save', onClick: saveNow }), { q: 'kayıt' }) : null,
    inGame ? row('Yedeği indir', 'Açık kariyer önce kaydedilir, sonra .mj2 dosyası olarak iner', btn('Yedeği indir', { kind: 'ghost', icon: 'save', onClick: exp }), { q: 'dosya dışa aktar' }) : null,
    row('Yedekten yükle', 'Dosya yeni bir kariyer olarak eklenir; var olan kariyerlere dokunulmaz', h('div', null, file, btn('Dosya seç', { kind: 'ghost', icon: 'plus', onClick: () => file.click() })), { q: 'içe aktar dosya' }),
    h('p', { class: 'set5-note' }, 'Oyun kendi içinde de her kayıtta önceki kayıtların yedeğini tutar.'));
}

/** Live match settings (T3 match screen keys in localStorage, read when a match starts; the match screen can change most of them too). */
const MS = (k, d) => { try { return localStorage.getItem(`menajer2_match_${k}`) ?? d; } catch { return d; } };
const GFX = () => { try { return localStorage.getItem('menajer2_gfx3d') || (({ low: 'low', high: 'high' })[MS('quality', 'auto')] || 'auto'); } catch { return 'auto'; } };
const resetMatch = () => { try { for (const k of [...Object.keys(MDEF), 'quality']) localStorage.removeItem(`menajer2_match_${k}`); localStorage.removeItem('menajer2_gfx3d'); } catch { /* private mode */ } };
function matchPanel(nChg) {
  const put = (k) => (v) => { try { localStorage.setItem(`menajer2_match_${k}`, String(v)); } catch { /* private mode */ } toast('Maç ayarı kaydedildi'); refresh(); };
  const mc = (k) => String(MS(k, MDEF[k])) !== MDEF[k];
  const mr = (k) => () => { try { localStorage.removeItem(`menajer2_match_${k}`); } catch { /* private mode */ } refresh(); };
  return sec('mac', 'Canlı maç', { sub: 'Bir sonraki maçtan itibaren geçerli', action: nChg ? h('button', { type: 'button', class: 'k-link set5-rsec', onclick: () => { resetMatch(); toast('Bölüm varsayılana döndü'); refresh(); } }, 'Bölümü sıfırla') : null },
    row('İzleme biçimi', 'Maç sırasında da değiştirebilirsin', seg([{ v: 'full', l: 'Tümü' }, { v: 'ext', l: 'Genel özet' }, { v: 'key', l: 'Önemli anlar' }], MS('hl', 'full'), put('hl'), { label: 'İzleme biçimi' }), { chg: mc('hl'), reset: mr('hl') }),
    row('Başlangıç hızı', 'Maç bu hızla başlar', seg([{ v: '1', l: '1×' }, { v: '2', l: '2×' }, { v: '4', l: '4×' }], String(MS('speed', '1')), put('speed'), { label: 'Başlangıç hızı' }), { chg: mc('speed'), reset: mr('speed') }),
    row('Oyuncu isimleri', 'Sahadaki oyuncuların üstünde', seg([{ v: 'none', l: 'Kapalı' }, { v: 'carrier', l: 'Topu taşıyan' }, { v: 'all', l: 'Hepsi' }], MS('names', 'carrier'), put('names'), { label: 'Oyuncu isimleri' }), { chg: mc('names'), reset: mr('names') }),
    row('Maç öncesi seremoni', 'Takımların sahaya çıkışı ve tribün gösterisi; her an geçilebilir', toggle('Maç öncesi seremoni', MS('cere', 'on') !== 'off', (v) => put('cere')(v ? 'on' : 'off')), { chg: mc('cere'), reset: mr('cere') }),
    row('Meşale ve duman', 'Derbilerde tribün şovu', toggle('Meşale ve duman', MS('flares', 'on') !== 'off', (v) => put('flares')(v ? 'on' : 'off')), { chg: mc('flares'), reset: mr('flares') }),
    // the streaks over the picture on a rainy match (render/hud.js); off: the rain shows on the pitch only (wet turf, mist, spray)
    row('Yağmur efekti', 'Yağmurlu maçlarda ekranın üstünde yağmur çizgileri; kapalıyken yağmur sahada ıslak zemin ve hafif sisle görünür', toggle('Yağmur efekti', MS('rain', 'off') === 'on', (v) => put('rain')(v ? 'on' : 'off')), { chg: mc('rain'), reset: mr('rain'), q: 'hava yağış' }),
    // 3D tiers (render3d/quality.js 'menajer2_gfx3d'); the older match_quality key still drives the 2D pitch's lite mode
    row('Görüntü kalitesi', 'Düşük: telefonda daha akıcı, daha az seyirci ve efekt', seg([{ v: 'auto', l: 'Otomatik' }, { v: 'low', l: 'Düşük' }, { v: 'medium', l: 'Orta' }, { v: 'high', l: 'Yüksek' }], GFX(), (v) => { try { localStorage.setItem('menajer2_gfx3d', v); } catch { /* private mode */ } put('quality')(v === 'medium' ? 'high' : v); }, { label: 'Görüntü kalitesi' }),
      { chg: GFX() !== 'auto', reset: () => { try { localStorage.removeItem('menajer2_gfx3d'); localStorage.removeItem('menajer2_match_quality'); } catch { /* private mode */ } refresh(); }, q: 'grafik performans' }));
}

register({ id: 'settings', path: 'ayarlar', section: '', title: 'Ayarlar', render: settingsScreen, needsWorld: false, noShell: () => !sel.active() });

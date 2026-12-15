// Start menu (continue / new / load / delete / settings / credits) and the new-career wizard ("contract" preview).
import { h, s, mount, icon, btn, crest, face, seg, field, select, tag, kbd } from '../ds/ui.js';
import { confirmBox, toast } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, go } from '../router.js';
import { CLUBS, LEAGUE_META, COUNTRY } from '../mock/names.js';

/** Chalk pitch line art; draws itself once on load (skipped with reduced motion). */
function pitchArt() {
  const L = (d) => s('path', { d, pathLength: 1 });
  return s('svg', { class: 'st-art', viewBox: '0 0 1050 680', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid slice' },
    s('g', { class: 'st-art__g' },
      L('M20 20H1030V660H20Z'), L('M525 20V660'), L('M525 248.5a91.5 91.5 0 1 1 0 183 91.5 91.5 0 1 1 0-183'),
      L('M20 138.5H185V541.5H20'), L('M20 248.5H75V431.5H20'), L('M185 266a91.5 91.5 0 0 1 0 148'),
      L('M1030 138.5H865V541.5H1030'), L('M1030 248.5H975V431.5H1030'), L('M865 266a91.5 91.5 0 0 0 0 148'),
      L('M20 30a10 10 0 0 0 10-10M1020 20a10 10 0 0 0 10 10M30 660a10 10 0 0 0-10-10M1030 650a10 10 0 0 0-10 10')),
    s('g', { class: 'st-art__run' }, s('path', { d: 'M300 520 C 380 470, 420 420, 470 360 S 560 300, 640 330', pathLength: 1 }), s('circle', { cx: 640, cy: 330, r: 9 })),
    s('circle', { cx: 525, cy: 340, r: 4, class: 'st-art__spot' }), s('circle', { cx: 130, cy: 340, r: 3, class: 'st-art__spot' }), s('circle', { cx: 920, cy: 340, r: 3, class: 'st-art__spot' }));
}

function startScreen() {
  const saves = sel.careers();
  const last = saves[0];
  const list = h('div', { class: 'st-saves' });
  const renderSaves = () => mount(list, saves.length ? saves.map((sv) => h('div', { class: 'st-save' },
    h('button', { type: 'button', class: 'st-save__open', onclick: () => { if (act.load(sv.id)) go('#/merkez'); } },
      crest({ id: sv.clubId || 0, name: sv.club, abbr: sv.club?.slice(0, 3), colors: sv.colors || ['#566664', '#E9F0EE'], crest: { shape: (sv.clubId || 0) % 4, stripe: (sv.clubId || 0) % 3 } }, 34),
      h('span', { class: 'ell' }, h('b', { class: 'ell' }, sv.club), h('small', null, `${sv.manager} · ${fmt.long(sv.date)}`)),
      tag(sv.mode === 'real' ? 'Gerçek takımlar' : 'Sanal dünya', 'mu')),
    h('button', { type: 'button', class: 'k-ibtn', 'aria-label': `${sv.club} kariyerini sil`, 'data-tip': 'Kariyeri sil', onclick: async () => {
      if (await confirmBox({ title: 'Kariyer silinsin mi?', text: `${sv.manager}, ${sv.club} (${fmt.long(sv.date)}). Bu işlem geri alınamaz.`, ok: 'Sil', danger: true })) { act.del(sv.id); toast('Kariyer silindi'); go('#/baslangic'); }
    } }, icon('trash'))))
    : h('p', { class: 'st-saves__e' }, 'Henüz kayıtlı kariyer yok. İlk kariyerin birkaç dakikada hazır.'));
  renderSaves();
  const theme = sel.settings().theme;
  return h('div', { class: 'st' },
    pitchArt(),
    h('header', { class: 'st-top' },
      h('span', { class: 'st-brand' }, h('img', { src: 'assets/brand/mark.svg', alt: '', width: 32, height: 32 }), h('b', null, 'Menajer'), h('i', null, '26')),
      h('nav', { class: 'st-links', 'aria-label': 'Başlangıç bağlantıları' },
        h('button', { type: 'button', class: 'k-ibtn', 'aria-label': theme === 'light' ? 'Koyu temaya geç' : 'Açık temaya geç', 'data-tip': theme === 'light' ? 'Koyu tema' : 'Açık tema', onclick: () => act.setSettings({ theme: theme === 'light' ? 'dark' : 'light' }) }, icon(theme === 'light' ? 'moon' : 'sun')),
        h('a', { class: 'k-ibtn', href: '#/ayarlar', 'aria-label': 'Ayarlar', 'data-tip': 'Ayarlar' }, icon('gear')),
        h('a', { class: 'k-ibtn', href: '#/lisanslar', 'aria-label': 'Veri ve lisanslar', 'data-tip': 'Veri ve lisanslar' }, icon('doc')))),
    h('main', { class: 'st-main' },
      h('section', { class: 'st-hero' },
        h('p', { class: 'st-kick' }, 'Futbol'),
        h('h1', { class: 'st-word' }, h('span', null, 'Menajer'), h('em', null, '26')),
        h('p', { class: 'st-lede' }, 'Gerçek kulüplerle ya da her kariyerde yeniden kurulan sanal bir dünyada takımı sen yönet. Kadroyu kur, taktiği çiz, soyunma odasında sözünü geçir.'),
        h('div', { class: 'st-cta' },
          last && h('button', { type: 'button', class: 'k-btn k-btn--pri k-btn--l st-continue', onclick: () => { if (act.load(last.id)) go('#/merkez'); } }, h('span', null, 'Devam et'), h('small', null, `${last.club} · ${fmt.dm(last.date)}`)),
          btn('Yeni kariyer', { kind: last ? 'sec' : 'pri', size: 'l', icon: 'plus', href: '#/yeni', attrs: { 'data-test': 'new-career' } }))),
      h('section', { class: 'st-side', 'aria-label': 'Kayıtlı kariyerler' }, h('h2', { class: 't-h' }, 'Kayıtlı kariyerler', h('span', { class: 'mu' }, ` ${saves.length}`)), list,
        h('p', { class: 't-xs st-keys' }, 'İpucu: oyunda ', kbd('Boşluk'), ' tuşu Devam, ', kbd('/'), ' arama açar.'))));
}

// ------------------------------------------------------------------ wizard
const W8 = { step: 0, mode: 'virtual', name: '', born: '1986', nat: 'TR', look: { skin: 1, hair: 0, style: 1, beard: true }, lic: 'a', past: 'semi', style: 'Topa sahip olma', league: 'TR1', clubAbbr: '' };
const STEPS = ['Dünya', 'Teknik direktör', 'Geçmiş', 'Kulüp', 'İmza'];
const LIC = [['none', 'Lisans yok', 'Alt liglerden başlarsın'], ['c', 'C lisansı', 'Amatör ve alt lig kulüpleri'], ['b', 'B lisansı', 'Orta sıra kulüpler'], ['a', 'A lisansı', 'Üst lig kulüplerinin çoğu'], ['pro', 'Pro lisans', 'Her kulüp kapını çalabilir']];
const PAST = [['none', 'Hiç oynamadım', 'Saygıyı sahada kazanırsın'], ['amat', 'Amatör', 'Yerel tanınırlık'], ['semi', 'Yarı profesyonel', 'Soyunma odası seni dinler'], ['pro', 'Profesyonel', 'Oyuncular baştan güvenir'], ['intl', 'Milli oyuncu', 'Basın ve yönetim seni tanır']];
const STYLES = ['Topa sahip olma', 'Yüksek pres', 'Kontra atak', 'Kanat oyunu', 'Savunma bloğu', 'Direkt oyun'];
const repOf = () => 30 + ({ none: 0, c: 5, b: 10, a: 16, pro: 24 }[W8.lic]) + ({ none: 0, amat: 3, semi: 6, pro: 12, intl: 20 }[W8.past]);
const needRep = (rep) => Math.max(20, Math.round((rep - 40) * 0.95));

function wizard() {
  const root = h('div', { class: 'wz' });
  const draw = () => mount(root, h('header', { class: 'wz-top' },
    h('a', { class: 'k-btn k-btn--quiet', href: '#/baslangic' }, icon('back', { size: 18 }), h('span', null, 'Başlangıç')),
    h('ol', { class: 'wz-steps', 'aria-label': 'Adımlar' }, STEPS.map((t, i) => h('li', { class: [i === W8.step && 'is-on', i < W8.step && 'is-done'], 'aria-current': i === W8.step ? 'step' : null },
      h('button', { type: 'button', disabled: i > W8.step, onclick: () => { W8.step = i; draw(); } }, h('span', { class: 'num' }, i < W8.step ? '✓' : i + 1), h('b', null, t)))))),
  h('div', { class: 'wz-body' }, h('section', { class: 'wz-form' }, stepBody(draw)), contractPreview()));
  draw();
  return root;
}
function stepNav(draw, canNext = true, nextLabel = 'Sonraki adım') {
  return h('div', { class: 'wz-nav' }, W8.step > 0 && btn('Geri', { kind: 'ghost', onClick: () => { W8.step--; draw(); } }),
    h('span', { class: 'grow' }), btn(nextLabel, { kind: 'pri', iconRight: 'next', disabled: !canNext, onClick: () => { W8.step++; draw(); }, attrs: { 'data-test': 'wz-next' } }));
}
function choice(list, value, onPick, cls = '') {
  return h('div', { class: ['wz-choices', cls], role: 'radiogroup' }, list.map(([v, t, d]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'is-on' : '', onclick: () => onPick(v) }, h('b', null, t), d && h('small', null, d))));
}
function stepBody(draw) {
  const re = () => draw();
  if (W8.step === 0) return [h('h1', { class: 't-d2' }, 'Hangi dünyada başlayacaksın?'), h('p', { class: 'wz-lede' }, 'İki dünyada da aynı ülkeler, aynı kurallar ve aynı derinlik var. Fark kulüplerde ve oyuncularda.'),
    h('div', { class: 'wz-worlds' },
      worldCard('real', 'Gerçek takımlar', 'Gerçek ülkeler, ligler ve kulüpler. Oyuncu verisi açık veriden ayarlanır; lisanslı turnuva adı ve arma yoktur.', ['Tanıdık kadrolar', 'Derbiler ve rekabetler hazır', 'Veritabanı düzenlenebilir'], re),
      worldCard('virtual', 'Sanal dünya', 'Gerçek ülkeler ve şehirler, ama kulüpler, oyuncular ve teknik adamlar her kariyerde yeniden üretilir.', ['Her kariyer farklı', 'Kimseyi tanımadan keşfet', 'Gözlem ağı çok daha değerli'], re)),
    stepNav(draw)];
  if (W8.step === 1) {
    const name = h('input', { class: 'k-in', value: W8.name, placeholder: 'Ad Soyad', autocomplete: 'off', 'aria-label': 'Ad soyad', oninput: (e) => { W8.name = e.target.value; document.querySelector('.ct-name')?.replaceChildren(W8.name || 'Adınız'); const b = document.querySelector('[data-test=wz-next]'); if (b) b.disabled = W8.name.trim().length < 3; } });
    return [h('h1', { class: 't-d2' }, 'Teknik direktörü tanıyalım'), h('p', { class: 'wz-lede' }, 'Adın sözleşmede, basında ve tribünde böyle geçecek.'),
      h('div', { class: 'wz-grid' }, field('Ad soyad', name, 'En az üç harf.'),
        field('Doğum yılı', select(Array.from({ length: 36 }, (_, i) => ({ v: String(1996 - i), l: String(1996 - i) })), W8.born, (v) => { W8.born = v; re(); }, { label: 'Doğum yılı' })),
        field('Uyruk', select(Object.entries(COUNTRY).map(([v, l]) => ({ v, l })), W8.nat, (v) => { W8.nat = v; re(); }, { label: 'Uyruk' }))),
      h('h2', { class: 't-h wz-sub' }, 'Görünüm'),
      h('div', { class: 'wz-look' }, face(1, null, 96, W8.look),
        h('div', { class: 'wz-grid' },
          field('Ten', seg([0, 1, 2, 3, 4].map((v) => ({ v, l: String(v + 1) })), W8.look.skin, (v) => { W8.look.skin = v; re(); }, { label: 'Ten rengi', size: 's' })),
          field('Saç', seg([0, 1, 2, 3, 4, 5].map((v) => ({ v, l: String(v + 1) })), W8.look.hair, (v) => { W8.look.hair = v; re(); }, { label: 'Saç rengi', size: 's' })),
          field('Saç modeli', seg([0, 1, 2, 3].map((v) => ({ v, l: String(v + 1) })), W8.look.style, (v) => { W8.look.style = v; re(); }, { label: 'Saç modeli', size: 's' })),
          field('Sakal', seg([{ v: true, l: 'Var' }, { v: false, l: 'Yok' }], W8.look.beard, (v) => { W8.look.beard = v; re(); }, { label: 'Sakal', size: 's' })))),
      stepNav(draw, W8.name.trim().length >= 3)];
  }
  if (W8.step === 2) return [h('h1', { class: 't-d2' }, 'Futbol geçmişin'), h('p', { class: 'wz-lede' }, 'Lisans ve oyunculuk geçmişi başlangıç itibarını belirler. İtibar, hangi kulüplerin seninle görüşeceğini etkiler.'),
    h('h2', { class: 't-h wz-sub' }, 'Antrenörlük lisansı'), choice(LIC, W8.lic, (v) => { W8.lic = v; re(); }),
    h('h2', { class: 't-h wz-sub' }, 'Oyunculuk geçmişi'), choice(PAST, W8.past, (v) => { W8.past = v; re(); }),
    h('h2', { class: 't-h wz-sub' }, 'Oyun anlayışı'), choice(STYLES.map((x) => [x, x]), W8.style, (v) => { W8.style = v; re(); }, 'wz-choices--s'),
    stepNav(draw)];
  if (W8.step === 3) {
    const rep = repOf();
    const leagues = Object.keys(CLUBS);
    const clubs = CLUBS[W8.league].map((c) => ({ name: c[0], short: c[1], abbr: c[2], city: c[3], colors: [c[4], c[5]], rep: c[6], seats: c[7] })).sort((a, b) => b.rep - a.rep);
    return [h('h1', { class: 't-d2' }, 'Kulübünü seç'), h('p', { class: 'wz-lede' }, `İtibarın ${rep}. Kilitli kulüpler daha yüksek itibar istiyor; bir sezon başarıyla ilerleyince kapılar açılır.`),
      h('div', { class: 'wz-leagues' }, seg(leagues.map((k) => ({ v: k, l: LEAGUE_META[k].name.replace('Türkiye ', '').replace(' Birinci Lig', ' 1').replace(' İkinci Lig', ' 2') })), W8.league, (v) => { W8.league = v; W8.clubAbbr = ''; re(); }, { label: 'Lig' })),
      h('div', { class: 'wz-clubs' }, clubs.map((c, i) => { const need = needRep(c.rep); const ok = rep >= need;
        return h('button', { type: 'button', class: ['wz-club', W8.clubAbbr === c.abbr && 'is-on', !ok && 'is-lock'], disabled: !ok, 'aria-pressed': String(W8.clubAbbr === c.abbr), onclick: () => { W8.clubAbbr = c.abbr; re(); } },
          crest({ id: i + 1, name: c.name, abbr: c.abbr, colors: c.colors, crest: { shape: i % 4, stripe: i % 3 } }, 36),
          h('span', { class: 'ell' }, h('b', { class: 'ell' }, c.name), h('small', null, `${c.city} · ${fmt.int(c.seats)} koltuk`)),
          h('span', { class: 'wz-club__x' }, ok ? h('span', null, h('small', null, 'Beklenti'), h('b', null, c.rep > 80 ? 'Şampiyonluk' : c.rep > 74 ? 'İlk 3' : c.rep > 62 ? 'İlk yarı' : c.rep > 50 ? 'Ligde kalmak' : 'Üst sıralar')) : h('span', { class: 'wz-lock' }, icon('lock', { size: 14 }), `${need} itibar`))); })),
      stepNav(draw, !!W8.clubAbbr)];
  }
  // step 4: sign
  const c = Object.values(CLUBS).flat().find((x) => x[2] === W8.clubAbbr);
  return [h('h1', { class: 't-d2' }, 'Sözleşme hazır'), h('p', { class: 'wz-lede' }, 'Bilgileri kontrol et. İmzaladığında dünya kurulur, ilk günün başlar.'),
    h('dl', { class: 'wz-sum' }, [['Dünya', W8.mode === 'real' ? 'Gerçek takımlar' : 'Sanal dünya'], ['Teknik direktör', W8.name], ['Doğum yılı', W8.born], ['Uyruk', COUNTRY[W8.nat]], ['Lisans', LIC.find((x) => x[0] === W8.lic)[1]], ['Geçmiş', PAST.find((x) => x[0] === W8.past)[1]], ['Oyun anlayışı', W8.style], ['Kulüp', c ? c[0] : '–'], ['Başlangıç itibarı', String(repOf())]].map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))),
    h('div', { class: 'wz-nav' }, btn('Geri', { kind: 'ghost', onClick: () => { W8.step--; draw(); } }), h('span', { class: 'grow' }),
      btn('İmzala ve başla', { kind: 'pri', size: 'l', icon: 'check', attrs: { 'data-test': 'wz-sign' }, onClick: async (e) => {
        const b = /** @type {HTMLButtonElement} */ (e.currentTarget); b.disabled = true; b.querySelector('span').textContent = 'Dünya kuruluyor…';
        await new Promise((r) => setTimeout(r, 30));
        await act.newCareer({ mode: W8.mode, clubAbbr: W8.clubAbbr, manager: { name: W8.name.trim(), born: `${W8.born}-04-12`, nat: W8.nat, look: W8.look, lic: W8.lic, past: W8.past, style: W8.style, rep: repOf() } });
        W8.step = 0; go('#/merkez');
      } }))];
}
function worldCard(mode, title, text, bullets, re) {
  return h('button', { type: 'button', class: ['wz-world', W8.mode === mode && 'is-on'], role: 'radio', 'aria-checked': String(W8.mode === mode), onclick: () => { W8.mode = mode; re(); } },
    h('span', { class: 'wz-world__i' }, icon(mode === 'real' ? 'globe' : 'bolt', { size: 22 })), h('b', { class: 't-d3' }, title), h('p', null, text), h('ul', null, bullets.map((x) => h('li', null, icon('check', { size: 14 }), x))));
}
/** Live contract document that fills in as the user chooses. */
function contractPreview() {
  const c = Object.values(CLUBS).flat().find((x) => x[2] === W8.clubAbbr);
  const club = c ? { id: 9, name: c[0], abbr: c[2], colors: [c[4], c[5]], crest: { shape: 1, stripe: 0 } } : null;
  return h('aside', { class: 'ct', 'aria-label': 'Sözleşme önizlemesi' },
    h('header', { class: 'ct-h' }, club ? crest(club, 44) : h('span', { class: 'ct-blank' }), h('div', null, h('small', null, 'Teknik direktörlük sözleşmesi'), h('b', null, club ? club.name : 'Kulüp seçilmedi'))),
    h('div', { class: 'ct-p' }, face(1, club, 84, W8.look), h('div', null, h('b', { class: 'ct-name' }, W8.name || 'Adınız'), h('small', null, `${COUNTRY[W8.nat]} · ${W8.born} doğumlu`), h('small', null, W8.style))),
    h('ol', { class: 'ct-art' },
      h('li', null, h('b', null, 'Madde 1. '), `Taraflar, ${W8.mode === 'real' ? 'gerçek takımlar' : 'sanal dünya'} evreninde 2026/27 sezonu için anlaşmıştır.`),
      h('li', null, h('b', null, 'Madde 2. '), `${W8.lic === 'none' ? 'Teknik direktörün henüz antrenörlük lisansı yoktur' : `Teknik direktör ${LIC.find((x) => x[0] === W8.lic)[1]} sahibidir`}; geçmişi: ${PAST.find((x) => x[0] === W8.past)[1].toLocaleLowerCase('tr')}.`),
      h('li', null, h('b', null, 'Madde 3. '), club ? `Yönetimin sezon beklentisi kulübe başlarken bildirilecektir.` : 'Kulüp seçildiğinde yönetimin beklentisi eklenecektir.')),
    h('div', { class: 'ct-rep' }, h('span', null, 'Başlangıç itibarı'), h('b', { class: 'num' }, repOf()), h('span', { class: 'ct-rep__bar' }, h('i', { style: { width: `${repOf()}%` } }))),
    h('div', { class: 'ct-sign' }, h('span', { class: ['ct-sig', W8.step === 4 && 'is-ready'] }, W8.step === 4 ? W8.name : ''), h('small', null, 'İmza')));
}

register({ id: 'start', path: 'baslangic', section: '', title: 'Başlangıç', render: startScreen, needsWorld: false, noShell: true });
register({ id: 'wizard', path: 'yeni', section: '', title: 'Yeni kariyer', render: wizard, needsWorld: false, noShell: true });

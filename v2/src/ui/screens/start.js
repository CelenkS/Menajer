// Start menu (continue / new / load / delete / settings / credits) and the new-career wizard ("contract" preview).
import { h, mount, icon, btn, crest, face, field, select, seg, tag, SKIN, HAIRC, HAIRS, BEARDS, SHAPES, HAIR_TR, BEARD_TR, SHAPE_TR } from '../ds/ui.js';
import { confirmBox, toast, sheet, closeAllSheets } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { sel, act, meta } from '../port.js';
import { busy } from '../app.js';
import { register, go, refresh } from '../router.js';
import { LANG, setLang } from '../../i18n/i18n.js';

const VERSION = '0.1';
import { CLUBS, LEAGUE_META, COUNTRY } from '../mock/names.js';
import { flag } from '../ds/flags.js';
import { canCreateClub, openCreateClub, resetCreateClub } from './create-club.js';

/** Night corner-flag scene (pure SVG, original art; mirrors the director's start mockup). */
function cornerScene(light) {
  const W = 900, H = 900;
  let stripes = '';
  for (let i = 0; i < 9; i++) { const x0 = -400 + i * 190, x1 = x0 + 190; stripes += `<path d="M${450 + (x0 - 450) * 0.18} 300L${450 + (x1 - 450) * 0.18} 300L${x1 * 1.6 - 230} 900L${x0 * 1.6 - 230} 900Z" fill="${i % 2 ? '#1E5436' : '#1A4A30'}"/>`; }
  const crowd = Array.from({ length: 240 }, (_, i) => { const x = (i * 37) % 900, y = 226 + ((i * 53) % 70) - x * 0.03; return `<circle cx="${x}" cy="${y}" r="${i % 7 ? 1 : 1.6}" fill="${i % 11 ? '#2A3A3E' : '#62E2CB'}" opacity="${i % 11 ? 0.8 : 0.55}"/>`; }).join('');
  const lamps = Array.from({ length: 12 }, (_, i) => `<circle cx="${708 + (i % 6) * 18}" cy="${26 + Math.floor(i / 6) * 24}" r="6.5" fill="#F4FFFC"/>`).join('');
  const t = document.createElement('template');
  t.innerHTML = `<svg class="st-scene__svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs><radialGradient id="stfl" cx=".82" cy=".02" r=".9"><stop offset="0" stop-color="#E9FFF8" stop-opacity=".55"/><stop offset=".25" stop-color="#9FE9DA" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<linearGradient id="stsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05090A"/><stop offset="1" stop-color="#0B1719"/></linearGradient>
<linearGradient id="stfade" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient>
<linearGradient id="stlf" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0E1416"/><stop offset=".22" stop-color="#0E1416" stop-opacity="0"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#stsky)"/><path d="M0 300H900V220L0 250Z" fill="#0C1416"/>${crowd}
<rect x="0" y="292" width="${W}" height="10" fill="#101B1D"/><g>${stripes}</g>
<g class="st-chalk" fill="none" stroke="rgba(244,248,246,.85)" stroke-width="5" stroke-linecap="round"><path d="M170 900 L640 318" pathLength="1"/><path d="M640 318 L900 318" pathLength="1"/><path d="M595 374 Q 640 392 690 318" stroke-width="4.5" pathLength="1"/><path d="M900 470 L560 470 L470 900" stroke-width="4" pathLength="1"/></g>
<g><path d="M640 318V170" stroke="#DDE6E3" stroke-width="5" stroke-linecap="round"/><path class="st-flag" d="M642 172L712 196L642 222Z" fill="#38D3B7"/><ellipse cx="640" cy="319" rx="10" ry="3" fill="#000" opacity=".4"/></g>
<g opacity=".9"><path d="M752 70V300" stroke="#0A1214" stroke-width="7"/><rect x="694" y="8" width="116" height="62" rx="4" fill="#0A1214"/>${lamps}</g>
<rect width="${W}" height="${H}" fill="url(#stfl)"/><rect width="${W}" height="${H}" fill="url(#stfade)"/>${light ? '' : `<rect width="${W}" height="${H}" fill="url(#stlf)"/>`}</svg>`;
  return t.content.firstElementChild;
}

/** Saved careers list (used in the load sheet). */
/** Careers that can be played: a world built in the wizard but never signed has no club and is hidden. */
const playable = () => sel.careers().filter((sv) => meta.kind !== 'game' || sv.club != null);
function savesList(onChange) {
  const saves = playable();
  if (!saves.length) return h('p', { class: 'st-saves__e' }, 'Henüz kayıtlı kariyer yok. İlk kariyerin birkaç dakikada hazır.');
  return h('div', { class: 'st-saves' }, saves.map((sv) => h('div', { class: 'st-save' },
    h('button', { type: 'button', class: 'st-save__open', onclick: async () => { closeAllSheets(); if (await busy('Kariyer yükleniyor', () => act.load(sv.id))) go('#/merkez'); } },
      crest({ id: sv.clubId || 0, name: sv.club, abbr: sv.club?.slice(0, 3), colors: sv.colors || ['#566664', '#E9F0EE'] }, 36),
      h('span', { class: 'ell' }, h('b', { class: 'ell' }, sv.club), h('small', null, [sv.manager || sv.name, sv.date && fmt.long(sv.date)].filter(Boolean).join(', '))),
      tag(sv.mode === 'real' ? 'Gerçek takımlar' : 'Sanal dünya', 'mu')),
    h('button', { type: 'button', class: 'k-ibtn', 'aria-label': `${sv.club} kariyerini sil`, 'data-tip': 'Kariyeri sil', onclick: async () => {
      if (await confirmBox({ title: 'Kariyer silinsin mi?', text: `${sv.club || sv.name}. Bu işlem geri alınamaz.`, ok: 'Sil', danger: true })) { await act.del(sv.id); toast('Kariyer silindi'); onChange(); }
    } }, icon('trash')))));
}
function loadSheet() {
  const body = h('div');
  const draw = () => mount(body, savesList(() => { draw(); refresh(); }));
  draw();
  sheet({ title: 'Kariyer yükle', size: 'm' }, body);
}

function startScreen() {
  const saves = playable();
  const last = saves[0];
  const light = document.documentElement.dataset.theme === 'light';
  const theme = sel.settings().theme;
  const item = (ic, t, sub, o) => h(o.href ? 'a' : 'button', { class: 'st-menu__i', href: o.href || null, type: o.href ? null : 'button', onclick: o.onClick || null, 'data-test': o.test || null },
    icon(ic, { size: 22 }), h('span', null, h('b', null, t), h('small', null, sub)), icon('ileri', { size: 18, cls: 'st-menu__ar' }));
  return h('div', { class: 'st' },
    h('section', { class: 'st-left' },
      h('h1', { class: 'st-logo' }, h('img', { src: `assets/brand/logo-${light ? 'light' : 'dark'}.svg`, alt: 'Futbol Menajer 26' })),
      h('p', { class: 'st-lede' }, 'Kulübünü seç, kadronu kur, sezonu sahada kazan. Gerçek kadrolarla ya da her kariyerde yeniden kurulan sanal bir futbol dünyasıyla.'),
      last && h('button', { type: 'button', class: 'st-save-card', 'data-test': 'continue', onclick: async () => { if (await busy('Kariyer yükleniyor', () => act.load(last.id))) go('#/merkez'); } },
        crest({ id: last.clubId || 0, name: last.club, abbr: last.club?.slice(0, 3), colors: last.colors || ['#566664', '#E9F0EE'] }, 48),
        h('span', { class: 'st-save-card__t' }, h('small', null, 'Kaldığın yerden devam et'), h('b', { class: 'ell' }, last.club), h('span', null, [last.manager || last.name, last.date && fmt.long(last.date)].filter(Boolean).join(', '))),
        h('span', { class: 'st-save-card__go' }, icon('devam', { size: 24 }))),
      h('nav', { class: 'st-menu', 'aria-label': 'Ana menü' },
        item('arti', 'Yeni kariyer', 'Gerçek takımlar ya da sanal dünya', { href: '#/yeni', test: 'new-career' }),
        item('kaydet', 'Kariyer yükle', saves.length ? `${saves.length} kayıtlı kariyer` : 'Henüz kayıtlı kariyer yok', { onClick: loadSheet }),
        item('ayarlar', 'Ayarlar', 'Görünüm, ses, müzik, kısayollar', { href: '#/ayarlar' }),
        item('bilgi', 'Yapımcılar ve lisanslar', 'Yazı tipleri, sesler, veri kaynakları', { href: '#/lisanslar' })),
      h('footer', { class: 'st-foot' },
        h('button', { type: 'button', class: 'k-btn k-btn--quiet k-btn--s st-theme', 'aria-pressed': String(light), onclick: () => act.setSettings({ theme: theme === 'light' ? 'dark' : 'light' }) },
          icon('tema', { size: 18 }), h('span', null, light ? 'Koyu temaya geç' : 'Açık temaya geç')),
        h('button', { type: 'button', class: 'k-btn k-btn--quiet k-btn--s', translate: 'no', onclick: () => setLang(LANG === 'en' ? 'tr' : 'en') }, icon('globe', { size: 18 }), h('span', null, LANG === 'en' ? 'Türkçe' : 'English')),
        h('span', null, 'Çevrimdışı oynanabilir'), h('span', { class: 'st-foot__v' }, `Sürüm ${VERSION}`))),
    h('section', { class: 'st-scene' }, cornerScene(light),
      h('div', { class: 'st-cap' }, h('p', { class: 'st-cap__q' }, '“Plan sende, son vuruş sahada.”', h('small', null, 'Yeni sezon 1 Temmuz’da başlıyor')), h('span', { class: 'st-cap__yr', 'data-yr': '26', 'aria-hidden': 'true' }))));
}

// ------------------------------------------------------------------ wizard
const W8 = { step: 0, club: null, built: null, mode: 'virtual', name: '', born: '1986', nat: 'TR', look: { skin: 2, hairc: 1, hair: 'side', beard: 'stub', beardc: -1, shape: 'oval', brow: 1, glasses: 0 }, lic: 'a', past: 'semi', style: 'Topa sahip olma', league: 'TR1' };
const STEPS = ['Dünya', 'Teknik direktör', 'Geçmiş', 'Kulüp', 'İmza'];
const LIC = [['none', 'Lisans yok', 'Alt liglerden başlarsın'], ['c', 'C lisansı', 'Amatör ve alt lig kulüpleri'], ['b', 'B lisansı', 'Orta sıra kulüpler'], ['a', 'A lisansı', 'Üst lig kulüplerinin çoğu'], ['pro', 'Pro lisans', 'Her kulüp kapını çalabilir']];
const PAST = [['none', 'Hiç oynamadım', 'Saygıyı sahada kazanırsın'], ['amat', 'Amatör', 'Yerel tanınırlık'], ['semi', 'Yarı profesyonel', 'Soyunma odası seni dinler'], ['pro', 'Profesyonel', 'Oyuncular baştan güvenir'], ['intl', 'Milli oyuncu', 'Basın ve yönetim seni tanır']];
const STYLES = ['Topa sahip olma', 'Yüksek pres', 'Kontra atak', 'Kanat oyunu', 'Savunma bloğu', 'Direkt oyun'];
const repOf = () => 30 + ({ none: 0, c: 5, b: 10, a: 16, pro: 24 }[W8.lic]) + ({ none: 0, amat: 3, semi: 6, pro: 12, intl: 20 }[W8.past]);
/** "Boşta başla" is offered when the port can start a club-less career. */
const canFree = () => meta.kind === 'game' && typeof act.startUnemployed === 'function';
const isFree = () => W8.free && canFree();
/** Starting reputation: T4's start reputation when starting without a club, otherwise the wizard's club-start estimate. */
const repNow = () => { if (isFree()) { const r = sel.startReputation?.(W8.lic, W8.past); if (Number.isFinite(r)) return Math.round(r); } return repOf(); };
/** True while a world built by the wizard has not been signed yet (the shell sends club-less visits back here). */
export const wizardPending = () => !!W8.built;
const needRep = (rep) => Math.max(20, Math.round((rep - 40) * 0.95));

const expText = (rep) => (rep > 80 ? 'Şampiyonluk' : rep > 74 ? 'İlk 3' : rep > 62 ? 'İlk yarı' : rep > 50 ? 'Ligde kalmak' : 'Üst sıralar');
/** Leagues and clubs to choose from: the built world (game port) or the bundled name pools (mock). */
function clubSource() {
  if (meta.kind !== 'game') {
    return { leagues: Object.keys(CLUBS).map((k) => ({ k, label: LEAGUE_META[k].name.replace('Türkiye ', '').replace(' Birinci Lig', ' 1').replace(' İkinci Lig', ' 2'), comp: { id: k, name: LEAGUE_META[k].name, country: LEAGUE_META[k].country, tier: LEAGUE_META[k].tier, teams: CLUBS[k] },
      clubs: CLUBS[k].map((c) => ({ key: c[2], abbr: c[2], name: c[0], short: c[1], city: c[3], colors: [c[4], c[5]], rep: c[6], seats: c[7], exp: expText(c[6]) })) })) };
  }
  if (!sel.active()) return { leagues: [] };
  const comps = sel.comps().filter((c) => c.kind === 'league' && c.teams?.length);
  comps.sort((a, b) => (a.country === 'TR' ? 0 : 1) - (b.country === 'TR' ? 0 : 1) || String(a.country).localeCompare(String(b.country)) || a.tier - b.tier);
  const W = sel.world?.(); let rank = null; try { rank = Object.fromEntries((sel.coefficients?.() || []).filter((c) => c.pts > 0).map((c) => [c.code, c.rank])); } catch { rank = null; }
  return { countries: W?.countries, rank, leagues: comps.map((cp) => ({ k: String(cp.id), label: cp.name, comp: cp,
    clubs: cp.teams.map((id) => sel.club(id)).filter(Boolean).map((c) => { const e = c.board?.expectation;
      return { key: c.id, id: c.id, abbr: c.abbr, name: c.name, short: c.short, city: c.city, colors: c.colors, rep: c.rep, seats: c.stadium?.seats, exp: e?.text || (e?.league ? `${e.league}. sıra ve üstü` : expText(c.rep)) }; }) })) };
}
/** Country list with flags on the left; that country's leagues, tier by tier, on the right. */
function leaguePicker(src, lg, pickLeague) {
  const cname = (k) => src.countries?.[k]?.name || COUNTRY[k] || k;
  const strength = (k) => (src.rank && src.rank[k] != null ? 1000 - src.rank[k] : 0) * 1000 + (src.countries?.[k]?.rep ?? 0);
  const by = new Map(); for (const l of src.leagues) { const k = l.comp.country; if (!by.has(k)) by.set(k, []); by.get(k).push(l); }
  const keys = [...by.keys()].sort((a, b) => (a === 'TR' ? -1 : b === 'TR' ? 1 : strength(b) - strength(a) || cname(a).localeCompare(cname(b), 'tr')));
  const cur = W8.country && by.has(W8.country) ? W8.country : lg.comp.country;
  const ls = by.get(cur).slice().sort((a, b) => (a.comp.tier || 1) - (b.comp.tier || 1));
  const pickCountry = (k) => { W8.country = k; const first = by.get(k).slice().sort((a, b) => (a.comp.tier || 1) - (b.comp.tier || 1))[0]; pickLeague(first.k); };
  return h('div', { class: 'wz-lg2' },
    h('div', { class: 'wz-lg2__c', role: 'listbox', 'aria-label': 'Ülke' }, keys.map((k) => h('button', { type: 'button', role: 'option', 'aria-selected': String(k === cur), class: ['wz-cty', k === cur && 'is-on'], onclick: () => pickCountry(k) },
      flag(k, 22), h('span', { class: 'ell' }, cname(k)), h('small', null, `${by.get(k).length} lig`)))),
    h('div', { class: 'wz-lg2__l' }, h('h3', null, flag(cur, 26), cname(cur)),
      ls.map((l) => h('button', { type: 'button', class: ['wz-tier', l.k === W8.league && 'is-on'], 'aria-pressed': String(l.k === W8.league), onclick: () => pickLeague(l.k) },
        h('span', { class: 'wz-tier__n' }, String(l.comp.tier || 1)), h('span', { class: 'ell' }, h('b', { class: 'ell' }, l.comp.name), h('small', null, `${l.comp.tier || 1}. kademe, ${l.clubs.length} kulüp`))))));
}
const STYLE_KEY = { 'Topa sahip olma': 'possession', 'Yüksek pres': 'gegenpress', 'Kontra atak': 'counter', 'Kanat oyunu': 'wing', 'Savunma bloğu': 'defensive', 'Direkt oyun': 'direct' };
const managerOf = () => ({ name: W8.name.trim(), born: `${W8.born}-04-12`, nat: W8.nat, look: W8.look, lic: W8.lic, past: W8.past, style: meta.kind === 'game' ? STYLE_KEY[W8.style] || 'balanced' : W8.style, rep: repNow() });
/** Game port: the world is built before the club step (its clubs are generated). */
async function buildWorld() {
  if (meta.kind !== 'game' || (W8.built && W8.built.mode === W8.mode && sel.active())) return;
  const old = W8.built;
  await busy('Dünya kuruluyor', async () => {
    const slot = await act.newCareer({ mode: W8.mode, manager: managerOf() });
    W8.built = { mode: W8.mode, slot };
    resetCreateClub();
    if (old && old.slot && old.slot !== slot) await act.del(old.slot);
  }, { progress: true });
  W8.club = null; W8.league = '';
}
async function signCareer() {
  if (meta.kind !== 'game') {
    await act.newCareer({ mode: W8.mode, clubAbbr: W8.club.abbr, manager: managerOf() });
    return;
  }
  if (isFree()) {
    await busy('Kariyer başlıyor', async () => { const r = await act.startUnemployed(managerOf()); if (r && r.ok === false) toast(r.msg || 'Kariyer başlatılamadı', { tone: 'warn' }); });
    W8.built = null; return;
  }
  await busy('Sözleşme imzalanıyor', async () => {
    if (act.takeJob) { await act.takeJob(W8.club.id, managerOf()); return; }
    // until the port offers takeJob: start again on the same world with the chosen club, drop the club-less slot
    const prev = W8.built?.slot;
    await act.newCareer({ mode: W8.mode, clubId: W8.club.id, manager: managerOf(), world: sel.world() });
    if (prev) await act.del(prev);
  });
  W8.built = null;
}

function wizard() {
  const root = h('div', { class: 'wz' });
  const draw = () => mount(root, h('header', { class: 'wz-top' },
    h('a', { class: 'k-btn k-btn--quiet', href: '#/baslangic' }, icon('back', { size: 18 }), h('span', null, 'Başlangıç')),
    h('ol', { class: 'wz-steps', 'aria-label': 'Adımlar' }, STEPS.map((t, i) => h('li', { class: [i === W8.step && 'is-on', i < W8.step && 'is-done'], 'aria-current': i === W8.step ? 'step' : null },
      h('button', { type: 'button', disabled: i > W8.step, onclick: () => { W8.step = i; draw(); } }, h('span', { class: 'num' }, i < W8.step ? '✓' : i + 1), h('b', null, t)))))),
  h('div', { class: 'wz-body' }, h('section', { class: 'wz-form' }, stepBody(draw)), contractPreview()));
  draw();
  // sticky children (the look preview) sit below the sticky top bar, whatever its height
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { const t = root.querySelector('.wz-top'); if (t) root.style.setProperty('--wz-top-h', `${t.offsetHeight}px`); }).observe(root);
  return root;
}
function stepNav(draw, canNext = true, nextLabel = 'Sonraki adım', reason = '') {
  return h('div', { class: 'wz-nav' }, W8.step > 0 && btn('Geri', { kind: 'ghost', onClick: () => { W8.step--; draw(); } }),
    h('span', { class: 'grow' }), reason && h('span', { class: 'wz-why', id: 'wz-why', hidden: canNext }, reason), btn(nextLabel, { kind: 'pri', iconRight: 'next', disabled: !canNext, onClick: async () => { if (W8.step === 2) await buildWorld(); W8.step++; draw(); }, attrs: { 'data-test': 'wz-next' } }));
}
const lookRow = (label, control) => h('div', { class: 'wz-lrow' }, h('span', { class: 'wz-lrow__l' }, label), control);
function swatches(list, value, onPick, label) {
  return h('div', { class: 'wz-sw', role: 'radiogroup', 'aria-label': label }, list.map((c, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === value), 'aria-label': `${label} ${i + 1}`, class: i === value ? 'is-on' : '', style: { background: c }, onclick: () => onPick(i) })));
}
function thumbs(list, value, onPick, label, o = {}) {
  return h('div', { class: ['wz-th', o.cls], role: 'radiogroup', 'aria-label': label }, list.map((x) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(x.v === value), 'aria-label': x.l, class: x.v === value ? 'is-on' : '', onclick: () => onPick(x.v) },
    face(1, null, o.size || 60, { ...x.look, crop: o.crop }), h('span', { class: 'wz-th__l' }, x.l))));
}
const BEARDC = [[-1, 'Saçla aynı'], [6, 'Kır'], [7, 'Ak']];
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
    const name = h('input', { class: 'k-in', value: W8.name, placeholder: 'Ad Soyad', autocomplete: 'off', 'aria-label': 'Ad soyad', oninput: (e) => { W8.name = e.target.value; document.querySelector('.ct-name')?.replaceChildren(W8.name || 'Adınız'); const b = document.querySelector('[data-test=wz-next]'); if (b) b.disabled = W8.name.trim().length < 3; const w = document.getElementById('wz-why'); if (w) w.hidden = W8.name.trim().length >= 3; } });
    return [h('h1', { class: 't-d2' }, 'Teknik direktörü tanıyalım'), h('p', { class: 'wz-lede' }, 'Adın sözleşmede, basında ve tribünde böyle geçecek.'),
      h('div', { class: 'wz-grid' }, field('Ad soyad', name, 'En az üç harf.'),
        field('Doğum yılı', select(Array.from({ length: 36 }, (_, i) => ({ v: String(1996 - i), l: String(1996 - i) })), W8.born, (v) => { W8.born = v; re(); }, { label: 'Doğum yılı' })),
        field('Uyruk', select(Object.entries(COUNTRY).map(([v, l]) => ({ v, l, icon: () => flag(v, 20) })), W8.nat, (v) => { W8.nat = v; re(); }, { label: 'Uyruk' }))),
      h('h2', { class: 't-h wz-sub' }, 'Görünüm'),
      h('div', { class: 'wz-look' }, h('div', { class: 'wz-look__pv' }, face(1, null, 176, W8.look)),
        h('div', { class: 'wz-look__opts' },
          lookRow('Ten rengi', swatches(SKIN, W8.look.skin, (i) => { W8.look.skin = i; re(); }, 'Ten rengi')),
          lookRow('Saç rengi', swatches(HAIRC, W8.look.hairc, (i) => { W8.look.hairc = i; re(); }, 'Saç rengi')),
          lookRow('Saç modeli', thumbs(HAIRS.map((v) => ({ v, l: HAIR_TR[v], look: { ...W8.look, hair: v, beard: 'none', glasses: 0 } })), W8.look.hair, (v) => { W8.look.hair = v; re(); }, 'Saç modeli', { crop: 'hair' })),
          lookRow('Sakal', thumbs(BEARDS.map((v) => ({ v, l: BEARD_TR[v], look: { ...W8.look, beard: v, glasses: 0 } })), W8.look.beard, (v) => { W8.look.beard = v; re(); }, 'Sakal', { crop: 'beard' })),
          lookRow('Sakal rengi', h('div', { class: 'wz-sw wz-sw--l', role: 'radiogroup', 'aria-label': 'Sakal rengi' }, BEARDC.map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String((W8.look.beardc ?? -1) === v), 'aria-label': l, class: (W8.look.beardc ?? -1) === v ? 'is-on' : '', onclick: () => { W8.look.beardc = v; re(); } }, h('i', { style: { background: v < 0 ? HAIRC[W8.look.hairc] : HAIRC[v] } }), l)))),
          lookRow('Yüz şekli', thumbs(SHAPES.map((v) => ({ v, l: SHAPE_TR[v], look: { ...W8.look, shape: v } })), W8.look.shape || 'oval', (v) => { W8.look.shape = v; re(); }, 'Yüz şekli', { cls: 'wz-th--s' })),
          lookRow('Kaşlar', thumbs([[0, 'İnce'], [1, 'Normal'], [2, 'Kalın']].map(([v, l]) => ({ v, l, look: { ...W8.look, brow: v } })), W8.look.brow ?? 1, (v) => { W8.look.brow = v; re(); }, 'Kaşlar', { cls: 'wz-th--s', crop: 'hair' })),
          lookRow('Gözlük', thumbs([[0, 'Yok'], [1, 'İnce çerçeve'], [2, 'Kalın çerçeve']].map(([v, l]) => ({ v, l, look: { ...W8.look, glasses: v } })), W8.look.glasses ?? 0, (v) => { W8.look.glasses = v; re(); }, 'Gözlük', { cls: 'wz-th--s', crop: 'hair' })))),
      stepNav(draw, W8.name.trim().length >= 3, 'Sonraki adım', 'Ad en az üç harf')];
  }
  if (W8.step === 2) return [h('h1', { class: 't-d2' }, 'Futbol geçmişin'), h('p', { class: 'wz-lede' }, 'Lisans ve oyunculuk geçmişi başlangıç itibarını belirler. İtibar, hangi kulüplerin seninle görüşeceğini etkiler.'),
    h('h2', { class: 't-h wz-sub' }, 'Antrenörlük lisansı'), choice(LIC, W8.lic, (v) => { W8.lic = v; re(); }),
    h('h2', { class: 't-h wz-sub' }, 'Oyunculuk geçmişi'), choice(PAST, W8.past, (v) => { W8.past = v; re(); }),
    h('h2', { class: 't-h wz-sub' }, 'Oyun anlayışı'), choice(STYLES.map((x) => [x, x]), W8.style, (v) => { W8.style = v; re(); }, 'wz-choices--s'),
    stepNav(draw)];
  if (W8.step === 3) {
    const rep = repOf();
    const src = clubSource();
    if (!src.leagues.length) return [h('h1', { class: 't-d2' }, 'Kulübünü seç'), h('p', { class: 'wz-lede' }, 'Dünya henüz kurulmadı. Bir adım geri dönüp yeniden dene.'), stepNav(draw, false)];
    if (!src.leagues.some((l) => l.k === W8.league)) W8.league = src.leagues[0].k;
    const lg = src.leagues.find((l) => l.k === W8.league);
    const clubs = [...lg.clubs].sort((x, y) => y.rep - x.rep);
    const pickLeague = (v) => { W8.league = v; W8.club = null; W8.free = false; re(); };
    const free = canFree() ? h('button', { type: 'button', class: ['wz-free', isFree() && 'is-on'], 'aria-pressed': String(isFree()), 'data-test': 'wz-free', onclick: () => { W8.free = !isFree(); if (W8.free) W8.club = null; re(); } },
      h('span', { class: 'wz-free__i' }, icon('briefcase', { size: 22 })),
      h('span', { class: 'wz-free__t' }, h('b', null, 'Boşta başla'), h('small', null, 'Kulüpsüz başla; ilk işini iş piyasasından bul. İlk teklifler genelde alt liglerden ve küçük kulüplerden gelir.')),
      h('span', { class: 'wz-free__r' }, h('small', null, 'Başlangıç itibarı'), h('b', { class: 'num' }, String(Math.round(sel.startReputation?.(W8.lic, W8.past) ?? rep))))) : null;
    // "Kendi takımını kur": found a club of your own in place of one of the league's clubs (create-club.js)
    const own = canCreateClub() ? h('button', { type: 'button', class: 'wz-free wz-own', 'data-test': 'wz-own', onclick: () => openCreateClub({ manager: managerOf, country: lg.comp.country,
      onDone: () => { W8.step = 0; W8.built = null; W8.free = false; W8.club = null; } }) },
      h('span', { class: 'wz-free__i' }, icon('shield', { size: 22 })),
      h('span', { class: 'wz-free__t' }, h('b', null, 'Kendi takımını kur'), h('small', null, 'Adını, armasını, formasını, stadyumunu ve mali durumunu sen belirle; istediğin ligde bir kulübün yerini alsın.')),
      icon('ileri', { size: 20 })) : null;
    return [h('h1', { class: 't-d2' }, 'Kulübünü seç'), h('p', { class: 'wz-lede' }, `İtibarın ${rep}. Kilitli kulüpler daha yüksek itibar istiyor; bir sezon başarıyla ilerleyince kapılar açılır.`), own, free,
      src.leagues.length > 6 ? leaguePicker(src, lg, pickLeague)
        : h('div', { class: 'wz-leagues' }, seg(src.leagues.map((l) => ({ v: l.k, l: l.label })), W8.league, pickLeague, { label: 'Lig' })),
      h('div', { class: 'wz-clubs' }, clubs.map((c) => { const need = needRep(c.rep); const ok = rep >= need; const on = W8.club?.key === c.key;
        return h('button', { type: 'button', class: ['wz-club', on && 'is-on', !ok && 'is-lock'], disabled: !ok, 'aria-pressed': String(on), onclick: () => { W8.club = c; W8.free = false; re(); } },
          crest(c, 36),
          h('span', { class: 'ell' }, h('b', { class: 'ell' }, c.name), h('small', null, [c.city, c.seats ? `${fmt.int(c.seats)} koltuk` : ''].filter(Boolean).join(', '))),
          h('span', { class: 'wz-club__x' }, ok ? h('span', null, h('small', null, 'Beklenti'), h('b', null, c.exp)) : h('span', { class: 'wz-lock' }, icon('lock', { size: 14 }), `${need} itibar`))); })),
      stepNav(draw, !!W8.club || isFree(), 'Sonraki adım', 'Bir kulüp seç ya da boşta başla')];
  }
  // step 4: sign
  const c = W8.club;
  return [h('h1', { class: 't-d2' }, isFree() ? 'İş arayışı başlıyor' : 'Sözleşme hazır'), h('p', { class: 'wz-lede' }, isFree() ? 'Bilgileri kontrol et. Başladığında ilk günün açılır; iş ilanları ve teklifler gelen kutuna düşer.' : 'Bilgileri kontrol et. İmzaladığında dünya kurulur, ilk günün başlar.'),
    h('dl', { class: 'wz-sum' }, [['Dünya', W8.mode === 'real' ? 'Gerçek takımlar' : 'Sanal dünya'], ['Teknik direktör', W8.name], ['Doğum yılı', W8.born], ['Uyruk', COUNTRY[W8.nat]], ['Lisans', LIC.find((x) => x[0] === W8.lic)[1]], ['Geçmiş', PAST.find((x) => x[0] === W8.past)[1]], ['Oyun anlayışı', W8.style], ['Kulüp', isFree() ? 'Boşta (iş arıyor)' : c ? c.name : '–'], ['Başlangıç itibarı', String(repNow())]].map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))),
    h('div', { class: 'wz-nav' }, btn('Geri', { kind: 'ghost', onClick: () => { W8.step--; draw(); } }), h('span', { class: 'grow' }),
      btn(isFree() ? 'İş aramaya başla' : 'İmzala ve başla', { kind: 'pri', size: 'l', icon: 'check', attrs: { 'data-test': 'wz-sign' }, onClick: async (e) => {
        const b = /** @type {HTMLButtonElement} */ (e.currentTarget); b.disabled = true; b.querySelector('span').textContent = isFree() ? 'Başlıyor…' : 'Dünya kuruluyor…';
        await signCareer();
        W8.step = 0; W8.built = null; W8.free = false; W8.club = null; go('#/merkez');
      } }))];
}
function worldCard(mode, title, text, bullets, re) {
  return h('button', { type: 'button', class: ['wz-world', W8.mode === mode && 'is-on'], role: 'radio', 'aria-checked': String(W8.mode === mode), onclick: () => { W8.mode = mode; re(); } },
    h('span', { class: 'wz-world__i' }, icon(mode === 'real' ? 'globe' : 'bolt', { size: 22 })), h('b', { class: 't-d3' }, title), h('p', null, text), h('ul', null, bullets.map((x) => h('li', null, icon('check', { size: 14 }), x))));
}
/** Live contract document that fills in as the user chooses. */
function contractPreview() {
  const club = W8.club;
  return h('aside', { class: 'ct', 'aria-label': 'Sözleşme önizlemesi' },
    h('header', { class: 'ct-h' }, club ? crest(club, 44) : h('span', { class: 'ct-blank' }), h('div', null, h('small', null, isFree() ? 'Teknik direktör kaydı' : 'Teknik direktörlük sözleşmesi'), h('b', null, isFree() ? 'Kulüpsüz: iş arıyor' : club ? club.name : 'Kulüp seçilmedi'))),
    h('div', { class: 'ct-p' }, face(1, club, 84, W8.look), h('div', null, h('b', { class: 'ct-name' }, W8.name || 'Adınız'), h('small', null, `${COUNTRY[W8.nat]}, ${W8.born} doğumlu`), h('small', null, W8.style))),
    h('ol', { class: 'ct-art' },
      isFree() ? h('li', null, h('b', null, 'Madde 1. '), `Teknik direktör ${W8.mode === 'real' ? 'gerçek takımlar' : 'sanal dünya'} evreninde kulüpsüz olarak iş arayışına başlar.`) : h('li', null, h('b', null, 'Madde 1. '), `Taraflar, ${W8.mode === 'real' ? 'gerçek takımlar' : 'sanal dünya'} evreninde 2026/27 sezonu için anlaşmıştır.`),
      h('li', null, h('b', null, 'Madde 2. '), `${W8.lic === 'none' ? 'Teknik direktörün henüz antrenörlük lisansı yoktur' : `Teknik direktör ${LIC.find((x) => x[0] === W8.lic)[1]} sahibidir`}; geçmişi: ${PAST.find((x) => x[0] === W8.past)[1].toLocaleLowerCase('tr')}.`),
      h('li', null, h('b', null, 'Madde 3. '), isFree() ? 'İlk teklifler genelde alt liglerden ve küçük kulüplerden gelir; iş ilanları ve teklifler gelen kutusuna düşer.' : club ? `Yönetimin sezon beklentisi kulübe başlarken bildirilecektir.` : 'Kulüp seçildiğinde yönetimin beklentisi eklenecektir.')),
    h('div', { class: 'ct-rep' }, h('span', null, 'Başlangıç itibarı'), h('b', { class: 'num' }, repNow()), h('span', { class: 'ct-rep__bar' }, h('i', { style: { width: `${repNow()}%` } }))),
    h('div', { class: 'ct-sign' }, h('span', { class: ['ct-sig', W8.step === 4 && 'is-ready'] }, W8.step === 4 ? W8.name : ''), h('small', null, 'İmza')));
}

register({ id: 'start', path: 'baslangic', section: '', title: 'Başlangıç', render: startScreen, needsWorld: false, noShell: true });
register({ id: 'wizard', path: 'yeni', section: '', title: 'Yeni kariyer', render: wizard, needsWorld: false, noShell: true });

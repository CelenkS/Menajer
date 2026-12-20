import { initI18n, startDomTranslation } from '../i18n/i18n.js'; // first: sets the language before any module formats text
import '../text/script-lang.js'; // career narrative in the chosen language (before any screen builds text)
// App shell: rail or top navigation, context tabs, always-visible Devam, global search, notifications, shortcuts, theming.
import { h, mount, debounce } from './ds/dom.js';
import { icon, loadSprite } from './ds/icons.js';
import { crest, crestDiv, face, installProfileLinks, kbd, lum, contrast as hexContrast, shade, mixHex, kitPattern } from './ds/ui.js';
import { sheet, toast, installTooltips, topSheet, closeAllSheets } from './ds/overlay.js';
import { fmt, clubShort } from './ds/football.js';
import { initPort, sel, act, on } from './port.js';
import { match, go, back, allScreens } from './router.js';
import './screens/index.js';
import { wizardPending } from './screens/start.js';
import { advancePanel } from './advance.js';

/** Sections: rail/top order, icon, landing hash, context tabs. */
export const SECTIONS = [
  { k: 'home', l: 'Merkez', i: 'home', href: '#/merkez', tabs: [['#/merkez', 'Genel bakış'], ['#/gelen', 'Gelen kutusu', 'unread'], ['#/haberler', 'Haberler'], ['#/takvim', 'Takvim']] },
  { k: 'squad', l: 'Kadro', i: 'squad', href: '#/kadro', tabs: [['#/kadro', 'Oyuncular'], ['#/kadro/dinamik', 'Takım dinamikleri'], ['#/altyapi', 'Altyapı']] },
  { k: 'tactics', l: 'Taktik', i: 'tactic', href: '#/taktik', tabs: [['#/taktik', 'Diziliş ve roller'], ['#/taktik/hucum', 'Top bizdeyken'], ['#/taktik/gecis', 'Geçişler'], ['#/taktik/savunma', 'Top rakipteyken'], ['#/taktik/oyuncu', 'Oyuncu talimatları'], ['#/taktik/duran', 'Duran toplar'], ['#/taktik/rakip', 'Rakip'], ['#/taktik/analiz', 'Analiz'], ['#/taktik/kayitli', 'Kayıtlı']] },
  { k: 'training', l: 'Antrenman', i: 'train', href: '#/antrenman', tabs: [['#/antrenman', 'Haftalık plan'], ['#/antrenman/bireysel', 'Bireysel'], ['#/antrenman/gelisim', 'Gelişim'], ['#/altyapi', 'Altyapı']] },
  { k: 'comps', l: 'Maçlar', i: 'comps', href: '#/maclar', tabs: [['#/maclar', 'Fikstür'], ['#/maclar/lig', 'Puan durumu'], ['#/maclar/kupa', 'Kupa'], ['#/maclar/avrupa', 'Avrupa'], ['#/maclar/katsayi', 'Katsayılar'], ['#/maclar/milli', 'Milli takımlar']] },
  { k: 'transfer', l: 'Transfer', i: 'transfer', href: '#/transfer', tabs: [['#/transfer', 'Transfer merkezi'], ['#/transfer/arama', 'Oyuncu arama'], ['#/transfer/takip', 'Takip listesi'], ['#/transfer/gozlem', 'Gözlem'], ['#/transfer/teklifler', 'Teklifler'], ['#/transfer/son-gun', 'Son gün'], ['#/karsilastir', 'Karşılaştır']] },
  { k: 'club', l: 'Kulüp', i: 'club', href: '#/kulup', tabs: [['#/kulup', 'Genel'], ['#/finans', 'Finans'], ['#/ekip', 'Teknik ekip'], ['#/kulup/tarih', 'Tarih kitabı']] },
  { k: 'career', l: 'Kariyer', i: 'briefcase', href: '#/kariyer', tabs: [['#/kariyer', 'Menajer profili'], ['#/kariyer/isler', 'İş piyasası']] },
];
const MOBILE_TABS = ['home', 'squad', 'tactics', 'transfer'];
/** Sections that need a club: hidden while the manager is out of work ("Boşta başla" or after a sacking). */
const CLUB_SECTIONS = new Set(['squad', 'tactics', 'training', 'transfer', 'club']);
const JOBLESS_TABS = ['home', 'career', 'comps', 'jobs'];
/** Club-only routes outside those sections. */
const CLUB_ROUTES = new Set(['prematch', 'watch', 'result', 'press', 'live']);
/** Routes inside club sections that still make sense (any player's profile). */
const FREE_ROUTES = new Set(['player']);
/** The manager has no club and is not in the middle of the new-career wizard. */
export function jobless() {
  if (!sel || !sel.active?.() || sel.me()?.club) return false;
  const u = sel.unemployed?.();
  return !!(u && u.unemployed) && !wizardPending();
}
const navSections = () => (jobless() ? SECTIONS.filter((s) => !CLUB_SECTIONS.has(s.k)) : SECTIONS);

const state = { current: null, scrollKey: '', devamBusy: false };

// ------------------------------------------------------------------ theming
export function applySettings(st = sel.settings()) {
  const r = document.documentElement;
  r.dataset.theme = st.theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : st.theme;
  const skin = st.skin || 'gece'; if (skin !== 'cini') r.dataset.skin = skin; else delete r.dataset.skin;   // look: typeface + colours (skins.css)
  if (st.cb) r.dataset.cb = 'on'; else delete r.dataset.cb;
  r.dataset.nav = st.nav;
  r.dataset.density = st.density;
  r.style.setProperty('--ui-zoom', String({ m: 1, l: 1.1, xl: 1.22 }[st.text] || 1));
  r.dataset.motion = st.motion === 'off' ? 'off' : 'auto';
  if (st.density === 'compact') r.style.setProperty('--row', '30px'); else r.style.removeProperty('--row');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(r).getPropertyValue('--bg').trim() || '#0E1416');
}
/** CIE76 colour difference between two hex colours (Lab, D65). */
function deltaE(a, b) {
  const lab = (hex) => {
    const [r, g, bl] = String(hex).replace('#', '').match(/../g).map((x) => { const v = parseInt(x, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const X = (r * 0.4124 + g * 0.3576 + bl * 0.1805) / 0.95047, Y = r * 0.2126 + g * 0.7152 + bl * 0.0722, Z = (r * 0.0193 + g * 0.1192 + bl * 0.9505) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  };
  try { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } catch { return 100; }
}
function applyClub() {
  const r = document.documentElement;
  const club = sel.active() ? sel.me().club : null;
  if (!club) { r.style.removeProperty('--club-1'); r.style.removeProperty('--club-2'); r.style.removeProperty('--club-ui'); return; }
  const [c1, c2] = club.colors;
  r.style.setProperty('--club-1', c1); r.style.setProperty('--club-2', c2);
  const dark = r.dataset.theme !== 'light';
  const surf = dark ? 0.012 : 0.95;
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // Own colour must never read as a status colour: too close (ΔE < 15) to warning yellow or negative coral → next choice.
  const st = getComputedStyle(r); const warn = st.getPropertyValue('--warn').trim() || '#F4C744'; const neg = st.getPropertyValue('--neg').trim() || '#FF7D5E';
  const clash = (c) => deltaE(c, warn) < 15 || deltaE(c, neg) < 15;
  const ok = (c) => contrast(lum(c), surf) >= 3 && !clash(c);
  const ui = ok(c1) ? c1 : ok(c2) ? c2 : dark ? '#E9F0EE' : '#0C191B';
  r.style.setProperty('--club-ui', ui);
  // Pitch discs: club-1 fill unless it clashes with a status colour; then club-2 fill with a club-1 ring.
  const disc = clash(c1) ? c2 : c1;
  r.style.setProperty('--club-disc', disc); r.style.setProperty('--club-disc-ring', disc === c1 ? 'transparent' : c1);
  r.style.setProperty('--club-disc-tx', hexContrast(disc, '#0C191B') > hexContrast(disc, '#F4F8F7') ? '#0C191B' : '#F4F8F7'); // by contrast, not a luminance cut (lime kits)
  // Round 3 "Tribün": club deep field for the masthead and club card, ink on it, and the kit pattern from the crest division.
  // deep enough that chalk ink keeps ≥ 5.5:1 even where the masthead grain/pattern lightens it (bright greens, yellows)
  let deep = mixHex(c1, '#0E1416', lum(c1) > 0.35 ? 0.62 : 0.42);
  for (let i = 0; i < 10 && hexContrast(deep, '#F2F5F3') < 6; i++) deep = mixHex(deep, '#0E1416', 0.15);
  r.style.setProperty('--club-deep', deep);
  r.style.setProperty('--club-ink', hexContrast(deep, '#F2F5F3') >= 4.5 ? '#F2F5F3' : '#0E1416');
  let cu = c1; for (let i = 0; i < 8 && hexContrast(cu, dark ? '#151D20' : '#FFFFFF') < 3; i++) cu = shade(cu, dark ? 0.14 : -0.12);
  if (!clash(cu)) r.style.setProperty('--club-ui', cu);
  r.style.setProperty('--kit', kitPattern(c2, crestDiv(club)));
}
/** Masthead pitch-line motif (centre circle and box corner in chalk). */
const MAST_LINES = '<svg class="sh-mast__lines" viewBox="0 0 1200 140" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><g fill="none" stroke="var(--chalk-line)" stroke-width="2"><circle cx="880" cy="70" r="118"/><path d="M880 -60V200"/><circle cx="880" cy="70" r="4" fill="var(--chalk-line)"/><path d="M1220 -10H1090V150H1220"/></g></svg>';
/** League position line for the club card ("Süper Lig, 4. sırada"). */
function leagueLine(me) {
  try { const t = sel.table(me.comp.id); const i = t.findIndex((x) => x.clubId === me.club.id); if (i >= 0 && t.some((x) => x.p > 0 || x.pld > 0 || x.played > 0)) return `${me.comp.name}, ${t[i].pos || i + 1}. sırada`; } catch { /* no table yet */ }
  return me.comp.name;
}

// ------------------------------------------------------------------ shell
const root = () => /** @type {HTMLElement} */ (document.getElementById('app'));
function sectionOf(sc) { return SECTIONS.find((s) => s.k === sc.section); }

function renderShell(sc, hash) {
  const me = sel.me(); const club = me.club;
  const sec = sectionOf(sc);
  const unread = sel.unread();
  const navItem = (s) => h('a', { class: ['sh-nav__i', sec && sec.k === s.k && 'is-on'], href: s.href, 'aria-current': sec && sec.k === s.k ? 'page' : null, 'data-tip': s.l }, icon(s.i), h('span', null, s.l), s.k === 'home' && unread ? h('span', { class: 'sh-nav__n' }, unread) : null);
  const rail = h('aside', { class: 'sh-rail grain', 'aria-label': 'Ana menü' },
    h('a', { class: 'sh-brand', href: '#/merkez', translate: 'no', 'aria-label': 'Futbol Menajer 26: Merkez' }, h('img', { src: 'assets/brand/mark.svg', alt: '', width: 30, height: 30 }), h('span', null, h('b', null, 'Menajer'), h('i', null, '26'))),
    club && h('a', { class: 'sh-club', href: '#/kulup', 'data-tip': club.name }, h('span', { class: 'sh-club__in' }, crest(club, 48), h('span', { class: 'ell' }, h('b', { class: 'ell' }, clubShort(club, 16)), h('small', { class: 'ell' }, leagueLine(me)))), h('span', { class: 'sh-club__st', 'aria-hidden': 'true' }, h('i'), h('i'))),
    h('nav', { class: 'sh-nav' }, navSections().map(navItem)),
    h('div', { class: 'sh-rail__f' },
      h('a', { class: 'sh-me', href: '#/kariyer' }, face(me.person.id, club, 34, me.person.ext?.look || me.person.look || {}), h('span', { class: 'ell' }, h('b', { class: 'ell' }, me.person.name), h('small', null, `Teknik direktör${me.season > 1 ? `, ${me.season}. sezon` : ''}`))),
      h('a', { class: 'k-ibtn', href: '#/ayarlar', 'aria-label': 'Ayarlar', 'data-tip': 'Ayarlar' }, icon('gear'))));

  const topSections = h('nav', { class: 'sh-topnav', 'aria-label': 'Bölümler' }, navSections().map((s) => h('a', { href: s.href, class: sec && sec.k === s.k ? 'is-on' : '', 'aria-current': sec && sec.k === s.k ? 'page' : null }, s.l)));
  const title = typeof sc.title === 'function' ? sc.title(state.current?.params || {}) : sc.title;
  const top = h('header', { class: 'sh-top' },
    h('button', { type: 'button', class: 'k-ibtn sh-back', 'aria-label': 'Geri', 'data-tip': 'Geri (Alt+←)', onclick: back }, icon('back')),
    h('a', { class: 'sh-topbrand', href: '#/merkez', 'aria-label': 'Merkez' }, h('img', { src: 'assets/brand/mark.svg', alt: '', width: 28, height: 28 }), club && crest(club, 26)),
    topSections,
    h('div', { class: 'sh-crumb ell' }, sec && sec.l !== title ? h('span', null, sec.l) : null, h('b', { class: 'ell' }, title)),
    h('button', { type: 'button', class: 'sh-search', onclick: openSearch, 'aria-label': 'Ara: oyuncu, kulüp, kişi' }, icon('search', { size: 18 }), h('span', null, 'Oyuncu, kulüp, kişi ara'), kbd('/')),
    h('button', { type: 'button', class: 'k-ibtn sh-search-i', onclick: openSearch, 'aria-label': 'Ara', 'data-tip': 'Ara (/)' }, icon('search')),
    h('button', { type: 'button', class: 'k-ibtn', onclick: openNotifications, 'aria-label': `Bildirimler${unread ? `: ${unread} okunmamış` : ''}`, 'data-tip': 'Bildirimler' }, icon('bell'), unread ? h('span', { class: 'k-badge k-badge--live' }, unread) : null),
    h('a', { class: 'k-ibtn sh-gear', href: '#/ayarlar', 'aria-label': 'Ayarlar', 'data-tip': 'Ayarlar' }, icon('gear')),
    h('div', { class: 'sh-date' }, h('b', null, fmt.long(sel.date())), h('small', null, fmt.dayName(sel.date()))),
    devamButton(sc, 'top'));

  const tabs = sec ? h('nav', { class: 'sh-tabs', 'aria-label': `${sec.l} alt sayfaları` }, h('div', { class: 'sh-tabs__in' }, sec.tabs.map(([href, l, badge]) => {
    const on = hash.split('?')[0] === href || (href !== sec.href && hash.startsWith(href + '/'));
    return h('a', { href, class: on ? 'is-on' : '', 'aria-current': on ? 'page' : null }, l, badge === 'unread' && unread ? h('span', { class: 'sh-tabs__n' }, unread) : null);
  })), h('button', { type: 'button', class: 'sh-save', onclick: async () => { const r = await act.save(); toast(r?.msg || 'Kariyer kaydedildi', { tone: r && r.ok === false ? 'neg' : '' }); } }, icon('save', { size: 16 }), h('span', null, 'Kaydet'))) : h('nav', { class: 'sh-tabs sh-tabs--empty' });

  const MT = jobless() ? JOBLESS_TABS : MOBILE_TABS;
  const more = navSections().filter((s) => !MT.includes(s.k));
  const tab = (k) => { if (k === 'jobs') { const on = hash.startsWith('#/kariyer/isler'); return h('a', { href: '#/kariyer/isler', class: on ? 'is-on' : '', 'aria-current': on ? 'page' : null }, icon('scout'), h('span', null, 'İş piyasası')); }
    const s = SECTIONS.find((x) => x.k === k); return h('a', { href: s.href, class: sec && sec.k === k ? 'is-on' : '', 'aria-current': sec && sec.k === k ? 'page' : null }, icon(s.i), h('span', null, s.l)); };
  // Phone: Merkez, Kadro, [Devam], Taktik, Transfer. The other sections open from the menu button in the top bar.
  const bot = h('nav', { class: 'sh-bot', 'aria-label': 'Ana menü' }, tab(MT[0]), tab(MT[1]), devamButton(sc, 'bot'), tab(MT[2]), tab(MT[3]));
  top.insertBefore(h('button', { type: 'button', class: ['k-ibtn', 'sh-more', more.some((s) => sec && s.k === sec.k) && 'is-on'], 'aria-label': 'Diğer bölümler', 'data-tip': 'Diğer bölümler', onclick: () => openMore(more) }, icon('menu')), top.firstChild);
  return { rail, top, tabs, bot };
}

/** The Devam button: always visible, says what comes next. */
function devamButton(sc, where) {
  const custom = sc.devam ? sc.devam(state.current?.params || {}) : null;
  const ne = sel.nextEvent();
  let sub = '';
  if (custom) sub = custom.sub || '';
  else if (ne.kind === 'match') { const f = ne.fixture; const meId = sel.me().club.id; const opp = sel.club(f.home === meId ? f.away : f.home); sub = f.date === sel.date() ? `Bugün: ${clubShort(opp)}` : `${fmt.day3(f.date)} ${fmt.dm(f.date)}, ${clubShort(opp)} (${f.home === meId ? 'İ' : 'D'})`; }
  else if (ne.kind === 'offer') sub = 'Bekleyen teklif';
  else sub = fmt.dm(ne.date);
  const label = custom ? custom.label : ne.kind === 'match' && ne.fixture.date === sel.date() ? 'Maç günü' : 'Devam';
  // Phone bar: a short date only, never truncated ("9 Ağu", "Bugün").
  const nd = ne.kind === 'match' ? ne.fixture.date : ne.date;
  const botSub = custom ? '' : nd ? (nd === sel.date() ? 'Bugün' : fmt.dm(nd)) : '';
  return h('button', { type: 'button', class: ['sh-devam', `sh-devam--${where}`, ne.kind === 'match' && ne.fixture.date === sel.date() && 'is-match'], 'aria-keyshortcuts': 'Space', 'data-tip': where === 'bot' ? null : 'Devam (Boşluk)',
    onclick: () => (custom ? custom.run() : devam()), id: where === 'top' ? 'devam' : null, 'aria-label': `${label}${sub ? `, ${sub}` : ''}` },
    h('span', { class: 'sh-devam__l' }, label, where === 'bot' ? null : icon('next', { size: 18 })), h('small', { class: where === 'bot' ? null : 'ell' }, where === 'bot' ? botSub : sub));
}

/** Run a heavy synchronous step after the busy indicator has painted. */
export async function busy(label, fn, o = {}) {
  if (o.progress && o.panel !== false && sel.active?.() !== false) return busyPanel(label, fn);
  const txt = h('span', null, label);
  const bar = o.progress ? h('i', { class: 'sh-busy__bar', 'aria-hidden': 'true' }) : null;
  const el = h('div', { class: ['sh-busy', bar && 'has-bar'], role: 'status', 'aria-live': 'polite' }, h('span', { class: 'sh-busy__sp', 'aria-hidden': 'true' }), txt, bar);
  document.body.append(el);
  document.documentElement.dataset.busy = '1';
  const btns = o.progress ? [...document.querySelectorAll('.sh-devam')] : [];
  btns.forEach((b) => { b.classList.add('is-running'); b.setAttribute('aria-busy', 'true'); b.style.setProperty('--p', '0'); });
  // Game port: 'progress' {days, maxDays, label}; the text keeps the screen-reader update to the date only.
  const off = o.progress ? on((topic, d) => {
    if (topic !== 'progress' || !d) return;
    const p = d.maxDays ? Math.min(1, (d.days || 0) / d.maxDays) : 0;
    txt.textContent = d.label ? `${label}: ${d.label}` : label;
    bar?.style.setProperty('--p', String(p));
    btns.forEach((b) => b.style.setProperty('--p', String(p)));
  }) : () => {};
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
  try { return await fn(); } finally {
    off(); el.remove(); delete document.documentElement.dataset.busy;
    btns.forEach((b) => { b.classList.remove('is-running'); b.removeAttribute('aria-busy'); b.style.removeProperty('--p'); });
  }
}
/** Devam with the calendar panel (src/ui/advance.js): the strip ticks forward as the port reports progress. */
async function busyPanel(label, fn) {
  const pnl = advancePanel(label);
  document.documentElement.dataset.busy = '1';
  const btns = [...document.querySelectorAll('.sh-devam')];
  btns.forEach((b) => { b.classList.add('is-running'); b.setAttribute('aria-busy', 'true'); b.style.setProperty('--p', '0'); });
  const off = on((topic, d) => {
    if (topic !== 'progress' || !d || (d.kind && d.kind !== 'days')) return;
    pnl.update(d);
    const p = d.maxDays ? Math.min(1, (d.days || 0) / d.maxDays) : 0;
    btns.forEach((b) => b.style.setProperty('--p', String(p)));
  });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
  try { return await fn(); } finally {
    off(); pnl.close(); delete document.documentElement.dataset.busy;
    btns.forEach((b) => { b.classList.remove('is-running'); b.removeAttribute('aria-busy'); b.style.removeProperty('--p'); });
  }
}
/** Continue loop. Stops only for things that need the user. */
export async function devam(o = {}) {
  if (state.devamBusy) return;
  state.devamBusy = true;
  try {
    const before = new Set((sel.me()?.club?.squad || []).map(Number));
    const r = await busy('Günler ilerliyor', () => act.cont({ maxDays: 21, ...o }), { progress: true });
    // A transfer that completed while days ran gets its signing reveal (youth promotions are not signings).
    const arrived = (sel.me()?.club?.squad || []).map(Number).filter((id) => !before.has(id) && sel.playerRaw?.(id)?.youth !== true);
    if (before.size && arrived.length) import('./screens/transfer.js').then((m) => m.reveal?.(arrived[0])).catch(() => {});
    if (r.stop === 'onboarding') return onboardingSheet();
    // Deadline day stops Devam: the day is played hour by hour on its own screen.
    const dd = sel.deadline?.(); if (dd && dd.date === sel.date() && !dd.closed && r.stop !== 'match') { if (r.mail?.id) act.markRead?.(r.mail.id); return go('#/transfer/son-gun'); }
    if (r.stop === 'match' && r.fixture) return go(`#/mac/${r.fixture.id}`);
    // The league season closed while days ran: the season review comes first (awards, board verdict, new season).
    if (r.stop !== 'match' && sel.reviewPending?.() != null) return go('#/sezon-sonu');
    if (r.stop === 'offer' && r.offer) { const m = sel.inbox().find((x) => x.offerId === r.offer.id || x.refs?.offerId === r.offer.id); toast('Transfer teklifine yanıt bekleniyor', { tone: 'warn' }); return go(m ? `#/gelen/${m.id}` : '#/transfer/teklifler'); }
    if (r.mail) return go(`#/gelen/${r.mail.id}`);
    toast(`${fmt.long(sel.date())}`);
  } finally { state.devamBusy = false; }
}
function onboardingSheet() {
  const ob = sel.onboarding();
  const steps = [['squad', 'Kadroyu tanı', 'Oyuncuların gücü, kondisyonu ve sözleşmeleri', '#/kadro'], ['tactics', 'Taktiği kur', 'Diziliş, roller ve ilk 11', '#/taktik'], ['training', 'Antrenmanı planla', 'Haftalık program ve yoğunluk', '#/antrenman']];
  const sh = sheet({ title: 'Sezona hazırlık', size: 's' },
    h('p', { class: 'k-sh__p' }, 'İlk haftayı başlatmadan önce bu adımlara bakmanı öneririz. Her biri birkaç dakika sürer.'),
    h('ol', { class: 'sh-ob' }, steps.map(([k, t, d, href], i) => h('li', { class: ob[k] ? 'is-done' : '' }, h('span', { class: 'sh-ob__n' }, ob[k] ? icon('check', { size: 16 }) : String(i + 1)),
      h('a', { href, onclick: () => sh.close() }, h('b', null, t), h('small', null, d))))),
    h('div', { class: 'k-sh__f' },
      h('button', { type: 'button', class: 'k-btn k-btn--ghost', onclick: () => { act.skipOnboarding(); sh.close(); toast('Yardımcın kalan adımları üstlendi'); devam(); } }, h('span', null, 'Yardımcıma bırak')),
      h('button', { type: 'button', class: 'k-btn k-btn--pri', onclick: async () => { sh.close(); state.devamBusy = true; try { await busy('Günler ilerliyor', () => act.cont({ ignoreOnboarding: true, maxDays: 21 }), { progress: true }); } finally { state.devamBusy = false; } afterForcedContinue(); } }, h('span', null, 'Yine de devam et'))));
}
function afterForcedContinue() { const ne = sel.nextEvent(); if (ne.kind === 'match' && ne.fixture.date === sel.date()) go(`#/mac/${ne.fixture.id}`); else rerender(); }

function openMore(list) {
  const sh = sheet({ title: 'Menü', size: 's' }, h('nav', { class: 'sh-more' }, list.map((s) => h('a', { href: s.href, onclick: () => sh.close() }, icon(s.i), h('span', null, s.l))),
    h('a', { href: '#/gelen', onclick: () => sh.close() }, icon('mail'), h('span', null, 'Gelen kutusu')), h('a', { href: '#/ayarlar', onclick: () => sh.close() }, icon('gear'), h('span', null, 'Ayarlar')),
    h('a', { href: '#/lisanslar', onclick: () => sh.close() }, icon('doc'), h('span', null, 'Veri ve lisanslar'))));
}

// ------------------------------------------------------------------ global search
function openSearch() {
  if (!sel.active()) return;
  const input = h('input', { class: 'k-in sh-q', type: 'search', placeholder: 'Oyuncu, kulüp ya da kişi adı', 'aria-label': 'Ara', autofocus: true, autocomplete: 'off' });
  const list = h('div', { class: 'sh-qr', role: 'listbox' });
  const sh = sheet({ title: 'Ara', size: 'm', cls: 'sh-qsheet' }, input, list,
    h('p', { class: 't-xs sh-qhelp' }, kbd('↑'), kbd('↓'), ' seç, ', kbd('Enter'), ' aç, ', kbd('Esc'), ' kapat. Ayrıntılı oyuncu araması için ', h('a', { href: '#/transfer/arama', class: 'acc', onclick: () => sh.close() }, 'Oyuncu arama'), '.'));
  let items = [], sel_i = 0;
  const run = () => {
    const q = input.value.trim().toLocaleLowerCase('tr');
    items = [];
    if (q.length >= 2) {
      const W = sel.world();
      for (const c of sel.clubs()) if (c.name.toLocaleLowerCase('tr').includes(q)) items.push({ k: 'club', href: `#/kulupler/${c.id}`, n: c.name, d: `${sel.comp(c.compId).name}, ${c.city}`, node: crest(c, 26) });
      for (const id in W.players) { const p = W.players[id]; if (p.name.toLocaleLowerCase('tr').includes(q)) { const c = p.clubId ? sel.club(p.clubId) : null; items.push({ k: 'player', href: `#/oyuncu/${p.id}`, n: p.name, d: `${c ? c.name : 'Serbest'}, ${p.pos[0]}`, node: face(p, c, 26) }); } if (items.length > 40) break; }
      for (const id in W.people) { const p = W.people[id]; if (p.name.toLocaleLowerCase('tr').includes(q)) { const c = p.clubId ? sel.club(p.clubId) : null; items.push({ k: 'person', href: p.role === 'manager' && c ? `#/kulupler/${c.id}` : '#/ekip', n: p.name, d: `${ROLE_TR[p.role] || p.role}${c ? `, ${clubShort(c)}` : ''}`, node: face(p.id, null, 26) }); } }
    }
    items = items.slice(0, 30); sel_i = 0;
    mount(list, items.length ? items.map((it, i) => h('a', { href: it.href, role: 'option', class: i === sel_i ? 'is-on' : '', 'aria-selected': String(i === sel_i), onclick: () => sh.close() }, it.node, h('span', { class: 'ell' }, h('b', null, it.n), h('small', null, it.d)), h('span', { class: 'k-tag k-tag--mu' }, { club: 'Kulüp', player: 'Oyuncu', person: 'Kişi' }[it.k])))
      : h('p', { class: 'mu sh-qempty' }, q.length < 2 ? 'Aramak için en az iki harf yaz.' : `"${input.value}" için sonuç yok. Adın bir kısmını yazmayı dene.`));
  };
  input.addEventListener('input', debounce(run, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { sel_i = Math.max(0, Math.min(items.length - 1, sel_i + (e.key === 'ArrowDown' ? 1 : -1))); [...list.children].forEach((c, i) => { c.classList.toggle('is-on', i === sel_i); c.setAttribute('aria-selected', String(i === sel_i)); if (i === sel_i) c.scrollIntoView({ block: 'nearest' }); }); e.preventDefault(); }
    if (e.key === 'Enter' && items[sel_i]) { go(items[sel_i].href); sh.close(); }
  });
  run();
}
export const ROLE_TR = { manager: 'Teknik direktör', assistant: 'Yardımcı antrenör', coach: 'Antrenör', gkcoach: 'Kaleci antrenörü', setpiece: 'Duran top antrenörü', fitness: 'Kondisyoner', physio: 'Fizyoterapist', scout: 'Gözlemci', analyst: 'Analist', dof: 'Sportif direktör', chairman: 'Başkan', agent: 'Menajer', youth: 'Altyapı sorumlusu' };

function openNotifications() {
  const items = sel.inbox().slice(0, 12);
  const sh = sheet({ title: 'Bildirimler', size: 'm', side: false, actions: h('button', { type: 'button', class: 'k-btn k-btn--quiet k-btn--s', onclick: () => { act.markAllRead(); sh.close(); } }, h('span', null, 'Tümünü okundu say')) },
    items.length ? h('ul', { class: 'sh-notes' }, items.map((m) => h('li', { class: m.read ? '' : 'is-new' }, h('a', { href: `#/gelen/${m.id}`, onclick: () => sh.close() }, h('span', { class: 'sh-notes__d' }), h('span', { class: 'ell' }, h('b', { class: 'ell' }, m.subject), h('small', null, `${m.from}, ${fmt.dm(m.date)}`)), m.important ? h('span', { class: 'k-tag k-tag--warn' }, 'Yanıt bekliyor') : null))))
      : h('p', { class: 'mu' }, 'Yeni bildirim yok.'));
}

// ------------------------------------------------------------------ keyboard
function shortcutsHelp() {
  const rows = [['Boşluk', 'Devam (yazı alanında değilken)'], ['/', 'Ara'], ['Ctrl K', 'Ara'], ['Alt ←', 'Geri'], ['Esc', 'Pencereyi kapat'], ['Alt 1–8', 'Bölümler: Merkez, Kadro, Taktik, Antrenman, Maçlar, Transfer, Kulüp, Kariyer'], ['?', 'Bu liste']];
  sheet({ title: 'Klavye kısayolları', size: 's' }, h('dl', { class: 'sh-keys' }, rows.map(([k, d]) => h('div', null, h('dt', null, k.split(' ').map((x) => kbd(x))), h('dd', null, d)))));
}
function installKeys() {
  document.addEventListener('keydown', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const typing = t.closest('input,textarea,select,[contenteditable=true]');
    if (e.key === ' ' && !typing && !t.closest('button,a,[role=radio],summary') && !topSheet() && sel.active() && document.getElementById('devam')) { e.preventDefault(); document.getElementById('devam').click(); return; }
    if (typing) return;
    if ((e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) && sel.active()) { e.preventDefault(); openSearch(); return; }
    if (e.key === '?' && !topSheet()) { shortcutsHelp(); return; }
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); return; }
    if (e.altKey && /^[1-8]$/.test(e.key) && sel.active()) { e.preventDefault(); go(SECTIONS[+e.key - 1].href); }
  });
}

// ------------------------------------------------------------------ masthead
/**
 * The club band at the top of every shell screen: the screen's own page head (title, sub, KPIs, actions) moves into it,
 * with the club crest, the kit pattern, a chalk pitch-line motif and the context tabs. Screens without a page head get the tab strip only.
 * @param {any} sc @param {Node} body @param {HTMLElement} tabs
 */
function masthead(sc, body, tabs) {
  const club = sel.me()?.club;
  const ph = body instanceof Element ? body.querySelector('.k-ph') : null;
  const own = ph && !ph.closest('.k-pn,.k-sh,[data-sheet-screen]') ? ph : null;
  tabs.classList.add('sh-mast__tabs');
  if (!own) return h('header', { class: ['sh-mast', 'sh-mast--c', 'grain'] }, h('div', { class: 'sh-mast__kit' }), tabs);
  own.remove();
  const t = own.querySelector('.k-ph__tx'); const kp = own.querySelector('.k-kpis'); const ac = own.querySelector('.k-ph__act');
  t?.querySelector('h1')?.classList.replace('t-d2', 'sh-mast__h');
  const me = sel.me(); const wm = club ? h('div', { class: 'sh-mast__wm', 'aria-hidden': 'true' }, crest(club, 300)) : null;
  const lines = h('div', { class: 'sh-mast__l', 'aria-hidden': 'true' }); lines.innerHTML = MAST_LINES;
  const act = ac ? h('div', { class: 'sh-mast__act' }, ...ac.childNodes) : null;
  return h('header', { class: ['sh-mast', 'grain'], 'data-screen': sc.id },
    h('div', { class: 'sh-mast__kit' }), lines, wm,
    h('div', { class: 'sh-mast__row' }, h('span', { class: ['sh-mast__crest', !club && 'is-face'] }, club ? crest(club, 66) : face(me.person.id, null, 66, me.person.ext?.look || me.person.look || {})), h('div', { class: 'sh-mast__tx' }, ...(t ? t.childNodes : [])), kp, act),
    tabs);
}

// ------------------------------------------------------------------ render loop
export function rerender() { render(false); }
function render(isNav) {
  const hash = location.hash || '';
  const m = match(hash);
  const app = root();
  if (!m) { go(sel.active() ? '#/merkez' : '#/baslangic'); return; }
  if (m.sc.needsWorld !== false && !sel.active()) { go('#/baslangic'); return; }
  // A world built in the wizard but not yet signed has no club: only the wizard and the start screen make sense then.
  if (m.sc.needsWorld !== false && !sel.me()?.club) {
    if (!jobless()) { go('#/yeni'); return; }
    // out of work: the club screens have nothing to show; send them home (the hub explains the job hunt)
    if ((CLUB_SECTIONS.has(m.sc.section) && !FREE_ROUTES.has(m.sc.id)) || CLUB_ROUTES.has(m.sc.id)) { go('#/merkez'); return; }
  }
  state.current = m;
  const ctx = { inSheet: false, nav: go };
  let body;
  try { body = m.sc.render(m.params, { ...ctx, query: m.query }); } catch (err) { console.error(err); body = h('div', { class: 'k-empty' }, h('p', { class: 'k-empty__t' }, 'Bu ekran açılamadı'), h('p', { class: 'k-empty__x' }, String(err && err.message || err), h('br'), h('small', { class: 'mu' }, String(err?.stack || '').split('\n').slice(1, 3).map((l) => l.trim().replace(/^at\s+/, '').replace(/https?:\/\/[^/]+\/[^ )]*?\/src\//, 'src/')).join('  ·  '))), h('a', { class: 'k-btn k-btn--sec', href: '#/merkez' }, h('span', null, 'Merkeze dön'))); }
  if (m.sc.onboarding) act.visit(m.sc.onboarding);
  if (sel.active() && sel.me()?.club) import('./screens/progress.js').then((x) => x.recordProgress()).catch(() => {});
  const main = document.getElementById('main');
  const keepScroll = !isNav && main && state.scrollKey === hash ? main.scrollTop : 0;
  const bare = typeof m.sc.noShell === 'function' ? m.sc.noShell() : m.sc.noShell;
  if (bare) { app.className = 'sh sh--bare'; mount(app, h('main', { id: 'main', class: 'sh-main sh-main--bare', tabindex: -1 }, body)); }
  else {
    const { rail, top, tabs, bot } = renderShell(m.sc, hash);
    app.className = 'sh';
    mount(app, rail, top, h('main', { id: 'main', class: 'sh-main', tabindex: -1 }, masthead(m.sc, body, tabs), h('div', { class: 'sh-page', 'data-screen': m.sc.id }, body)), bot);
  }
  const t = typeof m.sc.title === 'function' ? m.sc.title(m.params) : m.sc.title;
  document.title = `${t} | Futbol Menajer 26`;
  const nm = document.getElementById('main');
  if (keepScroll) nm.scrollTop = keepScroll; else if (isNav) { nm.scrollTop = 0; nm.focus({ preventScroll: true }); }
  revealTab();
  state.scrollKey = hash;
}

/** Keep the current sub-page tab in view when the strip scrolls (phone/tablet: 'Rakip' was off-screen to the right). */
function revealTab() {
  const strip = /** @type {HTMLElement|null} */ (document.querySelector('.sh-tabs')); const on = strip?.querySelector('a.is-on');
  if (!strip) return;
  const edge = () => { const max = strip.scrollWidth - strip.clientWidth; strip.classList.toggle('is-sl', strip.scrollLeft > 4); strip.classList.toggle('is-sr', max > 4 && strip.scrollLeft < max - 4); };
  strip.addEventListener('scroll', edge, { passive: true }); requestAnimationFrame(edge);
  if (!on || strip.scrollWidth <= strip.clientWidth + 2) return;
  const a = on.getBoundingClientRect(), b = strip.getBoundingClientRect();
  if (a.left >= b.left + 8 && a.right <= b.right - 32) return;
  strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2; edge();
}

// ------------------------------------------------------------------ boot
async function boot() {
  const [meta] = await Promise.all([initPort(), loadSprite(), initI18n()]);
  act.storageKind?.().then((k) => { if (k === 'memory') toast('Bu tarayıcı kalıcı kayda izin vermiyor; kariyer kapatınca kaybolabilir. Gizli pencere kullanma ya da Ayarlar > Kariyer yedeği ile dosyaya kaydet.', { tone: 'neg', ms: 12000 }); }).catch(() => {});
  startDomTranslation();
  document.documentElement.dataset.port = meta.kind;
  applySettings();
  installTooltips(); installProfileLinks(go);
  // never lose the days played since the last autosave: save when the app goes to the background or closes
  const flush = () => { try { act.saveIfDirty?.(); } catch { /* ignore */ } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
  installKeys();
  import('../audio/director.js').then((m) => m.installAudio({ sel, act, on })).catch((e) => console.warn('Ses yüklenemedi', e)); // music + settings → audio
  on((topic) => {
    if (topic === 'settings') { applySettings(); applyClub(); rerender(); }
    else if (topic === 'world' || topic === 'careers') { applyClub(); scheduleRender(); }
  });
  window.addEventListener('hashchange', () => { closeAllSheets(); render(true); });
  window.addEventListener('k-rerender', () => refreshSheets());
  document.addEventListener('k-cols', () => refreshSheets());
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => applySettings());
  if (!location.hash) location.hash = '#/baslangic';
  applyClub();
  render(true);
  document.documentElement.classList.add('is-ready');
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
let raf = 0;
function scheduleRender() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!document.querySelector('.k-shw')) render(false); else refreshSheets(); }); }
/** Sheets that host screens re-render themselves; shell behind them updates too. */
function refreshSheets() { render(false); for (const el of document.querySelectorAll('[data-sheet-screen]')) el.dispatchEvent(new CustomEvent('k-refresh')); }

window.addEventListener('error', (e) => console.error('UI hata:', e.message));
boot();

export { allScreens };

// every club crest opens the club's page (unless it already sits inside a link or a button)
document.addEventListener('click', (e) => {
  const t = e.target instanceof Element ? e.target.closest('[data-club]') : null;
  if (!t || t.closest('a,button,[role=button],label')) return;
  location.hash = `#/kulupler/${t.getAttribute('data-club')}`;
});


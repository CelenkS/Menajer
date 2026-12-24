import { initI18n, startDomTranslation, tl, tx } from '../i18n/i18n.js'; // first: sets the language before any module formats text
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
import { advancePanel, nextKeyDate } from './advance.js';
import { runAdvance, ADV_PACE } from './advance-run.js';
import { openCalendar } from './calendar.js';
import { themeToggle } from './theme-toggle.js';

/** Sections: rail/top order, icon, landing hash, context tabs. */
export const SECTIONS = [
  { k: 'home', l: 'Merkez', i: 'home', href: '#/merkez', tabs: [['#/merkez', 'Genel bakış'], ['#/gelen', 'Gelen kutusu', 'unread'], ['#/haberler', 'Haberler'], ['#/takvim', 'Takvim']] },
  { k: 'squad', l: 'Kadro', i: 'squad', href: '#/kadro', tabs: [['#/kadro', 'Oyuncular'], ['#/kadro/dinamik', 'Takım dinamikleri'], ['#/altyapi', 'Altyapı']] },
  { k: 'tactics', l: 'Taktik', i: 'tactic', href: '#/taktik', tabs: [['#/taktik', 'Diziliş ve roller'], ['#/taktik/hucum', 'Takım talimatları', null, ['#/taktik/gecis', '#/taktik/savunma', '#/taktik/talimat']], ['#/taktik/oyuncu', 'Oyuncu talimatları'], ['#/taktik/duran', 'Duran toplar'], ['#/taktik/rakip', 'Rakip raporu'], ['#/taktik/analiz', 'Analiz'], ['#/taktik/kayitli', 'Kayıtlı planlar']] },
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

const state = { current: null, scrollKey: '', devamBusy: false, scrollMem: {}, adv: null, renderDue: false, goal: null, pageMem: {}, histIdx: 0, histSeq: 0 };
/** A "Şu güne git" target that a match (or a decision) interrupted: Devam carries on to it. Null when none is pending. */
function pendingGoal() {
  const g = state.goal; if (!g) return null;
  if (!sel.active?.() || !g.until || g.until <= sel.date()) { state.goal = null; return null; }
  return g;
}

// ------------------------------------------------------------------ theming
export function applySettings(st = sel.settings()) {
  const r = document.documentElement;
  r.dataset.theme = st.theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : st.theme;
  const skin = st.skin || 'stad'; if (skin !== 'cini') r.dataset.skin = skin; else delete r.dataset.skin;   // look: typeface + colours (skins.css)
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
/** English ordinal (1st, 2nd, 3rd, 11th, 22nd). */
const enOrd = (n) => `${n}${(n % 100 >= 11 && n % 100 <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
/** League position line for the club card ("Süper Lig, 4. sırada"). */
function leagueLine(me) {
  try { const t = sel.table(me.comp.id); const i = t.findIndex((x) => x.clubId === me.club.id); if (i >= 0 && t.some((x) => x.p > 0 || x.pld > 0 || x.played > 0)) { const n = t[i].pos || i + 1; return tl('{c}, {n}. sırada', '{o}, {c}', { c: tx(me.comp.name), n, o: enOrd(n) }); } } catch { /* no table yet */ }
  return me.comp.name;
}

// ------------------------------------------------------------------ shell
const root = () => /** @type {HTMLElement} */ (document.getElementById('app'));
function sectionOf(sc) { return SECTIONS.find((s) => s.k === sc.section); }

/** Left menu: grouped like a staff room's day (Oyun, Takım, Rekabet, Piyasa, Kulüp, Kariyer). Each item is one landing hash;
 * `sec` ties it to a SECTIONS entry (sub-tabs), `on` lists extra hash prefixes that light it up. */
export const NAV = [
  { g: 'Oyun', items: [{ k: 'home', l: 'Merkez', i: 'home', href: '#/merkez', on: ['#/haberler'] }, { k: 'inbox', l: 'Gelen kutusu', i: 'mail', href: '#/gelen', badge: 'unread' }, { k: 'cal', l: 'Takvim', i: 'calendar', href: '#/takvim' }] },
  { g: 'Takım', club: true, items: [{ k: 'squad', l: 'Kadro', i: 'squad', href: '#/kadro', on: ['#/oyuncu', '#/karsilastir'] }, { k: 'tactics', l: 'Taktik', i: 'tactic', href: '#/taktik' }, { k: 'training', l: 'Antrenman', i: 'train', href: '#/antrenman' }, { k: 'youth', l: tl('Gelişim ve altyapı', 'Youth development'), i: 'chart', href: '#/altyapi' }] },
  { g: 'Rekabet', items: [{ k: 'comps', l: 'Maçlar', i: 'whistle', href: '#/maclar', on: ['#/mac/', '#/kulupler'] }, { k: 'table', l: 'Puan durumu', i: 'comps', href: '#/maclar/lig' }] },
  { g: 'Piyasa', club: true, items: [{ k: 'transfer', l: 'Transfer', i: 'transfer', href: '#/transfer' }, { k: 'scout', l: 'Gözlem', i: 'scout', href: '#/transfer/gozlem' }] },
  { g: 'Kulüp', club: true, items: [{ k: 'club', l: 'Kulüp', i: 'club', href: '#/kulup', on: ['#/sezon'] }, { k: 'fin', l: 'Finans', i: 'euro', href: '#/finans' }, { k: 'staff', l: 'Teknik ekip', i: 'staff', href: '#/ekip' }] },
  { g: 'Kariyer', items: [{ k: 'career', l: 'Menajer', i: 'briefcase', href: '#/kariyer' }, { k: 'jobs', l: 'İş piyasası', i: 'scout', href: '#/kariyer/isler' }] },
];
/** The menu item a hash belongs to: exact landing hash first, then the longest prefix, then the screen's section landing. */
function navItemFor(hash, sc) {
  const path = hash.split('?')[0]; const all = NAV.flatMap((g) => g.items);
  let best = all.find((it) => it.href === path); if (best) return best;
  let len = 0;
  for (const it of all) for (const pre of [it.href, ...(it.on || [])]) if (path.startsWith(pre + (pre.endsWith('/') ? '' : '/')) && pre.length > len && !(it.k === 'table' && sc.section !== 'comps')) { best = it; len = pre.length; }
  if (best) return best;
  const sec = sectionOf(sc); return sec ? all.find((it) => it.href === sec.href) || null : null;
}
const navGroups = () => (jobless() ? NAV.filter((g) => !g.club) : NAV);

function renderShell(sc, hash) {
  const me = sel.me(); const club = me.club;
  // jobless on a free route inside a club section (a player profile): no club tabs or crumb to dead pages
  const sec0 = sectionOf(sc);
  const sec = sec0 && jobless() && CLUB_SECTIONS.has(sec0.k) ? { ...sec0, l: '', tabs: [] } : sec0;
  const unread = sel.unread();
  const cur = navItemFor(hash, sc);
  const navItem = (it) => h('a', { class: ['sh-nav__i', cur && cur.k === it.k && 'is-on'], href: it.href, 'aria-current': cur && cur.k === it.k ? 'page' : null, 'data-tip': it.l },
    icon(it.i, { size: 18 }), h('span', { class: 'ell' }, it.l), it.badge === 'unread' && unread ? h('span', { class: 'sh-nav__n' }, unread) : null);
  const rail = h('aside', { class: 'sh-rail', 'aria-label': 'Ana menü' },
    h('a', { class: 'sh-brand', href: '#/merkez', translate: 'no', 'aria-label': 'Futbol Menajer 26: Merkez' }, h('i', { class: 'sh-brand__m', 'aria-hidden': 'true' }), h('b', null, 'MENAJER'), h('span', null, '26')),
    club && h('a', { class: 'sh-club', href: '#/kulup', 'data-tip': club.name }, crest(club, 34), h('span', { class: 'sh-club__t' }, h('b', { class: 'ell' }, clubShort(club, 22)), h('small', { class: 'ell' }, leagueLine(me))), h('span', { class: 'sh-club__kit', 'aria-hidden': 'true' })),
    h('nav', { class: 'sh-nav' }, navGroups().map((g) => h('div', { class: 'sh-nav__g' }, h('p', { class: 'sh-nav__gh' }, g.g), g.items.map(navItem)))),
    h('div', { class: 'sh-rail__f' },
      h('a', { class: 'sh-me', href: '#/kariyer' }, face(me.person.id, club, 28, me.person.ext?.look || me.person.look || {}), h('span', { class: 'ell' }, h('b', { class: 'ell' }, me.person.name), h('small', null, `Teknik direktör${me.season > 1 ? `, ${me.season}. sezon` : ''}`))),
      h('a', { class: 'k-ibtn', href: '#/ayarlar', 'aria-label': 'Ayarlar', 'data-tip': 'Ayarlar' }, icon('gear', { size: 18 }))));

  const title0 = typeof sc.title === 'function' ? sc.title(state.current?.params || {}) : sc.title;
  // Stad: the header carries the page name (the menu item on its landing page) under a gold eyebrow line
  const stad = document.documentElement.dataset.skin === 'stad';
  const landing = cur && cur.href === hash.split('?')[0];
  const title = stad && landing ? cur.l : title0;
  const grp = cur ? NAV.find((g) => g.items.includes(cur)) : null;
  const crumbHead = stad ? (sc.id === 'home' ? homeEyebrow() : [grp && grp.g !== cur.l ? grp.g : '', cur && cur.l !== title ? cur.l : ''].filter(Boolean).map((x) => tx(x)).join(' · ') || (sec && sec.l !== title ? sec.l : ''))
    : cur && cur.l !== title ? cur.l : sec && sec.l && sec.l !== title ? sec.l : '';
  const top = h('header', { class: 'sh-top' },
    h('button', { type: 'button', class: 'k-ibtn sh-more', 'aria-label': 'Menü', 'data-tip': 'Menü', onclick: () => openMore() }, icon('menu')),
    h('button', { type: 'button', class: 'k-ibtn sh-back', 'aria-label': 'Geri', 'data-tip': 'Geri (Alt+←)', onclick: back }, icon('back')),
    h('button', { type: 'button', class: 'k-ibtn sh-fwd', 'aria-label': 'İleri', 'data-tip': 'İleri (Alt+→)', onclick: () => history.forward() }, icon('next')),
    h('div', { class: 'sh-crumb ell' }, crumbHead ? h('span', null, crumbHead) : null, h(stad ? 'h1' : 'b', { class: 'ell sh-crumb__t', 'data-len': titleLen(title) }, title)),
    h('button', { type: 'button', class: 'sh-search', onclick: openSearch, 'aria-label': 'Ara: oyuncu, kulüp, kişi' }, icon('search', { size: 16 }), h('span', null, 'Oyuncu, kulüp, kişi ara'), kbd('/')),
    h('button', { type: 'button', class: 'k-ibtn sh-search-i', onclick: openSearch, 'aria-label': 'Ara', 'data-tip': 'Ara (/)' }, icon('search')),
    h('button', { type: 'button', class: 'k-ibtn sh-bell', onclick: openNotifications, 'aria-label': `Bildirimler${unread ? `: ${unread} okunmamış` : ''}`, 'data-tip': 'Bildirimler' }, icon('bell'), unread ? h('span', { class: 'k-badge k-badge--live' }, unread) : null),
    themeToggle(),
    h('button', { type: 'button', class: 'sh-date', onclick: () => openCalendar(), 'aria-label': tl('{d}, {w}: takvimi aç', '{d}, {w}: open the calendar', { d: fmt.long(sel.date()), w: fmt.dayName(sel.date()) }), 'data-tip': 'Takvim' }, h('b', { class: 'sh-date__l' }, fmt.long(sel.date())), h('b', { class: 'sh-date__s' }, fmt.dm(sel.date())), h('small', null, fmt.dayName(sel.date()))),
    devamButton(sc, 'top'));

  const tabs = sec && sec.tabs.length ? h('nav', { class: 'sh-tabs', 'aria-label': `${sec.l} alt sayfaları` }, h('div', { class: 'sh-tabs__in' }, sec.tabs.map(([href, l, badge, also]) => {
    const h0 = hash.split('?')[0];
    const on = h0 === href || (href !== sec.href && hash.startsWith(href + '/')) || (also || []).some((a) => h0 === a || hash.startsWith(a + '/'));
    return h('a', { href, class: on ? 'is-on' : '', 'aria-current': on ? 'page' : null }, l, badge === 'unread' && unread ? h('span', { class: 'sh-tabs__n' }, unread) : null);
  })), h('button', { type: 'button', class: 'sh-save', onclick: async () => { const r = await act.save(); toast(r?.msg || 'Kariyer kaydedildi', { tone: r && r.ok === false ? 'neg' : '' }); } }, icon('save', { size: 15 }), h('span', null, 'Kaydet'))) : h('nav', { class: 'sh-tabs sh-tabs--empty' });

  const MT = jobless() ? JOBLESS_TABS : MOBILE_TABS;
  const tab = (k) => { if (k === 'jobs') { const on = hash.startsWith('#/kariyer/isler'); return h('a', { href: '#/kariyer/isler', class: on ? 'is-on' : '', 'aria-current': on ? 'page' : null }, icon('scout'), h('span', null, 'İş piyasası')); }
    const s = SECTIONS.find((x) => x.k === k); return h('a', { href: s.href, class: sec && sec.k === k ? 'is-on' : '', 'aria-current': sec && sec.k === k ? 'page' : null }, icon(s.i), h('span', null, s.l)); };
  // Phone: Merkez, Kadro, [Devam], Taktik, Transfer. Everything else is in the menu (top-left).
  const bot = h('nav', { class: 'sh-bot', 'aria-label': 'Ana menü' }, tab(MT[0]), tab(MT[1]), devamButton(sc, 'bot'), tab(MT[2]), tab(MT[3]));
  return { rail, top, tabs, bot };
}

/** Devam modes (src/ui/advance-run.js): label, phone label, menu hint. The default is a setting (advMode). */
/** Devam preview words for the off-season stops (ui-port nextEvent kind 'off'). */
const OFF_SUB = { board: 'yönetim', contracts: 'sözleşmeler', staff: 'teknik ekip', expiry: 'sözleşmeler', review: 'sezon değerlendirmesi' };
const ADV_LABEL = { day: '1 gün', match: 'Maça git', event: 'Sonraki olaya kadar', date: 'Şu güne git…' };
const advMode = () => { const m = sel.settings?.()?.advMode; return m === 'match' || m === 'day' ? m : 'event'; };
/** The Devam button: always visible, says what comes next; the arrow beside it opens the advance options. */
function devamButton(sc, where) {
  const custom = sc.devam ? sc.devam(state.current?.params || {}) : null;
  const ne = sel.nextEvent();
  const mode = advMode();
  const matchToday = ne.kind === 'match' && ne.fixture.date === sel.date();
  let sub = '';
  if (custom) sub = custom.sub || '';
  else if (ne.kind === 'match') { const f = ne.fixture; const meId = sel.me().club.id; const opp = sel.club(f.home === meId ? f.away : f.home); sub = f.date === sel.date() ? tl('Bugün: {o}', 'Today: {o}', { o: clubShort(opp) }) : tl('{w} {d}, {o} ({ha})', '{w} {d}, {o} ({ha})', { w: fmt.day3(f.date), d: fmt.dm(f.date), o: clubShort(opp), ha: f.home === meId ? tl('İ', 'H') : tl('D', 'A') }); }
  else if (ne.kind === 'window') sub = tl('{w} {d}, transfer', '{w} {d}, transfers', { w: fmt.day3(ne.date), d: fmt.dm(ne.date) });
  else if (ne.kind === 'off') sub = tl('{w} {d}, {l}', '{w} {d}, {l}', { w: fmt.day3(ne.date), d: fmt.dm(ne.date), l: tx(OFF_SUB[ne.step] || 'sezon sonu') });
  else if (ne.kind === 'offer') sub = 'Bekleyen teklif';
  else if (ne.kind === 'block') sub = 'Önce sözleşme görüşmesi';
  else sub = fmt.dm(ne.date);
  const goal = custom ? null : pendingGoal();
  if (!custom && !matchToday && ne.kind !== 'offer' && ne.kind !== 'block') sub = goal ? tl('Hedefe devam: {d}', 'Continue to target: {d}', { d: fmt.dm(goal.until) }) : mode === 'day' ? tl('1 gün · {s}', '1 day · {s}', { s: sub }) : mode === 'event' ? tl('Olaya kadar · {s}', 'To event · {s}', { s: sub }) : sub;
  const label = custom ? custom.label : matchToday ? 'Maç günü' : !goal && mode === 'match' && ne.kind === 'match' ? 'Maça git' : 'Devam';
  // Phone bar: a short date only, never truncated ("9 Ağu", "Bugün").
  const nd = ne.kind === 'match' ? ne.fixture.date : ne.date;
  const botSub = custom ? custom.botSub || '' : ne.kind === 'block' ? 'Görüşme' : goal && !matchToday && ne.kind !== 'offer' ? tl('Hedef {d}', 'Target {d}', { d: fmt.dm(goal.until) }) : mode === 'day' && !matchToday ? '1 gün' : nd ? (nd === sel.date() ? 'Bugün' : fmt.dm(nd)) : '';
  const main = h('button', { type: 'button', class: ['sh-devam', `sh-devam--${where}`, matchToday && 'is-match', goal && 'is-goal'], 'data-goal': goal ? goal.until : null, 'aria-keyshortcuts': 'Space', 'data-tip': where === 'bot' ? null : tl('{l} (Boşluk)', '{l} (Space)', { l: tx(label) }),
    onclick: () => (custom ? custom.run() : devam()), id: where === 'top' ? 'devam' : null, 'aria-label': `${tx(label)}${sub ? `, ${sub}` : ''}`,
    oncontextmenu: custom ? null : (e) => { e.preventDefault(); openAdvMenu(e.currentTarget); } },
  h('span', { class: 'sh-devam__tx' }, h('span', { class: 'sh-devam__l' }, where === 'bot' && custom?.short ? custom.short : label, where === 'bot' ? null : icon('next', { size: 18 })), h('small', { class: where === 'bot' ? null : 'ell' }, where === 'bot' ? botSub : sub)),
  where === 'bot' ? null : h('span', { class: 'sh-devam__chev', 'aria-hidden': 'true' }, [0, 1, 2].map(() => svgChev())),
  where === 'bot' ? null : h('span', { class: 'sh-devam__go', 'aria-hidden': 'true' }, icon('next', { size: 18 })));
  // a screen's own Devam (match day, match end) sits in the same wrapper: the phone hides the top one like the normal button
  if (custom) return h('div', { class: ['sh-devam-w', `sh-devam-w--${where}`] }, main);
  if (!sel.me()?.club && !jobless()) return main;
  // long press on the phone button opens the menu too
  if (where === 'bot') { let t = 0; main.addEventListener('pointerdown', () => { t = setTimeout(() => { t = -1; openAdvMenu(main); }, 500); }); main.addEventListener('pointerup', () => clearTimeout(t)); main.addEventListener('pointerleave', () => clearTimeout(t)); main.addEventListener('click', (e) => { if (t === -1) { e.stopImmediatePropagation(); e.preventDefault(); t = 0; } }, true); }
  const more = h('button', { type: 'button', class: ['sh-devam__more', `sh-devam__more--${where}`, matchToday && 'is-match'], 'aria-haspopup': 'menu', 'aria-label': 'İlerleme seçenekleri', 'data-tip': where === 'bot' ? null : 'İlerleme seçenekleri', 'data-test': where === 'top' ? 'adv-menu' : null, onclick: (e) => openAdvMenu(e.currentTarget) }, icon('down', { size: where === 'bot' ? 14 : 18 }));
  return h('div', { class: ['sh-devam-w', `sh-devam-w--${where}`] }, main, more);
}

/** Three chevrons for the Devam button (Stad skin shows them; other skins hide them). */
function svgChev() { const NS = 'http://www.w3.org/2000/svg'; const v = document.createElementNS(NS, 'svg'); v.setAttribute('viewBox', '0 0 14 20'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M4 4l6 6-6 6'); v.append(p); return v; }
/** Merkez eyebrow: the weekday and where the season stands ("Pazartesi · Sezon öncesi", "Cumartesi · Maç günü"). */
function homeEyebrow() {
  const d = sel.date(); const me = sel.me(); const parts = [fmt.dayName(d)];
  const nf = me.club ? sel.nextFixture() : null;
  if (nf && nf.date === d) parts.push(tl('Maç günü', 'Match day'));
  else if (me.club && sel.offSeason?.()) parts.push(tl('Sezon arası', 'Off-season'));
  else if (me.comp) { let t = []; try { t = sel.table(me.comp.id); } catch { t = []; } parts.push(t.some((x) => x.p > 0) ? tl('{n}. hafta', 'Week {n}', { n: Math.max(...t.map((x) => x.p)) + 1 }) : tl('Sezon öncesi', 'Pre-season')); }
  return parts.join(' · ');
}

/** The advance options: one day, go to a date (calendar), go to the match, until the next event; default and pace. */
function openAdvMenu(anchor) {
  document.querySelector('.sh-advm')?.remove();
  if (state.devamBusy) return;
  document.querySelectorAll('#toasts .k-toast').forEach((t) => t.remove());   // the last day's note would cover the menu
  const today = sel.date(); const st = sel.settings();
  const meId = sel.me()?.club?.id ?? null;
  const nf = meId != null ? sel.nextFixture() : null;
  const opp = nf ? sel.club(nf.home === meId ? nf.away : nf.home) : null;
  const key = nextKeyDate(today);
  const def = advMode(); const goal = pendingGoal();
  const close = () => { menu.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true); anchor.focus?.(); };
  const pick = (f) => () => { close(); f(); };
  const item = (mode, ic, title, sub, f, o = {}) => h('button', { type: 'button', role: 'menuitem', class: ['sh-advm__i', def === mode && 'is-def'], disabled: o.disabled || null, 'data-mode': mode, onclick: pick(f) },
    h('span', { class: 'sh-advm__ic' }, icon(ic, { size: 18 })), h('span', { class: 'sh-advm__t' }, h('b', null, title), h('small', null, sub)),
    o.kbd ? kbd(o.kbd) : def === mode ? h('span', { class: 'sh-advm__def' }, 'Varsayılan') : null);
  const segRow = (title, opts, val, onPick) => h('div', { class: 'sh-advm__row' }, h('span', null, title),
    h('span', { class: 'sh-advm__seg', role: 'radiogroup', 'aria-label': title }, opts.map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === val), class: v === val ? 'is-on' : '', onclick: () => { onPick(v); close(); } }, l))));
  const menu = h('div', { class: 'sh-advm', role: 'menu', 'aria-label': 'İlerleme seçenekleri' },
    goal ? item('goal', 'calendar', 'Hedefe devam', tl('{w} {d} · {n} gün; karar ya da maç çıkarsa yine durur', '{w} {d} · {n} days; stops again on a decision or a match', { w: fmt.dayName(goal.until), d: fmt.dm(goal.until), n: fmt.diff(today, goal.until) }), () => devam({ mode: 'date', until: goal.until }), { kbd: 'Boşluk' }) : null,
    item('day', 'next', '1 gün', tl('Yarın, {w} {d}: günün mesajlarını gör', 'Tomorrow, {w} {d}: see the day\'s messages', { w: fmt.dayName(addD(today, 1)), d: fmt.dm(addD(today, 1)) }), () => devam({ mode: 'day' }), { kbd: !goal && def === 'day' ? 'Boşluk' : null }),
    nf ? item('match', 'whistle', 'Maça git', nf.date === today ? tl('Bugün: {o}', 'Today: {o}', { o: opp ? opp.name : '' }) : tl('{o}, {w} {d} · {n} gün', '{o}, {w} {d} · {n} days', { o: opp ? clubShort(opp) : '', w: fmt.day3(nf.date), d: fmt.dm(nf.date), n: fmt.diff(today, nf.date) }), () => devam({ mode: 'match' }), { kbd: !goal && def === 'match' ? 'Boşluk' : null }) : null,
    item('event', 'flag', 'Sonraki olaya kadar', key ? tl('{l}, {d}; karar ya da maç çıkarsa durur', '{l}, {d}; stops on a decision or a match', { l: tx(key.label), d: fmt.dm(key.date) }) : 'Karar, maç ya da önemli tarih çıkana kadar', () => devam({ mode: 'event' }), { kbd: !goal && def === 'event' ? 'Boşluk' : null }),
    item('date', 'calendar', 'Şu güne git…', 'Takvimden bir gün seç', () => openCalendar({ title: 'Şu güne git', intro: 'Bir gün seç ve "Bu güne git" de. Bir karar ya da maç çıkarsa ilerleme orada durur.' })),
    h('div', { class: 'sh-advm__sep', role: 'separator' }),
    segRow('Devam düğmesi', [['day', '1 gün'], ['match', 'Maça'], ['event', 'Olaya']], def, (v) => act.setSettings({ advMode: v })),
    segRow('İlerleme hızı', [['slow', 'Yavaş'], ['normal', 'Normal'], ['fast', 'Hızlı']], st.advPace || 'normal', (v) => act.setSettings({ advPace: v })));
  document.body.append(menu);
  // place under (top bar) or above (phone bar) the anchor, inside the viewport
  const r = anchor.getBoundingClientRect(); const mw = Math.min(360, innerWidth - 16);
  menu.style.width = `${mw}px`;
  const x = Math.max(8, Math.min(innerWidth - mw - 8, r.right - mw));
  const below = r.top < innerHeight / 2;
  menu.style.left = `${x}px`;
  if (below) menu.style.top = `${r.bottom + 6}px`; else menu.style.bottom = `${innerHeight - r.top + 6}px`;
  const items = () => [...menu.querySelectorAll('button:not([disabled])')];
  const outside = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const l = items(); const i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus(); }
  };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => menu.querySelector('.sh-advm__i')?.focus());
}
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/** Run a heavy synchronous step after the busy indicator has painted. */
export async function busy(label, fn, o = {}) {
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
    // world building ('world' {f 0..1, label}) shows the percentage, so a slow machine never looks stuck
    const p = d.kind === 'world' ? Math.min(1, Math.max(0, d.f || 0)) : d.maxDays ? Math.min(1, (d.days || 0) / d.maxDays) : 0;
    txt.textContent = d.kind === 'world' ? `${label}: ${d.label || ''} %${Math.round(p * 100)}` : d.label ? `${label}: ${d.label}` : label;
    bar?.style.setProperty('--p', String(p));
    btns.forEach((b) => b.style.setProperty('--p', String(p)));
  }) : () => {};
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
  try { return await fn(); } finally {
    off(); el.remove(); delete document.documentElement.dataset.busy;
    btns.forEach((b) => { b.classList.remove('is-running'); b.removeAttribute('aria-busy'); b.style.removeProperty('--p'); });
  }
}
/**
 * Devam, day by day (src/ui/advance-run.js). o.mode: 'day' (default setting advMode), 'date' (o.until), 'match', 'event'.
 * One day runs behind the small busy line and ends on the new day (its messages in the inbox); longer runs open the
 * advance panel (src/ui/advance.js) and show each day at the chosen pace. Anything that needs the user stops the run:
 * a match, a stopping message (contract talks, offers, board), deadline day, the season review, onboarding.
 */
export async function devam(o = {}) {
  if (state.devamBusy) { if (state.adv) state.adv.pace = 0; return; }   // a second press while days run: skip the waiting
  // the season review waits to be closed ("Yeni sezona başla"): Devam takes you there instead of creeping a day at a
  // time behind it (each day used to bounce back to the review, and the new season's messages never surfaced)
  if (sel.reviewPending?.() != null) { toast(tl('Önce sezon değerlendirmesini kapat', 'Close the season review first'), { key: 'review' }); return go('#/sezon-sonu'); }
  // a date target that a match interrupted is resumed by the plain Devam; any other explicit choice drops it
  const goal = pendingGoal();
  if (!o.mode && goal) o = { ...o, mode: 'date', until: goal.until };
  const mode = o.mode || advMode();
  if (mode === 'date' && (!o.until || o.until <= sel.date())) return;
  state.goal = mode === 'date' ? { until: o.until } : null;
  const st = sel.settings?.() || {};
  const ctl = { mode, until: o.until || null, pace: ADV_PACE[st.advPace] ?? ADV_PACE.normal, cancel: false, paused: null };
  // a run that cannot be longer than one day (today is match day, a pending offer) skips the panel
  const ne = sel.nextEvent?.(); const short = mode === 'day' || (ne && (ne.kind === 'offer' || ne.kind === 'block' || (ne.kind === 'match' && ne.fixture.date === sel.date())));
  state.devamBusy = true;
  const before = new Set((sel.me()?.club?.squad || []).map(Number));
  const inbox0 = sel.inbox?.().length || 0;
  let r;
  try {
    r = await advanceRun(ctl, short, o);
  } finally {
    state.devamBusy = false; state.adv = null; act.flushAutosave?.();
    // keep the date target only when something stopped the run on the way (a match, a decision); not after Durdur
    state.goal = ctl.mode === 'date' && ctl.until && ctl.until > sel.date() && r && r.reason !== 'cancel' && r.reason !== 'target' ? { until: ctl.until } : null;
    if (state.renderDue) { state.renderDue = false; applyClub(); render(false); }
  }
  // A transfer that completed while days ran gets its signing reveal (youth promotions are not signings).
  const arrived = (sel.me()?.club?.squad || []).map(Number).filter((id) => !before.has(id) && sel.playerRaw?.(id)?.youth !== true);
  if (before.size && arrived.length) import('./screens/transfer.js').then((m) => m.reveal?.(arrived[0])).catch(() => {});
  if (r.stop === 'onboarding') return onboardingSheet();
  // contract talks after an agreed transfer hold Devam: back to the message, and the desk opens
  if (r.blocked && r.mail) {
    toast('Sözleşme görüşmesi sonuçlanmadan devam edemezsin', { tone: 'warn', key: 'blocking' });
    const oid = r.mail.refs?.offerId;
    if (oid == null) return go(`#/gelen/${r.mail.id}`);
    import('./screens/transfer.js').then((m) => m.openDealAt(r.mail.id, oid)).catch(() => go(`#/gelen/${r.mail.id}`));
    return;
  }
  // Deadline day stops Devam: the day is played hour by hour on its own screen.
  const dd = sel.deadline?.(); if (dd && dd.date === sel.date() && !dd.closed && r.stop !== 'match') { if (r.mail?.id) act.markRead?.(r.mail.id); return go('#/transfer/son-gun'); }
  if (r.stop === 'match' && r.fixture) return go(`#/mac/${r.fixture.id}`);
  // The league season closed while days ran: the season review comes first (awards, board verdict, new season).
  if (r.stop !== 'match' && sel.reviewPending?.() != null) return go('#/sezon-sonu');
  if (r.stop === 'offer' && r.offer) { const m = sel.inbox().find((x) => x.offerId === r.offer.id || x.refs?.offerId === r.offer.id); toast('Transfer teklifine yanıt bekleniyor', { tone: 'warn' }); return go(m ? `#/gelen/${m.id}` : '#/transfer/teklifler'); }
  if (r.mail) return go(`#/gelen/${r.mail.id}`);
  // a plain stop: the new day, with what it brought (from a past match's screens, the day starts at Merkez)
  if (/^#\/(mac|basin)\//.test(location.hash)) go('#/merkez');
  const fresh = Math.max(0, (sel.inbox?.().length || 0) - inbox0);
  const why = r.reason === 'cancel' ? tl('Durduruldu: ', 'Stopped: ') : r.reason === 'target' && mode === 'event' ? tl('Önemli tarih: ', 'Key date: ') : '';
  const today = (sel.calendar?.(sel.date(), 1)?.[0]?.items || []).filter((x) => x.kind !== 'match').map((x) => tx(x.label))[0];
  const dayTxt = `${fmt.dayName(sel.date())}, ${fmt.long(sel.date())}`;
  toast(`${why}${dayTxt}${today ? ` · ${today}` : ''}${fresh ? tl(' · {n} yeni mesaj', fresh === 1 ? ' · {n} new message' : ' · {n} new messages', { n: fresh }) : ''}`, fresh ? { action: { l: 'Gelen kutusu', f: () => go('#/gelen') } } : {});
}
/** One Devam run: the busy line for a single day, the advance panel for more. Returns the run's StopInfo. */
async function advanceRun(ctl, short, o = {}) {
  state.adv = ctl;
  const io = {
    date: () => sel.date(),
    step: () => act.cont({ maxDays: 1, wake: true, save: short, ...(o.ignoreOnboarding ? { ignoreOnboarding: true } : {}) }),
    keyDay: (d) => (sel.calendar?.(d, 1)?.[0]?.items || []).some((x) => x.kind !== 'match'),
    interrupt: () => { const dd = sel.deadline?.(); return !!(dd && dd.date === sel.date() && !dd.closed) || sel.reviewPending?.() != null; },
    onDay: null,
  };
  const btns = [...document.querySelectorAll('.sh-devam')];
  btns.forEach((b) => { b.classList.add('is-running'); b.setAttribute('aria-busy', 'true'); });
  document.documentElement.dataset.busy = '1';
  if (short) {
    const el = h('div', { class: 'sh-busy', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'sh-busy__sp', 'aria-hidden': 'true' }), h('span', null, 'Yeni gün'));
    document.body.append(el);
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 0))));
    try { return await runAdvance(ctl, io); } finally { el.remove(); delete document.documentElement.dataset.busy; btns.forEach((b) => { b.classList.remove('is-running'); b.removeAttribute('aria-busy'); }); }
  }
  const pnl = advancePanel('Günler ilerliyor', ctl, {
    onPace: (k) => { const s = sel.settings?.() || {}; if (s.advPace !== k) { state.renderDue = true; act.setSettings({ advPace: k }); } },
    pickDate: () => {
      let resume; ctl.paused = new Promise((res) => { resume = res; });
      openCalendar({ title: 'Şu güne git', intro: 'İlerleme duraklatıldı. Bir gün seç ve "Bu güne git" de.', onGo: (m, d) => { if (m === 'date' && d) { ctl.mode = 'date'; ctl.until = d; } else ctl.mode = m; ctl.cancel = false; pnl.refresh(); }, onClose: () => { ctl.paused = null; resume(); } });
    },
  });
  io.onDay = (r) => pnl.day(r);
  const off = on((topic, d) => { if (topic === 'progress' && d && (!d.kind || d.kind === 'days')) pnl.update(d); });
  await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(res, 0))));
  try { return await runAdvance(ctl, io); } finally {
    off(); pnl.close(); delete document.documentElement.dataset.busy;
    btns.forEach((b) => { b.classList.remove('is-running'); b.removeAttribute('aria-busy'); });
  }
}
function onboardingSheet() {
  const ob = sel.onboarding();
  const steps = [['squad', 'Kadroyu tanı', 'Oyuncuların gücü, kondisyonu ve sözleşmeleri', '#/kadro'], ['tactics', 'Taktiği kur', 'Kadroya göre oyun tarzı, diziliş ve ilk 11', '#/taktik/kur'], ['training', 'Antrenmanı planla', 'Haftalık program ve yoğunluk', '#/antrenman']];
  const sh = sheet({ title: 'Sezona hazırlık', size: 's' },
    h('p', { class: 'k-sh__p' }, 'İlk haftayı başlatmadan önce bu adımlara bakmanı öneririz. Her biri birkaç dakika sürer.'),
    h('ol', { class: 'sh-ob' }, steps.map(([k, t, d, href], i) => h('li', { class: ob[k] ? 'is-done' : '' }, h('span', { class: 'sh-ob__n' }, ob[k] ? icon('check', { size: 16 }) : String(i + 1)),
      h('a', { href, onclick: () => sh.close() }, h('b', null, t), h('small', null, d))))),
    h('div', { class: 'k-sh__f' },
      h('button', { type: 'button', class: 'k-btn k-btn--ghost', onclick: () => { act.skipOnboarding(); sh.close(); toast('Yardımcın kalan adımları üstlendi'); devam(); } }, h('span', null, 'Yardımcıma bırak')),
      h('button', { type: 'button', class: 'k-btn k-btn--pri', onclick: () => { sh.close(); devam({ ignoreOnboarding: true }); } }, h('span', null, 'Yine de devam et'))));
}

function openMore() {
  const hash = location.hash || ''; const sc = state.current?.sc; const cur = sc ? navItemFor(hash, sc) : null; const unread = sel.unread();
  const sh = sheet({ title: 'Menü', size: 's' }, h('nav', { class: 'sh-menu' }, navGroups().map((g) => h('div', { class: 'sh-menu__g' }, h('p', null, g.g),
    g.items.map((it) => h('a', { href: it.href, class: cur && cur.k === it.k ? 'is-on' : '', onclick: () => sh.close() }, icon(it.i, { size: 18 }), h('span', null, it.l), it.badge === 'unread' && unread ? h('em', null, unread) : null)))),
  h('div', { class: 'sh-menu__g' }, h('p', null, 'Diğer'), h('a', { href: '#/ayarlar', onclick: () => sh.close() }, icon('gear', { size: 18 }), h('span', null, 'Ayarlar')), h('a', { href: '#/lisanslar', onclick: () => sh.close() }, icon('doc', { size: 18 }), h('span', null, 'Veri ve lisanslar')))));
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
  const rows = [['Boşluk', 'Devam (yazı alanında değilken); ilerlerken: beklemeden ilerle'], ['Esc', 'İlerlerken: bu günün sonunda dur'], ['/', 'Ara'], ['Ctrl K', 'Ara'], ['Alt ←', 'Geri'], ['Esc', 'Pencereyi kapat'], ['Alt 1–8', 'Bölümler: Merkez, Kadro, Taktik, Antrenman, Maçlar, Transfer, Kulüp, Kariyer'], ['?', 'Bu liste']];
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
    if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); history.forward(); return; }
    if (e.altKey && /^[1-8]$/.test(e.key) && sel.active()) { e.preventDefault(); go(SECTIONS[+e.key - 1].href); }
  });
}

// ------------------------------------------------------------------ masthead
/**
 * The club band at the top of every shell screen: the screen's own page head (title, sub, KPIs, actions) moves into it,
 * with the club crest, the kit pattern, a chalk pitch-line motif and the context tabs. Screens without a page head get the tab strip only.
 * @param {any} sc @param {Node} body @param {HTMLElement} tabs
 */
function masthead(sc, body, tabs, topBar) {
  const ph = body instanceof Element ? body.querySelector('.k-ph') : null;
  const own = ph && !ph.closest('.k-pn,.k-sh,[data-sheet-screen]') ? ph : null;
  tabs.classList.add('sh-mast__tabs');
  const noTabs = tabs.classList.contains('sh-tabs--empty');
  if (!own) return noTabs ? h('header', { class: ['sh-mast', 'sh-mast--c', 'sh-mast--none'], 'data-screen': sc.id }) : h('header', { class: ['sh-mast', 'sh-mast--c'], 'data-screen': sc.id }, tabs);
  own.remove();
  const t = own.querySelector('.k-ph__tx'); const kp = own.querySelector('.k-kpis'); const ac = own.querySelector('.k-ph__act'); const mk = own.querySelector('.k-ph__mark');
  t?.querySelector('h1')?.classList.replace('t-d2', 'sh-mast__h');
  // Stad: the page head's title is the page name in the header (the mast keeps its line, KPIs and actions)
  const ttl = t?.querySelector('h1')?.textContent; const top = topBar?.querySelector('.sh-crumb__t');
  if (ttl && top && document.documentElement.dataset.skin === 'stad') { top.textContent = ttl; top.title = ttl; const L = titleLen(ttl); if (L) top.dataset.len = L; else delete top.dataset.len; }
  const act = ac ? h('div', { class: 'sh-mast__act' }, ...ac.childNodes) : null;
  // A page head: a kit tab (the club's two colours, a mark not a wash), the title and its line, KPIs, actions; sub-tabs under it.
  return h('header', { class: ['sh-mast', noTabs && 'sh-mast--notabs'], 'data-screen': sc.id },
    h('div', { class: 'sh-mast__row' }, mk ? h('span', { class: 'sh-mast__crest is-mark' }, ...mk.childNodes) : h('span', { class: 'sh-mast__kit', 'aria-hidden': 'true' }), t ? h('div', { class: 'sh-mast__tx' }, ...t.childNodes) : null, kp, act),
    noTabs ? null : tabs);
}

/** Title length class for the top bar: on a phone a long page name gets a smaller size and may wrap to two lines instead of being cut. */
function titleLen(t) { const n = String(t || '').length; return n > 20 ? 'xxl' : n > 15 ? 'xl' : n > 11 ? 'l' : null; }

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
  // Screens sharing a scrollGroup (inbox list ↔ opened mail) keep their list's place: a click on a message must not throw
  // the list back to the top. Inner scrollers carry data-keep-scroll="<key>"; positions are remembered per group, read
  // only from scrollers that are on screen (the phone hides the list while a mail is open, and a hidden box reads 0).
  const prev = state.current; const grp = m.sc.scrollGroup || null;
  const sameGrp = !!(isNav && grp && prev && prev.sc.scrollGroup === grp);
  const oldMain = document.getElementById('main');
  if (oldMain && prev && prev.sc.scrollGroup) {
    const mem = (state.scrollMem[prev.sc.scrollGroup] ||= {}); let vis = false;
    oldMain.querySelectorAll('[data-keep-scroll]').forEach((el) => { if (el.clientHeight > 0) { mem[el.dataset.keepScroll] = el.scrollTop; vis = true; } });
    if (vis) mem.$main = oldMain.scrollTop;
  }
  // Going back or forward through history (browser/back button) puts the page where you left it, e.g. the search
  // results after looking at a player; a new navigation (menu, link) starts at the top. Each history entry gets a
  // time-ordered id in history.state, so a return to an entry can be told apart from a fresh visit of the same screen.
  let backTo = 0;
  if (isNav) {
    let hs = null; try { hs = history.state; } catch (e) { /* no history */ }
    let idx = hs && typeof hs.mjIdx === 'number' ? hs.mjIdx : 0; const known = !!idx;
    if (!idx) { idx = Date.now() * 100 + (state.histSeq++ % 100); try { history.replaceState({ ...(hs || {}), mjIdx: idx }, ''); } catch (e) { /* ignore */ } }
    if (oldMain && state.histIdx) {
      // the page and any inner scroller (long tables scroll inside their panel), keyed by class name + order
      const inner = []; const seen = {};
      oldMain.querySelectorAll('*').forEach((el) => { if (el.scrollHeight > el.clientHeight + 4) { const k = el.className && el.className.baseVal === undefined ? String(el.className) : el.tagName; const n = (seen[k] = (seen[k] || 0) + 1); if (el.scrollTop > 0) inner.push([k, n, el.scrollTop]); } });
      state.pageMem[state.histIdx] = { top: oldMain.scrollTop, inner };
    }
    if (known && idx !== state.histIdx) backTo = state.pageMem[idx] || 0;
    state.histIdx = idx;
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
    mount(app, rail, top, h('main', { id: 'main', class: 'sh-main', tabindex: -1 }, masthead(m.sc, body, tabs, top), h('div', { class: 'sh-page', 'data-screen': m.sc.id }, body)), bot);
  }
  const t = typeof m.sc.title === 'function' ? m.sc.title(m.params) : m.sc.title;
  document.title = `${t} | Futbol Menajer 26`;
  const nm = document.getElementById('main');
  if (keepScroll) nm.scrollTop = keepScroll; else if (isNav) { nm.scrollTop = 0; nm.focus({ preventScroll: true }); }
  if (grp) restoreScroll(nm, state.scrollMem[grp] || {}, sameGrp || (!isNav && state.scrollKey === hash), sameGrp);
  if (backTo && (backTo.top > 0 || backTo.inner.length) && !sameGrp) { // the page may still be filling in: retry for a moment
    let n = 0; const put = () => {
      if (document.getElementById('main') !== nm) return;
      let off = false; const seen = {}; const want = new Map(backTo.inner.map(([k, i, v]) => [k + '|' + i, v]));
      if (want.size) nm.querySelectorAll('*').forEach((el) => { if (el.scrollHeight > el.clientHeight + 4) { const k = el.className && el.className.baseVal === undefined ? String(el.className) : el.tagName; const i = (seen[k] = (seen[k] || 0) + 1); const v = want.get(k + '|' + i); if (v != null) { el.scrollTop = v; if (Math.abs(el.scrollTop - v) > 2) off = true; want.delete(k + '|' + i); } } });
      if (want.size) off = true;
      nm.scrollTop = backTo.top; if (Math.abs(nm.scrollTop - backTo.top) > 2) off = true;
      if (off && ++n < 20) setTimeout(put, 50);
    };
    put();
  }
  revealTab();
  state.scrollKey = hash;
}

/**
 * Put a scroll group's remembered positions back (see render). `same`: the previous render was the same group, so the
 * remembered places apply; otherwise (arriving from elsewhere) only the current item ([aria-current]) is brought into view
 * inside its list, without moving the page. `nav`: a route change inside the group (the page scroll is set too; a plain
 * re-render keeps the page where it is).
 * @param {HTMLElement} nm @param {Record<string, number>} mem @param {boolean} same @param {boolean} nav
 */
function restoreScroll(nm, mem, same, nav) {
  let vis = false;
  nm.querySelectorAll('[data-keep-scroll]').forEach((el) => {
    if (el.clientHeight <= 0) return; vis = true;
    const v = mem[el.dataset.keepScroll];
    if (same && v) { el.scrollTop = v; return; }
    if (same) return;
    const cur = el.querySelector('[aria-current="true"]'); if (!cur) return;
    const a = cur.getBoundingClientRect(), b = el.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom) el.scrollTop += a.top - b.top - (b.height - a.height) / 2;
  });
  // the list is on screen in both renders (desktop): the page stays where it was; list hidden (phone, mail open): the
  // mail starts at the top; back to the list: the page returns to where the list was left
  if (nav) nm.scrollTop = vis ? (mem.$main || 0) : 0;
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
    if (topic === 'settings') { applySettings(); applyClub(); if (state.adv) state.renderDue = true; else rerender(); }
    else if (topic === 'world' || topic === 'careers') { if (state.adv) { state.renderDue = true; return; } applyClub(); scheduleRender(); }
  });
  window.addEventListener('hashchange', () => { closeAllSheets(); render(true); });
  // calendar and home screen ask for an advance (src/ui/calendar.js requestAdvance)
  window.addEventListener('mj-advance', (e) => { const d = /** @type {CustomEvent} */ (e).detail || {}; devam({ mode: d.mode, until: d.until }); });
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


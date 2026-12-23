// Kadro: player list (view presets, column picker, multi-sort, status markers, row status colours, last-five form, player
// context menu, side summary), squad depth by position, squad planner strip; team dynamics, youth academy.
import { h, icon, btn, panel, pageHead, face, ovr, pot, posChip, tag, seg, empty, meter10, attr, formRow, facts, attrStrip } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, POS, LINE, LINE_NAME, POS_ORDER, KEY_ATTR, ATTR, ATTR3, LINE_KEYS, GROUPS, keysFor, teamMood } from '../ds/football.js';
import { starsEl, starsOf, starsKey, starRow } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { tl } from '../../i18n/i18n.js';
import { toast } from '../ds/overlay.js';
import { kxTable, colPicker, filterRows } from '../ds/kxtable.js';
import { sortRows, loadCols } from '../ds/kxsort.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';
import { flag } from '../ds/flags.js';
import * as D from './player-data.js';

/** Local view state (kept across re-renders). */
const ui = { line: 'all', view: 'gen', pick: null, cmp: null, arm: false, yview: 'list', slot: null };

const ROLE_WORD = { star: 'Yıldız', first: 'Düzenli ilk 11', rotation: 'Rotasyon', backup: 'Yedek', youth: 'Genç' };
const lineOf = (p) => LINE[p.pos[0]] || 'mid';
const LINE_ORD = ['gk', 'def', 'mid', 'att'];
/** Line first (so groups stay contiguous: AMC is midfield, AMR/AML attack), then position, then strength. */
const posIdx = (p) => LINE_ORD.indexOf(lineOf(p)) * 1000 + POS_ORDER.indexOf(p.pos[0]) * 10 + (99 - (p.ovr || 0)) / 10;

const midv = (v) => (v == null ? null : Array.isArray(v) ? (v[0] + v[1]) / 2 : v);
/** Average of the last five match ratings, or null. */
const formList = (p) => { const f = p.p?.form ?? p.form; return Array.isArray(f) ? f : typeof f === 'number' ? [f] : []; };
export const formAvg = (p) => { const f = formList(p).slice(-5).filter((x) => x > 0); return f.length ? f.reduce((a, b) => a + b, 0) / f.length : null; };
const formCell = (p) => { const v = formAvg(p); return v == null ? h('span', { class: 'mu', 'data-tip': 'Son maçlarda oynamadı' }, '–') : h('b', { class: ['num', v >= 7.5 ? 'rt-hi' : v < 6.5 ? 'rt-lo' : 'rt-mid'], 'data-tip': `Son ${Math.min(5, formList(p).length)} maç ortalaması` }, fmt.dec(v, 1)); };

/** The tactical role a player fills in the current XI, if any. */
export function slotOf(pid) {
  const t = sel.tactics(); if (!t) return null;
  const s = t.slots.find((x) => x.pid === pid);
  return s ? { ...s, name: sel.roles()[s.role]?.name || '' } : t.bench.includes(pid) ? { bench: true } : null;
}

/** Status cell: injury, ban, unhappy, listed, low condition. */
export function statusTags(p) {
  const out = [];
  if (p.inj) out.push(h('span', { class: 'k-tag k-tag--neg', 'data-tip': `${p.inj.type}, dönüş ${fmt.dm(p.inj.until)}` }, icon('cross', { size: 12 }), fmt.diff(sel.date(), p.inj.until) > 0 ? `${Math.ceil(fmt.diff(sel.date(), p.inj.until) / 7)} hf` : 'Dönüyor'));
  if (p.ban) out.push(h('span', { class: 'k-tag k-tag--neg', 'data-tip': `${p.ban} maç cezalı` }, icon('card', { size: 12 }), `${p.ban} maç`));
  if (p.wantsAway) out.push(tag('Ayrılmak istiyor', 'warn'));
  else if (p.morale < 40) out.push(tag('Mutsuz', 'warn'));
  if (p.listed) out.push(tag('Satışta', 'mu'));
  if (!p.inj && p.cond < 80) out.push(h('span', { class: 'k-tag k-tag--warn', 'data-tip': 'Kondisyon düşük: dinlendirmek sakatlık riskini azaltır' }, `%${p.cond}`));
  return out.length ? h('span', { class: 'sq-st' }, out) : h('span', { class: 'mu' }, '');
}

/** Ability now vs potential, hatched when only a range is known. */
export function devBar(p) {
  const cur = p.ovrR ? p.ovrR[0] : p.ovr;
  const potV = p.pot ?? (p.potR ? p.potR[1] : null);
  const sc = (v) => `${Math.max(0, Math.min(100, (v - 30) / 0.65))}%`;
  return h('span', { class: 'sq-dev', role: 'img', 'aria-label': `Güç ${cur}${potV ? `, potansiyel ${potV}` : ''}`, 'data-tip': potV ? `Şimdi ${p.ovrR ? p.ovrR.join('–') : cur}, potansiyel ${p.pot ?? (p.potR ? p.potR.join('–') : '?')}` : 'Potansiyel bilinmiyor' },
    h('i', { style: { width: sc(cur) } }), potV && potV > cur ? h('u', { class: p.pot == null ? 'is-fog' : '', style: { left: sc(cur), width: `calc(${sc(potV)} - ${sc(cur)})` } }) : null);
}

const untilTone = (iso) => { const d = fmt.diff(sel.date(), iso); return d < 200 ? 'neg' : d < 400 ? 'warn' : ''; };
export const moraleWord = (m) => (m >= 85 ? 'Çok mutlu' : m >= 70 ? 'Mutlu' : m >= 55 ? 'İyi' : m >= 40 ? 'Huzursuz' : m >= 25 ? 'Mutsuz' : 'Çok mutsuz');

// ------------------------------------------------------------------ XI strip
/** Slot code (DCL, DML, STR…) → Turkish short label (STP, DOS, SNT…). */
const slotAbbr = (slot) => (POS[slot] || POS[slot.replace(/[LRC]$/, '')] || POS[slot.replace(/[LRC]+$/, '')] || [slot])[0];
const slotLong = (slot) => (POS[slot] || POS[slot.replace(/[LRC]$/, '')] || POS[slot.replace(/[LRC]+$/, '')] || [0, slot])[1];
/** Starting XI as a left-to-right strip: keeper first, then each line back to front, right side before left. */
function xiStrip() {
  const t = sel.tactics(); if (!t || !t.slots?.length) return null;
  let defs = []; try { defs = sel.formation(t.formation) || []; } catch { defs = []; }
  const order = t.slots.map((s, i) => ({ s, i, d: defs[i]?.d ?? i, l: defs[i]?.l ?? 0 }))
    .sort((a, b) => (a.s.slot === 'GK' ? -9 : Math.round(a.d * 5)) - (b.s.slot === 'GK' ? -9 : Math.round(b.d * 5)) || b.l - a.l);
  const filled = t.slots.filter((s) => s.pid != null).length;
  const pickSlot = (slot) => { ui.slot = ui.slot === slot ? null : slot; refresh(); };
  return h('section', { class: 'sq-xi', 'aria-label': 'İlk 11 dizilişi' },
    h('header', { class: 'sq-xi__h' },
      h('b', null, `İlk 11 · ${t.formation}`), h('small', { class: 'mu' }, ui.slot ? `${slotLong(ui.slot)} için aşağıdaki listeden bir oyuncu seç` : `${filled}/11 dolu. Bir mevkiye tıkla, sonra listeden oyuncuyu seç.`),
      h('span', { class: 'grow' }),
      h('select', { class: 'sq-xi__f', 'aria-label': 'Diziliş', onchange: (e) => { act.setFormation(e.target.value); refresh(); } }, (sel.formations ? sel.formations() : [t.formation]).map((f) => h('option', { value: f, selected: f === t.formation }, f))),
      filled < 11 && (act.applyBestXI || act.fillXI) ? btn(filled ? 'Boşları doldur' : 'En iyi 11', { kind: 'sec', size: 's', icon: 'squad', onClick: () => { if (!filled && act.applyBestXI) act.applyBestXI(); else act.fillXI(); toast(filled ? 'Boş mevkiler dolduruldu' : 'En iyi 11 yerleştirildi'); refresh(); } }) : null,
      btn('Taktik', { kind: 'ghost', size: 's', href: '#/taktik' })),
    h('ol', { class: 'sq-xi__row', 'data-hscroll': '' }, order.map(({ s }) => { const p = s.pid != null ? sel.player(s.pid) : null;
      const bad = p && (p.inj || p.ban); const tired = p && !bad && p.cond < 80;
      return h('li', null, h('button', { type: 'button', class: ['sq-xi__s', !p && 'is-empty', ui.slot === s.slot && 'is-on', bad && 'is-bad', tired && 'is-tired'], onclick: () => pickSlot(s.slot),
        'data-tip': p ? `${slotLong(s.slot)}: ${p.name}, güç ${p.ovr}, kondisyon %${p.cond}${p.inj ? ', sakat' : p.ban ? ', cezalı' : ''}` : slotLong(s.slot), 'aria-pressed': ui.slot === s.slot ? 'true' : 'false' },
        h('span', { class: 'sq-xi__a' }, slotAbbr(s.slot)),
        p ? face(p, p.club, 40) : h('span', { class: 'sq-xi__plus' }, '+'),
        h('span', { class: 'sq-xi__n' }, p ? p.name.split(' ').slice(-1)[0] : 'Boş'),
        p ? h('span', { class: 'sq-xi__m' }, h('b', { class: 'num' }, p.ovr), h('i', { style: `--c:${Math.max(0, Math.min(100, p.cond))}%`, 'aria-hidden': 'true' })) : null,
        p ? h('span', { class: 'sq-xi__x', role: 'button', 'aria-label': 'Mevkiden çıkar', onclick: (e) => { e.stopPropagation(); act.clearSlot(s.slot); refresh(); } }, '×') : null)); })));
}

/** "Mevkiye koy" menu: every XI slot of the current shape (keeper first, back to front, right to left), with fit and occupant. */
let openMenu = null;
function closeSlotMenu() { if (openMenu) { openMenu.remove(); openMenu = null; document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escKey, true); } }
function outside(e) { if (openMenu && !openMenu.contains(e.target)) closeSlotMenu(); }
function escKey(e) { if (e.key === 'Escape') closeSlotMenu(); }
function slotMenu(p, anchor) {
  closeSlotMenu();
  const t = sel.tactics(); if (!t) return;
  let defs = []; try { defs = sel.formation(t.formation) || []; } catch { defs = []; }
  const order = t.slots.map((s, i) => ({ s, d: defs[i] || {} }))
    .sort((a, b) => (a.s.slot === 'GK' ? -9 : Math.round((a.d.d ?? 0) * 5)) - (b.s.slot === 'GK' ? -9 : Math.round((b.d.d ?? 0) * 5)) || (b.d.l ?? 0) - (a.d.l ?? 0));
  const here = t.slots.find((s) => s.pid === p.id);
  const fitWord = (v) => (v >= 0.95 ? ['Doğal', 'ok'] : v >= 0.75 ? ['İyi', 'ok'] : v >= 0.55 ? ['Oynayabilir', 'warn'] : ['Yabancı', 'neg']);
  const put = (slot) => { act.setSlot(slot, p.id); toast(`${p.name}: ${slotLong(slot)}`); closeSlotMenu(); refresh(); };
  const m = h('div', { class: 'sq-menu', role: 'menu', 'aria-label': `${p.name} için mevki seç` },
    h('header', null, h('b', null, p.name), h('small', null, `Diziliş ${t.formation}. Mevkiye tıkla.`)),
    h('ul', null, order.map(({ s, d }) => { const occ = s.pid != null && s.pid !== p.id ? sel.player(s.pid) : null; const [fw, ft] = fitWord(d.g ? sel.posFit(p.id, d.g) : 1);
      return h('li', null, h('button', { type: 'button', role: 'menuitem', class: s.pid === p.id ? 'is-cur' : '', onclick: () => put(s.slot) },
        h('span', { class: 'sq-menu__a' }, slotAbbr(s.slot)), h('span', { class: 'sq-menu__n' }, slotLong(s.slot), h('small', null, s.pid === p.id ? 'Şu an burada' : occ ? `Yerine: ${occ.name.split(' ').slice(-1)[0]}` : 'Boş')), h('span', { class: `sq-menu__f is-${ft}` }, fw))); })),
    here ? h('button', { type: 'button', class: 'sq-menu__out', onclick: () => { act.clearSlot(here.slot); toast(`${p.name} ilk 11'den çıktı`); closeSlotMenu(); refresh(); } }, "İlk 11'den çıkar") : null);
  document.body.appendChild(m); openMenu = m;
  const r = anchor.getBoundingClientRect(); const mw = m.offsetWidth, mh = m.offsetHeight;
  const left = Math.min(window.innerWidth - mw - 8, Math.max(8, r.left));
  const top = r.bottom + mh + 8 > window.innerHeight ? Math.max(8, r.top - mh - 6) : r.bottom + 6;
  Object.assign(m.style, { left: `${left}px`, top: `${top}px` });
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escKey, true); m.querySelector('button')?.focus(); }, 0);
}
const putBtn = (p, o = {}) => h('button', { type: 'button', class: ['sq-put', o.cls], 'aria-haspopup': 'menu', 'data-tip': 'Mevkiye koy', onclick: (e) => { e.preventDefault(); e.stopPropagation(); slotMenu(p, e.currentTarget); } }, o.label || '+ Mevki');
/** With a slot selected, a click on a player puts him there and moves on to the next empty slot. */
function placeInSlot(p) {
  const slot = ui.slot; if (!slot) return false;
  act.setSlot(slot, p.id); toast(`${p.name}: ${slotLong(slot)}`);
  const t = sel.tactics(); const next = t.slots.find((x) => x.pid == null);
  ui.slot = next ? next.slot : null; refresh(); return true;
}

// ------------------------------------------------------------------ Kadro (#/kadro), v3: views, columns, sort, markers, menu
// Views are column presets (?v=gen|tac|fit|contract|stats|dev|attr; Merkez links to fit, contract, stats). Each view's
// column set can be changed with the column picker and is saved per view. Sorting: click a header; shift click adds a
// second (and third) key. Rows: click selects (side summary), double click / Enter opens the profile, right click or
// long press (or the ⋯ button, or the menu key) opens the player menu: XI / bench / out of squad, track, compare, list.

const VIEWS = [
  { v: 'gen', l: 'Genel' }, { v: 'tac', l: 'Taktik' }, { v: 'fit', l: 'Kondisyon' }, { v: 'contract', l: 'Sözleşme' },
  { v: 'stats', l: 'İstatistik' }, { v: 'dev', l: 'Gelişim' }, { v: 'attr', l: 'Özellikler' }, { v: 'depth', l: 'Derinlik' },
];
/** Older names still found in links and saves. */
const VIEW_ALIAS = { phys: 'fit', con: 'contract', general: 'gen', derinlik: 'depth' };
export const viewOf = (v) => { const x = VIEW_ALIAS[v] || v; return VIEWS.some((y) => y.v === x) ? x : null; };
const ATTR_DEF = [...new Set([...LINE_KEYS.def, ...LINE_KEYS.mid, ...LINE_KEYS.att])];
const VIEW_COLS = {
  gen: ['no', 'face', 'name', 'posAll', 'age', 'flag', 'stars', 'pstars', 'cond', 'sharp', 'morI', 'form5', 'avg', 'appsG', 'val', 'wage', 'until'],
  tac: ['pos', 'name', 'st', 'slot', 'posAll', 'ovr', 'cond', 'sharp', 'form5', 'keys'],
  depth: ['pos', 'name'],
  fit: ['pos', 'name', 'st', 'cond', 'sharp', 'mor', 'inj', 'apps', 'min', 'form'],
  contract: ['pos', 'name', 'st', 'age', 'role', 'wage', 'until', 'left', 'rel', 'val'],
  stats: ['pos', 'name', 'st', 'apps', 'min', 'g', 'a', 'ga90', 'pom', 'cards', 'avg'],
  dev: ['pos', 'name', 'age', 'ovr', 'pot', 'gap', 'dev', 'pstars'],
  attr: ['pos', 'name', 'ovr', ...ATTR_DEF.map((k) => `a:${k}`)],
};
const VIEW_SORT = { depth: [{ k: 'pos', dir: 1 }], gen: [{ k: 'pos', dir: 1 }], tac: [{ k: 'pos', dir: 1 }], fit: [{ k: 'cond', dir: 1 }], contract: [{ k: 'until', dir: 1 }], stats: [{ k: 'apps', dir: -1 }, { k: 'avg', dir: -1 }], dev: [{ k: 'gap', dir: -1 }], attr: [{ k: 'pos', dir: 1 }] };
/** Who to show: whole squad, or one of the squad-status filters. */
const FILTERS = [
  { v: 'all', l: 'Hepsi' }, { v: 'xi', l: 'İlk 11' }, { v: 'bench', l: 'Yedekler' }, { v: 'young', l: 'Gençler' }, { v: 'listed', l: 'Satışta' },
  { v: 'loan', l: 'Kiralık' }, { v: 'inj', l: 'Sakat' }, { v: 'unav', l: 'Cezalı' }, { v: 'out', l: 'Kadro dışı' }, { v: 'exp', l: 'Sezon sonu bitiyor' },
];
Object.assign(ui, { sortBy: {}, flt: 'all', q: '', colOpen: false });

const mLeft = (until) => (until ? fmt.diff(sel.date(), until) / 30.4 : null);
const xiIds = () => new Set((sel.tactics()?.slots || []).map((s) => s.pid).filter((x) => x != null));
const benchIds = () => new Set(sel.tactics()?.bench || []);
/** Squad status of a player in the current tactic: 'xi' | 'bench' | 'out'. */
const squadState = (p, xi = xiIds(), bench = benchIds()) => (xi.has(p.id) ? 'xi' : bench.has(p.id) ? 'bench' : 'out');

/** Status markers, in reading order. Each: [code, class, explanation]. Pure on the player view and the two id sets. */
export function marksOf(p, xi, bench, today) {
  const out = [];
  if (xi?.has(p.id)) out.push(['İ11', 'xi', "İlk 11'de"]); else if (bench?.has(p.id)) out.push(['YDK', 'sub', 'Yedek kulübesinde']);
  if (p.inj) out.push(['SAK', 'inj', `Sakat: ${p.inj.type || 'sakatlık'}${p.inj.until ? `, dönüş ${fmt.dm(p.inj.until)}` : ''}`]);
  if (p.ban) out.push(['CEZ', 'ban', `${p.ban} maç cezalı`]);
  if (!p.inj && p.cond != null && p.cond < 80) out.push(['YRG', 'tir', `Yorgun: kondisyon %${p.cond}`]);
  if (p.wantsAway) out.push(['AYR', 'unh', 'Ayrılmak istiyor']); else if (p.morale != null && p.morale < 40) out.push(['MTS', 'unh', `Mutsuz: moral ${p.morale}`]);
  if (p.until && today && fmt.diff(today, p.until) <= 183) out.push(['SÖZ', 'ctr', `Sözleşmesi ${fmt.until(p.until)} bitiyor`]);
  if (p.listed) out.push(['LST', 'lst', 'Transfer listesinde']);
  const ln = p.p?.con?.loan; if (ln) out.push(['KRL', 'loan', `Kiralık${ln.until ? `, ${fmt.dm(ln.until)} tarihine kadar` : ''}`]);
  if (p.shortlisted) out.push(['TKP', 'new', 'Takip listende']);
  return out;
}
export const MARK_LEGEND = [['İ11', 'xi', "İlk 11'de"], ['YDK', 'sub', 'Yedek kulübesinde'], ['SAK', 'inj', 'Sakat'], ['CEZ', 'ban', 'Cezalı'], ['YRG', 'tir', 'Kondisyonu %80 altında'],
  ['MTS', 'unh', 'Mutsuz'], ['AYR', 'unh', 'Ayrılmak istiyor'], ['SÖZ', 'ctr', 'Sözleşmesi 6 ay içinde bitiyor'], ['LST', 'lst', 'Transfer listesinde'], ['KRL', 'loan', 'Kiralık oyuncu'], ['TKP', 'new', 'Takip listende']];
const marksEl = (list) => h('span', { class: 'kx-st', 'aria-label': list.map((m) => m[2]).join(', ') || 'Durum normal' }, list.map(([c, k, t]) => h('i', { class: k, 'data-tip': t, 'aria-hidden': 'true' }, c)));

/** Morale as a small coloured face-dot, word in the tooltip. */
const moraleDot = (p) => { const m = p.morale ?? 60; const k = p.wantsAway || m < 40 ? 'lo' : m < 55 ? 'md' : m >= 70 ? 'hi' : 'ok';
  return h('span', { class: `sq5-mor is-${k}`, role: 'img', 'aria-label': `Moral: ${moraleWord(m)}`, 'data-tip': `${moraleWord(m)}${p.wantsAway ? ', ayrılmak istiyor' : ''}` }, h('i', null, k === 'lo' ? '▼' : k === 'hi' ? '▲' : '●')); };
/** Last five ratings as five small tiles (empty tiles for matches he did not play). */
export function form5(f) {
  const r = (f?.log || []).slice(-5); const pad = Array.from({ length: 5 - r.length }, () => null);
  const tone = (v) => (v >= 7.5 ? 'hi' : v >= 6.8 ? 'ok' : v >= 6.2 ? 'md' : 'lo');
  return h('span', { class: 'sq5-f5', role: 'img', 'aria-label': r.length ? `Son ${r.length} maç: ${r.map((m) => fmt.dec(m.rating, 1)).join(', ')}` : 'Son maçlarda oynamadı' },
    [...pad, ...r].map((m) => (m ? h('i', { class: `is-${tone(m.rating)}`, 'data-tip': `${fmt.dm(m.date)}: ${fmt.dec(m.rating, 1)}${m.motm ? ', maçın oyuncusu' : ''}` }, fmt.dec(m.rating, 1)) : h('i', { class: 'is-none' }, ''))));
}
/** The full column catalogue for the squad table, grouped for the picker. */
function squadCols(env) {
  const g1 = 'Genel', g2 = 'Durum', g3 = 'Sözleşme', g4 = 'İstatistik', g5 = 'Gelişim';
  const per90 = (p) => (p.stats.min >= 90 ? ((p.stats.g + p.stats.a) * 90) / p.stats.min : null);
  const cols = [
    { k: 'no', g: g1, l: '#', tip: 'Forma numarası', num: true, w: '40px', phone: false, sort: (p) => p.squadNo ?? null, cell: (p) => h('span', { class: 'mu' }, p.squadNo || '') },
    { k: 'pos', g: g1, l: 'Mvk', tip: 'Mevki', w: '56px', sort: posIdx, cell: (p) => posChip(p.pos[0]) },
    { k: 'face', g: g1, l: '', tip: 'Yüz', w: '40px', phone: false, cell: (p) => face(p, p.club, 28) },
    { k: 'name', g: g1, l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => { const m = env.marks(p).filter((x) => x[1] !== 'xi' && x[1] !== 'sub'); return [h('a', { href: `#/oyuncu/${p.id}` }, p.name), m.length ? marksEl(m) : null]; } },
    { k: 'flag', g: g1, l: 'Uyr.', tip: 'Uyruk', w: '48px', sort: (p) => p.nat, cell: (p) => h('span', { class: 'sq5-flag', 'data-tip': p.nat }, flag(p.nat, 20)) },
    { k: 'st', g: g1, l: 'Durum', tip: 'Durum işaretleri', sort: (p) => env.marks(p).filter((m) => m[1] !== 'xi' && m[1] !== 'sub').length || null, cell: (p) => marksEl(env.marks(p)) },
    { k: 'age', g: g1, l: 'Yaş', num: true, w: '44px', sort: (p) => p.age, cell: (p) => p.age },
    { k: 'nat', g: g1, l: 'Uyruk', w: '56px', sort: (p) => p.nat, cell: (p) => p.nat },
    { k: 'posAll', g: g1, l: 'Mevkiler', tip: 'Oynayabildiği mevkiler', sort: posIdx, cell: (p) => h('span', { class: 'mu' }, p.pos.map((x) => (POS[x] || [x])[0]).join(', ')) },
    { k: 'foot', g: g1, l: 'Ayak', sort: (p) => p.foot ?? null, cell: (p) => ({ R: 'Sağ', L: 'Sol', B: 'İki' }[p.foot] || p.foot || '') },
    { k: 'height', g: g1, l: 'Boy', num: true, sort: (p) => p.height ?? null, cell: (p) => (p.height ? `${p.height}` : '') },
    { k: 'ovr', g: g1, l: 'Güç', tip: 'Genel güç (1–100)', num: true, w: '52px', sort: (p) => p.ovr, cell: (p) => ovr(p) },
    { k: 'stars', g: g1, l: 'Yetenek', tip: 'Şu anki yetenek, kulübüne göre 5 yıldız', w: '78px', sort: starsKey, cell: (p) => starRow(p, 'ab', { size: 's' }) },
    { k: 'pstars', g: g1, l: 'Potansiyel', tip: 'Ulaşabileceği seviye, 5 yıldız', w: '84px', sort: (p) => starsOf(p).hi ?? null, cell: (p) => starRow(p, 'pot', { size: 's' }) },
    { k: 'slot', g: g1, l: 'Taktik rolü', sort: (p) => { const s = slotOf(p.id); return s?.name ? `0${s.name}` : s?.bench ? '1' : '2'; }, cell: (p) => { const s = slotOf(p.id); return s?.name ? s.name : s?.bench ? h('span', { class: 'mu' }, 'Yedek') : h('span', { class: 'dim' }, 'Kadro dışı'); } },
    { k: 'role', g: g1, l: 'Statü', tip: 'Sözleşmedeki takım içi statü', sort: (p) => ['star', 'first', 'rotation', 'backup', 'youth'].indexOf(p.role), cell: (p) => ROLE_WORD[p.role] || '' },
    { k: 'keys', g: g1, l: 'Kritik özellikler', tip: 'Mevkisi için en önemli dört özellik', cell: (p) => attrStrip(p, keysFor(p, 4)) },
    { k: 'cond', g: g2, l: 'Kond.', tip: 'Kondisyon', num: true, w: '58px', sort: (p) => p.cond, cell: (p) => h('span', { class: p.cond < 75 ? 'kx-down' : p.cond < 85 ? 'kx-warn' : '' }, `%${p.cond}`) },
    { k: 'sharp', g: g2, l: 'Keskinlik', tip: 'Maç keskinliği: oynadıkça artar', num: true, sort: (p) => p.sharp, cell: (p) => h('span', { class: p.sharp < 50 ? 'kx-warn' : '' }, `%${p.sharp}`) },
    { k: 'morI', g: g2, l: 'Mrl', tip: 'Moral', w: '44px', sort: (p) => p.morale, cell: (p) => moraleDot(p) },
    { k: 'form5', g: g2, l: 'Son 5', tip: 'Son 5 maçın puanları (eskiden yeniye)', w: '96px', sort: (p) => env.form(p.id).avg, cell: (p) => form5(env.form(p.id)) },
    { k: 'mor', g: g2, l: 'Moral', w: '84px', sort: (p) => p.morale, cell: (p) => h('span', { class: p.morale < 40 ? 'kx-down' : p.morale >= 70 ? 'kx-up' : '' }, moraleWord(p.morale)) },
    { k: 'form', g: g2, l: 'Form', tip: 'Son 5 maçın ortalama puanı', num: true, w: '52px', sort: (p) => formAvg(p), cell: formCell },
    { k: 'inj', g: g2, l: 'Sakatlık', sort: (p) => (p.inj?.until || (p.ban ? '0' : null)), cell: (p) => (p.inj ? `${p.inj.type || 'Sakat'}, ${fmt.dm(p.inj.until)}` : p.ban ? `${p.ban} maç ceza` : h('span', { class: 'dim' }, '–')) },
    { k: 'wage', g: g3, l: 'Haftalık', tip: 'Haftalık maaş', num: true, sort: (p) => p.wage, cell: (p) => fmt.money(p.wage) },
    { k: 'until', g: g3, l: 'Bitiş', tip: 'Sözleşme bitişi', num: true, sort: (p) => p.until, cell: (p) => (p.until ? h('span', { class: untilTone(p.until) }, fmt.until(p.until)) : '') },
    { k: 'left', g: g3, l: 'Kalan', tip: 'Sözleşmede kalan ay', num: true, sort: (p) => mLeft(p.until), cell: (p) => { const m = mLeft(p.until); return m == null ? '' : h('span', { class: m <= 6 ? 'kx-down' : m <= 12 ? 'kx-warn' : '' }, `${Math.max(0, Math.round(m))} ay`); } },
    { k: 'rel', g: g3, l: 'Serbest kalma', num: true, sort: (p) => p.release ?? null, cell: (p) => (p.release ? fmt.money(p.release) : h('span', { class: 'mu' }, 'Yok')) },
    { k: 'val', g: g3, l: 'Değer', num: true, sort: (p) => p.value, cell: (p) => fmt.money(p.value) },
    { k: 'apps', g: g4, l: 'Maç', num: true, sort: (p) => p.stats.apps, cell: (p) => p.stats.apps },
    { k: 'min', g: g4, l: 'Dk', tip: 'Oynadığı dakika', num: true, sort: (p) => p.stats.min, cell: (p) => fmt.int(p.stats.min) },
    { k: 'g', g: g4, l: 'Gol', num: true, sort: (p) => p.stats.g, cell: (p) => p.stats.g },
    { k: 'a', g: g4, l: 'Asist', num: true, sort: (p) => p.stats.a, cell: (p) => p.stats.a },
    { k: 'ga90', g: g4, l: 'G+A/90', tip: '90 dakikada gol ve asist (en az 90 dakika)', num: true, sort: per90, cell: (p) => { const v = per90(p); return v == null ? h('span', { class: 'mu' }, '–') : fmt.dec(v, 2); } },
    { k: 'pom', g: g4, l: 'MO', tip: 'Maçın oyuncusu seçilme', num: true, sort: (p) => p.stats.pom || 0, cell: (p) => p.stats.pom || '' },
    { k: 'cards', g: g4, l: 'Kart', num: true, sort: (p) => p.stats.yc + p.stats.rc * 3, cell: (p) => (p.stats.yc || p.stats.rc ? h('span', { class: 'sq-cards' }, p.stats.yc ? h('span', null, h('i', { class: 'ev-y' }), p.stats.yc) : null, p.stats.rc ? h('span', null, h('i', { class: 'ev-r' }), p.stats.rc) : null) : '') },
    { k: 'appsG', g: g4, l: 'Maç/Gol', tip: 'Bu sezon maç ve gol', num: true, sort: (p) => p.stats.apps * 100 + p.stats.g, cell: (p) => (p.stats.apps ? h('span', { class: 'num' }, `${p.stats.apps}`, h('small', { class: 'mu' }, ` / ${p.stats.g}`)) : h('span', { class: 'mu' }, '–')) },
    { k: 'avg', g: g4, l: 'Ort.', tip: 'Ortalama maç puanı', num: true, sort: (p) => (p.stats.apps ? p.stats.avgR : null), cell: (p) => (p.stats.apps ? h('b', null, fmt.dec(p.stats.avgR, 2)) : h('span', { class: 'mu' }, '–')) },
    { k: 'pot', g: g5, l: 'Pot.', tip: 'Potansiyel', num: true, sort: (p) => p.pot ?? (p.potR ? p.potR[1] : null), cell: (p) => pot(p) },
    { k: 'gap', g: g5, l: 'Gelişim payı', tip: 'Potansiyel eksi bugünkü güç', num: true, sort: (p) => (p.pot != null && p.ovr != null ? p.pot - p.ovr : null), cell: (p) => (p.pot != null && p.ovr != null ? h('span', { class: p.pot - p.ovr >= 8 ? 'kx-up' : '' }, `+${Math.max(0, p.pot - p.ovr)}`) : '') },
    { k: 'dev', g: g5, l: 'Gelişim çizgisi', tip: 'Dolu: bugünkü güç. Çerçeve: potansiyel.', w: '110px', cell: devBar },
  ];
  for (const gr of GROUPS) for (const k of gr.a) cols.push({ k: `a:${k}`, g: gr.n, l: ATTR3[k] || k, tip: ATTR[k], num: true, w: '44px', sort: (p) => midv(p.at?.[k]), cell: (p) => attr(p.at?.[k]) });
  return cols;
}

const filterOf = (f, p, env) => {
  if (f === 'xi') return env.xi.has(p.id);
  if (f === 'bench') return env.bench.has(p.id);
  if (f === 'out') return !env.xi.has(p.id) && !env.bench.has(p.id);
  if (f === 'unav') return !!p.ban;
  if (f === 'inj') return !!p.inj;
  if (f === 'young') return p.age <= 21;
  if (f === 'loan') return !!env.loan(p);
  if (f === 'exp') return env.exp.has(p.id);
  if (f === 'listed') return !!p.listed;
  return true;
};

// ------------------------------------------------------------------ player menu (right click / long press / ⋯)
/** Point anchor for the slot menu, so "İlk 11'e al" opens where the context menu was. */
const at = (x, y) => ({ getBoundingClientRect: () => ({ left: x, right: x, top: y, bottom: y }) });
export function playerMenu(p, where = null) {
  const t = sel.tactics(); const xi = xiIds(); const bench = benchIds();
  const state = squadState(p, xi, bench);
  const here = t?.slots.find((s) => s.pid === p.id);
  const pt = where || { x: Math.round(innerWidth / 2 - 130), y: 120 };
  const unav = p.inj || p.ban;
  const toBench = () => {
    if (here) { act.clearSlot(here.slot); toast(`${p.name} yedeğe alındı`); refresh(); return; }
    const ok = act.toBench ? act.toBench(p.id) : false;
    toast(ok ? `${p.name} yedeğe alındı` : 'Yedek kulübesi dolu (en çok 9 oyuncu)'); refresh();
  };
  const leave = () => { if (here) act.clearSlot(here.slot); act.fromBench?.(p.id); toast(`${p.name} kadro dışı bırakıldı`); refresh(); };
  return [
    { l: 'Profili aç', icon: 'user', href: `#/oyuncu/${p.id}` },
    '-',
    t ? { l: here ? 'Mevkisini değiştir' : "İlk 11'e al", icon: 'tactic', hint: unav ? (p.inj ? 'sakat' : 'cezalı') : null, run: () => slotMenu(p, at(pt.x, pt.y)) } : null,
    { l: 'Yedeğe al', icon: 'sub', disabled: state === 'bench' || (!here && !act.toBench), hint: state === 'bench' ? 'yedekte' : null, run: toBench },
    { l: 'Kadro dışı bırak', icon: 'minus', disabled: state === 'out' || (!here && !act.fromBench), hint: state === 'out' ? 'zaten dışında' : null, run: leave },
    '-',
    act.toggleShortlist ? { l: p.shortlisted ? 'Takipten çıkar' : 'Takibe al', icon: 'eye', run: () => { const on = act.toggleShortlist(p.id); toast(on ? `${p.name} takip listesinde` : `${p.name} takipten çıkarıldı`); refresh(); } } : null,
    { l: 'Karşılaştır', icon: 'columns', run: () => import('./compare.js').then((m) => m.cmpAdd(p.id)) },
    act.setListed ? { l: p.listed ? 'Transfer listesinden çıkar' : 'Transfer listesine koy', icon: 'transfer', run: () => { act.setListed(p.id, !p.listed); toast(p.listed ? `${p.name} listeden çıkarıldı` : `${p.name} transfer listesinde`); refresh(); } } : null,
    { l: 'Konuş', icon: 'mic', href: `#/oyuncu/${p.id}?t=talk` },
  ].filter(Boolean);
}
/** Menu items for a row event: keep the pointer position for the follow-up slot menu. */
let lastPt = null; let ptHooked = false;
function hookPt() {
  if (ptHooked) return; ptHooked = true;
  const keep = (e) => { if (e.clientX || e.clientY) lastPt = { x: e.clientX, y: e.clientY }; };
  document.addEventListener('contextmenu', keep, true); document.addEventListener('pointerdown', keep, true);
}
const menuFor = (p) => playerMenu(p, lastPt);

// ------------------------------------------------------------------ side summary and phone cards
function preview(p, env) {
  if (!p) return h('aside', { class: 'sq-pv' }, empty('user', 'Bir oyuncu seç', 'Satıra tıklayınca özet burada açılır. Sağ tık ya da uzun basış: işlemler.'));
  const key = (KEY_ATTR[p.pos[0]] || []).slice(0, 5);
  return h('aside', { class: 'sq-pv', 'aria-label': `${p.name} özeti` },
    h('button', { type: 'button', class: 'sq5-pvx', 'aria-label': 'Özeti kapat', 'data-tip': 'Özeti kapat', onclick: () => { ui.pick = null; refresh(); } }, '×'),
    h('div', { class: 'sq-pv__h' }, face(p, p.club, 76), h('div', null, posChip(p.pos[0]), h('h2', { class: 't-d3' }, p.name), h('p', { class: 'mu t-s' }, `${(slotOf(p.id)?.name) || ROLE_WORD[p.role] || ''}, ${p.age} yaş`), marksEl(env.marks(p)))),
    h('div', { class: 'sq-pv__k' }, h('div', null, h('small', null, 'Güç'), h('b', null, p.ovr)), h('div', null, h('small', null, 'Potansiyel'), h('b', null, p.pot ?? (p.potR ? p.potR.join('–') : '?'))), h('div', null, h('small', null, 'Değer'), h('b', null, fmt.money(p.value)))),
    h('div', null, h('small', { class: 'sq-pv__l' }, 'Gelişim çizgisi'), devBar(p)),
    h('div', null, h('small', { class: 'sq-pv__l' }, 'Mevkisi için kritik'), h('ul', { class: 'sq-pv__a' }, key.map((k) => h('li', null, h('span', null, ATTR[k]), attr(p.at[k]))))),
    h('div', null, h('small', { class: 'sq-pv__l' }, 'Son 5 maç'), form5(env.form(p.id))),
    facts([['Sözleşme', fmt.until(p.until)], ['Haftalık maaş', fmt.wage(p.wage)], ['Moral', moraleWord(p.morale)]]),
    h('div', { class: 'sq-pv__f' }, putBtn(p, { cls: 'sq-put--big', label: 'Mevkiye koy' }), btn('Profili aç', { kind: 'pri', href: `#/oyuncu/${p.id}` }),
      ctxBtn(() => playerMenu(p, lastPt), { title: () => p.name, label: 'Diğer işlemler' })),
    h('button', { type: 'button', class: ['sq5-arm', ui.arm && 'is-on'], 'aria-pressed': String(ui.arm), onclick: () => { ui.arm = !ui.arm; refresh(); } },
      icon('columns', { size: 14 }), ui.arm ? 'Listeden ikinci oyuncuyu seç' : 'Yanına bir oyuncu koyup karşılaştır', h('small', null, ui.arm ? 'Vazgeçmek için tekrar bas' : 'Kısayol: Ctrl ya da Shift ile tıkla')));
}

/** Quick compare in the side pane: the selected player against a second one, headline figures and the first player's key attributes. */
function comparePane(a, b, env) {
  const fa = env.form(a.id), fb = env.form(b.id);
  const val = (x) => (Array.isArray(x) ? (x[0] + x[1]) / 2 : x);
  const row = (l, va, vb, o = {}) => { const na = o.n ? o.n(a) : va, nb = o.n ? o.n(b) : vb; const lo = o.lower;
    const win = na == null || nb == null || na === nb ? 0 : (lo ? na < nb : na > nb) ? -1 : 1;
    return h('tr', null, h('td', { class: ['r', win < 0 && 'is-win'] }, o.f ? o.f(a, va) : va ?? '–'), h('th', { scope: 'row' }, l), h('td', { class: win > 0 && 'is-win' }, o.f ? o.f(b, vb) : vb ?? '–')); };
  const key = (KEY_ATTR[a.pos[0]] || []).slice(0, 6);
  const sameLine = lineOf(a) === lineOf(b);
  const keys = sameLine ? key : [...new Set([...key.slice(0, 3), ...(KEY_ATTR[b.pos[0]] || []).slice(0, 3)])];
  const cell = (p) => h('div', { class: 'sq5-cmp__p' }, face(p, p.club, 56), h('a', { href: `#/oyuncu/${p.id}` }, p.name), h('span', null, posChip(p.pos[0]), ` ${p.age} yaş`));
  return h('aside', { class: ['sq-pv', 'sq5-cmp'], 'aria-label': `${a.name} ve ${b.name} karşılaştırması` },
    h('button', { type: 'button', class: 'sq5-pvx', 'aria-label': 'Karşılaştırmayı kapat', 'data-tip': 'Karşılaştırmayı kapat', onclick: () => { ui.cmp = null; refresh(); } }, '×'),
    h('small', { class: 'sq-pv__l' }, 'Hızlı karşılaştırma'),
    h('div', { class: 'sq5-cmp__h' }, cell(a), h('b', { class: 'sq5-cmp__vs' }, 'vs'), cell(b)),
    h('table', { class: 'sq5-cmp__t' }, h('tbody', null,
      row('Güç', a.ovr, b.ovr),
      row('Potansiyel', a.pot ?? (a.potR ? a.potR.join('–') : '?'), b.pot ?? (b.potR ? b.potR.join('–') : '?'), { n: (p) => p.pot ?? (p.potR ? p.potR[1] : null) }),
      row('Kondisyon', `%${a.cond}`, `%${b.cond}`, { n: (p) => p.cond }),
      row('Keskinlik', `%${a.sharp}`, `%${b.sharp}`, { n: (p) => p.sharp }),
      row('Son 5 ort.', fa.avg != null ? fmt.dec(fa.avg, 1) : null, fb.avg != null ? fmt.dec(fb.avg, 1) : null, { n: (p) => env.form(p.id).avg }),
      row('Maç / gol', `${a.stats.apps} / ${a.stats.g}`, `${b.stats.apps} / ${b.stats.g}`, { n: (p) => p.stats.apps + p.stats.g }),
      row('Moral', moraleWord(a.morale), moraleWord(b.morale), { n: (p) => p.morale }),
      row('Değer', fmt.money(a.value), fmt.money(b.value), { n: (p) => p.value }),
      row('Haftalık', fmt.money(a.wage), fmt.money(b.wage), { n: (p) => p.wage, lower: true }),
      row('Sözleşme', a.until ? fmt.until(a.until) : null, b.until ? fmt.until(b.until) : null, { n: (p) => p.until || null }))),
    h('small', { class: 'sq-pv__l' }, sameLine ? `${POS[a.pos[0]]?.[1] || a.pos[0]} için kritik` : 'Kritik özellikler'),
    h('table', { class: 'sq5-cmp__t sq5-cmp__t--a' }, h('tbody', null, keys.map((k) => row(ATTR[k] || k, attr(a.at?.[k]), attr(b.at?.[k]), { n: (p) => val(p.at?.[k]) ?? null, f: (_, v) => v })))),
    h('div', { class: 'sq-pv__f' }, btn('Tam karşılaştırma', { kind: 'pri', icon: 'columns', href: `#/karsilastir?p=${a.id},${b.id}` }),
      btn('Yer değiştir', { kind: 'sec', onClick: () => { ui.pick = b.id; ui.cmp = a.id; refresh(); } })));
}

/** Phone: a card list; the second line follows the chosen view. Long press opens the player menu. */
function cardList(rows, env) {
  const groups = [];
  const sorted = ui.view === 'gen' || ui.view === 'tac' || ui.view === 'attr' ? rows.slice().sort((a, b) => posIdx(a) - posIdx(b)) : sortRows(rows, env.cols, env.sort);
  const byLine = env.sort[0]?.k === 'pos';
  for (const p of sorted) {
    const g = byLine ? lineOf(p) : 'all'; let last = groups[groups.length - 1];
    if (!last || last.g !== g) groups.push(last = { g, list: [] });
    last.list.push(p);
  }
  const line = (p) => {
    if (ui.view === 'fit') return ['', `Kondisyon %${p.cond} · maç formu %${p.sharp} · ${moraleWord(p.morale).toLocaleLowerCase('tr')}`];
    if (ui.view === 'contract') return [mLeft(p.until) <= 6 ? 'neg' : '', `${p.until ? fmt.until(p.until) : 'Sözleşme yok'} · ${fmt.wage(p.wage)}`];
    if (ui.view === 'stats') return ['', `${p.stats.apps} maç · ${p.stats.g} gol · ${p.stats.a} asist · ort. ${p.stats.apps ? fmt.dec(p.stats.avgR, 2) : '–'}`];
    if (ui.view === 'dev') return ['', `${p.age} yaş · güç ${p.ovr} · potansiyel ${p.pot ?? (p.potR ? p.potR.join('–') : '?')}`];
    return p.inj ? ['neg', `Sakat, ${p.inj.until ? fmt.dm(p.inj.until) : ''} dönüş`] : p.ban ? ['neg', `Cezalı, ${p.ban} maç`] : p.wantsAway ? ['warn', 'Ayrılmak istiyor']
      : p.cond < 80 ? ['warn', `Kondisyon %${p.cond}`] : [p.morale >= 70 ? 'acc' : 'mu', `${slotOf(p.id)?.name || ROLE_WORD[p.role] || 'Kadroda'}, moral ${moraleWord(p.morale).toLocaleLowerCase('tr')}`];
  };
  return h('div', { class: 'sq-cards' }, groups.map(({ g, list }) => h('section', null, g !== 'all' ? h('h2', { class: 'sq-cards__g', 'data-q-card': list.map((p) => p.name).join(' ').toLocaleLowerCase('tr') }, LINE_NAME[g], h('small', null, String(list.length))) : null,
    h('ul', null, list.map((p) => { const [tone, txt] = line(p);
      const a = h('a', { href: `#/oyuncu/${p.id}`, onclick: (e) => { if (placeInSlot(p)) e.preventDefault(); }, class: ['sq-card', (p.inj || p.ban) && 'is-dim'] }, face(p, p.club, 40),
        h('span', { class: 'sq-card__t' }, h('b', null, p.name), h('small', { class: `is-${tone}` }, txt), h('span', { class: 'sq5-cardx' }, marksEl(env.marks(p)), env.form(p.id).log.length ? form5(env.form(p.id)) : null)), posChip(p.pos[0]), h('span', { class: 'sq-card__o' }, ovr(p), starsEl(p, { size: 's' })));
      ctxOn(a, () => menuFor(p), { title: p.name });
      return h('li', { 'data-q-card': p.name.toLocaleLowerCase('tr') }, a, putBtn(p, { cls: 'sq-put--card', label: '+' })); })))));
}

/** Row status colour, strongest first: injured, banned, wants away / unhappy, transfer-listed, on loan. */
function rowTone(p, env) {
  if (p.inj) return 'is-inj';
  if (p.ban) return 'is-ban';
  if (p.wantsAway || p.morale < 40) return 'is-unh';
  if (p.listed) return 'is-lst';
  if (env.loan(p)) return 'is-loan';
  return '';
}

/** Squad planner: size against registration limits, foreigners, ages, wage bill against budget, expiring deals, availability. */
function planStrip(all, env, k) {
  const pl = D.squadPlan();
  const tile = (l, v, sub, tone, o = {}) => h(o.on ? 'button' : 'div', { class: ['sq5-pt', tone && `is-${tone}`, o.on && 'is-btn'], type: o.on ? 'button' : null, onclick: o.on || null, 'data-tip': o.tip || null },
    h('small', null, l), h('b', { class: 'num' }, v), sub ? h('span', null, sub) : null, o.bar != null ? h('i', { class: 'sq5-pt__bar', 'aria-hidden': 'true' }, h('u', { style: { width: `${Math.min(100, o.bar)}%` } })) : null);
  const flt = (v) => () => { ui.flt = v; ui.line = 'all'; if (ui.view === 'depth') ui.view = 'gen'; refresh(); };
  if (!pl) return null;
  const over = pl.max && pl.n > pl.max; const under = pl.min && pl.n < pl.min;
  const wPct = pl.wageBudget ? pl.wages / pl.wageBudget * 100 : null;
  return h('section', { class: 'sq5-plan', 'aria-label': 'Kadro planı', 'data-hscroll': '' },
    tile('Kadro', `${pl.n}${pl.max ? `/${pl.max}` : ''}`, over ? tl('{n} fazla oyuncu', '{n} over the limit', { n: pl.n - pl.max }) : under ? tl('En az {n} gerekli', 'At least {n} needed', { n: pl.min }) : tl('Kayıt sınırı {n}', 'Registration limit {n}', { n: pl.max }), over || under ? 'neg' : '', { bar: pl.max ? pl.n / pl.max * 100 : null, tip: 'Lig kayıt kuralı: en çok ve en az oyuncu' }),
    tile('Yabancı', `${pl.foreign}${pl.foreignMax != null ? `/${pl.foreignMax}` : ''}`, pl.foreignMax != null ? (pl.foreign > pl.foreignMax ? 'Sınır aşıldı' : 'Yabancı sınırı') : 'Sınır yok', pl.foreignMax != null && pl.foreign > pl.foreignMax ? 'neg' : ''),
    tile('Ortalama yaş', fmt.dec(pl.avgAge, 1), tl('{u} genç · {o} otuz üstü', '{u} U21 · {o} over 30', { u: pl.u21, o: pl.over30 }), '', { on: flt('young'), tip: 'Gençleri göster' }),
    tile('Haftalık maaş', fmt.money(pl.wages), pl.wageBudget ? tl('Bütçe {b} · %{p}', 'Budget {b} · {p}%', { b: fmt.money(pl.wageBudget), p: Math.round(wPct) }) : null, wPct > 100 ? 'neg' : wPct > 92 ? 'warn' : '', { bar: wPct }),
    tile('Sezon sonu biten', String(pl.expiring.length), tl('{d} itibarıyla · {r} ilk 11', 'by {d} · {r} starters', { d: fmt.until(pl.expiringEnd), r: pl.expiring.filter((id) => env.xi.has(id)).length }), pl.expiring.filter((id) => env.xi.has(id)).length >= 3 ? 'warn' : '', { on: flt('exp'), tip: 'Sözleşmesi bu sezon sonunda bitenleri göster' }),
    tile('Forma giyemez', String(pl.injured + pl.banned), tl('{i} sakat · {b} cezalı', '{i} injured · {b} banned', { i: pl.injured, b: pl.banned }), pl.injured + pl.banned ? 'neg' : 'ok', { on: flt(pl.injured || !pl.banned ? 'inj' : 'unav'), tip: 'Forma giyemeyenleri göster' }),
    (() => { const thin = env.depth.filter((g) => g.state === 'thin'), hole = env.depth.filter((g) => g.state === 'hole'); const n = thin.length + hole.length;
      return tile('Derinlik', n ? tl('{n} zayıf', '{n} weak', { n }) : 'Tam', n ? [...hole, ...thin].map((g) => POS[g.pos]?.[0] || g.pos).join(', ') : tl('{n} mevkide yedek var', 'Cover in all {n} positions', { n: env.depth.length }), hole.length ? 'neg' : thin.length ? 'warn' : 'ok',
        { on: () => { ui.view = 'depth'; history.replaceState(null, '', '#/kadro?v=depth'); refresh(); }, tip: 'Mevki mevki derinliği göster' }); })());
}

/** Depth chart: the shape laid out on a pitch (own goal left), each position with its first, second and third choice, the
 * quality drop to the cover, and thin spots flagged. Columns are lines of the shape; only lines the shape uses are drawn. */
const DEPTH_COL = { GK: 1, DL: 2, DC: 2, DR: 2, WBL: 3, WBR: 3, DM: 3, ML: 4, MC: 4, MR: 4, AML: 5, AMC: 5, AMR: 5, ST: 6 };
const DEPTH_ROW = { GK: 2, DL: 1, DC: 2, DR: 3, WBL: 1, WBR: 3, DM: 2, ML: 1, MC: 2, MR: 3, AML: 1, AMC: 2, AMR: 3, ST: 2 };
const DEPTH_STATE = { ok: ['Yeterli', 'ok'], thin: ['İnce', 'warn'], hole: ['Eksik', 'neg'] };
/** Depth groups for the current shape (shared by the depth view and the planner strip). */
function depthGroups() {
  const t = sel.tactics(); if (!t) return [];
  let defs = []; try { defs = sel.formation(t.formation) || []; } catch { defs = []; }
  return D.squadDepth(t.slots.map((s, i) => ({ slot: s.slot, g: s.g || defs[i]?.g })));
}
function depthView(env) {
  const t = sel.tactics(); if (!t) return empty('squad', 'Taktik yok', 'Derinlik için önce bir diziliş seç.');
  const groups = env.depth;
  const xiOf = new Map(t.slots.filter((s) => s.pid != null).map((s) => [s.pid, s.slot]));
  const holes = groups.filter((g) => g.state !== 'ok');
  const usedCols = [...new Set(groups.map((g) => DEPTH_COL[g.pos] || 3))].sort((a, b) => a - b);
  const colOf = (pos) => usedCols.indexOf(DEPTH_COL[pos] || 3) + 1;
  /** Strength of the best available starter(s) and of the first available cover, per position. */
  const cover = (g) => { const av = g.list.filter((x) => !x.out); const first = av.slice(0, g.need); const back = av[g.need];
    const top = first.length ? Math.round(first.reduce((s, x) => s + x.ovr, 0) / first.length) : null;
    return { top, back: back ? back.ovr : null, drop: top != null && back ? back.ovr - top : null }; };
  const lineAvg = (line) => { const v = groups.filter((g) => (LINE[g.pos] || 'mid') === line).map(cover).filter((c) => c.top != null);
    const b = v.filter((c) => c.back != null);
    return v.length ? { top: Math.round(v.reduce((s, c) => s + c.top, 0) / v.length), back: b.length ? Math.round(b.reduce((s, c) => s + c.back, 0) / b.length) : null } : null; };
  return h('section', { class: 'sq5-depth', 'aria-label': 'Kadro derinliği' },
    h('header', { class: 'sq5-depth__h' }, h('b', null, `Kadro derinliği · ${t.formation}`),
      h('small', null, holes.length ? tl('{n} mevkide yedek eksik: {p}', '{n} positions lack cover: {p}', { n: holes.length, p: holes.map((g) => POS[g.pos]?.[0] || g.pos).join(', ') }) : 'Her mevkide en az bir sağlam yedek var'),
      h('span', { class: 'grow' }), h('span', { class: 'sq5-depth__leg' }, ['ok', 'thin', 'hole'].map((k) => h('span', { class: `is-${DEPTH_STATE[k][1]}` }, h('i'), DEPTH_STATE[k][0])))),
    h('div', { class: 'sq5-depth__lines' }, LINE_ORD.map((ln) => { const a = lineAvg(ln); if (!a) return null; const d = a.back != null ? a.back - a.top : null;
      return h('div', { class: 'sq5-dl' }, h('small', null, LINE_NAME[ln]), h('b', { class: 'num' }, a.top), h('span', null, 'İlk tercih'),
        h('b', { class: ['num', 'is-back'] }, a.back ?? '–'), h('span', null, 'Yedek'),
        d != null ? h('em', { class: d <= -8 ? 'is-neg' : d <= -4 ? 'is-warn' : 'is-ok', 'data-tip': 'İlk tercihten yedeğe geçince düşen güç' }, d > 0 ? `+${d}` : String(d)) : null); })),
    h('div', { class: 'sq5-depth__g', style: { 'grid-template-columns': `repeat(${usedCols.length}, minmax(0, 1fr))` } }, groups.map((g) => {
      const [w, tone] = DEPTH_STATE[g.state]; const cv = cover(g);
      return h('article', { class: ['sq5-dc', `is-${tone}`], style: { 'grid-column': String(colOf(g.pos)), 'grid-row': String(DEPTH_ROW[g.pos] || 2) } },
        h('header', null, posChip(g.pos), h('span', { 'data-tip': POS[g.pos]?.[1] || g.pos }, POS[g.pos]?.[1] || g.pos, g.need > 1 ? h('small', null, ` ×${g.need}`) : null), h('em', { class: `is-${tone}` }, w)),
        h('ol', null, g.list.slice(0, Math.max(3, g.need + 1)).map((x, i) => { const p = sel.player(x.id); if (!p) return null;
          return h('li', { class: [x.out && 'is-out', i < g.need && 'is-1st'] }, h('span', { class: 'sq5-dc__n' }, i + 1),
            h('a', { href: `#/oyuncu/${p.id}`, 'data-tip': `${p.name}, ${p.age} yaş: ${D.COMP_TR[x.k] || ''}${xiOf.has(p.id) ? `, ilk 11'de (${slotAbbr(xiOf.get(p.id))})` : ''}${x.out ? (p.inj ? ', sakat' : ', cezalı') : ''}${!x.out && p.cond < 80 ? `, kondisyon %${p.cond}` : ''}` }, p.name.split(' ').slice(-1)[0]),
            x.out ? h('i', { class: 'sq5-dc__x' }, p.inj ? 'SAK' : 'CEZ') : xiOf.has(p.id) ? h('i', { class: 'sq5-dc__xi' }, slotAbbr(xiOf.get(p.id))) : h('i', { class: 'sq5-dc__age' }, p.age),
            h('span', { class: `sq5-dc__c is-${x.k}`, 'aria-label': D.COMP_TR[x.k] }), h('b', { class: 'num' }, x.ovr)); }),
          g.list.length ? null : h('li', { class: 'is-empty' }, 'Bu mevkide oynayabilen yok')),
        cv.drop != null ? h('footer', { class: cv.drop <= -8 ? 'is-neg' : cv.drop <= -4 ? 'is-warn' : '' }, h('span', null, 'Yedeğe geçince'), h('b', { class: 'num' }, cv.drop > 0 ? `+${cv.drop}` : String(cv.drop)))
          : h('footer', { class: 'is-neg' }, h('span', null, 'Sağlam yedek yok')));
    })),
    h('p', { class: 'sq5-depth__f mu t-s' }, 'Sıralama: o mevkideki güç (mevki yetkinliği dahil). Nokta rengi: doğal, usta ya da yeterli. Rozet: ilk 11\'deki mevkisi ya da yaşı. Sakat ve cezalılar listede kalır ama sayılmaz.'));
}

function squad(params = {}, ctx = {}) {
  hookPt();
  const qv = viewOf(ctx.query?.v); if (qv) ui.view = qv;
  if (!viewOf(ui.view)) ui.view = 'gen';
  const view = ui.view;
  const all = sel.squad();
  const env = { xi: xiIds(), bench: benchIds(), today: sel.date() };
  env.marks = (p) => marksOf(p, env.xi, env.bench, env.today);
  const forms = D.squadForms(all.map((p) => p.id), 5);
  env.form = (id) => forms.get(id) || { log: [], ratings: [], avg: null };
  env.loan = (p) => !!p.p?.con?.loan;
  env.cols = squadCols(env);
  env.depth = depthGroups();
  env.exp = new Set(D.squadPlan()?.expiring || []);
  const store = typeof localStorage !== 'undefined' ? localStorage : null;
  const show = loadCols(store, `squad-${view}`, VIEW_COLS[view], env.cols);
  env.sort = ui.sortBy[view] || VIEW_SORT[view];
  /** With the side pane open, wide column sets drop their least needed columns so the table still fits beside it. */
  const PANE_HIDE = new Set(['no', 'flag', 'pstars', 'sharp', 'appsG', 'wage', 'keys']);
  const showT = ui.pick != null && view !== 'depth' && show.length > 11 ? show.filter((k) => !PANE_HIDE.has(k)) : show;
  const rows = all.filter((p) => (ui.line === 'all' || lineOf(p) === ui.line) && filterOf(ui.flt, p, env));
  if (ui.pick && !all.some((p) => p.id === ui.pick)) ui.pick = null;
  const cur = view === 'depth' ? null : all.find((p) => p.id === ui.pick) || null;
  if (!cur || ui.cmp === ui.pick) ui.cmp = null;
  const cmp = cur && ui.cmp != null ? all.find((p) => p.id === ui.cmp) || null : null; if (!cmp) ui.cmp = null;
  const totalVal = all.reduce((s, p) => s + p.value, 0); const wages = all.reduce((s, p) => s + p.wage, 0);
  const avgAge = all.reduce((s, p) => s + p.age, 0) / Math.max(1, all.length);
  const foreign = all.filter((p) => p.nat !== sel.me().club.country).length;
  const out = all.filter((p) => p.inj || p.ban).length;
  const count = (f) => all.filter((p) => (ui.line === 'all' || lineOf(p) === ui.line) && filterOf(f, p, env)).length;
  const setView = (v) => { ui.view = v; history.replaceState(null, '', `#/kadro?v=${v}`); refresh(); };
  const q = ui.q.trim().toLocaleLowerCase('tr');
  const shown = q ? rows.filter((p) => p.name.toLocaleLowerCase('tr').includes(q)) : rows;
  const main = h('div', { class: 'sq-main' },
    xiStrip(),
    h('div', { class: 'kx-bar', role: 'toolbar', 'aria-label': 'Görünüm', 'data-hscroll': '' },
      h('div', { class: 'kx-chips', role: 'tablist', 'aria-label': 'Görünüm' }, VIEWS.map((x) => h('button', { type: 'button', role: 'tab', class: ['kx-chip', view === x.v && 'is-on'], 'aria-selected': String(view === x.v), 'data-view': x.v, onclick: () => setView(x.v) }, x.l))),
      h('span', { class: 'kx-bar__sp' }),
      view === 'depth' ? null : colPicker({ id: `squad-${view}`, cols: env.cols, show, def: VIEW_COLS[view], open: ui.colOpen, onToggle: (o) => { ui.colOpen = o; }, onChange: () => refresh() }),
      h('details', { class: 'kx-legend k-nophone' }, h('summary', { class: 'kx-chip' }, 'İşaretler'),
        h('dl', { class: 'kx-legend__m' }, MARK_LEGEND.map(([c, k, t]) => h('div', null, h('dt', { class: 'kx-st' }, h('i', { class: k }, c)), h('dd', null, t)))))),
    view === 'depth' ? null : h('div', { class: 'kx-bar', 'data-hscroll': '' },
      seg([{ v: 'all', l: 'Tümü' }, { v: 'gk', l: 'Kaleci' }, { v: 'def', l: 'Savunma' }, { v: 'mid', l: 'Orta saha' }, { v: 'att', l: 'Hücum' }], ui.line, (v) => { ui.line = v; refresh(); }, { label: 'Hat' }),
      h('div', { class: 'kx-chips', role: 'group', 'aria-label': 'Kadro durumu' }, FILTERS.map((f) => { const n = f.v === 'all' ? null : count(f.v);
        return f.v !== 'all' && !n && ui.flt !== f.v ? null : h('button', { type: 'button', class: ['kx-chip', ui.flt === f.v && 'is-on'], 'aria-pressed': String(ui.flt === f.v), 'data-flt': f.v, onclick: () => { ui.flt = f.v; refresh(); } }, f.l, n != null ? h('em', null, String(n)) : null); })),
      h('span', { class: 'kx-bar__sp' }),
      h('input', { type: 'search', class: 'kx-search', placeholder: 'Oyuncu ara', 'aria-label': 'Kadroda oyuncu ara', value: ui.q,
        oninput: (e) => { ui.q = /** @type {HTMLInputElement} */ (e.target).value; filterRows(main, ui.q); } })),
    view === 'depth' ? depthView(env) : cardList(shown, env),
    view === 'depth' ? null : panel(null, { flush: true, cls: 'sq-tbl' }, kxTable({ id: `squad-${view}`, cols: env.cols, show: showT, rows: shown, sort: env.sort,
      onSort: (s) => { ui.sortBy[view] = s; refresh(); },
      group: lineOf, groupName: (g) => LINE_NAME[g], groupOn: env.sort[0]?.k === 'pos',
      rowKey: (p) => p.id, text: (p) => p.name,
      rowClass: (p) => [p.id === ui.pick && 'is-sel', p.id === ui.cmp && 'is-cmp', env.xi.has(p.id) && 'is-xi', rowTone(p, env)].filter(Boolean).join(' '),
      onRow: (p, e) => { if (placeInSlot(p)) return; if (matchMedia('(max-width: 1100px)').matches) { go(`#/oyuncu/${p.id}`); return; }
        // Ctrl/⌘/Shift click, or a click after "Karşılaştır", puts a second player beside the selected one.
        if (ui.pick && ui.pick !== p.id && (ui.arm || e?.ctrlKey || e?.metaKey || e?.shiftKey)) { ui.cmp = p.id; ui.arm = false; refresh(); return; }
        ui.pick = p.id; ui.cmp = null; ui.arm = false; refresh(); },
      onOpen: (p) => go(`#/oyuncu/${p.id}`),
      ctx: menuFor, ctxTitle: (p) => p.name,
      caption: `Kadro, ${VIEWS.find((x) => x.v === view).l} görünümü`,
      empty: empty('squad', 'Bu seçimde oyuncu yok', 'Hat ya da durum filtresini değiştir.', btn('Filtreyi temizle', { kind: 'sec', onClick: () => { ui.flt = 'all'; ui.line = 'all'; ui.q = ''; refresh(); } })) })));
  return h('div', null,
    pageHead({ title: 'Kadro', sub: tl('{n} oyuncu, {f} yabancı · kadro değeri {v}', '{n} players, {f} foreign · squad value {v}', { n: all.length, f: foreign, v: fmt.money(totalVal) }) + (out ? tl(' · {o} oyuncu forma giyemiyor', ' · {o} unavailable', { o: out }) : '') }),
    planStrip(all, env, { totalVal, wages, avgAge, foreign }),
    h('div', { class: ['sq', !cur && 'sq--wide'] }, main, cur ? (cmp ? comparePane(cur, cmp, env) : preview(cur, env)) : null));
}

// ------------------------------------------------------------------ dynamics
function dynamics() {
  const c = sel.me().club; const sq = sel.squad();
  const leaders = sq.slice().sort((a, b) => (b.p.hid?.lead || 0) + b.age / 3 - (a.p.hid?.lead || 0) - a.age / 3).slice(0, 4);
  const unhappy = sq.filter((p) => p.morale < 45 || p.wantsAway);
  const happy = sq.filter((p) => p.morale >= 70).length;
  const { morale: mor, harmony: har } = teamMood(c, sq, sel.season());
  const w = (v) => (v >= 75 ? 'Çok iyi' : v >= 60 ? 'İyi' : v >= 45 ? 'Normal' : v >= 30 ? 'Gergin' : 'Kritik');
  return h('div', null,
    pageHead({ title: 'Takım dinamikleri', sub: 'Moral, uyum ve soyunma odası liderleri', kpis: [{ l: 'Takım morali', v: `${mor}`, sub: w(mor) }, { l: 'Uyum', v: `${har}`, sub: w(har) }, { l: 'Mutlu oyuncu', v: `${happy}/${sq.length}` }] }),
    h('div', { class: 'k-grid2' },
      panel('Soyunma odası liderleri', { sub: 'Sözü geçen oyuncular. Onları kızdırmak takımı da etkiler.' },
        h('ul', { class: 'dy-lead' }, leaders.map((p, i) => h('li', null, face(p, p.club, 40), h('div', null, h('a', { href: `#/oyuncu/${p.id}` }, h('b', null, p.name)), h('small', null, i === 0 ? 'Takım lideri' : 'Etkili oyuncu')), h('span', { class: 'sq-m' }, meter10(p.morale, { label: 'Moral' }), h('small', null, moraleWord(p.morale))))))),
      panel('Dikkat isteyenler', { sub: unhappy.length ? `${unhappy.length} oyuncu` : 'Herkes yerinde' },
        unhappy.length ? h('ul', { class: 'dy-lead' }, unhappy.map((p) => h('li', null, face(p, p.club, 40), h('div', null, h('a', { href: `#/oyuncu/${p.id}` }, h('b', null, p.name)), h('small', null, p.wantsAway ? 'Ayrılmak istiyor: transfer listesi ya da yeni sözleşme konuşulmalı' : p.stats.apps < 2 ? 'Az süre aldığı için mutsuz' : 'Moral düşük')), btn('Konuş', { kind: 'sec', size: 's', icon: 'mic', href: `#/oyuncu/${p.id}?t=talk` }))))
          : empty('heart', 'Sorun yok', 'Moral ya da süre şikâyeti olan oyuncu yok. Maç sonu konuşmaları ve sözler moral üstünde etkilidir.')),
      panel('Moral nasıl değişir?', { cls: 'k-span2' }, h('ul', { class: 'dy-how' },
        h('li', null, h('b', null, 'Sonuçlar'), h('span', null, 'Galibiyet serisi morali yükseltir, üst üste yenilgi düşürür.')),
        h('li', null, h('b', null, 'Süre'), h('span', null, 'İlk 11 statüsündeki oyuncu yedek kalırsa huzursuzlanır.')),
        h('li', null, h('b', null, 'Konuşmalar'), h('span', null, 'Soyunma odası ve basın sözlerin oyunculara ulaşır.')),
        h('li', null, h('b', null, 'Sözler'), h('span', null, 'Verilen söz tutulmazsa güven kalıcı olarak düşer.'))))));
}

// ------------------------------------------------------------------ youth
function youth() {
  const y = sel.youth();
  const c = sel.me().club;
  return h('div', null,
    pageHead({ title: 'Altyapı', sub: `${y.length} genç oyuncu. Yeni nesil her yıl mart ayında altyapıya katılır.`, kpis: [{ l: 'Altyapı tesisi', v: `${c.facilities.youth}/20` }, { l: 'Gelişim odağı', v: sel.training().youthFocus === 'balanced' ? 'Dengeli' : 'Teknik' }] }),
    panel(null, { flush: true }, table({ id: 'youth', rows: y, sort: { k: 'pot', dir: -1 },
      onRow: (p) => go(`#/oyuncu/${p.id}`),
      cols: [{ k: 'pos', l: 'Mvk', w: '58px', sort: posIdx, cell: (p) => posChip(p.pos[0]) },
        { k: 'name', l: 'Oyuncu', sort: (p) => p.name, cell: (p) => h('span', { class: 'k-cellname' }, face(p, p.club, 28), h('a', { href: `#/oyuncu/${p.id}`, class: 'k-cellname__n' }, p.name)) },
        { k: 'age', l: 'Yaş', num: true, sort: (p) => p.age, cell: (p) => p.age },
        { k: 'ovr', l: 'Güç', num: true, sort: (p) => p.ovr, cell: (p) => ovr(p) },
        { k: 'pot', l: 'Potansiyel', num: true, sort: (p) => p.pot ?? 0, cell: (p) => pot(p) },
        { k: 'pst', l: 'Pot. yıldızı', w: '84px', sort: (p) => starsOf(p).hi ?? 0, cell: (p) => starRow(p, 'pot', { size: 's' }) },
        { k: 'dev', l: 'Gelişim', w: '120px', cell: devBar },
        { k: 'act', l: '', cell: (p) => btn('A takıma al', { kind: 'ghost', size: 's', onClick: () => act.promote(p.id) }) }],
      empty: empty('user', 'Altyapıda oyuncu yok', 'Yeni gençler mart ayındaki altyapı gününde gelir. Altyapı tesisini geliştirmek daha yetenekli gençler getirir.') })));
}

register({ id: 'squad', path: 'kadro', section: 'squad', title: 'Kadro', onboarding: 'squad', render: squad });
register({ id: 'dynamics', path: 'kadro/dinamik', section: 'squad', title: 'Takım dinamikleri', render: dynamics });
register({ id: 'youth', path: 'altyapi', section: 'squad', title: 'Altyapı', render: youth });

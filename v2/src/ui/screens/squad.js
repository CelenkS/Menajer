// Kadro: player list (view presets, column picker, multi-sort, status markers, player context menu, side summary),
// team dynamics, youth academy.
import { h, icon, btn, panel, pageHead, face, ovr, pot, posChip, tag, seg, empty, meter10, attr, formRow, facts, attrStrip } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, POS, LINE, LINE_NAME, POS_ORDER, KEY_ATTR, ATTR, ATTR3, LINE_KEYS, GROUPS, keysFor, teamMood } from '../ds/football.js';
import { starsEl, starsOf, starsKey, starRow } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { toast } from '../ds/overlay.js';
import { kxTable, colPicker, filterRows } from '../ds/kxtable.js';
import { sortRows, loadCols } from '../ds/kxsort.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';

/** Local view state (kept across re-renders). */
const ui = { line: 'all', view: 'gen', pick: null, yview: 'list', slot: null };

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
    h('ol', { class: 'sq-xi__row' }, order.map(({ s }) => { const p = s.pid != null ? sel.player(s.pid) : null;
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
  { v: 'stats', l: 'İstatistik' }, { v: 'dev', l: 'Gelişim' }, { v: 'attr', l: 'Özellikler' },
];
/** Older names still found in links and saves. */
const VIEW_ALIAS = { phys: 'fit', con: 'contract', general: 'gen' };
export const viewOf = (v) => { const x = VIEW_ALIAS[v] || v; return VIEWS.some((y) => y.v === x) ? x : null; };
const ATTR_DEF = [...new Set([...LINE_KEYS.def, ...LINE_KEYS.mid, ...LINE_KEYS.att])];
const VIEW_COLS = {
  gen: ['no', 'pos', 'name', 'st', 'age', 'ovr', 'stars', 'pstars', 'cond', 'mor', 'form', 'keys'],
  tac: ['pos', 'name', 'st', 'slot', 'posAll', 'ovr', 'cond', 'sharp', 'form', 'keys'],
  fit: ['pos', 'name', 'st', 'cond', 'sharp', 'mor', 'inj', 'apps', 'min', 'form'],
  contract: ['pos', 'name', 'st', 'age', 'role', 'wage', 'until', 'left', 'rel', 'val'],
  stats: ['pos', 'name', 'st', 'apps', 'min', 'g', 'a', 'ga90', 'pom', 'cards', 'avg'],
  dev: ['pos', 'name', 'age', 'ovr', 'pot', 'gap', 'dev', 'pstars'],
  attr: ['pos', 'name', 'ovr', ...ATTR_DEF.map((k) => `a:${k}`)],
};
const VIEW_SORT = { gen: [{ k: 'pos', dir: 1 }], tac: [{ k: 'pos', dir: 1 }], fit: [{ k: 'cond', dir: 1 }], contract: [{ k: 'until', dir: 1 }], stats: [{ k: 'apps', dir: -1 }, { k: 'avg', dir: -1 }], dev: [{ k: 'gap', dir: -1 }], attr: [{ k: 'pos', dir: 1 }] };
/** Who to show: whole squad, or one of the squad-status filters. */
const FILTERS = [
  { v: 'all', l: 'Tümü' }, { v: 'xi', l: 'İlk 11' }, { v: 'bench', l: 'Yedek' }, { v: 'out', l: 'Kadro dışı' },
  { v: 'unav', l: 'Oynayamaz' }, { v: 'exp', l: 'Sözleşmesi bitiyor' }, { v: 'listed', l: 'Satışta' },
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
  if (p.shortlisted) out.push(['TKP', 'new', 'Takip listende']);
  return out;
}
export const MARK_LEGEND = [['İ11', 'xi', "İlk 11'de"], ['YDK', 'sub', 'Yedek kulübesinde'], ['SAK', 'inj', 'Sakat'], ['CEZ', 'ban', 'Cezalı'], ['YRG', 'tir', 'Kondisyonu %80 altında'],
  ['MTS', 'unh', 'Mutsuz'], ['AYR', 'unh', 'Ayrılmak istiyor'], ['SÖZ', 'ctr', 'Sözleşmesi 6 ay içinde bitiyor'], ['LST', 'lst', 'Transfer listesinde'], ['TKP', 'new', 'Takip listende']];
const marksEl = (list) => h('span', { class: 'kx-st', 'aria-label': list.map((m) => m[2]).join(', ') || 'Durum normal' }, list.map(([c, k, t]) => h('i', { class: k, 'data-tip': t, 'aria-hidden': 'true' }, c)));

/** The full column catalogue for the squad table, grouped for the picker. */
function squadCols(env) {
  const g1 = 'Genel', g2 = 'Durum', g3 = 'Sözleşme', g4 = 'İstatistik', g5 = 'Gelişim';
  const per90 = (p) => (p.stats.min >= 90 ? ((p.stats.g + p.stats.a) * 90) / p.stats.min : null);
  const cols = [
    { k: 'no', g: g1, l: '#', tip: 'Forma numarası', num: true, w: '40px', phone: false, sort: (p) => p.squadNo ?? null, cell: (p) => h('span', { class: 'mu' }, p.squadNo || '') },
    { k: 'pos', g: g1, l: 'Mvk', tip: 'Mevki', w: '56px', sort: posIdx, cell: (p) => posChip(p.pos[0]) },
    { k: 'name', g: g1, l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => [h('a', { href: `#/oyuncu/${p.id}` }, p.name), h('small', null, p.nat)] },
    { k: 'st', g: g1, l: 'Durum', tip: 'Durum işaretleri', sort: (p) => env.marks(p).filter((m) => m[1] !== 'xi' && m[1] !== 'sub').length || null, cell: (p) => marksEl(env.marks(p)) },
    { k: 'age', g: g1, l: 'Yaş', num: true, w: '44px', sort: (p) => p.age, cell: (p) => p.age },
    { k: 'nat', g: g1, l: 'Uyruk', w: '56px', sort: (p) => p.nat, cell: (p) => p.nat },
    { k: 'posAll', g: g1, l: 'Mevkiler', tip: 'Oynayabildiği mevkiler', sort: posIdx, cell: (p) => h('span', { class: 'mu' }, p.pos.map((x) => (POS[x] || [x])[0]).join(', ')) },
    { k: 'foot', g: g1, l: 'Ayak', sort: (p) => p.foot ?? null, cell: (p) => ({ R: 'Sağ', L: 'Sol', B: 'İki' }[p.foot] || p.foot || '') },
    { k: 'height', g: g1, l: 'Boy', num: true, sort: (p) => p.height ?? null, cell: (p) => (p.height ? `${p.height}` : '') },
    { k: 'ovr', g: g1, l: 'Güç', tip: 'Genel güç (1–100)', num: true, w: '52px', sort: (p) => p.ovr, cell: (p) => ovr(p) },
    { k: 'stars', g: g1, l: 'Yetenek', tip: 'Şu anki yetenek, kulübüne göre 5 yıldız', w: '78px', sort: starsKey, cell: (p) => starRow(p, 'ab', { size: 's' }) },
    { k: 'pstars', g: g1, l: 'Pot. yıldızı', tip: 'Ulaşabileceği seviye, 5 yıldız', w: '84px', sort: (p) => starsOf(p).hi ?? null, cell: (p) => starRow(p, 'pot', { size: 's' }) },
    { k: 'slot', g: g1, l: 'Taktik rolü', sort: (p) => { const s = slotOf(p.id); return s?.name ? `0${s.name}` : s?.bench ? '1' : '2'; }, cell: (p) => { const s = slotOf(p.id); return s?.name ? s.name : s?.bench ? h('span', { class: 'mu' }, 'Yedek') : h('span', { class: 'dim' }, 'Kadro dışı'); } },
    { k: 'role', g: g1, l: 'Statü', tip: 'Sözleşmedeki takım içi statü', sort: (p) => ['star', 'first', 'rotation', 'backup', 'youth'].indexOf(p.role), cell: (p) => ROLE_WORD[p.role] || '' },
    { k: 'keys', g: g1, l: 'Kritik özellikler', tip: 'Mevkisi için en önemli dört özellik', cell: (p) => attrStrip(p, keysFor(p, 4)) },
    { k: 'cond', g: g2, l: 'Kond.', tip: 'Kondisyon', num: true, w: '58px', sort: (p) => p.cond, cell: (p) => h('span', { class: p.cond < 75 ? 'kx-down' : p.cond < 85 ? 'kx-warn' : '' }, `%${p.cond}`) },
    { k: 'sharp', g: g2, l: 'Maç formu', tip: 'Maç keskinliği: oynadıkça artar', num: true, sort: (p) => p.sharp, cell: (p) => h('span', { class: p.sharp < 50 ? 'kx-warn' : '' }, `%${p.sharp}`) },
    { k: 'mor', g: g2, l: 'Moral', w: '84px', sort: (p) => p.morale, cell: (p) => h('span', { class: p.morale < 40 ? 'kx-down' : p.morale >= 70 ? 'kx-up' : '' }, moraleWord(p.morale)) },
    { k: 'form', g: g2, l: 'Form', tip: 'Son 5 maçın ortalama puanı', num: true, w: '52px', sort: (p) => formAvg(p), cell: formCell },
    { k: 'inj', g: g2, l: 'Sakatlık', sort: (p) => (p.inj?.until || (p.ban ? '0' : null)), cell: (p) => (p.inj ? `${p.inj.type || 'Sakat'}, ${fmt.dm(p.inj.until)}` : p.ban ? `${p.ban} maç ceza` : h('span', { class: 'dim' }, '–')) },
    { k: 'wage', g: g3, l: 'Haftalık', num: true, sort: (p) => p.wage, cell: (p) => fmt.wage(p.wage) },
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
  if (f === 'unav') return !!(p.inj || p.ban);
  if (f === 'exp') { const m = mLeft(p.until); return m != null && m <= 6; }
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
  const form = formList(p).slice(-5);
  return h('aside', { class: 'sq-pv', 'aria-label': `${p.name} özeti` },
    h('div', { class: 'sq-pv__h' }, face(p, p.club, 76), h('div', null, posChip(p.pos[0]), h('h2', { class: 't-d3' }, p.name), h('p', { class: 'mu t-s' }, `${(slotOf(p.id)?.name) || ROLE_WORD[p.role] || ''}, ${p.age} yaş`), marksEl(env.marks(p)))),
    h('div', { class: 'sq-pv__k' }, h('div', null, h('small', null, 'Güç'), h('b', null, p.ovr)), h('div', null, h('small', null, 'Potansiyel'), h('b', null, p.pot ?? (p.potR ? p.potR.join('–') : '?'))), h('div', null, h('small', null, 'Değer'), h('b', null, fmt.money(p.value)))),
    h('div', null, h('small', { class: 'sq-pv__l' }, 'Gelişim çizgisi'), devBar(p)),
    h('div', null, h('small', { class: 'sq-pv__l' }, 'Mevkisi için kritik'), h('ul', { class: 'sq-pv__a' }, key.map((k) => h('li', null, h('span', null, ATTR[k]), attr(p.at[k]))))),
    form.length ? h('div', null, h('small', { class: 'sq-pv__l' }, `Son ${form.length} maç puanı`), h('p', { class: 'num' }, form.map((x) => x.toFixed ? x.toFixed(1) : x).join('  '))) : null,
    facts([['Sözleşme', fmt.until(p.until)], ['Haftalık maaş', fmt.wage(p.wage)], ['Moral', moraleWord(p.morale)]]),
    h('div', { class: 'sq-pv__f' }, putBtn(p, { cls: 'sq-put--big', label: 'Mevkiye koy' }), btn('Profili aç', { kind: 'pri', href: `#/oyuncu/${p.id}` }),
      ctxBtn(() => playerMenu(p, lastPt), { title: () => p.name, label: 'Diğer işlemler' })));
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
        h('span', { class: 'sq-card__t' }, h('b', null, p.name), h('small', { class: `is-${tone}` }, txt), marksEl(env.marks(p))), posChip(p.pos[0]), h('span', { class: 'sq-card__o' }, ovr(p), starsEl(p, { size: 's' })));
      ctxOn(a, () => menuFor(p), { title: p.name });
      return h('li', { 'data-q-card': p.name.toLocaleLowerCase('tr') }, a, putBtn(p, { cls: 'sq-put--card', label: '+' })); })))));
}

function squad(params = {}, ctx = {}) {
  hookPt();
  const qv = viewOf(ctx.query?.v); if (qv) ui.view = qv;
  if (!viewOf(ui.view)) ui.view = 'gen';
  const view = ui.view;
  const all = sel.squad();
  const env = { xi: xiIds(), bench: benchIds(), today: sel.date() };
  env.marks = (p) => marksOf(p, env.xi, env.bench, env.today);
  env.cols = squadCols(env);
  const store = typeof localStorage !== 'undefined' ? localStorage : null;
  const show = loadCols(store, `squad-${view}`, VIEW_COLS[view], env.cols);
  env.sort = ui.sortBy[view] || VIEW_SORT[view];
  const rows = all.filter((p) => (ui.line === 'all' || lineOf(p) === ui.line) && filterOf(ui.flt, p, env));
  if (ui.pick && !all.some((p) => p.id === ui.pick)) ui.pick = null;
  const cur = all.find((p) => p.id === ui.pick) || null;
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
      colPicker({ id: `squad-${view}`, cols: env.cols, show, def: VIEW_COLS[view], open: ui.colOpen, onToggle: (o) => { ui.colOpen = o; }, onChange: () => refresh() }),
      h('details', { class: 'kx-legend k-nophone' }, h('summary', { class: 'kx-chip' }, 'İşaretler'),
        h('dl', { class: 'kx-legend__m' }, MARK_LEGEND.map(([c, k, t]) => h('div', null, h('dt', { class: 'kx-st' }, h('i', { class: k }, c)), h('dd', null, t)))))),
    h('div', { class: 'kx-bar', 'data-hscroll': '' },
      seg([{ v: 'all', l: 'Tümü' }, { v: 'gk', l: 'Kaleci' }, { v: 'def', l: 'Savunma' }, { v: 'mid', l: 'Orta saha' }, { v: 'att', l: 'Hücum' }], ui.line, (v) => { ui.line = v; refresh(); }, { label: 'Hat' }),
      h('div', { class: 'kx-chips', role: 'group', 'aria-label': 'Kadro durumu' }, FILTERS.map((f) => { const n = f.v === 'all' ? null : count(f.v);
        return f.v !== 'all' && !n && ui.flt !== f.v ? null : h('button', { type: 'button', class: ['kx-chip', ui.flt === f.v && 'is-on'], 'aria-pressed': String(ui.flt === f.v), 'data-flt': f.v, onclick: () => { ui.flt = f.v; refresh(); } }, f.l, n != null ? h('em', null, String(n)) : null); })),
      h('span', { class: 'kx-bar__sp' }),
      h('input', { type: 'search', class: 'kx-search', placeholder: 'Oyuncu ara', 'aria-label': 'Kadroda oyuncu ara', value: ui.q,
        oninput: (e) => { ui.q = /** @type {HTMLInputElement} */ (e.target).value; filterRows(main, ui.q); } })),
    cardList(shown, env),
    panel(null, { flush: true, cls: 'sq-tbl' }, kxTable({ id: `squad-${view}`, cols: env.cols, show, rows: shown, sort: env.sort,
      onSort: (s) => { ui.sortBy[view] = s; refresh(); },
      group: lineOf, groupName: (g) => LINE_NAME[g], groupOn: env.sort[0]?.k === 'pos',
      rowKey: (p) => p.id, text: (p) => p.name,
      rowClass: (p) => [p.id === ui.pick && 'is-sel', (p.inj || p.ban) && 'is-dim', env.xi.has(p.id) && 'is-xi'].filter(Boolean).join(' '),
      onRow: (p) => { if (placeInSlot(p)) return; if (matchMedia('(max-width: 1100px)').matches) go(`#/oyuncu/${p.id}`); else { ui.pick = p.id; refresh(); } },
      onOpen: (p) => go(`#/oyuncu/${p.id}`),
      ctx: menuFor, ctxTitle: (p) => p.name,
      caption: `Kadro, ${VIEWS.find((x) => x.v === view).l} görünümü`,
      empty: empty('squad', 'Bu seçimde oyuncu yok', 'Hat ya da durum filtresini değiştir.', btn('Filtreyi temizle', { kind: 'sec', onClick: () => { ui.flt = 'all'; ui.line = 'all'; ui.q = ''; refresh(); } })) })));
  return h('div', null,
    pageHead({ title: 'Kadro', sub: `${all.length} oyuncu, ${foreign} yabancı${out ? `, ${out} oyuncu forma giyemiyor` : ''}`, kpis: [{ l: 'Kadro değeri', v: fmt.money(totalVal) }, { l: 'Haftalık maaş', v: fmt.money(wages) }, { l: 'Ortalama yaş', v: avgAge.toFixed(1).replace('.', ',') }] }),
    h('div', { class: 'sq' }, main, preview(cur || rows.slice().sort((a, b) => b.ovr - a.ovr)[0], env)));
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

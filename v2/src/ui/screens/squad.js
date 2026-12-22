// Kadro: player list (views, line filter, grouped by line, side preview), team dynamics, youth academy.
import { h, icon, btn, panel, pageHead, face, ovr, pot, posChip, tag, seg, empty, meter10, attr, formRow, facts, attrStrip } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, POS, LINE, LINE_NAME, POS_ORDER, KEY_ATTR, ATTR, ATTR3, LINE_KEYS, keysFor, teamMood } from '../ds/football.js';
import { starsEl, starsOf, starsKey, starRow } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { toast } from '../ds/overlay.js';

/** Local view state (kept across re-renders). */
const ui = { line: 'all', view: 'gen', sort: { k: 'pos', dir: 1 }, pick: null, yview: 'list', slot: null };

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
const moraleCell = (p) => h('span', { class: 'sq-m sq-m--s', 'data-tip': `Moral: ${moraleWord(p.morale)}` }, meter10(p.morale, { tone: p.morale < 40 ? 'neg' : p.morale >= 70 ? 'acc' : '', label: `Moral ${moraleWord(p.morale)}` }));
/** Key-attribute columns for one line (one sortable column per attribute). */
const keyCols = (line) => (LINE_KEYS[line] || LINE_KEYS.mid).map((k) => ({ k: `a:${k}`, l: ATTR3[k], tip: ATTR[k], num: true, w: '46px', sort: (p) => midv(p.at?.[k]) ?? -1, cell: (p) => attr(p.at?.[k]) }));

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

function playerCols(view, line = null) {
  const name = { k: 'name', l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => h('span', { class: 'k-cellname' }, face(p, p.club, 28), h('a', { href: `#/oyuncu/${p.id}`, class: 'k-cellname__n' }, p.name), h('small', { class: 'k-nophone' }, p.nat), putBtn(p)) };
  const base = [
    { k: 'no', l: '#', tip: 'Forma numarası', num: true, w: '44px', phone: false, sort: (p) => p.squadNo, cell: (p) => h('span', { class: 'mu' }, p.squadNo || '') },
    { k: 'pos', l: 'Mvk', w: '58px', sort: posIdx, cell: (p) => posChip(p.pos[0]) },
    name,
  ];
  const ovrC = { k: 'ovr', l: 'Güç', num: true, w: '56px', tip: 'Mevcut güç (1–100). Kendi oyuncularında kesin.', sort: (p) => p.ovr, cell: (p) => ovr(p) };
  if (view === 'phys') return [...base, ovrC,
    { k: 'cond', l: 'Kondisyon', w: '120px', sort: (p) => p.cond, cell: (p) => h('span', { class: 'sq-m' }, meter10(p.cond, { tone: p.cond < 75 ? 'warn' : '', label: 'Kondisyon' }), h('small', { class: 'num' }, `%${p.cond}`)) },
    { k: 'sharp', l: 'Maç formu', w: '120px', phone: false, tip: 'Maç keskinliği: oynadıkça artar', sort: (p) => p.sharp, cell: (p) => h('span', { class: 'sq-m' }, meter10(p.sharp, { label: 'Maç formu' }), h('small', { class: 'num' }, `%${p.sharp}`)) },
    { k: 'mor', l: 'Moral', w: '120px', sort: (p) => p.morale, cell: (p) => h('span', { class: 'sq-m' }, meter10(p.morale, { tone: p.morale < 40 ? 'neg' : p.morale >= 70 ? 'acc' : '', label: 'Moral' }), h('small', null, moraleWord(p.morale))) },
    { k: 'st', l: 'Durum', cell: statusTags }];
  if (view === 'stats') return [...base, ovrC,
    { k: 'apps', l: 'Maç', num: true, sort: (p) => p.stats.apps, cell: (p) => p.stats.apps },
    { k: 'min', l: 'Dk', num: true, phone: false, sort: (p) => p.stats.min, cell: (p) => fmt.int(p.stats.min) },
    { k: 'g', l: 'Gol', num: true, sort: (p) => p.stats.g, cell: (p) => p.stats.g },
    { k: 'a', l: 'Asist', num: true, sort: (p) => p.stats.a, cell: (p) => p.stats.a },
    { k: 'pom', l: 'Maçın oyuncusu', num: true, phone: false, sort: (p) => p.stats.pom, cell: (p) => p.stats.pom || '' },
    { k: 'cards', l: 'Kart', num: true, phone: false, sort: (p) => p.stats.yc + p.stats.rc * 3, cell: (p) => (p.stats.yc || p.stats.rc ? h('span', { class: 'sq-cards' }, p.stats.yc ? h('span', null, h('i', { class: 'ev-y' }), p.stats.yc) : null, p.stats.rc ? h('span', null, h('i', { class: 'ev-r' }), p.stats.rc) : null) : '') },
    { k: 'avg', l: 'Ort.', num: true, tip: 'Ortalama maç puanı', sort: (p) => p.stats.avgR || 0, cell: (p) => (p.stats.apps ? h('b', null, p.stats.avgR.toFixed(2)) : h('span', { class: 'mu' }, '–')) }];
  if (view === 'con') return [...base, ovrC,
    { k: 'age', l: 'Yaş', num: true, sort: (p) => p.age, cell: (p) => p.age },
    { k: 'role', l: 'Statü', sort: (p) => ['star', 'first', 'rotation', 'backup', 'youth'].indexOf(p.role), cell: (p) => ROLE_WORD[p.role] || '' },
    { k: 'wage', l: 'Haftalık', num: true, sort: (p) => p.wage, cell: (p) => fmt.wage(p.wage) },
    { k: 'until', l: 'Bitiş', num: true, sort: (p) => p.until, cell: (p) => h('span', { class: untilTone(p.until) }, fmt.until(p.until)) },
    { k: 'rel', l: 'Serbest kalma', num: true, phone: false, sort: (p) => p.release || 0, cell: (p) => (p.release ? fmt.money(p.release) : h('span', { class: 'mu' }, 'Yok')) },
    { k: 'val', l: 'Değer', num: true, sort: (p) => p.value, cell: (p) => fmt.money(p.value) }];
  if (view === 'gen') return [...base,
    { ...ovrC, l: 'Gen', tip: 'Genel güç: mevkisine göre ağırlıklı ortalama (1–100)' },
    { k: 'age', l: 'Yaş', num: true, w: '48px', sort: (p) => p.age, cell: (p) => p.age },
    { k: 'stars', l: 'Yetenek', w: '78px', tip: 'Şu anki yetenek (5 yıldız, kulübüne göre)', sort: starsKey, cell: (p) => starRow(p, 'ab', { size: 's' }) },
    { k: 'pstars', l: 'Pot. yıldızı', w: '84px', phone: false, tip: 'Ulaşabileceği seviye (5 yıldız, kulübüne göre); soluk: gözlemci emin değil', sort: (p) => starsOf(p).hi ?? 0, cell: (p) => starRow(p, 'pot', { size: 's' }) },
    { k: 'cond', l: 'Kond.', num: true, w: '60px', sort: (p) => p.cond, cell: (p) => h('span', { class: p.cond < 75 ? 'warn' : '' }, `%${p.cond}`) },
    { k: 'mor', l: 'Moral', w: '84px', phone: false, sort: (p) => p.morale, cell: moraleCell },
    { k: 'form', l: 'Form', num: true, w: '56px', tip: 'Son 5 maçın ortalama puanı', sort: (p) => formAvg(p) ?? 0, cell: formCell },
    { k: 'st', l: 'Durum', cell: statusTags },
    ...keyCols(line)];
  return [...base,
    { k: 'role', l: 'Rol', phone: false, sort: (p) => slotOf(p.id)?.name || 'zz', cell: (p) => { const s = slotOf(p.id); return s?.name ? h('span', null, s.name) : s?.bench ? h('span', { class: 'mu' }, 'Yedek') : h('span', { class: 'dim' }, 'Kadro dışı'); } },
    { k: 'age', l: 'Yaş', num: true, sort: (p) => p.age, cell: (p) => p.age },
    ovrC,
    { k: 'dev', l: 'Gelişim', w: '110px', phone: false, tip: 'Dolu: bugünkü güç. Çerçeve: potansiyel.', sort: (p) => (p.pot ?? p.ovr) - p.ovr, cell: devBar },
    { k: 'avg', l: 'Ort.', num: true, wide: false, sort: (p) => p.stats.avgR || 0, cell: (p) => (p.stats.apps ? p.stats.avgR.toFixed(1) : h('span', { class: 'mu' }, '–')) },
    { k: 'cond', l: 'Kond.', num: true, sort: (p) => p.cond, cell: (p) => h('span', { class: p.cond < 75 ? 'warn' : '' }, `%${p.cond}`) },
    { k: 'st', l: 'Durum', wide: false, cell: statusTags },
    { k: 'val', l: 'Değer', num: true, phone: false, sort: (p) => p.value, cell: (p) => fmt.money(p.value) },
    { k: 'until', l: 'Sözl.', num: true, phone: false, sort: (p) => p.until, cell: (p) => h('span', { class: untilTone(p.until) }, p.until.slice(0, 4)) }];
}
const untilTone = (iso) => { const d = fmt.diff(sel.date(), iso); return d < 200 ? 'neg' : d < 400 ? 'warn' : ''; };
export const moraleWord = (m) => (m >= 85 ? 'Çok mutlu' : m >= 70 ? 'Mutlu' : m >= 55 ? 'İyi' : m >= 40 ? 'Huzursuz' : m >= 25 ? 'Mutsuz' : 'Çok mutsuz');

/** Side preview of one player. */
function preview(p) {
  if (!p) return h('aside', { class: 'sq-pv' }, empty('user', 'Bir oyuncu seç', 'Satıra tıklayınca özet burada açılır. Profil için adına tıkla.'));
  const key = (KEY_ATTR[p.pos[0]] || []).slice(0, 5);
  const form = formList(p).slice(-5);
  return h('aside', { class: 'sq-pv', 'aria-label': `${p.name} özeti` },
    h('div', { class: 'sq-pv__h' }, face(p, p.club, 76), h('div', null, posChip(p.pos[0]), h('h2', { class: 't-d3' }, p.name), h('p', { class: 'mu t-s' }, `${(slotOf(p.id)?.name) || ROLE_WORD[p.role] || ''}, ${p.age} yaş`))),
    h('div', { class: 'sq-pv__k' }, h('div', null, h('small', null, 'Güç'), h('b', null, p.ovr)), h('div', null, h('small', null, 'Potansiyel'), h('b', null, p.pot ?? (p.potR ? p.potR.join('–') : '?'))), h('div', null, h('small', null, 'Değer'), h('b', null, fmt.money(p.value)))),
    h('div', null, h('small', { class: 'sq-pv__l' }, 'Gelişim çizgisi'), devBar(p)),
    h('div', null, h('small', { class: 'sq-pv__l' }, 'Mevkisi için kritik'), h('ul', { class: 'sq-pv__a' }, key.map((k) => h('li', null, h('span', null, ATTR[k]), attr(p.at[k]))))),
    form.length ? h('div', null, h('small', { class: 'sq-pv__l' }, `Son ${form.length} maç puanı`), h('p', { class: 'num' }, form.map((x) => x.toFixed ? x.toFixed(1) : x).join('  '))) : null,
    facts([['Sözleşme', fmt.until(p.until)], ['Haftalık maaş', fmt.wage(p.wage)], ['Moral', moraleWord(p.morale)]]),
    h('div', { class: 'sq-pv__f' }, putBtn(p, { cls: 'sq-put--big', label: 'Mevkiye koy' }), btn('Profili aç', { kind: 'pri', href: `#/oyuncu/${p.id}` }), btn('Taktikte göster', { kind: 'ghost', icon: 'tactic', href: '#/taktik' })));
}

/** Phone: a card list instead of a squeezed table (portrait, name, position, OVR, one status line). */
function cardList(rows) {
  const groups = [];
  for (const p of rows.slice().sort((a, b) => posIdx(a) - posIdx(b))) {
    const g = lineOf(p); let last = groups[groups.length - 1];
    if (!last || last.g !== g) groups.push(last = { g, list: [] });
    last.list.push(p);
  }
  const status = (p) => p.inj ? ['neg', `Sakat, ${p.inj.until ? fmt.dm(p.inj.until) : ''} dönüş`] : p.ban ? ['neg', `Cezalı, ${p.ban} maç`] : p.wantsAway ? ['warn', 'Ayrılmak istiyor']
    : p.cond < 80 ? ['warn', `Kondisyon %${p.cond}`] : [p.morale >= 70 ? 'acc' : 'mu', `${slotOf(p.id)?.name || ROLE_WORD[p.role] || 'Kadroda'}, moral ${moraleWord(p.morale).toLocaleLowerCase('tr')}`];
  return h('div', { class: 'sq-cards' }, groups.map(({ g, list }) => h('section', null, h('h2', { class: 'sq-cards__g' }, LINE_NAME[g], h('small', null, String(list.length))),
    h('ul', null, list.map((p) => { const [tone, txt] = status(p);
      return h('li', null, h('a', { href: `#/oyuncu/${p.id}`, onclick: (e) => { if (placeInSlot(p)) e.preventDefault(); }, class: ['sq-card', (p.inj || p.ban) && 'is-dim'] }, face(p, p.club, 40),
        h('span', { class: 'sq-card__t' }, h('b', null, p.name), h('small', { class: `is-${tone}` }, txt), attrStrip(p, keysFor(p, 4), { cls: 'sq-card__a' })), posChip(p.pos[0]), h('span', { class: 'sq-card__o' }, ovr(p), starsEl(p, { size: 's' }))), putBtn(p, { cls: 'sq-put--card', label: '+' })); })))));
}

/** Genel view with "Tümü": one table per line so each line gets its own key-attribute columns; otherwise one table. */
function squadTables(rows) {
  const opts = (id, list, line) => ({ id, chooser: true, rows: list, cols: playerCols(ui.view, line), sort: ui.sort, onSort: (s) => { ui.sort = s; refresh(); },
    group: ui.view === 'gen' ? null : (p) => lineOf(p), groupName: (g) => LINE_NAME[g], rowKey: (p) => p.id,
    rowClass: (p) => [p.id === ui.pick && 'is-own', (p.inj || p.ban) && 'is-dim', slotOf(p.id)?.name && 'is-xi'].filter(Boolean).join(' '),
    onRow: (p) => { if (placeInSlot(p)) return; if (matchMedia('(max-width: 1100px)').matches) go(`#/oyuncu/${p.id}`); else { ui.pick = p.id; refresh(); } },
    empty: empty('squad', 'Bu hatta oyuncu yok', 'Filtreyi değiştir ya da transfer merkezinde oyuncu ara.', btn('Oyuncu ara', { kind: 'sec', href: '#/transfer/arama' })) });
  if (ui.view === 'gen') {
    const lines = ui.line === 'all' ? ['gk', 'def', 'mid', 'att'] : [ui.line];
    return lines.map((l) => { const list = rows.filter((p) => lineOf(p) === l); if (!list.length && ui.line === 'all') return null;
      return panel(LINE_NAME[l], { flush: true, cls: 'sq-tbl sq-tbl--line', sub: `${list.length} oyuncu; sütun başlığına tıkla, sırala` }, table(opts(`squad-gen-${l}`, list, l))); });
  }
  return [panel(null, { flush: true, cls: 'sq-tbl' }, table(opts(`squad-${ui.view}`, rows, null)))];
}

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
      return h('li', null, h('button', { type: 'button', class: ['sq-xi__s', !p && 'is-empty', ui.slot === s.slot && 'is-on'], onclick: () => pickSlot(s.slot), 'data-tip': slotLong(s.slot), 'aria-pressed': ui.slot === s.slot ? 'true' : 'false' },
        h('span', { class: 'sq-xi__a' }, slotAbbr(s.slot)),
        p ? face(p, p.club, 40) : h('span', { class: 'sq-xi__plus' }, '+'),
        h('span', { class: 'sq-xi__n' }, p ? p.name.split(' ').slice(-1)[0] : 'Boş'),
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

function squad() {
  const all = sel.squad();
  const rows = all.filter((p) => ui.line === 'all' || lineOf(p) === ui.line);
  if (ui.pick && !all.some((p) => p.id === ui.pick)) ui.pick = null;
  const cur = all.find((p) => p.id === ui.pick) || null;
  const totalVal = all.reduce((s, p) => s + p.value, 0); const wages = all.reduce((s, p) => s + p.wage, 0);
  const avgAge = all.reduce((s, p) => s + p.age, 0) / Math.max(1, all.length);
  const foreign = all.filter((p) => p.nat !== sel.me().club.country).length;
  const out = all.filter((p) => p.inj || p.ban).length;
  return h('div', null,
    pageHead({ title: 'Kadro', sub: `${all.length} oyuncu, ${foreign} yabancı${out ? `, ${out} oyuncu forma giyemiyor` : ''}`, kpis: [{ l: 'Kadro değeri', v: fmt.money(totalVal) }, { l: 'Haftalık maaş', v: fmt.money(wages) }, { l: 'Ortalama yaş', v: avgAge.toFixed(1).replace('.', ',') }] }),
    h('div', { class: 'sq' },
      h('div', { class: 'sq-main' },
        xiStrip(),
        h('div', { class: 'sq-bar' },
          seg([{ v: 'all', l: 'Tümü' }, { v: 'gk', l: 'Kaleci' }, { v: 'def', l: 'Savunma' }, { v: 'mid', l: 'Orta saha' }, { v: 'att', l: 'Hücum' }], ui.line, (v) => { ui.line = v; refresh(); }, { label: 'Hat' }),
          seg([{ v: 'gen', l: 'Genel' }, { v: 'phys', l: 'Fizik ve moral' }, { v: 'stats', l: 'İstatistik' }, { v: 'dev', l: 'Gelişim' }, { v: 'con', l: 'Sözleşme' }], ui.view, (v) => { ui.view = v; refresh(); }, { label: 'Görünüm' })),
        cardList(rows),
        ...squadTables(rows)),
      preview(cur || rows.slice().sort((a, b) => b.ovr - a.ovr)[0])));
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

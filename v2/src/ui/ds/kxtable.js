// kx data table (v3): column catalogue + chosen columns, multi-column sort (shift click), group separator rows,
// row selection, right click / long press context menu, name search without re-render, and a column picker.
import { h } from './dom.js';
import { icon } from './icons.js';
import { ctxOn, ctxBtn } from './ctxmenu.js';
import { sortRows, nextSort, toggleCol, saveCols, resetCols } from './kxsort.js';

/**
 * @typedef {{k:string, l:string, tip?:string, num?:boolean, w?:string, sort?:(r:any)=>any, cell:(r:any)=>any, sticky?:boolean, phone?:boolean, g?:string}} KxCol
 * @param {{id:string, cols:KxCol[], show:string[], rows:any[], sort:{k:string,dir:1|-1}[], onSort:(s:{k:string,dir:1|-1}[])=>void,
 *   group?:(r:any)=>string, groupName?:(g:string)=>string, groupOn?:boolean, rowKey?:(r:any)=>any, rowClass?:(r:any)=>string,
 *   onRow?:(r:any)=>void, onOpen?:(r:any)=>void, ctx?:(r:any)=>any[], ctxTitle?:(r:any)=>string, text?:(r:any)=>string, empty?:Node, caption?:string}} o
 */
export function kxTable(o) {
  const cols = o.show.map((k) => o.cols.find((c) => c.k === k)).filter(Boolean);
  const rows = sortRows(o.rows, o.cols, o.sort);
  const rank = (k) => o.sort.findIndex((s) => s.k === k);
  const thead = h('thead', null, h('tr', null, cols.map((c) => {
    const i = rank(c.k); const s = i >= 0 ? o.sort[i] : null;
    return h('th', {
      scope: 'col', class: [c.num && 'r', c.sort && 'is-sort', s && 'is-on', s && s.dir === 1 && 'is-asc', c.sticky && 'kx-stk', c.phone === false && 'k-nophone'],
      style: c.w ? { width: c.w } : null, 'aria-sort': i === 0 ? (s.dir === 1 ? 'ascending' : 'descending') : null,
      'data-tip': [c.tip, c.sort ? 'Tıkla: sırala. Shift ile tıkla: ikinci ölçüt ekle.' : null].filter(Boolean).join(' ') || null,
      tabindex: c.sort ? 0 : null,
      onclick: c.sort ? (e) => o.onSort(nextSort(o.sort, c.k, { shift: e.shiftKey, num: c.num })) : null,
      onkeydown: c.sort ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onSort(nextSort(o.sort, c.k, { shift: e.shiftKey, num: c.num })); } } : null,
    }, c.l, i > 0 ? h('sup', { class: 'kx-t__n' }, String(i + 1)) : null);
  }), o.ctx ? h('th', { class: 'kx-t__x', 'aria-label': 'İşlemler' }) : null));
  const tbody = h('tbody');
  let last = null;
  const span = cols.length + (o.ctx ? 1 : 0);
  for (const r of rows) {
    if (o.group && o.groupOn) {
      const g = o.group(r);
      if (g !== last) { tbody.appendChild(h('tr', { class: 'kx-tg', 'data-g': g }, h('td', { colspan: span }, o.groupName ? o.groupName(g) : g))); last = g; }
    }
    const tr = h('tr', {
      class: [o.rowClass && o.rowClass(r), (o.onRow || o.onOpen) && 'is-click'], tabindex: 0, 'data-key': o.rowKey ? o.rowKey(r) : null,
      'data-q': o.text ? o.text(r).toLocaleLowerCase('tr') : null, 'data-g': o.group ? o.group(r) : null,
      onclick: o.onRow ? (e) => { if (/** @type {HTMLElement} */ (e.target).closest('button,a,input,select,label')) return; o.onRow(r, e); } : null,
      ondblclick: o.onOpen ? (e) => { if (/** @type {HTMLElement} */ (e.target).closest('button,a,input,select,label')) return; o.onOpen(r); } : null,
      onkeydown: (e) => {
        if (e.key === 'Enter') { (o.onOpen || o.onRow)?.(r); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); let n = e.key === 'ArrowDown' ? tr.nextElementSibling : tr.previousElementSibling;
          while (n && (n.classList.contains('kx-tg') || n.hidden)) n = e.key === 'ArrowDown' ? n.nextElementSibling : n.previousElementSibling;
          /** @type {HTMLElement|null} */ (n)?.focus();
        }
      },
    }, cols.map((c) => h('td', { class: [c.num && 'r', c.sticky && 'kx-stk', c.k === 'name' && 'kx-name', c.phone === false && 'k-nophone'] }, c.cell(r))),
    o.ctx ? h('td', { class: 'kx-t__x' }, ctxBtn(() => o.ctx(r), { title: () => o.ctxTitle?.(r) || '', label: 'İşlemler' })) : null);
    if (o.ctx) ctxOn(tr, () => o.ctx(r), { title: () => o.ctxTitle?.(r) || '' });
    tbody.appendChild(tr);
  }
  const t = h('table', { class: 'kx-t', 'data-kx': o.id }, o.caption ? h('caption', { class: 'sr' }, o.caption) : null, thead, tbody);
  const wrap = h('div', { class: 'kx-tw' }, t);
  if (!rows.length && o.empty) wrap.appendChild(o.empty);
  return wrap;
}

/**
 * Hide rows whose text does not contain q (no re-render, so the search box keeps focus). Group rows with nothing left hide too.
 * @param {ParentNode} root @param {string} q
 */
export function filterRows(root, q) {
  const s = q.trim().toLocaleLowerCase('tr');
  const seen = new Set();
  root.querySelectorAll('tbody tr[data-q]').forEach((tr) => { const show = !s || tr.getAttribute('data-q').includes(s); /** @type {HTMLElement} */ (tr).hidden = !show; if (show) seen.add(tr.getAttribute('data-g')); });
  root.querySelectorAll('tbody tr.kx-tg').forEach((tr) => { /** @type {HTMLElement} */ (tr).hidden = !!s && !seen.has(tr.getAttribute('data-g')); });
  root.querySelectorAll('[data-q-card]').forEach((el) => { /** @type {HTMLElement} */ (el).hidden = !!s && !el.getAttribute('data-q-card').includes(s); });
}

/**
 * Column picker: grouped check boxes for the whole catalogue, a reset, the change saved under `id`.
 * @param {{id:string, cols:KxCol[], show:string[], def:string[], onChange:(show:string[])=>void, open?:boolean, onToggle?:(open:boolean)=>void}} o
 */
export function colPicker(o) {
  const store = typeof localStorage !== 'undefined' ? localStorage : null;
  const groups = []; for (const c of o.cols) { const g = c.g || 'Genel'; let x = groups.find((y) => y.g === g); if (!x) groups.push(x = { g, list: [] }); x.list.push(c); }
  const set = (show) => { saveCols(store, o.id, show); o.onChange(show); };
  const d = h('details', { class: 'kx-colpick k-nophone', open: !!o.open, ontoggle: (e) => o.onToggle?.(/** @type {HTMLDetailsElement} */ (e.target).open) },
    h('summary', { class: 'kx-chip', 'aria-label': 'Sütunları seç' }, icon('columns', { size: 14 }), 'Sütunlar', h('em', null, String(o.show.length))),
    h('div', { class: 'kx-colpick__m', role: 'group', 'aria-label': 'Gösterilen sütunlar' },
      h('div', { class: 'kx-colpick__g' }, groups.map(({ g, list }) => h('fieldset', null, h('legend', null, g),
        list.map((c) => h('label', null, h('input', { type: 'checkbox', checked: o.show.includes(c.k), disabled: !!c.sticky,
          onchange: (e) => set(toggleCol(o.show, c.k, /** @type {HTMLInputElement} */ (e.target).checked, o.cols)) }), h('span', null, c.tip && c.l.length <= 4 ? `${c.l} · ${c.tip}` : c.l)))))),
      h('div', { class: 'kx-colpick__f' }, h('button', { type: 'button', class: 'kx-chip', onclick: () => { resetCols(store, o.id); o.onChange(o.def.slice()); } }, 'Varsayılana dön'))));
  return d;
}

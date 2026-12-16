// Data table: sortable headers, sticky header, column chooser (persisted per table), line-group separators, keyboard rows.
import { h } from './dom.js';
import { icon } from './icons.js';

/**
 * @typedef {{k:string, l:string, tip?:string, num?:boolean, w?:string, sort?:(r:any)=>any, cell:(r:any)=>any, hide?:boolean, sticky?:boolean, cls?:string, phone?:boolean}} Col
 * @param {{id:string, cols:Col[], rows:any[], sort?:{k:string,dir:1|-1}, onSort?:(s:{k:string,dir:1|-1})=>void, onRow?:(r:any)=>void,
 *   rowClass?:(r:any)=>string, group?:(r:any)=>string|null, groupName?:(g:string)=>string, chooser?:boolean, empty?:Node, caption?:string, dense?:boolean, rowKey?:(r:any)=>any}} o
 */
export function table(o) {
  const hidden = loadHidden(o.id, o.cols);
  const cols = o.cols.filter((c) => !hidden.has(c.k));
  let rows = o.rows.slice();
  const sc = o.sort && o.cols.find((c) => c.k === o.sort.k);
  if (sc && sc.sort) { const f = sc.sort, d = o.sort.dir; rows.sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * d; }); }
  const thead = h('thead', null, h('tr', null, cols.map((c) => {
    const active = o.sort && o.sort.k === c.k;
    const lab = c.sort && o.onSort ? h('button', { type: 'button', class: 'k-th', onclick: () => o.onSort({ k: c.k, dir: active ? (o.sort.dir === 1 ? -1 : 1) : (c.num ? -1 : 1) }) },
      h('span', null, c.l), active && icon(o.sort.dir === 1 ? 'up' : 'down', { size: 12 })) : h('span', { class: 'k-th' }, c.l);
    return h('th', { scope: 'col', class: [c.num && 'ra', c.sticky && 'is-sticky', c.cls, c.phone === false && 'k-nophone', c.wide === false && 'k-nowide', active && 'is-sorted'], style: c.w ? { width: c.w } : null,
      'aria-sort': active ? (o.sort.dir === 1 ? 'ascending' : 'descending') : null, 'data-tip': c.tip || null }, lab);
  }), o.chooser ? h('th', { class: 'k-th-ch', 'aria-hidden': 'true' }) : null));
  const tbody = h('tbody');
  let lastG = null;
  for (const [ri, r] of rows.entries()) {
    const g = o.group && !o.sort?.k?.startsWith('__') ? o.group(r) : null;
    if (g && g !== lastG && (!o.sort || o.sort.k === 'pos' || o.sort.k === '__none')) { tbody.appendChild(h('tr', { class: 'k-tgrp' }, h('th', { colspan: cols.length, scope: 'rowgroup' }, o.groupName ? o.groupName(g) : g))); }
    lastG = g;
    const tr = h('tr', { class: [o.rowClass && o.rowClass(r), o.onRow && 'is-click'], tabindex: o.onRow ? 0 : null, 'data-key': o.rowKey ? o.rowKey(r) : null,
      onclick: o.onRow ? (e) => { if (/** @type {HTMLElement} */ (e.target).closest('button,a,input,select,label')) return; o.onRow(r); } : null,
      onkeydown: o.onRow ? (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') o.onRow(r); } : null },
    cols.map((c) => h('td', { class: [c.num && 'ra num', c.sticky && 'is-sticky', c.cls, c.phone === false && 'k-nophone', c.wide === false && 'k-nowide'] }, c.cell(r, ri))), o.chooser ? h('td', { class: 'k-th-ch' }) : null);
    tbody.appendChild(tr);
  }
  const tb = h('table', { class: ['k-tbl', o.dense && 'k-tbl--dense'] }, o.caption && h('caption', { class: 'sr' }, o.caption), thead, tbody);
  const wrap = h('div', { class: 'k-tblw' });
  if (o.chooser) wrap.appendChild(chooserBtn(o, hidden));
  const scroller = h('div', { class: 'k-tbls' }, tb);
  wrap.appendChild(scroller);
  scrollCue(wrap, scroller);
  if (!rows.length && o.empty) wrap.appendChild(o.empty);
  return wrap;
}

/**
 * Wide tables on narrow screens: mark the wrapper with data-more="l"/"r" while columns are hidden to either side, so CSS
 * can draw an edge fade and a chevron (P1-9: the scroll was invisible and columns were cut mid-word).
 * @param {HTMLElement} wrap @param {HTMLElement} sc
 */
function scrollCue(wrap, sc) {
  const upd = () => {
    const max = sc.scrollWidth - sc.clientWidth;
    const v = max > 4 ? [sc.scrollLeft > 4 && 'l', sc.scrollLeft < max - 4 && 'r'].filter(Boolean).join(' ') : '';
    if (v) wrap.dataset.more = v; else delete wrap.dataset.more;
  };
  sc.addEventListener('scroll', upd, { passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(upd).observe(sc);
  else requestAnimationFrame(upd);
}

/** @param {string} id @param {Col[]} cols */
function loadHidden(id, cols) {
  try { const v = JSON.parse(localStorage.getItem('menajer2_cols_' + id) || 'null'); if (v) return new Set(v); } catch { /* default */ }
  return new Set(cols.filter((c) => c.hide).map((c) => c.k));
}
function chooserBtn(o, hidden) {
  const d = h('details', { class: 'k-colch' }, h('summary', { 'aria-label': 'Sütunları seç', 'data-tip': 'Sütunları seç' }, icon('columns', { size: 16 }), h('span', { class: 'sr' }, 'Sütunlar')));
  const list = h('div', { class: 'k-colch__m' });
  for (const c of o.cols) {
    if (c.sticky) continue;
    list.appendChild(h('label', null, h('input', { type: 'checkbox', checked: !hidden.has(c.k), onchange: (e) => {
      if (/** @type {HTMLInputElement} */ (e.target).checked) hidden.delete(c.k); else hidden.add(c.k);
      localStorage.setItem('menajer2_cols_' + o.id, JSON.stringify([...hidden]));
      d.dispatchEvent(new CustomEvent('k-cols', { bubbles: true }));
    } }), h('span', null, c.l)));
  }
  d.appendChild(list);
  return d;
}

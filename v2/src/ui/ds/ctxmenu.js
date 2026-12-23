// Context menu (kx-ctx): right click, long press (touch), the ContextMenu key / Shift+F10, or a "⋯" row button.
// One menu open at a time; arrow keys move, Enter runs, Escape closes and gives focus back to the opener.
import { h } from './dom.js';
import { icon } from './icons.js';

/**
 * @typedef {{l:string, icon?:string, run?:()=>void, href?:string, disabled?:boolean, hint?:string}|'-'} CtxItem
 */
let cur = null;
let opener = null;

export function closeCtx() {
  if (!cur) return;
  cur.remove(); cur = null;
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('blur', closeCtx);
  window.removeEventListener('hashchange', closeCtx);
  if (opener && document.contains(opener)) opener.focus?.({ preventScroll: true });
  opener = null;
}
const outside = (e) => { if (cur && !cur.contains(/** @type {Node} */ (e.target))) closeCtx(); };
function onKey(e) {
  if (!cur) return;
  const items = [...cur.querySelectorAll('button:not([disabled]),a')];
  const i = items.indexOf(/** @type {any} */ (document.activeElement));
  if (e.key === 'Escape') { e.preventDefault(); closeCtx(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
  else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus(); }
  else if (e.key === 'Tab') closeCtx();
}

/**
 * Open a menu at a point (viewport coordinates).
 * @param {CtxItem[]} items @param {{x:number,y:number}} at @param {{title?:string, from?:Element|null}} [o]
 */
export function openCtx(items, at, o = {}) {
  closeCtx();
  opener = o.from || /** @type {Element|null} */ (document.activeElement);
  const m = h('div', { class: 'kx-ctx', role: 'menu', 'aria-label': o.title || 'İşlemler' },
    o.title ? h('div', { class: 'kx-ctx__h', 'aria-hidden': 'true' }, o.title) : null,
    items.filter(Boolean).map((it) => {
      if (it === '-') return h('hr', { role: 'separator' });
      const inner = [it.icon ? icon(it.icon, { size: 15 }) : h('span', { style: 'width:15px' }), h('span', { class: 'grow' }, it.l), it.hint ? h('small', { class: 'mu' }, it.hint) : null];
      const run = (e) => { e.preventDefault(); const f = it.run; const href = it.href; closeCtx(); if (f) f(); else if (href) location.hash = href.replace(/^#/, ''); };
      return it.href && !it.run && !it.disabled
        ? h('a', { role: 'menuitem', href: it.href, onclick: run }, inner)
        : h('button', { type: 'button', role: 'menuitem', disabled: !!it.disabled, onclick: run }, inner);
    }));
  document.body.appendChild(m); cur = m;
  const mw = m.offsetWidth, mh = m.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - mw - 8, at.x));
  const top = at.y + mh + 8 > window.innerHeight ? Math.max(8, at.y - mh) : at.y;
  Object.assign(m.style, { left: `${left}px`, top: `${top}px` });
  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', closeCtx);
    window.addEventListener('hashchange', closeCtx);
    /** @type {HTMLElement|null} */ (m.querySelector('button:not([disabled]),a'))?.focus();
  }, 0);
  return m;
}

/**
 * Wire an element so right click, long press (500 ms, touch/pen) and the menu key open `make()`'s items.
 * @param {HTMLElement} el @param {()=>CtxItem[]} make @param {{title?:string|(()=>string)}} [o]
 */
export function ctxOn(el, make, o = {}) {
  const title = () => (typeof o.title === 'function' ? o.title() : o.title);
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); openCtx(make(), { x: e.clientX, y: e.clientY }, { title: title(), from: el }); });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = el.getBoundingClientRect(); openCtx(make(), { x: r.left + 24, y: r.bottom }, { title: title(), from: el }); }
  });
  let t = 0, sx = 0, sy = 0;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    sx = e.clientX; sy = e.clientY; clearTimeout(t);
    t = window.setTimeout(() => { el.dataset.lp = '1'; openCtx(make(), { x: sx, y: sy }, { title: title(), from: el }); }, 500);
  });
  const cancel = () => clearTimeout(t);
  el.addEventListener('pointerup', cancel); el.addEventListener('pointercancel', cancel); el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) cancel(); });
  // a long press must not also count as a click (open the profile, select the row)
  el.addEventListener('click', (e) => { if (el.dataset.lp) { delete el.dataset.lp; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  return el;
}

/** A small "⋯" button that opens the same menu (touch, keyboard and discoverability). */
export const ctxBtn = (make, o = {}) => h('button', { type: 'button', class: 'kx-more', 'aria-haspopup': 'menu', 'aria-label': o.label || 'İşlemler', 'data-tip': o.label || 'İşlemler',
  onclick: (e) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); openCtx(make(), { x: r.right - 220, y: r.bottom + 4 }, { title: typeof o.title === 'function' ? o.title() : o.title, from: e.currentTarget }); } }, icon('more', { size: 16 }));

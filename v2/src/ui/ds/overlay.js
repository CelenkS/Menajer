// Overlays: sheets (modal or wide side sheet), toasts, tooltips, confirm. Focus is trapped in sheets and restored on close.
import { h, mount } from './dom.js';
import { icon } from './icons.js';

const stack = [];
/**
 * Open a sheet. Returns a handle with close() and body (to re-render into).
 * @param {{title?:string, size?:'s'|'m'|'l'|'full'|'page', side?:boolean, onClose?:()=>void, cls?:string, label?:string, actions?:Node|null, noClose?:boolean}} o
 * @param {...any} body
 */
export function sheet(o, ...body) {
  const prev = /** @type {HTMLElement|null} */ (document.activeElement);
  const bodyEl = h('div', { class: 'k-sh__b' }, ...body);
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    const i = stack.indexOf(handle); if (i >= 0) stack.splice(i, 1);
    root.classList.add('is-out'); setTimeout(() => root.remove(), 160);
    o.onClose && o.onClose(); if (prev && prev.focus) prev.focus();
  };
  const head = o.title != null ? h('header', { class: 'k-sh__h' }, h('h2', { class: 't-d3' }, o.title), o.actions || null, !o.noClose && h('button', { type: 'button', class: 'k-ibtn', 'aria-label': 'Kapat', 'data-tip': 'Kapat (Esc)', onclick: close }, icon('x'))) : null;
  const box = h('div', { class: ['k-sh', `k-sh--${o.size || 'm'}`, o.side && 'k-sh--side', o.cls], role: 'dialog', 'aria-modal': 'true', 'aria-label': o.label || o.title || 'Pencere' }, head, bodyEl);
  const root = h('div', { class: 'k-shw', onmousedown: (e) => { if (e.target === root && !o.noClose) close(); } }, box);
  root.addEventListener('keydown', (e) => {
    const ke = /** @type {KeyboardEvent} */ (e);
    if (ke.key === 'Escape' && !o.noClose) { ke.stopPropagation(); close(); }
    if (ke.key === 'Tab') {
      const f = [...box.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !/** @type {any} */ (x).disabled && /** @type {HTMLElement} */ (x).offsetParent !== null);
      if (!f.length) return; const first = /** @type {HTMLElement} */ (f[0]), last = /** @type {HTMLElement} */ (f[f.length - 1]);
      if (ke.shiftKey && document.activeElement === first) { last.focus(); ke.preventDefault(); } else if (!ke.shiftKey && document.activeElement === last) { first.focus(); ke.preventDefault(); }
    }
  });
  document.getElementById('overlays').appendChild(root);
  const handle = { close, body: bodyEl, root, noClose: !!o.noClose, set: (...kids) => mount(bodyEl, ...kids) };
  stack.push(handle);
  requestAnimationFrame(() => { const f = /** @type {HTMLElement|null} */ (box.querySelector('[autofocus],.k-sh__b button,.k-sh__b input,.k-sh__b select,.k-sh__h button')); (f || box).focus?.(); });
  return handle;
}
export const topSheet = () => stack[stack.length - 1] || null;
// Escape closes the top sheet even when focus has left it (e.g. after a tap on the scrim edge or a re-render).
if (typeof document !== 'undefined') document.addEventListener('keydown', (e) => {
  const top = stack[stack.length - 1];
  if (e.key === 'Escape' && top && !top.noClose && !top.root.contains(document.activeElement)) { e.preventDefault(); top.close(); }
});
export const closeAllSheets = () => { while (stack.length) stack[stack.length - 1].close(); };

/**
 * Confirm dialog. Resolves true/false.
 * @param {{title:string, text?:string, ok?:string, cancel?:string, danger?:boolean}} o
 */
export function confirmBox(o) {
  return new Promise((res) => {
    let done = false;
    const fin = (v) => { if (done) return; done = true; sh.close(); res(v); };
    const sh = sheet({ title: o.title, size: 's', onClose: () => { if (!done) { done = true; res(false); } } },
      o.text && h('p', { class: 'k-sh__p' }, o.text),
      h('div', { class: 'k-sh__f' }, h('button', { type: 'button', class: 'k-btn k-btn--ghost', onclick: () => fin(false) }, h('span', null, o.cancel || 'Vazgeç')),
        h('button', { type: 'button', class: ['k-btn', o.danger ? 'k-btn--neg' : 'k-btn--pri'], onclick: () => fin(true), autofocus: true }, h('span', null, o.ok || 'Tamam'))));
  });
}

/** Toast. @param {string} msg @param {{tone?:'acc'|'neg'|'warn', action?:{l:string,f:()=>void}, ms?:number}} [o] */
export function toast(msg, o = {}) {
  const host = document.getElementById('toasts');
  // one note per subject: a toast with the same key (or the same text) replaces the one on screen instead of stacking
  for (const x of host.querySelectorAll('.k-toast')) if ((o.key && x.dataset.key === o.key) || (typeof msg === 'string' && x.dataset.msg === msg)) x.remove();
  const t = h('div', { class: ['k-toast', o.tone && `k-toast--${o.tone}`], role: 'status', 'data-key': o.key || null, 'data-msg': typeof msg === 'string' ? msg : null }, h('span', null, msg), o.action && h('button', { type: 'button', class: 'k-toast__a', onclick: () => { o.action.f(); t.remove(); } }, o.action.l));
  host.appendChild(t);
  setTimeout(() => { t.classList.add('is-out'); setTimeout(() => t.remove(), 250); }, o.ms || 3600);
}

/** Global tooltip for [data-tip] on hover and keyboard focus. */
export function installTooltips() {
  const tip = h('div', { class: 'k-tip', role: 'tooltip', id: 'k-tip' });
  document.body.appendChild(tip);
  let cur = null, timer = 0;
  const show = (el) => {
    const text = el.getAttribute('data-tip'); if (!text) return;
    cur = el; tip.textContent = text; tip.classList.add('is-on');
    const r = el.getBoundingClientRect(); const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2, y = r.top - th - 8;
    if (y < 6) y = r.bottom + 8; x = Math.max(6, Math.min(innerWidth - tw - 6, x));
    tip.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  };
  const hide = () => { cur = null; tip.classList.remove('is-on'); clearTimeout(timer); };
  document.addEventListener('pointerover', (e) => { const el = /** @type {HTMLElement} */ (e.target).closest?.('[data-tip]'); if (el === cur) return; hide(); if (el && /** @type {PointerEvent} */ (e).pointerType === 'mouse') timer = /** @type {any} */ (setTimeout(() => show(el), 320)); });
  document.addEventListener('focusin', (e) => { const el = /** @type {HTMLElement} */ (e.target).closest?.('[data-tip]'); hide(); if (el && el.matches(':focus-visible')) show(el); });
  document.addEventListener('focusout', hide);
  document.addEventListener('scroll', hide, true);
}

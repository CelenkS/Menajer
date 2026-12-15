// Screen-sheet system: open any route in a wide sheet over the current view (pre-match, paused live match).
// Links inside stay in the sheet; "Geri" walks the sheet's own stack; "Maça dön" closes it.
import { h, mount, icon } from '../ds/ui.js';
import { sheet } from '../ds/overlay.js';
import { match } from '../router.js';

/**
 * @param {string} hash e.g. '#/taktik'
 * @param {{returnLabel?:string}} [o]
 */
export function openScreenSheet(hash, o = {}) {
  const stack = [hash];
  const host = h('div', { class: 'sx', 'data-sheet-screen': '1' });
  const title = h('span', { class: 'ell' });
  const backBtn = h('button', { type: 'button', class: 'k-btn k-btn--ghost k-btn--s', onclick: () => { if (stack.length > 1) { stack.pop(); draw(); } } }, icon('back', { size: 16 }), h('span', null, 'Geri'));
  const sh = sheet({ title: '', side: true, cls: 'sx-sheet', label: 'Ekran', actions: h('div', { class: 'row' }, backBtn, h('button', { type: 'button', class: 'k-btn k-btn--pri k-btn--s', onclick: () => sh.close() }, h('span', null, o.returnLabel || 'Maça dön'))) }, host);
  sh.root.querySelector('.k-sh__h h2').replaceChildren(title);
  const draw = () => {
    const m = match(stack[stack.length - 1]);
    backBtn.disabled = stack.length < 2;
    if (!m) { mount(host, h('p', null, 'Ekran bulunamadı.')); return; }
    title.textContent = typeof m.sc.title === 'function' ? m.sc.title(m.params) : m.sc.title;
    mount(host, m.sc.render(m.params, { inSheet: true, query: m.query, nav: (x) => { stack.push(x); draw(); } }));
  };
  host.addEventListener('click', (e) => {
    const a = /** @type {HTMLElement} */ (e.target).closest('a[href^="#/"]');
    if (!a) return; e.preventDefault(); stack.push(a.getAttribute('href')); draw();
  });
  host.addEventListener('k-refresh', draw);
  draw();
  return sh;
}

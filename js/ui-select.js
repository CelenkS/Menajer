/* Menajer — temalı açılır seçim kutusu. Her select.inp otomatik olarak dönüştürülür; asıl <select> gizli kalır, değer ve change olayı onun üzerinden akar. */
(function () {
'use strict';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10l5 5 5-5"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
let open = null, uid = 0;

function label(sel) { const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ''; }
function sync(sel) { const b = sel._csb; if (!b) return; b.querySelector('.cs-v').textContent = label(sel); b.disabled = sel.disabled; }

function enhance(sel) {
  if (sel._csb || sel.multiple || sel.dataset.native != null) return;
  const b = document.createElement('button'); b.type = 'button';
  b.className = sel.className.replace(/\binp\b/, '') + ' inp cs-btn'; b.style.cssText = sel.style.cssText;
  b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
  if (sel.id) { b.id = 'cs-' + sel.id; const lb = document.querySelector(`label[for="${sel.id}"]`); if (lb) lb.htmlFor = b.id; }
  const al = sel.getAttribute('aria-label'); if (al) b.setAttribute('aria-label', al);
  b.innerHTML = `<span class="cs-v"></span><span class="cs-ch">${CHEV}</span>`;
  sel._csb = b; sel.classList.add('cs-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  sel.after(b); sync(sel);
  sel.addEventListener('change', () => sync(sel));
  b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (open && open.sel === sel) close(); else show(sel); });
  b.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) show(sel); }
  });
}

function show(sel) {
  close();
  const b = sel._csb, opts = [...sel.options]; const many = opts.length > 12;
  const pop = document.createElement('div'); pop.className = 'cs-pop'; pop.id = 'csp' + (++uid);
  pop.innerHTML = `${many ? `<div class="cs-q"><input type="text" placeholder="Ara…" aria-label="Listede ara" autocomplete="off"></div>` : ''}<div class="cs-l" role="listbox" tabindex="-1">${opts.map((o, i) => `<div class="cs-o${i === sel.selectedIndex ? ' on' : ''}${o.disabled ? ' dis' : ''}" role="option" data-i="${i}" aria-selected="${i === sel.selectedIndex}"><span class="cs-t">${esc(o.textContent)}</span><span class="cs-k">${CHECK}</span></div>`).join('')}</div>`;
  document.body.appendChild(pop);
  const list = pop.querySelector('.cs-l'), q = pop.querySelector('.cs-q input');
  open = { sel, pop, act: sel.selectedIndex };
  b.setAttribute('aria-expanded', 'true'); b.classList.add('open');
  place();
  const cur = list.querySelector('.cs-o.on'); if (cur) cur.scrollIntoView({ block: 'center' });
  hi(open.act);
  (q || list).focus({ preventScroll: true });
  list.addEventListener('mousemove', e => { const o = e.target.closest('.cs-o'); if (o && !o.classList.contains('dis')) hi(+o.dataset.i, true); });
  list.addEventListener('click', e => { const o = e.target.closest('.cs-o'); if (o && !o.classList.contains('dis')) pick(+o.dataset.i); });
  if (q) q.addEventListener('input', () => { const v = q.value.toLocaleLowerCase('tr'); let first = -1;
    list.querySelectorAll('.cs-o').forEach(o => { const m = !v || o.textContent.toLocaleLowerCase('tr').includes(v); o.hidden = !m; if (m && first < 0) first = +o.dataset.i; });
    if (first >= 0) hi(first); });
  pop.addEventListener('keydown', key);
  let ta = '', taT = 0;
  pop._ta = ch => { const now = Date.now(); ta = now - taT > 700 ? ch : ta + ch; taT = now;
    const i = opts.findIndex(o => o.textContent.toLocaleLowerCase('tr').startsWith(ta)); if (i >= 0) hi(i); };
}
function vis() { return [...open.pop.querySelectorAll('.cs-o:not([hidden]):not(.dis)')].map(o => +o.dataset.i); }
function hi(i, noScroll) {
  if (!open) return; open.act = i;
  open.pop.querySelectorAll('.cs-o').forEach(o => o.classList.toggle('act', +o.dataset.i === i));
  const el = open.pop.querySelector(`.cs-o[data-i="${i}"]`); if (el && !noScroll) el.scrollIntoView({ block: 'nearest' });
}
function key(e) {
  if (!open) return; const v = vis(); const p = v.indexOf(open.act);
  if (e.key === 'ArrowDown') { e.preventDefault(); hi(v[Math.min(v.length - 1, p + 1)] ?? v[0]); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); hi(v[Math.max(0, p - 1)] ?? v[0]); }
  else if (e.key === 'Home') { e.preventDefault(); hi(v[0]); }
  else if (e.key === 'End') { e.preventDefault(); hi(v[v.length - 1]); }
  else if (e.key === 'Enter') { e.preventDefault(); if (open.act >= 0) pick(open.act); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const b = open.sel._csb; close(); b.focus(); }
  else if (e.key === 'Tab') close();
  else if (e.key.length === 1 && !open.pop.querySelector('.cs-q')) open.pop._ta(e.key.toLocaleLowerCase('tr'));
}
function pick(i) {
  const sel = open.sel, b = sel._csb; close();
  if (sel.selectedIndex !== i) { sel.selectedIndex = i; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
  sync(sel); b.focus();
}
function place() {
  if (!open) return; const b = open.sel._csb, pop = open.pop; const r = b.getBoundingClientRect();
  if (!b.isConnected || !r.width) return close();
  const vw = innerWidth, vh = innerHeight;
  if (vw < 600) { pop.classList.add('sheet'); pop.style.cssText = ''; return; }
  const w = Math.max(r.width, Math.min(320, vw - 24)); const below = vh - r.bottom - 12, above = r.top - 12;
  const up = below < 240 && above > below; const mh = Math.min(360, up ? above : below);
  pop.style.cssText = `left:${Math.min(Math.max(12, r.left), vw - w - 12)}px;width:${w}px;max-height:${mh}px;${up ? `bottom:${vh - r.top + 6}px` : `top:${r.bottom + 6}px`}`;
  pop.classList.toggle('up', up);
}
function close() {
  if (!open) return; const { sel, pop } = open; open = null;
  pop.remove(); if (sel._csb) { sel._csb.setAttribute('aria-expanded', 'false'); sel._csb.classList.remove('open'); }
}
document.addEventListener('pointerdown', e => { if (open && !open.pop.contains(e.target) && !open.sel._csb.contains(e.target)) close(); }, true);
addEventListener('resize', () => place());
document.addEventListener('scroll', e => { if (open && !open.pop.contains(e.target)) place(); }, true);

function scan(root) { (root.querySelectorAll ? root.querySelectorAll('select.inp') : []).forEach(enhance); if (root.matches && root.matches('select.inp')) enhance(root); }
const mo = new MutationObserver(ms => { for (const m of ms) { for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
  if (m.type === 'childList' && m.target.tagName === 'SELECT' && m.target._csb) sync(m.target); }
  if (open && !open.sel.isConnected) close(); });
const start = () => { scan(document.body); mo.observe(document.body, { childList: true, subtree: true }); };
if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
window.UI = window.UI || {}; window.UI.syncSelect = sync;
})();

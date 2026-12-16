// Picker: the design-system replacement for native <select>.
// Trigger button (role=combobox) + listbox in a popover (desktop) or a bottom sheet (phone, phone landscape).
// Same call shape as the old select(): picker(options, value, onChange, o). onChange gets the value as a string.
// Options: {v, l, sub?, meta?, icon?: Node|(()=>Node), disabled?, kw?} or a group {group, sub?, icon?, items:[...]}.
import { h } from './dom.js';
import { icon } from './icons.js';

const TR = { ı: 'i', İ: 'i', ş: 's', Ş: 's', ğ: 'g', Ğ: 'g', ü: 'u', Ü: 'u', ö: 'o', Ö: 'o', ç: 'c', Ç: 'c', â: 'a', î: 'i', û: 'u' };
const fold = (t) => String(t ?? '').replace(/[ıİşŞğĞüÜöÖçÇâîû]/g, (c) => TR[c]).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const node = (x) => (typeof x === 'function' ? x() : x instanceof Node ? x.cloneNode(true) : null);
const sheetMode = () => typeof matchMedia === 'function' && matchMedia('(max-width:760px), (max-height:520px) and (orientation:landscape)').matches;
let uid = 0;
let openOne = null; // only one picker open at a time

/** Flatten options into sections [{head, items}]. */
function sections(opts) {
  const out = []; let loose = null;
  for (const x of opts || []) {
    if (x && x.group != null) { loose = null; out.push({ head: { l: x.group, sub: x.sub, icon: x.icon }, items: (x.items || []).map(norm) }); }
    else { if (!loose) { loose = { head: null, items: [] }; out.push(loose); } loose.items.push(norm(x)); }
  }
  return out;
}
const norm = (x) => ({ ...x, v: String(x.v), l: x.l ?? String(x.v) });

/**
 * @param {any[]} opts
 * @param {string|number} value
 * @param {(v:string)=>void} onChange
 * @param {{label?:string, cls?:string, search?:boolean, placeholder?:string, title?:string, showSub?:boolean, width?:number, disabled?:boolean}} [o]
 */
export function picker(opts, value, onChange, o = {}) {
  const secs = sections(opts);
  const all = secs.flatMap((sc) => sc.items.map((it) => ({ ...it, head: sc.head })));
  let cur = String(value ?? '');
  const id = `kp${++uid}`;
  const find = (v) => all.find((x) => x.v === v);
  const lab = h('span', { class: 'k-pick__v' });
  const trig = h('button', { type: 'button', class: ['k-sel', 'k-pick', o.cls], role: 'combobox', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': `${id}-lb`, 'aria-label': o.label || null, disabled: !!o.disabled || null, 'data-value': cur },
    lab, h('span', { class: 'k-pick__ch', 'aria-hidden': 'true' }, icon('down', { size: 14 })));
  const paint = () => {
    const it = find(cur); trig.dataset.value = cur;
    const ic = it ? node(it.icon) || (it.head && o.headIcon !== false ? node(it.head.icon) : null) : null;
    lab.replaceChildren(...[ic && h('span', { class: 'k-pick__i' }, ic), h('span', { class: 'k-pick__t' }, it ? it.l : (o.placeholder || 'Seç')), it && o.showSub && (it.sub || it.head?.l) ? h('small', { class: 'k-pick__s' }, it.sub || it.head.l) : null].filter(Boolean));
    trig.title = it ? `${o.label ? `${o.label}: ` : ''}${it.l}` : '';
  };
  paint();
  Object.defineProperty(trig, 'value', { get: () => cur, set: (v) => { cur = String(v); paint(); }, configurable: true });

  const commit = (v) => { const ch = v !== cur; cur = v; paint(); close(true); if (ch) onChange(v); };

  // ---- the open list ----
  let pop = null, list = null, q = null, active = -1, shown = [], ta = '', taT = 0;
  const useSearch = o.search ?? all.length > 10;
  function build(filter = '') {
    const f = fold(filter.trim()); shown = [];
    const kids = [];
    for (const sc of secs) {
      const its = sc.items.filter((it) => !f || fold(`${it.l} ${it.sub || ''} ${it.kw || ''} ${sc.head?.l || ''}`).includes(f));
      if (!its.length) continue;
      const hid = sc.head ? `${id}-g${kids.length}` : null;
      const rows = its.map((it) => {
        const i = shown.length; shown.push(it);
        const on = it.v === cur;
        return h('div', { id: `${id}-o${i}`, class: ['k-pick__o', on && 'is-on', it.disabled && 'is-dis'], role: 'option', 'aria-selected': String(on), 'aria-disabled': it.disabled ? 'true' : null, 'data-i': i,
          onmousemove: () => setActive(i, false), onclick: () => { if (!it.disabled) commit(it.v); } },
          it.icon ? h('span', { class: 'k-pick__i' }, node(it.icon)) : null,
          h('span', { class: 'k-pick__ot' }, h('span', { class: 'k-pick__ol' }, it.l), it.sub ? h('small', null, it.sub) : null),
          it.meta != null ? h('span', { class: 'k-pick__m' }, it.meta) : null,
          h('span', { class: 'k-pick__ck', 'aria-hidden': 'true' }, on ? icon('check', { size: 15 }) : null));
      });
      kids.push(sc.head ? h('div', { class: 'k-pick__g', role: 'group', 'aria-labelledby': hid }, h('div', { class: 'k-pick__gh', id: hid }, sc.head.icon ? h('span', { class: 'k-pick__i' }, node(sc.head.icon)) : null, h('span', null, sc.head.l), sc.head.sub ? h('small', null, sc.head.sub) : null), rows) : rows);
    }
    if (!shown.length) kids.push(h('div', { class: 'k-pick__none' }, 'Sonuç yok'));
    list.replaceChildren(...kids.flat());
    const ci = shown.findIndex((x) => x.v === cur);
    setActive(ci >= 0 && !filter ? ci : shown.findIndex((x) => !x.disabled), true, true);
  }
  function setActive(i, scroll = true, center = false) {
    if (!list) return;
    list.querySelector('.is-act')?.classList.remove('is-act');
    active = i; const el = i >= 0 ? list.querySelector(`#${id}-o${i}`) : null;
    if (el) { el.classList.add('is-act'); (q || list).setAttribute('aria-activedescendant', el.id); if (scroll) el.scrollIntoView({ block: center ? 'center' : 'nearest' }); }
    else (q || list).removeAttribute('aria-activedescendant');
  }
  const move = (d) => { if (!shown.length) return; let i = active; for (let k = 0; k < shown.length; k++) { i = Math.max(0, Math.min(shown.length - 1, i + d)); if (!shown[i].disabled) break; if (i === 0 || i === shown.length - 1) break; } setActive(i); };
  function onKey(e) {
    const k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (k === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (k === 'PageDown') { e.preventDefault(); move(8); }
    else if (k === 'PageUp') { e.preventDefault(); move(-8); }
    else if (k === 'Home' && !q) { e.preventDefault(); setActive(0); }
    else if (k === 'End' && !q) { e.preventDefault(); setActive(shown.length - 1); }
    else if (k === 'Enter' || (k === ' ' && !q)) { e.preventDefault(); const it = shown[active]; if (it && !it.disabled) commit(it.v); }
    else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (k === 'Tab') { close(false); }
    else if (!q && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { typeAhead(k); }
  }
  function typeAhead(ch) {
    clearTimeout(taT); ta += fold(ch); taT = setTimeout(() => { ta = ''; }, 700);
    const start = ta.length === 1 ? active + 1 : active;
    for (let k = 0; k < shown.length; k++) { const i = (start + k) % shown.length; if (!shown[i].disabled && fold(shown[i].l).startsWith(ta)) { setActive(i); return true; } }
    return false;
  }
  const outside = (e) => { if (pop && !pop.contains(e.target) && !trig.contains(e.target)) close(false); };
  const place = () => {
    if (!pop || pop.classList.contains('is-sheet')) return;
    const r = trig.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, gap = 6;
    const w = Math.min(Math.max(r.width, o.width || 260), vw - 16);
    const below = vh - r.bottom - gap - 10, above = r.top - gap - 10;
    const up = below < 260 && above > below;
    const mh = Math.max(160, Math.min(440, up ? above : below));
    Object.assign(pop.style, { left: `${Math.max(8, Math.min(r.left, vw - w - 8))}px`, width: `${w}px`, maxHeight: `${mh}px`, top: up ? '' : `${r.bottom + gap}px`, bottom: up ? `${vh - r.top + gap}px` : '' });
    pop.classList.toggle('is-up', up);
  };
  function open() {
    if (pop || trig.disabled) return;
    if (openOne && openOne !== close) openOne(false);
    openOne = close;
    const sheet = sheetMode();
    list = h('div', { class: 'k-pick__l', id: `${id}-lb`, role: 'listbox', tabindex: '-1', 'aria-label': o.label || 'Seçenekler', onkeydown: q ? null : onKey });
    q = useSearch ? h('input', { class: 'k-in k-pick__q', type: 'search', placeholder: 'Ara…', autocomplete: 'off', spellcheck: 'false', 'aria-label': `${o.label || 'Seçenek'} ara`, role: 'combobox', 'aria-controls': `${id}-lb`, 'aria-expanded': 'true', oninput: () => build(q.value), onkeydown: onKey }) : null;
    if (!q) list.addEventListener('keydown', onKey);
    const head = sheet ? h('div', { class: 'k-pick__h' }, h('b', null, o.title || o.label || 'Seç'), h('button', { type: 'button', class: 'k-ibtn', 'aria-label': 'Kapat', onclick: () => close(true) }, icon('x'))) : null;
    const box = h('div', { class: ['k-pick__pop', sheet && 'is-sheet'], 'data-for': id, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(true); } } },
      sheet && h('i', { class: 'k-pick__grab', 'aria-hidden': 'true' }), head, q ? h('div', { class: 'k-pick__qw' }, icon('search', { size: 15 }), q) : null, list);
    pop = sheet ? h('div', { class: 'k-pick__scrim', onmousedown: (e) => { if (e.target === pop) close(true); } }, box) : box;
    if (!sheet) pop.classList.add('k-pick__pop'); // the box is the root
    const host = trig.closest('.k-shw') || document.getElementById('overlays') || document.body;
    host.appendChild(pop);
    build('');
    place();
    trig.setAttribute('aria-expanded', 'true'); trig.classList.add('is-open');
    addEventListener('resize', place); addEventListener('scroll', onScroll, true);
    document.addEventListener('mousedown', outside, true); document.addEventListener('touchstart', outside, { capture: true, passive: true });
    requestAnimationFrame(() => (q && !sheet ? q : list).focus({ preventScroll: true }));
    if (q && sheet) list.focus({ preventScroll: true });
  }
  const onScroll = (e) => { if (pop && !pop.contains(/** @type {Node} */ (e.target))) place(); };
  function close(refocus) {
    if (!pop) return;
    const p = pop; pop = null; q = null; list = null;
    if (openOne === close) openOne = null;
    p.classList.add('is-out'); setTimeout(() => p.remove(), 120);
    trig.setAttribute('aria-expanded', 'false'); trig.classList.remove('is-open');
    removeEventListener('resize', place); removeEventListener('scroll', onScroll, true);
    document.removeEventListener('mousedown', outside, true); document.removeEventListener('touchstart', outside, true);
    if (refocus) trig.focus({ preventScroll: true });
  }
  trig.addEventListener('click', (e) => { e.preventDefault(); if (pop) close(true); else open(); });
  trig.addEventListener('keydown', (e) => {
    const k = e.key;
    if (pop) return;
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ' || (k === 'F4') || (e.altKey && k === 'ArrowDown')) { e.preventDefault(); open(); return; }
    if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { // closed type-ahead, like a native select
      clearTimeout(taT); ta += fold(k); taT = setTimeout(() => { ta = ''; }, 700);
      const st = all.findIndex((x) => x.v === cur); const start = ta.length === 1 ? st + 1 : Math.max(0, st);
      for (let j = 0; j < all.length; j++) { const it = all[(start + j) % all.length]; if (!it.disabled && fold(it.l).startsWith(ta)) { if (it.v !== cur) { cur = it.v; paint(); onChange(it.v); } break; } }
    }
  });
  return trig;
}

// Design-system components. Every class is namespaced (k-*) to avoid the old collisions (.v2, .ph, .nm).
import { h, s, append, mount } from './dom.js';
import { icon } from './icons.js';
import { POS, fmt } from './football.js';

/**
 * Button.
 * @param {string|Node|null} label
 * @param {{kind?:'pri'|'sec'|'ghost'|'neg'|'quiet', icon?:string, iconRight?:string, onClick?:(e:Event)=>void, size?:'s'|'m'|'l', title?:string, disabled?:boolean, href?:string, cls?:string, attrs?:Record<string,any>}} [o]
 */
export function btn(label, o = {}) {
  const tag = o.href ? 'a' : 'button';
  return h(tag, { class: ['k-btn', `k-btn--${o.kind || 'sec'}`, o.size && `k-btn--${o.size}`, !label && 'k-btn--icon', o.cls], type: o.href ? null : 'button', href: o.href || null,
    onclick: o.onClick, title: o.title || null, 'aria-label': !label ? o.title : null, disabled: o.disabled || null, ...(o.attrs || {}) },
  o.icon && icon(o.icon, { size: o.size === 's' ? 16 : 18 }), label != null && label !== '' && h('span', null, label), o.iconRight && icon(o.iconRight, { size: 16 }));
}
/** Icon-only button with tooltip and optional count badge. */
export function iconBtn(name, label, onClick, o = {}) {
  return h(o.href ? 'a' : 'button', { class: ['k-ibtn', o.cls], type: o.href ? null : 'button', href: o.href || null, 'aria-label': label, 'data-tip': label, onclick: onClick, 'aria-pressed': o.pressed != null ? String(!!o.pressed) : null },
    icon(name), o.badge ? h('span', { class: ['k-badge', o.badgeLive && 'k-badge--live'] }, o.badge > 99 ? '99+' : o.badge) : null);
}
/** Toggle chip. */
export function chip(label, o = {}) {
  return h('button', { type: 'button', class: ['k-chip', o.on && 'is-on', o.cls], 'aria-pressed': String(!!o.on), onclick: o.onClick, title: o.title || null },
    o.icon && icon(o.icon, { size: 14 }), h('span', null, label), o.count != null && h('span', { class: 'k-chip__n' }, o.count));
}
/** Static tag. @param {string} label @param {'acc'|'neg'|'warn'|'mu'|''} [tone] */
export const tag = (label, tone = '') => h('span', { class: ['k-tag', tone && `k-tag--${tone}`] }, label);

/**
 * Segmented control (radiogroup).
 * @param {{v:any,l:string,tip?:string}[]} opts @param {any} value @param {(v:any)=>void} onChange @param {{label?:string, size?:'s'}} [o]
 */
export function seg(opts, value, onChange, o = {}) {
  const el = h('div', { class: ['k-seg', o.size && `k-seg--${o.size}`], role: 'radiogroup', 'aria-label': o.label || null });
  for (const x of opts) el.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': String(x.v === value), class: x.v === value ? 'is-on' : '', 'data-tip': x.tip || null, onclick: () => onChange(x.v) }, x.l));
  el.addEventListener('keydown', (e) => {
    const ke = /** @type {KeyboardEvent} */ (e); if (!['ArrowLeft', 'ArrowRight'].includes(ke.key)) return;
    const i = opts.findIndex((x) => x.v === value); const n = opts[(i + (ke.key === 'ArrowRight' ? 1 : opts.length - 1)) % opts.length]; onChange(n.v); ke.preventDefault();
  });
  return el;
}

/** Page header: kit tab + wide title + subline, KPI strip on the right. */
export function pageHead({ title, sub, kpis, actions, kit = true, eyebrow }) {
  return h('header', { class: 'k-ph' },
    h('div', { class: 'k-ph__t' }, kit && h('i', { class: 'k-kit', 'aria-hidden': 'true' }), h('div', { class: 'k-ph__tx' }, eyebrow && h('div', { class: 'k-ph__eb' }, eyebrow), h('h1', { class: 't-d2' }, title), sub && h('p', { class: 'k-ph__sub' }, sub))),
    kpis && kpis.length ? kpiStrip(kpis) : null,
    actions && h('div', { class: 'k-ph__act' }, actions));
}
/** @param {{l:string,v:any,sub?:string,tone?:string,tip?:string}[]} kpis */
export function kpiStrip(kpis) {
  return h('dl', { class: 'k-kpis' }, kpis.map((k) => h('div', { class: 'k-kpi', 'data-tip': k.tip || null }, h('dt', null, k.l), h('dd', { class: ['num', k.tone && `is-${k.tone}`] }, k.v, k.sub && h('small', null, k.sub)))));
}

/**
 * Panel. Stage panels (the one per screen that matters) get the korner.
 * @param {string|Node|null} title @param {{action?:Node|null, cls?:string, stage?:boolean, flush?:boolean, id?:string, sub?:string}} o @param {...any} body
 */
export function panel(title, o = {}, ...body) {
  return h('section', { class: ['k-pn', o.stage && 'k-pn--stage', o.flush && 'k-pn--flush', o.cls], id: o.id || null, 'aria-label': typeof title === 'string' ? title : null },
    (title || o.action) && h('header', { class: 'k-pn__h' }, h('h2', { class: 't-h' }, title), o.sub && h('span', { class: 'k-pn__sub' }, o.sub), o.action && h('div', { class: 'k-pn__a' }, o.action)),
    h('div', { class: 'k-pn__b' }, ...body));
}

/** Notch meter: 5 slanted notches, half steps; pot=true lighter; range=[lo,hi] hatched. @param {number} v 0..5 */
export function notch(v, o = {}) {
  const el = h('span', { class: ['k-nm', o.pot && 'k-nm--pot'], role: 'img', 'aria-label': o.label || `${(Math.round(v * 2) / 2).toLocaleString('tr-TR')} / 5` });
  const lo = o.range ? o.range[0] : v, hi = o.range ? o.range[1] : v;
  for (let i = 0; i < 5; i++) {
    const on = lo >= i + 1 ? 'on' : lo >= i + 0.5 ? 'h' : hi > i ? 'r' : '';
    el.appendChild(h('i', { class: on }));
  }
  return el;
}
/** 10-segment meter for 0..100 values (board, fans, morale). Colour-blind safe: tone also stated as text. */
export function meter10(v, o = {}) {
  const n = Math.round(v / 10);
  const tone = o.tone || (v < 30 ? 'neg' : v < 45 ? 'warn' : '');
  return h('span', { class: ['k-m10', tone && `k-m10--${tone}`], role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(v), 'aria-label': o.label || null },
    Array.from({ length: 10 }, (_, i) => h('i', { class: i < n ? 'on' : '' })));
}
/** Thin bar 0..100. */
export const bar = (v, o = {}) => h('span', { class: ['k-bar', o.tone && `k-bar--${o.tone}`], role: 'img', 'aria-label': o.label || `%${Math.round(v)}` }, h('i', { style: { width: `${Math.max(0, Math.min(100, v))}%` } }));

/** Attribute value cell: number with band, or a range, or unknown. @param {number|[number,number]|null} v */
export function attr(v, o = {}) {
  if (v == null) return h('span', { class: 'k-at k-at--x', 'data-tip': 'Bilinmiyor: gözlemci raporu gerekli' }, '–');
  if (Array.isArray(v)) return h('span', { class: ['k-at', 'k-at--r', `k-at--b${band(v[1])}`], 'data-tip': 'Tahmini aralık' }, `${v[0]}–${v[1]}`);
  return h('span', { class: ['k-at', `k-at--b${band(v)}`, o.key && 'is-key'] }, v);
}
/** @param {number} v */
export const band = (v) => (v <= 5 ? 1 : v <= 10 ? 2 : v <= 15 ? 3 : 4);

/** Rating badge (current ability on a 1–100 scale) with fog-of-war range. */
export function ovr(pv, o = {}) {
  if (!pv) return h('span', { class: 'k-ovr k-ovr--x' }, '–');
  if (pv.ovrR) return h('span', { class: 'k-ovr k-ovr--r', 'data-tip': 'Tahmini puan aralığı. Gözlemci gönderdikçe daralır.' }, `${pv.ovrR[0]}–${pv.ovrR[1]}`);
  const v = pv.ovr;
  return h('span', { class: ['k-ovr', v >= 80 ? 'k-ovr--e' : v >= 70 ? 'k-ovr--g' : '', o.size && `k-ovr--${o.size}`] }, v);
}
/** Potential, known or range or unknown. */
export function pot(pv) {
  if (pv.pot != null) return h('span', { class: 'k-pot num' }, pv.pot);
  if (pv.potR) return h('span', { class: 'k-pot k-pot--r num', 'data-tip': 'Tahmini potansiyel' }, `${pv.potR[0]}–${pv.potR[1]}`);
  return h('span', { class: 'k-pot k-pot--x', 'data-tip': 'Potansiyel için gözlemci raporu gerekli' }, '?');
}
/** Neutral position chip; GK outlined. @param {string} p */
export const posChip = (p, o = {}) => h('span', { class: ['k-pos', p === 'GK' && 'k-pos--gk', o.dim && 'k-pos--dim'], 'data-tip': POS[p] ? POS[p][1] : p }, POS[p] ? POS[p][0] : p);

/** Procedural club crest (original shapes only: no real crest look-alikes). */
export function crest(club, size = 28) {
  if (!club) return h('span', { class: 'k-crest', style: { width: `${size}px`, height: `${size}px` } });
  const [c1, c2] = club.colors || ['#888', '#fff'];
  const sh = club.crest?.shape ?? 0, st = club.crest?.stripe ?? 0;
  const id = `cr${club.id}`;
  const shape = sh === 0 ? 'M16 2a14 14 0 1 1 0 28 14 14 0 0 1 0-28z' : sh === 1 ? 'M5 3h22v13c0 7-5 11-11 13C10 27 5 23 5 16z' : sh === 2 ? 'M16 1.5 30.5 16 16 30.5 1.5 16z' : 'M9 2.5h14L30 16l-7 13.5H9L2 16z';
  const stripes = st === 0 ? s('rect', { x: 0, y: 18, width: 32, height: 6, fill: c2 }) : st === 1 ? s('path', { d: 'M13 0h6v32h-6z', fill: c2 }) : st === 2 ? s('path', { d: 'M0 32 32 0v10L10 32z', fill: c2 }) : s('path', { d: 'M0 0h11v32H0zM21 0h11v32H21z', fill: c2, opacity: '.9' });
  const abbr = (club.abbr || club.short || '?').slice(0, 3);
  return s('svg', { class: 'k-crest', width: size, height: size, viewBox: '0 0 32 32', role: 'img', 'aria-label': club.name },
    s('defs', null, s('clipPath', { id }, s('path', { d: shape }))),
    s('g', { 'clip-path': `url(#${id})` }, s('rect', { width: 32, height: 32, fill: c1 }), stripes),
    s('path', { d: shape, fill: 'none', stroke: 'rgba(0,0,0,.28)', 'stroke-width': 1.2 }),
    size >= 96 ? s('text', { x: 16, y: 13.5, 'text-anchor': 'middle', 'font-size': 7.2, 'font-weight': 800, fill: lum(c1) > 0.55 ? '#0C191B' : '#FFFFFF', 'font-family': 'Archivo', style: 'font-stretch:112%' }, abbr) : null);
}
/** relative luminance of a hex colour */
export function lum(hex) { const n = parseInt(hex.slice(1), 16); const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }

const SKIN = ['#F2D0B4', '#E0B08A', '#C68E62', '#9C6A44', '#6E4A30'];
const HAIR = ['#2A1E16', '#4A3220', '#7A5232', '#B48A55', '#1A1A1A', '#8C8C8C'];
/** Procedural portrait: shirt in club colours, head, hair. Cosmetic hashing only. */
export function face(seed, club, size = 40, o = {}) {
  let x = typeof seed === 'number' ? seed : 7; const r = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const skin = o.skin != null ? SKIN[o.skin] : SKIN[Math.floor(r() * SKIN.length)], hair = o.hair != null ? HAIR[o.hair] : HAIR[Math.floor(r() * HAIR.length)];
  const style = o.style ?? Math.floor(r() * 4);
  const [c1, c2] = club?.colors || ['#3A4A4E', '#E9F0EE'];
  const hairP = style === 0 ? 'M10 15c0-6 3-9 8-9s8 3 8 9c-1-3-3-4-8-4s-7 1-8 4z' : style === 1 ? 'M9.5 16c-.5-7 3-10.5 8.5-10.5S27 9 26.5 16c-.8-2.5-2-3.8-3-4.3-2 1.3-7 1.3-10 0-1 .5-2.2 1.8-4 4.3z' : style === 2 ? 'M11 12.5c1-4.5 4-6.5 7-6.5s6 2 7 6.5c-2-1.5-4.5-2-7-2s-5 .5-7 2z' : 'M10 17c-1-8 3-11.5 8-11.5s9 3.5 8 11.5l-1.5-4c-3-2.5-10-2.5-13 0z';
  return s('svg', { class: ['k-face', o.cls], width: size, height: size, viewBox: '0 0 36 36', 'aria-hidden': 'true' },
    s('rect', { width: 36, height: 36, fill: 'var(--s3)' }),
    s('path', { d: 'M3 36c1-7 6-10 15-10s14 3 15 10z', fill: c1 }),
    s('path', { d: 'M14 26.5 18 31l4-4.5', fill: 'none', stroke: c2, 'stroke-width': 1.6 }),
    s('rect', { x: 15.2, y: 21, width: 5.6, height: 6, rx: 2, fill: skin }),
    s('ellipse', { cx: 18, cy: 15.5, rx: 7.2, ry: 8.4, fill: skin }),
    s('path', { d: hairP, fill: hair }),
    o.beard ? s('path', { d: 'M11.5 17c.5 5 3 7.5 6.5 7.5s6-2.5 6.5-7.5c-1 2.5-3 3.5-6.5 3.5S12.5 19.5 11.5 17z', fill: hair, opacity: '.85' }) : null);
}

/** Empty state: what is missing and what to do. */
export function empty(iconName, title, text, action) {
  return h('div', { class: 'k-empty' }, h('span', { class: 'k-empty__i' }, icon(iconName, { size: 22 })), h('p', { class: 'k-empty__t' }, title), text && h('p', { class: 'k-empty__x' }, text), action || null);
}
/** Loading skeleton rows. */
export const skeleton = (n = 4) => h('div', { class: 'k-skel', 'aria-busy': 'true', 'aria-label': 'Yükleniyor' }, Array.from({ length: n }, () => h('i')));

/** Keyboard hint. */
export const kbd = (k) => h('kbd', { class: 'k-kbd' }, k);

/** Field wrapper. */
export function field(label, control, hint) {
  return h('label', { class: 'k-field' }, h('span', { class: 'k-field__l' }, label), control, hint && h('span', { class: 'k-field__h' }, hint));
}
/** Native select (kept native for accessibility and automation). */
export function select(opts, value, onChange, o = {}) {
  const el = h('select', { class: ['k-sel', o.cls], onchange: (e) => onChange(/** @type {HTMLSelectElement} */ (e.target).value), 'aria-label': o.label || null },
    opts.map((x) => (x.group ? h('optgroup', { label: x.group }, x.items.map((y) => h('option', { value: y.v, selected: String(y.v) === String(value) }, y.l))) : h('option', { value: x.v, selected: String(x.v) === String(value) }, x.l))));
  return el;
}
/** Number stepper with sensible step. */
export function stepper(value, { min = 0, max = 99, step = 1, onChange, label, fmtv = (v) => v }) {
  const set = (v) => onChange(Math.max(min, Math.min(max, v)));
  return h('div', { class: 'k-step', role: 'group', 'aria-label': label || null },
    h('button', { type: 'button', 'aria-label': 'Azalt', onclick: () => set(value - (typeof step === 'function' ? step(value - 1) : step)) }, icon('minus', { size: 14 })),
    h('output', { class: 'num' }, fmtv(value)),
    h('button', { type: 'button', 'aria-label': 'Artır', onclick: () => set(value + (typeof step === 'function' ? step(value) : step)) }, icon('plus', { size: 14 })));
}
/** Labelled switch. */
export function toggle(label, on, onChange, hint) {
  return h('label', { class: 'k-tgl' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => onChange(/** @type {HTMLInputElement} */ (e.target).checked), role: 'switch' }), h('i', { 'aria-hidden': 'true' }), h('span', null, h('b', null, label), hint && h('small', null, hint)));
}

/** Two-sided stat row (us vs them): one hue per side, the value text in ink. */
export function duel(label, a, b, o = {}) {
  const ta = +a, tb = +b, tot = ta + tb || 1;
  const better = o.lowerBetter ? (ta < tb ? 0 : ta > tb ? 1 : -1) : (ta > tb ? 0 : ta < tb ? 1 : -1);
  return h('div', { class: 'k-duel', 'data-tip': `${label}: ${o.fmt ? o.fmt(a) : a} – ${o.fmt ? o.fmt(b) : b}` },
    h('span', { class: ['num', better === 0 && 'b'] }, o.fmt ? o.fmt(a) : a), h('span', { class: 'k-duel__l' }, label), h('span', { class: ['num', better === 1 && 'b'] }, o.fmt ? o.fmt(b) : b),
    h('span', { class: 'k-duel__bar' }, h('i', { class: 'k-duel__a', style: { width: `${(ta / tot) * 100}%` } }), h('i', { class: 'k-duel__b', style: { width: `${(tb / tot) * 100}%` } })));
}
/** Form string G/B/M as small letters (not colour alone). */
export function formRow(arr) {
  return h('span', { class: 'k-form', 'aria-label': `Son maçlar: ${arr.join(' ')}` }, arr.map((r) => h('i', { class: `k-form--${r}` }, r)));
}
/** Turkish relative date line. */
export const when = (iso, now) => `${fmt.day3(iso)} ${fmt.dm(iso)}${now ? ` · ${fmt.rel(now, iso)}` : ''}`;

/** Utility: a definition list of label/value pairs. */
export function facts(pairs) { return h('dl', { class: 'k-facts' }, pairs.filter(Boolean).map(([l, v]) => h('div', null, h('dt', null, l), h('dd', null, v)))); }

export { h, s, append, mount, icon };

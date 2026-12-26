// Design-system components. Every class is namespaced (k-*) to avoid the old collisions (.v2, .ph, .nm).
import { h, s, append, mount } from './dom.js';
import { icon } from './icons.js';
import { faceSvg, lookOf as lookOfF, portraitOf } from './face.js';
import { picker } from './picker.js';
import { flag } from './flags.js';
export { picker, flag };
import { POS, fmt, ATTR, ATTR3 } from './football.js';
import { crestSvg, crestTier, crestDivKey } from './crest.js';
export { crestSvg, crestSpec, CREST_OPTIONS } from './crest.js';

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

/** Page header: wide title + subline, KPI strip on the right. */
export function pageHead({ title, sub, kpis, actions, eyebrow, mark }) {
  // mark: the screen's own emblem (a competition's logo); the club band shows it in place of our crest
  return h('header', { class: 'k-ph' }, mark ? h('span', { class: 'k-ph__mark', hidden: true }, mark) : null,
    h('div', { class: 'k-ph__t' }, h('div', { class: 'k-ph__tx' }, eyebrow && h('div', { class: 'k-ph__eb' }, eyebrow), h('h1', { class: 't-d2' }, title), sub && h('p', { class: 'k-ph__sub' }, sub))),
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
/**
 * Compact key-attribute strip: three-letter label over the value (exact, range or hidden).
 * @param {any} p player view @param {string[]} keys
 */
export function attrStrip(p, keys, o = {}) {
  return h('span', { class: ['k-astrip', o.cls], role: 'list', 'aria-label': 'Ana özellikler' }, keys.map((k) => h('span', { class: 'k-astrip__i', role: 'listitem', title: ATTR[k] },
    h('small', null, ATTR3[k] || k), attr(p.at?.[k]))));
}
/** @param {number} v */
export const band = (v) => (v <= 5 ? 1 : v <= 10 ? 2 : v <= 15 ? 3 : 4);

/** Rating badge (current ability on a 1–100 scale) with fog-of-war range. */
export function ovr(pv, o = {}) {
  if (!pv) return h('span', { class: 'k-ovr k-ovr--x' }, '–');
  if (pv.ovrR) { const t = tierOf((pv.ovrR[0] + pv.ovrR[1]) / 2); return h('span', { class: ['k-ovr', 'k-ovr--r', `k-ovr--t${t}`, o.size && `k-ovr--${o.size}`], 'data-tip': 'Tahmini genel güç aralığı. Gözlemci gönderdikçe daralır.', 'aria-label': `Genel ${pv.ovrR[0]}–${pv.ovrR[1]}` }, `${pv.ovrR[0]}–${pv.ovrR[1]}`); }
  const v = pv.ovr;
  if (v == null) return h('span', { class: 'k-ovr k-ovr--x', 'data-tip': 'Bilinmiyor' }, '?');
  return h('span', { class: ['k-ovr', `k-ovr--t${tierOf(v)}`, o.size && `k-ovr--${o.size}`], 'aria-label': `Genel ${v}` }, v);
}
/** Overall tier 1..5: <50, 50–59, 60–69, 70–79, 80+. */
export const tierOf = (v) => (v >= 80 ? 5 : v >= 75 ? 4 : v >= 65 ? 3 : v >= 55 ? 2 : 1);
/** Potential, known or range or unknown. */
export function pot(pv) {
  if (pv.pot != null) return h('span', { class: 'k-pot num' }, pv.pot);
  if (pv.potR) return h('span', { class: 'k-pot k-pot--r num', 'data-tip': 'Tahmini potansiyel' }, `${pv.potR[0]}–${pv.potR[1]}`);
  return h('span', { class: 'k-pot k-pot--x', 'data-tip': 'Potansiyel için gözlemci raporu gerekli' }, '?');
}
/** Neutral position chip; GK outlined. @param {string} p */
export const posChip = (p, o = {}) => h('span', { class: ['k-pos', p === 'GK' && 'k-pos--gk', o.dim && 'k-pos--dim'], 'data-tip': POS[p] ? POS[p][1] : p }, POS[p] ? POS[p][0] : p);

// ---- crest + portrait: ported from the visual director's reference kit (studio mockups kit.js) ----
/** relative luminance of a hex colour */
export function lum(hex) { const c = String(hex).replace('#', '').match(/../g).map((x) => { const v = parseInt(x, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
/** WCAG contrast ratio of two hex colours. */
export function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/** Lighten (f>0) or darken (f<0) a hex colour. */
export function shade(hx, f) { const c = String(hx).replace('#', '').match(/../g).map((x) => parseInt(x, 16)); return `#${c.map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f).toString(16).padStart(2, '0')).join('')}`; }
/** Parse an SVG string into an element. */
function svgEl(str) { const t = document.createElement('template'); t.innerHTML = str; return /** @type {SVGElement} */ (t.content.firstElementChild); }

/** Linear mix of two hex colours. @param {string} a @param {string} b @param {number} t */
export const mixHex = (a, b, t) => { const A = a.replace('#', '').match(/../g).map((x) => parseInt(x, 16)), B = b.replace('#', '').match(/../g).map((x) => parseInt(x, 16)); return `#${A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, '0')).join('')}`; };
/** A club's deep field colour (club-1 mixed into the night ink), as the masthead and posters use it. @param {any} club */
export const clubDeep = (club) => { const c1 = club?.colors?.[0] || '#566664'; let d = mixHex(c1, '#0E1416', lum(c1) > 0.35 ? 0.62 : 0.42); for (let i = 0; i < 10 && contrast(d, '#F2F5F3') < 6; i++) d = mixHex(d, '#0E1416', 0.15); return d; };
/** Kit pattern (stripes, hoops, sash or pinstripe) in the second colour at low alpha, as a CSS background-image. @param {string} c @param {string} div */
export function kitPattern(c, div, alpha = 0.09) {
  let svg;
  if (div === 'dikey' || div === 'cizgi') svg = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='10' preserveAspectRatio='none'><rect width='60' height='10' fill='${c}' fill-opacity='${alpha}'/></svg>`;
  else if (div === 'kusak') svg = `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='44'><rect width='10' height='22' fill='${c}' fill-opacity='${alpha}'/></svg>`;
  else if (div === 'capraz' || div === 'bant') svg = `<svg xmlns='http://www.w3.org/2000/svg' width='1400' height='300' preserveAspectRatio='none'><path d='M760 0h210L760 300H550Z' fill='${c}' fill-opacity='${alpha * 1.4}'/></svg>`;
  else svg = `<svg xmlns='http://www.w3.org/2000/svg' width='22' height='10'><rect width='2' height='10' fill='${c}' fill-opacity='${alpha}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
/** Inline style object giving an element a club's deep field, ink and kit (posters, opponent bands). @param {any} club */
export function clubVars(club) {
  const deep = clubDeep(club);
  return { '--cd': deep, '--ci': contrast(deep, '#F2F5F3') >= 4.5 ? '#F2F5F3' : '#0E1416', '--ck': kitPattern(club?.colors?.[1] || '#E9F0EE', crestDiv(club)) };
}
/** The crest's division pattern as the old kit-pattern key (so the shell's kit pattern matches the badge). @param {any} club */
export function crestDiv(club) { return club ? crestDivKey(club) : 'duz'; }
/** A club's name that opens its page (falls back to plain text when the club has no id). */
export function clubName(club, o = {}) {
  if (!club) return null;
  return club.id != null ? h('a', { href: `#/kulupler/${club.id}`, class: ['k-link-strong', o.cls] }, o.text || club.name) : (o.text || club.name);
}
/**
 * Procedural club crest element (ds/crest.js: original emblem from the club's name and colours, or its
 * club.design.crest choices). Parsed once per club and size tier, cloned after that.
 * @param {any} club @param {number} [size]
 */
const CREST_EL = new Map();
/**
 * Every crest copy gets its own clip/gradient ids. Copies of one club share the same ids otherwise, and
 * url(#id) resolves to the first copy in the document: when that one sits in a hidden subtree (the side
 * rail on a phone) the clip is lost and every other copy of that crest draws as a bare square.
 */
let CREST_N = 0;
function uniqIds(el) {
  const ids = el.querySelectorAll('[id]'); if (!ids.length) return;
  const sfx = `_${(++CREST_N).toString(36)}`; const map = new Map();
  ids.forEach((n) => { map.set(n.id, n.id + sfx); n.id += sfx; });
  el.querySelectorAll('[fill^="url(#"],[stroke^="url(#"],[clip-path^="url(#"]').forEach((n) => {
    for (const a of ['fill', 'stroke', 'clip-path']) { const v = n.getAttribute(a); const k = v && v.startsWith('url(#') ? map.get(v.slice(5, -1)) : null; if (k) n.setAttribute(a, `url(#${k})`); }
  });
}
export function crest(club, size = 28) {
  if (!club) return h('span', { class: 'k-crest', style: { width: `${size}px`, height: `${size}px` } });
  const k = `${club.name}|${(club.colors || []).join(',')}|${club.abbr || ''}|${club.short || ''}|${club.founded || ''}|${club.design?.crest ? JSON.stringify(club.design.crest) : ''}|${crestTier(size)}`;
  let tpl = CREST_EL.get(k);
  if (!tpl) { tpl = svgEl(crestSvg(club, size)); if (CREST_EL.size > 3000) CREST_EL.clear(); CREST_EL.set(k, tpl); }
  const el = /** @type {SVGElement} */ (tpl.cloneNode(true));
  uniqIds(el);
  el.setAttribute('width', String(size)); el.setAttribute('height', String(size));
  if (club.id != null) el.setAttribute('data-club', String(club.id));
  return el;
}

/** Skin tones and hair colours offered in the new-career wizard (index = stored value). */
/**
 * Portrait options from a player view: the world's procedural face params (skin 0–5, hair 0–11, hairColor 0–3,
 * beard 0–2, bald) mapped onto this renderer, plus age; a manager's chosen look (ext.look) wins.
 * @param {any} pv
 */
export { SKIN, HAIRC, HAIRS, BEARDS, SHAPES, HAIR_TR, BEARD_TR, SHAPE_TR, lookOf, normLook } from './face.js';
/**
 * Procedural bust portrait (no facial likeness of anyone). Cosmetic hashing only; see face.js.
 * @param {number|string|object} seed person id, or a person (its look is read with lookOf)
 * @param {{colors?:string[]}|null} club shirt colours
 * @param {number} [size]
 * @param {{skin?:number, hairc?:number, hair?:string|number, style?:number, beard?:string|boolean, beardc?:number, shape?:string, brow?:number, glasses?:number, age?:number, cls?:string, crop?:string}} [o]
 */
const ART_FACES = false;
export function face(seed, club, size = 40, o = {}) {
  if (seed && typeof seed === 'object') {
    // everyone gets the drawn face (the user preferred it to the painted portraits); ART_FACES brings the painted set back
    const pv = seed; const pf = ART_FACES ? portraitOf(pv) : null;
    const el = pf ? h('img', { class: ['k-face', 'k-face--art', pf.endsWith('|m') && 'is-flip', o.cls], src: `assets/yuz/${pf.split('|')[0]}.webp`, width: size, height: size, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' })
      : face(pv.id, club === undefined ? pv.club : club, size, { ...lookOfF(pv), ...o });
    // a player's face opens the profile (see installProfileLinks); staff faces are drawn from an id and stay inert
    if (Array.isArray(pv.pos) && pv.id != null && el?.setAttribute) el.setAttribute('data-pid', String(pv.id));
    return el;
  }
  return svgEl(faceSvg(seed, club, size, o));
}

/**
 * The same drawn portrait as face(), as a decorative <img> (alt="") for long, often rebuilt lists (live match board,
 * match report). The SVG string is built once per person and look and kept as a data URL: later copies are plain <img>
 * nodes the browser already has decoded (no SVG parse, no id clashes between copies). The backdrop is left to CSS
 * (.k-face--img background) so it follows the theme. Returns null without a person.
 * @param {any} pv player view (id, face params or ext.look, club) @param {number} [size] @param {{cls?:string}} [o]
 */
const FACE_URL = new Map();
export function faceImg(pv, size = 28, o = {}) {
  if (!pv || pv.id == null) return null;
  const club = pv.club; const look = lookOfF(pv);
  const k = `${pv.id}|${(club?.colors || []).slice(0, 2).join(',')}|${JSON.stringify(look)}`;
  let url = FACE_URL.get(k);
  if (!url) {
    const svg = faceSvg(pv.id, club, 64, look).replace('fill="var(--s3, #1E2A2E)"', 'fill="none"').replace(/ class="[^"]*"/, '').replace(' aria-hidden="true"', ' xmlns="http://www.w3.org/2000/svg"');
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    if (FACE_URL.size > 4000) FACE_URL.clear();
    FACE_URL.set(k, url);
  }
  return h('img', { class: ['k-face', 'k-face--img', o.cls], src: url, width: size, height: size, alt: '', decoding: 'async', draggable: 'false' });
}
/** Faces built so far (tests and the perf probe). */
export const faceImgCount = () => FACE_URL.size;

/** Empty state: what is missing and what to do. */
export function empty(iconName, title, text, action) {
  // One serif sentence plus one action; no icon box (iconName kept for the call signature).
  void iconName;
  const t = String(title || '').replace(/[.!?]$/, '');
  return h('div', { class: 'k-empty' }, h('p', { class: 'k-empty__t' }, h('b', null, `${t}.`), text ? ` ${text}` : null), action || null);
}
/** Loading skeleton rows. */
export const skeleton = (n = 4) => h('div', { class: 'k-skel', 'aria-busy': 'true', 'aria-label': 'Yükleniyor' }, Array.from({ length: n }, () => h('i')));

/** Keyboard hint. */
export const kbd = (k) => h('kbd', { class: 'k-kbd' }, k);

/** Field wrapper. */
export function field(label, control, hint) {
  return h('label', { class: 'k-field' }, h('span', { class: 'k-field__l' }, label), control, hint && h('span', { class: 'k-field__h' }, hint));
}
/** Choice control (design-system picker; replaces the native select). Same call shape; onChange gets a string. */
export function select(opts, value, onChange, o = {}) { return picker(opts, value, onChange, o); }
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
  return h('span', { class: 'k-form', 'aria-label': `Son maçlar: ${arr.map(formLetter).join(' ')}` }, arr.map((r) => h('i', { class: `k-form--${r}` }, formLetter(r))));
}
/** Result letter shown to the player: G/B/M in Turkish, W/D/L in English (the class keeps the Turkish letter). */
export const formLetter = (r) => (globalThis.MJ_LANG === 'en' ? { G: 'W', B: 'D', M: 'L' }[r] || r : r);
/** Turkish relative date line. */
export const when = (iso, now) => `${fmt.day3(iso)} ${fmt.dm(iso)}${now ? `, ${fmt.rel(now, iso)}` : ''}`;

/** Utility: a definition list of label/value pairs. */
export function facts(pairs) { return h('dl', { class: 'k-facts' }, pairs.filter(Boolean).map(([l, v]) => h('div', null, h('dt', null, l), h('dd', null, v)))); }

export { h, s, append, mount, icon };

/**
 * One click on a player's face anywhere opens the profile; inside a control (tactics discs, bench chips, pickers) a
 * single click keeps the control's own job and a double click opens the profile.
 */
export function installProfileLinks(goTo) {
  if (globalThis.__mjProfileLinks) return; globalThis.__mjProfileLinks = true;
  const live = () => /^#\/mac\/[^/]+\/(izle|canli)/.test(location.hash); // never leave a live match
  const pidOf = (e) => e.target?.closest?.('[data-pid]')?.getAttribute('data-pid');
  const inControl = (e) => !!e.target.closest('button, a, input, select, textarea, label, [role=button], [draggable=true], [data-nolink]');
  document.addEventListener('click', (e) => { const pid = pidOf(e); if (!pid || inControl(e) || e.defaultPrevented || live()) return; e.preventDefault(); goTo(`#/oyuncu/${pid}`); });
  document.addEventListener('dblclick', (e) => { const el = e.target?.closest?.('[data-pid]') || e.target?.closest?.('.tc-disc')?.querySelector('[data-pid]'); const pid = el?.getAttribute('data-pid'); if (!pid || live()) return; e.preventDefault(); goTo(`#/oyuncu/${pid}`); });
}

// Design-system components. Every class is namespaced (k-*) to avoid the old collisions (.v2, .ph, .nm).
import { h, s, append, mount } from './dom.js';
import { icon } from './icons.js';
import { faceSvg, lookOf as lookOfF, portraitOf } from './face.js';
import { picker } from './picker.js';
import { flag } from './flags.js';
export { picker, flag };
import { POS, fmt, ATTR, ATTR3 } from './football.js';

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
export function pageHead({ title, sub, kpis, actions, eyebrow }) {
  return h('header', { class: 'k-ph' },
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
function hash(x) { let v = 2166136261; for (const c of String(x)) { v ^= c.charCodeAt(0); v = Math.imul(v, 16777619); } return v >>> 0; }
function rng(seed) { let a = hash(seed); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
/** relative luminance of a hex colour */
export function lum(hex) { const c = String(hex).replace('#', '').match(/../g).map((x) => { const v = parseInt(x, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
/** WCAG contrast ratio of two hex colours. */
export function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/** Lighten (f>0) or darken (f<0) a hex colour. */
export function shade(hx, f) { const c = String(hx).replace('#', '').match(/../g).map((x) => parseInt(x, 16)); return `#${c.map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f).toString(16).padStart(2, '0')).join('')}`; }
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Parse an SVG string into an element. */
function svgEl(str) { const t = document.createElement('template'); t.innerHTML = str; return /** @type {SVGElement} */ (t.content.firstElementChild); }

const SIL = {
  kalkan: 'M6 4h88v42c0 26-20 42-44 52C26 88 6 72 6 46Z', fransiz: 'M6 4h88v54c0 18-14 30-44 40C20 88 6 76 6 58Z', yuvarlak: 'M50 2a48 48 0 1 0 .01 0Z',
  rozet: 'M50 2 92 16v36c0 24-18 38-42 48C26 90 8 76 8 52V16Z', kesik: 'M22 4h56l16 16v52L50 98 6 72V20Z', oval: 'M50 2c26 0 44 20 44 48S76 98 50 98 6 78 6 50 24 2 50 2Z',
};
/** Procedural club crest: 6 silhouettes x 9 divisions x 6 charges, deterministic from the club name. Original shapes only. */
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
/** The crest's division pattern (same draw as crest(), so the kit pattern matches the badge). @param {any} club */
export function crestDiv(club) {
  if (!club) return 'duz';
  const r = rng(`${club.name || '?'}crest`);
  if (!club.sil) pick(r, Object.keys(SIL));
  return club.div || pick(r, ['duz', 'dikey', 'capraz', 'cizgi', 'kusak', 'sevron', 'dortlu', 'bant', 'cerceve']);
}
/** A club's name that opens its page (falls back to plain text when the club has no id). */
export function clubName(club, o = {}) {
  if (!club) return null;
  return club.id != null ? h('a', { href: `#/kulupler/${club.id}`, class: ['k-link-strong', o.cls] }, o.text || club.name) : (o.text || club.name);
}
export function crest(club, size = 28) {
  if (!club) return h('span', { class: 'k-crest', style: { width: `${size}px`, height: `${size}px` } });
  const name = club.name || '?';
  const r = rng(`${name}crest`);
  const sil = club.sil || pick(r, Object.keys(SIL));
  const div = club.div || pick(r, ['duz', 'dikey', 'capraz', 'cizgi', 'kusak', 'sevron', 'dortlu', 'bant', 'cerceve']);
  const [c1, c2] = club.colors || ['#566664', '#E9F0EE'];
  const c3 = club.colors?.[2] || (lum(c1) > 0.4 ? '#0E1416' : '#F2F5F3');
  const id = `c${hash(name) % 1e6}`;
  const R = (x, y, w, hh, fl) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${fl}"/>`;
  const base = R(0, 0, 100, 100, c1);
  const F = {
    duz: base, dikey: base + R(50, 0, 50, 100, c2), capraz: `${base}<path d="M0 0H100L0 100Z" fill="${c2}"/>`,
    cizgi: base + [14, 42, 70].map((x) => R(x, 0, 14, 100, c2)).join(''), kusak: base + [22, 50, 78].map((y) => R(0, y, 100, 12, c2)).join(''),
    sevron: `${base}<path d="M0 40 50 70 100 40V58L50 88 0 58Z" fill="${c2}"/>`, dortlu: base + R(50, 0, 50, 50, c2) + R(0, 50, 50, 50, c2),
    bant: `${base}<path d="M-10 18 18 -10 110 82 82 110Z" fill="${c2}"/>`, cerceve: `${R(0, 0, 100, 100, c2)}<path d="${SIL[sil]}" fill="${c1}" transform="translate(50 50) scale(.78) translate(-50 -50)"/>`,
  }[div];
  const ch = club.charge || pick(r, ['emblem', 'emblem', 'emblem', 'emblemyil', 'mono', 'top']);
  const em = `assets/arma/e${String(club.emblem ?? Math.floor(r() * 16)).padStart(2, '0')}.png`;
  // painted heraldic charge (lion, eagle, tower ...) shown through a mask in the crest's third colour
  const emb = (x, y, w) => `<mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><image href="${em}" x="${x}" y="${y}" width="${w}" height="${w}"/></mask><rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${w + 4}" fill="${c3}" mask="url(#${id}m)"/>`;
  const ab = esc((club.abbr || name.split(/\s+/).map((w) => w[0]).join('')).slice(0, 3).toLocaleUpperCase('tr'));
  const plate = contrast(c1, '#ffffff') > contrast(c1, '#0E1416') ? '#ffffff' : '#0E1416';
  const fs = ab.length > 2 ? 24 : 30;
  // fit: keep the monogram 2 px inside the 46 px roundel (textLength squeezes wide three-letter marks)
  const T = (x, y, sz, fill, w = 850, fit = 0) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="Sofia Sans Extra Condensed,Sofia Sans Condensed,sans-serif" font-weight="${Math.max(w, 800) === w ? 900 : w}" font-size="${sz}" fill="${fill}"${fit ? ` textLength="${fit}" lengthAdjust="spacingAndGlyphs"` : ''}>`;
  const mono = (y = 58, bg = true) => (bg ? `<circle cx="50" cy="${y - 9}" r="23" fill="${c3}" stroke="${c1}" stroke-width="3"/>` : '') + `${T(50, y, fs, bg ? (contrast(c3, c1) > 2.4 ? c1 : plate) : plate, 850, ab.length > 2 ? (bg ? 40 : 52) : ab.length === 2 ? 36 : 0)}${ab}</text>`;
  let c = '';
  if (ch === 'mono') c = mono();
  else if (ch === 'yil') c = `${mono(52)}${R(20, 70, 60, 12, c3)}${T(50, 79.5, 9.5, c1, 700)}${club.founded || 1923}</text>`;
  else if (ch === 'emblem') c = `${emb(23, 16, 54)}${T(50, 88, 11, c3, 800)}${ab}</text>`;
  else if (ch === 'emblemyil') {
    c = `${emb(27, 14, 46)}${R(20, 68, 60, 13, c3)}${T(50, 78.5, 10, c1, 700)}${club.founded || 1923}</text>`;
  } else if (ch === 'top') c = `${R(6, 4, 88, 22, c3)}${T(50, 20.5, 15, c1)}${ab}</text><circle cx="50" cy="58" r="13" fill="none" stroke="${c3}" stroke-width="4"/>`;
  else c = mono(60, false);
  return svgEl(`<svg class="k-crest" viewBox="-4 -4 108 108" width="${size}" height="${size}" role="img" aria-label="${esc(name)} arması"${club.id != null ? ` data-club="${club.id}"` : ''}><defs><clipPath id="${id}"><path d="${SIL[sil]}"/></clipPath></defs>
<path d="${SIL[sil]}" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="8"/><g clip-path="url(#${id})">${F}${c}</g><path d="${SIL[sil]}" fill="none" stroke="${c3}" stroke-opacity=".9" stroke-width="3"/></svg>`);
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
  return h('span', { class: 'k-form', 'aria-label': `Son maçlar: ${arr.join(' ')}` }, arr.map((r) => h('i', { class: `k-form--${r}` }, r)));
}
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

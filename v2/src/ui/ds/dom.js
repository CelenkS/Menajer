// Tiny DOM toolkit for the UI. No framework: screens build nodes with h() and re-render on bus events.

/** @typedef {Node|string|number|null|undefined|false|Child[]} Child */

/**
 * Create an element. Attributes: class, style (string|object), on<Event> handlers, data-*, aria-*, any DOM property.
 * @param {string} tag
 * @param {Record<string, any>|null} [attrs]
 * @param {...Child} kids
 * @returns {HTMLElement}
 */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) setAttrs(el, attrs);
  append(el, kids);
  return el;
}

/** @param {Element} el @param {Record<string, any>} attrs */
function setAttrs(el, attrs) {
  for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
    else if (k === 'style') {
      if (typeof v === 'string') el.setAttribute('style', v);
      else for (const s in v) { if (v[s] != null) /** @type {HTMLElement} */ (el).style.setProperty(s.startsWith('--') ? s : s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), String(v[s])); } // camelCase keys (gridRow) → kebab; setProperty ignores camelCase
    } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && !k.includes('-') && typeof v !== 'string') /** @type {any} */ (el)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
}

/** @param {Node} el @param {Child[]} kids */
export function append(el, kids) {
  for (const c of kids) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (typeof c === 'object' && !(c instanceof Node)) console.warn('UI: düğüm olmayan çocuk atlandı', c); // never crash a screen on unexpected data
    else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SVGNS = 'http://www.w3.org/2000/svg';
/** SVG element helper. @param {string} tag @param {Record<string, any>} [attrs] @param {...Child} kids */
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
    else if (k === 'style' && typeof v === 'object') { for (const n in v) if (v[n] != null) /** @type {SVGElement} */ (el).style.setProperty(n, String(v[n])); }
    else el.setAttribute(k, String(v));
  }
  append(el, kids);
  return el;
}

/** Replace all children. @param {Element} el @param {...Child} kids */
export function mount(el, ...kids) { el.replaceChildren(); append(el, kids); return el; }

/** Debounce. @template {(...a:any[])=>void} F @param {F} fn @param {number} ms @returns {F} */
export function debounce(fn, ms) {
  let t = 0;
  return /** @type {any} */ ((...a) => { clearTimeout(t); t = /** @type {any} */ (setTimeout(() => fn(...a), ms)); });
}

/** Stable small hash (cosmetics only). @param {string|number} x */
export function hashStr(x) { let h1 = 2166136261; const str = String(x); for (let i = 0; i < str.length; i++) { h1 ^= str.charCodeAt(i); h1 = Math.imul(h1, 16777619); } return h1 >>> 0; }

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';

/** @param {string} id */
export const byId = (id) => document.getElementById(id);

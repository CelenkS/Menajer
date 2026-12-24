// Menajer 26 — thin adapter over src/text/script-tr.js for career code (T4).
// script-tr.js is an IIFE that sets globalThis.Script; importing it for side effects works in node and the browser.
import { eur } from './util.js';
import '../text/script-tr.js';
import { ageOf } from './util.js';

/** @returns {any} the Script library */
export const S = () => globalThis.Script;

/** Map a world Player onto the shape Script expects for trait flags (ps.prof/tmp/prs/amb/loy, a.ldr). */
export function scriptPlayer(W, p) {
  if (!p) return undefined;
  const h = p.hid || {};
  return {
    id: p.id, name: p.name, sn: p.short || p.name, age: ageOf(W, p), morale: p.morale ?? 60,
    ps: { prof: h.prof ?? 10, tmp: h.temp ?? 10, prs: h.pres ?? 10, amb: h.amb ?? 10, loy: h.loy ?? 10 },
    a: { ldr: (p.at && p.at.ldr) || 10 },
  };
}

/** Seed Script's internal rng from the simulation rng so text is deterministic per save. */
export function seedText(rng) {
  const s = S();
  if (s && rng) s.setRng(rng);
}

/** Safe Script.news → {title, body, tx}; falls back to a plain title if the template set is missing.
 * tx keeps the template path, the chosen lines and their values, so the text can be drawn again in the other language. */
export function newsText(path, ctx, fallbackTitle = '') {
  try {
    const r = S().news(path, ctx);
    if (r && (r.title || r.body)) { const o = { title: r.title || fallbackTitle, body: r.body || '' }; const tx = scriptTx(path, ctx, r); if (tx) o.tx = tx; return o; }
  } catch (e) { /* fall through */ }
  return { title: fallbackTitle, body: '' };
}

// ---------------------------------------------------------------- stored text in the current language
// News and mail are stored as finished text. Items with tx {p, h, b, v, l} (Script news) or {f, a, l} (a renderer
// registered below) are drawn again when the career is opened in the other language (relangAll, at load).
const VAR_RX = /\{[\^!]?([A-Za-z_çğıöşüÇĞİÖŞÜ]\w*)/g;
const NAMES = new Map();
const getPath = (o, path) => { for (const k of path.split('.')) { if (o == null) return null; o = o[k]; } return o; };
/** tx for a Script news result r ({hi, bi}): only the values the templates at this path can use. */
export function scriptTx(path, ctx, r) {
  const s = S(); if (!s || !r || r.hi == null || r.hi < 0) return null;
  return lineTx(path, s.ctx(ctx) || {}, r.hi, r.bi ?? -1);
}
/** tx for a line chosen from a Script list (h: its index) filled from the context c (already normalised). */
export function lineTx(path, c, h, b = -1) {
  const s = S(); if (!s || h == null || h < 0 || !c) return null;
  let names = NAMES.get(path);
  if (!names) { names = new Set(); JSON.stringify(getPath(s.data, path) || '').replace(VAR_RX, (m, n) => { names.add(n); return m; }); NAMES.set(path, names); }
  const v = {};
  for (const n of names) { const x = c[n] !== undefined ? c[n] : c.vars && c.vars[n]; if (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean') v[n] = x; }
  return { p: path, h, b, v, l: s.lang === 'en' ? 'en' : 'tr' };
}
// values were formatted when written: money (€1,9M / €1.9M, € bin / K) and name lists (ve / and) follow the language
/** Whole values with a fixed counterpart ([Turkish, English]; e.g. board targets, registered by board.js). */
export const VALS = [];
function langVals(v, lang) {
  const o = {};
  for (const k in v) {
    let x = v[k];
    const pair = typeof x === 'string' && VALS.find((p) => p[lang === 'en' ? 0 : 1] === x); if (pair) { o[k] = pair[lang === 'en' ? 1 : 0]; continue; }
    if (typeof x === 'string') x = lang === 'en' ? x.replace(/€(\d+),(\d)M/g, '€$1.$2M').replace(/€(\d+) bin/g, '€$1K').replace(/ ve (?=\S)/g, ' and ')
      : x.replace(/€(\d+)\.(\d)M/g, '€$1,$2M').replace(/€(\d+)K\b/g, '€$1 bin').replace(/ and (?=\S)/g, ' ve ');
    o[k] = x;
  }
  return o;
}
const RENDER = {};
/** Register a renderer for stored text: fn(args) → {title?, subject?, body?} in the current language. */
export function regText(name, fn) { RENDER[name] = fn; }
/** tx for a registered renderer. */
export const textTx = (f, a) => ({ f, a, l: isEn() ? 'en' : 'tr' });
const seeded = (str) => { let a = 0; for (const ch of String(str)) a = (a * 31 + ch.charCodeAt(0)) | 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
/** Draw one stored item again if it was written in the other language. @returns {boolean} changed */
export function relang(it) {
  const t = it && it.tx; const lang = isEn() ? 'en' : 'tr'; if (!t || t.l === lang) return false;
  try {
    if (t.p) {
      const s = S(); if (!s || (s.lang === 'en' ? 'en' : 'tr') !== lang) return false;
      const r = s.newsAt(t.p, langVals(t.v || {}, lang), t.h, t.b, seeded(it.id || t.p)); if (!r) return false;
      if (it.title === undefined && typeof it.text === 'string') { // a supporter post: the line in text, the account's display name from the same pattern
        it.text = r.title;
        if (t.nm && s.data.fanNames) { const d = s.data.fanNames.display[t.nm[0]]; if (typeof d === 'string') it.name = it.user = s.fill(d, t.nm[1] || {}, seeded(it.id)); }
      } else it.title = r.title;
      if (t.b >= 0) it.body = r.body;
    } else if (t.d) { // written in both languages (inBoth)
      const r = t.d[lang]; if (!r) return false;
      for (const k of ['from', 'title', 'subject', 'body']) if (r[k] != null) it[k] = r[k];
    } else if (t.f && RENDER[t.f]) {
      const r = RENDER[t.f](t.a || {}); if (!r) return false;
      for (const k of ['title', 'subject', 'body']) if (r[k] != null) it[k] = r[k];
    } else return false;
    t.l = lang; return true;
  } catch (e) { return false; }
}
/** At load: news and mail written in the other language are drawn again. @returns {number} items changed */
export function relangAll(W) {
  let n = 0;
  for (const x of W.news || []) if (x.tx && relang(x)) n++;
  for (const x of W.inbox || []) if (x.tx && relang(x)) n++;
  for (const x of (W.career && W.career.fanFeed && W.career.fanFeed.posts) || []) if (x.tx && relang(x)) n++;
  return n;
}
/** Run fn with the career text language set to lang ('tr' | 'en'): L(), money and dates, Script's suffixes. */
export function inLang(lang, fn) {
  const g = globalThis; const was = g.MJ_LANG; const s = S(); const sEn = s ? s.lang === 'en' : false;
  g.MJ_LANG = lang === 'en' ? 'en' : 'tr'; if (s && s.setEnglish) s.setEnglish(lang === 'en');
  try { return fn(); } finally { if (was === undefined) delete g.MJ_LANG; else g.MJ_LANG = was; if (s && s.setEnglish) s.setEnglish(sEn); }
}
const TX_KEYS = ['from', 'title', 'subject', 'body'];
/** tx keeping the same text in both languages: a in the current one, b in the other. */
export function bothTx(a, b) {
  if (!a || !b) return null;
  const cur = isEn() ? 'en' : 'tr', oth = cur === 'en' ? 'tr' : 'en'; const d = { [cur]: {}, [oth]: {} };
  for (const k of TX_KEYS) { if (typeof a[k] === 'string') d[cur][k] = a[k]; if (typeof b[k] === 'string') d[oth][k] = b[k]; }
  return { d, l: cur };
}
/** Text written with L(): build() → {from?, subject?, title?, body?} is drawn in both languages and returned with tx,
 * so a career opened in the other language reads it in that language (build must have no side effects). */
export function inBoth(build) {
  const a = build(); if (!a) return a;
  let b = null; try { b = inLang(isEn() ? 'tr' : 'en', build); } catch (e) { b = null; }
  const tx = bothTx(a, b); return tx ? Object.assign({}, a, { tx }) : a;
}
export function negoText(cat, ctx, fallback = '') {
  try { const r = S().nego(cat, ctx); if (r) return typeof r === 'string' ? r : r.t || r.text || fallback; } catch (e) { /* ignore */ }
  return fallback;
}
/** Money in career text: the game's short form (€12,5M), shared with the UI. */
export const para = (v) => eur(v);
export const ek = (w, s) => S().ek(w, s);

/** Career text language, read when the text is written (saves keep the language they were written in). */
export const isEn = () => globalThis.MJ_LANG === 'en';
/** Pick the Turkish or English form. */
export const L = (tr, en) => (isEn() ? en : tr);
/** Fill {name} placeholders: fill('{a} → {b}', {a, b}). Unknown names stay empty. */
export const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (_, k) => (v[k] != null ? String(v[k]) : ''));
/** A Turkish data name (league, competition) in the interface language when the UI's dictionary is loaded. */
export const dataName = (s) => (isEn() && typeof globalThis.MJ_TX === 'function' && s ? globalThis.MJ_TX(s) : s);

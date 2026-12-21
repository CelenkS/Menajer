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

/** Safe Script.news → {title, body}; falls back to a plain title if the template set is missing. */
export function newsText(path, ctx, fallbackTitle = '') {
  try {
    const r = S().news(path, ctx);
    if (r && (r.title || r.body)) return { title: r.title || fallbackTitle, body: r.body || '' };
  } catch (e) { /* fall through */ }
  return { title: fallbackTitle, body: '' };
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

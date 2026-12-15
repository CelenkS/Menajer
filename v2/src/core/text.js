/**
 * Text layer (T1): ES-module access to the Turkish script library `src/text/script-tr.js`.
 *
 * script-tr.js is a classic script (IIFE that sets `globalThis.Script`). Importing it as a module runs the IIFE
 * once in strict mode; its API stays exactly the same (see studio/script-notes.md). Works in the browser and in node.
 *
 *   import { Script, ek, para, fill, bindRng } from '../core/text.js';
 *   ek('Galatasaray', 'ı')  → "Galatasaray'ı"
 *   para(12500000)          → "12,5 milyon €"
 *
 * Determinism: call `bindRng(rng)` with a core/rng.js Rng (game.js binds the 'text' stream) so picks are reproducible.
 * @module core/text
 */
import '../text/script-tr.js';

/** @type {any} */
export const Script = /** @type {any} */ (globalThis).Script;
if (!Script) throw new Error('script-tr.js did not register globalThis.Script');

/** Turkish suffix helper: ek(word, suffix) */
export const ek = (...a) => Script.ek(...a);
/** Money formatting */
export const para = (...a) => Script.para(...a);
/** Template fill: fill('{kulup:ı} yendik', {kulup:'Fenerbahçe'}) */
export const fill = (...a) => Script.fill(...a);
/** First letter upper-case (Turkish rules) */
export const cap = s => Script.cap(s);

/** Route Script's random picks through a seeded Rng (core/rng.js). */
export function bindRng(rng) { Script.setRng(() => rng.next()); }

/** Compact number words: 1250000 → "1,25 milyon" without currency. */
export function compactNum(v) {
  const a = Math.abs(v);
  const f = (x, d) => x.toLocaleString('tr-TR', { maximumFractionDigits: d });
  if (a >= 1e9) return f(v / 1e9, 2) + ' milyar';
  if (a >= 1e6) return f(v / 1e6, a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2) + ' milyon';
  if (a >= 1e3) return f(v / 1e3, 0) + ' bin';
  return f(v, 0);
}

// Menajer 26 — career narrative language. Script data is written in Turkish (script-tr.js plus the career extras
// registered by career/lines-tr.js). When English is chosen, the English lines from script-en.js (keyed by the
// path of each string inside Script.data) replace the Turkish ones before any text is drawn, and Script stops
// adding Turkish suffixes. Strings with no English line keep their Turkish text.
import './script-tr.js';
import '../career/lines-tr.js';
import { isEn } from '../i18n/i18n.js';

/** Put the English lines into Script.data. @param {Record<string,string>} en path → English */
export function applyEnglish(en) {
  const S = globalThis.Script; if (!S) return 0; let n = 0;
  for (const [path, v] of Object.entries(en)) {
    const ks = path.split('.'); let o = S.data;
    for (let i = 0; i < ks.length - 1 && o != null; i++) o = o[ks[i]];
    const last = ks[ks.length - 1];
    if (o != null && typeof o[last] === 'string' && typeof v === 'string' && v) { o[last] = v; n++; }
  }
  S.setEnglish(true);
  return n;
}

if (isEn()) {
  try { const m = await import('./script-en.js'); applyEnglish(m.EN); } catch (e) { console.warn('script-en', e); }
}

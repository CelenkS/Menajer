// Turns player and club names inside free text (mails, news) into links to their pages.
import { h } from './dom.js';
import { sel } from '../port.js';
import { tx } from '../../i18n/i18n.js';

let IDX = null, KEY = null;
/** name → {k:'p'|'c', id}; names shared by two players are left out (no guessing). */
function index() {
  const W = sel.world?.(); if (!W) return null;
  const key = W.meta?.seed ?? W.season; const n = Object.keys(W.players || {}).length;
  if (IDX && KEY === `${key}:${n}`) return IDX;
  const m = new Map(); const dup = new Set();
  for (const id in W.players || {}) { const p = W.players[id]; if (!p?.name) continue; if (m.has(p.name)) dup.add(p.name); else m.set(p.name, { k: 'p', id: +id }); }
  for (const nm of dup) m.delete(nm);
  for (const id in W.clubs || {}) { const c = W.clubs[id]; if (c?.name) m.set(c.name, { k: 'c', id: +id }); }
  IDX = m; KEY = `${key}:${n}`; return m;
}
const CAP = /^[\p{Lu}]/u;
/**
 * Text with names linked. `prefer` maps names to entities first (ids from the item's refs), for duplicate names.
 * @param {string} text @param {{players?:number[], clubs?:number[]}} [prefer]
 */
export function linkify(text, prefer = {}) {
  // English: translate the whole sentence first (fragments around links would not match the dictionary)
  const s = tx(String(text ?? '')); const idx = index(); if (!idx || !s) return s;
  const W = sel.world();
  const own = new Map();
  for (const id of prefer.players || []) { const p = W.players?.[id]; if (p?.name) own.set(p.name, { k: 'p', id }); }
  for (const id of prefer.clubs || []) { const c = W.clubs?.[id]; if (c?.name) own.set(c.name, { k: 'c', id }); }
  const look = (nm) => own.get(nm) || idx.get(nm);
  const words = [...s.matchAll(/[\p{L}\p{M}][\p{L}\p{M}.'’-]*/gu)];
  const out = []; let at = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]; if (!CAP.test(w[0])) continue;
    let hit = null, end = i, base = '';
    for (let len = Math.min(5, words.length - i); len >= 1 && !hit; len--) {
      const last = words[i + len - 1]; const gapOk = words.slice(i, i + len - 1).every((x, j) => /^\s+$/.test(s.slice(x.index + x[0].length, words[i + j + 1].index)));
      if (!gapOk) continue;
      // the word pattern keeps dots and hyphens (initials, double names): a name that ends a sentence or a list
      // ("… ve Max Riley.") arrives as "Riley.", so the bare form is tried as well
      const lastBase = last[0].split(/['’]/)[0];
      for (const lb of new Set([lastBase, lastBase.replace(/[.\-]+$/, '')])) {
        const nm = s.slice(w.index, last.index) + lb;
        const e = lb && look(nm); if (e) { hit = e; end = i + len - 1; base = nm; break; }
      }
    }
    if (!hit) continue;
    out.push(s.slice(at, w.index));
    out.push(h('a', { href: hit.k === 'p' ? `#/oyuncu/${hit.id}` : `#/kulupler/${hit.id}`, class: 'k-txtlink' }, base));
    at = w.index + base.length; i = end;
  }
  if (!out.length) return s;
  out.push(s.slice(at));
  return out;
}

// Menajer 26 — interface language. Turkish is the source language: every screen is written in Turkish and,
// when English is chosen, rendered text is translated on the way to the screen from a dictionary keyed by the
// Turkish source string (exact strings, then templates with {0} {1} placeholders, then known fragments).
// Career narrative (news, press conferences, dressing room, fans, negotiations) comes from src/text/script-en.js.

const KEY = 'menajer2_settings';
/** @returns {'tr'|'en'} */
export function savedLang() {
  try { const s = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}'); if (s.lang === 'en' || s.lang === 'tr') return s.lang; } catch { /* private mode */ }
  if (!globalThis.document || !globalThis.localStorage) return 'tr'; // node (engine, tests): Turkish source text
  const nav = globalThis.navigator?.language || 'tr';
  return /^tr\b/i.test(nav) ? 'tr' : 'en';
}
export let LANG = savedLang();
globalThis.MJ_LANG = LANG;
export const isEn = () => LANG === 'en';
/**
 * A sentence built from parts, in the interface language: both forms are written out with named slots, so English
 * never depends on matching the Turkish result afterwards. tl('{n}. gün', 'Day {n}', { n: 3 }).
 * Values are inserted as given (format dates and money with fmt, which already follows the language).
 */
export function tl(tr, en, v = {}) {
  // English: a value is often Turkish data (an attribute, role, competition or round name); it goes through the dictionary so the sentence is not half Turkish
  // Turkish: "{p:ın}" puts the case suffix after the value by its sound (Price'ın, Rory'nin, Emre'nin, 1 Nisan'da, %40'ı)
  const out = String(LANG === 'en' ? en : tr).replace(/\{(\w+)(?::('?[a-zçğıöşü]+))?\}/g, (_, k, suf) => (v[k] != null ? (LANG === 'en' ? tx(String(v[k])) : suf ? ek(v[k], suf) : String(v[k])) : ''));
  return LANG === 'en' && /\{\w+\} \w+s\b/.test(en) ? one(out) : out; // "{n} decisions waiting" with n = 1
}

/**
 * Turkish case or possessive suffix after a name or number, by how it is said (one helper for the whole UI):
 * ek('Rory Price', 'ın') → "Rory Price'ın", ek('Emre', 'ın') → "Emre'nin", ek(3, 'a') → "3'e", ek('%40', 'sı') → "%40'ı".
 * Uses the suffix engine of src/text/script-tr.js; in English the value comes back as it is.
 */
export function ek(w, suf) {
  const S = globalThis.Script; const s = String(w ?? '');
  if (LANG === 'en' || !s) return s;
  return S && S.ek ? S.ek(s, suf) : `${s}'${String(suf).replace(/^'/, '')}`;
}

/** Capitals for display (club codes, initials): Turkish rules in Turkish; in English a dotted İ (club codes made with Turkish rules at world creation) is a plain I. */
export const up = (s) => (LANG === 'en' ? String(s).toLocaleUpperCase('en').replace(/İ/g, 'I') : String(s).toLocaleUpperCase('tr'));

let EXACT = new Map(); let TPL = []; let LOWER = new Map(); let RULES = [];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Build lookups from a {turkish: english} dictionary. */
export function setDictionary(dict) { MEMO?.clear?.();
  EXACT = new Map(); LOWER = new Map(); TPL = [];
  for (let [tr, en] of Object.entries(dict || {})) {
    if (!en || en === tr) continue;
    if (/\{\d+\}/.test(tr)) {
      if (tr.trim() !== tr) { tr = tr.trim(); en = en.trim(); } // matched against the text without its surrounding white space
      const lits = tr.split(/\{\d+\}/); const order = [...tr.matchAll(/\{(\d+)\}/g)].map((m) => +m[1]);
      const SUF = /^'[a-zçğıöşü]+(?=$|[\s.,;:!?)])/; // a suffix written after a slot is not fixed text (see lit below)
      const lead = lits.map((l, i) => (i ? l.replace(SUF, '') : l)).reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), '');
      if (lead.length < 2) continue; // too loose to match safely
      // a slot written as a Turkish ordinal ("{0}. tur", "{0}. hafta", "{0}./20") is a number: "İngiltere Kupası 2. tur" must not become "Round İngiltere Kupası 2"
      // a suffix written after a slot ("{0}'in pasında") matches the one the value really took ("Price'ın", "Emre'nin") or none
      const lit = (l, i) => { const m = i ? SUF.exec(l) : null; return m ? "(?:'[a-zçğıöşü]+)?" + esc(l.slice(m[0].length)) : esc(l); };
      const re = new RegExp('^' + lits.map((l, i) => (i ? (/^\.(\s+[a-zçğıöşü]|\/)/.test(l) ? '(\\d+)' : '(.+?)') : '') + lit(l, i)).join('') + '$', 's');
      // "{0} maç" must not swallow a whole list ("Avrupa Kupası, Lig aşaması 1. maç"): a lone leading slot takes no ", "
      const head = order.length === 1 && lits[0] === '';
      // "{0} ve {1}": almost no fixed text; it must not swallow structured text ("Turnuva ve ödüller: 1", "a ve b, c") that the pieces pass handles
      const loose = lits.join('').trim().length <= 3;
      TPL.push({ re, en, order, lead, len: tr.length, head, loose });
    } else {
      EXACT.set(tr, en); const t = tr.trim(); if (t !== tr && !EXACT.has(t)) EXACT.set(t, en.trim());
      LOWER.set(t.toLocaleLowerCase('tr'), en.trim());
    }
  }
  TPL.sort((a, b) => b.len - a.len);
}

/** Translate one piece of rendered text (keeps surrounding white space). Unknown text comes back unchanged. */
const MEMO = new Map();
export function tx(s) {
  if (LANG !== 'en' || !s) return s;
  const c = MEMO.get(s); if (c !== undefined) return c;
  const out = tx0(s); if (MEMO.size > 20000) MEMO.clear(); MEMO.set(s, out); return out;
}
function tx0(s) {
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(s)) return /%\d|\d,\d/.test(s) ? numbers(s) : s;
  const hit = EXACT.get(s); if (hit != null) return hit;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s); const core = m[2];
  let v = EXACT.get(core);
  if (v == null) v = tpl(core);
  if (v == null && /[.:!?…]$/.test(core)) { const base = core.slice(0, -1), e = EXACT.get(base) ?? tpl(base); if (e != null) v = e + core.slice(-1); }
  if (v == null) { const lo = LOWER.get(core.toLocaleLowerCase('tr')); if (lo != null) v = core[0] === core[0].toLocaleUpperCase('tr') ? lo[0].toUpperCase() + lo.slice(1) : /^.[a-z]/.test(lo) ? lo[0].toLowerCase() + lo.slice(1) : lo; } // in-sentence lower case stays lower case ("hızlanma" → "acceleration")
  if (v == null) for (const [re, en] of RULES) { const mm = re.exec(core); if (mm) { v = en.replace(/\$(\d)/g, (_, n) => { const x = mm[+n] || ''; return /^\d+$/.test(x) ? x : tx(x); }); break; } }
  if (v == null) v = pieces(core);
  return v == null ? s : m[1] + v + m[3];
}
/** Turkish number style in otherwise language-free text: %45 → 45%, 23,2 → 23.2 (thousands stay). */
function numbers(s) { return s.replace(/%(\d+(?:[.,]\d+)?)/g, '$1%').replace(/(^|[^\d,.])(\d+),(\d{1,2})(?!\d)/g, '$1$2.$3'); }
/** Text made of known pieces joined by punctuation ("İngiltere Ligi, beklenti: ilk üç"). */
function pieces(core) {
  if (core.length > 400) return null;
  const parts = core.split(/(, |: | · | — | – | \| |(?<!\d)\. |\/| \(|\) ?)/);   // "2. hafta" stays one piece (rule: Matchday 2)
  if (parts.length < 3) return null;
  let hit = false;
  const out = parts.map((p, i) => { if (i % 2 || !p.trim()) return p; const e = EXACT.get(p) ?? EXACT.get(p.trim()) ?? tpl(p.trim()) ?? rule(p.trim()); if (e != null) { hit = true; return e; } return p; });
  return hit ? out.join('') : null;
}
/** The pattern rules alone (league and cup names, matchdays) for one piece of a longer text. */
function rule(core) {
  for (const [re, en] of RULES) { const mm = re.exec(core); if (mm) return en.replace(/\$(\d)/g, (_, n) => { const x = mm[+n] || ''; return /^\d+$/.test(x) ? x : tx(x); }); }
  return null;
}
/** English plural after a count of one that came from a template ("{0} maç" → "{0} matches"): "1 matches" → "1 match". */
const ONE = { matches: 'match', issues: 'issue', days: 'day', players: 'player', goals: 'goal', weeks: 'week', points: 'point', minutes: 'minute', years: 'year', messages: 'message', offers: 'offer', assists: 'assist', appearances: 'appearance', wins: 'win', draws: 'draw', defeats: 'defeat', losses: 'loss', places: 'place', games: 'game', months: 'month', clubs: 'club', changes: 'change', items: 'item', starts: 'start', decisions: 'decision', warnings: 'warning', injuries: 'injury', steps: 'step', hours: 'hour', substitutes: 'substitute', transfers: 'transfer', bids: 'bid', tasks: 'task', reports: 'report', problems: 'problem', sessions: 'session', stars: 'star' };
const one = (s) => s.replace(/(^|[^\d.,\-–])1 (matches|issues|days|players|goals|weeks|points|minutes|years|messages|offers|assists|appearances|wins|draws|defeats|losses|places|games|months|clubs|changes|items|starts|decisions|warnings|injuries|steps|hours|substitutes|transfers|bids|tasks|reports|problems|sessions|stars)\b/g, (_, a, w) => `${a}1 ${ONE[w]}`);
function tpl(core) {
  for (const t of TPL) {
    if (!core.includes(t.lead) || (t.loose && /, |: | · |[()]/.test(core))) continue;
    const mm = t.re.exec(core); if (!mm || (t.head && mm[1].includes(', '))) continue;
    const vals = {}; t.order.forEach((n, i) => { vals[n] = mm[i + 1]; });
    return one(t.en.replace(/\{(\d+)\}/g, (_, n) => { const x = vals[n] ?? ''; const e = EXACT.get(x.trim()); if (e != null) return e; if (x.length >= 120) return x; const y = tpl(x); return y ?? (/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(x) ? tx(x) : x); }));
  }
  return null;
}

// ------------------------------------------------------------------ DOM pass
const ATTRS = ['title', 'placeholder', 'aria-label', 'data-tip', 'alt'];
const seen = new WeakMap(); // text node → the value we wrote (skip our own mutations)
function doText(n) {
  const v = n.nodeValue; if (seen.get(n) === v) return;
  const p = n.parentNode; if (p && (p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || p.isContentEditable || (p.closest && p.closest('[translate="no"]')))) return;
  const out = tx(v); seen.set(n, out); if (out !== v) n.nodeValue = out;
}
function doAttrs(el) {
  for (const a of ATTRS) { const v = el.getAttribute && el.getAttribute(a); if (v) { const o = tx(v); if (o !== v) el.setAttribute(a, o); } }
  if (el.nodeName === 'INPUT' && (el.type === 'button' || el.type === 'submit') && el.value) { const o = tx(el.value); if (o !== el.value) el.value = o; }
}
function walk(root) {
  if (root.nodeType === 3) { doText(root); return; }
  if (root.nodeType !== 1 && root.nodeType !== 11) return;
  if (root.nodeType === 1) doAttrs(root);
  const it = document.createTreeWalker(root, 5 /* element | text */);
  for (let n = it.nextNode(); n; n = it.nextNode()) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
}
let obs = null;
/** Canvas text (match HUD, pitch labels) goes through the same dictionary. */
function patchCanvas() {
  const P = globalThis.CanvasRenderingContext2D?.prototype; if (!P || P.__mjTx) return; P.__mjTx = true;
  for (const k of ['fillText', 'strokeText', 'measureText']) { const f = P[k]; P[k] = function (t, ...a) { return f.call(this, typeof t === 'string' ? tx(t) : t, ...a); }; }
  const O = globalThis.OffscreenCanvasRenderingContext2D?.prototype;
  if (O && !O.__mjTx) { O.__mjTx = true; for (const k of ['fillText', 'strokeText', 'measureText']) { const f = O[k]; O[k] = function (t, ...a) { return f.call(this, typeof t === 'string' ? tx(t) : t, ...a); }; } }
}
/** Translate the document now and keep translating whatever the screens render next. */
export function startDomTranslation(root = document.body) {
  if (LANG !== 'en' || obs) return;
  document.documentElement.lang = 'en';
  patchCanvas();
  walk(root); if (document.title) document.title = tx(document.title);
  obs = new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === 'characterData') doText(r.target);
      else if (r.type === 'attributes') { const el = r.target; const v = el.getAttribute(r.attributeName); if (v) { const o = tx(v); if (o !== v) el.setAttribute(r.attributeName, o); } }
      else for (const n of r.addedNodes) walk(n);
    }
  });
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const t = document.querySelector('title'); if (t) new MutationObserver(() => { const o = tx(document.title); if (o !== document.title) document.title = o; }).observe(t, { childList: true });
}

// Career code (no DOM, no import of this module) writes English mail at the moment it happens: data names built in
// Turkish (league names such as "İngiltere Ligi") go through the same dictionary via this hook. Identity in node.
globalThis.MJ_TX = (s) => tx(s);

/** Load the dictionary for the saved language (no-op for Turkish). */
export async function initI18n() {
  if (LANG !== 'en') return;
  try { const [mod, ex] = await Promise.all([import('./en.js'), import('./en-extra.js')]); setDictionary({ ...mod.EN, ...ex.EN_EXTRA }); RULES = ex.EN_RULES; } catch (e) { console.warn('i18n: English dictionary missing', e); }
}
/** Switch language: saved with the other settings; the page reloads so every screen re-renders. */
export function setLang(l) {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.lang = l; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
  location.reload();
}

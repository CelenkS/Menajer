// Ability and potential stars (0–5 in half steps), relative to the user's club, like a scout's shorthand.
// Uses T4's sel.stars(id) / sel.starsMany(ids) when the port offers them; until then a local stub derives them from the
// player's overall (position-weighted ability) against the user's best eleven. Fogged players show a potential range.
import { h } from './dom.js';
import { sel } from '../port.js';

const half = (v) => Math.max(0.5, Math.min(5, Math.round(v * 2) / 2));
let ref = { key: '', v: 65 };
/** Mean overall of the user's best eleven (cached per club and day). */
function clubRef() {
  const me = sel.me?.(); if (!me?.club) return 65;
  const key = `${me.club.id}|${sel.date?.()}`;
  if (ref.key !== key) {
    const o = (sel.squad?.(me.club.id) || []).map((p) => p.ovr ?? (p.ovrR ? (p.ovrR[0] + p.ovrR[1]) / 2 : null)).filter((x) => x != null).sort((a, b) => b - a).slice(0, 11);
    ref = { key, v: o.length ? o.reduce((a, b) => a + b, 0) / o.length : 65 };
  }
  return ref.v;
}
const toStars = (ovr, r) => half(3.5 + (ovr - r) / 6);
/** Normalise the port's stars ({ability, abilityRange, potential, potentialRange, src}) into {ab, lo, hi, sure, src}. */
function fromPort(x) {
  if (x == null) return null;
  if (typeof x === 'number') return { ab: x, lo: x, hi: x, sure: true, src: 'known' };
  const ab = x.ability ?? x.ab ?? null; if (ab == null) return null;
  const pr = x.potentialRange; const pot = x.potential ?? ab;
  return { ab, abR: x.abilityRange || null, lo: pr ? pr[0] : pot, hi: pr ? pr[1] : pot, sure: !pr && !x.abilityRange, src: x.src || 'known' };
}
/**
 * Stars for a player view. @param {any} pv
 * @returns {{ab:number, lo:number|null, hi:number|null, sure:boolean, fog:boolean}}
 */
export function starsOf(pv, refOvr = null) {
  if (!pv) return { ab: 0, lo: null, hi: null, sure: false, fog: true };
  if (refOvr == null && typeof sel.stars === 'function') { try { const s = fromPort(sel.stars(pv.id)); if (s) return { ...s, fog: s.src === 'fog' || !!s.abR }; } catch { /* fall back to the stub */ } }
  const r = refOvr ?? clubRef();
  const ovr = pv.ovr ?? (pv.ovrR ? (pv.ovrR[0] + pv.ovrR[1]) / 2 : null);
  if (ovr == null) return { ab: 0, lo: null, hi: null, sure: false, fog: true };
  const ab = toStars(ovr, r);
  if (pv.pot != null) { const p = Math.max(ab, toStars(pv.pot, r)); return { ab, lo: p, hi: p, sure: true, fog: pv.ovr == null }; }
  if (pv.potR) { const lo = Math.max(ab, toStars(pv.potR[0], r)), hi = Math.max(lo, toStars(pv.potR[1], r)); return { ab, lo, hi, sure: lo === hi, fog: true }; }
  return { ab, lo: null, hi: null, sure: false, fog: pv.ovr == null };
}
const tr = (v) => String(v).replace('.', ',');
/** Accessible text, e.g. "Yetenek 3,5 yıldız, potansiyel 4–4,5 yıldız". */
export function starsText(s) {
  const abT = s.abR && s.abR[0] !== s.abR[1] ? `${tr(s.abR[0])}–${tr(s.abR[1])}` : tr(s.ab);
  if (globalThis.MJ_LANG === 'en') { // written out in English: the dictionary template for this sentence cannot split "{1}{2}"
    const n = (v) => String(v); const abE = s.abR && s.abR[0] !== s.abR[1] ? `${n(s.abR[0])}–${n(s.abR[1])}` : n(s.ab);
    const potE = s.lo == null ? 'potential unknown' : s.lo === s.hi ? `potential ${n(s.hi)} stars` : `potential ${n(s.lo)}–${n(s.hi)} stars`;
    return `Ability ${abE} stars, ${potE}${s.src === 'report' ? " (scout's view)" : s.src === 'fog' ? ' (estimate)' : ''}`;
  }
  const pot = s.lo == null ? 'potansiyel bilinmiyor' : s.lo === s.hi ? `potansiyel ${tr(s.hi)} yıldız` : `potansiyel ${tr(s.lo)}–${tr(s.hi)} yıldız`;
  return `Yetenek ${abT} yıldız, ${pot}${s.src === 'report' ? ' (gözlemci görüşü)' : s.src === 'fog' ? ' (tahmin)' : ''}`;
}
/**
 * One row of five stars: solid = current ability, lighter = potential, hatched = the uncertain part of a scouted range.
 * @param {any} pv @param {{size?:'s'|'l', cls?:string}} [o]
 */
export function starsEl(pv, o = {}) {
  const s = starsOf(pv, o.ref ?? null); const lo = s.lo ?? s.ab, hi = s.hi ?? s.ab;
  const pc = (v, i) => `${Math.max(0, Math.min(1, v - i)) * 100}%`;
  return h('span', { class: ['k-stars', o.size && `k-stars--${o.size}`, s.fog && 'is-fog', s.lo == null && 'is-nopot', o.cls], role: 'img', 'aria-label': starsText(s), 'data-tip': starsText(s) },
    [0, 1, 2, 3, 4].map((i) => h('i', { style: { '--a': pc(s.abR ? s.abR[0] : s.ab, i), '--p': pc(lo, i), '--u': pc(hi, i) } })), s.src === 'fog' ? h('small', { class: 'k-stars__q', 'aria-hidden': 'true' }, '?') : null);
}
/** Sort key: ability first, potential second. */
export const starsKey = (pv) => { const s = starsOf(pv); return s.ab * 10 + (s.hi ?? s.ab); };

const lref = new Map();
/** Reference overall for a league: the mean best-eleven overall of its clubs (stars then read 3,5 = an average starter there). */
export function leagueRef(compId) {
  const key = `${compId}|${sel.date?.()}`; if (lref.has(key)) return lref.get(key);
  const best11 = (id) => { const o = (sel.squad?.(id) || []).map((p) => p.ovr ?? (p.ovrR ? (p.ovrR[0] + p.ovrR[1]) / 2 : null)).filter((x) => x != null).sort((a, b) => b - a).slice(0, 11); return o.length ? o.reduce((a, b) => a + b, 0) / o.length : null; };
  const vals = (sel.table?.(compId) || []).map((r) => best11(r.clubId)).filter((x) => x != null);
  const v = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  lref.set(key, v); return v;
}
/**
 * One row of five stars for a single value: kind 'ab' = current ability, 'pot' = potential (the scouted top end; a
 * foggy range shows as a lighter tail).
 */
export function starRow(pv, kind = 'ab', o = {}) {
  const s = starsOf(pv, o.ref ?? null);
  const pc = (v, i) => `${Math.max(0, Math.min(1, v - i)) * 100}%`;
  const v = kind === 'pot' ? (s.lo ?? s.hi ?? s.ab) : (s.abR ? s.abR[0] : s.ab);
  const top = kind === 'pot' ? (s.hi ?? v) : (s.abR ? s.abR[1] : v);
  const word = kind === 'pot' ? 'Potansiyel' : 'Yetenek';
  const txt = `${word}: ${String(v).replace('.', ',')}${top !== v ? `–${String(top).replace('.', ',')}` : ''} yıldız`;
  return h('span', { class: ['k-stars', 'k-stars--one', kind === 'pot' && 'k-stars--pot', o.size && `k-stars--${o.size}`, s.fog && 'is-fog', o.cls], role: 'img', 'aria-label': txt, 'data-tip': txt },
    [0, 1, 2, 3, 4].map((i) => h('i', { style: { '--a': pc(v, i), '--p': pc(v, i), '--u': pc(top, i) } })));
}

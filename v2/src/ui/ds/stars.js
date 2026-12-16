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
/** Normalise whatever the port returns into {ab, lo, hi, sure}. */
function fromPort(x) {
  if (x == null) return null;
  if (typeof x === 'number') return { ab: x, lo: x, hi: x, sure: true };
  const ab = x.ab ?? x.ability ?? x.ca ?? x.cur ?? null; const p = x.pot ?? x.pa ?? x.potential ?? null;
  const lo = x.potLo ?? x.potR?.[0] ?? (Array.isArray(p) ? p[0] : p); const hi = x.potHi ?? x.potR?.[1] ?? (Array.isArray(p) ? p[1] : p);
  return ab == null ? null : { ab, lo: lo ?? ab, hi: hi ?? lo ?? ab, sure: x.sure ?? lo === hi };
}
/**
 * Stars for a player view. @param {any} pv
 * @returns {{ab:number, lo:number|null, hi:number|null, sure:boolean, fog:boolean}}
 */
export function starsOf(pv) {
  if (!pv) return { ab: 0, lo: null, hi: null, sure: false, fog: true };
  if (typeof sel.stars === 'function') { try { const s = fromPort(sel.stars(pv.id)); if (s) return { ...s, fog: pv.ovr == null }; } catch { /* fall back to the stub */ } }
  const r = clubRef();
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
  const pot = s.lo == null ? 'potansiyel bilinmiyor' : s.lo === s.hi ? `potansiyel ${tr(s.hi)} yıldız` : `potansiyel ${tr(s.lo)}–${tr(s.hi)} yıldız`;
  return `Yetenek ${tr(s.ab)} yıldız, ${pot}`;
}
/**
 * One row of five stars: solid = current ability, lighter = potential, hatched = the uncertain part of a scouted range.
 * @param {any} pv @param {{size?:'s'|'l', cls?:string}} [o]
 */
export function starsEl(pv, o = {}) {
  const s = starsOf(pv); const lo = s.lo ?? s.ab, hi = s.hi ?? s.ab;
  const pc = (v, i) => `${Math.max(0, Math.min(1, v - i)) * 100}%`;
  return h('span', { class: ['k-stars', o.size && `k-stars--${o.size}`, s.fog && 'is-fog', s.lo == null && 'is-nopot', o.cls], role: 'img', 'aria-label': starsText(s), 'data-tip': starsText(s) },
    [0, 1, 2, 3, 4].map((i) => h('i', { style: { '--a': pc(s.ab, i), '--p': pc(lo, i), '--u': pc(hi, i) } })));
}
/** Sort key: ability first, potential second. */
export const starsKey = (pv) => { const s = starsOf(pv); return s.ab * 10 + (s.hi ?? s.ab); };

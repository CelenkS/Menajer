/**
 * 3D graphics tiers for the match view. The player's choice ('menajer2_gfx3d' = 'auto' | 'low' | 'medium' | 'high';
 * Ayarlar) wins; 'auto' picks from the device: phones and tablets get 'low' (or 'medium' on strong ones), desktops
 * 'high'. The older 'match_quality' setting (low/high) and the screen's lite flag still count when the new key is unset.
 *
 *   const T = gfxTier({ lite });   // { name, human, lod, shadow, dprCap, post: { bloom, smaa, grade }, crowdK }
 *
 * Pure apart from reading localStorage / navigator / matchMedia (all optional). Main thread.
 * @module render3d/quality
 */
export const TIERS = Object.freeze({
  // lod: body mesh detail (render3d/athlete.js), shadow: key-light map size, dprCap: max device-pixel ratio,
  // post: full-screen passes (render3d/post.js), crowdK: share of the crowd instances drawn
  low: Object.freeze({ name: 'low', human: true, lod: 2, shadow: 1024, dprCap: 1.25, post: Object.freeze({ bloom: false, smaa: false, grade: false }), crowdK: 0.55 }),
  medium: Object.freeze({ name: 'medium', human: true, lod: 1, shadow: 2048, dprCap: 1.5, post: Object.freeze({ bloom: true, smaa: false, grade: true }), crowdK: 0.8 }),
  high: Object.freeze({ name: 'high', human: true, lod: 0, shadow: 2048, dprCap: 2, post: Object.freeze({ bloom: true, smaa: true, grade: true }), crowdK: 1 }),
});
const ls = (k) => { try { return localStorage.getItem('menajer2_' + k); } catch (e) { return null; } };
/**
 * Auto choice from the device. @param {{coarse?:boolean, small?:boolean, mem?:number, cores?:number}} [d] overrides for tests
 * @returns {'low'|'medium'|'high'}
 */
export function autoTier(d = {}) {
  const mm = (q) => { try { return matchMedia(q).matches; } catch (e) { return false; } };
  const nav = typeof navigator !== 'undefined' ? navigator : /** @type {any} */ ({});
  const coarse = d.coarse ?? mm('(pointer: coarse)'); const small = d.small ?? mm('(max-width: 900px), (max-height: 520px)');
  const mem = d.mem ?? (/** @type {any} */ (nav).deviceMemory || 8); const cores = d.cores ?? (nav.hardwareConcurrency || 8);
  if (coarse && small) return mem >= 6 && cores >= 8 ? 'medium' : 'low';
  if (coarse || mem < 4 || cores < 4) return 'medium';
  return 'high';
}
/** @param {{lite?:boolean, tier?:string}} [o] */
export function gfxTier(o = {}) {
  let n = o.tier || ls('gfx3d') || 'auto';
  if (n === 'auto') { const old = ls('match_quality'); n = old === 'low' ? 'low' : old === 'high' ? 'high' : o.lite ? 'low' : autoTier(); }
  return TIERS[n] || TIERS.high;
}

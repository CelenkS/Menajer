/**
 * Stadium and canvas colours ("Çini Gece" world, values from the visual director, studio/requests/t3.md).
 * Cool ink so the stadium sits in the same world as the HUD glass. Night is the default (floodlit).
 * Pure helpers are exported for tests.
 * @module render/palette
 */

/** @param {string} hex '#RRGGBB' @returns {number[]} [r,g,b] 0..255 */
export const rgb = (hex) => { const h = String(hex).replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
/** @param {number[]} c @returns {string} */
export const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
/** mix(a, b, t): t = share of b (the director's `mix(club-1, #1C262A, 0.45)` is 55 % club, 45 % seat base). */
export const mix = (a, b, t) => { const A = typeof a === 'string' ? rgb(a) : a, B = typeof b === 'string' ? rgb(b) : b; return A.map((v, i) => v + (B[i] - v) * t); };

/** CIE L* (D65) of an sRGB colour. */
export function lstar(c) {
  const C = typeof c === 'string' ? rgb(c) : c;
  const lin = C.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const Y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return Y > 216 / 24389 ? 116 * Math.cbrt(Y) - 16 : Y * 24389 / 27;
}

const NIGHT = {
  conc: '#3C4446', lip: '#56605F', shadow: '#1E2629', seatBase: '#1C262A', seatAway: '#3E4A4D', seg: '#2A3437', net: 'rgba(233,240,238,.18)', rail: '#7E8A8C',
  soffit: '#121A1C', fascia: '#1C262A', fasciaEdge: '#2F3E43', girder: '#0E1416', flood: '#F4F7F2', glow: 'rgba(234,246,242,.55)', sky: ['#091421', '#1E3346'], bg: '#0E1416',   // night sky: deep blue with a floodlit haze at the horizon (never a black void past the stands)
  turfA: '#1B4A31', turfB: '#205338',
};
const DAY = {
  conc: '#8C918E', lip: '#B3B8B5', shadow: '#5E6664', seatBase: '#6E7775', seatAway: '#9AA3A1', seg: '#7E8785', net: 'rgba(12,25,27,.18)', rail: '#4A5458',
  soffit: '#3A4345', fascia: '#4D585A', fasciaEdge: '#6E7775', girder: '#2B3436', flood: '#C9D2CF', glow: null, sky: ['#B9CBD0', '#DCE6E6'], bg: '#2B3436',
  turfA: '#24603F', turfB: '#2A6A46',
};
/** Shared canvas colours (same day and night). */
export const INK = {
  line: 'rgba(244,248,246,.86)', post: '#F4F7F2', board: '#101719', boardInk: '#5E6E70', cini: '#38D3B7',
  label: 'rgba(9,15,16,.86)', labelTx: '#E9F0EE', ok: '#38D3B7', bad: '#FF7D5E', warn: '#F4C744', predict: 'rgba(56,211,183,.75)',
  owner: 'rgba(56,211,183,.9)', ownerFill: 'rgba(56,211,183,.18)', ball: ['#FFFFFF', '#E9ECE6', '#9AA3A1'], ballInk: 'rgba(14,20,22,.75)',
};
/** Crowd clothing: dark → light neutrals; two muted non-club tones at ~4 % each; trousers. */
export const NEUTRALS = ['#1E2629', '#273034', '#2F3A40', '#3A4448', '#4A5458', '#5E6A6D', '#7E8A8C', '#C9D2CF', '#E9ECE6'];
export const MUTED = ['#3D4B6B', '#5A4A3A'];
export const TROUSERS = ['#1E2629', '#273034', '#2F3A40', '#1A2022'];

/** @param {boolean} night @returns {typeof NIGHT} */
export function stadiumPalette(night) { return night === false ? DAY : NIGHT; }

/**
 * Seat colours: home = mix(club-1, seat base, 0.45) at night (0.25 by day), away block fixed.
 * At night a seat never goes above L* 60 (the crowd would lose contrast): bright clubs are darkened toward the base.
 * @param {string} club1 @param {boolean} night @returns {{home:number[], away:number[], seg:number[]}}
 */
export function seatColors(club1, night) {
  const P = stadiumPalette(night);
  let home = mix(club1, P.seatBase, night === false ? 0.25 : 0.45);
  if (night !== false) for (let i = 0; i < 20 && lstar(home) > 60; i++) home = mix(home, P.seatBase, 0.12);
  return { home, away: rgb(P.seatAway), seg: rgb(P.seg) };
}

/** Canvas font stack: the UI's Sofia Sans Condensed (declared in src/ui/ds/tokens.css, self-hosted in assets/fonts). */
export const FONT = '"Sofia Sans Condensed","Sofia Sans",system-ui,sans-serif';
/** Load the weights the canvas uses; resolves when they are ready (or at once outside a browser). */
export function fontsReady() {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all(['600 12px', '700 12px', '800 12px', '600 13px', '700 13px'].map((w) => document.fonts.load(`${w} "Sofia Sans Condensed"`, 'AÇĞİÖŞÜ'))).then(() => undefined, () => undefined);
}
/** Player name tags over the pitch: the UI's condensed Sofia Sans (round 3 type). */
export const TAG_FONT = FONT;
/** Board / banner type: Sofia Sans Condensed 800 (the condensed cut is the brand's board face; no fontStretch needed). */
export function boardFont(ctx, px) { ctx.font = `800 ${px}px ${FONT}`; if ('fontStretch' in ctx) ctx.fontStretch = 'normal'; }

/**
 * Broadcast-style name label over the ball carrier. One label at a time: it fades in when a player gets the ball,
 * follows him, and fades out a moment after he passes or loses it. When the ball goes straight to another player the
 * old label fades out quickly before the new one fades in. Pure state machine; the pitch draws it.
 * @module render/carrier
 */

/** Name tags over the pitch (match setting): off · ball carrier only (default) · all players. */
export const NAMES_MODES = ['none', 'carrier', 'near', 'all'];
/** Next names mode in the cycle (pure). */
export const nextNames = (m) => NAMES_MODES[(NAMES_MODES.indexOf(m) + 1) % NAMES_MODES.length];

export const LINGER = 0.7;     // seconds the label stays after the ball leaves him
const FADE_IN = 0.18, FADE_OUT = 0.25, SWAP = 0.12;

/** @returns {{pid:number|null, a:number, lost:number, update:(dt:number, carrier:number|null)=>{pid:number|null, a:number}}} */
export function createCarrierLabel() {
  const L = {
    pid: /** @type {number|null} */ (null), a: 0, lost: 0,
    /** Advance by dt seconds with the current ball carrier (null while the ball is loose or in flight). */
    update(dt, carrier) {
      if (carrier != null && carrier !== L.pid) {
        if (L.pid != null && L.a > 0.02) { L.a = Math.max(0, L.a - dt / SWAP); return { pid: L.pid, a: L.a }; }   // old one out first
        L.pid = carrier; L.a = 0; L.lost = 0;
      }
      if (carrier != null && carrier === L.pid) { L.lost = 0; L.a = Math.min(1, L.a + dt / FADE_IN); }
      else if (L.pid != null) { L.lost += dt; if (L.lost > LINGER) { L.a = Math.max(0, L.a - dt / FADE_OUT); if (L.a === 0) L.pid = null; } }
      return { pid: L.pid, a: L.a };
    },
  };
  return L;
}

/**
 * Where to put the label: centred above the head, lifted further when the ball (in the air) would sit under it. Pure.
 * @param {number} hx head x @param {number} hy head top y @param {number} w @param {number} h label size (px)
 * @param {number} bx @param {number} by ball centre on screen @param {number} br ball radius
 * @returns {number[]} [x, y] of the label's top-left corner
 */
export function placeLabel(hx, hy, w, h, bx, by, br) {
  const x = Math.round(hx - w / 2); let y = Math.round(hy - h - 4);
  const m = br + 3;
  if (bx > x - m && bx < x + w + m && by > y - m && by < y + h + m) y = Math.round(by - br - h - 6);   // never cover the ball
  return [x, y];
}

/**
 * Camera focus for open play: the ball, pulled toward where the players around it are gathered
 * and led along the ball's travel, so the camera frames the action rather than the ball alone.
 *
 *   actionFocus(sample, out?) -> { x, y, vx, vy }
 *
 * Pure. sample = tape sample { ball: {x,y,vx,vy}, players: [{x,y}] } (metres, pitch 105 x 68).
 */

const R = 22;          // players within this many metres of the ball count toward the action
const PULL = 0.35;     // share of the way from the ball toward the weighted crowd centre
const LEAD_MAX = 9;    // metres of lead along the ball's travel at most

/**
 * @param {any} S tape sample
 * @param {any} [out]
 * @returns {{x:number,y:number,vx:number,vy:number}}
 */
export function actionFocus(S, out = {}) {
  const b = S.ball; const bx = b.x, by = b.y; const vx = b.vx || 0, vy = b.vy || 0;
  let sw = 0, sx = 0, sy = 0; const ps = S.players || [];
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]; const dx = p.x - bx, dy = p.y - by; const d2 = dx * dx + dy * dy;
    if (d2 > R * R) continue;
    const w = 1 - Math.sqrt(d2) / R; sw += w; sx += p.x * w; sy += p.y * w;
  }
  let fx = bx, fy = by;
  if (sw > 0.5) { fx += (sx / sw - bx) * PULL; fy += (sy / sw - by) * PULL; }
  // lead along a moving ball (a long pass pans toward where it lands), capped so the ball stays in frame
  const sp = Math.hypot(vx, vy); const lead = Math.min(LEAD_MAX, sp * 0.45); if (sp > 0.5) { fx += vx / sp * lead; fy += vy / sp * lead * 0.6; }
  // dead ball near a goal (corner, free kick in range): frame the taker AND the box where the players wait, not the flag
  const rs = S.frame && S.frame.restart; const k = rs ? String(rs.kind || '') : '';
  if (rs && (k === 'corner' || k === 'freekick' || k === 'fk') && sp < 3) {
    const gx = bx > 52.5 ? 105 : 0, d = Math.hypot(gx - bx, 34 - by);
    if (k === 'corner' || d < 38) { const w = k === 'corner' ? 0.6 : 0.4; const tx = gx === 105 ? 91 : 14; fx += (tx - fx) * w; fy += (34 - fy) * w; }
  }
  out.x = Math.max(0, Math.min(105, fx)); out.y = Math.max(0, Math.min(68, fy)); out.vx = vx * 0.3; out.vy = vy * 0.3;
  return out;
}

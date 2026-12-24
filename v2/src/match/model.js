// Shared probability models: expected goals (xG) and possession value (xT-like).
// Used by the full engine and by fast.js so both speak the same "chance quality" language.
import { L, CY, GOAL_HW, clamp, hyp } from './geom.js';

/** Visible goal-mouth angle (radians) from a team-frame point attacking toward x=L. */
export function goalAngle(ax, ay) {
  const dx = Math.max(0.3, L - ax);
  const a1 = Math.atan2(ay - (CY - GOAL_HW), dx), a2 = Math.atan2(ay - (CY + GOAL_HW), dx);
  return Math.abs(a1 - a2);
}

/** Distance to goal centre. */
export const goalDist = (ax, ay) => hyp(L - ax, ay - CY);

/**
 * Base expected-goal value of an unpressured, unblocked shot.
 * Anchors (central, foot): 6 m ≈ 0.55, 11 m ≈ 0.30, 18 m ≈ 0.09, 25 m ≈ 0.035, 30 m ≈ 0.02.
 * @param {number} ax team-frame x
 * @param {number} ay
 * @param {boolean} [header]
 */
export function xgBase(ax, ay, header = false) {
  const d = goalDist(ax, ay);
  let x = 1 / (1 + Math.exp(0.235 * d - 1.85));
  if (d > 16) x = Math.max(x, 0.145 * Math.exp(-(d - 16) / 8.5)); // long-shot tail
  // Angle: compare visible angle with a central shot from the same distance.
  const ang = goalAngle(ax, ay), angC = 2 * Math.atan(GOAL_HW / Math.max(0.5, d));
  x *= Math.pow(clamp(ang / angC, 0.05, 1), 1.25);
  if (header) x *= d < 7 ? 0.7 : 0.5;
  return clamp(x, 0.002, 0.92);
}

/**
 * Possession value: probability-ish that possession at this team-frame point leads to a goal soon.
 * Smooth, cheap, monotone toward goal; wide areas are worth less than central.
 */
export function xT(ax, ay) {
  const dx = L - ax, dy = Math.abs(ay - CY);
  const d = hyp(dx, dy * 1.35);
  return 0.006 + 0.0012 * ax / 10 + 0.34 * Math.exp(-d / 9.5) + 0.07 * Math.exp(-d / 26);
}

/**
 * Possession value in the engine's own currency: the chance that a possession with the ball at this team-frame point ends in
 * a goal (expected goals of its shots). Fitted to the engine (zone visits → xG of the shots that followed before the ball was
 * lost; 120 AI matches): ~0.005 in our own third, ~0.009 at halfway, ~0.03 at the box edge, ~0.08 at the penalty spot.
 * The decision layer prices every option in this unit (shots in xG), so a pass, a carry and a shot compete fairly.
 */
export function pv(ax, ay) {
  const d = hyp(L - ax, ay - CY);
  return 0.0082 - 0.0008 * ax / 100 + 0.405 * Math.exp(-d / 7) + 0.0544 * Math.exp(-(L - ax) / 20);
}

/** Penalty conversion (base) used by engine & fast sim. */
export const PEN_BASE = 0.77;

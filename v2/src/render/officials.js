/**
 * Assistant referees (linesmen): one on each touchline, each covering one half (diagonal system). They keep level with
 * the offside line of the defending team in their half (second-last defender, or the ball when it is closer to goal)
 * and raise the flag on an offside call. Pure helpers; the pitch draws them.
 * @module render/officials
 */

/** The two assistant referees: far touchline covers the right half, near touchline the left half. */
export const AR = [{ half: 'R', y: -1.4 }, { half: 'L', y: 69.4 }];

/**
 * Offside line an assistant referee keeps level with (world x). Pure.
 * @param {{x:number, side:number, gk?:boolean}[]} players on-pitch players (gk marks keepers)
 * @param {'L'|'R'} half @param {number} ballX
 */
export function offsideLine(players, half, ballX) {
  const R = half === 'R'; const lo = R ? 52.5 : 0.5, hi = R ? 104.5 : 52.5;
  const keepers = players.filter((p) => p.gk); const gk = keepers.find((p) => (R ? p.x > 52.5 : p.x < 52.5));
  if (!gk) return R ? 78 : 27;                                   // no keeper in this half (restarts, odd frames): stand mid-half
  const xs = players.filter((p) => p.side === gk.side).map((p) => p.x).sort((a, b) => (R ? b - a : a - b));
  let line = xs.length > 1 ? xs[1] : R ? 88 : 17;
  if (R ? ballX > line : ballX < line) line = ballX;              // the ball is nearer the goal line than the second-last defender
  return Math.max(lo, Math.min(hi, line));
}

/**
 * Flag state for an offside call u seconds old: raised straight up first, then pointing at the pitch while the
 * free kick is set up. Returns null when the flag is down.
 * @returns {{a:number}|null} a = flag angle from vertical (radians, towards the pitch)
 */
export function flagPose(u) {
  if (u == null || u < -0.2 || u > 3.2) return null;
  if (u < 1.1) return { a: 0 };
  const e = Math.min(1, (u - 1.1) / 0.35); return { a: e * e * (3 - 2 * e) * 0.75 };
}

/** Which assistant referee flags an offside at world x (index into AR). */
export const arFor = (x) => (x > 52.5 ? 0 : 1);

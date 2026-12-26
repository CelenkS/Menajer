// Attribute model of the player brain: every place where a rating shapes a decision reads it through one of these
// functions, so the mapping is explicit, moderate and testable (tests/match-player-brain.test.mjs checks monotonicity
// and bounds). Inputs are effective normalized attributes p.e.* (≈0.05..1, a 20 is 1.0, a 10 is 0.5). Pure: no rng.
import { clamp } from './geom.js';

export const LOFT_SD = 0.062;
export const ATTR = {
  /** vision → how many pass options he weighs with a look-ahead (2..6) */
  lookK: (vis) => 2 + Math.round(4 * clamp(vis, 0, 1)),
  /** vision → how far ahead he reads: discount on the receiver's next action (0.62..0.86) */
  lookGamma: (vis) => 0.62 + 0.24 * clamp(vis, 0, 1),
  /** vision → perception error on interception margins, seconds of 1 σ (0.04 for a 20, 0.17 for a 5) */
  perceive: (vis) => 0.035 + 0.17 * (1 - clamp(vis, 0, 1)),
  /** decisions → noise scale on option values (existing 1.3 − dec law: a 20 adds 0.3, a 5 1.05) */
  decNoise: (dec) => 1.3 - clamp(dec, 0, 1.05),
  /** decisions (+ composure near goal) → softmax temperature factor */
  decTemp: (dec, cmp = dec, nearGoal = false) => 1.5 - (nearGoal ? 0.5 * dec + 0.5 * cmp : dec),
  /** pressure step on execution error (engine's old 1.55 / 1.25 / 1), scaled by composure: a 10 keeps it, a 20 has 55%
   *  of the penalty, a 5 about 120% */
  pressErr: (cmp, press) => 1 + ((press < 1.5 ? 1.55 : press < 3 ? 1.25 : 1) - 1) * (1.45 - 0.9 * clamp(cmp, 0, 1)),
  /** passing / technique (/ vision for lofted) → execution skill 0..1 used by the scatter model */
  passSkill: (e, lofted, kind) => (lofted ? 0.5 * e.pas + 0.25 * e.tec + 0.25 * (kind === 'through' || kind === 'switch' ? e.vis : e.pas) : 0.62 * e.pas + 0.25 * e.tec + 0.13 * e.cmp),
  /** pass length → base scatter (m, before skill / pressure): ground 0.042 per metre, lofted LOFT_SD per metre. The lofted
   *  rate was 0.095 (with PEX 1.8 a 40 m ball by a 12-rated passer missed by ~6.6 m median and long balls were completed
   *  17 % of the time; real long passes are completed about half the time) */
  sdBase: (d, lofted) => 0.35 + d * (lofted ? LOFT_SD : 0.042),
  /** first touch → control of an arriving ball (speed m/s at arrival, lofted, opponent within 1.5 m) */
  control: (e, sp, lofted, tight) => clamp(0.985 - Math.max(0, sp - 8) * 0.012 * (1.3 - e.fir) - (lofted ? 0.06 * (1.2 - e.fir) : 0) - (tight ? 0.1 * (1.2 - e.fir - 0.3 * e.cmp) : 0), 0.55, 0.995),
  /** anticipation (+ beaten) → reaction time to a played ball, seconds */
  react: (e, beaten = false) => 0.32 - 0.18 * e.ant + (beaten ? 0.5 : 0),
  /** anticipation / positioning → how often a reachable ball is actually cut out (0.55 + …) */
  readGame: (e) => 0.55 + 0.4 * e.ant + 0.1 * e.pos,
  /** dribbling / agility / flair → the dribble evaluator's characterBias (a confident dribbler backs himself: 0.95..1.4) */
  dribbleBias: (e) => 0.95 + 0.45 * clamp(0.5 * e.dri + 0.25 * e.agi + 0.25 * e.fla, 0, 1),
  /** off the ball / anticipation / decisions → timing of a run (0..1) */
  runTiming: (e) => 0.45 * e.otb + 0.35 * e.ant + 0.2 * e.dec,
  /** off the ball + anticipation → willingness to start a run in behind (×, 0.75..1.25 around a 10-rated man) */
  runWill: (e) => 0.75 + 0.5 * clamp(0.6 * e.otb + 0.4 * e.ant, 0, 1),
  /** work rate, stamina and current condition → willingness to press (×, ≈0.8..1.15) */
  pressWill: (e, cond) => clamp((0.8 + 0.3 * e.wor + 0.05 * e.sta) * (0.85 + 0.15 * clamp((cond - 55) / 35, 0, 1)), 0.6, 1.2),
  /** aggression (+ decisions) → eagerness to commit to a tackle (×) */
  tackleEager: (e) => (0.7 + 0.6 * e.agg) * (1.08 - 0.16 * e.dec),
  /** decisions + anticipation → reaction delay multiplier on re-deciding (0.88 for 20s … 1.12 for 5s) */
  thinkDelay: (e) => 1.12 - 0.24 * clamp(0.5 * e.dec + 0.5 * e.ant, 0, 1),
  /** decisions + composure → minimum time a chosen goal is kept, seconds (commitment) */
  commitT: (e) => 0.45 + 0.35 * (1 - clamp(0.5 * e.dec + 0.5 * e.con, 0, 1)),
  /** decisions + vision → how much of his true execution risk he allows for when he weighs a pass (0.1..0.6: players are optimists, good decision-makers less so) */
  selfKnow: (e) => 0.1 + 0.5 * clamp(0.6 * e.dec + 0.4 * e.vis, 0, 1),
  /** composure / decisions → how much better (value units, fraction) a new option must be to drop the current one */
  hysteresis: (e) => 0.1 + 0.1 * (1 - clamp(e.dec, 0, 1)),
};

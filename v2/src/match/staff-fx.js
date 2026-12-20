// Backroom staff effects inside a match (shared by engine.js and brain.js).
import { clamp } from './geom.js';

/**
 * Backroom staff in the match (team.staff, 1..20; 10 = an average staff member = no change). Deliberately small.
 * Measured with tests/match-staff.mjs (paired seeds, level-12 teams, both venues), best vs worst on these three roles:
 * xG difference +0.005 ±0.063, goal difference +0.03 ±0.14 per match (100 pairs) — below the noise, by design;
 * all five match roles (+ set piece, fitness): xG difference +0.11 ±0.07, goal difference +0.28 ±0.17 (60 pairs).
 *  GK    goalkeeping coach: keeper's handling / positioning / command ×(1 ± GK) — read by the existing save, catch, claim and parry paths
 *  MARK  analyst: extra marking weight on the opponent's main goal threat (scouted before kick-off)
 *  PRESS analyst: press-trigger chance ×(1 + PRESS) when the opponent's playmaker has the ball
 *  HT    assistant: half-time team-talk input, team morale ×(1 ± HT)
 */
export const STAFF_FX = { GK: 0.035, MARK: 0.1, PRESS: 0.25, HT: 0.08 };
/** Staff value 1..20 → −1..+1 around an average (10) staff member. */
export const staffDev = (v) => (Number.isFinite(+v) && v != null ? clamp((+v - 10) / 10, -1, 1) : 0);
/** Analyst value → preparation 0..1 (none or a poor analyst = 0; mirrors effects().prepBonus, which starts above 8). */
export const prepOf = (v) => (Number.isFinite(+v) && v != null ? clamp((+v - 8) / 12, 0, 1) : 0);

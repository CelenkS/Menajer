/**
 * Pre-match ceremony ("Seremoni"): floodlights come up, the card mosaics are revealed, the teams walk out of the
 * tunnel and line up in front of the main stand while the camera sweeps the stadium; then the match camera takes over.
 * About 13 s, skippable. Pure timeline: positions and camera shots are functions of time, so it is deterministic
 * and identical however it is rendered.
 *
 *  const cer = createCeremony({ players:[{id, side, gk, num}], dur })
 *  cer.sample(t)  → a tape-like sample {players, ball, frame} for pitch.render
 *  cer.shot(t)    → a cinematic camera shot for CAM.setCine
 *  cer.lights(t)  → 0..1 floodlight level (1 = full)
 * @module render/ceremony
 */
import { lerpShot } from './camera.js';

export const CERE_DUR = 13.5;
/** When the centre-circle flag starts to unfurl and how long it takes (s). */
export const FLAG_T0 = 5, FLAG_DUR = 2.5;
/** The presentation card's window (s); must close before the flag shows so the card never covers it. */
export const INTRO = [1.6, 4.5];
/** Flag unfurl 0..1 at ceremony time t (≤0 = not out yet). @param {number} t */
export const flagAt = (t) => (t - FLAG_T0) / FLAG_DUR;
/** Is the presentation card up at ceremony time t? @param {number} t */
export const introOn = (t) => t > INTRO[0] && t < INTRO[1];
const TUNNEL = [52.5, 70.5], LINE_Y = 58.5, WALK = 3.2, GAP = 0.22, START = 2.6;

/** Camera script: [t0, t1, from, to]; shots of the same mode are blended, a new mode is a cut. */
const SHOTS = [
  // 1) behind the right goal, high, looking down the pitch at the home end: the end-stand mosaic flips into place
  [0, 4.2, { mode: 'endR', px: 131, py: 34, pz: 24, lx: 10, ly: 34, lz: 6, visW: 86, cy: 0.42 }, { mode: 'endR', px: 126, py: 34, pz: 19, lx: 4, ly: 34, lz: 8, visW: 66, cy: 0.45 }],
  // 2) high over the near touchline, a slow pan along the main stand (the big mosaic), teams coming out below
  [4.2, 9.4, { mode: 'tv', px: 22, py: 112, pz: 38, lx: 26, ly: 8, lz: 6, visW: 92, cy: 0.5 }, { mode: 'tv', px: 80, py: 110, pz: 34, lx: 74, ly: 10, lz: 6, visW: 88, cy: 0.5 }],
  // 3) lower, centred on the line-up and the centre-circle banner, pushing in
  [9.4, CERE_DUR, { mode: 'tv', px: 52.5, py: 100, pz: 20, lx: 52.5, ly: 46, lz: 1, visW: 66, cy: 0.55 }, { mode: 'tv', px: 52.5, py: 94, pz: 13, lx: 52.5, ly: 51, lz: 1.2, visW: 40, cy: 0.56 }],
];

/** Camera shot at time t. @param {number} t */
export function ceremonyShot(t) {
  const s = SHOTS.find((q) => t < q[1]) || SHOTS[SHOTS.length - 1];
  return lerpShot(s[2], s[3], (t - s[0]) / (s[1] - s[0]));
}

/** Floodlight level: dark at the start, the lights strike up in steps (bank by bank) then hold. @param {number} t */
export function lightsAt(t) {
  if (t < 0.6) return 0.25;
  if (t < 1.8) return 0.25 + 0.75 * Math.floor((t - 0.6) / 0.3 + 1) / 4;
  return 1;
}

/**
 * Where the i-th player of a side is in his walk at time t: out of the tunnel (two columns), up to the line and along
 * it to his place; home to the left of the halfway line, away to the right, facing the main stand. Pure.
 * @param {number} side @param {number} i order (keeper first) @param {number} t @returns {{x:number,y:number,vx:number,vy:number,done:boolean}}
 */
export function walkAt(side, i, t) {
  const s = side ? 1 : -1; const col = TUNNEL[0] + s * 0.8;
  const slot = TUNNEL[0] + s * (1.6 + i * 1.15);
  return along([[col, TUNNEL[1] + 0.6], [col, LINE_Y + 2.2], [slot, LINE_Y]], t, START + i * GAP, WALK);
}

/** walk the polyline pts from time t0 at speed v: position, velocity, done (at the end). Pure. */
function along(pts, t, t0, v) {
  let d = Math.max(0, (t - t0) * v); const moving = t > t0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= L) { const u = L ? d / L : 1; return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, vx: moving && L ? (b[0] - a[0]) / L * v : 0, vy: moving && L ? (b[1] - a[1]) / L * v : 0, done: false }; }
    d -= L;
  }
  const e = pts[pts.length - 1]; return { x: e[0], y: e[1], vx: 0, vy: 0, done: true };
}

/**
 * The 3D stadium's players' tunnel (render3d/stadium.js): on the far side at halfway, a canopy from the mouth in the
 * stand's front wall (y0) out to y1 by the touchline. The 2D view keeps its tunnel under the main stand (TUNNEL).
 */
export const TUNNEL_FAR = { x: 52.5, y0: -8.95, y1: -1.7 };
const LINE_F = 9.5;
/**
 * walkAt for the far tunnel: out of the canopy in two columns and into the line 9.5 m in from the far touchline,
 * facing the main stand (the broadcast side). Each player starts behind the mouth (hidden by it) early enough to come
 * out of the canopy when he would come out of the near tunnel, so the ceremony's timing is the same. Pure.
 * @param {number} side @param {number} i @param {number} t @param {{x:number,y0:number,y1:number}} [tun]
 */
export function walkFarAt(side, i, t, tun = TUNNEL_FAR) {
  const s = side ? 1 : -1; const col = tun.x + s * 0.8, slot = tun.x + s * (1.6 + i * 1.15), y0 = tun.y0 - 1;
  return along([[col, y0], [col, LINE_F - 2.2], [slot, LINE_F]], t, START + i * GAP - (tun.y1 - y0) / WALK, WALK);
}

/** Walk-out order of each side: keeper first, then by shirt number. @param {{id:any, side:number, gk?:boolean, num?:number}[]} players @returns {Map<any, number>} */
export function walkOrder(players) {
  const idx = new Map();
  for (const sd of [0, 1]) players.filter((p) => p.side === sd).sort((a, b) => (+!!b.gk - +!!a.gk) || ((a.num || 99) - (b.num || 99))).forEach((p, i) => idx.set(p.id, i));
  return idx;
}

/** Camera script of the 3D ceremony (far tunnel): the end-stand mosaic, the walk out of the canopy, the line-up from the front. */
const SHOTS_FAR = [
  SHOTS[0],
  // 2) a pitch-side camera on the halfway line, half height: the two columns coming out of the canopy, a slow track
  [4.2, 9.4, { mode: 'tv', px: 44, py: 46, pz: 11, lx: 51, ly: 4, lz: 1, visW: 44 }, { mode: 'tv', px: 60, py: 44, pz: 9.5, lx: 54, ly: 7, lz: 1, visW: 38 }],
  // 3) low, in front of the line-up, pushing in
  [9.4, CERE_DUR, { mode: 'tv', px: 52.5, py: 37, pz: 4.4, lx: 52.5, ly: LINE_F, lz: 1.3, visW: 36 }, { mode: 'tv', px: 52.5, py: 32, pz: 3.7, lx: 52.5, ly: LINE_F, lz: 1.35, visW: 30 }],
];
/** First shot when there is no end-stand choreography to show: low, just off the far canopy's axis, looking into it;
 * the teams come down the tunnel towards the lens and out past it (instead of a still stand). */
const SHOT_TUNNEL = [0, 4.2, { mode: 'tv', px: 54.8, py: 11, pz: 1.6, lx: 52.5, ly: -5.5, lz: 1.35, visW: 7.5 }, { mode: 'tv', px: 56, py: 13.5, pz: 1.8, lx: 52.5, ly: -1.2, lz: 1.15, visW: 12 }];
/** 3D ceremony camera at time t; choreo: an end-stand choreography is on show (the first shot frames it), else the
 * first shot looks down the players' tunnel. @param {number} t @param {boolean} [choreo] */
export function ceremonyShotFar(t, choreo = false) {
  const s = !choreo && t < SHOT_TUNNEL[1] ? SHOT_TUNNEL : SHOTS_FAR.find((q) => t < q[1]) || SHOTS_FAR[SHOTS_FAR.length - 1];
  return lerpShot(s[2], s[3], (t - s[0]) / (s[1] - s[0]));
}

/** Second-half walk-out: how long it runs (s) before the cut to the kick-off. */
export const WALK2_DUR = 6.5;
const WALK2_V = 3.6;
/**
 * Second half: the teams come back out of the tunnel together (two columns, keepers first) and jog towards their
 * kick-off spots; the broadcast cuts to the kick-off before everyone is there (the director holds the clock meanwhile).
 * tun = {x, y0 (inside, start), y1 (canopy end)}: y0 < y1 walks towards +y (3D far tunnel), y0 > y1 towards −y (2D). Pure.
 * Each side's column is on the side of halfway it kicks off from (col: −1 / +1; by default home left), so nobody crosses.
 * @param {{x:number,y:number}} spot @param {number} side @param {number} i @param {number} t @param {{x:number,y0:number,y1:number}} [tun] @param {number} [col]
 */
export function walkoutAt(spot, side, i, t, tun = TUNNEL_FAR, col = side ? 1 : -1) {
  const s = col < 0 ? -1 : 1, dir = tun.y1 > tun.y0 ? 1 : -1, cx = tun.x + s * 0.8, y0 = tun.y0 - dir;
  return along([[cx, y0], [cx, tun.y1 + dir * 2.2], [spot.x, spot.y]], t, 0.6 + i * 0.2 - Math.abs(tun.y1 - y0) / WALK2_V, WALK2_V);
}
/** The head coaches' technical areas (render3d/pitch3d.js: in front of the dugouts on the far touchline). */
export const COACH_AREA = [[42.5, -1.4], [62.5, -1.4]];
/**
 * The match officials in a walk-out (3D far tunnel): they come out first, side by side (assistant, referee, assistant),
 * the teams' two columns behind them. Ceremony (kind 'cere', ceremony time t): into the middle of the line-up, between
 * the two teams, facing the main stand. Second half (kind 'walk', walk time t): the referee to the centre circle, each
 * assistant towards his touchline and half (render/officials.js AR: far touchline right half, near touchline left half).
 * i: 0, 1 assistants (AR order), 2 referee. Pure. @returns {{x:number,y:number,vx:number,vy:number,done:boolean}}
 */
export function offiWalkAt(i, t, kind = 'walk', tun = TUNNEL_FAR) {
  const dir = tun.y1 > tun.y0 ? 1 : -1, y0 = tun.y0 - dir, o = i === 2 ? 0 : i === 0 ? 0.9 : -0.9, x = tun.x + o;
  // far tunnel (3D) lines up at LINE_F; the near one (2D, under the main stand) at the 2D line-up LINE_Y
  if (kind === 'cere') return along([[x, y0], [x, dir > 0 ? LINE_F : LINE_Y]], t, START - 1.3 - Math.abs(tun.y1 - y0) / WALK, WALK);
  // second half: the referee towards the centre circle; each assistant to his own touchline and half (officials.js AR:
  // 0 far touchline / right half, 1 near touchline / left half), so from the near tunnel assistant 0 crosses the pitch
  const end = dir > 0 ? (i === 2 ? [tun.x + 4, 34 - dir * 9] : i === 0 ? [tun.x + 22, tun.y1 + dir * 1.2] : [tun.x - 25, 34 + dir * 35.4])
    : i === 2 ? [tun.x - 4, 34 - dir * 9] : i === 0 ? [tun.x + 25, 34 + dir * 35.4] : [tun.x - 22, 34 - dir * 35.4];
  return along([[x, y0], [x, tun.y1 + dir * 1.4], end], t, -0.9 - Math.abs(tun.y1 - y0) / WALK2_V, WALK2_V);
}
/**
 * The head coaches in a walk-out: out of the tunnel at a walk to their technical areas (k 0 home, 1 away): in the
 * ceremony behind the teams, in the second half just ahead of the officials. kind/t as offiWalkAt. Pure. @returns {{x:number,y:number,vx:number,vy:number,done:boolean}}
 */
export function coachWalkAt(k, t, kind = 'walk', tun = TUNNEL_FAR) {
  const dir = tun.y1 > tun.y0 ? 1 : -1, y0 = tun.y0 - dir, x = tun.x + (k ? 0.5 : -0.5), A = COACH_AREA[k];
  const t0 = kind === 'cere' ? 2.4 : -1.6 - Math.abs(tun.y1 - y0) / 1.6;   // ceremony: in behind the last player; second half: out first
  return along([[x, y0], [x, tun.y1 + dir * 0.5], [A[0] + (k ? -0.8 : 0.8), A[1]]], t, t0, 1.6);
}
/** The near-side (2D) tunnel in walkoutAt's format. */
export const TUNNEL_NEAR = { x: TUNNEL[0], y0: TUNNEL[1] + 1.2, y1: 69 };
/** Second-half walk-out camera (2D): from the main stand over the near tunnel, the columns coming out below, then
 * rising and opening as they spread to their halves. @param {number} t */
export function walkoutShot2d(t) {
  const u = Math.max(0, Math.min(1, t / WALK2_DUR)), e = u * u * (3 - 2 * u);
  return { mode: 'tv', px: 52.5, py: 99 + 5 * e, pz: 15 + 9 * e, lx: 52.5, ly: 62 - 16 * e, lz: 1, visW: 38 + 40 * e, cy: 0.55 };
}
/** Second-half walk-out camera (3D): a pitch-side camera on halfway, half height, opening up as they spread out. @param {number} t */
export function walkoutShot(t) {
  const u = Math.max(0, Math.min(1, t / WALK2_DUR)), e = u * u * (3 - 2 * u);
  return { mode: 'tv', px: 46 + 10 * e, py: 47 + 3 * e, pz: 10 + 3 * e, lx: 52 + 2 * e, ly: 5 + 7 * e, lz: 1, visW: 40 + 18 * e, cy: 0.5 };
}

/**
 * @param {{players:{id:number, side:number, gk?:boolean, num?:number}[], dur?:number}} o
 */
export function createCeremony(o) {
  const idx = walkOrder(o.players);
  const odo = new Map();
  const out = { players: [], ball: { x: 52.5, y: 96, z: 0, vx: 0, vy: 0, owner: null }, frame: { dir: [1, -1], restart: null }, t: 0 };
  return {
    dur: o.dur || CERE_DUR,
    /** @param {number} t */
    sample(t) {
      out.players.length = 0; out.t = t;
      for (const p of o.players) { const w = walkAt(p.side, idx.get(p.id) || 0, t);
        // an odometer so the run cycle is tied to the ground covered (no foot sliding)
        const od = Math.max(0, (t - START - (idx.get(p.id) || 0) * GAP) * WALK); odo.set(p.id, od);
        out.players.push({ id: p.id, side: p.side, x: w.x, y: w.y, vx: w.vx, vy: w.vy, odo: od }); }
      return out;
    },
    shot: ceremonyShot,
    lights: lightsAt,
    /** everyone is in line */
    lined(t) { return o.players.every((p) => walkAt(p.side, idx.get(p.id) || 0, t).done); },
  };
}

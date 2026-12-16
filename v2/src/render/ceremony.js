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
  const pts = [[col, TUNNEL[1] + 0.6], [col, LINE_Y + 2.2], [slot, LINE_Y]];
  const t0 = START + i * GAP; let d = Math.max(0, (t - t0) * WALK);
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= L) { const u = L ? d / L : 1; const moving = t > t0; return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, vx: moving ? (b[0] - a[0]) / L * WALK : 0, vy: moving ? (b[1] - a[1]) / L * WALK : 0, done: false }; }
    d -= L;
  }
  return { x: slot, y: LINE_Y, vx: 0, vy: 0, done: true };
}

/**
 * @param {{players:{id:number, side:number, gk?:boolean, num?:number}[], dur?:number}} o
 */
export function createCeremony(o) {
  const order = [0, 1].map((sd) => o.players.filter((p) => p.side === sd).sort((a, b) => (+!!b.gk - +!!a.gk) || ((a.num || 99) - (b.num || 99))));
  const idx = new Map(); order.forEach((l) => l.forEach((p, i) => idx.set(p.id, i)));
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

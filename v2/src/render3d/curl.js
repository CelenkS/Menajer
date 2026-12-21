/**
 * Visual ball curl for the 3D view. The engine (src/match) flies the ball straight; this bends only what is drawn:
 * for a shot, a long pass or a cross it reads the whole flight off the match tape (the view runs a little behind the
 * engine, so the landing is already known), picks a bend from the kick (pace, loft, length), the kicker's foot and
 * the direction, and adds a sideways offset that is exactly zero at the strike and at the end of the flight (the
 * next touch, a deflection, or the goal line for a shot), so every contact happens where the engine put it.
 *
 *   const fl = curlFlight(tape.frames, tape.index(t), footOf);   // cached per flight by the caller, or null
 *   const [dx, dy] = curlAt(fl, t, out);                           // metres to add to the drawn ball (x, y)
 *
 * Pure (no three.js, no DOM). Deterministic: replays bend the same way.
 * @module render3d/curl
 */

/** Which foot a player kicks with (same rule as the 3D figures' touch foot: about one in five is left-footed). */
export const footOf = (id) => ((((Number(id) * 2654435761) >>> 0) % 997) % 5 === 0 ? 'L' : 'R');

/** Sideways profile along the flight (0 at both ends; peaks at a third, eases into the end so the arrival is smooth). */
export const curlShape = (u) => (u <= 0 || u >= 1 ? 0 : 6.75 * u * (1 - u) * (1 - u));

const hdir = (a, b) => { const dx = b.ball[0] - a.ball[0], dy = b.ball[1] - a.ball[1]; const d = Math.hypot(dx, dy); return d < 1e-6 ? null : [dx / d, dy / d, d]; };

/**
 * The flight around frame index i, with its curl, or null (ball owned, short or slow ball, no bend).
 * @param {{t:number, ball:number[], owner:any}[]} F tape frames @param {number} i index of the frame at or before the view time
 * @param {(id:any)=>string} [foot] kicker → 'L' | 'R'
 * @returns {{s:number, ts:number, te:number, A:number, nx:number, ny:number, kind:string, kicker:any}|null}
 */
export function curlFlight(F, i, foot = footOf) {
  if (!F || i < 0 || i >= F.length - 1) return null;
  if (F[i].owner != null) { if (F[i + 1].owner != null || i + 2 >= F.length) return null; i++; }   // between the strike and the first free frame
  // start: walk back to the first free frame (the strike), end: forward until the ball is touched or turns
  let s = i; while (s > 0 && F[s - 1].owner == null && i - s < 80) s--;
  if (s === 0 || F[s - 1].owner == null) return null;   // no kicker on the tape
  const kicker = F[s - 1].owner;
  const d0 = hdir(F[s - 1], F[s]) || hdir(F[s], F[s + 1]); if (!d0) return null;
  let e = s, prev = d0;
  for (let k = s + 1; k < F.length && k - s < 80; k++) {
    if (F[k].owner != null) { e = k; break; }
    const d = hdir(F[k - 1], F[k]); if (d && prev && d[0] * prev[0] + d[1] * prev[1] < 0.94) { e = k - 1; break; }
    if (d && d[2] < 0.12) { e = k; break; }   // stopped
    if (d) prev = d; e = k;
  }
  // the strike position is the kicker's contact (frame s−1), so the bend is anchored there
  const a = F[s - 1], b = F[e]; const ts = a.t; let te = b.t;
  let ex = b.ball[0], ey = b.ball[1];
  // a shot ends at the goal line: the ball crosses it where the engine says (in or out)
  const gx = d0[0] > 0 ? 105 : 0; let shotLine = false;
  for (let k = s; k <= e; k++) { const p = F[k - 1], q = F[k]; const cp = (p.ball[0] - gx) * (d0[0] > 0 ? 1 : -1), cq = (q.ball[0] - gx) * (d0[0] > 0 ? 1 : -1);
    if (cp < 0 && cq >= 0) { const f = cp / (cp - cq); te = p.t + (q.t - p.t) * f; ex = p.ball[0] + (q.ball[0] - p.ball[0]) * f; ey = p.ball[1] + (q.ball[1] - p.ball[1]) * f; shotLine = true; break; } }
  const dur = te - ts; if (dur < 0.45) return null;
  const L = Math.hypot(ex - a.ball[0], ey - a.ball[1]); if (L < 9) return null;
  let peak = 0; for (let k = s; k <= e; k++) peak = Math.max(peak, F[k].ball[2]);
  const pace = L / dur;
  const towardGoal = shotLine || (Math.abs(gx - ex) < 18 && Math.abs(ey - 34) < 20 && pace > 15);
  const kind = towardGoal && peak < 3.2 && pace > 14 ? 'shot' : peak > 1.6 ? 'lofted' : pace > 17 && L > 24 ? 'driven' : '';
  if (!kind || (kind !== 'shot' && L < 14)) return null;
  // bend size: a share of the flight length, capped (a shot bends less than a whipped cross)
  const share = kind === 'shot' ? 0.04 : kind === 'lofted' ? 0.05 : 0.03, cap = kind === 'shot' ? 1.4 : kind === 'lofted' ? 2.4 : 1.2;
  let A = Math.min(cap, L * share);
  // which way: inside of the foot, a right-footer bends it right-to-left (to the left of travel); about one strike in
  // six is struck with the outside (bends the other way), picked from the frame time so it is stable in replays
  const hx = (ex - a.ball[0]) / L, hy = (ey - a.ball[1]) / L;
  let c = foot(kicker) === 'L' ? -1 : 1; if ((Math.round(ts * 10) * 7919 + Number(kicker) * 31) % 6 === 0) { c = -c; A *= 0.6; }
  // left of travel in match metres (x right, y toward the near touchline): (hy, −hx)
  return { s, ts, te, A: A * c, nx: hy, ny: -hx, kind, kicker };
}

/**
 * Sideways offset (match metres) of the drawn ball at time t on flight fl; [0, 0] outside the flight.
 * @param {any} fl curlFlight() @param {number} t @param {number[]} [out]
 */
export function curlAt(fl, t, out = [0, 0]) {
  if (!fl) { out[0] = 0; out[1] = 0; return out; }
  const u = (t - fl.ts) / (fl.te - fl.ts); const k = fl.A * curlShape(u);
  out[0] = fl.nx * k; out[1] = fl.ny * k; return out;
}

/**
 * Spin for the drawn ball consistent with the bend (three.js axes: x, y up, z = match y): a ball bending left of
 * travel spins anticlockwise seen from above (Magnus: ω × v points to the bend). Returns the vertical spin sign.
 */
export const curlSpinSign = (fl) => (fl ? Math.sign(fl.A) : 0);

/**
 * Match tape: 10 Hz snapshots of the engine state, kept in a ring, with smooth interpolation (Catmull–Rom for players,
 * linear for the ball so kicks stay crisp). The renderer, highlights director and replays all read from the tape, so
 * what is shown is always what the engine simulated — just possibly a few seconds later (look-ahead).
 * Each player also carries an odometer (metres run) so run-cycle phase is tied to ground speed (no foot sliding)
 * and is identical in replays.
 * @module render/tape
 */

/**
 * @typedef {{t:number, clock:number, min:number, half:number, phase:string, score:number[], poss:number,
 *   ball:number[], owner:number|null, ids:number[], sides:Uint8Array, P:Float32Array, H:Float32Array|null, restart:any}} Frame
 */

/** @param {number} [cap] frames kept (default 6000 = 10 min of physics time) */
export function createTape(cap = 6000) {
  /** @type {Frame[]} */ const F = [];
  let base = 0;                 // absolute index of F[0]
  const odo = new Map();        // id → metres
  let lastIds = null, lastIdsKey = '';
  const tape = {
    frames: F,
    get start() { return F.length ? F[0].t : 0; },
    get end() { return F.length ? F[F.length - 1].t : 0; },
    get length() { return F.length; },
    /**
     * Snapshot an engine state (contract: state.players[] with id, side, x, y, on; state.ball {x,y,z,owner}).
     * @param {any} s
     */
    push(s) {
      const on = s.players.filter(p => p.on !== false && !p.off);
      const key = on.map(p => p.id).join(',');
      if (key !== lastIdsKey) { lastIds = on.map(p => p.id); lastIdsKey = key; }
      const n = on.length, P = new Float32Array(n * 3), sides = new Uint8Array(n);
      // body facing from the engine (radians; NaN where the view stages the player itself: goal pile-ups, shoot-out line)
      let H = null; if (on.some((p) => p.face != null)) { H = new Float32Array(n); for (let i = 0; i < n; i++) { const f = on[i].face; H[i] = f == null ? NaN : f; } }
      const prev = F[F.length - 1];
      for (let i = 0; i < n; i++) {
        const p = on[i]; let o = odo.get(p.id) || 0;
        if (prev) { const j = prev.ids === lastIds ? i : prev.ids.indexOf(p.id); if (j >= 0) { const d = Math.hypot(p.x - prev.P[j * 3], p.y - prev.P[j * 3 + 1]); if (d < 3) o += d; } }
        odo.set(p.id, o); P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = o; sides[i] = p.side;
      }
      const b = s.ball || {};
      /** @type {Frame} */
      const fr = { t: s.t, clock: s.clock != null ? s.clock : s.t, min: s.minute != null ? s.minute : Math.floor((s.clock || s.t) / 60) + 1, half: s.half || 1, ml: s.minLabel || null, added: s.added || 0, phase: s.phase || 'live',
        score: s.score ? s.score.slice() : [0, 0], poss: s.poss || 0, ball: [b.x || 0, b.y || 0, b.z || 0], owner: b.owner != null ? b.owner : null, held: !!b.held, ids: lastIds, sides, P, H,
        restart: s.restart ? { kind: s.restart.kind || s.restart.type, side: s.restart.side, at: s.restart.at || (s.restart.x != null ? [s.restart.x, s.restart.y] : null), taker: s.restart.taker, stop: s.restart.stop || 0 } : null, pens: s.pens ? { score: (s.pens.score || [0, 0]).slice(), n: (s.pens.kicks || []).length } : null };
      F.push(fr);
      if (F.length > cap) { F.splice(0, F.length - cap); base += 1; }
      return fr;
    },
    /** index of last frame with t ≤ time (clamped) */
    index(time) {
      let lo = 0, hi = F.length - 1; if (hi < 0) return -1; if (time <= F[0].t) return 0; if (time >= F[hi].t) return hi;
      while (lo < hi - 1) { const m = (lo + hi) >> 1; if (F[m].t <= time) lo = m; else hi = m; } return lo;
    },
    frameAt(time) { const i = tape.index(time); return i < 0 ? null : F[i]; },
    /**
     * Interpolated view at `time`. Players: {id, side, x, y, vx, vy, odo, face} (face: engine heading, radians, or undefined). Ball: {x,y,z,vx,vy,owner}.
     * @param {number} time
     */
    sample(time, out) {
      const i = tape.index(time); if (i < 0) return null;
      const a = F[i], b = F[Math.min(F.length - 1, i + 1)], a0 = F[Math.max(0, i - 1)], b1 = F[Math.min(F.length - 1, i + 2)];
      const span = b.t - a.t || 0.1; const u = Math.max(0, Math.min(1, (time - a.t) / span));
      out = out || { players: [], ball: {} }; const pl = out.players; pl.length = a.ids.length;
      const sameB = b.ids === a.ids, sameA0 = a0.ids === a.ids, sameB1 = b1.ids === a.ids;
      for (let k = 0; k < a.ids.length; k++) {
        const id = a.ids[k]; const jb = sameB ? k : b.ids.indexOf(id), j0 = sameA0 ? k : a0.ids.indexOf(id), j1 = sameB1 ? k : b1.ids.indexOf(id);
        const p0x = a.P[k * 3], p0y = a.P[k * 3 + 1];
        const p1x = jb >= 0 ? b.P[jb * 3] : p0x, p1y = jb >= 0 ? b.P[jb * 3 + 1] : p0y;
        let pmx = j0 >= 0 ? a0.P[j0 * 3] : p0x, pmy = j0 >= 0 ? a0.P[j0 * 3 + 1] : p0y;
        let p2x = j1 >= 0 ? b1.P[j1 * 3] : p1x, p2y = j1 >= 0 ? b1.P[j1 * 3 + 1] : p1y;
        // a teleport just before or after this span (set-piece placement) must not bend the curve: clamp that neighbour
        if (Math.hypot(p0x - pmx, p0y - pmy) > 2.5) { pmx = p0x; pmy = p0y; }
        if (Math.hypot(p2x - p1x, p2y - p1y) > 2.5) { p2x = p1x; p2y = p1y; }
        const jump = Math.hypot(p1x - p0x, p1y - p0y) > 2.5;          // teleport (sub, set piece reset): no curve
        const x = jump ? (u < 0.5 ? p0x : p1x) : cr(pmx, p0x, p1x, p2x, u), y = jump ? (u < 0.5 ? p0y : p1y) : cr(pmy, p0y, p1y, p2y, u);
        const o0 = a.P[k * 3 + 2], o1 = jb >= 0 ? b.P[jb * 3 + 2] : o0;
        const q = pl[k] || (pl[k] = {});
        q.id = id; q.side = a.sides[k]; q.x = x; q.y = y; q.odo = o0 + (o1 - o0) * u;
        q.vx = jump ? 0 : crd(pmx, p0x, p1x, p2x, u) / span; q.vy = jump ? 0 : crd(pmy, p0y, p1y, p2y, u) / span;
        // engine heading, shortest way round between the two frames (undefined: old tapes, staged players)
        const h0 = a.H ? a.H[k] : NaN, h1 = jb >= 0 && b.H ? b.H[jb] : h0;
        if (h0 === h0) { let dh = h1 === h1 ? h1 - h0 : 0; dh -= Math.PI * 2 * Math.round(dh / (Math.PI * 2)); q.face = jump ? (u < 0.5 ? h0 : h0 + dh) : h0 + dh * u; } else q.face = undefined;
      }
      const B = out.ball; B.x = a.ball[0] + (b.ball[0] - a.ball[0]) * u; B.y = a.ball[1] + (b.ball[1] - a.ball[1]) * u; B.z = a.ball[2] + (b.ball[2] - a.ball[2]) * u;
      B.vx = (b.ball[0] - a.ball[0]) / span; B.vy = (b.ball[1] - a.ball[1]) / span; B.vz = (b.ball[2] - a.ball[2]) / span; B.owner = u < 0.5 ? a.owner : b.owner; B.held = u < 0.5 ? !!a.held : !!b.held;
      B.ownerA = a.owner; B.ownerB = b.owner;
      out.t = time; out.frame = a; out.next = b; out.u = u;
      return out;
    },
    /** Copy frames in [t0, t1] (for stored goal replays). */
    slice(t0, t1) { const i0 = tape.index(t0), i1 = tape.index(t1); return i0 < 0 ? [] : F.slice(i0, i1 + 1); },
    clear() { F.length = 0; odo.clear(); },
  };
  return tape;
}

/** Build a read-only tape view over stored frames (used by post-match replays). */
export function tapeFromFrames(frames) {
  const t = createTape(frames.length + 1); for (const f of frames) t.frames.push(f); return t;
}

function cr(p0, p1, p2, p3, u) { const u2 = u * u, u3 = u2 * u; return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3); }
function crd(p0, p1, p2, p3, u) { const u2 = u * u; return 0.5 * ((-p0 + p2) + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * u + 3 * (-p0 + 3 * p1 - 3 * p2 + p3) * u2); }

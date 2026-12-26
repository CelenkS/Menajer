// Team brain: where the off-ball players want to be.
//
// 1. Formation map. For every team a set of sample ball positions (team frame, x 0 = own goal) is mapped to a home position of
//    every player, separately in possession (IP) and out of possession (OOP). The samples are generated from the team's own
//    formation, slot roles, player instructions and team instructions (width, line height, compactness, mentality, focus), so
//    every formation works without hand-placed data. A query at the (smoothed) ball position interpolates the samples of the
//    Delaunay triangle around it with barycentric weights: the home spot moves continuously with the ball, never jumps.
//    (The idea is the "Delaunay triangulation formation" known from simulated-robot football; this is our own implementation.)
// 2. Team state. A phase per team (build-up / progression / final third in possession; high / mid / low block, counter-press and
//    transition out of it), the pressing triggers (back pass, poor touch, sideline trap, a carrier turned to his own goal) with a
//    minimum commitment, and the block's dynamic line offset, rate-limited so the line steps as one and never jumps.
// 3. Target commitment. Every off-ball target passes one filter (commit): a target that moved only a little is not re-issued and
//    a moved target glides there at a bounded speed (calm jobs slower than urgent ones). Decisive jobs (a run in behind, the
//    man going to the ball, a keeper's sweep, a cross runner) snap.
import { L, W, CY, clamp, hyp } from './geom.js';

/** First engine version with the team brain (older saved matches replay the frozen shape in offball-v2.js). */
export const TEAMBRAIN_V = 4;

// ───────────────────────── Delaunay triangulation + barycentric lookup ─────────────────────────
/**
 * Bowyer–Watson triangulation of a point set (small n; run once at module load).
 * @param {number[][]} pts [[x, y], ...]
 * @returns {number[][]} triangles as index triples (counter-clockwise)
 */
export function delaunay(pts) {
  const n = pts.length;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const d = Math.max(maxX - minX, maxY - minY) * 20, mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const P = pts.concat([[mx - d, my - d], [mx + d, my - d], [mx, my + d]]);
  const circ = (a, b, c) => {
    const [ax, ay] = P[a], [bx, by] = P[b], [cx, cy] = P[c];
    const D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / D, uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / D;
    return [ux, uy, (ax - ux) ** 2 + (ay - uy) ** 2];
  };
  let tris = [[n, n + 1, n + 2, ...circ(n, n + 1, n + 2)]];
  for (let i = 0; i < n; i++) {
    const [px, py] = P[i]; const bad = [], keep = [];
    // (a tiny tolerance keeps the result deterministic for co-circular points: they stay outside)
    for (const t of tris) ((px - t[3]) ** 2 + (py - t[4]) ** 2 < t[5] - 1e-9 ? bad : keep).push(t);
    const edges = new Map();
    for (const t of bad) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
      const k = a < b ? a + ',' + b : b + ',' + a; edges.set(k, edges.has(k) ? null : [a, b]);
    }
    for (const e of edges.values()) if (e) keep.push([e[0], e[1], i, ...circ(e[0], e[1], i)]);
    tris = keep;
  }
  const out = [];
  for (const t of tris) {
    if (t[0] >= n || t[1] >= n || t[2] >= n) continue;
    const [ax, ay] = pts[t[0]], [bx, by] = pts[t[1]], [cx, cy] = pts[t[2]];
    out.push((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0 ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]]);
  }
  return out;
}

/** Sample ball positions (team frame): staggered rows over the whole pitch (no four co-circular points inside a row pair). */
function samplePoints() {
  const XS = [0, 8, 16, 24, 32, 40, 47, 54, 61, 68, 75, 82, 90, 98, L];
  const YA = [0, 6, 17, 28, 40, 51, 62, W], YB = [0, 11.5, 22.5, CY, 45.5, 56.5, W];
  const pts = [];
  XS.forEach((x, i) => { for (const y of i % 2 ? YB : YA) pts.push([x, y]); });
  return pts;
}
export const SAMPLES = samplePoints();
export const TRIS = delaunay(SAMPLES);
// point location: a 1 m grid of triangle indices (the pitch is small; built once)
const GX = Math.ceil(L) + 1, GY = W + 1;
const GRID = new Int16Array(GX * GY).fill(-1);
const TRI_INV = TRIS.map(([a, b, c]) => {
  const [ax, ay] = SAMPLES[a], [bx, by] = SAMPLES[b], [cx, cy] = SAMPLES[c];
  const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  return [ax, ay, bx, by, cx, cy, det];
});
function bary(ti, x, y) {
  const [ax, ay, bx, by, cx, cy, det] = TRI_INV[ti]; void ax; void ay;
  const w0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det;
  const w1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det;
  return [w0, w1, 1 - w0 - w1];
}
for (let gx = 0; gx < GX; gx++) for (let gy = 0; gy < GY; gy++) {
  const x = Math.min(gx, L), y = Math.min(gy, W); let best = -1, bm = -Infinity;
  for (let t = 0; t < TRIS.length; t++) { const w = bary(t, x, y); const mn = Math.min(w[0], w[1], w[2]); if (mn > bm) { bm = mn; best = t; } if (mn >= -1e-9) break; }
  GRID[gx * GY + gy] = best;
}
/**
 * Triangle and barycentric weights for a ball position (team frame); points off the pitch are clamped onto it.
 * @returns {{t:number[], w:number[]}}
 */
export function locate(x, y) {
  x = clamp(x, 0, L); y = clamp(y, 0, W);
  const gx = Math.floor(x), gy = Math.floor(y);
  // the grid cell's triangle is checked first, then its neighbours (the cell may straddle an edge)
  let best = -1, bm = -Infinity, bw = null;
  for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const t = GRID[Math.min(GX - 1, gx + ox) * GY + Math.min(GY - 1, gy + oy)]; if (t < 0) continue;
    const w = bary(t, x, y); const mn = Math.min(w[0], w[1], w[2]);
    if (mn > bm) { bm = mn; best = t; bw = w; } if (mn >= -1e-9) break;
  }
  if (bm < -1e-6) for (let t = 0; t < TRIS.length; t++) { const w = bary(t, x, y); const mn = Math.min(w[0], w[1], w[2]); if (mn > bm) { bm = mn; best = t; bw = w; } if (mn >= -1e-9) break; }
  const w = bw.map((v) => Math.max(0, v)); const s = w[0] + w[1] + w[2] || 1;
  return { t: TRIS[best], w: [w[0] / s, w[1] / s, w[2] / s] };
}

// ───────────────────────── formation map ─────────────────────────
/** Team-level channels stored with the players: IP back / front of the shape, OOP line / front of the block. */
const CH = ['ipBack', 'ipFront', 'line', 'oFront'];

/**
 * Static in-possession home spot of one player for a ball position (team frame). The shape is the team's band from `back` to
 * `front`, each slot at its depth `d` and lateral `l` (× half width), then the role's static movement: push/drop, width,
 * inside (half-space), attacking full-backs level with the ball, channel runners, tuck roles, rest defence, the poacher.
 */
function ipHome(p, P, k, bx, by, team) {
  const sd = p.sdI || p.sd, rp = p.rp;
  const mAtk = P.m * k.mAtk;
  const { back, front, halfW, shift, hbOn } = team;
  if (p.isGK) return [rp.gkHigh ? clamp(back - 14, 6, 30) : rp.keeper ? clamp(back - 22, 4, 22) : clamp(back - 28, 3, 12), CY + (by - CY) * 0.15];
  const d = sd.g === 'WM' ? Math.max(sd.d, 0.7) : sd.d;
  let ax = back + d * (front - back);
  ax += (rp.push + (P.push > 0 ? P.push * 0.3 : 3 * Math.min(0, mAtk))) * (0.35 + 0.65 * clamp(bx / 70, 0, 1));
  ax -= rp.drop;
  let l = sd.g === 'ST' && Math.abs(sd.l) > 0.1 ? sd.l * 1.8 : sd.l;
  if (hbOn && !rp.legacy) { if (sd.g === 'CB' && !rp.wideCB) l = clamp(l * 1.6 + Math.sign(l || (p.si % 2 ? 1 : -1)) * 0.12, -0.9, 0.9); if (sd.g === 'FB' || sd.g === 'WB') ax += 4; }
  if (rp.width > 0) l = l + (Math.sign(l || 1) - l) * rp.width * 0.55; else if (rp.width < 0) l = l * (1 + rp.width * 0.6);
  if (rp.inside && bx > 35) l *= 1 - (0.3 + 0.35 * clamp((bx - 35) / 35, 0, 1)) * rp.inside;
  if (rp.high && !rp.tuck && bx > 55 && (sd.g === 'FB' || sd.g === 'WB')) ax = Math.max(ax, bx - 6 + (rp.push || 0) * 0.3);
  let ay = CY + l * halfW + shift;
  if (rp.channels) ay = CY + Math.sign(l || (p.si % 2 ? 1 : -1)) * 13;
  if (rp.tuck) {
    const tk = rp.tuck;
    if (tk.legacy) { ax = Math.max(ax, back + 10); ay = CY + sd.l * 10; }
    else if (tk.when === 'all' || (tk.when === 'build' ? bx < 62 : bx >= 50)) { ax = back + tk.d * (front - back) + (tk.d > 0.6 ? (rp.push || 0) * 0.5 : 0); ay = CY + Math.sign(sd.l) * tk.l * halfW + shift * 0.5; }
  }
  // balance: with the ball out wide, the far full-back of a rest-defence role tucks in towards the centre-backs
  if ((sd.g === 'FB' || sd.g === 'WB') && Math.abs(by - CY) > 14 && Math.sign(sd.l) === -Math.sign(by - CY) && !rp.tuck) {
    const rest0 = clamp(rp.rest + P.restBias, 0, 1);
    ay = CY + (ay - CY) * (1 - k.bal * rest0 * clamp((Math.abs(by - CY) - 14) / 12, 0, 1));
  }
  const rest = clamp(rp.rest + P.restBias + 0.25 * Math.max(0, -mAtk), 0, 1);
  if (rest > 0.5) ax = Math.min(ax, Math.max(bx - 8 - 8 * rest, 12));
  if (rp.box && bx > 62) { ax = Math.max(ax, L - 10 - 4 * clamp((88 - bx) / 26, 0, 1)); ay = CY + (ay - CY) * 0.35; }
  return [ax, ay];
}

/**
 * Static out-of-possession home spot (team frame, x 0 = own goal): the back line at `line`, the block's front at `front`,
 * the midfield band dropped in front of the back line, wing-backs into a back five near our box, the centre-back pair kept
 * close, the far full-back tucked in (weak-side cover), and the role's depth / narrowness / cover.
 */
function oopHome(p, P, k, bx, by, team) {
  const sd = p.sd, ro = p.rpO && !p.rpO.legacy ? p.rpO : null;
  const { line, front, halfW, shift, nCB } = team;
  if (p.isGK) return [clamp(1 + hyp(bx, by - CY) * 0.06, 1, 5), CY];
  let dD = ro && ro.band != null ? ro.band : sd.d >= 0.4 && sd.d < 0.65 ? 0.33 + (sd.d - 0.4) * 0.6 : sd.d;
  if (sd.g === 'WB' && dD > 0.12 && !(ro && ro.band != null)) dD += (0.03 - dD) * clamp((70 - bx) / 25, 0, 1) * (ro && ro.step > 0 ? 0.7 : 1);
  let ax = line + Math.max(0, dD) * (front - line);
  const ballSide = Math.sign(by - CY), wide = Math.abs(by - CY);
  let l0 = sd.l * (sd.g === 'CB' && nCB === 2 ? k.cbW : 1);
  if ((sd.g === 'FB' || sd.g === 'WB') && wide > 12 && Math.sign(sd.l) === -ballSide) l0 *= 1 - k.tuck * clamp((wide - 12) / 10, 0, 1);
  // (a weak-side wide midfielder tucking in as well was tried: it left the flank open and raised crosses and corners by 4-9%)
  let ay = CY + l0 * halfW + shift * (ro ? ro.shiftMul : 1);
  if (ro) {
    ax += ro.depth; if (ro.narrow) ay = CY + (ay - CY) * (1 - 0.35 * ro.narrow);
    if (ro.cover > 0 && bx > 50) ax = Math.min(ax, line - 3 * ro.cover);
  }
  return [ax, ay];
}

/** Team-level shape numbers of both phases for a ball position (team frame). */
function teamShape(T, P, k, bx, by) {
  // in possession: the back line follows the ball up at 0.8 of its travel, the front stays 28+ m ahead
  const back = clamp(0.8 * bx - 15 + P.push * 0.6, 12, 58);
  const front = clamp(Math.max(bx + 12 + P.push * 0.4, back + 28), 30, L - 8);
  const halfW = clamp(30 * P.width * (P.focus === 'centre' ? 0.88 : 1), 20, 33.5);
  const shift = clamp((by - CY) * 0.18, -6, 6) + (P.focus === 'left' ? -3 : P.focus === 'right' ? 3 : 0);
  const hbOn = bx < 62 && T.xi.some((q) => !q.off && q.rp && q.rp.wideCB);
  // out of possession: the line height from the tactic, never upfield of the ball, dropping to the box edge near our goal
  let line = P.lineX + k.line; if (bx > 60) line += (bx - 60) * 0.25;
  line = Math.max(line, P.lineMin);
  line = clamp(Math.min(line, Math.abs(by - CY) > 18 ? Math.max(bx - 6, 6) : bx - 6), 3, 52);
  if (bx < 40) line = Math.min(line, Math.max(bx - 6 - k.lDrop * clamp((40 - bx) / 15, 0, 1), 12));
  if (bx < 34 && Math.abs(by - CY) > 14) line = Math.min(line, Math.max(6, 6 + 0.45 * bx));
  const dmk = Math.max(0, -P.m) * k.defMent;
  const depth = clamp((bx * 0.62 + 6) * k.depth * (1 - 0.2 * dmk), 13 - 2 * dmk, 34);
  const oFront = clamp(Math.min(P.frontX, line + depth), line + 12, 80);
  const oHalfW = 34 * P.dwidth;
  const oShift = clamp((by - CY) * k.shf, -k.shc, k.shc);
  const nCB = T.xi.filter((q) => !q.off && q.sd && q.sd.g === 'CB').length;
  return { ip: { back, front, halfW, shift, hbOn }, oop: { line, front: oFront, halfW: oHalfW, shift: oShift, nCB } };
}

/** Engine knobs the map reads (match calibration constants). */
function knobs(m) {
  return { mAtk: m.kMentAtk ?? 0, line: (m.kLine || 0) + tb(m).LADJ, lDrop: m.kLDrop ?? 0, defMent: m.kDefMent || 0, depth: m.kDepth ?? 1, shf: m.kShf ?? 0.6, shc: m.kShc ?? 16,
    cbW: m.kCbW ?? 0.72, tuck: m.kTuck ?? 0.3, bal: tb(m).BAL };
}

/**
 * Team-brain knobs (calibration: a match's `tune` option overrides them by key, like the engine's TUNE).
 * BAL weak-side balance in possession (share a far rest-defence full-back tucks in towards the centre-backs), TBI/TBO transition blend seconds after winning / losing
 * the ball, PRST press-trigger threshold (tactic intensity × cue clarity), PRSH press commitment (s), LINEV top speed of the
 * block's dynamic line offset (m/s), HYSTU urgent-job hysteresis (m), TGVU top glide speed of an urgent target (m/s), PINS how far
 * short of the last defender a centre-forward pins the centre-backs in the progression phase (m), PRSK presser keeps his job (m
 * head start), BOXK box marker keeps his man (m head start), MSPOT goal-side marking spot (markSpot) on/off, PTRIG team press
 * triggers on/off, LHOLD back-line zone targets step with the line (urgent hysteresis and glide), LADJ out-of-possession line
 * height on top of the engine's LINE (m). Calibrated against main 148a41b (200 matches): PINS 2, LHOLD 1, LADJ 1 keep corners,
 * crosses and offsides within 5% of the pre-team-brain shape.
 */
export const TB = { BAL: 0.15, TBI: 0.8, TBO: 0.6, PRST: 0.85, PRSH: 1.5, LINEV: 4, HYSTU: 0.6, TGVU: 7.2, PINS: 2, PRSK: 3, BOXK: 4, MSPOT: 1, PTRIG: 1, LHOLD: 1, LADJ: 1 };
/** Knobs of a match (cached). */
export function tb(m) { return m._tb || (m._tb = { ...TB, ...(m.o && m.o.tune ? m.o.tune : {}) }); }

/**
 * Build (or reuse) the formation map of a team. Rebuilt when the tactic parameters, a player's role parameters or the line-up
 * change (substitution, tactic change, red card).
 */
export function formationMap(m, T) {
  const xi = T.xi;
  const F = T.fmap;
  if (F && F.P === T.P && F.n === xi.length && xi.every((p, i) => F.ids[i] === p.id && F.rps[i] === p.rp && F.off[i] === !!p.off && F.sd[i] === p.sd)) return F;
  const P = T.P, k = knobs(m), nS = SAMPLES.length, nP = xi.length;
  const ip = new Float32Array(nS * nP * 2), oop = new Float32Array(nS * nP * 2), ch = new Float32Array(nS * CH.length);
  for (let s = 0; s < nS; s++) {
    const [bx, by] = SAMPLES[s]; const sh = teamShape(T, P, k, bx, by);
    ch[s * CH.length] = sh.ip.back; ch[s * CH.length + 1] = sh.ip.front; ch[s * CH.length + 2] = sh.oop.line; ch[s * CH.length + 3] = sh.oop.front;
    for (let i = 0; i < nP; i++) {
      const p = xi[i]; if (p.off || !p.sd) continue;
      const a = ipHome(p, P, k, bx, by, sh.ip), o = oopHome(p, P, k, bx, by, sh.oop);
      const j = (s * nP + i) * 2; ip[j] = a[0]; ip[j + 1] = a[1]; oop[j] = o[0]; oop[j + 1] = o[1];
    }
  }
  T.fmap = { P, n: nP, ids: xi.map((p) => p.id), rps: xi.map((p) => p.rp), off: xi.map((p) => !!p.off), sd: xi.map((p) => p.sd), ip, oop, ch, nP };
  return T.fmap;
}

/**
 * Query the map at a ball position (team frame). Returns a reader: home(i, 'ip'|'oop') → [x, y] for xi index i, plus the team
 * channels (ipBack, ipFront, line, oFront).
 */
export function queryMap(F, bx, by) {
  const { t, w } = locate(bx, by); const nP = F.nP, C = CH.length;
  // all home spots of the team at once (4 numbers per player), read back through ip(i) / oop(i)
  const H = F.q || (F.q = new Float64Array(nP * 4));
  const j0 = t[0] * nP * 2, j1 = t[1] * nP * 2, j2 = t[2] * nP * 2;
  for (let k = 0; k < nP * 2; k++) {
    H[k] = w[0] * F.ip[j0 + k] + w[1] * F.ip[j1 + k] + w[2] * F.ip[j2 + k];
    H[nP * 2 + k] = w[0] * F.oop[j0 + k] + w[1] * F.oop[j1 + k] + w[2] * F.oop[j2 + k];
  }
  const chv = (c) => w[0] * F.ch[t[0] * C + c] + w[1] * F.ch[t[1] * C + c] + w[2] * F.ch[t[2] * C + c];
  return {
    ip: (i) => [H[i * 2], H[i * 2 + 1]],
    oop: (i) => [H[nP * 2 + i * 2], H[nP * 2 + i * 2 + 1]],
    ipBack: chv(0), ipFront: chv(1), line: chv(2), oFront: chv(3),
  };
}

/**
 * Average static shape of a tactic over the pitch (for tests and the analysis view): mean depth and mean width of the outfield
 * players, in and out of possession, with the ball sampled over its own half and the opponents'.
 */
export function shapeSummary(m, T) {
  const F = formationMap(m, T); const out = { ip: { x: 0, w: 0 }, oop: { x: 0, w: 0 } }; let n = 0;
  for (let s = 0; s < SAMPLES.length; s++) {
    const [bx, by] = SAMPLES[s]; if (bx < 16 || bx > 90) continue;
    const q = queryMap(F, bx, by); n++;
    for (const ph of ['ip', 'oop']) {
      let sx = 0, ys = []; T.xi.forEach((p, i) => { if (p.off || p.isGK) return; const [x, y] = q[ph](i); sx += x; ys.push(y); });
      out[ph].x += sx / ys.length; out[ph].w += Math.max(...ys) - Math.min(...ys);
    }
  }
  for (const ph of ['ip', 'oop']) { out[ph].x /= n; out[ph].w /= n; }
  return out;
}

// ───────────────────────── team state ─────────────────────────
/** Phase names (Turkish labels for the analysis overlay). */
export const PHASES = { build: 'Oyun kurma', prog: 'İlerleme', final: 'Son üçlük', counter: 'Kontra', trans: 'Geçiş',
  high: 'Önde blok', mid: 'Orta blok', low: 'Geride blok', cpress: 'Karşı pres', recover: 'Geri dönüş' };

/**
 * Update a team's state (once per off-ball update of that team): phase with hysteresis, press triggers with a minimum commitment,
 * the transition blend (0 → 1 over a second after possession changes) and the rate-limited dynamic line offset.
 * @param {any} m match @param {any} T team @param {any} c team context (brain.teamContext)
 */
export function teamState(m, T, c) {
  const S = T.tb ||= { phase: 'mid', since: 0, press: 0, pressWhy: '', pressUntil: -9, lineAdj: 0, lineT: -9, possT: -9, inPoss: null };
  const now = m.clock;
  if (S.inPoss !== c.inPoss) { S.inPoss = c.inPoss; S.possT = now; }
  const age = now - S.possT;
  // transition blend: the home spot slides from the old phase's map to the new one (instead of switching in one update)
  S.blend = clamp(age / (c.inPoss ? tb(m).TBI : tb(m).TBO), 0, 1);
  let ph;
  const bx = c.sbx;
  if (c.inPoss) ph = T.counterUntil > now ? 'counter' : age < 2 ? 'trans' : bx < 35 - (S.phase === 'prog' ? 3 : 0) ? 'build' : bx > 70 - (S.phase === 'final' ? 4 : 0) ? 'final' : 'prog';
  else if (T.cpressUntil > now) ph = 'cpress';
  else if (age < 2.5 && m.poss !== T.side) ph = 'recover';
  else {
    const h = S.phase === 'high' ? -3 : 0, lo = S.phase === 'low' ? 3 : 0;
    ph = bx > 62 + h ? 'high' : bx < 35 + lo ? 'low' : 'mid';
  }
  if (ph !== S.phase) { S.phase = ph; S.since = now; }
  return S;
}

/**
 * Pressing triggers on the opposing carrier (team frame of the defending side, x 0 = own goal). Returns the trigger name or ''.
 * back: the ball was just played backwards to him; touch: a heavy first touch / he is still settling the ball facing away;
 * line: he is trapped on the touchline with two of ours close; turned: he faces his own goal.
 */
export function pressTrigger(m, T, carrier, bd, backward) {
  if (!carrier) {
    // a heavy touch spilled the ball near its receiver: the nearest men jump on it
    const b = m.ball; return b.loose && !b.flight && b.last && b.last.side !== T.side && (b.looseT ?? 9) < 0.8 ? 'touch' : '';
  }
  const lp = m.lastPass;
  if (lp && lp.to === carrier && lp.by && lp.by.side === carrier.side && m.clock - lp.t < 1.2 && lp.fx != null) {
    const back = (carrier.x - lp.fx) * m.dirOf(carrier.side); if (back < -4) return 'back';
  }
  if (backward) return 'turned';
  const got = m.clock - (carrier.gotAt ?? -9);
  if (got < 0.7 && carrier.e && carrier.e.fir < 0.45 && hyp(carrier.vx, carrier.vy) < 2) return 'touch';
  const cy = m.tf(T.side, carrier.x, carrier.y)[1];
  if (Math.min(cy, W - cy) < 7 && bd > 30) {
    let n = 0; for (const q of T.xi) if (!q.off && hyp(q.x - carrier.x, q.y - carrier.y) < 12) n++;
    if (n >= 2) return 'line';
  }
  return '';
}

/**
 * Press decision with commitment: a trigger switches the team's press on for at least `hold` seconds (no on/off flicker between
 * two updates); the press intensity from the tactic decides how readily a trigger is acted on.
 */
export function pressState(m, T, S, trig) {
  const P = T.P; const t = m.clock;
  if (trig) {
    // intensity: pressing tactic and trigger setting (a passive side reacts only to the clearest cues)
    const want = (P.pressRate || 1) * (1 + 0.35 * (P.trigPress || 0));
    const clear = trig === 'turned' || trig === 'touch' ? 1 : trig === 'back' ? 0.9 : 0.75;
    if (want * clear >= tb(m).PRST && S.pressUntil < t) { S.pressUntil = t + tb(m).PRSH; S.pressWhy = trig; }
  }
  S.press = S.pressUntil > t ? 1 : 0;
  return S.press;
}

/** Rate-limited dynamic line offset (metres): the block steps up or drops as one, at most `v` m/s. */
export function lineOffset(m, S, want) {
  const dt = clamp(m.clock - S.lineT, 0, 1); S.lineT = m.clock;
  const v = tb(m).LINEV;
  S.lineAdj += clamp(want - S.lineAdj, -v * dt, v * dt);
  return S.lineAdj;
}

// ───────────────────────── man-marking position ─────────────────────────
/**
 * Marking spot against an opponent at (qa, qy) (defending frame, x 0 = own goal): goal-side on the line from him to a point
 * between our goal and the ball, closer to him near the ball and near our goal (RoboCup-style mark positioning).
 */
export function markSpot(qa, qy, bd, by) {
  const gx = -qa * 0.75 + (bd - qa) * 0.25, gy = (CY - qy) * 0.75 + (by - qy) * 0.25; const gn = hyp(gx, gy) || 1;
  const db = hyp(bd - qa, by - qy);
  const dist = clamp(1.2 + 0.05 * db + 0.02 * Math.max(0, qa - 20), 1.4, 3.2);
  return [qa + gx / gn * dist, qy + gy / gn * dist];
}

// ───────────────────────── target commitment ─────────────────────────
/**
 * Commit filter for an off-ball target (world frame). `snap` jobs take the fresh spot; otherwise a target that moved less than
 * the hysteresis is not re-issued and a moved target glides there at a bounded speed (calm `vC`, urgent `vU` m/s).
 */
export function commit(m, p, x, y, urg, snap) {
  const t = m.clock; const dt = t - (p.stT ?? -9); p.stT = t;
  // a loose ball: the engine sends the two nearest of each side after it every tick (to where the ball will be in half a
  // second); the team brain does not pull them back to a shape spot in between (that flip-flopped their target every update)
  const b = m.ball;
  if (b.loose && !b.owner && !b.flight && m.phase === 'play' && Math.abs(p.tx - clamp(b.x + b.vx * 0.5, 0, L)) < 0.01 && Math.abs(p.ty - clamp(b.y + b.vy * 0.5, 0, W)) < 0.01) return;
  if ((snap && snap !== 'line') || m.phase !== 'play' || p.cmtX == null || dt > 1) { p.cmtX = x; p.cmtY = y; p.cmtT = t; p.tx = x; p.ty = y; p.urg = urg; return; }
  // the engine moved his target meanwhile (a ball to chase, a pass to meet, a cut-out): the glide starts from there
  if (p.tx !== p.cmtX || p.ty !== p.cmtY) { p.cmtX = p.tx; p.cmtY = p.ty; p.cmtT = t - 9; }
  const dx = x - p.cmtX, dy = y - p.cmtY, dn = hyp(dx, dy);
  const calm = urg < 0.8 && snap !== 'line';
  const h = calm ? m.kHyst ?? 1.5 : tb(m).HYSTU;
  if (dn < h * (0.6 + 0.4 * Math.min(1, hyp(p.x - x, p.y - y) / 8)) && t - p.cmtT < 3) { p.tx = p.cmtX; p.ty = p.cmtY; p.urg = urg; return; }
  const cap = (calm ? m.kTgv ?? 5 : tb(m).TGVU) * Math.max(0.05, dt);
  if (dn > cap) { x = p.cmtX + dx / dn * cap; y = p.cmtY + dy / dn * cap; }
  p.cmtX = x; p.cmtY = y; p.cmtT = t; p.tx = x; p.ty = y; p.urg = urg;
}

/**
 * Engine events → sprite animation clips.
 *
 * Because the renderer plays the engine tape a little behind the simulation, every clip is known in advance and can
 * be aligned so the CONTACT frame lands exactly on the event time (the moment the engine releases the ball):
 *   t0 = e.t − contact·dur.   A clip is a pure function of time → replays and scrubbing re-animate identically.
 *
 * Clip: { pid, anim, t0, dur, contact, face:[dx,dy]|null, hold:number, after:string|null, afterDur, soft, pri, k }
 *   hold   seconds the last frame is held after dur (lying after a dive/slide)
 *   after  follow-up clip (e.g. 'getup')
 *   soft   only shown while the player is (nearly) stationary (celebrations while running stay a run)
 * @module render/anim
 */

/** Per-anim timing. contact = fraction of dur where the foot/head meets the ball. */
export const CLIP = {
  pass: { dur: 0.42, contact: 0.5 },
  shot: { dur: 0.9, contact: 0.45 },
  shot_place: { dur: 0.75, contact: 0.5 },
  volley: { dur: 0.85, contact: 0.45 },
  cross: { dur: 0.8, contact: 0.45 },
  longpass: { anim: 'shot', dur: 0.72, contact: 0.45 },
  header: { dur: 0.8, contact: 0.55 },
  header_clear: { dur: 0.8, contact: 0.55 },
  header_dive: { dur: 0.7, contact: 0.45, hold: 0.35, after: 'getup', afterDur: 0.6 },
  tackle: { dur: 0.5, contact: 0.5 },
  slide: { dur: 0.7, contact: 0.45, hold: 0.45, after: 'getup', afterDur: 0.55 },
  stumble: { dur: 0.5, contact: 0 },
  fall: { dur: 0.25, contact: 0, hold: 1.1, after: 'getup', afterDur: 0.6 },
  def_beaten: { dur: 0.85, contact: 0.2 },
  throwin: { dur: 0.9, contact: 0.62 },
  gkthrow: { dur: 0.7, contact: 0.6 },
  gkkick: { anim: 'shot', dur: 0.9, contact: 0.45 },
  gkcatch: { dur: 0.45, contact: 0.55 },
  dive: { dur: 0.6, contact: 0.55, hold: 0.7, after: 'getup', afterDur: 0.55 },
  tip: { dur: 0.55, contact: 0.6, hold: 0.6, after: 'getup', afterDur: 0.55 },
  parry: { anim: 'gkcatch', dur: 0.4, contact: 0.6 },
  gk_ready: { dur: 0.5, contact: 0.5 },
  gk_punch: { dur: 0.5, contact: 0.6 },
  gk_claim: { dur: 0.55, contact: 0.65 },
  gk_smother: { dur: 0.5, contact: 0.45, hold: 0.8, after: 'getup', afterDur: 0.55 },
  gk_roll: { dur: 0.7, contact: 0.62 },
  celeb: { dur: 4, contact: 0, loop: true },
  kneeslide: { dur: 1.3, contact: 0 },
  skill_stepover: { dur: 1.0, contact: 0.62 },
  skill_roulette: { dur: 1.05, contact: 0.6 },
  skill_elastico: { dur: 0.8, contact: 0.6 },
  skill_nutmeg: { dur: 0.8, contact: 0.55 },
  skill_heel: { dur: 0.7, contact: 0.55 },
  skill_rabona: { dur: 0.8, contact: 0.6 },
  skill_feint: { dur: 0.85, contact: 0.6 },
};
export const SKILL_NAMES = { stepover: 'Makas', roulette: 'Ruleta', elastico: 'Elastico', nutmeg: 'Bacak arası', heel: 'Topuk pası', rabona: 'Rabona', feint: 'Vücut çalımı' };

/**
 * Which strike a shot is drawn with (pure): a header (a diving one for a ball below ~0.9 m), a volley for a ball met in
 * the air, a placed side-foot finish from close range when it is not hit hard, otherwise a driven shot.
 * @param {{header?:boolean, z?:number|null, dist?:number, power?:number, pen?:boolean, fk?:boolean}} o z = ball height as he meets it
 */
export function shotAnim(o) {
  const z = o.z || 0;
  if (o.header) return o.z != null && z < 0.9 ? 'header_dive' : 'header';
  if (o.pen || o.fk) return 'shot';
  if (z > 0.45) return 'volley';
  if ((o.dist ?? 20) < 12.5 && (o.power ?? 0.6) < 0.8) return 'shot_place';
  return 'shot';
}

/**
 * Goalkeeper save style from an engine save event (pure). Engine may send e.kind; otherwise inferred.
 * @param {{kind?:string, catch?:boolean, dive?:string|null, z?:number}} e @returns {'catch'|'parry'|'tip'|'smother'}
 */
export function gkSaveKind(e) {
  if (e.kind === 'catch' || e.kind === 'parry' || e.kind === 'tip' || e.kind === 'smother') return e.kind;
  if (e.catch) return 'catch'; if (e.dive && (e.z || 0) > 1.7) return 'tip'; return 'parry';
}
/** Which atlas animation a dive uses, by save height (z metres). Pure; `has` checks the atlas. */
export function diveAnim(kind, dv, z, has) {
  const s = dv < 0 ? 'N' : 'S';
  if (kind === 'tip' && has('tip' + s)) return 'tip' + s;
  if (z > 1.55 && has('diveH' + s)) return 'diveH' + s;
  if (z < 0.5 && has('diveL' + s)) return 'diveL' + s;
  return 'dive' + s;
}

// ---------------- keeper saves (round 5) ----------------
// Keeper save sprites are baked in the keeper's OWN body frame for all five view directions: `gkdM` + 'L'|'R' is a
// mid-height dive to HIS left|right. The renderer gives the keeper his real facing (towards the play, perpendicular to
// the goal line) and the dive always runs along the goal line, in any camera. World axes are left-handed (x right,
// y towards the near touchline, z up), so the left of a facing (fx, fy) is (fy, −fx).

/** Base sprite names by save style; sided ones get 'L'|'R' appended. */
const GK_BASE = { mid: 'gkdM', low: 'gkdL', high: 'gkdH', tip: 'gktip', block: 'gkblk' };
/** Hand reach from the pelvis at the contact, per style (metres): the body travels the rest of the way. */
const GK_REACH = { mid: 1.2, low: 0.95, high: 1.3, tip: 1.4, block: 0.7 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Smoothstep easing (0..1). */
export const ease = (u) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

/** 'L' if the world direction (lx, ly) is to the keeper's left for his facing (fx, fy), else 'R'. Pure. */
export function gkSide(fx, fy, lx, ly) { return fy * lx - fx * ly > 0 ? 'L' : 'R'; }

/**
 * How the keeper deals with the shot (pure):
 *   'smother' forward onto the ball · 'spread' one-on-one star block · 'block' near-post step and block ·
 *   'chest' standing catch · 'parry' standing parry · 'claim' high catch · 'punch' · 'low'|'mid'|'high'|'tip' dives.
 * @param {{kind?:string, catch?:boolean, gd?:string|null, lat:number, z:number, nearPost?:boolean}} o lat = |ball − keeper| along the goal line (m)
 */
export function saveStyle(o) {
  const kind = o.kind || (o.catch ? 'catch' : 'parry'); const z = o.z ?? 1; const lat = Math.abs(o.lat || 0);
  if (o.gd === 'smother' || kind === 'smother') return o.catch ? 'smother' : 'spread';
  if (o.nearPost && lat < 2.4 && z < 1.6) return 'block';
  if (lat < 0.9 || o.gd === 'stand') {
    if (z >= 1.75) return o.catch ? 'claim' : 'punch';
    return o.catch ? 'chest' : 'parry';
  }
  if (z < 0.55) return 'low';
  if (z > 1.5) return kind === 'tip' ? 'tip' : 'high';
  return kind === 'tip' && z > 1.2 ? 'tip' : 'mid';
}

/**
 * Timeline of a keeper save (pure, seconds). ts = the strike, tc = the contact.
 *   hop: small set hop that lands as the shooter strikes · push: push-off · land: on the turf · up: back on his feet
 * Reaction is ~0.12 s after the strike (reflex 0.04 s on a point-blank shot); the push-off is at most 0.45 s before the contact.
 */
export function gkTimeline(ts, tc, style) {
  const fl = Math.max(0.05, tc - ts); const react = fl < 0.3 ? 0.04 : 0.12;
  const push = Math.max(ts + react, tc - (style === 'block' ? 0.3 : style === 'low' ? 0.34 : 0.45));
  const post = style === 'block' ? 0.25 : 0.36; const lie = style === 'block' ? 0.3 : 0.3; const up = style === 'block' ? 0.4 : 0.6;   // short time on the turf: up again with the ball
  return { hop0: ts - 0.26, hop1: ts, push, tc, land: tc + post, rise: tc + post + lie, end: tc + post + lie + up };
}

/** Atlas animation for a clip query result (sided keeper sprites, legacy dives, aliases). Pure; `has` checks the atlas. */
/**
 * Cross-fade key of a drawn animation: a new key starts a short blend from the last frame. A one-shot clip carries its
 * own key, so sprite swaps inside one clip (a diving catch switching to its landing frames) do not blend.
 * @param {string} anim sprite animation @param {boolean} oneShot @param {{key?:string}|null} clip
 */
export function fadeKey(anim, oneShot, clip) { return oneShot && clip && clip.key ? 'c:' + clip.key : anim; }

/** 2D sprite stand-ins for the 3D-only strikes, and the contact fraction the sprite sheets were drawn with. */
const SPRITE_ALIAS = { shot_place: 'shot', volley: 'shot', cross: 'shot', header_clear: 'header', header_dive: 'header' };
const SPRITE_CONTACT = { shot: 0.55, header: 0.5 };
/**
 * Clip phase for the 2D sprite sheets (pure): the 3D strikes have their contact earlier in a longer clip (a longer
 * follow-through), the sheets keep theirs, so the phase is re-mapped to put the sheet's contact frame on the contact.
 * @param {{anim:string, phase:number, cf?:number}|null} q
 */
export function spritePhase(q) {
  if (!q) return 0; const base = SPRITE_ALIAS[q.anim] || q.anim; const sc = SPRITE_CONTACT[base]; const c = q.cf;
  if (sc == null || c == null || Math.abs(c - sc) < 1e-3) return q.phase; const u = q.phase;
  return u <= c ? u * sc / c : sc + (u - c) * (1 - sc) / (1 - c);
}
export function spriteAnim(q, has) {
  if (!q) return 'idle';
  if (SPRITE_ALIAS[q.anim] && !has(q.anim)) return SPRITE_ALIAS[q.anim];
  if (q.side) { const a = q.anim + q.side; if (has(a)) return a; const legacy = q.anim === 'gkdL' ? 0.3 : q.anim === 'gkdH' || q.anim === 'gktip' ? 1.9 : 1; return /^gkd|^gktip/.test(q.anim) ? diveAnim('dive', q.dv || 1, legacy, has) : 'gk_ready'; }
  if (q.anim === 'dive' || q.anim === 'tip') return diveAnim(q.anim, q.dv || 1, q.z != null ? q.z : 1, has);
  return q.anim;
}

/**
 * What the tape says happened at a save (pure). The engine's save event only names the goal-mouth target; the ball
 * actually meets the keeper somewhere else (in front of the line, lower, often much closer to him), and after a parry it
 * leaves along a path the engine picks. Reading the recorded frames keeps the keeper's hands, the drawn ball and the
 * outcome in agreement.
 *   type: 'catch' | 'smother' | 'punch' | 'over' (tipped over the bar) | 'round' (pushed round the post) | 'rebound' (parried back into play)
 *   cy, cz: contact point along the goal line and the height the ball is drawn at (cz ≥ the tape height: a ball aimed
 *   high is drawn reaching the keeper high, see ballFix); zT: tape height at the contact; lat = cy − keeper y;
 *   side: ±1 along world y the keeper goes (contact side, or for a ball straight at him the side it is pushed to);
 *   defl: ball displacement over ~0.2 s after the contact (world metres), null when held.
 * @param {{gk:number[], at:number[], pre?:number[]|null, pre2?:number[]|null, post?:number[][], held?:boolean, owned?:boolean,
 *   to?:string, k?:string, gz?:number, smother?:boolean}} o frames are [x, y, z]; at = the tape frame at the event,
 *   pre/pre2 the one and two before (a held ball is already in the hands at `at`: the contact is extrapolated from them)
 */
export function readSave(o) {
  const held = !!(o.held || o.owned); let c = o.at;
  if (held && o.pre) {
    // a held ball is already in his hands on the event frame: the contact is where its last flight path passes closest
    // to him (the path is the two recorded frames before, run on 0.6 of a frame)
    const p2 = o.pre2 || o.pre; const e = [o.pre[0] + (o.pre[0] - p2[0]) * 0.6, o.pre[1] + (o.pre[1] - p2[1]) * 0.6, Math.max(0, o.pre[2] + (o.pre[2] - p2[2]) * 0.6)];
    let best = e, bd = Infinity;
    for (const [a, b] of [[p2, o.pre], [o.pre, e]]) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      const u = L2 > 1e-6 ? clamp(((o.gk[0] - a[0]) * dx + (o.gk[1] - a[1]) * dy) / L2, 0, 1) : 0; const q = [a[0] + dx * u, a[1] + dy * u, a[2] + (b[2] - a[2]) * u];
      const d = Math.hypot(q[0] - o.gk[0], q[1] - o.gk[1]); if (d < bd) { bd = d; best = q; } }
    c = best;
  }
  const zT = Math.max(0, c[2]); const gz = o.gz != null ? o.gz : zT;
  const smother = !!o.smother || o.k === 'smother';
  const cz = smother && held ? Math.min(zT, 0.4) : clamp(Math.max(zT, 0.85 * gz), 0.1, 2.3);
  const lat = c[1] - o.gk[1];
  const post = held ? [] : (o.post || []); const q = post.length ? post[Math.min(1, post.length - 1)] : null;
  const defl = q ? [q[0] - c[0], q[1] - c[1], q[2] - c[2]] : null;
  const rise = post.reduce((m, f) => Math.max(m, f[2] - c[2]), 0);
  let type;
  if (held) type = smother ? 'smother' : 'catch';
  else if (o.k === 'punch') type = 'punch';
  else if (o.to === 'corner') type = o.k === 'tip' || rise > 0.45 || gz > 1.75 ? 'over' : 'round';
  else type = 'rebound';
  let side = Math.sign(lat) || 1;
  if (Math.abs(lat) < 0.5 && defl && Math.abs(defl[1]) > 0.25) side = Math.sign(defl[1]);
  return { type, cx: c[0], cy: c[1], cz, zT, lat, side, defl };
}

/**
 * Extra height added to the drawn ball around a save (pure; see readSave): ramps in over the last 0.4 s of the flight so
 * the ball reaches the keeper at the height it was struck at, then fades out after the contact; a ball tipped over is
 * drawn clearing the bar (≥ 2.75 m) on its way behind the goal. 0 outside [ts, tc + 1.1].
 * @param {{ts:number, tc:number, dz:number, type:string}} r @param {number} t @param {number} [z] tape height of the ball at t
 */
export function saveLift(r, t, z = 0) {
  if (t < r.ts || t > r.tc + 1.1) return 0;
  if (t <= r.tc) { const a = Math.max(r.ts, r.tc - 0.4); return r.dz * ease((t - a) / Math.max(0.05, r.tc - a)); }
  if (r.type === 'catch' || r.type === 'smother') return 0;
  const u = t - r.tc; const base = r.dz * (1 - ease(u / 0.3));
  if (r.type === 'over') { const want = Math.max(z + base, 2.75 * ease(u / 0.25) + (z + r.dz) * (1 - ease(u / 0.25))); return (want - z) * (1 - ease((u - 0.6) / 0.45)); }
  return base;
}

const id = (e) => (e.by != null ? e.by : e.pid);
/** Stable small hash for cosmetic choices (celebration style). */
const hsh = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; return h % 997; };

/**
 * Keeper position during a dive (pure). The body flies along the goal line from the push-off and reaches the ball at
 * the contact (smooth ease-in-out), slides a little further as he falls (`extra`, until the landing), stays while he
 * lies, then hands back to the engine position while he gets up (w: 1 → 0).
 * @param {{x0:number,y0:number,ly:number,amt:number,extra?:number,t0:number,t1:number,tl?:number,t2:number}} m
 *   t0 push-off · t1 contact · tl landing · t2 back on his feet
 * @returns {{at:number[], w:number}}
 */
export function keeperAt(m, t) {
  const tl = m.tl ?? m.t1; const u = ease((t - m.t0) / Math.max(0.05, m.t1 - m.t0));
  const v = tl > m.t1 ? ease((t - m.t1) / (tl - m.t1)) : 0;
  const w = t <= tl + 0.45 ? 1 : 1 - ease((t - tl - 0.45) / Math.max(0.1, m.t2 - tl - 0.45));
  return { at: [m.x0, m.y0 + m.ly * (m.amt * u + (m.extra || 0) * v)], w };
}

/**
 * @param {{ isGK:(pid:number)=>boolean, pos:(pid:number,t:number)=>number[]|null, goalX:(side:number,t:number)=>number, teamOf:(pid:number)=>number|null, mates:(side:number,t:number)=>number[] }} ctx
 */
export function createAnimTrack(ctx) {
  /** @type {Map<number, any[]>} */ const byP = new Map();
  /** @type {Map<number, {t0:number, t1:number}[]>} */ const holds = new Map();   // GK holding the ball
  const emph = [];
  const shotW = [];
  /** @type {Map<number, {t:number, vs:number|null, ok:boolean}[]>} */ const takes = new Map();   // carriers' take-ons (3D dribble: feint and knock past)
  /** @type {{t:number, x:number, side:number}[]} */ const flags = [];   // assistant referee flags (offside)
  /** @type {{t:number, side:number, scorer:number|null, style:number}[]} */ const goals = [];   // goals (3D celebration staging)
  /** @type {Map<number, {t:number, ty:number|null, tz:number|null, by:number}>} */ const lastShot = new Map();   // per attacking side  // shot windows {t0,t1} for camera emphasis on the keeper   // skill emphasis windows {t0,t1,pid,label,k,success,x,y}
  const add = (c) => { const L = byP.get(c.pid) || []; L.push(c); byP.set(c.pid, L); if (L.length > 60) L.splice(0, L.length - 60); return c; };
  const clip = (pid, name, t, face, extra) => {
    const C = CLIP[name] || { dur: 0.5, contact: 0.5 }; const anim = C.anim || name;
    return add(Object.assign({ pid, anim, t0: t - C.dur * C.contact, dur: C.dur, contact: C.contact, face: face || null, hold: C.hold || 0, after: C.after || null, afterDur: C.afterDur || 0, loop: !!C.loop, soft: false, pri: 1 }, extra || {}));
  };
  const faceTo = (pid, t, x, y) => { const p = ctx.pos(pid, t); return p ? [x - p[0], y - p[1]] : null; };
  const closeHold = (pid, t) => { const H = holds.get(pid); if (H && H.length) { const h = H[H.length - 1]; if (h.t1 > t) h.t1 = t; } };


  /**
   * Keeper save sequence: set hop as the shooter strikes, push off the near leg, fly along the goal line to the ball,
   * land on the side, get up. Returns nothing; adds clips.
   * @param {number} p keeper id @param {{tc:number, ts?:number|null, ty?:number|null, z:number, kind?:string, catch?:boolean, gd?:string|null, vs?:number|null, beaten?:boolean, pen?:boolean}} o
   */
  const keeperSave = (p, o) => {
    // goalX(side) is the goal a side ATTACKS: the keeper's own net is at the other end, and he faces away from it
    const t = o.tc; const att = ctx.goalX(ctx.teamOf(p) ?? 0, t); const pp = ctx.pos(p, t) || [att > 52 ? 1 : 104, 34];
    const out = att > 52 ? 1 : -1;
    const sp = o.vs != null ? ctx.pos(o.vs, t) : null;
    // facing: towards the play, square to the goal line (turned a little towards the shooter)
    let fx = out, fy = 0; if (sp) { const dx = sp[0] - pp[0], dy = sp[1] - pp[1], d = Math.hypot(dx, dy) || 1; fy = clamp(dy / d, -0.45, 0.45); fx = out * Math.sqrt(1 - fy * fy); }
    const ty0 = o.ty != null ? o.ty : pp[1]; const lat0 = ty0 - pp[1];
    // a beaten keeper always goes for it: a ball that passes close to him (or one he had no time for) still gets a short
    // late dive toward the side it went in; he never stands still while it goes into the net
    const lat = o.beaten ? (Math.sign(lat0) || (hsh(p + Math.round(t * 10)) % 2 ? 1 : -1)) * Math.max(Math.abs(lat0), o.late ? 1.45 : 1.25) : lat0;
    const ly = Math.sign(lat) || 1;
    const nearPost = !!(sp && !o.pen && Math.abs(sp[1] - 34) > 9 && Math.hypot(sp[0] - pp[0], sp[1] - pp[1]) < 17 && Math.sign(sp[1] - 34) === Math.sign(ty0 - 34));
    const style = saveStyle({ kind: o.kind, catch: o.catch, gd: o.beaten ? null : o.gd, lat, z: o.z, nearPost: nearPost && !o.beaten });
    const ts = o.ts != null && o.ts < t ? Math.max(o.ts, t - 2) : t - 0.5;
    const T = gkTimeline(ts, t, style); const face = [fx, fy];
    // late reaction (wrong-footed by a deflection, or no time to set): the push-off comes late, he gets less far
    if (o.late) { T.push = Math.max(T.push, t - 0.22); }
    // set: small hop timed with the strike (weight on the balls of the feet), held until the push-off
    // (held until the action starts: a standing save's own clip begins later than a dive's push-off)
    const std = GK_BASE[style] ? null : CLIP[{ smother: 'gk_smother', spread: 'gkspread', chest: 'gkcatch', parry: 'gkpar', claim: 'gk_claim', punch: 'gk_punch' }[style]] || { dur: 0.5, contact: 0.5 };
    const readyEnd = std ? Math.max(T.push, t - std.dur * std.contact + 0.04) : T.push;
    clip(p, 'gk_ready', T.hop1, face, { t0: T.hop0, dur: readyEnd - T.hop0, contact: 0, pri: 1, phaseLock: 0.25, hop: [T.hop0, T.hop1] });
    const side = gkSide(fx, fy, 0, ly);
    if (GK_BASE[style]) {
      const amt = clamp(Math.abs(lat) - GK_REACH[style], style === 'block' ? 0.1 : 0.15, 2.1) * (o.late ? 0.6 : o.beaten ? 0.8 : 1);
      const C = { pid: p, anim: GK_BASE[style], side, t0: T.push, dur: T.land - T.push, pre: t - T.push, contact: (t - T.push) / (T.land - T.push), face, hold: T.rise - T.land, after: 'gkup', afterDur: T.end - T.rise,
        afterSided: style !== 'block', loop: false, soft: false, pri: 2, catchLand: !!o.catch && style !== 'block', dv: ly, z: o.z,
        rch: GK_REACH[style], tgt: pp[1] + ly * Math.abs(lat), move: { x0: pp[0], y0: pp[1], ly, amt, extra: style === 'block' ? 0 : style === 'low' ? 0.15 : 0.3, t0: T.push, t1: t, tl: style === 'block' ? t : T.land, t2: T.end } };
      if (style === 'block') { C.after = null; C.afterDur = 0; C.hold = T.end - T.land; }
      add(C);
      if (o.catch) { const H = holds.get(p) || []; H.push({ t0: t, t1: t + 8 }); holds.set(p, H); clip(p, 'gkcatch', T.end, null, { t0: T.end, dur: 6, hold: 0, holdPose: true, pri: 0 }); }
      return;
    }
    const name = { smother: 'gk_smother', spread: 'gkspread', chest: 'gkcatch', parry: 'gkpar', claim: 'gk_claim', punch: 'gk_punch' }[style];
    clip(p, name, t, face, { pri: 2 });
    if (o.catch || style === 'smother') { const H = holds.get(p) || []; H.push({ t0: t, t1: t + 6 }); holds.set(p, H); if (style !== 'smother') clip(p, 'gkcatch', t + 0.25, null, { t0: t + 0.2, dur: 6, hold: 0, holdPose: true, pri: 0 }); }
  };
  /** @type {any[]} */ const pending = [];   // saves waiting for the tape frames after the contact
  /** @type {{pid:number, ts:number, tc:number, dz:number, type:string, side:number, cx:number, cy:number, cz:number}[]} */ const saves = [];
  /** Stage a save: contact point, height and outcome read from the tape when it is there (readSave), else the event's target. */
  const runSave = (job) => {
    const { p, e, t, sh } = job; const pp = ctx.pos(p, t); const raw = e.raw || {};
    let ty = e.ty != null ? e.ty : sh && sh.ty != null ? sh.ty : (e.dive && pp ? pp[1] + (e.dive === 'N' ? -1.8 : 1.8) : null);
    let z = e.z != null ? e.z : 1, kind = gkSaveKind(e), gd = e.gd; const cat = !!e.catch;
    const f0 = ctx.ballAt && pp ? ctx.ballAt(t) : null;
    if (f0) {
      const fm = ctx.ballAt(t - 0.1), fm2 = ctx.ballAt(t - 0.2); const post = [];
      for (let k = 1; k <= 5; k++) { const f = ctx.ballAt(t + 0.1 * k); if (f && f.t > f0.t + 0.05 && f.t > (post.t || 0)) { post.push(f.b); post.t = f.t; } }
      const sm = raw.dive === 'smother' || raw.k === 'smother';
      const R = readSave({ gk: pp, at: f0.b, pre: fm && fm.t < f0.t - 0.05 ? fm.b : null, pre2: fm2 && fm2.t < f0.t - 0.15 ? fm2.b : null, post, held: cat, owned: f0.owner === p, to: raw.to, k: raw.k || e.kind, gz: e.z, smother: sm });
      ty = pp[1] + R.side * Math.abs(R.lat); z = R.cz;
      kind = R.type === 'catch' ? 'catch' : R.type === 'smother' ? 'smother' : R.type === 'over' ? 'tip' : 'parry';
      gd = sm && R.type !== 'over' ? 'smother' : null;   // a close-range ball pushed over the bar is a reflex hand, not a spread block
      saves.push({ pid: p, ts: sh ? sh.t : t - 0.5, tc: t, dz: R.cz - R.zT, type: R.type, side: R.side, cx: R.cx, cy: R.cy, cz: R.cz }); if (saves.length > 30) saves.shift();
    }
    keeperSave(p, { tc: t, ts: sh ? sh.t : null, ty, z, kind, catch: cat, gd, vs: e.vs });
  };
  /** Stage the pending saves whose contact is on tape (with 0.45 s after it), or that are about to be shown (t). */
  const flush = (t) => {
    if (!pending.length) return; const end = ctx.tapeEnd ? ctx.tapeEnd() : Infinity;
    for (let i = 0; i < pending.length; i++) { const j = pending[i]; const ts = j.sh ? j.sh.t : j.t - 0.5;
      if (end >= j.t + 0.45 || (t != null && t >= ts - 0.45)) { pending.splice(i--, 1); try { runSave(j); } catch (err) { /* cosmetic only */ } } }
  };
  const track = {
    emphasis: emph,
    /** The save being shown around t (readSave record: keeper, contact time and point, outcome, drawn-height offset), or null. */
    saveAt(t) { flush(t); for (let i = saves.length - 1; i >= 0; i--) { const r = saves[i]; if (t >= r.ts && t <= r.tc + 1.1) return r; if (r.tc < t - 10) break; } return null; },
    /** Height to add to the drawn ball at t (the tape ball is z high), see saveLift. */
    ballLift(t, z) { const r = track.saveAt(t); return r ? saveLift(r, t, z) : 0; },
    /** Convert one engine event into clips. Unknown events are ignored. */
    add(e) {
      const t = e.t, p = id(e);
      switch (e.type) {
        case 'pass': {
          if (p == null) break; closeHold(p, ctx.isGK(p) ? t - 0.02 : t - 0.5);
          const lng = e.kind === 'long' || e.kind === 'cross' || Math.hypot((e.x1 || 0) - (e.x0 || 0), (e.y1 || 0) - (e.y0 || 0)) > 30;
          const f = e.x1 != null ? faceTo(p, t, e.x1, e.y1) : null;
          if (ctx.isGK(p)) { const how = e.how || 'kick'; if (how === 'goalkick') { clip(p, 'longpass', t, f); break; } clip(p, how === 'roll' ? 'gk_roll' : how === 'throw' ? 'gkthrow' : 'gkkick', t, f); break; }
          clip(p, e.kind === 'cross' ? 'cross' : lng ? 'longpass' : 'pass', t, f); break;
        }
        case 'throwin': if (p != null) clip(p, 'throwin', t, null); break;
        case 'shot': {
          if (p == null) break; const gx = ctx.goalX(ctx.teamOf(p), t); const f = faceTo(p, t, gx, e.to ? e.to[0] : 34);
          // ball height as he meets it: the last recorded frame (the strike's own frame is not on tape yet), carried on 0.1 s
          const b1 = ctx.ballAt ? ctx.ballAt(t - 0.1) : null, b2 = ctx.ballAt ? ctx.ballAt(t - 0.2) : null;
          const bz = b1 && b1.t < t - 0.05 ? Math.max(0, b1.b[2] + (b2 && b2.t < b1.t ? b1.b[2] - b2.b[2] : 0)) : null;
          const raw = e.raw || {}; const an = shotAnim({ header: e.header, z: bz, dist: e.dist, power: e.power, pen: e.pen, fk: e.fk });
          clip(p, an, t, f, { foot: raw.body === 'left' ? 'L' : 'R', hz: bz }); lastShot.set(ctx.teamOf(p), { t, ty: e.to ? e.to[0] : null, tz: e.to ? e.to[1] : null, by: p }); shotW.push({ t0: t - 0.6, t1: t + 2.4 }); if (shotW.length > 40) shotW.shift(); break;
        }
        case 'header': { if (p == null) break; const b1 = ctx.ballAt ? ctx.ballAt(t - 0.1) : null;
          clip(p, e.clear ? 'header_clear' : 'header', t, null, { hz: b1 && b1.t < t - 0.05 ? b1.b[2] : null }); break; }
        case 'gk': {   // keeper comes for a cross: claim (catch high, then hold) or punch clear
          if (p == null) break; const f = e.x != null ? faceTo(p, t, e.x, e.y) : null;
          if (e.k === 'sweep') break;
          if (e.k === 'pickup') {   // loose ball on the ground in his box: bend and gather it, then keep it in the hands
            clip(p, 'gkcatch', t, f, { pri: 2 }); const H = holds.get(p) || []; H.push({ t0: t, t1: t + 6 }); holds.set(p, H); break; }   // keeper off his line plays it with his feet: ordinary locomotion
          if (e.k === 'gather' || e.k === 'smother') {   // spilled ball after a parry / loose ball at his feet: spring onto it, smother it on the ground, keep it in the hands
            clip(p, 'gk_smother', t, f, { pri: 3 }); const H = holds.get(p) || []; H.push({ t0: t, t1: t + 6 }); holds.set(p, H); break; }
          clip(p, e.k === 'punch' ? 'gk_punch' : 'gk_claim', t, f, { pri: 2 });
          if (e.k === 'claim') { const H = holds.get(p) || []; H.push({ t0: t, t1: t + 6 }); holds.set(p, H); clip(p, 'gkcatch', t + 0.3, null, { t0: t + 0.3, dur: 6, hold: 0, holdPose: true, pri: 0 }); }
          break;
        }
        case 'save': {
          if (p == null) break; const sh = lastShot.get(1 - (ctx.teamOf(p) ?? 0));
          const job = { p, e, t, sh: sh && sh.t > t - 3 ? sh : null };
          // with tape access the save is staged once the frames after the contact are recorded (see flush)
          if (ctx.ballAt) pending.push(job); else runSave(job);
          break;
        }
        case 'tackle': {
          if (p == null) break; const v = e.vs; const f = v != null ? (ctx.pos(v, t) && faceTo(p, t, ctx.pos(v, t)[0], ctx.pos(v, t)[1])) : null;
          clip(p, e.slide ? 'slide' : 'tackle', t, f);
          if (v != null && e.success && !e.foul) clip(v, e.slide ? 'fall' : 'stumble', t + 0.12, null, e.slide ? { hold: 0.5 } : null);
          break;
        }
        case 'foul': if (e.vs != null) clip(e.vs, 'fall', t + 0.05, null, { pri: 2 }); break;
        case 'injury': if (e.pid != null) clip(e.pid, 'fall', t + 0.1, null, { hold: 4, pri: 3 }); break;
        case 'block': if (p != null) clip(p, 'tackle', t, null); break;
        case 'dribble': {
          if (p != null) { const L = takes.get(p) || []; L.push({ t, vs: e.vs ?? null, ok: !!e.success }); if (L.length > 8) L.shift(); takes.set(p, L); }
          if (e.success && e.vs != null && !track._skillAt(e.vs, t)) clip(e.vs, 'def_beaten', t + 0.05, null); break;
        }
        case 'skill': {
          if (p == null || !e.k) break; const name = 'skill_' + e.k; const C = CLIP[name] || CLIP.skill_feint;
          clip(p, name, t, null, { pri: 2 });
          if (e.vs != null) { if (e.success !== false) clip(e.vs, 'def_beaten', t - 0.1, null, { pri: 2 }); else clip(e.vs, 'tackle', t + 0.1, null); }
          const pp = ctx.pos(p, t) || [52.5, 34];
          emph.push({ t0: t - C.dur * C.contact, t1: t + C.dur * (1 - C.contact) + 0.15, at: t, pid: p, k: e.k, label: e.name || SKILL_NAMES[e.k] || e.k, success: e.success !== false, x: pp[0], y: pp[1] });
          if (emph.length > 40) emph.shift();
          break;
        }
        case 'goal': {
          if (p == null) break; const pSide = ctx.teamOf(p) ?? 0;
          // the scoring side: an own goal is scored by a defender of the side that concedes
          const side = e.og ? 1 - pSide : pSide;
          // the beaten keeper always goes for it, on every goal: a dive toward where the ball went in (a late one when he
          // had no time to react or the ball was deflected, an own goal included); never a keeper standing still
          const gkId = (ctx.mates(1 - side, t) || []).find((m) => ctx.isGK(m));
          if (gkId != null && gkId !== p) { const sh = lastShot.get(side); const recent = sh && sh.t > t - 3 ? sh : null;
            const gp = ctx.pos(gkId, t); const ny = e.net && e.net.y != null ? e.net.y : recent && recent.ty != null ? recent.ty : gp ? gp[1] + ((hsh(gkId + Math.round(t)) % 2) ? 1.8 : -1.8) : 34;
            const nz = e.net && e.net.z != null ? e.net.z : recent && recent.tz != null ? recent.tz : 0.5;
            const late = !!e.og || !!(e.gkd && e.gkd.dive === 'none');
            keeperSave(gkId, { tc: t - (late ? 0.05 : 0.12), ts: recent ? recent.t : null, ty: ny, z: nz, kind: 'parry', catch: false, vs: e.og ? null : p, beaten: true, late }); }
          goals.push({ t, side, scorer: e.og ? null : p, style: e.og ? -1 : hsh(p) % 3 }); if (goals.length > 20) goals.shift();
          if (e.og) { for (const m of ctx.mates(side, t)) if (!ctx.isGK(m)) clip(m, 'celeb', t, null, { t0: t + 1.6 + (hsh(m) % 7) * 0.12, dur: 5.5, loop: true, soft: true, pri: 1 }); break; }
          const style = hsh(p) % 3;   // 0: knee slide, 1: run + jump, 2: arms out
          if (style === 0) clip(p, 'kneeslide', t + 1.9, null, { t0: t + 1.9, pri: 3, soft: false, dur: 1.2, hold: 0.4 });
          clip(p, 'celeb', t + 3.2, null, { t0: t + (style === 0 ? 3.4 : 1.2), dur: 6, loop: true, soft: true, pri: 2 });
          for (const m of ctx.mates(side, t)) if (m !== p && !ctx.isGK(m)) clip(m, 'celeb', t, null, { t0: t + 1.6 + (hsh(m) % 7) * 0.12, dur: 5.5, loop: true, soft: true, pri: 1 });
          break;
        }
        case 'penkick': {
          if (p != null) clip(p, 'shot', t - 0.05, null, { face: [1, 0] });
          if (e.gk != null) {   // the keeper commits as the taker strikes; 'stand' stays big in the middle
            const st = e.stand || e.dive == null; const pg = ctx.pos(e.gk, t) || [104.6, 34];
            keeperSave(e.gk, { tc: t + 0.34, ts: t, ty: st ? pg[1] : pg[1] + (e.dive === 'N' ? -1 : 1) * (e.scored ? 2.6 : 1.6), z: e.z != null ? e.z : 0.9, kind: 'parry', catch: false, vs: p, pen: true, beaten: !!e.scored }); }
          break;
        }
        case 'restart': if (e.taker != null) closeHold(e.taker, t); break;
        case 'offside': { const pp = p != null ? ctx.pos(p, t) : null; const x = e.x != null ? e.x : pp ? pp[0] : 52.5; flags.push({ t, x, side: e.side }); if (flags.length > 20) flags.shift(); break; }
      }
    },
    /** The carrier's take-on nearest to t within 0.8 s ({t, vs, ok}), or null (render3d/dribble.js). */
    takeOn(pid, t) { const L = takes.get(pid); if (!L) return null; let b = null; for (const x of L) if (Math.abs(x.t - t) < 0.8 && (!b || Math.abs(x.t - t) < Math.abs(b.t - t))) b = x; return b; },
    _skillAt(pid, t) { const L = byP.get(pid); return !!(L && L.some(c => c.anim === 'def_beaten' && Math.abs(c.t0 - t) < 1)); },
    /**
     * Active clip for a player at time t, or null (→ locomotion).
     * @returns {{anim:string, phase:number, face:number[]|null, soft:boolean, dv?:number, key:string}|null}
     */
    query(pid, t) {
      flush(t); const L = byP.get(pid); if (!L) return null; let best = null, bs = -1e9;
      for (let i = L.length - 1; i >= 0; i--) {
        const c = L[i]; if (t < c.t0) continue; const end = c.t0 + c.dur + c.hold + (c.after ? c.afterDur : 0); if (t > end) continue;
        const score = c.pri * 100 + c.t0; if (score > bs) { bs = score; best = c; }
      }
      if (!best) return null; const c = best, lt = t - c.t0;
      const lift = c.hop && t >= c.hop[0] && t <= c.hop[1] ? 0.13 * Math.sin(Math.PI * (t - c.hop[0]) / (c.hop[1] - c.hop[0])) : 0;
      if (c.phaseLock != null) return { anim: c.anim, phase: c.phaseLock, face: c.face, soft: !c.hop, lift, key: c.anim + c.t0 };
      if (c.holdPose) return { anim: 'gk_hold', phase: 0.2, face: c.face, soft: false, key: 'hold' + c.t0 };
      const mv = c.move ? keeperAt(c.move, t) : null;
      if (lt <= c.dur + c.hold) {
        let ph = c.loop ? lt * 6.5 : Math.min(0.999, lt / c.dur);
        // keeper dives: the full-extension frame (4th of 6) is on screen at the contact
        if (c.pre != null) ph = Math.min(0.999, lt <= c.pre ? 0.55 * lt / c.pre : 0.55 + 0.45 * (lt - c.pre) / Math.max(0.05, c.dur - c.pre));
        let anim = c.anim;
        if (c.catchLand && ph >= 4 / 6) { anim = 'gkdC'; ph = Math.min(0.999, (ph - 4 / 6) * 3); }   // ball pulled into the chest, curled up on landing
        return { anim, side: c.side, phase: ph, face: c.face, soft: c.soft, dv: c.dv, z: c.z, at: mv && mv.at, w: mv ? mv.w : 0, lying: lt > c.pre + 0.08 && !!c.side && c.anim !== 'gkblk', lat: c.move ? [0, c.move.ly] : null, rch: c.rch || 0, foot: c.foot, hz: c.hz, lead: c.contact * c.dur, cf: c.contact, tgt: c.tgt, y0: c.move ? c.move.y0 : null, cdt: c.pre != null && c.rch ? lt - c.pre : null, key: c.anim + (c.side || '') + c.t0 };   // one key per dive: the catch landing frames do not cross-fade
      }
      return { anim: c.after, side: c.afterSided ? c.side : undefined, phase: Math.min(0.999, (lt - c.dur - c.hold) / c.afterDur), face: c.face, soft: false, at: mv && mv.at, w: mv ? mv.w : 0, lying: false, key: c.after + c.t0 };
    },
    /** Assistant referee's raised flag at t (offside): { t0, x, side, u } with u = seconds since the call, or null. */
    /** the latest goal up to 12 s before t (u = seconds since it), or null; style 0 knee slide, 1 run + jump, 2 arms out, -1 own goal */
    goalAt(t) { for (let i = goals.length - 1; i >= 0; i--) { const g = goals[i]; if (t >= g.t - 0.05 && t <= g.t + 12) return { t0: g.t, side: g.side, scorer: g.scorer, style: g.style, u: t - g.t }; if (g.t < t - 12) break; } return null; },
    flagAt(t) { for (let i = flags.length - 1; i >= 0; i--) { const f = flags[i]; if (t >= f.t - 0.2 && t <= f.t + 3.2) return { t0: f.t, x: f.x, side: f.side, u: t - f.t }; if (f.t < t - 10) break; } return null; },
    /** True while a goalkeeper holds the ball (ball drawn in the hands). */
    holding(pid, t) { flush(t); const H = holds.get(pid); return !!(H && H.some(h => t >= h.t0 && t < h.t1)); },
    /** True around a shot (camera tightens on the goalmouth so the save reads). */
    shotAt(t) { for (let i = shotW.length - 1; i >= 0; i--) { const w = shotW[i]; if (t >= w.t0 && t <= w.t1) return true; if (w.t1 < t - 10) break; } return false; },
    /** Skill emphasis active at t (label + optional slow motion). */
    emphasisAt(t) { for (const e of emph) if (t >= e.t0 && t <= e.t1) return e; return null; },
    clear() { byP.clear(); holds.clear(); takes.clear(); pending.length = 0; saves.length = 0; emph.length = 0; shotW.length = 0; flags.length = 0; lastShot.clear(); },
  };
  return track;
}

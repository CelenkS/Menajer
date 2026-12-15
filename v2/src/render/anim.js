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
  shot: { dur: 0.62, contact: 0.55 },
  longpass: { anim: 'shot', dur: 0.56, contact: 0.55 },
  header: { dur: 0.5, contact: 0.5 },
  tackle: { dur: 0.5, contact: 0.5 },
  slide: { dur: 0.7, contact: 0.45, hold: 0.45, after: 'getup', afterDur: 0.55 },
  stumble: { dur: 0.5, contact: 0 },
  fall: { dur: 0.25, contact: 0, hold: 1.1, after: 'getup', afterDur: 0.6 },
  def_beaten: { dur: 0.85, contact: 0.2 },
  throwin: { dur: 0.9, contact: 0.62 },
  gkthrow: { dur: 0.7, contact: 0.6 },
  gkkick: { anim: 'shot', dur: 0.7, contact: 0.55 },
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

const id = (e) => (e.by != null ? e.by : e.pid);
/** Stable small hash for cosmetic choices (celebration style). */
const hsh = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; return h % 997; };

/**
 * @param {{ isGK:(pid:number)=>boolean, pos:(pid:number,t:number)=>number[]|null, goalX:(side:number,t:number)=>number, teamOf:(pid:number)=>number|null, mates:(side:number,t:number)=>number[] }} ctx
 */
export function createAnimTrack(ctx) {
  /** @type {Map<number, any[]>} */ const byP = new Map();
  /** @type {Map<number, {t0:number, t1:number}[]>} */ const holds = new Map();   // GK holding the ball
  const emph = [];
  const shotW = [];  // shot windows {t0,t1} for camera emphasis on the keeper   // skill emphasis windows {t0,t1,pid,label,k,success,x,y}
  const add = (c) => { const L = byP.get(c.pid) || []; L.push(c); byP.set(c.pid, L); if (L.length > 60) L.splice(0, L.length - 60); return c; };
  const clip = (pid, name, t, face, extra) => {
    const C = CLIP[name] || { dur: 0.5, contact: 0.5 }; const anim = C.anim || name;
    return add(Object.assign({ pid, anim, t0: t - C.dur * C.contact, dur: C.dur, contact: C.contact, face: face || null, hold: C.hold || 0, after: C.after || null, afterDur: C.afterDur || 0, loop: !!C.loop, soft: false, pri: 1 }, extra || {}));
  };
  const faceTo = (pid, t, x, y) => { const p = ctx.pos(pid, t); return p ? [x - p[0], y - p[1]] : null; };
  const closeHold = (pid, t) => { const H = holds.get(pid); if (H && H.length) { const h = H[H.length - 1]; if (h.t1 > t) h.t1 = t; } };

  const track = {
    emphasis: emph,
    /** Convert one engine event into clips. Unknown events are ignored. */
    add(e) {
      const t = e.t, p = id(e);
      switch (e.type) {
        case 'pass': {
          if (p == null) break; closeHold(p, ctx.isGK(p) ? t - 0.02 : t - 0.5);
          const lng = e.kind === 'long' || e.kind === 'cross' || Math.hypot((e.x1 || 0) - (e.x0 || 0), (e.y1 || 0) - (e.y0 || 0)) > 30;
          const f = e.x1 != null ? faceTo(p, t, e.x1, e.y1) : null;
          if (ctx.isGK(p)) { const how = e.how || 'kick'; if (how === 'goalkick') { clip(p, 'longpass', t, f); break; } clip(p, how === 'roll' ? 'gk_roll' : how === 'throw' ? 'gkthrow' : 'gkkick', t, f); break; }
          clip(p, lng ? 'longpass' : 'pass', t, f); break;
        }
        case 'throwin': if (p != null) clip(p, 'throwin', t, null); break;
        case 'shot': {
          if (p == null) break; const gx = ctx.goalX(ctx.teamOf(p), t); const f = faceTo(p, t, gx, e.to ? e.to[0] : 34);
          clip(p, e.header ? 'header' : 'shot', t, f); shotW.push({ t0: t - 0.6, t1: t + 2.4 }); if (shotW.length > 40) shotW.shift(); break;
        }
        case 'header': if (p != null) clip(p, 'header', t, null); break;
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
          if (p == null) break; const pp = ctx.pos(p, t); const out = ctx.goalX(ctx.teamOf(p), t) > 52 ? -1 : 1; const z = e.z != null ? e.z : 1;
          // ready stance + side-step with the shooter just before the strike (weight on the toes)
          clip(p, 'gk_ready', t - 0.55, e.vs != null && ctx.pos(e.vs, t) && pp ? [ctx.pos(e.vs, t)[0] - pp[0], ctx.pos(e.vs, t)[1] - pp[1]] : [out, 0], { t0: t - 0.95, dur: 0.75, pri: 0 });
          const kind = gkSaveKind(e);
          if (kind === 'smother') clip(p, 'gk_smother', t, e.vs != null && ctx.pos(e.vs, t) && pp ? [ctx.pos(e.vs, t)[0] - pp[0], ctx.pos(e.vs, t)[1] - pp[1]] : [out, 0], { pri: 2 });
          else if (e.dive) { const vy = e.dive === 'N' ? -1 : 1; clip(p, kind === 'tip' ? 'tip' : 'dive', t, [out, vy], { dv: vy, z, pri: 2 }); }
          else clip(p, kind === 'parry' ? 'parry' : 'gkcatch', t, pp ? [52.5 - pp[0], 0] : null, { z, pri: 2 });
          if (e.catch || kind === 'smother') { const H = holds.get(p) || []; H.push({ t0: t, t1: t + 6 }); holds.set(p, H); if (!e.dive && kind !== 'smother') clip(p, 'gkcatch', t + 0.25, null, { t0: t + 0.2, dur: 6, hold: 0, holdPose: true, pri: 0 }); }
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
        case 'dribble': if (e.success && e.vs != null && !track._skillAt(e.vs, t)) clip(e.vs, 'def_beaten', t + 0.05, null); break;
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
          if (p == null) break; const side = ctx.teamOf(p);
          // the beaten keeper still goes for it (late dive toward the ball), unless it was a tap-in at his feet
          const gkId = (ctx.mates(1 - side, t) || []).find((m) => ctx.isGK(m));
          if (gkId != null && e.net && !e.og) { const gp = ctx.pos(gkId, t); const dy = gp ? e.net.y - gp[1] : 0;
            if (Math.abs(dy) > 0.9) clip(gkId, 'dive', t - 0.35, [ctx.goalX(1 - side, t) > 52 ? -1 : 1, Math.sign(dy)], { dv: Math.sign(dy), z: e.net.z || 0.5, pri: 2 });
            else clip(gkId, 'gkcatch', t - 0.1, null, { pri: 1 }); }
          const style = hsh(p) % 3;   // 0: knee slide, 1: run + jump, 2: arms out
          if (style === 0) clip(p, 'kneeslide', t + 1.9, null, { t0: t + 1.9, pri: 3, soft: false, dur: 1.2, hold: 0.4 });
          clip(p, 'celeb', t + 3.2, null, { t0: t + (style === 0 ? 3.4 : 1.2), dur: 6, loop: true, soft: true, pri: 2 });
          for (const m of ctx.mates(side, t)) if (m !== p && !ctx.isGK(m)) clip(m, 'celeb', t, null, { t0: t + 1.6 + (hsh(m) % 7) * 0.12, dur: 5.5, loop: true, soft: true, pri: 1 });
          break;
        }
        case 'penkick': {
          if (p != null) clip(p, 'shot', t - 0.05, null, { face: [1, 0] });
          if (e.gk != null) { const vy = e.dive === 'N' ? -1 : 1;
            // early weight shift onto the chosen side, then the dive (high/low by where the kick went)
            clip(e.gk, 'gk_ready', t - 0.3, [-1, vy], { t0: t - 0.6, dur: 0.6, pri: 1, phaseLock: 0.75 });
            clip(e.gk, 'dive', t + 0.05, null, { dv: vy, z: e.z != null ? e.z : 0.9, face: [-1, vy], pri: 2 }); }
          break;
        }
        case 'restart': if (e.taker != null) closeHold(e.taker, t); break;
      }
    },
    _skillAt(pid, t) { const L = byP.get(pid); return !!(L && L.some(c => c.anim === 'def_beaten' && Math.abs(c.t0 - t) < 1)); },
    /**
     * Active clip for a player at time t, or null (→ locomotion).
     * @returns {{anim:string, phase:number, face:number[]|null, soft:boolean, dv?:number, key:string}|null}
     */
    query(pid, t) {
      const L = byP.get(pid); if (!L) return null; let best = null, bs = -1e9;
      for (let i = L.length - 1; i >= 0; i--) {
        const c = L[i]; if (t < c.t0) continue; const end = c.t0 + c.dur + c.hold + (c.after ? c.afterDur : 0); if (t > end) continue;
        const score = c.pri * 100 + c.t0; if (score > bs) { bs = score; best = c; }
      }
      if (!best) return null; const c = best, lt = t - c.t0;
      if (c.phaseLock != null) return { anim: c.anim, phase: c.phaseLock, face: c.face, soft: true, key: c.anim + c.t0 };
      if (c.holdPose) return { anim: 'gkcatch', phase: 0.99, face: c.face, soft: false, key: 'hold' + c.t0 };
      if (lt <= c.dur + c.hold) {
        const ph = c.loop ? lt * 6.5 : Math.min(0.999, lt / c.dur);
        return { anim: c.anim, phase: ph, face: c.face, soft: c.soft, dv: c.dv, z: c.z, key: c.anim + c.t0 };
      }
      return { anim: c.after, phase: Math.min(0.999, (lt - c.dur - c.hold) / c.afterDur), face: c.face, soft: false, key: c.after + c.t0 };
    },
    /** True while a goalkeeper holds the ball (ball drawn in the hands). */
    holding(pid, t) { const H = holds.get(pid); return !!(H && H.some(h => t >= h.t0 && t < h.t1)); },
    /** True around a shot (camera tightens on the goalmouth so the save reads). */
    shotAt(t) { for (let i = shotW.length - 1; i >= 0; i--) { const w = shotW[i]; if (t >= w.t0 && t <= w.t1) return true; if (w.t1 < t - 10) break; } return false; },
    /** Skill emphasis active at t (label + optional slow motion). */
    emphasisAt(t) { for (const e of emph) if (t >= e.t0 && t <= e.t1) return e; return null; },
    clear() { byP.clear(); holds.clear(); emph.length = 0; shotW.length = 0; },
  };
  return track;
}

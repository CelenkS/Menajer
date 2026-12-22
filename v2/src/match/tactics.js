// Team tactics, instructions and shouts for Menajer 26.
// Every instruction maps to engine parameters (teamParams) with a benefit AND a cost.
import { FORMATIONS, DEFAULT_ROLE, ROLES, roleRating, posFit, slotSide, IP_FORMATIONS, mapSlots, ipRoleOk, oopRoleOk, DEFAULT_IP, DEFAULT_OOP, legacyToV2, legacyAdj, REVERSE_MAP, piLocked,
  presetSlots, PRESETS, roleRatingPhase, slotRating, registerShape } from './roles.js';
import { makeRng } from './geom.js';

/**
 * @typedef {Object} Tactics
 * @property {string} formation
 * @property {{slot?:string, role?:string, duty?:string, pid?:number|string, pi?:Record<string,number>}[]} [slots] per-slot role/duty/player instructions (index = formation slot index)
 * @property {number} mentality 1 very defensive .. 5 very attacking
 * @property {number} tempo 1 slow .. 3 fast
 * @property {number} width 1 narrow .. 3 wide (in possession)
 * @property {number} direct 1 short .. 3 direct
 * @property {number} engage line of engagement 1 low .. 3 high
 * @property {number} line defensive line 1 deep .. 3 high
 * @property {number} press 1 less .. 3 more (pressing intensity)
 * @property {number} dwidth defensive width 1 narrow .. 3 wide
 * @property {boolean} counter transition: counter immediately after winning the ball
 * @property {boolean} cpress transition: counter-press after losing the ball (false = regroup)
 * @property {boolean} playOut play out from the back (GK distributes short)
 * @property {number} cross 0 rarely .. 2 often
 * @property {string} crossType 'mixed'|'low'|'high'
 * @property {number} waste time-wasting 0 none .. 2 a lot
 * @property {boolean} trap offside trap
 * @property {number} tackle 1 stay on feet .. 3 get stuck in
 * @property {string} marking 'zonal'|'man'
 * @property {number} shoot 0 work into box .. 2 shoot on sight (team)
 * @property {number} dribble 0 less .. 2 more (team)
 * @property {string} focus 'mixed'|'left'|'right'|'centre' attacking focus
 * @property {string} setDef 'zonal'|'man'|'mixed' set-piece marking
 * @property {string} passStyle 'mixed'|'feet'|'space' play to feet or into space
 * @property {boolean} workBox work the ball into the box (fewer speculative shots)
 * @property {number} overlapL left flank: -1 underlap, 0 role default, 1 overlap
 * @property {number} overlapR right flank: -1 underlap, 0 role default, 1 overlap
 * @property {number} creative 1 disciplined .. 3 expressive
 * @property {boolean} earlyCross hit early crosses from deeper
 * @property {string} distTo 'mixed'|'cbs'|'fbs'|'playmaker'|'targetman' goalkeeper/back-line distribution target
 * @property {string} gkDist 'mixed'|'short'|'long' goalkeeper distribution length (short = playOut)
 * @property {string} gkSpeed 'normal'|'quick'|'slow' goalkeeper release speed in transition
 * @property {number} trigger 1 press less often .. 3 more often (pressing triggers)
 * @property {boolean} preventShort forwards mark the defenders on opposition goal kicks / keeper in hands
 * @property {string} force 'mixed'|'outside'|'inside' show the carrier onto the flank or into the centre
 * @property {number} stepUp 1 drop off more .. 3 step up more (line reaction to an unpressured passer / back pass)
 * @property {boolean} tightMark use tighter marking (team)
 * @property {Record<string,{tight?:number,press?:number,tackle?:number,foot?:number}>} [opp] opposition instructions by opponent slot code (or group)
 * @property {Record<string,string>} [routines] corner/fk/throw routine ids
 * @property {Record<string,string|number>} [takers] set-piece takers
 */

/** @returns {Tactics} */
export function defaultTactics(formation = '4-2-3-1') {
  return { formation, mentality: 3, tempo: 2, width: 2, direct: 2, engage: 2, line: 2, press: 2, dwidth: 2, counter: false, cpress: false, playOut: false,
    cross: 1, crossType: 'mixed', waste: 0, trap: false, tackle: 2, marking: 'zonal', shoot: 1, dribble: 1, focus: 'mixed', setDef: 'mixed',
    passStyle: 'mixed', workBox: false, overlapL: 0, overlapR: 0, creative: 2, earlyCross: false, distTo: 'mixed', gkDist: 'mixed', gkSpeed: 'normal',
    trigger: 2, preventShort: false, force: 'mixed', stepUp: 2, tightMark: false, opp: {}, routines: {}, takers: {} };
}

/** Clamp & fill a tactics object coming from UI/AI. */
export function normTactics(t) {
  if (t?.shape?.name && t.shape.name === t.formation) registerShape(t.shape.name, t.shape.defs); // the user's own shape (drag on the pitch)
  const d = defaultTactics(t?.formation && FORMATIONS[t.formation] ? t.formation : '4-2-3-1');
  const o = Object.assign(d, t || {});
  if (!FORMATIONS[o.formation]) o.formation = '4-2-3-1';
  const ci = (k, a, b) => { o[k] = Math.max(a, Math.min(b, Math.round(Number(o[k]) || d[k]))); };
  ci('mentality', 1, 5); ci('tempo', 1, 3); ci('width', 1, 3); ci('direct', 1, 3); ci('engage', 1, 3); ci('line', 1, 3); ci('press', 1, 3); ci('dwidth', 1, 3);
  o.cross = Math.max(0, Math.min(2, Math.round(o.cross ?? 1))); o.waste = Math.max(0, Math.min(2, Math.round(o.waste ?? 0))); ci('tackle', 1, 3);
  o.shoot = Math.max(0, Math.min(2, Math.round(o.shoot ?? 1))); o.dribble = Math.max(0, Math.min(2, Math.round(o.dribble ?? 1)));
  if (!['zonal', 'man'].includes(o.marking)) o.marking = 'zonal';
  if (!['mixed', 'low', 'high', 'whipped'].includes(o.crossType)) o.crossType = 'mixed';
  if (!['mixed', 'left', 'right', 'centre'].includes(o.focus)) o.focus = 'mixed';
  const cs = (k, list) => { if (!list.includes(o[k])) o[k] = list[0]; };
  cs('passStyle', ['mixed', 'feet', 'space']); cs('distTo', ['mixed', 'cbs', 'fbs', 'playmaker', 'targetman']); cs('gkSpeed', ['normal', 'quick', 'slow']); cs('force', ['mixed', 'outside', 'inside']);
  // goalkeeper distribution length: the older boolean playOut is the 'short' setting (kept in sync both ways)
  if (!['mixed', 'short', 'long'].includes(o.gkDist)) o.gkDist = 'mixed';
  if (o.gkDist === 'mixed' && o.playOut) o.gkDist = 'short';
  o.playOut = o.gkDist === 'short';
  ci('creative', 1, 3); ci('trigger', 1, 3); ci('stepUp', 1, 3);
  o.overlapL = Math.max(-1, Math.min(1, Math.round(Number(o.overlapL) || 0))); o.overlapR = Math.max(-1, Math.min(1, Math.round(Number(o.overlapR) || 0)));
  o.counter = !!o.counter; o.cpress = !!o.cpress; o.trap = !!o.trap; o.workBox = !!o.workBox; o.earlyCross = !!o.earlyCross; o.preventShort = !!o.preventShort; o.tightMark = !!o.tightMark;
  o.opp = normOpp(o.opp);
  if (o.shape && o.shape.name !== o.formation) delete o.shape;
  const slots = FORMATIONS[o.formation];
  // v2 (separate in-possession / out-of-possession roles): IP shape, slot mapping, per-slot ip/oop roles.
  // Legacy slots (role/duty only, or a role changed by a not-yet-ported reader) are migrated through LEGACY_MAP with the
  // private `adj` that reproduces the legacy numbers; `role`/`duty` stay as a legacy mirror (REVERSE_MAP for v2 picks).
  o.v = 2;
  if (!o.ipFormation || !IP_FORMATIONS[o.ipFormation] || o.ipFormation === o.formation) o.ipFormation = null;
  let ipDefs = IP_FORMATIONS[o.ipFormation || o.formation];
  const fixed = {}; const mapKey = `${o.formation}>${o.ipFormation || o.formation}`;
  if (t?.ipMap === mapKey) (t?.slots || []).forEach((u, i) => { if (u && u.ipSlot && u.slot === slots[i]?.slot) { const j = ipDefs.findIndex((d) => d.slot === u.ipSlot); if (j >= 0) fixed[i] = j; } });
  let map = mapSlots(slots, ipDefs, fixed);
  if (!map) { o.ipFormation = null; ipDefs = slots; map = slots.map((_, i) => i); }
  o.ipMap = `${o.formation}>${o.ipFormation || o.formation}`;
  o.slots = slots.map((s, i) => {
    const u = (t?.slots && t.slots[i]) || {};
    const ipSd = ipDefs[map[i]];
    const legacyChanged = u.mig && u.role && `${u.role}|${u.duty}` !== u.mig;
    let ip, oop, adj = null, role, duty;
    if (u.ip && u.oop && !legacyChanged) {
      ip = ipRoleOk(u.ip, ipSd, ipDefs) ? u.ip : DEFAULT_IP[ipSd.g];
      oop = oopRoleOk(u.oop, s) ? u.oop : DEFAULT_OOP[s.g];
      if (u.adj && u.adjFor === `${ip}|${oop}`) adj = u.adj;
      const mr = adj && u.role && ROLES[u.role]?.g.includes(s.g) ? [u.role, u.duty] : REVERSE_MAP[ip] || [];
      if (ROLES[mr[0]] && ROLES[mr[0]].g.includes(s.g) && ROLES[mr[0]].duties.includes(mr[1])) { role = mr[0]; duty = mr[1]; }
      else { role = DEFAULT_ROLE[s.g][0]; duty = DEFAULT_ROLE[s.g][1]; }
    } else {
      role = u.role && ROLES[u.role] && ROLES[u.role].g.includes(s.g) ? u.role : DEFAULT_ROLE[s.g][0];
      const R = ROLES[role];
      duty = R.duties.includes(u.duty) ? u.duty : (R.duties.includes(DEFAULT_ROLE[s.g][1]) ? DEFAULT_ROLE[s.g][1] : R.duties[0]);
      ({ ip, oop } = legacyToV2(role, duty, s, ipSd, ipDefs));
      adj = legacyAdj(role, duty, ip, oop, s.g);
    }
    const pi = normPI(u.pi, s.g, role);
    for (const k of Object.keys(pi)) if (piLocked(k, pi[k], ip, oop)) delete pi[k];
    const out = { slot: s.slot, ipSlot: ipSd.slot, ip, oop, role, duty, mig: `${role}|${duty}`, pid: u.pid, pi };
    if (adj) { out.adj = adj; out.adjFor = `${ip}|${oop}`; } // present (possibly {}) only on migrated legacy slots
    return out;
  });
  return o;
}

/**
 * Convert team instructions into numeric engine parameters.
 * Each line notes the intended benefit and its cost (enforced by the simulation).
 */
export function teamParams(t) {
  const m = (t.mentality - 3) / 2; // -1..1
  const tp = t.tempo - 2, wd = t.width - 2, dr = t.direct - 2, en = t.engage - 2, ln = t.line - 2, pr = t.press - 2, dw = t.dwidth - 2;
  return {
    m,
    // Risk appetite in decisions: forward value vs turnover cost. Cost: more turnovers, exposed rest-defence.
    risk: 1 + (m > 0 ? 0.22 : 0.12) * m,
    loseCost: 1 - 0.32 * m,
    // Bodies forward in possession (m). Cost: fewer players behind the ball on turnovers.
    push: 10 * m, restBias: (m > 0 ? -0.8 : -0.35) * m,
    // Tempo: decision speed and hold time. Cost: lower pass accuracy, more stamina drain.
    hold: 1 - 0.28 * tp, passErr: 1 + 0.22 * tp + (m > 0 ? 0.05 * m : 0), rush: 1 + 0.25 * tp, staminaT: 1 + 0.08 * tp + 0.06 * Math.max(0, en) + 0.05 * Math.max(0, ln) + 0.05 * Math.max(0, m) + (t.cpress ? 0.04 : 0) + 0.06 * Math.max(0, pr) - 0.03 * Math.max(0, -pr), // aggressive set-ups tire the whole team (pressing: every player covers more ground)
    // Width in possession. Cost: longer passes between lines, more vulnerable to central counters.
    width: 1 + 0.13 * wd,
    // Directness: longer, more vertical passing. Cost: lower completion, less control.
    direct: dr, longBias: 0.55 * dr - 0.45 * m, shortBias: -0.35 * dr,
    // Line of engagement: where pressing starts (defending-frame x of the ball beyond which we press).
    // mentality also moves the block: attacking sides engage ~4 m higher, defensive ones sit off
    engageX: 62 + 10 * en + 4 * m, frontX: 62 + 10 * en + 4 * m,
    // Defensive line height (defending-frame x of back line when ball is in midfield). Cost (high): space behind; (low): concede territory.
    lineX: 33 + 8 * ln + 2.5 * m, lineMin: 12 + 3 * ln,
    // Pressing intensity: closing-down distance & tackle eagerness & pressers. Cost: stamina, fouls, gaps when bypassed.
    pressDist: 3.5 - 0.55 * pr, pressRate: 1 + 0.22 * pr, pressers: 1 + (pr > 0 ? 1 : 0), staminaP: 1 + 0.4 * pr,
    // Defensive width (compactness). Narrow: protects centre, concedes crosses. Wide: the opposite.
    dwidth: 0.62 + 0.08 * dw,
    counter: t.counter, cpress: t.cpress, playOut: t.playOut,
    cross: [0.45, 1, 1.75][t.cross], crossType: t.crossType,
    waste: t.waste, trap: t.trap,
    // Tackling: win rate vs foul/card rate.
    tackleRate: [0.75, 1, 1.25][t.tackle - 1], foulMul: [0.62, 1, 1.3][t.tackle - 1], tackleWin: [-0.12, 0, 0.1][t.tackle - 1],
    man: t.marking === 'man',
    shoot: [0.68, 1, 1.4][t.shoot] * (1 + 0.2 * m), dribble: [0.55, 1, 1.4][t.dribble], // attacking mentality: shots are taken more readily
    focus: t.focus,
    // ─ round 3: detailed instructions (each has a benefit and a cost in the simulation)
    // into space: more through balls and runs in behind, passes led further ahead. Cost: lower completion. To feet: the reverse.
    passStyle: t.passStyle, thrMul: { mixed: 1, feet: 0.6, space: 1.4 }[t.passStyle], runMul: { mixed: 1, feet: 0.8, space: 1.3 }[t.passStyle],
    lead: { mixed: 0.55, feet: 0.3, space: 0.85 }[t.passStyle],
    // work into the box: long shots ×0.55 and fewer snatched in-box shots. Cost: fewer shots, more turnovers in a crowded box.
    workBox: t.workBox, longShot: t.workBox ? 0.55 : 1, boxPatience: t.workBox ? 1.5 : 1,
    // overlap (+1) / underlap (-1) per flank. Cost: the full-back leaves his post (rest-defence lower on that side).
    ovl: [t.overlapL || 0, t.overlapR || 0],
    // creative freedom: expressive = more varied choices, dribbles, skills and roaming; disciplined = predictable, keeps shape.
    creative: t.creative, tauMul: [0.8, 1, 1.3][t.creative - 1], noiseMul: [0.8, 1, 1.25][t.creative - 1], flairMul: [0.88, 1, 1.12][t.creative - 1], roamAdd: [-0.4, 0, 0.4][t.creative - 1],
    // early crosses from deeper (before the defence is set). Cost: lower accuracy over the longer distance.
    earlyCross: t.earlyCross, crossX: t.earlyCross ? 56 : t.cross === 2 ? 64 : 68,
    // wide play: 'cross more' and wide width pull the ball to the flanks in the final third (so crosses actually happen)
    wideBias: 0.6 * (t.cross - 1) + 0.5 * wd,
    // distribution target from the back / goalkeeper
    distTo: t.distTo, gkLong: t.gkDist === 'long',
    // keeper release in transition: quick launches counters (less accurate), slow lets the team reset (no counter).
    gkSpeed: t.gkSpeed, gkHold: { normal: 1, quick: 0.45, slow: 1.9 }[t.gkSpeed],
    // pressing triggers: how quickly a stalled or backward-facing opponent sets off the press. Cost: stamina.
    trigger: t.trigger, stallT: [14, 8, 5][t.trigger - 1], trigPress: t.trigger - 2,
    preventShort: t.preventShort,
    force: t.force,
    // reaction of the line to an unpressured passer / back pass: drop off (safe, concede territory) or step up (squeeze, space behind)
    stepUp: t.stepUp, dropFree: [-7, -4, -1][t.stepUp - 1], stepBack: [0, 1.5, 4][t.stepUp - 1],
    tightMark: t.tightMark,
    opp: t.opp || {},
    ...(t._p || {}), // calibration-only parameter overrides (never set by the game)
  };
}

/** Clamp opposition instructions. */
function normOpp(o) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (!v || typeof v !== 'object') continue;
    const c = (x, a, b) => Math.max(a, Math.min(b, Math.round(Number(x) || 0)));
    const e = { tight: c(v.tight, 0, 1), press: c(v.press ?? v.close, -1, 1), tackle: c(v.tackle, -1, 1), foot: c(v.foot, 0, 1) };
    if (e.tight || e.press || e.tackle || e.foot) out[k] = e;
  }
  return out;
}

/** Keep only the player instructions that make sense for this slot group / role, clamped. */
export function normPI(pi, g, roleId) {
  const out = {};
  for (const [k, v] of Object.entries(pi || {})) {
    const M = PI_BY_ID[k]; if (!M || !piAllowed(M, g, roleId)) continue;
    if (M.values.some((x) => x.v === v) && v !== 0 && v !== '' && v != null) out[k] = v;
    else if (typeof v === 'number' && M.values.every((x) => typeof x.v === 'number')) { const c = Math.max(-1, Math.min(1, Math.round(v))); if (c && M.values.some((x) => x.v === c)) out[k] = c; }
  }
  return out;
}
const piAllowed = (M, g, roleId) => (!M.groups || M.groups.includes(g)) && (!M.notRoles || !M.notRoles.includes(roleId));

/** Player instructions valid for a slot group and role. */
export function piFor(g, roleId) { return PI_META.filter((M) => piAllowed(M, g, roleId)); }

/** Player-instruction keys and short labels (legacy map; the full table is PI_META). */
export const PLAYER_INSTR = {
  shoot: 'Daha çok/az şut', dribble: 'Daha çok/az çalım', cross: 'Daha çok/az orta', risk: 'Riskli pas', press: 'Daha çok/az pres',
  tackle: 'Sert/temkinli müdahale', forward: 'İleri çık / pozisyonunu koru', wide: 'Kenarda kal / içe kat et', runs: 'Arkaya koşu', tight: 'Yakın markaj',
  markPos: 'Adam adama markaj (rakip mevki)', crossTgt: 'Orta hedefi', roam: 'Serbest dolaş / yerinde kal', cutIn: 'İçe kat et / çizgiye in', channels: 'Kanallara koş', holdUp: 'Topu sakla', flair: 'Daha çok risk al',
};

/** Shouts: temporary (5–10 min) modifiers with a cost. */
export const SHOUTS = {
  encourage: { name: 'Cesaretlendir', dur: 600, morale: 0.04 },
  demand: { name: 'Daha fazlasını iste', dur: 600, morale: 0.03, work: 0.06, risk: 0.05, foul: 0.1 },
  calm: { name: 'Sakinleş', dur: 600, cmp: 0.05, foul: -0.15, risk: -0.08, tempo: -0.1 },
  focus: { name: 'Konsantre ol', dur: 600, con: 0.06, risk: -0.04 },
  press: { name: 'Bastırın', dur: 420, press: 1, stamina: 0.12 },
  tighten: { name: 'Kapanın', dur: 600, push: -4, risk: -0.1 },
  attack: { name: 'Hücuma çıkın', dur: 600, push: 4, risk: 0.12 },
  waste: { name: 'Oyunu yavaşlat', dur: 900, waste: 1, tempo: -0.2 },
};

/**
 * Pick a starting XI for a formation: greedy best role rating per slot, scarce slots first.
 * @param {any[]} players engine-adapted players (need at, pos, id, avail)
 * @param {Tactics} t
 * @returns {any[]} players in slot order
 */
export function pickXI(players, t) {
  const slots = FORMATIONS[t.formation];
  const used = new Set(); const out = new Array(slots.length);
  const avail = players.filter((p) => p.avail !== false);
  // honour explicit pids
  slots.forEach((s, i) => { const pid = t.slots?.[i]?.pid; if (pid != null) { const p = avail.find((x) => x.id == pid); if (p && !used.has(p.id)) { out[i] = p; used.add(p.id); } } });
  const order = slots.map((s, i) => i).sort((a, b) => (slots[a].g === 'GK' ? -1 : slots[b].g === 'GK' ? 1 : 0));
  // scarcity: fill each slot by the best-rated remaining player, slots with fewest natural candidates first
  const nat = (g) => avail.filter((p) => posFit(p.pos, g) >= 0.99).length;
  order.sort((a, b) => (slots[a].g === 'GK' ? -1 : 0) - (slots[b].g === 'GK' ? -1 : 0) || nat(slots[a].g) - nat(slots[b].g));
  for (const i of order) {
    if (out[i]) continue;
    const g = slots[i].g, role = t.slots?.[i]?.role;
    let best = null, bv = -1;
    const ss = slotSide(slots[i].slot);
    for (const p of avail) {
      if (used.has(p.id)) continue;
      const u = t.slots?.[i];
      // v2 slots (no legacy adj): combined in/out-of-possession suitability; migrated legacy slots: the legacy rating
      const ipSd = u && u.ip && !u.adj ? (IP_FORMATIONS[t.ipFormation || t.formation]?.find((d) => d.slot === u.ipSlot) || slots[i]) : null;
      let v = (ipSd ? slotRating(p, slots[i], ipSd, u) : roleRating(p, g, role)) * (0.88 + 0.12 * (p.cond ?? 100) / 100);
      if (ss) { const sides = (p.pos || []).map((c) => (/L$/.test(c) && c !== 'DC' ? -1 : /R$/.test(c) ? 1 : 0)); if (!sides.includes(ss) && sides.includes(-ss) && !sides.includes(0)) v *= 0.93; }
      if (v > bv) { bv = v; best = p; }
    }
    if (best) { out[i] = best; used.add(best.id); }
  }
  return out;
}

/** Preset choices per AI style (§7 phase D). */
export const AI_PRESETS = { possession: ['pozisyon', 'bekler-iceride'], pressing: ['onde-pres'], counter: ['blok-kontra'], wing: ['kanat'], defensive: ['uclu', 'dengeli'], balanced: ['dengeli'] };
/** Per slot, keep the preset role or the group default, whichever the best available player for that slot rates higher in. */
function chooseRoles(t, players) {
  const oopDefs = FORMATIONS[t.formation], ipDefs = IP_FORMATIONS[t.ipFormation || t.formation];
  const xi = pickXI(players, normTactics(t));
  t.slots.forEach((u, i) => {
    const p = xi[i]; if (!p) return; const so = oopDefs[i], si = ipDefs.find((d) => d.slot === u.ipSlot) || so;
    const ipC = [u.ip, DEFAULT_IP[si.g]], oopC = [u.oop, DEFAULT_OOP[so.g]];
    // the preset role is kept unless the default suits this player clearly better (ties favour the preset's plan)
    if (roleRatingPhase(p, si.g, ipC[1], 'ip') > roleRatingPhase(p, si.g, ipC[0], 'ip') + 0.8) u.ip = ipC[1];
    if (roleRatingPhase(p, so.g, oopC[1], 'oop') > roleRatingPhase(p, so.g, oopC[0], 'oop') + 0.8) u.oop = oopC[1];
  });
}

/**
 * AI pre-match tactic: from manager style + relative strength. Some counter-play against the
 * opponent's known shape (e.g. vs a high line, play more direct; vs a low block, more width/crosses).
 * @param {{style?:string, rel:number, oppTactics?:Tactics, rng?:()=>number}} o rel = our strength - theirs (attr points)
 */
export function aiTactics(o) {
  const r = o.rng || makeRng('ai:' + (o.style || '') + ':' + (o.rel || 0)); const rel = o.rel || 0;
  const styles = { possession: { formation: r() < 0.6 ? '4-3-3' : '4-1-4-1', tempo: 2, direct: 1, press: 3, engage: 3, line: 3, cpress: true, playOut: true, cross: 0, width: 3 },
    // counter: the blok-kontra recipe (low engagement, mid line). Line 1 on top of engage 1 measured −0.36…−0.50 xGD vs the default
    // (n=60–80: the deep line plus a passive front concedes about +4.5 shots); line 2 measures −0.16…−0.23
    counter: { formation: ['4-4-2', '4-2-3-1', '4-4-1-1'][Math.floor(r() * 3)], direct: 3, counter: true, engage: 1, line: 2, press: 1, cross: 1, tempo: 3 },
    pressing: { formation: r() < 0.5 ? '4-2-3-1' : '4-3-3', press: 3, engage: 3, line: 3, cpress: true, tempo: 3 },
    wing: { formation: ['4-3-3', '4-1-4-1', '4-4-2'][Math.floor(r() * 3)], width: 3, cross: 2, crossType: 'high' },
    balanced: { formation: ['4-2-3-1', '4-3-3', '4-4-2', '3-5-2'][Math.floor(r() * 4)] },
    defensive: { formation: ['4-1-4-1', '4-4-2', '5-3-2', '5-4-1'][Math.floor(r() * 4)], mentality: 2, engage: 1, line: 1, counter: true } };
  const keys = Object.keys(styles);
  const style = styles[o.style] ? o.style : keys[Math.floor(r() * keys.length)];
  const t = Object.assign(defaultTactics(), styles[style]);
  // v2 roles (design note §7 phase D): each style plays a preset pair of shapes and roles; the style's instructions stay
  // the style's out-of-possession formation is kept (world variety); a preset is used when one fits it, else the default v2 roles
  if (o.v2 !== false) {
    const opts = (AI_PRESETS[style] || ['dengeli']).filter((id) => PRESETS.find((P) => P.id === id)?.oop === t.formation);
    const pick = r();
    if (opts.length && pick < 0.75) {
      const pid = opts[Math.floor(pick / 0.75 * opts.length)];
      const ps = presetSlots(pid, o.prevSlots || []);
      Object.assign(t, ps.tac || {}); // the preset's own team instructions (measured as a package)
      t.formation = ps.formation; t.ipFormation = ps.ipFormation; t.slots = ps.slots; t.ipMap = `${ps.formation}>${ps.ipFormation || ps.formation}`; t.preset = pid;
    } else {
      // the legacy default roles in their v2 form (e.g. ST i_af/o_sth, W i_w/o_whi): the v2 default table is the cautious choice
      // (−0.29 xGD against the legacy default over 120 matches; the migrated roles measure +0.05)
      t.ipFormation = null; t.ipMap = `${t.formation}>${t.formation}`;
      const mig = normTactics({ formation: t.formation });
      t.slots = mig.slots.map((u) => { const old = (o.prevSlots || []).find((q) => q && q.slot === u.slot);
        return { slot: u.slot, ipSlot: u.slot, ip: u.ip, oop: u.oop, pid: old?.pid, pi: old?.pi || {} }; });
    }
    if (o.players && o.players.length >= 11) chooseRoles(t, o.players);
  }
  t.mentality = Math.max(1, Math.min(5, (t.mentality || 3) + (rel > 1.4 ? 1 : rel < -1.4 ? -1 : 0)));
  const op = o.oppTactics;
  if (op) {
    if (op.line === 3 && t.direct < 3 && r() < 0.6) t.direct = Math.min(3, t.direct + 1); // exploit space behind
    if (op.engage === 1 && op.line === 1 && r() < 0.6) { t.width = 3; t.cross = Math.max(1, t.cross); t.mentality = Math.min(5, t.mentality + (rel > 0 ? 1 : 0)); }
    if (op.press === 3 && r() < 0.5) t.direct = Math.max(t.direct, 2);
  }
  return normTactics(t);
}

// ───────────────────────── metadata for the UI ─────────────────────────
// Every option: id (tactics key), Turkish label, group ('poss' | 'trans' | 'def'), values [{v, l, benefit, cost}] and the roles it applies to
// (null = whole team). Benefits/costs are what the simulation actually does (see teamParams / brain.js / engine.js).
const V = (v, l, benefit = null, cost = null) => ({ v, l, benefit, cost });
const OFF_ON = (benefit, cost) => [V(false, 'Kapalı'), V(true, 'Açık', benefit, cost)];

/** Team instructions. */
export const TACTIC_META = [
  // ── in possession
  { id: 'mentality', group: 'poss', label: 'Mentalite', hint: 'Risk alma ve hücuma katılan oyuncu sayısı', values: [
    V(1, 'Çok savunma', 'Top kaybında arkada hep kalabalık', 'Hücumda az oyuncu, az pozisyon'), V(2, 'Temkinli', 'Dengeli geçiş savunması', 'Hücum daha yavaş gelişir'), V(3, 'Dengeli'),
    V(4, 'Hücum', 'Ceza sahasına daha çok oyuncu', 'Kontrada arkada daha az oyuncu'), V(5, 'Tam hücum', 'Rakibi kendi alanına hapsedersin', 'Kontra atakta savunma çok açık')] },
  { id: 'direct', group: 'poss', label: 'Pas mesafesi', hint: 'Kısa paslar mı uzun toplar mı', values: [
    V(1, 'Kısa', 'Top kontrolü ve pas isabeti artar', 'Hücum yavaşlar, presle kendi alanında hata'), V(2, 'Karışık'), V(3, 'Direkt', 'Pres atlanır, top hızla ileri gider', 'Pas isabeti düşer')] },
  { id: 'passStyle', group: 'poss', label: 'Pas hedefi', hint: 'Ayağa mı boşluğa mı', values: [
    V('mixed', 'Karışık'), V('feet', 'Ayağa', 'Pas isabeti artar, top kaybı azalır', 'Ara pas ve arkaya koşu azalır'),
    V('space', 'Boşluğa', 'Daha çok ara pas ve savunma arkasına koşu', 'Pas isabeti düşer, ofsayt artar')] },
  { id: 'tempo', group: 'poss', label: 'Tempo', values: [
    V(1, 'Sakin', 'Daha az top kaybı', 'Rakip yerleşir, oyuncular daha az yorulur ama atak yavaş'), V(2, 'Normal'), V(3, 'Hızlı', 'Rakip yerleşmeden bitirilir', 'Aceleci kararlar, daha çok yorgunluk')] },
  { id: 'width', group: 'poss', label: 'Hücum genişliği', values: [
    V(1, 'Dar', 'Merkezde kısa pas üçgenleri', 'Kanatlar boş, ortalar az'), V(2, 'Normal'), V(3, 'Geniş', 'Savunma açılır, kanatta bire bir', 'Hatlar arası uzar, merkezden kontra')] },
  { id: 'focus', group: 'poss', label: 'Hücum yönü', values: [
    V('mixed', 'Karışık'), V('left', 'Sol kanat', 'Sol kanatta sayı üstünlüğü, daha çok orta', 'Tek taraflı, rakip kolay kapatır'),
    V('centre', 'Merkez', 'Kısa yoldan kaleye, daha az orta', 'Kalabalık merkezde top kaybı'), V('right', 'Sağ kanat', 'Sağ kanatta sayı üstünlüğü, daha çok orta', 'Tek taraflı, rakip kolay kapatır')] },
  { id: 'overlapL', group: 'poss', label: 'Sol bek bindirmesi', roles: ['FB', 'WB'], values: [
    V(-1, 'İçeriden (underlap)', 'Ceza sahası köşesinde fazladan adam', 'Bek merkeze girer, kanat arkası boş'), V(0, 'Role göre'),
    V(1, 'Dışarıdan (overlap)', 'Kanatta 2’ye 1, ortalar artar', 'Bek ileride kalır, arkası boş')] },
  { id: 'overlapR', group: 'poss', label: 'Sağ bek bindirmesi', roles: ['FB', 'WB'], values: [
    V(-1, 'İçeriden (underlap)', 'Ceza sahası köşesinde fazladan adam', 'Bek merkeze girer, kanat arkası boş'), V(0, 'Role göre'),
    V(1, 'Dışarıdan (overlap)', 'Kanatta 2’ye 1, ortalar artar', 'Bek ileride kalır, arkası boş')] },
  { id: 'cross', group: 'poss', label: 'Orta sıklığı', values: [
    V(0, 'Az', 'Atak sabırla içeriden gelişir', 'Kafa topu silahı kullanılmaz'), V(1, 'Normal'), V(2, 'Sık', 'Ceza sahasına daha çok top', 'Ortaların çoğu rakipte kalır')] },
  { id: 'crossType', group: 'poss', label: 'Orta tipi', values: [
    V('mixed', 'Karışık'), V('low', 'Yerden', 'Kısa ve hızlı forvetler için isabetli', 'Kalabalık ceza sahasında kesilir'),
    V('high', 'Havadan', 'Uzun boylu forvetlere hava topu', 'Kaleci ve stoperler daha çok keser'),
    V('whipped', 'Sert (kavisli)', 'Kaleci zor çıkar, savunma geri koşarken yakalar', 'İsabet düşer')] },
  { id: 'earlyCross', group: 'poss', label: 'Erken orta', values: OFF_ON('Savunma yerleşmeden top ceza sahasına', 'Uzaktan ortaların isabeti düşük') },
  { id: 'workBox', group: 'poss', label: 'Topu ceza sahasına taşı', values: OFF_ON('Daha net pozisyon, uzaktan şut azalır', 'Daha az şut, kalabalıkta top kaybı') },
  { id: 'shoot', group: 'poss', label: 'Şut', values: [
    V(0, 'Az', 'Daha iyi pozisyon aranır', 'Şut sayısı düşer'), V(1, 'Normal'), V(2, 'Gördüğün yerden', 'Daha çok şut, uzaktan gol şansı', 'Düşük kaliteli şutlar, top kaybı')] },
  { id: 'dribble', group: 'poss', label: 'Savunmanın üzerine git', values: [
    V(0, 'Az', 'Top kaybı azalır', 'Bire bir üstünlük kullanılmaz'), V(1, 'Normal'), V(2, 'Çok', 'Savunma bozulur, faul kazanılır', 'Top kaybı ve kontra riski')] },
  { id: 'creative', group: 'poss', label: 'Yaratıcılık', values: [
    V(1, 'Disiplinli', 'Plan uygulanır, yer tutma düzgün', 'Öngörülebilir, rakip kolay okur'), V(2, 'Normal'),
    V(3, 'Serbest', 'Daha çok çalım, beceri ve sürpriz', 'Şekil bozulur, kararlar dalgalı')] },
  { id: 'distTo', group: 'poss', label: 'Oyun kurma hedefi', hint: 'Kaleci ve stoperlerin topu kime verdiği', values: [
    V('mixed', 'Karışık'), V('cbs', 'Stoperlere', 'Güvenli kısa başlangıç', 'Pres altında stoperler zorlanır'),
    V('fbs', 'Beklere', 'Kanattan pres kırılır', 'Kenar çizgisinde sıkıştırılma riski'),
    V('playmaker', 'Oyun kurucuya', 'Top en iyi pasörden çıkar', 'Rakip onu kapatırsa oyun tıkanır'),
    V('targetman', 'Hedef forvete', 'Uzun topla pres atlanır, ikinci toplar', 'Topu kaybetme oranı yüksek')] },
  { id: 'gkDist', group: 'poss', label: 'Kaleci dağıtımı', values: [
    V('mixed', 'Karışık'), V('short', 'Kısa', 'Top kontrolü korunur', 'Önde pres yapan rakibe karşı riskli'), V('long', 'Uzun', 'Pres atlanır, top rakip yarı sahaya', 'Topa sahip olma düşer')] },
  { id: 'waste', group: 'poss', label: 'Zaman geçir', hint: 'Öndeyken', values: [
    V(0, 'Hayır'), V(1, 'Biraz', 'Maç yavaşlar, skor korunur', 'Hakem sarı kart gösterebilir, uzatma artar'), V(2, 'Çok', 'Rakip ritim bulamaz', 'Kart ve uzatma riski')] },
  // ── transition
  { id: 'counter', group: 'trans', label: 'Top kazanınca', values: [
    V(false, 'Şekli koru', 'Top kaybı az, dengeli', 'Kontra fırsatları kaçar'), V(true, 'Kontra atak', 'Rakip dağınıkken hızlı atak', 'Aceleci paslar, top kaybı')] },
  { id: 'cpress', group: 'trans', label: 'Top kaybedince', values: [
    V(false, 'Geri çekil', 'Savunma yerleşir, kondisyon korunur', 'Rakip rahat çıkar'), V(true, 'Karşı pres', 'Topu hemen geri kazanma', 'Kondisyon düşer, pres kırılırsa arka boş')] },
  { id: 'gkSpeed', group: 'trans', label: 'Kalecinin topu çıkarması', values: [
    V('normal', 'Normal'), V('quick', 'Hızlı', 'Rakip yerleşmeden kontra', 'Aceleci, isabetsiz dağıtım'), V('slow', 'Yavaş', 'Takım yerleşir, oyun sakinler', 'Kontra fırsatı kalmaz')] },
  // ── out of possession
  { id: 'engage', group: 'def', label: 'Pres hattı', values: [
    V(1, 'Alçak', 'Arkada boşluk yok', 'Rakip rahat top tutar'), V(2, 'Orta'), V(3, 'Yüksek', 'Top rakip yarı sahada kazanılır', 'Pres kırılırsa geniş alan')] },
  { id: 'line', group: 'def', label: 'Savunma çizgisi', values: [
    V(1, 'Derin', 'Arkaya top atılamaz', 'Rakip ceza sahası önünde rahat'), V(2, 'Normal'), V(3, 'Yüksek', 'Takım kompakt, ofsayt artar', 'Savunma arkasına top')] },
  { id: 'stepUp', group: 'def', label: 'Çizgiyi çıkarma', hint: 'Baskısız pasöre ve geri pasa tepki', values: [
    V(1, 'Geri çekil', 'Arkaya top atmak zorlaşır', 'Rakip ceza sahası önüne yerleşir'), V(2, 'Normal'), V(3, 'Öne çık', 'Rakip sıkışır, ofsayt artar', 'Arkaya atılan topa açık')] },
  { id: 'trap', group: 'def', label: 'Ofsayt taktiği', values: OFF_ON('Forvetler daha sık ofsayta düşer', 'İyi zamanlanmış koşuda kaleyle karşı karşıya') },
  { id: 'press', group: 'def', label: 'Pres şiddeti', values: [
    V(1, 'Az', 'Kondisyon ve şekil korunur', 'Rakip rahat oyun kurar'), V(2, 'Normal'), V(3, 'Çok', 'Top kazanma artar', 'Yorgunluk, faul, pres kırılırsa boşluk')] },
  { id: 'trigger', group: 'def', label: 'Pres tetiği', hint: 'Takılan veya geriye dönen rakibe ne kadar çabuk basılır', values: [
    V(1, 'Seyrek', 'Kondisyon korunur, şekil bozulmaz', 'Rakip topu rahat dolaştırır'), V(2, 'Normal'), V(3, 'Sık', 'Rakip hiç rahat bırakılmaz', 'Daha çok koşu, arkada boşluk')] },
  { id: 'preventShort', group: 'def', label: 'Kısa kale vuruşunu engelle', values: OFF_ON('Rakip uzun oynamaya zorlanır', 'Forvetler yorulur, aşılırsa arkada az adam') },
  { id: 'force', group: 'def', label: 'Rakibi yönlendir', values: [
    V('mixed', 'Karışık'), V('outside', 'Kenara', 'Merkez kapanır, şut ihtimali azalır', 'Daha çok orta yenir'),
    V('inside', 'İçeriye', 'Kanattan orta azalır', 'Merkezde kalabalık, şut ihtimali artar')] },
  { id: 'dwidth', group: 'def', label: 'Savunma genişliği', values: [
    V(1, 'Dar', 'Merkez kapalı', 'Kanatlar ve ortalar açık'), V(2, 'Normal'), V(3, 'Geniş', 'Kanatlar kapalı', 'Hatlar arası açılır')] },
  { id: 'marking', group: 'def', label: 'Markaj', values: [
    V('zonal', 'Alan', 'Şekil korunur', 'Bölgeler arasında boş adam kalabilir'), V('man', 'Adam adama', 'Her rakip birine emanet', 'Markajcı sürüklenir, alan açılır, yorgunluk')] },
  { id: 'tightMark', group: 'def', label: 'Yakın markaj', values: OFF_ON('Rakip topu rahat alamaz', 'Faul artar, dönüşte arkada kalınır') },
  { id: 'tackle', group: 'def', label: 'Müdahale', values: [
    V(1, 'Ayakta kal', 'Faul ve kart az', 'Top kazanma düşük'), V(2, 'Normal'), V(3, 'Sert', 'Daha çok top kazanır', 'Faul, kart, penaltı riski')] },
];

const OUT = ['CB', 'FB', 'WB', 'DM', 'CM', 'WM', 'W', 'AM', 'ST'];
const LR = (k, label, lo, hi, groups, lb, lc, hb, hc, extra = {}) => ({ id: k, label, groups, values: [V(-1, lo, lb, lc), V(0, 'Role göre'), V(1, hi, hb, hc)], ...extra });
/** Player instructions (the `pi` map of a slot). `groups` = slot groups it applies to; `notRoles` = roles where it makes no sense. */
export const PI_META = [
  LR('press', 'Baskı', 'Daha az bas', 'Daha çok bas', OUT, 'Kondisyon ve yer korunur', 'Rakip rahat oynar', 'Rakip topla rahat edemez', 'Yorulur, arkasında boşluk'),
  LR('tackle', 'Müdahale', 'Ayakta kal', 'Sert gir', OUT, 'Kart riski düşer', 'Top kazanma azalır', 'Daha çok top kazanır', 'Faul ve kart riski'),
  { id: 'tight', label: 'Yakın markaj', groups: OUT, values: [V(0, 'Role göre'), V(1, 'Yakın marke et', 'Rakibi rahat bırakmaz', 'Alanı boşalır, faul artar')] },
  { id: 'markPos', label: 'Adam adama markaj', hint: 'Rakip mevki kodu (ör. ST, AMC, AML)', groups: ['CB', 'FB', 'WB', 'DM', 'CM', 'WM'], values: [V('', 'Yok'),
    ...['ST', 'STL', 'STR', 'AMC', 'AML', 'AMR', 'ML', 'MR', 'MC', 'MCL', 'MCR', 'DM'].map((c) => V(c, c, 'O oyuncu hep gölgesinde', 'Kendi bölgesini bırakır'))] },
  LR('shoot', 'Şut', 'Daha az şut', 'Daha çok şut', ['FB', 'WB', 'DM', 'CM', 'WM', 'W', 'AM', 'ST'], 'Daha iyi pozisyon arar', 'Şut sayısı düşer', 'Uzaktan da dener', 'Düşük kaliteli şutlar'),
  LR('dribble', 'Çalım', 'Daha az çalım', 'Daha çok çalım', ['FB', 'WB', 'DM', 'CM', 'WM', 'W', 'AM', 'ST'], 'Top kaybı azalır', 'Bire bir kullanılmaz', 'Savunmayı bozar, faul kazanır', 'Top kaybı artar'),
  LR('risk', 'Pas riski', 'Kısa ve güvenli', 'Kilit paslar dene', ['GK', ...OUT], 'Top kaybı azalır', 'Atak yavaşlar', 'Daha çok kilit pas', 'Top kaybı artar'),
  LR('cross', 'Orta', 'Daha az orta', 'Daha çok orta', ['FB', 'WB', 'WM', 'W', 'CM', 'AM'], 'Atak içeriden gelişir', 'Kafa topu silahı kullanılmaz', 'Ceza sahasına daha çok top', 'Ortaların çoğu rakipte kalır', { notRoles: ['ifb', 'nfb'] }),
  { id: 'crossTgt', label: 'Orta hedefi', groups: ['FB', 'WB', 'WM', 'W', 'CM', 'AM'], notRoles: ['ifb'], values: [V('', 'Karışık'),
    V('near', 'Ön direk', 'Kaleciye uzak, hızlı forvet için', 'Tek adama bağlı'), V('far', 'Arka direk', 'Savunmanın arkasında boş adam', 'Uzun yol, kaleci yetişebilir'),
    V('centre', 'Penaltı noktası', 'Koşarak gelen oyunculara', 'Stoperlerin bölgesi'), V('tm', 'Hedef forvet', 'Hava hakimiyeti olana', 'Rakip onu çift marke eder')] },
  LR('forward', 'Hücuma katılma', 'Pozisyonunu koru', 'İleri çık', ['FB', 'WB', 'DM', 'CM', 'WM', 'AM'], 'Arkada denge korunur', 'Hücumda bir kişi eksik', 'Hücuma bir oyuncu daha', 'Arkasında boşluk kalır'),
  LR('roam', 'Serbestlik', 'Yerinde kal', 'Serbest dolaş', ['DM', 'CM', 'WM', 'W', 'AM', 'ST'], 'Şekil korunur', 'Rakip kolay okur', 'Boş alanı bulur, markajdan kaçar', 'Takım şekli bozulur', { notRoles: ['anc', 'trq'] }),
  LR('wide', 'Genişlik', 'İçe kat et / dar dur', 'Kenarda kal', ['FB', 'WB', 'WM', 'W', 'CM', 'AM', 'ST'], 'Merkezde sayı üstünlüğü', 'Kanat boş kalır', 'Saha genişler', 'Merkezde bir kişi eksik'),
  LR('cutIn', 'Topla hareket', 'Çizgiye in', 'İçe kat et', ['FB', 'WB', 'WM', 'W', 'AM'], 'Ortaya çıkar, kanatta 1’e 1', 'Şut açısı kapanır', 'Güçlü ayağına şut açısı', 'Kalabalık merkezde top kaybı'),
  { id: 'channels', label: 'Kanallara koş', groups: ['ST', 'AM', 'W'], values: [V(0, 'Role göre'), V(1, 'Stoper-bek arasına koş', 'Savunmayı açar, kanaldan top alır', 'Ceza sahasında daha az bulunur')] },
  { id: 'holdUp', label: 'Topu sakla', groups: ['ST', 'AM'], notRoles: ['tm'], values: [V(0, 'Role göre'), V(1, 'Sırtı dönük topu sakla', 'Takım öne çıkmaya zaman bulur', 'Atak yavaşlar, top kaybı riski')] },
  LR('runs', 'Arkaya koşu', 'Koşu yapma', 'Daha çok koşu', ['FB', 'WB', 'CM', 'WM', 'W', 'AM', 'ST'], 'Oyun kurulumuna yardım', 'Savunma arkası tehdit edilmez', 'Savunma arkası tehdit edilir', 'Ofsayt ve yorgunluk'),
  { id: 'flair', label: 'Daha çok risk al', groups: ['FB', 'WB', 'DM', 'CM', 'WM', 'W', 'AM', 'ST'], values: [V(0, 'Role göre'), V(1, 'Risk al', 'Beceri, uzaktan şut, kilit pas', 'Top kaybı artar')] },
];
const PI_BY_ID = Object.fromEntries(PI_META.map((M) => [M.id, M]));
/** Alias used by the UI. */
export const PLAYER_INSTR_META = PI_META;

/** Opposition instructions per opponent slot (tactics.opp[slotCode]). The foot option needs player foot data (always present in T1 worlds). */
export const OI_META = [
  { id: 'tight', label: 'Markaj', values: [V(0, 'Normal'), V(1, 'Yakın markaj', 'Topu rahat alamaz', 'Markajcısı yerinden çıkar, alan açılır')] },
  { id: 'press', label: 'Baskı', values: [V(-1, 'Hiç basma', 'Şekil korunur', 'Topla rahat oynar'), V(0, 'Normal'), V(1, 'Her zaman bas', 'Top ayağında oyalanamaz', 'Baskı kırılırsa arkası boş, yorgunluk')] },
  { id: 'tackle', label: 'Müdahale', values: [V(-1, 'Ayakta kal', 'Faul ve kart riski düşük', 'Rahat çalım atar'), V(0, 'Normal'), V(1, 'Sert gir', 'Top kazanma artar', 'Kart ve penaltı riski')] },
  { id: 'foot', label: 'Ayak', values: [V(0, 'Serbest'), V(1, 'Zayıf ayağına zorla', 'Pas, orta ve şut kalitesi düşer', 'Baskı yapan oyuncu güçlü tarafı açık bırakır')] },
];

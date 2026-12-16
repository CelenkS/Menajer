// Team tactics, instructions and shouts for Menajer 26.
// Every instruction maps to engine parameters (teamParams) with a benefit AND a cost.
import { FORMATIONS, DEFAULT_ROLE, ROLES, roleRating, posFit, slotSide } from './roles.js';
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
  const slots = FORMATIONS[o.formation];
  o.slots = slots.map((s, i) => {
    const u = (t?.slots && t.slots[i]) || {};
    let role = u.role && ROLES[u.role] && ROLES[u.role].g.includes(s.g) ? u.role : DEFAULT_ROLE[s.g][0];
    const R = ROLES[role];
    const duty = R.duties.includes(u.duty) ? u.duty : (R.duties.includes(DEFAULT_ROLE[s.g][1]) ? DEFAULT_ROLE[s.g][1] : R.duties[0]);
    return { slot: s.slot, role, duty, pid: u.pid, pi: normPI(u.pi, s.g, role) };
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
    risk: 1 + (m > 0 ? 0.32 : 0.12) * m,
    loseCost: 1 - 0.32 * m,
    // Bodies forward in possession (m). Cost: fewer players behind the ball on turnovers.
    push: 7 * m, restBias: -0.35 * m,
    // Tempo: decision speed and hold time. Cost: lower pass accuracy, more stamina drain.
    hold: 1 - 0.28 * tp, passErr: 1 + 0.22 * tp + (m > 0 ? 0.05 * m : 0), rush: 1 + 0.25 * tp, staminaT: 1 + 0.08 * tp + 0.06 * Math.max(0, en) + 0.05 * Math.max(0, ln) + 0.05 * Math.max(0, m) + (t.cpress ? 0.04 : 0), // aggressive set-ups tire the whole team
    // Width in possession. Cost: longer passes between lines, more vulnerable to central counters.
    width: 1 + 0.13 * wd,
    // Directness: longer, more vertical passing. Cost: lower completion, less control.
    direct: dr, longBias: 0.55 * dr - 0.45 * m, shortBias: -0.35 * dr,
    // Line of engagement: where pressing starts (defending-frame x of the ball beyond which we press).
    engageX: 62 + 10 * en, frontX: 62 + 10 * en,
    // Defensive line height (defending-frame x of back line when ball is in midfield). Cost (high): space behind; (low): concede territory.
    lineX: 33 + 8 * ln, lineMin: 12 + 3 * ln,
    // Pressing intensity: closing-down distance & tackle eagerness & pressers. Cost: stamina, fouls, gaps when bypassed.
    pressDist: 3.5 - 0.55 * pr, pressRate: 1 + 0.22 * pr, pressers: 1 + (pr > 0 ? 1 : 0), staminaP: 1 + 0.3 * pr,
    // Defensive width (compactness). Narrow: protects centre, concedes crosses. Wide: the opposite.
    dwidth: 0.62 + 0.08 * dw,
    counter: t.counter, cpress: t.cpress, playOut: t.playOut,
    cross: [0.45, 1, 1.75][t.cross], crossType: t.crossType,
    waste: t.waste, trap: t.trap,
    // Tackling: win rate vs foul/card rate.
    tackleRate: [0.75, 1, 1.25][t.tackle - 1], foulMul: [0.62, 1, 1.5][t.tackle - 1], tackleWin: [-0.12, 0, 0.1][t.tackle - 1],
    man: t.marking === 'man',
    shoot: [0.68, 1, 1.4][t.shoot], dribble: [0.7, 1, 1.35][t.dribble],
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
    earlyCross: t.earlyCross, crossX: t.earlyCross ? 56 : 68,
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

/** Player-instruction keys and their scale (-1/0/+1). */
export const PLAYER_INSTR = {
  shoot: 'Daha çok/az şut', dribble: 'Daha çok/az çalım', cross: 'Daha çok/az orta', risk: 'Riskli pas', press: 'Daha çok/az pres',
  tackle: 'Sert/temkinli müdahale', forward: 'İleri çık / pozisyonunu koru', wide: 'Kenarda kal / içe kat et', runs: 'Arkaya koşu', tight: 'Yakın markaj',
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
      let v = roleRating(p, g, role) * (0.88 + 0.12 * (p.cond ?? 100) / 100);
      if (ss) { const sides = (p.pos || []).map((c) => (/L$/.test(c) && c !== 'DC' ? -1 : /R$/.test(c) ? 1 : 0)); if (!sides.includes(ss) && sides.includes(-ss) && !sides.includes(0)) v *= 0.93; }
      if (v > bv) { bv = v; best = p; }
    }
    if (best) { out[i] = best; used.add(best.id); }
  }
  return out;
}

/**
 * AI pre-match tactic: from manager style + relative strength. Some counter-play against the
 * opponent's known shape (e.g. vs a high line, play more direct; vs a low block, more width/crosses).
 * @param {{style?:string, rel:number, oppTactics?:Tactics, rng?:()=>number}} o rel = our strength - theirs (attr points)
 */
export function aiTactics(o) {
  const r = o.rng || makeRng('ai:' + (o.style || '') + ':' + (o.rel || 0)); const rel = o.rel || 0;
  const styles = { possession: { formation: '4-3-3', tempo: 2, direct: 1, press: 3, engage: 3, line: 3, cpress: true, playOut: true, cross: 0, width: 3 },
    counter: { formation: r() < 0.5 ? '4-4-2' : '4-2-3-1', direct: 3, counter: true, engage: 1, line: 1, press: 1, cross: 1, tempo: 3 },
    pressing: { formation: '4-2-3-1', press: 3, engage: 3, line: 3, cpress: true, tempo: 3 },
    wing: { formation: ['4-3-3', '4-1-4-1', '4-4-2'][Math.floor(r() * 3)], width: 3, cross: 2, crossType: 'high' },
    balanced: { formation: ['4-2-3-1', '4-3-3', '4-4-2', '3-5-2'][Math.floor(r() * 4)] },
    defensive: { formation: ['4-1-4-1', '4-4-2', '5-3-2'][Math.floor(r() * 3)], mentality: 2, engage: 1, line: 1, counter: true } };
  const keys = Object.keys(styles);
  const style = styles[o.style] ? o.style : keys[Math.floor(r() * keys.length)];
  const t = Object.assign(defaultTactics(), styles[style]);
  t.mentality = Math.max(1, Math.min(5, (t.mentality || 3) + (rel > 1.4 ? 1 : rel < -1.4 ? -1 : 0)));
  const op = o.oppTactics;
  if (op) {
    if (op.line === 3 && t.direct < 3 && r() < 0.6) t.direct = Math.min(3, t.direct + 1); // exploit space behind
    if (op.engage === 1 && op.line === 1 && r() < 0.6) { t.width = 3; t.cross = Math.max(1, t.cross); t.mentality = Math.min(5, t.mentality + (rel > 0 ? 1 : 0)); }
    if (op.press === 3 && r() < 0.5) t.direct = Math.max(t.direct, 2);
  }
  return normTactics(t);
}

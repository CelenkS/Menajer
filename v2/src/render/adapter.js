/**
 * Engine adapter: wraps T2's match engine (src/match/engine.js createMatch API) into the presentation contract
 * the renderer, director, HUD and sound use (the same contract as tests/fixtures/mock-match.js).
 *
 * Presentation contract
 *  state: { t (monotonic sim seconds), clock (match clock s), minute (int), minLabel ('45+2'), half (period), phase
 *           ('pre'|'live'|'restart'|'ht'|'pens'|'ft'), brk ('ht'|'ftb'|'etb'|null), score, poss, dir [home,away] (+1 → x=105),
 *           ball {x,y,z,owner:id|null}, players [{id,side,num,name,short,pos,gk,x,y,vx,vy,on,card,cond,inj,goals,rating}],
 *           teams [{name,short,abbr,colors,stats,tactics,subsLeft,bench,shout}], restart, pens {score,kicks,n}|null, possPct, added }
 *  events (normalised, all with t = monotonic seconds and min = int minute):
 *    pass{by,to,kind,x0,y0,x1,y1,gk?,how?}  intercept  skill{k,by,vs,success,name}  dribble{by,vs,success}  tackle{by,vs,success,slide}
 *    foul{by,vs,x,y}  card{pid,side,card:'y'|'r',second}  injury{pid,side}  penalty{side}
 *    shot{by,side,xg,power,header,pen,fk,to:[y,z],outcome,dist}  post{side,by,bar}  save{by,vs,side,catch,kind,z,dive,xg}
 *    block{by,vs}  miss{by,side,xg}  gk{k:'claim'|'punch',by,side}  header{by,clear}  goal{side,by,ast,how,score,chainStart,xg,og}
 *    restart{kind,side,taker}  whistle{k:'start'|'ht'|'ft'|'foul'|'pens'}  half{k:'ht'|'ft'}  pens{k:'start'|'end',winner}
 *    penkick{side,by,gk,scored,score,dive,z}  sub{side,out,in}  shout{side,k}  tactics{side}  offside{by,side}  added{add}  raw (original event)
 * @module render/adapter
 */
import { computeRatings } from '../match/ratings.js';
import { createVizSampler } from './viz.js';

const DT = 0.1;
/** Seconds of ball possession sampled before the possession share is shown (before that it reads 0/100 or 100/0). */
const POSS_MIN_S = 20;
const SKILL_MAP = { dragback: 'feint', croqueta: 'elastico' };
const SKILL_TR = { stepover: 'Makas', roulette: 'Ruleta', elastico: 'Elastico', nutmeg: 'Bacak arası', heel: 'Topuk pası', rabona: 'Rabona', feint: 'Vücut çalımı', dragback: 'Geri çekme', croqueta: 'Kroket' };
const PHASE = { pre: 'pre', play: 'live', dead: 'restart', ht: 'ht', ftb: 'ht', etb: 'ht', pens: 'pens', end: 'ft' };
const hashI = (n) => { let h = (Number(n) * 2654435761) >>> 0; h ^= h >>> 13; return h; };

/**
 * Pure mapping of one raw engine event to zero or more presentation events.
 * @param {any} e raw event @param {{t:number, ball:{x:number,y:number,z:number}, flight:any, lastShot:any, held:Set<any>, chainStart:number[], gkOf:(side:number)=>any, posOf:(id:any)=>any, minute:number}} c
 * @returns {any[]}
 */
export function normalizeEvent(e, c) {
  const base = { t: c.t, min: c.minute, raw: e };
  const out = [];
  const add = (o) => { out.push(Object.assign({}, base, o)); };
  switch (e.type) {
    case 'pass': {
      const p = c.posOf(e.by); const gk = !!(p && p.gk);
      const d = Math.hypot((e.tx || 0) - (e.x || 0), (e.ty || 0) - (e.y || 0));
      let kind = e.kind === 'long' || e.kind === 'clear' ? 'long' : e.kind === 'cross' || e.kind === 'cutback' ? 'cross' : e.kind === 'through' ? 'through' : d > 30 ? 'long' : 'short';
      let how;
      if (gk) { // the engine names the distribution (keeper 'distribute' just before the pass); older engines: infer from distance
        const eh = c.gkHow && c.gkHow.get(e.by); if (c.gkHow) c.gkHow.delete(e.by);
        how = eh ? (eh === 'roll' ? 'roll' : eh === 'throw' ? 'throw' : eh === 'goalkick' ? 'goalkick' : 'kick') : c.held.has(e.by) ? (d < 22 ? 'roll' : d < 40 ? 'throw' : 'kick') : 'kick'; c.held.delete(e.by); }
      if (e.kind === 'throw') { add({ type: 'throwin', by: e.by, to: e.to, side: e.side }); break; }
      add({ type: 'pass', by: e.by, to: e.to, side: e.side, ok: e.ok, kind, x0: e.x, y0: e.y, x1: e.tx, y1: e.ty, gk: gk || undefined, how });
      break;
    }
    case 'cross': if (!e.blocked && e.tx != null) add({ type: 'pass', by: e.by, to: e.to, side: e.side, kind: 'cross', x0: e.x, y0: e.y, x1: e.tx, y1: e.ty }); break;
    case 'interception': add({ type: 'intercept', by: e.by, vs: e.from, side: e.side }); break;
    case 'skill': { const k = SKILL_MAP[e.k] || e.k; add({ type: 'skill', k, kRaw: e.k, by: e.by, vs: e.vs, side: e.side, success: e.success !== false && e.ok !== false, name: e.name || SKILL_TR[e.k] || e.k }); break; }
    case 'dribble': add({ type: 'dribble', by: e.by, vs: e.vs, side: e.side, success: !!e.ok }); break;
    case 'tackle': add({ type: 'tackle', by: e.by, vs: e.vs, side: e.side, success: !!e.ok, slide: !e.held && hashI(e.id || c.t * 10) % 3 === 0 }); break;
    case 'foul': add({ type: 'foul', by: e.by, vs: e.vs, side: e.side, x: e.x, y: e.y, pen: e.pen }); if (!e.adv) add({ type: 'whistle', k: 'foul' }); break;
    case 'penalty': add({ type: 'penalty', side: e.side, by: e.by }); break;
    case 'card': add({ type: 'card', pid: e.by, side: e.side, card: e.color === 'R' ? 'r' : 'y', second: !!e.second }); break;
    case 'injury': add({ type: 'injury', pid: e.pid, side: e.side, off: e.severity === 'off' }); break;
    case 'shot': {
      const f = c.flight; const header = e.body === 'head';
      const to = f && f.to ? [+f.to.y.toFixed(2), +((f.zEnd || 0) * 2).toFixed(2)] : [34, 0.8];
      const oc = { saved: 'save', blocked: 'block', off: 'miss', post: 'post', bar: 'post', goal: 'goal' }[e.outcome] || e.outcome;
      const power = f && f.speed ? Math.min(1, Math.max(0.2, (f.speed - 12) / 22)) : 0.6;
      c.lastShot = { by: e.by, side: e.side, dist: e.dist, header, xg: e.xg, t: c.t, z: to[1], ty: e.to && e.to.y != null ? +e.to.y.toFixed(2) : f && f.to ? to[0] : null };
      add({ type: 'shot', by: e.by, side: e.side, xg: e.xg, power, header, pen: e.kind === 'pen', fk: e.kind === 'fk', to, outcome: oc, dist: e.dist, big: e.big });
      break;
    }
    case 'woodwork': add({ type: 'post', by: e.by, side: e.side, bar: e.k === 'bar' }); break;
    case 'save': {
      const g = c.posOf(e.by); const ls = c.lastShot || {}; const b = c.ball;
      const dy = g ? b.y - g.y : 0; const close = (ls.dist || 99) < 9 && !ls.header && (ls.z == null || ls.z < 1.0);
      const kind = close && (e.held || e.k === 'parry') ? 'smother' : e.k === 'catch' ? 'catch' : e.k === 'tip' ? 'tip' : 'parry';
      if (e.held || kind === 'smother') c.held.add(e.by);
      const z = e.gz != null ? e.gz : ls.z != null ? ls.z : b.z || 0;   // engine: height of the ball at the goal mouth
      add({ type: 'save', by: e.by, vs: e.shooter, side: e.side, catch: !!e.held, kind: e.k === 'punch' ? 'punch' : kind, gd: e.dive || null, ty: ls.ty != null ? ls.ty : undefined, z: +Math.max(0, z).toFixed(2), dive: kind !== 'smother' && Math.abs(dy) > 1 ? (dy < 0 ? 'N' : 'S') : null, xg: e.xg, hard: (e.xg || 0) > 0.12 });
      break;
    }
    case 'block': add({ type: 'block', by: e.by, vs: e.shooter, side: e.side }); break;
    case 'miss': { const ls = c.lastShot && c.lastShot.by === e.by ? c.lastShot : null; add({ type: 'miss', by: e.by, side: e.side, xg: ls ? ls.xg : 0.05, k: e.k, ty: ls ? ls.ty : null, z: ls ? ls.z : null, header: ls ? ls.header : false }); break; }
    case 'keeper': {
      if (e.k === 'distribute') { if (c.gkHow) c.gkHow.set(e.by, e.how); break; }        // carried on the pass that follows
      if (e.k === 'claim' || e.k === 'smother') c.held.add(e.by);
      // a claim that does not end an aerial ball (loose ball in the box, low cross) is a pick-up, not a high catch
      const k = e.k === 'claim' && !(c.prevFlight && !c.prevFlight.ground) ? 'pickup' : e.k;
      add({ type: 'gk', k, by: e.by, side: e.side, x: c.ball.x, y: c.ball.y }); break;
    }
    case 'aerial': add({ type: 'header', by: e.by, vs: e.vs, side: e.side }); break;
    case 'clearance': if (e.head) add({ type: 'header', by: e.by, side: e.side, clear: true }); else add({ type: 'pass', by: e.by, side: e.side, kind: 'long', x0: e.x, y0: e.y, x1: c.ball.x, y1: c.ball.y, clear: true }); break;
    case 'goal': {
      const how = e.og ? 'og' : e.pen ? 'pen' : e.kind === 'fk' ? 'fk' : e.body === 'head' ? 'header' : e.out ? 'long' : 'open';
      add({ type: 'goal', side: e.side, by: e.by, ast: e.assist || null, how, og: !!e.og, score: e.score, chainStart: c.chainStart[e.og ? 1 - e.side : e.side], xg: e.xg, net: e.net, gkd: e.gk || null });
      break;
    }
    case 'kickoff': add({ type: 'restart', kind: 'kickoff', side: e.side, taker: null }); if (e.period === 1 && c.t < 1) add({ type: 'whistle', k: 'start' }); break;
    case 'corner': add({ type: 'restart', kind: 'corner', side: e.side, taker: e.taker, at: [e.x, e.y] }); break;
    case 'throwin': add({ type: 'restart', kind: 'throwin', side: e.side, taker: e.taker, at: [e.x, e.y] }); break;
    case 'goalkick': add({ type: 'restart', kind: 'goalkick', side: e.side, taker: c.gkOf(e.side) ? c.gkOf(e.side).id : null }); break;
    case 'freekick': add({ type: 'restart', kind: 'freekick', side: e.side, taker: e.taker, at: [e.x, e.y], direct: e.kind === 'direct' }); break;
    case 'whistle': {
      if (e.k === 'ht' || e.k === 'et1') { add({ type: 'whistle', k: 'ht' }); add({ type: 'half', k: e.k === 'ht' ? 'ht' : 'etb', score: e.score }); }
      else if (e.k === 'ft' || e.k === 'et2') add({ type: 'whistle', k: 'ft', provisional: true });
      else if (e.k === 'pens') add({ type: 'pens', k: 'start' });
      else add({ type: 'whistle', k: 'start', period: e.k });
      break;
    }
    case 'end': add({ type: 'half', k: 'ft', score: e.score, pens: e.pens }); if (e.pens) add({ type: 'pens', k: 'end', winner: e.pens[0] > e.pens[1] ? 0 : 1, score: e.pens }); break;
    case 'shootout': {   // engine: keeper dive {dir, dive} in the taker's frame (the shoot-out end is staged at x = 105, so frame y = world y)
      const dv = e.dive && typeof e.dive === 'object' ? e.dive : null; const dir = dv ? dv.dir : (hashI(e.id || e.n) % 2 ? -1 : 1);
      add({ type: 'penkick', side: e.side, by: e.by, gk: e.gk, scored: !!e.scored, how: e.how, score: e.score, n: e.n, dive: dir < 0 ? 'N' : 'S', stand: dir === 0, shotDir: e.shotDir, z: dv ? (dv.dive === 'high' || e.high ? 1.6 : 0.45) : (hashI((e.id || e.n) + 7) % 100) / 60 }); break;
    }
    case 'sub': add({ type: 'sub', side: e.side, out: e.out, in: e.in, reason: e.reason }); break;
    case 'shout': add({ type: 'shout', side: e.side, k: e.k }); break;
    case 'advice': add({ type: 'advice', side: e.side, k: e.k, pid: e.pid, reason: e.reason, cond: e.cond }); break;
    case 'tactic': add({ type: 'tactics', side: e.side, change: e.change }); break;
    case 'offside': add({ type: 'offside', by: e.by, side: e.side, x: e.x, y: e.y, line: e.line }); add({ type: 'whistle', k: 'foul' }); break;
    case 'added': add({ type: 'added', add: e.add }); break;
    case 'advantage': add({ type: 'advantage', side: e.side }); break;
    case 'error': add({ type: 'error', by: e.by, side: e.side }); break;
    default: break;
  }
  return out;
}

/**
 * Wrap an engine API (createMatch result). The wrapped match steps the engine one 0.1 s tick at a time so every event
 * gets an exact monotonic time and the flight it launched.
 * @param {any} api engine API ({step,state,on,result,report,setTactics,sub,shout,resume,teams,match})
 * @param {{home?:any, away?:any, attendance?:number}} [o] presentation info for teams (name/short/abbr/colors/kit)
 */
export function wrapEngine(api, o = {}) {
  const m = api.match; const listeners = [];
  const ctx = { t: 0, ball: m.ball, flight: null, lastShot: null, held: new Set(), gkHow: new Map(), chainStart: [0, 0], minute: 1, gkOf: (s) => S.players.find((p) => p.side === s && p.gk && p.on), posOf: (id) => byId.get(id) };
  const vizS = createVizSampler();   // heat + average positions for the post-match maps
  const byId = new Map(); let poss = -1; let evIdx = 0; let ratT = -99; let ratings = {};
  const teamInfo = (T, i) => { const src = (i ? o.away : o.home) || {}; const inf = T.info || {}; return { name: src.name || inf.name, short: src.short || inf.short, abbr: src.abbr || inf.abbr, colors: src.colors || inf.colors, kit: src.kit, crest: src.crest, design: src.design || inf.design, founded: src.founded || inf.founded, id: src.id ?? inf.id }; };
  const S = {
    t: 0, clock: 0, minute: 1, minLabel: '1', half: 1, phase: 'pre', brk: null, score: m.score, poss: 0, dir: [1, -1],
    ball: { x: 52.5, y: 34, z: 0, owner: null }, players: [], teams: [], restart: null, pens: null, possPct: [50, 50], added: 0, attendance: o.attendance ?? m.attendance,
  };
  const mkP = (p) => {
    let q = byId.get(p.id); if (!q) { q = { id: p.id, side: p.side, num: p.num, name: p.name, short: p.short, pos: p.src && p.src.pos ? p.src.pos[0] : '', gk: !!p.isGK, traits: p.src && p.src.traits ? [...p.src.traits] : [] }; byId.set(p.id, q); }
    q.x = p.x; q.y = p.y; q.vx = p.vx; q.vy = p.vy; q.face = p.face; q.on = !p.off; q.gk = !!p.isGK; q.card = p.red ? 'r' : p.yel ? 'y' : null; q.cond = p.cond; q.inj = !!p.injured; q.goals = p.st ? p.st.goals : 0;
    q.rating = ratings[p.id] != null ? ratings[p.id] : q.rating || 6.0; q.st = p.st; q.role = p.role; q.e = p.e;
    return q;
  };
  function refresh() {
    const st = m.state; const per = m.period || 1;
    S.clock = m.clock; S.minLabel = String(st.min || m.minute()); S.minute = parseInt(S.minLabel, 10) || 1; S.half = per;
    S.phase = PHASE[m.phase] || 'live'; S.brk = m.phase === 'ht' || m.phase === 'ftb' || m.phase === 'etb' ? m.phase : null;
    S.score = m.score; S.poss = m.poss; S.possPct = st.possPct; S.added = st.added || 0; S.restart = m.restart;
    S.dir = [per % 2 === 1 ? 1 : -1, per % 2 === 1 ? -1 : 1];
    const b = m.ball; S.ball.x = b.x; S.ball.y = b.y; S.ball.z = b.z || 0; S.ball.owner = b.owner ? b.owner.id : null; S.ball.held = !!(b.held && b.owner && b.owner.isGK);
    if (S.t - ratT > 5) { ratT = S.t; try { ratings = computeRatings(m) || ratings; } catch (e) { /* cosmetic */ } }
    S.players = m.ps.filter((p) => !p.off).map(mkP);
    S.teams = m.teams.map((T, i) => Object.assign(S.teams[i] || {}, teamInfo(T, i), { stats: Object.assign({}, T.stats, { poss: st.possN == null || st.possN >= POSS_MIN_S ? S.possPct[i] : null }), tactics: T.tac, subsLeft: T.subsLeft, windows: T.windows, shout: T.shout,
      bench: T.bench.filter((p) => !p.used && !(T.used || []).includes(p.id)).map(mkP), xiIds: T.xi.map((p) => p.id) }));
    if (m.pens) { S.pens = { score: m.pens.score, kicks: m.pens.kicks, n: m.pens.n }; stagePens(); }
    if (celeb) stageCelebration();
    if (netBall) stageNet();
    if (pounce) stagePounce();
    if (outBall) stageOut();
  }
  // goal celebration staging: the engine walks everyone back for the kick-off at once and puts the ball on the
  // centre spot. For the view, the ball stays in the net, the scorer runs towards the corner flag and team-mates join
  // him at a sprint a person can run (stageCelebration below), then jog back until they meet their engine spots.
  // parry → pounce. Two engine behaviours are handled:
  //  - the parried ball runs loose (rebound) and the keeper reaches it: a 'gk' gather event at that moment (spring onto it);
  //  - the engine hands the ball straight back to the keeper (next tick): for the view the ball spills a couple of metres off
  //    his hands first and he springs onto it, with the gather at the end of the spill.
  let pounce = null;
  const POUNCE_T = 0.75;
  function stagePounce() {
    const c = pounce; const u = S.t - c.t0;
    if (!c.spill) return;
    if (S.ball.owner !== c.gk && S.ball.owner != null) { pounce = null; return; }
    if (u >= POUNCE_T) return;
    const e = u / POUNCE_T, b = 1 - e;
    S.ball.x = c.to[0] + (c.from[0] - c.to[0]) * b * b; S.ball.y = c.to[1] + (c.from[1] - c.to[1]) * b * b;   // decelerating spill
    S.ball.z = Math.max(0, Math.sin(Math.min(1, e * 1.6) * Math.PI) * 0.45); S.ball.owner = null;
    const k = byId.get(c.gk); if (k) { const w = Math.min(1, e * 1.3); k.x = c.kp[0] + (c.to[0] - c.kp[0]) * w * 0.85; k.y = c.kp[1] + (c.to[1] - c.kp[1]) * w * 0.85; }
  }
  let lastGather = null;
  function emitGather(p, x, y) {
    ctx.held.add(p.gk); lastGather = { gk: p.gk, t: S.t };
    const e = { t: S.t, min: S.minute, type: 'gk', k: 'gather', by: p.gk, side: p.side, x, y }; W.events.push(e); for (const f of listeners) { try { f(e); } catch (err) { console.error(err); } }
  }
  /** Called each tick after the engine step. */
  function pounceTick() {
    const p = pounce; if (!p) return; const u = S.t - p.t0; const own = m.ball.owner ? m.ball.owner.id : null;
    if (p.spill) { if (u >= POUNCE_T) { pounce = null; if (own === p.gk) emitGather(p, p.to[0], p.to[1]); } return; }
    if (own === p.gk) { if (u < 0.25) { p.spill = true; const k = byId.get(p.gk); p.kp = k ? [k.x, k.y] : p.from; S.ball.owner = null; stagePounce(); } else { pounce = null; emitGather(p, m.ball.x, m.ball.y); } return; }
    if ((own != null && own !== p.gk) || u > 3) pounce = null;
  }
  let celeb = null;
  // Each staged player is a small steering state {x,y,vx,vy} integrated per tick at human limits: the scorer sprints
  // (8 m/s, 5 m/s²) at most 20 m towards the corner flag, team-mates within reach chase him (7-7.6 m/s, 4 m/s²) and
  // ease into a slot of the pile around him, then jog back (≤ 6 m/s) to their engine spots, which keep walking for the
  // kick-off; a player is handed back to the engine once he has caught up with it.
  // (team-mates react within a quarter of a second and cut across to where he is going, so on the live close-up they are
  // in the picture with him by about 3 s, as on television, instead of trailing a lone runner)
  const CEL = { vS: 8, aS: 5, vM: 7.6, aM: 5, dec: 4, vB: 6, aB: 3.5, capS: 15, reach: 36, leaveS: 9, leaveM: 8.3 };
  const SLOTS = [[1, -0.6], [1, 0.6], [1.9, -1.1], [1.9, 0], [1.9, 1.1], [2.8, -0.8], [2.8, 0.8], [2.8, 0], [3.6, -0.5], [3.6, 0.5]];
  function steer(s, tx, ty, tvx, tvy, vmax, acc, dt) {
    const dx = tx - s.x, dy = ty - s.y, L = Math.hypot(dx, dy);
    const sp = L > 1e-4 ? Math.min(vmax, Math.sqrt(2 * CEL.dec * L), L / dt) : 0;   // never overshoot in a tick
    let wx = tvx + (L > 1e-4 ? dx / L * sp : 0), wy = tvy + (L > 1e-4 ? dy / L * sp : 0); const wl = Math.hypot(wx, wy); if (wl > vmax) { wx *= vmax / wl; wy *= vmax / wl; }
    let ax = wx - s.vx, ay = wy - s.vy; const al = Math.hypot(ax, ay), am = acc * dt; if (al > am) { ax *= am / al; ay *= am / al; }
    s.vx += ax; s.vy += ay; s.x += s.vx * dt; s.y += s.vy * dt; return L;
  }
  function stageCelebration() {
    const c = celeb; const u = S.t - c.t0; if (u > 40 || S.phase === 'live') { celeb = null; return; }
    if (!c.st) { c.st = new Map(); c.last = S.t; c.ex = new Map();
      const sc = byId.get(c.scorer); if (!sc || sc.gk) { celeb = null; return; }
      const C = [c.gx - c.dir * 7, c.cy]; const D = Math.hypot(C[0] - sc.x, C[1] - sc.y), f = D > CEL.capS ? CEL.capS / D : 1;
      c.end = [sc.x + (C[0] - sc.x) * f, sc.y + (C[1] - sc.y) * f]; c.a0 = Math.atan2(34 - c.end[1], 52.5 - c.end[0]);
      c.st.set(sc.id, { x: sc.x, y: sc.y, vx: sc.vx || 0, vy: sc.vy || 0, scorer: true, dl: 0.15, leave: CEL.leaveS, v: CEL.vS, a: CEL.aS });
      const mates = S.players.filter((q) => q.side === c.side && !q.gk && q.id !== sc.id && q.on !== false).map((q) => [q, Math.hypot(q.x - c.end[0], q.y - c.end[1])])
        .filter((r) => r[1] <= CEL.reach).sort((p, q) => p[1] - q[1]);
      mates.forEach(([q], i) => { const k = ((hashI(q.id) % 7) + 7) % 7; const sl = SLOTS[Math.min(i, SLOTS.length - 1)];
        c.st.set(q.id, { x: q.x, y: q.y, vx: q.vx || 0, vy: q.vy || 0, dl: 0.12 + (k % 4) * 0.07, leave: CEL.leaveM + i * 0.18, v: CEL.vM + (k % 3) * 0.3, a: CEL.aM, slot: sl }); });
    }
    const dt = S.t - c.last; c.last = S.t; const sp = c.st.get(c.scorer);
    for (const q of S.players) {
      const s = c.st.get(q.id); if (!s) continue;
      const pe = c.ex.get(q.id); const evx = pe && dt > 0 ? (q.x - pe[0]) / dt : 0, evy = pe && dt > 0 ? (q.y - pe[1]) / dt : 0; c.ex.set(q.id, [q.x, q.y]);
      if (dt > 0 && dt < 0.5) {
        if (u >= s.leave) {   // back to his engine spot, which is walking away for the kick-off
          const L = steer(s, q.x, q.y, evx, evy, CEL.vB, CEL.aB, dt);
          if (L < 0.25 && Math.hypot(s.vx - evx, s.vy - evy) < 0.6) { c.st.delete(q.id); if (!c.st.size) { celeb = null; } continue; }
        } else if (u < s.dl) { s.vx *= 0.93; s.vy *= 0.93; s.x += s.vx * dt; s.y += s.vy * dt; }   // the reaction: carried on by the run he was on
        else if (s.scorer) steer(s, c.end[0], c.end[1], 0, 0, s.v, s.a, dt);
        else { const a = c.a0 + s.slot[1]; const w = Math.min(1, Math.hypot(s.x - sp.x, s.y - sp.y) / 12);   // far off: run at where he is heading
          const ox = sp.x + (c.end[0] - sp.x) * w, oy = sp.y + (c.end[1] - sp.y) * w;
          steer(s, ox + Math.cos(a) * s.slot[0], oy + Math.sin(a) * s.slot[0], u < sp.leave ? sp.vx * (1 - w) : 0, u < sp.leave ? sp.vy * (1 - w) : 0, s.v, s.a, dt); }
      }
      q.x = s.x; q.y = s.y; q.vx = s.vx; q.vy = s.vy; q.face = null;   // staged: the view faces him itself
    }
  }
  // the ball in the net: the engine puts it on the centre spot in the tick it scores. For the view it carries on from
  // where it was the tick before, at its speed, into the back of the net where the engine says it struck (e.net), rides
  // the net out, drops and rolls back a little (netPath); it stays there until the kick-off walk-back is well under way.
  let netBall = null, pb0 = null, pb1 = null, fresh = false;
  function stageNet() {
    const c = netBall; const u = S.t - c.t0; if (u > 5.3 || S.phase === 'live') { netBall = null; return; }
    const p = netPath(c, u); S.ball.x = p[0]; S.ball.y = p[1]; S.ball.z = p[2]; S.ball.owner = null; S.ball.held = false;
  }
  // ball out of play (throw-in, corner, goal kick), ENGINE v1 ONLY (saved matches from before engine v2, which rolls the
  // ball out, lets it lie and brings it back to the spot itself): the v1 engine puts the ball on the restart spot in the tick it crosses
  // the line. For the view it rolls on past the line at its speed and slows down (stopping at the advertising boards),
  // lies there a moment, then is rolled back to the spot (outPath), well before the engine plays the restart.
  let outBall = null;
  function stageOut() {
    const c = outBall; const u = S.t - c.t0;
    if (S.phase !== 'restart' || !m.restart || m.restart !== c.r || u > c.T) { outBall = null; return; }
    const p = outPath(c, u); S.ball.x = p[0]; S.ball.y = p[1]; S.ball.z = p[2]; S.ball.owner = null; S.ball.held = false;
  }
  // shoot-out staging: the engine does not move players during pens, so the presentation lines them up
  // (penLine below: one line across the centre circle, arm in arm, each team on its own half of the line).
  let penKick = null;
  function stagePens() {
    const P = m.pens; const side = P.n % 2 === 0 ? 0 : 1; const gx = 105 - 11, gl = 105;
    const takerSide = side; const keeper = S.players.find((p) => p.gk && p.side !== takerSide);
    const line = penLine(S.players.filter((q) => !q.gk && q.on !== false));
    for (const q of S.players) {
      q.face = null;   // staged line-up: the view faces them itself
      if (q.gk && q !== keeper) { q.x = gl - 4; q.y = 34 + 22; q.vx = 0; q.vy = 0; continue; }   // the waiting keeper by the corner of the box
      if (q === keeper) { q.x = gl - 0.4; q.y = 34; q.vx = 0; q.vy = 0; continue; }   // the dive itself (travel along the line) is drawn by the renderer
      const at = line.get(q.id); if (at) { q.x = at[0]; q.y = at[1]; q.vx = 0; q.vy = 0; }
    }
    const ord = P.order ? P.order[side] : null; const round = Math.floor(P.n / 2); const tk = ord ? ord[round % ord.length] : null; const tq = tk && byId.get(tk.id);
    if (tq) { const from = line.get(tq.id) || [52.5, 34]; const prep = Math.min(1, Math.max(0, (4 - P.wait) / 2.5)); tq.x = from[0] + (gx - 1.4 - from[0]) * prep; tq.y = from[1] + (34 - from[1]) * prep; tq.vx = prep < 1 ? 6 : 0; tq.vy = 0; }
    if (penKick && S.t - penKick.t < 1.6) { const u = Math.min(1, (S.t - penKick.t) / 0.45); const ty = 34 + (penKick.scored ? (penKick.dive === 'N' ? 2.2 : -2.2) : penKick.how === 'off' ? 5.5 : (penKick.dive === 'N' ? -1.6 : 1.6));
      S.ball.x = gx + (gl + (penKick.scored ? 0.8 : -0.3) - gx) * u; S.ball.y = 34 + (ty - 34) * u; S.ball.z = penKick.scored ? 0.8 * u : 0.5 * u; S.ball.owner = null; }
    else { S.ball.x = gx; S.ball.y = 34; S.ball.z = 0; S.ball.owner = null; }
    S.dir = [1, -1];
  }
  const W = {
    state: S, events: [], teams: api.teams,
    on(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    step(dt = DT) {
      let n = Math.max(1, Math.round(dt / DT));
      while (n-- > 0) {
        if (m.phase === 'end') break;
        if ((m.phase === 'ht' || m.phase === 'ftb' || m.phase === 'etb')) { refresh(); break; }
        ctx.prevFlight = m.ball.flight || null; pb1 = pb0; pb0 = [S.ball.x, S.ball.y, S.ball.z]; api.step(DT); S.t = +(m.tickN * DT).toFixed(1);
        if (m.tickN % 10 === 0 && !m.pens && typeof m.ax === 'function') vizS.sample(m.ps.filter((p) => !p.off && !p.red).map((p) => (p.isGK || p === p.T?.gk ? Object.assign({}, p, { isGK: true }) : p)), (p) => m.ax(p), (p) => m.ay(p));   // every 1 s of match time (counts only: the saved size does not grow)
        ctx.t = S.t; ctx.flight = m.ball.flight; ctx.ball = m.ball;
        refresh(); ctx.minute = S.minute;
        if (m.poss !== poss) { poss = m.poss; ctx.chainStart[poss] = S.t; }
        pounceTick();
        for (; evIdx < m.events.length; evIdx++) { const i = evIdx;
          const raw = m.events[i]; const list = normalizeEvent(raw, ctx);
          for (const e of list) { if (e.type === 'goal') { const gx = S.dir[e.side] > 0 ? 105 : 0, dir = gx ? 1 : -1; const v = pb1 ? Math.hypot(pb0[0] - pb1[0], pb0[1] - pb1[1], pb0[2] - pb1[2]) / DT : 16;
              netBall = { t0: S.t - DT, x0: pb0[0], y0: pb0[1], z0: pb0[2], v, gx, dir, ny: e.net ? e.net.y : 34 + (pb0[1] - 34) * 1.1, nz: e.net ? e.net.z : pb0[2] }; fresh = true; }
            if (e.type === 'goal' && !e.og) { const sc = byId.get(e.by); const gx = S.dir[e.side] > 0 ? 105 : 0; celeb = { t0: S.t, side: e.side, scorer: e.by, gx, dir: S.dir[e.side] > 0 ? 1 : -1, cy: sc && sc.y < 34 ? 2.5 : 65.5, ny: e.net ? e.net.y : 34, nz: e.net ? e.net.z : 0.5 }; }
            if (e.type === 'save' && !e.catch && e.kind !== 'smother' && !(e.raw && e.raw.to === 'corner')) { const k = byId.get(e.by); const gx = k ? (k.x < 52.5 ? 0 : 105) : 0; const out = gx ? -1 : 1;
              const from = [S.ball.x, S.ball.y], dy = e.dive === 'N' ? -1 : e.dive === 'S' ? 1 : (hashI(e.by + S.t * 10) % 2 ? 1 : -1);
              pounce = { t0: S.t, gk: e.by, side: e.side, from, kp: k ? [k.x, k.y] : from, to: [Math.min(104, Math.max(1, from[0] + out * 2.2)), Math.min(60, Math.max(8, from[1] + dy * 1.8))] }; }
            if (e.type === 'pass' && pounce && e.by === pounce.gk) pounce = null;
            if (e.type === 'save' && e.catch) outBall = null;
            if (m.v1 && e.type === 'restart' && /^(throwin|corner|goalkick)$/.test(e.kind) && pb0 && m.restart && !(e.kind === 'goalkick' && ctx.held.has(e.taker))) {   // engine v1 only: v2 rolls the ball out and back itself   // (a keeper's catch: no ball to roll)
              const r = m.restart; const v = pb1 ? [(pb0[0] - pb1[0]) / DT, (pb0[1] - pb1[1]) / DT] : [0, 0];
              const outside = Math.min(pb0[0], 105 - pb0[0], pb0[1], 68 - pb0[1]);   // < 0 over a line
              if (Math.hypot(pb0[0] - r.x, pb0[1] - r.y) > 0.4) {
                const c = { t0: S.t - DT, r, x0: pb0[0], y0: pb0[1], z0: pb0[2], vx: v[0], vy: v[1], to: [r.x, r.y] };
                if (outside >= 2.5) outExit(c, e.kind);   // deflected / parried out from inside the pitch: it runs out over the line
                outBall = outPlan(c, r.timer || 4);
                stageOut(); } }
            if (e.type === 'gk' && (e.k === 'smother' || e.k === 'pickup' || e.k === 'claim') && lastGather && lastGather.gk === e.by && S.t - lastGather.t < 1) continue;
            if (e.type === 'penkick') penKick = { t: S.t, dive: e.dive, scored: e.scored, how: e.how }; W.events.push(e); for (const f of listeners) { try { f(e); } catch (err) { console.error(err); } } }
        }
        if (fresh) { fresh = false; if (celeb) stageCelebration(); if (netBall) stageNet(); }   // the goal tick itself: no frame with the ball on the centre spot
      }
    },
    resume() { if (m.phase === 'ht' || m.phase === 'ftb' || m.phase === 'etb') { api.resume(); refresh(); } },
    result: () => api.result(), report: () => api.report(),
    /** compact positional block for the post-match maps (T5 format); null if the engine has no report */
    viz(extra) { let rep = null; try { rep = api.report ? api.report() : null; } catch (e) { /* engine without report */ } return rep ? vizS.build(rep, extra) : null; },
    /** live heat for the analysis overlay (attacking frame): side 0/1 or {id} */
    heatOf: (k) => vizS.heatOf(k),
    setTactics: (side, t) => api.setTactics(side, t), sub: (side, out, inn) => api.sub(side, out, inn), shout: (side, k) => api.shout(side, k),
    ratings: () => ratings, raw: api,
  };
  refresh();
  return W;
}

/** Ball out of play (view only): rolling friction (1/s), the boards' distance past the lines (m), the most staged time (s). */
export const OUT_T = { k: 1.6, board: [4.5, 3.6], roll: 1.2, rest: 0.35, back: 9 };
/**
 * Timings of an out-of-play ball (pure): c.tr rolling out, c.tb lying still until, c.T at the spot; all inside the
 * engine's dead time (`timer` s) with 0.4 s to spare. The ball is rolled back at about OUT_T.back m/s on average.
 */
export function outPlan(c, timer) {
  const p = outPath(Object.assign({}, c, { tr: OUT_T.roll, tb: 99, T: 99 }), OUT_T.roll); const d = Math.hypot(c.to[0] - p[0], c.to[1] - p[1]);
  const want = OUT_T.roll + OUT_T.rest + Math.min(4, Math.max(0.7, d / OUT_T.back)); const T = Math.max(0.6, Math.min(want, timer - 0.4)); const f = T / want;
  return Object.assign(c, { tr: OUT_T.roll * f, tb: (OUT_T.roll + OUT_T.rest) * f, T });
}
/**
 * A ball the engine sends out from inside the pitch (a parry or block for a corner): give it the speed that carries it
 * to a point 1.5 m past the line it goes over, near where it lies, in the rolling-out time (pure, writes c.vx/c.vy).
 */
export function outExit(c, kind) {
  let ex, ey;
  if (kind === 'throwin') { ex = c.x0 + (c.to[0] - c.x0) * 0.5; ey = c.to[1] < 34 ? -1.5 : 69.5; }
  else { ex = c.to[0] < 52.5 ? -1.5 : 106.5; ey = c.y0 + ((kind === 'corner' ? c.to[1] : 34) - c.y0) * 0.35; }
  const f = (1 - Math.exp(-OUT_T.k * OUT_T.roll)) / OUT_T.k; c.vx = (ex - c.x0) / f; c.vy = (ey - c.y0) / f; c.z0 = Math.max(c.z0 || 0, 0.6);
  return c;
}

/**
 * The ball's way after it goes out of play (view only, pure). c: {x0,y0,z0} the ball a tick before the engine moved it
 * to the restart spot, vx/vy its speed (m/s), to the spot, tr/tb/T the timings (outPlan); u seconds since (x0,y0,z0).
 * Rolls on with exponential friction, a ball in the air drops and bounces, it stops at the boards; then lies a moment
 * and is rolled (eased, along the ground) to the spot, arriving at T. @returns {number[]} [x, y, z]
 */
export function outPath(c, u) {
  const k = OUT_T.k; const tr = c.tr;   // rolling out
  let vx = c.vx, vy = c.vy; const sp = Math.hypot(vx, vy); if (sp > 30) { vx *= 30 / sp; vy *= 30 / sp; }
  const lo = [-OUT_T.board[1], -OUT_T.board[0]], hi = [105 + OUT_T.board[1], 68 + OUT_T.board[0]];
  const roll = (w) => { const f = (1 - Math.exp(-k * w)) / k; return [Math.min(hi[0], Math.max(lo[0], c.x0 + vx * f)), Math.min(hi[1], Math.max(lo[1], c.y0 + vy * f))]; };
  const hop = (w) => { const z0 = Math.max(0, c.z0 || 0); if (z0 < 0.05) return 0; const tf = Math.sqrt(2 * z0 / 9.8); if (w < tf) return z0 - 4.9 * w * w; const vb = 9.8 * tf * 0.4, w2 = w - tf; return Math.max(0, vb * w2 - 4.9 * w2 * w2); };
  if (u <= tr) { const p = roll(Math.max(0, u)); return [p[0], p[1], hop(Math.max(0, u))]; }
  const p = roll(tr); const tb = c.tb;
  if (u <= tb) return [p[0], p[1], hop(u)];
  const e = Math.min(1, (u - tb) / Math.max(0.2, c.T - tb)); const w = 1 - (1 - e) * (1 - e);   // rolled in, slowing as it arrives
  return [p[0] + (c.to[0] - p[0]) * w, p[1] + (c.to[1] - p[1]) * w, 0];
}

/**
 * Shoot-out line-up: all outfield players in ONE line on the halfway line across the centre circle, arm in arm,
 * home on the far half (y < 34) and away on the near half, a little irregular so it does not look drilled. Pure.
 * @param {{id:number, side:number}[]} players @returns {Map<number, number[]>} id → [x, y]
 */
export function penLine(players) {
  const out = new Map(); const gap = 0.78;
  for (const side of [0, 1]) {
    const mine = players.filter((p) => p.side === side).sort((a, b) => a.id - b.id);
    mine.forEach((p, i) => { const j = ((p.id * 2654435761) >>> 0) % 100 / 100; out.set(p.id, [52.5 + (j - 0.5) * 0.5, 34 + (side ? 1 : -1) * (0.6 + i * gap)]); });
  }
  return out;
}

/**
 * The ball's way into the net after a goal (view only). c: {x0,y0,z0} the ball a tick before the engine's goal tick,
 * v its speed (m/s), gx the goal line (0 or 105), dir +1/-1 into the net, ny/nz where it strikes the net; u seconds
 * since (x0,y0,z0). It flies straight to the back net (whose depth falls from 2.2 m on the ground to 1.2 m at 2 m high,
 * as stadium.js builds it), pushes it out by up to .55 m (faster shots further), comes back with it, drops with a small
 * bounce and rolls back towards the line. Pure. @returns {number[]} [x, y, z]
 */
export function netPath(c, u) {
  const R = 0.11, nz = Math.min(1.85, Math.max(R, c.nz)), ny = Math.min(34 + 3.5, Math.max(34 - 3.5, c.ny));
  const back = (z) => 1.2 + 1.0 * (1 - Math.min(2, z) / 2);
  const cx = back(nz) - R, s0 = (c.x0 - c.gx) * c.dir, v = Math.min(30, Math.max(8, c.v || 16));
  const L = Math.hypot(cx - s0, ny - c.y0, nz - c.z0), tA = L / v;
  const at = (d, y, z) => [c.gx + c.dir * d, y, Math.max(0, z)];
  if (u <= tA) { const k = Math.max(0, u / tA); return at(s0 + (cx - s0) * k, c.y0 + (ny - c.y0) * k, c.z0 + (nz - c.z0) * k); }
  const bm = Math.min(0.55, Math.max(0.18, v * 0.03)), tB = 0.14 + bm * 0.25; let w = u - tA;
  if (w < 2 * tB) return at(cx + bm * Math.sin(Math.PI * w / (2 * tB)), ny, nz - 0.15 * w);
  w -= 2 * tB; const z1 = Math.max(0, nz - 0.3 * tB), tf = Math.sqrt(2 * z1 / 9.8); let z = 0;
  if (w < tf) z = z1 - 4.9 * w * w; else { const vb = 9.8 * tf * 0.35, w3 = w - tf; z = Math.max(0, vb * w3 - 4.9 * w3 * w3); }
  return at(cx - 0.9 * (1 - Math.exp(-w * 1.6)), ny, z);
}

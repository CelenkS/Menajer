/**
 * Mock match engine for Team T3 (match presentation). NOT the real engine (that is src/match/engine.js, T2).
 * It reproduces the contract of ARCHITECTURE.md §5 so the renderer, HUD, sound and highlights can be built and
 * tested before T2 lands:  createMatch(opts) → { step, state, events, on, result, report, setTactics, sub, shout }.
 *
 * Coordinates: metres, x 0..105 (left→right), y 0..68 (far touchline → near touchline), z height.
 * Home (side 0) attacks +x in the first half. 10 Hz internal tick. Deterministic from `seed`.
 * Event catalogue (all carry `t` physics seconds and `min` display minute): see studio/t3-notes.md §Events.
 * @module tests/fixtures/mock-match
 */

const TICK = 0.1;
const GOAL_Y = 34, HALF_W = 3.66;

/** @param {number} seed */
function mulberry(seed) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = Math.hypot;

// 4-3-3 in attack-normalised coordinates (ax: own goal 0 → opponent goal 105, ay: 0..68)
const F433 = [[4, 34, 'KL'], [30, 8, 'SĞB'], [26, 25, 'STP'], [26, 43, 'STP'], [30, 60, 'SLB'], [44, 22, 'MO'], [40, 34, 'DOS'], [44, 46, 'MO'], [66, 10, 'SĞK'], [70, 34, 'SNT'], [66, 58, 'SLK']];
const FIRST = ['Emre', 'Burak', 'Kerem', 'Arda', 'Mert', 'Okan', 'Barış', 'Tolga', 'Onur', 'Can', 'Serkan', 'Yusuf', 'Ozan', 'Hakan', 'Cenk', 'Deniz', 'Umut', 'Sinan', 'Kaan', 'Efe'];
const LAST = ['Yıldırım', 'Aydın', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Öztürk', 'Arslan', 'Doğan', 'Koç', 'Kurt', 'Polat', 'Erdem', 'Tunç', 'Aksoy', 'Bulut', 'Güneş', 'Ekinci', 'Korkmaz', 'Uysal'];
const SKILLS = ['stepover', 'roulette', 'elastico', 'nutmeg', 'heel', 'rabona', 'feint'];
const SKILL_TR = { stepover: 'makas', roulette: 'ruleta', elastico: 'elastico', nutmeg: 'bacak arası', heel: 'topuk', rabona: 'rabona', feint: 'çalım' };

/**
 * @typedef {{ name:string, short:string, abbr:string, colors:string[], kit?:object, rep?:number }} MockTeam
 * @param {{ home?:MockTeam, away?:MockTeam, seed?:number, clk?:number, ko?:boolean, forcePens?:boolean, attendance?:number }} [opts]
 */
export function createMatch(opts = {}) {
  const rng = mulberry(opts.seed || 7);
  const CLK = opts.clk || 7.5;                     // display seconds per physics second
  const HALF = 2700 / CLK;                          // physics seconds per half
  const listeners = [];
  /** @type {any[]} */ const events = [];
  const mkTeam = (t, side) => {
    const T = Object.assign({ name: side ? 'Deplasman SK' : 'Ev Sahibi SK', short: side ? 'Deplasman' : 'Ev Sahibi', abbr: side ? 'DEP' : 'EVS', colors: side ? ['#1D4ED8', '#FFFFFF'] : ['#C8102E', '#FFFFFF'], rep: 60 }, t || {});
    T.kit = T.kit || { main: T.colors[0], sec: T.colors[1] || '#FFFFFF', shorts: T.colors[2] || T.colors[1] || '#FFFFFF', socks: T.colors[0], stripes: !!T.stripes, gk: side ? '#2A2F36' : '#D8DC4A', gkSec: side ? '#D8DC4A' : '#14181F' };
    T.stats = { poss: 0, shots: 0, sot: 0, xg: 0, corners: 0, fouls: 0, yellow: 0, red: 0, passes: 0, passOk: 0, offsides: 0, saves: 0, tackles: 0 };
    T.tactics = { mentality: 'balanced', tempo: 'normal', press: 'normal', width: 'normal', line: 'normal' };
    T.subsLeft = 5; T.shout = null; T.bench = [];
    return T;
  };
  const teams = [mkTeam(opts.home, 0), mkTeam(opts.away, 1)];
  let nid = 1;
  const mkPlayer = (side, i, bench) => {
    const f = F433[i % 11]; const r = () => 6 + Math.floor(rng() * 14);
    const nm = FIRST[Math.floor(rng() * FIRST.length)], ln = LAST[Math.floor(rng() * LAST.length)];
    return { id: side * 100 + nid++, side, num: bench ? 12 + i : i + 1, name: nm + ' ' + ln, short: ln, pos: bench ? (i === 0 ? 'KL' : F433[1 + (i % 10)][2]) : f[2], gk: !bench && i === 0 || (bench && i === 0),
      slot: i, x: 0, y: 0, vx: 0, vy: 0, on: !bench, rating: 6.0, card: null, cond: 100, inj: false, goals: 0,
      at: { pac: r(), dri: r(), fla: r(), fin: r(), pas: r(), tck: r(), ref: r(), tec: r() }, traits: rng() < 0.2 ? [SKILLS[Math.floor(rng() * SKILLS.length)]] : [] };
  };
  const players = [];
  for (let s = 0; s < 2; s++) { for (let i = 0; i < 11; i++) players.push(mkPlayer(s, i, false)); for (let i = 0; i < 7; i++) teams[s].bench.push(mkPlayer(s, i, true)); }

  const state = {
    t: 0, clock: 0, minute: 0, half: 1, phase: 'pre', score: [0, 0], poss: 0, dir: [1, -1],
    ball: { x: 52.5, y: 34, z: 0, owner: null, vx: 0, vy: 0 },
    players, teams, restart: null, pens: null, attendance: opts.attendance || 24000,
  };
  const B = state.ball;
  let flight = null;          // {x0,y0,x1,y1,h,t,dur,kind,by,to,cb}
  let decideAt = 0, pauseUntil = 0, receiver = null, lastTouch = 0, lastPassBy = null, chainStart = 0;
  let tickN = 0, carryT = 0, pendingRestart = null;

  const emit = (e) => { e.t = +state.t.toFixed(2); e.min = state.minute; events.push(e); for (const fn of listeners) fn(e); return e; };
  const say = (txt, kind, side) => emit({ type: 'say', txt, kind: kind || 'n', side });
  const P = (id) => players.find(p => p.id === id) || teams[0].bench.concat(teams[1].bench).find(p => p.id === id);
  const onPitch = (side) => players.filter(p => p.side === side && p.on);
  const gkOf = (side) => onPitch(side).find(p => p.gk);
  /** world → attack-normalised for side */
  const toA = (side, x, y) => state.dir[side] > 0 ? [x, y] : [105 - x, 68 - y];
  const fromA = toA; // involution
  const owner = () => B.owner == null ? null : P(B.owner);

  function rate(p, d) { p.rating = clamp(p.rating + d, 3, 10); }
  function setOwner(p) { B.owner = p ? p.id : null; if (p) { if (state.poss !== p.side) chainStart = state.t; state.poss = p.side; lastTouch = p.side; } flight = null; receiver = null; decideAt = state.t + 0.4 + rng() * 0.9; }

  function kick(by, x1, y1, h, speed, kind, to, cb) {
    const d = hyp(x1 - B.x, y1 - B.y); B.owner = null; lastTouch = by.side;
    flight = { x0: B.x, y0: B.y, x1, y1, h, t: 0, dur: Math.max(0.25, d / speed), kind, by: by.id, to: to ? to.id : null, cb };
    receiver = to || null;
  }

  // ---------------- formation targets ----------------
  function target(p) {
    const [bax, bay] = toA(p.side, B.x, B.y); const f = F433[p.slot % 11]; const att = state.poss === p.side;
    if (p.gk) { const ax = clamp(2 + bax * 0.07, 1.2, 14); return fromA(p.side, ax, clamp(GOAL_Y + (bay - GOAL_Y) * 0.18, 30, 38)); }
    const m = teams[p.side].tactics.mentality, push = m === 'attacking' ? 5 : m === 'defensive' ? -6 : 0;
    let ax = f[0] * 0.6 + bax * 0.42 + (att ? 7 : -5) + push;
    let ay = f[1] * 0.72 + bay * 0.28;
    if (att && f[0] > 60) ax += 6;                       // forwards stretch
    ax = clamp(ax, 6, att ? 99 : 88);
    return fromA(p.side, ax, clamp(ay, 2, 66));
  }

  function moveTo(p, tx, ty, sprint) {
    const dx = tx - p.x, dy = ty - p.y, d = hyp(dx, dy);
    const vmax = (sprint ? 6.2 + p.at.pac * 0.12 : d > 8 ? 4.6 : d > 2 ? 2.6 : 1.2) * (0.7 + p.cond / 333);
    const want = d < 0.25 ? 0 : Math.min(vmax, d * 1.8);
    const ux = d ? dx / d : 0, uy = d ? dy / d : 0;
    const a = 0.22; p.vx += (ux * want - p.vx) * a; p.vy += (uy * want - p.vy) * a;
    p.x = clamp(p.x + p.vx * TICK, -1, 106); p.y = clamp(p.y + p.vy * TICK, -1, 69);
  }

  // ---------------- set pieces ----------------
  function restart(kind, side, at, delay) {
    state.restart = { kind, side, at: at.slice(), taker: null }; pendingRestart = state.t + (delay || 3);
    B.owner = null; flight = null; B.x = at[0]; B.y = at[1]; B.z = 0;
    const cand = onPitch(side).filter(p => kind === 'goalkick' ? p.gk : !p.gk);
    let tk = cand[0], bd = 1e9; for (const p of cand) { const d = hyp(p.x - at[0], p.y - at[1]); if (d < bd) { bd = d; tk = p; } }
    if (kind === 'penalty') tk = cand.slice().sort((a, b) => b.at.fin - a.at.fin)[0];
    state.restart.taker = tk.id;
    emit({ type: 'restart', kind, side, at: at.slice(), taker: tk.id });
    if (kind === 'corner') { teams[side].stats.corners++; }
  }
  function setPieceTarget(p) {
    const r = state.restart; const [rax] = toA(r.side, r.at[0], r.at[1]);
    if (p.id === r.taker) { const off = r.kind === 'throwin' ? [0, r.at[1] < 34 ? -0.6 : 0.6] : r.kind === 'penalty' ? [-state.dir[r.side] * 2.2, 0] : [0, 0]; return [r.at[0] + off[0], r.at[1] + off[1]]; }
    const atk = p.side === r.side; const f = F433[p.slot % 11];
    if (r.kind === 'penalty') { if (p.gk && !atk) return fromA(p.side, 0.3, GOAL_Y); if (p.gk) return fromA(p.side, 4, 34);
      const [ax, ay] = [84 + (p.slot % 3) * 1.5, 12 + p.slot * 4]; return fromA(r.side, atk ? ax : ax + 1, ay); }
    if (r.kind === 'corner' || (r.kind === 'freekick' && rax > 70)) {
      if (p.gk) return atk ? fromA(p.side, 30, 34) : fromA(p.side, 0.8, 34);
      if (atk) return f[0] < 28 && p.slot !== 2 ? fromA(p.side, 50, f[1]) : fromA(r.side, 92 + (p.slot % 4) * 2, 26 + (p.slot * 3.7) % 16);
      return fromA(r.side, 94 + (p.slot % 3) * 2.5, 25 + (p.slot * 4.1) % 18);
    }
    if (r.kind === 'kickoff') { const [ax, ay] = [Math.min(f[0] * 0.5, 50), f[1]]; if (atk && p.slot === 9) return [52.5 - state.dir[p.side] * 0.5, 34.5]; return fromA(p.side, ax, ay); }
    return target(p);
  }
  function takeRestart() {
    const r = state.restart, tk = P(r.taker); if (!tk) { state.restart = null; return; }
    tk.x = r.kind === 'penalty' ? tk.x : r.at[0]; if (r.kind !== 'penalty') tk.y = r.at[1];
    B.x = r.at[0]; B.y = r.at[1]; state.restart = null; pendingRestart = null; state.phase = 'live';
    if (r.kind === 'kickoff') emit({ type: 'whistle', k: 'start' });
    if (r.kind === 'penalty') return shoot(tk, true);
    setOwner(tk);
    if (r.kind === 'corner' || (r.kind === 'freekick' && toA(r.side, r.at[0], r.at[1])[0] > 70)) {
      if (r.kind === 'freekick' && rng() < 0.35) return shoot(tk, false, true);
      const mates = onPitch(r.side).filter(p => !p.gk && p !== tk && toA(r.side, p.x, p.y)[0] > 85);
      const to = mates[Math.floor(rng() * mates.length)] || onPitch(r.side)[5];
      emit({ type: 'pass', by: tk.id, to: to.id, kind: 'cross', x0: B.x, y0: B.y, x1: to.x, y1: to.y });
      return kick(tk, to.x + (rng() - 0.5) * 2, to.y + (rng() - 0.5) * 2, 4.5, 19, 'cross', to, () => aerial(to));
    }
    if (r.kind === 'throwin') { const to = nearestMate(tk, 25); emit({ type: 'throwin', by: tk.id, to: to.id }); return kick(tk, to.x, to.y, 1.8, 11, 'throw', to); }
    if (r.kind === 'goalkick') { const to = rng() < 0.5 ? nearestMate(tk, 30) : forwardMate(tk); const lng = hyp(to.x - tk.x, to.y - tk.y) > 30;
      emit({ type: 'pass', by: tk.id, to: to.id, kind: lng ? 'long' : 'short', x0: B.x, y0: B.y, x1: to.x, y1: to.y, gk: true }); return kick(tk, to.x, to.y, lng ? 9 : 0.3, lng ? 24 : 15, lng ? 'long' : 'short', to); }
    if (r.kind === 'kickoff') { const to = onPitch(r.side).find(p => p.slot === 6); emit({ type: 'pass', by: tk.id, to: to.id, kind: 'short', x0: B.x, y0: B.y, x1: to.x, y1: to.y }); return kick(tk, to.x, to.y, 0.2, 12, 'short', to); }
    const to = nearestMate(tk, 30); emit({ type: 'pass', by: tk.id, to: to.id, kind: 'short', x0: B.x, y0: B.y, x1: to.x, y1: to.y }); kick(tk, to.x, to.y, 0.4, 16, 'short', to);
  }
  function nearestMate(p, maxD) { let b = null, bd = 1e9; for (const q of onPitch(p.side)) { if (q === p || q.gk) continue; const d = hyp(q.x - p.x, q.y - p.y); if (d < bd && d < (maxD || 99)) { bd = d; b = q; } } return b || onPitch(p.side).find(q => q !== p); }
  function forwardMate(p) { const c = onPitch(p.side).filter(q => q !== p && !q.gk).sort((a, b) => toA(p.side, b.x, b.y)[0] - toA(p.side, a.x, a.y)[0]); return c[Math.floor(rng() * Math.min(3, c.length))]; }

  // ---------------- on-ball decisions ----------------
  function opponentsNear(p, r) { return onPitch(1 - p.side).filter(q => hyp(q.x - p.x, q.y - p.y) < r); }
  function decide(p) {
    const [ax, ay] = toA(p.side, p.x, p.y); const dGoal = hyp(105 - ax, GOAL_Y - ay);
    const press = opponentsNear(p, 2.2);
    if (dGoal < 26 && Math.abs(ay - GOAL_Y) < 20 && rng() < (dGoal < 16 ? 0.7 : 0.22)) return shoot(p);
    if (ax > 84 && (ay < 16 || ay > 52) && rng() < 0.55) { // cross
      const box = onPitch(p.side).filter(q => q !== p && toA(p.side, q.x, q.y)[0] > 86);
      if (box.length) { const to = box[Math.floor(rng() * box.length)]; teams[p.side].stats.passes++;
        emit({ type: 'pass', by: p.id, to: to.id, kind: 'cross', x0: B.x, y0: B.y, x1: to.x, y1: to.y });
        return kick(p, to.x + (rng() - 0.5) * 3, to.y + (rng() - 0.5) * 3, 3.5 + rng() * 2, 18, 'cross', to, () => aerial(to)); }
    }
    if (press.length && rng() < 0.18 + p.at.dri / 60) return duel(p, press[0]);
    if (!press.length && rng() < 0.35) { decideAt = state.t + 0.6 + rng() * 0.8; return; } // carry on
    // pass: score teammates
    let best = null, bs = -1e9;
    for (const q of onPitch(p.side)) {
      if (q === p) continue; const [qx, qy] = toA(p.side, q.x, q.y); const d = hyp(q.x - p.x, q.y - p.y); if (d < 5 || d > 45) continue;
      const open = Math.min(...onPitch(1 - p.side).map(o => hyp(o.x - q.x, o.y - q.y)));
      const s = (qx - ax) * 0.25 + open * 1.2 - d * 0.08 + (q.gk ? -6 : 0) + rng() * 3;
      if (s > bs) { bs = s; best = q; }
    }
    if (!best) { decideAt = state.t + 0.5; return; }
    pass(p, best);
  }
  function pass(p, q) {
    const d = hyp(q.x - p.x, q.y - p.y), lng = d > 28; const lead = 0.6;
    const x1 = clamp(q.x + q.vx * lead, 0.5, 104.5), y1 = clamp(q.y + q.vy * lead, 0.5, 67.5);
    teams[p.side].stats.passes++;
    // interception
    let thief = null;
    for (const o of onPitch(1 - p.side)) { const t = ((o.x - p.x) * (x1 - p.x) + (o.y - p.y) * (y1 - p.y)) / (d * d || 1); if (t < 0.15 || t > 0.9) continue;
      const px = p.x + (x1 - p.x) * t, py = p.y + (y1 - p.y) * t; if (hyp(o.x - px, o.y - py) < (lng ? 1.1 : 1.6) && rng() < (lng ? 0.25 : 0.5)) { thief = o; break; } }
    const gkHow = p.gk ? (p.heldBall ? (d < 22 ? 'roll' : d < 40 ? 'throw' : 'kick') : 'kick') : undefined; p.heldBall = false;
    emit({ type: 'pass', by: p.id, to: q.id, how: gkHow, gk: p.gk || undefined, kind: lng ? 'long' : d > 18 && toA(p.side, x1, y1)[0] - toA(p.side, p.x, p.y)[0] > 12 ? 'through' : 'short', x0: B.x, y0: B.y, x1, y1 });
    lastPassBy = p.id;
    if (thief) { const tt = clamp(((thief.x - p.x) * (x1 - p.x) + (thief.y - p.y) * (y1 - p.y)) / (d * d), 0.2, 0.9);
      return kick(p, p.x + (x1 - p.x) * tt, p.y + (y1 - p.y) * tt, lng ? 2 : 0.2, lng ? 22 : 16, lng ? 'long' : 'short', thief, () => { emit({ type: 'intercept', by: thief.id, vs: p.id }); rate(thief, 0.08); }); }
    teams[p.side].stats.passOk++;
    if (gkHow === 'throw') return kick(p, x1, y1, 2.2, 17, 'short', q);
    kick(p, x1, y1, lng ? 5 + d * 0.08 : 0.25, lng ? 23 : 15 + p.at.pas * 0.2, lng ? 'long' : 'short', q, lng && rng() < 0.3 ? () => aerial(q) : null);
  }
  function duel(p, d) {
    const flair = (p.at.dri + p.at.fla) / 40; const skill = rng() < 0.25 + flair * 0.45;
    let k = null; if (skill) { k = p.traits[0] && rng() < 0.6 ? p.traits[0] : SKILLS[Math.floor(rng() * (p.at.fla > 14 ? 7 : 4))]; }
    const win = rng() < 0.42 + (p.at.dri - d.at.tck) * 0.025 + (skill ? 0.08 : 0);
    if (k) emit({ type: 'skill', k, by: p.id, vs: d.id, success: win, name: SKILL_TR[k] });
    if (win) {
      emit({ type: 'dribble', by: p.id, vs: d.id, success: true }); rate(p, 0.12); rate(d, -0.05);
      if (k) say(`${p.short}, ${SKILL_TR[k]} ile ${d.short} karşısında sıyrıldı!`, 'skill', p.side);
      d.stunUntil = state.t + 1.4; const [ax, ay] = toA(p.side, p.x, p.y); const [nx, ny] = fromA(p.side, ax + 3, ay + (rng() - 0.5) * 3);
      p.x += (nx - p.x) * 0.3; p.y += (ny - p.y) * 0.3; decideAt = state.t + 0.8; return;
    }
    // defender wins
    const slide = rng() < 0.3 + d.at.tck / 80; const foul = rng() < (slide ? 0.32 : 0.16);
    teams[d.side].stats.tackles++;
    emit({ type: 'tackle', by: d.id, vs: p.id, success: !foul, slide });
    if (foul) {
      teams[d.side].stats.fouls++; emit({ type: 'foul', by: d.id, vs: p.id, x: p.x, y: p.y }); rate(d, -0.1);
      p.downUntil = state.t + 1.6; emit({ type: 'whistle', k: 'foul' });
      const card = rng() < 0.22 ? (rng() < 0.08 || d.card === 'y' ? 'r' : 'y') : null;
      if (card) { const second = card === 'y' && d.card === 'y'; d.card = second ? 'r' : card; teams[d.side].stats[d.card === 'r' ? 'red' : 'yellow']++;
        emit({ type: 'card', pid: d.id, side: d.side, card: d.card, second }); say(`${d.short} ${d.card === 'r' ? 'kırmızı kartla oyun dışında!' : 'sarı kart gördü.'}`, 'card', d.side);
        if (d.card === 'r') { d.on = false; d.x = 52.5; d.y = -2; } }
      if (rng() < 0.04) { p.inj = true; emit({ type: 'injury', pid: p.id, side: p.side }); say(`${p.short} yerde, sakatlık var gibi.`, 'inj', p.side); }
      const [ax, ay] = toA(p.side, p.x, p.y); const box = ax > 88.5 && Math.abs(ay - 34) < 20.16;
      return box ? (say('Penaltı!', 'big', p.side), emit({ type: 'penalty', side: p.side }), restart('penalty', p.side, fromA(p.side, 94, 34), 4))
        : restart('freekick', p.side, [clamp(p.x, 1, 104), clamp(p.y, 1, 67)], 3.2);
    }
    rate(d, 0.1); p.downUntil = slide ? state.t + 1.1 : 0; if (!slide && rng() < 0.4) p.stumble = state.t;
    setOwner(d);
  }
  function aerial(to) {
    const keeper = gkOf(1 - to.side); const [tx0, ty0] = toA(to.side, to.x, to.y);
    if (keeper && tx0 > 91 && Math.abs(ty0 - GOAL_Y) < 14 && rng() < 0.5) {
      const claim = rng() < 0.55 + keeper.at.ref / 60; B.z = 0;
      emit({ type: 'gk', k: claim ? 'claim' : 'punch', by: keeper.id, side: keeper.side, vs: to.id, x: +B.x.toFixed(1), y: +B.y.toFixed(1) });
      say(claim ? `${keeper.short} çıktı, topu havada aldı.` : `${keeper.short} yumrukla uzaklaştırdı.`, 'n', keeper.side);
      if (claim) { setOwner(keeper); keeper.heldBall = true; keeper.holdUntil = state.t + 1.4; decideAt = state.t + 2; return; }
      const [cx, cy] = fromA(keeper.side, 22 + rng() * 10, 10 + rng() * 48); return kick(keeper, clamp(cx, 1, 104), clamp(cy, 1, 67), 4, 16, 'long', null, () => loose());
    }
    const opp = onPitch(1 - to.side).filter(o => hyp(o.x - to.x, o.y - to.y) < 2.5); const [ax] = toA(to.side, to.x, to.y);
    if (opp.length && rng() < 0.45) { const o = opp[0]; emit({ type: 'header', by: o.id, clear: true }); const [cx, cy] = fromA(o.side, toA(o.side, o.x, o.y)[0] + 25, 10 + rng() * 48);
      return kick(o, clamp(cx, 1, 104), clamp(cy, 1, 67), 6, 18, 'long', null, () => loose()); }
    if (ax > 88 && rng() < 0.7) return shoot(to, false, false, true);
    setOwner(to);
  }
  function loose() { let b = null, bd = 1e9; for (const p of players) { if (!p.on) continue; const d = hyp(p.x - B.x, p.y - B.y); if (d < bd) { bd = d; b = p; } } if (b) setOwner(b); }

  // ---------------- shooting ----------------
  function shoot(p, pen, fk, header) {
    const [ax, ay] = toA(p.side, p.x, p.y); const dist = hyp(105 - ax, GOAL_Y - ay);
    let xg = pen ? 0.76 : clamp(0.55 * Math.exp(-dist / 9) * (1 - Math.abs(ay - GOAL_Y) / 40) * (header ? 0.6 : 1) * (fk ? 0.4 : 1), 0.01, 0.7);
    const power = clamp(0.45 + (dist / 40) + (fk ? 0.15 : 0) + rng() * 0.15, 0.3, 1);
    const T = teams[p.side].stats; T.shots++; T.xg += xg;
    const r = rng(); const gk = gkOf(1 - p.side);
    let outcome = r < xg * 1.05 ? 'goal' : r < xg * 1.05 + 0.04 ? 'post' : r < 0.42 + xg * 0.3 ? 'save' : r < 0.52 + xg * 0.3 && !pen ? 'block' : 'miss';
    if (!gk && outcome === 'save') outcome = 'goal';
    const ty = GOAL_Y + (outcome === 'miss' ? (rng() < 0.5 ? -1 : 1) * (HALF_W + 0.6 + rng() * 3) : (rng() - 0.5) * 2 * (HALF_W - 0.4));
    const tz = outcome === 'miss' && rng() < 0.4 ? 2.6 + rng() : rng() * (header ? 1.6 : 2.2);
    const [gx, gyw] = fromA(p.side, outcome === 'block' ? ax + 2.5 : 105.6, outcome === 'block' ? ay : ty);
    if (outcome !== 'block' && outcome !== 'miss') T.sot++;
    const sh = emit({ type: 'shot', by: p.id, side: p.side, xg: +xg.toFixed(3), power: +power.toFixed(2), header: !!header, pen: !!pen, fk: !!fk, to: [+gyw.toFixed(2), +tz.toFixed(2)], outcome, dist: +dist.toFixed(1) });
    rate(p, outcome === 'goal' ? 0 : -0.03);
    const speed = 18 + power * 14;
    kick(p, outcome === 'block' ? gx : gx, gyw, outcome === 'block' ? 0.6 : tz * 0.55 + 0.4, speed, 'shot', null, () => {
      B.z = 0;
      if (outcome === 'goal') return goal(p, sh);
      if (outcome === 'post') { const bar = tz > 2.3; emit({ type: 'post', by: p.id, side: p.side, bar }); say(`${p.short} ${bar ? 'üst direğe' : 'direğe'} nişanladı! Top oyunda.`, 'chance', p.side);
        const [rx, ry] = fromA(p.side, 96, 34 + (rng() - 0.5) * 14); return kick(p, rx, ry, 1.5, 14, 'loose', null, () => loose()); }
      if (outcome === 'save') { const ctch = rng() < 0.5; teams[gk.side].stats.saves++; rate(gk, 0.25);
        const dy = toA(gk.side, B.x, B.y)[1] - toA(gk.side, gk.x, gk.y)[1];
        const close = sh.dist < 9 && !header && tz < 0.9 && !pen; const kind = close ? 'smother' : ctch ? 'catch' : tz > 1.7 && Math.abs(dy) > 1 ? 'tip' : 'parry';
        emit({ type: 'save', by: gk.id, vs: p.id, catch: ctch || close, kind, z: +tz.toFixed(2), dive: !close && Math.abs(dy) > 1 ? (dy < 0 ? 'N' : 'S') : null, side: gk.side, xg });
        say(ctch ? `${gk.short} topu kucakladı.` : `${gk.short} müthiş bir kurtarış yaptı!`, xg > 0.2 ? 'chance' : 'n', gk.side);
        if (ctch || close) { setOwner(gk); gk.heldBall = true; gk.holdUntil = state.t + 1.6; decideAt = state.t + 2.2; return; }
        if (rng() < 0.5) return restart('corner', p.side, fromA(p.side, 105, ty < 34 ? 0 : 68), 3);
        const [rx, ry] = fromA(p.side, 92, 34 + (rng() - 0.5) * 20); return kick(gk, rx, ry, 1, 12, 'loose', null, () => loose()); }
      if (outcome === 'block') { const bl = onPitch(1 - p.side).sort((a, b) => hyp(a.x - p.x, a.y - p.y) - hyp(b.x - p.x, b.y - p.y))[0]; emit({ type: 'block', by: bl.id, vs: p.id });
        if (rng() < 0.4) return restart('corner', p.side, fromA(p.side, 105, rng() < 0.5 ? 0 : 68), 3); return loose(); }
      emit({ type: 'miss', by: p.id, side: p.side, xg }); say(xg > 0.25 ? `${p.short} büyük fırsatı kaçırdı!` : `${p.short} şutu auta gönderdi.`, xg > 0.25 ? 'chance' : 'n', p.side);
      restart('goalkick', 1 - p.side, fromA(1 - p.side, 5.5, ty < 34 ? 30 : 38), 3);
    });
  }
  function goal(p, sh) {
    state.score[p.side]++; p.goals++; rate(p, 1.0); const ast = lastPassBy && P(lastPassBy) && P(lastPassBy).side === p.side && lastPassBy !== p.id ? P(lastPassBy) : null; if (ast) rate(ast, 0.5);
    const g = gkOf(1 - p.side); if (g) rate(g, -0.4);
    emit({ type: 'goal', side: p.side, by: p.id, ast: ast ? ast.id : null, how: sh.pen ? 'pen' : sh.fk ? 'fk' : sh.header ? 'header' : sh.dist > 18 ? 'long' : 'open', score: state.score.slice(), chainStart, xg: sh.xg });
    say(`GOL! ${p.short}${ast ? `, ${ast.short} pasında` : ''} topu ağlara gönderdi. ${state.score[0]}-${state.score[1]}`, 'goal', p.side);
    state.phase = 'goal'; pauseUntil = state.t + 6;
    pendingRestart = null; setTimeout0(() => restart('kickoff', 1 - p.side, [52.5, 34], 3));
  }
  let deferred = null; const setTimeout0 = (fn) => { deferred = fn; };

  // ---------------- half/full time ----------------
  function endHalf() {
    if (state.half === 1) { state.phase = 'ht'; emit({ type: 'whistle', k: 'ht' }); emit({ type: 'half', k: 'ht', score: state.score.slice() }); say(`İlk yarı sona erdi. ${state.score[0]}-${state.score[1]}`, 'whistle'); return; }
    if ((opts.forcePens || opts.ko) && state.score[0] === state.score[1]) { state.phase = 'pens'; emit({ type: 'whistle', k: 'ft' }); emit({ type: 'pens', k: 'start' }); say('Seri penaltı atışlarına geçiliyor.', 'whistle');
      state.pens = { kicks: [], next: 0, score: [0, 0], at: state.t + 3, done: false }; return; }
    finish();
  }
  function finish() { state.phase = 'ft'; emit({ type: 'whistle', k: 'ft' }); emit({ type: 'half', k: 'ft', score: state.score.slice() }); say(`Maç sona erdi! ${state.score[0]}-${state.score[1]}`, 'whistle'); }
  function pensTick() {
    const S = state.pens; if (S.done || state.t < S.at) return;
    if (S.cur) { // resolve
      const k = S.cur; const sc = rng() < 0.76; S.score[k.side] += sc ? 1 : 0; S.kicks.push({ side: k.side, by: k.by, scored: sc });
      const gk = gkOf(1 - k.side); emit({ type: 'penkick', side: k.side, by: k.by, gk: gk && gk.id, scored: sc, score: S.score.slice(), dive: rng() < 0.5 ? 'N' : 'S' });
      say(sc ? `${P(k.by).short} penaltıyı gole çevirdi.` : `${gk ? gk.short : 'Kaleci'} penaltıyı kurtardı!`, sc ? 'goal' : 'chance', k.side);
      S.cur = null; S.at = state.t + 3; B.x = 103; B.y = 34 + (rng() - 0.5) * 6; B.z = 0.5;
      const n = S.kicks.length, h = S.kicks.filter(x => x.side === 0).length, a = n - h, rem = (s) => Math.max(0, 5 - (s ? a : h));
      const decided = n >= 10 ? (h === a && S.score[0] !== S.score[1]) : (S.score[0] + rem(0) < S.score[1] || S.score[1] + rem(1) < S.score[0]);
      if (decided) { S.done = true; S.winner = S.score[0] > S.score[1] ? 0 : 1; emit({ type: 'pens', k: 'end', winner: S.winner, score: S.score.slice() }); finish(); }
      return;
    }
    const side = S.kicks.length % 2; const pool = onPitch(side).filter(p => !p.gk); const tk = pool[Math.floor(S.kicks.length / 2) % pool.length];
    S.cur = { side, by: tk.id }; B.x = 94; B.y = 34; B.z = 0; S.at = state.t + 2.2; state.restart = { kind: 'shootout', side, at: [94, 34], taker: tk.id };
    emit({ type: 'restart', kind: 'shootout', side, at: [94, 34], taker: tk.id });
  }

  // ---------------- main tick ----------------
  function tick() {
    tickN++; state.t += TICK;
    if (state.phase === 'pre') { state.phase = 'live'; for (const p of players) { const [x, y] = F433[p.slot]; const [wx, wy] = fromA(p.side, Math.min(x * 0.5, 48), y); p.x = wx; p.y = wy; } restart('kickoff', 0, [52.5, 34], 2); }
    if (state.phase === 'ht' || state.phase === 'ft') return;
    if (state.phase === 'live' || state.phase === 'goal' || state.phase === 'restart') {
      state.clock = Math.min(state.half === 1 ? 2700 + 120 : 5400 + 240, state.clock + TICK * CLK * (state.phase === 'goal' ? 0.5 : 1));
      state.minute = Math.floor(state.clock / 60) + 1;
    }
    if (deferred && state.t > pauseUntil) { const d = deferred; deferred = null; d(); }
    if (state.phase === 'pens') { pensTick(); for (const p of players) if (p.on) { const r = state.restart; const tk = r && r.taker === p.id;
        const [tx, ty] = p.gk && p.side !== (r ? r.side : 0) ? [104.7, 34] : tk ? [92.5, 34] : p.gk ? [60, 30 + p.side * 8] : [55 + (p.slot % 5), 24 + p.slot * 1.6 + p.side * 0.6]; moveTo(p, tx, ty, false); } return; }
    const end = state.half === 1 ? 2700 : 5400;
    if (state.clock >= end && !state.restart && !flight && state.phase === 'live' && (B.owner == null || rng() < 0.05)) { endHalf(); return; }
    // possession counter
    teams[state.poss].stats.poss++;
    // restart pending
    if (state.restart) { state.phase = 'restart'; for (const p of players) if (p.on) { const [tx, ty] = setPieceTarget(p); moveTo(p, tx, ty, false); }
      if (state.t >= pendingRestart) { const tk = P(state.restart.taker); if (tk && hyp(tk.x - state.restart.at[0], tk.y - state.restart.at[1]) < 3.5) takeRestart(); }
      return; }
    if (state.phase === 'goal') { // celebration: scorer runs to corner flag, team mates follow
      const g = events.slice().reverse().find(e => e.type === 'goal'); const sc = g && P(g.by);
      for (const p of players) if (p.on) { if (sc && p.side === sc.side && !p.gk) { const [cx, cy] = fromA(sc.side, 98, sc.y < 34 ? 6 : 62); moveTo(p, p === sc ? cx : cx - 3 + (p.slot % 3), p === sc ? cy : cy + ((p.slot % 4) - 2), p === sc); } else moveTo(p, p.x, p.y, false); }
      return; }
    // ball
    if (flight) {
      flight.t += TICK / flight.dur; const f = flight, u = Math.min(1, f.t);
      B.x = f.x0 + (f.x1 - f.x0) * u; B.y = f.y0 + (f.y1 - f.y0) * u; B.z = 4 * f.h * u * (1 - u) + (f.kind === 'shot' ? u * 0.3 : 0);
      if (u >= 1) { flight = null; B.z = 0; const to = f.to != null ? P(f.to) : null;
        if (f.cb) f.cb(); else if (to && hyp(to.x - B.x, to.y - B.y) < 3) setOwner(to); else loose(); }
      // ball out of play
      if (B.y < -0.3 || B.y > 68.3) { const s = 1 - lastTouch; flight = null; emit({ type: 'out', side: s, kind: 'throwin' }); restart('throwin', s, [clamp(B.x, 2, 103), B.y < 0 ? 0 : 68], 2.2); }
    } else if (B.owner != null) {
      const p = owner(); const sp = hyp(p.vx, p.vy) || 1; B.x = p.x + p.vx / sp * 0.55; B.y = p.y + p.vy / sp * 0.55; B.z = 0;
      if (state.t >= decideAt && !(p.holdUntil > state.t)) decide(p);
    }
    // players
    for (const p of players) {
      if (!p.on) continue;
      if (p.downUntil > state.t) { p.vx *= 0.6; p.vy *= 0.6; continue; }
      if (p.stunUntil > state.t) { moveTo(p, p.x, p.y, false); continue; }
      if (B.owner === p.id) { const [ax, ay] = toA(p.side, p.x, p.y); const [tx, ty] = fromA(p.side, Math.min(104, ax + 8), ay + (GOAL_Y - ay) * 0.25); if (p.holdUntil > state.t) moveTo(p, p.x, p.y, false); else moveTo(p, tx, ty, false); continue; }
      if (receiver === p && flight) { moveTo(p, flight.x1, flight.y1, true); continue; }
      const own = owner();
      if (own && own.side !== p.side && !p.gk) { // press: the two nearest
        const near = onPitch(p.side).filter(q => !q.gk).sort((a, b) => hyp(a.x - B.x, a.y - B.y) - hyp(b.x - B.x, b.y - B.y));
        if (near[0] === p) { moveTo(p, B.x, B.y, true); continue; }
      }
      if (!own && !flight && !p.gk) { const near = onPitch(p.side).sort((a, b) => hyp(a.x - B.x, a.y - B.y) - hyp(b.x - B.x, b.y - B.y)); if (near[0] === p) { moveTo(p, B.x, B.y, true); if (hyp(p.x - B.x, p.y - B.y) < 0.8) setOwner(p); continue; } }
      const [tx, ty] = target(p); moveTo(p, tx, ty, false);
      p.cond = Math.max(40, p.cond - 0.0009);
    }
  }

  const api = {
    state, events,
    /** advance by dt physics seconds */
    step(dt) { carryT += dt; while (carryT >= TICK - 1e-9) { carryT -= TICK; tick(); } return state; },
    /** @param {(e:any)=>void} fn */
    on(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    /** resume after half-time */
    resume() { if (state.phase !== 'ht') return; state.half = 2; state.clock = 2700; state.dir = [-1, 1]; state.phase = 'live'; restart('kickoff', 1, [52.5, 34], 2); },
    result() { return { score: state.score.slice(), pens: state.pens && state.pens.done ? state.pens.score.slice() : null, winner: state.pens && state.pens.done ? state.pens.winner : state.score[0] > state.score[1] ? 0 : state.score[1] > state.score[0] ? 1 : null, done: state.phase === 'ft' }; },
    report() { return { score: state.score.slice(), stats: teams.map(t => Object.assign({}, t.stats)), ratings: players.concat(teams[0].bench, teams[1].bench).filter(p => p.played !== false).map(p => ({ id: p.id, side: p.side, rating: +p.rating.toFixed(1), goals: p.goals })), events: events.filter(e => e.type !== 'say') }; },
    setTactics(side, t) { Object.assign(teams[side].tactics, t); emit({ type: 'tactics', side, tactics: Object.assign({}, teams[side].tactics) }); },
    sub(side, outId, inId) {
      const T = teams[side]; if (T.subsLeft <= 0) return false; const o = players.find(p => p.id === outId && p.on); const i = T.bench.findIndex(p => p.id === inId); if (!o || i < 0) return false;
      const n = T.bench.splice(i, 1)[0]; Object.assign(n, { on: true, slot: o.slot, x: 52.5, y: 68.5, gk: o.gk }); n.pos = o.pos; o.on = false; o.x = 52.5; o.y = 69; T.subsLeft--;
      players[players.indexOf(o)] = n; T.bench.push(Object.assign(o, { off: true }));
      emit({ type: 'sub', side, out: o.id, in: n.id }); say(`Oyuncu değişikliği: ${o.short} çıktı, ${n.short} girdi.`, 'sub', side); return true;
    },
    shout(side, k) { teams[side].shout = k; emit({ type: 'shout', side, k }); },
  };
  return api;
}

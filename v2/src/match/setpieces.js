// Set pieces: takers, positioning (corners, free kicks, throw-ins, penalties, goal kicks, kick-offs)
// and routines. The set-piece coach (staff.setpiece 1..20) improves delivery and marking.
import { L, W, CY, clamp, hyp, BOX_D, BOX_HW, GOAL_HW } from './geom.js';
import { goalDist } from './model.js';

/** Corner routines (attacking). Each has a delivery target and box runs. */
export const CORNER_ROUTINES = {
  mixed: { name: 'Karışık', w: { near: 1, far: 1, centre: 1, short: 0.25, edge: 0.15 } },
  near: { name: 'Ön direk', w: { near: 1 } },
  far: { name: 'Arka direk', w: { far: 1 } },
  centre: { name: 'Penaltı noktası', w: { centre: 1 } },
  short: { name: 'Kısa korner', w: { short: 1 } },
  edge: { name: 'Ceza sahası dışı', w: { edge: 1 } },
};
export const FK_ROUTINES = { auto: 'Otomatik', direct: 'Direkt şut', cross: 'Ortaya', short: 'Kısa' };
export const THROW_ROUTINES = { auto: 'Otomatik', short: 'Kısa', long: 'Uzun taç (ceza sahasına)' };

const takerScore = {
  corner: (p) => p.e.cor * 0.6 + p.e.cro * 0.25 + p.e.tec * 0.15,
  fk: (p) => p.e.fk * 0.6 + p.e.tec * 0.2 + p.e.lon * 0.1 + p.e.cmp * 0.1,
  pen: (p) => p.e.pen * 0.6 + p.e.cmp * 0.3 + p.e.fin * 0.1,
};

/** Choose the taker for a restart (user choice from tactics.takers first). */
export function pickTaker(m, r) {
  const T = m.teams[r.side]; const act = T.xi.filter((p) => !p.off && !p.isGK);
  const pref = (k) => { const id = T.tac.takers?.[k]; return id != null ? act.find((p) => p.id == id) : null; };
  const best = (f) => act.slice().sort((a, b) => f(b) - f(a))[0];
  switch (r.type) {
    case 'gk': return m.gk(r.side) || best((p) => p.e.pas);
    case 'corner': return pref('corner') || best(takerScore.corner);
    case 'pen': return pref('pen') || best(takerScore.pen);
    case 'fk': { if (r.direct) return pref('fk') || best(takerScore.fk); const near = act.slice().sort((a, b) => hyp(a.x - r.x, a.y - r.y) - hyp(b.x - r.x, b.y - r.y)); const [ax] = m.tf(r.side, r.x, r.y); if (ax > 62) return pref('fk') || best(takerScore.fk); return near[0]; }
    case 'throw': { const id = T.tac.takers?.throw; const pr = id != null ? act.find((p) => p.id == id) : null; const [ax] = m.tf(r.side, r.x, r.y); if (pr && ax > 70) return pr;
      const wide = act.filter((p) => ['FB', 'WB', 'WM', 'W'].includes(p.sd.g)); const pool = wide.length ? wide : act; return pool.slice().sort((a, b) => hyp(a.x - r.x, a.y - r.y) - hyp(b.x - r.x, b.y - r.y))[0]; }
    case 'ko': return act.filter((p) => p.sd.g === 'ST' || p.sd.g === 'AM').sort((a, b) => hyp(a.x - L / 2, a.y - CY) - hyp(b.x - L / 2, b.y - CY))[0] || act[0];
    default: return act.slice().sort((a, b) => hyp(a.x - r.x, a.y - r.y) - hyp(b.x - r.x, b.y - r.y))[0];
  }
}

/** Plan a restart: taker, taker position, special positions for both teams. */
export function planRestart(m, r) {
  if (!m.v1) return planRestart2(m, r);
  m.poss = r.side;
  const A = m.teams[r.side], D = m.teams[1 - r.side];
  const [rax, ray] = m.tf(r.side, r.x, r.y);
  // free-kick type
  if (r.type === 'fk' && !r.ifk) {
    const d = goalDist(rax, ray); const ang = Math.abs(ray - CY) / Math.max(1, L - rax);
    const fkT = pickTaker(m, { ...r, direct: true });
    const routine = A.tac.routines?.fk || 'auto';
    const directOk = d < 30 && ang < 0.75 && rax > 70; // 30 m+: worked short or crossed, not shot
    const pDirect = directOk ? clamp(0.1 + (fkT.e.fk - 0.5) * 1.2 + (d < 25 ? 0.15 : 0), 0.05, 0.7) : 0;
    if (directOk && (routine === 'direct' || (routine === 'auto' && m.rng() < pDirect))) r.direct = true;
    else if (rax > 66 && (routine === 'cross' || routine === 'auto') && !(Math.abs(ray - CY) < 12 && rax > 80)) {
      r.cross = deliveryTarget1(m, r, A, 'fk');
    }
  }
  r.taker = pickTaker(m, r);
  const pos = new Map(); r.pos = pos;
  const put = (p, ax, ay, side = p.side) => { const [x, y] = m.tf(side, clamp(ax, 0.5, L - 0.5), clamp(ay, 0.5, W - 0.5)); pos.set(p, [x, y]); };
  const tk = r.taker;
  // taker stands just behind the ball
  if (r.type === 'corner') { const [tx, ty] = m.tf(r.side, rax + 0.6, ray < CY ? ray - 0.6 : ray + 0.6); r.tpos = [clamp(tx, -1, L + 1), clamp(ty, -1, W + 1)]; }
  else if (r.type === 'throw') r.tpos = [r.x, r.y < CY ? -0.4 : W + 0.4];
  else { const [tx, ty] = m.tf(r.side, rax - 0.8, ray); r.tpos = [tx, ty]; }

  if (r.type === 'corner' || (r.type === 'fk' && r.cross) || (r.type === 'throw' && rax > 82 && tk && tk.src.traits.has('longthrow'))) {
    boxSetup1(m, r, A, D, put, rax, ray);
  } else if (r.type === 'pen') {
    penSetup(m, r, A, D, put);
    const gk = m.gk(D.side); if (gk) put(gk, 0.3, CY);
    const myGk = m.gk(A.side); if (myGk && myGk !== tk) put(myGk, 30, CY, A.side);
    r.tpos = m.tf(r.side, L - 11 - 1.2, CY);
  } else if (r.type === 'fk' && r.direct) {
    // wall
    const d = goalDist(rax, ray); const nWall = d < 20 ? 5 : d < 24 ? 4 : d < 29 ? 3 : 2;
    const dx = L - rax, dy = CY - ray, dn = hyp(dx, dy);
    const wx = rax + dx / dn * 9.15, wy = ray + dy / dn * 9.15;
    const wallers = D.xi.filter((p) => !p.off && !p.isGK).sort((a, b) => (b.src.height - a.src.height)).slice(0, nWall);
    wallers.forEach((p, i) => { const off = (i - (nWall - 1) / 2) * 0.65; put(p, L - (wx - dy / dn * off * 0), W - (wy + dx / dn * off), D.side); });
    r.wall = wallers.map((p) => p.id);
    // others: attackers around the box for rebounds; defenders goal-side markers
    const att = A.xi.filter((p) => !p.off && p !== tk && !p.isGK && p.sd.g !== 'CB');
    att.slice(0, 4).forEach((p, i) => put(p, L - 13 + (i % 2) * 2, CY - 10 + i * 6.5, A.side));
    const defo = D.xi.filter((p) => !p.off && !p.isGK && !wallers.includes(p));
    defo.slice(0, 4).forEach((p, i) => put(p, 11 + (i % 2), CY - 9 + i * 6, D.side));
    const gk = m.gk(D.side); if (gk) put(gk, 0.6, CY + (ray < CY ? 1 : -1) * 0.8, D.side);
  } else if (r.type === 'gk') {
    gkSetup(m, r, A, put);
  } else if (r.type === 'ko') {
    // kick-off: everybody in own half, opponents outside the centre circle (handled via shape clamp)
    for (const T of [A, D]) for (const p of T.xi) {
      if (p.off) continue;
      if (p.isGK) { put(p, 4, CY, T.side); continue; }
      let ax = 22 + p.sd.d * 26; let ay = CY + p.sd.l * 26;
      if (T === D && hyp(ax - L / 2, ay - CY) < 9.6) ax = L / 2 - 10;
      ax = Math.min(ax, L / 2 - 1);
      if (p === tk) { ax = L / 2 - 0.5; ay = CY; }
      put(p, ax, ay, T.side);
    }
    const mate = A.xi.find((p) => !p.off && p !== tk && (p.sd.g === 'ST' || p.sd.g === 'AM'));
    if (mate) put(mate, L / 2 - 1, CY + 6, A.side);
  }
  // anybody from the defending team must stay 9.15 m from the ball (except throw-ins: 2 m)
  r.pos = pos;
  r.keepOff = r.type === 'throw' ? 2 : r.type === 'ko' ? 9.15 : r.type === 'gk' ? 0 : 9.15;
  applyRestartTargets(m, r, true);
}

/**
 * Penalty: everyone but the taker and the two keepers outside the box and the D (≥ 9.15 m from the spot), attackers and defenders
 * mixed shoulder to shoulder along the edge of the box either side of the D, a few beside the box towards the goal line, one or
 * two further back; the defending side leaves one outlet forward and the attacking side keeps two back against the counter.
 */
function penSetup(m, r, A, D, put) {
  const tk = r.taker;
  const att = A.xi.filter((p) => !p.off && p !== tk && !p.isGK);
  const def = D.xi.filter((p) => !p.off && !p.isGK);
  // rest defence: the two most defensive attackers stay near halfway; the defenders' best forward stays up as an outlet
  att.sort((a, b) => a.sd.d - b.sd.d); const rest = att.splice(0, Math.min(2, Math.max(0, att.length - 4)));
  rest.forEach((p, i) => put(p, L / 2 + 4, CY + (i ? 9 : -9), A.side));
  def.sort((a, b) => b.sd.d - a.sd.d); const outlet = def.length > 5 ? def.splice(0, 1) : [];
  outlet.forEach((p) => put(p, L / 2 - 6, CY + 4, D.side));
  // mixed order: defender, attacker, defender, attacker … (the defender takes the inside spot of each pair)
  const mixed = []; for (let i = 0; i < Math.max(att.length, def.length); i++) { if (def[i]) mixed.push(def[i]); if (att[i]) mixed.push(att[i]); }
  // slots in the attackers' frame: edge of the box outside the D, alternating sides pair by pair; then two behind the D; then beside the box
  // a line along the 18-yard line, 1.9 m apart from the edge of the D outwards (most inside the six-yard-box width plus a
  // few metres, some wider), every other player half a metre further back; pairs alternate sides so both sides fill evenly
  const EDGE = L - BOX_D - 0.9, slots = [], STAG = [0, -0.9, -0.4];
  for (let j = 0; j < 4; j++) for (const sgn of [-1, 1]) for (const k of [2 * j, 2 * j + 1]) slots.push([EDGE + STAG[k % 3] - (k >= 6 ? 0.5 : 0), CY + sgn * (7.8 + k * 1.9)]);
  // a few just outside the D arc (9.15 m from the spot), so the line-up curves round the D instead of two straight files
  const arc = [[42, -1], [31, -1], [42, 1], [31, 1]].map(([deg, sg]) => { const a = deg * Math.PI / 180; return [L - 11 - 9.9 * Math.cos(a), CY + sg * 9.9 * Math.sin(a)]; });
  const side = []; for (let k = 0; k < 3; k++) { for (const sgn of [-1, 1]) side.push([L - 13 + k * 2.2, CY + sgn * (BOX_HW + 1)]); for (const sgn of [-1, 1]) side.push([L - 12 + k * 2.2, CY + sgn * (BOX_HW + 1.9)]); }
  const order = [...slots.slice(0, 8), arc[0], arc[1], ...slots.slice(8, 12), arc[2], arc[3], ...slots.slice(12), ...side];
  mixed.forEach((p, i) => { const [ax, ay] = order[i % order.length]; put(p, ax, ay, A.side); });
}

/**
 * Goal kick (attacking frame of the kicking side, own goal at x 0). Short build-up: the centre-backs split to the corners of the
 * box, one pivot drops in front of it, full-backs go high and wide. Long: everyone pushes up, a target man and a crowd around the
 * landing zone. Chosen from the build-up settings (play out / short distribution / to centre-backs or full-backs = short; long
 * distribution / to the target man / direct passing = long; otherwise mixed per kick). At most two team-mates in the box.
 * Opponents stay outside the box until the ball is played (r.noBox, applied in applyRestartTargets).
 */
function gkSetup(m, r, A, put) {
  const t = A.tac;
  const short = t.playOut || t.gkDist === 'short' || t.distTo === 'cbs' || t.distTo === 'fbs';
  const long = !short && (t.gkDist === 'long' || t.distTo === 'targetman' || t.direct >= 3);
  r.gkPlan = short ? 'short' : long ? 'long' : m.rng() < 0.55 ? 'short' : 'long';
  r.noBox = true;
  const out = A.xi.filter((p) => !p.off && !p.isGK);
  const by = (g) => out.filter((p) => p.sd.g === g).sort((a, b) => a.sd.l - b.sd.l);
  const cbs = by('CB'), fbs = [...by('FB'), ...by('WB')], dms = by('DM'), cms = by('CM'), wms = [...by('WM'), ...by('W')], ams = by('AM'), sts = by('ST');
  const lr = (p) => (p.sd.l < -0.05 ? -1 : p.sd.l > 0.05 ? 1 : 0);
  if (r.gkPlan === 'short') {
    // two outer centre-backs at the box corners; a middle one (back three) steps out as the first pivot
    const outer = cbs.length >= 2 ? [cbs[0], cbs[cbs.length - 1]] : cbs; const midCB = cbs.filter((p) => !outer.includes(p));
    outer.forEach((p, i) => put(p, 8, CY + (outer.length === 1 ? 0 : i ? 15.5 : -15.5)));
    const pivots = [...midCB, ...dms]; if (!pivots.length && cms.length) pivots.push(cms[Math.floor(cms.length / 2)]);
    pivots.forEach((p, i) => put(p, 19 + i * 4, CY + (pivots.length === 1 ? 0 : (i % 2 ? 7 : -7))));
    fbs.forEach((p) => put(p, 30, CY + lr(p) * 29));
    cms.filter((p) => !pivots.includes(p)).forEach((p, i) => put(p, 34, CY + (lr(p) || (i % 2 ? 1 : -1)) * 12));
    wms.forEach((p) => put(p, 48, CY + lr(p) * 28));
    ams.forEach((p) => put(p, 44, CY + lr(p) * 9));
    sts.forEach((p, i) => put(p, 60, CY + (sts.length === 1 ? 0 : i ? 6 : -6)));
  } else {
    const land = 64; // landing zone around the target man in the opponent half
    cbs.forEach((p, i) => put(p, 32, CY + (cbs.length === 1 ? 0 : -12 + 24 * i / (cbs.length - 1))));
    fbs.forEach((p) => put(p, 44, CY + lr(p) * 26));
    dms.forEach((p, i) => put(p, 46, CY + (dms.length === 1 ? 0 : i ? 6 : -6)));
    cms.forEach((p, i) => put(p, land - 8, CY + (cms.length === 1 ? 0 : (i - (cms.length - 1) / 2) * 9)));
    wms.forEach((p) => put(p, land - 2, CY + lr(p) * 20));
    ams.forEach((p) => put(p, land - 5, CY + lr(p) * 6));
    sts.forEach((p, i) => put(p, land + 2, CY + (sts.length === 1 ? 0 : i ? 4 : -4)));
  }
  const gk = m.gk(A.side); if (gk) put(gk, 5.5, CY);
}

/** Engine v1 (saved matches from before engine v2 only): attacking & defending box setups for corners, wide free kicks and long throws. */
function boxSetup1(m, r, A, D, put, rax, ray) {
  const tk = r.taker; const nearSide = ray < CY ? -1 : 1;
  const mentality = A.tac.mentality;
  const nBox = clamp(3 + (mentality >= 4 ? 1 : 0) + (mentality >= 5 ? 1 : 0) + (r.type === 'corner' ? 1 : 0), 3, 6);
  const fkLine = r.type === 'fk' ? Math.min(rax + 3, L - 8) : null; // free kicks: line up level with the defensive line
  const cand = A.xi.filter((p) => !p.off && !p.isGK && p !== tk).sort((a, b) => m.aerialScore(b) - m.aerialScore(a));
  const box = cand.slice(0, nBox);
  const slots = [[L - 5.5, CY + nearSide * 3], [L - 6, CY - nearSide * 3.5], [L - 5, CY], [L - 10, CY + nearSide * 1], [L - 8, CY - nearSide * 7], [L - 12, CY - nearSide * 3]];
  box.forEach((p, i) => { let [ax, ay] = slots[i]; if (fkLine) ax = Math.min(ax, fkLine - 1 - (i % 2)); put(p, ax, ay, A.side); });
  const rest = cand.slice(nBox);
  // one or two at the edge for second balls, the rest guard against counters
  rest.forEach((p, i) => {
    if (i < 2) put(p, L - 19, CY + (i ? 6 : -6), A.side);
    else put(p, 52 + (i - 2) * 4, CY + (i % 2 ? 12 : -12), A.side);
  });
  const gkA = m.gk(A.side); if (gkA) put(gkA, mentality >= 5 ? 30 : 18, CY, A.side);
  // defending side (their frame, own goal at 0)
  const gk = m.gk(D.side); if (gk) put(gk, 0.8, CY, D.side);
  const dNear = -nearSide; // mirrored in defenders' frame
  const scheme = D.tac.setDef || 'mixed';
  const defs = D.xi.filter((p) => !p.off && !p.isGK).sort((a, b) => m.aerialScore(b) - m.aerialScore(a));
  const outlets = defs.filter((p) => p.sd.g === 'ST' || p.sd.g === 'W').slice(0, D.tac.mentality >= 3 ? 2 : 1);
  const markers = defs.filter((p) => !outlets.includes(p));
  const zones = [[1.2, CY + dNear * 3.8], [5, CY + dNear * 2.5], [5, CY - dNear * 1.5], [5.5, CY - dNear * 4.5], [9.5, CY + dNear * 1], [10, CY - dNear * 4], [13, CY], [16, CY + dNear * 6]];
  const nZonal = scheme === 'zonal' ? markers.length : scheme === 'man' ? 1 : 4;
  r.marks = new Map();
  markers.forEach((p, i) => {
    if (i < nZonal) { const [ax, ay] = zones[i % zones.length]; put(p, ax, ay, D.side); return; }
    const t = box[i - nZonal];
    const pp = t && r.pos.get(t);
    if (pp) { const [ta, ty] = m.tf(D.side, pp[0], pp[1]); r.marks.set(p, t); put(p, Math.max(1.2, ta - 0.9), ty + (ty < CY ? 0.6 : -0.6), D.side); }
    else put(p, 14, CY + (i % 2 ? 6 : -6), D.side);
  });
  outlets.forEach((p, i) => put(p, 38 + i * 6, CY + (i ? 10 : -6), D.side));
  r.box = box.map((p) => p.id);
}


/** Apply restart targets each dead tick: normal shape, then set-piece overrides, then 9.15 m rule. */
export function applyRestartTargets(m, r, first) {
  const pos = r.pos;
  // open-play free kicks and throw-ins: the ball is never left alone. Two team-mates come short for it and the nearest
  // opponent squares up to it at the legal distance, goal-side (no one stands around in their shape while the ball waits).
  const support = new Map();
  if ((r.type === 'fk' && !r.direct && !r.cross) || (r.type === 'throw' && !pos.size)) {
    const A = m.teams[r.side], D = m.teams[1 - r.side]; const [rax, ray] = m.tf(r.side, r.x, r.y);
    const byD = (q) => hyp(q.x - r.x, q.y - r.y);
    const mates = A.xi.filter((q) => !q.off && !q.isGK && q !== r.taker && !pos.has(q)).sort((a, b) => byD(a) - byD(b)).slice(0, 2);
    const inward = ray < CY ? 1 : -1; const thr = r.type === 'throw';
    const spots = thr ? [[rax + 9, ray + inward * 6], [rax - 5, ray + inward * 9]] : [[rax + 8, ray + inward * 7], [rax - 6, ray - inward * 5]];
    mates.forEach((q, i) => { const [x, y] = m.tf(r.side, clamp(spots[i][0], 2, L - 2), clamp(spots[i][1], 1.5, W - 1.5)); support.set(q, [x, y, 0.75]); });
    const opp = D.xi.filter((q) => !q.off && !q.isGK && !pos.has(q)).sort((a, b) => byD(a) - byD(b))[0];
    if (opp) { const gap = thr ? 3 : 9.3; const [gx, gy] = m.tf(r.side, L, CY); const dx = gx - r.x, dy = gy - r.y, dn = hyp(dx, dy) || 1; support.set(opp, [clamp(r.x + dx / dn * gap, 0.5, L - 0.5), clamp(r.y + dy / dn * gap, 0.5, W - 0.5), 0.8]); }
  }
  for (const p of m.ps) {
    if (p.off) continue;
    const s = pos.get(p);
    if (s) { p.tx = s[0]; p.ty = s[1]; p.urg = r.type === 'gk' && p.side === r.side ? 0.85 : first ? 0.5 : 0.6; } // a goal kick is quick: team-mates move into the shape briskly
    if (p === r.taker && r.tpos) { p.tx = r.tpos[0]; p.ty = r.tpos[1]; p.urg = hyp(p.x - p.tx, p.y - p.ty) > 8 ? 1 : 0.8; } // the taker hurries over to the ball
    if (r.noBox && p.side !== r.side) {
      // goal kick: opponents wait outside the kicking side's box
      const [ax, ay] = m.tf(r.side, p.tx, p.ty);
      if (ax < BOX_D + 0.8 && Math.abs(ay - CY) < BOX_HW + 0.8) { const [nx, ny] = m.tf(r.side, BOX_D + 1.2, ay); p.tx = nx; p.ty = ny; }
    }
    const sp = support.get(p); if (sp && !s && p !== r.taker) { p.tx = sp[0]; p.ty = sp[1]; p.urg = sp[2]; }
    if (p.side !== r.side && r.keepOff > 0) {
      const d = hyp(p.tx - r.x, p.ty - r.y);
      if (d < r.keepOff) { const k = r.keepOff / Math.max(0.3, d); let nx = r.x + (p.tx - r.x) * k, ny = r.y + (p.ty - r.y) * k; if (d < 0.3) { const [gx] = m.tf(p.side, 0, CY); nx = r.x + Math.sign(gx - r.x || 1) * r.keepOff; ny = r.y; } p.tx = clamp(nx, 0.5, L - 0.5); p.ty = clamp(ny, 0.5, W - 0.5); }
    }
  }
}

/** Corner delivery from the routine (+ set-piece coach quality). */
export function cornerRoutine(m, r, tk) {
  if (!m.v1) return r.delivery && r.delivery.zone === 'short' ? { short: true } : deliveryAim(m, r, tk);
  const A = m.teams[r.side];
  const routine = CORNER_ROUTINES[A.tac.routines?.corner] || CORNER_ROUTINES.mixed;
  const keys = Object.keys(routine.w); const k = keys[m.rng.wpick(keys.map((x) => routine.w[x]))];
  if (k === 'short') return { short: true };
  return deliveryTarget1(m, r, A, 'corner', k, tk);
}

/** Engine v1 (saved matches from before engine v2 only): the old corner / wide free-kick delivery. */
function deliveryTarget1(m, r, A, sp, zone, tk) {
  const [, ray] = m.tf(r.side, r.x, r.y); const near = ray < CY ? -1 : 1;
  const z = zone || (['near', 'far', 'centre'][Math.floor(m.rng() * 3)]);
  let ax, ay;
  if (z === 'near') { ax = L - 5.5; ay = CY + near * 3; } else if (z === 'far') { ax = L - 6; ay = CY - near * 4; } else if (z === 'edge') { ax = L - 18; ay = CY; } else { ax = L - 10; ay = CY; }
  // the best header attacks the delivery: aim at him if the coach is good
  const coach = (A.staff.setpiece ?? 10) / 20;
  const box = (r.box || []).map((id) => m.findP(id)).filter(Boolean);
  if (box.length && m.rng() < 0.4 + 0.25 * coach) { const b = box[0]; const pp = r.pos?.get(b); if (pp) { const [ba, by] = m.tf(r.side, pp[0], pp[1]); ax = ax * 0.4 + ba * 0.6; ay = ay * 0.4 + by * 0.6; } }
  const [x, y] = m.tf(r.side, ax, ay);
  void tk; void GOAL_HW;
  return { x, y, kind: z === 'edge' ? 'low' : 'high', sp, bonus: 0.07 * (coach - 0.5) };
}

// ───────────────────────── engine v2: set-piece deliveries and box movement ─────────────────────────
// Corners, wide free kicks and long throws are planned as a routine: a delivery zone (near post, far post, penalty spot,
// six-yard box, edge of the box for a cut-back, short), a trajectory (inswinger, outswinger, driven, floated) from the
// taker's foot and the side, one attacker per zone who times a run to arrive with the ball, decoy and second-ball
// players, rest defence against the counter; the defence marks zonally, man for man or mixed (setDef) with a near-post
// player. The ball is always aimed at a runner's arrival point; the error around it grows with the taker's delivery.

/** Delivery zones (attacking frame, s = +1 when the ball is on the y = W side): where the zone's runner arrives. */
const ZONE_END = {
  near: (s) => [L - 5.0, CY + s * 2.4],
  far: (s) => [L - 5.8, CY - s * 4.4],
  centre: (s) => [L - 10.0, CY - s * 0.8],
  six: (s) => [L - 3.4, CY + s * 0.6],
};
/** Box roles for corners and long throws: run start → arrival (attacking frame). Filled in this order. */
const CORNER_RUNS = [
  { k: 'far', s: (s) => [L - 12.5, CY - s * 6.2], e: ZONE_END.far },
  { k: 'centre', s: (s) => [L - 14, CY + s * 0.6], e: ZONE_END.centre },
  { k: 'near', s: (s) => [L - 11.5, CY + s * 4.2], e: ZONE_END.near },
  { k: 'screen', s: (s) => [L - 1.5, CY + s * 0.7], e: (s) => [L - 1.8, CY + s * 0.4] },
  { k: 'far2', s: (s) => [L - 10.5, CY - s * 1.8], e: (s) => [L - 8, CY - s * 6.8] },
  { k: 'near2', s: (s) => [L - 10.5, CY + s * 1.8], e: (s) => [L - 6.5, CY + s * 0.2] },
];
/** Which runner attacks each zone (first one present). */
const ZONE_RUNNER = { near: ['near', 'near2', 'centre'], far: ['far', 'far2', 'centre'], centre: ['centre', 'far2', 'far'], six: ['screen', 'near2', 'near'], edge: ['edge'] };
/** Run speed used to time the runs (m/s) and how long before the ball a runner should arrive (s). */
const RUN_V = 6.3, RUN_EARLY = 0.15;

/** Delivery skill 0..1 of a taker. */
const delivSkill = (p, sp) => clamp(sp === 'fk' ? 0.5 * p.e.fk + 0.3 * p.e.cro + 0.2 * p.e.tec : 0.5 * p.e.cor + 0.3 * p.e.cro + 0.2 * p.e.tec, 0, 1);
/** Does the taker's natural curl bend the ball towards goal from this side (attacking frame)? */
export function isInswing(foot, ray) { const left = foot === 'L'; return ray > CY ? !left : left; }

/** v2 restart plan: as v1 for the other restarts; corners, wide free kicks and long throws get a routine (deliveryPlan). */
function planRestart2(m, r) {
  m.poss = r.side;
  const A = m.teams[r.side], D = m.teams[1 - r.side];
  const [rax, ray] = m.tf(r.side, r.x, r.y);
  if (r.type === 'fk' && !r.ifk) {
    const d = goalDist(rax, ray); const ang = Math.abs(ray - CY) / Math.max(1, L - rax);
    const fkT = pickTaker(m, { ...r, direct: true });
    const routine = A.tac.routines?.fk || 'auto';
    const directOk = d < 30 && ang < 0.75 && rax > 70;
    const pDirect = directOk ? clamp(0.1 + (fkT.e.fk - 0.5) * 1.2 + (d < 25 ? 0.15 : 0), 0.05, 0.7) : 0;
    if (directOk && (routine === 'direct' || (routine === 'auto' && m.rng() < pDirect))) r.direct = true;
    else if (rax > 66 && (routine === 'cross' || routine === 'auto') && !(Math.abs(ray - CY) < 12 && rax > 80)) r.cross = true;
  }
  r.taker = pickTaker(m, r);
  const pos = new Map(); r.pos = pos;
  const put = (p, ax, ay, side = p.side) => { const [x, y] = m.tf(side, clamp(ax, 0.5, L - 0.5), clamp(ay, 0.5, W - 0.5)); pos.set(p, [x, y]); };
  const tk = r.taker;
  if (r.type === 'corner') { const [tx, ty] = m.tf(r.side, rax + 0.6, ray < CY ? ray - 0.6 : ray + 0.6); r.tpos = [clamp(tx, -1, L + 1), clamp(ty, -1, W + 1)]; }
  else if (r.type === 'throw') r.tpos = [r.x, r.y < CY ? -0.4 : W + 0.4];
  else { const [tx, ty] = m.tf(r.side, rax - 0.8, ray); r.tpos = [tx, ty]; }
  if (r.type === 'corner' || (r.type === 'fk' && r.cross) || (r.type === 'throw' && rax > 82 && tk && tk.src.traits.has('longthrow'))) {
    boxSetup2(m, r, A, D, put, rax, ray);
  } else if (r.type === 'pen') {
    penSetup(m, r, A, D, put);
    const gk = m.gk(D.side); if (gk) put(gk, 0.3, CY);
    const myGk = m.gk(A.side); if (myGk && myGk !== tk) put(myGk, 30, CY, A.side);
    r.tpos = m.tf(r.side, L - 11 - 1.2, CY);
  } else if (r.type === 'fk' && r.direct) {
    const d = goalDist(rax, ray); const nWall = d < 20 ? 5 : d < 24 ? 4 : d < 29 ? 3 : 2;
    const dx = L - rax, dy = CY - ray, dn = hyp(dx, dy);
    const wx = rax + dx / dn * 9.15, wy = ray + dy / dn * 9.15;
    const wallers = D.xi.filter((p) => !p.off && !p.isGK).sort((a, b) => (b.src.height - a.src.height)).slice(0, nWall);
    wallers.forEach((p, i) => { const off = (i - (nWall - 1) / 2) * 0.65; put(p, L - wx, W - (wy + dx / dn * off), D.side); });
    r.wall = wallers.map((p) => p.id);
    const att = A.xi.filter((p) => !p.off && p !== tk && !p.isGK && p.sd.g !== 'CB');
    att.slice(0, 4).forEach((p, i) => put(p, L - 13 + (i % 2) * 2, CY - 10 + i * 6.5, A.side));
    const defo = D.xi.filter((p) => !p.off && !p.isGK && !wallers.includes(p));
    defo.slice(0, 4).forEach((p, i) => put(p, 11 + (i % 2), CY - 9 + i * 6, D.side));
    const gk = m.gk(D.side); if (gk) put(gk, 0.6, CY + (ray < CY ? 1 : -1) * 0.8, D.side);
  } else if (r.type === 'gk') {
    gkSetup(m, r, A, put);
  } else if (r.type === 'ko') {
    for (const T of [A, D]) for (const p of T.xi) {
      if (p.off) continue;
      if (p.isGK) { put(p, 4, CY, T.side); continue; }
      let ax = 22 + p.sd.d * 26; let ay = CY + p.sd.l * 26;
      if (T === D && hyp(ax - L / 2, ay - CY) < 9.6) ax = L / 2 - 10;
      ax = Math.min(ax, L / 2 - 1);
      if (p === tk) { ax = L / 2 - 0.5; ay = CY; }
      put(p, ax, ay, T.side);
    }
    const mate = A.xi.find((p) => !p.off && p !== tk && (p.sd.g === 'ST' || p.sd.g === 'AM'));
    if (mate) put(mate, L / 2 - 1, CY + 6, A.side);
  }
  r.pos = pos;
  r.keepOff = r.type === 'throw' ? 2 : r.type === 'ko' ? 9.15 : r.type === 'gk' ? 0 : 9.15;
  applyRestartTargets(m, r, true);
}

/**
 * Box routine (v2) for a corner, a wide free kick or a long throw: the delivery (zone + trajectory) is chosen first, then
 * every attacker gets a job for it (zone runners with a start and an arrival point, a keeper screen, edge players, rest
 * defence man-marking the opponents left upfield) and the defence a scheme (setDef): mixed = near-post player + a zonal
 * line across the six-yard box + man-markers; zonal = posts and zones only; man = a marker for every runner.
 * Writes r.delivery, r.runs (player → {s,e} world coords), r.marks (defender → attacker), r.zones (defender → spot), r.box.
 */
function boxSetup2(m, r, A, D, put, rax, ray) {
  const tk = r.taker; const s = ray < CY ? -1 : 1;   // s: the ball's side of the goal (attacking frame)
  const fk = r.type === 'fk'; const mentality = A.tac.mentality;
  const nBox = clamp(3 + (mentality >= 4 ? 1 : 0) + (mentality >= 5 ? 1 : 0) + (r.type === 'corner' ? 1 : 0), 3, 6);
  const cand = A.xi.filter((p) => !p.off && !p.isGK && p !== tk);
  const aer = (p) => m.aerialScore(p);
  // the opponents' outlets (they stay upfield): our rest defence marks them
  const defs = D.xi.filter((p) => !p.off && !p.isGK).sort((a, b) => aer(b) - aer(a));
  const nOut = clamp((D.tac.mentality >= 3 ? 2 : D.tac.mentality <= 1 ? 0 : 1), 0, Math.max(0, defs.length - nBox - 2));   // a very defensive side keeps everyone back
  const outlets = defs.filter((p) => p.sd.g === 'ST' || p.sd.g === 'W' || p.sd.g === 'AM').sort((a, b) => b.e.pac - a.e.pac).slice(0, nOut);
  // rest defence: the most defensive players, one per outlet plus a spare (never fewer than two)
  const nRest = clamp(outlets.length + 1, 2, Math.max(2, cand.length - nBox - 1));
  const byDef = cand.slice().sort((a, b) => (a.sd.d - b.sd.d) || (aer(a) - aer(b)));
  const rest = byDef.slice(0, nRest);
  let pool = cand.filter((p) => !rest.includes(p));
  // box runners: best in the air first (far post, centre), the quickest decent header for the near post
  pool.sort((a, b) => aer(b) - aer(a));
  const boxN = Math.min(nBox, pool.length - (pool.length > nBox ? 1 : 0));
  const box = pool.slice(0, boxN); pool = pool.slice(boxN);
  if (box.length >= 3) { const nearIdx = 2 + box.slice(2).reduce((bi, p, i, a) => (p.e.acc + aer(p) > a[bi].e.acc + aer(a[bi]) ? i : bi), 0); const t = box[2]; box[2] = box[nearIdx]; box[nearIdx] = t; }
  // edge of the box: the best striker of a ball for the cut-back, a second one for the clearances
  pool.sort((a, b) => (b.e.lon + b.e.tec + b.e.fin) - (a.e.lon + a.e.tec + a.e.fin));
  const edge = pool.slice(0, 2); const extra = pool.slice(2);
  // the delivery for this routine
  const roles = CORNER_RUNS.filter((x) => x.k !== 'screen' || box.length >= 5).slice(0, box.length);
  const roleOf = new Map(); const runnerOf = {};
  // the screen goes to the strongest of the runners after the first three
  if (roles.some((x) => x.k === 'screen')) { const rest3 = box.slice(3); rest3.sort((a, b) => b.e.str - a.e.str); box.splice(3, box.length - 3, ...rest3); }
  box.forEach((p, i) => { roleOf.set(p, roles[i]); runnerOf[roles[i].k] = p; });
  if (edge[0]) runnerOf.edge = edge[0]; r.edgeP = edge[0] || null;
  r.delivery = chooseDelivery(m, r, A, tk, runnerOf, ray, s);
  // positions: free kicks line up level with the defensive line (onside), corners in the usual cluster
  const lineD = fk ? clamp(L - rax - 11, 11, 18) : 0; const lineX = L - lineD;
  r.runs = new Map(); r.lineX = fk ? lineX : null;
  box.forEach((p, i) => {
    const ro = roleOf.get(p); let [sx, sy] = ro.s(s), [ex, ey] = ro.e(s);
    if (fk) { // on the line, spread across the goal; the runs start at the kick
      sx = lineX - 0.9 - (i % 2) * 0.6; sy = ey + s * 1.2 * (ro.k === 'near' ? 1 : -0.4);
      if (ro.k === 'centre') ex = Math.max(ex, L - Math.max(7.5, lineD * 0.6));
      if (ro.k === 'screen') { sx = lineX - 0.9; ex = L - 6.5; ey = CY - s * 1.5; }
    }
    put(p, sx, sy, A.side);
    const S = m.tf(A.side, sx, sy), E = m.tf(A.side, clamp(ex, 0.5, L - 0.5), clamp(ey, 0.5, W - 0.5));
    r.runs.set(p, { s: S, e: E, k: ro.k });
  });
  const edgeSpots = [[L - 18.5, CY - s * 2.5], [L - 21, CY + s * 7]];
  edge.forEach((p, i) => { let [ax, ay] = edgeSpots[i]; if (fk) ax = Math.min(ax, lineX - 3); put(p, ax, ay, A.side); });
  // short corner: one player comes short to the taker
  if (r.delivery.zone === 'short') { const sp = edge[1] || extra[0] || rest[rest.length - 1]; if (sp) put(sp, L - 9, ray - s * 9, A.side); }
  extra.forEach((p, i) => put(p, L - 26, CY + (i % 2 ? 12 : -12), A.side));
  // rest defence: goal-side of each opponent outlet, a spare in the middle
  const outSpot = (i) => [38 + i * 6, CY + (i ? 10 : -6)];   // the outlets' spots (defending frame)
  rest.forEach((p, i) => {
    if (i < outlets.length) { const [ox, oy] = outSpot(i); put(p, L - ox - 3, W - oy, A.side); }
    else put(p, L / 2 + 6 - (i - outlets.length) * 4, CY + (i % 2 ? 8 : -8), A.side);
  });
  const gkA = m.gk(A.side); if (gkA) put(gkA, mentality >= 5 ? 30 : 18, CY, A.side);
  // defence (defending frame, own goal at x 0; their near side is mirrored)
  const dN = -s;
  const gk = m.gk(D.side); if (gk) put(gk, fk ? 1.5 : 0.8, CY + dN * 0.3, D.side);
  outlets.forEach((p, i) => { const [ox, oy] = outSpot(i); put(p, ox, oy, D.side); });
  const scheme = D.tac.setDef || 'mixed';
  const avail = defs.filter((p) => !outlets.includes(p));
  const att = box.slice().sort((a, b) => aer(b) - aer(a));
  const markable = att.filter((p) => !(scheme !== 'man' && roleOf.get(p).k === 'screen'));
  // jobs in priority order; the best defenders in the air take the first ones
  const Z = fk
    ? { post: null, z2: [6, CY + dN * 2.5], z3: [6.5, CY - dN * 1.8], z1: [lineD, CY + dN * 8], z4: [lineD, CY - dN * 7], z5: [lineD - 0.5, CY] }   // free kick: two deep at the six-yard line, the rest hold the line
    : { post: [0.6, CY + dN * 3.3], z1: [2.8, CY + dN * 5.0], z2: [5.0, CY + dN * 1.8], z3: [5.0, CY - dN * 1.5], z4: [5.3, CY - dN * 4.6], z5: [9.5, CY + dN * 0.5], z6: [9.5, CY - dN * 4.0] };
  const jobs = [];
  const mk = (i) => markable[i] ? jobs.push(['mark', markable[i]]) : 0;
  const zn = (k) => Z[k] ? jobs.push(['zone', Z[k]]) : 0;
  if (scheme === 'zonal') { zn('z2'); zn('z3'); zn('post'); zn('z1'); zn('z5'); zn('z4'); zn('z6'); }
  else if (scheme === 'man') { for (let i = 0; i < markable.length; i++) mk(i); zn('z2'); zn('post'); }
  else { mk(0); zn('z2'); mk(1); zn('z3'); mk(2); zn('post'); mk(3); zn('z1'); }
  if (edge.length) jobs.push(['edge', edge[0]]);
  if (scheme !== 'man') for (let i = 0; i < markable.length; i++) if (!jobs.some((j) => j[1] === markable[i])) mk(i);
  for (const k of ['z4', 'z5', 'z6', 'z1', 'z3', 'z2']) if (!jobs.some((j) => j[1] === Z[k])) zn(k);
  r.marks = new Map(); r.zones = new Map();
  avail.forEach((p, i) => {
    const j = jobs[i];
    if (!j) { put(p, 16, CY + (i % 2 ? 7 : -7), D.side); return; }
    if (j[0] === 'zone') { put(p, j[1][0], j[1][1], D.side); r.zones.set(p, m.tf(D.side, j[1][0], j[1][1])); return; }
    const t = j[1]; const tp = r.pos.get(t); if (!tp) { put(p, 14, CY, D.side); return; }
    const [ta, tyy] = m.tf(D.side, tp[0], tp[1]);
    r.marks.set(p, t); put(p, Math.max(1.2, ta - 0.9), tyy + (tyy < CY ? 0.5 : -0.5), D.side);
  });
  r.box = box.map((p) => p.id);
}

/**
 * Pick the delivery: zone from the routine (tactics.routines.corner; free kicks and throws mix near/far/centre), weighted
 * by who is there to attack it (the best header pulls it to the far post and the spot, a quick near-post runner and an
 * inswinger to the near post), and the trajectory from the taker's curl. Short and edge only from their routines or the
 * mixed one. Uses m.rng (v2 only).
 */
function chooseDelivery(m, r, A, tk, runnerOf, ray, s) {
  const sp = r.type === 'corner' ? 'corner' : r.type === 'fk' ? 'fk' : 'throw';
  const inswing = tk ? isInswing(tk.src.foot, ray) : true;
  const id = sp === 'corner' ? (A.tac.routines?.corner || 'mixed') : 'mixed';
  const aer = (k) => (runnerOf[k] ? m.aerialScore(runnerOf[k]) : 0);
  let w;
  if (id !== 'mixed' && CORNER_ROUTINES[id]) w = { ...CORNER_ROUTINES[id].w };
  else {
    w = { near: (0.6 + (inswing ? 0.45 : 0)) * (runnerOf.near ? 0.6 + runnerOf.near.e.acc * 0.4 + aer('near') * 0.5 : 0.3), far: 0.5 + aer('far') * (inswing ? 0.8 : 1.2), centre: 0.4 + aer('centre') * 1.0, six: inswing && runnerOf.screen ? 0.22 : 0 };
    if (sp === 'corner') { w.short = 0.22 * (tk ? 1.3 - delivSkill(tk, sp) : 1); w.edge = runnerOf.edge ? 0.12 + 0.12 * runnerOf.edge.e.lon : 0; }
  }
  if (sp !== 'corner') { delete w.short; delete w.edge; if (!Object.keys(w).length) w = { near: 1, far: 1, centre: 1 }; }
  for (const k of Object.keys(w)) if (k !== 'short' && !(ZONE_RUNNER[k] || []).some((x) => runnerOf[x])) w[k] = 0;
  const keys = Object.keys(w); const tot = keys.reduce((a, k) => a + (w[k] || 0), 0);
  const zone = tot > 0 ? keys[m.rng.wpick(keys.map((k) => w[k] || 0))] : 'centre';
  // trajectory: driven (low, quick, inswinging) to the near post and the six-yard box, floated to the far post, the spot by curl
  const traj = zone === 'edge' ? 'low' : zone === 'short' ? 'short' : zone === 'far' ? (inswing ? 'inswing' : 'floated') : zone === 'near' || zone === 'six' ? (inswing ? 'driven' : 'outswing') : inswing ? 'inswing' : 'outswing';
  return { zone, traj, inswing, sp };
}

/**
 * Where the ball is aimed (v2): the zone runner's arrival point. Spread from the taker's delivery (corners: cor/cro/tec,
 * free kicks: fk/cro/tec), the set-piece coach and the team's passing error; now and then a mis-hit (three times the spread).
 * Returns the doCross target {x, y, kind, sp, sd, mis, curve, h, to, runs, marks, zones}.
 */
export function deliveryAim(m, r, tk) {
  const dv = r.delivery || { zone: 'centre', traj: 'outswing', sp: r.type === 'fk' ? 'fk' : 'corner' };
  const A = m.teams[r.side];
  let to = null; for (const k of ZONE_RUNNER[dv.zone] || []) { const q = k === 'edge' ? null : [...(r.runs || new Map()).entries()].find(([p, x]) => x.k === k && !p.off); if (q) { to = q[0]; break; } }
  let x, y;
  if (dv.zone === 'edge') { to = r.edgeP && !r.edgeP.off ? r.edgeP : null; const [ex, ey] = m.tf(r.side, L - 18.5, CY - (m.tf(r.side, r.x, r.y)[1] < CY ? -1 : 1) * 2.5); x = to ? to.x : ex; y = to ? to.y : ey; }
  else if (to && dv.zone !== 'six') { const run = r.runs.get(to); [x, y] = run.e; }
  else { const s = m.tf(r.side, r.x, r.y)[1] < CY ? -1 : 1; const [ax, ay] = (ZONE_END[dv.zone] || ZONE_END.centre)(s); [x, y] = m.tf(r.side, ax, ay); }
  const coach = (A.staff.setpiece ?? 10) / 20;
  const skill = tk ? delivSkill(tk, dv.sp) : 0.5;
  const kind = dv.traj === 'low' ? 'low' : dv.traj === 'driven' || dv.traj === 'inswing' ? 'whip' : 'high';
  const sd = (0.8 + 3.0 * (1 - skill)) * A.P.passErr * (1 - 0.14 * (coach - 0.5)) * (kind === 'whip' ? 1.1 : kind === 'low' ? 0.6 : 1) * (1 + (tk && tk.weakPen || 0));
  const mis = 0.03 + 0.06 * (1 - skill);
  // curl: an inswinger bows out and bends back towards goal, an outswinger the other way (metres of bow at mid-flight)
  const d = tk ? hyp(x - tk.x, y - tk.y) : 30;
  const curve = kind === 'low' ? 0 : (dv.inswing ? 1 : -1) * clamp(d * 0.055, 0.8, 2.4) * (dv.traj === 'driven' ? 0.7 : 1);
  const h = dv.traj === 'driven' ? clamp(1.6 + d * 0.035, 2, 2.8) : dv.traj === 'floated' ? clamp(4 + d * 0.1, 5, 8) : null;
  // shot kind of a header from it: 'corner', else 'setpiece' (a crossed free kick is not a direct free kick: v1 labelled it
  // 'fk', which skipped the defender-pressure and block terms of the shot and drew the direct free-kick animation)
  return { x, y, kind, sp: dv.sp === 'corner' ? 'corner' : 'setpiece', zone: dv.zone, sd, mis, curve, h, to, runs: r.runs || null, marks: r.marks || null, zones: r.zones || null, bonus: 0 };
}

/** A runner's spot at flight time t (timed to arrive RUN_EARLY s before the ball; a small lead so he is at full speed). */
function runAt(run, f, t, end) {
  const [sx, sy] = run.s; const [ex, ey] = end || run.e;
  const dist = hyp(ex - sx, ey - sy), T = dist / RUN_V + 0.25;
  const t0 = Math.max(0, f.T - RUN_EARLY - T);
  const u = clamp((t - t0 + 0.35) / T, 0, 1);
  return [sx + (ex - sx) * u, sy + (ey - sy) * u];
}

/** Goal-side spot of a marker on his man (world coords): between the man and the middle of the goal, 0.8 m off him. */
function goalSide(m, d, t, lag) {
  const tx = t.x - t.vx * lag, ty = t.y - t.vy * lag;
  const [gx, gy] = m.tf(d.side, 0, CY); const dx = gx - tx, dy = gy - ty, dn = hyp(dx, dy) || 1;
  return [tx + dx / dn * 0.8, ty + dy / dn * 0.8];
}

/**
 * Dead ball, v2 box routines: markers stay goal-side of their men; in the last second before the kick (the taker's run-up)
 * the runners check away from their arrival point (a decoy step) and the markers follow. Called every dead tick.
 * @param {boolean} approach the taker is at the ball and the kick is imminent
 */
export function setPieceDead(m, r, approach) {
  if (!r.runs) return;
  for (const [p, run] of r.runs) {
    if (p.off) continue;
    if (approach && run.k !== 'screen') { const [sx, sy] = run.s, [ex, ey] = run.e; const dx = sx - ex, dy = sy - ey, dn = hyp(dx, dy) || 1; p.tx = sx + dx / dn * 1.3; p.ty = sy + dy / dn * 1.3; p.urg = 0.7; }
    else { p.tx = run.s[0]; p.ty = run.s[1]; }
  }
  if (r.marks) for (const [d, t] of r.marks) { if (d.off || t.off) continue; const [x, y] = goalSide(m, d, t, 0); d.tx = x; d.ty = y; d.urg = approach ? 0.8 : 0.6; }
}

/**
 * Ball in the air from a v2 set piece: the runners make their timed runs, the markers track them (a reaction lag from
 * anticipation), the zonal players hold their spots and step to a ball dropping near them. Called from offBallTargets and
 * after each flight tick (it has the last word on these players while the ball is in the air).
 */
export function setPieceFlight(m, f) {
  const sp = f.spr; if (!sp) return;
  const land = [f.res && f.res.ix != null ? f.res.ix : f.to.x, f.res && f.res.iy != null ? f.res.iy : f.to.y];
  if (sp.runs) for (const [p, run] of sp.runs) {
    if (p.off || run.k === 'screen') continue;
    const [x, y] = runAt(run, f, f.t, p === f.target ? land : null); p.tx = x; p.ty = y; p.urg = 1;
  }
  if (sp.marks) for (const [d, t] of sp.marks) {
    if (d.off || t.off) continue;
    // a marker reads the run: he heads for where his man is going (goal-side), the more so the better his anticipation
    const k = (m.kSpAnt ?? 0.5) * (0.4 + 0.6 * d.e.ant) * (0.7 + 0.3 * d.e.mar);
    const [x0, y0] = goalSide(m, d, t, 0.15 + 0.35 * (1 - d.e.ant)); const [x1, y1] = goalSide(m, d, { x: t.tx, y: t.ty, vx: 0, vy: 0 }, 0);
    d.tx = x0 + (x1 - x0) * k; d.ty = y0 + (y1 - y0) * k; d.urg = 1;
  }
  if (sp.zones) for (const [d, z] of sp.zones) {
    if (d.off) continue; const dd = hyp(land[0] - z[0], land[1] - z[1]);
    if (dd < 4.5) { d.tx = z[0] + (land[0] - z[0]) * 0.8; d.ty = z[1] + (land[1] - z[1]) * 0.8; d.urg = 1; } else { d.tx = z[0]; d.ty = z[1]; d.urg = 0.7; }
  }
}

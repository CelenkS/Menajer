// Static shape evaluation for the separate in-possession / out-of-possession model (design note ip-oop-roles §1.4, §3.3).
// Pure: the base target formulas of attackShape/defendShape without dynamic modifiers, at three reference ball spots.
// Used by validateShape (UI and AI), shapePreview (UI pitch animation) and the engine's transition debt.
import { FORMATIONS, IP_FORMATIONS, IP_ROLES, OOP_ROLES, ipBase, oopBase, laneStatic, LANE_META, ALLOWED_IP_GROUP } from './roles.js';
import { normTactics, teamParams } from './tactics.js';

const L = 105, CY = 34;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Reference ball spots (team frame): own third, middle, final third. */
export const REFS = { own: [30, 34], mid: [52, 34], final: [80, 50] };
/**
 * Transition debt threshold: 75th percentile of the team debt over the 11 legacy formations with default roles, migrated slots
 * moving as their legacy roles (measured 112–134 m, 75th percentile about 125 m; the note expected 130–160). The warning fires
 * above DEBT0 × 1.25 (the note's +60 m was relative to its larger estimate).
 */
export const DEBT0 = 125;

/**
 * Base IP and OOP targets of every slot of a (normalised) tactic for a ball spot (team frame, metres).
 * @returns {{slot:string, ipSlot:string, ip:{x:number,y:number}, oop:{x:number,y:number}, g:string, gI:string}[]}
 */
export function staticShape(t, ref = REFS.mid) {
  const P = teamParams(t); const [bax, bay] = ref;
  const oopDefs = FORMATIONS[t.formation], ipDefs = IP_FORMATIONS[t.ipFormation || t.formation] || oopDefs;
  // in possession (attackShape base)
  const back = clamp(bax - 34 + P.push * 0.6, 12, 54);
  const front = clamp(Math.max(bax + 12 + P.push * 0.4, back + 28), 30, 78);
  const halfW = clamp(30 * P.width, 20, 33.5);
  const shiftI = clamp((bay - CY) * 0.18, -6, 6);
  const hb = bax < 62 && t.slots.some((u) => u.ip === 'i_hb' && !u.adj);
  // out of possession (defendShape base; same team frame: x 0 = own goal)
  const bd = bax, by = bay;
  let line = P.lineX; if (bd > 60) line += (bd - 60) * 0.25; line = clamp(Math.min(line, bd - 6), 3, 52);
  const depth = clamp(bd * 0.62 + 6, 15, 34); const frontO = clamp(Math.min(P.frontX, line + depth), line + 12, 80);
  const halfO = 34 * P.dwidth; const shiftO = clamp((by - CY) * 0.5, -13, 13);
  return t.slots.map((u, i) => {
    const so = oopDefs[i]; const si = ipDefs.find((d) => d.slot === u.ipSlot) || so;
    const I = ipBase(u.ip), O = oopBase(u.oop);
    if (u.adj) for (const k of ['push', 'drop', 'width', 'inside']) if (typeof u.adj[k] === 'number') I[k] += u.adj[k]; // a migrated slot moves as its legacy role
    let ipX, ipY;
    if (so.g === 'GK') { ipX = I.gkHigh ? clamp(back - 14, 6, 30) : clamp(back - 28, 3, 12); ipY = CY; }
    else {
      const d = si.g === 'WM' ? Math.max(si.d, 0.7) : si.d;
      ipX = back + d * (front - back) + (I.push + (P.push > 0 ? P.push * 0.3 : 0)) * (0.35 + 0.65 * clamp(bax / 70, 0, 1)) - I.drop;
      let l = si.g === 'ST' && Math.abs(si.l) > 0.1 ? si.l * 1.8 : si.l;
      if (hb && si.g === 'CB' && u.ip !== 'i_hb') l = clamp(l * 1.6 + Math.sign(l || 1) * 0.12, -0.9, 0.9);
      if (I.width > 0) l = l + (Math.sign(l || 1) - l) * I.width * 0.55; else if (I.width < 0) l = l * (1 + I.width * 0.6);
      if (I.inside && bax > 55) l *= 1 - 0.45 * I.inside;
      ipY = CY + l * halfW + shiftI;
      const tk = u.adj ? (u.ip === 'i_ifb' ? { legacy: true } : null) : I.tuck;
      if (tk) { if (tk.legacy) { ipX = Math.max(ipX, back + 10); ipY = CY + si.l * 10; } else if (tk.when === 'all' || (tk.when === 'build' ? bax < 62 : bax >= 50)) { ipX = back + tk.d * (front - back); ipY = CY + Math.sign(si.l) * tk.l * halfW + shiftI * 0.5; } }
      const rest = clamp(I.rest + P.restBias + (u.adj?.rest || 0), 0, 1); // (rest is not in the loop above)
      if (rest > 0.5) ipX = Math.min(ipX, Math.max(bax - 8 - 8 * rest, 12));
      ipX = clamp(ipX, 3, L - 3); ipY = clamp(ipY, 1.5, 66.5);
    }
    // OOP target (same frame)
    let oX, oY;
    if (so.g === 'GK') { oX = 3; oY = CY; }
    else {
      const leg = !!u.adj;
      const dD = !leg && O.band != null ? O.band : so.d >= 0.4 && so.d < 0.65 ? 0.33 + (so.d - 0.4) * 0.6 : so.d;
      let ax = line + Math.max(0, dD) * (frontO - line) + (leg ? 0 : O.depth);
      let ay = CY + so.l * halfO + shiftO * (leg ? 1 : O.shiftMul);
      if (!leg && O.narrow) ay = CY + (ay - CY) * (1 - 0.35 * O.narrow);
      const stays = (leg ? so.g === 'ST' && (u.adj?.stayUp || 0) + O.stayUp >= 0.5 : O.stayUp >= 0.5);
      if (stays) ax = Math.max(ax, Math.min(frontO, 60));
      oX = clamp(ax, 1, L - 1); oY = clamp(ay, 1.2, 66.8);
    }
    return { slot: so.slot, ipSlot: si.slot, g: so.g, gI: si.g, ip: { x: ipX, y: ipY }, oop: { x: oX, y: oY } };
  });
}

/** Team transition debt (metres): Σ outfield distance between the IP and OOP targets, ball at the centre spot. */
export function teamDebt(t, ref = REFS.mid) {
  const sh = staticShape(t, ref); let s = 0;
  for (const q of sh) if (q.g !== 'GK') s += Math.hypot(q.ip.x - q.oop.x, q.ip.y - q.oop.y);
  return s;
}

/**
 * UI preview (T5 §6.1): per slot the IP and OOP positions in one attacking frame (x 0 = own goal), middle reference.
 * @returns {{slotIdx:number, slot:string, ipSlot:string, pid:any, ip:{x:number,y:number}, oop:{x:number,y:number}}[]}
 */
export function shapePreview(tIn, ref = REFS.mid) {
  const t = tIn && tIn.v === 2 && tIn.slots?.every((u) => u.ip) ? tIn : normTactics(tIn);
  return staticShape(t, ref).map((q, i) => ({ slotIdx: i, slot: q.slot, ipSlot: q.ipSlot, pid: t.slots[i].pid, ip: { x: +q.ip.x.toFixed(1), y: +q.ip.y.toFixed(1) },
    oop: { x: +q.oop.x.toFixed(1), y: +q.oop.y.toFixed(1) } }));
}

const SIDE_TR = (s) => (s < 0 ? 'Sol' : 'Sağ');
/**
 * Shape coherence (§3.3): {ok, errors[], warnings[], fixes[], debt, lanes}. Errors block saving; warnings are advice.
 * Each message: {id, msg (Turkish), slot?, side?, fix?}.
 */
export function validateShape(tIn) {
  const t = tIn && tIn.v === 2 && tIn.slots?.every((u) => u.ip) ? tIn : normTactics(tIn);
  const errors = [], warnings = [], fixes = [];
  const oopDefs = FORMATIONS[t.formation], ipDefs = IP_FORMATIONS[t.ipFormation || t.formation] || oopDefs;
  // hard: roles valid for their slot groups
  t.slots.forEach((u, i) => {
    const so = oopDefs[i], si = ipDefs.find((d) => d.slot === u.ipSlot) || so;
    if (!IP_ROLES[u.ip]?.g.includes(si.g)) errors.push({ id: 'ipRole', slot: u.slot, msg: `${u.slot}: top bizdeyken rolü bu mevkiye uymuyor.` });
    if (!OOP_ROLES[u.oop]?.g.includes(so.g)) errors.push({ id: 'oopRole', slot: u.slot, msg: `${u.slot}: top rakipteyken rolü bu mevkiye uymuyor.` });
    if (!(ALLOWED_IP_GROUP[so.g] || []).includes(si.g)) warnings.push({ id: 'group', slot: u.slot, msg: `${u.slot} oyuncusu top bizdeyken alışık olmadığı bir bölgeye geçiyor (${si.slot}).` });
  });
  const mid = staticShape(t, REFS.mid), fin = staticShape(t, REFS.final);
  // rest defence: at least 2 behind the ball (or rest ≥ 0.6)
  let restN = 0; mid.forEach((q, i) => { if (q.g === 'GK') return; const I = ipBase(t.slots[i].ip); if (q.ip.x <= REFS.mid[0] - 8 || I.rest >= 0.6) restN++; });
  if (restN < 2) { errors.push({ id: 'rest', msg: 'Topu kaybedersek arkada kimse yok.' }); fixes.push({ id: 'rest', msg: 'En geride kalan iki oyuncu arkayı korusun (otomatik).' }); }
  else if (restN === 2) warnings.push({ id: 'rest', msg: 'Arkada iki oyuncu kalıyor; üç önerilir.' });
  // bodies forward
  const fwd = fin.filter((q) => q.g !== 'GK' && q.ip.x >= 70).length;
  if (fwd >= 7) warnings.push({ id: 'forward', msg: `Son üçlükte ${fwd} oyuncu: maçta fazladan koşular yarıya iner.` });
  // stay-up and first-line caps
  const stay = t.slots.filter((u) => (OOP_ROLES[u.oop]?.stayUp || 0) >= 0.5 && !u.adj).length;
  if (stay > 2) warnings.push({ id: 'stayUp', msg: `Savunmaya katılmayan ${stay} oyuncu var; en fazla ikisi yukarıda kalır.` });
  const l1 = t.slots.filter((u) => OOP_ROLES[u.oop]?.line1).length;
  if (l1 > 3) warnings.push({ id: 'line1', msg: `İlk pres hattında ${l1} oyuncu; en fazla üçü öne çıkar.` });
  // back line
  const backN = t.slots.filter((u, i) => { const so = oopDefs[i]; return so.g !== 'GK' && (so.d <= 0.15 || u.oop === 'o_fbn' || u.oop === 'o_cbc'); }).length;
  if (backN < 4) warnings.push({ id: 'backLine', msg: `Arka hat ${backN} kişi; kanat bekler geri dönmeli.` });
  // tracking holes per flank
  for (const s of [-1, 1]) {
    const ok = t.slots.some((u, i) => { const so = oopDefs[i]; if (Math.sign(so.l) !== s || Math.abs(so.l) < 0.5) return false; const O = OOP_ROLES[u.oop]; return ((so.g === 'FB' || so.g === 'WB') && (O.track ?? 0.5) >= 0.8) || u.oop === 'o_wtr'; });
    if (!ok) warnings.push({ id: 'track', side: s, msg: `${SIDE_TR(s)} kanat korumasız.` });
  }
  // §3.2 pairing rules
  if (t.slots.some((u) => u.oop === 'o_cbc') && t.trap) warnings.push({ id: 'cbcTrap', msg: 'Kollayan stoper ofsayt tuzağını zayıflatır.' });
  if (t.slots.some((u) => u.ip === 'i_hb') && ipDefs.filter((d) => d.g === 'CB').length >= 3) warnings.push({ id: 'hb3', msg: 'Arada zaten üç stoper var.' });
  if (t.slots.some((u) => u.ip === 'i_f9') && !t.slots.some((u) => { const r = IP_ROLES[u.ip]?.run; return r && ['behind', 'box', 'channel', 'late'].includes(r.type) && u.ip !== 'i_f9' && r.rate >= 0.35; })) warnings.push({ id: 'f9', msg: 'Ceza sahasına giren yok.' });
  for (const s of [-1, 1]) {
    const nb = t.slots.findIndex((u, i) => u.oop === 'o_fbn' && Math.sign(oopDefs[i].l) === s);
    if (nb >= 0 && !t.slots.some((u, i) => Math.sign(oopDefs[i].l) === s && (u.oop === 'o_wtr' || u.oop === 'o_wcv'))) warnings.push({ id: 'fbn', side: s, msg: 'Bu kanatta orta kesen kimse yok.' });
  }
  // between phases: displacement and debt
  mid.forEach((q) => { if (q.g === 'GK') return; const d = Math.hypot(q.ip.x - q.oop.x, q.ip.y - q.oop.y);
    if (d > 30) errors.push({ id: 'displace', slot: q.slot, msg: `${q.slot}: iki şekil arası ${Math.round(d)} m, çok uzun.` });
    else if (d > 22) warnings.push({ id: 'displace', slot: q.slot, msg: `${q.slot}: uzun geçiş (${Math.round(d)} m).` }); });
  const debt = teamDebt(t);
  if (debt > DEBT0 * 1.25) warnings.push({ id: 'debt', msg: 'Geçiş mesafesi uzun: top kaybında 1 saniyeye kadar geç kalırız.' });
  // lanes (warnings only)
  const lanes = laneStatic(t);
  for (const c of lanes.conflicts) { const M = LANE_META[c.id]; warnings.push({ id: c.id, side: c.side, k: +c.k.toFixed(2), msg: M.msg.replace('{yan}', SIDE_TR(c.side)), fix: M.fix }); }
  return { ok: errors.length === 0, errors, warnings, fixes, debt: Math.round(debt), debtWord: debt <= DEBT0 ? 'kısa' : debt <= DEBT0 * 1.25 ? 'orta' : 'uzun',
    lanes: { conflicts: lanes.conflicts, synergies: lanes.synergies.map((x) => ({ ...x, msg: LANE_META[x.id].msg.replace('{yan}', SIDE_TR(x.side)) })) } };
}

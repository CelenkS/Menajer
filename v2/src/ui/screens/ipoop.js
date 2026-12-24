// Diziliş ve roller, v2: separate in-possession ("Top bizde") and out-of-possession ("Top rakipte") shapes and roles.
// Design: studio note ip-oop-roles §1–3B, §6; mockups r3 tac-ip-lanes / tac-ip-gecis / tac-analysis.
// Data comes from T2's pure tables (src/match/roles2.js). The club tactic is read through sel.tactics() and written back
// only through act.setTactics() with the engine's own normalised v2 fields (ipFormation, slots[].ip/oop/ipSlot), so the
// match engine plays exactly what is shown. When the port grows the dedicated selectors (sel.ipRoles, validateShape, …)
// this adapter is the one place to switch over.
import { h, s, icon, btn, face, ovr, select, toggle } from '../ds/ui.js';
import { toast } from '../ds/overlay.js';
import { ATTR, ATTR3 } from '../ds/football.js';
import { pitchSvg } from '../ds/charts.js';
import { sel, act } from '../port.js';
import { refresh } from '../router.js';
import { tl } from '../../i18n/i18n.js';
import { normTactics } from '../../match/tactics.js';
import * as R2 from '../../match/roles2.js';
import { roleFamWord } from './familiarity.js';
import { teamMeta } from './tactics-meta.js';
import { openFormationGallery } from './formation-gallery.js';
import { lineupOp, lineupPatch } from './tactics-lineup.js';

/** View state (phase, lanes overlay, picker tab, expanded row, hovered role preview). */
export const ipui = (() => {
  let o = {}; try { o = JSON.parse(localStorage.getItem('menajer2_ipoop_ui') || '{}'); } catch { /* default */ }
  return { phase: ['ip', 'oop', 'tr'].includes(o.phase) ? o.phase : 'ip', lanes: o.lanes !== false, tab: null, open: null, hover: null };
})();
const saveUi = () => { try { localStorage.setItem('menajer2_ipoop_ui', JSON.stringify({ phase: ipui.phase, lanes: ipui.lanes })); } catch { /* quota */ } };

export const PHASE_NAME = { ip: 'Top bizde', oop: 'Top rakipte', tr: 'Geçiş' };
// 'Merkez' alone is the Home section in the dictionary, so the pitch lane gets its own English form here.
const MID = tl('Merkez', 'Centre');
const LANE_NAME = ['Sol kanat', 'Sol iç', MID, 'Sağ iç', 'Sağ kanat'];
const LANE_SHORT = ['Sol', 'Sol iç', MID, 'Sağ iç', 'Sağ'];
const LANE_X = [0, 23.5, 41.2, 58.8, 76.5, 100];
const BAND_Y = [0, 16, 33, 67, 100]; // Z4 box, Z3 final third, Z2 middle, Z1 build-up (attack upward)
const GROUP_NAME = { GK: 'Kaleci', CB: 'Stoper', FB: 'Bek', WB: 'Kanat bek', DM: 'Ön libero', CM: 'Merkez orta saha', WM: 'Kenar orta saha', W: 'Kanat', AM: 'Ofansif orta saha', ST: 'Forvet' };
const SIDE_WORD = (l) => (l < -0.12 ? 'Sol' : l > 0.12 ? 'Sağ' : '');

// ------------------------------------------------------------------ source
/**
 * Where the tactic is read from and written to. Default: the club tactic through the port. The in-match panel
 * (live-tactics.js) swaps in the running match's tactic while it is open, so the same pitch, pills and role picker
 * change the live engine instead of the saved club tactic.
 * @type {{tactics:()=>any, set:(p:any)=>void, setFormation:(f:string)=>void, setSlot:(slot:string,pid:any)=>void, refresh:()=>void, squad:()=>any[]}}
 */
const CLUB = { tactics: () => sel.tactics(), set: (p) => act.setTactics(p), setFormation: (f) => act.setFormation(f), setSlot: (sl, pid) => { const r = lineupOp(sel.tactics(), { kind: 'slot', pid, slot: sl }); if (r.ok) act.setTactics(lineupPatch(r)); else act.setSlot(sl, pid); }, refresh: () => refresh(), squad: () => sel.squad() };
let SRC = CLUB;
/** Use another tactic source (null: back to the club tactic). */
export function useSource(src) { SRC = src || CLUB; }
const rf = () => SRC.refresh();

// ------------------------------------------------------------------ model
/** Normalised v2 copy of the current tactic (never the live object). */
export function v2() { return normTactics(JSON.parse(JSON.stringify(SRC.tactics()))); }
/** OOP and IP slot definitions plus, per OOP slot index, its IP slot def. */
export function defsOf(n) {
  const oop = R2.IP_FORMATIONS[n.formation] || [], ip = R2.IP_FORMATIONS[n.ipFormation || n.formation] || oop;
  return { oop, ip, ipOf: n.slots.map((u, i) => ip.find((d) => d.slot === u.ipSlot) || oop[i]) };
}
/** Write a v2 tactic back (only the v2 fields; team instructions are untouched). */
export function applyV2(n) { return commit(n); }
/** Apply one of T2's role plans (roles2.js PRESETS): OOP formation through the port, then the v2 slots; the XI is kept. */
export function applyPreset(id) {
  const P0 = R2.PRESETS.find((x) => x.id === id); if (!P0) return;
  if (SRC.tactics().formation !== P0.oop) SRC.setFormation(P0.oop);
  const cur = SRC.tactics().slots; const ps = R2.presetSlots(id, cur);
  const slots = ps.slots.map((u, i) => ({ ...cur[i], ...u, pid: cur[i]?.pid, pi: cur[i]?.pi || {}, mig: `${cur[i]?.role}|${cur[i]?.duty}` }));
  // the plan's team instructions go on top (T2 measured the presets with them); only the keys that change are written
  const t0 = SRC.tactics(); const tac = ps.tac || {};
  const tiPatch = Object.fromEntries(Object.entries(tac).filter(([k, v]) => t0[k] !== v));
  const m = normTactics({ ...v2(), ...tac, ipFormation: ps.ipFormation, ipMap: `${P0.oop}>${ps.ipFormation || P0.oop}`, slots });
  SRC.set({ ...tiPatch, v: 2, ipFormation: m.ipFormation, ipMap: m.ipMap, slots: m.slots });
  return tiPatch;
}
/** Short Turkish list of a preset's team instructions, e.g. "Pres yoğunluğu: Yüksek · Top kaybedince: Hemen baskı". */
export function presetTacText(tac) {
  const M = new Map(teamMeta().map((x) => [x.id, x]));
  return Object.entries(tac || {}).map(([k, v]) => { const m = M.get(k); const val = m?.values?.find((x) => x.v === v); return m && val ? `${m.label}: ${val.l}` : null; }).filter(Boolean).join(' · ');
}
function commit(n) {
  const m = normTactics(n);
  SRC.set({ v: 2, ipFormation: m.ipFormation, ipMap: m.ipMap, slots: m.slots });
  return m;
}
const plain = (p) => ({ pos: p.pos, at: Object.fromEntries(Object.entries(p.at || {}).map(([k, v]) => [k, Array.isArray(v) ? (v[0] + v[1]) / 2 : v])) });
/** Suitability 0..20 of a player for a role in one phase. */
export const rate = (p, g, roleId, phase) => (p ? R2.roleRatingPhase(plain(p), g, roleId, phase) : 0);
const roleOf = (phase, id) => (phase === 'oop' ? R2.OOP_ROLES : R2.IP_ROLES)[id];
/**
 * Player familiarity with a role, 0..100, from T4's p.roleFam (sel.roleFam). Only the offline demo data has no
 * such selector; there a rough estimate stands in (current role 75, same family 55, other 30).
 */
export function roleFam(p, roleId, phase, cur, slot) {
  if (sel.roleFam) { const v = sel.roleFam(p.id, roleId, slot); if (v != null) return v; }
  if (roleId === cur) return 75;
  const a = roleOf(phase, roleId)?.fam, b = roleOf(phase, cur)?.fam;
  return a && a === b ? 55 : 30;
}
/** Pitch position (%) of a slot def, attack upward. */
const P = (d) => ({ x: 50 + d.l * 40, y: d.d === -1 ? 89 : 71.5 - d.d * 55.5 });
/** Distance in metres between two slot defs on a 68×105 pitch. */
const metres = (a, b) => { const A = P(a), B = P(b); return Math.hypot((A.x - B.x) * 0.68, (A.y - B.y) * 1.05); };
const debtWord = (m) => (m < 100 ? 'Kısa' : m < 160 ? 'Orta' : 'Uzun');
const moveTone = (m) => (m > 22 ? 'is-long' : m >= 15 ? 'is-mid' : 'is-short');

/** All transitions (IP slot → OOP slot) of the outfield players, longest first. */
export function transitions(n) {
  const D = defsOf(n);
  return n.slots.map((u, i) => ({ i, u, m: D.oop[i].g === 'GK' ? 0 : metres(D.ipOf[i], D.oop[i]) })).filter((x) => x.m > 0).sort((a, b) => b.m - a.m);
}

// ------------------------------------------------------------------ lanes, conflicts, fixes
/** Accusative with Script.ek (Chambers'ı, Queiroz'u); plain fallback when the script is not loaded. */
const ekI = (w) => (globalThis.Script?.ek ? globalThis.Script.ek(w, 'I') : w);
const yan = (side) => (side < 0 ? 'Sol' : side > 0 ? 'Sağ' : '');
const isS3 = (c) => c.why === 'S3' && R2.LANE_META[c.id]?.msgS3;
const msgOf = (c) => (isS3(c) ? R2.LANE_META[c.id].msgS3 : R2.LANE_META[c.id].msg).replace('{yan}', yan(c.side)).replace(/^\s+/, '');
/** Fix text of a lane warning (S3-specific K2 text when the warning comes from the false-9 shape). */
const fixOf = (c) => (isS3(c) && R2.LANE_META[c.id].fixS3) || R2.LANE_META[c.id].fix;
/** Conflicts that count when scoring a tactic (warnOnly ones are shown, never scored). */
const S3_FIX = new Set(['i_w', 'i_wm', 'i_wp']);
const real = (cs) => cs.filter((c) => !c.warnOnly).length;
const sevWord = (k) => (k >= 0.66 ? 'ciddi' : k >= 0.33 ? 'orta' : 'hafif');
const fixCache = new Map();
/**
 * Smallest single-role change that clears a conflict without creating a new one; prefers the player who suits the new
 * role best. Returns {i, role} or {focus:'mixed'} (K7), or null.
 */
export function fixFor(n, c) {
  if (c.id === 'K7') return { focus: 'mixed' };
  const key = `${c.id}|${c.side}|${n.formation}|${n.ipFormation}|${n.focus}|${n.slots.map((u) => `${u.ipSlot}:${u.ip}:${u.oop}:${u.pid || ''}`).join(',')}`;
  if (fixCache.has(key)) return fixCache.get(key);
  const D = defsOf(n); const base = R2.laneStatic(n); const nBase = real(base.conflicts);
  let best = null;
  n.slots.forEach((u, i) => {
    const sd = D.ipOf[i]; if (sd.g === 'GK') return;
    const side = sd.l < -0.12 ? -1 : sd.l > 0.12 ? 1 : 0;
    if (c.side && side !== c.side) return;
    const p = u.pid ? sel.player(u.pid) : null;
    for (const id of R2.IP_ROLE_IDS) {
      if (id === u.ip || !R2.ipRoleOk(id, sd, D.ip)) continue;
      if (c.why === 'S3' && !S3_FIX.has(id)) continue; // T2: the S3 width gap is fixed by a real wide forward, not by the full-back
      const t = { ...n, slots: n.slots.map((x, j) => (j === i ? { ...x, ip: id } : x)) };
      const r = R2.laneStatic(t);
      // the target must go; real conflicts must drop (or, for a warnOnly target, not grow)
      if (r.conflicts.some((x) => x.id === c.id && x.side === c.side) || (c.warnOnly ? real(r.conflicts) > nBase : real(r.conflicts) >= nBase)) continue;
      const score = (p ? rate(p, sd.g, id, 'ip') : 10) - (real(r.conflicts) * 2);
      if (!best || score > best.score) best = { i, role: id, score };
    }
  });
  if (fixCache.size > 200) fixCache.clear();
  fixCache.set(key, best);
  return best;
}
function applyFix(n, f) {
  if (!f) return;
  if (f.focus) { SRC.set({ focus: f.focus }); toast('Hücum yönü karışık yapıldı'); return; }
  const u = n.slots[f.i]; const p = u.pid ? sel.player(u.pid) : null;
  commit({ ...n, slots: n.slots.map((x, j) => (j === f.i ? { ...x, ip: f.role } : x)) });
  toast(`${p ? p.name : 'Oyuncu'}: top bizdeyken ${R2.IP_ROLES[f.role].name}`);
}
const fixLabel = (n, f) => {
  if (!f) return null;
  if (f.focus) return 'Düzelt: hücum yönü → Karışık';
  const u = n.slots[f.i]; const p = u.pid ? sel.player(u.pid) : null;
  return `Düzelt: ${p ? p.name.split(' ').slice(-1)[0] : GROUP_NAME[defsOf(n).ipOf[f.i].g]} → ${R2.IP_ROLES[f.role].name}`;
};
/** Players of the side involved in a conflict (for the "Taşkın + Bozkurt" line). */
function involved(n, c) {
  const D = defsOf(n);
  return n.slots.map((u, i) => ({ u, i, sd: D.ipOf[i] })).filter(({ sd }) => sd.g !== 'GK' && (c.side ? Math.sign(sd.l) === c.side && Math.abs(sd.l) > 0.12 : false))
    .filter(({ u }) => { const R = R2.IP_ROLES[u.ip]; return R && (R.lane === 'flank' || (R.width || 0) > 0.5 || R.high); })
    .map(({ u }) => { const p = u.pid ? sel.player(u.pid) : null; return `${p ? p.name.split(' ').slice(-1)[0] : '?'} (${R2.IP_ROLES[u.ip].name})`; });
}

/** Validator rows: conflicts with the fix button, or one calm row. @param {{compact?:boolean}} [o] */
export function validator(n, ls, o = {}) {
  const cs = ls.conflicts;
  if (!cs.length) return h('div', { class: ['val', 'is-ok', o.compact && 'val--c'], role: 'status' }, icon('check', { size: 16 }), h('b', null, 'Koridorlar dengeli'), ls.synergies.length ? h('small', null, ls.synergies.map((x) => R2.LANE_META[x.id].name).join(' · ')) : null);
  if (o.compact) {
    const c = cs[0]; const f = fixFor(n, c);
    return h('div', { class: 'val val--c', role: 'status' }, h('span', { class: 'val__id' }, c.id), h('span', { class: 'ell' }, msgOf(c)), cs.length > 1 ? h('small', { class: 'mu' }, `+${cs.length - 1}`) : null,
      f ? btn(fixLabel(n, f), { kind: 'sec', size: 's', onClick: () => applyFix(n, f) }) : null);
  }
  return h('ul', { class: 'val', 'aria-label': 'Koridor uyarıları' }, cs.map((c) => {
    const f = fixFor(n, c); const who = c.id === 'K1' ? involved(n, c) : [];
    return h('li', { class: `val--${c.id.toLowerCase()}` }, h('span', { class: 'val__id' }, c.id),
      h('div', null, h('p', null, msgOf(c)), h('small', { class: 'mu' }, [who.length ? who.join(' + ') : null, `etkisi ${sevWord(c.k)}`].filter(Boolean).join(' · ')),
        f ? btn(fixLabel(n, f), { kind: 'sec', size: 's', onClick: () => applyFix(n, f) }) : h('small', { class: 'mu' }, fixOf(c))));
  }));
}

/** "Son üçlükte koridorlar": five cells with the number of players arriving in each lane of the final third. */
export function laneStrip(ls) {
  const k1 = new Set(ls.conflicts.filter((c) => c.id === 'K1').map((c) => (c.side < 0 ? 0 : 4)));
  const k2 = new Set(ls.conflicts.filter((c) => c.id === 'K2').map((c) => (c.side < 0 ? 0 : 4)));
  return h('ol', { class: 'lstrip', 'aria-label': 'Son üçlükte koridor doluluğu' }, LANE_NAME.map((nm, l) => {
    const v = ls.O.final[l][2] + ls.R[l][2];
    return h('li', { class: [k1.has(l) && 'is-k1', k2.has(l) && 'is-k2', v >= 0.75 && 'is-on'] }, h('b', { class: 'num' }, String(Math.round(v))), h('small', null, nm));
  }));
}

/** 5×4 heat grid of the attack (lanes × zones), for the Analiz tab. */
export function laneHeat(ls) {
  const v = (l, z) => ls.O.build[l][z] * 0.4 + ls.O.final[l][z] + ls.R[l][z];
  const max = Math.max(1, ...LANE_NAME.flatMap((_, l) => [0, 1, 2, 3].map((z) => v(l, z))));
  const ZN = ['Kuruluş', 'Orta', 'Son üçlük', 'Ceza sahası'];
  const bad = new Map(ls.conflicts.filter((c) => c.id === 'K1' || c.id === 'K2').map((c) => [`${c.side < 0 ? 0 : 4}:2`, c.id.toLowerCase()]));
  return h('div', { class: 'lheat' },
    h('div', { class: 'lheat__g', role: 'table', 'aria-label': 'Koridor ve bölge doluluğu' },
      [3, 2, 1, 0].map((z) => h('div', { class: 'lheat__r', role: 'row' }, h('span', { class: 'lheat__z', role: 'rowheader' }, ZN[z]),
        LANE_NAME.map((nm, l) => { const x = v(l, z); return h('span', { role: 'cell', class: ['lheat__c', bad.has(`${l}:${z}`) && `is-${bad.get(`${l}:${z}`)}`, x / max > 0.55 && 'is-hot'], style: { '--a': String(Math.min(1, x / max)) }, 'aria-label': `${nm}, ${ZN[z]}: ${x.toFixed(1).replace('.', ',')}` }, x >= 0.15 ? x.toFixed(1).replace('.', ',') : ''); }))),
      h('div', { class: 'lheat__r lheat__h', role: 'row' }, h('span'), LANE_NAME.map((nm) => h('span', { role: 'columnheader' }, nm)))),
    h('p', { class: 'lheat__lg t-xs mu' }, h('i', { class: 'lg-lo' }), 'Az', h('i', { class: 'lg-hi' }), 'Kalabalık', h('i', { class: 'lg-k1' }), 'Sıkışık', h('i', { class: 'lg-k2' }), 'Boş kanat'));
}

/** Assistant line about lanes (plain Turkish, names). */
export function laneAdvice(n, ls) {
  const c = ls.conflicts[0];
  if (!c) return ls.synergies.length ? `${R2.LANE_META[ls.synergies[0].id].msg.replace('{yan}', yan(ls.synergies[0].side))} Koridorlar dengeli, böyle devam.` : 'Koridorlar dengeli: her kanatta bir oyuncu var, ceza sahasına giren ve arkaya koşan da var.';
  const f = fixFor(n, c);
  const fix = f && !f.focus ? (() => { const u = n.slots[f.i]; const p = u.pid ? sel.player(u.pid) : null; const who = p ? ekI(p.name.split(' ').slice(-1)[0]) : 'Oyuncuyu'; return ` ${who} ${R2.IP_ROLES[f.role].name.toLocaleLowerCase('tr')} rolüne çekersek bu düzelir.`; })() : f ? ' Hücum yönünü karışık yaparsak bu düzelir.' : ` ${fixOf(c)}`;
  return `${msgOf(c)}${fix}`;
}

// ------------------------------------------------------------------ pitch
/** Phase toggle (radiogroup, keys 1/2/3) with the lanes switch. */
export function phaseToggle(onChange) {
  const opts = [['ip', 1], ['oop', 2], ['tr', 3]];
  const el = h('div', { class: 'phs', role: 'radiogroup', 'aria-label': 'Görünüm' }, opts.map(([v, k]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(ipui.phase === v), class: ipui.phase === v ? 'is-on' : '', tabindex: ipui.phase === v ? 0 : -1, onclick: () => onChange(v) },
    PHASE_NAME[v], h('kbd', { class: 'phs__k', 'aria-hidden': 'true' }, String(k)))));
  el.addEventListener('keydown', (e) => {
    const i = opts.findIndex(([v]) => v === ipui.phase);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const nx = opts[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3][0]; onChange(nx); requestAnimationFrame(() => /** @type {HTMLElement|null} */ (document.querySelector('.phs .is-on'))?.focus()); }
  });
  return h('div', { class: 'phs-row' }, el, h('div', { class: ['phs-lanes', ipui.phase !== 'ip' && 'is-off'] }, toggle('Koridorlar', ipui.lanes, (v) => { ipui.lanes = v; saveUi(); document.querySelectorAll('.ipp').forEach((x) => x.classList.toggle('show-lanes', v)); })));
}

/** Lane overlay: grid, K1 hatch + count, K2 dashed "boş", synergy connectors. */
function laneLayer(n, ls) {
  const D = defsOf(n);
  const layer = h('div', { class: 'ipp-lanes', 'aria-hidden': 'true' });
  for (const x of LANE_X.slice(1, -1)) layer.appendChild(h('i', { class: 'ipp-lanes__v', style: { left: `${x}%` } }));
  for (const y of BAND_Y.slice(1, -1)) layer.appendChild(h('i', { class: 'ipp-lanes__h', style: { top: `${y}%` } }));
  LANE_NAME.forEach((nm, l) => layer.appendChild(h('small', { class: 'ipp-lanes__t', style: { left: `${(LANE_X[l] + LANE_X[l + 1]) / 2}%` } }, h('span', { class: 'ipp-lanes__l' }, nm), h('span', { class: 'ipp-lanes__s' }, LANE_SHORT[l]))));
  layer.appendChild(h('small', { class: 'ipp-lanes__b', style: { top: `${(BAND_Y[1] + BAND_Y[2]) / 2}%` } }, 'Son üçlük'));
  layer.appendChild(h('small', { class: 'ipp-lanes__b', style: { top: `${(BAND_Y[3] + BAND_Y[4]) / 2}%` } }, 'Kuruluş'));
  for (const c of ls.conflicts) {
    if (c.id !== 'K1' && c.id !== 'K2') continue;
    const l = c.side < 0 ? 0 : 4; const v = ls.O.final[l][2] + ls.R[l][2];
    layer.appendChild(h('div', { class: ['ipp-zone', `is-${c.id.toLowerCase()}`], style: { left: `${LANE_X[l]}%`, width: `${LANE_X[l + 1] - LANE_X[l]}%`, top: `${BAND_Y[1]}%`, height: `${BAND_Y[2] - BAND_Y[1]}%` } },
      h('b', { class: 'ipp-zone__c' }, c.id === 'K1' ? String(Math.max(2, Math.round(v))) : 'boş')));
  }
  // synergy connectors between the two players on that flank
  const svg = s('svg', { class: 'ipp-syn', viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
  for (const y of ls.synergies) {
    if (!y.side) continue;
    const on = n.slots.map((u, i) => ({ u, sd: D.ipOf[i] })).filter(({ sd }) => sd.g !== 'GK' && Math.sign(sd.l) === y.side && Math.abs(sd.l) > 0.3).sort((a, b) => b.sd.d - a.sd.d);
    if (on.length < 2) continue;
    const a = P(on[0].sd), b = P(on[on.length - 1].sd);
    svg.appendChild(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'vector-effect': 'non-scaling-stroke' }));
  }
  layer.appendChild(svg);
  return layer;
}

/** Geçiş layer: ghosts at the OOP spot and arrows for moves of 8 m or more. */
function transitLayer(n) {
  const D = defsOf(n);
  const svg = s('svg', { class: 'ipp-arr', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    s('defs', null, ...['short', 'mid', 'long'].map((k) => s('marker', { id: `ipp-ah-${k}`, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', class: `ipp-ah is-${k}` })))));
  const ghosts = h('div', { class: 'ipp-ghosts', 'aria-hidden': 'true' });
  n.slots.forEach((u, i) => {
    if (D.oop[i].g === 'GK') return;
    const m = metres(D.ipOf[i], D.oop[i]); if (m < 8) return;
    const a = P(D.ipOf[i]), b = P(D.oop[i]); const tone = moveTone(m);
    svg.appendChild(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: tone, 'vector-effect': 'non-scaling-stroke', 'marker-end': `url(#ipp-ah-${tone.slice(3)})` }));
    ghosts.appendChild(h('i', { class: ['ipp-ghost', tone], style: { left: `${b.x}%`, top: `${b.y}%` } }));
  });
  return h('div', { class: 'ipp-tr' }, svg, ghosts);
}

/** Role line under a disc. Geçiş shows "IP ▸ OOP" only for the runs that matter (15 m or more) to keep the board legible. */
const discLabel = (u, phase, m = 99) => (phase === 'oop' ? R2.OOP_ROLES[u.oop]?.name : phase === 'ip' ? R2.IP_ROLES[u.ip]?.name : m >= 15 ? `${R2.IP_ROLES[u.ip]?.name || ''} ▸ ${R2.OOP_ROLES[u.oop]?.name || ''}` : R2.IP_ROLES[u.ip]?.name) || '';

/**
 * The v2 pitch: discs at the phase's positions, animated between phases; lanes overlay; Geçiş arrows.
 * @param {{slot:string|null, onPick:(slot:string)=>void, onDrop:(slot:string, data:any)=>void, problems?:Map<string,{soft?:boolean,text:string}>}} o
 */
export function ipPitch(n, o) {
  const D = defsOf(n); const ls = R2.laneStatic(n);
  const root = h('div', { class: ['tc-pitch', 'ipp', 'on-pitch', `is-${ipui.phase}`, ipui.lanes && 'show-lanes'], 'data-phase': ipui.phase });
  root.appendChild(pitchSvg({ fit: 'none' }));
  root.appendChild(laneLayer(n, ls));
  root.appendChild(transitLayer(n));
  const order = n.slots.map((_, i) => i).sort((a, b) => D.oop[a].d - D.oop[b].d);
  n.slots.forEach((u, i) => {
    const p = u.pid ? sel.player(u.pid) : null; const pr = o.problems?.get(u.slot);
    const at = P(ipui.phase === 'oop' ? D.oop[i] : D.ipOf[i]); // Geçiş: disc at the IP spot, ghost at the OOP spot
    const g = ipui.phase === 'oop' ? D.oop[i].g : D.ipOf[i].g; const roleId = ipui.phase === 'oop' ? u.oop : u.ip;
    const r = p ? rate(p, g, roleId, ipui.phase === 'oop' ? 'oop' : 'ip') : 0;
    const sv = p ? R2.ratingStars(r) : 0; const ft = p ? FIT_TIER(sv) : null;
    const el = h('button', { type: 'button', class: ['tc-disc', 'ipp-d', !p && 'is-empty', ft && `fit-${ft.k}`, pr && (pr.soft ? 'is-warn' : 'is-bad'), o.slot === u.slot && 'is-sel', D.oop[i].g === 'GK' && 'is-gk', at.x < 28 && 'is-edge-l', at.x > 72 && 'is-edge-r'],
      style: { left: `${at.x}%`, top: `${at.y}%`, '--dl': `${order.indexOf(i) * 15}ms` }, draggable: 'true', 'data-i': String(i),
      'aria-label': `${GROUP_NAME[D.oop[i].g]}: ${p ? `${p.name}, rol uyumu ${ft.l.toLocaleLowerCase('tr')}` : 'boş'}, ${discLabel(u, ipui.phase)}`, 'aria-pressed': String(o.slot === u.slot),
      'data-tip': pr ? pr.text : !p ? 'Bu mevki boş: dokun, oyuncu seç' : ft.k === 'd' || ft.k === 'c' ? `${p.name} bu rolde ${ft.l.toLocaleLowerCase('tr')} (${String(sv).replace('.', ',')}/5). Dokun, daha uygun rol ya da oyuncu seç.` : null,
      onclick: () => o.onPick(u.slot),
      ondragstart: (e) => e.dataTransfer.setData('text/plain', JSON.stringify({ pid: u.pid, from: u.slot, i })),
      ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); try { o.onDrop(u.slot, JSON.parse(e.dataTransfer.getData('text/plain'))); } catch { /* foreign drag */ } } },
    p ? h('span', { class: 'tc-disc__f' }, face(p, p.club, 44, { cls: 'tc-disc__img' }), p.squadNo ? h('i', { class: 'tc-disc__no num' }, p.squadNo) : null, ovr(p, { size: 's' })) : h('b', null, icon('plus', { size: 16 })),
    h('span', { class: 'tc-disc__n' }, p ? p.name.split(' ').slice(-1)[0] : 'Boş'),
    p ? miniStars(R2.ratingStars(r)) : null,
    h('em', null, discLabel(u, ipui.phase, D.oop[i].g === 'GK' ? 0 : metres(D.ipOf[i], D.oop[i]))));
    root.appendChild(el);
  });
  if (o.edit && ipui.phase === 'oop' && o.onMove) {
    const taken = new Set(D.oop.map((d) => d.slot));
    for (const [code, d, l, g] of R2.GRID) {
      if (taken.has(code)) continue; const at = P({ d, l });
      root.appendChild(h('button', { type: 'button', class: 'ipp-ghost', style: { left: `${at.x}%`, top: `${at.y}%` }, 'aria-label': `${GROUP_NAME[g]} mevkisi${o.slot ? `: seçili oyuncuyu buraya taşı` : ''}`, 'data-tip': `${GROUP_NAME[g]}${SIDE_WORD(l) ? ` (${SIDE_WORD(l).toLocaleLowerCase('tr')})` : ''}`,
        ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('is-over'); }, ondragleave: (e) => e.currentTarget.classList.remove('is-over'),
        ondrop: (e) => { e.preventDefault(); try { const x = JSON.parse(e.dataTransfer.getData('text/plain')); if (x.from) o.onMove(x.from, code); } catch { /* foreign drag */ } },
        onclick: () => { if (o.slot) o.onMove(o.slot, code); else toast('Önce taşımak istediğin oyuncuya dokun.'); } },
      h('i', null, icon('plus', { size: 12 }))));
    }
    root.classList.add('is-edit');
  }
  return root;
}
/** Role fit band of a slot from its stars (0..5): colours the face ring on the board (fm-tactics.css .fit-a…d). */
export const FIT_TIER = (v) => (v >= 4 ? { k: 'a', l: 'Çok iyi' } : v >= 3 ? { k: 'b', l: 'İyi' } : v >= 2 ? { k: 'c', l: 'Zayıf' } : { k: 'd', l: 'Uygunsuz' });
/**
 * Role-fit legend for a board built by ipPitch: how many slots sit in each band (the ring colours) and how many are
 * empty, with a link to the first empty or weak slot. Used under the tactics board and the in-match shape board.
 * @param {HTMLElement} board
 */
export function fitKey(board) {
  const discs = [...board.querySelectorAll('.ipp-d')];
  const count = (k) => discs.filter((d) => d.classList.contains(k)).length;
  const empty = count('is-empty');
  const bands = [['a', 'Çok iyi'], ['b', 'İyi'], ['c', 'Zayıf'], ['d', 'Uygunsuz']].map(([k, l]) => ({ k, l, n: count(`fit-${k}`) }));
  const weak = bands[2].n + bands[3].n;
  const goWeak = () => { const d = /** @type {HTMLElement|null} */ (board.querySelector('.ipp-d.is-empty, .ipp-d.fit-d, .ipp-d.fit-c')); if (d) d.click(); };
  return h('div', { class: 'fmt-key__fit', role: 'group', 'aria-label': 'Rol uyumu' },
    h('span', { class: 'fmt-key__t' }, 'Rol uyumu'),
    bands.map((b) => h('span', { class: ['fmt-key__b', `fit-${b.k}`, !b.n && 'is-zero'] }, h('i', { 'aria-hidden': 'true' }), b.l, h('b', { class: 'num' }, b.n))),
    empty ? h('span', { class: 'fmt-key__b is-empty' }, h('i', { 'aria-hidden': 'true' }), 'Boş', h('b', { class: 'num' }, empty)) : null,
    empty || weak ? h('button', { type: 'button', class: 'fmt-key__go', onclick: goWeak }, empty ? 'Boş mevkiyi doldur' : 'Zayıf mevkiye bak') : null);
}
const miniStars = (v) => h('span', { class: 'tc-stars ipp-st', role: 'img', 'aria-label': `Rol uyumu ${v}/5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: v >= i ? 'on' : v >= i - 0.5 ? 'half' : '' })));
const starsRow = miniStars;

/**
 * Switch the phase in place so the discs glide (650 ms, back to front); falls back to a re-render when the board is gone.
 * Reduced motion: CSS swaps the glide for a short cross-fade.
 */
export function setPhase(v) {
  if (ipui.phase === v) return;
  ipui.phase = v; saveUi();
  const board = /** @type {HTMLElement|null} */ (document.querySelector('.ipp'));
  if (!board) { rf(); return; }
  const n = v2(); const D = defsOf(n);
  board.classList.remove('is-ip', 'is-oop', 'is-tr'); board.classList.add(`is-${v}`); board.dataset.phase = v;
  board.classList.add('is-moving'); setTimeout(() => board.classList.remove('is-moving'), 820);
  board.querySelectorAll('.ipp-d').forEach((el) => {
    const i = +(/** @type {HTMLElement} */ (el).dataset.i || 0); const u = n.slots[i]; const at = P(v === 'oop' ? D.oop[i] : D.ipOf[i]);
    /** @type {HTMLElement} */ (el).style.left = `${at.x}%`; /** @type {HTMLElement} */ (el).style.top = `${at.y}%`;
    const em = el.querySelector('em'); if (em) em.textContent = discLabel(u, v, D.oop[i].g === 'GK' ? 0 : metres(D.ipOf[i], D.oop[i]));
  });
  // the rest of the screen (picker tab, aside, footer) re-renders after the glide
  setTimeout(() => rf(), 680);
}

/** Geçiş footer: total distance word + legend. */
export function gfoot(n) {
  const tr = transitions(n); const total = Math.round(tr.reduce((a, x) => a + x.m, 0));
  return h('div', { class: 'gfoot' }, h('span', { class: 'mu' }, 'Geçiş mesafesi'), h('b', null, debtWord(total)), h('small', { class: 'mu num' }, `toplam ${total} m`),
    h('span', { class: 'gfoot__lg' }, h('i', { class: 'is-short' }), '<15 m', h('i', { class: 'is-mid' }), '15–22 m', h('i', { class: 'is-long' }), '>22 m'));
}
/** Top-3 longest transitions (Geçiş aside). */
export function longest(n) {
  const tr = transitions(n).slice(0, 3);
  return h('ol', { class: 'glong' }, tr.map((x) => { const p = x.u.pid ? sel.player(x.u.pid) : null;
    return h('li', null, h('b', { class: ['num', moveTone(x.m)] }, `${Math.round(x.m)} m`), h('span', null, `${p ? p.name.split(' ').slice(-1)[0] : GROUP_NAME[defsOf(n).oop[x.i].g]}: ${R2.IP_ROLES[x.u.ip]?.name} ▸ ${R2.OOP_ROLES[x.u.oop]?.name}`)); }));
}
/** Assistant line in Geçiş: the longest run and what would shorten it. */
export function transitionAdvice(n) {
  const x = transitions(n)[0]; if (!x || x.m < 15) return 'Top kaybında herkes yerine yakın: geçiş mesafeleri kısa, kontraya karşı rahatız.';
  const p = x.u.pid ? sel.player(x.u.pid) : null; const nm = p ? p.name.split(' ').slice(-1)[0] : 'Bir oyuncu';
  return `Top kaybında ${nm} ${Math.round(x.m)} metre koşuyor (${R2.IP_ROLES[x.u.ip]?.name} ▸ ${R2.OOP_ROLES[x.u.oop]?.name}). Kontraya karşı en uzun yol bu; top rakipteyken rolünü yerine yakın bir rolle değiştirmek açığı kapatır.`;
}

// ------------------------------------------------------------------ formation pills
/** Formation buttons (top bizde first): each opens the formation gallery. @param {{n:string, oop:Set<string>, ip:Set<string>}|null} [fit] playing style: its formations get a star. */
export function formationPills(n, fit = null) {
  const star = () => s('svg', { viewBox: '0 0 24 24', width: 14, height: 14, class: 'fit-star', 'aria-hidden': 'true' }, s('path', { d: 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z', fill: 'currentColor' }));
  const pickIp = (v) => { const m = commit({ ...v2(), ipFormation: v === n.formation ? null : v });
    if ((m.ipFormation || m.formation) !== v) toast(`${v} bu dizilişle eşleşmiyor; top bizdeyken ${m.formation} kaldı.`, { tone: 'warn' }); else toast(`Top bizdeyken ${v}`); };
  const pickOop = (v) => { SRC.setFormation(v); toast(`Top rakipteyken ${v}. İlk 11 korunarak yerleştirildi.`); };
  const one = (phase, label, short, f, set) => h('button', { type: 'button', class: 'fsel fsel--b', 'aria-label': `${label} diziliş: ${f}. Değiştir`, onclick: () => openFormationGallery({ phase, n: v2(), fit, onPick: phase === 'ip' ? pickIp : pickOop }) },
    h('small', null, h('span', { class: 'fsel__l' }, label), h('span', { class: 'fsel__s' }, short)),
    fit && set.has(f) ? h('span', { class: 'fsel__fit', 'data-tip': `${f}, ${fit.n.toLocaleLowerCase('tr')} için önerilen dizilişlerden` }, star()) : null,
    h('b', { class: 'fsel__v' }, f), icon('down', { size: 14 }));
  return h('div', { class: 'fsel-row' },
    one('ip', 'Top bizde', 'Bizde', n.ipFormation || n.formation, fit?.ip || new Set()),
    one('oop', 'Top rakipte', 'Rakipte', n.formation, fit?.oop || new Set()));
}

// ------------------------------------------------------------------ role picker
const keyChips = (p, keys) => h('span', { class: 'rk-at' }, keys.slice(0, 5).map((k) => { const v = p?.at?.[k]; const x = Array.isArray(v) ? Math.round((v[0] + v[1]) / 2) : v;
  return h('span', { class: ['rk-at__i', x >= 15 ? 'is-hi' : x <= 10 ? 'is-lo' : ''], title: ATTR[k] }, h('small', null, ATTR3[k] || k), h('b', { class: 'num' }, x == null ? '–' : String(x))); }));
/** Small occupancy diagram of a role ("Ne yapar?"). */
function roleMini(R, side) {
  const svg = s('svg', { class: 'rk-mini', viewBox: '0 0 68 105', 'aria-hidden': 'true' }, s('rect', { x: 0.5, y: 0.5, width: 67, height: 104, rx: 2, class: 'rk-mini__p' }), s('line', { x1: 0, y1: 52.5, x2: 68, y2: 52.5, class: 'rk-mini__l' }));
  if (!R?.occ) return svg;
  const sd = side || -1; const lanes = { W: sd < 0 ? 0 : 4, H: sd < 0 ? 1 : 3, C: 2, oH: sd < 0 ? 3 : 1, oW: sd < 0 ? 4 : 0 };
  const cell = (str, cls) => { const [ln, zn] = str.split(' '); const zs = zn.includes('-') ? zn.split('-').map((z) => +z.slice(1) - 1) : [+zn.slice(1) - 1, +zn.slice(1) - 1];
    for (const l of ln.split('/')) { const li = lanes[l] ?? 2; const y0 = BAND_Y[4 - zs[1] - 1] ?? 0, y1 = BAND_Y[4 - zs[0]] ?? 100;
      svg.appendChild(s('rect', { x: LANE_X[li] * 0.68, y: y0 * 1.05, width: (LANE_X[li + 1] - LANE_X[li]) * 0.68, height: (y1 - y0) * 1.05, class: cls })); } };
  for (const c of R.occ.build || []) cell(c, 'rk-mini__b');
  for (const c of R.occ.final || []) cell(c, 'rk-mini__f');
  for (const c of R.occ.run || []) cell(c, 'rk-mini__r');
  return svg;
}
/** Roles a slot can take in a phase. */
function rolesFor(n, i, phase) {
  const D = defsOf(n);
  return phase === 'oop' ? R2.OOP_ROLE_IDS.filter((id) => R2.oopRoleOk(id, D.oop[i])) : R2.IP_ROLE_IDS.filter((id) => R2.ipRoleOk(id, D.ipOf[i], D.ip));
}
/** Lane warnings a role would cause / synergies it would create, for the row badge. */
function roleBadge(n, i, id, ls0) {
  const t = { ...n, slots: n.slots.map((x, j) => (j === i ? { ...x, ip: id } : x)) };
  const r = R2.laneStatic(t); const was = new Set(ls0.conflicts.map((c) => `${c.id}${c.side}`)); const sy0 = new Set(ls0.synergies.map((c) => `${c.id}${c.side}`));
  const add = r.conflicts.find((c) => !was.has(`${c.id}${c.side}`)); const fixd = ls0.conflicts.find((c) => !r.conflicts.some((x) => x.id === c.id && x.side === c.side));
  const sy = r.synergies.find((c) => !sy0.has(`${c.id}${c.side}`));
  if (add) return h('span', { class: 'rk-b wn' }, `${add.id} · ${R2.LANE_META[add.id].name}`);
  if (sy || fixd) return h('span', { class: 'rk-b sy' }, [sy && `${sy.id} uyum`, fixd && `${fixd.id} çözülür`].filter(Boolean).join(' · '));
  return null;
}
/**
 * Role picker for one slot (header, IP⇄OOP pair, tabs, rows with stars/familiarity/attributes, "Ne yapar?", PI tags,
 * best candidates). @param {{onClose:()=>void, piTags?:(phase:string)=>Node|null}} o
 */
export function rolePicker(n, slot, o) {
  const i = n.slots.findIndex((u) => u.slot === slot); if (i < 0) return null;
  const D = defsOf(n); const u = n.slots[i]; const p = u.pid ? sel.player(u.pid) : null;
  const tab = ipui.tab || (ipui.phase === 'oop' ? 'oop' : 'ip');
  const ls0 = R2.laneStatic(n);
  const sd = tab === 'oop' ? D.oop[i] : D.ipOf[i]; const cur = tab === 'oop' ? u.oop : u.ip;
  const ids = rolesFor(n, i, tab).map((id) => ({ id, R: roleOf(tab, id), r: p ? rate(p, sd.g, id, tab) : 0 })).sort((a, b) => (b.id === cur) - (a.id === cur) || b.r - a.r);
  const slotR = p ? R2.slotRating(plain(p), D.oop[i], D.ipOf[i], u) : 0;
  const nIp = rolesFor(n, i, 'ip').length, nOop = rolesFor(n, i, 'oop').length;
  const setTab = (v) => { ipui.tab = v; ipui.open = null; rf(); };
  const pick = (id) => {
    if (id === cur) { ipui.open = ipui.open === id ? null : id; rf(); return; }
    commit({ ...n, slots: n.slots.map((x, j) => (j === i ? { ...x, [tab]: id } : x)) });
    ipui.open = id; toast(`${p ? p.name : GROUP_NAME[sd.g]}: ${PHASE_NAME[tab].toLocaleLowerCase('tr')} ${roleOf(tab, id).name}`);
  };
  const preview = (id) => {
    if (tab !== 'ip') return;
    const board = document.querySelector('.ipp'); if (!board) return;
    const t = id ? { ...n, slots: n.slots.map((x, j) => (j === i ? { ...x, ip: id } : x)) } : n;
    board.querySelector('.ipp-lanes')?.replaceWith(laneLayer(t, R2.laneStatic(t)));
    board.classList.toggle('is-preview', !!id);
  };
  /** one phase of the slot as a card: what the player does with / without the ball, its gain and cost, his fit */
  const phaseCard = (ph, id, on, onClick) => { const R = roleOf(ph, id); const sdp = ph === 'oop' ? D.oop[i] : D.ipOf[i]; const r = p && R ? rate(p, sdp.g, id, ph) : null;
    return h('button', { type: 'button', class: ['pair__c', on && 'is-on'], onclick: onClick, 'aria-pressed': String(on) },
      h('small', null, ph === 'oop' ? 'Top rakipteyken' : 'Top bizdeyken'), h('b', null, R?.name || '–'),
      R?.desc ? h('span', { class: 'pair__d' }, R.desc) : null,
      R?.pros ? h('span', { class: 'pair__p pos' }, `+ ${R.pros}`) : null, R?.cons ? h('span', { class: 'pair__p neg' }, `− ${R.cons}`) : null,
      r != null ? h('span', { class: 'pair__f' }, h('small', null, 'Oyuncunun uyumu'), starsRow(R2.ratingStars(r))) : null); };
  const best = SRC.squad().filter((q) => !q.inj && !q.ban).map((q) => ({ q, r: R2.slotRating(plain(q), D.oop[i], D.ipOf[i], u) })).sort((a, b) => b.r - a.r).slice(0, 5);
  return h('section', { class: 'rk', 'aria-label': `${p ? p.name : 'Boş mevki'} için rol seçimi` },
    h('header', { class: 'rk-h' }, p ? face(p, p.club, 48) : h('span', { class: 'rk-h__e' }, icon('user', { size: 22 })),
      h('div', { class: 'rk-h__t' }, h('h3', null, p ? h('a', { href: `#/oyuncu/${p.id}` }, p.name) : 'Boş mevki'),
        h('small', null, `${SIDE_WORD(D.oop[i].l)} ${GROUP_NAME[D.oop[i].g].toLocaleLowerCase('tr')}`.trim().replace(/^./, (c) => c.toLocaleUpperCase('tr')), D.ipOf[i].slot !== D.oop[i].slot || D.ipOf[i].g !== D.oop[i].g ? ` → (top bizde) ${`${SIDE_WORD(D.ipOf[i].l)} ${GROUP_NAME[D.ipOf[i].g].toLocaleLowerCase('tr')}`.trim()}` : '', ' · slot uyumu'),
        p ? starsRow(R2.ratingStars(slotR)) : null),
      p ? h('dl', { class: 'rk-h__k' }, h('div', null, h('dt', null, 'Güç'), h('dd', { class: 'num' }, String(p.ovr))), h('div', null, h('dt', null, 'Kond.'), h('dd', { class: ['num', p.cond < 75 && 'warn'] }, `%${p.cond}`))) : null,
      p ? btn('Profil', { kind: 'sec', size: 's', icon: 'user', href: `#/oyuncu/${p.id}`, title: 'Oyuncunun profilini aç' }) : null,
      btn(null, { kind: 'ghost', icon: 'x', title: 'Seçimi kapat', onClick: o.onClose })),
    h('div', { class: 'pair' },
      phaseCard('ip', u.ip, tab === 'ip', () => setTab('ip')),
      h('span', { class: 'pair__x', 'aria-hidden': 'true' }, icon('swap', { size: 16 })),
      phaseCard('oop', u.oop, tab === 'oop', () => setTab('oop'))),
    h('div', { class: 'rk-tabs', role: 'tablist' },
      h('button', { role: 'tab', 'aria-selected': String(tab === 'ip'), class: tab === 'ip' ? 'is-on' : '', onclick: () => setTab('ip') }, 'Top bizde', h('small', null, `${nIp} rol`)),
      h('button', { role: 'tab', 'aria-selected': String(tab === 'oop'), class: tab === 'oop' ? 'is-on' : '', onclick: () => setTab('oop') }, 'Top rakipte', h('small', null, `${nOop} rol`))),
    h('ul', { class: 'rk-list', role: 'listbox', 'aria-label': `${PHASE_NAME[tab]} rolleri`, onmouseleave: () => preview(null) }, ids.map(({ id, R, r }) => {
      const fam = p ? roleFam(p, id, tab, cur, u.slot) : 0; const open = ipui.open === id;
      return h('li', { class: ['rk-row', id === cur && 'is-cur', open && 'is-open'], role: 'option', 'aria-selected': String(id === cur), onmouseenter: () => preview(id), onfocusin: () => preview(id) },
        h('button', { type: 'button', class: 'rk-row__m', onclick: () => pick(id), 'aria-expanded': String(open) },
          h('span', { class: 'rk-row__n' }, h('b', null, R.name), h('small', { class: 'ell' }, R.desc)),
          p ? starsRow(R2.ratingStars(r)) : null,
          p ? h('span', { class: ['rk-fam', `f${fam >= 85 ? 4 : fam >= 65 ? 3 : fam >= 40 ? 2 : 1}`] }, h('i', { style: { '--v': `${fam}%` } }), roleFamWord(fam)) : null),
        h('div', { class: 'rk-row__s' }, p ? keyChips(p, Object.entries(R.key || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k)) : null, tab === 'ip' ? roleBadge(n, i, id, ls0) : null),
        open ? h('div', { class: 'rk-what' }, roleMini(tab === 'ip' ? R : null, Math.sign(D.ipOf[i].l)), h('div', null, h('h4', { class: 't-s mu' }, 'Ne yapar?'), h('p', { class: 't-voice' }, R.desc),
          h('p', { class: 'rk-pm' }, h('span', { class: 'pos' }, `+ ${R.pros}`), R.cons ? h('span', { class: 'neg' }, `− ${R.cons}`) : null))) : null);
    })),
    h('footer', { class: 'rk-f' }, o.piTags ? o.piTags(tab) : null,
      h('div', { class: 'rk-best' }, h('small', { class: 'mu' }, 'En uygun'), h('ul', null, best.map(({ q, r }) => h('li', null, h('button', { type: 'button', class: q.id === u.pid ? 'is-cur' : '', onclick: () => { if (q.id !== u.pid) SRC.setSlot(slot, q.id); }, 'aria-label': `${q.name} bu mevkiye`, 'data-tip': q.name },
        face(q, q.club, 32), h('small', { class: 'ell' }, q.name.split(' ').slice(-1)[0]), starsRow(R2.ratingStars(r)))))))));
}

/** PI tags for a phase (conflicting ones struck through). */
export function piTags(n, i, phase, meta) {
  const u = n.slots[i]; const pi = u.pi || {}; const keys = Object.keys(pi).filter((k) => (R2.PI_PHASE[k] || 'ip') === phase);
  if (!keys.length) return h('p', { class: 'rk-pi t-xs mu' }, `${PHASE_NAME[phase]}: özel talimat yok`);
  return h('ul', { class: 'rk-pi' }, keys.map((k) => { const m = meta?.(k, pi[k]); const lock = R2.piLocked(k, pi[k], u.ip, u.oop);
    return h('li', { class: lock ? 'is-x' : '', 'data-tip': lock ? 'Bu rolle çelişiyor; maçta uygulanmaz' : null }, m || k); }));
}

/** Keyboard 1/2/3 on the tactics screen. Installed once. */
let keysOn = false;
export function installPhaseKeys() {
  if (keysOn || typeof document === 'undefined') return; keysOn = true;
  document.addEventListener('keydown', (e) => {
    if (!document.querySelector('.ipp') || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = /** @type {HTMLElement} */ (e.target); if (t && (t.closest('input,select,textarea,[contenteditable]') || t.closest('.k-shw'))) return;
    const v = { 1: 'ip', 2: 'oop', 3: 'tr' }[e.key]; if (v) { e.preventDefault(); setPhase(v); }
  });
}

/** Swap two players' in-possession slots (drag in the Top bizde view). */
export function swapIp(n, a, b) {
  const i = n.slots.findIndex((u) => u.slot === a), j = n.slots.findIndex((u) => u.slot === b); if (i < 0 || j < 0 || i === j) return;
  const before = n.slots[i].ipSlot;
  const t = { ...n, slots: n.slots.map((x, k) => (k === i ? { ...x, ipSlot: n.slots[j].ipSlot } : k === j ? { ...x, ipSlot: n.slots[i].ipSlot } : x)) };
  const m = commit(t);
  if (m.slots[i].ipSlot === before) toast('Bu iki oyuncunun top bizdeki yerleri değişemez: mevkiler birbirinden çok uzak.', { tone: 'warn' });
  else toast('Top bizdeyken yer değiştirdiler');
}
export { LANE_NAME, GROUP_NAME };

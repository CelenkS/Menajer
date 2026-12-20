// Taktik: formation pitch with role cards, bench/reserves, team & player instructions with plain-Turkish
// benefits and costs, set pieces & takers, opposition report. Nothing changes without the manager's click.
import { h, icon, btn, panel, pageHead, face, ovr, posChip, tag, seg, empty, select, toggle, attr, formRow, crest, attrStrip, meter10 } from '../ds/ui.js';
import { famBadge, openFamiliarity, famData } from './familiarity.js';
import { teamMeta, playerMeta, oppMeta, ROUTINES, PRESETS, PHASES, STYLES } from './tactics-meta.js';
import { pitchSvg } from '../ds/charts.js';
import { fmt, DUTY, ATTR, styleOf, clubShort, keysFor } from '../ds/football.js';
import { toast, confirmBox } from '../ds/overlay.js';
import { starsEl, starsOf, starsKey } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { defaultTactics } from '../../match/tactics.js';
import { register, refresh } from '../router.js';
import { statusTags } from './squad.js';
import { laneStatic, PRESETS as R2PRESETS } from '../../match/roles2.js';
import { diagram } from './tac-diagrams.js';
import { delegBar, guard, delegated } from './delegation.js';
import { ipui, v2, defsOf, ipPitch, phaseToggle, setPhase, formationPills, validator, laneStrip, laneHeat, laneAdvice, transitionAdvice, longest, gfoot, rolePicker, piTags, swapIp, installPhaseKeys, applyPreset, presetTacText, applyV2 } from './ipoop.js';

const ui = { slot: null, panel: 'ti', pick: null };

const tac = () => sel.tactics();
const slotDefs = () => sel.formation(tac().formation);
/** Pitch coordinates (%) for a formation slot: attack upward. */
const xy = (d) => ({ left: `${50 + d.l * 40}%`, top: `${d.d === -1 ? 92 : 74 - d.d * 58}%` });
const groupName = { GK: 'Kaleci', CB: 'Stoper', FB: 'Bek', WB: 'Kanat bek', DM: 'Ön libero', CM: 'Merkez orta saha', WM: 'Kenar orta saha', W: 'Kanat', AM: 'Ofansif orta saha', ST: 'Forvet' };
export const lastName = (n) => { const p = n.split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; };

/** Problems with the current XI (empty slot, injured, banned, out of position, tired). */
export function xiProblems() {
  const t = tac(); const defs = slotDefs(); const out = [];
  t.slots.forEach((s, i) => {
    if (!s.pid) { out.push({ slot: s.slot, kind: 'empty', text: `${groupName[defs[i].g]} mevkisi boş` }); return; }
    const p = sel.player(s.pid);
    if (!p) return;
    if (p.inj) out.push({ slot: s.slot, pid: p.id, kind: 'inj', text: `${p.name} sakat (${p.inj.type})` });
    else if (p.ban) out.push({ slot: s.slot, pid: p.id, kind: 'ban', text: `${p.name} cezalı` });
    else if (sel.posFit(p.id, defs[i].g) < 0.6) out.push({ slot: s.slot, pid: p.id, kind: 'pos', soft: true, text: `${p.name} ${groupName[defs[i].g].toLocaleLowerCase('tr')} mevkisinde yabancı` });
    else if (p.cond < 70) out.push({ slot: s.slot, pid: p.id, kind: 'cond', soft: true, text: `${p.name} yorgun (%${p.cond})` });
  });
  return out;
}
/** Top candidates for a slot by role rating (for "who could play here"). */
export function candidates(slotName, n = 3) {
  const t = tac(); const i = t.slots.findIndex((s) => s.slot === slotName); const g = slotDefs()[i].g; const role = t.slots[i].role;
  const xi = new Set(t.slots.map((s) => s.pid));
  return sel.squad().filter((p) => !p.inj && !p.ban && !xi.has(p.id)).map((p) => ({ p, r: sel.roleRating(p.id, g, role) * (0.85 + 0.15 * p.cond / 100) })).sort((a, b) => b.r - a.r).slice(0, n);
}
const stars = (r) => { const v = Math.max(0, Math.min(5, Math.round((r - 6) / 2.4 * 2) / 2)); return h('span', { class: 'tc-stars', role: 'img', 'aria-label': `Uygunluk ${v}/5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: v >= i ? 'on' : v >= i - 0.5 ? 'half' : '' }))); };

/** Hover card on a pitch marker: key attributes (goalkeeping for keepers), role fit, condition. */
function discTip(p, g, roleId) {
  return h('span', { class: 'tc-disc__tip', 'aria-hidden': 'true' },
    h('span', { class: 'tc-disc__tiph' }, h('b', null, p.name), starsEl(p, { size: 's' }), ovr(p, { size: 's' })),
    attrStrip(p, keysFor(p, 5)),
    h('span', { class: 'tc-disc__tipf' }, stars(sel.roleRating(p.id, g, roleId)), h('small', null, `Kondisyon %${p.cond}`)));
}
/** Formation pitch with discs; click to select, drag to swap. @param {{compact?:boolean, onPick?:(slot:string)=>void, selectable?:boolean}} [o] */
export function pitchBoard(o = {}) {
  const t = tac(); const defs = slotDefs(); const probs = xiProblems();
  const board = h('div', { class: ['tc-pitch', o.compact && 'tc-pitch--c', 'on-pitch'] }, pitchSvg({ fit: 'none' }));
  t.slots.forEach((s, i) => {
    const d = defs[i]; const p = s.pid ? sel.player(s.pid) : null; const pr = probs.find((x) => x.slot === s.slot);
    const role = sel.roles()[s.role];
    const el = h('button', { type: 'button', class: ['tc-disc', !p && 'is-empty', pr && (pr.soft ? 'is-warn' : 'is-bad'), ui.slot === s.slot && 'is-sel', s.slot === 'GK' && 'is-gk', d.l < -0.45 && 'is-edge-l', d.l > 0.45 && 'is-edge-r'], style: xy(d), draggable: o.selectable === false ? null : 'true',
      'aria-label': p ? `${groupName[d.g]}: ${p.name}, ${role?.name || ''}` : `${groupName[d.g]}: boş`, 'aria-pressed': String(ui.slot === s.slot), 'data-tip': pr ? pr.text : null,
      onclick: () => { if (o.onPick) return o.onPick(s.slot); ui.slot = ui.slot === s.slot ? null : s.slot; ui.panel = ui.slot ? 'pl' : 'ti'; refresh(); },
      ondragstart: (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ pid: s.pid, from: s.slot })); },
      ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); dropOn(s.slot, e); } },
    p ? h('span', { class: 'tc-disc__f' }, face(p, p.club, 44, { cls: 'tc-disc__img' }), p.squadNo ? h('i', { class: 'tc-disc__no num' }, p.squadNo) : null, ovr(p, { size: 's' }))
      : h('b', null, icon('plus', { size: 16 })),
    h('span', { class: 'tc-disc__n' }, p ? lastName(p.name) : 'Boş'), h('em', null, role?.name || ''),
    p ? discTip(p, d.g, s.role) : null);
    board.appendChild(el);
  });
  return board;
}
function dropOn(slot, e) {
  try { const d = JSON.parse(e.dataTransfer.getData('text/plain')); if (d.pid) act.setSlot(slot, d.pid); } catch { /* ignore */ }
}

function benchList() {
  const t = tac(); const xi = new Set(t.slots.map((s) => s.pid));
  const bench = t.bench.map((id) => sel.player(id)).filter(Boolean);
  const rest = sel.squad().filter((p) => !xi.has(p.id) && !t.bench.includes(p.id));
  const row = (p) => h('li', null, h('button', { type: 'button', class: ['tc-bp', (p.inj || p.ban) && 'is-dim'], draggable: 'true',
    ondragstart: (e) => e.dataTransfer.setData('text/plain', JSON.stringify({ pid: p.id })),
    onclick: () => { if (ui.slot) { act.setSlot(ui.slot, p.id); toast(`${p.name} ilk 11'de`); } else toast('Önce sahada bir mevkiye tıkla, sonra oyuncuyu seç.', { tone: 'mu' }); },
    'aria-label': `${p.name}${ui.slot ? ', seçili mevkiye koy' : ''}` }, face(p, p.club, 34), h('span', { class: 'ell' }, h('b', null, p.name), h('small', null, posChip(p.pos[0], { dim: true }), p.inj ? 'Sakat' : p.ban ? 'Cezalı' : `Kondisyon %${p.cond}`)), attrStrip(p, keysFor(p, 3), { cls: 'tc-bp__a' }), ovr(p)));
  return h('div', { class: 'tc-bench' },
    h('h3', { class: 't-s' }, `Yedekler (${bench.length})`), h('ul', null, bench.map(row)),
    rest.length ? h('details', { class: 'tc-rest' }, h('summary', null, `Kadro dışı (${rest.length})`), h('ul', null, rest.map(row))) : null);
}

/** One team-instruction row as a segmented control with +/− consequences. */
function playerPanel(slotName) {
  const t = tac(); const i = t.slots.findIndex((s) => s.slot === slotName); if (i < 0) return null;
  const s = t.slots[i]; const d = slotDefs()[i]; const p = s.pid ? sel.player(s.pid) : null;
  const roles = Object.values(sel.roles()).filter((r) => r.g.includes(d.g));
  const role = sel.roles()[s.role];
  const cands = candidates(slotName, 4);
  return h('div', { class: 'tc-pp' },
    h('div', { class: 'tc-pp__h' }, p ? face(p, p.club, 52) : h('span', { class: 'tc-pp__empty' }, icon('user', { size: 22 })),
      h('div', { class: 'grow' }, h('small', { class: 'mu' }, groupName[d.g]), h('h3', { class: 't-d3' }, p ? h('a', { href: `#/oyuncu/${p.id}` }, p.name) : 'Boş mevki'), p ? h('span', { class: 'row tc-pp__r' }, ovr(p), starsEl(p), h('span', { class: 'tc-pp__fit', 'data-tip': 'Bu roldeki uyumu' }, stars(sel.roleRating(p.id, d.g, s.role)), h('small', { class: 'mu' }, `Rol uyumu ${fmt.dec(sel.roleRating(p.id, d.g, s.role), 1)}/20`)), statusTags(p)) : null),
      btn(null, { kind: 'ghost', icon: 'x', title: 'Seçimi kapat', onClick: () => { ui.slot = null; ui.panel = 'ti'; refresh(); } })),
    p ? h('div', { class: 'tc-pp__a' }, h('span', { class: 'tc-pp__k' }, h('small', null, `${role.name} için kritik`), attrStrip(p, roleKeys(d.g, s.role, 6))), h('span', { class: 'tc-pp__c' }, h('small', null, 'Kondisyon'), h('b', { class: ['num', p.cond < 75 && 'warn'] }, `%${p.cond}`))) : null,
    h('div', { class: 'tc-pp__g' },
      h('label', { class: 'k-field' }, h('span', null, 'Rol'), select(roles.map((r) => ({ v: r.id, l: r.name })), s.role, (v) => { const R = sel.roles()[v]; act.setRole(slotName, v, R.duties.includes(s.duty) ? s.duty : R.duties[0]); }, { label: 'Rol' })),
      h('div', { class: 'k-field' }, h('span', null, 'Görev'), seg(role.duties.map((x) => ({ v: x, l: DUTY[x] })), s.duty, (v) => act.setDuty(slotName, v), { label: 'Görev' }))),
    h('p', { class: 'tc-role-d' }, roleText(role, s.duty)),
    h('h4', { class: 't-s mu' }, p ? 'En iyi alternatifler' : 'Bu role uygun oyuncular'),
    cands.length ? h('ul', { class: 'tc-cands' }, cands.map(({ p: c, r }) => h('li', null, h('button', { type: 'button', onclick: () => act.setSlot(slotName, c.id) }, face(c, c.club, 32), h('span', { class: 'grow tc-cands__t' }, h('b', null, c.name), h('small', { class: 'mu' }, posChip(c.pos[0], { dim: true }), `Kondisyon %${c.cond}`)), h('span', { class: 'tc-cands__fit', 'data-tip': 'Rol uyumu' }, stars(r)), starsEl(c, { size: 's' }), ovr(c, { size: 's' }), h('span', { class: 'k-link' }, 'Oynat'))))) : h('p', { class: 'mu t-s' }, 'Uygun yedek yok.'),
    p ? h('div', null, h('h4', { class: 't-s mu' }, 'Oyuncu talimatları'), piRows(slotName, d.g, s.role, true)) : null);
}
/** Plain-Turkish description of what a role + duty does on the pitch. */
function roleText(r, duty) {
  const bits = [];
  if (r.keeper) bits.push('Kalesinden çıkıp savunma arkasını süpürür');
  if (r.playmaker) bits.push('Oyunu yönlendiren ana pasör');
  if (r.run > 0.5) bits.push('Savunma arkasına koşular yapar');
  if (r.hold > 0.5) bits.push('Sırtı dönük top saklar, takımı öne taşır');
  if (r.drop > 0) bits.push('Orta sahaya gelip oyuna bağlanır');
  if (r.inside > 0) bits.push('Kanattan içeri kat eder');
  if ((r.cross || 1) > 1.2) bits.push('Sık orta yapar');
  if ((r.press || 1) > 1.2) bits.push('Önde sürekli baskı yapar');
  if ((r.dribble || 1) > 1.2) bits.push('Topla adam eksiltmeye çalışır');
  if (r.rest >= 1) bits.push('Top kaybına karşı geride kalır');
  if (r.overlap > 0) bits.push('Bindirme yapar');
  const dt = { de: 'Savunma görevinde daha geride kalır.', su: 'Destek görevinde hücuma da savunmaya da katılır.', at: 'Hücum görevinde ceza sahasına daha çok girer, geri dönüşü azalır.', st: 'Durdurucu: çizgiden çıkıp rakibi karşılar.', co: 'Koruyucu: geride kalıp boşluğu kapatır.' }[duty] || '';
  return `${bits.length ? bits.join(', ') + '. ' : ''}${dt}`;
}

// ------------------------------------------------------------------ metadata-driven rows
/** One instruction row: label + hint, segmented control (or toggle), then what the chosen value gains and costs. @param {import('./tactics-meta.js').MetaItem} m */
function metaRow(m, cur, onSet) {
  const v = m.values.find((x) => x.v === cur) ?? m.values.find((x) => !x.plus) ?? m.values[0];
  const ctl = m.kind === 'toggle' ? toggle(m.label, !!cur, (nv) => onSet(nv)) : seg(m.values.map((x) => ({ v: x.v, l: x.l })), cur ?? v.v, onSet, { label: m.label, size: 'wide' });
  const isDef = !(v && (v.plus || v.minus));
  const defTag = isDef ? h('span', { class: 'tc-def', 'data-tip': 'Varsayılan ayar' }, 'Varsayılan') : null;
  return h('div', { class: ['tc-ti', m.kind === 'toggle' && 'tc-ti--t', isDef && 'is-def'], 'data-id': m.id },
    m.kind === 'toggle' ? h('div', { class: 'tc-ti__h' }, ctl, defTag, m.hint ? h('small', null, m.hint) : null) : h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, m.label), defTag, m.hint ? h('small', null, m.hint) : null),
    m.kind === 'toggle' ? null : ctl,
    isDef ? null : h('div', { class: 'tc-fx' }, v.plus ? h('p', { class: 'tc-fx__p' }, h('i', null, '+'), v.plus) : null, v.minus ? h('p', { class: 'tc-fx__m' }, h('i', null, '−'), v.minus) : null),
    diagram(m.id, cur ?? v.v));
}
const teamRow = (m) => metaRow(m, tac()[m.id], (nv) => act.setTactics({ [m.id]: nv }));
/** Player instructions valid for the slot's role. */
function piRows(slotName, g, roleId, compact = false) {
  const s = tac().slots.find((x) => x.slot === slotName);
  const list = playerMeta(g, roleId);
  if (!list.length) return h('p', { class: 'mu t-s' }, 'Bu rol için ek talimat yok.');
  const cur = (m) => s?.pi?.[m.id] ?? (m.values.find((x) => x.v === 0 || x.v === false || x.v === 'mixed') || m.values.find((x) => !x.plus && !x.minus) || m.values[0]).v;
  const set = (m) => (nv) => act.setPI(slotName, m.id, nv === '' ? 0 : nv);
  const many = (m) => select(m.values.map((x) => ({ v: String(x.v), l: x.l })), String(cur(m)), (v) => set(m)(m.values.find((x) => String(x.v) === v)?.v ?? v), { label: m.label });
  return h('div', { class: ['tc-pi', compact && 'tc-pi--c'] }, list.map((m) => compact || m.values.length > 5
    ? h('div', { class: 'tc-pi__r' }, h('small', null, m.label), m.values.length > 5 ? many(m) : seg(m.values.map((x) => ({ v: x.v, l: x.l })), cur(m), set(m), { label: m.label, size: 's' }))
    : metaRow({ ...m, group: 'poss', kind: 'seg' }, cur(m), set(m))));
}
/** Role suitability as stars (0–5 from the 0–20 role rating), turquoise so it never reads as ability. */
function fitStars(r, o = {}) {
  const v = Math.max(0, Math.min(5, Math.round((r - 6) / 2.4 * 2) / 2));
  return h('span', { class: ['k-stars', 'k-stars--fit', o.size && `k-stars--${o.size}`], role: 'img', 'aria-label': `Rol uyumu ${String(v).replace('.', ',')} yıldız`, 'data-tip': `Rol uyumu ${fmt.dec(r, 1)}/20` },
    [0, 1, 2, 3, 4].map((i) => h('i', { style: { '--a': `${Math.max(0, Math.min(1, v - i)) * 100}%`, '--p': `${Math.max(0, Math.min(1, v - i)) * 100}%`, '--u': '0%' } })));
}
/** Attributes that matter for a role (engine table when exported, else from the slot group and the role's traits). */
function roleKeys(g, roleId, n = 6) {
  const eng = sel.roleKeys?.(g, roleId); if (Array.isArray(eng) && eng.length) return eng.slice(0, n);
  const R = sel.roles()[roleId] || {};
  const base = { GK: ['ref', 'han', 'one', 'cmd', 'aer', 'kic'], CB: ['tck', 'mar', 'hea', 'pos', 'str', 'jum'], FB: ['tck', 'pac', 'sta', 'cro', 'mar', 'pos'], WB: ['pac', 'sta', 'cro', 'dri', 'tck', 'wor'],
    DM: ['tck', 'pos', 'pas', 'ant', 'wor', 'dec'], CM: ['pas', 'dec', 'fir', 'sta', 'vis', 'tec'], WM: ['cro', 'pac', 'sta', 'pas', 'dri', 'wor'], W: ['dri', 'pac', 'acc', 'cro', 'tec', 'fla'], AM: ['pas', 'vis', 'tec', 'fir', 'dec', 'fla'], ST: ['fin', 'cmp', 'otb', 'fir', 'pac', 'hea'] }[g] || ['pas', 'dec', 'fir', 'tec', 'sta', 'wor'];
  const add = [];
  if (R.playmaker) add.push('vis', 'pas', 'dec'); if (R.run > 0.5) add.push('otb', 'acc'); if (R.hold > 0.5) add.push('str', 'hea'); if (R.drop > 0) add.push('fir', 'pas');
  if (R.inside > 0) add.push('dri', 'fin'); if ((R.cross || 1) > 1.2) add.push('cro'); if ((R.press || 1) > 1.2) add.push('wor', 'sta'); if ((R.dribble || 1) > 1.2) add.push('dri', 'fla');
  if (R.keeper) add.push('one', 'acc'); if ((R.risk || 1) > 1.2) add.push('pas', 'vis');
  return [...new Set([...add, ...base])].slice(0, n);
}

// ------------------------------------------------------------------ shape model (in vs out of possession)
/** Pitch positions (0–100, attack upward) for each XI slot, in possession and out of it, from the current instructions. */
function shapeOf() {
  // v2: the in-possession dots start from the IP shape (separate formation/slots), the out-of-possession ones from the OOP shape
  const t = tac(); const n = v2(); const D = defsOf(n);
  const out = { inP: [], outP: [] };
  D.oop.forEach((d, i) => {
    const s = n.slots[i]; const di = D.ipOf[i];
    if (d.d === -1) { const gk = { x: 50, y: 93, g: d.g, pid: s.pid }; out.inP.push({ ...gk, y: t.playOut ? 90 : 93 }); out.outP.push(gk); return; }
    let dI = di.d + 0.08 * (t.mentality - 3);
    const lI = di.l * (1 + 0.12 * (t.width - 2));
    if (t.focus === 'left' && di.l < 0) dI += 0.05; if (t.focus === 'right' && di.l > 0) dI += 0.05;
    const dO = 0.1 * (t.line - 2) + d.d * (0.58 + 0.12 * (t.engage - 2)) - (['W', 'WM', 'AM'].includes(d.g) ? 0.08 : 0);
    const lO = d.l * (0.84 + 0.09 * (t.dwidth - 2));
    const y = (dd) => Math.max(8, Math.min(88, 80 - dd * 64)); const x = (ll) => Math.max(6, Math.min(94, 50 + ll * 42));
    out.inP.push({ x: x(lI), y: y(dI), g: di.g, pid: s.pid }); out.outP.push({ x: x(lO), y: y(dO), g: d.g, pid: s.pid });
  });
  return out;
}
/** Shape string like "2-3-5" from outfield positions: lines are gaps of more than ~9% in height. */
function shapeName(pts) {
  const ys = pts.filter((p) => p.g !== 'GK').map((p) => p.y).sort((a, b) => b - a);
  const lines = []; let cur = []; for (const y of ys) { if (cur.length && cur[cur.length - 1] - y > 9) { lines.push(cur.length); cur = []; } cur.push(y); } if (cur.length) lines.push(cur.length);
  return lines.join('-');
}
/** Small pitch with the XI dots for one phase. */
function shapePitch(pts, label, o = {}) {
  const ys = pts.filter((p) => p.g !== 'GK').map((p) => p.y);
  const top = Math.min(...ys), bot = Math.max(...ys);
  const el = h('figure', { class: ['tc-shape', o.cls] },
    h('div', { class: 'tc-shape__p on-pitch' }, pitchSvg({ fit: 'none' }),
      h('i', { class: 'tc-shape__blk', style: { top: `${top - 4}%`, height: `${bot - top + 8}%` }, 'aria-hidden': 'true' }),
      pts.map((p) => { const pl = p.pid ? sel.player(p.pid) : null; return h('span', { class: ['tc-shape__d', p.g === 'GK' && 'is-gk'], style: { left: `${p.x}%`, top: `${p.y}%` }, 'data-tip': pl ? pl.name : null }, pl?.squadNo ?? ''); })),
    h('figcaption', null, h('b', null, label), h('span', null, shapeName(pts)), h('small', null, `Blok boyu %${Math.round(bot - top)}`)));
  return el;
}
/** Plain-Turkish one-liners about the current setup (live). */
function shapeSummary() {
  const t = tac(); const sh = shapeOf();
  const lines = [];
  lines.push(`Top bizdeyken ${shapeName(sh.inP)} şekline geçer; ${t.direct === 1 ? 'kısa paslarla' : t.direct === 3 ? 'direkt toplarla' : 'karışık paslarla'}, ${t.tempo === 3 ? 'hızlı' : t.tempo === 1 ? 'sakin' : 'normal'} tempoda oynar.`);
  lines.push(`Top rakipteyken ${shapeName(sh.outP)} bloğu kurar; baskı ${['', 'kendi yarı sahada', 'orta sahada', 'rakip yarı sahada'][t.engage]} başlar, savunma çizgisi ${['', 'derin', 'normal', 'yüksek'][t.line]}.`);
  lines.push(`Geçişte ${t.counter ? 'top kazanınca hızla ileri gider' : 'top kazanınca yerleşir'}, ${t.cpress ? 'kaybedince hemen bastırır' : 'kaybedince geri çekilir'}.`);
  return h('ul', { class: 'tc-sum' }, lines.map((x) => h('li', null, x)));
}
function shapeSheet() {
  const sh = shapeOf();
  return panel('Takım şekli', { sub: 'Ayarları değiştirdikçe güncellenir', cls: 'tc-shapes-pn' }, h('div', { class: 'tc-shapes' }, shapePitch(sh.inP, 'Top bizde'), shapePitch(sh.outP, 'Top rakipte', { cls: 'is-out' })), shapeSummary());
}

// ------------------------------------------------------------------ analysis
const avgAt = (ps, keys) => { const v = ps.flatMap((p) => keys.map((k) => (Array.isArray(p.at[k]) ? (p.at[k][0] + p.at[k][1]) / 2 : p.at[k]))).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
function xiPlayers() { const t = tac(); const defs = slotDefs(); return t.slots.map((s, i) => ({ p: s.pid ? sel.player(s.pid) : null, g: defs[i].g })).filter((x) => x.p); }
/** Strengths and weaknesses of the setup against the XI's attributes. */
function analysisNotes() {
  const t = tac(); const xi = xiPlayers(); const ps = xi.map((x) => x.p);
  const of = (gs) => xi.filter((x) => gs.includes(x.g)).map((x) => x.p);
  const cb = of(['CB']), att = of(['ST', 'W', 'AM']), mids = of(['DM', 'CM', 'AM']);
  const run = avgAt(ps, ['sta', 'wor']), cbPace = avgAt(cb, ['pac', 'acc']), pass = avgAt(mids.concat(cb), ['pas', 'fir', 'tec']), air = avgAt(of(['ST']), ['hea', 'jum']), attPace = avgAt(att, ['pac', 'acc']), dec = avgAt(ps, ['dec', 'cmp']);
  const good = [], bad = [];
  if (t.press === 3 || t.cpress) (run != null && run >= 13.5 ? good : run != null && run < 12 ? bad : []).push(run >= 13.5 ? ['Pres için uygun kadro', `Takımın dayanıklılık ve çalışkanlık ortalaması ${fmt.dec(run, 1)}; yoğun baskıyı 90 dakika taşır.`] : ['Pres kondisyonu zorlar', `Dayanıklılık ve çalışkanlık ortalaması ${fmt.dec(run, 1)}. Yüksek baskı ikinci yarıda düşüş getirir.`, { press: 2 }]);
  if (t.line === 3 && cbPace != null) (cbPace >= 14 ? good : cbPace < 12 ? bad : []).push(cbPace >= 14 ? ['Hızlı stoperler yüksek çizgiyi kurtarır', `Stoperlerin hız ortalaması ${fmt.dec(cbPace, 1)}.`] : ['Yüksek çizgi, yavaş stoperler', `Stoperlerin hız ortalaması ${fmt.dec(cbPace, 1)}. Arkaya atılan toplar tehlikeli.`, { line: 2 }]);
  if (t.direct === 1 && pass != null) (pass >= 13.5 ? good : pass < 11.5 ? bad : []).push(pass >= 13.5 ? ['Kısa pas için teknik yeterli', `Pas, ilk dokunuş ve teknik ortalaması ${fmt.dec(pass, 1)}.`] : ['Kısa pas oyununa teknik yetmiyor', `Pas, ilk dokunuş ve teknik ortalaması ${fmt.dec(pass, 1)}. Baskı altında top kaybı riski.`, { direct: 2 }]);
  if (t.cross === 2 && air != null) (air >= 14 ? good : air < 11.5 ? bad : []).push(air >= 14 ? ['Ortalar için güçlü forvet', `Forvetlerin kafa ve sıçrama ortalaması ${fmt.dec(air, 1)}.`] : ['Ortaları karşılayacak forvet yok', `Forvetlerin kafa ve sıçrama ortalaması ${fmt.dec(air, 1)}. Yerden orta ya da az orta daha verimli.`, { crossType: 'low' }]);
  if (t.counter && attPace != null) (attPace >= 14 ? good : attPace < 12 ? bad : []).push(attPace >= 14 ? ['Kontra için hızlı hücum hattı', `Hücum oyuncularının hız ortalaması ${fmt.dec(attPace, 1)}.`] : ['Kontraya hız yetmiyor', `Hücum oyuncularının hız ortalaması ${fmt.dec(attPace, 1)}.`, { counter: false }]);
  if (t.mentality >= 4 && dec != null && dec < 12) bad.push(['Hücum mentalitesi riskli', `Karar ve soğukkanlılık ortalaması ${fmt.dec(dec, 1)}; top kayıpları kontra getirebilir.`, { mentality: 3 }]);
  const famV = famData().overall ?? 100;
  if (famV < 60) bad.push(['Taktik henüz oturmadı', `Uyum %${famV}. Antrenmanda taktik çalışması ve aynı dizilişte kalmak uyumu artırır.`]);
  if (!good.length && run != null && run >= 13) good.push(['Kondisyonlu kadro', 'Yoğun maç takvimini kaldırabilir.']);
  return { good, bad };
}
function analysis() {
  const t = tac(); const xi = xiPlayers(); const ps = xi.map((x) => x.p); const { good, bad } = analysisNotes(); const fam = famData().overall ?? 0;
  const bars = [['Pas ve teknik', ['pas', 'fir', 'tec']], ['Hız', ['pac', 'acc']], ['Dayanıklılık', ['sta', 'wor']], ['Hava topu', ['hea', 'jum']], ['Savunma', ['tck', 'mar', 'pos']], ['Bitiricilik', ['fin', 'cmp']], ['Karar', ['dec', 'ant']]].map(([l, k]) => [l, avgAt(ps, k)]);
  const note = (x, tone) => h('li', { class: `is-${tone}` }, h('b', null, x[0]), h('p', null, x[1]), x[2] ? btn('Düzelt', { kind: 'ghost', size: 's', onClick: () => { act.setTactics(x[2]); toast('Talimat güncellendi'); } }) : null);
  return h('div', null, tacticsHead('Analiz: bu ayarlar bu kadroya uyuyor mu?'),
    h('div', { class: 'tc-an' },
      h('div', { class: 'tc-an__l' },
        panel('Taktik uyumu', { cls: 'k-pn--club' }, h('div', { class: 'tc-fam' }, h('b', { class: 'num' }, `%${fam}`), meter10(fam, { label: 'Taktik uyumu' }),
          h('p', { class: 't-s mu' }, fam >= 85 ? 'Oyuncular sistemi ezbere biliyor.' : fam >= 60 ? 'Sistem oturuyor; birkaç hafta daha çalışılmalı.' : 'Oyuncular hâlâ yeni sisteme alışıyor; maçta kararsız kalabilirler.'), btn('Alan alan ayrıntılar', { kind: 'ghost', size: 's', icon: 'right', onClick: openFamiliarity }))),
        panel('İlk 11 profili', { sub: 'Özellik ortalamaları (1–20)' }, h('ul', { class: 'tc-prof' }, bars.map(([l, v]) => h('li', null, h('span', null, l), h('i', { style: { '--w': `${v == null ? 0 : (v / 20) * 100}%` } }), h('b', { class: 'num' }, v == null ? '?' : fmt.dec(v, 1)))))),
        (() => { const n = v2(); const ls = laneStatic(n); return panel('Koridorlar', { sub: 'Top bizdeyken oyuncuların kullandığı alanlar', cls: 'tc-lanes-pn' }, laneHeat(ls), h('div', { class: 'tc-lanes__v' }, validator(n, ls))); })(),
        h('div', { class: 'k-grid2' },
          panel('Güçlü yönler', {}, good.length ? h('ul', { class: 'op-notes' }, good.map((x) => note(x, 'acc'))) : h('p', { class: 'mu t-s' }, 'Belirgin bir üstünlük görünmüyor.')),
          panel('Zayıf yönler', {}, bad.length ? h('ul', { class: 'op-notes' }, bad.map((x) => note(x, 'neg'))) : h('p', { class: 'mu t-s' }, 'Ayarlarla kadro arasında belirgin bir çelişki yok.')))),
      h('div', { class: 'tc-an__r' }, shapeSheet(), assistantNote() || panel('Yardımcının notu', {}, h('p', { class: 't-voice' }, 'Şu an değiştirmeni gerektiren bir şey görmüyorum. Rakip raporu gelince yeniden bakarız.'))))); 
}

// ------------------------------------------------------------------ screens
function assistantNote() {
  const f = sel.nextFixture(); if (!f) return null;
  const me = sel.me().club.id; const opp = sel.club(f.home === me ? f.away : f.home); const mgr = sel.person(opp.managerId);
  const t = tac(); const style = styleOf(mgr);
  let tip = null;
  if (/pres/i.test(style) && t.direct === 1) tip = { text: `${clubShort(opp)} önde yüksek pres yapıyor. Pas yapısını Karışık yaparsan kendi yarı sahanda top kaybı riski azalır.`, patch: { direct: 2 } };
  else if (/kontra|savunma/i.test(style) && t.line === 3) tip = { text: `${clubShort(opp)} kontra atakla oynuyor. Savunma çizgisini Normal'e çekmek arkaya atılan toplara karşı güvenli olur.`, patch: { line: 2 } };
  else if (xiProblems().some((x) => !x.soft)) tip = { text: 'İlk 11\'de forma giyemeyecek oyuncu var. Maçtan önce değiştirmen gerekiyor.', patch: null };
  else if (t.press === 3 && sel.squad().filter((p) => p.cond < 80).length > 3) tip = { text: 'Birkaç oyuncu yorgun. Yüksek pres bu kadroyla ikinci yarıda düşüş getirebilir.', patch: { press: 2 } };
  else { const b = analysisNotes().bad.find((x) => x[2]); if (b) tip = { text: `${b[0]}. ${b[1]}`, patch: b[2] }; }
  if (!tip) return null;
  const asst = sel.staff().find((x) => x.role === 'assistant');
  return panel('Yardımcının notu', { cls: 'tc-asst-pn' }, h('div', { class: 'tc-asst' }, face(asst?.id || 3, sel.me().club, 40), h('div', null, h('p', { class: 't-voice' }, tip.text), tip.patch ? btn('Öneriyi uygula', { kind: 'sec', size: 's', onClick: () => { act.setTactics(tip.patch); toast('Öneri uygulandı'); } }) : null)));
}
function tacticsHead(sub) {
  const t = tac(); const xi = t.slots.map((s) => s.pid && sel.player(s.pid)).filter(Boolean);
  const str = xi.length ? Math.round(xi.reduce((a, p) => a + p.ovr, 0) / xi.length) : 0;
  const tired = xi.filter((p) => p.cond < 80).length;
  const f = sel.nextFixture(); const me = sel.me().club.id;
  return pageHead({ title: 'Taktik', sub: sub || (f ? `${sel.club(f.home === me ? f.away : f.home).name} maçı için` : 'Sezon planı'), actions: famBadge(), kpis: [{ l: 'İlk 11 gücü', v: String(str) }, { l: 'Yorgun', v: String(tired), sub: 'oyuncu', tone: tired > 2 ? 'warn' : '' }] });
}
/** Best player for every slot (the engine's own XI picker), with a one-click swap. */
function bestPerSlot() {
  const t = tac(); const defs = slotDefs(); const sug = new Map((sel.suggestXI() || []).map((c) => [c.slot, c.pid]));
  return h('ul', { class: 'tc-best' }, t.slots.map((s, i) => {
    const cur = s.pid ? sel.player(s.pid) : null; const bid = sug.get(s.slot) ?? s.pid; const best = bid ? sel.player(bid) : null; const same = !sug.has(s.slot);
    const role = sel.roles()[s.role];
    return h('li', { class: same ? 'is-ok' : '' },
      h('span', { class: 'tc-best__s' }, h('b', null, role?.name || groupName[defs[i].g]), h('small', null, groupName[defs[i].g])),
      cur ? h('button', { type: 'button', class: 'tc-best__p', onclick: () => { ui.slot = s.slot; ui.panel = 'pl'; refresh(); } }, face(cur, cur.club, 28), h('span', { class: 'ell' }, cur.name), ovr(cur, { size: 's' })) : h('span', { class: 'mu' }, 'Boş'),
      same ? h('span', { class: 'tc-best__ok', 'data-tip': 'Bu mevkinin en iyisi oynuyor' }, icon('check', { size: 16 }))
        : h('button', { type: 'button', class: 'tc-best__p is-sug', onclick: () => act.setSlot(s.slot, bid), 'data-tip': 'Bu oyuncuyu bu mevkiye koy' }, icon('right', { size: 14 }), face(best, best.club, 28), h('span', { class: 'ell' }, best.name), fitStars(sel.roleRating(best.id, defs[i].g, s.role), { size: 's' }), ovr(best, { size: 's' })));
  }));
}
function tacticsMain() {
  installPhaseKeys();
  const t = tac(); const n = v2(); const ls = laneStatic(n);
  const probs = xiProblems();
  const view = ui.slot ? 'pl' : ui.panel === 'best' ? 'best' : 'pl';
  const pick = (slot) => { ui.slot = ui.slot === slot ? null : slot; ui.panel = ui.slot ? 'pl' : 'ti'; ipui.tab = null; ipui.open = null; refresh(); };
  const drop = (slot, d) => {
    if (d.from && ipui.phase === 'ip' && d.from !== slot) return swapIp(n, d.from, slot);
    if (d.pid) act.setSlot(slot, d.pid);
  };
  const move = (from, to) => { const r = act.moveSlot(from, to); if (!r?.ok) { toast(r?.msg || 'Taşınamadı', { tone: 'warn' }); return; } ui.slot = null; ui.panel = 'ti'; toast(`${r.msg}. Oyuncu yeni mevkisinin varsayılan rolünü aldı.`); refresh(); };
  const piMeta = (slotIdx) => (k, v) => { const defs = slotDefs(); const m = playerMeta(defs[slotIdx].g, t.slots[slotIdx].role).find((x) => x.id === k); const val = m?.values.find((x) => String(x.v) === String(v)); return m ? `${m.label}: ${val?.l ?? v}` : null; };
  const si = ui.slot ? n.slots.findIndex((u) => u.slot === ui.slot) : -1;
  const right = view === 'pl' && si >= 0
    ? rolePicker(n, ui.slot, { onClose: () => { ui.slot = null; ui.panel = 'ti'; refresh(); }, piTags: (ph) => piTags(n, si, ph, piMeta(si)) })
    : h('section', { class: 'tc-right k-pn k-pn--club' },
      h('div', { class: 'tc-tabs', role: 'tablist' },
        h('button', { role: 'tab', 'aria-selected': String(view === 'pl'), class: view === 'pl' ? 'is-on' : '', onclick: () => { ui.panel = 'pl'; refresh(); } }, 'Oyuncu ve rol'),
        h('button', { role: 'tab', 'aria-selected': String(view === 'best'), class: view === 'best' ? 'is-on' : '', onclick: () => { ui.slot = null; ui.panel = 'best'; refresh(); } }, 'Her mevkinin en iyisi')),
      h('div', { class: 'tc-right__b' }, view === 'pl' ? h('p', { class: 'mu tc-pick' }, 'Sahada bir oyuncuya tıkla. Top bizdeyken ve top rakipteyken ayrı rol seçersin; her rolün uyumunu, alışkanlığını ve koridorlara etkisini burada görürsün.') : bestPerSlot()));
  return h('div', null, tacticsHead(),
    h('div', { class: 'tc3' },
      h('div', { class: 'tc3-l' },
        h('div', { class: 'tc-tools' }, formationPills(n, styleFit()),
          btn('En iyi 11', { kind: 'sec', icon: 'bolt', onClick: async () => { const ch = sel.suggestXI(); if (!ch.length) { toast('Mevcut 11 zaten en iyisi.'); return; } if (await confirmBox({ title: 'En iyi 11 kurulsun mu?', text: `${ch.length} mevkide değişiklik yapılacak: ${ch.map((c) => sel.player(c.pid)?.name).join(', ')}.`, ok: 'Değiştir' })) { act.applyBestXI(); toast('İlk 11 güncellendi'); } } }),
          probs.length ? h('span', { class: ['tc-prob', probs.some((p) => !p.soft) && 'is-bad'], 'data-tip': probs.map((p) => p.text).join('\n') }, icon('alert', { size: 16 }), `${probs.length} uyarı`) : null),
        phaseToggle(setPhase),
        act.moveSlot ? h('div', { class: ['tc3-edit', ui.edit && 'is-on'] },
          btn(ui.edit ? 'Düzenlemeyi bitir' : 'Mevkileri düzenle', { kind: ui.edit ? 'pri' : 'sec', size: 's', icon: ui.edit ? 'check' : 'tactic', onClick: () => { ui.edit = !ui.edit; if (ui.edit && ipui.phase !== 'oop') { ipui.phase = 'oop'; } refresh(); } }),
          h('span', { class: 't-s' }, ui.edit ? 'Bir oyuncuyu boş noktaya sürükle ya da önce oyuncuya, sonra boş noktaya dokun. Dörtlüyü üçlüye çevirmek için bir beki orta sahaya taşı.' : 'Oyuncuları sahada istediğin yere taşıyıp kendi dizilişini kur.')) : null,
        h('div', { class: 'tc3-pitch' }, ipPitch(n, { slot: ui.slot, onPick: pick, onDrop: drop, edit: !!ui.edit, onMove: move, problems: new Map(probs.map((x) => [x.slot, x])) })),
        ipui.phase === 'tr' ? gfoot(n) : validator(n, ls, { compact: true }),
        h('p', { class: 'tc-hint t-xs mu' }, 'Oyuncuya tıkla: rolünü, görevini ve yerine girebilecekleri sağda görürsün. Yedekten sahaya sürükleyerek de değişiklik yaparsın. Çift tıklarsan profili açılır.'),
        h('section', { class: 'tc3-bench k-pn' }, benchList())),
      h('div', { class: 'tc3-r' }, view === 'pl' && si >= 0 ? right : planPanel(n, ls))));
}
/** Playing style first: pick how you want to play, then one of the suggested set-ups (formation + roles + instructions). */
let styleSel = null;
/** Formations the chosen (or current) playing style suggests, for the stars in the formation pickers. */
function styleFit() {
  const S = STYLES.find((x) => x.id === styleSel) || STYLES.find((x) => styleOn({ patch: x.patch }));
  if (!S) return null;
  const ps = S.plans.map((id) => R2PRESETS.find((p) => p.id === id)).filter(Boolean);
  return { n: S.n, oop: new Set(ps.map((p) => p.oop)), ip: new Set(ps.map((p) => p.ip || p.oop)) };
}
function styleSection() {
  const curS = STYLES.find((x) => styleOn({ patch: x.patch }));
  const S = STYLES.find((x) => x.id === styleSel) || curS || null;
  const plans = S ? S.plans.map((id) => R2PRESETS.find((p) => p.id === id)).filter(Boolean) : [];
  const t = tac();
  const use = async (S, P) => {
    if (!(await confirmBox({ title: `${S.n}: ${P.name}`, text: `Top rakipteyken ${P.oop}, top bizdeyken ${P.ip}. Roller ve takım talimatları bu oyun tarzına göre ayarlanır; ilk 11 korunur.`, ok: 'Uygula' }))) return;
    applyPreset(P.id); act.setTactics({ ...S.patch }); styleSel = S.id;
    toast(`${S.n} hazır: ${P.oop}${P.ip !== P.oop ? ` › ${P.ip}` : ''}`); refresh();
  };
  return h('div', { class: 'tc3-sec tc3-ps' }, h('h3', null, 'Nasıl oynamak istiyorsun?'),
    h('p', { class: 'mu t-s' }, 'Bir oyun tarzı seç; ona uygun dizilişleri ve rolleri öneririz. Önerilerden birini uygulayınca diziliş, roller ve takım talimatları birlikte ayarlanır.'),
    h('div', { class: 'tc3-styles' }, STYLES.map((x) => h('button', { type: 'button', class: ['tc3-style', S === x && 'is-on', curS === x && 'is-cur'], 'aria-pressed': S === x ? 'true' : 'false', onclick: () => { styleSel = x.id; refresh(); } },
      h('b', null, x.n), h('small', null, x.d)))),
    S ? h('div', { class: 'tc3-recs' }, h('h4', null, `${S.n} için önerilen dizilişler`),
      plans.map((P, i) => { const on = t.formation === P.oop && (t.ipFormation || t.formation) === (P.ip || P.oop);
        return h('div', { class: ['tc3-rec', i === 0 && 'is-best', on && 'is-on'] },
          h('div', { class: 'tc3-rec__f' }, h('b', null, P.oop), P.ip !== P.oop ? h('span', null, `top bizde ${P.ip}`) : h('span', null, 'iki fazda aynı')),
          h('div', { class: 'tc3-rec__t' }, h('b', null, P.name, i === 0 ? h('em', null, 'En uygun') : null), h('small', null, P.tags.join(', ')), P.cost ? h('small', { class: 'mu' }, `Bedeli: ${P.cost}`) : null),
          btn(on ? 'Kullanılıyor' : 'Uygula', { kind: on ? 'ghost' : i === 0 ? 'pri' : 'sec', size: 's', disabled: on && curS === S, onClick: () => use(S, P) })); }),
      curS !== S ? btn(`Yalnız ${S.n.toLocaleLowerCase('tr')} talimatlarını uygula`, { kind: 'ghost', size: 's', onClick: () => { act.setTactics({ ...S.patch }); styleSel = S.id; toast(`${S.n}: takım talimatları ayarlandı; diziliş değişmedi`); refresh(); } }) : null) : null);
}
/** Right column when no player is selected: playing style, the six instructions that matter most, links to the rest. */
const KEY_TI = ['mentality', 'tempo', 'width', 'direct', 'press', 'line'];
function styleOn(p) { const t = tac(); return Object.entries(p.patch).every(([k, v]) => t[k] === v); }
function planPanel(n, ls) {
  const metas = teamMeta(); const key = KEY_TI.map((id) => metas.find((m) => m.id === id)).filter(Boolean);
  const cur = PRESETS.find(styleOn);
  return h('section', { class: 'tc3-plan k-pn k-pn--club' },
    h('header', { class: 'tc3-plan__h' }, h('h2', { class: 't-h' }, 'Oyun planı'), h('small', null, cur ? `Şu an: ${cur.n}` : 'Özel ayarlar')),
    styleSection(),
    h('div', { class: 'tc3-sec' }, h('h3', null, 'Temel ayarlar'), h('div', { class: 'tc3-keys' }, key.map(teamRow))),
    h('div', { class: 'tc3-sec tc3-more' }, h('h3', null, 'Tüm talimatlar'),
      h('div', { class: 'tc3-links' },
        h('a', { href: '#/taktik/hucum' }, h('b', null, 'Top bizdeyken'), h('small', null, 'Pas, tempo, orta, şut tercihi')),
        h('a', { href: '#/taktik/gecis' }, h('b', null, 'Geçişler'), h('small', null, 'Top kazanınca ve kaybedince')),
        h('a', { href: '#/taktik/savunma' }, h('b', null, 'Top rakipteyken'), h('small', null, 'Pres, blok, savunma çizgisi')),
        h('a', { href: '#/taktik/duran' }, h('b', null, 'Duran toplar'), h('small', null, 'Kullanıcılar ve organizasyonlar')))),
    h('div', { class: 'tc3-sec' }, h('h3', null, 'Hücum koridorları'), laneStrip(ls), h('p', { class: 't-voice tc3-note' }, laneAdvice(n, ls))));
}

/** One phase tab: instruction rows from the metadata + the live shape. */
function phase(group) {
  const items = teamMeta().filter((m) => m.group === group);
  const half = Math.ceil(items.length / 2);
  const cols = group === 'trans' ? [items] : [items.slice(0, half), items.slice(half)];
  return h('div', null, tacticsHead(`${PHASES[group]}: her ayarın bir kazancı ve bir bedeli var`),
    h('div', { class: 'tc-ph' },
      h('section', { class: 'k-pn tc-ph__l' }, h('header', { class: 'k-pn__h' }, h('h2', { class: 't-h' }, PHASES[group]), h('span', { class: 'k-pn__sub' }, `${items.length} talimat`)),
        h('div', { class: ['k-pn__b', 'tc-ph__cols', cols.length > 1 && 'is-2'] }, cols.map((c) => h('div', { class: 'tc-tis' }, c.map(teamRow))))),
      h('div', { class: 'tc-ph__r' }, shapeSheet(), assistantNote())));
}
/** Player instructions: XI list on the left, the selected player's role-valid instructions on the right. */
function playerInstr() {
  const t = tac(); const defs = slotDefs();
  if (!ui.slot || !t.slots.some((s) => s.slot === ui.slot)) ui.slot = t.slots[0].slot;
  const i = t.slots.findIndex((s) => s.slot === ui.slot); const s = t.slots[i]; const d = defs[i]; const p = s.pid ? sel.player(s.pid) : null; const role = sel.roles()[s.role];
  return h('div', null, tacticsHead('Oyuncu talimatları: yalnızca rolüne uygun olanlar'),
    h('div', { class: 'tc-pis' },
      panel('İlk 11', { flush: true }, h('ul', { class: 'tc-xi' }, t.slots.map((x, j) => { const q = x.pid ? sel.player(x.pid) : null; const n = Object.values(x.pi || {}).filter(Boolean).length;
        return h('li', null, h('button', { type: 'button', class: x.slot === ui.slot ? 'is-on' : '', onclick: () => { ui.slot = x.slot; refresh(); } }, q ? face(q, q.club, 32) : h('span', { class: 'tc-pp__empty' }, icon('user', { size: 16 })),
          h('span', { class: 'grow ell' }, h('b', null, q ? q.name : 'Boş'), h('small', null, sel.roles()[x.role]?.name || groupName[defs[j].g])), n ? tag(`${n} talimat`, 'acc') : null, q ? ovr(q, { size: 's' }) : null)); }))),
      h('section', { class: 'k-pn k-pn--club tc-pis__r' },
        h('header', { class: 'k-pn__h' }, p ? face(p, p.club, 44) : null, h('div', { class: 'grow' }, h('h2', { class: 't-h' }, p ? p.name : 'Boş mevki'), h('span', { class: 'k-pn__sub' }, `${role?.name || ''}, ${DUTY[s.duty] || ''}`)), p ? ovr(p) : null, p ? starsEl(p) : null),
        h('div', { class: 'k-pn__b' }, p ? h('div', { class: 'tc-pp__a' }, h('span', { class: 'tc-pp__k' }, h('small', null, `${role?.name} için kritik`), attrStrip(p, roleKeys(d.g, s.role, 6))), h('span', { class: 'tc-pp__c' }, h('small', null, 'Rol uyumu'), fitStars(sel.roleRating(p.id, d.g, s.role)))) : null,
          h('p', { class: 'tc-role-d' }, roleText(role, s.duty)), piRows(s.slot, d.g, s.role)))));
}
/** Opposition instructions stored per opponent (port action when T1 adds one; else a local plan for this career). */
const oiKey = (oppId) => `menajer2_oi_${sel.me().person.id}_${oppId}`;
function oiGet(oppId) { if (sel.oppInstr) return sel.oppInstr(oppId) || {}; try { return JSON.parse(localStorage.getItem(oiKey(oppId)) || '{}'); } catch { return {}; } }
/** Natural position → engine slot group. The engine reads tactics.opp[slot] || tactics.opp[group]. */
const POS_G = { GK: 'GK', DC: 'CB', DL: 'FB', DR: 'FB', WBL: 'WB', WBR: 'WB', DM: 'DM', MC: 'CM', ML: 'WM', MR: 'WM', AMC: 'AM', AML: 'W', AMR: 'W', ST: 'ST' };
const engineReadsOpp = () => 'opp' in defaultTactics();
/** Push the per-player UI choices to the engine's tactics.opp map, keyed by the player's position group, for this opponent only. */
function oiSync(oppId) {
  if (act.setOppInstr || !engineReadsOpp()) return;
  const all = oiGet(oppId); const map = {};
  for (const [pid, v] of Object.entries(all)) { const p = sel.player(pid); const g = p && POS_G[p.pos?.[0]]; if (g) map[g] = { ...(map[g] || {}), ...v }; }
  try { localStorage.setItem(`menajer2_oifor_${sel.me().person?.id || 'x'}`, oppId); } catch { /* private mode */ }
  act.setTactics({ opp: map });
}
function oiFresh(oppId) {
  if (act.setOppInstr || !engineReadsOpp() || delegated('opposition')) return; // the assistant's own map stays as he set it
  let cur = null; try { cur = localStorage.getItem(`menajer2_oifor_${sel.me().person?.id || 'x'}`); } catch { /* */ }
  if (cur !== oppId && Object.keys(sel.tactics()?.opp || {}).length) oiSync(oppId);
}
function oiSet(oppId, pid, k, v) {
  if (delegated('opposition')) { guard('opposition', () => oiSet(oppId, pid, k, v)); return; }
  if (act.setOppInstr) { act.setOppInstr(oppId, pid, k, v); return; }
  const all = oiGet(oppId); const cur = { ...(all[pid] || {}) }; if (v) cur[k] = v; else delete cur[k];
  if (Object.keys(cur).length) all[pid] = cur; else delete all[pid];
  localStorage.setItem(oiKey(oppId), JSON.stringify(all)); oiSync(oppId); refresh();
}
function oppInstrPanel(opp, ps) {
  const meta = oppMeta(); oiFresh(opp.id); const oi = oiGet(opp.id);
  const list = ps.filter((p) => p.kn >= 25).slice(0, 11);
  return panel('Rakibe özel talimatlar', { cls: 'k-span2', sub: 'Maçta oyuncunun oynadığı mevkiye uygulanır (ör. tüm stoperler)' }, delegBar(['opposition']),
    list.length ? h('div', { class: 'tc-oi' }, list.map((p) => h('div', { class: ['tc-oi__r', oi[p.id] && 'is-set'] },
      h('a', { href: `#/oyuncu/${p.id}`, class: 'tc-oi__p' }, face(p, opp, 34), h('span', { class: 'ell' }, h('b', null, p.name), h('small', null, posChip(p.pos[0], { dim: true }), `${p.age} yaş`)), ovr(p, { size: 's' })),
      h('div', { class: 'tc-oi__c' }, meta.map((m) => h('label', { class: 'tc-oi__f' }, h('small', null, m.label), select(m.values.map((x) => ({ v: String(x.v), l: x.l })), String(oi[p.id]?.[m.id] ?? (m.values.find((x) => x.v === 0 || x.v === false || x.v === 'mixed') ?? m.values.find((x) => !x.plus) ?? m.values[0]).v), (v) => oiSet(opp.id, p.id, m.id, isNaN(+v) ? v : +v), { label: `${p.name}: ${m.label}` })))))))
      : empty('eye', 'Rakip oyuncularını tanımıyoruz', 'Gözlemci raporu gelince oyuncu bazlı talimat verebilirsin.'));
}
function setPieces() {
  const t = tac(); const sq = sel.squad().filter((p) => !p.inj);
  const xi = t.slots.map((s) => s.pid).filter(Boolean);
  const best = (k) => sq.filter((p) => xi.includes(p.id)).sort((a, b) => (b.at[k] || 0) - (a.at[k] || 0));
  const takerRow = (k, label, a, note) => {
    const list = best(a); const cur = t.takers?.[k]; const curP = cur ? sel.player(cur) : null;
    return h('div', { class: 'tc-taker' }, curP ? face(curP, curP.club, 32) : h('span', { class: 'tc-taker__e', 'aria-hidden': 'true' }),
      h('div', { class: 'ell' }, h('b', null, label), h('small', null, curP ? `${ATTR[a]}: ${curP.at[a]}` : note || 'Otomatik: maçta en uygun oyuncu')),
      select([{ v: '', l: 'Otomatik' }, ...list.map((p) => ({ v: String(p.id), l: `${p.name} (${ATTR[a]} ${p.at[a]})` }))], cur ? String(cur) : '', (v) => guard('setpieces', () => act.setTaker(k, v ? +v : null)), { label }));
  };
  const routine = (k, label, opts, d) => h('div', { class: 'tc-ti' }, h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, label), h('small', null, d)), seg(opts, t.routines?.[k] || opts[0].v, (v) => guard('setpieces', () => act.setRoutine(k, v)), { label, size: 'wide' }));
  const SD = [{ v: 'zonal', l: 'Alan', plus: 'Ceza sahası bölgeleri hep dolu', minus: 'Koşu yapan oyuncu boşta kalabilir' }, { v: 'mixed', l: 'Karışık' }, { v: 'man', l: 'Adam adama', plus: 'Rakibin hava topu iyi oyuncuları tutulur', minus: 'Perdelemeyle kolay kurtulunur' }];
  return h('div', null, tacticsHead('Kornerler, serbest vuruşlar, taçlar ve kullanıcılar'), delegBar(['setpieces']),
    h('div', { class: 'tc-sp' },
      panel('Kullanıcılar', { sub: 'Yalnızca ilk 11 listelenir', cls: 'k-pn--club' }, h('div', { class: 'tc-takers' },
        takerRow('captain', 'Kaptan', 'ldr'), takerRow('pen', 'Penaltı', 'pen'),
        takerRow('corner', 'Korner (sol)', 'cor'), takerRow('cornerR', 'Korner (sağ)', 'cor', 'Otomatik: sol kornerci kullanır'),
        takerRow('fk', 'Serbest vuruş (direkt)', 'fk'), takerRow('fkShort', 'Serbest vuruş (orta ve kısa)', 'cro', 'Otomatik: topa en yakın uygun oyuncu'),
        takerRow('throw', 'Taç (rakip yarı saha)', 'thr'))),
      h('div', { class: 'tc-col' },
        panel('Hücumda rutinler', {}, h('div', { class: 'tc-tis' },
          routine('corner', 'Korner', ROUTINES.corner, 'Topun gönderileceği bölge'),
          routine('fk', 'Serbest vuruş', ROUTINES.fk, 'Kaleye yakın vuruşlarda'),
          routine('throw', 'Taç', ROUTINES.throw, 'Rakip yarı sahada'))),
        panel('Savunmada', {}, h('div', { class: 'tc-tis' },
          metaRow({ id: 'setDef', label: 'Duran topta markaj', hint: 'Rakip korner ve serbest vuruşlarında', group: 'def', kind: 'seg', values: SD }, t.setDef || 'mixed', (v) => guard('setpieces', () => act.setTactics({ setDef: v }))),
          routine('back', 'Hücum kornerinde geride kalan', [{ v: '2', l: '2 oyuncu' }, { v: '3', l: '3 oyuncu' }, { v: '4', l: '4 oyuncu' }], 'Kontraya karşı güvence'))))));
}
/** Saved tactics: three slots (port when offered, else this career's local storage) and presets. */
const slotsKey = () => `menajer2_tacslots_${sel.me().person.id}_${sel.me().club.id}`;
function savedSlots() { if (sel.tacticSlots) return sel.tacticSlots() || []; try { return JSON.parse(localStorage.getItem(slotsKey()) || '[]'); } catch { return []; } }
function snapshot() { const t = tac(); const n = v2(); const keys = teamMeta().map((m) => m.id).concat(['setDef']); const o = { formation: t.formation, ipFormation: n.ipFormation, ti: {}, slots: n.slots.map((s) => ({ role: s.role, duty: s.duty, ip: s.ip, oop: s.oop, ipSlot: s.ipSlot, pi: { ...(s.pi || {}) } })), routines: { ...(t.routines || {}) } }; for (const k of keys) if (t[k] !== undefined) o.ti[k] = t[k]; return o; }
function applySnap(o) {
  if (o.formation && o.formation !== tac().formation) act.setFormation(o.formation);
  if (o.ti) act.setTactics(o.ti);
  const t = tac(); (o.slots || []).forEach((x, i) => { const s = t.slots[i]; if (!s || !x.role) return; act.setRole(s.slot, x.role, x.duty); for (const [k, v] of Object.entries(x.pi || {})) act.setPI(s.slot, k, v); });
  for (const [k, v] of Object.entries(o.routines || {})) act.setRoutine(k, v);
  // v2 roles (separate in/out of possession): restore after the legacy mirror so they win
  if ((o.slots || []).some((x) => x.ip)) { const n = v2(); applyV2({ ...n, ipFormation: o.ipFormation ?? null, ipMap: `${n.formation}>${o.ipFormation || n.formation}`, slots: n.slots.map((s, i) => (o.slots[i]?.ip ? { ...s, ip: o.slots[i].ip, oop: o.slots[i].oop, ipSlot: o.slots[i].ipSlot, mig: `${s.role}|${s.duty}` } : s)) }); }
}
function saveSlot(i, name) {
  const snap = { name, date: sel.date(), ...snapshot() };
  if (act.saveTacticSlot) { act.saveTacticSlot(i, snap); return; }
  const all = savedSlots(); all[i] = snap; localStorage.setItem(slotsKey(), JSON.stringify(all)); refresh();
}
function saved() {
  const all = savedSlots(); const t = tac();
  const slot = (i) => { const x = all[i];
    return h('div', { class: ['tc-slot', x && 'is-full'] }, h('span', { class: 'tc-slot__n num' }, String(i + 1)),
      x ? h('div', { class: 'grow' }, h('b', null, x.name), h('small', null, `${x.formation}, ${fmt.dm(x.date)} kaydedildi`)) : h('div', { class: 'grow' }, h('b', { class: 'mu' }, 'Boş yuva'), h('small', null, 'Şu anki taktiği buraya kaydet')),
      x ? btn('Yükle', { kind: 'sec', size: 's', onClick: async () => { if (await confirmBox({ title: `${x.name} yüklensin mi?`, text: 'Diziliş, roller, görevler ve tüm talimatlar değişir. İlk 11 korunur.', ok: 'Yükle' })) { applySnap(x); toast(`${x.name} yüklendi`); } } }) : null,
      btn(x ? 'Üzerine yaz' : 'Kaydet', { kind: x ? 'ghost' : 'pri', size: 's', icon: 'save', onClick: () => saveSlot(i, x?.name || `Taktik ${i + 1}: ${t.formation}`) })); };
  return h('div', null, tacticsHead('Kayıtlı taktikler ve hazır planlar'),
    h('div', { class: 'tc-saved' },
      panel('Kayıtlı taktikler', { sub: 'Üç yuva: maç planı, alternatif plan, skor koruma gibi', cls: 'k-pn--club' }, h('div', { class: 'tc-slots' }, [0, 1, 2].map(slot))),
      panel('Rol planları', { sub: 'Top bizde ve top rakipte için ayrı diziliş ve roller; ilk 11 korunur. Planın takım talimatları da yüklenir', cls: 'k-span2' }, h('div', { class: 'tc-presets' }, R2PRESETS.map((p) => h('div', { class: 'tc-preset' },
        h('div', { class: 'tc-preset__h' }, h('b', null, p.name), h('span', { class: 'k-pos' }, p.ip === p.oop ? p.oop : `${p.oop} › ${p.ip}`)), h('p', null, p.tags.join(' · ')), presetTacText(p.tac) ? h('p', { class: 't-s tc-preset__ti' }, h('b', null, 'Takım talimatları: '), presetTacText(p.tac)) : null, p.cost ? h('p', { class: 't-s mu' }, `Bedeli: ${p.cost}`) : null,
        btn('Bu planı kullan', { kind: 'ghost', size: 's', onClick: async () => { if (await confirmBox({ title: `${p.name} yüklensin mi?`, text: `Top rakipteyken ${p.oop}, top bizdeyken ${p.ip}. Roller plana göre değişir; ilk 11 korunur.${presetTacText(p.tac) ? ` Takım talimatları: ${presetTacText(p.tac)}.` : ''}`, ok: 'Yükle' })) { const ti = applyPreset(p.id); const n = ti ? Object.keys(ti).length : 0; toast(n ? `${p.name} yüklendi; ${n} takım talimatı değişti` : `${p.name} yüklendi`); } } }))))),
      panel('Hazır planlar', { sub: 'Bir planı yüklemek dizilişi ve takım talimatlarını değiştirir; roller ve ilk 11 korunur' }, h('div', { class: 'tc-presets' }, PRESETS.map((p) => h('div', { class: 'tc-preset' },
        h('div', { class: 'tc-preset__h' }, h('b', null, p.n), h('span', { class: 'k-pos' }, p.formation)), h('p', null, p.d),
        btn('Bu planı kullan', { kind: 'ghost', size: 's', onClick: async () => { if (await confirmBox({ title: `${p.n} yüklensin mi?`, text: `Diziliş ${p.formation} olur ve takım talimatları değişir.`, ok: 'Yükle' })) { applySnap({ formation: p.formation, ti: p.patch }); toast(`${p.n} yüklendi. Uyum bir süre düşük kalabilir.`); } } })))))));
}
function opposition() {
  const f = sel.nextFixture();
  if (!f) return h('div', null, tacticsHead(), empty('scout', 'Sıradaki rakip yok', 'Fikstürde oynanmamış maç kalmadı.'));
  const me = sel.me().club.id; const opp = sel.club(f.home === me ? f.away : f.home); const mgr = sel.person(opp.managerId);
  const ps = sel.squad(opp.id).sort((a, b) => b.ovr - a.ovr);
  const known = ps.filter((p) => p.kn >= 25);
  const tbl = sel.comp(f.compId).kind === 'league' ? sel.table(f.compId) : null; const row = tbl?.find((r) => r.clubId === opp.id);
  const form = sel.form(opp.id, 5);
  const avg = (keys, list) => { const vals = list.flatMap((p) => keys.map((k) => (Array.isArray(p.at[k]) ? (p.at[k][0] + p.at[k][1]) / 2 : p.at[k]))).filter((x) => x != null); return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null; };
  const lineOf = (p) => (p.pos[0] === 'GK' ? 'gk' : ['DC', 'DL', 'DR', 'WBL', 'WBR'].includes(p.pos[0]) ? 'def' : p.pos[0] === 'ST' ? 'att' : 'mid');
  const def = ps.filter((p) => lineOf(p) === 'def').slice(0, 5), att = ps.filter((p) => lineOf(p) === 'att' || ['AML', 'AMR'].includes(p.pos[0])).slice(0, 4);
  const notes = [];
  const dPace = avg(['pac', 'acc'], def), dAir = avg(['hea', 'jum'], def), aPace = avg(['pac', 'acc'], att), aFin = avg(['fin'], att);
  if (dPace != null && dPace < 11.5) notes.push(['acc', 'Savunması yavaş', 'Arkaya atılan toplar ve hızlı kanatlar etkili olur. Direkt pas ve arkaya koşu dene.', { direct: 3 }]);
  if (dAir != null && dAir < 11) notes.push(['acc', 'Hava toplarında zayıf', 'Ortaları artırmak ve havadan orta tipi seçmek gol getirebilir.', { cross: 2, crossType: 'high' }]);
  if (aPace != null && aPace > 14) notes.push(['neg', 'Forvetleri çok hızlı', 'Yüksek savunma çizgisi riskli. Normal ya da derin çizgi daha güvenli.', { line: 2 }]);
  if (aFin != null && aFin > 14) notes.push(['neg', 'Bitiriciliği yüksek', 'Ceza sahası önünü kapatmak için savunma genişliğini dar tut.', { dwidth: 1 }]);
  if (/pres/i.test(styleOf(mgr))) notes.push(['neg', 'Önde yüksek pres yapar', 'Kaleden kısa oyun kurmak riskli. Direkt pas baskıyı atlatır.', { playOut: false, direct: 3 }]);
  const kn = Math.round(ps.reduce((a, p) => a + p.kn, 0) / Math.max(1, ps.length));
  return h('div', null, tacticsHead(`${opp.name} için rakip raporu`),
    h('div', { class: 'op-head k-pn k-pn--stage' }, crest(opp, 64), h('div', { class: 'grow' }, h('h2', { class: 't-d2' }, h('a', { href: `#/kulupler/${opp.id}`, class: 'op-ln' }, opp.name)), h('p', { class: 'mu' }, `${fmt.long(f.date)}, ${f.home === me ? 'iç saha' : 'deplasman'}`)),
      h('dl', { class: 'op-facts' }, h('div', null, h('dt', null, 'Sıra'), h('dd', null, row ? h('a', { href: '#/maclar/lig', class: 'op-ln' }, `${row.pos || tbl.indexOf(row) + 1}.`) : '–')), h('div', null, h('dt', null, 'Form'), h('dd', null, form.length ? formRow(form.map((x) => x.r)) : '–')),
        h('div', null, h('dt', null, 'Diziliş'), h('dd', null, opp.tactics?.formation || '4-4-2')), h('div', null, h('dt', null, 'Teknik direktör'), h('dd', null, mgr ? h('a', { href: `#/kulupler/${opp.id}`, class: 'op-ln', 'data-tip': `${mgr.name}: ${opp.name} profili` }, mgr.name) : '–')), h('div', null, h('dt', null, 'Oyun tarzı'), h('dd', null, styleOf(mgr) || 'Dengeli')))),
    h('div', { class: 'k-grid2' },
      panel('Zayıf ve güçlü yönleri', { sub: `Rapor güveni %${kn}` }, notes.length ? h('ul', { class: 'op-notes' }, notes.map(([tone, ti, tx, patch]) => h('li', { class: `is-${tone}` }, h('b', null, ti), h('p', null, tx), btn('Bunu uygula', { kind: 'ghost', size: 's', onClick: () => { act.setTactics(patch); toast('Talimat güncellendi'); } }))))
        : empty('scout', 'Belirgin bir açık bulunmadı', kn < 40 ? 'Rakip hakkında bilgimiz az. Analist ya da gözlemci göndererek raporu netleştirebilirsin.' : 'Dengeli bir takım. Kendi oyununa odaklan.', kn < 40 ? btn('Gözlemci gönder', { kind: 'sec', size: 's', onClick: () => { const r = act.scout({ kind: 'nextOpp', target: opp.id, clubId: opp.id }); toast(r?.msg || 'Gözlemci yola çıktı', { tone: r?.ok === false ? 'neg' : '' }); } }) : null)),
      panel('Dikkat edilecek oyuncular', { flush: true }, known.length ? h('ul', { class: 'op-key' }, known.slice(0, 5).map((p) => h('li', null, h('a', { href: `#/oyuncu/${p.id}` }, face(p, opp, 36), h('span', { class: 'grow ell' }, h('b', null, p.name), h('small', null, `${p.age} yaş, ${p.stats.g} gol`)), posChip(p.pos[0]), ovr(p)))))
        : h('div', { class: 'k-pn__b' }, empty('eye', 'Oyuncuları tanımıyoruz', 'Gözlemci raporu gelince en tehlikeli oyuncular burada listelenir.'))),
      oppInstrPanel(opp, ps),
      panel('Kadrosu', { flush: true, cls: 'k-span2', sub: `${ps.length} oyuncu; bir isme dokun, profili açılır` }, h('div', { class: 'op-sq' }, [['gk', 'Kaleciler'], ['def', 'Savunma'], ['mid', 'Orta saha'], ['att', 'Hücum']].map(([k, l]) => {
        const list = ps.filter((p) => lineOf(p) === k); if (!list.length) return null;
        return h('div', null, h('h3', { class: 't-s mu' }, l), h('ul', null, list.map((p) => h('li', null, posChip(p.pos[0]), h('a', { href: `#/oyuncu/${p.id}`, class: 'op-ln grow' }, p.name),
          p.kn < 25 ? h('small', { class: 'mu' }, 'tanımıyoruz') : h('small', { class: 'mu num' }, `${p.stats.apps || 0} maç${p.stats.g ? `, ${p.stats.g} gol` : ''}`), ovr(p)))));
      })))));
}

register({ id: 'tactics', path: 'taktik', section: 'tactics', title: 'Taktik', onboarding: 'tactics', render: tacticsMain });
register({ id: 'tactics-poss', path: 'taktik/hucum', section: 'tactics', title: 'Top bizdeyken', render: () => phase('poss') });
register({ id: 'tactics-ti', path: 'taktik/talimat', section: 'tactics', title: 'Top bizdeyken', render: () => phase('poss') });
register({ id: 'tactics-trans', path: 'taktik/gecis', section: 'tactics', title: 'Geçişler', render: () => phase('trans') });
register({ id: 'tactics-def', path: 'taktik/savunma', section: 'tactics', title: 'Top rakipteyken', render: () => phase('def') });
register({ id: 'tactics-pi', path: 'taktik/oyuncu', section: 'tactics', title: 'Oyuncu talimatları', render: playerInstr });
register({ id: 'tactics-sp', path: 'taktik/duran', section: 'tactics', title: 'Duran toplar', render: setPieces });
register({ id: 'tactics-opp', path: 'taktik/rakip', section: 'tactics', title: 'Rakip', render: opposition });
register({ id: 'tactics-an', path: 'taktik/analiz', section: 'tactics', title: 'Analiz', render: analysis });
register({ id: 'tactics-saved', path: 'taktik/kayitli', section: 'tactics', title: 'Kayıtlı taktikler', render: saved });

// Taktik: formation pitch with role cards, bench/reserves, team & player instructions with plain-Turkish
// benefits and costs, set pieces & takers, opposition report. Nothing changes without the manager's click.
import { h, s, icon, btn, panel, face, ovr, posChip, tag, seg, empty, select, toggle, formRow, crest, attrStrip, meter10, contrast } from '../ds/ui.js';
import { openFamiliarity, famData, famWord } from './familiarity.js';
import { teamMeta, playerMeta, oppMeta, ROUTINES, PRESETS, STYLES } from './tactics-meta.js';
import { pitchSvg } from '../ds/charts.js';
import { fmt, DUTY, ATTR, POS, styleOf, clubShort, keysFor } from '../ds/football.js';
import { toast, confirmBox, sheet } from '../ds/overlay.js';
import { starsEl } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { defaultTactics } from '../../match/tactics.js';
import { register, refresh } from '../router.js';
import { statusTags } from './squad.js';
import * as R2 from '../../match/roles2.js';
import { diagram, cardDiagram } from './tac-diagrams.js';
import { squadList, sqUi, applyOp } from './tactics-squad.js';
import { openWizard } from './tactic-wizard.js';
import { planFits, vsFormation } from '../../game/tactic-plan.js';
import { delegBar, guard, delegated } from './delegation.js';
import { ipui, v2, defsOf, ipPitch, fitKey, phaseToggle, setPhase, formationPills, validator, laneHeat, gfoot, rolePicker, piTags, swapIp, installPhaseKeys, applyPreset, presetTacText, applyV2 } from './ipoop.js';
import { tl } from '../../i18n/i18n.js';

const { laneStatic, PRESETS: R2PRESETS } = R2;
const ui = { slot: null, panel: 'ti', pick: null, tiOpen: null };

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
    if (p.inj) out.push({ slot: s.slot, pid: p.id, kind: 'inj', text: `${p.name} sakat (${String(p.inj.name || p.inj.type).toLocaleLowerCase('tr')})` });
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
const stars = (r, rs = null) => { const v = rs ?? Math.max(0, Math.min(5, Math.round((r - 6) / 2.4 * 2) / 2)); return h('span', { class: 'tc-stars', role: 'img', 'aria-label': `Uygunluk ${v}/5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: v >= i ? 'on' : v >= i - 0.5 ? 'half' : '' }))); };

/** Hover card on a pitch marker: key attributes (goalkeeping for keepers), role fit, condition. */
function discTip(p, g, roleId) {
  return h('span', { class: 'tc-disc__tip', 'aria-hidden': 'true' },
    h('span', { class: 'tc-disc__tiph' }, h('b', null, p.name), starsEl(p, { size: 's' }), ovr(p, { size: 's' })),
    attrStrip(p, keysFor(p, 5)),
    h('span', { class: 'tc-disc__tipf' }, stars(sel.roleRating(p.id, g, roleId), sel.roleStars?.(p.id, g, roleId)), h('small', null, `Kondisyon %${p.cond}`)));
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

/** One team-instruction row as a segmented control with +/− consequences. */
function playerPanel(slotName) {
  const t = tac(); const i = t.slots.findIndex((s) => s.slot === slotName); if (i < 0) return null;
  const s = t.slots[i]; const d = slotDefs()[i]; const p = s.pid ? sel.player(s.pid) : null;
  const roles = Object.values(sel.roles()).filter((r) => r.g.includes(d.g));
  const role = sel.roles()[s.role];
  const cands = candidates(slotName, 4);
  return h('div', { class: 'tc-pp' },
    h('div', { class: 'tc-pp__h' }, p ? face(p, p.club, 52) : h('span', { class: 'tc-pp__empty' }, icon('user', { size: 22 })),
      h('div', { class: 'grow' }, h('small', { class: 'mu' }, groupName[d.g]), h('h3', { class: 't-d3' }, p ? h('a', { href: `#/oyuncu/${p.id}` }, p.name) : 'Boş mevki'), p ? h('span', { class: 'row tc-pp__r' }, ovr(p), starsEl(p), h('span', { class: 'tc-pp__fit', 'data-tip': 'Bu roldeki uyumu' }, stars(sel.roleRating(p.id, d.g, s.role), sel.roleStars?.(p.id, d.g, s.role)), h('small', { class: 'mu' }, `Rol uyumu ${fmt.dec(sel.roleRating(p.id, d.g, s.role), 1)}/20`)), statusTags(p)) : null),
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
  const v = o.v ?? Math.max(0, Math.min(5, Math.round((r - 6) / 2.4 * 2) / 2));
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
const famCol = (v) => (v >= 65 ? 'var(--good)' : v >= 50 ? 'var(--gold)' : v >= 35 ? 'var(--warn)' : 'var(--neg)');
function famList() { try { return famData().areas.slice(0, 6); } catch (e) { return []; } }
function analysis() {
  const t = tac(); const xi = xiPlayers(); const ps = xi.map((x) => x.p); const { good, bad } = analysisNotes(); const fam = famData().overall ?? 0;
  const bars = [['Pas ve teknik', ['pas', 'fir', 'tec']], ['Hız', ['pac', 'acc']], ['Dayanıklılık', ['sta', 'wor']], ['Hava topu', ['hea', 'jum']], ['Savunma', ['tck', 'mar', 'pos']], ['Bitiricilik', ['fin', 'cmp']], ['Karar', ['dec', 'ant']]].map(([l, k]) => [l, avgAt(ps, k)]);
  const note = (x, tone) => h('li', { class: `is-${tone}` }, h('b', null, x[0]), h('p', null, x[1]), x[2] ? btn('Düzelt', { kind: 'ghost', size: 's', onClick: () => { act.setTactics(x[2]); toast('Talimat güncellendi'); } }) : null);
  return h('div', null, tacticsHead('Analiz: bu ayarlar bu kadroya uyuyor mu?'),
    h('div', { class: 'tc-an' },
      h('div', { class: 'tc-an__l' },
        panel('Taktik uyumu', { cls: 'k-pn--club', sub: 'Antrenman ve maçlarla artar' }, h('div', { class: 'tc-famx' },
          h('span', { class: 'gx-ring', style: { '--v': fam, '--c': famCol(fam) }, role: 'img', 'aria-label': `Taktik uyumu yüzde ${fam}` }, h('b', null, fam), h('small', null, famWord(fam))),
          h('div', { class: 'tc-famx__t' },
            h('p', { class: 't-s' }, fam >= 85 ? 'Oyuncular sistemi ezbere biliyor.' : fam >= 60 ? 'Sistem oturuyor; birkaç hafta daha çalışılmalı.' : 'Oyuncular hâlâ yeni sisteme alışıyor; maçta kararsız kalabilirler.'),
            h('ul', { class: 'tc-famx__a' }, famList().map((a) => h('li', null, h('span', null, a.l), h('b', null, `%${a.v}`), h('i', { style: { '--w': `${a.v}%`, '--c': famCol(a.v) } })))),
            h('div', { class: 'row' }, btn('Alan alan ayrıntılar', { kind: 'ghost', size: 's', icon: 'right', onClick: openFamiliarity }), btn('Antrenmanda çalış', { kind: 'ghost', size: 's', href: '#/antrenman' }))))),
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
// ------------------------------------------------------------------ top strip (every tactics screen)
/** Short, still readable role labels for the pitch tags (the full name is always in the tooltip and the table). */
const ROLE_SHORT = {
  i_gk: 'Kaleci', i_gkb: 'Kurucu kaleci', i_cb: 'Stoper', i_bpd: 'Kurucu stoper', i_ccb: 'Çıkan stoper', i_wcb: 'Kenar stoper', i_fb: 'Bek', i_ofb: 'Bindiren bek', i_ifb: 'Sahte bek',
  i_sfb: 'Geride bek', i_wb: 'Kanat beki', i_pwb: 'Kurucu bek', i_ufb: 'İçten bindiren', i_anc: 'Çapa', i_dlp: 'Derin kurucu', i_hb: 'İnen ön libero', i_reg: 'Regista', i_cm: 'Merkez OS',
  i_box: 'Koşucu OS', i_ap: 'Oyun kurucu', i_hs: 'Yarım alan', i_wcm: 'Açılan OS', i_wm: 'Kanat OS', i_w: 'Açık kanat', i_iw: 'Ters kanat', i_if: 'İç forvet', i_wp: 'Kanat kurucu',
  i_hw: 'Yarım kanat', i_am: 'On numara', i_ss: 'Gölge forvet', i_fr: 'Serbest 10', i_st: 'Santrfor', i_af: 'Arkaya koşan', i_p: 'Fırsatçı', i_tm: 'Hedef forvet', i_f9: 'Sahte 9',
  i_cf: 'Kanal forveti', i_dlf: 'Bağlantı forveti',
  o_gkl: 'Çizgi kalecisi', o_gks: 'Süpürücü', o_cbz: 'Bölge stoperi', o_cbs: 'Öne çıkan', o_cbc: 'Kollayan', o_fbd: 'Savunan bek', o_fbp: 'Öne çıkan bek', o_fbn: 'Daralan bek',
  o_mz: 'Bölge OS', o_scr: 'Perdeleyen', o_bwm: 'Top kazanan', o_wcv: 'Kenar kapatan', o_trk: 'Takipçi', o_wtr: 'Dönen kanat', o_wpr: 'Basan kanat', o_whi: 'Bekleyen kanat',
  o_amd: 'Dönen 10', o_amp: 'Pivot kapatan', o_amh: 'Basan 10', o_stp: 'Basan forvet', o_sts: 'Pas kapatan', o_sth: 'Bekleyen forvet', o_std: 'Dönen forvet',
};
const roleOf2 = (phase, id) => (phase === 'oop' ? R2.OOP_ROLES : R2.IP_ROLES)[id];
const roleShort = (phase, id) => { const R = roleOf2(phase, id); return ROLE_SHORT[id] || (R ? (R.name.length <= 13 ? R.name : R.name.split(' ')[0]) : ''); };
/** Attribute midpoints (scouted ranges) as the role tables expect. */
const plain = (p) => ({ pos: p.pos, at: Object.fromEntries(Object.entries(p.at || {}).map(([k, v]) => [k, Array.isArray(v) ? (v[0] + v[1]) / 2 : v])) });
/** Five small stars (half steps), the same look as the role picker's suitability stars. */
const fitRow = (v, label = 'Rol uyumu') => h('span', { class: 'tc-stars fmt-st', role: 'img', 'aria-label': `${label} ${String(v).replace('.', ',')}/5`, 'data-tip': `${label} ${String(v).replace('.', ',')}/5` },
  [1, 2, 3, 4, 5].map((i) => h('i', { class: v >= i ? 'on' : v >= i - 0.5 ? 'half' : '' })));
/** Slot code (DCL, AMR, …) → Turkish abbreviation and full name. */
const SLOT_BASE = { DCL: 'DC', DCR: 'DC', DML: 'DM', DMR: 'DM', MCL: 'MC', MCR: 'MC', AMCL: 'AMC', AMCR: 'AMC', STL: 'ST', STR: 'ST' };
const slotAbbr = (sd) => { const b = SLOT_BASE[sd.slot] || sd.slot; const ab = POS[b]?.[0] || sd.slot; return SLOT_BASE[sd.slot] ? `${ab} ${sd.slot.endsWith('L') ? 'Sl' : 'Sğ'}` : ab; };
const slotName = (sd) => { const b = SLOT_BASE[sd.slot] || sd.slot; const nm = POS[b]?.[1] || groupName[sd.g] || sd.slot; return SLOT_BASE[sd.slot] ? (globalThis.MJ_LANG === 'en' ? `${sd.slot.endsWith('L') ? 'Left' : 'Right'} ${nm.toLowerCase()}` : `${sd.slot.endsWith('L') ? 'Sol' : 'Sağ'} ${nm.toLocaleLowerCase('tr')}`) : nm; };
const PHASE_TAB = { poss: 'Topa sahipken', trans: 'Geçişler', def: 'Top rakipteyken' };
const PHASE_HREF = { poss: '#/taktik/hucum', trans: '#/taktik/gecis', def: '#/taktik/savunma' };

/** Value of a team instruction (current, else its neutral value) and whether it is the neutral one. */
const tiVal = (m) => { const t = tac(); const d = m.values.find((x) => !x.plus && !x.minus) ?? m.values[0]; const cur = t[m.id] ?? (m.kind === 'toggle' ? false : d.v); return { cur, v: m.values.find((x) => x.v === cur) ?? d }; };
const tiDef = (m) => { const { v } = tiVal(m); return !(v.plus || v.minus); };

/** Summary gauges from data we already have: role suitability of the XI, physical load, how much there is to learn. */
function gauges(n) {
  const t = tac(); const D = defsOf(n);
  const rs = n.slots.map((u, i) => { const p = u.pid ? sel.player(u.pid) : null; return p ? R2.slotRating(plain(p), D.oop[i], D.ipOf[i], u) : null; }).filter((x) => x != null);
  const fit = rs.length ? R2.ratingStars(rs.reduce((a, b) => a + b, 0) / rs.length) : null;
  const n01 = (v, lo = 1, hi = 3) => Math.max(0, Math.min(1, ((v ?? 2) - lo) / (hi - lo)));
  const load = (n01(t.press) + n01(t.engage) + n01(t.line) + n01(t.tempo) + (t.cpress ? 1 : 0)) / 5;
  const off = teamMeta().filter((m) => !tiDef(m)).length + ((n.ipFormation && n.ipFormation !== n.formation) ? 2 : 0);
  const fam = famData().overall ?? 0;
  const pips = (k, tone) => h('span', { class: ['fmt-pips', tone && `is-${tone}`], 'aria-hidden': 'true' }, [0, 1, 2].map((i) => h('i', { class: i <= k ? 'on' : '' })));
  const loadK = load < 0.35 ? 0 : load < 0.6 ? 1 : 2; const offK = off <= 3 ? 0 : off <= 7 ? 1 : 2;
  const g = (label, val, tip, extra = {}) => h(extra.onclick ? 'button' : 'span', { type: extra.onclick ? 'button' : null, class: ['fmt-g', ...[].concat(extra.cls || [])], 'data-tip': tip, 'aria-label': extra.aria || null, onclick: extra.onclick || null }, h('small', null, label), val);
  return [
    fit != null ? g('Taktiğe yatkınlık', fitRow(fit, 'Taktiğe yatkınlık'), 'İlk 11\'in sahipken ve rakipteyken rollerine ortalama uyumu') : null,
    g('Yoğunluk', h('span', { class: 'fmt-g__v' }, pips(loadK, loadK === 2 ? 'warn' : ''), h('b', null, ['Düşük', 'Orta', 'Yüksek'][loadK])), 'Pres, karşılama çizgisi, savunma çizgisi, tempo ve top kaybında baskıdan hesaplanır: oyuncuların ne kadar yorulacağını gösterir.'),
    g('Karmaşıklık', h('span', { class: 'fmt-g__v' }, pips(offK), h('b', null, ['Basit', 'Orta', 'Karmaşık'][offK])), `Varsayılandan farklı ${teamMeta().filter((m) => !tiDef(m)).length} talimat${n.ipFormation && n.ipFormation !== n.formation ? ' ve iki fazda farklı diziliş' : ''}. Arttıkça oyuncuların öğrenmesi uzar.`),
    g('Genel uyum', h('span', { class: 'fmt-g__v' }, h('b', { class: 'num' }, `%${fam}`), h('span', null, famWord(fam))), 'Taktik uyumu: ayrıntılar için tıkla',
      { cls: ['fmt-g--fam', `is-${fam >= 65 ? 'acc' : fam >= 50 ? 'mid' : fam >= 35 ? 'warn' : 'neg'}`], onclick: openFamiliarity, aria: `Genel uyum yüzde ${fam}, ${famWord(fam)}. Ayrıntılar` }),
  ];
}
/** Three tactic slots: the one matching the current set-up is lit; a full slot loads, an empty one saves. */
function slotsCtl() {
  const all = savedSlots(); const snap = snapshot();
  const same = (x) => !!x && x.formation === snap.formation && (x.ipFormation || null) === (snap.ipFormation || null) && Object.keys(snap.ti).every((k) => JSON.stringify(x.ti?.[k]) === JSON.stringify(snap.ti[k]));
  return h('div', { class: 'fmt-slots', role: 'group', 'aria-label': 'Taktik yuvaları' },
    [0, 1, 2].map((i) => { const x = all[i]; const on = same(x);
      return h('button', { type: 'button', class: ['fmt-slot', x && 'is-full', on && 'is-on'], 'aria-pressed': String(on), 'aria-label': x ? `Yuva ${i + 1}: ${x.name}${on ? ', kullanılıyor' : ', yükle'}` : `Yuva ${i + 1}: boş, şu anki taktiği kaydet`, 'data-tip': x ? `${x.name}${on ? ' (kullanılıyor)' : ''}` : 'Boş yuva: şu anki taktiği buraya kaydet',
        onclick: async () => {
          if (on) { toast(`${x.name} zaten kullanılıyor`); return; }
          if (x) { if (await confirmBox({ title: `${x.name} yüklensin mi?`, text: 'Diziliş, roller, görevler ve tüm talimatlar değişir. İlk 11 korunur.', ok: 'Yükle' })) { applySnap(x); toast(`${x.name} yüklendi`); } return; }
          saveSlot(i, `Taktik ${i + 1}: ${snap.formation}`); toast(tl('Yuva {n:a} kaydedildi', 'Saved to slot {n}', { n: i + 1 }));
        } },
      h('b', { class: 'num' }, String(i + 1)), x ? h('span', { class: 'fmt-slot__f' }, x.formation) : null); }),
    h('a', { class: 'fmt-slot fmt-slot--m', href: '#/taktik/kayitli', 'aria-label': 'Kayıtlı taktikler ve hazır planlar', 'data-tip': 'Kayıtlı taktikler ve hazır planlar' }, icon('save', { size: 15 })));
}
function nextText() { const f = sel.nextFixture(); if (!f) return 'Sezon planı'; const me = sel.me().club.id; return `${sel.club(f.home === me ? f.away : f.home).name} maçı için`; }
/**
 * The single strip on top of every tactics screen: slots, formations (in possession first), playing style, mentality and
 * the summary gauges; under it the Takım yapısı / Takım talimatları tabs. @param {'ts'|'ti'|null} active @param {string} [sub]
 */
function strip(active, sub) {
  const n = v2(); const t = tac(); const probs = xiProblems();
  const curS = STYLES.find((x) => styleOn({ patch: x.patch }));
  const mm = teamMeta().find((m) => m.id === 'mentality');
  return h('header', { class: 'fmt-strip' }, h('h1', { class: 'sr' }, 'Taktik'),
    h('div', { class: 'fmt-strip__a' },
      slotsCtl(),
      formationPills(n, styleFit()),
      h('button', { type: 'button', class: 'fmt-pick', onclick: openStyles, 'aria-label': `Oyun tarzı: ${curS ? curS.n : 'özel'}. Değiştir` }, h('small', null, 'Oyun tarzı'), h('b', null, curS ? curS.n : 'Özel'), icon('down', { size: 14 })),
      mm ? h('div', { class: 'fmt-pick fmt-pick--sel' }, h('small', null, 'Mentalite'), select(mm.values.map((x) => ({ v: String(x.v), l: x.l })), String(t.mentality ?? 3), (v) => { const x = mm.values.find((y) => String(y.v) === v); act.setTactics({ mentality: x ? x.v : +v }); }, { label: 'Mentalite' })) : null,
      btn('Taktik kur', { kind: 'sec', size: 's', icon: 'tactic', title: 'Kadroya göre adım adım yeni taktik', onClick: openWizard })),
    h('div', { class: 'fmt-strip__b' },
      h('div', { class: 'fmt-gs' }, gauges(n)),
      h('span', { class: 'fmt-strip__sub' }, sub || nextText()),
      probs.length ? h('span', { class: ['tc-prob', 'fmt-prob', probs.some((p) => !p.soft) && 'is-bad'], 'data-tip': probs.map((p) => p.text).join('\n'), tabindex: '0' }, icon('alert', { size: 16 }), `${probs.length} uyarı`) : null,
      btn('En iyi 11', { kind: 'sec', size: 's', icon: 'bolt', onClick: async () => { const ch = sel.suggestXI(); if (!ch.length) { toast('Yardımcın: mevcut 11\'de değiştirmeye değer bir fark görmüyorum.'); return; } if (await confirmBox({ title: 'En iyi 11 kurulsun mu?', text: `Yardımcın ${ch.length} değişiklik öneriyor. ${ch.map((c) => c.reason || sel.player(c.pid)?.name).join(' ')} Diğer oyuncular yerinde kalır.`, ok: 'Değiştir' })) { act.applyBestXI(); toast('İlk 11 güncellendi'); } } })));
}
/** Kept for the other tactics screens (set pieces, opposition, analysis, saved): the same strip, no tab lit. */
function tacticsHead(sub) { return strip(null, sub); }

// ------------------------------------------------------------------ playing style (sheet from the strip)
/** Playing style first: pick how you want to play, then one of the suggested set-ups (formation + roles + instructions). */
let styleSel = null;
/** Formations the chosen (or current) playing style suggests, for the stars in the formation pickers. */
function styleFit() {
  const S = STYLES.find((x) => x.id === styleSel) || STYLES.find((x) => styleOn({ patch: x.patch }));
  if (!S) return null;
  const ps = S.plans.map((id) => R2PRESETS.find((p) => p.id === id)).filter(Boolean);
  return { n: S.n, oop: new Set(ps.map((p) => p.oop)), ip: new Set(ps.map((p) => p.ip || p.oop)) };
}
function styleSection(repaint, close) {
  const curS = STYLES.find((x) => styleOn({ patch: x.patch }));
  const S = STYLES.find((x) => x.id === styleSel) || curS || null;
  const plans = S ? S.plans.map((id) => R2PRESETS.find((p) => p.id === id)).filter(Boolean) : [];
  const t = tac();
  const use = async (S, P) => {
    const ip = P.ip || P.oop;
    if (!(await confirmBox({ title: `${S.n}: ${P.name}`, text: `Topa sahipken ${ip}, top rakipteyken ${P.oop}. Roller ve takım talimatları bu oyun tarzına göre ayarlanır; ilk 11 korunur.`, ok: 'Uygula' }))) return;
    applyPreset(P.id); act.setTactics({ ...S.patch }); styleSel = S.id;
    toast(`${S.n} hazır: sahipken ${ip}${ip !== P.oop ? `, rakipteyken ${P.oop}` : ''}`); close(); refresh();
  };
  return h('div', { class: 'tc3-sec tc3-ps fmt-sty' }, h('h3', null, 'Nasıl oynamak istiyorsun?'),
    h('p', { class: 'mu t-s' }, 'Bir oyun tarzı seç; ona uygun dizilişleri ve rolleri öneririz. Önerilerden birini uygulayınca diziliş, roller ve takım talimatları birlikte ayarlanır.'),
    h('div', { class: 'tc3-styles' }, STYLES.map((x) => h('button', { type: 'button', class: ['tc3-style', S === x && 'is-on', curS === x && 'is-cur'], 'aria-pressed': S === x ? 'true' : 'false', onclick: () => { styleSel = x.id; repaint(); refresh(); } },
      h('b', null, x.n), h('small', null, x.d)))),
    S ? h('div', { class: 'tc3-recs' }, h('h4', null, `${S.n} için önerilen dizilişler`),
      plans.map((P, i) => { const ip = P.ip || P.oop; const on = t.formation === P.oop && (t.ipFormation || t.formation) === ip;
        return h('div', { class: ['tc3-rec', 'fmt-rec', i === 0 && 'is-best', on && 'is-on'] },
          h('div', { class: 'fmt-rec__f' }, h('span', null, h('small', null, 'Sahipken'), h('b', null, ip)), h('span', null, h('small', null, 'Rakipteyken'), h('b', null, P.oop))),
          h('div', { class: 'tc3-rec__t' }, h('b', null, P.name, i === 0 ? h('em', null, 'En uygun') : null), h('small', null, P.tags.join(', ')), P.cost ? h('small', { class: 'mu' }, `Bedeli: ${P.cost}`) : null),
          btn(on ? 'Kullanılıyor' : 'Uygula', { kind: on ? 'ghost' : i === 0 ? 'pri' : 'sec', size: 's', disabled: on && curS === S, onClick: () => use(S, P) })); }),
      curS !== S ? btn(`Yalnız ${S.n.toLocaleLowerCase('tr')} talimatlarını uygula`, { kind: 'ghost', size: 's', onClick: () => { act.setTactics({ ...S.patch }); styleSel = S.id; toast(`${S.n}: takım talimatları ayarlandı; diziliş değişmedi`); close(); refresh(); } }) : null) : null);
}
function openStyles() {
  const body = h('div', { class: 'fmt-sty-b' }); let hd = null;
  const paint = () => body.replaceChildren(styleSection(paint, () => hd?.close()));
  paint();
  hd = sheet({ title: 'Oyun tarzı', size: 'l', cls: 'fmt-sty-sh' }, body);
}
function styleOn(p) { const t = tac(); return Object.entries(p.patch).every(([k, v]) => t[k] === v); }

// ------------------------------------------------------------------ Takım yapısı
/** Shirt-number badge in the club's kit colours (keepers in their own colour, set by CSS). */
function kitColours(p) {
  const c = p.club?.colors || [];
  const fill = c[0] || '#38D3B7'; let ink = c[1] || '#0E1416';
  try { if (contrast(fill, ink) < 3) ink = contrast(fill, '#0E1416') > contrast(fill, '#F2F5F3') ? '#0E1416' : '#F2F5F3'; } catch { /* named colours */ }
  return { fill, ink };
}
/**
 * Re-dress the shared v2 pitch for this screen: the player's face with the squad number in kit colours, and two role
 * tags (in possession / out of possession) instead of one line. Labels are fitted to their neighbours (fitBoard).
 */
function dress(board, n) {
  board.classList.add('fmt-pitch');
  board.classList.toggle('is-swapping', sqUi.sel != null);
  board.querySelectorAll('.ipp-d').forEach((el) => {
    const i = +(/** @type {HTMLElement} */ (el).dataset.i || 0); const u = n.slots[i]; if (!u) return;
    const p = u.pid ? sel.player(u.pid) : null;
    if (p && p.id === sqUi.sel) el.classList.add('is-swap');
    const no = el.querySelector('.tc-disc__no');
    if (p && no) { const k = kitColours(p); /** @type {HTMLElement} */ (no).style.setProperty('--kit', k.fill); /** @type {HTMLElement} */ (no).style.setProperty('--kit-tx', k.ink); }
    const nm = el.querySelector('.tc-disc__n'); if (nm && p) nm.setAttribute('title', p.name);
    const tagEl = (phase, id) => { const full = roleOf2(phase, id)?.name || '';
      return h('span', { class: ['fmt-rt__i', `is-${phase}`, ipui.phase === phase && 'is-on'], title: `${phase === 'ip' ? 'Topa sahipken' : 'Top rakipteyken'}: ${full}` }, roleShort(phase, id)); };
    const tags = h('span', { class: 'fmt-rt' }, tagEl('ip', u.ip), tagEl('oop', u.oop));
    const em = el.querySelector('em'); if (em) em.replaceWith(tags); else el.appendChild(tags);
  });
  fitBoard(board);
  return board;
}
/**
 * Keep every label on the board readable: a badge is as wide as the room to its side-by-side neighbours allows (long
 * role names wrap to two lines, the full name is in the tooltip), a badge with a neighbour right under it drops the
 * other phase's tag and the stars (is-tight), and every badge is nudged back inside the pitch, clear of the lane names
 * along the top. Runs again whenever the board changes size.
 * @param {HTMLElement} board
 */
export function fitBoard(board) {
  const run = () => {
    const W = board.clientWidth, H = board.clientHeight; if (!W || !H) return;
    const ds = [...board.querySelectorAll('.ipp-d')].map((el) => ({ el: /** @type {HTMLElement} */ (el), x: parseFloat(el.style.left) / 100 * W, y: parseFloat(el.style.top) / 100 * H }));
    const base = W < 380 ? 70 : W < 470 ? 84 : 100;
    for (const d of ds) { d.el.classList.remove('is-tight', 'is-tight2'); d.el.style.removeProperty('--dx'); d.el.style.removeProperty('--dy'); }
    // 1) width from the nearest neighbour on the same band
    for (const a of ds) {
      a.h = a.el.offsetHeight || 80; let gap = Infinity;
      for (const b of ds) { if (a !== b && Math.abs(a.y - b.y) < 46) gap = Math.min(gap, Math.abs(a.x - b.x)); }
      a.w = Math.max(54, Math.min(base, gap - 4)); a.el.style.setProperty('--dw', `${Math.round(a.w)}px`);
    }
    // 2) height: a team-mate close below or above in the same column makes both badges compact
    for (const a of ds) a.h = a.el.offsetHeight || a.h;
    for (const a of ds) {
      for (const b of ds) {
        if (a === b || Math.abs(a.x - b.x) >= (a.w + b.w) / 2) continue;
        const room = Math.abs(a.y - b.y) - 2;
        if (room < (a.h + b.h) / 2) { a.el.classList.add('is-tight'); b.el.classList.add('is-tight'); }
      }
    }
    for (const a of ds) a.h = a.el.offsetHeight || a.h;
    for (const a of ds) {
      for (const b of ds) { if (a !== b && Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) - 2 < (a.h + b.h) / 2) { a.el.classList.add('is-tight2'); b.el.classList.add('is-tight2'); } }
    }
    // 3) inside the pitch (the lane names take the top strip)
    const top = 20;
    for (const a of ds) {
      const h0 = a.el.offsetHeight || a.h, w0 = a.el.offsetWidth || a.w;
      const dx = Math.max(2 - (a.x - w0 / 2), 0) + Math.min(W - 2 - (a.x + w0 / 2), 0);
      const dy = Math.max(top - (a.y - h0 / 2), 0) + Math.min(H - 2 - (a.y + h0 / 2), 0);
      if (dx) a.el.style.setProperty('--dx', `${Math.round(dx)}px`); if (dy) a.el.style.setProperty('--dy', `${Math.round(dy)}px`);
    }
  };
  requestAnimationFrame(run);
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(() => { if (!board.isConnected) { ro.disconnect(); return; } run(); }); ro.observe(board); }
  return board;
}
/** Familiarity areas that matter in each board phase (familiarity.js AREAS ids). */
const FAM_BY_PHASE = { ip: ['shapeIn', 'buildup', 'tempo', 'chances'], oop: ['shapeOut', 'press', 'engage', 'line'], tr: ['transition', 'shapeIn', 'shapeOut'] };
/**
 * Under the board: how many slots sit in each role-fit band (the face rings) with the empty ones, and how well the
 * squad knows the areas of the phase on show. Every chip opens what fixes it: the weakest slot, or the familiarity sheet.
 * @param {HTMLElement} board
 */
function boardKey(board) {
  const FA = famAreas(); const areas = (FAM_BY_PHASE[ipui.phase] || FAM_BY_PHASE.ip).map((id) => FA[id]).filter(Boolean);
  const phaseWord = ipui.phase === 'oop' ? 'top rakipteyken' : ipui.phase === 'tr' ? 'geçişlerde' : 'top bizdeyken';
  return h('div', { class: 'fmt-key' },
    fitKey(board),
    areas.length ? h('div', { class: 'fmt-key__fam', role: 'group', 'aria-label': `Uyum, ${phaseWord}` },
      h('span', { class: 'fmt-key__t' }, `Uyum, ${phaseWord}`),
      areas.map((a) => h('button', { type: 'button', class: ['fmt-key__a', `is-${famTone(a.v)}`], onclick: openFamiliarity, 'aria-label': `${a.l} uyumu yüzde ${a.v}, ${famWord(a.v)}. Ayrıntılar`, 'data-tip': `${a.l}: ${famWord(a.v)}. Antrenman ve maçlarla artar.` },
        h('span', null, a.l), h('i', { class: 'fmt-key__bar', style: { '--v': `${a.v}%` } }), h('b', { class: 'num' }, `%${a.v}`)))) : null);
}
function tacticsMain() {
  installPhaseKeys();
  const n = v2(); const ls = laneStatic(n);
  const probs = xiProblems();
  const pick = (slot) => {
    // a player picked in the squad list (or its menu's "Yer değiştir") goes to the tapped slot
    if (sqUi.sel != null) { applyOp({ kind: 'slot', pid: sqUi.sel, slot }); return; }
    ui.slot = ui.slot === slot ? null : slot; ui.panel = ui.slot ? 'pl' : 'ti'; ipui.tab = null; ipui.open = null; refresh();
    // one column (phone, narrow tablet): the role picker sits under the pitch and the bench, out of sight; bring it up
    if (ui.slot && matchMedia('(max-width:1180px)').matches) setTimeout(() => document.querySelector('.fmt-ts__r')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 60); };
  const drop = (slot, d) => {
    if (d.from && ipui.phase === 'ip' && d.from !== slot) return swapIp(n, d.from, slot);
    if (d.pid != null) applyOp({ kind: 'slot', pid: d.pid, slot });
  };
  const move = (from, to) => { const r = act.moveSlot(from, to); if (!r?.ok) { toast(r?.msg || 'Taşınamadı', { tone: 'warn' }); return; } ui.slot = null; ui.panel = 'ti'; toast(`${r.msg}. Oyuncu yeni mevkisinin varsayılan rolünü aldı.`); refresh(); };
  const piMeta = (slotIdx) => (k, v) => { const defs = slotDefs(); const m = playerMeta(defs[slotIdx].g, tac().slots[slotIdx].role).find((x) => x.id === k); const val = m?.values.find((x) => String(x.v) === String(v)); return m ? `${m.label}: ${val?.l ?? v}` : null; };
  const si = ui.slot ? n.slots.findIndex((u) => u.slot === ui.slot) : -1;
  if (ui.slot && si < 0) ui.slot = null;
  const board = dress(ipPitch(n, { slot: ui.slot, onPick: pick, onDrop: drop, edit: !!ui.edit, onMove: move, problems: new Map(probs.map((x) => [x.slot, x])) }), n);
  const left = h('section', { class: 'fmt-ts__l k-pn', 'aria-label': 'Saha' },
    h('div', { class: 'fmt-ts__tools' }, phaseToggle(setPhase),
      act.moveSlot ? btn(ui.edit ? 'Düzenlemeyi bitir' : 'Mevkileri düzenle', { kind: ui.edit ? 'pri' : 'ghost', size: 's', icon: ui.edit ? 'check' : 'tactic', onClick: () => { ui.edit = !ui.edit; if (ui.edit && ipui.phase !== 'oop') ipui.phase = 'oop'; refresh(); } }) : null),
    ui.edit ? h('p', { class: 't-s fmt-hint' }, 'Bir oyuncuyu boş noktaya sürükle ya da önce oyuncuya, sonra boş noktaya dokun. Dörtlüyü üçlüye çevirmek için bir beki orta sahaya taşı.') : null,
    h('div', { class: 'fmt-ts__pitch' }, board),
    boardKey(board),
    ipui.phase === 'tr' ? gfoot(n) : validator(n, ls, { compact: true }));
  const right = si >= 0
    ? rolePicker(n, ui.slot, { onClose: () => { ui.slot = null; ui.panel = 'ti'; refresh(); }, piTags: (ph) => piTags(n, si, ph, piMeta(si)) })
    : squadList({ n, D: defsOf(n), probs: new Map(probs.map((x) => [x.slot, x])), pick, slotAbbr, slotName, roleShort, plain, fitRow });
  // a new manager (blank setup, no one picked yet) is invited to the tactic-creation wizard
  const blank = tac().slots.every((s) => s.pid == null);
  const invite = blank ? h('div', { class: 'fmt-invite k-pn' }, h('div', null, h('b', null, 'Taktiğin henüz yok'), h('p', { class: 'mu t-s' }, 'Kadroyu birlikte inceleyelim: güçlü ve zayıf bölgeleri, bu oyunculara uyan oyun tarzını ve dizilişi seç; yardımcın ilk 11\'i nedenleriyle kursun.')),
    btn('Taktik kur', { kind: 'pri', icon: 'tactic', onClick: openWizard })) : null;
  return h('div', { class: 'fmt' }, strip('ts'), invite, h('div', { class: 'fmt-ts' }, left, h('div', { class: 'fmt-ts__r' }, right)));
}

// ------------------------------------------------------------------ Takım talimatları
/** Overview groups per phase (instruction ids from the metadata; anything new lands in the first group). */
const TI_GROUPS = {
  poss: [['Genel', ['mentality', 'tempo', 'creative', 'waste']], ['Oyun kurma', ['playOut', 'gkDist', 'distTo', 'direct', 'passStyle']], ['İlerleme', ['width', 'focus', 'overlapL', 'overlapR', 'dribble']], ['Son üçlük', ['cross', 'crossType', 'earlyCross', 'workBox', 'shoot']]],
  trans: [['Top kazanınca', ['counter', 'gkSpeed']], ['Top kaybedince', ['cpress']], ['Skoru korurken', ['waste']]],
  def: [['Blok ve hatlar', ['engage', 'line', 'stepUp', 'trap', 'dwidth']], ['Baskı', ['press', 'trigger', 'preventShort', 'force']], ['Markaj ve müdahale', ['marking', 'tightMark', 'tackle']]],
};
/** Pitch band (0 top = attacking third) an in-possession instruction is about. */
const BAND_OF = { cross: 0, crossType: 0, earlyCross: 0, workBox: 0, shoot: 0, tempo: 1, creative: 1, dribble: 1, width: 1, focus: 1, overlapL: 1, overlapR: 1, direct: 2, passStyle: 2, playOut: 2, gkDist: 2, distTo: 2 };
function tiGroups(group) {
  const items = teamMeta().filter((m) => m.group === group); const byId = new Map(items.map((m) => [m.id, m]));
  const gs = (TI_GROUPS[group] || [['Talimatlar', []]]).map(([l, ids]) => [l, ids.map((id) => byId.get(id)).filter(Boolean)]);
  const used = new Set(gs.flatMap(([, l]) => l.map((m) => m.id)));
  const extra = items.filter((m) => !used.has(m.id)); if (extra.length) gs[0][1].push(...extra);
  return gs.filter(([, l]) => l.length);
}
/** Pitch with the XI at this phase's shape (moves with the instructions), role tag + name, and the zone bands. */
function tiPitch(group) {
  const n = v2(); const t = tac(); const sh = shapeOf(); const pts = group === 'def' ? sh.outP : sh.inP; const ph = group === 'def' ? 'oop' : 'ip';
  const labels = group === 'def' ? ['Önde pres', 'Ortada pres', 'Derinde pres'] : ['Son üçlük', 'İlerleme', 'Oyun kurma'];
  const hot = group === 'def' ? (ui.tiOpen === 'preventShort' ? 0 : 3 - (t.engage ?? 2)) : (BAND_OF[ui.tiOpen] ?? -1);
  const cb = pts.filter((p) => p.g === 'CB' || p.g === 'FB'); const lineY = cb.length ? cb.reduce((a, p) => a + p.y, 0) / cb.length : null;
  return h('div', { class: ['tc-pitch', 'on-pitch', 'fmt-tp', `is-${group}`], 'aria-label': `${PHASE_TAB[group]}: oyuncuların yerleşimi` }, pitchSvg({ fit: 'none' }),
    labels.map((l, k) => h('div', { class: ['fmt-tp__band', k === hot && 'is-hot'], style: { position: 'absolute', left: '0', right: '0', top: `${k * 33.333}%`, height: '33.333%' } }, h('small', null, l))),
    group === 'def' && lineY != null ? h('div', { class: ['fmt-tp__line', ['line', 'stepUp', 'trap'].includes(ui.tiOpen) && 'is-hot'], style: { position: 'absolute', left: '6%', right: '6%', top: `${lineY}%` } }, h('small', null, 'Savunma çizgisi')) : null,
    pts.map((pt, i) => { const u = n.slots[i]; if (!u) return null; const p = u.pid ? sel.player(u.pid) : null; const id = u[ph];
      return h('span', { class: ['fmt-tb', pt.g === 'GK' && 'is-gk'], style: { position: 'absolute', transform: 'translate(-50%,-50%)', 'max-width': '26%', overflow: 'hidden', 'text-overflow': 'ellipsis', left: `${Math.max(13, Math.min(87, pt.x))}%`, top: `${pt.y}%` } },
        h('b', { class: 'fmt-tb__r', 'data-tip': roleOf2(ph, id)?.name || '' }, roleShort(ph, id)), h('small', { class: 'fmt-tb__n' }, p ? lastName(p.name) : 'Boş')); }));
}
/** After a change re-renders the screen, put focus back on the chosen control (else it falls to the page body). */
const refocus = (q) => setTimeout(() => /** @type {HTMLElement|null} */ (document.querySelector(q))?.focus({ preventScroll: true }), 0);
/** Open card: every value with what it gains and costs, the chosen one lit. */
function tiOptions(m, cur, dg) {
  return h('div', { class: 'fmt-opt', id: `fmt-opt-${m.id}`, role: 'region', 'aria-label': `${m.label} seçenekleri` },
    h('header', { class: 'fmt-opt__h' }, h('div', null, h('h3', null, m.label), m.hint ? h('small', null, m.hint) : null),
      btn(null, { kind: 'ghost', size: 's', icon: 'x', title: 'Kapat', onClick: () => { ui.tiOpen = null; refresh(); } })),
    h('div', { class: 'fmt-opt__v', role: 'radiogroup', 'aria-label': m.label }, m.values.map((x) => { const on = x.v === cur;
      return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: ['fmt-ov8', on && 'is-on'], onclick: () => { if (!on) { act.setTactics({ [m.id]: x.v }); toast(`${m.label}: ${x.l}`); refocus(`#fmt-opt-${m.id} .fmt-ov8.is-on`); } } },
        h('b', null, x.l), x.plus ? h('small', { class: 'fmt-ov8__p' }, `+ ${x.plus}`) : null, x.minus ? h('small', { class: 'fmt-ov8__m' }, `− ${x.minus}`) : null, !x.plus && !x.minus ? h('small', { class: 'mu' }, 'Varsayılan ayar') : null); })),
    dg?.text ? h('p', { class: 'fmt-opt__d' }, dg.text) : null);
}
/** Instruction id → familiarity area it trains (career/familiarity AREA keys) and the areas each phase leans on. */
const FAM_OF = { mentality: 'mentality', creative: 'mentality', direct: 'passing', passStyle: 'passing', tempo: 'tempo', gkSpeed: 'transition', width: 'shapeIn', overlapL: 'shapeIn', overlapR: 'shapeIn',
  dwidth: 'shapeOut', marking: 'shapeOut', force: 'shapeOut', tightMark: 'shapeOut', press: 'press', trigger: 'press', tackle: 'press', preventShort: 'press', engage: 'engage', line: 'line', trap: 'line', stepUp: 'line',
  gkDist: 'buildup', playOut: 'buildup', distTo: 'buildup', focus: 'chances', cross: 'chances', crossType: 'chances', shoot: 'chances', dribble: 'chances', workBox: 'chances', earlyCross: 'chances', counter: 'transition', cpress: 'transition', waste: 'tempo' };
const FAM_PHASE = { poss: ['mentality', 'passing', 'tempo', 'shapeIn', 'buildup', 'chances'], trans: ['transition', 'tempo'], def: ['shapeOut', 'press', 'engage', 'line'] };
const famTone = (v) => (v >= 65 ? 'acc' : v >= 50 ? 'mid' : v >= 35 ? 'warn' : 'neg');
function famAreas() { try { return Object.fromEntries(famData().areas.map((a) => [a.id, a])); } catch (e) { return {}; } }
/** "Bu fazda uyum": the phase's areas with bars, the weakest named, and the way to training. */
function famPanel(group, FA) {
  const list = (FAM_PHASE[group] || []).map((id) => FA[id]).filter(Boolean); if (!list.length) return null;
  const weak = list.filter((a) => a.v < 50).sort((a, b) => a.v - b.v);
  return h('section', { class: 'fmt-fam k-pn', 'aria-label': 'Bu fazda taktik uyumu' },
    h('header', { class: 'fmt-ov__h' }, h('h2', { class: 't-h' }, 'Uyum'), h('small', { class: 'mu' }, 'Oyuncular bu talimatları ne kadar biliyor')),
    h('ul', { class: 'fmt-fam__l' }, list.map((a) => h('li', null, h('span', null, a.l), h('i', { class: ['fam-bar', `is-${famTone(a.v)}`], style: { '--w': `${a.v}%` } }), h('b', { class: 'num' }, `%${a.v}`)))),
    h('p', { class: 't-s mu' }, weak.length ? `${weak.map((a) => a.l.toLocaleLowerCase('tr')).join(', ')} henüz oturmadı: bu alanda değişiklik yaptıkça uyum düşer, antrenman ve maçlarla yükselir.` : 'Takım bu fazın talimatlarını biliyor. Büyük değişiklikler uyumu bir süre düşürür.'),
    h('div', { class: 'fmt-fam__a' }, btn('Antrenmanda çalış', { kind: 'sec', size: 's', icon: 'right', href: '#/antrenman' }), btn('Ayrıntılar', { kind: 'ghost', size: 's', onClick: openFamiliarity })));
}
function talimat(group) {
  const gs = tiGroups(group); const items = gs.flatMap(([, l]) => l);
  if (ui.tiOpen && !items.some((m) => m.id === ui.tiOpen)) ui.tiOpen = null;
  const open = (id) => { ui.tiOpen = id; refresh(); };
  const changed = items.filter((m) => !tiDef(m)).length; const FA = famAreas();
  const cards = items.flatMap((m) => { const { cur, v } = tiVal(m); const on = ui.tiOpen === m.id; const dg = cardDiagram(m.id, cur); const fa = FA[FAM_OF[m.id]];
    const card = h('button', { type: 'button', class: ['fmt-card', on && 'is-open', !(v.plus || v.minus) && 'is-def'], 'aria-expanded': String(on), 'aria-controls': on ? `fmt-opt-${m.id}` : null, onclick: () => open(on ? null : m.id), 'data-tip': dg.text || null },
      h('span', { class: 'fmt-card__t' }, m.label, fa ? h('i', { class: ['fmt-card__f', `is-${famTone(fa.v)}`], 'aria-label': `${fa.l} uyumu yüzde ${fa.v}` }) : null), h('span', { class: 'fmt-card__g' }, dg.svg), h('b', { class: 'fmt-card__v' }, v.l),
      v.plus || v.minus ? h('span', { class: 'fmt-card__fx' }, v.plus ? h('small', { class: 'is-up' }, `+ ${v.plus}`) : null, v.minus ? h('small', { class: 'is-down' }, `− ${v.minus}`) : null) : null);
    return on ? [card, tiOptions(m, cur, dg)] : [card]; });
  return h('div', { class: 'fmt' }, strip('ti'),
    h('div', { class: 'fmt-ti' },
      h('section', { class: 'fmt-ti__p k-pn', 'aria-label': 'Saha' },
        h('nav', { class: 'fmt-ph', 'aria-label': 'Faz' }, ['poss', 'trans', 'def'].map((g) => h('a', { href: PHASE_HREF[g], class: g === group ? 'is-on' : '', 'aria-current': g === group ? 'page' : null }, PHASE_TAB[g]))),
        tiPitch(group)),
      h('section', { class: 'fmt-ti__c k-pn', 'aria-label': 'Talimatlar' },
        h('header', { class: 'fmt-ti__h' }, h('h2', { class: 't-h' }, 'Talimatlar'), h('span', null, PHASE_TAB[group]), h('small', { class: 'mu' }, `${items.length} talimat, ${changed} tanesi varsayılandan farklı`)),
        h('div', { class: 'fmt-cards' }, cards)),
      h('aside', { class: 'fmt-ti__o' },
        h('section', { class: 'fmt-ov k-pn', 'aria-label': 'Genel bakış' }, h('header', { class: 'fmt-ov__h' }, h('h2', { class: 't-h' }, 'Genel bakış'), h('small', { class: 'mu' }, PHASE_TAB[group])),
          gs.map(([l, list]) => h('section', { class: 'fmt-ov__g' }, h('h3', null, l), h('ul', null, list.map((m) => { const { v } = tiVal(m);
            return h('li', null, h('button', { type: 'button', class: [ui.tiOpen === m.id && 'is-on', !(v.plus || v.minus) && 'is-def'], onclick: () => open(ui.tiOpen === m.id ? null : m.id) }, h('span', null, m.label), h('b', null, v.l))); }))))),
        famPanel(group, FA), assistantNote())));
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
        h('div', { class: 'k-pn__b' }, p ? h('div', { class: 'tc-pp__a' }, h('span', { class: 'tc-pp__k' }, h('small', null, `${role?.name} için kritik`), attrStrip(p, roleKeys(d.g, s.role, 6))), h('span', { class: 'tc-pp__c' }, h('small', null, 'Rol uyumu'), fitStars(sel.roleRating(p.id, d.g, s.role), { v: sel.roleStars?.(p.id, d.g, s.role) }))) : null,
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
/** The assistant's opposition instruction for one opponent player (by his strongest threat), or null. */
/** Positions whose passers count as the opponent's playmakers (oiSuggest). */
const OI_PLAYMAKER = ['DM', 'MC', 'ML', 'MR', 'AMC', 'AML', 'AMR'];
export function oiSuggest(p) {
  const a = (k) => atV(p, k); const g = p.pos?.[0] || '';
  if (g === 'GK') return null;
  if (['ST', 'AMC', 'AML', 'AMR'].includes(g) && a('fin') >= 14) return { k: 'tight', v: 1, why: tl('golcü, bitiricilik {n}', 'a goalscorer, finishing {n}', { n: Math.round(a('fin')) }) };
  if (!['DC'].includes(g) && a('dri') >= 14 && a('pac') >= 13) return { k: 'tackle', v: -1, why: tl('çalımcı ve hızlı (dribling {n}): ayakta kalalım, faule gitmeyelim', 'a quick dribbler (dribbling {n}): stay on our feet, no fouls', { n: Math.round(a('dri')) }) };
  // only a midfielder or a no. 10 is pressed as a playmaker: a ball-playing centre-back is left to the block
  if (OI_PLAYMAKER.includes(g) && Math.max(a('vis'), a('pas')) >= 15) return { k: 'press', v: 1, why: tl('oyun kurucu (pas {n}): topu rahat almasın', 'a playmaker (passing {n}): do not let him receive the ball freely', { n: Math.round(Math.max(a('vis'), a('pas'))) }) };
  if (['DL', 'DR', 'WBL', 'WBR', 'ML', 'MR'].includes(g) && a('cro') >= 14) return { k: 'foot', v: 1, why: tl('ortacı (orta {n}): zayıf ayağına zorlayalım', 'a crosser (crossing {n}): force him onto his weaker foot', { n: Math.round(a('cro')) }) };
  if (g === 'ST' && a('hea') >= 15) return { k: 'tight', v: 1, why: tl('hava topunda güçlü (kafa {n})', 'strong in the air (heading {n})', { n: Math.round(a('hea')) }) };
  return null;
}
/** Plans ranked for our squad, cached per squad (planFits rates every player in every slot of every plan). */
let vsCache = { key: null, plans: [] };
/**
 * "Dizilişine karşı": the opponent's likely formation, how our current shape answers it (the same rules as the
 * wizard's formation step, game/tactic-plan.js vsFormation) and, when another plan this squad plays well answers it
 * better, that plan with one button to set it up.
 */
function oppShapePanel(opp, fid = null) {
  let r = null; try { r = sel.oppTactics(opp.id, fid); } catch (e) { r = null; }
  const of = r?.formation || opp.tactics?.formation; if (!of) return null;
  const t = tac(); const curF = t.formation;
  const now = vsFormation(of, [{ id: 'cur', oop: curF, fit: 100 }])?.byId.cur; if (!now) return null;
  const ps = sel.squad(); const key = ps.map((p) => `${p.id}${p.inj ? 'i' : ''}${p.ban ? 'b' : ''}`).join(',');
  if (vsCache.key !== key) vsCache = { key, plans: planFits(ps) };
  const vf = vsFormation(of, vsCache.plans); const P = vf?.pick ? vsCache.plans.find((x) => x.id === vf.pick) : null;
  const better = P && vf.byId[P.id].score > now.score && P.oop !== curF;
  const tone = now.score > 0 ? 'acc' : now.score < 0 ? 'warn' : 'mid';
  return panel('Dizilişine karşı', { sub: `${opp.short || opp.name} muhtemelen ${of} oynayacak: ${vf?.read || ''}` },
    h('div', { class: 'op-vs' },
      h('div', { class: ['op-vs__now', `is-${tone}`] }, h('small', null, `Bizim dizilişimiz, ${curF}`),
        h('b', null, now.score > 0 ? 'Bu dizilişe karşı avantajlı' : now.score < 0 ? 'Bu dizilişe karşı dezavantajlı' : 'Bu dizilişe karşı dengede'),
        now.why.length ? h('ul', null, now.why.map((w) => h('li', null, w))) : null),
      better ? h('div', { class: 'op-vs__alt' }, h('small', null, 'Yardımcının önerisi'),
        h('b', null, `${P.name} (${P.oop}${P.ip !== P.oop ? `, top bizde ${P.ip}` : ''})`),
        h('ul', null, vf.byId[P.id].why.map((w) => h('li', null, w))),
        h('p', { class: 'mu t-s' }, `Bu kadroyla ilk 11 gücü %${P.fit}. Yeni diziliş taktik uyumunu bir süre düşürür.`),
        btn('Bu planı kur', { kind: 'sec', size: 's', icon: 'tactic', onClick: () => { applyPreset(P.id); toast(`${P.name} planı kuruldu; oyuncular yerinde kaldı`); refresh(); } }))
        : h('div', { class: 'op-vs__alt' }, h('small', null, 'Yardımcının önerisi'), h('p', { class: 't-s' }, now.score >= 0 ? 'Dizilişini koru; kadroya uyan planlar arasında bundan iyi bir cevap yok.' : 'Kadroya uyan planlar arasında belirgin şekilde daha iyi bir cevap yok; talimatlarla dengele.'))));
}
/** Opponent's likely XI on a pitch (the AI's tactic for this fixture), with each player's threat. */
function oppXIBoard(opp, fid = null) {
  let r = null; try { r = sel.oppTactics(opp.id, fid); } catch (e) { r = null; } if (!r || !r.slots?.length) return null;
  const defs = sel.formation(r.formation) || [];
  return panel('Muhtemel ilk 11', { sub: `${r.formation} · ${styleOf({ style: r.style }) || 'Dengeli'}` },
    h('div', { class: ['tc-pitch', 'on-pitch', 'op-xi'], role: 'img', 'aria-label': `${opp.name} muhtemel ilk 11, ${r.formation}` }, pitchSvg({ fit: 'none' }),
      r.slots.map((x, i) => { const d = defs[i]; if (!d) return null; const p = x.pid ? sel.player(x.pid) : null; const known = p && p.kn >= 25; const sg = known ? oiSuggest(p) : null;
        const pos = xy(d);
        return h('a', { class: ['op-xi__d', sg && 'is-threat'], href: p ? `#/oyuncu/${p.id}` : null, style: { left: pos.left, top: `${100 - parseFloat(pos.top)}%` }, 'data-tip': sg ? `${x.name}: ${sg.why}` : x.name || '' },
          h('i', null, x.pos ? POS[x.pos]?.[0] || x.pos : '?'), h('small', null, x.name ? lastName(x.name) : '–')); })));
}
/** Phone rows the user opened (kept across refreshes so a change does not fold the row away). */
const oiOpen = new Set();
/**
 * The four selects of a row. On a phone they fold under one line ("Talimat ver" / "Talimatlar, 2 ayarlı") so eleven
 * players fit the screen; wider screens show them inline.
 */
function oiControls(ctl, p, nSet) {
  if (!matchMedia('(max-width:760px)').matches) return ctl;
  const d = h('details', { class: ['tc-oi__d', nSet && 'is-set'], open: oiOpen.has(p.id) ? '' : null, ontoggle: (e) => { if (e.currentTarget.open) oiOpen.add(p.id); else oiOpen.delete(p.id); } },
    h('summary', null, h('span', null, nSet ? `Talimatlar, ${nSet} ayarlı` : 'Talimat ver'), icon('down', { size: 14 })), ctl);
  return d;
}
function oppInstrPanel(opp, ps) {
  const meta = oppMeta(); oiFresh(opp.id); const oi = oiGet(opp.id);
  const list = ps.filter((p) => p.kn >= 25).slice(0, 11);
  const sug = list.map((p) => ({ p, s: oiSuggest(p) })).filter((x) => x.s && oi[x.p.id]?.[x.s.k] !== x.s.v);
  const valL = (k, v) => meta.find((m) => m.id === k)?.values.find((x) => x.v === v);
  return panel('Rakibe özel talimatlar', { cls: 'k-span2', sub: 'Maçta oyuncunun oynadığı mevkiye uygulanır (ör. tüm stoperler)' }, delegBar(['opposition']),
    sug.length ? h('div', { class: 'tc-oi__all' }, h('p', { class: 't-s' }, `Yardımcın ${sug.length} oyuncu için talimat öneriyor.`), btn('Önerilerin hepsini uygula', { kind: 'sec', size: 's', icon: 'check', onClick: () => { for (const x of sug) oiSet(opp.id, x.p.id, x.s.k, x.s.v); toast(`${sug.length} rakip oyuncuya talimat verildi`); refresh(); } })) : null,
    list.length ? h('div', { class: 'tc-oi' }, list.map((p) => { const sg = oiSuggest(p); const sgOn = sg && oi[p.id]?.[sg.k] === sg.v; const set = Object.entries(oi[p.id] || {}).map(([k, v]) => valL(k, v)).filter((x) => x && (x.plus || x.minus));
      return h('div', { class: ['tc-oi__r', oi[p.id] && 'is-set'] },
      h('div', { class: 'tc-oi__w' }, h('a', { href: `#/oyuncu/${p.id}`, class: 'tc-oi__p' }, face(p, opp, 34), h('span', { class: 'ell' }, h('b', null, p.name), h('small', null, posChip(p.pos[0], { dim: true }), `${p.age} yaş`)), ovr(p, { size: 's' })),
        sg ? h('div', { class: ['tc-oi__s', sgOn && 'is-on'] }, h('small', null, `${sgOn ? '✓ ' : 'Öneri: '}${valL(sg.k, sg.v)?.l || ''}, ${sg.why}`), sgOn ? null : btn('Uygula', { kind: 'ghost', size: 's', onClick: () => { oiSet(opp.id, p.id, sg.k, sg.v); refresh(); } })) : null,
        set.length ? h('div', { class: 'tc-oi__fx' }, set.map((x) => h('small', null, x.plus ? h('span', { class: 'is-up' }, `+ ${x.plus}`) : null, x.minus ? h('span', { class: 'is-down' }, ` − ${x.minus}`) : null))) : null),
      oiControls(h('div', { class: 'tc-oi__c' }, meta.map((m) => h('label', { class: 'tc-oi__f' }, h('small', null, m.label), select(m.values.map((x) => ({ v: String(x.v), l: x.l })), String(oi[p.id]?.[m.id] ?? (m.values.find((x) => x.v === 0 || x.v === false || x.v === 'mixed') ?? m.values.find((x) => !x.plus) ?? m.values[0]).v), (v) => { oiOpen.add(p.id); oiSet(opp.id, p.id, m.id, isNaN(+v) ? v : +v); }, { label: `${p.name}: ${m.label}` })))), p, set.length)); }))
      : empty('eye', 'Rakip oyuncularını tanımıyoruz', 'Gözlemci raporu gelince oyuncu bazlı talimat verebilirsin.'));
}
/** What each set-piece routine does on the pitch, what it needs from the XI, and where the ball goes (corner diagram). */
const SP_FX = {
  corner: {
    mixed: { d: 'Hedef her kornerde değişir; rakip hazırlanamaz.', plus: 'Okunması zor', minus: 'Belirgin bir silahı öne çıkarmaz', needs: ['hea', 'jum'], z: [[30, 16], [52, 22], [70, 16]] },
    near: { d: 'Top ön direğe sert gelir; koşan oyuncu kafayla yön değiştirir ya da arkaya uzatır.', plus: 'Kaleciye tepki süresi bırakmaz', minus: 'Hızlı ve cesur bir koşucu ister', needs: ['otb', 'bra', 'hea'], z: [[30, 14]] },
    far: { d: 'Top arka direğe asılır; uzun oyuncular kafayla kaleye ya da ortaya indirir.', plus: 'Uzun oyunculara temiz top', minus: 'Uzun uçuş, kaleci çıkabilir', needs: ['hea', 'jum', 'str'], z: [[72, 16]] },
    centre: { d: 'Top penaltı noktasına; en iyi hava topçumuz kalabalıkta vurur.', plus: 'Kaleye en tehlikeli bölge', minus: 'Alan markajı en çok burayı tutar', needs: ['hea', 'jum'], z: [[52, 26]] },
    short: { d: 'Yakındaki arkadaşa kısa pas, sonra orta ya da kombinasyon.', plus: 'Topu kaybetmeden açı değiştirir', minus: 'Kontra riski, hava topçusu yoksa iyi', needs: ['pas', 'cro', 'tec'], z: [[8, 8]] },
    edge: { d: 'Top ceza sahası dışındaki koşucuya; ilk vuruşla şut.', plus: 'Uzaktan şutörü kullanır', minus: 'Şut kaçarsa hemen kontra', needs: ['lon', 'tec'], z: [[52, 44]] },
  },
  fk: {
    auto: { d: 'Vurucu mesafeye ve açıya göre karar verir.' },
    direct: { d: 'Kaleye yakın her serbest vuruşta doğrudan şut.', plus: 'İyi bir vurucuyla gol kaynağı', minus: 'Kötü vurucuyla top boşa gider', needs: ['fk', 'tec'] },
    cross: { d: 'Top ceza sahasına havadan; kafa vuruşu aranır.', plus: 'Hava topçularını oyuna katar', minus: 'Kaleci ve stoperlerin işine yarayabilir', needs: ['cro', 'hea', 'jum'] },
    short: { d: 'Kısa pasla oyun yeniden kurulur.', plus: 'Topa sahip olmayı korur', minus: 'Tehlike yaratma şansı düşer', needs: ['pas', 'tec'] },
  },
  throw: {
    auto: { d: 'En yakın arkadaşa, oyunun akışına göre.' },
    short: { d: 'Ayağa kısa atış, topu tutarız.', plus: 'Top kaybı az', minus: 'Ceza sahasına tehdit yok', needs: ['pas'] },
    long: { d: 'Rakip yarı sahada taç ceza sahasına uzun atılır.', plus: 'Korner gibi bir fırsat', minus: 'Uzun atışlı oyuncu ve hava topçuları ister', needs: ['thr', 'hea', 'jum'] },
  },
};
const atV = (p, k) => { const v = p.at?.[k]; return Array.isArray(v) ? (v[0] + v[1]) / 2 : v || 0; };
/** XI strength for a routine: mean of each needed attribute over its best three players. */
function spScore(xiPs, needs) { if (!needs || !xiPs.length) return null; return needs.reduce((a, k) => a + xiPs.map((p) => atV(p, k)).sort((x, y) => y - x).slice(0, 3).reduce((b, v) => b + v, 0) / Math.min(3, xiPs.length), 0) / needs.length; }
function cornerSvg(zones) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); el.setAttribute('viewBox', '0 0 104 52'); el.setAttribute('class', 'tc-spd'); el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<rect x="1" y="1" width="102" height="50" rx="2" class="tc-spd__f"/><path d="M22 1V30H82V1M38 1V11H66V1" class="tc-spd__l"/><circle cx="52" cy="22" r=".9" class="tc-spd__s"/><path d="M45 1h14" class="tc-spd__g"/>'
    + zones.map(([x, y]) => `<path d="M3 3Q${(x + 3) / 2} ${Math.max(0, y - 16)} ${x} ${y}" class="tc-spd__b"/><circle cx="${x}" cy="${y}" r="6" class="tc-spd__z"/>`).join('') + '<circle cx="3" cy="3" r="1.8" class="tc-spd__k"/>';
  return el;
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
  const xiPs = xi.map((id) => sel.player(id)).filter(Boolean);
  const routine = (k, label, opts, d) => {
    const cur = t.routines?.[k] || opts[0].v; const FX = SP_FX[k] || {}; const fx = FX[cur];
    const scored = opts.map((o) => ({ v: o.v, s: spScore(xiPs, FX[o.v]?.needs) })).filter((x) => x.s != null).sort((a, b) => b.s - a.s); const top = scored[0];
    const o2 = opts.map((o) => ({ ...o, tip: FX[o.v]?.d || null, l: top && o.v === top.v ? `${o.l} ★` : o.l }));
    return h('div', { class: 'tc-ti' }, h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, label), h('small', null, d)), seg(o2, cur, (v) => guard('setpieces', () => act.setRoutine(k, v)), { label, size: 'wide' }),
      fx ? h('div', { class: ['tc-spx', fx.z && 'has-d'] }, fx.z ? cornerSvg(fx.z) : null, h('div', null, h('p', null, fx.d), fx.plus ? h('small', { class: 'is-up' }, `+ ${fx.plus}`) : null, fx.minus ? h('small', { class: 'is-down' }, `− ${fx.minus}`) : null,
        top ? h('small', { class: 'mu' }, `★ Kadromuza en uygun: ${opts.find((o) => o.v === top.v)?.l} (${(FX[top.v].needs || []).map((a) => ATTR[a]).join(', ').toLocaleLowerCase('tr')} güçlü)`) : null)) : null);
  };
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
        h('div', null, h('dt', null, 'Diziliş'), h('dd', null, (() => { try { return sel.oppTactics(opp.id, f.id)?.formation; } catch (e) { return null; } })() || opp.tactics?.formation || '4-4-2')), h('div', null, h('dt', null, 'Teknik direktör'), h('dd', null, mgr ? h('a', { href: `#/kulupler/${opp.id}`, class: 'op-ln', 'data-tip': `${mgr.name}: ${opp.name} profili` }, mgr.name) : '–')), h('div', null, h('dt', null, 'Oyun tarzı'), h('dd', null, styleOf(mgr) || 'Dengeli')))),
    h('div', { class: 'k-grid2 op-cols' }, h('div', { class: 'op-col' },
      panel('Zayıf ve güçlü yönleri', { sub: `Rapor güveni %${kn}` }, notes.length ? h('ul', { class: 'op-notes' }, notes.map(([tone, ti, tx, patch]) => h('li', { class: `is-${tone}` }, h('b', null, ti), h('p', null, tx), btn('Bunu uygula', { kind: 'ghost', size: 's', onClick: () => { act.setTactics(patch); toast('Talimat güncellendi'); } }))))
        : empty('scout', 'Belirgin bir açık bulunmadı', kn < 40 ? 'Rakip hakkında bilgimiz az. Analist ya da gözlemci göndererek raporu netleştirebilirsin.' : 'Dengeli bir takım. Kendi oyununa odaklan.', kn < 40 ? btn('Gözlemci gönder', { kind: 'sec', size: 's', onClick: () => { const r = act.scout({ kind: 'nextOpp', target: opp.id, clubId: opp.id }); toast(r?.msg || 'Gözlemci yola çıktı', { tone: r?.ok === false ? 'neg' : '' }); } }) : null)),
      oppXIBoard(opp, f.id)), h('div', { class: 'op-col' },
      panel('Dikkat edilecek oyuncular', { flush: true }, known.length ? h('ul', { class: 'op-key' }, known.slice(0, 5).map((p) => h('li', null, h('a', { href: `#/oyuncu/${p.id}` }, face(p, opp, 36), h('span', { class: 'grow ell' }, h('b', null, p.name), h('small', null, `${p.age} yaş, ${p.stats.g} gol`)), posChip(p.pos[0]), ovr(p)))))
        : h('div', { class: 'k-pn__b' }, empty('eye', 'Oyuncuları tanımıyoruz', 'Gözlemci raporu gelince en tehlikeli oyuncular burada listelenir.'))),
      oppShapePanel(opp, f.id))),
    h('div', { class: 'op-col op-col--full' }, oppInstrPanel(opp, ps),
      panel('Kadrosu', { flush: true, sub: `${ps.length} oyuncu; bir isme dokun, profili açılır` }, h('div', { class: 'op-sq' }, [['gk', 'Kaleciler'], ['def', 'Savunma'], ['mid', 'Orta saha'], ['att', 'Hücum']].map(([k, l]) => {
        const list = ps.filter((p) => lineOf(p) === k); if (!list.length) return null;
        return h('div', null, h('h3', { class: 't-s mu' }, l), h('ul', null, list.map((p) => h('li', null, posChip(p.pos[0]), h('a', { href: `#/oyuncu/${p.id}`, class: 'op-ln grow' }, p.name),
          p.kn < 25 ? h('small', { class: 'mu' }, 'tanımıyoruz') : h('small', { class: 'mu num' }, `${p.stats.apps || 0} maç${p.stats.g ? `, ${p.stats.g} gol` : ''}`), ovr(p)))));
      })))));
}

register({ id: 'tactics', path: 'taktik', section: 'tactics', title: 'Taktik', onboarding: 'tactics', render: tacticsMain });
register({ id: 'tactics-poss', path: 'taktik/hucum', section: 'tactics', title: 'Takım talimatları', render: () => talimat('poss') });
register({ id: 'tactics-ti', path: 'taktik/talimat', section: 'tactics', title: 'Takım talimatları', render: () => talimat('poss') });
register({ id: 'tactics-trans', path: 'taktik/gecis', section: 'tactics', title: 'Geçişler', render: () => talimat('trans') });
register({ id: 'tactics-def', path: 'taktik/savunma', section: 'tactics', title: 'Top rakipteyken', render: () => talimat('def') });
register({ id: 'tactics-pi', path: 'taktik/oyuncu', section: 'tactics', title: 'Oyuncu talimatları', render: playerInstr });
register({ id: 'tactics-sp', path: 'taktik/duran', section: 'tactics', title: 'Duran toplar', render: setPieces });
register({ id: 'tactics-opp', path: 'taktik/rakip', section: 'tactics', title: 'Rakip', render: opposition });
register({ id: 'tactics-an', path: 'taktik/analiz', section: 'tactics', title: 'Analiz', render: analysis });
register({ id: 'tactics-saved', path: 'taktik/kayitli', section: 'tactics', title: 'Kayıtlı taktikler', render: saved });

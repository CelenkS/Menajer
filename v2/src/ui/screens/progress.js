// Training progress: team area trends, top improvers and decliners, and a per-player attribute history.
// Uses sel.trainingProgress() / sel.playerProgress(pid) (T4) when the port offers them. Until then the UI keeps its own
// weekly snapshots of the user's squad attributes in this career's local storage, so the history is real but starts
// on the day the screen was first used.
import { h, face, ovr, posChip, panel, empty, seg, attr } from '../ds/ui.js';
import { s } from '../ds/dom.js';
import { fmt, ATTR, ATTR3, GROUPS, keysFor } from '../ds/football.js';
import { sel } from '../port.js';
import { go, refresh } from '../router.js';

const AREAS = [
  { id: 'att', l: 'Hücum', a: ['fin', 'otb', 'cmp', 'lon', 'dri'] }, { id: 'tec', l: 'Teknik', a: ['pas', 'fir', 'tec', 'cro', 'vis'] },
  { id: 'def', l: 'Savunma', a: ['tck', 'mar', 'pos', 'hea', 'ant'] }, { id: 'phy', l: 'Fiziksel', a: ['pac', 'acc', 'sta', 'str', 'agi'] },
  { id: 'men', l: 'Zihinsel', a: ['dec', 'con', 'wor', 'det', 'tea'] }, { id: 'gk', l: 'Kalecilik', a: ['ref', 'han', 'one', 'aer', 'cmd'], gk: true },
];
const key = () => `menajer2_prog_${sel.me().person.id}_${sel.me().club.id}`;
const num = (v) => (Array.isArray(v) ? (v[0] + v[1]) / 2 : v);
/** @returns {{date:string, at:Record<string,Record<string,number>>}[]} */
function snaps() { try { return JSON.parse(localStorage.getItem(key()) || '[]'); } catch { return []; } }
/** Take a weekly snapshot of the squad's attributes (cheap; once a week at most). */
export function recordProgress() {
  if (!sel.me?.()?.club) return; // attribute-area trends always come from these snapshots; movers prefer the port
  const list = snaps(); const d = sel.date(); const last = list[list.length - 1];
  if (last && fmt.diff(last.date, d) < 7) return;
  const at = {}; for (const p of sel.squad(sel.me().club.id)) { const o = {}; for (const k in p.at) { const v = num(p.at[k]); if (v != null) o[k] = Math.round(v); } at[p.id] = o; }
  list.push({ date: d, at }); while (list.length > 30) list.shift();
  try { localStorage.setItem(key(), JSON.stringify(list)); } catch { /* storage full: keep the newest in memory only */ }
}
/** Team progress: {areas:[{id,l,series:[{date,v}]}], movers:[{pid, delta, ch:{k:+n}}], since} */
export function teamProgress(weeks = 8) {
  const port = sel.trainingProgress?.(weeks >= 26 ? 'season' : `${weeks}w`);
  recordProgress();
  const pm = port && (port.players || []).filter((x) => x.sum || x.ca?.d).map((x) => ({ pid: x.pid, delta: x.sum, ch: x.deltas || {} }));
  const list = snaps(); if (!list.length) return { areas: [], movers: [], since: null };
  const squad = sel.squad(sel.me().club.id); const ids = new Set(squad.map((p) => String(p.id)));
  const areas = AREAS.map((A) => ({ id: A.id, l: A.l, series: list.map((sn) => { const vals = []; for (const id in sn.at) { if (!ids.has(id)) continue; const p = squad.find((q) => String(q.id) === id); if (!p || (A.gk ? p.pos[0] !== 'GK' : p.pos[0] === 'GK')) continue; for (const k of A.a) if (sn.at[id][k] != null) vals.push(sn.at[id][k]); } return { date: sn.date, v: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null }; }).filter((x) => x.v != null) }));
  const base = list[Math.max(0, list.length - 1 - weeks)];
  const movers = squad.map((p) => { const a = base.at[p.id]; if (!a) return null; const ch = {}; let delta = 0; for (const k in p.at) { const v = num(p.at[k]); if (v == null || a[k] == null) continue; const d = Math.round(v) - a[k]; if (d) { ch[k] = d; delta += d; } } return { pid: p.id, delta, ch }; }).filter((x) => x && Object.keys(x.ch).length);
  return { areas, movers: pm || movers, since: port?.from || base.date };
}
/** Attribute history for one player: [{date, at}] (port, else the squad snapshots). */
export function playerHistory(pid) {
  const port = sel.playerProgress?.(pid);
  if (port?.weeks?.length) return port.weeks.map((date, i) => ({ date, at: Object.fromEntries(Object.entries(port.attrs || {}).map(([k, a]) => [k, a[i]])) }));
  if (Array.isArray(port)) return port;
  return snaps().filter((sn) => sn.at[pid]).map((sn) => ({ date: sn.date, at: sn.at[pid] }));
}

const deltaChip = (k, d) => h('span', { class: ['pg-d', d > 0 ? 'is-up' : 'is-down'], 'data-tip': ATTR[k] }, h('small', null, ATTR3[k] || k), h('b', { class: 'num' }, d > 0 ? `+${d}` : `−${-d}`));
function lineChart(series, o = {}) {
  const W = o.w || 320, H = o.h || 90; const pts = series.filter((x) => x.v != null); if (pts.length < 2) return null;
  const vs = pts.map((p) => p.v); const lo = Math.floor(Math.min(...vs) - 0.5), hi = Math.ceil(Math.max(...vs) + 0.5);
  const x = (i) => 6 + i * (W - 12) / (pts.length - 1); const y = (v) => H - 6 - ((v - lo) / Math.max(0.5, hi - lo)) * (H - 12);
  return s('svg', { class: 'pg-line', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${o.label || ''}: ${fmt.dec(vs[0], 1)} → ${fmt.dec(vs[vs.length - 1], 1)}` },
    s('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' '), class: vs[vs.length - 1] >= vs[0] ? 'is-up' : 'is-down' }),
    ...pts.map((p, i) => s('circle', { cx: x(i), cy: y(p.v), r: 2.5 })));
}
const ui = { weeks: 8 };
/** The training "Gelişim" tab. */
export function progressScreen() {
  const P = teamProgress(ui.weeks);
  const up = P.movers.slice().sort((a, b) => b.delta - a.delta).filter((x) => x.delta > 0).slice(0, 8);
  const down = P.movers.slice().sort((a, b) => a.delta - b.delta).filter((x) => x.delta < 0).slice(0, 8);
  const mover = (m) => { const p = sel.player(m.pid); if (!p) return null; const ch = Object.entries(m.ch || m.changes || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5);
    return h('li', null, h('a', { href: `#/oyuncu/${p.id}`, class: 'pg-m' }, face(p, p.club, 36), h('span', { class: 'ell' }, h('b', null, p.name), h('small', null, posChip(p.pos[0], { dim: true }), `${p.age} yaş`)), ovr(p, { size: 's' })),
      h('span', { class: 'pg-ch' }, ch.map(([k, d]) => deltaChip(k, d))), h('b', { class: ['pg-sum', 'num', m.delta > 0 ? 'acc' : 'neg'] }, m.delta > 0 ? `+${m.delta}` : `−${-m.delta}`)); };
  const since = P.since ? `${fmt.dm(P.since)} tarihinden bu yana` : '';
  return h('div', { class: 'pg' },
    h('div', { class: 'pg-bar' }, seg([{ v: 4, l: 'Son 4 hafta' }, { v: 8, l: 'Son 8 hafta' }, { v: 26, l: 'Sezon' }], ui.weeks, (v) => { ui.weeks = v; refresh(); }, { label: 'Dönem' }), since && h('span', { class: 't-s mu' }, since)),
    panel('Alan eğilimleri', { sub: 'Kadronun alan ortalaması (1–20), haftalık' }, P.areas.some((a) => a.series.length > 1)
      ? h('ul', { class: 'pg-areas' }, P.areas.map((a) => { const f = a.series[0]?.v, l = a.series[a.series.length - 1]?.v; const d = f != null && l != null ? l - f : 0;
        return h('li', null, h('div', { class: 'pg-areas__h' }, h('b', null, a.l), h('span', { class: ['num', d > 0.05 ? 'acc' : d < -0.05 ? 'neg' : 'mu'] }, l == null ? '–' : fmt.dec(l, 1)), h('small', { class: d > 0.05 ? 'acc' : d < -0.05 ? 'neg' : 'mu' }, d > 0.05 ? `+${fmt.dec(d, 1)}` : d < -0.05 ? `−${fmt.dec(-d, 1)}` : 'değişim yok')), lineChart(a.series, { label: a.l }) || h('i', { class: 'pg-flat' })); }))
      : empty('chart', 'Eğilim için veri birikiyor', 'Her hafta kadronun özellikleri kaydedilir. İki hafta sonra eğilimler burada görünür.')),
    h('div', { class: 'k-grid2' },
      panel('En çok gelişenler', { sub: 'Özellik puanı değişimi' }, up.length ? h('ul', { class: 'pg-list' }, up.map(mover)) : empty('up', 'Henüz gelişim kaydı yok', 'Antrenman etkisi haftalar içinde görünür.')),
      panel('Düşüştekiler', { sub: 'Yaş, sakatlık ya da az antrenman' }, down.length ? h('ul', { class: 'pg-list' }, down.map(mover)) : empty('check', 'Düşüşte oyuncu yok', 'Bu dönemde özelliği düşen oyuncu kaydedilmedi.'))));
}
/** Per-player attribute history panel for the profile. */
export function playerProgressPanel(p) {
  if (!p.own) return null;
  const hist = playerHistory(p.id);
  const keys = keysFor(p, 6);
  if (hist.length < 2) return panel('Özellik gelişimi', { sub: 'Haftalık kayıt' }, h('p', { class: 't-s mu' }, 'Gelişim grafiği için en az iki haftalık kayıt gerekiyor. Her hafta otomatik kaydedilir.'));
  return panel('Özellik gelişimi', { sub: `${fmt.dm(hist[0].date)} → ${fmt.dm(hist[hist.length - 1].date)}` },
    h('ul', { class: 'pg-pl' }, keys.map((k) => { const ser = hist.map((x) => ({ date: x.date, v: x.at[k] })); const f = ser[0].v, l = ser[ser.length - 1].v;
      return h('li', null, h('span', null, ATTR[k]), lineChart(ser, { w: 160, h: 36, label: ATTR[k] }) || h('i', { class: 'pg-flat' }), attr(l), f != null && l !== f ? deltaChip(k, l - f) : h('small', { class: 'mu' }, '±0')); })));
}

// Tactical familiarity: the "Taktik uyumu %74, İyi" badge on the tactics masthead and its detail sheet.
// Data comes from sel.familiarity() (T4) when the port offers it. Until then a stub derives the areas from the overall
// value and from how far each setting is from the default (unusual settings take longer to learn), and keeps a weekly
// trend in this career's local storage so the chart fills up as the season goes.
import { h, face, ovr, btn, icon } from '../ds/ui.js';
import { fmt } from '../ds/football.js';
import { sheet } from '../ds/overlay.js';
import { sel } from '../port.js';
import { go } from '../router.js';

/** Per-player role familiarity: four steps (team areas keep the six-step scale). @param {number} v */
export const roleFamWord = (v) => (v >= 85 ? 'Ustalaştı' : v >= 65 ? 'Alışık' : v >= 40 ? 'Öğreniyor' : 'Yeni');
/** Same bands as the career model (T4, src/career/familiarity.js WORDS). */
export const famWord = (v) => (v >= 92 ? 'Tam uyum' : v >= 80 ? 'Çok iyi' : v >= 65 ? 'İyi' : v >= 50 ? 'Yeterli' : v >= 35 ? 'Vasat' : 'Yetersiz');
const tone = (v) => (v >= 65 ? 'acc' : v >= 50 ? '' : v >= 35 ? 'warn' : 'neg');

/** Areas: id, Turkish label, the tactic keys it depends on, the training sessions that teach it. */
export const AREAS = [
  { id: 'mentality', l: 'Mentalite', keys: ['mentality'], ses: ['tactical', 'matchprep'] },
  { id: 'passing', l: 'Pas yapısı', keys: ['direct'], ses: ['possession', 'technique'] },
  { id: 'tempo', l: 'Tempo', keys: ['tempo'], ses: ['possession', 'attack'] },
  { id: 'shapeIn', l: 'Top bizdeyken şekil', keys: ['width', 'formation'], ses: ['attack', 'tactical'] },
  { id: 'shapeOut', l: 'Top rakipteyken şekil', keys: ['dwidth', 'formation'], ses: ['defence', 'tactical'] },
  { id: 'press', l: 'Pres yoğunluğu', keys: ['press'], ses: ['defence', 'fitness'] },
  { id: 'engage', l: 'Karşılama çizgisi', keys: ['engage'], ses: ['defence', 'tactical'] },
  { id: 'line', l: 'Savunma çizgisi', keys: ['line', 'trap'], ses: ['defence'] },
  { id: 'buildup', l: 'Oyun kurma', keys: ['playOut', 'direct'], ses: ['possession', 'technique'] },
  { id: 'chances', l: 'Pozisyon üretme', keys: ['focus', 'cross', 'crossType', 'shoot', 'dribble'], ses: ['attack', 'shooting'] },
  { id: 'transition', l: 'Geçişler', keys: ['counter', 'cpress'], ses: ['tactical', 'attack', 'defence'] },
  { id: 'setpieces', l: 'Duran toplar', keys: ['routines', 'setDef'], ses: ['setpiece'] },
];
const DEF = { mentality: 3, direct: 2, tempo: 2, width: 2, dwidth: 2, press: 2, engage: 2, line: 2, trap: false, playOut: false, focus: 'mixed', cross: 1, crossType: 'mixed', shoot: 1, dribble: 1, counter: false, cpress: false, setDef: 'mixed' };
const histKey = () => `menajer2_fam_${sel.me().person.id}_${sel.me().club.id}`;

/** Familiarity data (port or stub). @returns {{overall:number, areas:{id:string,l:string,v:number,ses:string[]}[], players:{pid:any,v:number,role:string}[], trend:{date:string,v:number}[]}} */
export function famData() {
  const port = sel.familiarity?.();
  const t = sel.tactics(); const overall = Math.round(port?.overall ?? port?.v ?? t.familiarity ?? 0);
  const week = (sel.training?.()?.week || []).flat().filter(Boolean);
  const areas = AREAS.map((a) => {
    const p = port?.areas?.find?.((x) => x.id === a.id) ?? (port?.areas && !Array.isArray(port.areas) ? { v: port.areas[a.id] } : null);
    if (p?.v != null) return { ...a, v: Math.round(p.v) };
    const off = a.keys.filter((k) => k in DEF && t[k] !== DEF[k]).length;
    const drills = week.filter((x) => a.ses.includes(x)).length; // this week's sessions that teach this area
    return { ...a, v: Math.max(0, Math.min(100, Math.round(overall - 2 - off * 7 + Math.min(10, drills * 3)))) };
  });
  const defs = sel.formation(t.formation); const R = sel.roles();
  const players = port?.players?.map((x) => ({ pid: x.pid, v: Math.round(x.v ?? 0), role: x.roleName || x.role || '' })) || t.slots.map((s, i) => { if (!s.pid) return null; const fit = sel.posFit(s.pid, defs[i].g); const rr = sel.roleRating(s.pid, defs[i].g, s.role) / 20; return { pid: s.pid, role: R[s.role]?.name || '', v: Math.round(Math.max(0, Math.min(100, overall * 0.55 + 45 * fit * Math.min(1, rr + 0.1)))) }; }).filter(Boolean);
  let trend = port?.trend;
  if (!trend) {
    try { trend = JSON.parse(localStorage.getItem(histKey()) || '[]'); } catch { trend = []; }
    const d = sel.date(); const last = trend[trend.length - 1];
    if (!last || fmt.diff(last.date, d) >= 7) { trend.push({ date: d, v: overall }); localStorage.setItem(histKey(), JSON.stringify(trend.slice(-26))); }
    else if (last.date === d && last.v !== overall) { last.v = overall; localStorage.setItem(histKey(), JSON.stringify(trend)); }
  }
  return { overall, areas, players, trend };
}

/** Masthead badge: "Taktik uyumu %74, İyi" that opens the detail sheet. */
export function famBadge() {
  const f = famData();
  return h('button', { type: 'button', class: ['fam-badge', `is-${tone(f.overall) || 'mid'}`], onclick: openFamiliarity, 'aria-label': `Taktik uyumu yüzde ${f.overall}, ${famWord(f.overall)}. Ayrıntılar` },
    h('small', null, 'Taktik uyumu'), h('b', { class: 'num' }, `%${f.overall}`), h('span', null, famWord(f.overall)), icon('right', { size: 14 }));
}
const bar = (v) => h('i', { class: ['fam-bar', `is-${tone(v) || 'mid'}`], style: { '--w': `${v}%` } });
function trendChart(trend) {
  if (trend.length < 2) return h('p', { class: 't-s mu' }, 'Eğilim için en az iki haftalık veri gerekiyor. Her hafta bir nokta eklenir.');
  const W = 320, H = 90, n = trend.length; const x = (i) => 8 + i * (W - 16) / (n - 1); const y = (v) => H - 8 - (v / 100) * (H - 16);
  const d = trend.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.setAttribute('class', 'fam-trend'); el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `Son ${n} hafta: ${trend.map((p) => `%${p.v}`).join(', ')}`);
  el.innerHTML = `<path d="M8 ${y(75)}H${W - 8}" class="fam-trend__g"/><path d="${d}" class="fam-trend__l"/>${trend.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="3" class="fam-trend__d"/>`).join('')}`;
  return h('div', null, el, h('div', { class: 'fam-trend__x t-xs mu' }, h('span', null, fmt.dm(trend[0].date)), h('span', null, fmt.dm(trend[n - 1].date))));
}
export function openFamiliarity() {
  const f = famData(); const S = (() => { try { return sel.trainingCatalogue?.() || null; } catch { return null; } })();
  const sesName = { tactical: 'Taktik çalışma', matchprep: 'Maç hazırlığı', possession: 'Topa sahip olma', technique: 'Teknik', attack: 'Hücum organizasyonu', defence: 'Savunma organizasyonu', fitness: 'Kondisyon', shooting: 'Şut çalışması', setpiece: 'Duran top' };
  const low = f.areas.slice().sort((a, b) => a.v - b.v).slice(0, 3);
  const sh = sheet({ title: 'Taktik uyumu', size: 'l' },
    h('div', { class: 'fam' },
      h('section', { class: 'fam-top' }, h('div', { class: 'fam-ov' }, h('b', { class: 'num' }, `%${f.overall}`), h('span', null, famWord(f.overall)), bar(f.overall)),
        h('div', null, h('h3', { class: 't-label' }, 'Son haftalar'), trendChart(f.trend || []))),
      h('section', null, h('h3', { class: 't-h' }, 'Alanlar'), h('ul', { class: 'fam-areas' }, f.areas.map((a) => h('li', null, h('span', null, a.l), bar(a.v), h('b', { class: 'num' }, `%${a.v}`), h('small', { class: tone(a.v) ? `${tone(a.v)}-tx` : '' }, famWord(a.v)))))),
      h('section', null, h('h3', { class: 't-h' }, 'Oyuncuların rol uyumu'), h('ul', { class: 'fam-pl' }, f.players.map((x) => { const p = sel.player(x.pid); if (!p) return null;
        return h('li', null, h('a', { href: `#/oyuncu/${p.id}`, onclick: () => sh.close() }, face(p, p.club, 30), h('span', { class: 'fam-pl__n' }, h('b', { class: 'ell' }, p.name), h('small', { class: 'ell' }, [x.role, roleFamWord(x.v)].filter(Boolean).join(' · '))), ovr(p, { size: 's' })), bar(x.v), h('b', { class: 'num' }, `%${x.v}`)); }))),
      h('section', null, h('h3', { class: 't-h' }, 'Hangi antrenman neyi geliştirir'),
        h('p', { class: 't-s mu' }, `En zayıf alanlar: ${low.map((a) => a.l.toLocaleLowerCase('tr')).join(', ')}.`),
        h('ul', { class: 'fam-ses' }, f.areas.map((a) => h('li', { class: low.includes(a) ? 'is-low' : '' }, h('b', null, a.l), h('span', null, a.ses.map((s) => (S?.[s]?.n) || sesName[s] || s).join(', '))))),
        btn('Antrenman planına git', { kind: 'sec', size: 's', icon: 'train', onClick: () => { sh.close(); go('#/antrenman'); } }))));
}

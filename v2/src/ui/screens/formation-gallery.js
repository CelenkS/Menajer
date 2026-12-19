// Formation gallery: every shape as a small pitch, a large preview with your own players placed on the chosen shape,
// hover or tap to compare, one button to use it. Opened from the formation buttons on the tactics screens.
import { h, s, btn, face } from '../ds/ui.js';
import { sheet } from '../ds/overlay.js';
import { pitchSvg } from '../ds/charts.js';
import { sel } from '../port.js';
import { FORMATIONS, IP_FORMATIONS, SUGGEST_IP, mapSlots, posFit } from '../../match/roles.js';

const P = (d) => ({ x: 50 + d.l * 40, y: d.d === -1 ? 89 : 71.5 - d.d * 55.5 });
const G_NAME = { GK: 'kaleci', CB: 'stoper', FB: 'bek', WB: 'kanat bek', DM: 'ön libero', CM: 'merkez orta saha', WM: 'kenar orta saha', W: 'kanat', AM: 'on numara', ST: 'forvet' };
const BACK = (defs) => defs.filter((d) => d.g === 'CB').length;
const isCustom = (f) => / özel$/.test(f);

/** Small pitch with dots. */
function mini(defs, hi) {
  return s('svg', { class: 'fg-mini', viewBox: '0 0 68 80', 'aria-hidden': 'true' },
    s('rect', { x: 1, y: 1, width: 66, height: 78, rx: 3, class: 'fg-mini__p' }),
    s('line', { x1: 1, y1: 1, x2: 67, y2: 1, class: 'fg-mini__l' }),
    s('rect', { x: 20, y: 66, width: 28, height: 13, class: 'fg-mini__l' }),
    ...defs.map((d) => { const p = P(d); return s('circle', { cx: (p.x / 100) * 68, cy: (p.y / 100) * 80 + 1, r: 3.6, class: ['fg-mini__d', hi && hi.has(d.slot) && 'is-hi'].filter(Boolean).join(' ') }); }));
}

/** Lines of a shape in words: "4 savunma, 2 ön libero, 3 on numara, 1 forvet". */
function words(defs) {
  const c = {}; for (const d of defs) if (d.g !== 'GK') c[d.g] = (c[d.g] || 0) + 1;
  const order = ['CB', 'FB', 'WB', 'DM', 'CM', 'WM', 'W', 'AM', 'ST'];
  return order.filter((g) => c[g]).map((g) => `${c[g]} ${G_NAME[g]}`).join(', ');
}

/** Players of the current XI placed on another shape (same spot first, then the best fit by position). */
function place(n, phase, f) {
  const oop = FORMATIONS[n.formation] || [];
  const pids = n.slots.map((u) => u.pid);
  if (phase === 'ip') {
    const ip = IP_FORMATIONS[f]; if (!ip) return null;
    const map = f === n.formation ? oop.map((_, i) => i) : mapSlots(oop, ip, {});
    if (!map) return null;
    const out = new Array(ip.length).fill(null); map.forEach((j, i) => { out[j] = pids[i]; }); return out;
  }
  const defs = FORMATIONS[f]; if (!defs) return null;
  const pool = n.slots.map((u, i) => ({ pid: u.pid, code: oop[i]?.slot, p: u.pid != null ? sel.player(u.pid) : null }));
  const out = new Array(defs.length).fill(null); const used = new Set();
  defs.forEach((d, j) => { const k = pool.findIndex((x, i) => !used.has(i) && x.code === d.slot && x.pid != null); if (k >= 0) { out[j] = pool[k].pid; used.add(k); } });
  defs.forEach((d, j) => {
    if (out[j] != null) return;
    let best = -1, bi = -1; pool.forEach((x, i) => { if (used.has(i) || !x.p) return; const v = posFit(x.p.pos, d.g); if (v > best) { best = v; bi = i; } });
    if (bi >= 0) { out[j] = pool[bi].pid; used.add(bi); }
  });
  return out;
}

/**
 * @param {{phase:'ip'|'oop', n:any, fit?:{n:string, oop:Set<string>, ip:Set<string>}|null, onPick:(f:string)=>void}} o
 */
export function openFormationGallery(o) {
  const { n } = o; let phase = o.phase;
  const cur = () => (phase === 'ip' ? n.ipFormation || n.formation : n.formation);
  let pick = cur(), look = pick;
  const body = h('div', { class: 'fg' });
  const fitSet = () => (o.fit ? (phase === 'ip' ? o.fit.ip : o.fit.oop) : new Set());
  const list = () => {
    if (phase === 'ip') {
      const sug = SUGGEST_IP[n.formation] || [n.formation];
      const rest = Object.keys(IP_FORMATIONS).filter((f) => !sug.includes(f) && (!isCustom(f) || f === n.formation));
      return [['Bu savunma dizilişiyle uyumlu', sug.filter((f) => IP_FORMATIONS[f])], ['Diğer hücum dizilişleri', rest]];
    }
    const all = sel.formations().filter((f) => FORMATIONS[f] && (!isCustom(f) || f === n.formation));
    const four = all.filter((f) => !isCustom(f) && FORMATIONS[f].filter((d) => d.g === 'FB').length === 2);
    const three = all.filter((f) => !isCustom(f) && !four.includes(f) && BACK(FORMATIONS[f]) === 3 && !FORMATIONS[f].some((d) => d.g === 'WB' && d.d < 0.2));
    const five = all.filter((f) => !isCustom(f) && !four.includes(f) && !three.includes(f));
    return [['Senin dizilişin', all.filter(isCustom)], ['Dörtlü savunma', four], ['Üçlü savunma', three], ['Beşli savunma', five]];
  };
  const defsOf = (f) => (phase === 'ip' ? IP_FORMATIONS[f] : FORMATIONS[f]) || [];
  const preview = () => {
    const defs = defsOf(look); const pids = place(n, phase, look);
    const pitch = h('div', { class: 'fg-pitch' }, pitchSvg({ fit: 'none' }),
      ...defs.map((d, j) => { const p = pids && pids[j] != null ? sel.player(pids[j]) : null; const at = P(d);
        return h('div', { class: ['fg-pl', !p && 'is-empty', d.g === 'GK' && 'is-gk'], style: { left: `${at.x}%`, top: `${at.y}%` } },
          p ? face(p, p.club, 34, { cls: 'fg-pl__f' }) : h('i', { class: 'fg-pl__dot' }),
          h('b', null, p ? p.name.split(' ').slice(-1)[0] : G_NAME[d.g]),
          p ? h('small', null, G_NAME[d.g]) : null); }));
    const isCur = look === cur(); const fits = fitSet().has(look);
    return h('div', { class: 'fg-prev' },
      h('div', { class: 'fg-prev__h' }, h('h3', null, look), fits ? h('span', { class: 'fg-tag is-fit' }, `★ ${o.fit.n} için uygun`) : null, isCur ? h('span', { class: 'fg-tag' }, 'Şu an') : null),
      h('p', { class: 'fg-prev__w' }, words(defs)),
      pitch,
      !pids && phase === 'ip' ? h('p', { class: 'fg-warn' }, `${look}, top rakipteyken oynadığın ${n.formation} ile eşleşmiyor. Seçersen top bizdeyken ${n.formation} kalır.`) : null,
      h('div', { class: 'fg-prev__a' },
        btn(isCur ? 'Bu diziliş kullanılıyor' : `${look} kullan`, { kind: 'pri', disabled: isCur, onClick: () => { o.onPick(look); close(); } }),
        h('small', { class: 'mu' }, 'Üzerine gel ya da dokun: önizleme. Çift tıkla: hemen kullan.')));
  };
  const cards = () => h('div', { class: 'fg-list' },
    h('div', { class: 'fg-ph', role: 'tablist' },
      [['ip', 'Top bizde'], ['oop', 'Top rakipte']].map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(phase === k), class: phase === k ? 'is-on' : '', onclick: () => { phase = k; pick = look = cur(); paint(); } }, l, h('small', null, k === 'ip' ? n.ipFormation || n.formation : n.formation)))),
    ...list().filter(([, fs]) => fs.length).map(([title, fs]) => h('section', { class: 'fg-g' }, h('h4', null, title),
      h('div', { class: 'fg-cards' }, fs.map((f) => h('button', { type: 'button', class: ['fg-card', f === cur() && 'is-cur', f === pick && 'is-pick', fitSet().has(f) && 'is-fit'],
        'aria-pressed': String(f === pick),
        onmouseenter: () => { if (look !== f) { look = f; paintPrev(); } }, onmouseleave: () => { if (look !== pick) { look = pick; paintPrev(); } },
        onfocus: () => { look = f; paintPrev(); },
        onclick: () => { pick = look = f; paint(); }, ondblclick: () => { if (f !== cur()) { o.onPick(f); close(); } } },
      mini(defsOf(f)), h('b', null, f), fitSet().has(f) ? h('span', { class: 'fg-card__st', title: `${o.fit.n} için uygun` }, '★') : null, f === cur() ? h('small', null, 'Şu an') : null))))));
  let prevEl = null;
  const paintPrev = () => { const el = preview(); if (prevEl) prevEl.replaceWith(el); prevEl = el; };
  const paint = () => { prevEl = preview(); body.replaceChildren(prevEl, cards()); };
  paint();
  const hd = sheet({ title: 'Diziliş seç', size: 'l', cls: 'fg-sh' }, body);
  const close = () => hd.close();
  return hd;
}

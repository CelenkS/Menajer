// Pitch visuals for the post-match report: shot map, heat map and pass network.
// Input is the compact `viz` block (see studio/requests/t2.md, "From T5 round 5"):
//   viz = { v:1, shots:[[side,min,x,y,xg,o,by]], heat:[[96],[96]], avg:[[[id,x,y]],[...]], links:[[[a,b,n]],[...]] }
// Coordinates are metres on a 105 x 68 pitch, normalised so the side in question attacks towards x = 105.
// o: 'g' goal, 's' saved, 'o' off target (post/bar included), 'b' blocked. heat: 12 columns x 8 rows, row-major.
import { h, s } from './dom.js';

const L = 105, W = 68;
export const HEAT_COLS = 12, HEAT_ROWS = 8;
const OUT_TR = { g: 'gol', s: 'kurtarıldı', o: 'auta', b: 'blok' };
const OUT_EN = { g: 'goal', s: 'saved', o: 'off target', b: 'blocked' };
const EN = () => globalThis.MJ_LANG === 'en';

/** '90+2' → 90, numbers as they are, anything else 0. */
const minNum = (v) => { const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10); return Number.isFinite(n) ? n : 0; };
/** Normalise a viz block (also accepts T2's full report: shots as objects, passNet as {"a>b": n}). */
export function vizOf(f) {
  const v = f?.events?.viz || f?.viz || null;
  if (!v) return null;
  const shots = (v.shots || []).map((x) => (Array.isArray(x) ? { side: x[0], min: x[1], x: x[2], y: x[3], xg: x[4], o: x[5], by: x[6] }
    : { side: x.side, min: x.min, x: x.x, y: x.y, xg: x.xg, o: { goal: 'g', saved: 's', blocked: 'b' }[x.outcome] || 'o', by: x.by }))
    .map((x) => ({ ...x, min: minNum(x.min) })).filter((x) => Number.isFinite(x.x) && Number.isFinite(x.y));
  const avg = (v.avg || []).map((side) => (side || []).map((p) => (Array.isArray(p) ? { id: p[0], x: p[1], y: p[2] } : p)));
  const links = (v.links || []).map((side) => (Array.isArray(side) ? side.map((l) => (Array.isArray(l) ? { a: l[0], b: l[1], n: l[2] } : l))
    : Object.entries(side || {}).map(([k, n]) => { const [a, b] = k.split('>').map(Number); return { a, b, n }; })));
  const heat = (v.heat || []).filter((g) => Array.isArray(g) && g.length === HEAT_COLS * HEAT_ROWS);
  return { shots, avg, links, heat };
}

/** Bare pitch (landscape) with markings; children are drawn on top in pitch metres. */
function pitch(label, ...kids) {
  const ln = (a) => s('path', { d: a, class: 'pv-ln' });
  return s('svg', { class: 'pv', viewBox: `-2 -2 ${L + 4} ${W + 4}`, role: 'img', 'aria-label': label },
    s('rect', { x: 0, y: 0, width: L, height: W, class: 'pv-turf', rx: 0.6 }),
    ln(`M${L / 2} 0V${W}`), s('circle', { cx: L / 2, cy: W / 2, r: 9.15, class: 'pv-ln' }),
    ln(`M0 ${W / 2 - 20.16}h16.5v40.32H0`), ln(`M${L} ${W / 2 - 20.16}h-16.5v40.32H${L}`),
    ln(`M0 ${W / 2 - 9.16}h5.5v18.32H0`), ln(`M${L} ${W / 2 - 9.16}h-5.5v18.32H${L}`),
    s('path', { d: `M${L} ${W / 2 - 3.66}h1.6v7.32H${L}`, class: 'pv-goal' }), s('path', { d: `M0 ${W / 2 - 3.66}h-1.6v7.32H0`, class: 'pv-goal' }),
    s('rect', { x: 0, y: 0, width: L, height: W, class: 'pv-ln', fill: 'none' }), ...kids);
}

/**
 * Shot map: both teams on one pitch, `right` side shooting to the right, the other mirrored to the left.
 * Circle area follows xG; goals filled with a ring, saved filled, off target and blocked hollow.
 * @param {{side:number,min:number,x:number,y:number,xg:number,o:string,by?:number}[]} shots
 * @param {{right?:number, colors?:string[], names?:string[], nameOf?:(id:number)=>string}} [o]
 */
export function shotMap(shots, o = {}) {
  const right = o.right ?? 0; const col = o.colors || ['var(--club-ui)', 'var(--opp)'];
  const dots = shots.slice().sort((a, b) => b.xg - a.xg).map((x) => {
    const mirror = x.side !== right; const cx = mirror ? L - x.x : x.x; const cy = mirror ? W - x.y : x.y;
    const r = 0.9 + Math.sqrt(Math.max(0, x.xg)) * 4.2;
    const g = s('g', { class: ['pv-shot', `is-${x.o}`], style: { '--c': col[x.side] } },
      s('title', null, `${x.min}'${o.nameOf && x.by != null ? ` ${o.nameOf(x.by)}` : ''}, ` + (EN() ? `${(x.xg || 0).toFixed(2)} xG, ${OUT_EN[x.o] || ''}` : `${(x.xg || 0).toFixed(2).replace('.', ',')} gol beklentisi, ${OUT_TR[x.o] || ''}`)),
      s('circle', { cx, cy, r }), x.o === 'g' ? s('circle', { cx, cy, r: r + 1.1, class: 'pv-ring' }) : null);
    return g;
  });
  const sum = (sd) => shots.filter((x) => x.side === sd);
  const label = `Şut haritası: ${[0, 1].map((sd) => `${o.names?.[sd] || ''} ${sum(sd).length} şut, ${sum(sd).filter((x) => x.o === 'g').length} gol`).join('; ')}`;
  return h('figure', { class: 'pv-fig' }, pitch(label, ...dots),
    h('figcaption', { class: 'pv-leg' },
      [right === 0 ? 1 : 0, right].map((sd) => h('span', { class: 'pv-leg__t' }, h('i', { style: { background: col[sd] } }), h('b', null, o.names?.[sd] || ''), h('small', { class: 'mu num' }, `${sum(sd).length} şut, ${sum(sd).reduce((a, x) => a + x.xg, 0).toFixed(2).replace('.', ',')} gol beklentisi`))),
      h('span', { class: 'pv-leg__k mu' }, h('i', { class: 'pv-k is-g' }), 'Gol', h('i', { class: 'pv-k is-s' }), 'İsabetli', h('i', { class: 'pv-k is-o' }), 'İsabetsiz ya da blok', h('span', null, 'Daire büyüklüğü: gol beklentisi'))));
}

/** Heat map: 12 x 8 counts, the side attacking to the right. */
export function heatMap(grid, o = {}) {
  const mx = Math.max(1, ...grid); const cw = L / HEAT_COLS, rh = W / HEAT_ROWS;
  const cells = grid.map((v, i) => { const c = i % HEAT_COLS, r = Math.floor(i / HEAT_COLS); const a = v / mx;
    return a > 0.04 ? s('rect', { x: c * cw, y: r * rh, width: cw, height: rh, class: 'pv-heat', style: { '--c': o.color || 'var(--club-ui)', opacity: (0.12 + a * 0.78).toFixed(2) } }) : null; });
  const third = [0, 0, 0]; grid.forEach((v, i) => { third[Math.min(2, Math.floor((i % HEAT_COLS) / 4))] += v; }); const tot = third.reduce((a, b) => a + b, 0) || 1;
  return h('figure', { class: 'pv-fig' }, pitch(`Isı haritası${o.name ? `: ${o.name}` : ''}`, s('g', { class: 'pv-heatg' }, cells), s('path', { d: `M${L - 8} ${W + 1.2}h6l-1.5 -1M${L - 2} ${W + 1.2}l-1.5 1`, class: 'pv-arrow' })),
    h('figcaption', { class: 'pv-leg' }, ['Savunma', 'Orta', 'Hücum'].map((l, i) => h('span', { class: 'pv-leg__t' }, h('small', { class: 'mu' }, `${l} bölgesi`), h('b', { class: 'num' }, `%${Math.round(third[i] / tot * 100)}`))),
      h('span', { class: 'pv-leg__k mu' }, 'Hücum yönü sağa')));
}

/**
 * Pass network: average positions and completed-pass links (the strongest links only).
 * @param {{id:number,x:number,y:number}[]} avg @param {{a:number,b:number,n:number}[]} links
 */
export function passNet(avg, links, o = {}) {
  const at = new Map(avg.map((p) => [p.id, p]));
  const pair = new Map(); for (const l of links) { if (!at.has(l.a) || !at.has(l.b)) continue; const k = l.a < l.b ? `${l.a}-${l.b}` : `${l.b}-${l.a}`; pair.set(k, (pair.get(k) || 0) + l.n); }
  const list = [...pair.entries()].map(([k, n]) => { const [a, b] = k.split('-').map(Number); return { a, b, n }; }).sort((x, y) => y.n - x.n);
  const mx = list[0]?.n || 1; const keep = list.filter((l) => l.n >= Math.max(3, mx * 0.25)).slice(0, 28);
  const inv = new Map(); for (const l of list) { inv.set(l.a, (inv.get(l.a) || 0) + l.n); inv.set(l.b, (inv.get(l.b) || 0) + l.n); }
  const imx = Math.max(1, ...inv.values());
  const lines = keep.map((l) => { const A = at.get(l.a), B = at.get(l.b); return s('line', { x1: A.x, y1: A.y, x2: B.x, y2: B.y, class: 'pv-link', style: { '--c': o.color || 'var(--club-ui)', 'stroke-width': (0.3 + (l.n / mx) * 1.5).toFixed(2), opacity: (0.25 + (l.n / mx) * 0.6).toFixed(2) } }); });
  const nodes = avg.map((p) => { const r = 1.8 + ((inv.get(p.id) || 0) / imx) * 1.8; const nm = o.labelOf ? o.labelOf(p.id) : '';
    return s('g', { class: 'pv-node', style: { '--c': o.color || 'var(--club-ui)' } }, s('title', null, `${o.nameOf ? o.nameOf(p.id) : ''}: ${inv.get(p.id) || 0} pas bağlantısı`), s('circle', { cx: p.x, cy: p.y, r }), nm ? s('text', { x: p.x, y: p.y + r + 2.6, class: 'pv-nm' }, nm) : null); });
  return h('figure', { class: 'pv-fig' }, pitch(`Pas ağı${o.name ? `: ${o.name}` : ''}`, s('g', null, lines), s('g', null, nodes)),
    h('figcaption', { class: 'pv-leg' }, h('span', { class: 'pv-leg__k mu' }, 'Ortalama pozisyonlar; çizgi kalınlığı iki oyuncu arasındaki başarılı pas sayısı. Hücum yönü sağa.')));
}

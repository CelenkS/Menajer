// Charts per the dataviz rules: thin marks, one axis, recessive grid, legend + end labels, hover crosshair, table fallback via aria.
import { h, s } from './dom.js';
import { POS, POS_XY } from './football.js';

/**
 * Line chart (1–3 series, one y axis). Hover shows a crosshair and a tooltip with every series value.
 * @param {{series:{name:string, color:string, values:number[]}[], labels:string[], height?:number, fmt?:(v:number)=>string, label:string, zero?:boolean}} o
 */
export function lineChart(o) {
  // o.htmlAxis: the plot stretches to the box at a fixed CSS height and every label is HTML, so text keeps its size on any width.
  const HX = !!o.htmlAxis;
  const W = 640, H = o.height || 220, pl = HX ? 40 : 56, pr = HX ? 70 : 92, pt = 14, pb = 26;
  const ax = []; const pct = (x, y) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` });
  const txt = (x, y, cls, anchor, t) => { if (HX) ax.push(h('span', { class: `k-chart__h ${cls} is-${anchor}`, style: pct(x, y) }, t)); else return s('text', { x, y: y + 4, 'text-anchor': anchor, class: cls }, t); return null; };
  const add = (el) => { if (el) g.appendChild(el); };
  const all = o.series.flatMap((x) => x.values);
  let lo = Math.min(...all), hi = Math.max(...all); if (o.zero !== false) lo = Math.min(0, lo);
  const pad = (hi - lo) * 0.08 || 1; hi += pad;
  const n = o.labels.length;
  const X = (i) => pl + (n <= 1 ? 0 : (i / (n - 1)) * (W - pl - pr));
  const Y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb);
  const f = o.fmt || ((v) => String(Math.round(v)));
  const ticks = 4;
  const g = s('svg', { class: HX ? 'k-chart k-chart--fix' : 'k-chart', style: HX ? `height:${H}px` : null, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.label, preserveAspectRatio: 'none' });
  for (let i = 0; i <= ticks; i++) { const v = lo + ((hi - lo) * i) / ticks; const y = Y(v); g.appendChild(s('line', { x1: pl, x2: W - pr, y1: y, y2: y, class: 'k-chart__grid' })); add(txt(pl - 8, y, 'k-chart__ax', 'end', f(v))); }
  o.labels.forEach((l, i) => { if (n > 8 && i % 2) return; add(HX ? txt(X(i), H - 10, `k-chart__ax${i % 2 && i !== n - 1 ? ' is-odd' : ''}`, 'middle', l) : s('text', { x: X(i), y: H - 6, 'text-anchor': 'middle', class: 'k-chart__ax' }, l)); });
  // end labels: nudge apart if close
  const ends = o.series.map((x) => ({ x, y: Y(x.values[x.values.length - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  for (const sr of o.series) {
    const d = sr.values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    g.appendChild(s('path', { d, fill: 'none', stroke: sr.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    const e = ends.find((x) => x.x === sr); const li = sr.values.length - 1;
    if (HX) ax.push(h('i', { class: 'k-chart__dot', style: { ...pct(X(li), Y(sr.values[li])), background: sr.color } }));
    else g.appendChild(s('circle', { cx: X(li), cy: Y(sr.values[li]), r: 4, fill: sr.color, stroke: 'var(--s1)', 'stroke-width': 2 }));
    add(HX ? txt(X(li) + 10, e.y, 'k-chart__lbl', 'start', sr.name) : s('text', { x: X(li) + 10, y: e.y + 4, class: 'k-chart__lbl' }, sr.name));
  }
  const cross = s('line', { y1: pt, y2: H - pb, class: 'k-chart__cross', visibility: 'hidden' });
  g.appendChild(cross);
  const tip = h('div', { class: 'k-ctip', hidden: true });
  const wrap = h('div', { class: 'k-chartw' }, HX ? h('div', { class: 'k-chart__box' }, g, ax) : g, tip,
    h('div', { class: 'k-legend' }, o.series.map((x) => h('span', null, h('i', { style: { background: x.color } }), x.name))));
  g.addEventListener('pointermove', (e) => {
    const r = g.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - pl) / (W - pl - pr)) * (n - 1))));
    cross.setAttribute('x1', String(X(i))); cross.setAttribute('x2', String(X(i))); cross.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.replaceChildren(h('b', null, o.labels[i]), ...o.series.map((x) => h('span', null, h('i', { style: { background: x.color } }), `${x.name}: ${f(x.values[i] ?? 0)}`)));
    tip.style.left = `${(X(i) / W) * 100}%`;
  });
  g.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  return wrap;
}

/** Horizontal magnitude bars with labels and values (single hue). @param {{l:string,v:number}[]} rows */
export function hbars(rows, o = {}) {
  const max = Math.max(...rows.map((r) => r.v), 1);
  const f = o.fmt || String;
  return h('ul', { class: 'k-hb', 'aria-label': o.label || null }, rows.map((r) => h('li', { 'data-tip': `${r.l}: ${f(r.v)}` }, h('span', { class: 'k-hb__l' }, r.l), h('span', { class: 'k-hb__t' }, h('i', { style: { width: `${(r.v / max) * 100}%`, background: o.color || 'var(--c1)' } })), h('span', { class: 'k-hb__v num' }, f(r.v)))));
}

/** Cumulative xG step chart for a match. @param {{min:number,xg:number,side:0|1,goal?:boolean}[]} shots */
export function xgTimeline(shots, names, o = {}) {
  const W = 640, H = 180, pl = 34, pr = 96, pt = 12, pb = 22;
  const tot = [0, 0]; const pts = [[[0, 0]], [[0, 0]]]; const goals = [];
  for (const sh of shots.slice().sort((a, b) => a.min - b.min)) { const sd = sh.side; pts[sd].push([sh.min, tot[sd]]); tot[sd] += sh.xg; pts[sd].push([sh.min, tot[sd]]); if (sh.goal) goals.push([sd, sh.min, tot[sd]]); }
  pts[0].push([95, tot[0]]); pts[1].push([95, tot[1]]);
  const hi = Math.max(1, tot[0], tot[1]) * 1.1;
  const X = (m) => pl + (m / 95) * (W - pl - pr), Y = (v) => pt + (1 - v / hi) * (H - pt - pb);
  const g = s('svg', { class: 'k-chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': o.label || 'Gol beklentisi zaman çizelgesi' });
  for (const v of [0, hi / 2, hi]) { g.appendChild(s('line', { x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), class: 'k-chart__grid' })); g.appendChild(s('text', { x: pl - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'k-chart__ax' }, v.toFixed(1).replace('.', ','))); }
  for (const m of [0, 45, 90]) g.appendChild(s('text', { x: X(m), y: H - 5, 'text-anchor': 'middle', class: 'k-chart__ax' }, `${m}'`));
  const cols = o.colors || ['var(--c1)', 'var(--c3)'];
  [0, 1].forEach((sd) => {
    g.appendChild(s('path', { d: pts[sd].map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(''), fill: 'none', stroke: cols[sd], 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    g.appendChild(s('text', { x: X(95) + 8, y: Y(tot[sd]) + 4 + (sd && Math.abs(Y(tot[0]) - Y(tot[1])) < 14 ? 14 : 0), class: 'k-chart__lbl' }, `${names[sd]} ${tot[sd].toFixed(2).replace('.', ',')}`));
  });
  for (const [sd, m, v] of goals) g.appendChild(s('circle', { cx: X(m), cy: Y(v), r: 5, fill: cols[sd], stroke: 'var(--s1)', 'stroke-width': 2 }, s('title', null, `Gol ${m}'`)));
  return h('div', { class: 'k-chartw' }, g, h('div', { class: 'k-legend' }, names.map((n, i) => h('span', null, h('i', { style: { background: cols[i] } }), n)), h('span', null, h('i', { class: 'k-legend__dot' }), 'Gol')));
}

/** Vertical pitch SVG background (own goal at bottom). */
export function pitchSvg(o = {}) {
  const c = 'var(--chalk)';
  if (o.landscape) { const inner = pitchSvg({}); const g = s('g', { transform: 'translate(0 68) rotate(-90)' }, ...[...inner.childNodes]); return s('svg', { class: ['k-pitch', o.cls], viewBox: '0 0 105 68', preserveAspectRatio: o.fit || 'xMidYMid meet', 'aria-hidden': 'true' }, g); }
  return s('svg', { class: ['k-pitch', o.cls], viewBox: '0 0 68 105', preserveAspectRatio: o.fit || 'xMidYMid meet', 'aria-hidden': 'true' },
    s('rect', { width: 68, height: 105, fill: 'var(--turf-a)' }),
    ...Array.from({ length: 7 }, (_, i) => s('rect', { y: i * 15, width: 68, height: 7.5, fill: 'var(--turf-b)' })),
    s('g', { fill: 'none', stroke: c, 'stroke-width': 0.35 },
      s('rect', { x: 1.5, y: 1.5, width: 65, height: 102 }), s('line', { x1: 1.5, y1: 52.5, x2: 66.5, y2: 52.5 }), s('circle', { cx: 34, cy: 52.5, r: 9.15 }),
      s('rect', { x: 13.85, y: 1.5, width: 40.3, height: 16.5 }), s('rect', { x: 24.85, y: 1.5, width: 18.3, height: 5.5 }),
      s('rect', { x: 13.85, y: 87, width: 40.3, height: 16.5 }), s('rect', { x: 24.85, y: 98, width: 18.3, height: 5.5 }),
      s('path', { d: 'M26.7 18a9.15 9.15 0 0 0 14.6 0M26.7 87a9.15 9.15 0 0 1 14.6 0' })),
    s('circle', { cx: 34, cy: 52.5, r: 0.5, fill: c }), s('circle', { cx: 34, cy: 12.5, r: 0.45, fill: c }), s('circle', { cx: 34, cy: 92.5, r: 0.45, fill: c }));
}

/** Position map: natural (filled), accomplished (ring), others (dim dot). Pitch attacks upwards. */
export function positionMap(posList, o = {}) {
  const wrap = h('div', { class: ['k-posmap', o.stars && 'has-stars'], role: 'img', 'aria-label': `Mevkiler: ${posList.map((p) => `${POS[p]?.[1]}${o.stars?.[p] ? ` ${String(o.stars[p].n).replace('.', ',')} yıldız` : ''}`).join(', ')}` }, pitchSvg());
  for (const k in POS_XY) {
    const [x, y] = POS_XY[k];
    const i = posList.indexOf(k); const st = o.stars?.[k];
    wrap.appendChild(h('span', { class: ['k-posmap__d', i === 0 ? 'is-nat' : i > 0 ? 'is-ok' : ''], style: { left: `${x}%`, bottom: `${y}%` },
      'data-tip': `${POS[k][1]}${i === 0 ? ': doğal mevki' : i > 0 ? ': oynayabilir' : ''}${st ? `. En iyi rol: ${st.role}, ${st.n}/5` : ''}` },
      i >= 0 ? POS[k][0] : '', st ? h('i', { class: 'k-posmap__st', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, j) => h('b', { class: j < st.n ? 'is-on' : '' }))) : null));
  }
  return wrap;
}

/** Shot map on a half pitch. @param {{x:number,y:number,xg:number,goal:boolean,side:0|1}[]} shots x 0..68, y 0..52 from goal line */
export function shotMap(shots, o = {}) {
  const g = s('svg', { class: 'k-shotmap', viewBox: '0 0 68 52', role: 'img', 'aria-label': o.label || 'Şut haritası' },
    s('rect', { width: 68, height: 52, fill: 'var(--turf-a)' }),
    s('g', { fill: 'none', stroke: 'var(--chalk)', 'stroke-width': 0.35 }, s('rect', { x: 1.5, y: 1.5, width: 65, height: 60 }), s('rect', { x: 13.85, y: 1.5, width: 40.3, height: 16.5 }), s('rect', { x: 24.85, y: 1.5, width: 18.3, height: 5.5 }), s('path', { d: 'M26.7 18a9.15 9.15 0 0 0 14.6 0' }), s('circle', { cx: 34, cy: 52.5, r: 9.15 })));
  for (const sh of shots) g.appendChild(s('circle', { cx: sh.x, cy: sh.y, r: 0.9 + Math.sqrt(sh.xg) * 3.2, fill: sh.goal ? 'var(--c2)' : 'none', stroke: sh.goal ? 'var(--bg)' : 'var(--chalk)', 'stroke-width': sh.goal ? 0.4 : 0.45, opacity: sh.goal ? 1 : 0.85 }, s('title', null, `${sh.min}' · xG ${sh.xg.toFixed(2)}${sh.goal ? ' · Gol' : ''}`)));
  return h('div', { class: 'k-chartw' }, g, h('div', { class: 'k-legend' }, h('span', null, h('i', { style: { background: 'var(--c2)' } }), 'Gol'), h('span', null, h('i', { class: 'k-legend__ring' }), 'Şut (büyüklük = gol beklentisi)')));
}

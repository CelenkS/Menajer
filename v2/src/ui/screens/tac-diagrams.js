// Mini pitch diagrams for the spatial team instructions (focus, pressing line, defensive line, widths, overlaps, pass
// length and target, transitions, cross type, offside trap, forcing). 120×80 SVG, attack to the right, our team in club
// colours, the opponent in grey; arrows animate (dash flow) unless reduced motion is on. Each diagram comes with one
// plain-Turkish line saying what changes on the pitch for the chosen value.
import { h, s } from '../ds/ui.js';

const W = 120, H = 80;
let uid = 0; let AH = 'dg-ah-0';
/** Our dot. @param {number} x @param {number} y */
const us = (x, y, o = {}) => s('circle', { cx: x, cy: y, r: o.r || 3.2, class: ['dg-us', o.cls] });
const them = (x, y) => s('circle', { cx: x, cy: y, r: 3, class: 'dg-them' });
const ball = (x, y) => s('circle', { cx: x, cy: y, r: 1.8, class: 'dg-ball' });
/** Arrow (line or quadratic curve). */
const arr = (x1, y1, x2, y2, o = {}) => s('path', { d: o.q ? `M${x1} ${y1}Q${o.q[0]} ${o.q[1]} ${x2} ${y2}` : `M${x1} ${y1}L${x2} ${y2}`, class: ['dg-a', o.cls || 'is-run'], 'marker-end': `url(#${AH})` });
const band = (x1, x2, cls) => s('rect', { x: x1, y: 1, width: x2 - x1, height: H - 2, class: cls });
const vline = (x, cls) => s('line', { x1: x, y1: 2, x2: x, y2: H - 2, class: cls });
function pitch(...kids) {
  return s('svg', { class: 'dg', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
    s('defs', null, s('marker', { id: AH, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 4.5, markerHeight: 4.5, orient: 'auto-start-reverse' }, s('path', { d: 'M0 0L10 5L0 10z', class: 'dg-ahp' }))),
    s('rect', { x: 0.5, y: 0.5, width: W - 1, height: H - 1, rx: 2, class: 'dg-turf' }),
    s('line', { x1: W / 2, y1: 0.5, x2: W / 2, y2: H - 0.5, class: 'dg-chalk' }), s('circle', { cx: W / 2, cy: H / 2, r: 9, class: 'dg-chalk' }),
    s('rect', { x: 0.5, y: 22, width: 16, height: 36, class: 'dg-chalk' }), s('rect', { x: W - 16.5, y: 22, width: 16, height: 36, class: 'dg-chalk' }),
    ...kids);
}
/** Our outfield ten in a 4-4-2 block; dx shifts it, sy scales the spread around the middle. */
function team(dx = 0, sy = 1, cut = []) {
  const pts = [[28, 14], [26, 31], [26, 49], [28, 66], [52, 12], [50, 31], [50, 49], [52, 68], [76, 33], [76, 47]];
  return pts.filter((_, i) => !cut.includes(i)).map(([x, y]) => us(x + dx, 40 + (y - 40) * sy));
}

/** @type {Record<string, (v:any)=>[Node[], string]|null>} */
const D = {
  width: (v) => { const sy = v === 1 ? 0.62 : v === 3 ? 1.12 : 0.88;
    return [[...team(12, sy), v === 3 ? arr(70, 40 + (12 - 40) * sy, 100, 6, { q: [86, 3] }) : v === 1 ? arr(70, 40, 100, 40) : arr(70, 38, 100, 18, { q: [88, 24] })],
      v === 1 ? 'Oyuncular merkeze toplanır; kısa pas yolu çok, kanat boş kalır.' : v === 3 ? 'Kanatlar çizgiye açılır; saha genişler, orta sahada aralar büyür.' : 'Normal genişlik: kanatlar açık ama merkezle bağ kopmaz.']; },
  dwidth: (v) => { const sy = v === 1 ? 0.58 : v === 3 ? 1.05 : 0.82;
    return [[...team(-8, sy), them(84, 8), them(84, 72), them(70, 40)], v === 1 ? 'Savunmada merkez kapanır; rakip kanattan rahat orta yapar.' : v === 3 ? 'Savunmada kanatlar kapanır; merkezde oyuncular arası açılır.' : 'Savunmada dengeli genişlik: hem kanadı hem merkezi korur.']; },
  focus: (v) => {
    const a = { left: [arr(54, 30, 104, 10, { q: [80, 6] })], right: [arr(54, 50, 104, 70, { q: [80, 74] })], centre: [arr(52, 40, 104, 40)],
      mixed: [arr(54, 30, 104, 12, { q: [80, 8], cls: 'is-faint' }), arr(52, 40, 104, 40, { cls: 'is-faint' }), arr(54, 50, 104, 68, { q: [80, 72], cls: 'is-faint' })] }[v] || [];
    return [[...team(6), ball(54, 40), ...a], { left: 'Atakları sol kanattan kurarız; sağ taraf daha az top görür.', right: 'Atakları sağ kanattan kurarız; sol taraf daha az top görür.', centre: 'Atakları merkezden kurarız; kanatlar daha az devreye girer.', mixed: 'Atak yönü rakibe ve boşluğa göre değişir.' }[v] || '']; },
  overlapL: (v) => overlap(v, -1), overlapR: (v) => overlap(v, 1),
  direct: (v) => v === 1
    ? [[...team(4), ball(30, 31), arr(30, 31, 44, 24), arr(46, 24, 56, 33), arr(58, 33, 72, 28), arr(74, 28, 84, 36)], 'Kısa paslarla adım adım ilerleriz; top kaybı az, atak yavaş.']
    : v === 3 ? [[...team(4), ball(30, 49), arr(30, 49, 96, 36, { q: [62, 4], cls: 'is-ball' })], 'Uzun toplarla savunmanın arkasını ararız; hızlı ama top sık kaybedilir.']
      : [[...team(4), ball(30, 31), arr(30, 31, 54, 31), arr(56, 31, 88, 40, { q: [74, 22], cls: 'is-ball' })], 'Kısa ve uzun pası duruma göre karıştırırız.'],
  passStyle: (v) => v === 'feet'
    ? [[...team(6), ball(56, 49), arr(56, 49, 80, 34, { cls: 'is-ball' })], 'Pas ayağa gider: güvenli, ama savunma yerleşik kalır.']
    : v === 'space' ? [[...team(6), ball(56, 49), arr(82, 33, 96, 26, { cls: 'is-run' }), arr(56, 49, 97, 25, { q: [80, 46], cls: 'is-ball' })], 'Pas boşluğa atılır, oyuncu koşarak alır: arkaya tehlikeli, ama riskli.']
      : [[...team(6), ball(56, 49), arr(56, 49, 80, 34, { cls: 'is-ball' }), arr(82, 47, 96, 54, { cls: 'is-faint' })], 'Duruma göre ayağa da boşluğa da oynarız.'],
  counter: (v) => v
    ? [[...team(-6), ball(40, 40), arr(44, 38, 92, 30, { cls: 'is-ball' }), arr(70, 33, 98, 28), arr(70, 47, 96, 52)], 'Top kazanınca hemen ileri koşarız; rakip yerleşmeden gol ararız.']
    : [[...team(-6), ball(40, 40), arr(46, 13, 40, 18, { cls: 'is-faint' }), arr(44, 67, 38, 62, { cls: 'is-faint' })], 'Top kazanınca önce yerleşiriz; kontra yerine topu tutarız.'],
  cpress: (v) => v
    ? [[...team(18, 0.9), them(74, 40), ball(76, 40), arr(62, 30, 71, 37), arr(62, 50, 71, 43), arr(92, 36, 80, 39)], 'Top kaybedince hemen topa en yakın üç oyuncu basar.']
    : [[...team(18, 0.9), them(74, 40), ball(76, 40), arr(70, 30, 56, 30, { cls: 'is-faint' }), arr(70, 50, 56, 50, { cls: 'is-faint' })], 'Top kaybedince geri çekilip savunma şeklini kurarız.'],
  crossType: (v) => {
    const from = [108, 10]; const tgt = { low: [arr(...from, 103, 36, { cls: 'is-ball' })], high: [arr(...from, 106, 50, { q: [96, -10], cls: 'is-ball' })], whipped: [arr(...from, 104, 44, { q: [92, 30], cls: 'is-ball' })],
      mixed: [arr(...from, 103, 36, { cls: 'is-faint' }), arr(...from, 106, 50, { q: [96, -10], cls: 'is-faint' })] }[v] || [];
    return [[us(108, 10), us(100, 36), us(103, 48), them(108, 38), them(110, 46), ball(108, 10), ...tgt],
      { low: 'Yerden sert orta: kısa forvetle iyi çalışır.', high: 'Arka direğe havadan orta: kafa topu iyi forvet ister.', whipped: 'Kaleci ile savunma arasına falsolu orta.', mixed: 'Orta tipi duruma göre değişir.' }[v] || '']; },
  engage: (v) => { const x = v === 1 ? 46 : v === 3 ? 92 : 68; const dx = v === 1 ? -14 : v === 3 ? 14 : 0;
    return [[band(x - 30, x, 'dg-zone'), ...team(dx), them(x + 6, 30), them(x + 8, 50), ball(x + 6, 30)], v === 1 ? 'Baskı kendi yarı sahamızda başlar; rakip topu rahat taşır ama arkamız kapalı.' : v === 3 ? 'Baskı rakip kalesinin önünde başlar; topu yukarıda kazanırız ama arkamız açılır.' : 'Baskı orta sahada başlar.']; },
  line: (v) => { const x = v === 1 ? 16 : v === 3 ? 40 : 27;
    return [[vline(x, 'dg-line'), band(0.5, x, 'dg-zone is-own'), ...team(x - 27, 1), them(x + 10, 34), them(x + 12, 52)], v === 1 ? 'Savunma kaleye yakın durur: arkaya top atılamaz, ama blok uzar.' : v === 3 ? 'Savunma yüksek durur: blok kısalır, ama arkası boş kalır.' : 'Savunma çizgisi normal yükseklikte.']; },
  trap: (v) => v
    ? [[vline(36, 'dg-line'), ...team(8), them(32, 40), arr(30, 22, 37, 22), arr(30, 58, 37, 58), s('text', { x: 24, y: 76, class: 'dg-t' }, 'ofsayt')], 'Uzun top gelince savunma birlikte öne çıkar; forvet ofsayta düşer.']
    : [[vline(28, 'dg-line'), ...team(0), them(36, 40)], 'Savunma geri koşar; ofsayt tuzağı kurulmaz.'],
  force: (v) => v === 'outside'
    ? [[...team(8), them(70, 34), ball(72, 34), arr(64, 40, 70, 36), arr(72, 31, 82, 12, { cls: 'is-faint' })], 'Topu taşıyanı çizgiye iteriz; orta gelir ama şut az.']
    : v === 'inside' ? [[...team(8), them(70, 14), ball(72, 14), arr(66, 8, 70, 12), arr(72, 17, 80, 34, { cls: 'is-faint' })], 'Topu taşıyanı merkeze iteriz; orada sayıca üstünüz.']
      : null,
};
function overlap(v, side) {
  const fbY = side < 0 ? 14 : 66, wY = side < 0 ? 12 : 68, edge = side < 0 ? 5 : 75, inner = side < 0 ? 26 : 54;
  const base = [...team(10, 1, [side < 0 ? 0 : 3, side < 0 ? 4 : 7]), us(48, fbY, { cls: 'is-hi' }), us(76, wY), ball(76, wY)];
  if (v === 1) return [[...base, arr(51, fbY, 96, edge, { q: [74, edge] })], `${side < 0 ? 'Sol' : 'Sağ'} bek kanadın dışından bindirir; kanatta 2'ye 1 olur, arkası açılır.`];
  if (v === -1) return [[...base, arr(51, fbY, 92, inner, { q: [70, inner] })], `${side < 0 ? 'Sol' : 'Sağ'} bek kanadın içinden koşar; ceza sahasına yakın girer.`];
  return [[...base], `${side < 0 ? 'Sol' : 'Sağ'} bek duruma göre bindirir.`];
}

/** Which instruction ids have a diagram. */
export const HAS_DIAGRAM = new Set(Object.keys(D));
/**
 * Diagram for an instruction value: <figure> with the SVG and its one-line explanation, or null.
 * @param {string} id @param {any} v
 */
export function diagram(id, v) {
  const f = D[id]; if (!f) return null;
  AH = `dg-ah-${++uid}`;
  const r = f(v); if (!r) return null;
  return h('figure', { class: 'tc-dg' }, pitch(...r[0]), h('figcaption', null, r[1]));
}

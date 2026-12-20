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

// ------------------------------------------------------------------ card-only diagrams (tactics card grid)
// The instructions below had no diagram; they are drawn only for the card grid (cardDiagram), so the in-match panel that
// uses diagram()/HAS_DIAGRAM keeps exactly what it showed before.
const clock = (k) => { const a = -Math.PI / 2 + k * Math.PI * 2; const r = 7;
  return [s('circle', { cx: 14, cy: 14, r: 9, class: 'dg-clk' }), s('path', { d: `M14 14L14 ${14 - r}A${r} ${r} 0 ${k > 0.5 ? 1 : 0} 1 ${(14 + r * Math.cos(a)).toFixed(1)} ${(14 + r * Math.sin(a)).toFixed(1)}Z`, class: 'dg-clk__f' }), s('line', { x1: 14, y1: 14, x2: 14, y2: 8, class: 'dg-clk__h' })]; };
const D2 = {
  mentality: (v) => { const k = Number(v) || 3; const dx = (k - 3) * 9;
    const fw = k >= 4 ? [arr(54 + dx, 31, 78 + dx, 22), arr(54 + dx, 49, 78 + dx, 58), ...(k === 5 ? [arr(30 + dx, 14, 70 + dx, 8, { q: [52 + dx, 4] }), arr(30 + dx, 66, 70 + dx, 72, { q: [52 + dx, 76] })] : [])]
      : k <= 2 ? [arr(76 + dx, 33, 62 + dx, 33, { cls: 'is-faint' }), ...(k === 1 ? [arr(76 + dx, 47, 62 + dx, 47, { cls: 'is-faint' })] : [])] : [];
    return [[...team(dx), ...fw], ['', 'Takım kendi yarısında toplanır; ileriye çok az oyuncu çıkar.', 'Önce denge: hücuma sınırlı sayıda oyuncu katılır.', 'Hücum ile savunma arasında denge.', 'Bekler ve orta saha da ileri çıkar; ceza sahasına daha çok oyuncu girer.', 'Neredeyse herkes hücumda; arkada çok az oyuncu kalır.'][k] || '']; },
  tempo: (v) => { const P = [[30, 49], [46, 36], [62, 46], [80, 34], [98, 40]]; const k = Number(v) || 2; const seg = k + 1;
    const a = P.slice(0, seg).map((p, i) => arr(p[0] + 2, p[1], P[i + 1][0] - 3, P[i + 1][1], { cls: k === 1 ? 'is-faint' : 'is-ball' }));
    return [[...P.slice(0, seg + 1).map(([x, y]) => us(x, y)), them(56, 24), them(72, 56), them(88, 46), ball(30, 49), ...a, ...(k === 3 ? [arr(84, 26, 104, 22)] : [])],
      k === 1 ? 'Top sakin dolaşır; rakip yerleşir ama top kaybı az.' : k === 3 ? 'Az dokunuşla hızlı ilerleriz; rakip yerleşemez, hata payı artar.' : 'Tempo duruma göre ayarlanır.']; },
  cross: (v) => { const k = Number(v); const box = [us(100, 36), us(105, 48), them(108, 40), them(111, 50)];
    const a = k === 0 ? [arr(97, 12, 88, 30, { cls: 'is-run' }), arr(88, 31, 100, 37, { cls: 'is-ball' })]
      : k === 2 ? [arr(97, 11, 101, 32, { q: [104, 18], cls: 'is-ball' }), arr(97, 11, 106, 44, { q: [112, 20], cls: 'is-ball' }), arr(97, 11, 103, 54, { q: [116, 30], cls: 'is-ball' })]
        : [arr(97, 11, 105, 44, { q: [110, 22], cls: 'is-ball' })];
    return [[us(96, 10), ball(96, 10), ...box, ...a], k === 0 ? 'Kanat oyuncusu orta yerine içeri girip pas arar.' : k === 2 ? 'Fırsat buldukça ceza sahasına orta açarız.' : 'Orta, uygun anda yapılır.']; },
  shoot: (v) => { const k = Number(v); const g = [119, 40];
    const a = k === 0 ? [arr(72, 40, 98, 40, { cls: 'is-run' }), arr(100, 40, ...g, { cls: 'is-ball' })]
      : k === 2 ? [arr(72, 40, ...g, { cls: 'is-ball' }), arr(80, 24, 119, 36, { cls: 'is-ball' })] : [arr(88, 34, ...g, { cls: 'is-ball' })];
    return [[us(72, 40), us(80, 24), us(88, 34), them(104, 34), them(104, 48), ball(72, 40), ...a], k === 0 ? 'Şut için ceza sahasına kadar sokulmaya çalışırız.' : k === 2 ? 'Fırsat görünce uzaktan da şut çekeriz.' : 'Şut kararını oyuncu verir.']; },
  dribble: (v) => { const k = Number(v);
    const a = k === 0 ? [arr(62, 40, 80, 24, { cls: 'is-ball' })] : k === 2 ? [arr(62, 40, 76, 30, { q: [68, 44], cls: 'is-run' }), arr(77, 30, 94, 48, { q: [90, 30], cls: 'is-run' })] : [arr(62, 40, 78, 32, { q: [70, 44], cls: 'is-run' }), arr(79, 31, 92, 22, { cls: 'is-ball' })];
    return [[us(60, 40), us(82, 22), them(72, 36), them(86, 42), ball(60, 40), ...a], k === 0 ? 'Topu taşımak yerine pas veririz; top kaybı az.' : k === 2 ? 'Bire birde adam eksiltmeye çalışırız.' : 'Çalım, fırsat olunca denenir.']; },
  playOut: (v) => v
    ? [[us(6, 40, { cls: 'is-hi' }), us(20, 22), us(20, 58), us(34, 40), them(40, 26), them(40, 54), ball(6, 40), arr(8, 38, 18, 25, { cls: 'is-ball' }), arr(22, 24, 32, 37, { cls: 'is-ball' })], 'Kaleci topu kısa pasla stoperlere verir; oyunu geriden kurarız.']
    : [[us(6, 40, { cls: 'is-hi' }), us(20, 22), us(20, 58), us(82, 40), them(84, 46), them(40, 40), ball(6, 40), arr(8, 39, 80, 39, { q: [44, 2], cls: 'is-ball' })], 'Kaleci topu ileriye uzun gönderir; kendi alanımızda risk almayız.'],
  waste: (v) => { const k = Number(v);
    if (!k) return [[...team(6), ball(58, 40), arr(60, 40, 90, 40, { cls: 'is-ball' })], 'Zaman geçirmeyiz; skor ne olursa olsun oynamaya devam ederiz.'];
    return [[...clock(k === 2 ? 0.8 : 0.45), us(110, 72), them(100, 64), them(104, 76), ball(114, 75), us(86, 52), arr(98, 62, 106, 68, { cls: 'is-faint' }), ...(k === 2 ? [arr(84, 50, 72, 40, { cls: 'is-faint' })] : [])],
      k === 2 ? 'Topu köşede saklar, her duran topu uzatırız.' : 'Uygun anlarda oyunu biraz yavaşlatırız.']; },
  press: (v) => { const k = Number(v) || 2; const from = [[60, 30], [60, 50], [82, 26], [82, 54]];
    return [[...team(12, 0.85), them(72, 40), ball(74, 40), ...from.slice(0, k === 3 ? 4 : k).map(([x, y]) => arr(x, y, 70 + (x > 70 ? 4 : -2), 40 + (y < 40 ? -3 : 3), { cls: k === 1 ? 'is-faint' : 'is-run' }))],
      k === 1 ? 'Topa tek oyuncu çıkar, diğerleri yerini korur.' : k === 3 ? 'Topu taşıyana birden fazla oyuncu sertçe basar.' : 'Topa yakın oyuncu basar, yanındaki destek verir.']; },
  tackle: (v) => { const k = Number(v) || 2;
    const a = k === 1 ? [arr(54, 40, 62, 40, { cls: 'is-faint' })] : k === 3 ? [arr(54, 46, 72, 42, { q: [62, 52], cls: 'is-run' })] : [arr(54, 40, 67, 40)];
    return [[us(52, 40, { cls: k === 3 ? 'is-hi' : '' }), them(74, 40), ball(77, 41), ...a, ...(k === 3 ? [s('text', { x: 60, y: 60, class: 'dg-t' }, 'kayarak')] : [])],
      k === 1 ? 'Ayakta kalıp yolu kapatırız; faul az, top kazanma da az.' : k === 3 ? 'Topa sert gireriz; daha çok top kazanılır, kart riski artar.' : 'Müdahale sertliği duruma göre.']; },
  marking: (v) => v === 'man'
    ? [[...[[34, 20, 44, 18], [34, 40, 44, 42], [34, 60, 44, 62], [60, 30, 70, 28], [60, 50, 70, 52]].flatMap(([a, b, c, d]) => [s('line', { x1: a, y1: b, x2: c, y2: d, class: 'dg-pair' }), us(a, b), them(c, d)])], 'Herkes bir rakibi üstlenir ve onu takip eder.']
    : [[...[[22, 6], [22, 30], [22, 54], [48, 6], [48, 30], [48, 54]].map(([x, y]) => s('rect', { x, y, width: 24, height: 22, class: 'dg-zone' })), ...[[34, 17], [34, 41], [34, 65], [60, 17], [60, 41], [60, 65]].map(([x, y]) => us(x, y)), them(50, 28), them(74, 52)], 'Herkes kendi bölgesini korur; bölgesine gireni alır.'],
  creative: (v) => { const k = Number(v) || 2;
    const a = k === 1 ? [arr(62, 40, 80, 40, { cls: 'is-ball' })] : k === 3 ? [arr(62, 40, 78, 22, { q: [64, 24], cls: 'is-run' }), arr(62, 40, 96, 52, { q: [76, 62], cls: 'is-ball' }), arr(62, 40, 84, 36, { q: [72, 30], cls: 'is-faint' })] : [arr(62, 40, 82, 30, { cls: 'is-ball' }), arr(62, 40, 80, 52, { cls: 'is-faint' })];
    return [[...team(4), us(62, 40, { cls: 'is-hi' }), ball(62, 40), them(74, 30), them(74, 50), ...a], k === 1 ? 'Oyuncular plana sadık kalır; sürpriz az, hata da az.' : k === 3 ? 'Oyunculara serbestlik: beklenmedik paslar ve koşular, ama daha çok top kaybı.' : 'Plan ile serbestlik arasında denge.']; },
  distTo: (v) => { const src = [12, 40]; const T = { cbs: [[24, 24], [24, 56]], fbs: [[34, 8], [34, 72]], playmaker: [[50, 40]], targetman: [[92, 40]] };
    const tg = T[v] || [[24, 24], [50, 40], [92, 40]]; const cls = T[v] ? 'is-ball' : 'is-faint';
    return [[us(12, 40, { cls: 'is-hi' }), ball(12, 40), ...tg.map(([x, y]) => us(x, y)), ...tg.map(([x, y]) => arr(src[0] + 2, src[1], x - 3, y, { cls, q: x > 80 ? [52, 8] : undefined })), them(66, 34), them(66, 48)],
      { cbs: 'Kurulum stoperlerden başlar.', fbs: 'Top önce beklere, kanatlara açılır.', playmaker: 'Top ilk fırsatta oyun kurucuya verilir.', targetman: 'Top doğrudan hedef forvete gönderilir.' }[v] || 'Kurulumda hedef duruma göre seçilir.']; },
  gkDist: (v) => { const a = v === 'short' ? [arr(8, 40, 20, 28, { cls: 'is-ball' })] : v === 'long' ? [arr(8, 40, 80, 32, { q: [44, 0], cls: 'is-ball' })] : [arr(8, 40, 20, 28, { cls: 'is-faint' }), arr(8, 40, 80, 32, { q: [44, 0], cls: 'is-faint' })];
    return [[us(6, 40, { cls: 'is-hi' }), ball(6, 40), us(22, 26), us(22, 54), us(82, 32), them(84, 38), ...a], v === 'short' ? 'Kaleci topu yakındaki savunmacıya verir.' : v === 'long' ? 'Kaleci topu orta sahanın ilerisine uzun gönderir.' : 'Kaleci duruma göre kısa ya da uzun oynar.']; },
  earlyCross: (v) => v
    ? [[us(80, 10), ball(80, 10), us(100, 36), us(104, 48), them(106, 40), arr(80, 11, 104, 44, { q: [100, 14], cls: 'is-ball' })], 'Kanat oyuncusu çizgiye inmeden, savunma yerleşmeden orta açar.']
    : [[us(80, 10), ball(80, 10), us(100, 36), us(104, 48), them(106, 40), arr(82, 9, 106, 9, { cls: 'is-run' }), arr(107, 11, 102, 40, { cls: 'is-ball' })], 'Kanat oyuncusu çizgiye kadar gidip ortayı oradan yapar.'],
  workBox: (v) => v
    ? [[us(78, 40), us(96, 30), us(100, 50), them(104, 38), them(104, 46), ball(78, 40), arr(80, 40, 94, 31, { cls: 'is-ball' }), arr(97, 32, 102, 48, { cls: 'is-ball' })], 'Şut için acele etmeyiz; topu paslarla ceza sahasına kadar taşırız.']
    : [[us(78, 40), us(96, 30), them(104, 38), them(104, 46), ball(78, 40), arr(80, 40, 119, 40, { cls: 'is-ball' })], 'Fırsat çıkınca ceza sahası dışından da bitiririz.'],
  gkSpeed: (v) => v === 'quick'
    ? [[us(6, 40, { cls: 'is-hi' }), ball(6, 40), us(60, 12), them(40, 30), them(46, 52), arr(8, 39, 58, 13, { cls: 'is-ball' }), arr(62, 12, 86, 10)], 'Kaleci topu hemen oyuna sokar; rakip yerleşmeden kontra başlar.']
    : v === 'slow' ? [[us(6, 40, { cls: 'is-hi' }), ball(6, 40), us(30, 24), us(30, 56), us(44, 40), arr(56, 24, 40, 24, { cls: 'is-faint' }), arr(56, 56, 40, 56, { cls: 'is-faint' }), ...clock(0.35)], 'Kaleci bekler; takım yerini alır, tempo düşer.']
      : [[us(6, 40, { cls: 'is-hi' }), ball(6, 40), us(30, 24), us(30, 56), arr(8, 40, 28, 26, { cls: 'is-faint' })], 'Kaleci topu duruma göre oyuna sokar.'],
  stepUp: (v) => { const k = Number(v) || 2; const x = 28;
    return [[vline(x, 'dg-line'), ...team(0, 1, [8, 9]), them(60, 30), them(62, 50), ball(62, 50), ...(k === 3 ? [arr(26, 20, 38, 20), arr(26, 60, 38, 60)] : k === 1 ? [arr(30, 20, 18, 20), arr(30, 60, 18, 60)] : [])],
      k === 3 ? 'Top geriye oynanınca savunma hattı hemen öne çıkar.' : k === 1 ? 'Savunma hattı geri çekilip arkayı korur.' : 'Savunma hattı duruma göre çıkar.']; },
  trigger: (v) => { const k = Number(v) || 2; const hit = [[70, 20], [74, 40], [70, 60]].slice(0, k);
    return [[...team(10, 0.85), ...[[70, 20], [74, 40], [70, 60]].map(([x, y]) => them(x, y)), ...hit.map(([x, y]) => arr(x - 12, y + (y < 40 ? 6 : y > 40 ? -6 : 0), x - 4, y, { cls: 'is-run' })), ball(76, 40)],
      k === 1 ? 'Yalnızca belirgin fırsatlarda basarız.' : k === 3 ? 'Rakip topu her aldığında birisi hemen basar.' : 'Basma anı duruma göre seçilir.']; },
  preventShort: (v) => v
    ? [[them(114, 40), them(100, 24), them(100, 56), ball(112, 42), us(96, 24, { cls: 'is-hi' }), us(96, 56, { cls: 'is-hi' }), us(90, 40), arr(88, 24, 94, 24), arr(88, 56, 94, 56)], 'Kale vuruşunda stoperleri tutarız; rakibi uzun oynamaya zorlarız.']
    : [[them(114, 40), them(100, 24), them(100, 56), ball(112, 42), us(76, 28), us(76, 52), us(72, 40), arr(112, 41, 102, 26, { cls: 'is-faint' })], 'Kale vuruşunda geri çekiliriz; rakip kısa oynayabilir.'],
  tightMark: (v) => v
    ? [[...[[40, 20], [40, 40], [40, 60]].flatMap(([x, y]) => [them(x + 6, y), us(x + 1, y)]), arr(30, 40, 38, 40, { cls: 'is-faint' })], 'Oyuncular rakibine yapışık durur; topu rahat alamaz.']
    : [[...[[40, 20], [40, 40], [40, 60]].flatMap(([x, y]) => [them(x + 10, y), us(x - 6, y)])], 'Oyuncular rakibe mesafe bırakır; arkaya koşuya karşı güvenli.'],
  force: (v) => [[...team(8), them(70, 34), ball(72, 34), arr(72, 31, 82, 12, { cls: 'is-faint' }), arr(72, 37, 82, 46, { cls: 'is-faint' })], 'Rakibi bir yöne zorlamayız; baskı topun yerine göre gelir.'],
};

/** Which instruction ids have a diagram. */
export const HAS_DIAGRAM = new Set(Object.keys(D));
/**
 * Card diagram for the tactics instruction grid: the SVG and its one-line text. Uses the shared diagrams first, then the
 * card-only ones; ids nobody drew get a quiet empty pitch so every card keeps the same height.
 * @param {string} id @param {any} v @returns {{svg:Element, text:string}}
 */
export function cardDiagram(id, v) {
  AH = `dg-ah-${++uid}`;
  const r = (D[id] && D[id](v)) || (D2[id] && D2[id](v)) || null;
  return r ? { svg: pitch(...r[0]), text: r[1] } : { svg: pitch(), text: '' };
}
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

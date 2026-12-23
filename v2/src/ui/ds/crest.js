/**
 * Procedural club crests (SVG strings, pure, no DOM). Every crest is an original emblem built from a club's name and
 * colours: a silhouette, a field division, a charge (a heraldic-style symbol drawn here as SVG paths, a monogram or
 * the founding year), a rim, an inner line, ring lettering on the roundels, a scroll, stars and soft shading. No real
 * club's badge is copied or imitated, in any data mode: real names only appear as lettering.
 *
 *   crestSvg(club, size)     // '<svg …>' string, cached; size ≤ 30 gets the simplified mini drawing, < 72 the mid one
 *   crestSpec(club)          // the resolved design (shape, division, symbol, layout, colours …)
 *   CREST_OPTIONS            // every choice an editor can offer: shapes, divisions, symbols, layouts, rims
 *   crestBadge(club)         // a tiny drawing set for canvases (kit chest badge in 3D): {shape, field, rim, sym, detail, symbol}
 *
 * A club may carry explicit choices in club.design.crest ({shape, division, symbol, layout, rim, stars, year, text,
 * colors:[c1,c2,c3]}); each one given overrides the seeded choice, the rest stay seeded. The seed is the club name, so
 * the same club gets the same crest everywhere (the match HUD only knows name and colours).
 * @module ui/ds/crest
 */
import { tl } from '../../i18n/i18n.js';

// ---------------------------------------------------------------------------------------------- small helpers
function hash(x) { let v = 2166136261; for (const c of String(x)) { v ^= c.charCodeAt(0); v = Math.imul(v, 16777619); } return v >>> 0; }
function rng(seed) { let a = hash(seed); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const wpick = (r, a) => { let t = 0; for (const [, w] of a) t += w; let x = r() * t; for (const [v, w] of a) { x -= w; if (x <= 0) return v; } return a[a.length - 1][0]; };
const HEX = /^#[0-9a-f]{6}$/i;
const norm = (c, d) => { c = String(c || ''); if (/^#[0-9a-f]{3}$/i.test(c)) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; return HEX.test(c) ? c.toUpperCase() : d; };
const rgbOf = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** relative luminance */
export function lum(h) { return rgbOf(norm(h, '#808080')).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0); }
const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a, b, t) => { const A = rgbOf(a), B = rgbOf(b); return '#' + A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, '0')).join('').toUpperCase(); };
const f1 = (n) => +n.toFixed(2);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const INK = '#13171A', PAPER = '#F6F2E7', GOLD = '#E2B24A', SILVER = '#DDE2E5';
const FONT = 'Sofia Sans Extra Condensed,Sofia Sans Condensed,Arial Narrow,sans-serif';
/** regular polygon / star points */
const starPts = (cx, cy, ro, ri, n, rot = -90) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = (rot + i * 180 / n) * Math.PI / 180, r = i & 1 ? ri : ro; p.push(`${f1(cx + r * Math.cos(a))} ${f1(cy + r * Math.sin(a))}`); } return `M${p.join('L')}Z`; };
const circ = (cx, cy, r) => `M${f1(cx - r)} ${f1(cy)}a${r} ${r} 0 1 0 ${f1(2 * r)} 0a${r} ${r} 0 1 0 ${f1(-2 * r)} 0Z`;
const mirror = (d) => d.replace(/([MLHVCSQTAZmlhvcsqtaz])([^MLHVCSQTAZmlhvcsqtaz]*)/g, (m, c, args) => {
  const n = args.trim() ? args.trim().split(/[\s,]+/).map(Number) : [];
  if (c === 'H') return `H${n.map((x) => f1(100 - x)).join(' ')}`;
  if (c === 'h') return `h${n.map((x) => f1(-x)).join(' ')}`;
  if (c === 'V' || c === 'v' || c === 'Z' || c === 'z') return c + n.join(' ');
  if (c === 'A' || c === 'a') { const o = []; for (let i = 0; i < n.length; i += 7) o.push(n[i], n[i + 1], n[i + 2], n[i + 3], n[i + 4] ? 0 : 1, c === 'A' ? f1(100 - n[i + 5]) : f1(-n[i + 5]), n[i + 6]); return c + o.join(' '); }
  return c + n.map((x, i) => (i % 2 === 0 ? (c === c.toUpperCase() ? f1(100 - x) : f1(-x)) : x)).join(' ');
});

// ---------------------------------------------------------------------------------------------- silhouettes
// 100×100 design box. cy = the centre the inner field shrinks towards; round = takes ring lettering.
const SHAPES = {
  heater: { d: 'M10 7H90V44C90 70 72 87 50 97C28 87 10 70 10 44Z', cy: 50 },
  french: { d: 'M10 7H90V66C90 79 80 85 66 87C58 88 53 91 50 97C47 91 42 88 34 87C20 85 10 79 10 66Z', cy: 50 },
  iberian: { d: 'M10 7H90V57A40 40 0 0 1 10 57Z', cy: 51 },
  germanic: { d: 'M8 9Q30 3 50 11Q70 3 92 9V50C92 74 74 89 50 97C26 89 8 74 8 50Z', cy: 52 },
  english: { d: 'M10 15L24 7H76L90 15V50C90 74 72 89 50 97C28 89 10 74 10 50Z', cy: 51 },
  modern: { d: 'M19 6H81Q93 6 93 18V57Q93 82 50 97Q7 82 7 57V18Q7 6 19 6Z', cy: 50 },
  pentagon: { d: 'M50 3L95 18V60L50 97L5 60V18Z', cy: 52 },
  cut: { d: 'M27 5H73L93 25V62L50 97L7 62V25Z', cy: 51 },
  round: { d: circ(50, 50, 46), cy: 50, round: true },
  roundel: { d: circ(50, 50, 47), cy: 50, round: true, ring: true },
  oval: { d: 'M50 3C73 3 89 23 89 50S73 97 50 97 11 77 11 50 27 3 50 3Z', cy: 50 },
  lozenge: { d: 'M50 3L94 50L50 97L6 50Z', cy: 50 },
};
const DIVS = ['plain', 'pale', 'stripes', 'pinstripes', 'hoops', 'bend', 'perbend', 'chevron', 'quarters', 'saltire', 'cross', 'fess', 'checky', 'chief'];
const LAYOUTS = ['emblem', 'plate', 'chief', 'monogram', 'scroll'];
const RIMS = ['gold', 'silver', 'ink', 'club'];

// ---------------------------------------------------------------------------------------------- symbols
// Each symbol is drawn in the 100×100 box: body (filled in the charge colour), tone (second, darker tone of the charge
// colour), detail (filled in the detail colour), lines (stroked in the detail colour), strokes (thick strokes in the
// charge colour, outlined like the body) and shade (detail colour at low alpha). mini: a simpler body for tiny crests.
function eagle() {
  // displayed eagle, head turned to the dexter: raised wings with long finger feathers, fanned tail, talons
  const wing = 'M44 44C40 30 30 15 12 6L3 15L13 21L1 29L13 33L3 43L15 45L7 56L19 55L15 67L27 62L27 71L42 62Z';
  const cov = 'M44 46C40 34 32 24 20 17L23 29L30 39L37 48L43 54Z';
  const lines = 'M36 46L12 21M36 50L13 33M37 54L15 45M38 57L19 55M39 60L27 63';
  return {
    tone: `${cov}${mirror(cov)}`,
    body: `${wing}${mirror(wing)}M50 34C58 34 61 44 61 53C61 64 57 71 50 75C43 71 39 64 39 53C39 44 42 34 50 34Z M43 72L34 92L43 87L50 95L57 87L66 92L57 72Z M42 33C41 22 46 15 53 15C58 15 62 18 64 22L72 25C73 29 71 33 67 33L63 31C61 34 58 36 56 38H44Z`,
    detail: `${circ(55, 22.5, 1.8)}M51 19.5L60 19L56 21.5Z M63 29L69 30L67 33Z`,
    lines: `${lines}${mirror(lines)}M45 81L50 92L55 81M50 75V92M45 44Q50 48 55 44M44 52Q50 56 56 52M45 60Q50 64 55 60M63 27L68 27`,
    strokes: { w: 3.4, d: 'M44 70L39 78M56 70L61 78M39 78L35 77M39 78L37 81M61 78L65 77M61 78L63 81' },
    shade: 'M50 38C56 40 58 48 57 56C56 64 54 69 50 72Z',
    mini: `${wing}${mirror(wing)}M50 26C59 26 62 42 62 54C62 64 57 72 50 77C43 72 38 64 38 54C38 42 41 26 50 26Z M42 72L36 90L50 95L64 90L58 72Z`,
  };
}
function lion() {
  // lion's head affronty: a ring of mane flames, the face, ears, brow, eyes and muzzle
  let mane = ''; const N = 18;
  for (let i = 0; i < N; i++) { const a0 = (i / N) * Math.PI * 2 - Math.PI / 2, a1 = ((i + 0.5) / N) * Math.PI * 2 - Math.PI / 2, a2 = ((i + 1) / N) * Math.PI * 2 - Math.PI / 2;
    const P = (a, r) => `${f1(50 + r * Math.cos(a))} ${f1(52 + r * Math.sin(a) * 1.04)}`;
    mane += i === 0 ? `M${P(a0, 29)}` : ''; mane += `Q${P(a0 + 0.05, 38)} ${P(a1 + 0.12, 42)}Q${P(a1 + 0.02, 34)} ${P(a2, 29)}`; }
  mane += 'Z';
  const face = 'M50 27C61 27 68 35 68 46C68 55 65 60 63 64C61 71 56 77 50 77C44 77 39 71 37 64C35 60 32 55 32 46C32 35 39 27 50 27Z';
  const ears = `${circ(35, 31, 5.5)}${circ(65, 31, 5.5)}`;
  return {
    tone: mane, body: `${ears}${face}`,
    detail: 'M38 44Q43 40 47 45Q43 47 38 44Z M62 44Q57 40 53 45Q57 47 62 44Z M44 58H56L50 65Z M50 65V69M44 72Q50 75 56 72Q50 70 44 72Z',
    lines: 'M36 39Q42 34 47 39M64 39Q58 34 53 39M50 65Q46 70 41 67M50 65Q54 70 59 67M46 32L48 38M54 32L52 38',
    shade: 'M50 27C61 27 68 35 68 46C68 55 65 60 63 64C61 71 56 77 50 77Z',
    mini: `${mane}${face}`,
  };
}
function wolf() {
  const head = 'M50 90L41 77L31 64L22 50L27 46L18 36L21 9L38 27H62L79 9L82 36L73 46L78 50L69 64L59 77Z';
  return {
    body: head,
    detail: 'M24 17L35 29L27 35Z M76 17L65 29L73 35Z M34 47L45 51L37 54Z M66 47L55 51L63 54Z M44 80H56L50 88Z',
    lines: 'M50 33V79M38 64L50 71L62 64M28 52L34 56M72 52L66 56',
    shade: 'M50 27H62L79 9L82 36L73 46L78 50L69 64L59 77L50 90Z',
    mini: head,
  };
}
function tower() {
  const t = (x0, x1, y0, n) => { const w = (x1 - x0) / (2 * n - 1); let d = `M${x0} 88V${y0}`; for (let i = 0; i < n; i++) { const a = x0 + i * 2 * w; d += `H${f1(a)}V${y0 - 8}H${f1(a + w)}V${y0}`; } return `${d.replace(/V\d+H/, (m) => m)}H${x1}V88Z`; };
  const body = `${t(14, 34, 46, 2)}${t(66, 86, 46, 2)}${t(34, 66, 32, 3)}M30 60H70V88H30Z`;
  return {
    body,
    detail: 'M43 88V73A7 7 0 0 1 57 73V88Z M47 42H53V54H47Z M21 56H27V65H21Z M73 56H79V65H73Z',
    lines: 'M14 88H86M30 70H43M57 70H70M34 50H66',
    shade: 'M66 46V88H86V46Z M50 32V60H66V32Z',
    mini: body,
  };
}
function ship() {
  const sails = 'M30 23Q50 19 70 23Q65 34 70 45Q50 41 30 45Q35 34 30 23Z M25 48Q50 44 75 48Q70 57 75 66Q50 62 25 66Q30 57 25 48Z';
  return {
    body: `M10 68H90L78 84H24Z ${sails} M50 9L64 13L50 17Z`,
    strokes: { w: 3.2, d: 'M50 10V68' },
    detail: 'M24 74H82',
    lines: 'M34 34H66M30 57H70M50 23V45M50 48V66M16 90Q24 86 32 90T48 90T64 90T80 90',
    shade: 'M50 68H90L78 84H50Z',
    mini: `M10 66H90L78 84H24Z M28 20Q50 16 72 20Q66 40 72 60Q50 56 28 60Q34 40 28 20Z`,
  };
}
function anchor() {
  return {
    strokes: { w: 6.5, d: `${circ(50, 19, 7)}M50 27V84M33 35H67M20 60Q24 84 50 86Q76 84 80 60` },
    body: 'M12 64L20 50L29 64Z M71 64L80 50L88 64Z',
    lines: 'M50 34V80',
    mini: 'M12 64L20 50L29 64Z M71 64L80 50L88 64Z',
    miniStrokes: { w: 9, d: `${circ(50, 19, 7)}M50 27V84M31 36H69M20 60Q24 84 50 86Q76 84 80 60` },
  };
}
function oak() {
  const canopy = `${circ(50, 30, 17)}${circ(32, 40, 14)}${circ(68, 40, 14)}${circ(38, 55, 13)}${circ(62, 55, 13)}${circ(50, 47, 16)}${circ(24, 54, 9)}${circ(76, 54, 9)}`;
  return {
    body: `${canopy}M44 90L46 64Q50 60 54 64L56 90Z M34 92Q44 88 46 82H54Q56 88 66 92Z`,
    detail: `${circ(40, 36, 2.6)}${circ(60, 36, 2.6)}${circ(50, 52, 2.6)}${circ(32, 50, 2.2)}${circ(68, 50, 2.2)}`,
    lines: 'M50 64V52M50 60L41 51M50 58L60 49M44 30Q50 26 56 30M30 44Q34 40 38 42M62 42Q66 40 70 44',
    shade: `M50 31A16 16 0 0 1 66 47A14 14 0 0 1 82 40A14 14 0 0 1 75 63A13 13 0 0 1 50 63Z`,
    mini: `${circ(50, 34, 20)}${circ(30, 48, 15)}${circ(70, 48, 15)}${circ(50, 54, 17)}M44 90L46 62H54L56 90Z`,
  };
}
function key() {
  return {
    body: `${circ(50, 25, 15)}M46 38H54V88H46Z M54 66H68V72H62V77H68V83H54Z`,
    detail: `${circ(50, 25, 6)}M47 25H53M50 22V28`,
    lines: 'M44 44H56M44 48H56',
    shade: 'M50 10A15 15 0 0 1 50 40Z M50 38H54V88H50Z',
    mini: `${circ(50, 24, 16)}M45 38H55V88H45Z M55 64H71V71H64V76H71V84H55Z`,
    miniDetail: circ(50, 24, 6),
  };
}
function crown() {
  const top = 'M18 70L13 32L31 50L50 20L69 50L87 32L82 70Z';
  return {
    body: `${top}M17 70H83V84H17Z ${circ(13, 29, 4.5)}${circ(50, 17, 5)}${circ(87, 29, 4.5)}`,
    detail: `M47 77L50 73L53 77L50 81Z ${circ(32, 77, 2.4)}${circ(68, 77, 2.4)} M50 40L54 50L50 60L46 50Z`,
    lines: 'M17 73H83M17 81H83M31 50L33 70M69 50L67 70',
    shade: 'M50 20L69 50L87 32L82 70H50Z',
    mini: `${top}M17 68H83V86H17Z`,
  };
}
function wheel() {
  let sp = ''; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; sp += `M${f1(50 + 9 * Math.cos(a))} ${f1(50 + 9 * Math.sin(a))}L${f1(50 + 30 * Math.cos(a))} ${f1(50 + 30 * Math.sin(a))}`; }
  return {
    strokes: { w: 7, d: `${circ(50, 50, 32)}${sp}` },
    body: circ(50, 50, 10),
    detail: circ(50, 50, 3.5),
    lines: circ(50, 50, 37.5),
    mini: circ(50, 50, 11),
    miniStrokes: { w: 9, d: `${circ(50, 50, 31)}M50 20V80M20 50H80M29 29L71 71M71 29L29 71` },
  };
}
function gear() {
  let d = ''; const N = 10; for (let i = 0; i < N * 4; i++) { const a = (i / (N * 4)) * Math.PI * 2, r = (i % 4 < 2) ? 40 : 31; d += `${i ? 'L' : 'M'}${f1(50 + r * Math.cos(a + Math.PI / (N * 4)))} ${f1(50 + r * Math.sin(a + Math.PI / (N * 4)))}`; }
  return { body: d + 'Z', detail: `${circ(50, 50, 14)}`, lines: circ(50, 50, 22), shade: 'M50 10A40 40 0 0 1 50 90Z', mini: d + 'Z', miniDetail: circ(50, 50, 13) };
}
function wave() {
  const w = (y) => `M10 ${y}Q20 ${y - 11} 30 ${y}T50 ${y}T70 ${y}T90 ${y}`;
  return { strokes: { w: 7, d: `${w(34)}${w(52)}${w(70)}` }, mini: '', miniStrokes: { w: 10, d: `${w(32)}${w(54)}${w(76)}` } };
}
function mountain() {
  const m = 'M5 84L35 30L49 52L62 36L95 84Z';
  return {
    body: m,
    detail: 'M35 30L27 45L33 42L37 48L43 41Z M62 36L56 46L61 44L64 49L69 45Z',
    lines: 'M5 84H95',
    shade: 'M35 30L49 52L44 84H62L62 36L95 84H60Z',
    strokes: { w: 3, d: 'M14 92H86' },
    mini: m,
  };
}
function sun() {
  let rays = ''; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 33 : 42, w = 0.13;
    rays += `M${f1(50 + 19 * Math.cos(a - w))} ${f1(50 + 19 * Math.sin(a - w))}L${f1(50 + r * Math.cos(a))} ${f1(50 + r * Math.sin(a))}L${f1(50 + 19 * Math.cos(a + w))} ${f1(50 + 19 * Math.sin(a + w))}Z`; }
  return { body: `${rays}${circ(50, 50, 20)}`, lines: circ(50, 50, 14.5), shade: 'M50 30A20 20 0 0 1 50 70Z', mini: `${rays}${circ(50, 50, 21)}` };
}
function star() { const d = starPts(50, 53, 40, 16.5, 5); return { body: d, shade: 'M50 13L59.7 39.6L88 40.7L65.7 58.1L73.5 85.4L50 69.6Z', lines: 'M50 53L50 19M50 53L80 43M50 53L69 79M50 53L31 79M50 53L20 43', mini: starPts(50, 54, 44, 19, 5) }; }
function ball() {
  const P = (r, k, off = -90) => Array.from({ length: k }, (_, i) => { const a = (off + i * 360 / k) * Math.PI / 180; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; });
  const pent = P(11, 5); const outer = P(30, 5, -54);
  let det = `M${pent.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z`;
  for (const o of outer) { const a = Math.atan2(o[1] - 50, o[0] - 50); const q = [[a - 0.22, 31], [a + 0.22, 31], [a + 0.12, 37], [a - 0.12, 37]].map(([b, r]) => [50 + r * Math.cos(b), 50 + r * Math.sin(b)]); det += `M${q.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z`; }
  let ln = ''; pent.forEach((p, i) => { const o = P(26, 5)[i]; ln += `M${f1(p[0])} ${f1(p[1])}L${f1(o[0])} ${f1(o[1])}`; });
  return { body: circ(50, 50, 37), detail: det, lines: ln, shade: 'M50 13A37 37 0 0 1 50 87Z', mini: circ(50, 50, 38), miniDetail: `M${pent.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z` };
}
function lighthouse() {
  const tw = 'M40 86L44 40H56L60 86Z';
  return {
    body: `${tw}M40 30H60V40H40Z M38 30L50 18L62 30Z M30 86H70V92H30Z`,
    detail: 'M43.2 52H56.8L57.6 60H42.4Z M41.5 70H58.5L59.3 78H40.7Z M45 32H55V38H45Z',
    strokes: { w: 2.6, d: 'M38 34L14 26M38 36L14 42M62 34L86 26M62 36L86 42' },
    shade: 'M50 40H56L60 86H50Z',
    mini: `M38 88L43 38H57L62 88Z M38 26H62V38H38Z M36 26L50 12L64 26Z`,
  };
}
function bull() {
  const head = 'M50 86C42 86 38 80 37 72L33 52L22 44C16 40 12 32 12 20C18 30 26 34 34 34H66C74 34 82 30 88 20C88 32 84 40 78 44L67 52L63 72C62 80 58 86 50 86Z';
  return {
    body: head,
    detail: `${circ(41, 50, 2.6)}${circ(59, 50, 2.6)}${circ(45, 78, 2.2)}${circ(55, 78, 2.2)}`,
    lines: 'M44 40L50 46L56 40M50 46V66',
    shade: 'M50 34H66C74 34 82 30 88 20C88 32 84 40 78 44L67 52L63 72C62 80 58 86 50 86Z',
    mini: head,
  };
}
const SYMBOLS = { eagle, lion, wolf, tower, ship, anchor, oak, key, crown, wheel, gear, wave, mountain, sun, star, ball, lighthouse, bull };
const SYMCACHE = {};
const sym = (k) => SYMCACHE[k] || (SYMCACHE[k] = SYMBOLS[k]());

/** Every choice an editor can offer (Turkish labels). */
export const CREST_OPTIONS = Object.freeze({
  shapes: Object.freeze(Object.keys(SHAPES)),
  divisions: Object.freeze(DIVS),
  symbols: Object.freeze(['none', ...Object.keys(SYMBOLS)]),
  layouts: Object.freeze(LAYOUTS),
  rims: Object.freeze(RIMS),
  labels: Object.freeze({
    heater: 'Klasik kalkan', french: 'Fransız kalkanı', iberian: 'İber kalkanı', germanic: 'Cermen kalkanı', english: 'Omuzlu kalkan', modern: 'Modern kalkan', pentagon: 'Beşgen', cut: 'Kesik köşe',
    round: 'Yuvarlak', roundel: 'Yazılı halka', oval: 'Oval', lozenge: 'Baklava',
    plain: 'Düz', pale: 'Dikey yarım', stripes: 'Çubuklu', pinstripes: 'İnce çubuk', hoops: 'Yatay bant', bend: 'Çapraz bant', perbend: 'Çapraz yarım', chevron: 'Şerit (V)', quarters: 'Dörtlü',
    saltire: 'Çarpı', cross: 'Haç', fess: 'Orta bant', checky: 'Damalı', chief: 'Başlık',
    none: 'Yok', eagle: 'Kartal', lion: 'Aslan', wolf: 'Kurt', tower: 'Kale', ship: 'Gemi', anchor: 'Çapa', oak: 'Meşe', key: 'Anahtar', crown: 'Taç', wheel: 'Çark', gear: 'Dişli', wave: 'Dalga',
    mountain: 'Dağ', sun: 'Güneş', star: 'Yıldız', ball: 'Top', lighthouse: 'Fener', bull: 'Boğa',
    emblem: 'Amblem', plate: 'Madalyon', monogram: 'Monogram', scroll: 'Kurdele',
    gold: 'Altın', silver: 'Gümüş', ink: 'Koyu', club: 'Kulüp rengi',
  }),
});

// ---------------------------------------------------------------------------------------------- design
const NAME_SYM = [[/kartal|eagle|adler|aquila|águia|aigle/i, 'eagle'], [/aslan|lion|leon|löwe|leão/i, 'lion'], [/kurt|wolf|lupo|lobo|wolves/i, 'wolf'], [/liman|port|harbou?r|marin|deniz|sea|mar\b/i, 'anchor'],
  [/kale|castle|castel|burg|tower|kule/i, 'tower'], [/dağ|mount|berg|monte|alp/i, 'mountain'], [/gemi|ship|navy|denizci|mariner/i, 'ship'], [/demir|iron|steel|çelik|maden|mine|industri/i, 'gear'], [/güneş|sun|sol\b/i, 'sun'], [/yıldız|star|stella|estrela|estrella/i, 'star']];
const initials = (club) => {
  const ab = club.abbr || String(club.name || '?').split(/\s+/).filter((w) => w.length > 1 && !/^\d+$/.test(w) && !/^(fc|sk|sc|fk|ac|cf|de|of|the)$/i.test(w)).map((w) => w[0]).join('');
  return String(ab || '?').slice(0, 3).toLocaleUpperCase('tr');
};

// the first create-club vocabulary (Turkish keys, painted emblem index) mapped onto this generator's options
const OLD_SHAPE = { kalkan: 'heater', fransiz: 'french', yuvarlak: 'roundel', rozet: 'pentagon', kesik: 'cut', oval: 'oval', shield: 'heater', classic: 'french', badge: 'pentagon', diamond: 'lozenge' };
const OLD_DIV = { duz: 'plain', dikey: 'pale', capraz: 'perbend', cizgi: 'stripes', kusak: 'hoops', sevron: 'chevron', dortlu: 'quarters', bant: 'bend', cerceve: 'plain', halves: 'pale', band: 'fess' };
const OLD_LAYOUT = { emblem: 'emblem', emblemyil: 'scroll', mono: 'monogram', yil: 'monogram', top: 'chief' };
const SYM_BY_INDEX = ['eagle', 'lion', 'wolf', 'tower', 'ship', 'anchor', 'oak', 'key', 'crown', 'wheel', 'gear', 'wave', 'mountain', 'sun', 'star', 'ball', 'lighthouse', 'bull'];
function compat(D) {
  if (!D || typeof D !== 'object') return {};
  const o = { ...D };
  if (o.shape && !SHAPES[o.shape] && OLD_SHAPE[o.shape]) o.shape = OLD_SHAPE[o.shape];
  if (o.division && !DIVS.includes(o.division) && OLD_DIV[o.division]) o.division = OLD_DIV[o.division];
  if (!o.layout && o.charge && OLD_LAYOUT[o.charge]) o.layout = OLD_LAYOUT[o.charge];
  if (!o.symbol && o.emblem != null && Number.isFinite(+o.emblem)) o.symbol = SYM_BY_INDEX[Math.abs(+o.emblem | 0) % SYM_BY_INDEX.length];
  if (o.symbol === 'tree') o.symbol = 'oak'; if (o.symbol === 'horse') o.symbol = 'bull';
  return o;
}

/**
 * Resolved crest design of a club (seeded by name; club.design.crest overrides any field). Pure.
 * @param {{name?:string, short?:string, abbr?:string, colors?:string[], founded?:number, city?:string, design?:{crest?:any}}} club
 */
export function crestSpec(club) {
  club = club || {}; const name = String(club.name || '?');
  const D = compat((club.design && club.design.crest) || {});
  const r = rng(`${name}|crest2`);
  const cols = D.colors || club.colors || [];
  let A = norm(cols[0], '#566664'), B = norm(cols[1], '#E9F0EE'); const C3 = norm(cols[2], lum(A) > 0.4 ? INK : PAPER);
  if (con(A, B) < 1.35) B = con(A, C3) >= 1.6 ? C3 : lum(A) > 0.4 ? INK : PAPER;
  const shape = D.shape && SHAPES[D.shape] ? D.shape : wpick(r, [['heater', 4], ['french', 2], ['iberian', 2], ['germanic', 1.2], ['english', 1.5], ['modern', 2], ['pentagon', 1], ['cut', 1], ['round', 1.5], ['roundel', 3], ['oval', 0.8], ['lozenge', 0.4]]);
  const division = D.division && DIVS.includes(D.division) ? D.division : wpick(r, [['plain', 3], ['pale', 2], ['stripes', 2.4], ['pinstripes', 0.6], ['hoops', 1.2], ['bend', 1.6], ['perbend', 1], ['chevron', 1.2], ['quarters', 1.2], ['saltire', 0.6], ['cross', 0.5], ['fess', 1], ['checky', 0.4], ['chief', 1]]);
  const named = NAME_SYM.find(([re]) => re.test(name));
  let symbol = D.symbol && (D.symbol === 'none' || SYMBOLS[D.symbol]) ? D.symbol : named && r() < 0.85 ? named[1] : pick(r, ['eagle', 'lion', 'wolf', 'tower', 'ship', 'anchor', 'oak', 'key', 'crown', 'wheel', 'gear', 'wave', 'mountain', 'sun', 'star', 'ball', 'lighthouse', 'bull', 'eagle', 'lion', 'tower', 'star', 'ball']);
  let layout = D.layout && LAYOUTS.includes(D.layout) ? D.layout : wpick(r, [['emblem', 4], ['plate', 2], ['chief', 1.6], ['monogram', 1.2], ['scroll', 2]]);
  if (symbol === 'none' && layout !== 'monogram') layout = 'monogram';
  const rim = D.rim && RIMS.includes(D.rim) ? D.rim : wpick(r, [['gold', 2.4], ['silver', 1.6], ['ink', 2], ['club', 1.4]]);
  const stars = D.stars != null ? Math.max(0, Math.min(5, D.stars | 0)) : wpick(r, [[0, 7], [1, 1.2], [2, 0.8], [3, 0.8], [5, 0.2]]);
  const year = D.year || club.founded || 1880 + Math.floor(r() * 120);
  const text = String(D.text || (name.length <= 20 ? name : club.short && club.short.length <= 20 ? club.short : name.split(/\s+/).slice(0, 2).join(' '))).toLocaleUpperCase('tr');
  return { shape, division, symbol, layout, rim, stars, year, text, initials: String(D.initials || initials(club)).slice(0, 3), c1: A, c2: B, c3: C3, city: club.city || '' };
}

/** metal colours [light, mid, dark] for the rim */
function metal(spec) {
  if (spec.rim === 'gold') return ['#F6DE8D', '#C99A37', '#8A6420'];
  if (spec.rim === 'silver') return ['#F7F9FA', '#B4BEC4', '#6E7980'];
  if (spec.rim === 'ink') return ['#6B767D', '#2A3237', '#14191C'];
  const c = con(spec.c2, spec.c1) > 1.6 ? spec.c2 : spec.c3; return [mix(c, '#FFFFFF', 0.35), c, mix(c, '#000000', 0.45)];
}

/** division drawing in the 100 box (A = first colour, B = second) */
function division(div, A, B, mini) {
  const R = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}Z`;
  let d = '';
  switch (div) {
    case 'pale': d = R(50, -5, 55, 110); break;
    case 'stripes': { const n = mini ? 5 : 7, w = 100 / n; for (let i = 1; i < n; i += 2) d += R(f1(i * w), -5, f1(w), 110); break; }
    case 'pinstripes': for (let x = 12.5; x < 100; x += 12.5) d += R(f1(x - 1.6), -5, 3.2, 110); break;
    case 'hoops': for (let y = 20; y < 100; y += 26) d += R(-5, y, 110, 13); break;
    case 'bend': d = 'M-10 14L14 -10L110 86L86 110Z'; break;
    case 'perbend': d = 'M110 -10V110H-10Z'; break;
    case 'chevron': d = 'M-5 60L50 30L105 60V82L50 52L-5 82Z'; break;
    case 'quarters': d = R(50, -5, 55, 55) + R(-5, 50, 55, 55); break;
    case 'saltire': d = 'M-8 4L4 -8L50 38L96 -8L108 4L62 50L108 96L96 108L50 62L4 108L-8 96L38 50Z'; break;
    case 'cross': d = R(41, -5, 18, 110) + R(-5, 41, 110, 18); break;
    case 'fess': d = R(-5, 38, 110, 24); break;
    case 'checky': for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if ((x + y) & 1) d += R(x * 20, y * 20, 20, 20); break;
    case 'chief': d = R(-5, -5, 110, 36); break;
    default: d = '';
  }
  return `<rect x="-5" y="-5" width="110" height="110" fill="${A}"/>${d ? `<path d="${d}" fill="${B}"/>` : ''}`;
}

/** colour of the charge: the best of paper, gold, the second colour and ink against the colours behind it */
function chargeInk(spec, behind, r) {
  const cands = [PAPER, GOLD, spec.c2, spec.c3, INK];
  const score = (c) => Math.min(...behind.map((b) => con(c, b)));
  const pref = pick(r, [PAPER, GOLD, spec.c2]);
  if (score(pref) >= 2.6) return pref;
  return cands.reduce((a, c) => (score(c) > score(a) ? c : a), cands[0]);
}

// ---------------------------------------------------------------------------------------------- SVG
const CACHE = new Map();
/** Size class: 'mini' ≤ 30 px, 'mid' < 72 px, 'full' above. */
export const crestTier = (size) => (size <= 30 ? 'mini' : size < 72 ? 'mid' : 'full');

/**
 * Crest as an SVG string (viewBox -4 -4 108 108, class k-crest). Cached by club identity and size tier.
 * @param {any} club @param {number} [size] @param {{id?:string}} [o]
 */
export function crestSvg(club, size = 28, o = {}) {
  const tier = crestTier(size);
  const key = `${club?.name}|${(club?.colors || []).join(',')}|${club?.abbr || ''}|${club?.short || ''}|${club?.founded || ''}|${club?.design?.crest ? JSON.stringify(club.design.crest) : ''}|${tier}`;
  let body = CACHE.get(key);
  if (!body) { body = draw(club || {}, tier); if (CACHE.size > 4000) CACHE.clear(); CACHE.set(key, body); }
  const lab = esc(tl('{n} arması', '{n} crest', { n: club?.name || '?' }));
  return `<svg class="k-crest" xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 108 108" width="${size}" height="${size}" role="img" aria-label="${lab}"${o.id != null ? ` data-club="${esc(o.id)}"` : ''}>${body}</svg>`;
}

function draw(club, tier) {
  const s = crestSpec(club); const r = rng(`${club.name || '?'}|crest2|ink`);
  const sh = SHAPES[s.shape]; const id = `kc${hash(`${club.name}|${s.c1}|${s.c2}|${tier}|${JSON.stringify(club.design?.crest || '')}`).toString(36)}`;
  const mini = tier === 'mini', full = tier === 'full';
  const [mL, mM, mD] = metal(mini && s.rim === 'ink' ? { ...s, rim: lum(s.c1) < 0.08 ? 'silver' : 'club' } : s);
  const rimW = mini ? 0.8 : sh.ring ? 0.7 : 0.87;   // inner field scale
  const inner = (k) => `translate(50 ${sh.cy}) scale(${k}) translate(-50 ${-sh.cy})`;
  const ringed = sh.ring && !mini;
  const kF = ringed ? 0.7 : rimW;
  // field division: the chief layout reserves the top band; ring crests keep their division inside the ring
  let div = s.division; if (s.layout === 'chief' && div === 'chief') div = 'plain'; if (mini && (div === 'checky' || div === 'pinstripes')) div = 'stripes';
  const behind = div === 'plain' || div === 'chief' ? [s.c1] : [s.c1, s.c2];
  const out = [];
  out.push(`<defs><clipPath id="${id}f"><path d="${sh.d}" transform="${inner(kF)}"/></clipPath>`,
    `<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mL}"/><stop offset=".45" stop-color="${mM}"/><stop offset=".55" stop-color="${mM}"/><stop offset="1" stop-color="${mD}"/></linearGradient>`,
    `<radialGradient id="${id}g" cx=".32" cy=".18" r=".95"><stop offset="0" stop-color="#fff" stop-opacity="${mini ? 0.18 : 0.3}"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${mini ? 0.18 : 0.3}"/></radialGradient></defs>`);
  // drop shadow and the metal/club rim
  out.push(`<path d="${sh.d}" transform="translate(0 1.6)" fill="#000" fill-opacity=".32"/>`);
  out.push(`<path d="${sh.d}" fill="url(#${id}m)" stroke="${INK}" stroke-opacity=".8" stroke-width="${mini ? 3.2 : 1.6}" stroke-linejoin="round"/>`);
  if (!mini) out.push(`<path d="${sh.d}" transform="${inner(0.955)}" fill="none" stroke="${mD}" stroke-opacity=".6" stroke-width="1"/>`);
  // ring band with lettering (roundels)
  if (ringed) {
    const band = s.rim === 'club' || r() < 0.5 ? mix(s.c1, '#000000', 0.45) : mix(INK, s.c1, 0.18);
    const letter = s.rim === 'gold' ? '#F3D488' : con(s.c2, band) > 4 ? s.c2 : PAPER;
    out.push(`<path d="${sh.d}" transform="${inner(0.9)}" fill="${band}"/>`);
    out.push(`<path d="${sh.d}" transform="${inner(0.9)}" fill="none" stroke="${mL}" stroke-width=".9" stroke-opacity=".9"/>`);
    if (full) out.push(ringText(s, band, letter));
    else out.push(`<circle cx="12.1" cy="50" r="2.2" fill="${letter}"/><circle cx="87.9" cy="50" r="2.2" fill="${letter}"/>`);
  }
  // field
  out.push(`<g clip-path="url(#${id}f)">${division(div, s.c1, s.c2, mini)}`);
  // charge
  const chief = s.layout === 'chief' && !mini && !sh.round;
  const scroll = s.layout === 'scroll' && full && !sh.round;
  let cx = 50, cy = sh.cy + (chief ? 9 : 0) - (scroll ? 6 : 0), S = (ringed ? 0.46 : mini ? 0.7 : 0.62) * (chief ? 0.82 : 1);
  if (s.shape === 'lozenge') S *= 0.78;
  if (s.stars && !chief && !mini && !ringed) { S *= 0.88; cy += 4; }
  if (chief) {
    const cc = con(s.c2, s.c1) > 1.6 ? s.c2 : INK; const t = con(PAPER, cc) > 3 ? PAPER : INK;
    out.push(`<rect x="-5" y="-5" width="110" height="${sh.cy - 14}" fill="${cc}"/><rect x="-5" y="${sh.cy - 19.5}" width="110" height="1.6" fill="${mM}"/>`);
    if (s.stars) out.push(starsRow(s.stars, 50, 17, 4.6, t));
    else if (full) out.push(fitText(s.text.length <= 14 ? s.text : s.initials, 50, 28, 13, t, s.text.length <= 14 ? 62 : 40));
    else out.push(fitText(s.initials, 50, 28, 14, t, 30));
  }
  const plate = s.layout === 'plate' || (!mini && s.layout !== 'monogram' && (div === 'checky' || div === 'quarters' || div === 'saltire' || div === 'stripes') && r() < 0.6);
  let ink;
  if (plate && s.layout !== 'monogram') {
    const pr = ringed ? 23 : mini ? 30 : 25; const pf = s.c1; const pring = mL;
    out.push(`<circle cx="${cx}" cy="${cy}" r="${pr + 2.6}" fill="${INK}" fill-opacity=".35"/><circle cx="${cx}" cy="${cy}" r="${pr + 1.8}" fill="url(#${id}m)"/><circle cx="${cx}" cy="${cy}" r="${pr}" fill="${pf}"/>`);
    if (!mini) out.push(`<circle cx="${cx}" cy="${cy}" r="${pr - 2.2}" fill="none" stroke="${pring}" stroke-opacity=".55" stroke-width=".7"/>`);
    ink = chargeInk(s, [pf], r); S *= 0.8;
  } else ink = chargeInk(s, behind, r);
  if (s.layout === 'monogram' || s.symbol === 'none') {
    const L = mini ? s.initials.slice(0, s.initials.length > 2 ? 1 : 2) : s.initials;
    const disc = !mini && div !== 'plain';
    if (disc) out.push(`<circle cx="50" cy="${cy}" r="25" fill="${s.c1}" stroke="url(#${id}m)" stroke-width="3"/>`);
    const tink = disc ? chargeInk(s, [s.c1], r) : ink;
    out.push(fitText(L, 50, cy + (mini ? 15 : 11), mini ? 46 : L.length > 2 ? 30 : 36, tink, mini ? 62 : disc ? 40 : 56, true));
  } else {
    out.push(symbolSvg(s.symbol, ink, cx, cy, S, mini, id));
  }
  if (s.stars && !chief && !mini && !ringed) out.push(starsRow(s.stars, 50, sh.cy - 31 + (s.shape === 'round' || s.shape === 'oval' ? 6 : 0), 3.6, con(GOLD, s.c1) > 1.8 ? GOLD : PAPER));
  out.push(`<rect x="-5" y="-5" width="110" height="110" fill="url(#${id}g)"/></g>`);
  // inner line round the field
  out.push(`<path d="${sh.d}" transform="${inner(kF)}" fill="none" stroke="${mini ? INK : mL}" stroke-opacity="${mini ? 0.55 : 0.85}" stroke-width="${mini ? 1.6 : 1.1}"/>`);
  if (scroll) out.push(scrollSvg(s, String(s.year), id, mL, mM, mD));
  // a light sheen on the rim
  if (!mini) out.push(`<path d="${sh.d}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width=".8" transform="translate(-.4 -.5)"/>`);
  return out.join('');
}

/** stars in a row (or an arc for ring crests) */
function starsRow(n, cx, cy, R, fill, arc = 0) {
  let o = ''; const gap = R * 2.5;
  for (let i = 0; i < n; i++) { const t = i - (n - 1) / 2; const x = cx + t * gap, y = cy + (arc ? Math.abs(t) * t * 0 + (t * t) * arc * 0.12 : 0); o += `<path d="${starPts(x, y, R, R * 0.42, 5)}" fill="${fill}" stroke="${INK}" stroke-opacity=".55" stroke-width=".6"/>`; }
  return o;
}

/** a centred line of lettering, squeezed into maxW */
function fitText(str, x, y, size, fill, maxW, heavy) {
  const est = str.length * size * 0.46;
  const len = est > maxW ? ` textLength="${maxW}" lengthAdjust="spacingAndGlyphs"` : '';
  const out = lum(fill) > 0.4 ? INK : '#FFFFFF';
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="${FONT}" font-weight="${heavy ? 900 : 800}" font-size="${size}" fill="${fill}" stroke="${out}" stroke-opacity=".45" stroke-width="${f1(size * 0.06)}" paint-order="stroke"${len}>${esc(str)}</text>`;
}

/** ring lettering: one <text> per letter, rotated round the centre (render/crestbmp.js draws these on canvases too) */
function ringText(s, band, ink) {
  const top = s.text, bottom = `${s.year}`;
  const R = 37.9; const fs = top.length > 16 ? 7.2 : 8.2; const cw = (ch) => (ch === ' ' ? 0.32 : /[MWĞÖÜ@]/.test(ch) ? 0.6 : /[IİJ1.]/.test(ch) ? 0.28 : 0.47) * fs + 0.9;
  const arcOf = (str) => [...str].reduce((a, ch) => a + cw(ch), 0) / R * 180 / Math.PI;
  const put = (str, mid, dir) => {
    const total = arcOf(str); let a = mid - dir * total / 2; let o = '';
    for (const ch of str) { const w = cw(ch) / R * 180 / Math.PI; const ac = a + dir * w / 2; a += dir * w; if (ch === ' ') continue;
      const rad = (ac - 90) * Math.PI / 180; const rr = R;
      const x = 50 + rr * Math.cos(rad), y = 50 + rr * Math.sin(rad); const rot = dir > 0 ? ac : ac - 180;
      o += `<text x="${f1(x)}" y="${f1(y + fs * 0.0)}" transform="rotate(${f1(rot)} ${f1(x)} ${f1(y)})" text-anchor="middle" dominant-baseline="central" font-family="${FONT}" font-weight="800" font-size="${fs}" fill="${ink}">${esc(ch)}</text>`; }
    return o;
  };
  let t = top; while (arcOf(t) > 205 && t.length > 4) t = t.slice(0, -1);
  return put(t, 0, 1) + put(bottom, 180, -1) + `<circle cx="${f1(50 - R)}" cy="50" r="1.5" fill="${ink}"/><circle cx="${f1(50 + R)}" cy="50" r="1.5" fill="${ink}"/>`;
}

/** the scroll across the base with the founding year */
function scrollSvg(s, str, id, mL, mM, mD) {
  const y = 76; const fill = con(PAPER, s.c1) > 1.5 ? PAPER : mix(s.c2, '#FFFFFF', 0.2); const tc = con(s.c1, fill) > 3 ? s.c1 : INK;
  return `<path d="M2 ${y + 3}L12 ${y}V${y + 13}L2 ${y + 16}L7 ${y + 9.5}Z M98 ${y + 3}L88 ${y}V${y + 13}L98 ${y + 16}L93 ${y + 9.5}Z" fill="${mix(fill, '#000000', 0.28)}" stroke="${INK}" stroke-opacity=".6" stroke-width=".8"/>`
    + `<path d="M12 ${y + 13}L18 ${y + 15}V${y + 2}Z M88 ${y + 13}L82 ${y + 15}V${y + 2}Z" fill="${mix(fill, '#000000', 0.5)}"/>`
    + `<path d="M14 ${y - 2}Q50 ${y + 5} 86 ${y - 2}V${y + 12}Q50 ${y + 19} 14 ${y + 12}Z" fill="${fill}" stroke="${INK}" stroke-opacity=".65" stroke-width=".9"/>`
    + `<text x="50" y="${y + 11.6}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="10.5" letter-spacing="1.2" fill="${tc}">${esc(str)}</text>`;
}

/** a symbol placed at (cx, cy), S = box scale; outlined in ink, details in the detail colour */
function symbolSvg(k, ink, cx, cy, S, mini, id) {
  const y = sym(k); if (!y) return '';
  const det = lum(ink) > 0.35 ? INK : PAPER; const tone = mix(ink, det, 0.22);
  const ow = (mini ? 5.5 : 3.4) / S * 0.56; // outline width in symbol units (scaled with the symbol)
  const tr = `transform="translate(${f1(cx - 50 * S)} ${f1(cy - 50 * S)}) scale(${f1(S)})"`;
  let o = `<g ${tr} stroke-linejoin="round" stroke-linecap="round">`;
  const body = mini ? (y.mini ?? y.body) : y.body; const strokes = mini ? (y.miniStrokes || y.strokes) : y.strokes;
  const OL = lum(ink) < 0.06 ? '#E9E4D6' : INK; const olo = OL === INK ? 0.85 : 0.75;
  const outline = (d) => `<path d="${d}" fill="${OL}" stroke="${OL}" stroke-width="${f1(ow * 2)}" stroke-opacity="${olo}"/>`;
  if (!mini && y.tone) o += outline(y.tone);
  if (body) o += outline(body);
  if (strokes) o += `<path d="${strokes.d}" fill="none" stroke="${OL}" stroke-opacity="${olo}" stroke-width="${f1(strokes.w + ow * 2)}"/>`;
  if (!mini && y.tone) o += `<path d="${y.tone}" fill="${tone}"/>`;
  if (body) o += `<path d="${body}" fill="${ink}"/>`;
  if (strokes) o += `<path d="${strokes.d}" fill="none" stroke="${ink}" stroke-width="${strokes.w}"/>`;
  if (!mini) {
    if (y.shade) o += `<path d="${y.shade}" fill="${det}" fill-opacity=".16"/>`;
    if (y.detail) o += `<path d="${y.detail}" fill="${det}"/>`;
    if (y.lines) o += `<path d="${y.lines}" fill="none" stroke="${det}" stroke-opacity=".7" stroke-width="1.6"/>`;
  } else if (y.miniDetail) o += `<path d="${y.miniDetail}" fill="${det}"/>`;
  return o + '</g>';
}

/**
 * A small drawing set for canvases (chest badge on the 3D kit): the silhouette path, field and rim colours and the
 * symbol's mini path, all in the 100 box. Pure.
 * @param {any} club
 */
export function crestBadge(club) {
  const s = crestSpec(club || {}); const y = s.symbol !== 'none' && s.layout !== 'monogram' ? sym(s.symbol) : null;
  const [, mM] = metal(s);
  return { shape: SHAPES[s.shape].d, field: s.c1, field2: s.c2, division: s.division, rim: mM, sym: y ? (y.mini ?? y.body) : null, symStrokes: y ? (y.miniStrokes || y.strokes || null) : null, ink: chargeInk(s, [s.c1], rng(`${club?.name || '?'}|crest2|ink`)), initials: s.initials };
}

/** The old two-letter division keys the shell's kit pattern uses (ui.js kitPattern). */
export function crestDivKey(club) {
  const d = crestSpec(club).division;
  return { pale: 'dikey', stripes: 'cizgi', pinstripes: 'cizgi', hoops: 'kusak', bend: 'capraz', perbend: 'capraz', chevron: 'sevron', quarters: 'dortlu', checky: 'dortlu', saltire: 'bant', cross: 'dortlu', fess: 'kusak', chief: 'kusak' }[d] || 'duz';
}

/** One of the crest symbols placed at (cx, cy) at scale S (100 box), outlined: used by the competition logos. */
export function crestSymbol(k, ink, cx, cy, S, mini = false) { return symbolSvg(k, ink, cx, cy, S, mini, ''); }

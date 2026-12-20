/**
 * Kit illustrations (SVG strings, pure): shirt, shorts and socks of one strip from render/kits.js designs, with the
 * collar, cuffs, pattern, fabric shading and the club crest on the chest; the back view carries name and number.
 * No brands, sponsors or real kit designs.
 *
 *   kitSvg(design, {crest?, view?:'front'|'back', number?, name?, size?})   // one strip, viewBox 0 0 200 262
 *   kitSetSvg(club, width)                                                  // home, away and third side by side
 *   kitSets(club)                                                           // = render/kits.js kitSet
 * @module ui/ds/kitsvg
 */
import { kitSet, numberInk } from '../../render/kits.js';
import { crestSvg } from './crest.js';

const f1 = (n) => +n.toFixed(2);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hash = (s) => { let x = 2166136261; for (const c of String(s)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
const lum = (c) => { const n = parseInt(String(c).slice(1, 7), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
const INK = '#14181B';
const FONT = 'Sofia Sans Extra Condensed,Sofia Sans Condensed,Arial Narrow,sans-serif';

// shirt geometry (viewer's view): body 50..150, neckline 80..120
const SHIRT = 'M80 12Q100 26 120 12L151 20Q174 30 191 55L173 79L151 66L152 146Q100 153 48 146L49 66L27 79L9 55Q26 30 49 20Z';
const BODY = 'M49 20L80 12Q100 26 120 12L151 20L151 66L152 146Q100 153 48 146L49 66Z';
const SLEEVE_L = 'M49 20Q26 30 9 55L27 79L49 66Z';
const SLEEVE_R = 'M151 20Q174 30 191 55L173 79L151 66Z';
const SHORTS = 'M52 150H148L154 201Q130 205 108 201L100 182L92 201Q70 205 46 201Z';

/** pattern shapes in shirt coordinates (A = main, B = second colour); gradient via a def */
function pattern(p, B, id) {
  const R = (x, y, w, h) => `M${f1(x)} ${f1(y)}h${f1(w)}v${f1(h)}h${f1(-w)}Z`;
  let d = '';
  switch (p) {
    case 'stripes': for (let i = 1; i < 7; i += 2) d += R(48 + i * 104 / 7, 0, 104 / 7, 160); break;
    case 'pinstripes': for (let x = 56; x < 150; x += 9.4) d += R(x - 0.9, 0, 1.8, 160); break;
    case 'hoops': for (let y = 30; y < 160; y += 26) d += R(0, y, 200, 13); break;
    case 'thinhoops': for (let y = 22; y < 160; y += 9.6) d += R(0, y, 200, 4.4); break;
    case 'halves': d = R(100, 0, 60, 160); break;
    case 'sash': d = 'M138 0H170L72 160H40Z'; break;
    case 'chevron': d = 'M40 38L100 70L160 38V56L100 88L40 56Z'; break;
    case 'quarters': d = R(100, 0, 60, 80) + R(40, 80, 60, 80); break;
    case 'sidepanels': d = R(40, 0, 22, 160) + R(138, 0, 22, 160); break;
    case 'band': d = R(0, 52, 200, 22); break;
    case 'gradient': return `<rect x="0" y="0" width="200" height="160" fill="url(#${id}gr)"/>`;
    default: return '';
  }
  return `<path d="${d}" fill="${B}"/>`;
}

/**
 * One strip as an SVG string.
 * @param {any} k design from render/kits.js (main, sec, trim, sleeve, shorts, socks, pattern, collar, cuff)
 * @param {{crest?:any, view?:'front'|'back', number?:number|string, name?:string, size?:number, label?:string, x?:number}} [o]
 */
export function kitSvg(k, o = {}) {
  const view = o.view || 'front'; const size = o.size || 160;
  const id = `kt${hash(JSON.stringify([k.main, k.sec, k.trim, k.pattern, k.collar, k.cuff, k.shorts, k.socks, view, o.crest?.name || '', o.number, o.name])).toString(36)}`;
  const main = k.main, sec = k.sec || '#FFFFFF', trim = k.trim || sec, pat = k.pattern || 'plain';
  const sleeveL = pat === 'sleeves' ? (k.sleeve || sec) : pat === 'halves' ? sec : (k.sleeve || main);
  const sleeveR = pat === 'sleeves' ? (k.sleeve || sec) : (k.sleeve || main);
  const shorts = k.shorts || '#FFFFFF', socks = k.socks || main;
  const sTrim = shorts === main ? sec : (shorts === sec ? main : trim);
  const out = [];
  out.push(`<defs><clipPath id="${id}b"><path d="${BODY}"/></clipPath><clipPath id="${id}s"><path d="${SHIRT}"/></clipPath><clipPath id="${id}h"><path d="${SHORTS}"/></clipPath>`
    + `<linearGradient id="${id}gr" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stop-color="${main}" stop-opacity="0"/><stop offset="1" stop-color="${sec}"/></linearGradient>`
    + `<linearGradient id="${id}sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset=".18" stop-color="#fff" stop-opacity=".1"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".82" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>`
    + `<linearGradient id="${id}v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient></defs>`);
  // soft floor shadow
  out.push(`<ellipse cx="100" cy="258" rx="62" ry="3.4" fill="#000" fill-opacity=".28"/>`);
  // ---- socks (behind the shorts)
  for (const x of [62, 114]) {
    out.push(`<path d="M${x} 206H${x + 24}V246Q${x + 24} 254 ${x + 30} 256V259H${x - 2}V252Q${x} 248 ${x} 240Z" fill="${socks}" stroke="${INK}" stroke-opacity=".55" stroke-width="1.2"/>`,
      `<rect x="${x}" y="206" width="24" height="9" fill="${trim}"/>`, `<rect x="${x}" y="217.5" width="24" height="3" fill="${trim}" fill-opacity=".85"/>`,
      `<path d="M${x - 2} 252Q${x} 248 ${x} 244H${x + 24}V246Q${x + 24} 254 ${x + 30} 256V259H${x - 2}Z" fill="${INK}" fill-opacity=".85"/>`,
      `<rect x="${x}" y="206" width="24" height="40" fill="url(#${id}sh)"/>`);
  }
  // ---- shorts
  out.push(`<path d="${SHORTS}" fill="${shorts}" stroke="${INK}" stroke-opacity=".6" stroke-width="1.3" stroke-linejoin="round"/>`,
    `<g clip-path="url(#${id}h)"><path d="M51 150H58L52.4 201H45Z M149 150H142L147.6 201H155Z" fill="${sTrim}"/><rect x="40" y="150" width="120" height="5" fill="${sTrim}" fill-opacity=".9"/>`
    + `<path d="M46 197Q70 201 92 197L91 203H44Z M108 197Q130 201 154 197L156 203H109Z" fill="${sTrim}" fill-opacity=".9"/><rect x="40" y="150" width="120" height="56" fill="url(#${id}sh)"/><path d="M100 160V182" stroke="#000" stroke-opacity=".18" stroke-width="1.2"/></g>`);
  if (view === 'front' && o.number != null) out.push(`<text x="70" y="190" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="13" fill="${lum(shorts) > 0.55 ? INK : '#F4F6F5'}">${esc(o.number)}</text>`);
  // ---- shirt
  out.push(`<path d="${SHIRT}" transform="translate(0 2.5)" fill="#000" fill-opacity=".25"/>`);
  out.push(`<path d="${SLEEVE_L}" fill="${sleeveL}"/><path d="${SLEEVE_R}" fill="${sleeveR}"/><path d="${BODY}" fill="${main}"/>`);
  out.push(`<g clip-path="url(#${id}b)">${pattern(pat, sec, id)}</g>`);
  if (pat === 'sidepanels') out.push(`<path d="M27 79L49 66L44 58L22 72Z M173 79L151 66L156 58L178 72Z" fill="${sec}"/>`);
  // cuffs
  const cuff = (x1, y1, x2, y2) => { const w = k.cuff === 'double' ? 3 : 6; const L = (dx) => `<path d="M${f1(x1 + dx)} ${f1(y1 - dx * 0.8)}L${f1(x2 + dx)} ${f1(y2 - dx * 0.8)}" stroke="${trim}" stroke-width="${w}"/>`; return k.cuff === 'double' ? L(1.6) + L(7) : k.cuff === 'plain' ? L(1.2).replace(`stroke-width="${w}"`, 'stroke-width="2.4"') : L(2.4); };
  out.push(`<g clip-path="url(#${id}s)">${cuff(9, 55, 27, 79)}${cuff(191, 55, 173, 79).replace(/L/, 'L')}</g>`);
  // fabric: side shading, folds, seams
  out.push(`<g clip-path="url(#${id}s)"><rect x="0" y="0" width="200" height="160" fill="url(#${id}sh)"/><rect x="0" y="0" width="200" height="160" fill="url(#${id}v)"/>`
    + `<path d="M49 66L48 146M151 66L152 146" stroke="#000" stroke-opacity=".22" stroke-width="1.1"/><path d="M49 20L49 66M151 20L151 66" stroke="#000" stroke-opacity=".18" stroke-width="1"/>`
    + `<path d="M62 120Q74 128 70 142M136 118Q128 128 132 142M58 86Q66 96 62 108" fill="none" stroke="#000" stroke-opacity=".1" stroke-width="2.4" stroke-linecap="round"/>`
    + `<path d="M36 40Q30 50 22 58M164 40Q170 50 178 58" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="2"/></g>`);
  // collar
  const C = k.collar || 'round';
  if (view === 'back') out.push(`<path d="M80 12Q100 20 120 12" fill="none" stroke="${trim}" stroke-width="6"/>`);
  else if (C === 'v') out.push(`<path d="M80 12L100 40L120 12Q100 22 80 12Z" fill="${INK}" fill-opacity=".55"/><path d="M79 11L100 41L121 11" fill="none" stroke="${trim}" stroke-width="5.5" stroke-linejoin="round"/>`);
  else if (C === 'polo') out.push(`<path d="M80 12Q100 26 120 12" fill="none" stroke="${trim}" stroke-width="5"/><path d="M78 9L99 27L88 34L74 16Z M122 9L101 27L112 34L126 16Z" fill="${trim}" stroke="${INK}" stroke-opacity=".5" stroke-width="1"/>`
    + `<rect x="96.5" y="26" width="7" height="20" rx="1.5" fill="${trim}" stroke="${INK}" stroke-opacity=".35" stroke-width=".8"/><circle cx="100" cy="33" r="1.4" fill="${INK}" fill-opacity=".6"/><circle cx="100" cy="40" r="1.4" fill="${INK}" fill-opacity=".6"/>`);
  else if (C === 'wrap') out.push(`<path d="M80 12Q100 26 120 12" fill="${INK}" fill-opacity=".5"/><path d="M79 11L106 36M121 11L94 36" stroke="${trim}" stroke-width="5.5" stroke-linecap="round"/><path d="M121 11L94 36" stroke="${INK}" stroke-opacity=".3" stroke-width="1" transform="translate(1.5 1.5)"/>`);
  else if (C === 'mandarin') out.push(`<path d="M78 8Q100 24 122 8L121 15Q100 31 79 15Z" fill="${trim}" stroke="${INK}" stroke-opacity=".5" stroke-width="1"/><path d="M100 23V31" stroke="${INK}" stroke-opacity=".4" stroke-width="1.2"/>`);
  else out.push(`<path d="M80 12Q100 26 120 12" fill="none" stroke="${trim}" stroke-width="6"/><path d="M82 15Q100 28 118 15" fill="none" stroke="${INK}" stroke-opacity=".25" stroke-width="1"/>`);
  // hem trim
  out.push(`<path d="M48 143Q100 150 152 143" fill="none" stroke="${trim}" stroke-opacity=".55" stroke-width="2"/>`);
  // chest: crest and a small number, or the back with name and number
  if (view === 'front') {
    if (o.crest) out.push(`<svg x="112" y="34" width="24" height="24" viewBox="-4 -4 108 108">${crestSvg(o.crest, 48).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg>`);
  } else {
    const ink = numberInk(k); const sh = lum(ink) > 0.5 ? '#000' : '#fff';
    if (o.name) out.push(`<text x="100" y="40" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="13" letter-spacing="1.4" fill="${ink}"${String(o.name).length > 11 ? ' textLength="70" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(String(o.name).toLocaleUpperCase('tr'))}</text>`);
    if (o.number != null) out.push(`<text x="100" y="104" text-anchor="middle" font-family="${FONT}" font-weight="900" font-size="64" fill="${ink}" stroke="${sh}" stroke-opacity=".25" stroke-width="2" paint-order="stroke">${esc(o.number)}</text>`);
  }
  out.push(`<path d="${SHIRT}" fill="none" stroke="${INK}" stroke-opacity=".7" stroke-width="1.4" stroke-linejoin="round"/>`);
  const lab = o.label ? ` aria-label="${esc(o.label)}" role="img"` : ' aria-hidden="true"';
  if (o.x != null) return `<svg x="${o.x}" y="0" width="200" height="262" viewBox="0 0 200 262"${lab}>${out.join('')}</svg>`;
  return `<svg class="k-kit" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 262" width="${size}" height="${f1(size * 1.31)}"${lab}>${out.join('')}</svg>`;
}

/** A club's three kits (render/kits.js kitSet). */
export const kitSets = (club) => kitSet(club);

const SET_CACHE = new Map();
/**
 * Home, away and third kits of a club side by side, each with the crest on the chest, as one SVG string.
 * @param {any} club @param {number} [width]
 */
export function kitSetSvg(club, width = 300) {
  const key = `${club?.name}|${(club?.colors || []).join(',')}|${club?.design ? JSON.stringify(club.design) : ''}`;
  let inner = SET_CACHE.get(key);
  if (!inner) {
    const s = kitSet(club); const L = [['home', 'İç saha'], ['away', 'Deplasman'], ['third', 'Üçüncü']];
    inner = L.map(([k, l], i) => kitSvg(s[k], { crest: club, label: l, x: i * 210 })).join('');
    if (SET_CACHE.size > 500) SET_CACHE.clear(); SET_CACHE.set(key, inner);
  }
  return `<svg class="k-kitset" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 262" width="${width}" height="${f1(width * 262 / 620)}" role="img" aria-label="${esc(`${club?.name || ''} formaları`)}">${inner}</svg>`;
}

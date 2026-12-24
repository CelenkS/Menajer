// Competition logos: original procedural emblems (SVG), no real league or tournament marks and no raster images.
// Every competition gets a fixed design from its key, kind and tier, so it never changes between sessions:
//   leagues      one of five emblem families per country, metal by tier (gold, silver, bronze), the tier numeral below
//   cups         a handled trophy in a laurel roundel; super cups a trophy under a star on a pointed shield
//   continental  three distinct emblems for the 1st/2nd/3rd competitions (compass star on a globe, hexagon ball, torch)
//   national     a globe with a trophy (world), a ring of tiles (continental nations' cup), qualifiers and friendlies
//   anything else a roundel with the competition's short name
import { h } from './dom.js';
import { crestSymbol } from './crest.js';
import { up } from '../../i18n/i18n.js';

const strHash = (s) => { let x = 2166136261; for (const c of String(s)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
const f1 = (n) => +n.toFixed(2);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const circ = (cx, cy, r) => `M${f1(cx - r)} ${f1(cy)}a${r} ${r} 0 1 0 ${f1(2 * r)} 0a${r} ${r} 0 1 0 ${f1(-2 * r)} 0Z`;
const starPts = (cx, cy, ro, ri, n, rot = -90) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = (rot + i * 180 / n) * Math.PI / 180, r = i & 1 ? ri : ro; p.push(`${f1(cx + r * Math.cos(a))} ${f1(cy + r * Math.sin(a))}`); } return `M${p.join('L')}Z`; };
const INK = '#11161A';
const FONT = 'Sofia Sans Extra Condensed,Sofia Sans Condensed,Arial Narrow,sans-serif';
const METAL = { gold: ['#F8E39A', '#D1A23E', '#8C6520'], silver: ['#FAFBFC', '#B9C2C8', '#6B767D'], bronze: ['#F0C69B', '#B9773F', '#6E4220'] };
// league palettes: [field, deep, accent]
const PAL = [['#173A7A', '#0C1F45', '#E33B3B'], ['#8E1B2E', '#4C0C18', '#F2C14E'], ['#0F6B4A', '#073826', '#F2C14E'], ['#4B2A8C', '#25124A', '#3FC1C9'], ['#0E6E7E', '#063A43', '#F28C28'],
  ['#1B1F24', '#0A0C0E', '#D9B44A'], ['#1F5FBF', '#0E2F63', '#FFFFFF'], ['#B8481A', '#5E220A', '#1B1F24'], ['#2E6B2E', '#153815', '#E8E3D0'], ['#7A1F5C', '#3D0D2D', '#F0B429']];
const FAMILIES = ['crownball', 'hexstar', 'roundel', 'wing', 'pillar', 'laurel', 'sash'];
// the big football countries get fixed, mutually distinct designs: [family, palette]
const FIXED = { TR: ['crownball', 1], EN: ['roundel', 0], ES: ['sash', 7], DE: ['pillar', 5], IT: ['hexstar', 6], FR: ['wing', 0], NL: ['laurel', 7], PT: ['hexstar', 2],
  BE: ['crownball', 5], SC: ['roundel', 2], GR: ['wing', 6], RU: ['laurel', 1], UA: ['sash', 6], AT: ['pillar', 1], CH: ['laurel', 0], BR: ['wing', 2], AR: ['sash', 6], US: ['hexstar', 0] };
const CONT = { ASK: 1, AK: 2, AFK: 3 };

/**
 * The design of a competition's logo (pure; exported for tests and editors).
 * @param {{key?:string, kind?:string, tier?:number, country?:string, name?:string, short?:string}} c
 * @returns {{type:string, family?:string, pal:string[], metal:string, tier:number, label:string}|null}
 */
export function compSpec(c) {
  if (!c) return null;
  const k = String(c.key || c.name || ''); const kind = c.kind || 'league'; const tier = c.tier || 1;
  const hc = strHash(c.country || k);
  const label = up(String(c.short || (c.country ? c.country : k)).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 4)); // display capitals in the interface language
  if (kind === 'continental' || kind === 'supercontinental') {
    const n = kind === 'supercontinental' || /SC$/.test(k) ? 0 : CONT[k] || (strHash(k) % 3) + 1;
    return { type: n === 0 ? 'contsuper' : `cont${n}`, pal: [['#C9A13B', '#5A3E0E', '#1B1F24'], ['#0D1B3E', '#060D20', '#C9D3DA'], ['#1B1F24', '#0B0D10', '#F07A1A'], ['#0D5C4E', '#062E27', '#B7E36A']][n], metal: n === 0 ? 'gold' : 'silver', tier: 1, label };
  }
  if (kind === 'cup') return { type: 'cup', pal: PAL[hc % PAL.length], metal: 'gold', tier: 1, label };
  if (kind === 'supercup') return { type: 'supercup', pal: PAL[(hc + 3) % PAL.length], metal: 'gold', tier: 1, label };
  if (kind === 'world' || kind === 'intl') return { type: 'world', pal: ['#0E3B5C', '#061E30', '#E2B24A'], metal: 'gold', tier: 1, label };
  if (kind === 'euro') return { type: 'nations', pal: ['#1D2F6F', '#0B163A', '#E2B24A'], metal: 'silver', tier: 1, label };
  if (kind === 'qual') return { type: 'qual', pal: ['#2C3E50', '#141E28', '#9FD3C7'], metal: 'silver', tier: 2, label };
  if (kind === 'friendly' || kind === 'tour') return { type: 'friendly', pal: ['#3B6E4F', '#1C3A28', '#F2E8C9'], metal: 'silver', tier: 2, label };
  if (kind === 'playoff' || kind === 'promotion' || kind === 'relegation' || kind === 'pool') return { type: 'playoff', pal: PAL[hc % PAL.length], metal: 'silver', tier: 2, label };
  // league: the family from the country, the metal from the tier
  const fx = FIXED[String(c.country || '').toUpperCase()];
  const family = fx ? fx[0] : FAMILIES[strHash(`${c.country || k}|fam`) % FAMILIES.length];
  const pal = PAL[fx ? fx[1] : strHash(`${c.country || k}|pal`) % PAL.length];
  return { type: 'league', family, pal, metal: tier <= 1 ? 'gold' : tier === 2 ? 'silver' : 'bronze', tier, label };
}

// --------------------------------------------------------------------------------------------- pieces (100 box)
const trophy = (ink, x = 50, y = 50, s = 1) => {
  const cup = 'M33 16H67V28C67 45 59 55 50 57C41 55 33 45 33 28Z M45 57H55L54 66H46Z M37 66H63L66 76H34Z M30 76H70V84H30Z';
  const hand = 'M34 21C21 21 20 43 37 46M66 21C79 21 80 43 63 46';
  return `<g transform="translate(${f1(x - 50 * s)} ${f1(y - 50 * s)}) scale(${s})" stroke-linejoin="round"><path d="${hand}" fill="none" stroke="${INK}" stroke-opacity=".85" stroke-width="8"/><path d="${cup}" fill="${INK}" stroke="${INK}" stroke-opacity=".85" stroke-width="4"/>`
    + `<path d="${hand}" fill="none" stroke="${ink[1]}" stroke-width="4.4"/><path d="${cup}" fill="url(#MG)"/><path d="M50 16V57 M37 70H63" stroke="${ink[2]}" stroke-opacity=".45" stroke-width="1.2"/>`
    + `<path d="M50 16H67V28C67 45 59 55 50 57Z M50 66H63L66 76H50Z" fill="#000" fill-opacity=".16"/><path d="M38 22Q39 38 46 48" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/></g>`;
};
const laurel = (col, cx = 50, cy = 52, r = 40, n = 9) => {
  let o = '';
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = (100 + i * 16) * Math.PI / 180; const x = cx + s * r * Math.cos(a) * -1, y = cy + r * Math.sin(a) * 0.98;
    const rot = s * (i * 16 + 10) + (s > 0 ? 180 : 0);
    o += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="6.4" ry="2.6" transform="rotate(${f1(rot + s * 60)} ${f1(x)} ${f1(y)})" fill="${col}" stroke="${INK}" stroke-opacity=".5" stroke-width=".6"/>`;
  }
  return o;
};
const ring = (cx, cy, r, w, col, op = 1) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="${w}" stroke-opacity="${op}"/>`;
const label = (t, x, y, size, fill, maxW) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="${size}" letter-spacing=".6" fill="${fill}"${t.length * size * 0.5 > maxW ? ` textLength="${maxW}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(t)}</text>`;

function draw(sp, tier) {
  const [field, deep, acc] = sp.pal; const M = METAL[sp.metal]; const full = tier === 'full', mini = tier === 'mini';
  const defs = `<defs><linearGradient id="MG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${M[0]}"/><stop offset=".5" stop-color="${M[1]}"/><stop offset="1" stop-color="${M[2]}"/></linearGradient>`
    + `<radialGradient id="FG" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="${field}"/><stop offset="1" stop-color="${deep}"/></radialGradient>`
    + `<linearGradient id="GL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient></defs>`;
  const o = [defs]; let shapeD = null, shapeK = 0.88;
  const shadow = (d) => `<path d="${d}" transform="translate(0 1.8)" fill="#000" fill-opacity=".35"/>`;
  const plate = (d, k = 0.88, cy = 50) => (shapeD = d, shapeK = k, o.push(shadow(d), `<path d="${d}" fill="url(#MG)" stroke="${INK}" stroke-opacity=".8" stroke-width="${mini ? 3 : 1.4}"/>`,
    `<path d="${d}" transform="translate(50 ${cy}) scale(${k}) translate(-50 ${-cy})" fill="url(#FG)" stroke="${M[0]}" stroke-opacity=".7" stroke-width="${mini ? 0 : 0.9}"/>`));
  const glossOn = (d, k = 0.88, cy = 50) => o.push(`<path d="${d}" transform="translate(50 ${cy}) scale(${k}) translate(-50 ${-cy})" fill="url(#GL)"/>`);
  switch (sp.type) {
    case 'league': {
      if (sp.family === 'crownball') {
        const d = 'M50 4L90 16V52C90 74 72 89 50 97C28 89 10 74 10 52V16Z'; plate(d);
        o.push(`<path d="M10 16L50 4L90 16V30H10Z" transform="translate(50 50) scale(.88) translate(-50 -50)" fill="${acc}" fill-opacity=".9"/>`);
        o.push(crestSymbol('crown', [M[1]][0], 50, 23, 0.22, mini), crestSymbol('ball', '#F4F2EA', 50, 57, mini ? 0.56 : 0.44, mini));
        if (full) o.push(label(sp.label, 50, 88, 11, M[0], 30));
      } else if (sp.family === 'hexstar') {
        const d = 'M50 3L92 27V73L50 97L8 73V27Z'; plate(d);
        o.push(`<path d="${starPts(50, 50, 34, 14, 8, -90)}" fill="${acc}" fill-opacity=".85"/>`, crestSymbol('ball', '#F4F2EA', 50, 50, mini ? 0.52 : 0.4, mini));
        if (full) o.push(`<path d="M8 73L50 97L92 73V64H8Z" transform="translate(50 50) scale(.88) translate(-50 -50)" fill="${deep}"/>`, label(sp.label, 50, 87, 10, M[0], 30));
      } else if (sp.family === 'roundel') {
        plate(circ(50, 50, 46), 0.86);
        if (!mini) o.push(ring(50, 50, 33, 6, acc, 0.9));
        for (let i = 0; i < 5 && !mini; i++) { const a = (-150 + i * 30) * Math.PI / 180; o.push(`<path d="${starPts(50 + 33 * Math.cos(a), 50 + 33 * Math.sin(a), 3.4, 1.4, 5)}" fill="${M[0]}"/>`); }
        o.push(crestSymbol('ball', '#F4F2EA', 50, 50, mini ? 0.62 : 0.42, mini));
        if (full) o.push(`<path d="M18 70Q50 80 82 70V82Q50 92 18 82Z" fill="url(#MG)" stroke="${INK}" stroke-opacity=".6" stroke-width=".8"/>`, label(sp.label, 50, 84, 10, INK, 30));
      } else if (sp.family === 'wing') {
        const d = 'M50 6C66 6 80 14 88 26L94 58C88 80 70 92 50 97C30 92 12 80 6 58L12 26C20 14 34 6 50 6Z'; plate(d);
        const wing = 'M47 56C40 44 28 38 12 38C22 42 26 46 28 50C20 48 16 50 12 54C22 54 28 56 32 60C26 60 22 62 20 66C30 64 38 64 46 66Z';
        o.push(`<path d="${wing}" fill="${M[0]}" stroke="${INK}" stroke-opacity=".6" stroke-width="1"/><path d="${wing}" transform="translate(100 0) scale(-1 1)" fill="${M[0]}" stroke="${INK}" stroke-opacity=".6" stroke-width="1"/>`);
        o.push(crestSymbol('ball', '#F4F2EA', 50, 50, mini ? 0.5 : 0.36, mini), `<path d="${starPts(50, 22, 7, 3, 5)}" fill="${acc}" stroke="${INK}" stroke-opacity=".5" stroke-width=".8"/>`);
        if (full) o.push(label(sp.label, 50, 86, 10, M[0], 30));
      } else if (sp.family === 'laurel') {
        const d = 'M50 4L90 16V52C90 74 72 89 50 97C28 89 10 74 10 52V16Z'; plate(d);
        if (!mini) o.push(laurel(M[0], 50, 50, 28, 7));
        o.push(crestSymbol('ball', '#F4F2EA', 50, 48, mini ? 0.56 : 0.36, mini), `<path d="${starPts(50, 20, 6, 2.5, 5)}" fill="${acc}" stroke="${INK}" stroke-opacity=".5" stroke-width=".7"/>`);
        if (full) o.push(label(sp.label, 50, 86, 10, M[0], 28));
      } else if (sp.family === 'sash') {
        const d = 'M12 6H88V56C88 78 70 90 50 97C30 90 12 78 12 56Z'; plate(d);
        o.push(`<g clip-path="url(#CL)"><path d="M-10 70L70 -10H96L-10 96Z" fill="${acc}" fill-opacity=".9"/><path d="M-10 84L84 -10H90L-10 90Z" fill="${M[0]}" fill-opacity=".8"/></g>`);
        o.push(`<defs><clipPath id="CL"><path d="${d}" transform="translate(50 50) scale(.88) translate(-50 -50)"/></clipPath></defs>`);
        o.push(crestSymbol('ball', '#F4F2EA', 50, 46, mini ? 0.56 : 0.42, mini));
        if (full) o.push(label(sp.label, 50, 86, 10, M[0], 28));
      } else {
        const d = 'M14 6H86V70L50 97L14 70Z'; plate(d);
        for (const x of [30, 50, 70]) o.push(`<rect x="${x - 4.5}" y="18" width="9" height="${mini ? 50 : 42}" rx="1.5" fill="${x === 50 ? acc : M[0]}" fill-opacity=".9" stroke="${INK}" stroke-opacity=".5" stroke-width=".7"/>`);
        o.push(crestSymbol('ball', '#F4F2EA', 50, mini ? 46 : 42, mini ? 0.5 : 0.34, mini));
        if (full) o.push(label(sp.label, 50, 76, 10, M[0], 26));
      }
      if (sp.tier > 1 && !mini) { o.push(`<path d="M50 2L58 8L50 14L42 8Z" fill="url(#MG)" stroke="${INK}" stroke-opacity=".7" stroke-width=".8"/>`); if (full) o.push(label(String(sp.tier), 50, 11.2, 8.4, INK, 6)); }
      break;
    }
    case 'cup': {
      plate(circ(50, 50, 46), 0.86);
      if (!mini) o.push(laurel(M[0], 50, 52, 36, 8));
      o.push(trophy(M, 50, 50, mini ? 0.8 : 0.58));
      break;
    }
    case 'supercup': {
      const d = 'M50 3L90 14V54C90 76 72 90 50 97C28 90 10 76 10 54V14Z'; plate(d);
      o.push(`<path d="${starPts(50, mini ? 24 : 22, mini ? 12 : 10, mini ? 5 : 4.2, 5)}" fill="url(#MG)" stroke="${INK}" stroke-opacity=".7" stroke-width="1"/>`);
      if (!mini) for (const x of [32, 68]) o.push(`<path d="${starPts(x, 27, 4.4, 1.8, 5)}" fill="${acc}"/>`);
      o.push(trophy(M, 50, mini ? 60 : 58, mini ? 0.6 : 0.5));
      break;
    }
    case 'cont1': {
      plate(circ(50, 50, 46), 0.88);
      if (!mini) { o.push(ring(50, 50, 28, 0.8, M[0], 0.6)); for (const rx of [10, 20]) o.push(`<ellipse cx="50" cy="50" rx="${rx}" ry="28" fill="none" stroke="${M[0]}" stroke-opacity=".5" stroke-width=".8"/>`); o.push(`<path d="M22 50H78M26 36H74M26 64H74" stroke="${M[0]}" stroke-opacity=".45" stroke-width=".8"/>`, laurel(M[1], 50, 52, 38, 9)); }
      o.push(`<path d="${starPts(50, 50, mini ? 38 : 30, mini ? 10 : 7.5, 8, -90)}" fill="url(#MG)" stroke="${INK}" stroke-opacity=".75" stroke-width="${mini ? 2 : 1}"/>`, `<path d="${starPts(50, 50, mini ? 22 : 18, mini ? 8 : 6, 4, -45)}" fill="${acc}" fill-opacity=".9"/>`, `<circle cx="50" cy="50" r="${mini ? 6 : 4.5}" fill="url(#MG)" stroke="${INK}" stroke-opacity=".6"/>`);
      break;
    }
    case 'cont2': {
      const d = 'M50 3L92 27V73L50 97L8 73V27Z'; plate(d, 0.88);
      if (!mini) { o.push(`<path d="M8 50H92" stroke="${acc}" stroke-width="7"/>`); o.push(`<path d="M20 30Q50 14 80 30M20 70Q50 86 80 70" fill="none" stroke="${acc}" stroke-width="3"/>`); }
      o.push(crestSymbol('ball', '#F4F2EA', 50, 50, mini ? 0.6 : 0.44, mini));
      break;
    }
    case 'cont3': {
      const d = 'M50 4L92 18V50C92 74 74 90 50 97C26 90 8 74 8 50V18Z'; plate(d);
      const flame = 'M50 14C58 24 64 30 62 40C61 46 56 50 50 50C44 50 39 46 38 40C37 32 44 30 46 22C48 28 50 30 52 30C53 24 52 20 50 14Z';
      o.push(`<path d="${flame}" fill="${acc}" stroke="${INK}" stroke-opacity=".7" stroke-width="1.2"/><path d="M50 26C54 32 56 36 55 41C54 45 52 47 50 47C47 47 45 45 45 42C45 38 48 36 50 32Z" fill="#FFF6D6"/>`);
      o.push(`<path d="M40 50H60L56 58H44Z M45 58H55L52 86H48Z" fill="url(#MG)" stroke="${INK}" stroke-opacity=".7" stroke-width="1"/>`);
      if (!mini) o.push(`<path d="M20 70Q34 64 44 72M80 70Q66 64 56 72" fill="none" stroke="${M[0]}" stroke-width="2.4"/>`);
      break;
    }
    case 'contsuper': {
      plate(circ(50, 50, 46), 0.86);
      if (!mini) o.push(laurel('#F6E7B0', 50, 52, 36, 8));
      o.push(trophy(METAL.silver, 50, 54, mini ? 0.7 : 0.48));
      for (const x of mini ? [] : [36, 50, 64]) o.push(`<path d="${starPts(x, x === 50 ? 22 : 25, 4.4, 1.8, 5)}" fill="${INK}"/>`);
      break;
    }
    case 'world': {
      plate(circ(50, 50, 46), 0.86);
      if (!mini) { o.push(ring(50, 50, 30, 1, M[0], 0.6)); for (const rx of [12, 24]) o.push(`<ellipse cx="50" cy="50" rx="${rx}" ry="30" fill="none" stroke="${M[0]}" stroke-opacity=".45" stroke-width="1"/>`); o.push(`<path d="M20 50H80M24 35H76M24 65H76" stroke="${M[0]}" stroke-opacity=".4" stroke-width="1"/>`); }
      o.push(trophy(M, 50, 50, mini ? 0.78 : 0.56));
      break;
    }
    case 'nations': {
      plate(circ(50, 50, 46), 0.86);
      const N = 12; if (!mini) for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; o.push(`<rect x="-4" y="-4" width="8" height="8" rx="1.5" transform="translate(${f1(50 + 31 * Math.cos(a))} ${f1(50 + 31 * Math.sin(a))}) rotate(${f1(a * 57.3 + 45)})" fill="${i % 2 ? M[0] : acc}"/>`); }
      o.push(trophy(M, 50, 50, mini ? 0.78 : 0.44));
      break;
    }
    case 'qual': case 'playoff': case 'friendly': default: {
      plate(circ(50, 50, 46), 0.86);
      if (sp.type === 'playoff') o.push(`<path d="M36 58L50 40L64 58Z" fill="${M[0]}" stroke="${INK}" stroke-opacity=".6"/><path d="M36 66H64" stroke="${acc}" stroke-width="4"/>`);
      else if (sp.type === 'qual') o.push(`<path d="M28 52L44 66L72 36" fill="none" stroke="${INK}" stroke-opacity=".7" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="M28 52L44 66L72 36" fill="none" stroke="${M[0]}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`);
      else o.push(crestSymbol('ball', '#F4F2EA', 50, 50, mini ? 0.62 : 0.5, mini));
      if (full && sp.type === 'playoff') o.push(label(sp.label, 50, 84, 10, M[0], 28));
    }
  }
  if (shapeD) glossOn(shapeD, shapeK);
  o.push(`<path d="${shapeD || circ(50, 50, 46)}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width=".8" transform="translate(-.4 -.5)"/>`);
  return o.join('');
}

const CACHE = new Map();
/**
 * Competition logo as an SVG string (viewBox -4 -4 108 108, class k-clogo). ≤ 30 px gets the simplified drawing.
 * Gradient ids are shared by every logo (MG/FG) inside its own svg; each svg is a separate document fragment in
 * the browser's id lookup only when inlined, so the ids carry the design key to stay distinct.
 * @param {any} c @param {number} [size]
 */
export function compLogoSvg(c, size = 24) {
  const sp = compSpec(c); if (!sp) return '';
  const tier = size <= 30 ? 'mini' : size < 72 ? 'mid' : 'full';
  const key = `${sp.type}|${sp.family || ''}|${sp.pal.join('')}|${sp.metal}|${sp.tier}|${sp.label}|${tier}`;
  let body = CACHE.get(key);
  if (!body) { const id = `cl${strHash(key).toString(36)}`; body = draw(sp, tier).replace(/\b(MG|FG|GL|CL)\b/g, (m) => `${id}${m}`); CACHE.set(key, body); }
  return `<svg class="k-clogo" xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 108 108" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}

let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; if (!document.querySelector('link[data-fm-club]')) document.head.append(h('link', { rel: 'stylesheet', href: 'src/ui/css/fm-club.css', 'data-fm-club': '' })); }

/**
 * Competition logo element.
 * @param {{key?:string, kind?:string, tier?:number, country?:string, name?:string, short?:string}} c @param {number} [size]
 */
export function compLogo(c, size = 24) {
  css();
  const t = document.createElement('template'); t.innerHTML = compLogoSvg(c, size) || `<span class="k-clogo" style="width:${size}px;height:${size}px"></span>`;
  return /** @type {Element} */ (t.content.firstElementChild);
}
/** Title with the competition's logo in front (page heads, panel titles). */
export const compTitle = (c, text, size = 40) => h('span', { class: 'k-cttl' }, compLogo(c, size), h('span', null, text ?? c?.name ?? ''));

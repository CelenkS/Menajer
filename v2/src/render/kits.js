/**
 * Kit designs from club colours (no real brands, sponsors or logos). Pure, deterministic per club, shared by the 2D
 * sprites (render/sprites.js kitSheet) and the 3D bodies (render3d/body.js atlas).
 *
 *   const d = kitDesign(team, base)   // base = {main, sec, shorts, socks, stripes?} → adds pattern, trim, sleeve, numInk
 *   patternSlot2(d.pattern, u, v)      // 0 = main colour, 1 = second colour at torso coords u (0 left .. 1 right), v (0 collar .. 1 hem)
 *   refereeKit(kits)                   // referee colours that clash with neither team nor the keepers
 *   kitSet(team)                       // {home, away, third} full designs (club page previews, ui/ds/kitsvg.js)
 *   KIT_OPTIONS                        // patterns, collars, cuffs an editor can offer
 *
 * A club may carry explicit choices in team.design.kits = {home?, away?, third?}, each {pattern?, collar?, cuff?,
 * c1? (shirt), c2? (second colour), trim?, sleeve?, shorts?, socks?}; any field given overrides the seeded choice.
 *
 * @module render/kits
 */

export const KIT_PATTERNS = Object.freeze(['plain', 'stripes', 'hoops', 'halves', 'sash', 'sleeves', 'pinstripes', 'chevron', 'quarters', 'gradient', 'sidepanels', 'band', 'thinhoops']);
export const KIT_COLLARS = Object.freeze(['round', 'v', 'polo', 'wrap', 'mandarin']);
export const KIT_CUFFS = Object.freeze(['plain', 'band', 'double']);
/** Every kit choice an editor can offer (Turkish labels). */
export const KIT_OPTIONS = Object.freeze({ patterns: KIT_PATTERNS, collars: KIT_COLLARS, cuffs: KIT_CUFFS,
  labels: Object.freeze({ plain: 'Düz', stripes: 'Çubuklu', hoops: 'Yatay çizgili', halves: 'İki renk yarım', sash: 'Çapraz kuşak', sleeves: 'Renkli kollar', pinstripes: 'İnce çubuk', chevron: 'V şerit',
    quarters: 'Dörtlü', gradient: 'Renk geçişli', sidepanels: 'Yan paneller', band: 'Göğüs bandı', thinhoops: 'İnce yatay çizgi' }),
  collarLabels: Object.freeze({ round: 'Yuvarlak yaka', v: 'V yaka', polo: 'Polo yaka', wrap: 'Kruvaze yaka', mandarin: 'Hakim yaka' }),
  cuffLabels: Object.freeze({ plain: 'İnce kol ağzı', band: 'Bantlı kol ağzı', double: 'Çift şeritli kol ağzı' }) });
const HEXC = /^#[0-9a-f]{6}$/i; const okc = (c) => (typeof c === 'string' && HEXC.test(c) ? c : null);
/** apply a design override {c1, c2, trim, ...} onto a resolved kit */
function applyOv(out, ov) {
  if (!ov) return out;
  if (okc(ov.c1) || okc(ov.main)) out.main = okc(ov.c1) || ov.main; if (okc(ov.c2) || okc(ov.sec)) out.sec = okc(ov.c2) || ov.sec;
  // the first create-club vocabulary: trim 'none' | 'cuff' | 'contrast'
  if (ov.trim === 'cuff') out.cuff = 'band'; else if (ov.trim === 'contrast') { out.sleeve = out.sec; if (!ov.pattern) out.pattern = 'sleeves'; } else if (ov.trim === 'none') { out.cuff = 'plain'; out.trim = out.main; }
  for (const k of ['trim', 'sleeve', 'shorts', 'socks']) if (okc(ov[k])) out[k] = ov[k];
  if (ov.pattern && KIT_PATTERNS.includes(ov.pattern)) { out.pattern = ov.pattern; out.stripes = ov.pattern === 'stripes'; }
  if (ov.collar && KIT_COLLARS.includes(ov.collar)) out.collar = ov.collar;
  if (ov.cuff && KIT_CUFFS.includes(ov.cuff)) out.cuff = ov.cuff;
  return out;
}

const rgbOf = (h) => { h = String(h || '#808080'); if (h[0] !== '#') return [128, 128, 128]; if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; const n = parseInt(h.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** Weighted RGB distance ("redmean"). */
export function kitDist(a, b) { const A = rgbOf(a), B = rgbOf(b); const rm = (A[0] + B[0]) / 2; const dr = A[0] - B[0], dg = A[1] - B[1], db = A[2] - B[2]; return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db); }
const lum = (c) => { const [r, g, b] = rgbOf(c); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };

/** Stable 32-bit hash of a club (id, else name, else colours). */
export function clubHash(t) {
  const s = t ? String(t.id != null ? 'id' + t.id : t.name || (t.colors || []).join('')) : 'x';
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Pick a home design for a club: the pattern from the club's hash (about a third plain, as in a real league), the
 * shorts/socks contrast and the trim colour from its colours. An explicit team.kit.pattern / stripes wins. Pure.
 * @param {any} team {id?, name?, colors?, kit?} @param {{main:string, sec:string, shorts:string, socks:string, stripes?:boolean}} k
 */
export function kitDesign(team, k) {
  const h = clubHash(team); const tk = (team && team.kit) || {};
  let pattern = tk.pattern || (k.stripes ? 'stripes' : null);
  if (!pattern) {
    // two close colours make a weak pattern: stay plain with a contrast trim
    const weak = kitDist(k.main, k.sec) < 120;
    const pool = weak ? ['plain', 'plain', 'gradient', 'sidepanels'] : ['plain', 'plain', 'plain', 'stripes', 'stripes', 'hoops', 'halves', 'sash', 'sleeves', 'sleeves', 'pinstripes', 'chevron', 'band', 'sidepanels', 'quarters', 'thinhoops', 'gradient'];
    pattern = pool[h % pool.length];
  }
  const out = Object.assign({}, k, { pattern, stripes: pattern === 'stripes' });
  // shorts and socks: a classic contrast (shirt colour → second colour shorts) unless the club set them
  if (!tk.shorts && !(team && team.colors && team.colors[2])) out.shorts = ((h >>> 5) & 3) === 0 ? k.main : k.sec;
  if (!tk.socks) out.socks = out.shorts === k.main ? k.sec : ((h >>> 8) & 1) ? k.main : out.shorts;
  out.trim = tk.trim || (pattern === 'plain' || pattern === 'sleeves' ? k.sec : lum(k.main) > 0.55 ? '#16191D' : k.sec);
  out.sleeve = tk.sleeve || (pattern === 'sleeves' ? k.sec : pattern === 'halves' ? null : k.main);
  out.collar = KIT_COLLARS[(h >>> 11) % KIT_COLLARS.length];
  out.cuff = KIT_CUFFS[(h >>> 14) % KIT_CUFFS.length];
  const ov = team && team.design && team.design.kits && team.design.kits.home;
  if (ov) { applyOv(out, ov); if (!okc(ov.trim) && (okc(ov.c1) || okc(ov.c2))) out.trim = out.pattern === 'plain' || out.pattern === 'sleeves' ? out.sec : lum(out.main) > 0.55 ? '#16191D' : out.sec; }
  return out;
}

const THIRD = ['#1B1F24', '#0F2A4A', '#5B2A86', '#0E6E5C', '#F28C28', '#C8D400', '#E9E4D4', '#8B1E2D', '#5FB4E6', '#2B2F6B', '#D94F70', '#3E4A3D'];
/**
 * A club's three kits as full designs (home from kitDesign; away a light or dark change strip with the club colour as
 * trim; third a colour of its own far from both). Pure, deterministic per club; team.design.kits overrides fields.
 * @param {any} team {id?, name?, colors?, design?} @returns {{home:any, away:any, third:any}}
 */
export function kitSet(team) {
  const c = (team && team.colors) || ['#C8102E', '#FFFFFF'];
  const home = kitDesign(team, { main: c[0], sec: c[1] || '#FFFFFF', shorts: c[2] || c[1] || '#FFFFFF', socks: c[0], stripes: false });
  // a mixed hash: plain FNV of short ids ('id1', 'id2' …) leaves the high bits correlated
  let h = clubHash(team) ^ 0x9E3779B9; h = Math.imul(h ^ (h >>> 16), 0x45D9F3B); h = Math.imul(h ^ (h >>> 16), 0x45D9F3B); h = (h ^ (h >>> 16)) >>> 0;
  const dk = team && team.design && team.design.kits || {};
  // away: the opposite lightness of the home shirt (the second colour if it is far enough), club colour as trim
  const light = lum(home.main) < 0.5;
  let altMain = light ? (lum(home.sec) > 0.62 && kitDist(home.sec, home.main) > 200 ? home.sec : '#F2F0EA') : (lum(home.sec) < 0.4 && kitDist(home.sec, home.main) > 200 ? home.sec : '#1C2128');
  const awayPat = ['plain', 'sash', 'band', 'chevron', 'sidepanels', 'gradient', 'plain', 'hoops'][h & 7];
  const accent = kitDist(home.main, altMain) > 150 ? home.main : home.sec;
  const away = applyOv({ main: altMain, sec: accent, trim: accent, sleeve: altMain, shorts: light ? altMain : '#1C2128', socks: altMain, pattern: awayPat, stripes: false,
    collar: KIT_COLLARS[(h >>> 3) % KIT_COLLARS.length], cuff: KIT_CUFFS[(h >>> 6) % KIT_CUFFS.length], alt: true }, dk.away);
  if (away.shorts === away.main && ((h >>> 9) & 1)) away.shorts = accent;
  // third: a colour of its own, far from both shirts
  const start = (h >>> 10) % THIRD.length; let tm = THIRD[start];
  for (let i = 0; i < THIRD.length; i++) { const x = THIRD[(start + i) % THIRD.length]; if (kitDist(x, home.main) > 170 && kitDist(x, away.main) > 170) { tm = x; break; } }
  const tAcc = lum(tm) > 0.55 ? (kitDist(home.main, tm) > 150 ? home.main : '#1B1F24') : (lum(home.sec) > 0.5 && kitDist(home.sec, tm) > 150 ? home.sec : kitDist(home.main, tm) > 150 ? home.main : '#F2F0EA');
  const thirdPat = ['plain', 'thinhoops', 'chevron', 'gradient', 'pinstripes', 'quarters', 'band', 'sidepanels'][(h >>> 13) & 7];
  const third = applyOv({ main: tm, sec: tAcc, trim: tAcc, sleeve: tm, shorts: lum(tm) > 0.55 ? tm : '#15181C', socks: tm, pattern: thirdPat, stripes: false,
    collar: KIT_COLLARS[(h >>> 16) % KIT_COLLARS.length], cuff: KIT_CUFFS[(h >>> 19) % KIT_CUFFS.length], alt: true }, dk.third);
  if (third.pattern === 'sleeves') third.sleeve = third.sec; if (away.pattern === 'sleeves') away.sleeve = away.sec;
  return { home, away, third };
}

/**
 * Change kit for the away side when the shirts clash: a light or dark shirt (or the club's second colour) with the
 * club colour as trim, in a plain or sash design. Pure.
 * @param {any} team @param {any} k the away side's home design @param {string} alt new shirt colour
 */
export function awayDesign(team, k, alt) {
  const h = clubHash(team) >>> 3; const club = k.main;
  const pattern = ['plain', 'sash', 'plain', 'sleeves'][h & 3];
  const sh = kitDist(alt, k.shorts) < 90 ? club : (lum(alt) > 0.6 ? (lum(club) < 0.6 ? club : '#1A1C20') : alt);
  return Object.assign({}, k, { main: alt, sec: club, socks: alt, shorts: sh, stripes: false, pattern, trim: club, sleeve: pattern === 'sleeves' ? club : alt, alt: true });
}

/**
 * Colour slot of a pattern at torso coordinates (u across 0..1 seen from the front, v from collar 0 to hem 1). Pure.
 * @param {string} p @param {number} u @param {number} v @returns {0|1}
 */
export function patternSlot2(p, u, v) {
  switch (p) {
    case 'stripes': return (Math.floor(u * 7) & 1) ? 1 : 0;
    case 'pinstripes': return Math.abs(((u * 9) % 1) - 0.5) < 0.07 ? 1 : 0;
    case 'hoops': return v > 0.12 && (Math.floor((v - 0.12) * 5.5) & 1) ? 1 : 0;
    case 'halves': return u < 0.5 ? 0 : 1;
    case 'sash': return Math.abs((v * 0.95 + 0.05) - (1 - u)) < 0.16 ? 1 : 0;
    case 'chevron': { const y = 0.2 + (0.5 - Math.abs(u - 0.5)) * 0.55; return Math.abs(v - y) < 0.075 ? 1 : 0; }
    case 'quarters': return (u < 0.5) !== (v < 0.5) ? 1 : 0;
    case 'sidepanels': return u < 0.13 || u > 0.87 ? 1 : 0;
    case 'band': return v > 0.3 && v < 0.47 ? 1 : 0;
    case 'thinhoops': return v > 0.1 && (Math.floor(v * 14) & 1) ? 1 : 0;
    case 'gradient': { const f = Math.max(0, Math.min(1, (v - 0.3) / 0.65)); const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; return (B[(Math.floor(v * 64) & 3) * 4 + (Math.floor(u * 64) & 3)] + 0.5) / 16 < f ? 1 : 0; }
    default: return 0;
  }
}

/** Number colour on a shirt: dark on light shirts, light on dark ones (the second colour when it contrasts). */
export function numberInk(k) {
  const base = k.pattern === 'stripes' || k.pattern === 'hoops' || k.pattern === 'halves' || k.pattern === 'quarters' || k.pattern === 'thinhoops' ? null : k.main;
  if (!base) return lum(k.main) > 0.55 ? '#15181C' : '#F4F6F5';
  if (lum(base) > 0.55) return lum(k.sec) < 0.45 ? k.sec : '#15181C';
  return lum(k.sec) > 0.6 ? k.sec : '#F4F6F5';
}

const REFS = [
  { main: '#1E2328', sec: '#C9E34A' }, { main: '#E9D84A', sec: '#1E2328' }, { main: '#2E9C8B', sec: '#0F1A1C' }, { main: '#D8473A', sec: '#16181B' }, { main: '#6A55C8', sec: '#F2F2F2' },
];
/**
 * Referee and assistants: charcoal unless a team or keeper is close to it, then the first strip that differs from all.
 * @param {any[]} kits resolved [home, away] @returns {{main:string,sec:string,shorts:string,socks:string,stripes:false,gk:string,gkSec:string,pattern:string,trim:string}}
 */
export function refereeKit(kits) {
  const avoid = []; for (const k of kits || []) if (k) { avoid.push(k.main); if (k.gk) avoid.push(k.gk); if (k.pattern !== 'plain' && k.sec) avoid.push(k.sec); }
  const r = REFS.find((c) => avoid.every((x) => kitDist(c.main, x) > 150)) || REFS[0];
  return { main: r.main, sec: r.sec, shorts: '#15181B', socks: r.main, stripes: false, gk: r.main, gkSec: r.sec, pattern: 'plain', trim: r.sec, sleeve: r.main };
}

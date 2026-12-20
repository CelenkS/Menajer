/**
 * Tifo / card choreography ("koreografi"): a procedural library of stand mosaics made from the clubs' colours,
 * crest and name, scaled by attendance and how big the match is.
 *
 *  const plan = planTifo({ level, seed, home:{c1,c2,name,city}, away:{c1,c2}, derby })
 *  plan.main / plan.end / plan.away  → { pattern, text?, reveal }   (null = no mosaic in that stand)
 *  const cv = paintDesign(plan.main, w, h, colours, crestImage)    // browser: the design the cards sample
 *
 * Mosaics are made of cards held by fans: the crowd module samples the design once per card and draws the cards over
 * the fans with small gaps and per-card shimmer, so a mosaic reads as people holding cards, not a printed banner.
 * The banner lines are original Turkish lines; no real club chants or slogans.
 * Country character (render/broadcast.js): with an active broadcast profile (or o.culture) the ultras culture moves the
 * show level, the tifo style picks the patterns ('cards' mosaics, 'banner' giant banners, 'flags' flag seas) and the
 * pyro culture decides flares and smoke. Without one the plans are exactly as before.
 * @module render/tifo
 */
import { activeBroadcast } from './broadcast.js';
const cultureOf = (o) => (o.culture !== undefined ? o.culture : (activeBroadcast() || {}).atmo) || null;

/** The pattern library (12). Geometric ones are pure (patternSlot); text and crest are rasterised in paintDesign. */
export const PATTERNS = Object.freeze(['stripes', 'bands', 'checks', 'diagonal', 'chevron', 'gradient', 'halves', 'ring', 'crest', 'text', 'textBand', 'stars']);

/** Original Turkish banner lines. {S} city, {K} club. Upper-cased with the Turkish locale. */
export const LINES = Object.freeze([
  '{S} BİZİMDİR', '{K} SONSUZA DEK', 'BURADA KİMSE RAHAT YOK', 'BURASI BİZİM EVİMİZ', 'SONUNA KADAR SENİNLEYİZ', '{K} HİÇ YALNIZ DEĞİL',
]);

/**
 * How big the show is: 0 scattered flags and scarves, 1 an ultras mosaic behind the goal, 2 home end + main stand,
 * 3 the full show (derby, final, title decider): every stand, the card-flip reveal, the away end in its own colours.
 * @param {{fill?:number, seats?:number, atmo?:number, derby?:boolean, final?:boolean, decider?:boolean, ko?:boolean}} o
 * @returns {0|1|2|3}
 */
export function tifoLevel(o) {
  const fill = o.fill == null ? 0.7 : o.fill, seats = o.seats || 20000, atmo = o.atmo == null ? 0.6 : o.atmo;
  const crowd = fill * Math.min(1, seats / 30000);       // a full 6 000-seat ground is not a full 50 000 one
  if (fill < 0.35 || crowd < 0.12) return 0;
  if (o.derby || o.final || o.decider) return crowd > 0.3 ? 3 : 2;
  const cu = cultureOf(o);
  const s = crowd * 0.6 + atmo * 0.4 + (o.ko ? 0.1 : 0) + (cu ? ((cu.ultras ?? 0.5) - 0.5) * 0.3 : 0);
  return s > 0.72 ? 2 : s > 0.42 ? 1 : 0;
}

/** Small deterministic generator (the plan is the same on every device for the same match). */
function rng(seed) { let s = (seed * 2654435761 >>> 0) || 7; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/** Fill a banner line with the city / club name. */
export function lineText(tpl, o) {
  const city = (o.city || '').trim(), club = (o.name || '').trim();
  let t = tpl;
  if (t.includes('{S}') && !city) t = LINES[1];
  if (t.includes('{K}') && !club) t = LINES[2];
  return t.replace('{S}', city).replace('{K}', club).toLocaleUpperCase('tr');
}

/**
 * Choose the choreography for a match (pure, seeded).
 * @param {{level:number, seed?:number, home:{name?:string, city?:string}, derby?:boolean}} o
 * @returns {{level:number, main:any, end:any, away:any, flares:boolean, confetti:boolean}}
 */
export function planTifo(o) {
  const r = rng((o.seed || 1) + 11); const L = o.level | 0;
  const pick = (a) => a[Math.floor(r() * a.length)];
  const geo = ['stripes', 'bands', 'checks', 'diagonal', 'chevron', 'gradient', 'halves', 'stars'];
  const line = lineText(pick(LINES), o.home || {});
  if (L <= 0) return { level: 0, main: null, end: null, away: null, flares: false, confetti: false };
  const cu = cultureOf(o);
  if (cu) {   // the country's way: card mosaics, giant banners or a sea of flags, and its pyro habits
    const st = cu.tifo || 'cards'; const r2 = rng((o.seed || 1) + 29);
    const endP = st === 'banner' ? (L >= 2 ? 'crest' : pick(['bands', 'halves'])) : st === 'flags' ? (L >= 3 ? 'crest' : pick(['stripes', 'diagonal', 'chevron'])) : L >= 2 ? 'crest' : pick(['checks', 'stars', 'ring']);
    const end = { pattern: endP, reveal: L >= 3 && st !== 'flags' ? 'flip' : 'rise' };
    const mainP = st === 'banner' ? 'textBand' : st === 'flags' ? pick(['stripes', 'bands', 'gradient']) : L >= 3 ? 'text' : pick(['text', 'checks', 'ring', 'stars']);
    const main = L >= 2 ? { pattern: mainP, text: line, reveal: L >= 3 && st === 'cards' ? 'flip' : 'rise', sub: pick(geo) } : null;
    const away = L >= 3 ? { pattern: pick(st === 'flags' ? ['stripes', 'bands'] : ['stripes', 'bands', 'checks']), reveal: 'rise' } : null;
    const fl = cu.flares || 0, sm = cu.smoke || 0;
    const flares = (L >= 3 && (!!o.derby || fl > 0.3)) || (L >= 2 && r2() < fl * 0.7) || (L >= 1 && fl > 0.85 && r2() < 0.5);
    const smoke = (L >= 2 && r2() < sm * 0.8) || (!!o.derby && sm > 0.4);
    return { level: L, main, end, away, flares, smoke, confetti: L >= 2 && st !== 'banner', style: st };
  }
  // the home end always shows something once there is a show; the main stand from level 2; the away end at level 3
  const end = { pattern: L >= 2 ? 'crest' : pick(['stripes', 'checks', 'diagonal']), reveal: L >= 3 ? 'flip' : 'rise' };
  const main = L >= 2 ? { pattern: L >= 3 ? 'text' : pick(['textBand', 'text', ...geo.slice(0, 3)]), text: line, reveal: L >= 3 ? 'flip' : 'rise', sub: pick(geo) } : null;
  const away = L >= 3 ? { pattern: pick(['stripes', 'bands', 'checks']), reveal: 'rise' } : null;
  return { level: L, main, end, away, flares: L >= 3 && !!o.derby, confetti: L >= 2 };
}

/**
 * Colour slot (0 main, 1 second, 2 accent) of a geometric pattern at (u, v) in 0..1 (v = 0 front row, 1 back row).
 * Pure, so the library is testable without a canvas.
 * @param {string} p @param {number} u @param {number} v @param {number} [t] seconds (gradient wave)
 */
export function patternSlot(p, u, v, t = 0) {
  switch (p) {
    case 'stripes': return Math.floor(u * 24) % 2;
    case 'bands': return Math.floor(v * 6) % 2;
    case 'checks': return (Math.floor(u * 18) + Math.floor(v * 4)) % 2;
    case 'diagonal': return Math.floor((u * 6 + v * 1.2) * 2) % 2;
    case 'chevron': return Math.floor((Math.abs(u - 0.5) * 5 + v * 1.4) * 2) % 2;
    case 'gradient': { const w = 0.5 + 0.5 * Math.sin(u * 9 - t * 2.4 + v * 2); return w > 0.66 ? 0 : w > 0.33 ? 2 : 1; }
    case 'halves': return u < 0.5 ? 0 : 1;
    case 'ring': { const d = Math.hypot((u - 0.5) * 4, v - 0.5); return d < 0.22 ? 1 : d < 0.36 ? 0 : d < 0.42 ? 2 : 1; }
    case 'stars': { const a = Math.sin(u * 191.3 + v * 37.7) * 43758.5; return a - Math.floor(a) > 0.93 ? 2 : Math.floor(v * 3) % 2; }
    default: return 0;
  }
}

/**
 * Card-flip reveal: progress of one card row (0 shows the back, 1 the front) at time t; rows flip front row first,
 * a "Mexican" ripple across the stand within the row. Pure.
 * @param {number} row 0 = front @param {number} rows @param {number} u 0..1 across @param {number} t seconds since start @param {number} [dur] whole reveal
 */
export function flipAt(row, rows, u, t, dur = 3) {
  const start = (row / Math.max(1, rows)) * dur * 0.75 + u * dur * 0.12; const p = (t - start) / 0.35;
  return Math.max(0, Math.min(1, p));
}

/**
 * Paint a design into a canvas (browser). Slots: c[0] main, c[1] second, c[2] accent (a light neutral when the two
 * club colours are too close). Text and crest mosaics use big condensed lettering / the crest image on a field.
 * @param {{pattern:string, text?:string, sub?:string}} spec @param {number} w @param {number} h
 * @param {string[]} c colours @param {CanvasImageSource|null} [crest] @param {(w:number,h:number)=>HTMLCanvasElement} mk
 */
export function paintDesign(spec, w, h, c, crest, mk) {
  const cv = mk(w, h), g = cv.getContext('2d'); const p = spec.pattern;
  if (p === 'text' || p === 'textBand') {
    // field: club colour, the line in the second colour; textBand adds stripes above and below
    g.fillStyle = c[0]; g.fillRect(0, 0, w, h);
    if (p === 'textBand') { g.fillStyle = c[1]; for (let i = 0; i < 24; i += 2) g.fillRect(i * w / 24, 0, w / 24, h * 0.18); for (let i = 1; i < 24; i += 2) g.fillRect(i * w / 24, h * 0.82, w / 24, h * 0.18); }
    const txt = spec.text || ''; let fs = h * (p === 'text' ? 0.62 : 0.5);   // lettering a card-mosaic can hold legibly
    const font = (s) => `900 ${s}px "Sofia Sans Extra Condensed","Sofia Sans Condensed",sans-serif`;
    g.font = font(fs); const mw = g.measureText(txt).width; if (mw > w * 0.86) { fs *= w * 0.86 / mw; g.font = font(fs); }
    g.fillStyle = c[1]; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h * 0.53);
    return cv;
  }
  if (p === 'crest') {
    // crest mosaic: rings in club colours, the crest in the middle (or a shield with the initials as a fallback)
    g.fillStyle = c[0]; g.fillRect(0, 0, w, h);
    g.fillStyle = c[1]; for (let i = 0; i < 16; i += 2) { g.fillRect(i * w / 16, 0, w / 16, h); }
    const R = h * 0.48, cx = w / 2, cy = h / 2;
    g.fillStyle = c[2]; g.beginPath(); g.ellipse(cx, cy, R * 1.25, R * 1.02, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = c[0]; g.beginPath(); g.ellipse(cx, cy, R * 1.1, R * 0.9, 0, 0, Math.PI * 2); g.fill();
    if (crest) { const s = R * 1.7; g.drawImage(crest, cx - s / 2, cy - s / 2, s, s); }
    else { g.fillStyle = c[1]; g.beginPath(); g.moveTo(cx - R * 0.6, cy - R * 0.7); g.lineTo(cx + R * 0.6, cy - R * 0.7); g.lineTo(cx + R * 0.6, cy + R * 0.1); g.quadraticCurveTo(cx, cy + R * 0.9, cx - R * 0.6, cy + R * 0.1); g.closePath(); g.fill(); }
    return cv;
  }
  const im = g.createImageData(w, h), d = im.data; const rgbOf = (s) => { const n = parseInt(s.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const C = c.map(rgbOf);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = C[patternSlot(p, x / w, 1 - y / h)] || C[0]; const i = (y * w + x) * 4; d[i] = k[0]; d[i + 1] = k[1]; d[i + 2] = k[2]; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); return cv;
}

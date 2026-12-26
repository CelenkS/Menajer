/**
 * 3D stadium: a modern seating bowl sized from the club's capacity (one to three tiers, rounded corners, radial aisles
 * with stair steps, vomitories, a VIP/press band under the upper tier, LED ribbon fascias), individual seats in the
 * club's colours, an instanced crowd filling them by attendance, a cantilever roof whose front edge carries the
 * floodlight strips (or four masts when the stands are open), two generic screens, turf with mowing patterns, chalk
 * lines, goals with nets that bulge, corner flags and LED ad boards ("MENAJER 26", city and home club; no real
 * sponsors). Low cost: a handful of merged meshes; seats and fans are one instanced draw each.
 *
 *   const st = buildStadium(THREE, { night, lite, kits, crowd, panels, font, seats, colors, roof, pitch });  scene.add(st.group);
 *   st.update(t, dt, ball);   // crowd motion, flags, net bulge
 *   st.react('goal', side);   st.views;   st.dispose();
 *
 * World mapping: match (x, y, z-up) → three (x, z, y). Main thread only.
 * @module render3d/stadium
 */
import { sunShade, SUNSHADE_GLSL } from './sunshade.js';
import { floodLit, setFloodLit, floodLitMaterial } from './floodlit.js';

const TAU = Math.PI * 2;
/** Deterministic PRNG (mulberry32). */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function arcPts(cx, cy, r, a0, a1, n) { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return o; }
/** Pitch markings as polylines in metres (same geometry as the 2D pitch). Pure. */
export function pitchLines() {
  const L = [];
  L.push([[0, 0], [105, 0], [105, 68], [0, 68], [0, 0]]); L.push([[52.5, 0], [52.5, 68]]); L.push(arcPts(52.5, 34, 9.15, 0, TAU, 72));
  for (const s of [0, 1]) { const x0 = s ? 105 : 0, d = s ? -1 : 1;
    L.push([[x0, 13.84], [x0 + d * 16.5, 13.84], [x0 + d * 16.5, 54.16], [x0, 54.16]]); L.push([[x0, 24.84], [x0 + d * 5.5, 24.84], [x0 + d * 5.5, 43.16], [x0, 43.16]]);
    const a = Math.acos(5.5 / 9.15); L.push(s ? arcPts(94, 34, 9.15, Math.PI - a, Math.PI + a, 24) : arcPts(11, 34, 9.15, -a, a, 24)); }
  for (const [cx, cy, a0] of [[0, 0, 0], [105, 0, Math.PI / 2], [105, 68, Math.PI], [0, 68, -Math.PI / 2]]) L.push(arcPts(cx, cy, 1, a0, a0 + Math.PI / 2, 8));
  return L;
}
const GX0 = -12, GX1 = 117, GY0 = -10, GY1 = 78;   // turf texture extent (m)

// ---------- bowl layout (pure) ----------
/** Inner edge of the bowl (three x/z = match x/y): a rounded rectangle 11 m behind the goal lines, 9 m off the touchlines. */
const SEATW = 0.5, AISLE = 1.1;   // a real stand's stair aisle (~1.1 m): wider read as pale stripes down every block on the broadcast picture
/** Default inner edge {x0, x1, z0, z1, r0}; a style profile (stadiumStyleFor) moves the stands closer (boxy) or out (running track). */
const GEO = { x0: -11, x1: 116, z0: -9, z1: 77, r0: 9 };
/**
 * The bowl's path: four straights and four corner arcs, each split into seat blocks and radial aisles (iv). Pure.
 * @returns {any[]} segments {k:'L'|'A', p,t,n,len | c,a0,a1, side, long, iv:[{u0,u1,aisle,blk,vom}]}
 */
export function bowlPath(g = GEO) {
  const BX0 = g.x0, BX1 = g.x1, BZ0 = g.z0, BZ1 = g.z1, R0 = g.r0;
  const lx = BX1 - BX0 - 2 * R0, lz = BZ1 - BZ0 - 2 * R0, H = Math.PI / 2;
  const S = [
    { k: 'L', p: [BX0 + R0, BZ0], t: [1, 0], n: [0, -1], len: lx, side: 'far', long: true }, { k: 'A', c: [BX1 - R0, BZ0 + R0], a0: -H, a1: 0 },
    { k: 'L', p: [BX1, BZ0 + R0], t: [0, 1], n: [1, 0], len: lz, side: 'endR' }, { k: 'A', c: [BX1 - R0, BZ1 - R0], a0: 0, a1: H },
    { k: 'L', p: [BX1 - R0, BZ1], t: [-1, 0], n: [0, 1], len: lx, side: 'near', long: true }, { k: 'A', c: [BX0 + R0, BZ1 - R0], a0: H, a1: 2 * H },
    { k: 'L', p: [BX0, BZ1 - R0], t: [0, -1], n: [-1, 0], len: lz, side: 'endL' }, { k: 'A', c: [BX0 + R0, BZ0 + R0], a0: 2 * H, a1: 3 * H },
  ];
  for (const s of S) {
    s.iv = [];
    if (s.k === 'L') { const nb = Math.max(3, Math.round(s.len / 13)); const bl = (s.len - (nb - 1) * AISLE) / nb;
      for (let b = 0; b < nb; b++) { const u0 = b * (bl + AISLE);
        if (b % 2 === 1) { const m = u0 + bl / 2; s.iv.push({ u0, u1: m - 1.3, blk: b }, { u0: m - 1.3, u1: m + 1.3, blk: b, vom: true }, { u0: m + 1.3, u1: u0 + bl, blk: b }); }
        else s.iv.push({ u0, u1: u0 + bl, blk: b });
        if (b < nb - 1) s.iv.push({ u0: u0 + bl, u1: u0 + bl + AISLE, aisle: true, blk: b }); } }
    else { const am = (s.a0 + s.a1) / 2, da = AISLE / 2 / (R0 + 12); const n = R0 > 20 ? 6 : 3;
      for (let i = 0; i < n; i++) s.iv.push({ u0: s.a0 + (am - da - s.a0) * i / n, u1: s.a0 + (am - da - s.a0) * (i + 1) / n, blk: 0 });
      s.iv.push({ u0: am - da, u1: am + da, aisle: true, blk: 0 });
      for (let i = 0; i < n; i++) s.iv.push({ u0: am + da + (s.a1 - am - da) * i / n, u1: am + da + (s.a1 - am - da) * (i + 1) / n, blk: 1 }); }
  }
  return S;
}
/** Seats in one row at offset d (m behind the bowl's inner edge), aisles excluded. Pure. */
function rowSeats(d, endsOnly, g = GEO, openCorners = false) { const lx = g.x1 - g.x0 - 2 * g.r0, lz = g.z1 - g.z0 - 2 * g.r0; const per = (endsOnly ? 2 * lz : 2 * (lx + lz)) + (endsOnly || openCorners ? 0 : TAU * (g.r0 + d)); return per * 0.9 / SEATW; }
/**
 * Tiers from the capacity: under 12 000 one tier (ends and corners lower), under 30 000 two, else three; rows grow until
 * the seats about match the capacity (a 16-row minimum keeps the broadcast gantry in front of the near stand). Pure.
 * @param {number} seats @param {{roof?:string, lite?:boolean, geo?:any, open?:boolean, steep?:number, tierBias?:number}} [o]
 * @returns {{tiers:{rows:number,depth:number,rise:number,d0:number,h0:number,fb:number}[], small:boolean, endRows:number, roof:string, roofIn:number, roofH:number, top:number, back:number, vom:number[], awayBlocks:number, est:number}}
 * @example bowlPlan(25000).tiers.length // 2
 */
export function bowlPlan(seats, o = {}) {
  const cap = Math.max(2000, Math.min(90000, +seats || 25000));
  const tb = o.tierBias || 0, small = cap < 12000 * (tb < 0 ? 1.6 : 1), nT = small ? 1 : cap < 30000 * (tb < 0 ? 1.5 : 1) ? 2 : 3; const k = o.steep || 1;
  const spec = [{ depth: 0.8, rise: 0.42 * k }, { depth: 0.82, rise: (nT === 3 ? 0.5 : 0.6) * k }, { depth: 0.85, rise: 0.62 * k }];
  const share = nT === 1 ? [1] : nT === 2 ? [0.66, 0.34] : [0.44, 0.16, 0.4];
  const tiers = []; let d = 0, h = 1.3, fb = 0, est = 0;
  for (let ti = 0; ti < nT; ti++) {
    const T = spec[ti]; let rows = 0, got = 0; const want = cap * share[ti];
    const min = ti === 0 ? (nT > 1 ? 20 : 16) : ti === 1 && nT === 3 ? 7 : 6, max = ti === 0 ? 26 : ti === 1 && nT === 3 ? 10 : 30;
    while (rows < max && (rows < min || got < want)) { const dd = d + rows * T.depth; got += rowSeats(dd, false, o.geo, o.open) * (small ? 0.6 : 1); rows++; }
    tiers.push({ rows, depth: T.depth, rise: T.rise, d0: d, h0: h, fb }); est += got;
    const back = d + rows * T.depth, top = h + (rows - 1) * T.rise;
    // the next tier overhangs the back rows of this one; its front (fascia) sits over a 2.4 m clearance
    d = back - (ti === 0 ? 3.2 : 2.6); fb = top + 2.4; h = fb + (ti === 0 ? 2.8 : 2.2);
  }
  const L = tiers[tiers.length - 1]; const top = L.h0 + (L.rows - 1) * L.rise, back = L.d0 + L.rows * L.depth;
  const roof = ['none', 'partial', 'full', 'main'].includes(o.roof) ? o.roof : cap < 8000 ? 'none' : cap >= 35000 ? 'full' : 'partial';
  const roofIn = roof === 'full' ? 1.5 : nT > 1 ? tiers[1].d0 - 2 : back * 0.35;
  const T0 = tiers[0];
  return { tiers, small, endRows: small ? Math.max(8, Math.round(T0.rows * 0.55)) : T0.rows + 99, roof, roofIn, roofH: top + 4.2, top, back,
    vom: [Math.round(T0.rows * 0.42), Math.round(T0.rows * 0.42) + 4], awayBlocks: 3, est: Math.round(est) };
}

/** Seat colours from the club colours: the main colour (or the second when the main is near white), a second tier tone. */
function seatPalette(THREE, colors) {
  const C = colors.map((c) => new THREE.Color(c || '#888888'));
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const pick = C.find((c) => lum(c) < 0.7 && lum(c) > 0.004) || C[0];
  const alt = C.find((c) => c !== pick && lum(c) < 0.75 && lum(c) > 0.004) || pick.clone().multiplyScalar(0.62);
  const wall = pick.clone().multiplyScalar(0.55);
  const glow = (lum(pick) < 0.02 ? new THREE.Color(0x9fb6c8) : pick.clone()).multiplyScalar(1.4);
  return { main: pick, alt, wall, glow };
}

// ---------- national stadium styles ----------
/** Country code → naming culture (same families as data/countries.json), for callers that only have a code. */
const CULT = {};
for (const [k, v] of Object.entries({ tr: 'TR AZ UZ KG TM', en: 'EN SC WA ND IE JM TT', es: 'ES AD', it: 'IT MT SM', de: 'DE AT CH', fr: 'FR LU',
  pt: 'PT AO MZ CV', nl: 'NL BE', dk: 'DK', se: 'SE', no: 'NO', fi: 'FI', is: 'IS FO', pl: 'PL', cz: 'CZ SK', hu: 'HU', ro: 'RO MD', bg: 'BG',
  rs: 'RS ME MK', hr: 'HR SI', ba: 'BA', al: 'AL XK', gr: 'GR CY', ru: 'RU BY KZ', ua: 'UA', ka: 'GE', am: 'AM', il: 'IL', baltic: 'LT LV EE',
  br: 'BR', latam: 'AR UY CO CL PY EC VE PE BO MX CR PA HN GT SV DO PR CU', jp: 'JP', kr: 'KR', ar: 'SA AE BH JO LB SY IQ QA KW EG', ir: 'IR PK',
  sea: 'ID MY PH TH VN', afen: 'NG GH KE UG TZ ZM ZW ZA', affr: 'SN CI CM ML GN BF CD', maghreb: 'MA DZ TN LY', usa: 'US CA', oce: 'AU NZ' })) for (const c of v.split(' ')) CULT[c] = k;
/** Naming culture → stadium family. */
const FAMILY = { en: 'english', de: 'german', nl: 'german', fr: 'modern', es: 'iberian', pt: 'iberian', it: 'italian', tr: 'turkish', gr: 'latin', il: 'latin',
  ar: 'desert', ir: 'desert', maghreb: 'desert', affr: 'desert', afen: 'desert', br: 'latin', latam: 'latin',
  dk: 'nordic', se: 'nordic', no: 'nordic', fi: 'nordic', is: 'nordic', baltic: 'nordic',
  pl: 'eastern', cz: 'eastern', hu: 'eastern', ro: 'eastern', bg: 'eastern', rs: 'eastern', hr: 'eastern', ba: 'eastern', al: 'eastern', ru: 'eastern', ua: 'eastern', ka: 'eastern', am: 'eastern',
  jp: 'asian', kr: 'asian', sea: 'asian', usa: 'asian', oce: 'oval' };
/** Per-family base: architecture, roof, lights, seats, terraces, flags, weather, grass, concrete. Probabilities (p*) are rolled per club. */
const FAM = {
  english: { arch: 'boxy', corners: 0.35, steep: 1.12, roof: 'full', shape: 'sloped', towers: 0.15, seats: 'club', terrace: 0, fence: 0, flags: 0.2, weather: 'mist', grass: 'lush', conc: 'cool', roofTone: 'dark', tierBias: 0, label: 'Dört ayrı dik tribün, sahaya çok yakın' },
  german: { arch: 'bowl', corners: 1, steep: 1.22, roof: 'full', shape: 'flat', towers: 0, seats: 'club', terrace: 'end', fence: 0, flags: 0.75, weather: 'cold', grass: 'lush', conc: 'cool', roofTone: 'light', tierBias: 0, label: 'Kapalı dik çanak, ayakta tribün' },
  modern: { arch: 'bowl', corners: 1, steep: 1.08, roof: 'full', shape: 'arched', towers: 0, seats: 'pattern', terrace: 0, fence: 0, flags: 0.3, weather: 'clear', grass: 'lush', conc: 'cool', roofTone: 'light', tierBias: 0, label: 'Modern kapalı arena' },
  iberian: { arch: 'bowl', corners: 1, steep: 1.3, roof: 'partial', shape: 'sloped', towers: 0.1, seats: 'pattern', terrace: 0, fence: 0, flags: 0.5, weather: 'warm', grass: 'deep', conc: 'warm', roofTone: 'dark', tierBias: 0, label: 'Çok dik beton çanak' },
  italian: { arch: 'track', pTrack: 0.55, corners: 1, steep: 0.9, roof: 'partial', shape: 'sloped', towers: 0.65, seats: 'pattern', terrace: 0, fence: 1, flags: 0.85, weather: 'warm', grass: 'lush', conc: 'warm', roofTone: 'dark', tierBias: 0, label: 'Kavisli tribünler, curva ve file' },
  turkish: { arch: 'bowl', corners: 1, steep: 1.15, roof: 'full', shape: 'sloped', towers: 0, seats: 'club', terrace: 0, fence: 0, flags: 1, weather: 'clear', grass: 'lush', conc: 'cool', roofTone: 'dark', tierBias: 0, label: 'Kapalı, bayraklarla dolu kazan' },
  latin: { arch: 'bowl', pTrack: 0.3, corners: 1, steep: 1.0, roof: 'main', shape: 'sloped', towers: 0.9, seats: 'plain', terrace: 'all', fence: 1, flags: 1, weather: 'haze', grass: 'dry', conc: 'warm', roofTone: 'dark', tierBias: 0, label: 'Beton basamaklar, tel örgü ve bayraklar' },
  desert: { arch: 'track', pTrack: 0.6, corners: 1, steep: 0.95, roof: 'main', shape: 'arched', towers: 0.7, seats: 'mixed', terrace: 0, fence: 0.6, flags: 0.6, weather: 'haze', grass: 'dry', conc: 'sand', roofTone: 'light', tierBias: 0, label: 'Sıcak, pistli açık stadyum' },
  nordic: { arch: 'boxy', corners: 0, steep: 1.0, roof: 'full', shape: 'sloped', towers: 0.6, seats: 'plain', terrace: 0, fence: 0, flags: 0.25, weather: 'snow', grass: 'cold', conc: 'cool', roofTone: 'wood', tierBias: -1, label: 'Küçük, ayrı, ahşap ve metal tribünler' },
  eastern: { arch: 'track', pTrack: 0.7, corners: 1, steep: 0.85, roof: 'partial', shape: 'sloped', towers: 0.85, seats: 'mixed', terrace: 0, fence: 0.7, flags: 0.55, weather: 'mist', grass: 'cold', conc: 'grey', roofTone: 'dark', tierBias: 0, label: 'Atletizm pistli eski çanak, ışık kuleleri' },
  asian: { arch: 'bowl', corners: 1, steep: 1.05, roof: 'full', shape: 'arched', towers: 0, seats: 'mixed', terrace: 0, fence: 0, flags: 0.35, weather: 'clear', grass: 'lush', conc: 'cool', roofTone: 'light', tierBias: 0, label: 'Kemerli çatılı modern arena' },
  oval: { arch: 'track', pTrack: 1, corners: 1, steep: 0.9, roof: 'partial', shape: 'sloped', towers: 0.9, seats: 'plain', terrace: 0, fence: 0, flags: 0.2, weather: 'warm', grass: 'lush', conc: 'warm', roofTone: 'light', tierBias: 0, label: 'Oval saha, ışık kuleleri' },
};
const FAMS = Object.keys(FAM);
const hashStr = (t) => { let x = 2166136261; for (const ch of String(t)) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
/** Generic seat colours for 'plain' schemes (municipal grounds). */
const PLAIN = ['#2a5db0', '#1f7a4a', '#8a8f94', '#c9a227', '#b33a2e', '#3a4a8a'];
/** Sky / air per weather (night, day). */
const SKY = {
  clear: { n: [0x050d1a, 0x23384e, 0x4a6a8e, 0x141c26], d: [0x3f73b3, 0xbfd6ea, 0xdbe8f2, 0xb4cde4] },
  cold: { n: [0x060c16, 0x243444, 0x56708c, 0x161e28], d: [0x5a80aa, 0xc9d8e4, 0xe2ebf2, 0xbfd0de] },
  warm: { n: [0x080a18, 0x2c2a40, 0x6a5a6a, 0x1a1a24], d: [0x4a7fc0, 0xd8dcd8, 0xf0e6d0, 0xc8d2d8] },
  haze: { n: [0x0c0a12, 0x3a2e30, 0x8a6a4a, 0x221c1c], d: [0x7a98b8, 0xe6d6b4, 0xf2e2c0, 0xd8cdb4] },
  mist: { n: [0x090e14, 0x2a343a, 0x5a6670, 0x1e262c], d: [0x7d8c98, 0xc4ccd2, 0xd8dee2, 0xb8c2c8] },
  snow: { n: [0x0a1220, 0x34404e, 0x7a8aa0, 0x262e38], d: [0x8a9aab, 0xd8dee4, 0xeef2f6, 0xcdd6de] },
};
/**
 * A stadium style from the club's country (and a per-club seed): architecture ('bowl' rounded and continuous, 'boxy'
 * four separate steep stands close to the pitch, 'track' an oval bowl around a running track), open or filled corners,
 * roof cover and shape, floodlights (roof strips or corner towers), seat colours, standing terraces, fences, flag
 * density, weather (sky tint, fog, snow), grass tone and concrete colour. Pure and deterministic, so other screens can
 * share it. Fictional countries (no known code) get a family from their metadata (climate/region) or from a seed.
 * @param {any} country  W.countries entry ({code, cult|nameStyle, climate?, region?}) or a code string
 * @param {any} [club]   {id?, name?, short?, colors?, stadium?:{kind?, roof?}, design?:{stadium?:{roof?, pitch?}}}
 */
/**
 * The stands as a solid for camera checks (pure, plain numbers): the bowl's inner edge (rounded rectangle in match
 * metres x, y), the tiers' tread profile by depth behind that edge, the back wall and the roof. render3d/cam3d.js
 * keeps cinematic cameras out of it. @param {any} plan bowlPlan() @param {any} [g] inner edge {x0,x1,z0,z1,r0}
 * @example standShell(bowlPlan(25000)).x1 // 116
 */
export function standShell(plan, g = GEO) {
  return { x0: g.x0, x1: g.x1, y0: g.z0, y1: g.z1, r0: g.r0, back: plan.back, top: plan.top, roof: plan.roof, roofIn: plan.roofIn, roofH: plan.roofH,
    tiers: plan.tiers.map((T) => ({ d0: T.d0, h0: T.h0, depth: T.depth, rise: T.rise, rows: T.rows, fb: T.fb })) };
}
export function stadiumStyleFor(country, club) {
  const C = typeof country === 'string' ? { code: country } : country || {};
  const code = String(C.code || '').toUpperCase();
  const cult = C.cult || C.nameStyle || CULT[code] || null;
  let family = code === 'US' || code === 'CA' ? 'asian' : code === 'AU' || code === 'NZ' ? 'oval' : cult ? FAMILY[cult] : null;
  if (!family && (C.climate || C.region)) { const t = `${C.climate || ''} ${C.region || ''}`.toLowerCase();
    family = /snow|cold|arctic|nord|north/.test(t) ? 'nordic' : /desert|arid|hot|tropic/.test(t) ? 'desert' : /east|steppe|contin/.test(t) ? 'eastern' : /med|south|warm/.test(t) ? 'latin' : /asia|island|pacific/.test(t) ? 'asian' : null; }
  if (!family) family = FAMS[hashStr(code || C.name || 'x') % FAMS.length];
  const F = FAM[family]; const r = rng(hashStr(`${code}|${club ? club.id ?? club.name ?? club.short ?? '' : ''}`));
  r(); r(); r();   // decorrelate neighbouring seeds
  const roll = (p) => r() < p;
  const kind = club && club.stadium && club.stadium.kind;   // own-club designer: modern / classic / small / athletics
  let arch = F.arch === 'track' ? (roll(F.pTrack ?? 0.5) ? 'track' : 'bowl') : F.arch === 'bowl' && F.pTrack && roll(F.pTrack) ? 'track' : F.arch;
  if (kind === 'athletics') arch = 'track'; else if (kind === 'small') arch = 'boxy'; else if (kind === 'modern' && arch === 'track') arch = 'bowl';
  const corners = arch === 'track' ? 'filled' : arch === 'boxy' ? (roll(F.corners) ? 'filled' : 'open') : 'filled';
  const geo = arch === 'boxy' ? { x0: -7.5, x1: 112.5, z0: -6.2, z1: 74.2, r0: corners === 'open' ? 2 : 6 } : arch === 'track' ? { x0: -19, x1: 124, z0: -16, z1: 84, r0: 30 } : { x0: -11, x1: 116, z0: -9, z1: 77, r0: 9 };
  const towers = kind === 'classic' ? true : roll(F.towers);
  const seatsK = F.seats === 'pattern' && roll(0.3) ? 'club' : F.seats === 'club' && roll(0.15) ? 'pattern' : F.seats;
  const plain = PLAIN[Math.floor(r() * PLAIN.length)];
  const terrace = F.terrace === 'all' ? 'all' : F.terrace === 'end' ? (roll(0.85) ? 'end' : 'none') : 'none';
  const fence = roll(F.fence); const flags = Math.max(0, Math.min(1, F.flags + (r() - 0.5) * 0.3));
  const shape = F.shape === 'sloped' && roll(0.2) ? 'flat' : F.shape;
  return { family, code, label: F.label, arch, corners, geo, steep: F.steep * (0.95 + r() * 0.1), tierBias: F.tierBias, roof: F.roof, shape, towers, strips: !towers || roll(0.3),
    seats: seatsK, plain, terrace, fence, flags, weather: F.weather, grass: F.grass, conc: F.conc, roofTone: F.roofTone, sky: SKY[F.weather] || SKY.clear };
}

/** Geometry builder: triangles with normals, colours (optionally uv); quad(a, b, c, d) with three-space points. */
function geoB(basic, uvs) {
  const P = [], N = [], C = [], U = [];
  return { P, n: () => P.length / 3,
    quad(a, b, c, d, col, uv) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const cc = col ? (Array.isArray(col) ? col : [col.r, col.g, col.b]) : [1, 1, 1];
      for (const p of [a, b, c, a, c, d]) { P.push(p[0], p[1], p[2]); N.push(nx, ny, nz); C.push(cc[0], cc[1], cc[2]); }
      if (uvs) { const [u0, v0, u1, v1] = uv || [0, 0, 1, 1]; U.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1); }
    },
    build(THREE) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeBoundingSphere(); return g; } };
}

/** Turf: mowing pattern by club choice ('natural' stripes, 'hybrid' stripes and a cross-cut check, 'worn' tired grass). */
function turfCanvas(night, lite, pattern, tone) {
  const W = lite ? 1024 : 2048, H = lite ? 700 : 1400; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const sx = W / (GX1 - GX0), sy = H / (GY1 - GY0); const X = (x) => (x - GX0) * sx, Y = (y) => (y - GY0) * sy;
  const worn = pattern === 'worn';
  const TONE = { lush: ['#439449', '#2F7036', '#4E9B4D', '#387A3B'], deep: ['#33903F', '#226532', '#3D9C47', '#287238'], dry: ['#6E9244', '#557236', '#7EA04E', '#62823E'], cold: ['#4E8654', '#386641', '#5A905E', '#41714A'] }[tone || 'lush'] || null;
  // painted stripe contrast is kept soft: the shader adds the view-dependent part (blade lean), strongest at grazing angles
  const mixHex = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
  const A = worn ? '#4A7A3C' : night ? TONE[0] : TONE[2], Bc = worn ? '#41703A' : mixHex(night ? TONE[1] : TONE[3], A, 0.28);
  g.fillStyle = Bc; g.fillRect(0, 0, W, H);
  const band = 105 / 18; for (let i = -3; i < 22; i++) { if (i % 2) continue; g.fillStyle = A; g.fillRect(X(i * band), 0, band * sx, H); }
  // cross-cut: faint perpendicular bands (strong on a hybrid pitch: a checkerboard)
  g.globalAlpha = pattern === 'hybrid' ? 0.14 : 0.085; g.fillStyle = '#062006'; for (let j = 0; j < 14; j++) if (j % 2) g.fillRect(0, Y(j * 68 / 12), W, 68 / 12 * sy); g.globalAlpha = 1;
  const r = rng(7);
  for (let i = 0; i < (lite ? 500 : 1400); i++) { const x = r() * W, y = r() * H, rr = (2 + r() * 10) * sx / 16; g.fillStyle = r() < 0.5 ? 'rgba(255,255,230,.02)' : 'rgba(0,20,0,.03)'; g.beginPath(); g.ellipse(x, y, rr * 2, rr, r() * 3, 0, TAU); g.fill(); }
  for (let i = 0; i < (lite ? 30000 : 120000); i++) { const x = r() * W, y = r() * H; g.fillStyle = r() < 0.5 ? 'rgba(210,240,170,.07)' : 'rgba(0,25,5,.09)'; g.fillRect(x, y, 1, 2 + r() * 2); }
  for (let i = 0; i < 9; i++) { const x = r() * W, y = r() * H, rr = (0.25 + r() * 0.3) * W; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, r() < 0.5 ? 'rgba(255,255,220,.045)' : 'rgba(0,15,0,.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  const img = g.getImageData(0, 0, W, H); const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 18; d[i] += n * 0.6; d[i + 1] += n; d[i + 2] += n * 0.5; }
  g.putImageData(img, 0, 0);
  const wear = (x, y, rx, ry, a) => { const gr = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), rx * sx); gr.addColorStop(0, `rgba(120,96,58,${a})`); gr.addColorStop(1, 'rgba(120,96,58,0)'); g.fillStyle = gr; g.save(); g.translate(X(x), Y(y)); g.scale(1, ry / rx); g.translate(-X(x), -Y(y)); g.beginPath(); g.arc(X(x), Y(y), rx * sx, 0, TAU); g.fill(); g.restore(); };
  const wk = worn ? 1.7 : 1;
  for (const x of [2.5, 102.5]) { wear(x, 34, 4.5 * wk, 6 * wk, worn ? 0.5 : 0.22); wear(x === 2.5 ? 11 : 94, 34, 1.4 * wk, 1.4 * wk, worn ? 0.35 : 0.15); }   // soft tint only: the turf shader adds the patchy bare ground
  wear(52.5, 34, 6 * wk, 4 * wk, worn ? 0.35 : 0.1);
  if (worn) for (let i = 0; i < 26; i++) wear(8 + r() * 89, 6 + r() * 56, 2 + r() * 4, 1.5 + r() * 3, 0.12 + r() * 0.15);
  g.fillStyle = 'rgba(120,96,58,.12)'; g.fillRect(X(52.5), Y(-1.8), 52.5 * sx, 0.9 * sy); g.fillRect(X(0), Y(68.9), 52.5 * sx, 0.9 * sy);
  return c;
}

/** Net tile: one hexagonal mesh cell of rope (light core, darker edge so the strands read round), knots at the joints.
 * Drawn with alpha to coverage, so far away the mesh fades into a soft veil instead of sparkling. */
function netCanvas() {
  // two rows of pointy-top hexagons per 128 x 96 tile: zig-zags joined by short verticals (the period wraps cleanly)
  const W = 128, H = 96, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.clearRect(0, 0, W, H);
  const segs = [[0, 0, 32, 16], [32, 16, 64, 0], [64, 0, 96, 16], [96, 16, 128, 0], [32, 16, 32, 48], [96, 16, 96, 48],
    [32, 48, 0, 64], [32, 48, 64, 64], [96, 48, 64, 64], [96, 48, 128, 64], [0, 64, 0, 96], [64, 64, 64, 96], [128, 64, 128, 96]];
  const stroke = (w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); for (const [x0, y0, x1, y1] of segs) { g.moveTo(x0, y0); g.lineTo(x1, y1); } g.stroke(); };
  stroke(5.5, 'rgba(140,148,146,0.8)'); stroke(2.8, 'rgba(255,255,255,1)');
  g.fillStyle = '#eef1ef'; for (const [x, y] of [[0, 0], [64, 0], [128, 0], [32, 16], [96, 16], [32, 48], [96, 48], [0, 64], [64, 64], [128, 64], [0, 96], [64, 96], [128, 96]]) { g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); }
  return c;
}

/**
 * The goal-net texture: netCanvas()'s alpha with its rope colour bled into the clear texels. A canvas stores clear
 * pixels as black, so the mip chain averaged the thin strands towards black and on the broadcast camera the net read
 * as a dark grille over a black box; with the colour bled the far mips are a pale veil, as a white net looks on TV.
 */
function netTexture(THREE) {
  const c = netCanvas(), W = c.width, H = c.height; const src = c.getContext('2d').getImageData(0, 0, W, H).data;
  const d = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const a = src[i * 4 + 3]; const k = a / 255;
    for (let j = 0; j < 3; j++) d[i * 4 + j] = Math.round(src[i * 4 + j] * k + 226 * (1 - k));   // clear texels carry the rope's average tone
    d[i * 4 + 3] = a; }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); t.flipY = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Board strip canvas (one long LED ribbon). panels: render/pitch.js boardPanels(). */
/** Rows of the LED board texture: the panels as given, two rotations, the home and the away goal flash. */
export const BOARD_ROWS = 5, BOARD_ROT = 3;
/**
 * The perimeter LED boards' texture: BOARD_ROWS rows of 15 panels (36 px each, 0.9 m board). Row 0 is o.panels (the
 * 2D boards' set), row 1 a game campaign (çini, white and dark panels: MENAJER 26, FAIR PLAY, SAYGI, the city), row 2
 * the home club's colours end to end, rows 3/4 the goal flash of the home / away side (GOL and the club's name on its
 * colours). No real sponsors. Each panel is lit edge to edge as an LED board is on television, with a faint pixel grid.
 */
function boardCanvas(panels, font, o = {}) {
  const pp = 34, RH = 36, c = document.createElement('canvas'); c.width = 15 * 8 * pp; c.height = RH * BOARD_ROWS; const g = c.getContext('2d');
  const up = (t) => (t ? String(t).toLocaleUpperCase('tr') : '');
  const kits = o.kits || [], k0 = kits[0] || {}, k1 = kits[1] || {};
  const lum = (hx) => { const m = /^#?([0-9a-f]{6})$/i.exec(hx || ''); if (!m) return 0.5; const v = parseInt(m[1], 16); return (0.2126 * (v >> 16 & 255) + 0.7152 * (v >> 8 & 255) + 0.0722 * (v & 255)) / 255; };
  const inkOn = (face, pref) => (pref && Math.abs(lum(pref) - lum(face)) > 0.3 ? pref : lum(face) > 0.55 ? '#14191c' : '#F4F7F6');
  const city = up(o.city), club = up(o.name);
  // an LED board is lit, not painted: a white face at full value blooms into a glare on the night picture, so the
  // brightest faces are held to ~70 % (the lettering keeps its contrast)
  const dim = (hx) => { const L = lum(hx); if (L <= 0.68) return hx; const v = parseInt(hx.slice(1), 16), k = 0.68 / L; const ch = (n) => Math.round((v >> n & 255) * k).toString(16).padStart(2, '0'); return '#' + ch(16) + ch(8) + ch(0); };
  const panel = (row, i, face, ink, text, face2) => {
    face = dim(face); if (face2) face2 = dim(face2);
    const px = i * 8 * pp, y0 = row * RH; const gr = g.createLinearGradient(0, y0, 0, y0 + RH); gr.addColorStop(0, face); gr.addColorStop(1, face2 || face); g.fillStyle = gr; g.fillRect(px, y0, 8 * pp, RH);
    if (text) { g.fillStyle = ink; g.font = `800 25px ${font}`; g.fillText(text, px + 4 * pp, y0 + RH / 2 + 1, 7.2 * pp); }
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(px, y0, 2, RH);
  };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // row 0: the given panels, brighter (the empty ones carry the club or the game's mark instead of a dark gap)
  for (const P of panels) {
    const face = P.face || (P.i % 4 === 1 ? '#0E6F7C' : P.i % 4 === 2 ? '#A9B4B2' : '#1C4B58');
    const text = P.text || (P.i % 8 === 2 ? club || 'MENAJER 26' : 'MENAJER 26');
    const ink = P.face ? inkOn(face, P.ink) : P.i % 4 === 2 ? '#14191c' : P.i % 4 === 1 ? '#F2C14E' : '#EAF2EE';
    panel(0, P.i, face, ink, text, P.face ? null : face === '#A9B4B2' ? '#97A3A1' : '#11303A');
  }
  const C1 = ['MENAJER 26', 'FAIR PLAY', city || 'MENAJER 26', 'SAYGI', 'MENAJER 26'];
  for (let i = 0; i < 15; i++) {
    const f = i % 3 === 0 ? '#1A8381' : i % 3 === 1 ? '#AEB8B6' : '#11181C';
    panel(1, i, f, i % 3 === 1 ? '#0F3B45' : i % 3 === 0 ? '#FFFFFF' : '#F2C14E', C1[i % 5]);
    const hf = k0.main || '#C8102E', hs = k0.sec && k0.sec !== k0.main ? k0.sec : null;
    panel(2, i, i % 2 ? (hs && lum(hs) > 0.12 ? hs : '#F2F4F3') : hf, i % 2 ? inkOn(hs && lum(hs) > 0.12 ? hs : '#F2F4F3', hf) : inkOn(hf, hs), i % 2 ? city || 'MENAJER 26' : club || 'MENAJER 26');
    for (const [row, k, nm] of [[3, k0, club], [4, k1, up(o.awayName)]]) { const f2 = k.main || (row === 3 ? '#C8102E' : '#1C3F94'), s2 = k.sec && k.sec !== k.main ? k.sec : null;
      panel(row, i, i % 2 ? (s2 || '#F2F4F3') : f2, i % 2 ? inkOn(s2 || '#F2F4F3', f2) : inkOn(f2, s2), i % 2 ? nm || 'GOL' : 'GOOOL'); }
  }
  g.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < c.height; y += 3) g.fillRect(0, y, c.width, 1);   // LED rows
  return c;
}

function glowCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.15, 'rgba(255,245,220,.55)'); gr.addColorStop(0.45, 'rgba(255,235,200,.12)'); gr.addColorStop(1, 'rgba(255,235,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return c;
}

/** A generic big screen: club name, a welcome line and the game's brand (no real sponsors). */
function screenCanvas(name, city, col, font) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 216; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 216); gr.addColorStop(0, '#0d1b2a'); gr.addColorStop(1, '#050a10'); g.fillStyle = gr; g.fillRect(0, 0, 512, 216);
  g.fillStyle = col; g.fillRect(0, 0, 512, 10); g.fillRect(0, 206, 512, 10);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f4f7f6'; g.font = `800 58px ${font}`; g.fillText(String(name || 'MENAJER 26').toLocaleUpperCase('tr'), 256, 86, 470);
  g.font = `700 30px ${font}`; g.fillStyle = '#9fd8c9'; g.fillText(city ? `${String(city).toLocaleUpperCase('tr')} · HOŞ GELDİNİZ` : 'HOŞ GELDİNİZ', 256, 150, 470);
  g.font = `700 18px ${font}`; g.fillStyle = 'rgba(255,255,255,.45)'; g.fillText('MENAJER 26', 256, 186);
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,.22)'; for (let x = 0; x < 512; x += 3) g.fillRect(x, 0, 1, 216); for (let y = 0; y < 216; y += 3) g.fillRect(0, y, 512, 1);
  return c;
}

/**
 * @param {any} THREE
 * @param {{night:boolean, lite:boolean, kits:any[], crowd?:any, panels:any[], font:string, seed?:number, seats?:number, colors?:string[], roof?:string, pitch?:string, name?:string, city?:string}} o
 */
/**
 * A tiling close-up of turf (a 0.6 m square): thousands of short blades, light tips and dark gaps. Its luminance is
 * both an albedo detail and a height for the shader's bump, sampled in world space with mipmaps (no shimmer far away).
 */
function grassDetail() {
  const S = 512; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, S, S); const r = rng(21);
  for (let i = 0; i < 26000; i++) {
    const x = r() * S, y = r() * S, l = 6 + r() * 16, a = -Math.PI / 2 + (r() - 0.5) * 0.9, v = r();
    g.strokeStyle = v < 0.45 ? `rgba(20,20,20,${0.18 + r() * 0.25})` : `rgba(235,235,235,${0.15 + r() * 0.3})`; g.lineWidth = 0.8 + r() * 1.4;
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { if (ox && Math.abs(x + ox - S / 2) > S / 2 + 20) continue; if (oy && Math.abs(y + oy - S / 2) > S / 2 + 20) continue;
      g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l * 0.35, y + oy + Math.sin(a) * l); g.stroke(); }
  }
  return c;
}
/**
 * Turf shading on top of the painted pitch: world-space blade detail (albedo + bump, faded by distance through the
 * mip chain), soft clumps at two scales, and a view-dependent sheen on the mowing stripes (blades laid one way in a
 * light stripe, the other way in a dark one: the contrast flips with the camera side, as on a real pitch).
 * wet (0..1, a rainy match): darker, glossier turf (smoother blades catch the floodlights and the sky).
 */
function grassShading(THREE, m, det, lite, night, wet = 0) {
  det.wrapS = det.wrapT = THREE.RepeatWrapping; det.anisotropy = lite ? 2 : 8; det.colorSpace = THREE.NoColorSpace;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDet = { value: det }; Object.assign(sh.uniforms, sunShade(THREE));
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uDet; varying vec3 vGW;${SUNSHADE_GLSL}
      float gh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 gp = vGW.xz;
      float dH = texture2D(uDet, gp * 1.66).r; float dH2 = texture2D(uDet, gp * 0.41 + 0.37).r;
      float clump = gn(gp * 0.9) * 0.6 + gn(gp * 3.1) * 0.4;
      diffuseColor.rgb *= (0.93 + 0.14 * dH) * (0.93 + 0.14 * dH2) * (0.92 + 0.16 * clump);
      { float gl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = mix(vec3(gl), diffuseColor.rgb, ${night ? '0.9' : '0.8'}) * ${night ? 'vec3(1.0)' : 'vec3(1.03, 1.0, 0.9)'}; }   // real turf: less candy green, a little straw in daylight
      // micro variation: soft 3-10 m patches, a little yellower or bluer (feeding, drainage, shade history)
      float hv = gn(gp * 0.11 + 3.7) * 0.6 + gn(gp * 0.37 + 1.3) * 0.4;
      diffuseColor.rgb *= mix(vec3(0.94, 1.0, 1.03), vec3(1.06, 1.01, 0.86), smoothstep(0.25, 0.75, hv));
      // wear: goalmouths (keeper's strip on the line, the six-yard box), penalty spots, centre spot and circle;
      // patchy, not a smooth blob: noise lifts some spots to dry straw and a few to bare soil
      float gm = 0.0;
      for (int k = 0; k < 2; k++) { float dx = k == 0 ? gp.x : 105.0 - gp.x, dz = gp.y - 34.0; float inP = smoothstep(-0.4, 0.15, dx);   // pitch side of the goal line only
        float a = dx - 0.7, b = dz / 3.3, c = (dx - 2.6) / 2.4, e = dz / 3.6, f = dx - 11.0;   // squares, not pow(): pow of a negative is undefined in GLSL
        gm = max(gm, inP * exp(-a * a - b * b * b * b));
        gm = max(gm, inP * 0.68 * exp(-c * c - e * e));
        gm = max(gm, 0.7 * exp(-(f * f + dz * dz) / 0.9)); }
      { vec2 dc = gp - vec2(52.5, 34.0); float r2 = dot(dc, dc); gm = max(gm, max(0.6 * exp(-r2 / 1.4), 0.3 * exp(-r2 / 45.0))); }
      float pn = gn(gp * 1.7) * 0.5 + gn(gp * 5.3) * 0.3 + dH * 0.35;
      float dry = smoothstep(0.12, 0.5, gm * (0.45 + pn)), bare = smoothstep(0.42, 0.78, gm * (0.3 + pn));
      { float wl = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(wl * 1.25, wl * 1.12, wl * 0.55), dry * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.19, 0.12) * (0.8 + 0.4 * dH), bare * 0.85); }
      // mowing stripes: blades in a light stripe lean away from the main stand, in a dark one towards it; the contrast
      // follows the view azimuth along the mowing direction (z) and grows at grazing angles (far side of the pitch)
      float lt = clamp(sin(gp.x * ${(Math.PI / (105 / 18)).toFixed(5)}) * 7.0 + (gn(gp * vec2(0.5, 0.12)) - 0.5) * 2.0, -1.0, 1.0);
      vec3 Vw = normalize(cameraPosition - vGW);
      float along = Vw.z / max(0.2, length(Vw.xz)), graze = 1.0 - Vw.y;
      diffuseColor.rgb *= 1.0 + ${night ? '0.11' : '0.14'} * lt * along * (0.3 + 0.7 * graze * graze) * (1.0 - bare);${wet ? `
      diffuseColor.rgb *= ${(1 - 0.2 * wet).toFixed(3)} * mix(vec3(1.0), vec3(0.96, 0.99, 1.04), ${wet.toFixed(2)});   // wet grass: darker, a little cooler` : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float hx = dFdx(dH), hy = dFdy(dH); vec3 dpx = dFdx(vViewPosition), dpy = dFdy(vViewPosition);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        // the blade bump only holds while a blade texel spans a pixel or more: once several texels fall in one pixel
        // (every match camera: ~13 at the close view, 40+ on the broadcast), the screen-space slope turns into
        // pixel salt-and-pepper, so it fades out by the texel footprint
        float tpp = max(length(dFdx(gp)), length(dFdy(gp))) * ${(1.66 * 512).toFixed(1)}; float bkF = 1.0 - smoothstep(1.0, 4.0, tpp);
        vec3 grad = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal - grad * ${lite ? '0.2' : '0.35'} * bkF * (1.0 - 0.6 * bare)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(0.8 + 0.18 * (1.0 - dH), 0.6, 1.0), 1.0, bare)' + (wet ? ` * ${(1 - 0.42 * wet).toFixed(3)}` : '') + ';')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n      { float sSh = sunShadeAt(vGW); reflectedLight.directDiffuse *= mix(0.1, 1.0, sSh); reflectedLight.directSpecular *= sSh; }');
  };
  m.customProgramCacheKey = () => 'turf-hq-5' + (night ? 'n' : 'd') + (wet ? 'w' + wet.toFixed(2) : '');
}

/**
 * Impostor fan (one quad per fan, 2 triangles instead of a 32-triangle torso and head): the vertex shader turns the
 * quad to face the camera about the vertical, keeps the crowd motion (bob, jump, stand, the wave) and passes the
 * quad coordinates; the fragment shader cuts the silhouette (rounded shoulders, neck, head with hair, raised arms
 * when the stand is up) with an anti-aliased edge (alpha to coverage under MSAA, a one-pixel fringe otherwise) and
 * colours it: shirt from the instance colour, skin and hair from a hash of the seat position.
 * @param {any} sh three.js shader @param {any} U shared crowd uniforms
 */
function impostorShader(sh, U) {
  Object.assign(sh.uniforms, U);
  sh.vertexShader = 'uniform float uTime; uniform float uHype; uniform float uWave; uniform vec2 uSideHype; uniform vec4 uEye; attribute float aAway;\nvarying vec2 vQ; varying vec3 vSkin; varying vec3 vHair; varying float vArm;\n' + sh.vertexShader
    .replace('#include <beginnormal_vertex>', `
      vec3 ip = vec3(instanceMatrix[3]); vec3 ipw = (modelMatrix * vec4(ip, 1.0)).xyz; vec3 toC = cameraPosition - ipw;
      mat3 IM = mat3(modelMatrix) * mat3(instanceMatrix); vec3 iax = IM[0], iaz = IM[2];
      vec2 cd = vec2(dot(toC, iax) / dot(iax, iax), dot(toC, iaz) / dot(iaz, iaz)); cd = normalize(cd + vec2(0.0, 1e-4));
      vec3 bR = vec3(cd.y, 0.0, -cd.x), bD = vec3(cd.x, 0.0, cd.y);
      vec3 objectNormal = normalize(bD + bR * (position.x / 0.27) * 0.6 + vec3(0.0, 0.3, 0.0));`)
    .replace('#include <begin_vertex>', `
      // seated height: the quad's shape runs from the hips (y .13) to the raised hands; a fan sits on a seat ~.4 m up, so
      // the figure is lifted and drawn a little larger (head top ~1.2 m over the tread, as in a real full stand, where
      // each row's heads cover the step behind the row in front instead of leaving a bare concrete band)
      vec3 transformed = bR * position.x * 1.1 + vec3(0.0, position.y * 1.15 + 0.25, 0.04) + bD * 0.12;
      vQ = position.xy;
      float ph = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
      float bq = step(1.5, aAway), sd = aAway - 2.0 * bq;   // aAway 2/3: the dugouts (home/away), who react far less than the stands
      float hy = (uHype + (sd > 0.5 ? uSideHype.y : uSideHype.x)) * (1.0 - 0.7 * bq) * (1.0 - step(3.5, aAway));   // aAway 4: pitch-side staff, unmoved
      float jump = hy * max(0.0, sin(uTime * (6.0 + ph * 5.0) + ph * 6.283)) * 0.32;
      float ang = atan(ipw.z - 34.0, ipw.x - 52.5); float wv = uWave < 0.0 ? 0.0 : exp(-pow(mod(ang - uWave + 3.14159, 6.28318) - 3.14159, 2.0) * 30.0);
      wv *= 1.0 - bq;
      // open play is never still on television: now and then a fan claps, points or half-rises for a moment (about one in
      // eight at any time, each on his own clock), and for a spell every half minute or so the away block and the home end
      // (behind the left goal) sing and bounce together, arms up here and there
      float ph2 = fract(ph * 7.31 + 0.13); float gq = fract(uTime / (7.0 + ph2 * 9.0) + ph * 3.7);
      float act = smoothstep(0.0, 0.025, gq) * (1.0 - smoothstep(0.1, 0.13, gq)) * (1.0 - bq);
      float kop = (1.0 - bq) * max(step(0.5, aAway), step(57.0, 52.5 - ipw.x));
      float cs = fract(uTime / 34.0 + 0.5 * step(0.5, aAway)); float cw = kop * smoothstep(0.5, 0.56, cs) * (1.0 - smoothstep(0.9, 0.96, cs));
      float chant = cw * max(0.0, sin(uTime * 12.566 + ph * 0.9)) * (0.07 + 0.06 * ph2);
      float stand = clamp(hy * 1.6 + wv + act * 0.45 * step(0.55, ph2) + cw * 0.5, 0.0, 1.0);
      transformed.y *= 1.0 + 0.45 * stand; transformed.y += jump + chant + wv * 0.45 + 0.025 * sin(uTime * 1.3 + ph * 40.0);
      transformed += bR * (0.05 * act * sin(uTime * 7.0 + ph * 20.0));
      vArm = clamp(stand * 1.4 - 0.25, 0.0, 1.0) * step(0.6, ph) + wv + act * step(ph2, 0.55) + cw * step(0.55, ph);
      { float hh = fract(sin(dot(ip.xz, vec2(7.13, 3.71))) * 9631.7);
        vSkin = mix(vec3(0.95, 0.76, 0.62), vec3(0.34, 0.21, 0.13), hh * hh) * 0.72;
        float hv = fract(hh * 13.7); vHair = (hv < 0.62 ? vec3(0.05, 0.04, 0.035) : hv < 0.82 ? vec3(0.24, 0.15, 0.08) : hv < 0.92 ? vec3(0.62, 0.48, 0.27) : vec3(0.55, 0.55, 0.53)) * 0.8; }
      if (distance(ip, uEye.xyz) < uEye.w) transformed *= 0.0;`);
  sh.fragmentShader = 'varying vec2 vQ; varying vec3 vSkin; varying vec3 vHair; varying float vArm;\n' + sh.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 fq = vQ;
      float dH = (length((fq - vec2(0.0, 0.71)) / vec2(0.118, 0.135)) - 1.0) * 0.118;
      float hw = mix(0.15, 0.205, smoothstep(0.15, 0.5, fq.y));
      vec2 dq = abs(fq - vec2(0.0, 0.37)) - vec2(hw, 0.215) + 0.065; float dT = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - 0.065;
      float dN = max(abs(fq.x) - 0.052, abs(fq.y - 0.6) - 0.06);
      float dA = vArm > 0.3 ? max(abs(abs(fq.x) - 0.215) - 0.042, abs(fq.y - 0.8) - 0.24) : 1.0;
      float dF = min(min(dH, dT), min(dN, dA));
      float fwq = fwidth(dF) + 1e-5; float cov = clamp(0.5 - dF / fwq, 0.0, 1.0);
      if (cov < 0.02) discard;
      if (dH <= min(dT, dA) || dN <= min(dT, dA)) diffuseColor.rgb = (dH < dN && fq.y > 0.735 + 0.25 * fq.x * fq.x) ? vHair : vSkin;
      else if (dA < dT && fq.y > 0.985) diffuseColor.rgb = vSkin;
      diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.14, 0.42, fq.y)) * (1.0 - 0.18 * smoothstep(0.08, 0.2, abs(fq.x)) * step(fq.y, 0.6));
      diffuseColor.a = cov;`);
}

/**
 * Chance that each seat is taken. Pure. A seat's pull: near halfway (long sides) or the goal's line (ends), lower rows,
 * not a corner, a little less in the main stand behind the broadcast camera, standing terraces packed; a smooth value
 * noise (~6 m patches) breaks it into groups. One scale k is solved so the expected total is fill x seats (the away
 * block, column 5, is min(1, .25 + awayFill) and counts toward it). Seats: [x, y, z, rot, tier, away, depthFrac, roofed,
 * corner, standing, block]. @param {any[]} seats @param {number} fill 0..1 @param {number} awayFill @param {number} [seed]
 * @returns {Float32Array} p per seat
 * @example seatOccupancy(seats, 0.85, 0.6).reduce((a, b) => a + b, 0) / seats.length // ~0.85
 */
export function seatOccupancy(seats, fill, awayFill, seed = 11) {
  const N = seats.length, p = new Float32Array(N), w = new Float32Array(N); if (!N) return p;
  const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const h3 = (i, j, k) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(seed, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k; const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), t = fz * fz * (3 - 2 * fz);
    const L = (a, b, q) => a + (b - a) * q; return L(L(L(h3(i, j, k), h3(i + 1, j, k), u), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), t); };
  const pa = Math.min(1, 0.25 + awayFill); let away = 0;
  for (let i = 0; i < N; i++) { const s = seats[i]; if (s[5]) { p[i] = pa; away += pa; continue; }
    const ends = s[0] < -4 || s[0] > 109;
    const lat = ends ? 0.86 * (1 - 0.4 * ss(5, 38, Math.abs(s[2] - 34))) : 1 - 0.55 * ss(9, 64, Math.abs(s[0] - 52.5));
    const row = 1.06 - 0.56 * Math.pow(Math.min(1, s[6]), 1.15);
    const n = vn(s[0] / 6.5, s[1] / 2.4, s[2] / 6.5) * 0.65 + vn(s[0] / 2.2 + 31, s[1] / 1.2, s[2] / 2.2) * 0.35;
    w[i] = lat * row * (s[8] ? 0.72 : 1) * (s[2] > 71.5 ? 0.78 : 1) * (s[9] ? 1.35 : 1) * (0.55 + 0.9 * n); }
  const T = Math.max(0, Math.min(1, fill) * N - away);
  const sum = (k) => { let t = 0; for (let i = 0; i < N; i++) if (!seats[i][5]) t += Math.min(1, k * w[i]); return t; };
  let lo = 0, hi = 1; while (sum(hi) < T && hi < 1e4) hi *= 2;
  for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (sum(m) < T) lo = m; else hi = m; }
  for (let i = 0; i < N; i++) if (!seats[i][5]) p[i] = Math.min(1, hi * w[i]);
  return p;
}

export function buildStadium(THREE, o) {
  const night = o.night !== false, lite = !!o.lite;
  const sty = o.style || stadiumStyleFor(o.country || 'TR', { id: o.clubId, name: o.name, stadium: o.kind ? { kind: o.kind } : null });
  const G = sty.geo || GEO; const BX0 = G.x0, BX1 = G.x1, BZ0 = G.z0, BZ1 = G.z1, R0 = G.r0;
  const group = new THREE.Group(); const disp = [];
  const keep = (x) => { disp.push(x); return x; };
  const V = (x, y, z) => new THREE.Vector3(x, z, y);   // match → three
  const std = (p) => keep(new THREE.MeshStandardMaterial(p));

  // ---------- ground ----------
  const turf = keep(new THREE.CanvasTexture(turfCanvas(night, lite, o.pitch, sty.grass))); turf.colorSpace = THREE.SRGBColorSpace; turf.anisotropy = lite ? 4 : 8;
  const groundM = std({ map: turf, roughness: 0.88 }); if (o.grassHQ !== false) grassShading(THREE, groundM, keep(new THREE.CanvasTexture(grassDetail())), lite, night, Math.min(1, Math.max(0, +o.wet || 0)));
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(GX1 - GX0, GY1 - GY0)), groundM);
  ground.rotation.x = -Math.PI / 2; ground.position.set((GX0 + GX1) / 2, 0, (GY0 + GY1) / 2); ground.receiveShadow = true; group.add(ground);
  // surround between the pitch and the stands (a darker grass apron), and the ground outside the bowl
  const track = sty.arch === 'track';   // a running track: a red ring between the pitch and the stands
  const apron = new THREE.Mesh(keep(new THREE.PlaneGeometry(BX1 - BX0 + 4, BZ1 - BZ0 + 4)), std({ color: track ? (night ? 0x7a3528 : 0xa24a36) : night ? 0x24502e : 0x3d6b3c, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2; apron.position.set(52.5, -0.02, 34); group.add(apron);
  const plaza = new THREE.Mesh(keep(new THREE.PlaneGeometry(900, 800)), std({ color: sty.weather === 'snow' ? (night ? 0x5a636c : 0xdde3e8) : night ? 0x15191c : 0x6d7271, roughness: 1 }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.set(52.5, -0.05, 34); group.add(plaza);

  // ---------- lines ----------
  // Analytic anti-aliasing: each strip carries its across-line direction and side; the vertex shader widens it by
  // about two pixels at its distance and the fragment shader cuts the true 12 cm edge with a one-pixel ramp (fwidth).
  // Far lines thinner than a pixel keep a one-pixel core and fade in intensity instead of breaking up into dashes.
  { const pos = [], aL = []; const w = 0.06;
    const tri = (p, q, r, lp, lq, lr) => { const up = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0;   // (x, y) → three (x, z): CCW from above
      for (const [v, l] of up ? [[p, lp], [q, lq], [r, lr]] : [[p, lp], [r, lr], [q, lq]]) { pos.push(v[0], 0.006, v[1]); aL.push(...l); } };
    for (const L of pitchLines()) for (let i = 0; i < L.length - 1; i++) {
      const [x0, y0] = L[i], [x1, y1] = L[i + 1]; const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1; const ux = -dy / l, uy = dx / l, nx = ux * w, ny = uy * w; const ex = dx / l * w * 0.5, ey = dy / l * w * 0.5;
      const a = [x0 - ex + nx, y0 - ey + ny], b = [x0 - ex - nx, y0 - ey - ny], c = [x1 + ex - nx, y1 + ey - ny], d = [x1 + ex + nx, y1 + ey + ny];
      const La = [ux, uy, 1, w], Lb = [-ux, -uy, -1, w];
      tri(a, b, c, La, Lb, Lb); tri(a, c, d, La, Lb, La);
    }
    const SR = 0.12;   // centre and penalty marks: about a ball wide (a 40 cm disc read as a white puddle beside the ball in close-ups)
    for (const [x, y] of [[52.5, 34], [11, 34], [94, 34]]) for (let i = 0; i < 16; i++) { const a0 = i / 16 * TAU, a1 = (i + 1) / 16 * TAU;
      tri([x, y], [x + Math.cos(a1) * SR, y + Math.sin(a1) * SR], [x + Math.cos(a0) * SR, y + Math.sin(a0) * SR], [0, 0, 0, SR], [Math.cos(a1), Math.sin(a1), 1, SR], [Math.cos(a0), Math.sin(a0), 1, SR]); }
    const gl = keep(new THREE.BufferGeometry()); gl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gl.setAttribute('aL', new THREE.Float32BufferAttribute(aL, 4));
    const nrm = []; for (let i = 0; i < pos.length; i += 3) nrm.push(0, 1, 0); gl.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    const uvs = []; for (let i = 0; i < pos.length; i += 3) uvs.push(pos[i] * 0.7, pos[i + 2] * 0.7); gl.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); gl.computeBoundingSphere();
    const chalk = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); const r = rng(3);
      for (let i = 0; i < 900; i++) { const v = 150 + Math.floor(r() * 90); g.fillStyle = `rgb(${v},${v + 8},${v})`; g.fillRect(r() * 128, r() * 128, 1 + r() * 3, 1 + r() * 2); } const t = keep(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
    const lmM = std({ color: 0xF2F5F1, map: chalk, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.FrontSide });
    lmM.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aL; varying float vLD; varying float vLW;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz; vec3 tc = cameraPosition - wp0; float dist = length(tc);
            float px = dist * 0.0016 / max(0.2, tc.y / dist);   // ~ a pixel's footprint across the line on the ground
            float ex = 2.0 * px; transformed.xz += aL.xy * ex; vLD = aL.z * (aL.w + ex); vLW = aL.w; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLD; varying float vLW;')
        .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
          { float fw = max(fwidth(vLD), 1e-4); float wE = max(vLW, fw * 0.75);
            diffuseColor.a *= clamp((wE - abs(vLD)) / fw + 0.5, 0.0, 1.0) * (vLW / wE); if (diffuseColor.a < 0.004) discard; }`);
    };
    lmM.customProgramCacheKey = () => 'lines-aa-1';
    const lm = new THREE.Mesh(gl, lmM); lm.renderOrder = 1;
    lm.receiveShadow = true; group.add(lm); }

  // ---------- goals ----------
  const postM = std({ color: 0xF4F6F4, roughness: 0.35, metalness: 0.1 });
  const netTex = keep(netTexture(THREE)); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.anisotropy = 4;
  const netM = std({ map: netTex, color: 0xE8ECEA, alphaTest: 0.08, alphaToCoverage: true, transparent: false, side: THREE.DoubleSide, roughness: 0.95 });   // alpha to coverage: soft, no sparkle (needs MSAA, which the post chain and the default context have)
  const nets = [];
  for (const s of [0, 1]) {
    const gx = s ? 105 : 0, d = s ? 1 : -1; const g = new THREE.Group(); group.add(g);
    const cyl = (len, r) => keep(new THREE.CylinderGeometry(r, r, len, 12));
    for (const y of [34 - 3.66, 34 + 3.66]) { const p = new THREE.Mesh(cyl(2.44 + 0.06, 0.06), postM); p.position.copy(V(gx + d * 0.06, y, 1.25)); p.castShadow = true; g.add(p); }
    const bar = new THREE.Mesh(cyl(7.32 + 0.12, 0.06), postM); bar.rotation.x = Math.PI / 2; bar.position.copy(V(gx + d * 0.06, 34, 2.44)); bar.castShadow = true; g.add(bar);
    // back frame (thin, grey)
    const fm = std({ color: 0x9AA4A2, roughness: 0.6 }); const D = 2.2, DT = 1.2, HB = 2.0;   // (update(): the roof's back edge at DT, HB)
    for (const y of [34 - 3.66, 34 + 3.66]) { const sp = new THREE.Mesh(cyl(Math.hypot(DT, 0.44), 0.025), fm); sp.position.copy(V(gx + d * DT / 2, y, (2.44 + HB) / 2)); sp.rotation.z = Math.atan2(d * DT, 0.44); g.add(sp);
      const bk = new THREE.Mesh(cyl(Math.hypot(D - DT, HB), 0.025), fm); bk.position.copy(V(gx + d * (DT + D) / 2, y, HB / 2)); bk.rotation.z = Math.atan2(d * (D - DT), HB); g.add(bk); }
    // net: roof, back (deformable) and sides
    const mk = (w, h, nx, ny, f, rx, ry) => { const geo = keep(new THREE.PlaneGeometry(w, h, nx, ny)); const pa = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pa.count; i++) { const u = uv.getX(i), v = uv.getY(i); const p = f(u, v); pa.setXYZ(i, p.x, p.y, p.z); uv.setXY(i, u * rx, v * ry); } geo.computeVertexNormals(); return geo; };
    const back = mk(1, 1, 30, 10, (u, v) => { const x = gx + d * (DT + (D - DT) * (1 - v)), z = HB * v; return V(x, 34 - 3.66 + 7.32 * u, z); }, 26, 11);
    back.userData.base = Float32Array.from(back.attributes.position.array);
    const roof = mk(1, 1, 30, 4, (u, v) => V(gx + d * DT * (1 - v), 34 - 3.66 + 7.32 * u, 2.44 - 0.44 * (1 - v)), 26, 6);
    const topZ = (x) => (x <= DT ? 2.44 - 0.44 * x / DT : HB * (D - x) / (D - DT));
    const sideG = (y) => mk(1, 1, 8, 8, (u, v) => { const x = u * D; return V(gx + d * x, y, v * topZ(x)); }, 8, 11);
    for (const geo of [back, roof, sideG(34 - 3.66), sideG(34 + 3.66)]) { const m = new THREE.Mesh(geo, netM); m.castShadow = !lite; g.add(m); }
    roof.userData.base = Float32Array.from(roof.attributes.position.array);
    nets.push({ s, gx, d, back, roof, b: 0, bv: 0, push: 0, by: 34, bz: 1, u: 9, t: 0 });
  }

  // ---------- corner flags ----------
  const flags = [];
  { const poleG = keep(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6)); const poleM = std({ color: 0xEDEFEE, roughness: 0.5 });
    const flagM = std({ color: night ? 0xF2B33D : 0xF2B33D, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x332200 });
    for (const [x, y] of [[0, 0], [105, 0], [0, 68], [105, 68]]) { const p = new THREE.Mesh(poleG, poleM); p.position.copy(V(x, y, 0.75)); p.castShadow = true; group.add(p);
      const fg = keep(new THREE.PlaneGeometry(0.42, 0.3, 6, 1)); fg.translate(0.21, 0, 0); const f = new THREE.Mesh(fg, flagM); f.position.copy(V(x, y, 1.35)); f.castShadow = true; group.add(f); flags.push({ f, base: Float32Array.from(fg.attributes.position.array), ph: x * 0.1 + y }); } }

  // ---------- ad boards ----------
  // the boards rotate as on television: the whole ribbon cuts to the next set every ~25 s (texture rows, BOARD_ROWS),
  // and after a goal it flashes the scoring club's GOL set for a spell (update / react below)
  const bTex = keep(new THREE.CanvasTexture(boardCanvas(o.panels, o.font, o))); bTex.colorSpace = THREE.SRGBColorSpace; bTex.anisotropy = 8; bTex.wrapS = THREE.RepeatWrapping;
  bTex.repeat.set(1, 1 / BOARD_ROWS); bTex.offset.set(0, 1 - 1 / BOARD_ROWS);
  const BOARD_E = night ? 1.25 : 0.55;
  const boardM = std({ map: bTex, emissiveMap: bTex, emissive: 0xffffff, emissiveIntensity: BOARD_E, roughness: 0.5 });
  const boards = { row: 0, goal: -1, goalT: 0, flick: 0 };
  const backM = std({ color: 0x14191c, roughness: 0.9 });
  const board = (x0, y0, x1, y1, rep, off) => {
    const len = Math.hypot(x1 - x0, y1 - y0); const geo = keep(new THREE.PlaneGeometry(len, 0.9)); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, off + uv.getX(i) * rep);
    const m = new THREE.Mesh(geo, boardM); m.position.copy(V((x0 + x1) / 2, (y0 + y1) / 2, 0.47)); m.lookAt(V((x0 + x1) / 2 - (y1 - y0), (y0 + y1) / 2 + (x1 - x0), 0.47)); group.add(m);
    const b = new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.95, 0.12)), backM); b.position.copy(m.position); b.quaternion.copy(m.quaternion); b.translateZ(-0.07); b.castShadow = !lite; group.add(b); return m;
  };
  // far side: the boards break at halfway for the players' tunnel (one continuous ribbon of panels either side)
  board(-6, -4.5, 50.9, -4.5, 56.9 / 120, 0); board(54.1, -4.5, 111, -4.5, 56.9 / 120, 60.1 / 120); board(111, 72.5, -6, 72.5, 117 / 120, 0.31);
  board(-5, 74, -5, -6, 80 / 120, 0.6); board(110, -6, 110, 74, 80 / 120, 0.12);

  const benchL = [];   // dugout figures [x, y(up), z, rot, side, colour]
  const lumHex = (hx) => { const cc = new THREE.Color(hx); return 0.2126 * cc.r + 0.7152 * cc.g + 0.0722 * cc.b; };
  // ---------- dugouts (far touchline, facing the broadcast camera, either side of halfway): a low shell with a smoked roof and two rows of seats ----------
  { const shell = std({ color: night ? 0x23292d : 0x5f6766, roughness: 0.7 }); const glass = std({ color: 0x9fb3bb, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });
    const seat = std({ color: 0x1d2a30, roughness: 0.6 });
    // the technical areas: dashed white lines a metre either side of each dugout and a metre short of the touchline
    // (the head coaches stand in them, render3d/pitch3d.js)
    { const ta = geoB(); const W2 = 0.05, h = 0.013, col = [0.86, 0.89, 0.86];
      const dash = (x0, y0, x1, y1) => { const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L; for (let d = 0; d < L - 0.05; d += 0.6) { const e = Math.min(L, d + 0.32);
        const ax = x0 + ux * d, ay = y0 + uy * d, bx = x0 + ux * e, by = y0 + uy * e, nx = -uy * W2, ny = ux * W2;
        ta.quad([ax - nx, h, ay - ny], [ax + nx, h, ay + ny], [bx + nx, h, by + ny], [bx - nx, h, by - ny], col); } };
      for (const cx of [42.5, 62.5]) { dash(cx - 5.5, -1.0, cx + 5.5, -1.0); dash(cx - 5.5, -1.0, cx - 5.5, -2.4); dash(cx + 5.5, -1.0, cx + 5.5, -2.4); }
      const tm = new THREE.Mesh(keep(ta.build(THREE)), std({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); tm.receiveShadow = true; group.add(tm); }
    for (const [cx, k] of [[42.5, 0], [62.5, 1]]) {
      const g = new THREE.Group(); g.position.copy(V(cx, -2.9, 0)); g.rotation.y = Math.PI;
      const back = new THREE.Mesh(keep(new THREE.BoxGeometry(9, 1.5, 0.12)), shell); back.position.set(0, 0.75, 1.1); g.add(back);
      for (const sx of [-4.5, 4.5]) { const side = new THREE.Mesh(keep(new THREE.BoxGeometry(0.1, 1.5, 2.2)), shell); side.position.set(sx, 0.75, 0); g.add(side); }
      const roof = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.15, 1.15, 9, 16, 1, true, -Math.PI / 2, Math.PI)), glass); roof.rotation.z = Math.PI / 2; roof.scale.set(1, 1, 0.95); roof.position.set(0, 1.45, 0); g.add(roof);
      for (let r = 0; r < 2; r++) { const b = new THREE.Mesh(keep(new THREE.BoxGeometry(8.4, 0.12, 0.42)), seat); b.position.set(0, 0.45 + r * 0.25, 0.1 + r * 0.5); g.add(b); }
      const stripe = new THREE.Mesh(keep(new THREE.BoxGeometry(9, 0.08, 0.13)), std({ color: new THREE.Color(o.kits[k].main), roughness: 0.5 })); stripe.position.set(0, 1.42, 1.12); g.add(stripe);
      group.add(g);
      // who sits in it: substitutes in the club's training tops, a few staff in dark coats, gaps between them (drawn
      // with the crowd's figures below, so they also get up for a goal)
      const br = rng(97 + k * 13);
      for (let r = 0; r < 2; r++) for (let j = 0; j < 16; j++) { if (br() < (r ? 0.62 : 0.4)) continue;
        const lx = -3.9 + j * 0.52 + (br() - 0.5) * 0.12; const staff = br() < 0.28;
        benchL.push([cx - lx, 0.08 + r * 0.25, -3.0 - r * 0.5, Math.PI, k, staff ? (br() < 0.5 ? '#1c2026' : '#2b2f36') : br() < 0.75 ? (o.kits[k].sec && lumHex(o.kits[k].sec) < 0.75 ? o.kits[k].sec : o.kits[k].main) : '#1e242c']); }
    } }

  // ---------- pitch-side people (fictional, no branding): what fills the apron on every broadcast ----------
  // photographers sitting low in front of the end boards either side of each goal (dark clothes, a bright bib, a long
  // lens towards the pitch), ball kids on stools along the far touchline and at the ends (one tracksuit colour, kept
  // clear of both kits), stewards on their feet facing the far stand behind the boards (hi-vis). They are drawn with the
  // dugout figures (benchL, kind 2: calm, they do not jump for goals); stewards stand (flag 1).
  const lensL = [];   // [x, z, rot] of each photographer's lens
  { const pr = rng(211); const dist = (a, b) => { const A = new THREE.Color(a), B = new THREE.Color(b); return Math.abs(A.r - B.r) + Math.abs(A.g - B.g) + Math.abs(A.b - B.b); };
    const away = (cands) => cands.map((c) => [c, Math.min(...[0, 1].flatMap((k) => [o.kits[k].main, o.kits[k].sec].filter(Boolean).map((x) => dist(c, x))))]).sort((a, b) => b[1] - a[1])[0][0];
    const kidC = away(['#E8C547', '#3FA7D6', '#E2683C', '#7A5BC7']), bibC = away(['#E07A2E', '#C8D43C']), hiVis = '#D8E04A';
    for (const [ex, rot] of [[-3.7, -Math.PI / 2], [108.7, Math.PI / 2]]) for (const [y0, y1] of [[8.5, 26.5], [41.5, 59.5]]) {
      for (let y = y0 + pr() * 0.6; y < y1; y += 0.75 + pr() * 0.9) { if (pr() < 0.22) continue;
        const x = ex + (pr() - 0.5) * 0.5 + (ex < 0 ? 1 : -1) * (pr() < 0.25 ? 0.7 : 0);
        benchL.push([x, -0.12 + pr() * 0.08, y, rot + (pr() - 0.5) * 0.5, 2, pr() < 0.7 ? bibC : '#23272c', 0]); if (pr() < 0.85) lensL.push([x, y, rot]); } }
    for (const x of [8, 30, 75, 97]) benchL.push([x, 0.02, -3.7, Math.PI, 2, kidC, 0]);
    for (const [x, rot] of [[-3.9, -Math.PI / 2], [108.9, Math.PI / 2]]) for (const y of [1.5, 66.5]) benchL.push([x, 0.02, y, rot, 2, kidC, 0]);
    for (let x = 4; x < 102; x += 8.5 + pr() * 3) { if (Math.abs(x - 52.5) < 4) continue; benchL.push([x, 0.0, -6.6 - pr() * 0.6, 0, 2, hiVis, 1]); } }

  // ---------- players' tunnel (far side, halfway, between the dugouts) ----------
  // the extendable canopy the teams walk out under: a ribbed white half-tube from the tunnel mouth in the stand's front
  // wall out over the track to near the touchline, a band in the club colour along its foot, a dark rubber walkway.
  // On every broadcast it marks halfway on the far side; without it the far touchline was one unbroken board line.
  { const y0 = G.z0 + 0.05, y1 = -1.7, L = y1 - y0, R = 1.35, cx = 52.5, ym = (y0 + y1) / 2;
    const tg = new THREE.Group(); group.add(tg);
    const outer = std({ color: night ? 0xc9d0d6 : 0xe9edef, roughness: 0.55 }), inner = std({ color: night ? 0x22282c : 0x2c3338, roughness: 0.9, side: THREE.BackSide });   // shade inside the tube
    const tube = keep(new THREE.CylinderGeometry(R, R, L, 20, 1, true, -Math.PI / 2, Math.PI));
    for (const m of [outer, inner]) { const t = new THREE.Mesh(tube, m); t.rotation.x = -Math.PI / 2; t.position.copy(V(cx, ym, 1.0)); t.castShadow = m === outer && !lite; tg.add(t); }
    const inner2 = std({ color: night ? 0x1d2226 : 0x262c30, roughness: 0.9 }), wallM = std({ color: night ? 0x2a3035 : 0x4a5256, roughness: 0.8 }), band = std({ color: new THREE.Color(o.kits[0].main), roughness: 0.5 });
    for (const sx of [-1, 1]) { const w = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, 1.0, L)), sx < 0 ? [inner2, wallM, wallM, wallM, wallM, wallM] : [wallM, inner2, wallM, wallM, wallM, wallM]); w.position.copy(V(cx + sx * R, ym, 0.5)); tg.add(w);
      const b = new THREE.Mesh(keep(new THREE.BoxGeometry(0.1, 0.26, L)), band); b.position.copy(V(cx + sx * (R + 0.01), ym, 0.92)); tg.add(b); }
    const ribM = std({ color: night ? 0x6a747b : 0x9aa3a8, roughness: 0.5, metalness: 0.4 });
    for (let i = 0; i <= Math.round(L / 1.2); i++) { const r = new THREE.Mesh(keep(new THREE.TorusGeometry(R + 0.03, 0.045, 5, 18, Math.PI)), ribM); r.position.copy(V(cx, y0 + 0.1 + (L - 0.2) * i / Math.round(L / 1.2), 1.0)); tg.add(r); }
    const mat = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * R - 0.1, L + 0.6)), std({ color: 0x080b0a, roughness: 1 })); mat.rotation.x = -Math.PI / 2; mat.position.copy(V(cx, ym + 0.3, 0.015)); mat.receiveShadow = true; tg.add(mat);
    // the mouth in the stand's front wall: a dim lit corridor
    const mouth = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * R - 0.2, 2.2)), keep(new THREE.MeshBasicMaterial({ color: night ? 0x2a2c2a : 0x1b1e20 }))); mouth.position.copy(V(cx, y0 + 0.03, 1.1)); tg.add(mouth); }

  // ---------- the bowl ----------
  // One continuous seating bowl around a rounded rectangle (rows offset outward, so the corners fill themselves): tiers,
  // radial aisles with stair steps, vomitories, a VIP/press band under the upper tier's overhang, LED ribbon fascias, an
  // outer facade and a cantilever roof whose front edge carries the floodlight strips. Concrete, roof and lit parts are
  // merged meshes; seats and fans are one instanced draw each.
  const cap0 = o.seats || (o.crowd && o.crowd.seats) || 25000;
  const openC = sty.corners === 'open';
  const plan = bowlPlan(cap0, { roof: o.roof || (cap0 < 7000 && sty.roof !== 'full' ? 'none' : sty.roof), lite, geo: G, open: openC, steep: sty.steep, tierBias: sty.tierBias });
  const segs = bowlPath(G); const TIERS = plan.tiers;
  const pal = seatPalette(THREE, o.colors && o.colors.length ? o.colors : [o.kits[0].main, o.kits[0].sec || '#ffffff']);
  const CONC = { cool: [0x666e6c, 0x4b5251, 0x9aa09d, 0x868c89], warm: [0x766a5e, 0x5a5048, 0xb0a290, 0x988a78], sand: [0x80745e, 0x62584a, 0xc2b294, 0xa8987c], grey: [0x5e6262, 0x464a4a, 0x8e9292, 0x7a7e7e] }[sty.conc] || [0x666e6c, 0x4b5251, 0x9aa09d, 0x868c89];
  const concA = new THREE.Color(night ? CONC[0] : CONC[2]), concB = new THREE.Color(night ? CONC[1] : CONC[3]), stairC = new THREE.Color(night ? 0x6c7472 : 0x868c8a);
  // seat-row treads: the floor between the seat rows, under the seats and the fans' feet, sits in their shadow; a bare
  // light concrete top read as a pale line under every row of a full stand (steep upper tiers most). Aisle stairs stay lighter.
  const treadA = concA.clone().multiplyScalar(night ? 0.62 : 0.5), treadB = concB.clone().multiplyScalar(night ? 0.62 : 0.5);
  const metalC = new THREE.Color(night ? 0x2a3135 : 0x6c7476), soffitC = new THREE.Color(night ? 0x59636a : 0x8d9597);
  const RT = { dark: [0x68737a, 0xd6dbdc], light: [0x9aa4aa, 0xeef1f1], wood: [0x6e5a46, 0x9c8266] }[sty.roofTone] || [0x68737a, 0xd6dbdc];
  const roofTop = new THREE.Color(sty.weather === 'snow' ? (night ? 0xc8d2dc : 0xf4f7fa) : night ? RT[0] : RT[1]), roofUnder = new THREE.Color(night ? 0x20272b : 0x5d6567), roofEdge = new THREE.Color(night ? 0x15191c : 0x4a5254), ribTop = new THREE.Color(night ? 0x8b969c : 0xeef1f1), ribUnder = new THREE.Color(night ? 0x3a434a : 0x70787a);
  const stands = geoB(), lit = geoB(), roofB = geoB(), ribbon = geoB(false, true);
  const rows = [];   // flattened rows {t, r, d, depth, H (tread height), Hprev (foot of its riser), rise}
  TIERS.forEach((T, ti) => { for (let r = 0; r < T.rows; r++) rows.push({ t: ti, r, d: T.d0 + r * T.depth, depth: T.depth, H: T.h0 + r * T.rise, Hprev: r ? T.h0 + (r - 1) * T.rise : T.fb, rise: T.rise }); });
  const rowsOn = (si) => (segs[si].k === 'A' && openC ? 0 : segs[si].long || !plan.small ? rows.length : Math.min(rows.length, plan.endRows));
  const P = (s, u, d, h) => { const S = segs[s]; if (S.k === 'L') return [S.p[0] + S.t[0] * u + S.n[0] * d, h, S.p[1] + S.t[1] * u + S.n[1] * d]; const rr = R0 + d; return [S.c[0] + Math.cos(u) * rr, h, S.c[1] + Math.sin(u) * rr]; };
  const NRM = (s, u) => { const S = segs[s]; return S.k === 'L' ? S.n : [Math.cos(u), Math.sin(u)]; };
  const roofOn = (si) => plan.roof !== 'none' && (plan.roof === 'main' ? si === 0 : !plan.small || !!segs[si].long) && rowsOn(si) > 0;
  // standing terraces (no seats, fans on their feet): the ends' lower tier ('end') or every lower-tier stretch ('all')
  const standOn = (S, R) => R.t === 0 && (sty.terrace === 'all' || (sty.terrace === 'end' && (S.side === 'endL' || S.side === 'endR')));
  const seatsL = [];   // [x, y, z, rotY, tier, away, depthFrac, roofed, corner]
  const glowPts = [];
  const awayFill = o.crowd ? o.crowd.awayFill ?? 0.6 : 0.6;
  const awayBlk = Math.max(1, Math.round(1 + 3 * Math.min(1, awayFill)));
  let ribU = 0;
  // vomitory (a tunnel mouth in the middle of a lower-tier block): an open trench that steps down between two concrete
  // parapets with a handrail, a barrier rail at its front, and at its back the tunnel opening under a concrete lintel
  // (dim lit interior, brighter floor). A plain black cut-out read as a hole in the stand on the far-side broadcast picture.
  const vomFloor = (i) => rows[plan.vom[0]].Hprev - 0.15 * i;
  const parC = new THREE.Color(night ? CONC[1] : CONC[3]).multiplyScalar(0.82), capC = concA.clone(), railC = new THREE.Color(night ? 0x5c6468 : 0xaab1b4);
  const vomitory = (si, I, k, R, d0, d1) => {
    const i = k - plan.vom[0], last = k === plan.vom[1] - 1, f = vomFloor(i), W = 0.16, a = I.u0 + W, b = I.u1 - W, top = R.H + 0.9;
    const fl = stairC.clone().multiplyScalar(1 - 0.16 * i);   // the floor darkens into the parapets' shade
    stands.quad(P(si, a, d0, f), P(si, b, d0, f), P(si, b, d1, f), P(si, a, d1, f), fl);
    if (i > 0) stands.quad(P(si, a, d0, vomFloor(i - 1)), P(si, b, d0, vomFloor(i - 1)), P(si, b, d0, f), P(si, a, d0, f), concB);
    for (const [uo, ui] of [[I.u0, a], [I.u1, b]]) {
      stands.quad(P(si, ui, d0, f), P(si, ui, d1, f), P(si, ui, d1, top), P(si, ui, d0, top), parC);          // inner face
      stands.quad(P(si, uo, d0, R.H), P(si, uo, d1, R.H), P(si, uo, d1, top), P(si, uo, d0, top), concB);      // outer face (the seats' side)
      stands.quad(P(si, uo, d0, top), P(si, ui, d0, top), P(si, ui, d1, top), P(si, uo, d1, top), capC);       // capping
      const e0 = i ? R.Hprev + 0.9 : R.Hprev; stands.quad(P(si, uo, d0, e0), P(si, ui, d0, e0), P(si, ui, d0, top), P(si, uo, d0, top), concB);   // front end / step
      stands.quad(P(si, ui - 0.02, d0, top + 0.06), P(si, ui - 0.02, d1, top + 0.06), P(si, ui - 0.02, d1, top + 0.12), P(si, ui - 0.02, d0, top + 0.12), railC);
    }
    if (i === 0) {   // barrier rail across the front (the drop to the row in front); a couple of fans on their feet at it
      stands.quad(P(si, a, d0 + 0.03, f + 0.95), P(si, b, d0 + 0.03, f + 0.95), P(si, b, d0 + 0.03, f + 1.02), P(si, a, d0 + 0.03, f + 1.02), railC);
      const nn = NRM(si, a);
      for (const u of [a + 0.45, b - 0.55]) { const p = P(si, u, d0 + 0.45, f); seatsL.push([p[0], p[1], p[2], Math.atan2(nn[0], nn[1]), 0, false, k / rows.length, roofOn(si) && d0 + 2 >= plan.roofIn, false, true, si * 37 + I.blk * 5 + 3]); }
    }
    if (last) {   // the tunnel mouth: lintel band, the dim interior (ceiling shade above, lit floor and walls below)
      const hT = R.H, hL = hT - 0.32, hm = f + (hL - f) * 0.45;
      stands.quad(P(si, I.u0, d1, hL), P(si, I.u1, d1, hL), P(si, I.u1, d1, hT), P(si, I.u0, d1, hT), capC);
      const lo = night ? [0.062, 0.058, 0.05] : [0.075, 0.08, 0.085], hi = night ? [0.028, 0.03, 0.033] : [0.03, 0.034, 0.038];
      lit.quad(P(si, a, d1 + 0.02, f), P(si, b, d1 + 0.02, f), P(si, b, d1 + 0.02, hm), P(si, a, d1 + 0.02, hm), lo);
      lit.quad(P(si, a, d1 + 0.02, hm), P(si, b, d1 + 0.02, hm), P(si, b, d1 + 0.02, hL), P(si, a, d1 + 0.02, hL), hi);
      stands.quad(P(si, I.u0, d1, R.Hprev), P(si, a, d1, R.Hprev), P(si, a, d1, hL), P(si, I.u0, d1, hL), concB);
      stands.quad(P(si, b, d1, R.Hprev), P(si, I.u1, d1, R.Hprev), P(si, I.u1, d1, hL), P(si, b, d1, hL), concB);
    }
  };
  segs.forEach((S, si) => {
    const NR = rowsOn(si);
    const ivLen = (I, d) => (S.k === 'L' ? I.u1 - I.u0 : (R0 + d) * (I.u1 - I.u0));
    for (const I of S.iv) {
      for (let k = 0; k < NR; k++) {
        const R = rows[k]; const d0 = R.d, d1 = R.d + R.depth;
        const vom = I.vom && R.t === 0 && k >= plan.vom[0] && k < plan.vom[1];
        if (vom) { vomitory(si, I, k, R, d0, d1); continue; }
        // riser (row 0 of an upper tier is its fascia; row 0 of the lower tier the pitch-side wall in the club colour)
        const rc = R.r === 0 ? (R.t === 0 ? pal.wall : metalC) : concB;
        stands.quad(P(si, I.u0, d0, R.Hprev), P(si, I.u1, d0, R.Hprev), P(si, I.u1, d0, R.H), P(si, I.u0, d0, R.H), rc);
        if (R.r === 0 && R.t > 0) { const a = R.Hprev + 0.3, b = Math.min(R.H - 0.3, a + 1.0), L = ivLen(I, d0);
          ribbon.quad(P(si, I.u0, d0 - 0.06, a), P(si, I.u1, d0 - 0.06, a), P(si, I.u1, d0 - 0.06, b), P(si, I.u0, d0 - 0.06, b), null, [ribU, 0, ribU + L / 40, 1]); }
        if (R.r === 0 && R.t === 0 && !I.aisle) {   // a thin LED line along the top of the pitch-side wall
          lit.quad(P(si, I.u0, d0 - 0.04, R.H - 0.22), P(si, I.u1, d0 - 0.04, R.H - 0.22), P(si, I.u1, d0 - 0.04, R.H - 0.1), P(si, I.u0, d0 - 0.04, R.H - 0.1), night ? [pal.glow.r, pal.glow.g, pal.glow.b] : [pal.main.r, pal.main.g, pal.main.b]); }
        if (I.aisle) {   // two steps per row
          const dm = (d0 + d1) / 2, hm = R.H - R.rise / 2;
          if (R.r > 0) { stands.quad(P(si, I.u0, d0, hm), P(si, I.u1, d0, hm), P(si, I.u1, dm, hm), P(si, I.u0, dm, hm), stairC); stands.quad(P(si, I.u0, dm, hm), P(si, I.u1, dm, hm), P(si, I.u1, dm, R.H), P(si, I.u0, dm, R.H), concB); }
          stands.quad(P(si, I.u0, R.r > 0 ? dm : d0, R.H), P(si, I.u1, R.r > 0 ? dm : d0, R.H), P(si, I.u1, d1, R.H), P(si, I.u0, d1, R.H), stairC);
          continue;
        }
        stands.quad(P(si, I.u0, d0, R.H), P(si, I.u1, d0, R.H), P(si, I.u1, d1, R.H), P(si, I.u0, d1, R.H), k % 2 ? treadB : treadA);
        // seats along this stretch of the row, centred, SEATW apart
        const L = ivLen(I, d0 + R.depth * 0.42); const n = Math.floor((L - 0.1) / SEATW); if (n < 1) continue;   // to the block's ends (the aisle is the only gap)
        const roofed = roofOn(si) && d0 + 2 >= plan.roofIn;
        for (let j = 0; j < n; j++) { const f = 0.5 + (j - (n - 1) / 2) * SEATW / L; const u = I.u0 + (I.u1 - I.u0) * f;
          const p = P(si, u, d0 + R.depth * 0.42, R.H); const nn = NRM(si, u);
          seatsL.push([p[0], p[1], p[2], Math.atan2(nn[0], nn[1]), R.t, S.side === 'endR' && I.blk >= 1 && I.blk <= awayBlk && R.t === 0, k / rows.length, roofed, S.k === 'A', standOn(S, R), si * 37 + I.blk * 5 + (I.u0 > 0 ? 1 : 0)]); }
      }
      // back of each tier: a wall, the VIP/press glazing under an overhang, the facade and the roof behind the top tier
      for (let ti = 0; ti < TIERS.length; ti++) {
        let kLast = -1; for (let k = 0; k < NR; k++) if (rows[k].t === ti) kLast = k; if (kLast < 0) continue;
        const last = rows[kLast]; const db = last.d + last.depth; const top = kLast === NR - 1;
        if (!top) { const up = TIERS[ti + 1];
          stands.quad(P(si, I.u0, db, last.H), P(si, I.u1, db, last.H), P(si, I.u1, db, up.fb), P(si, I.u0, db, up.fb), metalC);
          stands.quad(P(si, I.u0, up.d0, up.fb), P(si, I.u1, up.d0, up.fb), P(si, I.u1, db, up.fb), P(si, I.u0, db, up.fb), soffitC);
          // VIP / press band: smoked glass, warm lit bays on the long sides (mullions every ~3 m)
          const gl = night ? [0.1, 0.12, 0.15] : [0.2, 0.25, 0.29], gw = S.long ? (night ? [0.95, 0.74, 0.48] : [0.5, 0.56, 0.6]) : night ? [0.26, 0.3, 0.34] : [0.3, 0.34, 0.36];
          const ga = last.H + 0.45, gb = up.fb - 0.3;
          lit.quad(P(si, I.u0, db - 0.05, ga), P(si, I.u1, db - 0.05, ga), P(si, I.u1, db - 0.05, gb), P(si, I.u0, db - 0.05, gb), gl);
          if (!I.aisle) { const L = ivLen(I, db); const nb = Math.max(1, Math.round(L / 3)); const fw = 0.12 / Math.max(1e-3, L / (I.u1 - I.u0));
            for (let j = 0; j < nb; j++) { const a0 = I.u0 + (I.u1 - I.u0) * j / nb + fw, a1 = I.u0 + (I.u1 - I.u0) * (j + 1) / nb - fw; const kk = 0.7 + 0.3 * ((j * 7 + si * 3) % 5) / 4;
              lit.quad(P(si, a0, db - 0.07, ga + 0.25), P(si, a1, db - 0.07, ga + 0.25), P(si, a1, db - 0.07, ga + 0.25 + (gb - ga - 0.5) * 0.55), P(si, a0, db - 0.07, ga + 0.25 + (gb - ga - 0.5) * 0.55), [gw[0] * kk, gw[1] * kk, gw[2] * kk]); } }
          continue;
        }
        const wallTop = roofOn(si) ? plan.roofH - 0.3 : last.H + 1.4;
        stands.quad(P(si, I.u0, db, last.H), P(si, I.u1, db, last.H), P(si, I.u1, db, wallTop), P(si, I.u0, db, wallTop), metalC);
        // outer facade (only seen from outside: the orbit view) with a band of light at concourse level
        const fd = db + 0.6; const fc = new THREE.Color(night ? 0x2c3439 : 0x8a9294);
        stands.quad(P(si, I.u1, fd, 0), P(si, I.u0, fd, 0), P(si, I.u0, fd, wallTop), P(si, I.u1, fd, wallTop), fc);
        stands.quad(P(si, I.u1, db, wallTop), P(si, I.u0, db, wallTop), P(si, I.u0, fd, wallTop), P(si, I.u1, fd, wallTop), metalC);
        lit.quad(P(si, I.u1, fd + 0.05, 4.4), P(si, I.u0, fd + 0.05, 4.4), P(si, I.u0, fd + 0.05, 5.1), P(si, I.u1, fd + 0.05, 5.1), night ? [pal.glow.r * 0.8, pal.glow.g * 0.8, pal.glow.b * 0.8] : [0.25, 0.28, 0.3]);
        { const L = ivLen(I, fd); const nf = Math.max(1, Math.round(L / 3.2)); const fcol = night ? [0.42, 0.5, 0.58] : [0.62, 0.66, 0.68];   // vertical facade fins, lit from below at night
          for (let j = 0; j <= nf; j++) { const u = I.u0 + (I.u1 - I.u0) * j / nf, w = 0.22 / Math.max(1, ivLen(I, fd) / (I.u1 - I.u0));
            lit.quad(P(si, u - w, fd + 0.12, 5.4), P(si, u + w, fd + 0.12, 5.4), P(si, u + w, fd + 0.12, wallTop - 0.4), P(si, u - w, fd + 0.12, wallTop - 0.4), fcol); } }
        if (!roofOn(si)) continue;
        // roof: top skin, underside, front fascia with the floodlight strip, truss ribs at the block joints
        // roof shape: 'sloped' (rises to the front edge), 'flat', 'arched' (the long sides bow up towards halfway)
        const di = plan.roofIn, dO = fd + 1.4, hi = plan.roofH + (sty.shape === 'flat' ? 0.3 : 1.6), ho = plan.roofH; const hT = (d) => ho + (hi - ho) * (dO - d) / (dO - di);
        const ar = (u) => (sty.shape === 'arched' && S.k === 'L' && S.long ? 7 * Math.sin(Math.PI * Math.max(0, Math.min(1, u / S.len))) : 0);
        const Q = (u, d, h, back) => P(si, u, d, h + ar(u) * (back ? 0.85 : 1));
        if (ar(I.u0) || ar(I.u1)) stands.quad(Q(I.u1, fd, wallTop - ar(I.u1) * 0.85, true), Q(I.u0, fd, wallTop - ar(I.u0) * 0.85, true), Q(I.u0, fd, ho, true), Q(I.u1, fd, ho, true), metalC);
        roofB.quad(Q(I.u0, di, hi + 0.35), Q(I.u1, di, hi + 0.35), Q(I.u1, dO, ho + 0.35, true), Q(I.u0, dO, ho + 0.35, true), roofTop);
        roofB.quad(Q(I.u0, di, hi - 1.0), Q(I.u1, di, hi - 1.0), Q(I.u1, dO, ho - 0.3, true), Q(I.u0, dO, ho - 0.3, true), roofUnder);
        roofB.quad(Q(I.u0, di, hi - 1.75), Q(I.u1, di, hi - 1.75), Q(I.u1, di, hi + 0.35), Q(I.u0, di, hi + 0.35), roofEdge);
        if (sty.strips) lit.quad(Q(I.u0, di - 0.1, hi - 1.7), Q(I.u1, di - 0.1, hi - 1.7), Q(I.u1, di - 0.1, hi - 1.15), Q(I.u0, di - 0.1, hi - 1.15), night ? [1.15, 1.14, 1.08] : [0.62, 0.66, 0.68]);
        if (!I.aisle) { const ru = I.u0;
          roofB.quad(Q(ru, di + 0.6, hT(di + 0.6) + 0.35), Q(ru, dO, ho + 0.35, true), Q(ru, dO, ho + 1.2, true), Q(ru, di + 0.6, hT(di + 0.6) + 2.2), ribTop);
          roofB.quad(Q(ru, di + 0.4, hT(di + 0.4) - 1.0), Q(ru, dO, ho - 0.3, true), Q(ru, dO, ho - 1.0, true), Q(ru, di + 0.4, hT(di + 0.4) - 1.75), ribUnder); }
        if (night && sty.strips) { const L = ivLen(I, di); const nG = Math.max(1, Math.round(L / (lite ? 8 : 4.5))); for (let j = 0; j < nG; j++) { const uu = I.u0 + (I.u1 - I.u0) * (j + 0.5) / nG; const p = Q(uu, di - 0.5, hi - 1.45); glowPts.push(p[0], p[1], p[2]); } }
      }
      ribU += ivLen(I, TIERS.length > 1 ? TIERS[1].d0 : 0) / 40;
    }
    // small grounds: the long stands are deeper than the ends; close them with a stepped side wall
    // (and every stand when the corners are open: four separate stands)
    if ((plan.small && S.long) || (openC && S.k === 'L')) for (const u of [0, S.len]) for (let k = openC ? 0 : Math.min(rows.length, plan.endRows); k < rowsOn(si); k++) { const R = rows[k];
      stands.quad(P(si, u, R.d, 0), P(si, u, R.d + R.depth, 0), P(si, u, R.d + R.depth, R.H + (k === rows.length - 1 ? 1.4 : 0)), P(si, u, R.d, R.H), metalC); }
  });
  const standM = std({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(keep(stands.build(THREE)), standM));
  const litM = keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
  group.add(new THREE.Mesh(keep(lit.build(THREE)), litM));
  if (roofB.n()) group.add(new THREE.Mesh(keep(roofB.build(THREE)), std({ vertexColors: true, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide })));
  if (ribbon.n()) { const rm = keep(new THREE.MeshBasicMaterial({ map: bTex, color: night ? 0xffffff : 0xcccccc, side: THREE.DoubleSide })); group.add(new THREE.Mesh(keep(ribbon.build(THREE)), rm)); }

  // ---------- seats and crowd (instanced) ----------
  const fill = o.crowd ? Math.max(0.03, Math.min(1, o.crowd.fill ?? 0.8)) : 0.8;
  // instance budget: per device (lite) and per graphics tier (o.crowdK, render3d/quality.js)
  // (impostor fans cost 2 triangles, fewer than the 4 of a shirt-coloured seat, so that budget is far higher)
  const CAP = Math.round((o.crowdImp ? (lite ? 24000 : 40000) : lite ? 12000 : 30000) * Math.max(o.crowdImp ? 0.6 : 0.3, Math.min(1, o.crowdK ?? 1)));
  const rr = rng((o.seed || 11) * 7 + 3);
  // occupancy: who sits where (render3d/stadium.js seatOccupancy): fuller round halfway and in the lower rows, thinner
  // in the corners and the top rows, in soft patches (groups and families, never one hard empty block); the expected
  // head count is exactly the attendance (fill x seats), the away block keeps its own share
  const nearS = (s) => s[2] > 71.5;
  const occ = seatOccupancy(seatsL, fill, awayFill, o.seed || 11);
  const fansL = [], emptyL = [];
  for (let i = 0; i < seatsL.length; i++) (rr() < occ[i] ? fansL : emptyL).push(seatsL[i]);
  // over the budget: the near stand's fans go first (they become shirt-coloured seats, which read as people from afar)
  const nVis = fansL.reduce((n, s) => n + (nearS(s) ? 0 : 1), 0);
  const keepVis = Math.min(1, CAP / Math.max(1, nVis)), keepNear = Math.max(0, Math.min(1, (CAP - nVis) / Math.max(1, fansL.length - nVis)));
  const home = [o.kits[0].main, o.kits[0].sec || '#ffffff']; const away = [o.kits[1].main, o.kits[1].sec || '#ffffff'];
  // everyday clothes: dark jackets and hoodies most, then greys, denim, whites, a few coloured coats (a real crowd is
  // mostly not in the shirt: that variety is what makes a stand read as people instead of a painted block)
  const neutral = ['#1b1e24', '#24282f', '#2b2f36', '#33373e', '#3d4450', '#4a443e', '#565a60', '#6e7279', '#8b8f96', '#c9c9c4', '#e9e9e4', '#1e3a5f', '#2c4a72', '#4d6a8c', '#3a2a2a', '#5a4632', '#8a7458', '#2f4a35', '#6a2228', '#b5893a'];
  const lumH = (hx) => { c.set(hx); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
  const c = new THREE.Color(); const M = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler(); const sc = new THREE.Vector3(); const pv = new THREE.Vector3();
  // shirts: mostly the club's main colour, some second colour (toned down when it is near white), dark everyday clothes
  const secK = [home, away].map((pl) => (lumH(pl[1]) > 0.7 ? 0.62 : 0.9)), mainK = [home, away].map((pl) => (lumH(pl[0]) > 0.7 ? 0.7 : 1));
  const shirt = (s) => { const w = s[5] ? 1 : 0, pl = w ? away : home; const u = rr(); let k = 1;
    if (u < 0.42) { c.set(pl[0]); k = mainK[w]; } else if (u < 0.54) { c.set(pl[1]); k = secK[w]; } else c.set(neutral[Math.floor(rr() * neutral.length)]);
    // under a roof the back rows sit in its shade
    c.multiplyScalar(k * (0.6 + rr() * 0.32) * (s[7] ? 0.86 - 0.3 * s[6] : 1)); return c; };
  const fans = [], imp = [];
  for (const s of fansL) { const k = nearS(s) ? keepNear : keepVis; (k < 1 && rr() > k ? imp : fans).push(s); }
  // seats: empty ones in the tier colour; fans above the per-device cap become seats in a shirt colour (reads as a fan from afar)
  const seatGeo = (() => { const g = geoB(); g.quad([-0.21, 0.4, -0.2], [0.21, 0.4, -0.2], [0.21, 0.43, 0.17], [-0.21, 0.43, 0.17]); g.quad([-0.22, 0.44, 0.19], [0.22, 0.44, 0.19], [0.23, 0.9, 0.28], [-0.23, 0.9, 0.28]); const b = g.build(THREE); b.deleteAttribute('color'); return keep(b); })();
  const seatM = std({ roughness: 0.55, side: THREE.DoubleSide });
  let eyeU = null;   // shared with the crowd shader below: the seat view also hides the seats right at the lens
  seatM.onBeforeCompile = (sh) => { if (!eyeU) return; sh.uniforms.uEye = eyeU; sh.vertexShader = 'uniform vec4 uEye;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    if (distance(vec3(instanceMatrix[3]), uEye.xyz) < uEye.w * 0.3) transformed *= 0.0;`); };
  // seat colour scheme: 'club' (tier tones of the club colour), 'pattern' (blocks alternate club colours), 'mixed'
  // (sectors in assorted colours), 'plain' (one municipal colour); standing terraces have no seats
  const MIX = ['#c8282e', '#e0a800', '#1f6fc0', '#2a9a4e', '#d9dcdc', '#e2681a', '#6a3fa0'].map((x) => new THREE.Color(x));
  const plainC = new THREE.Color(sty.plain || '#2a5db0');
  const seatCol0 = (s, tc) => (sty.seats === 'plain' ? plainC : sty.seats === 'mixed' ? MIX[(s[10] * 7 + s[4] * 3) % MIX.length] : sty.seats === 'pattern' ? ((s[10] + s[4]) % 2 ? pal.alt : pal.main) : tc[s[4]] || pal.main);
  // seats are a dark, club-tinted tone (moulded plastic in shadow), so the crowd, not the seats, carries the colour:
  // empty and occupied stretches no longer merge into one solid block of the club colour
  const seatDark = new THREE.Color(0x1b2024), seatTmp = new THREE.Color();
  const seatCol = (s, tc) => seatTmp.copy(seatCol0(s, tc)).multiplyScalar(sty.seats === 'mixed' || sty.seats === 'plain' ? 0.5 : 0.42).lerp(seatDark, 0.35);
  const seated = (L) => L.filter((x) => !x[9]);
  // impostor crowd (o.crowdImp, the match view): every fan is one camera-facing quad drawn by the shader, so the seat
  // under an occupied place is never seen and is not drawn (the seat preview keeps the 3D fans and their seats)
  const IMPF = !!o.crowdImp;
  const emptyS = seated(emptyL), fansS = IMPF ? [] : seated(fans), impS = imp;   // capped-out fans still show as a shirt-coloured block
  const nSeat = emptyS.length + impS.length + fansS.length;   // every seated fan has a seat under them (seen when a near fan is hidden for the seat view)
  let seatMesh = null;
  if (nSeat) {
    seatMesh = new THREE.InstancedMesh(seatGeo, seatM, nSeat); let i = 0;
    const tierCol = TIERS.length === 3 ? [pal.main, pal.alt, pal.main] : [pal.main, pal.main.clone().multiplyScalar(0.86)];
    for (const s of emptyS) { q.setFromAxisAngle(pv.set(0, 1, 0), s[3]); M.compose(pv.set(s[0], s[1], s[2]), q, sc.set(1, 1, 1)); seatMesh.setMatrixAt(i, M);
      c.copy(seatCol(s, tierCol)).multiplyScalar((0.9 + rr() * 0.12) * (s[7] ? 0.85 - 0.28 * s[6] : 1)); seatMesh.setColorAt(i++, c); }
    for (const s of fansS) { q.setFromAxisAngle(pv.set(0, 1, 0), s[3]); M.compose(pv.set(s[0], s[1], s[2]), q, sc.set(1, 1, 1)); seatMesh.setMatrixAt(i, M); c.copy(seatCol(s, tierCol)).multiplyScalar(0.8); seatMesh.setColorAt(i++, c); }
    for (const s of impS) { q.setFromAxisAngle(pv.set(0, 1, 0), s[3]); M.compose(pv.set(s[0], s[1] + 0.08, s[2]), q, sc.set(1, 1.25, 1)); seatMesh.setMatrixAt(i, M); seatMesh.setColorAt(i++, shirt(s).multiplyScalar(0.8)); }
    seatMesh.instanceMatrix.needsUpdate = true; seatMesh.instanceColor.needsUpdate = true; seatMesh.computeBoundingSphere(); group.add(seatMesh);
  }
  const fig = IMPF ? (() => {
    // one quad (the shader turns it to face the camera about the vertical and cuts the silhouette): x across, y up
    const geo = keep(new THREE.BufferGeometry()); const X = 0.27, Y0 = 0.13, Y1 = 1.08;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-X, Y0, 0, X, Y0, 0, X, Y1, 0, -X, Y1, 0], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]); geo.boundingSphere = null; return geo; })() : (() => {
    // a seated fan: shoulders-and-torso block (shirt colour, per instance), a round head (skin from the instance's position
    // hash) with hair on top. The part id goes to the shader as an attribute.
    const torso = new THREE.BoxGeometry(0.4, 0.42, 0.24).translate(0, 0.36, 0.04); { const p = torso.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.3) p.setX(i, p.getX(i) * 0.78); }
    const head = lite ? new THREE.OctahedronGeometry(0.12, 0) : new THREE.IcosahedronGeometry(0.115, 0);
    const parts = [[torso, 0], [head.scale(1, 1.12, 1).translate(0, 0.71, 0.05), 1]];
    const pos = [], nrm = [], idx = [], part = []; let base = 0;
    for (const [g0, pid] of parts) { const p = g0.attributes.position.array, n = g0.attributes.normal.array; for (let i = 0; i < p.length; i++) { pos.push(p[i]); nrm.push(n[i]); }
      for (let i = 0; i < p.length / 3; i++) part.push(pid === 1 && (p[i * 3 + 1] > 0.745 || p[i * 3 + 2] > 0.1) ? 2 : pid);
      if (g0.index) for (const i of g0.index.array) idx.push(i + base); else for (let i = 0; i < p.length / 3; i++) idx.push(i + base); base += p.length / 3; g0.dispose(); }
    const geo = keep(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); geo.setIndex(idx); return geo; })();
  const crowdU = { uTime: { value: 0 }, uHype: { value: 0.1 }, uWave: { value: -1 }, uSideHype: { value: new THREE.Vector2(0, 0) }, uEye: { value: new THREE.Vector4(0, -999, 0, 0) } };
  eyeU = crowdU.uEye;
  const crowdM = std({ roughness: 0.9 }); crowdM.userData.floodBounce = 1; seatM.userData.floodBounce = 0.5;   // night: the floodlit turf lights the crowd (render3d/floodlit.js)
  if (IMPF) { crowdM.alphaToCoverage = true; crowdM.onBeforeCompile = (sh) => impostorShader(sh, crowdU); crowdM.customProgramCacheKey = () => 'crowd-imp-4'; }
  else crowdM.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, crowdU);
    sh.vertexShader = 'uniform float uTime; uniform float uHype; uniform float uWave; uniform vec2 uSideHype; uniform vec4 uEye; attribute float aPart; attribute float aAway;\n' + sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      { vec3 ipc = vec3(instanceMatrix[3]); float hh = fract(sin(dot(ipc.xz, vec2(7.13, 3.71))) * 9631.7);
        vec3 skin = mix(vec3(0.95, 0.76, 0.62), vec3(0.34, 0.21, 0.13), hh * hh);
        float hv = fract(hh * 13.7); vec3 hair = hv < 0.62 ? vec3(0.05, 0.04, 0.035) : hv < 0.82 ? vec3(0.24, 0.15, 0.08) : hv < 0.92 ? vec3(0.62, 0.48, 0.27) : vec3(0.55, 0.55, 0.53);   // black, brown, fair, grey
        if (aPart > 1.5) vColor.xyz = hair * 0.8; else if (aPart > 0.5) vColor.xyz = skin * 0.72; }`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(instanceMatrix[3]); vec4 wp4 = modelMatrix * vec4(ip, 1.0);
      float ph = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
      float bq = step(1.5, aAway), sd = aAway - 2.0 * bq;
      float hy = (uHype + (sd > 0.5 ? uSideHype.y : uSideHype.x)) * (1.0 - 0.7 * bq) * (1.0 - step(3.5, aAway));
      float jump = hy * max(0.0, sin(uTime * (6.0 + ph * 5.0) + ph * 6.283)) * 0.32;
      float ang = atan(wp4.z - 34.0, wp4.x - 52.5); float wv = uWave < 0.0 ? 0.0 : exp(-pow(mod(ang - uWave + 3.14159, 6.28318) - 3.14159, 2.0) * 30.0) * (1.0 - bq);
      // the impostor crowd's open-play life, cheaply (no arms here): a fan now and then half-rises or sways for a moment,
      // and the away block and the home end sing and bounce together for a spell every half minute or so
      float ph2 = fract(ph * 7.31 + 0.13); float gq = fract(uTime / (7.0 + ph2 * 9.0) + ph * 3.7);
      float act = smoothstep(0.0, 0.025, gq) * (1.0 - smoothstep(0.1, 0.13, gq)) * (1.0 - bq);
      float kop = (1.0 - bq) * max(step(0.5, aAway), step(57.0, 52.5 - wp4.x));
      float cs = fract(uTime / 34.0 + 0.5 * step(0.5, aAway)); float cw = kop * smoothstep(0.5, 0.56, cs) * (1.0 - smoothstep(0.9, 0.96, cs));
      float chant = cw * max(0.0, sin(uTime * 12.566 + ph * 0.9)) * (0.07 + 0.06 * ph2);
      float stand = clamp(hy * 1.6 + wv + act * 0.45 * step(0.55, ph2) + cw * 0.5, 0.0, 1.0);
      transformed.y *= 1.0 + 0.45 * stand; transformed.y += jump + chant + wv * 0.45 + 0.025 * sin(uTime * 1.3 + ph * 40.0);
      transformed.x += 0.05 * act * sin(uTime * 7.0 + ph * 20.0);
      if (aPart < 0.5 && transformed.y > 0.5) transformed.x *= 1.0 + 0.5 * stand * step(0.6, ph);
      if (distance(ip, uEye.xyz) < uEye.w) transformed *= 0.0;   // the seat view hides the fans right around the eye`);
  };
  const crowdMeshes = [];
  if (fans.length) {
    const im = new THREE.InstancedMesh(fig, crowdM, fans.length); const aw = new Float32Array(fans.length);
    fans.forEach((s, i) => { e.set(0, s[3] + (rr() - 0.5) * 0.35, 0); q.setFromEuler(e); const k2 = 0.9 + rr() * 0.2; sc.set(k2, k2 * (0.95 + rr() * 0.1), k2);
      if (s[9]) sc.y *= 1.4;   // standing terrace: on their feet
      else sc.y *= 1 + Math.max(0, TIERS[s[4]].rise - 0.45) * 0.6;   // steep upper tiers: a little taller, so each row's heads still cover the step behind the row in front
      pv.set(s[0] + (rr() - 0.5) * 0.08, s[1] + (s[9] ? 0.32 : 0), s[2] + (rr() - 0.5) * 0.08); M.compose(pv, q, sc); im.setMatrixAt(i, M); im.setColorAt(i, shirt(s)); aw[i] = s[5] ? 1 : 0; });
    fig.setAttribute('aAway', new THREE.InstancedBufferAttribute(aw, 1));
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); group.add(im); crowdMeshes.push(im);
  }
  if (benchL.length) {   // the dugouts' substitutes and staff (own geometry copy: the crowd's aAway attribute is sized to the stands)
    const bg = keep(fig.clone()); const aw = new Float32Array(benchL.length); bg.setAttribute('aAway', new THREE.InstancedBufferAttribute(aw, 1));
    const bm = new THREE.InstancedMesh(bg, crowdM, benchL.length); const br = rng(131);
    benchL.forEach((b, i) => { e.set(0, b[3] + (br() - 0.5) * 0.3, 0); q.setFromEuler(e); const k2 = 0.95 + br() * 0.1; sc.set(k2, k2 * (b[6] ? 1.4 : 1), k2); pv.set(b[0], b[1] + (b[6] ? 0.32 : 0), b[2]); M.compose(pv, q, sc); bm.setMatrixAt(i, M);
      bm.setColorAt(i, c.set(b[5]).multiplyScalar(0.72 + br() * 0.2)); aw[i] = 2 + b[4]; });
    bm.instanceMatrix.needsUpdate = true; bm.instanceColor.needsUpdate = true; bm.computeBoundingSphere(); group.add(bm); crowdMeshes.push(bm);
  }
  if (lensL.length) {   // the photographers' long lenses: short dark cylinders at eye height, pointing at the pitch
    const lg = keep(new THREE.CylinderGeometry(0.055, 0.065, 0.36, 8)); lg.rotateX(Math.PI / 2);
    const lm = new THREE.InstancedMesh(lg, std({ color: 0x15181b, roughness: 0.45, metalness: 0.3 }), lensL.length);
    lensL.forEach((L, i) => { e.set(0, L[2] + Math.PI, 0); q.setFromEuler(e); const fx = Math.sin(L[2] + Math.PI), fz = Math.cos(L[2] + Math.PI);
      pv.set(L[0] + fx * 0.3, 0.9, L[1] + fz * 0.3); sc.set(1, 1, 1); M.compose(pv, q, sc); lm.setMatrixAt(i, M); });
    lm.instanceMatrix.needsUpdate = true; lm.computeBoundingSphere(); group.add(lm);
  }

  // ---------- running track (an oval ring with lane lines, laid over the turf's corners) ----------
  if (track) { const tb = geoB(), lb = geoB(); const TW = 7.2, tc = new THREE.Color(night ? 0x8a3a2a : 0xb0503a), lc = new THREE.Color(0xe8ece9);
    segs.forEach((S, si) => { const n = S.k === 'L' ? 1 : 14; const u0 = S.k === 'L' ? 0 : S.a0, u1 = S.k === 'L' ? S.len : S.a1;
      for (let j = 0; j < n; j++) { const a0 = u0 + (u1 - u0) * j / n, a1 = u0 + (u1 - u0) * (j + 1) / n;
        tb.quad(P(si, a0, -TW, 0.012), P(si, a1, -TW, 0.012), P(si, a1, -0.2, 0.012), P(si, a0, -0.2, 0.012), tc);
        for (let k = 0; k <= 6; k++) { const d = -TW + 0.3 + k * 1.1; lb.quad(P(si, a0, d, 0.016), P(si, a1, d, 0.016), P(si, a1, d + 0.06, 0.016), P(si, a0, d + 0.06, 0.016), lc); } } });
    const tm = std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    const trk = new THREE.Mesh(keep(tb.build(THREE)), tm); trk.receiveShadow = true; group.add(trk); group.add(new THREE.Mesh(keep(lb.build(THREE)), std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }))); }

  // ---------- fences, banners and flags (by the national style) ----------
  { const front = rows[0]; const fenceB = geoB(false, true), banB = geoB(); const br = rng((o.seed || 11) * 13 + 1);
    const BAN = [pal.main, pal.alt, new THREE.Color(o.kits[0].sec || '#ffffff').multiplyScalar(0.85), new THREE.Color(0x1a1d20)];
    segs.forEach((S, si) => { if (!rowsOn(si)) return; let fu = 0;
      for (const I of S.iv) { const L = S.k === 'L' ? I.u1 - I.u0 : (R0 + front.d) * (I.u1 - I.u0);
        if (sty.fence && (sty.terrace === 'all' || S.side !== 'near' || sty.family === 'latin')) {   // a mesh fence on top of the pitch-side wall
          fenceB.quad(P(si, I.u0, front.d - 0.08, front.H), P(si, I.u1, front.d - 0.08, front.H), P(si, I.u1, front.d - 0.08, front.H + 2.6), P(si, I.u0, front.d - 0.08, front.H + 2.6), null, [fu, 0, fu + L * 2.2, 2.6 * 2.2]); }
        fu += L * 2.2;
        if (!I.aisle && br() < sty.flags * 0.8) {   // a banner hung over the wall: two or three bands of club colours
          const a = BAN[Math.floor(br() * 2)], b = BAN[1 + Math.floor(br() * 3)]; const h0 = 0.12, h1 = front.H - 0.08, hm = (h0 + h1) / 2;
          const w0 = I.u0 + (I.u1 - I.u0) * 0.08, w1 = I.u1 - (I.u1 - I.u0) * 0.08;
          banB.quad(P(si, w0, front.d - 0.14, h0), P(si, w1, front.d - 0.14, h0), P(si, w1, front.d - 0.14, hm), P(si, w0, front.d - 0.14, hm), b);
          banB.quad(P(si, w0, front.d - 0.14, hm), P(si, w1, front.d - 0.14, hm), P(si, w1, front.d - 0.14, h1), P(si, w0, front.d - 0.14, h1), a); } } });
    if (fenceB.n()) { const ft = keep(new THREE.CanvasTexture(netCanvas())); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.anisotropy = 4;
      group.add(new THREE.Mesh(keep(fenceB.build(THREE)), std({ map: ft, color: 0xb8c0c4, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }))); }
    if (banB.n()) group.add(new THREE.Mesh(keep(banB.build(THREE)), std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })));
    // waving flags held up in the crowd (one instanced draw; the sway runs in the vertex shader)
    const nF = Math.round(sty.flags * (lite ? 50 : 150) * Math.min(1, fill + 0.2));
    if (nF && fans.length) {
      const fg = keep(new THREE.PlaneGeometry(1.3, 0.85, 6, 1)); fg.translate(0.65, 2.15, 0);
      const fm = std({ side: THREE.DoubleSide, roughness: 0.8 });
      fm.onBeforeCompile = (sh) => { sh.uniforms.uTime = crowdU.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float fph = fract(sin(dot(vec2(instanceMatrix[3].x, instanceMatrix[3].z), vec2(3.1, 7.7))) * 437.5) * 6.283;
        transformed.z += sin(uTime * 4.0 + position.x * 3.2 + fph) * 0.16 * position.x; transformed.y += sin(uTime * 2.0 + fph) * 0.06;`); };
      const fl = new THREE.InstancedMesh(fg, fm, nF); const fr = rng((o.seed || 11) * 29 + 5);
      for (let i = 0; i < nF; i++) { const sF = fans[Math.floor(fr() * fans.length)]; q.setFromAxisAngle(pv.set(0, 1, 0), sF[3] + (fr() - 0.5) * 0.6);
        M.compose(pv.set(sF[0], sF[1] + (sF[9] ? 0.3 : 0), sF[2]), q, sc.set(1, 1, 1)); fl.setMatrixAt(i, M);
        const pl = sF[5] ? away : home; c.set(pl[fr() < 0.7 ? 0 : 1]).multiplyScalar(0.85); fl.setColorAt(i, c); }
      fl.instanceMatrix.needsUpdate = true; fl.instanceColor.needsUpdate = true; fl.computeBoundingSphere(); group.add(fl); crowdMeshes.push(fl); } }
  // ---------- weather: falling snow (a box of points; the fall runs in the vertex shader) ----------
  if (sty.weather === 'snow') { const n = lite ? 900 : 2600, sp = new Float32Array(n * 3), sr = rng(41);
    for (let i = 0; i < n; i++) { sp[i * 3] = -70 + sr() * 245; sp[i * 3 + 1] = sr() * 70; sp[i * 3 + 2] = -60 + sr() * 188; }
    const sg = keep(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    const sm = keep(new THREE.PointsMaterial({ color: 0xf2f6fa, size: 0.32, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
    sm.onBeforeCompile = (sh) => { sh.uniforms.uTime = crowdU.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y = mod(position.y - uTime * 2.2, 70.0); transformed.x += sin(uTime * 0.7 + position.z * 0.3) * 1.2;`); };
    const pts = new THREE.Points(sg, sm); pts.frustumCulled = false; group.add(pts); }

  // ---------- floodlights: glow along the roof strips; masts at the corners (open stands, or the national style) ----------
  const glowT = night ? keep(new THREE.CanvasTexture(glowCanvas())) : null;
  const glows = [];
  if (glowT && glowPts.length) {
    const gg = keep(new THREE.BufferGeometry()); gg.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
    const pm = keep(new THREE.PointsMaterial({ map: glowT, color: 0xfff3dd, size: lite ? 11 : 8, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    const pts = new THREE.Points(gg, pm); pts.renderOrder = 2; group.add(pts); glows.push(pts);
  }
  if (plan.roof === 'none' || plan.small || sty.towers) {
    const mastM = std({ color: 0x5b6468, roughness: 0.6, metalness: 0.3 }); const headM = std({ color: 0xffffff, emissive: night ? 0xfff7e6 : 0x222222, emissiveIntensity: night ? 3 : 0.2 });
    for (const si of [1, 3, 5, 7]) { const S = segs[si]; const am = (S.a0 + S.a1) / 2; const p = P(si, am, plan.back + 6, 0); const h = plan.top + 26;
      const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.5, 1.1, h, 8)), mastM); m.position.set(p[0], h / 2, p[2]); group.add(m);
      const hd = new THREE.Mesh(keep(new THREE.BoxGeometry(9, 5, 0.6)), headM); hd.position.set(p[0], h + 2, p[2]); hd.lookAt(52.5, 0, 34); group.add(hd);
      if (glowT) { const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowT, color: 0xfff1d8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));
        sp.scale.set(30, 30, 1); sp.position.set(p[0], h + 2, p[2]); sp.renderOrder = 2; group.add(sp); glows.push(sp); } }
  }
  // a faint floodlit haze over the bowl (two large additive sprites: cheap "bloom" for the night air)
  if (glowT && !lite) for (const z of [-4, 72]) { const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowT, color: 0x9fb7d0, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));
    sp.scale.set(190, 70, 1); sp.position.set(52.5, plan.roofH + 4, z); sp.renderOrder = 1; group.add(sp); }

  // ---------- two big screens in opposite corners ----------
  { const st = keep(new THREE.CanvasTexture(screenCanvas(o.name || (o.crowd && o.crowd.name), o.city, '#' + pal.main.getHexString(), o.font || 'sans-serif'))); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 4;
    const sm = keep(new THREE.MeshBasicMaterial({ map: st, toneMapped: false, color: night ? 0xffffff : 0xdddddd })); const bm = std({ color: 0x15191b, roughness: 0.6 });
    const sw = plan.small ? 9 : 14, shh = sw * 216 / 512;
    for (const si of [1, 5]) { const S = segs[si]; const am = (S.a0 + S.a1) / 2;
      const hung = roofOn(si); const d = hung ? plan.roofIn + 3 : plan.back - 1.5; const y = hung ? plan.roofH + 1.6 - 1.8 - shh / 2 - 0.6 : plan.top + 2.5 + shh / 2;
      const p = P(si, am, d, y); const g = new THREE.Group(); g.position.set(p[0], p[1], p[2]); g.lookAt(52.5, p[1] - 5, 34);
      const scr = new THREE.Mesh(keep(new THREE.PlaneGeometry(sw, shh)), sm); scr.position.z = 0.32; g.add(scr);
      const box = new THREE.Mesh(keep(new THREE.BoxGeometry(sw + 0.6, shh + 0.6, 0.6)), bm); g.add(box);
      if (!hung) { const leg = new THREE.Mesh(keep(new THREE.BoxGeometry(0.4, p[1] - plan.top, 0.4)), bm); leg.position.y = -(p[1] - plan.top) / 2; g.add(leg); }
      group.add(g); } }

  // ---------- sky ----------
  const SK = (sty.sky || SKY.clear)[night ? 'n' : 'd'];
  { const top = new THREE.Color(SK[0]), hor = new THREE.Color(SK[1]);   // tinted by the national weather (snowy, hazy, misty, clear)
    // the sky: at night a floodlit glow just above the roof line (the lit air over the bowl) fading into deep blue
    const glowC = new THREE.Color(SK[2]);
    const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(700, 32, 16)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: top }, hor: { value: hor }, glw: { value: glowC }, gk: { value: night ? 1 : 0.35 }, sunD: { value: new THREE.Vector3(...(o.sunDir || [-0.45, 0.6, -0.66])).normalize() }, day: { value: night ? 0 : 1 },
        cloud: { value: sty.weather === 'mist' || sty.weather === 'snow' ? 0.75 : sty.weather === 'haze' ? 0.45 : sty.weather === 'cold' ? 0.55 : 0.35 } },
      vertexShader: 'varying vec3 vp; void main(){ vp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      // day: a sky dome with the sun's halo and soft drifting cumulus (value-noise fbm projected on a cloud plane); night: the lit air over the bowl
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 glw; uniform float gk; uniform vec3 sunD; uniform float day; uniform float cloud; varying vec3 vp;
        float sh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float sn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sh(i), sh(i + vec2(1, 0)), f.x), mix(sh(i + vec2(0, 1)), sh(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * sn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
        void main(){ vec3 d = normalize(vp); float y = d.y; float h = clamp(y * 1.3, 0.0, 1.0); vec3 c = mix(hor, top, pow(h, 0.6)); c += glw * gk * exp(-max(y, 0.0) * 7.0) * 0.55;
          if (day > 0.5) {
            float sd = max(dot(d, sunD), 0.0); c = mix(c, vec3(1.0, 0.78, 0.55), pow(sd, 3.0) * 0.32 * (1.0 - h));   /* warm low sun: the sky round it goes gold towards the horizon */
            c += vec3(1.0, 0.86, 0.64) * (pow(sd, 8.0) * 0.24 + pow(sd, 64.0) * 0.4 + pow(sd, 900.0) * 2.2);
            if (y > 0.0) { vec2 cp = d.xz / (y + 0.08) * 1.6; float n = fbm(cp + vec2(0.0, 3.0)); float cov = smoothstep(1.0 - cloud - 0.12, 1.0 - cloud + 0.25, n) * smoothstep(0.0, 0.12, y);
              float lit = 0.75 + 0.25 * fbm(cp * 1.7 + sunD.xz * 0.6) + 0.2 * pow(sd, 4.0);
              c = mix(c, mix(vec3(0.66, 0.7, 0.76), vec3(1.0, 0.98, 0.95), lit), cov * 0.85); }
          }
          gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        }` })));
    sky.position.set(52.5, 0, 34); group.add(sky);
    if (night) { const sp = []; const r = rng(5); for (let i = 0; i < 500; i++) { const a = r() * TAU, el = 0.25 + r() * 1.2; sp.push(52.5 + Math.cos(a) * Math.cos(el) * 650, Math.sin(el) * 650, 34 + Math.sin(a) * Math.cos(el) * 650); }
      const sg = keep(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
      group.add(new THREE.Points(sg, keep(new THREE.PointsMaterial({ color: 0x8fa4c4, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7 })))); } }

  // ---------- viewpoints for the seat view (three coordinates) ----------
  const eye = (si, u, k) => { const R = rows[Math.max(0, Math.min(rows.length - 1, k))]; return P(si, u, R.d + R.depth * 0.42 + 0.15, R.H + 1.15); };
  /** a seat position near u: the middle of the closest seating block (never an aisle or a vomitory) */
  const seatU = (si, u) => { let best = u, bd = 1e9; for (const I of segs[si].iv) { if (I.aisle || I.vom) continue; const m = (I.u0 + I.u1) / 2; if (Math.abs(m - u) < bd) { bd = Math.abs(m - u); best = m; } } return best; };
  const cornerSi = rowsOn(7) ? 7 : 6;
  const lastT0 = TIERS[0].rows - 1, nR = rows.length;
  const views = [
    { id: 'orbit', name: 'Genel bakış', orbit: true, r: plan.back + 110, h: plan.roofH + 62, look: [52.5, 0, 34] },
    { id: 'main', name: 'Ana tribün', pos: eye(4, seatU(4, segs[4].len / 2 + 6), Math.min(15, lastT0)), look: [52.5, 0, 24] },
    { id: 'goal', name: 'Kale arkası', pos: eye(2, seatU(2, segs[2].len / 2 + 2), 9), look: [38, 0, 34] },
    { id: 'upper', name: TIERS.length > 1 ? 'Üst tribün, köşe' : 'Tribün, köşe', pos: eye(cornerSi, cornerSi === 7 ? (segs[7].a0 + segs[7].a1) / 2 + 0.12 : seatU(6, segs[6].len - 4), plan.small ? Math.min(nR, plan.endRows) - 2 : nR - 3), look: [56, 0, 36] },
    { id: 'press', name: 'Basın tribünü', pos: eye(0, segs[0].len / 2, TIERS.length > 1 ? lastT0 : nR - 1), look: [52.5, 0, 40] },
  ];

  // night (match view): the floodlit pitch is the stage, the stands and the surroundings fall into the dark (render3d/floodlit.js)
  if (night && o.floodlit) { setFloodLit(floodLit(THREE), true); group.traverse((x) => { if (x.material) floodLitMaterial(THREE, x.material); }); }
  else if (o.floodlit === false || !night) setFloodLit(floodLit(THREE), false);
  const hype = { base: 0.08, v: 0.08, side: [0, 0], wave: -1, waveT: 0 };
  return {
    group, crowdMeshes, plan, views, style: sty, shell: standShell(plan, G), /** the players' tunnel: canopy from the mouth (y0) to y1 */ tunnel: { x: 52.5, y0: G.z0 + 0.05, y1: -1.7 }, stats: { seats: seatsL.length, fans: fans.length, seatInst: nSeat },
    /** The air for the scene (fog colour and range, exposure), from the national weather: callers apply it to their scene. */
    env: { fog: SK[3], near: sty.weather === 'mist' ? 110 : sty.weather === 'haze' ? 140 : sty.weather === 'snow' ? 120 : 170, far: sty.weather === 'mist' ? 420 : 560, exposure: sty.weather === 'haze' ? 1.08 : sty.weather === 'snow' ? 1.0 : 1.05 },
    /** Per-frame cosmetic motion: crowd, flags, net bulge where the ball meets the net. */
    update(t, dt, ball) {
      crowdU.uTime.value = t; hype.v += (hype.base - hype.v) * Math.min(1, dt * 0.35); crowdU.uHype.value = Math.max(0, hype.v);
      hype.side[0] *= Math.exp(-dt * 0.3); hype.side[1] *= Math.exp(-dt * 0.3); crowdU.uSideHype.value.set(hype.side[0], hype.side[1]);
      if (hype.wave >= 0) { hype.waveT += dt; crowdU.uWave.value = (hype.wave + hype.waveT * 0.55) % TAU; if (hype.waveT > 24) { hype.wave = -1; crowdU.uWave.value = -1; } }
      { const B = boards; let row = Math.floor(t / 25) % BOARD_ROT; if (B.goal >= 0) { B.goalT += dt; if (B.goalT > 9) B.goal = -1; else row = 3 + B.goal; }
        if (row !== B.row) { B.row = row; B.flick = 0.18; bTex.offset.y = 1 - (row + 1) / BOARD_ROWS; }
        B.flick = Math.max(0, B.flick - dt); boardM.emissiveIntensity = BOARD_E * (1 - 2.5 * B.flick); }
      for (const F of flags) { const pa = F.f.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const x = F.base[i * 3]; pa.setZ(i, Math.sin(t * 5 + F.ph + x * 9) * 0.05 * x / 0.42 * 2); } pa.needsUpdate = true; }
      // nets: the ball in the net pushes the back out (a spring that overshoots and wobbles back, ~1.4 Hz, lightly
      // damped), a ripple runs out over the mesh from where it struck, the roof sags with the back; at rest nothing moves.
      // A quarter of the push is spread across the whole back panel (the net billows as one sheet, so the main camera,
      // 50-60 m away, sees it move; the contact point still goes exactly with the ball)
      for (const N of nets) {
        // the ball pushes the back out where it touches it (its depth past the back net at its height, as built above):
        // the net goes with the ball, and when the ball leaves it the spring takes the net back past rest and wobbles
        const inside = ball && (N.s ? ball.x > 105.05 : ball.x < -0.05) && Math.abs(ball.y - 34) < 3.8 && ball.z < 2.5;
        const h = Math.min(dt, 0.05); let cont = 0;
        if (inside) { const z = Math.min(2.0, Math.max(0, ball.z)); cont = Math.min(0.6, Math.abs(ball.x - N.gx) + 0.11 - (1.2 + 1.0 * (1 - z / 2.0))); }
        if (cont > 0) { if (N.push <= 0 && N.b < 0.08) N.u = 0; N.by = ball.y; N.bz = ball.z; if (cont > N.b) { if (h > 0) N.bv = Math.max(N.bv, (cont - N.b) / h); N.b = cont; } }
        N.push = cont;
        if (h > 0) { N.bv += (-77 * N.b - 4.4 * N.bv) * h; N.b += N.bv * h; N.u += h; if (cont > 0 && N.b < cont) { N.b = cont; N.bv = Math.max(0, N.bv); } }
        if (Math.abs(N.b) > 0.002 || Math.abs(N.bv) > 0.01 || N.u < 2.5 || N.t > 0) {
          const rip = N.u < 2.5 ? 0.09 * Math.exp(-N.u * 1.8) * Math.min(1, N.u * 8) : 0;
          const at = (y, z) => { const dy = y - N.by, dz = (z - N.bz) * 1.25; const d2 = dy * dy + dz * dz, r = Math.sqrt(d2);
            return N.b * (0.75 * Math.exp(-d2 / 2.2) + 0.25 * Math.exp(-dy * dy / 12)) + (rip ? rip * Math.sin(TAU * (r / 0.9 - 2.4 * N.u)) * Math.exp(-r * 0.35) * Math.min(1, r / 0.6) : 0); };
          let pa = N.back.attributes.position, B0 = N.back.userData.base;
          for (let i = 0; i < pa.count; i++) pa.setX(i, B0[i * 3] + N.d * at(B0[i * 3 + 2], B0[i * 3 + 1]));
          pa.needsUpdate = true;
          pa = N.roof.attributes.position; B0 = N.roof.userData.base;   // the roof is tied to the back's top edge: it dips and lifts with it
          for (let i = 0; i < pa.count; i++) { const w = Math.min(1, Math.abs(B0[i * 3] - N.gx) / 1.2), a = w * at(B0[i * 3 + 2], 2.0); pa.setX(i, B0[i * 3] + N.d * a); pa.setY(i, B0[i * 3 + 1] - 0.3 * a); }
          pa.needsUpdate = true; N.t = Math.abs(N.b) > 0.002 || Math.abs(N.bv) > 0.01 || N.u < 2.5 ? 1 : 0;
        }
      }
    },
    /** Seat view: hide the fans within r metres of the eye (three coordinates); r = 0 shows everyone. */
    setEye(x, y, z, r) { crowdU.uEye.value.set(x, y, z, r || 0); },
    /** Crowd reaction: 'goal' (side scoring), 'chance', 'wave', 'tension' (0..1). */
    react(k, side, amt) {
      if (k === 'goal') { hype.v = 1.1; if (side === 0 || side === 1) { hype.side[side ? 1 : 0] = 0.9; boards.goal = side; boards.goalT = 0; } }
      else if (k === 'chance' || k === 'save' || k === 'miss') hype.v = Math.max(hype.v, 0.6);
      else if (k === 'kickoff') hype.v = Math.max(hype.v, 0.5);
      else if (k === 'wave' && hype.wave < 0) { hype.wave = 0; hype.waveT = 0; }
      else if (k === 'tension') hype.base = 0.08 + 0.25 * Math.max(0, Math.min(1, amt || 0));
    },
    dispose() { for (const d of disp) d.dispose && d.dispose(); for (const m of crowdMeshes) m.dispose(); if (seatMesh) seatMesh.dispose(); group.removeFromParent(); },
  };
}

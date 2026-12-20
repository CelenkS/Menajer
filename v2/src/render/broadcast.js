/**
 * Broadcast identity ("yayın kimliği") per league and country: how a match LOOKS on screen (score bug, lower thirds,
 * intro card, end card) and how it FEELS (crowd character, instruments, flares and smoke, tifo style, weather and
 * kick-off times, pitch, commentary flavour). Everything is original: no real broadcaster, league or sponsor marks.
 *
 *  const B = broadcastFor({ country:'TR', key:'TR1', kind:'league', tier:1, mode:'real', seed })   // pure, JSON-safe
 *  const C = matchConditions(B, { date:'2026-11-08', seed, fid, pitch:16, clubId })               // kick-off, weather, pitch
 *  setActive(B, C)   // the mounted match (hud.js does this); sfx.js, tifo.js and commentary.js read activeBroadcast()
 *
 * Real world: hand-made profiles from each country's general football culture (32 league countries) and its climate.
 * Virtual world ("sanal dünya"): the same geography (climate stays real) but every country's look and fan culture is
 * drawn from the world seed, with the look assigned from a shuffled list of (shape × palette) pairs so no two league
 * countries of a world share a scoreboard. Unknown countries and missing metadata fall back to a hashed profile.
 * Turkish flavour lines live in src/text/script-tr.js (Script.data.broadcast); a short fallback set is kept here.
 * @module render/broadcast
 */
import '../text/script-tr.js';

// ------------------------------------------------------------------------------------------------ small helpers
const strHash = (s) => { let x = 2166136261; for (const c of String(s)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r2 = (v) => Math.round(v * 100) / 100;
function shuffle(a, r) { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; }

// ------------------------------------------------------------------------------------------------ look library
/** Score bug shapes (see src/ui/css/broadcast.css). */
export const SHAPES = Object.freeze(['glass', 'slab', 'pill', 'wedge', 'stack', 'tab', 'ribbon']);
/** Bundled font sets: display (digits, abbreviations) + text. */
export const FONTS = Object.freeze({
  sofia: ['"Sofia Sans Extra Condensed"', '"Sofia Sans"'],
  barlow: ['"Barlow Condensed"', '"Barlow"'],
  saira: ['"Saira Condensed"', '"Saira"'],
  outfit: ['"Outfit"', '"Outfit"'],
  manrope: ['"Manrope"', '"Manrope"'],
  news: ['"Sofia Sans Condensed"', '"Newsreader"'],
});
/** Colour sets: bg (bar), panel (score well), ink, muted ink, accent + its ink, three colour bands. */
export const PALETTES = Object.freeze({
  crimson: { bg: '#170A0D', panel: '#2B1117', ink: '#FFF4F2', mu: '#D9A9A9', acc: '#E3263B', accInk: '#FFFFFF', band: ['#E3263B', '#FFFFFF', '#8E1020'] },
  navy: { bg: '#0A1430', panel: '#13224A', ink: '#F3F6FF', mu: '#A8B5D8', acc: '#E8C547', accInk: '#1B1600', band: ['#1F3B7A', '#E8C547', '#FFFFFF'] },
  royal: { bg: '#0D1638', panel: '#18255A', ink: '#F2F5FF', mu: '#A9B6E4', acc: '#3E7BFA', accInk: '#FFFFFF', band: ['#3E7BFA', '#FFFFFF', '#E2324B'] },
  emerald: { bg: '#061C15', panel: '#0C2E22', ink: '#EFFFF8', mu: '#9CCBB7', acc: '#2ED47A', accInk: '#032013', band: ['#0F6B4A', '#2ED47A', '#F2C14E'] },
  amber: { bg: '#1A1206', panel: '#2C1E0A', ink: '#FFF7E8', mu: '#D6BE95', acc: '#FF8A1F', accInk: '#1F0E00', band: ['#FF8A1F', '#FFFFFF', '#1B1F24'] },
  violet: { bg: '#140C26', panel: '#22163F', ink: '#F6F2FF', mu: '#B8A9DC', acc: '#A57CFF', accInk: '#14062E', band: ['#6B3FD1', '#A57CFF', '#F2C14E'] },
  teal: { bg: '#05191C', panel: '#0B2A2F', ink: '#ECFDFC', mu: '#95C7C4', acc: '#22C7C7', accInk: '#021C1C', band: ['#0E6E7E', '#22C7C7', '#F28C28'] },
  coal: { bg: '#0E0F11', panel: '#1C1E22', ink: '#F4F4F4', mu: '#A6A8AD', acc: '#F4F4F4', accInk: '#0E0F11', band: ['#F4F4F4', '#D72631', '#F2C14E'] },
  sky: { bg: '#F2F6FA', panel: '#DDE7F0', ink: '#0D1A2A', mu: '#5A6B7D', acc: '#1E78D8', accInk: '#FFFFFF', band: ['#1E78D8', '#0D1A2A', '#E2324B'] },
  sunset: { bg: '#220B18', panel: '#3A1328', ink: '#FFF1EC', mu: '#E0A9A0', acc: '#FF6A3D', accInk: '#2A0700', band: ['#FF6A3D', '#FFC23D', '#B3164A'] },
  lime: { bg: '#0C150A', panel: '#172612', ink: '#F4FFE9', mu: '#B1C99B', acc: '#B7F34A', accInk: '#132300', band: ['#B7F34A', '#2E6B2E', '#FFFFFF'] },
  gold: { bg: '#12100A', panel: '#211D12', ink: '#FFF8E6', mu: '#CDBE95', acc: '#D9B44A', accInk: '#1A1300', band: ['#D9B44A', '#FFFFFF', '#6E4220'] },
  ice: { bg: '#0A1A24', panel: '#123040', ink: '#F0FAFF', mu: '#9CC0D2', acc: '#7FD6FF', accInk: '#03202E', band: ['#7FD6FF', '#FFFFFF', '#1F5FBF'] },
  rose: { bg: '#1D0912', panel: '#331120', ink: '#FFF0F5', mu: '#DDA3B8', acc: '#FF4F8B', accInk: '#2A0010', band: ['#FF4F8B', '#FFFFFF', '#5B1A6E'] },
});
const PAL_KEYS = Object.keys(PALETTES);

// ------------------------------------------------------------------------------------------------ fan cultures
/**
 * Fan-culture archetypes: crowd character (0..1 unless noted; noise and chant are multipliers around 1), instruments,
 * pyrotechnics, tifo style ('cards' card mosaic, 'banner' giant banner, 'flags' flag sea) and a Turkish label.
 */
export const ARCH = Object.freeze({
  davul: { label: 'Davullu, ıslıklı tribünler', noise: 1.15, chant: 1.35, sing: 0.7, clap: 0.35, drums: 0.9, horns: 0.25, whistle: 0.85, flares: 0.65, smoke: 0.5, ultras: 0.8, tifo: 'cards' },
  koro: { label: 'Bütün stadın söylediği marşlar', noise: 1.05, chant: 1.2, sing: 1.1, clap: 0.6, drums: 0.05, horns: 0, whistle: 0.2, flares: 0.05, smoke: 0.05, ultras: 0.2, tifo: 'flags' },
  mesale: { label: 'Meşaleli, dumanlı kale arkası', noise: 1.15, chant: 1.25, sing: 0.8, clap: 0.45, drums: 0.5, horns: 0.1, whistle: 0.65, flares: 1, smoke: 0.9, ultras: 1, tifo: 'cards' },
  islik: { label: 'Rakibe ıslıkla baskı kuran kazan', noise: 0.95, chant: 0.8, sing: 0.55, clap: 0.5, drums: 0.3, horns: 0.1, whistle: 1, flares: 0.2, smoke: 0.15, ultras: 0.4, tifo: 'cards' },
  aile: { label: 'Tempolu alkış ve düzenli tezahürat', noise: 0.85, chant: 1.05, sing: 0.9, clap: 1, drums: 0.55, horns: 0.35, whistle: 0.1, flares: 0, smoke: 0, ultras: 0.5, tifo: 'cards' },
  bando: { label: 'Trompet ve davullu, hiç susmayan tribün', noise: 1.25, chant: 1.4, sing: 1.3, clap: 0.4, drums: 1, horns: 0.8, whistle: 0.5, flares: 0.5, smoke: 0.45, ultras: 1, tifo: 'flags' },
  bayrak: { label: 'Bayrak denizi, sambalı ritim', noise: 1.1, chant: 1.15, sing: 1.15, clap: 0.5, drums: 0.85, horns: 0.5, whistle: 0.35, flares: 0.4, smoke: 0.3, ultras: 0.7, tifo: 'flags' },
  duvar: { label: 'Ayakta duran dev tribün duvarı', noise: 1.1, chant: 1.3, sing: 1, clap: 0.7, drums: 0.4, horns: 0.05, whistle: 0.4, flares: 0.3, smoke: 0.3, ultras: 0.8, tifo: 'banner' },
  sakin: { label: 'Ağırbaşlı tribün, ani patlamalar', noise: 0.85, chant: 0.8, sing: 0.7, clap: 0.55, drums: 0.25, horns: 0.05, whistle: 0.3, flares: 0.25, smoke: 0.2, ultras: 0.35, tifo: 'banner' },
});
const ARCH_KEYS = Object.keys(ARCH);
const ATMO_KEYS = ['noise', 'chant', 'sing', 'clap', 'drums', 'horns', 'whistle', 'flares', 'smoke', 'ultras'];

// ------------------------------------------------------------------------------------------------ climate
/** Climate types: summer/winter mean temperature (°C), rain, snow (winter), fog and wind chances. */
export const CLIMATES = Object.freeze({
  oceanic: { sum: 19, win: 6, rain: 0.38, snow: 0.05, fog: 0.08, wind: 0.16 },
  mediterranean: { sum: 30, win: 11, rain: 0.14, snow: 0.01, fog: 0.03, wind: 0.08 },
  continental: { sum: 25, win: -2, rain: 0.22, snow: 0.22, fog: 0.1, wind: 0.08 },
  nordic: { sum: 19, win: -5, rain: 0.28, snow: 0.38, fog: 0.08, wind: 0.14 },
  alpine: { sum: 22, win: 0, rain: 0.26, snow: 0.3, fog: 0.12, wind: 0.06 },
  humid: { sum: 30, win: 3, rain: 0.26, snow: 0.06, fog: 0.04, wind: 0.08 },
  tropical: { sum: 31, win: 26, rain: 0.34, snow: 0, fog: 0.02, wind: 0.06 },
  subtropical: { sum: 29, win: 15, rain: 0.2, snow: 0, fog: 0.04, wind: 0.1 },
  highland: { sum: 21, win: 18, rain: 0.3, snow: 0, fog: 0.08, wind: 0.05 },
  arid: { sum: 41, win: 20, rain: 0.02, snow: 0, fog: 0.01, wind: 0.14 },
});

// ------------------------------------------------------------------------------------------------ real countries
// [shape, palette, font, clock style, clock format, abbreviation, position, badge, archetype, climate, latitude,
//  kick-off slots (most common first), pitch quality 0..1, artificial-turf share, overrides of the archetype]
const REAL = {
  TR: ['wedge', 'crimson', 'saira', 'box', 'mmss', 'upper3', 'left', 'lead', 'davul', 'mediterranean', 40, ['19:00', '20:00', '16:00', '13:30'], 0.72, 0, { whistle: 0.95, drums: 0.95 }],
  EN: ['stack', 'royal', 'manrope', 'plain', 'mmss', 'upper3', 'left', 'lead', 'koro', 'oceanic', 53, ['15:00', '12:30', '17:30', '20:00'], 0.95, 0, {}],
  ES: ['tab', 'sunset', 'outfit', 'under', 'mmss', 'upper3', 'centre', 'mid', 'islik', 'mediterranean', 40, ['21:00', '18:30', '16:15', '14:00'], 0.9, 0, {}],
  IT: ['ribbon', 'navy', 'barlow', 'chip', 'mmss', 'upper3', 'centre', 'lead', 'mesale', 'mediterranean', 42, ['20:45', '18:00', '15:00', '12:30'], 0.78, 0, { flares: 0.85 }],
  DE: ['slab', 'coal', 'barlow', 'box', 'mmss', 'upper3', 'left', 'lead', 'duvar', 'continental', 51, ['15:30', '18:30', '20:30', '17:30'], 0.93, 0, {}],
  FR: ['pill', 'violet', 'outfit', 'plain', 'mmss', 'upper3', 'left', 'lead', 'mesale', 'oceanic', 46, ['21:00', '17:00', '15:00', '13:00'], 0.84, 0, { drums: 0.75, flares: 0.7 }],
  PT: ['wedge', 'emerald', 'barlow', 'chip', 'mmss', 'upper3', 'left', 'lead', 'bayrak', 'mediterranean', 39, ['20:30', '18:00', '15:30'], 0.82, 0, { drums: 0.55, horns: 0.2 }],
  NL: ['slab', 'amber', 'manrope', 'box', 'mmss', 'upper3', 'left', 'lead', 'duvar', 'oceanic', 52, ['14:30', '16:45', '20:00', '12:15'], 0.88, 0.15, { horns: 0.2 }],
  BE: ['ribbon', 'gold', 'saira', 'box', 'mmss', 'upper3', 'left', 'lead', 'duvar', 'oceanic', 50.5, ['20:45', '18:15', '13:30', '16:00'], 0.84, 0.1, { chant: 1.15, flares: 0.35 }],
  SC: ['stack', 'ice', 'news', 'box', 'mmss', 'upper3', 'left', 'none', 'koro', 'oceanic', 56, ['15:00', '12:00', '19:45'], 0.78, 0.1, { noise: 1.15, chant: 1.3 }],
  AT: ['pill', 'crimson', 'barlow', 'chip', 'mmss', 'upper3', 'left', 'lead', 'duvar', 'alpine', 47.5, ['17:00', '14:30', '20:30'], 0.85, 0.05, { noise: 0.95, chant: 1.05 }],
  CH: ['glass', 'coal', 'manrope', 'chip', 'mmss', 'upper3', 'left', 'lead', 'sakin', 'alpine', 47, ['18:00', '16:30', '20:30', '14:15'], 0.88, 0.25, { flares: 0.5 }],
  DK: ['pill', 'rose', 'manrope', 'box', 'mmss', 'upper3', 'centre', 'lead', 'sakin', 'oceanic', 56, ['14:00', '16:00', '18:00', '19:00'], 0.84, 0.1, { clap: 0.75 }],
  SE: ['ribbon', 'ice', 'barlow', 'box', 'mmss', 'title', 'left', 'lead', 'mesale', 'nordic', 59, ['15:00', '17:30', '19:00'], 0.78, 0.35, { flares: 0.8, drums: 0.35 }],
  NO: ['glass', 'ice', 'outfit', 'plain', 'min', 'title', 'left', 'lead', 'sakin', 'nordic', 60, ['17:00', '19:15', '15:00'], 0.76, 0.5, {}],
  PL: ['wedge', 'coal', 'saira', 'box', 'mmss', 'upper3', 'left', 'lead', 'mesale', 'continental', 52, ['20:30', '18:00', '15:00', '12:30'], 0.8, 0.05, { chant: 1.4, clap: 0.8 }],
  CZ: ['slab', 'royal', 'saira', 'chip', 'mmss', 'upper3', 'left', 'lead', 'duvar', 'continental', 50, ['18:00', '15:00', '20:00'], 0.78, 0.05, { flares: 0.55 }],
  GR: ['tab', 'royal', 'saira', 'under', 'mmss', 'upper3', 'centre', 'mid', 'davul', 'mediterranean', 38, ['19:30', '21:00', '17:00'], 0.7, 0, { flares: 0.9, whistle: 1 }],
  RU: ['slab', 'crimson', 'manrope', 'box', 'mmss', 'upper3', 'left', 'lead', 'mesale', 'continental', 56, ['19:30', '17:00', '14:00'], 0.8, 0.15, { drums: 0.35 }],
  UA: ['glass', 'gold', 'saira', 'box', 'mmss', 'upper3', 'left', 'lead', 'mesale', 'continental', 49, ['18:00', '15:30', '20:30'], 0.74, 0.05, { flares: 0.75 }],
  RO: ['ribbon', 'amber', 'saira', 'chip', 'mmss', 'upper3', 'left', 'lead', 'davul', 'continental', 45, ['20:30', '18:00', '15:30'], 0.68, 0.05, { whistle: 0.7 }],
  RS: ['wedge', 'navy', 'barlow', 'box', 'mmss', 'upper3', 'left', 'lead', 'mesale', 'continental', 44, ['18:00', '20:00', '16:00'], 0.66, 0, { drums: 0.7, flares: 1, smoke: 1 }],
  HR: ['tab', 'crimson', 'outfit', 'under', 'mmss', 'upper3', 'centre', 'mid', 'mesale', 'mediterranean', 45, ['19:15', '17:00', '15:00'], 0.72, 0.05, { drums: 0.6 }],
  BR: ['pill', 'lime', 'saira', 'chip', 'min', 'upper3', 'centre', 'lead', 'bayrak', 'tropical', -20, ['16:00', '18:30', '21:30', '19:00'], 0.7, 0.05, {}],
  AR: ['wedge', 'sky', 'barlow', 'box', 'min', 'upper3', 'left', 'lead', 'bando', 'subtropical', -34, ['21:00', '19:00', '17:00'], 0.66, 0, {}],
  CO: ['tab', 'amber', 'saira', 'under', 'min', 'upper3', 'centre', 'mid', 'bando', 'highland', 5, ['20:00', '18:00', '15:30'], 0.68, 0, { flares: 0.35 }],
  MX: ['stack', 'emerald', 'outfit', 'chip', 'min', 'upper3', 'left', 'lead', 'bando', 'highland', 20, ['21:00', '19:00', '17:00', '12:00'], 0.78, 0.05, { horns: 0.9, flares: 0.3 }],
  US: ['stack', 'navy', 'manrope', 'plain', 'mmss', 'title', 'left', 'lead', 'aile', 'continental', 38, ['19:30', '16:30', '21:30'], 0.86, 0.3, { smoke: 0.6, flares: 0.2, clap: 0.7 }],
  JP: ['glass', 'sky', 'outfit', 'chip', 'mmss', 'upper3', 'centre', 'lead', 'aile', 'humid', 35, ['19:00', '14:00', '16:00', '18:00'], 0.9, 0.05, { horns: 0.5, chant: 1.2 }],
  KR: ['pill', 'royal', 'outfit', 'box', 'mmss', 'upper3', 'left', 'lead', 'aile', 'humid', 37, ['19:30', '14:00', '16:30'], 0.86, 0.05, { drums: 0.7 }],
  AU: ['ribbon', 'teal', 'manrope', 'plain', 'mmss', 'title', 'left', 'lead', 'koro', 'subtropical', -33, ['19:35', '17:00', '15:00'], 0.84, 0.05, { drums: 0.35, smoke: 0.2 }],
  SA: ['slab', 'emerald', 'saira', 'chip', 'mmss', 'upper3', 'centre', 'lead', 'davul', 'arid', 24, ['21:00', '20:30', '18:30'], 0.8, 0, { flares: 0.1, smoke: 0.05, whistle: 0.5 }],
};
/** Climate for countries without a hand-made profile (national-team venues, small leagues): by confederation. */
const CONF_CLIMATE = { EU: ['continental', 48], SA: ['subtropical', -25], NA: ['subtropical', 25], AS: ['humid', 30], AF: ['tropical', 5], OC: ['subtropical', -30] };
// a few more nations' climates (neutral venues, national teams)
const CLIM_EXTRA = { IS: ['nordic', 64], FI: ['nordic', 61], IE: ['oceanic', 53], WA: ['oceanic', 52], ND: ['oceanic', 54], HU: ['continental', 47], SK: ['continental', 48.5], SI: ['alpine', 46], BG: ['continental', 42.7], BA: ['continental', 44], AL: ['mediterranean', 41], MK: ['continental', 41.6], ME: ['mediterranean', 42.4], CY: ['mediterranean', 35], IL: ['mediterranean', 32], GE: ['continental', 41.7], AM: ['continental', 40], AZ: ['mediterranean', 40.4], KZ: ['continental', 51], QA: ['arid', 25], AE: ['arid', 24], EG: ['arid', 30], MA: ['mediterranean', 33], TN: ['mediterranean', 36], DZ: ['mediterranean', 36], NG: ['tropical', 9], GH: ['tropical', 6], SN: ['tropical', 14], CI: ['tropical', 6], CM: ['tropical', 4], ZA: ['subtropical', -29], UY: ['subtropical', -34], CL: ['mediterranean', -33], PE: ['highland', -12], EC: ['highland', -1], PY: ['subtropical', -25], VE: ['tropical', 8], CA: ['continental', 45], CR: ['tropical', 10], IR: ['arid', 35], CN: ['humid', 35], NZ: ['oceanic', -41] };

// competitions that have their own broadcast whatever the venue
const CONT_LOOK = {
  ASK: { shape: 'ribbon', pal: 'navy', font: 'news', clock: 'chip', clockFmt: 'mmss', pos: 'centre', badge: 'lead' },
  AK: { shape: 'tab', pal: 'coal', font: 'saira', clock: 'under', clockFmt: 'mmss', pos: 'centre', badge: 'mid' },
  AFK: { shape: 'pill', pal: 'teal', font: 'outfit', clock: 'chip', clockFmt: 'mmss', pos: 'centre', badge: 'lead' },
  ESC: { shape: 'slab', pal: 'gold', font: 'barlow', clock: 'box', clockFmt: 'mmss', pos: 'centre', badge: 'lead' },
};
const INTL_LOOK = { shape: 'stack', pal: 'gold', font: 'barlow', clock: 'box', clockFmt: 'mmss', pos: 'left', badge: 'lead' };

const SLOT_POOL = ['12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '20:45', '21:00', '21:30'];

// ------------------------------------------------------------------------------------------------ profile
/**
 * Broadcast profile of a competition at a venue country (pure, deterministic, JSON-safe).
 * @param {{country?:string, venueCountry?:string, key?:string, kind?:string, tier?:number, short?:string, name?:string,
 *   mode?:'real'|'virtual', seed?:number, countries?:string[], countryName?:string, conf?:string, cult?:string}} o
 *   `country` is the competition's country (null for continental), `venueCountry` the home club's (atmosphere and
 *   climate); `countries` the league countries of the world (virtual mode keeps their looks apart).
 */
export function broadcastFor(o) {
  o = o || {};
  const kind = o.kind || 'league'; const tier = Math.max(1, o.tier | 0 || 1);
  const comp = o.country ? String(o.country).toUpperCase() : null;
  const venue = String(o.venueCountry || comp || '').toUpperCase() || null;
  const virtual = o.mode === 'virtual'; const seed = (o.seed >>> 0) || 1;
  const key = String(o.key || (comp ? `${comp}${tier}` : kind));
  const base = cultureOf(venue, { virtual, seed, countries: o.countries, conf: o.conf });
  let look;
  if (kind === 'continental' || kind === 'supercontinental' || CONT_LOOK[key]) look = Object.assign({ abbr: 'upper3' }, CONT_LOOK[key] || CONT_LOOK.ASK);
  else if (['world', 'intl', 'euro', 'qual', 'friendly', 'tour'].includes(kind)) look = Object.assign({ abbr: 'upper3' }, INTL_LOOK, kind === 'friendly' ? { pal: 'teal' } : null);
  else {
    const home = comp && comp !== venue ? cultureOf(comp, { virtual, seed, countries: o.countries, conf: o.conf }) : base;
    look = Object.assign({}, home.look);
    if (kind === 'cup' || kind === 'supercup') { look.pal = cupPal(look.pal); look.badge = look.badge === 'none' ? 'lead' : look.badge; }
    else if (tier >= 2) {   // a lower division: the same channel's second production, a related but plainer bug
      look.shape = SHAPES[(SHAPES.indexOf(look.shape) + 2 + tier) % SHAPES.length]; look.clock = look.shape === 'tab' ? 'under' : look.clock === 'under' ? 'box' : look.clock;
      look.pos = 'left'; if (look.shape === 'tab') look.pos = 'centre'; look.live = false;
    }
  }
  if (look.shape !== 'tab' && look.clock === 'under') look.clock = 'box';
  look.goalWord = base.goalWord; if (look.live == null) look.live = tier === 1;
  const logo = { key, kind, tier, country: comp, short: o.short || null, name: o.name || null };
  return {
    v: 1, id: `${key}@${venue || '-'}${virtual ? `#${seed}` : ''}`, key, kind, tier, country: comp, venueCountry: venue, mode: virtual ? 'virtual' : 'real',
    look, logo, atmo: base.atmo, climate: base.climate, kickoffs: base.kickoffs, pitchQ: base.pitchQ, artificial: base.artificial, arch: base.arch,
    label: ARCH[base.arch].label, generated: !!base.generated,
  };
}
function cupPal(p) { return ({ crimson: 'gold', navy: 'gold', coal: 'gold', gold: 'navy', sky: 'navy', emerald: 'gold' })[p] || 'gold'; }

/** The country's culture: look, fan archetype + values, climate, kick-off slots, pitch (pure). */
function cultureOf(code, o) {
  const c = code || '';
  const R = REAL[c];
  const climOf = () => { if (R) return { type: R[9], lat: R[10] }; const x = CLIM_EXTRA[c] || CONF_CLIMATE[o.conf] || CONF_CLIMATE.EU; return { type: x[0], lat: x[1] }; };
  const climate = climOf(); climate.south = climate.lat < 0;
  const goalWord = ['BR', 'AR', 'CO', 'MX', 'PT', 'ES'].includes(c) ? 'GOOOL!' : ['TR', 'GR', 'RS', 'HR', 'RO', 'SA'].includes(c) ? 'GOL!' : 'Gol';
  if (R && !o.virtual) {
    const atmo = Object.assign({}, ARCH[R[8]], R[14]); delete atmo.label;
    for (const k of ATMO_KEYS) atmo[k] = r2(atmo[k]);
    return { look: { shape: R[0], pal: R[1], font: R[2], clock: R[3], clockFmt: R[4], abbr: R[5], pos: R[6], badge: R[7] }, arch: R[8], atmo, climate, kickoffs: R[11].slice(), pitchQ: R[12], artificial: R[13], goalWord, generated: false };
  }
  // generated: virtual worlds (seeded per world) and countries without a hand-made profile
  const seed = o.virtual ? o.seed : 7331;
  const list = (o.countries && o.countries.length ? o.countries.map((x) => String(x).toUpperCase()) : Object.keys(REAL)).slice().sort();
  let idx = list.indexOf(c); const r = rng(strHash(`${seed}|bc|${c}`));
  const pairs = shuffle(SHAPES.flatMap((s) => PAL_KEYS.map((p) => [s, p])), rng(strHash(`${seed}|pairs`)));
  if (idx < 0) idx = list.length + (strHash(c) % (pairs.length - list.length || 1));
  const [shape, pal] = pairs[idx % pairs.length];
  const archs = shuffle(ARCH_KEYS, rng(strHash(`${seed}|arch`)));
  const arch = archs[(idx + Math.floor(idx / archs.length)) % archs.length];
  const atmo = Object.assign({}, ARCH[arch]); delete atmo.label;
  for (const k of ATMO_KEYS) { const span = k === 'noise' ? 0.12 : k === 'chant' ? 0.25 : 0.3; atmo[k] = r2(clamp(atmo[k] + (r() - 0.5) * span * 2, k === 'noise' ? 0.8 : k === 'chant' ? 0.7 : 0, k === 'noise' ? 1.3 : k === 'chant' ? 1.5 : 1)); }
  const fk = Object.keys(FONTS); const font = fk[strHash(`${seed}|font|${c}`) % fk.length];
  const pos = shape === 'tab' ? 'centre' : r() < 0.3 ? 'centre' : 'left';
  const clock = shape === 'tab' ? 'under' : ['box', 'chip', 'plain'][Math.floor(r() * 3)];
  // kick-off habits: an evening anchor and two or three other slots
  const anchor = ['19:00', '19:30', '20:00', '20:30', '20:45', '21:00', '21:30'][Math.floor(r() * 7)];
  const rest = shuffle(SLOT_POOL.filter((s) => s !== anchor), r).slice(0, 2 + Math.floor(r() * 2));
  const early = r() < 0.5; const kickoffs = early ? [rest[0], anchor, ...rest.slice(1)] : [anchor, ...rest];
  const climT = CLIMATES[climate.type] || CLIMATES.continental;
  const artificial = r2(clamp((climT.snow > 0.2 ? 0.3 : 0.05) + (r() - 0.5) * 0.2, 0, 0.6));
  return { look: { shape, pal, font, clock, clockFmt: r() < 0.25 ? 'min' : 'mmss', abbr: r() < 0.2 ? 'title' : 'upper3', pos, badge: r() < 0.15 ? 'none' : shape === 'tab' ? 'mid' : 'lead' },
    arch, atmo, climate, kickoffs, pitchQ: r2(0.62 + r() * 0.3), artificial, goalWord: ['bando', 'bayrak'].includes(arch) ? 'GOOOL!' : ['davul', 'mesale'].includes(arch) ? 'GOL!' : 'Gol', generated: true };
}

// ------------------------------------------------------------------------------------------------ match conditions
const pad2 = (n) => String(n).padStart(2, '0');
/** Day length (h) and sunset (local clock, h) for a month at a latitude (rough, with summer time). Pure. */
export function sunsetAt(lat, month) {
  const m = lat < 0 ? ((month + 5) % 12) + 1 : month; const s = 0.5 - 0.5 * Math.cos((m - 1) / 12 * 2 * Math.PI);   // 0 midwinter … 1 midsummer
  const day = 12 + (s - 0.5) * 2 * Math.min(1, Math.abs(lat) / 60) * 5;
  return 12 + day / 2 + (Math.abs(lat) > 30 && s > 0.45 ? 0.6 : 0);
}
const WX_LABEL = { clear: 'Açık hava', cloudy: 'Bulutlu', rain: 'Yağmurlu', heavyRain: 'Sağanak yağış', snow: 'Kar yağışı', fog: 'Sisli', hot: 'Bunaltıcı sıcak', windy: 'Sert rüzgâr' };
const PITCH_LABEL = { pristine: 'Kusursuz zemin', good: 'İyi zemin', worn: 'Yıpranmış zemin', heavy: 'Ağır, su tutmuş zemin', hard: 'Kuru ve sert zemin', snow: 'Karla kaplı zemin', artificial: 'Suni çim' };
/**
 * Kick-off time, light, weather and pitch for one match (pure, deterministic from the fixture).
 * @param {any} B profile @param {{date?:string, seed?:number, fid?:any, pitch?:number, clubId?:any, tier?:number, kickoff?:string}} m
 *   pitch: the home ground's pitch quality (stadium.pitch, 1..20)
 * @returns {{kickoff:string, night:boolean, month:number, temp:number, weather:{kind:string, label:string}, pitch:{kind:string, label:string, q:number}}}
 */
export function matchConditions(B, m) {
  m = m || {};
  const P = B || broadcastFor({}); const r = rng(strHash(`${m.seed || 1}|cond|${m.fid != null ? m.fid : m.date || ''}`));
  const month = /^\d{4}-(\d{2})/.test(m.date || '') ? +m.date.slice(5, 7) : 10;
  const ks = P.kickoffs && P.kickoffs.length ? P.kickoffs : ['19:00'];
  let kickoff = m.kickoff; if (!kickoff) { const w = ks.map((_, i) => [0.45, 0.25, 0.18, 0.12, 0.08][i] || 0.06); let x = r() * w.reduce((a, b) => a + b, 0); let i = 0; while (i < ks.length - 1 && (x -= w[i]) > 0) i++; kickoff = ks[i]; }
  const hr = +kickoff.slice(0, 2) + (+kickoff.slice(3, 5) || 0) / 60; const lat = P.climate ? P.climate.lat : 45;
  const night = hr + 1.3 >= sunsetAt(lat, month) - 0.2;   // the second half under lights counts as a night match
  const C = CLIMATES[P.climate && P.climate.type] || CLIMATES.continental;
  const mm = lat < 0 ? ((month + 5) % 12) + 1 : month; const s = 0.5 - 0.5 * Math.cos((mm - 1) / 12 * 2 * Math.PI);
  const temp = Math.round(C.win + (C.sum - C.win) * s - (night ? 3 : 0) + (r() - 0.5) * 6);
  const wet = C.rain * (1.15 - s * 0.5); const x = r();
  let kind = 'clear';
  if (temp <= 1 && x < C.snow * 1.4) kind = 'snow';
  else if (x < wet) kind = x < wet * 0.28 ? 'heavyRain' : 'rain';
  else if (temp < 12 && x < wet + C.fog) kind = 'fog';
  else if (x < wet + C.fog + C.wind) kind = 'windy';
  else if (temp >= 31 && !night) kind = 'hot';
  else kind = r() < 0.45 + C.rain ? 'cloudy' : 'clear';
  // pitch: the ground's own quality, the country's standard, the division and today's weather
  const art = P.artificial > 0 && m.clubId != null && (strHash(`turf|${m.clubId}`) % 1000) / 1000 < P.artificial;
  const q = clamp(((m.pitch || 15) / 20) * 0.55 + (P.pitchQ || 0.8) * 0.45 - ((m.tier || P.tier || 1) - 1) * 0.06 - (mm >= 11 || mm <= 2 ? 0.05 : 0), 0, 1);
  const pk = art ? 'artificial' : kind === 'snow' ? 'snow' : kind === 'heavyRain' || (kind === 'rain' && q < 0.75) ? 'heavy' : (kind === 'hot' || (temp > 27 && C.rain < 0.2)) && q < 0.85 ? 'hard' : q >= 0.86 ? 'pristine' : q >= 0.7 ? 'good' : 'worn';
  return { kickoff, night, month, temp, weather: { kind, label: WX_LABEL[kind] }, pitch: { kind: pk, label: PITCH_LABEL[pk], q: r2(q) } };
}

// ------------------------------------------------------------------------------------------------ text
const FALLBACK = {
  arch: { davul: ['Tribünlerde davullar susmuyor.'], koro: ['Bütün stat aynı marşı söylüyor.'], mesale: ['Kale arkasında meşaleler yanıyor.'], islik: ['Rakip topu aldıkça ıslıklar yükseliyor.'],
    aile: ['Tribünler tempolu alkışla takımını destekliyor.'], bando: ['Trompetler ve davullar bir an bile susmuyor.'], bayrak: ['Tribünler bayrak denizine dönmüş.'], duvar: ['Ayakta duran tribün dev bir duvar gibi.'], sakin: ['Tribünler sakin, ama her atakta uğulduyor.'] },
  weather: { rain: ['Yağmur altında oynanıyor.'], heavyRain: ['Sağanak yağış zemini zorluyor.'], snow: ['Kar yağışı altında, turuncu topla oynanıyor.'], fog: ['Sis tribünleri yer yer gizliyor.'], hot: ['Bunaltıcı sıcak oyuncuları zorluyor.'], windy: ['Sert rüzgâr uzun topları savuruyor.'], cold: ['Dondurucu soğukta oynanıyor.'], clear: [], cloudy: [] },
  pitch: { heavy: ['Zemin ağır, top yer yer duruyor.'], hard: ['Kuru zeminde top hızlı akıyor.'], snow: ['Çizgiler kardan temizlendi.'], artificial: ['Maç suni çimde oynanıyor.'], worn: ['Zemin yıpranmış.'], pristine: [], good: [] },
};
const lib = () => { const S = globalThis.Script; return (S && S.data && S.data.broadcast) || FALLBACK; };
const pickOf = (a, n) => (a && a.length ? a[Math.abs(Math.floor(n)) % a.length] : '');
const VARS_RE = /\{[\^!]?([A-Za-zçğıöşüÇĞİÖŞÜ_]\w*)(?::[^}]*)?\}/g;
/** a line whose variables are all known (so no "{stadyum} dolu" without a stadium) */
const pickT = (a, n, vars) => { const ok = (a || []).filter((t) => { for (const m of String(t).matchAll(VARS_RE)) if (vars[m[1]] == null || vars[m[1]] === '') return false; return true; }); return pickOf(ok, n); };
function fillT(t, ctx) { const S = globalThis.Script; if (!t) return ''; if (S && S.fill) return S.fill(t, ctx || {}, rng(strHash(t + JSON.stringify(ctx || {})))); return String(t).replace(/\{[^}]*\}/g, ''); }

/**
 * One Turkish flavour line for a moment of the match, or '' (English UI: always '').
 * @param {'kickoff'|'ht'|'start2'|'ft'|'ambient'|'derby'} moment @param {any} B profile @param {any} C conditions
 * @param {{seed?:number, kulup?:string, rakip?:string, sehir?:string, derby?:boolean}} [ctx]
 */
export function flavourLine(moment, B, C, ctx = {}) {
  if (!B || globalThis.MJ_LANG === 'en') return '';
  const L = lib(); const n = (ctx.seed || 0) + strHash(moment + B.id);
  const A = (L.arch && L.arch[B.arch]) || {}; const vars = Object.assign({ derece: C ? `${C.temp}°C` : '', saat: C ? C.kickoff : '' }, ctx);
  if (moment === 'derby') return fillT(pickT(L.derby, n, vars), vars);
  if (moment === 'kickoff') {
    if (ctx.derby && L.derby && n % 2 === 0) { const d = pickT(L.derby, n, vars); if (d) return fillT(d, vars); }
    return fillT(pickT(A.kickoff || A.ambient || (FALLBACK.arch[B.arch] || []), n, vars), vars);
  }
  if (moment === 'ht' || moment === 'start2') {
    const w = C && C.weather ? C.weather.kind : 'clear'; const cold = C && C.temp <= 2 && w !== 'snow' ? 'cold' : w;
    const pool = (L.weather && L.weather[cold] && L.weather[cold].length ? L.weather[cold] : null) || (C && L.pitch && L.pitch[C.pitch.kind]) || A.ambient;
    return fillT(pickT(moment === 'ht' ? pool : (A.ambient || pool), n, vars), vars);
  }
  if (moment === 'ft') return fillT(pickT(A.ft || A.ambient, n, vars), vars);
  return fillT(pickT(A.ambient, n, vars), vars);
}
/**
 * Pre-match lines for the intro card and the pre-match screen: [conditions line, atmosphere sentence].
 * @param {any} B @param {any} C @param {{seed?:number, kulup?:string, rakip?:string, sehir?:string, stadyum?:string, derby?:boolean}} [ctx]
 */
export function introLines(B, C, ctx = {}) {
  if (!B) return [];
  const en = globalThis.MJ_LANG === 'en';
  const cond = C ? [en ? `Kick-off ${C.kickoff}` : `Başlama ${C.kickoff}`, `${C.temp}°C`, en ? null : C.weather.label.toLocaleLowerCase('tr'), en ? null : C.pitch.label.toLocaleLowerCase('tr')].filter(Boolean).join(' · ') : '';
  if (en) return [cond];
  const L = lib(); const n = (ctx.seed || 0) + strHash('intro' + B.id);
  const vars = Object.assign({ derece: C ? `${C.temp}°C` : '', saat: C ? C.kickoff : '' }, ctx);
  const tpl = pickT((L.intro && L.intro[B.arch]) || null, n, vars);
  const say = tpl ? fillT(tpl, vars) : flavourLine('kickoff', B, C, ctx);
  return [cond, say].filter(Boolean);
}

// ------------------------------------------------------------------------------------------------ look helpers (pure)
/** Readable ink (#111 or #fff) on a colour. */
export function inkOn(hex) {
  const c = String(hex || '#777777').replace('#', ''); const v = (c.length === 3 ? c.split('').map((x) => x + x) : c.match(/../g) || ['77', '77', '77']).map((x) => parseInt(x, 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; return L > 0.36 ? '#111418' : '#FFFFFF';
}
/** Team label in the bug by the broadcast's style ('upper3' → GAL, 'title' → short name, max 11 letters). */
export function teamLabel(T, style, abbr) {
  if (style === 'title') { const s = String((T && (T.short || T.name)) || abbr || ''); return s.length > 11 ? s.slice(0, 10).trim() + '.' : s; }
  return abbr;
}
/** Clock text by the broadcast's format: 'min' shows the running minute ("23'"), 'mmss' keeps "22:14". */
export function clockFor(fmt, mmss, minLabel) {
  if (fmt !== 'min' || String(mmss).includes('+')) return mmss;
  const m = /^(\d+):/.exec(String(mmss)); return m ? `${Math.min(120, +m[1] + 1)}'` : mmss;
}
/** CSS custom properties of a profile (for the .mx root and the HUD). */
export function cssVars(B, kits) {
  const P = PALETTES[B && B.look && B.look.pal] || PALETTES.coal; const F = FONTS[B && B.look && B.look.font] || FONTS.sofia;
  const v = { '--bc-bg': P.bg, '--bc-panel': P.panel, '--bc-ink': P.ink, '--bc-mu': P.mu, '--bc-acc': P.acc, '--bc-acc-ink': P.accInk, '--bc-b1': P.band[0], '--bc-b2': P.band[1], '--bc-b3': P.band[2],
    '--bc-fd': `${F[0]},"Sofia Sans Extra Condensed",sans-serif`, '--bc-f': `${F[1]},"Sofia Sans",sans-serif` };
  if (kits) kits.forEach((c, i) => { if (c) { v[`--bc-k${i}`] = c; v[`--bc-k${i}i`] = inkOn(c); } });
  return v;
}

// ------------------------------------------------------------------------------------------------ active match
let ACTIVE = null;
/** The profile and conditions of the match on screen (set by the HUD at mount; null when none). */
export function setActive(B, C) { ACTIVE = B ? { B, C: C || null } : null; return ACTIVE; }
export function activeBroadcast() { return ACTIVE ? ACTIVE.B : null; }
export function activeConditions() { return ACTIVE ? ACTIVE.C : null; }
/** Clear the active profile, only if it is still `B` (a newer match keeps its own). */
export function clearActive(B) { if (!B || (ACTIVE && ACTIVE.B === B)) ACTIVE = null; }

/**
 * Everything the live match needs, from a world and a fixture (pure on W). Used by the game port's matchSetup.
 * @returns {{broadcast:any, conditions:any}|null}
 */
export function forFixture(W, f) {
  try {
    if (!W || !f) return null;
    const cp = W.comps && W.comps[f.compId]; const home = W.clubs && W.clubs[f.home];
    const venueC = (f.venue && f.venue.country) || (home && home.country) || (cp && cp.country) || null;
    const countries = Object.values(W.countries || {}).filter((c) => c && c.leagues && c.leagues.length).map((c) => c.code);
    const VC = W.countries && venueC ? W.countries[venueC] : null;
    const B = broadcastFor({ country: cp ? cp.country : venueC, venueCountry: venueC, key: cp && cp.key, kind: cp ? cp.kind : 'league', tier: cp ? cp.tier : 1, short: cp && cp.short, name: cp && cp.name,
      mode: W.mode, seed: W.seed, countries, conf: VC && VC.conf });
    const C = matchConditions(B, { date: f.date, seed: W.seed, fid: f.id, pitch: home && home.stadium ? home.stadium.pitch : 15, clubId: f.neutral ? `n${f.id}` : f.home, tier: cp ? cp.tier : 1 });
    return { broadcast: B, conditions: C };
  } catch (e) { return null; }
}

/** Diversity of a set of profiles (tests, tuning): distinct looks / atmosphere vectors over the count. */
export function diversity(list) {
  const looks = new Set(list.map((B) => `${B.look.shape}|${B.look.pal}`)); const full = new Set(list.map((B) => `${B.look.shape}|${B.look.pal}|${B.look.font}`));
  const atmo = new Set(list.map((B) => ATMO_KEYS.map((k) => Math.round(B.atmo[k] * 10)).join(',')));
  return { n: list.length, looks: looks.size, lookFonts: full.size, atmo: atmo.size, shapes: new Set(list.map((B) => B.look.shape)).size, archs: new Set(list.map((B) => B.arch)).size };
}
export const REAL_CODES = Object.freeze(Object.keys(REAL));

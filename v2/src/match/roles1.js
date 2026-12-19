// Legacy formations, slots, roles and duties for Menajer 26 (re-exported by roles.js together with the IP/OOP role model in roles2.js).
// A formation is a list of slots. Each slot has a base shape position:
//   d: depth 0 (defensive line) .. 1 (front line), l: lateral -1 (left) .. +1 (right)
// and a position group used for role lists and player suitability.

/** @typedef {{slot:string,d:number,l:number,g:string}} SlotDef */

const S = (slot, d, l, g) => ({ slot, d, l, g });
/** @type {Record<string, SlotDef[]>} */
export const FORMATIONS = {
  '4-4-2': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('ML', 0.5, -0.84, 'WM'), S('MCL', 0.47, -0.27, 'CM'), S('MCR', 0.47, 0.27, 'CM'), S('MR', 0.5, 0.84, 'WM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '4-3-3': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('DM', 0.28, 0, 'DM'), S('MCL', 0.55, -0.42, 'CM'), S('MCR', 0.55, 0.42, 'CM'), S('AML', 0.93, -0.82, 'W'), S('ST', 1, 0, 'ST'), S('AMR', 0.93, 0.82, 'W')],
  '4-2-3-1': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('DML', 0.3, -0.25, 'DM'), S('DMR', 0.3, 0.25, 'DM'), S('AML', 0.74, -0.8, 'W'), S('AMC', 0.72, 0, 'AM'), S('AMR', 0.74, 0.8, 'W'), S('ST', 1, 0, 'ST')],
  '4-1-4-1': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('DM', 0.26, 0, 'DM'), S('ML', 0.58, -0.84, 'WM'), S('MCL', 0.56, -0.3, 'CM'), S('MCR', 0.56, 0.3, 'CM'), S('MR', 0.58, 0.84, 'WM'), S('ST', 1, 0, 'ST')],
  '4-4-1-1': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('ML', 0.5, -0.84, 'WM'), S('MCL', 0.45, -0.27, 'CM'), S('MCR', 0.45, 0.27, 'CM'), S('MR', 0.5, 0.84, 'WM'), S('AMC', 0.8, 0, 'AM'), S('ST', 1, 0, 'ST')],
  '4-3-1-2': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('DM', 0.28, 0, 'DM'), S('MCL', 0.5, -0.5, 'CM'), S('MCR', 0.5, 0.5, 'CM'), S('AMC', 0.76, 0, 'AM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '3-5-2': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'),
    S('WBL', 0.45, -0.94, 'WB'), S('DM', 0.3, 0, 'DM'), S('MCL', 0.55, -0.38, 'CM'), S('MCR', 0.55, 0.38, 'CM'), S('WBR', 0.45, 0.94, 'WB'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '3-4-3': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'),
    S('WBL', 0.45, -0.94, 'WB'), S('MCL', 0.45, -0.25, 'CM'), S('MCR', 0.45, 0.25, 'CM'), S('WBR', 0.45, 0.94, 'WB'), S('AML', 0.92, -0.68, 'W'), S('ST', 1, 0, 'ST'), S('AMR', 0.92, 0.68, 'W')],
  '3-4-2-1': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'),
    S('WBL', 0.45, -0.94, 'WB'), S('MCL', 0.42, -0.25, 'CM'), S('MCR', 0.42, 0.25, 'CM'), S('WBR', 0.45, 0.94, 'WB'), S('AML', 0.8, -0.38, 'AM'), S('AMR', 0.8, 0.38, 'AM'), S('ST', 1, 0, 'ST')],
  '5-3-2': [S('GK', -1, 0, 'GK'), S('WBL', 0.12, -0.94, 'WB'), S('DCL', 0, -0.48, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.48, 'CB'), S('WBR', 0.12, 0.94, 'WB'),
    S('MCL', 0.48, -0.45, 'CM'), S('MC', 0.43, 0, 'CM'), S('MCR', 0.48, 0.45, 'CM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '5-4-1': [S('GK', -1, 0, 'GK'), S('WBL', 0.1, -0.94, 'WB'), S('DCL', 0, -0.48, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.48, 'CB'), S('WBR', 0.1, 0.94, 'WB'),
    S('ML', 0.5, -0.82, 'WM'), S('MCL', 0.45, -0.27, 'CM'), S('MCR', 0.45, 0.27, 'CM'), S('MR', 0.5, 0.82, 'WM'), S('ST', 1, 0, 'ST')],

  // more shapes (dizilişler galerisi)
  '4-5-1': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('ML', 0.52, -0.84, 'WM'), S('MCL', 0.5, -0.4, 'CM'), S('MC', 0.4, 0, 'CM'), S('MCR', 0.5, 0.4, 'CM'), S('MR', 0.52, 0.84, 'WM'), S('ST', 1, 0, 'ST')],
  '4-2-4': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('MCL', 0.42, -0.25, 'CM'), S('MCR', 0.42, 0.25, 'CM'), S('AML', 0.92, -0.8, 'W'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST'), S('AMR', 0.92, 0.8, 'W')],
  '4-3-2-1': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('MCL', 0.46, -0.45, 'CM'), S('MC', 0.4, 0, 'CM'), S('MCR', 0.46, 0.45, 'CM'), S('AML', 0.8, -0.35, 'AM'), S('AMR', 0.8, 0.35, 'AM'), S('ST', 1, 0, 'ST')],
  '4-1-3-2': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('DM', 0.27, 0, 'DM'), S('ML', 0.56, -0.84, 'WM'), S('MC', 0.52, 0, 'CM'), S('MR', 0.56, 0.84, 'WM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '4-2-3-1 geniş': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'),
    S('DML', 0.3, -0.25, 'DM'), S('DMR', 0.3, 0.25, 'DM'), S('ML', 0.55, -0.84, 'WM'), S('AMC', 0.74, 0, 'AM'), S('MR', 0.55, 0.84, 'WM'), S('ST', 1, 0, 'ST')],
  '3-4-1-2': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'),
    S('WBL', 0.45, -0.94, 'WB'), S('MCL', 0.42, -0.25, 'CM'), S('MCR', 0.42, 0.25, 'CM'), S('WBR', 0.45, 0.94, 'WB'), S('AMC', 0.76, 0, 'AM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '3-1-4-2': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'),
    S('DM', 0.27, 0, 'DM'), S('WBL', 0.5, -0.94, 'WB'), S('MCL', 0.52, -0.33, 'CM'), S('MCR', 0.52, 0.33, 'CM'), S('WBR', 0.5, 0.94, 'WB'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '3-5-1-1': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'),
    S('WBL', 0.45, -0.94, 'WB'), S('DM', 0.3, 0, 'DM'), S('MCL', 0.52, -0.38, 'CM'), S('MCR', 0.52, 0.38, 'CM'), S('WBR', 0.45, 0.94, 'WB'), S('AMC', 0.78, 0, 'AM'), S('ST', 1, 0, 'ST')],
  '5-2-3': [S('GK', -1, 0, 'GK'), S('WBL', 0.12, -0.94, 'WB'), S('DCL', 0, -0.48, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.48, 'CB'), S('WBR', 0.12, 0.94, 'WB'),
    S('MCL', 0.42, -0.25, 'CM'), S('MCR', 0.42, 0.25, 'CM'), S('AML', 0.9, -0.7, 'W'), S('ST', 1, 0, 'ST'), S('AMR', 0.9, 0.7, 'W')],
  '5-2-1-2': [S('GK', -1, 0, 'GK'), S('WBL', 0.12, -0.94, 'WB'), S('DCL', 0, -0.48, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.48, 'CB'), S('WBR', 0.12, 0.94, 'WB'),
    S('MCL', 0.42, -0.28, 'CM'), S('MCR', 0.42, 0.28, 'CM'), S('AMC', 0.76, 0, 'AM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
  '5-4-1 elmas': [S('GK', -1, 0, 'GK'), S('WBL', 0.12, -0.94, 'WB'), S('DCL', 0, -0.48, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.48, 'CB'), S('WBR', 0.12, 0.94, 'WB'),
    S('DM', 0.28, 0, 'DM'), S('MCL', 0.48, -0.4, 'CM'), S('MCR', 0.48, 0.4, 'CM'), S('AMC', 0.74, 0, 'AM'), S('ST', 1, 0, 'ST')],
};
export const FORMATION_IDS = Object.keys(FORMATIONS);

/**
 * Role parameter set. All multipliers default to 1, offsets to 0.
 * push: extra forward offset in possession (m); width: -1 narrow .. +1 touchline;
 * run: runs in behind 0..1; shoot/dribble/cross/risk/press: tendency multipliers;
 * hold: hold-up play 0..1; drop: drops deep to link (m); rest: stays back for rest-defence 0..1;
 * aerial: preferred target for crosses/long balls; track: tracks runners when defending 0..1;
 * overlap: overlapping/underlap runs 0..1 (positive overlap, negative underlap).
 * @typedef {{id:string,name:string,g:string[],duties:string[],push?:number,width?:number,run?:number,shoot?:number,dribble?:number,cross?:number,risk?:number,press?:number,hold?:number,drop?:number,rest?:number,aerial?:number,track?:number,overlap?:number,keeper?:number,playmaker?:number,roam?:number,inside?:number}} RoleDef
 */
/** @type {Record<string, RoleDef>} */
export const ROLES = {
  gk: { id: 'gk', name: 'Kaleci', g: ['GK'], duties: ['de'], keeper: 0 },
  sk: { id: 'sk', name: 'Libero kaleci', g: ['GK'], duties: ['de', 'su'], keeper: 1 },
  cd: { id: 'cd', name: 'Stoper', g: ['CB'], duties: ['de', 'st', 'co'], rest: 1, track: 0.8 },
  bpd: { id: 'bpd', name: 'Oyun kurucu stoper', g: ['CB'], duties: ['de', 'st', 'co'], rest: 1, risk: 1.35, track: 0.7, playmaker: 0.5 },
  ncb: { id: 'ncb', name: 'Klasik stoper', g: ['CB'], duties: ['de', 'st'], rest: 1, risk: 0.6, dribble: 0.4, track: 0.9 },
  fb: { id: 'fb', name: 'Bek', g: ['FB'], duties: ['de', 'su', 'at'], push: 6, width: 0.9, cross: 1, overlap: 0.4, track: 0.7 },
  wb: { id: 'wb', name: 'Kanat bek', g: ['FB', 'WB'], duties: ['de', 'su', 'at'], push: 14, width: 1, cross: 1.3, overlap: 0.75, dribble: 1.15, track: 0.6 },
  ifb: { id: 'ifb', name: 'İçe kat eden bek', g: ['FB'], duties: ['de'], push: 4, width: -0.5, inside: 1, risk: 1.1, cross: 0.4, track: 0.7, rest: 0.6 },
  nfb: { id: 'nfb', name: 'Defansif bek', g: ['FB'], duties: ['de'], push: -2, width: 0.6, cross: 0.6, dribble: 0.5, risk: 0.7, track: 1, rest: 0.8 },
  cwb: { id: 'cwb', name: 'Komple kanat bek', g: ['WB'], duties: ['su', 'at'], push: 20, width: 1, cross: 1.5, overlap: 0.9, dribble: 1.3, track: 0.4 },
  anc: { id: 'anc', name: 'Çapa', g: ['DM'], duties: ['de'], push: -4, rest: 1, risk: 0.75, dribble: 0.5, track: 0.8, press: 0.8 },
  dlp: { id: 'dlp', name: 'Derin oyun kurucu', g: ['DM', 'CM'], duties: ['de', 'su'], push: -2, risk: 1.35, playmaker: 1, dribble: 0.7, rest: 0.6 },
  bwm: { id: 'bwm', name: 'Top kapıcı orta saha', g: ['DM', 'CM'], duties: ['de', 'su'], press: 1.5, track: 0.8, risk: 0.8, roam: 0.4 },
  reg: { id: 'reg', name: 'Derin oyun kurucu', g: ['DM'], duties: ['su'], push: 2, risk: 1.5, playmaker: 1, roam: 0.5, shoot: 1.1 },
  cm: { id: 'cm', name: 'Merkez orta saha', g: ['CM'], duties: ['de', 'su', 'at'] },
  b2b: { id: 'b2b', name: 'İki yönlü orta saha', g: ['CM'], duties: ['su'], push: 5, run: 0.3, shoot: 1.2, press: 1.2, track: 0.5 },
  ap: { id: 'ap', name: 'İleri oyun kurucu', g: ['CM', 'AM', 'W'], duties: ['su', 'at'], push: 4, risk: 1.45, playmaker: 1, dribble: 1.15, roam: 0.5, press: 0.8 },
  mez: { id: 'mez', name: 'Mezzala', g: ['CM'], duties: ['su', 'at'], push: 8, width: 0.45, run: 0.4, dribble: 1.25, shoot: 1.2, press: 0.9 },
  car: { id: 'car', name: 'Carrilero', g: ['CM'], duties: ['su'], width: 0.3, risk: 0.85, track: 0.7, press: 1.1 },
  wm: { id: 'wm', name: 'Kanat orta saha', g: ['WM'], duties: ['de', 'su', 'at'], width: 0.85, cross: 1.2, track: 0.6 },
  w: { id: 'w', name: 'Açık kanat', g: ['WM', 'W'], duties: ['su', 'at'], width: 1, cross: 1.5, dribble: 1.35, run: 0.25, press: 0.85 },
  dw: { id: 'dw', name: 'Defansif kanat', g: ['WM', 'W'], duties: ['de', 'su'], width: 0.8, cross: 1.1, press: 1.3, track: 1 },
  wp: { id: 'wp', name: 'Kanat oyun kurucu', g: ['WM', 'W'], duties: ['su', 'at'], width: 0.35, risk: 1.3, playmaker: 0.8, dribble: 1.1, roam: 0.4 },
  if: { id: 'if', name: 'Ters ayaklı forvet', g: ['W', 'WM'], duties: ['su', 'at'], width: 0.3, inside: 1, run: 0.6, shoot: 1.45, dribble: 1.3, cross: 0.45, press: 0.9 },
  iw: { id: 'iw', name: 'Ters kanat', g: ['W', 'WM'], duties: ['su', 'at'], width: 0.6, inside: 0.6, dribble: 1.25, cross: 0.8, risk: 1.2, shoot: 1.15 },
  am: { id: 'am', name: 'Ofansif orta saha', g: ['AM'], duties: ['su', 'at'], push: 2, shoot: 1.2, risk: 1.15, run: 0.25 },
  ss: { id: 'ss', name: 'Gölge forvet', g: ['AM'], duties: ['at'], push: 9, run: 0.75, shoot: 1.45, press: 1.1 },
  trq: { id: 'trq', name: 'Serbest rol', g: ['AM'], duties: ['at'], roam: 1, risk: 1.5, playmaker: 1, dribble: 1.3, press: 0.4, track: 0.1 },
  af: { id: 'af', name: 'İleri forvet', g: ['ST'], duties: ['at'], run: 0.9, shoot: 1.25, press: 0.9, track: 0.15 },
  p: { id: 'p', name: 'Fırsatçı golcü', g: ['ST'], duties: ['at'], run: 0.8, shoot: 1.45, dribble: 0.6, risk: 0.7, press: 0.6, track: 0.05 },
  tm: { id: 'tm', name: 'Hedef santrfor', g: ['ST'], duties: ['su', 'at'], hold: 1, aerial: 1, run: 0.15, dribble: 0.6, press: 0.8 },
  f9: { id: 'f9', name: 'Sahte 9', g: ['ST'], duties: ['su'], drop: 12, risk: 1.35, playmaker: 0.8, dribble: 1.2, run: 0.15, roam: 0.6 },
  pf: { id: 'pf', name: 'Önde basan forvet', g: ['ST'], duties: ['de', 'su', 'at'], press: 1.7, run: 0.5, track: 0.3 },
  cf: { id: 'cf', name: 'Komple forvet', g: ['ST'], duties: ['su', 'at'], hold: 0.5, aerial: 0.5, run: 0.5, shoot: 1.25, dribble: 1.1, roam: 0.3 },
  dlf: { id: 'dlf', name: 'Geri çekilen forvet', g: ['ST'], duties: ['su', 'at'], drop: 7, hold: 0.6, risk: 1.2, run: 0.2, playmaker: 0.5 },
};

/** Default role/duty per position group. */
export const DEFAULT_ROLE = { GK: ['gk', 'de'], CB: ['cd', 'de'], FB: ['fb', 'su'], WB: ['wb', 'su'], DM: ['anc', 'de'], CM: ['cm', 'su'], WM: ['wm', 'su'], W: ['w', 'at'], AM: ['am', 'at'], ST: ['af', 'at'] };

/** Duty modifiers: forward push (m), run, rest-defence. */
export const DUTY = { de: { push: -5, run: -0.25, rest: 0.4, track: 0.25 }, su: { push: 0, run: 0, rest: 0, track: 0 }, at: { push: 6, run: 0.25, rest: -0.35, track: -0.2 }, st: { push: 0, run: 0, rest: 0, track: 0.3 }, co: { push: -2, run: 0, rest: 0.4, track: -0.2 } };

/** World position codes → suitable slot groups (1 natural, ~0.7 adjacent). */
export const POS_GROUP = { GK: { GK: 1 }, DC: { CB: 1, DM: 0.6, FB: 0.45 }, DL: { FB: 1, WB: 0.85, CB: 0.5, WM: 0.55 }, DR: { FB: 1, WB: 0.85, CB: 0.5, WM: 0.55 },
  WBL: { WB: 1, FB: 0.85, WM: 0.75 }, WBR: { WB: 1, FB: 0.85, WM: 0.75 }, DM: { DM: 1, CM: 0.85, CB: 0.55 }, MC: { CM: 1, DM: 0.8, AM: 0.75 },
  ML: { WM: 1, W: 0.8, WB: 0.6, CM: 0.55 }, MR: { WM: 1, W: 0.8, WB: 0.6, CM: 0.55 }, AMC: { AM: 1, CM: 0.75, ST: 0.6, W: 0.6 },
  AML: { W: 1, WM: 0.85, AM: 0.6, ST: 0.55 }, AMR: { W: 1, WM: 0.85, AM: 0.6, ST: 0.55 }, ST: { ST: 1, AM: 0.6, W: 0.55 } };

/** Side preference of a slot (-1 left, 0 centre, 1 right). */
export const slotSide = (slot) => (/L$|^DL|^ML|^AML|^WBL/.test(slot) && slot !== 'DCL' ? -1 : /R$|^DR|^MR|^AMR|^WBR/.test(slot) && slot !== 'DCR' ? 1 : 0);

/**
 * Suitability 0..1 of a player (world pos codes) for a slot group.
 * @param {string[]} pos
 * @param {string} g
 */
export function posFit(pos, g) {
  let best = 0.25;
  for (const p of pos || []) { const v = POS_GROUP[p]?.[g] || 0; if (v > best) best = v; }
  if (g === 'GK') return (pos || []).includes('GK') ? 1 : 0.05;
  if ((pos || []).includes('GK')) return 0.05;
  return best;
}

/** Key attributes per role for role-rating (weights). */
export const KEY = {
  GK: { ref: 3, han: 2, one: 2, aer: 1.5, cmd: 1, kic: 1, pos: 1, com: 0.5, cmp: 0.5 },
  CB: { tck: 2, mar: 2, hea: 2, pos: 2, jum: 1.5, str: 1.5, ant: 1, cmp: 1, pac: 1, dec: 0.5, con: 1 },
  FB: { tck: 1.5, mar: 1.5, pos: 1.5, pac: 1.5, sta: 1.2, cro: 1, wor: 1, pas: 0.8, ant: 0.8, acc: 1 },
  WB: { pac: 1.5, sta: 1.5, cro: 1.5, wor: 1.2, tck: 1, dri: 1, acc: 1.2, otb: 0.8, mar: 0.8, pas: 0.8 },
  DM: { tck: 1.5, pos: 2, ant: 1.5, pas: 1.5, dec: 1.2, mar: 1, wor: 1, tea: 1, cmp: 1, sta: 0.8, str: 0.7 },
  CM: { pas: 2, dec: 1.5, fir: 1.2, tec: 1.2, vis: 1.2, wor: 1, sta: 1, cmp: 1, otb: 0.8, tck: 0.8, tea: 0.8 },
  WM: { cro: 1.5, pas: 1.2, sta: 1.2, wor: 1.2, dri: 1.2, pac: 1.2, tec: 1, dec: 0.8, otb: 0.8, acc: 1 },
  W: { dri: 2, pac: 1.8, acc: 1.8, cro: 1.2, tec: 1.2, fla: 1, agi: 1.2, otb: 1, fir: 1, fin: 0.6 },
  AM: { pas: 1.5, vis: 1.8, tec: 1.5, fir: 1.2, dri: 1.2, dec: 1.2, fla: 1, otb: 1, lon: 0.8, fin: 0.8, cmp: 0.8 },
  ST: { fin: 2.5, otb: 1.8, cmp: 1.5, fir: 1.2, ant: 1.2, pac: 1.2, acc: 1.2, hea: 1, dri: 0.8, str: 0.8, tec: 0.6 },
};
/** Role-specific extra weights layered on top of the group profile. */
const ROLE_KEY = { tm: { hea: 2, str: 2, jum: 1.5, bra: 1 }, p: { fin: 1, ant: 1, cmp: 0.5 }, f9: { pas: 1.5, vis: 1.5, dri: 1, tec: 1 }, pf: { wor: 2, sta: 1.5, agg: 1, ant: 0.5 },
  bpd: { pas: 1.5, cmp: 1, vis: 0.6, fir: 0.6 }, dlp: { pas: 1.5, vis: 1.5, tec: 1, cmp: 1 }, reg: { pas: 2, vis: 2, fla: 1 }, bwm: { tck: 1.5, agg: 1, wor: 1, sta: 1 },
  if: { fin: 1.5, dri: 0.5, otb: 0.5 }, ap: { vis: 1.5, pas: 1, tec: 1 }, b2b: { sta: 1.5, wor: 1, otb: 0.6 }, sk: { one: 1.5, kic: 1, pas: 1, acc: 0.6 } };

/**
 * Role rating 0..20 of a player for a slot group and role (position fit included).
 * @param {{at:Record<string,number>,pos:string[]}} pl
 * @param {string} g slot group
 * @param {string} [roleId]
 */
export function roleRating(pl, g, roleId) {
  const w = { ...KEY[g] }; const rk = ROLE_KEY[roleId] || {};
  for (const k in rk) w[k] = (w[k] || 0) + rk[k];
  let s = 0, n = 0;
  for (const k in w) { if (!w[k]) continue; s += (pl.at[k] ?? 10) * w[k]; n += w[k]; }
  const base = n ? s / n : 10;
  const fit = posFit(pl.pos, g);
  return base * (0.55 + 0.45 * fit);
}

/** Resolve the effective role params for a role + duty, merged with duty modifiers. */
export function roleParams(roleId, duty) {
  const r = ROLES[roleId] || ROLES.cm;
  const d = DUTY[duty] || DUTY.su;
  return {
    id: r.id, push: (r.push || 0) + d.push, width: r.width ?? 0, run: Math.max(0, (r.run || 0) + d.run), shoot: r.shoot ?? 1, dribble: r.dribble ?? 1,
    cross: r.cross ?? 1, risk: r.risk ?? 1, press: r.press ?? 1, hold: r.hold || 0, drop: r.drop || 0, rest: Math.max(0, Math.min(1, (r.rest || 0) + d.rest)),
    aerial: r.aerial || 0, track: Math.max(0, Math.min(1, (r.track ?? 0.5) + d.track)), overlap: r.overlap || 0, keeper: r.keeper || 0, playmaker: r.playmaker || 0,
    roam: r.roam || 0, inside: r.inside || 0,
  };
}

/**
 * Shared generation pieces for both world modes (T1): players (attributes from a target CA, hidden attributes,
 * personality, traits, positions, feet, faces), contracts & wages, people (managers, every staff role, chairmen, agents),
 * club identity (crest/kit params), finances, facilities, board and fans.
 * @module world/gen-common
 */
import { appearanceOf } from './appearance.js';
import { ATTRS, ATTR_GK, HIDDEN, POSITIONS, createPlayer, createPerson, createContract, STAFF_ATTRS } from './schema.js';
import { POS_WEIGHTS, fitAttributes, computeCA, levelOfCA } from './ability.js';
import { nextId } from '../core/ids.js';
import { clamp } from '../core/util.js';
import { makeName } from './names.js';
import { marketValue, wageFor, derivePA } from './valuation.js';

export const START_DATE = '2026-07-01';

// ------------------------------------------------------------------------------------------ positions
/** db position → our codes */
export const DB_POS = { GK: 'GK', CB: 'DC', LB: 'DL', RB: 'DR', DM: 'DM', CM: 'MC', AM: 'AMC', LW: 'AML', RW: 'AMR', LM: 'ML', RM: 'MR', ST: 'ST', SS: 'ST' };

/** Secondary position options: [pos, probability, minR, maxR] */
const SECONDARY = {
  GK: [],
  DC: [['DM', .3, 9, 17], ['DR', .18, 9, 16], ['DL', .12, 9, 16]],
  DL: [['WBL', .85, 15, 20], ['ML', .35, 10, 17], ['DC', .2, 9, 16], ['DR', .15, 9, 15]],
  DR: [['WBR', .85, 15, 20], ['MR', .35, 10, 17], ['DC', .2, 9, 16], ['DL', .15, 9, 15]],
  WBL: [['DL', .9, 15, 20], ['ML', .5, 12, 18]], WBR: [['DR', .9, 15, 20], ['MR', .5, 12, 18]],
  DM: [['MC', .8, 14, 20], ['DC', .3, 9, 16]],
  MC: [['DM', .5, 11, 19], ['AMC', .5, 11, 19], ['ML', .15, 9, 15], ['MR', .15, 9, 15]],
  ML: [['AML', .7, 13, 19], ['DL', .2, 8, 14], ['MC', .25, 9, 15], ['MR', .2, 9, 15], ['WBL', .3, 10, 16]],
  MR: [['AMR', .7, 13, 19], ['DR', .2, 8, 14], ['MC', .25, 9, 15], ['ML', .2, 9, 15], ['WBR', .3, 10, 16]],
  AMC: [['MC', .6, 12, 19], ['ST', .35, 10, 18], ['AML', .25, 10, 17], ['AMR', .25, 10, 17]],
  AML: [['AMR', .5, 12, 19], ['ML', .55, 12, 18], ['ST', .3, 10, 17], ['AMC', .25, 10, 17]],
  AMR: [['AML', .5, 12, 19], ['MR', .55, 12, 18], ['ST', .3, 10, 17], ['AMC', .25, 10, 17]],
  ST: [['AMC', .25, 10, 17], ['AML', .15, 9, 16], ['AMR', .15, 9, 16]]
};

/** @returns {Object<string,number>} posR */
export function makePosR(rng, primary) {
  const r = { [primary]: 20 };
  for (const [pos, p, lo, hi] of SECONDARY[primary] || []) if (rng.chance(p)) r[pos] = rng.int(lo, hi);
  // weak familiarity with the rest of the line
  for (const pos of POSITIONS) if (!r[pos] && pos !== 'GK' && primary !== 'GK' && rng.chance(0.12)) r[pos] = rng.int(4, 9);
  return r;
}
export const naturalPositions = posR => Object.keys(posR).filter(k => posR[k] >= 15).sort((a, b) => posR[b] - posR[a]);

// ------------------------------------------------------------------------------------------ archetypes
/** Per-position archetypes: attribute modifiers and trait tendencies. */
const ARCH = {
  GK: [['shotStopper', 3, { ref: 2, one: 2, han: 1, kic: -1, rus: -2 }, []], ['sweeper', 2, { rus: 4, kic: 2, pas: 3, fir: 2, acc: 1, ant: 1 }, ['sweeperKeeper', 'distributesQuickly']], ['commander', 2, { aer: 2, cmd: 2, com: 3, pun: 2, ldr: 2 }, ['comesForCrosses']]],
  DC: [['stopper', 3, { str: 2, hea: 2, agg: 2, bra: 2, tck: 1, pas: -1 }, ['divesIntoTackles', 'marksTight']], ['ballPlaying', 2, { pas: 3, cmp: 2, fir: 2, vis: 1, tec: 1, agg: -1 }, ['playsLong', 'switchesPlay']], ['cover', 2, { pac: 2, acc: 2, ant: 2, pos: 1, str: -1 }, ['staysOnFeet']]],
  DL: [['attacking', 3, { cro: 2, dri: 2, otb: 2, sta: 1, mar: -1 }, ['getsForward', 'hugsLine']], ['defensive', 2, { tck: 2, mar: 2, pos: 2, cro: -2 }, ['staysBack']], ['inverted', 1, { pas: 2, fir: 1, dec: 1, cro: -1 }, ['playsShort']]],
  DM: [['anchor', 3, { pos: 2, tck: 2, ant: 1, str: 1, pas: -1 }, ['staysBack']], ['deepPlaymaker', 2, { pas: 3, vis: 2, tec: 1, cmp: 1, tck: -1 }, ['switchesPlay', 'playsLong']], ['ballWinner', 2, { tck: 2, agg: 3, wor: 2, sta: 1, vis: -1 }, ['divesIntoTackles']]],
  MC: [['playmaker', 3, { pas: 2, vis: 3, tec: 2, fir: 1, tck: -2 }, ['triesKillerBalls', 'dwellsOnBall']], ['boxToBox', 3, { sta: 3, wor: 2, otb: 1, tck: 1, fla: -1 }, ['getsForward', 'runsWithBall']], ['ballWinner', 2, { tck: 3, agg: 2, wor: 1, vis: -1 }, ['divesIntoTackles']], ['shooter', 1, { lon: 4, fin: 1 }, ['shootsFromDistance', 'powerShots']]],
  ML: [['crosser', 3, { cro: 3, sta: 1, dri: -1 }, ['hugsLine']], ['workhorse', 2, { wor: 3, sta: 2, tck: 1, fla: -1 }, []], ['dribbler', 2, { dri: 2, fla: 2, agi: 1 }, ['runsWithBall']]],
  AML: [['dribbler', 3, { dri: 3, fla: 2, agi: 2, cro: -1 }, ['runsWithBall']], ['insideForward', 3, { fin: 3, otb: 2, lon: 1, cro: -2 }, ['cutsInside']], ['crosser', 2, { cro: 3, pac: 1, fin: -1 }, ['hugsLine']], ['speedster', 2, { pac: 3, acc: 2, tec: -1 }, ['beatsOffside']]],
  AMC: [['creator', 3, { vis: 3, pas: 2, tec: 1, fin: -1 }, ['triesKillerBalls']], ['shadowStriker', 2, { otb: 3, fin: 2, ant: 1, pas: -1 }, ['penaltyBoxPoacher']], ['trequartista', 1, { fla: 3, tec: 2, dri: 2, wor: -3 }, ['dwellsOnBall']]],
  ST: [['poacher', 3, { fin: 3, otb: 3, ant: 2, hea: -1, pas: -2, wor: -1 }, ['penaltyBoxPoacher', 'beatsOffside']], ['targetMan', 2, { hea: 4, str: 4, jum: 3, bal: 2, pac: -3, acc: -2, dri: -2 }, ['targetMan']], ['pacey', 2, { pac: 3, acc: 3, dri: 1, hea: -2, str: -1 }, ['beatsOffside', 'runsWithBall']], ['complete', 2, { fin: 1, pas: 1, hea: 1, tec: 1, str: 1 }, []], ['falseNine', 1, { pas: 3, vis: 3, tec: 2, fir: 2, hea: -3, str: -2 }, ['triesKillerBalls']]]
};
ARCH.DR = ARCH.DL; ARCH.WBL = ARCH.DL; ARCH.WBR = ARCH.DL; ARCH.MR = ARCH.ML; ARCH.AMR = ARCH.AML;

const POS_HEIGHT = { GK: [189, 5], DC: [186, 5], DL: [177, 5], DR: [177, 5], WBL: [176, 5], WBR: [176, 5], DM: [181, 5], MC: [179, 6], ML: [177, 5], MR: [177, 5], AML: [175, 6], AMR: [175, 6], AMC: [176, 6], ST: [183, 6] };

// ------------------------------------------------------------------------------------------ attributes
/**
 * Build attributes whose computeCA equals `ca` exactly, shaped by position, archetype, age, height and stat tilts.
 * @param {import('../core/rng.js').Rng} rng
 * @param {{pos:string, ca:number, age:number, height:number, arch?:Object, tilt?:Object<string,number>, setPiece?:boolean}} s
 */
/** Spread of the position profile around the level (attribute points per unit of importance). */
const SPREAD = 11;
export function makeAttributes(rng, s) {
  const gk = s.pos === 'GK';
  const w = POS_WEIGHTS[s.pos];
  const L = levelOfCA(s.ca);
  const spread = SPREAD;
  const shape = {};
  const fixed = new Set();
  for (const k of ATTRS) {
    if (!gk && ATTR_GK.includes(k)) { shape[k] = rng.int(1, 4) + (k === 'kic' || k === 'thr' ? 1 : 0); fixed.add(k); continue; }
    let imp = w[k];
    if (gk && !ATTR_GK.includes(k) && imp < 0.1) imp = 0.0;
    // concave profile: key attributes high, secondary ones a few points lower, unrelated ones clearly weak
    shape[k] = L + (Math.pow(imp, 0.3) - 0.75) * spread + rng.normal(0, 1.3);
  }
  if (gk) { for (const k of ['fin', 'cro', 'dri', 'mar', 'tck', 'hea', 'otb', 'lon', 'fk', 'cor', 'lth']) shape[k] = Math.min(shape[k], rng.int(2, 8)); fixed.add('ecc'); shape.ecc = rng.int(1, 18); }
  if (s.arch) for (const k in s.arch) shape[k] += s.arch[k];
  if (s.tilt) for (const k in s.tilt) shape[k] += s.tilt[k];
  // age: physical peak 23–28, mental grows with experience
  const a = s.age;
  const physDrop = a > 29 ? (a - 29) * 0.7 : a < 19 ? (19 - a) * 0.6 : 0;
  shape.pac -= physDrop; shape.acc -= physDrop; shape.agi -= physDrop * 0.6; shape.sta -= a > 31 ? (a - 31) * 0.5 : 0;
  shape.nat -= a > 32 ? (a - 32) * 0.6 : 0;
  if (a < 20) { shape.str -= (20 - a) * 0.9; shape.sta -= (20 - a) * 0.4; }
  const exp = clamp((a - 24) * 0.3, -2.4, 2.6);
  for (const k of ['dec', 'pos', 'cmp', 'ant', 'con', 'ldr', 'com']) shape[k] += exp * (k === 'ldr' ? 1.2 : 0.8);
  // height
  const t = (s.height - 182) / 6;
  shape.hea += t * 1.1; shape.jum += t * 1.1; shape.str += t * 0.9; shape.agi -= t * 0.5; shape.bal -= t * 0.3; shape.acc -= t * 0.35;
  if (gk) { shape.aer += t * 1.0; shape.ref -= t * 0.2; }
  // set-piece specialists and quirks
  if (rng.chance(0.1)) { shape.fk += 4; shape.cor += 3; }
  if (rng.chance(0.12)) shape.pen += 4;
  if (/^(DL|DR|WBL|WBR)$/.test(s.pos) && rng.chance(0.12)) shape.lth += 7;
  // determination & natural fitness gently tied to level
  shape.det = (shape.det + L + rng.normal(1, 2.5)) / 2;
  shape.nat = (shape.nat + L + rng.normal(1, 2)) / 2;
  // personality-like mental extremes
  shape.agg += rng.normal(0, 2); shape.bra += rng.normal(0, 1.5); shape.fla += rng.normal(0, 1.8);
  return fitAttributes(shape, s.pos, s.ca, fixed);
}

/** Hidden attributes. ctx: {age, caps, cards90, big:boolean, det} */
export function makeHidden(rng, ctx = {}) {
  const r = (m = 11, sd = 3.6) => clamp(Math.round(rng.normal(m, sd)), 1, 20);
  const h = {};
  for (const k of HIDDEN) h[k] = r();
  h.ctr = clamp(Math.round(rng.next() * rng.next() * 16 + 1), 1, 20);
  h.inj = clamp(Math.round(rng.normal(8, 3.5)), 1, 20);
  if (ctx.det != null) h.prof = clamp(Math.round((h.prof + ctx.det) / 2 + rng.normal(0, 1.5)), 1, 20);
  if (ctx.age > 30) { h.loy = clamp(h.loy + 2, 1, 20); h.prof = clamp(h.prof + 1, 1, 20); }
  if (ctx.caps > 20) { h.pres = clamp(h.pres + 3, 1, 20); h.imp = clamp(h.imp + 3, 1, 20); }
  if (ctx.big) h.amb = clamp(h.amb + 3, 1, 20);
  if (ctx.cards90 > 0.35) { h.temp = clamp(h.temp - 5, 1, 20); h.spo = clamp(h.spo - 4, 1, 20); h.ctr = clamp(h.ctr + 3, 1, 20); }
  return h;
}

/** FM-like Turkish personality label derived from hidden + a few visible attributes. */
export function personalityLabel(h, at) {
  if (h.prof >= 15 && h.spo >= 15 && h.temp >= 15) return 'Örnek vatandaş';
  if (h.prof >= 18) return 'Model profesyonel';
  if (h.amb >= 17 && h.prof >= 14 && at.det >= 15) return 'Mükemmeliyetçi';
  if (at.ldr >= 16 && at.det >= 14) return 'Doğal lider';
  if (h.prof >= 15) return 'Profesyonel';
  if (at.det >= 17) return 'Azimli';
  if (h.amb >= 16 && h.loy <= 6) return 'Paragöz';
  if (h.amb >= 16) return 'Hırslı';
  if (h.loy >= 17) return 'Sadık';
  if (h.temp <= 5) return 'Huysuz';
  if (h.prof <= 5) return 'Tembel';
  if (h.cons <= 5 && h.temp <= 8) return 'Kaprisli';
  if (h.pres <= 5) return 'Baskıya dayanıksız';
  if (h.pres >= 17) return 'Soğukkanlı';
  if (h.amb <= 6) return 'Rahat';
  if (h.spo >= 17) return 'Centilmen';
  if (h.temp >= 17) return 'Sakin';
  return 'Dengeli';
}

/** Preferred moves from archetype + attributes. */
export function makeTraits(rng, pos, at, archTraits, foot) {
  const t = new Set(archTraits.filter(() => rng.chance(0.55)));
  const skill = ['stepOver', 'roulette', 'elastico', 'nutmeg', 'heelFlick', 'feint'];
  if (at.dri >= 14 && at.fla >= 13 && pos !== 'GK') { const n = at.dri >= 17 ? 3 : at.dri >= 15 ? 2 : 1; for (let i = 0; i < n; i++) t.add(rng.pick(skill)); }
  if (at.fla >= 17 && at.tec >= 16 && rng.chance(0.25)) t.add('rabona');
  if (at.lon >= 15 && rng.chance(0.6)) t.add('shootsFromDistance');
  if (at.fin >= 15 && pos !== 'GK') t.add(at.cmp >= at.str ? 'placesShots' : 'powerShots');
  if (at.fk >= 15 && rng.chance(0.6)) t.add('curlsBall');
  if (at.fin >= 14 && at.cmp >= 15 && at.fla >= 13 && rng.chance(0.3)) t.add('chipsKeeper');
  if ((pos === 'AML' && foot === 'R') || (pos === 'AMR' && foot === 'L')) { if (rng.chance(0.7)) t.add('cutsInside'); }
  if ((pos === 'AML' && foot === 'L') || (pos === 'AMR' && foot === 'R')) { if (rng.chance(0.5)) t.add('hugsLine'); }
  if (at.lth >= 15) t.add('longThrow');
  if (at.agg >= 16 && rng.chance(0.3)) t.add('arguesWithOfficials');
  if (pos === 'GK' && at.rus >= 14) t.add('sweeperKeeper');
  if (t.has('hugsLine') && t.has('cutsInside')) t.delete('hugsLine');
  if (t.has('staysBack') && t.has('getsForward')) t.delete('staysBack');
  if (t.has('playsShort') && t.has('playsLong')) t.delete('playsLong');
  return [...t].slice(0, 5);
}

const SKIN = { EU: [0.75, 0.2, 0.05], SA: [0.35, 0.4, 0.25], NA: [0.4, 0.35, 0.25], AF: [0.05, 0.15, 0.8], AS: [0.25, 0.7, 0.05], OC: [0.6, 0.3, 0.1] };
/** Face seed derived from the player id (saves store nothing for it). */
export const faceSeed = id => (Math.imul(id + 1, 2654435761) >>> 0) % 1000000000;
/** Procedural portrait parameters (renderer decides the look). */
export function makeFace(rng, conf, age, id = 0) {
  const w = SKIN[conf] || SKIN.EU;
  const tone = rng.weighted([[rng.int(0, 1), w[0]], [rng.int(2, 3), w[1]], [rng.int(4, 5), w[2]]]);
  return { skin: tone, hair: rng.int(0, 11), hairColor: tone >= 4 ? 0 : rng.weighted([[0, 4], [1, 3], [2, 2], [3, 1]]), beard: rng.weighted([[0, 5], [1, 3], [2, 2]]), bald: age > 30 && rng.chance(0.15), seed: faceSeed(id) };
}

/** Birth date for an age on START_DATE. */
export function bornFor(rng, age, ref = START_DATE) {
  const y = +ref.slice(0, 4) - age - 1;
  const day = rng.int(0, 364); // between ref-(age+1)y+1d and ref-age y
  const d = new Date(Date.UTC(y, 6, 2) + day * 864e5);
  return d.toISOString().slice(0, 10);
}

/**
 * Generate a complete player.
 * @param {Object} W
 * @param {import('../core/rng.js').Rng} rng
 * @param {Object} s spec: {pos, age|born, ca, pa?, nat, nat2?, clubId|null, height?, foot?, name?:{first,last,name,short}, pool, league:{valueLevel,wage,money},
 *   tilt?, value?, peak?, untilYear?, youth?, caps?, cards90?, real?:{srcId}, talentBias?}
 */
export function genPlayer(W, rng, s) {
  const pos = s.pos;
  const posR = makePosR(rng, pos);
  const born = s.born || bornFor(rng, s.age);
  const age = s.age ?? ageAt(born);
  const [hm, hs] = POS_HEIGHT[pos];
  const height = s.height || clamp(Math.round(rng.normal(hm, hs)), 160, 204);
  const weight = clamp(Math.round(height - 106 + rng.normal(0, 4) + (age > 30 ? 2 : 0)), 55, 100);
  const foot = s.foot || footFor(rng, pos);
  const archList = ARCH[pos];
  // archetype follows the body: tall strikers lean target man, short ones pacey (real squads keep a believable profile)
  const archW = a => a[1] * (a[0] === 'targetMan' ? (height >= 187 ? 2.5 : height >= 183 ? 0.8 : 0.05)
    : a[0] === 'pacey' || a[0] === 'speedster' || a[0] === 'cover' ? (height <= 180 ? 1.8 : height >= 188 ? 0.4 : 1)
    : a[0] === 'stopper' ? (height >= 188 ? 1.6 : height <= 181 ? 0.5 : 1) : 1);
  const arch = rng.weighted(archList, archW);
  const at = makeAttributes(rng, { pos, ca: s.ca, age, height, arch: arch[2], tilt: s.tilt });
  const hid = makeHidden(rng, { age, caps: s.caps || 0, cards90: s.cards90 || 0, big: (s.value || 0) > 4e7, det: at.det });
  const id = nextId(W);
  const nm = s.name || makeName(rng, s.pool, { used: s.used, avoid: s.avoid });
  const p = createPlayer({ id, first: nm.first, last: nm.last, name: nm.name, short: nm.short, born, nat: s.nat, nat2: s.nat2 ?? null,
    pos: naturalPositions(posR), posR, foot, height, weight, clubId: s.clubId ?? null, youth: !!s.youth, at, hid });
  p.feet = foot === 'B' ? { l: rng.int(15, 20), r: rng.int(15, 20) } : foot === 'R' ? { r: 20, l: clamp(Math.round(rng.normal(8, 3.5)), 1, 17) } : { l: 20, r: clamp(Math.round(rng.normal(7, 3.5)), 1, 17) };
  p.ca = computeCA(p);
  p.pa = s.pa != null ? Math.max(p.ca, s.pa) : derivePA(p.ca, age, rng, s.talentBias || 0);
  p.traits = makeTraits(rng, pos, at, arch[3], foot);
  p.personality = personalityLabel(hid, at);
  p.face = makeFace(rng, W.countries[s.nat]?.conf || 'EU', age, id);
  { const ap = appearanceOf(s.real ? { ...p, srcId: s.real.srcId } : p, W.countries[s.nat]?.conf); p.face.skin = ap.skin; p.face.hairColor = ap.hairColor; }   // country and name shape the look
  p.ext.arch = arch[0];
  const lg = s.league || { valueLevel: 1, wage: 0.5, money: 0.3 };
  const untilYear = s.untilYear || (2027 + rng.int(0, 3));
  p.value = s.value != null && s.value > 0 ? s.value : marketValue({ ca: p.ca, pa: p.pa, age, valueLevel: lg.valueLevel, yearsLeft: untilYear - 2026 });
  if (s.clubId != null) {
    const wage = wageFor({ value: p.value, peak: s.peak, age, wageMul: lg.wage, money: lg.money });
    p.con = createContract({ wage: s.youth ? Math.max(100, Math.round(wage * 0.25 / 25) * 25) : wage, until: `${untilYear}-06-30`, signed: `${Math.max(2018, untilYear - rng.int(1, 4))}-07-01`, role: s.youth ? 'youth' : 'rotation' });
  }
  p.rep = repFor(p, age, s.repBase ?? 30, s.caps || 0);
  p.cond = 100; p.sharp = s.youth ? 40 : rng.int(55, 75); p.morale = rng.int(55, 72);
  if (s.real) p.srcId = s.real.srcId;
  if (s.career) p.career = s.career;
  W.players[id] = p;
  return p;
}

export function ageAt(born, ref = START_DATE) {
  const by = +born.slice(0, 4), m = +born.slice(5, 7), d = +born.slice(8, 10);
  let a = +ref.slice(0, 4) - by; if (+ref.slice(5, 7) < m || (+ref.slice(5, 7) === m && +ref.slice(8, 10) < d)) a--; return a;
}
function footFor(rng, pos) {
  if (/^(DL|WBL|ML)$/.test(pos)) return rng.chance(0.72) ? 'L' : rng.chance(0.08) ? 'B' : 'R';
  if (pos === 'AML') return rng.chance(0.45) ? 'L' : rng.chance(0.06) ? 'B' : 'R';
  if (pos === 'AMR') return rng.chance(0.4) ? 'L' : rng.chance(0.06) ? 'B' : 'R';
  return rng.chance(0.2) ? 'L' : rng.chance(0.04) ? 'B' : 'R';
}
/** Player reputation (local, world) 0..100 from ability, club reputation and caps. */
export function repFor(p, age, clubRep, caps) {
  const abil = clamp((p.ca - 60) / 1.3, 0, 100);
  const local = clamp(Math.round(abil * 0.6 + clubRep * 0.4 + Math.min(10, caps / 5) + (age > 28 ? 3 : 0)), 1, 100);
  const world = clamp(Math.round(Math.pow(abil / 100, 1.6) * 75 + clubRep * 0.2 + Math.min(15, caps / 4)), 1, 100);
  return { local, world };
}

// ------------------------------------------------------------------------------------------ squads
/** Assign contract squad roles from ability rank within the club (stars only if clearly above the squad). */
export function assignSquadRoles(W, club) {
  const sq = club.squad.map(id => W.players[id]).sort((a, b) => b.ca - a.ca);
  const avg = sq.slice(0, 11).reduce((s, p) => s + p.ca, 0) / Math.max(1, Math.min(11, sq.length));
  sq.forEach((p, i) => {
    if (!p.con) return;
    const age = ageAt(p.born, W.date);
    p.con.role = i < 3 && p.ca >= avg + 8 ? 'star' : i < 11 ? 'first' : i < 18 ? 'rotation' : age <= 20 ? 'youth' : 'backup';
  });
}

const NUM_PREF = { GK: [1, 12, 23, 13, 31], DC: [4, 5, 3, 6, 15, 22, 24, 33], DL: [3, 2, 21, 13, 28], DR: [2, 3, 22, 12, 27], WBL: [3, 13, 21], WBR: [2, 12, 22], DM: [6, 8, 16, 14, 18], MC: [8, 6, 10, 14, 16, 18, 20], ML: [11, 7, 17, 19], MR: [7, 11, 17, 19], AML: [11, 7, 17, 19, 77], AMR: [7, 11, 17, 19, 27], AMC: [10, 8, 20, 14], ST: [9, 19, 18, 99, 29, 90] };
/** Give every squad player a unique shirt number (respecting existing ones). */
export function assignNumbers(W, club, rng) {
  const used = new Set(), todo = [];
  for (const id of club.squad) { const p = W.players[id]; if (p.squadNo && !used.has(p.squadNo)) used.add(p.squadNo); else todo.push(p); }
  todo.sort((a, b) => b.ca - a.ca);
  for (const p of todo) {
    let n = (NUM_PREF[p.pos[0]] || []).find(x => !used.has(x));
    if (!n) { n = rng.int(13, 45); while (used.has(n)) n++; }
    used.add(n); p.squadNo = n;
  }
  for (const id of club.youthSquad) W.players[id].squadNo = null;
}

// ------------------------------------------------------------------------------------------ people
const STAFF_PROFILE = {
  manager: { tactical: 1, motivation: 1, manMgmt: 1, judgingAbility: .8, judgingPotential: .7, attacking: .7, defending: .7, mental: .7, discipline: .8, determination: .9, adaptability: .7, youth: .5, technical: .5, negotiation: .5, analysis: .5 },
  assistant: { tactical: 1, judgingAbility: .9, judgingPotential: .8, motivation: .7, manMgmt: .8, attacking: .7, defending: .7, mental: .6, technical: .6, analysis: .7 },
  coach: { attacking: .9, defending: .9, technical: .9, tactical: .8, mental: .7, fitness: .5, motivation: .7, determination: .7, discipline: .6, youth: .6 },
  gkcoach: { goalkeeping: 1, technical: .6, mental: .6, motivation: .6, judgingAbility: .7 },
  setpiece: { setPieces: 1, tactical: .8, attacking: .7, defending: .7, technical: .6, analysis: .6 },
  fitness: { fitness: 1, sportsScience: .9, motivation: .6, discipline: .6 },
  physio: { physio: 1, sportsScience: .9 },
  scout: { judgingAbility: 1, judgingPotential: 1, adaptability: .8, tactical: .5, analysis: .5, negotiation: .3 },
  analyst: { analysis: 1, tactical: .8, judgingAbility: .6 },
  dof: { negotiation: 1, judgingAbility: .9, judgingPotential: .9, manMgmt: .7, determination: .6 },
  youthcoach: { youth: 1, technical: .8, mental: .8, judgingPotential: .9, motivation: .7, attacking: .6, defending: .6 },
  chairman: { negotiation: .8, determination: .8 },
  agent: { negotiation: 1, determination: .7, adaptability: .6 }
};
const PHILO_BY_CULT = {
  es: ['possession', 'possession', 'balanced', 'counter'], latam: ['balanced', 'possession', 'counter', 'direct'], br: ['possession', 'balanced', 'wing'],
  de: ['gegenpress', 'gegenpress', 'balanced', 'counter'], nl: ['possession', 'possession', 'wing', 'gegenpress'], it: ['defensive', 'balanced', 'counter', 'possession'],
  en: ['direct', 'wing', 'balanced', 'gegenpress', 'possession'], fr: ['balanced', 'counter', 'possession'], pt: ['balanced', 'counter', 'possession'],
  tr: ['balanced', 'counter', 'wing', 'direct', 'possession']
};
const FORMATION_BY_PHILO = {
  possession: ['4-3-3', '4-3-3', '4-2-3-1', '3-4-3'], gegenpress: ['4-2-3-1', '4-3-3', '4-4-2', '3-4-3'], counter: ['4-2-3-1', '4-4-2', '4-1-4-1', '5-3-2'],
  direct: ['4-4-2', '4-4-1-1', '4-2-3-1'], wing: ['4-4-2', '4-2-3-1', '3-5-2'], balanced: ['4-2-3-1', '4-4-2', '4-3-3', '4-1-4-1'], defensive: ['5-3-2', '4-1-4-1', '3-5-2', '4-4-1-1']
};

/**
 * Generate a person.
 * @param {{role:string, nat:string, level:number, clubId?:number|null, pool:Object, name?:Object, age?:number, wageMul?:number}} s level 1..20 typical attribute level
 */
export function genPerson(W, rng, s) {
  const id = nextId(W);
  const prof = STAFF_PROFILE[s.role] || {};
  const sat = {};
  for (const k of STAFF_ATTRS) {
    const imp = prof[k] ?? 0.25;
    sat[k] = clamp(Math.round(s.level + (imp - 0.6) * 7 + rng.normal(0, 2.2)), 1, 20);
  }
  const age = s.age ?? clamp(Math.round(rng.normal(s.role === 'chairman' ? 58 : s.role === 'agent' ? 45 : 47, 8)), 30, 75);
  const nm = s.name || makeName(rng, s.pool, { nickChance: 0 });
  const q = createPerson({ id, first: nm.first, last: nm.last, name: nm.name, born: bornFor(rng, age), nat: s.nat, role: s.role, sat,
    rep: clamp(Math.round((s.level + (s.payShift || 0)) * 4.2 + rng.normal(0, 6)), 1, 100), clubId: s.clubId ?? null });
  if (s.role === 'manager' || s.role === 'assistant') {
    const cult = W.countries[s.nat]?.cult;
    const philosophy = rng.pick(PHILO_BY_CULT[cult] || ['balanced', 'counter', 'possession', 'direct', 'wing', 'gegenpress']);
    q.style = { formation: rng.pick(FORMATION_BY_PHILO[philosophy]), philosophy, mentality: philosophy === 'defensive' ? 1 : philosophy === 'gegenpress' || philosophy === 'possession' ? 3 : 2 };
    q.bg = { badge: s.level >= 15 ? 'pro' : s.level >= 11 ? 'A' : s.level >= 7 ? 'B' : 'C', playedAt: rng.pick([null, 'amateur', 'lower', 'top', 'international'].slice(0, 2 + Math.floor(s.level / 6))) };
  }
  if (s.role === 'chairman') q.chair = { wealth: clamp(Math.round(s.level + rng.normal(0, 3)), 1, 20), patience: rng.int(3, 18), ambition: clamp(Math.round(s.level + rng.normal(0, 3)), 1, 20), meddling: rng.int(2, 18) };
  if (s.role === 'agent') q.agent = { greed: rng.int(4, 19), clients: [] };
  if (s.clubId != null && s.role !== 'chairman') {
    const yearly = staffWage(s.role, s.level + (s.payShift || 0), s.wageMul ?? 0.5);
    q.contract = { wage: Math.round(yearly / 52 / 50) * 50, until: `${2027 + rng.int(0, 2)}-06-30` };
  }
  W.people[id] = q;
  return q;
}
/** Yearly staff wage (€) by role and level. */
export function staffWage(role, level, wageMul) {
  const base = { manager: 900000, assistant: 250000, coach: 140000, gkcoach: 110000, setpiece: 110000, fitness: 100000, physio: 80000, scout: 70000, analyst: 80000, dof: 450000, youthcoach: 100000 }[role] || 60000;
  return Math.max(15000, base * Math.pow(level / 12, 2.6) * (0.4 + wageMul));
}

/** Staff headcount by club reputation. */
export function staffPlan(rep) {
  const big = rep >= 75, mid = rep >= 55;
  return { assistant: 1, coach: big ? 5 : mid ? 3 : 2, gkcoach: big ? 2 : 1, setpiece: big ? 1 : mid && rep >= 65 ? 1 : 0, fitness: big ? 2 : 1, physio: big ? 3 : mid ? 2 : 1, scout: big ? 6 : mid ? 3 : 1, analyst: big ? 2 : mid ? 1 : 0, dof: big || rep >= 68 ? 1 : 0, youthcoach: 1 };
}

/**
 * Typical staff attribute level for a club's reputation. Curved, not linear: a straight rep/5.2 put every club of a
 * strong league (rep 82-99) at level 17-19, where even a coach's unrelated attributes (physio, goalkeeping) hit 18-20
 * and the whole backroom read "Seçkin". Now rep 99 ≈ 16.3, 90 ≈ 14.1, 82 ≈ 12.4, 60 ≈ 8.5, 30 ≈ 5.1 (key attributes sit about 3 above).
 */
export const staffLevel = (rep) => clamp(4 + 12.5 * Math.pow(clamp(rep, 0, 100) / 100, 2), 3, 19);

/** Fill a club's people: chairman, manager (unless given), staff. */
export function staffClub(W, rng, club, { pool, nat, managerName = null, managerNat = null, wageMul }) {
  const lvl = staffLevel(club.rep);
  // wages and reputation keep the old linear scale so club finances are unchanged by the attribute curve; head coaches
  // keep it for their attributes too, since AI managers' quality feeds their match decisions
  const payShift = clamp(club.rep / 5.2 + 1, 3, 19) - lvl;
  const ch = genPerson(W, rng, { role: 'chairman', nat, level: clamp(lvl + rng.normal(0, 2), 2, 20), clubId: club.id, payShift, pool });
  club.chairmanId = ch.id;
  if (club.managerId == null) {
    const mpool = managerNat ? pool : pool;
    const m = genPerson(W, rng, { role: 'manager', nat: managerNat || (rng.chance(0.75) ? nat : nat), level: clamp(lvl + payShift + rng.normal(0.5, 1.5), 3, 20), clubId: club.id, payShift, pool: mpool, name: managerName, wageMul });
    club.managerId = m.id;
    m.history.push({ season: 2026, clubId: club.id, role: 'manager' });
  }
  const plan = staffPlan(club.rep);
  for (const role in plan) for (let i = 0; i < plan[role]; i++) {
    const q = genPerson(W, rng, { role, nat, level: clamp(lvl + rng.normal(-0.5, 2), 2, 20), clubId: club.id, payShift, pool, wageMul });
    club.staffIds.push(q.id);
  }
}

// ------------------------------------------------------------------------------------------ club identity & money
const PALETTE = ['#B91C1C', '#1D4ED8', '#15803D', '#F59E0B', '#7C3AED', '#0EA5E9', '#111827', '#FFFFFF', '#DB2777', '#B45309', '#0F766E', '#9F1239', '#1E3A8A', '#65A30D', '#EA580C', '#475569', '#FDE047', '#7F1D1D'];
/** Procedural colours for a club without known colours. */
export function colorsFor(rng) {
  const c1 = rng.pick(PALETTE);
  let c2 = rng.pick(PALETTE); for (let i = 0; i < 8 && (c2 === c1 || lum(c2) - lum(c1) < 0.25 && lum(c1) - lum(c2) < 0.25); i++) c2 = rng.pick(PALETTE);
  return [c1, c2, lum(c1) > 0.6 ? '#111827' : '#FFFFFF'];
}
export function lum(hex) { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }
const PATTERNS = [['plain', 5], ['stripes', 3], ['hoops', 1], ['halves', 1], ['sash', 1], ['pinstripes', 1], ['band', 1], ['chevron', 1], ['quarters', 0.4]];
/** Kits from colours. */
export function kitFor(rng, colors) {
  const [c1, c2, c3] = colors;
  const pat = rng.weighted(PATTERNS);
  const away = lum(c1) > 0.75 ? { pattern: 'plain', c1: c2, c2: c1, c3, shorts: c2, socks: c2 } : { pattern: rng.weighted([['plain', 4], ['sash', 1], ['band', 1]]), c1: lum(c2) > 0.5 ? c2 : '#F8FAFC', c2: c1, c3, shorts: lum(c2) > 0.5 ? c2 : '#F8FAFC', socks: c1 };
  const third = { pattern: rng.weighted([['plain', 3], ['chevron', 1], ['hoops', 1]]), c1: rng.pick(['#111827', '#0F172A', '#14532D', '#581C87', '#F97316', '#0EA5E9']), c2: c1, c3: c2, shorts: '#111827', socks: '#111827' };
  return {
    home: { pattern: pat, c1, c2, c3, shorts: rng.chance(0.6) ? (lum(c1) > 0.7 ? '#111827' : c2) : c1, socks: rng.chance(0.5) ? c1 : c2 },
    away, third,
    gk: { pattern: 'plain', c1: rng.pick(['#16A34A', '#F59E0B', '#0EA5E9', '#9333EA', '#111827', '#DC2626']), c2: '#0B0B0B', c3: '#FFFFFF', shorts: '#0B0B0B', socks: '#0B0B0B' }
  };
}
const SYMBOLS = ['star', 'ball', 'eagle', 'lion', 'wolf', 'anchor', 'tower', 'crown', 'tree', 'wave', 'horse', 'bull', 'sun', 'none'];
/** Procedural crest params. */
export function crestFor(rng, club) {
  const initials = club.abbr || club.name.split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
  return { shape: rng.pick(['shield', 'round', 'badge', 'oval', 'diamond', 'classic']), field: club.colors[0], c1: club.colors[0], c2: club.colors[1], c3: club.colors[2],
    division: rng.weighted([['plain', 4], ['stripes', 2], ['halves', 2], ['quarters', 1], ['chevron', 1], ['band', 1], ['saltire', 0.5]]),
    symbol: rng.pick(SYMBOLS), stars: 0, initials, ring: rng.chance(0.4), year: club.founded };
}
/** 3-letter abbreviation. */
/** Long words in club names and their usual abbreviations (same table as the UI's clubShort). */
export const CLUB_ABBR = { 'İdmanyurdu': 'İY', 'Idmanyurdu': 'İY', 'İdman': 'İY', 'Belediyespor': 'Bld.', 'Belediye': 'Bld.', 'Gençlik': 'Genç.', 'Gençlerbirliği': 'GB',
  'Sportif': 'Sp.', 'Spor': 'S.', 'Kulübü': 'K.', 'Birliği': 'B.', 'Athletic': 'Ath.', 'United': 'Utd', 'Rovers': 'R.', 'Borough': 'Boro', 'Wanderers': 'W.',
  'Albion': 'Alb.', 'Racing': 'Rac.', 'Deportivo': 'Dep.', 'Atlético': 'Atl.', 'Sporting': 'Sp.', 'Hotspur': 'H.', 'Olympique': 'OL', 'Real': 'R.', 'Borussia': 'B.', 'Internacional': 'Int.', 'Independiente': 'Ind.', 'Universidad': 'U.', 'Universitario': 'U.', 'Dinamo': 'D.', 'Dynamo': 'D.' };
const CLUB_PREFIX = /^(FC|AC|AS|SC|SV|SK|FK|NK|HNK|KV|CD|UD|RC|SS|US|SD|CF|VfB|VfL|TSG|RCD|OGC|AFC|AJ|BSC|FSV|IF|BK|AIK)\s+/;
const CLUB_SUFFIX = /\s+(FC|SC|CF|SK|FK|AC|AFC|IF|BK|JK|SV|CD)$/;
const PARTICLES = new Set(['de', 'do', 'da', 'dos', 'das', 'del', 'la', 'le', 'les', 'el', 'di', 'of', 'the', 'y', 'i', 'e', 'et', 'und', 'van', 'von', 'der', 'den']);
const abbrWord = w => /^\d/.test(w) ? null : CLUB_ABBR[w] || (w.includes('-') ? w.split('-').map(x => x[0]).join('').toLocaleUpperCase('tr') : `${w[0]}.`);

/**
 * Word-safe short club name (never cut mid-word): the full name when it fits, else the name without a leading
 * club-type prefix, keeping whole words and abbreviating the rest ("Gümüşalan İdmanyurdu" → "Gümüşalan İY",
 * "Manchester United" → "Manchester Utd", "Paris Saint-Germain" → "Paris SG"). At most max + 2 characters,
 * except a single first word longer than that, which is kept whole.
 * @param {string} name @param {number} [max]
 */
export function shortName(name, max = 14) {
  name = String(name || '').trim();
  if (name.length <= max) return name;
  const bare = name.replace(CLUB_PREFIX, '').replace(CLUB_SUFFIX, '');
  if (bare.length <= max) return bare;
  let words = bare.split(/\s+/);
  const core = words.filter((w, i) => i === 0 || !PARTICLES.has(w.toLocaleLowerCase('tr')));
  if (core.length) words = core;
  if (words.join(' ').length <= max) return words.join(' ');
  // known long words first ("Deportivo La Coruña" → "Dep. La Coruña", "Gümüşalan İdmanyurdu" → "Gümüşalan İY")
  const known = words.slice();
  for (let i = 0; i < known.length; i++) {
    if (!CLUB_ABBR[known[i]]) continue;
    known[i] = CLUB_ABBR[known[i]];
    if (known.join(' ').length <= max) return known.join(' ');
  }
  // keep whole words that fit, abbreviate the rest; years and numbers ("1910") are dropped rather than abbreviated
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i], tryW = out ? `${out} ${w}` : w;
    if (tryW.length <= max) { out = tryW; continue; }
    const ab = abbrWord(w), tryA = `${out} ${ab}`;
    out = !out ? w : ab && tryA.length <= max + 2 ? tryA : out;
    for (const r of words.slice(i + 1)) { const a2 = abbrWord(r); if (a2 && `${out} ${a2}`.length <= max + 2) out = `${out} ${a2}`; }
    break;
  }
  return out;
}

export function abbrFor(name) {
  const clean = name.replace(/^(FC|AC|AS|SC|SV|SK|FK|NK|HNK|KV|KRC|RSC|CD|UD|SD|CF|US|SS|VfB|VfL|TSV|IFK|AIK|GD|RC|OGC|AJ|1\.)\s+/i, '').replace(/\s+(FC|SK|FK|CF|IF|FF|BK|IL|SC|AFC|EC)$/i, '');
  const words = clean.split(/[\s-]+/).filter(w => w.length > 1);
  let a = words.length >= 2 && words[1].length > 2 && !/^(de|del|da|do|di|la|le|of)$/i.test(words[1]) ? words[0].slice(0, 2) + words[1][0] : words[0].slice(0, 3);
  return a.toLocaleUpperCase('tr').replace(/[^A-ZÇĞİÖŞÜÄËÏÉÈÁÍÓÚÑ]/g, '').padEnd(3, 'X').slice(0, 3);
}

/**
 * Club money & facilities at game start.
 * @param {{money:number, wage:number, tvPool:number, teams:number, fans:number, tier:number}} lg
 */
export function initFinances(W, rng, club, lg) {
  const sq = club.squad.map(id => W.players[id]);
  const squadValue = sq.reduce((s, p) => s + p.value, 0);
  const wageBill = (sq.reduce((s, p) => s + (p.con ? p.con.wage : 0), 0) + club.youthSquad.reduce((s, id) => s + (W.players[id].con?.wage || 0), 0)) * 52;
  const staffBill = club.staffIds.concat(club.managerId ? [club.managerId] : []).reduce((s, id) => s + ((W.people[id].contract?.wage || 0) * 52), 0);
  const tvShare = lg.tvPool / lg.teams * (0.7 + 0.6 * (club.rep / 100));
  // market-size estimate, pulled towards what the wage bill implies (geometric mean, as the career finance model does),
  // so cash and debt are on the same scale as the revenue the season economy actually pays out
  const raw = Math.max(tvShare * 1.6, 0.6 * squadValue * (0.7 + 0.3 * lg.money)) * rng.float(0.9, 1.1);
  const wb = wageBill + staffBill;
  let revenue = wb > 0 ? Math.sqrt(raw * (wb / 0.6)) : raw;
  revenue = Math.max(revenue, wb * 1.02);
  // db.json has no finance data: big clubs (rep ≥ 70) start with positive cash (3–25 % of revenue); smaller clubs may be
  // slightly overdrawn (down to −5 %). Debt: 20–35 % of clubs, 10–60 % of revenue (big clubs at most 45 %), never above revenue.
  const big = club.rep >= 70;
  const unit = revenue < 1e7 ? 1e4 : 1e5; // small (lower-division) clubs: round to 10k so rounding cannot break the ratios below
  const balance = Math.round((revenue * (big ? rng.float(0.03, 0.25) : rng.float(-0.05, 0.3))) / unit) * unit;
  // long-term (structural) debt lives in f.loan; f.debt is only the overdraft (−balance when negative), which career rewrites monthly
  const debt = rng.chance(lg.money < 0.5 ? 0.35 : 0.2) ? Math.round(revenue * rng.float(0.1, big ? 0.45 : 0.6) / unit) * unit : 0;
  const loan = debt > 0 ? { principal: debt, rate: Math.round(rng.float(0.025, 0.06) * 1000) / 1000, until: `${2026 + rng.int(4, 12)}-06-30` } : null;
  const transferBudget = Math.max(0, Math.round((revenue * 0.12 + Math.max(0, balance) * 0.25 - debt * 0.1) * (0.6 + 0.4 * lg.money) / 5e4) * 5e4);
  club.finance = {
    balance, transferBudget, wageBudget: Math.round(wageBill / 52 * rng.float(1.03, 1.1) / 100) * 100, income: {}, spend: {}, debt: Math.max(0, -balance), loan,
    sponsor: { name: '', yearly: Math.round(revenue * 0.14 / 1e4) * 1e4, until: `${2027 + rng.int(0, 2)}-06-30` },
    ticket: Math.round(8 + club.rep * 0.55 * (0.5 + lg.money)), revenueEst: Math.round(revenue / 1e5) * 1e5, squadValue, history: []
  };
  const fl = v => clamp(Math.round(v + rng.normal(0, 1.5)), 1, 20);
  club.facilities = { train: fl(club.rep / 6 + lg.money * 5 + 1), youth: fl(club.rep / 6.5 + lg.money * 3 + 2), recruit: fl(club.rep / 6 + lg.money * 4), juniorCoaching: fl(club.rep / 6.5 + lg.money * 3 + 2) };
  const demand = 1500 + 120 * Math.exp(0.075 * club.rep) * Math.pow(0.72, Math.max(0, (lg.tier || 1) - 1)) * lg.fans;
  club.fans = { mood: rng.int(52, 70), base: Math.round(Math.min(demand, club.stadium.seats * 1.1) / 100) * 100, ultras: rng.int(4, 18) };
  const ch = W.people[club.chairmanId];
  club.board = { confidence: 65, expectation: { league: 0, cup: 'R16', continental: null }, vision: [], patience: ch?.chair?.patience ?? 10, ambition: ch?.chair?.ambition ?? 10 };
}

/** Club reputation 0..100 from squad value, league standing and history. */
export function clubRep(squadValue, leagueRep, histBonus = 0) {
  const v = 23 * Math.log10(Math.max(1e5, squadValue) / 1e5);
  return clamp(Math.round(0.7 * v + 0.3 * leagueRep + histBonus), 3, 99);
}

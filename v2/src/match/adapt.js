// Adapter from the World schema (ARCHITECTURE section 2) to engine inputs.
// Engine never mutates world objects: it works on copies created here.
import { normTactics, pickXI } from './tactics.js';
import { FORMATIONS } from './roles.js';

/** Every attribute key the engine reads, with a neutral default. */
export const ATTR_KEYS = ['fin', 'lon', 'pas', 'cro', 'dri', 'fir', 'tec', 'hea', 'tck', 'mar', 'fk', 'pen', 'cor',
  'dec', 'ant', 'pos', 'otb', 'vis', 'com', 'cmp', 'con', 'wor', 'agg', 'bra', 'ldr', 'tea', 'fla', 'det',
  'pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum', 'nat', 'ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc'];

/** Trait ids the engine understands (player preferred moves). */
export const TRAITS = ['stepover', 'roulette', 'elastico', 'nutmeg', 'heel', 'rabona', 'feint', 'dragback', 'croqueta',
  'longshots', 'cutsinside', 'runsbehind', 'killerballs', 'dwells', 'onetwos', 'longthrow', 'powershot', 'finesse', 'chip',
  'divesin', 'staysonfeet', 'headers', 'holdsup', 'diver', 'flair', 'runswithball', 'hugsline', 'getsforward', 'staysback', 'playsshort', 'playslong',
  'switches', 'markstight', 'poacher', 'comesforcrosses', 'sweeper', 'quickdist', 'argues'];

/** World schema trait ids (src/world/schema.js TRAITS) → engine trait ids. Unknown ids pass through unchanged. */
export const TRAIT_MAP = {
  stepOver: 'stepover', heelFlick: 'heel', cutsInside: 'cutsinside', shootsFromDistance: 'longshots', placesShots: 'finesse', curlsBall: 'finesse',
  powerShots: 'powershot', triesKillerBalls: 'killerballs', dwellsOnBall: 'dwells', divesIntoTackles: 'divesin', staysOnFeet: 'staysonfeet',
  chipsKeeper: 'chip', beatsOffside: 'runsbehind', targetMan: 'holdsup', longThrow: 'longthrow', runsWithBall: 'runswithball', hugsLine: 'hugsline',
  getsForward: 'getsforward', staysBack: 'staysback', playsShort: 'playsshort', playsLong: 'playslong', switchesPlay: 'switches', marksTight: 'markstight',
  penaltyBoxPoacher: 'poacher', comesForCrosses: 'comesforcrosses', sweeperKeeper: 'sweeper', distributesQuickly: 'quickdist', arguesWithOfficials: 'argues',
};
/** A finite number, or `def` (null, undefined, '', NaN: values an old save or a half-built club can carry). */
const fin = (v, def) => { const n = v == null || v === '' ? NaN : +v; return Number.isFinite(n) ? n : def; };
/** A backroom staff value for the engine: a finite number in 0..20, otherwise `def` (old saves, missing staff). */
export const staffNum = (v, def) => { const n = v == null || v === '' ? NaN : +v; return Number.isFinite(n) ? Math.max(0, Math.min(20, n)) : def; };
const mapTraits = (ts) => new Set((ts || []).map((t) => TRAIT_MAP[t] || t));

/**
 * @param {any} p world Player
 * @returns {any} engine player record
 */
/**
 * World attribute scale (T1, world/ability.js AT_SCALE). Scale 2: CA = 15·mean − 30; the engine was calibrated on scale 1
 * (CA = 10·mean), so scale-2 values map back with a = 1.5·v − 3 (same CA → same engine level; clipped to 1..20 as before).
 * Teams say `atScale: 1` for old-scale data (the engine's own test fixtures); everything else is read as the current world scale.
 */
export const AT_SCALE_DEFAULT = 2;
export const toEngineAttr = (v, scale = AT_SCALE_DEFAULT) => (scale >= 2 ? 1.5 * v - 3 : v);

export function adaptPlayer(p, scale = AT_SCALE_DEFAULT) {
  const at = {};
  const src = p.at || {};
  for (const k of ATTR_KEYS) { const v = Number(src[k]); at[k] = Math.max(1, Math.min(20, v ? toEngineAttr(v, scale) : (p.pos?.includes('GK') ? (['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd'].includes(k) ? 10 : 6) : (['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc'].includes(k) ? 2 : 10)))); }
  const n = {}; for (const k of ATTR_KEYS) n[k] = at[k] / 20;
  const name = p.name || ('Oyuncu ' + p.id);
  const short = p.short || String(name).split(' ').slice(-1)[0];
  return {
    id: p.id, name, short, num: p.squadNo ?? null, pos: p.pos && p.pos.length ? p.pos : ['MC'], foot: p.foot || 'R', feet: p.feet || (p.foot === 'B' ? { l: 16, r: 16 } : p.foot === 'L' ? { l: 18, r: 8 } : { l: 8, r: 18 }), height: p.height || 180,
    at, n, cond: fin(p.cond, 100), sharp: fin(p.sharp, 100), morale: fin(p.morale, 60), traits: mapTraits(p.traits),
    injProne: fin(p.hid?.inj, 10) / 20, cons: fin(p.hid?.cons, 10) / 20, imp: fin(p.hid?.imp, 10) / 20, temp: fin(p.hid?.temp, 10) / 20, pres: fin(p.hid?.pres, 10) / 20,
    avail: !(p.inj && p.inj.type) && !(p.ban > 0) && p.avail !== false,
  };
}

/**
 * Adapt a team input. Accepts either a ready team ({players, xi, bench, tactics}) or a Club + players map.
 * @param {any} team {id,name,short,abbr,colors,players:Player[],xi?:id[],bench?:id[],tactics?,staff?:{setpiece?:number,coach?:number,fitness?:number,physio?:number,gk?:number,analyst?:number,assistant?:number}}
 * @param {any} [tactics]
 */
export function adaptTeam(team, tactics) {
  const t = normTactics(tactics || team.tactics || {});
  const scale = team.atScale ?? AT_SCALE_DEFAULT;
  const players = (team.players || []).map((p) => adaptPlayer(p, scale));
  let xi;
  if (team.xi && team.xi.length >= 11) {
    xi = team.xi.slice(0, 11).map((id) => players.find((p) => p.id == id)).filter(Boolean);
    if (xi.length < 11) xi = null;
  }
  if (!xi) xi = pickXI(players, t);
  const ids = new Set(xi.map((p) => p.id));
  let bench;
  if (team.bench) bench = team.bench.map((id) => players.find((p) => p.id == id)).filter((p) => p && !ids.has(p.id));
  else bench = autoBench(players.filter((p) => !ids.has(p.id) && p.avail), xi);
  return {
    id: team.id, name: team.name || 'Takım', short: team.short || team.name || 'TKM', abbr: team.abbr || (team.short || team.name || 'TKM').slice(0, 3).toUpperCase(),
    colors: team.colors || ['#c00', '#fff', '#000'], rep: team.rep ?? 50, tactics: t, xi, bench: bench.slice(0, 9),
    // backroom staff 1..20 (10 = neutral; analyst 0 = none → no preparation): see engine STAFF_FX
    // (anything that is not a finite number falls back to the neutral default: a NaN here froze the whole match)
    staff: { setpiece: staffNum(team.staff?.setpiece, 10), coach: staffNum(team.staff?.coach, 10), fitness: staffNum(team.staff?.fitness, 10), physio: staffNum(team.staff?.physio, 10),
      gk: staffNum(team.staff?.gk, 10), analyst: staffNum(team.staff?.analyst, 0), assistant: staffNum(team.staff?.assistant, 10) },
    familiarity: team.familiarity ?? 0.9, /* not passed = settled tactic (no familiarity effect) */ morale: fin(team.morale, 0.6), ai: team.ai !== false, style: team.style,
  };
}

/** Bench of 9: a GK, then best by ability covering lines. */
function autoBench(rest, xi) {
  const ab = (p) => avgAttr(p);
  const sorted = rest.slice().sort((a, b) => ab(b) - ab(a));
  const out = []; const gk = sorted.find((p) => p.pos.includes('GK'));
  if (gk) out.push(gk);
  for (const p of sorted) { if (out.length >= 9) break; if (p === gk || p.pos.includes('GK')) continue; out.push(p); }
  return out;
}

/** Average of key outfield (or GK) attributes 1..20. */
export function avgAttr(p) {
  const a = p.at;
  if (p.pos.includes('GK')) return (a.ref * 2 + a.han + a.one + a.aer + a.cmd + a.kic + a.pos + a.cmp) / 9;
  return (a.pas + a.fir + a.tec + a.dec + a.ant + a.pos + a.cmp + a.pac + a.acc + a.sta + a.str + a.wor + Math.max(a.fin, a.tck, a.dri) * 2) / 15;
}

export { FORMATIONS };

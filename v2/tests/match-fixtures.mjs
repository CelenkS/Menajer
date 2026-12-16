// Synthetic squads for match-engine tests and calibration (no real names).
import { makeRng } from '../src/match/geom.js';

const PROFILES = {
  GK: { ref: 3, han: 3, one: 2, aer: 2, cmd: 2, kic: 1, thr: 1, ecc: 0, pos: 2, cmp: 1, fin: -8, dri: -6, tck: -7, cro: -7, pac: -3, hea: -5, mar: -7, lon: -7, otb: -6, fla: -4 },
  DC: { tck: 3, mar: 3, hea: 3, pos: 3, jum: 2, str: 2, bra: 1, fin: -5, dri: -3, cro: -4, fla: -3, otb: -3, vis: -2, lon: -3 },
  DL: { tck: 2, mar: 2, pac: 2, acc: 1, sta: 2, cro: 1, pos: 1, fin: -4, hea: -1, fla: -1, otb: -1 },
  DM: { tck: 2, pos: 3, ant: 2, mar: 1, pas: 1, tea: 2, wor: 2, fin: -3, dri: -1, fla: -2, otb: -2 },
  MC: { pas: 3, vis: 2, fir: 1, tec: 1, dec: 2, sta: 1, wor: 1, tea: 1, hea: -1, mar: -1, jum: -1 },
  ML: { cro: 3, pac: 2, acc: 2, dri: 2, sta: 2, wor: 1, hea: -3, tck: -1, mar: -2, str: -2 },
  AML: { dri: 3, pac: 3, acc: 3, agi: 2, fla: 2, tec: 2, cro: 1, fin: 1, otb: 1, tck: -4, mar: -4, hea: -3, str: -2, pos: -3 },
  AMC: { pas: 2, vis: 3, tec: 3, fir: 2, dri: 2, fla: 2, lon: 1, fin: 1, otb: 1, tck: -4, mar: -4, hea: -2, pos: -3, str: -2 },
  ST: { fin: 4, otb: 3, cmp: 2, fir: 1, ant: 2, pac: 1, hea: 1, tck: -5, mar: -5, pos: -4, vis: -1, cro: -2 },
};
const SQUAD = ['GK', 'GK', 'DC', 'DC', 'DC', 'DC', 'DL', 'DR', 'DL', 'DM', 'DM', 'MC', 'MC', 'MC', 'ML', 'MR', 'AML', 'AMR', 'AMC', 'ST', 'ST', 'ST'];
const KEYS = ['fin', 'lon', 'pas', 'cro', 'dri', 'fir', 'tec', 'hea', 'tck', 'mar', 'fk', 'pen', 'cor', 'dec', 'ant', 'pos', 'otb', 'vis', 'com', 'cmp', 'con', 'wor', 'agg', 'bra', 'ldr', 'tea', 'fla', 'det',
  'pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum', 'nat', 'ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc'];
const GKK = new Set(['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc']);
const SKILLS = ['stepover', 'roulette', 'elastico', 'nutmeg', 'heel', 'rabona', 'feint', 'dragback', 'croqueta'];

let NEXT = 1;
/**
 * Make a synthetic team.
 * @param {number} level average attribute 6..18
 * @param {number|string} seed
 * @param {object} [o] {name, spread, mod: per-attribute bonus map, id}
 */
export function makeTeam(level, seed, o = {}) {
  const r = makeRng('team:' + seed);
  const id = o.id ?? NEXT++;
  const players = SQUAD.map((pos, i) => {
    const prof = PROFILES[pos] || PROFILES[pos.replace('R', 'L')] || PROFILES.MC;
    const lv = level + (i < 2 ? (i === 0 ? 0.5 : -1.5) : i >= 11 + 0 && [3, 8, 10, 13, 15, 17, 18, 21].includes(i) ? -1.2 : 0) + r.gauss() * (o.spread ?? 1.0);
    const at = {};
    for (const k of KEYS) {
      let v = lv + (prof[k] || 0) + r.gauss() * 1.6 + (o.mod?.[k] || 0);
      if (GKK.has(k) && pos !== 'GK') v = 1 + r.int(0, 3);
      at[k] = Math.max(1, Math.min(20, Math.round(v)));
    }
    const pos2 = pos === 'MR' ? ['MR'] : pos === 'AMR' ? ['AMR'] : pos === 'DR' ? ['DR'] : [pos];
    const traits = [];
    if (at.fla + at.dri + at.tec > 45 && r() < 0.7) traits.push(r.pick(SKILLS));
    if (at.fla + at.dri > 32 && r() < 0.35) traits.push(r.pick(SKILLS));
    if (at.lon > 14 && r() < 0.4) traits.push('longshots');
    return { id: id * 100 + i, name: 'O' + id + '-' + (i + 1), short: 'O' + (i + 1), pos: pos2, foot: r() < 0.25 ? 'L' : 'R', height: pos === 'DC' || pos === 'GK' ? 186 + r.int(-4, 8) : 178 + r.int(-8, 10), squadNo: i + 1,
      at, hid: { inj: r.int(4, 16), cons: r.int(6, 16), imp: r.int(6, 16), temp: r.int(6, 16), pres: r.int(6, 16) }, traits, cond: 100, sharp: 100, morale: 60 };
  });
  return { id, name: o.name || 'Takım ' + id, short: o.name || 'T' + id, abbr: 'T' + id, colors: ['#c00', '#fff', '#000'], players, rep: level * 5, tactics: o.tactics, staff: o.staff, atScale: 1 /* engine-scale attributes (CA = 10·mean) */ };
}

/** Average outfield attribute of a team (strength measure). */
export function teamLevel(team) {
  const xs = team.players.slice(0, 20).map((p) => Object.values(p.at).reduce((a, b) => a + b, 0) / Object.keys(p.at).length);
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

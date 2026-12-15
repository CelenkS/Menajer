// Menajer 26 — player generation for career needs (youth intakes, regens, free-agent top-ups, sandbox) (T4).
// World creation is T1's (world/gen-*.js). This generator follows the same schema and the db scale:
// key attribute ≈ 2.3 + 0.058·(ca + 85), other attributes ≈ 5 lower.
import { clamp, gauss, pick, KEY_ATTR, ALL_ATTR, ATTR, SLOT_OF, newEntityId, seasonOf } from './util.js';

const NAMES = {
  TR: { f: 'Ahmet Mehmet Mustafa Emre Burak Can Kaan Arda Kerem Yusuf Eren Berk Mert Onur Hakan Oğuz Furkan Enes Batuhan Umut Cenk Barış Doğukan Alper Taha Efe Ömer Halil Sinan Tolga Emirhan Yiğit Selim Bora Deniz Koray Uğur Ozan Çağan Rüzgar'.split(' '), l: 'Yılmaz Kaya Demir Şahin Çelik Yıldız Yıldırım Öztürk Aydın Özdemir Arslan Doğan Kılıç Aslan Çetin Kara Koç Kurt Özkan Şimşek Polat Korkmaz Güneş Aktaş Tekin Bulut Keskin Ünal Turan Ekinci Akın Bozkurt Sarı Avcı Uçar Tuna Kaplan Altun Taş Erdem'.split(' ') },
  EN: { f: 'James Jack Harry Oliver Charlie George Thomas Joe Lewis Ben Sam Daniel Luke Ryan Adam Callum Kieran Josh Liam Connor Jordan Tom Alfie Max Jake Ethan Owen'.split(' '), l: 'Smith Jones Taylor Brown Williams Wilson Johnson Davies Robinson Wright Thompson Evans Walker White Roberts Green Hall Wood Jackson Clarke Hughes Edwards Harris Turner Cooper Hill Ward Morris'.split(' ') },
  ES: { f: 'Pablo Álvaro Sergio Javier Daniel Adrián Carlos Iván Rubén Raúl Alejandro Diego Marcos Hugo Mario Jorge Víctor Unai Iker Aitor'.split(' '), l: 'García Fernández González Rodríguez López Martínez Sánchez Pérez Gómez Martín Jiménez Ruiz Hernández Díaz Moreno Muñoz Álvarez Romero Navarro Torres'.split(' ') },
  DE: { f: 'Lukas Leon Jonas Felix Maximilian Paul Niklas Tim Jan Finn Moritz Julian Tobias Florian Marcel Philipp Fabian Nico Simon'.split(' '), l: 'Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Koch Richter Klein Wolf Schröder Neumann Schwarz Braun'.split(' ') },
  NL: { f: 'Daan Sem Lucas Levi Finn Milan Jesse Thijs Bram Lars Ruben Stijn Joost Teun Niels Sven'.split(' '), l: 'de Jong Jansen de Vries van den Berg Bakker Visser Smit Meijer de Boer Mulder Bos Vos Peters Hendriks Dekker'.split(' ') },
  BR: { f: 'Gabriel Lucas Mateus Pedro Rafael Thiago Gustavo Felipe Bruno Diego Vinícius Caio Igor Renan'.split(' '), l: 'Silva Santos Oliveira Souza Lima Pereira Costa Ferreira Alves Rocha Ribeiro Carvalho Gomes Martins'.split(' ') },
};
export const nameFor = (nat, rng) => { const n = NAMES[nat] || NAMES.TR; return `${pick(rng, n.f)} ${pick(rng, n.l)}`; };
const POS_W = [['GK', 8], ['DC', 16], ['DL', 7], ['DR', 7], ['DM', 8], ['MC', 14], ['ML', 4], ['MR', 4], ['AMC', 7], ['AML', 6], ['AMR', 6], ['ST', 13]];
export function randomPos(rng) { let t = 0; for (const [, w] of POS_W) t += w; let r = rng() * t; for (const [p, w] of POS_W) { r -= w; if (r <= 0) return p; } return 'MC'; }
const SECOND = { DC: ['DM', 'DR', 'DL'], DL: ['ML', 'DC'], DR: ['MR', 'DC'], DM: ['MC', 'DC'], MC: ['DM', 'AMC'], ML: ['AML', 'DL'], MR: ['AMR', 'DR'], AMC: ['MC', 'ST'], AML: ['ML', 'ST', 'AMR'], AMR: ['MR', 'ST', 'AML'], ST: ['AMC', 'AML', 'AMR'], GK: [] };

export const keyLevel = (ca) => 2.3 + 0.058 * (ca + 85);

/**
 * Create a Player entity (schema of ARCHITECTURE §2) and insert it into W.players.
 * @param {{age:number, ca:number, pa:number, pos?:string, nat?:string, clubId?:number|null, born?:string, nameFn?:Function}} o
 */
export function genPlayer(W, rng, o) {
  const pos = o.pos || randomPos(rng);
  const slot = SLOT_OF[pos];
  const key = new Set(KEY_ATTR[slot]);
  const kl = keyLevel(o.ca);
  const at = {};
  for (const k of ALL_ATTR) {
    const gkAttr = ATTR.gk.includes(k);
    let base = key.has(k) ? kl : kl - 5;
    if (slot === 'GK' && !gkAttr && ATTR.tech.includes(k)) base = kl - 9;
    if (slot !== 'GK' && gkAttr) base = 2;
    at[k] = clamp(Math.round(base + gauss(rng) * 1.8), 1, 20);
  }
  const h = () => clamp(Math.round(10 + gauss(rng) * 3.6), 1, 20);
  const hid = { prof: h(), amb: h(), loy: h(), pres: h(), temp: h(), cons: h(), imp: h(), inj: h(), adapt: h(), spor: h() };
  const y = seasonOf(W.date) - o.age;
  const born = o.born || `${y}-${String(1 + Math.floor(rng() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rng() * 28)).padStart(2, '0')}`;
  const id = newEntityId(W);
  const nat = o.nat || 'TR';
  const name = (o.nameFn || nameFor)(nat, rng);
  const posList = [pos]; if (SECOND[pos].length && rng() < 0.55) posList.push(pick(rng, SECOND[pos]));
  const p = {
    id, name, short: name.split(' ').slice(-1)[0], born, nat, nat2: null, pos: posList, foot: rng() < 0.24 ? 'L' : rng() < 0.08 ? 'B' : 'R',
    height: Math.round(slot === 'GK' ? 188 + gauss(rng) * 4 : slot === 'DC' ? 186 + gauss(rng) * 4 : 179 + gauss(rng) * 6),
    clubId: o.clubId ?? null, squadNo: null, at, hid, ca: o.ca, pa: Math.max(o.ca, o.pa), rep: { local: 0, world: 0 },
    con: null, value: 0, cond: 100, sharp: 60, morale: 65, happy: {}, inj: null, ban: 0, stats: {}, traits: [],
  };
  W.players[id] = p;
  return p;
}

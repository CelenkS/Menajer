// Menajer 26 — player generation for career needs (youth intakes, regens, free-agent top-ups, sandbox) (T4).
// World creation is T1's (world/gen-*.js); this delegates to T1's genPlayer so the CA scale is T1's
// (CA = 15 × importance-weighted attribute mean − 30, world/ability.js, scale v2).
import { pick, seasonOf } from './util.js';
import { genPlayer as t1GenPlayer } from '../world/gen-common.js';
import { Rng } from '../core/rng.js';
import { levelOfCA } from '../world/ability.js';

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
const SECOND_UNUSED = { DC: ['DM', 'DR', 'DL'], DL: ['ML', 'DC'], DR: ['MR', 'DC'], DM: ['MC', 'DC'], MC: ['DM', 'AMC'], ML: ['AML', 'DL'], MR: ['AMR', 'DR'], AMC: ['MC', 'ST'], AML: ['ML', 'ST', 'AMR'], AMR: ['MR', 'ST', 'AML'], ST: ['AMC', 'AML', 'AMR'], GK: [] };

/** Approximate key-attribute level for a CA on T1's scale (CA = 10 × weighted attribute mean). */
export const keyLevel = (ca) => levelOfCA(ca) + 2.5; // T1 scale v2 (was ca / 10 + 1.5)

/** Wrap a plain `() => float` rng into T1's Rng interface (next/int/float/chance/pick/weighted/normal) without touching W.rng. */
export function rngShim(rng) {
  if (rng && typeof rng.next === 'function') return rng;
  return new Rng({ s: Math.floor(rng() * 4294967296) | 0 });
}

/**
 * Create a Player via T1's generator (world/gen-common.genPlayer) so attributes, CA (computeCA), positions,
 * traits, face and contract shape are identical to world-generated players. Names come from
 * `o.nameFn(nat, rng)` / ctx.nameFn (T1 can pass its pools) or the small built-in pools.
 * @param {{age:number, ca:number, pa:number, pos?:string, nat?:string, clubId?:number|null, born?:string, nameFn?:Function, youth?:boolean}} o
 */
export function genPlayer(W, rng, o) {
  const pos = o.pos || randomPos(rng);
  const nat = o.nat || 'TR';
  const full = (o.nameFn || nameFor)(nat, rng);
  const name = typeof full === 'object' ? full : (() => { const parts = String(full).split(' '); const last = parts.slice(1).join(' ') || parts[0]; const first = parts.length > 1 ? parts[0] : ''; return { first, last, name: full, short: first ? `${first[0]}. ${last}` : last }; })();
  const r = rngShim(rng);
  if (W.seq == null) W.seq = W.nextId || 1;
  const born = o.born || `${seasonOf(W.date) - o.age}-${String(1 + Math.floor(rng() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rng() * 28)).padStart(2, '0')}`;
  const p = t1GenPlayer(W, r, { pos, born, age: o.age, ca: Math.round(o.ca), pa: o.pa ? Math.round(o.pa) : null, nat, clubId: null, name, youth: !!o.youth });
  p.clubId = o.clubId ?? null;
  p.con = null; p.value = 0;
  if (p.pa < p.ca) p.pa = p.ca;
  return p;
}

/**
 * World generation (T1): real mode (data/db.json: 38 leagues, 670 clubs, 19,920 players) and virtual mode
 * (same real countries and cities, fictional clubs/players/people/stadiums, calibrated on the real distributions).
 *
 *   import { generateWorld } from './world/generate.js';
 *   const W = await generateWorld({ mode: 'real' | 'virtual', seed: 12345 });
 *
 * Both modes produce the same shapes (world/schema.js) and then call season/setup.js to create the 2026/27 season.
 * @module world/generate
 */
import { createWorld, createClub } from './schema.js';
import { stream } from '../core/rng.js';
import { nextId } from '../core/ids.js';
import { clamp } from '../core/util.js';
import { loadData } from './data.js';
import { buildCountries, nationIndex } from './countries.js';
import { makeName, setFamous } from './names.js';
import { caFromReal, marketValue } from './valuation.js';
import { AT_SCALE } from './ability.js';
import { FACE_V } from './appearance.js';
import { DB_POS, genPlayer, ageAt, assignSquadRoles, assignNumbers, staffClub, genPerson, colorsFor, kitFor, crestFor, abbrFor, initFinances, shortName, clubRep, START_DATE, repFor } from './gen-common.js';
import { setupWorldSeason } from '../season/setup.js';
import { townNamer, realPlaceNames, normPlace } from './towns.js';
import { runSliced, drain } from '../core/sched.js';

const SEASON = 2026;
/** Typical first-XI CA of tier-2 leagues without player data (calibrated against their tier-1). */
const TIER2_LEVEL = { EN: 120, DE: 112, ES: 107, IT: 104, FR: 99, TR: 93 };
/** Tier 3/4 first-XI CA (lower leagues: honest, physical, limited players; a long climb to the top); EN tier 5 = non-league pool. */
const TIER_LEVEL = { EN: [0, 0, 120, 99, 86, 77] };
/** Tier-2 level of countries without an entry above: this share of the top league's typical first XI (EN/DE/ES ≈ 0.77). */
const TIER2_SHARE = 0.76;
/** Lower leagues: strong, hard-working, direct players with rougher technique (a scout's view of the 3rd/4th tier). */
const LOWER_TILT = { str: 1.5, sta: 1.2, agg: 1.5, jum: 1, wor: 1, tec: -1.5, fir: -1.2, fla: -1.2, vis: -1, cmp: -1, dec: -0.6 };
const tier2Level = (ctx, code) => TIER2_LEVEL[code] || (ctx.t1Level && ctx.t1Level[code] ? Math.round(ctx.t1Level[code] * TIER2_SHARE) : 95);
const tierBase = (ctx, code, tier) => tier === 1 ? 108 : tier === 2 ? tier2Level(ctx, code) : (TIER_LEVEL[code]?.[tier] || Math.max(60, tier2Level(ctx, code) - 15 * (tier - 2)));
const NEED = { GK: 3, DC: 4, DL: 2, DR: 2, DM: 2, MC: 3, AMC: 2, AML: 2, AMR: 2, ST: 3 };
/** Lower divisions outside the big six countries carry leaner squads (about 22–25 seniors, as in real second tiers; also keeps saves small). */
const NEED_LEAN = { GK: 2, DC: 4, DL: 2, DR: 2, DM: 2, MC: 3, AMC: 1, AML: 2, AMR: 2, ST: 2 };
const BIG_SIX = new Set(['EN', 'ES', 'IT', 'DE', 'FR', 'TR']);
const isLean = (code, tier) => tier >= 2 && !BIG_SIX.has(code);
/** Reserve sides ("X B", "X II", or the data pack's bTeams list) field young squads. */
const isReserve = (ctx, name) => /\s(B|II)$/.test(name) || !!(ctx.data.realclubs.bTeams && ctx.data.realclubs.bTeams[name]);
/** Historically big clubs: reputation bonus in real mode (identity, not data). */
const HISTORY_BONUS = { 'Galatasaray': 6, 'Fenerbahçe': 6, 'Beşiktaş': 5, 'Trabzonspor': 3, 'Real Madrid': 5, 'Barcelona': 4, 'Bayern Münih': 4, 'Juventus': 4, 'Milan': 5, 'Inter': 3,
  'Manchester United': 4, 'Liverpool': 3, 'Ajax': 6, 'Benfica': 5, 'Porto': 5, 'Sporting CP': 3, 'Celtic': 5, 'Rangers': 5, 'Boca Juniors': 6, 'River Plate': 6, 'Flamengo': 4,
  'Olympiakos': 4, 'Panathinaikos': 3, 'PSV Eindhoven': 3, 'Feyenoord': 3, 'Anderlecht': 3, 'Club Brugge': 2, 'Dinamo Zagreb': 3, 'Kızılyıldız': 4, 'Partizan': 3, 'Dinamo Kiev': 4,
  'Şahtar Donetsk': 3, 'Spartak Moskova': 3, 'Sparta Prag': 2, 'Slavia Prag': 2, 'Kopenhag': 2, 'Marsilya': 3, 'Napoli': 2, 'Roma': 2, 'Atlético Madrid': 2, 'Borussia Dortmund': 3, 'Arsenal': 2, 'Chelsea': 2, 'Al-Hilal': 3 };

/**
 * @param {{mode:'real'|'virtual', seed:number, data?:Object}} opt
 * @returns {Promise<Object>} W
 */
export async function generateWorld(opt) {
  const data = opt.data || await loadData();
  const gen = generateGen({ ...opt, data });
  if (opt.sync) return drain(gen);
  // sliced: the UI keeps painting; onProgress(fraction 0..1, Turkish label)
  const onTick = opt.onProgress ? v => v && opt.onProgress(v.f, v.label) : undefined;
  const W = await runSliced(gen, { sliceMs: opt.sliceMs ?? 30, onTick });
  if (opt.onProgress) opt.onProgress(1, 'Dünya hazır');
  return W;
}

/** Generation as a generator: yields {f, label} progress points between clubs and phases. */
function* generateGen(opt) {
  const data = opt.data;
  const W = createWorld({ seed: opt.seed >>> 0, mode: opt.mode, date: START_DATE, season: SEASON });
  buildCountries(W, data);
  const rng = stream(W, 'world');
  const ctx = makeCtx(W, data, rng);
  yield { f: 0.02, label: 'Ülkeler ve ligler' };
  if (opt.mode === 'virtual') {
    ctx.banned = realPlaceNames(data); ctx.clubNames = new Set(data.db ? data.db.clubs.map(c => normPlace(c[1])) : []);
    yield* buildVirtual(ctx);
  } else yield* buildReal(ctx);
  yield { f: 0.72, label: 'Kulüpler tamamlanıyor' };
  ctx.finished = 0;
  yield* finishClubs(ctx);
  yield { f: 0.8, label: 'Menajerler ve serbest oyuncular' };
  genAgents(ctx);
  genFreeAgents(ctx);
  yield { f: 0.86, label: 'Teknik ekipler' };
  genFreeStaff(ctx);
  yield { f: 0.9, label: 'Fikstür ve kupalar' };
  setupWorldSeason(W, { initial: true, leagueDefs: ctx.leagueDefs, data });
  (W.ext ||= {}).atScale = AT_SCALE;
  W.ext.faceV = FACE_V;
  return W;
}

function makeCtx(W, data, rng) {
  const lc = data.countries.leagueCountries;
  const realToCountry = {};
  for (const code in lc) lc[code].real.forEach((r, i) => { realToCountry[r] = { code, tier: i + 1 }; });
  const pools = data.names;
  const poolOf = nat => pools[W.countries[nat]?.nameStyle] || pools.en;
  const league = code => ({ valueLevel: lc[code].valueLevel, wage: lc[code].wage, money: lc[code].money, fans: lc[code].fans });
  // generated players never carry a real player's full name (real-mode squads keep theirs from the data pack)
  const realNames = new Set(data.db ? data.db.players.map(p => p[1]) : []);
  setFamous(data.db); // nor a famous player's distinctive surname (world/names.js)
  return { W, data, rng, lc, realToCountry, poolOf, league, leagueDefs: [], natIdx: nationIndex(data), realClubs: data.realclubs.clubs, realNames, built: 0 };
}

// =====================================================================================================
// Real-data derivation (also used as virtual-mode calibration templates)
// =====================================================================================================
/** Per db club: derived player templates [{pos, age, ca, nat, raw}] */
function deriveTemplates(ctx) {
  const { data, realToCountry, lc } = ctx;
  const byClub = new Map();
  const clubLg = new Map(data.db.clubs.map(c => [c[0], c[2]]));
  for (const r of data.db.players) {
    const [srcId, name, dob, pos, foot, height, natName, vk, peakK, contract, club, apps, mins, goals, ast, yc, rc, caps] = r;
    const lgKey = clubLg.get(club); if (!lgKey) continue;
    const L = realToCountry[lgKey]; if (!L) continue;
    const born = /^\d{4}-\d{2}-\d{2}$/.test(dob) ? dob : '1998-01-01';
    const age = ageAt(born);
    const ca = caFromReal({ vk, peakK, age, mins, apps, caps, valueLevel: lc[L.code].valueLevel * (L.tier === 2 ? 0.95 : 1) });
    const nat = ctx.natIdx.byDb[natName] || L.code;
    const t = { srcId, name, born, age, pos: DB_POS[pos] || 'MC', dbPos: pos, foot, height, nat, vk, peakK, contract, mins, apps, goals, ast, yc, rc, caps, ca };
    if (!byClub.has(club)) byClub.set(club, []);
    byClub.get(club).push(t);
  }
  return byClub;
}

/** Typical first-XI CA of each country's top league in the data pack: calibrates generated lower tiers. */
function t1Levels(ctx, templates) {
  const out = {};
  for (const code in ctx.lc) {
    const key = ctx.lc[code].real[0];
    const xs = [];
    for (const c of ctx.data.db.clubs) {
      if (c[2] !== key) continue;
      const t = (templates.get(c[0]) || []).map(x => x.ca).sort((a, b) => b - a);
      if (t.length >= 11) xs.push(t.slice(0, 11).reduce((s, x) => s + x, 0) / 11);
    }
    if (xs.length) out[code] = xs.reduce((s, x) => s + x, 0) / xs.length;
  }
  return out;
}

/** Stat-based attribute tilts from real numbers. */
function tiltOf(t) {
  if (!t.mins || t.mins < 500) return null;
  const m90 = t.mins / 90, g90 = t.goals / m90, a90 = t.ast / m90;
  const st = t.pos === 'ST', gk = t.pos === 'GK';
  return {
    fin: clamp((g90 - (st ? 0.38 : gk ? 0 : 0.12)) * 6, -2, 3), otb: clamp((g90 - (st ? 0.38 : 0.12)) * 3, -1, 2),
    pas: clamp((a90 - 0.12) * 5, -1, 2), vis: clamp((a90 - 0.12) * 6, -1, 2.5), cro: clamp((a90 - 0.1) * 4, -1, 2),
    agg: clamp(((t.yc + 3 * t.rc) / m90) * 7, 0, 4), sta: clamp((t.mins / Math.max(1, t.apps) - 65) / 10, -1.5, 1.5)
  };
}
function splitName(full) {
  const parts = String(full).trim().split(/\s+/);
  if (parts.length === 1) return { first: '', last: parts[0], name: parts[0], short: parts[0] };
  const first = parts[0], last = parts.slice(1).join(' ');
  return { first, last, name: full, short: `${first[0]}. ${last}` };
}

// =====================================================================================================
// Real mode
// =====================================================================================================
function* buildReal(ctx) {
  const { W, data, rng, realToCountry, lc } = ctx;
  const templates = deriveTemplates(ctx);
  ctx.t1Level = t1Levels(ctx, templates);
  // clubs without any player data (lower divisions): strength order inside their league from the pack's club value
  const valRank = new Map();
  const byLg = {};
  for (const c of data.db.clubs) (byLg[c[2]] ||= []).push(c);
  for (const k in byLg) byLg[k].slice().sort((a, b) => (b[3] || 0) - (a[3] || 0)).forEach((c, i, arr) => valRank.set(c[0], [i, arr.length]));
  // leagues
  for (const [key, , , tier] of data.db.leagues) {
    const L = realToCountry[key]; if (!L) continue;
    ctx.leagueDefs.push({ key, country: L.code, tier: tier || L.tier, teams: [] });
  }
  const defByKey = Object.fromEntries(ctx.leagueDefs.map(d => [d.key, d]));
  for (const [srcId, name, lgKey, valK, stad, seats, coach, full] of data.db.clubs) {
    const L = realToCountry[lgKey]; if (!L) continue;
    const known = ctx.realClubs[name];
    const colors = known ? [known[0], known[1], '#FFFFFF'] : colorsFor(rng);
    if (known && colors[2] === colors[0]) colors[2] = '#111827';
    const city = known ? known[2] : guessCity(name, W.countries[L.code].cities, stad) || W.countries[L.code].cities[0];
    const club = makeClub(ctx, { name, full: full || name, country: L.code, city, colors, stadium: stad || `${city} Stadyumu`, seats: seats || 8000 + rng.int(0, 12000) });
    club.ext.srcId = srcId;
    club.ext.coach = coach || null;
    club.ext.valK = valK;
    defByKey[lgKey].teams.push(club.id);
    const lg = ctx.league(L.code);
    const used = new Set();
    for (const t of templates.get(srcId) || []) {
      const nm = splitName(t.name);
      const untilYear = t.contract && t.contract >= 2027 ? t.contract : 2027 + rng.int(0, 2);
      const p = genPlayer(W, rng, { avoid: ctx.realNames, pos: t.pos, born: t.born, age: t.age, ca: t.ca, nat: t.nat, clubId: club.id, height: t.height || null, foot: t.foot === 'B' ? 'B' : t.foot === 'L' ? 'L' : 'R',
        name: nm, pool: ctx.poolOf(t.nat), league: lg, tilt: tiltOf(t), value: t.vk * 1000, peak: (t.peakK || 0) * 1000, untilYear, caps: t.caps, cards90: t.mins > 500 ? (t.yc + 3 * t.rc) / (t.mins / 90) : 0,
        real: { srcId: t.srcId }, talentBias: t.vk > 5000 && t.age < 22 ? 0.2 : 0 });
      if (t.dbPos === 'SS') { p.posR.AMC = Math.max(p.posR.AMC || 0, 17); }
      if (t.dbPos === 'SS') p.pos = Object.keys(p.posR).filter(k => p.posR[k] >= 15).sort((a, b) => p.posR[b] - p.posR[a]);
      used.add(p.last);
      p.career = [];
      club.squad.push(p.id);
    }
    // squad level used for fillers
    const cas = club.squad.map(id => W.players[id].ca).sort((a, b) => b - a);
    const tier = defByKey[lgKey].tier;
    if (!cas.length) {
      // a club with no player data: a generated (fictional) squad at its division's level, spread by club value
      const [k, size] = valRank.get(srcId) || [0, 1];
      const reserve = isReserve(ctx, name);
      const level = tierBase(ctx, L.code, tier) + (size - k) / size * 14 - 7 + rng.normal(0, 3) - (reserve ? 3 : 0);
      genLowerSquad(ctx, club, level, tier, used, reserve);
    } else {
      const level = cas.length >= 14 ? cas.slice(0, 11).reduce((s, x) => s + x, 0) / 11 : (L.tier === 2 ? TIER2_LEVEL[L.code] || 95 : 110) + rng.normal(0, 5);
      fillSquad(ctx, club, level, used, cas.length >= 14 ? 6 : 0);
    }
    yield { f: 0.04 + 0.66 * (++ctx.built / data.db.clubs.length), label: 'Kulüpler ve kadrolar' };
  }
  // Real mode plays every division virtual mode has (cfg.realDepth can cap it): divisions in the data pack keep their
  // real clubs; divisions without data (the 2nd tier of Denmark, Austria, Sweden...) and the non-league pool below the
  // bottom division get invented clubs in invented towns with generated players, as in virtual mode, at the level the
  // lower-league system gives that tier (tierBase: a share of the country's real top-division level).
  ctx.banned = realPlaceNames(data); ctx.clubNames = new Set(data.db.clubs.map(c => normPlace(c[1])));
  for (const code in lc) {
    const cfg = lc[code];
    const depth = Math.min(cfg.virtual.length, cfg.realDepth ?? cfg.virtual.length);
    const builtTiers = ctx.leagueDefs.filter(d => d.country === code).length;
    if (depth <= builtTiers && !cfg.nonLeague) continue;
    const town = townNamer(code, rng, ctx.banned);
    const cityW = Array.from({ length: 24 }, () => ({ n: town(), w: 1, used: 0, districts: null }));
    const usedNames = new Set(Object.values(W.clubs).filter(c => c.country === code).map(c => c.name));
    for (let ti = builtTiers; ti < depth; ti++) {
      const def = { key: `${code}${ti + 1}`, country: code, tier: ti + 1, teams: [] };
      ctx.leagueDefs.push(def);
      genTierClubs(ctx, def, cfg.virtual[ti], cityW, usedNames);
    }
    if (cfg.nonLeague) genNonLeague(ctx, code, Math.max(depth, builtTiers) + 1, cityW, usedNames);
  }
}

/**
 * Non-league pool of a country whose bottom division relegates out of the league system (England): a few generated
 * clubs one level below the bottom tier. They play no fixtures; each season the clubs that drop out join the pool and
 * as many pool clubs come up (season/run.js), so the number of clubs stays constant.
 */
function genNonLeague(ctx, code, tier, cityW, usedNames) {
  const def = { key: `${code}-NL`, country: code, tier, teams: [], pool: true };
  ctx.leagueDefs.push(def);
  genTierClubs(ctx, def, ctx.lc[code].nonLeague.clubs || 6, cityW, usedNames);
  for (const id of def.teams) ctx.W.clubs[id].ext.poolSince = SEASON - 1;
}

/** Ground capacity of a generated lower-division club. */
const lowerSeats = (rng, code, tier) => Math.round((tier >= 5 ? rng.float(1500, 5000) : tier >= 3 ? rng.float(2500, 11000) : isLean(code, tier) ? rng.float(3000, 12000) : rng.float(5000, 22000)) / 100) * 100;

/** Generated squad of a lower-division club around `level` (lean squads outside the big six, young reserve sides). */
function genLowerSquad(ctx, club, level, tier, used, reserve = false) {
  const { W, rng } = ctx;
  const code = club.country, lean = isLean(code, tier) || reserve;
  ctx.tierTilt = tier >= 3 ? LOWER_TILT : null;
  ctx.need = lean ? NEED_LEAN : NEED;
  ctx.ageShift = reserve ? -5 : 0;
  fillSquad(ctx, club, level, used, 0);
  ctx.tierTilt = null; ctx.need = NEED; ctx.ageShift = 0;
  const lg = ctx.league(code);
  for (let i = 0, n = lean ? 2 : 3; i < n; i++) { const pos = rng.pick(Object.keys(NEED)); const p = genPlayer(W, rng, { avoid: ctx.realNames, pos, age: rng.int(18, 21), ca: clamp(Math.round(level - 25 + rng.normal(0, 8)), 35, 150), nat: code, clubId: club.id, pool: ctx.poolOf(code), league: lg, used }); club.squad.push(p.id); }
  if (lean) club.ext.lean = 1;
}

/** Clubs of a league without real templates, spread around the tier's level. */
function genTierClubs(ctx, def, size, cityW, usedNames) {
  const { rng } = ctx; const code = def.country, tier = def.tier;
  for (let k = 0; k < size; k++) {
    const { name, city } = virtualClubName(ctx, code, cityW, usedNames, tier);
    const colors = colorsFor(rng);
    const seats = lowerSeats(rng, code, tier);
    const club = makeClub(ctx, { name, full: name, country: code, city, colors, stadium: stadiumName(ctx, code, city), seats });
    def.teams.push(club.id);
    const used = new Set();
    const level = tierBase(ctx, code, tier) + (size - k) / size * 14 - 7 + rng.normal(0, 3);
    genLowerSquad(ctx, club, level, tier, used);
  }
}

function guessCity(name, cities, stad) {
  for (const c of cities) if (name.includes(c) || (stad && stad.includes(c))) return c;
  const first = name.replace(/^(FC|AC|AS|SC|SV|SK|FK|NK|HNK|KV|CD|UD|RC|1\. FC|Real|Atlético|Deportivo|Club)\s+/i, '').split(/[\s-]/)[0];
  return first && first.length > 3 ? first.replace(/spor$/i, '') : null;
}

function makeClub(ctx, s) {
  const { W, rng } = ctx;
  const id = nextId(W);
  const short = shortName(s.name);
  const club = createClub({ id, name: s.name, short, abbr: abbrFor(s.name), full: s.full || s.name, colors: s.colors, country: s.country, city: s.city, founded: s.founded || rng.int(1890, 1985) });
  club.kit = kitFor(rng, s.colors);
  club.stadium = { name: s.stadium, seats: s.seats, kind: s.seats > 40000 ? 'modern' : s.seats > 15000 ? (rng.chance(0.5) ? 'modern' : 'classic') : rng.chance(0.25) ? 'athletics' : 'small', age: rng.int(3, 70), owned: rng.chance(0.6), pitch: rng.int(12, 19) };
  club.identity = { nameStyle: W.countries[s.country].nameStyle, youthNat: s.country, profile: 'balanced' };
  W.clubs[id] = club;
  return club;
}

/** Fill a club up to the NEED template with generated players around `level` (first-XI CA). */
function fillSquad(ctx, club, level, used, below = 0) {
  const { W, rng } = ctx;
  const have = {};
  for (const id of club.squad) { const p = W.players[id]; have[p.pos[0]] = (have[p.pos[0]] || 0) + 1; }
  // map near-equivalents so a club with ML/MR does not get extra wingers
  have.AML = (have.AML || 0) + (have.ML || 0) * 0.5; have.AMR = (have.AMR || 0) + (have.MR || 0) * 0.5;
  have.DL = (have.DL || 0) + (have.WBL || 0); have.DR = (have.DR || 0) + (have.WBR || 0);
  const lg = ctx.league(club.country);
  const pool = ctx.poolOf(club.country);
  let slot = 0;
  const need = ctx.need || NEED;
  for (const pos in need) {
    const n = Math.ceil(need[pos] - (have[pos] || 0));
    for (let i = 0; i < n; i++, slot++) {
      const starter = (have[pos] || 0) + i < Math.ceil(need[pos] / 2);
      const age = clamp(Math.round(rng.normal((starter ? 26 : 23) + (ctx.ageShift || 0), ctx.ageShift ? 2 : 4)), 17, 35);
      const ca = clamp(Math.round(level - below + (starter ? rng.normal(0, 7) : rng.normal(-12, 8)) - (age < 21 ? (21 - age) * 3 : 0)), 35, 185);
      const nat = rng.chance(foreignShare(club.country)) ? foreignNat(ctx, club.country) : club.country;
      const p = genPlayer(W, rng, { avoid: ctx.realNames, pos, age, ca, nat, clubId: club.id, pool: nat === club.country ? pool : ctx.poolOf(nat), league: lg, used, tilt: ctx.tierTilt || undefined });
      club.squad.push(p.id);
    }
  }
}
const FOREIGN = { EN: .62, ES: .4, IT: .6, DE: .55, FR: .5, TR: .45, PT: .6, NL: .45, BE: .6, SC: .5, SA: .35, US: .5, AT: .4, CH: .45, GR: .6, CY: .7 };
const foreignShare = code => FOREIGN[code] ?? 0.25;
const FOREIGN_SRC = { EU: [['BR', 6], ['AR', 3], ['FR', 5], ['PT', 3], ['ES', 4], ['NL', 2], ['SN', 2], ['CI', 2], ['NG', 2], ['RS', 3], ['HR', 2], ['DK', 1], ['SE', 1], ['GH', 1], ['MA', 2], ['BE', 2], ['DE', 2], ['PL', 1], ['CO', 1], ['UY', 1], ['BA', 1], ['AL', 1], ['GE', 1], ['ML', 1], ['CM', 1], ['AT', 1], ['CH', 1], ['NO', 1], ['IT', 1], ['EN', 1], ['SK', 1], ['CZ', 1], ['UA', 1], ['JP', 1]],
  SA: [['AR', 3], ['UY', 2], ['CO', 2], ['PY', 2], ['VE', 1], ['CL', 1], ['EC', 1], ['BR', 2]], NA: [['US', 1], ['MX', 1], ['AR', 2], ['CO', 2], ['BR', 1], ['UY', 1], ['EN', 1], ['JM', 1], ['CA', 1], ['VE', 1], ['ES', 1], ['FR', 1]],
  AS: [['BR', 4], ['KR', 1], ['JP', 1], ['AU', 1], ['AR', 1], ['FR', 1], ['PT', 1], ['NG', 1], ['MA', 1], ['EG', 1], ['ES', 1], ['RS', 1], ['CO', 1]] };
function foreignNat(ctx, code) {
  const conf = ctx.W.countries[code].conf;
  let n = ctx.rng.weighted(FOREIGN_SRC[conf] || FOREIGN_SRC.EU);
  if (n === code) n = 'BR';
  return n;
}

// =====================================================================================================
// Virtual mode
// =====================================================================================================
function* buildVirtual(ctx) {
  const { W, data, rng, lc } = ctx;
  const templates = deriveTemplates(ctx);
  ctx.t1Level = t1Levels(ctx, templates);
  // real league → clubs sorted by derived strength: calibration only (no names reused)
  const realByLeague = {};
  for (const c of data.db.clubs) (realByLeague[c[2]] ||= []).push(c);
  const strength = c => { const t = (templates.get(c[0]) || []).map(x => x.ca).sort((a, b) => b - a); return t.length >= 11 ? t.slice(0, 11).reduce((s, x) => s + x, 0) / 11 : 0; };
  ctx.toBuild = 0; for (const code in lc) ctx.toBuild += lc[code].virtual.reduce((a, b) => a + b, 0);
  for (const code in lc) {
    const cfg = lc[code];
    const usedNames = new Set();
    // invented towns (same size distribution as the real country: the biggest town hosts several clubs)
    const town = townNamer(code, rng, ctx.banned);
    const cityW = cfg.cities.map(s => { const w = +s.split(':')[1] || 1; return { n: town(), w, used: 0, districts: w >= 2 ? Array.from({ length: w + 3 }, town) : null }; });
    W.countries[code].cities = cityW.map(c => c.n);
    for (let ti = 0; ti < cfg.virtual.length; ti++) {
      const size = cfg.virtual[ti];
      const tier = ti + 1;
      const realKey = cfg.real[ti];
      const def = { key: realKey || `${code}${tier}`, country: code, tier, teams: [] };
      ctx.leagueDefs.push(def);
      const realClubs = (realByLeague[realKey] || []).map(c => ({ c, s: strength(c) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
      for (let k = 0; k < size; k++) {
        const tpl = realClubs.length >= size * 0.6 ? realClubs[Math.min(realClubs.length - 1, Math.floor(k * realClubs.length / size))] : null;
        const { name, city } = virtualClubName(ctx, code, cityW, usedNames, tier);
        const colors = colorsFor(rng);
        const seats = tpl ? Math.round(tpl.c[5] * rng.float(0.8, 1.2) / 100) * 100 : lowerSeats(rng, code, tier);
        const club = makeClub(ctx, { name, full: name, country: code, city, colors, stadium: stadiumName(ctx, code, city), seats: seats || 10000 });
        def.teams.push(club.id);
        const lg = ctx.league(code);
        const used = new Set();
        if (tpl && templates.get(tpl.c[0])) {
          const tset = templates.get(tpl.c[0]);
          const shift = rng.normal(0, 3);
          for (const t of tset.slice().sort((a, b) => b.ca - a.ca).slice(0, 30)) {
            const age = clamp(t.age + rng.int(-1, 1), 16, 39);
            const ca = clamp(Math.round(t.ca + shift + rng.normal(0, 4)), 35, 192);
            const nat = t.nat === code ? code : (rng.chance(0.7) ? t.nat : foreignNat(ctx, code));
            const p = genPlayer(W, rng, { avoid: ctx.realNames, pos: t.pos, age, ca, nat, clubId: club.id, pool: ctx.poolOf(nat), league: lg, used, untilYear: 2027 + rng.int(0, 3) });
            club.squad.push(p.id);
          }
          fillSquad(ctx, club, strength(tpl.c) + shift, used, 6);
        } else {
          // no real club to calibrate on (lower divisions): the division's level, spread top to bottom, plus a few youngsters
          const level = tierBase(ctx, code, tier) + (size - k) / size * 14 - 7 + rng.normal(0, 3);
          genLowerSquad(ctx, club, level, tier, used);
        }
        yield { f: 0.04 + 0.66 * Math.min(1, ++ctx.built / ctx.toBuild), label: 'Kulüpler ve kadrolar' };
      }
    }
    if (cfg.nonLeague) genNonLeague(ctx, code, cfg.virtual.length + 1, cityW, usedNames);
  }
}

function virtualClubName(ctx, code, cityW, usedNames, tier) {
  const { rng, data } = ctx;
  const st = data.styles.styles[code] || data.styles.styles.EN;
  for (let tries = 0; tries < 40; tries++) {
    const c = rng.weighted(cityW, x => x.used >= x.w ? 0.05 : x.w - x.used * 0.7);
    let name;
    const districts = c.districts;
    if (c.used > 0 && districts && districts.length && rng.chance(0.75)) name = fillPattern(rng.pick(st.bigCity), { d: rng.pick(districts), c: c.n }, st, ctx, code);
    else name = fillPattern(rng.pick(st.club), { c: c.n }, st, ctx, code);
    if (usedNames.has(name) || ctx.realClubs[name] || ctx.clubNames.has(normPlace(name))) continue; // never reuse a real club name in virtual mode
    usedNames.add(name); c.used++;
    return { name, city: c.n };
  }
  const c = rng.pick(cityW); const name = `${c.n} ${usedNames.size + 1}`; usedNames.add(name); return { name, city: c.n };
}
function fillPattern(pat, v, st, ctx, code) {
  return pat.replace('{c}', v.c || '').replace('{d}', v.d || v.c || '').replace('{w}', () => ctx.rng.pick(st.words && st.words.length ? st.words : ['Spor']))
    .replace('{p}', () => makeName(ctx.rng, ctx.poolOf(code)).last).replace('{y}', String(ctx.rng.int(1900, 1980))).replace(/\s+/g, ' ').trim();
}
function stadiumName(ctx, code, city) {
  const st = ctx.data.styles.styles[code] || ctx.data.styles.styles.EN;
  return fillPattern(ctx.rng.pick(st.stadium), { c: city }, st, ctx, code);
}

// =====================================================================================================
// Shared finishing
// =====================================================================================================
function* finishClubs(ctx) {
  const { W, rng, lc, data } = ctx;
  const leagueRep = (code, tier) => clamp(W.countries[code].rep - [0, 0, 22, 36, 46, 54][Math.min(5, tier)] - (W.countries[code].conf === 'EU' ? 0 : 8), 10, 99);
  for (const def of ctx.leagueDefs) {
    const cfg = lc[def.country];
    for (const cid of def.teams) {
      const club = W.clubs[cid];
      // move surplus young players to the youth squad, keep senior squad realistic
      const sq = club.squad.map(id => W.players[id]);
      const maxSenior = 34;
      if (sq.length > maxSenior) {
        const young = sq.filter(p => ageAt(p.born) <= 19).sort((a, b) => a.ca - b.ca)
          .concat(sq.filter(p => ageAt(p.born) > 19 && ageAt(p.born) <= 21).sort((a, b) => a.ca - b.ca)); // then U21 reserves
        for (const p of young) { if (club.squad.length <= maxSenior - 2) break; club.squad.splice(club.squad.indexOf(p.id), 1); club.youthSquad.push(p.id); p.youth = true; if (p.con) p.con.role = 'youth'; }
      }
      const value = club.squad.reduce((s, id) => s + W.players[id].value, 0);
      club.rep = clubRep(value, leagueRep(def.country, def.tier), W.mode === 'real' ? (HISTORY_BONUS[club.name] || 0) : 0);
    }
  }
  // virtual mode: give the biggest clubs of each country a history bonus so giants feel like giants
  if (W.mode === 'virtual') for (const def of ctx.leagueDefs) if (def.tier === 1) {
    const top = def.teams.map(id => W.clubs[id]).sort((a, b) => b.rep - a.rep).slice(0, 3);
    top.forEach((c, i) => { c.rep = clamp(c.rep + 4 - i, 3, 99); });
  }
  for (const def of ctx.leagueDefs) {
    const cfg = lc[def.country];
    const pool = ctx.poolOf(def.country);
    for (const cid of def.teams) {
      const club = W.clubs[cid];
      // youth squad
      const yN = club.ext.lean ? clamp(Math.round(6 + club.rep / 20 + rng.int(-1, 1)), 7, 10) : clamp(Math.round(8 + club.rep / 12 + rng.int(-2, 2)), 7, 18);
      delete club.ext.lean;
      const lg = ctx.league(def.country);
      for (let i = 0; i < yN; i++) {
        const age = rng.int(15, 18);
        const ca = clamp(Math.round(30 + club.rep * 0.45 + (age - 15) * 9 + rng.normal(0, 9)), 25, 120);
        const pos = rng.weighted([['GK', 1], ['DC', 2], ['DL', 1], ['DR', 1], ['DM', 1], ['MC', 2], ['AMC', 1], ['AML', 1], ['AMR', 1], ['ST', 2]]);
        const nat = rng.chance(0.9) ? def.country : foreignNat(ctx, def.country);
        const p = genPlayer(W, rng, { avoid: ctx.realNames, pos, age, ca, nat, clubId: club.id, pool: ctx.poolOf(nat), league: lg, youth: true, talentBias: (club.rep - 50) / 150, untilYear: 2027 + rng.int(0, 2) });
        club.youthSquad.push(p.id);
      }
      // every club needs at least two senior goalkeepers
      for (let gks = club.squad.filter(id => W.players[id].pos[0] === 'GK').length; gks < 2; gks++) {
        const cas = club.squad.map(id => W.players[id].ca).sort((a, b) => b - a);
        const ca = clamp(Math.round((cas[Math.min(10, cas.length - 1)] || 90) - 6 + rng.normal(0, 6)), 40, 190);
        const p = genPlayer(W, rng, { avoid: ctx.realNames, pos: 'GK', age: rng.int(20, 33), ca, nat: def.country, clubId: club.id, pool: ctx.poolOf(def.country), league: lg, untilYear: 2027 + rng.int(0, 2) });
        club.squad.push(p.id);
      }
      // registration limit (career/config.js squadMax 28): a bigger senior squad was cut on the first deadline day
      // (seed 33: 1740 releases in one day). U21 reserves go to the youth squad (weakest first), then the weakest
      // senior players start the game as free agents; two keepers always stay.
      trimSenior(W, club, 28);
      // people: real-mode manager from the data pack when present
      let managerName = null;
      if (W.mode === 'real' && club.ext.coach) managerName = splitName(club.ext.coach);
      staffClub(W, rng, club, { pool, nat: def.country, managerName, wageMul: lc[def.country].wage });
      delete club.ext.coach;
      // reputation of players now that club rep is known
      for (const id of club.squad.concat(club.youthSquad)) { const p = W.players[id]; p.rep = repFor(p, ageAt(p.born), club.rep, 0); }
      assignSquadRoles(W, club);
      assignNumbers(W, club, rng);
      // non-league pool: a share of the bottom division's TV money spread as if over a full division
      const tvPool = def.pool ? cfg.tv[cfg.tv.length - 1] * 0.25 : cfg.tv[def.tier - 1] || cfg.tv[0] * 0.08;
      initFinances(W, rng, club, { money: cfg.money, wage: cfg.wage, tvPool, teams: def.pool ? 24 : def.teams.length, fans: cfg.fans, tier: def.tier });      yield { f: 0.72 + 0.08 * (++ctx.finished / Object.keys(W.clubs).length), label: 'Altyapılar ve teknik ekipler' };
    }
  }
  // rivals: known derbies (real mode), then same-city clubs, then nearest in reputation within the league
  const byName = {}; for (const c of Object.values(W.clubs)) byName[c.name] = c;
  if (W.mode === 'real') for (const [a, b] of data.realclubs.derbies) { const A = byName[a], B = byName[b]; if (A && B) { A.rivals.push(B.id); B.rivals.push(A.id); } }
  const byCity = {};
  for (const c of Object.values(W.clubs)) (byCity[c.country + '|' + c.city] ||= []).push(c);
  for (const list of Object.values(byCity)) if (list.length > 1) for (const a of list) for (const b of list) if (a !== b && !a.rivals.includes(b.id) && a.rivals.length < 4) a.rivals.push(b.id);
  for (const def of ctx.leagueDefs) {
    const cl = def.teams.map(id => W.clubs[id]);
    for (const c of cl) if (!c.rivals.length) {
      const near = cl.filter(x => x !== c).sort((x, y) => Math.abs(x.rep - c.rep) - Math.abs(y.rep - c.rep))[0];
      if (near) { c.rivals.push(near.id); }
    }
  }
  for (const c of Object.values(W.clubs)) c.crest = crestFor(rng, c);
}

function genAgents(ctx) {
  const { W, rng } = ctx;
  const agents = [];
  const codes = Object.keys(ctx.lc);
  for (let i = 0; i < 420; i++) {
    const nat = rng.chance(0.75) ? rng.pick(codes) : rng.pick(['BR', 'AR', 'FR', 'PT', 'NG', 'RS', 'NL']);
    const a = genPerson(W, rng, { role: 'agent', nat, level: clamp(Math.round(rng.normal(10, 4)), 2, 20), pool: ctx.poolOf(nat) });
    agents.push(a);
  }
  const byNat = {}; for (const a of agents) (byNat[a.nat] ||= []).push(a);
  // top agents get the most valuable clients
  const big = agents.filter(a => a.sat.negotiation >= 14);
  for (const id in W.players) {
    const p = W.players[id];
    if (p.youth && p.ca < 80) continue;
    if (p.value < 150000 && rng.chance(0.5)) continue;
    const a = p.value > 15e6 && big.length && rng.chance(0.6) ? rng.pick(big) : (byNat[p.nat] && rng.chance(0.7) ? rng.pick(byNat[p.nat]) : rng.pick(agents));
    p.agentId = a.id; a.agent.clients.push(p.id);
  }
  for (const a of agents) a.rep = clamp(Math.round(20 + Math.log10(1 + a.agent.clients.reduce((s, id) => s + W.players[id].value, 0) / 1e5) * 15), 1, 100);
}

function trimSenior(W, club, max) {
  if (club.squad.length <= max) return;
  const young = club.squad.map(id => W.players[id]).filter(p => ageAt(p.born) <= 21).sort((a, b) => a.ca - b.ca);
  for (const p of young) {
    if (club.squad.length <= max) break;
    if (p.pos[0] === 'GK' && club.squad.filter(id => W.players[id].pos[0] === 'GK').length <= 2) continue;
    club.squad.splice(club.squad.indexOf(p.id), 1); club.youthSquad.push(p.id); p.youth = true; if (p.con) p.con.role = 'youth';
  }
  const rest = club.squad.map(id => W.players[id]).sort((a, b) => a.ca - b.ca);
  for (const p of rest) {
    if (club.squad.length <= max) break;
    if (p.pos[0] === 'GK' && club.squad.filter(id => W.players[id].pos[0] === 'GK').length <= 2) continue;
    club.squad.splice(club.squad.indexOf(p.id), 1);
    p.clubId = null; p.con = null; p.squadNo = null; p.youth = false;
  }
}

function genFreeAgents(ctx) {
  const { W, rng } = ctx;
  const codes = Object.keys(ctx.lc);
  for (let i = 0; i < 320; i++) {
    const nat = rng.chance(0.7) ? rng.pick(codes) : foreignNat(ctx, 'TR');
    const age = clamp(Math.round(rng.normal(28, 5)), 19, 37);
    const ca = clamp(Math.round(rng.normal(98, 20)), 45, 165);
    const pos = rng.weighted([['GK', 2], ['DC', 3], ['DL', 1.5], ['DR', 1.5], ['DM', 2], ['MC', 3], ['AMC', 1.5], ['AML', 1.5], ['AMR', 1.5], ['ST', 3]]);
    const p = genPlayer(W, rng, { avoid: ctx.realNames, pos, age, ca, nat, clubId: null, pool: ctx.poolOf(nat), league: { valueLevel: 0.8, wage: 0.5, money: 0.3 } });
    p.value = Math.round(p.value * 0.6 / 5000) * 5000;
    p.rep = repFor(p, age, 25, 0);
  }
}

function genFreeStaff(ctx) {
  const { W, rng } = ctx;
  const codes = Object.keys(ctx.lc);
  const roles = [['manager', 160], ['assistant', 60], ['coach', 90], ['gkcoach', 25], ['setpiece', 20], ['fitness', 30], ['physio', 30], ['scout', 80], ['analyst', 25], ['dof', 20], ['youthcoach', 25]];
  for (const [role, n] of roles) for (let i = 0; i < n; i++) {
    const nat = rng.chance(0.8) ? rng.pick(codes) : rng.pick(['BR', 'AR', 'RS', 'HR', 'UY']);
    const level = clamp(Math.round(rng.normal(role === 'manager' ? 10 : 9, 3.5)), 2, 19);
    genPerson(W, rng, { role, nat, level, clubId: null, pool: ctx.poolOf(nat) });
  }
}

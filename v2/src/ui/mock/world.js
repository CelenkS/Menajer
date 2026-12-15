// UI mock world. Used only until T1/T4 publish game/selectors.js and game/actions.js.
// Follows the World shape in docs/ARCHITECTURE.md §2 so screens code against the real field names.
import { FIRST, LAST, CLUBS, LEAGUE_META, COUNTRY } from './names.js';
import { GROUPS } from '../ds/football.js';
import { FORMATIONS } from '../../match/roles.js';

/** @param {number} a */
export function rng32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const gauss = (r) => (r() + r() + r() + r() + r() + r() - 3) / 0.7071;

/** Position weights over the base attribute level. */
const W8 = {
  GK: { ref: 5, han: 5, one: 4, aer: 4, cmd: 4, kic: 2, thr: 2, pos: 2, con: 2, fin: -9, dri: -7, cro: -8, tck: -8, mar: -8, otb: -8, lon: -8, hea: -6, fla: -5, pac: -3, acc: -3 },
  DC: { tck: 4, mar: 4, hea: 4, pos: 3, jum: 3, str: 3, bra: 2, cmp: 1, fin: -5, dri: -4, cro: -4, fla: -4, otb: -4, lon: -3, vis: -2 },
  DR: { tck: 2, mar: 2, cro: 3, pac: 3, acc: 2, sta: 3, wor: 2, pos: 1, fin: -5, hea: -2, fla: -2, otb: -1 },
  DL: { tck: 2, mar: 2, cro: 3, pac: 3, acc: 2, sta: 3, wor: 2, pos: 1, fin: -5, hea: -2, fla: -2, otb: -1 },
  DM: { tck: 3, pos: 3, pas: 2, dec: 2, ant: 2, tea: 2, wor: 2, cmp: 1, fin: -4, dri: -2, cro: -3, otb: -3, fla: -2 },
  MC: { pas: 3, fir: 2, dec: 2, vis: 2, tea: 2, wor: 2, tec: 2, sta: 2, hea: -2, jum: -2, mar: -2 },
  AMC: { pas: 3, vis: 3, tec: 3, fir: 3, dri: 2, fla: 3, lon: 2, dec: 1, tck: -5, mar: -5, hea: -3, jum: -3, str: -2 },
  MR: { cro: 3, dri: 2, pas: 1, pac: 3, sta: 3, wor: 2, acc: 2, hea: -3, mar: -2, jum: -2 },
  ML: { cro: 3, dri: 2, pas: 1, pac: 3, sta: 3, wor: 2, acc: 2, hea: -3, mar: -2, jum: -2 },
  AMR: { dri: 4, pac: 4, acc: 4, cro: 2, tec: 2, fla: 3, otb: 2, fin: 1, tck: -5, mar: -5, hea: -3, str: -2 },
  AML: { dri: 4, pac: 4, acc: 4, cro: 2, tec: 2, fla: 3, otb: 2, fin: 1, tck: -5, mar: -5, hea: -3, str: -2 },
  ST: { fin: 5, otb: 4, cmp: 3, fir: 2, hea: 2, acc: 2, dri: 1, str: 1, tck: -6, mar: -6, pos: -3, cro: -2 },
};
const OUTFIELD_GK_PENALTY = { ref: -9, han: -9, one: -9, aer: -9, cmd: -9, kic: -6, thr: -9, ecc: -6 };
const SQUAD_T = ['GK', 'GK', 'GK', 'DC', 'DC', 'DC', 'DC', 'DR', 'DR', 'DL', 'DL', 'DM', 'DM', 'MC', 'MC', 'MC', 'AMC', 'AMR', 'MR', 'AML', 'ML', 'ST', 'ST', 'ST'];
const SECONDARY = { DR: ['WBR', 'MR'], DL: ['WBL', 'ML'], DC: ['DM'], DM: ['MC', 'DC'], MC: ['DM', 'AMC'], AMC: ['MC', 'ST'], AMR: ['MR', 'AML'], AML: ['ML', 'AMR'], MR: ['AMR', 'DR'], ML: ['AML', 'DL'], ST: ['AMC'], GK: [] };
const NATS_FOR = { TR: [['TR', 0.78], ['BR', 0.06], ['NG', 0.05], ['FR', 0.04], ['NL', 0.04], ['DE', 0.03]], EN: [['EN', 0.62], ['FR', 0.1], ['BR', 0.08], ['NG', 0.08], ['NL', 0.07], ['ES', 0.05]],
  ES: [['ES', 0.72], ['BR', 0.1], ['FR', 0.08], ['NL', 0.05], ['IT', 0.05]], DE: [['DE', 0.7], ['NL', 0.08], ['FR', 0.07], ['TR', 0.07], ['BR', 0.04], ['NG', 0.04]],
  IT: [['IT', 0.72], ['BR', 0.1], ['FR', 0.08], ['ES', 0.05], ['NG', 0.05]] };

/** @param {()=>number} r @param {[string,number][]} list */
function wpick(r, list) { let x = r(), acc = 0; for (const [k, w] of list) { acc += w; if (x <= acc) return k; } return list[0][0]; }
/** @param {()=>number} r @param {any[]} a */
const pick = (r, a) => a[Math.floor(r() * a.length)];

/** Value formula mirroring career/config.js VALUE_ANCHOR (ca 130 → €10M, doubling every 9 ca). */
export function valueOf(ca, age, yearsLeft = 3) {
  const ageF = age <= 21 ? 1.25 : age <= 27 ? 1 : age === 28 ? 0.9 : age === 29 ? 0.8 : age === 30 ? 0.65 : age === 31 ? 0.5 : age === 32 ? 0.38 : age === 33 ? 0.28 : 0.15;
  const cf = yearsLeft < 0.5 ? 0.45 : yearsLeft < 1 ? 0.65 : yearsLeft < 2 ? 0.88 : 1;
  const v = 10e6 * Math.pow(2, (ca - 130) / 9) * ageF * cf;
  const step = v < 1e6 ? 25000 : v < 5e6 ? 100000 : 250000;
  return Math.max(25000, Math.round(v / step) * step);
}
export const ovrOf = (ca) => clamp(Math.round(ca * 0.45 + 2), 25, 96);

/**
 * Generate a world.
 * @param {{seed?:number, mode?:'real'|'virtual', clubAbbr?:string, manager?:any}} o
 */
export function genWorld(o = {}) {
  const seed = o.seed ?? 2026;
  const r = rng32(seed);
  let nid = 1;
  const id = () => nid++;
  /** @type {any} */
  const W = { v: 1, seed, mode: o.mode || 'virtual', date: '2026-07-01', season: 2026, me: { personId: 0, clubId: 0, unemployedSince: null },
    countries: {}, clubs: {}, players: {}, people: {}, comps: {}, fixtures: {}, transfers: { log: [], offers: {}, rumours: [] },
    news: [], inbox: [], fans: [], history: { seasons: [], records: {} }, coeff: { countries: {}, clubs: {} }, knowledge: {},
    ui: { shortlist: [], searches: [], settings: {}, visited: {}, onboarding: { squad: false, tactics: false, training: false, done: false } },
    scouting: { assignments: [], reports: [] }, training: null, staffFx: null };
  for (const c in COUNTRY) W.countries[c] = { code: c, name: COUNTRY[c], rep: { TR: 72, EN: 95, ES: 91, DE: 89, IT: 88, BR: 74, FR: 83, NG: 55, NL: 76 }[c], leagues: [] };

  const person = (nat, role, born, extra = {}) => {
    const p = { id: id(), name: `${pick(r, FIRST[nat] || FIRST.TR)} ${pick(r, LAST[nat] || LAST.TR)}`, born, nat, role, rep: 30 + Math.floor(r() * 50), clubId: null, history: [], ...extra };
    W.people[p.id] = p; return p;
  };
  const staffAttrs = (q) => { const g = () => clamp(Math.round(q + gauss(r) * 2.5), 1, 20);
    return { att: g(), def: g(), gk: g(), fit: g(), tac: g(), tech: g(), men: g(), judgingAbility: g(), judgingPotential: g(), motivation: g(), manMgmt: g(), tactical: g(), youth: g(), discipline: g(), negotiation: g(), physio: g(), setpiece: g(), analysis: g() }; };

  /** @param {any} club @param {string} pos @param {number} caMean @param {string} cc */
  const mkPlayer = (club, pos, caMean, cc, youth = false) => {
    const nat = wpick(r, NATS_FOR[cc] || NATS_FOR.TR);
    const age = youth ? 16 + Math.floor(r() * 3) : clamp(Math.round(26 + gauss(r) * 4), 17, 36);
    const born = `${2026 - age - (r() < 0.5 ? 1 : 0)}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`;
    const ageAdj = age < 21 ? -(21 - age) * 7 : age > 31 ? -(age - 31) * 4 : 0;
    const ca = clamp(Math.round(caMean + gauss(r) * 11 + ageAdj), 35, 195);
    const pa = clamp(Math.round(ca + (age < 24 ? (24 - age) * (4 + r() * 6) : r() * 6)), ca, 200);
    const base = 2.6 + (ca / 200) * 14.2;
    /** @type {Record<string,number>} */
    const at = {};
    const w = W8[pos] || {};
    for (const g of GROUPS) for (const k of g.a) {
      let m = base + (w[k] || 0) + (pos !== 'GK' && OUTFIELD_GK_PENALTY[k] ? OUTFIELD_GK_PENALTY[k] : 0);
      if (['ldr', 'det', 'agg', 'bra'].includes(k)) m = 8 + gauss(r) * 3 + (age > 28 && k === 'ldr' ? 2 : 0);
      at[k] = clamp(Math.round(m + gauss(r) * 1.7), 1, 20);
    }
    const secs = (SECONDARY[pos] || []).filter(() => r() < 0.55);
    const hid = { prof: clamp(Math.round(11 + gauss(r) * 4), 1, 20), amb: clamp(Math.round(11 + gauss(r) * 4), 1, 20), loy: clamp(Math.round(11 + gauss(r) * 4), 1, 20),
      pres: clamp(Math.round(11 + gauss(r) * 4), 1, 20), temp: clamp(Math.round(12 + gauss(r) * 4), 1, 20), cons: clamp(Math.round(12 + gauss(r) * 3), 1, 20),
      imp: clamp(Math.round(11 + gauss(r) * 4), 1, 20), inj: clamp(Math.round(9 + gauss(r) * 4), 1, 20), adapt: clamp(Math.round(11 + gauss(r) * 4), 1, 20) };
    const untilY = 2027 + Math.floor(r() * 4);
    const value = valueOf(ca, age, untilY - 2026.5);
    const wage = Math.max(500, Math.round((value * 0.0016 + (club ? club.rep * club.rep * 0.8 : 400)) / 50) * 50);
    const p = { id: id(), name: '', short: '', born, nat, nat2: null, pos: [pos, ...secs], foot: r() < 0.24 ? 'L' : r() < 0.05 ? 'B' : 'R', height: Math.round((pos === 'GK' || pos === 'DC' ? 188 : 179) + gauss(r) * 5),
      clubId: club ? club.id : null, squadNo: 0, at, hid, ca, pa, rep: Math.round(ca / 2), value,
      con: { wage, until: `${untilY}-06-30`, release: r() < 0.25 ? Math.round(value * 2.2 / 1e5) * 1e5 : null, bonuses: {}, role: 'rotation' },
      cond: 100, sharp: 70 + Math.floor(r() * 30), morale: clamp(Math.round(62 + gauss(r) * 14), 15, 100), form: [],
      happy: { playtime: 60, promises: 70, club: 65, manager: 60 }, inj: null, ban: 0, stats: {}, traits: [], status: { listed: false, loanListed: false, wantsAway: r() < 0.04 },
      history: [], knowledgeBase: 0 };
    const f = pick(r, FIRST[nat] || FIRST.TR), l = pick(r, LAST[nat] || LAST.TR);
    p.name = `${f} ${l}`; p.short = `${f[0]}. ${l}`;
    W.players[p.id] = p;
    return p;
  };

  // leagues + clubs
  const compIds = {};
  for (const lk in CLUBS) {
    const meta = LEAGUE_META[lk];
    const comp = { id: id(), key: lk, name: meta.name, short: meta.short, kind: 'league', country: meta.country, tier: meta.tier, teams: [], season: 2026,
      places: lk === 'TR1' ? { promote: 0, relegate: 4, continental: [{ n: 2, comp: 'ASK' }, { n: 1, comp: 'AK' }, { n: 1, comp: 'AFK' }] } : lk === 'TR2' ? { promote: 2, relegate: 0, continental: [] } : { promote: 0, relegate: 2, continental: [{ n: 3, comp: 'ASK' }] } };
    W.comps[comp.id] = comp; compIds[lk] = comp.id; W.countries[meta.country].leagues.push(comp.id);
    for (const [name, short, abbr, city, c1, c2, rep, seats] of CLUBS[lk]) {
      const club = { id: id(), name, short, abbr, colors: [c1, c2, c2], crest: { shape: Math.floor(r() * 4), stripe: Math.floor(r() * 4) }, city, country: meta.country, compId: comp.id, rep,
        stadium: { name: `${city} ${pick(r, ['Stadyumu', 'Arena', 'Park', 'Şehir Stadyumu'])}`, seats, kind: 'modern', age: 5 + Math.floor(r() * 40) },
        finance: { balance: Math.round(rep * rep * rep * 30 / 1e5) * 1e5, transferBudget: Math.round(rep * rep * rep * 22 / 1e5) * 1e5, wageBudget: 0, income: {}, spend: {}, debt: 0, sponsor: Math.round(rep * rep * 900) },
        facilities: { train: clamp(Math.round(rep / 5 + gauss(r)), 3, 20), youth: clamp(Math.round(rep / 5.5 + gauss(r) * 2), 3, 20), recruit: clamp(Math.round(rep / 5.5 + gauss(r) * 2), 3, 20) },
        chairmanId: 0, managerId: 0, staffIds: [], squad: [], youthSquad: [], loanedOut: [],
        board: { confidence: 62, expectation: rep > 80 ? 'Şampiyonluk' : rep > 74 ? 'İlk 3' : rep > 62 ? 'İlk yarı' : rep > 50 ? 'Ligde kalmak' : 'Üst sıralar', vision: [] },
        fans: { mood: 60, base: Math.round(seats * 1.4) }, rivals: [], tactics: null, morale: 65, harmony: 60, founded: 1900 + Math.floor(r() * 90), nick: '' };
      W.clubs[club.id] = club; comp.teams.push(club.id);
      const caMean = 40 + rep * 1.32;
      SQUAD_T.forEach((pos, i) => { const p = mkPlayer(club, pos, caMean, meta.country); club.squad.push(p.id); p.squadNo = i < 3 ? [1, 12, 23][i] : 2 + i; });
      if (meta.country === 'TR') for (let i = 0; i < 8; i++) { const p = mkPlayer(club, pick(r, SQUAD_T), caMean - 40, 'TR', true); p.youth = true; club.youthSquad.push(p.id); }
      const mgr = person(meta.country, 'manager', `19${60 + Math.floor(r() * 25)}-05-10`, { clubId: club.id, style: pick(r, ['Topa sahip olma', 'Kontra atak', 'Yüksek pres', 'Kanat oyunu', 'Savunma bloğu', 'Direkt oyun']), sat: staffAttrs(10 + rep / 10), formation: pick(r, ['4-2-3-1', '4-3-3', '4-4-2', '3-5-2', '4-1-4-1']) });
      club.managerId = mgr.id;
      const ch = person(meta.country, 'chairman', `19${50 + Math.floor(r() * 25)}-03-03`, { clubId: club.id });
      club.chairmanId = ch.id;
      // squad roles
      const sorted = club.squad.map((pid) => W.players[pid]).sort((a, b) => b.ca - a.ca);
      sorted.forEach((p, i) => { p.con.role = i < 2 ? 'star' : i < 11 ? 'first' : i < 17 ? 'rotation' : i < 22 ? 'backup' : 'youth'; });
      club.finance.wageBudget = Math.round(sorted.reduce((s, p) => s + p.con.wage, 0) * 1.08 / 1000) * 1000;
    }
  }
  // free agents
  for (let i = 0; i < 40; i++) { const p = mkPlayer(null, pick(r, SQUAD_T), 95, pick(r, ['TR', 'EN', 'ES', 'DE', 'IT'])); p.con = { wage: 0, until: null, release: null, bonuses: {}, role: 'rotation' }; p.value = Math.round(p.value * 0.5 / 25000) * 25000; }

  // rivals (same city first)
  const all = Object.values(W.clubs);
  for (const c of all) c.rivals = all.filter((x) => x !== c && x.city === c.city).map((x) => x.id).slice(0, 2);
  const nickOf = { 'İstanbul Boğaziçi SK': 'Martılar', 'İstanbul Haliç Gücü': 'Sarı Lacivertliler', 'Ankara Kartalspor': 'Kartallar', 'İzmir Körfez SK': 'Körfez Ekibi', 'Trabzon Dalgaspor': 'Dalgalar' };
  for (const c of all) c.nick = nickOf[c.name] || `${c.short} ekibi`;

  // user club
  const myClub = all.find((c) => c.abbr === (o.clubAbbr || 'KRT')) || all[2];
  const m = o.manager || {};
  const me = person('TR', 'manager', m.born || '1986-04-12', { name: m.name || 'Kerem Aydın', clubId: myClub.id, rep: m.rep || 48, style: m.style || 'Topa sahip olma', sat: staffAttrs(11), lic: m.lic || 'a', past: m.past || 'semi',
    look: m.look || { skin: 1, hair: 2, beard: 1 }, history: [{ season: 2026, clubId: myClub.id, from: '2026-07-01', role: 'Teknik direktör' }] });
  const oldMgr = W.people[myClub.managerId]; oldMgr.clubId = null;
  myClub.managerId = me.id;
  W.me = { personId: me.id, clubId: myClub.id, unemployedSince: null };

  // staff for every TR1 club (user club gets full set)
  const roles = [['assistant', 1], ['coach', 3], ['gkcoach', 1], ['setpiece', 1], ['fitness', 1], ['physio', 2], ['scout', 3], ['analyst', 1], ['dof', 1], ['youth', 1]];
  for (const [role, n] of roles) for (let i = 0; i < n; i++) {
    const q = 7 + myClub.rep / 10 + gauss(r) * 1.5;
    const st = person('TR', role, `19${65 + Math.floor(r() * 30)}-0${1 + Math.floor(r() * 9)}-15`, { clubId: myClub.id, sat: staffAttrs(q), contract: { wage: Math.round((2000 + q * 400) / 100) * 100, until: `${2027 + Math.floor(r() * 3)}-06-30` },
      focus: role === 'coach' ? ['att', 'def', 'tech'][i] : role === 'scout' ? ['TR', 'EN', 'BR'][i] : null });
    myClub.staffIds.push(st.id);
  }
  // staff job market
  for (let i = 0; i < 14; i++) person(pick(r, ['TR', 'TR', 'EN', 'ES', 'DE']), pick(r, ['coach', 'scout', 'fitness', 'physio', 'analyst', 'setpiece', 'gkcoach']), `19${65 + Math.floor(r() * 30)}-06-01`, { sat: staffAttrs(9 + r() * 6), contract: null });

  // competitions: cup + continental
  const tr1 = W.comps[compIds.TR1], tr2 = W.comps[compIds.TR2];
  const cup = { id: id(), key: 'TRC', name: 'Türkiye Kupası', short: 'Kupa', kind: 'cup', country: 'TR', tier: 0, teams: [...tr1.teams.slice(0, 12), ...tr2.teams.slice(0, 4)], season: 2026, rounds: ['Son 16', 'Çeyrek final', 'Yarı final', 'Final'], bracket: [] };
  W.comps[cup.id] = cup;
  const pickTop = (lk, n) => W.comps[compIds[lk]].teams.map((x) => W.clubs[x]).sort((a, b) => b.rep - a.rep).slice(0, n).map((c) => c.id);
  const ask = { id: id(), key: 'ASK', name: 'Avrupa Şampiyonlar Kupası', short: 'AŞK', kind: 'continental', country: null, tier: 0, teams: [...pickTop('TR1', 3), ...pickTop('EN1', 5), ...pickTop('ES1', 5), ...pickTop('DE1', 5), ...pickTop('IT1', 6)], season: 2026, format: { phase: 'leaguePhase', matchdays: 6, direct: 8, playoff: [9, 20] } };
  W.comps[ask.id] = ask;
  const ak = { id: id(), key: 'AK', name: 'Avrupa Kupası', short: 'AK', kind: 'continental', country: null, tier: 0, teams: [], season: 2026, format: { phase: 'leaguePhase' } };
  const sc = { id: id(), key: 'SC', name: 'Süper Kupa', short: 'Süper Kupa', kind: 'supercup', country: 'TR', tier: 0, teams: pickTop('TR1', 2), season: 2026 };
  W.comps[ak.id] = ak; W.comps[sc.id] = sc;
  for (const k in W.comps) { const c = W.comps[k]; W.comps[k].table = null; }

  // fixtures
  const fx = (compId, date, home, away, extra = {}) => { const f = { id: id(), compId, stage: extra.stage || 'league', round: extra.round || 0, date, home, away, neutral: false, leg: 1, result: null, att: 0, events: null }; W.fixtures[f.id] = f; return f; };
  const leagueStart = { TR1: '2026-08-15', TR2: '2026-08-16', EN1: '2026-08-15', ES1: '2026-08-16', DE1: '2026-08-22', IT1: '2026-08-23' };
  for (const lk in compIds) {
    const comp = W.comps[compIds[lk]];
    const t = [...comp.teams]; if (t.length % 2) t.push(-1);
    const n = t.length, rounds = n - 1;
    const order = t.slice();
    for (let rd = 0; rd < rounds * 2; rd++) {
      const date = addD(leagueStart[lk], rd * 7 + (rd >= rounds ? 21 : 0) + (rd > 8 ? 7 : 0));
      const arr = order.slice();
      for (let i = 0; i < n / 2; i++) {
        let a = arr[i], b = arr[n - 1 - i];
        if (a === -1 || b === -1) continue;
        if ((rd + i) % 2) [a, b] = [b, a];
        if (rd >= rounds) [a, b] = [b, a];
        const dd = lk === 'TR1' && i % 3 === 1 ? addD(date, 1) : date;
        fx(comp.id, dd, a, b, { round: rd + 1 });
      }
      order.splice(1, 0, order.pop());
    }
  }
  // continental league phase: 6 matchdays
  const at = [...ask.teams];
  const mdDates = ['2026-09-16', '2026-09-30', '2026-10-21', '2026-11-04', '2026-11-25', '2026-12-09'];
  mdDates.forEach((d, k) => { const sh = at.slice(); for (let i = 0; i < sh.length; i++) { const j = (i * 7 + k * 5) % sh.length; [sh[i], sh[j]] = [sh[j], sh[i]]; }
    for (let i = 0; i < sh.length; i += 2) fx(ask.id, i % 4 ? addD(d, 1) : d, k % 2 ? sh[i + 1] : sh[i], k % 2 ? sh[i] : sh[i + 1], { stage: 'leaguePhase', round: k + 1 }); });
  // cup round of 16
  const ct = [...cup.teams]; for (let i = ct.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ct[i], ct[j]] = [ct[j], ct[i]]; }
  for (let i = 0; i < 16; i += 2) { const f = fx(cup.id, '2026-10-28', ct[i], ct[i + 1], { stage: 'ko', round: 1 }); cup.bracket.push({ round: 0, fixtureId: f.id, home: ct[i], away: ct[i + 1], winner: null }); }
  // super cup
  fx(sc.id, '2026-08-08', sc.teams[0], sc.teams[1], { stage: 'final', round: 1 });

  // user tactics + lineup
  W.clubs[myClub.id].tactics = autoTactics(W, myClub.id, '4-2-3-1');
  for (const c of all) if (c.id !== myClub.id) c.tactics = { formation: W.people[c.managerId]?.formation || '4-4-2', mentality: 'balanced' };

  // training plan
  W.training = defaultTraining();

  // history (past seasons, fictional)
  const hist = [];
  for (let y = 2025; y >= 2014; y--) {
    const champ = pick(r, pickTop('TR1', 5)); const cupW = pick(r, tr1.teams);
    hist.push({ season: y, champion: champ, cup: cupW, myPos: 2 + Math.floor(r() * 9), topScorer: { name: `${pick(r, FIRST.TR)} ${pick(r, LAST.TR)}`, g: 18 + Math.floor(r() * 12) } });
  }
  W.history.seasons = hist;
  W.history.records = { bigWin: { score: '7-0', vs: 'Manisa Spil FK', season: 2019 }, attendance: { n: Math.round(myClub.stadium.seats * 0.99), vs: 'İstanbul Boğaziçi SK', season: 2023 },
    topScorerAll: { name: `${pick(r, FIRST.TR)} ${pick(r, LAST.TR)}`, g: 164 }, apps: { name: `${pick(r, FIRST.TR)} ${pick(r, LAST.TR)}`, n: 412 }, fee: { name: `${pick(r, FIRST.BR)} ${pick(r, LAST.BR)}`, v: 18.5e6 } };
  W.history.trophies = { league: Math.floor(r() * 4) + 1, cup: Math.floor(r() * 6) + 2, superCup: Math.floor(r() * 3) };

  // knowledge: own club + league fully known, others by reputation
  for (const pid in W.players) { const p = W.players[pid]; const c = p.clubId ? W.clubs[p.clubId] : null;
    W.knowledge[pid] = !c ? 0.15 + r() * 0.3 : c.id === myClub.id ? 1 : c.country === 'TR' ? 0.55 + r() * 0.35 : 0.1 + r() * 0.45; }

  // ui seed: one saved search, shortlist
  W.ui.searches.push({ id: id(), name: 'Bitirici forvet', f: { pos: ['ST'], attrs: [{ k: 'fin', min: 15, max: 20 }, { k: 'dri', min: 13, max: 20 }], ageMax: 28 } });
  W.nid = nid;
  return W;
}
/** @param {string} iso @param {number} n */
export function addD(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/** Positions each formation slot accepts (fit 1) and nearby (fit 0.8). */
const SLOT_POS = { GK: ['GK'], DL: ['DL', 'WBL'], DR: ['DR', 'WBR'], DCL: ['DC'], DCR: ['DC'], DC: ['DC'], WBL: ['WBL', 'DL', 'ML'], WBR: ['WBR', 'DR', 'MR'], DM: ['DM'], DML: ['DM', 'MC'], DMR: ['DM', 'MC'],
  MCL: ['MC', 'DM'], MCR: ['MC', 'DM'], MC: ['MC'], ML: ['ML', 'AML'], MR: ['MR', 'AMR'], AML: ['AML', 'ML'], AMR: ['AMR', 'MR'], AMC: ['AMC', 'MC'], ST: ['ST'], STL: ['ST'], STR: ['ST'] };
export const slotPos = (slot) => SLOT_POS[slot] || ['MC'];
/** Fit of a player for a slot 0..1. */
export function fitFor(p, slot) { const sp = slotPos(slot); if (sp[0] === p.pos[0]) return 1; if (p.pos.includes(sp[0])) return 0.92; if (sp.some((x) => p.pos.includes(x))) return 0.82; if (sp[0] === 'GK' || p.pos[0] === 'GK') return 0.05; return 0.45; }
export const DEFAULT_ROLE = { GK: 'gk', DL: 'fb', DR: 'fb', DCL: 'cd', DCR: 'cd', DC: 'cd', WBL: 'wb', WBR: 'wb', DM: 'dm', DML: 'dm', DMR: 'dm', MCL: 'cm', MCR: 'cm', MC: 'cm', ML: 'wm', MR: 'wm', AML: 'w', AMR: 'w', AMC: 'am', ST: 'af', STL: 'af', STR: 'tf' };

/** Best XI for a formation, never pulling injured/banned. */
export function autoTactics(W, clubId, formation, keep) {
  const club = W.clubs[clubId];
  const slots = FORMATIONS[formation] || FORMATIONS['4-2-3-1'];
  const avail = club.squad.map((id) => W.players[id]).filter((p) => !p.inj && !p.ban);
  const used = new Set();
  const out = slots.map((s) => ({ slot: s.slot, pid: null, role: DEFAULT_ROLE[s.slot] || 'cm', duty: s.slot === 'GK' ? 'de' : s.g === 'ST' ? 'at' : 'su' }));
  if (keep) for (const o of out) { const k = keep.find((x) => x.slot === o.slot && x.pid && !used.has(x.pid)); if (k) { o.pid = k.pid; o.role = k.role; o.duty = k.duty; used.add(k.pid); } }
  for (const o of out) { if (o.pid) continue; let best = null, bv = -1; for (const p of avail) { if (used.has(p.id)) continue; const v = p.ca * fitFor(p, o.slot); if (v > bv) { bv = v; best = p; } } if (best) { o.pid = best.id; used.add(best.id); } }
  const bench = avail.filter((p) => !used.has(p.id)).sort((a, b) => b.ca - a.ca).slice(0, 9).map((p) => p.id);
  return { formation, slots: out, bench, mentality: 'balanced', ti: { tempo: 0, width: 0, press: 0, line: 0, pass: 0, timeWaste: 0, cross: 0, dribble: 0 }, pi: {},
    setPieces: { corners: 'near', freeKicks: 'auto', takers: { corner: null, fk: null, pen: null, captain: null } }, familiarity: 72 };
}
export function defaultTraining() {
  return { week: [
    ['recovery', 'tactical', null], ['fitness', 'attack', 'setpiece'], ['defence', 'possession', null], ['tactical', 'matchprep', null], ['light', 'setpiece', null], ['match', null, null], ['rest', null, null]],
    individual: {}, intensity: 'normal', youthFocus: 'balanced' };
}

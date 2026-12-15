/**
 * Deterministic fictional teams for render/match-screen tests and the dev harness (real engine input format).
 * Names are invented; no real players or clubs.
 */
const FIRST = ['Emre', 'Kaan', 'Burak', 'Mert', 'Arda', 'Yusuf', 'Ozan', 'Can', 'Eren', 'Barış', 'Serkan', 'Tolga', 'Umut', 'Onur', 'Deniz', 'Kerem', 'Alp', 'Efe', 'Batuhan', 'Cem'];
const LAST = ['Yıldız', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Aydın', 'Öztürk', 'Arslan', 'Doğan', 'Kılıç', 'Aslan', 'Koç', 'Kurt', 'Özdemir', 'Polat', 'Erdem', 'Tekin', 'Ünal', 'Bulut', 'Güneş'];
const POS = [['GK'], ['DR'], ['DC'], ['DC'], ['DL'], ['DM'], ['MC'], ['MC'], ['AMR'], ['ST'], ['AML'], ['GK'], ['DC'], ['DR'], ['MC'], ['MC'], ['AML'], ['ST'], ['AMR'], ['DM']];
const TRAITS = [[], [], [], [], [], [], ['killerballs'], [], ['stepover', 'cutsinside'], ['finesse'], ['elastico', 'flair'], [], [], [], [], ['roulette'], ['nutmeg'], [], ['rabona', 'flair'], []];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * @param {{id:number, name:string, short:string, abbr:string, colors:string[], kit?:any, level?:number, seed?:number}} c
 */
export function makeTeam(c) {
  const r = rng(c.seed || c.id * 977); const lvl = c.level || 12;
  const players = POS.map((pos, i) => {
    const gk = pos[0] === 'GK'; const at = {};
    const v = (b) => Math.max(3, Math.min(20, Math.round(b + (r() - 0.5) * 6)));
    for (const k of ['fin', 'lon', 'pas', 'cro', 'dri', 'fir', 'tec', 'hea', 'tck', 'mar', 'fk', 'pen', 'cor', 'dec', 'ant', 'pos', 'otb', 'vis', 'com', 'cmp', 'con', 'wor', 'agg', 'bra', 'ldr', 'tea', 'fla', 'det', 'pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum', 'nat']) at[k] = v(gk ? 7 : lvl);
    if (gk) for (const k of ['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'pos', 'agi']) at[k] = v(lvl + 1);
    if (TRAITS[i].includes('flair')) { at.fla = 17; at.dri = 16; at.tec = 16; }
    const fn = FIRST[Math.floor(r() * FIRST.length)], ln = LAST[Math.floor(r() * LAST.length)];
    return { id: c.id * 100 + i + 1, name: `${fn} ${ln}`, short: ln, squadNo: i === 0 ? 1 : i < 11 ? i + 1 : i + 6, pos, at, foot: r() < 0.25 ? 'L' : 'R', traits: TRAITS[i], cond: 100, morale: 65 };
  });
  return { id: c.id, name: c.name, short: c.short, abbr: c.abbr, colors: c.colors, kit: c.kit, players, xi: players.slice(0, 11).map((p) => p.id), bench: players.slice(11).map((p) => p.id), tactics: { formation: '4-3-3' } };
}

export const HOME = makeTeam({ id: 7, name: 'Mersin Demirspor', short: 'Mersin', abbr: 'MER', colors: ['#C8102E', '#FFFFFF'], level: 13 });
export const AWAY = makeTeam({ id: 9, name: 'Çorum Kartalspor', short: 'Çorum', abbr: 'ÇOR', colors: ['#14181F', '#F5F5F5'], kit: { stripes: true, main: '#F5F5F5', sec: '#14181F', shorts: '#14181F', socks: '#F5F5F5' }, level: 12 });

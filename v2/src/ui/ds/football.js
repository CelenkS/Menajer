// Football vocabulary shared by every screen: attribute labels and groups, positions, roles, formatting.

/** @type {Record<string,string>} */
export const ATTR = {
  fin: 'Bitiricilik', lon: 'Uzaktan şut', pas: 'Pas', cro: 'Orta', dri: 'Dribling', fir: 'İlk dokunuş', tec: 'Teknik', hea: 'Kafa vuruşu',
  tck: 'Top kapma', mar: 'Markaj', fk: 'Serbest vuruş', pen: 'Penaltı', cor: 'Korner',
  dec: 'Karar verme', ant: 'Önsezi', pos: 'Pozisyon alma', otb: 'Topsuz oyun', vis: 'Vizyon', com: 'İletişim', cmp: 'Soğukkanlılık', con: 'Konsantrasyon',
  wor: 'Çalışkanlık', agg: 'Agresiflik', bra: 'Cesaret', ldr: 'Liderlik', tea: 'Takım oyunu', fla: 'Yaratıcılık', det: 'Kararlılık',
  pac: 'Hız', acc: 'Hızlanma', sta: 'Dayanıklılık', str: 'Güç', agi: 'Çeviklik', bal: 'Denge', jum: 'Zıplama', nat: 'Doğal kondisyon',
  ref: 'Refleks', han: 'Elle kontrol', one: 'Bire bir', aer: 'Hava hakimiyeti', kic: 'Degaj', thr: 'Elle oyun başlatma', cmd: 'Ceza alanı hakimiyeti', ecc: 'Sıra dışılık',
};
/** Three-letter attribute labels for compact strips and column headers. */
export const ATTR3 = {
  fin: 'BİT', lon: 'UZK', pas: 'PAS', cro: 'ORT', dri: 'DRİ', fir: 'İLK', tec: 'TEK', hea: 'KAF', tck: 'KAP', mar: 'MRK', fk: 'SRB', pen: 'PEN', cor: 'KOR',
  dec: 'KRR', ant: 'ÖNS', pos: 'POZ', otb: 'TPS', vis: 'VİZ', com: 'İLT', cmp: 'SĞK', con: 'KON', wor: 'ÇLŞ', agg: 'AGR', bra: 'CES', ldr: 'LDR', tea: 'TKM', fla: 'YRT', det: 'KRL',
  pac: 'HIZ', acc: 'HZL', sta: 'DYN', str: 'GÜÇ', agi: 'ÇVK', bal: 'DNG', jum: 'ZIP', nat: 'DKN',
  ref: 'REF', han: 'ELK', one: 'BİR', aer: 'HAV', kic: 'DGJ', thr: 'ELO', cmd: 'CAH', ecc: 'SRD',
};
export const GROUPS = [
  { k: 'tech', n: 'Teknik', a: ['fin', 'lon', 'pas', 'cro', 'dri', 'fir', 'tec', 'hea', 'tck', 'mar', 'fk', 'pen', 'cor'] },
  { k: 'ment', n: 'Zihinsel', a: ['dec', 'ant', 'pos', 'otb', 'vis', 'com', 'cmp', 'con', 'wor', 'agg', 'bra', 'ldr', 'tea', 'fla', 'det'] },
  { k: 'phys', n: 'Fiziksel', a: ['pac', 'acc', 'sta', 'str', 'agi', 'bal', 'jum', 'nat'] },
  { k: 'gk', n: 'Kalecilik', a: ['ref', 'han', 'one', 'aer', 'kic', 'thr', 'cmd', 'ecc'] },
];
/** Position codes (engine) → Turkish chip label and long name. */
export const POS = {
  GK: ['KL', 'Kaleci'], DR: ['SĞB', 'Sağ bek'], DC: ['STP', 'Stoper'], DL: ['SLB', 'Sol bek'], WBR: ['SĞKB', 'Sağ kanat bek'], WBL: ['SLKB', 'Sol kanat bek'],
  DM: ['DOS', 'Defansif orta saha'], MR: ['SĞO', 'Sağ orta saha'], MC: ['MO', 'Merkez orta saha'], ML: ['SLO', 'Sol orta saha'],
  AMR: ['SĞK', 'Sağ kanat'], AMC: ['OOS', 'Ofansif orta saha'], AML: ['SLK', 'Sol kanat'], ST: ['SNT', 'Santrfor'],
};
// English labels (interface language English): standard manager-game abbreviations.
if (globalThis.MJ_LANG === 'en') {
  Object.assign(ATTR3, { fin: 'FIN', lon: 'LON', pas: 'PAS', cro: 'CRO', dri: 'DRI', fir: 'FIR', tec: 'TEC', hea: 'HEA', tck: 'TCK', mar: 'MAR', fk: 'FK', pen: 'PEN', cor: 'COR',
    dec: 'DEC', ant: 'ANT', pos: 'POS', otb: 'OTB', vis: 'VIS', com: 'COM', cmp: 'CMP', con: 'CON', wor: 'WOR', agg: 'AGG', bra: 'BRA', ldr: 'LDR', tea: 'TEA', fla: 'FLA', det: 'DET',
    pac: 'PAC', acc: 'ACC', sta: 'STA', str: 'STR', agi: 'AGI', bal: 'BAL', jum: 'JUM', nat: 'NAT', ref: 'REF', han: 'HAN', one: '1V1', aer: 'AER', kic: 'KIC', thr: 'THR', cmd: 'CMD', ecc: 'ECC' });
  // full attribute names: the DOM dictionary cannot tell "Orta" (crossing) from "orta" (medium) or "Güç" (strength) from a power rating
  Object.assign(ATTR, { fin: 'Finishing', lon: 'Long shots', pas: 'Passing', cro: 'Crossing', dri: 'Dribbling', fir: 'First touch', tec: 'Technique', hea: 'Heading', tck: 'Tackling', mar: 'Marking',
    fk: 'Free kicks', pen: 'Penalties', cor: 'Corners', dec: 'Decisions', ant: 'Anticipation', pos: 'Positioning', otb: 'Off the ball', vis: 'Vision', com: 'Communication', cmp: 'Composure',
    con: 'Concentration', wor: 'Work rate', agg: 'Aggression', bra: 'Bravery', ldr: 'Leadership', tea: 'Teamwork', fla: 'Flair', det: 'Determination',
    pac: 'Pace', acc: 'Acceleration', sta: 'Stamina', str: 'Strength', agi: 'Agility', bal: 'Balance', jum: 'Jumping reach', nat: 'Natural fitness',
    ref: 'Reflexes', han: 'Handling', one: 'One on ones', aer: 'Aerial reach', kic: 'Kicking', thr: 'Throwing', cmd: 'Command of area', ecc: 'Eccentricity' });
  const PEN = { GK: 'Goalkeeper', DR: 'Right back', DC: 'Centre-back', DL: 'Left back', WBR: 'Right wing-back', WBL: 'Left wing-back', DM: 'Defensive midfielder', MR: 'Right midfielder', MC: 'Central midfielder', ML: 'Left midfielder', AMR: 'Right winger', AMC: 'Attacking midfielder', AML: 'Left winger', ST: 'Striker' };
  for (const k in POS) POS[k] = [k, PEN[k]];
}
export const POS_ORDER = ['GK', 'DR', 'DC', 'DL', 'WBR', 'WBL', 'DM', 'MR', 'MC', 'ML', 'AMR', 'AMC', 'AML', 'ST'];
/** Map position → line group for squad grouping. */
export const LINE = { GK: 'gk', DR: 'def', DC: 'def', DL: 'def', WBR: 'def', WBL: 'def', DM: 'mid', MR: 'mid', MC: 'mid', ML: 'mid', AMR: 'att', AMC: 'mid', AML: 'att', ST: 'att' };
export const LINE_NAME = { gk: 'Kaleciler', def: 'Savunma', mid: 'Orta saha', att: 'Hücum' };
/** Pitch coordinates for the position map (x 0..100 left→right, y 0..100 own goal→opponent goal). */
export const POS_XY = {
  GK: [50, 6], DR: [86, 24], DC: [50, 20], DL: [14, 24], WBR: [90, 42], WBL: [10, 42], DM: [50, 38], MR: [86, 56], MC: [50, 54], ML: [14, 56],
  AMR: [84, 74], AMC: [50, 72], AML: [16, 74], ST: [50, 88],
};
/** Key attributes per position (amber lead mark on the profile). */
export const KEY_ATTR = {
  GK: ['ref', 'han', 'one', 'aer', 'cmd', 'pos', 'con'], DC: ['tck', 'mar', 'hea', 'pos', 'jum', 'str', 'bra', 'cmp'], DR: ['tck', 'mar', 'cro', 'pac', 'sta', 'wor', 'pos'],
  DL: ['tck', 'mar', 'cro', 'pac', 'sta', 'wor', 'pos'], WBR: ['cro', 'dri', 'pac', 'sta', 'wor', 'tck', 'otb'], WBL: ['cro', 'dri', 'pac', 'sta', 'wor', 'tck', 'otb'],
  DM: ['tck', 'pos', 'pas', 'dec', 'ant', 'tea', 'wor', 'cmp'], MC: ['pas', 'fir', 'dec', 'vis', 'tea', 'wor', 'tec', 'sta'], MR: ['cro', 'dri', 'pas', 'pac', 'sta', 'wor'],
  ML: ['cro', 'dri', 'pas', 'pac', 'sta', 'wor'], AMR: ['dri', 'pac', 'acc', 'cro', 'tec', 'fla', 'otb'], AML: ['dri', 'pac', 'acc', 'cro', 'tec', 'fla', 'otb'],
  AMC: ['pas', 'vis', 'tec', 'fir', 'dri', 'fla', 'dec', 'lon'], ST: ['fin', 'otb', 'cmp', 'fir', 'hea', 'acc', 'dri'],
};
/** Line → the attributes that matter most for that line (squad tables, one column each, sortable). */
export const LINE_KEYS = { gk: ['ref', 'han', 'one', 'aer', 'cmd', 'kic'], def: ['tck', 'mar', 'pos', 'hea', 'pac', 'str'], mid: ['pas', 'dec', 'vis', 'fir', 'tec', 'sta'], att: ['fin', 'otb', 'cmp', 'dri', 'acc', 'pac'] };
/** The n attributes that matter for a player's main position (goalkeepers get goalkeeping attributes). */
export const keysFor = (p, n = 5) => (KEY_ATTR[p?.pos?.[0]] || KEY_ATTR.MC).slice(0, n);
export const DUTY = { de: 'Savunma', su: 'Destek', at: 'Hücum', st: 'Durdurucu', co: 'Koruyucu', au: 'Otomatik' };

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MON3 = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const DAY3 = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
/** @param {string} iso */
const D = (iso) => new Date(iso + 'T12:00:00Z');
const EN = () => globalThis.MJ_LANG === 'en';
const MON3_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY3_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const m3 = (i) => (EN() ? MON3_EN : MON3)[i]; const mL = (i) => (EN() ? MONTHS_EN : MONTHS)[i];
const LOC = () => (EN() ? 'en-GB' : 'tr-TR');
export const fmt = {
  /** "15 Ağu" */ dm: (iso) => { const d = D(iso); return `${d.getUTCDate()} ${m3(d.getUTCMonth())}`; },
  /** "15 Ağustos 2026" */ long: (iso) => { const d = D(iso); return `${d.getUTCDate()} ${mL(d.getUTCMonth())} ${d.getUTCFullYear()}`; },
  /** "Cumartesi" */ dayName: (iso) => (EN() ? DAYS_EN : DAYS)[D(iso).getUTCDay()],
  /** "Cmt" */ day3: (iso) => (EN() ? DAY3_EN : DAY3)[D(iso).getUTCDay()],
  dayNum: (iso) => D(iso).getUTCDate(),
  mon3: (iso) => m3(D(iso).getUTCMonth()),
  monthName: (iso) => mL(D(iso).getUTCMonth()),
  /** days between two ISO dates */ diff: (a, b) => Math.round((D(b).getTime() - D(a).getTime()) / 864e5),
  /** relative: "Bugün", "Yarın", "3 gün sonra" */
  rel: (from, to) => { const n = fmt.diff(from, to); if (EN()) return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 ? `in ${n} days` : `${-n} days ago`; return n === 0 ? 'Bugün' : n === 1 ? 'Yarın' : n === -1 ? 'Dün' : n > 1 ? `${n} gün sonra` : `${-n} gün önce`; },
  /** €12,5M / €850B / €4.200 */
  money: (v) => {
    if (v == null || isNaN(v)) return '–';
    const a = Math.abs(v), sg = v < 0 ? '−' : '';
    // billions read as "€1,6 milyar" (was "€1.629M": a thousands dot inside an M figure looked like a decimal)
    if (a >= 1e9) return `${sg}€${(a / 1e9).toLocaleString(LOC(), { maximumFractionDigits: a >= 1e10 ? 0 : 1 })}${EN() ? 'B' : ' milyar'}`;
    if (a >= 1e6) return `${sg}€${(a / 1e6).toLocaleString(LOC(), { maximumFractionDigits: a >= 1e8 ? 0 : 1 })}M`;
    if (a >= 1e3) return EN() ? `${sg}€${Math.round(a / 1e3).toLocaleString('en-GB')}K` : `${sg}€${Math.round(a / 1e3).toLocaleString('tr-TR')} bin`;
    return `${sg}€${Math.round(a)}`;
  },
  /** wage per week */ wage: (v) => `${fmt.money(v)}${EN() ? ' p/w' : '/hf'}`,
  int: (v) => Math.round(v).toLocaleString(LOC()),
  pct: (v) => (EN() ? `${Math.round(v)}%` : `%${Math.round(v)}`),
  /** 1,25 */ dec: (v, n = 2) => (EN() ? (+v || 0).toFixed(n) : (+v || 0).toFixed(n).replace('.', ',')),
  signed: (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0'),
  /** contract end "Haz 2028" */ until: (iso) => (iso ? `${m3(D(iso).getUTCMonth())} ${D(iso).getUTCFullYear()}` : '–'),
};
/** @param {string} born @param {string} now */
export const ageOf = (born, now) => { const b = D(born), n = D(now); let a = n.getUTCFullYear() - b.getUTCFullYear(); if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) a--; return a; };
/** ISO add days */
export const addDays = (iso, n) => { const d = D(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Manager's playing style as text (mock: string; game: {philosophy}). */
const STYLE_TR = { possession: 'Topa sahip olma', counter: 'Kontra atak', press: 'Yüksek pres', pressing: 'Yüksek pres', gegenpress: 'Yüksek pres', direct: 'Direkt oyun', wing: 'Kanat oyunu', wings: 'Kanat oyunu', defensive: 'Savunma bloğu', park: 'Savunma bloğu', balanced: 'Dengeli', attacking: 'Hücum futbolu' };
export const styleOf = (m) => { const v = (typeof m?.style === 'string' ? m.style : m?.style?.philosophy) || ''; return STYLE_TR[v] || v; };
/** Board expectation as text (mock: string; game: {text, league, cup}). */
// English: the board's targets have their own words ("İlk yarı" is the top half of the table here, not the first half of a match)
const EXP_EN = { 'Şampiyonluk': 'Win the title', 'İlk üç': 'Top three', 'İlk 3': 'Top three', 'Avrupa kupası': 'European qualification', 'İlk yarı': 'Top half', 'Ligin ilk yarısı': 'Top half', 'Orta sıralar': 'Mid-table',
  'Ligde kalmak': 'Avoid relegation', 'Şampiyon olup çıkmak': 'Win the title and go up', 'Play-off': 'Play-offs', 'Üst sıralar': 'Top places' };
export const expText = (e) => { const t = typeof e === 'string' ? e : e?.text || (e?.league ? `${e.league}. sıra ve üstü` : 'Belirtilmedi'); return (globalThis.MJ_LANG === 'en' && EXP_EN[t]) || t; };

/** Team morale and harmony: the club's own values when the game keeps them, else derived from the squad. */
export function teamMood(c, sq, season) {
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 60);
  const morale = c?.morale ?? avg(sq.map((p) => p.morale ?? 60));
  const unhappy = sq.filter((p) => p.morale < 45 || p.wantsAway).length;
  const fresh = sq.filter((p) => p.p?.joined && +String(p.p.joined).slice(0, 4) >= +season).length;
  const harmony = c?.harmony ?? Math.max(0, Math.min(100, Math.round(morale - unhappy * 3 - fresh * 1.5)));
  return { morale, harmony };
}

/** Common long words in club names and their usual Turkish/European abbreviations. */
const CLUB_ABBR = { 'İdmanyurdu': 'İY', 'Idmanyurdu': 'İY', 'Belediyespor': 'Bld.', 'Belediye': 'Bld.', 'Gençlik': 'Genç.', 'Gençlerbirliği': 'GB', 'Sportif': 'Sp.', 'Spor': 'S.', 'Kulübü': 'K.', 'Birliği': 'B.', 'Athletic': 'Ath.', 'United': 'Utd', 'Rovers': 'R.', 'Borough': 'Boro', 'Wanderers': 'W.', 'Albion': 'Alb.', 'Racing': 'Rac.', 'Deportivo': 'Dep.', 'Atlético': 'Atl.', 'Sporting': 'Sp.' };
/**
 * Club name for tight places that never ends mid-word. Uses the game's short name when it is whole words;
 * otherwise keeps the words that fit and abbreviates the rest ("Gümüşalan İdmanyurdu" → "Gümüşalan İY").
 * @param {any} c club @param {number} [max] characters
 */
export function clubShort(c, max = 14) {
  if (!c) return '';
  const name = c.name || c.short || '';
  const sh = c.short || '';
  if (sh && (sh === name || name.startsWith(`${sh} `) || !name.startsWith(sh))) return sh;
  if (name.length <= max) return name;
  const words = name.replace(/^(FC|AC|AS|SC|SV|SK|FK|NK|HNK|KV|CD|UD|RC)\s+/, '').split(/\s+/);
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i]; const tryW = out ? `${out} ${w}` : w;
    if (tryW.length <= max) { out = tryW; continue; }
    const ab = CLUB_ABBR[w] || `${w[0]}.`;
    const tryA = out ? `${out} ${ab}` : ab;
    out = tryA.length <= max + 2 ? tryA : out || w;
    // later words only if their abbreviations still fit
    for (const r of words.slice(i + 1)) { const a2 = CLUB_ABBR[r] || `${r[0]}.`; if ((`${out} ${a2}`).length <= max + 2) out = `${out} ${a2}`; }
    break;
  }
  return out;
}

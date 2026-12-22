/**
 * Tactic-creation planning (the "Taktik kur" wizard): squad profile by position, how well each playing style suits the
 * squad, the role plans (match/roles2 PRESETS) ranked by the XI they would field, and the assistant's XI with reasons.
 * Pure functions over player objects ({id, name, pos, at, ca?, inj?, ban?}); no world or UI access, so they are unit tested.
 * The tables below (STYLE_NEEDS, GROUPS, MENTALITY) are the tuning knobs.
 * @module game/tactic-plan
 */
import { FORMATIONS, IP_FORMATIONS, PRESETS, presetSlots, slotRating, ratingStars, posFit, ipRoleList } from '../match/roles.js';

/** Squad areas shown in the analysis (slot groups each covers, players wanted for a season). */
export const GROUPS = [
  { id: 'GK', n: 'Kaleci', gs: ['GK'], need: 2 },
  { id: 'CB', n: 'Stoper', gs: ['CB'], need: 4 },
  { id: 'FB', n: 'Bek', gs: ['FB', 'WB'], need: 4 },
  { id: 'DM', n: 'Merkez orta saha', gs: ['DM', 'CM'], need: 5 },
  { id: 'WIDE', n: 'Kanat', gs: ['WM', 'W'], need: 4 },
  { id: 'AM', n: 'On numara', gs: ['AM'], need: 2 },
  { id: 'ST', n: 'Forvet', gs: ['ST'], need: 3 },
];
const ALL_G = ['GK', 'CB', 'FB', 'WB', 'DM', 'CM', 'WM', 'W', 'AM', 'ST'];

/** Attribute families with Turkish names (1–20 scale). */
export const FAMILIES = {
  pass: { n: 'Pas ve teknik', k: ['pas', 'fir', 'tec', 'vis'] },
  brain: { n: 'Oyun zekâsı', k: ['dec', 'cmp', 'ant'] },
  pace: { n: 'Hız', k: ['pac', 'acc'] },
  engine: { n: 'Dayanıklılık', k: ['sta', 'wor'] },
  fight: { n: 'Mücadele', k: ['agg', 'bra', 'tea'] },
  def: { n: 'Savunma', k: ['tck', 'mar', 'pos'] },
  air: { n: 'Hava topu', k: ['hea', 'jum', 'str'] },
  wide: { n: 'Orta ve çalım', k: ['cro', 'dri'] },
  finish: { n: 'Bitiricilik', k: ['fin', 'otb', 'cmp'] },
};

/**
 * What each playing style (ids of ui/screens/tactics-meta STYLES) asks of the squad: [family, slot groups (null = whole
 * squad), weight]. A style suits the squad when these families are above the squad's own average.
 */
export const STYLE_NEEDS = {
  sahip: [['pass', ['CB', 'DM', 'CM', 'AM'], 2], ['brain', ['DM', 'CM', 'AM'], 1.5], ['engine', null, 0.5]],
  hizli: [['pace', ['W', 'WM', 'ST', 'AM'], 2], ['finish', ['ST', 'W', 'AM'], 1], ['pass', ['CM', 'AM'], 0.7]],
  organize: [['def', ['CB', 'FB', 'DM'], 2], ['brain', ['CB', 'DM'], 1], ['pace', ['ST', 'W', 'WM'], 1], ['fight', null, 0.5]],
  pres: [['engine', null, 2], ['fight', null, 1], ['pace', null, 1]],
  kanat: [['wide', ['FB', 'WB', 'WM', 'W'], 2], ['air', ['ST'], 1.2], ['pace', ['FB', 'WB', 'WM', 'W'], 0.8]],
  direkt: [['air', ['ST', 'CB'], 1.8], ['fight', null, 1], ['pace', ['ST'], 0.8]],
  otobus: [['def', ['CB', 'FB', 'DM'], 2], ['air', ['CB'], 1.2], ['fight', null, 1], ['engine', null, 0.5]],
  denge: [],
};

/** Mentality steps with what they do in the match engine (match/tactics teamParams: risk, push, rest-defence). */
export const MENTALITY = [
  { v: 1, n: 'Çok savunmacı', d: 'Topun gerisinde çok oyuncu kalır, risk alınmaz.', plus: 'Kontraya çok az açık verirsin', minus: 'Az pozisyon üretirsin, baskı altında kalırsın' },
  { v: 2, n: 'Savunmacı', d: 'Önce yerleşim; hücuma kontrollü sayıda oyuncu çıkar.', plus: 'Daha az kontra yersin', minus: 'Hücumda sayı az kalır' },
  { v: 3, n: 'Dengeli', d: 'Risk ve güvenlik ortada.', plus: 'Her rakibe uyar', minus: 'Belirgin bir üstünlük vermez' },
  { v: 4, n: 'Hücum', d: 'Bekler ve orta sahalar daha önde, paslar daha cesur.', plus: 'Daha çok şut ve orta, rakip yarı sahada uzun süre', minus: 'Top kaybında arkada daha az oyuncu' },
  { v: 5, n: 'Çok hücum', d: 'Herkes ileride, her pas ileri.', plus: 'En çok pozisyonu üretir', minus: 'Kontralara açık, top kaybı artar' },
];

const val = (x) => (Array.isArray(x) ? (x[0] + x[1]) / 2 : x);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const famAvg = (ps, fam) => mean(ps.flatMap((p) => FAMILIES[fam].k.map((k) => val(p.at?.[k])).filter((x) => x != null)));
/** The slot group a player fits best (ties: the order of ALL_G). */
export function mainGroup(p) { let best = 'CM', bv = -1; for (const g of ALL_G) { const v = posFit(p.pos, g); if (v > bv + 1e-9) { bv = v; best = g; } } return best; }
const ok = (p) => p && !p.inj && !p.ban;
const strength = (p) => p.ca ?? (p.ovr != null ? p.ovr : mean(Object.values(p.at || {}).map(val).filter((x) => x != null)) ?? 0);

/**
 * Squad profile: per area the players who can play there, the best two, a verdict; attribute families vs the squad
 * average; the key players.
 * @param {any[]} players
 */
export function squadProfile(players) {
  const ps = players.filter(Boolean);
  const top = ps.slice().sort((a, b) => strength(b) - strength(a)).slice(0, 16);
  const fams = Object.fromEntries(Object.keys(FAMILIES).map((f) => [f, famAvg(top, f)]));
  const overall = mean(Object.values(fams).filter((x) => x != null)) ?? 10;
  const teamQ = mean(top.slice(0, 11).map(strength)) || 1;
  const areas = GROUPS.map((G) => {
    const can = ps.filter((p) => G.gs.some((g) => posFit(p.pos, g) >= 0.8)).sort((a, b) => strength(b) - strength(a));
    const avail = can.filter(ok);
    const best = avail.slice(0, 2);
    const q = best.length ? mean(best.map(strength)) : 0;
    const rel = G.id === 'GK' ? 1 : q / teamQ; // keepers are rated on other attributes: judged on numbers only
    const verdict = !avail.length ? 'Oyuncu yok' : avail.length < Math.ceil(G.need / 2) ? 'Derinlik çok az' : rel >= 1.04 ? 'Güçlü bölge' : rel <= 0.93 ? 'Zayıf halka' : avail.length < G.need ? 'Yedek az' : 'Yeterli';
    const tone = /yok|çok az|Zayıf/.test(verdict) ? 'neg' : verdict === 'Güçlü bölge' ? 'acc' : verdict === 'Yedek az' ? 'warn' : 'n';
    return { id: G.id, n: G.n, count: avail.length, need: G.need, out: can.length - avail.length, best: best.map((p) => p.id), q, rel, verdict, tone };
  });
  const famList = Object.entries(fams).map(([id, v]) => ({ id, n: FAMILIES[id].n, v, rel: v == null ? 0 : v - overall })).sort((a, b) => b.rel - a.rel);
  const key = top.slice(0, 5).map((p) => ({ id: p.id, g: mainGroup(p) }));
  return { areas, fams: famList, overall, key };
}

/**
 * How well each playing style suits the squad: 52 = neutral, higher = the needed attribute families are above the
 * squad's own average. @returns {{id:string, score:number, why:{n:string, rel:number}[]}[]} best first
 */
export function styleFits(players, styleIds = Object.keys(STYLE_NEEDS)) {
  const ps = players.filter(ok).sort((a, b) => strength(b) - strength(a)).slice(0, 16);
  const overall = mean(Object.keys(FAMILIES).map((f) => famAvg(ps, f)).filter((x) => x != null)) ?? 10;
  const byG = (gs) => (gs ? ps.filter((p) => gs.some((g) => posFit(p.pos, g) >= 0.8)) : ps);
  const raw = styleIds.map((id) => {
    const needs = STYLE_NEEDS[id] || [];
    let s = 0, w = 0; const why = [];
    for (const [fam, gs, wt] of needs) {
      const v = famAvg(byG(gs), fam); if (v == null) continue;
      const rel = v - overall; s += rel * wt; w += wt; why.push({ n: FAMILIES[fam].n, rel });
    }
    return { id, raw: w ? s / w : null, why: why.sort((a, b) => b.rel - a.rel) };
  });
  // position groups are naturally strong in their own families (wingers are quick): centre on the mean of the styles,
  // so the scores spread around 55 and say which style suits THIS squad better than the others
  const rs = raw.filter((x) => x.raw != null).map((x) => x.raw); const mid = mean(rs) ?? 0;
  return raw.map((x) => ({ id: x.id, score: Math.round(Math.max(10, Math.min(95, 55 + (x.raw == null ? 0 : (x.raw - mid) * 16)))), why: x.why }))
    .sort((a, b) => b.score - a.score);
}

/**
 * The assistant's XI for a role plan: greedy over (player, slot) pairs by slot suitability, so every slot gets the best
 * free player and no one plays twice.
 */
export function planXI(players, presetId) {
  const ps = presetSlots(presetId);
  const oopDefs = FORMATIONS[ps.formation], ipDefs = IP_FORMATIONS[ps.ipFormation || ps.formation];
  const avail = players.filter(ok);
  const R = ps.slots.map((s, i) => { const od = oopDefs[i], idf = ipDefs.find((d) => d.slot === s.ipSlot) || od; return avail.map((p) => ({ p, r: slotRating(p, od, idf, s) })); });
  const pairs = []; R.forEach((row, i) => row.forEach((x) => pairs.push({ i, ...x })));
  pairs.sort((a, b) => b.r - a.r);
  const pick = new Array(ps.slots.length).fill(null), used = new Set();
  for (const x of pairs) { if (pick[x.i] || used.has(x.p.id)) continue; pick[x.i] = x; used.add(x.p.id); }
  const xi = ps.slots.map((s, i) => {
    const x = pick[i]; const alt = x ? R[i].filter((y) => !used.has(y.p.id)).sort((a, b) => b.r - a.r)[0] : null;
    return { slot: s.slot, ip: s.ip, oop: s.oop, g: oopDefs[i].g, pid: x ? x.p.id : null, r: x ? x.r : 0, stars: x ? ratingStars(x.r) : 0, alt: alt ? { pid: alt.p.id, r: alt.r } : null };
  });
  const avg = mean(xi.map((x) => x.r)) || 0;
  return { id: presetId, formation: ps.formation, ipFormation: ps.ipFormation, slots: ps.slots, tac: ps.tac, xi, avg, stars: ratingStars(avg) };
}

/**
 * Role plans ranked by the XI they would field. `fit` 0..100 is relative to the best plan of all PRESETS for this squad.
 * @param {any[]} players @param {string[]} [planIds] plans to rank (default: all)
 */
export function planFits(players, planIds = PRESETS.map((p) => p.id)) {
  const all = PRESETS.map((P) => planXI(players, P.id));
  const best = Math.max(...all.map((x) => x.avg), 1e-6);
  return planIds.map((id) => all.find((x) => x.id === id)).filter(Boolean).map((x) => {
    const P = PRESETS.find((p) => p.id === x.id);
    const weak = x.xi.filter((s) => s.r < x.avg * 0.88).map((s) => s.slot);
    return { ...x, name: P.name, tags: P.tags, cost: P.cost, oop: P.oop, ip: P.ip, fit: Math.round(100 * Math.pow(x.avg / best, 3)), weak };
  }).sort((a, b) => b.avg - a.avg);
}

export const ATTR_TR = { pas: 'pas', fir: 'ilk dokunuş', tec: 'teknik', vis: 'vizyon', dec: 'karar', cmp: 'soğukkanlılık', ant: 'önsezi', pac: 'hız', acc: 'çabukluk', sta: 'dayanıklılık',
  wor: 'çalışkanlık', agg: 'agresiflik', bra: 'cesaret', tea: 'takım oyunu', tck: 'top kapma', mar: 'adam tutma', pos: 'pozisyon alma', hea: 'kafa', jum: 'sıçrama', str: 'güç',
  cro: 'orta', dri: 'top sürme', fin: 'bitiricilik', otb: 'topsuz oyun', lon: 'uzaktan şut', fla: 'yetenek', ref: 'refleks', han: 'elle kontrol', one: 'bire bir', aer: 'hava hakimiyeti',
  cmd: 'alan hakimiyeti', kic: 'degaj', com: 'iletişim', thr: 'el ile oyun', ecc: 'sıra dışılık', pun: 'yumruklama', con: 'konsantrasyon', agi: 'çeviklik', bal: 'denge', ldr: 'liderlik', det: 'kararlılık' };
const ROLE_KEYS = (() => { try { return Object.fromEntries(ipRoleList().map((r) => [r.id, r.key])); } catch { return {}; } })();
/** Short reason for a pick: the player's two best attributes among the in-possession role's key attributes. */
export function pickReason(p, ipRole) {
  const keys = (ROLE_KEYS[ipRole] || []).filter((k) => val(p.at?.[k]) != null);
  const best = keys.map((k) => [k, val(p.at[k])]).sort((a, b) => b[1] - a[1]).slice(0, 2);
  return best.length ? best.map(([k, v]) => `${ATTR_TR[k] || k} ${Math.round(v)}`).join(', ') : '';
}

/** Wizard play style id → manager philosophy (person.style.philosophy, world/schema PHILOSOPHIES). */
export const STYLE_PHILO = { sahip: 'possession', hizli: 'counter', organize: 'counter', pres: 'gegenpress', kanat: 'wing', direkt: 'direct', otobus: 'defensive', denge: 'balanced' };

/** Counter-style against the next opponent's likely approach (game/tactics oppTactics().style). */
const VS = {
  pressing: { style: 'direkt', text: 'önde basacak: presin arkasına erken top atıp ikinci toplara koşarsak baskısını boşa çıkarırız' },
  possession: { style: 'hizli', text: 'topu tutmak isteyecek: kompakt durup top kazanınca hızlı çıkarsak arkada boşluk bulur' },
  counter: { style: 'sahip', text: 'kontraya yatacak: topu biz tutalım, sabırla kuralım, kaybedince hemen geri kazanalım' },
  wing: { style: 'organize', text: 'kanatlardan gelecek: derin ve dar bir blokla ortaları karşılayıp boşluğu bulunca çıkalım' },
  defensive: { style: 'kanat', text: 'derin savunacak: sahayı genişletip bekleri bindirelim, ceza sahasına ortayla açalım' },
};
/**
 * The assistant's style suggestion against an opponent. Only when that style is not far below the squad's best fit
 * (a style the squad cannot play is no answer). @param {string} oppStyle @param {{id:string,score:number}[]} fits styleFits()
 * @returns {{style:string, text:string}|null}
 */
export function vsOpponent(oppStyle, fits = []) {
  const v = VS[oppStyle]; if (!v) return null;
  const best = fits[0]?.score ?? 0; const f = fits.find((x) => x.id === v.style);
  if (fits.length && (!f || f.score < best - 15)) return null;
  return { style: v.style, text: v.text };
}

/** Shape of a formation from its out-of-possession slots (FORMATIONS): who stands where. */
export function shapeOf(formation) {
  const D = FORMATIONS[formation]; if (!D) return null;
  const n = (gs) => D.filter((d) => gs.includes(d.g)).length;
  return { st: n(['ST']), cb: n(['CB']), wb: n(['WB']), fb: n(['FB']), dm: n(['DM']), mid: n(['DM', 'CM', 'AM']), wide: n(['W', 'WM', 'WB']), att: n(['W', 'WM']) };
}
/**
 * The assistant's read of the opponent's likely formation against each plan: a few plain football rules (two strikers
 * want a spare centre-back, a lone striker does not; numbers in central midfield; a narrow side leaves the flanks; a
 * back three leaves room behind its wing-backs). Each plan gets a score (−2..+4) with its reasons; `pick` is the plan
 * to suggest: the best score among plans this squad can play well (fit within 15 of the best), null when nothing gains.
 * @param {string} oppFormation @param {{id:string, oop:string, fit:number}[]} plans planFits()
 * @returns {{formation:string, read:string, byId:Record<string,{score:number, why:string[]}>, pick:string|null}|null}
 */
export function vsFormation(oppFormation, plans = []) {
  const O = shapeOf(oppFormation); if (!O || !plans.length) return null;
  const read = [
    O.st >= 2 ? 'iki forvetle oynar' : O.st === 1 ? 'tek forvetle oynar' : 'forvetsiz oynar',
    O.cb >= 3 ? `arkada üç stoper ve ${O.wb ? 'kanat bekleri' : 'bekler'}` : null,
    O.att === 0 && O.wb === 0 ? 'kanatları boş bırakır (dar diziliş)' : null,
    `merkezde ${O.mid} orta saha`,
  ].filter(Boolean).join(', ');
  const byId = {};
  for (const P of plans) {
    const U = shapeOf(P.oop); if (!U) continue; let s = 0; const why = [];
    if (O.st >= 2) {
      if (U.cb >= 3) { s += 2; why.push('üç stoperle iki forvete karşı bir adam fazlamız var'); }
      else if (U.dm >= 1) { s += 1; why.push('ön libero iki forvetin arasına düşer'); }
      else { s -= 1; why.push('iki stoper iki forvetle bire bir kalır'); }
    } else if (O.st === 1) {
      if (U.cb >= 3) { s -= 1; why.push('tek forvete üç stoper fazla, orta sahada bir adam eksik kalırız'); }
      else { s += 1; why.push('iki stoper tek forveti rahat karşılar'); }
    }
    if (U.mid > O.mid) { s += 1; why.push(`merkezde sayıca üstüz (biz ${U.mid}, onlar ${O.mid})`); }
    else if (U.mid < O.mid - 1) { s -= 1; why.push(`merkezde sayıca geride kalırız (biz ${U.mid}, onlar ${O.mid})`); }
    if (O.att === 0 && O.wb === 0 && U.wide >= 2) { s += 1; why.push('dar oynayan rakibe karşı kanatlarımız boşta'); }
    if (O.cb >= 3 && U.att >= 2) { s += 1; why.push('kanat oyuncularımız kanat beklerin arkasına koşar'); }
    byId[P.id] = { score: s, why };
  }
  const top = Math.max(...plans.map((p) => p.fit ?? 0));
  const ok = plans.filter((p) => byId[p.id] && (p.fit ?? 0) >= top - 15).sort((a, b) => byId[b.id].score - byId[a.id].score || (b.fit ?? 0) - (a.fit ?? 0));
  const pick = ok[0] && byId[ok[0].id].score > 0 ? ok[0].id : null;
  return { formation: oppFormation, read, byId, pick };
}

// Oyuncu profili (v5): a rich header (identity, stars, money, condition, sharpness, morale, health, squad status, form)
// and seven sections: Genel (attributes with role highlight and recent change arrows, position competence, last ten
// ratings, report summary), Raporlar (staff or scout report, form and development view, personality, roles),
// Form (season figures, competitions, match log), Kariyer (seasons, transfers, honours), Sözleşme (terms, clauses,
// happiness, renewal), Gelişim (ability over time, attribute changes, individual training) and Sağlık (injuries).
// Derived figures come from selectors (player-data.js → game/player-insight.js), never from this view.
import { h, icon, btn, panel, face, posChip, tag, empty, crest, meter10, facts, clubVars, seg, select } from '../ds/ui.js';
import { ctxBtn } from '../ds/ctxmenu.js';
import { pitchSvg, lineChart } from '../ds/charts.js';
import { fmt, GROUPS, ATTR, KEY_ATTR, POS, POS_XY, clubShort } from '../ds/football.js';
import { flag } from '../ds/flags.js';
import { sheet, toast } from '../ds/overlay.js';
import { playerProgressPanel } from './progress.js';
import { starsEl, starsOf, starRow } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { statusTags, moraleWord, slotOf, playerMenu } from './squad.js';
import { openBid, scoutPlayer, ilgiBadge } from './transfer.js';
import { cmpAdd } from './compare.js';
import { roleFamWord } from './familiarity.js';
import { tl, tx } from '../../i18n/i18n.js';
import { AREAS_TR, INTENSITY } from './training-data.js';
import { guard } from './delegation.js';
import * as D from './player-data.js';

const ui = { tab: 'gen', role: '', pg: '', rolePid: null };
const TABS = [['gen', 'Genel'], ['rep', 'Raporlar'], ['form', 'Form'], ['car', 'Kariyer'], ['con', 'Sözleşme'], ['dev', 'Gelişim'], ['med', 'Sağlık']];
/** Older links: ?t=car was "Kariyer ve istatistik". */
const TAB_ALIAS = { stats: 'form' };

/** World position code → tactical slot group (roles.js). */
export const POS_G = { GK: 'GK', DC: 'CB', DL: 'FB', DR: 'FB', WBL: 'WB', WBR: 'WB', DM: 'DM', MC: 'CM', ML: 'WM', MR: 'WM', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' };
const NAT = { TR: 'Türkiye', EN: 'İngiltere', ES: 'İspanya', DE: 'Almanya', IT: 'İtalya', BR: 'Brezilya', FR: 'Fransa', NG: 'Nijerya', NL: 'Hollanda' };
export const natName = (c) => NAT[c] || (() => { try { return sel.world?.()?.countries?.[c]?.name; } catch { return null; } })() || c;
const PERS_TXT = { 'Örnek profesyonel': 'Antrenmandan en yüksek verimi alır, gençlere örnek olur.', Profesyonel: 'Antrenmandan fazla verim alır, nadiren disiplin sorunu çıkarır.', Hırslı: 'Daha büyük kulüp ve daha yüksek maaş ister; başarı onu motive eder.', Sadık: 'Kulübüne bağlıdır, ayrılık konusunu açmaz.', Asabi: 'Sinirli anlarında kart görebilir; sert konuşmalar ters tepebilir.', 'Baskıdan etkilenir': 'Büyük maçlarda performansı düşebilir; sakin konuşmalar iyi gelir.', Rahat: 'Antrenmanda kendini zorlamaz; gelişimi yavaş olabilir.', Dengeli: 'Belirgin bir uç özelliği yok, ortama uyum sağlar.' };
const FOOT = { R: 'Sağ ayak', L: 'Sol ayak', B: 'İki ayaklı' };

/** Five-step colour level for a 1–20 attribute (ranges use the midpoint). */
const lvl = (v) => { const x = Array.isArray(v) ? (v[0] + v[1]) / 2 : v; return x == null ? 0 : x <= 5 ? 1 : x <= 9 ? 2 : x <= 13 ? 3 : x <= 16 ? 4 : 5; };
const num = (v) => (Array.isArray(v) ? (v[0] + v[1]) / 2 : v);
/** Match rating tone: hi ≥ 7.5, ok ≥ 6.8, md ≥ 6.2, lo below. */
export const rTone = (r) => (r == null ? '' : r >= 7.5 ? 'hi' : r >= 6.8 ? 'ok' : r >= 6.2 ? 'md' : 'lo');
const clubN = (id) => { const c = id != null ? sel.club(id) : null; return c ? clubShort(c) : '–'; };
const compN = (id) => { const c = sel.comp?.(id); return c ? (c.short || c.name) : '–'; };
const pctStars = (pct) => Math.max(0.5, Math.round(pct / 10) / 2);
/** Role stars on his ability-star scale (best role = his ability stars); the 0–100 fallback only without the port. */
const roleSt = (p, g, rid, pct) => { const v = sel.roleStars?.(p.id, g, rid); return v != null ? v : pctStars(pct); };
const fogHidden = (p) => !p.own && (p.kn ?? 100) < 25;

// ------------------------------------------------------------------ attributes
/** One attribute row: name, 1–20 bar, value, a small arrow when it moved in the last eight weeks.
 *  mark: position key (gold dot); rk: role key from the chosen role (1 ana, 2 yardımcı, green row + marker + tooltip). */
function attrRow(k, v, mark, d, rk, roleName) {
  const L = lvl(v), n = num(v);
  const val = v == null ? h('span', { class: 'pa-v pa-v--x', 'data-tip': 'Bilinmiyor: gözlemci raporu gerekli' }, '–')
    : Array.isArray(v) ? h('span', { class: `pa-v pa-v--r pa-v--l${L}`, 'data-tip': 'Tahmini aralık' }, `${v[0]}–${v[1]}`)
      : h('span', { class: `pa-v pa-v--l${L}` }, v);
  const bar = h('span', { class: ['pa-bar', Array.isArray(v) && 'is-r'], 'aria-hidden': 'true' },
    v == null ? null : Array.isArray(v) ? h('i', { class: `pa-l${L}`, style: { left: `${(v[0] - 1) / 19 * 100}%`, width: `${Math.max(4, (v[1] - v[0]) / 19 * 100)}%` } })
      : h('i', { class: `pa-l${L}`, style: { width: `${Math.max(4, (n - 1) / 19 * 100)}%` } }));
  const arrow = d ? h('b', { class: ['pp-tr', d > 0 ? 'is-up' : 'is-dn'], 'data-tip': tl('Son 8 haftada {d}', 'Last 8 weeks: {d}', { d: `${d > 0 ? '+' : ''}${d}` }), 'aria-label': `${d > 0 ? '+' : ''}${d}` }, d > 0 ? '▲' : '▼') : null;
  const rkTxt = rk === 1 ? 'Ana özellik' : rk === 2 ? 'Yardımcı özellik' : null;
  const tip = rkTxt ? tl('{a}: {r} rolü için {w}', '{a}: {w} for the {r} role', { a: ATTR[k], r: roleName, w: rk === 1 ? 'çok önemli' : 'önemli' }) : ATTR[k];
  return h('li', { class: ['pa-row', !rk && mark === 1 && 'is-key', !rk && mark === 2 && 'is-key2', rk === 1 && 'is-rk1', rk === 2 && 'is-rk2'], title: rkTxt ? tip : null },
    h('span', { class: 'pa-n', title: tip }, rk ? h('i', { class: 'pa-rk', 'aria-hidden': 'true' }, rk === 1 ? '◆' : '◇') : null, ATTR[k], rkTxt ? h('span', { class: 'sr' }, ` (${tx(rkTxt)})`) : null), bar, h('span', { class: 'pp-av' }, arrow, val));
}
function attrColumn(g, p, hl, trend) {
  const vals = g.a.map((k) => num(p.at[k])).filter((v) => typeof v === 'number');
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  return h('div', { class: 'pl-acol pa-col' }, h('div', { class: 'pa-col__h' }, h('b', null, g.n), avg != null ? h('span', { class: `pa-avg pa-l${lvl(avg)}`, 'data-tip': 'Grup ortalaması' }, fmt.dec(avg, 1)) : null),
    h('ul', null, g.a.slice().sort((a, b) => ATTR[a].localeCompare(ATTR[b], 'tr')).map((k) => attrRow(k, p.at[k], hl.pos[k] || 0, trend[k], hl.rk[k] || 0, hl.name))));
}

// ------------------------------------------------------------------ role highlight
/** Slot groups of his positions, natural first. */
const groupsOf = (p) => [...new Set(p.pos.map((x) => POS_G[x]).filter(Boolean))];
/** Roles of one slot group, best for him first (stars from the same roleRating the game uses) unless his ratings are hidden. */
function groupRoles(p, g) {
  const hide = fogHidden(p);
  const list = D.roleList().filter((r) => r.g.includes(g)).map((r) => {
    const v = hide ? null : sel.roleRating(p.id, g, r.id);
    return { r, g, v, pct: v == null ? null : Math.round(Math.max(0, Math.min(100, (v - 6) / 12 * 100))) };
  });
  return hide ? list : list.sort((a, b) => b.v - a.v);
}
/** The highlighted role "G:id" for this player: kept while on his profile, the best role on arrival, '' when cleared. */
function curRole(p) {
  if (ui.rolePid !== p.id) {
    ui.rolePid = p.id; const best = fogHidden(p) ? null : roleFit(p)[0];
    const g0 = groupsOf(p)[0]; const r0 = best ? `${best.g}:${best.r.id}` : g0 ? `${g0}:${groupRoles(p, g0)[0]?.r.id}` : '';
    ui.role = r0; ui.pg = r0.split(':')[0] || g0 || '';
  }
  const gs = groupsOf(p);
  if (ui.role && !gs.includes(ui.role.split(':')[0])) ui.role = '';
  if (!gs.includes(ui.pg)) ui.pg = gs[0] || '';
  return ui.role;
}
const setRole = (v) => { ui.role = v; if (v) ui.pg = v.split(':')[0]; refresh(); };
/** What to mark: role keys (green) from the role's engine weights when a role is chosen, else the position's key list (gold). */
function highlight(p) {
  const v = curRole(p);
  if (v) {
    const [g, id] = v.split(':'); const k = D.roleKeyAttrs(g, id); const rk = {};
    for (const a of k.primary) rk[a] = 1; for (const a of k.secondary) rk[a] = 2;
    return { rk, pos: {}, name: D.roleList().find((r) => r.id === id)?.name || '', keys: k };
  }
  return { rk: {}, pos: Object.fromEntries((KEY_ATTR[p.pos[0]] || []).map((k) => [k, 1])), name: '', keys: null };
}
/** Position tabs, role chips with his suitability stars, and the "important for this role" line. */
function rolePicker(p, hl) {
  const gs = groupsOf(p); if (!gs.length) return null;
  const g = ui.pg; const roles = groupRoles(p, g);
  const pickGroup = (x) => { ui.pg = x; const top = groupRoles(p, x)[0]; ui.role = top ? `${x}:${top.r.id}` : ''; refresh(); };
  const names = (ks) => ks.map((k) => tx(ATTR[k])).join(', ');
  return h('div', { class: 'pp-rp' },
    h('div', { class: 'pp-rp__top' },
      h('span', { class: 'pp-rp__lbl', id: 'pp-rp-lbl' }, 'Rol seç'),
      gs.length > 1 ? seg(gs.map((x) => ({ v: x, l: POS_LABEL_G[x] || x })), g, pickGroup, { size: 's', label: 'Mevki' }) : h('span', { class: 'pp-rp__g' }, POS_LABEL_G[g] || g),
      ui.role ? h('button', { type: 'button', class: 'pp-rp__clr k-lnk', onclick: () => setRole('') }, icon('x', { size: 12 }), 'Vurguyu kaldır') : null),
    h('div', { class: 'pp-rp__roles', role: 'group', 'aria-labelledby': 'pp-rp-lbl' }, roles.map((x) => {
      const v = `${g}:${x.r.id}`; const on = ui.role === v;
      return h('button', { type: 'button', class: ['pp-rp__chip', on && 'is-on'], 'aria-pressed': String(on), title: on ? 'Vurguyu kaldırmak için tekrar dokun' : 'Bu rolün önemli özelliklerini vurgula',
        onclick: () => setRole(on ? '' : v) }, h('span', { class: 'pp-rp__n' }, x.r.name), x.pct != null ? starsFix(roleSt(p, g, x.r.id, x.pct)) : null);
    })),
    hl.keys ? h('p', { class: 'pp-rp__keys' }, h('span', null, tl('{r} için önemli:', 'Important for {r}:', { r: hl.name })), ' ',
      h('b', { class: 'pp-rp__k1' }, names(hl.keys.primary)), hl.keys.secondary.length ? h('span', { class: 'pp-rp__k2' }, `; ${names(hl.keys.secondary)}`) : null)
      : h('p', { class: 'pp-rp__keys mu' }, 'Bir rol seçince o rol için önemli özellikler yeşille işaretlenir.'));
}
function attrPanel(p, fog, jobless) {
  const gk = p.pos[0] === 'GK';
  const shown = gk ? [GROUPS[3], GROUPS[1], GROUPS[2]] : GROUPS.filter((g) => g.k !== 'gk');
  const trend = p.own ? D.attrTrend(p.id) : {};
  const hl = highlight(p);
  const sub = fog ? (p.kn < 25 ? (jobless ? 'İlk izlenim: geniş tahmini aralıklar. Bir kulübe geçip gözlemci gönderince daralır.' : 'İlk izlenim: geniş tahmini aralıklar. Gözlemci gönder, aralıklar daralsın.') : 'Çizgili değerler tahmini aralık; gözlem arttıkça daralır.')
    : Object.keys(trend).length ? 'Ok: son 8 haftada değişen özellik' : null;
  return panel('Özellikler', { sub, cls: 'pl-attrs pp-attrs' },
  rolePicker(p, hl),
  h('div', { class: 'pl-acols' }, shown.map((g) => attrColumn(g, p, hl, trend))),
  h('div', { class: 'pa-leg' }, [[5, '17–20'], [4, '14–16'], [3, '10–13'], [2, '6–9'], [1, '1–5']].map(([b, l]) => h('span', null, h('i', { class: `pa-l${b}` }), l)),
    hl.keys ? [h('span', { class: 'pa-leg__rk' }, h('i', { class: 'pa-lrk1', 'aria-hidden': 'true' }, '◆'), 'Ana özellik'), h('span', { class: 'pa-leg__rk' }, h('i', { class: 'pa-lrk2', 'aria-hidden': 'true' }, '◇'), 'Yardımcı özellik')]
      : h('span', null, h('i', { class: 'pa-lk' }), 'Mevki için kritik'),
    fog ? h('span', null, h('i', { class: 'pa-lr' }), 'Tahmini aralık') : null));
}
const POS_LABEL_G = { GK: 'Kaleci', CB: 'Stoper', FB: 'Bek', WB: 'Kanat bek', DM: 'Ön libero', CM: 'Orta saha', WM: 'Kenar orta saha', W: 'Kanat', AM: 'On numara', ST: 'Forvet' };

// ------------------------------------------------------------------ positions and roles
/** Role suitability for the player's positions: best five as 0–100 and stars. */
function roleFit(p) {
  const groups = [...new Set(p.pos.map((x) => POS_G[x]).filter(Boolean))];
  const roles = Object.values(sel.roles()); const out = [];
  for (const g of groups) for (const r of roles.filter((x) => x.g.includes(g))) { const v = sel.roleRating(p.id, g, r.id); out.push({ r, g, v, pct: Math.round(Math.max(0, Math.min(100, (v - 6) / 12 * 100))) }); }
  return out.sort((a, b) => b.v - a.v).filter((x, i, a) => a.findIndex((y) => y.r.id === x.r.id) === i).slice(0, 5);
}
/** Pitch with every position coloured by competence (Doğal / Usta / Yeterli / Zayıf). */
function compMap(p) {
  const known = p.own || (p.kn ?? 0) >= 100;
  const list = D.positionsOf(p.id, known) || Object.keys(POS_XY).map((pos) => ({ pos, k: p.pos[0] === pos ? 'nat' : p.pos.includes(pos) ? 'acc' : null, ovr: null }));
  const wrap = h('div', { class: 'pp-cmap', role: 'img', 'aria-label': `Mevki yetkinliği: ${list.filter((x) => x.k).map((x) => `${POS[x.pos]?.[1]} ${D.COMP_TR[x.k]}`).join(', ')}` }, pitchSvg());
  for (const x of list) {
    const [px, py] = POS_XY[x.pos] || [50, 50];
    wrap.appendChild(h('span', { class: ['pp-cmap__d', x.k && `is-${x.k}`], style: { left: `${px}%`, bottom: `${py}%` },
      'data-tip': `${POS[x.pos][1]}: ${x.k ? D.COMP_TR[x.k] : 'oynamaz'}${x.ovr != null && x.k ? `, bu mevkide güç ${x.ovr}` : ''}` }, x.k ? POS[x.pos][0] : ''));
  }
  return h('div', { class: 'pp-cmapw' }, wrap,
    h('ul', { class: 'pp-cleg' }, ['nat', 'acc', 'com', 'unc'].map((k) => h('li', null, h('i', { class: `is-${k}` }), D.COMP_TR[k]))),
    known ? posStrength(list) : null);
}
/** Strength at every position he can fill, strongest first, with a bar; and what playing off his natural spot costs. */
function posStrength(list) {
  const rows = list.filter((x) => x.k && x.ovr != null).sort((a, b) => b.ovr - a.ovr).slice(0, 7);
  if (!rows.length) return null;
  const nat = rows.find((x) => x.k === 'nat'); const best = rows[0];
  const sc = (v) => `${Math.max(4, Math.min(100, (v - 30) / 0.65))}%`;
  const off = rows.filter((x) => x.k !== 'nat');
  const worst = off.length && nat ? off[off.length - 1] : null;
  return h('div', { class: 'pp-cpos' },
    h('ul', null, rows.map((x) => h('li', { class: `is-${x.k}` }, posChip(x.pos), h('span', null, POS[x.pos]?.[1] || x.pos, h('small', null, D.COMP_TR[x.k])),
      h('i', { class: 'pp-cpos__bar', 'aria-hidden': 'true' }, h('u', { style: { width: sc(x.ovr) } })), h('b', { class: 'num' }, x.ovr)))),
    nat && worst && worst.ovr < nat.ovr ? h('p', { class: 'mu t-s' }, tl('Doğal mevkisi dışında güç {a} ile {b} arasında düşer.', 'Away from his natural spot he loses {a} to {b} points.', { a: Math.max(0, nat.ovr - off[0].ovr), b: nat.ovr - worst.ovr }))
      : best && best.k !== 'nat' ? h('p', { class: 'mu t-s' }, tl('En güçlü olduğu yer: {p}.', 'Strongest at: {p}.', { p: POS[best.pos]?.[1] || best.pos })) : null);
}
function rolesPanel(p) {
  if (fogHidden(p)) return null;
  const list = roleFit(p); const cur = ui.tab === 'gen' ? curRole(p) : null;
  return panel('Rol uyumu', { sub: ui.tab === 'gen' ? 'En uygun roller · dokun, özellikleri vurgulansın' : 'Mevkilerindeki en uygun roller' }, h('ul', { class: 'pp-roles' }, list.map(({ r, g, pct }, i) => {
    const v = `${g}:${r.id}`; const on = cur === v;
    const body = [h('span', { class: 'pp-roles__n' }, r.name, i === 0 ? h('small', null, 'Önerilen') : null), starsFix(roleSt(p, g, r.id, pct)), h('b', { class: 'num' }, pct)];
    return h('li', { class: [i === 0 && 'is-best', on && 'is-on'] }, ui.tab === 'gen'
      ? h('button', { type: 'button', class: 'pp-roles__b', 'aria-pressed': String(on), title: 'Bu rolün önemli özelliklerini vurgula', onclick: () => setRole(on ? '' : v) }, body) : body);
  })));
}
/** Five stars for a fixed value (0.5 steps), styled like the ability stars. */
function starsFix(v) {
  const pc = (i) => `${Math.max(0, Math.min(1, v - i)) * 100}%`;
  return h('span', { class: 'k-stars k-stars--one k-stars--s', role: 'img', 'aria-label': `${String(v).replace('.', ',')} yıldız` }, [0, 1, 2, 3, 4].map((i) => h('i', { style: { '--a': pc(i), '--p': pc(i), '--u': pc(i) } })));
}

// ------------------------------------------------------------------ form
/** Last n ratings as bars, with result and opponent under each. */
export function ratingBars(log, o = {}) {
  if (!log.length) return empty('chart', 'Henüz maç yok', 'Oynadıkça maç puanları burada görünür.');
  const left = o.n ? Math.max(0, o.n - log.length) : 0;
  const pad = left && o.compact ? Array.from({ length: left }, () => null) : [];
  // Fewer matches than slots: the played ones from the left, then one dashed slot for the rest, so the gap reads as "still to come".
  const rest = left && !o.compact ? h('li', { class: 'pp-bars__rest', style: { 'grid-column': `span ${left}` } }, h('i', null, h('b', null, tl('{n} maç daha', '{n} more matches', { n: left })), h('small', null, 'Oynadıkça burada görünür'))) : null;
  return h('ol', { class: ['pp-bars', o.compact && 'is-compact'], 'aria-label': `Son ${log.length} maç puanı` }, [...pad, ...log].map((m) => (m == null ? h('li', { class: 'is-none', 'aria-hidden': 'true' }, h('i'), h('span', null, ''), h('small', null, ''))
    : h('li', { 'data-tip': `${fmt.dm(m.date)} · ${compN(m.compId)} · ${m.home ? '' : '@'}${clubN(m.opp)} ${m.gf}-${m.ga}${m.g ? ` · ${m.g} gol` : ''}${m.a ? ` · ${m.a} asist` : ''}${m.motm ? ' · maçın oyuncusu' : ''}${m.started ? '' : ' · yedekten'}` },
      h('i', { class: `is-${rTone(m.rating)}`, style: { height: `${Math.max(8, Math.min(100, (m.rating - 4.5) / 5 * 100))}%` } }, m.motm ? h('em', { 'aria-hidden': 'true' }, '★') : null),
      h('span', { class: 'num' }, fmt.dec(m.rating, 1)), h('small', { class: `is-${m.res}` }, o.compact ? m.res === 'W' ? 'G' : m.res === 'L' ? 'M' : 'B' : clubN(m.opp))))), rest);
}
function formPanel(p) {
  const log = D.matchLog(p.id, 10);
  const avg = log.length ? log.reduce((s, x) => s + x.rating, 0) / log.length : null;
  return panel('Son 10 maç', { sub: avg != null ? tl('Ortalama {v}', 'Average {v}', { v: fmt.dec(avg, 2) }) : null, action: h('a', { href: '#', class: 'k-lnk', onclick: (e) => { e.preventDefault(); ui.tab = 'form'; refresh(); } }, 'Form ayrıntısı') }, ratingBars(log, { n: 10 }));
}

// ------------------------------------------------------------------ reports
const AT_LIST = (xs) => xs.map((x) => (globalThis.MJ_LANG === 'en' ? tx(ATTR[x.k]).toLowerCase() : ATTR[x.k].toLocaleLowerCase('tr'))); // English: each name translated before the list is joined
const join = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} ${globalThis.MJ_LANG === 'en' ? 'and' : 've'} ${a[a.length - 1]}`);
/** Verdict, strengths, weaknesses and a one-line summary, from attributes as we know them. */
function reportData(p) {
  if (fogHidden(p)) return null;
  const sw = D.strengthsOf(p); const fit = sel.me()?.club ? D.fitForUs(p.id, p.own || (p.kn ?? 0) >= 60) : null;
  const best = roleFit(p)[0];
  const o = p.ovr ?? (p.ovrR ? (p.ovrR[0] + p.ovrR[1]) / 2 : null); const pv = p.pot ?? (p.potR ? (p.potR[0] + p.potR[1]) / 2 : null);
  const phase = p.age <= 21 && pv != null && pv - o >= 6 ? 'Gelişiyor: önünde ciddi bir yol var' : p.age <= 24 && pv != null && pv > o ? 'Gelişimini sürdürüyor'
    : p.age >= 32 ? 'Kariyerinin son dönemi: düşüş yakın' : p.age >= 30 ? 'Tecrübeli: seviyesini koruyor' : 'Zirve yaşlarında';
  let sum = '';
  if (sw) {
    const s = AT_LIST(sw.strong.slice(0, 3)); const w = AT_LIST(sw.weak.slice(0, 2)); const role0 = best ? best.r.name : (POS[p.pos[0]]?.[1] || ''); const en = globalThis.MJ_LANG === 'en'; const role = en ? tx(role0).toLowerCase() : role0.toLocaleLowerCase('tr'); const A = /^[aeiou]/.test(role) ? 'An' : 'A';
    sum = s.length && w.length ? (sw.rel ? tl('{s} yönleriyle öne çıkan bir {r}; {w} diğer yönlerinin gerisinde kalıyor.', '{A} {r} who stands out for {s}; his {w} {lag} behind the rest of his game.', { s: join(s), w: join(w), r: role, A, lag: w.length > 1 ? 'lag' : 'lags' })
      : tl('{s} yönleriyle öne çıkan bir {r}; {w} konusunda gelişmesi gerekiyor.', '{A} {r} who stands out for {s}; needs to improve his {w}.', { s: join(s), w: join(w), r: role, A }))
      : s.length ? tl('{s} yönleriyle öne çıkan, belirgin bir zaafı olmayan bir {r}.', '{A} {r} who stands out for {s}, with no clear weakness.', { s: join(s), r: role, A })
        : w.length ? tl('Sıradan bir {r}; {w} konusunda zayıf.', 'An ordinary {r}; weak in {w}.', { w: join(w), r: role }) : tl('Dengeli ama sivrilmeyen bir {r}.', 'A balanced {r} without a standout trait.', { r: role });
  }
  if (sum) sum = sum.charAt(0).toLocaleUpperCase(globalThis.MJ_LANG === 'en' ? 'en' : 'tr') + sum.slice(1);
  return { sw, fit, best, phase, sum };
}
const swList = (xs, p, tone) => h('ul', { class: `pp-sw is-${tone}` }, xs.map((x) => h('li', null, h('span', null, ATTR[x.k]), h('b', { class: `pa-v pa-v--l${lvl(p.at[x.k])}` }, Array.isArray(p.at[x.k]) ? `${p.at[x.k][0]}–${p.at[x.k][1]}` : p.at[x.k]))));
function verdict(d, p) {
  if (!d.fit) return null;
  const tone = { key: 'ok', first: 'ok', rot: 'md', future: 'info', backup: 'info', below: 'neg' }[d.fit.k];
  return h('div', { class: 'pp-verdict' }, h('small', null, p.own ? 'Bizim için' : 'Bize gelirse'), h('b', { class: `is-${tone}` }, d.fit.l),
    h('span', null, tl('{pos} mevkisinde güç {o}; kadromuzda {r}. sırada ({n} oyuncu).', '{o} at {pos}; would rank {r} of {n} in our squad.', { pos: POS[d.fit.pos]?.[1] || d.fit.pos, o: d.fit.ovr, r: d.fit.rank, n: d.fit.of })));
}
function reportSummary(p) {
  const d = reportData(p); if (!d) return null;
  return panel(p.own ? 'Teknik ekip raporu' : 'Gözlem özeti', { cls: 'pp-rs', action: h('a', { href: '#', class: 'k-lnk', onclick: (e) => { e.preventDefault(); ui.tab = 'rep'; refresh(); } }, 'Tam rapor') },
    verdict(d, p), d.sum ? h('p', { class: 'pp-sum' }, d.sum) : null,
    d.sw ? h('div', { class: 'pp-sw2' }, h('div', null, h('small', null, 'Güçlü'), swList(d.sw.strong.slice(0, 3), p, 'pos')), h('div', null, h('small', null, d.sw.rel ? 'Görece zayıf' : 'Zayıf'), d.sw.weak.length ? swList(d.sw.weak.slice(0, 3), p, 'neg') : h('p', { class: 'mu t-s' }, 'Mevkisi için belirgin zaaf yok'))) : null);
}
function reportFull(p) {
  const d = reportData(p);
  if (!d) return panel('Rapor', {}, h('p', { class: 'mu t-s' }, 'Bu oyuncuyu rapor yazacak kadar tanımıyoruz. Bir gözlemci gönder.'));
  const pct = d.best ? d.best.pct : null;
  return panel(p.own ? 'Teknik ekip raporu' : 'Gözlem raporu', { sub: p.own ? 'Antrenörlerin değerlendirmesi' : 'Gözlemcilerin bildiklerine göre', cls: 'pp-rep k-span2' },
    h('div', { class: 'pp-rep__top' },
      pct != null ? h('div', { class: 'gx-ring', style: `--v:${pct};--c:${pct >= 70 ? 'var(--good)' : pct >= 45 ? 'var(--gold)' : 'var(--warn)'}` }, h('b', null, pct), h('small', null, 'rol uyumu')) : null,
      h('div', { class: 'pp-rep__v' }, h('small', null, 'Önerilen rol'), d.best ? h('b', null, d.best.r.name) : null, h('span', null, d.phase)),
      verdict(d, p)),
    d.sum ? h('p', { class: 'pp-sum pp-sum--l' }, d.sum) : null,
    d.sw ? h('div', { class: 'pp-sw2 pp-sw2--l' },
      h('div', null, h('small', null, 'Güçlü yanları'), d.sw.strong.length ? swList(d.sw.strong, p, 'pos') : h('p', { class: 'mu t-s' }, 'Öne çıkan bir özelliği yok')),
      h('div', null, h('small', null, d.sw.rel ? 'Görece zayıf yanları' : 'Zayıf yanları'), d.sw.weak.length ? swList(d.sw.weak, p, 'neg') : h('p', { class: 'mu t-s' }, 'Mevkisi için belirgin zaaf yok'))) : null);
}
/** Coach view: recent form against his season, playing time against his status, development direction. */
function coachView(p) {
  const log = D.matchLog(p.id, 10); const st = p.stats || {};
  const recent = log.slice(-3); const rAvg = recent.length ? recent.reduce((s, x) => s + x.rating, 0) / recent.length : null;
  const all = log.length ? log.reduce((s, x) => s + x.rating, 0) / log.length : null;
  const ss = p.own ? D.squadStatus(p.id) : null; const tr = p.own ? D.attrTrend(p.id) : {};
  const up = Object.values(tr).filter((x) => x > 0).length, dn = Object.values(tr).filter((x) => x < 0).length;
  const lines = [];
  if (rAvg == null) lines.push(['mu', 'Form', 'Son dönemde maça çıkmadı; maç formunu ancak süre alarak kazanır.']);
  else lines.push([rAvg >= 7.2 ? 'ok' : rAvg < 6.5 ? 'neg' : 'md', 'Form', rAvg - (all ?? rAvg) >= 0.25 ? tl('Yükselişte: son 3 maç ortalaması {a}, 10 maçta {b}.', 'On the rise: last 3 average {a}, last 10 {b}.', { a: fmt.dec(rAvg, 2), b: fmt.dec(all, 2) })
    : (all ?? rAvg) - rAvg >= 0.25 ? tl('Düşüşte: son 3 maç ortalaması {a}, 10 maçta {b}.', 'Dipping: last 3 average {a}, last 10 {b}.', { a: fmt.dec(rAvg, 2), b: fmt.dec(all, 2) })
      : tl('İstikrarlı: son maçlarda ortalama {a}.', 'Steady: averaging {a} lately.', { a: fmt.dec(rAvg, 2) })]);
  if (ss && ss.share != null) lines.push([ss.gap < -0.2 ? 'warn' : 'ok', 'Süre', tl('Son 10 maçın %{s} kadarında ilk 11 başladı; {r} statüsü yaklaşık %{w} bekler.', 'Started {s}% of the last 10 matches; a {r} expects about {w}%.', { s: Math.round(ss.share * 100), w: Math.round(ss.want * 100), r: ss.l.toLocaleLowerCase('tr') })]);
  else if (ss) lines.push(['mu', 'Süre', `${st.apps || 0} maç, ${fmt.int(st.min || 0)} dakika (bu sezon). Süre beklentisi için en az 4 maç gerekiyor.`]);
  if (p.own) lines.push([up > dn ? 'ok' : dn > up ? 'neg' : 'md', 'Gelişim', up || dn ? tl('Son 8 haftada {u} özelliği arttı, {d} özelliği düştü.', 'In the last 8 weeks {u} attributes rose and {d} fell.', { u: up, d: dn }) : 'Son 8 haftada özelliklerinde değişiklik yok.']);
  if (p.pot != null && p.ovr != null) lines.push([p.pot - p.ovr >= 6 ? 'ok' : 'mu', 'Tavan', p.pot - p.ovr >= 2 ? tl('Potansiyeline {n} puan var.', '{n} points below his potential.', { n: p.pot - p.ovr }) : 'Potansiyelinin sınırında.']);
  return panel('Form ve gelişim', { sub: p.own ? 'Antrenörün gözünden' : 'Bildiklerimize göre' }, h('ul', { class: 'pp-cv' }, lines.map(([t, l, x]) => h('li', { class: `is-${t}` }, h('b', null, l), h('span', null, x)))));
}

/** Scout report with live fog (other clubs' players). */
function scoutPanel(p) {
  const r = sel.scoutReport ? sel.scoutReport(p.id) : null;
  const kn = Math.round(r?.kn != null ? r.kn * 100 : p.kn ?? 0);
  const from = r?.knFrom != null ? Math.round(r.knFrom * 100) : null;
  const fog = r?.fog; const tot = fog ? (fog.exact + fog.ranged + fog.hidden) || 1 : 1;
  const stored = !!(r && (r.date || r.by || r.grade || r.knFrom != null));
  const again = !sel.me()?.club ? null : btn(stored ? 'Yeniden gözlemle' : 'Gözlemci gönder', { kind: 'sec', size: 's', icon: 'scout', onClick: () => scoutPlayer(p.id) });
  if (!r) return panel('Bilgi düzeyi', { sub: 'Henüz rapor yok' }, h('p', { class: 't-prose pl-sc__p' }, kn < 25 ? 'Bu oyuncuyu tanımıyoruz. Özellikleri gizli; bir gözlemci gönderirsen her gün biraz daha netleşir.' : `Bilgimiz %${kn}. Özellikler tahmini aralık olarak görünüyor; bir gözlemci aralıkları daraltır.`), again);
  return panel('Bilgi düzeyi', { sub: r.stale ? null : (r.date ? fmt.dm(r.date) : 'Rapor yok, mevcut bilgiyle tahmin'), action: r.stale ? tag('Rapor eski', 'warn') : null },
    h('div', { class: 'pl-sc' },
      h('div', { class: 'pl-sc__kn' }, h('span', null, 'Yıldız'), starsEl(p)),
      h('div', { class: 'pl-sc__kn' }, h('span', null, 'Bilgi'), h('b', { class: 'num' }, from != null && from < kn ? `%${from} → %${kn}` : `%${kn}`)),
      fog ? h('div', { class: 'pl-sc__bar', role: 'img', 'aria-label': `${fog.exact} kesin, ${fog.ranged} aralık, ${fog.hidden} gizli özellik` },
        h('i', { class: 'is-ex', style: { width: `${fog.exact / tot * 100}%` } }), h('i', { class: 'is-rg', style: { width: `${fog.ranged / tot * 100}%` } }), h('i', { class: 'is-hd', style: { width: `${fog.hidden / tot * 100}%` } })) : null,
      fog ? h('ul', { class: 'pl-sc__l t-s' }, h('li', null, h('i', { class: 'is-ex' }), tl('Kesin {n}', 'Exact {n}', { n: fog.exact })), h('li', null, h('i', { class: 'is-rg' }), `${tl('Aralık {n}', 'Range {n}', { n: fog.ranged })}${r.width ? ` (±${Math.ceil(r.width / 2)})` : ''}`), h('li', null, h('i', { class: 'is-hd' }), tl('Gizli {n}', 'Hidden {n}', { n: fog.hidden }))) : null,
      h('p', { class: 't-prose pl-sc__p' }, r.stale ? 'Bu rapor 90 günden eski; bilgi her ay biraz azalır. Yeniden gözlemlemek iyi olur.' : r.pa == null ? 'Potansiyeli henüz okunamadı. Gözlem sürdükçe netleşir.' : 'Aralıklar her gün daralıyor; gerçek değer her zaman aralığın içinde.'),
      again));
}
function persPanel(p, fog) {
  const pers = sel.personality(p.id);
  return panel('Kişilik', {}, fog && p.kn < 50 ? h('p', { class: 'mu t-s' }, 'Kişiliği öğrenmek için oyuncuyu bir süre izlemek gerekiyor.') : h('p', { class: 't-prose pl-pers' }, h('b', null, `${pers}. `), PERS_TXT[pers] || ''));
}
/** Own players: how well he knows his current IP/OOP roles and the roles he has learnt. */
function roleFamPanel(p) {
  if (!p.own || !sel.roleFamView) return null;
  const v = sel.roleFamView(p.id); if (!v || !v.roles?.length) return null;
  return panel('Rol alışkanlığı', { sub: v.slot ? 'Şu anki rolleri ve daha önce öğrendikleri' : 'Daha önce öğrendiği roller' },
    h('ul', { class: 'pl-rf' }, v.roles.slice(0, 6).map((r) => h('li', { class: r.current ? 'is-cur' : '' },
      h('span', { class: 'pl-rf__n' }, h('b', { class: 'ell' }, r.name), h('small', null, `${r.phase === 'oop' ? 'Top rakipte' : 'Top bizde'}${r.current ? ' · şu an' : ''} · ${roleFamWord(r.v)}`)),
      meter10(r.v, { tone: r.v >= 65 ? 'acc' : r.v >= 40 ? '' : 'warn', label: r.name }), h('b', { class: 'num' }, `%${r.v}`)))));
}

// ------------------------------------------------------------------ header
function vitals(p) {
  const med = D.medicalOf(p.id); const ss = p.own ? D.squadStatus(p.id) : null;
  const log = D.matchLog(p.id, 5); const avg = log.length ? log.reduce((s, x) => s + x.rating, 0) / log.length : null;
  const ring = (l, v, c, sub) => h('div', { class: 'pp-vt' }, h('div', { class: 'gx-ring pp-vt__r', style: `--v:${v};--c:${c}` }, h('b', null, v)), h('span', null, h('small', null, l), h('b', null, sub)));
  const tile = (l, main, sub, tone) => h('div', { class: ['pp-vt', tone && `is-${tone}`] }, h('span', null, h('small', null, l), h('b', null, main), sub ? h('em', null, sub) : null));
  const tiles = [];
  if (p.own) {
    tiles.push(ring('Kondisyon', p.cond, p.cond < 75 ? 'var(--neg)' : p.cond < 88 ? 'var(--warn)' : 'var(--good)', p.cond < 75 ? 'Yorgun' : p.cond < 88 ? 'Toparlanıyor' : 'Hazır'));
    tiles.push(ring('Maç formu', p.sharp, p.sharp < 50 ? 'var(--warn)' : p.sharp < 75 ? 'var(--gold)' : 'var(--good)', p.sharp < 50 ? 'Paslı' : p.sharp < 75 ? 'Açılıyor' : 'Keskin'));
    tiles.push(tile('Moral', moraleWord(p.morale), p.wantsAway ? 'Ayrılmak istiyor' : null, p.morale < 40 || p.wantsAway ? 'neg' : p.morale >= 70 ? 'ok' : ''));
  }
  tiles.push(tile('Sağlık', med?.cur ? med.cur.name : p.ban ? `${p.ban} maç ceza` : 'Sağlam', med?.cur ? tl('{n} gün sonra döner', 'Back in {n} days', { n: med.cur.left }) : med?.returned ? 'Yeni döndü: sakatlık riski yüksek' : null, med?.cur || p.ban ? 'neg' : med?.returned ? 'warn' : 'ok'));
  if (ss) tiles.push(tile('Statü', ss.l || '–', ss.share != null ? tl('İlk 11 payı %{s}', 'Starts {s}%', { s: Math.round(ss.share * 100) }) : null, ss.gap != null && ss.gap < -0.2 ? 'warn' : ''));
  else if (p.role) tiles.push(tile('Statü', D.STATUS_TR[p.role] || '–', p.club ? clubShort(p.club) : null));
  tiles.push(h('div', { class: 'pp-vt pp-vt--form' }, h('span', null, h('small', null, 'Form'), h('b', { class: `rt-${rTone(avg)}` }, avg != null ? fmt.dec(avg, 2) : '–'), h('em', null, avg != null ? tl('Son {n} maç', 'Last {n}', { n: log.length }) : 'Maç yok')),
    log.length ? ratingBars(log, { compact: true, n: 5 }) : null));
  return h('div', { class: 'pp-vitals' }, tiles);
}

function hero(p, actions, fog, jobless) {
  const ss = p.own ? D.squadStatus(p.id) : null; const sl = slotOf(p.id); const raw = p.p || {};
  const meta = [
    h('span', { class: 'pp-m' }, flag(p.nat, 20), natName(p.nat), raw.nat2 ? h('span', { class: 'mu' }, ` / ${natName(raw.nat2)}`) : null),
    p.club ? h('a', { class: 'pp-m', href: `#/kulupler/${p.club.id}` }, crest(p.club, 20), p.club.name) : h('span', { class: 'pp-m' }, 'Serbest oyuncu'),
    h('span', { class: 'pp-m' }, tl('{a} yaş', 'Age {a}', { a: p.age }), raw.born ? h('span', { class: 'mu' }, ` · ${fmt.long(raw.born)}`) : null),
    p.height ? h('span', { class: 'pp-m' }, `${fmt.dec(p.height / 100, 2)} m${raw.weight ? ` · ${raw.weight} kg` : ''}`) : null,
    h('span', { class: 'pp-m' }, FOOT[p.foot] || 'Sağ ayak', raw.feet ? h('span', { class: 'mu', 'data-tip': 'Sağ / sol ayak (1–20)' }, ` · ${raw.feet.r}/${raw.feet.l}`) : null),
    intlMeta(p),
  ];
  const kpi = (l, v, sub, cls) => h('div', { class: ['pp-k', cls] }, h('dt', null, l), h('dd', null, v), sub ? h('small', null, sub) : null);
  const left = p.until ? fmt.diff(sel.date(), p.until) : null;
  return h('section', { class: 'pl-hero pp-hero k-pn--stage', style: p.club ? clubVars(p.club) : null },
    h('div', { class: 'pp-hero__top' },
      h('div', { class: 'pl-hero__face' }, face(p, p.club, 140), p.squadNo ? h('b', { class: 'pl-no' }, p.squadNo) : null),
      h('div', { class: 'pp-hero__t' },
        h('div', { class: 'row pl-chips' }, p.pos.map((x) => posChip(x)), sl?.name ? tag('İlk 11', 'acc') : sl?.bench ? tag('Yedek', 'mu') : null, ss?.k === 'star' || ss?.k === 'prospect' ? tag(ss.l) : null, statusTags(p)),
        h('h1', { class: 'pl-name' }, p.name),
        h('div', { class: 'pp-meta' }, meta.filter(Boolean)),
        h('div', { class: 'pl-acts' }, actions)),
      h('dl', { class: 'pp-kpis' },
        kpi('Yetenek', h('span', { class: 'pp-k__st' }, starRow(p, 'ab', { size: 'l' }), h('b', { class: 'num' }, p.ovrR ? `${p.ovrR[0]}–${p.ovrR[1]}` : p.ovr)), fog ? tl('Bilgi %{k}', 'Knowledge {k}%', { k: p.kn }) : jobless ? 'Genel ölçeğe göre' : 'Kulübüne göre'),
        kpi('Potansiyel', h('span', { class: 'pp-k__st' }, starRow(p, 'pot', { size: 'l' }), h('b', { class: 'num' }, p.pot ?? (p.potR ? `${p.potR[0]}–${p.potR[1]}` : '?'))), p.pot != null ? (p.own ? 'Antrenör değerlendirmesi' : 'Gözlemci raporu') : starsOf(p).sure ? 'Ulaşabileceği seviye' : jobless ? 'Kulüpsüzken okunamaz' : 'Gözlemci gerekli'),
        kpi('Değer', h('b', { class: 'num' }, fmt.money(p.value)), p.listed ? 'Transfer listesinde' : null),
        kpi('Maaş', h('b', { class: 'num' }, fmt.wage(p.wage)), p.role ? (D.STATUS_TR[p.role] || null) : null),
        kpi('Sözleşme', h('b', { class: ['num', left != null && left < 200 ? 'neg' : left != null && left < 400 ? 'warn' : null] }, p.until ? fmt.until(p.until) : '–'), left != null ? tl('{m} ay kaldı', '{m} months left', { m: Math.max(0, Math.round(left / 30.4)) }) : null),
        kpi('Kişilik', h('b', null, fog && p.kn < 50 ? 'Bilinmiyor' : sel.personality(p.id)), null))),
    vitals(p));
}

// ------------------------------------------------------------------ tabs
function tabGen(p, fog, jobless) {
  return h('div', { class: 'pp-ov' },
    h('div', { class: 'pp-ov__main' }, attrPanel(p, fog, jobless), formPanel(p)),
    h('div', { class: 'pp-ov__side' },
      panel('Mevkiler', { sub: 'Her mevkideki yetkinliği' }, compMap(p)),
      reportSummary(p), rolesPanel(p), p.own ? null : scoutPanel(p)));
}
function tabRep(p, fog) {
  return h('div', { class: 'k-grid2 pp-grid' }, reportFull(p), coachView(p), p.own ? null : scoutPanel(p), persPanel(p, fog), rolesPanel(p), roleFamPanel(p), traitsPanel(p));
}
function traitsPanel(p) {
  const t = p.traits || []; if (!t.length || fogHidden(p)) return null;
  const TR = { roulette: 'Topla dönerek çıkar', nutmeg: 'Bacak arası dener', longshot: 'Uzaktan şut dener', dives: 'Kendini yere atar', flair: 'Gösterişli oynar', leader: 'Sahada yönlendirir', trivela: 'Dış ayakla vurur', chip: 'Aşırtma dener', powerShot: 'Sert vurur', cutInside: 'İçe kat eder', runs: 'Arkaya koşar', holdUp: 'Topu saklar', tackler: 'Sert müdahale eder' };
  return panel('Oyun alışkanlıkları', {}, h('ul', { class: 'pp-traits' }, t.map((k) => h('li', null, TR[k] || k))));
}
function tabForm(p) {
  const st = p.stats || {}; const log = D.matchLog(p.id, 10); const split = D.compSplit(p.id);
  const per90 = st.min >= 90 ? ((st.g + st.a) * 90) / st.min : null;
  const def = p.pos[0] === 'GK' || /^(DL|DC|DR|WBL|WBR)$/.test(p.pos[0]);
  const cell = (l, v, tone) => h('div', { class: ['pp-st', tone] }, h('b', { class: 'num' }, v), h('small', null, l));
  return h('div', { class: 'pp-form' },
    panel(`${sel.season()}/${String(sel.season() + 1).slice(2)} sezonu`, { cls: 'k-span2' }, h('div', { class: 'pp-sts' },
      cell('Maç', st.apps || 0), cell('İlk 11', Math.max(0, (st.apps || 0) - (p.p?.stats?.[sel.season()]?.subs || 0))), cell('Gol', st.g || 0), cell('Asist', st.a || 0),
      cell('Ort. puan', st.apps ? fmt.dec(st.avgR, 2) : '–', st.apps ? `rt-${rTone(st.avgR)}` : null), cell('Dakika', fmt.int(st.min || 0)), cell('Maçın oyuncusu', st.pom || 0),
      cell('G+A / 90', per90 != null ? fmt.dec(per90, 2) : '–'), def ? cell('Gol yemeden', st.cs || 0) : null, cell('Sarı / kırmızı', `${st.yc || 0} / ${st.rc || 0}`))),
    panel('Son 10 maç puanı', { cls: 'k-span2' }, ratingBars(log, { n: 10 })),
    panel('Turnuvalara göre', { sub: 'Bu sezon' }, split.length ? h('table', { class: 'pp-tb' }, h('thead', null, h('tr', null, ['Turnuva', 'Maç', 'Gol', 'Asist', 'Dk', 'Ort.'].map((x, i) => h('th', { class: i ? 'r' : '' }, x)))),
      h('tbody', null, split.map((c) => h('tr', null, h('td', null, compN(c.compId)), h('td', { class: 'r' }, c.apps), h('td', { class: 'r' }, c.g), h('td', { class: 'r' }, c.a), h('td', { class: 'r' }, fmt.int(c.min)), h('td', { class: ['r', c.avgR != null && `rt-${rTone(c.avgR)}`] }, c.avgR != null ? fmt.dec(c.avgR, 2) : '–')))))
      : empty('chart', 'Bu sezon maç yok', 'Oynadıkça turnuva dağılımı burada görünür.')),
    panel('Maç kaydı', { sub: 'Son 10 maç' }, log.length ? h('table', { class: 'pp-tb' }, h('thead', null, h('tr', null, ['Tarih', 'Rakip', 'Skor', 'G/A', 'Puan'].map((x, i) => h('th', { class: i > 1 ? 'r' : '' }, x)))),
      h('tbody', null, log.slice().reverse().map((m) => h('tr', null, h('td', { class: 'mu' }, fmt.dm(m.date)), h('td', null, m.home ? '' : h('span', { class: 'mu' }, '@ '), clubN(m.opp), h('small', { class: 'mu' }, ` · ${compN(m.compId)}`)),
        h('td', { class: ['r', 'num', `pp-res is-${m.res}`] }, `${m.gf}-${m.ga}`), h('td', { class: 'r num' }, m.g || m.a ? `${m.g}/${m.a}` : '–'),
        h('td', { class: 'r' }, h('b', { class: `pp-rt is-${rTone(m.rating)}` }, fmt.dec(m.rating, 1)), m.motm ? h('span', { class: 'pp-motm', 'data-tip': 'Maçın oyuncusu' }, '★') : null))))) : empty('chart', 'Maç kaydı yok', 'Bu oyuncunun kayıtlı maçı yok.')));
}
function tabCar(p) {
  const c = D.careerOf(p.id); const hon = p.honours || [];
  const intl = sel.playerIntl ? sel.playerIntl(p.id) : null;
  return h('div', { class: 'k-grid2 pp-grid' },
    panel('Sezonlar', { cls: 'k-span2', sub: 'Lig ve kupalar toplamı' }, c.seasons.length ? h('table', { class: 'pp-tb' }, h('thead', null, h('tr', null, ['Sezon', 'Kulüp', 'Maç', 'Gol', 'Asist', 'MO', 'Ort.'].map((x, i) => h('th', { class: i > 1 ? 'r' : '' }, x)))),
      h('tbody', null, c.seasons.map((s) => h('tr', null, h('td', null, `${s.season}/${String(s.season + 1).slice(2)}`), h('td', null, s.clubId != null && sel.club(s.clubId) ? h('a', { href: `#/kulupler/${s.clubId}`, class: 'row' }, crest(sel.club(s.clubId), 18), clubShort(sel.club(s.clubId))) : '–'),
        h('td', { class: 'r' }, s.apps), h('td', { class: 'r' }, s.g), h('td', { class: 'r' }, s.a), h('td', { class: 'r' }, s.motm || '–'), h('td', { class: ['r', s.avgR != null && `rt-${rTone(s.avgR)}`] }, s.avgR != null ? fmt.dec(s.avgR, 2) : '–')))))
      : h('p', { class: 'mu t-s' }, 'Kayıtlı sezon yok. Maçlar bu sezondan itibaren kaydediliyor.')),
    panel('Transferler', {}, c.transfers.length ? h('ul', { class: 'pp-tr-l' }, c.transfers.map((t) => h('li', null, h('small', { class: 'mu' }, fmt.long(t.date)),
      h('span', null, clubN(t.from), ' → ', h('b', null, clubN(t.to))), h('b', { class: 'num' }, t.kind === 'free' || !t.fee ? (/loan/.test(t.kind) ? 'Kiralık' : 'Bedelsiz') : fmt.money(t.fee)))))
      : h('p', { class: 'mu t-s' }, p.club ? `${p.club.name} oyuncusu; oyun başladığından beri transfer olmadı.` : 'Transfer kaydı yok.')),
    panel('Başarılar ve milli takım', {}, h('ul', { class: 'pp-hon' },
      intl && (intl.caps || intl.inSquad) ? h('li', null, h('b', null, 'Milli takım'), h('a', { href: `#/maclar/milli/${intl.code}` }, `${intl.caps} maç, ${intl.goals} gol${intl.inSquad ? ' · kadroda' : ''}`)) : null,
      hon.length ? hon.map((x) => h('li', null, h('b', null, typeof x === 'string' ? x : x.name || x.n || x.title || ''), h('span', { class: 'mu' }, typeof x === 'string' ? '' : String(x.season ?? x.year ?? '')))) : h('li', { class: 'mu' }, 'Henüz kupa yok.'))));
}
function tabCon(p) {
  const raw = p.p?.con || {}; const b = raw.bonuses || {}; const loan = raw.loan;
  const BON = { apps: 'Maç başına prim', goals: 'Gol primi', signing: 'İmza parası', loyalty: 'Sadakat primi', title: 'Şampiyonluk primi' };
  const bon = Object.entries(BON).filter(([k]) => b[k]).map(([k, l]) => [l, fmt.money(b[k])]);
  const left = p.until ? fmt.diff(sel.date(), p.until) : null;
  const hap = p.own ? D.happinessOf(p.id) : null;
  const exp = p.own && sel.wageExpectation ? (() => { try { return sel.wageExpectation(p.id); } catch { return null; } })() : null;
  return h('div', { class: 'k-grid2 pp-grid' },
    panel('Sözleşme', {}, facts([['Kulüp', p.club?.name || 'Serbest'], ['Statü', D.STATUS_TR[p.role] || '–'], ['Haftalık maaş', fmt.wage(p.wage)],
      raw.since ? ['İmza tarihi', fmt.long(raw.since)] : null, ['Bitiş', p.until ? `${fmt.long(p.until)}${left != null ? tl(' ({m} ay)', ' ({m} months)', { m: Math.max(0, Math.round(left / 30.4)) }) : ''}` : '–'],
      ['Piyasa değeri', fmt.money(p.value)]])),
    panel('Maddeler ve primler', {}, facts([['Serbest kalma bedeli', p.release ? fmt.money(p.release) : 'Yok'], raw.relRelease ? ['Küme düşerse serbest kalma', fmt.money(raw.relRelease)] : null, ...bon,
      loan ? ['Kiralık', `${clubN(loan.fromClubId)} oyuncusu, ${fmt.long(loan.until)} tarihine kadar${loan.option ? `; satın alma ${fmt.money(loan.option)}` : ''}`] : null]),
      bon.length ? null : h('p', { class: 'mu t-s' }, 'Sözleşmesinde prim yok.')),
    hap ? panel('Mutluluk', { sub: hap.wantAway ? `Ayrılmak istiyor${hap.why ? `: ${hap.why.toLocaleLowerCase('tr')}` : ''}` : tl('Moral hedefi {t}', 'Morale target {t}', { t: Math.round(hap.target ?? p.morale) }) },
      h('ul', { class: 'pp-hap' }, hap.factors.map((f) => h('li', { class: f.v > 0.4 ? 'is-pos' : f.v < -0.4 ? 'is-neg' : '' }, h('span', null, f.l), h('i', { 'aria-hidden': 'true' }, h('u', { style: { [f.v >= 0 ? 'left' : 'right']: '50%', width: `${Math.min(50, Math.abs(f.v) / 12 * 50)}%` } })), h('b', { class: 'num' }, f.v > 0 ? `+${fmt.dec(f.v, 1)}` : f.v < 0 ? fmt.dec(f.v, 1) : '0'))))) : null,
    p.own ? panel('Sözleşmeyi yenile', {}, h('p', { class: 't-s mu' }, left != null && left < 400 ? 'Sözleşmesinin bitmesine bir yıldan az kaldı. Bitmeden altı ay önce başka kulüplerle konuşabilir.' : 'Sözleşmesi uzun süre devam ediyor. Erken yenileme maaş beklentisini artırabilir.'),
      exp ? h('p', { class: 'pp-exp' }, h('small', null, 'Maaş beklentisi'), h('b', { class: 'num' }, fmt.wage(exp)), h('span', { class: exp > p.wage ? 'warn' : 'mu' }, exp > p.wage ? tl('+%{n} artış ister', 'wants +{n}%', { n: Math.round((exp / Math.max(1, p.wage) - 1) * 100) }) : 'Mevcut maaşla uyumlu')) : null,
      btn('Görüşmeye başla', { kind: 'pri', icon: 'doc', onClick: () => openBid(p.id, { renew: true }) }))
      : panel('Transfer durumu', {}, h('p', { class: 't-s' }, p.listed ? 'Kulübü bu oyuncuyu satışa çıkardı; istenen bedel daha düşük.' : `Kulübü satmaya istekli değil. İstenen bedel yaklaşık ${fmt.money(act.askingPrice(p.id))}.`), ilgiRow(p), !sel.me()?.club ? h('p', { class: 'mu t-s' }, 'Bir kulübe imza attığında teklif yapabilir, gözlemci gönderebilirsin.') : btn('Teklif yap', { kind: 'pri', icon: 'euro', onClick: () => openBid(p.id) })));
}
/** "İlgi %" on the profile: how likely he is to sign for us, with the top reasons (career/outlook.js). */
function ilgiRow(p) {
  const o = sel.me()?.club && typeof sel.signOutlook === 'function' ? sel.signOutlook(p.id) : null; if (!o) return null;
  return h('div', { class: 'pp-ilgi' }, h('small', null, 'Kulübüne gelme ihtimali'), ilgiBadge(o, p.name),
    o.reasons.length ? h('span', { class: 'mu t-s' }, o.reasons.map((r) => tx(r.t)).join(', ')) : null);
}
/** Header next to "Teklif yap": the İlgi % badge (tap: reasons) so a hopeless bid is visible before it is made. */
function ilgiHead(p) {
  const o = typeof sel.signOutlook === 'function' ? sel.signOutlook(p.id) : null;
  return o ? h('span', { class: 'pp-ilgi is-head' }, h('small', null, 'İlgi'), ilgiBadge(o, p.name)) : null;
}
function tabDev(p) {
  const ser = p.own ? D.abilitySeries(p.id) : null;
  const chart = ser && ser.weeks.length >= 2 ? lineChart({ series: [{ name: 'Güç', color: 'var(--gold)', values: ser.ovr }, { name: 'Potansiyel', color: 'var(--good)', values: ser.weeks.map(() => ser.pot) }], labels: ser.weeks.map((w) => fmt.dm(w)), height: 200, zero: false, label: 'Güç gelişimi', htmlAxis: true })
    : empty('chart', 'Henüz geçmiş yok', p.own ? 'Gelişim her pazartesi kaydedilir; birkaç hafta sonra eğri burada oluşur.' : 'Gelişim geçmişi yalnız kendi oyuncularımız için tutulur.');
  const m = ser?.months?.[ser.months.length - 1];
  const F = [['ptF', 'Forma süresi'], ['coachF', 'Antrenörler'], ['facF', 'Tesisler'], ['persF', 'Kişilik'], ['leagueF', 'Lig seviyesi'], ['intF', 'Antrenman yoğunluğu']];
  return h('div', { class: 'k-grid2 pp-grid' },
    panel('Güç gelişimi', { cls: 'k-span2', sub: ser && ser.weeks.length >= 2 ? `${fmt.dm(ser.weeks[0])} → ${fmt.dm(ser.weeks[ser.weeks.length - 1])}` : null }, chart),
    trainPanel(p),
    m ? panel('Gelişimi etkileyenler', { sub: tl('{m} ayı', 'Month {m}', { m: m.m }) }, h('ul', { class: 'pp-dvf' }, F.filter(([k]) => m[k] != null).map(([k, l]) => h('li', { class: m[k] > 1.02 ? 'is-pos' : m[k] < 0.98 ? 'is-neg' : '' }, h('span', null, l), h('b', { class: 'num' }, `×${fmt.dec(m[k], 2)}`)))),
      h('p', { class: 'mu t-s' }, '1 üstü gelişimi hızlandırır, altı yavaşlatır.')) : null,
    playerProgressPanel(p),
    ser && ser.changes.length ? panel('Son değişiklikler', {}, h('ul', { class: 'pp-chg' }, ser.changes.map((c) => h('li', null, h('small', { class: 'mu' }, fmt.dm(c.date)), h('span', null, c.name), h('b', { class: c.to > c.from ? 'pp-tr is-up' : 'pp-tr is-dn' }, `${c.from ?? '–'} → ${c.to}`))))) : null);
}
function trainPanel(p) {
  if (!p.own || !act.setIndividual) return null;
  let t = null; try { t = sel.training(); } catch { return null; }
  const ind = t?.individual?.[p.id] || {};
  const opts = [{ v: '', l: 'Takımla aynı' }, ...Object.entries(AREAS_TR).filter(([k]) => (k === 'gk') === (p.pos[0] === 'GK') || k !== 'gk').map(([v, l]) => ({ v, l }))];
  return panel('Bireysel antrenman', { sub: 'Odak alanı o alanın özelliklerine daha çok antrenman puanı ayırır', action: h('a', { href: '#/antrenman/bireysel', class: 'k-lnk' }, 'Tüm kadro') },
    h('div', { class: 'pp-trn' }, h('label', null, h('small', null, 'Odak alanı'), select(opts, ind.focus || '', (v) => guard('individual', () => { act.setIndividual(p.id, { focus: v || null }); refresh(); }), { label: 'Odak alanı' })),
      h('div', null, h('small', null, 'Yoğunluk'), seg(['low', 'normal', 'high'].map((v) => ({ v, l: INTENSITY[v].n })), ind.intensity || 'normal', (v) => guard('individual', () => { act.setIndividual(p.id, { intensity: v }); refresh(); }), { label: 'Yoğunluk', size: 's' })),
      h('p', { class: 'mu t-s' }, INTENSITY[ind.intensity || 'normal'].fx)));
}
function tabMed(p) {
  const m = D.medicalOf(p.id);
  if (!m) return empty('heart', 'Sağlık kaydı yok', 'Bu oyuncunun sağlık bilgisi tutulmuyor.');
  return h('div', { class: 'k-grid2 pp-grid' },
    panel('Şu anki durum', {}, m.cur ? h('div', { class: 'pp-inj' }, h('b', { class: 'neg' }, m.cur.name), h('span', null, tl('Dönüş {d} ({n} gün)', 'Back {d} ({n} days)', { d: fmt.long(m.cur.until), n: m.cur.left })),
      m.cur.days ? h('div', { class: 'pp-inj__bar' }, h('i', { style: { width: `${Math.max(4, Math.min(100, (1 - m.cur.left / m.cur.days) * 100))}%` } })) : null)
      : h('div', { class: 'pp-inj' }, h('b', { class: 'ok' }, p.ban ? `${p.ban} maç cezalı` : 'Sağlam'), m.returned ? h('span', { class: 'warn' }, tl('{d} tarihinde sakatlıktan döndü; ilk haftalarda tekrar sakatlanma riski yüksek.', 'Returned from injury on {d}; re-injury risk is high in the first weeks.', { d: fmt.dm(m.returned) })) : null),
      p.own ? h('div', { class: 'pl-cond' }, h('span', null, 'Kondisyon'), meter10(p.cond, { tone: p.cond < 75 ? 'warn' : '' }), h('b', { class: 'num' }, `%${p.cond}`), h('span', null, 'Maç formu'), meter10(p.sharp), h('b', { class: 'num' }, `%${p.sharp}`)) : null),
    panel('Son iki yıl', {}, h('div', { class: 'pp-sts' }, h('div', { class: 'pp-st' }, h('b', { class: 'num' }, m.n2y), h('small', null, 'Sakatlık')), h('div', { class: 'pp-st' }, h('b', { class: 'num' }, m.days2y), h('small', null, 'Kayıp gün')))),
    panel('Sakatlık geçmişi', { cls: 'k-span2' }, m.list.length ? h('table', { class: 'pp-tb' }, h('thead', null, h('tr', null, ['Tarih', 'Sakatlık', 'Süre'].map((x, i) => h('th', { class: i === 2 ? 'r' : '' }, x)))),
      h('tbody', null, m.list.map((x) => h('tr', null, h('td', { class: 'mu' }, fmt.long(x.date)), h('td', null, x.name), h('td', { class: 'r num' }, tl('{n} gün', '{n} days', { n: x.days }))))))
      : empty('heart', 'Kayıtlı sakatlık yok', 'Oyun başladığından beri sakatlanmadı.')));
}

function profile(params, ctx) {
  const p = sel.player(+params.id);
  if (!p) return empty('user', 'Oyuncu bulunamadı', 'Bu oyuncu emekli olmuş ya da veritabanından çıkarılmış olabilir.', btn('Kadroya dön', { kind: 'sec', href: '#/kadro' }));
  // ?t=talk (the squad's player menu "Konuş"): open the one-to-one talk over the general tab, once
  if (ctx.query?.t === 'talk' && p.own) { history.replaceState(null, '', `#/oyuncu/${p.id}`); setTimeout(() => openTalk(p)); }
  const qt = TAB_ALIAS[ctx.query?.t] || ctx.query?.t;
  const tab = TABS.some(([k]) => k === qt) ? qt : ui.tab;
  const jobless = !sel.me()?.club; // no club: nothing to bid with, no scouts to send, no shortlist to keep
  const actions = jobless ? [btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) })]
    : p.own
      ? [btn('Konuş', { kind: 'sec', icon: 'mic', onClick: () => openTalk(p) }), btn(p.listed ? 'Listeden çıkar' : 'Transfer listesine koy', { kind: 'ghost', icon: 'swap', onClick: () => { act.setListed?.(p.id, !p.listed); toast(p.listed ? 'Transfer listesinden çıkarıldı' : 'Transfer listesine konuldu'); refresh(); } }), btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) }),
        ctxBtn(() => playerMenu(p).filter((x) => x === '-' || !/^(Profili aç|Konuş|Karşılaştır)$/.test(x.l)), { title: p.name, label: 'Diğer işlemler' })]
      : [ilgiHead(p), btn('Teklif yap', { kind: 'pri', icon: 'euro', onClick: () => openBid(p.id), attrs: { 'data-test': 'bid' } }), btn(p.shortlisted ? 'Takipten çıkar' : 'Takibe al', { kind: 'sec', icon: p.shortlisted ? 'check' : 'eye', onClick: () => { const on = act.toggleShortlist(p.id); toast(on ? 'Takip listesine eklendi' : 'Takip listesinden çıkarıldı'); refresh(); } }),
        btn('Gözlemci gönder', { kind: 'ghost', icon: 'scout', onClick: () => scoutPlayer(p.id) }), btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) })];
  const fog = !p.own && p.kn < 100;
  const setTab = (k) => { ui.tab = k; if (ctx.query?.t) history.replaceState(null, '', `#/oyuncu/${p.id}`); refresh(); };
  const body = tab === 'rep' ? tabRep(p, fog) : tab === 'form' ? tabForm(p) : tab === 'car' ? tabCar(p) : tab === 'con' ? tabCon(p) : tab === 'dev' ? tabDev(p) : tab === 'med' ? tabMed(p) : tabGen(p, fog, jobless);
  return h('div', { class: 'pl pp' },
    hero(p, actions, fog, jobless),
    h('nav', { class: 'pl-tabs pp-tabs', 'aria-label': 'Profil bölümleri', 'data-hscroll': '' }, TABS.map(([k, l]) => h('button', { type: 'button', class: tab === k ? 'is-on' : '', 'aria-pressed': String(tab === k), 'data-tab': k, onclick: () => setTab(k) }, l))),
    body);
}

/**
 * One-to-one talk: pick a topic (the nine of the career script, with hints where they fit the player's situation),
 * then one of the manager's lines for it; the player's reply depends on his personality, the result moves morale.
 */
export function openTalk(p) {
  const st = { topic: null };
  const body = h('div', { class: 'pt' });
  const head = () => h('div', { class: 'pt-who' }, face(p, p.club, 48), h('div', null, h('b', null, p.name), h('small', { class: 'mu' }, `${moraleWord(p.morale)}${p.wantsAway ? ' · ayrılmak istiyor' : ''}`)),
    meter10(p.morale, { tone: p.morale < 40 ? 'neg' : 'acc', label: 'Moral' }));
  const topics = () => {
    const list = sel.talkTopics ? sel.talkTopics(p.id) : [];
    const blocked = list.find((t) => !t.ok && /görüştünüz/.test(t.why || ''));
    body.replaceChildren(head(), h('p', { class: 'k-sh__p' }, blocked ? blocked.why : 'Ne hakkında konuşmak istersin?'),
      h('div', { class: 'tt-opts pt-topics' }, list.map((t) => h('button', { type: 'button', class: ['tt-opt', t.hint && 'is-hint'], disabled: !t.ok, 'data-topic': t.k, title: t.ok ? null : t.why, onclick: () => { st.topic = t; options(); } },
        h('span', { class: 'tt-opt__n' }, t.n), h('span', { class: 'tt-opt__t' }, t.ok ? t.d : t.why), t.hint && t.ok ? tag(t.hint, 'warn') : null))));
  };
  const options = () => {
    const opts = sel.talkOptions ? sel.talkOptions(p.id, st.topic.k) : [];
    body.replaceChildren(head(),
      h('div', { class: 'pt-bar' }, btn('Konular', { kind: 'ghost', size: 's', icon: 'left', onClick: topics }), h('b', null, st.topic.n)),
      opts.length ? h('div', { class: 'pt-opts' }, opts.map((o) => h('button', { type: 'button', class: 'pt-opt', 'data-opt': o.k, onclick: () => say(o) },
        h('span', { class: 'pt-opt__h' }, h('b', null, o.n), o.tone ? tag(o.tone, 'mu') : null, o.promise ? tag('Söz verirsin', 'warn') : null),
        h('q', { class: 'pt-opt__q' }, o.t))))
        : h('p', { class: 'mu' }, 'Bu konuda söyleyebileceğin bir şey kalmadı. Açık bir sözün varsa önce onu tutman gerekiyor.'));
  };
  const say = (o) => {
    const r = act.talkPlayer(p.id, st.topic.k, o.k) || { ok: false, msg: 'Görüşme yapılamadı.' };
    if (!r.ok) { toast(r.msg || 'Görüşme yapılamadı', { tone: 'neg' }); topics(); return; }
    const tone = r.v > 2 ? 'pos' : r.v < -2 ? 'neg' : 'neu';
    const d = r.morale ? r.morale.d : 0;
    body.replaceChildren(...[head(),
      h('div', { class: 'pt-chat', 'aria-live': 'polite' },
        h('div', { class: 'pt-msg pt-msg--me' }, h('small', null, 'Sen'), h('p', null, r.said || o.t)),
        h('div', { class: `pt-msg pt-msg--pl is-${tone}` }, h('small', null, p.name), h('p', null, r.reply || '…'))),
      h('div', { class: `pt-res is-${tone}` }, h('b', null, r.label || (tone === 'pos' ? 'Olumlu karşıladı' : tone === 'neg' ? 'Hoşuna gitmedi' : 'Tepkisiz kaldı')),
        h('span', { class: 'num' }, `Moral ${d > 0 ? '+' : ''}${d}`), r.morale ? h('small', { class: 'mu' }, `${moraleWord(r.morale.before)} → ${moraleWord(r.morale.after)}`) : null),
      r.promise ? h('p', { class: 'pt-note' }, icon('alertTri', { size: 16 }), `Söz verdin: ${r.promise.n || 'söz'}${r.promise.until ? `, son tarih ${fmt.dm(r.promise.until)}` : ''}. Tutmazsan güveni sarsılır.`) : null,
      r.roleName ? h('p', { class: 'pt-note' }, icon('check', { size: 16 }), `Takımdaki rolü artık: ${r.roleName}.`) : null,
      h('div', { class: 'k-sh__f' }, r.next === 'renew' && p.own ? btn('Sözleşme görüşmesini aç', { kind: 'sec', icon: 'doc', onClick: () => { sh.close(); openBid(p.id, { renew: true }); } }) : null,
        btn('Tamam', { kind: 'pri', onClick: () => { sh.close(); refresh(); } }))].filter(Boolean));
  };
  topics();
  const sh = sheet({ title: `${p.name} ile birebir`, size: 'm' }, body);
  return sh;
}

/** National team line in the profile header: caps and goals, "in the squad" when called up; links to the nation. */
function intlMeta(p) {
  const x = sel.playerIntl ? sel.playerIntl(p.id) : null;
  if (!x || (!x.caps && !x.inSquad)) return null;
  return h('a', { href: `#/maclar/milli/${x.code}`, class: 'pp-m pl-intl' }, tl('{c} milli maç, {g} gol', '{c} caps, {g} goals', { c: x.caps, g: x.goals }), x.inSquad ? h('span', { class: 'pl-intl__in' }, ' · kadroda') : null);
}

/** Kept for older callers: opens the comparison screen with these players. */
export function openCompare(aId, bId = null) { if (bId != null) cmpAdd(bId); cmpAdd(aId, { open: true }); }

register({ id: 'player', path: 'oyuncu/:id', section: 'squad', title: (p) => sel.player(+p.id)?.name || 'Oyuncu', render: profile });

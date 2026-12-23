// Oyuncu karşılaştırma: two or three players side by side (attributes with fog, role fit, season stats, contract).
// Reachable from the player screen, search and shortlist; the picked players live in a small tray (max 3).
import { h, icon, btn, panel, pageHead, face, ovr, pot, posChip, attr, crest, empty, select } from '../ds/ui.js';
import { fmt, GROUPS, ATTR, POS, clubShort } from '../ds/football.js';
import { toast } from '../ds/overlay.js';
import { starsEl, starsOf, starsKey } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { POS_G } from './player.js';
import { openBid } from './transfer.js';

const KEY = 'menajer2_cmp';
const MAX = 3;
/** @returns {number[]} */
export const cmpList = () => { try { return (JSON.parse(localStorage.getItem(KEY) || '[]') || []).filter((x) => Number.isFinite(x)).slice(0, MAX); } catch { return []; } };
const save = (ids) => localStorage.setItem(KEY, JSON.stringify(ids.slice(0, MAX)));
const href = (ids) => `#/karsilastir?p=${ids.join(',')}`;

/** Add a player to the tray; opens the screen once there are two. */
export function cmpAdd(id, o = {}) {
  let ids = cmpList().filter((x) => x !== id);
  if (ids.length >= MAX) ids = ids.slice(1);
  ids.push(id); save(ids);
  if (o.open || ids.length >= 2) go(href(ids)); else { toast(`${sel.player(id)?.name || 'Oyuncu'} karşılaştırmaya eklendi. Bir oyuncu daha seç.`); refresh(); }
}
/** Row button for tables (search, shortlist). */
export function cmpBtn(p) {
  const on = cmpList().includes(p.id);
  return h('button', { type: 'button', class: ['k-ibtn', on && 'is-on'], 'aria-pressed': String(on), 'aria-label': `${p.name}: karşılaştır`, 'data-tip': on ? 'Karşılaştırmada' : 'Karşılaştır',
    onclick: (e) => { e.stopPropagation(); cmpAdd(p.id); } }, icon('columns', { size: 16 }));
}
/** Small tray shown above lists while players are picked. */
export function cmpTray() {
  const ids = cmpList(); if (!ids.length) return null;
  return h('div', { class: 'cmp-tray', role: 'status' }, icon('columns', { size: 16 }),
    h('span', { class: 'grow' }, ids.map((id) => sel.player(id)?.name).filter(Boolean).join(', ')),
    ids.length >= 2 ? btn('Karşılaştır', { kind: 'pri', size: 's', href: href(ids) }) : h('small', { class: 'mu' }, 'Bir oyuncu daha seç'),
    h('button', { type: 'button', class: 'k-ibtn', 'aria-label': 'Karşılaştırmayı temizle', 'data-tip': 'Temizle', onclick: () => { save([]); refresh(); } }, icon('x', { size: 14 })));
}

const mid = (v) => (v == null ? null : Array.isArray(v) ? (v[0] + v[1]) / 2 : v);
const roleList = () => Object.values(sel.roles());

function head(p, ids, i, wins) {
  const rest = ids.filter((x) => x !== p.id);
  const own = !!p.own;
  return h('div', { class: 'cmp2-card cmpx-card', style: { '--c': `var(--cp${i})` } },
    h('button', { type: 'button', class: 'k-ibtn cmp2-x', 'aria-label': `${p.name}: karşılaştırmadan çıkar`, 'data-tip': 'Çıkar', onclick: () => { save(rest); go(href(rest)); } }, icon('x', { size: 14 })),
    face(p, p.club, 64), h('a', { href: `#/oyuncu/${p.id}`, class: 'cmp2-n' }, p.name),
    h('span', { class: 'cmp2-c' }, p.club ? [crest(p.club, 16), h('span', null, clubShort(p.club))] : 'Serbest'),
    h('span', { class: 'cmp2-p' }, p.pos.slice(0, 3).map((x) => posChip(x)), h('small', { class: 'mu' }, `${p.age} yaş`)),
    wins != null ? h('span', { class: 'cmpx-wins', 'data-tip': 'Özellik satırlarında tek başına en iyi olduğu sayı' }, h('b', { class: 'num' }, String(wins)), 'özellikte önde') : null,
    own ? null : h('span', { class: 'cmpx-acts' },
      btn('Teklif yap', { kind: 'sec', size: 's', icon: 'euro', onClick: () => openBid(p.id) }),
      h('button', { type: 'button', class: ['k-ibtn', p.shortlisted && 'is-on'], 'aria-pressed': String(!!p.shortlisted), 'aria-label': p.shortlisted ? `${p.name}: takipten çıkar` : `${p.name}: takibe al`, 'data-tip': p.shortlisted ? 'Takipten çıkar' : 'Takibe al',
        onclick: () => { const on = act.toggleShortlist(p.id); toast(on ? `${p.name} takip listesine eklendi` : `${p.name} takipten çıkarıldı`); refresh(); } }, icon(p.shortlisted ? 'eyeOn' : 'eye', { size: 16 }))));
}

/** Quick picks: the shortlist and own players in the same position group as the first pick. */
function quickPicks(ids, first) {
  const g = first ? POS_G[first.pos[0]] : null;
  const mine = sel.squad().filter((x) => !ids.includes(x.id) && (!g || x.pos.some((q) => POS_G[q] === g))).sort((a, b) => (mid(b.ovrR || b.ovr) || 0) - (mid(a.ovrR || a.ovr) || 0)).slice(0, 4);
  const sl = sel.shortlist().filter((x) => !ids.includes(x.id) && (!g || x.pos.some((q) => POS_G[q] === g))).slice(0, 4);
  const chip = (x) => h('button', { type: 'button', class: 'gx-chip cmpx-q', onclick: () => { const n = [...ids, x.id]; save(n); go(href(n)); } }, posChip(x.pos[0]), h('span', null, x.name));
  const out = [];
  if (mine.length) out.push(h('div', { class: 'cmpx-qg' }, h('small', { class: 'mu' }, first ? 'Kadrodan, aynı mevki' : 'Kadrodan'), h('div', { class: 'cmpx-qs' }, mine.map(chip))));
  if (sl.length) out.push(h('div', { class: 'cmpx-qg' }, h('small', { class: 'mu' }, 'Takip listesinden'), h('div', { class: 'cmpx-qs' }, sl.map(chip))));
  return out;
}

function picker(ids, first) {
  const list = h('ul', { class: 'cmp-res' });
  const inp = h('input', { class: 'k-in', placeholder: 'Oyuncu adı yaz', 'aria-label': 'Karşılaştırmaya oyuncu ekle', oninput: (e) => {
    const q = e.target.value.trim().toLocaleLowerCase('tr'); if (q.length < 2) { list.replaceChildren(); return; }
    // search() leaves out our own players, so the squad is matched here too
    const own = sel.squad().filter((x) => x.name.toLocaleLowerCase('tr').includes(q));
    const res = [...own, ...sel.search({ q })].filter((x) => !ids.includes(x.id)).slice(0, 8);
    list.replaceChildren(...(res.length ? res.map((x) => h('li', null, h('button', { type: 'button', onclick: () => { const n = [...ids, x.id]; save(n); go(href(n)); } },
      posChip(x.pos[0]), h('span', { class: 'grow' }, x.name), h('small', { class: 'mu' }, x.club ? clubShort(x.club) : 'Serbest')))) : [h('li', { class: 'mu cmpx-none' }, 'Bu adla oyuncu bulunamadı')]));
  } });
  return h('div', { class: 'cmp2-card cmp2-add' }, h('b', null, 'Oyuncu ekle'), h('small', { class: 'mu' }, `En fazla ${MAX} oyuncu`), inp, list, quickPicks(ids, first));
}

/** Group averages as bars, one colour per player. */
function profile(ps, groups) {
  const avg = (p, g) => { const v = g.a.map((k) => mid(p.at[k])).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return h('div', { class: 'cmpx-prof' }, groups.map((g) => h('div', { class: 'cmpx-pg' }, h('b', null, g.n),
    h('div', { class: 'cmpx-bars' }, ps.map((p, i) => { const v = avg(p, g);
      return h('div', { class: 'cmpx-bar', style: { '--c': `var(--cp${i})` } }, h('span', { class: 'cmpx-bar__n' }, p.name.split(' ').slice(-1)[0]),
        h('span', { class: 'cmpx-bar__t' }, h('i', { style: { width: `${v == null ? 0 : Math.max(2, Math.min(100, v / 20 * 100))}%` } })),
        h('b', { class: 'num' }, v == null ? '–' : fmt.dec(v, 1))); })))));
}

/** One table row: label + a cell per player, the best value marked. */
function row(label, cells, vals, o = {}) {
  const known = vals.filter((v) => v != null);
  const best = known.length > 1 ? (o.low ? Math.min(...known) : Math.max(...known)) : null;
  return h('div', { class: ['cmp2-r', o.cls] }, h('span', { class: 'cmp2-l' }, label),
    cells.map((c, i) => h('span', { class: ['cmp2-v', best != null && vals[i] === best && known.filter((v) => v === best).length < known.length && 'is-best'] }, c)));
}

function compare(params, ctx) {
  const q = (ctx?.query?.p || '').split(',').map(Number).filter((x) => Number.isFinite(x) && x > 0);
  const ids = (q.length ? q : cmpList()).slice(0, MAX);
  if (q.length) save(ids);
  const ps = ids.map((id) => sel.player(id)).filter(Boolean);
  const cols = ps.length + (ps.length < MAX ? 1 : 0);
  const grid = { '--n': String(ps.length) };
  const gk = ps.length && ps.every((p) => p.pos[0] === 'GK');
  const groups = gk ? [GROUPS[3], GROUPS[1], GROUPS[2]] : GROUPS.filter((g) => g.k !== 'gk');
  // role fit: the first player's natural group, roles of that group; the user can switch
  const g0 = POS_G[ps[0]?.pos[0]] || 'CM';
  const groupNames = [...new Set(roleList().flatMap((r) => r.g))];
  const rg = compare.g && groupNames.includes(compare.g) ? compare.g : g0;
  const roles = roleList().filter((r) => r.g.includes(rg));
  const rating = (p, r) => { const v = sel.roleRating(p.id, rg, r.id); return v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10; };
  const fogged = (p) => !p.own && (p.kn ?? 100) < 25;
  const st = (p) => p.stats || {};
  const per90 = (p, k) => (st(p).min ? (st(p)[k] || 0) / st(p).min * 90 : null);
  // attribute rows each player wins outright (midpoints of fogged ranges)
  const wins = ps.map(() => 0);
  if (ps.length > 1) for (const g of groups) for (const k of g.a) { const v = ps.map((p) => mid(p.at[k])); const k2 = v.filter((x) => x != null); if (k2.length < 2) continue;
    const m = Math.max(...k2); const at = v.map((x, i) => (x === m ? i : -1)).filter((i) => i >= 0); if (at.length === 1) wins[at[0]]++; }

  return h('div', { class: 'cmp2' },
    pageHead({ title: 'Oyuncu karşılaştır', sub: ps.length < 2 ? 'İki ya da üç oyuncuyu yan yana koy: özellikler, rol uyumu ve bu sezon' : `${ps.map((p) => p.name).join(', ')}` }),
    h('div', { class: ['cmp2-heads', 'cmpx-heads', ps.length < 2 && 'is-empty'], style: { '--n': String(cols) } },
      h('div', { class: 'cmp2-l cmpx-key' }, ps.length > 1 ? [h('b', null, 'Nasıl okunur'), h('small', { class: 'mu' }, 'Altın zemin: o satırdaki en iyi değer. Aralıklar gözlem tahmini; orta noktası karşılaştırılır.')] : null),
      ps.map((p, i) => head(p, ids, i, ps.length > 1 ? wins[i] : null)), ps.length < MAX ? picker(ids, ps[0]) : null),
    ps.length < 2 ? panel(null, {}, empty('columns', ps.length ? 'Bir oyuncu daha seç' : 'Karşılaştırma boş', ps.length ? 'Sağdaki kutudan bir isim yaz, hızlı seçimlerden birine bas ya da arama ve takip listesinde karşılaştır simgesini kullan.' : 'Oyuncu ekle kutusuna bir isim yaz ya da arama ve takip listesinde karşılaştır simgesine bas. İki oyuncu seçince tablo açılır.', btn('Oyuncu ara', { kind: 'sec', href: '#/transfer/arama' }))) : [
      panel('Profil', { sub: 'Alan ortalamaları, 20 üzerinden' }, profile(ps, groups)),
      panel('Özet', { flush: true }, h('div', { class: 'cmp2-t', style: grid },
        row('Güç', ps.map((p) => ovr(p)), ps.map((p) => mid(p.ovrR || p.ovr))),
        row('Yıldız', ps.map((p) => starsEl(p)), ps.map((p) => starsKey(p))),
        row('Potansiyel', ps.map((p) => pot(p)), ps.map((p) => mid(p.pot ?? p.potR))),
        row('Değer', ps.map((p) => h('span', { class: 'num' }, fmt.money(p.value))), ps.map(() => null)),
        row('Maaş', ps.map((p) => h('span', { class: 'num' }, fmt.wage(p.wage || 0))), ps.map(() => null)),
        row('Sözleşme', ps.map((p) => h('span', { class: 'num' }, fmt.until(p.until))), ps.map(() => null)),
        row('Bilgi', ps.map((p) => h('span', { class: 'num' }, p.own ? 'Kendi oyuncumuz' : `%${Math.round(p.kn ?? 0)}`)), ps.map(() => null)))),
      panel('Özellikler', { flush: true, sub: 'Altın zemin: o satırdaki en iyi değer' }, h('div', { class: 'cmp2-t', style: grid },
        groups.flatMap((g) => {
          const avg = (p) => { const v = g.a.map((k) => mid(p.at[k])).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
          return [row(h('b', null, g.n), ps.map((p) => { const v = avg(p); return h('span', { class: 'num cmp2-avg' }, v == null ? '–' : fmt.dec(v, 1)); }), ps.map(avg), { cls: 'is-group' }),
            ...g.a.map((k) => row(ATTR[k], ps.map((p) => attr(p.at[k])), ps.map((p) => mid(p.at[k]))))];
        }))),
      panel('Rol uyumu', { flush: true, sub: '20 üzerinden; ~ tahmini (gözlem bilgisine göre)', action: select(groupNames.map((x) => ({ v: x, l: GROUP_TR[x] || x })), rg, (v) => { compare.g = v; refresh(); }, { label: 'Mevki grubu' }) },
        h('div', { class: 'cmp2-t', style: grid }, roles.map((r) => { const vals = ps.map((p) => (fogged(p) ? null : rating(p, r)));
          return row(r.name, vals.map((v, i) => (v == null ? h('span', { class: 'mu', 'data-tip': 'Gözlemci raporu gerekli' }, '–') : h('span', { class: 'cmp2-fit' }, h('i', { style: { '--w': `${Math.max(0, Math.min(100, v / 20 * 100))}%` } }), h('b', { class: 'num' }, `${!ps[i].own && (ps[i].kn ?? 100) < 100 ? '~' : ''}${fmt.dec(v, 1)}`)))), vals); }))),
      panel(`${sel.season()}/${String(sel.season() + 1).slice(2)} sezonu`, { flush: true }, h('div', { class: 'cmp2-t', style: grid },
        [['Maç', (p) => st(p).apps || 0], ['Dakika', (p) => st(p).min || 0, fmt.int], ['Gol', (p) => st(p).g || 0], ['Asist', (p) => st(p).a || 0],
          ['Gol / 90', (p) => per90(p, 'g'), (v) => fmt.dec(v, 2)], ['Ortalama puan', (p) => (st(p).apps ? st(p).avgR : null), (v) => fmt.dec(v, 2)], ['Maçın oyuncusu', (p) => st(p).pom || 0],
          ['Sarı kart', (p) => st(p).yc || 0, null, true], ['Kırmızı kart', (p) => st(p).rc || 0, null, true]]
          .map(([l, f, fm, low]) => { const vals = ps.map(f); return row(l, vals.map((v) => h('span', { class: 'num' }, v == null ? '–' : fm ? fm(v) : v)), vals, { low }); })))]);
}
const GROUP_TR = { GK: 'Kaleci', CB: 'Stoper', FB: 'Bek', WB: 'Kanat bek', DM: 'Ön libero', CM: 'Merkez orta saha', WM: 'Kenar orta saha', AM: 'On numara', W: 'Kanat', ST: 'Forvet' };

register({ id: 'compare', path: 'karsilastir', section: 'transfer', title: 'Karşılaştır', render: compare });

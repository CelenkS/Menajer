// Milli takımlar: the international breaks of the season, which of our players are called up and when they play,
// one nation's squad, group, fixtures and results, the summer tournament and its past winners.
import { h, icon, btn, panel, pageHead, crest, tag, empty, select, flag, chip, ovr } from '../ds/ui.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';
import { table } from '../ds/table.js';
import { fmt, clubShort, LINE, LINE_NAME } from '../ds/football.js';
import { sel } from '../port.js';
import { register, go, refresh } from '../router.js';
import { tl } from '../../i18n/i18n.js';

const POS_TR = { GK: 'KL', DC: 'STP', DL: 'SLB', DR: 'SĞB', WBL: 'SLK', WBR: 'SĞK', DM: 'DOS', MC: 'OS', ML: 'SLO', MR: 'SĞO', AMC: 'OOS', AML: 'SLK', AMR: 'SĞK', ST: 'FV' };
const KIND_TR = { qual: 'Eleme', friendly: 'Hazırlık', tour: 'Turnuva' };
const ui = { code: null, unit: '', sq: 'all' };
const UNITS = ['gk', 'def', 'mid', 'att'];
const daysTo = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const ageOf = (born, d) => { const b = new Date(born + 'T00:00:00Z'), n = new Date(d + 'T00:00:00Z'); let a = n.getUTCFullYear() - b.getUTCFullYear(); if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) a--; return a; };
const range = (a, b) => `${fmt.dm(a)} – ${fmt.dm(b)}`;

/** One match line: date, home – score – away (flags), the kind. */
function matchLi(m, focus) {
  const r = m.result; const us = focus && (m.home === focus ? 'h' : m.away === focus ? 'a' : null);
  const res = r && us ? (r.hg === r.ag ? (r.pens ? ((us === 'h') === (r.pens[0] > r.pens[1]) ? 'G' : 'M') : 'B') : ((r.hg > r.ag) === (us === 'h') ? 'G' : 'M')) : null;
  return h('li', { class: ['nt-m', res && `is-${res}`] },
    h('small', { class: 'num mu nt-m__d' }, fmt.dm(m.date)),
    h('span', { class: 'nt-m__t ra' }, h('span', { class: 'ell' }, m.homeName), flag(m.home, 20)),
    h('b', { class: 'num nt-m__s' }, r ? `${r.hg}–${r.ag}${r.pens ? ` (${r.pens[0]}–${r.pens[1]} p)` : r.et ? ' uz.' : ''}` : '–'),
    h('span', { class: 'nt-m__t' }, flag(m.away, 20), h('span', { class: 'ell' }, m.awayName)),
    h('small', { class: 'mu nt-m__k k-nophone' }, KIND_TR[m.kind] || ''));
}

function groupTbl(g) {
  return h('table', { class: 'sz-t nt-g' }, h('thead', null, h('tr', null, h('th', { class: 'ra' }, '#'), h('th', null, 'Takım'), h('th', { class: 'ra' }, 'O'), h('th', { class: 'ra' }, 'G-B-M'), h('th', { class: 'ra' }, 'Av'), h('th', { class: 'ra' }, 'P'))),
    h('tbody', null, g.table.map((r, i) => h('tr', { class: r.mine ? 'is-me' : '' }, h('td', { class: 'num ra' }, i + 1),
      h('td', null, h('a', { href: `#/maclar/milli/${r.code}`, class: 'row' }, flag(r.code, 20), h('span', { class: 'ell' }, r.name))),
      h('td', { class: 'num ra' }, r.p), h('td', { class: 'num ra' }, `${r.w}-${r.d}-${r.l}`), h('td', { class: 'num ra' }, (r.gf - r.ga > 0 ? '+' : '') + (r.gf - r.ga)), h('td', { class: 'num ra sz-t__pts' }, r.pts)))));
}

/** Break calendar: past breaks dimmed, the current one lit, the next one marked. */
function breaksStrip(v) {
  const list = v.breaks.slice();
  return h('ol', { class: 'nt-br', 'aria-label': 'Milli ara takvimi' }, list.map((b) => h('li', { class: [b.past && 'is-past', b.now && 'is-now', v.nextBreak && b.start === v.nextBreak.start && 'is-next'] },
    h('b', null, b.name), h('small', { class: 'num' }, range(b.start, b.end)), b.now ? tag('Şu an', 'acc') : v.nextBreak && b.start === v.nextBreak.start ? tag('Sıradaki', 'mu') : null)));
}

/** Our called-up players enriched with what the club needs to know: ability, condition, unit. */
function ourCallups(v) {
  return v.callups.map((r) => { const p = sel.player(r.playerId); return { ...r, p, ln: LINE[r.pos] || 'mid', cond: p ? p.cond : null }; });
}
function callupMenu(r) {
  const opp = r.next ? (r.next.home === r.code ? r.next.away : r.next.home) : null;
  return [{ l: 'Profili aç', icon: 'user', href: `#/oyuncu/${r.playerId}` },
    { l: `${r.nation} milli takımı`, icon: 'flag', run: () => go(`#/maclar/milli/${r.code}`) },
    opp ? { l: `Rakip: ${r.next.home === r.code ? r.next.awayName : r.next.homeName}`, icon: 'flag', hint: fmt.dm(r.next.date), run: () => go(`#/maclar/milli/${opp}`) } : null];
}
function callupsPanel(v, rows0) {
  const rows = rows0.filter((r) => !ui.unit || r.ln === ui.unit);
  const when = v.nowBreak ? `${v.nowBreak.name} sürüyor (${range(v.nowBreak.start, v.nowBreak.end)})` : v.nextBreak ? `Sıradaki ara: ${v.nextBreak.name}, ${range(v.nextBreak.start, v.nextBreak.end)}. Kadrolar arasının ilk günü açıklanır.` : 'Bu sezon başka milli ara yok.';
  const cnt = (u) => rows0.filter((r) => !u || r.ln === u).length;
  return panel('Milli takımdaki oyuncularımız', { sub: when, flush: true, cls: 'nt5-cu' },
    rows0.length ? h('div', { class: 'nt5-chips', role: 'group', 'aria-label': 'Bölge', 'data-hscroll': '' }, [['', 'Tümü'], ...UNITS.map((u) => [u, LINE_NAME[u]])].map(([u, l]) => chip(l, { on: ui.unit === u, count: cnt(u), onClick: () => { ui.unit = u; refresh(); } }))) : null,
    rows.length ? table({ id: 'nt-callups', rows, sort: { k: 'caps', dir: -1 }, onRow: (r) => go(`#/oyuncu/${r.playerId}`), cols: [
      { k: 'pos', l: 'Mvk', w: '58px', sort: (r) => UNITS.indexOf(r.ln), cell: (r) => h('span', { class: 'k-pos' }, POS_TR[r.pos] || r.pos) },
      { k: 'name', l: 'Oyuncu', sticky: true, sort: (r) => r.name, cell: (r) => ctxOn(h('b', null, r.name), () => callupMenu(r), { title: r.name }) },
      { k: 'nat', l: 'Milli takım', sort: (r) => r.nation, cell: (r) => h('a', { href: `#/maclar/milli/${r.code}`, class: 'row' }, flag(r.code, 20), h('span', { class: 'ell' }, r.nation), r.inTour ? tag('Turnuvada', 'acc') : null) },
      { k: 'ovr', l: 'Güç', num: true, w: '60px', sort: (r) => r.p?.ovr ?? 0, cell: (r) => (r.p ? ovr(r.p) : '–') },
      { k: 'cond', l: 'Kond.', num: true, w: '64px', phone: false, sort: (r) => r.cond ?? 0, tip: 'Aradan kondisyon kaybederek döner', cell: (r) => (r.cond == null ? '–' : h('span', { class: ['num', r.cond < 80 && 'neg'] }, `%${r.cond}`)) },
      { k: 'next', l: 'Sıradaki maç', phone: false, sort: (r) => r.next?.date || '9', cell: (r) => (r.next ? h('span', { class: 'row nt-nx' }, h('small', { class: 'num mu' }, fmt.dm(r.next.date)), flag(r.next.home === r.code ? r.next.away : r.next.home, 18), h('span', { class: 'ell' }, r.next.home === r.code ? r.next.awayName : r.next.homeName)) : h('span', { class: 'mu' }, '–')) },
      { k: 'caps', l: 'Maç', num: true, w: '56px', sort: (r) => r.caps, cell: (r) => r.caps },
      { k: 'goals', l: 'Gol', num: true, w: '56px', sort: (r) => r.goals, cell: (r) => r.goals },
      { k: 'm', l: '', w: '44px', cell: (r) => ctxBtn(() => callupMenu(r), { title: () => r.name, label: 'Diğer işlemler' }) }] })
      : rows0.length ? h('div', { class: 'k-pn__b' }, empty('filter', 'Bu bölgeden çağrılan yok', 'Başka bir bölge seç.', btn('Tümünü göster', { kind: 'ghost', size: 's', onClick: () => { ui.unit = ''; refresh(); } })))
        : h('div', { class: 'k-pn__b' }, empty('flag', 'Milli takıma çağrılan oyuncumuz yok', 'Milli takımlar her aranın ilk günü kadrolarını açıklar. Oyuncularımız çağrılırsa burada ve gelen kutunda görünür.')));
}
/** How the break hits the club: called-up share per unit, the first club match after it. */
function impactPanel(v, rows, after) {
  const squad = sel.squad(); const br = v.nowBreak || v.nextBreak;
  const per = UNITS.map((u) => ({ u, n: rows.filter((r) => r.ln === u).length, of: squad.filter((p) => (LINE[p.pos[0]] || 'mid') === u).length }));
  const gap = after && br ? daysTo(br.end, after.date) : null;
  const opp = after ? sel.club(after.home === sel.me().club?.id ? after.away : after.home) : null;
  return panel('Aranın etkisi', { sub: br ? `${br.name} · ${daysTo(br.start, br.end) + 1} gün` : 'Bu sezon başka ara yok' },
    h('ul', { class: 'nt5-imp' }, per.map((x) => h('li', null, h('span', null, LINE_NAME[x.u]), h('span', { class: 'nt5-imp__b' }, h('i', { style: { width: `${x.of ? Math.round((x.n / x.of) * 100) : 0}%` } })), h('b', { class: 'num' }, `${x.n}/${x.of}`)))),
    after ? h('a', { class: ['nt5-after', gap != null && gap <= 3 && 'is-warn'], href: `#/mac/${after.id}` }, h('small', null, 'Aradan sonraki ilk maçımız'),
      h('span', { class: 'row' }, opp ? crest(opp, 22) : null, h('b', { class: 'ell' }, opp ? opp.name : '–')),
      h('small', null, `${fmt.long(after.date)}${gap != null ? ` · aranın bitişinden ${gap} gün sonra` : ''}`)) : null,
    gap != null && gap <= 3 && rows.length ? h('p', { class: 'nt5-note' }, `Dönüşle maç arası kısa: çağrılan ${rows.length} oyuncunun kondisyonunu kontrol et, rotasyonu planla.`) : null,
    h('h3', { class: 'nt5-h' }, 'Milli ara takvimi'), breaksStrip(v));
}

function nationHero(v) {
  const t = v.team;
  const form = t.results.slice(0, 5).reverse().map((m) => { const r = m.result; const us = m.home === t.code ? 'h' : 'a'; return r.hg === r.ag ? (r.pens ? ((us === 'h') === (r.pens[0] > r.pens[1]) ? 'G' : 'M') : 'B') : ((r.hg > r.ag) === (us === 'h') ? 'G' : 'M'); });
  return h('section', { class: 'nt-hero nt5-hero' }, h('span', { class: 'nt-hero__f' }, flag(t.code, 72)),
    h('div', { class: 'nt-hero__t' }, h('h2', { class: 't-d3' }, t.name), h('p', { class: 'mu' }, [t.mine ? 'Ülkemizin milli takımı' : null, t.rank ? `Güç sıralamasında ${t.rank}.` : null, `Güç ${t.rating}`].filter(Boolean).join(' · ')),
      t.titles.length ? h('div', { class: 'sz-hero__tro' }, t.titles.map((x) => h('span', { class: 'sz-tro' }, icon('comps', { size: 16 }), x))) : null),
    form.length ? h('div', { class: 'nt5-form', 'aria-label': `Son maçlar: ${form.join(' ')}` }, h('small', null, 'Form'), form.map((x) => h('i', { class: `is-${x}` }, x))) : null,
    h('dl', { class: 'k-kpis' }, [['Maç', t.rec.p], ['G-B-M', `${t.rec.w}-${t.rec.d}-${t.rec.l}`], ['Gol', `${t.rec.gf}:${t.rec.ga}`], ['Bizden', String(t.squad.filter((p) => p.ours).length)]].map(([l, x]) => h('div', { class: 'k-kpi' }, h('dt', null, l), h('dd', { class: 'num' }, x)))));
}

function squadPanel(v, hasOurs) {
  const t = v.team;
  return panel(`${t.name} kadrosu`, { sub: `${t.squad.length} oyuncu; her aranın ilk günü yeniden açıklanır`, flush: true, cls: 'nt5-sq',
    action: hasOurs ? h('div', { class: 'k-seg k-seg--s', role: 'radiogroup', 'aria-label': 'Kadro' }, [['all', 'Hepsi'], ['ours', 'Bizden']].map(([k, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(ui.sq === k), class: ui.sq === k ? 'is-on' : '', onclick: () => { ui.sq = k; refresh(); } }, l))) : null },
    table({ id: 'nt-squad', rows: t.squad, sort: { k: 'pos', dir: 1 }, rowClass: (p) => (p.ours ? 'is-me' : ''), onRow: (p) => go(`#/oyuncu/${p.id}`), cols: [
      { k: 'pos', l: 'Mvk', w: '58px', sort: (p) => ['GK', 'DC', 'DL', 'DR', 'WBL', 'WBR', 'DM', 'MC', 'ML', 'MR', 'AMC', 'AML', 'AMR', 'ST'].indexOf(p.pos), cell: (p) => h('span', { class: ['k-pos', p.pos === 'GK' && 'k-pos--gk'] }, POS_TR[p.pos] || p.pos) },
      { k: 'name', l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => h('span', { class: 'row' }, h('b', null, p.name), p.ours ? tag('Bizden', 'acc') : null) },
      { k: 'age', l: 'Yaş', num: true, sort: (p) => -Date.parse(p.born), cell: (p) => ageOf(p.born, v.date) },
      { k: 'club', l: 'Kulüp', sort: (p) => p.clubName, cell: (p) => { const c = p.clubId != null ? sel.club(p.clubId) : null; return h('span', { class: 'row' }, c ? crest(c, 18) : null, h('span', { class: 'ell' }, c ? clubShort(c) : p.clubName)); } },
      { k: 'caps', l: 'Maç', num: true, sort: (p) => p.caps, cell: (p) => p.caps },
      { k: 'goals', l: 'Gol', num: true, sort: (p) => p.goals, cell: (p) => p.goals }] }));
}

function compPanel(v) {
  const c = v.comp;
  const body = [];
  if (c.tourGroup) body.push(h('h3', { class: 't-h sz-sub' }, `Turnuva: ${c.tourGroup.name}`), groupTbl(c.tourGroup));
  if (c.ko.length) body.push(...c.ko.map((k) => h('div', null, h('h3', { class: 't-h sz-sub' }, k.name), h('ul', { class: 'nt-ms' }, k.matches.map((m) => matchLi(m, v.code))))));
  if (c.group) body.push(h('h3', { class: 't-h sz-sub' }, c.group.name), groupTbl(c.group));
  if (!body.length) body.push(h('p', { class: 'mu t-s' }, `${v.team.name} bu sezon elemelerde yok; aralarda hazırlık maçları oynuyor.`));
  return panel(c.name, { sub: c.winner ? `Şampiyon: ${c.winner.name}` : c.qualified.length ? `${c.qualified.length} takım katılıyor${c.qualified.some((q) => q.code === v.code) ? `, ${v.team.name} da var` : ''}` : `${c.size} takımlık turnuvanın elemeleri`, cls: 'nt-comp' },
    ...body,
    c.qualified.length ? h('div', null, h('h3', { class: 't-h sz-sub' }, 'Katılanlar'), h('ul', { class: 'nt-q' }, c.qualified.map((q) => h('li', { class: q.code === v.code ? 'is-me' : '' }, h('a', { href: `#/maclar/milli/${q.code}`, class: 'row' }, flag(q.code, 18), h('span', { class: 'ell' }, q.name)))))) : null);
}

function screen(params) {
  const want = params && params.code ? String(params.code).toUpperCase() : ui.code;
  const v = sel.intlScreen ? sel.intlScreen(want) : null;
  if (!v || !v.team) return empty('flag', 'Milli takım bilgisi yok', 'Milli takımlar ilk milli arada kadrolarını açıklar.', btn('Fikstüre dön', { kind: 'sec', href: '#/maclar' }));
  if (ui.code !== v.code) ui.sq = 'all';
  ui.code = v.code;
  const t = v.team;
  const rows = ourCallups(v);
  const br = v.nowBreak || v.nextBreak;
  const myId = sel.me().club?.id;
  const after = br && myId != null ? (sel.fixtures({ clubId: myId, from: br.end }) || []).filter((f) => !f.result && f.date > br.end).sort((a, b) => String(a.date).localeCompare(String(b.date)))[0] : null;
  const gap = after && br ? daysTo(br.end, after.date) : null;
  const nats = new Set(rows.map((r) => r.code)).size;
  const topU = UNITS.map((u) => [u, rows.filter((r) => r.ln === u).length]).sort((a, b) => b[1] - a[1])[0];
  const item = (l, x, sub, cls) => h('div', { class: ['gx-scs__i', cls] }, h('small', null, l), h('b', { class: 'num' }, x), sub ? h('span', null, sub) : null);
  const band = h('section', { class: 'gx-scs nt5-band', 'aria-label': 'Milli ara özeti' },
    item('Çağrılan oyuncumuz', String(rows.length), rows.length ? `${nats} ülkeden` : 'henüz yok'),
    br ? item(v.nowBreak ? 'Şu anki ara' : 'Sıradaki ara', v.nowBreak ? fmt.dm(br.end) : fmt.dm(br.start), v.nowBreak ? `bitiş · ${daysTo(v.date, br.end)} gün kaldı` : `${daysTo(v.date, br.start)} gün sonra · ${daysTo(br.start, br.end) + 1} gün`) : item('Sıradaki ara', '–', 'bu sezon yok'),
    after ? item('Aradan sonra', fmt.dm(after.date), gap != null ? `ilk maç · ${gap} gün ara` : 'ilk maç', gap != null && gap <= 3 ? 'is-neg' : null) : null,
    rows.length && topU[1] ? item('En çok etkilenen', LINE_NAME[topU[0]], `${topU[1]} oyuncu`) : null,
    item(t.mine ? 'Milli takımımız' : t.name, t.rank ? `${t.rank}.` : '–', `güç sıralaması · ${t.rating}`));
  const picker = select(v.nations.map((n) => ({ v: n.code, l: n.name })), v.code, (c) => go(`#/maclar/milli/${c}`), { label: 'Milli takım' });
  const squad = ui.sq === 'ours' ? { ...v, team: { ...t, squad: t.squad.filter((p) => p.ours) } } : v;
  return h('div', { class: 'nt nt5' },
    pageHead({ title: 'Milli takımlar', sub: tl('{c}{s}. Milli aralarda lig maçı oynanmaz; çağrılan oyuncularımız kondisyon kaybederek döner.', '{c}{s}. No league matches are played during international breaks; our called-up players come back with lower condition.',
      { c: v.comp.name, s: v.comp.winner ? '' : v.comp.qualified.length ? tl(', turnuva', ', finals') : tl(', elemeler', ', qualifiers') }),
      actions: h('div', { class: 'nt-pick' }, picker, v.mine && v.code !== v.mine ? btn('Ülkemiz', { kind: 'ghost', size: 's', onClick: () => go(`#/maclar/milli/${v.mine}`) }) : null) }),
    band,
    h('div', { class: 'nt5-top' }, callupsPanel(v, rows), impactPanel(v, rows, after)),
    nationHero(v),
    h('div', { class: 'nt5-grid' },
      h('div', { class: 'nt5-col' },
        panel('Fikstür ve sonuçlar', { flush: true },
          t.fixtures.length ? h('div', null, h('h3', { class: 't-h sz-sub nt-pad' }, 'Sıradaki maçlar'), h('ul', { class: 'nt-ms' }, t.fixtures.map((m) => matchLi(m, t.code)))) : null,
          t.results.length ? h('div', null, h('h3', { class: 't-h sz-sub nt-pad' }, 'Son sonuçlar'), h('ul', { class: 'nt-ms' }, t.results.map((m) => matchLi(m, t.code)))) : null,
          !t.fixtures.length && !t.results.length ? h('div', { class: 'k-pn__b' }, empty('calendar', 'Maç yok', 'Bu sezon için planlanmış maç bulunamadı.')) : null),
        compPanel(v),
        panel('Geçmiş şampiyonlar', {}, v.history.length ? h('ul', { class: 'nt-hist' }, v.history.map((x) => h('li', null, h('b', { class: 'num' }, x.year), h('span', null, x.name.replace(/^\d+\s*/, '')),
          h('span', { class: 'row' }, flag(x.winner, 20), h('b', null, x.winnerName)), h('small', { class: 'mu' }, `Final: ${x.runnerUpName}${x.top && x.top.name ? ` · Gol kralı ${x.top.name} (${x.top.goals})` : ''}`))))
          : h('p', { class: 'mu t-s' }, 'İlk turnuva bu sezonun sonunda, haziranda oynanacak.'))),
      squadPanel(squad, t.squad.some((p) => p.ours))));
}

register({ id: 'nations', path: 'maclar/milli', section: 'comps', title: 'Milli takımlar', render: screen });
register({ id: 'nation', path: 'maclar/milli/:code', section: 'comps', title: 'Milli takımlar', render: screen });

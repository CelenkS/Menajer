// Merkez: home portal (four-column board), inbox (two panes, rich bodies), news + fan feed, calendar.
// Portal and inbox styles: src/ui/css/fm-portal.css (fp-* classes).
import { h, icon, btn, chip, panel, pageHead, crest, face, formRow, meter10, tag, empty, posChip, seg, clubVars } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, addDays, expText, teamMood, clubShort, POS } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { linkify } from '../ds/linkify.js';
import { catalogue } from './training-data.js';
import { jobHub, isJobless, acceptOffer as acceptJob, rejectOffer as rejectJob } from './jobs.js';
import { compLogo } from '../ds/complogo.js';
import { monthCalendar, requestAdvance } from '../calendar.js';

// mailF: message filter shared by the portal list and the inbox; folded: rail cards the user closed this session
const ui = { newsTab: 'all', calMonth: null, mailF: 'all', folded: new Set() };
export const oppOf = (f) => { const me = sel.me().club.id; return sel.club(f.home === me ? f.away : f.home); };
export const isHome = (f) => f.home === sel.me().club.id;
export const compName = (f) => sel.comp(f.compId)?.name || '';
export const roundName = (f) => { const c = sel.comp(f.compId); if (c.kind === 'league') return `${f.round}. hafta`; if (c.kind === 'cup') return c.rounds?.[f.round - 1] || `${f.round}. tur`; if (c.kind === 'continental') return `Lig aşaması ${f.round}. maç`; return 'Final'; };

/** Supporter posts (mock: sel.fans(); game port: sel.fanFeed() when offered). */
const fanFeed = () => { const x = sel.fanFeed ? sel.fanFeed() : sel.fans(); return Array.isArray(x) ? x : []; };

// ------------------------------------------------------------------ shared bits (portal + inbox)
/** Mail kind → [label, tone]. Tones are categorical chart colours (c1..c5) or muted; the label always carries the meaning. */
const MAIL_CAT = {
  transfer: ['Transfer', 'c1'], transferReply: ['Transfer', 'c1'], transferOffer: ['Transfer', 'c1'], termsReply: ['Transfer', 'c1'], shortlist: ['Transfer', 'c1'], agent: ['Menajerler', 'c1'],
  board: ['Yönetim', 'c3'], review: ['Yönetim', 'c3'], sackedUser: ['Yönetim', 'c3'], promise: ['Sözler', 'c3'], promiseDue: ['Sözler', 'c3'],
  medical: ['Sağlık', 'c4'], injury: ['Sağlık', 'c4'], health: ['Sağlık', 'c4'], contractExpiry: ['Sözleşme', 'c4'],
  scout: ['Gözlem', 'c2'], staff: ['Teknik ekip', 'c2'], youth: ['Altyapı', 'c2'], training: ['Antrenman', 'c2'], trainingNote: ['Antrenman', 'c2'], preview: ['Rakip analizi', 'c2'], matchReport: ['Maç', 'c5'],
  competition: ['Turnuva', 'c5'], deadline: ['Takvim', 'c5'], squad: ['Kadro', 'c5'], league: ['Lig', 'c5'], fans: ['Taraftar', 'c3'], player: ['Oyuncular', 'c5'],
  job: ['Kariyer', 'mu'], jobOffer: ['Kariyer', 'mu'], career: ['Kariyer', 'mu'], interview: ['Basın', 'mu'], info: ['Kulüp', 'mu'],
};
const mailCat = (m) => MAIL_CAT[m.kind] || ['Kulüp', 'mu'];
const catTag = (m) => { const [l, t] = mailCat(m); return h('span', { class: ['fp-cat', `fp-cat--${t}`] }, l); };
/** Short day label for lists: Bugün, Dün, else "12 Eyl". Mails carry a date but no clock time. */
const dayShort = (d) => { const n = fmt.diff(d, sel.date()); return n === 0 ? 'Bugün' : n === 1 ? 'Dün' : fmt.dm(d); };
const dayGroup = (d) => { const n = fmt.diff(d, sel.date()); return `${n === 0 ? 'Bugün, ' : n === 1 ? 'Dün, ' : ''}${fmt.day3(d)} ${fmt.dm(d)}`; };
const mailLinks = (m) => ({ players: [m.refs?.playerId, m.refs?.reportPid, m.refs?.pid].filter((x) => x != null), clubs: [m.refs?.clubId].filter((x) => x != null) });

/** Filter chips shared by the portal list and the inbox: Hepsi, Okunmamış, then each category present. */
function mailFilter(mails) {
  const f = ui.mailF || 'all';
  const cats = [...new Set(mails.map((m) => mailCat(m)[0]))];
  if (f !== 'all' && f !== 'unread' && !cats.includes(f)) ui.mailF = 'all';
  const unread = mails.filter((m) => !m.read).length;
  const set = (v) => { ui.mailF = v; refresh(); };
  const chips = h('div', { class: 'fp-flt', role: 'toolbar', 'aria-label': 'Mesaj filtresi' },
    chip('Hepsi', { on: ui.mailF === 'all', onClick: () => set('all') }),
    chip('Okunmamış', { on: ui.mailF === 'unread', count: unread || null, onClick: () => set('unread') }),
    cats.map((c) => chip(c, { on: ui.mailF === c, onClick: () => set(c) })));
  const shown = mails.filter((m) => (ui.mailF === 'all' ? true : ui.mailF === 'unread' ? !m.read : mailCat(m)[0] === ui.mailF));
  return { chips, shown };
}
/** Mail rows grouped under day headers. @param {any[]} mails @param {any} [cur] */
function mailRows(mails, cur) {
  const out = []; let last = null;
  for (const m of mails) {
    if (m.date !== last) { out.push(h('li', { class: 'fp-ml__g', role: 'presentation' }, dayGroup(m.date))); last = m.date; }
    out.push(h('li', { class: ['fp-ml__i', !m.read && 'is-new', cur && cur.id === m.id && 'is-on'] },
      h('a', { href: `#/gelen/${m.id}`, 'aria-current': cur && cur.id === m.id ? 'true' : null },
        h('span', { class: 'fp-ml__top' }, h('small', { class: 'ell' }, m.from || 'Kulüp'), catTag(m)),
        h('span', { class: 'fp-ml__sub' }, h('b', { class: 'fp-ml__s' }, !m.read ? h('i', { class: 'fp-dot', 'aria-label': 'Okunmamış' }) : null, m.subject),
          m.important && !m.read ? tag('Yanıt bekliyor', 'warn') : h('small', { class: 'fp-ml__d num' }, dayShort(m.date))))));
  }
  return out;
}

/** Collapsible rail card (native details/summary: keyboard and screen readers for free). The closed state lives for the session. */
function fold(id, title, o, ...body) {
  const closed = ui.folded.has(id);
  return h('details', { class: ['fp-fold', o.cls], open: !closed, ontoggle: (e) => { if (e.target.open) ui.folded.delete(id); else ui.folded.add(id); } },
    h('summary', { class: 'fp-fold__h' }, h('h2', { class: 'fp-h' }, title), o.sub ? h('span', { class: 'fp-fold__sub' }, o.sub) : null, h('span', { class: 'fp-fold__chev', 'aria-hidden': 'true' }, icon('down', { size: 16 }))),
    h('div', { class: 'fp-fold__b' }, ...body));
}
const colHead = (title, href, label) => h('header', { class: 'fp-ch' }, h('h2', { class: 'fp-h' }, href ? h('a', { href }, title) : title), label ? h('a', { class: 'k-link', href }, label, icon('right', { size: 14 })) : null);

// ------------------------------------------------------------------ portal (#/merkez)
function onboardingPanel() {
  const ob = sel.onboarding();
  if (!ob || ob.done) return null;
  const steps = [['squad', 'Kadroyu tanı', 'Güç, kondisyon ve sözleşmeler', '#/kadro', 'squad'], ['tactics', 'Taktiği kur', 'Kadroya göre oyun tarzı, diziliş, ilk 11', '#/taktik/kur', 'tactic'], ['training', 'Antrenmanı planla', 'Haftalık program ve yük', '#/antrenman', 'train']];
  const n = steps.filter(([k]) => ob[k]).length;
  return panel('Sezona hazırlık', { sub: `${n}/3 tamam`, action: h('button', { type: 'button', class: 'k-link', onclick: () => act.skipOnboarding() }, 'Yardımcıma bırak') },
    h('ol', { class: 'hm-ob' }, steps.map(([k, t, d, href, ic]) => h('li', { class: ob[k] ? 'is-done' : '' }, h('a', { href }, h('span', { class: 'hm-ob__i' }, icon(ob[k] ? 'check' : ic, { size: 18 })), h('span', null, h('b', null, t), h('small', null, d)))))));
}

/** Column 1: messages with filter chips. */
function pMail() {
  const mails = sel.inbox(); const { chips, shown } = mailFilter(mails);
  const unread = sel.unread();
  return h('section', { class: 'fp-col fp-col--mail', 'aria-label': 'Mesajlar' },
    h('header', { class: 'fp-ch' }, h('h2', { class: 'fp-h' }, h('a', { href: '#/gelen' }, 'Mesajlar')), unread ? h('span', { class: 'fp-badge num', 'aria-label': `${unread} okunmamış` }, unread) : null,
      h('span', { class: 'grow' }), unread ? h('button', { type: 'button', class: 'k-link', onclick: () => act.markAllRead() }, 'Tümü okundu') : null),
    mails.length ? chips : null,
    shown.length ? h('ul', { class: 'fp-ml fp-scroll', role: 'list' }, mailRows(shown.slice(0, 60)))
      : empty('mail', mails.length ? 'Bu filtrede mesaj yok' : 'Gelen kutusu boş', mails.length ? 'Başka bir filtre seç.' : 'Yönetim, ekip ve menajerlerden gelen mesajlar burada toplanır.'));
}

const NEWS_KIND = { match: 'Maç', transfer: 'Transfer', board: 'Yönetim', youth: 'Altyapı', staff: 'Teknik ekip', injury: 'Sakatlık', competition: 'Turnuva', general: 'Gündem', press: 'Basın', fans: 'Taraftar' };
const newsMeta = (n) => {
  const c = (n.clubIds || []).map((id) => sel.club(id)).filter(Boolean)[0];
  return h('span', { class: 'fp-nmeta' }, h('span', null, dayShort(n.date)), h('span', null, NEWS_KIND[n.kind] || 'Gündem'), c ? h('a', { href: `#/kulupler/${c.id}` }, clubShort(c)) : null);
};
/** Column 2 (top): lead story and short headlines. */
function pNews() {
  const all = sel.news(); const n = all.slice(0, 5);
  if (!n.length) return h('section', { class: 'fp-blk', 'aria-label': 'Haberler' }, colHead('Haberler', '#/haberler'), empty('news', 'Henüz haber yok', 'Sezon başladığında maç ve transfer haberleri burada.'));
  const [lead, ...rest] = n; const L = { players: lead.playerIds, clubs: lead.clubIds };
  return h('section', { class: 'fp-blk', 'aria-label': 'Haberler' }, colHead('Haberler', '#/haberler', 'Tümü'),
    h('article', { class: 'fp-lead' }, h('div', { class: 'fp-lead__art' }, newsArt(lead, true)),
      h('div', { class: 'fp-lead__b' }, h('h3', null, linkify(lead.title, L)), h('p', null, linkify(lead.body, L)), newsMeta(lead))),
    rest.length ? h('ul', { class: 'fp-nl', role: 'list' }, rest.map((x) => h('li', null, h('span', { class: 'fp-nl__art' }, newsArt(x, false)),
      h('span', { class: 'fp-nl__b' }, h('b', null, linkify(x.title, { players: x.playerIds, clubs: x.clubIds })), newsMeta(x))))) : null);
}
/** Column 2 (bottom): our season's fixtures around today. */
function pFixtures() {
  const me = sel.me().club;
  const all = sel.fixtures({ clubId: me.id });
  if (!all.length) return h('section', { class: 'fp-blk', 'aria-label': 'Maç takvimi' }, colHead('Maç takvimi', '#/maclar'), empty('calendar', 'Fikstür yok', 'Fikstür çekildiğinde maçlar burada.'));
  const i = all.findIndex((f) => !f.result); const at = i < 0 ? all.length : i;
  const rows = all.slice(Math.max(0, at - 4), Math.max(0, at - 4) + 14);
  const res = (f) => { if (!f.result) return h('span', { class: 'mu' }, '–'); const us = isHome(f) ? 0 : 1; const a = f.result[us], b = f.result[1 - us]; const r = a > b ? 'G' : a < b ? 'M' : 'B';
    return h('a', { class: ['fp-res', `fp-res--${r}`], href: `#/mac/${f.id}/sonuc`, 'aria-label': `${r === 'G' ? 'Galibiyet' : r === 'M' ? 'Mağlubiyet' : 'Beraberlik'} ${a}–${b}` }, h('i', null, r), h('b', { class: 'num' }, `${a}–${b}`)); };
  return h('section', { class: 'fp-blk', 'aria-label': 'Maç takvimi' }, colHead('Maç takvimi', '#/maclar', 'Fikstür'),
    h('div', { class: 'fp-scroll fp-fx' }, table({ id: 'fp-fixtures', dense: true, rows, rowClass: (f) => (f.result ? 'is-past' : f.date === sel.date() ? 'is-today' : ''),
      cols: [{ k: 'd', l: 'Tarih', cell: (f) => h('span', { class: 'num' }, fmt.dm(f.date)) },
        { k: 'o', l: 'Rakip', cell: (f) => { const o = oppOf(f); return h('span', { class: 'k-cellname' }, crest(o, 18), h('a', { href: `#/kulupler/${o.id}`, class: 'ell' }, clubShort(o))); } },
        { k: 'v', l: 'Yer', cell: (f) => h('span', { 'data-tip': isHome(f) ? 'İç saha' : 'Deplasman' }, isHome(f) ? 'İ' : 'D') },
        { k: 'r', l: 'Sonuç', cell: res },
        { k: 'c', l: 'Turnuva', cell: (f) => h('span', { class: 'ell fp-fx__c' }, sel.comp(f.compId) ? compLogo(sel.comp(f.compId), 18) : null, ' ', compName(f)) }] })));
}
/** Position change since each club's previous league match (rebuilt from the played fixtures: points, goal difference, goals). */
function prevPositions(compId, rows) {
  if (!rows.some((r) => r.p >= 2)) return null;
  const played = sel.fixtures({ compId, played: true }); const lastOf = new Map();
  for (const f of played) { lastOf.set(f.home, f); lastOf.set(f.away, f); }
  const prev = rows.map((r) => { const f = lastOf.get(r.clubId); if (!f || !f.result) return { id: r.clubId, pts: r.pts, gd: r.gf - r.ga, gf: r.gf };
    const us = f.home === r.clubId ? 0 : 1; const a = f.result[us], b = f.result[1 - us];
    return { id: r.clubId, pts: r.pts - (a > b ? 3 : a === b ? 1 : 0), gd: r.gf - r.ga - (a - b), gf: r.gf - a }; });
  prev.sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf);
  return new Map(prev.map((x, i) => [x.id, i + 1]));
}
/** Column 3 (top): league table with movement arrows; our club highlighted. */
function pTable() {
  const me = sel.me(); const comp = me.comp; const t = comp ? sel.table(comp.id) : [];
  if (!t.length) return null;
  const mine = t.findIndex((r) => r.clubId === me.club.id);
  const rows = t.length <= 24 ? t : t.slice(0, 6).concat(t.slice(Math.max(6, mine - 5), Math.max(6, mine - 5) + 12));
  const pos = (r) => r.pos || t.indexOf(r) + 1;
  const prev = prevPositions(comp.id, t);
  const move = (r) => { const p0 = prev?.get(r.clubId); const d = p0 ? p0 - pos(r) : 0;
    return h('span', { class: ['fp-mv', d > 0 ? 'is-up' : d < 0 ? 'is-down' : 'is-eq'], 'aria-label': d > 0 ? `${d} sıra yükseldi` : d < 0 ? `${-d} sıra düştü` : 'Değişmedi' }, d > 0 ? '▲' : d < 0 ? '▼' : '–'); };
  const next = sel.nextFixture(); const nextOpp = next ? oppOf(next).id : null;
  return h('section', { class: 'fp-blk', 'aria-label': 'Lig tablosu' }, colHead(comp.name, '#/maclar/lig', 'Tablo'),
    h('div', { class: 'fp-tbl' }, table({ id: 'fp-table', dense: true, rows, rowClass: (r) => (r.clubId === me.club.id ? 'is-own' : r.clubId === nextOpp ? 'is-next' : ''), onRow: (r) => go(`#/kulupler/${r.clubId}`),
      cols: [{ k: 'pos', l: '#', num: true, w: '26px', cell: (r) => h('b', null, pos(r)) }, { k: 'mv', l: '', w: '16px', cell: move },
        { k: 'club', l: 'Takım', cell: (r) => h('span', { class: 'k-cellname' }, crest(r.club, 18), h('a', { href: `#/kulupler/${r.clubId}`, class: 'ell' }, clubShort(r.club))) },
        { k: 'p', l: 'O', num: true, cell: (r) => r.p }, { k: 'w', l: 'G', num: true, cell: (r) => r.w }, { k: 'd', l: 'B', num: true, cell: (r) => r.d }, { k: 'l', l: 'M', num: true, cell: (r) => r.l },
        { k: 'av', l: 'AV', num: true, cell: (r) => fmt.signed(r.gf - r.ga) }, { k: 'pts', l: 'P', num: true, cell: (r) => h('b', null, r.pts) }] })));
}
/** Column 3 (bottom): our season leaders, with faces. */
function pStats() {
  const sq = sel.squad().filter((p) => p.stats?.apps > 0);
  const best = (k, min = 1) => sq.filter((p) => (p.stats[k] || 0) >= min).sort((a, b) => b.stats[k] - a.stats[k] || a.stats.apps - b.stats.apps)[0];
  const rated = sq.some((p) => p.stats.apps >= 3) ? sq.filter((p) => p.stats.apps >= 3) : sq;
  const top = rated.slice().sort((a, b) => b.stats.avgR - a.stats.avgR)[0];
  const rows = [top && top.stats.avgR > 0 ? ['En yüksek ortalama puan', top, fmt.dec(top.stats.avgR)] : null,
    (() => { const p = best('g'); return p ? ['En golcü', p, p.stats.g] : null; })(),
    (() => { const p = best('a'); return p ? ['En çok asist', p, p.stats.a] : null; })(),
    (() => { const p = best('pom'); return p ? ['En çok maçın oyuncusu', p, p.stats.pom] : null; })()].filter(Boolean);
  return h('section', { class: 'fp-blk', 'aria-label': 'Oyuncu istatistikleri' }, colHead('Oyuncu istatistikleri', '#/kadro', 'Kadro'),
    rows.length ? h('ul', { class: 'fp-st', role: 'list' }, rows.map(([l, p, v]) => h('li', null, face(p, undefined, 36),
      h('span', { class: 'fp-st__t' }, h('small', null, l), h('a', { href: `#/oyuncu/${p.id}`, class: 'ell' }, p.name)), h('b', { class: 'num' }, v))))
      : empty('chart', 'Henüz istatistik yok', 'İlk resmi maçtan sonra öne çıkanlar burada.'));
}

/** Rail: next opponent. */
function pNext() {
  const f = sel.nextFixture();
  if (!f) return fold('next', 'Sonraki rakip', {}, empty('calendar', 'Planlanmış maç yok', 'Sezon bitti ya da fikstür henüz çekilmedi.'));
  const opp = oppOf(f); const today = sel.date(); const days = fmt.diff(today, f.date);
  const tbl = sel.comp(f.compId)?.kind === 'league' ? sel.table(f.compId) : null;
  const oi = tbl ? tbl.findIndex((r) => r.clubId === opp.id) : -1;
  const form = sel.form(opp.id, 5).map((x) => x.r); const mgr = sel.person(opp.managerId);
  return fold('next', 'Sonraki rakip', { sub: days <= 0 ? 'Bugün' : fmt.rel(today, f.date) },
    h('div', { class: 'fp-nx' }, crest(opp, 48), h('span', { class: 'fp-nx__t' }, h('a', { href: `#/kulupler/${opp.id}`, class: 'fp-nx__n' }, opp.name, ' ', h('small', null, isHome(f) ? '(İ)' : '(D)')),
      h('small', null, `${compName(f)}, ${roundName(f)}${oi >= 0 ? `, ${tbl[oi].pos || oi + 1}. sırada` : ''}`))),
    h('dl', { class: 'fp-kv' },
      form.length ? h('div', null, h('dt', null, 'Form'), h('dd', null, formRow(form))) : null,
      (() => { let fm = opp.tactics?.formation; if (!fm) { try { fm = sel.oppTactics?.(opp.id, f.id)?.formation; } catch { fm = null; } } return fm ? h('div', null, h('dt', null, 'Beklenen diziliş'), h('dd', null, fm)) : null; })(),
      h('div', null, h('dt', null, 'Teknik direktör'), h('dd', { class: 'ell' }, mgr?.name || 'Bilinmiyor')),
      h('div', null, h('dt', null, 'Tarih'), h('dd', null, `${fmt.day3(f.date)} ${fmt.dm(f.date)}`))),
    h('div', { class: 'fp-acts' }, btn('Rakip raporu', { kind: 'sec', size: 's', icon: 'scout', href: '#/taktik/rakip' }), btn('Taktik', { kind: 'ghost', size: 's', icon: 'tactic', href: '#/taktik' }),
      days <= 0 ? btn('Maç önü', { kind: 'pri', size: 's', icon: 'whistle', href: `#/mac/${f.id}` }) : btn('Maça git', { kind: 'pri', size: 's', icon: 'next', onClick: () => requestAdvance('match') }),
      btn('Takvim', { kind: 'ghost', size: 's', icon: 'calendar', href: '#/takvim' })));
}
/**
 * Next match strip: the one thing a manager plans the week around, set as a fixture card across the page —
 * both crests facing each other, the venue, the countdown, what we know about the opponent and the way in.
 */
function nextStrip() {
  const f = sel.nextFixture(); if (!f) return null;
  const me = sel.me().club; const opp = oppOf(f); const home = isHome(f);
  const today = sel.date(); const days = fmt.diff(today, f.date);
  const tbl = sel.comp(f.compId)?.kind === 'league' ? sel.table(f.compId) : null;
  const pos = (id) => { if (!tbl || !tbl.some((r) => r.p > 0)) return null; const i = tbl.findIndex((r) => r.clubId === id); return i >= 0 ? (tbl[i].pos || i + 1) : null; };
  const form = sel.form(opp.id, 5).map((x) => x.r); const mgr = sel.person(opp.managerId);
  let fm = opp.tactics?.formation; if (!fm) { try { fm = sel.oppTactics?.(opp.id, f.id)?.formation; } catch { fm = null; } }
  const side = (c, cls) => h('a', { class: ['fp-mx__side', cls], href: `#/kulupler/${c.id}` }, crest(c, 56),
    h('span', { class: 'fp-mx__nm' }, h('b', { title: c.name }, c.name.length > 16 ? clubShort(c) : c.name), pos(c.id) ? h('small', null, `${pos(c.id)}. sırada`) : null));
  const [L, R] = home ? [me, opp] : [opp, me];
  const when = days <= 0 ? 'Bugün' : days === 1 ? 'Yarın' : `${days} gün sonra`;
  return h('section', { class: 'fp-mx', 'aria-label': 'Sonraki maç' },
    h('div', { class: 'fp-mx__when' }, h('b', null, when), h('span', null, `${fmt.day3(f.date)} ${fmt.dm(f.date)}`),
      h('span', { class: 'fp-mx__comp' }, sel.comp(f.compId) ? compLogo(sel.comp(f.compId), 18) : null, `${compName(f)}, ${roundName(f)}`)),
    h('div', { class: 'fp-mx__fx' }, side(L, 'is-l'), h('span', { class: 'fp-mx__v', 'aria-label': home ? 'İç sahada' : 'Deplasmanda' }, home ? 'İç saha' : 'Deplasman'), side(R, 'is-r')),
    h('dl', { class: 'fp-mx__opp' },
      h('div', null, h('dt', null, 'Rakip formu'), h('dd', null, form.length ? formRow(form) : 'Bu sezon maç yok')),
      fm ? h('div', null, h('dt', null, 'Beklenen diziliş'), h('dd', null, fm)) : null,
      h('div', null, h('dt', null, 'Teknik direktörü'), h('dd', { class: 'ell' }, mgr?.name || 'Bilinmiyor'))),
    h('div', { class: 'fp-mx__act' },
      days <= 0 ? btn('Maç önü', { kind: 'pri', icon: 'whistle', href: `#/mac/${f.id}` }) : btn('Maç gününe git', { kind: 'pri', icon: 'next', onClick: () => requestAdvance('match') }),
      btn('Rakip raporu', { kind: 'sec', size: 's', icon: 'scout', href: '#/taktik/rakip' })));
}
/** Rail: transfer and wage budgets, spent against what is left. */
function pBudget() {
  const fin = sel.finance(); if (!fin) return null;
  const spent = fin.spend?.Transfer ?? fin.spend?.transfers ?? null;
  const tb = fin.transferBudget || 0; const wb = fin.wageBudget || 0; const wg = fin.wageBill ?? fin.wages ?? 0;
  const meter = (used, total, label, over) => h('span', { class: ['fp-bm', over && 'is-over'], role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(total ? Math.min(100, (used / total) * 100) : 0) },
    h('i', { style: { width: `${total ? Math.min(100, (used / total) * 100) : 0}%` } }));
  const tPart = h('div', { class: 'fp-bud' }, h('div', { class: 'fp-bud__r' }, h('span', null, h('small', null, 'Transfer: kalan'), h('b', { class: 'num' }, fmt.money(tb))),
    spent != null ? h('span', { class: 'is-r' }, h('small', null, 'Bu sezon harcanan'), h('b', { class: 'num' }, fmt.money(spent))) : null),
    spent != null ? meter(spent, spent + tb, `Transfer bütçesinin %${Math.round(spent + tb ? (spent / (spent + tb)) * 100 : 0)} harcandı`) : null);
  const wPart = h('div', { class: 'fp-bud' }, h('div', { class: 'fp-bud__r' }, h('span', null, h('small', null, wg > wb ? 'Maaş: bütçe aşımı' : 'Maaş: kalan'), h('b', { class: ['num', wg > wb && 'is-neg'] }, fmt.wage(Math.abs(wb - wg)))),
    h('span', { class: 'is-r' }, h('small', null, 'Ödenen'), h('b', { class: 'num' }, `${fmt.wage(wg)}`))),
    meter(wg, wb, `Maaş bütçesinin %${Math.round(wb ? (wg / wb) * 100 : 0)} kullanılıyor`, wg > wb), h('small', { class: 'mu' }, `Haftalık bütçe ${fmt.wage(wb)}`));
  return fold('budget', 'Bütçeler', { sub: h('a', { class: 'k-link', href: '#/finans' }, 'Finans') }, tPart, wPart);
}
/** Rail: this week's training grid, seven days by three sessions; match days carry the opponent. */
function pTraining() {
  const t = sel.training?.(); if (!t) return null;
  const S = catalogue(t); const today = sel.date(); const me = sel.me().club;
  const d0 = new Date(`${today}T12:00:00Z`); const mon = addDays(today, -((d0.getUTCDay() + 6) % 7));
  const dates = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
  const fx = sel.fixtures({ clubId: me.id, from: dates[0], to: dates[6] });
  const DAY = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']; const SLOT = ['Sabah', 'Öğleden sonra', 'Ek seans'];
  const CATN = { tac: 'Taktik', tec: 'Teknik', fit: 'Fiziksel', sp: 'Duran top', prep: 'Maç hazırlığı', rec: 'Dinlenme' };
  const isEmpty = (sid, i) => !sid || (i > 0 && sid === 'rest');
  const cols = dates.map((d, i) => {
    const m = fx.find((f) => f.date === d); const e = t.eff?.[i]; const ss = ((e && e[0] !== 'match' ? e : null) || t.week?.[i] || []).slice(0, 3); while (ss.length < 3) ss.push(null);
    return h('div', { class: ['fp-tw__d', d === today && 'is-today', d < today && 'is-past', m && 'is-match'], role: 'listitem', 'aria-label': `${DAY[i]} ${fmt.dm(d)}` },
      h('span', { class: 'fp-tw__n' }, DAY[i]),
      m ? h('a', { class: 'fp-tw__m', href: m.result ? `#/mac/${m.id}/sonuc` : d === today ? `#/mac/${m.id}` : '#/taktik/rakip', 'data-tip': `Maç: ${oppOf(m).name} (${isHome(m) ? 'iç saha' : 'deplasman'})` }, crest(oppOf(m), 20), h('small', null, isHome(m) ? 'İ' : 'D'))
        : ss.map((k, j) => (isEmpty(k, j) ? h('i', { class: 'fp-tw__s is-empty', 'data-tip': `${SLOT[j]}: boş`, 'aria-label': `${SLOT[j]}: boş` })
          : h('i', { class: ['fp-tw__s', `fp-tc--${S[k]?.cat || 'x'}`], 'data-tip': `${SLOT[j]}: ${S[k]?.n || k}`, 'aria-label': `${SLOT[j]}: ${S[k]?.n || k}` }))));
  });
  const used = [...new Set(t.week ? t.week.flat().filter((k) => k && S[k]).map((k) => S[k].cat) : [])].filter((c) => CATN[c]);
  return fold('training', 'Antrenman', { sub: h('a', { class: 'k-link', href: '#/antrenman' }, 'Program') },
    h('div', { class: 'fp-tw', role: 'list', 'aria-label': 'Bu haftanın antrenman programı' }, cols),
    used.length ? h('ul', { class: 'fp-tw__key', 'aria-hidden': 'true' }, used.map((c) => h('li', null, h('i', { class: `fp-tc--${c}` }), CATN[c]))) : null);
}
function pulse() {
  const c = sel.me().club;
  const row = (l, v, word, href) => h('a', { class: 'hm-pulse__r', href }, h('span', null, l), h('b', { class: 'num' }, v), meter10(v, { label: l }), h('small', null, word));
  const w = (v) => (v >= 75 ? 'Çok iyi' : v >= 60 ? 'İyi' : v >= 45 ? 'Normal' : v >= 30 ? 'Gergin' : 'Kritik');
  const tm = teamMood(c, sel.squad(), sel.season());
  return fold('pulse', 'Kulüp nabzı', {}, h('div', { class: 'hm-pulse' }, row('Yönetim güveni', Math.round(c.board.confidence), w(c.board.confidence), '#/kulup'), row('Taraftar', c.fans.mood, w(c.fans.mood), '#/kulup'), row('Takım morali', tm.morale, w(tm.morale), '#/kadro/dinamik'), row('Takım uyumu', tm.harmony, w(tm.harmony), '#/kadro/dinamik')));
}
/** One supporter post: tone colours the left rule (angry = c3, happy = c1), rival fans are marked. */
const TONE_TR = { angry: 'Öfkeli', happy: 'Mutlu', neutral: 'Nötr' };
export function fanPost(p, o = {}) {
  const tone = p.tone || 'neutral';
  return h('li', { class: ['hm-fan', `is-${tone}`, p.rival && 'is-rival'] },
    h('div', { class: 'hm-fan__h' }, h('b', null, p.name || p.user || p.u || 'Taraftar'), p.handle ? h('span', { class: 'mu' }, `@${String(p.handle).replace(/^@/, '')}`) : null,
      p.rival ? tag('Rakip taraftar', 'warn') : null, h('span', { class: 'grow' }), p.date ? h('small', { class: 'mu num' }, fmt.dm(p.date)) : null),
    h('p', null, p.text || p.t || ''),
    o.full && (p.likes != null || p.rt != null) ? h('div', { class: 'hm-fan__f mu num' }, h('span', { 'aria-label': `${p.likes || 0} beğeni` }, icon('star', { size: 12 }), fmt.int(p.likes || 0)), h('span', { 'aria-label': `${p.rt || 0} paylaşım` }, icon('swap', { size: 12 }), fmt.int(p.rt || 0)), h('span', { class: 'sr' }, TONE_TR[tone])) : null);
}
function fanMini() {
  const f = fanFeed().slice(0, 3);
  if (!f.length) return null;
  return fold('fans', 'Tribünden', { sub: h('a', { class: 'k-link', href: '#/haberler?t=fans' }, 'Akış') }, h('ul', { class: 'hm-fans' }, f.map((p) => fanPost(p))));
}

function home() {
  if (!sel.me().club && isJobless()) return jobHub();
  const me = sel.me(); const fin = sel.finance();
  return h('div', { class: 'fp' },
    pageHead({ title: me.club.name, sub: `${me.comp.name}, beklenti: ${expText(me.club.board.expectation).toLocaleLowerCase('tr')}`, kpis: [{ l: 'Transfer bütçesi', v: fmt.money(fin.transferBudget) }, { l: 'Oyuncu maaşları', v: fmt.money(fin.wageBill ?? fin.wages), sub: `/ ${fmt.money(fin.wageBudget)} hf` }, { l: 'Kasa', v: fmt.money(fin.balance), tone: fin.balance < 0 ? 'neg' : '' }] }),
    onboardingPanel(),
    nextStrip(),
    h('div', { class: 'fp-board' },
      pMail(),
      h('div', { class: 'fp-col fp-col--news' }, pNews(), pFixtures()),
      h('div', { class: 'fp-col fp-col--tbl' }, pTable(), pStats()),
      h('aside', { class: 'fp-rail', 'aria-label': 'Özet kartları' }, sel.nextFixture() ? null : pNext(), pBudget(), pTraining(), pulse(), fanMini())));
}

// ------------------------------------------------------------------ visuals for mail and news
/** The player or club a mail is about (refs), else the sender's club. */
function mailSubject(m) {
  const r = m.refs || {};
  const pid = r.playerId ?? r.pid; const p = pid != null ? sel.player(pid) : null;
  if (p) return { p };
  let cid = r.clubId; if (cid == null && r.jobOfferId != null) cid = sel.jobOffer?.(r.jobOfferId)?.clubId;
  const c = cid != null ? sel.club(cid) : null; if (c) return { c };
  const me = sel.me?.(); return me && me.club ? { c: me.club, own: true } : {};
}
function mailArt(m, size = 36) {
  const x = mailSubject(m);
  if (x.p) return h('span', { class: 'ib-art ib-art--face' }, face(x.p, undefined, size));
  if (x.c) return h('span', { class: 'ib-art' }, crest(x.c, size));
  return h('span', { class: 'ib-art ib-art--ico' }, icon('mail', { size: 18 }));
}
/** Card at the top of an open mail: who or which club it is about, with a link to the page. */
function mailCard(m) {
  const x = mailSubject(m);
  if (x.p) { const p = x.p;
    return h('a', { class: 'ib-card', href: `#/oyuncu/${p.id}` }, face(p, undefined, 84),
      h('span', { class: 'ib-card__t' }, h('b', null, p.name), h('span', { class: 'row' }, (p.pos || []).slice(0, 2).map((q) => posChip(q)), p.age ? h('small', null, `${p.age} yaş`) : null),
        p.club ? h('span', { class: 'row ib-card__club' }, crest(p.club, 18), h('small', null, p.club.name)) : h('small', null, 'Serbest oyuncu')),
      h('span', { class: 'ib-card__o' }, h('small', null, 'Güç'), h('b', { class: 'num' }, p.ovrR ? `${p.ovrR[0]}–${p.ovrR[1]}` : p.ovr ?? '–'))); }
  if (x.c && !x.own) { const c = x.c;
    return h('a', { class: 'ib-card', href: `#/kulupler/${c.id}`, style: clubVars ? clubVars(c) : null }, crest(c, 84),
      h('span', { class: 'ib-card__t' }, h('b', null, c.name), ((lg) => lg ? h('span', { class: 'row ib-card__club' }, compLogo(lg, 18), h('small', null, lg.name)) : null)(c.compId != null ? sel.comp(c.compId) : null), c.city ? h('small', null, c.city) : null, c.stadium?.name || c.stadium ? h('small', null, c.stadium?.name || c.stadium) : null),
      h('span', { class: 'ib-card__o' }, h('small', null, 'Kulüp sayfası'), icon('right', { size: 16 }))); }
  return null;
}
/** Thumbnail for a news item: the players and clubs it mentions. */
function newsArt(n, big) {
  const cl = (n.clubIds || []).map((id) => sel.club(id)).filter(Boolean).slice(0, 2);
  const pl = (n.playerIds || []).map((id) => sel.player(id)).filter(Boolean).slice(0, 1);
  if (!cl.length && !pl.length) return null;
  const sz = big ? 72 : 44;
  return h('div', { class: ['nw-art', big && 'nw-art--big'] }, pl.length ? face(pl[0], undefined, sz) : null,
    cl.length === 2 && n.kind === 'match' ? [crest(cl[0], sz), h('span', { class: 'nw-art__v' }, '–'), crest(cl[1], sz)] : cl.map((c) => crest(c, pl.length ? Math.round(sz * 0.6) : sz)));
}

// ------------------------------------------------------------------ inbox (#/gelen, #/gelen/:id)
/** Letter grade tone: A/B good, C middling, D and below poor. Text keeps the letter, so colour is never the only signal. */
const gradeTone = (g) => { const x = String(g ?? '').trim().toUpperCase()[0]; return x === 'A' || x === 'B' ? 'acc' : x === 'C' ? 'warn' : x ? 'neg' : 'mu'; };
const grade = (g) => (g == null || g === '' ? null : h('span', { class: ['fp-gr', `fp-gr--${gradeTone(g)}`], 'aria-label': `Not: ${g}` }, String(g)));
const REVIEW_KEY = { club: 'Kulüp hedefleri', goals: 'Kulüp hedefleri', objectives: 'Kulüp hedefleri', match: 'Maç', matches: 'Maç', results: 'Maç', transfer: 'Transfer', transfers: 'Transfer', tactic: 'Taktik', tactics: 'Taktik', squad: 'Kadro', dressing: 'Kadro' };
/**
 * Board / supporter assessment, built only from what the mail carries: m.review (or m.assessment)
 * { overall:{grade,text}|string, grade?, items:[{k|label, grade, text}], good:[string], bad:[string] }.
 * Returns null when the mail has none of it; the plain body is shown instead.
 */
function reviewBlock(m) {
  const rv = m.review || m.assessment || m.data?.review; if (!rv || typeof rv !== 'object') return null;
  const L = mailLinks(m);
  const ov = typeof rv.overall === 'string' ? { text: rv.overall, grade: rv.grade } : rv.overall || (rv.summary ? { text: rv.summary, grade: rv.grade } : null);
  const items = (Array.isArray(rv.items) ? rv.items : []).filter((x) => x && (x.text || x.grade != null));
  const good = (rv.good || rv.highlights || []).filter(Boolean), bad = (rv.bad || rv.criticism || rv.criticisms || []).filter(Boolean);
  if (!ov?.text && !items.length && !good.length && !bad.length) return null;
  const pts = (arr, kind) => h('ul', { class: ['fp-pts', `fp-pts--${kind}`], role: 'list' }, arr.map((x) => h('li', null, h('i', { 'aria-hidden': 'true' }, kind === 'good' ? '+' : '−'), h('span', null, linkify(typeof x === 'string' ? x : x.text, L)))));
  return h('div', { class: 'fp-rv' },
    ov?.text ? h('div', { class: ['fp-rv__band', `fp-rv__band--${gradeTone(ov.grade)}`] }, h('h3', null, 'Genel geri bildirim'), h('p', null, grade(ov.grade), h('span', null, linkify(ov.text, L)))) : null,
    items.length || good.length || bad.length ? h('div', { class: 'fp-rv__cols' },
      items.length ? h('section', { class: 'fp-rv__sum', 'aria-label': 'Özet' }, h('h3', null, 'Özet'), h('ul', { role: 'list' }, items.map((x) => h('li', null,
        h('b', null, grade(x.grade), REVIEW_KEY[x.k || x.key] || x.label || x.k || ''), x.text ? h('p', null, linkify(x.text, L)) : null)))) : null,
      good.length || bad.length ? h('section', { class: 'fp-rv__hl', 'aria-label': 'Öne çıkanlar ve eleştiriler' }, h('h3', null, 'Öne çıkanlar ve eleştiriler'),
        good.length ? [h('h4', null, 'Öne çıkanlar'), pts(good, 'good')] : null, bad.length ? [h('h4', null, 'Eleştiriler'), pts(bad, 'bad')] : null) : null) : null);
}
/**
 * Training report: best and worst performers with faces, only when the mail carries them:
 * m.training (or m.report) { avg?, best:[{pid|playerId, r|rating}], worst:[…] }.
 */
function trainingBlock(m) {
  const tr = m.training || m.report; if (!tr || typeof tr !== 'object') return null;
  const pick = (arr) => (Array.isArray(arr) ? arr : []).map((x) => ({ p: sel.player(x.pid ?? x.playerId ?? x.id), r: x.r ?? x.rating })).filter((x) => x.p);
  const best = pick(tr.best), worst = pick(tr.worst);
  if (!best.length && !worst.length) return null;
  const list = (title, arr, tone) => h('section', { class: ['fp-tr__l', `is-${tone}`], 'aria-label': title }, h('h3', null, title),
    h('ul', { role: 'list' }, arr.map(({ p, r }) => h('li', null, face(p, undefined, 40),
      h('span', { class: 'fp-tr__t' }, h('a', { href: `#/oyuncu/${p.id}`, class: 'ell' }, p.name), h('small', null, `${p.age ? `${p.age} yaş, ` : ''}${(p.pos || []).map((q) => POS[q]?.[1] || q)[0] || ''}`)),
      r != null ? h('b', { class: ['fp-tr__r', 'num', `is-${tone}`] }, typeof r === 'number' ? fmt.dec(r, 1) : r) : null))));
  return h('div', { class: 'fp-tr' }, tr.avg != null ? h('p', { class: 'fp-tr__avg' }, 'Ortalama antrenman puanı ', h('b', { class: 'num' }, typeof tr.avg === 'number' ? fmt.dec(tr.avg, 1) : tr.avg)) : null,
    h('div', { class: 'fp-tr__cols' }, best.length ? list('En iyi performans gösterenler', best, 'good') : null, worst.length ? list('En kötü performans gösterenler', worst, 'bad') : null));
}
function inbox(params) {
  const mails = sel.inbox();
  const { chips, shown } = mailFilter(mails);
  let cur = params.id ? mails.find((m) => String(m.id) === params.id) : null;
  // wide screens have room for the reader: open the newest unread (else newest) message instead of a blank pane
  if (!cur && !params.id && shown.length && globalThis.matchMedia?.('(min-width: 761px)').matches) cur = shown.find((m) => !m.read) || shown[0];
  if (cur && !cur.read) setTimeout(() => act.markRead(cur.id));
  const list = h('nav', { class: 'fp-ib__list', 'aria-label': 'Mesaj listesi' }, mails.length ? chips : null,
    shown.length ? h('ul', { class: 'fp-ml fp-scroll', role: 'list', 'data-keep-scroll': 'inbox' }, mailRows(shown, cur)) : empty('mail', mails.length ? 'Bu filtrede mesaj yok' : 'Gelen kutusu boş', mails.length ? 'Başka bir filtre seç.' : 'Yönetim, ekip ve menajerlerden gelen mesajlar burada toplanır.'));
  let reader;
  if (cur) {
    const L = mailLinks(cur); const rich = [reviewBlock(cur), trainingBlock(cur)].filter(Boolean);
    reader = h('article', { class: 'fp-rd', 'aria-label': cur.subject },
      h('header', { class: 'fp-rd__h' }, h('a', { class: 'fp-rd__back k-link', href: '#/gelen' }, icon('left', { size: 14 }), 'Mesajlar'),
        mailArt(cur, 44), h('div', { class: 'fp-rd__ht' }, h('small', null, linkify(`${cur.from || 'Kulüp'}${cur.role ? `, ${cur.role}` : ''}`, L)), h('h1', null, linkify(cur.subject, L))),
        h('div', { class: 'fp-rd__hm' }, catTag(cur), h('small', { class: 'num' }, fmt.long(cur.date)))),
      // the shared card carries negative margins meant for the old reader's padding; here it sits flush
      h('div', { class: 'fp-rd__b' }, (() => { const c = mailCard(cur); if (c) c.style.margin = '0'; return c; })(),
        h('div', { class: 'fp-rd__p t-prose' }, String(cur.body || '').split(/\n{2,}/).filter((x) => x.trim()).map((para) => h('p', { class: 'ib-p' }, linkify(para, L)))),
        rich, mailActions(cur)));
  } else reader = h('div', { class: 'fp-rd fp-rd--empty' }, empty('mail', mails.length ? 'Bir mesaj seç' : 'Gelen kutusu boş', mails.length ? 'Soldaki listeden bir mesaj açabilirsin. Önemli mesajlar Devam düğmesini durdurur, diğerleri durdurmaz.' : 'Yönetim, ekip ve menajerlerden gelen mesajlar burada toplanır.'));
  return h('div', null, pageHead({ title: 'Gelen kutusu', sub: `${sel.unread()} okunmamış`, actions: btn('Tümünü okundu say', { kind: 'ghost', size: 's', onClick: () => act.markAllRead() }) }),
    h('div', { class: ['fp-ib', cur && 'has-cur'] }, list, reader));
}
function mailActions(m) {
  const acts = [];
  const oid = m.offerId ?? m.refs?.offerId;
  const tr = (fn) => import('./transfer.js').then((x) => x[fn]).catch(() => null);
  if (oid != null && m.kind === 'contractTalk') {
    // blocking contract talks: open the desk from here; Devam waits until this ends
    const d = act.dealState?.(oid);
    if (d && d.open) acts.push(btn('Görüşmeye başla', { kind: 'pri', icon: 'pen', attrs: { 'data-test': 'open-deal' }, onClick: () => tr('openDeal').then((f) => f && f(oid)) }), btn('Oyuncu profili', { kind: 'ghost', href: `#/oyuncu/${d.pid}` }));
    else if (d) acts.push(tag(d.stage === 'done' ? 'Transfer tamamlandı' : d.stage === 'waiting' ? `Anlaşma tamam, ${d.completeOn || 'dönem açılınca'} katılacak` : 'Görüşme kapandı', d.stage === 'done' || d.stage === 'waiting' ? 'acc' : 'mu'), ...(d.stage !== 'done' && d.stage !== 'waiting' && d.reason ? [h('p', { class: 'ib-p' }, h('b', null, 'Neden: '), d.reason)] : []));
  } else if (oid != null) {
    const o = sel.offers().find((x) => x.id === oid);
    if (o && o.kind === 'in' && o.status === 'open') acts.push(btn('Teklifi kabul et', { kind: 'pri', onClick: () => act.respondOffer(o.id, 'accept') }), btn('Pazarlık et', { kind: 'sec', onClick: () => tr('openIncoming').then((f) => (f ? f(o.id) : (location.hash = '#/transfer/teklifler'))) }), btn('Reddet', { kind: 'ghost', onClick: () => act.respondOffer(o.id, 'reject') }));
    else if (o && o.kind === 'out' && o.status === 'countered') acts.push(btn('Görüşmeye dön', { kind: 'pri', onClick: () => tr('openBid').then((f) => f && f(o.pid, { offerId: o.id })) }));
    else if (o && o.kind === 'out' && o.status === 'accepted' && ['agreed', 'terms', 'medical'].includes(o.stage)) acts.push(btn('Sözleşme görüşmesi', { kind: 'pri', onClick: () => tr('openDeal').then((f) => f && f(o.id)) }));
    else if (o) acts.push(tag(o.status === 'accepted' ? 'Kabul edildi' : o.status === 'rejected' ? 'Reddedildi' : o.status === 'expired' ? 'Süresi doldu' : 'Yanıtlandı', 'mu'));
  }
  const jid = m.refs?.jobOfferId;
  if (jid != null) {
    const o = sel.jobOffer?.(jid);
    if (o && o.status === 'open') acts.push(btn('Sözleşmeyi görüş', { kind: 'pri', icon: 'check', onClick: () => acceptJob(o) }), btn('Kulübü incele', { kind: 'sec', href: `#/kulupler/${o.clubId}` }), btn('Reddet', { kind: 'ghost', onClick: () => rejectJob(o) }));
    else if (o) acts.push(tag(o.status === 'accepted' ? 'Kabul edildi' : o.status === 'rejected' ? 'Reddedildi' : 'Süresi doldu', 'mu'));
  }
  if (m.link) acts.push(btn('İlgili ekrana git', { kind: 'ghost', iconRight: 'next', href: m.link }));
  return acts.length ? h('div', { class: 'ib-acts' }, acts) : null;
}

// ------------------------------------------------------------------ news + fans
const NEWS_TABS = [{ v: 'all', l: 'Tümü' }, { v: 'mine', l: 'Kulübüm' }, { v: 'match', l: 'Maçlar' }, { v: 'transfer', l: 'Transfer' }, { v: 'job', l: 'Hocalar' }];
const NEWS_KIND_X = { ...NEWS_KIND, award: 'Ödül', record: 'Rekor', job: 'Teknik direktörler', jobRumour: 'Söylenti', jobVacancy: 'Teknik direktörler', jobOffer: 'Teknik direktörler', rumour: 'Söylenti', season: 'Sezon', derby: 'Derbi', stadium: 'Stadyum', facility: 'Tesisler', career: 'Kariyer' };
/** Our club in the story: the engine's flag when it sets one, else our club among the tagged clubs. */
const newsMine = (n) => !!(n.mine || (n.clubIds || []).includes(sel.me().club?.id));
const newsIn = (n, tab) => (tab === 'mine' ? newsMine(n) : tab === 'match' ? n.kind === 'match' || n.kind === 'derby' : tab === 'transfer' ? n.kind === 'transfer' || n.kind === 'rumour' : tab === 'job' ? /^job/.test(n.kind || '') : true);
/** Lead story picture: the club's own colours behind its crest; a match splits the plate between both sides; a player stands in front of his club. */
function leadPlate(n) {
  const cl = (n.clubIds || []).map((id) => sel.club(id)).filter(Boolean).slice(0, 2);
  const pl = (n.playerIds || []).map((id) => sel.player(id)).filter(Boolean)[0];
  if (!cl.length && !pl) return null;
  const side = (c, kids) => h('div', { class: 'nw-plate__s', style: clubVars(c) }, kids);
  if (cl.length === 2 && (n.kind === 'match' || n.kind === 'derby')) return h('div', { class: 'nw-plate nw-plate--vs', 'aria-hidden': 'true' }, side(cl[0], crest(cl[0], 92)), side(cl[1], crest(cl[1], 92)));
  const c = cl[0] || pl?.club;
  if (pl) return h('div', { class: 'nw-plate nw-plate--pl', 'aria-hidden': 'true' }, side(c, [face(pl, undefined, 132), c ? h('span', { class: 'nw-plate__cr' }, crest(c, 44)) : null]));
  return h('div', { class: 'nw-plate', 'aria-hidden': 'true' }, side(c, crest(c, 112)));
}
const newsKicker = (n, withDate, mineTag) => h('p', { class: 'nw-kick' }, h('b', null, NEWS_KIND_X[n.kind] || 'Gündem'), withDate ? h('span', { class: 'num' }, fmt.long(n.date)) : null, mineTag && newsMine(n) ? h('span', { class: 'nw-mine' }, 'Kulübüm') : null);
const reportLink = (n) => (n.fixtureId && sel.fixture(n.fixtureId)?.events ? h('a', { class: 'k-link', href: `#/mac/${n.fixtureId}/sonuc` }, 'Maç raporu', icon('right', { size: 14 })) : null);
function news(params, ctx) {
  const tab = NEWS_TABS.some((t) => t.v === ctx.query?.t) ? ctx.query.t : ui.newsTab;
  const items = sel.news().filter((n) => newsIn(n, tab));
  const fans = fanFeed();
  // lead: the newest day's story about our club if there is one, otherwise the newest story
  const li = Math.max(0, items.findIndex((n, i) => n.date === items[0]?.date && newsMine(n) && i < 12));
  const lead = items[li]; const rest = items.filter((_, i) => i !== li);
  const limit = ui.newsN || 30; const shown = rest.slice(0, limit);
  let lastDay = null; const rows = [];
  for (const n of shown) {
    if (n.date !== lastDay) { lastDay = n.date; rows.push(h('h3', { class: 'nw-day num' }, n.date === sel.date() ? 'Bugün' : fmt.long(n.date))); }
    const L = { players: n.playerIds, clubs: n.clubIds }; const art = newsArt(n, false);
    rows.push(h('article', { class: ['nw-item', art && 'has-art'] }, art, h('div', { class: 'nw-item__b' }, newsKicker(n, false, tab !== 'mine'),
      h('h2', null, linkify(n.title, L)), h('p', { class: 't-prose' }, linkify(n.body, L)), reportLink(n))));
  }
  const LL = lead ? { players: lead.playerIds, clubs: lead.clubIds } : null; const plate = lead ? leadPlate(lead) : null;
  return h('div', null, pageHead({ title: 'Haberler', sub: 'Lig, transfer ve kulüp gündemi' }),
    h('div', { class: 'nw' },
      h('div', { class: 'nw-main' }, h('div', { class: 'nw-filt' }, seg(NEWS_TABS, tab, (v) => { ui.newsTab = v; ui.newsN = 30; go(`#/haberler?t=${v}`); }, { label: 'Haber filtresi' })),
        lead ? h('article', { class: ['nw-lead', plate && 'has-plate'], 'aria-label': 'Manşet' }, plate,
          h('div', { class: 'nw-lead__b' }, newsKicker(lead, true), h('h2', null, linkify(lead.title, LL)), h('p', { class: 'nw-lead__sf' }, linkify(lead.body, LL)), reportLink(lead))) : null,
        rows.length ? h('div', { class: 'nw-list' }, rows) : null,
        rest.length > limit ? h('div', { class: 'nw-more' }, btn(`Daha eski haberler (${rest.length - limit})`, { kind: 'ghost', icon: 'down', onClick: () => { ui.newsN = limit + 30; refresh(); } })) : null,
        !items.length ? empty('news', tab === 'all' ? 'Haber yok' : 'Bu başlıkta haber yok', tab === 'all' ? 'Maçlar oynandıkça ve transferler yapıldıkça gündem dolacak.' : 'Başka bir başlık seç ya da günleri ilerlet.') : null),
      h('aside', { class: 'nw-fans', 'aria-label': 'Taraftar akışı' }, h('h2', { class: 't-h' }, 'Tribünden'), h('p', { class: 't-xs' }, 'Taraftarların ne düşündüğü maç sonuçları ve kararlarınla değişir.'),
        fans.length ? h('ul', { class: 'hm-fans' }, fans.slice(0, 20).map((p) => fanPost(p, { full: true }))) : empty('heart', 'Tribün sessiz', 'İlk maçtan sonra taraftarlar konuşmaya başlar.'))));
}

// ------------------------------------------------------------------ calendar
/** Takvim: the month view (src/ui/calendar.js); a future day offers "Bu güne git", a match day "Maça git". */
function calendar() {
  const today = sel.date();
  const nx = sel.me().club ? sel.nextFixture() : null;
  return h('div', null, pageHead({ title: 'Takvim', sub: `Bugün ${fmt.long(today)}`, actions: [
    btn('1 gün', { kind: 'ghost', size: 's', icon: 'next', onClick: () => requestAdvance('day') }),
    btn('Sonraki olay', { kind: 'ghost', size: 's', icon: 'flag', onClick: () => requestAdvance('event') }),
    nx && nx.date > today ? btn('Maça git', { kind: 'sec', size: 's', icon: 'whistle', onClick: () => requestAdvance('match') }) : null].filter(Boolean) }),
    monthCalendar({ month: ui.calMonth || undefined }));
}

register({ id: 'home', path: 'merkez', section: 'home', title: 'Genel bakış', render: home });
register({ id: 'inbox', path: 'gelen', section: 'home', title: 'Gelen kutusu', render: inbox, scrollGroup: 'inbox' });
register({ id: 'mail', path: 'gelen/:id', section: 'home', title: 'Gelen kutusu', render: inbox, scrollGroup: 'inbox' });
register({ id: 'news', path: 'haberler', section: 'home', title: 'Haberler', render: news });
register({ id: 'calendar', path: 'takvim', section: 'home', title: 'Takvim', render: calendar });

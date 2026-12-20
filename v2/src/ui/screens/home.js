// Merkez: home portal, inbox, news + fan feed, calendar.
import { h, icon, btn, panel, pageHead, crest, face, formRow, meter10, tag, empty, ovr, posChip, seg, clubVars } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, addDays, styleOf, expText, teamMood, clubShort } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, go } from '../router.js';
import { linkify } from '../ds/linkify.js';
import { catalogue } from './training-data.js';
import { jobHub, isJobless, acceptOffer as acceptJob, rejectOffer as rejectJob } from './jobs.js';

const ui = { newsTab: 'all', calMonth: null };
export const oppOf = (f) => { const me = sel.me().club.id; return sel.club(f.home === me ? f.away : f.home); };
export const isHome = (f) => f.home === sel.me().club.id;
export const compName = (f) => sel.comp(f.compId)?.name || '';
export const roundName = (f) => { const c = sel.comp(f.compId); if (c.kind === 'league') return `${f.round}. hafta`; if (c.kind === 'cup') return c.rounds?.[f.round - 1] || `${f.round}. tur`; if (c.kind === 'continental') return `Lig aşaması ${f.round}. maç`; return 'Final'; };

/** Next-match stage block with the 14-day ribbon. */
/** Supporter posts (mock: sel.fans(); game port: sel.fanFeed() when offered). */
const fanFeed = () => { const x = sel.fanFeed ? sel.fanFeed() : sel.fans(); return Array.isArray(x) ? x : []; };
function nextMatchStage() {
  const me = sel.me(); const f = sel.nextFixture();
  if (!f) return panel('Sıradaki maç', { stage: true }, empty('calendar', 'Planlanmış maç yok', 'Sezon bitti ya da fikstür henüz çekilmedi.'));
  const home = sel.club(f.home), away = sel.club(f.away);
  const opp = oppOf(f); const today = sel.date();
  const tbl = sel.comp(f.compId).kind === 'league' ? sel.table(f.compId) : null;
  const posOf = (id) => { const i = tbl ? tbl.findIndex((r) => r.clubId === id) : -1; return i < 0 ? undefined : tbl[i].pos || i + 1; };
  const formOf = (id) => sel.form(id, 5).map((x) => x.r);
  const mgr = sel.person(opp.managerId);
  const days = fmt.diff(today, f.date);
  const side = (c, right) => h('div', { class: ['hm-pst__t', right && 'is-r', c.id === me.club.id && 'is-me'], style: { '--ci': clubVars(c)['--ci'] } }, crest(c, 78),
    h('a', { href: `#/kulupler/${c.id}`, class: 'hm-pst__n' }, c.name),
    h('span', { class: 'hm-pst__m' }, posOf(c.id) ? `${posOf(c.id)}. sırada, ${c.id === home.id ? 'iç sahada' : 'deplasmanda'}` : c.city), formOf(c.id).length ? formRow(formOf(c.id)) : null);
  const insight = `${compName(f)}, ${roundName(f)}. ${clubShort(opp)}: ${styleOf(mgr) || 'dengeli oyun'}, genelde ${opp.tactics?.formation || '4-4-2'}.`;
  return h('section', { class: 'hm-pst', 'aria-label': 'Sıradaki maç' },
    h('div', { class: 'hm-pst__stage grain' },
      h('div', { class: 'hm-pst__h', style: clubVars(home) }), h('div', { class: 'hm-pst__a', style: clubVars(away) }),
      side(home, false),
      h('div', { class: 'hm-pst__c' }, h('small', null, `${fmt.dayName(f.date)}`), h('b', { class: 'num' }, `${fmt.dayNum(f.date)} ${fmt.mon3(f.date)}`), h('span', null, `${home.stadium?.name || ''}`), h('em', { class: days <= 0 ? 'is-today' : '' }, days <= 0 ? 'Bugün' : fmt.rel(today, f.date))),
      side(away, true)),
    h('div', { class: 'hm-pst__bar' }, h('p', null, insight, ' ', h('span', { class: 'mu' }, `Teknik direktör ${mgr?.name || 'bilinmiyor'}.`)),
      h('div', { class: 'hm-pst__act' }, btn('Rakip raporu', { kind: 'sec', icon: 'scout', href: '#/taktik/rakip' }), btn('Taktik', { kind: 'sec', icon: 'tactic', href: '#/taktik' }), days <= 0 ? btn('Maç önü', { kind: 'pri', icon: 'whistle', href: `#/mac/${f.id}` }) : btn('Analiz', { kind: 'pri', icon: 'chart', href: '#/taktik/analiz' }))));
}

function onboardingPanel() {
  const ob = sel.onboarding();
  if (!ob || ob.done) return null;
  const steps = [['squad', 'Kadroyu tanı', 'Güç, kondisyon ve sözleşmeler', '#/kadro', 'squad'], ['tactics', 'Taktiği kur', 'Diziliş, roller, ilk 11', '#/taktik', 'tactic'], ['training', 'Antrenmanı planla', 'Haftalık program ve yük', '#/antrenman', 'train']];
  const n = steps.filter(([k]) => ob[k]).length;
  return panel('Sezona hazırlık', { sub: `${n}/3 tamam`, action: h('button', { type: 'button', class: 'k-link', onclick: () => act.skipOnboarding() }, 'Yardımcıma bırak') },
    h('ol', { class: 'hm-ob' }, steps.map(([k, t, d, href, ic]) => h('li', { class: ob[k] ? 'is-done' : '' }, h('a', { href }, h('span', { class: 'hm-ob__i' }, icon(ob[k] ? 'check' : ic, { size: 18 })), h('span', null, h('b', null, t), h('small', null, d)))))));
}

function inboxMini() {
  const mails = sel.inbox().slice(0, 5);
  return panel('Gelen kutusu', { flush: true, action: h('a', { class: 'k-link', href: '#/gelen' }, 'Tümü', icon('right', { size: 14 })) },
    mails.length ? h('ul', { class: 'hm-mail' }, mails.map((m) => h('li', { class: m.read ? '' : 'is-new' }, h('a', { href: `#/gelen/${m.id}` },
      h('span', { class: 'hm-mail__dot', 'aria-label': m.read ? null : 'Okunmamış' }), h('span', { class: 'ell' }, h('small', null, `${m.from}, ${m.role || ''}`), h('b', { class: 'ell' }, m.subject)),
      m.important && !m.read ? tag('Yanıt bekliyor', 'warn') : h('span', { class: 't-xs' }, fmt.dm(m.date))))))
      : empty('mail', 'Gelen kutusu boş', 'Yeni mesajlar burada görünür.'));
}
function newsMini() {
  const n = sel.news().slice(0, 4);
  if (!n.length) return panel('Haberler', {}, empty('news', 'Henüz haber yok', 'Sezon başladığında maç ve transfer haberleri burada.'));
  const [lead, ...rest] = n;
  return panel('Haberler', { action: h('a', { class: 'k-link', href: '#/haberler' }, 'Tümü', icon('right', { size: 14 })) },
    h('article', { class: 'hm-lead' }, h('h3', { class: 't-d3' }, lead.title), h('p', { class: 't-prose' }, lead.body), h('small', { class: 't-xs' }, fmt.long(lead.date))),
    rest.length ? h('ul', { class: 'hm-heads' }, rest.map((x) => h('li', null, h('a', { href: '#/haberler' }, x.title), h('small', { class: 't-xs' }, fmt.dm(x.date))))) : null);
}
function tableMini() {
  const me = sel.me(); const comp = me.comp; const t = sel.table(comp.id);
  const i = t.findIndex((r) => r.clubId === me.club.id);
  const played = t.some((r) => r.p > 0);
  const rows = played ? t.slice(0, 4).concat(i > 6 ? t.slice(Math.max(4, i - 1), i + 2) : t.slice(4, 7)) : t.slice(0, 8);
  const next = sel.nextFixture(); const nextOpp = next ? oppOf(next).id : null;
  return panel(comp.name, { flush: true, action: h('a', { class: 'k-link', href: '#/maclar/lig' }, 'Tablo', icon('right', { size: 14 })) },
    table({ id: 'home-table', dense: true, rows, rowClass: (r) => (r.clubId === me.club.id ? 'is-own' : r.clubId === nextOpp ? 'is-next' : ''), onRow: (r) => go(`#/kulupler/${r.clubId}`),
      cols: [{ k: 'pos', l: '#', num: true, w: '30px', cell: (r, i) => r.pos || (i ?? 0) + 1 }, { k: 'club', l: 'Takım', cell: (r) => h('span', { class: 'k-cellname' }, crest(r.club, 18), h('b', null, clubShort(r.club))) },
        { k: 'p', l: 'O', num: true, cell: (r) => r.p }, { k: 'av', l: 'Av', num: true, cell: (r) => fmt.signed(r.gf - r.ga) }, { k: 'pts', l: 'P', num: true, cell: (r) => h('b', null, r.pts) }] }));
}
function pulse() {
  const c = sel.me().club;
  const row = (l, v, word, href) => h('a', { class: 'hm-pulse__r', href }, h('span', null, l), h('b', { class: 'num' }, v), meter10(v, { label: l }), h('small', null, word));
  const w = (v) => (v >= 75 ? 'Çok iyi' : v >= 60 ? 'İyi' : v >= 45 ? 'Normal' : v >= 30 ? 'Gergin' : 'Kritik');
  const tm = teamMood(c, sel.squad(), sel.season());
  return panel('Kulüp nabzı', {}, h('div', { class: 'hm-pulse' }, row('Yönetim güveni', Math.round(c.board.confidence), w(c.board.confidence), '#/kulup'), row('Taraftar', c.fans.mood, w(c.fans.mood), '#/kulup'), row('Takım morali', tm.morale, w(tm.morale), '#/kadro/dinamik'), row('Takım uyumu', tm.harmony, w(tm.harmony), '#/kadro/dinamik')));
}
/** "Bu hafta": seven day rows, each with its three session slots (Sabah, Öğleden sonra, Ek), the day's load and match days. */
function trainingMini() {
  const t = sel.training(); const S = catalogue(t); const today = sel.date(); const me = sel.me().club;
  const d0 = new Date(`${today}T12:00:00Z`); const mon = addDays(today, -((d0.getUTCDay() + 6) % 7));
  const dates = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(mon, i));
  const fx = sel.fixtures({ clubId: me.id, from: dates[0], to: dates[6] });
  const DAY = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']; const SLOT = ['Sabah', 'Öğleden sonra', 'Ek seans'];
  const mult = { low: 0.75, normal: 1, high: 1.3 }[t.intensity] || 1;
  const empty0 = (sid, i) => !sid || (i > 0 && sid === 'rest');
  const rows = dates.map((d, i) => {
    const m = fx.find((f) => f.date === d); const ss = (t.week[i] || []).slice(0, 3); while (ss.length < 3) ss.push(null);
    const load = m ? 4 : ss.reduce((a, k, j) => a + (empty0(k, j) ? 0 : (S[k]?.load || 0)), 0) * mult;
    const lw = m ? 'Maç' : load > 4 ? 'Riskli' : load >= 3 ? 'Ağır' : load >= 2 ? 'Orta' : load > 0 ? 'Hafif' : 'Dinlenme';
    return h('li', { class: ['hm-wk__d', d === today && 'is-today', m && 'is-match', d < today && 'is-past'] },
      h('span', { class: 'hm-wk__n' }, h('b', { class: 'num' }, fmt.dayNum(d)), h('small', null, d === today ? 'Bugün' : DAY[i])),
      m ? h('a', { class: 'hm-wk__m', href: m.result ? `#/mac/${m.id}/sonuc` : d === today ? `#/mac/${m.id}` : '#/taktik/rakip' }, crest(oppOf(m), 22), h('b', { class: 'ell' }, `${clubShort(oppOf(m))} (${isHome(m) ? 'İ' : 'D'})`), h('small', null, compName(m)))
        : h('span', { class: 'hm-wk__ss' }, ss.map((k, j) => (empty0(k, j)
          ? h('i', { class: 'hm-wk__s is-empty', 'data-tip': `${SLOT[j]}: boş` }, h('small', null, SLOT[j]))
          : h('i', { class: ['hm-wk__s', `is-${S[k]?.cat || 'x'}`], 'data-tip': `${SLOT[j]}: ${S[k]?.n || k}` }, h('small', null, SLOT[j]), h('span', { class: 'ell' }, S[k]?.n || k))))),
      h('span', { class: ['hm-wk__l', `is-${m ? 'match' : load > 4 ? 'neg' : load >= 3 ? 'warn' : 'ok'}`], 'aria-label': `Günün yükü: ${lw}` }, h('i', { style: { '--l': `${Math.min(100, (load / 5) * 100)}%` } }), h('small', null, lw)));
  });
  return panel('Bu hafta', { sub: `${fmt.dm(dates[0])}–${fmt.dm(dates[6])}`, cls: 'hm-wk-pn', action: h('a', { class: 'k-link', href: '#/antrenman' }, 'Antrenman', icon('right', { size: 14 })) },
    h('div', { class: 'hm-wk__key', 'aria-hidden': 'true' }, h('span', null), ...['Sabah', 'Öğleden sonra', 'Ek seans'].map((x) => h('small', null, x)), h('small', null, 'Yük')),
    h('ol', { class: 'hm-wk' }, rows));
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
  const f = fanFeed().slice(0, 4);
  if (!f.length) return null;
  return panel('Tribünden', { action: h('a', { class: 'k-link', href: '#/haberler?t=fans' }, 'Akış', icon('right', { size: 14 })) }, h('ul', { class: 'hm-fans' }, f.map((p) => fanPost(p))));
}
function resultsMini() {
  const res = sel.form(sel.me().club.id, 4);
  if (!res.length) return null;
  return panel('Son sonuçlar', { flush: true, action: h('a', { class: 'k-link', href: '#/maclar' }, 'Fikstür', icon('right', { size: 14 })) },
    h('ul', { class: 'hm-res' }, res.slice().reverse().map(({ f, r }) => { const o = oppOf(f); const us = isHome(f) ? 0 : 1;
      return h('li', null, h('a', { href: `#/mac/${f.id}/sonuc` }, h('span', { class: `k-form` }, h('i', { class: `k-form--${r}` }, r)), crest(o, 20), h('span', { class: 'ell grow' }, o.name, h('small', { class: 't-xs' }, ` ${isHome(f) ? '(İ)' : '(D)'}`)), h('b', { class: 'num' }, `${f.result[us]}–${f.result[1 - us]}`))); })));
}
function topPerformers() {
  const sq = sel.squad().filter((p) => p.stats.apps > 0).sort((a, b) => b.stats.avgR - a.stats.avgR).slice(0, 5);
  if (!sq.length) return null;
  return panel('Formda oyuncular', { flush: true },
    table({ id: 'home-perf', dense: true, rows: sq, onRow: (p) => go(`#/oyuncu/${p.id}`),
      cols: [{ k: 'n', l: 'Oyuncu', cell: (p) => h('span', { class: 'k-cellname' }, posChip(p.pos[0]), h('b', null, p.short)) }, { k: 'a', l: 'Maç', num: true, cell: (p) => p.stats.apps }, { k: 'g', l: 'Gol', num: true, cell: (p) => p.stats.g }, { k: 'r', l: 'Ort.', num: true, cell: (p) => h('b', null, p.stats.avgR.toFixed(2)) }] }));
}

function home() {
  if (!sel.me().club && isJobless()) return jobHub();
  const me = sel.me(); const fin = sel.finance();
  return h('div', { class: 'hm' },
    pageHead({ title: me.club.name, sub: `${me.comp.name}, beklenti: ${expText(me.club.board.expectation).toLocaleLowerCase('tr')}`, kpis: [{ l: 'Transfer bütçesi', v: fmt.money(fin.transferBudget) }, { l: 'Maaşlar', v: fmt.money(fin.wages), sub: `/ ${fmt.money(fin.wageBudget)} hf` }, { l: 'Kasa', v: fmt.money(fin.balance), tone: fin.balance < 0 ? 'neg' : '' }] }),
    h('div', { class: 'hm-grid' },
      h('div', { class: 'hm-main' }, nextMatchStage(), onboardingPanel(), trainingMini(), h('div', { class: 'hm-two' }, inboxMini(), newsMini()), resultsMini(), topPerformers()),
      h('div', { class: 'hm-rail' }, tableMini(), pulse(), fanMini())));
}

// ------------------------------------------------------------------ inbox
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
      h('span', { class: 'ib-card__t' }, h('b', null, c.name), c.city ? h('small', null, c.city) : null, c.stadium?.name || c.stadium ? h('small', null, c.stadium?.name || c.stadium) : null),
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
function inbox(params) {
  const mails = sel.inbox();
  const cur = params.id ? mails.find((m) => String(m.id) === params.id) : null;
  if (cur && !cur.read) setTimeout(() => act.markRead(cur.id));
  const list = h('ul', { class: 'ib-list', role: 'list' }, mails.map((m) => h('li', { class: [!m.read && 'is-new', cur && cur.id === m.id && 'is-on'] },
    h('a', { href: `#/gelen/${m.id}`, class: 'ib-row' }, mailArt(m), h('span', { class: 'ell' }, h('small', { class: 'ell' }, `${m.from}`), h('b', { class: 'ell' }, m.subject)), h('span', { class: 'ib-list__d' }, m.important && !m.read ? tag('Yanıt', 'warn') : fmt.dm(m.date))))));
  const reader = cur ? h('article', { class: 'ib-read' },
    mailCard(cur),
    h('header', null, h('p', { class: 't-s' }, `${cur.from}${cur.role ? `, ${cur.role}` : ''}, ${fmt.long(cur.date)}`), h('h1', { class: 't-d3' }, cur.subject)),
    h('div', { class: 't-prose' }, String(cur.body || '').split(/\n{2,}/).map((para) => h('p', { class: 'ib-p' }, linkify(para, { players: [cur.refs?.playerId, cur.refs?.reportPid].filter((x) => x != null), clubs: [cur.refs?.clubId].filter((x) => x != null) })))),
    mailActions(cur)) : h('div', { class: 'ib-read' }, empty('mail', mails.length ? 'Bir mesaj seç' : 'Gelen kutusu boş', mails.length ? 'Soldaki listeden bir mesaj açabilirsin. Önemli mesajlar Devam düğmesini durdurur, diğerleri durdurmaz.' : 'Yönetim, ekip ve menajerlerden gelen mesajlar burada toplanır.'));
  return h('div', null, pageHead({ title: 'Gelen kutusu', sub: `${sel.unread()} okunmamış`, actions: btn('Tümünü okundu say', { kind: 'ghost', size: 's', onClick: () => act.markAllRead() }) }),
    h('div', { class: ['ib', cur && 'has-cur'] }, list, reader));
}
function mailActions(m) {
  const acts = [];
  if (m.offerId) {
    const o = sel.offers().find((x) => x.id === m.offerId);
    if (o && o.status === 'open') acts.push(btn('Teklifi kabul et', { kind: 'pri', onClick: () => act.respondOffer(o.id, 'accept') }), btn('Pazarlık et', { kind: 'sec', href: '#/transfer/teklifler' }), btn('Reddet', { kind: 'ghost', onClick: () => act.respondOffer(o.id, 'reject') }));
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
function news(params, ctx) {
  const tab = ctx.query?.t || ui.newsTab;
  const items = sel.news().filter((n) => (tab === 'mine' ? n.mine : true));
  const fans = fanFeed();
  return h('div', null, pageHead({ title: 'Haberler', sub: 'Lig, transfer ve kulüp gündemi' }),
    h('div', { class: 'nw' },
      h('div', { class: 'nw-main' }, seg([{ v: 'all', l: 'Tümü' }, { v: 'mine', l: 'Kulübüm' }], tab === 'fans' ? 'all' : tab, (v) => { ui.newsTab = v; go(`#/haberler?t=${v}`); }, { label: 'Haber filtresi' }),
        items.length ? h('div', { class: 'nw-list' }, items.map((n, i) => h('article', { class: ['nw-item', i === 0 && 'is-lead', (n.clubIds?.length || n.playerIds?.length) && 'has-art'] }, newsArt(n, i === 0), h('div', { class: 'nw-item__b' }, h('p', { class: 't-xs' }, `${fmt.long(n.date)}${n.kind === 'transfer' ? ', transfer' : n.kind === 'match' ? ', maç' : ''}`), h('h2', { class: i === 0 ? 't-d2' : 't-d3' }, linkify(n.title, { players: n.playerIds, clubs: n.clubIds })), h('p', { class: 't-prose' }, linkify(n.body, { players: n.playerIds, clubs: n.clubIds })),
          n.fixtureId && sel.fixture(n.fixtureId)?.events ? h('a', { class: 'k-link', href: `#/mac/${n.fixtureId}/sonuc` }, 'Maç raporu', icon('right', { size: 14 })) : null))))
          : empty('news', 'Haber yok', 'Maçlar oynandıkça ve transferler yapıldıkça gündem dolacak.')),
      h('aside', { class: 'nw-fans', 'aria-label': 'Taraftar akışı' }, h('h2', { class: 't-h' }, 'Tribünden'), h('p', { class: 't-xs' }, 'Taraftarların ne düşündüğü maç sonuçları ve kararlarınla değişir.'),
        fans.length ? h('ul', { class: 'hm-fans' }, fans.slice(0, 20).map((p) => fanPost(p, { full: true }))) : empty('heart', 'Tribün sessiz', 'İlk maçtan sonra taraftarlar konuşmaya başlar.'))));
}

// ------------------------------------------------------------------ calendar
function calendar() {
  const today = sel.date();
  const first = ui.calMonth || today.slice(0, 8) + '01';
  const start = addDays(first, -((new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const cal = sel.calendar(start, 42);
  const tr = sel.me().club ? sel.training?.() : null; const cat = catalogue(tr);
  const month = first.slice(5, 7);
  const shift = (n) => { const d = new Date(first + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); ui.calMonth = d.toISOString().slice(0, 10); go('#/takvim'); dispatchEvent(new HashChangeEvent('hashchange')); };
  return h('div', null, pageHead({ title: 'Takvim', sub: `${fmt.monthName(first)} ${first.slice(0, 4)}`, actions: [btn(null, { kind: 'ghost', icon: 'left', title: 'Önceki ay', onClick: () => shift(-1) }), btn('Bugün', { kind: 'ghost', size: 's', onClick: () => { ui.calMonth = null; dispatchEvent(new HashChangeEvent('hashchange')); } }), btn(null, { kind: 'ghost', icon: 'right', title: 'Sonraki ay', onClick: () => shift(1) })] }),
    h('div', { class: 'cal', role: 'grid', 'aria-label': 'Aylık takvim' }, ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((d) => h('div', { class: 'cal-h', role: 'columnheader' }, d)),
      cal.map((d) => { const m = d.items.find((x) => x.kind === 'match'); const o = d.items.filter((x) => x.kind !== 'match');
        // training: the weekly plan repeats, so upcoming non-match days show the planned sessions as category dots
        const wd = (new Date(d.date + 'T12:00:00Z').getUTCDay() + 6) % 7;
        const ss = !m && d.date >= today && tr?.week ? (tr.week[wd] || []).filter((k) => k && k !== 'rest' && cat[k]) : [];
        const opp = m ? oppOf(m.f) : null;
        return h('div', { role: 'gridcell', class: ['cal-d', d.date.slice(5, 7) !== month && 'is-out', d.date === today && 'is-today', d.date < today && 'is-past', m && 'has-m'] },
          h('span', { class: 'cal-n num' }, fmt.dayNum(d.date)),
          m ? h('a', { class: 'cal-m', href: m.f.result ? `#/mac/${m.f.id}/sonuc` : d.date === today ? `#/mac/${m.f.id}` : '#/taktik/rakip', 'data-tip': `${opp.name}, ${isHome(m.f) ? 'iç saha' : 'deplasman'}` },
            crest(opp, 30), h('span', { class: 'cal-m__t' }, h('b', null, (opp.abbr || clubShort(opp).slice(0, 3)).toLocaleUpperCase('tr')), h('small', null, m.f.result ? `${m.f.result[isHome(m.f) ? 0 : 1]}–${m.f.result[isHome(m.f) ? 1 : 0]}` : isHome(m.f) ? 'İç saha' : 'Deplasman'))) : null,
          ss.length ? h('span', { class: 'cal-tr', 'aria-label': `Antrenman: ${ss.map((k) => cat[k].n).join(', ')}` }, ss.map((k) => h('i', { class: `tn-c--${cat[k].cat}` }))) : null,
          o.map((x) => h('span', { class: 'cal-e' }, icon(x.kind === 'deadline' ? 'clock' : 'flag', { size: 12 }), x.label))); })));
}

register({ id: 'home', path: 'merkez', section: 'home', title: 'Genel bakış', render: home });
register({ id: 'inbox', path: 'gelen', section: 'home', title: 'Gelen kutusu', render: inbox });
register({ id: 'mail', path: 'gelen/:id', section: 'home', title: 'Gelen kutusu', render: inbox });
register({ id: 'news', path: 'haberler', section: 'home', title: 'Haberler', render: news });
register({ id: 'calendar', path: 'takvim', section: 'home', title: 'Takvim', render: calendar });

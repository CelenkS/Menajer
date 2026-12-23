// Merkez (v3 Kurmay): the manager's desk, inbox (list + reading pane, search, decisions first), news + fan feed, calendar.
// Desk and inbox styles: src/ui/css/kurmay.css (kx-*); news keeps fm-portal.css until it is rebuilt.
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

const NEWS_KIND = { match: 'Maç', transfer: 'Transfer', board: 'Yönetim', youth: 'Altyapı', staff: 'Teknik ekip', injury: 'Sakatlık', competition: 'Turnuva', general: 'Gündem', press: 'Basın', fans: 'Taraftar' };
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
// ------------------------------------------------------------------ Merkez (#/merkez), v3 "Kurmay"
// The manager's desk: what needs a decision first (to-do), the next match, the inbox head, the run of fixtures, and on the
// right the state of the club (table, squad availability, pulse, money). Every block links to the screen that acts on it.

/** A panel with a caps title, a muted line and a link on the right. */
const kpn = (title, o = {}, ...body) => h('section', { class: ['kx-pn', o.cls], 'aria-label': title },
  h('header', { class: 'kx-pn__h' }, h('h2', null, title), o.sub ? h('small', null, o.sub) : null, o.href || o.act ? h('span', { class: 'kx-pn__a' }, o.act || null, o.href ? h('a', { href: o.href }, o.link || 'Tümü', icon('right', { size: 12 })) : null) : null),
  h('div', { class: ['kx-pn__b', o.flush && 'kx-pn__b--0'] }, ...body));
/** W/D/L of a played fixture from our side. */
const resOf = (f) => { if (!f.result) return null; const us = isHome(f) ? 0 : 1; const a = f.result[us], b = f.result[1 - us]; return { a, b, r: a > b ? 'W' : a < b ? 'L' : 'D' }; };
const RES_TR = { W: 'G', D: 'B', L: 'M' };
const formPips = (rs) => h('span', { class: 'kx-form', 'aria-label': `Form: ${rs.map((r) => RES_TR[r]).join(' ')}` }, rs.map((r) => h('i', { class: `is-${r}` }, RES_TR[r])));
const ownForm = (n = 5) => { const me = sel.me().club.id; return sel.fixtures({ clubId: me }).filter((f) => f.result).slice(-n).map((f) => resOf(f).r); };
const inXI = () => new Set((sel.tactics()?.slots || []).map((s) => s.pid).filter((x) => x != null));
const monthsLeft = (until) => (until ? fmt.diff(sel.date(), until) / 30.4 : 99);

/** Things that need the manager, most urgent first. Each: [sev hi|md|lo, title, line, href]. */
function todo() {
  const out = []; const me = sel.me().club; const sq = sel.squad(); const xi = inXI();
  // decisions in the inbox (Devam stops on these)
  for (const m of sel.inbox().filter((x) => (x.important || x.stop || (x.actions || []).length) && !x.done && !x.read).slice(0, 4))
    out.push(['hi', m.subject, `${m.from || 'Kulüp'} · yanıt bekliyor`, `#/gelen/${m.id}`]);
  for (const o of sel.offers().filter((x) => x.kind === 'in' && x.status === 'open')) { const p = sel.player(o.pid); out.push(['hi', `${p?.name || 'Oyuncu'} için teklif`, `${sel.club(o.to)?.name || 'Bir kulüp'}: ${fmt.money(o.fee || 0)}`, '#/transfer/teklifler']); }
  if (sel.xiComplete && !sel.xiComplete()) out.push(['hi', 'İlk 11 eksik', 'Taktik ekranında boş mevki var', '#/taktik']);
  const out11 = sq.filter((p) => xi.has(p.id) && (p.inj || p.ban));
  if (out11.length) out.push(['hi', `İlk 11'de oynayamayacak ${out11.length} oyuncu`, out11.map((p) => `${p.short || p.name} (${p.inj ? 'sakat' : 'cezalı'})`).join(', '), '#/taktik']);
  const tired = sq.filter((p) => xi.has(p.id) && !p.inj && p.cond < 85);
  if (tired.length) out.push(['md', `${tired.length} ilk 11 oyuncusu yorgun`, tired.slice(0, 4).map((p) => `${p.short || p.name} %${Math.round(p.cond)}`).join(', '), '#/kadro']);
  const exp = sq.filter((p) => monthsLeft(p.until) <= 6 && p.ovr >= 60).sort((a, b) => b.ovr - a.ovr);
  if (exp.length) out.push(['md', `${exp.length} oyuncunun sözleşmesi 6 ay içinde bitiyor`, exp.slice(0, 3).map((p) => p.short || p.name).join(', '), '#/kadro?v=contract']);
  const sad = sq.filter((p) => p.morale < 40 || p.wantsAway);
  if (sad.length) out.push(['md', `${sad.length} oyuncu mutsuz`, sad.slice(0, 3).map((p) => p.short || p.name).join(', '), '#/kadro/dinamik']);
  const ob = sel.onboarding?.(); if (ob && !ob.done) { if (!ob.tactics) out.push(['lo', 'Taktiği kur', 'Kadroya göre oyun tarzı ve diziliş', '#/taktik/kur']); if (!ob.training) out.push(['lo', 'Antrenmanı planla', 'Haftalık program', '#/antrenman']); }
  const w = sel.window?.(); if (w && w.open && w.days != null && w.days <= 7) out.push(['md', `Transfer dönemi ${w.days} gün içinde kapanıyor`, 'Son gün listesine bak', '#/transfer/son-gun']);
  void me; return out;
}
function pTodo() {
  const t = todo();
  return kpn('Yapılacaklar', { sub: t.length ? `${t.length} konu` : 'Her şey yolunda', flush: true },
    t.length ? h('div', { class: 'kx-list' }, t.slice(0, 7).map(([sev, title, line, href]) => h('a', { class: 'kx-row', href }, h('i', { class: ['kx-sev', `kx-sev--${sev}`] }),
      h('span', { class: 'kx-row__t' }, h('b', null, title), h('small', null, line)), icon('right', { size: 14 }))))
      : h('p', { class: 'kx-pn__f', style: 'border:0' }, 'Bekleyen karar yok. Devam ile günleri ilerletebilirsin.'));
}
/** Next match: date block, the two sides, what we know about the opponent, the ways in. */
function pNextMatch() {
  const f = sel.nextFixture(); if (!f) return null;
  const me = sel.me().club; const opp = oppOf(f); const home = isHome(f); const today = sel.date(); const days = fmt.diff(today, f.date);
  const tbl = sel.comp(f.compId)?.kind === 'league' ? sel.table(f.compId) : null; const started = tbl && tbl.some((r) => r.p > 0);
  const pos = (id) => { if (!started) return null; const r = tbl.find((x) => x.clubId === id); return r ? r.pos || tbl.indexOf(r) + 1 : null; };
  const of = sel.form(opp.id, 5).map((x) => ({ G: 'W', B: 'D', M: 'L', W: 'W', D: 'D', L: 'L' }[x.r] || 'D'));
  const mgr = sel.person(opp.managerId);
  let fm = opp.tactics?.formation; if (!fm) { try { fm = sel.oppTactics?.(opp.id, f.id)?.formation; } catch { fm = null; } }
  const side = (c) => h('a', { href: `#/kulupler/${c.id}`, class: 'row', style: 'gap:8px;min-width:0' }, crest(c, 30), h('b', { class: 'ell' }, c.name), pos(c.id) ? h('small', { class: 'mu' }, `${pos(c.id)}.`) : null);
  const [L, R] = home ? [me, opp] : [opp, me];
  return h('section', { class: 'kx-next', 'aria-label': 'Sonraki maç' },
    h('div', { class: 'kx-next__d' }, h('span', null, fmt.day3(f.date)), h('b', null, String(+f.date.slice(8, 10))), h('span', null, fmt.dm(f.date).split(' ')[1] || '')),
    h('div', { class: 'kx-next__m' },
      h('div', { class: 'kx-next__meta' }, h('span', { class: 'row', style: 'gap:6px' }, sel.comp(f.compId) ? compLogo(sel.comp(f.compId), 16) : null, h('b', null, compName(f))), h('span', null, roundName(f)),
        h('span', null, days <= 0 ? 'Bugün' : days === 1 ? 'Yarın' : `${days} gün sonra`), h('span', null, home ? 'İç saha' : 'Deplasman')),
      h('div', { class: 'kx-next__vs' }, side(L), h('em', null, 'karşı'), side(R)),
      h('div', { class: 'kx-next__meta' }, h('span', null, 'Rakip formu ', of.length ? formPips(of) : h('b', null, 'maç yok')), fm ? h('span', null, 'Beklenen diziliş ', h('b', null, fm)) : null,
        h('span', null, 'Teknik direktör ', h('b', null, mgr?.name || 'Bilinmiyor')))),
    h('div', { class: 'kx-next__a' },
      days <= 0 ? btn('Maç önü', { kind: 'pri', icon: 'whistle', href: `#/mac/${f.id}` }) : btn('Maç gününe git', { kind: 'pri', icon: 'next', onClick: () => requestAdvance('match') }),
      btn('Rakip raporu', { kind: 'sec', size: 's', icon: 'scout', href: '#/taktik/rakip' })));
}
/** Head of the inbox: newest six, unread bold, decisions marked. */
function pInbox() {
  const ms = sel.inbox().slice(0, 6); const unread = sel.unread();
  return kpn('Gelen kutusu', { sub: unread ? `${unread} okunmamış` : 'Hepsi okundu', href: '#/gelen', link: 'Aç', flush: true },
    ms.length ? h('div', { class: 'kx-list' }, ms.map((m) => h('a', { class: ['kx-mail', !m.read && 'is-new', (m.important && !m.read) && 'is-act'], href: `#/gelen/${m.id}` }, h('i', { class: 'kx-dot' }),
      h('span', { class: 'kx-mail__f' }, m.from || 'Kulüp', h('span', { class: 'kx-mail__cat' }, mailCat(m)[0])), h('span', { class: 'kx-mail__d' }, dayShort(m.date)), h('span', { class: 'kx-mail__s' }, m.subject))))
      : h('p', { class: 'kx-pn__f', style: 'border:0' }, 'Gelen kutusu boş.'));
}
/** Our run of fixtures: the last three results and the next five. */
function pRun() {
  const me = sel.me().club; const all = sel.fixtures({ clubId: me.id });
  if (!all.length) return kpn('Fikstür', { href: '#/maclar' }, h('p', { class: 'mu' }, 'Fikstür henüz çekilmedi.'));
  const i = all.findIndex((f) => !f.result); const at = i < 0 ? all.length : i;
  const rows = all.slice(Math.max(0, at - 3), at + 5);
  return kpn('Fikstür', { sub: `${all.filter((f) => f.result).length}/${all.length} maç oynandı`, href: '#/maclar', link: 'Tümü', flush: true },
    h('div', { class: 'kx-list' }, rows.map((f) => { const o = oppOf(f); const r = resOf(f);
      return h('a', { class: 'kx-fx', href: f.result ? `#/mac/${f.id}/sonuc` : `#/kulupler/${o.id}` },
        h('span', { class: 'kx-fx__d' }, h('b', null, String(+f.date.slice(8, 10))), h('small', null, fmt.dm(f.date).split(' ')[1] || '')),
        h('span', { class: 'kx-fx__o' }, h('i', { class: 'kx-ha', 'aria-label': isHome(f) ? 'İç saha' : 'Deplasman' }, isHome(f) ? 'İ' : 'D'), crest(o, 20), h('b', null, o.name), h('small', null, compName(f))),
        r ? h('span', { class: ['kx-res', `is-${r.r}`] }, `${r.a}–${r.b}`) : h('small', { class: 'mu' }, f.date === sel.date() ? 'Bugün' : fmt.day3(f.date)));
    })));
}
/** League table around us (whole table when it is short). */
function pTableMini() {
  const me = sel.me(); const comp = me.comp; const t = comp ? sel.table(comp.id) : [];
  if (!t.length) return null;
  const mine = t.findIndex((r) => r.clubId === me.club.id); const nf = sel.nextFixture(); const nextOpp = nf ? oppOf(nf).id : null;
  const from = Math.max(0, Math.min(mine - 4, t.length - 9)); const rows = t.slice(from, from + 9);
  return kpn(comp.name, { href: '#/maclar/lig', link: 'Tablo', flush: true },
    h('table', { class: 'kx-t' }, h('thead', null, h('tr', null, h('th', { class: 'r' }, '#'), h('th', null, 'Takım'), h('th', { class: 'r' }, 'O'), h('th', { class: 'r' }, 'AV'), h('th', { class: 'r' }, 'P'))),
      h('tbody', null, rows.map((r) => h('tr', { class: ['is-click', r.clubId === me.club.id && 'is-own', r.clubId === nextOpp && 'is-sel'], onclick: () => go(`#/kulupler/${r.clubId}`) },
        h('td', { class: 'r' }, r.pos || t.indexOf(r) + 1), h('td', { class: 'kx-name' }, h('span', { class: 'row', style: 'gap:6px' }, crest(r.club, 16), clubShort(r.club))),
        h('td', { class: 'r' }, r.p), h('td', { class: 'r' }, fmt.signed(r.gf - r.ga)), h('td', { class: 'r' }, h('b', null, r.pts)))))));
}
/** Squad availability at a glance (the medical-room and dressing-room numbers a manager checks before every match). */
function pSquadState() {
  const sq = sel.squad(); const xi = inXI();
  const inj = sq.filter((p) => p.inj), ban = sq.filter((p) => p.ban), tired = sq.filter((p) => !p.inj && p.cond < 85), sad = sq.filter((p) => p.morale < 40), exp = sq.filter((p) => monthsLeft(p.until) <= 6);
  const cell = (l, n, cls, href) => h('a', { class: 'kx-stat', href }, h('span', { class: 'kx-lbl' }, l), h('b', { class: ['kx-fig', 'kx-fig--s', n && cls] }, n));
  const notes = [...inj.map((p) => [p, `Sakat${p.inj?.days ? `, ${p.inj.days} gün` : ''}`, 'inj']), ...ban.map((p) => [p, `Cezalı, ${p.ban} maç`, 'ban'])].slice(0, 5);
  return kpn('Kadro durumu', { sub: `${sq.length} oyuncu, ${sq.length - inj.length - ban.length} hazır`, href: '#/kadro', link: 'Kadro' },
    h('div', { class: 'kx-stats' }, cell('Sakat', inj.length, 'kx-down', '#/kadro'), cell('Cezalı', ban.length, 'kx-down', '#/kadro'), cell('Yorgun', tired.length, 'kx-warn', '#/kadro?v=fit'), cell('Mutsuz', sad.length, 'kx-warn', '#/kadro/dinamik'), cell('Sözleşme <6 ay', exp.length, 'kx-warn', '#/kadro?v=contract')),
    notes.length ? h('div', { class: 'kx-list', style: 'margin-top:8px' }, notes.map(([p, l, k]) => h('a', { class: 'kx-row', href: `#/oyuncu/${p.id}`, style: 'padding:4px 0;min-height:30px' }, h('span', { class: 'kx-st' }, h('i', { class: k }, k === 'inj' ? 'S' : 'C')),
      h('span', { class: 'kx-row__t' }, h('b', null, p.name)), h('span', { class: 'kx-row__r' }, xi.has(p.id) ? 'İlk 11 · ' : '', l)))) : null);
}
function pPulse() {
  const c = sel.me().club; const tm = teamMood(c, sel.squad(), sel.season());
  const word = (v) => (v >= 75 ? 'Çok iyi' : v >= 60 ? 'İyi' : v >= 45 ? 'Normal' : v >= 30 ? 'Gergin' : 'Kritik');
  const row = (l, v, href) => h('a', { class: 'kx-meter__row', href, 'data-tip': word(v) }, h('span', null, l), h('span', { class: ['kx-meter', v >= 60 ? 'is-good' : v >= 40 ? '' : 'is-bad'] }, h('i', { style: { width: `${Math.max(0, Math.min(100, v))}%` } })), h('b', null, Math.round(v)));
  return kpn('Kulüp nabzı', { sub: `Yönetim beklentisi: ${expText(c.board.expectation)}` },
    h('div', { class: 'kx-stack', style: 'gap:9px' }, row('Yönetim güveni', c.board.confidence, '#/kulup'), row('Taraftar', c.fans.mood, '#/kulup'), row('Takım morali', tm.morale, '#/kadro/dinamik'), row('Takım uyumu', tm.harmony, '#/kadro/dinamik')));
}
function pMoney() {
  const fin = sel.finance(); if (!fin) return null;
  const wb = fin.wageBudget || 0; const wg = fin.wageBill ?? fin.wages ?? 0;
  return kpn('Bütçe', { href: '#/finans', link: 'Finans' },
    h('dl', { class: 'kx-kv' }, h('dt', null, 'Kasa'), h('dd', null, fmt.money(fin.balance)), h('dt', null, 'Transfer bütçesi'), h('dd', null, fmt.money(fin.transferBudget)),
      h('dt', null, 'Maaş bütçesi'), h('dd', null, fmt.wage(wb)), h('dt', null, wg > wb ? 'Maaş aşımı' : 'Maaş boşluğu'), h('dd', { class: wg > wb ? 'kx-down' : 'kx-up' }, fmt.wage(Math.abs(wb - wg)))));
}
/** Season leaders in our squad, once matches are played. */
function pLeaders() {
  const sq = sel.squad().filter((p) => p.stats?.apps > 0); if (!sq.length) return null;
  const best = (k) => sq.filter((p) => (p.stats[k] || 0) > 0).sort((a, b) => b.stats[k] - a.stats[k])[0];
  const rated = sq.filter((p) => p.stats.apps >= 3); const top = (rated.length ? rated : sq).slice().sort((a, b) => b.stats.avgR - a.stats.avgR)[0];
  const rows = [['Ortalama puan', top, top?.stats.avgR ? fmt.dec(top.stats.avgR) : null], ['Gol', best('g'), best('g')?.stats.g], ['Asist', best('a'), best('a')?.stats.a]].filter((r) => r[1] && r[2]);
  return rows.length ? kpn('Takımın yıldızları', { href: '#/kadro?v=stats', link: 'İstatistik', flush: true }, h('div', { class: 'kx-list' }, rows.map(([l, p, v]) => h('a', { class: 'kx-row', href: `#/oyuncu/${p.id}` }, face(p, undefined, 28), h('span', { class: 'kx-row__t' }, h('b', null, p.name), h('small', null, l)), h('b', { class: 'kx-fig kx-fig--s' }, v))))) : null;
}
function newsMini() {
  const n = sel.news().slice(0, 4); if (!n.length) return null;
  return kpn('Gündem', { href: '#/haberler', link: 'Haberler', flush: true }, h('div', { class: 'kx-list' }, n.map((x) => h('a', { class: 'kx-row', href: '#/haberler' }, h('span', { class: 'kx-row__t' }, h('b', { style: 'white-space:normal' }, x.title), h('small', null, `${dayShort(x.date)} · ${NEWS_KIND[x.kind] || 'Gündem'}`))))));
}

function home() {
  if (!sel.me().club && isJobless()) return jobHub();
  const me = sel.me(); const t = me.comp ? sel.table(me.comp.id) : []; const r = t.find((x) => x.clubId === me.club.id); const started = t.some((x) => x.p > 0);
  const fm = ownForm(5); const fin = sel.finance();
  return h('div', { class: 'kx-hub' },
    pageHead({ title: me.club.name, sub: `${me.comp.name}${started && r ? `, ${r.pos || t.indexOf(r) + 1}. sırada` : ''} · ${me.season > 1 ? `${me.season}. sezon` : 'İlk sezon'}`,
      kpis: [{ l: 'Lig sırası', v: started && r ? `${r.pos || t.indexOf(r) + 1}.` : '–' }, { l: 'Form', v: fm.length ? fm.map((x) => RES_TR[x]).join('') : '–' },
        { l: 'Yönetim güveni', v: `${Math.round(me.club.board.confidence)}` }, { l: 'Transfer bütçesi', v: fmt.money(fin.transferBudget) }] }),
    h('div', { class: 'kx-grid' },
      h('div', { class: 'kx-stack kx-c8' }, pNextMatch(), h('div', { class: 'kx-grid kx-grid--keep' }, h('div', { class: 'kx-stack kx-c6' }, pTodo(), pInbox()), h('div', { class: 'kx-stack kx-c6' }, pRun(), newsMini()))),
      h('div', { class: 'kx-stack kx-c4' }, pTableMini(), pSquadState(), pPulse(), pMoney(), pLeaders())));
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
// Inbox v3: the list (search, folders by category, unread and decisions first if asked) and the reading pane with the
// subject card, the rich blocks and the actions the mail carries. Decisions are marked KARAR in the list.
const ibx = { q: '', sort: 'date' };
function inbox(params) {
  const mails = sel.inbox();
  const { chips, shown: byCat } = mailFilter(mails);
  const q = ibx.q.trim().toLocaleLowerCase('tr');
  let shown = q ? byCat.filter((m) => `${m.subject} ${m.from || ''} ${m.body || ''}`.toLocaleLowerCase('tr').includes(q)) : byCat;
  if (ibx.sort === 'act') shown = shown.slice().sort((a, b) => (+(b.important && !b.read) - +(a.important && !a.read)) || (+!b.read - +!a.read));
  let cur = params.id ? mails.find((m) => String(m.id) === params.id) : null;
  // wide screens have room for the reader: open the newest unread (else newest) message instead of a blank pane
  if (!cur && !params.id && shown.length && globalThis.matchMedia?.('(min-width: 901px)').matches) cur = shown.find((m) => !m.read) || shown[0];
  if (cur && !cur.read) setTimeout(() => act.markRead(cur.id));
  const rows = []; let last = null;
  for (const m of shown) {
    if (ibx.sort === 'date' && m.date !== last) { rows.push(h('div', { class: 'kx-inbox__day' }, dayGroup(m.date))); last = m.date; }
    rows.push(h('a', { class: ['kx-mail', !m.read && 'is-new', m.important && !m.read && 'is-act'], href: `#/gelen/${m.id}`, 'aria-current': cur && cur.id === m.id ? 'true' : null },
      h('i', { class: 'kx-dot', 'aria-label': m.read ? null : 'Okunmamış' }), h('span', { class: 'kx-mail__f' }, m.from || 'Kulüp', h('span', { class: 'kx-mail__cat' }, mailCat(m)[0])),
      h('span', { class: 'kx-mail__d' }, dayShort(m.date)), h('span', { class: 'kx-mail__s' }, m.subject)));
  }
  const search = h('input', { class: 'kx-search', type: 'search', placeholder: 'Mesajlarda ara', value: ibx.q, 'aria-label': 'Mesajlarda ara',
    oninput: debounceIb((e) => { ibx.q = e.target.value; refresh(); requestAnimationFrame(() => { const el = document.querySelector('.kx-inbox .kx-search'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); }) });
  const list = h('nav', { class: 'kx-inbox__l', 'aria-label': 'Mesaj listesi' },
    h('div', { class: 'kx-inbox__tools' }, h('div', { class: 'row', style: 'gap:6px' }, search, h('span', { class: 'grow' }),
      seg([{ v: 'date', l: 'Tarih' }, { v: 'act', l: 'Önce karar' }], ibx.sort, (v) => { ibx.sort = v; refresh(); }, { label: 'Sıralama' })), mails.length ? chips : null),
    rows.length ? h('div', { class: 'kx-inbox__list', 'data-keep-scroll': 'inbox' }, rows)
      : h('div', { class: 'kx-read__empty' }, h('b', null, mails.length ? 'Bu filtrede mesaj yok' : 'Gelen kutusu boş'), h('small', null, mails.length ? 'Filtreyi ya da aramayı değiştir.' : 'Yönetim, ekip ve menajerlerden gelen mesajlar burada.')));
  let reader;
  if (cur) {
    const L = mailLinks(cur); const rich = [reviewBlock(cur), trainingBlock(cur)].filter(Boolean); const acts = mailActions(cur);
    reader = h('article', { class: 'kx-read', 'aria-label': cur.subject },
      h('header', { class: 'kx-read__h' },
        h('a', { class: 'kx-lnk k-onphone', href: '#/gelen' }, icon('left', { size: 12 }), 'Mesajlar'),
        h('div', { class: 'kx-read__meta' }, h('span', { class: 'kx-lbl' }, mailCat(cur)[0]), h('span', null, fmt.long(cur.date)), cur.important ? h('span', { class: 'kx-warn' }, 'Önemli') : null),
        h('h2', null, linkify(cur.subject, L)),
        h('div', { class: 'kx-read__meta' }, h('span', null, 'Gönderen ', h('b', null, linkify(`${cur.from || 'Kulüp'}${cur.role ? `, ${cur.role}` : ''}`, L))))),
      h('div', { class: 'kx-read__b' }, (() => { const c = mailCard(cur); if (c) c.style.margin = '0 0 16px'; return c; })(),
        h('div', { class: 't-prose' }, String(cur.body || '').split(/\n{2,}/).filter((x) => x.trim()).map((para) => h('p', null, linkify(para, L)))), rich),
      acts ? h('div', { class: 'kx-read__acts' }, acts) : null);
  } else reader = h('div', { class: 'kx-read' }, h('div', { class: 'kx-read__empty' }, icon('mail', { size: 28 }), h('b', null, mails.length ? 'Bir mesaj seç' : 'Gelen kutusu boş'), h('small', null, 'Önemli mesajlar Devam düğmesini durdurur.')));
  return h('div', null, pageHead({ title: 'Gelen kutusu', sub: `${mails.length} mesaj, ${sel.unread()} okunmamış`, actions: btn('Tümünü okundu say', { kind: 'ghost', size: 's', icon: 'check', onClick: () => act.markAllRead() }) }),
    h('div', { class: ['kx-inbox', cur && params.id && 'has-open'] }, list, reader));
}
let ibT = 0; function debounceIb(f) { return (e) => { clearTimeout(ibT); ibT = setTimeout(() => f(e), 220); }; }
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

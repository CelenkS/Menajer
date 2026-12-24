// Merkez (v4 Stad; inbox v3): the manager's desk, inbox (list + reading pane, search, decisions first), news + fan feed, calendar.
// Desk and inbox styles: src/ui/css/kurmay.css (kx-*); news (nw5-*): src/ui/css/stad-more.css.
import { h, icon, btn, chip, panel, pageHead, crest, face, formRow, meter10, tag, empty, posChip, seg, clubVars, select } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, addDays, expText, teamMood, clubShort, POS } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { tl, up } from '../../i18n/i18n.js';
import { linkify } from '../ds/linkify.js';
import { catalogue } from './training-data.js';
import { jobHub, isJobless, acceptOffer as acceptJob, rejectOffer as rejectJob } from './jobs.js';
import { compLogo } from '../ds/complogo.js';
import { monthCalendar, requestAdvance, outcomeOf, compTag } from '../calendar.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';
import { toast } from '../ds/overlay.js';
import { flag } from '../ds/flags.js';
import { natName } from './player.js';

// mailF: message filter shared by the portal list and the inbox; folded: rail cards the user closed this session
const ui = { newsTab: 'all', calMonth: null, mailF: 'all', folded: new Set() };
export const oppOf = (f) => { const me = sel.me().club.id; return sel.club(f.home === me ? f.away : f.home); };
export const isHome = (f) => f.home === sel.me().club.id;
export const compName = (f) => sel.comp(f.compId)?.name || '';
export const roundName = (f) => { const c = sel.comp(f.compId); if (c.kind === 'league') return `${f.round}. hafta`; if (f.rname) return f.rname; /* knockout fixtures carry their stage name ("Son 32 turu"); their round number is the leg */ if (c.kind === 'cup') return c.rounds?.[f.round - 1] || `${f.round}. tur`; if (c.kind === 'continental') return `Lig aşaması ${f.round}. maç`; return 'Final'; };

/** Supporter posts (mock: sel.fans(); game port: sel.fanFeed() when offered). */
const fanFeed = () => { const x = sel.fanFeed ? sel.fanFeed() : sel.fans(); return Array.isArray(x) ? x : []; };

// ------------------------------------------------------------------ shared bits (portal + inbox)
/** Mail kind → [label, tone]. Tones are categorical chart colours (c1..c5) or muted; the label always carries the meaning. */
const MAIL_CAT = {
  transfer: ['Transfer', 'c1'], transferReply: ['Transfer', 'c1'], transferOffer: ['Transfer', 'c1'], window: ['Transfer', 'c1'], termsReply: ['Transfer', 'c1'], shortlist: ['Transfer', 'c1'], agent: ['Menajerler', 'c1'],
  board: ['Yönetim', 'c3'], review: ['Yönetim', 'c3'], sackedUser: ['Yönetim', 'c3'], promise: ['Sözler', 'c3'], promiseDue: ['Sözler', 'c3'],
  medical: ['Sağlık', 'c4'], injury: ['Sağlık', 'c4'], health: ['Sağlık', 'c4'], contractExpiry: ['Sözleşme', 'c4'],
  scout: ['Gözlem', 'c2'], staff: ['Teknik ekip', 'c2'], youth: ['Altyapı', 'c2'], training: ['Antrenman', 'c2'], trainingNote: ['Antrenman', 'c2'], preview: ['Rakip analizi', 'c2'], matchReport: ['Maç', 'c5'],
  competition: ['Turnuva', 'c5'], deadline: ['Takvim', 'c5'], squad: ['Kadro', 'c5'], league: ['Lig', 'c5'], fans: ['Taraftar', 'c3'], player: ['Oyuncular', 'c5'],
  job: ['Kariyer', 'mu'], jobOffer: ['Kariyer', 'mu'], career: ['Kariyer', 'mu'], interview: ['Basın', 'mu'], info: ['Kulüp', 'mu'],
};
const mailCat = (m) => MAIL_CAT[m.kind] || ['Kulüp', 'mu'];
/** Short day label for lists: Bugün, Dün, else "12 Eyl". Mails carry a date but no clock time. */
const dayShort = (d) => { const n = fmt.diff(d, sel.date()); return n === 0 ? tl('Bugün', 'Today') : n === 1 ? tl('Dün', 'Yesterday') : fmt.dm(d); };
const dayGroup = (d) => { const n = fmt.diff(d, sel.date()); return `${n === 0 ? 'Bugün, ' : n === 1 ? 'Dün, ' : ''}${fmt.day3(d)} ${fmt.dm(d)}`; };
const mailLinks = (m) => ({ players: [m.refs?.playerId, m.refs?.reportPid, m.refs?.pid, ...(Array.isArray(m.refs?.playerIds) ? m.refs.playerIds : [])].filter((x) => x != null), clubs: [m.refs?.clubId].filter((x) => x != null) });

const NEWS_KIND = { match: 'Maç', transfer: 'Transfer', board: 'Yönetim', youth: 'Altyapı', staff: 'Teknik ekip', injury: 'Sakatlık', competition: 'Turnuva', general: 'Gündem', press: 'Basın', fans: 'Taraftar' };
/** One supporter post: tone colours the left rule (angry = c3, happy = c1), rival fans are marked. */
const TONE_TR = { angry: 'Öfkeli', happy: 'Mutlu', neutral: 'Nötr' };
export function fanPost(p, o = {}) {
  const tone = p.tone || 'neutral';
  return h('li', { class: ['nw5-fp', `is-${tone}`, p.rival && 'is-rival'] },
    h('div', { class: 'nw5-fp__h' }, h('b', null, p.name || p.user || p.u || 'Taraftar'), p.handle ? h('span', { class: 'mu' }, `@${String(p.handle).replace(/^@/, '')}`) : null,
      p.rival ? tag('Rakip taraftar', 'warn') : null, h('span', { class: 'grow' }), p.date ? h('small', { class: 'mu num' }, fmt.dm(p.date)) : null),
    h('p', null, p.text || p.t || ''),
    o.full && (p.likes != null || p.rt != null) ? h('div', { class: 'nw5-fp__f mu num' }, h('span', { 'aria-label': `${p.likes || 0} beğeni` }, icon('star', { size: 12 }), fmt.int(p.likes || 0)), h('span', { 'aria-label': `${p.rt || 0} paylaşım` }, icon('swap', { size: 12 }), fmt.int(p.rt || 0)), h('span', { class: 'sr' }, TONE_TR[tone])) : null);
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
const inXI = () => new Set((sel.tactics()?.slots || []).map((s) => s.pid).filter((x) => x != null));
const monthsLeft = (until) => (until ? fmt.diff(sel.date(), until) / 30.4 : 99);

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
        h('span', { class: 'kx-fx__o' }, h('i', { class: 'kx-ha', 'aria-label': isHome(f) ? 'İç saha' : 'Deplasman' }, isHome(f) ? tl('İ', 'H') : tl('D', 'A')), crest(o, 20), h('b', null, o.name), h('small', null, compName(f))),
        r ? h('span', { class: ['kx-res', `is-${r.r}`] }, `${r.a}–${r.b}`) : h('small', { class: 'mu' }, f.date === sel.date() ? 'Bugün' : fmt.day3(f.date)));
    })));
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
// ------------------------------------------------------------------ Merkez v4 "Stad" (docs/studio/ui-v4-stad.md)
// A matchday hero (crests with club-colour halos, kick-off plate, prediction), the to-do list, form and squad state,
// the agenda as three news cards; on the right the league table with our row lit and the club's pulse as ring gauges.
const memo4 = { k: '', v: null };
/** Pre-match prediction from the two first-XI strengths (home side gets a small edge): [home, draw, away] in %. */
function winProb(f) {
  const k = `${f.id}|${sel.date()}`; if (memo4.k === k) return memo4.v;
  let v = null;
  try {
    const xi = (id) => sel.squadStrength(id)?.lines?.xi?.v;
    const a = xi(f.home), b = xi(f.away);
    if (a != null && b != null) {
      const d = a - b + (f.neutral ? 0 : 2.5); const e = 1 / (1 + 10 ** (-d / 40));
      const dr = Math.max(0.16, 0.3 - Math.abs(e - 0.5) * 0.35);
      const H = Math.round(e * (1 - dr) * 100), A = Math.round((1 - e) * (1 - dr) * 100); v = [H, 100 - H - A, A];
    }
  } catch { v = null; }
  memo4.k = k; memo4.v = v; return v;
}
/** Kick-off time: the game keeps dates only, so the slot follows the usual pattern (weekend afternoons and evenings, midweek nights). */
/** Kick-off time: the match day's broadcast conditions (the same time the pre-match screen and the match show). */
function kickoff(f) { try { const k = sel.broadcast?.(f.id)?.conditions?.kickoff; if (k) return k; } catch (e) { /* fall back */ } return kickoffGuess(f); }
function kickoffGuess(f) { const wd = new Date(`${f.date}T12:00:00Z`).getUTCDay(); const o = wd === 0 || wd === 6 ? ['14:00', '16:00', '16:00', '19:00', '21:45'] : ['20:00', '20:45', '21:45']; return o[(Number(f.id) * 7 + f.round) % o.length]; }
const dayMonth = (iso) => `${fmt.dayNum(iso)} ${fmt.monthName(iso)}`;
const firstWord = (c) => String(c.short || c.name).split(/\s+/)[0].replace(/\.$/, '');
const abbr3 = (c) => up(c.abbr || String(c.short || c.name).replace(/[^\p{L}]/gu, '').slice(0, 3));
const DOT = { W: 'var(--good,#3CC48B)', D: 'var(--draw,#A9B1C2)', L: 'var(--neg,#F06363)' };
function formDots(clubId) {
  const rs = sel.form(clubId, 5).map((x) => ({ G: 'W', B: 'D', M: 'L', W: 'W', D: 'D', L: 'L' }[x.r] || 'D'));
  const dots = [...rs, ...Array(Math.max(0, 5 - rs.length)).fill(null)];
  return h('span', { class: 'hm4-fm', 'aria-label': rs.length ? `Form: ${rs.map((r) => RES_TR[r]).join(' ')}` : 'Henüz maç yok' }, dots.map((r) => h('i', { style: r ? { background: DOT[r] } : null })));
}
/** Between our last match and 1 July: what comes next instead of an empty match card. */
function offHero(os) {
  const today = sel.date();
  const row = (l, d, note) => h('li', { class: d <= today ? 'is-past' : null }, h('span', { class: 'hm4-off__l' }, l), h('b', { class: 'num' }, fmt.long(d)), note ? h('small', null, note) : null);
  const days = fmt.diff(today, os.start);
  return h('section', { class: ['hm4-hero', 'gx-g', 'is-empty', 'is-off'], 'aria-label': 'Sezon arası' },
    h('div', { class: 'hm4-hero__top' }, h('span', { class: 'gx-cap' }, 'Sezon arası'), h('span', { class: 'gx-chip' }, tl('Lige {n} gün', '{n} days to the league', { n: days }))),
    h('p', { class: 'hm4-hero__none' }, tl('Yeni sezon {d} başlıyor.', 'The new season starts on {d}.', { d: fmt.long(os.start) })),
    h('ul', { class: 'hm4-off' },
      os.reviewDone ? null : row('Sezon değerlendirmesi', os.review),
      row('Yeni fikstür açıklanıyor', os.fixtures, 'Hazırlık dönemi başlıyor'),
      row('Lig başlıyor', os.start)));
}
function hero4() {
  const f = sel.nextFixture();
  if (!f) { const os = sel.offSeason?.(); if (os) return offHero(os); return h('section', { class: ['hm4-hero', 'gx-g', 'is-empty'], 'aria-label': 'Sonraki maç' }, h('p', { class: 'gx-cap' }, 'Sonraki maç'), h('p', { class: 'hm4-hero__none' }, 'Takvimde yaklaşan maç yok.')); }
  const me = sel.me().club; const home = isHome(f); const opp = oppOf(f); const [H, A] = home ? [me, opp] : [opp, me];
  const days = fmt.diff(sel.date(), f.date); const pr = winProb(f);
  const rank = (c) => c.board?.expectation?.rank ?? null;
  const team = (c, side) => h('a', { class: ['hm4-team', `is-${side}`], href: c.id === me.id ? '#/kulup' : `#/kulupler/${c.id}`, style: { '--h1': c.colors?.[0] || '#9B2347', '--h2': c.colors?.[1] || '#7CC6F0' } },
    h('span', { class: 'hm4-cw' }, crest(c, 118)),
    h('span', { class: 'hm4-tt' }, h('h3', { class: Math.max(...String(c.name).split(/\s+/).map((w) => w.length)) > 9 ? 'is-long' : null }, c.name), rank(c) ? h('p', null, tl('Medya tahmini {n}.', 'Media prediction {n}th.', { n: rank(c) })) : null, formDots(c.id)));
  const chipTx = days <= 0 ? 'Bugün' : days === 1 ? 'Yarın' : tl('{n} gün kaldı', '{n} days to go', { n: days });
  return h('section', { class: ['hm4-hero', 'gx-g'], 'aria-label': 'Sonraki maç', style: { '--hh': H.colors?.[0] || '#9B2347', '--ha': A.colors?.[0] || '#F2B705' } },
    h('div', { class: 'hm4-hero__top' }, h('span', { class: 'gx-cap' }, 'Sonraki maç'), h('span', { class: 'hm4-hero__lg' }, `${compName(f)} · ${roundName(f)} · ${home ? 'İç saha' : 'Deplasman'}`), h('span', { class: 'gx-chip' }, chipTx)),
    h('div', { class: 'hm4-duel' }, team(H, 'home'),
      h('div', { class: 'hm4-mid' }, h('em', null, 'karşı'), h('b', { class: 'hm4-date' }, dayMonth(f.date)),
        h('span', { class: 'gx-plate', 'aria-label': `${fmt.dayName(f.date)} ${kickoff(f)}` }, h('span', null, fmt.dayName(f.date)), h('b', null, kickoff(f))),
        H.stadium?.name ? h('small', { class: 'hm4-vn' }, H.stadium.name) : null),
      team(A, 'away')),
    h('div', { class: 'hm4-hero__bot' },
      pr ? h('div', { class: 'hm4-prob', 'aria-label': tl('Tahmin: {a} %{x}, beraberlik %{y}, {b} %{z}', 'Prediction: {a} {x}%, draw {y}%, {b} {z}%', { a: H.name, x: pr[0], y: pr[1], b: A.name, z: pr[2] }) },
        h('div', { class: 'hm4-prob__bar' }, h('i', { class: 'is-h', style: { flex: pr[0] } }), h('i', { style: { flex: pr[1] } }), h('i', { class: 'is-a', style: { flex: pr[2] } })),
        h('div', { class: 'hm4-prob__lab' }, h('span', null, h('b', null, `%${pr[0]}`), ` ${firstWord(H)}`), h('span', null, h('b', null, `%${pr[1]}`), ' Beraberlik'), h('span', null, h('b', null, `%${pr[2]}`), ` ${firstWord(A)}`))) : h('div', { class: 'hm4-prob' }),
      btn('Rakip raporu', { kind: 'ghost', href: '#/taktik/rakip' }),
      days <= 0 ? btn('Maç önü', { kind: 'pri', iconRight: 'next', href: `#/mac/${f.id}` }) : btn('Maça hazırlan', { kind: 'sec', iconRight: 'next', href: '#/taktik' })));
}
/** To-do v4: each item gets an icon tile and a due chip. */
function todo4() {
  const out = []; const sq = sel.squad(); const xi = inXI(); const add = (sev, ic, title, line, href, due, dueT) => out.push({ sev, ic, title, line, href, due, dueT: dueT || sev });
  for (const m of sel.inbox().filter((x) => needsAct(x) || ((x.important || x.stop) && !(x.actions || []).length && !x.done && !x.read && (!x.date || fmt.diff(x.date, sel.date()) <= 14))).slice(0, 4)) { const dec = needsAct(m); add('hi', 'mail', m.subject, dec ? tl('{f} · yanıt bekliyor', '{f} · awaiting reply', { f: m.from || 'Kulüp' }) : tl('{f} · okunmadı', '{f} · unread', { f: m.from || 'Kulüp' }), `#/gelen/${m.id}`, dec ? 'Karar' : 'Oku', 'md'); }
  for (const o of sel.offers().filter((x) => x.kind === 'in' && x.status === 'open')) { const p = sel.player(o.pid); add('lo', 'transfer', tl('{p} için {m} teklif', '{m} offer for {p}', { p: p?.short || p?.name || 'Oyuncu', m: fmt.money(o.fee || 0) }), tl('{c} yanıt bekliyor', '{c} awaits a reply', { c: sel.club(o.from ?? o.to)?.name || 'Kulüp' }), '#/transfer/teklifler', 'Teklif', 'info'); }
  const off = !!sel.offSeason?.(); // between seasons no match is near: the XI's injuries, bans and fatigue are not to-dos
  if (!off && sel.xiComplete && !sel.xiComplete()) add('hi', 'tactic', 'İlk 11 eksik', 'Taktik ekranında boş mevki var', '#/taktik', 'Acil');
  if (!off) for (const p of sq.filter((x) => xi.has(x.id) && (x.inj || x.ban)).slice(0, 3)) add('hi', 'plus', tl("{p} ilk 11'de, {s}", '{p} is in the XI, {s}', { p: p.name, s: p.inj ? tl('sakat', 'injured') : tl('cezalı', 'suspended') }), p.inj ? tl('{d} gün yok', 'out for {d} days', { d: p.inj.days || '?' }) : tl('{n} maç ceza', '{n} match ban', { n: p.ban }), '#/taktik', 'Acil');
  const tired = off ? [] : sq.filter((p) => xi.has(p.id) && !p.inj && p.cond < 85);
  if (tired.length) add('md', 'train', tl('{n} ilk 11 oyuncusu yorgun', '{n} starters are tired', { n: tired.length }), tired.slice(0, 3).map((p) => `${p.short || p.name} %${Math.round(p.cond)}`).join(', '), '#/kadro?v=fit', `%${Math.round(Math.min(...tired.map((p) => p.cond)))}`);
  for (const p of sq.filter((x) => monthsLeft(x.until) <= 6 && x.ovr >= 60).sort((a, b) => b.ovr - a.ovr).slice(0, 2)) add('md', 'pen', tl('{p:ın} sözleşmesi bitiyor', "{p}'s contract is running out", { p: p.short || p.name }), p.until ? fmt.long(p.until) : '', `#/oyuncu/${p.id}`, tl('{n} ay', '{n} mo', { n: Math.max(0, Math.round(monthsLeft(p.until))) }));
  const sad = sq.filter((p) => p.morale < 40 || p.wantsAway);
  if (sad.length) add('md', 'heart', tl('{n} oyuncu mutsuz', '{n} players unhappy', { n: sad.length }), sad.slice(0, 3).map((p) => p.short || p.name).join(', '), '#/kadro/dinamik', 'Moral');
  const ob = sel.onboarding?.(); if (ob && !ob.done) { if (!ob.tactics) add('lo', 'tactic', 'Taktiği kur', 'Kadroya göre oyun tarzı ve diziliş', '#/taktik/kur', 'Başla', 'ok'); if (!ob.training) add('lo', 'train', 'Antrenmanı planla', 'Haftalık program', '#/antrenman', 'Başla', 'ok'); }
  // quiet days: what is coming up (the window, the next match, the board's long-term asks)
  const w = sel.window?.();
  if (out.length < 3 && w && w.open && w.days > 7 && w.closes) add('lo', 'transfer', tl('{n} transfer dönemi açık', 'The {n} transfer window is open', { n: tl(w.name || '', w.name === 'Ara' ? 'January' : 'summer') }), tl('{d} tarihinde kapanıyor', 'Closes on {d}', { d: fmt.long(w.closes) }), '#/transfer', tl('{n} gün', '{n} days', { n: w.days }), 'info');
  const nf = sel.nextFixture(); const nd = nf ? fmt.diff(sel.date(), nf.date) : null;
  if (out.length < 3 && nf && nd > 0) add('lo', 'whistle', tl('Sıradaki maç: {o}', 'Next match: {o}', { o: oppOf(nf).name }), `${compName(nf)} · ${roundName(nf)}`, '#/taktik/rakip', tl('{n} gün', '{n} days', { n: nd }), 'info');
  if (!off) for (const v of (sel.me().club.board?.vision || []).slice(0, Math.max(0, 3 - out.length))) add('lo', 'briefcase', v.text, 'Yönetimin sezon isteği', '#/kulup', 'Hedef', 'ok');
  if (w && w.open && w.days != null && w.days <= 7) add('md', 'transfer', w.days > 0 ? tl('Transfer dönemi {n} gün içinde kapanıyor', 'Transfer window closes in {n} days', { n: w.days }) : tl('Transfer dönemi bu gece kapanıyor', 'The transfer window closes tonight'), 'Son gün listesine bak', '#/transfer/son-gun', w.days > 0 ? tl('{n} gün', '{n} days', { n: w.days }) : tl('Son gün', 'Last day'));
  return out;
}
function pTodo4() {
  const t = todo4(); const dec = t.filter((x) => x.sev !== 'lo' && x.due !== 'Oku').length;
  return kpn('Yapılacaklar', { cls: 'hm4-todo', sub: t.length ? (dec ? tl('{n} karar seni bekliyor', '{n} decisions waiting', { n: dec }) : tl('{n} konu', '{n} items', { n: t.length })) : 'Her şey yolunda', flush: true },
    t.length ? h('div', { class: 'hm4-tds' }, t.slice(0, 5).map((x) => h('a', { class: 'hm4-td', href: x.href }, h('span', { class: ['gx-ico', `gx-ico--${x.sev}`] }, icon(x.ic, { size: 18 })),
      h('span', { class: 'hm4-td__x' }, h('b', null, x.title), x.line ? h('small', null, x.line) : null), x.due ? h('span', { class: ['gx-due', `gx-due--${x.dueT === 'info' ? 'info' : x.dueT}`] }, x.due) : null)),
    t.length > 5 ? h('a', { class: 'hm4-more', href: '#/gelen' }, tl('+{n} konu daha', '+{n} more', { n: t.length - 5 })) : null)
      : h('p', { class: 'hm4-calm' }, 'Bekleyen karar yok. Devam ile günleri ilerletebilirsin.'));
}
function pForm4() {
  const me = sel.me().club; const all = sel.fixtures({ clubId: me.id });
  const played = all.filter((f) => f.result).slice(-5); const next = all.filter((f) => !f.result).slice(0, 5 - played.length);
  const comps = [...new Set(played.map((f) => compName(f)))];
  const sub = !played.length ? 'Sezon henüz başlamadı' : comps.length === 1 ? comps[0] : 'Son 5 maç';
  return kpn('Son form', { cls: 'hm4-mini', sub, href: '#/maclar', link: 'Maçlar' },
    h('div', { class: 'hm4-forms' }, played.map((f) => { const r = resOf(f); const o = oppOf(f); return h('a', { class: 'gx-fc', href: `#/mac/${f.id}/sonuc`, 'aria-label': `${RES_TR[r.r]} ${r.a}-${r.b} ${o.name}` }, h('i', { class: `is-${r.r}` }, RES_TR[r.r]), h('small', null, `${r.a}–${r.b} ${abbr3(o)}`)); }),
      next.map((f) => h('a', { class: 'gx-fc', href: `#/kulupler/${oppOf(f).id}`, 'aria-label': `${fmt.dm(f.date)} ${oppOf(f).name}` }, h('i', { class: 'is-0' }, crest(oppOf(f), 22)), h('small', null, `${fmt.dm(f.date)} ${abbr3(oppOf(f))}`)))));
}
function pSquad4() {
  const sq = sel.squad(); const inj = sq.filter((p) => p.inj).length, ban = sq.filter((p) => p.ban).length, tired = sq.filter((p) => !p.inj && p.cond < 85).length, exp = sq.filter((p) => monthsLeft(p.until) <= 6).length;
  const cond = sq.length ? Math.round(sq.reduce((a, p) => a + (p.cond ?? 100), 0) / sq.length) : 0;
  const cell = (n, l, tone, href) => h('a', { class: ['hm4-sq__c', n && tone], href }, h('b', null, n), h('small', null, l));
  return kpn('Kadro durumu', { cls: 'hm4-mini', sub: tl('Kondisyon ort. %{n}', 'Avg. condition {n}%', { n: cond }), href: '#/kadro', link: 'Kadro' },
    h('div', { class: 'hm4-sq' }, cell(sq.length, 'Oyuncu', '', '#/kadro'), cell(inj, 'Sakat', 'is-neg', '#/kadro'), cell(ban, 'Cezalı', 'is-neg', '#/kadro'), cell(tired, 'Yorgun', 'is-gold', '#/kadro?v=fit'), cell(exp, 'Söz. <6 ay', 'is-gold', '#/kadro?v=contract')));
}
const NEWS_CARD = (n) => {
  const k = n.kind || 'general';
  if (k === 'transfer' || k === 'rumour') return ['Transfer', 'tr', tl('Transfer Masası', 'Transfer Desk')];
  if (['match', 'competition', 'league', 'season', 'derby', 'award', 'record'].includes(k)) return ['Lig', 'lg', tl('Lig Bülteni', 'League Bulletin')];
  return ['Kulüp', 'cl', null];
};
function pNews4() {
  const ns = sel.news().slice(0, 3); if (!ns.length) return null;
  return kpn('Gündem', { cls: 'hm4-news', sub: 'Son haberler', href: '#/haberler', link: 'Tüm haberler' },
    h('div', { class: 'hm4-nl' }, ns.map((n) => { const [tagL, cls, src] = NEWS_CARD(n); const c = (n.clubIds || []).map((id) => sel.club(id)).find(Boolean);
      return h('a', { class: 'hm4-nw', href: '#/haberler' },
        h('span', { class: ['hm4-th', `hm4-th--${cls}`], style: c ? { '--a': c.colors?.[0], '--b': c.colors?.[1] } : null }, h('span', null, tagL), c && cls !== 'lg' ? h('span', { class: 'hm4-th__cr' }, crest(c, 46)) : null),
        h('h4', null, n.title), h('p', null, `${dayShort(n.date)} · ${src || (c ? tl('{c} Gazetesi', '{c} Gazette', { c: firstWord(c) }) : tl('Spor Ajansı', 'Sports Agency'))}`)); })));
}
function pTable4() {
  const me = sel.me(); const comp = me.comp; const t = comp ? sel.table(comp.id) : []; if (!t.length) return null;
  const mine = t.findIndex((r) => r.clubId === me.club.id); const nf = sel.nextFixture(); const nextOpp = nf ? oppOf(nf).id : null;
  const N = 8; const from = t.length <= 10 ? 0 : Math.max(0, Math.min(mine - 3, t.length - N)); const rows = t.length <= 10 ? t : t.slice(from, from + N);
  const started = t.some((r) => r.p > 0); const first = sel.fixtures({ compId: comp.id }).find((f) => !f.result);
  const oppIn = rows.some((r) => r.clubId === nextOpp);
  return kpn('Puan durumu', { cls: 'hm4-tbl', sub: comp.name, href: '#/maclar/lig', link: 'Tam tablo', flush: true },
    h('table', { class: 'hm4-lt' }, h('colgroup', null, h('col', { class: 'c-ps' }), h('col'), h('col', { class: 'c-o' }), h('col', { class: 'c-av' }), h('col', { class: 'c-p' })),
      h('thead', null, h('tr', null, h('th', null, '#'), h('th', { class: 'l' }, 'Takım'), h('th', null, 'O'), h('th', null, 'AV'), h('th', null, 'P'))),
      h('tbody', null, rows.map((r) => h('tr', { class: [r.clubId === me.club.id && 'is-you', r.clubId === nextOpp && 'is-op'], onclick: () => go(r.clubId === me.club.id ? '#/kulup' : `#/kulupler/${r.clubId}`) },
        h('td', { class: 'hm4-ps' }, r.pos || t.indexOf(r) + 1), h('td', { class: 'hm4-tn' }, h('span', { class: 'hm4-nm' }, crest(r.club, 24), h('em', null, r.club.name))),
        h('td', null, r.p), h('td', null, fmt.signed(r.gf - r.ga)), h('td', { class: 'hm4-pt' }, r.pts))))),
    h('div', { class: 'hm4-tleg' }, h('span', null, started ? tl('{n}. hafta sonunda', 'After matchday {n}', { n: Math.max(...t.map((r) => r.p)) }) : first ? tl('Sezon {d:da} başlıyor', 'Season starts {d}', { d: dayMonth(first.date) }) : comp.name), oppIn ? h('span', null, 'Sarı nokta: sıradaki rakip') : null));
}
function chairQuote(c, started) {
  const e = expText(c.board.expectation).toLocaleLowerCase('tr'); const v = c.board.confidence;
  if (!started) return tl('Yeni sezon, yeni umutlar. Hedefimizi biliyorsun: {e}.', 'A new season, new hopes. You know our target: {e}.', { e });
  if (v >= 70) return tl('Doğru yoldayız. Taraftar da biz de bu takıma güveniyoruz.', 'We are on the right track. The fans and the board both believe in this team.');
  if (v >= 50) return tl('Hedefimiz belli: {e}. Sabırlıyız ama sonuç bekliyoruz.', 'Our target is clear: {e}. We are patient, but we expect results.', { e });
  if (v >= 35) return tl('Son haftalar bizi rahatsız etti. Toparlanma görmek istiyoruz.', 'The last few weeks have worried us. We want to see a recovery.');
  return tl('Sabrımızın sınırına geldik. Sonuçlar hemen değişmeli.', 'Our patience is running out. Results must change now.');
}
function pPulse4() {
  const c = sel.me().club; const tm = teamMood(c, sel.squad(), sel.season());
  const t = sel.me().comp ? sel.table(sel.me().comp.id) : []; const started = t.some((r) => r.p > 0); const my = t.find((r) => r.clubId === c.id);
  const word = (v) => (v >= 75 ? 'Çok iyi' : v >= 60 ? 'İyi' : v >= 45 ? 'Normal' : v >= 30 ? 'Gergin' : 'Kritik');
  // confidence change since the previous trail point (board.trail: one point per match + month; the last one is usually "now")
  const trail = ((sel.boardView && sel.boardView()?.trail) || []).map((x) => x.v).filter((x) => typeof x === 'number');
  const ref = trail.length && Math.abs(trail[trail.length - 1] - c.board.confidence) >= 0.5 ? trail[trail.length - 1] : trail.length > 1 ? trail[trail.length - 2] : null;
  const delta = ref != null ? Math.round(c.board.confidence - ref) : null;
  const ring = (v, col, l, href, d) => h('a', { class: 'hm4-ring', href, 'data-tip': word(v) }, h('span', { class: 'gx-ring', style: { '--v': Math.round(v), '--c': col } }, h('b', null, Math.round(v)),
    h('small', { class: d > 0 ? 'is-up' : d < 0 ? 'is-down' : null }, d ? `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}` : word(v))), h('span', { class: 'hm4-ring__l' }, l));
  const ex = c.board.expectation || {}; const pos = started && my ? my.pos || t.indexOf(my) + 1 : null;
  let st = null;
  if (ex.pos) { if (pos) st = pos <= ex.pos ? ['Yolunda', 'ok'] : pos <= ex.pos + 3 ? ['Sınırda', 'md'] : ['Geride', 'hi']; else if (ex.rank) st = ex.rank <= ex.pos ? ['Makul', 'ok'] : ex.rank <= ex.pos + 3 ? ['Zorlu', 'md'] : ['Çok zor', 'hi']; }
  const ch = c.chairmanId != null ? sel.person(c.chairmanId) : null;
  return kpn('Kulüp nabzı', { cls: 'hm4-pulse', href: '#/kulup', link: 'Kulüp' },
    h('div', { class: 'hm4-rings' }, ring(c.board.confidence, 'var(--gold,#D9B46A)', 'Yönetim güveni', '#/kulup', delta), ring(c.fans.mood, '#D0466F', 'Taraftar', '#/kulup', null), ring(tm.morale, 'var(--good,#3CC48B)', 'Takım morali', '#/kadro/dinamik', null)),
    h('div', { class: 'hm4-exp' }, h('span', null, 'Beklenti'), h('b', null, expText(c.board.expectation)), st ? h('span', { class: ['gx-due', `gx-due--${st[1]}`] }, st[0]) : null),
    h('blockquote', { class: 'gx-quote' }, `“${chairQuote(c, started)}”`, h('small', null, ch ? `${ch.name} · ${tl('Yönetim kurulu başkanı', 'Chairman')}` : 'Yönetim kurulu')));
}
function home() {
  if (!sel.me().club && isJobless()) return jobHub();
  return h('div', { class: 'hm4' },
    h('div', { class: 'hm4-l' }, hero4(), h('div', { class: 'hm4-row2' }, pTodo4(), h('div', { class: 'hm4-stack' }, pForm4(), pSquad4())), pNews4()),
    h('div', { class: 'hm4-r' }, pTable4(), pPulse4()),
    h('div', { class: 'hm4-more-row' }, pRun(), pMoney(), pLeaders()));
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
    return h('a', { class: 'ib-card', href: `#/oyuncu/${p.id}`, style: p.club && clubVars ? clubVars(p.club) : null }, h('span', { class: 'ib-card__av' }, face(p, undefined, 84)),
      h('span', { class: 'ib-card__t' }, h('b', null, p.name), h('span', { class: 'row' }, (p.pos || []).slice(0, 2).map((q) => posChip(q)), p.age ? h('small', null, `${p.age} yaş`) : null),
        p.club ? h('span', { class: 'row ib-card__club' }, crest(p.club, 18), h('small', null, p.club.name)) : h('small', null, 'Serbest oyuncu')),
      h('span', { class: 'ib-card__o' }, h('small', null, 'Güç'), h('b', { class: 'num' }, p.ovrR ? `${p.ovrR[0]}–${p.ovrR[1]}` : p.ovr ?? '–'), h('small', { class: 'ib-card__go' }, 'Profil', icon('right', { size: 12 })))); }
  if (x.c && !x.own) { const c = x.c;
    return h('a', { class: 'ib-card', href: `#/kulupler/${c.id}`, style: clubVars ? clubVars(c) : null }, crest(c, 84),
      h('span', { class: 'ib-card__t' }, h('b', null, c.name), ((lg) => lg ? h('span', { class: 'row ib-card__club' }, compLogo(lg, 18), h('small', null, lg.name)) : null)(c.compId != null ? sel.comp(c.compId) : null), c.city ? h('small', null, c.city) : null, c.stadium?.name || c.stadium ? h('small', null, c.stadium?.name || c.stadium) : null),
      h('span', { class: 'ib-card__o' }, h('small', { class: 'ib-card__go' }, 'Kulüp sayfası', icon('right', { size: 12 })))); }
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
/** Contract notices naming several players (career/contracts.js expiryNotice, expireAll): one row each, with the way to renew. */
function expiryBlock(m) {
  if (m.kind !== 'contractExpiry' || !Array.isArray(m.refs?.playerIds)) return null;
  const ps = m.refs.playerIds.map((id) => sel.player(id)).filter(Boolean); if (!ps.length) return null; const yIds = new Set(m.refs.youthIds || []), kIds = new Set(m.refs.keyIds || []);
  const open = (pid) => import('./transfer.js').then((x) => x.openBid && x.openBid(pid, { renew: true })).catch(() => null);
  return h('div', { class: 'fp-tr fp-tr--ex' }, h('section', { class: 'fp-tr__l', 'aria-label': 'Oyuncular' }, h('ul', { role: 'list' }, ps.map((p) => h('li', null, face(p, undefined, 40),
    h('span', { class: 'fp-tr__t' }, h('a', { href: `#/oyuncu/${p.id}`, class: 'ell' }, p.name), h('small', null, `${kIds.has(p.id) ? tl('Kilit oyuncu · ', 'Key player · ') : ''}${yIds.has(p.id) ? tl('Altyapı · ', 'Academy · ') : ''}${[p.age ? tl('{a} yaş', 'age {a}', { a: p.age }) : null, (p.pos || []).map((q) => POS[q]?.[1] || q)[0], p.stats?.apps ? tl('{n} maç', '{n} apps', { n: p.stats.apps }) : null].filter(Boolean).join(', ')}`)),
    p.own ? btn('Sözleşme görüşmesi', { kind: 'sec', size: 's', icon: 'doc', onClick: () => open(p.id) }) : tag(p.club ? clubShort(p.club) : 'Serbest', 'mu'))))));
}
// Inbox v4 (Stad): a list pane (search, sort, quick folders Hepsi/Okunmamış/Karar + a category menu, avatar rows with
// unread and decision marks) and a reading pane (category tile, subject card, rich blocks, actions, previous/next).
// J/K or the arrow keys step through the shown list when focus is not in a field.
const ibx = { q: '', sort: 'date', order: [], auto: null };
const CAT_ICON = { Transfer: 'swap', Menajerler: 'swap', Yönetim: 'briefcase', Sözler: 'briefcase', Sağlık: 'cross', Sözleşme: 'doc', Gözlem: 'scout', 'Teknik ekip': 'staff',
  Altyapı: 'squad', Antrenman: 'train', 'Rakip analizi': 'tactic', Maç: 'whistle', Turnuva: 'shield', Takvim: 'calendar', Kadro: 'squad', Lig: 'shield', Taraftar: 'heart', Oyuncular: 'user', Kariyer: 'briefcase', Basın: 'mic', Kulüp: 'club' };
const CAT_TONE = { c1: 'md', c2: '', c3: 'hi', c4: 'hi', c5: 'lo', mu: '' };
// a decision = a mail whose answer is still open (important info posts are only "unread"); shared with Yapılacaklar
function needsAct(m) {
  if (!(m.actions || []).length || m.done) return false;
  const oid = m.offerId ?? m.refs?.offerId; if (oid == null) return true;
  if (m.kind === 'contractTalk') { const d = act.dealState?.(oid); return !d || !!d.open; }
  const o = sel.offers().find((x) => x.id === oid); if (!o) return false;
  return (o.kind === 'in' && o.status === 'open') || (o.kind === 'out' && (o.status === 'countered' || (o.status === 'accepted' && ['agreed', 'terms', 'medical'].includes(o.stage))));
}
function inboxKeys(e) {
  if (!/^#\/gelen/.test(location.hash) || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = /** @type {HTMLElement} */ (e.target); if (t && (t.closest('input,textarea,select,[contenteditable],.k-sh,.kx-ctx'))) return;
  const d = e.key === 'j' || e.key === 'ArrowDown' ? 1 : e.key === 'k' || e.key === 'ArrowUp' ? -1 : 0; if (!d || !ibx.order.length) return;
  const curId = (location.hash.match(/^#\/gelen\/([^?]+)/) || [])[1];
  const i = ibx.order.indexOf(curId); const n = ibx.order[Math.max(0, Math.min(ibx.order.length - 1, i < 0 ? 0 : i + d))];
  if (n != null && n !== curId) { e.preventDefault(); go(`#/gelen/${n}`); }
}
if (typeof document !== 'undefined' && !globalThis.__ibKeys) { globalThis.__ibKeys = true; document.addEventListener('keydown', inboxKeys); }
function inbox(params) {
  const mails = sel.inbox();
  const cats = [...new Set(mails.map((m) => mailCat(m)[0]))];
  const f = ui.mailF || 'all'; if (f !== 'all' && f !== 'unread' && f !== 'act' && !cats.includes(f)) ui.mailF = 'all';
  const unread = mails.filter((m) => !m.read).length, acts = mails.filter(needsAct).length;
  const byCat = mails.filter((m) => (ui.mailF === 'all' ? true : ui.mailF === 'unread' ? !m.read : ui.mailF === 'act' ? needsAct(m) : mailCat(m)[0] === ui.mailF));
  const q = ibx.q.trim().toLocaleLowerCase('tr');
  let shown = q ? byCat.filter((m) => `${m.subject} ${m.from || ''} ${m.body || ''}`.toLocaleLowerCase('tr').includes(q)) : byCat;
  if (ibx.sort === 'act') shown = shown.slice().sort((a, b) => (+needsAct(b) - +needsAct(a)) || (+!b.read - +!a.read));
  ibx.order = shown.map((m) => String(m.id));
  let cur = params.id ? mails.find((m) => String(m.id) === params.id) : null;
  // wide screens have room for the reader: open the newest unread (else newest) message instead of a blank pane
  // (sticky: marking it read re-renders, and picking "the newest unread" again would read the whole box one by one)
  if (!cur && !params.id && shown.length && globalThis.matchMedia?.('(min-width: 901px)').matches) cur = shown.find((m) => String(m.id) === ibx.auto) || shown.find((m) => !m.read) || shown[0];
  if (cur && !params.id) ibx.auto = String(cur.id);
  if (cur && !cur.read) setTimeout(() => act.markRead(cur.id));
  const setF = (v) => { ui.mailF = v; refresh(); };
  const rows = []; let last = null;
  for (const m of shown) {
    if (ibx.sort === 'date' && m.date !== last) { rows.push(h('div', { class: 'kx-inbox__day' }, dayGroup(m.date))); last = m.date; }
    const [cl, tone] = mailCat(m); const on = cur && cur.id === m.id;
    rows.push(h('a', { class: ['kx-mail', 'gx-mail', !m.read && 'is-new', needsAct(m) && 'is-act'], href: `#/gelen/${m.id}`, 'aria-current': on ? 'true' : null },
      h('span', { class: 'gx-mail__av' }, mailArt(m, 34), !m.read ? h('i', { class: 'kx-dot', 'aria-label': 'Okunmamış' }) : null),
      h('span', { class: 'gx-mail__tx' },
        h('span', { class: 'gx-mail__top' }, h('span', { class: ['gx-cat', `gx-cat--${tone}`] }, cl), h('span', { class: 'kx-mail__f' }, m.from || 'Kulüp'), h('span', { class: 'kx-mail__d' }, dayShort(m.date))),
        h('span', { class: 'kx-mail__s' }, needsAct(m) ? h('span', { class: 'gx-cat gx-cat--act' }, 'Karar') : m.important && !m.read ? h('span', { class: 'gx-cat gx-cat--act' }, 'Önemli') : null, m.subject))));
  }
  const search = h('input', { class: 'kx-search', type: 'search', placeholder: 'Mesajlarda ara', value: ibx.q, 'aria-label': 'Mesajlarda ara',
    oninput: debounceIb((e) => { ibx.q = e.target.value; refresh(); requestAnimationFrame(() => { const el = document.querySelector('.kx-inbox .kx-search'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); }) });
  const catSel = h('select', { class: ['k-sel', 'gx-ib__cat', cats.includes(ui.mailF) && 'is-on'], 'aria-label': 'Kategori', onchange: (e) => setF(e.target.value || 'all') },
    h('option', { value: '', selected: !cats.includes(ui.mailF) || null }, 'Kategori'),
    cats.map((c) => h('option', { value: c, selected: ui.mailF === c || null }, `${c} (${mails.filter((m) => mailCat(m)[0] === c).length})`)));
  const list = h('nav', { class: 'kx-inbox__l', 'aria-label': 'Mesaj listesi' },
    h('div', { class: 'kx-inbox__tools' },
      h('div', { class: 'gx-ib__row' }, search, seg([{ v: 'date', l: 'Tarih' }, { v: 'act', l: 'Karar' , tip: 'Önce karar bekleyenler' }], ibx.sort, (v) => { ibx.sort = v; refresh(); }, { label: 'Sıralama' })),
      mails.length ? h('div', { class: 'gx-ib__row', role: 'toolbar', 'aria-label': 'Mesaj filtresi' },
        chip('Hepsi', { on: ui.mailF === 'all', onClick: () => setF('all') }),
        chip('Okunmamış', { on: ui.mailF === 'unread', count: unread || null, onClick: () => setF('unread') }),
        chip('Karar', { on: ui.mailF === 'act', count: acts || null, onClick: () => setF('act') }), catSel) : null),
    rows.length ? h('div', { class: 'kx-inbox__list', 'data-keep-scroll': 'inbox' }, rows)
      : h('div', { class: 'kx-read__empty' }, h('b', null, mails.length ? 'Bu filtrede mesaj yok' : 'Gelen kutusu boş'), h('small', null, mails.length ? 'Filtreyi ya da aramayı değiştir.' : 'Yönetim, ekip ve menajerlerden gelen mesajlar burada.')));
  let reader;
  if (cur) {
    const L = mailLinks(cur); const rich = [reviewBlock(cur), trainingBlock(cur), expiryBlock(cur)].filter(Boolean); const actsEl = mailActions(cur);
    const [cl, tone] = mailCat(cur); const i = ibx.order.indexOf(String(cur.id));
    const prev = i > 0 ? ibx.order[i - 1] : null, next = i >= 0 && i < ibx.order.length - 1 ? ibx.order[i + 1] : null;
    const navB = (id, ic, lab) => h(id != null ? 'a' : 'span', { class: ['k-ibtn', 'gx-ib__nav', id == null && 'is-off'], href: id != null ? `#/gelen/${id}` : null, 'aria-label': lab, 'data-tip': lab, 'aria-disabled': id == null ? 'true' : null }, icon(ic, { size: 16, cls: lab.startsWith('Önceki') ? 'gx-flip' : null }));
    reader = h('article', { class: 'kx-read', 'aria-label': cur.subject },
      h('header', { class: 'kx-read__h gx-read__h' },
        h('a', { class: 'kx-lnk k-onphone', href: '#/gelen' }, icon('left', { size: 12 }), 'Mesajlar'),
        h('div', { class: 'gx-read__top' }, h('span', { class: ['gx-ico', CAT_TONE[tone] && `gx-ico--${CAT_TONE[tone]}`] }, icon(CAT_ICON[cl] || 'mail', { size: 20 })),
          h('div', { class: 'gx-read__tt' },
            h('div', { class: 'kx-read__meta' }, h('span', { class: 'gx-cap' }, cl), h('span', null, fmt.long(cur.date)), cur.important ? h('span', { class: 'gx-cat gx-cat--act' }, 'Önemli') : null),
            h('h2', null, linkify(cur.subject, L)),
            h('div', { class: 'kx-read__meta' }, h('span', null, 'Gönderen ', h('b', null, linkify(`${cur.from || 'Kulüp'}${cur.role ? `, ${cur.role}` : ''}`, L))))),
          h('div', { class: 'gx-read__nav' }, i >= 0 ? h('small', { class: 'num' }, `${i + 1} / ${ibx.order.length}`) : null, navB(prev, 'down', 'Önceki mesaj (K)'), navB(next, 'down', 'Sonraki mesaj (J)')))),
      h('div', { class: 'kx-read__b' }, mailCard(cur),
        h('div', { class: 't-prose gx-read__p' }, String(cur.body || '').split(/\n{2,}/).filter((x) => x.trim()).map((para) => h('p', null, linkify(para, L)))), rich,
        actsEl ? h('div', { class: 'kx-read__acts' }, actsEl) : null,
        !actsEl && next != null ? h('div', { class: 'gx-read__nx' }, btn('Sonraki mesaj', { kind: 'ghost', size: 's', iconRight: 'down', href: `#/gelen/${next}` })) : null));
  } else reader = h('div', { class: 'kx-read' }, h('div', { class: 'kx-read__empty' }, h('span', { class: 'gx-ico gx-ico--md' }, icon('mail', { size: 22 })), h('b', null, mails.length ? 'Bir mesaj seç' : 'Gelen kutusu boş'), h('small', null, 'Önemli mesajlar Devam düğmesini durdurur.')));
  return h('div', null, pageHead({ title: 'Gelen kutusu', sub: `${mails.length} mesaj · ${unread} okunmamış${acts ? ` · ${acts} karar bekliyor` : ''}`, actions: btn('Tümünü okundu say', { kind: 'ghost', size: 's', icon: 'check', onClick: () => act.markAllRead() }) }),
    h('div', { class: ['kx-inbox', 'gx-ib', cur && params.id && 'has-open'] }, list, reader));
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
  // player requests that stop Devam (transfer request, contract running out): the way to answer, not just the text
  const pid = m.refs?.playerId; const pp = pid != null && (m.kind === 'player' || m.kind === 'contractExpiry') ? sel.player(pid) : null;
  const ours = !!pp?.own;
  if (ours && m.kind === 'player') acts.push(btn('Oyuncuyla konuş', { kind: 'pri', icon: 'mic', href: `#/oyuncu/${pid}?t=talk` }), btn('Oyuncu profili', { kind: 'ghost', href: `#/oyuncu/${pid}` }));
  if (ours && m.kind === 'contractExpiry') acts.push(btn('Sözleşme görüşmesi', { kind: 'pri', icon: 'doc', onClick: () => tr('openBid').then((f) => f && f(pid, { renew: true })) }), btn('Oyuncu profili', { kind: 'ghost', href: `#/oyuncu/${pid}` }));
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
const NEWS_TABS = [{ v: 'all', l: 'Tümü' }, { v: 'mine', l: 'Kulübüm' }, { v: 'match', l: 'Maçlar' }, { v: 'transfer', l: 'Transfer' }, { v: 'job', l: 'Hocalar' }, { v: 'cmp', l: 'Turnuva ve ödüller' }];
const NEWS_KIND_X = { ...NEWS_KIND, award: 'Ödül', record: 'Rekor', job: 'Teknik direktörler', jobRumour: 'Söylenti', jobVacancy: 'Teknik direktörler', jobOffer: 'Teknik direktörler', rumour: 'Söylenti', season: 'Sezon', derby: 'Derbi', stadium: 'Stadyum', facility: 'Tesisler', career: 'Kariyer' };
/** Our club in the story: the engine's flag when it sets one, else our club among the tagged clubs. */
const newsMine = (n) => !!(n.mine || (n.clubIds || []).includes(sel.me().club?.id));
const newsIn = (n, tab) => (tab === 'mine' ? newsMine(n) : tab === 'match' ? n.kind === 'match' || n.kind === 'derby' : tab === 'transfer' ? n.kind === 'transfer' || n.kind === 'rumour' : tab === 'job' ? /^job/.test(n.kind || '') : tab === 'cmp' ? ['award', 'competition', 'record', 'season'].includes(n.kind) : true);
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
const reportLink = (n) => ((n.fixtureId ?? n.refs?.fixtureId) != null && sel.fixture(n.fixtureId ?? n.refs?.fixtureId)?.events ? h('a', { class: 'k-link', href: `#/mac/${n.fixtureId ?? n.refs?.fixtureId}/sonuc` }, 'Maç raporu', icon('right', { size: 14 })) : null);
// News v5 (Stad): filters (category, region, importance, watch list, club/player focus, search), "new since last visit",
// results grouped per day, a context menu on every story, and a side column (last 7 days by topic, who is in the news, supporters' mood).
const NEWS_SEEN_KEY = 'menajer2_news_seen';
const newsNum = (n) => Number(String(n.id || '').replace(/\D/g, '')) || 0;
const newsFx = (n) => { const id = n.fixtureId ?? n.refs?.fixtureId; return id != null ? sel.fixture(id) : null; };
const NEWS_CAT = (n) => (n.kind === 'match' || n.kind === 'derby' ? 'match' : n.kind === 'transfer' || n.kind === 'rumour' ? 'transfer' : /^job/.test(n.kind || '') ? 'job' : ['award', 'competition', 'record', 'season'].includes(n.kind) ? 'cmp' : 'other');
const NEWS_CAT_L = { match: 'Maçlar', transfer: 'Transfer', job: 'Hocalar', cmp: 'Turnuva ve ödüller', other: 'Diğer' };
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/haberler')) ui.newsBase = null; });
/** Story ids above the base were published since the last visit; the base is taken once per visit and the store moves on. */
function newsBase(all) {
  const max = all.reduce((m, n) => Math.max(m, newsNum(n)), 0);
  if (ui.newsBase == null) {
    let s = null; try { s = Number(localStorage.getItem(NEWS_SEEN_KEY)); } catch { /* private mode */ }
    ui.newsBase = s && s <= max ? s : max;
    try { localStorage.setItem(NEWS_SEEN_KEY, String(max)); } catch { /* ignore */ }
  }
  return ui.newsBase;
}
function newsMenu(n) {
  const fx = newsFx(n); const pl = (n.playerIds || []).map((id) => sel.player(id)).filter(Boolean); const cl = (n.clubIds || []).map((id) => sel.club(id)).filter(Boolean);
  const me = sel.me().club?.id; const sl = new Set((sel.shortlist?.() || []).map((p) => p.id));
  const out = [];
  if (fx?.result && fx.events) out.push({ l: 'Maç raporu', icon: 'whistle', href: `#/mac/${fx.id}/sonuc` });
  for (const p of pl.slice(0, 2)) {
    out.push({ l: `${p.name}: profil`, icon: 'user', href: `#/oyuncu/${p.id}` });
    if (p.clubId !== me && act.toggleShortlist) out.push({ l: sl.has(p.id) ? `${p.name}: takipten çıkar` : `${p.name}: takibe al`, icon: 'eye', run: () => { const on = act.toggleShortlist(p.id); toast(on ? `${p.name} takip listesine eklendi` : `${p.name} takipten çıkarıldı`); refresh(); } });
  }
  for (const c of cl.slice(0, 2)) if (c.id !== me) out.push({ l: `${c.name} kulübünü aç`, icon: 'shield', href: `#/kulupler/${c.id}` });
  if (out.length) out.push('-');
  for (const c of cl.slice(0, 2)) out.push({ l: `Yalnız ${clubShort(c)} haberleri`, icon: 'filter', run: () => { ui.newsClub = c.id; ui.newsPl = null; ui.newsN = 30; refresh(); } });
  if (pl[0]) out.push({ l: `Yalnız ${pl[0].name} haberleri`, icon: 'filter', run: () => { ui.newsPl = pl[0].id; ui.newsClub = null; ui.newsN = 30; refresh(); } });
  return out;
}
/** Score line for a match story: home crest, result, away crest. */
function newsScore(fx, sz = 26) {
  const a = sel.club(fx.home), b = sel.club(fx.away); if (!a || !b) return null;
  const r = fx.result; const me = sel.me().club?.id;
  return h('span', { class: 'nw5-sc' }, h('span', { class: ['nw5-sc__t', a.id === me && 'is-me'] }, h('span', { class: 'ell' }, clubShort(a)), crest(a, sz)),
    h('b', { class: 'num nw5-sc__r' }, r ? `${r[0]}–${r[1]}` : '–'), h('span', { class: ['nw5-sc__t', 'is-r', b.id === me && 'is-me'] }, crest(b, sz), h('span', { class: 'ell' }, clubShort(b))));
}
function newsStory(n, o) {
  const L = { players: n.playerIds, clubs: n.clubIds }; const fx = newsFx(n); const art = fx?.result ? null : newsArt(n, false);
  const el = h('article', { class: ['nw5-it', art && 'has-art', o.isNew && 'is-new', newsMine(n) && 'is-mine'], tabindex: '0' }, art,
    h('div', { class: 'nw5-it__b' }, h('p', { class: 'nw-kick' }, h('b', null, NEWS_KIND_X[n.kind] || 'Gündem'), n.country && n.country !== o.home ? h('span', { class: 'nw5-cn' }, flag(n.country, 14), natName(n.country)) : null,
      o.isNew ? h('span', { class: 'nw5-new' }, 'Yeni') : null, o.mineTag && newsMine(n) ? h('span', { class: 'nw-mine' }, 'Kulübüm') : null),
      h('h2', null, linkify(n.title, L)), fx?.result ? newsScore(fx, 20) : null, n.body ? h('p', { class: 't-prose' }, linkify(n.body, L)) : null, reportLink(n)),
    ctxBtn(() => newsMenu(n), { title: () => n.title, label: 'Diğer işlemler' }));
  return ctxOn(el, () => newsMenu(n), { title: n.title });
}
/** Bodiless match stories of a day, as one results card. */
function newsResults(list, base) {
  return h('section', { class: 'nw5-res', 'aria-label': 'Maç sonuçları' }, h('h3', null, 'Sonuçlar', h('small', { class: 'num' }, String(list.length))),
    h('ul', { role: 'list' }, list.map((n) => { const fx = newsFx(n);
      const li = h('li', { class: [newsNum(n) > base && 'is-new', newsMine(n) && 'is-mine'], tabindex: '0' }, fx ? newsScore(fx, 22) : h('span', { class: 'nw5-sc' }, newsArt(n, false)),
        h('span', { class: 'nw5-res__h ell' }, n.title), fx?.result && fx.events ? h('a', { class: 'k-link', href: `#/mac/${fx.id}/sonuc`, 'aria-label': `Maç raporu: ${n.title}` }, icon('right', { size: 14 })) : h('span'));
      return ctxOn(li, () => newsMenu(n), { title: n.title }); })));
}
function news(params, ctx) {
  const tab = NEWS_TABS.some((t) => t.v === ctx.query?.t) ? ctx.query.t : ui.newsTab;
  const all = sel.news(); const base = newsBase(all);
  const myClub = sel.me().club; const home = myClub ? sel.club(myClub.id)?.country : null;
  const watch = new Set((sel.shortlist?.() || []).map((p) => p.id));
  const q = (ui.newsQ || '').trim().toLocaleLowerCase('tr');
  const fClub = ui.newsClub != null ? sel.club(ui.newsClub) : null, fPl = ui.newsPl != null ? sel.player(ui.newsPl) : null;
  const keep = (n) => newsIn(n, tab) && (ui.newsReg !== 'home' || !home || !n.country || n.country === home) && (ui.newsReg && ui.newsReg !== 'home' && ui.newsReg !== 'all' ? n.country === ui.newsReg : true)
    && (!ui.newsImp || (n.importance ?? n.imp ?? 1) >= 2 || newsMine(n)) && (!ui.newsWatch || (n.playerIds || []).some((id) => watch.has(id)))
    && (!fClub || (n.clubIds || []).includes(fClub.id)) && (!fPl || (n.playerIds || []).includes(fPl.id))
    && (!q || `${n.title} ${n.body || ''}`.toLocaleLowerCase('tr').includes(q));
  const items = all.filter(keep);
  const fresh = all.filter((n) => newsNum(n) > base).length;
  const countries = [...new Set(all.map((n) => n.country).filter(Boolean))].map((c) => ({ v: c, l: natName(c), n: all.filter((x) => x.country === c).length })).sort((a, b) => (b.v === home) - (a.v === home) || b.n - a.n);
  // within a day: our club first, then our country, then the bigger story; the lead is the top of the newest two days
  const weight = (n) => (newsMine(n) ? 100 : 0) + (home && n.country === home ? 10 : 0) + (n.importance ?? n.imp ?? 1) + (n.body ? 1 : 0);
  const ordered = items.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : weight(b) - weight(a)));
  const d2 = [...new Set(ordered.map((n) => n.date))].slice(0, 2);
  const lead = ordered.filter((n) => d2.includes(n.date)).reduce((m, n) => (!m || weight(n) > weight(m) ? n : m), null);
  const rest = ordered.filter((n) => n !== lead);
  const limit = ui.newsN || 30; const shown = rest.slice(0, limit);
  const days = []; for (const n of shown) { const d = days[days.length - 1]; if (d && d.date === n.date) d.list.push(n); else days.push({ date: n.date, list: [n] }); }
  const rows = days.map((d) => { const res = d.list.filter((n) => NEWS_CAT(n) === 'match' && !n.body); const st = d.list.filter((n) => !res.includes(n));
    return h('div', { class: 'nw5-day' }, h('h3', { class: 'nw-day num' }, d.date === sel.date() ? 'Bugün' : fmt.long(d.date), h('small', null, `${d.list.length} haber`)),
      st.map((n) => newsStory(n, { isNew: newsNum(n) > base, mineTag: tab !== 'mine', home })), res.length ? newsResults(res, base) : null); });
  const set = (k, v) => { ui[k] = v; ui.newsN = 30; refresh(); };
  const focus = [fClub ? chip(`Kulüp: ${fClub.name}`, { on: true, icon: 'x', onClick: () => set('newsClub', null), title: 'Süzgeci kaldır' }) : null,
    fPl ? chip(`Oyuncu: ${fPl.name}`, { on: true, icon: 'x', onClick: () => set('newsPl', null), title: 'Süzgeci kaldır' }) : null].filter(Boolean);
  const anyF = focus.length || q || ui.newsImp || ui.newsWatch || (ui.newsReg && ui.newsReg !== 'all') || tab !== 'all';
  const search = h('input', { class: 'kx-search nw5-q', type: 'search', placeholder: 'Haberlerde ara', 'aria-label': 'Haberlerde ara', value: ui.newsQ || '',
    oninput: debounceIb((e) => { ui.newsQ = e.target.value; ui.newsN = 30; refresh(); requestAnimationFrame(() => { const el = document.querySelector('.nw5-q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); }) });
  const reg = select([{ v: 'all', l: 'Tüm ülkeler' }, ...(home ? [{ v: 'home', l: `Yalnız ${natName(home)}` }] : []), ...countries.filter((c) => c.v !== home).map((c) => ({ v: c.v, l: `${c.l} (${c.n})` }))], ui.newsReg || 'all', (v) => set('newsReg', v), { label: 'Ülke' });
  const LL = lead ? { players: lead.playerIds, clubs: lead.clubIds } : null; const plate = lead ? leadPlate(lead) : null; const lfx = lead ? newsFx(lead) : null;
  const leadEl = lead ? ctxOn(h('article', { class: ['nw-lead', 'nw5-lead', plate && 'has-plate', newsNum(lead) > base && 'is-new'], 'aria-label': 'Manşet', tabindex: '0' }, plate,
    h('div', { class: 'nw-lead__b' }, h('p', { class: 'nw-kick' }, h('b', null, NEWS_KIND_X[lead.kind] || 'Gündem'), h('span', { class: 'num' }, fmt.long(lead.date)), newsNum(lead) > base ? h('span', { class: 'nw5-new' }, 'Yeni') : null),
      h('h2', null, linkify(lead.title, LL)), lfx?.result ? newsScore(lfx, 28) : null, lead.body ? h('p', { class: 'nw-lead__sf' }, linkify(lead.body, LL)) : null, reportLink(lead)),
    ctxBtn(() => newsMenu(lead), { title: () => lead.title, label: 'Diğer işlemler' })), () => newsMenu(lead), { title: lead.title }) : null;
  return h('div', { class: 'nw5' }, pageHead({ title: 'Haberler', sub: fresh ? `Son ziyaretinden beri ${fresh} yeni haber` : 'Lig, transfer ve kulüp gündemi' }),
    h('div', { class: 'nw' },
      h('div', { class: 'nw-main' },
        h('div', { class: 'nw5-bar' }, h('div', { class: 'nw5-bar__r', 'data-hscroll': '' }, seg(NEWS_TABS, tab, (v) => { ui.newsTab = v; ui.newsN = 30; go(`#/haberler?t=${v}`); }, { label: 'Haber filtresi' })),
          h('div', { class: 'nw5-bar__r nw5-bar__f' }, search, reg,
            chip('Önemli', { on: !!ui.newsImp, icon: 'star', onClick: () => set('newsImp', !ui.newsImp), title: 'Yalnız büyük haberler ve kulübün' }),
            chip('Takip listem', { on: !!ui.newsWatch, icon: 'eye', count: watch.size || null, onClick: () => set('newsWatch', !ui.newsWatch), title: 'Takip ettiğin oyuncuların haberleri' }),
            ...focus, anyF ? h('button', { type: 'button', class: 'k-link nw5-clr', onclick: () => { Object.assign(ui, { newsQ: '', newsImp: false, newsWatch: false, newsReg: 'all', newsClub: null, newsPl: null, newsTab: 'all', newsN: 30 }); go('#/haberler?t=all'); } }, 'Süzgeçleri temizle') : null),
          h('p', { class: 'nw5-sum t-xs' }, `${items.length} haber`, items.length !== all.length ? ` · toplam ${all.length}` : null)),
        leadEl,
        rows.length ? h('div', { class: 'nw-list nw5-list' }, rows) : null,
        rest.length > limit ? h('div', { class: 'nw-more' }, btn(`Daha eski haberler (${rest.length - limit})`, { kind: 'ghost', icon: 'down', onClick: () => { ui.newsN = limit + 30; refresh(); } })) : null,
        !items.length ? (all.length
          ? empty('news', 'Bu süzgeçlerle haber yok', ui.newsWatch && !watch.size ? 'Takip listen boş: Gözlem ya da arama ekranından oyuncu takibe al.' : 'Süzgeçleri gevşet ya da günleri ilerlet.', btn('Süzgeçleri temizle', { kind: 'ghost', onClick: () => { Object.assign(ui, { newsQ: '', newsImp: false, newsWatch: false, newsReg: 'all', newsClub: null, newsPl: null, newsTab: 'all' }); go('#/haberler?t=all'); } }))
          : empty('news', 'Henüz haber yok', 'Maçlar oynandıkça ve transferler yapıldıkça gündem dolacak.', btn('Devam et', { kind: 'sec', icon: 'next', onClick: () => requestAdvance('event') }))) : null),
      h('aside', { class: 'nw5-side', 'aria-label': 'Gündem özeti' }, newsWeek(all, tab), newsWho(all), newsFans())));
}
/** Last seven days by topic, as bars that filter the feed. */
function newsWeek(all, tab) {
  const from = addDays(sel.date(), -7); const wk = all.filter((n) => n.date > from);
  const cnt = {}; for (const n of wk) { const c = NEWS_CAT(n); cnt[c] = (cnt[c] || 0) + 1; }
  const mine = wk.filter(newsMine).length; const mx = Math.max(1, ...Object.values(cnt), mine);
  const row = (v, l, n) => h('li', null, h('button', { type: 'button', class: ['nw5-bars__b', tab === v && 'is-on'], onclick: () => { ui.newsTab = v; ui.newsN = 30; go(`#/haberler?t=${v}`); }, 'aria-label': `${l}: ${n}` },
    h('span', { class: 'nw5-bars__l' }, l), h('span', { class: 'nw5-bars__t' }, h('i', { style: `width:${Math.round((n / mx) * 100)}%` })), h('b', { class: 'num' }, String(n))));
  return h('section', { class: 'nw5-pn', 'aria-label': 'Son 7 gün' }, h('header', null, h('h2', null, 'Son 7 gün'), h('small', { class: 'num' }, `${wk.length} haber`)),
    wk.length ? h('ul', { class: 'nw5-bars', role: 'list' }, row('mine', 'Kulübüm', mine), ...['match', 'transfer', 'job', 'cmp'].filter((c) => cnt[c]).map((c) => row(c, NEWS_CAT_L[c], cnt[c]))) : h('p', { class: 't-xs mu' }, 'Bu hafta gündem sakin.'));
}
/** Clubs and players named most often in the last 14 days; a click narrows the feed to them. */
function newsWho(all) {
  const from = addDays(sel.date(), -14); const me = sel.me().club?.id; const cc = new Map(), pc = new Map();
  for (const n of all) if (n.date > from) { for (const id of n.clubIds || []) if (id !== me) cc.set(id, (cc.get(id) || 0) + 1); for (const id of n.playerIds || []) pc.set(id, (pc.get(id) || 0) + 1); }
  const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k);
  const clubs = top(cc, 5).map(([id, n]) => ({ c: sel.club(id), n })).filter((x) => x.c), pls = top(pc, 4).map(([id, n]) => ({ p: sel.player(id), n })).filter((x) => x.p);
  if (!clubs.length && !pls.length) return null;
  return h('section', { class: 'nw5-pn', 'aria-label': 'Gündemdekiler' }, h('header', null, h('h2', null, 'Gündemdekiler'), h('small', null, 'Son 14 gün')),
    h('ul', { class: 'nw5-who', role: 'list' }, clubs.map((x) => h('li', null, h('button', { type: 'button', onclick: () => { ui.newsClub = x.c.id; ui.newsPl = null; ui.newsN = 30; refresh(); }, title: 'Bu kulübün haberleri' }, crest(x.c, 22), h('span', { class: 'ell' }, x.c.name), h('b', { class: 'num' }, String(x.n))))),
      pls.map((x) => h('li', null, h('button', { type: 'button', onclick: () => { ui.newsPl = x.p.id; ui.newsClub = null; ui.newsN = 30; refresh(); }, title: 'Bu oyuncunun haberleri' }, face(x.p, undefined, 22), h('span', { class: 'ell' }, x.p.name), h('b', { class: 'num' }, String(x.n)))))));
}
/** Supporters: the split of moods over the recent feed, then the newest posts (all on demand). */
function newsFans() {
  const feed = sel.fanFeed ? sel.fanFeed(60) : fanFeed(); const list = Array.isArray(feed) ? feed : [];
  const c = { happy: 0, neutral: 0, angry: 0 }; for (const p of list) c[p.tone || 'neutral'] = (c[p.tone || 'neutral'] || 0) + 1;
  const tot = list.length || 1; const pc = (k) => Math.round((c[k] / tot) * 100);
  const mood = c.happy > c.angry * 1.5 ? 'Tribün memnun' : c.angry > c.happy * 1.5 ? 'Tribün huzursuz' : 'Tribün kararsız';
  const n = ui.fansAll ? 20 : 6;
  return h('section', { class: 'nw5-pn nw5-fans', 'aria-label': 'Tribünden' }, h('header', null, h('h2', null, 'Tribünden'), list.length ? h('small', null, mood) : null),
    list.length ? [h('div', { class: 'nw5-mood', role: 'img', 'aria-label': `Mutlu %${pc('happy')}, nötr %${pc('neutral')}, öfkeli %${pc('angry')}` },
      h('i', { class: 'is-happy', style: `flex:${c.happy}` }), h('i', { class: 'is-neutral', style: `flex:${c.neutral}` }), h('i', { class: 'is-angry', style: `flex:${c.angry}` })),
    h('p', { class: 'nw5-mood__l t-xs num' }, h('span', { class: 'is-happy' }, `Mutlu %${pc('happy')}`), h('span', null, `Nötr %${pc('neutral')}`), h('span', { class: 'is-angry' }, `Öfkeli %${pc('angry')}`)),
    h('ul', { class: 'nw5-fl' }, list.slice(0, n).map((p) => fanPost(p, { full: true }))),
    list.length > 6 ? h('button', { type: 'button', class: 'k-link nw5-more', onclick: () => { ui.fansAll = !ui.fansAll; refresh(); } }, ui.fansAll ? 'Daha az göster' : `Tümünü göster (${Math.min(20, list.length)})`) : null]
      : empty('heart', 'Tribün sessiz', 'İlk maçtan sonra taraftarlar konuşmaya başlar.'));
}

// ------------------------------------------------------------------ calendar
const CAL_EV_ICON = { deadline: 'clock', window: 'transfer', intl: 'flag', winter: 'flag', youth: 'squad', league: 'comps' };
const calLast = (first) => { const d = new Date(first + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
const calMon = (d) => addDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const calTry = (f, v = null) => { try { return f(); } catch { return v; } };
const calTrKey = 'menajer2_cal_training';
const calShowTr = () => { try { return localStorage.getItem(calTrKey) !== '0'; } catch { return true; } };
/** League row of a club in a competition (null outside leagues or before a ball is kicked). */
function calRow(f, oppId) {
  const c = calTry(() => sel.comp(f.compId)); if (!c || c.kind !== 'league') return null;
  const r = calTry(() => sel.table(c.id).find((x) => x.clubId === oppId)); return r && (r.p || 0) > 0 ? r : null;
}
/** Right-click / long-press menu of an agenda match. */
function calFxMenu(f) {
  const me = sel.me().club?.id; const opp = sel.club(f.home === me ? f.away : f.home); const today = sel.date();
  return [
    f.date > today ? { l: `${fmt.dm(f.date)} gününe git`, icon: 'next', run: () => requestAdvance('date', f.date) } : null,
    { l: 'Maç önü', icon: 'whistle', href: `#/mac/${f.id}` },
    { l: 'Rakip raporu', icon: 'tactic', href: '#/taktik/rakip' },
    opp ? { l: `${opp.name} kulüp sayfası`, icon: 'club', href: `#/kulupler/${opp.id}` } : null,
    '-',
    { l: 'Takvimde göster', icon: 'calendar', run: () => { ui.calMonth = f.date.slice(0, 8) + '01'; ui.calSel = f.date; refresh(); } },
  ].filter(Boolean);
}
/** Next match: who, where, when, how they stand, and the two things to do before it. */
function calNext(today) {
  const nx = sel.me().club ? sel.nextFixture() : null;
  if (!nx) return h('section', { class: 'k-pn cl6-pn cl6-next' }, empty('calendar', 'Takvimde maç yok', 'Yeni fikstür sezon başında açıklanır. Önemli tarihler aşağıda.'));
  const me = sel.me().club.id; const home = nx.home === me; const opp = sel.club(home ? nx.away : nx.home);
  const comp = calTry(() => sel.comp(nx.compId)); const row = calRow(nx, opp.id); const n = fmt.diff(today, nx.date);
  const form = calTry(() => sel.form(opp.id, 5), []) || [];
  return h('section', { class: 'k-pn cl6-pn cl6-next', 'aria-label': 'Sonraki maç' },
    h('header', { class: 'cl6-pn__h' }, h('h2', null, 'Sonraki maç'), h('small', { class: 'num' }, n === 0 ? 'Bugün' : n === 1 ? 'Yarın' : `${n} gün`)),
    h('a', { class: 'cl6-next__m', href: `#/mac/${nx.id}` }, crest(opp, 44),
      h('span', { class: 'cl6-next__t' }, h('b', null, opp.name), h('small', null, `${home ? 'İç saha' : 'Deplasman'} · ${fmt.dayName(nx.date)}, ${fmt.dm(nx.date)}`), comp ? h('small', { class: 'cl6-next__c' }, comp.name) : null)),
    h('dl', { class: 'cl6-next__k' },
      h('div', null, h('dt', null, 'Sıra'), h('dd', { class: 'num' }, row ? `${row.pos}.` : '–')),
      h('div', null, h('dt', null, 'Puan'), h('dd', { class: 'num' }, row ? String(row.pts) : '–')),
      h('div', null, h('dt', null, 'Form'), h('dd', null, form.length ? formRow(form.map((x) => x.r)) : '–'))),
    h('div', { class: 'cl6-next__a' },
      n > 0 ? btn('Maça git', { kind: 'pri', size: 's', icon: 'whistle', onClick: () => requestAdvance('match') }) : null,
      h('a', { class: 'k-btn k-btn--ghost k-btn--s', href: '#/taktik/rakip' }, h('span', null, 'Rakip raporu')),
      h('a', { class: 'k-btn k-btn--ghost k-btn--s', href: '#/taktik' }, h('span', null, 'Taktik'))));
}
/** The shown month in numbers: games, results, goals, venues, competitions; a season strip jumps between months. */
function calMonthPanel(first, today) {
  const me = sel.me().club?.id; const last = calLast(first);
  const list = me != null ? calTry(() => sel.fixtures({ clubId: me, from: first, to: last }), []) || [] : [];
  const played = list.filter((f) => f.result); const left = list.length - played.length;
  const rec = { G: 0, B: 0, M: 0 }; let gf = 0, ga = 0;
  for (const f of played) { const o = outcomeOf(f, me); if (o) rec[o]++; const us = f.home === me ? 0 : 1; gf += f.result[us]; ga += f.result[1 - us]; }
  const hm = list.filter((f) => f.home === me).length;
  const byComp = {}; for (const f of list) { const t = compTag(f) || 'Lig'; byComp[t] = (byComp[t] || 0) + 1; }
  const keys = calTry(() => sel.keyDates(fmt.diff(first, last), first), []) || [];
  // season strip: every month that holds a game of ours this season
  const all = me != null ? calTry(() => sel.fixtures({ clubId: me }), []) || [] : [];
  const months = {}; for (const f of all) { const k = f.date.slice(0, 8) + '01'; (months[k] = months[k] || { n: 0, G: 0, B: 0, M: 0 }).n++; const o = outcomeOf(f, me); if (o) months[k][o]++; }
  const mk = Object.keys(months).sort(); const max = Math.max(1, ...mk.map((k) => months[k].n));
  const nm = `${fmt.monthName(first)} ${first.slice(0, 4)}`;
  return h('section', { class: 'k-pn cl6-pn cl6-mon', 'aria-label': 'Ay özeti' },
    h('header', { class: 'cl6-pn__h' }, h('h2', null, 'Ay özeti'), h('small', null, nm)),
    list.length ? [
      h('dl', { class: 'cl6-mon__k' },
        h('div', null, h('dt', null, 'Maç'), h('dd', { class: 'num' }, String(list.length)), h('small', null, left ? `${left} oynanacak` : 'hepsi oynandı')),
        h('div', null, h('dt', null, 'G-B-M'), h('dd', { class: 'num' }, played.length ? `${rec.G}-${rec.B}-${rec.M}` : '–'), h('small', null, played.length ? `${Math.round(((rec.G * 3 + rec.B) / (played.length * 3)) * 100)}% puan` : 'henüz oynanmadı')),
        h('div', null, h('dt', null, 'Gol'), h('dd', { class: 'num' }, played.length ? `${gf}–${ga}` : '–'), h('small', null, played.length ? `averaj ${gf - ga > 0 ? '+' : ''}${gf - ga}` : '')),
        h('div', null, h('dt', null, 'İç / dış'), h('dd', { class: 'num' }, `${hm} / ${list.length - hm}`), h('small', null, Object.entries(byComp).map(([k, v]) => `${k} ${v}`).join(' · ')))),
      played.length ? h('div', { class: 'cl6-mon__bar', role: 'img', 'aria-label': `${rec.G} galibiyet, ${rec.B} beraberlik, ${rec.M} mağlubiyet` },
        h('i', { class: 'is-g', style: `flex:${rec.G}` }), h('i', { class: 'is-b', style: `flex:${rec.B}` }), h('i', { class: 'is-m', style: `flex:${rec.M}` })) : null]
      : h('p', { class: 'cl6-mute' }, me != null ? 'Bu ay maçımız yok.' : 'Bir kulüpte görev alınca maçlar burada görünür.'),
    keys.length ? h('ul', { class: 'cl6-keys', role: 'list' }, keys.map((k) => h('li', { class: k.date < today ? 'is-past' : null }, icon(CAL_EV_ICON[k.kind] || 'flag', { size: 14 }), h('span', { class: 'num' }, fmt.dm(k.date)), h('span', { class: 'ell' }, k.label)))) : null,
    mk.length > 1 ? h('div', { class: 'cl6-ssn' }, h('p', { class: 'cl6-ssn__l' }, 'Sezon ritmi'),
      h('ol', { class: 'cl6-ssn__b', 'data-hscroll': '' }, mk.map((k) => { const m = months[k]; const pl = m.G + m.B + m.M;
        return h('li', null, h('button', { type: 'button', class: [k === first && 'is-on', k === today.slice(0, 8) + '01' && 'is-now'], 'aria-label': `${fmt.monthName(k)}: ${m.n} maç${pl ? `, ${m.G}-${m.B}-${m.M}` : ''}`, 'aria-pressed': String(k === first), onclick: () => { ui.calMonth = k; ui.calSel = null; refresh(); } },
          h('span', { class: 'cl6-ssn__c' }, h('i', { style: `height:${Math.round((m.n / max) * 100)}%` }, pl ? [h('b', { class: 'is-g', style: `flex:${m.G}` }), h('b', { class: 'is-b', style: `flex:${m.B}` }), h('b', { class: 'is-m', style: `flex:${m.M}` }), m.n > pl ? h('b', { class: 'is-n', style: `flex:${m.n - pl}` }) : null] : null)),
          h('small', null, fmt.mon3(k)), h('em', { class: 'num' }, String(m.n)))); }))) : null);
}
/** Agenda: the next 45 days by week — matches and key dates; a week with three games or more is flagged. */
function calAgenda(today) {
  const me = sel.me().club?.id; const to = addDays(today, 45);
  const fx = me != null ? calTry(() => sel.fixtures({ clubId: me, played: false, from: today, to }), []) || [] : [];
  const keys = (calTry(() => sel.keyDates(45, today), []) || []).filter((k) => k.date >= today);
  const brk = (calTry(() => sel.intlBreaks(), []) || []).filter((b) => b.start >= today && b.start <= to && !keys.some((k) => k.kind === 'intl' && k.date === b.start));
  const items = [...fx.map((f) => ({ d: f.date, f })), ...keys.map((k) => { const b = k.kind === 'intl' ? (calTry(() => sel.intlBreaks(), []) || []).find((x) => x.start === k.date) : null; return { d: k.date, k: b ? { ...k, label: `${k.label} (${fmt.dm(b.start)} – ${fmt.dm(b.end)})` } : k }; }), ...brk.map((b) => ({ d: b.start, k: { kind: 'intl', label: `${b.name} (${fmt.dm(b.start)} – ${fmt.dm(b.end)})` } }))].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.f ? -1 : 1));
  const weeks = []; for (const it of items) { const w = calMon(it.d); let g = weeks.find((x) => x.w === w); if (!g) weeks.push(g = { w, items: [] }); g.items.push(it); }
  const busy = weeks.filter((g) => g.items.filter((x) => x.f).length >= 3).length;
  return h('section', { class: 'k-pn cl6-pn cl6-ag', 'aria-label': 'Yaklaşanlar' },
    h('header', { class: 'cl6-pn__h' }, h('h2', null, 'Yaklaşanlar'), h('small', null, `${fx.length} maç · 45 gün`)),
    busy ? h('p', { class: 'cl6-warn' }, icon('alert', { size: 14 }), h('span', null, `${busy} yoğun hafta: rotasyon ve dinlenme günlerini planla.`), h('a', { class: 'k-link', href: '#/antrenman' }, 'Antrenman')) : null,
    weeks.length ? h('ol', { class: 'cl6-ag__w', role: 'list' }, weeks.map((g) => { const nm = g.items.filter((x) => x.f).length;
      return h('li', { class: nm >= 3 && 'is-busy' },
        h('p', { class: 'cl6-ag__wh' }, h('span', null, g.w <= today ? 'Bu hafta' : `${fmt.dm(g.w)} – ${fmt.dm(addDays(g.w, 6))}`), nm ? h('small', { class: 'num' }, nm >= 3 ? `${nm} maç · yoğun` : `${nm} maç`) : null),
        h('ul', { role: 'list' }, g.items.map((it) => {
          const day = h('span', { class: 'cl6-ag__d' }, h('b', { class: 'num' }, fmt.dayNum(it.d)), h('small', null, fmt.day3(it.d)));
          if (it.k) return h('li', { class: 'cl6-ag__e' }, day, icon(CAL_EV_ICON[it.k.kind] || 'flag', { size: 14 }), h('span', { class: 'ell' }, it.k.label));
          const f = it.f; const home = f.home === me; const opp = sel.club(home ? f.away : f.home); const row = calRow(f, opp.id); const tag = compTag(f);
          return ctxOn(h('li', { class: 'cl6-ag__m' }, h('a', { href: `#/mac/${f.id}` }, day, crest(opp, 24),
            h('span', { class: 'cl6-ag__t' }, h('b', { class: 'ell' }, opp.name), h('small', null, home ? 'İç saha' : 'Deplasman', tag ? ` · ${tag}` : '', row ? ` · ${row.pos}. sırada` : '')),
            h('small', { class: 'cl6-ag__n num' }, fmt.rel(today, f.date))), ctxBtn(() => calFxMenu(f), { title: opp.name })), () => calFxMenu(f), { title: opp.name });
        })));
    })) : empty('calendar', 'Önümüzdeki 45 gün sakin', 'Maç ya da önemli tarih yok. Antrenman planını gözden geçirmek için iyi bir zaman.', h('a', { class: 'k-btn k-btn--ghost k-btn--s', href: '#/antrenman' }, h('span', null, 'Antrenman'))));
}
/** Takvim: month grid (src/ui/calendar.js) beside the next match, the month in numbers and the agenda. */
function calendar() {
  const today = sel.date();
  const nx = sel.me().club ? sel.nextFixture() : null;
  const first = ui.calMonth || today.slice(0, 8) + '01';
  const tr = calShowTr();
  const cal = monthCalendar({ month: first, tools: () => chip('Antrenman', { on: tr, icon: 'train', title: 'Antrenmanı takvimde göster', onClick: () => { try { localStorage.setItem(calTrKey, tr ? '0' : '1'); } catch { /* private mode */ } refresh(); } }), selected: ui.calSel || undefined, training: tr,
    onMonth: (m, d) => { ui.calMonth = m; ui.calSel = d || null; refresh(); }, onSelect: (d) => { ui.calSel = d; } });
  return h('div', null, pageHead({ title: 'Takvim', sub: `Bugün ${fmt.long(today)}`, actions: [
    btn('1 gün', { kind: 'ghost', size: 's', icon: 'next', onClick: () => requestAdvance('day') }),
    btn('Sonraki olay', { kind: 'ghost', size: 's', icon: 'flag', onClick: () => requestAdvance('event') }),
    nx && nx.date > today ? btn('Maça git', { kind: 'sec', size: 's', icon: 'whistle', onClick: () => requestAdvance('match') }) : null].filter(Boolean) }),
    h('div', { class: 'cl6' },
      h('div', { class: 'cl6-main' }, cal),
      h('aside', { class: 'cl6-side', 'aria-label': 'Takvim özeti' }, calNext(today), calAgenda(today), calMonthPanel(first, today))));
}
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/takvim')) { ui.calMonth = null; ui.calSel = null; } });

register({ id: 'home', path: 'merkez', section: 'home', title: 'Genel bakış', render: home });
register({ id: 'inbox', path: 'gelen', section: 'home', title: 'Gelen kutusu', render: inbox, scrollGroup: 'inbox' });
register({ id: 'mail', path: 'gelen/:id', section: 'home', title: 'Gelen kutusu', render: inbox, scrollGroup: 'inbox' });
register({ id: 'news', path: 'haberler', section: 'home', title: 'Haberler', render: news });
register({ id: 'calendar', path: 'takvim', section: 'home', title: 'Takvim', render: calendar });

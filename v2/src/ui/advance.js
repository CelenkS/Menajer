// "Devam" processing panel: while days run, a two-week calendar strip ticks forward (done days, the day being
// simulated, the user's matches with crests, key dates and planned training), a "today" line with yesterday's league
// results, the messages that arrived during the jump, and the club's next fixtures.
// Built once when the jump starts; each progress tick only moves the bar, and a new date updates the few nodes that
// change (cell classes, the date heading, the day line, the inbox feed). The strip is rebuilt only when the date
// leaves the visible fortnight. Styles: src/ui/css/shell.css (adv-*).
import { h, mount } from './ds/dom.js';
import { icon } from './ds/icons.js';
import { crest } from './ds/ui.js';
import { fmt, clubShort, addDays } from './ds/football.js';
import { sel } from './port.js';
import { catalogue } from './screens/training-data.js';

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MAIL_CAT = { training: 'Antrenman', trainingNote: 'Antrenman', preview: 'Rakip analizi', matchReport: 'Maç', health: 'Sağlık', injury: 'Sağlık', medical: 'Sağlık', league: 'Lig', fans: 'Taraftar', youth: 'Altyapı',
  review: 'Yönetim', board: 'Yönetim', transfer: 'Transfer', transferOffer: 'Transfer', transferReply: 'Transfer', agent: 'Menajerler', scout: 'Gözlem', staff: 'Teknik ekip', competition: 'Turnuva', squad: 'Kadro' };
const EV_ICON = { deadline: 'clock', window: 'transfer', intl: 'flag', winter: 'flag', youth: 'squad', league: 'comps' };
const wdIdx = (d) => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
const monday = (d) => addDays(d, -wdIdx(d));
const tryv = (f, v = null) => { try { return f(); } catch { return v; } };

/**
 * Open the panel. Returns { update(progress), close() }.
 * @param {string} label  heading kicker ("Günler ilerliyor")
 */
export function advancePanel(label) {
  const start = sel.date();
  const club = tryv(() => sel.me()?.club);
  const meId = club?.id ?? null;
  const tr = meId != null ? tryv(() => sel.training?.()) : null;
  const cat = tryv(() => catalogue(tr), {}) || {};
  const leagueId = club && tryv(() => sel.comp(club.compId))?.kind === 'league' ? club.compId : null;
  const inboxStart = tryv(() => sel.inbox().length, 0);
  const next = meId != null ? (tryv(() => sel.fixtures({ clubId: meId, played: false, from: start, limit: 5 }), []) || []) : [];
  const target = next[0] ? Math.max(1, fmt.diff(start, next[0].date)) : 0;

  // ---- header
  const dayName = h('span', { class: 'adv-h__d' }, DAYS[new Date(start + 'T12:00:00Z').getUTCDay()]);
  const dateTxt = h('span', { class: 'adv-h__t' }, fmt.long(start));
  const count = h('span', { class: 'adv-h__n num' }, '');
  const bar = h('i', { class: 'adv-bar__f' });
  const goal = h('small', { class: 'adv-bar__l' }, next[0] ? `Maça ${target} gün` : '');
  // ---- calendar strip (two weeks)
  const grid = h('div', { class: 'adv-cal', role: 'list', 'aria-label': 'Takvim' });
  const monthTxt = h('span', { class: 'adv-cal__m' }, '');
  let gridFrom = null; const cells = new Map();
  const oppOf = (f) => tryv(() => sel.club(f.home === meId ? f.away : f.home));
  function buildGrid(date) {
    gridFrom = monday(date); cells.clear();
    const days = tryv(() => sel.calendar(gridFrom, 14), []) || [];
    monthTxt.textContent = `${fmt.monthName(gridFrom)}${gridFrom.slice(5, 7) !== addDays(gridFrom, 13).slice(5, 7) ? ` / ${fmt.monthName(addDays(gridFrom, 13))}` : ''} ${addDays(gridFrom, 13).slice(0, 4)}`;
    const nodes = days.map((d) => {
      const m = d.items.find((x) => x.kind === 'match'); const ev = d.items.filter((x) => x.kind !== 'match');
      const opp = m ? oppOf(m.f) : null; const home = m && m.f.home === meId;
      const ss = !m && Array.isArray(d.training) ? d.training.filter((k) => k && k !== 'rest' && k !== 'match' && cat[k]).slice(0, 3) : [];
      const el = h('div', { role: 'listitem', class: ['adv-d', m && 'has-m', ev.length && 'has-e'], 'data-date': d.date, 'aria-label': `${fmt.day3(d.date)} ${fmt.dm(d.date)}${opp ? `, ${opp.name} ${home ? 'iç saha' : 'deplasman'}` : ''}${ev.length ? `, ${ev.map((x) => x.label).join(', ')}` : ''}` },
        h('span', { class: 'adv-d__n num' }, fmt.dayNum(d.date)),
        m && opp ? h('span', { class: 'adv-d__m' }, crest(opp, 22), h('b', null, (opp.abbr || clubShort(opp).slice(0, 3)).toLocaleUpperCase('tr')), h('small', null, home ? 'İ' : 'D'))
          : ev.length ? h('span', { class: 'adv-d__e', 'data-tip': ev.map((x) => x.label).join(', ') }, icon(EV_ICON[ev[0].kind] || 'flag', { size: 14 }))
            : ss.length ? h('span', { class: 'adv-d__tr', 'aria-hidden': 'true' }, ss.map((k) => h('i', { class: `tn-c--${cat[k].cat}` }))) : null,
        h('i', { class: 'adv-d__ok', 'aria-hidden': 'true' }, icon('check', { size: 12 })));
      cells.set(d.date, { el, d });
      return el;
    });
    mount(grid, nodes);
  }
  // ---- today line + league results
  const todayEl = h('p', { class: 'adv-today' });
  const resEl = h('ul', { class: 'adv-res', role: 'list' });
  // ---- inbox feed
  const feedN = h('span', { class: 'adv-sec__n num' }, '');
  const feed = h('ul', { class: 'adv-feed', role: 'list' }, h('li', { class: 'adv-feed__empty' }, 'Henüz yeni mesaj yok'));
  // ---- next fixtures
  const fixtures = next.length ? h('ul', { class: 'adv-fx', role: 'list' }, next.map((f) => {
    const opp = oppOf(f); const home = f.home === meId; const comp = tryv(() => sel.comp(f.compId));
    return h('li', null, h('span', { class: 'adv-fx__d' }, h('b', null, fmt.day3(f.date)), h('small', { class: 'num' }, fmt.dm(f.date))),
      h('span', { class: ['adv-fx__ha', home ? 'is-h' : 'is-a'], 'aria-label': home ? 'İç saha' : 'Deplasman' }, home ? 'İ' : 'D'),
      crest(opp, 24), h('span', { class: 'adv-fx__o ell' }, opp ? opp.name : ''), h('small', { class: 'adv-fx__c ell' }, comp?.short || comp?.name || ''));
  })) : h('p', { class: 'adv-mu' }, meId != null ? 'Takvimde yaklaşan maç yok.' : 'Bir kulübün başında değilsin; iş ilanlarını takip et.');

  const el = h('div', { class: 'adv', role: 'status', 'aria-live': 'polite', 'aria-label': label },
    h('div', { class: 'adv-card' },
      h('header', { class: 'adv-h' },
        h('span', { class: 'adv-h__k' }, h('span', { class: 'adv-sp', 'aria-hidden': 'true' }), label, count),
        h('h2', { class: 'adv-h__date' }, dayName, dateTxt),
        h('div', { class: 'adv-bar' }, h('span', { class: 'adv-bar__t' }, bar), goal)),
      h('div', { class: 'adv-body' },
        h('section', { class: 'adv-col' },
          h('div', { class: 'adv-cal__h' }, monthTxt),
          h('div', { class: 'adv-wd', 'aria-hidden': 'true' }, WD.map((w) => h('span', null, w))), grid,
          todayEl, resEl),
        h('section', { class: 'adv-col adv-col--r' },
          h('h3', { class: 'adv-sec' }, icon('mail', { size: 15 }), 'Gelen kutusu', feedN), feed,
          h('h3', { class: 'adv-sec' }, icon('comps', { size: 15 }), 'Sıradaki maçlar'), fixtures))));

  let cur = null;
  function setDate(date) {
    if (date === cur) return;
    const prev = cur; cur = date;
    if (!gridFrom || date < gridFrom || date >= addDays(gridFrom, 14)) buildGrid(date);
    for (const [d, c] of cells) { c.el.classList.toggle('is-done', d < date); c.el.classList.toggle('is-now', d === date); }
    dayName.textContent = DAYS[new Date(date + 'T12:00:00Z').getUTCDay()];
    dateTxt.textContent = fmt.long(date);
    const n = fmt.diff(start, date); count.textContent = n > 0 ? `${n}. gün` : '';
    // today's line: match, key dates, else the planned training
    const c = cells.get(date)?.d; const parts = [];
    if (c) {
      const m = c.items.find((x) => x.kind === 'match');
      if (m) { const o = oppOf(m.f); parts.push(`Maç günü: ${o ? o.name : ''}`); }
      for (const x of c.items) if (x.kind !== 'match') parts.push(x.label);
      if (!m && Array.isArray(c.training)) { const s = c.training.filter((k) => k && k !== 'match' && cat[k]).map((k) => (k === 'rest' ? 'Dinlenme' : cat[k].n)); if (s.length) parts.push(`Antrenman: ${[...new Set(s)].join(', ')}`); }
    }
    todayEl.textContent = parts.length ? parts.join(' · ') : 'Sakin bir gün';
    // our league's latest results: the last week's at the start, then each day's as it is played (one query per date)
    if (leagueId != null) {
      const rs0 = tryv(() => sel.fixtures({ compId: leagueId, played: true, from: prev || addDays(date, -7), to: prev || addDays(date, -1) }), []) || [];
      const last = rs0.length ? rs0[rs0.length - 1].date : null;
      const rs = rs0.filter((f) => f.date === last);
      if (rs.length) mount(resEl, [h('li', { class: 'adv-res__h' }, `Ligde ${fmt.dm(last)}`), ...rs.slice(0, 5).map((f) => h('li', null,
        h('span', { class: 'ell' }, clubShort(sel.club(f.home))), h('b', { class: 'num' }, `${f.result[0]}–${f.result[1]}`), h('span', { class: 'ell' }, clubShort(sel.club(f.away))))),
        rs.length > 5 ? h('li', { class: 'adv-res__more' }, `+${rs.length - 5} maç`) : null]);
    }
    // messages that arrived during this jump (newest first)
    const box = tryv(() => sel.inbox(), []) || [];
    const fresh = Math.max(0, box.length - inboxStart);
    if (fresh) {
      feedN.textContent = `+${fresh}`;
      mount(feed, box.slice(0, Math.min(fresh, 5)).map((m) => h('li', { class: m.important ? 'is-imp' : null }, h('span', { class: 'adv-feed__c' }, MAIL_CAT[m.kind] || 'Kulüp'), h('span', { class: 'adv-feed__s ell' }, m.subject))));
    }
  }
  setDate(start);
  document.body.append(el);
  return {
    el,
    update(d) {
      if (!d) return;
      if (d.date) setDate(d.date);
      const p = target ? Math.min(1, fmt.diff(start, d.date || start) / target) : d.maxDays ? Math.min(1, (d.days || 0) / d.maxDays) : 0;
      bar.style.setProperty('--p', String(p));
    },
    close() { el.remove(); },
  };
}

// "Devam" processing panel for multi-day advances (one-day Devam has no panel): the game runs ONE day at a time
// (src/ui/advance-run.js) and this panel shows each day as it passes, at the chosen pace: a two-week calendar strip
// (this week and the next)
// (done days ticked, the day being played lit, the target day ringed, our matches with crests, key dates, planned
// training), the date heading, a "today" line with yesterday's league results, the messages that arrived during the
// jump and the club's next fixtures. The header carries the target ("Hedef: 14 Ekim, 5 gün") and the controls:
// pace (Yavaş / Normal / Hızlı), "Atla" (no waiting), "Durdur" (stop after this day) and the mode chips
// ("1 gün" = stop after this day, "Maça git", "Sonraki olay", "Şu güne git…"); a future day in the strip is a target too.
// Built once when the jump starts; each day updates the few nodes that change (the strip is rebuilt when a week starts). Styles: src/ui/css/shell.css (adv-*).
import { h, mount } from './ds/dom.js';
import { icon } from './ds/icons.js';
import { crest } from './ds/ui.js';
import { fmt, clubShort, addDays } from './ds/football.js';
import { sel } from './port.js';
import { catalogue } from './screens/training-data.js';
import { ADV_PACE } from './advance-run.js';
import { tl, tx } from '../i18n/i18n.js';

const WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MAIL_CAT = { training: 'Antrenman', trainingNote: 'Antrenman', preview: 'Rakip analizi', matchReport: 'Maç', health: 'Sağlık', injury: 'Sağlık', medical: 'Sağlık', league: 'Lig', fans: 'Taraftar', youth: 'Altyapı',
  review: 'Yönetim', board: 'Yönetim', transfer: 'Transfer', transferOffer: 'Transfer', transferReply: 'Transfer', agent: 'Menajerler', scout: 'Gözlem', staff: 'Teknik ekip', competition: 'Turnuva', squad: 'Kadro' };
const EV_ICON = { deadline: 'clock', window: 'transfer', intl: 'flag', winter: 'flag', youth: 'squad', league: 'comps' };
const PACES = [['slow', 'Yavaş'], ['normal', 'Normal'], ['fast', 'Hızlı']];
const wdIdx = (d) => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
const monday = (d) => addDays(d, -wdIdx(d));
const tryv = (f, v = null) => { try { return f(); } catch { return v; } };

/** The next key date (deadline, window, break...) after `from`, or null. */
export function nextKeyDate(from) {
  const ks = tryv(() => sel.keyDates(120), []) || [];
  return ks.find((k) => k.date > from) || null;
}

/**
 * Open the panel. Returns { el, day(r), update(progress), close() }.
 * @param {string} label  heading kicker ("Günler ilerliyor")
 * @param {import('./advance-run.js').AdvCtl} [ctl]  the running advance (mode, until, pace, cancel, paused); the controls change it
 * @param {{ onPace?:(k:string) => void, pickDate?:() => void }} [hooks]
 */
export function advancePanel(label, ctl = { mode: 'match', pace: 0 }, hooks = {}) {
  const start = sel.date();
  const club = tryv(() => sel.me()?.club);
  const meId = club?.id ?? null;
  const tr = meId != null ? tryv(() => sel.training?.()) : null;
  const cat = tryv(() => catalogue(tr), {}) || {};
  const leagueId = club && tryv(() => sel.comp(club.compId))?.kind === 'league' ? club.compId : null;
  const inboxStart = tryv(() => sel.inbox().length, 0);
  const next = meId != null ? (tryv(() => sel.fixtures({ clubId: meId, played: false, from: start, limit: 5 }), []) || []) : [];
  const oppOf = (f) => tryv(() => sel.club(f.home === meId ? f.away : f.home));

  // ---- header
  const dayName = h('span', { class: 'adv-h__d' }, fmt.dayName(start));
  const dateTxt = h('span', { class: 'adv-h__t' }, fmt.long(start));
  const dateBox = h('h2', { class: 'adv-h__date' }, dayName, dateTxt);
  const count = h('span', { class: 'adv-h__n num' }, '');
  const bar = h('i', { class: 'adv-bar__f' });
  const goal = h('small', { class: 'adv-bar__l' }, '');
  // ---- controls
  const paceBtns = PACES.map(([k, l]) => h('button', { type: 'button', class: 'adv-pace__b', 'aria-pressed': 'false', 'data-k': k, onclick: () => setPace(k) }, l));
  const skipBtn = h('button', { type: 'button', class: 'adv-pace__b adv-pace__skip', 'aria-pressed': 'false', 'data-tip': 'Beklemeden ilerle (Boşluk)', onclick: () => setPace('instant') }, icon('bolt', { size: 14 }), 'Atla');
  const stopBtn = h('button', { type: 'button', class: 'k-btn k-btn--sec k-btn--s adv-stop', 'data-tip': 'Bu günün sonunda dur (Esc)', onclick: () => stop() }, icon('pause', { size: 14 }), h('span', null, 'Durdur'));
  const modeBtn = (m, l, ic) => h('button', { type: 'button', class: 'adv-mode__b', 'data-m': m, 'aria-pressed': 'false', onclick: () => setMode(m) }, icon(ic, { size: 14 }), l);
  const modes = h('div', { class: 'adv-mode', role: 'group', 'aria-label': 'Nereye kadar' },
    modeBtn('day', '1 gün', 'next'), next.length ? modeBtn('match', 'Maça git', 'whistle') : null, modeBtn('event', 'Sonraki olay', 'flag'),
    h('button', { type: 'button', class: 'adv-mode__b', 'data-m': 'date', 'aria-pressed': 'false', onclick: () => hooks.pickDate?.() }, icon('calendar', { size: 14 }), 'Şu güne git…'));

  // ---- calendar strip (two weeks)
  const grid = h('div', { class: 'adv-cal', role: 'list', 'aria-label': 'Takvim' });
  const monthTxt = h('span', { class: 'adv-cal__m' }, '');
  let gridFrom = null; const cells = new Map();
  function buildGrid(date) {
    gridFrom = monday(date); cells.clear();
    const days = tryv(() => sel.calendar(gridFrom, 14), []) || [];
    monthTxt.textContent = `${fmt.monthName(gridFrom)}${gridFrom.slice(5, 7) !== addDays(gridFrom, 13).slice(5, 7) ? ` / ${fmt.monthName(addDays(gridFrom, 13))}` : ''} ${addDays(gridFrom, 13).slice(0, 4)}`;
    const nodes = days.map((d) => {
      const m = d.items.find((x) => x.kind === 'match'); const ev = d.items.filter((x) => x.kind !== 'match');
      const opp = m ? oppOf(m.f) : null; const home = m && m.f.home === meId;
      const ss = !m && Array.isArray(d.training) ? d.training.filter((k) => k && k !== 'rest' && k !== 'match' && cat[k]).slice(0, 3) : [];
      const el = h('button', { type: 'button', role: 'listitem', class: ['adv-d', m && 'has-m', ev.length && 'has-e'], 'data-date': d.date, 'data-tip': d.date > cur ? 'Bu güne kadar ilerle' : null,
        onclick: () => { if (d.date > cur) setTarget(d.date); },
        'aria-label': `${fmt.day3(d.date)} ${fmt.dm(d.date)}${opp ? `, ${opp.name} ${home ? 'iç saha' : 'deplasman'}` : ''}${ev.length ? `, ${ev.map((x) => x.label).join(', ')}` : ''}` },
        h('span', { class: 'adv-d__n num' }, fmt.dayNum(d.date)),
        m && opp ? h('span', { class: 'adv-d__m' }, crest(opp, 22), h('b', null, (opp.abbr || clubShort(opp).slice(0, 3)).toLocaleUpperCase('tr')), h('small', null, home ? tl('İ', 'H') : tl('D', 'A')))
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
      h('span', { class: ['adv-fx__ha', home ? 'is-h' : 'is-a'], 'aria-label': home ? 'İç saha' : 'Deplasman' }, home ? tl('İ', 'H') : tl('D', 'A')),
      crest(opp, 24), h('span', { class: 'adv-fx__o ell' }, opp ? opp.name : ''), h('small', { class: 'adv-fx__c ell' }, comp?.short || comp?.name || ''));
  })) : h('p', { class: 'adv-mu' }, meId != null ? 'Takvimde yaklaşan maç yok.' : 'Bir kulübün başında değilsin; iş ilanlarını takip et.');

  const el = h('div', { class: 'adv', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
    h('div', { class: 'adv-card' },
      h('header', { class: 'adv-h' },
        h('span', { class: 'adv-h__k', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'adv-sp', 'aria-hidden': 'true' }), label, count),
        dateBox,
        h('div', { class: 'adv-bar' }, h('span', { class: 'adv-bar__t' }, bar), goal),
        h('div', { class: 'adv-ctl' },
          modes,
          h('div', { class: 'adv-pace', role: 'group', 'aria-label': 'Hız' }, paceBtns, skipBtn),
          stopBtn)),
      h('div', { class: 'adv-body' },
        h('section', { class: 'adv-col' },
          h('div', { class: 'adv-cal__h' }, monthTxt, h('small', { class: 'adv-cal__hint' }, 'İleri bir güne dokun: hedef olur')),
          h('div', { class: 'adv-wd', 'aria-hidden': 'true' }, WD.map((w) => h('span', null, w))), grid,
          todayEl, resEl),
        h('section', { class: 'adv-col adv-col--r' },
          h('h3', { class: 'adv-sec' }, icon('mail', { size: 15 }), 'Gelen kutusu', feedN), feed,
          h('h3', { class: 'adv-sec' }, icon('comps', { size: 15 }), 'Sıradaki maçlar'), fixtures))));

  // ---- target: where this run ends (for the bar, the ringed cell and the goal text)
  function targetDate() {
    if (ctl.mode === 'date') return ctl.until;
    if (ctl.mode === 'match') return next[0]?.date || null;
    if (ctl.mode === 'event') return nextKeyDate(cur || start)?.date || null;
    return cur ? addDays(cur, 1) : addDays(start, 1);
  }
  function drawTarget() {
    const t = targetDate();
    for (const [d, c] of cells) c.el.classList.toggle('is-target', d === t);
    for (const b of modes.querySelectorAll('[data-m]')) b.setAttribute('aria-pressed', String(b.dataset.m === ctl.mode));
    const left = t ? Math.max(0, fmt.diff(cur || start, t)) : null;
    if (ctl.cancel) goal.textContent = 'Bu günün sonunda duruluyor';
    else if (ctl.mode === 'match' && next[0]) { const o = oppOf(next[0]); goal.textContent = o ? tl('Maça {n} gün: {o}', 'Match in {n} days: {o}', { n: left, o: clubShort(o) }) : tl('Maça {n} gün', 'Match in {n} days', { n: left }); }
    else if (ctl.mode === 'event') { const k = nextKeyDate(cur || start); goal.textContent = k ? tl('{l}: {n} gün', '{l}: {n} days', { l: tx(k.label), n: left }) : 'Sonraki olaya kadar'; }
    else if (ctl.mode === 'date' && t) goal.textContent = tl('Hedef {d}: {n} gün', 'Target {d}: {n} days', { d: fmt.dm(t), n: left });
    else goal.textContent = 'Bu günün sonunda durulacak';
    const total = t ? Math.max(1, fmt.diff(start, t)) : 0;
    bar.style.setProperty('--p', String(total ? Math.min(1, fmt.diff(start, cur || start) / total) : 0));
  }
  function setPace(k) {
    ctl.pace = ADV_PACE[k] ?? ADV_PACE.normal;
    for (const b of paceBtns) b.setAttribute('aria-pressed', String(b.dataset.k === k));
    skipBtn.setAttribute('aria-pressed', String(k === 'instant'));
    if (k !== 'instant') hooks.onPace?.(k);
  }
  function setMode(m) { ctl.mode = m; ctl.cancel = false; drawTarget(); }
  function setTarget(d) { ctl.mode = 'date'; ctl.until = d; ctl.cancel = false; drawTarget(); }
  function stop() { ctl.cancel = true; stopBtn.disabled = true; drawTarget(); }
  const paceKey = Object.entries(ADV_PACE).find(([, v]) => v === ctl.pace)?.[0] || 'normal';
  for (const b of paceBtns) b.setAttribute('aria-pressed', String(b.dataset.k === paceKey));
  skipBtn.setAttribute('aria-pressed', String(paceKey === 'instant'));

  let cur = null;
  function setDate(date) {
    if (date === cur) return;
    const prev = cur; cur = date;
    // the strip shows the current week and the next one: it moves on when a new week starts
    if (!gridFrom || date < gridFrom || date >= addDays(gridFrom, 7)) buildGrid(date);
    for (const [d, c] of cells) { c.el.classList.toggle('is-done', d < date); c.el.classList.toggle('is-now', d === date); c.el.setAttribute('data-tip', d > date ? 'Bu güne kadar ilerle' : ''); }
    dayName.textContent = fmt.dayName(date);
    dateTxt.textContent = fmt.long(date);
    if (prev) { dateBox.classList.remove('is-tick'); void dateBox.offsetWidth; dateBox.classList.add('is-tick'); }
    const n = fmt.diff(start, date); count.textContent = n > 0 ? tl('{n}. gün', 'Day {n}', { n }) : '';
    // today's line: match, key dates, else the planned training
    const c = cells.get(date)?.d; const parts = [];
    if (c) {
      const m = c.items.find((x) => x.kind === 'match');
      if (m) { const o = oppOf(m.f); parts.push(tl('Maç günü: {o}', 'Match day: {o}', { o: o ? o.name : '' })); }
      for (const x of c.items) if (x.kind !== 'match') parts.push(tx(x.label));
      if (!m && Array.isArray(c.training)) { const s = c.training.filter((k) => k && k !== 'match' && cat[k]).map((k) => tx(k === 'rest' ? 'Dinlenme' : cat[k].n)); if (s.length) parts.push(tl('Antrenman: {l}', 'Training: {l}', { l: [...new Set(s)].join(', ') })); }
    }
    todayEl.textContent = parts.length ? parts.join(' · ') : 'Sakin bir gün';
    // our league's latest results: the last week's at the start, then each day's as it is played (one query per date)
    if (leagueId != null) {
      const rs0 = tryv(() => sel.fixtures({ compId: leagueId, played: true, from: prev || addDays(date, -7), to: prev || addDays(date, -1) }), []) || [];
      const last = rs0.length ? rs0[rs0.length - 1].date : null;
      const rs = rs0.filter((f) => f.date === last);
      if (rs.length) mount(resEl, [h('li', { class: 'adv-res__h' }, tl('Ligde {d}', 'League, {d}', { d: fmt.dm(last) })), ...rs.slice(0, 5).map((f) => h('li', null,
        h('span', { class: 'ell' }, clubShort(sel.club(f.home))), h('b', { class: 'num' }, `${f.result[0]}–${f.result[1]}`), h('span', { class: 'ell' }, clubShort(sel.club(f.away))))),
        rs.length > 5 ? h('li', { class: 'adv-res__more' }, tl('+{n} maç', '+{n} more', { n: rs.length - 5 })) : null]);
    }
    // messages that arrived during this jump (newest first; the newest day's are lit)
    const box = tryv(() => sel.inbox(), []) || [];
    const fresh = Math.max(0, box.length - inboxStart);
    if (fresh) {
      feedN.textContent = `+${fresh}`;
      mount(feed, box.slice(0, Math.min(fresh, 5)).map((m) => h('li', { class: [m.important && 'is-imp', m.date === date && 'is-new'] }, h('span', { class: 'adv-feed__c' }, MAIL_CAT[m.kind] || 'Kulüp'), h('span', { class: 'adv-feed__s ell' }, m.subject))));
    }
    drawTarget();
  }
  setDate(start);
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); }
    else if (e.key === ' ' && !(e.target instanceof Element && e.target.closest('button,a,input'))) { e.preventDefault(); e.stopPropagation(); setPace('instant'); }
  };
  document.addEventListener('keydown', onKey, true);
  document.body.append(el);
  // focus the card, not a control: Space then means "Atla" (a focused Durdur button would take it as a click)
  const card = el.querySelector('.adv-card'); card.tabIndex = -1;
  requestAnimationFrame(() => card.focus({ preventScroll: true }));
  return {
    el,
    /** One day done (StopInfo from the game). */
    day(r) { setDate(sel.date()); if (r && r.stop && r.stop !== 'day') goal.textContent = 'Karar bekleyen bir konu var'; },
    /** Progress tick inside a day (the port's 'progress' topic): only the date. */
    update(d) { if (d && d.date) setDate(d.date); },
    refresh: drawTarget,
    close() { document.removeEventListener('keydown', onKey, true); el.remove(); },
  };
}

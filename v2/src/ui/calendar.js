// Month calendar: our fixtures (crest, home/away, result), key dates (transfer deadlines, window opening, league start,
// youth intake, winter break), international breaks (shaded span) and the planned training as category dots.
// Clicking a day selects it; the day line below says what is on and, for a future day, offers "Bu güne git"
// (and "Maça git" on a match day). Used by the Takvim screen (#/takvim, src/ui/screens/home.js) and by the
// calendar sheet that the top bar date, the Devam menu ("Şu güne git…") and the advance panel open.
// Going forward is asked for with a window event 'mj-advance' {mode, until}; src/ui/app.js runs it (no import cycle).
// Styles: src/ui/css/shell.css (mc-*).
import { h, mount } from './ds/dom.js';
import { icon } from './ds/icons.js';
import { crest } from './ds/ui.js';
import { sheet } from './ds/overlay.js';
import { fmt, clubShort, addDays } from './ds/football.js';
import { sel } from './port.js';
import { catalogue } from './screens/training-data.js';
import { up } from '../i18n/i18n.js';

const WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const EV_ICON = { deadline: 'clock', window: 'transfer', intl: 'flag', winter: 'flag', youth: 'squad', league: 'comps' };
const tryv = (f, v = null) => { try { return f(); } catch { return v; } };
const wdIdx = (d) => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
const monthOf = (d) => d.slice(0, 8) + '01';
/** G / B / M for our side of a played fixture (penalties decide a draw). */
export function outcomeOf(f, meId) {
  if (!f || !f.result) return null;
  const us = f.home === meId ? 0 : 1; const a = f.result[us], b = f.result[1 - us];
  if (a === b && f.res?.pens) { const p = f.res.pens; const pu = us === 0 ? p.h ?? p[0] : p.a ?? p[1]; const po = us === 0 ? p.a ?? p[1] : p.h ?? p[0]; if (pu != null && po != null && pu !== po) return pu > po ? 'G' : 'M'; }
  return a > b ? 'G' : a < b ? 'M' : 'B';
}
const OUT_WORD = { G: 'galibiyet', B: 'beraberlik', M: 'mağlubiyet' };
/** Short tag for a non-league fixture (league games carry none). */
export function compTag(f) {
  const c = tryv(() => sel.comp(f.compId)); if (!c || c.kind === 'league') return null;
  return c.kind === 'cup' ? 'Kupa' : c.kind === 'supercup' ? 'Süper Kupa' : c.kind === 'continental' ? 'Avrupa' : (c.short || c.name || null);
}
const shiftMonth = (first, n) => { const d = new Date(first + 'T12:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

/** Ask the shell to advance. @param {'day'|'date'|'match'|'event'} mode @param {string} [until] */
export function requestAdvance(mode, until) { dispatchEvent(new CustomEvent('mj-advance', { detail: { mode, until: until || null } })); }

/** Everything known about the days of one 6-week page (one port call per page). */
function pageData(first) {
  const start = addDays(first, -wdIdx(first));
  const meId = tryv(() => sel.me()?.club?.id);
  const days = tryv(() => sel.calendar(start, 42), []) || [];
  const tr = meId != null ? tryv(() => sel.training?.()) : null;
  const cat = tryv(() => catalogue(tr), {}) || {};
  const breaks = tryv(() => sel.intlBreaks?.(), []) || [];
  return { start, meId, days, cat, breaks };
}

/**
 * Month view. Re-renders itself in place when the month or the selection changes.
 * @param {{ month?:string, selected?:string, compact?:boolean, onGo?:(mode:string, date?:string) => void, label?:string }} [o]
 */
export function monthCalendar(o = {}) {
  const today = sel.date();
  const st = { first: monthOf(o.month || today), sel: o.selected || null };
  const root = h('div', { class: ['mc', o.compact && 'mc--compact'] });
  const go = (mode, d) => (o.onGo ? o.onGo(mode, d) : requestAdvance(mode, d));
  const showTr = o.training !== false;
  // the page lets its side panels follow the month; the sheet just redraws
  const setMonth = (first) => { st.first = first; if (o.onMonth) o.onMonth(first, st.sel); else draw(); };
  const pick = (d) => { st.sel = d; o.onSelect?.(d); draw(); requestAnimationFrame(() => root.querySelector(`.mc-d[data-date="${d}"]`)?.focus()); };

  function draw() {
    const { meId, days, cat, breaks } = pageData(st.first);
    const month = st.first.slice(5, 7);
    const oppOf = (f) => tryv(() => sel.club(f.home === meId ? f.away : f.home));
    const brk = (d) => breaks.find((b) => d >= b.start && d <= b.end);
    const cells = days.map((d) => {
      const m = d.items.find((x) => x.kind === 'match'); const ev = d.items.filter((x) => x.kind !== 'match');
      const opp = m ? oppOf(m.f) : null; const home = m && m.f.home === meId; const b = brk(d.date);
      const ss = showTr && !m && d.date >= today && Array.isArray(d.training) ? d.training.filter((k) => k && k !== 'rest' && k !== 'match' && cat[k]).slice(0, 3) : [];
      const res = m && m.f.result ? `${m.f.result[home ? 0 : 1]}–${m.f.result[home ? 1 : 0]}` : null;
      const out = m ? outcomeOf(m.f, meId) : null; const tag = m ? compTag(m.f) : null;
      const label = `${fmt.dayName(d.date)} ${fmt.long(d.date)}${opp ? `, ${opp.name} ${home ? 'iç saha' : 'deplasman'}${tag ? ` (${tag})` : ''}${res ? ` ${res} ${OUT_WORD[out] || ''}` : ''}` : ''}${ev.length ? `, ${ev.map((x) => x.label).join(', ')}` : ''}${b ? `, ${b.name}` : ''}`;
      return h('button', { type: 'button', role: 'gridcell', class: ['mc-d', d.date.slice(5, 7) !== month && 'is-out', d.date === today && 'is-today', d.date < today && 'is-past', m && 'has-m', out && `mc-d--${out.toLowerCase()}`, ev.length && 'has-e', b && 'is-brk', st.sel === d.date && 'is-sel'],
        'aria-label': label, 'aria-selected': st.sel === d.date ? 'true' : 'false', 'data-date': d.date,
        tabindex: d.date === (st.sel || today) ? '0' : '-1',
        onclick: () => { if (st.sel === d.date && d.date > today) { go('date', d.date); return; } pick(d.date); } },
      h('span', { class: 'mc-n num' }, fmt.dayNum(d.date), d.date === today ? h('small', null, 'Bugün') : null),
      m && opp ? h('span', { class: 'mc-m' }, crest(opp, o.compact ? 22 : 28), h('span', { class: 'mc-m__t' }, h('b', null, up(opp.abbr || clubShort(opp).slice(0, 3))), res ? h('small', { class: ['mc-m__r', out && `is-${out.toLowerCase()}`] }, h('i', null, out), res) : h('small', null, home ? 'İç saha' : 'Deplasman'), !o.compact && tag ? h('em', { class: 'mc-m__c' }, tag) : null)) : null,
      ev.length ? h('span', { class: 'mc-e' }, icon(EV_ICON[ev[0].kind] || 'flag', { size: 12 }), h('span', { class: 'mc-e__t' }, ev[0].label)) : null,
      !ev.length && b && b.start === d.date ? h('span', { class: 'mc-e mc-e--b' }, icon('flag', { size: 12 }), h('span', { class: 'mc-e__t' }, b.name)) : null,
      // full page: the day's sessions in words (dots alone say nothing without a key); compact sheet keeps the dots
      !o.compact && ss.length ? h('span', { class: 'mc-trt', 'aria-hidden': 'true' }, [...new Set(ss.map((k) => cat[k].n))].map((n) => h('span', { class: `tn-c--${cat[ss.find((k) => cat[k].n === n)].cat}` }, h('i'), n))) : null,
      showTr && !o.compact && !m && !ss.length && d.date >= today && Array.isArray(d.training) && d.training.length && d.training.every((k) => !k || k === 'rest') ? h('span', { class: 'mc-trt is-rest', 'aria-hidden': 'true' }, 'Dinlenme') : null,
      ss.length ? h('span', { class: ['mc-tr', !o.compact && 'mc-tr--alt'], 'aria-hidden': 'true' }, ss.map((k) => h('i', { class: `tn-c--${cat[k].cat}` }))) : null);
    });
    // the selected day's line and its actions
    const sd = st.sel && days.find((d) => d.date === st.sel);
    let detail = h('p', { class: 'mc-hint' }, icon('info', { size: 14 }), 'İleri bir güne dokun: o güne kadar gün gün ilerlenir. Bir karar ya da maç çıkarsa ilerleme orada durur.');
    if (sd) {
      const m = sd.items.find((x) => x.kind === 'match'); const opp = m ? oppOf(m.f) : null; const b = brk(sd.date);
      const lines = [];
      const comp = m ? tryv(() => sel.comp(m.f.compId)) : null;
      const row = m && comp?.kind === 'league' && !m.f.result ? tryv(() => sel.table(comp.id).find((x) => x.clubId === opp?.id)) : null;
      if (m && opp) lines.push(h('li', null, crest(opp, 20), h('span', null, `${m.f.home === meId ? 'İç saha' : 'Deplasman'}: ${opp.name}`, comp ? h('small', { class: 'mc-sel__c' }, comp.name, row && (row.p || 0) > 0 ? ` · ${row.pos}. sırada` : '') : null), m.f.result ? h('b', { class: 'num' }, `${m.f.result[m.f.home === meId ? 0 : 1]}–${m.f.result[m.f.home === meId ? 1 : 0]}`) : null));
      for (const x of sd.items) if (x.kind !== 'match') lines.push(h('li', null, icon(EV_ICON[x.kind] || 'flag', { size: 16 }), h('span', null, x.label)));
      if (b) lines.push(h('li', null, icon('flag', { size: 16 }), h('span', null, `${b.name} (${fmt.dm(b.start)} – ${fmt.dm(b.end)})`)));
      if (showTr && !m && Array.isArray(sd.training) && sd.date >= today) { const s = [...new Set(sd.training.filter((k) => k && k !== 'match' && cat[k]).map((k) => (k === 'rest' ? 'Dinlenme' : cat[k].n)))]; if (s.length) lines.push(h('li', null, icon('train', { size: 16 }), h('span', null, `Antrenman: ${s.join(', ')}`))); }
      const n = fmt.diff(today, sd.date);
      detail = h('div', { class: 'mc-sel' },
        h('div', { class: 'mc-sel__h' }, h('b', null, `${fmt.dayName(sd.date)}, ${fmt.long(sd.date)}`), h('small', null, fmt.rel(today, sd.date))),
        lines.length ? h('ul', { class: 'mc-sel__l', role: 'list' }, lines) : h('p', { class: 'mc-sel__q' }, n > 0 ? 'Takvimde bir şey yok; sakin bir gün.' : 'Sakin bir gündü.'),
        h('div', { class: 'mc-sel__a' },
          n > 0 ? h('button', { type: 'button', class: 'k-btn k-btn--pri', 'data-test': 'cal-go', onclick: () => go('date', sd.date) }, icon('next', { size: 16 }), h('span', null, 'Bu güne git'), h('small', { class: 'num' }, `${n} gün`)) : null,
          n > 0 && m && !m.f.result ? h('button', { type: 'button', class: 'k-btn k-btn--sec', onclick: () => go('match') }, icon('whistle', { size: 16 }), h('span', null, 'Maça git')) : null,
          m && m.f.result ? h('a', { class: 'k-btn k-btn--ghost', href: `#/mac/${m.f.id}/sonuc`, onclick: () => o.onLink?.() }, h('span', null, 'Maç raporu')) : null,
          m && !m.f.result && n > 0 ? h('a', { class: 'k-btn k-btn--ghost', href: '#/taktik/rakip', onclick: () => o.onLink?.() }, h('span', null, 'Rakip raporu')) : null));
    }
    mount(root,
      h('div', { class: 'mc-h' },
        h('button', { type: 'button', class: 'k-ibtn', 'aria-label': 'Önceki ay', 'data-tip': 'Önceki ay', onclick: () => setMonth(shiftMonth(st.first, -1)) }, icon('left')),
        h('h3', { class: 'mc-h__t' }, `${fmt.monthName(st.first)} ${st.first.slice(0, 4)}`),
        h('button', { type: 'button', class: 'k-ibtn', 'aria-label': 'Sonraki ay', 'data-tip': 'Sonraki ay', onclick: () => setMonth(shiftMonth(st.first, 1)) }, icon('right')),
        st.first !== monthOf(today) ? h('button', { type: 'button', class: 'k-btn k-btn--ghost k-btn--s', onclick: () => setMonth(monthOf(today)) }, h('span', null, 'Bugün')) : null,
        h('ul', { class: 'mc-key', 'aria-hidden': 'true' }, h('li', null, h('i', { class: 'mc-key__m' }), 'Maç'), h('li', null, h('i', { class: 'mc-key__e' }), 'Önemli tarih'), h('li', null, h('i', { class: 'mc-key__b' }), 'Milli ara'), !o.compact ? h('li', null, h('i', { class: 'mc-key__w' }), 'G / B / M') : null),
        o.tools ? o.tools() : null),
      detail,
      h('div', { class: 'mc-wd', 'aria-hidden': 'true' }, WD.map((w) => h('span', null, w))),
      h('div', { class: 'mc-g', role: 'grid', 'aria-label': o.label || 'Aylık takvim', onkeydown: keyNav }, cells));
  }
  // arrow keys walk the days (a step past the page turns the month), Home/End the week
  function keyNav(e) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const cur = e.target.closest?.('.mc-d'); if (!cur) return;
    let n = step;
    if (e.key === 'Home') n = -wdIdx(cur.dataset.date); else if (e.key === 'End') n = 6 - wdIdx(cur.dataset.date);
    if (n == null) return;
    e.preventDefault();
    const d = addDays(cur.dataset.date, n);
    if (!root.querySelector(`.mc-d[data-date="${d}"]`)) {
      st.first = monthOf(d); st.sel = d; o.onSelect?.(d);
      if (o.onMonth) { o.onMonth(st.first, d); requestAnimationFrame(() => document.querySelector(`.mc-d[data-date="${d}"]`)?.focus()); return; }
    }
    pick(d);
  }
  draw();
  return root;
}

let open = null;
/** The calendar as a sheet (top bar date, Devam menu "Şu güne git…", advance panel). */
export function openCalendar(o = {}) {
  if (open) open.close();
  document.querySelectorAll('#toasts .k-toast').forEach((t) => t.remove());
  const sh = sheet({ title: o.title || 'Takvim', size: 'l', cls: 'mc-sheet', onClose: () => { if (open === sh) open = null; o.onClose?.(); } },
    o.intro ? h('p', { class: 'k-sh__p mc-intro' }, o.intro) : null,
    monthCalendar({ compact: true, month: o.month, selected: o.selected, onLink: () => sh.close(), onGo: (mode, d) => { sh.close(); (o.onGo || requestAdvance)(mode, d); } }),
    h('div', { class: 'k-sh__f mc-f' }, h('a', { class: 'k-link', href: '#/takvim', onclick: () => sh.close() }, 'Takvim sayfası', icon('right', { size: 14 }))));
  open = sh;
  return sh;
}

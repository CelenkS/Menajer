// Antrenman: weekly plan (7 days x 3 sessions, daily load against the risk line, what each session does and costs)
// and individual development (focus area and intensity per player). Rules shown to the player: injury risk from
// training exists only when a day's load is above 4; intensity changes development and risk by fixed amounts.
import { h, icon, btn, panel, pageHead, posChip, seg, select, empty, crest, tag } from '../ds/ui.js';
import { sheet, toast } from '../ds/overlay.js';
import { table } from '../ds/table.js';
import { fmt, addDays, POS_ORDER, clubShort } from '../ds/football.js';
import { sel, act, meta } from '../port.js';
import { delegBar, guard } from './delegation.js';
import { register } from '../router.js';
import { catalogue, CATS, INTENSITY, loadWord, AREAS_TR } from './training-data.js';
import { devBar } from './squad.js';
import { progressScreen } from './progress.js';
import { famData } from './familiarity.js';

const ui = { pick: { d: 0, i: 0 } };
const DAY3 = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const DAYN = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const SLOT = ['1. seans', '2. seans', 'Ek seans'];
const INT_MULT = { low: 0.75, normal: 1, high: 1.3 };
/** An empty slot: null in the mock, 'rest' in the game's schedule (slots 2 and 3). */
const isEmpty = (sid, i) => !sid || (i > 0 && sid === 'rest');
const EMPTY = () => (meta.kind === 'game' ? 'rest' : null);

function weekStart(iso) { const d = new Date(`${iso}T12:00:00Z`); return addDays(iso, -((d.getUTCDay() + 6) % 7)); }
function catClass(c) { return `k-cat--${c || 'x'}`; }
function loadDots(l) { return h('span', { class: 'tn-dots', 'aria-label': `Yük: ${loadWord(l)}` }, [1, 2, 3].map((k) => h('i', { class: l >= k ? 'is-on' : l > k - 1 ? 'is-half' : '' }))); }

/** Everything the two training views need, in one place. */
function model() {
  const t = sel.training();
  const S = catalogue(t);
  const me = sel.me().club;
  const mon = weekStart(sel.date());
  const dates = DAY3.map((_, i) => addDays(mon, i));
  const fx = sel.fixtures({ clubId: me.id, from: dates[0], to: dates[6] });
  const matchOn = (d) => fx.find((f) => f.date === d) || null;
  const mult = INT_MULT[t.intensity] || 1;
  const days = dates.map((d, i) => {
    const m = matchOn(d);
    // what will actually be trained that day (auto plan / assistant), else the editable template
    const e = t.eff && t.eff[i]; const ss = ((e && e[0] !== 'match' ? e : null) || t.week[i] || []).slice(0, 3);
    const load = m ? null : ss.reduce((s, k, j) => s + (isEmpty(k, j) ? 0 : (S[k]?.load || 0)), 0) * mult;
    return { d, i, m, ss, load, past: d < sel.date() };
  });
  const risky = days.filter((x) => x.load != null && x.load > 4 && !x.past);
  const chance = t.forecast?.chance ?? Math.round(Math.min(95, (1 - risky.reduce((q, x) => q * (1 - Math.min(0.5, (x.load - 4) * 0.09)), 1) * (1 - 0.04 * mult)) * 100));
  const total = days.reduce((s, x) => s + (x.load || 0), 0);
  return { t, S, me, dates, days, risky, chance, total };
}

function sessionCell(mo, day, i) {
  const sid = day.ss[i];
  // days already behind us are a record, not a plan: shown dimmed and not clickable
  if (day.past) {
    if (isEmpty(sid, i)) return h('div', { class: 'tn-cell tn-cell--empty is-past', 'aria-label': `${DAYN[day.i]}, ${SLOT[i]}: boş (geçti)` });
    const s0 = mo.S[sid] || { n: sid, cat: 'x', load: 0, fx: [] };
    return h('div', { class: ['tn-cell', `tn-c--${s0.cat}`, 'is-past'], 'aria-label': `${DAYN[day.i]}, ${SLOT[i]}: ${s0.n} (yapıldı)` }, h('b', null, s0.n), h('small', null, 'Yapıldı'), loadDots(s0.load));
  }
  const on = ui.pick.d === day.i && ui.pick.i === i;
  const open = () => { ui.pick = { d: day.i, i }; pickSession(mo, day, i); };
  if (isEmpty(sid, i)) {
    return h('button', { type: 'button', class: ['tn-cell', 'tn-cell--empty', on && 'is-on'], 'aria-label': `${DAYN[day.i]}, ${SLOT[i]}: boş, seans ekle`, onclick: open }, icon('plus', { size: 18 }));
  }
  const s = mo.S[sid] || { n: sid, cat: 'x', load: 0, fx: [] };
  return h('button', { type: 'button', class: ['tn-cell', `tn-c--${s.cat}`, on && 'is-on'], 'aria-label': `${DAYN[day.i]}, ${SLOT[i]}: ${s.n}. Değiştir`, onclick: open },
    h('b', null, s.n), h('small', null, (s.fx[0] || '').replace(/ gelişir$/, '')), loadDots(s.load));
}

/** Session picker: every session with what it does and what it costs. */
function pickSession(mo, day, i) {
  const cur = day.ss[i];
  const choose = (sid) => { sh.close(); guard('training', () => { act.setSession(day.i, i, sid); toast(`${DAYN[day.i]}, ${SLOT[i].toLocaleLowerCase('tr')}: ${sid && !isEmpty(sid, i) ? mo.S[sid].n : 'boş'}`); }); };
  const groups = {};
  for (const [k, s] of Object.entries(mo.S)) { if (k === 'match') continue; (groups[s.cat] = groups[s.cat] || []).push([k, s]); }
  const sh = sheet({ title: `${DAYN[day.i]}, ${SLOT[i].toLocaleLowerCase('tr')}`, size: 'm' },
    h('p', { class: 'k-sh__p' }, `Bu günün yükü şu an ${fmt.dec(day.load || 0, 1)}. Günlük yük 4'ün üstüne çıkarsa sakatlık riski doğar.`),
    i > 0 ? h('button', { type: 'button', class: ['tn-opt', isEmpty(cur, i) && 'is-on'], onclick: () => choose(EMPTY()) }, h('span', { class: 'tn-opt__h' }, h('b', null, 'Boş bırak'), loadDots(0)), h('small', null, 'Bu seansta çalışma yapılmaz.')) : null,
    Object.entries(groups).map(([c, list]) => h('section', { class: 'tn-grp' }, h('h3', { class: 't-h' }, h('i', { class: ['tn-sw', catClass(c)] }), CATS[c] || c),
      list.map(([k, s]) => h('button', { type: 'button', class: ['tn-opt', k === cur && 'is-on'], onclick: () => choose(k) },
        h('span', { class: 'tn-opt__h' }, h('b', null, s.n), h('span', { class: 'mu t-s' }, loadWord(s.load)), loadDots(s.load)),
        h('ul', { class: 'tn-fx' }, s.fx.map((x) => h('li', { class: 'is-plus' }, x)), s.cost.map((x) => h('li', { class: 'is-minus' }, x))))))));
}

function detailPanel(mo) {
  if (mo.days[ui.pick.d]?.past) { const t = mo.days.find((d) => !d.past && !d.m); if (t) ui.pick = { d: t.i, i: 0 }; }
  const day = mo.days[ui.pick.d]; const sid = day?.ss[ui.pick.i];
  if (!day || day.m || isEmpty(sid, ui.pick.i) || !mo.S[sid]) {
    return panel('Seans ayrıntısı', {}, h('div', { class: 'k-pn__b' }, empty('train', 'Bir seans seç', 'Programdaki bir hücreye bastığında seansın etkisini ve bedelini burada görürsün.')));
  }
  const s = mo.S[sid];
  return panel(s.n, { sub: `${DAYN[day.i]}, ${SLOT[ui.pick.i].toLocaleLowerCase('tr')}` },
    h('div', { class: 'tn-det' },
      h('h3', { class: 't-s mu' }, 'Etkisi'), h('ul', { class: 'tn-fx' }, s.fx.map((x) => h('li', { class: 'is-plus' }, x))),
      h('h3', { class: 't-s mu' }, 'Bedeli'), h('ul', { class: 'tn-fx' }, s.cost.map((x) => h('li', { class: 'is-minus' }, x))),
      btn('Seansı değiştir', { kind: 'sec', size: 's', onClick: () => pickSession(mo, day, ui.pick.i) })));
}

function riskPanel(mo) {
  const worst = mo.risky.slice().sort((a, b) => b.load - a.load)[0];
  const pct = Math.max(0, Math.min(100, mo.chance));
  return panel('Sakatlık riski', { sub: 'Bu hafta' },
    h('div', { class: 'tn-risk' },
      h('div', { class: 'tn-risk__v' }, h('b', { class: 'num' }, `%${pct}`),
        h('span', { class: 'tn-meter', role: 'img', 'aria-label': `Risk %${pct}` }, Array.from({ length: 12 }, (_, k) => h('i', { class: k < Math.ceil(pct / 100 * 12) ? (pct >= 25 ? 'is-neg' : pct >= 10 ? 'is-warn' : 'is-on') : '' })))),
      worst ? h('p', null, h('b', null, DAYN[worst.i]), ` toplam ${fmt.dec(worst.load, 1)} yük taşıyor. Ağır seanslardan birini toparlanmaya çevirirsen o günün riski kalkar.`)
        : h('p', null, 'Hiçbir gün 4 yük sınırını aşmıyor. Kalan risk maçlardan ve oyuncuların kondisyonundan gelir.'),
      worst ? btn('Öneriyi uygula', { kind: 'sec', size: 's', onClick: () => {
        const j = worst.ss.map((k, x) => [k, x]).filter(([k, x]) => !isEmpty(k, x)).sort((a, b) => (mo.S[b[0]]?.load || 0) - (mo.S[a[0]]?.load || 0))[0];
        if (j) { guard('training', () => { act.setSession(worst.i, j[1], 'recovery'); toast(`${DAYN[worst.i]}: ${mo.S[j[0]].n} yerine toparlanma`); }); }
      } }) : null));
}

function focusPanel(mo) {
  const pts = {};
  for (const d of mo.days) if (!d.m) d.ss.forEach((k, j) => { if (!isEmpty(k, j) && mo.S[k]) { const c = mo.S[k].cat; pts[c] = (pts[c] || 0) + Math.max(0.5, mo.S[k].load); } });
  const tot = Object.values(pts).reduce((a, b) => a + b, 0) || 1;
  const fam = mo.t.fam || null; const fd = famData();
  const rows = [
    // same numbers as the tactics badge and the pre-match card (T4 sel.familiarity via famData)
    ['Taktik uyumu', fd.overall ?? null],
    ['Duran top uyumu', fd.areas.find((a) => a.id === 'setpieces')?.v ?? (fam ? Math.round(fam.setpiece * 100) : null)],
  ].filter((r) => r[1] != null);
  return panel('Haftanın odağı', { sub: 'Seans yüküne göre pay' },
    h('ul', { class: 'tn-share' }, Object.entries(pts).sort((a, b) => b[1] - a[1]).map(([c, v]) => h('li', null, h('span', null, h('i', { class: ['tn-sw', catClass(c)] }), CATS[c]), h('span', { class: 'tn-bar' }, h('i', { class: catClass(c), style: { width: `${Math.round(v / tot * 100)}%` } })), h('b', { class: 'num' }, `%${Math.round(v / tot * 100)}`)))),
    rows.length ? h('dl', { class: 'tn-fam' }, rows.map(([l, v]) => h('div', null, h('dt', null, l), h('dd', { class: 'num' }, `%${v}`)))) : null);
}

function weekly() {
  act.visit?.('training');
  const mo = model();
  const intens = mo.t.intensity || 'normal';
  const nextM = mo.days.find((d) => d.m);
  const sub = `${fmt.dayNum(mo.dates[0])}${fmt.monthName(mo.dates[0]) !== fmt.monthName(mo.dates[6]) ? ` ${fmt.monthName(mo.dates[0])}` : ''}–${fmt.dayNum(mo.dates[6])} ${fmt.monthName(mo.dates[6])} haftası${nextM ? `, maç ${DAYN[nextM.i].toLocaleLowerCase('tr')}` : ', bu hafta maç yok'}`;
  const max = Math.max(6, ...mo.days.map((d) => d.load || 0));
  return h('div', null,
    pageHead({ title: 'Antrenman', sub, kpis: [
      { l: 'Haftalık yük', v: mo.total >= 22 ? 'Ağır' : mo.total >= 12 ? 'Orta' : 'Hafif' },
      // the injury risk has its own panel beside the plan; the header counts this week's remaining sessions instead
      { l: 'Kalan seans', v: String(mo.days.filter((d) => !d.past && !d.m).reduce((a, d) => a + d.ss.filter((k, j) => !isEmpty(k, j)).length, 0)) },
      { l: 'Yoğunluk', v: INTENSITY[intens]?.n || 'Normal' }] }),
    delegBar(['training', 'matchPrep']),
    h('div', { class: 'tn' },
      h('section', { class: 'k-pn tn-plan' },
        h('header', { class: 'k-pn__h tn-plan__h' }, h('h2', { class: 't-h' }, 'Program'),
          mo.t.auto ? tag('Yardımcın maç takvimine göre düzenliyor', 'mu') : null, h('span', { class: 'grow' }),
          h('ul', { class: 'tn-legend', 'aria-label': 'Renkler' }, ['tac', 'tec', 'fit', 'sp', 'prep', 'rec'].map((c) => h('li', null, h('i', { class: ['tn-sw', catClass(c)] }), CATS[c])))),
        h('div', { class: 'tn-scroll' },
          h('div', { class: 'tn-grid', role: 'grid', 'aria-label': 'Haftalık antrenman programı' },
            h('span', { class: 'tn-corner' }),
            mo.days.map((d) => h('div', { class: ['tn-day', d.d === sel.date() && 'is-today', d.past && 'is-past'], role: 'columnheader' }, h('span', null, DAY3[d.i]), h('b', { class: 'num' }, fmt.dayNum(d.d)))),
            [0, 1, 2].map((i) => [h('span', { class: 'tn-slot', role: 'rowheader' }, SLOT[i]),
              mo.days.map((d) => (d.m ? (i === 0 ? matchCell(d) : null) : sessionCell(mo, d, i)))]),
            h('span', { class: 'tn-slot tn-slot--load' }, 'Günlük yük'),
            mo.days.map((d) => h('div', { class: ['tn-load', d.load > 4 && 'is-risk', d.past && 'is-past'] }, h('span', { class: 'tn-load__risk', style: { bottom: `${4 / max * 100}%` } }),
              h('i', { class: d.load > 4 ? 'is-risk' : '', style: { height: `${d.load == null ? 6 : Math.max(4, d.load / max * 100)}%` } }),
              h('small', { class: 'num' }, d.load == null ? 'Maç' : fmt.dec(d.load, 1).replace(',0', '')))))),
        h('footer', { class: 'tn-foot' },
          h('div', { class: 'tn-int' }, h('span', { class: 't-s mu' }, 'Yoğunluk'),
            seg(['low', 'normal', 'high'].map((v) => ({ v, l: INTENSITY[v].n })), intens, (v) => guard('training', () => act.setIntensity(v)), { label: 'Antrenman yoğunluğu', size: 's' }),
            h('small', { class: 'mu' }, INTENSITY[intens]?.fx)),
          h('small', { class: 'mu tn-foot__d' }, 'Kesik çizgi risk sınırıdır: bir günün toplam yükü 4\'ü geçerse sakatlık riski başlar.'),
          h('small', { class: 'mu tn-foot__p' }, 'Bir günün toplam yükü 4\'ü geçerse sakatlık riski başlar; o günün yükü sarı yazılır.'))),
      h('aside', { class: 'tn-side' }, riskPanel(mo), detailPanel(mo), focusPanel(mo))));
}
function matchCell(d) {
  const me = sel.me().club; const opp = sel.club(d.m.home === me.id ? d.m.away : d.m.home); const comp = sel.comp(d.m.compId);
  return h('a', { class: 'tn-cell tn-cell--match', href: `#/mac/${d.m.id}`, style: { gridRow: 'span 3' } },
    h('span', { class: 'tn-m__h' }, crest(opp, 24), h('b', null, `${clubShort(opp)} (${d.m.home === me.id ? 'İ' : 'D'})`)), h('small', null, comp?.short || comp?.name || ''), h('span', { class: 'tn-m__f' }, 'Maç günü'));
}

// ------------------------------------------------------------------ individual
function individual() {
  const t = sel.training();
  const ind = t.individual || {};
  const rows = sel.squad();
  const isGame = meta.kind === 'game';
  const focusOpts = isGame ? Object.entries(AREAS_TR).map(([v, l]) => ({ v, l })) : [['', 'Genel'], ['attack', 'Hücum'], ['defence', 'Savunma'], ['technical', 'Teknik'], ['physical', 'Fiziksel'], ['setpiece', 'Duran top'], ['mental', 'Zihinsel']].map(([v, l]) => ({ v, l }));
  const opts = [{ v: '', l: 'Takımla aynı' }, ...focusOpts.filter((o) => o.v)];
  const focused = rows.filter((p) => ind[p.id]?.focus).length;
  const hard = rows.filter((p) => ind[p.id]?.intensity === 'high').length;
  return h('div', null,
    pageHead({ title: 'Bireysel gelişim', sub: 'Her oyuncuya bir gelişim alanı ve yoğunluk seç', kpis: [{ l: 'Odaklı oyuncu', v: String(focused) }, { l: 'Yoğun çalışan', v: String(hard) }, { l: 'Kadro', v: String(rows.length) }] }),
    delegBar(['individual']),
    h('p', { class: 't-s mu tn-note' }, icon('info', { size: 16 }), 'Hafif: gelişim −%16, sakatlık riski −%25. Yoğun: gelişim +%16, sakatlık riski +%70. Odak alanı, o alanın özelliklerine daha fazla antrenman puanı ayırır.'),
    panel(null, { flush: true }, rows.length ? table({ id: 'train-ind', rows, sort: { k: 'pos', dir: 1 },
      cols: [
        { k: 'pos', l: 'Mvk', w: '58px', phone: false, sort: (p) => POS_ORDER.indexOf(p.pos[0]), cell: (p) => posChip(p.pos[0]) },
        { k: 'name', l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => h('a', { href: `#/oyuncu/${p.id}`, class: 'k-cellname' }, h('span', { class: 'k-cellname__n' }, p.name), h('small', { class: 'k-onphone mu tn-ind__pos' }, posChip(p.pos[0], { dim: true }))) },
        { k: 'age', l: 'Yaş', num: true, phone: false, sort: (p) => p.age, cell: (p) => p.age },
        { k: 'dev', l: 'Gelişim', w: '150px', phone: false, sort: (p) => p.ovr, cell: (p) => devBar(p) },
        { k: 'cond', l: 'Kond.', num: true, phone: false, sort: (p) => p.cond, cell: (p) => h('span', { class: p.cond < 80 ? 'warn' : '' }, `%${p.cond ?? 100}`) },
        { k: 'focus', l: 'Odak alanı', w: '170px', cell: (p) => h('div', { class: 'tn-ind' }, select(opts, ind[p.id]?.focus || '', (v) => { guard('individual', () => act.setIndividual(p.id, { focus: v || null })); }, { label: `${p.name} odak alanı` }),
          // phone: the intensity control sits under the focus, so both things the manager came to edit are on screen
          h('div', { class: 'k-onphone' }, seg(['low', 'normal', 'high'].map((v) => ({ v, l: INTENSITY[v].n })), ind[p.id]?.intensity || 'normal', (v) => guard('individual', () => act.setIndividual(p.id, { intensity: v })), { label: `${p.name} yoğunluk`, size: 's' }))) },
        { k: 'int', l: 'Yoğunluk', w: '230px', phone: false, cell: (p) => seg(['low', 'normal', 'high'].map((v) => ({ v, l: INTENSITY[v].n })), ind[p.id]?.intensity || 'normal', (v) => guard('individual', () => act.setIndividual(p.id, { intensity: v })), { label: `${p.name} yoğunluk`, size: 's' }) },
      ] }) : h('div', { class: 'k-pn__b' }, empty('squad', 'Kadroda oyuncu yok', 'Oyuncu kaydettiğinde bireysel programları buradan yönetirsin.'))));
}

register({ id: 'training', path: 'antrenman', section: 'training', title: 'Antrenman', render: weekly, onboarding: 'training' });
register({ id: 'training-prog', path: 'antrenman/gelisim', section: 'training', title: 'Gelişim', render: () => h('div', null, pageHead({ title: 'Gelişim', sub: 'Antrenmanın kadroya etkisi: alan eğilimleri, gelişenler ve düşenler' }), progressScreen()) });
register({ id: 'training-ind', path: 'antrenman/bireysel', section: 'training', title: 'Bireysel gelişim', render: individual });

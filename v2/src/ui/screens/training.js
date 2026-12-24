// Antrenman: weekly plan (7 days x 3 sessions, daily load against the risk line, what each session does and costs)
// and individual development (focus area and intensity per player). Rules shown to the player: injury risk from
// training exists only when a day's load is above 4; intensity changes development and risk by fixed amounts.
// Weekly view: status band (load, risk, condition, sharpness, familiarity, match prep), the plan with a context menu
// per session, the match-aware adjustment switch with its rules, risky days with one-click fixes, the familiarity
// areas the plan is not teaching, and a squad load table (condition, sharpness, morale, individual work).
import { h, icon, btn, panel, pageHead, posChip, seg, select, empty, crest, tag, face, chip } from '../ds/ui.js';
import { sheet, toast } from '../ds/overlay.js';
import { table } from '../ds/table.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';
import { fmt, addDays, POS_ORDER, clubShort } from '../ds/football.js';
import { sel, act, meta } from '../port.js';
import { delegBar, guard } from './delegation.js';
import { register, refresh } from '../router.js';
import { catalogue, CATS, INTENSITY, loadWord, AREAS_TR } from './training-data.js';
import { devBar } from './squad.js';
import { progressScreen } from './progress.js';
import { famData, famWord } from './familiarity.js';
import { SESSION_UNITS } from '../../career/familiarity.js';
import { AREA_ATTR, KEY_ATTR } from '../../career/util.js';
import { tl } from '../../i18n/i18n.js';

const ui = { pick: { d: 0, i: 0 }, pl: 'all', plAll: false, ind: { unit: 'all', only: '', sort: { k: 'pos', dir: 1 } } };
const DAY3 = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const DAYN = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const SLOT = ['1. seans', '2. seans', 'Ek seans'];
const INT_MULT = { low: 0.75, normal: 1, high: 1.3 };
const LIMIT = 4;
/** An empty slot: null in the mock, 'rest' in the game's schedule (slots 2 and 3). */
const isEmpty = (sid, i) => !sid || (i > 0 && sid === 'rest');
const EMPTY = () => (meta.kind === 'game' ? 'rest' : null);
const lower = (x) => x.toLocaleLowerCase('tr');
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

function weekStart(iso) { const d = new Date(`${iso}T12:00:00Z`); return addDays(iso, -((d.getUTCDay() + 6) % 7)); }
function catClass(c) { return `k-cat--${c || 'x'}`; }
function loadDots(l) { return h('span', { class: 'tn-dots', 'aria-label': `Yük: ${loadWord(l)}` }, [1, 2, 3].map((k) => h('i', { class: l >= k ? 'is-on' : l > k - 1 ? 'is-half' : '' }))); }
const loadTxt = (v) => fmt.dec(v, 1).replace(/[,.]0$/, '');

/** Everything the two training views need, in one place. */
function model() {
  const t = sel.training();
  const S = catalogue(t);
  const PREP = S.matchPrep ? 'matchPrep' : 'matchprep';
  const me = sel.me().club;
  const today = sel.date();
  const mon = weekStart(today);
  const dates = DAY3.map((_, i) => addDays(mon, i));
  const fx = sel.fixtures({ clubId: me.id, from: addDays(mon, -7), to: addDays(mon, 21) });
  const mdates = [...new Set(fx.map((f) => f.date))].sort();
  const matchOn = (d) => fx.find((f) => f.date === d) || null;
  const toMatch = (d) => { const n = mdates.find((x) => x >= d); return n ? fmt.diff(d, n) : null; };
  const mult = INT_MULT[t.intensity] || 1;
  const days = dates.map((d, i) => {
    const m = matchOn(d);
    // what will actually be trained that day (auto plan / assistant), else the editable template
    const e = t.eff && t.eff[i]; const ss = ((e && e[0] !== 'match' ? e : null) || t.week[i] || []).slice(0, 3);
    const load = m ? null : ss.reduce((s, k, j) => s + (isEmpty(k, j) ? 0 : (S[k]?.load || 0)), 0) * mult;
    const tm = toMatch(d);
    // a match prep session only counts when a match is at most 3 days away (career/training daily: t.prep)
    const idlePrep = !m && tm != null ? tm > 3 && ss.includes(PREP) : !m && ss.includes(PREP);
    return { d, i, m, ss, load, tm, idlePrep, past: d < today };
  });
  const risky = days.filter((x) => x.load != null && x.load > LIMIT && !x.past);
  const chance = t.forecast?.chance ?? Math.round(Math.min(95, (1 - risky.reduce((q, x) => q * (1 - Math.min(0.5, (x.load - LIMIT) * 0.09)), 1) * (1 - 0.04 * mult)) * 100));
  const total = days.reduce((s, x) => s + (x.load || 0), 0);
  const squad = sel.squad();
  const fit = squad.filter((p) => !p.inj);
  return { t, S, PREP, me, today, dates, days, risky, chance, total, mult, squad, fit, delegated: !!t.forecast?.plannedBy };
}

/** First future training day with an empty slot where `sid` keeps the day at or under the risk line. */
function freeSlot(mo, sid) {
  const add = (mo.S[sid]?.load || 0) * mo.mult;
  for (const d of mo.days) {
    if (d.past || d.m || d.d === mo.today) continue;
    for (let i = 0; i < 3; i++) if (isEmpty(d.ss[i], i) && (d.load || 0) + add <= LIMIT) return { d, i };
  }
  return null;
}
const setS = (day, i, sid, msg) => guard('training', () => { act.setSession(day, i, sid); if (msg) toast(msg); });

/** Context menu of one plan cell: change, empty, swap for recovery, copy the day, open the session sheet. */
function cellMenu(mo, day, i) {
  const sid = day.ss[i]; const has = !isEmpty(sid, i);
  const next = mo.days.find((x) => x.i > day.i && !x.past && !x.m);
  return [
    { l: has ? 'Seansı değiştir' : 'Seans ekle', icon: has ? 'edit' : 'plus', run: () => pickSession(mo, day, i) },
    has && sid !== 'recovery' ? { l: 'Toparlanmaya çevir', icon: 'heart', hint: `−${loadTxt((mo.S[sid]?.load || 0) * mo.mult)} yük`, run: () => setS(day.i, i, 'recovery', `${DAYN[day.i]}: ${mo.S[sid]?.n || sid} yerine toparlanma`) } : null,
    has && i > 0 ? { l: 'Boşalt', icon: 'trash', run: () => setS(day.i, i, EMPTY(), `${DAYN[day.i]}, ${lower(SLOT[i])}: boş`) } : null,
    '-',
    next ? { l: `Günü ${lower(DAYN[next.i])} gününe kopyala`, icon: 'swap', run: () => guard('training', () => { day.ss.forEach((k, j) => act.setSession(next.i, j, k ?? EMPTY())); toast(`${DAYN[day.i]} programı ${lower(DAYN[next.i])} gününe kopyalandı`); }) } : null,
  ].filter(Boolean);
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
  const wire = (el) => ctxOn(el, () => cellMenu(mo, day, i), { title: `${DAYN[day.i]}, ${lower(SLOT[i])}` });
  if (isEmpty(sid, i)) {
    return wire(h('button', { type: 'button', class: ['tn-cell', 'tn-cell--empty', on && 'is-on'], 'aria-label': `${DAYN[day.i]}, ${SLOT[i]}: boş, seans ekle`, onclick: open }, icon('plus', { size: 18 })));
  }
  const s = mo.S[sid] || { n: sid, cat: 'x', load: 0, fx: [] };
  const idle = sid === mo.PREP && day.idlePrep;
  return wire(h('button', { type: 'button', class: ['tn-cell', `tn-c--${s.cat}`, on && 'is-on', idle && 'is-idle'], 'aria-label': `${DAYN[day.i]}, ${SLOT[i]}: ${s.n}${idle ? ', etkisiz: 3 gün içinde maç yok' : ''}. Değiştir`, onclick: open, 'data-tip': idle ? 'Maç hazırlığı yalnız 3 gün içinde maç varsa işe yarar' : null },
    h('b', null, s.n), h('small', { class: idle ? 'warn' : null }, idle ? 'Etkisiz: yakında maç yok' : (s.fx[0] || '').replace(/ gelişir$/, '')), loadDots(s.load)));
}

/** Session picker: every session with what it does and what it costs, and the day's load after the change. */
function pickSession(mo, day, i) {
  const cur = day.ss[i];
  const base = (day.load || 0) - (isEmpty(cur, i) ? 0 : (mo.S[cur]?.load || 0) * mo.mult);
  const after = (k) => base + (k && !isEmpty(k, i) ? (mo.S[k]?.load || 0) * mo.mult : 0);
  const choose = (sid) => { sh.close(); setS(day.i, i, sid, `${DAYN[day.i]}, ${lower(SLOT[i])}: ${sid && !isEmpty(sid, i) ? mo.S[sid].n : 'boş'}`); };
  const groups = {};
  for (const [k, s] of Object.entries(mo.S)) { if (k === 'match') continue; (groups[s.cat] = groups[s.cat] || []).push([k, s]); }
  const res = (k) => { const v = after(k); return h('span', { class: ['tn-opt__l', 'num', v > LIMIT && 'is-risk'] }, `Gün: ${loadTxt(v)}`); };
  const sh = sheet({ title: `${DAYN[day.i]}, ${lower(SLOT[i])}`, size: 'm' },
    h('p', { class: 'k-sh__p' }, `Bu günün yükü şu an ${loadTxt(day.load || 0)}. Günlük yük ${LIMIT}'ün üstüne çıkarsa sakatlık riski doğar; her seçeneğin yanında seçersen günün yükü yazar.${day.tm != null ? ` Bu gün maça ${day.tm} gün var.` : ''}`),
    i > 0 ? h('button', { type: 'button', class: ['tn-opt', isEmpty(cur, i) && 'is-on'], onclick: () => choose(EMPTY()) }, h('span', { class: 'tn-opt__h' }, h('b', null, 'Boş bırak'), res(null), loadDots(0)), h('small', null, 'Bu seansta çalışma yapılmaz.')) : null,
    Object.entries(groups).map(([c, list]) => h('section', { class: 'tn-grp' }, h('h3', { class: 't-h' }, h('i', { class: ['tn-sw', catClass(c)] }), CATS[c] || c),
      list.map(([k, s]) => h('button', { type: 'button', class: ['tn-opt', k === cur && 'is-on'], onclick: () => choose(k) },
        h('span', { class: 'tn-opt__h' }, h('b', null, s.n), h('span', { class: 'mu t-s' }, loadWord(s.load)), res(k), loadDots(s.load)),
        h('ul', { class: 'tn-fx' }, s.fx.map((x) => h('li', { class: 'is-plus' }, x)), s.cost.map((x) => h('li', { class: 'is-minus' }, x)),
          k === mo.PREP && day.tm != null && day.tm > 3 ? h('li', { class: 'is-minus' }, `Bu günden maça ${day.tm} gün var: hazırlık etkisi maça kadar sürmez`) : null))))));
}

function detailPanel(mo) {
  if (mo.days[ui.pick.d]?.past) { const t = mo.days.find((d) => !d.past && !d.m); if (t) ui.pick = { d: t.i, i: 0 }; }
  const day = mo.days[ui.pick.d]; const sid = day?.ss[ui.pick.i];
  if (!day || day.m || isEmpty(sid, ui.pick.i) || !mo.S[sid]) {
    return panel('Seans ayrıntısı', {}, h('div', { class: 'k-pn__b' }, empty('train', 'Bir seans seç', 'Programdaki bir hücreye bastığında seansın etkisini ve bedelini burada görürsün. Sağ tık ya da uzun basış kısa yolları açar.')));
  }
  const s = mo.S[sid];
  return panel(s.n, { sub: `${DAYN[day.i]}, ${lower(SLOT[ui.pick.i])}` },
    h('div', { class: 'tn-det' },
      h('h3', { class: 't-s mu' }, 'Etkisi'), h('ul', { class: 'tn-fx' }, s.fx.map((x) => h('li', { class: 'is-plus' }, x))),
      h('h3', { class: 't-s mu' }, 'Bedeli'), h('ul', { class: 'tn-fx' }, s.cost.map((x) => h('li', { class: 'is-minus' }, x))),
      btn('Seansı değiştir', { kind: 'sec', size: 's', onClick: () => pickSession(mo, day, ui.pick.i) })));
}

/** The heaviest non-empty session of a day (the one to swap for recovery). */
const heaviest = (mo, d) => d.ss.map((k, x) => [k, x]).filter(([k, x]) => !isEmpty(k, x) && k !== 'recovery').sort((a, b) => (mo.S[b[0]]?.load || 0) - (mo.S[a[0]]?.load || 0))[0] || null;

function riskPanel(mo) {
  const pct = Math.max(0, Math.min(100, mo.chance));
  const fixDay = (d) => { const j = heaviest(mo, d); if (j) act.setSession(d.i, j[1], 'recovery'); return j; };
  const list = mo.risky.slice().sort((a, b) => b.load - a.load);
  return panel('Sakatlık riski', { sub: 'Bu hafta en az bir antrenman sakatlığı olasılığı' },
    h('div', { class: 'tn-risk' },
      h('div', { class: 'tn-risk__v' }, h('b', { class: 'num' }, `%${pct}`),
        h('span', { class: 'tn-meter', role: 'img', 'aria-label': `Risk %${pct}` }, Array.from({ length: 12 }, (_, k) => h('i', { class: k < Math.ceil(pct / 100 * 12) ? (pct >= 25 ? 'is-neg' : pct >= 10 ? 'is-warn' : 'is-on') : '' })))),
      list.length ? h('ul', { class: 'tn-rl' }, list.map((d) => {
        const j = heaviest(mo, d);
        return h('li', null, h('span', null, h('b', null, DAYN[d.i]), h('small', null, `Yük ${loadTxt(d.load)}${j ? `, en ağır: ${mo.S[j[0]]?.n}` : ''}`)),
          j ? btn('Toparlanmaya çevir', { kind: 'ghost', size: 's', onClick: () => guard('training', () => { fixDay(d); toast(`${DAYN[d.i]}: ${mo.S[j[0]].n} yerine toparlanma`); }) }) : null);
      })) : h('p', null, `Hiçbir gün ${LIMIT} yük sınırını aşmıyor. Kalan risk maçlardan ve oyuncuların kondisyonundan gelir.`),
      list.length > 1 ? btn('Hepsini düzelt', { kind: 'sec', size: 's', onClick: () => guard('training', () => { list.forEach(fixDay); toast(`${list.length} günde ağır seans toparlanmaya çevrildi`); }) }) : null,
      list.length && mo.t.auto ? h('small', { class: 'mu' }, 'Düzeltme şablona yazılır; maça göre uyarlama açık kalır.') : null));
}

/** Familiarity areas the week does not teach enough, with the sessions that teach them and a one-click add. */
function famPanel(mo) {
  const fd = famData();
  const game = meta.kind === 'game';
  const teaches = (aid) => (game
    ? Object.entries(SESSION_UNITS).filter(([k, u]) => u[aid] && mo.S[k]).sort((a, b) => b[1][aid] - a[1][aid]).map(([k]) => k)
    : (fd.areas.find((a) => a.id === aid)?.ses || []).filter((k) => mo.S[k]));
  const planned = mo.days.filter((d) => !d.m && !d.past).flatMap((d) => d.ss.filter((k, j) => !isEmpty(k, j)));
  const weak = fd.areas.filter((a) => a.v != null).sort((a, b) => a.v - b.v).slice(0, 4);
  return panel('Taktik uyumu', { sub: `Genel %${fd.overall}, ${lower(famWord(fd.overall))}`, action: h('a', { class: 'k-pn__link', href: '#/taktik/analiz' }, 'Analiz') },
    h('ul', { class: 'tn-fm' }, weak.map((a) => {
      const ses = teaches(a.id).slice(0, 2); const n = planned.filter((k) => ses.includes(k)).length;
      const best = ses[0]; const slot = best ? freeSlot(mo, best) : null;
      return h('li', null,
        h('span', { class: 'tn-fm__n' }, h('b', null, a.l), h('small', null, ses.length ? `${ses.map((k) => mo.S[k].n).join(', ')}${n ? `, bu hafta ${n} seans` : ', bu hafta yok'}` : 'Maçlarda öğrenilir')),
        h('span', { class: 'tn-bar tn-bar--fam' }, h('i', { class: a.v < 50 ? 'is-warn' : '', style: { width: `${a.v}%` } })), h('b', { class: 'num' }, `%${a.v}`),
        best && !n ? h('button', { type: 'button', class: 'tn-fm__a', disabled: !slot, 'data-tip': slot ? `${DAYN[slot.d.i]}, ${lower(SLOT[slot.i])} seansına ${mo.S[best].n} ekle` : `Yükü ${LIMIT}'ü aşmadan konacak boş seans yok`, 'aria-label': `${a.l} için ${mo.S[best].n} ekle`,
          onclick: () => slot && setS(slot.d.i, slot.i, best, `${DAYN[slot.d.i]}: ${mo.S[best].n} eklendi`) }, icon('plus', { size: 14 })) : h('span'));
    })));
}

function focusPanel(mo) {
  const pts = {};
  for (const d of mo.days) if (!d.m) d.ss.forEach((k, j) => { if (!isEmpty(k, j) && mo.S[k]) { const c = mo.S[k].cat; pts[c] = (pts[c] || 0) + Math.max(0.5, mo.S[k].load); } });
  const tot = Object.values(pts).reduce((a, b) => a + b, 0) || 1;
  return panel('Haftanın odağı', { sub: 'Seans yüküne göre pay' },
    h('ul', { class: 'tn-share' }, Object.entries(pts).sort((a, b) => b[1] - a[1]).map(([c, v]) => h('li', null, h('span', null, h('i', { class: ['tn-sw', catClass(c)] }), CATS[c]), h('span', { class: 'tn-bar' }, h('i', { class: catClass(c), style: { width: `${Math.round(v / tot * 100)}%` } })), h('b', { class: 'num' }, `%${Math.round(v / tot * 100)}`)))));
}

/** Status band on top of the week. */
function statusBand(mo) {
  const cond = Math.round(avg(mo.fit.map((p) => p.cond ?? 100)));
  const sharp = Math.round(avg(mo.fit.map((p) => p.sharp ?? 60)));
  const tired = mo.fit.filter((p) => (p.cond ?? 100) < 80).length;
  const inj = mo.squad.filter((p) => p.inj).length;
  const fd = famData();
  const prep = mo.t.prep && mo.t.prep.until >= mo.today ? mo.t.prep : null;
  const nextM = mo.days.find((d) => d.m && !d.past) || null;
  const word = mo.total >= 22 ? 'Ağır' : mo.total >= 12 ? 'Orta' : 'Hafif';
  const pct = Math.max(0, Math.min(100, mo.chance));
  const cell = (l, v, sub, o = {}) => h(o.href ? 'a' : 'div', { class: ['gx-scs__i', o.cls], href: o.href || null }, h('small', null, l), h('b', { class: 'num' }, v), h('span', null, sub));
  return h('div', { class: 'gx-scs tn-band' },
    cell('Haftalık yük', loadTxt(mo.total), word, { cls: mo.total >= 22 ? 'is-warn' : '' }),
    cell('Sakatlık riski', `%${pct}`, mo.risky.length ? `${mo.risky.length} ağır gün` : 'Ağır gün yok', { cls: pct >= 25 ? 'is-neg' : pct >= 10 ? 'is-warn' : 'is-ok' }),
    cell('Kondisyon', `%${cond}`, tired ? `${tired} oyuncu yorgun` : 'Kadro dinç', { cls: cond < 80 ? 'is-warn' : '', href: '#/kadro?v=fit' }),
    cell('Maç keskinliği', `%${sharp}`, sharp < 60 ? 'Maç oynadıkça artar' : 'Yeterli'),
    cell('Taktik uyumu', `%${fd.overall}`, famWord(fd.overall), { href: '#/taktik/analiz' }),
    cell('Sakat', String(inj), inj ? 'Sağlık durumuna bak' : 'Sakat yok', { cls: inj ? 'is-neg' : '', href: inj ? '#/kadro?v=fit' : null }),
    h('div', { class: 'gx-scs__n' }, h('small', null, 'Maç hazırlığı'),
      h('span', { class: 'tn-band__p' }, prep ? h('b', { class: 'good' }, `Etkin, ${fmt.dm(prep.until)} maçına kadar`)
        : nextM ? `${DAYN[nextM.i]} maçı için ${nextM.i > 0 ? `${DAY3[Math.max(0, nextM.i - 1)]} günü` : 'önceki gün'} hazırlık seansı koy`
          : 'Bu hafta maç yok; hazırlık seansı etkisiz kalır')));
}

/** Match-aware adjustment switch and the rules it applies, written out. */
function autoBox(mo) {
  const on = !!mo.t.auto; const PREP = mo.S[mo.PREP]?.n || 'Maç hazırlığı';
  return h('details', { class: 'tn-auto' },
    h('summary', null,
      h('label', { class: 'tn-auto__sw', onclick: (e) => e.stopPropagation() },
        h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: (e) => guard('training', () => { act.setTrainingAuto?.(e.target.checked); toast(e.target.checked ? 'Program maç takvimine göre uyarlanacak' : 'Program şablonda yazdığın gibi uygulanacak'); }) }),
        h('span', null, h('b', null, 'Maça göre uyarla'), h('small', null, on ? 'Açık: maç çevresindeki günleri sistem düzenler' : 'Kapalı: şablon olduğu gibi uygulanır'))),
      h('span', { class: 'tn-auto__q' }, 'Kurallar', icon('down', { size: 14 }))),
    h('ul', { class: 'tn-auto__r' },
      h('li', null, h('b', null, 'Maçtan sonraki gün: '), `${mo.S.recovery?.n || 'Toparlanma'}, başka seans yok.`),
      h('li', null, h('b', null, 'Maçtan önceki gün: '), `${PREP} ve duran top.`),
      h('li', null, h('b', null, 'Maçtan 2 gün sonra, sıradaki maç 3 gün içindeyse: '), 'yalnız taktik.'),
      h('li', null, h('b', null, 'Maça 3 günden fazla varsa: '), `şablondaki ${lower(PREP)} taktik çalışmaya döner (etkisi 3 gün sürer).`),
      h('li', null, h('b', null, 'Diğer günler: '), 'şablonun aynısı. Bir hücreyi değiştirirsen o hafta şablona yazılır ve uyarlama kapanır; buradan yeniden açabilirsin.'),
      mo.delegated ? h('li', null, h('b', null, 'Asistan: '), 'bu alan asistandaysa planı o yapar ve bu kurallar yerine onun planı geçerlidir.') : null));
}

/** Squad load table: who is tired, short of sharpness, unhappy or doing extra work. */
function loadPanel(mo) {
  const ind = mo.t.individual || {};
  const fd = famData(); const roleFam = new Map(fd.players.map((x) => [x.pid, x]));
  const score = (p) => (p.inj ? 200 : 0) + Math.max(0, 90 - (p.cond ?? 100)) * 2 + Math.max(0, 60 - (p.sharp ?? 60)) + (ind[p.id]?.intensity === 'high' ? 15 : 0);
  const F = {
    all: ['Tümü', () => true], tired: ['Yorgun', (p) => !p.inj && (p.cond ?? 100) < 80], sharp: ['Keskinlik düşük', (p) => !p.inj && (p.sharp ?? 60) < 55],
    hard: ['Yoğun çalışan', (p) => ind[p.id]?.intensity === 'high'], inj: ['Sakat', (p) => !!p.inj],
  };
  const rows = mo.squad.filter(F[ui.pl]?.[1] || F.all[1]).sort((a, b) => score(b) - score(a));
  const shown = ui.plAll ? rows : rows.slice(0, 8);
  const meter = (v, warnAt) => h('span', { class: 'tn-pm' }, h('span', { class: 'tn-pm__t' }, h('i', { class: v < warnAt - 15 ? 'is-neg' : v < warnAt ? 'is-warn' : '', style: { width: `${Math.max(3, Math.min(100, v))}%` } })), h('b', { class: 'num' }, `%${v}`));
  const setInt = (p, v) => guard('individual', () => { act.setIndividual(p.id, { intensity: v }); toast(`${p.name}: ${lower(INTENSITY[v].n)} çalışma`); });
  const menu = (p) => [
    { l: 'Profili aç', icon: 'user', href: `#/oyuncu/${p.id}` },
    '-',
    ...['low', 'normal', 'high'].map((v) => ({ l: `Bireysel yoğunluk: ${INTENSITY[v].n}`, icon: (ind[p.id]?.intensity || 'normal') === v ? 'check' : 'minus', run: () => setInt(p, v) })),
    { l: 'Bireysel programda aç', icon: 'train', href: '#/antrenman/bireysel' },
  ];
  const state = (p) => (p.inj ? h('span', { class: 'neg' }, `${p.inj.name || 'Sakat'}, ${fmt.dm(p.inj.until)}`)
    : p.ban ? h('span', { class: 'warn' }, `Cezalı (${p.ban} maç)`)
      : (p.cond ?? 100) < 70 ? h('span', { class: 'warn' }, 'Dinlenmeli') : (p.sharp ?? 60) < 50 ? h('span', { class: 'mu' }, 'Maç süresi gerek') : h('span', { class: 'mu' }, 'Hazır'));
  return panel('Oyuncu yükü', { sub: 'Dikkat isteyen oyuncular üstte', flush: true, cls: 'tn-load-p' },
    h('div', { class: 'tn-pf', role: 'group', 'aria-label': 'Süzgeç', 'data-hscroll': '' }, Object.entries(F).map(([k, [l, f]]) => chip(`${l} ${mo.squad.filter(f).length}`, { on: ui.pl === k, onClick: () => { ui.pl = k; ui.plAll = false; refresh(); } }))),
    rows.length ? h('div', { class: 'tn-pt' },
      h('div', { class: 'tn-pt__h', 'aria-hidden': 'true' }, h('span', null, 'Oyuncu'), h('span', null, 'Kondisyon'), h('span', null, 'Keskinlik'), h('span', { class: 'k-nophone' }, 'Moral'), h('span', { class: 'k-nophone', 'data-tip': 'Oyuncunun ilk 11 rolüne uyumu' }, 'Uyum'), h('span', { class: 'k-nophone' }, 'Bireysel'), h('span', null, 'Durum'), h('span')),
      h('ul', null, shown.map((p) => { const rf = roleFam.get(p.id); const iv = ind[p.id] || {};
        return ctxOn(h('li', { class: p.inj ? 'is-inj' : '' },
          h('a', { class: 'tn-pt__n', href: `#/oyuncu/${p.id}` }, face(p, mo.me, 28), h('span', null, h('b', null, p.name), h('small', null, posChip(p.pos[0], { dim: true }), ` ${p.age}`))),
          meter(p.cond ?? 100, 80), meter(p.sharp ?? 60, 55),
          h('span', { class: ['num', 'k-nophone', (p.morale ?? 60) < 45 && 'warn'] }, `%${p.morale ?? 60}`),
          h('span', { class: 'k-nophone' }, rf ? h('span', { 'data-tip': rf.role }, `%${rf.v}`) : h('span', { class: 'mu' }, '–')),
          h('span', { class: 'k-nophone t-s' }, [iv.focus ? AREAS_TR[iv.focus] || iv.focus : null, iv.intensity && iv.intensity !== 'normal' ? INTENSITY[iv.intensity].n : null].filter(Boolean).join(', ') || h('span', { class: 'mu' }, 'Takımla')),
          h('span', { class: 't-s' }, state(p)),
          ctxBtn(() => menu(p), { title: () => p.name, label: 'Diğer işlemler' })), () => menu(p), { title: p.name });
      })),
      rows.length > shown.length || ui.plAll ? h('div', { class: 'tn-pt__more' }, btn(ui.plAll ? 'Daha az göster' : `Tümünü göster (${rows.length})`, { kind: 'quiet', size: 's', onClick: () => { ui.plAll = !ui.plAll; refresh(); } })) : null)
      : h('div', { class: 'k-pn__b' }, empty('squad', 'Bu süzgece uyan oyuncu yok', ui.pl === 'inj' ? 'Kadroda sakat oyuncu yok.' : 'Başka bir süzgeç seç ya da Tümü\'ne dön.', btn('Tümü', { kind: 'sec', size: 's', onClick: () => { ui.pl = 'all'; refresh(); } }))));
}

function weekly() {
  act.visit?.('training');
  const mo = model();
  const intens = mo.t.intensity || 'normal';
  const nextM = mo.days.find((d) => d.m);
  const sub = `${fmt.dayNum(mo.dates[0])}${fmt.monthName(mo.dates[0]) !== fmt.monthName(mo.dates[6]) ? ` ${fmt.monthName(mo.dates[0])}` : ''}–${fmt.dayNum(mo.dates[6])} ${fmt.monthName(mo.dates[6])} haftası${nextM ? `, maç ${lower(DAYN[nextM.i])}` : ', bu hafta maç yok'}`;
  const max = Math.max(6, ...mo.days.map((d) => d.load || 0));
  const mdLabel = (d) => (d.m ? 'Maç' : d.tm == null || d.tm > 6 ? '' : d.tm === 1 ? 'Maça 1 gün' : `Maça ${d.tm} gün`);
  return h('div', { class: 'tn-wk' },
    pageHead({ title: 'Antrenman', sub }),
    statusBand(mo),
    delegBar(['training', 'matchPrep']),
    h('div', { class: 'tn' },
      h('div', { class: 'tn-main' }, h('section', { class: 'k-pn tn-plan' },
        h('header', { class: 'k-pn__h tn-plan__h' }, h('h2', { class: 't-h' }, 'Program'),
          mo.delegated ? tag('Asistanın planı', 'mu') : mo.t.auto ? tag('Maça göre uyarlanıyor', 'mu') : tag('Şablon', 'mu'), h('span', { class: 'grow' }),
          h('ul', { class: 'tn-legend', 'aria-label': 'Renkler' }, ['tac', 'tec', 'fit', 'sp', 'prep', 'rec'].map((c) => h('li', null, h('i', { class: ['tn-sw', catClass(c)] }), CATS[c])))),
        h('div', { class: 'tn-scroll', 'data-hscroll': '' },
          h('div', { class: 'tn-grid', role: 'grid', 'aria-label': 'Haftalık antrenman programı' },
            h('span', { class: 'tn-corner' }),
            mo.days.map((d) => h('div', { class: ['tn-day', d.d === mo.today && 'is-today', d.past && 'is-past'], role: 'columnheader' }, h('span', null, DAY3[d.i]), h('b', { class: 'num' }, fmt.dayNum(d.d)), !d.past && mdLabel(d) ? h('em', { class: ['tn-md', d.m && 'is-m'], title: mdLabel(d) }, h('span', { class: 'tn-md__l' }, mdLabel(d)), h('span', { class: 'tn-md__s', 'aria-hidden': 'true' }, d.m ? 'Maç' : `−${d.tm}`)) : null)),
            [0, 1, 2].map((i) => [h('span', { class: 'tn-slot', role: 'rowheader' }, SLOT[i]),
              mo.days.map((d) => (d.m ? (i === 0 ? matchCell(d) : null) : sessionCell(mo, d, i)))]),
            h('span', { class: 'tn-slot tn-slot--load', 'data-short': tl('Yük', 'Load') }, 'Günlük yük'), /* narrow screens show data-short (CSS attr), so it is set in the interface language */
            mo.days.map((d) => h('div', { class: ['tn-load', d.load > LIMIT && 'is-risk', d.past && 'is-past'] }, h('span', { class: 'tn-load__risk', style: { bottom: `${LIMIT / max * 100}%` } }),
              h('i', { class: d.load > LIMIT ? 'is-risk' : '', style: { height: `${d.load == null ? 6 : Math.max(4, d.load / max * 100)}%` } }),
              h('small', { class: 'num' }, d.load == null ? 'Maç' : loadTxt(d.load)))))),
        h('footer', { class: 'tn-foot' },
          h('div', { class: 'tn-int' }, h('span', { class: 't-s mu' }, 'Yoğunluk'),
            seg(['low', 'normal', 'high'].map((v) => ({ v, l: INTENSITY[v].n })), intens, (v) => guard('training', () => act.setIntensity(v)), { label: 'Antrenman yoğunluğu', size: 's' }),
            h('small', { class: 'mu' }, INTENSITY[intens]?.fx)),
          h('small', { class: 'mu tn-foot__d' }, `Kesik çizgi risk sınırıdır: bir günün toplam yükü ${LIMIT}'ü geçerse sakatlık riski başlar. Hücreye sağ tıkla ya da uzun bas: toparlanmaya çevir, boşalt, günü kopyala.`),
          h('small', { class: 'mu tn-foot__p' }, `Bir günün toplam yükü ${LIMIT}'ü geçerse sakatlık riski başlar; o günün yükü turuncu yazılır.`)),
        autoBox(mo)), loadPanel(mo)),
      h('aside', { class: 'tn-side' }, riskPanel(mo), famPanel(mo), detailPanel(mo), focusPanel(mo))));
}
function matchCell(d) {
  const me = sel.me().club; const opp = sel.club(d.m.home === me.id ? d.m.away : d.m.home); const comp = sel.comp(d.m.compId);
  return h('a', { class: 'tn-cell tn-cell--match', href: `#/mac/${d.m.id}`, style: { gridRow: 'span 3' } },
    h('span', { class: 'tn-m__h' }, crest(opp, 24), h('b', null, `${clubShort(opp)} (${d.m.home === me.id ? tl('İ', 'H') : tl('D', 'A')})`)), h('small', null, comp?.short || comp?.name || ''), h('span', { class: 'tn-m__f' }, 'Maç günü'));
}

// ------------------------------------------------------------------ individual
const SLOT_OF = { GK: 'GK', DC: 'DC', DR: 'FB', DL: 'FB', WBR: 'FB', WBL: 'FB', DM: 'DM', MC: 'MC', MR: 'W', ML: 'W', AMR: 'W', AML: 'W', AMC: 'AM', ST: 'ST' };
const UNIT = { gk: ['Kaleci', ['GK']], def: ['Savunma', ['DC', 'DR', 'DL', 'WBR', 'WBL']], mid: ['Orta saha', ['DM', 'MC', 'MR', 'ML', 'AMC']], att: ['Hücum', ['AMR', 'AML', 'ST']] };
const num = (v) => (typeof v === 'number' ? v : Array.isArray(v) ? (v[0] + v[1]) / 2 : null);
/**
 * Suggested focus: among the areas that train the player's key attributes for his position, the one where those
 * attributes are lowest. Goalkeepers never get outfield areas and outfielders never get goalkeeping.
 * @returns {{area:string, v:number}|null}
 */
export function suggestFocus(p) {
  const at = p?.at; if (!at) return null;
  const key = KEY_ATTR[SLOT_OF[p.pos?.[0]] || 'MC'] || [];
  let best = null;
  for (const [area, list] of Object.entries(AREA_ATTR)) {
    if ((area === 'gk') !== (p.pos?.[0] === 'GK')) continue;
    const vs = list.filter((k) => key.includes(k)).map((k) => num(at[k])).filter((v) => v != null);
    if (vs.length < 2) continue;
    const v = avg(vs);
    if (!best || v < best.v) best = { area, v };
  }
  return best;
}

function individual() {
  const t = sel.training();
  const ind = t.individual || {};
  const all = sel.squad();
  const isGame = meta.kind === 'game';
  const focusOpts = isGame ? Object.entries(AREAS_TR).map(([v, l]) => ({ v, l })) : [['', 'Genel'], ['attack', 'Hücum'], ['defence', 'Savunma'], ['technical', 'Teknik'], ['physical', 'Fiziksel'], ['setpiece', 'Duran top'], ['mental', 'Zihinsel']].map(([v, l]) => ({ v, l }));
  const opts = [{ v: '', l: 'Takımla aynı' }, ...focusOpts.filter((o) => o.v)];
  const okArea = (a) => opts.some((o) => o.v === a);
  const sug = new Map(all.map((p) => { const s = suggestFocus(p); return [p.id, s && okArea(s.area) ? s : null]; }));
  const focused = all.filter((p) => ind[p.id]?.focus).length;
  const hard = all.filter((p) => ind[p.id]?.intensity === 'high').length;
  const light = all.filter((p) => ind[p.id]?.intensity === 'low').length;
  const youngFree = all.filter((p) => p.age <= 21 && !ind[p.id]?.focus);
  const U = ui.ind;
  const ONLY = { '': ['Hepsi', () => true], free: ['Odaksız', (p) => !ind[p.id]?.focus], young: ['21 yaş ve altı', (p) => p.age <= 21], tired: ['Yorgun', (p) => (p.cond ?? 100) < 80] };
  const rows = all.filter((p) => (U.unit === 'all' || UNIT[U.unit][1].includes(p.pos[0])) && (ONLY[U.only]?.[1] || ONLY[''][1])(p));
  const apply = (p, s) => guard('individual', () => { act.setIndividual(p.id, { focus: s.area }); toast(`${p.name}: ${AREAS_TR[s.area] || s.area} odağı`); });
  const bulk = rows.filter((p) => !ind[p.id]?.focus && sug.get(p.id));
  const intSeg = (p) => seg(['low', 'normal', 'high'].map((v) => ({ v, l: INTENSITY[v].n })), ind[p.id]?.intensity || 'normal', (v) => guard('individual', () => act.setIndividual(p.id, { intensity: v })), { label: `${p.name} yoğunluk`, size: 's' });
  const cell = (l, v, sub, cls) => h('div', { class: ['gx-scs__i', cls] }, h('small', null, l), h('b', { class: 'num' }, v), h('span', null, sub));
  return h('div', { class: 'tn-iv' },
    pageHead({ title: 'Bireysel gelişim', sub: 'Her oyuncuya bir gelişim alanı ve yoğunluk seç' }),
    h('div', { class: 'gx-scs tn-band' },
      cell('Odaklı oyuncu', String(focused), `${all.length} kişilik kadroda`),
      cell('Yoğun çalışan', String(hard), 'Gelişim +%16, risk +%70', hard ? 'is-warn' : ''),
      cell('Hafif çalışan', String(light), 'Gelişim −%16, risk −%25'),
      cell('Odaksız genç', String(youngFree.length), '21 yaş ve altı', youngFree.length ? 'is-acc' : 'is-ok'),
      h('div', { class: 'gx-scs__n' }, h('small', null, 'Öneri'),
        h('span', null, bulk.length
          ? btn(`Önerilen odağı ${bulk.length} oyuncuya uygula`, { kind: 'sec', size: 's', onClick: () => guard('individual', () => { bulk.forEach((p) => act.setIndividual(p.id, { focus: sug.get(p.id).area })); toast(`${bulk.length} oyuncuya önerilen odak verildi`); }) })
          : h('span', { class: 't-s mu' }, 'Listedeki herkesin bir odağı var.')))),
    delegBar(['individual']),
    h('p', { class: 't-s mu tn-note' }, icon('info', { size: 16 }), 'Odak alanı, o alanın özelliklerine fazladan antrenman puanı ayırır. Öneri: oyuncunun mevkisi için önemli özelliklerden en zayıf olduğu alan.'),
    panel(null, { flush: true },
      h('div', { class: 'tn-pf', 'data-hscroll': '' },
        seg([{ v: 'all', l: 'Tümü' }, ...Object.entries(UNIT).map(([v, [l]]) => ({ v, l }))], U.unit, (v) => { U.unit = v; refresh(); }, { label: 'Birim', size: 's' }),
        Object.entries(ONLY).filter(([k]) => k).map(([k, [l, f]]) => chip(`${l} ${all.filter(f).length}`, { on: U.only === k, onClick: () => { U.only = U.only === k ? '' : k; refresh(); } }))),
      rows.length ? table({ id: 'train-ind', rows, sort: U.sort, onSort: (s) => { U.sort = s; refresh(); },
        cols: [
          { k: 'pos', l: 'Mvk', w: '58px', phone: false, sort: (p) => POS_ORDER.indexOf(p.pos[0]), cell: (p) => posChip(p.pos[0]) },
          { k: 'name', l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => h('a', { href: `#/oyuncu/${p.id}`, class: 'k-cellname' }, h('span', { class: 'k-cellname__n' }, p.name), h('small', { class: 'k-onphone mu tn-ind__pos' }, posChip(p.pos[0], { dim: true }))) },
          { k: 'age', l: 'Yaş', num: true, phone: false, sort: (p) => p.age, cell: (p) => p.age },
          { k: 'dev', l: 'Gelişim', w: '150px', phone: false, sort: (p) => (p.pot ?? p.potR?.[1] ?? p.ovr ?? 0) - (p.ovr ?? 0), tip: 'Şimdiki güç ve potansiyel arası', cell: (p) => devBar(p) },
          { k: 'cond', l: 'Kond.', num: true, phone: false, sort: (p) => p.cond, cell: (p) => h('span', { class: p.cond < 80 ? 'warn' : '' }, `%${p.cond ?? 100}`) },
          { k: 'sharp', l: 'Kesk.', num: true, phone: false, tip: 'Maç keskinliği', sort: (p) => p.sharp, cell: (p) => h('span', { class: (p.sharp ?? 60) < 55 ? 'warn' : '' }, `%${p.sharp ?? 60}`) },
          { k: 'sug', l: 'Öneri', w: '150px', phone: false, sort: (p) => sug.get(p.id)?.area || 'zz', cell: (p) => { const s = sug.get(p.id); if (!s) return h('span', { class: 'mu' }, '–');
            const on = ind[p.id]?.focus === s.area;
            return h('span', { class: 'tn-sug' }, h('span', null, AREAS_TR[s.area] || s.area, h('small', { class: 'mu' }, ` ${fmt.dec(s.v, 0)}`)), on ? icon('check', { size: 14 }) : h('button', { type: 'button', class: 'tn-sug__a', 'aria-label': `${p.name} için ${AREAS_TR[s.area]} odağını uygula`, 'data-tip': 'Uygula', onclick: () => apply(p, s) }, icon('plus', { size: 13 }))); } },
          { k: 'focus', l: 'Odak alanı', w: '170px', sort: (p) => ind[p.id]?.focus || 'zz', cell: (p) => h('div', { class: 'tn-ind' }, select(opts, ind[p.id]?.focus || '', (v) => { guard('individual', () => act.setIndividual(p.id, { focus: v || null })); }, { label: `${p.name} odak alanı` }),
            // phone: the intensity control sits under the focus, so both things the manager came to edit are on screen
            h('div', { class: 'k-onphone' }, intSeg(p))) },
          { k: 'int', l: 'Yoğunluk', w: '230px', phone: false, sort: (p) => ['low', 'normal', 'high'].indexOf(ind[p.id]?.intensity || 'normal'), cell: (p) => intSeg(p) },
        ] }) : h('div', { class: 'k-pn__b' }, all.length
        ? empty('filter', 'Bu süzgece uyan oyuncu yok', 'Birim ya da süzgeci değiştir.', btn('Süzgeci temizle', { kind: 'sec', size: 's', onClick: () => { U.unit = 'all'; U.only = ''; refresh(); } }))
        : empty('squad', 'Kadroda oyuncu yok', 'Oyuncu kaydettiğinde bireysel programları buradan yönetirsin.'))));
}

register({ id: 'training', path: 'antrenman', section: 'training', title: 'Antrenman', render: weekly, onboarding: 'training' });
register({ id: 'training-prog', path: 'antrenman/gelisim', section: 'training', title: 'Gelişim', render: () => h('div', null, pageHead({ title: 'Gelişim', sub: 'Antrenmanın kadroya etkisi: alan eğilimleri, gelişenler ve düşenler' }), progressScreen()) });
register({ id: 'training-ind', path: 'antrenman/bireysel', section: 'training', title: 'Bireysel gelişim', render: individual });

// Altyapı (academy): the youth squad and the club's young professionals, how close each is to the first team,
// mentoring (a senior's professionalism and determination rub off), the next intake day and past intakes.
import { h, btn, panel, pageHead, face, ovr, pot, posChip, seg, chip, empty } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, LINE, LINE_NAME } from '../ds/football.js';
import { toast } from '../ds/overlay.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';
import { cmpAdd } from './compare.js';
import { devBar } from './squad.js';

/** How many senior players a unit needs before a youngster is "in the picture". */
const DEPTH = { gk: 2, def: 7, mid: 7, att: 4 };
const UNIT = [{ v: '', l: 'Tümü' }, { v: 'gk', l: 'Kaleci' }, { v: 'def', l: 'Savunma' }, { v: 'mid', l: 'Orta saha' }, { v: 'att', l: 'Hücum' }];
const ui = { grp: 'youth', unit: '', ready: false, sort: { k: 'pot', dir: -1 } };
const lineOf = (p) => LINE[p.pos[0]] || 'mid';
const mScore = (p) => (p.hid?.prof ?? 10) + (p.at?.det ?? 10);

/** Where a youngster would stand among the senior players of his unit. */
function standing(p, seniors) {
  const ln = lineOf(p); const pool = seniors.filter((q) => q.id !== p.id && lineOf(q) === ln);
  const rank = pool.filter((q) => (q.ovr ?? 0) > (p.ovr ?? 0)).length + 1;
  const ready = rank <= DEPTH[ln] && p.age >= 17;
  return { rank, of: pool.length + 1, ready, ln };
}
/** What a mentor would pass on: professionalism and determination only drift upward, toward a higher example. */
function gainOf(y, m) {
  const g = (a, b) => Math.max(0, (b ?? 10) - (a ?? 10));
  return { prof: g(y.hid?.prof, m.hid?.prof), det: g(y.at?.det, m.at?.det) };
}
/** Best mentors for a young player: senior pros of 24+ who would actually lift him, own unit first on a tie. */
function mentorsFor(p, seniors) {
  const sc = (q) => { const g = gainOf(p, q); return g.prof + g.det + (lineOf(q) === lineOf(p) ? 0.5 : 0) + mScore(q) / 100; };
  return seniors.filter((q) => q.age >= 24 && q.id !== p.id && sc(q) >= 1).sort((a, b) => sc(b) - sc(a)).slice(0, 6);
}
/** Spread suggestions: highest potential first, each senior takes at most two youngsters (existing pairs count). */
function spread(rows, pairs) {
  const load = new Map(); for (const x of pairs) load.set(x.mentor.id, (load.get(x.mentor.id) || 0) + 1);
  for (const x of rows.filter((r) => !r.mentor && r.cands.length).sort((a, b) => (b.p.pot ?? 0) - (a.p.pot ?? 0))) {
    const g = (m) => { const v = gainOf(x.p, m); return v.prof + v.det + (lineOf(m) === lineOf(x.p) ? 0.5 : 0) - 3 * (load.get(m.id) || 0); };
    const pick = x.cands.filter((m) => (load.get(m.id) || 0) < 2).sort((a, b) => g(b) - g(a))[0];
    if (pick) { x.sug = pick; load.set(pick.id, (load.get(pick.id) || 0) + 1); }
  }
}
const gainTip = (y, m) => { const g = gainOf(y, m); return [g.prof ? `profesyonellik +${g.prof}` : '', g.det ? `azim +${g.det}` : ''].filter(Boolean).join(', '); };

function setMentor(y, m) {
  if (!act.setMentor) return;
  const r = act.setMentor(y.id, m.id); toast(r.msg, { tone: r.ok ? 'ok' : 'neg' }); if (r.ok) refresh();
}

function menu(p, x) {
  const ms = x.cands;
  return [
    { l: 'Profili aç', icon: 'user', href: `#/oyuncu/${p.id}` },
    x.youth ? { l: 'A takıma al', icon: 'up', run: () => { act.promote(p.id); toast(`${p.name} A takıma yükseldi`); refresh(); } } : null,
    { l: 'Karşılaştırmaya ekle', icon: 'columns', run: () => cmpAdd(p.id) },
    '-',
    ...(p.age <= 21 && act.setMentor ? ms.filter((m) => m.id !== x.mentor?.id).slice(0, 3).map((m) => ({ l: `Ağabey: ${m.name}`, icon: 'heart', hint: gainTip(p, m) || `${m.age} yaş`, run: () => setMentor(p, m) })) : []),
    x.mentor && act.clearMentor ? { l: 'Ağabeyliği bitir', icon: 'x', run: () => { act.clearMentor(p.id); toast('Ağabeylik bitti'); refresh(); } } : null,
    act.setListed ? { l: p.listed ? 'Kiralık listesinden çıkar' : 'Kiralık listesine koy', icon: 'transfer', hint: p.listed ? '' : 'Süre alsın', run: () => { act.setListed(p.id, !p.listed, { loan: true }); toast(p.listed ? `${p.name} listeden çıkarıldı` : `${p.name} kiralık listesinde`); refresh(); } } : null,
  ];
}

function academy() {
  const me = sel.me(); const c = me.club; const A = sel.academy ? sel.academy() : null;
  const youth = sel.youth(); const yIds = new Set(youth.map((p) => p.id));
  const squad = sel.squad();
  const seniors = squad.filter((p) => !yIds.has(p.id));
  const youngPros = seniors.filter((p) => p.age <= 21);
  const mentorOf = new Map((A?.mentors || []).map((x) => [x.young.id, x.mentor]));
  const decorate = (p) => { const st = standing(p, seniors); return { p, youth: yIds.has(p.id), st, mentor: mentorOf.get(p.id) || null, cands: p.age <= 21 ? mentorsFor(p, seniors) : [] }; };
  const all = [...youth.map(decorate), ...youngPros.map(decorate)];
  spread(all, A?.mentors || []);
  const base = ui.grp === 'youth' ? all.filter((x) => yIds.has(x.p.id)) : ui.grp === 'pro' ? all.filter((x) => youngPros.includes(x.p)) : all;
  const cnt = (u) => base.filter((x) => !u || x.st.ln === u).length;
  let rows = base.filter((x) => (!ui.unit || x.st.ln === ui.unit) && (!ui.ready || x.st.ready));
  const readyYouth = all.filter((x) => yIds.has(x.p.id) && x.st.ready);
  const best = youth.slice().sort((a, b) => (b.pot ?? 0) - (a.pot ?? 0))[0];
  const unmentored = all.filter((x) => x.p.age <= 21 && !x.mentor && x.sug);

  // ---- band
  const item = (l, v, s, cls) => h('div', { class: ['gx-scs__i', cls] }, h('small', null, l), h('b', { class: 'num' }, v), s ? h('span', null, s) : null);
  const next = [];
  if (A && A.youthQ == null) next.push(['Altyapı sorumlusu yok', 'Teknik ekip', '#/ekip', 'neg']);
  if (readyYouth.length) next.push([`${readyYouth.length} genç A takıma hazır`, 'Göster', null, 'ok', () => { ui.grp = 'youth'; ui.ready = true; ui.unit = ''; refresh(); }]);
  if (unmentored.length && act.setMentor) next.push([`${unmentored.length} gencin ağabeyi yok`, 'Ağabeylik', '#aca-mentor', '']);
  if (A && A.days <= 30) next.push([`Seçmeler ${A.days} gün sonra`, 'Takvim', '#/takvim', '']);
  const band = h('section', { class: 'gx-scs aca-band', 'aria-label': 'Altyapı özeti' },
    item('Altyapı', String(youth.length), youngPros.length ? `+${youngPros.length} genç A takımda` : 'oyuncu'),
    best ? item('En yüksek potansiyel', String(best.pot ?? '–'), best.name) : null,
    A ? item('Sonraki seçmeler', fmt.dm(A.next), `${A.days} gün · ~${A.expected} genç`) : null,
    A ? item('Tesisler', `${A.facYouth}/20`, `altyapı · işe alım ${A.facRecruit}/20`) : item('Altyapı tesisi', `${c.facilities?.youth ?? '–'}/20`),
    A ? item('Altyapı sorumlusu', A.youthQ == null ? 'Yok' : `${fmt.dec(A.youthQ, 1)}`, A.youthQ == null ? 'gençler yavaş gelişir' : `gelişim ${A.youthDev >= 0 ? '+' : '−'}%${Math.abs(A.youthDev)}`, A.youthQ == null ? 'is-neg' : null) : null,
    next.length ? h('div', { class: 'gx-scs__n' }, h('small', null, 'Sıradaki adım'), h('span', null, next.map(([t, l, href, tone, run]) => h('a', { class: ['gx-scs__c', tone === 'neg' && 'is-neg', tone === 'ok' && 'is-ok'], href: href || '#',
      onclick: run ? (e) => { e.preventDefault(); run(); } : href && href.startsWith('#aca') ? (e) => { e.preventDefault(); document.getElementById(href.slice(1))?.scrollIntoView({ block: 'start' }); } : null }, t, h('em', null, l))))) : null);

  // ---- filters
  const bar = h('div', { class: 'aca-bar' },
    seg([{ v: 'youth', l: `Altyapı (${youth.length})` }, { v: 'pro', l: `21 yaş altı A takım (${youngPros.length})` }, { v: 'all', l: 'Hepsi' }], ui.grp, (v) => { ui.grp = v; refresh(); }, { label: 'Grup' }),
    h('div', { class: 'aca-units', role: 'group', 'aria-label': 'Bölge', 'data-hscroll': '' }, UNIT.map((u) => chip(u.l, { on: ui.unit === u.v, count: cnt(u.v), onClick: () => { ui.unit = u.v; refresh(); } }))),
    chip('Yalnız A takıma hazır', { on: ui.ready, icon: 'check', onClick: () => { ui.ready = !ui.ready; refresh(); } }));

  // ---- table
  const sortMap = { pos: (x) => ['gk', 'def', 'mid', 'att'].indexOf(x.st.ln), name: (x) => x.p.name, age: (x) => x.p.age, ovr: (x) => x.p.ovr ?? 0, pot: (x) => x.p.pot ?? 0, gap: (x) => (x.p.pot ?? 0) - (x.p.ovr ?? 0), st: (x) => -x.st.rank, until: (x) => x.p.until || '' };
  const tbl = table({ id: 'aca', rows, sort: ui.sort, onSort: (s) => { ui.sort = s; refresh(); }, rowKey: (x) => x.p.id, onRow: (x) => go(`#/oyuncu/${x.p.id}`), rowClass: (x) => x.st.ready && 'is-ready',
    cols: [
      { k: 'pos', l: 'Mvk', w: '58px', sort: sortMap.pos, cell: (x) => posChip(x.p.pos[0]) },
      { k: 'name', l: 'Oyuncu', sticky: true, sort: sortMap.name, cell: (x) => ctxOn(h('span', { class: 'k-cellname' }, face(x.p, x.p.club, 28), h('a', { href: `#/oyuncu/${x.p.id}`, class: 'k-cellname__n' }, x.p.name), x.p.listed ? h('small', { class: 'aca-tag' }, 'kiralık') : null), () => menu(x.p, x), { title: x.p.name }) },
      { k: 'age', l: 'Yaş', num: true, w: '52px', sort: sortMap.age, cell: (x) => x.p.age },
      { k: 'ovr', l: 'Güç', num: true, w: '60px', sort: sortMap.ovr, cell: (x) => ovr(x.p) },
      { k: 'pot', l: 'Pot.', num: true, w: '60px', sort: sortMap.pot, cell: (x) => pot(x.p) },
      { k: 'gap', l: 'Gelişim', w: '104px', phone: false, sort: sortMap.gap, tip: 'Dolu: bugünkü güç. Çerçeve: potansiyele kalan yol.', cell: (x) => devBar(x.p) },
      { k: 'st', l: 'A takımda', w: '128px', sort: sortMap.st, tip: 'Bugünkü gücüyle kendi bölgesinde kaçıncı olurdu', cell: (x) => h('span', { class: ['aca-st', x.st.ready && 'is-ready'] }, h('b', { class: 'num' }, `${x.st.rank}.`), h('small', null, `${LINE_NAME[x.st.ln]} · ${x.st.of}`)) },
      { k: 'men', l: 'Ağabey', w: '128px', phone: false, cell: (x) => x.mentor ? h('a', { class: 'aca-men', href: `#/oyuncu/${x.mentor.id}` }, face(x.mentor, x.mentor.club, 20), h('span', { class: 'ell' }, x.mentor.short || x.mentor.name))
        : x.sug && act.setMentor ? h('button', { type: 'button', class: 'k-link aca-sug', 'data-tip': `${x.sug.name} · ${gainTip(x.p, x.sug)}`, onclick: () => setMentor(x.p, x.sug) }, `+ ${x.sug.short || x.sug.name}`) : h('span', { class: 'mu' }, '–') },
      { k: 'until', l: 'Sözleşme', w: '86px', phone: false, sort: sortMap.until, cell: (x) => h('span', { class: 'num' }, fmt.until(x.p.until)) },
      { k: 'act', l: '', w: '120px', cell: (x) => h('span', { class: 'aca-act' }, yIds.has(x.p.id) ? btn('Yükselt', { kind: x.st.ready ? 'sec' : 'ghost', size: 's', onClick: () => { act.promote(x.p.id); toast(`${x.p.name} A takıma yükseldi`); refresh(); } }) : null, ctxBtn(() => menu(x.p, x), { title: () => x.p.name, label: 'Diğer işlemler' })) }],
    empty: base.length ? empty('filter', 'Bu süzgece uyan genç yok', 'Bölgeyi ya da "hazır" süzgecini kaldır.', btn('Süzgeci temizle', { kind: 'ghost', size: 's', onClick: () => { ui.unit = ''; ui.ready = false; refresh(); } }))
      : ui.grp === 'pro' ? empty('user', 'A takımda 21 yaş altı oyuncu yok', 'Altyapıdan hazır olanları yükselt ya da genç transferlere bak.', btn('Genç oyuncu ara', { kind: 'ghost', size: 's', href: '#/transfer/arama' }))
        : empty('user', 'Altyapıda oyuncu yok', `Yeni gençler ${A ? fmt.long(A.next) : 'baharda'} seçmelerle gelir. Altyapı tesisi ve iyi bir altyapı sorumlusu daha yetenekli gençler getirir.`, btn('Teknik ekibe git', { kind: 'ghost', size: 's', href: '#/ekip' })) });

  // ---- side: nearest to the first team
  const near = all.filter((x) => yIds.has(x.p.id)).sort((a, b) => a.st.rank / DEPTH[a.st.ln] - b.st.rank / DEPTH[b.st.ln] || (b.p.ovr ?? 0) - (a.p.ovr ?? 0)).slice(0, 4);
  const nearP = panel('A takıma en yakın', { sub: 'Bugünkü gücüyle bölgesindeki sırası' }, near.length
    ? h('ul', { class: 'aca-near' }, near.map((x) => h('li', null, face(x.p, x.p.club, 34), h('div', { class: 'ell' }, h('a', { href: `#/oyuncu/${x.p.id}` }, h('b', null, x.p.name)), h('small', null, posChip(x.p.pos[0], { dim: true }), x.st.rank >= x.st.of ? ` ${x.p.age} yaş · sonuncu` : ` ${x.p.age} yaş · ${x.st.rank}. sırada`)),
      h('span', { class: 'aca-near__m' }, h('i', { style: { width: `${Math.max(6, Math.min(100, (DEPTH[x.st.ln] / x.st.rank) * 60))}%` } })),
      x.st.ready ? btn('Yükselt', { kind: 'sec', size: 's', onClick: () => { act.promote(x.p.id); toast(`${x.p.name} A takıma yükseldi`); refresh(); } }) : h('small', { class: 'mu' }, 'henüz değil'))))
    : empty('user', 'Altyapı boş', 'Seçme gününden sonra en hazır gençler burada sıralanır.'));

  // ---- side: mentoring
  const pairs = A?.mentors || [];
  const mentP = act.setMentor ? panel('Ağabeylik', { id: 'aca-mentor', sub: '21 yaş altı genç, 24 yaş üstü örnek bir oyuncuyla eşleşir; profesyonellik ve azim ona geçer' },
    pairs.length ? h('ul', { class: 'aca-pairs' }, pairs.map((x) => h('li', null, face(x.young, x.young.club, 28), h('a', { class: 'ell', href: `#/oyuncu/${x.young.id}`, title: x.young.name }, x.young.short || x.young.name), h('span', { class: 'mu', 'aria-hidden': 'true' }, '←'), face(x.mentor, x.mentor.club, 28), h('a', { class: 'ell', href: `#/oyuncu/${x.mentor.id}`, title: x.mentor.name }, x.mentor.short || x.mentor.name),
      h('button', { type: 'button', class: 'k-link', onclick: () => { act.clearMentor(x.young.id); toast('Ağabeylik bitti'); refresh(); } }, 'Bitir')))) : null,
    unmentored.length ? h('div', { class: 'aca-sugs' }, h('small', { class: 'aca-sugs__h' }, 'Öneriler'),
      h('ul', { class: 'aca-pairs' }, unmentored.sort((a, b) => (b.p.pot ?? 0) - (a.p.pot ?? 0)).slice(0, 4).map((x) => h('li', null, face(x.p, x.p.club, 28), h('a', { class: 'ell', href: `#/oyuncu/${x.p.id}`, title: x.p.name }, x.p.short || x.p.name), h('span', { class: 'mu', 'aria-hidden': 'true' }, '←'), face(x.sug, x.sug.club, 28), h('span', { class: 'ell', 'data-tip': gainTip(x.p, x.sug) }, x.sug.short || x.sug.name),
        btn('Eşleştir', { kind: 'ghost', size: 's', onClick: () => setMentor(x.p, x.sug) })))))
      : pairs.length ? null : empty('heart', 'Eşleştirilecek genç yok', '21 yaş ve altı oyuncular geldikçe öneriler burada çıkar.')) : null;

  // ---- side: intake history
  const ins = (A?.intakes || []).slice(-6);
  const maxN = Math.max(1, ...ins.map((x) => x.n));
  const histP = panel('Seçme geçmişi', { sub: A ? `Sonraki: ${fmt.long(A.next)}` : null }, ins.length
    ? h('ol', { class: 'aca-hist' }, ins.map((x) => h('li', { class: x.golden ? 'is-gold' : null }, h('span', { class: 'num' }, `${x.season}/${String(x.season + 1).slice(2)}`),
      h('span', { class: 'aca-hist__b' }, h('i', { style: { width: `${(x.n / maxN) * 100}%` } })), h('b', { class: 'num' }, `${x.n}`), h('small', null, `en iyi pot. ${x.maxPot}`), x.golden ? h('em', null, 'Altın nesil') : null)))
    : empty('calendar', 'Henüz seçme yapılmadı', A ? `İlk seçmeler ${fmt.long(A.next)}. Beklenen: yaklaşık ${A.expected} genç.` : 'Seçmeler her yıl baharda yapılır.'));

  return h('div', { class: 'aca' },
    pageHead({ title: 'Altyapı', sub: A ? `${youth.length} genç oyuncu · seçme günü ${fmt.long(A.next)}` : `${youth.length} genç oyuncu` }),
    band, bar,
    h('div', { class: 'aca-l' }, panel(null, { flush: true, cls: 'aca-t' }, tbl), h('div', { class: 'aca-side' }, nearP, mentP, histP)));
}

register({ id: 'youth', path: 'altyapi', section: 'squad', title: 'Altyapı', render: academy });

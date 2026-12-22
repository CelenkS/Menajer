// Kulüp: our club (board, supporters, stadium, facilities, rivals), any club's profile, finances (budgets, income and
// spending, balance trend, season forecast), backroom staff (what each role does, staff market) and the history book.
import { h, icon, btn, iconBtn, panel, pageHead, crest, face, empty, tag, bar, facts, formRow, seg, stepper, field, select } from '../ds/ui.js';
import { sheet, toast, confirmBox } from '../ds/overlay.js';
import { budgetSlider } from '../ds/budget.js';
import { table } from '../ds/table.js';
import { lineChart, hbars } from '../ds/charts.js';
import { fmt, expText, styleOf, clubShort } from '../ds/football.js';
import { sel, act } from '../port.js';
import { responsibilities } from './delegation.js';
import { register, go, refresh } from '../router.js';
import { posChip, ovr } from '../ds/ui.js';
import './facilities.js'; // Stadyum ve tesisler (kulup/stadyum)
import { MATCH_FX } from '../../career/staff.js';
import { starsEl, starsOf, leagueRef } from '../ds/stars.js';
import { kitSetSvg } from '../ds/kitsvg.js';

/** The club's home, away and third kits (procedural designs, crest on the chest). */
function kitsPanel(c) {
  const t = document.createElement('template'); t.innerHTML = kitSetSvg(c, 480); const sv = /** @type {SVGElement} */ (t.content.firstElementChild);
  sv.style.width = '100%'; sv.style.height = 'auto'; sv.style.maxWidth = '560px'; sv.style.display = 'block'; sv.style.margin = '0 auto';
  return panel('Formalar', { sub: 'İç saha, deplasman, üçüncü' }, sv);
}

const ROLE_TR = { manager: 'Teknik direktör', assistant: 'Yardımcı antrenör', coach: 'Antrenör', gkcoach: 'Kaleci antrenörü', setpiece: 'Duran top antrenörü', fitness: 'Kondisyoner', physio: 'Fizyoterapist',
  scout: 'Gözlemci', analyst: 'Performans analisti', dof: 'Sportif direktör', youthcoach: 'Altyapı sorumlusu', chairman: 'Başkan', agent: 'Oyuncu menajeri' };
const ROLE_FX = { assistant: 'Maç içi öneriler ve otomatik kararların kalitesi', coach: 'Antrenmandaki gelişim hızı', gkcoach: 'Kalecilerin gelişimi', setpiece: 'Duran top uyumunun artış hızı',
  fitness: 'Kondisyonun toparlanması, sakatlık riskinin düşmesi', physio: 'Sakatlıktan dönüş süresi', scout: 'Oyuncu bilgisinin doğruluğu ve hızı', analyst: 'Rakip raporu ve maç hazırlığı etkisi',
  dof: 'Transfer görüşmeleri', youthcoach: 'Altyapıdan gelen oyuncuların kalitesi' };
const ROLE_KEY = { assistant: ['tactical', 'manMgmt'], coach: ['technical', 'tactical'], gkcoach: ['goalkeeping'], setpiece: ['setPieces'], fitness: ['fitness', 'sportsScience'], physio: ['physio', 'sportsScience'],
  scout: ['judgingAbility', 'judgingPotential'], analyst: ['analysis', 'tactical'], dof: ['negotiation', 'judgingAbility'], youthcoach: ['youth', 'judgingPotential'] };
const FAC_TR = { train: 'Antrenman tesisleri', youth: 'Altyapı tesisleri', recruit: 'Altyapı gözlem ağı', juniorCoaching: 'Altyapı antrenörlüğü' };
const word = (v) => (v >= 80 ? 'Çok iyi' : v >= 65 ? 'İyi' : v >= 45 ? 'Orta' : v >= 30 ? 'Zayıf' : 'Kritik');
const of20 = (v) => (v >= 17 ? 'Seçkin' : v >= 14 ? 'Çok iyi' : v >= 11 ? 'İyi' : v >= 8 ? 'Orta' : 'Zayıf');

function meter(label, v, href) {
  return h(href ? 'a' : 'div', { class: 'cl-m', href }, h('span', null, label), h('b', { class: 'num' }, `%${Math.round(v)}`), h('small', null, word(v)), bar(v, { tone: v < 30 ? 'neg' : v < 45 ? 'warn' : '', label: `${label} %${Math.round(v)}` }));
}

// ------------------------------------------------------------------ our club
function clubHome() {
  const c = sel.me().club; const comp = sel.comp(c.compId);
  const fin = sel.finance();
  const chair = c.chairmanId != null ? sel.person(c.chairmanId) : null;
  const rivals = (c.rivals || []).map((r) => sel.club(typeof r === 'object' ? r.id ?? r.clubId : r)).filter(Boolean);
  const exp = c.board?.expectation;
  const st = c.stadium || {};
  const tro = Object.entries(c.trophies || {}).filter(([, v]) => (Array.isArray(v) ? v.length : v));
  const ord = (n) => `${n}.`;
  const P = (o, el) => { if (el) el.style.order = String(o); return el; };
  const fansPanel = () => {
    const f = c.fans || {}; const post = (sel.fanFeed?.(6) || []).find((x) => !x.rival);
    const fill = f.base && st.seats ? Math.round(f.base / st.seats * 100) : null;
    return panel('Taraftar', { sub: f.base ? `${fmt.int(f.base)} kişilik çekirdek` : null },
      meter('Taraftar memnuniyeti', f.mood ?? 60),
      facts([fill != null ? ['Çekirdek ve stadyum', fill >= 100 ? `Koltuk sayısından fazla (%${fill}); maç günü talep yüksek` : `Koltukların %${fill}'i kadar; kalanı maçın önemine bağlı`] : null]),
      h('p', { class: 't-s mu cl-fan-why' }, 'Memnuniyeti galibiyetler, derbi sonuçları, gençlere verilen süre ve bilet fiyatları belirler.'),
      post ? h('blockquote', { class: 'cl-fanq' }, h('p', null, post.text), h('cite', null, post.name || post.user || 'Taraftar', post.handle ? h('span', null, ` @${post.handle}`) : null)) : null,
      rivals.length ? h('div', { class: 'cl-riv' }, h('span', { class: 't-s mu' }, 'Ezeli rakipler'), rivals.map((r) => h('a', { href: `#/kulupler/${r.id}`, class: 'cl-chip' }, crest(r, 18), clubShort(r)))) : null);
  };
  return h('div', null,
    h('section', { class: 'cl-hero' }, crest(c, 104),
      h('div', { class: 'cl-hero__t' }, h('h1', { class: 't-d1' }, c.name), h('p', null, [c.city, c.founded && `${c.founded} yılında kuruldu`, comp?.name].filter(Boolean).join(', '))),
      h('dl', { class: 'k-kpis' }, [['Kasa', fmt.money(fin.balance)], ['Transfer bütçesi', fmt.money(fin.transferBudget)], ['Ün', String(c.rep ?? '–')]].map(([l, v]) => h('div', { class: 'k-kpi' }, h('dt', null, l), h('dd', { class: 'num' }, v))))),
    // two independent columns (no row gaps under a short panel); on narrow screens the columns dissolve and `order` sets the reading order
    h('div', { class: 'cl-cols' },
      h('div', { class: 'cl-col' },
        P(1, panel('Yönetim', { sub: chair ? `Başkan ${chair.name}` : null },
          meter('Yönetim güveni', c.board?.confidence ?? 60),
          facts([['Sezon beklentisi', expText(exp)], exp?.cup && ['Kupa hedefi', typeof exp.cup === 'string' ? ({ R16: 'Son 16', QF: 'Çeyrek final', SF: 'Yarı final', F: 'Final', W: 'Şampiyonluk' }[exp.cup] || exp.cup) : String(exp.cup)],
            null]),
          // the vision is a list of goals: one per line across the panel (it was squeezed into a 150 px fact column)
          (c.board?.vision || []).length ? h('div', { class: 'cl-vis' }, h('small', null, 'Vizyon'), h('ul', null, c.board.vision.map((v) => h('li', null, typeof v === 'string' ? v : v.text || v.k)))) : null)),
        P(3, fansPanel()),
        P(5, panel('Stadyum', { sub: st.name, action: h('a', { class: 'k-link', href: '#/kulup/stadyum' }, 'Genişlet', icon('right', { size: 14 })) },
          facts([['Kapasite', `${fmt.int(st.seats || 0)} koltuk`], st.pitch != null ? ['Zemin', of20(st.pitch)] : null, st.age != null ? ['Yaş', `${st.age} yıl`] : null, ['Bilet fiyatı', fin.ticket != null ? `€${fin.ticket}` : '–'], ['Mülkiyet', st.owned === false ? 'Belediyeden kiralık' : 'Kulübün']]))),
        P(7, panel('Kupalar', { action: h('a', { class: 'k-link', href: '#/kulup/tarih' }, 'Tarih kitabı', icon('right', { size: 14 })) },
          tro.length ? h('ul', { class: 'cl-tro' }, tro.map(([k, v]) => { const n = Array.isArray(v) ? v.length : v; const nm = sel.comp(+k)?.name || k; return h('li', null, icon('comps', { size: 18 }), h('span', null, nm), h('b', { class: 'num' }, `${n}`)); }))
            : empty('comps', 'Müzede yer var', 'Kulübün bu dünyada henüz kupası yok. İlki senin döneminde gelebilir.')))),
      h('div', { class: 'cl-col' },
        P(2, strengthPanel(c, comp, exp, ord)),
        P(4, panel('Tesisler', { action: h('a', { class: 'k-link', href: '#/kulup/stadyum' }, 'Yatırım yap', icon('right', { size: 14 })) }, h('ul', { class: 'cl-fac' }, Object.entries(c.facilities || {}).map(([k, v]) => h('li', null, h('span', null, FAC_TR[k] || k), h('span', { class: 'cl-fac__b', role: 'img', 'aria-label': `${v} / 20` }, Array.from({ length: 20 }, (_, i) => h('i', { class: i < v ? 'is-on' : '' }))), h('b', null, of20(v))))))),
        P(6, kitsPanel(c)))));
}

/** Squad strength by line against the league, the pre-season prediction and where the club stands now. */
function strengthPanel(c, comp, exp, ord) {
  const ss = sel.squadStrength?.(c.id);
  const tbl = comp?.kind === 'league' ? sel.table(comp.id) : [];
  const idx = tbl.findIndex((r) => r.clubId === c.id); const row = idx >= 0 ? tbl[idx] : null;
  const played = row?.p || 0;
  if (!ss || !ss.n) return panel('Kadro gücü', null, h('p', { class: 'mu' }, 'Lig tablosu oluşunca kadro gücü burada karşılaştırılır.'));
  const n = ss.n; const xi = ss.lines.xi;
  const LN = [['gk', 'Kaleci'], ['def', 'Savunma'], ['mid', 'Orta saha'], ['att', 'Hücum'], ['depth', 'Yedekler']];
  const tone = (r) => (r <= Math.ceil(n * 0.25) ? 'acc' : r > n - Math.ceil(n * 0.25) ? 'neg' : '');
  const headline = xi.rank === 1 ? 'Ligin en güçlü kadrosu' : `Ligin ${ord(xi.rank)} en güçlü kadrosu`;
  const target = exp?.pos ? `${expText(exp)} (${ord(exp.pos)} sıra ve üstü)` : expText(exp);
  const now = row && played ? `${ord(idx + 1)} sıra, ${played} maçta ${row.pts} puan` : 'Lig henüz başlamadı';
  const gap = row && played && exp?.pos ? idx + 1 - exp.pos : null;
  return panel('Kadro gücü ve tahmin', { sub: `${comp?.name || 'Lig'}, ${n} takım`, action: h('a', { class: 'k-link', href: '#/kadro' }, 'Kadro', icon('right', { size: 14 })) },
    h('div', { class: 'cl-str__h' }, h('b', { class: ['num', tone(xi.rank)] }, ord(xi.rank)), h('div', null, h('strong', null, headline), h('span', { class: 't-s mu' }, 'En iyi on bir, mevki mevki ligdeki diğer kadrolarla karşılaştırıldı'))),
    h('ul', { class: 'cl-str' }, LN.map(([k, l]) => {
      const x = ss.lines[k]; if (!x || x.v == null) return null;
      const span = Math.max(1, x.best - x.worst); const pct = 8 + (x.v - x.worst) / span * 92; const avg = 8 + (x.avg - x.worst) / span * 92;
      return h('li', null, h('span', null, l),
        h('span', { class: 'cl-str__b', role: 'img', 'aria-label': `${l}: ligde ${x.rank}. (${n} takım)` }, h('i', { class: tone(x.rank), style: { width: `${pct}%` } }), h('em', { style: { left: `${avg}%` }, title: 'Lig ortalaması' })),
        h('b', { class: ['num', tone(x.rank)] }, ord(x.rank)));
    })),
    h('p', { class: 't-s mu cl-str__k' }, 'Çubuk ligin en zayıfından en güçlüsüne; ince çizgi lig ortalaması.'),
    facts([ss.preRank ? ['Sezon öncesi tahmin', `${ord(ss.preRank)} sıra`] : null, ['Yönetimin hedefi', target],
      ['Şu an', gap == null ? now : h('span', null, now, ', ', h('b', { class: gap > 0 ? 'neg' : 'acc' }, gap > 0 ? `hedefin ${gap} sıra gerisinde` : gap === 0 ? 'hedefte' : `hedefin ${-gap} sıra önünde`))]]));
}

// ------------------------------------------------------------------ any club
function clubProfile({ id }) {
  const c = sel.club(+id);
  if (!c) return empty('club', 'Kulüp bulunamadı', 'Bu kulüp artık yok ya da bağlantı hatalı.', btn('Lige dön', { kind: 'sec', href: '#/maclar/lig' }));
  if (c.id === sel.me().club?.id) return clubHome();
  const comp = sel.comp(c.compId); const mgr = c.managerId != null ? sel.person(c.managerId) : null;
  const rows = sel.squad(c.id);
  const lref = comp ? leagueRef(comp.id) : null; // stars relative to the club's own league
  const res = sel.fixtures({ clubId: c.id, played: true }).slice(-5);
  const formL = res.map((f) => { const us = f.home === c.id ? 0 : 1; const a = f.result[us], b = f.result[1 - us]; return a > b ? 'G' : a < b ? 'M' : 'B'; });
  const tbl = comp ? sel.table(comp.id) : []; const pos = tbl.findIndex((r) => r.clubId === c.id) + 1;
  const val = rows.reduce((s, p) => s + (p.value || 0), 0);
  return h('div', null,
    h('section', { class: 'cl-hero' }, crest(c, 104),
      h('div', { class: 'cl-hero__t' }, h('h1', { class: 't-d1' }, c.name), h('p', null, [c.city, comp?.name, pos && tbl[pos - 1]?.p ? `${pos}. sırada` : null].filter(Boolean).join(', ')), formL.length ? formRow(formL) : null),
      h('dl', { class: 'k-kpis' }, [['Kadro değeri', fmt.money(val)], ['Ün', String(c.rep ?? '–')], ['Stadyum', `${fmt.int(c.stadium?.seats || 0)}`]].map(([l, v]) => h('div', { class: 'k-kpi' }, h('dt', null, l), h('dd', { class: 'num' }, v))))),
    dossier(c, comp, tbl, pos, rows),
    h('div', { class: 'cl-two' },
      panel('Kadro', { flush: true, sub: `${rows.length} oyuncu` }, table({ id: 'club-squad', rows, sort: { k: 'ovr', dir: -1 }, onRow: (p) => go(`#/oyuncu/${p.id}`), cols: [
        { k: 'pos', l: 'Mvk', w: '58px', cell: (p) => posChip(p.pos[0]) },
        { k: 'name', l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => h('span', { class: 'k-cellname' }, face(p, c, 32), h('span', { class: 'k-cellname__n' }, p.name), h('small', { class: 'k-nophone' }, p.nat)) },
        { k: 'age', l: 'Yaş', num: true, sort: (p) => p.age, cell: (p) => p.age },
        { k: 'stars', l: 'Yetenek ve potansiyel', w: '150px', tip: `Kendi ligine göre (${comp?.name || 'lig'}): dolu yıldız şu anki yetenek, açık renk potansiyel`, sort: (p) => { const st = starsOf(p, lref); return st.ab * 10 + (st.hi ?? st.ab); }, cell: (p) => starsEl(p, { ref: lref }) },
        { k: 'ovr', l: 'Güç', num: true, sort: (p) => p.ovr ?? (p.ovrR ? p.ovrR[1] : 0), cell: (p) => ovr(p) },
        { k: 'apps', l: 'Maç', num: true, phone: false, tip: 'Bu sezon oynadığı maç', sort: (p) => p.stats?.apps || 0, cell: (p) => p.stats?.apps || 0 },
        { k: 'g', l: 'Gol', num: true, phone: false, sort: (p) => p.stats?.g || 0, cell: (p) => p.stats?.g || 0 },
        { k: 'avgR', l: 'Ort.', num: true, phone: false, tip: 'Bu sezonki ortalama maç puanı', sort: (p) => p.stats?.avgR || 0, cell: (p) => (p.stats?.avgR ? fmt.dec(p.stats.avgR, 2) : '–') },
        { k: 'value', l: 'Değer', num: true, sort: (p) => p.value, cell: (p) => fmt.money(p.value) },
        { k: 'wage', l: 'Maaş', num: true, phone: false, tip: 'Haftalık', sort: (p) => p.wage || 0, cell: (p) => (p.wage ? fmt.money(p.wage) : '–') }] })),
      h('div', { class: 'cl-side' },
        kitsPanel(c),
        panel('Teknik direktör', {}, mgr ? h('div', { class: 'cl-mgr' }, face(mgr.id, c, 56, mgr.ext?.look || {}), h('div', null, h('b', null, mgr.name), h('small', null, styleOf(mgr) || 'Dengeli oyun'))) : h('p', { class: 'mu' }, 'Koltuk boş')),
        panel('Son maçlar', { flush: true }, res.length ? h('ol', { class: 'cp-rd' }, res.slice().reverse().map((f) => { const a = sel.club(f.home), b = sel.club(f.away);
          return h('li', null, h('span', { class: 'ell ra' }, clubShort(a)), crest(a, 16), h('b', { class: 'num' }, `${f.result[0]}–${f.result[1]}`), crest(b, 16), h('span', { class: 'ell' }, clubShort(b))); }))
          : h('div', { class: 'k-pn__b' }, empty('calendar', 'Henüz maç yok', 'Sezon başladığında sonuçlar burada görünür.'))))));
}

/**
 * Club file: what a manager weighing a job (or an opponent) needs before deciding — the board's demand and mood,
 * money, how the club plays, its training ground and where it stands now and in recent seasons.
 */
function dossier(c, comp, tbl, pos, rows) {
  const b = c.board || {}; const f = c.finance || {}; const t = c.tactics || {};
  const mgr = c.managerId != null ? sel.person(c.managerId) : null;
  const formation = t.formation || mgr?.style?.formation || null;
  const wageBill = rows.reduce((s, p) => s + (p.wage || 0), 0);
  const row = pos ? tbl[pos - 1] : null;
  const conf = b.confidence != null ? Math.round(b.confidence) : null;
  const mood = c.fans?.mood != null ? Math.round(c.fans.mood) : null;
  const word = (v) => (v >= 70 ? 'Çok iyi' : v >= 55 ? 'İyi' : v >= 40 ? 'Gergin' : 'Kötü');
  const ages = rows.filter((p) => p.age).map((p) => p.age); const avgAge = ages.length ? ages.reduce((a, x) => a + x, 0) / ages.length : null;
  const hist = (c.hist || []).slice(-3).reverse();
  const grp = (title, pairs) => h('section', { class: 'cl-dos__g' }, h('h3', { class: 'cl-dos__h' }, title), facts(pairs));
  return panel('Kulüp dosyası', { sub: 'Yönetim, para, oyun tarzı ve son sezonlar' }, h('div', { class: 'cl-dos' },
    grp('Yönetim', [
      ['Sezon beklentisi', b.expectation ? expText(b.expectation) : '–'],
      conf != null ? ['Yönetimin güveni', `%${conf}, ${word(conf).toLocaleLowerCase('tr')}`] : null,
      mood != null ? ['Taraftar', `%${mood}, ${word(mood).toLocaleLowerCase('tr')}`] : null,
      b.form ? ['Son form', b.form.split('').join(' ')] : null]),
    grp('Mali durum', [
      ['Kasa', h('span', { class: f.balance < 0 ? 'neg' : '' }, fmt.money(f.balance || 0))],
      ['Transfer bütçesi', fmt.money(f.transferBudget || 0)],
      ['Oyuncu maaşları', `${fmt.money(wageBill)}/hf`],
      f.wageBudget ? ['Maaş bütçesi', `${fmt.money(f.wageBudget)}/hf`] : null,
      (f.debt || f.loan?.principal) ? ['Borç', h('span', { class: 'neg' }, fmt.money((f.loan?.principal || 0) || f.debt))] : null]),
    grp('Oyun tarzı', [
      ['Diziliş', formation || 'Belli değil'],
      mgr ? ['Hocanın tarzı', styleOf(mgr) || 'Dengeli oyun'] : null,
      ['Kadro', `${rows.length} oyuncu${avgAge ? `, yaş ort. ${fmt.dec(avgAge, 1)}` : ''}`],
      c.stadium?.seats ? ['Stadyum', `${fmt.int(c.stadium.seats)} kişilik`] : null]),
    grp('Tesisler', Object.entries(c.facilities || {}).map(([k, v]) => [FAC_TR[k] || k, `${of20(v)} (${v}/20)`])),
    grp('Lig durumu', row && row.p ? [
      ['Sıra', `${pos}. / ${tbl.length}`], ['Puan', `${row.pts} (${row.p} maç)`], ['Averaj', `${row.gf}–${row.ga}`]] : [['Lig', comp?.name || '–'], ['Sezon', 'Henüz maç oynanmadı']]),
    hist.length ? grp('Son sezonlar', hist.map((x) => [x.season != null ? String(x.season) : 'Sezon', `${x.pos}. sıra, ${x.pts} puan${x.tier > 1 ? ` (${x.tier}. lig)` : ''}`])) : null));
}

// ------------------------------------------------------------------ finance
function finance() {
  const f = sel.finance();
  const inc = Object.entries(f.income || {}).map(([l, v]) => ({ l, v: Math.round(v) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const out = Object.entries(f.spend || {}).map(([l, v]) => ({ l, v: Math.round(v) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const series = f.series || [];
  const wagePct = f.wageBudget ? Math.round((f.wageBill ?? f.wages ?? 0) / f.wageBudget * 100) : null;
  const fc = f.forecast || {};
  const P = (o, el) => { if (el) el.style.order = String(o); return el; };
  return h('div', null,
    pageHead({ title: 'Finans', sub: 'Bütçeler, gelir ve giderler; maaşlar haftalıktır', kpis: [
      { l: 'Kasa', v: fmt.money(f.balance), tone: f.balance < 0 ? 'neg' : null }, { l: 'Transfer bütçesi', v: fmt.money(f.transferBudget) }, { l: 'Maaş bütçesi', v: fmt.money(f.wageBudget), sub: '/hf' }] }),
    // phones hide the masthead figures: the three numbers this screen is about stay visible here
    h('dl', { class: 'fn-kp' }, [['Kasa', fmt.money(f.balance), f.balance < 0], ['Transfer bütçesi', fmt.money(f.transferBudget)], ['Maaş bütçesi', `${fmt.money(f.wageBudget)}/hf`]].map(([l, v, n]) => h('div', null, h('dt', null, l), h('dd', { class: ['num', n && 'neg'] }, v)))),
    h('div', { class: 'fn-top' },
      panel('Bütçe dengesi', { sub: 'Transfer parasını maaşa ya da maaş payını transfere aktar', cls: 'k-span2' }, budgetSlider({ onChange: refresh }))),
    h('div', { class: 'cl-cols' }, h('div', { class: 'cl-col' },
      P(1, panel('Oyuncu maaşları', { sub: 'Haftalık, maaş bütçesine sayılan' }, h('div', { class: 'fn-w' },
        h('div', { class: 'fn-w__v' }, h('b', { class: 'num' }, fmt.money(f.wageBill ?? f.wages ?? 0)), h('span', null, ` / ${fmt.money(f.wageBudget)}`)),
        wagePct != null ? bar(Math.min(100, wagePct), { tone: wagePct > 100 ? 'neg' : wagePct > 92 ? 'warn' : '', label: `Maaş bütçesinin %${wagePct} kullanımda` }) : null,
        h('p', { class: 't-s mu' }, wagePct == null ? '' : wagePct > 100 ? `Maaşlar bütçeyi %${wagePct - 100} aşıyor. Yönetim yeni sözleşmelere sıcak bakmaz.` : `Bütçenin %${wagePct} kullanımda; yeni sözleşmeler için ${fmt.money(Math.max(0, f.wageBudget - (f.wageBill ?? f.wages ?? 0)))}/hf alan var.`),
        f.staffBill != null ? facts([['Oyuncular', fmt.wage(f.wageBill)], ['Teknik ekip', fmt.wage(f.staffBill)]]) : null))),
      P(3, panel('Gelirler', { sub: 'Bu sezon' }, inc.length ? hbars(inc, { fmt: fmt.money, label: 'Gelir kalemleri' }) : empty('euro', 'Henüz gelir yok', 'Bilet, yayın ve sponsor gelirleri maçlar oynandıkça burada birikir.')))),
      h('div', { class: 'cl-col' },
      P(2, panel('Sezon tahmini', { sub: 'Mevcut gidişle, bir sezonluk' }, fc.income != null ? facts([['Beklenen gelir', fmt.money(fc.income)], ['Beklenen gider', fmt.money(fc.costs)], ['Sonuç', h('b', { class: fc.net < 0 ? 'neg' : 'acc' }, fmt.money(fc.net))]])
        : h('p', { class: 'mu' }, 'Tahmin ilk ay kapanınca hazırlanır.'),
        fc.parts ? h('div', { class: 'fn-fc' },
          h('div', null, h('small', { class: 'fn-fc__h' }, 'Gelir kalemleri'), hbars([['Bilet', fc.parts.income.gate], ['Yayın', fc.parts.income.tv], ['Sponsor', fc.parts.income.sponsor], ['Ürün satışı', fc.parts.income.merch]].filter(([, v]) => v > 0).map(([l, v]) => ({ l, v })), { fmt: fmt.money, label: 'Beklenen gelir kalemleri' })),
          h('div', null, h('small', { class: 'fn-fc__h' }, 'Gider kalemleri'), hbars([['Oyuncu maaşları', fc.parts.costs.wages], ['Teknik ekip', fc.parts.costs.staff], ['Tesisler', fc.parts.costs.facilities], ['Transfer taksitleri', fc.parts.costs.instalments], ['Kredi ödemesi', fc.parts.costs.loan]].filter(([, v]) => v > 0).map(([l, v]) => ({ l, v })), { fmt: fmt.money, label: 'Beklenen gider kalemleri' }))) : null,
        facts([f.debt ? ['Borç', fmt.money(f.debt)] : null, f.loan && f.loan.principal > 0 ? ['Kredi', `${fmt.money(f.loan.principal)}${f.loan.until ? `, vade ${fmt.until(f.loan.until)}` : ''}`] : null, f.ticket ? ['Ortalama bilet', fmt.money(f.ticket)] : null].filter(Boolean)))),
      P(4, panel('Giderler', { sub: 'Bu sezon' }, out.length ? hbars(out, { fmt: fmt.money, label: 'Gider kalemleri' }) : empty('euro', 'Henüz gider yok', 'Maaşlar ve diğer giderler ay sonunda işlenir.'))))),
    series.length > 1 ? h('div', { class: 'fn-top' }, panel('Aylık gelir ve gider', { cls: 'k-span2' }, lineChart({ label: 'Aylık gelir ve gider', labels: series.map((x) => x.m), fmt: fmt.money,
        series: [{ name: 'Gelir', color: 'var(--c1)', values: series.map((x) => x.inc) }, { name: 'Gider', color: 'var(--c3)', values: series.map((x) => x.out) }] }))) : null);
}

// ------------------------------------------------------------------ staff
const sui = { role: 'all' };
const STAFF_ROLES = ['assistant', 'coach', 'gkcoach', 'setpiece', 'fitness', 'physio', 'scout', 'analyst', 'dof', 'youthcoach'];
const staffScore = (p) => { const ks = ROLE_KEY[p.role] || []; return ks.length ? Math.round(ks.reduce((s, k) => s + (p.sat?.[k] || 0), 0) / ks.length) : 0; };
const stars = (n) => h('span', { class: 'cl-stars', 'aria-label': `${String(n).replace('.', ',')} yıldız` }, Array.from({ length: 5 }, (_, i) => h('i', { class: i < Math.round(n || 0) ? 'is-on' : '' })));
const roleName = (r) => ROLE_TR[r] || r;

/** Release with a confirmation: half of the remaining contract is paid out (the career says how much). */
async function releaseStaff(p) {
  const c = p.contract || {};
  const ok = await confirmBox({ title: `${p.name} serbest bırakılsın mı?`, text: `${roleName(p.role)}. Sözleşmesi ${c.until ? fmt.until(c.until) : 'bitiyor'}${c.wage ? `, haftalık ${fmt.money(c.wage)}` : ''}. Kalan sözleşmenin yarısı tazminat olarak ödenir.`, ok: 'Serbest bırak' });
  if (!ok) return false;
  const r = act.releaseStaff(p.id);
  toast(r?.msg || (r?.ok ? `${p.name} ayrıldı` : 'İşlem yapılamadı'), { tone: r?.ok ? '' : 'neg' });
  refresh(); return !!r?.ok;
}

/** Offer sheet: wage and years, a live preview from sel.staffOffer, the board's role limit and wage room. */
function openStaffOffer(row) {
  const st = { wage: row.ask || row.demand || 1000, years: Math.max(1, Math.min(4, row.years || 2)) };
  const prev = h('div', { class: 'so-prev', 'aria-live': 'polite' });
  const board = h('div', { class: 'so-board' });
  const okBtn = btn('Sözleşmeyi imzala', { kind: 'pri', onClick: () => {
    const r = act.hireStaff(row.id, { wage: st.wage, years: st.years });
    if (r?.ok) { sh.close(); toast(r.msg || `${row.name} ekibe katıldı`); refresh(); } else { toast(r?.msg || 'Anlaşma sağlanamadı', { tone: 'neg' }); upd(); }
  } });
  const upd = () => {
    const o = sel.staffOffer(row.id, { wage: st.wage, years: st.years }) || {};
    const same = sel.staff().filter((x) => x.role === row.role);
    board.replaceChildren(...[
      facts([['Yönetim sınırı', o.limit != null ? `${o.have ?? same.length}/${o.limit} ${roleName(row.role).toLocaleLowerCase('tr')}` : '–'], ['Ekip maaşı için boş bütçe', o.room != null ? fmt.wage(o.room) : '–'], ['İsteği', fmt.wage(o.ask ?? row.ask)], ['İlgisi', `%${Math.round((o.interest ?? row.interest ?? 0) * 100)}`]]),
      o.code === 'limit' && same.length ? h('div', { class: 'so-rel' }, h('p', { class: 't-s' }, 'Bu görev dolu. İmzalamadan önce birini serbest bırakman gerekiyor:'),
        h('ul', null, same.map((x) => h('li', null, h('span', { class: 'grow' }, h('b', null, x.name), h('small', { class: 'mu' }, ` ${staffScore(x)}/20${x.contract?.wage ? `, ${fmt.wage(x.contract.wage)}` : ''}`)),
          btn('Serbest bırak', { kind: 'ghost', size: 's', onClick: async () => { if (await releaseStaff(x)) upd(); } }))))) : null].filter(Boolean));
    prev.className = ['so-prev', o.ok ? 'is-ok' : 'is-no'].join(' ');
    prev.replaceChildren(icon(o.ok ? 'check' : 'alertTri', { size: 18 }), h('p', null, o.ok ? `${row.name} bu şartlarla imzalar.${row.gain?.good && row.gain?.text ? ` ${row.gain.label}: ${row.gain.text}.` : ''}` : (o.msg || 'Bu şartlar kabul edilmez.')));
    okBtn.disabled = !o.ok;
  };
  const wage = h('div', { class: 'so-wage' });
  const step = Math.max(50, Math.round((row.ask || 1000) / 40 / 50) * 50);
  const drawWage = () => wage.replaceChildren(stepper(st.wage, { min: Math.max(step, Math.round((row.ask || 1000) * 0.5 / step) * step), max: Math.round((row.ask || 1000) * 2 / step) * step, step, label: 'Haftalık maaş', fmtv: fmt.wage, onChange: (v) => { st.wage = v; drawWage(); upd(); } }));
  drawWage();
  const years = seg([1, 2, 3, 4].map((v) => ({ v, l: `${v} yıl` })), st.years, (v) => { st.years = v; upd(); }, { label: 'Sözleşme süresi' });
  const sh = sheet({ title: `${row.name}: ${roleName(row.role).toLocaleLowerCase('tr')} teklifi`, size: 'm', cls: 'so' },
    h('div', { class: 'so-who' }, face(row.id, null, 48, row.ext?.look || {}), h('div', null, h('b', null, row.name), h('small', { class: 'mu' }, `${roleName(row.role)}, ${(ROLE_KEY[row.role] || []).map((k) => `${STAFF_TR[k] || k} ${row.sat?.[k] ?? '–'}`).join(', ')}`)), stars(row.stars)),
    field('Haftalık maaş', wage, 'İsteğinin %90’ının altındaki teklifler reddedilir.'), field('Sözleşme süresi', years), board, prev,
    h('div', { class: 'k-sh__f' }, btn('Vazgeç', { kind: 'ghost', onClick: () => sh.close() }), okBtn));
  upd();
}

function staff() {
  const list = sel.staff();
  const canHire = !!(act.hireStaff && sel.staffMarket);
  const market = canHire ? sel.staffMarket(sui.role === 'all' ? null : sui.role) : [];
  const byRole = {}; for (const p of list) (byRole[p.role] = byRole[p.role] || []).push(p);
  const missing = STAFF_ROLES.filter((r) => !byRole[r]);
  const bill = list.reduce((a, p) => a + (p.contract?.wage || 0), 0);
  const member = (p) => h('li', null, face(p.id, sel.me().club, 40, p.ext?.look || {}),
    h('div', { class: 'grow' }, h('b', null, p.name), h('small', null, (ROLE_KEY[p.role] || []).map((k) => `${STAFF_TR[k] || k} ${p.sat?.[k] ?? '–'}`).join(', ')),
      p.contract ? h('small', { class: 'mu num' }, `${fmt.wage(p.contract.wage || 0)}, ${fmt.until(p.contract.until)}`) : null),
    tag(of20(staffScore(p)), staffScore(p) >= 14 ? 'acc' : staffScore(p) < 8 ? 'warn' : 'mu'),
    act.releaseStaff ? iconBtn('x', `${p.name}: serbest bırak`, () => releaseStaff(p), { cls: 'cl-st__x' }) : null);
  const status = (r) => (r.willing ? h('span', { class: 'acc-tx' }, 'Görüşmeye açık') : h('span', { class: r.code === 'limit' || r.code === 'budget' ? 'warn-tx' : 'mu', title: r.why }, { limit: 'Görev dolu', budget: 'Bütçe yetmiyor', interest: 'İlgilenmiyor', money: 'Kasa yetmiyor', contracted: 'Sözleşmeli' }[r.code] || r.why || 'Uygun değil'));
  return h('div', null,
    pageHead({ title: 'Teknik ekip', sub: 'Her görev bir şeyi iyileştirir; ana özellikleri yüksek olanlar daha çok etki eder', kpis: [{ l: 'Ekip', v: String(list.length) }, { l: 'Haftalık maaş', v: fmt.money(bill) }, { l: 'Boş görev', v: String(missing.length), tone: missing.length ? 'warn' : null }] }),
    responsibilities() ? panel('Sorumluluklar', { sub: 'Hangi işi kim yapıyor; ekibe bıraktığın işlerde planı onlar yapar, notlarını bırakır', cls: 'dl-pn' }, responsibilities()) : null,
    h('div', { class: 'cl-staff' }, STAFF_ROLES.map((r) => panel(ROLE_TR[r], { sub: ROLE_FX[r] },
      MATCH_FX[r] ? h('p', { class: 'cl-st__m mu' }, h('small', null, MATCH_FX[r])) : null,
      byRole[r] ? h('ul', { class: 'cl-st' }, byRole[r].map(member))
        : h('p', { class: 'cl-st__e' }, icon('alert', { size: 16 }), 'Bu görevde kimse yok. Etkisi en düşük seviyede kalır.')))),
    canHire ? panel('İş arayan teknik adamlar', { flush: true, cls: 'cl-mk', sub: 'Teklif vermeden önce şartları ve yönetimin sınırını görürsün' },
      h('div', { class: 'k-pn__b cl-mk-f' }, select([{ v: 'all', l: 'Tüm görevler' }, ...STAFF_ROLES.map((r) => ({ v: r, l: ROLE_TR[r] }))], sui.role, (v) => { sui.role = v; refresh(); }, { label: 'Görev' })),
      table({ id: 'staff-market', rows: market.filter((p) => ROLE_KEY[p.role]).slice(0, 80), sort: { k: 'q', dir: -1 },
        empty: empty('staff', 'Bu görevde iş arayan yok', 'Başka bir görev seç ya da sezon içinde tekrar bak.'), cols: [
          { k: 'name', l: 'Ad', sticky: true, sort: (p) => p.name, cell: (p) => h('span', { class: 'cl-mk-n' }, face(p.id, null, 28, p.ext?.look || {}), h('span', null, h('b', null, p.name), h('small', { class: 'k-onphone mu' }, p.roleName || roleName(p.role)))) },
          { k: 'role', l: 'Görev', phone: false, sort: (p) => roleName(p.role), cell: (p) => p.roleName || roleName(p.role) },
          { k: 'q', l: 'Ana özellik', num: true, phone: false, sort: (p) => p.q || staffScore(p), cell: (p) => h('span', { class: 'cl-mk-q' }, stars(p.stars), h('small', { class: 'mu num' }, `${Math.round(p.q ?? staffScore(p))}`)) },
          { k: 'ask', l: 'İstek', num: true, sort: (p) => p.ask || 0, cell: (p) => fmt.wage(p.ask || 0) },
          { k: 'st', l: 'Durum', phone: false, cell: status },
          { k: 'gain', l: 'Etki', num: true, phone: false, tip: 'Bu kişi gelirse ilgili etkide değişim', cell: (p) => (p.gain?.text ? h('span', { class: p.gain.good ? 'acc-tx' : 'mu', 'data-tip': p.gain.label }, p.gain.text) : '–') },
          { k: 'act', l: '', cell: (p) => { const off = !p.willing && !(p.code === 'limit' || p.code === 'budget' || p.code === 'wage'); const b = btn('Teklif', { kind: p.willing ? 'sec' : 'ghost', size: 's', onClick: () => openStaffOffer(p) }); if (off) { b.disabled = true; b.title = p.why || ''; } return b; } }] }))
      : null);
}
const STAFF_TR = { attacking: 'Hücum', defending: 'Savunma', technical: 'Teknik', tactical: 'Taktik', mental: 'Zihinsel', fitness: 'Kondisyon', goalkeeping: 'Kalecilik', setPieces: 'Duran top',
  judgingAbility: 'Yetenek ölçme', judgingPotential: 'Potansiyel ölçme', motivation: 'Motivasyon', manMgmt: 'İnsan yönetimi', youth: 'Gençlerle çalışma', discipline: 'Disiplin', negotiation: 'Pazarlık',
  physio: 'Fizyoterapi', sportsScience: 'Spor bilimi', analysis: 'Analiz', adaptability: 'Uyum', determination: 'Kararlılık' };

// The history book (kulup/tarih) lives in screens/season.js with the season review.


register({ id: 'club', path: 'kulup', section: 'club', title: 'Kulüp', render: clubHome });
register({ id: 'club-profile', path: 'kulupler/:id', section: 'comps', title: 'Kulüp profili', render: clubProfile });
register({ id: 'finance', path: 'finans', section: 'club', title: 'Finans', render: finance });
register({ id: 'staff', path: 'ekip', section: 'club', title: 'Teknik ekip', render: staff });

// Kulüp: our club (board, supporters, stadium, facilities, rivals), any club's profile, finances (budgets, income and
// spending, balance trend, season forecast), backroom staff (what each role does, staff market) and the history book.
import { h, icon, btn, panel, pageHead, crest, face, empty, tag, bar, facts, formRow } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { lineChart, hbars } from '../ds/charts.js';
import { fmt, expText, styleOf, clubShort } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, go } from '../router.js';
import { posChip, ovr } from '../ds/ui.js';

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
  return h('div', null,
    h('section', { class: 'cl-hero' }, crest(c, 104),
      h('div', { class: 'cl-hero__t' }, h('h1', { class: 't-d1' }, c.name), h('p', null, [c.city, c.founded && `${c.founded} yılında kuruldu`, comp?.name].filter(Boolean).join(', '))),
      h('dl', { class: 'k-kpis' }, [['Kasa', fmt.money(fin.balance)], ['Transfer bütçesi', fmt.money(fin.transferBudget)], ['Ün', String(c.rep ?? '–')]].map(([l, v]) => h('div', { class: 'k-kpi' }, h('dt', null, l), h('dd', { class: 'num' }, v))))),
    h('div', { class: 'cl-grid' },
      panel('Yönetim', { sub: chair ? `Başkan ${chair.name}` : null },
        meter('Yönetim güveni', c.board?.confidence ?? 60),
        facts([['Sezon beklentisi', expText(exp)], exp?.cup && ['Kupa hedefi', typeof exp.cup === 'string' ? ({ R16: 'Son 16', QF: 'Çeyrek final', SF: 'Yarı final', F: 'Final', W: 'Şampiyonluk' }[exp.cup] || exp.cup) : String(exp.cup)],
          (c.board?.vision || []).length ? ['Vizyon', c.board.vision.map((v) => (typeof v === 'string' ? v : v.text || v.k)).join(', ')] : null])),
      panel('Taraftar', { sub: c.fans?.base ? `${fmt.int(c.fans.base)} kişilik çekirdek` : null },
        meter('Taraftar memnuniyeti', c.fans?.mood ?? 60),
        rivals.length ? h('div', { class: 'cl-riv' }, h('span', { class: 't-s mu' }, 'Ezeli rakipler'), rivals.map((r) => h('a', { href: `#/kulupler/${r.id}`, class: 'cl-chip' }, crest(r, 18), clubShort(r)))) : null),
      panel('Stadyum', { sub: st.name },
        facts([['Kapasite', `${fmt.int(st.seats || 0)} koltuk`], st.pitch != null ? ['Zemin', of20(st.pitch)] : null, st.age != null ? ['Yaş', `${st.age} yıl`] : null, ['Bilet fiyatı', fin.ticket != null ? `€${fin.ticket}` : '–'], ['Mülkiyet', st.owned === false ? 'Belediyeden kiralık' : 'Kulübün']])),
      panel('Tesisler', {}, h('ul', { class: 'cl-fac' }, Object.entries(c.facilities || {}).map(([k, v]) => h('li', null, h('span', null, FAC_TR[k] || k), h('span', { class: 'cl-fac__b' }, Array.from({ length: 20 }, (_, i) => h('i', { class: i < v ? 'is-on' : '' }))), h('b', null, of20(v)))))),
      panel('Kupalar', { action: h('a', { class: 'k-link', href: '#/kulup/tarih' }, 'Tarih kitabı', icon('right', { size: 14 })) },
        tro.length ? h('ul', { class: 'cl-tro' }, tro.map(([k, v]) => { const n = Array.isArray(v) ? v.length : v; const nm = sel.comp(+k)?.name || k; return h('li', null, icon('comps', { size: 18 }), h('span', null, nm), h('b', { class: 'num' }, `${n}`)); }))
          : empty('comps', 'Müzede yer var', 'Kulübün bu dünyada henüz kupası yok. İlki senin döneminde gelebilir.'))));
}

// ------------------------------------------------------------------ any club
function clubProfile({ id }) {
  const c = sel.club(+id);
  if (!c) return empty('club', 'Kulüp bulunamadı', 'Bu kulüp artık yok ya da bağlantı hatalı.', btn('Lige dön', { kind: 'sec', href: '#/maclar/lig' }));
  if (c.id === sel.me().club?.id) return clubHome();
  const comp = sel.comp(c.compId); const mgr = c.managerId != null ? sel.person(c.managerId) : null;
  const rows = sel.squad(c.id);
  const res = sel.fixtures({ clubId: c.id, played: true }).slice(-5);
  const formL = res.map((f) => { const us = f.home === c.id ? 0 : 1; const a = f.result[us], b = f.result[1 - us]; return a > b ? 'G' : a < b ? 'M' : 'B'; });
  const tbl = comp ? sel.table(comp.id) : []; const pos = tbl.findIndex((r) => r.clubId === c.id) + 1;
  const val = rows.reduce((s, p) => s + (p.value || 0), 0);
  return h('div', null,
    h('section', { class: 'cl-hero' }, crest(c, 104),
      h('div', { class: 'cl-hero__t' }, h('h1', { class: 't-d1' }, c.name), h('p', null, [c.city, comp?.name, pos ? `${pos}. sırada` : null].filter(Boolean).join(', ')), formL.length ? formRow(formL) : null),
      h('dl', { class: 'k-kpis' }, [['Kadro değeri', fmt.money(val)], ['Ün', String(c.rep ?? '–')], ['Stadyum', `${fmt.int(c.stadium?.seats || 0)}`]].map(([l, v]) => h('div', { class: 'k-kpi' }, h('dt', null, l), h('dd', { class: 'num' }, v))))),
    h('div', { class: 'cl-two' },
      panel('Kadro', { flush: true, sub: `${rows.length} oyuncu` }, table({ id: 'club-squad', rows, sort: { k: 'ovr', dir: -1 }, onRow: (p) => go(`#/oyuncu/${p.id}`), cols: [
        { k: 'pos', l: 'Mvk', w: '58px', cell: (p) => posChip(p.pos[0]) },
        { k: 'name', l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => h('span', { class: 'k-cellname' }, h('span', { class: 'k-cellname__n' }, p.name)) },
        { k: 'age', l: 'Yaş', num: true, sort: (p) => p.age, cell: (p) => p.age },
        { k: 'ovr', l: 'Güç', num: true, sort: (p) => p.ovr ?? (p.ovrR ? p.ovrR[1] : 0), cell: (p) => ovr(p) },
        { k: 'value', l: 'Değer', num: true, sort: (p) => p.value, cell: (p) => fmt.money(p.value) }] })),
      h('div', { class: 'cl-side' },
        panel('Teknik direktör', {}, mgr ? h('div', { class: 'cl-mgr' }, face(mgr.id, c, 56, mgr.ext?.look || {}), h('div', null, h('b', null, mgr.name), h('small', null, styleOf(mgr) || 'Dengeli oyun'))) : h('p', { class: 'mu' }, 'Koltuk boş')),
        panel('Son maçlar', { flush: true }, res.length ? h('ol', { class: 'cp-rd' }, res.slice().reverse().map((f) => { const a = sel.club(f.home), b = sel.club(f.away);
          return h('li', null, h('span', { class: 'ell ra' }, clubShort(a)), crest(a, 16), h('b', { class: 'num' }, `${f.result[0]}–${f.result[1]}`), crest(b, 16), h('span', { class: 'ell' }, clubShort(b))); }))
          : h('div', { class: 'k-pn__b' }, empty('calendar', 'Henüz maç yok', 'Sezon başladığında sonuçlar burada görünür.'))))));
}

// ------------------------------------------------------------------ finance
function finance() {
  const f = sel.finance();
  const inc = Object.entries(f.income || {}).map(([l, v]) => ({ l, v: Math.round(v) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const out = Object.entries(f.spend || {}).map(([l, v]) => ({ l, v: Math.round(v) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const series = f.series || [];
  const wagePct = f.wageBudget ? Math.round((f.wages || f.wageBill || 0) / f.wageBudget * 100) : null;
  const fc = f.forecast || {};
  return h('div', null,
    pageHead({ title: 'Finans', sub: 'Bütçeler, gelir ve giderler; maaşlar haftalıktır', kpis: [
      { l: 'Kasa', v: fmt.money(f.balance), tone: f.balance < 0 ? 'neg' : null }, { l: 'Transfer bütçesi', v: fmt.money(f.transferBudget) }, { l: 'Maaş bütçesi', v: fmt.money(f.wageBudget), sub: '/hf' }] }),
    h('div', { class: 'cl-grid' },
      panel('Maaşlar', { sub: 'Haftalık' }, h('div', { class: 'fn-w' },
        h('div', { class: 'fn-w__v' }, h('b', { class: 'num' }, fmt.money(f.wages || f.wageBill || 0)), h('span', null, ` / ${fmt.money(f.wageBudget)}`)),
        wagePct != null ? bar(Math.min(100, wagePct), { tone: wagePct > 100 ? 'neg' : wagePct > 92 ? 'warn' : '', label: `Maaş bütçesinin %${wagePct} kullanımda` }) : null,
        h('p', { class: 't-s mu' }, wagePct == null ? '' : wagePct > 100 ? `Maaşlar bütçeyi %${wagePct - 100} aşıyor. Yönetim yeni sözleşmelere sıcak bakmaz.` : `Bütçenin %${wagePct} kullanımda; yeni sözleşmeler için ${fmt.money(Math.max(0, f.wageBudget - (f.wages || 0)))}/hf alan var.`),
        f.staffBill != null ? facts([['Oyuncular', fmt.wage(f.wageBill)], ['Teknik ekip', fmt.wage(f.staffBill)]]) : null)),
      panel('Sezon tahmini', { sub: 'Mevcut gidişle' }, fc.income != null ? facts([['Beklenen gelir', fmt.money(fc.income)], ['Beklenen gider', fmt.money(fc.costs)], ['Sonuç', h('b', { class: fc.net < 0 ? 'neg' : 'acc' }, fmt.money(fc.net))]])
        : h('p', { class: 'mu' }, 'Tahmin ilk ay kapanınca hazırlanır.'), f.debt ? facts([['Borç', fmt.money(f.debt)]]) : null),
      panel('Gelirler', { sub: 'Bu sezon' }, inc.length ? hbars(inc, { fmt: fmt.money, label: 'Gelir kalemleri' }) : empty('euro', 'Henüz gelir yok', 'Bilet, yayın ve sponsor gelirleri maçlar oynandıkça burada birikir.')),
      panel('Giderler', { sub: 'Bu sezon' }, out.length ? hbars(out, { fmt: fmt.money, label: 'Gider kalemleri' }) : empty('euro', 'Henüz gider yok', 'Maaşlar ve diğer giderler ay sonunda işlenir.')),
      series.length > 1 ? panel('Aylık gelir ve gider', { cls: 'k-span2' }, lineChart({ label: 'Aylık gelir ve gider', labels: series.map((x) => x.m), fmt: fmt.money,
        series: [{ name: 'Gelir', color: 'var(--c1)', values: series.map((x) => x.inc) }, { name: 'Gider', color: 'var(--c3)', values: series.map((x) => x.out) }] })) : null));
}

// ------------------------------------------------------------------ staff
function staff() {
  const list = sel.staff();
  const market = sel.staffMarket ? sel.staffMarket() : [];
  const byRole = {}; for (const p of list) (byRole[p.role] = byRole[p.role] || []).push(p);
  const roles = ['assistant', 'coach', 'gkcoach', 'setpiece', 'fitness', 'physio', 'scout', 'analyst', 'dof', 'youthcoach'];
  const missing = roles.filter((r) => !byRole[r]);
  const score = (p) => { const ks = ROLE_KEY[p.role] || []; return ks.length ? Math.round(ks.reduce((s, k) => s + (p.sat?.[k] || 0), 0) / ks.length) : 0; };
  return h('div', null,
    pageHead({ title: 'Teknik ekip', sub: 'Her görev bir şeyi iyileştirir; ana özellikleri yüksek olanlar daha çok etki eder', kpis: [{ l: 'Ekip', v: String(list.length) }, { l: 'Boş görev', v: String(missing.length), tone: missing.length ? 'warn' : null }] }),
    h('div', { class: 'cl-staff' }, roles.map((r) => panel(ROLE_TR[r], { sub: ROLE_FX[r] },
      byRole[r] ? h('ul', { class: 'cl-st' }, byRole[r].map((p) => h('li', null, face(p.id, sel.me().club, 40, p.ext?.look || {}), h('div', null, h('b', null, p.name), h('small', null, (ROLE_KEY[r] || []).map((k) => `${STAFF_TR[k] || k} ${p.sat?.[k] ?? '–'}`).join(', '))),
        tag(of20(score(p)), score(p) >= 14 ? 'acc' : score(p) < 8 ? 'warn' : 'mu'))))
        : h('p', { class: 'cl-st__e' }, icon('alert', { size: 16 }), 'Bu görevde kimse yok. Etkisi en düşük seviyede kalır.')))),
    market.length ? panel('İş arayan teknik adamlar', { flush: true, sub: act.hireStaff ? null : 'İşe alım yakında açılacak' }, table({ id: 'staff-market', rows: market.filter((p) => ROLE_KEY[p.role]).slice(0, 60), sort: { k: 'sc', dir: -1 }, cols: [
      { k: 'name', l: 'Ad', sticky: true, sort: (p) => p.name, cell: (p) => p.name },
      { k: 'role', l: 'Görev', sort: (p) => ROLE_TR[p.role] || p.role, cell: (p) => ROLE_TR[p.role] || p.role },
      { k: 'sc', l: 'Ana özellik', num: true, sort: score, cell: (p) => h('span', null, `${score(p)} `, h('small', { class: 'mu' }, of20(score(p)))) },
      { k: 'rep', l: 'Ün', num: true, sort: (p) => p.rep || 0, cell: (p) => p.rep ?? '–' },
      act.hireStaff ? { k: 'act', l: '', cell: (p) => btn('İşe al', { kind: 'sec', size: 's', onClick: () => act.hireStaff(p.id) }) } : null].filter(Boolean) })) : null);
}
const STAFF_TR = { attacking: 'Hücum', defending: 'Savunma', technical: 'Teknik', tactical: 'Taktik', mental: 'Zihinsel', fitness: 'Kondisyon', goalkeeping: 'Kalecilik', setPieces: 'Duran top',
  judgingAbility: 'Yetenek ölçme', judgingPotential: 'Potansiyel ölçme', motivation: 'Motivasyon', manMgmt: 'İnsan yönetimi', youth: 'Gençlerle çalışma', discipline: 'Disiplin', negotiation: 'Pazarlık',
  physio: 'Fizyoterapi', sportsScience: 'Spor bilimi', analysis: 'Analiz', adaptability: 'Uyum', determination: 'Kararlılık' };

// ------------------------------------------------------------------ history book
/** The book's opening spread before any season is played: founding, ground, a serif introduction with a drop cap. */
function bookSpread(c) {
  const comp = sel.comp(c.compId); const tro = Object.values(c.trophies || {}).reduce((a, v) => a + (Array.isArray(v) ? v.length : +v || 0), 0);
  const city = c.city || c.town || '';
  const intro = `${c.founded ? `${c.founded} yılında ` : ''}${city ? `${city}'da ` : ''}kurulan ${c.name}, ${c.stadium?.name ? `maçlarını ${fmt.int(c.stadium.seats || 0)} kişilik ${c.stadium.name}'nda oynuyor` : 'yeni bir sayfa açıyor'}. ${comp ? `Bu sezon ${comp.name} sahnesinde. ` : ''}${tro ? `Müzede ${tro} kupa var; ` : 'Müze henüz boş; '}buradan sonrası senin yazacağın hikâye. Her sezonun sonunda şampiyonlar, küme düşenler, gol kralları ve bu kulübün yolculuğu bu kitaba bir sayfa olarak eklenecek.`;
  return h('div', { class: 'hb-book' },
    h('div', { class: 'hb-page hb-page--l' }, crest(c, 72), h('h2', { class: 't-d3' }, c.name),
      h('dl', { class: 'hb-facts' }, c.founded ? h('div', null, h('dt', null, 'Kuruluş'), h('dd', { class: 'num' }, String(c.founded))) : null,
        c.stadium?.name ? h('div', null, h('dt', null, 'Stat'), h('dd', null, c.stadium.name)) : null,
        c.stadium?.seats ? h('div', null, h('dt', null, 'Kapasite'), h('dd', { class: 'num' }, fmt.int(c.stadium.seats))) : null,
        city ? h('div', null, h('dt', null, 'Şehir'), h('dd', null, city)) : null)),
    h('div', { class: 'hb-page hb-page--r' }, h('p', { class: 'hb-intro t-prose' }, intro)));
}

function history() {
  const hs = sel.history();
  const seasons = (hs.seasons || []).slice().reverse();
  const me = sel.me().club;
  const recs = Object.entries(hs.records || {});
  return h('div', null,
    pageHead({ title: 'Tarih kitabı', sub: 'Şampiyonlar, sezon özetleri ve rekorlar; her sezon sonunda yeni bir sayfa eklenir' }),
    h('div', { class: 'cl-two' },
      panel('Sezonlar', { flush: true }, seasons.length ? h('ol', { class: 'hb-list' }, seasons.map((s) => h('li', null,
        h('b', { class: 'hb-y num' }, `${s.season}/${String(s.season + 1).slice(2)}`),
        h('div', { class: 'hb-b' }, (s.champions || s.winners || []).length ? (s.champions || s.winners).map((w) => { const c = sel.club(w.clubId ?? w.club); const cp = sel.comp(w.compId ?? w.comp);
          return h('p', null, c ? crest(c, 18) : null, h('span', null, `${c?.name || '?'}`), h('small', { class: 'mu' }, cp?.name || w.name || '')); }) : h('p', { class: 'mu' }, s.note || 'Sezon tamamlandı'),
          s.me ? h('p', { class: 'hb-me' }, `${clubShort(me)}: ${s.me.pos ? `${s.me.pos}. sıra` : ''}${s.me.note ? `, ${s.me.note}` : ''}`) : null))))
        : bookSpread(me)),
      panel('Rekorlar', {}, recs.length ? facts(recs.map(([k, v]) => [REC_TR[k] || k, typeof v === 'object' ? [v.value ?? v.v, v.name || (v.clubId != null ? sel.club(v.clubId)?.name : ''), v.season ? `(${v.season})` : ''].filter(Boolean).join(' ') : String(v)]))
        : empty('book', 'Rekor yok', 'İlk sezon oynandığında rekorlar tutulmaya başlar.'))));
}
const REC_TR = { biggestWin: 'En farklı galibiyet', mostGoals: 'En gollü maç', topScorer: 'Sezonda en çok gol', attendance: 'Seyirci rekoru', transferIn: 'En pahalı transfer', transferOut: 'En pahalı satış', unbeaten: 'En uzun yenilmezlik' };

register({ id: 'club', path: 'kulup', section: 'club', title: 'Kulüp', render: clubHome });
register({ id: 'club-profile', path: 'kulupler/:id', section: 'comps', title: 'Kulüp profili', render: clubProfile });
register({ id: 'finance', path: 'finans', section: 'club', title: 'Finans', render: finance });
register({ id: 'staff', path: 'ekip', section: 'club', title: 'Teknik ekip', render: staff });
register({ id: 'history', path: 'kulup/tarih', section: 'club', title: 'Tarih kitabı', render: history });

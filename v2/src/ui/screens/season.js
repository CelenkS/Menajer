// Sezon sonu: the season review shown when the league season closes (final table, the board's verdict, the awards
// ceremony, records, squad changes, money; then "Yeni sezona başla"), and the club's history book (kulup/tarih) with
// the trophy cabinet, the awards our players won and every season's page.
import { h, icon, btn, panel, pageHead, crest, face, empty, tag, bar, facts } from '../ds/ui.js';
import { hbars } from '../ds/charts.js';
import { fmt, clubShort, expText } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, go } from '../router.js';
import { openBid } from './transfer.js';
import { tl } from '../../i18n/i18n.js';

const POS_TR = { GK: 'KL', DC: 'STP', DL: 'SLB', DR: 'SĞB', WBL: 'SLK', WBR: 'SĞK', DM: 'DOS', MC: 'OS', ML: 'SLO', MR: 'SĞO', AMC: 'OOS', AML: 'SLK', AMR: 'SĞK', ST: 'FV' };
const VERDICT = { great: ['Beklentinin üzerinde', 'acc'], good: ['Hedef tuttu', 'acc'], neutral: ['İdare eder', 'mu'], bad: ['Beklentinin altında', 'warn'], sacked: ['Görevden alındın', 'neg'] };
const AWARD_ICON = { player: 'star', topScorer: 'comps', topAssists: 'comps', young: 'star', goalkeeper: 'comps', manager: 'briefcase', ballon: 'star', boot: 'comps' };

const club = (id) => (id != null ? sel.club(id) : null);
const crestOf = (id, size = 20) => { const c = club(id); return c ? crest(c, size) : null; };
/** A link to a player's profile, or plain text when he no longer exists (retired). */
const plink = (id, name) => (id != null && sel.player(id) ? h('a', { href: `#/oyuncu/${id}`, class: 'sz-pl' }, name) : h('span', { class: 'sz-pl' }, name));

/** The ladder: the top, the rows around ours and the bottom, with gaps marked. */
function tableSnippet(L) {
  const n = L.rows.length; const keep = new Set([0, 1, 2, n - 3, n - 2, n - 1]);
  const me = L.pos - 1; for (let i = me - 2; i <= me + 2; i++) if (i >= 0 && i < n) keep.add(i);
  const out = []; let last = -1;
  for (let i = 0; i < n; i++) {
    if (!keep.has(i)) continue;
    if (i - last > 1) out.push(h('tr', { class: 'sz-gap', 'aria-hidden': 'true' }, h('td', { colspan: 7 }, '⋯')));
    const r = L.rows[i]; last = i;
    out.push(h('tr', { class: [r.me && 'is-me', r.move > 0 && 'is-up', r.move < 0 && 'is-down'] },
      h('td', { class: 'num sz-t__p' }, r.pos), h('td', { class: 'sz-t__c' }, h('a', { href: `#/kulupler/${r.clubId}`, class: 'row' }, crestOf(r.clubId, 18), h('span', { class: 'ell' }, r.name)),
        r.move > 0 ? tag('Yükseldi', 'acc') : r.move < 0 ? tag('Düştü', 'neg') : null),
      h('td', { class: 'num ra' }, r.p), h('td', { class: 'num ra k-nophone' }, `${r.w}-${r.d}-${r.l}`), h('td', { class: 'num ra k-nophone' }, `${r.gf}:${r.ga}`), h('td', { class: 'num ra' }, (r.gf - r.ga > 0 ? '+' : '') + (r.gf - r.ga)), h('td', { class: 'num ra sz-t__pts' }, r.pts)));
  }
  return h('table', { class: 'sz-t' }, h('thead', null, h('tr', null, h('th', { class: 'ra' }, '#'), h('th', null, 'Kulüp'), h('th', { class: 'ra' }, 'O'), h('th', { class: 'ra k-nophone' }, 'G-B-M'), h('th', { class: 'ra k-nophone' }, 'Gol'), h('th', { class: 'ra' }, 'Av'), h('th', { class: 'ra' }, 'P'))), h('tbody', null, out));
}

function heroLine(v) {
  const L = v.league;
  if (!L) return `${v.label} sezonu sona erdi`;
  if (L.champ) return `${L.name} şampiyonu!`;
  if (L.move > 0) return `${L.pos}. sıra ve bir üst lig`;
  if (L.move < 0) return `${L.pos}. sıra: küme düştük`;
  return `${L.name}, ${L.pos}. sıra`;
}

function hero(v, onDone) {
  const L = v.league; const c = club(v.clubId);
  return h('section', { class: ['sz-hero', L?.champ && 'is-champ'], style: c ? { '--sz-c1': c.colors?.[0], '--sz-c2': c.colors?.[1] } : null },
    h('div', { class: 'sz-hero__crest' }, c ? crest(c, 96) : null),
    h('div', { class: 'sz-hero__t' },
      h('p', { class: 'sz-eb' }, `${v.label} sezonu sona erdi`),
      h('h1', { class: 't-d1' }, heroLine(v)),
      L ? h('p', { class: 'sz-hero__sub' }, `${L.pts} puan · ${L.w} galibiyet, ${L.d} beraberlik, ${L.l} yenilgi · ${L.gf} attı, ${L.ga} yedi`) : null,
      v.trophies.length ? h('div', { class: 'sz-hero__tro' }, v.trophies.map((t) => h('span', { class: 'sz-tro' }, icon('comps', { size: 16 }), t))) : null),
    L ? h('div', { class: 'sz-hero__pos', 'aria-label': `${L.pos}. sıra` }, h('b', { class: 'num' }, L.pos), h('small', null, `/ ${L.n}`)) : null,
    h('div', { class: 'sz-hero__act' }, onDone));
}

function boardPanel(v) {
  const b = v.board; if (!b) return null;
  const [w, tone] = VERDICT[b.verdict] || VERDICT.neutral;
  return panel('Yönetimin değerlendirmesi', { action: tag(w, tone), cls: 'sz-board' },
    h('div', { class: 'sz-obj' },
      h('div', null, h('small', null, 'Hedef'), h('b', null, b.expectation ? expText(b.expectation) : '–'), b.expPos ? h('span', { class: 'mu t-s' }, `${b.expPos}. sıra ve üstü`) : null),
      icon('right', { size: 18 }),
      h('div', null, h('small', null, 'Sonuç'), h('b', null, b.pos ? `${b.pos}. sıra` : '–'), v.league?.move ? h('span', { class: 't-s' }, v.league.move > 0 ? 'Yükseldik' : 'Düştük') : null)),
    h('p', { class: 't-prose sz-board__p' }, b.text),
    b.vision.length ? h('ul', { class: 'sz-vis' }, b.vision.map((x) => h('li', { class: x.met ? 'is-ok' : x.met === false ? 'is-no' : '' }, icon(x.met ? 'check' : x.met === false ? 'x' : 'alert', { size: 16 }), h('span', null, x.text)))) : null,
    h('div', { class: 'sz-conf' }, h('span', null, 'Yönetim güveni'), bar(b.confidence, { tone: b.confidence < 35 ? 'neg' : b.confidence < 50 ? 'warn' : '', label: `Yönetim güveni %${b.confidence}` }), h('b', { class: 'num' }, `%${b.confidence}`)));
}

/** Award cards revealed one after another (CSS delay; no motion → all at once). */
function ceremony(v) {
  const A = v.awards; if (!A || (!A.items.length && !A.world.length)) return panel('Ödül töreni', { cls: 'k-span2' }, empty('star', 'Bu ligde ödül verilmiyor', 'Sezon ödülleri yalnızca üst liglerde dağıtılır.'));
  let i = 0;
  const card = (a) => h('li', { class: ['sz-aw', a.mine && 'is-mine'], style: { '--d': String(i++) } },
    h('span', { class: 'sz-aw__i' }, icon(AWARD_ICON[a.k] || 'star', { size: 20 })),
    h('small', { class: 'sz-aw__l' }, a.label),
    h('b', { class: 'sz-aw__n' }, a.k === 'manager' ? a.name : plink(a.playerId, a.name)),
    h('span', { class: 'sz-aw__c' }, crestOf(a.clubId, 16), h('span', { class: 'ell' }, a.clubName)),
    a.value ? h('span', { class: 'sz-aw__v num' }, a.value) : null,
    a.mine ? tag('Bizden', 'acc') : null);
  const lines = { GK: [], D: [], M: [], A: [] }; for (const p of A.team) (lines[p.g] || lines.M).push(p);
  return panel('Ödül töreni', { sub: A.compName ? `${A.compName}${A.own ? '' : ' (ülkenin üst ligi)'}` : null, cls: 'k-span2 sz-cer' },
    h('ul', { class: 'sz-aws' }, A.items.map(card)),
    A.team.length ? h('div', { class: 'sz-tos' }, h('h3', { class: 't-h sz-sub' }, 'Sezonun Takımı'),
      h('div', { class: 'sz-pitch', role: 'list', 'aria-label': 'Sezonun Takımı, 4-3-3' }, ['A', 'M', 'D', 'GK'].map((g) => h('div', { class: 'sz-pitch__l' }, lines[g].map((p) => h('div', { class: ['sz-tp', p.mine && 'is-mine'], role: 'listitem' },
        h('span', { class: 'sz-tp__pos' }, POS_TR[p.pos] || p.pos || ''), h('b', { class: 'sz-tp__n' }, plink(p.playerId, p.name)), h('b', { class: 'sz-tp__s' }, plink(p.playerId, String(p.name).split(' ').slice(-1)[0])), h('small', { class: 'row' }, crestOf(p.clubId, 14), h('span', { class: 'ell' }, clubShort(club(p.clubId)) || p.clubName)))))))) : null,
    A.world.length ? h('div', null, h('h3', { class: 't-h sz-sub' }, 'Dünya ödülleri'), h('ul', { class: 'sz-aws sz-aws--w' }, A.world.map(card))) : null);
}

function teamPanel(v) {
  const t = v.team; if (!t) return null;
  const rows = [['Gol kralımız', t.scorer], ['Asist lideri', t.assists], ['En yüksek ortalama', t.rated], ['En çok maç', t.apps]].filter(([, x]) => x);
  return panel('Takımın sezonu', {}, rows.length ? h('ul', { class: 'sz-team' }, rows.map(([l, x]) => { const p = sel.player(x.playerId);
    return h('li', null, p ? face(p, p.club, 40) : null, h('div', null, h('small', null, l), h('b', null, plink(x.playerId, x.name))), h('span', { class: 'num' }, x.value)); }))
    : empty('chart', 'İstatistik yok', 'Bu sezon kayıtlı maç bulunamadı.'));
}

function cupsPanel(v) {
  if (!v.cups.length) return null;
  return panel('Kupalar', { flush: true }, h('ul', { class: 'sz-cups' }, v.cups.map((c) => h('li', { class: c.won ? 'is-mine' : '' }, icon('comps', { size: 18 }),
    h('div', null, h('b', null, c.name), h('small', { class: 'mu' }, c.runnerUp ? `Finalde ${c.runnerUp.name}` : '')), h('span', { class: 'row' }, crestOf(c.winner.clubId, 18), h('span', { class: 'ell' }, c.winner.name)), c.won ? tag('Kazandık', 'acc') : c.final ? tag('Finalist', 'mu') : null))));
}

function recordsPanel(v) {
  const road = v.road || [];
  return panel('Rekorlar ve kulübün yolu', {},
    v.records.length ? h('ul', { class: 'sz-recs' }, v.records.map((r) => h('li', { class: r.fresh ? 'is-new' : '' }, h('small', null, r.label), h('b', null, r.value), h('span', { class: 'mu t-s' }, `${r.who}, ${r.seasonLabel}`), r.fresh ? tag(r.mine ? 'Rekoru biz kırdık' : 'Bu sezon kırıldı', r.mine ? 'acc' : 'warn') : null))) : h('p', { class: 'mu t-s' }, 'Bu lig için kayıtlı rekor yok.'),
    road.length > 1 ? h('div', null, h('h3', { class: 't-h sz-sub' }, 'Son sezonlar'), h('ol', { class: 'sz-road' }, road.map((x) => h('li', { 'data-tip': `${x.comp}: ${x.pos}. sıra, ${x.pts} puan` }, h('b', { class: 'num' }, x.pos), h('small', null, x.label))))) : null);
}

function squadPanel(v) {
  const sh = v.contracts.slice(0, 8);
  return panel('Kadro değişimleri', { cls: 'sz-sq' },
    h('div', { class: 'sz-sq__g' },
      h('section', null, h('h3', { class: 't-h sz-sub' }, `Sözleşmesi bitenler (${v.contracts.length})`),
        sh.length ? h('ul', { class: 'sz-list' }, sh.map((c) => h('li', null, h('span', { class: 'sz-list__p' }, POS_TR[c.pos] || c.pos), h('span', { class: 'grow' }, plink(c.playerId, c.name), h('small', { class: 'mu' }, ` ${c.age} yaş, ${c.apps} maç`)),
          c.left ? tag('Ayrıldı', 'mu') : c.renewing ? tag('Görüşülüyor', 'mu') : btn('Yenile', { kind: 'ghost', size: 's', onClick: () => openBid(c.playerId, { renew: true }) }))))
          : h('p', { class: 'mu t-s' }, 'Sözleşmesi biten oyuncu yok.'),
        v.contracts.length > sh.length ? h('a', { class: 'k-link', href: '#/kadro' }, `Tüm liste (${v.contracts.length})`) : null,
        v.contracts.length ? h('p', { class: 't-s mu' }, v.contracts.every((c) => c.left) ? 'Bu oyuncular 30 Haziran\'da serbest kaldı.' : '30 Haziran\'da sözleşmesi biten oyuncular serbest kalır.') : null),
      h('section', null, h('h3', { class: 't-h sz-sub' }, 'Futbolu bırakanlar'),
        v.retired.length ? h('ul', { class: 'sz-list' }, v.retired.map((r) => h('li', null, icon('user', { size: 16 }), h('span', { class: 'grow' }, r.name)))) : h('p', { class: 'mu t-s' }, 'Kadromuzdan emekli olan yok.'),
        v.retiredTotal ? h('p', { class: 't-s mu' }, `Dünya genelinde ${v.retiredTotal} oyuncu kramponlarını astı.`) : null),
      h('section', null, h('h3', { class: 't-h sz-sub' }, v.youthGolden ? 'Altyapı: altın nesil' : 'Altyapıdan gelenler'),
        v.youth.length ? h('ul', { class: 'sz-list' }, v.youth.slice(0, 6).map((y) => h('li', null, h('span', { class: 'sz-list__p' }, POS_TR[y.pos] || y.pos), h('span', { class: 'grow' }, plink(y.playerId, y.name), h('small', { class: 'mu' }, ` ${y.age} yaş`)))))
          : h('p', { class: 'mu t-s' }, 'Bu sezon altyapıya yeni oyuncu katılmadı.'),
        v.youth.length ? h('a', { class: 'k-link', href: '#/altyapi' }, 'Altyapıya git') : null)));
}

function moneyPanel(v) {
  const f = v.finance; if (!f) return null;
  return panel('Finans', { sub: 'Sezon toplamı', cls: 'sz-fin' },
    facts([['Gelir', fmt.money(f.income)], ['Gider', fmt.money(f.spend)], ['Sezon sonucu', h('b', { class: f.net < 0 ? 'neg' : 'acc' }, `${f.net > 0 ? '+' : ''}${fmt.money(f.net)}`)], ['Kasa', fmt.money(f.balance)]]),
    f.topIn.length ? hbars(f.topIn.map((x) => ({ l: x.label, v: x.v })), { fmt: fmt.money, label: 'En büyük gelir kalemleri' }) : null);
}

function review(params) {
  const y = params && params.y != null ? +params.y : null;
  const v = sel.seasonReview ? sel.seasonReview(y) : null;
  if (!v) return empty('book', 'Henüz biten sezon yok', 'İlk sezon tamamlandığında değerlendirmesi burada olacak.', btn('Merkeze dön', { kind: 'sec', href: '#/merkez' }));
  if (v.clubId == null) return empty('book', `${v.label} sezonu`, 'Bu sezon bir kulübü çalıştırmadın.', btn('Tarih kitabı', { kind: 'sec', href: '#/merkez' }));
  const pending = sel.reviewPending ? sel.reviewPending() : null;
  const done = () => { act.reviewSeen?.(v.season); go(v.sacked || !sel.me().club ? '#/kariyer/isler' : '#/merkez'); };
  const cta = () => (pending === v.season ? btn(v.sacked || !sel.me().club ? 'İş piyasasına git' : 'Yeni sezona başla', { kind: 'pri', icon: 'right', onClick: done, attrs: { 'data-test': 'season-next' } })
    : btn('Tarih kitabı', { kind: 'sec', icon: 'book', href: '#/kulup/tarih' }));
  return h('div', { class: 'sz' },
    hero(v, cta()),
    h('div', { class: 'sz-grid' },
      v.league ? panel('Puan durumu', { sub: v.league.champion && !v.league.champ ? `Şampiyon: ${v.league.champion.name}` : v.league.name, flush: true, action: h('a', { class: 'k-link', href: '#/maclar/lig' }, 'Tam tablo', icon('right', { size: 14 })) }, tableSnippet(v.league)) : null,
      boardPanel(v),
      ceremony(v),
      teamPanel(v),
      cupsPanel(v),
      recordsPanel(v),
      moneyPanel(v),
      squadPanel(v)),
    h('div', { class: 'sz-foot' }, h('p', { class: 'mu t-s' }, pending === v.season ? 'Hazır olduğunda yeni sezona geçebilirsin. Bu sayfa Tarih kitabında saklanır.' : 'Bu sezonun değerlendirmesi Tarih kitabında saklanır.'), cta()));
}

// ------------------------------------------------------------------ history book
function bookSpread(c) {
  const comp = sel.comp(c.compId); const tro = Object.values(c.trophies || {}).reduce((a, v) => a + (Array.isArray(v) ? v.length : +v || 0), 0);
  const city = c.city || c.town || '';
  // Starts with the club name (the drop cap is a letter, not the "1" of the founding year) and avoids Turkish case
  // suffixes on foreign names ("Station Road'nda" was wrong): "şehrinde", "stadında".
  const intro = tl('{c}{f}. {s}. {cp}{t}buradan sonrası senin yazacağın hikâye. Her sezonun sonunda şampiyonlar, küme düşenler, gol kralları ve bu kulübün yolculuğu bu kitaba bir sayfa olarak eklenecek.',
    '{c}{f}. {s}. {cp}{t}what comes next is your story to write. At the end of every season the champions, the relegated, the top scorers and this club\'s journey are added to this book as a page.', {
      c: c.name,
      f: c.founded || city ? tl(', {y}{w}kuruldu', ', founded{y}{w}', { y: c.founded ? tl('{n} yılında ', ' in {n}', { n: c.founded }) : '', w: city ? tl('{c} şehrinde ', ' in {c}', { c: city }) : '' }) : '',
      s: c.stadium?.name ? tl('Maçlarını {n} kişilik {s} stadında oynuyor', 'Home games are played at {s}, capacity {n}', { n: fmt.int(c.stadium.seats || 0), s: c.stadium.name }) : tl('Yeni bir sayfa açıyor', 'A new page is opening'),
      cp: comp ? tl('Bu sezon {c} sahnesinde. ', 'This season the stage is the {c}. ', { c: comp.name }) : '',
      t: tro ? tl('Müzede {n} kupa var; ', 'There are {n} trophies in the museum; ', { n: tro }) : tl('Müze henüz boş; ', 'The museum is still empty; ') });
  return h('div', { class: 'hb-book' },
    h('div', { class: 'hb-page hb-page--l' }, crest(c, 72), h('h2', { class: 't-d3' }, c.name),
      h('dl', { class: 'hb-facts' }, c.founded ? h('div', null, h('dt', null, 'Kuruluş'), h('dd', { class: 'num' }, String(c.founded))) : null,
        c.stadium?.name ? h('div', null, h('dt', null, 'Stat'), h('dd', null, c.stadium.name)) : null,
        c.stadium?.seats ? h('div', null, h('dt', null, 'Kapasite'), h('dd', { class: 'num' }, fmt.int(c.stadium.seats))) : null,
        city ? h('div', null, h('dt', null, 'Şehir'), h('dd', null, city)) : null)),
    h('div', { class: 'hb-page hb-page--r' }, h('p', { class: 'hb-intro t-prose' }, intro)));
}

function history() {
  const me = sel.me().club;
  const H = sel.clubHonours ? sel.clubHonours(me?.id) : null;
  if (!me || !H) return empty('book', 'Tarih kitabı', 'Bir kulübün başındayken kulübün tarihini burada okuyabilirsin.');
  const pend = sel.reviewPending ? sel.reviewPending() : null;
  return h('div', null,
    pageHead({ title: 'Tarih kitabı', sub: 'Kupa müzesi, ödüller, sezon sayfaları ve rekorlar; her sezonun sonunda yeni bir sayfa eklenir',
      kpis: [{ l: 'Kupa', v: String(H.trophies.reduce((s, t) => s + t.n, 0)) }, { l: 'Bireysel ödül', v: String(H.awards.length) }, { l: 'Sezon', v: String(H.seasons.length) }],
      actions: pend != null ? btn('Sezon değerlendirmesi', { kind: 'pri', icon: 'book', href: '#/sezon-sonu' }) : null }),
    H.seasons.length ? null : bookSpread(me),
    h('div', { class: 'hb-grid' },
      panel('Kupa müzesi', {}, H.trophies.length ? h('ul', { class: 'hb-tro' }, H.trophies.map((t) => h('li', null, h('span', { class: 'hb-tro__i' }, icon('comps', { size: 22 }), h('b', { class: 'num' }, t.n)), h('div', null, h('b', null, t.name), h('small', { class: 'mu' }, t.seasons.join(', '))))))
        : empty('comps', 'Müzede yer var', 'Kulübün bu dünyada henüz kupası yok. İlki senin döneminde gelebilir.')),
      panel('Kulübün ödülleri', { sub: 'Formamızı giyerken kazanılanlar' }, H.awards.length ? h('ul', { class: 'hb-aw' }, H.awards.map((a) => h('li', null, h('small', { class: 'num mu' }, a.seasonLabel), h('span', null, a.label), h('b', null, plink(a.playerId, a.name)))))
        : empty('star', 'Henüz ödül yok', 'Sezonun Oyuncusu, Gol Kralı ya da Sezonun Takımı gibi ödüller sezon sonunda verilir.')),
      panel('Sezonlar', { flush: true, cls: 'k-span2' }, H.seasons.length ? h('ol', { class: 'hb-list' }, H.seasons.map((s) => h('li', null,
        h('b', { class: 'hb-y num' }, s.label),
        h('div', { class: 'hb-b' },
          s.pos ? h('p', { class: 'hb-me' }, crest(me, 18), h('span', null, `${s.comp}: ${s.pos}. sıra, ${s.pts} puan`), s.move > 0 ? tag('Yükseldi', 'acc') : s.move < 0 ? tag('Düştü', 'neg') : null) : h('p', { class: 'mu' }, 'Bu sezon başka bir ligdeydik.'),
          s.champion ? h('p', null, icon('comps', { size: 16 }), h('span', null, `${s.champion.comp} şampiyonu`), crestOf(s.champion.clubId, 18), h('b', null, s.champion.name)) : null,
          s.cups.length ? h('p', { class: 't-s' }, s.cups.map((c, i) => h('span', { class: c.mine ? 'acc-tx' : '' }, `${i ? ' · ' : ''}${c.name}: ${c.winner}`))) : null,
          s.player || s.scorer ? h('p', { class: 't-s mu' }, [s.player && `Sezonun Oyuncusu ${s.player.name} (${s.player.clubName})`, s.scorer && `Gol Kralı ${s.scorer.name}, ${s.scorer.n} gol`].filter(Boolean).join(' · ')) : null),
        h('a', { class: 'k-link hb-rv', href: `#/sezon/${s.season}` }, 'Değerlendirme', icon('right', { size: 14 })))))
        : h('div', { class: 'k-pn__b' }, empty('book', 'İlk sayfa boş', 'İlk sezon tamamlandığında şampiyonlar, ödüller ve kulübün sırası burada görünür.'))),
      panel('Lig rekorları', { cls: 'k-span2' }, H.records.length ? h('ul', { class: 'sz-recs' }, H.records.map((r) => h('li', { class: r.mine ? 'is-new' : '' }, h('small', null, `${r.label}, ${r.comp}`), h('b', null, r.value), h('span', { class: 'mu t-s' }, `${r.who}, ${r.seasonLabel}`))))
        : empty('book', 'Rekor yok', 'İlk sezon oynandığında rekorlar tutulmaya başlar.'))));
}

register({ id: 'season-review', path: 'sezon-sonu', section: 'home', title: 'Sezon değerlendirmesi', render: review,
  // while the review waits, Devam is its "Yeni sezona başla" (the shell's Devam would only send you back here)
  devam: (p) => { const pend = sel.reviewPending ? sel.reviewPending() : null; if (pend == null || (p && p.y != null && +p.y !== pend)) return null;
    const v = sel.seasonReview ? sel.seasonReview(pend) : null; const job = !!(v && v.sacked) || !sel.me().club;
    return { label: job ? 'İş piyasası' : 'Yeni sezon', short: job ? 'İş ara' : 'Başla', sub: tl('Değerlendirmeyi kapat', 'Close the review'), botSub: job ? tl('İş piyasası', 'Job market') : tl('Yeni sezon', 'New season'),
      run: () => { act.reviewSeen?.(pend); go(job ? '#/kariyer/isler' : '#/merkez'); } }; } });
register({ id: 'season-review-y', path: 'sezon/:y', section: 'club', title: 'Sezon değerlendirmesi', render: review });
register({ id: 'history', path: 'kulup/tarih', section: 'club', title: 'Tarih kitabı', render: history });

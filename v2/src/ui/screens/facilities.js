// Stadyum ve tesisler: stadium expansion (capacity steps, cost, build weeks, a closed stand during the work), facility
// upgrades (training, youth, recruitment, junior coaching), the ticket price policy and what the next home crowd
// looks like. The board answers each request at once (confidence and money); finished work arrives as news.
import { h, btn, panel, pageHead, seg, bar, empty, facts, tag } from '../ds/ui.js';
import { toast, confirmBox } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { openSeatView } from './seat-preview.js';

const TICKETS = [{ v: 'low', l: 'Ucuz', tip: 'Fiyat %25 düşük: tribünler dolar, bilet geliri azalır' }, { v: 'normal', l: 'Normal', tip: 'Lig ortalaması' },
  { v: 'high', l: 'Pahalı', tip: 'Fiyat %30 yüksek: bilet başına gelir artar, seyirci azalır' }, { v: 'premium', l: 'Çok pahalı', tip: 'Fiyat %60 yüksek: yalnız her maç dolan stadyumlarda mantıklı' }];
const FAC_FX = { train: 'Oyuncuların antrenmandaki gelişimi', youth: 'Altyapıdaki gençlerin gelişimi', recruit: 'Altyapıya gelen gençlerin sayısı ve kalitesi', juniorCoaching: 'Gençlerin eğitim kalitesi' };
const of20 = (v) => (v >= 17 ? 'Seçkin' : v >= 14 ? 'Çok iyi' : v >= 11 ? 'İyi' : v >= 8 ? 'Orta' : 'Zayıf');
const atmoWord = (a) => (a >= 0.85 ? 'Cehennem gibi' : a >= 0.72 ? 'Ateşli' : a >= 0.58 ? 'Canlı' : a >= 0.45 ? 'Ilımlı' : 'Sessiz');

let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; if (!document.querySelector('link[data-fm-club]')) document.head.append(h('link', { rel: 'stylesheet', href: 'src/ui/css/fm-club.css', 'data-fm-club': '' })); }

async function ask(kind, key, title, text) {
  if (!(await confirmBox({ title, text, ok: 'Yönetime sun' }))) return;
  const r = act.requestProject(kind, key);
  toast(r?.msg || (r?.ok ? 'Onaylandı' : 'Reddedildi'), { tone: r?.ok ? 'acc' : 'warn', ms: 6000 });
  refresh();
}

function nextHome() {
  const me = sel.me().club; if (!me) return null;
  const f = (sel.fixtures({ clubId: me.id, played: false }) || []).find((x) => x.home === me.id && !x.result);
  if (!f) return null;
  const a = sel.attendance?.(f.id); if (!a) return null;
  return { f, a, opp: sel.club(f.away) };
}

function screen() {
  css();
  const v = sel.projects?.();
  if (!v) return h('div', null, pageHead({ title: 'Stadyum ve tesisler' }), panel(null, {}, empty('club', 'Bir kulüp gerekli', 'Stadyum ve tesis yatırımları kulübün olduğunda açılır.')));
  const nh = nextHome();
  const running = v.projects.length ? panel('Süren işler', { sub: `${v.projects.length} proje` },
    h('ul', { class: 'fc-run' }, v.projects.map((p) => h('li', null,
      h('div', { class: 'fc-run__t' }, h('b', null, p.name), h('small', null, p.daysLeft ? `${p.daysLeft} gün kaldı, ${fmt.long(p.end)} bitiş` : 'Bugün bitiyor')),
      bar(p.progress * 100, { label: `%${Math.round(p.progress * 100)} tamamlandı` }),
      h('small', { class: 'fc-run__m' }, `Ödenen ${fmt.money(p.paid)} / ${fmt.money(p.cost)}${p.closed ? `, ${fmt.int(p.closed)} koltuk kapalı` : ''}`))))) : null;
  const stad = panel('Stadyum genişlemesi', { sub: v.owned ? v.stadium : `${v.stadium}, belediyeden kiralık (maliyet %25 fazla)` },
    facts([['Kapasite', `${fmt.int(v.seats)} koltuk`], v.closed ? ['İnşaat nedeniyle kapalı', `${fmt.int(v.closed)} koltuk`] : null, ['Kasa', fmt.money(v.balance)], ['Yönetim güveni', `%${v.confidence}`]]),
    h('div', { class: 'fc-seat' }, btn('Koltuğundan izle', { kind: 'sec', icon: 'play', title: 'Stadyumu 3D gez: tribünlerden sahaya bak',
      onClick: () => { const me = sel.me().club; openSeatView(me, { fill: nh ? nh.a.att / nh.a.cap : 0.8 }); } }), h('small', { class: 'mu' }, 'Stadyumun 3D görünümü: tribünler, çatı ve ışıklar')),
    v.projects.some((p) => p.kind === 'stadium') ? h('p', { class: 'fc-busy' }, 'Stadyumda inşaat sürüyor. Yeni bir genişleme bu iş bitince istenebilir.')
      : v.stadiumOptions.length ? h('ul', { class: 'fc-opts' }, v.stadiumOptions.map((o) => h('li', { class: ['fc-opt', !o.check.ok && 'is-no'] },
      h('div', { class: 'fc-opt__h' }, h('b', { class: 'num' }, `+${fmt.int(o.add)}`), h('span', null, `koltuk, toplam ${fmt.int(v.seats + o.add)}`)),
      h('dl', { class: 'fc-opt__f' }, h('div', null, h('dt', null, 'Maliyet'), h('dd', { class: 'num' }, fmt.money(o.cost))), h('div', null, h('dt', null, 'Süre'), h('dd', { class: 'num' }, `${o.weeks} hafta`)),
        h('div', null, h('dt', null, 'İnşaatta kapalı'), h('dd', { class: 'num' }, `${fmt.int(o.closed)} koltuk`))),
      o.check.ok ? null : h('small', { class: 'fc-opt__why' }, o.check.reason),
      btn('Yönetimden iste', { kind: o.check.ok ? 'pri' : 'ghost', disabled: !o.check.ok,
        onClick: () => ask('stadium', o.step, `Stadyuma ${fmt.int(o.add)} koltuk`, `Toplam ${fmt.money(o.cost)}: %35 peşin, kalanı ${o.weeks} hafta boyunca haftalık taksitle. İnşaat süresince ${fmt.int(o.closed)} koltuk satılamaz.`) }))))
      : h('p', { class: 'mu' }, 'Stadyum en büyük boyutunda.'));
  const tickets = panel('Bilet fiyatı', { sub: 'Bir sonraki iç saha maçından itibaren' },
    seg(TICKETS, v.ticketPolicy, (x) => { act.setTicketPolicy(x); refresh(); }, { label: 'Bilet fiyatı' }),
    nh ? h('div', { class: 'fc-next' },
      h('small', { class: 'mu' }, `Sıradaki iç saha maçı: ${nh.opp?.name || ''}, ${fmt.dm(nh.f.date)}`),
      h('div', { class: 'fc-next__n' }, h('b', { class: 'num' }, fmt.int(nh.a.att)), h('span', null, 'beklenen seyirci'), nh.a.sellout ? tag('Kapalı gişe', 'acc') : null),
      bar(nh.a.att / nh.a.cap * 100, { label: `Doluluk %${Math.round(nh.a.att / nh.a.cap * 100)}` }),
      h('small', null, `Doluluk %${Math.round(nh.a.att / nh.a.cap * 100)}, atmosfer: ${atmoWord(nh.a.atmo).toLocaleLowerCase('tr')}${nh.a.derby ? ', derbi' : ''}${nh.a.sellout ? `; talep ${fmt.int(nh.a.demand)} kişi` : ''}`))
      : h('p', { class: 'mu' }, 'Takvimde iç saha maçı yok.'));
  const fac = panel('Tesisler', { sub: 'Her yatırım bir seviye yükseltir (en çok 20)' },
    h('ul', { class: 'fc-fac' }, v.facilities.map((x) => h('li', null,
      h('div', { class: 'fc-fac__t' }, h('b', null, x.name), h('small', null, FAC_FX[x.key] || '')),
      h('span', { class: 'cl-fac__b' }, Array.from({ length: 20 }, (_, i) => h('i', { class: i < x.level ? 'is-on' : '' }))),
      h('span', { class: 'fc-fac__l' }, h('b', { class: 'num' }, `${x.level}/20`), h('small', null, of20(x.level))),
      x.busy ? tag('Yapımda', 'warn') : x.option ? h('div', { class: 'fc-fac__a' },
        h('small', { class: 'num' }, `${fmt.money(x.option.cost)}, ${x.option.weeks} hafta`),
        btn('Geliştir', { kind: x.check?.ok ? 'sec' : 'ghost', disabled: !x.check?.ok, title: x.check?.ok ? null : x.check?.reason,
          onClick: () => ask('facility', x.key, `${x.name}: ${x.level} → ${x.option.to}`, `Toplam ${fmt.money(x.option.cost)}: %35 peşin, kalanı ${x.option.weeks} hafta boyunca haftalık taksitle.`) }),
        x.check && !x.check.ok ? h('small', { class: 'fc-opt__why' }, x.check.reason) : null) : tag('En üst düzey', 'acc')))));
  const done = v.done.length ? panel('Tamamlanan işler', {}, h('ul', { class: 'fc-done' }, v.done.map((d) => h('li', null, h('span', null, d.kind === 'stadium' ? `Stadyum ${fmt.int(d.from)} → ${fmt.int(d.to)}` : `${(v.facilities.find((x) => x.key === d.key) || {}).name || d.key} ${d.from} → ${d.to}`), h('small', { class: 'mu' }, `${fmt.dm(d.end)}, ${fmt.money(d.cost)}`))))) : null;
  return h('div', { class: 'fc' },
    pageHead({ title: 'Stadyum ve tesisler', sub: 'Genişleme ve yatırım talepleri yönetime gider; para ve güven yeterliyse onaylanır', kpis: [
      { l: 'Kapasite', v: fmt.int(v.seats) }, { l: 'Kasa', v: fmt.money(v.balance) }, { l: 'Yönetim güveni', v: `%${v.confidence}` }] }),
    h('div', { class: 'cl-grid' }, running, stad, tickets, fac, done));
}

register({ id: 'facilities', path: 'kulup/stadyum', section: 'club', title: 'Stadyum ve tesisler', render: screen });

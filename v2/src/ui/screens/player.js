// Oyuncu profili: hero, attributes (exact / scouted range / unknown), position map, role suitability,
// personality, season stats, contract, history; actions (shortlist, scout, bid, talk) and side-by-side compare.
import { h, icon, btn, panel, face, ovr, pot, posChip, tag, empty, attr, crest, meter10, facts, formRow } from '../ds/ui.js';
import { positionMap } from '../ds/charts.js';
import { fmt, GROUPS, ATTR, KEY_ATTR, POS, clubShort } from '../ds/football.js';
import { sheet, toast } from '../ds/overlay.js';
import { playerProgressPanel } from './progress.js';
import { starsEl, starsOf, starsKey, starRow } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { devBar, statusTags, moraleWord, slotOf } from './squad.js';
import { openBid, scoutPlayer } from './transfer.js';
import { cmpAdd } from './compare.js';
import { roleFamWord } from './familiarity.js';

const ui = { tab: 'gen', cmp: null };

/** Scout report with live fog: knowledge (from → now), how many attributes are exact, ranged or hidden, age of the report. */
function scoutPanel(p) {
  const r = sel.scoutReport ? sel.scoutReport(p.id) : null;
  const kn = Math.round(r?.kn != null ? r.kn * 100 : p.kn ?? 0);
  const from = r?.knFrom != null ? Math.round(r.knFrom * 100) : null;
  const fog = r?.fog; const tot = fog ? (fog.exact + fog.ranged + fog.hidden) || 1 : 1;
  const stored = !!(r && (r.date || r.by || r.grade || r.knFrom != null));
  const again = btn(stored ? 'Yeniden gözlemle' : 'Gözlemci gönder', { kind: 'sec', size: 's', icon: 'scout', onClick: () => scoutPlayer(p.id) });
  if (!r) return panel('Gözlem raporu', { sub: 'Henüz rapor yok' }, h('p', { class: 't-prose pl-sc__p' }, kn < 25 ? 'Bu oyuncuyu tanımıyoruz. Özellikleri gizli; bir gözlemci gönderirsen her gün biraz daha netleşir.' : `Bilgimiz %${kn}. Özellikler tahmini aralık olarak görünüyor; bir gözlemci aralıkları daraltır.`), again);
  return panel('Gözlem raporu', { sub: r.stale ? null : (r.date ? fmt.dm(r.date) : 'Rapor yok, mevcut bilgiyle tahmin'), action: r.stale ? tag('Rapor eski', 'warn') : null },
    h('div', { class: 'pl-sc' },
      h('div', { class: 'pl-sc__kn' }, h('span', null, 'Yıldız'), starsEl(p)),
      h('div', { class: 'pl-sc__kn' }, h('span', null, 'Bilgi'), h('b', { class: 'num' }, from != null && from < kn ? `%${from} → %${kn}` : `%${kn}`)),
      fog ? h('div', { class: 'pl-sc__bar', role: 'img', 'aria-label': `${fog.exact} kesin, ${fog.ranged} aralık, ${fog.hidden} gizli özellik` },
        h('i', { class: 'is-ex', style: { width: `${fog.exact / tot * 100}%` } }), h('i', { class: 'is-rg', style: { width: `${fog.ranged / tot * 100}%` } }), h('i', { class: 'is-hd', style: { width: `${fog.hidden / tot * 100}%` } })) : null,
      fog ? h('ul', { class: 'pl-sc__l t-s' }, h('li', null, h('i', { class: 'is-ex' }), `Kesin ${fog.exact}`), h('li', null, h('i', { class: 'is-rg' }), `Aralık ${fog.ranged}${r.width ? ` (±${Math.ceil(r.width / 2)})` : ''}`), h('li', null, h('i', { class: 'is-hd' }), `Gizli ${fog.hidden}`)) : null,
      h('p', { class: 't-prose pl-sc__p' }, r.stale ? 'Bu rapor 90 günden eski; bilgi her ay biraz azalır. Yeniden gözlemlemek iyi olur.' : r.pa == null ? 'Potansiyeli henüz okunamadı. Gözlem sürdükçe netleşir.' : 'Aralıklar her gün daralıyor; gerçek değer her zaman aralığın içinde.'),
      again));
}
/** World position code → tactical slot group (roles.js). */
export const POS_G = { GK: 'GK', DC: 'CB', DL: 'FB', DR: 'FB', WBL: 'WB', WBR: 'WB', DM: 'DM', MC: 'CM', ML: 'WM', MR: 'WM', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' };
const NAT = { TR: 'Türkiye', EN: 'İngiltere', ES: 'İspanya', DE: 'Almanya', IT: 'İtalya', BR: 'Brezilya', FR: 'Fransa', NG: 'Nijerya', NL: 'Hollanda' };
export const natName = (c) => NAT[c] || c;
const PERS_TXT = { 'Örnek profesyonel': 'Antrenmandan en yüksek verimi alır, gençlere örnek olur.', Profesyonel: 'Antrenmandan fazla verim alır, nadiren disiplin sorunu çıkarır.', Hırslı: 'Daha büyük kulüp ve daha yüksek maaş ister; başarı onu motive eder.', Sadık: 'Kulübüne bağlıdır, ayrılık konusunu açmaz.', Asabi: 'Sinirli anlarında kart görebilir; sert konuşmalar ters tepebilir.', 'Baskıdan etkilenir': 'Büyük maçlarda performansı düşebilir; sakin konuşmalar iyi gelir.', Rahat: 'Antrenmanda kendini zorlamaz; gelişimi yavaş olabilir.', Dengeli: 'Belirgin bir uç özelliği yok, ortama uyum sağlar.' };

/** Five-step colour level for a 1–20 attribute (ranges use the midpoint). */
const lvl = (v) => { const x = Array.isArray(v) ? (v[0] + v[1]) / 2 : v; return x == null ? 0 : x <= 5 ? 1 : x <= 9 ? 2 : x <= 13 ? 3 : x <= 16 ? 4 : 5; };
const num = (v) => (Array.isArray(v) ? (v[0] + v[1]) / 2 : v);

/** One attribute row: name, a thin 1–20 bar and the value, coloured on the same five-step scale. */
function attrRow(k, v, isKey) {
  const L = lvl(v), n = num(v);
  const val = v == null ? h('span', { class: 'pa-v pa-v--x', 'data-tip': 'Bilinmiyor: gözlemci raporu gerekli' }, '–')
    : Array.isArray(v) ? h('span', { class: `pa-v pa-v--r pa-v--l${L}`, 'data-tip': 'Tahmini aralık' }, `${v[0]}–${v[1]}`)
      : h('span', { class: `pa-v pa-v--l${L}` }, v);
  const bar = h('span', { class: ['pa-bar', Array.isArray(v) && 'is-r'], 'aria-hidden': 'true' },
    v == null ? null : Array.isArray(v) ? h('i', { class: `pa-l${L}`, style: { left: `${(v[0] - 1) / 19 * 100}%`, width: `${Math.max(4, (v[1] - v[0]) / 19 * 100)}%` } })
      : h('i', { class: `pa-l${L}`, style: { width: `${Math.max(4, (n - 1) / 19 * 100)}%` } }));
  return h('li', { class: ['pa-row', isKey && 'is-key'] }, h('span', { class: 'pa-n', title: ATTR[k] }, ATTR[k]), bar, val);
}

function attrColumn(g, p, key) {
  const vals = g.a.map((k) => num(p.at[k])).filter((v) => typeof v === 'number');
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  return h('div', { class: 'pl-acol pa-col' }, h('div', { class: 'pa-col__h' }, h('b', null, g.n), avg != null ? h('span', { class: `pa-avg pa-l${lvl(avg)}`, 'data-tip': 'Grup ortalaması' }, fmt.dec(avg, 1)) : null),
    h('ul', null, g.a.slice().sort((a, b) => ATTR[a].localeCompare(ATTR[b], 'tr')).map((k) => attrRow(k, p.at[k], key.includes(k)))));
}

/** Strongest and weakest known attributes as two short chip rows. */
function attrSummary(p, groups) {
  const all = groups.flatMap((g) => g.a).map((k) => ({ k, v: num(p.at[k]) })).filter((x) => typeof x.v === 'number');
  if (all.length < 6) return null;
  const s = all.slice().sort((a, b) => b.v - a.v);
  const chip = ({ k }) => h('span', { class: `pa-chip pa-chip--l${lvl(p.at[k])}` }, h('span', null, ATTR[k]), h('b', null, Array.isArray(p.at[k]) ? `${p.at[k][0]}–${p.at[k][1]}` : p.at[k]));
  return h('div', { class: 'pa-sum' },
    h('div', null, h('small', null, 'Güçlü yanları'), h('div', { class: 'pa-chips' }, s.slice(0, 4).map(chip))),
    h('div', null, h('small', null, 'Zayıf yanları'), h('div', { class: 'pa-chips' }, s.slice(-3).reverse().map(chip))));
}

/** Best role per playable position as 1–5 stars (role rating 6..18 → 0..100%). */
function posStars(p) {
  if (fogHidden(p)) return null;
  const roles = Object.values(sel.roles()); const out = {};
  for (const pos of p.pos) { const g = POS_G[pos]; if (!g) continue; let best = null;
    for (const r of roles.filter((x) => x.g.includes(g))) { const v = sel.roleRating(p.id, g, r.id); if (best == null || v > best.v) best = { v, r }; }
    if (best) out[pos] = { n: Math.max(1, Math.min(5, Math.round(Math.max(0, Math.min(1, (best.v - 6) / 12)) * 5))), role: best.r.name }; }
  return out;
}
const fogHidden = (p) => !p.own && (p.kn ?? 100) < 25;
/** Role suitability list for the player's natural groups. */
function roleFit(p) {
  const groups = [...new Set(p.pos.map((x) => POS_G[x]).filter(Boolean))];
  const roles = Object.values(sel.roles());
  const out = [];
  for (const g of groups) for (const r of roles.filter((x) => x.g.includes(g))) out.push({ r, g, v: sel.roleRating(p.id, g, r.id) });
  return out.sort((a, b) => b.v - a.v).slice(0, 5);
}

function profile(params, ctx) {
  const p = sel.player(+params.id);
  if (!p) return empty('user', 'Oyuncu bulunamadı', 'Bu oyuncu emekli olmuş ya da veritabanından çıkarılmış olabilir.', btn('Kadroya dön', { kind: 'sec', href: '#/kadro' }));
  const tab = ctx.query?.t || ui.tab;
  const key = KEY_ATTR[p.pos[0]] || [];
  const groups = GROUPS.filter((g) => (p.pos[0] === 'GK' ? g.k !== 'tech' || true : g.k !== 'gk'));
  const shownGroups = p.pos[0] === 'GK' ? [GROUPS[3], GROUPS[1], GROUPS[2]] : groups.filter((g) => g.k !== 'gk');
  const pers = sel.personality(p.id);
  const sl = slotOf(p.id);
  const stats = p.stats;
  const actions = p.own
    ? [btn('Konuş', { kind: 'sec', icon: 'mic', onClick: () => openTalk(p) }), btn(p.listed ? 'Listeden çıkar' : 'Transfer listesine koy', { kind: 'ghost', icon: 'swap', onClick: () => { act.setListed?.(p.id, !p.listed); toast(p.listed ? 'Transfer listesinden çıkarıldı' : 'Transfer listesine konuldu'); } }), btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) })]
    : [btn('Teklif yap', { kind: 'pri', icon: 'euro', onClick: () => openBid(p.id), attrs: { 'data-test': 'bid' } }), btn(p.shortlisted ? 'Takipten çıkar' : 'Takibe al', { kind: 'sec', icon: p.shortlisted ? 'check' : 'eye', onClick: () => { const on = act.toggleShortlist(p.id); toast(on ? 'Takip listesine eklendi' : 'Takip listesinden çıkarıldı'); } }),
      btn('Gözlemci gönder', { kind: 'ghost', icon: 'scout', onClick: () => scoutPlayer(p.id) }), btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) })];
  const fog = !p.own && p.kn < 100;
  return h('div', { class: 'pl' },
    h('section', { class: 'pl-hero k-pn--stage' },
      h('div', { class: 'pl-hero__face' }, face(p, p.club, 150), p.squadNo ? h('b', { class: 'pl-no' }, p.squadNo) : null),
      h('div', { class: 'pl-hero__t' },
        h('div', { class: 'row pl-chips' }, p.pos.map((x) => posChip(x)), sl?.name ? tag('İlk 11', 'acc') : null, p.role === 'star' ? tag('Yıldız oyuncu') : null, statusTags(p)),
        h('h1', { class: 'pl-name' }, p.name),
        h('dl', { class: 'pl-meta' },
          p.club ? h('div', null, h('dt', { class: 'sr' }, 'Kulüp'), h('dd', null, h('a', { href: `#/kulupler/${p.club.id}`, class: 'row' }, crest(p.club, 20), p.club.name))) : h('div', null, h('dd', null, 'Serbest oyuncu')),
          h('div', null, h('dt', null, 'Yaş'), h('dd', null, p.age)), h('div', null, h('dt', null, 'Uyruk'), h('dd', null, natName(p.nat))),
          p.height ? h('div', null, h('dt', null, 'Boy'), h('dd', null, `${fmt.dec(p.height / 100, 2)} m`)) : null,
          h('div', null, h('dt', null, 'Ayak'), h('dd', null, { R: 'Sağ', L: 'Sol', B: 'İki ayak' }[p.foot] || 'Sağ')),
          p.own ? h('div', null, h('dt', null, 'Moral'), h('dd', null, moraleWord(p.morale))) : null,
          h('div', null, h('dt', null, 'Kişilik'), h('dd', null, fog && p.kn < 50 ? 'Bilinmiyor' : pers))),
        h('div', { class: 'pl-acts' }, actions)),
      h('dl', { class: 'pl-kpi' },
        h('div', null, h('dt', null, 'Güç'), h('dd', { class: 'num' }, p.ovrR ? `${p.ovrR[0]}–${p.ovrR[1]}` : p.ovr), fog ? h('small', null, `Bilgi %${p.kn}`) : null),
        h('div', null, h('dt', null, 'Potansiyel'), h('dd', { class: 'num' }, p.pot ?? (p.potR ? `${p.potR[0]}–${p.potR[1]}` : '?')), h('small', null, p.pot != null ? (p.own ? 'Antrenör değerlendirmesi' : 'Gözlemci raporu') : 'Gözlemci gerekli')),
        h('div', { class: 'pl-kpi__st' }, h('dt', null, 'Yetenek'), h('dd', null, starRow(p, 'ab', { size: 'l' })), h('small', null, 'Kulübüne göre')),
        h('div', { class: 'pl-kpi__st' }, h('dt', null, 'Potansiyel yıldızı'), h('dd', null, starRow(p, 'pot', { size: 'l' })), h('small', null, starsOf(p).sure ? 'Ulaşabileceği seviye' : 'Gözlemci tahmini')),
        h('div', null, h('dt', null, 'Değer'), h('dd', { class: 'num' }, fmt.money(p.value)), h('small', null, `Maaş ${fmt.wage(p.wage)}`)))),
    h('nav', { class: 'pl-tabs', 'aria-label': 'Profil bölümleri' }, [['gen', 'Genel'], ['car', 'Kariyer ve istatistik'], ['con', 'Sözleşme']].map(([k, l]) => h('button', { type: 'button', class: tab === k ? 'is-on' : '', 'aria-pressed': String(tab === k), onclick: () => { ui.tab = k; refresh(); } }, l))),
    tab === 'gen' ? h('div', { class: 'pl-grid' },
      panel('Özellikler', { sub: fog ? (p.kn < 25 ? 'İlk izlenim: geniş tahmini aralıklar. Gözlemci gönder, aralıklar daralsın.' : 'Çizgili değerler tahmini aralık; gözlem arttıkça daralır.') : `Kalın ve işaretli olanlar ${POS[p.pos[0]]?.[1].toLocaleLowerCase('tr')} için kritik`, cls: 'pl-attrs' },
        attrSummary(p, shownGroups),
        h('div', { class: 'pl-acols' }, shownGroups.map((g) => attrColumn(g, p, key))),
        h('div', { class: 'pa-leg' }, [[5, '17–20'], [4, '14–16'], [3, '10–13'], [2, '6–9'], [1, '1–5']].map(([b, l]) => h('span', null, h('i', { class: `pa-l${b}` }), l)), h('span', null, h('i', { class: 'pa-lr' }), 'Tahmini aralık'), h('span', null, h('i', { class: 'pa-lk' }), 'Mevki için kritik'))),
      h('div', { class: 'pl-side' }, playerProgressPanel(p),
        p.own ? null : scoutPanel(p),
        panel('Mevki', { sub: 'Doğal ve oynayabildiği; yıldızlar o mevkideki en iyi rol uyumu' }, positionMap(p.pos, { stars: posStars(p) })),
        panel('Rol uyumu', {}, h('ul', { class: 'pl-roles' }, roleFit(p).map(({ r, v }) => { const pct = Math.round(Math.max(0, Math.min(100, (v - 6) / 12 * 100))); return h('li', null, h('span', null, r.name), meter10(pct, { tone: 'acc', label: r.name }), h('b', { class: 'num' }, pct)); }))),
        roleFamPanel(p),
        panel('Kişilik', {}, fog && p.kn < 50 ? h('p', { class: 'mu t-s' }, 'Kişiliği öğrenmek için oyuncuyu bir süre izlemek gerekiyor.') : h('p', { class: 't-prose pl-pers' }, h('b', null, `${pers}. `), PERS_TXT[pers] || '')),
        p.own ? panel('Durum', {}, h('div', { class: 'pl-cond' }, h('span', null, 'Kondisyon'), meter10(p.cond, { tone: p.cond < 75 ? 'warn' : '' }), h('b', { class: 'num' }, `%${p.cond}`), h('span', null, 'Maç formu'), meter10(p.sharp), h('b', { class: 'num' }, `%${p.sharp}`), h('span', null, 'Moral'), meter10(p.morale, { tone: p.morale < 40 ? 'neg' : 'acc' }), h('b', null, moraleWord(p.morale))), devBar(p)) : null))
      : tab === 'car' ? h('div', { class: 'k-grid2' },
        panel(`${sel.season()}/${String(sel.season() + 1).slice(2)} sezonu`, {}, h('dl', { class: 'pl-stats' }, [['Maç', stats.apps], ['Gol', stats.g], ['Asist', stats.a], ['Dakika', fmt.int(stats.min)], ['Ortalama', stats.apps ? fmt.dec(stats.avgR, 2) : '–'], ['Maçın oyuncusu', stats.pom || 0], ['Sarı kart', stats.yc], ['Kırmızı kart', stats.rc]].map(([l, v]) => h('div', null, h('dt', null, l), h('dd', { class: 'num' }, v))))),
        panel('Son maçlar', {}, (Array.isArray(p.p.form) ? p.p.form : []).length ? h('ol', { class: 'pl-form' }, p.p.form.map((r) => h('li', null, h('i', { style: { height: `${Math.max(8, (r - 4) / 6 * 100)}%` }, class: r >= 7.5 ? 'is-hi' : r < 6 ? 'is-lo' : '' }), h('span', { class: 'num' }, fmt.dec(r, 1)))))
          : empty('chart', 'Bu sezon maç yok', 'Oynadıkça maç puanları burada görünür.')),
        panel('Kariyer', { cls: 'k-span2' }, (p.p.history || []).length ? h('ul', { class: 'pl-hist' }, p.p.history.map((x) => h('li', null, h('b', null, x.season), h('span', null, x.club), h('span', { class: 'num' }, `${x.apps} maç, ${x.g} gol`))))
          : h('p', { class: 'mu t-s' }, p.club ? `${p.club.name} formasıyla oynadığı maçlar bu sezondan itibaren kaydediliyor.` : 'Kariyer kaydı yok.')))
        : h('div', { class: 'k-grid2' },
          panel('Sözleşme', {}, facts([['Kulüp', p.club?.name || 'Serbest'], ['Bitiş', fmt.until(p.until)], ['Haftalık maaş', fmt.wage(p.wage)], ['Statü', { star: 'Yıldız', first: 'İlk 11', rotation: 'Rotasyon', backup: 'Yedek', youth: 'Genç' }[p.role] || '–'], ['Serbest kalma bedeli', p.release ? fmt.money(p.release) : 'Yok'], ['Piyasa değeri', fmt.money(p.value)]])),
          p.own ? panel('Sözleşmeyi yenile', {}, h('p', { class: 't-s mu' }, fmt.diff(sel.date(), p.until) < 400 ? 'Sözleşmesinin bitmesine bir yıldan az kaldı. Bitmeden altı ay önce başka kulüplerle konuşabilir.' : 'Sözleşmesi uzun süre devam ediyor. Erken yenileme maaş beklentisini artırabilir.'),
            btn('Görüşmeye başla', { kind: 'sec', icon: 'doc', onClick: () => openBid(p.id, { renew: true }) }))
            : panel('Transfer durumu', {}, h('p', { class: 't-s' }, p.listed ? 'Kulübü bu oyuncuyu satışa çıkardı; istenen bedel daha düşük.' : `Kulübü satmaya istekli değil. İstenen bedel yaklaşık ${fmt.money(act.askingPrice(p.id))}.`), btn('Teklif yap', { kind: 'pri', icon: 'euro', onClick: () => openBid(p.id) }))));
}

/** Private chat about morale, playing time or future. */
function openTalk(p) {
  const Sc = /** @type {any} */ (globalThis).Script;
  const opts = [['praise', 'Performansını öv', 'Moral artar; formu düşükse inandırıcı olmaz'], ['time', 'Daha çok süre söz ver', 'Moral belirgin artar; sözü tutamazsan güven düşer'], ['demand', 'Daha fazlasını iste', 'Profesyoneller iyi karşılar, hassas oyuncular kırılır'], ['future', 'Geleceğini konuş', 'Ayrılmak isteyen oyuncuyu sakinleştirebilir']];
  const body = h('div', { class: 'pl-talk' }, h('p', { class: 'k-sh__p' }, `${p.name} şu an ${moraleWord(p.morale).toLocaleLowerCase('tr')}. Ne konuşmak istersin?`),
    h('div', { class: 'tt-opts' }, opts.map(([k, n, d]) => h('button', { type: 'button', class: 'tt-opt', onclick: () => {
      const r = act.talkPlayer ? act.talkPlayer(p.id, k) : null;
      const good = r ? r.v > 0 : (p.p.hid?.prof || 10) >= 11 || k !== 'demand';
      body.replaceChildren(h('p', { class: 'k-sh__p' }, good ? `${p.name} konuşmayı olumlu karşıladı.` : `${p.name} söylediklerinden hoşlanmadı.`), h('div', { class: 'k-sh__f' }, btn('Tamam', { kind: 'pri', onClick: () => sh.close() })));
      if (!act.talkPlayer) act.talkDone({ avg: good ? 0.4 : -0.4 });
      void Sc;
    } }, h('span', { class: 'tt-opt__n' }, n), h('span', { class: 'tt-opt__t' }, d)))));
  const sh = sheet({ title: `${p.name} ile birebir`, size: 'm' }, body);
}

/** Side-by-side comparison with any other player (search by name). */
/** Kept for older callers: opens the comparison screen with these players. */
export function openCompare(aId, bId = null) { if (bId != null) cmpAdd(bId); cmpAdd(aId, { open: true }); }

register({ id: 'player', path: 'oyuncu/:id', section: 'squad', title: (p) => sel.player(+p.id)?.name || 'Oyuncu', render: profile });

/** Own players: how well he knows his current IP/OOP roles and the roles he has learnt (T4 p.roleFam). */
function roleFamPanel(p) {
  if (!p.own || !sel.roleFamView) return null;
  const v = sel.roleFamView(p.id); if (!v || !v.roles?.length) return null;
  const rows = v.roles.slice(0, 6);
  return panel('Rol alışkanlığı', { sub: v.slot ? 'Şu anki rolleri ve daha önce öğrendikleri' : 'Daha önce öğrendiği roller' },
    h('ul', { class: 'pl-rf' }, rows.map((r) => h('li', { class: r.current ? 'is-cur' : '' },
      h('span', { class: 'pl-rf__n' }, h('b', { class: 'ell' }, r.name), h('small', null, `${r.phase === 'oop' ? 'Top rakipte' : 'Top bizde'}${r.current ? ' · şu an' : ''} · ${roleFamWord(r.v)}`)),
      meter10(r.v, { tone: r.v >= 65 ? 'acc' : r.v >= 40 ? '' : 'warn', label: r.name }), h('b', { class: 'num' }, `%${r.v}`)))));
}

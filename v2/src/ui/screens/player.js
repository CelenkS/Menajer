// Oyuncu profili: hero, attributes (exact / scouted range / unknown), position map, role suitability,
// personality, season stats, contract, history; actions (shortlist, scout, bid, talk) and side-by-side compare.
import { h, icon, btn, panel, face, ovr, pot, posChip, tag, empty, attr, crest, meter10, facts, formRow, clubVars } from '../ds/ui.js';
import { ctxBtn } from '../ds/ctxmenu.js';
import { positionMap } from '../ds/charts.js';
import { fmt, GROUPS, ATTR, KEY_ATTR, POS, clubShort } from '../ds/football.js';
import { sheet, toast } from '../ds/overlay.js';
import { playerProgressPanel } from './progress.js';
import { starsEl, starsOf, starsKey, starRow } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { devBar, statusTags, moraleWord, slotOf, playerMenu } from './squad.js';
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
  const again = !sel.me()?.club ? null : btn(stored ? 'Yeniden gözlemle' : 'Gözlemci gönder', { kind: 'sec', size: 's', icon: 'scout', onClick: () => scoutPlayer(p.id) });
  if (!r) return panel('Gözlem raporu', { sub: 'Henüz rapor yok' }, h('p', { class: 't-prose pl-sc__p' }, kn < 25 ? 'Bu oyuncuyu tanımıyoruz. Özellikleri gizli; bir gözlemci gönderirsen her gün biraz daha netleşir.' : `Bilgimiz %${kn}. Özellikler tahmini aralık olarak görünüyor; bir gözlemci aralıkları daraltır.`), again);
  return panel('Gözlem raporu', { sub: r.stale ? null : (r.date ? fmt.dm(r.date) : 'Rapor yok, mevcut bilgiyle tahmin'), action: r.stale ? tag('Rapor eski', 'warn') : null },
    h('div', { class: 'pl-sc' },
      h('div', { class: 'pl-sc__kn' }, h('span', null, 'Yıldız'), starsEl(p)),
      h('div', { class: 'pl-sc__kn' }, h('span', null, 'Bilgi'), h('b', { class: 'num' }, from != null && from < kn ? `%${from} → %${kn}` : `%${kn}`)),
      fog ? h('div', { class: 'pl-sc__bar', role: 'img', 'aria-label': `${fog.exact} kesin, ${fog.ranged} aralık, ${fog.hidden} gizli özellik` },
        h('i', { class: 'is-ex', style: { width: `${fog.exact / tot * 100}%` } }), h('i', { class: 'is-rg', style: { width: `${fog.ranged / tot * 100}%` } }), h('i', { class: 'is-hd', style: { width: `${fog.hidden / tot * 100}%` } })) : null,
      fog ? h('ul', { class: 'pl-sc__l t-s' }, h('li', null, h('i', { class: 'is-ex' }), `Kesin ${fog.exact}`), h('li', null, h('i', { class: 'is-rg' }), `Aralık ${fog.ranged}${r.width ? ` (±${Math.ceil(r.width / 2)})` : ''}`), h('li', null, h('i', { class: 'is-hd' }), `Gizli ${fog.hidden}`)) : null,
      h('p', { class: 't-prose pl-sc__p' }, r.stale ? 'Bu rapor 90 günden eski; bilgi her ay biraz azalır. Yeniden gözlemlemek iyi olur.' : r.pa == null ? (sel.me()?.club ? 'Potansiyeli henüz okunamadı. Gözlem sürdükçe netleşir.' : 'Potansiyeli henüz okunamadı. Bir kulübün gözlemcileriyle netleşir.') : 'Aralıklar her gün daralıyor; gerçek değer her zaman aralığın içinde.'),
      again));
}
/** World position code → tactical slot group (roles.js). */
export const POS_G = { GK: 'GK', DC: 'CB', DL: 'FB', DR: 'FB', WBL: 'WB', WBR: 'WB', DM: 'DM', MC: 'CM', ML: 'WM', MR: 'WM', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' };
const NAT = { TR: 'Türkiye', EN: 'İngiltere', ES: 'İspanya', DE: 'Almanya', IT: 'İtalya', BR: 'Brezilya', FR: 'Fransa', NG: 'Nijerya', NL: 'Hollanda' };
export const natName = (c) => NAT[c] || (() => { try { return sel.world?.()?.countries?.[c]?.name; } catch { return null; } })() || c;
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

/** Line of a position code (gk/def/mid/att), for "best at his line" in the report card. */
const LINE = (x) => (x === 'GK' ? 'gk' : /^(D|WB)/.test(x) ? 'def' : /^(DM|M|AMC)/.test(x) ? 'mid' : 'att');
/**
 * Report card: a staff verdict built from what is known: standing in our squad at his line (own) or against our
 * players there (others), career phase from age and potential, the best role with its fit, and the top strengths.
 */
function reportCard(p) {
  if (fogHidden(p)) return null;
  const me = sel.me()?.club; const sq = me ? sel.squad() : [];
  const line = LINE(p.pos[0]); const mates = sq.filter((x) => LINE(x.pos[0]) === line && x.id !== p.id);
  const o = p.ovrR ? (p.ovrR[0] + p.ovrR[1]) / 2 : p.ovr; const pv = p.pot ?? (p.potR ? (p.potR[0] + p.potR[1]) / 2 : null);
  const rank = 1 + mates.filter((x) => x.ovr > o).length;
  const need = line === 'gk' ? 1 : line === 'def' ? 4 : line === 'mid' ? 4 : 2;
  const level = !me ? null : rank <= need ? ['İlk 11 seviyesi', 'ok'] : rank <= need + 2 ? ['Rotasyon seviyesi', 'md'] : ['Kadroyu tamamlar', 'info'];
  const LN = { gk: 'kaleciler', def: 'savunmacılar', mid: 'orta sahalar', att: 'hücumcular' }[line];
  const phase = p.age <= 21 && pv != null && pv - o >= 6 ? 'Gelişiyor: önünde ciddi bir yol var' : p.age <= 24 && pv != null && pv > o ? 'Gelişimini sürdürüyor'
    : p.age >= 32 ? 'Kariyerinin son dönemi: düşüş yakın' : p.age >= 30 ? 'Tecrübeli: seviyesini koruyor' : 'Zirve yaşlarında';
  const best = roleFit(p)[0]; const pct = best ? Math.round(Math.max(0, Math.min(100, (best.v - 6) / 12 * 100))) : null;
  return panel('Rapor kartı', { sub: p.own ? 'Teknik ekibin değerlendirmesi' : 'Gözlem bilgisine göre', cls: 'pl-rc' },
    h('div', { class: 'pl-rc__top' },
      pct != null ? h('div', { class: 'gx-ring', style: `--v:${pct};--c:${pct >= 70 ? 'var(--good)' : pct >= 45 ? 'var(--gold)' : 'var(--warn)'}` }, h('b', null, pct), h('small', null, 'rol uyumu')) : null,
      h('div', { class: 'pl-rc__v' }, best ? h('b', null, best.r.name) : null, h('span', null, phase),
        level ? h('span', { class: ['gx-due', `gx-due--${level[1]}`] }, level[0]) : null)),
    me ? h('p', { class: 'pl-rc__p' }, p.own ? `Kadrodaki ${LN} arasında güçte ${rank}. sırada (${mates.length + 1} oyuncu).` : `Bizim ${LN} arasına katılsa güçte ${rank}. sırada olurdu (${mates.length + 1} oyuncu).`) : null);
}
/** This season at a glance (appearances, goals, assists, average rating). */
function seasonStrip(p) {
  const st = p.stats; if (!st) return null;
  const cell = (l, v, tone) => h('div', { class: ['pl-ss__c', tone] }, h('b', { class: 'num' }, v), h('small', null, l));
  return h('div', { class: 'pl-ss', 'aria-label': 'Bu sezon' }, cell('Maç', st.apps || 0), cell('Gol', st.g || 0), cell('Asist', st.a || 0),
    cell('Ort. puan', st.apps ? fmt.dec(st.avgR, 2) : '–', st.apps && st.avgR >= 7.2 ? 'is-hi' : null), cell('Dakika', fmt.int(st.min || 0)));
}

function profile(params, ctx) {
  const p = sel.player(+params.id);
  if (!p) return empty('user', 'Oyuncu bulunamadı', 'Bu oyuncu emekli olmuş ya da veritabanından çıkarılmış olabilir.', btn('Kadroya dön', { kind: 'sec', href: '#/kadro' }));
  // ?t=talk (the squad's player menu "Konuş"): open the one-to-one talk over the general tab, once
  if (ctx.query?.t === 'talk' && p.own) { history.replaceState(null, '', `#/oyuncu/${p.id}`); setTimeout(() => openTalk(p)); }
  const tab = ['gen', 'car', 'con'].includes(ctx.query?.t) ? ctx.query.t : ui.tab;
  const key = KEY_ATTR[p.pos[0]] || [];
  const groups = GROUPS.filter((g) => (p.pos[0] === 'GK' ? g.k !== 'tech' || true : g.k !== 'gk'));
  const shownGroups = p.pos[0] === 'GK' ? [GROUPS[3], GROUPS[1], GROUPS[2]] : groups.filter((g) => g.k !== 'gk');
  const pers = sel.personality(p.id);
  const sl = slotOf(p.id);
  const stats = p.stats;
  const jobless = !sel.me()?.club; // no club: nothing to bid with, no scouts to send, no shortlist to keep
  const actions = jobless ? [btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) })]
    : p.own
    ? [btn('Konuş', { kind: 'sec', icon: 'mic', onClick: () => openTalk(p) }), btn(p.listed ? 'Listeden çıkar' : 'Transfer listesine koy', { kind: 'ghost', icon: 'swap', onClick: () => { act.setListed?.(p.id, !p.listed); toast(p.listed ? 'Transfer listesinden çıkarıldı' : 'Transfer listesine konuldu'); } }), btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) }),
      ctxBtn(() => playerMenu(p).filter((x) => x === '-' || !/^(Profili aç|Konuş|Karşılaştır)$/.test(x.l)), { title: p.name, label: 'Diğer işlemler' })]
    : [btn('Teklif yap', { kind: 'pri', icon: 'euro', onClick: () => openBid(p.id), attrs: { 'data-test': 'bid' } }), btn(p.shortlisted ? 'Takipten çıkar' : 'Takibe al', { kind: 'sec', icon: p.shortlisted ? 'check' : 'eye', onClick: () => { const on = act.toggleShortlist(p.id); toast(on ? 'Takip listesine eklendi' : 'Takip listesinden çıkarıldı'); } }),
      btn('Gözlemci gönder', { kind: 'ghost', icon: 'scout', onClick: () => scoutPlayer(p.id) }), btn('Karşılaştır', { kind: 'ghost', icon: 'columns', onClick: () => cmpAdd(p.id, { open: true }) })];
  const fog = !p.own && p.kn < 100;
  return h('div', { class: 'pl' },
    h('section', { class: 'pl-hero k-pn--stage', style: p.club ? clubVars(p.club) : null },
      h('div', { class: 'pl-hero__face' }, face(p, p.club, 150), p.squadNo ? h('b', { class: 'pl-no' }, p.squadNo) : null),
      h('div', { class: 'pl-hero__t' },
        h('div', { class: 'row pl-chips' }, p.pos.map((x) => posChip(x)), sl?.name ? tag('İlk 11', 'acc') : null, p.role === 'star' ? tag('Yıldız oyuncu') : null, statusTags(p)),
        h('h1', { class: 'pl-name' }, p.name),
        h('dl', { class: 'pl-meta' },
          p.club ? h('div', null, h('dt', { class: 'sr' }, 'Kulüp'), h('dd', null, h('a', { href: `#/kulupler/${p.club.id}`, class: 'row' }, crest(p.club, 20), p.club.name))) : h('div', null, h('dd', null, 'Serbest oyuncu')),
          h('div', null, h('dt', null, 'Yaş'), h('dd', null, p.age)), h('div', null, h('dt', null, 'Uyruk'), h('dd', null, natName(p.nat))), intlMeta(p),
          p.height ? h('div', null, h('dt', null, 'Boy'), h('dd', null, `${fmt.dec(p.height / 100, 2)} m`)) : null,
          h('div', null, h('dt', null, 'Ayak'), h('dd', null, { R: 'Sağ', L: 'Sol', B: 'İki ayak' }[p.foot] || 'Sağ')),
          p.own ? h('div', null, h('dt', null, 'Moral'), h('dd', null, moraleWord(p.morale))) : null,
          p.until ? h('div', null, h('dt', null, 'Sözleşme'), h('dd', { class: fmt.diff(sel.date(), p.until) < 200 ? 'neg' : fmt.diff(sel.date(), p.until) < 400 ? 'warn' : null }, fmt.until(p.until))) : null,
          h('div', null, h('dt', null, 'Kişilik'), h('dd', null, fog && p.kn < 50 ? 'Bilinmiyor' : pers))),
        h('div', { class: 'pl-acts' }, actions), p.stats && (p.stats.apps || p.own) ? seasonStrip(p) : null),
      h('dl', { class: 'pl-kpi' },
        h('div', null, h('dt', null, 'Güç'), h('dd', { class: 'num' }, p.ovrR ? `${p.ovrR[0]}–${p.ovrR[1]}` : p.ovr), fog ? h('small', null, `Bilgi %${p.kn}`) : null),
        h('div', null, h('dt', null, 'Potansiyel'), h('dd', { class: 'num' }, p.pot ?? (p.potR ? `${p.potR[0]}–${p.potR[1]}` : '?')), h('small', null, p.pot != null ? (p.own ? 'Antrenör değerlendirmesi' : 'Gözlemci raporu') : jobless ? 'Kulüpsüzken okunamaz' : 'Gözlemci gerekli')),
        h('div', { class: 'pl-kpi__st' }, h('dt', null, 'Yetenek'), h('dd', null, starRow(p, 'ab', { size: 'l' })), h('small', null, jobless ? 'Genel ölçeğe göre' : 'Kulübüne göre')),
        h('div', { class: 'pl-kpi__st' }, h('dt', null, 'Potansiyel yıldızı'), h('dd', null, starRow(p, 'pot', { size: 'l' })), h('small', null, starsOf(p).sure ? 'Ulaşabileceği seviye' : 'Gözlemci tahmini')),
        h('div', null, h('dt', null, 'Değer'), h('dd', { class: 'num' }, fmt.money(p.value)), h('small', null, `Maaş ${fmt.wage(p.wage)}`)))),
    h('nav', { class: 'pl-tabs', 'aria-label': 'Profil bölümleri' }, [['gen', 'Genel'], ['car', 'Kariyer ve istatistik'], ['con', 'Sözleşme']].map(([k, l]) => h('button', { type: 'button', class: tab === k ? 'is-on' : '', 'aria-pressed': String(tab === k), onclick: () => { ui.tab = k; refresh(); } }, l))),
    tab === 'gen' ? h('div', { class: 'pl-grid' },
      panel('Özellikler', { sub: fog ? (p.kn < 25 ? (jobless ? 'İlk izlenim: geniş tahmini aralıklar. Bir kulübe geçip gözlemci gönderince aralıklar daralır.' : 'İlk izlenim: geniş tahmini aralıklar. Gözlemci gönder, aralıklar daralsın.') : jobless ? 'Çizgili değerler tahmini aralık; bir kulübe geçip gözlem yaptırınca daralır.' : 'Çizgili değerler tahmini aralık; gözlem arttıkça daralır.') : `Kalın ve işaretli olanlar ${POS[p.pos[0]]?.[1].toLocaleLowerCase('tr')} için kritik`, cls: 'pl-attrs' },
        attrSummary(p, shownGroups),
        h('div', { class: 'pl-acols' }, shownGroups.map((g) => attrColumn(g, p, key))),
        h('div', { class: 'pa-leg' }, [[5, '17–20'], [4, '14–16'], [3, '10–13'], [2, '6–9'], [1, '1–5']].map(([b, l]) => h('span', null, h('i', { class: `pa-l${b}` }), l)), h('span', null, h('i', { class: 'pa-lr' }), 'Tahmini aralık'), h('span', null, h('i', { class: 'pa-lk' }), 'Mevki için kritik'))),
      h('div', { class: 'pl-side' }, reportCard(p), playerProgressPanel(p),
        p.own ? null : scoutPanel(p),
        panel('Mevki', { sub: 'Doğal ve oynayabildiği; yıldızlar o mevkideki en iyi rol uyumu' }, positionMap(p.pos, { stars: posStars(p) })),
        panel('Rol uyumu', {}, h('ul', { class: 'pl-roles' }, roleFit(p).map(({ r, v }) => { const pct = Math.round(Math.max(0, Math.min(100, (v - 6) / 12 * 100))); return h('li', null, h('span', null, r.name), meter10(pct, { tone: 'acc', label: r.name }), h('b', { class: 'num' }, pct)); }))),
        roleFamPanel(p),
        panel('Kişilik', {}, fog && p.kn < 50 ? h('p', { class: 'mu t-s' }, 'Kişiliği öğrenmek için oyuncuyu bir süre izlemek gerekiyor.') : h('p', { class: 't-prose pl-pers' }, h('b', null, `${pers}. `), PERS_TXT[pers] || '')),
        p.own ? panel('Durum', {}, h('div', { class: 'pl-cond' }, h('span', null, 'Kondisyon'), meter10(p.cond, { tone: p.cond < 75 ? 'warn' : '' }), h('b', { class: 'num' }, `%${p.cond}`), h('span', null, 'Maç formu'), meter10(p.sharp), h('b', { class: 'num' }, `%${p.sharp}`), h('span', null, 'Moral'), meter10(p.morale, { tone: p.morale < 40 ? 'neg' : 'acc' }), h('b', null, moraleWord(p.morale)), h('span', null, 'Gelişim'), h('span', { class: 'pl-cond__dev' }, devBar(p)), h('b', { class: 'num' }, p.pot != null ? `${p.ovr} → ${p.pot}` : p.ovr))) : null))
      : tab === 'car' ? h('div', { class: 'k-grid2' },
        panel(`${sel.season()}/${String(sel.season() + 1).slice(2)} sezonu`, {}, h('dl', { class: 'pl-stats' }, [['Maç', stats.apps], ['Gol', stats.g], ['Asist', stats.a], ['Dakika', fmt.int(stats.min)], ['Ortalama', stats.apps ? fmt.dec(stats.avgR, 2) : '–'], ['Maçın oyuncusu', stats.pom || 0], ['Sarı kart', stats.yc], ['Kırmızı kart', stats.rc]].map(([l, v]) => h('div', null, h('dt', null, l), h('dd', { class: 'num' }, v))))),
        panel('Son maçlar', {}, (Array.isArray(p.p.form) ? p.p.form : []).length ? h('ol', { class: 'pl-form' }, p.p.form.map((r) => h('li', null, h('i', { style: { height: `${Math.max(8, (r - 4) / 6 * 100)}%` }, class: r >= 7.5 ? 'is-hi' : r < 6 ? 'is-lo' : '' }), h('span', { class: 'num' }, fmt.dec(r, 1)))))
          : empty('chart', 'Bu sezon maç yok', 'Oynadıkça maç puanları burada görünür.')),
        panel('Kariyer', { cls: 'k-span2' }, (p.p.history || []).length ? h('ul', { class: 'pl-hist' }, p.p.history.map((x) => h('li', null, h('b', null, x.season), h('span', null, x.club), h('span', { class: 'num' }, `${x.apps} maç, ${x.g} gol`))))
          : h('p', { class: 'mu t-s' }, p.club ? `${p.club.name} formasıyla oynadığı maçlar bu sezondan itibaren kaydediliyor.` : 'Kariyer kaydı yok.')))
        : h('div', { class: 'k-grid2' },
          panel('Sözleşme', {}, facts([['Kulüp', p.club?.name || 'Serbest'], ['Bitiş', fmt.until(p.until)], ['Haftalık maaş', fmt.wage(p.wage)], ['Statü', { star: 'Yıldız', first: 'Düzenli ilk 11', rotation: 'Rotasyon', backup: 'Yedek', youth: 'Genç' }[p.role] || '–'], ['Serbest kalma bedeli', p.release ? fmt.money(p.release) : 'Yok'], ['Piyasa değeri', fmt.money(p.value)]])),
          p.own ? panel('Sözleşmeyi yenile', {}, h('p', { class: 't-s mu' }, fmt.diff(sel.date(), p.until) < 400 ? 'Sözleşmesinin bitmesine bir yıldan az kaldı. Bitmeden altı ay önce başka kulüplerle konuşabilir.' : 'Sözleşmesi uzun süre devam ediyor. Erken yenileme maaş beklentisini artırabilir.'),
            btn('Görüşmeye başla', { kind: 'sec', icon: 'doc', onClick: () => openBid(p.id, { renew: true }) }))
            : panel('Transfer durumu', {}, h('p', { class: 't-s' }, p.listed ? 'Kulübü bu oyuncuyu satışa çıkardı; istenen bedel daha düşük.' : `Kulübü satmaya istekli değil. İstenen bedel yaklaşık ${fmt.money(act.askingPrice(p.id))}.`), jobless ? h('p', { class: 'mu t-s' }, 'Bir kulübe imza attığında teklif yapabilir, gözlemci gönderebilirsin.') : btn('Teklif yap', { kind: 'pri', icon: 'euro', onClick: () => openBid(p.id) }))));
}

/**
 * One-to-one talk: pick a topic (the nine of the career script, with hints where they fit the player's situation),
 * then one of the manager's lines for it; the player's reply depends on his personality, the result moves morale.
 */
export function openTalk(p) {
  const st = { topic: null };
  const body = h('div', { class: 'pt' });
  const head = () => h('div', { class: 'pt-who' }, face(p, p.club, 48), h('div', null, h('b', null, p.name), h('small', { class: 'mu' }, `${moraleWord(p.morale)}${p.wantsAway ? ' · ayrılmak istiyor' : ''}`)),
    meter10(p.morale, { tone: p.morale < 40 ? 'neg' : 'acc', label: 'Moral' }));
  const topics = () => {
    const list = sel.talkTopics ? sel.talkTopics(p.id) : [];
    const blocked = list.find((t) => !t.ok && /görüştünüz/.test(t.why || ''));
    body.replaceChildren(head(), h('p', { class: 'k-sh__p' }, blocked ? blocked.why : 'Ne hakkında konuşmak istersin?'),
      h('div', { class: 'tt-opts pt-topics' }, list.map((t) => h('button', { type: 'button', class: ['tt-opt', t.hint && 'is-hint'], disabled: !t.ok, 'data-topic': t.k, title: t.ok ? null : t.why, onclick: () => { st.topic = t; options(); } },
        h('span', { class: 'tt-opt__n' }, t.n), h('span', { class: 'tt-opt__t' }, t.ok ? t.d : t.why), t.hint && t.ok ? tag(t.hint, 'warn') : null))));
  };
  const options = () => {
    const opts = sel.talkOptions ? sel.talkOptions(p.id, st.topic.k) : [];
    body.replaceChildren(head(),
      h('div', { class: 'pt-bar' }, btn('Konular', { kind: 'ghost', size: 's', icon: 'left', onClick: topics }), h('b', null, st.topic.n)),
      opts.length ? h('div', { class: 'pt-opts' }, opts.map((o) => h('button', { type: 'button', class: 'pt-opt', 'data-opt': o.k, onclick: () => say(o) },
        h('span', { class: 'pt-opt__h' }, h('b', null, o.n), o.tone ? tag(o.tone, 'mu') : null, o.promise ? tag('Söz verirsin', 'warn') : null),
        h('q', { class: 'pt-opt__q' }, o.t))))
        : h('p', { class: 'mu' }, 'Bu konuda söyleyebileceğin bir şey kalmadı. Açık bir sözün varsa önce onu tutman gerekiyor.'));
  };
  const say = (o) => {
    const r = act.talkPlayer(p.id, st.topic.k, o.k) || { ok: false, msg: 'Görüşme yapılamadı.' };
    if (!r.ok) { toast(r.msg || 'Görüşme yapılamadı', { tone: 'neg' }); topics(); return; }
    const tone = r.v > 2 ? 'pos' : r.v < -2 ? 'neg' : 'neu';
    const d = r.morale ? r.morale.d : 0;
    body.replaceChildren(...[head(),
      h('div', { class: 'pt-chat', 'aria-live': 'polite' },
        h('div', { class: 'pt-msg pt-msg--me' }, h('small', null, 'Sen'), h('p', null, r.said || o.t)),
        h('div', { class: `pt-msg pt-msg--pl is-${tone}` }, h('small', null, p.name), h('p', null, r.reply || '…'))),
      h('div', { class: `pt-res is-${tone}` }, h('b', null, r.label || (tone === 'pos' ? 'Olumlu karşıladı' : tone === 'neg' ? 'Hoşuna gitmedi' : 'Tepkisiz kaldı')),
        h('span', { class: 'num' }, `Moral ${d > 0 ? '+' : ''}${d}`), r.morale ? h('small', { class: 'mu' }, `${moraleWord(r.morale.before)} → ${moraleWord(r.morale.after)}`) : null),
      r.promise ? h('p', { class: 'pt-note' }, icon('alertTri', { size: 16 }), `Söz verdin: ${r.promise.n || 'söz'}${r.promise.until ? `, son tarih ${fmt.dm(r.promise.until)}` : ''}. Tutmazsan güveni sarsılır.`) : null,
      r.roleName ? h('p', { class: 'pt-note' }, icon('check', { size: 16 }), `Takımdaki rolü artık: ${r.roleName}.`) : null,
      h('div', { class: 'k-sh__f' }, r.next === 'renew' && p.own ? btn('Sözleşme görüşmesini aç', { kind: 'sec', icon: 'doc', onClick: () => { sh.close(); openBid(p.id, { renew: true }); } }) : null,
        btn('Tamam', { kind: 'pri', onClick: () => { sh.close(); refresh(); } }))].filter(Boolean));
  };
  topics();
  const sh = sheet({ title: `${p.name} ile birebir`, size: 'm' }, body);
  return sh;
}

/** National team line in the profile header: caps and goals, "in the squad" when called up; links to the nation. */
function intlMeta(p) {
  const x = sel.playerIntl ? sel.playerIntl(p.id) : null;
  if (!x || (!x.caps && !x.inSquad)) return null;
  return h('div', null, h('dt', null, 'Milli takım'), h('dd', null, h('a', { href: `#/maclar/milli/${x.code}`, class: 'pl-intl' }, `${x.caps} maç, ${x.goals} gol`), x.inSquad ? h('span', { class: 'pl-intl__in' }, ' · kadroda') : null));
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

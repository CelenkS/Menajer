// Kariyer: the manager's profile (reputation, licence, contract, career path) and open jobs with honest chances.
import { h, icon, btn, panel, crest, face, empty, tag, bar, facts, clubName } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { flag, hasFlag } from '../ds/flags.js';
import { tl, tx } from '../../i18n/i18n.js';
import { boardTrend, STAFF_TR } from './club.js';
import { toast } from '../ds/overlay.js';
import { fmt, ageOf, styleOf, expText, clubShort } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { jobMarketScreen } from './jobs.js';

/** Screen state kept for the session. */
const ui = { peersAll: false };
const LIC_TR = { none: 'Lisans yok', c: 'C lisansı', b: 'B lisansı', a: 'A lisansı', A: 'A lisansı', pro: 'Pro lisans', PRO: 'Pro lisans' };
const PAST_TR = { none: 'Oyunculuk geçmişi yok', amat: 'Amatör', semi: 'Yarı profesyonel', pro: 'Profesyonel', intl: 'Milli oyuncu' };
const repWord = (r) => (r >= 85 ? 'Dünya çapında' : r >= 70 ? 'Kıtada tanınan' : r >= 55 ? 'Ülkede saygın' : r >= 40 ? 'Bölgesel' : 'Yeni yüz');

// ------------------------------------------------------------------ Menajer profili
const REP_TIERS = [[0, 'Yeni yüz'], [40, 'Bölgesel'], [55, 'Ülkede saygın'], [70, 'Kıtada tanınan'], [85, 'Dünya çapında']];
/** Coaching attributes (person.sat, 1–20) in three groups; the role that covers a weak area. */
const SAT_GROUPS = [['Antrenörlük', ['attacking', 'defending', 'technical', 'tactical', 'mental', 'fitness', 'goalkeeping', 'setPieces']],
  ['Yönetim', ['motivation', 'manMgmt', 'discipline', 'determination', 'adaptability', 'youth']],
  ['Bilgi', ['judgingAbility', 'judgingPotential', 'negotiation', 'analysis', 'physio', 'sportsScience']]];
const COVER = { goalkeeping: 'Kaleci antrenörü', setPieces: 'Duran top antrenörü', fitness: 'Kondisyoner', sportsScience: 'Kondisyoner', physio: 'Fizyoterapist', analysis: 'Performans analisti',
  judgingAbility: 'Gözlemci', judgingPotential: 'Gözlemci', negotiation: 'Sportif direktör', youth: 'Altyapı sorumlusu', tactical: 'Yardımcı antrenör', technical: 'Antrenör', attacking: 'Antrenör', defending: 'Antrenör' };
const LEFT_TR = { sacked: 'Görevden alındı', resigned: 'İstifa etti', expired: 'Sözleşme bitti', poached: 'Başka kulübe geçti', left: 'Ayrıldı' };
const satTone = (v) => (v >= 15 ? 'is-hi' : v >= 11 ? 'is-md' : v >= 7 ? 'is-lo' : 'is-bad');

/** Played matches of a club this season (newest last) as {f, gf, ga, r, comp}. */
function seasonRecord(clubId) {
  const fs = (sel.fixtures?.({ clubId, played: true }) || []).filter((f) => f.result).sort((a, b) => (a.date < b.date ? -1 : 1));
  return fs.map((f) => { const home = f.home === clubId; const gf = home ? f.result[0] : f.result[1]; const ga = home ? f.result[1] : f.result[0];
    const pens = f.res?.pens; let r = gf > ga ? 'W' : gf < ga ? 'L' : 'D';
    if (r === 'D' && Array.isArray(pens)) r = (home ? pens[0] > pens[1] : pens[1] > pens[0]) ? 'W' : 'L';
    return { f, gf, ga, r, opp: home ? f.away : f.home, home, comp: sel.comp(f.compId) }; });
}
function recordPanel(club, p) {
  const rec = club ? seasonRecord(club.id) : [];
  const n = rec.length; const w = rec.filter((x) => x.r === 'W').length, d = rec.filter((x) => x.r === 'D').length, l = n - w - d;
  const gf = rec.reduce((a, x) => a + x.gf, 0), ga = rec.reduce((a, x) => a + x.ga, 0);
  const lg = rec.filter((x) => x.comp?.kind === 'league'); const lgPts = lg.reduce((a, x) => a + (x.r === 'W' ? 3 : x.r === 'D' ? 1 : 0), 0);
  const a = p.achievements || {};
  const career = h('dl', { class: 'cr5-ach' }, [['Sezon', a.seasons || 0], ['Şampiyonluk', a.titles || 0], ['Kupa', a.cups || 0], ['Yükselme', a.promotions || 0]].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v))));
  if (!n) return panel('Maç karnesi', { sub: club ? 'Bu sezon' : 'Kariyer' }, h('p', { class: 't-s mu' }, club ? 'İlk resmi maçtan sonra galibiyet oranı, puan ortalaması ve son sonuçlar burada.' : 'Bir kulüpte göreve başladığında maç karnen burada tutulur.'), career);
  const last = rec.slice(-8);
  return panel('Maç karnesi', { sub: tl('Bu sezon, {n} resmi maç', 'This season, {n} competitive matches', { n }), action: h('a', { class: 'k-link', href: '#/maclar' }, 'Fikstür', icon('right', { size: 14 })) },
    h('div', { class: 'cr5-wdl', role: 'img', 'aria-label': tl('{w} galibiyet, {d} beraberlik, {l} yenilgi', '{w} won, {d} drawn, {l} lost', { w, d, l }) },
      h('i', { class: 'is-W', style: { 'flex-grow': w } }), h('i', { class: 'is-D', style: { 'flex-grow': d } }), h('i', { class: 'is-L', style: { 'flex-grow': l } })),
    h('dl', { class: 'cr5-rec' }, [['G', w], ['B', d], ['M', l], ['Gal. %', `%${Math.round(w / n * 100)}`], ['Gol', `${gf}–${ga}`], ['Puan ort.', lg.length ? fmt.dec(lgPts / lg.length, 2) : '–']]
      .map(([k, v]) => h('div', null, h('dt', null, k), h('dd', { class: 'num' }, v)))),
    h('ul', { class: 'cr5-last', 'aria-label': 'Son sonuçlar' }, last.map((x) => { const o = sel.club(x.opp);
      return h('li', null, h('a', { href: `#/mac/${x.f.id}/sonuc`, 'data-tip': `${o?.name || ''} · ${x.comp?.name || ''} · ${fmt.dm(x.f.date)}` },
        h('i', { class: ['gx-fcd', `is-${x.r}`] }, x.r === 'W' ? 'G' : x.r === 'D' ? 'B' : 'M'), h('b', { class: 'num' }, `${x.gf}-${x.ga}`), h('small', null, o ? clubShort(o) : ''))); })),
    career);
}
/** English ordinal: 1st, 2nd, 3rd, 11th. */
const enOrd = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
function boardPanel(club) {
  const bv = sel.boardView?.(); if (!club || !bv) return null;
  const c = Math.round(bv.confidence); const margin = c - bv.threshold;
  const col = margin < 8 ? 'var(--neg)' : margin < 20 ? 'var(--warn)' : 'var(--good)';
  const exp = club.board?.expectation; const comp = sel.me().comp;
  const t = comp ? sel.table(comp.id) : []; const my = t.find((r) => r.clubId === club.id); const started = t.some((r) => r.p > 0);
  const pos = started && my ? my.pos || t.indexOf(my) + 1 : null;
  const st = exp?.pos && pos ? (pos <= exp.pos ? ['Hedefte', 'ok'] : pos <= exp.pos + 3 ? ['Sınırda', 'md'] : ['Hedefin gerisinde', 'hi']) : null;
  return panel('Yönetim karşısında', { sub: bv.patienceText, action: h('a', { class: 'k-link', href: '#/kulup' }, 'Kulüp', icon('right', { size: 14 })) },
    h('div', { class: 'cr5-bd' },
      h('span', { class: 'gx-ring cr5-bd__r', style: { '--v': c, '--c': col }, role: 'img', 'aria-label': tl('Yönetim güveni %{c}', 'Board confidence {c}%', { c }) }, h('b', null, c), h('small', null, 'güven')),
      h('dl', { class: 'cr5-bd__f' },
        h('div', null, h('dt', null, 'Kovulma sınırı'), h('dd', null, `%${bv.threshold}`, h('small', { class: margin < 10 ? 'neg' : 'mu' }, tl(' · {n} puan üstünde', ' · {n} points above', { n: Math.max(0, margin) })))),
        h('div', null, h('dt', null, 'Sezon hedefi'), h('dd', null, expText(exp), st ? h('span', { class: ['gx-due', `gx-due--${st[1]}`] }, st[0]) : null)),
        pos ? h('div', null, h('dt', null, 'Ligde'), h('dd', null, tl('{p}. sıra (hedef {e}.)', '{p} (target {e})', { p: enOrd(pos), e: exp?.pos ? enOrd(exp.pos) : '–' }))) : null)),
    boardTrend());
}
function repPanel(p, rep) {
  const i = REP_TIERS.reduce((k, t, j) => (rep >= t[0] ? j : k), 0); const next = REP_TIERS[i + 1];
  const lics = sel.licences?.() || []; const lk = p.licence ?? p.bg?.badge ?? p.lic; const li = lics.findIndex((l) => l.k === lk);
  const lic = li >= 0 ? lics[li] : null; const nextLic = li >= 0 ? lics[li + 1] : null;
  return panel('Ün ve belge', { sub: REP_TIERS[i][1] },
    h('div', { class: 'cr5-rep' }, h('b', { class: 'num' }, rep),
      h('div', { class: 'cr5-rep__lad', role: 'img', 'aria-label': tl('Ün {r} / 100', 'Reputation {r} / 100', { r: rep }) },
        h('span', { class: 'cr5-rep__bar' }, h('i', { style: { width: `${rep}%` } }), REP_TIERS.slice(1).map((t) => h('em', { style: { left: `${t[0]}%` } }))),
        h('span', { class: 'cr5-rep__lb' }, REP_TIERS.map((t, j) => h('small', { class: j === i ? 'is-on' : '', style: { left: `${t[0]}%` } }, t[1]))))),
    h('p', { class: 't-s mu' }, next ? tl('{t} düzeyine {n} puan var. Ün kupalar, beklentiyi aşan sezonlar ve güçlü rakiplere karşı galibiyetlerle artar.', '{n} points to {t}. Reputation grows with trophies, seasons above expectation and wins over stronger sides.', { t: tx(next[1]), n: Math.ceil(next[0] - rep) }) : 'En üst ün düzeyindesin.'),
    lic ? h('div', { class: 'cr5-lic' },
      h('ol', null, lics.map((l, j) => h('li', { class: [j < li && 'is-done', j === li && 'is-on'], 'data-tip': l.maxClubRep > 100 ? 'Her kulübü çalıştırabilir' : tl('Kulüp ünü {n} ve altı', 'Clubs up to reputation {n}', { n: l.maxClubRep }) }, h('i'), h('small', null, l.k === 'none' ? '–' : l.k.toUpperCase())))),
      h('p', { class: 't-s' }, h('b', null, lic.n), ' · ', lic.maxClubRep > 100 ? 'her düzeydeki kulübü çalıştırabilirsin.' : tl('ünü {n} ve altındaki kulüpleri çalıştırabilirsin.', 'you can manage clubs up to reputation {n}.', { n: lic.maxClubRep }),
        nextLic ? h('span', { class: 'mu' }, tl(' Sonraki belge ({n}) görevde geçen her iki sezonda bir gelir.', ' The next badge ({n}) comes every two seasons in work.', { n: nextLic.n })) : null)) : null);
}
function satPanel(p) {
  const s = p.sat || {}; const keys = SAT_GROUPS.flatMap((g) => g[1]).filter((k) => s[k] != null);
  if (!keys.length) return null;
  const sorted = keys.slice().sort((a, b) => s[b] - s[a]);
  const top = sorted.slice(0, 3), low = sorted.slice(-3).reverse();
  const staffRoles = new Set((sel.staff?.() || []).map((x) => x.role));
  const ROLE_K = { 'Kaleci antrenörü': 'gkcoach', 'Duran top antrenörü': 'setpiece', Kondisyoner: 'fitness', Fizyoterapist: 'physio', 'Performans analisti': 'analyst', Gözlemci: 'scout', 'Sportif direktör': 'dof', 'Altyapı sorumlusu': 'youthcoach', 'Yardımcı antrenör': 'assistant', Antrenör: 'coach' };
  const tip = low.map((k) => COVER[k]).find((r) => r && !staffRoles.has(ROLE_K[r]));
  return panel('Nitelikler', { sub: 'Teknik direktör olarak güçlü ve zayıf yanların (1–20)', cls: 'cr5-satp' },
    h('div', { class: 'cr5-sat' }, SAT_GROUPS.map(([g, ks]) => h('section', null, h('h4', null, g),
      h('ul', null, ks.filter((k) => s[k] != null).map((k) => h('li', { class: [top.includes(k) && 'is-top', low.includes(k) && 'is-low'] }, h('span', null, STAFF_TR[k] || k),
        h('i', { 'aria-hidden': 'true' }, h('em', { class: satTone(s[k]), style: { width: `${s[k] * 5}%` } })), h('b', { class: ['num', satTone(s[k])] }, s[k]))))))),
    h('div', { class: 'cr5-sum' },
      h('p', null, h('small', null, 'Güçlü'), top.map((k) => h('span', { class: 'gx-chip' }, STAFF_TR[k] || k))),
      h('p', null, h('small', null, 'Zayıf'), low.map((k) => h('span', { class: 'gx-chip' }, STAFF_TR[k] || k))),
      tip && sel.me().club ? h('p', { class: 't-s mu' }, tl('Zayıf alanını ekiple kapat: kadroda {r} yok.', 'Cover your weak area with staff: there is no {r} on the team.', { r: tip.toLocaleLowerCase('tr') }), ' ', h('a', { class: 'k-link', href: '#/ekip' }, 'Teknik ekip', icon('right', { size: 14 }))) : null));
}
function contractPanel(p, club) {
  if (!club || !p.contract) return panel('Sözleşme', null, empty('briefcase', 'Sözleşmen yok', 'İş ilanlarına başvurabilir ya da kulüplerin teklifini bekleyebilirsin.', btn('İş piyasası', { kind: 'sec', href: '#/kariyer/isler' })));
  const left = Math.max(0, Math.round(fmt.diff(sel.date(), p.contract.until) / 30.4));
  const peers = sel.managers?.({ compId: club.compId }) || [];
  const wr = peers.filter((r) => r.wage != null).sort((a, b) => b.wage - a.wage); const wi = wr.findIndex((r) => r.human || r.pid === p.id);
  return panel('Sözleşme', { sub: club.name },
    facts([['Haftalık maaş', fmt.wage(p.contract.wage)], ['Bitiş', fmt.until(p.contract.until)], ['Kalan', tl('{n} ay', '{n} months', { n: left })],
      wi >= 0 && wr.length > 1 ? ['Ligde maaş sırası', tl('{i}. / {n} hoca', '{i} of {n} coaches', { i: wi + 1, n: wr.length })] : null,
      ['Oyun anlayışı', styleOf(p) || 'Belirlenmedi'], ['Oyunculuk geçmişi', PAST_TR[p.bg?.playedAt ?? p.past] || p.bg?.playedAt || '–']]),
    left <= 6 ? h('p', { class: 't-s cr5-warn' }, icon('alert', { size: 14 }), 'Sözleşmenin bitmesine az kaldı; yönetim sezon sonunda kararını verir.') : null);
}
function pathPanel(p, club) {
  const hist = (p.history || []).slice().reverse();
  if (!hist.length && !club) return panel('Kariyer yolu', null, empty('briefcase', 'Kariyer yeni başlıyor', 'Çalıştığın kulüpler, görev süren ve ayrılış nedenin burada sıralanır.'));
  const yr = (d) => (d ? String(d).slice(0, 4) : '');
  return panel('Kariyer yolu', { flush: true, sub: tl('{n} kulüp', '{n} clubs', { n: hist.length + (club ? 1 : 0) }) }, h('ol', { class: 'cr-path cr5-path' },
    club ? h('li', { class: 'is-now' }, crest(club, 32), h('div', null, h('b', null, clubName(club)), h('small', null, tl('{s} sezonundan bu yana · {c}', 'Since {s} · {c}', { s: sel.seasonLabel ? sel.seasonLabel() : sel.season(), c: sel.comp(club.compId)?.name || '' })))) : null,
    hist.filter((x) => !club || x.clubId !== club.id || x.to).map((x) => { const c = sel.club(x.clubId);
      return h('li', null, c ? crest(c, 32) : icon('club'), h('div', null, h('b', null, c ? h('a', { href: `#/kulupler/${c.id}` }, c.name) : 'Kulüp'),
        h('small', null, [x.from || x.to ? `${yr(x.from) || '?'}–${yr(x.to) || ''}` : x.season && `${x.season}/${String(x.season + 1).slice(2)}`, LEFT_TR[x.left] || x.left, x.role, x.note].filter(Boolean).join(' · ')))); })));
}
/** The coaches of our league: reputation, board confidence against the sack line; we are highlighted. */
function peersPanel(p, club) {
  const rows = club ? sel.managers?.({ compId: club.compId }) || [] : [];
  if (rows.length < 2) return null;
  const byRep = rows.slice().sort((a, b) => b.rep - a.rep); const ri = byRep.findIndex((r) => r.human || r.pid === p.id);
  // short list: the three best known, the coaches whose seat is shakiest, and us
  const hot = rows.filter((r) => !r.human && (r.ultimatum || r.margin < 15)).slice(0, 3);
  const pick = new Set([...byRep.slice(0, 3), ...hot, ...byRep.filter((r) => r.human || r.pid === p.id)]);
  const shortList = byRep.filter((r) => pick.has(r));
  const cols = [
    { k: 'club', l: 'Kulüp', sort: (r) => r.club, cell: (r) => h('span', { class: 'cr5-pc' }, crest(sel.club(r.clubId), 22), h('a', { href: r.human ? '#/kulup' : `#/kulupler/${r.clubId}`, class: 'ell' }, r.club)) },
    { k: 'name', l: 'Teknik direktör', sort: (r) => r.name, cell: (r) => h('span', { class: 'ell' }, r.name) },
    { k: 'rep', l: 'Ün', num: true, sort: (r) => r.rep, cell: (r) => h('b', { class: 'num' }, r.rep) },
    { k: 'conf', l: 'Güven', num: true, phone: false, sort: (r) => r.margin, cell: (r) => h('span', { class: ['cr5-cf', r.ultimatum ? 'is-ult' : r.margin < 10 ? 'is-hot' : r.margin < 20 ? 'is-warm' : ''], 'data-tip': tl('Kovulma sınırı %{t}', 'Sack line {t}%', { t: r.threshold }) }, h('i', { style: { width: `${r.conf}%` } }), h('b', { class: 'num' }, `%${r.conf}`)) },
    { k: 'st', l: '', phone: false, cell: (r) => (r.ultimatum ? tag('Ültimatom', 'neg') : r.margin < 10 ? tag('Koltuk sallantıda', 'warn') : null) },
  ];
  return panel('Ligdeki meslektaşların', { flush: true, cls: 'cr5-peers', sub: ri >= 0 ? tl('Ünde {i}. sıradasın ({n} hoca)', 'You rank {i} of {n} by reputation', { i: ri + 1, n: rows.length }) : null,
    action: h('a', { class: 'k-link', href: '#/kariyer/isler' }, 'İş piyasası', icon('right', { size: 14 })) },
    table({ id: 'mgr-peers', cols, rows: ui.peersAll ? byRep : shortList, rowKey: (r) => r.clubId, rowClass: (r) => (r.human ? 'is-own' : '') }),
    byRep.length > shortList.length ? h('div', { class: 'cr5-more' }, btn(ui.peersAll ? 'Kısa liste' : tl('Tüm hocalar ({n})', 'All coaches ({n})', { n: byRep.length }), { kind: 'ghost', size: 's', onClick: () => { ui.peersAll = !ui.peersAll; refresh(); } })) : null);
}

function profile() {
  const { person: p, club } = sel.me();
  const rep = Math.round(p.rep ?? 30);
  const lic = p.licence ?? p.bg?.badge ?? p.lic;
  const a = p.achievements || {};
  const achN = Array.isArray(p.achievements) ? p.achievements.filter((x) => x.kind === 'trophy' || x.trophy).length : (a.titles || 0) + (a.cups || 0);
  const rec = club ? seasonRecord(club.id) : []; const wins = rec.filter((x) => x.r === 'W').length;
  const P = (o, el) => { if (el) el.style.order = String(o); return el; };
  return h('div', { class: 'cr5' },
    h('section', { class: 'cl-hero' }, face(p.id, club, 104, p.ext?.look || p.look || {}),
      h('div', { class: 'cl-hero__t' }, h('h1', { class: 't-d1' }, p.name),
        h('p', null, hasFlag(p.nat) ? flag(p.nat, 16) : null, ' ', [club ? tl('{c} teknik direktörü', '{c} head coach', { c: club.name }) : 'Şu an boşta', p.born && tl('{n} yaşında', 'aged {n}', { n: ageOf(p.born, sel.date()) })].filter(Boolean).join(', '))),
      h('dl', { class: 'k-kpis' }, [['Ün', String(rep)], ['Lisans', globalThis.MJ_LANG === 'en' ? ({ none: 'None', c: 'C', b: 'B', a: 'A', A: 'A', pro: 'Pro', PRO: 'Pro' }[lic] || lic || '–') : LIC_TR[lic] || lic || '–'] /* EN: the label already says Licence; "Pro licence" does not fit the 390 px tile */, ['Maç', String(rec.length)], ['Galibiyet', rec.length ? `%${Math.round(wins / rec.length * 100)}` : '–'], ['Kupa', String(achN)]]
        .map(([l, v]) => h('div', { class: 'k-kpi' }, h('dt', null, l), h('dd', { class: 'num' }, v))))),
    h('div', { class: 'cl-cols' },
      h('div', { class: 'cl-col' }, P(1, boardPanel(club) || contractPanel(p, club)), P(3, recordPanel(club, p)), P(5, satPanel(p))),
      h('div', { class: 'cl-col' }, P(2, repPanel(p, rep)), club ? P(4, contractPanel(p, club)) : null, P(6, peersPanel(p, club)), P(7, pathPanel(p, club)))));
}

const REASON = { sacked: 'hoca gönderildi', resigned: 'hoca istifa etti', retired: 'hoca emekli oldu', poached: 'hoca başka kulübe geçti', left: 'hoca ayrıldı', expired: 'sözleşme bitti' };

function jobs() {
  const list = sel.jobs();
  const meRep = Math.round(sel.me().person.rep ?? 30);
  return h('div', null,
    h('header', { class: 'k-ph' }, h('div', { class: 'k-ph__t' }, h('div', { class: 'k-ph__tx' }, h('h1', { class: 't-d2' }, 'İş ilanları'), h('p', { class: 'k-ph__sub' }, `Ünün ${meRep}. Şansın, kulübün ünü ve yönetimin beklentisiyle senin geçmişinin karşılaştırmasıdır.`)))),
    panel(null, { flush: true }, list.length ? h('ul', { class: 'jb' }, list.map((v) => {
      const c = v.club && typeof v.club === 'object' ? v.club : sel.club(v.clubId);
      const ck = v.chance && typeof v.chance === 'object' ? v.chance : null;
      const ch = !ck && typeof v.chance === 'number' ? Math.round(v.chance * (v.chance <= 1 ? 100 : 1)) : null;
      const CK = { high: [80, ''], mid: [50, 'warn'], low: [22, 'neg'], none: [4, 'neg'] };
      const applied = v.applied;
      return h('li', null, crest(c, 40),
        h('div', { class: 'jb-t' }, h('a', { href: `#/kulupler/${c.id}` }, h('b', null, c.name)), h('small', null, [sel.comp(c.compId)?.name, `ün ${c.rep}`, v.decideOn && `karar ${fmt.dm(v.decideOn)}`, REASON[v.reason] || null].filter(Boolean).join(', '))),
        ck ? h('div', { class: 'jb-ch' }, h('small', null, 'Şansın'), h('b', null, ck.text), bar((CK[ck.k] || CK.low)[0], { tone: (CK[ck.k] || CK.low)[1], label: `Şans: ${ck.text}` }))
        : ch != null ? h('div', { class: 'jb-ch' }, h('small', null, 'Şansın'), h('b', { class: 'num' }, `%${ch}`), bar(ch, { tone: ch < 20 ? 'neg' : ch < 45 ? 'warn' : '', label: `Şans %${ch}` })) : v.interest ? tag(`İlgi: ${v.interest}`, 'mu') : null,
        applied ? tag('Başvuruldu', 'acc') : btn('Başvur', { kind: 'sec', size: 's', onClick: () => { const r = act.applyJob(c.id); toast(r?.msg || 'Başvurun iletildi', { tone: r && r.ok === false ? 'warn' : '' }); refresh(); } }));
    })) : h('div', { class: 'k-pn__b' }, empty('briefcase', 'Açık pozisyon yok', 'Bir kulüp teknik direktörüyle yollarını ayırdığında ilan burada görünür. Gelen kutun da teklifleri gösterir.'))));
}

register({ id: 'career', path: 'kariyer', section: 'career', title: 'Kariyer', render: profile });
register({ id: 'jobs', path: 'kariyer/isler', section: 'career', title: 'İş piyasası', render: () => (sel.jobMarket ? jobMarketScreen() : jobs()) });

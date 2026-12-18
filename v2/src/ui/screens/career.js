// Kariyer: the manager's profile (reputation, licence, contract, career path) and open jobs with honest chances.
import { h, icon, btn, panel, crest, face, empty, tag, bar, facts, clubName } from '../ds/ui.js';
import { toast } from '../ds/overlay.js';
import { fmt, ageOf, styleOf } from '../ds/football.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { jobMarketScreen } from './jobs.js';

const LIC_TR = { none: 'Lisans yok', c: 'C lisansı', b: 'B lisansı', a: 'A lisansı', A: 'A lisansı', pro: 'Pro lisans', PRO: 'Pro lisans' };
const PAST_TR = { none: 'Oyunculuk geçmişi yok', amat: 'Amatör', semi: 'Yarı profesyonel', pro: 'Profesyonel', intl: 'Milli oyuncu' };
const repWord = (r) => (r >= 85 ? 'Dünya çapında' : r >= 70 ? 'Kıtada tanınan' : r >= 55 ? 'Ülkede saygın' : r >= 40 ? 'Bölgesel' : 'Yeni yüz');

function profile() {
  const { person: p, club } = sel.me();
  const rep = Math.round(p.rep ?? 30);
  const lic = p.licence ?? p.bg?.badge ?? p.lic; const past = p.bg?.playedAt ?? p.past;
  const hist = (p.history || []).slice().reverse();
  const ach = Array.isArray(p.achievements) ? p.achievements : [];
  const achN = Array.isArray(p.achievements) ? ach.filter((a) => a.kind === 'trophy' || a.trophy).length : (p.achievements?.titles || 0) + (p.achievements?.cups || 0);
  return h('div', null,
    h('section', { class: 'cl-hero' }, face(p.id, club, 104, p.ext?.look || p.look || {}),
      h('div', { class: 'cl-hero__t' }, h('h1', { class: 't-d1' }, p.name), h('p', null, [club ? `${club.name} teknik direktörü` : 'Şu an boşta', p.born && `${ageOf(p.born, sel.date())} yaşında`].filter(Boolean).join(', '))),
      h('dl', { class: 'k-kpis' }, [['Ün', String(rep)], ['Lisans', LIC_TR[lic] || lic || '–'], ['Kupa', String(achN)]].map(([l, v]) => h('div', { class: 'k-kpi' }, h('dt', null, l), h('dd', { class: 'num' }, v))))),
    h('div', { class: 'cl-grid' },
      panel('Ün', { sub: repWord(rep) }, h('div', { class: 'cr-rep' }, h('b', { class: 'num' }, rep), bar(rep, { label: `Ün ${rep}` })),
        h('p', { class: 't-s mu' }, 'Ün kupalar, beklentiyi aşan sezonlar ve Avrupa başarısıyla artar; kulüplerin seninle görüşüp görüşmeyeceğini belirler.')),
      panel('Sözleşme', {}, club && p.contract ? facts([['Kulüp', club.name], ['Maaş', fmt.wage(p.contract.wage)], ['Bitiş', fmt.until(p.contract.until)], ['Yönetim güveni', `%${club.board?.confidence ?? '–'}`]])
        : empty('briefcase', 'Sözleşmen yok', 'İş ilanlarına başvurabilir ya da kulüplerin teklifini bekleyebilirsin.', btn('İş piyasası', { kind: 'sec', href: '#/kariyer/isler' }))),
      panel('Teknik direktör', {}, facts([['Oyun anlayışı', styleOf(p) || '–'], ['Oyunculuk geçmişi', PAST_TR[past] || past || '–'], ['Uyruk', p.nat || '–']])),
      panel('Kariyer yolu', { flush: true }, hist.length || club ? h('ol', { class: 'cr-path' },
        club ? h('li', { class: 'is-now' }, crest(club, 28), h('div', null, h('b', null, clubName(club)), h('small', null, `${sel.seasonLabel ? sel.seasonLabel() : sel.season()} sezonundan bu yana`))) : null,
        hist.filter((x) => !club || x.clubId !== club.id || x.season !== sel.season()).map((x) => { const c = sel.club(x.clubId); return h('li', null, c ? crest(c, 28) : icon('club'), h('div', null, h('b', null, c?.name || 'Kulüp'), h('small', null, [x.season && `${x.season}/${String(x.season + 1).slice(2)}`, x.role, x.note].filter(Boolean).join(', ')))); }))
        : h('div', { class: 'k-pn__b' }, empty('briefcase', 'Kariyer yeni başlıyor', 'Çalıştığın kulüpler ve kazandığın kupalar burada sıralanır.')))));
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

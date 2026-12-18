// Out of work ("Boşta başla" or after a sacking): the job-hunt hub on Merkez, the job market list and the offer flow.
// Data: T4 career/jobs.js through the port (sel.unemployed, sel.jobMarket, act.applyJob/withdrawJob/acceptOffer/rejectOffer).
import { h, icon, btn, panel, pageHead, crest, face, tag, empty, toggle, select, field } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { toast, confirmBox } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { flag, hasFlag } from '../ds/flags.js';
import { COUNTRY } from '../mock/names.js';
import { sel, act } from '../port.js';
import { refresh, go } from '../router.js';

/** Market list filters (kept for the session). */
const ui = { reachable: false, country: '' };
const CH_TONE = { high: 'acc', mid: 'warn', low: 'neg', none: 'mu' };
const countryName = (c) => sel.world?.()?.countries?.[c]?.name || COUNTRY[c] || c || '';
const ctry = (c) => h('span', { class: 'jm-ctry' }, hasFlag(c) ? flag(c, 16) : null, h('span', null, countryName(c)));
const clubOf = (r) => sel.club(r.clubId);
const crestOf = (r, size) => { const c = clubOf(r); return c ? h('a', { href: `#/kulupler/${c.id}`, class: 'jm-crest', 'aria-label': `${c.name} kulüp sayfası` }, crest(c, size)) : h('span', { class: 'jm-nocrest' }); };
const clubLink = (r) => r.clubId != null ? h('a', { href: `#/kulupler/${r.clubId}`, class: 'k-link-strong' }, r.name) : r.name;
const tierTag = (t) => tag(`${t || 1}. seviye`, t > 1 ? 'mu' : '');
const res = (r, ok) => { if (r && r.ok === false) { toast(r.msg || 'İşlem yapılamadı', { tone: 'warn' }); return false; } if (ok) toast(ok); return true; };

/** True when the manager has no club and T4's view says he is looking for work. */
export function isJobless() {
  if (sel.me()?.club) return false;
  const u = sel.unemployed?.();
  return !!(u && u.unemployed);
}

// ------------------------------------------------------------------ offer flow
/** Accept a job offer: confirm the terms, sign, land on the new club's Merkez (T1 starts onboarding there). */
export async function acceptOffer(o) {
  const terms = [o.wageText && `Maaş ${o.wageText}`, o.years && `${o.years} yıllık sözleşme`, o.expectation && `Yönetimin beklentisi: ${o.expectation}`].filter(Boolean).join('. ');
  if (!(await confirmBox({ title: `${o.name} teklifini kabul et?`, text: `${terms}${terms ? '. ' : ''}Kabul edince diğer başvuruların geri çekilir.`, ok: 'Kabul et ve imzala' }))) return;
  const r = await act.acceptOffer(o.offerId);
  if (!res(r)) return;
  toast(`${o.name} teknik direktörü oldunuz. Hayırlı olsun!`);
  go('#/merkez'); refresh();
}
export async function rejectOffer(o) {
  if (!(await confirmBox({ title: `${o.name} teklifi reddedilsin mi?`, text: 'Kulüp başka adaylara yönelir. Bu kararı geri alamazsın.', ok: 'Reddet', danger: true }))) return;
  if (res(await act.rejectOffer(o.offerId), 'Teklif reddedildi')) refresh();
}
const apply = (r) => { if (res(act.applyJob(r.clubId), `${r.name} için başvurun iletildi`)) refresh(); };
const withdraw = (r) => { if (res(act.withdrawJob(r.clubId), 'Başvuru geri çekildi')) refresh(); };
/** The offer object for a market row in "offer" status. */
const offerFor = (row) => (sel.unemployed?.()?.offers || []).find((o) => o.offerId === row.offerId || o.clubId === row.clubId);

// ------------------------------------------------------------------ hub
function offerCard(o) {
  const c = clubOf(o);
  return h('article', { class: 'jh-offer' },
    h('header', { class: 'jh-offer__h' }, crestOf(o, 56),
      h('div', { class: 'jh-offer__t' }, h('small', null, o.viaText || 'İş teklifi'), c ? h('a', { href: `#/kulupler/${o.clubId}` }, h('b', null, o.name)) : h('b', null, o.name),
        h('span', { class: 'jh-offer__m' }, o.comp, tierTag(o.tier), ctry(o.country))),
      h('span', { class: ['jh-left', o.daysLeft <= 2 && 'is-soon'] }, h('b', { class: 'num' }, o.daysLeft ?? '–'), h('small', null, 'gün'))),
    h('dl', { class: 'jh-terms' }, [['Maaş', o.wageText], ['Süre', o.years ? `${o.years} yıl` : null], ['Kulüp itibarı', o.repText], ['Beklenti', o.expectation]].filter(([, v]) => v).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
    h('div', { class: 'jh-offer__a' }, btn('Reddet', { kind: 'ghost', onClick: () => rejectOffer(o) }), btn('Kabul et', { kind: 'pri', icon: 'check', onClick: () => acceptOffer(o) })));
}
function appRow(r) {
  return h('li', null, crestOf(r, 32),
    h('div', { class: 'ell' }, h('b', { class: 'ell' }, clubLink(r)), h('small', { class: 'ell' }, [r.comp, r.chance?.text && `şans: ${r.chance.text.toLocaleLowerCase('tr')}`].filter(Boolean).join(', '))),
    h('span', { class: 'jh-dec' }, h('small', null, 'Karar'), h('b', null, `${r.daysLeft} gün`)),
    btn('Geri çek', { kind: 'ghost', size: 's', onClick: () => withdraw(r) }));
}
/** A quiet empty-office drawing for "İş bulunamadı" (original line art). */
function quietArt() {
  const t = document.createElement('template');
  t.innerHTML = '<svg class="jh-art" viewBox="0 0 240 150" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M20 128H220"/><rect x="62" y="70" width="116" height="8" rx="2"/><path d="M74 78V128M166 78V128"/>'
    + '<path d="M96 70V54h48v16"/><path d="M112 54v-6h16v6"/><circle cx="188" cy="40" r="16"/><path d="M188 30v10l7 5"/>'
    + '<path d="M40 128V96h18v32" opacity=".5"/><path d="M34 96h30" opacity=".5"/></g></svg>';
  return t.content.firstChild;
}
function devamNow() { /** @type {HTMLElement|null} */ (document.querySelector('.sh-devam:not([hidden])'))?.click(); }

export function jobHub() {
  const u = sel.unemployed();
  const me = sel.me(); const p = me.person;
  const daysTxt = u.days > 0 ? `${u.days} gündür boşta` : 'Bugün iş aramaya başladın';
  const head = pageHead({ eyebrow: 'İş arıyor', title: p.name, sub: [u.licence?.n, daysTxt, u.sackedFrom?.length ? `son kulüp: ${u.sackedFrom[u.sackedFrom.length - 1]}` : null].filter(Boolean).join(' · '),
    kpis: [{ l: 'İtibar', v: String(u.rep), sub: u.repText }, { l: 'Açık ilan', v: String(u.market?.total ?? 0), sub: `${u.market?.reachable ?? 0} uygun` }, { l: 'Teklif', v: String(u.offers.length) }] });
  const reach = h('p', { class: 'jh-reach' }, icon('info', { size: 16 }), h('span', null, u.reach?.text || ''));
  let stage;
  if (u.state === 'offers') {
    stage = panel(u.offers.length > 1 ? `${u.offers.length} teklif var` : 'Teklif var', { stage: true, sub: u.headline }, h('div', { class: 'jh-offers' }, u.offers.map(offerCard)));
  } else if (u.state === 'waiting') {
    stage = panel('Başvuruların değerlendiriliyor', { stage: true, sub: u.headline, flush: true }, h('ul', { class: 'jh-apps' }, u.applications.map(appRow)),
      h('div', { class: 'jh-foot' }, h('small', { class: 'mu' }, 'Kararlar gelen kutuna düşer. Bu arada başka ilanlara da başvurabilirsin.'), btn('İş piyasası', { kind: 'sec', size: 's', href: '#/kariyer/isler' })));
  } else if (u.state === 'open') {
    const top = (sel.jobMarket({ reachable: true })?.rows || []).filter((r) => r.canApply).slice(0, 4);
    stage = panel('İş piyasası', { stage: true }, h('div', { class: 'jh-open' }, h('b', { class: 'jh-open__n num' }, String(u.market.reachable)),
      h('div', null, h('p', { class: 't-d3' }, `Size uygun ${u.market.reachable} iş ilanı var`), h('p', { class: 'mu' }, 'Başvurduğun kulüpler kararını ilan süresi bitince verir. Ne kadar çok başvuru, o kadar çok şans.'))),
      top.length ? h('ul', { class: 'jh-apps jh-apps--m' }, top.map((r) => h('li', null, crestOf(r, 32),
        h('div', { class: 'ell' }, h('b', { class: 'ell' }, clubLink(r)), h('small', { class: 'ell' }, [r.comp, r.reasonText].filter(Boolean).join(', '))),
        h('span', { class: ['jm-ch', `is-${r.chance.k}`] }, h('i'), r.chance.text),
        btn('Başvur', { kind: 'sec', size: 's', onClick: () => apply(r) })))) : null,
      h('div', { class: 'jh-foot' }, h('small', { class: 'mu' }, 'Tüm ilanlar ülke ve uygunluk filtresiyle iş piyasasında.'), btn('Tüm ilanlar', { kind: 'ghost', size: 's', iconRight: 'next', href: '#/kariyer/isler' })));
  } else {
    const e = u.empty || { title: 'İş bulunamadı', text: '', tips: [] };
    stage = panel(null, { stage: true, cls: 'jh-none' }, h('div', { class: 'jh-none__in' }, quietArt(),
      h('div', null, h('h2', { class: 't-d3' }, e.title), h('p', { class: 't-prose' }, e.text),
        e.tips?.length ? h('ul', { class: 'jh-tips' }, e.tips.map((t) => h('li', null, icon('right', { size: 14 }), t))) : null,
        h('div', { class: 'jh-none__a' }, btn('Devam: günü ilerlet', { kind: 'pri', icon: 'next', onClick: devamNow }), btn('Tüm ilanlar', { kind: 'ghost', href: '#/kariyer/isler' })))));
  }
  const pend = u.applications.filter((r) => r.status !== 'offer');
  const apps = u.state !== 'waiting' && pend.length ? panel('Başvuruların', { flush: true, sub: `${pend.length}` }, h('ul', { class: 'jh-apps' }, pend.map(appRow))) : null;
  const links = panel('Kulislerde adın', { flush: !!u.links.length }, u.links.length
    ? h('ul', { class: 'jh-links' }, u.links.map((l) => h('li', null, crestOf(l, 28), h('div', null, h('b', null, `Adınız ${l.name} ile anılıyor`), h('small', null, [l.kind === 'shortlist' ? 'Kısa listede' : 'Söylenti', l.comp, l.date && fmt.dm(l.date)].filter(Boolean).join(' · '))))))
    : h('p', { class: 'mu t-s' }, 'Henüz adın bir kulüple anılmadı. Başvurular ve iyi bir itibar dedikoduyu başlatır.'));
  const mails = sel.inbox().slice(0, 4);
  const inbox = panel('Gelen kutusu', { flush: true, action: h('a', { class: 'k-link', href: '#/gelen' }, 'Tümü', icon('right', { size: 14 })) },
    mails.length ? h('ul', { class: 'hm-mail' }, mails.map((m) => h('li', { class: m.read ? '' : 'is-new' }, h('a', { href: `#/gelen/${m.id}` },
      h('span', { class: 'hm-mail__dot' }), h('span', { class: 'ell' }, h('small', null, m.from || ''), h('b', { class: 'ell' }, m.subject)), h('span', { class: 't-xs' }, fmt.dm(m.date))))))
      : empty('mail', 'Gelen kutusu boş', 'Teklifler ve kulüp yanıtları burada.'));
  return h('div', { class: 'hm jh' }, head,
    h('div', { class: 'hm-grid' },
      h('div', { class: 'hm-main' }, reach, stage, apps),
      h('div', { class: 'hm-rail' }, links, inbox)));
}

// ------------------------------------------------------------------ job market list
export function jobMarketScreen() {
  const none = { rows: [], total: 0, reachable: 0 };
  const all = sel.jobMarket({}) || none;
  const data = sel.jobMarket({ reachable: ui.reachable || undefined, country: ui.country || undefined }) || none;
  const countries = [...new Set(all.rows.map((r) => r.country))].sort((a, b) => countryName(a).localeCompare(countryName(b), 'tr'));
  const jobless = isJobless();
  const meRep = Math.round(sel.me().person.rep ?? 30);
  const action = (r) => {
    if (r.status === 'offer') { const o = offerFor(r); return o ? btn('Teklifi gör', { kind: 'pri', size: 's', onClick: () => acceptOffer(o) }) : tag('Teklif var', 'acc'); }
    if (r.applied) return btn('Geri çek', { kind: 'ghost', size: 's', onClick: () => withdraw(r) });
    if (r.canApply) return btn('Başvur', { kind: 'sec', size: 's', onClick: () => apply(r) });
    return null;
  };
  const status = (r) => (r.status === 'offer' ? tag('Teklif', 'acc') : r.applied ? tag('Başvuruldu', 'warn') : r.shortlisted ? tag('Kısa liste', '') : null);
  const cols = [
    { k: 'club', l: 'Kulüp', sticky: true, sort: (r) => r.name, cell: (r) => h('span', { class: 'jm-club' }, crestOf(r, 24), h('span', { class: 'ell' }, h('a', { href: `#/kulupler/${r.clubId}` }, r.name), h('small', { class: 'jm-sub' }, [r.comp, `${r.daysLeft} gün`].filter(Boolean).join(' · '), ' · ', h('span', { class: ['jm-ch', `is-${r.chance.k}`] }, r.chance.text)))) },
    { k: 'comp', l: 'Lig', phone: false, sort: (r) => r.tier * 1000 - r.rep, cell: (r) => h('span', { class: 'jm-comp' }, h('span', { class: 'ell' }, r.comp || '–'), tierTag(r.tier)) },
    { k: 'country', l: 'Ülke', phone: false, cls: 'jm-lo', sort: (r) => countryName(r.country), cell: (r) => ctry(r.country) },
    { k: 'rep', l: 'İtibar', num: true, phone: false, sort: (r) => r.rep, cell: (r) => h('span', { class: 'jm-rep', 'data-tip': `Kulüp itibarı ${r.rep}` }, r.repText) },
    { k: 'reason', l: 'Durum', phone: false, cls: 'jm-lo', cell: (r) => h('span', { class: 'jm-why' }, r.reasonText) },
    { k: 'left', l: 'Karar', num: true, phone: false, sort: (r) => r.daysLeft, cell: (r) => h('span', { class: ['num', r.daysLeft <= 3 && 'is-soon'] }, `${r.daysLeft} gün`) },
    { k: 'chance', l: 'Şansınız', phone: false, sort: (r) => ({ high: 3, mid: 2, low: 1, none: 0 }[r.chance.k] ?? 0), cell: (r) => h('span', { class: ['jm-ch', `is-${r.chance.k}`] }, h('i'), r.chance.text) },
    { k: 'st', l: '', cell: (r) => h('span', { class: 'jm-act' }, status(r), action(r)) },
  ];
  const sub = `İtibarın ${meRep}. ${data.total ? `${all.total} açık ilan, ${all.reachable} tanesi sana uygun.` : ''}`;
  return h('div', { class: 'jm' },
    pageHead({ title: 'İş piyasası', sub: jobless ? sub : `${sub} Kendi kulübün listede yok.` }),
    h('div', { class: 'jm-bar' }, toggle('Sadece uygun ilanlar', ui.reachable, (v) => { ui.reachable = v; refresh(); }),
      countries.length > 1 ? field('Ülke', select([{ v: '', l: 'Tüm ülkeler' }, ...countries.map((c) => ({ v: c, l: countryName(c) }))], ui.country, (v) => { ui.country = v; refresh(); }, { label: 'Ülke', width: 220 })) : null),
    panel(null, { flush: true }, data.rows.length
      ? table({ id: 'jobmarket', cols, rows: data.rows, rowKey: (r) => r.clubId, rowClass: (r) => [r.status === 'offer' && 'is-offer', r.chance.k === 'none' && 'is-out'].filter(Boolean).join(' ') })
      : h('div', { class: 'k-pn__b' }, empty('briefcase', ui.reachable || ui.country ? 'Bu filtreye uyan ilan yok' : 'Açık pozisyon yok', ui.reachable || ui.country ? 'Filtreyi gevşet ya da günleri ilerlet; yeni ilanlar haberlere ve gelen kutusuna düşer.' : 'Bir kulüp teknik direktörüyle yollarını ayırdığında ilan burada görünür.'))),
    h('p', { class: 't-s mu jm-note' }, 'Şansın kulübün itibarı, lisansın ve geçmişinle hesaplanır. "İtibarınız yetersiz" ya da "Lisansınız yetersiz" yazan ilanlara başvuramazsın.'));
}

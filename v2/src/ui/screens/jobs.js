// Out of work ("Boşta başla" or after a sacking): the job-hunt hub on Merkez, the job market list and the offer flow.
// Data: T4 career/jobs.js through the port (sel.unemployed, sel.jobMarket, act.applyJob/withdrawJob/acceptOffer/rejectOffer).
import { h, icon, btn, panel, pageHead, crest, face, tag, empty, toggle, select, field, seg } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { toast, confirmBox, sheet } from '../ds/overlay.js';
import { fmt, expText } from '../ds/football.js';
import { flag, hasFlag } from '../ds/flags.js';
import { COUNTRY } from '../mock/names.js';
import { sel, act } from '../port.js';
import { refresh, go } from '../router.js';
import { tl } from '../../i18n/i18n.js';

/** Market list filters (kept for the session). */
const ui = { reachable: false, country: '', tier: 0, q: '', hotTier: 0 };
const CH_TONE = { high: 'acc', mid: 'warn', low: 'neg', none: 'mu' };
const countryName = (c) => sel.world?.()?.countries?.[c]?.name || COUNTRY[c] || c || '';
const ctry = (c) => h('span', { class: 'jm-ctry' }, hasFlag(c) ? flag(c, 16) : null, h('span', null, countryName(c)));
const clubOf = (r) => sel.club(r.clubId);
const crestOf = (r, size) => { const c = clubOf(r); return c ? h('a', { href: `#/kulupler/${c.id}`, class: 'jm-crest', 'aria-label': `${c.name} kulüp sayfası` }, crest(c, size)) : h('span', { class: 'jm-nocrest' }); };
const clubLink = (r) => r.clubId != null ? h('a', { href: `#/kulupler/${r.clubId}`, class: 'k-link-strong' }, r.name) : r.name;
const tierTag = (t) => tag(`${t || 1}. seviye`, t > 1 ? 'mu' : '');
/** Phones scroll the element sideways instead of wrapping it (the smoke check accepts data-hscroll overflow). */
const hscroll = (el) => { el.setAttribute('data-hscroll', ''); return el; };
const eurS = (v) => (v == null ? '–' : v <= 0 ? 'Yok' : fmt.money(v));
/** "5./18": the club's squad strength rank in its league. */
const rankTip = (b) => (b && b.squadRank ? tl('Ligin {r}. güçlü kadrosu ({n} takım)', 'Squad strength {r} of {n} in the league', { r: b.squadRank, n: b.squadOf }) : '');
/** One-line summary of a job ad: what the board wants, the money and how good the squad is. */
const briefLine = (b) => (b ? [b.expectation && tl('Beklenti: {e}', 'Board target: {e}', { e: expText(b.expectation).toLocaleLowerCase(globalThis.MJ_LANG === 'en' ? 'en' : 'tr') }), b.budget != null && tl('bütçe {v}', 'budget {v}', { v: eurS(b.budget) }),
  b.squadRank && tl('kadro gücü {r}./{n}', 'squad strength {r}/{n}', { r: b.squadRank, n: b.squadOf }), b.pos && tl('ligde {p}.', '{p} in league', { p: globalThis.MJ_LANG === 'en' ? enOrd(b.pos) : b.pos })].filter(Boolean).join(', ') : '');
/** Days until the board decides: "bugün" rather than "0 gün". */
const daysTxt = (d) => (d <= 0 ? tl('bugün', 'today') : tl('{d} gün', d === 1 ? '1 day' : '{d} days', { d }));
const enOrd = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const res = (r, ok) => { if (r && r.ok === false) { toast(r.msg || 'İşlem yapılamadı', { tone: 'warn' }); return false; } if (ok) toast(ok); return true; };

/** True when the manager has no club and T4's view says he is looking for work. */
export function isJobless() {
  if (sel.me()?.club) return false;
  const u = sel.unemployed?.();
  return !!(u && u.unemployed);
}

// ------------------------------------------------------------------ offer flow
/** Accept a job offer: a contract talk with the board (wage, years, transfer budget), then sign. */
export function acceptOffer(o0) {
  const id = o0.offerId ?? o0.id;
  const view = () => sel.jobOffer?.(id) || o0;
  let o = view();
  const ask = { wage: o.wage, years: o.years || 2, boost: o.boost || 0 };
  const eur = (v) => (Math.abs(v) < 20000 ? `€${Math.round(v).toLocaleString(globalThis.MJ_LANG === 'en' ? 'en-GB' : 'tr-TR')}` : fmt.money(v));
  const sh = sheet({ title: 'Sözleşme görüşmesi', size: 'l', cls: 'jn' });
  const range = (label, v, min, max, step, show, on) => {
    const out = h('b', { class: 'num' }, show(v));
    const inp = h('input', { type: 'range', min, max, step, value: v, 'aria-label': label, oninput: (e) => { on(+e.target.value); out.textContent = show(+e.target.value); meter(); } });
    return h('label', { class: 'jn-row' }, h('span', { class: 'jn-row__l' }, label), inp, out);
  };
  let meterEl;
  const meter = () => {
    if (!meterEl) return;
    const j = act.judgeJob?.(id, ask); if (!j) return;
    const tone = j.verdict === 'yes' ? 'is-yes' : j.verdict === 'counter' ? 'is-mid' : 'is-no';
    const word = j.verdict === 'yes' ? 'Yönetim bunu kabul eder' : j.verdict === 'counter' ? 'Karşı teklif yapar' : 'Fazla istiyorsun, masadan kalkabilirler';
    meterEl.className = `jn-meter ${tone}`;
    meterEl.replaceChildren(h('span', { class: 'jn-meter__bar' }, h('i', { style: { width: `${Math.min(100, Math.round(j.strain / 1.6 * 100))}%` } })), h('b', null, word));
  };
  const draw = () => {
    o = view(); if (!o || o.status !== 'open') { sh.close(); refresh(); return; }
    const c = sel.club(o.clubId); const room = o.room || { maxWage: o.wage * 1.5, maxBoost: 0.3, minYears: 1, maxYears: 4 };
    const left = Math.max(0, 3 - (o.rounds || 0));
    meterEl = h('div', { class: 'jn-meter' });
    sh.set(
      h('header', { class: 'jn-h' }, c ? crest(c, 64) : null, h('div', null, h('small', null, o.viaText || 'İş teklifi'), h('h3', null, o.name), h('span', { class: 'mu' }, [o.comp, o.expectation && tl('Beklenti: {e}', 'Board target: {e}', { e: expText(o.expectation) })].filter(Boolean).join('. '))),
        h('div', { class: 'jn-h__k' }, h('small', null, 'Transfer bütçesi'), h('b', { class: 'num' }, o.budget != null ? eur(o.budget) : '–'))),
      h('div', { class: 'jn-cols' },
        h('section', { class: 'jn-board' }, h('h4', null, o.final ? 'Yönetimin son teklifi' : o.agreed ? 'Anlaşılan şartlar' : 'Masadaki teklif'),
          h('dl', null, [['Haftalık maaş', `${eur(o.wage)}/hf`], ['Süre', `${o.years} yıl`], ['Ek transfer bütçesi', o.boost ? `+%${Math.round(o.boost * 100)}` : 'Yok']].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
          h('p', { class: 'mu t-s' }, o.agreed ? 'Yönetim bu şartlara evet dedi.' : o.final ? 'Yönetim daha fazla pazarlık yapmayacak.' : `Kalan görüşme hakkı: ${left}. Aşırı istekler yönetimi masadan kaldırabilir.`)),
        h('section', { class: 'jn-ask' }, h('h4', null, 'Senin talebin'),
          o.final || o.agreed ? h('p', { class: 'mu' }, o.agreed ? 'Şartlar kesinleşti; imzalayabilirsin.' : 'Yeni talep iletemezsin; kabul et ya da reddet.') : h('div', { class: 'jn-rows' },
            range('Haftalık maaş', ask.wage, Math.round(o.base?.wage * 0.8 || o.wage * 0.8), Math.round(room.maxWage * 1.35), Math.max(50, Math.round((o.base?.wage || o.wage) / 100) * 5), (v) => `${eur(v)}/hf`, (v) => { ask.wage = v; }),
            range('Süre', ask.years, 1, 5, 1, (v) => `${v} yıl`, (v) => { ask.years = v; }),
            range('Ek transfer bütçesi', Math.round(ask.boost * 100), 0, 50, 5, (v) => (v ? `+%${v}` : 'Yok'), (v) => { ask.boost = v / 100; }),
            meterEl))),
      h('div', { class: 'jn-acts' },
        btn('Vazgeç', { kind: 'ghost', onClick: () => sh.close() }),
        !o.final && !o.agreed ? btn('Talebi ilet', { kind: 'sec', icon: 'swap', onClick: () => { const r = act.negotiateJob(id, { ...ask }); toast(r?.msg || '', { tone: r?.verdict === 'yes' ? '' : r?.verdict === 'walk' ? 'neg' : 'warn' }); if (r?.verdict === 'walk') { sh.close(); refresh(); return; } o = view(); Object.assign(ask, { wage: o.wage, years: o.years, boost: o.boost || 0 }); draw(); } }) : null,
        btn('Şartları kabul et ve imzala', { kind: 'pri', icon: 'check', onClick: async () => { const r = await act.acceptOffer(id); if (!res(r)) return; sh.close(); toast(`${o.name} teknik direktörü oldunuz. Hayırlı olsun!`); go('#/merkez'); refresh(); } })));
    meter();
  };
  draw();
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
    h('dl', { class: 'jh-terms' }, [['Maaş', o.wageText], ['Süre', o.years ? `${o.years} yıl` : null], ['Beklenti', o.expectation ? expText(o.expectation) : null], ['Transfer bütçesi', o.brief?.budget != null ? eurS(o.brief.budget) : null], ['Kadro gücü', o.brief?.squadRank ? `Ligde ${o.brief.squadRank}. (${o.brief.squadOf} takım)` : null], ['Lig sırası', o.brief?.pos ? `${o.brief.pos}. sırada` : null], ['Kulüp itibarı', o.repText]].filter(([, v]) => v).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
    h('div', { class: 'jh-offer__a' }, btn('Reddet', { kind: 'ghost', onClick: () => rejectOffer(o) }), btn('Sözleşmeyi görüş', { kind: 'pri', icon: 'check', onClick: () => acceptOffer(o) })));
}
function appRow(r) {
  return h('li', null, crestOf(r, 32),
    h('div', { class: 'ell' }, h('b', { class: 'ell' }, clubLink(r)), h('small', { class: 'ell' }, [r.comp, briefLine(r.brief), r.chance?.text && `şans: ${r.chance.text.toLocaleLowerCase('tr')}`].filter(Boolean).join(' · '))),
    h('span', { class: 'jh-dec' }, h('small', null, 'Karar'), h('b', null, daysTxt(r.daysLeft))),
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
        h('div', { class: 'ell' }, h('b', { class: 'ell' }, clubLink(r)), h('small', { class: 'ell' }, [r.comp, briefLine(r.brief)].filter(Boolean).join(' · '))),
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
  const data0 = sel.jobMarket({ reachable: ui.reachable || undefined, country: ui.country || undefined }) || none;
  const q = ui.q.trim().toLocaleLowerCase('tr');
  const data = { ...data0, rows: data0.rows.filter((r) => (!ui.tier || (r.tier || 1) === ui.tier) && (!q || `${r.name} ${r.comp || ''}`.toLocaleLowerCase('tr').includes(q))) };
  const tiers = [...new Set(all.rows.map((r) => r.tier || 1))].sort((a, b) => a - b);
  const u = sel.unemployed?.() || null; const apps = all.rows.filter((r) => r.applied).length; const offers = all.rows.filter((r) => r.status === 'offer').length;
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
    { k: 'club', l: 'Kulüp', sticky: true, sort: (r) => r.name, cell: (r) => h('span', { class: 'jm-club' }, crestOf(r, 28), h('span', { class: 'ell' }, h('a', { href: `#/kulupler/${r.clubId}` }, r.name),
      h('small', { class: 'jm-sub ell' }, [r.comp, `${r.tier || 1}. seviye`].filter(Boolean).join(' · '), ' · ', ctry(r.country), h('span', { class: 'jm-lo' }, ` · ${r.reasonText}`)),
      h('small', { class: 'jm-ph' }, [briefLine(r.brief), daysTxt(r.daysLeft)].filter(Boolean).join(' · '), ' · ', h('span', { class: ['jm-ch', `is-${r.chance.k}`] }, r.chance.text)))) },
    { k: 'exp', l: 'Beklenti', phone: false, sort: (r) => r.brief?.expectation || '', cell: (r) => h('span', { class: 'jm-exp' }, r.brief?.expectation ? expText(r.brief.expectation) : '–') },
    { k: 'sq', l: tl('Kadro gücü', 'Squad rank'), num: true, phone: false, sort: (r) => -(r.brief?.squadRank ? r.brief.squadRank / r.brief.squadOf : 1), cell: (r) => (r.brief?.squadRank ? h('span', { class: 'num jm-rk', 'data-tip': rankTip(r.brief) }, `${r.brief.squadRank}.`, h('small', null, ` / ${r.brief.squadOf}`)) : '–') },
    !all.rows.some((r) => r.brief?.pos) ? null : { k: 'pos', l: tl('Ligde', 'League pos.'), num: true, phone: false, cls: 'jm-lo', sort: (r) => -(r.brief?.pos || 99), cell: (r) => h('span', { class: 'num', 'data-tip': r.brief?.pos ? tl('{p} maçta {r}. sırada', '{r} after {p} games', { p: r.brief.played, r: r.brief.pos }) : tl('Lig henüz başlamadı', 'The league has not started') }, r.brief?.pos ? `${r.brief.pos}.` : '–') },
    { k: 'bud', l: 'Bütçe', num: true, phone: false, sort: (r) => r.brief?.budget ?? -1, cell: (r) => h('span', { class: 'num', 'data-tip': r.brief?.wageBudget ? tl('Transfer bütçesi. Haftalık maaş bütçesi {w}', 'Transfer budget. Weekly wage budget {w}', { w: fmt.money(r.brief.wageBudget) }) : tl('Transfer bütçesi', 'Transfer budget') }, eurS(r.brief?.budget)) },
    { k: 'rep', l: 'İtibar', num: true, phone: false, sort: (r) => r.rep, cell: (r) => h('span', { class: 'jm-rep', 'data-tip': tl('Kulüp itibarı {n}', 'Club reputation {n}', { n: r.rep }) }, r.repText) },
    { k: 'left', l: 'Karar', num: true, phone: false, sort: (r) => r.daysLeft, cell: (r) => h('span', { class: ['num', r.daysLeft <= 3 && 'is-soon'] }, daysTxt(r.daysLeft)) },
    { k: 'chance', l: 'Şansınız', phone: false, sort: (r) => ({ high: 3, mid: 2, low: 1, none: 0 }[r.chance.k] ?? 0), cell: (r) => h('span', { class: ['jm-ch', `is-${r.chance.k}`] }, h('i'), r.chance.text) },
    { k: 'st', l: '', cell: (r) => h('span', { class: 'jm-act' }, status(r), action(r)) },
  ].filter(Boolean);
  const sub = `${tl('İtibarın {n}.', 'Your reputation is {n}.', { n: meRep })} ${data.total ? tl('{t} açık ilan, {r} tanesi sana uygun.', '{t} open vacancies, {r} within your reach.', { t: all.total, r: all.reachable }) : ''}`;
  const filtered = !!(ui.reachable || ui.country || ui.tier || q);
  const strip = h('div', { class: 'gx-scs jm-strip' }, [['Açık ilan', all.total, null], ['Sana uygun', all.reachable, all.total ? `%${Math.round(all.reachable / Math.max(1, all.total) * 100)}` : null], ['Başvurun', apps, null], ['Teklif', offers, offers ? 'yanıt bekliyor' : null], ['İtibarın', meRep, null]]
    .map(([l, v, s2]) => h('div', { class: 'gx-scs__i' }, h('small', null, l), h('b', { class: 'num' }, String(v)), s2 ? h('span', { class: 't-xs mu' }, s2) : null)));
  return h('div', { class: 'jm' },
    pageHead({ title: 'İş piyasası', sub: jobless ? sub : `${sub} ${tl('Kendi kulübün listede yok.', 'Your own club is not listed.')}` }),
    strip,
    h('div', { class: 'jm-bar' }, toggle('Sadece uygun ilanlar', ui.reachable, (v) => { ui.reachable = v; refresh(); }),
      all.rows.length ? h('input', { class: 'k-in jm-q', type: 'search', placeholder: 'Kulüp ya da lig ara', 'aria-label': 'Kulüp ya da lig ara', value: ui.q, onchange: (e) => { ui.q = e.target.value; refresh(); } }) : null,
      tiers.length > 1 ? field('Seviye', select([{ v: 0, l: 'Tüm seviyeler' }, ...tiers.map((t) => ({ v: t, l: `${t}. seviye` }))], ui.tier, (v) => { ui.tier = +v; refresh(); }, { label: 'Seviye', width: 160 })) : null,
      countries.length > 1 ? field('Ülke', select([{ v: '', l: 'Tüm ülkeler' }, ...countries.map((c) => ({ v: c, l: countryName(c) }))], ui.country, (v) => { ui.country = v; refresh(); }, { label: 'Ülke', width: 220 })) : null,
      filtered ? btn('Süzgeci temizle', { kind: 'ghost', size: 's', onClick: () => { Object.assign(ui, { reachable: false, country: '', tier: 0, q: '' }); refresh(); } }) : null),
    panel(null, { flush: true }, data.rows.length
      ? table({ id: 'jobmarket', cols, rows: data.rows, rowKey: (r) => r.clubId, rowClass: (r) => [r.status === 'offer' && 'is-offer', r.chance.k === 'none' && 'is-out'].filter(Boolean).join(' ') })
      : h('div', { class: 'k-pn__b' }, empty('briefcase', filtered ? 'Bu filtreye uyan ilan yok' : 'Şu an açık pozisyon yok', filtered ? 'Filtreyi gevşet ya da günleri ilerlet; yeni ilanlar haberlere ve gelen kutusuna düşer.' : 'Bir kulüp teknik direktörüyle yollarını ayırdığında ilan burada görünür. Aşağıda koltuğu en çok sallanan hocalar var: görevden alma olursa ilk ilanlar oradan gelir.',
        filtered ? btn('Süzgeci temizle', { kind: 'sec', size: 's', onClick: () => { Object.assign(ui, { reachable: false, country: '', tier: 0, q: '' }); refresh(); } }) : null))),
    hotSeats(),
    h('p', { class: 't-s mu jm-note' }, 'Şansın kulübün itibarı, lisansın ve geçmişinle hesaplanır; "Yok" yazan ilanlara başvuramazsın. Kadro, kulübün ligindeki kadro gücü sırasıdır (1. en güçlü); bütçe yönetimin şu anki transfer bütçesi.'));
}

/** Coaches closest to the sack across the leagues (board confidence against the sack line): where the next jobs will open. */
function hotSeats() {
  const lics = sel.licences?.() || []; const me = sel.me(); const p = me.person;
  const lic = lics.find((l) => l.k === (p.licence ?? p.bg?.badge ?? p.lic)); const maxRep = lic ? lic.maxClubRep : 101;
  const all = (sel.managers?.({}) || []).filter((r) => !r.human && r.clubId !== me.club?.id);
  if (!all.length) return null;
  const tiers = [...new Set(all.map((r) => r.tier))].sort((a, b) => a - b).slice(0, 4);
  const rows = all.filter((r) => !ui.hotTier || r.tier === ui.hotTier).slice(0, 12);
  const cols = [
    { k: 'club', l: 'Kulüp', sticky: true, sort: (r) => r.club, cell: (r) => h('span', { class: 'jm-club' }, crestOf(r, 26), h('span', { class: 'ell' }, h('a', { href: `#/kulupler/${r.clubId}` }, r.club), h('small', { class: 'jm-sub ell' }, [r.comp, `${r.tier}. seviye`].join(' · ')))) },
    { k: 'mgr', l: 'Teknik direktör', phone: false, sort: (r) => r.name, cell: (r) => h('span', { class: 'ell' }, r.name, h('small', { class: 'mu' }, ` · ün ${r.rep}`)) },
    { k: 'conf', l: 'Güven', num: true, sort: (r) => r.margin, cell: (r) => h('span', { class: ['cr5-cf', r.ultimatum ? 'is-ult' : r.margin < 10 ? 'is-hot' : r.margin < 20 ? 'is-warm' : ''], 'data-tip': tl('Kovulma sınırı %{n}', 'Sack line {n}%', { n: r.threshold }) }, h('i', { style: { width: `${r.conf}%` } }), h('b', { class: 'num' }, `%${r.conf}`)) },
    { k: 'gap', l: 'Sınıra', num: true, phone: false, sort: (r) => r.margin, cell: (r) => h('b', { class: ['num', r.margin < 8 ? 'neg' : ''] }, `${Math.max(0, r.margin)} puan`) },
    { k: 'form', l: 'Form', phone: false, cell: (r) => h('span', { class: 'jm-form' }, [...(r.form || '').slice(-5)].map((x) => h('i', { class: ['gx-fcd', x === 'G' ? 'is-W' : x === 'M' ? 'is-L' : 'is-D'] }, x))) },
    { k: 'you', l: 'Senin için', cell: (r) => (r.ultimatum ? tag('Ültimatom', 'neg') : r.clubRep > maxRep ? tag('Belgen yetmez', 'mu') : tag('Belgen yeterli', 'acc')) },
  ];
  return panel('Koltuğu sallananlar', { flush: true, cls: 'jm-hot', sub: 'Yönetim güveni kovulma sınırına en yakın hocalar; görevden almalar yeni ilan demek',
    action: tiers.length > 1 ? hscroll(seg([{ v: 0, l: 'Tümü' }, ...tiers.map((t) => ({ v: t, l: `${t}. seviye` }))], ui.hotTier, (v) => { ui.hotTier = +v; refresh(); }, { label: 'Seviye' })) : null },
    table({ id: 'jobhot', cols, rows, rowKey: (r) => r.clubId, rowClass: (r) => (r.ultimatum ? 'is-offer' : '') }));
}

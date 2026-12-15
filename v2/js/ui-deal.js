// Gelen kutusu (iki bölmeli okuma ekranı) + canlı transfer pazarlığı (pazarlık odası) + satış pazarlığı
(function () {
const { esc, crest, face, posB, ovr, money, shortD, clamp, ic } = UI;
const fmtD = (d, w) => Game.fmtDate(d, w);
const MIC = { board: 'board', staff: 'chat', med: 'med', offer: 'coin', counter: 'coin', transfer: 'transfer', job: 'job', jobOffer: 'job', cup: 'cup', youth: 'youth', scout: 'eye', scoutL: 'eye', staffR: 'chat', n: 'mail' };
const KIND = { board: 'Yönetim', staff: 'Ekip', med: 'Sağlık', offer: 'Teklif', counter: 'Teklif', transfer: 'Transfer', job: 'Kariyer', jobOffer: 'İş teklifi', cup: 'Kupa', youth: 'Altyapı', scout: 'Gözlem', scoutL: 'Gözlem', staffR: 'Ekip', n: 'Genel' };
const KCOL = { offer: 'var(--gold)', counter: 'var(--gold)', transfer: 'var(--info)', med: 'var(--loss)', board: '#B48CF0', jobOffer: 'var(--win)', job: 'var(--win)', cup: 'var(--gold)', youth: '#43C080' };
const clubByName = (() => { let map = null; return n => { if (!map) { map = new Map(); for (const c of Object.values(Game.W.clubs)) map.set(c.name, c.id); } return map.get(n); }; })();

// ---------------- gelen kutusu ----------------
const _sheetMail = UI.openMail;
UI.openMail = function (id) {
  if (UI.match) return _sheetMail(id);
  UI.closeSheet();
  if (UI.view === 'inbox') { UI.args = { id }; UI.render(); const r = document.querySelector('.ibx-rd'); if (r) r.scrollTop = 0; return; }
  UI.go('inbox', { id });
};
function senderMark(m, o) {
  const cid = o ? (o.out ? o.seller : o.from) : clubByName(m.from);
  if (cid) return crest(cid, 44);
  return `<span class="ibx-av" style="--kc:${KCOL[m.kind] || 'var(--mu)'}">${ic(MIC[m.kind] || 'mail')}</span>`;
}
function rowHtml(m, on) {
  const S = Game.S; const o = m.offer ? S.offers.find(x => x.id === m.offer) : null;
  const live = o && ((o.stage === 'open' && !o.out) || (o.stage === 'counter') || (o.out && o.stage === 'contract'));
  return `<button class="ibx-row ${m.read ? '' : 'unread'} ${on ? 'on' : ''}" data-act="mail" data-id="${m.id}">
    <span class="ibx-k" style="--kc:${KCOL[m.kind] || 'var(--line2)'}"></span>${UI.mailThumb ? UI.mailThumb(m) : ''}
    <span class="grow" style="min-width:0"><span class="row" style="gap:6px"><span class="ibx-f ell">${esc(m.from)}</span><span class="ibx-d">${shortD(m.date)}</span></span>
    <span class="ibx-t ell">${esc(m.title)}</span><span class="row" style="gap:6px"><span class="ibx-tag">${KIND[m.kind] || 'Genel'}</span>${live ? '<span class="ibx-live">Yanıt bekliyor</span>' : ''}</span></span></button>`;
}
function playerCard(p) {
  if (!p) return '';
  const c = p.club ? Game.C(p.club) : null;
  return `<button class="ibx-pc" data-pid="${p.id}">${face(p, 64)}<span class="grow" style="min-width:0"><span class="row" style="gap:8px">${posB(p.pos)}<b class="ell" style="font:700 18px var(--fh)">${esc(p.name)}</b></span>
    <span class="mu sm">${UI.POS_LONG[p.pos]} · ${Game.age(p)} yaş${c ? ' · ' + esc(c.name) : ''}</span>
    <span class="ibx-pcs"><span><i>Değer</i><b>${money(Game.marketValue(p))}</b></span><span><i>Maaş</i><b>${money(p.wage)}/hf</b></span><span><i>Sözleşme</i><b>${p.contract || '–'}</b></span><span><i>Form</i><b>${p.formAvg ? p.formAvg.toFixed(2) : '–'}</b></span></span></span>${ovr(p)}</button>`;
}
// satış pazarlığı paneli (gelen teklif)
const SL = {};
// Bonservis girişi: küçük rakamlarda "bin €", büyüklerde "milyon €"; adım 10 bin / 50 bin / 100 bin.
function feeU(ref) { return ref < 5e6 ? { u: 1e3, step: ref < 1e6 ? 25 : 100, lab: 'bin €' } : { u: 1e6, step: ref < 20e6 ? 0.25 : ref < 50e6 ? 0.5 : 1, lab: 'milyon €' }; }
const fv = (m, U) => { const v = m * 1e6 / U.u; return U.u === 1e3 ? Math.round(v) : +v.toFixed(2); };
const fsnap = (m, U) => { const st = U.step * U.u / 1e6; return +(Math.round(m / st) * st).toFixed(4); };
function sellPanel(o) {
  const p = Game.P(o.pid), buyer = Game.C(o.from); Game.sellTerms(o);
  const U = feeU(o.fee), st = SL[o.id] = SL[o.id] || { fee: fsnap(o.fee * 1.25 / 1e6, U), inst: 0, down: 1 };
  const pp = Game.payPlan(st.fee * 1e6, st.inst, st.down);
  const cur = Game.payPlan(o.fee, o.inst, o.down);
  const mv = Game.marketValue(p);
  return `<div class="dl-box">
    <div class="dl-offer"><div><span class="mu xs">${esc(buyer.name)} teklifi</span><b class="num">${money(o.fee)}</b><span class="xs mu">${o.inst ? `Peşin ${money(cur.now)} + ${o.inst} yıl × ${money(cur.each)}` : 'Tamamı peşin'}</span></div>
      <div class="dl-vs"><span class="xs mu">Piyasa değerine göre</span><span class="dl-meter"><i style="width:${clamp(o.fee / mv * 50, 3, 100)}%;background:${o.fee >= mv ? 'var(--win)' : o.fee >= mv * 0.8 ? 'var(--warn)' : 'var(--loss)'}"></i><em></em></span><b class="xs">%${Math.round(o.fee / mv * 100)}</b></div></div>
    ${(o.log || []).length ? `<div class="dl-log">${o.log.slice(-6).map(l => `<div class="dl-msg ${l.s}">${l.s === 'them' ? crest(o.from, 22) : ''}<span>${esc(l.t)}</span></div>`).join('')}</div>` : ''}
    <div class="dl-form"><h4>Şartlarını öner</h4>
      <div class="dl-f"><label>İstediğin bonservis</label><div class="dl-in"><input id="slFee" type="number" step="${U.step}" min="0" value="${fv(st.fee, U)}" data-u="${U.u}"><span>${U.lab}</span></div><div class="mu xs dl-fv">${money(st.fee * 1e6)}</div><div class="chips">${[1, 1.15, 1.3, 1.5].map(k => `<button class="chip" data-slq="${fsnap(o.fee * k / 1e6, U)}">${k === 1 ? 'Teklif' : '+%' + Math.round((k - 1) * 100)}</button>`).join('')}</div></div>
      <div class="dl-f"><label>Ödeme şekli</label><div class="seg">${[[0, 'Tamamı peşin'], [1, '1 yıl taksit'], [2, '2 yıl taksit'], [3, '3 yıl taksit']].map(([k, n]) => `<button class="${st.inst === k ? 'on' : ''}" data-sli="${k}">${n}</button>`).join('')}</div>
      ${st.inst ? `<div class="seg" style="margin-top:6px">${[0.75, 0.5, 0.33, 0.25].map(k => `<button class="${Math.abs(st.down - k) < 0.01 ? 'on' : ''}" data-sld="${k}">%${Math.round(k * 100)} peşin</button>`).join('')}</div>` : ''}</div>
      <div class="dl-sum"><span>Şimdi kasaya girecek <b>${money(pp.now)}</b></span>${st.inst ? `<span>Sonra ${st.inst} yıl × <b>${money(pp.each)}</b></span>` : ''}<span class="mu xs">Gelirin %75'i transfer bütçesine eklenir.</span></div>
      <div class="row wrap" style="gap:8px"><button class="btn danger" data-sx="rej">Reddet</button><button class="btn grow" data-sx="prop">Şartları öner</button><button class="btn pri grow" data-sx="acc">Mevcut teklifi kabul et</button></div></div></div>`;
}
function bindSell(root, o) {
  const st = SL[o.id]; const rd = () => { const f = root.querySelector('#slFee'); if (f) st.fee = Math.max(0, (parseFloat(f.value) || 0) * (+f.dataset.u) / 1e6); };
  root.querySelectorAll('[data-slq]').forEach(b => b.onclick = () => { st.fee = +b.dataset.slq; UI.render(); });
  root.querySelectorAll('[data-sli]').forEach(b => b.onclick = () => { rd(); st.inst = +b.dataset.sli; st.down = st.inst ? (st.down < 1 ? st.down : 0.5) : 1; UI.render(); });
  root.querySelectorAll('[data-sld]').forEach(b => b.onclick = () => { rd(); st.down = +b.dataset.sld; UI.render(); });
  const f = root.querySelector('#slFee'); if (f) f.onchange = () => { rd(); UI.render(); };
  const X = k => root.querySelector(`[data-sx=${k}]`);
  if (X('rej')) X('rej').onclick = () => { const r = Game.respondOffer(o.id, 'reject'); UI.toast(r, 4500); UI.render(); };
  if (X('acc')) X('acc').onclick = () => UI.confirm('Satışı onayla', `${esc(Game.P(o.pid).name)}, ${money(o.fee)} karşılığında ${esc(Game.C(o.from).name)}'e satılacak.`, 'Sat', () => { const r = Game.respondOffer(o.id, 'accept'); UI.toast(r, 5000); UI.render(); });
  if (X('prop')) X('prop').onclick = () => { rd(); const r = Game.sellPropose(o.id, { fee: st.fee * 1e6, inst: st.inst, down: st.down }); if (r.msg) UI.toast(r.msg, 5000); UI.render(); };
}
function readerHtml(m) {
  const S = Game.S; const o = m.offer ? S.offers.find(x => x.id === m.offer) : null; const p = m.pid ? Game.P(m.pid) : null;
  let act = '', panel = '';
  if (m.kind === 'offer' && o && o.stage === 'open' && !o.out) { if (o.type === 'loan') act = `<div class="row wrap" style="gap:8px"><button class="btn danger grow" data-act="offRej" data-id="${o.id}">Reddet</button><button class="btn pri grow" data-act="offAcc" data-id="${o.id}">Kiralık vermeyi kabul et</button></div>`; else panel = sellPanel(o); }
  else if (o && !o.out && o.stage !== 'open') act = `${(o.log || []).length ? `<div class="dl-log" style="margin-bottom:10px">${o.log.map(l => `<div class="dl-msg ${l.s}">${l.s === 'them' ? crest(o.from, 22) : ''}<span>${esc(l.t)}</span></div>`).join('')}</div>` : ''}<div class="ibx-st">${o.stage === 'done' ? `Anlaşma tamamlandı: ${money(o.fee)}${o.inst ? ` (${o.inst} yıl taksitli)` : ''}.` : o.stage === 'expired' ? 'Teklifin süresi doldu.' : 'Bu teklif artık geçerli değil.'}</div>`;
  if (m.kind === 'counter' && o && o.stage === 'counter') act = `<div class="row wrap" style="gap:8px"><button class="btn grow" data-act="bid" data-id="${o.pid}">Pazarlık odasına git</button><button class="btn pri grow" data-act="cntAcc" data-id="${o.id}">Karşı teklifi kabul et</button></div>`;
  if (o && o.out && o.stage === 'contract') act = `<button class="btn pri wide" data-act="nego" data-id="${o.id}">Oyuncuyla sözleşme görüşmesine başla</button>`;
  if (m.kind === 'jobOffer' && (S.jobOffers || []).some(x => x.id === m.job)) act = `<div class="row" style="gap:8px"><button class="btn grow" data-act="jobAns" data-id="${m.job}" data-y="0">Geri çevir</button><button class="btn pri grow" data-act="jobAns" data-id="${m.job}" data-y="1">Kabul et</button></div>`;
  if (m.rid && (S.reports || []).some(r => r.id === m.rid)) act = `<button class="btn pri wide" data-act="repOpen" data-id="${m.rid}">Raporu aç</button>` + act;
  if (m.search && (S.searches || []).some(x => x.id === m.search)) act = `<button class="btn pri wide" data-act="repSearch" data-id="${m.search}">Bulunan oyuncuları gör</button>` + act;
  if (p && p.club && p.club !== S.club && S.club && !act && !panel && ['transfer', 'scout', 'scoutL', 'n'].includes(m.kind)) act = `<button class="btn wide" data-act="bid" data-id="${p.id}">${ic('coin')} Teklif yap</button>`;
  return `<article class="ibx-art">${UI.mailHero ? UI.mailHero(m, p, o) : ''}
    <header class="ibx-h">${senderMark(m, o)}<div class="grow" style="min-width:0"><span class="ibx-tag" style="--kc:${KCOL[m.kind] || 'var(--mu)'}">${KIND[m.kind] || 'Genel'}</span><h1>${esc(m.title)}</h1><div class="mu sm">${esc(m.from)} · ${fmtD(m.date, true)}</div></div></header>
    <div class="ibx-body">${m.body}</div>
    ${panel}${act ? `<div class="ibx-act">${act}</div>` : ''}
  </article>`;
}
UI.screen('inbox', function (a) {
  const S = Game.S; const [t, cur] = UI.seg('inbox', [['all', 'Tümü'], ['unread', 'Okunmamış'], ['tr', 'Transfer'], ['staff', 'Ekip'], ['board', 'Yönetim']], 'all');
  const list = S.inbox.filter(m => cur === 'all' || (cur === 'unread' && !m.read) || (cur === 'tr' && ['offer', 'counter', 'transfer'].includes(m.kind)) || (cur === 'staff' && ['staff', 'med', 'youth', 'scout', 'scoutL', 'staffR'].includes(m.kind)) || (cur === 'board' && ['board', 'job', 'jobOffer', 'cup'].includes(m.kind)));
  let sel = a && a.id ? S.inbox.find(m => m.id === a.id) : null;
  const wide = window.innerWidth >= 900;
  if (!sel && wide) sel = list[0] || null;
  if (sel && !sel.read) sel.read = true;
  const unread = S.inbox.filter(m => !m.read).length;
  return UI.ph('Gelen kutusu', `${unread} okunmamış · ${S.inbox.length} mesaj`) + `<div class="ibx ${a && a.id ? 'has' : ''}">
    <section class="ibx-list"><div class="ibx-lh">${t}<button class="btn sm ghost" data-act="readall">Tümünü okundu say</button></div><div class="ibx-ls">${list.map(m => rowHtml(m, sel && m.id === sel.id)).join('') || '<div class="empty">Mesaj yok.</div>'}</div></section>
    <section class="ibx-rd">${sel ? `<button class="ibx-back" data-act="ibxback">${ic('back')} Mesajlar</button>${readerHtml(sel)}` : '<div class="empty">Okumak için bir mesaj seç.</div>'}</section></div>`;
});
UI.act('ibxback', () => { UI.args = {}; UI.render(); });
// render sonrası satış paneli bağlama
const _render = UI.render;
UI.render = function () {
  _render.apply(this, arguments);
  if (UI.view === 'inbox') { const S = Game.S; const id = UI.args && UI.args.id; const sel = id ? S.inbox.find(m => m.id === id) : (window.innerWidth >= 900 ? null : null);
    const box = document.querySelector('.ibx-rd .dl-box'); if (box) { const mid = document.querySelector('.ibx-row.on'); const m = S.inbox.find(x => x.id === (sel ? sel.id : mid ? +mid.dataset.id : 0)); const o = m && S.offers.find(x => x.id === m.offer); if (o) bindSell(box, o); } }
  if (UI.view === 'deal') bindDeal();
};

// ---------------- pazarlık odası ----------------
const DS = {};
UI.act('bid', d => {
  const S = Game.S, p = Game.P(+d.id); if (!p) return; UI.closeSheet();
  if (p.club && p.club !== S.club) { UI.go('deal', { id: p.id }); return; }
  UI.bidSheet(d);
});
function dealSt(p, D) {
  const U = feeU(D.ask), st = DS[p.id] = DS[p.id] || { fee: fsnap(D.ask * 0.9 / 1e6, U), inst: 0, down: 1, sellOn: 0, bonusK: 0 };
  return st;
}
function hint(ratio) {
  return ratio >= 1 ? ['Kabul edilebilir', 'var(--win)', 100] : ratio >= 0.92 ? ['Çok yakın', '#A6D66B', 85] : ratio >= 0.8 ? ['Yaklaşıyor', 'var(--warn)', 62] : ratio >= 0.6 ? ['Uzak', '#E8894B', 38] : ['Çok düşük', 'var(--loss)', 14];
}
UI.screen('deal', function (a) {
  const S = Game.S, p = Game.P(a.id); if (!p) return UI.ph('Pazarlık odası') + '<div class="empty">Oyuncu bulunamadı.</div>';
  const r = Game.dealOpen(p.id); if (!r.ok) return UI.ph('Pazarlık odası') + `<div class="empty">${esc(r.msg)}</div>`;
  const D = r.deal, U = feeU(D.ask), st = dealSt(p, D), me = Game.myClub(), seller = Game.C(D.seller);
  const fee = st.fee * 1e6, bonus = Math.round(fee * st.bonusK / 1e4) * 1e4, pp = Game.payPlan(fee, st.inst, st.down);
  const eff = Game.effectiveFee(fee, st.inst, st.sellOn, st.down, bonus);
  // menajerin pazarlık yeteneği ipucunun isabetini belirler
  const noise = 1 + ((p.id * 7919) % 100 / 100 - 0.5) * (0.16 - (Game.mA('neg') - 10) * 0.012);
  const [ht, hc, hw] = hint(eff / (D.need * noise));
  UI._dlNeed = D.need * noise;
  const total = fee + bonus;
  const over = pp.now > me.budget; const downK = st.inst ? st.down : 1; const budM = Math.floor(me.budget / downK / (U.step * U.u)) * (U.step * U.u) / 1e6;
  const rMin = Math.max(U.step * U.u / 1e6, fsnap(D.ask * 0.4 / 1e6, U)), rMax = fsnap(Math.max(D.ask * 1.6, Math.min(D.ask * 2.2, budM * 1e6 * 1.1)) / 1e6, U);
  const done = D.done ? S.offers.find(o => o.id === D.done) : null;
  const pats = Array.from({ length: D.key ? 3 : 4 }, (_, i) => `<i class="${i < D.pat ? 'on' : ''}"></i>`).join('');
  let h = UI.ph('Pazarlık odası', `${esc(seller.name)} ile ${esc(p.name)} transferi`);
  h += `<div class="dl">
  <aside class="dl-side">
    <div class="dl-pl" style="--pc:${seller.color}">${face(p, 92)}<div><span class="row" style="gap:6px">${posB(p.pos)}<span class="mu xs">${Game.age(p)} yaş</span></span><h2>${esc(p.name)}</h2><button class="row sm tx2" data-cid="${seller.id}" style="gap:6px">${crest(seller.id, 18)}${esc(seller.name)}</button><div style="margin-top:6px">${ovr(p, true)}</div></div></div>
    <div class="dl-kv"><span>Piyasa değeri</span><b>${money(Game.marketValue(p))}</b></div>
    <div class="dl-kv"><span>Kulübün ilk beklentisi</span><b>${money(Math.round(D.ask / 1e4) * 1e4)}</b></div>
    <div class="dl-kv"><span>Sözleşmesi</span><b>${p.contract}${p.clause ? ` · madde ${money(p.clause)}` : ''}</b></div>
    <div class="dl-kv"><span>Transfer bütçen</span><b style="color:${pp.now > me.budget ? 'var(--loss)' : 'inherit'}">${money(me.budget)}</b></div>
    <div class="dl-kv"><span>Karşı tarafın sabrı</span><span class="dl-pat">${pats}</span></div>
    <p class="mu xs" style="margin:8px 0 0">Her öneri sabrı azaltır. Çok düşük teklifler sabrı iki kat tüketir. Pazarlık özelliğin yüksekse kulübün tavrını daha doğru okursun.</p>
    <button class="btn sm ghost wide" style="margin-top:12px" data-act="bidloan" data-id="${p.id}">Kiralık teklif yap</button>
  </aside>
  <section class="dl-chat"><div class="dl-ch">${crest(seller.id, 28)}<div><b>${esc(seller.name)}</b><span class="mu xs">${esc(D.who)}</span></div></div>
    <div class="dl-log" id="dlLog">${D.log.map((l, i) => `<div class="dl-msg ${l.s}">${l.s === 'them' ? crest(seller.id, 22) : ''}<span>${esc(l.t)}${l.c && i === D.log.length - 1 && D.counter && !D.done && !D.dead ? `<button class="btn sm pri" data-dx="acc" style="margin-top:8px;display:flex">Bu şartları kabul et</button>` : ''}</span></div>`).join('')}</div>
    ${done ? `<div class="dl-done">${ic('check')}<div class="grow"><b>Kulüple anlaştınız</b><div class="mu xs">Sırada oyuncu ve menajeriyle kişisel şartlar var.</div></div><button class="btn pri" data-act="nego" data-id="${done.id}">Oyuncuyla görüş</button></div>` : D.dead ? `<div class="dl-done bad"><div class="grow"><b>Görüşmeler bitti</b><div class="mu xs">${esc(seller.name)} masadan kalktı. Bu sezon en fazla 3 kez deneyebilirsin.</div></div></div>` : ''}
  </section>
  <section class="dl-build ${done || D.dead ? 'off' : ''}"><h3>Teklifini hazırla</h3>
    <div class="dl-f"><label>Bonservis</label><div class="dl-in big ${over ? 'over' : ''}"><input id="dlFee" type="number" step="${U.step}" min="0" value="${fv(st.fee, U)}" data-u="${U.u}"><span>${U.lab}</span><b class="dl-fv" id="dlFv">${money(st.fee * 1e6)}</b></div>
      <div class="dl-rng"><input type="range" id="dlR" min="${fv(rMin, U)}" max="${fv(rMax, U)}" step="${U.step}" value="${fv(Math.min(rMax, st.fee), U)}">${budM > rMin && budM < rMax ? `<i class="bt" style="left:${(budM - rMin) / (rMax - rMin) * 100}%" title="Bütçe sınırı"><em>Bütçe</em></i>` : ''}</div>
      <div class="chips">${[0.9, 1, 1.1].map(k => `<button class="${Math.abs(st.fee - fsnap(D.ask * k / 1e6, U)) < 1e-6 ? 'on' : ''}" data-dq="${fsnap(D.ask * k / 1e6, U)}">${money(fsnap(D.ask * k / 1e6, U) * 1e6)}</button>`).join('')}${budM > 0 ? `<button class="${Math.abs(st.fee - budM) < 1e-6 ? 'on' : ''}" data-dq="${budM}">Bütçemin tamamı · ${money(budM * 1e6)}</button>` : ''}</div>
      ${over ? `<div class="sm" style="color:var(--neg);margin-top:6px">Peşin kısım bütçeni ${money(pp.now - me.budget)} aşıyor. Taksitlendir ya da teklifi düşür.</div>` : ''}</div>
    <div class="dl-f"><label>Ödeme planı</label><div class="seg">${[[0, 'Tamamı peşin'], [1, '1 yıl'], [2, '2 yıl'], [3, '3 yıl'], [4, '4 yıl']].map(([k, n]) => `<button class="${st.inst === k ? 'on' : ''}" data-di="${k}">${n}</button>`).join('')}</div>
      ${st.inst ? `<div class="seg" style="margin-top:6px">${[0.75, 0.5, 0.33, 0.2].map(k => `<button class="${Math.abs(st.down - k) < 0.01 ? 'on' : ''}" data-dd="${k}">%${Math.round(k * 100)} peşin</button>`).join('')}</div>` : ''}
      <div class="mu xs" style="margin-top:4px">Taksitler her yıl 1 Temmuz'da ödenir. Kulüpler peşin parayı daha değerli bulur.</div></div>
    <div class="dl-f two"><div><label>Sonraki satıştan pay</label><div class="seg">${[0, 10, 20, 30].map(k => `<button class="${st.sellOn === k ? 'on' : ''}" data-ds="${k}">%${k}</button>`).join('')}</div></div>
      <div><label>Performans bonusu</label><div class="seg">${[0, 0.05, 0.1, 0.2].map(k => `<button class="${st.bonusK === k ? 'on' : ''}" data-db="${k}">${k ? '%' + k * 100 : 'Yok'}</button>`).join('')}</div></div></div>
    <div class="mu xs">Bonus, oyuncu 25 resmi maça çıkınca ödenir.</div>
    <div class="dl-sum">
      <div class="dl-pay"><div><span>Şimdi ödenecek</span><b class="num" style="${over ? 'color:var(--neg)' : ''}">${money(pp.now)}</b></div>${st.inst ? `<div><span>Taksit</span><b class="num">${st.inst} × ${money(pp.each)}</b></div>` : ''}<div><span>Toplam maliyet</span><b class="num">${money(total)}</b></div></div>
      ${st.inst ? `<div class="dl-tl">${[pp.now, ...Array(st.inst).fill(pp.each)].map((v, i) => `<span style="flex:${Math.max(0.4, v / Math.max(1, fee))}"><i>${i === 0 ? 'Bugün' : (S.season + i) + ' Tem'}</i><b>${money(v)}</b></span>`).join('')}</div>` : ''}
      <div class="dl-hint"><span class="xs mu">Kulübün gözünde</span><span class="dl-meter"><i style="width:${hw}%;background:${hc}"></i></span><b class="sm" style="color:${hc}">${ht}</b></div>
    </div>
    <button class="btn pri wide big" data-dx="go">Teklifi sun</button>
  </section></div>`;
  return h;
});
function bindDeal() {
  const S = Game.S, id = UI.args.id, p = Game.P(id), D = S.deal; if (!p || !D) return;
  const st = DS[p.id]; if (!st) return; const root = document.querySelector('.dl'); if (!root) return;
  const lg = root.querySelector('#dlLog'); if (lg) lg.scrollTop = lg.scrollHeight;
  const toM = el => Math.max(0, (parseFloat(el.value) || 0) * (+(el.dataset.u || root.querySelector('#dlFee').dataset.u)) / 1e6);
  const rd = () => { const f = root.querySelector('#dlFee'); if (f) st.fee = toM(f); };
  const rr = () => UI.render();
  const f = root.querySelector('#dlFee'); if (f) f.onchange = () => { rd(); rr(); };
  const rg = root.querySelector('#dlR'); if (rg) { rg.oninput = () => { if (f) f.value = rg.value; const fv2 = root.querySelector('#dlFv'); if (fv2) fv2.textContent = money(toM(rg) * 1e6);
    const fe = toM(rg) * 1e6, bo = Math.round(fe * st.bonusK / 1e4) * 1e4, ef = Game.effectiveFee(fe, st.inst, st.sellOn, st.down, bo); const [t2, c2, w2] = hint(ef / (UI._dlNeed || 1));
    const hn = root.querySelector('.dl-hint'); if (hn) { const i = hn.querySelector('.dl-meter i'); i.style.width = w2 + '%'; i.style.background = c2; const bb = hn.querySelector('b'); bb.textContent = t2; bb.style.color = c2; }
    const pp2 = Game.payPlan(fe, st.inst, st.down); const pays = root.querySelectorAll('.dl-pay b'); if (pays[0]) { pays[0].textContent = money(pp2.now); pays[0].style.color = pp2.now > Game.myClub().budget ? 'var(--neg)' : ''; } if (pays[pays.length - 1]) pays[pays.length - 1].textContent = money(fe + bo); }; rg.onchange = () => { st.fee = toM(rg); rr(); }; }
  root.querySelectorAll('[data-dq]').forEach(b => b.onclick = () => { st.fee = +b.dataset.dq; rr(); });
  root.querySelectorAll('[data-di]').forEach(b => b.onclick = () => { rd(); st.inst = +b.dataset.di; st.down = st.inst ? (st.down < 1 ? st.down : 0.5) : 1; rr(); });
  root.querySelectorAll('[data-dd]').forEach(b => b.onclick = () => { rd(); st.down = +b.dataset.dd; rr(); });
  root.querySelectorAll('[data-ds]').forEach(b => b.onclick = () => { rd(); st.sellOn = +b.dataset.ds; rr(); });
  root.querySelectorAll('[data-db]').forEach(b => b.onclick = () => { rd(); st.bonusK = +b.dataset.db; rr(); });
  const go = root.querySelector('[data-dx=go]'); if (go) go.onclick = () => { rd(); const fee = st.fee * 1e6; const r = Game.dealPropose({ fee, inst: st.inst, down: st.inst ? st.down : 1, sellOn: st.sellOn, bonus: Math.round(fee * st.bonusK / 1e4) * 1e4 }); if (r.res === 'err') UI.toast(r.msg, 5000); afterDeal(r); };
  const acc = root.querySelector('[data-dx=acc]'); if (acc) acc.onclick = () => { const c = D.counter; st.fee = c.fee / 1e6; st.inst = c.inst; st.down = c.down; st.sellOn = c.sellOn; const r = Game.dealAcceptCounter(); if (r.res === 'err') UI.toast(r.msg, 5000); afterDeal(r); };
}
function afterDeal(r) { UI.render(); if (r.res === 'accept') { UI.toast('Kulüple anlaştınız! Şimdi oyuncuyla kişisel şartları görüşün.', 4500); Game.S.lineup = Game.S.lineup; } }
UI.act('bidloan', d => { UI.bidSheet({ id: d.id, loan: 1 }); });
})();

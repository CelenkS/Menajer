/* Menajer — transfer süreci: teklif → kulüp cevabı (gün içinde) → karşı teklif → sözleşme pazarlığı → sağlık kontrolü → imza
   Bonservis, taksit, sonraki satıştan pay, kiralık (maaş payı), ön sözleşme, serbest oyuncu, imza parası, menajer ücreti, serbest kalma maddesi, rol */
(function (G) {
'use strict';
const Game = G.Game, DB = G.DB;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = Math.random;
const money = Game.money;
const r10k = v => Math.round(v / 1e4) * 1e4;

Game.marketValue = p => p.value * 1000; // gerçek piyasa değeri (Transfermarkt), aylık güncellenir
Game.isKey = function (p) { const sq = Game.squad(p.club).sort((a, b) => b.ca - a.ca); return sq.indexOf(p) < 6; };
Game.contractLeft = p => Math.max(0, (p.contract || 0) - Game.seasonYear());
Game.canPreContract = p => p.club && p.club !== Game.S.club && (p.contract || 0) <= Game.seasonYear() && Game.S.date.slice(5, 7) >= '01' && Game.S.date.slice(5, 7) <= '05';
Game.nextWindow = function () { const d = Game.S.date, y = +d.slice(0, 4), md = d.slice(5); return md < '01-01' ? y + '-01-01' : md < '07-01' ? y + '-07-01' : (y + 1) + '-01-01'; };
Game.windowText = () => Game.inWindow() ? (Game.S.date.slice(5, 7) <= '02' && Game.S.date.slice(5, 7) >= '01' ? 'Kış transfer dönemi açık (1 Şubat\'a kadar)' : 'Yaz transfer dönemi açık (1 Eylül\'e kadar)') : 'Transfer dönemi kapalı';

Game.askingPrice = function (p) {
  const left = Game.contractLeft(p);
  const sq = Game.squad(p.club).sort((a, b) => b.ca - a.ca); const rank = sq.indexOf(p);
  let k = 1.1 + (rank < 3 ? 0.55 : rank < 8 ? 0.3 : rank < 14 ? 0.1 : -0.1) + (left >= 3 ? 0.25 : left === 1 ? -0.2 : left === 0 ? -0.6 : 0);
  if (p.listed) k -= 0.3; if (p.wantAway) k -= 0.15; if (Game.age(p) <= 21 && p.pa - p.ca > 25) k += 0.35;
  let v = Game.marketValue(p) * Math.max(0.25, k);
  if (p.clause) v = Math.min(v, p.clause);
  return Math.max(0, r10k(v));
};
// bonservisin bugünkü değeri: taksit ve sonraki satış payı
// down: peşin oran (yoksa eşit taksit), inst: kalan kaç yıla bölünür, bonus: koşullu ek ödeme (yarı değerli sayılır)
Game.downOf = (inst, down) => down != null ? down : 1 / ((inst || 0) + 1);
Game.payPlan = (fee, inst, down) => { const d = inst ? Game.downOf(inst, down) : 1; const now = fee * d; return { now, each: inst ? (fee - now) / inst : 0, n: inst || 0, down: d }; };
Game.effectiveFee = (fee, inst, sellOn, down, bonus) => { const d = inst ? Game.downOf(inst, down) : 1; return fee * (d + (1 - d) * (1 - 0.06 * (inst || 0))) + fee * (sellOn || 0) / 100 * 0.35 + (bonus || 0) * 0.45; };

// ---------- teklif ----------
// opt: { type:'perm'|'loan'|'pre'|'free', fee, inst (0..3 yıl), sellOn (0..30 %), wagePct (kiralık maaş payı 0..100) }
Game.makeBid = function (pid, opt) {
  const S = Game.S, p = Game.P(pid), me = Game.myClub();
  if (!S.club) return { ok: false, msg: 'Bir kulübünüz yok.' };
  if (p.club === S.club) return { ok: false, msg: 'Bu oyuncu zaten sizin.' };
  const type = !p.club ? 'free' : opt.type;
  if (type === 'pre' && !Game.canPreContract(p)) return { ok: false, msg: 'Ön sözleşme yalnızca sözleşmesinin son 6 ayına girmiş oyunculara (Ocak–Mayıs) yapılabilir.' };
  const fee = type === 'perm' ? Math.round(opt.fee || 0) : 0;
  const upfront = Game.payPlan(fee, opt.inst || 0, opt.down).now;
  if (upfront > me.budget) return { ok: false, msg: `Peşin ödenecek tutar (${money(upfront)}) transfer bütçenizi aşıyor. Bütçe: ${money(me.budget)}. Taksit ekleyerek peşinatı düşürebilirsiniz.` };
  if (S.offers.some(o => o.out && o.pid === pid && ['pending', 'contract', 'medical'].includes(o.stage))) return { ok: false, msg: 'Bu oyuncu için süren bir görüşmeniz var.' };
  const prev = S.offers.find(o => o.out && o.pid === pid && o.stage === 'rejected' && o.season === S.season);
  if (prev && prev.tries >= 3 && type !== 'pre' && type !== 'free') return { ok: false, msg: `${Game.C(p.club).name} bu sezon artık bu oyuncu için teklif kabul etmiyor.` };
  const o = { id: S.id++, out: true, pid, seller: p.club, type, fee, inst: opt.inst || 0, sellOn: opt.sellOn || 0, wagePct: opt.wagePct != null ? opt.wagePct : 50,
    stage: 'pending', date: S.date, due: Game.addDays(S.date, type === 'free' || type === 'pre' ? 0 : 1 + Math.floor(rnd() * 3)), tries: (prev ? prev.tries : 0) + 1, season: S.season };
  if (prev) prev.stage = 'old';
  S.offers.push(o);
  if (type === 'free' || type === 'pre') { o.stage = 'contract'; o.terms = Game.demands(p, o); return { ok: true, contract: true, offer: o.id, msg: `${p.name} ve menajeri sözleşme görüşmesine oturmayı kabul etti.` }; }
  return { ok: true, msg: `Teklifiniz ${Game.C(p.club).name} yönetimine iletildi. Cevap ${o.due === S.date ? 'bugün' : 'birkaç gün içinde'} gelecek.` };
};
Game.clubAnswer = function (o) {
  const S = Game.S, p = Game.P(o.pid); const seller = Game.C(o.seller); const buyer = Game.myClub();
  if (!p || p.club !== o.seller) { o.stage = 'dead'; return; }
  if (o.type === 'loan') {
    const sq = Game.squad(p.club).sort((a, b) => b.ca - a.ca); const rank = sq.indexOf(p);
    const ok = (rank >= 13 || (Game.age(p) <= 22 && rank >= 8) || p.listed) && o.wagePct >= 40 + rnd() * 30;
    if (ok) { o.stage = 'contract'; o.terms = Game.demands(p, o); Game.mail(seller.name, `${p.name} kiralık teklifine cevap`, `${seller.name}, ${p.name}'i sezon sonuna kadar kiralamanızı kabul etti. Maaşının %${o.wagePct}'ini siz ödeyeceksiniz. Şimdi oyuncuyla görüşebilirsiniz.`, 'transfer', { offer: o.id, pid: p.id }); }
    else { o.stage = 'rejected'; Game.mail(seller.name, `${p.name} kiralık teklifine cevap`, rank < 13 ? `${seller.name}, ${p.name}'in planlarında önemli olduğunu, kiralık vermeyi düşünmediğini bildirdi.` : `${seller.name}, maaş katkısı teklifinizi yetersiz buldu.`, 'transfer', { pid: p.id }); }
    return;
  }
  const ask = Game.askingPrice(p); const eff = Game.effectiveFee(o.fee, o.inst, o.sellOn, o.down, o.bonus);
  const rival = seller.lg === buyer.lg && seller.rep >= buyer.rep - 5;
  const key = Game.isKey(p) && !p.wantAway && !p.listed;
  if (p.clause && o.fee >= p.clause) { o.stage = 'contract'; o.terms = Game.demands(p, o); Game.mail(seller.name, `${p.name}: serbest kalma maddesi ödendi`, `Teklifiniz ${p.name}'in ${money(p.clause)} olan serbest kalma bedelini karşılıyor. ${seller.name} transferi engelleyemez. Oyuncuyla görüşmeye başlayabilirsiniz.`, 'transfer', { offer: o.id, pid: p.id }); return; }
  let need = ask * (rival ? 1.25 : 1) * (key && seller.rep > buyer.rep ? 1.5 : 1) * (0.95 + rnd() * 0.1);
  if (Game.S.date.slice(5) >= '08-25' && Game.S.date.slice(5) <= '09-01' && key) need *= 1.15; // son günler
  if (eff >= need) { o.stage = 'contract'; o.terms = Game.demands(p, o); Game.mail(seller.name, `${p.name} için teklifiniz kabul edildi`, `${seller.name}, ${money(o.fee)}${o.inst ? ` (${o.inst + 1} taksit)` : ''}${o.sellOn ? `, %${o.sellOn} sonraki satış payı` : ''} teklifinizi kabul etti. Şimdi oyuncu ve menajeriyle kişisel şartları görüşebilirsiniz.`, 'transfer', { offer: o.id, pid: p.id }); return; }
  if (eff >= need * 0.68) {
    o.stage = 'counter'; o.counter = { fee: r10k(need / (1 - o.inst * 0.045) * (1 + rnd() * 0.05)), inst: o.inst, sellOn: Math.max(o.sellOn, key ? 15 : 10) };
    Game.mail(seller.name, `${p.name} için karşı teklif`, `${seller.name} teklifinizi yetersiz buldu. Karşı teklifleri: <b>${money(o.counter.fee)}</b>${o.counter.inst ? ` (${o.counter.inst + 1} taksit)` : ''}, %${o.counter.sellOn} sonraki satış payı. Kabul edebilir veya yeni teklif yapabilirsiniz.`, 'counter', { offer: o.id, pid: p.id });
    return;
  }
  o.stage = 'rejected';
  Game.mail(seller.name, `${p.name} için teklifiniz reddedildi`, key ? `${seller.name}: "${p.name} satılık değil. Bu rakamlarla masaya oturmayız."` : `${seller.name}, teklifinizi çok düşük buldu ve reddetti. Oyuncunun piyasa değeri ${money(Game.marketValue(p))}.`, 'transfer', { pid: p.id });
};
Game.acceptCounter = function (oid) {
  const S = Game.S, o = S.offers.find(x => x.id === oid); if (!o || o.stage !== 'counter') return 'Bu karşı teklif artık geçerli değil.';
  const me = Game.myClub(); const upfront = Game.payPlan(o.counter.fee, o.counter.inst, o.counter.down).now; if (upfront > me.budget) return `Peşinat (${money(upfront)}) bütçenizi aşıyor.`;
  Object.assign(o, o.counter); o.stage = 'contract'; o.terms = Game.demands(Game.P(o.pid), o);
  return `Kulüple anlaştınız (${money(o.fee)}). Sıra oyuncuyla kişisel şartlarda.`;
};

// ---------- oyuncu talepleri ----------
Game.demands = function (p, o) {
  const S = Game.S, buyer = Game.myClub(); const age = Game.age(p);
  const st = Game.suggestStatus(p);
  const base = Math.max(DB.wageFor(p.value, buyer.lg, age), p.wage * (o.type === 'loan' ? 1 : 1.12));
  const amb = p.ps.amb / 20; const interest = Game.interest(p, S.club);
  const wage = Math.round(base * (1 + amb * 0.25) * (interest < 0.4 ? 1.25 : 1) / 50) * 50;
  const free = o.type === 'free' || o.type === 'pre';
  const bonus = o.type === 'loan' ? 0 : r10k(free ? Game.marketValue(p) * (0.12 + amb * 0.1) : wage * 8);
  const agent = o.type === 'loan' ? 0 : r10k(Math.max(wage * 4, free ? Game.marketValue(p) * 0.06 : o.fee * 0.05));
  const years = age >= 32 ? 1 : age >= 29 ? 2 : 4;
  const clause = p.ps.amb >= 14 && Game.C(S.club).rep < 75 ? r10k(Game.marketValue(p) * 2.2) : 0;
  return { wage, bonus, agent, years, status: st, clause, interest, rounds: 0 };
};
Game.suggestStatus = function (p) {
  const sq = Game.squad(Game.S.club).filter(x => x.id !== p.id).sort((a, b) => b.ca - a.ca);
  const rank = sq.filter(x => x.ca > p.ca).length;
  return rank < 3 ? 'star' : rank < 10 ? 'key' : rank < 16 ? 'rot' : Game.age(p) <= 21 ? 'young' : 'sub';
};
const STATUS_ORDER = ['young', 'sub', 'rot', 'key', 'star'];
// t: { wage, years, status, bonus, agent, clause }
Game.negotiate = function (oid, t) {
  const S = Game.S, o = S.offers.find(x => x.id === oid); if (!o || o.stage !== 'contract') return { ok: false, msg: 'Görüşme artık geçerli değil.' };
  const p = Game.P(o.pid), me = Game.myClub(), d = o.terms;
  const curW = Game.squad(S.club).reduce((s, q) => s + q.wage, 0) + (Game.staffWages ? Game.staffWages() : 0);
  const myWage = o.type === 'loan' ? t.wage * o.wagePct / 100 : t.wage;
  if (curW + myWage > me.wageBudget * 1.02) return { ok: false, msg: `Bu maaş haftalık maaş bütçenizi aşıyor. Kalan: ${money(Math.max(0, me.wageBudget - curW))}/hafta. Yönetimden ek bütçe isteyebilir veya oyuncu satabilirsiniz.` };
  if ((t.bonus || 0) + (t.agent || 0) > me.budget - Game.payPlan(o.fee || 0, o.inst || 0, o.down).now) return { ok: false, msg: 'İmza parası ve menajer ücreti transfer bütçenizden ödenir; bütçe yetmiyor.' };
  if (d.interest < 0.12 && d.rounds === 0 && rnd() < 0.7) { o.stage = 'dead'; return { ok: false, msg: `${p.name}, ${me.name}'e gelmeyi düşünmediğini söyledi. Kulübün itibarını (${Game.L(me.lg).name}) kariyeri için yeterli bulmuyor.` }; }
  // puanlama
  const issues = []; let sc = 0;
  const wr = t.wage / d.wage; sc += Math.min(wr, 1.3) * 0.5; if (wr < 0.97) issues.push(`maaş beklentisi ${money(d.wage)}/hafta civarında`);
  const sd = STATUS_ORDER.indexOf(t.status) - STATUS_ORDER.indexOf(d.status); sc += clamp(sd, -2, 1) * 0.12; if (sd < 0) issues.push(`takımdaki rolünün en az "${Game.STATUS.find(x => x.k === d.status).n}" olmasını istiyor`);
  if (o.type !== 'loan') {
    const br = d.bonus ? (t.bonus || 0) / d.bonus : 1; sc += Math.min(br, 1.3) * 0.15 - 0.15; if (br < 0.9) issues.push(`imza parası olarak ${money(d.bonus)} bekliyor`);
    const ar = d.agent ? (t.agent || 0) / d.agent : 1; sc += Math.min(ar, 1.2) * 0.1 - 0.1; if (ar < 0.85) issues.push(`menajeri ${money(d.agent)} komisyon istiyor`);
    const yd = Math.abs(t.years - d.years); sc -= yd * 0.03; if (yd >= 2) issues.push(`${d.years} yıllık sözleşme istiyor`);
    if (d.clause && (!t.clause || t.clause > d.clause * 1.3)) { sc -= 0.06; issues.push(`${money(d.clause)} civarında serbest kalma maddesi istiyor`); }
  }
  sc += 0.5 + (d.interest - 0.5) * 0.25 + (Game.mA('neg') - 10) * 0.007;
  d.rounds++;
  if (sc >= 0.98 - rnd() * 0.06) {
    o.stage = 'medical'; o.final = t; o.due = Game.addDays(S.date, 1);
    return { ok: true, done: true, msg: `${p.name} ile kişisel şartlarda anlaşma sağlandı! Yarın sağlık kontrolünden geçecek.` };
  }
  if (d.rounds >= 3 || sc < 0.7) { o.stage = 'dead'; return { ok: false, msg: `${p.name}'in menajeri görüşmelerden çekildi: ${issues.join('; ') || 'teklif yetersiz'}.` }; }
  return { ok: false, msg: `Menajerin cevabı: ${issues.join('; ') || 'teklif biraz daha iyileştirilmeli'}. (${3 - d.rounds} görüşme hakkınız kaldı)`, issues };
};
// sağlık kontrolü ve imza
Game.completeDeal = function (o) {
  const S = Game.S, p = Game.P(o.pid), me = Game.myClub(), t = o.final;
  if (p.inj > 20 && rnd() < 0.5) { o.stage = 'dead'; Game.mail('Sağlık ekibi', `${p.name} sağlık kontrolünden geçemedi`, `${p.name}'in sakatlığı beklenenden ciddi çıktı. Transfer iptal edildi.`, 'med'); return; }
  if (o.type === 'pre') { o.stage = 'agreed'; S.preDeals = (S.preDeals || []).concat([{ pid: p.id, t }]); Game.mail('Sportif direktör', `${p.name} ile ön sözleşme imzalandı`, `${p.name}, 1 Temmuz'da bedelsiz olarak kadromuza katılacak.`, 'transfer', { pid: p.id }); Game.news(`${p.name} ${me.name} ile ön sözleşme imzaladı`, `${Game.C(p.club).name} forması giyen ${p.name}, sezon sonunda ${me.name}'e katılacak.`); return; }
  const pp = Game.payPlan(o.fee || 0, o.inst || 0, o.down); const upfront = pp.now;
  if (!Game.inWindow() && !o.joinNow) { // dönem dışı: anlaşma imzalanır, oyuncu dönem açılınca gelir; para ayrılır
    o.stage = 'wait'; o.resv = upfront + (t.bonus || 0) + (t.agent || 0); me.budget -= o.resv; o.joinOn = Game.nextWindow();
    Game.mail('Sportif direktör', `${p.name} ile anlaşma tamam`, `${p.name} sağlık kontrolünden geçti ve sözleşmeyi imzaladı. Transfer dönemi kapalı olduğu için oyuncu <b>${Game.fmtDate ? Game.fmtDate(o.joinOn) : o.joinOn}</b> tarihinde, dönem açıldığında kadromuza katılacak.<br>Bu transfer için ${money(o.resv)} bütçeden ayrıldı.`, 'transfer', { pid: p.id });
    Game.news(`${p.name} ${me.name} ile anlaştı`, `${Game.C(p.club).name} forması giyen ${p.name}, transfer dönemi açıldığında ${me.name}'e katılacak.`); return; }
  if (o.resv) { me.budget += o.resv; o.resv = 0; }
  me.budget -= upfront + (t.bonus || 0) + (t.agent || 0); me.balance -= (t.bonus || 0) + (t.agent || 0);
  if (o.inst) S.debts = (S.debts || []).concat([{ to: o.seller, left: o.inst, each: pp.each, pid: p.id, name: p.name }]);
  if (o.bonus) p.addOn = { club: o.seller, amt: o.bonus, apps: 0, need: 25 };
  if (o.sellOn) p.sellOn = { club: o.seller, pct: o.sellOn };
  if (o.type === 'loan') { p.loan = { from: p.club, wagePct: o.wagePct, ownerWage: p.wage }; const from = Game.C(p.club); from.players = from.players.filter(id => id !== p.id); me.players.push(p.id); p.club = S.club; p.wage = t.wage; S.status[p.id] = t.status; S.lineup = null; p.recentMins = [];
    Game.news(`${p.name} kiralık olarak ${me.name}'de`, `${from.name}, ${p.name}'i sezon sonuna kadar ${me.name}'e kiraladı.`); }
  else { Game.transferPlayer(p, S.club, upfront, t.wage, t.years, upfront); if (S.transfers[0] && S.transfers[0].pid === p.id) S.transfers[0].fee = o.fee; p.clause = t.clause || 0; S.status[p.id] = t.status; }
  o.stage = 'done';
  p.morale = clamp(p.morale + 10, 0, 100);
  Game.mail('Sportif direktör', `${p.name} resmen ${me.name}'de!`, `${p.name} sağlık kontrolünden geçti ve ${t.years ? t.years + ' yıllık ' : ''}sözleşmeye imza attı.<br>Bonservis: <b>${o.type === 'loan' ? 'Kiralık' : o.fee ? money(o.fee) : 'Bedelsiz'}</b>${o.inst ? ` (peşin ${money(pp.now)}, ${o.inst} yıllık taksit × ${money(pp.each)})` : ''}${o.bonus ? ` + ${money(o.bonus)} performans bonusu` : ''}<br>Maaş: ${money(t.wage)}/hafta${o.type === 'loan' ? ` (%${o.wagePct} bizden)` : ''}<br>${t.bonus ? 'İmza parası: ' + money(t.bonus) + '<br>' : ''}${t.agent ? 'Menajer ücreti: ' + money(t.agent) + '<br>' : ''}${t.clause ? 'Serbest kalma maddesi: ' + money(t.clause) + '<br>' : ''}Rol: ${Game.STATUS.find(x => x.k === t.status).n}`, 'transfer', { pid: p.id });
};
Game.transferDaily = function () {
  const S = Game.S;
  for (const o of S.offers) {
    if (o.out && o.stage === 'pending' && S.date >= o.due) Game.clubAnswer(o);
    else if (o.out && o.stage === 'medical' && S.date >= o.due) Game.completeDeal(o);
    else if (o.out && o.stage === 'wait' && Game.inWindow()) { const p = Game.P(o.pid); if (!p || p.club !== o.seller) { const me = Game.myClub(); if (me && o.resv) me.budget += o.resv; o.resv = 0; o.stage = 'dead'; if (p) Game.mail('Sportif direktör', `${p.name} transferi iptal`, `${p.name} başka bir kulübe gittiği için anlaşma geçersiz kaldı; ayrılan bütçe geri döndü.`, 'transfer'); } else { o.joinNow = 1; Game.completeDeal(o); } }
    else if (o.out && o.stage === 'counter' && S.date > Game.addDays(o.date, 10)) o.stage = 'dead';
    else if (!o.out && o.stage === 'open' && S.date > Game.addDays(o.date, 7)) { o.stage = 'expired'; }
  }
  // performans bonusları: oyuncu 25 maça çıkınca öde
  if (S.club) for (const p of Game.squad(S.club)) if (p.addOn) { const apps = Object.values(p.cs || {}).reduce((x, c) => x + c.apps, 0) + (p.addOn.done || 0); if (p.addOn.base == null) p.addOn.base = apps; if (apps - p.addOn.base >= p.addOn.need) { const me = Game.myClub(); me.balance -= p.addOn.amt; const c = Game.C(p.addOn.club); if (c) c.balance += p.addOn.amt; Game.mail('Sportif direktör', `${p.name} için performans bonusu ödendi`, `${p.name} 25 maça ulaştı. Anlaşma gereği ${c ? c.name : 'eski kulübüne'} ${money(p.addOn.amt)} bonus ödendi.`, 'transfer', { pid: p.id }); delete p.addOn; } }
  // ön sözleşmeler ve taksitler 1 Temmuz'da
  if (S.date.slice(5) === '07-01') {
    for (const d of S.preDeals || []) { const p = Game.P(d.pid); if (!p || p.club === S.club || !S.club) continue; Game.transferPlayer(p, S.club, 0, d.t.wage, d.t.years, 0); S.status[p.id] = d.t.status; Game.mail('Sportif direktör', `${p.name} aramızda`, `Ön sözleşme imzaladığımız ${p.name} bugün itibarıyla resmen oyuncumuz.`, 'transfer', { pid: p.id }); }
    S.preDeals = [];
    for (const d of S.debts || []) { if (d.left > 0 && S.club) { Game.myClub().balance -= d.each; Game.C(d.to).balance += d.each; d.left--; } }
    S.debts = (S.debts || []).filter(d => d.left > 0);
    for (const d of S.credits || []) { if (d.left > 0 && S.club) { Game.myClub().balance += d.each; Game.C(d.from).balance -= d.each; d.left--; } }
    S.credits = (S.credits || []).filter(d => d.left > 0);
  }
  // kiralıklar sezon sonunda döner
  if (S.date.slice(5) === '06-02') for (const p of Object.values(Game.W.players)) if (p.loan) { const cur = Game.C(p.club), from = Game.C(p.loan.from); if (cur) cur.players = cur.players.filter(id => id !== p.id); if (from) { from.players.push(p.id); p.club = from.id; } p.wage = p.loan.ownerWage; if (cur && cur.id === S.club) delete S.status[p.id]; delete p.loan; }
};
// transferPlayer: bonservis bölünmüş olabilir; sonraki satış payını öde
const _tp = Game.transferPlayer;
Game.transferPlayer = function (p, to, fee, wage, years, paidNow) {
  if (p.sellOn && fee > 0 && p.club) { const cut = fee * p.sellOn.pct / 100; const sc = Game.C(p.sellOn.club); if (sc) sc.balance += cut; const from = Game.C(p.club); from.balance -= cut; if (from.id === Game.S.club) Game.mail('Sportif direktör', 'Sonraki satış payı ödendi', `${p.name} satışından ${sc ? sc.name : 'eski kulübüne'} %${p.sellOn.pct} pay (${money(cut)}) ödendi.`, 'transfer'); delete p.sellOn; }
  const me = Game.S.club; const budgetBefore = me ? Game.myClub().budget : 0;
  _tp(p, to, fee, wage, years);
  if (me && to === me && paidNow != null) Game.myClub().budget = budgetBefore; // bütçe completeDeal'da düşüldü
};

// ---------- satış tarafı ----------
Game.incomingOffer = function (p, buyer, fee, type) {
  const S = Game.S; if (S.offers.some(o => o.pid === p.id && !o.out && o.stage === 'open')) return;
  const inst = fee > 15e6 && rnd() < 0.5 ? 1 + Math.floor(rnd() * 2) : 0;
  const o = { id: S.id++, out: false, pid: p.id, from: buyer, to: S.club, fee: r10k(fee), inst, type: type || 'perm', stage: 'open', date: S.date, round: 0 };
  S.offers.push(o);
  Game.mail(Game.C(buyer).name, `${p.name} için ${o.type === 'loan' ? 'kiralık ' : ''}teklif`, o.type === 'loan' ? `${Game.C(buyer).name}, <b>${p.name}</b>'i sezon sonuna kadar kiralamak istiyor ve maaşının tamamını ödemeyi teklif ediyor. Oyuncunun forma şansı bulması gelişimine katkı sağlar.` : `${Game.C(buyer).name}, <b>${p.name}</b> için <b>${money(o.fee)}</b>${inst ? ` (${inst + 1} taksit)` : ''} teklif etti. Oyuncunun piyasa değeri ${money(Game.marketValue(p))}. Teklif 7 gün geçerli.`, 'offer', { offer: o.id, pid: p.id });
};
Game.respondOffer = function (oid, act, counter) {
  const S = Game.S, o = S.offers.find(x => x.id === oid); if (!o || o.stage !== 'open') return 'Bu teklif artık geçerli değil.';
  const p = Game.P(o.pid); const buyer = Game.C(o.from);
  if (p.club !== S.club) { o.stage = 'dead'; return 'Oyuncu artık kulübünüzde değil.'; }
  if (act === 'accept') {
    if (o.type === 'loan') { o.stage = 'done'; p.loan = { from: S.club, wagePct: 100, ownerWage: p.wage }; Game.myClub().players = Game.myClub().players.filter(id => id !== p.id); buyer.players.push(p.id); p.club = buyer.id; delete S.status[p.id]; S.lineup = null; Game.news(`${p.name} kiralık olarak ${buyer.name}'e gitti`, ''); return `${p.name} sezon sonuna kadar ${buyer.name}'e kiralandı.`; }
    if (rnd() > Game.interest(p, buyer.id) + 0.25) { o.stage = 'dead'; return `Kulüpler anlaştı ancak ${p.name}, ${buyer.name}'e gitmek istemedi. Oyuncu kadroda kalıyor.`; }
    o.stage = 'done'; const spp = Game.payPlan(o.fee, o.inst, o.down); const now = spp.now;
    Game.transferPlayer(p, buyer.id, now, Game.demandsAI(p, buyer.id), 3);
    if (S.transfers[0] && S.transfers[0].pid === p.id) S.transfers[0].fee = o.fee;
    if (o.inst) S.credits = (S.credits || []).concat([{ from: buyer.id, left: o.inst, each: spp.each }]);
    Game.myClub().budget += Math.round(now * 0.75) - Math.round(now * 0.8); // transferPlayer %80 ekledi; yönetim %75 verir
    return `${p.name}, ${money(o.fee)} karşılığında ${buyer.name}'e satıldı. Gelirin %75'i transfer bütçenize eklendi.`;
  }
  if (act === 'reject') { o.stage = 'rejected'; if (p.ps.amb >= 14 && buyer.rep > Game.myClub().rep + 5 && rnd() < 0.55) { p.wantAway = true; p.morale = clamp(p.morale - 14, 0, 100); return `Teklifi reddettiniz. ${p.name} bu karardan çok rahatsız; büyük bir kulübe gitme fırsatını kaçırdığını düşünüyor ve gitmek istediğini söyledi.`; } return 'Teklifi reddettiniz.'; }
  if (act === 'counter') {
    const lim = o.fee * (1.12 + rnd() * 0.3) * (Game.isKey(p) ? 1.1 : 1);
    if (counter <= lim && counter <= buyer.budget * 1.2) { o.fee = r10k(counter); o.round++; return Game.respondOffer(oid, 'accept'); }
    if (o.round < 1 && counter <= lim * 1.25) { o.round++; o.fee = r10k((o.fee + counter) / 2); Game.mail(buyer.name, `${p.name}: yeni teklif`, `${buyer.name} karşı teklifinize yaklaştı: <b>${money(o.fee)}</b>.`, 'offer', { offer: o.id, pid: p.id }); return `${buyer.name} teklifini ${money(o.fee)}'a yükseltti.`; }
    o.stage = 'rejected'; return `${buyer.name} istediğiniz rakamı çok yüksek buldu ve görüşmelerden çekildi.`;
  }
};
Game.demandsAI = (p, cid) => Math.round(Math.max(DB.wageFor(p.value, Game.C(cid).lg, Game.age(p)), p.wage * 1.1) / 50) * 50;
Game.setListed = function (pid, k) { const p = Game.P(pid); if (k === 'list') { p.listed = !p.listed; if (p.listed) { p.morale = clamp(p.morale - (Game.isKey(p) ? 12 : 4), 0, 100); } return p.listed ? `${p.name} transfer listesine kondu. Kulüpler daha düşük teklifle ilgilenebilir.` : `${p.name} transfer listesinden çıkarıldı.`; } if (k === 'loan') { p.loanListed = !p.loanListed; return p.loanListed ? `${p.name} kiralık listesine kondu.` : `${p.name} kiralık listesinden çıkarıldı.`; } };
Game.releaseCost = p => Math.round(p.wage * Math.max(1, Game.contractLeft(p) * 52 + 12) * 0.6 / 1000) * 1000;
Game.releasePlayer = function (pid) { const S = Game.S, p = Game.P(pid), me = Game.myClub(); const cost = Game.releaseCost(p); me.balance -= cost; me.players = me.players.filter(id => id !== p.id); p.club = null; p.free = true; delete S.status[p.id]; S.lineup = null; S.harmony = clamp(S.harmony - (Game.influence(p) > 40 ? 5 : 1), 0, 100); Game.news(`${me.name}, ${p.name}'in sözleşmesini feshetti`, ''); return `${p.name}'in sözleşmesi karşılıklı olarak feshedildi. Tazminat: ${money(cost)}.`; };

// ---------- yapay zekâ transferleri: ihtiyaç, bütçe, itibar ----------
Game.aiTransfers = function () {
  const W = Game.W, S = Game.S; const clubs = Object.values(W.clubs);
  const md = S.date.slice(5); const late = (md >= '08-20' && md <= '09-01') || (md >= '01-24' && md <= '02-01');
  const n = Math.floor((late ? 7 : 3) * rnd() + (late ? 2 : 0.5));
  for (let i = 0; i < n; i++) {
    const buyer = clubs[Math.floor(rnd() * clubs.length)]; if (buyer.id === S.club || buyer.budget < 2e5) continue;
    const sq = Game.squad(buyer.id); if (sq.length > 30) continue;
    const NEED = { GK: 2, CB: 4, LB: 2, RB: 2, DM: 2, CM: 3, AM: 2, LW: 2, RW: 2, ST: 3 };
    const need = Object.keys(NEED).map(pos => { const l = sq.filter(p => p.pos === pos).map(p => p.ca).sort((a, b) => b - a); return { pos, cnt: l.length, v: (l[0] || 0) + (l[1] || 0) * 0.5 - (NEED[pos] - l.length) * 40 }; }).sort((a, b) => a.v - b.v)[0];
    const xi = sq.slice().sort((a, b) => b.ca - a.ca).slice(0, 11); const avg = xi.reduce((s, p) => s + p.ca, 0) / Math.max(1, xi.length);
    const pool = [];
    for (const c of clubs) { if (c.id === buyer.id || c.rep > buyer.rep + 6) continue; for (const pid of c.players) { const p = W.players[pid]; if (p.pos !== need.pos || p.ca < avg - 2 || p.ca > avg + 22 || p.loan) continue; if (c.id === S.club && !p.listed && rnd() < 0.85) continue; const ask = Game.askingPrice(p); if (ask > buyer.budget) continue; pool.push([p, ask]); } if (pool.length > 40) break; }
    for (const p of Object.values(W.players)) if (!p.club && !p.retired && !p.youthOf && p.pos === need.pos && p.ca >= avg - 8 && p.ca <= avg + 15 && rnd() < 0.3) pool.push([p, 0]);
    if (!pool.length) continue;
    pool.sort((a, b) => (b[0].ca - a[0].ca) * 0.6 + (a[1] - b[1]) / 1e6);
    const [p, ask] = pool[Math.floor(rnd() * Math.min(6, pool.length))];
    if (p.club === S.club) { Game.incomingOffer(p, buyer.id, ask * (0.85 + rnd() * 0.25)); continue; }
    if (rnd() > Game.interest(p, buyer.id)) continue;
    Game.transferPlayer(p, buyer.id, ask, Game.demandsAI(p, buyer.id), 2 + Math.floor(rnd() * 3));
    buyer.budget -= ask;
    // kadro şiştiyse en zayıfı sat/serbest bırak
    if (buyer.players.length > 28) { const w = Game.squad(buyer.id).sort((a, b) => a.ca - b.ca)[0]; buyer.players = buyer.players.filter(x => x !== w.id); w.club = null; w.free = true; }
  }
  // kiralıklar: büyük kulüplerin genç yedekleri
  if (rnd() < (late ? 0.5 : 0.15)) { const big = clubs.filter(c => c.rep > 60 && c.id !== S.club)[Math.floor(rnd() * 40)]; if (big) { const y = Game.squad(big.id).filter(p => Game.age(p) <= 21 && !p.loan).sort((a, b) => a.ca - b.ca)[0]; const to = clubs.filter(c => c.rep < big.rep - 15 && c.id !== S.club)[Math.floor(rnd() * 50)]; if (y && to) { y.loan = { from: big.id, wagePct: 100, ownerWage: y.wage }; big.players = big.players.filter(x => x !== y.id); to.players.push(y.id); y.club = to.id; } } }
};
Game.offerCheck = function () {
  const S = Game.S; if (!Game.inWindow() || rnd() > 0.07) return;
  const sq = Game.squad(S.club).filter(p => !p.loan).sort((a, b) => b.ca - a.ca);
  const pool = sq.slice(0, 18).concat(sq.filter(p => p.listed || p.loanListed));
  const p = pool[Math.floor(rnd() * pool.length)]; if (!p) return;
  if (p.loanListed || (Game.age(p) <= 21 && sq.indexOf(p) > 14 && rnd() < 0.4)) { const b = Object.values(Game.W.clubs).filter(c => c.id !== S.club && c.rep < Game.myClub().rep - 5); if (b.length) Game.incomingOffer(p, b[Math.floor(rnd() * b.length)].id, 0, 'loan'); return; }
  const buyers = Object.values(Game.W.clubs).filter(c => c.id !== S.club && c.rep >= Game.myClub().rep - 8 && c.budget > Game.marketValue(p) * 0.8);
  if (!buyers.length) return;
  const b = buyers[Math.floor(rnd() * buyers.length)];
  Game.incomingOffer(p, b.id, Game.marketValue(p) * (p.listed ? 0.7 : 0.85) * (0.85 + rnd() * 0.45));
};
Game.freeAgents = () => Object.values(Game.W.players).filter(p => !p.club && !p.retired && !p.youthOf).sort((a, b) => b.ca - a.ca);
Game.searchPlayers = function (f) {
  const out = []; const q = (f.q || '').toLocaleLowerCase('tr');
  for (const p of Object.values(Game.W.players)) {
    if (p.youthOf || p.retired) continue; if (f.free && p.club) continue; if (p.club === Game.S.club && !f.own) continue;
    if (q && !p.name.toLocaleLowerCase('tr').includes(q)) continue;
    if (f.pos && f.pos !== p.pos && !(f.pos === 'GK' ? false : (p.fit[f.pos] || 0) >= 0.85)) continue;
    const age = Game.age(p); if (f.ageMax && age > f.ageMax) continue; if (f.ageMin && age < f.ageMin) continue;
    if (f.valMax && Game.marketValue(p) > f.valMax) continue;
    if (f.lg && (!p.club || Game.C(p.club).lg !== f.lg)) continue;
    if (f.caMin && p.ca < f.caMin) continue;
    if (f.expiring && (p.contract || 0) > Game.seasonYear()) continue;
    if (f.listed && !p.listed) continue;
    if (f.reach && p.club) { const b = Math.max(0, Game.myClub().budget); if (Game.marketValue(p) > b * 2 + 3e5 || Game.askingPrice(p) > b * 1.4 + 1e5 || Game.interest(p, Game.S.club) < 0.25) continue; }
    out.push(p);
  }
  const s = f.sort || 'ca';
  out.sort((a, b) => s === 'val' ? b.value - a.value : s === 'age' ? Game.age(a) - Game.age(b) : s === 'pot' ? b.pa - a.pa : b.ca - a.ca);
  return out.slice(0, f.limit || 80);
};

// ---------- kulübe uygun oyuncu önerileri ----------
// Bütçe, maaş alanı, oyuncunun gelme isteği ve kadrodaki ihtiyaç birlikte tartılır.
const GRP = { GK: 'GK', CB: 'CB', LB: 'LB', RB: 'RB', DM: 'DM', CM: 'CM', AM: 'AM', LM: 'LW', LW: 'LW', RM: 'RW', RW: 'RW', ST: 'ST', SS: 'ST' };
const NEED = { GK: [1, 2], CB: [2, 4], LB: [1, 2], RB: [1, 2], DM: [1, 2], CM: [2, 3], AM: [1, 2], LW: [1, 2], RW: [1, 2], ST: [1, 3] };
Game.squadNeeds = function (cid) {
  const sq = Game.squad(cid || Game.S.club); const out = {};
  for (const g of Object.keys(NEED)) {
    const l = sq.filter(p => GRP[p.pos] === g || (g !== 'GK' && p.pos !== 'GK' && Object.entries(p.fit || {}).some(([k, v]) => GRP[k] === g && v >= 0.9))).sort((a, b) => b.ca - a.ca);
    const [st, dp] = NEED[g]; const starter = l[st - 1] ? l[st - 1].ca : 0, depth = l[dp - 1] ? l[dp - 1].ca : 0;
    out[g] = { n: l.length, starter, depth, short: Math.max(0, dp - l.length), old: l.slice(0, st).filter(p => Game.age(p) >= 32).length };
  }
  return out;
};
Game.recommend = function (opt) {
  opt = opt || {}; const S = Game.S, me = Game.myClub();
  const sq = Game.squad(S.club); const needs = Game.squadNeeds(S.club);
  const xi = sq.slice().sort((a, b) => b.ca - a.ca).slice(0, 11); const avg = xi.reduce((t, p) => t + p.ca, 0) / Math.max(1, xi.length);
  const wages = sq.reduce((t, p) => t + p.wage, 0) + (Game.staffWages ? Game.staffWages() : 0); const room = Math.max(0, me.wageBudget - wages);
  const budget = Math.max(0, me.budget), myLg = Game.L(me.lg);
  const res = [];
  for (const p of Object.values(Game.W.players)) {
    if (p.youthOf || p.retired || p.club === S.club) continue;
    const g = GRP[p.pos]; if (!g || (opt.pos && GRP[opt.pos] !== g)) continue;
    const age = Game.age(p), young = age <= 21 && p.pa >= avg + 4 && p.ca >= avg - 26; if (age >= 35) continue;
    if (p.ca < avg - 8 && !young) continue;
    if (p.ca > avg + 28) continue;
    const mv = Game.marketValue(p); if (p.club && mv > budget * 1.6 + 2e5) continue;
    const price = p.club ? Game.askingPrice(p) : 0; if (price > budget * 1.1) continue;
    const wage = Game.wageDemand(p, S.club, p.ca >= avg + 6 ? 'key' : young ? 'young' : 'rot'); if (wage > room * 1.1 + 500) continue;
    const intr = Game.interest(p, S.club); if (intr < 0.32) continue;
    const nd = needs[g]; const gain = p.ca - nd.starter, dgain = p.ca - nd.depth;
    if (gain < -2 && dgain < 2 && !young && nd.short === 0) continue;
    let sc = Math.max(gain, 0) * 1.6 + Math.max(dgain, 0) * 0.5 + nd.short * 7 + nd.old * 3 + (young ? (p.pa - p.ca) * 0.25 : 0) + intr * 6 - (budget ? price / budget * 6 : 0) - Math.max(0, age - 28) * 2.6;
    if (!p.club) sc += 3; if ((p.contract || 0) <= Game.seasonYear()) sc += 2;
    const why = [];
    if (nd.short) why.push('Kadroda eksik mevki'); else if (gain >= 3) why.push('İlk 11\'i güçlendirir'); else if (dgain >= 3) why.push('Rotasyon derinliği');
    if (young) why.push('Gelişime açık'); if (nd.old) why.push('Yaşlanan kadroya alternatif');
    if (!p.club) why.push('Bonservissiz'); else if (price <= budget * 0.35) why.push('Bütçeye rahat uyar');
    if ((p.contract || 0) <= Game.seasonYear() && p.club) why.push('Sözleşmesi bitiyor');
    if (intr >= 0.7) why.push('Gelmeye istekli');
    res.push({ p, sc, price, wage, intr, why, grp: g });
  }
  res.sort((a, b) => b.sc - a.sc);
  // aynı mevkiden çok fazla öneri olmasın
  const per = {}, out = [];
  for (const r of res) { per[r.grp] = (per[r.grp] || 0) + 1; if (per[r.grp] > (opt.pos ? 40 : 5)) continue; out.push(r); if (out.length >= (opt.limit || 30)) break; }
  return { list: out, needs, avg: Math.round(avg), budget, room };
};
// ================= canlı pazarlık (alış) =================
// oturum: S.deal = { pid, need, pat, round, log:[], best }
const DEAL_N = ['Sportif direktör', 'Genel menajer', 'Kulüp başkanı'];
Game.dealOpen = function (pid) {
  const S = Game.S, p = Game.P(pid);
  if (!S.club || !p || !p.club || p.club === S.club) return { ok: false, msg: 'Bu oyuncu için kulüple pazarlık yapılamaz.' };
  if (S.offers.some(o => o.out && o.pid === pid && o.stage === 'wait')) return { ok: false, msg: `${p.name} ile anlaşma zaten tamam; transfer dönemi açılınca kadroya katılacak.` };
  if (S.deal && S.deal.pid === pid && S.deal.date === S.date && S.deal.pat > 0) return { ok: true, deal: S.deal };
  const prev = S.offers.find(o => o.out && o.pid === pid && o.stage === 'rejected' && o.season === S.season);
  if (prev && prev.tries >= 3) return { ok: false, msg: `${Game.C(p.club).name} bu sezon artık bu oyuncu için teklif kabul etmiyor.` };
  const seller = Game.C(p.club), buyer = Game.myClub(); const ask = Game.askingPrice(p);
  const rival = seller.lg === buyer.lg && seller.rep >= buyer.rep - 5; const key = Game.isKey(p) && !p.wantAway && !p.listed;
  let need = ask * (rival ? 1.25 : 1) * (key && seller.rep > buyer.rep ? 1.5 : 1) * (0.95 + rnd() * 0.1);
  if (S.date.slice(5) >= '08-25' && S.date.slice(5) <= '09-01' && key) need *= 1.15;
  const neg = Game.mA ? Game.mA('neg') : 10;
  S.deal = { pid, seller: p.club, need, floor: need * (0.86 - (neg - 10) * 0.006), pat: key ? 3 : 4, round: 0, log: [], date: S.date, key, who: DEAL_N[Math.floor(rnd() * 2)], ask };
  S.deal.log.push({ s: 'them', t: key ? `${p.name} bizim için çok önemli bir oyuncu. Satmak gibi bir niyetimiz yok ama dinleriz. Ciddi bir teklifiniz varsa masaya koyun.` : `${p.name} için görüşmeye açığız. Beklentimiz ${money(r10k(ask))} civarında.` });
  return { ok: true, deal: S.deal };
};
// t: { fee, down, inst, sellOn, bonus }
Game.dealPropose = function (t) {
  const S = Game.S, D = S.deal; if (!D) return { res: 'none' };
  const p = Game.P(D.pid), me = Game.myClub(), seller = Game.C(D.seller);
  const pp = Game.payPlan(t.fee, t.inst, t.down);
  if (pp.now > me.budget) return { res: 'err', msg: `Peşinat (${money(pp.now)}) transfer bütçenizi (${money(me.budget)}) aşıyor. Peşin oranını düşürün ya da taksit ekleyin.` };
  const eff = Game.effectiveFee(t.fee, t.inst, t.sellOn, t.down, t.bonus);
  D.round++;
  const desc = `${money(t.fee)}${t.inst ? `, %${Math.round(pp.down * 100)} peşin + ${t.inst} yıl taksit` : ' peşin'}${t.sellOn ? `, %${t.sellOn} sonraki satış` : ''}${t.bonus ? `, ${money(t.bonus)} bonus` : ''}`;
  D.log.push({ s: 'me', t: desc });
  const mk = () => { const o = { id: S.id++, out: true, pid: p.id, seller: D.seller, type: 'perm', fee: r10k(t.fee), inst: t.inst || 0, down: t.inst ? pp.down : 1, sellOn: t.sellOn || 0, bonus: t.bonus || 0, stage: 'contract', date: S.date, due: S.date, tries: 1, season: S.season };
    S.offers.push(o); o.terms = Game.demands(p, o); return o; };
  if (p.clause && t.fee >= p.clause && !t.inst) { const o = mk(); D.done = o.id; D.log.push({ s: 'them', t: `Serbest kalma maddesini ödüyorsunuz, engelleyemeyiz. Oyuncuyla görüşebilirsiniz.` }); return { res: 'accept', offer: o.id }; }
  if (eff >= D.need * 0.995) { const o = mk(); D.done = o.id; D.log.push({ s: 'them', t: pick(['Anlaştık. Oyuncuyla kişisel şartları görüşebilirsiniz.', 'Tamam, bu teklifi kabul ediyoruz. Kolay gelsin.', 'Bu rakamlarla el sıkışabiliriz. Oyuncuyla konuşabilirsiniz.']) }); return { res: 'accept', offer: o.id }; }
  const ratio = eff / D.need;
  if (ratio < 0.6) { D.pat -= 2; D.log.push({ s: 'them', t: pick(['Bu teklif ciddi değil. Zamanımızı boşa harcamayalım.', 'Şaka mı yapıyorsunuz? Bu rakam oyuncunun değerinin çok altında.']) }); }
  else {
    D.pat -= 1;
    // kulüp biraz yaklaşır (taban altına inmez)
    const step = (D.need - eff) * (0.18 + rnd() * 0.12);
    D.need = Math.max(D.floor, D.need - step);
  }
  if (D.pat <= 0) { const prev = S.offers.find(o => o.out && o.pid === p.id && o.stage === 'rejected' && o.season === S.season); if (prev) prev.tries++; else S.offers.push({ id: S.id++, out: true, pid: p.id, seller: D.seller, type: 'perm', fee: t.fee, stage: 'rejected', date: S.date, tries: 1, season: S.season });
    D.log.push({ s: 'them', t: `Görüşmeleri burada bitiriyoruz. ${p.name} satılık değil.` }); D.dead = true; return { res: 'walk' }; }
  // karşı teklif: tercih ettikleri yapı (daha çok peşin, en çok 2 yıl taksit)
  const cin = Math.min(t.inst || 0, 2), cdown = cin ? Math.max(t.inst ? pp.down : 1, 0.5) : 1, cso = Math.max(t.sellOn || 0, D.key ? 15 : 10);
  const f = (cdown + (1 - cdown) * (1 - 0.06 * cin)) + cso / 100 * 0.35;
  const cfee = r10k((D.need - (t.bonus || 0) * 0.45) / f * (1.01 + rnd() * 0.03));
  D.counter = { fee: cfee, inst: cin, down: cdown, sellOn: cso, bonus: t.bonus || 0 };
  const cd = `${money(cfee)}${cin ? `, %${Math.round(cdown * 100)} peşin + ${cin} yıl taksit` : ' peşin'}, %${cso} sonraki satış${t.bonus ? `, ${money(t.bonus)} bonus` : ''}`;
  D.log.push({ s: 'them', t: (ratio > 0.9 ? 'Yaklaştık ama bu yeterli değil. ' : 'Aramızda hâlâ fark var. ') + `Bizim önerimiz: ${cd}.`, c: true });
  return { res: 'counter', counter: D.counter };
};
Game.dealAcceptCounter = function () { const D = Game.S.deal; if (!D || !D.counter) return { res: 'none' }; const c = D.counter; D.need = Math.min(D.need, Game.effectiveFee(c.fee, c.inst, c.sellOn, c.down, c.bonus)); return Game.dealPropose(c); };
const pick = a => a[Math.floor(rnd() * a.length)];

// ================= canlı pazarlık (satış) =================
Game.sellTerms = function (o) { if (o.max == null) { const p = Game.P(o.pid); o.max = o.fee * (1.12 + rnd() * 0.3) * (Game.isKey(p) ? 1.1 : 1); o.pat = 3; } return o; };
// t: { fee, down, inst } — alıcı kulübün maliyeti
Game.sellPropose = function (oid, t) {
  const S = Game.S, o = S.offers.find(x => x.id === oid); if (!o || o.stage !== 'open') return { res: 'err', msg: 'Bu teklif artık geçerli değil.' };
  Game.sellTerms(o); const buyer = Game.C(o.from), p = Game.P(o.pid);
  const cost = Game.effectiveFee(t.fee, t.inst, 0, t.down);
  const maxEff = Game.effectiveFee(o.max, o.inst0 != null ? o.inst0 : o.inst, 0, o.down);
  o.log = o.log || [];
  o.log.push({ s: 'me', t: `${money(t.fee)}${t.inst ? `, %${Math.round(Game.downOf(t.inst, t.down) * 100)} peşin + ${t.inst} yıl taksit` : ' peşin'}` });
  if (cost <= maxEff && t.fee <= buyer.budget * 1.25) { o.fee = r10k(t.fee); o.inst = t.inst || 0; o.down = t.inst ? Game.downOf(t.inst, t.down) : 1; o.log.push({ s: 'them', t: 'Kabul ediyoruz.' }); const msg = Game.respondOffer(oid, 'accept'); return { res: 'accept', msg }; }
  o.pat -= cost > maxEff * 1.45 ? 2 : 1;
  if (o.pat <= 0) { o.stage = 'rejected'; o.log.push({ s: 'them', t: 'Bu rakamlar bizim için çok yüksek. Görüşmelerden çekiliyoruz.' }); return { res: 'walk', msg: `${buyer.name} görüşmelerden çekildi.` }; }
  const prevCost = Game.effectiveFee(o.fee, o.inst, 0, o.down);
  const newCost = Math.min(maxEff, prevCost + (cost - prevCost) * (0.35 + rnd() * 0.2));
  const f = (o.inst ? (Game.downOf(o.inst, o.down) + (1 - Game.downOf(o.inst, o.down)) * (1 - 0.06 * o.inst)) : 1);
  o.fee = r10k(newCost / f);
  o.log.push({ s: 'them', t: `Teklifimizi ${money(o.fee)}${o.inst ? ` (${o.inst} yıl taksitli)` : ''} seviyesine çıkarabiliriz. Daha fazlası zor.`, c: true });
  return { res: 'counter' };
};

})(typeof window !== 'undefined' ? window : globalThis);

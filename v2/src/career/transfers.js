// Menajer 26 — transfers: windows, live deadline day, asking prices, offers (fee, instalments, add-ons, sell-on,
// buy-back, loans with wage split / option / obligation / recall), negotiation state machine, rival bids, medicals,
// completion, rumours, free agents and pre-contracts (T4).
//
// Offer state machine (W.transfers.offers[id].status):
//   pending ──seller──▶ countered ──buyer──▶ pending … (max 3 club rounds, then 'rejected' with cool-off)
//      │                    └──▶ withdrawn
//      ├──▶ rejected (reason text) / notForSale
//      └──▶ agreed ──personal terms──▶ medical ──▶ done   (or terms failed → 'collapsed', medical fail → 'collapsed')
//   outbid: a rival bid beat ours; the buyer has until respondOn to improve.
//   Agreed deals outside a window wait as 'waiting' and complete on the window's first day.
import { clamp, ageOf, money, addDays, daysBetween, seasonOf, seasonEnd, slotOf, squadOf, gauss, feeStep, nextId, year, isHuman, setListed, loanOf } from './util.js';
import { windowsFor, rulesFor, clubWealth, ROLE_TR } from './config.js';
import { playerValue, teamLevel, caOf, paOf, interestIn, rankAtSlot, marketWage, wageDemand } from './valuation.js';
import { payFee, credit, debit, wageBill, init as initFinance } from './finance.js';
import { demand, aiTerms, applyContract, openTalk, deservedRole, endLoan } from './contracts.js';
import { feeDemand, agentOf } from './agents.js';
import { medical } from './injuries.js';
import { mail, news, event } from './events.js';
import { newsText, negoText, para, ek, S as Script, regText, textTx } from './text.js';

// ---------------- windows ----------------
/** Current window for a country (or null). */
export function windowOf(W, countryCode, date = W.date) {
  const md = date.slice(5);
  for (const w of windowsFor(W, countryCode)) if (md >= w.open && md <= w.close) return { ...w, closeDate: `${date.slice(0, 4)}-${w.close}`, openDate: `${date.slice(0, 4)}-${w.open}` };
  return null;
}
export const isOpen = (W, code, date = W.date) => !!windowOf(W, code, date);
export const isDeadlineDay = (W, code, date = W.date) => { const w = windowOf(W, code, date); return !!w && date.slice(5) === w.close; };
/** Next window opening date (for 'waiting' deals and UI). */
export function nextOpening(W, code) {
  for (let i = 0; i < 370; i++) { const d = addDays(W.date, i); if (isOpen(W, code, d)) return d; }
  return null;
}
export function ensure(W) {
  W.transfers = W.transfers || {};
  W.transfers.log = W.transfers.log || []; W.transfers.offers = W.transfers.offers || {}; W.transfers.rumours = W.transfers.rumours || [];
  W.transfers.addons = W.transfers.addons || [];
  W.career = W.career || {};
  if (!W.transfers.clauses && W.players) {
    // once per world: about one contract in five carries a release clause (bigger for stars, smaller at small clubs)
    W.transfers.clauses = 1;
    for (const p of Object.values(W.players)) {
      if (!p.con || p.con.release != null || p.clubId == null || p.con.loan) continue;
      const n = Number(p.id); if (!Number.isFinite(n)) continue;
      const hsh = ((n * 2654435761) >>> 0) / 4294967296;
      if (hsh > 0.2) continue;
      const v = p.value || 0; if (v < 2e5) continue;
      const mul = 1.6 + ((n * 40503) % 100) / 100;
      p.con.release = Math.round(v * mul / 1e5) * 1e5;
    }
  }
  return W.transfers;
}

// ---------------- seller side ----------------
/**
 * Asking price and stance of the selling club.
 * importance: star of the team ×1.7, regular starter ×1.35, squad ×1.1, surplus ×0.85, listed ×0.8, wants away ×0.9;
 * young high-potential ×1.25; rival buyer ×1.3; last 10 days without replacement ×1.15; release clause caps the price.
 */
export function askingPrice(W, p, buyerId = null) {
  const seller = W.clubs[p.clubId];
  const v = Math.max(playerValue(W, p), 25000);
  if (!seller) return { price: 0, notForSale: false, reason: 'Serbest oyuncu' };
  const lvl = teamLevel(W, seller.id); const ca = caOf(p); const rank = rankAtSlot(W, seller.id, p);
  const age = ageOf(W, p);
  let m = 1, reason = '';
  if (rank === 0 && ca >= lvl + 4) { m = 1.7; reason = 'Takımın yıldızı'; } else if (rank <= 1 && ca >= lvl - 4) { m = 1.35; reason = 'İlk 11 oyuncusu'; } else if (rank <= 2) { m = 1.1; reason = 'Kadronun önemli parçası'; } else { m = 0.85; reason = 'Kadroda fazlalık'; }
  if (p.listed && p.listed.transfer) { m = Math.min(m, 0.8); reason = 'Satış listesinde'; }
  if (p.happy && p.happy.wantAway) m *= 0.9;
  if (age <= 21 && paOf(p) >= lvl + 10) { m *= 1.25; reason = reason + ', geleceği parlak'; }
  if (buyerId != null && seller.rivals && seller.rivals.includes(buyerId)) { m *= 1.3; reason = 'Rakip kulübe satış istemiyorlar'; }
  const w = windowOf(W, seller.country);
  if (w && daysBetween(W.date, w.closeDate) <= 10 && rank <= 1) m *= 1.15;
  let price = money(v * m);
  const rc = p.con && p.con.release;
  if (rc && price > rc) price = rc;
  // not for sale: core star of a club, not listed, contract long, buyer smaller or a rival
  const buyer = buyerId != null ? W.clubs[buyerId] : null;
  let nfs = false;
  if (rank === 0 && ca >= lvl + 6 && !(p.listed && p.listed.transfer) && !(p.happy && p.happy.wantAway) && p.con && daysBetween(W.date, p.con.until) > 500) {
    if (buyer && (buyer.rep < seller.rep - 5 || (seller.rivals || []).includes(buyer.id))) nfs = true;
  }
  if (p.lastMove && daysBetween(p.lastMove.date, W.date) < 180) { nfs = true; reason = 'Yeni transfer edildi'; }
  if (rc && buyer) nfs = false;
  return { price, notForSale: nfs, reason, value: v, release: rc || null };
}

/** Effective worth of an offer to the seller (instalments discounted, add-ons and sell-on partly valued). */
export function offerWorth(W, o, p) {
  if (o.kind === 'loan') {
    const L = o.loan || {};
    return (L.fee || 0) + (L.option ? L.option.fee * 0.25 : 0) + (L.obligation ? L.obligation.fee * 0.7 : 0) + (L.wageShare ?? 1) * (p.con ? p.con.wage * 20 : 0);
  }
  const fee = o.fee || 0;
  const inst = o.instalments && o.instalments.n ? o.instalments : null;
  const upfront = inst ? fee * (inst.upfront ?? 0.4) : fee;
  const rest = fee - upfront;
  const months = inst ? inst.n : 0;
  let worth = upfront + rest * (1 - months / 12 * 0.08 / 2);
  for (const a of o.addons || []) worth += a.amount * (a.k === 'apps' ? 0.45 : a.k === 'goals' ? 0.3 : 0.15);
  if (o.sellOn && o.sellOn.pct) worth += o.sellOn.pct * playerValue(W, p) * (ageOf(W, p) <= 23 ? 0.25 : 0.08);
  if (o.buyBack) worth += 0.03 * fee;
  if (o.swap) worth += (o.swap.value || 0) * 0.9;
  return worth;
}

// ---------------- making offers ----------------
const OFFER_DEFAULTS = { kind: 'transfer', fee: 0, instalments: null, addons: [], sellOn: null, buyBack: null, loan: null };

/**
 * Create an offer. o: { pid, to (buyer clubId), kind:'transfer'|'loan'|'free'|'precontract', fee, instalments:{n,upfront},
 *  addons:[{k:'apps'|'goals'|'promotion'|'trophy', n, amount}], sellOn:{pct, profitOnly}, buyBack:{fee, months},
 *  loan:{until, wageShare 0..1, fee, option:{fee}, obligation:{fee, apps}, recall:bool} }
 * @returns {{ok:boolean, msg:string, offer?:object}}
 */
export function makeOffer(W, ctx, o) {
  ensure(W);
  const p = W.players[o.pid]; const buyer = W.clubs[o.to];
  if (!p || !buyer) return { ok: false, msg: 'Geçersiz teklif.' };
  if (p.clubId === o.to) return { ok: false, msg: 'Oyuncu zaten kulübünüzde.' };
  const userBuy = isHuman(W, o.to);
  const kind = p.clubId == null ? 'free' : o.kind || 'transfer';
  const seller = p.clubId != null ? W.clubs[p.clubId] : null;
  // windows: free agents any time; pre-contracts from Jan 1 for players in the last 6 months and a club abroad
  if (kind === 'precontract') {
    if (!p.con || daysBetween(W.date, p.con.until) > 183) return { ok: false, msg: 'Ön sözleşme yalnızca sözleşmesinin son 6 ayındaki oyunculara yapılabilir.' };
    if (seller && seller.country === buyer.country) return { ok: false, msg: 'Ön sözleşme yalnızca yurt dışındaki oyuncularla yapılabilir.' };
  }
  const existing = Object.values(W.transfers.offers).find((x) => x.pid === o.pid && x.to === o.to && ['pending', 'countered', 'agreed', 'outbid', 'terms', 'medical', 'waiting'].includes(x.status));
  if (existing) return { ok: false, msg: 'Bu oyuncu için zaten açık bir teklifiniz var.', offer: existing };
  if (userBuy && kind !== 'free' && kind !== 'precontract') {
    const f = initFinance(W, buyer);
    const nowPay = payableThisSeason(W, o);
    if (nowPay > (f.transferBudget || 0)) return { ok: false, msg: `Bu sezon ödenecek tutar (${para(nowPay)}) transfer bütçenizi aşıyor.` };
  }
  if (kind === 'loan' && (!o.loan || !o.loan.until)) o.loan = Object.assign({ until: seasonEnd(seasonOf(W.date)), wageShare: 1, fee: 0, recall: false }, o.loan || {});
  if (o.sellOn) o.sellOn.pct = clamp(o.sellOn.pct || 0, 0, 0.5);
  const id = 'o' + nextId(W, 'offer');
  const off = Object.assign({}, OFFER_DEFAULTS, o, { id, kind, from: p.clubId, status: kind === 'free' || kind === 'precontract' ? 'agreed' : 'pending', round: 0, created: W.date, history: [], respondOn: addDays(W.date, userBuy ? 1 + Math.floor(ctx.rng() * 2) : 0), buyerUser: !!userBuy, sellerUser: !!(seller && isHuman(W, seller.id)) });
  off.history.push({ by: 'buyer', date: W.date, fee: off.fee, kind });
  W.transfers.offers[id] = off;
  if (off.sellerUser) {
    off.respondOn = addDays(W.date, 3);
    const ta = { s: offerSnap(W, off), d: daysBetween(W.date, off.respondOn) };
    mail(W, ctx, { from: buyer.name, ...offerInMail(ta), tx: textTx('offerIn', ta), kind: 'transferOffer', refs: { offerId: id, playerId: p.id, clubId: buyer.id }, actions: [{ id: 'accept', label: 'Kabul et' }, { id: 'counter', label: 'Karşı teklif' }, { id: 'reject', label: 'Reddet' }] });
    // player reacts to interest from a bigger club
    if (buyer.rep > (seller.rep || 0) + 8) p.happy = Object.assign(p.happy || {}, { bigInterest: W.date, bigClub: buyer.id });
  }
  if (!off.buyerUser) shortlistAlert(W, ctx, off);
  maybeRumour(W, ctx, off);
  if (kind === 'free' || kind === 'precontract') { if (off.buyerUser) { off.termsBy = addDays(W.date, 7); talkMail(W, ctx, off); } return { ok: true, msg: 'Oyuncunun menajeriyle görüşme başladı.', offer: off }; }
  return { ok: true, msg: off.buyerUser ? `Teklifiniz ${seller.name} kulübüne iletildi. Yanıt ${off.respondOn} tarihinde bekleniyor.` : 'Teklif yapıldı.', offer: off };
}
/** Amount payable before Jun 30 (budget check). */
export function payableThisSeason(W, o) {
  if (o.kind === 'loan') return (o.loan && o.loan.fee) || 0;
  const fee = o.fee || 0;
  if (!o.instalments || !o.instalments.n) return fee;
  const up = fee * (o.instalments.upfront ?? 0.4);
  const monthsLeft = clamp(Math.floor(daysBetween(W.date, seasonEnd(seasonOf(W.date))) / 30.4), 0, o.instalments.n);
  return money(up + (fee - up) / o.instalments.n * monthsLeft);
}
export function describeOffer(W, o) { return offerText(offerSnap(W, o)); }
/** The parts of an offer its description needs (names resolved), small enough to keep in a mail. */
function offerSnap(W, o) {
  const s = { pn: W.players[o.pid]?.name || '', fee: o.fee || 0 };
  if (o.kind === 'loan') { const L = o.loan || {}; s.loan = { until: L.until, ws: L.wageShare ?? 1, fee: L.fee || 0, opt: L.option ? L.option.fee : null, obl: L.obligation ? [L.obligation.apps || 0, L.obligation.fee] : null, rc: !!L.recall }; return s; }
  if (o.instalments && o.instalments.n) s.inst = [o.instalments.upfront ?? 0.4, o.instalments.n];
  if ((o.addons || []).length) s.add = o.addons.map((a) => [a.k, a.n || 0, a.amount || 0]);
  if (o.sellOn && o.sellOn.pct) s.so = [o.sellOn.pct, !!o.sellOn.profitOnly];
  if (o.buyBack) s.bb = o.buyBack.fee;
  if (o.swap && W.players[o.swap.pid]) s.sw = [W.players[o.swap.pid].name, o.swap.value || 0];
  return s;
}
/** Offer description in the current career language. */
function offerText(s) {
  const T = (tr, en) => (globalThis.MJ_LANG === 'en' ? en : tr); const parts = [];
  if (s.loan) {
    const L = s.loan; const pct = Math.round(L.ws * 100);
    parts.push(T(`Kiralık (${L.until} tarihine kadar), maaşın %${pct}'ini kiralayan kulüp öder`, `Loan until ${L.until}, the borrowing club pays ${pct}% of the wages`));
    if (L.fee) parts.push(T(`kiralama bedeli ${para(L.fee)}`, `loan fee ${para(L.fee)}`));
    if (L.opt != null) parts.push(T(`satın alma opsiyonu ${para(L.opt)}`, `option to buy for ${para(L.opt)}`));
    if (L.obl) parts.push(T(`${L.obl[0]} maç şartıyla zorunlu satın alma ${para(L.obl[1])}`, `obligation to buy for ${para(L.obl[1])} after ${L.obl[0]} appearances`));
    if (L.rc) parts.push(T('geri çağırma maddesi', 'recall clause'));
  } else {
    parts.push(T(`${s.pn} için ${para(s.fee)} bonservis`, `${para(s.fee)} transfer fee for ${s.pn}`));
    if (s.inst) { const up = Math.round(s.inst[0] * 100); parts.push(T(`%${up} peşin, kalanı ${s.inst[1]} ay taksit`, `${up}% up front, the rest in ${s.inst[1]} monthly instalments`)); }
    for (const [k, n, v] of s.add || []) parts.push(k === 'apps' ? T(`${n} maç sonrası ${para(v)}`, `${para(v)} after ${n} appearances`) : k === 'goals' ? T(`${n} gol sonrası ${para(v)}`, `${para(v)} after ${n} goals`) : k === 'promotion' ? T(`küme çıkarsa ${para(v)}`, `${para(v)} on promotion`) : T(`kupa kazanırsa ${para(v)}`, `${para(v)} if they win a trophy`));
    if (s.so) { const pc = Math.round(s.so[0] * 100); parts.push(s.so[1] ? T(`sonraki satıştan %${pc} (kârdan)`, `${pc}% sell-on clause (of profit)`) : T(`sonraki satıştan %${pc}`, `${pc}% sell-on clause`)); }
    if (s.bb != null) parts.push(T(`geri alım hakkı ${para(s.bb)}`, `buy-back clause ${para(s.bb)}`));
    if (s.sw) parts.push(T(`artı ${s.sw[0]} (takas, değeri ${para(s.sw[1])})`, `plus ${s.sw[0]} (swap, valued at ${para(s.sw[1])})`));
  }
  return parts.join(', ') + '.';
}
// incoming offer mail, kept as offer parts so it reads in the language the career is opened in
function offerInMail(a) {
  const T = (tr, en) => (globalThis.MJ_LANG === 'en' ? en : tr);
  return { subject: T(`${a.s.pn} için teklif: ${para(a.s.fee)}`, `Offer for ${a.s.pn}: ${para(a.s.fee)}`),
    body: offerText(a.s) + T(`\n\nKabul edebilir, reddedebilir ya da karşı teklif yapabilirsiniz. ${a.d} gün içinde yanıt bekleniyor.`, `\n\nYou can accept, reject or make a counter-offer. A reply is expected within ${a.d} days.`) };
}
regText('offerIn', offerInMail);

// ---------------- seller decision ----------------
/**
 * AI seller decides. Returns {action:'accept'|'counter'|'reject'|'notForSale', reason, counter?}
 * Accept when worth ≥ asking; counter between 70% and 100% (at asking, sometimes demanding a sell-on for academy
 * products); reject below 70% with a readable reason. Release clause met → must accept.
 */
export function sellerDecision(W, o, rng) {
  const p = W.players[o.pid];
  const a = askingPrice(W, p, o.to);
  if (o.kind !== 'loan' && a.release && o.fee >= a.release) return { action: 'accept', reason: 'Serbest kalma maddesi karşılandı' };
  if (a.notForSale) return { action: 'notForSale', reason: a.reason || 'Satılık değil' };
  if (o.kind === 'loan') {
    const seller = W.clubs[p.clubId]; const lvl = teamLevel(W, seller.id);
    const age = ageOf(W, p);
    const core = rankAtSlot(W, seller.id, p) <= 1 && caOf(p) >= lvl - 4;
    if (core) return { action: 'reject', reason: 'Takımın önemli oyuncusu; kiralık verilmez' };
    const worth = offerWorth(W, o, p);
    const want = (p.con ? p.con.wage * 20 * (age <= 21 ? 0.6 : 0.85) : 0);
    // youngsters: parent wants playing time at a decent level
    if (age <= 22 && W.clubs[o.to] && rankAtSlot(W, o.to, p) > 1) return { action: 'reject', reason: 'Oyuncunun düzenli oynaması gerekiyor' };
    if (worth >= want) return { action: 'accept', reason: 'Kiralık şartları uygun' };
    return { action: 'counter', reason: 'Maaşın daha büyük kısmını ödemeniz gerekiyor', counter: { loan: Object.assign({}, o.loan, { wageShare: clamp((o.loan.wageShare ?? 0.5) + 0.25, 0, 1) }) } };
  }
  const worth = offerWorth(W, o, p);
  const ratio = worth / Math.max(1, a.price);
  if (ratio >= 1) return { action: 'accept', reason: 'Teklif beklentiyi karşılıyor' };
  if (ratio >= 0.7 && o.round < 3) {
    const academy = p.youthIntake && p.clubId === (W.players[o.pid].con?.clubId ?? p.clubId);
    const counter = { fee: money(Math.max(a.price, o.fee * 1.05)) };
    if (academy && !(o.sellOn && o.sellOn.pct) && ageOf(W, p) <= 23) { counter.sellOn = { pct: 0.2, profitOnly: false }; counter.fee = money(a.price * 0.92); return { action: 'counter', reason: 'Altyapısından yetiştirdiği için %20 sonraki satış payı istiyor', counter }; }
    return { action: 'counter', reason: `${a.reason}; ${para(counter.fee)} istiyorlar`, counter };
  }
  void rng;
  return { action: 'reject', reason: ratio < 0.4 ? 'Teklif çok düşük bulundu' : `${a.reason}; teklif yetersiz` };
}

function sellerName(W, o) { return o.from != null ? W.clubs[o.from].name : 'Oyuncu'; }

/** Apply the seller's decision to an offer (shared by AI sellers and the user's response). */
function applyDecision(W, ctx, o, d) {
  const p = W.players[o.pid];
  o.round++;
  o.history.push({ by: 'seller', date: W.date, action: d.action, reason: d.reason, counter: d.counter || null });
  o.reason = d.reason;
  const seller = W.clubs[o.from];
  const dirCtx = { kulup: seller ? seller.name : '', oyuncu: p.name, ucret: para(d.counter?.fee || o.fee), karsiTeklif: d.counter && d.counter.fee ? para(d.counter.fee) : '' };
  if (d.action === 'accept') {
    o.status = 'agreed';
    o.dirText = negoText('directorAccept', dirCtx, 'Anlaştık.');
    o.termsBy = addDays(W.date, 7);
    if (o.buyerUser) talkMail(W, ctx, o, `${o.dirText}\n${seller.name}, teklifinizi kabul etti (${d.reason}).`);
  } else if (d.action === 'outbid') {
    o.status = 'outbid'; o.counter = d.counter; o.respondOn = addDays(W.date, 1);
    if (o.buyerUser) mail(W, ctx, { from: seller.name, subject: `${p.name}: rakip teklif önde`, body: `${d.reason}. Teklifinizi 1 gün içinde yükseltmezseniz oyuncu rakibe gidecek.`, kind: 'transferReply', refs: { offerId: o.id, playerId: p.id }, actions: [{ id: 'acceptCounter', label: 'Rakamı karşıla' }, { id: 'withdraw', label: 'Vazgeç' }] });
  } else if (d.action === 'counter') {
    o.status = 'countered'; o.counter = d.counter;
    o.dirText = negoText('directorCounter', dirCtx, 'Rakam düşük.');
    o.respondOn = addDays(W.date, 3);
    if (o.buyerUser) mail(W, ctx, { from: seller.name, subject: `${p.name}: karşı teklif`, body: `${o.dirText}\n${d.reason}. Karşı teklif: ${describeOffer(W, Object.assign({}, o, d.counter))}`, kind: 'transferReply', refs: { offerId: o.id, playerId: p.id }, actions: [{ id: 'acceptCounter', label: 'Kabul et' }, { id: 'revise', label: 'Yeni teklif' }, { id: 'withdraw', label: 'Vazgeç' }] });
  } else {
    o.status = d.action === 'notForSale' ? 'notForSale' : 'rejected';
    o.dirText = negoText(d.action === 'notForSale' ? 'directorNotForSale' : 'directorReject', dirCtx, 'Kabul etmiyoruz.');
    o.coolUntil = addDays(W.date, 14);
    if (o.buyerUser) mail(W, ctx, { from: seller.name, subject: `${p.name}: teklif reddedildi`, body: `${o.dirText}\nGerekçe: ${d.reason}.`, kind: 'transferReply', refs: { offerId: o.id, playerId: p.id } });
  }
}

// ---------------- blocking contract-talk message ----------------
/** Offer states in which the user still owes the player's agent an answer (Devam waits). */
export const TALK_OPEN = ['agreed', 'terms', 'medical'];
/**
 * Clubs agreed on a user's purchase: one blocking inbox message "Sözleşme görüşmesi: <oyuncu>". Devam stays shut
 * (game.continueGen asks blockingMail) until the talks end: signed, agent walked, medical decided or deal cancelled.
 */
export function talkMail(W, ctx, o, lead = '') {
  ensure(W);
  if (!o || !o.buyerUser || o.talkMailId) return null;
  const p = W.players[o.pid]; const seller = o.from != null ? W.clubs[o.from] : null;
  const a = agentOf(W, p);
  const body = `${lead ? lead + '\n\n' : ''}${seller ? `${seller.name} ile bonservis konusunda anlaştık: ${describeOffer(W, o)}` : `${p.name} serbest oyuncu; bonservis ödenmeyecek.`}\n\nŞimdi ${a ? `menajeri ${a.name}` : 'oyuncunun menajeri'} ile maaş, süre, primler, serbest kalma maddesi ve rol sözünü konuşmalısın. Bu görüşme sonuçlanmadan Devam edemezsin: anlaşabilir, menajer masadan kalkabilir ya da transferden vazgeçebilirsin.`;
  const m = mail(W, ctx, { from: seller ? seller.name : (a ? `Menajer ${a.name}` : 'Menajer'), subject: `Sözleşme görüşmesi: ${p.name}`, body, kind: 'contractTalk', stop: true, important: true, block: 'terms',
    refs: { offerId: o.id, playerId: p.id, clubId: o.from }, actions: [{ id: 'talk', label: 'Görüşmeye başla' }, { id: 'cancel', label: 'Transferden vazgeç' }] });
  o.talkMailId = m.id;
  W.transfers.blocking = (W.transfers.blocking || []).filter((b) => b.offerId !== o.id).concat([{ mailId: m.id, offerId: o.id }]);
  return m;
}
/** The first unresolved blocking message (or null). Resolved ones are pruned and their mail marked done. */
export function blockingMail(W) {
  const L = W.transfers && W.transfers.blocking; if (!L || !L.length) return null;
  let hit = null; const keep = [];
  for (const b of L) {
    const o = W.transfers.offers[b.offerId];
    const m = (W.inbox || []).find((x) => x.id === b.mailId);
    if (o && m && TALK_OPEN.includes(o.status)) { keep.push(b); if (!hit) hit = m; } else if (m) { m.done = true; m.block = null; }
  }
  W.transfers.blocking = keep;
  return hit;
}

/** Buyer (user) revises after a counter or rejection. */
export function reviseOffer(W, ctx, offerId, changes) {
  const o = W.transfers.offers[offerId];
  if (!o || !['countered', 'outbid', 'rejected'].includes(o.status)) return { ok: false, msg: 'Bu teklif değiştirilemez.' };
  if (o.status === 'rejected' && o.coolUntil > W.date && o.round >= 3) return { ok: false, msg: 'Kulüp bir süre bu oyuncu için görüşmek istemiyor.' };
  Object.assign(o, changes);
  if (W.me && o.buyerUser) {
    const f = W.clubs[o.to].finance; const nowPay = payableThisSeason(W, o);
    if (nowPay > f.transferBudget) return { ok: false, msg: 'Bu teklif transfer bütçenizi aşıyor.' };
  }
  o.status = 'pending'; o.respondOn = addDays(W.date, 1);
  o.history.push({ by: 'buyer', date: W.date, fee: o.fee, changes });
  return { ok: true, msg: 'Yeni teklif iletildi.', offer: o };
}
export function acceptCounter(W, ctx, offerId) {
  const o = W.transfers.offers[offerId];
  if (!o || !['countered', 'outbid'].includes(o.status)) return { ok: false, msg: 'Karşı teklif yok.' };
  if (o.buyerUser && payableThisSeason(W, Object.assign({}, o, o.counter)) > (W.clubs[o.to].finance.transferBudget || 0)) return { ok: false, msg: 'Bu rakam transfer bütçenizi aşıyor.' };
  Object.assign(o, o.counter); o.counter = null; o.status = 'agreed'; o.termsBy = addDays(W.date, 7);
  o.history.push({ by: 'buyer', date: W.date, action: 'acceptCounter' });
  if (o.buyerUser) talkMail(W, ctx, o, `${W.clubs[o.from]?.name || 'Kulüp'} ile karşı teklif üzerinden anlaştınız.`);
  return { ok: true, msg: 'Kulüpler anlaştı. Kişisel şartlara geçebilirsiniz.', offer: o };
}
export function withdraw(W, offerId) {
  const o = W.transfers.offers[offerId]; if (!o) return { ok: false, msg: 'Teklif yok.' };
  o.status = 'withdrawn'; return { ok: true, msg: 'Tekliften çekildiniz.' };
}

/** User (as seller) responds to an AI bid: 'accept' | 'reject' | {counter:{fee,...}} */
export function respondAsSeller(W, ctx, offerId, action, counter = null) {
  const o = W.transfers.offers[offerId];
  if (!o || !o.sellerUser || !['pending', 'countered'].includes(o.status)) return { ok: false, msg: 'Yanıt verilebilecek teklif yok.' };
  const p = W.players[o.pid];
  if (action === 'reject') {
    o.status = 'rejected'; o.history.push({ by: 'seller', date: W.date, action: 'reject' });
    // blocking a move to a much bigger club unsettles ambitious players (resolvable: talk/promise/new contract)
    const buyer = W.clubs[o.to], seller = W.clubs[o.from];
    if (buyer.rep >= seller.rep + 10 && (p.hid?.amb ?? 10) >= 12) p.happy = Object.assign(p.happy || {}, { blocked: { until: addDays(W.date, 60), clubId: buyer.id } });
    return { ok: true, msg: 'Teklifi reddettiniz.' };
  }
  if (action === 'accept') { o.status = 'agreed'; o.history.push({ by: 'seller', date: W.date, action: 'accept' }); return { ok: true, msg: 'Teklifi kabul ettiniz. Oyuncu kişisel şartları görüşecek.', offer: o }; }
  if (counter) {
    o.status = 'countered'; o.counter = counter; o.round++; o.respondOn = addDays(W.date, 1);
    o.history.push({ by: 'seller', date: W.date, action: 'counter', counter });
    return { ok: true, msg: 'Karşı teklifiniz iletildi.' };
  }
  return { ok: false, msg: 'Geçersiz yanıt.' };
}
/** AI buyer's reaction to the user's counter: accept if ≤ its max (value × need factor), else improve once or walk. */
function aiBuyerReact(W, ctx, o) {
  const p = W.players[o.pid]; const max = o.maxFee || playerValue(W, p) * 1.35;
  const want = o.counter.fee || o.fee;
  if (want <= max) { Object.assign(o, o.counter); o.status = 'agreed'; o.history.push({ by: 'buyer', action: 'acceptCounter', date: W.date }); }
  else if (o.round < 3 && o.fee < max) { o.fee = money(Math.min(max, (o.fee + want) / 2)); o.status = 'pending'; o.respondOn = addDays(W.date, 2); mail(W, ctx, { from: W.clubs[o.to].name, subject: `${p.name} için yeni teklif: ${para(o.fee)}`, body: describeOffer(W, o), kind: 'transferOffer', refs: { offerId: o.id, playerId: p.id } }); }
  else { o.status = 'withdrawn'; mail(W, ctx, { from: W.clubs[o.to].name, subject: `${p.name}: teklif geri çekildi`, body: `${W.clubs[o.to].name} istediğiniz bedeli karşılamayacağını bildirdi.`, kind: 'transfer', stop: false }); }
}

// ---------------- personal terms, medical, completion ----------------
/** User: open personal terms for an agreed offer. */
export function startTerms(W, ctx, offerId) {
  const o = W.transfers.offers[offerId];
  if (!o || o.status !== 'agreed' || !o.buyerUser) return { ok: false, msg: 'Önce kulüplerin anlaşması gerekiyor.' };
  const r = openTalk(W, ctx, o.pid, o.to, o.kind === 'free' ? 'free' : o.kind === 'precontract' ? 'precontract' : o.kind === 'loan' ? 'loan' : 'transfer', { fee: o.fee, offerId });
  if (!r.ok) { o.status = 'collapsed'; o.reason = r.msg; return r; }
  o.status = 'terms'; o.talkId = r.talk.id;
  return r;
}
/** User: personal terms agreed → validate wage budget → medical. */
export function finishTerms(W, ctx, offerId) {
  const o = W.transfers.offers[offerId]; const t = o && W.career.talks[o.talkId];
  if (!o || !t || t.status !== 'accepted') return { ok: false, msg: 'Kişisel şartlar henüz kabul edilmedi.' };
  const club = W.clubs[o.to]; const f = club.finance;
  const share = o.kind === 'loan' ? (o.loan.wageShare ?? 1) : 1;
  if (wageBill(W, club.id) + t.agreed.wage * share > (f.wageBudget || 0) * 1.0 + 1) return { ok: false, msg: 'Yönetim bu maaşı onaylamıyor: haftalık maaş bütçesi aşılıyor. Bütçe kaydırabilir ya da maaşı düşürmeyi deneyebilirsiniz.' };
  o.terms = t.agreed;
  return runMedical(W, ctx, o);
}
function runMedical(W, ctx, o) {
  const p = W.players[o.pid];
  const m = medical(W, p, ctx.rng);
  o.medical = m;
  if (m.verdict === 'fail') { o.status = 'collapsed'; o.reason = m.text; if (o.buyerUser) mail(W, ctx, { from: 'Sağlık ekibi', subject: `${p.name}: sağlık kontrolü`, body: m.text, kind: 'medical', refs: { offerId: o.id } }); return { ok: false, msg: m.text, medical: m }; }
  if (m.verdict === 'concern' && o.buyerUser) { o.status = 'medical'; mail(W, ctx, { from: 'Sağlık ekibi', subject: `${p.name}: sağlık kontrolünde risk`, body: m.text, kind: 'medical', refs: { offerId: o.id }, actions: [{ id: 'proceed', label: 'Devam et' }, { id: 'renegotiate', label: 'Bedeli %15 düşürmeyi dene' }, { id: 'withdraw', label: 'Vazgeç' }] }); return { ok: true, msg: m.text, medical: m, needsDecision: true }; }
  return completeOrWait(W, ctx, o);
}
/** User decision after a medical concern. */
export function medicalDecision(W, ctx, offerId, choice) {
  const o = W.transfers.offers[offerId]; if (!o || o.status !== 'medical') return { ok: false, msg: 'Karar bekleyen sağlık kontrolü yok.' };
  if (choice === 'withdraw') { o.status = 'withdrawn'; return { ok: true, msg: 'Transferden vazgeçtiniz.' }; }
  if (choice === 'renegotiate' && o.kind !== 'loan' && o.from != null) {
    const accept = ctx.rng() < 0.55;
    if (!accept) { o.status = 'collapsed'; o.reason = 'Satıcı kulüp bedeli düşürmeyi reddetti ve görüşmeleri kesti.'; return { ok: false, msg: o.reason }; }
    o.fee = money(o.fee * 0.85);
  }
  return completeOrWait(W, ctx, o);
}
function completeOrWait(W, ctx, o) {
  const buyer = W.clubs[o.to]; const p = W.players[o.pid];
  if (o.kind === 'precontract') { o.status = 'waiting'; p.preContract = { to: o.to, terms: o.terms, offerId: o.id }; return { ok: true, msg: `${p.name} ile ön sözleşme imzalandı; ${p.con.until} sonrası kulübünüze katılacak.` }; }
  if (o.kind !== 'free' && !isOpen(W, buyer.country)) { o.status = 'waiting'; o.completeOn = nextOpening(W, buyer.country); return { ok: true, msg: `Anlaşma tamam; transfer dönemi açıldığında (${o.completeOn}) resmileşecek.` }; }
  return complete(W, ctx, o);
}

/** Move the player and settle all money. */
export function complete(W, ctx, o) {
  ensure(W);
  const p = W.players[o.pid]; const buyer = W.clubs[o.to]; const seller = o.from != null ? W.clubs[o.from] : null;
  if (!p || !buyer || (seller && p.clubId !== seller.id)) { o.status = 'collapsed'; o.reason = 'Oyuncu artık bu kulüpte değil.'; return { ok: false, msg: o.reason }; }
  const terms = o.terms || aiTerms(W, p, buyer, o.kind === 'loan' ? 'loan' : o.kind === 'free' ? 'free' : 'transfer', o.fee) || demand(W, p, buyer, 'transfer', o.fee);
  if (seller) {
    seller.squad = seller.squad.filter((x) => x !== p.id);
    seller.youthSquad = (seller.youthSquad || []).filter((x) => x !== p.id);
    if (seller.aiWin) seller.aiWin.next = null; // a sale creates a need: the selling club re-plans at once
  }
  if (o.kind === 'loan') {
    const L = o.loan;
    if (L.fee) { debit(buyer, 'loans', L.fee); credit(seller, 'loans', L.fee); }
    seller.loanedOut = seller.loanedOut || []; seller.loanedOut.push(p.id);
    // T1 schema: the loan lives on the (parent-club) contract; the player's clubId becomes the borrower
    const optFee = typeof L.option === 'number' ? L.option : L.option && L.option.fee != null ? L.option.fee : null;
    const ob = L.obligation && typeof L.obligation === 'object' ? L.obligation : null;
    p.con = p.con || { wage: terms.wage, until: L.until, role: 'rotation', bonuses: {}, release: null };
    p.con.loan = { fromClubId: seller.id, until: L.until, wageShare: L.wageShare ?? 1, fee: L.fee || 0, option: optFee, obligation: !!L.obligation, recall: !!L.recall,
      toClubId: buyer.id, since: W.date, apps: 0, offerId: o.id, obligationApps: ob ? ob.apps || 0 : 0, obligationFee: ob ? ob.fee : L.obligation ? optFee : null };
    p.loanRole = terms.role || deservedRole(W, p, buyer);
  } else {
    if (o.fee > 0) {
      payFee(W, buyer, seller, o.fee, o.instalments);
      if (buyer.finance) buyer.finance.transferBudget = Math.max(0, (buyer.finance.transferBudget || 0) - (o.buyerUser ? payableThisSeason(W, o) : o.fee)); // AI clubs spend their budget too
      if (seller) {
        // sell-on clauses owed by the seller on this sale
        for (const so of p.sellOn || []) {
          if (so.clubId === buyer.id) continue;
          const base = so.profitOnly ? Math.max(0, o.fee - (so.base || 0)) : o.fee;
          const amt = money(base * so.pct);
          if (amt > 0 && W.clubs[so.clubId]) { debit(seller, 'transfers', amt); credit(W.clubs[so.clubId], 'other', amt); }
        }
        if (seller.finance) seller.finance.transferBudget = Math.min(Math.max(seller.finance.transferBudget || 0, (seller.finance.model?.revenue || 0) * 0.6), (seller.finance.transferBudget || 0) + money(o.fee * (seller.finance.salesShare ?? 0.5)));
      }
    }
    if (o.swap && o.swap.pid != null && seller) swapPart(W, o, buyer, seller);
    p.sellOn = o.sellOn && o.sellOn.pct && seller ? [{ clubId: seller.id, pct: o.sellOn.pct, profitOnly: !!o.sellOn.profitOnly, base: o.fee }] : [];
    p.buyBack = o.buyBack && seller ? { clubId: seller.id, fee: o.buyBack.fee, until: addDays(W.date, (o.buyBack.months || 24) * 30) } : null;
    for (const a of o.addons || []) W.transfers.addons.push({ pid: p.id, from: seller ? seller.id : null, to: buyer.id, k: a.k, n: a.n, amount: a.amount, progress: 0, done: false, since: W.date });
    applyContract(W, p, buyer.id, terms, o.kind);
    setListed(p, null); p.happy = Object.assign({}, p.happy, { wantAway: false, blocked: null, settledFrom: W.date });
  }
  p.lastMove = { from: seller ? seller.id : null, to: buyer.id, date: W.date };
  p.clubId = buyer.id; buyer.squad.push(p.id); p.preContract = null;
  p.newArrival = W.date; p.morale = clamp((p.morale ?? 60) + 5, 0, 100);
  buyer.dyn = buyer.dyn || {}; buyer.dyn.gel = clamp((buyer.dyn.gel ?? 0.8) - 0.04, 0.4, 1);
  o.status = 'done'; o.done = W.date;
  const rec = { date: W.date, season: seasonOf(W.date), pid: p.id, name: p.name, age: ageOf(W, p), ca: Math.round(caOf(p)), from: seller ? seller.id : null, to: buyer.id, fee: o.kind === 'loan' ? (o.loan.fee || 0) : o.fee, kind: o.kind, value: playerValue(W, p) };
  W.transfers.log.push(rec);
  if (W.transfers.log.length > 6000) W.transfers.log.splice(0, 1000);
  // news
  const big = o.fee >= 3e6 || (buyer.rep >= 70) || o.buyerUser || o.sellerUser;
  if (big) {
    const isRecord = o.kind === 'transfer' && o.fee > (buyer.recordFee || 0) && o.fee >= 1e6;
    if (isRecord) buyer.recordFee = o.fee;
    const path = o.kind === 'loan' ? 'news.transfer.loan' : o.kind === 'free' || o.kind === 'precontract' ? 'news.transfer.free' : isRecord ? 'news.transfer.record' : 'news.transfer.done';
    const nctx = { kulup: buyer.name, yeniKulup: buyer.name, eskiKulup: seller ? seller.name : 'serbest', satici: seller ? seller.name : '', oyuncu: p.name, ucret: para(o.fee || 0), yas: String(ageOf(W, p)), mevki: p.pos[0], sure: String(terms.years || 1), maas: para(terms.wage || 0) };
    news(W, ctx, Object.assign({ kind: 'transfer', clubIds: [buyer.id, seller ? seller.id : null].filter((x) => x != null), playerIds: [p.id], importance: o.buyerUser || o.sellerUser ? 2 : o.fee >= 2e7 ? 2 : 1 }, newsText(path, nctx, `${p.name} ${ek(buyer.name, 'a')} geçti`)));
  }
  if (o.buyerUser) {
    let quote = '';
    try { quote = Script().signingQuote(ageOf(W, p) <= 21 ? 'young' : ageOf(W, p) >= 31 ? 'veteran' : caOf(p) >= teamLevel(W, buyer.id) + 6 ? 'star' : 'general', { oyuncu: p.name, kulup: buyer.name }) || ''; } catch (e) { quote = ''; }
    mail(W, ctx, { from: 'Sportif direktörlük', subject: `${p.name} resmen kulübümüzde`, body: `${describeOffer(W, o)}\nSözleşme: ${terms.years || 1} yıl, haftalık ${para(terms.wage || 0)}, rol: ${ROLE_TR[terms.role] || '-'}.${quote ? `\n\n"${typeof quote === 'string' ? quote : quote.t || ''}"` : ''}`, kind: 'transfer', stop: false, important: true, refs: { playerId: p.id } });
  }
  if (o.sellerUser) mail(W, ctx, { from: 'Sportif direktörlük', subject: `${p.name} satıldı`, body: `${p.name}, ${describeOffer(W, o)} ile ${buyer.name} kulübüne transfer oldu.`, kind: 'transfer', stop: false, important: true, refs: { playerId: p.id } });
  // other open offers for this player die
  for (const x of Object.values(W.transfers.offers)) if (x !== o && x.pid === p.id && ['pending', 'countered', 'agreed', 'terms', 'outbid', 'medical'].includes(x.status)) { x.status = 'collapsed'; x.reason = `${p.name} başka bir kulübe transfer oldu.`; if (x.buyerUser) mail(W, ctx, { from: 'Sportif direktörlük', subject: `${p.name} başka kulübe gitti`, body: x.reason, kind: 'transfer', stop: false }); }
  event(W, ctx, 'transfer', rec);
  return { ok: true, msg: `${p.name} transferi tamamlandı.`, record: rec };
}

/**
 * Player-plus-cash: the buyer's player named in o.swap goes to the seller on his current contract. If he has left
 * the buyer meanwhile, his agreed value is paid in cash instead.
 */
function swapPart(W, o, buyer, seller) {
  const q = W.players[o.swap.pid];
  if (!q || q.clubId !== buyer.id || (q.con && q.con.loan)) { const v = o.swap.value || 0; if (v > 0) { debit(buyer, 'transfers', v); credit(seller, 'transfers', v); } return; }
  buyer.squad = buyer.squad.filter((x) => x !== q.id); buyer.youthSquad = (buyer.youthSquad || []).filter((x) => x !== q.id);
  seller.squad.push(q.id); q.clubId = seller.id; if (q.con) q.con.clubId = seller.id;
  setListed(q, null); q.lastMove = { from: buyer.id, to: seller.id, date: W.date }; q.newArrival = W.date;
  W.transfers.log.push({ date: W.date, season: seasonOf(W.date), pid: q.id, name: q.name, age: ageOf(W, q), ca: Math.round(caOf(q)), from: buyer.id, to: seller.id, fee: o.swap.value || 0, kind: 'swap', value: playerValue(W, q) });
}

// ---------------- AI-to-AI quick deal ----------------
/** Whole deal between AI clubs in one step (seller decision → terms → medical → completion). */
export function aiDeal(W, ctx, o) {
  const r = makeOffer(W, ctx, o);
  if (!r.ok) return r;
  const off = r.offer;
  if (off.sellerUser) return { ok: true, pending: true, offer: off };
  if (off.status === 'pending') {
    let d = sellerDecision(W, off, ctx.rng);
    if (d.action === 'counter' && d.counter && d.counter.fee && d.counter.fee <= (o.maxFee || 0)) { Object.assign(off, d.counter); d = { action: 'accept', reason: 'Karşı teklif kabul edildi' }; }
    else if (d.action === 'counter' && d.counter && d.counter.loan) { Object.assign(off, d.counter); d = { action: 'accept', reason: 'Kiralık şartları kabul edildi' }; }
    if (d.action !== 'accept') { off.status = d.action === 'notForSale' ? 'notForSale' : 'rejected'; off.reason = d.reason; return { ok: false, msg: d.reason, offer: off }; }
    off.status = 'agreed';
  }
  const p = W.players[off.pid]; const buyer = W.clubs[off.to];
  const terms = aiTerms(W, p, buyer, off.kind === 'loan' ? 'loan' : off.kind === 'free' ? 'free' : 'transfer', off.fee, { relax: !!o.relax });
  if (!terms) { off.status = 'collapsed'; off.reason = 'Kişisel şartlarda anlaşılamadı'; return { ok: false, msg: off.reason }; }
  off.terms = terms;
  const m = medical(W, p, ctx.rng);
  if (m.verdict === 'fail' || (m.verdict === 'concern' && ctx.rng() < 0.5)) { off.status = 'collapsed'; off.reason = 'Sağlık kontrolü'; return { ok: false, msg: off.reason }; }
  return complete(W, ctx, off);
}

// ---------------- rumours & alerts ----------------
function maybeRumour(W, ctx, o) {
  const p = W.players[o.pid]; const buyer = W.clubs[o.to];
  const notable = (o.fee || 0) >= 2e6 || buyer.rep >= 65 || o.buyerUser || o.sellerUser;
  if (!notable || ctx.rng() > 0.5) return;
  W.transfers.rumours.push({ date: W.date, pid: p.id, clubId: buyer.id, fromId: p.clubId, truth: 0.8, src: 'gazete' });
  if (W.transfers.rumours.length > 300) W.transfers.rumours.splice(0, 100);
  const userRel = W.me && W.me.clubId != null && p.clubId === W.me.clubId;
  if (userRel) news(W, ctx, Object.assign({ kind: 'rumour', clubIds: [buyer.id, p.clubId], playerIds: [p.id] }, newsText('news.transfer.rumourOut', { kulup: W.clubs[p.clubId].name, talipKulup: buyer.name, oyuncu: p.name }, `${buyer.name} ${p.name} için devrede`)));
}
/** Fake rumours (weekly) — about 1 in 4 rumours is false; the UI can show a "güvenilirlik" chip. */
export function weeklyRumours(W, ctx) {
  ensure(W);
  const rng = ctx.rng;
  const ids = Object.keys(W.players);
  for (let i = 0; i < 4; i++) {
    const p = W.players[ids[Math.floor(rng() * ids.length)]];
    if (!p || p.clubId == null) continue;
    const from = W.clubs[p.clubId];
    const cands = Object.values(W.clubs).filter((c) => c.id !== from.id && c.rep >= from.rep - 5 && c.rep <= from.rep + 25);
    if (!cands.length) continue;
    const to = cands[Math.floor(rng() * cands.length)];
    W.transfers.rumours.push({ date: W.date, pid: p.id, clubId: to.id, fromId: from.id, truth: 0.25, src: 'sosyal medya' });
    if (W.me && W.me.clubId != null && p.clubId === W.me.clubId) {
      news(W, ctx, Object.assign({ kind: 'rumour', clubIds: [to.id, from.id], playerIds: [p.id] }, newsText('news.transfer.rumourOut', { kulup: from.name, talipKulup: to.name, oyuncu: p.name }, `${to.name} ${p.name} ile ilgileniyor`)));
      p.happy = Object.assign(p.happy || {}, { rumour: W.date });
    }
  }
}
function shortlistAlert(W, ctx, o) {
  const sl = (W.ui && W.ui.shortlist) || [];
  if (!sl.includes(o.pid) || !W.me || W.me.clubId == null) return;
  const p = W.players[o.pid];
  mail(W, ctx, { from: 'Gözlem ekibi', subject: `Takip listesi: ${p.name} için rakip teklif`, body: `${W.clubs[o.to].name}, ${p.name} için ${p.clubId != null ? W.clubs[p.clubId].name + ' kulübüne teklif yaptı' : 'görüşmelere başladı'}. Harekete geçmek istiyorsanız acele edin.`, kind: 'shortlist', stop: false, important: true, refs: { playerId: p.id } });
}

// ---------------- daily processing ----------------
/**
 * Daily: user offers awaiting AI sellers, AI offers awaiting user (auto-expire), rival bids on the user's targets,
 * waiting deals on window open, pre-contracts on Jul 1, loan options/obligations at loan end, add-ons, mandates.
 */
export function daily(W, ctx) {
  ensure(W);
  const rng = ctx.rng;
  for (const id in W.transfers.offers) {
    const o = W.transfers.offers[id];
    const p = W.players[o.pid];
    if (!p) { o.status = 'collapsed'; continue; }
    if (o.status === 'pending' && !o.sellerUser && o.respondOn <= W.date) {
      if (o.buyerUser) maybeRivalBid(W, ctx, o);
      applyDecision(W, ctx, o, rivalAwareDecision(W, ctx, o));
    } else if (o.status === 'pending' && o.sellerUser && o.respondOn < W.date) {
      o.status = 'expired'; mail(W, ctx, { from: W.clubs[o.to].name, subject: `${p.name}: teklif süresi doldu`, body: 'Yanıt vermediğiniz için teklif geri çekildi.', kind: 'transfer', stop: false });
    } else if (o.status === 'countered' && !o.buyerUser && !o.sellerUser) {
      o.status = 'withdrawn';
    } else if (o.status === 'countered' && o.sellerUser && o.respondOn <= W.date) {
      aiBuyerReact(W, ctx, o);
    } else if (o.status === 'countered' && o.buyerUser && o.respondOn < W.date) {
      o.status = 'expired';
    } else if (o.status === 'agreed' && o.sellerUser) {
      const t = aiTerms(W, p, W.clubs[o.to], o.kind === 'loan' ? 'loan' : 'transfer', o.fee);
      if (!t) { o.status = 'collapsed'; o.reason = 'Oyuncu kişisel şartlarda anlaşamadı'; mail(W, ctx, { from: 'Sportif direktörlük', subject: `${p.name} transferi gerçekleşmedi`, body: `${p.name}, ${W.clubs[o.to].name} ile kişisel şartlarda anlaşamadı.`, kind: 'transfer', stop: false }); }
      else { o.terms = t; completeOrWait(W, ctx, o); }
    } else if (o.status === 'agreed' && o.buyerUser && o.termsBy && o.termsBy < W.date) {
      o.status = 'collapsed'; o.reason = 'Kişisel şartlar için süre doldu.';
    } else if (o.status === 'outbid' && o.respondOn < W.date) {
      o.status = 'collapsed'; o.reason = 'Rakip kulüp daha iyi teklif verdi.';
      if (o.rival && isOpen(W, W.clubs[o.rival.clubId].country)) aiDeal(W, ctx, { pid: o.pid, to: o.rival.clubId, kind: 'transfer', fee: o.rival.fee, maxFee: o.rival.fee * 1.1 });
    } else if (o.status === 'waiting' && o.completeOn && o.completeOn <= W.date) {
      complete(W, ctx, o);
    }
  }
  // pre-contracts move on Jul 1
  if (W.date.slice(5) === '07-01') {
    for (const id in W.players) { const p = W.players[id]; if (p.preContract) { const o = W.transfers.offers[p.preContract.offerId]; if (o) { o.from = p.clubId; complete(W, ctx, Object.assign(o, { kind: 'free', fee: 0 })); } } }
  }
  loansDaily(W, ctx);
  mandatesDaily(W, ctx, rng);
  listedDaily(W, ctx, rng);
  // prune old finished offers: the user's own for 120 days (inbox links, the negotiation history), clubs' deals between
  // themselves after 30 (only the transfer log is shown for those; a summer window leaves ~1000 of them otherwise)
  if (W.date.slice(8) === '01') for (const id in W.transfers.offers) { const o = W.transfers.offers[id]; if (!['pending', 'countered', 'agreed', 'terms', 'medical', 'waiting', 'outbid'].includes(o.status) && daysBetween(o.created, W.date) > (o.buyerUser || o.sellerUser ? 120 : 30)) delete W.transfers.offers[id]; }
}

/** Rival bid on the user's target (FM24 praise: rivals compete more often). */
function maybeRivalBid(W, ctx, o) {
  if (o.rivalChecked) return; o.rivalChecked = true;
  const p = W.players[o.pid]; const seller = W.clubs[o.from];
  const value = playerValue(W, p);
  if (ctx.rng() > 0.3) return;
  const cands = Object.values(W.clubs).filter((c) => c.id !== o.to && c.id !== seller.id && (!W.me || c.id !== W.me.clubId) && (c.finance?.transferBudget || 0) >= value && Math.abs(teamLevel(W, c.id) - caOf(p)) < 12 && rankAtSlot(W, c.id, p) <= 1);
  if (!cands.length) return;
  const rival = cands[Math.floor(ctx.rng() * cands.length)];
  if (interestIn(W, p, rival).v < interestIn(W, p, W.clubs[o.to]).v - 0.1) return;
  const fee = money(Math.max(o.fee * (1.03 + ctx.rng() * 0.1), value));
  if (fee > rival.finance.transferBudget) return;
  o.rival = { clubId: rival.id, fee };
  mail(W, ctx, { from: 'Gözlem ekibi', subject: `${p.name} için rakip teklif!`, body: `${rival.name}, ${p.name} için ${para(fee)} teklif etti. Satıcı kulüp iki teklifi karşılaştıracak.`, kind: 'transferReply', refs: { offerId: o.id, playerId: p.id } });
}
function rivalAwareDecision(W, ctx, o) {
  const d = sellerDecision(W, o, ctx.rng);
  if (!o.rival) return d;
  const p = W.players[o.pid];
  const mine = offerWorth(W, o, p), theirs = o.rival.fee;
  if (theirs > mine) {
    return { action: 'outbid', reason: `${W.clubs[o.rival.clubId].name} daha yüksek teklif verdi (${para(theirs)}); en az bu rakamı istiyorlar`, counter: { fee: money(theirs * 1.02) } };
  }
  return d;
}

function loansDaily(W, ctx) {
  // only loaned players are visited: each parent club's loanedOut list (no scan of the whole world)
  const ids = [];
  for (const cid in W.clubs) { const lo = W.clubs[cid].loanedOut; if (lo && lo.length) for (const id of lo) ids.push(id); }
  for (const id of ids) {
    const p = W.players[id]; const L = loanOf(p); if (!L) continue;
    // obligation triggers as soon as the condition is met; option is decided by the AI near the end
    if (L.obligation && !L.obligationDone && (L.apps || 0) >= (L.obligationApps || 0) && L.obligationFee) { L.obligationDone = true; L.convert = L.obligationFee; }
    if (L.until > W.date) continue;
    const buyer = W.clubs[L.toClubId != null ? L.toClubId : p.clubId], seller = W.clubs[L.fromClubId];
    let fee = L.convert || null;
    if (!fee && L.option && !(W.me && W.me.clubId != null && buyer.id === W.me.clubId)) {
      const good = caOf(p) >= teamLevel(W, buyer.id) - 4 && L.apps >= 10 && (buyer.finance?.transferBudget || 0) >= L.option;
      if (good) fee = L.option;
    }
    if (fee && seller) {
      const terms = aiTerms(W, p, buyer, 'transfer', fee);
      if (terms) {
        seller.loanedOut = (seller.loanedOut || []).filter((x) => x !== p.id);
        payFee(W, buyer, seller, fee, null);
        p.con.loan = null; applyContract(W, p, buyer.id, terms, 'transfer');
        W.transfers.log.push({ date: W.date, season: seasonOf(W.date), pid: p.id, name: p.name, age: ageOf(W, p), ca: Math.round(caOf(p)), from: seller.id, to: buyer.id, fee, kind: 'loanBuy' });
        continue;
      }
    }
    endLoan(W, ctx, p);
  }
}
/** User: trigger an option to buy on a player loaned in. */
export function triggerOption(W, ctx, pid) {
  const p = W.players[pid]; const L = loanOf(p);
  if (!L || !L.option || !W.me || p.clubId !== W.me.clubId) return { ok: false, msg: 'Satın alma opsiyonu yok.' };
  const buyer = W.clubs[p.clubId];
  if ((buyer.finance.transferBudget || 0) < L.option) return { ok: false, msg: 'Transfer bütçesi opsiyon bedeline yetmiyor.' };
  L.convert = L.option; L.until = W.date;
  buyer.finance.transferBudget -= L.option;
  return { ok: true, msg: `${p.name} için satın alma opsiyonu kullanıldı; kiralık bitiminde bonservisi alınacak.` };
}
/** User: recall a loaned-out player (only with recall clause, in a window). */
export function recall(W, ctx, pid) {
  const p = W.players[pid]; const L = loanOf(p);
  if (!L || !L.recall || !W.me || L.fromClubId !== W.me.clubId) return { ok: false, msg: 'Geri çağırma maddesi yok.' };
  if (!isOpen(W, W.clubs[L.fromClubId].country)) return { ok: false, msg: 'Geri çağırma yalnızca transfer döneminde yapılabilir.' };
  L.until = W.date; endLoan(W, ctx, p);
  return { ok: true, msg: `${p.name} kiralıktan geri çağrıldı.` };
}
/** User: trigger a buy-back clause on a player we sold. */
export function triggerBuyBack(W, ctx, pid) {
  const p = W.players[pid];
  if (!p || !p.buyBack || !W.me || p.buyBack.clubId !== W.me.clubId) return { ok: false, msg: 'Geri alım hakkınız yok.' };
  if (p.buyBack.until < W.date) return { ok: false, msg: 'Geri alım hakkının süresi doldu.' };
  const r = makeOffer(W, ctx, { pid, to: W.me.clubId, kind: 'transfer', fee: p.buyBack.fee });
  if (!r.ok) return r;
  r.offer.status = 'agreed'; r.offer.termsBy = addDays(W.date, 7);
  return { ok: true, msg: 'Geri alım maddesi kullanıldı; kişisel şartlara geçin.', offer: r.offer };
}

/** Add-ons progress (called from onMatch for apps/goals, and at season end for promotion/trophy). */
export function addonProgress(W, ctx, pid, k, inc = 1) {
  for (const a of W.transfers?.addons || []) {
    if (a.done || a.pid !== pid || a.k !== k) continue;
    if (W.players[pid]?.clubId !== a.to) continue;
    a.progress += inc;
    if (a.progress >= a.n) { a.done = true; const b = W.clubs[a.to], s = W.clubs[a.from]; if (b) debit(b, 'transfers', a.amount); if (s) credit(s, 'transfers', a.amount); }
  }
}

function mandatesDaily(W, ctx, rng) {
  const ms = W.career.mandates || [];
  for (const m of ms) {
    if (m.until < W.date || m.done) continue;
    const p = W.players[m.pid]; if (!p || p.clubId !== W.me?.clubId) { m.done = true; continue; }
    if (!isOpen(W, W.clubs[p.clubId].country) || rng() > 0.12) continue;
    const cands = Object.values(W.clubs).filter((c) => c.id !== p.clubId && (c.finance?.transferBudget || 0) >= m.minFee && Math.abs(teamLevel(W, c.id) - caOf(p)) < 10 && interestIn(W, p, c).v > 0.35);
    if (!cands.length) continue;
    const c = cands[Math.floor(rng() * cands.length)];
    const r = makeOffer(W, ctx, { pid: p.id, to: c.id, kind: 'transfer', fee: money(m.minFee * (1 + rng() * 0.1)), maxFee: m.minFee * 1.2, viaBroker: m.commission });
    if (r.ok) { m.done = true; r.offer.brokerFee = money(r.offer.fee * m.commission); }
  }
  W.career.mandates = ms.filter((m) => !m.done && m.until >= W.date);
}

// ---------------- the user's transfer list ----------------
const OPEN_ST = ['pending', 'countered', 'agreed', 'terms', 'medical', 'waiting', 'outbid'];
/**
 * Clubs come for the user's listed players. The need-based AI search (ai-squad findTarget) looks only at a club's top
 * need and scans each slot from the bottom of its quality band, so a listed regular of a big club was almost never seen
 * (3 listed players: no bid in 40 days). Here, while the user's window is open, each listed player is shopped around:
 * about once a week, clubs that could use him look (quality fits their side, room at his position and in the
 * squad, age policy, wage room, the player is open to the move) and one bids close to the asking price, spreading the
 * fee in instalments when its budget is short. One open bid per player at a time, a pause after each, and a turned-down club stays away for weeks; an asking fee far above value scares
 * most buyers off.
 */
function listedDaily(W, ctx, rng) {
  const me = W.me && W.me.clubId; const myC = me != null ? W.clubs[me] : null;
  if (!myC || !isOpen(W, myC.country)) return;
  const offers = Object.values(W.transfers.offers);
  for (const pid of myC.squad || []) {
    const p = W.players[pid];
    if (!p || p.clubId !== me || !(p.listed && p.listed.transfer) || loanOf(p) || p.preContract) continue;
    if (p.listed.since && daysBetween(p.listed.since, W.date) < 2) continue;
    const mine = offers.filter((o) => o.pid === p.id && o.kind !== 'loan' && o.from === me);
    if (mine.some((o) => OPEN_ST.includes(o.status))) continue;
    if (mine.some((o) => daysBetween(o.created, W.date) < 6)) continue; // after a bid ends, the next one takes a while
    if (rng() > 0.15) continue;
    const a = askingPrice(W, p);
    const ask = p.listed.fee || a.price;
    if (ask > a.value * 1.6 && rng() < 0.85) continue;
    const ca = caOf(p); const age = ageOf(W, p); const slot = slotOf(p);
    const cands = [];
    for (const cid in W.clubs) {
      const c = W.clubs[cid];
      if (+cid === me || isHuman(W, +cid) || !isOpen(W, c.country) || (c.squad || []).length >= 28) continue;
      if (Math.abs((c.rep || 50) - (myC.rep || 50)) > 30) continue;
      if (mine.some((o) => o.to === +cid && daysBetween(o.created, W.date) < 45)) continue; // a turned-down club does not come straight back
      const lvl = teamLevel(W, +cid);
      if (ca < lvl - 8 || ca > lvl + 14) continue;
      const r = c.rep || 50; const maxAge = (r >= 80 ? 30 : r >= 65 ? 29 : r >= 50 ? 28 : 27) + 1;
      if (age > maxAge) continue;
      const f = initFinance(W, c);
      const budget = Math.max(0, Math.min(f.transferBudget || 0, Math.max(0, f.balance || 0) + 0.1 * (f.model?.revenue || 0)));
      if (budget < ask * 0.35) continue;
      cands.push({ c, lvl, f, budget });
    }
    for (let k = cands.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); [cands[k], cands[j]] = [cands[j], cands[k]]; }
    for (const { c, lvl, f, budget } of cands.slice(0, 12)) {
      const at = squadOf(W, c.id).filter((x) => slotOf(x) === slot && caOf(x) >= lvl - 20).length;
      if (at >= 4 && rankAtSlot(W, c.id, p) > 1) continue; // well stocked there and he would not start
      const wage = wageDemand(W, p, c); const room = Math.max(0, (f.wageBudget || 0) - wageBill(W, c.id));
      if (wage > room || wage > (f.wageBudget || 1) * 0.18) continue;
      if (interestIn(W, p, c).v < 0.3) continue;
      const fee = money(ask * (0.8 + rng() * 0.2));
      const o = { pid: p.id, to: c.id, kind: 'transfer', fee, maxFee: money(Math.max(ask, fee) * 1.08) };
      if (fee > budget) { o.instalments = { n: 24, upfront: 0.3 }; if (payableThisSeason(W, o) > budget) continue; }
      const res = makeOffer(W, ctx, o);
      if (res.ok) break;
    }
  }
}

// ---------------- listing ----------------
/** User lists a player: transfer and/or loan, asking fee. Raises AI interest and settles unhappy players. */
export function listPlayer(W, pid, opts = {}) {
  const p = W.players[pid]; if (!p || !W.me || p.clubId !== W.me.clubId) return { ok: false, msg: 'Oyuncu kulübünüzde değil.' };
  if (!opts.transfer && !opts.loan) { setListed(p, null); return { ok: true, msg: `${p.name} listeden çıkarıldı.` }; }
  setListed(p, { transfer: !!opts.transfer, loan: !!opts.loan, fee: opts.fee ? money(opts.fee) : null, since: W.date });
  if (p.happy && p.happy.wantAway) p.morale = clamp((p.morale ?? 50) + 8, 0, 100);
  return { ok: true, msg: `${p.name} ${opts.transfer ? 'satış' : 'kiralık'} listesine eklendi.` };
}

/** Selectors */
export function offersFor(W, clubId) {
  ensure(W);
  const out = { incoming: [], outgoing: [] };
  for (const o of Object.values(W.transfers.offers)) {
    const row = { ...o, player: W.players[o.pid]?.name, buyer: W.clubs[o.to]?.name, seller: o.from != null ? W.clubs[o.from]?.name : 'Serbest', text: describeOffer(W, o) };
    if (o.from === clubId) out.incoming.push(row); else if (o.to === clubId) out.outgoing.push(row);
  }
  return out;
}
export function recentTransfers(W, n = 50, filter = {}) {
  ensure(W);
  let L = W.transfers.log;
  if (filter.clubId != null) L = L.filter((x) => x.from === filter.clubId || x.to === filter.clubId);
  if (filter.minFee) L = L.filter((x) => x.fee >= filter.minFee);
  return L.slice(-n).reverse();
}
export { feeStep, agentOf, feeDemand, marketWage, rulesFor, clubWealth, gauss, year, squadOf, slotOf };

// Menajer 26 — live transfer talks (club ↔ user, in the offer screen) and the blocking contract-talk step.
//
// Buying: the user's bid is answered at once by the selling club: accept, reject with a reason (talks go on while the
// club still has patience), counter-offer (fee, instalments, add-ons turned into a fixed fee, sell-on clause, a player
// of ours plus cash) or the end of talks (insulting bid, patience used up, last round). Accepting creates the blocking
// "Sözleşme görüşmesi" message (transfers.talkMail): Devam waits until the agent talks end.
// Selling: an AI club's bid on our player can be countered in-screen; the bidder answers at once.
// Determinism: every roll comes from an ephemeral rng seeded by (world seed, offer id, round) — the persistent career
// stream is not touched, so simulation results do not depend on how a user negotiates.
// Fallback: closing the screen mid-talk leaves the counter on the table for 3 days (transfers.daily expires it).
import { hash32, rngFrom } from '../core/rng.js';
import { clamp, money, addDays, daysBetween, ageOf, feeStep, squadOf, isHuman } from './util.js';
import { playerValue, teamLevel, caOf, rankAtSlot } from './valuation.js';
import * as T from './transfers.js';
import { agentOf } from './agents.js';
import { mail, news } from './events.js';
import { para, negoText, L, fill, inBoth } from './text.js';

/** Rounds a selling club sits through before it stands up. */
export const MAX_ROUNDS = 4;
const rollFor = (W, o, tag) => rngFrom(hash32(W.seed ?? 0, 'nego', tag, o.id, o.round || 0));
const ceilFee = (v) => { const s = feeStep(Math.max(1, v)); return Math.ceil(v / s) * s; };

/**
 * How the selling club sees this player today: the opening demand (asking price × contract/finance factors), the
 * floor it would still accept late in talks, starting patience and a mood word for the UI.
 */
export function sellerStance(W, p, buyerId) {
  const a = T.askingPrice(W, p, buyerId);
  const seller = W.clubs[p.clubId];
  const yrs = p.con && p.con.until ? daysBetween(W.date, p.con.until) / 365 : 2;
  // a contract running out costs the seller its leverage; a long one adds a little
  const cf = yrs < 0.6 ? 0.72 : yrs < 1.2 ? 0.86 : yrs > 3 ? 1.05 : 1;
  const bal = seller && seller.finance ? seller.finance.balance || 0 : 0;
  const ff = bal < 0 ? 0.9 : 1;
  const ask = Math.max(25000, a.price * cf * ff);
  const rank = rankAtSlot(W, seller.id, p);
  const key = rank === 0 && caOf(p) >= teamLevel(W, seller.id);
  // how far below the opening demand the club can be talked down
  const give = a.notForSale ? 0.04 : p.listed && p.listed.transfer ? 0.2 : key ? 0.07 : rank <= 1 ? 0.1 : 0.15;
  let patience = a.notForSale ? 0.55 : p.listed && p.listed.transfer ? 1.2 : 1;
  if ((seller.rivals || []).includes(buyerId)) patience -= 0.3;
  if (W.clubs[buyerId] && W.clubs[buyerId].rep >= seller.rep + 10) patience += 0.1;
  return { ask: money(a.notForSale ? Math.max(ask * 1.6, a.release || 0) : ask), floor: money(ask * (1 - give) * (a.notForSale ? 1.5 : 1)), patience: clamp(patience, 0.3, 1.3),
    notForSale: !!a.notForSale, release: a.release, reason: a.reason, key, contractYears: Math.round(yrs * 10) / 10 };
}

/**
 * The selling club's answer to the current terms of offer `o` (no state change). Returns
 * { action:'accept'|'counter'|'reject'|'end', reason, counter?, ask, patience }.
 * 'reject' keeps talks open with the club's demand attached as a counter; 'end' closes them.
 */
export function clubAnswer(W, o) {
  const p = W.players[o.pid]; const seller = W.clubs[o.from];
  const L = o.live || {};
  const st = sellerStance(W, p, o.to);
  if (o.kind !== 'loan' && st.release && o.fee >= st.release && !(o.instalments && o.instalments.n)) return { action: 'accept', reason: 'Serbest kalma maddesi karşılandı; kulüp itiraz edemez' };
  if (o.kind === 'loan') {
    const d = T.sellerDecision(W, o, () => 0.5);
    if (d.action === 'accept') return d;
    if (d.action === 'counter') return Object.assign(d, { counter: d.counter });
    return { action: 'end', reason: d.reason };
  }
  const r = rollFor(W, o, 'club');
  const worth = T.offerWorth(W, o, p);
  const ask = L.ask ?? st.ask;
  const floor = L.floor ?? st.floor;
  const patience = L.patience ?? st.patience;
  const round = (o.round || 0) + 1;
  const ratio = worth / Math.max(1, st.ask);
  if (worth >= ask) return { action: 'accept', reason: 'Teklif beklentiyi karşılıyor', ask, patience };
  // late in talks, a bid above the floor can be enough (the club wants it done)
  if (worth >= floor && round >= 2 && r.next() < 0.3 + 0.15 * (round - 2)) return { action: 'accept', reason: 'Uzatmak istemiyorlar; bu rakama razı oldular', ask, patience };
  if (ratio < (st.notForSale ? 0.75 : 0.5)) return { action: 'end', reason: st.notForSale ? `${st.reason || 'Oyuncu satılık değil'}; bu rakamla masaya bile oturmuyorlar` : 'Teklifi hakaret olarak gördüler ve görüşmeleri kestiler', ask, patience: 0, insult: true, nfs: st.notForSale };
  // patience: every round costs some, a big gap costs more
  const left = patience - (0.16 + Math.max(0, 0.9 - worth / ask) * 0.9) - r.next() * 0.06;
  if (left <= 0 || round >= MAX_ROUNDS) return { action: 'end', reason: round >= MAX_ROUNDS ? 'Son turda da anlaşamadık; kulüp görüşmeleri bitirdi' : 'Kulübün sabrı tükendi', ask, patience: 0 };
  // the club moves toward the bid, never below its floor
  const conc = 0.18 + r.next() * 0.14;
  const newAsk = money(Math.max(floor, ask - (ask - worth) * conc));
  const counter = buildCounter(W, o, p, seller, newAsk, worth, r);
  const far = worth < floor * 0.9;
  return { action: far ? 'reject' : 'counter', reason: far ? `${st.reason || 'Teklif yetersiz'}; en az ${para(counter.terms.fee)} bekliyorlar` : counter.why.join('; '), counter: counter.terms, chg: counter.chg, ask: newAsk, patience: left };
}

/** Turn the club's new demand (a value) into concrete terms: fee, payment plan, add-ons, sell-on, player-plus-cash. */
function buildCounter(W, o, p, seller, target, worth, r) {
  const why = []; const chg = [];
  const c = { fee: o.fee, instalments: o.instalments ? { ...o.instalments } : null, addons: (o.addons || []).map((a) => ({ ...a })), sellOn: o.sellOn ? { ...o.sellOn } : null, swap: o.swap ? { ...o.swap } : null };
  const poor = (seller.finance?.balance || 0) < (seller.finance?.model?.revenue || 1e7) * 0.05;
  // instalments: a club short of cash wants more up front
  if (c.instalments && c.instalments.n && (c.instalments.upfront ?? 0.4) < 0.5 && (poor || r.next() < 0.45)) { c.instalments.upfront = 0.5; c.instalments.n = Math.min(c.instalments.n, 24); why.push('Peşinatı %50\'ye çıkarın, taksitler en çok 2 yıl'); chg.push('upfront'); }
  // add-ons: too much of the deal is conditional → half of it becomes guaranteed money
  const addTotal = c.addons.reduce((s, a) => s + a.amount, 0);
  if (addTotal > o.fee * 0.25 && r.next() < 0.6) { c.addons = c.addons.map((a) => ({ ...a, amount: money(a.amount / 2) })); why.push('Koşullu ödemelerin yarısını garanti bedele ekleyin'); chg.push('addons'); }
  // sell-on and player-plus-cash are decided once per talk; once asked for, the club keeps asking
  const X = (o.live = o.live || {}).extras || (o.live.extras = {});
  const age = ageOf(W, p);
  if (X.sellOn === undefined) X.sellOn = age <= 23 && (p.youthIntake || r.next() < 0.35) ? (p.youthIntake ? 0.2 : 0.15) : 0;
  if (!c.sellOn && X.sellOn) { c.sellOn = { pct: X.sellOn, profitOnly: false }; why.push(`Sonraki satıştan %${Math.round(c.sellOn.pct * 100)} pay istiyorlar`); chg.push('sellOn'); }
  if (X.swap && !c.swap && W.players[X.swap.pid] && W.players[X.swap.pid].clubId === o.to) { c.swap = { ...X.swap }; why.push(`${W.players[X.swap.pid].name} pazarlığa dahil edilirse nakit kısmı azalır`); chg.push('swap'); }
  // player-plus-cash: the seller is thin at this position and we have a spare one there
  if (X.swap === undefined && !c.swap && o.buyerUser && o.fee >= 1e6) {
    X.swap = null;
    const pos = p.pos && p.pos[0];
    const theirs = squadOf(W, seller.id).filter((x) => x.id !== p.id && x.pos && x.pos[0] === pos).length;
    if (theirs <= 1) {
      const lvl = teamLevel(W, seller.id);
      const mine = squadOf(W, o.to).filter((x) => x.pos && x.pos[0] === pos && !(x.con && x.con.loan) && rankAtSlot(W, o.to, x) >= 2 && caOf(x) >= lvl - 12 && playerValue(W, x) >= o.fee * 0.12 && playerValue(W, x) <= o.fee * 0.6);
      mine.sort((a, b) => caOf(b) - caOf(a));
      if (mine[0] && r.next() < 0.7) { c.swap = { pid: mine[0].id, value: money(playerValue(W, mine[0]) * 0.9) }; X.swap = { ...c.swap }; why.push(`${mine[0].name} pazarlığa dahil edilirse nakit kısmı azalır`); chg.push('swap'); }
    }
  }
  // the fee that brings the package's worth to the target
  const probe = Object.assign({}, o, c, { fee: 0 }); const base = T.offerWorth(W, probe, p);
  const per = (T.offerWorth(W, Object.assign({}, probe, { fee: 1e6 }), p) - base) / 1e6 || 1;
  c.fee = Math.max(ceilFee((target - base) / per), 0);
  why.unshift(`Bonservis ${para(c.fee)}`);
  if (c.fee > (o.fee || 0)) chg.unshift('fee');
  if (!c.swap) delete c.swap;
  return { terms: c, why, chg };
}

/**
 * The selling club's director, in words that match the answer: an accepted bid, the end of talks (insulting bid,
 * not for sale, patience gone) or a counter that names exactly what changed (fee, upfront share, add-ons made
 * guaranteed, sell-on clause, a player of ours in the deal). Never a line about something the counter does not ask.
 */
const DIR = {
  open: [['Teklifinizi inceledik.', 'We have looked at your offer.'], ['Yaklaşıyoruz ama henüz orada değiliz.', 'We are getting closer, but we are not there yet.'], ['Masada kalmak istiyoruz; şartlarımız şunlar.', 'We want to stay at the table; these are our terms.']],
  fee: [['Bonservis için rakamımız {ucret}.', 'Our figure for the fee is {ucret}.'], ['{ucret} altında bu oyuncuyu bırakmayız.', 'We will not let him go for less than {ucret}.']],
  feeOk: [['Bonservis rakamı bizim için tamam.', 'The fee itself works for us.']],
  upfront: [['Ama ödeme planı önemli: peşinat artmalı, taksitler kısalmalı.', 'But the payment plan matters: more has to be paid up front, over a shorter period.']],
  addons: [['Koşullu ödemeler çok fazla; bir kısmı garanti bedele eklenmeli.', 'Too much of it is conditional; part of that has to become guaranteed money.']],
  sellOn: [['Gelecekteki satıştan da pay istiyoruz.', 'We also want a sell-on clause.']],
  swap: [['{oyuncu2} pazarlığa dahil olursa nakitte esneyebiliriz.', 'If {oyuncu2} is part of the deal, we can be flexible on the cash.']],
  reject: [['Bu teklif oyuncunun değerinin çok altında. Ciddi konuşmak için en az {ucret} görmemiz gerek.', 'This offer is well below his value. To talk seriously we need to see at least {ucret}.'], ['Teklifiniz yetersiz. Bizim için alt sınır {ucret}.', 'Your offer falls short. Our bottom line is {ucret}.']],
  nfs: [['{oyuncu} satılık değil. Bu rakamlarla masaya oturmayız.', '{oyuncu} is not for sale. We will not sit down at these numbers.']],
  insult: [['Bu teklif oyuncunun değerini yansıtmıyor. Görüşmeleri burada kesiyoruz.', 'This offer does not reflect his value. We are ending the talks here.'], ['Bu teklifi ciddiye alamayız. Masadan kalkıyoruz.', 'We cannot take this offer seriously. We are leaving the table.']],
  patience: [['Uzlaşamıyoruz; görüşmeleri burada bitiriyoruz.', 'We cannot find common ground; the talks end here.'], ['Bu kadar yeter. Oyuncu bizde kalıyor.', 'That is enough. The player stays with us.']],
};
function dirLine(W, o, d) {
  const p = W.players[o.pid]; const seller = W.clubs[o.from];
  const ctx = { kulup: seller ? seller.name : '', oyuncu: p.name, ucret: para(d.counter && d.counter.fee ? d.counter.fee : o.fee), karsiTeklif: d.counter && d.counter.fee ? para(d.counter.fee) : '' };
  if (d.action === 'accept') { try { return negoText('directorAccept', ctx, ''); } catch (e) { return ''; } }
  const r = rollFor(W, o, 'line');
  const one = (k) => { const a = DIR[k]; const x = a[Math.floor(r.next() * a.length) % a.length]; return fill(L(x[0], x[1]), ctx); };
  if (d.action === 'end') return one(d.nfs ? 'nfs' : d.insult ? 'insult' : 'patience');
  if (d.action === 'reject') return one('reject');
  const chg = d.chg || []; const parts = [];
  if (d.counter && d.counter.swap && W.players[d.counter.swap.pid]) ctx.oyuncu2 = W.players[d.counter.swap.pid].name;
  if (chg.includes('fee')) parts.push(one('fee')); else if (chg.length) parts.push(one('feeOk'));
  for (const k of ['upfront', 'addons', 'sellOn', 'swap']) if (chg.includes(k)) parts.push(one(k));
  if (!parts.length) parts.push(one('fee'));
  return `${chg.includes('fee') && chg.length === 1 ? one('open') + ' ' : ''}${parts.join(' ')}`;
}

/**
 * The offer screen's "Kabul ihtimali" for terms being edited (no state change), read with the same rules the club
 * answers with (clubAnswer): its current demand (the live ask once talks are open), the floor it may settle for late
 * in talks, its patience and the round. Returns { chance 0..1, outcome, ask, floor, patience, round, maxRounds, worth }:
 * outcome 'accept' | 'maybe' (above the floor late in talks: a coin the club throws) | 'counter' | 'reject' (club states
 * its demand) | 'end' (insult, patience or the last round) | 'release' (release clause paid in full).
 */
export function bidOutlook(W, terms) {
  const p = W.players[terms.pid]; if (!p) return null;
  const o = Object.values(W.transfers.offers || {}).find((x) => x.pid === terms.pid && x.to === terms.to && ['pending', 'countered', 'outbid'].includes(x.status)) || null;
  const st = sellerStance(W, p, terms.to);
  const Lv = (o && o.live) || {};
  const ask = Lv.ask ?? st.ask, floor = Lv.floor ?? st.floor, patience = Lv.patience ?? st.patience;
  const round = ((o && o.round) || 0) + 1;
  const base = { ask, floor, patience, round, maxRounds: MAX_ROUNDS };
  if (st.release && terms.fee >= st.release && !(terms.instalments && terms.instalments.n)) return { ...base, chance: 1, outcome: 'release', worth: terms.fee };
  // the offer the club would weigh: the open talk's other fields (swap asked earlier) with the edited terms on top
  const worth = T.offerWorth(W, Object.assign({}, o || {}, terms), p);
  if (worth >= ask) return { ...base, chance: 1, outcome: 'accept', worth };
  const ratio = worth / Math.max(1, st.ask);
  if (ratio < (st.notForSale ? 0.75 : 0.5)) return { ...base, chance: 0, outcome: 'end', worth };
  // above the floor from the second round on, the club may settle (the roll clubAnswer makes)
  const settle = worth >= floor && round >= 2 ? Math.min(0.95, 0.3 + 0.15 * (round - 2)) : 0;
  // patience after this round without the random part; the last round ends talks unless accepted
  const left = patience - (0.16 + Math.max(0, 0.9 - worth / ask) * 0.9) - 0.03;
  const ending = left <= 0 || round >= MAX_ROUNDS;
  if (settle) return { ...base, chance: settle, outcome: 'maybe', worth, ending };
  // otherwise: how close the bid is to the demand (no acceptance this round), shown on the meter's lower part
  const near = Math.max(0, Math.min(1, (worth - floor * 0.9) / Math.max(1, ask - floor * 0.9)));
  return { ...base, chance: 0, near, outcome: ending ? 'end' : worth < floor * 0.9 ? 'reject' : 'counter', worth, ending };
}

/** Live view of an offer for the screen (no state change). */
export function liveView(W, o) {
  if (!o) return null;
  const p = W.players[o.pid]; const L = o.live || {};
  const last = (o.history || []).filter((h) => h.by === 'seller').slice(-1)[0] || null;
  return { offerId: o.id, pid: o.pid, status: o.status, round: o.round || 0, maxRounds: MAX_ROUNDS, patience: L.patience ?? null, ask: L.ask ?? null,
    action: last ? last.action : null, reason: o.reason || (last && last.reason) || '', text: L.text || o.dirText || '', counter: o.counter || null,
    counterText: o.counter ? T.describeOffer(W, Object.assign({}, o, o.counter)) : '', mailId: o.talkMailId || null, player: p ? p.name : '', terms: T.describeOffer(W, o), coolUntil: o.coolUntil || null };
}

/**
 * User's bid (new or revised) answered at once. terms: makeOffer fields (fee, instalments, addons, sellOn, swap, kind…).
 * @returns {{ok:boolean, msg?:string, view?:object, offer?:object}}
 */
export function liveBid(W, ctx, terms) {
  T.ensure(W);
  const p = W.players[terms.pid]; if (!p) return { ok: false, msg: 'Oyuncu bulunamadı.' };
  let o = Object.values(W.transfers.offers).find((x) => x.pid === terms.pid && x.to === terms.to && ['pending', 'countered', 'outbid'].includes(x.status));
  const cooled = Object.values(W.transfers.offers).find((x) => x.pid === terms.pid && x.to === terms.to && x.status === 'rejected' && x.live && x.coolUntil > W.date);
  if (!o && cooled) return { ok: false, msg: `${W.clubs[cooled.from]?.name || 'Kulüp'} ${cooled.coolUntil} tarihine kadar bu oyuncu için görüşmek istemiyor.`, view: liveView(W, cooled) };
  if (o) {
    const changes = { fee: terms.fee, instalments: terms.instalments || null, addons: terms.addons || [], sellOn: terms.sellOn || null, swap: terms.swap || null };
    const r = T.reviseOffer(W, ctx, o.id, changes);
    if (!r.ok) return r;
  } else {
    const r = T.makeOffer(W, ctx, Object.assign({}, terms));
    if (!r.ok) return r;
    o = r.offer;
    if (o.status === 'agreed') return { ok: true, msg: r.msg, offer: o, view: liveView(W, o) }; // free agent / pre-contract
  }
  o.live = o.live || (() => { const s = sellerStance(W, p, o.to); return { on: true, ask: s.ask, floor: s.floor, patience: s.patience }; })();
  const d = clubAnswer(W, o);
  apply(W, ctx, o, d);
  return { ok: true, offer: o, view: liveView(W, o) };
}

function apply(W, ctx, o, d) {
  const p = W.players[o.pid]; const seller = W.clubs[o.from];
  o.round = (o.round || 0) + 1;
  o.history.push({ by: 'seller', date: W.date, action: d.action, reason: d.reason, counter: d.counter || null, live: true });
  o.reason = d.reason;
  if (d.ask != null) o.live.ask = d.ask;
  if (d.patience != null) o.live.patience = Math.max(0, d.patience);
  o.live.text = dirLine(W, o, d);
  if (d.action === 'accept') {
    o.status = 'agreed'; o.counter = null; o.termsBy = addDays(W.date, 7);
    T.talkMail(W, ctx, o, `${o.live.text ? o.live.text + '\n' : ''}${seller.name}, teklifinizi kabul etti (${d.reason}).`);
  } else if (d.action === 'counter' || d.action === 'reject') {
    o.status = 'countered'; o.counter = d.counter; o.respondOn = addDays(W.date, 3);
  } else {
    o.status = 'rejected'; o.counter = null; o.coolUntil = addDays(W.date, d.insult ? 30 : 14); o.round = Math.max(o.round, 3);
    if (d.insult && p.happy) p.happy.insulted = W.date;
  }
}

/** Accept the club's counter on the spot (→ agreed + blocking message). */
export function liveAccept(W, ctx, offerId) {
  const o = W.transfers.offers[offerId];
  const r = T.acceptCounter(W, ctx, offerId);
  if (r.ok) { o.reason = 'Karşı teklifi kabul ettiniz; kulüpler anlaştı'; if (o.live) o.live.text = ''; }
  return Object.assign(r, { view: liveView(W, o) });
}
/** Walk away from the table. */
export function liveWalk(W, ctx, offerId) {
  const o = W.transfers.offers[offerId]; if (!o) return { ok: false, msg: 'Teklif yok.' };
  if (!['pending', 'countered', 'outbid'].includes(o.status)) return { ok: false, msg: 'Masada açık bir görüşme yok.' };
  o.status = 'withdrawn'; o.reason = 'Masadan kalktınız'; o.history.push({ by: 'buyer', date: W.date, action: 'walk' });
  return { ok: true, msg: 'Görüşmeden çekildiniz.', view: liveView(W, o) };
}
/**
 * The user closed the offer screen with a counter on the table: it stays valid for 3 days (the old wait-based flow)
 * and a quiet reminder lands in the inbox.
 */
export function liveLeave(W, ctx, offerId) {
  const o = W.transfers.offers[offerId]; if (!o || o.status !== 'countered' || !o.buyerUser || o.leaveMailed === o.round) return { ok: false };
  const p = W.players[o.pid]; const seller = W.clubs[o.from];
  o.respondOn = addDays(W.date, 3); o.leaveMailed = o.round;
  const MT = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'], ME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const by0 = () => `${+o.respondOn.slice(8, 10)} ${L(MT, ME)[+o.respondOn.slice(5, 7) - 1]}`;
  mail(W, ctx, { from: seller.name, ...inBoth(() => { const by = by0(); return { subject: L(`${p.name}: karşı teklif masada`, `${p.name}: counter-offer on the table`), body: L(`${seller.name} karşı teklifini ${by} tarihine kadar açık tutuyor: ${T.describeOffer(W, Object.assign({}, o, o.counter))}\n\nTransfer merkezindeki tekliflerinden görüşmeye dönebilirsin.`, `${seller.name} keep their counter-offer open until ${by}:\n\n${T.describeOffer(W, Object.assign({}, o, o.counter))}\n\nYou can return to the talks from your offers in the transfer centre.`) }; }), kind: 'transferReply', stop: false, refs: { offerId: o.id, playerId: p.id }, actions: [{ id: 'resume', label: L('Görüşmeye dön', 'Back to the talks') }] });
  return { ok: true };
}

// ---------------- contract talks: ending the blocking step ----------------
function failNews(W, ctx, o, why) {
  const p = W.players[o.pid]; const buyer = W.clubs[o.to]; const seller = o.from != null ? W.clubs[o.from] : null;
  news(W, ctx, { kind: 'transfer', clubIds: [buyer.id, seller ? seller.id : null].filter((x) => x != null), playerIds: [p.id], importance: 2,
    title: `${p.name} transferi gerçekleşmedi`, body: `${buyer.name} ile ${seller ? seller.name + ' arasında anlaşılan' : 'görüşülen'} ${p.name} transferi son aşamada bozuldu. ${why}` });
}
/** The user calls the deal off during contract talks (or before). */
export function cancelDeal(W, ctx, offerId) {
  const o = W.transfers.offers[offerId]; if (!o || !o.buyerUser) return { ok: false, msg: 'Transfer bulunamadı.' };
  if (!T.TALK_OPEN.includes(o.status)) return { ok: false, msg: 'Bu transfer artık iptal edilemez.' };
  const t = o.talkId && W.career.talks && W.career.talks[o.talkId]; if (t && t.status === 'open') t.status = 'cancelled';
  o.status = 'collapsed'; o.reason = 'Transferden vazgeçtiniz.';
  failNews(W, ctx, o, 'Kulüp sözleşme görüşmelerinin ardından transferden vazgeçti.');
  T.blockingMail(W);
  return { ok: true, msg: 'Transferden vazgeçtiniz.' };
}
/** After an agent answer: a walk-out ends the deal (news); an agreement goes on to the medical and the move. */
export function afterTalk(W, ctx, talkId, r) {
  const t = W.career.talks && W.career.talks[talkId]; if (!t || t.offerId == null) return null;
  const o = W.transfers.offers[t.offerId]; if (!o) return null;
  if (r && r.status === 'walked') {
    if (T.TALK_OPEN.includes(o.status)) { o.status = 'collapsed'; o.reason = 'Kişisel şartlarda anlaşılamadı.'; failNews(W, ctx, o, `${(agentOf(W, W.players[o.pid]) || {}).name || 'Menajer'} kişisel şartlarda anlaşamadıklarını açıkladı.`); }
    T.blockingMail(W);
    return { ok: false, deal: 'collapsed', msg: o.reason };
  }
  if (r && r.status === 'accepted') return finishDeal(W, ctx, o.id);
  return null;
}
/** Agreed terms → wage approval → medical → completion now, or on the window's opening date. */
export function finishDeal(W, ctx, offerId) {
  const o = W.transfers.offers[offerId]; if (!o) return { ok: false, msg: 'Transfer bulunamadı.' };
  const f = T.finishTerms(W, ctx, offerId);
  const res = Object.assign({}, f, { deal: o.status });
  if (o.status === 'collapsed') failNews(W, ctx, o, o.reason || 'Sağlık kontrolünden geçemedi.');
  if (o.status === 'waiting' && o.completeOn) mail(W, ctx, { from: 'Sportif direktörlük', subject: `${W.players[o.pid].name} ile anlaşma tamam`, body: `Bütün imzalar atıldı. Transfer dönemi açıldığında (${o.completeOn}) oyuncu resmen kulübümüze katılacak.`, kind: 'transfer', stop: false, refs: { playerId: o.pid } });
  T.blockingMail(W);
  return res;
}
/** Medical concern decision inside the contract step. */
export function medicalChoice(W, ctx, offerId, choice) {
  const o = W.transfers.offers[offerId];
  const r = T.medicalDecision(W, ctx, offerId, choice);
  if (o && o.status === 'collapsed') failNews(W, ctx, o, o.reason || 'Sağlık kontrolü sonrası anlaşma bozuldu.');
  T.blockingMail(W);
  return Object.assign({}, r, { deal: o ? o.status : null });
}

// ---------------- selling: AI bids for our players, countered live ----------------
/**
 * The user counters an AI club's bid for one of our players; the bidder answers at once:
 * accept (deal agreed, the move runs through the usual AI terms next day), improve (a new bid, talks go on) or walk.
 */
export function liveSellerCounter(W, ctx, offerId, fee) {
  const o = W.transfers.offers[offerId];
  if (!o || !o.sellerUser || !['pending', 'countered'].includes(o.status)) return { ok: false, msg: 'Yanıt verilebilecek teklif yok.' };
  const p = W.players[o.pid]; const buyer = W.clubs[o.to];
  fee = money(fee);
  const max = o.maxFee || playerValue(W, p) * 1.35;
  o.round = (o.round || 0) + 1;
  o.history.push({ by: 'seller', date: W.date, action: 'counter', counter: { fee }, live: true });
  const r = rollFor(W, o, 'buyer');
  let action, text;
  if (fee <= o.fee) { o.status = 'agreed'; action = 'accept'; text = `${buyer.name} bu rakamı memnuniyetle kabul etti.`; }
  else if (fee <= max) { o.fee = fee; o.status = 'agreed'; action = 'accept'; text = `${buyer.name} ${para(fee)} bedeli kabul etti. Oyuncuyla kişisel şartları görüşecekler.`; }
  else if (fee > max * 1.8) { o.status = 'withdrawn'; action = 'walk'; text = `${buyer.name} istediğiniz rakamı ciddi bulmadı ve teklifini geri çekti.`; }
  else if (o.round < 3 && o.fee < max) {
    const step = 0.45 + r.next() * 0.25;
    o.fee = money(Math.min(max, o.fee + (fee - o.fee) * step)); o.status = 'pending'; o.respondOn = addDays(W.date, 3); action = 'improve';
    text = `${buyer.name} teklifini ${para(o.fee)} seviyesine çıkardı. Daha fazlası için zorlamak riskli olabilir.`;
  } else { o.status = 'withdrawn'; action = 'walk'; text = `${buyer.name} son teklifinin üstüne çıkmayacağını söyleyip masadan kalktı.`; }
  o.history.push({ by: 'buyer', date: W.date, action, fee: o.fee, live: true });
  if (action === 'accept') o.history.push({ by: 'seller', date: W.date, action: 'accept' });
  return { ok: true, action, text, offer: o, fee: o.fee, round: o.round, maxRounds: 3, status: o.status };
}
/** Live view of an incoming bid (selling). */
export function incomingView(W, o) {
  if (!o) return null;
  const p = W.players[o.pid];
  return { offerId: o.id, pid: o.pid, buyerId: o.to, fee: o.fee, status: o.status, round: o.round || 0, maxRounds: 3, value: playerValue(W, p), text: T.describeOffer(W, o), respondOn: o.respondOn,
    user: isHuman(W, o.from) };
}
/** A deal that broke outside the talks (player refused to talk, deadline passed): news + unblock. */
export function dealFailed(W, ctx, offerId, why) {
  const o = W.transfers.offers[offerId]; if (!o) return;
  failNews(W, ctx, o, why || o.reason || '');
  T.blockingMail(W);
}

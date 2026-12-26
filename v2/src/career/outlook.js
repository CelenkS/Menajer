// Menajer 26 — "İlgi %": how likely a player is to sign for a club, read from the same rules that decide it.
//
// What actually decides a signing on the player's side (no randomness):
//   1. contracts.openTalk refuses outright when valuation.interestIn(...).refuses (interest v < 0.18): the player will
//      not discuss terms at all (reputation gap, rank at his slot, wealth/league level, age, loyalty, rivals, wantAway…);
//      a pre-contract with another club rules him out as well;
//   2. the agent accepts personal terms when contracts.evaluate(...).score ≥ 0. Offering exactly his demand scores
//      (v − 0.5)·0.6, so a lukewarm player needs a wage above his demand (each +1% wage ≈ +0.022 score);
//   3. transfers.finishTerms blocks the deal when the agreed wage does not fit the weekly wage budget (the board's
//      veto); money can be moved from the transfer budget (board.SHIFT_RATE € per 1 €/wk).
// The percentage is P(interest side) × P(wage side): interest that clears the refusal line maps 50…100% (the closer to
// the line, the more an overpay is needed and the more a squad change can tip him), the wage side is 1 when the wage
// he would take fits the room, lower when a budget shift is needed, and at most 0.35 when it cannot fit at all.
import { clamp, ageOf } from './util.js';
import { interestIn } from './valuation.js';
import { demand, evaluate, clubMaxYears } from './contracts.js';
import { wageBill } from './finance.js';
import { SHIFT_RATE } from './board.js';

export const REFUSE_V = 0.18; // valuation.interestIn: refuses = v < 0.18
/** Interest reasons that pull the player towards the club (shown as positives). */
const POS = new Set(['Daha büyük bir kulübe gitmek istiyor', 'İlk 11 şansı görüyor', 'Kulübünden ayrılmak istiyor', 'Serbest; kulüp arıyor', 'Avrupa kupalarında oynamak istiyor']);

/** Tone of a percentage: ≥70 istekli, 40–69 kararsız, <40 ilgisiz (refusal is its own state). */
export const outlookTone = (pct, refuses) => (refuses ? 'refuse' : pct >= 70 ? 'ok' : pct >= 40 ? 'warn' : 'neg');
export const OUTLOOK_WORD = { refuse: 'Reddeder', ok: 'İstekli', warn: 'Kararsız', neg: 'İlgisiz' };

/**
 * Signing outlook of player `p` for `club` (no state change).
 * @param {object} [o] { room?: weekly wage room, shift?: weekly wage the transfer budget could add, fee?: expected fee }
 * @returns {{ pct:number, tone:string, refuses:boolean, v:number, wage:number, need:number, room:number,
 *            reasons:{t:string, neg:boolean}[] }}
 */
export function signOutlook(W, p, club, o = {}) {
  const reasons = [];
  const pre = p.preContract && p.preContract.to !== club.id;
  const it = interestIn(W, p, club);
  if (pre || it.refuses) {
    if (pre) reasons.push({ t: 'Başka bir kulüple ön sözleşme imzaladı', neg: true });
    for (const r of it.reasons) if (!POS.has(r)) reasons.push({ t: r, neg: true });
    if (!reasons.length) reasons.push({ t: 'Kulübünüzle ilgilenmiyor', neg: true });
    return { pct: 0, tone: 'refuse', refuses: true, v: it.v, wage: 0, need: 0, room: 0, reasons: reasons.slice(0, 3) };
  }
  const kind = p.clubId == null ? 'free' : 'transfer';
  const d = demand(W, p, club, kind, o.fee || 0);
  const offer = { ...d, years: Math.min(d.years, clubMaxYears(ageOf(W, p))) };
  const s0 = evaluate(W, p, club, d, offer, kind, it).score;
  // wage the agent signs for: the demand plus what closes a negative score (the wage chip moves the score by 2.2/unit)
  const over = s0 < 0 ? -s0 / 2.2 : 0;
  const need = Math.round(d.wage * (1 + over));
  // interest side: 50% on the refusal line, 100% once he would sign at (or below) his demand
  const pI = 0.5 + 0.5 * Math.pow(clamp((it.v - REFUSE_V) / (0.5 - REFUSE_V), 0, 1), 0.7);
  // wage side: the board signs off only what fits the weekly wage budget
  const f = club.finance || {};
  const room = o.room != null ? o.room : (f.wageBudget || 0) - wageBill(W, club.id);
  const shift = o.shift != null ? o.shift : Math.max(0, (f.transferBudget || 0) - (p.clubId == null ? 0 : p.value || 0)) / SHIFT_RATE;
  let pB = 1;
  if (need > room) {
    if (need <= room + shift) { pB = 0.8; reasons.push({ t: 'Maaşı için transfer bütçesinden aktarma gerekir', neg: true }); }
    else { pB = 0.35 * Math.pow(clamp((room + shift) / Math.max(1, need), 0, 1), 2); reasons.push({ t: 'Maaş beklentisi bütçeyi aşıyor', neg: true }); }
  }
  if (over > 0.04) reasons.push({ t: 'Talebinin üstünde maaş bekliyor', neg: true });
  for (const r of it.reasons) if (!POS.has(r)) reasons.push({ t: r, neg: true });
  if (d.role === 'star') reasons.push({ t: 'Yıldız rolü ve forma garantisi istiyor', neg: true });
  for (const r of it.reasons) if (POS.has(r)) reasons.push({ t: r, neg: false });
  const pct = Math.round(100 * pI * pB);
  return { pct, tone: outlookTone(pct, false), refuses: false, v: it.v, wage: d.wage, need, room: Math.round(room), reasons: reasons.slice(0, 3) };
}

/**
 * Memoised outlook for the user's club, for list screens: one cache per world, cleared when the day, the club or its
 * budgets change (hundreds of rows stay cheap; squad changes move the date or the wage bill anyway).
 */
const MEMO = new WeakMap();
export function outlookFor(W, pid, clubId = W.me && W.me.clubId) {
  const club = clubId != null ? W.clubs[clubId] : null; const p = W.players[pid];
  if (!club || !p || p.clubId === clubId) return null;
  const f = club.finance || {};
  const key = `${W.date}|${clubId}|${f.wageBudget}|${f.transferBudget}|${(club.squad || []).length}`;
  let m = MEMO.get(W);
  if (!m || m.key !== key) {
    const room = (f.wageBudget || 0) - wageBill(W, clubId);
    m = { key, room, rows: new Map() }; MEMO.set(W, m);
  }
  let r = m.rows.get(pid);
  if (!r) { r = signOutlook(W, p, club, { room: m.room }); m.rows.set(pid, r); }
  return r;
}

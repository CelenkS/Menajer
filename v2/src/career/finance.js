// Menajer 26 — club finance: every income and cost line, instalments, add-ons, sell-on, debt (T4).
// Rule: wages are ONLY a cost. Nothing is derived from the wage bill as income (the old `wages*0.62` exploit).
import { clamp, dow, day, month, money, addMonths, seasonOf, squadOf, loanOf } from './util.js';
import { clubWealth, leagueWealth, leagueAvgRep } from './config.js';
import { mail } from './events.js';
import { ticketMult } from './attendance.js';

export const INCOME = ['gate', 'tv', 'prize', 'sponsor', 'merch', 'transfers', 'loans', 'other'];
export const SPEND = ['wages', 'staff', 'transfers', 'agents', 'bonuses', 'facilities', 'youth', 'scouting', 'interest', 'loanRepay', 'other'];
export const LINE_TR = { gate: 'Bilet geliri', tv: 'Yayın geliri', prize: 'Ödül parası', sponsor: 'Sponsorluk', merch: 'Forma ve ürün satışı', transfers: 'Transfer', loans: 'Kiralık bedelleri', other: 'Diğer', wages: 'Oyuncu maaşları', staff: 'Teknik ekip maaşları', agents: 'Menajer ücretleri', bonuses: 'Primler', facilities: 'Tesis giderleri', youth: 'Altyapı', scouting: 'Gözlem', interest: 'Faiz' };

/** Formula revenue (annual, €) for a club: 40M · M · 2^((rep − league avg rep)/10). Turkey top flight avg ≈ 40M. */
export function formulaRevenue(W, club) {
  const M = clubWealth(W, club);
  return 40e6 * M * Math.pow(2, ((club.rep || 50) - leagueAvgRep(W, club.compId)) / 10);
}
export function wageBill(W, clubId) {
  let w = 0;
  for (const p of squadOf(W, clubId)) if (p.con) w += p.con.wage * (loanOf(p) && loanOf(p).fromClubId !== clubId && loanOf(p).wageShare != null ? loanOf(p).wageShare : 1);
  const club = W.clubs[clubId];
  for (const id of club.youthSquad || []) { const p = W.players[id]; if (p && p.con) w += p.con.wage; }
  // our players out on loan: we still pay (1 − wageShare)
  for (const id of club.loanedOut || []) { const p = W.players[id]; if (p && p.con && loanOf(p)) w += p.con.wage * (1 - (loanOf(p).wageShare ?? 1)); }
  return w;
}
export function staffBill(W, clubId) {
  let w = 0; for (const id of W.clubs[clubId].staffIds || []) { const s = W.people[id]; if (s && s.contract) w += s.contract.wage; }
  return w;
}
export const ticketPrice = (W, club) => Math.round(12 * Math.sqrt(clubWealth(W, club)) * (0.7 + (club.rep || 50) / 100));

/** Initialise finance model parameters for a club (idempotent). Anchors revenue to the existing wage bill so no world starts broke. */
export function init(W, club) {
  const f = (club.finance = club.finance || {});
  f.income = f.income || {}; f.spend = f.spend || {};
  for (const k of INCOME) f.income[k] = f.income[k] || 0;
  for (const k of SPEND) f.spend[k] = f.spend[k] || 0;
  f.instalments = f.instalments || []; f.history = f.history || []; f.debt = f.debt || 0;
  if (!f.model) {
    const formula = formulaRevenue(W, club);
    const wb = wageBill(W, club.id) * 52;
    // geometric mean of the formula and a 60% wage ratio, with the wage bill at most 75% of it: a big-wage league
    // (wages 120% of revenue) no longer starts broke. Not capped from above: fixed costs (facilities, academy, scouting,
    // stadium) follow league wealth, so a smaller revenue would sink the low-wage leagues instead
    const R = wb > 0 ? Math.max(Math.sqrt(formula * (wb / 0.6)), wb / 0.75) : formula;
    f.model = { revenue: money(R), repAtSign: club.rep, fv: 2 }; // fv 2: fixed costs follow revenue (fixedCosts)
    calibrate(W, club);
  }
  if (f.balance == null) f.balance = money(f.model.revenue * 0.15);
  return f;
}
/**
 * Expected annual league gate receipts, from the same crowd the attendance model draws on an ordinary day (supporters'
 * base × 0.82 × league-tier factor, within 6%..100% of the seats; career/attendance.js) times the league's home games.
 * Before: seats × a reputation fill × 17 games, which planned a full house for every big, empty ground.
 */
const TIER_F = [1, 1, 0.94, 0.88, 0.84];
export function expectedGate(W, club) {
  const seats = club.stadium?.seats || 15000;
  const rep = club.rep || 50;
  const fb = club.fans && club.fans.base;
  let base = fb ? fb * 0.82 : seats * clamp(0.3 + rep / 160, 0.15, 1);
  if (fb && fb >= seats * 1.02) base *= 1 + rep / 800;
  const comp = W.comps && W.comps[club.compId];
  const att = clamp(base * (TIER_F[Math.min(4, (comp && comp.tier) || 1)] || 0.84), seats * 0.06, seats);
  const games = comp && comp.teams && comp.teams.length > 1 ? (comp.teams.length - 1) * ((comp.format && comp.format.rr) || 2) / 2 : 17;
  return att * ticketPrice(W, club) * games;
}
/** Split model revenue into lines: TV and gate are structural; merch 10%; commercial/sponsor fills the rest (≥12%). */
export function calibrate(W, club) {
  const m = club.finance.model, R = m.revenue, M = clubWealth(W, club);
  const tvFull = 0.3 * 40e6 * M + 0.1 * 40e6 * M + 4e6 * M / 3;
  m.merch = money(R * 0.1);
  const gate = expectedGate(W, club);
  // league money (TV + merit + prize) is at most what the rest of the budget leaves (and never above 60% of revenue):
  // the club's real income then adds up to its revenue instead of TV alone paying 1.5× it
  m.tvScale = +clamp(Math.min(R * 0.6, R * 0.78 - gate) / Math.max(1, tvFull), 0.05, 1).toFixed(3);
  m.sponsor = money(Math.max(R * 0.12, R - tvFull * m.tvScale - gate - m.merch));
}
/** Share of the league's TV/merit/prize money this club's deals give it (1 = full; older saves keep 1 until their next season-end calibration). */
export function tvScaleOf(W, club) {
  const m = club.finance && club.finance.model;
  return (m && m.tvScale) ?? 1;
}
/** League TV: equal share paid monthly = 30% of an average club's formula revenue (× tvScaleOf); merit 10% paid at season end. */
export function tvEqualAnnual(W, club) {
  return 0.3 * 40e6 * clubWealth(W, club) * tvScaleOf(W, club);
}
function add(f, kind, line, v) { if (kind === 'in') { f.income[line] = (f.income[line] || 0) + v; f.balance += v; } else { f.spend[line] = (f.spend[line] || 0) + v; f.balance -= v; } }
export const credit = (club, line, v) => add(club.finance, 'in', line, v);
/*
 * Monthly ledger, the user's club only (finance screen "Aylık döküm"). The season-to-date lines are diffed at each 1st of
 * the month, so the direct mutations elsewhere (press fines, signing bonuses, compensation) are counted too; the
 * season-end reset carries the open month over in `acc`. f.led = {from, base:{in,out}, acc, rows:[{m, from, in, out, bal}]}.
 */
const nz = (o) => { const r = {}; for (const k in o || {}) if (o[k]) r[k] = o[k]; return r; };
const diffL = (cur, base) => { const r = {}; for (const k in cur || {}) { const d = Math.round((cur[k] || 0) - ((base && base[k]) || 0)); if (d) r[k] = d; } return r; };
const sumL = (a, b) => { const r = { ...a }; for (const k in b || {}) r[k] = (r[k] || 0) + b[k]; return r; };
function ledgerOpen(W, f) { if (!f.led) f.led = { from: W.date, base: { in: nz(f.income), out: nz(f.spend) }, acc: null, rows: [] }; return f.led; }
/** The open month so far: {in, out} by line key. */
function ledgerNow(f) { const L = f.led; return { in: sumL(L.acc?.in, diffL(f.income, L.base.in)), out: sumL(L.acc?.out, diffL(f.spend, L.base.out)) }; }
function ledgerRoll(W, f) {
  const L = f.led; const now = ledgerNow(f);
  L.rows.push({ m: addMonths(W.date, -1).slice(0, 7), from: L.from, in: now.in, out: now.out, bal: Math.round(f.balance) });
  if (L.rows.length > 24) L.rows.shift();
  L.base = { in: nz(f.income), out: nz(f.spend) }; L.acc = null; L.from = W.date;
}
/** Closed months plus the open one (`live`), oldest first; [] for clubs without a ledger. */
export function ledger(W, clubId) {
  const f = W.clubs[clubId]?.finance; if (!f || !f.led) return [];
  const now = ledgerNow(f);
  return [...f.led.rows, { m: W.date.slice(0, 7), from: f.led.from, in: now.in, out: now.out, bal: Math.round(f.balance), live: true }];
}
export const debit = (club, line, v) => add(club.finance, 'out', line, v);

/** Gate receipts for a home match. att from T1/T2 if known, else estimated. Returns {att, gate}. */
export function matchday(W, homeClub, opts = {}) {
  const f = init(W, homeClub);
  const seats = homeClub.stadium?.seats || 15000;
  const mood = homeClub.fans?.mood ?? 60;
  let fill = clamp(0.3 + (homeClub.rep || 50) / 160 + (mood - 60) / 250 + (opts.derby ? 0.2 : 0) + (opts.big ? 0.1 : 0), 0.15, 1);
  const att = opts.att ?? Math.round(seats * fill);
  // the ticket policy (career/attendance.js) moves the price; the attendance it costs is already in att
  const gate = Math.round(att * ticketPrice(W, homeClub) * ticketMult(homeClub) * (opts.cup ? 0.8 : 1));
  add(f, 'in', 'gate', gate);
  // match-day costs (stewarding, ops): 12% of gate
  add(f, 'out', 'facilities', Math.round(gate * 0.12));
  void W;
  return { att, gate };
}

/** Daily processor: weekly wages (Monday), monthly lines (1st), instalments due. */
export function daily(W, ctx) {
  const mon = dow(W.date) === 1;
  const first = day(W.date) === 1;
  for (const cid in W.clubs) {
    const club = W.clubs[cid];
    const f = init(W, club);
    if (W.me && W.me.clubId === +cid) { if (first && f.led) ledgerRoll(W, f); else ledgerOpen(W, f); } else if (f.led) delete f.led;
    if (mon) {
      add(f, 'out', 'wages', Math.round(wageBill(W, +cid)));
      add(f, 'out', 'staff', Math.round(staffBill(W, +cid)));
    }
    if (first) monthlyClub(W, ctx, club);
    if (f.instalments.length) {
      for (const it of f.instalments) {
        if (it.paid || it.due > W.date) continue;
        it.paid = true;
        add(f, 'out', 'transfers', it.amount);
        const to = W.clubs[it.to]; if (to) add(init(W, to), 'in', 'transfers', it.amount);
      }
      f.instalments = f.instalments.filter((x) => !x.paid);
    }
  }
}
/**
 * Long-term loan (T1 schema: finance.loan = {principal, rate, until} | null). Monthly: interest principal·rate/12
 * (spend 'interest') and an equal share of what is left so it reaches 0 at `until` (spend 'loanRepay').
 * @returns {{interest:number, repay:number}}
 */
export function serviceLoan(W, ctx, club) {
  const f = club.finance; const L = f && f.loan;
  if (!L) return { interest: 0, repay: 0 };
  if (!(L.principal > 0)) { f.loan = null; return { interest: 0, repay: 0 }; }
  const interest = Math.round(L.principal * (L.rate || 0) / 12);
  const left = monthsLeft(W.date, L.until);
  const repay = left <= 1 ? L.principal : Math.round(L.principal / left);
  add(f, 'out', 'interest', interest);
  add(f, 'out', 'loanRepay', repay);
  L.principal = Math.max(0, L.principal - repay);
  if (L.principal <= 0) {
    f.loan = null;
    if (W.me && W.me.clubId === club.id && ctx) mail(W, ctx, { from: 'Mali işler', subject: 'Kredi kapandı', body: 'Kulübün uzun vadeli kredisinin son taksiti ödendi. Faiz yükü sona erdi.', kind: 'info' });
  }
  return { interest, repay };
}
const monthsLeft = (date, until) => { if (!until) return 1; return Math.max(1, (+until.slice(0, 4) - +date.slice(0, 4)) * 12 + (+until.slice(5, 7) - +date.slice(5, 7)) + 1); };
/** Monthly loan payment now (interest + repayment), for budgets and the finance screen. */
export function loanMonthly(W, f) {
  const L = f && f.loan; if (!L || !(L.principal > 0)) return 0;
  const left = monthsLeft(W.date, L.until);
  return Math.round(L.principal * (L.rate || 0) / 12 + (left <= 1 ? L.principal : L.principal / left));
}
/** Everything the club owes: overdraft + loan principal + unpaid instalments. */
export function totalDebt(club) {
  const f = club.finance || {};
  return Math.max(0, -(f.balance ?? 0)) + ((f.loan && f.loan.principal) || 0) + instalmentDebt(club);
}
/** "In the red": overdrawn, or loan + overdraft above half a year's revenue. */
export function inRed(club) {
  const f = club.finance || {}; const R = (f.model && f.model.revenue) || f.revenueEst || 1;
  return (f.balance ?? 0) < 0 || (Math.max(0, -(f.balance ?? 0)) + ((f.loan && f.loan.principal) || 0)) > 0.5 * R;
}
function monthlyClub(W, ctx, club) {
  const f = club.finance;
  serviceLoan(W, ctx, club);
  add(f, 'in', 'sponsor', Math.round(f.model.sponsor / 12));
  const moodF = 0.8 + ((club.fans?.mood ?? 60) / 250);
  add(f, 'in', 'merch', Math.round(f.model.merch / 12 * moodF));
  add(f, 'in', 'tv', Math.round(tvEqualAnnual(W, club) / 12));
  const fx = fixedCosts(W, club);
  add(f, 'out', 'facilities', Math.round(fx.facilities / 12));
  add(f, 'out', 'youth', Math.round(fx.youth / 12));
  add(f, 'out', 'scouting', Math.round(fx.scouting / 12));
  if (f.balance < 0) {
    const i = Math.round(-f.balance * 0.006);
    add(f, 'out', 'interest', i);
    f.debt = -f.balance;
  } else f.debt = 0;
  const user = (W.me && W.me.clubId != null && W.me.clubId === club.id);
  if (user && f.balance < -0.2 * f.model.revenue && !f.warnedDebt) {
    f.warnedDebt = true;
    mail(W, ctx, { from: 'Yönetim kurulu', subject: 'Mali durum alarm veriyor', body: 'Kulübün borcu yıllık gelirin beşte birini aştı. Yönetim maaş yükünü azaltmanızı ve transfer harcamalarını durdurmanızı bekliyor.', kind: 'board' });
  }
  if (f.balance > 0) f.warnedDebt = false;
}

/** Facility/academy/scouting weights (relative cost of the club's levels and scouts). */
function fixedWeights(W, club) {
  const fac = club.facilities || { train: 10, youth: 10, recruit: 10 };
  const scouts = (club.staffIds || []).filter((id) => W.people[id]?.role === 'scout').length;
  return { facilities: ((fac.train || 10) + (fac.youth || 10)) * 9000, youth: (fac.youth || 10) * 7000, scouting: (fac.recruit || 10) * 3500 + scouts * 2500 };
}
/**
 * Annual running costs {facilities, youth, scouting}. New worlds (model.fv 2): a share of revenue fixed once, when the club's
 * first month is booked (wages and staff known): what the budget leaves after wages, staff, agents/bonuses and match-day costs
 * leaving an 11% margin for signings, raises and bonuses, kept to 6–55% of revenue; later it follows revenue and grows with facility upgrades and extra scouts.
 * Older saves keep the league-wealth formula (seed 33 audit: lower leagues paid 25–50% of revenue for it, the rich ones 9%).
 */
export function fixedCosts(W, club) {
  const f = club.finance, m = f.model, w = fixedWeights(W, club);
  const sumW = w.facilities + w.youth + w.scouting;
  let total;
  if (m.fv === 2) {
    if (m.fixedShare == null) {
      const R = m.revenue, pay = (wageBill(W, club.id) + staffBill(W, club.id)) * 52;
      m.fixedShare = +clamp((R * 0.85 - pay - 0.12 * expectedGate(W, club)) / R, 0.06, 0.55).toFixed(3); // cap 0.4 left low-wage leagues +22–32% a season (seed 33)
      m.fixedW = sumW;
    }
    total = m.revenue * m.fixedShare * sumW / Math.max(1, m.fixedW || sumW);
  } else total = 12 * Math.sqrt(clubWealth(W, club)) * sumW;
  return { facilities: total * w.facilities / sumW, youth: total * w.youth / sumW, scouting: total * w.scouting / sumW, total };
}

/** Season-end: prize money, TV merit, history row, model re-estimate from real income (no wage-derived income). */
export function seasonEnd(W, ctx, standings = {}) {
  for (const cid in W.clubs) {
    const club = W.clubs[cid]; const f = init(W, club);
    const st = standings[cid];
    if (st) {
      const share = (st.n - st.pos) / Math.max(1, st.n - 1); // 1 for champion, 0 for last
      const M = clubWealth(W, club);
      const ts = tvScaleOf(W, club);
      add(f, 'in', 'tv', Math.round(0.1 * 40e6 * M * ts * st.n * share / (st.n / 2)));
      add(f, 'in', 'prize', Math.round(4e6 * M * ts * Math.pow(share, 2)));
    }
    const inc = Object.assign({}, f.income), sp = Object.assign({}, f.spend);
    const totIn = Object.values(inc).reduce((s, x) => s + x, 0), totOut = Object.values(sp).reduce((s, x) => s + x, 0);
    f.history.push({ season: seasonOf(W.date) - (month(W.date) >= 7 ? 1 : 0), income: inc, spend: sp, totIn, totOut, balance: f.balance });
    if (f.history.length > 15) f.history.shift();
    if (f.led) { f.led.acc = ledgerNow(f); f.led.base = { in: {}, out: {} }; } // lines reset below: keep the open month
    // operating revenue (excl. transfers) drifts the model toward reality, slowly (sponsors renegotiate)
    const op = totIn - (inc.transfers || 0) - (inc.loans || 0);
    if (op > 0) {
      // commercial deals follow reputation: +/-1 rep ≈ +/-3.5% revenue, and 20% of the gap to actual income
      const repF = Math.pow(2, ((club.rep || 50) - (f.model.repAtSign ?? club.rep ?? 50)) / 20);
      f.model.revenue = money((0.8 * f.model.revenue + 0.2 * op) * clamp(repF, 0.85, 1.2));
      f.model.repAtSign = club.rep;
      calibrate(W, club);
    }
    for (const k of INCOME) f.income[k] = 0;
    for (const k of SPEND) f.spend[k] = 0;
  }
  void ctx;
}

/** Schedule a transfer fee: upfront now, the rest in monthly instalments. */
export function payFee(W, buyer, seller, fee, instalments = null) {
  init(W, buyer); if (seller) init(W, seller);
  const n = instalments && instalments.n ? clamp(instalments.n, 1, 36) : 0;
  const upfront = n ? Math.round(fee * clamp(instalments.upfront ?? 0.4, 0.1, 1)) : fee;
  add(buyer.finance, 'out', 'transfers', upfront);
  if (seller) add(seller.finance, 'in', 'transfers', upfront);
  const rest = fee - upfront;
  for (let i = 1; i <= n && rest > 0; i++) buyer.finance.instalments.push({ to: seller ? seller.id : null, amount: Math.round(rest / n), due: addMonths(W.date, i), label: 'taksit' });
  return { upfront, rest };
}
/** Outstanding instalment debt (for the UI "taksit borcu"). */
export const instalmentDebt = (club) => (club.finance?.instalments || []).reduce((s, x) => s + x.amount, 0);

/** Finance summary for the UI and AI. */
export function summary(W, clubId) {
  const club = W.clubs[clubId]; const f = init(W, club);
  const wb = wageBill(W, clubId), sb = staffBill(W, clubId);
  return {
    balance: f.balance, transferBudget: f.transferBudget || 0, wageBudget: f.wageBudget || 0,
    wageBill: wb, staffBill: sb, wageRoom: Math.max(0, (f.wageBudget || 0) - wb),
    wageRatio: +(wb * 52 / Math.max(1, f.model.revenue)).toFixed(2), revenue: f.model.revenue,
    income: f.income, spend: f.spend, instalmentDebt: instalmentDebt(club), debt: f.debt, history: f.history,
    months: ledger(W, clubId), instalments: (f.instalments || []).map((x) => ({ to: x.to, amount: x.amount, due: x.due })),
    loan: f.loan ? { ...f.loan } : null, loanMonthly: loanMonthly(W, f), totalDebt: totalDebt(club), inRed: inRed(club),
    ticket: Math.round(ticketPrice(W, club) * ticketMult(club)), ticketPolicy: club.finance.ticketPolicy || 'normal',
  };
}
/** Loan payments over the next 12 months (interest on the falling balance + repayments). */
function loanYear(W, f) {
  const L = f.loan; if (!L || !(L.principal > 0)) return 0;
  let p = L.principal, t = 0, d = W.date;
  for (let i = 0; i < 12 && p > 0; i++) { const left = monthsLeft(d, L.until); const r = left <= 1 ? p : p / left; t += p * (L.rate || 0) / 12 + r; p -= r; d = addMonths(d, 1); }
  return Math.round(t);
}
/** 12-month forecast (no transfers): for the monthly P&L view. */
export function forecast(W, clubId) {
  const club = W.clubs[clubId]; const f = init(W, club);
  const homeGames = 17;
  // price policy: dearer tickets, fewer people (attendance.js elasticity 0.75) → net ×m^0.25
  const gate = (club.stadium?.seats || 15000) * 0.65 * ticketPrice(W, club) * Math.pow(ticketMult(club), 0.25) * homeGames;
  const tv = tvEqualAnnual(W, club);
  const income = f.model.sponsor + f.model.merch + tv + gate;
  const facCost = fixedCosts(W, club).total;
  const wages = wageBill(W, clubId) * 52, staffY = staffBill(W, clubId) * 52, inst = instalmentDebt(club), loanY = loanYear(W, f);
  const costs = wages + staffY + facCost + inst + loanY;
  // parts: the same sums broken down for the finance screen (they add up to income and costs)
  const R = Math.round;
  return { income: R(income), costs: R(costs), net: R(income - costs),
    parts: { income: { gate: R(gate), tv: R(tv), sponsor: R(f.model.sponsor), merch: R(f.model.merch) }, costs: { wages: R(wages), staff: R(staffY), facilities: R(facCost), instalments: R(inst), loan: R(loanY) } } };
}
export { leagueWealth };

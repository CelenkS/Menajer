// Menajer 26 — contracts: demands, personal-terms negotiation engine (transfers, free agents, renewals),
// squad roles, release clauses, expiry, AI renewals (T4).
// UX contract (competitors.md §3b-F): offers are built from a few chips; a live acceptance meter replaces blind rounds;
// at most 2–4 rounds (agent patience); wage demands are checked against the club's wage scale (no 3× spikes).
import { eurWk } from './util.js';
import { clamp, ageOf, money, seasonEnd, seasonOf, daysBetween, squadOf, slotOf, addDays, isHuman, setListed, loanOf, idShard } from './util.js';
import { ROLE_SHARE, ROLE_TR, clubWealth, minWage, rulesFor } from './config.js';
import { wageDemand, interestIn, teamLevel, caOf, playerValue, marketWage, rankAtSlot } from './valuation.js';
import { feeDemand, agentOf, rounds as agentRounds, concession } from './agents.js';
import { mail, news } from './events.js';
import { negoText, newsText, L } from './text.js';

export const ROLES = ['star', 'first', 'rotation', 'backup', 'youth'];
const roleIdx = (r) => ROLES.indexOf(r);

/** The squad role a player believes he deserves at `club` (rank at his slot and level vs team). */
export function deservedRole(W, p, club) {
  const age = ageOf(W, p); const lvl = teamLevel(W, club.id); const ca = caOf(p);
  const rank = rankAtSlot(W, club.id, p);
  if (age <= 19 && ca < lvl - 12) return 'youth';
  if (rank === 0 && ca >= lvl + 8) return 'star';
  if (rank === 0 || ca >= lvl + 2) return 'first';
  if (rank <= 1 || ca >= lvl - 6) return 'rotation';
  return 'backup';
}
export const preferredYears = (age) => (age <= 24 ? 5 : age <= 28 ? 4 : age <= 30 ? 3 : 2);
/** Longest contract a club offers by age (AI policy; user may go higher at his own risk). */
export const clubMaxYears = (age) => (age <= 27 ? 5 : age <= 29 ? 4 : age <= 31 ? 2 : 1);

/**
 * Full demand of a player for a deal.
 * @param {'transfer'|'loan'|'free'|'renew'|'precontract'} kind
 */
export function demand(W, p, club, kind = 'transfer', fee = 0) {
  const age = ageOf(W, p);
  const daysFree = p.clubId == null && p.freeSince ? daysBetween(p.freeSince, W.date) : 0;
  let wage = wageDemand(W, p, club, { renewal: kind === 'renew', daysFree });
  if (kind === 'renew') {
    // renewals: at least current wage +5% (happy) or +15% (unsettled), capped at 2.2× current (no 3× spikes)
    const cur = p.con?.wage || wage;
    const happyF = (p.morale ?? 60) >= 55 ? 1.05 : 1.15;
    wage = money(clamp(Math.max(wage, cur * happyF), cur, cur * 2.2));
  }
  const role = deservedRole(W, p, club);
  const ca = caOf(p), lvl = teamLevel(W, club.id);
  const wantsRelease = ca >= lvl + 8 || (p.hid?.amb ?? 10) >= 15;
  const release = wantsRelease ? money(playerValue(W, p) * (ca >= lvl + 15 ? 1.4 : 2.2) + 1e5) : null;
  const free = kind === 'free' || kind === 'precontract';
  // a player who outgrows a weaker club wants a way out if it goes down; a title bonus scales with his wage
  const relRelease = !release && kind !== 'loan' && (ca >= lvl + 3 || (p.hid?.amb ?? 10) >= 12) ? money(playerValue(W, p) * 0.8 + 1e5) : null;
  return {
    wage, years: clamp(preferredYears(age), 1, 5), role, release, relRelease, titleBonus: kind === 'loan' ? 0 : money(wage * (ca >= lvl ? 8 : 5)),
    signingBonus: free ? money(wage * 12) : kind === 'transfer' ? money(wage * 4) : kind === 'renew' ? money(wage * 3) : 0,
    loyaltyBonus: 0, appsBonus: money(wage * 0.15), goalBonus: ['ST', 'AMC', 'AML', 'AMR'].includes(p.pos[0]) ? money(wage * 0.2) : 0,
    agentFee: feeDemand(W, p, kind === 'precontract' ? 'free' : kind, fee, wage),
  };
}

/**
 * Score an offer against a demand. 0 = exactly acceptable; positive = generous.
 * Returns {score, meter 0..1, step 0..4, reasons[]} — the live acceptance meter the UI shows while dragging.
 */
export function evaluate(W, p, club, d, o, kind = 'transfer', interest = null) {
  const reasons = [];
  let s = 0;
  const r = o.wage / Math.max(1, d.wage);
  s += clamp((r - 1) * 2.2, -1.2, 0.5);
  if (r < 0.95) reasons.push('Maaş beklentinin altında');
  const yd = (o.years || d.years) - d.years;
  s -= Math.abs(yd) * 0.06; if (Math.abs(yd) >= 2) reasons.push(yd > 0 ? 'Bu kadar uzun sözleşme istemiyor' : 'Daha uzun bir sözleşme istiyor');
  const rd = roleIdx(o.role || d.role) - roleIdx(d.role);
  if (rd > 0) { s -= rd * 0.14; reasons.push(`Kendini ${ROLE_TR[d.role].toLowerCase()} olarak görüyor`); } else if (rd < 0) s += 0.04;
  if (d.release) {
    if (!o.release) { s -= 0.1; reasons.push('Serbest kalma maddesi istiyor'); } else s += clamp((d.release - o.release) / d.release * 0.3, -0.15, 0.15);
  }
  s += clamp((o.signingBonus || 0) / Math.max(1, d.wage * 52) * 0.8 - (d.signingBonus || 0) / Math.max(1, d.wage * 52) * 0.8, -0.25, 0.25);
  s += ((o.appsBonus ?? d.appsBonus) - d.appsBonus) / Math.max(1, d.wage) * 0.15;
  s += clamp(((o.goalBonus ?? d.goalBonus) - (d.goalBonus || 0)) / Math.max(1, d.wage) * 0.12, -0.08, 0.06);
  s += clamp(((o.titleBonus ?? d.titleBonus ?? 0) - (d.titleBonus || 0)) / Math.max(1, d.wage * 10) * 0.12, -0.08, 0.06);
  if (d.relRelease && o.relRelease === null) { s -= 0.06; reasons.push('Küme düşme maddesi istiyor'); }
  if (!d.release && o.release && kind !== 'renew') s += 0.05;
  const ra = (o.agentFee ?? d.agentFee) / Math.max(1, d.agentFee);
  s += clamp((ra - 1) * 0.5, -0.4, 0.1); if (ra < 0.85) reasons.push('Menajer ücreti düşük bulundu');
  s += Math.min(2, (o.promises || []).length) * 0.04;
  if (kind !== 'renew' && interest) { s += (interest.v - 0.5) * 0.6; if (interest.v < 0.4) reasons.push('Kulübe ilgisi az; talebin üstünü bekliyor'); }
  if (kind === 'renew') { s += ((p.morale ?? 60) - 55) / 200 - (p.happy?.wantAway ? 0.3 : 0); if (p.happy?.wantAway) reasons.unshift('Kulüpten ayrılmak istiyor'); else if ((p.morale ?? 60) < 50) reasons.push('Morali düşük; talebin biraz üstünü bekliyor'); }
  const meter = clamp(0.5 + s * 2, 0, 1);
  return { score: s, meter, step: Math.min(4, Math.floor(meter * 5)), reasons: reasons.slice(0, 3) };
}

/**
 * Open a personal-terms talk (user). kind: transfer | loan | free | renew | precontract
 * Stored in W.career.talks[id]. The agent's opening line comes from script-tr (agentOpen.hot/warm/cool/cold, renewOpen.*).
 */
export function openTalk(W, ctx, pid, clubId, kind, extra = {}) {
  const p = W.players[pid]; const club = W.clubs[clubId];
  W.career.talks = W.career.talks || {};
  const interest = kind === 'renew' ? null : interestIn(W, p, club, extra);
  if (interest && interest.refuses) return { ok: false, msg: `${p.name} kulübünüzle görüşmek istemiyor: ${interest.reasons.join(', ').toLocaleLowerCase('tr') || 'ilgilenmiyor'}.`, interest };
  if (kind === 'renew' && p.happy?.wantAway && (p.hid?.amb ?? 10) >= 14) return { ok: false, msg: `${p.name} sözleşme konuşmak istemiyor; ayrılmak istiyor. Seçenekler: satış listesine koymak, birebir görüşmede söz vermek ya da rolünü değiştirmek.`, paths: ['list', 'talk', 'role'] };
  const d = demand(W, p, club, kind === 'precontract' ? 'precontract' : kind, extra.fee || 0);
  const a = agentOf(W, p);
  const id = 't' + (Object.keys(W.career.talks).length + 1) + '_' + pid;
  const tier = !interest ? null : interest.v > 0.72 ? 'hot' : interest.v > 0.48 ? 'warm' : interest.v > 0.26 ? 'cool' : 'cold';
  const ctxT = { oyuncu: p.name, menajer: a ? a.name : 'Menajer', kulup: club.name, maas: eurWk(d.wage), sure: String(d.years) };
  const open = kind === 'renew' ? negoText('renewOpen.' + ((p.hid?.loy ?? 10) >= 14 ? 'loyal' : p.happy?.wantAway ? 'leaving' : 'unsure'), ctxT) : negoText('agentOpen.' + tier, ctxT);
  W.career.talks[id] = { id, pid, clubId, kind, offerId: extra.offerId || null, demand: d, round: 0, maxRounds: agentRounds(a), status: 'open', history: [{ by: 'agent', text: open, demand: { ...d } }], opened: W.date, expires: addDays(W.date, 10), interest: interest ? interest.v : null };
  return { ok: true, talk: W.career.talks[id] };
}

/** Live preview for the UI while the user edits chips (no state change). */
export function preview(W, talkId, offer) {
  const t = W.career.talks[talkId]; const p = W.players[t.pid]; const club = W.clubs[t.clubId];
  const it = t.kind === 'renew' ? null : interestIn(W, p, club);
  const e = evaluate(W, p, club, t.demand, offer, t.kind, it);
  const cost = (offer.wage || 0) * 52 * (offer.years || t.demand.years) + (offer.signingBonus || 0) + (offer.agentFee ?? t.demand.agentFee);
  return { ...e, totalCost: money(cost), label: ['Reddeder', 'İsteksiz', 'Kararsız', 'Olumlu', 'Kabul eder'][e.step] };
}

/**
 * Propose terms. Agent accepts (score ≥ 0), counters (moves toward our offer by his concession), or walks when the
 * score is hopeless or rounds run out. Returns {status:'accepted'|'counter'|'walked', text, demand}.
 */
export function propose(W, ctx, talkId, offer) {
  const t = W.career.talks[talkId]; if (!t || t.status !== 'open') return { ok: false, msg: 'Görüşme açık değil.' };
  const p = W.players[t.pid]; const club = W.clubs[t.clubId]; const a = agentOf(W, p);
  const it = t.kind === 'renew' ? null : interestIn(W, p, club);
  const e = evaluate(W, p, club, t.demand, offer, t.kind, it);
  t.round++;
  const tctx = { oyuncu: p.name, menajer: a ? a.name : 'Menajer', kulup: club.name, karsiTeklif: eurWk(t.demand.wage) };
  if (e.score >= 0) {
    t.status = 'accepted'; t.agreed = Object.assign({}, t.demand, offer);
    const text = negoText('agentAccept', tctx, 'Anlaştık.');
    t.history.push({ by: 'user', offer }, { by: 'agent', text });
    return { ok: true, status: 'accepted', text, terms: t.agreed };
  }
  if (e.score < -0.45 || t.round >= t.maxRounds) {
    t.status = 'walked'; const text = negoText('agentWalk', tctx, 'Görüşmeleri burada bitiriyoruz.');
    t.history.push({ by: 'user', offer }, { by: 'agent', text });
    if (t.kind === 'renew') p.happy = Object.assign(p.happy || {}, { renewFailed: W.date });
    return { ok: true, status: 'walked', text, reasons: e.reasons };
  }
  // counter: concede part of the gap on each chip
  const c = concession(a);
  const d = t.demand;
  const before = { ...d };
  if (offer.wage < d.wage) d.wage = money(d.wage - (d.wage - offer.wage) * c);
  // length: two years apart is a sticking point; the agent meets us one year closer
  if (offer.years && Math.abs(offer.years - d.years) >= 2) d.years = clamp(d.years + Math.sign(offer.years - d.years), 1, 5);
  // bonuses: concede part of the gap like the wage
  for (const k of ['appsBonus', 'goalBonus', 'titleBonus']) if (offer[k] != null && d[k] && offer[k] < d[k]) d[k] = money(d[k] - (d[k] - offer[k]) * c);
  if (offer.agentFee != null && offer.agentFee < d.agentFee) d.agentFee = money(d.agentFee - (d.agentFee - offer.agentFee) * c);
  if (offer.signingBonus != null && offer.signingBonus < d.signingBonus) d.signingBonus = money(d.signingBonus - (d.signingBonus - offer.signingBonus) * c);
  if (offer.role && roleIdx(offer.role) > roleIdx(d.role) && t.round >= 2 && c > 0.25) d.role = ROLES[roleIdx(d.role) + 1];
  if (d.release && offer.release) d.release = money(Math.max(offer.release, d.release * (1 - c * 0.3)));
  tctx.karsiTeklif = eurWk(d.wage);
  const text = (e.score < -0.25 ? negoText('agentFar', tctx, 'Aramızda büyük fark var.') : negoText('agentCounter', tctx, 'Biraz daha yaklaşmamız lazım.')) + (t.round === t.maxRounds - 1 ? ' ' + negoText('agentThreat', tctx, '') : '');
  const changes = Object.keys(d).filter((k) => before[k] !== d[k]).map((k) => ({ k, from: before[k], to: d[k] }));
  t.history.push({ by: 'user', offer }, { by: 'agent', text, demand: { ...d }, changes });
  return { ok: true, status: 'counter', text, demand: { ...d }, changes, reasons: e.reasons, roundsLeft: t.maxRounds - t.round };
}

/** Write agreed terms into a player's contract. Promises are registered by promises.js. */
export function applyContract(W, p, clubId, terms, kind = 'transfer') {
  const years = clamp(terms.years || 2, 1, 5);
  const start = W.date.slice(5) >= '07-01' || W.date.slice(5) < '01-01' ? seasonOf(W.date) : seasonOf(W.date);
  const keepLoan = kind === 'renew' ? loanOf(p) : null;
  p.con = { wage: money(terms.wage), until: seasonEnd(start + years - 1), release: terms.release || null, role: terms.role || 'rotation', bonuses: { apps: terms.appsBonus || 0, goals: terms.goalBonus || 0, signing: terms.signingBonus || 0, loyalty: terms.loyaltyBonus || 0, title: terms.titleBonus || 0 }, relRelease: terms.relRelease || null, since: W.date, clubId, loan: keepLoan };
  if (kind === 'renew') { p.happy = Object.assign(p.happy || {}, { renewedAt: W.date }); p.morale = clamp((p.morale ?? 60) + 6, 0, 100); }
  const club = W.clubs[clubId];
  if (club && club.finance) {
    const sb = terms.signingBonus || 0, af = terms.agentFee || 0;
    club.finance.balance -= sb + af; club.finance.spend.bonuses = (club.finance.spend.bonuses || 0) + sb; club.finance.spend.agents = (club.finance.spend.agents || 0) + af;
  }
  return p.con;
}

/** AI-side terms: will the player accept the buying club's standard offer? Returns terms or null. */
export function aiTerms(W, p, club, kind, fee = 0, opts = {}) {
  const d = demand(W, p, club, kind, fee);
  const it = kind === 'renew' ? null : interestIn(W, p, club);
  // deadline day: a listed player who is not wanted where he is takes a step down rather than a season in the stands
  const relax = !!(opts.relax && p.listed);
  if (it && it.refuses && !relax) return null;
  const age = ageOf(W, p);
  const offer = { ...d, years: Math.min(d.years, clubMaxYears(age)), release: d.release };
  const e = evaluate(W, p, club, d, offer, kind, it);
  if (e.score < (relax ? -0.45 : -0.1) && !(kind === 'free' && p.freeSince && daysBetween(p.freeSince, W.date) > 45)) return null;
  // AI clubs bargain the one-off costs down and avoid one-year churn deals (long careers stay solvent)
  offer.agentFee = money((offer.agentFee || 0) * 0.45); offer.signingBonus = money((offer.signingBonus || 0) * 0.5);
  if ((kind === 'free' || kind === 'renew') && age <= 30) offer.years = Math.max(offer.years, Math.min(2, clubMaxYears(age)));
  return offer;
}

/** Set a squad role (user). Demoting a player hurts morale unless agreed in talks. */
export function setRole(W, pid, role) {
  const p = W.players[pid]; if (!p || !p.con) return { ok: false, msg: 'Oyuncu bulunamadı.' };
  if (!ROLE_SHARE[role]) return { ok: false, msg: 'Geçersiz rol.' };
  const d = roleIdx(role) - roleIdx(p.con.role);
  p.con.role = role;
  if (d > 0) p.morale = clamp((p.morale ?? 60) - d * 6, 0, 100);
  if (d < 0) p.morale = clamp((p.morale ?? 60) + 4, 0, 100);
  return { ok: true, msg: `${p.name} artık "${ROLE_TR[role]}" rolünde.` };
}
/** AI: assign roles by rank so expectations match reality (prevents FM-style hoarded unhappy benchwarmers). */
export function autoRoles(W, clubId) {
  const club = W.clubs[clubId];
  for (const p of squadOf(W, clubId)) if (p.con && !(loanOf(p) && loanOf(p).fromClubId === clubId)) p.con.role = deservedRole(W, p, club);
}

/**
 * Daily: expiry warnings for the user (monthly, one post), AI renewals (monthly on the 1st), expiry at season end (Jun 30).
 */
export function daily(W, ctx) {
  const md = W.date.slice(5);
  if (md === '06-30') expireAll(W, ctx);
  if (md === '05-20' || md === '06-23') expiryNotice(W, ctx, md === '06-23');
  if (W.date.slice(8) === '01') expiryWarn(W, ctx);
  // spread over the month: each day handles players with id % 28 === day − 1 (every player once a month)
  const dd = +W.date.slice(8); if (dd > 28) return;
  const rng = ctx.rng;
  for (const id of idShard(W, 28, dd - 1)) {
    const p = W.players[id];
    if (!p || !p.con || p.clubId == null || (loanOf(p) && loanOf(p).fromClubId != null)) continue;
    const club = W.clubs[p.clubId]; if (!club) continue;
    const left = daysBetween(W.date, p.con.until);
    const user = isHuman(W, p.clubId);
    if (user) continue;
    if (left > 365 || left < 0) continue;
    // AI renewal policy: keep useful, not-too-old players
    const lvl = teamLevel(W, club.id); const age = ageOf(W, p);
    const thin = (club.squad || []).length <= 23;
    const useful = (caOf(p) >= lvl - 20 && age <= 31) || (caOf(p) >= lvl - 5 && age <= 34) || (thin && age <= 32);
    if (!useful || rng() > 0.5) continue;
    const t = aiTerms(W, p, club, 'renew');
    if (t) applyContract(W, p, club.id, t, 'renew');
  }
}

const nameList = (ps) => ps.map((p) => p.name).join(', ');
const MON_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "30 Haziran 2027" / "30 June 2027" from an ISO date (mail text never shows a raw 2027-06-30). */
const dayMonth = (d) => { const m = +d.slice(5, 7) - 1, day = +d.slice(8, 10), y = d.slice(0, 4); return { tr: `${day} ${MON_TR[m]} ${y}`, en: `${day} ${MON_EN[m]} ${y}` }; };
/**
 * The user's club, on the 1st of each month: ONE post naming every player whose deal ends in about 6 months
 * (1 January for 30 June) or about 3 months (1 April), instead of a post per player. Key players (ability within 10
 * of the team level) get a stronger line in the same post. Each player is named once per stage (p.con.warned).
 */
export function expiryWarn(W, ctx) {
  const cid = W.me && W.me.clubId; const club = cid != null && W.clubs[cid]; if (!club) return;
  const lvl = teamLevel(W, club.id);
  const ids = [...new Set((club.squad || []).concat(club.youthSquad || []))];
  const hit = { 6: [], 3: [] };
  for (const id of ids) {
    const p = W.players[id];
    if (!p || !p.con || p.clubId !== cid || p.preContract || (loanOf(p) && loanOf(p).fromClubId != null && loanOf(p).fromClubId !== cid)) continue;
    const left = daysBetween(W.date, p.con.until);
    const st = left <= 185 && left > 150 ? 6 : left <= 95 && left > 62 ? 3 : 0;
    if (!st || (p.con.warned || 99) <= st) continue;
    p.con.warned = st; hit[st].push(p);
  }
  for (const st of [6, 3]) {
    const ps = hit[st]; if (!ps.length) continue;
    const isY = (p) => (club.youthSquad || []).includes(p.id) && !(club.squad || []).includes(p.id);
    const key = ps.filter((p) => !isY(p) && caOf(p) >= lvl - 10), rest = ps.filter((p) => !key.includes(p) && !isY(p)), aca = ps.filter(isY);
    ps.sort((a, b) => (key.includes(b) - key.includes(a)) || isY(a) - isY(b) || caOf(b) - caOf(a));
    const dates = [...new Set(ps.map((p) => p.con.until))], one = dates.length === 1 ? dayMonth(dates[0]) : null;
    const pre = st === 6, nowOpen = pre && W.date.slice(5) <= '06-30'; // Jan–Jun: pre-contracts already allowed
    const n = ps.length;
    const subject = n === 1
      ? L(`${ps[0].name}: sözleşme ${st} ay sonra bitiyor`, `${ps[0].name}: contract expires in ${st} months`)
      : (() => { const sn = n - aca.length, ya = aca.length && sn ? L(` (+${aca.length} altyapı)`, ` (+${aca.length} academy)`) : '';
        return sn ? L(`${sn} oyuncunun sözleşmesi ${st} ay içinde bitiyor${ya}`, `${sn} contract${sn === 1 ? '' : 's'} expire${sn === 1 ? 's' : ''} within ${st} months${ya}`)
          : L(`Altyapıdan ${n} oyuncunun sözleşmesi ${st} ay içinde bitiyor`, `${n} academy contract${n === 1 ? '' : 's'} expire${n === 1 ? 's' : ''} within ${st} months`); })();
    const when = one ? L(`${one.tr} tarihinde`, `on ${one.en}`) : L(`${st} ay içinde`, `within ${st} months`);
    const keyLine = key.length ? L(`${key.length === 1 ? 'Kilit oyuncumuz' : 'Kilit oyuncularımız'} ${nameList(key)}: ${pre && nowOpen ? `yabancı kulüpler artık ön sözleşme teklif edebilir, bedelsiz ${key.length === 1 ? 'gidebilir' : 'gidebilirler'}` : pre ? `1 Ocak'tan itibaren yabancı kulüplerle ön sözleşme ${key.length === 1 ? 'imzalayabilir' : 'imzalayabilirler'}` : 'bedelsiz gitmesine az kaldı'}; görüşmeyi geciktirmeyin. `,
      `Key ${key.length === 1 ? 'player' : 'players'} ${nameList(key)}: ${pre && nowOpen ? 'foreign clubs can now offer a pre-contract, so we could lose them for nothing' : pre ? 'foreign clubs can offer a pre-contract from 1 January' : 'little time is left before a free transfer'}; do not put the talks off. `) : '';
    const restLine = rest.length ? L(`${key.length ? 'Diğerleri' : 'Oyuncular'}: ${nameList(rest)}. `, `${key.length ? 'Others' : 'Players'}: ${nameList(rest)}. `) : '';
    const acaLine = aca.length ? L(`Altyapıdan: ${nameList(aca)}. `, `Academy: ${nameList(aca)}. `) : '';
    const body = L(`${n === 1 ? `${ps[0].name} (${ageOf(W, ps[0])}) ile sözleşme` : `${n} oyuncunun sözleşmesi`} ${when} bitiyor. `, `${n === 1 ? `The contract of ${ps[0].name} (${ageOf(W, ps[0])})` : `${n} contracts`} ${n === 1 ? 'expires' : 'expire'} ${when}. `)
      + (n === 1 && key.length ? keyLine : n === 1 ? '' : keyLine + restLine) + acaLine
      + L('Her oyuncunun satırından sözleşme görüşmesi açabilirsiniz.', 'You can open contract talks from each player\'s row.');
    mail(W, ctx, { from: 'Sportif direktörlük', subject, body, kind: 'contractExpiry', stop: true, link: '#/kadro?v=contract',
      refs: n === 1 ? { playerId: ps[0].id }
        : { playerIds: ps.map((p) => p.id), ...(key.length ? { keyIds: key.map((p) => p.id) } : {}), ...(aca.length ? { youthIds: aca.map((p) => p.id) } : {}) } });
  }
}
/** Squad-size line after `n` players leave, with the league's minimum when the squad would fall under it. */
function sizeLine(W, club, now, after) {
  const min = rulesFor(W, club.country).squadMin;
  return L(`Kadro ${now} oyuncudan ${after} oyuncuya düşer.${after < min ? ` Lig kuralı en az ${min} oyuncu istiyor.` : ''}`,
    `The squad drops from ${now} to ${after} players.${after < min ? ` League rules require at least ${min}.` : ''}`);
}
/**
 * The user's club, 20 May and 23 June: one notice naming every player whose deal runs out on 30 June (the 6- and
 * 3-month posts came earlier), so the squad never shrinks at the rollover without a word.
 */
export function expiryNotice(W, ctx, last = false) {
  const cid = W.me && W.me.clubId; const club = cid != null && W.clubs[cid]; if (!club) return;
  const end = `${W.date.slice(0, 4)}-06-30`;
  const ending = (ids) => (ids || []).map((id) => W.players[id]).filter((p) => p && p.con && p.con.until <= end && !(loanOf(p) && loanOf(p).fromClubId != null && loanOf(p).fromClubId !== cid));
  const out = ending(club.squad);
  // academy players on the user's books leave on 30 June too (expireAll releases them): they are named here as well
  const aca = ending((club.youthSquad || []).filter((id) => !(club.squad || []).includes(id)));
  if (!out.length && !aca.length) return;
  const n = out.length + aca.length, sq = club.squad.length;
  const acaLine = aca.length ? L(`Altyapıdan ${aca.length} oyuncunun da sözleşmesi bitiyor: ${nameList(aca)}. `, `${aca.length === 1 ? 'One academy player is' : `${aca.length} academy players are`} out of contract too: ${nameList(aca)}. `) : '';
  const size = out.length ? `${sizeLine(W, club, sq, sq - out.length)} ` : '';
  mail(W, ctx, { from: 'Sportif direktörlük',
    subject: L(last ? `Son hafta: ${n} oyuncunun sözleşmesi bitiyor` : `Sözleşmesi bitecek ${n} oyuncu`, last ? `Final week: ${n} contract${n === 1 ? ' is' : 's are'} running out` : `${n} player${n === 1 ? '' : 's'} out of contract on 30 June`),
    body: L(`${out.length ? `30 Haziran'da sözleşmesi bitecek oyuncular: ${nameList(out)}. ` : ''}${acaLine}Yeni sözleşme imzalamayanlar serbest kalır. ${size}Oyuncu ekranından sözleşme görüşmesi açabilirsiniz.`,
      `${out.length ? `Out of contract on 30 June: ${nameList(out)}. ` : ''}${acaLine}Anyone who has not signed a new deal leaves on a free. ${size}You can open contract talks from the player's screen.`),
    kind: 'contractExpiry', stop: true, link: '#/kadro?v=contract', refs: { playerIds: out.concat(aca).map((p) => p.id), ...(aca.length ? { youthIds: aca.map((p) => p.id) } : {}) } });
}

/** Jun 30: expired contracts → free agents. Loans return. */
export function expireAll(W, ctx) {
  const mine = W.me && W.me.clubId != null ? W.clubs[W.me.clubId] : null; const gone = [], goneY = [];
  for (const id in W.players) {
    const p = W.players[id];
    if (loanOf(p) && loanOf(p).until <= W.date) endLoan(W, ctx, p);
    if (!p.con || p.clubId == null) continue;
    if (p.con.until > W.date) continue;
    if (p.preContract) continue; // handled by transfers (moves on Jul 1)
    const club = W.clubs[p.clubId];
    // academy players are on rolling youth deals: the youth season-end review promotes or releases them, expiry does not
    if (club && (club.youthSquad || []).includes(p.id) && !isHuman(W, club.id)) { p.con.until = seasonEnd(seasonOf(W.date) + 1); continue; }
    const wasYouth = (club.youthSquad || []).includes(p.id) && !(club.squad || []).includes(p.id);
    club.squad = (club.squad || []).filter((x) => x !== p.id);
    club.youthSquad = (club.youthSquad || []).filter((x) => x !== p.id);
    (p.history = p.history || []).push({ clubId: p.clubId, to: W.date, how: 'contractEnd' });
    if (mine && mine === club) (wasYouth ? goneY : gone).push(p);
    p.clubId = null; p.con = null; p.freeSince = W.date; setListed(p, null);
  }
  // one notice for the user's club: who left and what the squad is now (stops Devam: the squad just shrank)
  if (gone.length || goneY.length) {
    const sq = mine.squad.length; const min = rulesFor(W, mine.country).squadMin; const all = gone.concat(goneY), n = all.length;
    const subject = n === 1 ? L(`${all[0].name} kulüpten ayrıldı`, `${all[0].name} has left the club`) : L(`Sözleşmesi biten ${n} oyuncu ayrıldı`, `${n} players leave as their contracts end`);
    const body = L(`${gone.length ? `Sözleşmesi sona eren oyuncular serbest kaldı: ${nameList(gone)}. ` : ''}${goneY.length ? `Altyapıdan ayrılanlar: ${nameList(goneY)}. ` : ''}Kadroda şimdi ${sq} oyuncu var.${sq < min ? ` Lig kuralı en az ${min} oyuncu istiyor; transfer döneminde kadroyu tamamlamalısınız.` : ''}`,
      `${gone.length ? `These players are now free agents as their contracts have ended: ${nameList(gone)}. ` : ''}${goneY.length ? `Leaving the academy: ${nameList(goneY)}. ` : ''}The squad now has ${sq} players.${sq < min ? ` League rules require at least ${min}; fill the squad during the transfer window.` : ''}`);
    mail(W, ctx, { from: 'Sportif direktörlük', subject, body,
      kind: 'contractExpiry', stop: true, link: '#/kadro?v=contract', refs: n === 1 ? { playerId: all[0].id } : { playerIds: all.map((p) => p.id), ...(goneY.length ? { youthIds: goneY.map((p) => p.id) } : {}) } });
  }
}
/** End a loan: player returns to the parent club (obligation/option handled in transfers). */
export function endLoan(W, ctx, p) {
  const L = loanOf(p); if (!L) return;
  const to = W.clubs[p.clubId], from = W.clubs[L.fromClubId];
  if (to) to.squad = (to.squad || []).filter((x) => x !== p.id);
  if (from) { from.loanedOut = (from.loanedOut || []).filter((x) => x !== p.id); if (!from.squad.includes(p.id)) from.squad.push(p.id); }
  p.clubId = L.fromClubId; p.con.loan = null;
  if ((W.me && W.me.clubId != null && W.me.clubId === L.fromClubId)) mail(W, ctx, { from: 'Sportif direktörlük', subject: `${p.name} kiralıktan döndü`, body: `${p.name} kiralık süresini tamamlayarak kulübe döndü.`, kind: 'transfer', stop: false, refs: { playerId: p.id } });
}
export { minWage, clubWealth, marketWage, news, newsText, slotOf };

/** Season end: title bonuses are paid; a relegated club's players with a relegation clause become buyable at that price. */
export function seasonEndClauses(W, ctx, finals, debit) {
  for (const id in finals) {
    const f = finals[id]; const club = W.clubs[id]; if (!club) continue;
    for (const p of Object.values(W.players)) {
      if (p.clubId !== +id || !p.con) continue;
      const b = p.con.bonuses || {};
      if (f.champion && b.title && club.finance) debit(club, 'bonuses', b.title);
      if (f.relegated && p.con.relRelease) { p.con.release = p.con.release ? Math.min(p.con.release, p.con.relRelease) : p.con.relRelease; p.con.relActive = true; }
    }
  }
}

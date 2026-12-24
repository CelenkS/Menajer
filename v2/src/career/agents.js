// Menajer 26 — player agents and intermediaries (T4).
// Agents: greed (fee %), toughness (concessions), patience (rounds). They hawk unsettled clients and, on request,
// act as intermediaries who find buyers for a commission (FM24-style brokers, made explicit).
import { eur, eurWk } from './util.js';
import { clamp, gauss, money, noise, pick, newEntityId, ageOf, addDays, daysBetween } from './util.js';
import { nameFor } from './playergen.js';
import { marketWage, playerValue, interestIn, caOf, teamLevel } from './valuation.js';
import { mail } from './events.js';
import { L, inBoth } from './text.js';

/** Make the agent pool (≈ 1 agent per 35 players, a few "super agents"). */
export function ensurePool(W, rng, nameFn = null) {
  W.career = W.career || {};
  if (W.career.agentIds && W.career.agentIds.length) return W.career.agentIds;
  // adopt T1's generated agents (person.role 'agent', traits in person.agent) when the world has them
  const t1 = Object.values(W.people || {}).filter((x) => x.role === 'agent');
  if (t1.length >= 20) {
    for (const a of t1) {
      a.greed = a.greed ?? a.agent?.greed ?? clamp(Math.round(10 + gauss(rng) * 3.5), 1, 20);
      a.tough = a.tough ?? clamp(Math.round(10 + gauss(rng) * 3.5), 1, 20);
      a.patience = a.patience ?? clamp(Math.round(10 + gauss(rng) * 3.5), 1, 20);
      a.rep = a.rep ?? 30;
    }
    W.career.agentIds = t1.map((a) => a.id);
    return W.career.agentIds;
  }
  const n = clamp(Math.round(Object.keys(W.players).length / 35), 20, 700);
  const ids = [];
  const nats = Object.keys(W.countries || { TR: 1 });
  for (let i = 0; i < n; i++) {
    const id = newEntityId(W);
    const sup = rng() < 0.05;
    W.people[id] = { id, name: (nameFn || nameFor)(pick(rng, nats), rng), role: 'agent', born: `${1960 + Math.floor(rng() * 30)}-05-05`, nat: pick(rng, nats), greed: clamp(Math.round(10 + gauss(rng) * 3.5 + (sup ? 5 : 0)), 1, 20), tough: clamp(Math.round(10 + gauss(rng) * 3.5 + (sup ? 4 : 0)), 1, 20), patience: clamp(Math.round(10 + gauss(rng) * 3.5), 1, 20), rep: sup ? 70 + Math.floor(rng() * 25) : 15 + Math.floor(rng() * 50), clubId: null };
    ids.push(id);
  }
  W.career.agentIds = ids;
  return ids;
}
/** Agent of a player (stable assignment; better players more often with high-rep agents). */
export function agentOf(W, p) {
  if (p.agentId != null && W.people[p.agentId]) return W.people[p.agentId];
  const ids = W.career && W.career.agentIds; if (!ids || !ids.length) return null;
  const sorted = ids; // ids are generated once; pick by hash, weighted toward high-rep agents for good players
  let best = null, bs = -1;
  for (let k = 0; k < 4; k++) { const a = W.people[sorted[Math.floor(noise(p.id, 'ag', k) * sorted.length)]]; if (!a) continue; const s = a.rep * (caOf(p) / 120) + noise(p.id, 'agw', k) * 40; if (s > bs) { bs = s; best = a; } }
  if (best) p.agentId = best.id;
  return best;
}
/** Max negotiation rounds before the agent walks (2–4). */
export const rounds = (agent) => (agent ? clamp(2 + Math.round(agent.patience / 9), 2, 4) : 3);
/** Concession per round toward our offer (0.12–0.35). */
export const concession = (agent) => (agent ? clamp(0.35 - agent.tough * 0.012, 0.12, 0.35) : 0.25);

/**
 * Agent fee demand (€).
 *  transfer: (3% + greed·0.4%) of the fee, at least 6 weeks of wages
 *  free / pre-contract / renewal: 8–20 weeks of the new wage (no fee to share)
 */
export function feeDemand(W, p, kind, fee, wage) {
  const a = agentOf(W, p); const g = a ? a.greed : 10;
  if (kind === 'transfer') return money(Math.max(fee * (0.03 + g * 0.004), wage * 6));
  if (kind === 'loan') return money(wage * (2 + g * 0.2));
  return money(wage * (8 + g * 0.6));
}

/** Monthly: agents of unsettled / expiring / free clients pitch them to the user (non-stopping mail, at most 2/month). */
export function monthly(W, ctx) {
  if (!W.me || W.me.clubId == null) return;
  const club = W.clubs[W.me.clubId];
  const rng = ctx.rng;
  let sent = 0;
  const cands = [];
  const lvl = teamLevel(W, club.id);
  for (const id in W.players) {
    const p = W.players[id];
    if (p.clubId === club.id) continue;
    const wants = p.clubId == null || (p.happy && p.happy.wantAway) || (p.con && daysBetween(W.date, p.con.until) < 200);
    if (!wants) continue;
    const ca = caOf(p);
    if (ca < lvl - 8 || ca > lvl + 10) continue; // agents pitch players who fit the club's level
    cands.push(p);
  }
  for (const p of cands.sort(() => rng() - 0.5)) {
    if (sent >= 2) break;
    const it = interestIn(W, p, club);
    if (it.v < 0.5) continue;
    const a = agentOf(W, p); if (!a) continue;
    sent++;
    const free = p.clubId == null;
    mail(W, ctx, { ...inBoth(() => ({ from: L(`Menajer ${a.name}`, `Agent ${a.name}`), subject: L(`${p.name} için teklif bekliyoruz`, `${p.name}: we are open to offers`),
      body: L(`${free ? 'Serbest oyuncu' : W.clubs[p.clubId].name + ' oyuncusu'} ${p.name} (${ageOf(W, p)}, ${p.pos[0]}) kulübünüzle ilgileniyor. ${free ? 'Bonservis bedeli yok.' : `Tahmini değeri ${eur(playerValue(W, p))}.`} Maaş beklentisi ~${eurWk(marketWage(W, p))}.` /* eurWk already says "/hf" */,
        `${free ? 'Free agent' : `${W.clubs[p.clubId].name} player`} ${p.name} (${ageOf(W, p)}, ${p.pos[0]}) is interested in your club. ${free ? 'There is no transfer fee.' : `Estimated value ${eur(playerValue(W, p))}.`} Wage expectation ~${eurWk(marketWage(W, p))}.`) })), kind: 'agent', stop: false, refs: { playerId: p.id } });
  }
}

/**
 * Intermediary mandate (user): find a buyer for `pid` at ≥ minFee for commission %.
 * Stored in W.career.mandates; transfers.daily turns them into AI bids.
 */
export function giveMandate(W, pid, minFee, commission = 0.05, days = 30) {
  const p = W.players[pid];
  if (!p || p.clubId !== W.me.clubId) return { ok: false, msg: 'Oyuncu kulübünüzde değil.' };
  W.career.mandates = (W.career.mandates || []).filter((m) => m.pid !== pid);
  W.career.mandates.push({ pid, minFee: money(minFee), commission: clamp(commission, 0.02, 0.1), until: addDays(W.date, days), since: W.date });
  return { ok: true, msg: `Aracı ${p.name} için alıcı arıyor (komisyon %${Math.round(commission * 100)}).` };
}

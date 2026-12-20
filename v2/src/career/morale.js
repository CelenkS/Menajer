// Menajer 26 — player happiness and morale; one-to-one talks (T4).
// Morale (0..100) drifts each day toward a TARGET built from visible happiness factors, so shocks fade and morale can
// always recover (no FM-style death spirals). Each unhappy player has explicit fix paths (dynamics.unhappy()).
import { clamp, ageOf, addDays, daysBetween, squadOf, avg, setListed, loanOf } from './util.js';
import { ROLE_SHARE, ROLE_TR } from './config.js';
import { teamLevel, caOf, marketWage } from './valuation.js';
import { isInjured } from './injuries.js';
import { S, scriptPlayer } from './text.js';
import { make as makePromise, trustOf } from './promises.js';
import { mail } from './events.js';

export const FACTOR_TR = { playtime: 'Forma süresi', contract: 'Sözleşme', club: 'Kulübün hedefleri', manager: 'Teknik direktörle ilişki', team: 'Takımın gidişatı', promises: 'Verilen sözler', transfer: 'Transfer durumu' };

/** Start share over the last 10 club matches (excluding injured periods; only counts matches recorded). */
export function startShare(p) {
  const h = (p.pt && p.pt.hist) || [];
  const last = h.slice(-10);
  if (last.length < 4) return null;
  return last.filter((x) => x === 2).length / last.length;
}

/** Recompute happiness factors (−12..+6 each) and target morale. Weekly. */
export function happiness(W, p) {
  const club = p.clubId != null ? W.clubs[p.clubId] : null;
  const h = Object.assign({}, p.happy || {});
  const f = { playtime: 0, contract: 0, club: 0, manager: h.rel || 0, team: 0, promises: 0, transfer: 0 };
  if (!club || !p.con) return { f, target: 60, h };
  const role = (loanOf(p) && loanOf(p).toClubId === club.id ? p.loanRole : p.con.role) || 'rotation';
  const age = ageOf(W, p);
  const share = startShare(p);
  if (share != null && !isInjured(W, p)) {
    const diff = share - ROLE_SHARE[role];
    f.playtime = clamp(diff * (age <= 20 ? 14 : 25), -12, 4);
  }
  const mw = marketWage(W, p);
  if (p.con.wage < mw * 0.6 && caOf(p) >= teamLevel(W, club.id) - 6) f.contract -= 5;
  const left = daysBetween(W.date, p.con.until);
  if (left < 200 && caOf(p) >= teamLevel(W, club.id) - 5 && !h.renewOfferedAt) f.contract -= 3;
  const amb = p.hid?.amb ?? 10;
  if (amb >= 14 && caOf(p) > teamLevel(W, club.id) + 10) f.club -= (amb - 13) * 0.8;
  const form = club.board?.form || '';
  f.team = clamp((form.split('G').length - 1) - (form.split('M').length - 1), -4, 4);
  if (h.broken && h.brokenAt && daysBetween(h.brokenAt, W.date) < 365) f.promises = -4 * Math.min(2, h.broken);
  if (h.blocked && h.blocked.until > W.date) f.transfer = -8;
  if (h.bigInterest && daysBetween(h.bigInterest, W.date) < 21 && amb >= 13) f.transfer = Math.min(f.transfer, -3);
  const target = clamp(62 + Object.values(f).reduce((s, x) => s + x, 0) * 1.6, 5, 95);
  return { f, target, h };
}

/** Weekly: update factors, wantAway (after 4 weeks of low target), transfer requests. */
export function weekly(W, ctx, shard = -1) {
  const wk = Math.floor(Date.parse(W.date + 'T12:00:00Z') / 6048e5);
  const uc = W.me && W.me.clubId != null && W.clubs[W.me.clubId] ? W.clubs[W.me.clubId].country : null;
  for (const cid in W.clubs) {
    if (shard >= 0 && cid % 7 !== shard) continue;
    // level of detail: clubs outside the user's country are re-evaluated every 3rd week (k = 3 folds the skipped weeks)
    const k = W.clubs[cid].country === uc ? 1 : 3;
    if (k === 3 && (wk + +cid) % 3) continue;
    for (const p of squadOf(W, +cid)) {
      const { f, target } = happiness(W, p);
      // the factor breakdown is only kept where the user can open it (his own squad); others keep the target
      p.happy = p.happy || {};
      if (k === 1 && W.me && +cid === W.me.clubId) p.happy.f = f; else if (p.happy.f) delete p.happy.f;
      p.happy.target = Math.round(target * 10) / 10;
      if (target < 38) p.happy.lowWeeks = (p.happy.lowWeeks || 0) + k; else p.happy.lowWeeks = Math.max(0, (p.happy.lowWeeks || 0) - k);
      if (!p.happy.wantAway && p.happy.lowWeeks >= 4 && (p.hid?.loy ?? 10) < 15) {
        p.happy.wantAway = true; p.happy.wantAwaySince = W.date;
        const worst = Object.entries(f).sort((a, b) => a[1] - b[1])[0][0];
        p.happy.wantAwayWhy = FACTOR_TR[worst];
        if (W.me && W.me.clubId != null && +cid === W.me.clubId) mail(W, ctx, { from: p.name, subject: `${p.name} ayrılmak istiyor`, body: `${p.name} menajeri aracılığıyla transfer talebinde bulundu. Sebep: ${FACTOR_TR[worst].toLowerCase()}. Seçenekler: birebir görüşme, söz vermek, rolünü değiştirmek, yeni sözleşme ya da satış listesine koymak.`, kind: 'player', important: true, stop: false, refs: { playerId: p.id } });
        if (!(W.me && W.me.clubId != null && +cid === W.me.clubId)) setListed(p, p.listed || { transfer: true, loan: false, since: W.date, ai: true });
      }
      if (p.happy.wantAway && target >= 58 && p.happy.lowWeeks === 0) { p.happy.wantAway = false; p.happy.wantAwayWhy = null; }
      if (p.happy.rel) p.happy.rel *= k === 1 ? 0.92 : 0.778688;
    }
  }
}
/** Daily: morale moves 6% toward target (recovery always possible). */
export function daily(W) {
  // every club every 3rd day (rotating thirds), drift folded: 1 − 0.94³ ≈ 0.1694; the user's club daily
  const dn = Math.floor(Date.parse(W.date + 'T12:00:00Z') / 864e5);
  const mine = W.me && W.me.clubId != null ? W.me.clubId : null;
  for (const cid in W.clubs) {
    const daily = +cid === mine;
    if (!daily && (+cid + dn) % 3) continue;
    const r = daily ? 0.06 : 0.169416;
    const sq = W.clubs[cid].squad || [];
    for (let i = 0; i < sq.length; i++) {
      const p = W.players[sq[i]]; if (!p) continue;
      const t = p.happy && p.happy.target != null ? p.happy.target : 62;
      const m = p.morale ?? 60;
      p.morale = m + (t - m) * r;
    }
  }
}
/** After a match: result for all, minutes/rating for individuals. Called by index.onMatch. */
export function afterMatch(W, clubId, res, rows) {
  const d = res.gf > res.ga ? 3 : res.gf === res.ga ? 0 : -3;
  const big = (res.derby ? 1.6 : 1);
  for (const p of squadOf(W, clubId)) {
    const r = rows[p.id];
    let v = d * 0.6 * big;
    if (r && r.mins > 0) v += ((r.rating ?? 6.7) - 6.7) * 2.2;
    else if (!isInjured(W, p) && (p.con?.role === 'star' || p.con?.role === 'first')) v -= 1.5;
    p.morale = clamp((p.morale ?? 60) + v, 0, 100);
  }
}

/**
 * One-to-one talk (user). topic: praise|criticism|playingTime|contract|transferRequest|discipline|injuryReturn|role|mood
 * Reaction from Script.talk.score (personality aware) scaled by trust in the manager's word; options with `promise`
 * create a promise; `next:'renew'` asks the UI to open contract talks.
 */
export function talk(W, ctx, pid, topic, optionKey) {
  const p = W.players[pid]; if (!p || !W.me || p.clubId !== W.me.clubId) return { ok: false, msg: 'Oyuncu kulübünüzde değil.' };
  p.happy = p.happy || {};
  if (p.happy.lastTalk && daysBetween(p.happy.lastTalk, W.date) < 7) return { ok: false, msg: `${p.name} bu hafta zaten sizinle görüştü.` };
  const sp = scriptPlayer(W, p);
  const formAvg = p.form ?? 6.8;
  const sctx = { player: sp, oyuncu: p.name, age: ageOf(W, p), formAvg, wantAway: !!p.happy.wantAway, brokenPromises: p.happy.broken || 0, openPromise: !!p.happy.openPromise };
  const opts = S().talk.options(topic, sctx);
  const opt = opts.find((o) => o.k === optionKey);
  if (!opt) return { ok: false, msg: 'Geçersiz seçenek.' };
  let v = S().talk.score(topic, optionKey, sctx, ctx.rng);
  const trust = trustOf(W, p.clubId);
  if (opt.promise) v = v * (0.4 + trust * 0.8);
  // manager's man-management helps (people[W.me.personId].sat.manMgmt)
  const mm = W.people[W.me.personId]?.sat?.manMgmt ?? 10;
  v += (mm - 10) * 0.15;
  const before = p.morale ?? 60;
  p.morale = clamp((p.morale ?? 60) + v * 0.9, 0, 100);
  p.happy.rel = clamp((p.happy.rel || 0) + v * 0.25, -10, 10);
  p.happy.lastTalk = W.date;
  let promise = null;
  if (opt.promise) { const r = makePromise(W, ctx, p.clubId, opt.promise, pid); promise = r.ok ? r.promise : null; }
  if (topic === 'transferRequest' && optionKey === 'list') { setListed(p, { transfer: true, loan: false, since: W.date }); p.happy.agreedExit = true; p.happy.wantAway = false; }
  if (topic === 'transferRequest' && optionKey === 'keep' && v > 2) { p.happy.wantAway = false; p.happy.lowWeeks = 0; }
  if (topic === 'playingTime' && optionKey === 'loan') setListed(p, { transfer: false, loan: true, since: W.date });
  if (topic === 'contract' && (optionKey === 'offer' || optionKey === 'promiseRenew')) p.happy.renewOfferedAt = optionKey === 'offer' ? W.date : p.happy.renewOfferedAt;
  // squad status changes said in the talk take effect (the manager's word is the decision)
  let roleTo = null;
  if (topic === 'role' && p.con && (optionKey === 'up' || optionKey === 'down')) {
    const i = Math.max(0, ROLE_STEPS.indexOf(p.con.role));
    const j = clamp(i + (optionKey === 'up' ? 1 : -1), 0, ROLE_STEPS.length - 1);
    if (p.con.role === 'youth' && optionKey === 'down') roleTo = null; else { roleTo = ROLE_STEPS[j]; p.con.role = roleTo; }
  }
  if (topic === 'role' && optionKey === 'captain') { const club = W.clubs[p.clubId]; if (club) { club.captainId = p.id; if (club.tactics && club.tactics.takers) club.tactics.takers.captain = p.id; } }
  const reply = S().talk.reply(topic, v, sctx, ctx.rng);
  const after = Math.round(p.morale);
  return { ok: true, v: Math.round(v), label: S().talk.label(v, ctx.rng), reply, said: opt.t, tone: opt.tone, promise, next: opt.next,
    morale: { before: Math.round(before), after, d: after - Math.round(before) }, roleTo, roleName: roleTo ? ROLE_TR[roleTo] : null };
}
/** Squad status ladder for role talks (youth → backup when promoted). */
const ROLE_STEPS = ['youth', 'backup', 'rotation', 'first', 'star'];
export function talkOptions(W, pid, topic) {
  const p = W.players[pid]; if (!p) return [];
  const h = p.happy || {};
  const c = { player: scriptPlayer(W, p), oyuncu: p.name, age: ageOf(W, p), formAvg: p.form ?? 6.8, openPromise: !!h.openPromise, wantAway: !!h.wantAway, brokenPromises: h.broken || 0 };
  let opts = S().talk.options(topic, c);
  const club = W.clubs[p.clubId];
  if (topic === 'role') opts = opts.filter((o) => !(o.k === 'captain' && club && club.captainId === p.id) && !(o.k === 'up' && p.con?.role === 'star') && !(o.k === 'down' && (p.con?.role === 'youth' || p.con?.role === 'backup')));
  return opts;
}

export const TALK_TOPICS = [
  ['praise', 'Performansını öv', 'Formu iyiyse moral verir'],
  ['criticism', 'Performansını eleştir', 'Formu kötüyse uyandırabilir; asabi oyuncular tepki verir'],
  ['playingTime', 'Forma süresi', 'Süre almadığından şikâyetçi oyuncular için'],
  ['contract', 'Sözleşmesi', 'Sözleşmesinin geleceği'],
  ['transferRequest', 'Geleceği ve transfer isteği', 'Ayrılmak isteyen oyuncuyu ikna et ya da önünü aç'],
  ['discipline', 'Disiplin', 'Kural ihlalinden sonra ceza ya da uyarı'],
  ['injuryReturn', 'Sakatlıktan dönüş', 'Sakat ya da yeni dönen oyuncu için'],
  ['role', 'Takımdaki rolü', 'Statüsünü değiştir, kaptanlık ya da ağabeylik ver'],
  ['mood', 'Nasıl olduğunu sor', 'Hiçbir şey vaat etmeden ilgilen'],
];
/**
 * Topics of a one-to-one talk for the UI: [{k, n, d, ok, why, hint}]. ok=false greys a topic out (why says why);
 * hint marks topics that fit the player's current situation (wants to leave, low playing time, contract running out…).
 */
export function talkTopics(W, pid) {
  const p = W.players[pid]; if (!p) return [];
  const h = p.happy || {}; const f = h.f || {};
  const inj = isInjured(W, p); const back = p.returnedAt && daysBetween(p.returnedAt, W.date) < 30;
  const left = p.con ? daysBetween(W.date, p.con.until) : 9999;
  const form = p.form ?? null;
  const cooldown = h.lastTalk && daysBetween(h.lastTalk, W.date) < 7 ? `Bu hafta zaten görüştünüz. Yeni görüşme ${addDays(h.lastTalk, 7)} tarihinden sonra.` : null;
  return TALK_TOPICS.map(([k, n, d]) => {
    let ok = true, why = null, hint = null;
    if (k === 'injuryReturn' && !inj && !back) { ok = false; why = 'Sakat değil'; }
    if (k === 'praise' && form != null && form >= 7.1) hint = 'Formu çok iyi';
    if (k === 'criticism' && form != null && form < 6.4) hint = 'Formu düşük';
    if (k === 'playingTime' && (f.playtime || 0) <= -3) hint = 'Süre almadığını düşünüyor';
    if (k === 'contract' && left < 365) hint = left < 0 ? 'Sözleşmesi bitti' : `Sözleşmesi ${Math.max(1, Math.round(left / 30))} ay içinde bitiyor`;
    if (k === 'transferRequest' && h.wantAway) hint = 'Ayrılmak istiyor';
    if (k === 'injuryReturn' && inj) hint = 'Şu an sakat';
    if (k === 'mood' && (p.morale ?? 60) < 40) hint = 'Morali düşük';
    if (cooldown) { ok = false; why = cooldown; }
    return { k, n, d, ok, why, hint };
  });
}
export const avgMorale = (W, clubId) => avg(squadOf(W, clubId), (p) => p.morale ?? 60);
export { ROLE_TR, addDays };

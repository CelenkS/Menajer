// Menajer 26 — promises with deadlines, progress bars and consequences (T4).
// Keys (script-tr): sure4, sure8, satmama, sozlesme, ilk11, takviye (team-wide). Extra: rol (squad-role upgrade).
// Never a dead end: a playtime promise is paused (deadline extended) while the player is injured; promises are cancelled
// with an explanation when the player leaves for reasons the manager agreed with the player.
import { clamp, addDays, daysBetween, squadOf } from './util.js';
import { S, scriptPlayer } from './text.js';
import { mail } from './events.js';
import { teamLevel, caOf } from './valuation.js';
import { isInjured } from './injuries.js';
import { ROLE_SHARE } from './config.js';

export const EXTRA = { rol: { n: 'Kadro rolünü yükseltmek', days: 120 } };
export function catalogue() {
  const list = S().promise.list();
  return list.concat([{ k: 'rol', n: EXTRA.rol.n, days: EXTRA.rol.days }]);
}

/** Make a promise (from a 1:1 talk, contract talks or a transfer). pid null for team-wide (takviye). */
export function make(W, ctx, clubId, key, pid = null, extra = {}) {
  W.career.promises = W.career.promises || [];
  const p = pid != null ? W.players[pid] : null;
  if (pid != null && W.career.promises.some((x) => x.status === 'open' && x.pid === pid && x.k === key)) return { ok: false, msg: 'Bu oyuncuya zaten aynı sözü verdiniz.' };
  let pr;
  if (key === 'rol') pr = { k: 'rol', pid, n: EXTRA.rol.n, made: W.date, until: addDays(W.date, EXTRA.rol.days), days: EXTRA.rol.days, team: false, role: extra.role };
  else pr = S().promise.make(key, { oyuncuId: pid, oyuncu: p ? p.name : '' }, W.date);
  if (!pr) return { ok: false, msg: 'Bilinmeyen söz.' };
  pr.id = 'pr' + (W.career.promises.length + 1);
  pr.clubId = clubId; pr.status = 'open';
  pr.base = p && p.pt ? { n: p.pt.n || 0, apps: p.pt.apps || 0, starts: p.pt.starts || 0 } : { n: 0, apps: 0, starts: 0 };
  pr.baseSigned = (W.transfers?.log || []).length;
  pr.wasInjured = p ? isInjured(W, p) : false;
  W.career.promises.push(pr);
  if (p) p.happy = Object.assign(p.happy || {}, { openPromise: pr.id });
  return { ok: true, promise: pr, msg: `Söz verildi: ${pr.n} (son tarih ${pr.until}).` };
}

/** Metrics for Script.promise.check. */
export function metrics(W, pr) {
  const p = pr.pid != null ? W.players[pr.pid] : null;
  const m = {};
  if (p) {
    const pt = p.pt || {};
    const n = (pt.n || 0) - pr.base.n, starts = (pt.starts || 0) - pr.base.starts, apps = (pt.apps || 0) - pr.base.apps;
    m.share = n > 0 ? starts / n : 0; m.apps = apps; m.starts = starts; m.matches = n;
    m.sold = p.clubId !== pr.clubId;
    m.offered = !!(p.happy && p.happy.renewOfferedAt && p.happy.renewOfferedAt >= pr.made) || !!(p.con && p.con.since >= pr.made);
    m.firstStart = !!(p.happy && p.happy.firstStartAfterInjury && p.happy.firstStartAfterInjury >= pr.made);
    m.role = p.con ? p.con.role : null;
  }
  if (pr.k === 'takviye') {
    const lvl = teamLevel(W, pr.clubId);
    m.signed = (W.transfers?.log || []).slice(pr.baseSigned).some((t) => t.to === pr.clubId && t.ca >= lvl - 3 && t.kind !== 'loan');
  }
  return m;
}
const ROLE_ORDER = ['star', 'first', 'rotation', 'backup', 'youth'];
function passes(pr, m) {
  if (pr.k === 'rol') return m.role && ROLE_ORDER.indexOf(m.role) <= ROLE_ORDER.indexOf(pr.role || 'first');
  return S().promise.check(pr, m);
}
/** Progress 0..1 for the UI bar ("İlk 11: 9/15"). */
export function progress(W, pr) {
  const m = metrics(W, pr);
  if (pr.k === 'sure4') return { v: clamp(Math.min(m.apps / 3, m.share / 0.5), 0, 1), text: `${m.starts || 0} ilk 11 / ${m.matches || 0} maç` };
  if (pr.k === 'sure8') return { v: clamp(Math.min(m.apps / 5, m.share / 0.5), 0, 1), text: `${m.starts || 0} ilk 11 / ${m.matches || 0} maç` };
  const left = daysBetween(W.date, pr.until);
  return { v: clamp(1 - left / pr.days, 0, 1), text: `${Math.max(0, left)} gün kaldı` };
}

/** Daily: resolve, remind, pause on injury. */
export function daily(W, ctx) {
  const list = W.career.promises || [];
  for (const pr of list) {
    if (pr.status !== 'open') continue;
    const p = pr.pid != null ? W.players[pr.pid] : null;
    if (pr.pid != null && !p) { pr.status = 'cancelled'; pr.note = 'Oyuncu futbolu bıraktı.'; continue; }
    const m = metrics(W, pr);
    // left the club: 'satmama' broken if sold; otherwise cancelled (agreed exit)
    if (p && m.sold) {
      if (pr.k === 'satmama' && !(p.happy && p.happy.agreedExit)) resolve(W, ctx, pr, false);
      else { pr.status = 'cancelled'; pr.note = 'Oyuncu kulüpten ayrıldı; söz geçersiz.'; }
      continue;
    }
    // injury pause for playtime promises
    if (p && ['sure4', 'sure8', 'rol'].includes(pr.k) && isInjured(W, p)) { pr.until = addDays(pr.until, 1); pr.paused = (pr.paused || 0) + 1; continue; }
    const early = ['sozlesme', 'ilk11', 'takviye', 'rol'].includes(pr.k) && passes(pr, m);
    if (early) { resolve(W, ctx, pr, true); continue; }
    const left = daysBetween(W.date, pr.until);
    if (left === 7 && W.me && W.me.clubId != null && pr.clubId === W.me.clubId) {
      const txt = S().promise.remind(pr.k, { oyuncu: p ? p.name : '', gun: '7' });
      mail(W, ctx, { from: 'Yardımcı antrenör', subject: 'Verdiğiniz sözün süresi doluyor', body: txt || `${pr.n}: 7 gün kaldı.`, kind: 'promiseDue', stop: false, important: true, refs: { playerId: pr.pid, promiseId: pr.id } });
    }
    if (left <= 0) resolve(W, ctx, pr, passes(pr, m));
  }
  if (list.length > 400) W.career.promises = list.filter((x) => x.status === 'open' || daysBetween(x.until, W.date) < 365);
}

/** Apply consequences (player morale, harmony, team morale, board) and a mail to the user. */
export function resolve(W, ctx, pr, kept) {
  pr.status = kept ? 'kept' : 'broken'; pr.resolved = W.date;
  const p = pr.pid != null ? W.players[pr.pid] : null;
  const club = W.clubs[pr.clubId];
  let r;
  if (pr.k === 'rol') r = { fx: kept ? { pl: [pr.pid, 6] } : { pl: [pr.pid, -14], harmony: -2 }, mail: kept ? `${p.name} yeni rolünden memnun.` : `${p.name}, kendisine verilen rol sözünün tutulmadığını düşünüyor.`, wantAway: !kept && (p.hid?.amb ?? 10) >= 14 };
  else r = S().promise.result(pr.k, kept, { oyuncu: p ? p.name : '', player: p ? scriptPlayer(W, p) : undefined, oyuncuId: pr.pid }, ctx.rng);
  const fx = r.fx || {};
  // trust: broken promises weaken every future promise and talk (and are remembered for a year)
  W.career.trust = W.career.trust || {};
  const tKey = String(pr.clubId);
  const trust = W.career.trust[tKey] ?? 0.7;
  W.career.trust[tKey] = clamp(trust + (kept ? 0.05 : -0.15), 0.1, 1);
  if (fx.pl && p) { const v = Array.isArray(fx.pl) ? fx.pl[1] : fx.pl; p.morale = clamp((p.morale ?? 60) + v, 0, 100); }
  if (fx.team) for (const q of squadOf(W, pr.clubId)) q.morale = clamp((q.morale ?? 60) + fx.team * 0.6, 0, 100);
  if (fx.harmony) { club.dyn = club.dyn || {}; club.dyn.harmonyShock = (club.dyn.harmonyShock || 0) + fx.harmony * 2; }
  if (fx.board && club.board) club.board.confidence = clamp(club.board.confidence + fx.board, 0, 100);
  if (p) {
    p.happy = Object.assign(p.happy || {}, { openPromise: null });
    if (!kept) { p.happy.broken = (p.happy.broken || 0) + 1; p.happy.brokenAt = W.date; }
    if (r.wantAway) { p.happy.wantAway = true; p.happy.wantAwaySince = W.date; p.happy.wantAwayWhy = 'Söz tutulmadı'; }
  }
  if (W.me && W.me.clubId != null && pr.clubId === W.me.clubId) mail(W, ctx, { from: p ? p.name : 'Takım kaptanı', subject: kept ? 'Söz tutuldu' : 'Söz tutulmadı', body: (r.mail || '') + (r.say ? `\n\n"${r.say}"` : ''), kind: 'promise', stop: !kept, important: true, refs: { playerId: pr.pid, promiseId: pr.id } });
  return r;
}

/** Selector: open promises for the user's club with progress. */
export function list(W, clubId) {
  return (W.career.promises || []).filter((x) => x.clubId === clubId).map((pr) => ({ ...pr, player: pr.pid != null ? W.players[pr.pid]?.name : null, progress: pr.status === 'open' ? progress(W, pr) : null }));
}
/** Promise weight from trust (used by morale/talks): a manager who breaks promises gets less from new ones. */
export const trustOf = (W, clubId) => (W.career.trust && W.career.trust[String(clubId)]) ?? 0.7;
export { ROLE_SHARE, caOf };

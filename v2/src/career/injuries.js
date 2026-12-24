// Menajer 26 — injuries: types, inflicting, recovery, re-injury, medical risk (T4).
// T2 reports in-match injuries in the match result; training injuries come from training.js.
import { clamp, addDays, daysBetween, weightedPick, gauss, ageOf } from './util.js';
import { effects } from './staff.js';
import { mail, news } from './events.js';
import { newsText, L, dataName, inBoth } from './text.js';

/** Injury table: k, Turkish name, typical days [min,max], weight (frequency), contact (match) vs overuse (training). */
export const TYPES = [
  { k: 'bruise', n: 'Darbe', d: [2, 7], w: 16, ctx: 'match' },
  { k: 'cramp', n: 'Kas krampı', d: [1, 4], w: 6, ctx: 'any' },
  { k: 'hamstring', n: 'Arka adale zorlanması', d: [10, 28], w: 14, ctx: 'any' },
  { k: 'thigh', n: 'Ön adale yırtığı', d: [18, 45], w: 6, ctx: 'any' },
  { k: 'calf', n: 'Baldır zorlanması', d: [7, 21], w: 9, ctx: 'any' },
  { k: 'groin', n: 'Kasık zorlanması', d: [7, 24], w: 8, ctx: 'training' },
  { k: 'ankle', n: 'Ayak bileği burkulması', d: [6, 30], w: 12, ctx: 'match' },
  { k: 'knee', n: 'Diz bağı zorlanması', d: [14, 50], w: 6, ctx: 'match' },
  { k: 'meniscus', n: 'Menisküs yırtığı', d: [40, 100], w: 2, ctx: 'match' },
  { k: 'acl', n: 'Çapraz bağ kopması', d: [170, 280], w: 0.7, ctx: 'match' },
  { k: 'metatarsal', n: 'Ayak tarağı kırığı', d: [45, 90], w: 1.2, ctx: 'match' },
  { k: 'concussion', n: 'Sarsıntı', d: [7, 14], w: 2, ctx: 'match' },
  { k: 'back', n: 'Bel ağrısı', d: [4, 14], w: 5, ctx: 'training' },
  { k: 'shoulder', n: 'Omuz çıkığı', d: [21, 50], w: 1.5, ctx: 'match' },
  { k: 'virus', n: 'Viral enfeksiyon', d: [3, 9], w: 5, ctx: 'illness' },
];
const TYPE = Object.fromEntries(TYPES.map((t) => [t.k, t]));
export const isInjured = (W, p) => !!(p.inj && p.inj.until > W.date);
export const injuryName = (k) => (TYPE[k] ? TYPE[k].n : 'Sakatlık');

/**
 * Inflict an injury. Duration scaled by physio (injuryDays), age (+1.2%/year over 28) and proneness.
 * @param {'match'|'training'|'illness'} context
 * @returns the injury object
 */
export function inflict(W, ctx, p, context = 'training', forcedType = null) {
  const rng = ctx.rng;
  const pool = TYPES.filter((t) => t.ctx === 'any' || t.ctx === context || (context === 'training' && t.ctx === 'illness'));
  const t = forcedType ? TYPE[forcedType] : weightedPick(rng, pool, (x) => x.w);
  const fx = p.clubId != null ? effects(W, p.clubId) : { injuryDays: 1 };
  const age = ageOf(W, p);
  let days = t.d[0] + (t.d[1] - t.d[0]) * Math.pow(rng(), 1.4);
  days *= fx.injuryDays * (1 + Math.max(0, age - 28) * 0.012) * (0.9 + ((p.hid?.inj ?? 10) / 100));
  days = Math.max(1, Math.round(days));
  const prev = p.inj && p.inj.until > W.date ? p.inj : null;
  if (prev && daysBetween(W.date, prev.until) >= days) return prev; // already out longer
  p.inj = { type: t.k, name: t.n, since: W.date, until: addDays(W.date, days), days, context };
  injuredList(W).add(p.id);
  p.injHist = p.injHist || [];
  p.injHist.push({ k: t.k, d: W.date, days });
  if (p.injHist.length > 12) p.injHist.shift();
  p.cond = Math.min(p.cond ?? 100, 70);
  const W_ = W; W_.career = W_.career || {}; const st = (W_.career.injStats = W_.career.injStats || { match: 0, training: 0, illness: 0, days: 0 });
  st[context] = (st[context] || 0) + 1; st.days += days;
  const user = (W.me && W.me.clubId != null && p.clubId === W.me.clubId);
  if (user) {
    const back = p.inj.until, bm = +back.slice(5, 7) - 1, bd = +back.slice(8, 10), tn = dataName(t.n);
    const backTr = `${bd} ${['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'][bm]}`, backEn = `${bd} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][bm]}`;
    mail(W, ctx, { ...inBoth(() => ({ from: L('Sağlık ekibi', 'Medical team'), subject: L(`${p.name} sakatlandı`, `${p.name} is injured`),
      body: L(`${p.name}: ${t.n}. Yaklaşık ${days} gün yok, ${backTr} civarında dönmesi bekleniyor. Bu süre fizyoterapistimizin katkısıyla hesaplandı; iyi bir fizyoterapist dönüşü kısaltır.`,
        `${p.name}: ${dataName(t.n)}. Out for about ${days} days; expected back around ${backEn}. The estimate already includes our physio's work: a better physio shortens recovery.`) })), kind: 'injury', refs: { playerId: p.id } });
    if (days >= 21) news(W, ctx, Object.assign({ kind: 'injury', clubIds: [p.clubId], playerIds: [p.id], importance: days >= 60 ? 2 : 1 }, newsText(days >= 60 ? 'news.injury.long' : 'news.injury.short', { kulup: W.clubs[p.clubId].name, oyuncu: p.name, sakatlik: t.n.toLowerCase(), gun: String(days) }, `${p.name} ${days} gün yok`)));
  }
  return p.inj;
}

/** Daily: heal, return mails, rest condition for injured. */
/** Ids of currently injured players (kept by inflict; rebuilt weekly from the world so loaded saves stay exact). */
const INJ = new WeakMap();
function injuredList(W) {
  let c = INJ.get(W);
  const wk = Math.floor(Date.parse(W.date + 'T12:00:00Z') / 6048e5);
  if (!c || c.ref !== W.players || c.wk !== wk) {
    const set = new Set(); for (const id in W.players) if (W.players[id].inj) set.add(+id);
    c = { ref: W.players, wk, set }; INJ.set(W, c);
  }
  return c.set;
}
export function daily(W, ctx) {
  const set = injuredList(W);
  for (const id of set) {
    const p = W.players[id];
    if (!p || !p.inj) { set.delete(id); continue; }
    if (p.inj.until <= W.date) {
      const was = p.inj;
      p.inj = null; set.delete(id);
      p.sharp = Math.min(p.sharp ?? 60, was.days >= 28 ? 35 : was.days >= 10 ? 55 : 70);
      p.returnedAt = W.date;
      if ((W.me && W.me.clubId != null && p.clubId === W.me.clubId) && was.days >= 7) mail(W, ctx, { ...inBoth(() => ({ from: L('Sağlık ekibi', 'Medical team'), subject: L(`${p.name} sahalara döndü`, `${p.name} is back in training`), body: L(`${p.name} tedavisini tamamladı. Maç formu düşük; ilk haftalarda süresini sınırlı tut, yoksa yeniden sakatlanma riski yüksek.`, `${p.name} has finished his treatment. His match sharpness is low: limit his minutes for the first few weeks, or the risk of a new injury is high.`) })), kind: 'injury', refs: { playerId: p.id } });
    } else {
      p.cond = Math.min(100, (p.cond ?? 80) + 2);
      p.sharp = Math.max(10, (p.sharp ?? 60) - 0.6);
    }
  }
}

/**
 * Risk multiplier for a player right now (used by training and handed to T2 for matches):
 * proneness, fatigue, low sharpness after return (re-injury), age, staff.
 */
export function riskMult(W, p, fx = null) {
  fx = fx || (p.clubId != null ? effects(W, p.clubId) : { injuryRisk: 1, reinjury: 1 });
  let m = 0.6 + (p.hid?.inj ?? 10) / 25; // 1.0 at 10
  const cond = p.cond ?? 90;
  if (cond < 75) m *= 1 + (75 - cond) / 30;
  if (p.returnedAt && daysBetween(p.returnedAt, W.date) < 21) m *= 1.35 * fx.reinjury;
  const age = ageOf(W, p); if (age >= 31) m *= 1 + (age - 30) * 0.05;
  return m * fx.injuryRisk;
}

/** Medical check before signing (WLF idea, made explicit): risk % and a verdict. */
export function medical(W, p, rng) {
  const recent = (p.injHist || []).filter((x) => daysBetween(x.d, W.date) < 730);
  const days = recent.reduce((s, x) => s + x.days, 0);
  const risk = clamp(Math.round(4 + ((p.hid?.inj ?? 10) - 8) * 2.2 + days / 12 + Math.max(0, ageOf(W, p) - 29) * 1.5 + gauss(rng) * 2), 2, 75);
  const current = isInjured(W, p);
  const verdict = current ? 'fail' : risk >= 45 ? 'concern' : 'pass';
  return { risk, verdict, recentDays: days, text: current ? `${p.name} şu an sakat (${injuryName(p.inj.type)}). Sağlık kontrolünden geçemedi.` : verdict === 'concern' ? `Doktorlar ${p.name} için %${risk} sakatlık riski görüyor. Yeniden pazarlık edebilir ya da vazgeçebilirsiniz.` : `${p.name} sağlık kontrolünden sorunsuz geçti (risk %${risk}).` };
}

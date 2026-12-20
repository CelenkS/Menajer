// Menajer 26 — periodic staff reports for the user's club (T4):
//   weekly training report (Mondays): a 1–10 training rating per player, best and worst five, team average;
//   monthly board assessment (1st of the month, from the second month of the season): letter grades for
//   club objectives, results, transfers, tactics and squad, with highlights and criticisms built from real state.
// Both arrive as ordinary mail (they never stop "Devam"); the UI renders m.training / m.review as rich blocks.
import { mail } from './events.js';
import { ageOf, daysBetween } from './util.js';
import { isMonday } from './familiarity.js';
import * as fam from './familiarity.js';
import { summary as finSummary } from './finance.js';
import { ensure as boardEnsure } from './board.js';
import { sessionsToday } from './training.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r1 = (x) => Math.round(x * 10) / 10;
const eur = (v) => { const a = Math.abs(v); const s = a >= 1e6 ? `€${(a / 1e6).toFixed(1).replace('.', ',')}M` : `€${Math.round(a / 1e3)} bin`; return v < 0 ? `-${s}` : s; };
const injured = (W, p) => !!(p.inj && p.inj.until && p.inj.until > W.date);

function state(W) { W.career = W.career || {}; return (W.career.reports = W.career.reports || { tr: {}, lastTr: null, lastRv: null }); }

/**
 * A player's training rating this week (1–10). Professionalism, work rate and determination set the base,
 * morale and condition move it, youngsters vary more, the club's intensity and the last week's attribute
 * change add a little; a seeded draw keeps it from being the same every week. Injured players get none.
 */
export function trainingRating(W, p, rng, intensity = 'normal') {
  const h = p.hid || {}, at = p.at || {};
  // keepers' outfield mentals (work rate, determination) are generated low, so they are rated on professionalism alone
  const gk = (p.pos || [])[0] === 'GK';
  const base = 4.6 + ((h.prof ?? 10) - 10) * (gk ? 0.2 : 0.11) + (gk ? 0 : ((at.wor ?? 10) - 10) * 0.06 + ((at.det ?? 10) - 10) * 0.05);
  const mood = ((p.morale ?? 60) - 60) * 0.018 + ((p.cond ?? 90) - 85) * 0.02;
  const age = ageOf(W, p);
  const spread = age <= 21 ? 1.25 : age >= 32 ? 0.8 : 1;
  const inten = intensity === 'high' ? 0.25 : intensity === 'low' ? -0.2 : 0;
  const noise = ((rng() + rng() + rng()) / 3 - 0.5) * 2.6 * spread;
  return clamp(r1(base + mood + inten + noise + 1.6), 1, 10);
}

/** Monday: rate the squad, keep a rolling form per player, mail the report. */
export function weeklyTraining(W, ctx) {
  const cid = W.me && W.me.clubId; const club = cid != null && W.clubs[cid]; if (!club) return null;
  if (!isMonday(W)) return null;
  const S = state(W);
  if (S.lastTr === W.date) return null;
  const firstWeek = S.lastTr == null;
  S.lastTr = W.date;
  const rng = ctx.rng;
  const t = club.training || {};
  const rows = [];
  const keep = {};
  for (const pid of club.squad || []) {
    const p = W.players[pid]; if (!p || injured(W, p)) continue;
    const r = trainingRating(W, p, rng, t.intensity);
    const prev = S.tr[pid];
    const form = prev != null ? r1(prev * 0.6 + r * 0.4) : r;
    keep[pid] = form;
    rows.push({ pid: +pid, r: form });
  }
  S.tr = keep;
  if (rows.length < 8 || firstWeek) return null; // first Monday only seeds the ratings
  rows.sort((a, b) => b.r - a.r);
  const avg = r1(rows.reduce((s, x) => s + x.r, 0) / rows.length);
  const best = rows.slice(0, 5), worst = rows.slice(-5).reverse();
  const nm = (x) => W.players[x.pid]?.name || '';
  const days = [];
  for (let i = 1; i <= 7; i++) { const d = new Date(Date.parse(W.date + 'T12:00:00Z') - i * 864e5).toISOString().slice(0, 10); days.push(sessionsToday(W, cid, d)); }
  const n = days.flat().filter((s) => s && s !== 'match' && s !== 'rest').length;
  const tone = avg >= 7.2 ? 'Takım bu hafta antrenmanda çok iyi bir iş çıkardı.' : avg >= 6.4 ? 'Genel olarak verimli bir antrenman haftası geçirdik.' : avg >= 5.8 ? 'Antrenman haftası ortalama geçti; bazı oyuncular temposunu düşürdü.' : 'Bu hafta antrenmanlar istediğimiz seviyede değildi; konsantrasyon sorunu var.';
  const body = `${tone} Geçen hafta ${n} antrenman seansı yapıldı, takımın ortalama antrenman puanı ${String(avg).replace('.', ',')}.\n\n`
    + `Öne çıkan isim ${nm(best[0])} (${String(best[0].r).replace('.', ',')}). ${nm(worst[0])} ise ${String(worst[0].r).replace('.', ',')} ile en düşük puanı aldı; kendisiyle konuşmanızı öneririm.`;
  return mail(W, ctx, { from: 'Yardımcı antrenör', kind: 'training', subject: 'Haftalık antrenman raporu', body,
    refs: { playerId: best[0].pid }, training: { avg, best, worst } });
}

/** Rating view for the UI and tests: current rolling training form per player. */
export function trainingForm(W, pid) { const S = state(W); return S.tr[pid] ?? null; }

const GRADES = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E'];
const gradeOf = (score) => GRADES[clamp(Math.round((100 - clamp(score, 0, 100)) / 13), 0, GRADES.length - 1)];

/** Monthly board assessment for the user's club. Built only from state the board sees. */
export function monthlyReview(W, ctx, positions = {}) {
  const cid = W.me && W.me.clubId; const club = cid != null && W.clubs[cid]; if (!club) return null;
  const S = state(W);
  if (S.lastRv === W.date) return null;
  const b = boardEnsure(W, club);
  const played = b.played || 0;
  if (played < 3) return null; // too early in the season for a verdict
  S.lastRv = W.date;
  const items = [], good = [], bad = [];
  // club objectives: league position vs expectation
  const pos = positions[cid]; const ex = b.expectation;
  if (pos && ex) {
    const d = (ex.pos - pos) / Math.max(1, ex.n) * 100; // positive = above target
    const sc = 62 + d * 2.2;
    items.push({ k: 'club', grade: gradeOf(sc), text: d >= 0 ? `${pos}. sıradayız; sezon hedefi (${ex.text.toLocaleLowerCase('tr')}) için doğru yoldayız.` : `${pos}. sıradayız; hedefimiz ${ex.text.toLocaleLowerCase('tr')}. Aradaki farkı kapatmamız gerekiyor.` });
    if (d >= 15) good.push(`Takım beklentinin üzerinde: hedef ${ex.pos}. sıra civarıyken ${pos}. sıradayız.`);
    else if (d <= -15) bad.push(`Lig sıralaması beklentinin altında (${pos}. sıra, hedef ${ex.pos}. sıra civarı).`);
  }
  // results: recent form string G/B/M
  const form = b.form || '';
  if (form.length) {
    const pts = [...form].reduce((s, c) => s + (c === 'G' ? 3 : c === 'B' ? 1 : 0), 0);
    const ppg = pts / form.length;
    items.push({ k: 'match', grade: gradeOf(25 + ppg * 25), text: `Son ${form.length} maçta ${[...form].filter((c) => c === 'G').length} galibiyet, ${[...form].filter((c) => c === 'B').length} beraberlik, ${[...form].filter((c) => c === 'M').length} mağlubiyet.` });
    if (form.endsWith('GGG')) good.push('Üst üste üç galibiyetle iyi bir seri yakaladık.');
    if (form.endsWith('MMM')) bad.push('Üst üste üç maç kaybettik; takım toparlanmalı.');
  }
  // transfers: this season's business by the club
  const log = (W.transfers && W.transfers.log) || [];
  const season = W.season;
  const ins = log.filter((x) => x.to === cid && (x.season == null || x.season === season || daysBetween(x.date, W.date) < 330));
  const outs = log.filter((x) => x.from === cid && (x.season == null || x.season === season || daysBetween(x.date, W.date) < 330));
  const spent = ins.reduce((s, x) => s + (x.fee || 0), 0), got = outs.reduce((s, x) => s + (x.fee || 0), 0);
  const fin = finSummary(W, cid);
  if (ins.length || outs.length) {
    const value = ins.reduce((s, x) => s + (x.value || x.fee || 0), 0);
    const sc = 60 + (value > spent * 1.1 ? 15 : value < spent * 0.8 ? -15 : 0) + (fin.inRed ? -20 : 0) + Math.min(10, ins.length * 3);
    items.push({ k: 'transfer', grade: gradeOf(sc), text: `${ins.length} oyuncu aldık (${eur(spent)}), ${outs.length} oyuncu sattık (${eur(got)}).` });
    const top = ins.slice().sort((a, b2) => (b2.fee || 0) - (a.fee || 0))[0];
    if (top && top.fee > 0 && (top.value || 0) >= top.fee) good.push(`${top.name} transferi piyasa değerine göre uygun bir fiyata yapıldı.`);
  } else items.push({ k: 'transfer', grade: 'C', text: 'Bu sezon henüz transfer yapmadık.' });
  if (fin.wageBudget && fin.wageBill > fin.wageBudget * 1.05) bad.push(`Haftalık maaşlar bütçeyi aşıyor (${eur(fin.wageBill)} / ${eur(fin.wageBudget)}).`);
  else if (fin.wageBudget && fin.wageBill < fin.wageBudget * 0.9) good.push('Maaş yükü bütçenin altında, mali disiplin iyi.');
  if (fin.balance < 0) bad.push('Kulübün kasası ekside; giderlere dikkat edilmeli.');
  // tactics: familiarity
  let fv = null; try { fv = fam.view(W, cid); } catch { fv = null; }
  if (fv) {
    items.push({ k: 'tactic', grade: gradeOf(fv.overall), text: `Takımın taktiğe alışma düzeyi ${fv.word.toLocaleLowerCase('tr')} (%${fv.overall}).` });
    if (fv.overall >= 80) good.push('Oyuncular taktiği iyi kavramış görünüyor.');
    else if (fv.overall < 50) bad.push('Takım taktiğe henüz alışamadı; antrenmanda taktik çalışması artırılabilir.');
  }
  // squad: morale and injuries
  const sq = (club.squad || []).map((id) => W.players[id]).filter(Boolean);
  if (sq.length) {
    const mor = sq.reduce((s, p) => s + (p.morale ?? 60), 0) / sq.length;
    const inj = sq.filter((p) => injured(W, p)).length;
    items.push({ k: 'squad', grade: gradeOf(mor + 8 - inj * 3), text: `Kadronun moral ortalaması ${mor >= 70 ? 'yüksek' : mor >= 50 ? 'normal' : 'düşük'}${inj ? `, ${inj} sakat oyuncumuz var` : ', sakatımız yok'}.` });
    if (mor >= 72) good.push('Soyunma odasında hava çok iyi.');
    if (mor < 45) bad.push('Oyuncuların morali düşük; iletişimi güçlendirmeniz bekleniyor.');
    if (inj >= 4) bad.push(`Sakat oyuncu sayısı yüksek (${inj}).`);
    const young = sq.filter((p) => ageOf(W, p) <= 21 && (p.stats?.apps || 0) >= 3);
    if (young.length) good.push(`${young[0].name} gibi genç oyunculara süre verilmesi takdir ediliyor.`);
  }
  const conf = Math.round(b.confidence);
  const ov = conf >= 75 ? 'Yönetim kurulu gidişattan çok memnun.' : conf >= 58 ? 'Yönetim kurulu genel olarak memnun.' : conf >= 42 ? 'Yönetim kurulu gidişatı yakından izliyor; daha iyi sonuçlar bekliyoruz.' : 'Yönetim kurulu sonuçlardan hiç memnun değil.';
  const review = { overall: { grade: gradeOf(conf + 5), text: ov }, items, good: good.slice(0, 4), bad: bad.slice(0, 4) };
  const chair = W.people && W.people[club.chairmanId] ? W.people[club.chairmanId].name : 'Yönetim kurulu';
  return mail(W, ctx, { from: chair, kind: 'review', subject: 'Aylık yönetim değerlendirmesi', stop: false,
    body: `${ov} Yönetimin size olan güveni şu an %${conf} düzeyinde. Ayrıntılı değerlendirme aşağıda.`, refs: { clubId: cid }, review });
}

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
import { ensure as boardEnsure, EXPECT_EN } from './board.js';
import { L, dataName, isEn, inBoth } from './text.js';
const ord = (n) => (globalThis.MJ_LANG === 'en' ? `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}` : `${n}.`);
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
  const text = () => {
  const tone = avg >= 7.2 ? L('Takım bu hafta antrenmanda çok iyi bir iş çıkardı.', 'The squad trained very well this week.') : avg >= 6.4 ? L('Genel olarak verimli bir antrenman haftası geçirdik.', 'On the whole it was a productive week of training.') : avg >= 5.8 ? L('Antrenman haftası ortalama geçti; bazı oyuncular temposunu düşürdü.', 'An average week of training; some players eased off.') : L('Bu hafta antrenmanlar istediğimiz seviyede değildi; konsantrasyon sorunu var.', 'Training was not at the level we want this week; concentration is a problem.');
  const dec = (v) => (isEn() ? String(v) : String(v).replace('.', ','));
  const body = L(`${tone} Geçen hafta ${n} antrenman seansı yapıldı, takımın ortalama antrenman puanı ${dec(avg)}.\n\n`
    + `Öne çıkan isim ${nm(best[0])} (${dec(best[0].r)}). ${nm(worst[0])} ise ${dec(worst[0].r)} ile en düşük puanı aldı; kendisiyle konuşmanızı öneririm.`,
    `${tone} We held ${n} training sessions last week; the squad's average training rating was ${dec(avg)}.\n\n`
    + `Standout: ${nm(best[0])} (${dec(best[0].r)}). ${nm(worst[0])} had the lowest rating, ${dec(worst[0].r)}; I suggest you have a word with him.`);
  return { from: L('Yardımcı antrenör', 'Assistant manager'), subject: L('Haftalık antrenman raporu', 'Weekly training report'), body };
  };
  return mail(W, ctx, { ...inBoth(text), kind: 'training',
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
  const pos = positions[cid]; const ex = b.expectation; const exEn = ex && (EXPECT_EN[ex.k] || dataName(ex.text || '').toLowerCase());
  if (pos && ex) {
    const d = (ex.pos - pos) / Math.max(1, ex.n) * 100; // positive = above target
    const sc = 62 + d * 2.2;
    items.push({ k: 'club', grade: gradeOf(sc), text: d >= 0 ? L(`${pos}. sıradayız; sezon hedefi (${ex.text.toLocaleLowerCase('tr')}) için doğru yoldayız.`, `We are ${ord(pos)}, on course for the season target (${exEn}).`) : L(`${pos}. sıradayız; hedefimiz ${ex.text.toLocaleLowerCase('tr')}. Aradaki farkı kapatmamız gerekiyor.`, `We are ${ord(pos)}; the target is ${exEn}. We need to close the gap.`) });
    if (d >= 15) good.push(L(`Takım beklentinin üzerinde: hedef ${ex.pos}. sıra civarıyken ${pos}. sıradayız.`, `The team is ahead of expectations: ${ord(pos)} against a target of around ${ord(ex.pos)}.`));
    else if (d <= -15) bad.push(L(`Lig sıralaması beklentinin altında (${pos}. sıra, hedef ${ex.pos}. sıra civarı).`, `The league position is below expectations (${ord(pos)}, target around ${ord(ex.pos)}).`));
  }
  // results: recent form string G/B/M
  const form = b.form || '';
  if (form.length) {
    const pts = [...form].reduce((s, c) => s + (c === 'G' ? 3 : c === 'B' ? 1 : 0), 0);
    const ppg = pts / form.length; const nG = [...form].filter((c) => c === 'G').length, nB = [...form].filter((c) => c === 'B').length, nM = [...form].filter((c) => c === 'M').length;
    items.push({ k: 'match', grade: gradeOf(25 + ppg * 25), text: L(`Son ${form.length} maçta ${nG} galibiyet, ${nB} beraberlik, ${nM} mağlubiyet.`, `Last ${form.length} games: ${nG} won, ${nB} drawn, ${nM} lost.`) });
    if (form.endsWith('GGG')) good.push(L('Üst üste üç galibiyetle iyi bir seri yakaladık.', 'Three wins in a row: a good run.'));
    if (form.endsWith('MMM')) bad.push(L('Üst üste üç maç kaybettik; takım toparlanmalı.', 'Three defeats in a row; the team must recover.'));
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
    items.push({ k: 'transfer', grade: gradeOf(sc), text: L(`${ins.length} oyuncu aldık (${eur(spent)}), ${outs.length} oyuncu sattık (${eur(got)}).`, `Signed ${ins.length} (${eur(spent)}), sold ${outs.length} (${eur(got)}).`) });
    const top = ins.slice().sort((a, b2) => (b2.fee || 0) - (a.fee || 0))[0];
    if (top && top.fee > 0 && (top.value || 0) >= top.fee) good.push(L(`${top.name} transferi piyasa değerine göre uygun bir fiyata yapıldı.`, `${top.name} was signed for a fair price compared with his market value.`));
  } else items.push({ k: 'transfer', grade: 'C', text: L('Bu sezon henüz transfer yapmadık.', 'No transfers yet this season.') });
  if (fin.wageBudget && fin.wageBill > fin.wageBudget * 1.05) bad.push(L(`Haftalık maaşlar bütçeyi aşıyor (${eur(fin.wageBill)} / ${eur(fin.wageBudget)}).`, `Weekly wages are over budget (${eur(fin.wageBill)} of ${eur(fin.wageBudget)}).`));
  else if (fin.wageBudget && fin.wageBill < fin.wageBudget * 0.9) good.push(L('Maaş yükü bütçenin altında, mali disiplin iyi.', 'The wage bill is under budget: good financial discipline.'));
  if (fin.balance < 0) bad.push(L('Kulübün kasası ekside; giderlere dikkat edilmeli.', 'The club is in the red; spending needs watching.'));
  // tactics: familiarity
  let fv = null; try { fv = fam.view(W, cid); } catch { fv = null; }
  if (fv) {
    items.push({ k: 'tactic', grade: gradeOf(fv.overall), text: L(`Takımın taktiğe alışma düzeyi ${fv.word.toLocaleLowerCase('tr')} (%${fv.overall}).`, `Tactical familiarity: ${dataName(fv.word).toLowerCase()} (${fv.overall}%).`) });
    if (fv.overall >= 80) good.push(L('Oyuncular taktiği iyi kavramış görünüyor.', 'The players seem to have understood the tactics well.'));
    else if (fv.overall < 50) bad.push(L('Takım taktiğe henüz alışamadı; antrenmanda taktik çalışması artırılabilir.', 'The team has not got used to the tactics yet; more tactical work in training would help.'));
  }
  // squad: morale and injuries
  const sq = (club.squad || []).map((id) => W.players[id]).filter(Boolean);
  if (sq.length) {
    const mor = sq.reduce((s, p) => s + (p.morale ?? 60), 0) / sq.length;
    const inj = sq.filter((p) => injured(W, p)).length;
    items.push({ k: 'squad', grade: gradeOf(mor + 8 - inj * 3), text: L(`Kadronun moral ortalaması ${mor >= 70 ? 'yüksek' : mor >= 50 ? 'normal' : 'düşük'}${inj ? `, ${inj} sakat oyuncumuz var` : ', sakatımız yok'}.`, `Squad morale is ${mor >= 70 ? 'high' : mor >= 50 ? 'normal' : 'low'}${inj ? `, with ${inj} injured` : ', with no injuries'}.`) });
    if (mor >= 72) good.push(L('Soyunma odasında hava çok iyi.', 'The mood in the dressing room is very good.'));
    if (mor < 45) bad.push(L('Oyuncuların morali düşük; iletişimi güçlendirmeniz bekleniyor.', 'Player morale is low; the board expects you to communicate better.'));
    if (inj >= 4) bad.push(L(`Sakat oyuncu sayısı yüksek (${inj}).`, `Too many injuries (${inj}).`));
    const young = sq.filter((p) => ageOf(W, p) <= 21 && (p.stats?.apps || 0) >= 3);
    if (young.length) good.push(L(`${young[0].name} gibi genç oyunculara süre verilmesi takdir ediliyor.`, `Giving minutes to young players such as ${young[0].name} is appreciated.`));
  }
  const conf = Math.round(b.confidence);
  const ovF = () => conf >= 75 ? L('Yönetim kurulu gidişattan çok memnun.', 'The board is very pleased with how things are going.') : conf >= 58 ? L('Yönetim kurulu genel olarak memnun.', 'The board is broadly satisfied.') : conf >= 42 ? L('Yönetim kurulu gidişatı yakından izliyor; daha iyi sonuçlar bekliyoruz.', 'The board is watching closely; we expect better results.') : L('Yönetim kurulu sonuçlardan hiç memnun değil.', 'The board is not at all happy with the results.');
  const ov = ovF();
  const review = { overall: { grade: gradeOf(conf + 5), text: ov }, items, good: good.slice(0, 4), bad: bad.slice(0, 4) };
  const chair = W.people && W.people[club.chairmanId] ? W.people[club.chairmanId].name : 'Yönetim kurulu';
  return mail(W, ctx, { from: chair, kind: 'review', ...inBoth(() => ({ subject: L('Aylık yönetim değerlendirmesi', 'Monthly board review'),
    body: L(`${ovF()} Yönetimin size olan güveni şu an %${conf} düzeyinde. Ayrıntılı değerlendirme aşağıda.`, `${ovF()} The board's confidence in you is now ${conf}%. The full assessment is below.`) })), stop: false, refs: { clubId: cid }, review });
}

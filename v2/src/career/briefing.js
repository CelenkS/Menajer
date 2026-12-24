// Menajer 26 — staff briefings between matches (T4).
// Data-driven inbox messages for the user's club so a week of "Devam" has something to read:
//   day after a match      assistant's post-match summary (score, scorers, best/worst ratings, injuries, stats, next game)
//   two days before a match analyst's opponent preview (table, form, top scorer, danger man, absentees, likely shape)
//   Tuesday                 league round-up (our position and its change, leader, surprises, rival stars injured,
//                           managers sacked, the week's biggest transfer)
//   Wednesday (if any)      a player who improved in training (weekly CA snapshots from progress.js)
//   Thursday                training standout (rolling training form from reports.js)
//   Saturday (if any)       a training concern (low training form with attitude or morale behind it)
//   Friday                  medical update (injured with return dates, back soon, players carrying fatigue)
//   1st of the month        player of the month in our league (from season stat deltas)
//   15th of the month       youth report (best prospects, who progressed, who is close to the first team)
//   every 2–4 weeks         supporters' mood (when it moved, or after four weeks)
//   Monday, window open     transfer-window digest (days left, budget, our deals and bids, league moves); it stops
//                           "Devam" only in weeks without a match of ours (pre-season), so a stop comes once a week
//   3 days before close     "window closes in 3 days" with the same digest (stops; once per window)
//   off-season Mondays      after our last match, before 21 June: end-of-season board meeting, contract-renewal window,
//                           staff review (one a week, in that order; each stops once per season)
// Apart from those, none of them stop "Devam" (stop:false). Text is picked from several templates (Turkish, or English when the interface
// language is English at the time the message is written: every template has both forms, same count, named values) with a rng seeded per
// save/date/kind, so the career's own random stream is not consumed. State: W.career.brief (small). The inbox is
// pruned on Mondays (read, unimportant, oldest first) so saves stay bounded.
import { mail, news } from './events.js';
import { ek, L, dataName, regText, textTx, inLang, bothTx, isEn } from './text.js';
import { addDays, dow, day, daysBetween, ageOf, makeRng, hash } from './util.js';
import { trainingForm } from './reports.js';
import { MONTHS_TR } from '../core/time.js';
import { predictOpponent } from '../game/tactics.js';
import { windowOf } from './transfers.js';
import { rulesFor } from './config.js';
import { EXPECT_TR, EXPECT_EN, threshold } from './board.js';
import { ROLES, quality, stars } from './staff.js';
import { teamLevel, caOf } from './valuation.js';

export const INBOX_CAP = 260;
const POS_EN = { GK: 'goalkeeper', DL: 'left-back', DC: 'centre-back', DR: 'right-back', WBL: 'left wing-back', WBR: 'right wing-back', DM: 'holding midfielder', ML: 'left midfielder', MC: 'central midfielder', MR: 'right midfielder', AML: 'left winger', AMC: 'number ten', AMR: 'right winger', ST: 'centre-forward' };
const STYLE_EN = { possession: 'possession-loving', pressing: 'high-pressing', counter: 'counter-attacking', wing: 'wing-heavy', balanced: 'balanced', defensive: 'defence-first' };
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const INJ_EN = { bruise: 'knock', cramp: 'cramp', hamstring: 'hamstring strain', thigh: 'thigh tear', calf: 'calf strain', groin: 'groin strain', ankle: 'sprained ankle', knee: 'knee ligament strain', meniscus: 'torn meniscus', acl: 'ruptured cruciate ligament', metatarsal: 'broken metatarsal', concussion: 'concussion', back: 'back pain', shoulder: 'dislocated shoulder', virus: 'viral infection' };
const posName = (p) => L(POS_TR, POS_EN)[p && p.pos ? p.pos[0] : ''] || L('oyuncu', 'player');
const monthName = (i) => L(MONTHS_TR, MONTHS_EN)[i];
const POS_TR = { GK: 'kaleci', DL: 'sol bek', DC: 'stoper', DR: 'sağ bek', WBL: 'sol kanat bek', WBR: 'sağ kanat bek', DM: 'ön libero', ML: 'sol orta saha', MC: 'orta saha', MR: 'sağ orta saha', AML: 'sol kanat', AMC: 'on numara', AMR: 'sağ kanat', ST: 'santrfor' };
const STYLE_TR = { possession: 'topa sahip olmayı seven', pressing: 'önde baskı yapan', counter: 'kontra ataklarla oynayan', wing: 'kanatları çok kullanan', balanced: 'dengeli oynayan', defensive: 'savunmaya ağırlık veren' };
const dec = (x) => { const t = (Math.round(x * 10) / 10).toFixed(1); return L(t.replace('.', ','), t); };
const dm = (d) => `${+d.slice(8, 10)} ${monthName(+d.slice(5, 7) - 1)}`;
const fee = (v) => (v >= 1e6 ? L(`€${(v / 1e6).toFixed(1).replace('.', ',').replace(',0', '')}M`, `€${(v / 1e6).toFixed(1).replace('.0', '')}M`) : L(`€${Math.round(v / 1e3)} bin`, `€${Math.round(v / 1e3)}K`));
const pts = (n) => `${n} ${n === 1 ? 'point' : 'points'}`;
const pct = (v) => L(`%${v}`, `${v}%`);
/** Staff role labels for the sender line, by language. */
const ROLE_EN = { 'Sportif direktörlük': 'Director of Football', 'Yardımcı antrenör': 'Assistant manager', 'Analiz ekibi': 'Analysis team', 'Antrenör': 'Coach', 'Sağlık ekibi': 'Medical team', 'Altyapı sorumlusu': 'Head of youth development', 'Basın birimi': 'Press office', 'Taraftar dernekleri': "Supporters' groups" };
const role = (tr) => L(tr, ROLE_EN[tr] || tr);
const injured = (W, p) => !!(p && p.inj && p.inj.until && p.inj.until > W.date);
const nm = (p) => (p ? p.name : '');
const ord = (n) => { const v = n % 100; return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`; };
const cname = (c) => (c ? c.short || c.name : '');

function state(W) {
  W.career = W.career || {};
  const S = (W.career.brief = W.career.brief || {});
  S.last = S.last || {}; S.said = S.said || {};
  return S;
}
/** Rng for one message: same save, date and kind → same text; never touches the career stream. */
const rngFor = (W, kind) => makeRng(hash(W.seed ?? 1, W.date, kind));
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
/** A staff member's name for the sender line, else the role label. */
function sender(W, cid, roles, fallback) {
  for (const r of roles) for (const id of W.clubs[cid].staffIds || []) { const s = W.people[id]; if (s && s.role === r) return `${s.name} (${L(fallback.toLocaleLowerCase('tr'), role(fallback).toLowerCase())})`; }
  return role(fallback);
}

// ------------------------------------------------------------------ fixtures of the user's club (cached per day)
const CACHE = new WeakMap();
function myFixtures(W, cid) {
  let c = CACHE.get(W);
  if (!c || c.date !== W.date || c.cid !== cid || c.n !== W.fixtures) {
    const list = [];
    for (const k in W.fixtures) { const f = W.fixtures[k]; if (f.home === cid || f.away === cid) list.push(f); }
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    c = { date: W.date, cid, n: W.fixtures, list };
    CACHE.set(W, c);
  }
  return c.list;
}
function clubResults(W, clubId, n = 5) {
  const out = [];
  for (const k in W.fixtures) { const f = W.fixtures[k]; if (f.result && (f.home === clubId || f.away === clubId) && f.date < W.date) out.push(f); }
  out.sort((a, b) => (a.date < b.date ? -1 : 1));
  return out.slice(-n);
}
const goalsFor = (f, cid) => { const R = f.result; return f.home === cid ? [R.hg, R.ag] : [R.ag, R.hg]; };
const letter = (f, cid) => { const [a, b] = goalsFor(f, cid); return a > b ? L('G', 'W') : a === b ? L('B', 'D') : L('M', 'L'); };
const seasonStats = (W, p) => (p.stats && (p.stats[W.season] || p.stats[String(W.season)])) || null;
const tableRow = (W, compId, cid) => { const c = W.comps[compId]; return c && c.kind === 'league' && Array.isArray(c.table) ? c.table.find((r) => r.clubId === cid) || null : null; };

// ------------------------------------------------------------------ daily entry point
/** Daily processor (registered in index.js DAILY). Returns the mails it created (tests). */
export function daily(W, ctx) {
  const cid = W.me && W.me.clubId; if (cid == null || !W.clubs[cid]) return [];
  const S = state(W);
  if (S.on === W.date) return [];
  S.on = W.date;
  const out = [];
  const add = (m) => { if (m) out.push(m); };
  const wd = dow(W.date), dd = day(W.date);
  add(safe(() => both(W, S, (s) => postMatch(W, ctx, cid, s))));
  add(safe(() => both(W, S, (s) => preview(W, ctx, cid, s))));
  if (wd === 2) add(safe(() => both(W, S, (s) => leagueRoundup(W, ctx, cid, s))));
  if (wd === 3) add(safe(() => both(W, S, (s) => improver(W, ctx, cid, s))));
  if (wd === 4) add(safe(() => both(W, S, (s) => standout(W, ctx, cid, s))));
  if (wd === 5) add(safe(() => both(W, S, (s) => medical(W, ctx, cid, s))));
  if (wd === 6) add(safe(() => both(W, S, (s) => concern(W, ctx, cid, s))));
  if (wd === 6) add(safe(() => both(W, S, (s) => transferRoundup(W, ctx, cid, s))));
  if (dd === 1) add(safe(() => both(W, S, (s) => playerOfMonth(W, ctx, cid, s))));
  if (dd === 15) add(safe(() => both(W, S, (s) => youthReport(W, ctx, cid, s))));
  if (wd === 3) add(safe(() => both(W, S, (s) => fansNote(W, ctx, cid, s))));
  add(safe(() => both(W, S, (s) => windowDigest(W, ctx, cid, s))));
  add(safe(() => both(W, S, (s) => offSeason(W, ctx, cid, s))));
  if (wd === 1) prune(W);
  return out;
}
function safe(fn) { try { return fn(); } catch (e) { if (globalThis.process?.env?.MJ_DEBUG) console.error('[briefing]', e); return null; } }
// Every briefing is written in both languages: first in the other one on a copy of the state, with the mail caught
// here instead of sent (CAP), then for real; the mail keeps both (tx.d) and reads in the language the career is opened in.
let CAP = null;
const post = (W, ctx, m) => { if (CAP) { CAP.push(m); return m; } return mail(W, ctx, m); };
const send = (W, ctx, m) => post(W, ctx, Object.assign({ stop: false }, m));
function both(W, S, fn) {
  let alt = null;
  try { const S2 = JSON.parse(JSON.stringify(S)); CAP = []; inLang(isEn() ? 'tr' : 'en', () => fn(S2)); alt = CAP[0] || null; } catch (e) { alt = null; } finally { CAP = null; }
  const m = fn(S);
  if (m && alt && !m.tx) { const tx = bothTx(m, alt); if (tx) m.tx = tx; }
  return m;
}

// ------------------------------------------------------------------ post-match summary
export function postMatch(W, ctx, cid, S) {
  const y = addDays(W.date, -1);
  const f = myFixtures(W, cid).find((x) => x.date === y && x.result && x.result.hg != null);
  if (!f || S.last.pm === f.id) return null;
  S.last.pm = f.id;
  const R = f.result, home = f.home === cid, side = home ? 'h' : 'a';
  const opp = W.clubs[home ? f.away : f.home]; const [gf, ga] = goalsFor(f, cid);
  const rng = rngFor(W, 'pm');
  const res = gf > ga ? 'w' : gf === ga ? 'd' : 'l';
  const sc = `${gf}-${ga}`;
  const subj = L({ w: [`${cname(opp)} galibiyeti üzerine`, `Maç sonrası: ${cname(opp)} ${sc}`, `${ek(sc, 'LIK')} zaferin ardından`], d: [`${cname(opp)} beraberliği üzerine`, `Maç sonrası: ${cname(opp)} ${sc}`, `${cname(opp)} maçından notlar`], l: [`${cname(opp)} yenilgisi üzerine`, `Maç sonrası: ${cname(opp)} ${sc}`, `${cname(opp)} maçından çıkarmamız gerekenler`] },
    { w: [`On the win over ${cname(opp)}`, `After the match: ${cname(opp)} ${sc}`, `After the ${sc} win`], d: [`On the draw with ${cname(opp)}`, `After the match: ${cname(opp)} ${sc}`, `Notes from the ${cname(opp)} game`], l: [`On the defeat to ${cname(opp)}`, `After the match: ${cname(opp)} ${sc}`, `What we must learn from the ${cname(opp)} game`] })[res];
  const big = Math.abs(gf - ga) >= 3;
  const st = R.stats || {}; const us = st[side] || {}, th = st[home ? 'a' : 'h'] || {};
  const xgGood = us.xg != null && th.xg != null ? us.xg - th.xg : 0;
  const open = L({
    w: big ? [`Hocam, dünkü ${sc} tam bir gövde gösterisiydi.`, `${ek(opp.name, 'A')} karşı ${sc}, sezonun en net galibiyetlerinden biri oldu.`]
      : xgGood < -0.4 ? [`Hocam, dün ${ek(opp.name, 'I')} ${sc} yendik ama açık konuşayım, oyun olarak hak ettiğimizden fazlasını aldık.`, `Üç puan önemli; yine de ${opp.name} karşısında pozisyon olarak geride kaldık.`]
        : [`Hocam, ${opp.name} karşısında aldığımız ${ek(sc, 'LIK')} galibiyet planın işlediğini gösterdi.`, `Dünkü ${sc}, oyuncuların söylediklerimizi sahaya iyi yansıttığı bir maçtı.`, `${opp.name} maçı istediğimiz gibi geçti: ${sc}.`],
    d: xgGood > 0.4 ? [`${opp.name} karşısında ${sc} kaldı ama pozisyon olarak öndeydik; iki puan bıraktık.`, `Hocam, ${sc} bizim için kayıp gibi; oyunun büyük bölümünde daha tehlikeliydik.`]
      : xgGood < -0.4 ? [`${opp.name} karşısında ${sc} ile bir puanı kurtardık; oyun olarak zorlandık.`, `Dürüst olmak gerekirse ${sc} bizim için iyi bir sonuç; rakip daha çok pozisyon buldu.`]
        : [`${opp.name} ile ${sc} berabere kaldık; dengeli bir maçtı.`, `Dünkü ${sc} iki takımın da birbirini çözmekte zorlandığı bir maçtı.`],
    l: big && xgGood <= 0.4 ? [`Hocam, ${opp.name} karşısındaki ${sc} hepimizi üzdü; savunma arkasında çok boşluk verdik.`, `${ek(sc, 'LIK')} yenilgiyi uzun süre konuşmamız gerekecek.`]
      : xgGood > 0.4 ? [`${opp.name} karşısında ${sc} kaybettik ama oyun olarak geride değildik; bitiricilikte eksik kaldık.`, `Sonuç ${sc} ama pozisyon üretiminde rakipten iyiydik; şanssız bir akşamdı.`]
        : [`${opp.name} karşısında ${sc} kaybettik; rakip bugün bizden iyiydi.`, `Dünkü ${ek(sc, 'LIK')} yenilgide orta sahada üstünlüğü kaptırdık.`],
  }, {
    w: big ? [`Boss, yesterday's ${sc} was a real show of strength.`, `${sc} against ${opp.name}: one of the clearest wins of the season.`]
      : xgGood < -0.4 ? [`Boss, we beat ${opp.name} ${sc} yesterday, but honestly we got more than our play deserved.`, `The three points matter; still, ${opp.name} created more chances than we did.`]
        : [`Boss, the ${sc} win over ${opp.name} showed the plan is working.`, `Yesterday's ${sc} was a game where the players put what we asked for onto the pitch.`, `The ${opp.name} game went the way we wanted: ${sc}.`],
    d: xgGood > 0.4 ? [`It finished ${sc} against ${opp.name}, but we had the better chances; that is two points dropped.`, `Boss, ${sc} feels like a loss for us; we were the more dangerous side for most of the game.`]
      : xgGood < -0.4 ? [`We rescued a point against ${opp.name} with ${sc}; we struggled in open play.`, `To be honest, ${sc} is a good result for us; they created more.`]
        : [`We drew ${sc} with ${opp.name}; a balanced game.`, `Yesterday's ${sc} was a game where neither side could find a way through.`],
    l: big && xgGood <= 0.4 ? [`Boss, the ${sc} against ${opp.name} hurt all of us; we left far too much space behind the defence.`, `We will need to talk about the ${sc} defeat for a while.`]
      : xgGood > 0.4 ? [`We lost ${sc} to ${opp.name}, but we were not second best in open play; we fell short in finishing.`, `The score says ${sc}, but we created more than they did; an unlucky night.`]
        : [`We lost ${sc} to ${opp.name}; they were better than us today.`, `In yesterday's ${sc} defeat we lost control of midfield.`],
  })[res];
  const lines = [pick(rng, open)];
  const ev = Array.isArray(R.ev) ? R.ev : [];
  const goals = ev.filter((e) => e.t === 'g' && e.side === side && W.players[e.p]);
  if (goals.length) {
    const by = {}; for (const g of goals) by[g.p] = (by[g.p] || 0) + 1;
    const txt = Object.entries(by).map(([p, n]) => `${W.players[p].name}${n > 1 ? ` (${n})` : ''}`).join(', ');
    lines.push(goals.length === 1 ? L(`Golümüz ${ek(W.players[goals[0].p].name, 'DAN')} geldi.`, `Our goal came from ${W.players[goals[0].p].name}.`) : L(`Gollerimizi ${txt} attı.`, `Our goals: ${txt}.`));
  }
  const rat = R.ratings || {}; const lu = (R.lineups && R.lineups[side]) || [];
  const mine = lu.map((id) => ({ p: W.players[id], r: rat[id] })).filter((x) => x.p && x.r != null).sort((a, b) => b.r - a.r);
  let best = null;
  if (mine.length >= 3) {
    best = mine[0]; const worst = mine[mine.length - 1];
    lines.push(pick(rng, L([`Bizim tarafta en iyisi ${best.p.name} oldu (${dec(best.r / 10)}).`, `${best.p.name} ${dec(best.r / 10)} puanla takımın en iyisiydi.`, `Öne çıkan isim ${best.p.name}: ${dec(best.r / 10)}.`],
      [`Our best player was ${best.p.name} (${dec(best.r / 10)}).`, `${best.p.name} was the pick of the team with ${dec(best.r / 10)}.`, `The standout name: ${best.p.name}, ${dec(best.r / 10)}.`])));
    if (worst.r <= 62) lines.push(pick(rng, L([`${worst.p.name} ise ${dec(worst.r / 10)} ile beklentinin altında kaldı.`, `${ek(worst.p.name, 'IN')} gecesi iyi geçmedi (${dec(worst.r / 10)}); kendisiyle konuşabiliriz.`],
      [`${worst.p.name}, on the other hand, fell short with ${dec(worst.r / 10)}.`, `It was not ${worst.p.name}'s night (${dec(worst.r / 10)}); we could have a word with him.`])));
  }
  if (us.poss != null) lines.push(L(`Topa sahip olma %${us.poss}, şut ${us.shots ?? '-'}-${th.shots ?? '-'}, isabetli şut ${us.sot ?? '-'}-${th.sot ?? '-'}${us.xg != null ? `, beklenen gol ${dec(us.xg)}-${dec(th.xg)}` : ''}.`,
    `Possession ${us.poss}%, shots ${us.shots ?? '-'}-${th.shots ?? '-'}, on target ${us.sot ?? '-'}-${th.sot ?? '-'}${us.xg != null ? `, expected goals ${dec(us.xg)}-${dec(th.xg)}` : ''}.`));
  const inj = ev.filter((e) => e.t === 'inj' && e.side === side && W.players[e.p]).map((e) => W.players[e.p]);
  if (inj.length) lines.push(L(`${inj.map(nm).join(', ')} maçta sakatlandı; sağlık ekibi ${inj.length > 1 ? 'durumlarını' : 'durumunu'} inceliyor.`, `${inj.map(nm).join(', ')} picked up ${inj.length > 1 ? 'injuries' : 'an injury'} in the game; the medical team is assessing ${inj.length > 1 ? 'them' : 'it'}.`));
  const reds = ev.filter((e) => e.t === 'rc' && e.side === side && W.players[e.p]);
  if (reds.length) lines.push(L(`${W.players[reds[0].p].name} kırmızı kart gördü; ceza alması bekleniyor.`, `${W.players[reds[0].p].name} was sent off; a suspension is expected.`));
  const next = myFixtures(W, cid).find((x) => x.date >= W.date && !x.result);
  if (next) { const o2 = W.clubs[next.home === cid ? next.away : next.home]; lines.push(pick(rng, L([`Şimdi ${dm(next.date)} tarihindeki ${o2.name} maçına odaklanıyoruz.`, `Sıradaki rakip ${o2.name} (${dm(next.date)}, ${next.home === cid ? 'iç saha' : 'deplasman'}).`],
    [`Now we focus on the ${o2.name} game on ${dm(next.date)}.`, `Next up: ${o2.name} (${dm(next.date)}, ${next.home === cid ? 'home' : 'away'}).`]))); }
  return send(W, ctx, { from: sender(W, cid, ['assistant'], 'Yardımcı antrenör'), kind: 'matchReport', subject: pick(rng, subj), body: lines.join(' '),
    refs: { fixtureId: f.id, playerId: best ? best.p.id : undefined, clubId: opp.id }, link: `#/mac/${f.id}/sonuc` });
}

// ------------------------------------------------------------------ opponent preview
export function preview(W, ctx, cid, S) {
  const f = myFixtures(W, cid).find((x) => !x.result && x.date > W.date && daysBetween(W.date, x.date) <= 2);
  if (!f || S.last.pv === f.id) return null;
  S.last.pv = f.id;
  const home = f.home === cid; const oid = home ? f.away : f.home; const opp = W.clubs[oid]; if (!opp) return null;
  const rng = rngFor(W, 'pv');
  const lines = [];
  const comp = W.comps[f.compId];
  lines.push(pick(rng, L([`${dm(f.date)} günü ${home ? 'kendi sahamızda' : 'deplasmanda'} ${ek(opp.name, 'LA')} karşılaşıyoruz${comp ? ` (${comp.name})` : ''}.`,
    `${comp ? comp.name + ': ' : ''}${opp.name} maçı ${dm(f.date)} tarihinde, ${home ? 'iç sahada' : 'deplasmanda'}.`],
  [`On ${dm(f.date)} we face ${opp.name} ${home ? 'at home' : 'away'}${comp ? ` (${dataName(comp.name)})` : ''}.`,
    `${comp ? dataName(comp.name) + ': ' : ''}the ${opp.name} game is on ${dm(f.date)}, ${home ? 'at home' : 'away'}.`])));
  const row = tableRow(W, opp.compId, oid);
  if (row && row.p > 0) lines.push(L(`Ligde ${row.pos}. sıradalar, ${row.p} maçta ${row.pts} puanları var (atılan ${row.gf}, yenen ${row.ga}).`, `They are ${ord(row.pos)} in the league with ${pts(row.pts)} from ${row.p} ${row.p === 1 ? 'game' : 'games'} (scored ${row.gf}, conceded ${row.ga}).`));
  const last = clubResults(W, oid, 5);
  if (last.length >= 2) {
    const form = last.map((x) => letter(x, oid)).join('');
    const w = [...form].filter((c) => c === L('G', 'W')).length;
    lines.push(L(`Son ${last.length} maçtaki formları ${form.split('').join('-')}${w >= 4 ? '; çok iyi bir dönemdeler' : w === 0 ? '; kazanmakta zorlanıyorlar' : ''}.`, `Their form over the last ${last.length} games: ${form.split('').join('-')}${w >= 4 ? '; they are flying' : w === 0 ? '; they are struggling to win' : ''}.`));
  }
  const sq = (opp.squad || []).map((id) => W.players[id]).filter(Boolean);
  const scorer = sq.map((p) => ({ p, g: seasonStats(W, p)?.g || 0 })).sort((a, b) => b.g - a.g)[0];
  if (scorer && scorer.g >= 2) lines.push(L(`En golcüleri ${scorer.p.name} (${scorer.g} gol).`, `Their top scorer is ${scorer.p.name} (${scorer.g} goals).`));
  const fit = sq.filter((p) => !injured(W, p) && !(p.ban && p.ban.n > 0));
  const danger = fit.slice().sort((a, b) => (b.ca || 0) - (a.ca || 0))[0];
  if (danger && (!scorer || danger.id !== scorer.p.id || scorer.g < 2)) lines.push(pick(rng, L([`En tehlikeli isimleri ${posName(danger)} ${danger.name}; ona alan bırakmamalıyız.`, `${ek(danger.name, 'A')} dikkat: ${posName(danger)} olarak oyunlarının merkezinde.`],
    [`Their most dangerous man is the ${posName(danger)} ${danger.name}; we must not give him space.`, `Watch ${danger.name}: as their ${posName(danger)} he is at the heart of their play.`])));
  else if (danger && scorer && danger.id === scorer.p.id) lines.push(L(`${scorer.p.name} hem golcüleri hem de en etkili oyuncuları; özel önlem almalıyız.`, `${scorer.p.name} is both their top scorer and their most influential player; we need a specific plan for him.`));
  const out = sq.filter((p) => injured(W, p)).sort((a, b) => (b.ca || 0) - (a.ca || 0)).slice(0, 2);
  if (out.length) lines.push(L(`${out.map(nm).join(' ve ')} sakat; ${out.length > 1 ? 'bu maçta oynamaları' : 'bu maçta oynaması'} beklenmiyor.`, `${out.map(nm).join(' and ')} ${out.length > 1 ? 'are' : 'is'} injured and not expected to play.`));
  let shape = null; try { shape = predictOpponent(W, f, oid); } catch { shape = null; }
  const mgr = W.people[opp.managerId];
  if (shape) lines.push(L(`${mgr ? `${ek(mgr.name, 'IN')} takımı` : 'Rakip'} ${STYLE_TR[shape.style] || 'dengeli oynayan'} bir ekip; büyük olasılıkla ${shape.formation} dizilişiyle çıkacaklar.`,
    `${mgr ? `${mgr.name}'s side` : 'They'} ${mgr ? 'is' : 'are'} a ${STYLE_EN[shape.style] || 'balanced'} team; they will most likely line up in a ${shape.formation}.`));
  const myRow = tableRow(W, W.clubs[cid].compId, cid);
  if (row && myRow && row.p > 0) lines.push(row.pos < myRow.pos ? pick(rng, L(['Kağıt üstünde favori onlar; disiplinli bir savunma ve hızlı geçişler önemli olacak.', 'Bizden üst sıradalar; sabırlı oynayıp hatalarını beklemeliyiz.'], ['On paper they are the favourites; a disciplined defence and quick transitions will be key.', 'They are above us; we must be patient and wait for their mistakes.']))
    : pick(rng, L(['Kağıt üstünde favoriyiz; topu erken kazanırsak oyunu domine edebiliriz.', 'Bizden aşağıdalar ama kapanıp kontra arayacaklar; sabırlı olmalıyız.'], ['On paper we are the favourites; if we win the ball early we can dominate.', 'They are below us, but they will sit deep and look to counter; we must be patient.'])));
  return send(W, ctx, { from: sender(W, cid, ['analyst', 'scout'], 'Analiz ekibi'), kind: 'preview', subject: pick(rng, L([`Rakip analizi: ${opp.name}`, `${cname(opp)} maçı öncesi rapor`, `Sıradaki rakip: ${opp.name}`], [`Opposition report: ${opp.name}`, `Pre-match report: ${cname(opp)}`, `Next opponent: ${opp.name}`])),
    body: lines.join(' '), refs: { clubId: oid, fixtureId: f.id, playerId: danger ? danger.id : undefined }, link: '#/taktik/rakip' });
}

// ------------------------------------------------------------------ training notes
const mentioned = (W, S, pid, days = 21) => S.said[pid] && daysBetween(S.said[pid], W.date) < days;
const mark = (W, S, pid) => { S.said[pid] = W.date; for (const k in S.said) if (daysBetween(S.said[k], W.date) > 60) delete S.said[k]; };
function formRows(W, cid) {
  return (W.clubs[cid].squad || []).map((id) => ({ p: W.players[id], r: trainingForm(W, id) })).filter((x) => x.p && x.r != null && !injured(W, x.p));
}
export function standout(W, ctx, cid, S) {
  const rows = formRows(W, cid).sort((a, b) => b.r - a.r);
  const x = rows.find((y) => !mentioned(W, S, y.p.id)) || rows[0];
  if (!x || x.r < 6.5) return null;
  mark(W, S, x.p.id);
  const rng = rngFor(W, 'so'); const p = x.p; const age = ageOf(W, p);
  const why = (p.hid?.prof ?? 10) >= 15 ? L('Profesyonelliği örnek; antrenmana herkesten önce geliyor.', 'A model professional; he is first in for training every day.') : (p.morale ?? 60) >= 75 ? L('Morali çok yüksek, bu sahaya da yansıyor.', 'His morale is sky-high and it shows on the pitch.') : age <= 21 ? L('Genç olmasına rağmen tempoyu hiç düşürmüyor.', 'Young as he is, he never drops the tempo.') : L('Çalışma temposu takımın geri kalanını da çekiyor.', 'His work rate is lifting the rest of the squad.');
  const body = pick(rng, L([
    `Hocam, bu hafta antrenmanda ${p.name} gerçekten parladı (antrenman formu ${dec(x.r)}). ${why} Maç kadrosunda düşünmeye değer.`,
    `${p.name} son günlerde antrenmanların en iyisi; formu ${dec(x.r)}. ${why}`,
    `Antrenmandan kısa bir not: ${p.name} (${age} yaş, ${posName(p)}) ${dec(x.r)} formla çalışmaların öne çıkan ismi. ${why}`,
  ], [
    `Boss, ${p.name} really shone in training this week (training form ${dec(x.r)}). ${why} Worth considering for the matchday squad.`,
    `${p.name} has been the best in training lately; his form is ${dec(x.r)}. ${why}`,
    `A short note from training: ${p.name} (${age}, ${posName(p)}) stands out with ${dec(x.r)} form. ${why}`,
  ]));
  return send(W, ctx, { from: sender(W, cid, ['coach', 'assistant'], 'Antrenör'), kind: 'trainingNote', subject: pick(rng, L([`Antrenmanda öne çıkan: ${p.name}`, `${p.name} antrenmanda parlıyor`, `Antrenman notu: ${p.name}`], [`Standing out in training: ${p.name}`, `${p.name} shining in training`, `Training note: ${p.name}`])), body, refs: { playerId: p.id } });
}
export function concern(W, ctx, cid, S) {
  const rows = formRows(W, cid).sort((a, b) => a.r - b.r);
  const x = rows.find((y) => !mentioned(W, S, y.p.id, 28) && y.r <= 5.6);
  if (!x) return null;
  mark(W, S, x.p.id);
  const rng = rngFor(W, 'cc'); const p = x.p;
  const reason = (p.hid?.prof ?? 10) <= 8 ? L('Antrenmanları ciddiye almıyor gibi; geç kalmalar da başladı.', 'He does not seem to take training seriously; he has started arriving late too.') : (p.morale ?? 60) < 45 ? L('Morali çok düşük; kafası sahada değil gibi.', 'His morale is very low; his head does not seem to be in it.') : (p.cond ?? 100) < 80 ? L('Fiziksel olarak yorgun görünüyor; yükünü azaltabiliriz.', 'He looks physically tired; we could lighten his load.') : L('Konsantrasyonu dağınık; tempoya ayak uyduramıyor.', 'His concentration is off; he cannot keep up with the tempo.');
  return send(W, ctx, { from: sender(W, cid, ['assistant', 'coach'], 'Yardımcı antrenör'), kind: 'trainingNote',
    subject: pick(rng, L([`${p.name} hakkında endişe`, `Antrenman: ${p.name} geride kalıyor`, `${p.name} ile konuşmanız gerekebilir`], [`Concern about ${p.name}`, `Training: ${p.name} falling behind`, `You may need to talk to ${p.name}`])),
    body: `${pick(rng, L([`${p.name} bu hafta antrenmanlarda zayıftı (form ${dec(x.r)}).`, `Hocam, ${ek(p.name, 'IN')} antrenman formu ${dec(x.r)} seviyesine düştü.`], [`${p.name} was poor in training this week (form ${dec(x.r)}).`, `Boss, ${p.name}'s training form has dropped to ${dec(x.r)}.`]))} ${reason} ${pick(rng, L(['Birebir bir görüşme iyi gelebilir.', 'Sizin bir iki cümleniz durumu değiştirebilir.', 'Bir süre yedek kulübesinde kalması mesaj olabilir.'], ['A one-to-one chat could help.', 'A few words from you could turn this around.', 'A spell on the bench could send a message.']))}`, refs: { playerId: p.id } });
}
export function improver(W, ctx, cid, S) {
  const P = W.career.prog; if (!P || P.cid !== cid || !P.pl) return null;
  let best = null;
  for (const pid in P.pl) {
    const ca = P.pl[pid].ca || []; if (ca.length < 5) continue;
    const d = ca[ca.length - 1] - ca[ca.length - 5];
    const p = W.players[pid]; if (!p || p.clubId !== cid || mentioned(W, S, +pid, 35)) continue;
    if (d >= 2 && (!best || d > best.d)) best = { p, d };
  }
  if (!best) return null;
  mark(W, S, best.p.id);
  const rng = rngFor(W, 'im'); const p = best.p;
  return send(W, ctx, { from: sender(W, cid, ['coach', 'assistant'], 'Antrenör'), kind: 'trainingNote', subject: pick(rng, L([`${p.name} gelişiyor`, `Gelişim raporu: ${p.name}`], [`${p.name} is improving`, `Development report: ${p.name}`])),
    body: pick(rng, L([`Son dört haftada en çok gelişen oyuncumuz ${p.name}. Çalışmaların karşılığını almaya başladı; ayrıntıları gelişim ekranında görebilirsiniz.`,
      `${ek(p.name, 'IN')} son haftalardaki ilerlemesi dikkat çekici. ${ageOf(W, p) <= 22 ? 'Bu yaşta böyle bir sıçrama, ona daha fazla süre vermeyi hak ettiriyor.' : 'Tecrübesine rağmen hâlâ gelişiyor; bu kadroya iyi bir örnek.'}`],
    [`Our most improved player over the last four weeks is ${p.name}. The work is starting to pay off; you can see the details on the development screen.`,
      `${p.name}'s progress in recent weeks is striking. ${ageOf(W, p) <= 22 ? 'A jump like that at his age earns him more minutes.' : 'Experienced as he is, he is still improving; a fine example for this squad.'}`])),
    refs: { playerId: p.id }, link: `#/oyuncu/${p.id}` });
}

// ------------------------------------------------------------------ medical
export function medical(W, ctx, cid, S) {
  const sq = (W.clubs[cid].squad || []).map((id) => W.players[id]).filter(Boolean);
  const inj = sq.filter((p) => injured(W, p)).sort((a, b) => (a.inj.until < b.inj.until ? -1 : 1));
  const tired = sq.filter((p) => !injured(W, p) && (p.cond ?? 100) < 78).sort((a, b) => (a.cond ?? 100) - (b.cond ?? 100)).slice(0, 3);
  if (!inj.length && !tired.length) {
    if (S.last.medEmpty && daysBetween(S.last.medEmpty, W.date) < 21) return null;
    S.last.medEmpty = W.date;
    return send(W, ctx, { from: sender(W, cid, ['physio'], 'Sağlık ekibi'), kind: 'health', subject: L('Sağlık raporu: kadro tam', 'Medical report: a clean bill of health'), body: L('Şu an sakat oyuncumuz yok, ciddi yorgunluk taşıyan da görünmüyor. Yük takibini sürdürüyoruz.', 'Nobody is injured right now and nobody is carrying serious fatigue. We keep monitoring the workload.'), refs: {} });
  }
  const rng = rngFor(W, 'md');
  const lines = [];
  if (inj.length) {
    lines.push(pick(rng, L([`Şu an ${inj.length} sakat oyuncumuz var:`, `Sakatlık listemizde ${inj.length} isim var:`], [`We currently have ${inj.length} injured ${inj.length > 1 ? 'players' : 'player'}:`, `There ${inj.length > 1 ? 'are' : 'is'} ${inj.length} ${inj.length > 1 ? 'names' : 'name'} on our injury list:`])));
    for (const p of inj.slice(0, 6)) { const d = daysBetween(W.date, p.inj.until); lines.push(L(`• ${p.name}: ${p.inj.name || 'sakatlık'}, tahmini dönüş ${dm(p.inj.until)}${d <= 7 ? ' (bu hafta takıma dönebilir)' : d > 28 ? ` (yaklaşık ${Math.round(d / 7)} hafta)` : ''}.`, `• ${p.name}: ${INJ_EN[p.inj.type] || 'injury'}, expected back ${dm(p.inj.until)}${d <= 7 ? ' (could return this week)' : d > 28 ? ` (about ${Math.round(d / 7)} weeks)` : ''}.`)); }
  }
  if (tired.length) lines.push(`${inj.length ? '\n' : ''}${L('Yorgunluk taşıyanlar', 'Carrying fatigue')}: ${tired.map((p) => `${p.name} (${pct(Math.round(p.cond))})`).join(', ')}. ${pick(rng, L(['Bu oyuncularda sakatlık riski yüksek; dinlendirmeyi düşünebilirsiniz.', 'Rotasyon yapılmazsa kas sakatlığı riski artıyor.'], ['Their injury risk is high; you could consider resting them.', 'Without rotation the risk of muscle injuries goes up.']))}`);
  return send(W, ctx, { from: sender(W, cid, ['physio'], 'Sağlık ekibi'), kind: 'health', subject: pick(rng, L(['Haftalık sağlık raporu', 'Sağlık ekibinden güncelleme', `Sağlık raporu: ${inj.length} sakat`], ['Weekly medical report', 'Update from the medical team', `Medical report: ${inj.length} injured`])),
    body: lines.join('\n'), refs: { playerId: (inj[0] || tired[0])?.id } });
}

// ------------------------------------------------------------------ league round-up (Tuesday)
export function leagueRoundup(W, ctx, cid, S) {
  const club = W.clubs[cid]; const comp = W.comps[club.compId];
  if (!comp || comp.kind !== 'league' || !Array.isArray(comp.table)) return null;
  const from = addDays(W.date, -7);
  const res = [];
  for (const k in W.fixtures) { const f = W.fixtures[k]; if (f.compId === comp.id && f.result && f.result.hg != null && f.date >= from && f.date < W.date) res.push(f); }
  if (!res.length) return null;
  const rng = rngFor(W, 'lg');
  const lines = [];
  const me = comp.table.find((r) => r.clubId === cid); const lead = comp.table.find((r) => r.pos === 1) || comp.table[0];
  const prev = S.last.pos;
  if (me && me.pos) {
    S.last.pos = me.pos;
    const ch = prev ? prev - me.pos : 0;
    lines.push(L(!prev ? `Ligde ${me.pos}. sıradayız (${me.pts} puan).` : ch > 0 ? `Bu hafta ${ch} basamak yükselerek ${me.pos}. sıraya çıktık (${me.pts} puan).` : ch < 0 ? `Bu hafta ${-ch} basamak gerileyerek ${me.pos}. sıraya düştük (${me.pts} puan).` : `${me.pos}. sıradaki yerimizi koruyoruz (${me.pts} puan).`,
      !prev ? `We are ${ord(me.pos)} in the league (${pts(me.pts)}).` : ch > 0 ? `We climbed ${ch} ${ch > 1 ? 'places' : 'place'} this week to ${ord(me.pos)} (${pts(me.pts)}).` : ch < 0 ? `We dropped ${-ch} ${-ch > 1 ? 'places' : 'place'} this week to ${ord(me.pos)} (${pts(me.pts)}).` : `We hold on to ${ord(me.pos)} place (${pts(me.pts)}).`));
  }
  if (lead && lead.clubId !== cid) lines.push(L(`Zirvede ${W.clubs[lead.clubId].name} ${lead.pts} puanla bulunuyor${me ? (lead.pts === me.pts ? '; puanlarımız eşit, averajla gerideyiz' : `; aradaki fark ${lead.pts - me.pts} puan`) : ''}.`,
    `${W.clubs[lead.clubId].name} lead the way on ${pts(lead.pts)}${me ? (lead.pts === me.pts ? '; we are level on points, behind on goal difference' : `; the gap is ${lead.pts - me.pts} ${lead.pts - me.pts === 1 ? 'point' : 'points'}`) : ''}.`));
  else if (lead) { const second = comp.table.find((r) => r.pos === 2); lines.push(L(`Liderliği sürdürüyoruz${second ? `; en yakın takipçimiz ${W.clubs[second.clubId].name} (${second.pts} puan)` : ''}.`, `We stay top${second ? `; our closest challengers are ${W.clubs[second.clubId].name} (${pts(second.pts)})` : ''}.`)); }
  const others = res.filter((f) => f.home !== cid && f.away !== cid);
  const biggest = others.slice().sort((a, b) => Math.abs(b.result.hg - b.result.ag) - Math.abs(a.result.hg - a.result.ag))[0];
  if (biggest && Math.abs(biggest.result.hg - biggest.result.ag) >= 3) { const wH = biggest.result.hg > biggest.result.ag; const w = W.clubs[wH ? biggest.home : biggest.away], l = W.clubs[wH ? biggest.away : biggest.home]; lines.push(L(`Haftanın en farklı skoru: ${w.name}, ${ek(l.name, 'I')} ${Math.max(biggest.result.hg, biggest.result.ag)}-${Math.min(biggest.result.hg, biggest.result.ag)} yendi.`, `Biggest win of the week: ${w.name} beat ${l.name} ${Math.max(biggest.result.hg, biggest.result.ag)}-${Math.min(biggest.result.hg, biggest.result.ag)}.`)); }
  const upset = others.map((f) => { const R = f.result; if (R.hg === R.ag) return null; const wH = R.hg > R.ag; const w = W.clubs[wH ? f.home : f.away], l = W.clubs[wH ? f.away : f.home]; return { w, l, d: (l.rep || 0) - (w.rep || 0), s: `${Math.max(R.hg, R.ag)}-${Math.min(R.hg, R.ag)}` }; }).filter((x) => x && x.d >= 12).sort((a, b) => b.d - a.d)[0];
  if (upset && (!biggest || upset.w.id !== (biggest.result.hg > biggest.result.ag ? biggest.home : biggest.away))) lines.push(pick(rng, L([`Sürpriz sonuç: ${upset.w.name}, ${ek(upset.l.name, 'I')} ${upset.s} mağlup etti.`, `Haftanın sürprizi ${upset.w.name}: ${upset.l.name} karşısında ${upset.s} kazandılar.`], [`Shock result: ${upset.w.name} beat ${upset.l.name} ${upset.s}.`, `Surprise of the week: ${upset.w.name} won ${upset.s} against ${upset.l.name}.`])));
  // rival stars newly injured (top three of each league club, out two weeks or more)
  const seen = new Set(S.injSeen || []); const now = [];
  for (const r of comp.table) {
    if (r.clubId === cid) continue;
    const c = W.clubs[r.clubId]; if (!c) continue;
    const top = (c.squad || []).map((id) => W.players[id]).filter(Boolean).sort((a, b) => (b.ca || 0) - (a.ca || 0)).slice(0, 3);
    for (const p of top) if (injured(W, p) && daysBetween(W.date, p.inj.until) >= 14) { now.push(p.id); if (!seen.has(p.id)) lines.push(L(`${c.name} cephesinde ${p.name} sakatlandı; ${dm(p.inj.until)} civarına kadar yok.`, `${c.name} have lost ${p.name} to injury until around ${dm(p.inj.until)}.`)); }
  }
  S.injSeen = now;
  // managers who left clubs in our league this week (news written by jobs.js)
  const ids = new Set(comp.table.map((r) => r.clubId));
  for (let i = (W.news || []).length - 1, n = 0; i >= 0 && n < 400; i--, n++) {
    const x = W.news[i]; if (x.date < from) break;
    if (x.kind === 'jobVacancy' && (x.clubIds || []).some((id) => ids.has(id) && id !== cid)) lines.push(`${L('Teknik direktör değişikliği', 'Managerial change')}: ${x.title}.`.replace('..', '.'));
  }
  return send(W, ctx, { from: role('Analiz ekibi'), kind: 'league', subject: pick(rng, L([`${comp.name}: haftanın özeti`, `Ligde bu hafta (${me ? me.pos + '. sıra' : comp.name})`, `${comp.name} gündemi`], [`${dataName(comp.name)}: the week in review`, `This week in the league (${me ? ord(me.pos) : dataName(comp.name)})`, `${dataName(comp.name)} talking points`])), body: lines.join(' '), refs: { compId: comp.id }, link: '#/maclar/lig' });
}

// ------------------------------------------------------------------ transfer round-up (Saturday, only big deals)
export function transferRoundup(W, ctx, cid, S) {
  const from = addDays(W.date, -7);
  const log = (W.transfers && W.transfers.log) || [];
  const big = [];
  for (let i = log.length - 1; i >= 0; i--) { const x = log[i]; if (x.date < from) break; if ((x.fee || 0) >= 8e6 && x.kind !== 'loan') big.push(x); }
  if (!big.length) return null;
  big.sort((a, b) => b.fee - a.fee);
  const rng = rngFor(W, 'tr');
  const top = big.slice(0, 3).map((x) => `${x.name}: ${cname(W.clubs[x.from]) || L('serbest', 'free agent')} → ${cname(W.clubs[x.to])} (${fee(x.fee)})`);
  return send(W, ctx, { from: role('Basın birimi'), kind: 'league', subject: pick(rng, L([`Transfer gündemi: ${big[0].name}`, 'Haftanın büyük transferleri', `Dünyada haftanın transferi: ${big[0].name}`], [`Transfer news: ${big[0].name}`, 'The big transfers of the week', `Transfer of the week worldwide: ${big[0].name}`])),
    body: `${pick(rng, L(['Bu hafta piyasada öne çıkan transferler:', 'Haftanın en büyük transfer hareketleri:'], ['The standout deals on the market this week:', 'The biggest moves of the week:']))}\n${top.join('\n')}${big.length > 3 ? L(`\nBunlarla birlikte ${big.length - 3} büyük transfer daha gerçekleşti.`, `\n${big.length - 3} more big ${big.length - 3 > 1 ? 'deals were' : 'deal was'} completed as well.`) : ''}`,
    refs: { playerId: big[0].pid }, link: '#/transfer' });
}

// ------------------------------------------------------------------ transfer window digest (Mondays) + closing soon
const OPEN_ST = new Set(['pending', 'countered', 'agreed', 'outbid', 'terms', 'medical', 'waiting']);
const ST_TR = { pending: 'yanıt bekleniyor', countered: 'karşı teklif geldi', agreed: 'bedelde anlaşıldı', outbid: 'rakip kulüp daha yüksek teklif verdi', terms: 'sözleşme görüşmesi sürüyor', medical: 'sağlık kontrolünde', waiting: 'dönem açılınca resmileşecek' };
const ST_EN = { pending: 'awaiting a reply', countered: 'they came back with a counter', agreed: 'fee agreed', outbid: 'a rival club bid more', terms: 'contract talks under way', medical: 'at the medical', waiting: 'goes through when the window opens' };
export const CLOSING_DAYS = 3;
/** Monday digest during the user's transfer window, and a "closes in 3 days" stop. Returns the mail or null. */
export function windowDigest(W, ctx, cid, S) {
  const club = W.clubs[cid]; const w = windowOf(W, club.country); if (!w) return null;
  const left = daysBetween(W.date, w.closeDate);
  S.win = S.win || {};
  const key = `${w.closeDate}`;
  const closing = left === CLOSING_DAYS && S.win.closing !== key;
  // digests only while a week still fits before the closing note; never on the opening day (welcome mails) or deadline day
  const monday = dow(W.date) === 1 && left >= 7 && W.date !== w.openDate && S.win.digest !== W.date;
  if (!closing && !monday) return null;
  if (closing) S.win.closing = key; else S.win.digest = W.date;
  const from = addDays(W.date, -7);
  const lines = [];
  const summer = w.id === 'summer';
  lines.push(closing
    ? L(`${summer ? 'Yaz' : 'Ara'} transfer dönemi ${dm(w.closeDate)} gece yarısı kapanıyor. Son gün ekranında saat saat son dakika teklifleri yapabilirsiniz.`, `The ${summer ? 'summer' : 'winter'} window shuts at midnight on ${dm(w.closeDate)}. On deadline day you can follow it hour by hour and make late offers.`)
    : L(`${summer ? 'Yaz' : 'Ara'} transfer dönemi açık: kapanışa ${left} gün var (${dm(w.closeDate)}).`, `The ${summer ? 'summer' : 'winter'} window is open: ${left} days left (closes ${dm(w.closeDate)}).`));
  const fin = club.finance || {};
  const sq = (club.squad || []).length; const min = rulesFor(W, club.country).squadMin;
  lines.push(L(`Transfer bütçesi ${fee(fin.transferBudget || 0)}. Kadroda ${sq} oyuncu var${sq < min ? `; lig en az ${min} istiyor` : ''}.`, `Transfer budget ${fee(fin.transferBudget || 0)}. ${sq} players in the squad${sq < min ? `; the league requires at least ${min}` : ''}.`));
  const log = (W.transfers && W.transfers.log) || [];
  const ins = [], outs = [];
  for (let i = log.length - 1; i >= 0; i--) { const x = log[i]; if (x.date < from) break; if (x.to === cid) ins.push(x); else if (x.from === cid) outs.push(x); }
  const deal = (x, other) => `${x.name} (${cname(W.clubs[other]) || L('serbest', 'free agent')}${x.fee ? ', ' + fee(x.fee) : x.kind === 'loan' ? L(', kiralık', ', loan') : ''})`;
  if (ins.length) lines.push(L('Bu hafta gelenler: ', 'In this week: ') + ins.slice(0, 4).map((x) => deal(x, x.from)).join(', ') + '.');
  if (outs.length) lines.push(L('Bu hafta gidenler: ', 'Out this week: ') + outs.slice(0, 4).map((x) => deal(x, x.to)).join(', ') + '.');
  const offers = Object.values((W.transfers && W.transfers.offers) || {}).filter((o) => OPEN_ST.has(o.status));
  const mine = offers.filter((o) => o.to === cid && o.buyerUser);
  const bids = offers.filter((o) => o.from === cid && o.sellerUser && o.status === 'pending');
  const pn = (o) => (W.players[o.pid] ? W.players[o.pid].name : '?');
  if (mine.length) lines.push(L('Tekliflerimiz: ', 'Our offers: ') + mine.slice(0, 4).map((o) => `${pn(o)}, ${L(ST_TR, ST_EN)[o.status]}`).join('; ') + (mine.length > 4 ? L(` (+${mine.length - 4})`, ` (+${mine.length - 4})`) : '') + '.');
  if (bids.length) lines.push(L(`Oyuncularımıza ${bids.length} teklif yanıt bekliyor: `, `${bids.length} ${bids.length > 1 ? 'bids' : 'bid'} for our players ${bids.length > 1 ? 'are' : 'is'} waiting for an answer: `) + bids.slice(0, 3).map((o) => `${pn(o)} (${cname(W.clubs[o.to])}, ${fee(o.fee || 0)})`).join(', ') + '.');
  if (!ins.length && !outs.length && !mine.length && !bids.length) lines.push(L('Bu hafta kulübümüzde hareket yok.', 'No moves at our club this week.'));
  const comp = W.comps[club.compId]; const ids = new Set(comp && Array.isArray(comp.table) ? comp.table.map((r) => r.clubId) : []);
  const lg = [];
  for (let i = log.length - 1; i >= 0 && lg.length < 40; i--) { const x = log[i]; if (x.date < from) break; if (x.to !== cid && x.from !== cid && ids.has(x.to) && (x.fee || 0) > 0) lg.push(x); }
  lg.sort((a, b) => b.fee - a.fee);
  if (lg.length) lines.push(L('Ligde öne çıkan: ', 'Around the league: ') + lg.slice(0, 2).map((x) => `${x.name} → ${cname(W.clubs[x.to])} (${fee(x.fee)})`).join(', ') + '.');
  // stop: the closing note always; a digest only in a week without a match of ours (a match stops anyway)
  // (and the closing note does not stop on a match day: the match stop comes the same day)
  const fx = myFixtures(W, cid);
  const stop = closing ? !fx.some((f) => f.date === W.date) : !fx.some((f) => f.date >= addDays(W.date, -3) && f.date <= addDays(W.date, 6));
  return post(W, ctx, { stop, important: true, from: role('Sportif direktörlük'), kind: 'window',
    subject: closing ? L(`Transfer dönemi ${CLOSING_DAYS} gün sonra kapanıyor`, `The transfer window closes in ${CLOSING_DAYS} days`) : L(`Transfer dönemi: haftalık durum (${left} gün kaldı)`, `Transfer window: weekly update (${left} days left)`),
    body: lines.join('\n'), refs: {}, link: '#/transfer' });
}

/** The next day (within `span` days, after today) the window digest or closing note will stop Devam, or null (Devam preview). */
export function nextWindowStop(W, cid, span = 14) {
  const club = W.clubs[cid]; if (!club) return null;
  const fx = myFixtures(W, cid); const S = (W.career && W.career.brief && W.career.brief.win) || {};
  for (let i = 1; i <= span; i++) {
    const d = addDays(W.date, i); const w = windowOf(W, club.country, d); if (!w) continue;
    const left = daysBetween(d, w.closeDate);
    if (left === CLOSING_DAYS && S.closing !== w.closeDate && !fx.some((f) => f.date === d)) return { date: d, closing: true };
    if (dow(d) === 1 && left >= 7 && d !== w.openDate && !fx.some((f) => f.date >= addDays(d, -3) && f.date <= addDays(d, 6))) return { date: d, closing: false };
  }
  return null;
}

// ------------------------------------------------------------------ off-season (after our last match, before 30 June)
// One stopping mail on each Monday between our last match of the season and the 23 June contract notice: the board's
// end-of-season meeting, the contract-renewal window, the staff review. A step with nothing to say is skipped.
export const OFF_STEPS = ['board', 'contracts', 'staff'];
const ROLE_N_EN = { assistant: 'assistant manager', coach: 'coach', gkcoach: 'goalkeeping coach', setpiece: 'set-piece coach', fitness: 'fitness coach', physio: 'physio', scout: 'scout', analyst: 'performance analyst', dof: 'director of football', youthcoach: 'head of youth development' };
const roleN = (r) => L((ROLES[r]?.n || r).toLocaleLowerCase('tr'), ROLE_N_EN[r] || r);
/** Is d (default today) an off-season Monday for the user's club: season's fixtures all played, the last one before d. */
function offMonday(W, cid, d) {
  if (dow(d) !== 1) return false;
  const md = d.slice(5); if (md < '05-01' || md > '06-20') return false;
  const fx = myFixtures(W, cid); let last = null;
  for (const f of fx) { if (f.season !== W.season) continue; if (!f.result) return false; if (!last || f.date > last) last = f.date; }
  return !!last && last < d;
}
const endOf = (W) => `${W.date.slice(0, 4)}-06-30`;
function renewalLists(W, club) {
  const end = endOf(W); const next = `${+end.slice(0, 4) + 1}-06-30`; const lvl = teamLevel(W, club.id);
  const ps = (club.squad || []).map((id) => W.players[id]).filter((p) => p && p.con && !p.preContract);
  const byCa = (a, b) => caOf(b) - caOf(a);
  return { now: ps.filter((p) => p.con.until <= end).sort(byCa), soon: ps.filter((p) => p.con.until > end && p.con.until <= next && caOf(p) >= lvl - 10).sort(byCa) };
}
function offStep(W, cid, done) {
  const club = W.clubs[cid];
  for (const k of OFF_STEPS) {
    if (done.includes(k)) continue;
    if (k === 'contracts') { const r = renewalLists(W, club); if (!r.now.length && !r.soon.length) continue; }
    if (k === 'staff' && !(club.staffIds || []).some((id) => W.people[id] && ROLES[W.people[id].role])) continue;
    return k;
  }
  return null;
}
export function offSeason(W, ctx, cid, S) {
  if (!offMonday(W, cid, W.date)) return null;
  if (!S.off || S.off.season !== W.season) S.off = { season: W.season, done: [] };
  if (S.off.on === W.date) return null;
  const k = offStep(W, cid, S.off.done); if (!k) return null;
  S.off.done.push(k); S.off.on = W.date;
  const club = W.clubs[cid]; const lines = [];
  if (k === 'board') {
    const b = club.board || {}; const e = b.expectation; const row = tableRow(W, club.compId, cid); const comp = W.comps[club.compId];
    if (row && comp) lines.push(L(`Yönetim kurulu sezonu değerlendirdi: ${ek(comp.name, 'ı')} ${row.pos}. sırada tamamladık (${row.pts} puan).`, `The board met to look back on the season. We finished ${ord(row.pos)} in the ${dataName(comp.name)} (${pts(row.pts)}).`));
    if (e && row) { const met = row.pos <= e.pos; lines.push(met ? L(`Sezon başındaki hedef: ${(e.text || EXPECT_TR[e.k] || '').toLocaleLowerCase('tr')} (${e.pos}. sıra veya daha iyisi). Hedefe ulaştık.`, `The target at the start was ${EXPECT_EN[e.k] || 'a good season'} (${ord(e.pos)} or better): we met it.`)
      : L(`Sezon başındaki hedef: ${(e.text || EXPECT_TR[e.k] || '').toLocaleLowerCase('tr')} (${e.pos}. sıra veya daha iyisi). Hedefin ${row.pos - e.pos} sıra gerisinde kaldık.`, `The target at the start was ${EXPECT_EN[e.k] || 'a good season'} (${ord(e.pos)} or better): we fell ${row.pos - e.pos} ${row.pos - e.pos === 1 ? 'place' : 'places'} short.`)); }
    const conf = Math.round(b.confidence ?? 60); const thr = threshold(W, club);
    lines.push(conf >= thr + 35 ? L(`Yönetimin size güveni çok yüksek (${pct(conf)}).`, `The board's confidence in you is very high (${pct(conf)}).`) : conf >= thr + 15 ? L(`Yönetim çalışmalarınızdan memnun (güven ${pct(conf)}).`, `The board is pleased with your work (confidence ${pct(conf)}).`)
      : L(`Yönetim tedirgin (güven ${pct(conf)}); yeni sezonda iyi bir başlangıç bekleniyor.`, `The board is uneasy (confidence ${pct(conf)}) and expects a good start next season.`));
    const ours = (club.squad || []).map((id) => W.players[id]).filter(Boolean).map((p) => ({ p, st: seasonStats(W, p) })).filter((x) => x.st && x.st.apps);
    const sc = ours.slice().sort((a, b) => (b.st.g || 0) - (a.st.g || 0))[0];
    const rt = ours.filter((x) => (x.st.rN || 0) >= 10).sort((a, b) => b.st.rSum / b.st.rN - a.st.rSum / a.st.rN)[0];
    if (sc && sc.st.g) lines.push(L(`Golcümüz ${sc.p.name} (${sc.st.g} gol)`, `Top scorer: ${sc.p.name} (${sc.st.g} ${sc.st.g === 1 ? 'goal' : 'goals'})`) + (rt ? L(`, sezonun en istikrarlısı ${rt.p.name} (ortalama ${dec(rt.st.rSum / rt.st.rN / 10)}).`, `; most consistent: ${rt.p.name} (average ${dec(rt.st.rSum / rt.st.rN / 10)}).`) : '.'));
    lines.push(L('Resmi sezon değerlendirmesi 30 Haziran\'da, yeni sezonun hedefi ve bütçesi 1 Temmuz\'da açıklanacak.', 'The official season review comes on 30 June; next season\'s target and budget are set on 1 July.'));
    return post(W, ctx, { stop: true, important: true, from: L('Yönetim kurulu', 'The board'), kind: 'board', subject: L('Sezon sonu yönetim toplantısı', 'End-of-season board meeting'), body: lines.join('\n\n'), refs: { clubId: cid }, link: '#/kulup' });
  }
  if (k === 'contracts') {
    const r = renewalLists(W, club); const list = (a) => a.slice(0, 6).map((p) => `${p.name} (${ageOf(W, p)})`).join(', ') + (a.length > 6 ? L(` ve ${a.length - 6} oyuncu daha`, ` and ${a.length - 6} more`) : '');
    lines.push(L('Yeni sezon öncesi sözleşme uzatmaları için en uygun zaman bu haftalar.', 'These weeks are the best time to extend contracts before the new season.'));
    if (r.now.length) lines.push(L(`30 Haziran'da sözleşmesi bitecek ${r.now.length} oyuncu: ${list(r.now)}. İmzalamayanlar serbest kalır.`, `${r.now.length} ${r.now.length === 1 ? 'player is' : 'players are'} out of contract on 30 June: ${list(r.now)}. Anyone who does not sign leaves on a free.`));
    if (r.soon.length) lines.push(L(`Bir yıl sonra bitecek önemli sözleşmeler: ${list(r.soon)}. Şimdi uzatmak, gelecek yaz bedelsiz gitmelerini önler.`, `Key contracts ending in a year: ${list(r.soon)}. Extending now stops them leaving for nothing next summer.`));
    lines.push(L('Kadro ekranının Sözleşme görünümünden görüşme açabilirsiniz.', 'You can open talks from the Contract view of the Squad screen.'));
    return post(W, ctx, { stop: true, important: true, from: role('Sportif direktörlük'), kind: 'contractExpiry', subject: L('Sözleşme yenileme dönemi', 'Contract renewal window'), body: lines.join('\n\n'),
      refs: { playerIds: r.now.concat(r.soon).slice(0, 12).map((p) => p.id) }, link: '#/kadro?v=contract' });
  }
  // staff review
  const st = (club.staffIds || []).map((id) => W.people[id]).filter((s) => s && ROLES[s.role]).map((s) => ({ s, q: quality(s) })).sort((a, b) => b.q - a.q);
  const star = (q) => `${stars(q)}★`;
  lines.push(L(`Sezonu ${st.length} kişilik teknik ekiple tamamladık.`, `We finished the season with ${st.length} ${st.length === 1 ? 'member' : 'members'} of staff.`));
  lines.push(L(`En güçlü isimler: ${st.slice(0, 3).map((x) => `${x.s.name} (${roleN(x.s.role)}, ${star(x.q)})`).join(', ')}.`, `Strongest: ${st.slice(0, 3).map((x) => `${x.s.name} (${roleN(x.s.role)}, ${star(x.q)})`).join(', ')}.`));
  const weak = st.filter((x) => x.q < 9).slice(-3).reverse();
  if (weak.length) lines.push(L(`Geliştirilebilecek görevler: ${weak.map((x) => `${roleN(x.s.role)} ${x.s.name} (${star(x.q)})`).join(', ')}.`, `Roles that could be upgraded: ${weak.map((x) => `${roleN(x.s.role)} ${x.s.name} (${star(x.q)})`).join(', ')}.`));
  const have = new Set(st.map((x) => x.s.role)); const miss = ['assistant', 'fitness', 'physio', 'scout', 'gkcoach', 'youthcoach'].filter((r) => !have.has(r));
  if (miss.length) lines.push(L(`Boş görevler: ${miss.map(roleN).join(', ')}.`, `Vacant roles: ${miss.map(roleN).join(', ')}.`));
  const end = endOf(W); const go = st.filter((x) => x.s.contract && x.s.contract.until <= end && !x.s.contract.autoRenew);
  const gl = go.slice(0, 6).map((x) => `${x.s.name} (${roleN(x.s.role)})`).join(', ') + (go.length > 6 ? L(` ve ${go.length - 6} kişi daha`, ` and ${go.length - 6} more`) : '');
  if (go.length) lines.push(L(`30 Haziran'da sözleşmesi biten ${go.length} kişi: ${gl}. Uzatılmazlarsa ayrılacaklar.`, `${go.length} out of contract on 30 June: ${gl}. They leave unless renewed.`));
  lines.push(L('Teknik ekip ekranından sözleşme uzatabilir ya da yeni isimlerle görüşebilirsiniz.', 'From the Staff screen you can renew contracts or approach new people.'));
  return post(W, ctx, { stop: true, important: true, from: role('Sportif direktörlük'), kind: 'staff', subject: L('Sezon arası teknik ekip değerlendirmesi', 'Off-season staff review'), body: lines.join('\n\n'), refs: { personIds: st.map((x) => x.s.id) }, link: '#/ekip' });
}
/** The next off-season stop within `span` days (Devam preview), or null. */
export function nextOffStop(W, cid, span = 21) {
  const club = W.clubs[cid]; if (!club) return null;
  const S = (W.career && W.career.brief && W.career.brief.off) || null;
  const done = S && S.season === W.season ? S.done.slice() : [];
  for (let i = 1; i <= span; i++) {
    const d = addDays(W.date, i); if (!offMonday(W, cid, d)) continue;
    const k = offStep(W, cid, done); if (k) return { date: d, step: k };
    return null;
  }
  return null;
}

// ------------------------------------------------------------------ player of the month (1st)
export function playerOfMonth(W, ctx, cid, S) {
  const comp = W.comps[W.clubs[cid].compId]; if (!comp || comp.kind !== 'league' || !Array.isArray(comp.table)) return null;
  const snap = {}; const prev = S.potm && S.potm.season === W.season && S.potm.comp === comp.id ? S.potm.s : null;
  let best = null;
  for (const r of comp.table) {
    const c = W.clubs[r.clubId]; if (!c) continue;
    for (const id of c.squad || []) {
      const p = W.players[id]; const st = p && seasonStats(W, p); if (!st || !st.apps) continue;
      snap[id] = [st.rSum || 0, st.rN || 0, st.g || 0, st.a || 0];
      if (!prev) continue;
      const o = prev[id] || [0, 0, 0, 0]; const n = snap[id][1] - o[1]; if (n < 2) continue;
      const avg = (snap[id][0] - o[0]) / n; const g = snap[id][2] - o[2], a = snap[id][3] - o[3];
      const sc = avg / 10 + g * 0.35 + a * 0.2 + Math.min(n, 5) * 0.05;
      if (!best || sc > best.sc) best = { p, c, avg, g, a, n, sc };
    }
  }
  S.potm = { season: W.season, comp: comp.id, s: snap };
  if (!best) return null;
  const mon = monthName((+W.date.slice(5, 7) + 10) % 12);
  const rng = rngFor(W, 'po'); const ours = best.c.id === cid;
  const pa = { mi: (+W.date.slice(5, 7) + 10) % 12, p: best.p.name, c: best.c.name, cn: comp.name, n: best.n, g: best.g, a: best.a, v: best.avg };
  if (!CAP) try { news(W, ctx, { kind: 'award', ...potmNews(pa), tx: textTx('potm', pa), clubIds: [best.c.id], playerIds: [best.p.id], importance: ours ? 2 : 1 }); } catch { /* news is optional */ }
  return send(W, ctx, { from: role('Basın birimi'), kind: 'league', subject: ours ? L(`Ayın oyuncusu bizden: ${best.p.name}`, `Player of the Month is ours: ${best.p.name}`) : L(`${comp.name}: ${mon} ayının oyuncusu`, `${dataName(comp.name)}: Player of the Month for ${mon}`),
    body: `${ours ? pick(rng, L(['Tebrikler hocam! ', 'Güzel haber: '], ['Congratulations, boss! ', 'Good news: '])) : ''}${L(`${comp.name} ${mon.toLocaleLowerCase('tr')} ayının oyuncusu ${best.c.name} forması giyen ${best.p.name} seçildi. ${best.n} maçta ${best.g} gol ve ${best.a} asist üretti, maç ortalaması ${dec(best.avg / 10)}.`, `${best.p.name} of ${best.c.name} has been named the ${dataName(comp.name)} Player of the Month for ${mon}. He produced ${best.g} goals and ${best.a} assists in ${best.n} games, with an average rating of ${dec(best.avg / 10)}.`)}${ours ? '' : pick(rng, L([' Bu oyuncuyu gözlem listemize almayı düşünebiliriz.', ' Bir sonraki karşılaşmamızda ona karşı önlem almamız gerekecek.', ''], [' We could consider adding him to our scouting list.', ' We will need a plan for him the next time we meet.', '']))}`,
    refs: { playerId: best.p.id, clubId: best.c.id } });
}

// ------------------------------------------------------------------ youth report (15th)
export function youthReport(W, ctx, cid, S) {
  const club = W.clubs[cid]; const ys = (club.youthSquad || []).map((id) => W.players[id]).filter(Boolean);
  if (ys.length < 3) return null;
  const rng = rngFor(W, 'yo');
  const top = ys.slice().sort((a, b) => (b.pa || 0) - (a.pa || 0)).slice(0, 3);
  const firstMed = (club.squad || []).map((id) => W.players[id]?.ca || 0).sort((a, b) => a - b);
  const med = firstMed[Math.floor(firstMed.length / 2)] || 120;
  const P = W.career.prog; let grow = null;
  if (P && P.pl) for (const p of ys) { const ca = P.pl[p.id]?.ca || []; if (ca.length >= 4) { const d = ca[ca.length - 1] - ca[Math.max(0, ca.length - 5)]; if (d >= 1 && (!grow || d > grow.d)) grow = { p, d }; } }
  const ready = ys.filter((p) => (p.ca || 0) >= med - 8).sort((a, b) => (b.ca || 0) - (a.ca || 0))[0];
  const tag = (p) => `${p.name} (${ageOf(W, p)}, ${posName(p)})`;
  const lines = [pick(rng, L([`Altyapıda ${ys.length} oyuncuyla çalışıyoruz.`, `Aylık altyapı raporu: grupta ${ys.length} oyuncu var.`], [`We are working with ${ys.length} players in the academy.`, `Monthly academy report: there are ${ys.length} players in the group.`])),
    L(`En yüksek potansiyelli isimlerimiz: ${top.map(tag).join(', ')}.`, `Our highest-potential prospects: ${top.map(tag).join(', ')}.`)];
  if (grow) lines.push(L(`Bu ay en çok gelişen ${grow.p.name} oldu.`, `The most improved this month was ${grow.p.name}.`));
  if (ready) lines.push(pick(rng, L([`${ready.name} A takım seviyesine yaklaştı; antrenmanlarda A takımla çalıştırmayı düşünebilirsiniz.`, `Bence ${ready.name} A takımda şans bulmaya hazır.`], [`${ready.name} is close to first-team level; you could have him train with the first team.`, `I think ${ready.name} is ready for a chance in the first team.`])));
  else lines.push(L('Şu an A takıma hazır bir oyuncumuz yok; sabırla çalışmaya devam ediyoruz.', 'Nobody is ready for the first team yet; we keep working patiently.'));
  return send(W, ctx, { from: sender(W, cid, ['youthcoach'], 'Altyapı sorumlusu'), kind: 'youth', subject: pick(rng, L(['Aylık altyapı raporu', 'Altyapıdan haberler', `Altyapı: ${top[0].name} öne çıkıyor`], ['Monthly academy report', 'News from the academy', `Academy: ${top[0].name} stands out`])), body: lines.join(' '), refs: { playerId: (ready || top[0]).id } });
}

// ------------------------------------------------------------------ supporters' mood
export function fansNote(W, ctx, cid, S) {
  const club = W.clubs[cid]; const mood = club.fans && club.fans.mood; if (mood == null) return null;
  const last = S.last.fans;
  if (last && daysBetween(last.d, W.date) < 13) return null;
  const moved = last ? mood - last.m : 0;
  if (last && Math.abs(moved) < 4 && daysBetween(last.d, W.date) < 27) return null;
  S.last.fans = { d: W.date, m: Math.round(mood) };
  const rng = rngFor(W, 'fn');
  const form = (club.board && club.board.form) || '';
  const lvl = mood >= 75 ? L([`Tribünler coşkulu; taraftarlar takımla gurur duyuyor.`, `Taraftarın havası çok iyi, maç günü bilet talebi yüksek.`], ['The stands are buzzing; the supporters are proud of the team.', 'The mood among the fans is excellent and matchday ticket demand is high.'])
    : mood >= 55 ? L([`Taraftar genel olarak memnun ama beklentiler yüksek.`, `Tribünlerin havası olumlu; istikrar bekleniyor.`], ['The fans are broadly happy, but expectations are high.', 'The mood in the stands is positive; they want consistency.'])
      : mood >= 40 ? L([`Taraftarlar arasında huzursuzluk başladı.`, `Sosyal medyada eleştiriler artıyor; taraftar sonuç bekliyor.`], ['Unrest is growing among the supporters.', 'Criticism is growing on social media; the fans want results.'])
        : L([`Tribünler öfkeli; son maçta yönetim aleyhine tezahüratlar oldu.`, `Taraftar desteği çok düştü; durum yönetimi de rahatsız ediyor.`], ['The stands are angry; there were chants against the board at the last game.', 'Support from the fans has collapsed, and the board is uneasy about it.']);
  const tail = moved >= 4 ? L(' Son haftalarda hava belirgin şekilde iyileşti.', ' The mood has clearly improved in recent weeks.') : moved <= -4 ? L(' Son haftalarda hava belirgin şekilde kötüleşti.', ' The mood has clearly soured in recent weeks.') : '';
  const fmEn = (x) => ({ G: 'W', B: 'D', M: 'L' })[x] || x;
  const fm = form.length ? L(` Son maçlar: ${form.slice(-5).split('').join('-')}.`, ` Recent results: ${form.slice(-5).split('').map(fmEn).join('-')}.`) : '';
  return send(W, ctx, { from: role('Taraftar dernekleri'), kind: 'fans', subject: pick(rng, L(['Tribünlerden ses var', 'Taraftarın nabzı', 'Taraftar temsilcilerinden not'], ['Word from the stands', 'The pulse of the fans', "A note from the supporters' representatives"])), body: `${pick(rng, lvl)}${tail}${fm} ${L('Taraftar memnuniyeti şu an', 'Fan satisfaction is currently')} ${pct(Math.round(mood))}.`, refs: { clubId: cid } });
}

// ------------------------------------------------------------------ inbox pruning
/** Keep W.inbox bounded: drop the oldest read, unimportant mails (never open offers or due items). */
export function prune(W, cap = INBOX_CAP) {
  const box = W.inbox; if (!Array.isArray(box) || box.length <= cap) return 0;
  const open = (m) => { const oid = m.refs && m.refs.offerId; const o = oid != null && W.transfers && W.transfers.offers && W.transfers.offers[oid]; return !!(o && ['pending', 'countered', 'open', 'accepted'].includes(o.status)); };
  let over = box.length - cap; let removed = 0;
  W.inbox = box.filter((m) => { if (over > 0 && m.read && !m.important && !open(m)) { over--; removed++; return false; } return true; });
  // a player who never opens the inbox: beyond cap + 120, the oldest unimportant mail goes even if unread
  if (W.inbox.length > cap + 120) { const n = W.inbox.length - (cap + 120); let k = 0; W.inbox = W.inbox.filter((m) => !(!m.important && !open(m) && k < n && ++k)); removed += k; }
  return removed;
}

/** Player of the Month news in the current language (kept as its parts: text.js relang). */
function potmNews(a) {
  const mon = monthName(a.mi);
  return { title: L(`${mon} ayının oyuncusu ${a.p}`, `${mon} Player of the Month: ${a.p}`),
    body: L(`${a.cn} ${mon.toLocaleLowerCase('tr')} ayının oyuncusu ${a.c} forması giyen ${a.p} oldu: ${a.n} maçta ${a.g} gol, ${a.a} asist, ortalama ${dec(a.v / 10)}.`, `${a.p} of ${a.c} is the ${dataName(a.cn)} Player of the Month for ${mon}: ${a.g} goals and ${a.a} assists in ${a.n} games, average rating ${dec(a.v / 10)}.`) };
}
regText('potm', potmNews);

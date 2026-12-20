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
// None of them stop "Devam" (stop:false). Text is picked from several Turkish templates with a rng seeded per
// save/date/kind, so the career's own random stream is not consumed. State: W.career.brief (small). The inbox is
// pruned on Mondays (read, unimportant, oldest first) so saves stay bounded.
import { mail, news } from './events.js';
import { ek } from './text.js';
import { addDays, dow, day, daysBetween, ageOf, makeRng, hash } from './util.js';
import { trainingForm } from './reports.js';
import { MONTHS_TR } from '../core/time.js';
import { predictOpponent } from '../game/tactics.js';

export const INBOX_CAP = 260;
const POS_TR = { GK: 'kaleci', DL: 'sol bek', DC: 'stoper', DR: 'sağ bek', WBL: 'sol kanat bek', WBR: 'sağ kanat bek', DM: 'ön libero', ML: 'sol orta saha', MC: 'orta saha', MR: 'sağ orta saha', AML: 'sol kanat', AMC: 'on numara', AMR: 'sağ kanat', ST: 'santrfor' };
const STYLE_TR = { possession: 'topa sahip olmayı seven', pressing: 'önde baskı yapan', counter: 'kontra ataklarla oynayan', wing: 'kanatları çok kullanan', balanced: 'dengeli oynayan', defensive: 'savunmaya ağırlık veren' };
const dec = (x) => (Math.round(x * 10) / 10).toFixed(1).replace('.', ',');
const dm = (d) => `${+d.slice(8, 10)} ${MONTHS_TR[+d.slice(5, 7) - 1]}`;
const fee = (v) => (v >= 1e6 ? `€${(v / 1e6).toFixed(1).replace('.', ',').replace(',0', '')}M` : `€${Math.round(v / 1e3)} bin`);
const injured = (W, p) => !!(p && p.inj && p.inj.until && p.inj.until > W.date);
const nm = (p) => (p ? p.name : '');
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
  for (const r of roles) for (const id of W.clubs[cid].staffIds || []) { const s = W.people[id]; if (s && s.role === r) return `${s.name} (${fallback.toLocaleLowerCase('tr')})`; }
  return fallback;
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
const letter = (f, cid) => { const [a, b] = goalsFor(f, cid); return a > b ? 'G' : a === b ? 'B' : 'M'; };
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
  add(safe(() => postMatch(W, ctx, cid, S)));
  add(safe(() => preview(W, ctx, cid, S)));
  if (wd === 2) add(safe(() => leagueRoundup(W, ctx, cid, S)));
  if (wd === 3) add(safe(() => improver(W, ctx, cid, S)));
  if (wd === 4) add(safe(() => standout(W, ctx, cid, S)));
  if (wd === 5) add(safe(() => medical(W, ctx, cid, S)));
  if (wd === 6) add(safe(() => concern(W, ctx, cid, S)));
  if (wd === 6) add(safe(() => transferRoundup(W, ctx, cid, S)));
  if (dd === 1) add(safe(() => playerOfMonth(W, ctx, cid, S)));
  if (dd === 15) add(safe(() => youthReport(W, ctx, cid, S)));
  if (wd === 3) add(safe(() => fansNote(W, ctx, cid, S)));
  if (wd === 1) prune(W);
  return out;
}
function safe(fn) { try { return fn(); } catch (e) { if (globalThis.process?.env?.MJ_DEBUG) console.error('[briefing]', e); return null; } }
const send = (W, ctx, m) => mail(W, ctx, Object.assign({ stop: false }, m));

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
  const subj = { w: [`${cname(opp)} galibiyeti üzerine`, `Maç sonrası: ${cname(opp)} ${sc}`, `${ek(sc, 'LIK')} zaferin ardından`], d: [`${cname(opp)} beraberliği üzerine`, `Maç sonrası: ${cname(opp)} ${sc}`, `${cname(opp)} maçından notlar`], l: [`${cname(opp)} yenilgisi üzerine`, `Maç sonrası: ${cname(opp)} ${sc}`, `${cname(opp)} maçından çıkarmamız gerekenler`] }[res];
  const big = Math.abs(gf - ga) >= 3;
  const st = R.stats || {}; const us = st[side] || {}, th = st[home ? 'a' : 'h'] || {};
  const xgGood = us.xg != null && th.xg != null ? us.xg - th.xg : 0;
  const open = {
    w: big ? [`Hocam, dünkü ${sc} tam bir gövde gösterisiydi.`, `${ek(opp.name, 'A')} karşı ${sc}, sezonun en net galibiyetlerinden biri oldu.`]
      : xgGood < -0.4 ? [`Hocam, dün ${ek(opp.name, 'I')} ${sc} yendik ama açık konuşayım, oyun olarak hak ettiğimizden fazlasını aldık.`, `Üç puan önemli; yine de ${opp.name} karşısında pozisyon olarak geride kaldık.`]
        : [`Hocam, ${opp.name} karşısında aldığımız ${ek(sc, 'LIK')} galibiyet planın işlediğini gösterdi.`, `Dünkü ${sc}, oyuncuların söylediklerimizi sahaya iyi yansıttığı bir maçtı.`, `${opp.name} maçı istediğimiz gibi geçti: ${sc}.`],
    d: xgGood > 0.4 ? [`${opp.name} karşısında ${sc} kaldı ama pozisyon olarak öndeydik; iki puan bıraktık.`, `Hocam, ${sc} bizim için kayıp gibi; oyunun büyük bölümünde daha tehlikeliydik.`]
      : xgGood < -0.4 ? [`${opp.name} karşısında ${sc} ile bir puanı kurtardık; oyun olarak zorlandık.`, `Dürüst olmak gerekirse ${sc} bizim için iyi bir sonuç; rakip daha çok pozisyon buldu.`]
        : [`${opp.name} ile ${sc} berabere kaldık; dengeli bir maçtı.`, `Dünkü ${sc} iki takımın da birbirini çözmekte zorlandığı bir maçtı.`],
    l: big && xgGood <= 0.4 ? [`Hocam, ${opp.name} karşısındaki ${sc} hepimizi üzdü; savunma arkasında çok boşluk verdik.`, `${ek(sc, 'LIK')} yenilgiyi uzun süre konuşmamız gerekecek.`]
      : xgGood > 0.4 ? [`${opp.name} karşısında ${sc} kaybettik ama oyun olarak geride değildik; bitiricilikte eksik kaldık.`, `Sonuç ${sc} ama pozisyon üretiminde rakipten iyiydik; şanssız bir akşamdı.`]
        : [`${opp.name} karşısında ${sc} kaybettik; rakip bugün bizden iyiydi.`, `Dünkü ${ek(sc, 'LIK')} yenilgide orta sahada üstünlüğü kaptırdık.`],
  }[res];
  const lines = [pick(rng, open)];
  const ev = Array.isArray(R.ev) ? R.ev : [];
  const goals = ev.filter((e) => e.t === 'g' && e.side === side && W.players[e.p]);
  if (goals.length) {
    const by = {}; for (const g of goals) by[g.p] = (by[g.p] || 0) + 1;
    const txt = Object.entries(by).map(([p, n]) => `${W.players[p].name}${n > 1 ? ` (${n})` : ''}`).join(', ');
    lines.push(goals.length === 1 ? `Golümüz ${ek(W.players[goals[0].p].name, 'DAN')} geldi.` : `Gollerimizi ${txt} attı.`);
  }
  const rat = R.ratings || {}; const lu = (R.lineups && R.lineups[side]) || [];
  const mine = lu.map((id) => ({ p: W.players[id], r: rat[id] })).filter((x) => x.p && x.r != null).sort((a, b) => b.r - a.r);
  let best = null;
  if (mine.length >= 3) {
    best = mine[0]; const worst = mine[mine.length - 1];
    lines.push(pick(rng, [`Bizim tarafta en iyisi ${best.p.name} oldu (${dec(best.r / 10)}).`, `${best.p.name} ${dec(best.r / 10)} puanla takımın en iyisiydi.`, `Öne çıkan isim ${best.p.name}: ${dec(best.r / 10)}.`]));
    if (worst.r <= 62) lines.push(pick(rng, [`${worst.p.name} ise ${dec(worst.r / 10)} ile beklentinin altında kaldı.`, `${ek(worst.p.name, 'IN')} gecesi iyi geçmedi (${dec(worst.r / 10)}); kendisiyle konuşabiliriz.`]));
  }
  if (us.poss != null) lines.push(`Topa sahip olma %${us.poss}, şut ${us.shots ?? '-'}-${th.shots ?? '-'}, isabetli şut ${us.sot ?? '-'}-${th.sot ?? '-'}${us.xg != null ? `, beklenen gol ${dec(us.xg)}-${dec(th.xg)}` : ''}.`);
  const inj = ev.filter((e) => e.t === 'inj' && e.side === side && W.players[e.p]).map((e) => W.players[e.p]);
  if (inj.length) lines.push(`${inj.map(nm).join(', ')} maçta sakatlandı; sağlık ekibi ${inj.length > 1 ? 'durumlarını' : 'durumunu'} inceliyor.`);
  const reds = ev.filter((e) => e.t === 'rc' && e.side === side && W.players[e.p]);
  if (reds.length) lines.push(`${W.players[reds[0].p].name} kırmızı kart gördü; ceza alması bekleniyor.`);
  const next = myFixtures(W, cid).find((x) => x.date >= W.date && !x.result);
  if (next) { const o2 = W.clubs[next.home === cid ? next.away : next.home]; lines.push(pick(rng, [`Şimdi ${dm(next.date)} tarihindeki ${o2.name} maçına odaklanıyoruz.`, `Sıradaki rakip ${o2.name} (${dm(next.date)}, ${next.home === cid ? 'iç saha' : 'deplasman'}).`])); }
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
  lines.push(pick(rng, [`${dm(f.date)} günü ${home ? 'kendi sahamızda' : 'deplasmanda'} ${ek(opp.name, 'LA')} karşılaşıyoruz${comp ? ` (${comp.name})` : ''}.`,
    `${comp ? comp.name + ': ' : ''}${opp.name} maçı ${dm(f.date)} tarihinde, ${home ? 'iç sahada' : 'deplasmanda'}.`]));
  const row = tableRow(W, opp.compId, oid);
  if (row && row.p > 0) lines.push(`Ligde ${row.pos}. sıradalar, ${row.p} maçta ${row.pts} puanları var (atılan ${row.gf}, yenen ${row.ga}).`);
  const last = clubResults(W, oid, 5);
  if (last.length >= 2) {
    const form = last.map((x) => letter(x, oid)).join('');
    const w = [...form].filter((c) => c === 'G').length;
    lines.push(`Son ${last.length} maçtaki formları ${form.split('').join('-')}${w >= 4 ? '; çok iyi bir dönemdeler' : w === 0 ? '; kazanmakta zorlanıyorlar' : ''}.`);
  }
  const sq = (opp.squad || []).map((id) => W.players[id]).filter(Boolean);
  const scorer = sq.map((p) => ({ p, g: seasonStats(W, p)?.g || 0 })).sort((a, b) => b.g - a.g)[0];
  if (scorer && scorer.g >= 2) lines.push(`En golcüleri ${scorer.p.name} (${scorer.g} gol).`);
  const fit = sq.filter((p) => !injured(W, p) && !(p.ban && p.ban.n > 0));
  const danger = fit.slice().sort((a, b) => (b.ca || 0) - (a.ca || 0))[0];
  if (danger && (!scorer || danger.id !== scorer.p.id || scorer.g < 2)) lines.push(pick(rng, [`En tehlikeli isimleri ${POS_TR[danger.pos?.[0]] || 'oyuncu'} ${danger.name}; ona alan bırakmamalıyız.`, `${ek(danger.name, 'A')} dikkat: ${POS_TR[danger.pos?.[0]] || 'oyuncu'} olarak oyunlarının merkezinde.`]));
  else if (danger && scorer && danger.id === scorer.p.id) lines.push(`${scorer.p.name} hem golcüleri hem de en etkili oyuncuları; özel önlem almalıyız.`);
  const out = sq.filter((p) => injured(W, p)).sort((a, b) => (b.ca || 0) - (a.ca || 0)).slice(0, 2);
  if (out.length) lines.push(`${out.map(nm).join(' ve ')} sakat; ${out.length > 1 ? 'bu maçta oynamaları' : 'bu maçta oynaması'} beklenmiyor.`);
  let shape = null; try { shape = predictOpponent(W, f, oid); } catch { shape = null; }
  const mgr = W.people[opp.managerId];
  if (shape) lines.push(`${mgr ? `${ek(mgr.name, 'IN')} takımı` : 'Rakip'} ${STYLE_TR[shape.style] || 'dengeli oynayan'} bir ekip; büyük olasılıkla ${shape.formation} dizilişiyle çıkacaklar.`);
  const myRow = tableRow(W, W.clubs[cid].compId, cid);
  if (row && myRow && row.p > 0) lines.push(row.pos < myRow.pos ? pick(rng, ['Kağıt üstünde favori onlar; disiplinli bir savunma ve hızlı geçişler önemli olacak.', 'Bizden üst sıradalar; sabırlı oynayıp hatalarını beklemeliyiz.']) : pick(rng, ['Kağıt üstünde favoriyiz; topu erken kazanırsak oyunu domine edebiliriz.', 'Bizden aşağıdalar ama kapanıp kontra arayacaklar; sabırlı olmalıyız.']));
  return send(W, ctx, { from: sender(W, cid, ['analyst', 'scout'], 'Analiz ekibi'), kind: 'preview', subject: pick(rng, [`Rakip analizi: ${opp.name}`, `${cname(opp)} maçı öncesi rapor`, `Sıradaki rakip: ${opp.name}`]),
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
  const why = (p.hid?.prof ?? 10) >= 15 ? 'Profesyonelliği örnek; antrenmana herkesten önce geliyor.' : (p.morale ?? 60) >= 75 ? 'Morali çok yüksek, bu sahaya da yansıyor.' : age <= 21 ? 'Genç olmasına rağmen tempoyu hiç düşürmüyor.' : 'Çalışma temposu takımın geri kalanını da çekiyor.';
  const body = pick(rng, [
    `Hocam, bu hafta antrenmanda ${p.name} gerçekten parladı (antrenman formu ${dec(x.r)}). ${why} Maç kadrosunda düşünmeye değer.`,
    `${p.name} son günlerde antrenmanların en iyisi; formu ${dec(x.r)}. ${why}`,
    `Antrenmandan kısa bir not: ${p.name} (${age} yaş, ${POS_TR[p.pos?.[0]] || 'oyuncu'}) ${dec(x.r)} formla çalışmaların öne çıkan ismi. ${why}`,
  ]);
  return send(W, ctx, { from: sender(W, cid, ['coach', 'assistant'], 'Antrenör'), kind: 'trainingNote', subject: pick(rng, [`Antrenmanda öne çıkan: ${p.name}`, `${p.name} antrenmanda parlıyor`, `Antrenman notu: ${p.name}`]), body, refs: { playerId: p.id } });
}
export function concern(W, ctx, cid, S) {
  const rows = formRows(W, cid).sort((a, b) => a.r - b.r);
  const x = rows.find((y) => !mentioned(W, S, y.p.id, 28) && y.r <= 5.6);
  if (!x) return null;
  mark(W, S, x.p.id);
  const rng = rngFor(W, 'cc'); const p = x.p;
  const reason = (p.hid?.prof ?? 10) <= 8 ? 'Antrenmanları ciddiye almıyor gibi; geç kalmalar da başladı.' : (p.morale ?? 60) < 45 ? 'Morali çok düşük; kafası sahada değil gibi.' : (p.cond ?? 100) < 80 ? 'Fiziksel olarak yorgun görünüyor; yükünü azaltabiliriz.' : 'Konsantrasyonu dağınık; tempoya ayak uyduramıyor.';
  return send(W, ctx, { from: sender(W, cid, ['assistant', 'coach'], 'Yardımcı antrenör'), kind: 'trainingNote',
    subject: pick(rng, [`${p.name} hakkında endişe`, `Antrenman: ${p.name} geride kalıyor`, `${p.name} ile konuşmanız gerekebilir`]),
    body: `${pick(rng, [`${p.name} bu hafta antrenmanlarda zayıftı (form ${dec(x.r)}).`, `Hocam, ${ek(p.name, 'IN')} antrenman formu ${dec(x.r)} seviyesine düştü.`])} ${reason} ${pick(rng, ['Birebir bir görüşme iyi gelebilir.', 'Sizin bir iki cümleniz durumu değiştirebilir.', 'Bir süre yedek kulübesinde kalması mesaj olabilir.'])}`, refs: { playerId: p.id } });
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
  return send(W, ctx, { from: sender(W, cid, ['coach', 'assistant'], 'Antrenör'), kind: 'trainingNote', subject: pick(rng, [`${p.name} gelişiyor`, `Gelişim raporu: ${p.name}`]),
    body: pick(rng, [`Son dört haftada en çok gelişen oyuncumuz ${p.name}. Çalışmaların karşılığını almaya başladı; ayrıntıları gelişim ekranında görebilirsiniz.`,
      `${ek(p.name, 'IN')} son haftalardaki ilerlemesi dikkat çekici. ${ageOf(W, p) <= 22 ? 'Bu yaşta böyle bir sıçrama, ona daha fazla süre vermeyi hak ettiriyor.' : 'Tecrübesine rağmen hâlâ gelişiyor; bu kadroya iyi bir örnek.'}`]),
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
    return send(W, ctx, { from: sender(W, cid, ['physio'], 'Sağlık ekibi'), kind: 'health', subject: 'Sağlık raporu: kadro tam', body: 'Bu hafta sakat oyuncumuz yok ve herkes antrenmanları tam olarak tamamladı. Yük takibini sürdürüyoruz.', refs: {} });
  }
  const rng = rngFor(W, 'md');
  const lines = [];
  if (inj.length) {
    lines.push(pick(rng, [`Şu an ${inj.length} sakat oyuncumuz var:`, `Sakatlık listemizde ${inj.length} isim var:`]));
    for (const p of inj.slice(0, 6)) { const d = daysBetween(W.date, p.inj.until); lines.push(`• ${p.name}: ${p.inj.name || 'sakatlık'}, tahmini dönüş ${dm(p.inj.until)}${d <= 7 ? ' (bu hafta takıma dönebilir)' : d > 28 ? ` (yaklaşık ${Math.round(d / 7)} hafta)` : ''}.`); }
  }
  if (tired.length) lines.push(`${inj.length ? '\n' : ''}Yorgunluk taşıyanlar: ${tired.map((p) => `${p.name} (%${Math.round(p.cond)})`).join(', ')}. ${pick(rng, ['Bu oyuncularda sakatlık riski yüksek; dinlendirmeyi düşünebilirsiniz.', 'Rotasyon yapılmazsa kas sakatlığı riski artıyor.'])}`);
  return send(W, ctx, { from: sender(W, cid, ['physio'], 'Sağlık ekibi'), kind: 'health', subject: pick(rng, ['Haftalık sağlık raporu', 'Sağlık ekibinden güncelleme', `Sağlık raporu: ${inj.length} sakat`]),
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
    lines.push(!prev ? `Ligde ${me.pos}. sıradayız (${me.pts} puan).` : ch > 0 ? `Bu hafta ${ch} basamak yükselerek ${me.pos}. sıraya çıktık (${me.pts} puan).` : ch < 0 ? `Bu hafta ${-ch} basamak gerileyerek ${me.pos}. sıraya düştük (${me.pts} puan).` : `${me.pos}. sıradaki yerimizi koruyoruz (${me.pts} puan).`);
  }
  if (lead && lead.clubId !== cid) lines.push(`Zirvede ${W.clubs[lead.clubId].name} ${lead.pts} puanla bulunuyor${me ? (lead.pts === me.pts ? '; puanlarımız eşit, averajla gerideyiz' : `; aradaki fark ${lead.pts - me.pts} puan`) : ''}.`);
  else if (lead) { const second = comp.table.find((r) => r.pos === 2); lines.push(`Liderliği sürdürüyoruz${second ? `; en yakın takipçimiz ${W.clubs[second.clubId].name} (${second.pts} puan)` : ''}.`); }
  const others = res.filter((f) => f.home !== cid && f.away !== cid);
  const biggest = others.slice().sort((a, b) => Math.abs(b.result.hg - b.result.ag) - Math.abs(a.result.hg - a.result.ag))[0];
  if (biggest && Math.abs(biggest.result.hg - biggest.result.ag) >= 3) { const wH = biggest.result.hg > biggest.result.ag; const w = W.clubs[wH ? biggest.home : biggest.away], l = W.clubs[wH ? biggest.away : biggest.home]; lines.push(`Haftanın en farklı skoru: ${w.name}, ${ek(l.name, 'I')} ${Math.max(biggest.result.hg, biggest.result.ag)}-${Math.min(biggest.result.hg, biggest.result.ag)} yendi.`); }
  const upset = others.map((f) => { const R = f.result; if (R.hg === R.ag) return null; const wH = R.hg > R.ag; const w = W.clubs[wH ? f.home : f.away], l = W.clubs[wH ? f.away : f.home]; return { w, l, d: (l.rep || 0) - (w.rep || 0), s: `${Math.max(R.hg, R.ag)}-${Math.min(R.hg, R.ag)}` }; }).filter((x) => x && x.d >= 12).sort((a, b) => b.d - a.d)[0];
  if (upset && (!biggest || upset.w.id !== (biggest.result.hg > biggest.result.ag ? biggest.home : biggest.away))) lines.push(pick(rng, [`Sürpriz sonuç: ${upset.w.name}, ${ek(upset.l.name, 'I')} ${upset.s} mağlup etti.`, `Haftanın sürprizi ${upset.w.name}: ${upset.l.name} karşısında ${upset.s} kazandılar.`]));
  // rival stars newly injured (top three of each league club, out two weeks or more)
  const seen = new Set(S.injSeen || []); const now = [];
  for (const r of comp.table) {
    if (r.clubId === cid) continue;
    const c = W.clubs[r.clubId]; if (!c) continue;
    const top = (c.squad || []).map((id) => W.players[id]).filter(Boolean).sort((a, b) => (b.ca || 0) - (a.ca || 0)).slice(0, 3);
    for (const p of top) if (injured(W, p) && daysBetween(W.date, p.inj.until) >= 14) { now.push(p.id); if (!seen.has(p.id)) lines.push(`${c.name} cephesinde ${p.name} sakatlandı; ${dm(p.inj.until)} civarına kadar yok.`); }
  }
  S.injSeen = now;
  // managers who left clubs in our league this week (news written by jobs.js)
  const ids = new Set(comp.table.map((r) => r.clubId));
  for (let i = (W.news || []).length - 1, n = 0; i >= 0 && n < 400; i--, n++) {
    const x = W.news[i]; if (x.date < from) break;
    if (x.kind === 'jobVacancy' && (x.clubIds || []).some((id) => ids.has(id) && id !== cid)) lines.push(`Teknik direktör değişikliği: ${x.title}.`.replace('..', '.'));
  }
  return send(W, ctx, { from: 'Analiz ekibi', kind: 'league', subject: pick(rng, [`${comp.name}: haftanın özeti`, `Ligde bu hafta (${me ? me.pos + '. sıra' : comp.name})`, `${comp.name} gündemi`]), body: lines.join(' '), refs: { compId: comp.id }, link: '#/maclar/lig' });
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
  const top = big.slice(0, 3).map((x) => `${x.name}: ${cname(W.clubs[x.from]) || 'serbest'} → ${cname(W.clubs[x.to])} (${fee(x.fee)})`);
  return send(W, ctx, { from: 'Basın birimi', kind: 'league', subject: pick(rng, [`Transfer gündemi: ${big[0].name}`, 'Haftanın büyük transferleri', `Dünyada haftanın transferi: ${big[0].name}`]),
    body: `${pick(rng, ['Bu hafta piyasada öne çıkan transferler:', 'Haftanın en büyük transfer hareketleri:'])}\n${top.join('\n')}${big.length > 3 ? `\nBunlarla birlikte ${big.length - 3} büyük transfer daha gerçekleşti.` : ''}`,
    refs: { playerId: big[0].pid }, link: '#/transfer' });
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
  const mon = MONTHS_TR[(+W.date.slice(5, 7) + 10) % 12];
  const rng = rngFor(W, 'po'); const ours = best.c.id === cid;
  try { news(W, ctx, { kind: 'award', title: `${mon} ayının oyuncusu ${best.p.name}`, body: `${comp.name} ${mon.toLocaleLowerCase('tr')} ayının oyuncusu ${best.c.name} forması giyen ${best.p.name} oldu: ${best.n} maçta ${best.g} gol, ${best.a} asist, ortalama ${dec(best.avg / 10)}.`, clubIds: [best.c.id], playerIds: [best.p.id], importance: ours ? 2 : 1 }); } catch { /* news is optional */ }
  return send(W, ctx, { from: 'Basın birimi', kind: 'league', subject: ours ? `Ayın oyuncusu bizden: ${best.p.name}` : `${comp.name}: ${mon} ayının oyuncusu`,
    body: `${ours ? pick(rng, ['Tebrikler hocam! ', 'Güzel haber: ']) : ''}${comp.name} ${mon.toLocaleLowerCase('tr')} ayının oyuncusu ${best.c.name} forması giyen ${best.p.name} seçildi. ${best.n} maçta ${best.g} gol ve ${best.a} asist üretti, maç ortalaması ${dec(best.avg / 10)}.${ours ? '' : pick(rng, [' Bu oyuncuyu gözlem listemize almayı düşünebiliriz.', ' Bir sonraki karşılaşmamızda ona karşı önlem almamız gerekecek.', ''])}`,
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
  const tag = (p) => `${p.name} (${ageOf(W, p)}, ${POS_TR[p.pos?.[0]] || 'oyuncu'})`;
  const lines = [pick(rng, [`Altyapıda ${ys.length} oyuncuyla çalışıyoruz.`, `Aylık altyapı raporu: grupta ${ys.length} oyuncu var.`]),
    `En yüksek potansiyelli isimlerimiz: ${top.map(tag).join(', ')}.`];
  if (grow) lines.push(`Bu ay en çok gelişen ${grow.p.name} oldu.`);
  if (ready) lines.push(pick(rng, [`${ready.name} A takım seviyesine yaklaştı; antrenmanlarda A takımla çalıştırmayı düşünebilirsiniz.`, `Bence ${ready.name} A takımda şans bulmaya hazır.`]));
  else lines.push('Şu an A takıma hazır bir oyuncumuz yok; sabırla çalışmaya devam ediyoruz.');
  return send(W, ctx, { from: sender(W, cid, ['youthcoach'], 'Altyapı sorumlusu'), kind: 'youth', subject: pick(rng, ['Aylık altyapı raporu', 'Altyapıdan haberler', `Altyapı: ${top[0].name} öne çıkıyor`]), body: lines.join(' '), refs: { playerId: (ready || top[0]).id } });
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
  const lvl = mood >= 75 ? [`Tribünler coşkulu; taraftarlar takımla gurur duyuyor.`, `Taraftarın havası çok iyi, maç günü bilet talebi yüksek.`]
    : mood >= 55 ? [`Taraftar genel olarak memnun ama beklentiler yüksek.`, `Tribünlerin havası olumlu; istikrar bekleniyor.`]
      : mood >= 40 ? [`Taraftarlar arasında huzursuzluk başladı.`, `Sosyal medyada eleştiriler artıyor; taraftar sonuç bekliyor.`]
        : [`Tribünler öfkeli; son maçta yönetim aleyhine tezahüratlar oldu.`, `Taraftar desteği çok düştü; durum yönetimi de rahatsız ediyor.`];
  const tail = moved >= 4 ? ' Son haftalarda hava belirgin şekilde iyileşti.' : moved <= -4 ? ' Son haftalarda hava belirgin şekilde kötüleşti.' : '';
  const fm = form.length ? ` Son maçlar: ${form.slice(-5).split('').join('-')}.` : '';
  return send(W, ctx, { from: 'Taraftar dernekleri', kind: 'fans', subject: pick(rng, ['Tribünlerden ses var', 'Taraftarın nabzı', 'Taraftar temsilcilerinden not']), body: `${pick(rng, lvl)}${tail}${fm} Taraftar memnuniyeti şu an %${Math.round(mood)}.`, refs: { clubId: cid } });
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

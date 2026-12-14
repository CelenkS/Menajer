// Stadyum: seyirci sayısı (kapasite, kulüp büyüklüğü, form, taraftar ruh hali, rakip, derbi), gelir ve tribün tepkileri
(function (G) {
'use strict';
const Game = G.Game;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const money = v => Game.money(v);

function recentForm(cid) {
  const S = Game.S;
  if (cid === S.club) return (S.form || []).slice(-5);
  const c = Game.C(cid); const t = Game.table(c.lg).find(x => x.id === cid); return t ? t.form.slice(-5) : [];
}
// fx: {h, a, comp, rn}; dönüş: { n, seats, fill, mood: -1..1 }
Game.attendance = function (fx) {
  const S = Game.S, home = Game.C(fx.h), away = Game.C(fx.a); if (!home) return null;
  const seats = Game.effSeats ? Game.effSeats(home) : (home.seats || 12000);
  const lg = Game.L(home.lg) || { tier: 1 };
  // kulübün taraftar tabanı: itibar arttıkça daha büyük; büyük statlar küçük kulüpler için daha zor dolar
  const CULT = { GB1: 1.4, GB2: 1.5, L1: 1.45, L2: 1.3, ES1: 1.1, FR1: 1.05, NL1: 1.3, SC1: 1.2 };
  const base = 1500 + 118 * Math.exp(0.0707 * home.rep) * (lg.tier === 2 ? 0.8 : 1) * (CULT[home.lg] || 1);
  let fill = clamp(base / seats, 0.18, 1.05);
  const f = recentForm(fx.h); const pts = f.reduce((s, r) => s + (r === 'G' ? 3 : r === 'B' ? 1 : 0), 0);
  const formAdj = f.length ? (pts / (f.length * 3) - 0.45) * 0.28 : 0.04; // sezon açılışı heyecanı
  const mood = fx.h === S.club ? (S.fans - 55) / 45 : formAdj * 3;
  fill += formAdj + (fx.h === S.club ? (S.fans - 55) / 260 : 0);
  if (away) fill += clamp((away.rep - home.rep) / 140, -0.05, 0.14) + (away.rep >= 80 ? 0.06 : 0);
  const derby = Game.derbyOf ? Game.derbyOf(fx.h, fx.a) : null; if (derby) fill += 0.38;
  if (fx.comp !== home.lg) { const r = String(fx.rn || ''); fill += /final/i.test(r) && !/yarı|çeyrek/i.test(r) ? 0.3 : /yarı/i.test(r) ? 0.15 : fx.lp ? 0.12 : -0.08; }
  if (fx.neutral) fill = 0.85;
  fill = clamp(fill + (((fx.h * 31 + fx.a * 17 + (fx.d ? fx.d.length : 0)) % 9) - 4) / 220, 0.14, 1);
  const n = Math.round(seats * fill / 10) * 10;
  return { n, seats, fill: n / seats, mood: clamp(mood, -1, 1), derby };
};
Game.ticketPrice = c => Math.round(12 + c.rep * 0.45);
// tribün tepkileri (canlı anlatım için)
const pickR = a => a[Math.floor(Math.random() * a.length)];
Game.crowdLine = function (k, ctx) {
  const n = ctx.att ? ctx.att.n.toLocaleString('tr-TR') : '';
  const L = {
    homeGoal: [`Stat yıkılıyor! ${n} kişi ayakta.`, 'Tribünlerden müthiş bir uğultu yükseliyor, gol sevinci sahaya taşıyor.', 'Ev sahibi tribünleri coştu, marşlar başladı.'],
    awayGoal: ['Statta derin bir sessizlik. Yalnızca deplasman tribününden sesler geliyor.', 'Deplasman tribünü bayram yapıyor, ev sahibi taraftar şaşkın.', 'Tribünlerde homurdanmalar var.'],
    awayGoalBoo: ['Tribünlerden ıslıklar yükselmeye başladı.', 'Ev sahibi taraftar takımına tepkili: ıslıklar ve öfkeli bağırışlar.'],
    pressure: ['Tribünler sabırsızlanıyor, her geri pasta uğultu yükseliyor.', 'Taraftarlar takımlarını ileri çağırıyor: "Hücum, hücum!"'],
    boo70: ['Tribünlerden yoğun ıslıklar. Taraftar oyundan hiç memnun değil.', 'Statta "yönetim istifa" tezahüratları başladı.', 'Bazı taraftarlar daha maç bitmeden stadı terk ediyor.'],
    htBoo: ['Takım devre arasına ıslıklarla gidiyor.', 'İlk yarının bitiş düdüğüyle tribünlerden tepki yükseliyor.'],
    htCheer: ['Takım devre arasına alkışlarla uğurlanıyor.', 'İlk yarı bitti, tribünler oyuncularını ayakta alkışlıyor.'],
    ftWin: ['Maç bitti! Oyuncular tribünlerin önünde selamlaşıyor, stat bayram yerine döndü.', 'Son düdük! Taraftarlar marşlarla oyuncularını alkışlıyor.'],
    ftBoo: ['Son düdükle birlikte tribünlerden yoğun ıslık ve yuhalamalar yükseliyor.', 'Maç bitti; taraftarlar takımı yuhalıyor, teknik direktör aleyhine tezahüratlar var.'],
    ftDraw: ['Maç bitti. Tribünlerden karışık tepkiler, kısa bir alkış ve birkaç ıslık.'],
    ftAwayWin: ['Deplasman tribünü oyuncularını alkışlıyor; ev sahibi tribünler çoktan boşalmaya başladı.'],
    kickoff: ctx.att && ctx.att.fill > 0.92 ? [`Tribünler tıklım tıklım! ${n} kişi maça hazır.`, `Kapalı gişe! ${n} taraftar stadı doldurdu.`] : ctx.att && ctx.att.fill < 0.45 ? [`Tribünlerde boş koltuklar dikkat çekiyor; ${n} seyirci var.`, `Statta ${n} seyirci var, ilgi beklenenin altında.`] : [`Maçı ${n} seyirci izliyor.`]
  };
  if (k === 'kickoff' && ctx.att && ctx.att.derby && ctx.att.fill > 0.8) return `${ctx.att.derby} atmosferi! ${n} kişi stadı doldurdu, meşaleler ve koreografiler tribünlerde.`;
  return pickR(L[k] || ['']);
};

// ---------------- stat projeleri: kapasite artırma ve yeni stat ----------------
const r500 = v => Math.round(v / 500) * 500, r1k = v => Math.round(v / 1000) * 1000;
const monthsBetween = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / (30.44 * 864e5)));
// inşaat sırasında genişletilen tribün kapalı kalır (kapasitenin ~%12'si)
Game.effSeats = function (c) { const S = Game.S, pr = S && S.stadProj; const n = c.seats || 12000; return pr && pr.club === c.id && pr.kind === 'exp' ? Math.round(n * 0.88) : n; };
// taraftar talebi: kapasite sınırı olmasaydı sıradan bir lig maçına gelecek seyirci
Game.stadDemand = function (c) {
  const lg = Game.L(c.lg) || { tier: 1 }; const CULT = { GB1: 1.4, GB2: 1.5, L1: 1.45, L2: 1.3, ES1: 1.1, FR1: 1.05, NL1: 1.3, SC1: 1.2 };
  const base = 1500 + 118 * Math.exp(0.0707 * c.rep) * (lg.tier === 2 ? 0.8 : 1) * (CULT[c.lg] || 1);
  const fans = c.id === (Game.S && Game.S.club) ? 1 + (Game.S.fans - 55) / 260 : 1; return Math.round(base * fans / 100) * 100;
};
Game.stadKindName = k => ({ arena: 'Kapalı, tribünleri sahaya yakın arena', bowl: 'Modern çanak stat', expanded: 'Genişletilmiş stat' })[k] || 'Klasik stat';
const ptsPerSeat = c => ({ exp: 3200 + c.rep * 26, new: 6000 + c.rep * 46 });
Game.stadOptions = function () {
  const c = Game.myClub(); const pp = ptsPerSeat(c); const n = c.seats, dem = Game.stadDemand(c);
  const exp = [0.15, 0.3, 0.5].map(f => { const add = Math.max(1000, r500(n * f)); const months = Math.min(16, Math.round(6 + add / 2500)); return { kind: 'exp', add, seats: n + add, cost: Math.round(add * pp.exp / 1e5) * 1e5, months }; }).filter(o => o.seats <= 90000);
  const caps = [...new Set([r1k(Math.max(n * 1.3, dem * 1.05)), r1k(n * 1.7), r1k(n * 2.2)])].filter(v => v > n + 2000 && v <= 90000).sort((a, b) => a - b);
  const nw = []; for (const cap of caps) for (const k of ['bowl', 'arena']) { const months = Math.min(40, Math.round(28 + cap / 9000)); nw.push({ kind: 'new', styp: k, seats: cap, add: cap - n, cost: Math.round(cap * pp.new * (k === 'arena' ? 1.16 : 1) / 1e5) * 1e5, months }); }
  return { exp, nw, dem, annGate: Math.round(Math.min(dem, n) * Game.ticketPrice(c) * 19) };
};
// yönetim onayı: güven, taraftar talebi ve kasa; maliyetin %20'si peşin, kalanı inşaat + 3 yıla yayılan kredi (%5 faiz)
Game.stadCheck = function (o) {
  const S = Game.S, c = Game.myClub(); const dem = Game.stadDemand(c); const why = [];
  const ann = Math.min(dem, o.seats) * Game.ticketPrice(c) * 19;
  if (S.stadProj) why.push('Devam eden bir stat projesi var.');
  const needConf = o.kind === 'new' ? 62 : 50; if (S.board.conf < needConf) why.push(`Yönetim güveni en az ${needConf} olmalı (şu an ${S.board.conf}).`);
  const ratio = dem / c.seats; const needR = o.kind === 'new' ? 0.92 : 0.82;
  if (ratio < needR && !(o.kind === 'new' && c.rep >= 75)) why.push(`Taraftar talebi yetersiz: sıradan bir maça ~${dem.toLocaleString('tr-TR')} kişi geliyor, mevcut ${c.seats.toLocaleString('tr-TR')} koltuk zaten dolmuyor.`);
  const up = Math.round(o.cost * 0.2 / 1e5) * 1e5; if (c.balance < up) why.push(`Peşinat için kasada ${money(up)} olmalı (kasa ${money(c.balance)}).`);
  if (o.cost > ann * (o.kind === 'new' ? 9 : 6) + c.balance) why.push(`Maliyet kulübün gelirine göre çok yüksek (yıllık bilet geliri ~${money(ann)}).`);
  const loanM = o.months + 36; const monthly = Math.round((o.cost - up) * 1.05 / loanM / 1e3) * 1e3;
  return { ok: !why.length, why, up, monthly, loanM };
};
Game.startStadium = function (o, name) {
  const S = Game.S, c = Game.myClub(); const chk = Game.stadCheck(o); if (!chk.ok) return { ok: false, msg: chk.why[0] };
  c.balance -= chk.up; c.budget = Math.max(0, c.budget - Math.round(o.cost * 0.05 / 1e5) * 1e5);
  const nm = o.kind === 'new' ? (String(name || '').trim().slice(0, 40) || (c.name.split(' ')[0] + ' Arena')) : c.stad;
  S.stadProj = { club: c.id, kind: o.kind, styp: o.kind === 'new' ? o.styp : 'expanded', seats: o.seats, add: o.add, name: nm, start: S.date, end: Game.addDays(S.date, Math.round(o.months * 30.44)), cost: o.cost, months: o.months, ms: 0 };
  S.stadLoan = { left: chk.loanM, each: chk.monthly };
  S.fans = clamp(S.fans + (o.kind === 'new' ? 6 : 3), 0, 100);
  Game.news(o.kind === 'new' ? `${c.name} yeni stat inşa ediyor` : `${c.name} stadını büyütüyor`, o.kind === 'new' ? `${c.name}, ${o.seats.toLocaleString('tr-TR')} kişilik ${esc(nm)} için temel attı. Proje ${money(o.cost)} değerinde ve yaklaşık ${o.months} ay sürecek.` : `${esc(c.stad)} için ${o.add.toLocaleString('tr-TR')} koltukluk genişleme başladı. Çalışmalar ${o.months} ay sürecek; bu sürede bir tribün kısmen kapalı olacak.`);
  return { ok: true, msg: o.kind === 'new' ? 'Yönetim projeyi onayladı. Temel atıldı!' : 'Yönetim genişlemeyi onayladı. Çalışmalar başladı.' };
};
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
Game.stadProgress = function () { const S = Game.S, pr = S.stadProj; if (!pr) return null; const tot = monthsBetween(pr.start, pr.end) || 1, done = monthsBetween(pr.start, S.date); return { pr, pct: clamp(done / tot, 0, 1), left: Math.max(0, tot - done) }; };
const _monthly = Game.monthly;
Game.monthly = function () {
  _monthly.apply(this, arguments);
  const S = Game.S; if (!S) return;
  if (S.stadLoan && S.stadLoan.left > 0) { const c = Game.C(S.stadProj ? S.stadProj.club : S.club) || Game.myClub(); if (c) c.balance -= S.stadLoan.each; S.stadLoan.left--; if (S.stadLoan.left <= 0) S.stadLoan = null; }
  const pr = S.stadProj; if (pr) { const c = Game.C(pr.club);
    const g = Game.stadProgress(); const step = Math.floor(g.pct * 4);
    if (step > pr.ms && step < 4 && pr.club === S.club) { pr.ms = step; Game.mail('Kulüp yönetimi', 'Stat inşaatı: %' + step * 25, `${esc(pr.name)} çalışmaları planlandığı gibi ilerliyor. Tamamlanmasına yaklaşık <b>${g.left} ay</b> var.`, 'staff'); }
    if (S.date >= pr.end) { const old = c.seats; c.seats = pr.seats; c.stad = pr.name; c.stadKind = pr.styp; S.stadProj = null;
      c.rep = clamp(c.rep + (pr.kind === 'new' ? 2 : 1), 0, 100);
      if (pr.club === S.club) { S.fans = clamp(S.fans + 8, 0, 100); Game.mail('Kulüp yönetimi', pr.kind === 'new' ? 'Yeni statımız hazır!' : 'Stat genişlemesi tamamlandı', `${esc(pr.name)} artık <b>${pr.seats.toLocaleString('tr-TR')}</b> kişilik (önceki ${old.toLocaleString('tr-TR')}). İlk iç saha maçında taraftarlarımızı yeni evimizde ağırlayacağız.`, 'staff'); }
      Game.news(pr.kind === 'new' ? `${esc(pr.name)} açıldı` : `${c.name} stadı büyüdü`, `${c.name}, ${pr.seats.toLocaleString('tr-TR')} kişilik ${pr.kind === 'new' ? 'yeni statına kavuştu' : 'kapasiteye ulaştı'}.`); } }
  // yapay zekâ kulüpleri de talep çok yüksekse nadiren stat büyütür
  if (S.date.slice(5, 7) === '06') for (const c of Object.values(Game.W.clubs)) { if (c.id === S.club || !c.lg) continue; const d = Game.stadDemand(c); if (d > c.seats * 1.25 && Math.random() < 0.12) { const add = Math.min(25000, 90000 - c.seats, r500((d - c.seats) * 0.7)); if (add < 1500) continue; c.seats += add; c.stadKind = c.stadKind || 'expanded'; if ((Game.L(c.lg) || {}).tier === 1) Game.news(`${c.name} stadını büyüttü`, `${esc(c.stad)} yaz arasında ${add.toLocaleString('tr-TR')} koltuk daha kazandı.`); } }
};
})(typeof window !== 'undefined' ? window : globalThis);

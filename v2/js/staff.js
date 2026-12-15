/* Menajer — teknik ekip ve gözlem ağı: antrenörler, kondisyoner, duran top, fizyoterapist, altyapı sorumlusu, analist, gözlemciler; oyuncu bilgisi ve gözlem raporları */
(function () {
'use strict';
const Game = window.Game, DB = window.DB, E = window.Engine;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = Math.random;
const money = v => Game.money(v);
const pick = a => a[Math.floor(rnd() * a.length)];

// rol tanımları: ana özellikler (ağırlıklı) ve etkisi
const ROLES = {
  asst: { n: 'Yardımcı antrenör', s: 'Yardımcı', key: { tac: 0.45, mot: 0.25, jud: 0.3 }, fx: 'Taktik uyum hızı, maç öncesi raporlar ve önerileri' },
  fit: { n: 'Kondisyoner', s: 'Kondisyon', key: { fit: 0.8, dis: 0.2 }, fx: 'Maç sonrası toparlanma, antrenman sakatlık riski' },
  sp: { n: 'Duran top antrenörü', s: 'Duran top', key: { spc: 0.75, tac: 0.25 }, fx: 'Duran top uyumu ve maçta duran top etkinliği' },
  att: { n: 'Hücum antrenörü', s: 'Hücum', key: { att: 0.7, tac: 0.15, mot: 0.15 }, fx: 'Orta saha ve hücum oyuncularının gelişimi' },
  def: { n: 'Savunma antrenörü', s: 'Savunma', key: { def: 0.7, tac: 0.2, dis: 0.1 }, fx: 'Defans oyuncularının gelişimi, pres uyumu' },
  gk: { n: 'Kaleci antrenörü', s: 'Kaleci', key: { gkc: 0.85, mot: 0.15 }, fx: 'Kalecilerin gelişimi' },
  yth: { n: 'Altyapı sorumlusu', s: 'Altyapı', key: { yng: 0.5, jpo: 0.3, dis: 0.2 }, fx: 'Altyapı oyuncularının gelişimi ve yıllık altyapı grubunun kalitesi' },
  phy: { n: 'Fizyoterapist', s: 'Fizyo', key: { phy: 0.85, mot: 0.15 }, fx: 'Sakatlık süreleri ve iyileşme hızı' },
  ana: { n: 'Performans analisti', s: 'Analist', key: { ana: 0.7, jud: 0.3 }, fx: 'Rakip analizinin derinliği, maç hazırlığı' },
  sct: { n: 'Gözlemci', s: 'Gözlemci', key: { jud: 0.45, jpo: 0.4, adp: 0.15 }, fx: 'Oyuncu ve lig gözlemi, rapor doğruluğu' },
};
const ATTR = [['tac', 'Taktik bilgi'], ['att', 'Hücum çalıştırma'], ['def', 'Savunma çalıştırma'], ['gkc', 'Kaleci çalıştırma'], ['fit', 'Kondisyon'], ['spc', 'Duran top'], ['yng', 'Gençlerle çalışma'], ['mot', 'Motivasyon'], ['dis', 'Disiplin'], ['phy', 'Fizyoterapi'], ['ana', 'Analiz'], ['jud', 'Mevcut yetenek tespiti'], ['jpo', 'Potansiyel tespiti'], ['adp', 'Uyum / bölge bilgisi']];
const SINGLE = ['asst', 'fit', 'sp', 'att', 'def', 'gk', 'yth', 'phy', 'ana'];
Game.STAFF_ROLES = ROLES; Game.STAFF_ATTR = ATTR;
const REGIONS = { TR: ['TR1', 'TR2'], GB: ['GB1', 'GB2'], ES: ['ES1', 'ES2'], IT: ['IT1', 'IT2'], DE: ['L1', 'L2'], FR: ['FR1', 'FR2'] };
const NAT_N = { TR: 'Türkiye', GB: 'İngiltere', ES: 'İspanya', IT: 'İtalya', DE: 'Almanya', FR: 'Fransa', PT: 'Portekiz', NL: 'Hollanda', BR: 'Brezilya', AR: 'Arjantin', HR: 'Hırvatistan', RS: 'Sırbistan', BE: 'Belçika', LA: 'Güney Amerika', PL: 'Polonya', CZ: 'Çekya', YU: 'Balkanlar', RU: 'Rusya', RO: 'Romanya', GR: 'Yunanistan', JP: 'Japonya', KR: 'Güney Kore', AF: 'Afrika', AL: 'Arnavutluk', NO: 'İskandinavya' };

function staffName(nat) {
  const pool = DB.NAMES[nat] || DB.NAMES.TR;
  return pick(pool.f) + ' ' + pick(pool.l);
}
// q: 1–20 hedef kalite
function genStaff(role, q, nat) {
  const S = Game.S; const R = ROLES[role];
  nat = nat || (rnd() < 0.55 ? (S.club ? natOfClub(S.club) : 'TR') : pick(Object.keys(DB.NAMES)));
  const a = {};
  for (const [k] of ATTR) a[k] = clamp(Math.round(q * 0.55 + (rnd() - 0.5) * 7 + 2), 1, 20);
  for (const k in R.key) a[k] = clamp(Math.round(q + (rnd() - 0.45) * 5 * (1.2 - R.key[k])), 1, 20);
  if (role === 'gk') a.att = clamp(a.att - 4, 1, 20);
  const age = role === 'sct' ? 27 + Math.floor(rnd() * 34) : 31 + Math.floor(rnd() * 32);
  const s = { id: 'st' + (S.id++), role, name: staffName(nat), nat, age, a, past: pastFor(q, role), rep: 0, wage: 0, contract: Game.seasonYear() + 1 + Math.floor(rnd() * 3) };
  if (role === 'sct') s.region = rnd() < 0.6 ? nat : pick(Object.keys(REGIONS));
  s.q = qualityOf(s); s.rep = clamp(Math.round(s.q * 4.6 + (rnd() - 0.5) * 14), 4, 98);
  s.wage = wageFor(s);
  return s;
}
function natOfClub(cid) { const lg = Game.C(cid).lg; const hn = Game.W.fic && Game.homeNat && Game.homeNat(lg); if (hn && WorldGen.NAT_POOL[hn]) return WorldGen.NAT_POOL[hn]; for (const n in REGIONS) if (REGIONS[n].includes(lg)) return n; return 'TR'; }
function pastFor(q, role) {
  if (q >= 16) return pick(['Eski milli futbolcu', 'Avrupa\'da 10 yıl çalıştı', 'Üst düzey kulüplerde deneyimli', 'Akademi direktörlüğü yaptı']);
  if (q >= 12) return pick(['Eski profesyonel futbolcu', 'Birinci ligde deneyimli', 'Federasyon kurslarında eğitmen', 'Spor bilimleri doktorası var']);
  if (q >= 8) return pick(['Alt liglerde çalıştı', 'Eski amatör futbolcu', 'Spor bilimleri mezunu', 'Bölge karmalarında görev aldı']);
  return pick(['Kariyerinin başında', 'Amatör kulüplerde çalıştı', 'Yeni lisans aldı']);
}
function qualityOf(s) { const R = ROLES[s.role]; let v = 0; for (const k in R.key) v += s.a[k] * R.key[k]; return Math.round(v * 10) / 10; }
function wageFor(s) { const q = s.q; return Math.round((150 + Math.pow(q, 2.6) * 2.2 * (s.role === 'asst' ? 1.6 : s.role === 'sct' ? 0.8 : 1)) / 50) * 50; }
Game.staffQ = qualityOf; Game.staffWage = wageFor;
Game.staffStars = s => clamp(Math.round(s.q / 2) / 2, 0.5, 5);

// ---------------- kulübe göre ekip ----------------
Game.initClubStaff = function (cid) {
  const S = Game.S, c = Game.C(cid);
  const base = clamp(3 + c.rep / 6.2, 3, 18.5);
  const st = {};
  for (const r of SINGLE) { if (r === 'ana' && c.rep < 40) continue; if (r === 'att' && c.rep < 30) continue; st[r] = genStaff(r, clamp(base + (rnd() - 0.5) * 4, 2, 19.5), natOfClub(cid)); }
  const nSc = clamp(Math.round(1 + c.rep / 25), 1, 5);
  st.sct = []; for (let i = 0; i < nSc; i++) st.sct.push(genStaff('sct', clamp(base + (rnd() - 0.5) * 4, 2, 19.5), i === 0 ? natOfClub(cid) : null));
  S.staff = st; S.scoutJobs = []; S.reports = S.reports || []; S.known = S.known || {};
  // ekip maaşları kulübün mevcut maaş yükünün parçası: bütçeye eklenir
  if (!c.staffBudgeted) { c.wageBudget += Game.staffWages(); c.staffBudgeted = true; }
  Game.refreshStaffPool(true);
};
Game.maxScouts = () => clamp(Math.round(1 + Game.myClub().rep / 22), 1, 6);
Game.staffList = function () { const st = Game.S.staff || {}; const out = []; for (const r of SINGLE) if (st[r]) out.push(st[r]); return out.concat(st.sct || []); };
Game.staffWages = function () { return Game.S.club ? Game.staffList().reduce((s, x) => s + x.wage, 0) : 0; };
Game.sQ = function (role) { const st = (Game.S.staff || {})[role]; return st ? st.q : 4; }; // boş rol ≈ çok zayıf
Game.refreshStaffPool = function (full) {
  const S = Game.S; S.staffPool = full ? [] : (S.staffPool || []).filter(() => rnd() < 0.8);
  const roles = Object.keys(ROLES);
  while (S.staffPool.length < 70) { const r = pick(roles); const q = clamp(2 + Math.pow(rnd(), 1.35) * 17.5, 2, 19.5); S.staffPool.push(genStaff(r, q)); }
};
// personel adayı kulübe gelir mi?
Game.staffInterest = function (s) {
  const c = Game.myClub(); const gap = c.rep - s.rep * 0.85 + (Game.S.me.rep - 40) * 0.15;
  return clamp(0.5 + gap / 40, 0.03, 0.97);
};
Game.staffDemand = function (s) { const c = Game.myClub(); return Math.round(s.wage * (1 + clamp((s.rep - c.rep) / 120, -0.15, 0.4)) / 50) * 50; };
Game.hireStaff = function (sid, wage, years) {
  const S = Game.S, c = Game.myClub();
  const s = S.staffPool.find(x => x.id === sid); if (!s) return { ok: false, msg: 'Aday artık müsait değil.' };
  const R = s.role;
  if (R === 'sct' && S.staff.sct.length >= Game.maxScouts()) return { ok: false, msg: `Yönetim en fazla ${Game.maxScouts()} gözlemciye izin veriyor. Önce birini gönderin.` };
  const dem = Game.staffDemand(s);
  const wb = c.wageBudget - Game.squad(c.id).reduce((x, p) => x + p.wage, 0) - Game.staffWages() + (R !== 'sct' && S.staff[R] ? S.staff[R].wage : 0);
  if (wage > wb) return { ok: false, msg: `Maaş bütçesinde yer yok. Kalan: ${money(Math.max(0, wb))}/hafta.` };
  if (rnd() > Game.staffInterest(s) * clamp(wage / dem, 0.5, 1.4) ** 2 * 1.05) { S.staffPool = S.staffPool.filter(x => x !== s); return { ok: false, msg: `${s.name} teklifi reddetti: "${pick(['Kariyerim için doğru adım olduğunu düşünmüyorum.', 'Başka bir kulüple görüşüyorum.', 'Bu şartlarla ailemi taşıyamam.'])}"` }; }
  if (wage < dem * 0.9) return { ok: false, msg: `${s.name} en az ${money(dem)}/hafta istiyor.` };
  S.staffPool = S.staffPool.filter(x => x !== s);
  s.wage = wage; s.contract = Game.seasonYear() + years - 1; s.joined = S.date;
  let old = null;
  if (R === 'sct') S.staff.sct.push(s); else { old = S.staff[R]; S.staff[R] = s; }
  if (old) { S.staffPool.push(old); Game.payStaffOff(old); }
  Game.news(`${c.name} ekibine ${ROLES[R].n.toLowerCase()} katıldı`, `${s.name}, ${c.name} teknik ekibine ${ROLES[R].n.toLowerCase()} olarak katıldı.`);
  return { ok: true, msg: `${s.name} ekibe katıldı.${old ? ` ${old.name} ile yollar ayrıldı.` : ''}` };
};
Game.staffPayoff = s => Math.round(s.wage * 52 * Math.max(0.25, (s.contract - Game.seasonYear() + 1)) * 0.5);
Game.payStaffOff = function (s) { const c = Game.myClub(); c.balance -= Game.staffPayoff(s); };
Game.fireStaff = function (sid) {
  const S = Game.S; let s = null;
  for (const r of SINGLE) if (S.staff[r] && S.staff[r].id === sid) { s = S.staff[r]; delete S.staff[r]; }
  if (!s) { const i = S.staff.sct.findIndex(x => x.id === sid); if (i >= 0) { s = S.staff.sct.splice(i, 1)[0]; S.scoutJobs = S.scoutJobs.filter(j => j.sid !== sid); } }
  if (!s) return; Game.payStaffOff(s); S.staffPool.push(s);
  return `${s.name} ile yollar ayrıldı. Tazminat: ${money(Game.staffPayoff(s))}.`;
};

// ---------------- etkiler ----------------
Game.coachMult = function (p, youth) {
  if (youth) return 0.78 + Game.sQ('yth') / 45;
  const g = p.pos === 'GK' ? 'gk' : /CB|LB|RB/.test(p.pos) ? 'def' : /ST|LW|RW|AM/.test(p.pos) ? 'att' : null;
  const q = g ? Game.sQ(g) : (Game.sQ('att') + Game.sQ('def')) / 2;
  const fit = Game.sQ('fit');
  return 0.76 + q / 42 + fit / 300;
};
// geliştirme: develop'u sar (bireysel antrenör kalitesi ve gelişim günlüğü)
const _develop = Game.develop;
Game.develop = function (p, youth) {
  const S = Game.S; const mine = S.club && (p.club === S.club || youth);
  const old = p.ca;
  if (!mine) return _develop(p, youth);
  const gap0 = p.pa - p.ca; const m = Game.coachMult(p, youth);
  // antrenör katsayısı: potansiyel farkını büyüterek/küçülterek uygula
  _develop(p, youth);
  let d = p.ca - old;
  if (d > 0) { const extra = d * (m - 1); p.ca = clamp(p.ca + extra, 30, Math.max(p.pa, old)); }
  else if (d < 0) { p.ca = clamp(p.ca - d * (m - 1) * 0.6, 30, 199); }
  d = Math.round(p.ca) - Math.round(old);
  if (d) { p.devLog = (p.devLog || []).concat([{ d: S.date, v: d }]).slice(-24); }
  if (gap0 < 0) p.pa = Math.max(p.pa, p.ca);
};
// toparlanma ve sakatlık
const _daily = Game.dailyUpdate;
Game.dailyUpdate = function () {
  const S = Game.S;
  if (!S.club) return _daily();
  const sq = Game.squad(S.club); const before = new Map(sq.map(p => [p.id, [p.cond, p.inj]]));
  _daily();
  const fit = Game.sQ('fit'), phy = Game.sQ('phy');
  for (const p of sq) {
    const [c0, i0] = before.get(p.id);
    if (p.cond > c0) p.cond = clamp(c0 + (p.cond - c0) * (0.86 + fit / 72), 20, 100);
    if (p.inj > 0 && i0 > 0 && rnd() < (phy - 6) / 45) p.inj = Math.max(1, p.inj - 1); // iyi fizyo iyileşmeyi hızlandırır
    if (p.inj > (i0 || 0) && i0 === 0) { // antrenman sakatlığı: kondisyoner riski azaltır
      if (rnd() < (fit - 4) / 40) { p.inj = 0; S.inbox = S.inbox.filter(m => !(m.kind === 'med' && m.pid === p.id && m.date === S.date)); }
      else p.inj = Math.max(1, Math.round(p.inj * (1.3 - phy / 33)));
    }
  }
  Game.scoutDaily();
};
// maç sakatlıkları: fizyoterapist süresi kısaltır
const _apply = Game.applyResult;
Game.applyResult = function (fx, res, isUser) {
  const S = Game.S; const mineIn = S.club && (fx.h === S.club || fx.a === S.club);
  const before = mineIn ? new Map(Game.squad(S.club).map(p => [p.id, p.inj || 0])) : null;
  _apply(fx, res, isUser);
  if (mineIn) { const phy = Game.sQ('phy'); for (const p of Game.squad(S.club)) { const b = before.get(p.id); if (p.inj > b) { const n = Math.max(1, Math.round(b + (p.inj - b) * (1.3 - phy / 33))); p.inj = n; for (const side of [0, 1]) for (const r of (res.players || [[], []])[side] || []) if (r.id === p.id && r.inj) r.inj = n; } } }
};
// haftalık: uyum artışında yardımcı ve duran top antrenörü; personel maaşları
const _weekly = Game.weekly;
Game.weekly = function () {
  const S = Game.S;
  if (!S.club) return _weekly();
  const f = S.fam; const b = { form: Object.assign({}, f.form), poss: f.poss, press: f.press, sp: f.sp };
  _weekly();
  if (!S.club || !S.fam) return;
  const asst = Game.sQ('asst'), sp = Game.sQ('sp'), def = Game.sQ('def');
  const m1 = 0.75 + asst / 40, msp = 0.7 + sp / 33, mpr = 0.8 + (asst + def) / 100;
  const fm = S.tactic.formation;
  if (f.form[fm] > (b.form[fm] || 0)) f.form[fm] = clamp(b.form[fm] + (f.form[fm] - b.form[fm]) * m1, 0, 1);
  if (f.poss > b.poss) f.poss = clamp(b.poss + (f.poss - b.poss) * m1, 0, 1);
  if (f.press > b.press) f.press = clamp(b.press + (f.press - b.press) * mpr, 0, 1);
  if (f.sp > b.sp) f.sp = clamp(b.sp + (f.sp - b.sp) * msp, 0, 1);
  // ekip maaşları
  const me = Game.myClub(); me.balance -= Game.staffWages();
};
// duran top antrenörü maç içi etki, analist hazırlık
const _build = Game.buildMatch;
Game.buildMatch = function (fx, opts) {
  const m = _build(fx, opts); const S = Game.S;
  const side = fx.h === S.club ? 0 : fx.a === S.club ? 1 : -1;
  if (side >= 0) { const t = m.teams[side]; const sp = Game.sQ('sp'), ana = Game.sQ('ana');
    if (t.spFam != null) t.spFam += (sp - 10) * 0.035; if (t.spTrain != null) t.spTrain += (sp - 10) * 0.0025;
    if (t.prep != null) t.prep += Math.max(0, ana - 8) * 0.0012; if (t.cfg) { if (t.cfg.spFam != null) t.cfg.spFam += (sp - 10) * 0.035; } }
  return m;
};
// altyapı alımı kalitesi
const _intake = Game.youthIntake;
Game.youthIntake = function () {
  const S = Game.S; const y = Game.sQ('yth');
  const prev = S.youthFocus; S.youthFocus = clamp((S.youthFocus || 10) + (y - 10) * 0.9, 1, 25);
  _intake(); S.youthFocus = prev;
};
// yıllık sözleşme bitişleri
const _seasonEnd = Game.seasonEnd;
Game.seasonEnd = function () {
  const S = Game.S; _seasonEnd();
  if (!S.club || !S.staff) return;
  const y = Game.seasonYear(); const gone = [];
  for (const s of Game.staffList()) if (s.contract <= y) { if (rnd() < 0.7) { s.contract = y + 1 + Math.floor(rnd() * 2); s.wage = Math.round(s.wage * 1.05 / 50) * 50; } else { gone.push(s); } }
  for (const s of gone) { for (const r of SINGLE) if (S.staff[r] === s) delete S.staff[r]; S.staff.sct = S.staff.sct.filter(x => x !== s); }
  if (gone.length) Game.mail('Sportif direktör', 'Teknik ekipten ayrılıklar', `Sözleşmesi biten <b>${gone.map(s => s.name + ' (' + ROLES[s.role].n.toLowerCase() + ')').join(', ')}</b> kulüpten ayrıldı. Ekip ekranından yerlerine yeni isimler bulabilirsiniz.`, 'staff');
};
const _monthly = Game.monthly;
Game.monthly = function () { _monthly(); if (Game.S.club && Game.S.staff) { Game.refreshStaffPool(false); if (Game.S.date.slice(8) <= '07') Game.asstMonthly(); } };

// ---------------- oyuncu bilgisi ----------------
// 0–100: ne kadar iyi tanıyoruz
Game.knowOf = function (p) {
  const S = Game.S; if (!p) return 0;
  if (S.club && p.club === S.club) return 100; if (p.youthOf && !p.club) return p.youthOf === S.club ? 100 : 20;
  let k = (S.known || {})[p.id] || 0;
  if (p.club) { const c = Game.C(p.club); if (S.club && c.lg === Game.myClub().lg) k = Math.max(k, 55); else if (S.club && natOfClub(S.club) === natOfClub(p.club)) k = Math.max(k, 35); }
  k = Math.max(k, clamp(Math.round(Math.log10(Math.max(1, p.value)) * 14 - 8), 5, 50)); // ünlü oyuncular az çok bilinir
  return clamp(k, 0, 100);
};
// bilinmeyen değerler için aralık
Game.attrRange = function (p, k) {
  const v = p.a[k]; const kn = Game.knowOf(p); if (kn >= 85) return [v, v];
  const w = Math.round((100 - kn) / 22); const off = ((p.id * 7 + k.charCodeAt(0) * 13 + k.charCodeAt(1)) % (w + 1));
  return [clamp(v - off, 1, 20), clamp(v - off + w, 1, 20)];
};
// gözlemci tahmini (hatalı olabilir): yıldız 0.5–5
function stars(v) { return clamp(Math.round(v * 2) / 2, 0.5, 5); }
function starOf(ca, ref) { return stars(2.5 + (ca - ref) / 14); }
Game.refCA = function () { if (!Game.S.club) return 120; const sq = Game.squad(Game.S.club).map(p => p.ca).sort((a, b) => b - a); return sq.slice(0, 11).reduce((a, b) => a + b, 0) / Math.min(11, sq.length || 1); };
Game.refValue = function () { if (!Game.S.club) return 2e6; const v = Game.squad(Game.S.club).sort((a, b) => b.ca - a.ca).slice(0, 11).map(p => Game.marketValue(p)).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 2e6; };

// ---------------- gözlem görevleri ----------------
Game.scoutJobDays = function (s, p) {
  const reg = s.region && REGIONS[s.region] && p.club && REGIONS[s.region].includes(Game.C(p.club).lg);
  return clamp(Math.round(9 - s.a.adp / 4 + (reg ? -2 : 2) + rnd() * 3), 3, 14);
};
Game.scoutPlayer = function (pid, sid) {
  const S = Game.S; const p = Game.P(pid); if (!p) return 'Oyuncu bulunamadı.';
  const free = (S.staff.sct || []).filter(s => !S.scoutJobs.some(j => j.sid === s.id));
  const s = sid ? S.staff.sct.find(x => x.id === sid) : free.sort((a, b) => b.q - a.q)[0];
  if (!s) return 'Boşta gözlemcin yok. Gözlem ekranından bir görevi iptal edebilir veya yeni gözlemci alabilirsin.';
  if (S.scoutJobs.some(j => j.type === 'player' && j.target === pid)) return 'Bu oyuncu zaten izleniyor.';
  const days = Game.scoutJobDays(s, p);
  S.scoutJobs.push({ id: S.id++, sid: s.id, type: 'player', target: pid, start: S.date, end: Game.addDays(S.date, days) });
  return `${s.name} ${p.name} için yola çıktı. Rapor yaklaşık ${days} gün içinde gelir.`;
};
// lig/bölge taraması: süre boyunca kriterlere uyan oyunculardan rapor üretir
// ---------------- bölgesel / mevki / rol aramaları ----------------
const ZONES = {
  bat: ['Batı Avrupa', ['İngiltere', 'İskoçya', 'Fransa', 'Hollanda', 'Belçika']],
  gun: ['Güney Avrupa', ['İspanya', 'İtalya', 'Portekiz', 'Yunanistan', 'Türkiye']],
  ort: ['Orta Avrupa', ['Almanya', 'Avusturya', 'İsviçre', 'Çekya', 'Polonya']],
  dog: ['Doğu Avrupa ve Balkanlar', ['Ukrayna', 'Rusya', 'Romanya', 'Sırbistan', 'Hırvatistan']],
  isk: ['İskandinavya', ['Danimarka', 'Norveç', 'İsveç']],
  sam: ['Güney Amerika', ['Brezilya', 'Arjantin', 'Kolombiya']],
  nam: ['Kuzey Amerika', ['ABD', 'Meksika']],
  asi: ['Asya ve Okyanusya', ['Japonya', 'Güney Kore', 'Avustralya', 'Suudi Arabistan']],
};
Game.ZONES = ZONES;
// hedef: 'L:GB1' lig, 'N:Fransa' ülke, 'Z:sam' bölge, 'W' tüm dünya (eski kayıtlarda çıplak lig kodu)
function tgtLeagues(t) {
  const W = Game.W; if (!t) return [];
  if (W.leagues[t]) return [t];
  const [k, v] = t.split(':');
  if (k === 'L') return W.leagues[v] ? [v] : [];
  if (k === 'N') return Object.values(W.leagues).filter(l => l.country === v).map(l => l.id);
  if (k === 'Z') { const z = ZONES[v]; return z ? Object.values(W.leagues).filter(l => z[1].includes(l.country)).map(l => l.id) : []; }
  if (t === 'W') return Object.keys(W.leagues);
  return [];
}
Game.scoutTgtLeagues = tgtLeagues;
Game.scoutTgtName = function (t) {
  const W = Game.W; if (W.leagues[t]) return W.leagues[t].name; const [k, v] = (t || '').split(':');
  if (k === 'L') return (W.leagues[v] || {}).name || v; if (k === 'N') return v; if (k === 'Z') return (ZONES[v] || [v])[0]; return 'Tüm dünya';
};
const ROLE_GRP = { GK: 'GK', CB: 'CB', LB: 'FB', RB: 'FB', DM: 'DM', CM: 'CM', AM: 'AM', LM: 'WM', RM: 'WM', LW: 'W', RW: 'W', ST: 'ST' };
Game.ROLE_GRP = ROLE_GRP;
Game.roleName = rid => { for (const g in E.ROLES) { const r = E.ROLES[g].find(x => x.id === rid); if (r) return r.n; } return ''; };
function scoutPlan(t) { const n = tgtLeagues(t).length; const days = t === 'W' ? 56 : n >= 4 ? 42 : n >= 2 ? 35 : 28; const max = t === 'W' ? 14 : n >= 4 ? 12 : n >= 2 ? 9 : 7; return { days, max }; }
Game.scoutPlan = scoutPlan;
Game.scoutLeague = function (sid, tgt, f) {
  const S = Game.S; const s = S.staff.sct.find(x => x.id === sid); if (!s) return 'Gözlemci bulunamadı.';
  if (S.scoutJobs.some(j => j.sid === sid)) return `${s.name} şu an başka bir görevde.`;
  if (!tgtLeagues(tgt).length) return 'Geçerli bir bölge seç.';
  const pl = scoutPlan(tgt); const max = pl.max + Math.floor((s.q || 10) / 5);
  const j = { id: S.id++, sid, type: 'league', target: tgt, f: f || {}, start: S.date, end: Game.addDays(S.date, pl.days + Math.floor(rnd() * 5)), found: 0, max, next: Game.addDays(S.date, 2 + Math.floor(rnd() * 3)), pids: [] };
  S.scoutJobs.push(j);
  S.searches = S.searches || [];
  S.searches.unshift({ id: j.id, sid, sn: s.name, target: tgt, f: j.f, start: S.date, end: j.end, done: false, pids: [], est: {} });
  if (S.searches.length > 20) S.searches.length = 20;
  return `${s.name} ${Game.scoutTgtName(tgt)} bölgesine gönderildi. ${pl.days} gün boyunca aradığın profile uyan oyuncuları raporlayacak.`;
};
Game.cancelScout = function (jid) { const S = Game.S; S.scoutJobs = S.scoutJobs.filter(j => j.id !== jid); const se = (S.searches || []).find(x => x.id === jid); if (se && !se.done) { se.done = true; se.cut = true; } };
function estOf(p, s, f) {
  const ref = Game.refCA(); const seed = (p.id % 97) / 97 - 0.5, seed2 = (p.id % 89) / 89 - 0.5;
  const eCA = p.ca + seed * (24 - s.a.jud) * 1.1, ePA = Math.max(eCA, p.pa + seed2 * (28 - s.a.jpo) * 1.4);
  const o = [starOf(eCA, ref), starOf(ePA, ref)];
  if (f && f.role && Game.roleStars) o.push(Game.roleStars(p, f.role, f.pos && f.pos.length === 2 && f.pos !== 'GK' ? f.pos : p.pos));
  return o;
}
Game.scoutDaily = function () {
  const S = Game.S; if (!S.scoutJobs) return;
  for (const j of S.scoutJobs.slice()) {
    const s = S.staff.sct.find(x => x.id === j.sid); if (!s) { Game.cancelScout(j.id); continue; }
    if (j.type === 'player') { if (S.date >= j.end) { Game.cancelScout(j.id); const p = Game.P(j.target); if (p) makeReport(p, s, true); } continue; }
    if (j.max == null) { j.max = 6; j.pids = j.pids || []; }
    const se = (S.searches || []).find(x => x.id === j.id);
    const step = Math.max(2, Math.round(((Date.parse(j.end) - Date.parse(j.start)) / 864e5 || 30) / (j.max + 1)));
    if ((j.next ? S.date >= j.next : dowSeed(S.date, s)) && j.found < j.max) {
      const cand = leagueCandidates(j, s);
      if (cand.length) { const p = cand[Math.floor(rnd() * Math.min(cand.length, 3))]; const r = makeReport(p, s, false, j); j.found++; j.pids.push(p.id); S.known[p.id] = Math.max(S.known[p.id] || 0, 40);
        if (se) { se.pids.push(p.id); se.est[p.id] = estOf(p, s, j.f); se.rep = (se.rep || 0) + 1; } }
      j.next = Game.addDays(S.date, Math.max(2, step + Math.floor(rnd() * 3) - 1));
    }
    if (S.date >= j.end) {
      if (se) se.done = true; Game.cancelScout(j.id); const lgs = tgtLeagues(j.target);
      for (const lid of lgs) for (const cid of Game.L(lid).clubs) for (const pid of Game.C(cid).players) S.known[pid] = Math.max(S.known[pid] || 0, (lgs.length > 3 ? 25 : 35) + s.a.jud);
      // izlediği diğer uygun oyuncuları da listeye ekle (kısa notlarla)
      const more = leagueCandidates(j, s).slice(0, 18);
      if (se) { for (const p of more) if (!se.est[p.id]) { se.pids.push(p.id); se.est[p.id] = estOf(p, s, j.f); S.known[p.id] = Math.max(S.known[p.id] || 0, 45); } se.done = true; se.endD = S.date; }
      const nm = Game.scoutTgtName(j.target), crit = Game.scoutCrit(j.f);
      Game.mail(s.name, `${nm} gözlemi tamamlandı`, `${nm} görevimi tamamladım. Aradığın profil: <b>${crit}</b>. <b>${j.found} oyuncu</b> için ayrıntılı rapor yazdım, ${Math.max(0, (se ? se.pids.length : 0) - j.found)} oyuncuyu da kısa notlarla listeye ekledim. Hepsini Transfer › Gözlem raporları ekranında görebilirsin.`, 'scout', { search: j.id });
    }
  }
};
Game.scoutCrit = function (f) {
  f = f || {}; const PN = Object.assign({ any: 'Tüm mevkiler', GK: 'Kaleci', D: 'Defans', M: 'Orta saha', A: 'Hücum' }, { CB: 'Stoper', LB: 'Sol bek', RB: 'Sağ bek', DM: 'Ön libero', CM: 'Merkez orta saha', AM: 'Ofansif orta saha', LM: 'Sol orta saha', RM: 'Sağ orta saha', LW: 'Sol kanat', RW: 'Sağ kanat', ST: 'Santrfor' });
  const a = [PN[f.pos || 'any'] || f.pos]; if (f.role) a.push(Game.roleName(f.role)); if (f.maxAge) a.push(f.maxAge + ' yaş altı'); if (f.maxVal) a.push('en fazla €' + f.maxVal + 'M');
  if (f.foot === 'L') a.push('sol ayaklı'); else if (f.foot === 'R') a.push('sağ ayaklı'); a.push(f.mode === 'pot' ? 'gelecek vadeden' : f.mode === 'bal' ? 'dengeli' : 'hazır oyuncu');
  return a.join(', ');
};
function dowSeed(d, s) { const n = +d.slice(8) + s.id.length; return n % 5 === 0; }
function posOk(p, f) {
  if (!f.pos || f.pos === 'any') return true;
  if (f.pos.length === 1 || f.pos === 'GK') return UI_grp(p.pos) === f.pos || (f.pos === 'GK' && p.pos === 'GK');
  return p.pos === f.pos || DB.posFit(p, f.pos) >= 0.88;
}
function leagueCandidates(j, s) {
  const S = Game.S; const ref = Game.refCA(); const f = j.f || {};
  const seen = new Set(S.reports.map(r => r.pid)); (j.pids || []).forEach(id => seen.add(id));
  const lgs = tgtLeagues(j.target); const regC = NAT_N[s.region]; const home = lgs.some(l => Game.L(l).country === regC);
  const noise = home ? 0.7 : 1.15; const out = [];
  for (const lid of lgs) for (const cid of Game.L(lid).clubs) { if (cid === S.club) continue; for (const pid of Game.C(cid).players) { const p = Game.P(pid); if (!p || seen.has(pid)) continue; const age = Game.age(p);
    if (!posOk(p, f)) continue; if (f.maxAge && age > f.maxAge) continue; if (f.minAge && age < f.minAge) continue;
    if (f.maxVal && Game.marketValue(p) > f.maxVal * 1e6 * 1.15) continue;
    if (f.foot && f.foot !== 'any' && p.foot !== f.foot && p.foot !== 'B') continue;
    // gözlemci kendi algısıyla değerlendirir
    const pe = p.ca + (rnd() - 0.5) * (22 - s.a.jud) * noise, po = p.pa + (rnd() - 0.5) * (26 - s.a.jpo) * noise;
    const atL = f.anyReach ? 'ok' : Game.attainable(p).lvl;
    let score = (atL === 'no' ? -40 : atL === 'hard' ? -6 : 0) + (f.mode === 'pot' ? po - ref + (age < 22 ? 8 : 0) : f.mode === 'bal' ? (pe + po) / 2 - ref + (age < 24 ? 3 : 0) : pe - ref);
    // takım seviyesinin çok üstü gerçekçi değil; yaşlı oyuncular listeyi doldurmasın, ideal yaş 21-29
    { const ex = (f.mode === 'pot' ? po : pe) - ref; if (ex > 12) score -= (ex - 12) * 0.7; }
    if (f.mode !== 'pot') score -= age >= 34 ? 14 + (age - 34) * 4 : age >= 31 ? (age - 30) * 3.5 : 0; else if (age >= 29) score -= (age - 28) * 4;
    if (age >= 21 && age <= 28) score += 3;
    if (f.role && Game.roleScore) { const all = Object.values(p.a); const avg = all.reduce((t, v) => t + v, 0) / all.length; score += (Game.roleScore(p, f.role) - avg) * 2.2;
      // içe kat eden roller ters ayağı sever
      if (['if', 'iw'].includes(f.role)) { if ((f.pos === 'RW' || f.pos === 'RM') && p.foot === 'L') score += 4; if ((f.pos === 'LW' || f.pos === 'LM') && p.foot === 'R') score += 4; } }
    // ulaşılamayacak yıldızlar listenin başını kaplamasın
    if (!f.maxVal) { const mv = Game.marketValue(p), bud = Math.max(1e6, Game.myClub().budget); const lvlV = Math.max(4e5, (Game.refValue ? Game.refValue() : 0)); if (mv > Math.max(bud * 3, lvlV * 3)) continue; if (mv > Math.max(bud * 1.5, lvlV * 1.5)) score -= Math.min(32, 6 + Math.log2(mv / Math.max(bud * 1.5, lvlV * 1.5)) * 8); }
    if (score > -10) out.push([p, score]); } }
  return out.sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
function UI_grp(pos) { return pos === 'GK' ? 'GK' : /CB|LB|RB/.test(pos) ? 'D' : /DM|CM|AM|LM|RM/.test(pos) ? 'M' : 'A'; }

const PROS = {
  pac: 'Çok hızlı, geride boşluk bulduğunda durdurulamıyor', acc: 'İlk adımları çok seri', sta: 'Maç boyu tempo düşürmüyor', str: 'İkili mücadelede çok güçlü', agi: 'Çevik, dar alanda dönebiliyor',
  pas: 'Pas kalitesi yüksek, oyunu iyi dağıtıyor', vis: 'Oyun görüşü üst seviye, kilit pasları görüyor', fin: 'Bitiricilik konusunda soğukkanlı', lsh: 'Uzaktan şutları tehlikeli', dri: 'Top sürme ve çalımda etkili', fir: 'İlk kontrolü çok temiz', cro: 'Ortaları isabetli', hea: 'Hava toplarında etkili', tck: 'Zamanlaması iyi müdahaleler yapıyor', mar: 'Adam markajında disiplinli',
  pos: 'Pozisyon alışı çok iyi', dec: 'Doğru kararlar veriyor', cmp: 'Baskı altında sakin', wor: 'Çok çalışkan, takım için koşuyor', ldr: 'Doğal bir lider', cnc: 'Konsantrasyonu yüksek', ant: 'Oyunu önceden okuyor', otb: 'Topsuz koşuları zekice', tea: 'Takım oyununa uyumlu', agg: 'Mücadeleci', bra: 'Cesur', det: 'Hırslı, kazanmak istiyor',
  ref: 'Refleksleri çok iyi', han: 'Topu güvenli tutuyor', oo: 'Birebirlerde başarılı', aer: 'Hava toplarına iyi çıkıyor', cmd: 'Ceza sahasına hükmediyor', kic: 'Oyun kurulumuna katkı veren ayaklar',
};
const CONS = { pac: 'Hız konusunda sınırlı', sta: 'Dayanıklılığı maç sonlarında düşüyor', str: 'Fiziksel olarak hafif', pas: 'Pas yüzdesi düşük', dec: 'Karar verme konusunda tutarsız', cmp: 'Baskı altında hata yapabiliyor', fir: 'İlk kontrolü zaman zaman kaçıyor', fin: 'Bitiricilikte istikrarsız', tck: 'Müdahalelerinde geç kalabiliyor', pos: 'Pozisyon hataları yapıyor', cnc: 'Konsantrasyon kayıpları yaşıyor', wor: 'Savunmaya katkısı sınırlı', hea: 'Hava toplarında zayıf', han: 'Topu ellerinden kaçırabiliyor', cmd: 'Ceza sahası hakimiyeti zayıf' };
// ulaşılabilirlik: oyuncu gelmek ister mi, bonservis ve maaş kulübün imkânlarına uyar mı
Game.attainable = function (p) {
  const S = Game.S, me = Game.myClub(); const intr = Game.interest ? Game.interest(p, S.club) : 0.5;
  const budget = Math.max(0, me.budget); const price = p.club ? Game.askingPrice(p) : 0;
  const ck = Game._attC; let room; if (ck && ck.d === S.date && ck.c === S.club) room = ck.room; else { const wages = Game.squad(S.club).reduce((t, q) => t + q.wage, 0) + (Game.staffWages ? Game.staffWages() : 0); room = Math.max(0, me.wageBudget - wages); Game._attC = { d: S.date, c: S.club, room }; }
  const wage = Game.wageDemand ? Game.wageDemand(p, S.club) : p.wage;
  const why = [];
  if (intr < 0.25) why.push('kulübümüze gelmeyi düşünmez'); if (p.club && price > budget * 1.5 + 2e5) why.push('bonservisi bütçemizin çok üstünde'); if (wage > room * 1.6 + wage * 0.25 && wage > 2000) why.push('maaş beklentisi bizim için çok yüksek');
  const lvl = why.length ? 'no' : (intr < 0.45 || (p.club && price > budget) || wage > room) ? 'hard' : 'ok';
  return { lvl, why, intr, price, wage };
};
function makeReport(p, s, direct, job) {
  const S = Game.S; const ref = Game.refCA(); const age = Game.age(p);
  // gözlemcinin hatası: değerlendirme yeteneğine bağlı, oyuncu bazında sabit (aynı gözlemci aynı yanılgıyı yapar)
  const seed = (p.id % 97) / 97 - 0.5, seed2 = (p.id % 89) / 89 - 0.5;
  const eCA = p.ca + seed * (24 - s.a.jud) * 1.1, ePA = Math.max(eCA, p.pa + seed2 * (28 - s.a.jpo) * 1.4);
  const cur = starOf(eCA, ref), pot = starOf(ePA, ref);
  const prof = DB.PROF[p.pos] || DB.PROF.CM; const keys = Object.keys(p.a).filter(k => (prof[k] || 0) >= 0.4 || ['wor', 'det', 'dec'].includes(k));
  const sorted = keys.sort((a, b) => p.a[b] * (0.5 + (prof[b] || 0.3)) - p.a[a] * (0.5 + (prof[a] || 0.3)));
  const pros = sorted.filter(k => PROS[k] && p.a[k] >= 13).slice(0, 3).map(k => PROS[k]);
  const cons = keys.filter(k => CONS[k] && p.a[k] <= 10 && (prof[k] || 0) >= 0.35).sort((a, b) => p.a[a] - p.a[b]).slice(0, 2).map(k => CONS[k]);
  if (p.ps && p.ps.prof >= 15) pros.push('Çok profesyonel, gelişimi garanti gibi'); if (p.ps && p.ps.prof <= 6) cons.push('Profesyonelliği sorgulanır, gelişimi riskli');
  if (p.ps && p.ps.tmp <= 6) cons.push('Sinirli mizaçlı, kart görmeye yatkın'); if (p.inj) cons.push('Şu an sakat');
  const ask = p.club ? Game.askingPrice(p) : 0; const wage = Game.wageDemand ? Game.wageDemand(p, S.club) : p.wage;
  const fit = cur >= 3.5 ? 'İlk 11 için ciddi bir aday' : cur >= 2.5 ? 'Rotasyon oyuncusu olur' : pot >= 3.5 ? 'Geleceğe yatırım' : 'Kadromuza katkısı sınırlı';
  const priceOk = ask <= Game.myClub().budget;
  const score = Math.max(cur, pot * 0.85 - (age > 24 ? 0.5 : 0));
  const grade = score >= 4 ? 'A' : score >= 3.2 ? 'B' : score >= 2.5 ? 'C' : 'D';
  const att = p.club !== S.club ? Game.attainable(p) : { lvl: 'ok', why: [] };
  let rec = { A: 'Kesinlikle almalıyız', B: 'Alınmalı', C: 'Takip edilmeli', D: 'Önermiyorum' }[grade];
  let fitT = fit;
  if (att.lvl === 'no' && grade <= 'C') { rec = grade <= 'B' ? 'Kaliteli ama bize gelmesi gerçekçi değil' : 'Ulaşılabilir değil'; fitT = 'Oyuncu ' + att.why.join(', ') + '. Şu an için peşine düşmemizi önermem'; }
  else if (att.lvl === 'hard' && grade === 'A') { rec = 'Çok iyi ama zor bir transfer'; fitT = fit + '. İkna etmek ve bütçeyi zorlamak gerekir'; }
  const interest = Game.interest ? Game.interest(p, S.club) : 0.5;
  const rep = { id: S.id++, pid: p.id, sid: s.id, sn: s.name, date: S.date, cur, pot, jid: job ? job.id : null, role: job && job.f.role ? job.f.role : null, rs: job && job.f.role && Game.roleStars ? Game.roleStars(p, job.f.role, job.f.pos && job.f.pos.length === 2 && job.f.pos !== 'GK' ? job.f.pos : p.pos) : null, pros: pros.slice(0, 4), cons: cons.slice(0, 3), grade, rec, fit: fitT, att: att.lvl, ask, wage, interest, priceOk, club: p.club, conf: Math.round(40 + s.q * 3) };
  S.reports = [rep].concat(S.reports.filter(r => r.pid !== p.id)).slice(0, 220);
  S.known[p.id] = Math.max(S.known[p.id] || 0, 55 + Math.round(s.q * 2.2));
  if (!job || (grade <= 'B' && att.lvl !== 'no')) Game.mail(s.name, `Gözlem raporu: ${p.name}`, `${p.name} (${age}, ${p.pos}${p.club ? ', ' + Game.C(p.club).name : ''}) için raporum hazır. Değerlendirmem: <b>${rec}</b>. ${fitT}.`, direct ? 'scout' : 'scoutL', { pid: p.id, rid: rep.id });
  return rep;
}
Game.makeReport = makeReport;
Game.reportOf = pid => (Game.S.reports || []).find(r => r.pid === pid);
Game.NAT_N = NAT_N; Game.REGIONS = REGIONS;

// ---------------- yardımcı antrenör görüşleri ----------------
Game.asstAdvice = function () {
  const S = Game.S; if (!S.club) return [];
  const st = S.staff.asst; const q = st ? st.q : 4; const out = [];
  const xi = Game.myXI(); const slots = E.FORMATIONS[S.tactic.formation];
  // mevki dışı oyuncular
  xi.forEach((p, i) => { if (!p) return; const pos = E.SLOT_POS[slots[i]]; const fit = DB.posFit(p, pos); if (fit < 0.75 && q > 5) out.push({ t: `${p.name} ${E.POSN[pos]} mevkisinde verimli olamaz (uyum %${Math.round(fit * 100)}).`, k: 'warn' }); });
  const tired = xi.filter(p => p && p.cond < 75); if (tired.length) out.push({ t: `${tired.map(p => p.name).join(', ')} yorgun görünüyor, rotasyon düşünülebilir.`, k: 'warn' });
  const fam = Game.familiarity(); if (fam.form < 0.6) out.push({ t: `Takım ${S.tactic.formation} dizilişine henüz alışmadı (%${Math.round(fam.form * 100)}). Antrenmanda taktik odağı işe yarar.`, k: 'info' });
  if (fam.sp < 0.5 && q > 8) out.push({ t: 'Duran toplarda organizasyonumuz zayıf. Bir hafta duran top çalışması öneririm.', k: 'info' });
  const unhappy = Game.squad(S.club).filter(p => p.morale < 35); if (unhappy.length) out.push({ t: `${unhappy.slice(0, 3).map(p => p.name).join(', ')} mutsuz. Birebir konuşmak iyi olabilir.`, k: 'warn' });
  const fresh = Game.squad(S.club).filter(p => Game.avail(p) && !xi.includes(p) && p.formAvg >= 7.2); if (fresh.length && q > 9) out.push({ t: `${fresh[0].name} son maçlarda çok iyi, ilk 11'i hak ediyor.`, k: 'good' });
  if (!out.length) out.push({ t: 'Kadro ve taktik dengeli görünüyor. Böyle devam hocam.', k: 'good' });
  return out.slice(0, 5);
};
Game.asstMonthly = function () {
  const S = Game.S; const st = S.staff.asst; if (!st) return;
  const sq = Game.squad(S.club).filter(p => (p.devLog || []).length);
  const up = sq.map(p => [p, p.devLog.slice(-2).reduce((s, x) => s + x.v, 0)]).sort((a, b) => b[1] - a[1]);
  const best = up.filter(x => x[1] > 0).slice(0, 3), worst = up.filter(x => x[1] < 0).slice(-2);
  if (!best.length && !worst.length) return;
  Game.mail(st.name, 'Aylık gelişim raporu', `${best.length ? `Antrenmanlarda en çok gelişenler: <b>${best.map(x => x[0].name).join(', ')}</b>. ` : ''}${worst.length ? `Düşüş yaşayanlar: <b>${worst.map(x => x[0].name).join(', ')}</b>, yaş ya da forma süresi etkili olabilir. ` : ''}Antrenör ekibimizin kalitesi gelişimi doğrudan etkiliyor.`, 'staffR');
};

// kariyer başlangıcı / iş değişikliği: yeni kulübün ekibini kur
const _take = Game.takeJob;
Game.takeJob = function (cid) { const r = _take.apply(this, arguments); if (Game.S.club) { Game.S.reports = []; Game.S.known = {}; Game.initClubStaff(Game.S.club); } return r; };
// eski kayıtlar
Game.ensureStaff = function () { const S = Game.S; if (S && S.club && !S.staff) Game.initClubStaff(S.club); if (S) { S.reports = S.reports || []; S.known = S.known || {}; S.scoutJobs = S.scoutJobs || []; } };
})();
(function () { const G = window.Game; const _load = G.load; G.load = async function () { const ok = await _load.apply(this, arguments); if (ok) G.ensureStaff(); return ok; }; })();

// Antrenman sistemi: haftalık takvim, günde 3 seans, maç günleri, hazır programlar ve dengeli gelişim.
(function () {
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = Math.random;
const dowOf = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7; // Pzt=0

const CAT = {
  fiz: { n: 'Fiziksel', c: '#E8894B' },
  tek: { n: 'Teknik', c: '#4FA3E3' },
  tak: { n: 'Taktik', c: '#9A86F0' },
  mac: { n: 'Maç', c: '#E5BE4A' },
  sos: { n: 'Takım ve zihin', c: '#E36FA3' },
  dinl: { n: 'Dinlenme', c: '#43C080' },
};
// a: özellik ağırlıkları (oyuncu birikimi), f: takım uyumu kazancı, load: yük (negatif = toparlar), mor: moral
const SESS = [
  { k: 'end', c: 'fiz', n: 'Dayanıklılık', d: 'Tempolu koşular ve aralıklı yüklenmeler. Maç sonu düşüşü azaltır.', load: 3, a: { sta: 3, nat: 1, wor: 1 } },
  { k: 'spd', c: 'fiz', n: 'Sürat ve çeviklik', d: 'Kısa sprintler, yön değiştirme ve ivmelenme drilleri.', load: 3, a: { pac: 2, acc: 2, agi: 2, bal: 1 } },
  { k: 'gym', c: 'fiz', n: 'Kuvvet salonu', d: 'Ağırlık, gövde ve sıçrama çalışmaları.', load: 2, a: { str: 3, jmp: 2, bal: 1 } },
  { k: 'rondo', c: 'tek', n: 'Rondo ve pas', d: 'Dar alanda tek-iki dokunuş pas, baskı altında topu saklama.', load: 1.5, a: { pas: 2, fir: 2, tec: 1, cmp: 1 }, f: { poss: 0.006 } },
  { k: 'fin', c: 'tek', n: 'Bitiricilik', d: 'Ceza sahası içi vuruşlar, birebirler, ilk direk koşuları.', load: 1.5, a: { fin: 3, cmp: 1, otb: 1, lon: 1 } },
  { k: 'wing', c: 'tek', n: 'Kanat ve orta', d: 'Bindirme, orta açma ve ceza sahasına koşu zamanlaması.', load: 2, a: { cro: 3, dri: 1, hea: 1, otb: 1 } },
  { k: 'dri', c: 'tek', n: 'Top sürme ve birebir', d: 'Dar alanda top sürme, aldatma hareketleri, adam eksiltme.', load: 2, a: { dri: 3, tec: 1, agi: 1, fla: 1 } },
  { k: 'gk', c: 'tek', n: 'Kaleci çalışması', d: 'Refleks, pozisyon alma, yüksek top ve oyun kurma. Diğer oyuncular hafif tempoda çalışır.', load: 1, gk: true, a: { ref: 3, han: 2, oo: 1, aer: 1, cmd: 1, kic: 1 } },
  { k: 'shape', c: 'tak', n: 'Diziliş ve roller', d: 'Gölge oyun: diziliş, oyuncu rolleri ve mesafeler oturur.', load: 1.5, a: { pos: 1, tea: 2, dec: 1 }, f: { form: 0.010 } },
  { k: 'attp', c: 'tak', n: 'Hücum organizasyonu', d: 'Oyun kurma kalıpları, üçüncü adam koşuları, son bölge.', load: 2, a: { otb: 2, vis: 2, dec: 1 }, f: { poss: 0.009, form: 0.003 } },
  { k: 'defo', c: 'tak', n: 'Savunma organizasyonu', d: 'Hat savunması, ofsayt çizgisi, markaj devri.', load: 2, a: { pos: 2, mar: 2, cnc: 1 }, f: { press: 0.008, form: 0.003 } },
  { k: 'press', c: 'tak', n: 'Pres ve geçiş', d: 'Top kaybı sonrası karşı pres, baskı tetikleri, hızlı dönüşler.', load: 3, a: { wor: 2, ant: 2, tck: 1, sta: 1 }, f: { press: 0.010 } },
  { k: 'sp', c: 'tak', n: 'Duran toplar', d: 'Korner ve frikik rutinleri, savunmada adam paylaşımı.', load: 1, a: { cor: 2, fk: 2, hea: 1, jmp: 1 }, f: { sp: 0.016 } },
  { k: 'video', c: 'tak', n: 'Video analizi', d: 'Kendi maçlarımızın ve rakibin incelenmesi. Yorgunluk yaratmaz.', load: 0, a: { dec: 2, ant: 1, pos: 1 }, f: { form: 0.004, press: 0.002, poss: 0.002 } },
  { k: 'opp', c: 'mac', n: 'Rakip hazırlığı', d: 'Sıradaki rakibin zaafları üzerine çalışma. Maça 3 gün ve daha az kala yapılırsa maçta küçük avantaj verir.', load: 1, prep: true, f: { form: 0.002 } },
  { k: 'game', c: 'mac', n: 'Antrenman maçı', d: 'Kendi içinde tam saha maç: her alana biraz katkı, yükü yüksek.', load: 3.5, a: { dec: 1, cnc: 1, tea: 1, fir: 1 }, f: { form: 0.004, poss: 0.004, press: 0.004 } },
  { k: 'ment', c: 'sos', n: 'Zihinsel hazırlık', d: 'Spor psikoloğuyla odak, soğukkanlılık ve baskı yönetimi.', load: 0, a: { cmp: 2, cnc: 2, det: 1 }, mor: 0.4 },
  { k: 'bond', c: 'sos', n: 'Takım kaynaşması', d: 'Takım yemeği veya ortak etkinlik. Moral ve takım içi uyum artar, gelişim katkısı yok.', load: -0.5, mor: 1.3, harm: 0.5 },
  { k: 'walk', c: 'dinl', n: 'Hafif açılma', d: 'Maç günü sabahı kısa aktivasyon ve esneme.', load: -1 },
  { k: 'rec', c: 'dinl', n: 'Toparlanma', d: 'Havuz, masaj ve esneme. Kondisyon daha hızlı toparlanır.', load: -2 },
  { k: 'rest', c: 'dinl', n: 'Dinlenme', d: 'Serbest zaman. Kondisyon hızla toparlanır, moral biraz artar.', load: -3, mor: 0.15 },
];
const MATCH = { k: 'match', c: 'mac', n: 'Maç', fixed: true, load: 0 };
const SB = {}; for (const s of SESS) SB[s.k] = s; SB.match = MATCH;
const SLOTS = ['Sabah', 'Öğleden sonra', 'Akşam'];
const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
const DAYS3 = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cts', 'Paz'];

const R = ['rest', 'rest', 'rest'];
const PLANS = [
  { k: 'bal', n: 'Dengeli hafta', d: 'Her alana eşit zaman. Sezon içi standart program.', w: [['rec', 'video', 'rest'], ['end', 'rondo', 'shape'], ['spd', 'fin', 'defo'], ['press', 'attp', 'ment'], ['gym', 'wing', 'sp'], ['game', 'rec', 'bond'], R] },
  { k: 'tac', n: 'Taktik yoğun', d: 'Yeni diziliş veya oyun planı oturtmak için. Uyum hızla artar.', w: [['video', 'shape', 'rec'], ['shape', 'attp', 'rondo'], ['defo', 'press', 'video'], ['shape', 'sp', 'attp'], ['defo', 'rondo', 'video'], ['game', 'video', 'rec'], R] },
  { k: 'phys', n: 'Fiziksel yükleme', d: 'Hazırlık dönemi için. Kondisyon ve fizik gelişir; yorgunluk ve sakatlık riski yüksek.', w: [['end', 'gym', 'rec'], ['spd', 'end', 'rondo'], ['gym', 'press', 'rec'], ['end', 'spd', 'game'], ['gym', 'rondo', 'rec'], ['game', 'end', 'rec'], ['rest', 'rest', 'bond']] },
  { k: 'att', n: 'Hücum haftası', d: 'Bitiricilik, kanat oyunu ve hücum kalıpları ön planda.', w: [['video', 'rondo', 'rec'], ['fin', 'wing', 'attp'], ['dri', 'fin', 'rondo'], ['attp', 'spd', 'ment'], ['fin', 'wing', 'sp'], ['game', 'rec', 'bond'], R] },
  { k: 'def', n: 'Savunma haftası', d: 'Savunma organizasyonu ve pres ön planda. Gol yemeye başlayan takımlar için.', w: [['video', 'defo', 'rec'], ['defo', 'press', 'gym'], ['press', 'defo', 'video'], ['defo', 'spd', 'ment'], ['sp', 'defo', 'rondo'], ['game', 'rec', 'bond'], R] },
  { k: 'dev', n: 'Gelişim odaklı', d: 'Bireysel beceri ve fizik ağırlıklı. Genç kadrolar için.', w: [['rec', 'video', 'ment'], ['fin', 'dri', 'gym'], ['spd', 'wing', 'rondo'], ['end', 'dri', 'fin'], ['gym', 'rondo', 'sp'], ['game', 'rec', 'ment'], R] },
  { k: 'light', n: 'Yoğun fikstür', d: 'Haftada iki maç oynarken. Yük düşük, toparlanma öncelikli.', w: [['rec', 'video', 'rest'], ['rondo', 'shape', 'rec'], ['video', 'sp', 'rest'], ['rondo', 'attp', 'rec'], ['defo', 'video', 'ment'], ['rec', 'bond', 'rest'], R] },
];
const AUTO = { md: ['walk', 'video', 'match'], after: ['rec', 'rec', 'rest'], before: ['opp', 'sp', 'video'] };

Object.assign(Game, { TR_CAT: CAT, TR_SESS: SESS, TR_SB: SB, TR_SLOTS: SLOTS, TR_DAYS: DAYS, TR_DAYS3: DAYS3, TR_PLANS: PLANS });

Game.trainInit = function () {
  const S = Game.S; const t = S.train = S.train || { ind: {} };
  if (!t.week) { t.week = PLANS[0].w.map(x => x.slice()); t.plan = 'bal'; }
  t.days = t.days || {}; t.hist = t.hist || {}; t.ind = t.ind || {};
  if (t.ma == null) t.ma = true; if (t.dq == null) t.dq = 2;
  return t;
};
Game.weekStart = d => Game.addDays(d, -dowOf(d));
Game.userMatchOn = function (d) { const S = Game.S; if (!S.club) return null; return Game.allFixturesOf(S.club).find(m => m.d === d) || null; };
// günün programı: { s:[3 seans], match, auto, past }
Game.dayPlan = function (d) {
  const S = Game.S, t = Game.trainInit();
  const m = Game.userMatchOn(d);
  if (t.hist[d]) return { s: t.hist[d].slice(), match: m, past: true };
  let s = t.days[d] ? t.days[d].slice() : null; let auto = !s;
  if (m) { s = s || AUTO.md.slice(); s[2] = 'match'; return { s, match: m, auto }; }
  if (!s && t.ma) {
    if (Game.userMatchOn(Game.addDays(d, -1))) s = AUTO.after.slice();
    else if (Game.userMatchOn(Game.addDays(d, 1))) s = AUTO.before.slice();
  }
  return { s: s || t.week[dowOf(d)].slice(), match: null, auto };
};
Game.dayLoad = s => s.reduce((a, k) => a + ((SB[k] || {}).load || 0), 0);
Game.loadTxt = l => l <= 0 ? 'Dinlenme' : l <= 3 ? 'Hafif' : l <= 6 ? 'Orta' : l <= 8 ? 'Yoğun' : 'Aşırı';
Game.loadCol = l => l <= 0 ? '#43C080' : l <= 3 ? '#8FD16A' : l <= 6 ? '#E5BE4A' : l <= 8 ? '#E8894B' : '#E5534B';
Game.recMult = l => clamp(1.4 - l * 0.08, 0.35, 1.85);

// bir günü işler (o gün biterken, maç oynandıktan sonra)
Game.trainDay = function (d) {
  const S = Game.S; if (!S.club) return;
  const t = Game.trainInit(); const pl = Game.dayPlan(d); const s = pl.s;
  t.hist[d] = s.slice(); delete t.days[d];
  // eski kayıtları temizle (son 70 gün)
  const cut = Game.addDays(d, -70); for (const k in t.hist) if (k < cut) delete t.hist[k]; for (const k in t.days) if (k < d) delete t.days[k];
  const load = Game.dayLoad(s);
  S._trLoad = load; S._trMult = Game.recMult(load);
  const sq = Game.squad(S.club); const fit = sq.filter(p => !p.inj);
  const k0 = (0.7 + (S.trainFac || 10) / 33);
  const sQ = r => Game.sQ ? Game.sQ(r) : 10;
  const mForm = (0.75 + sQ('asst') / 40) * Game.mM('tac', 0.3), mPress = 0.8 + (sQ('asst') + sQ('def')) / 100, mSp = 0.7 + sQ('sp') / 33;
  const f = S.fam, fm = S.tactic.formation; let dev = 0;
  for (const k of s) {
    const x = SB[k]; if (!x || x.fixed) continue;
    if (x.f) {
      // azalan verim: uyum yükseldikçe her seansın katkısı küçülür
      const dm = v => 0.5 * Math.max(0.08, 1.05 - (v || 0.4));
      if (x.f.form) f.form[fm] = clamp((f.form[fm] || 0.4) + x.f.form * k0 * mForm * dm(f.form[fm]), 0, 1);
      if (x.f.poss) f.poss = clamp(f.poss + x.f.poss * k0 * mForm * dm(f.poss), 0, 1);
      if (x.f.press) f.press = clamp(f.press + x.f.press * k0 * mPress * dm(f.press), 0, 1);
      if (x.f.sp) f.sp = clamp(f.sp + x.f.sp * k0 * mSp * dm(f.sp), 0, 1);
    }
    if (x.a) { dev++;
      const ks = Object.keys(x.a);
      for (const p of fit) {
        const gk = p.pos === 'GK';
        if (x.gk && !gk) continue;
        const tx = p.tx = p.tx || {};
        for (const a of ks) { if (gk && !x.gk && !GK_OK.has(a)) continue; if (!gk && DB.GKA.includes(a)) continue; tx[a] = (tx[a] || 0) + x.a[a]; }
      }
    }
    if (x.mor) for (const p of sq) p.morale = clamp(p.morale + x.mor, 0, 100);
    if (x.harm) S.harmony = clamp((S.harmony || 60) + x.harm, 0, 98);
    if (x.prep) { const nx = Game.nextUserMatch(); if (nx && nx.d >= d && nx.d <= Game.addDays(d, 3)) { const opp = nx.h === S.club ? nx.a : nx.h; S.prepAmt = Math.min(0.025, (S.prepFor === opp ? S.prepAmt || 0 : 0) + 0.009); S.prepFor = opp; } }
  }
  if (load >= 8.5) for (const p of sq) p.morale = clamp(p.morale - 0.6, 0, 100);
  if (S.restNext && !pl.match) { for (const p of sq) p.cond = clamp(p.cond + 6, 20, 100); S.restNext = false; }
  // uyum yavaşça unutulur
  const dec = x => x - (x - 0.45) * 0.003;
  f.poss = dec(f.poss); f.press = dec(f.press); f.sp = dec(f.sp); if (f.form[fm]) f.form[fm] = dec(f.form[fm]);
  // özellik birikimi azalır (son haftalar önemli)
  for (const p of sq) if (p.tx) for (const a in p.tx) { p.tx[a] *= 0.975; if (p.tx[a] < 0.2) delete p.tx[a]; }
  t.dq = t.dq * 0.97 + dev * 0.03;
};
const GK_OK = new Set(['sta', 'pac', 'acc', 'agi', 'str', 'jmp', 'bal', 'dec', 'cmp', 'cnc', 'ant', 'pas', 'fir', 'det', 'pos', 'tea', 'wor', 'nat']);
// antrenman sakatlıkları (dailyUpdate içinde çağrılır, böylece kondisyoner etkisi uygulanır)
Game.trainInjuries = function (load) {
  const S = Game.S; if (!S.club || load <= 4) return;
  const base = 0.00026 * Math.pow(load - 4, 1.35) * (1.5 - (S.trainFac || 10) / 20);
  for (const p of Game.squad(S.club)) {
    if (p.inj) continue;
    const pr = base * (p.cond < 65 ? 1.7 : 1) * (Game.age(p) > 31 ? 1.3 : 1);
    if (rnd() < pr) { p.inj = 3 + Math.floor(rnd() * 16); Game.mail('Sağlık ekibi', p.name + ' antrenmanda sakatlandı', `${p.name} antrenmanda sakatlandı, yaklaşık <b>${p.inj} gün</b> forma giyemeyecek. Günlük antrenman yükü yüksekti (${Game.loadTxt(load).toLowerCase()}).`, 'med', { pid: p.id }); }
  }
};
// gelişim katsayısı: son haftalarda gelişim seansı sayısı (günde 0-3) → 0.84 ile 1.14 arası
Game.trainDevFac = function () { const t = Game.trainInit(); return clamp(0.8 + t.dq * 0.12, 0.84, 1.14); };
// aylık: yoğun çalışılan özelliğe küçük ek (potansiyel sınırı içinde)
Game.trainBonus = function (p) {
  if (!p.tx || Game.age(p) > 31) return;
  const prof = DB.PROF[p.pos] || DB.PROF.CM;
  for (const a in p.tx) {
    if (p.tx[a] < 45 || p.a[a] == null) continue;
    const cap = Math.round(DB.attrTarget(p.pa, prof[a] != null ? prof[a] : 0.25)) + 2;
    if (p.a[a] < Math.min(20, cap) && rnd() < 0.42) { p.a[a]++; p.tx[a] -= 30; }
  }
};
// bir haftanın beklenen etkisi (UI için)
Game.weekEffect = function (ws) {
  const o = { fiz: 0, tek: 0, tak: 0, sp: 0, mor: 0, load: 0, max: 0, inj: 0, prep: 0 };
  for (let i = 0; i < 7; i++) {
    const p = Game.dayPlan(Game.addDays(ws, i)); const l = Game.dayLoad(p.s); o.load += l; o.max = Math.max(o.max, l);
    if (l > 4) o.inj += 0.00026 * Math.pow(l - 4, 1.35) * 25;
    for (const k of p.s) { const x = SB[k]; if (!x || x.fixed) continue;
      if (x.c === 'fiz') o.fiz++; if (x.c === 'tek') o.tek++;
      if (x.f) o.tak += (x.f.form || 0) + (x.f.poss || 0) + (x.f.press || 0); if (x.f && x.f.sp) o.sp++;
      if (x.mor) o.mor += x.mor; if (x.prep) o.prep++; if (p.match) o.mor += 0; }
  }
  return o;
};
})();

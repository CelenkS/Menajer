/* Menajer — bireysel antrenman: odak, yoğunluk, uygunluk; yardımcı antrenöre devretme (kalitesine göre isabetli/isabetsiz kararlar) */
(function () {
'use strict';
const Game = window.Game, DB = window.DB;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = Math.random;

// odak listesini genişlet ve grupla
const MORE = [
  { k: 'tec', n: 'Teknik ve ilk kontrol', a: ['tec', 'fir', 'fla'] },
  { k: 'spd', n: 'Sürat ve çeviklik', a: ['pac', 'acc', 'agi'] },
  { k: 'str', n: 'Güç ve denge', a: ['str', 'bal', 'jmp'] },
  { k: 'aer', n: 'Hava hakimiyeti', a: ['hea', 'jmp', 'bra'] },
  { k: 'pos', n: 'Pozisyon alma', a: ['pos', 'ant', 'cnc'] },
  { k: 'pres', n: 'Pres ve çalışkanlık', a: ['wor', 'sta', 'agg', 'ant'] },
  { k: 'run', n: 'Topsuz koşu', a: ['otb', 'ant', 'acc'] },
  { k: 'lead', n: 'Liderlik ve kararlılık', a: ['ldr', 'det', 'bra', 'cmp'] },
  { k: 'gkd', n: 'Kaleci oyun kurma', a: ['kic', 'thr', 'pas', 'fir'], gk: 1 },
  { k: 'gka', n: 'Kaleci alan hakimiyeti', a: ['aer', 'cmd', 'com', 'jmp'], gk: 1 },
];
for (const f of MORE) if (!Game.IND_FOCUS.some(x => x.k === f.k)) Game.IND_FOCUS.push(f);
const GRP = { none: 'Genel', fin: 'Hücum', lon: 'Hücum', run: 'Hücum', cro: 'Hücum', dri: 'Teknik', tec: 'Teknik', pas: 'Teknik', sp: 'Teknik', hea: 'Fiziksel', aer: 'Fiziksel', def: 'Savunma', pos: 'Savunma', pres: 'Savunma', phys: 'Fiziksel', spd: 'Fiziksel', str: 'Fiziksel', sta: 'Fiziksel', ment: 'Zihinsel', lead: 'Zihinsel', gk: 'Kaleci', gkd: 'Kaleci', gka: 'Kaleci' };
const GK_ONLY = new Set(['gk', 'gkd', 'gka']);
const GK_SKIP = new Set(['fin', 'lon', 'run', 'cro', 'dri', 'def', 'pres', 'sp', 'hea']);
Game.IND_GRP = GRP;
Game.indFoci = p => Game.IND_FOCUS.filter(f => p.pos === 'GK' ? !GK_SKIP.has(f.k) : !GK_ONLY.has(f.k));

// yoğunluk
const INT = {
  low: { k: 'low', n: 'Hafif', dev: 0.84, dec: 0.88, share: 0.3, cond: 0, inj: 0.75, d: 'Yorgunluk yok, gelişim yavaş. Yaşlı veya sakatlıktan dönen oyuncular için.' },
  norm: { k: 'norm', n: 'Normal', dev: 1, dec: 1, share: 0.45, cond: 0.2, inj: 1, d: 'Dengeli yük.' },
  high: { k: 'high', n: 'Yoğun', dev: 1.16, dec: 1.14, share: 0.6, cond: 0.75, inj: 1.7, d: 'Hızlı gelişim, ama kondisyon düşer ve sakatlık riski artar. Genç ve profesyonel oyuncular için.' },
};
Game.IND_INT = INT;
const indOf = p => (Game.trainInit().ind[p.id] = Game.trainInit().ind[p.id] || {});
Game.indOf = indOf;
Game.indShare = p => (INT[(Game.S.train.ind[p.id] || {}).i || 'norm'] || INT.norm).share;

// odak uygunluğu: mevki için önemli ve gelişime açık özellikler
function rawSuit(p, f) {
  if (!f.a.length) return 0;
  const prof = DB.PROF[p.pos] || DB.PROF.CM; let s = 0;
  for (const k of f.a) { const imp = prof[k] != null ? prof[k] : 0.2; const v = p.a[k] || 10; const room = clamp((19 - v) / 11, 0, 1); s += imp * (0.3 + 0.7 * room); }
  return s / f.a.length;
}
Game.indRank = function (p) {
  const ls = Game.indFoci(p).filter(f => f.k !== 'none').map(f => [f, rawSuit(p, f)]).sort((a, b) => b[1] - a[1]);
  const best = ls.length ? ls[0][1] : 1; return ls.map(([f, s]) => ({ f, s, rel: best > 0 ? s / best : 0 }));
};
Game.indSuit = function (p, fk) {
  if (!fk || fk === 'none') return { rel: 0.62, t: 'Genel', c: 'var(--mu)' };
  const r = Game.indRank(p).find(x => x.f.k === fk); const rel = r ? r.rel : 0.3;
  return rel >= 0.9 ? { rel, t: 'Çok uygun', c: 'var(--win)' } : rel >= 0.75 ? { rel, t: 'Uygun', c: '#A6D66B' } : rel >= 0.58 ? { rel, t: 'Az verimli', c: 'var(--warn)' } : { rel, t: 'Verimsiz', c: 'var(--loss)' };
};
const effOf = (p, fk) => { const r = Game.indSuit(p, fk).rel; return !fk || fk === 'none' ? 0.95 : 0.62 + r * 0.5; };
Game.indEff = effOf;

// yoğunluk için doğru tercih
function idealInt(p) {
  const age = Game.age(p), prof = p.ps ? p.ps.prof : 10;
  if (p.inj) return ['low', 'Sakatlık geçmişi var, yükü düşük tutmak lazım.'];
  if (age >= 31) return ['low', 'Yaşı ilerliyor; ağır yük gerilemeyi hızlandırır.'];
  if (p.cond < 70) return ['low', 'Kondisyonu düşük, önce toparlanmalı.'];
  if (age <= 22 && prof >= 11 && p.pa - p.ca > 8) return ['high', 'Genç ve gelişime açık, yüke dayanabilir.'];
  return ['norm', 'Dengeli bir yük uygun.'];
}
Game.indIdeal = function (p) {
  const r = Game.indRank(p)[0]; const [i, iw] = idealInt(p);
  const weak = r ? r.f.a.filter(k => (p.a[k] || 10) <= 13).map(k => DB.LABEL[k] || k) : [];
  return { f: r ? r.f.k : 'none', i, why: (r ? `${r.f.n}: ${weak.length ? weak.slice(0, 2).join(' ve ') + ' mevkisi için geliştirilmeli.' : 'mevkisinde en çok katkı vereceği alan.'} ` : '') + iw };
};

// ---------------- yardımcı antrenör ----------------
Game.asstSkill = function (kind) {
  const st = (Game.S.staff || {}).asst; if (!st) return 3;
  const a = st.a; return kind === 'team' ? a.tac * 0.55 + a.jud * 0.2 + a.mot * 0.1 + a.fit * 0.15 : a.tac * 0.35 + a.yng * 0.3 + a.jud * 0.35;
};
Game.asstHit = kind => clamp((Game.asstSkill(kind) - 3) / 15, 0.06, 0.94);
Game.asstVerdict = function (kind) {
  const h = Game.asstHit(kind);
  return h >= 0.8 ? ['Çok isabetli', 'var(--win)', 'Kararlarının neredeyse hepsi doğru olur.'] : h >= 0.6 ? ['İsabetli', '#A6D66B', 'Çoğu kararı doğru, arada küçük hatalar yapar.'] : h >= 0.4 ? ['Ortalama', 'var(--warn)', 'Kararlarının bir kısmı verimsiz olur; arada kontrol etmekte fayda var.'] : ['Zayıf', 'var(--loss)', 'Sık hatalı plan yapar. Ya kendin yönet ya da daha iyi bir yardımcı al.'];
};
function asstPick(p) {
  const hit = Game.asstHit('ind'), sk = Game.asstSkill('ind'); const id = Game.indIdeal(p); const rk = Game.indRank(p);
  let f = id.f, i = id.i, ok = true;
  if (rnd() > hit) { ok = false; const span = Math.min(rk.length - 1, 1 + Math.round((20 - sk) / 2.4)); f = rk[1 + Math.floor(rnd() * Math.max(1, span))] ? rk[1 + Math.floor(rnd() * Math.max(1, span))].f.k : f; }
  if (rnd() > hit) i = ['low', 'norm', 'high'][Math.floor(rnd() * 3)];
  return { f, i, ok, why: ok ? id.why : 'Yardımcının tercihi.' };
}
Game.asstAssignInd = function (force) {
  const S = Game.S, t = Game.trainInit(); if (!S.club) return 0; let n = 0;
  for (const p of Game.squad(S.club)) {
    const ind = indOf(p); if (ind.lock) continue;
    if (!force && ind.by === 'asst' && ind.d && Game.addDays(ind.d, 28) > S.date) continue;
    const pk = asstPick(p); if (ind.f !== pk.f || ind.i !== pk.i) n++;
    Object.assign(ind, { f: pk.f, i: pk.i, by: 'asst', d: S.date, why: pk.why });
  }
  return n;
};

// takım programı
Game.asstPlanIdeal = function () {
  const S = Game.S, t = Game.trainInit(); const d = S.date; const all = Game.allFixturesOf(S.club);
  const next7 = all.filter(m => m.hg == null && m.d >= d && m.d <= Game.addDays(d, 7)).length;
  if (next7 >= 2) return ['light', 'Bu hafta iki maç var, yükü düşürüp toparlanmaya ağırlık verdim.'];
  const played = all.filter(m => m.hg != null).sort((a, b) => a.d < b.d ? 1 : -1);
  if (d.slice(5, 7) === '07' && played.filter(m => m.d >= d.slice(0, 4) + '-07-01').length < 3) return ['phys', 'Hazırlık dönemindeyiz, fiziksel temeli şimdi atmalıyız.'];
  const fm = S.tactic.formation; if ((S.fam.form[fm] || 0) < 0.55) return ['tac', 'Oyuncular dizilişe henüz alışamadı, taktik çalışmaya ağırlık verdim.'];
  const l5 = played.slice(0, 5); if (l5.length >= 3) {
    const gf = l5.reduce((s, m) => s + (m.h === S.club ? m.hg : m.ag), 0) / l5.length, ga = l5.reduce((s, m) => s + (m.h === S.club ? m.ag : m.hg), 0) / l5.length;
    if (ga >= 1.8) return ['def', `Son maçlarda maç başı ${ga.toFixed(1)} gol yedik, savunma organizasyonu şart.`];
    if (gf <= 0.8) return ['att', `Son maçlarda maç başı ${gf.toFixed(1)} gol attık, hücum kalıplarını çalışmalıyız.`];
  }
  const sq = Game.squad(S.club); const avg = sq.reduce((s, p) => s + Game.age(p), 0) / Math.max(1, sq.length);
  if (avg < 23.5) return ['dev', 'Kadromuz genç, bireysel gelişime yer açtım.'];
  return ['bal', 'Her alana eşit zaman ayıran dengeli bir hafta planladım.'];
};
Game.asstPlanWeek = function () {
  const S = Game.S, t = Game.trainInit(); if (!S.club) return;
  let [k, why] = Game.asstPlanIdeal(); let ok = true;
  if (rnd() > Game.asstHit('team')) { const ls = Game.TR_PLANS.filter(x => x.k !== k); k = ls[Math.floor(rnd() * ls.length)].k; why = 'Bu hafta bu programı uygun gördüm.'; ok = false; }
  const pl = Game.TR_PLANS.find(x => x.k === k); t.week = pl.w.map(x => x.slice()); t.plan = k; t.ma = true; t.planBy = 'asst'; t.planWhy = why; t.planOk = ok; t.planD = S.date;
  for (const dk in t.days) if (dk >= S.date) delete t.days[dk];
};
Game.setDeleg = function (kind, on) {
  const t = Game.trainInit(); t.deleg = t.deleg || {}; t.deleg[kind] = !!on;
  if (on && kind === 'ind') Game.asstAssignInd(true);
  if (on && kind === 'team') Game.asstPlanWeek();
  if (!on && kind === 'team') t.planBy = null;
};

// haftalık: devredildiyse yardımcı programları günceller
const _weekly = Game.weekly;
Game.weekly = function () {
  _weekly.apply(this, arguments);
  const S = Game.S; if (!S.club || !S.train) return; const t = Game.trainInit(); const dg = t.deleg || {};
  if (dg.team) Game.asstPlanWeek();
  if (dg.ind) {
    const n = Game.asstAssignInd(false);
    if (n >= 3 && (S.staff || {}).asst) Game.mail(S.staff.asst.name, 'Bireysel programlar güncellendi', `${n} oyuncunun bireysel antrenman programını güncelledim. Ayrıntıları Antrenman → Bireysel bölümünde görebilirsin.`, 'staff');
  }
  // yoğun antrenmanın kondisyon ve moral etkisi
  for (const p of Game.squad(S.club)) { const ind = t.ind[p.id]; if (!ind || p.inj) continue; const I = INT[ind.i || 'norm']; p.cond = clamp(p.cond - I.cond * 3, 20, 100); if (ind.i === 'high' && (p.ps ? p.ps.prof : 10) < 9) p.morale = clamp(p.morale - 1.5, 0, 100); }
};
// antrenman sakatlıkları: yoğunluğa göre ek risk
const _tinj = Game.trainInjuries;
Game.trainInjuries = function (load) {
  _tinj.apply(this, arguments);
  const S = Game.S; if (!S.club || load <= 2) return; const t = Game.trainInit();
  for (const p of Game.squad(S.club)) { const ind = t.ind[p.id]; if (!ind || ind.i !== 'high' || p.inj) continue;
    if (rnd() < 0.00022 * load * (Game.age(p) > 29 ? 2 : 1) * (p.cond < 65 ? 2 : 1)) { p.inj = 4 + Math.floor(rnd() * 14); Game.mail('Sağlık ekibi', p.name + ' yoğun bireysel antrenmanda sakatlandı', `${p.name} yoğun bireysel programında sakatlandı, yaklaşık <b>${p.inj} gün</b> forma giyemeyecek.`, 'med', { pid: p.id }); }
  }
};
// gelişim: odak uygunluğu ve yoğunluk çarpanı
const _dev = Game.develop;
Game.develop = function (p, youth) {
  const S = Game.S; if (!S.club || p.club !== S.club) return _dev.apply(this, arguments);
  const old = p.ca; const n0 = (p.devLog || []).length; _dev.apply(this, arguments);
  const d = p.ca - old; if (!d) return;
  const ind = (S.train && S.train.ind[p.id]) || {}; const I = INT[ind.i || 'norm'] || INT.norm;
  if (d > 0) p.ca = clamp(old + d * I.dev * effOf(p, ind.f), 30, Math.max(p.pa, old)); else p.ca = clamp(old + d * I.dec, 30, 199);
  const v = Math.round(p.ca) - Math.round(old); const lg = p.devLog || [];
  if (lg.length > n0) { if (v) lg[lg.length - 1].v = v; else lg.pop(); } else if (v) p.devLog = lg.concat([{ d: S.date, v }]).slice(-24);
};

// özellik değişim kaydı: hangi oyuncu hangi özelliğini ne kadar geliştirdi (aylık + sezonluk)
const _monA = Game.monthly;
Game.monthly = function () {
  const S = Game.S; const list = S.club ? Game.squad(S.club).concat(S.youth || []) : [];
  const snap = new Map(list.map(p => [p, Object.assign({}, p.a)]));
  _monA.apply(this, arguments);
  for (const [p, a0] of snap) {
    const m = {}; let n = 0; for (const k in p.a) { const d = (p.a[k] || 0) - (a0[k] || 0); if (d) { m[k] = d; n++; } }
    if (!p.adv || p.adv.s !== S.season) p.adv = { s: S.season, m: {} };
    for (const k in m) { p.adv.m[k] = (p.adv.m[k] || 0) + m[k]; if (!p.adv.m[k]) delete p.adv.m[k]; }
    if (n) p.adh = (p.adh || []).concat([{ d: S.date, m }]).slice(-12);
  }
};

// ---- duran top sorumluluğu: 'me' | 'asst' | 'sp' (duran top antrenörü) ----
Game.spResp = () => { const t = Game.trainInit(); const v = (t.deleg || {}).sp; return v === 'asst' || v === 'sp' ? v : 'me'; };
Game.spSkill = function (who) {
  const st = Game.S.staff || {}; const s = who === 'sp' ? st.sp : st.asst; if (!s) return 4;
  return who === 'sp' ? s.a.spc * 0.8 + s.a.tac * 0.2 : s.a.spc * 0.55 + s.a.tac * 0.45;
};
// sorumlu kişi kadroya göre kullanıcıları ve korner planını seçer; zayıf antrenör daha kötü seçer (sabit, her hafta değişmez)
Game.spAuto = function (quiet) {
  const S = Game.S; const who = Game.spResp(); if (who === 'me' || !S.club) return null;
  const q = clamp((Game.spSkill(who) - 3) / 15, 0.06, 0.94); const xi = Game.myXI().filter(p => p && p.pos !== 'GK'); if (xi.length < 5) return null;
  const nz = p => (((p.id * 7919) % 11) - 5) * (1 - q) * 0.9;
  const best = k => xi.slice().sort((a, b) => (b.a[k] || 0) + nz(b) - (a.a[k] || 0) - nz(a));
  const sp = S.tactic.sp; const before = JSON.stringify(sp);
  const cr = best('cor'); sp.cornerTakerL = cr[0].id; sp.cornerTakerR = (cr[1] || cr[0]).id; sp.fkTaker = best('fk')[0].id; sp.penTaker = best('pen')[0].id;
  const air = xi.map(p => (p.a.hea || 10) * 0.6 + (p.a.jmp || 10) * 0.4).sort((a, b) => b - a).slice(0, 5); const ar = air.reduce((x, y) => x + y, 0) / air.length;
  const good = q > 0.45; // iyi antrenör kadroya uygun plan kurar
  sp.cornerTarget = !good ? 'mixed' : ar >= 14 ? 'far' : ar >= 12 ? 'spot' : ar >= 10.5 ? 'near' : 'short';
  sp.cornerType = !good ? 'in' : ar >= 14 ? 'out' : 'in';
  const fkb = best('fk')[0]; sp.fkPref = !good ? 'mixed' : (fkb.a.fk || 0) >= 15 ? 'shoot' : (fkb.a.fk || 0) <= 10 ? 'cross' : 'mixed';
  const ch = JSON.stringify(sp) !== before;
  if (ch && !quiet) { const s = (S.staff || {})[who]; if (s) Game.mail(s.name, 'Duran top planı güncellendi', `Kadroya göre duran top kullanıcılarını ve korner planını güncelledim. Kornerleri <b>${Game.shortN(Game.P(sp.cornerTakerL).name)}</b>, frikikleri <b>${Game.shortN(Game.P(sp.fkTaker).name)}</b>, penaltıları <b>${Game.shortN(Game.P(sp.penTaker).name)}</b> kullanacak.`, 'staff'); }
  return ch;
};
Game.setSpResp = function (v) { const t = Game.trainInit(); t.deleg = t.deleg || {}; t.deleg.sp = v === 'me' ? false : v; if (v !== 'me') Game.spAuto(true); };
// duran top antrenörü varsa duran top uyumu daha hızlı oturur
const _wk2 = Game.weekly;
Game.weekly = function () { _wk2.apply(this, arguments); const S = Game.S; if (!S.club || !S.train) return; if (Game.spResp() !== 'me') Game.spAuto(false); };
})();

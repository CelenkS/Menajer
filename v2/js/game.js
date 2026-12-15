/* Menajer — oyun dünyası: takvim, ligler, antrenman, gelişim, moral ve sosyal yapı, basın, transfer, altyapı, kayıt */
(function (G) {
'use strict';
const E = G.Engine, DB = G.DB;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = Math.random;
const pickW = (arr, wf) => { let t = 0; const ws = arr.map(x => { const w = Math.max(0, wf(x)); t += w; return w; }); let r = rnd() * t; for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; };
function addDays(d, n) { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function dow(d) { return new Date(d + 'T12:00:00Z').getUTCDay(); }
function dDiff(a, b) { return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5); }
const TR_MONTH = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const TR_DAY = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
function fmtDate(d, withDay) { const x = new Date(d + 'T12:00:00Z'); return x.getUTCDate() + ' ' + TR_MONTH[x.getUTCMonth()] + ' ' + x.getUTCFullYear() + (withDay ? ', ' + TR_DAY[x.getUTCDay()] : ''); }
function money(v) { const a = Math.abs(v), s = v < 0 ? '-' : ''; if (a >= 1e6) return s + '€' + (a >= 1e8 ? Math.round(a / 1e6) : +(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)) + 'M'; if (a >= 1e3) return s + '€' + Math.round(a / 1e3) + ' bin'; return s + '€' + Math.round(a); }

const STATUS = [
  { k:'star', n:'Yıldız oyuncu', share:0.9 }, { k:'key', n:'Önemli oyuncu', share:0.75 }, { k:'rot', n:'Rotasyon', share:0.45 },
  { k:'sub', n:'Yedek', share:0.2 }, { k:'young', n:'Gelecek vadeden', share:0.12 }
];
const TRAIN_FOCUS = [
  { k:'bal', n:'Dengeli', d:'Her alana biraz zaman ayrılır.' },
  { k:'tac', n:'Taktik', d:'Diziliş ve rollerin oturması hızlanır.' },
  { k:'poss', n:'Topla oyun', d:'Pas oyunu ve topa sahip olma uyumu artar; pas, ilk kontrol gelişir.' },
  { k:'press', n:'Pres ve savunma', d:'Pres ve savunma organizasyonu oturur; top kapma, markaj gelişir.' },
  { k:'sp', n:'Duran top', d:'Korner ve frikik rutinleri oturur.' },
  { k:'att', n:'Hücum', d:'Bitiricilik ve topsuz koşular gelişir.' },
  { k:'phys', n:'Fizik', d:'Dayanıklılık, güç ve hız gelişir; yorgunluk ve sakatlık riski artar.' },
  { k:'prep', n:'Maç hazırlığı', d:'Sıradaki rakibe özel çalışma: maçta küçük bir avantaj.' },
  { k:'rest', n:'Dinlenme', d:'Kondisyon hızla toparlanır, moral biraz artar.' },
];
const IND_FOCUS = [
  { k:'none', n:'Yok', a:[] }, { k:'fin', n:'Bitiricilik', a:['fin','cmp','otb'] }, { k:'pas', n:'Pas ve vizyon', a:['pas','vis','dec'] },
  { k:'dri', n:'Top sürme', a:['dri','tec','agi'] }, { k:'cro', n:'Orta', a:['cro','tec'] }, { k:'hea', n:'Kafa vuruşu', a:['hea','jmp'] },
  { k:'def', n:'Savunma', a:['mar','tck','pos'] }, { k:'phys', n:'Fizik', a:['str','pac','acc'] }, { k:'sta', n:'Dayanıklılık', a:['sta'] },
  { k:'ment', n:'Zihinsel', a:['dec','ant','cnc','cmp'] }, { k:'sp', n:'Duran top', a:['cor','fk','pen'] }, { k:'gk', n:'Kalecilik', a:['ref','han','oo','aer','cmd'] },
  { k:'lon', n:'Uzaktan şut', a:['lon','tec'] }
];

const Game = { W: null, S: null, listeners: [] };
Game.fmtDate = fmtDate; Game.money = money; Game.addDays = addDays; Game.STATUS = STATUS; Game.TRAIN_FOCUS = TRAIN_FOCUS; Game.IND_FOCUS = IND_FOCUS;

// ---------------- dünya yükleme ----------------
// seed verilirse kurgusal dünya üretilir; 'real' yalnızca eski (gerçek veri) kayıtlar içindir
Game.loadWorld = async function (seed) {
  if (seed === undefined) seed = Game.W ? Game.W.seed : (Number(localStorage.getItem('menajer2_seed')) || 20260701);
  if (Game.W && Game.W.seed === seed) return Game.W;
  if (seed === 'real') {
    if (!Game.RAW) { const r = await fetch('data/db.json'); Game.RAW = JSON.stringify(await r.json()); }
    Game.W = DB.build(JSON.parse(Game.RAW)); Game.W.seed = 'real'; return Game.W;
  }
  Game.W = DB.build(WorldGen.gen(seed)); Game.W.seed = seed; return Game.W;
};
Game.newWorld = function () { const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0 || 7; localStorage.setItem('menajer2_seed', seed); Game.W = null; Game.S = null; return Game.loadWorld(seed); };
Game.P = id => Game.W.players[id];
Game.C = id => Game.W.clubs[id];
Game.L = id => Game.W.leagues[id];
Game.myClub = () => Game.W.clubs[Game.S.club];
Game.age = p => DB.ageAt(p.dob, new Date(Game.S ? Game.S.date + 'T12:00:00Z' : DB.START));

// ---------------- kariyer ----------------
Game.newCareer = function (profile, clubId) {
  const W = Game.W;
  const S = Game.S = { onb: { squad: false, tactics: false, training: false }, ver: 2, attrV: 3, seed: W.seed, manager: profile.name, me: { name: profile.name, nat: profile.nat || 'Türkiye', born: profile.born || 1985, past: profile.past, lic: profile.lic, style: profile.style || 'balanced', rep: Game.startRep(profile.past, profile.lic), hist: [], at: Object.assign({}, profile.at || {}), av: Object.assign({}, profile.av || {}), dob: profile.dob || null },
    club: null, unemployed: true, date: '2026-07-01', season: 2026, id: 1, inbox: [], news: [], fixtures: {}, transfers: [], offers: [], shortlist: [], hist: [], trophies: [], apps: [], jobOffers: [],
    tactic: E.DEFAULT_TACTIC(), lineup: null, bench: null, captain: null,
    fam: { form: {}, poss: 0.55, press: 0.55, sp: 0.45 }, train: { focus: 'bal', int: 1, ind: {} },
    board: { conf: 65, exp: null }, fans: 60, harmony: 62, promises: [], youth: [], youthFac: 10, youthRec: 10, trainFac: 10,
    press: { last: null }, status: {}, talkLog: [], prepFor: null, cups: {}, form: [], tenure: {} };
  Game.initStaff();
  Game.makeFixtures();
  Game.setupCups();
  if (clubId) { Game.takeJob(clubId); S.fam.form[S.tactic.formation] = 0.62; S.fam.poss = S.fam.press = 0.42; }
  else Game.vacateSome(), Game.mail('Menajeriniz', 'Kariyerinize hoş geldiniz', `Şu an bir kulübünüz yok. <b>İş merkezi</b>'nden teknik direktörü olmayan kulüplere başvurabilirsiniz. İtibarınız: <b>${Game.repText(S.me.rep)}</b> (${S.me.rep}/100). Sezon boyunca başarısız hocalar kovuldukça yeni kapılar açılacak.`, 'job');
  return S;
};
Game.expectation = function (cid) {
  const c = Game.C(cid), lg = Game.L(c.lg);
  const rank = lg.clubs.map(id => Game.C(id)).sort((a, b) => b.value - a.value).findIndex(x => x.id === cid) + 1;
  const n = lg.clubs.length;
  if (rank === 1) return { k: 'title', n: 'Şampiyonluk', pos: 1 };
  if (rank <= 3) return { k: 'top3', n: 'İlk 3', pos: 3 };
  if (rank <= Math.max(5, Math.round(n * 0.3))) return { k: 'europe', n: lg.tier >= 2 ? 'Üst lige çıkma' : 'Avrupa kupaları', pos: lg.tier >= 2 ? 3 : Math.max(5, Math.round(n * 0.3)) };
  if (rank <= Math.round(n * 0.6)) return { k: 'mid', n: 'Orta sıralar', pos: Math.round(n * 0.6) };
  return { k: 'stay', n: lg.tier >= 2 ? 'Ligde kalmak' : 'Küme düşmemek', pos: n - (lg.tier >= 2 ? 4 : 3) };
};

// ---------------- kadro yardımcıları ----------------
Game.squad = cid => Game.C(cid).players.map(id => Game.P(id)).filter(Boolean);
Game.bestFormation = function (cid) {
  const sq = Game.squad(cid); let best = '4-2-3-1', bv = -1;
  for (const f of ['4-2-3-1', '4-3-3', '4-4-2', '3-5-2', '4-1-4-1', '3-4-3', '5-3-2', '4-3-1-2']) { const xi = Game.pickXI(sq, f); const v = xi.reduce((s, p, i) => s + (p ? p.ca * DB.posFit(p, E.SLOT_POS[E.FORMATIONS[f][i]]) : 0), 0); if (v > bv * 1.01) { bv = v; best = f; } }
  return best;
};
Game.avail = p => p && !p.inj && !p.ban;
Game.pickXI = function (sq, form, opts) {
  const slots = E.FORMATIONS[form]; const used = new Set(); const xi = [];
  const order = slots.map((s, i) => i).sort((a, b) => (slots[a] === 'GK' ? -1 : 0) - (slots[b] === 'GK' ? -1 : 0));
  const res = new Array(11);
  for (const i of order) {
    const code = E.SLOT_POS[slots[i]]; let best = null, bv = -1;
    for (const p of sq) { if (used.has(p.id) || !Game.avail(p)) continue; const v = p.ca * DB.posFit(p, code) * (0.6 + 0.4 * p.cond / 100); if (v > bv) { bv = v; best = p; } }
    if (best) used.add(best.id); res[i] = best;
  }
  return res;
};
Game.myXI = function () {
  // kadroyu teknik direktör belirler: sakat/cezalı oyuncular kendiliğinden çıkarılmaz (yardımcı yalnızca önerir).
  // Sadece kulüpten ayrılan, olmayan ya da iki kez yazılmış oyuncunun yeri doldurulur.
  const S = Game.S, sq = Game.squad(S.club), form = S.tactic.formation;
  let xi = (S.lineup || []).map(id => id && Game.P(id)); const seen = new Set();
  // Kadro hiç kurulmamışsa en iyi 11 seçilir. Kurulmuşsa ayrılan oyuncunun yeri BOŞ kalır (teknik direktör kendisi seçer).
  if (!S.lineup || S.lineup.length !== 11) { xi = Game.pickXI(sq, form); S.lineup = xi.map(p => p && p.id); return xi; }
  xi = Array.from({ length: 11 }, (_, i) => { const p = xi[i]; if (!p || p.club !== S.club || seen.has(p.id)) return null; seen.add(p.id); return p; });
  S.lineup = xi.map(p => p && p.id);
  return xi;
};
// yardımcının önerisi: en uygun 11 ve mevcut kadroyla farkları
Game.assistXI = function () {
  const S = Game.S, form = S.tactic.formation, cur = Game.myXI(), sug = Game.pickXI(Game.squad(S.club), form);
  const ch = []; cur.forEach((p, i) => { const q = sug[i]; if (q && (!p || p.id !== q.id) && !cur.includes(q) || (p && !Game.avail(p) && q && p.id !== q.id)) ch.push({ i, out: p, in: q }); });
  const bad = cur.filter(p => p && !Game.avail(p));
  return { sug, ch, bad };
};
// oyuncu kulüpten ayrılınca yalnızca onun yeri boşalır; kadronun geri kalanı korunur
Game.dropFromXI = function (pid) { const S = Game.S; if (S.lineup) S.lineup = S.lineup.map(id => id === pid ? null : id); if (S.bench) S.bench = S.bench.filter(id => id !== pid); };
// boş/oynayamaz bir yer için en uygun 3 aday (kadrodaki diğerleri hariç)
Game.slotCands = function (i, n) { const S = Game.S, xi = Game.myXI(), ids = new Set(xi.filter(Boolean).map(p => p.id)); const code = E.SLOT_POS[E.FORMATIONS[S.tactic.formation][i]];
  return Game.squad(S.club).filter(p => !ids.has(p.id) && Game.avail(p)).map(p => [p, p.ca * DB.posFit(p, code) * (0.6 + 0.4 * p.cond / 100)]).sort((a, b) => b[1] - a[1]).slice(0, n || 3).map(x => x[0]); };
Game.myBench = function (peek) {
  const S = Game.S, xi = Game.myXI(), ids = new Set(xi.map(p => p && p.id));
  let b = (S.bench || []).map(id => Game.P(id)).filter(p => p && p.club === S.club && !p.ban && !ids.has(p.id));
  if (b.length < 9) { const rest = Game.squad(S.club).filter(p => !ids.has(p.id) && Game.avail(p) && !b.includes(p)).sort((a, c) => c.ca - a.ca); const hasGK = b.some(p => p.pos === 'GK'); if (!hasGK) { const gk = rest.find(p => p.pos === 'GK'); if (gk) b.push(gk); } for (const p of rest) { if (b.length >= 9) break; if (!b.includes(p)) b.push(p); } }
  b = b.slice(0, 9); if (!peek) S.bench = b.map(p => p.id); return b;
};
Game.assignStatuses = function () {
  const S = Game.S, sq = Game.squad(S.club).sort((a, b) => b.ca - a.ca);
  sq.forEach((p, i) => { if (S.status[p.id]) return; const age = Game.age(p); S.status[p.id] = i < 3 ? 'star' : i < 11 ? 'key' : i < 17 ? 'rot' : age <= 21 ? 'young' : 'sub'; });
};

// ---------------- sosyal yapı ----------------
Game.influence = function (p) { const age = Game.age(p); return p.a.ldr * 2.2 + clamp(age - 22, 0, 12) * 1.3 + Math.min(p.caps, 80) / 8 + (p.ca - 100) / 6 + ((Game.S.tenure || {})[p.id] || 0) * 0.5 + (Game.S.captain === p.id ? 6 : 0); };
Game.hierarchy = function () { const sq = Game.squad(Game.S.club); return sq.map(p => ({ id: p.id, inf: Game.influence(p) })).sort((a, b) => b.inf - a.inf).map((x, i) => Object.assign(x, { tier: i < 3 ? 'Takım lideri' : i < 7 ? 'Etkili oyuncu' : 'Diğer' })); };
Game.teamMorale = function () {
  const h = Game.hierarchy(); let s = 0, w = 0;
  for (const x of h) { const p = Game.P(x.id); const k = x.tier === 'Takım lideri' ? 3 : x.tier === 'Etkili oyuncu' ? 1.8 : 1; s += p.morale * k; w += k; }
  return Math.round(s / Math.max(1, w));
};
Game.moodOf = function (p) {
  // oyuncunun mutluluk faktörleri
  const S = Game.S, f = [];
  const st = S.status[p.id] || 'rot', exp = (STATUS.find(x => x.k === st) || STATUS[2]).share;
  const recent = (p.recentMins || []).slice(-5); const share = recent.length ? recent.reduce((a, b) => a + b, 0) / (recent.length * 90) : exp;
  if (recent.length >= 3) { if (share < exp - 0.3) f.push({ t: 'Forma süresinden memnun değil', v: -14 }); else if (share < exp - 0.15) f.push({ t: 'Daha fazla süre istiyor', v: -6 }); else if (share >= exp) f.push({ t: 'Forma süresinden memnun', v: 4 }); }
  const prom = S.promises.find(x => x.pid === p.id && !x.done);
  if (prom && prom.broken) f.push({ t: 'Verilen sözün tutulmadığını düşünüyor', v: -18 });
  const left = (p.contract || 2027) - Game.seasonYear();
  if (left <= 0 && Game.age(p) < 32) f.push({ t: 'Sözleşmesi bitiyor, geleceği belirsiz', v: -5 });
  if (p.wantAway) f.push({ t: 'Transfer olmak istiyor', v: -12 });
  if (p.talkBoost) f.push({ t: p.talkBoost > 0 ? 'Menajerle konuşması iyi geçti' : 'Menajerin sözlerine kırıldı', v: p.talkBoost });
  const form = p.formAvg || 0; if (form >= 7.3) f.push({ t: 'İyi oynadığını düşünüyor', v: 6 }); else if (form && form < 6.2) f.push({ t: 'Kötü formdan rahatsız', v: -5 });
  const tm = Game.teamResults(); if (tm > 0.6) f.push({ t: 'Takımın gidişatından memnun', v: 5 }); else if (tm < 0.3) f.push({ t: 'Kötü sonuçlardan rahatsız', v: -6 });
  return f;
};
Game.teamResults = function () { const r = (Game.S.form || []).slice(-6); if (!r.length) return 0.5; return r.reduce((s, x) => s + (x === 'G' ? 1 : x === 'B' ? 0.4 : 0), 0) / r.length; };
Game.updateMorale = function () {
  const S = Game.S, h = Game.hierarchy();
  for (const x of h) {
    const p = Game.P(x.id); const f = Game.moodOf(p); const target = clamp(62 + f.reduce((s, y) => s + y.v, 0) + (S.harmony - 60) * 0.25, 5, 98);
    p.morale = Math.round(p.morale + (target - p.morale) * 0.35);
    if (p.talkBoost) p.talkBoost = Math.round(p.talkBoost * 0.6) || 0;
  }
  // mutsuz liderler uyumu düşürür
  const unhappyLeaders = h.filter(x => x.tier !== 'Diğer' && Game.P(x.id).morale < 35);
  const happy = h.filter(x => x.tier !== 'Diğer' && Game.P(x.id).morale > 70).length;
  S.harmony = clamp(Math.round(S.harmony + (Game.teamResults() - 0.45) * 6 - unhappyLeaders.length * 3 + happy * 0.6), 5, 98);
  if (unhappyLeaders.length && rnd() < 0.3) { const p = Game.P(unhappyLeaders[0].id); Game.mail('Yardımcı antrenör', p.name + ' huzursuz', `Hocam, takım liderlerinden <b>${p.name}</b> mutsuz: ${Game.moodOf(p).filter(z => z.v < 0).map(z => z.t.toLowerCase()).join(', ') || 'genel bir huzursuzluk var'}. Diğer oyuncular onu dinliyor; bu durum soyunma odasına yayılabilir. Onunla konuşmanızı öneririm.`, 'staff', { pid: p.id }); }
};

// ---------------- fikstür ve takvim ----------------
Game.seasonYear = () => { const d = Game.S.date; return +d.slice(0, 4) + (d.slice(5, 7) >= '07' ? 1 : 0); };
function roundRobin(ids) {
  const t = ids.slice(); if (t.length % 2) t.push(null);
  const n = t.length, rounds = [];
  for (let r = 0; r < n - 1; r++) { const m = []; for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; if (a != null && b != null) m.push(r % 2 ? [b, a] : [a, b]); } rounds.push(m); t.splice(1, 0, t.pop()); }
  return rounds;
}
Game.makeFixtures = function () {
  const S = Game.S, W = Game.W, y = S.season;
  S.fixtures = {};
  for (const lg of Object.values(W.leagues)) {
    const ids = lg.clubs.slice().sort(() => rnd() - 0.5);
    let rounds = roundRobin(ids);
    if (ids.length <= 24) rounds = rounds.concat(rounds.map(r => r.map(([a, b]) => [b, a])));
    // tarihler: cumartesiler (+ gerekirse çarşambalar), kış arası
    const dates = [];
    let d = y + '-08-15'; while (dow(d) !== 6) d = addDays(d, 1);
    const end = (y + 1) + '-05-30';
    const sats = []; for (let x = d; x <= end; x = addDays(x, 7)) { if (x >= y + '-12-24' && x <= (y + 1) + '-01-09') continue; sats.push(x); }
    if (rounds.length <= sats.length) { const step = sats.length / rounds.length; for (let i = 0; i < rounds.length; i++) dates.push(sats[Math.floor(i * step)]); }
    else { const extra = rounds.length - sats.length; const all = sats.slice(); for (let i = 0; i < extra; i++) all.push(addDays(sats[Math.floor((i + 0.5) * sats.length / extra)], -3)); all.sort(); for (let i = 0; i < rounds.length; i++) dates.push(all[i]); }
    S.fixtures[lg.id] = rounds.map((r, i) => r.map(([h, a]) => ({ r: i + 1, d: dates[i], h, a, hg: null, ag: null })));
  }
};
Game.firstMatchDate = function () { const m = Game.nextUserMatch(); return m && m.d; };
Game.nextUserMatch = function () {
  const S = Game.S; if (!S.club) return null;
  return Game.allFixturesOf(S.club).find(m => m.hg == null && m.d >= S.date) || null;
};
Game.table = function (lid) {
  const S = Game.S, lg = Game.L(lid); const T = {};
  const fx0 = (S.fixtures[lid] || []); const ids = fx0.length ? [...new Set(fx0.flat().flatMap(m => [m.h, m.a]))] : lg.clubs;
  ids.forEach(id => T[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] });
  for (const r of S.fixtures[lid] || []) for (const m of r) {
    if (m.hg == null) continue; const h = T[m.h], a = T[m.a]; if (!h || !a) continue;
    h.p++; a.p++; h.gf += m.hg; h.ga += m.ag; a.gf += m.ag; a.ga += m.hg;
    if (m.hg > m.ag) { h.w++; a.l++; h.pts += 3; h.form.push('G'); a.form.push('M'); } else if (m.hg < m.ag) { a.w++; h.l++; a.pts += 3; h.form.push('M'); a.form.push('G'); } else { h.d++; a.d++; h.pts++; a.pts++; h.form.push('B'); a.form.push('B'); }
  }
  return Object.values(T).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || Game.C(x.id).name.localeCompare(Game.C(y.id).name, 'tr'));
};
Game.zones = function (lid) {
  const lg = Game.L(lid), n = lg.clubs.length;
  const hasT2 = Object.values(Game.W.leagues).some(l => l.top === lid);
  if (lg.tier >= 2) { const z = [{ from: 1, to: 2, k: 'up', n: 'Üst lige çıkış' }, { from: 3, to: 3, k: 'up2', n: 'Üst lige çıkış (3.)' }]; if (hasT2) z.push({ from: n - 2, to: n, k: 'down', n: 'Küme düşme' }); return z; }
  const z = [{ from: 1, to: 1, k: 'cl', n: 'Şampiyon' }];
  if (n >= 16) z.push({ from: 2, to: 4, k: 'eu', n: 'Avrupa kupaları' });
  if (hasT2) z.push({ from: n - 2, to: n, k: 'down', n: 'Küme düşme' });
  return z;
};

// ---------------- maç hazırlığı ----------------
Game.aiTeam = function (cid, forMatch) {
  const sq = Game.squad(cid); const c = Game.C(cid);
  Game.clubForm(cid);
  const xi = Game.pickXI(sq, c.form);
  const ids = new Set(xi.map(p => p && p.id));
  const bench = sq.filter(p => !ids.has(p.id) && Game.avail(p)).sort((a, b) => b.ca - a.ca).slice(0, 9);
  return { cid, form: c.form, xi, bench };
};
Game.teamRating = function (xi, form) {
  let s = 0, n = 0; xi.forEach((p, i) => { if (!p) { s += 40; n++; return; } const fit = DB.posFit(p, E.SLOT_POS[E.FORMATIONS[form][i]]); s += p.ca * (0.75 + 0.25 * fit) * (0.85 + 0.15 * p.cond / 100) * (0.94 + 0.12 * p.morale / 100); n++; });
  return s / Math.max(1, n);
};
function mkEnginePlayer(p) { return Object.assign({}, p, { a: p.a, morale: p.morale, cond: p.cond, sn: shortN(p.name), num: p.num, posFit: code => DB.posFit(p, code), ca: p.ca }); }
function shortN(n) { const p = String(n).split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; }
Game.shortN = shortN;
Game.buildMatch = function (fx, opts) {
  const S = Game.S, userHome = fx.h === S.club;
  const mkSide = (cid) => {
    const c = Game.C(cid);
    if (cid === S.club) {
      let xi = Game.myXI().slice(), bench = Game.myBench().slice(); const fam = Game.familiarity();
      // cezalı oyuncu oynayamaz: yalnızca bu maç için yedeklerden en uygunu girer (kadron değişmez)
      xi = xi.map((p, i) => { if (p && !p.ban) return p; const code = E.SLOT_POS[E.FORMATIONS[S.tactic.formation][i]]; const pool = bench.filter(q => !q.ban && !q.inj).sort((a, c) => c.ca * DB.posFit(c, code) - a.ca * DB.posFit(a, code)); const r = pool[0]; if (r) { bench.splice(bench.indexOf(r), 1); if (p) Game.mail('Yardımcı antrenör', `${p.name} cezalı`, `${p.name} cezası nedeniyle oynayamıyor. Bu maç için yerine ${r.name} oynayacak.`, 'staff'); } return r || p; });
      const mkU = p => { const e = mkEnginePlayer(p); if (p.inj) { e.inj = false; e.playInj = p.inj; e.cond = Math.min(e.cond, 68); } return e; };
      return { club: cid, name: c.name, short: c.name, color: c.color, ai: false, tactic: JSON.parse(JSON.stringify(S.tactic)), players: xi.map(mkU), bench: bench.map(mkU),
        familiarity: fam.overall, famPoss: fam.poss, famPress: fam.press, spFam: (fam.sp - 0.5) * 2.2, spTrain: (fam.sp - 0.5) * 0.12, prep: S.prepFor === (userHome ? fx.a : fx.h) ? (S.prepAmt || 0.02) : 0 };
    }
    const t = Game.aiTeam(cid, true); const tac = Game.aiTactic(cid, userHome ? fx.h : fx.a, t.form, cid === fx.h);
    return { club: cid, name: c.name, short: c.name, color: c.color, ai: true, tactic: tac, players: t.xi.map(mkEnginePlayer), bench: t.bench.map(mkEnginePlayer), familiarity: 0.85, famPoss: 0.8, famPress: 0.8 };
  };
  const h = mkSide(fx.h), a = mkSide(fx.a);
  // forma çakışması: renkler birbirine yakınsa deplasman takımı ikinci rengini, o da yakınsa beyaz/siyah giyer
  const rgb = x => { const n = parseInt(String(x).slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const dist = (x, y) => { const A = rgb(x), B = rgb(y); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
  if (dist(h.color, a.color) < 140) { const alt = Game.C(fx.a).color2; a.color = alt && dist(h.color, alt) >= 140 ? alt : (dist(h.color, '#F5F5F5') >= 140 ? '#F5F5F5' : '#16181C'); }
  return new E.Match(h, a, Object.assign({ seed: (Date.now() ^ (fx.h * 31 + fx.a)) >>> 0, ko: !!fx.ko && !fx.lp, agg: Game.aggFor(fx), neutral: !!fx.neutral, homeAdv: Game.homeAdv ? Game.homeAdv(fx) : 1.025 }, opts || {}));
};
Game.familiarity = function () {
  const S = Game.S, f = S.fam; const form = f.form[S.tactic.formation] || 0.4;
  return { form, poss: f.poss, press: f.press, sp: f.sp, overall: clamp(form * 0.5 + f.poss * 0.25 + f.press * 0.25, 0.3, 1) };
};
// taktik değişince ilgili uyum düşer
Game.onTacticChange = function (prev, next) {
  const f = Game.S.fam;
  if (prev.formation !== next.formation) { f.form[next.formation] = f.form[next.formation] || 0.35; }
  const possKeys = ['passing', 'tempo', 'width', 'approach', 'focus', 'gkDist'], pressKeys = ['lineHeight', 'engagement', 'pressing', 'offsideTrap', 'tightMark', 'counterPress'];
  const n1 = possKeys.filter(k => prev[k] !== next[k]).length, n2 = pressKeys.filter(k => prev[k] !== next[k]).length;
  f.poss = clamp(f.poss - n1 * 0.04, 0.3, 1); f.press = clamp(f.press - n2 * 0.045, 0.3, 1);
  if (JSON.stringify(prev.sp) !== JSON.stringify(next.sp)) f.sp = clamp(f.sp - 0.06, 0.25, 1);
};

// ---------------- maç sonucu işleme ----------------
Game.applyResult = function (fx, res, isUser) {
  const S = Game.S; fx.hg = res.hg; fx.ag = res.ag; if (res.pens) fx.pens = res.pens; if (res.et) fx.et = true;
  if (fx.lp && S.cups[fx.comp]) { const pz = Game.EURO[S.cups[fx.comp].prizeK].prize; if (res.hg > res.ag) Game.C(fx.h).balance += pz.win; else if (res.hg < res.ag) Game.C(fx.a).balance += pz.win; else { Game.C(fx.h).balance += pz.draw; Game.C(fx.a).balance += pz.draw; } } fx.ev = res.events ? res.events.filter(e => e.type === 'goal' || e.type === 'card' || e.type === 'injury').map(e => ({ t: e.type, s: e.side, n: e.sn || e.name, m: e.min, c: e.card })) : res.goals;
  [res.players && res.players[0], res.players && res.players[1]].forEach((list, side) => {
    if (!list) return; const cid = side ? fx.a : fx.h;
    for (const r of list) {
      const p = Game.P(r.id); if (!p) continue;
      const cs = (p.cs = p.cs || {})[fx.comp] = (p.cs || {})[fx.comp] || { apps: 0, goals: 0, ast: 0, rsum: 0 }; cs.apps++; cs.goals += r.goals; cs.ast += r.ast; cs.rsum += r.rating;
      p.st.apps++; p.st.mins += r.mins; p.st.goals += r.goals; p.st.ast += r.ast; p.st.rsum += r.rating; p.st.yc += r.yc; if (r.red) { p.st.rc++; p.ban = (p.ban || 0) + 1; }
      if (p.st.yc && p.st.yc % 5 === 0 && r.yc) p.ban = (p.ban || 0) + 1;
      p.cond = r.cond; p.sharp = clamp((p.sharp || 70) + r.mins / 15, 0, 100);
      if (r.inj) p.inj = Math.max(p.inj || 0, r.inj);
      p.form = (p.form || []).concat([r.rating]).slice(-6); p.formAvg = p.form.reduce((a, b) => a + b, 0) / p.form.length;
      if (cid === S.club) { p.recentMins = (p.recentMins || []).concat([r.mins]).slice(-6); }
    }
    if (cid === S.club) { const played = new Set(list.map(r => r.id)); for (const p of Game.squad(cid)) if (!played.has(p.id) && Game.avail(p)) p.recentMins = (p.recentMins || []).concat([0]).slice(-6); }
  });
  // cezaları bir maç düşür (oynamayanlar)
  for (const cid of [fx.h, fx.a]) for (const p of Game.squad(cid)) if (p.ban && !(res.players || [[], []]).some(l => l.some(r => r.id === p.id && r.red))) { p.banServe = (p.banServe || 0) + 1; if (p.banServe >= 1) { p.ban = Math.max(0, p.ban - 1); p.banServe = 0; } }
  if (isUser) {
    const my = fx.h === S.club ? [res.hg, res.ag] : [res.ag, res.hg];
    let r = my[0] > my[1] ? 'G' : my[0] < my[1] ? 'M' : 'B';
    if (r === 'B' && res.pens) { const mp = fx.h === S.club ? [res.pens.h, res.pens.a] : [res.pens.a, res.pens.h]; r = mp[0] > mp[1] ? 'G' : 'M'; }
    S.form = (S.form || []).concat([r]).slice(-10);
    // yönetim ve taraftar
    const opp = Game.C(fx.h === S.club ? fx.a : fx.h), me = Game.myClub();
    const exp = (me.rep - opp.rep) / 45 + (fx.h === S.club ? 0.25 : -0.1);
    const delta = (r === 'G' ? 1 : r === 'B' ? 0 : -1) - clamp(exp, -0.8, 0.8) * 0.6;
    S.board.conf = clamp(Math.round(S.board.conf + delta * 3.5), 0, 100);
    S.fans = clamp(Math.round(S.fans + delta * 4 + (my[0] - my[1]) * 0.6), 0, 100);
    for (const p of Game.squad(S.club)) p.morale = clamp(p.morale + (r === 'G' ? 5 : r === 'B' ? 0 : -5), 0, 100);
    // maçın uyuma katkısı
    const f = S.fam, tk = Game.mM('tac', 0.4); const dm = v => 0.55 * Math.max(0.08, 1.05 - (v || 0.4)); f.form[S.tactic.formation] = clamp((f.form[S.tactic.formation] || 0.4) + 0.025 * tk * dm(f.form[S.tactic.formation]), 0, 1); f.poss = clamp(f.poss + 0.012 * tk * dm(f.poss), 0, 1); f.press = clamp(f.press + 0.012 * tk * dm(f.press), 0, 1);
    // gelir
    if (fx.h === S.club) { const att = Game.attendance ? Game.attendance(fx) : { n: Math.round(me.seats * 0.75) }; const inc = Math.round(att.n * (12 + me.rep * 0.45)); me.balance += inc; S.lastGate = inc; S.lastAtt = { n: att.n, seats: me.seats, d: fx.d, opp: fx.a }; fx.att = att.n; }
    S.prepFor = null; S.prepAmt = 0;
    Game.checkPromises();
  }
};
Game.quickPlay = function (fx) {
  const th = Game.aiTeam(fx.h), ta = Game.aiTeam(fx.a);
  const mk = (t) => ({ rating: Game.teamRating(t.xi, t.form), players: t.xi.filter(Boolean).map((p, i) => { const g = E.slotGroup(E.FORMATIONS[t.form][i]); const fw = { ST: 5, W: 3, AM: 3, WM: 1.6, CM: 1.3, DM: 0.5, FB: 0.45, CB: 0.5, GK: 0 }[g]; const aw = { AM: 3, W: 2.8, WM: 2.2, CM: 1.8, ST: 1.5, FB: 1.3, DM: 0.8, CB: 0.3, GK: 0.05 }[g]; return { id: p.id, w: fw * Math.pow(p.a.fin / 10, 2), aw: aw * (p.a.pas + p.a.vis) / 20, p }; }) });
  const H = mk(th), A = mk(ta);
  const r = E.quickSim(H, A);
  let pens = null, et = false;
  if (fx.ko && !fx.lp) { const agg = Game.aggFor(fx) || [0, 0];
    if (r.hg + agg[0] === r.ag + agg[1]) { et = true; const r2 = E.quickSim(H, A); const eh = Math.random() < 0.3 ? Math.min(r2.hg, 1) : 0, ea = Math.random() < 0.3 ? Math.min(r2.ag, 1) : 0; r.hg += eh; r.ag += ea; for (let i = 0; i < eh; i++) r.goals.push({ side: 0, pid: (r2.goals.find(g => g.side === 0) || {}).pid, min: 91 + Math.floor(Math.random() * 29) }); for (let i = 0; i < ea; i++) r.goals.push({ side: 1, pid: (r2.goals.find(g => g.side === 1) || {}).pid, min: 91 + Math.floor(Math.random() * 29) });
      if (r.hg + agg[0] === r.ag + agg[1]) { let h = 0, a = 0; for (let i = 0; i < 5; i++) { if (Math.random() < 0.76) h++; if (Math.random() < 0.76) a++; } while (h === a) { if (Math.random() < 0.76) h++; if (Math.random() < 0.76) a++; } pens = { h, a }; } } }
  const pl = (T, side) => T.players.map(x => { const g = r.goals.filter(e => e.side === side && e.pid === x.id).length, a = r.goals.filter(e => e.side === side && e.ast === x.id).length; const won = side ? r.ag > r.hg : r.hg > r.ag; const conc = side ? r.hg : r.ag; return { id: x.id, mins: 90, rating: Math.round(clamp(6.3 + g * 1 + a * 0.6 + (won ? 0.35 : -0.15) - (x.p.pos === 'GK' || x.p.pos === 'CB' ? conc * 0.2 : 0) + (rnd() - 0.5) * 1.1, 4.5, 10) * 10) / 10, goals: g, ast: a, yc: rnd() < 0.11 ? 1 : 0, red: rnd() < 0.004, inj: rnd() < 0.012 ? 3 + Math.floor(rnd() * 25) : 0, cond: Math.round(clamp(x.p.cond - 25 - rnd() * 10, 30, 100)) }; });
  const res = { hg: r.hg, ag: r.ag, pens, et, players: [pl(H, 0), pl(A, 1)], goals: r.goals.map(g => { const p = Game.P(g.pid); return { t: 'goal', s: g.side, n: p ? shortN(p.name) : '', m: g.min }; }) };
  Game.applyResult(fx, res, false);
};

// ---------------- günlük akış ----------------
Game.todayUserMatch = function () { const m = Game.nextUserMatch(); return m && m.d === Game.S.date ? m : null; };
Game.advanceDay = function () {
  const S = Game.S;
  if (Game.todayUserMatch()) return { blocked: 'match' };
  const d = S.date;
  for (const m of Game.matchesOn(d)) if (m.hg == null && m.h !== S.club && m.a !== S.club) Game.quickPlay(m);
  Game.cupProgress();
  if (S.club && Game.trainDay) Game.trainDay(d);
  S.date = Game.addDays(d, 1);
  Game.dailyUpdate();
  if (dow(S.date) === 1) Game.weekly();
  if (S.date.slice(8) === '01') Game.monthly();
  if (S.date.slice(5) === '03-15' && S.club) Game.youthIntake();
  if (S.date.slice(5) === '06-01') Game.seasonEnd();
  if (S.date.slice(5) === '07-01' && +S.date.slice(0, 4) > S.season) Game.newSeason();
  if (Game.inWindow()) Game.aiTransfers();
  Game.checkApps(); Game.jobOfferCheck(); if (Game.poachCheck) Game.poachCheck();
  S.jobOffers = (S.jobOffers || []).filter(o => o.until >= S.date);
  Game.transferDaily && Game.transferDaily();
  if (S.club) { Game.offerCheck(); Game.pressCheck(); }
  // maç günü: yardımcı kadro önerisini gönderir (kadroya dokunmaz)
  if (S.club && Game.todayUserMatch()) { try { const a = Game.assistXI(); if (a.ch.length || a.bad.length) { const li = a.ch.slice(0, 8).map(c => `<li>${c.out ? c.out.name + (Game.avail(c.out) ? '' : c.out.ban ? ' (cezalı)' : ' (sakat)') : 'Boş mevki'} → ${c.in.name}</li>`).join('');
    Game.mail('Yardımcı antrenör', 'Maç kadrosu için önerim', `Hocam, bugünkü maç için kadroya bir göz attım.${a.bad.length ? ' ' + a.bad.map(p => p.name).join(', ') + ' şu an hazır değil.' : ''} Önerdiğim değişiklikler:<ul>${li}</ul>Karar sizin; kadroyu ben değiştirmedim.`, 'staff', { xiSug: 1 }); } } catch (e) {} }
  return {};
};
Game.inWindow = function () { const md = Game.S.date.slice(5); return (md >= '07-01' && md <= '09-01') || (md >= '01-01' && md <= '02-01'); };
Game.dailyUpdate = function () {
  const S = Game.S, W = Game.W;
  const has = !!S.club;
  for (const p of Object.values(W.players)) {
    if (!p.club) continue;
    const mine = has && p.club === S.club;
    let rec = 6 + (p.a.sta || 10) * 0.35 - Math.max(0, Game.age(p) - 30) * 0.4;
    if (mine) rec = rec * (S._trMult || 1) - Math.max(0, (S._trLoad || 0) - 3) * 1.1;
    p.cond = clamp(p.cond + rec, 20, 100);
    if (p.inj > 0) { p.inj--; if (p.inj === 0 && mine) Game.mail('Sağlık ekibi', p.name + ' iyileşti', `${p.name} sakatlığını atlattı ve antrenmanlara döndü. Maç temposuna ulaşması için biraz süre alması gerekebilir.`, 'med', { pid: p.id }); }
  }
  // kullanıcı oyuncuları antrenmanda sakatlanabilir (günlük yük)
  if (has && Game.trainInjuries) Game.trainInjuries(S._trLoad || 0);
  S._trLoad = 0; S._trMult = 1;
};
Game.weekly = function () {
  const S = Game.S;
  Game.aiBoards();
  for (const c of Object.values(Game.W.clubs)) { if (c.id === S.club) continue; const w = Game.squad(c.id).reduce((s, p) => s + p.wage, 0); c.wages = w; c.balance += Math.round(w * (0.02 + rnd() * 0.1)); }
  if (!S.club) return;
  const me = Game.myClub();
  const f = S.fam, form = S.tactic.formation;
  // kullanılmayan dizilişlerin uyumu yavaşça unutulur
  for (const fm in f.form) if (fm !== form) f.form[fm] = clamp(f.form[fm] - 0.004, 0.3, 1);
  // maaşlar
  { const w = Game.squad(me.id).reduce((s, p) => s + p.wage, 0); me.wages = w; me.balance -= w; }
  me.balance += Math.round(me.wages * 0.62 + me.rep * 4500 * (Game.L(me.lg).tier === 2 ? 0.4 : Game.L(me.lg).tier >= 3 ? 0.15 : 1)); // TV, sponsor, ticari
  Game.updateMorale();
  // söz takibi
  S.tenure = S.tenure || {}; for (const p of Game.squad(S.club)) S.tenure[p.id] = (S.tenure[p.id] || 0) + 1 / 52;
  // yönetim kontrolü
  const played = (S.form || []).length;
  if (S.board.conf < 12 + (10 - me.chair.pat) * 0.6 && played >= 6) { Game.sackUser(); return; }
  else if (S.board.conf < 30 && rnd() < 0.3) Game.mail('Yönetim kurulu', 'Sonuçlardan endişeliyiz', `Hocam, yönetim sonuçlardan memnun değil. Beklenti: <b>${S.board.exp.n}</b>. Gidişat düzelmezse görevinizi sorgulamak zorunda kalacağız.`, 'board');
};
Game.monthly = function () {
  const S = Game.S, W = Game.W;
  for (const p of Object.values(W.players)) Game.develop(p);
  if (S.club && Game.trainBonus) for (const p of Game.squad(S.club)) Game.trainBonus(p);
  // değerler
  for (const p of Object.values(W.players)) { if (!p.club) continue; const lg = (Game.C(p.club) || {}).lg; const v = DB.valueFor(p.ca, p.pa, Game.age(p), lg); const form = p.formAvg ? clamp(1 + (p.formAvg - 6.7) * 0.15, 0.8, 1.25) : 1; p.value = Math.round((p.value * 0.6 + v * 0.4 * form) / 5) * 5; }
  for (const c of Object.values(W.clubs)) c.value = Game.squad(c.id).reduce((s, p) => s + p.value * 1000, 0);
  // altyapı oyuncuları gelişir
  for (const y of S.youth) Game.develop(y, true);
  for (const m of Object.values(W.mgr)) if (S.date.slice(5, 7) === '07') m.age++;
  if (S.club && (S.date.slice(5, 7) === '01' || S.date.slice(5, 7) === '04')) {
    const ex = Game.squad(S.club).filter(p => (p.contract || 0) <= Game.seasonYear());
    if (ex.length) Game.mail('Sportif direktör', 'Sözleşmesi bitecek oyuncular', `Bu sezon sonunda sözleşmesi bitecek oyuncular: <b>${ex.map(p => p.name).join(', ')}</b>. Kalmalarını istediklerinizle oyuncu profilinden sözleşme yenileyin; aksi halde 1 Haziran'da bedelsiz ayrılacaklar.`, 'staff');
  }
};
Game.develop = function (p, youth) {
  const S = Game.S; const age = Game.age(p); const mine = (S.club && p.club === S.club) || youth;
  let d = 0;
  const gap = p.pa - p.ca;
  const prof = (p.ps ? p.ps.prof : 10) / 20;
  if (age <= 23 && gap > 0) {
    const rate = age <= 18 ? 0.05 : age <= 20 ? 0.042 : age <= 22 ? 0.03 : 0.02;
    const minsF = clamp(((p.recentMins || []).reduce((a, b) => a + b, 0) / Math.max(1, (p.recentMins || []).length * 90)) * 0.6 + 0.6, 0.6, 1.3);
    const fac = mine ? (0.75 + S.trainFac / 40 + (youth ? S.youthFac / 60 : 0)) * (Game.trainDevFac ? Game.trainDevFac() : 1) : 0.95;
    d = gap * rate * (0.6 + prof * 0.8) * (youth ? 1.05 : minsF) * fac * (0.7 + rnd() * 0.6);
  } else if (age >= 24 && age <= 28 && gap > 0) d = gap * 0.01 * (0.6 + prof * 0.8) * (rnd() * 1.2);
  else if (age >= 30) d = -(age - 29) * 0.22 * (1.25 - prof * 0.6) * (0.5 + rnd());
  if (!d) return;
  const old = p.ca; p.ca = clamp(p.ca + d, 30, 199); if (p.ca > p.pa) p.pa = p.ca;
  const steps = Math.round(p.ca) - Math.round(old); if (!steps) return;
  if (!mine) { p.a = regenAttrs(p); return; }
  // kullanıcı oyuncusu: bireysel antrenman odağına göre özellik dağıt
  const ind = (S.train.ind[p.id] || {}).f || 'none';
  const focus = (IND_FOCUS.find(x => x.k === ind) || IND_FOCUS[0]).a;
  const prof2 = DB.PROF[p.pos] || DB.PROF.CM;
  const keys = DB.ALL.filter(k => p.pos === 'GK' || !DB.GKA.includes(k));
  const n = Math.abs(steps) * 1.15;
  for (let i = 0; i < n; i++) {
    let k;
    const tx = p.tx ? Object.keys(p.tx).filter(x => keys.includes(x)) : [];
    if (steps > 0 && focus.length && rnd() < (Game.indShare ? Game.indShare(p) : 0.45)) k = focus[Math.floor(rnd() * focus.length)];
    else if (steps > 0 && tx.length && rnd() < 0.4) k = pickW(tx, x => p.tx[x]);
    else k = pickW(keys, x => (prof2[x] || 0.25) + (steps < 0 && ['pac', 'acc', 'sta', 'agi'].includes(x) ? 1.2 * (1 - Math.min(0.5, ((p.tx || {})[x] || 0) / 80)) : 0));
    p.a[k] = clamp(p.a[k] + (steps > 0 ? (rnd() < 0.5 ? 1 : 0) : -(rnd() < 0.5 ? 1 : 0)), 1, 20);
  }
  // mevki eğitimi
  const pos = (S.train.ind[p.id] || {}).pos; if (pos && pos !== p.pos) { p.fit[pos] = clamp((p.fit[pos] || 0.35) + 0.06 + (p.ps ? p.ps.adp : 10) / 400, 0, 1); if (p.fit[pos] >= 0.98) { Game.mail('Antrenör ekibi', p.name + ' yeni mevkisine alıştı', `${p.name} artık ${E.POSN[pos]} mevkisinde rahatça oynayabiliyor.`, 'staff', { pid: p.id }); delete S.train.ind[p.id].pos; } }
};
function regenAttrs(p) { const keep = p.a; const a = Object.assign({}, keep); const prof = DB.PROF[p.pos] || DB.PROF.CM; for (const k of DB.ALL) { if (DB.GKA.includes(k) && p.pos !== 'GK') continue; const imp = prof[k] != null ? prof[k] : 0.25; const target = DB.attrTarget(p.ca, imp); const cur = keep[k] == null ? target : keep[k]; a[k] = clamp(Math.round(cur + (target - cur) * 0.25 + (target > cur ? 0.3 : -0.3)), 1, 20); } return a; }

// ---------------- gelen kutusu ----------------
Game.mail = function (from, title, body, kind, extra) { const S = Game.S; S.inbox.unshift(Object.assign({ id: S.id++, date: S.date, from, title, body, kind: kind || 'n', read: false }, extra || {})); if (S.inbox.length > 200) S.inbox.length = 200; };
Game.news = function (title, body) { const S = Game.S; S.news.unshift({ date: S.date, title, body }); if (S.news.length > 120) S.news.length = 120; };

// ---------------- konuşmalar ----------------
// bağlam: 'pre' (maç öncesi), 'ht' (devre arası), 'ft' (maç sonu). score: [biz, rakip]. fav: beklenti (+ favori)
const TALKS = {
  pre: [ { k:'calm', n:'Sakin olun, kendi oyunumuzu oynayalım', tone:'sakin' }, { k:'expect', n:'Bugün sizden galibiyet bekliyorum', tone:'talepkar' }, { k:'nopress', n:'Baskı yok, keyfini çıkarın', tone:'rahat' }, { k:'fans', n:'Taraftarımız için savaşın!', tone:'tutkulu' }, { k:'respect', n:'Rakibe saygı ama korku yok', tone:'dengeli' } ],
  ht:  [ { k:'praise', n:'Harika gidiyorsunuz, aynen devam', tone:'övgü' }, { k:'calm', n:'Sakin olun, oyun bizim kontrolümüzde', tone:'sakin' }, { k:'demand', n:'Daha fazlasını istiyorum!', tone:'talepkar' }, { k:'angry', n:'Bu performans kabul edilemez!', tone:'sert' }, { k:'believe', n:'Size inanıyorum, çevirebiliriz', tone:'inanç' } ],
  ft:  [ { k:'praise', n:'Gurur duyuyorum, hepinizi tebrik ederim', tone:'övgü' }, { k:'ok', n:'Fena değil ama daha iyisini yapabiliriz', tone:'dengeli' }, { k:'disap', n:'Hayal kırıklığına uğradım', tone:'sert' }, { k:'angry', n:'Utanç verici bir performans!', tone:'sert' }, { k:'head', n:'Başınızı dik tutun, toparlanacağız', tone:'destek' } ]
};
Game.TALKS = TALKS;
Game.talkEffect = function (ctx, k, score, fav, p) {
  // oyuncuya etkisi: [moral değişimi, tepki metni]
  const ps = p.ps || { tmp: 10, prs: 10, prof: 10, amb: 10 };
  const diff = score ? score[0] - score[1] : 0;
  let v = 0;
  const calmish = ps.tmp >= 12, fiery = ps.tmp <= 8, nervous = ps.prs <= 8, big = ps.prs >= 15;
  if (ctx === 'pre') {
    if (k === 'calm') v = nervous ? 8 : fav > 0.4 ? -1 : 3;
    if (k === 'expect') v = fav > 0.3 ? (big ? 7 : nervous ? -6 : 4) : (nervous ? -10 : big ? 3 : -3);
    if (k === 'nopress') v = fav < -0.3 ? (nervous ? 10 : 5) : fav > 0.3 ? -4 : 2;
    if (k === 'fans') v = (Game.S.fans > 60 ? 4 : 1) + (fiery ? 4 : 0) + (calmish ? -1 : 0);
    if (k === 'respect') v = fav < -0.2 ? 5 : 2;
  } else if (ctx === 'ht') {
    if (k === 'praise') v = diff > 0 ? 6 : diff === 0 ? 1 : -6;
    if (k === 'calm') v = diff >= 0 ? 4 : nervous ? 5 : 0;
    if (k === 'demand') v = diff <= 0 ? (big ? 7 : nervous ? -5 : 4) : (fav > 0.3 && diff < 2 ? 3 : -3);
    if (k === 'angry') v = diff < 0 ? (ps.prof >= 14 ? 6 : fiery ? -8 : nervous ? -10 : 2) : -12;
    if (k === 'believe') v = diff < 0 ? 7 : diff === 0 ? 3 : -1;
  } else {
    if (k === 'praise') v = diff > 0 ? 8 : diff === 0 ? 2 : -7;
    if (k === 'ok') v = diff >= 0 ? 2 : 0;
    if (k === 'disap') v = diff < 0 ? (ps.prof >= 13 ? 3 : -3) : diff === 0 && fav > 0.3 ? 2 : -9;
    if (k === 'angry') v = diff < 0 ? (fiery ? -9 : ps.prof >= 15 ? 4 : -4) : -14;
    if (k === 'head') v = diff < 0 ? 6 : 1;
  }
  v += Math.round((rnd() - 0.5) * 4);
  const txt = v >= 7 ? 'Çok motive oldu' : v >= 3 ? 'Motive oldu' : v >= -2 ? 'Etkilenmedi' : v >= -7 ? 'Gergin görünüyor' : 'Tepki gösterdi';
  return [v, txt];
};
Game.doTeamTalk = function (match, ctx, k) {
  const S = Game.S, side = match.teams[0].club === S.club ? 0 : 1, team = match.teams[side];
  const opp = match.teams[1 - side];
  const fav = clamp((Game.teamRating(team.on.map(p => Game.P(p.id)).filter(Boolean), team.tactic.formation) - Game.teamRating(opp.on.map(p => Game.P(p.id)).filter(Boolean), opp.tactic.formation)) / 15 + (side === 0 ? 0.2 : -0.2), -1, 1);
  const score = [team.st.goals, opp.st.goals];
  const reacts = [];
  // liderlerin tepkisi diğerlerini etkiler
  const hi = Game.hierarchy(); const lead = new Set(hi.slice(0, 3).map(x => x.id));
  let leadAvg = 0, ln = 0;
  for (const p of team.on.concat(team.bench)) { if (p.out && !p.subbed) continue; const P0 = Game.P(p.id); if (!P0) continue; const [v, txt] = Game.talkEffect(ctx, k, score, fav, P0); if (lead.has(p.id)) { leadAvg += v; ln++; } reacts.push({ p, v, txt }); }
  leadAvg = ln ? leadAvg / ln : 0;
  for (const r of reacts) { const vv = r.v + (lead.has(r.p.id) ? 0 : leadAvg * 0.3); r.p.morale = clamp(r.p.morale + vv, 0, 100); const P0 = Game.P(r.p.id); if (P0) P0.morale = clamp(P0.morale + vv * 0.5, 0, 100); }
  S.talkLog.push({ date: S.date, ctx, k });
  return reacts;
};
Game.playerTalk = function (pid, k) {
  // bireysel konuşma: övgü, eleştiri, daha fazla iste, forma sözü
  const p = Game.P(pid), ps = p.ps; const f = p.formAvg || 6.6; let v = 0, txt = '';
  if (k === 'praise') { v = f >= 7 ? 8 : f >= 6.6 ? 3 : -4; txt = v > 0 ? 'Övgünüz onu çok mutlu etti.' : 'Formu kötüyken övülmeyi samimi bulmadı.'; }
  if (k === 'crit') { v = f < 6.4 ? (ps.prof >= 13 ? 5 : ps.tmp <= 8 ? -10 : -2) : -9; txt = v > 0 ? 'Eleştirinizi kabul etti, daha çok çalışacağını söyledi.' : 'Eleştiriye sert tepki gösterdi.'; }
  if (k === 'more') { v = ps.amb >= 13 ? 4 : -2; txt = v > 0 ? 'Kendini kanıtlamaya hazır olduğunu söyledi.' : 'Ondan beklentinizi baskı olarak algıladı.'; }
  if (k === 'promise') { v = 9; Game.S.promises.push({ pid, made: Game.S.date, k: 'time', until: addDays(Game.S.date, 42) }); txt = 'Daha fazla forma şansı vereceğiniz sözüne sevindi. 6 hafta içinde sözünüzü tutmanızı bekliyor.'; }
  if (k === 'calm' ) { v = p.wantAway ? (ps.loy >= 12 ? 8 : 2) : 2; if (v >= 8) p.wantAway = false; txt = v >= 8 ? 'Konuşmanız onu ikna etti, takımda kalmaya odaklandı.' : 'Sözlerinizi dinledi ama kafası hâlâ karışık.'; }
  { const mm = Game.mM('man', 0.35); v = Math.round(v > 0 ? v * mm : v * (2 - mm)); }
  p.talkBoost = clamp((p.talkBoost || 0) + v, -20, 20); p.morale = clamp(p.morale + v * 0.6, 0, 100);
  p.lastTalk = Game.S.date;
  return { v, txt };
};
Game.checkPromises = function () {
  const S = Game.S;
  for (const pr of S.promises) { if (pr.done || pr.k === 'keep') continue; const p = Game.P(pr.pid); if (!p || p.club !== S.club) { pr.done = true; continue; }
    const recent = (p.recentMins || []).slice(-4); const share = recent.length ? recent.reduce((a, b) => a + b, 0) / (recent.length * 90) : 0;
    if (share >= 0.5 && recent.length >= 3) { pr.done = true; p.talkBoost = (p.talkBoost || 0) + 6; Game.mail('Yardımcı antrenör', p.name + ' memnun', `${p.name} verdiğiniz forma sözünü tuttuğunuz için mutlu.`, 'staff', { pid: p.id }); }
    else if (S.date > pr.until) { pr.done = true; pr.broken = true; p.morale = clamp(p.morale - 20, 0, 100); p.wantAway = p.ps.loy < 14; S.harmony = clamp(S.harmony - 4, 0, 100); Game.mail('Yardımcı antrenör', p.name + ' sözünüzü tutmadığınızı düşünüyor', `${p.name}, söz verdiğiniz forma şansını alamadığı için çok kırgın${p.wantAway ? ' ve transfer olmak istediğini söyledi' : ''}. Bu durum diğer oyuncuların size güvenini de etkiliyor.`, 'staff', { pid: p.id }); }
  }
};

// ---------------- basın toplantısı ----------------
Game.pressCheck = function () {
  const S = Game.S; const nx = Game.nextUserMatch();
  if (nx && dDiff(S.date, nx.d) === 1 && S.press.last !== nx.d) { S.press.last = nx.d; S.pendingPress = Game.makePress('pre', nx); }
};
Game.makePress = function (ctx, fx) {
  const S = Game.S, opp = Game.C(fx.h === S.club ? fx.a : fx.h), me = Game.myClub();
  const qs = [];
  const tb = Game.table(me.lg); const myPos = tb.findIndex(x => x.id === me.id) + 1; const oppPos = tb.findIndex(x => x.id === opp.id) + 1;
  if (ctx === 'pre') {
    qs.push({ q: `Yarınki ${opp.name} maçı için ne düşünüyorsunuz?`, a: [ { t:'Kazanmak için sahaya çıkacağız, başka bir sonuç düşünmüyoruz.', e:{ team: 4, board: 2, risk: 1 } }, { t:'Zor bir rakip, saygı duyuyoruz ama hazırız.', e:{ team: 2, board: 1 } }, { t:'Baskı onlarda, biz rahatız.', e:{ team: 3, opp: -1 } }, { t:'Yorum yapmayacağım.', e:{ fans: -1 } } ] });
    const star = Game.squad(S.club).sort((a, b) => (b.formAvg || 0) - (a.formAvg || 0))[0];
    if (star) qs.push({ q: `${star.name} son maçlarda nasıl buluyorsunuz?`, a: [ { t:'Harika oynuyor, takımın en önemli parçalarından biri.', e:{ pl: [star.id, 6] } }, { t:'İyi ama daha fazlasını yapabilir.', e:{ pl: [star.id, star.ps.amb >= 13 ? 3 : -4] } }, { t:'Bireysel oyuncular hakkında konuşmayı tercih etmem.', e:{} } ] });
    const unhappy = Game.squad(S.club).filter(p => p.morale < 40).sort((a, b) => Game.influence(b) - Game.influence(a))[0];
    if (unhappy) qs.push({ q: `${unhappy.name} hakkında huzursuzluk haberleri var. Ne diyorsunuz?`, a: [ { t:'Onunla konuştuk, takımın önemli bir parçası.', e:{ pl: [unhappy.id, 7], harmony: 2 } }, { t:'Kimse kulüpten büyük değildir.', e:{ pl: [unhappy.id, -10], board: 2, harmony: -2 } }, { t:'Soyunma odası konuları içeride kalır.', e:{ harmony: 1 } } ] });
    if (oppPos && myPos) qs.push({ q: `Ligde ${myPos}. sıradasınız. Hedefiniz değişti mi?`, a: [ { t:'Hedefimiz şampiyonluk, bunu saklamıyoruz.', e:{ fans: 4, board: myPos <= 3 ? 3 : -3, team: myPos <= 3 ? 3 : -2 } }, { t:'Maç maç bakıyoruz.', e:{ team: 1 } }, { t:`${S.board.exp.n} hedefimizden sapmıyoruz.`, e:{ board: 3 } } ] });
  } else {
    qs.push({ q: 'Maçı nasıl değerlendiriyorsunuz?', a: [ { t:'Oyuncularımla gurur duyuyorum.', e:{ team: 4 } }, { t:'Hatalarımız vardı, üzerinde çalışacağız.', e:{ team: 1, board: 1 } }, { t:'Hakem kararları maçı etkiledi.', e:{ fans: 3, board: -2 } } ] });
  }
  return { ctx, fx: { h: fx.h, a: fx.a, d: fx.d }, qs: qs.slice(0, 3), i: 0 };
};
Game.answerPress = function (qi, ai) {
  const S = Game.S, pr = S.pendingPress; if (!pr) return null;
  const e0 = pr.qs[qi].a[ai].e, mk = Game.mM('med', 0.4), e = {}; for (const k in e0) e[k] = typeof e0[k] === 'number' ? Math.round(e0[k] > 0 ? e0[k] * mk : e0[k] * (2 - mk)) : e0[k]; const out = [];
  if (e.team) { for (const p of Game.squad(S.club)) p.morale = clamp(p.morale + e.team * (p.ps.prs >= 12 ? 1 : 0.6), 0, 100); out.push(e.team > 2 ? 'Oyuncular sözlerinizden güç aldı.' : 'Oyuncular açıklamanızı olumlu karşıladı.'); }
  if (e.risk && Game.nextUserMatch()) S.pressRisk = (S.pressRisk || 0) + 1;
  if (e.board) { S.board.conf = clamp(S.board.conf + e.board, 0, 100); out.push(e.board > 0 ? 'Yönetim açıklamanızı beğendi.' : 'Yönetim açıklamanızdan rahatsız oldu.'); }
  if (e.fans) { S.fans = clamp(S.fans + e.fans, 0, 100); out.push(e.fans > 0 ? 'Taraftarlar sözlerinizi alkışladı.' : 'Taraftarlar cevabınızı yetersiz buldu.'); }
  if (e.harmony) S.harmony = clamp(S.harmony + e.harmony, 0, 100);
  if (e.pl) { const p = Game.P(e.pl[0]); p.talkBoost = clamp((p.talkBoost || 0) + e.pl[1], -20, 20); p.morale = clamp(p.morale + e.pl[1], 0, 100); out.push(p.name + (e.pl[1] > 0 ? ' sözlerinizden memnun.' : ' sözlerinize kırıldı.')); }
  if (e.opp) out.push('Rakip teknik direktör açıklamanıza yanıt verdi.');
  return out.join(' ') || 'Açıklamanız not edildi.';
};

// ---------------- transfer ----------------
Game.askingPrice = function (p) {
  const c = Game.C(p.club); const sq = Game.squad(p.club).sort((a, b) => b.ca - a.ca); const rank = sq.indexOf(p);
  const left = Math.max(0, (p.contract || 2027) - Game.seasonYear());
  let k = 1.15 + (rank < 3 ? 0.55 : rank < 11 ? 0.25 : 0) + (left >= 3 ? 0.25 : left <= 0 ? -0.55 : 0);
  if (p.listed) k -= 0.3; if (p.wantAway) k -= 0.15;
  return Math.max(0, Math.round(p.value * 1000 * k / 1e4) * 1e4);
};
Game.interest = function (p, buyer) {
  // oyuncunun kulübe gelme isteği 0..1
  const from = Game.C(p.club), to = Game.C(buyer); if (!from) return 0.9;
  const dr = (to.rep - from.rep) / 35; const amb = p.ps.amb / 20;
  let v = 0.55 + dr * (0.4 + amb * 0.5) - (Game.L(to.lg).tier > Game.L(from.lg).tier ? 0.25 * (Game.L(to.lg).tier - Game.L(from.lg).tier) : 0);
  if (p.wantAway) v += 0.2; if (Game.age(p) >= 31) v += 0.1;
  return clamp(v, 0.02, 0.98);
};
Game.wageDemand = function (p, buyer, status) {
  const to = Game.C(buyer); const base = DB.wageFor(p.value, to.lg, Game.age(p));
  const st = { star: 1.35, key: 1.12, rot: 1, sub: 0.9, young: 0.85 }[status || 'rot'];
  return Math.round(Math.max(base, p.wage * 1.08) * st * (1 + p.ps.amb / 100) / 50) * 50;
};
Game.makeBid = function (pid, fee) {
  const S = Game.S, p = Game.P(pid), me = Game.myClub();
  if (!Game.inWindow() && p.club) return { ok: false, msg: 'Transfer dönemi kapalı. Yaz dönemi 1 Temmuz–1 Eylül, kış dönemi 1 Ocak–1 Şubat arasında.' };
  if (fee > me.budget) return { ok: false, msg: 'Bu teklif transfer bütçenizi aşıyor (' + money(me.budget) + ').' };
  const ask = Game.askingPrice(p);
  const prev = S.offers.find(o => o.pid === pid && o.out && o.stage === 'club');
  const tries = prev ? prev.tries + 1 : 1;
  if (prev && tries > 3) return { ok: false, msg: Game.C(p.club).name + ' artık bu oyuncu için teklif dinlemiyor.' };
  const o = prev || { id: S.id++, out: true, pid, from: S.club, to: p.club, tries: 0, stage: 'club', date: S.date };
  o.tries = tries; o.fee = fee;
  if (!prev) S.offers.push(o);
  if (fee >= ask * (0.97 + rnd() * 0.06)) { o.stage = 'contract'; return { ok: true, accepted: true, msg: `${Game.C(p.club).name} ${money(fee)} teklifinizi kabul etti. Şimdi oyuncuyla sözleşme görüşmesi yapabilirsiniz.` }; }
  if (fee >= ask * 0.75) { o.counter = Math.round(ask / 1e4) * 1e4; return { ok: true, counter: o.counter, msg: `${Game.C(p.club).name} teklifi yetersiz buldu ve ${money(o.counter)} istiyor.` }; }
  return { ok: true, rejected: true, msg: `${Game.C(p.club).name} teklifinizi reddetti. Oyuncuyu bu fiyata satmayı düşünmüyorlar.` };
};
Game.negotiate = function (pid, wage, years, status) {
  const S = Game.S, p = Game.P(pid), me = Game.myClub();
  const o = S.offers.find(x => x.pid === pid && x.out && x.stage === 'contract');
  const free = !p.club;
  if (!o && !free) return { ok: false, msg: 'Önce kulübüyle anlaşmalısınız.' };
  const int = Game.interest(p, S.club);
  const demand = Game.wageDemand(p, S.club, status);
  const curWages = Game.squad(S.club).reduce((s, q) => s + q.wage, 0);
  if (curWages + wage > me.wageBudget * 1.02) return { ok: false, msg: 'Bu maaş haftalık maaş bütçenizi aşıyor. Bütçede kalan: ' + money(me.wageBudget - curWages) + '/hafta.' };
  const prob = clamp(int * 1.2 * Math.pow(wage / demand, 3) * (years >= 3 ? 1.05 : 1), 0, 0.99);
  if (rnd() < prob) {
    const fee = o ? o.fee : 0;
    Game.transferPlayer(p, S.club, fee, wage, years);
    S.status[p.id] = status; if (o) o.stage = 'done';
    return { ok: true, done: true, msg: `${p.name} ${me.name}'e imza attı! ${fee ? 'Bonservis: ' + money(fee) + '. ' : ''}Maaş: ${money(wage)}/hafta, ${years} yıl.` };
  }
  if (o) o.wTries = (o.wTries || 0) + 1;
  if (o && o.wTries >= 3) { o.stage = 'dead'; return { ok: false, msg: `${p.name} görüşmelerden çekildi. Teklifinizi yeterli bulmadı.` }; }
  return { ok: false, msg: `${p.name}'in menajeri teklifinizi yetersiz buldu. Beklentileri yaklaşık ${money(demand)}/hafta.`, demand };
};
Game.transferPlayer = function (p, to, fee, wage, years) {
  const S = Game.S, from = p.club ? Game.C(p.club) : null, dst = Game.C(to);
  if (from) { from.players = from.players.filter(id => id !== p.id); from.balance += fee; }
  dst.players.push(p.id); dst.balance -= fee; if (to === S.club) dst.budget -= fee; if (from && from.id === S.club) { from.budget += Math.round(fee * 0.8); }
  p.club = to; p.wage = wage || DB.wageFor(p.value, dst.lg, Game.age(p)); p.contract = Game.seasonYear() + (years || 3) - 1;
  p.wantAway = false; p.listed = false; p.morale = clamp(p.morale + 8, 0, 100); p.recentMins = [];
  S.transfers.unshift({ date: S.date, pid: p.id, name: p.name, from: from ? from.id : null, to, fee });
  if (S.transfers.length > 400) S.transfers.length = 400;
  if (to === S.club) { S.harmony = clamp(S.harmony - 1, 0, 100); }
  if (from && from.id === S.club) { delete S.status[p.id]; Game.dropFromXI(p.id); const inf = Game.influence(p); if (inf > 40) { S.harmony = clamp(S.harmony - 4, 0, 100); Game.mail('Yardımcı antrenör', 'Soyunma odasında hüzün', `${p.name}'in ayrılığı soyunma odasında üzüntü yarattı. Takımın sözü geçen isimlerindendi.`, 'staff'); } }
  if (fee > 5e6 || to === S.club || (from && from.id === S.club)) Game.news(`${p.name} ${dst.name}'e transfer oldu`, `${from ? from.name + ' forması giyen ' : 'Serbest oyuncu '}${p.name}, ${fee ? money(fee) + ' bonservis bedeliyle ' : 'bedelsiz olarak '}${dst.name}'e imza attı.`);
};
Game.aiTransfers = function () {
  // her gün dünyada birkaç transfer
  const W = Game.W, S = Game.S; const clubs = Object.values(W.clubs);
  const n = rnd() < 0.6 ? 1 + Math.floor(rnd() * 3) : 0;
  for (let i = 0; i < n; i++) {
    const buyer = clubs[Math.floor(rnd() * clubs.length)]; if (buyer.id === S.club || buyer.budget < 3e5) continue;
    const sq = Game.squad(buyer.id); if (sq.length > 30) continue;
    // ihtiyaç: en zayıf mevki
    const need = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'].map(pos => ({ pos, v: sq.filter(p => p.pos === pos).map(p => p.ca).sort((a, b) => b - a)[0] || 0 })).sort((a, b) => a.v - b.v)[0];
    const avg = sq.reduce((s, p) => s + p.ca, 0) / Math.max(1, sq.length);
    // aday: biraz daha düşük itibarlı kulüplerden, bütçeye uygun
    const pool = [];
    for (const c of clubs) { if (c.id === buyer.id || c.rep > buyer.rep + 4) continue; for (const pid of c.players) { const p = W.players[pid]; if (p.pos !== need.pos || p.ca < avg + 2 || p.ca > avg + 25) continue; if (c.id === S.club && !p.listed) continue; const ask = Game.askingPrice(p); if (ask > buyer.budget) continue; pool.push([p, ask]); } if (pool.length > 30) break; }
    if (!pool.length) continue;
    const [p, ask] = pool[Math.floor(rnd() * pool.length)];
    if (p.club === S.club) { Game.incomingOffer(p, buyer.id, ask); continue; }
    if (rnd() > Game.interest(p, buyer.id)) continue;
    Game.transferPlayer(p, buyer.id, ask, Game.wageDemand(p, buyer.id, 'key'), 2 + Math.floor(rnd() * 3));
    buyer.budget -= ask;
  }
};
Game.offerCheck = function () {
  const S = Game.S; if (!Game.inWindow() || rnd() > 0.06) return;
  const sq = Game.squad(S.club).sort((a, b) => b.ca - a.ca).slice(0, 18);
  const p = sq[Math.floor(rnd() * sq.length)]; if (!p) return;
  const buyers = Object.values(Game.W.clubs).filter(c => c.id !== S.club && c.rep >= Game.myClub().rep - 6 && c.budget > p.value * 900);
  if (!buyers.length) return;
  const b = buyers[Math.floor(rnd() * buyers.length)];
  Game.incomingOffer(p, b.id, Math.round(p.value * 1000 * (0.8 + rnd() * 0.5) / 1e4) * 1e4);
};
Game.incomingOffer = function (p, buyer, fee) {
  const S = Game.S; if (S.offers.some(o => o.pid === p.id && !o.out && o.stage === 'open')) return;
  const o = { id: S.id++, out: false, pid: p.id, from: buyer, to: S.club, fee, stage: 'open', date: S.date };
  S.offers.push(o);
  Game.mail(Game.C(buyer).name, `${p.name} için teklif`, `${Game.C(buyer).name}, <b>${p.name}</b> için <b>${money(fee)}</b> teklif etti. Oyuncunun güncel değeri ${money(p.value * 1000)}.`, 'offer', { offer: o.id, pid: p.id });
};
Game.respondOffer = function (oid, act, counter) {
  const S = Game.S, o = S.offers.find(x => x.id === oid); if (!o || o.stage !== 'open') return 'Bu teklif artık geçerli değil.';
  const p = Game.P(o.pid);
  if (act === 'accept') { o.stage = 'done'; Game.transferPlayer(p, o.from, o.fee, Game.wageDemand(p, o.from, 'key'), 3); return `${p.name}, ${money(o.fee)} karşılığında ${Game.C(o.from).name}'e satıldı.`; }
  if (act === 'reject') { o.stage = 'rejected'; if (p.ps.amb >= 14 && Game.C(o.from).rep > Game.myClub().rep + 5 && rnd() < 0.5) { p.wantAway = true; p.morale = clamp(p.morale - 12, 0, 100); return `Teklifi reddettiniz. ${p.name} bu karardan çok rahatsız oldu ve gitmek istediğini söyledi.`; } return 'Teklifi reddettiniz.'; }
  if (act === 'counter') { if (counter <= o.fee * (1.15 + rnd() * 0.25)) { o.fee = counter; o.stage = 'done'; Game.transferPlayer(p, o.from, counter, Game.wageDemand(p, o.from, 'key'), 3); return `${Game.C(o.from).name} ${money(counter)} karşı teklifinizi kabul etti. ${p.name} satıldı.`; } o.stage = 'rejected'; return `${Game.C(o.from).name} karşı teklifinizi çok yüksek buldu ve görüşmelerden çekildi.`; }
};
Game.renewContract = function (pid, wage, years) {
  const p = Game.P(pid); const demand = Game.wageDemand(p, Game.S.club, Game.S.status[pid]);
  const prob = clamp((p.wantAway ? 0.3 : 0.85) * Math.pow(wage / demand, 3) + p.ps.loy / 80, 0, 0.99);
  if (rnd() < prob) { p.wage = wage; p.contract = Game.seasonYear() + years - 1; p.morale = clamp(p.morale + 6, 0, 100); return { ok: true, msg: `${p.name} sözleşmesini ${p.contract} yazına kadar uzattı.` }; }
  return { ok: false, msg: `${p.name} teklifi kabul etmedi. Beklentisi yaklaşık ${money(demand)}/hafta.`, demand };
};

// ---------------- altyapı ----------------
Game.genYouth = function (n, quality) {
  const S = Game.S, c = Game.myClub(); const hn = Game.W.fic && Game.homeNat(c.lg); const pool = hn ? WorldGen.poolOf(hn) : DB.NAMES[{ TR1: 'TR', TR2: 'TR', GB1: 'GB', GB2: 'GB', ES1: 'ES', ES2: 'ES', IT1: 'IT', IT2: 'IT', L1: 'DE', L2: 'DE', FR1: 'FR', FR2: 'FR' }[c.lg] || 'TR'];
  const out = [];
  for (let i = 0; i < n; i++) {
    const pos = ['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'AM', 'LW', 'RW', 'ST', 'ST'][Math.floor(rnd() * 13)];
    const age = 15 + Math.floor(rnd() * 3);
    const gem = rnd() < 0.015 + quality / 900;
    const pa = clamp(Math.round(70 + quality * 3.2 + (rnd() - 0.3) * 60 + (gem ? 45 : 0)), 60, 196);
    const ca = clamp(Math.round(42 + (age - 15) * 7 + rnd() * 18 + quality * 0.6), 35, pa);
    const id = 70000000 + (S.id++);
    const p = { id, name: pool.f[Math.floor(rnd() * pool.f.length)] + ' ' + pool.l[Math.floor(rnd() * pool.l.length)], dob: (Game.seasonYear() - 1 - age) + '-0' + (1 + Math.floor(rnd() * 9)) + '-1' + Math.floor(rnd() * 9), pos, foot: rnd() < 0.25 ? 'L' : 'R', height: pos === 'GK' || pos === 'CB' ? 182 + Math.floor(rnd() * 12) : 168 + Math.floor(rnd() * 16), nat: pool.n, value: 20, peak: 20, contract: Game.seasonYear() + 2, club: null, youthOf: S.club, apps: 0, mins: 0, goals: 0, ast: 0, yc: 0, rc: 0, caps: 0, img: '', real: false, caT: ca };
    DB.finishPlayer(p, c.lg); p.pa = pa; p.gem = gem; p.value = Math.max(20, DB.valueFor(p.ca, p.pa, age, c.lg)); p.wage = 150 + Math.round(rnd() * 300);
    out.push(p);
  }
  return out;
};
Game.genYouthSquad = function (init) { const S = Game.S; const q = (S.youthFac + S.youthRec) / 2; S.youth = Game.genYouth(init ? 14 : 0, q); };
Game.youthIntake = function () {
  const S = Game.S; const q = (S.youthFac * 0.45 + S.youthRec * 0.35 + (S.youthFocus || 10) * 0.2);
  const n = 6 + Math.floor(rnd() * 5) + (S.youthRec >= 14 ? 2 : 0);
  const kids = Game.genYouth(n, q); S.youth = S.youth.concat(kids);
  const best = kids.slice().sort((a, b) => b.pa - a.pa)[0];
  Game.mail('Altyapı sorumlusu', 'Yeni altyapı grubu geldi', `Bu yıl altyapımıza <b>${n} yeni oyuncu</b> katıldı. ${best ? `En dikkat çekeni ${best.pos === 'GK' ? 'kaleci' : E.POSN[best.pos]} <b>${best.name}</b>. ${best.gem ? 'Böyle bir yeteneği yıllardır görmedik, çok özel bir oyuncu olabilir!' : best.pa > 150 ? 'Çok yetenekli, iyi çalışırsa A takıma kadar yükselebilir.' : 'Gelişime açık bir oyuncu.'}` : ''} Altyapı tesisleri ve oyuncu bulma ağımız grubun kalitesini doğrudan belirliyor.`, 'youth');
};
Game.promoteYouth = function (id) { const S = Game.S, i = S.youth.findIndex(p => p.id === id); if (i < 0) return; const p = S.youth.splice(i, 1)[0]; p.club = S.club; Game.W.players[p.id] = p; Game.myClub().players.push(p.id); S.status[p.id] = 'young'; p.contract = Game.seasonYear() + 3; Game.news(p.name + ' A takıma yükseldi', `${Game.myClub().name} altyapısından ${p.name} A takım kadrosuna alındı.`); };
Game.releaseYouth = function (id) { const S = Game.S; S.youth = S.youth.filter(p => p.id !== id); };
Game.upgradeFacility = function (k) {
  const S = Game.S, c = Game.myClub(); const lvl = S[k]; const cost = Math.round(Math.pow(lvl, 2) * 60000 * (1 + c.rep / 60) / 1e5) * 1e5;
  if (lvl >= 20) return { ok: false, msg: 'Tesis zaten en üst seviyede.' };
  if (c.balance < cost * 1.5 || S.board.conf < 40) return { ok: false, msg: `Yönetim şu anda ${money(cost)} tutarındaki yatırımı onaylamıyor. ${S.board.conf < 40 ? 'Önce sonuçlarla güven kazanmanız gerekiyor.' : 'Kulübün kasası buna yetmiyor.'}` };
  c.balance -= cost; S[k] = lvl + 1; return { ok: true, msg: `Yönetim ${money(cost)} tutarındaki yatırımı onayladı. Tesis seviyesi ${lvl + 1} oldu.` };
};
Game.facilityCost = k => { const S = Game.S, c = Game.myClub(); return Math.round(Math.pow(S[k], 2) * 60000 * (1 + c.rep / 60) / 1e5) * 1e5; };

// ---------------- sezon sonu ----------------
Game.seasonEnd = function () {
  const S = Game.S, W = Game.W;
  Game.clubSeasonUpdate();
  for (const lg of Object.values(W.leagues)) { const t = Game.table(lg.id); if (t[0]) (S.trophies = S.trophies || []).push({ season: S.season, comp: lg.name, club: t[0].id }); }
  if (S.club) {
    const me = Game.myClub(); const tb = Game.table(me.lg); const pos = tb.findIndex(x => x.id === me.id) + 1;
    S.hist.push({ season: S.season, club: me.id, lg: me.lg, pos, pts: tb[pos - 1].pts, exp: S.board.exp.n });
    const ok = pos <= S.board.exp.pos;
    S.board.conf = clamp(S.board.conf + (ok ? 15 : -15), 0, 100);
    Game.userRepSeason(pos, S.board.exp.pos, tb.length);
    Game.mail('Başkan ' + me.chair.name, 'Sezon değerlendirmesi', `Sezonu <b>${pos}. sırada</b> tamamladık. Beklentimiz "${S.board.exp.n}" idi. ${ok ? 'Hedefe ulaştığınız için teşekkür ederiz.' : 'Hedefin gerisinde kaldık; gelecek sezon daha iyisini bekliyoruz.'} İtibarınız: ${Game.repText(S.me.rep)} (${S.me.rep}).`, 'board');
    if (!ok && pos > S.board.exp.pos + Math.max(3, tb.length / 4) && S.board.conf < 35) { Game.sackUser('Sezon hedefinin çok gerisinde kaldık.'); }
  }
  for (const m of Object.values(W.mgr)) if (m.club && m.club !== 'me') { const c = Game.C(m.club); if (c && c.lastPos) m.rep = clamp(m.rep + (c.lastPos <= 3 ? 2 : c.lastPos > Game.L(c.lg).clubs.length - 3 ? -3 : 0), 5, 99); }
  // şampiyonlar haberleri
  for (const lg of Object.values(W.leagues)) { const t = Game.table(lg.id); if (t[0] && lg.tier === 1 && ['TR1', 'GB1', 'ES1', 'IT1', 'L1', 'FR1'].includes(lg.id) || t[0] && S.club && Game.C(S.club).lg === lg.id) Game.news(`${Game.C(t[0].id).name} ${lg.name} şampiyonu!`, `${Game.C(t[0].id).name}, ${t[0].pts} puanla sezonu zirvede tamamladı.`); }
  // küme düşme / çıkma
  S.movers = [];
  const mv = Object.values(W.leagues).filter(l => l.tier >= 2 && W.leagues[l.top]).map(lg2 => { const t1 = Game.table(lg2.top), t2 = Game.table(lg2.id); return { lg2, down: t1.slice(-3).map(x => x.id), up: t2.slice(0, 3).map(x => x.id) }; });
  for (const { lg2, down, up } of mv) {
    const top = W.leagues[lg2.top];
    down.forEach(id => { top.clubs = top.clubs.filter(x => x !== id); lg2.clubs.push(id); W.clubs[id].lg = lg2.id; });
    up.forEach(id => { lg2.clubs = lg2.clubs.filter(x => x !== id); top.clubs.push(id); W.clubs[id].lg = top.id; });
    S.movers.push({ lg: top.id, down, up });
    if (S.club && down.includes(S.club)) Game.mail('Yönetim kurulu', 'Küme düştük', 'Bu sezon küme düştük. Bu, kulüp için ağır bir darbe. Önümüzdeki sezon tek hedefimiz yeniden yükselmek.', 'board');
    if (S.club && up.includes(S.club)) Game.mail('Yönetim kurulu', 'Şampiyonluk kokan sezon: Üst lige çıktık!', 'Tebrikler hocam! Takımı üst lige taşıdınız. Taraftarlarımız sokaklarda!', 'board');
  }
  // sözleşmesi bitenler serbest kalır (AI); kullanıcıya bildir
  const y = Game.seasonYear();
  for (const p of Object.values(W.players)) {
    if (!p.club) continue;
    if ((p.contract || 0) <= y) {
      if (p.club === S.club) { (S._left = S._left || []).push(p.name); }
      const age = Game.age(p);
      if (p.club !== S.club && rnd() < (Game.C(p.club).rep > 60 && p.ca < 120 ? 0.45 : 0.75) && age < 34) { p.contract = y + 1 + Math.floor(rnd() * 3); continue; }
      const c = Game.C(p.club); c.players = c.players.filter(id => id !== p.id); p.club = null; p.free = true; delete S.status[p.id];
      if (age >= 34 && rnd() < 0.7) p.retired = true;
    }
  }
  if (S._left && S._left.length) { Game.mail('Sportif direktör', 'Sözleşmesi biten oyuncular ayrıldı', `Sözleşmeleri sona eren <b>${S._left.join(', ')}</b> kulübümüzden bedelsiz ayrıldı.`, 'staff'); S._left = []; }
  // istatistikleri geçmişe yaz
  for (const p of Object.values(W.players)) { if (p.st.apps) p.hist.push({ s: S.season, c: p.club, ...p.st }); p.st = { apps: 0, goals: 0, ast: 0, mins: 0, rsum: 0, yc: 0, rc: 0, motm: 0 }; }
};
Game.newSeason = function () {
  const S = Game.S, W = Game.W; S.season++;
  // serbest kalanlardan AI kulüplere dağıt, emekliler
  for (const p of Object.values(W.players)) { if (p.retired && !p.club) delete W.players[p.id]; }
  for (const c of Object.values(W.clubs)) { c.form = null; if (c.id !== S.club) { c.budget = Math.round(Math.max(2e5, c.value * 0.09) / 1e5) * 1e5; } const n = c.players.length; if (c.id !== S.club && n < 20) Game.fillSquad(c, 22 - n); }
  Game.aiYouth();
  for (const c of Object.values(W.clubs)) { c.value = Game.squad(c.id).reduce((s, p) => s + p.value * 1000, 0); if (c.id !== S.club) c.budget = Math.round(Math.max(2e5, c.value * 0.08 + Math.max(0, c.balance) * 0.12) / 1e5) * 1e5; }
  Game.makeFixtures();
  Game.setupCups();
  if (!S.club) return;
  const me = Game.myClub(); me.budget = Math.round(Math.max(2e5, me.value * 0.08 + Math.max(0, me.balance) * 0.15) / 1e5) * 1e5; me.wageBudget = Math.round(Math.max(me.wageBudget, me.wages * 1.05) / 1000) * 1000;
  S.board.exp = Game.expectation(S.club);
  S.form = [];
  Game.mail('Başkan ' + me.chair.name, `${S.season}/${String(S.season + 1).slice(2)} sezonu başlıyor`, `Yeni sezonda beklentimiz: <b>${S.board.exp.n}</b>. Transfer bütçeniz ${money(me.budget)}, maaş bütçeniz ${money(me.wageBudget)}/hafta.`, 'board');
};
Game.fillSquad = function (c, n) {
  const free = Object.values(Game.W.players).filter(p => !p.club && !p.retired && !p.youthOf).sort((a, b) => b.ca - a.ca);
  for (const p of free) { if (n <= 0) break; const avg = Game.squad(c.id).reduce((s, x) => s + x.ca, 0) / Math.max(1, c.players.length); if (p.ca > avg + 20 || p.ca < avg - 25) continue; p.club = c.id; p.free = false; c.players.push(p.id); p.contract = Game.seasonYear() + 2; p.wage = DB.wageFor(p.value, c.lg, Game.age(p)); n--; }
};

// ---------------- kayıt ----------------
const DBN = 'menajer2', STORE = 'saves';
function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbPut(k, v) { const d = await idb(); return new Promise((res, rej) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
async function idbGet(k) { const d = await idb(); return new Promise((res, rej) => { const tx = d.transaction(STORE, 'readonly'); const r = tx.objectStore(STORE).get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbDel(k) { const d = await idb(); return new Promise((res) => { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(k); tx.oncomplete = () => res(); }); }
Game.serialize = function () {
  const W = Game.W, S = Game.S;
  // gerçek oyuncuların değişmeyen bilgileri (isim, doğum, uyruk, fotoğraf…) veri paketinden yeniden okunur, kayda yazılmaz
  const STATIC = ['name', 'dob', 'foot', 'height', 'nat', 'img', 'peak', 'caps', 'apps', 'mins', 'goals', 'ast', 'yc', 'rc', 'real'];
  const pl = {}; for (const p of Object.values(W.players)) { const q = Object.assign({}, p); q.a = DB.ALL.map(k => p.a[k] || 0); if (!q.hist || !q.hist.length) delete q.hist; delete q.age;
    if (p.real) { for (const k of STATIC) delete q[k]; q.R = 1; }
    q.ca = Math.round(p.ca * 10) / 10; q.pa = Math.round(p.pa * 10) / 10; q.cond = Math.round(p.cond); q.morale = Math.round(p.morale); if (q.sharp != null) q.sharp = Math.round(q.sharp);
    if (q.st && !q.st.apps) delete q.st; if (!q.inj) delete q.inj; if (!q.ban) delete q.ban; if (q.cs && !Object.keys(q.cs).length) delete q.cs;
    pl[p.id] = q; }
  const clubs = {}; for (const c of Object.values(W.clubs)) clubs[c.id] = { lg: c.lg, players: c.players, balance: c.balance, budget: c.budget, wageBudget: c.wageBudget, value: c.value, rep: c.rep, form: c.form, formMgr: c.formMgr, mgr: c.mgr, chair: c.chair, bconf: c.bconf, vacantSince: c.vacantSince, lastPos: c.lastPos, wages: c.wages, seats: c.seats, stad: c.stad, stadKind: c.stadKind };
  const leagues = {}; for (const l of Object.values(W.leagues)) leagues[l.id] = l.clubs;
  return { S, players: Object.values(pl), clubs, leagues, mgr: W.mgr, ts: Date.now() };
};
Game.save = async function (slot) {
  slot = slot || Game.slot || 'slot1'; Game.slot = slot;
  const data = Game.serialize();
  await idbPut(slot, data);
  const meta = JSON.parse(localStorage.getItem('menajer2_meta') || '{}');
  meta[slot] = { club: Game.S.club ? Game.myClub().name : 'Boşta', cid: Game.S.club, col: Game.S.club ? Game.myClub().color : null, col2: Game.S.club ? Game.myClub().color2 : null, date: Game.S.date, manager: Game.S.manager, ts: Date.now(), lg: Game.S.club ? Game.L(Game.myClub().lg).name : '', av: Game.S.me && Game.S.me.av, rep: Game.S.me && Game.S.me.rep, season: Game.S.season, started: (meta[slot] && meta[slot].started) || Date.now() };
  localStorage.setItem('menajer2_meta', JSON.stringify(meta));
};
Game.resetWorld = function () { Game.W = null; Game.S = null; };
Game.load = async function (slot) {
  const data = await idbGet(slot); if (!data) return false;
  Game.resetWorld(); await Game.loadWorld(data.S.seed != null ? data.S.seed : 'real');
  const W = Game.W;
  const base = W.players; W.players = {};
  for (const p of data.players) { if (Array.isArray(p.a)) { const o = {}; DB.ALL.forEach((k, i) => o[k] = p.a[i]); p.a = o; } p.hist = p.hist || []; p.st = p.st || { apps: 0, goals: 0, ast: 0, mins: 0, rsum: 0, yc: 0, rc: 0, motm: 0 }; p.inj = p.inj || 0; p.ban = p.ban || 0;
    if (p.R) { const b = base[p.id] || {}; for (const k of ['name', 'dob', 'foot', 'height', 'nat', 'img', 'peak', 'caps', 'apps', 'mins', 'goals', 'ast', 'yc', 'rc']) if (p[k] === undefined) p[k] = b[k]; p.real = true; delete p.R; }
    W.players[p.id] = p; }
  for (const id in data.clubs) { const c = W.clubs[id]; if (c) Object.assign(c, data.clubs[id]); }
  for (const id in data.leagues) if (W.leagues[id]) W.leagues[id].clubs = data.leagues[id];
  W.mgr = data.mgr || {};
  Game.S = data.S; Game.slot = slot;
  // eski kayıt: özellikler FM ölçeğine (20 üzerinden, yeni özelliklerle) yeniden üretilir
  if ((Game.S.attrV || 0) < 3) { for (const p of Object.values(W.players)) { const rnd = E.mkRng(DB.hash('p' + p.id)); p.age = Game.age(p); p.a = DB.genAttrs(p, rnd); delete p.age; } Game.S.attrV = 3; }
  return true;
};
Game.deleteSave = async function (slot) { await idbDel(slot); const meta = JSON.parse(localStorage.getItem('menajer2_meta') || '{}'); delete meta[slot]; localStorage.setItem('menajer2_meta', JSON.stringify(meta)); };
Game.saveAs = async function () { Game.slot = 'k' + Date.now(); return Game.save(Game.slot); };
// menajer özellikleri (1-20): oyuna etkisi çarpan olarak
Game.MATTR = [
  { k: 'tac', n: 'Taktik bilgisi', d: 'Takım yeni taktiklere ve dizilişlere daha hızlı alışır.' },
  { k: 'mot', n: 'Motivasyon', d: 'Devre arası ve maç önü konuşmalarının etkisi artar.' },
  { k: 'man', n: 'Adam yönetimi', d: 'Oyuncularla birebir konuşmalar daha iyi sonuç verir, kırgınlıklar azalır.' },
  { k: 'yth', n: 'Genç geliştirme', d: 'Genç oyuncular daha hızlı gelişir.' },
  { k: 'med', n: 'Medya yönetimi', d: 'Basın toplantılarındaki sözleriniz daha etkili olur, riskli cevaplar daha az zarar verir.' },
  { k: 'neg', n: 'Pazarlık', d: 'Sözleşme görüşmelerinde oyuncular ve menajerleri daha kolay ikna olur.' }
];
Game.mA = k => { const a = Game.S && Game.S.me && Game.S.me.at; return a && a[k] != null ? a[k] : 10; };
Game.mM = (k, span) => 1 + (Game.mA(k) - 10) / 10 * (span || 0.3);
{ const _te = Game.talkEffect; Game.talkEffect = function () { const r = _te.apply(this, arguments); if (Array.isArray(r) && typeof r[0] === 'number') { const m = Game.mM('mot', 0.35); r[0] = Math.round((r[0] > 0 ? r[0] * m : r[0] * (2 - m)) * 10) / 10; } return r; }; }
{ const _dv = Game.develop; Game.develop = function (p, youth) { const S = Game.S, mine = S && ((S.club && p.club === S.club) || youth); const c0 = p.ca; const r = _dv.apply(this, arguments); if (mine && p.ca > c0 && Game.age(p) <= 23) p.ca = Math.min(p.pa, c0 + (p.ca - c0) * Game.mM('yth', 0.35)); return r; }; }
Game.saves = () => JSON.parse(localStorage.getItem('menajer2_meta') || '{}');

G.Game = Game;
})(typeof window !== 'undefined' ? window : globalThis);

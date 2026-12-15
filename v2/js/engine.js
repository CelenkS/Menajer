/* Menajer — maç motoru
   Konum tabanlı simülasyon: 22 oyuncu sahada gerçek koordinatlarda hareket eder, topu taşıyan oyuncu her an
   seçeneklerini (pas, orta, şut, çalım, taşıma, uzaklaştırma) taktik, rol, bireysel talimat ve özelliklerine göre tartar.
   Saha: x 0..105, y 0..68. Takım bakışı: takım her zaman +x yönüne hücum ediyormuş gibi hesaplanır. */
(function (G) {
'use strict';
// Türkçe ekler (ünlü uyumu): gen = -nın/-nin/-nun/-nün, acc = -ı/-i/-u/-ü, dat = -a/-e
const TRV = 'aıoueiöüAIOUEİÖÜ';
function lastV(w) { w = String(w).toLocaleLowerCase('tr'); for (let i = w.length - 1; i >= 0; i--) { const c = w[i]; if ('aıoueiöüéáóíúàèêâ'.includes(c)) return ({ é: 'e', á: 'a', ó: 'o', í: 'i', ú: 'u', à: 'a', è: 'e', ê: 'e', â: 'a' })[c] || c; } return 'e'; }
function endsV(w) { const c = String(w).toLocaleLowerCase('tr').slice(-1); return 'aıoueiöüéáóíúy'.includes(c); }
const H4 = v => ({ a: 'ı', ı: 'ı', o: 'u', u: 'u', e: 'i', i: 'i', ö: 'ü', ü: 'ü' })[v] || 'i';
const H2 = v => 'aıou'.includes(v) ? 'a' : 'e';
const sfx = {
  gen: w => w + "'" + (endsV(w) ? 'n' : '') + H4(lastV(w)) + 'n',
  acc: w => w + "'" + (endsV(w) ? 'y' : '') + H4(lastV(w)),
  dat: w => w + "'" + (endsV(w) ? 'y' : '') + H2(lastV(w))
};

const L = 105, W = 68, CY = 34;
// maç saati fizik zamanından hızlı akar: oyuncular gerçek hızda koşar, ölü anlar sıkışır (gerçek maçlardaki ~60 dk efektif oyun gibi)
const CLK = 1.4;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sig = x => 1 / (1 + Math.exp(-x));
const hyp = Math.hypot;
function mkRng(seed) { let a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------------- dizilişler ----------------
const FORMATIONS = {
  '4-2-3-1': ['GK','LB','LCB','RCB','RB','LDM','RDM','LW','AM','RW','ST'],
  '4-3-3':   ['GK','LB','LCB','RCB','RB','DM','LCM','RCM','LW','RW','ST'],
  '4-4-2':   ['GK','LB','LCB','RCB','RB','LM','LCM','RCM','RM','LST','RST'],
  '4-1-4-1': ['GK','LB','LCB','RCB','RB','DM','LM','LCM','RCM','RM','ST'],
  '4-4-1-1': ['GK','LB','LCB','RCB','RB','LM','LCM','RCM','RM','AM','ST'],
  '4-3-1-2': ['GK','LB','LCB','RCB','RB','DM','LCM','RCM','AM','LST','RST'],
  '4-2-2-2': ['GK','LB','LCB','RCB','RB','LDM','RDM','LAM','RAM','LST','RST'],
  '4-3-2-1': ['GK','LB','LCB','RCB','RB','LCM','CM','RCM','LAM','RAM','ST'],
  '3-5-2':   ['GK','LCB','CB','RCB','LWB','DM','LCM','RCM','RWB','LST','RST'],
  '3-4-3':   ['GK','LCB','CB','RCB','LWB','LCM','RCM','RWB','LW','RW','ST'],
  '3-4-2-1': ['GK','LCB','CB','RCB','LWB','LCM','RCM','RWB','LAM','RAM','ST'],
  '5-3-2':   ['GK','LWB','LCB','CB','RCB','RWB','LCM','CM','RCM','LST','RST'],
  '5-4-1':   ['GK','LWB','LCB','CB','RCB','RWB','LM','LCM','RCM','RM','ST'],
  '3-4-1-2': ['GK','LCB','CB','RCB','LWB','LCM','RCM','RWB','AM','LST','RST'],
  '4-5-1':   ['GK','LB','LCB','RCB','RB','LM','LCM','CM','RCM','RM','ST'],
  '4-2-4':   ['GK','LB','LCB','RCB','RB','LDM','RDM','LW','RW','LST','RST'],
};
const SLOT_BASE = { GK:[4,34], LCB:[21,25], RCB:[21,43], CB:[19,34], LB:[24,7], RB:[24,61], LWB:[34,5], RWB:[34,63],
  DM:[35,34], LDM:[37,27], RDM:[37,41], LCM:[47,22], RCM:[47,46], CM:[45,34], AM:[61,34], LAM:[60,23], RAM:[60,45],
  LM:[50,8], RM:[50,60], LW:[65,9], RW:[65,59], ST:[76,34], LST:[74,28], RST:[74,40] };
function slotBase(form, slot) {
  const s = FORMATIONS[form], b = SLOT_BASE[slot].slice();
  const three = s.includes('CB');
  if (three && slot === 'LCB') b[1] = 19; if (three && slot === 'RCB') b[1] = 49;
  const five = three && s.includes('LWB') && (s.includes('LM') || s.filter(x => /CM/.test(x)).length === 3);
  if (five && slot === 'LWB') b[0] = 27; if (five && slot === 'RWB') b[0] = 27;
  if (!s.includes('CM') && !s.includes('DM') && slot === 'LCM') b[1] = 27;
  if (!s.includes('CM') && !s.includes('DM') && slot === 'RCM') b[1] = 41;
  if (form === '4-2-2-2' && slot === 'LAM') { b[1] = 16; } if (form === '4-2-2-2' && slot === 'RAM') { b[1] = 52; }
  return b;
}
const SLOT_POS = { GK:'GK', LCB:'CB', CB:'CB', RCB:'CB', LB:'LB', LWB:'LB', RB:'RB', RWB:'RB', DM:'DM', LDM:'DM', RDM:'DM',
  LCM:'CM', CM:'CM', RCM:'CM', AM:'AM', LAM:'AM', RAM:'AM', LM:'LM', RM:'RM', LW:'LW', RW:'RW', ST:'ST', LST:'ST', RST:'ST' };
const slotGroup = s => ({ GK:'GK', CB:'CB', LB:'FB', RB:'FB', DM:'DM', CM:'CM', AM:'AM', LM:'WM', RM:'WM', LW:'W', RW:'W', ST:'ST' })[SLOT_POS[s]] || 'CM';
const isWB = s => s === 'LWB' || s === 'RWB';

// ---------------- roller ----------------
// p: davranış parametreleri. cross/shoot/dribble/risky/through/long/hold/press çarpan; fwd/drop metre; inside/wide 0..1
const ROLES = {
  GK: [ { id:'gk', n:'Kaleci', d:'Kalesini korur, oyunu basit dağıtır.', p:{} },
        { id:'sk', n:'Libero kaleci', d:'Savunma arkasını süpürür, oyun kurulumuna katılır.', p:{ sweep:1, risky:1.3 } } ],
  CB: [ { id:'cb', n:'Stoper', d:'Önce savunma, topu güvenli oynar.', p:{} },
        { id:'bpd', n:'Oyun kurucu stoper', d:'Uzun ve dikine paslarla oyunu ileri taşır.', p:{ long:1.7, risky:1.5, through:1.4, dribble:1.2 } },
        { id:'ncb', n:'Sade stoper', d:'Riske girmez; tehlikede topu uzaklaştırır, hava toplarına odaklanır.', p:{ risky:0.6, long:1.4, dribble:0.5, aerial:1.15 } },
        { id:'wcb', n:'Kanat stoperi', d:'Üçlü savunmada kanada açılır, uygun anda topla ileri taşır ve bindirir.', p:{ fwd:8, dribble:1.3, overlap:0.5, cross:0.8 } },
        { id:'stp', n:'Agresif stoper', d:'Hattan çıkıp rakibe erken basar.', p:{ press:1.7, step:5 } } ],
  FB: [ { id:'fbd', n:'Bek (savunma)', d:'Geride kalır, nadiren hücuma çıkar.', p:{ fwd:2, cross:0.7, stay:0.7 } },
        { id:'fbs', n:'Bek (destek)', d:'Dengeli; uygun anda hücuma katılır.', p:{ fwd:13, cross:1 } },
        { id:'fba', n:'Bek (hücum)', d:'Sürekli bindirme yapar, orta açar.', p:{ fwd:24, cross:1.35, overlap:1, wide:0.7 } },
        { id:'wb',  n:'Kanat bek', d:'Kanadın tamamını kullanır, ileride orta açar.', p:{ fwd:30, cross:1.6, overlap:1, wide:1, dribble:1.25 } },
        { id:'cwb', n:'Tam kanat bek', d:'Hücumda kanat oyuncusu gibi oynar: çalım, orta ve içeri pas. Savunmada boşluk bırakır.', p:{ fwd:32, cross:1.45, dribble:1.45, overlap:1, wide:0.85, through:1.2 } },
        { id:'ifb', n:'İçeri kat eden bek', d:'Hücumda orta sahaya girer, merkezde pas istasyonu olur. Orta açmaz.', p:{ fwd:10, inside:0.66, cross:0.12, risky:1.15, hold:1.1 } } ],
  DM: [ { id:'anc', n:'Ön libero', d:'Savunmanın önünde sabit durur, boşlukları kapatır.', p:{ fwd:-4, stay:1, press:0.8 } },
        { id:'dlp', n:'Derin oyun kurucu', d:'Stoperlerin arasına düşer, uzun ve dikine paslarla oyunu yönetir.', p:{ drop:7, long:1.6, through:1.7, risky:1.45 } },
        { id:'bwm', n:'Top kazanan', d:'Sürekli basar, sert müdahale eder.', p:{ press:1.8, tackle:1.35 } },
        { id:'reg', n:'Regista', d:'Derinden oyunu yönetir; riskli, dikine ve uzun paslarla hücumu başlatır.', p:{ drop:4, through:1.9, risky:1.6, long:1.5, roam:3 } },
        { id:'sv',  n:'İkinci volan', d:'Savunma önünden ceza sahasına geç koşular yapar, uzaktan şut dener.', p:{ fwd:18, shoot:1.4, run:1, press:1.1 } },
        { id:'hb',  n:'Yarı libero', d:'Topla oynarken stoperlerin arasına girip üçlü savunma kurar.', p:{ drop:14, split:1, risky:1.2 } } ],
  CM: [ { id:'cm',  n:'Merkez orta saha', d:'Her iki yönde dengeli çalışır.', p:{ fwd:6 } },
        { id:'b2b', n:'Box-to-box', d:'İki ceza sahası arasında koşar, şut ve pres yapar.', p:{ fwd:17, shoot:1.35, press:1.25 } },
        { id:'pm',  n:'Oyun kurucu', d:'Yaratıcı pasların merkezi, ara pas arar.', p:{ through:1.7, risky:1.35, hold:1.1 } },
        { id:'car', n:'Carrilero', d:'Yan koridorda mekik dokur, kanadı kapatır, basit pasla oyunu bağlar.', p:{ stay:0.35, press:1.2, inside:-0.25, risky:0.8, fwd:4 } },
        { id:'rpm', n:'Gezgin oyun kurucu', d:'Sahanın her yerinde topu ister, taşır ve yaratıcı pas arar. Yorucu bir rol.', p:{ roam:6, through:1.5, fwd:12, dribble:1.25, risky:1.2 } },
        { id:'mez', n:'Mezzala', d:'Yarı alana kayar, ceza sahasına koşu yapar, çalım dener.', p:{ fwd:15, inside:-0.35, dribble:1.35, shoot:1.25 } } ],
  AM: [ { id:'am',  n:'On numara', d:'Son pası arar, ara paslarla forvetleri besler.', p:{ through:1.85, risky:1.45, shoot:1.2 } },
        { id:'ss',  n:'Gölge forvet', d:'Forvetin arkasından ceza sahasına sızar, golcüdür.', p:{ fwd:13, shoot:1.65, run:1 } },
        { id:'tq',  n:'Trequartista', d:'Savunma yapmaz; boşlukta dolaşır, çalım ve kilit pasla fark yaratır.', p:{ roam:9, dribble:1.5, through:1.6, risky:1.4, press:0.5, shoot:1.2 } },
        { id:'apm', n:'Ofansif oyun kurucu', d:'Rakip savunmanın önünde topu tutar, oyunu yavaşlatıp kilit pası arar.', p:{ through:1.8, hold:1.3, risky:1.3, dribble:1.05 } },
        { id:'enc', n:'Serbest oyun kurucu', d:'Pozisyon tutmaz, topu bulduğu yere gider.', p:{ roam:7, through:1.6, dribble:1.3 } } ],
  WM: [ { id:'wm',  n:'Kanat orta saha', d:'Kanatta kalır, orta açar ve geri döner.', p:{ cross:1.3, fwd:7, wide:0.55 } },
        { id:'iw',  n:'İçe kat eden kanat', d:'Ters ayağıyla içeri girip şut veya pas arar.', p:{ cutIn:0.8, inside:0.25, shoot:1.45, cross:0.45, dribble:1.3 } },
        { id:'dw',  n:'Savunan kanat', d:'Beki korur, kanatta basar.', p:{ fwd:0, press:1.35, stay:0.5, cross:0.9 } } ],
  W:  [ { id:'w',   n:'Kanat', d:'Çizgiye iner, bol orta açar.', p:{ cross:1.75, wide:0.9, dribble:1.3, fwd:6, cutIn:0.08 } },
        { id:'if',  n:'İçe kat eden forvet', d:'İçeri kat edip kaleye yönelir; şut ve gol arar.', p:{ cutIn:0.88, inside:0.3, shoot:1.75, dribble:1.45, cross:0.3, fwd:10 } },
        { id:'raum', n:'Boşluk avcısı', d:'Topla az oynar; savunmanın kör noktasına koşup gol arar.', p:{ run:1, shoot:1.6, press:0.65, inside:0.22, cutIn:0.4, dribble:0.85, cross:0.6, fwd:8 } },
        { id:'wp',  n:'Kanat oyun kurucu', d:'Kanattan içeri gelip kilit pası arar.', p:{ through:1.55, risky:1.3, inside:0.35, cross:0.85, cutIn:0.5 } } ],
  ST: [ { id:'p',   n:'Golcü', d:'Ceza sahasında yaşar, savunma arkasına koşar.', p:{ shoot:1.5, fwd:6, hold:0.6, press:0.7, run:1 } },
        { id:'tm',  n:'Hedef forvet', d:'Uzun topları ve ortaları indirir, sırtı dönük oynar.', p:{ aerial:2.3, hold:1.45, dribble:0.6 } },
        { id:'f9',  n:'Sahte 9', d:'Orta sahaya düşer, stoperleri dışarı çeker, kanatlara alan açar.', p:{ drop:15, through:1.6, risky:1.3, shoot:0.9 } },
        { id:'cf',  n:'Komple forvet', d:'Her şeyi yapar: şut, pas, top tutma.', p:{ shoot:1.2, dribble:1.15, through:1.15, aerial:1.2 } },
        { id:'df',  n:'Savunan forvet', d:'Rakip orta sahaya baskı yapar, sırtı dönük top tutar ve arkadaşlarını oyuna sokar.', p:{ press:1.75, hold:1.3, tackle:1.2, shoot:0.85, drop:5 } },
        { id:'pf',  n:'Pres forveti', d:'Önde durmadan basar, savunmayı hata yapmaya zorlar.', p:{ press:1.95 } } ],
};
const DEFAULT_ROLE = { GK:'gk', CB:'cb', FB:'fbs', DM:'anc', CM:'cm', AM:'am', WM:'wm', W:'if', ST:'cf' };
function roleOf(slot, id) { const g = slotGroup(slot); const list = ROLES[g]; return list.find(r => r.id === id) || list.find(r => r.id === DEFAULT_ROLE[g]) || list[0]; }

// bireysel talimatlar
const XGC = 0.47;
const INS_SCALE = { cross:[0.3,1,2.3], shoot:[0.45,1,1.9], dribble:[0.4,1,1.9], risky:[0.6,1,1.7], press:[0.55,1,1.65], long:[0.5,1,1.7], through:[0.5,1,1.75], hold:[0.65,1,1.55], tackle:[0.8,1,1.3] };
function buildParams(slot, roleId, ins) {
  const r = roleOf(slot, roleId);
  const p = Object.assign({ cross:1, shoot:1, dribble:1, risky:1, through:1, long:1, hold:1, press:1, fwd:0, drop:0, inside:0, wide:0, cutIn:0, overlap:0, aerial:1, stay:0, roam:0, tackle:1, run:0, step:0, split:0, sweep:0 }, r.p);
  if (isWB(slot) && r.id === 'fbs') p.fwd += 6;
  ins = ins || {};
  for (const k in INS_SCALE) if (ins[k] != null && ins[k] !== 0) p[k] *= INS_SCALE[k][ins[k] + 1];
  if (ins.inside) { p.inside = Math.max(p.inside, 0.62); p.wide = 0; if (/^(LB|RB|LWB|RWB)$/.test(slot)) { p.cross *= 0.35; } }
  if (ins.wide) { p.wide = 1; p.inside = Math.min(p.inside, 0); }
  if (ins.cutIn) { p.cutIn = 0.88; p.cross *= 0.55; }
  if (ins.byline) { p.cutIn = 0.05; p.cross *= 1.4; p.wide = Math.max(p.wide, 0.8); }
  if (ins.overlap) { p.overlap = 1; p.fwd = Math.max(p.fwd, 24); p.wide = Math.max(p.wide, 0.7); }
  if (ins.fwd) p.fwd += ins.fwd * 11;
  if (ins.tackleHard) p.tackle *= 1.35;
  if (ins.roam) p.roam = Math.max(p.roam, 6);
  if (ins.run) p.run = 1;
  if (ins.stayBack) { p.fwd = Math.min(p.fwd, 0); p.stay = Math.max(p.stay, 0.6); }
  return p;
}

// ---------------- takım talimatları ----------------
// takım talimatı oyuncu parametrelerine uygulanır; oyuncuya özel talimat varsa o öncelikli
function teamPrm(tac, slot, p, ins) {
  ins = ins || {}; const pos = SLOT_POS[slot];
  const fb = /^(LB|RB)$/.test(pos), wing = /^(LW|RW|LM|RM)$/.test(pos), mid = /^(CM|AM)$/.test(pos), st = pos === 'ST';
  if (fb && !ins.inside && !ins.overlap && !ins.fwd) {
    if (tac.fbPlay === 'overlap') { p.overlap = 1; p.fwd = Math.max(p.fwd, 22); p.wide = Math.max(p.wide, 0.7); p.inside = 0; p.cross *= 1.15; }
    if (tac.fbPlay === 'underlap') { p.inside = Math.max(p.inside, 0.55); p.fwd = Math.max(p.fwd, 14); p.overlap = 0; p.wide = 0; p.cross *= 0.6; }
    if (tac.fbPlay === 'stay') { p.fwd = Math.min(p.fwd, 3); p.stay = Math.max(p.stay, 0.7); p.overlap = 0; p.cross *= 0.8; }
  }
  if (wing && !ins.cutIn && !ins.byline && !ins.wide && !ins.inside) {
    if (tac.wingPlay === 'hug') { p.wide = 1; p.inside = 0; p.cutIn = Math.min(p.cutIn, 0.1); p.cross *= 1.3; }
    if (tac.wingPlay === 'cutIn') { p.cutIn = Math.max(p.cutIn, 0.85); p.inside = Math.max(p.inside, 0.35); p.cross *= 0.6; p.shoot *= 1.15; }
  }
  if (mid && !ins.fwd) {
    if (tac.midRuns === 'stay') { p.fwd -= 6; p.stay = Math.max(p.stay, 0.4); p.shoot *= 0.8; }
    if (tac.midRuns === 'join') { p.fwd += 10; p.shoot *= 1.15; p.run = Math.max(p.run, 0.6); }
  }
  if (st) {
    if (tac.stPlay === 'drop') { p.drop += 7; p.hold *= 1.2; p.through *= 1.15; p.run = 0; }
    if (tac.stPlay === 'behind') { p.run = 1; p.drop = Math.max(0, p.drop - 4); }
  }
  if (slot !== 'GK') { p.dribble *= [0.6, 1, 1.45][tac.dribble ?? 1]; p.risky *= [0.86, 1, 1.14][tac.creative ?? 1]; p.roam += [0, 0, 1.6][tac.creative ?? 1]; p.shoot *= [0.75, 1, 1.3][tac.shotFilter ?? 1]; }
  return p;
}
const DEFAULT_TACTIC = () => ({
  formation:'4-2-3-1', mentality:2, passing:1, tempo:1, width:1, approach:'mixed', crossFreq:1, crossStyle:'mixed', focus:'mixed',
  gkDist:'mixed', counter:false, counterPress:false, regroup:false, lineHeight:1, engagement:1, pressing:1, offsideTrap:false,
  tackling:1, tightMark:false, preventCrosses:false, timeWasting:0, slots:[],
  buildUp:'mixed', fbPlay:'auto', wingPlay:'auto', midRuns:'auto', stPlay:'auto', dribble:1, creative:1, defWidth:1, pressTrap:'none', gkRelease:'normal', shotFilter:1,
  sp: { cornerTarget:'mixed', cornerType:'in', screenGK:true, stayBack:2, edge:true, cornerTakerL:null, cornerTakerR:null, fkTaker:null, penTaker:null,
        fkPref:'mixed', defMark:'mixed', posts:1, upfield:1 }
});

// ---------------- yardımcılar ----------------
const POSN = { GK:'KL', CB:'STP', LB:'SLB', RB:'SĞB', DM:'DOS', CM:'MO', AM:'OOS', LM:'SLO', RM:'SĞO', LW:'SLK', RW:'SĞK', ST:'SF', SS:'SF' };
function shortName(n) { const p = String(n).split(' '); return p.length > 1 ? p[p.length - 1] : n; }
function xgOf(ax, y, header) {
  const dx = L - ax, dy = Math.abs(y - CY), d = hyp(dx, dy);
  const a1 = Math.atan2(CY + 3.66 - y, dx), a2 = Math.atan2(CY - 3.66 - y, dx), ang = Math.abs(a1 - a2);
  let v = sig(-1.55 - 0.115 * d + 2.25 * ang);
  if (header) v *= 0.72;
  return clamp(v, 0.003, 0.8);
}
function threat(ax, y) { const d = hyp(L - ax, (y - CY) * 1.25); return 0.62 * Math.exp(-d / 13) + 0.26 * Math.exp(-d / 30) + 0.025 * ax / L; }
function segDist(px, py, ax, ay, bx, by) { const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay; const c = (vx * wx + vy * wy) / (vx * vx + vy * vy || 1); const t = clamp(c, 0, 1); return [hyp(px - (ax + t * vx), py - (ay + t * vy)), c]; }

// ---------------- maç ----------------
function Match(home, away, opts) {
  opts = opts || {};
  this.rng = mkRng(opts.seed || (Date.now() & 0xffffffff));
  this.t = 0; this.half = 1; this.state = 'pre'; this.events = []; this.commentary = [];
  this.stoppage = [0, 0]; this.listeners = [];
  this.teams = [this._mkTeam(home, 0), this._mkTeam(away, 1)];
  this.teams.forEach(t => { t.dayF = 1 + (this.rng() - 0.5) * 0.08; }); // günün formu: aynı kadro her maç aynı oynamaz
  this.ball = { x: L / 2, y: CY, owner: null, flight: null, z: 0 };
  this.poss = 0; this.lastTouch = null; this.restart = null; this.wait = 0; this.cpUntil = [0, 0]; this.ctUntil = [0, 0]; this.giftUntil = [0, 0];
  this.homeAdv = opts.neutral ? 0 : (opts.homeAdv != null ? opts.homeAdv : 1.025);
  this.ko = !!opts.ko; this.agg = opts.agg || null;
  this.detail = opts.detail !== false; if (opts.tcmp != null) this.tcmp = opts.tcmp;
  // maç sonu analiz kartı için ham veriler (bkz. MP.mkReport)
  this.rep = { dw: [0, 0], dl: [0, 0], aw: [0, 0], al: [0, 0], xgP: [0, 1].map(() => ({ open: 0, sp: 0, counter: 0, press: 0 })), big: [0, 0], bigMiss: [0, 0], zone: [0, 1].map(() => ({ box: [0, 0], head: [0, 0], long: [0, 0], sp: [0, 0] })), thr: [0, 0], spT: [-99, -99], ctK: ['', ''], fat60: null, flank: [0, 0], bigG: [0, 0] };
}
const MP = Match.prototype;
MP._mkTeam = function (t, side) {
  const tac = Object.assign(DEFAULT_TACTIC(), t.tactic || {}); tac.sp = Object.assign(DEFAULT_TACTIC().sp, (t.tactic || {}).sp || {});
  const team = { side, club: t.club, name: t.name, short: t.short || t.name, color: t.color || (side ? '#E5484D' : '#2D6BE4'), ai: !!t.ai, tactic: tac,
    famPoss: t.famPoss != null ? t.famPoss : 0.8, famPress: t.famPress != null ? t.famPress : 0.8, spFam: t.spFam || 0, spTrain: t.spTrain || 0, prep: t.prep || 0,
    on: [], bench: [], subsLeft: t.subs != null ? t.subs : 5, subsMade: 0, fam: t.familiarity != null ? t.familiarity : 0.9,
    st: { goals:0, shots:0, sot:0, xg:0, pass:0, passC:0, cross:0, crossC:0, corners:0, fouls:0, yellow:0, red:0, offside:0, tackles:0, inter:0, poss:0, saves:0, drib:0, bigCh:0, fk:0 } };
  const mk = (pl, slot, idx) => ({ id: pl.id, name: pl.name, sn: pl.sn || shortName(pl.name), num: pl.num || idx + 1, a: pl.a, ca: pl.ca || 100, pos: pl.pos, morale: pl.morale != null ? pl.morale : 60,
    cond: pl.cond != null ? pl.cond : 100, foot: pl.foot || 'R', side, slot, role: null, ins: null, prm: null, x: 0, y: 0, tx: 0, ty: 0, yc: 0, red: false, inj: false, out: false,
    posFit: pl.posFit ? pl.posFit(slot ? SLOT_POS[slot] : pl.pos) : 1, posFitFn: pl.posFit || null, mins: 0, onAt: 0, offAt: null,
    s: { pass:0, passC:0, kp:0, shots:0, sot:0, goals:0, ast:0, cross:0, crossC:0, tck:0, int:0, drib:0, fouls:0, saves:0, touches:0, aerW:0, clr:0, xg:0, err:0, conc:0 } });
  const form = FORMATIONS[tac.formation] || FORMATIONS['4-2-3-1'];
  t.players.slice(0, 11).forEach((pl, i) => { const p = mk(pl, form[i], i); team.on.push(p); });
  (t.bench || []).forEach((pl, i) => team.bench.push(mk(pl, null, 11 + i)));
  this._applyTactic(team);
  return team;
};
MP._applyTactic = function (team) {
  const tac = team.tactic, form = FORMATIONS[tac.formation] || FORMATIONS['4-2-3-1'];
  team.on.forEach((p, i) => {
    if (p.out) return;
    const sl = tac.slots[i] || {};
    p.slot = form[i] || p.slot; p.role = sl.role || DEFAULT_ROLE[slotGroup(p.slot)];
    p.ins = sl.ins || {}; p.prm = teamPrm(tac, p.slot, buildParams(p.slot, p.role, p.ins), p.ins); p.base = slotBase(tac.formation, p.slot);
    p.posFit = p.posFitFn ? p.posFitFn(SLOT_POS[p.slot]) : 1;
  });
};
MP.repShot = function (side, xg, zone, pen, ctx) { const r = this.rep; if (!r) return; const sp = zone === 'sp' || (ctx && ctx.sp) || this.t - r.spT[side] < 10;
  const ph = sp ? 'sp' : this.t < this.ctUntil[side] ? (r.ctK[side] || 'counter') : 'open'; r.xgP[side][ph] += xg; if (xg > 0.3 && !pen) r.big[side]++;
  const z = r.zone[side][sp && zone !== 'head' ? 'sp' : zone] || r.zone[side].sp; z[0]++; z[1] += xg; };
MP.duelW = function (w, air) { const r = this.rep; if (!r) return; (air ? r.aw : r.dw)[w]++; (air ? r.al : r.dl)[1 - w]++; };
MP.on = function (fn) { this.listeners.push(fn); };
MP.emit = function (ev) { ev.t = this.t; ev.min = this.minute(); this.events.push(ev); for (const f of this.listeners) try { f(ev); } catch (e) {} };
MP.minute = function () { const h = this.half, base = [0, 45, 90, 105][h - 1] * 60, len = (h <= 2 ? 45 : 15) * 60, tt = this.t * CLK - base; return tt > len ? ([45, 90, 105, 120][h - 1]) + '+' + Math.ceil((tt - len) / 60) : String(Math.floor((base + tt) / 60) + 1); };
MP.minNum = function () { return Math.min(90, Math.floor(this.t * CLK / 60)); };
MP.mt = function () { return this.t * CLK; };
MP.say = function (txt, kind, side, extra) { const lc = this.commentary[this.commentary.length - 1]; if (lc && lc.txt === txt) return; this.commentary.push(Object.assign({ min: this.minute(), txt, kind: kind || 'n', side, sc: [this.teams[0].st.goals, this.teams[1].st.goals] }, extra || null)); this.emit({ type:'say', txt, kind, side }); };

// takım bakışı dönüşümü
MP.dir = function (side) { return (side === 0) === (this.half % 2 === 1) ? 1 : -1; };
MP.tp = function (side, x, y) { return this.dir(side) > 0 ? [x, y] : [L - x, W - y]; };
MP.fp = function (side, ax, ay) { return this.dir(side) > 0 ? [ax, ay] : [L - ax, W - ay]; };

// efektif özellik
MP.eff = function (p, k) {
  const ev = p._ev || (p._ev = {}); let v = ev[k]; if (v == null) { const g = p.slot === 'GK' || p.pos === 'GK', mu = this.amean(k, g), tm = this.amean(k, g, p.side); v = ev[k] = mu * this.lvl() + (tm - mu) * (this.tcmp ?? TCMP) + (this.raw(p, k) - tm) * ACMP; } const mor = 0.93 + 0.14 * (p.morale / 100);
  const phys = /^(pac|acc|sta|str|agi|bal|jmp)$/.test(k);
  const cond = phys ? 0.72 + 0.28 * (p.cond / 100) : 0.86 + 0.14 * (p.cond / 100);
  const team = this.teams[p.side];
  const fam = /^(dec|pos|ant|otb|tea|cnc|vis)$/.test(k) ? 0.85 + 0.15 * team.fam : 1;
  const home = (team.dayF || 1) * (p.side === 0 && this.homeAdv ? 1 + (this.homeAdv - 1) * HADV : 1) * (1 + (team.prep || 0));
  const fit = p.slot === 'GK' || k === 'ref' ? 1 : 0.8 + 0.2 * p.posFit;
  const late = LIFT_D.has(k) && this.t * CLK > 3600 ? 1 - 0.05 * Math.min(1, (this.t * CLK - 3600) / 1800) : 1; // son dakikalarda konsantrasyon düşer
  return v * mor * cond * fam * home * fit * late * (LIFT_A.has(k) ? team.liftA || 1 : LIFT_D.has(k) ? team.liftD || 1 : 1);
};
// takımlar arası farkı sıkıştır: özellikler maçtaki ortalamaya doğru çekilir (sürpriz sonuçlar mümkün, sıralama korunur)
const ACMP = 0.8, TCMP = 0.42, HADV = 2; // ACMP: takım içi bireysel fark, TCMP: takımlar arası fark
MP.raw = function (p, k) { return G.DB ? G.DB.engAttr(p.ca || 100, p.a[k] || 8) : (p.a[k] || 8); };
// seviye: alt liglerde/zayıf maçlarda da maç akışı (şut, pozisyon) makul kalsın
MP.lvl = function () { if (this._lvl) return this._lvl; let s = 0, n = 0; for (const t of this.teams || []) for (const p of t.on) { s += p.ca || 100; n++; } return (this._lvl = clamp(Math.pow(138 / (n ? s / n : 138), 1.3), 0.78, 1.6)); };
MP.amean = function (k, gk, side) { const c = this._am || (this._am = {}), key = k + (gk ? 'G' : '') + (side ?? ''); if (c[key] != null) return c[key]; let s = 0, n = 0;
  for (const t of this.teams || []) if (side == null || t.side === side) for (const p of t.on.concat(t.bench)) { if ((p.slot === 'GK' || p.pos === 'GK') !== !!gk) continue; s += this.raw(p, k); n++; } return n ? (c[key] = s / n) : 10; };
MP.active = function (side) { return this.teams[side].on.filter(p => !p.out); };
MP.gk = function (side) { return this.teams[side].on.find(p => !p.out && p.slot === 'GK') || this.active(side)[0]; };

// ---------------- başlama ----------------
MP.kickoff = function (side) {
  this.state = 'play';
  this.teams.forEach(t => t.on.forEach(p => { if (p.out) return; const [ax, ay] = p.base; const k = Math.min(ax * 0.62, 49); const [x, y] = this.fp(t.side, k, ay); p.x = x; p.y = y; p.tx = x; p.ty = y; }));
  const att = this.active(side); const st = att.slice().sort((a, b) => b.base[0] - a.base[0])[0];
  st.x = L / 2; st.y = CY; this.giveBall(st, 0.4);
  const [mx, my] = this.fp(side, 50, CY); this.ball.x = mx; this.ball.y = my;
};
MP.giveBall = function (p, hold) {
  const prev = this.poss;
  if (this.ball.owner && this.ball.owner !== p) this.ball.owner.throwIn = false;
  this.ball.owner = p; this.ball.flight = null; this.ball.vx = 0; this.ball.vy = 0; this.ball.z = 0; p.hurry = false; p.duel = null;
  if (hyp(this.ball.x - p.x, this.ball.y - p.y) > 2.5) { this.ball.x = p.x; this.ball.y = p.y; }
  { const lt = this.lastTouch; let hands = false; if (p.slot === 'GK' && !this.restart) { const [gx, gy] = this.tp(p.side, p.x, p.y); hands = gx < 16.5 && Math.abs(gy - CY) < 20.16 && (!lt || lt.side !== p.side); }
    for (const t of this.teams) for (const q of t.on) if (q !== p) q.inHands = false; p.inHands = hands; if (hands) { p.handsT = this.t; this.dbg = this.dbg || {}; this.dbg.hands = (this.dbg.hands || 0) + 1; } }
  if (prev !== p.side) { this.onTurnover(p.side); }
  this.poss = p.side; this.lastTouch = p; p.s.touches++;
  p.hold = hold != null ? hold : this.holdTime(p);
  p.carry = null; p.dribN = 0;
};
MP.onTurnover = function (winner) {
  this.dbg = this.dbg || {}; this.dbg.turn = (this.dbg.turn || 0) + 1;
  this.teams[0].stall = 0; this.teams[1].stall = 0;
  const loser = 1 - winner, tl = this.teams[loser].tactic, tw = this.teams[winner].tactic;
  this.dbg['to' + loser] = (this.dbg['to' + loser] || 0) + 1; { const o = this.ball.owner; if (o && o.side === winner && this.tp(winner, o.x, o.y)[0] > 58) this.dbg['hiw' + winner] = (this.dbg['hiw' + winner] || 0) + 1; }
  if (tl.counterPress) this.cpUntil[loser] = this.t + 5.5;
  // savunma hatası: top rakip kaleye yakın kazanıldıysa hata yapan oyuncu bir an bocalar, kazanan taraf fırsatı hemen değerlendirmeye çalışır
  { const o = this.ball.owner; if (o && o.side === winner) { const [gx, gy] = this.tp(winner, o.x, o.y); const lt = this.lastTouch; const defErr = lt && lt.side === loser && /GK|CB|LB|RB|WB|DM/.test(lt.slot || '');
    if (defErr && gx > 66 && hyp(L - gx, gy - CY) < 30 && this.rng() < clamp(1.25 - (this.eff(lt, 'cmp') + this.eff(lt, 'dec') + this.eff(lt, 'cnc')) / 60 * 1.1, 0.2, 0.8)) { this.giftUntil[winner] = this.t + 3.2; this.dbg.gift = (this.dbg.gift || 0) + 1; if (lt.slot !== 'GK') { lt.stunUntil = this.t + 0.9; lt.beatenUntil = this.t + 1.4; } } } }
  // önde baskı: top rakip yarı sahada kazanılınca takım hızlı ve direkt bitirmeye çalışır
  { const o = this.ball.owner; if (o && o.side === winner && (tw.pressing === 2 || tw.engagement === 2 || this.t < this.cpUntil[winner] + 1)) { const [gx] = this.tp(winner, o.x, o.y); if (gx > 62) { this.ctUntil[winner] = this.t + 4; this.rep.ctK[winner] = 'press'; this.dbg.hiWin = (this.dbg.hiWin || 0) + 1; } } }
  // kontra: yalnızca top kendi yarı sahasında kazanıldığında ve rakip ileri çıkmışken anlamlıdır
  if (tw.counter) { const o = this.ball.owner; const qx = o ? this.tp(winner, o.x, o.y)[0] : 50; const upN = this.active(loser).filter(q => this.tp(winner, q.x, q.y)[0] < 55).length; if (qx < 55 && upN >= 5) { this.ctUntil[winner] = this.t + 7; this.rep.ctK[winner] = 'counter'; } }
};
MP.holdTime = function (p) {
  const tac = this.teams[p.side].tactic; const base = [3.4, 2.6, 2.15][tac.tempo];
  const dec = this.eff(p, 'dec'); let h = base * (1.15 - dec / 20 * 0.4) * (0.65 + this.rng() * 0.7) * p.prm.hold;
  // ilk dokunuş: top kontrol edilmeden karar verilmez
  h = Math.max(h, 0.75 - this.eff(p, 'fir') / 20 * 0.35);
  if (this.t < this.ctUntil[p.side]) h *= 0.78;
  if (this.t < this.giftUntil[p.side]) h *= 0.6;
  { const ax = this.tp(p.side, p.x, p.y)[0]; if (ax > 66) h *= (tac.passing === 0 ? 0.7 : 0.85) * clamp(1.25 - (this.eff(p, 'tec') + this.eff(p, 'fir')) / 40 * 0.5, 0.8, 1.1); }
  if (p.slot === 'GK') h *= tac.gkRelease === 'fast' ? 0.45 : tac.gkRelease === 'slow' ? 2 : 1;
  if (tac.timeWasting && this.leading(p.side) && this.t * CLK > 70 * 60) h *= 1 + tac.timeWasting * 0.4;
  return h;
};
MP.leading = function (side) { return this.teams[side].st.goals > this.teams[1 - side].st.goals; };

// ---------------- adım ----------------
// maç durumu psikolojisi (küçük ve açıklanabilir): farkı açan takım hafif rehavete girer, geride kalan takım daha istekli hücum eder. Şut sayısına bağlı gizli 'lastik bant' yoktur.
// mutlak seviye normalizasyonu: alt liglerde de maç akışı (şut, pozisyon) makul kalsın; takımlar arası fark korunur
MP.calcNorm = function () {
  let s = 0, n = 0; for (const t of this.teams) for (const p of t.on) for (const k of ['pas', 'fir', 'dec', 'tec', 'otb']) { s += G.DB ? G.DB.engAttr(p.ca || 100, p.a[k] || 8) : (p.a[k] || 8); n++; }
  const mean = n ? s / n : 13.5; this.nrm = clamp((13.8 - mean) * 0.85, -1.5, 6); return this.nrm;
};
const LIFT_A = new Set(['pas', 'fir', 'tec', 'dri', 'otb', 'vis', 'dec', 'cmp', 'fin', 'lon', 'cro', 'agi']);
const LIFT_D = new Set(['mar', 'tck', 'pos', 'cnc', 'wor', 'ant']);
MP.updLift = function () {
  const [a, b] = this.teams; const tot = a.st.shots + b.st.shots; const mins = this.t * CLK / 60;
  for (const [t, o] of [[a, b], [b, a]]) {
    const diff = t.st.goals - o.st.goals; let la = 1, ld = 1;
    if (diff >= 3) ld -= 0.06; else if (diff === 2) ld -= 0.03; else if (diff <= -2) la += 0.05; else if (diff === -1 && mins > 60) la += 0.03;
    // ezilen takım: geride kapanıp daha konsantre savunur, topu kazanınca daha cesur çıkar (gerçek maçlardaki "otobüs" etkisi)
    t.liftA = clamp(la, 0.95, 1.05); t.liftD = clamp(ld, 0.94, 1.02);
  }
};
MP.step = function (dt) {
  if (this.state === 'pre') { this.kickoff(0); this.say('Hakem düdüğünü çaldı, maç başladı!', 'whistle'); }
  if (this.state === 'ht' || this.state === 'ft') return;
  this.t += dt;
  if ((this._lt = (this._lt || 0) + dt) >= 20) { this._lt = 0; this.updLift(); }
  const T = this.t * CLK;
  const lim = this.half === 1 ? 45 * 60 + this.stoppage[0] : this.half === 2 ? 90 * 60 + this.stoppage[1] : this.half === 3 ? 105 * 60 + 30 : 120 * 60 + 60;
  if (this.half === 1 && T >= 44.5 * 60 && !this.stoppage[0]) { this.stoppage[0] = 60 * (1 + Math.floor(this.rng() * 3)); this.say('Dördüncü hakem ' + (this.stoppage[0] / 60) + ' dakika uzatma gösterdi.', 'n'); }
  if (this.half === 2 && T >= 89.5 * 60 && !this.stoppage[1]) { const ev = this.events.filter(e => e.type === 'goal' || e.type === 'sub' || e.type === 'card' || e.type === 'injury').length; this.stoppage[1] = 60 * clamp(2 + Math.floor(ev / 4 + this.rng() * 2), 2, 7); this.say('Dördüncü hakem ' + (this.stoppage[1] / 60) + ' dakika uzatma gösterdi.', 'n'); }
  if (T >= lim && !this.ball.flight && !this.restart?.critical) {
    if (this.half === 1) { this.state = 'ht'; this.t = (45 * 60 + this.stoppage[0]) / CLK; this.say('İlk yarı sona erdi. ' + this.scoreTxt(), 'whistle'); this.emit({ type:'ht' }); return; }
    if (this.half === 2 && this.ko && this.tied()) { this.state = 'etb'; this.say('Normal süre sona erdi: ' + this.scoreTxt() + '. Eşitlik bozulmadı, uzatmalar oynanacak.', 'whistle'); this.emit({ type:'etb' }); return; }
    if (this.half === 3) { this.half = 4; this.t = 105 * 60 / CLK; this.teams.forEach(t => t.on.forEach(p => { if (!p.out) p.cond = Math.min(100, p.cond + 2); })); this.kickoff(0); this.say('Uzatmaların ilk yarısı bitti. Takımlar taraf değiştirdi. ' + this.scoreTxt(), 'whistle'); return; }
    if (this.half === 4 && this.tied()) { this.shootout(); }
    this.state = 'ft'; this.say('Maç sona erdi! ' + this.scoreTxt() + (this.pens ? ' (Penaltılar: ' + this.pens.h + '–' + this.pens.a + ')' : ''), 'whistle'); this.emit({ type:'ft' }); this.finish(); return;
  }
  this.teams[this.poss].st.poss += dt;
  if (!this.rep.fat60 && T >= 3600) this.rep.fat60 = this.teams.map(t => { const q = t.on.filter(p => !p.out && p.slot !== 'GK'); return Math.round(q.reduce((a, p) => a + p.cond, 0) / Math.max(1, q.length)); });
  this.teams.forEach(t => t.on.forEach(p => { if (!p.out) p.mins += dt * CLK / 60; }));
  if (this.wait > 0) { this.wait -= dt; this.waitStep(dt); this.moveAll(dt, true); if (this.wait <= 0 && this.restart) this.doRestart(); return; }
  this.targets();
  this.moveAll(dt);
  this.fatigue(dt * CLK);
  this.aiManage();
  const b = this.ball;
  if (b.flight) { this.flightStep(dt); return; }
  if (b.owner) { this.ownerStep(dt); return; }
  this.looseStep(dt);
};
MP.scoreTxt = function () { return this.teams[0].short + ' ' + this.teams[0].st.goals + '–' + this.teams[1].st.goals + ' ' + this.teams[1].short; };
MP.resumeSecondHalf = function () { if (this.state !== 'ht') return; this.half = 2; this.t = 45 * 60 / CLK; this.teams.forEach(t => t.on.forEach(p => { if (!p.out) p.cond = Math.min(100, p.cond + 6); })); this.kickoff(1); this.say('İkinci yarı başladı.', 'whistle'); };
MP.tied = function () { const a = this.agg || [0, 0]; return this.teams[0].st.goals + a[0] === this.teams[1].st.goals + a[1]; };
MP.aggTxt = function () { const a = this.agg; if (!a) return ''; return 'Toplam: ' + (this.teams[0].st.goals + a[0]) + '–' + (this.teams[1].st.goals + a[1]); };
MP.resumeExtraTime = function () { if (this.state !== 'etb') return; this.half = 3; this.t = 90 * 60 / CLK; this.teams.forEach(t => { t.subsLeft += 1; t.on.forEach(p => { if (!p.out) p.cond = Math.min(100, p.cond + 4); }); }); this.kickoff(1); this.say('Uzatmalar başladı. Takımlara birer ek oyuncu değişikliği hakkı verildi.', 'whistle'); };
MP.shootout = function () {
  const order = side => this.active(side).slice().sort((a, b) => (b.a.pen * 1.2 + b.a.cmp) - (a.a.pen * 1.2 + a.a.cmp));
  const tk = [order(0), order(1)], gk = [this.gk(0), this.gk(1)];
  const seq = [], sc = [0, 0];
  const kick = (s, i) => { const p = tk[s][i % tk[s].length], g = gk[1 - s]; const pr = clamp(0.76 + (p.a.pen - 10) * 0.012 + (p.a.cmp - 10) * 0.008 - ((g ? g.a.ref : 10) - 10) * 0.009 - (p.cond < 50 ? 0.04 : 0), 0.5, 0.93); const ok = this.rng() < pr; if (ok) sc[s]++; seq.push({ side: s, pid: p.id, sn: p.sn, ok }); };
  for (let i = 0; i < 5; i++) { for (const s of [0, 1]) { kick(s, i); const left = [5 - i - 1 + (s === 0 ? 1 : 0), 5 - i - 1]; if (sc[0] + left[0] < sc[1] || sc[1] + left[1] < sc[0]) break; } if (sc[0] + (4 - i) < sc[1] || sc[1] + (4 - i) < sc[0]) break; }
  let i = 5; while (sc[0] === sc[1] && i < 30) { kick(0, i); kick(1, i); i++; }
  this.pens = { seq, h: sc[0], a: sc[1], winner: sc[0] > sc[1] ? 0 : 1 };
  this.say('Maç penaltı atışlarına gidiyor!', 'big');
  this.emit({ type:'pens', pens: this.pens });
};
MP.runToEnd = function () { let guard = 0; while (this.state !== 'ft' && guard++ < 200000) { if (this.state === "ht") this.resumeSecondHalf(); if (this.state === "etb") this.resumeExtraTime(); this.step(0.1); } return this; };

// ---------------- konumlanma ----------------
MP.offLine = function (defSide) { // savunan takımın son ikinci oyuncusunun x'i (savunan takım bakışında)
  const xs = this.active(defSide).map(p => this.tp(defSide, p.x, p.y)[0]).sort((a, b) => a - b);
  return xs[1] != null ? xs[1] : 20;
};
MP.targets = function (rs) {
  const b = this.ball;
  const ownerSide = b.owner ? b.owner.side : (b.flight ? b.flight.side : this.poss);
  for (const team of this.teams) {
    const side = team.side, tac = team.tactic, att = side === ownerSide;
    const [qx, qy] = this.tp(side, b.x, b.y);
    const width = [0.8, 1, 1.18][tac.width], push = [-11, -5, 0, 5, 9][tac.mentality];
    const lineAdj = [-10, 0, 9][tac.lineHeight];
    const oppLine = 105 - this.offLine(1 - side); // rakip savunma çizgisi (bu takım bakışında)
    const phase = clamp((qx - 28) / 42, 0, 1);
    const pressers = att ? [] : this.pressers(side);
    // ceza sahası savunması: tehlikeli rakiplere kale tarafından adam tut
    const guard = new Map();
    if (!att && qx < 40) {
      const myGoal = [0, CY];
      const foes = this.active(1 - side).map(o => { const [ox, oy] = this.tp(side, o.x, o.y); return { o, ox, oy, d: hyp(ox, oy - CY) }; }).filter(f => f.d < 34).sort((u, v) => u.d - v.d);
      const free = team.on.filter(p => !p.out && p.slot !== 'GK' && !pressers.includes(p));
      for (const f of foes) {
        if (!free.length) break;
        let bi = 0, bd = 1e9; free.forEach((p, i) => { const [px, py] = this.tp(side, p.x, p.y); const dd = hyp(px - f.ox, py - f.oy) + (/CB|LB|RB|WB|DM/.test(p.slot) ? -4 : 0); if (dd < bd) { bd = dd; bi = i; } });
        const p = free.splice(bi, 1)[0];
        const k = (f.o === b.owner) ? 2.4 : (team.tactic.tightMark ? 0.9 : 1.4);
        const vx = myGoal[0] - f.ox, vy = myGoal[1] - f.oy, vl = hyp(vx, vy) || 1;
        guard.set(p, [f.ox + vx / vl * k, f.oy + vy / vl * k]);
      }
      for (const p of free) guard.set(p, [clamp(qx * 0.45 + 6, 7, 22), CY + (qy - CY) * 0.3 + (p.base[1] - CY) * 0.35]);
    }
    for (const p of team.on) {
      if (p.out) continue;
      const pr = p.prm, [bx, by] = p.base; let x, y;
      if (p === b.owner) { this.carryTarget(p); if (!p.throwIn && !this.restart) this.inPitch(p); continue; }
      if (p.slot === 'GK') {
        if (att) { x = clamp(5 + (qx - 25) * 0.16 + (pr.sweep ? 6 : 0), 4, pr.sweep ? 28 : 18); y = CY + (qy - CY) * 0.1; }
        else { // açıyı kapat: top ile kale ortası arasındaki çizgide; top uzaktayken savunma arkasını süpürmek için öne çıkar
          const dx = Math.max(qx, 0.5), dy = qy - CY, dist = hyp(dx, dy);
          const pos = this.eff(p, 'pos') / 20, extra = (tac.lineHeight === 2 ? 3 : 0) + (pr.sweep ? 4 : 0);
          let off = dist < 30 ? 1 + dist * (0.07 + pos * 0.03) : 3.6 + (dist - 30) * (0.16 + (pr.sweep ? 0.06 : 0)) + extra;
          off = Math.min(off, pr.sweep ? 26 : 18);
          x = dx / dist * off; y = CY + dy / dist * off;
          if (off < 6) y = clamp(y, CY - 3.3, CY + 3.3); x = Math.max(x, 0.8); }
      } else if (att) {
        x = bx + (qx - 42) * 0.56 + push + 3 + pr.fwd * Math.max(phase, 0.45) - pr.drop * phase + Math.min(8, (team.stall || 0) * 0.8);
        y = CY + (by - CY) * width;
        if (pr.inside) y += (CY - y) * pr.inside * Math.max(phase, 0.55);
        if (pr.cutIn > 0.5 && !pr.inside) y += (CY - y) * 0.16 * Math.max(phase, 0.5);
        if (pr.wide) { const tl = by < CY ? 3 : 65; y += (tl - y) * pr.wide * phase * 0.75; }
        if (pr.overlap && (qy < CY) === (by < CY) && qx > 50) x = Math.max(x, qx + 4);
        if (pr.split && qx < 60) { x = Math.min(x, 24); y = CY + (by - CY) * 0.4; }
        if (pr.stay) x -= pr.stay * 8 * phase;
        y += (qy - CY) * 0.16;
        if (pr.roam) { x += Math.sin(this.t / 7 + p.num) * pr.roam; y += Math.cos(this.t / 9 + p.num) * pr.roam; }
        // savunma oyuncuları geri tutma: hücumda bile topun arkasında kal
        if (/CB/.test(p.slot)) x = Math.min(x, qx - 6, 58 + push);
        // ofsayt sınırı
        if (this.t < (p.goUntil || 0)) { x = p.goX; y = p.goY; }
        const runner = (pr.run && this.t < (p.runUntil || 0)) || this.t < (p.goUntil || 0);
        if (x > oppLine - 0.6 && !runner) x = oppLine - 0.6 - (p.num % 3) * 0.4;
        if (runner) x = Math.min(oppLine + 9, 100);
        x = clamp(x, 6, 101);
      } else {
        const def = /CB|LB|RB|LWB|RWB/.test(p.slot);
        const st = this.teams[1 - side].stall || 0;
        x = bx * 0.8 + (qx - 50) * 0.55 + (def ? lineAdj : lineAdj * 0.55) + 2.5 + push * 0.3 + Math.min(10, st * 0.9) * (qx > 55 ? 1 : 0);
        if (tac.regroup && this.t < (this.cpUntil[1 - side] || 0) + 4) x -= 4;
        if (!def && p.ins && p.ins.fwd) x += p.ins.fwd * 4.5; // ileri çık: savunmaya daha az döner; geride kal: daha çok
        y = CY + (by - CY) * [0.58, 0.7, 0.82][tac.defWidth ?? 1] + (qy - CY) * 0.5;
        if (def) x = Math.max(clamp(x, 7, 60), Math.min(qx - 18, 40) * (tac.lineHeight === 0 ? 0.6 : 0.75));
        x = clamp(x, 3, qx + 6);
        // markaj
        const opp = this.nearestOpp(p, 12, true);
        if (opp && (def || qx < 30)) { const k = (tac.tightMark ? 0.55 : 0.3) + (qx < 26 ? 0.3 : 0); const [ox, oy] = this.tp(side, opp.x, opp.y); x += (ox - x - 1.5) * k; y += (oy - y) * k; }
        if (guard.has(p)) { [x, y] = guard.get(p); }
        const pi = pressers.indexOf(p);
        if (pi >= 0 && b.owner) { const [ox, oy] = this.tp(side, b.owner.x, b.owner.y);
          if (pi === 0) { let gx = -ox, gy = CY - oy; if (tac.pressTrap === 'outside') { gy = (CY - oy) * 2.2; gx = -4; } else if (tac.pressTrap === 'inside') { gy = -(CY - oy) * 1.2 + (oy < CY ? -6 : 6); gx = -4; } const gl = hyp(gx, gy) || 1; x = ox + gx / gl * 1.1; y = oy + gy / gl * 1.1; }
          else { // pas yolunu kapat: topçunun en yakın takım arkadaşına giden hat
            let mate = null, md = 99; for (const q of this.active(b.owner.side)) { if (q === b.owner || q.slot === 'GK') continue; const d2 = hyp(q.x - b.owner.x, q.y - b.owner.y); if (d2 < md && d2 > 4) { md = d2; mate = q; } }
            if (mate) { const [mx, my] = this.tp(side, mate.x, mate.y); x = ox + (mx - ox) * 0.38; y = oy + (my - oy) * 0.38; } else { x = ox - 2.5; y = oy + (oy < CY ? 2 : -2); } } }
        // ortaları engelle: kanattaki rakibe yaklaş
        if (tac.preventCrosses && /LB|RB|LM|RM|LW|RW|LWB|RWB/.test(p.slot) && b.owner && Math.abs(qy - CY) > 14 && (qy < CY) === (by < CY)) { x += (qx - 2 - x) * 0.4; y += (qy - y) * 0.5; }
        x = clamp(x, 2, 103);
      }
      const [ax, ay] = this.fp(side, x, clamp(y, 1.5, 66.5)); p.tx = ax; p.ty = ay;
    }
  }
  this.duelDef();
  if (rs) return;
  if (!b.owner && !b.flight && !(this.wait > 0)) this.chase();
  else if (b.flight && b.flight.kind === 'pass' && b.flight.to && !b.flight.to.out && b.flight.outcome !== 'loose' && b.flight.outcome !== 'out') { const r = b.flight.to; r.tx = b.flight.x1; r.ty = b.flight.y1; r.hurry = true; }
  else if (b.flight && (b.flight.kind === 'fn' && !b.flight.shot || b.flight.kind === 'long' || b.flight.kind === 'clear' || b.flight.kind === 'gk')) this.chase(b.flight.x1, b.flight.y1, 0.6);
};
MP.chase = function (fx, fy, lead) {
  // serbest top: her takımdan topa en yakın iki oyuncu koşar (hedefi targets içinde verilir ki hareket ona göre olsun)
  const b = this.ball; let px, py;
  if (fx != null) { px = fx; py = fy; } else { px = clamp(b.x + (b.vx || 0) * 0.45, 0, 105); py = clamp(b.y + (b.vy || 0) * 0.45, 0, 68); }
  let best = null, bs = 99;
  for (const t of this.teams) {
    const ranked = t.on.filter(p => !p.out && (p.slot !== 'GK' || hyp(p.x - px, p.y - py) < 14)).map(p => [p, hyp(p.x - px, p.y - py) - this.eff(p, 'ant') / 20 * 1.5 - this.eff(p, 'acc') / 20]).sort((u, v) => u[1] - v[1]);
    const n = lead ? 1 : 2;
    ranked.slice(0, n).forEach(([p], i) => { p.tx = i ? b.x + (px - b.x) * 0.5 : px; p.ty = i ? b.y + (py - b.y) * 0.5 : py; p.hurry = true; });
    ranked.slice(n).forEach(([p]) => { p.hurry = false; });
    if (ranked[0] && ranked[0][1] < bs) { bs = ranked[0][1]; best = ranked[0][0]; }
  }
  return best;
};
MP.pressers = function (side) {
  // pres: en yakın oyuncu topa basar; tetikleyicilerde ikinci oyuncu pas yolunu kapatır
  const tac = this.teams[side].tactic, b = this.ball;
  if (!b.owner || b.owner.side === side || b.owner.inHands) return [];
  const o = b.owner; const [qx] = this.tp(side, b.x, b.y);
  const cp = this.t < this.cpUntil[side];
  const zone = [40, 64, 120][tac.engagement];
  const st = this.teams[o.side].stall || 0;
  const engaged = qx <= zone + Math.min(40, st * 6) || cp;
  const inten = (cp ? 1.6 : [0.7, 1, 1.4][tac.pressing]) * (0.75 + 0.35 * this.teams[side].famPress);
  const cand = this.active(side).filter(p => p.slot !== 'GK' && !((p.stunUntil || 0) > this.t) && !((p.beatenUntil || 0) > this.t)).map(p => [p, hyp(p.x - b.x, p.y - b.y) / (p.prm.press || 1)]).sort((u, v) => u[1] - v[1]);
  if (!cand.length) return [];
  const reach = engaged ? 12 + 11 * inten : 10 + 4 * inten;
  const out = [];
  if (cand[0][1] < reach) out.push(cand[0][0]);
  const [ox, oy] = this.tp(o.side, o.x, o.y);
  const trig = cp || Math.abs(oy - CY) > 25 || (engaged && ox < 32 && tac.engagement >= 1) || (o.fx != null && o.fx * this.dir(o.side) < -0.3);
  if (engaged && (inten >= 1.25 || trig) && cand[1] && cand[1][1] < reach * 0.85) out.push(cand[1][0]);
  if (engaged && cp && inten >= 1.5 && cand[2] && cand[2][1] < 12) out.push(cand[2][0]);
  return out;
};
MP.nearestOpp = function (p, maxD, any) {
  let best = null, bd = maxD || 99;
  for (const o of this.teams[1 - p.side].on) { if (o.out) continue; const d = hyp(o.x - p.x, o.y - p.y); if (d < bd) { bd = d; best = o; } }
  return best;
};
MP.pressureOn = function (p) { let bd = 99; for (const o of this.teams[1 - p.side].on) { if (o.out) continue; const d = hyp(o.x - p.x, o.y - p.y); if (d < bd) bd = d; } return bd; };
MP.moveAll = function (dt, slow) {
  // her oyuncunun bir hızı var: hedefe doğru ivmelenir, varmadan yavaşlar, ani yön değişimi yapamaz
  const own = this.ball.owner;
  for (const t of this.teams) for (const p of t.on) {
    if (p.out) continue;
    const dx = p.tx - p.x, dy = p.ty - p.y, d = hyp(dx, dy);
    let vmax = 5.4 + this.eff(p, 'pac') * 0.16; // ~6.5-8.6 m/s
    const urgent = p.hurry || p === own || (p.duel != null);
    if (!urgent) vmax *= slow ? 0.55 : (d > 10 ? 0.85 : 0.68);
    if (p === own) vmax *= p.duel ? 1.0 : p.carry ? 0.84 : 0.45;
    if ((p.stunUntil || 0) > this.t) vmax *= 0.15;
    const acc = 4.2 + this.eff(p, 'acc') * 0.22;
    const want = d < 0.15 ? 0 : Math.min(vmax, Math.sqrt(2 * acc * 1.3 * d));
    const wx = d > 0 ? dx / d * want : 0, wy = d > 0 ? dy / d * want : 0;
    let vx = p.vx || 0, vy = p.vy || 0; const ex = wx - vx, ey = wy - vy, el = hyp(ex, ey), mx = acc * dt * (want < hyp(vx, vy) ? 1.6 : 1);
    if (el > mx) { vx += ex / el * mx; vy += ey / el * mx; } else { vx = wx; vy = wy; }
    p.vx = vx; p.vy = vy; const sp = hyp(vx, vy);
    p.x += vx * dt; p.y = clamp(p.y + vy * dt, -1.5, 69.5); p.x = clamp(p.x, -2, 107);
    if (p === own && !p.throwIn && !this.restart) { if (p.x < 0.8 || p.x > 104.2) { p.x = clamp(p.x, 0.8, 104.2); p.vx = 0; } if (p.y < 0.8 || p.y > 67.2) { p.y = clamp(p.y, 0.8, 67.2); p.vy = 0; } }
    if (sp > 0.3) { p.fx = vx / sp; p.fy = vy / sp; }
    p.sprint = sp > 6.2;
  }
  const o = own;
  if (o) { // top ayağın önünde: sürerken dokunuşlarla ileri itilir
    let fx = o.fx, fy = o.fy; if (fx == null) { fx = this.dir(o.side); fy = 0; }
    const sp = hyp(o.vx || 0, o.vy || 0);
    const touch = sp > 1.2 ? 0.45 + 0.9 * ((this.t * 1.3 + o.num * 0.13) % 1) * Math.min(1, sp / 6) : 0.4;
    if (o.throwIn) { this.ball.x = o.x; this.ball.y = o.y; this.ball.z = 2.25; } // taç: top başın üstünde
    else if (o.inHands) { this.ball.x = o.x + fx * 0.25; this.ball.y = o.y + fy * 0.25; this.ball.z = 1.15; } // kaleci: top elde
    else { this.ball.x = o.x + fx * touch; this.ball.y = o.y + fy * touch; this.ball.z = 0; if (!this.restart) { this.ball.x = clamp(this.ball.x, 0.3, 104.7); this.ball.y = clamp(this.ball.y, 0.3, 67.7); } }
  }
};
MP.fatigue = function (dt) {
  for (const t of this.teams) { const inten = [0.85, 1, 1.4][t.tactic.pressing] * (t.tactic.counterPress ? 1.1 : 1) * [0.95, 1, 1.08][t.tactic.engagement] * ([0.92, 1, 1.08][t.tactic.tempo]);
    for (const p of t.on) { if (p.out) continue; const sta = this.eff(p, 'sta');
      const loss = dt / 60 * (p.slot === 'GK' ? 0.05 : 0.30) * (1.45 - sta / 20 * 0.85) * inten * (p.sprint ? 1.5 : 0.85);
      p.cond = Math.max(15, p.cond - loss); } }
};

// ---------------- topa sahip oyuncu ----------------
MP.carryTarget = function (p) {
  if (p.duel) return this.duelMove(p);
  if (!p.carry) {
    if (p.slot === 'GK') { p.tx = p.x; p.ty = p.y; return; }
    const o = this.nearestOpp(p, 3.5);
    if (o) { const dx = p.x - o.x, dy = p.y - o.y, dl = hyp(dx, dy) || 1; p.tx = p.x + dx / dl * 1.1; p.ty = clamp(p.y + dy / dl * 1.1, 1, 67); return; }
    const o2 = this.nearestOpp(p, 9); const sy = o2 ? (o2.y > p.y ? -1 : 1) : (Math.sin(this.t * 0.9 + p.num) > 0 ? 1 : -1); p.tx = p.x; p.ty = clamp(p.y + sy * 0.9, 1, 67); return;
  }
  const [cx, cy] = this.fp(p.side, p.carry[0], p.carry[1]); p.tx = cx; p.ty = cy;
};
MP.inPitch = function (p) { p.tx = clamp(p.tx, 1.2, 103.8); p.ty = clamp(p.ty, 1.2, 66.8); };
MP.duelVec = function (p) { const du = p.duel; const f = this.dir(p.side); return [f, 0, 0, du.s]; };
MP.duelMove = function (p) {
  const du = p.duel, k = du.t / du.dur, f = this.dir(p.side);
  if (k < 0.45) { p.tx = du.x0 + f * 0.6; p.ty = clamp(du.y0 + du.s * 1.6, 1, 67); }
  else if (du.ok) { p.tx = du.x0 + f * 5.5; p.ty = clamp(du.y0 + du.s * 0.6, 1, 67); }
  else { p.tx = du.x0 + f * 1.2; p.ty = clamp(du.y0 + du.s * 0.8, 1, 67); }
};
MP.duelDef = function () {
  const o = this.ball.owner; if (!o || !o.duel) return; const du = o.duel, d = du.d; if (!d || d.out) return;
  const k = du.t / du.dur, f = this.dir(o.side);
  if (k < 0.45) { d.tx = o.x + f * 1.1; d.ty = o.y; } else { d.tx = du.x0 + f * 0.8; d.ty = clamp(du.y0 + du.s * 1.6, 1, 67); }
};
MP.fx = function (k, p, extra) { if (!this.detail || !p) return; this.emit(Object.assign({ type:'fx', k, pid: p.id, side: p.side }, extra || null)); };
MP.resolveDuel = function (p) {
  const du = p.duel; p.duel = null; const d = du.d, side = p.side, team = this.teams[side];
  if (!d || d.out) { p.hold = 0.6; return; }
  if (du.ok) {
    p.s.drib++; team.st.drib++; p.dribN = (p.dribN || 0) + 1; d.beatenUntil = this.t + 1.5; d.stunUntil = this.t + 0.9; p.carry = [Math.min(du.cx, du.ax + 4.5), du.cy]; p.hold = 0.9;
    this.fx('drib', p); this.duelW(side);
    if (du.mv) { d.beatT = this.t; p.skill.ok = true; this.emit({ type:'skill', k: du.mv, name: SKN[du.mv], side, pid: p.id, vs: d.id, ok: true }); if (this.detail) this.say(p.sn + ' ' + SKN[du.mv] + ' ile ' + sfx.acc(d.sn) + ' geçti!', 'att', side, { skill: du.mv }); }
    else if (this.detail && du.ax > 65) this.say(p.sn + ' ' + sfx.acc(d.sn) + ' çalımla geçti!', 'att', side);
  } else {
    this.duelW(d.side);
    if (du.mv) { if (p.skill) p.skill.ok = false; this.emit({ type:'skill', k: du.mv, name: SKN[du.mv], side, pid: p.id, vs: d.id, ok: false }); if (this.detail && this.rng() < 0.5) this.say(p.sn + ' ' + SKN[du.mv].toLocaleLowerCase('tr') + ' denedi, ' + d.sn + ' yemedi.', 'def', d.side, { skill: du.mv }); }
    const tac = this.teams[d.side].tactic; const hard = [0.75, 1, 1.4][tac.tackling] * d.prm.tackle;
    { const [qax, qay] = this.tp(p.side, p.x, p.y); const ib = qax > 88.5 && Math.abs(qay - CY) < 20.16; if (this.rng() < 0.21 * hard * (ib ? 0.05 : 1)) return this.foul(d, p, hard); }
    d.s.tck++; this.teams[d.side].st.tackles++; p.s.err++; this.fx('tackle', d);
    if (this.rng() < (du.mv ? 0.8 : 0.65)) this.giveBall(d); else { this.lastTouch = d; this.loose(p.x, p.y, 3); }
  }
};
// ---------------- gösterişli hareketler ----------------
const SKN = { stepover: 'Makas', roulette: '360 dönüş', elastico: 'Elastiko', nutmeg: 'Bacak arası', heel: 'Topuk', feint: 'Vücut çalımı', rabona: 'Rabona' };
// çalım denemesinde hareket seçimi: yaratıcılık/teknik/top sürme yüksek oyuncu sık dener (20 yaratıcılıklı kanat maçta birkaç kez, stoper neredeyse hiç)
MP.pickSkill = function (p, d, ax, ay) {
  const A = k => (p.a && p.a[k]) || 8, fla = A('fla'), tec = A('tec');
  let pr = clamp(((fla * 1.2 + tec + A('dri') * 0.8) / 3 - 11) / 9, 0, 1); pr = pr * pr * 0.6 * (/CB|GK/.test(p.slot) ? 0.08 : /LB|RB|DM/.test(p.slot) ? 0.5 : 1);
  if (this.rng() >= pr) return null;
  const dd = hyp(d.x - p.x, d.y - p.y), wide = Math.abs(ay - CY) > 16;
  const M = { feint: [(A('agi') + A('bal')) / 2, 3], stepover: [(A('dri') + A('agi')) / 2, wide ? 3 : 1.6], roulette: [(A('bal') + A('tec') + A('str') * 0.5) / 2.5, wide ? 0.7 : 2], nutmeg: [(A('tec') + A('cmp')) / 2, dd < 2.4 ? 1.6 : 0.3],
    elastico: [(fla + tec) / 2, fla >= 15 && tec >= 15 ? 0.6 + (fla - 15) * 0.25 : 0], heel: [(fla + tec) / 2, fla >= 13 ? 0.3 + (fla - 13) * 0.1 : 0] };
  let tot = 0; const ks = Object.keys(M); for (const k of ks) tot += M[k][1] * Math.pow(M[k][0] / 12, 2); let r = this.rng() * tot, k = 'feint';
  for (const q of ks) { r -= M[q][1] * Math.pow(M[q][0] / 12, 2); if (r <= 0) { k = q; break; } }
  const risk = { feint: 0.08, stepover: 0.12, roulette: 0.15, nutmeg: 0.25, elastico: 0.3, heel: 0.3 }[k];
  return { k, b: (M[k][0] - 13) * 0.08 - risk };
};
// rabona: yüksek yaratıcılık ve teknikli oyuncu zayıf ayağının tarafında nadiren orta/pas/şutu rabona ile yapar (sadece süs; etkisi küçük)
MP.rabona = function (p, ay, via) {
  const fla = (p.a && p.a.fla) || 8, tec = (p.a && p.a.tec) || 8; if (fla < 15 || tec < 14 || p.slot === 'GK') return false;
  if (!((p.foot === 'R' && ay < CY - 4) || (p.foot === 'L' && ay > CY + 4))) return false;
  if (this.rng() > 0.012 * (fla - 14) * (tec - 13) / 3) return false;
  p.skill = { k: 'rabona', t: this.t, vs: null, via }; this.dbg = this.dbg || {}; this.dbg['rab' + p.side] = (this.dbg['rab' + p.side] || 0) + 1;
  this.emit({ type:'skill', k: 'rabona', name: SKN.rabona, side: p.side, pid: p.id, via, ok: true });
  if (this.detail) this.say(p.sn + ' rabona ile ' + ({ cross: 'ortaladı', pass: 'pas verdi', shot: 'vurdu' })[via] + '!', 'att', p.side, { skill: 'rabona' });
  return true;
};
MP.ownerStep = function (dt) {
  const p = this.ball.owner;
  if (p.duel) { p.duel.t += dt; if (p.duel.t >= p.duel.dur) this.resolveDuel(p); return; }
  // pres ve top kapma
  const tac = this.teams[1 - p.side].tactic;
  if (p.slot === 'GK') { if (!p.inHands) { const nd = this.nearestOpp(p, 5); if (nd && p.hold > 0.35) p.hold = 0.35; } }
  if (!p.inHands) for (const d of this.teams[1 - p.side].on) {
    if (d.out || d.slot === 'GK') continue;
    const dd = hyp(d.x - p.x, d.y - p.y); if (dd > 1.9 || (d.beatenUntil || 0) > this.t) continue;
    const [dqx] = this.tp(d.side, p.x, p.y);
    const rate = 0.08 * (0.8 + 0.3 * this.teams[d.side].famPress) * dt / 0.5 * [0.75, 1, 1.15][tac.tackling] * [0.85, 1, 1.12][tac.pressing] * d.prm.tackle * (d.pressing ? 0.75 : 1) * (dqx < 20 ? 1.8 : dqx < 35 ? 1.3 : 1) * (p.slot === 'GK' ? 0.15 : 1);
    if (this.rng() > rate) continue;
    this.tackle(d, p); return;
  }
  { const [sax] = this.tp(p.side, p.x, p.y); const tm = this.teams[p.side]; if (sax < 58 && this.pressureOn(p) > 6) tm.stall = (tm.stall || 0) + dt; else if (sax >= 58) tm.stall = Math.max(0, (tm.stall || 0) - dt * 3); }
  p.hold -= dt;
  if (p.carry) { const [ax, ay] = this.tp(p.side, p.x, p.y); if (hyp(ax - p.carry[0], ay - p.carry[1]) < 1) p.carry = null; }
  if (this.pressureOn(p) < 2.2) p.hold -= dt * 0.8;
  if (p.hold <= 0) this.decide(p);
};
MP.tackle = function (d, p) {
  if (p.slot === 'GK') { this.dbg = this.dbg || {}; this.dbg.gkTk = (this.dbg.gkTk || 0) + 1; }
  const tac = this.teams[d.side].tactic;
  const att = this.eff(d, 'tck') * 0.6 + this.eff(d, 'pos') * 0.2 + this.eff(d, 'str') * 0.2;
  const dfn = this.eff(p, 'dri') * 0.45 + this.eff(p, 'agi') * 0.2 + this.eff(p, 'str') * 0.2 + this.eff(p, 'bal') * 0.15;
  const hard = [0.75, 1, 1.45][tac.tackling] * d.prm.tackle;
  const foulP = clamp(0.29 * hard * (0.6 + this.eff(d, 'agg') / 20 * 0.8) * (1.3 - this.eff(d, 'tck') / 20 * 0.6), 0.02, 0.4);
  const [pax, pay] = this.tp(p.side, p.x, p.y); const inBoxT = pax > 88.5 && Math.abs(pay - CY) < 20.16;
  const foulP2 = inBoxT ? foulP * 0.065 : pax > 75 ? foulP * 0.7 : foulP;
  const r = this.rng();
  if (r < foulP2) { this.foul(d, p, hard); return; }
  const win = sig((att - dfn) / 4.6 + 0.12);
  if (this.rng() < win) { this.duelW(d.side);
    d.s.tck++; this.teams[d.side].st.tackles++;
    this.fx('tackle', d);
    if (this.rng() < 0.7) this.giveBall(d); else { this.lastTouch = d; this.loose(d.x, d.y, 4); }
    if (this.detail && this.rng() < 0.25) this.say(d.sn + ' araya girip topu kaptı.', 'def', d.side);
  } else { this.duelW(p.side); d.beatenUntil = this.t + 1.6; d.stunUntil = this.t + 0.6; if (p.carry && this.t - (p.lastBeat || -9) > 4) { p.lastBeat = this.t; p.s.drib++; this.teams[p.side].st.drib++; } if (p.hold > 0.5) p.hold = 0.5; this.fx('beat', p); }
};
MP.foul = function (d, p, hard) {
  p.stunUntil = this.t + 1.8; p.fallT = this.t; this.fx('foul', d);
  d.s.fouls++; this.teams[d.side].st.fouls++;
  const [ax, ay] = this.tp(p.side, p.x, p.y);
  let card = null; let cp = 0.115 * hard * (0.5 + this.eff(d, 'agg') / 20) + (ax > 70 ? 0.09 : 0) + (ax > 50 && this.teams[p.side].st.goals >= this.teams[d.side].st.goals && this.t * CLK > 4800 ? 0.04 : 0);
  if (d.yc) cp *= 0.22; // sarı kartlı oyuncu daha temkinli girer
  if (this.rng() < cp * 0.015) card = 'red'; else if (this.rng() < cp) card = 'yellow';
  if (card === 'yellow') { d.yc++; this.teams[d.side].st.yellow++; if (d.yc >= 2) card = 'red2'; }
  if (card === 'red' || card === 'red2') { this.teams[d.side].st.red++; this.sendOff(d); }
  this.say(d.sn + ', ' + p.sn + ' karşısında faul yaptı.' + (card === 'yellow' ? ' Sarı kart!' : card === 'red2' ? ' İkinci sarıdan kırmızı kart!' : card === 'red' ? ' Direkt kırmızı kart!' : ''), card ? 'card' : 'n', d.side, card ? { card } : null);
  if (card) this.emit({ type:'card', card, side: d.side, pid: d.id, name: d.name });
  // sakatlık riski
  if (this.rng() < 0.009 * hard * (p.cond < 55 ? 1.6 : 1)) this.injure(p);
  const inBox = ax > 88.5 && Math.abs(ay - CY) < 20.16;
  if (inBox) { this.setRestart({ type:'pen', side: p.side, at:[94, CY], critical:true }, 2.5); this.say('Penaltı!', 'big', p.side); this.emit({ type:'pen', side: p.side }); return; }
  this.setRestart({ type:'fk', side: p.side, at:[ax, ay] }, ax > 68 ? 2 : 1);
};
MP.sendOff = function (p) { p.red = true; p.out = true; p.offAt = this.t * CLK; this.emit({ type:'sendoff', side:p.side, pid:p.id }); if (this.ball.owner === p) this.ball.owner = null; };
MP.injure = function (p) {
  if (p.inj) return; p.inj = true; const sev = this.rng(); p.injDays = sev < 0.6 ? 3 + Math.floor(this.rng() * 8) : sev < 0.9 ? 10 + Math.floor(this.rng() * 25) : 30 + Math.floor(this.rng() * 90);
  this.say(p.sn + ' acı içinde yerde, sakatlandı gibi görünüyor.', 'inj', p.side); this.emit({ type:'injury', side:p.side, pid:p.id, name:p.name });
  if (this.teams[p.side].ai) this.autoSub(p.side, p);
};

// ---------------- karar ----------------
MP.decide = function (p) {
  const side = p.side, team = this.teams[side], tac = team.tactic, pr = p.prm;
  const [ax, ay] = this.tp(side, p.x, p.y);
  const press = this.pressureOn(p);
  const cands = [];
  const risk = [0.75, 0.88, 1, 1.13, 1.28][tac.mentality] * pr.risky * (this.t < this.ctUntil[side] ? 1.35 : 1);
  const aExp = 4.6 / risk;
  const dirness = [0.6, 1, 1.4][tac.passing] * (this.t < this.ctUntil[side] ? 1.6 : 1);
  const curT = threat(ax, ay);
  const oppSide = 1 - side;
  const opps = this.active(oppSide).map(o => { const [ox, oy] = this.tp(side, o.x, o.y); return { o, x: ox, y: oy }; });
  const oppLine = 105 - this.offLine(oppSide);
  const isGK = p.slot === 'GK'; const thr = p.throwIn; p.throwIn = false;
  // kaleye giden yol: önünde (kaleci hariç) savunmacı yoksa ya da top az önce rakip hatasıyla kazanıldıysa net fırsat
  const gD0 = hyp(L - ax, ay - CY); let lane = 0; if (!isGK && gD0 < 30) for (const o of opps) { if (o.o.slot === 'GK') continue; if (o.x > ax - 0.5) { const k = (o.x - ax) / Math.max(1, L - ax); const cyL = ay + (CY - ay) * clamp(k, 0, 1); if (Math.abs(o.y - cyL) < 2.2 + (o.x - ax) * 0.18) lane++; } }
  const gift = !isGK && !thr && this.t < this.giftUntil[side] && gD0 < 32; const clearRun = !isGK && !thr && gD0 < 20 && lane === 0 && press > 2.5;
  const finish = gift || clearRun;
  const stall = team.stall || 0, free = !isGK && press > 6 && ax < 60; const prog = free ? 1 + Math.min(1.5, stall * 0.12) : 1;
  // ---- paslar
  for (const r of this.active(side)) {
    if (r === p) continue;
    let [rx, ry] = this.tp(side, r.x, r.y);
    if (r.slot === 'GK' && (ax > 40 || press > 4)) continue;
    let d = hyp(rx - ax, ry - ay); if (d < 3 || d > (thr ? 26 : 65)) continue;
    let type = d < 18 ? 's' : d < 32 ? 'm' : 'l';
    if (isGK) { if (tac.gkDist === 'short' && d > 35) continue; if (tac.gkDist === 'long' && d < 30) continue; }
    // ara pas: savunma arkasına koşu
    let through = false;
    if (rx > oppLine - 8 && rx < oppLine + 1 && ax < rx && r.slot !== 'GK' && (/ST|AM|W|LM|RM|LST|RST|LAM|RAM|LW|RW/.test(r.slot) || (this.t < (r.goUntil || 0) && !/CB|GK/.test(r.slot)))) {
      const tx = Math.min(oppLine + 9, 99), ty = ry + (CY - ry) * 0.15;
      if (hyp(tx - ax, ty - ay) < 50) { through = true; rx = tx; ry = ty; d = hyp(rx - ax, ry - ay); type = 't'; }
    }
    const ps = this.passProb(p, r, ax, ay, rx, ry, type, opps, press);
    const v = threat(rx, ry) - curT;
    let w = through ? Math.pow(ps, aExp) * Math.exp(v * 5) : Math.pow(ps, aExp) * Math.exp(v * 7 * dirness + 0.016 * dirness * clamp(rx - ax, -15, 25));
    if (tac.passing === 0) { if (d < 16) w *= 1.45; else if (d > 28) w *= 0.5; }
    if (tac.passing === 2) { if (d > 28) w *= 1.6; if (rx - ax > 15) w *= 1.2; if (d < 14) w *= 0.7; }
    if (type === 'l') w *= pr.long * 0.44;
    if (through) w *= 0.34 * clamp((105 - oppLine) / 38, 0.6, 1.8) * pr.through * (this.eff(p, 'vis') / 13) * (r.prm.run ? 1.3 : 1) * (tac.passing === 0 ? 0.8 : 1);
    if (this.t < (r.goUntil || 0) && r.goFrom === p && rx > ax + 2) w *= 2.0 * [1.25, 1, 0.8][tac.passing];
    // son bölgede kısa paslarla ceza sahasına girme (tiki-taka); yanlamasına boş paslar azalır
    if (tac.passing === 0 && rx > 78 && Math.abs(ry - CY) < 20 && d < 20) w *= 1.5;
    if (!isGK && press > 4 && ax > 35 && ax < 75 && Math.abs(rx - ax) < 4 && d > 10) w *= 0.7;
    if (tac.focus !== 'mixed') { const ch = ry < 22 ? 'left' : ry > 46 ? 'right' : 'center'; if (ch === tac.focus) w *= 1.6; }
    if (rx < ax - 5) w *= (tac.tempo === 2 ? 0.7 : 1) * (ax > 70 ? 0.85 : 1);
    if (free) { if (rx > ax + 8) w *= prog; else if (rx < ax + 2) w /= prog; }
    if (r.prm.overlap && rx > ax + 2 && Math.abs(ry - CY) > Math.abs(ay - CY) - 2) w *= 1.9;
    if (r.prm.inside && ax < 50) w *= 1.25;
    if (r.prm.split && ax < 40) w *= 1.3;
    if (isGK && /CB/.test(r.slot) && tac.gkDist === 'short') w *= 2.0;
    if (ax < 40 && tac.buildUp === 'short') { if (d > 28) w *= 0.35; else if (d < 20) w *= 1.3; }
    if (ax < 45 && tac.buildUp === 'long' && rx - ax > 28) w *= 2.2;
    if (r.slot === 'GK') w *= 0.35;
    if (ax < 38 && press < 3.5 && ps < 0.85 && (isGK || /CB|LB|RB|WB|DM/.test(p.slot))) w *= ps * ps * (press < 2 ? 0.6 : 0.85);
    if (!isGK && ax > 30 && ax < 78 && rx > ax + 6) w *= 1.2; // orta alanda ileri oyna
    if (team.st.goals > this.teams[oppSide].st.goals && this.t * CLK > 80 * 60 && rx < ax) w *= 1.3;
    // aynı oyuncuya hemen geri pas (verkaç dışında) ve kendi ceza sahası önünde yatay pas: kötü karar
    if (p.lastPassFrom === r && this.t - (p.lastPassT || 0) < 4 && rx < ax + 6) w *= 0.35;
    // verkaç: pası veren arkadaş ileri koştuysa topu hemen ona geri ver (teknik oyuncular daha sık)
    else if (p.lastPassFrom === r && this.t - (p.lastPassT || 0) < 3.5 && rx > ax + 4 && ax > 50) w *= 1.5 * clamp((this.eff(p, 'pas') + this.eff(p, 'tec') + this.eff(r, 'otb')) / 39, 0.6, 1.5);
    // son bölgede kısa kombinasyon: hatlar arasında boş arkadaşa tek-iki dokunuşluk paslar; teknik/vizyon/topsuz alan özellikleri belirler
    if (ax > 64 && d < 20 && rx > ax - 2 && !isGK) { let rd2 = 99; for (const o of opps) { const dd = hyp(o.x - rx, o.y - ry); if (dd < rd2) rd2 = dd; }
      if (rd2 > 2.6) { const cmb = (this.eff(p, 'pas') + this.eff(p, 'tec') + this.eff(p, 'vis') * 0.5 + this.eff(r, 'fir') + this.eff(r, 'otb')) / 54; w *= 1 + Math.max(0, cmb - 0.7) * (tac.passing === 0 ? 2.2 : tac.passing === 1 ? 1.4 : 0.7) * (rx > 80 ? 1.3 : 1); } }
    if (ax < 28 && rx < 30 && Math.abs(ry - ay) > 18) w *= 0.3;
    // geri pas: baskı yokken gereksiz geri oynama azaltılır; vizyon ve karar özelliği yüksek oyuncu ileriyi daha çok arar
    if (rx < ax - 3 && !isGK) { const back = (press < 1.6 ? 0.5 : press < 3 ? 0.3 : 0.16) * (ax > 45 && ax < 80 && press >= 3 ? 0.75 : 1); const iq = (this.eff(p, 'vis') + this.eff(p, 'dec')) / 26; w *= back / clamp(iq, 0.75, 1.35) * (ax > 75 ? 1.15 : 1); }
    // ceza sahası çevresinde: şut pozisyonundaki oyuncu topu geri çevirmek yerine daha iyi konumdaki arkadaşını arar
    if (hyp(L - ax, ay - CY) < 20 && !isGK && xgOf(rx, ry) < xgOf(ax, ay) * 0.8 && rx < ax) w *= 0.45;
    if (finish && xgOf(rx, ry) < xgOf(ax, ay) * 1.3) w *= rx < ax ? 0.3 : 0.6;
    if (thr) { if (through) continue; w *= ps; }
    cands.push({ k: 'pass', r, rx, ry, ps: thr ? Math.min(0.97, ps + 0.05) : ps, type: thr ? 's' : type, through, w, thr });
  }
  // ---- maç ritmi: çok şut atan takımın karşısında rakip kapanır, hiç şut bulamayan takım daha istekli olur
  const expSh = 2 + 10 * Math.min(this.t * CLK, 5400) / 5400; const shRatio = (team.st.shots + 2) / expSh;
  const rhythm = clamp(Math.pow(shRatio, -0.35), 0.75, 1.35);
  // ---- şut
  const goalD = hyp(L - ax, ay - CY);
  if (thr) { /* taç: yalnızca pas */ } else if (goalD < 34 && !isGK) {
    const xg = xgOf(ax, ay) * (press < 1.6 ? 0.6 : press < 3 ? 0.85 : 1);
    const shI = Math.pow(pr.shoot, 1.5); let w = Math.pow(xg, 1.25) * 0.09 * shI;
    if (pr.cutIn > 0.5 && goalD < 27 && Math.abs(ay - CY) < 14) w *= 1.7; // içeri kat eden: ters ayakla şut arar
    if (goalD > 18) { const lonF = Math.pow(this.eff(p, 'lon') / 12, 1.5); w *= lonF * (tac.approach === 'shootSight' ? 2.2 : tac.approach === 'workBox' ? 0.3 : 1);
      if (goalD < (pr.shoot > 1.2 ? 32 : 30) && press > 1.2 && Math.abs(ay - CY) < 17) w += (press > 4 ? 0.016 : 0.011) * lonF * shI * (tac.approach === 'shootSight' ? 2.2 : tac.approach === 'workBox' ? 0.15 : 1) * [0.6, 1, 1.5][tac.shotFilter ?? 1]; }
    if (tac.approach === 'workBox' && xg < 0.07) w *= 0.4;
    if ((tac.shotFilter ?? 1) === 0 && xg < 0.06) w *= 0.4;
    w *= [0.75, 0.85, 1, 1.12, 1.25][tac.mentality] * rhythm;
    if (finish && goalD < 22) w = Math.max(w, 0.2) * (gift ? 2.2 : 1.5) * (goalD < 14 ? 1.4 : 1);
    cands.push({ k: 'shot', w, xg });
  }
  // ---- orta
  const wide = Math.abs(ay - CY);
  const earlyOk = tac.crossStyle === 'early' || (p.ins && p.ins.cross === 1);
  if (!thr && wide > 12 && ax > (earlyOk ? 57 : 70) && !isGK) {
    const nBox = this.active(side).filter(q => { if (q === p) return false; const [qx, qy] = this.tp(side, q.x, q.y); return qx > 86 && Math.abs(qy - CY) < 19; }).length;
    if (nBox > 0) {
      let w = 0.14 * Math.pow(nBox, 0.75) * [0.15, 1, 1.75][tac.crossFreq] * pr.cross * (this.eff(p, 'cro') / 13);
      if (tac.crossStyle === 'early' && ax < 86) w *= 1.8;
      if (ax > 92) w *= 1.4;
      if (pr.inside > 0.4) w *= 0.35;
      cands.push({ k: 'cross', w: w * Math.min(1.3, rhythm) });
    }
  }
  // ---- taşıma / çalım
  if (!isGK && !thr) {
    let cone = 99; for (const o of opps) { if (o.x > ax - 1 && Math.abs(o.y - ay) < (o.x - ax) * 0.8 + 3) { const dd = hyp(o.x - ax, o.y - ay); if (dd < cone) cone = dd; } }
    let dirY = 0;
    if (pr.cutIn && wide > 10) dirY = (CY - ay) > 0 ? 1 : -1;
    const cutting = pr.cutIn > 0.5 && wide > 9 && ax > 55;
    // çalımcı profili: top sürme, çeviklik, yaratıcılık ve hız; yüksek olan oyuncu gerçekten adam eksiltmeye çalışır, düşük olan topu çabuk verir
    const drR = (this.eff(p, 'dri') * 1.25 + this.eff(p, 'agi') + this.eff(p, 'fla') * 0.6 + this.eff(p, 'acc') * 0.55) / 3.4;
    const drF = Math.pow(clamp(drR / 12, 0.4, 1.7), 3);
    if (finish && goalD > 11) { const len = Math.min(goalD - 9, 10); const cx = Math.min(ax + (L - ax) / goalD * len, 100), cy = clamp(ay + (CY - ay) / goalD * len, 2, 66);
      cands.push({ k: 'carry', cx, cy, w: (gift ? 1.6 : 1.0) * Math.sqrt(drF) * (cone > 4 ? 1 : 0.5) });
    }
    if (cone > 7) {
      const len = clamp(cone - 4, 4, free ? 16 : 12);
      const cx = Math.min(ax + len * (cutting ? 0.6 : 1), 102), cy = clamp(ay + (cutting ? dirY * len * 0.7 : (CY - ay) * 0.12), 2, 66);
      let w = 0.5 * Math.sqrt(drF) * Math.exp((threat(cx, cy) - curT) * 7) * Math.sqrt(pr.dribble) * (cutting ? 1.5 : 1);
      if (/CB/.test(p.slot)) w *= free ? 0.9 : pr.dribble > 1 ? 0.8 : 0.4;
      if (free) w *= 1.3 * prog;
      cands.push({ k: 'carry', cx, cy, w });
    } else {
      let w = 0.02 * pr.dribble * drF * (ax > 60 ? 0.95 : ax > 40 ? 0.7 : 0.3) * (cutting ? 1.5 : 1) * (cone < 4.5 ? 1 : 0.7);
      if (/CB|GK/.test(p.slot)) w *= 0.2;
      w *= (p.dribN || 0) >= 2 ? 0.12 : p.dribN === 1 ? 0.55 : 1; // aynı topla art arda çalım denemesi: ikiden sonra pas/orta/şut ara
      const cx = Math.min(ax + 7 * (cutting ? 0.5 : 1), 102), cy = clamp(ay + (cutting ? dirY * 6 : (this.rng() - 0.5) * 6), 2, 66);
      cands.push({ k: 'takeon', cx, cy, w });
    }
  }
  // ---- uzaklaştır
  // baskı altında kendi yarısında güvenli oyna: uzaklaştır / uzun oyna
  if (!thr && ax < 38 && (press < 3.2 || (isGK && !p.inHands))) { const danger = ax < 22 ? 2.2 : ax < 30 ? 1.4 : 0.8; cands.push({ k: 'clear', w: 0.32 * danger * (press < 1.5 ? 2.4 : press < 2.4 ? 1.5 : 1) * (tac.passing === 2 ? 1.5 : tac.passing === 0 ? 0.6 : 1) * (isGK ? 1.5 : 1) * (/CB|LB|RB|WB/.test(p.slot) && press < 2.4 ? 1.6 : 1) }); }
  if (!cands.length) cands.push({ k: 'clear', w: 1 });
  // seçim: karar özelliği yüksekse en iyiyi daha sık seçer
  const sharp = (0.75 + this.eff(p, 'dec') / 20 * 0.7 * (0.8 + 0.2 * team.fam)) * (tac.tempo === 2 ? 0.85 : 1);
  let tot = 0; for (const c of cands) { c.w = Math.pow(Math.max(c.w, 1e-6), sharp); tot += c.w; }
  let r = this.rng() * tot, pick = cands[cands.length - 1];
  for (const c of cands) { r -= c.w; if (r <= 0) { pick = c; break; } }
  this.execute(p, pick, ax, ay, opps);
};
MP.passProb = function (p, r, ax, ay, rx, ry, type, opps, press) {
  const d = hyp(rx - ax, ry - ay);
  let ps = { s: 0.975, m: 0.915, l: 0.75, t: 0.6 }[type];
  const skill = (this.eff(p, 'pas') * 0.55 + this.eff(p, 'tec') * 0.2 + this.eff(p, (type === 'l' || type === 't') ? 'vis' : 'dec') * 0.25) / 20;
  ps += (skill - 0.6) * 0.46 - d * 0.0012;
  if (press < 2) ps -= 0.09; else if (press < 4) ps -= 0.035;
  { const ot = this.teams[1 - p.side].tactic; if (press < 4 && (ot.pressing === 2 || this.t < this.cpUntil[1 - p.side])) ps -= 0.035 * (0.7 + 0.3 * this.teams[1 - p.side].famPress); }
  ps += (this.teams[p.side].famPoss - 0.75) * 0.07;
  const tmp = this.teams[p.side].tactic.tempo; if (tmp === 2) ps -= 0.05; else if (tmp === 0) ps += 0.015;
  let keep = 1;
  for (const o of opps) {
    const [dl, c] = segDist(o.x, o.y, ax, ay, rx, ry); if (c < (type === 'l' ? 0.75 : 0.05) || c > 1.05) continue;
    const reach = 1.0 + (type === 'l' ? 0.3 : 0.8) + this.eff(o.o, 'ant') / 20 * 1.0;
    if (dl < reach) keep *= 1 - (reach - dl) / reach * (0.55 + this.eff(o.o, 'ant') / 20 * 0.25) * (type === 'l' ? 0.6 : 1);
  }
  ps *= keep;
  let rd = 99; for (const o of opps) { const dd = hyp(o.x - rx, o.y - ry); if (dd < rd) rd = dd; }
  if (type !== 't') { if (rd < 1.4) ps -= 0.14; else if (rd < 3) ps -= 0.05; }
  else { ps += (this.eff(r, 'otb') + this.eff(r, 'acc')) / 40 * 0.2 - 0.1; const dl = this.teams[1 - p.side].tactic.lineHeight; ps += dl === 2 ? 0.12 : dl === 0 ? -0.08 : 0; }
  ps += (this.eff(r, 'fir') - 11) / 20 * 0.08;
  if (rx > 86 && Math.abs(ry - CY) < 21) ps *= 0.85; else if (rx > 72) ps *= 0.9;
  return clamp(ps, 0.03, 0.985);
};

MP.execute = function (p, c, ax, ay, opps) {
  this.dbg = this.dbg || {}; const z = ax < 35 ? 'D' : ax < 70 ? 'M' : ax < 88 ? 'F' : 'B'; this.dbg[c.k + z] = (this.dbg[c.k + z] || 0) + 1;
  const side = p.side, team = this.teams[side];
  if (c.k === 'pass') return this.doPass(p, c, ax, ay, opps);
  if (c.k === 'shot') return this.doShot(p, ax, ay, false);
  if (c.k === 'cross') return this.doCross(p, ax, ay);
  if (c.k === 'carry') { p.carry = [c.cx, c.cy]; p.hold = 1.2 + this.rng() * 1.2; return; }
  if (c.k === 'takeon') {
    this.dbg['tko' + side] = (this.dbg['tko' + side] || 0) + 1;
    const d = this.nearestOpp(p, 6); if (!d) { p.carry = [c.cx, c.cy]; p.hold = 1; return; }
    const att = this.eff(p, 'dri') * 0.45 + this.eff(p, 'agi') * 0.2 + this.eff(p, 'acc') * 0.15 + this.eff(p, 'fla') * 0.1 + this.eff(p, 'tec') * 0.1;
    const df = this.eff(d, 'tck') * 0.35 + this.eff(d, 'mar') * 0.15 + this.eff(d, 'pos') * 0.2 + this.eff(d, 'acc') * 0.15 + this.eff(d, 'agi') * 0.15;
    const mv = this.pickSkill(p, d, ax, ay); // gösterişli çalım: yetenekli oyuncuda biraz daha etkili, ama kayıp riski taşır
    const ok = this.rng() < sig((att - df) / 3.6 - (ax > 75 ? 0.95 : 0.7) + (mv ? mv.b : 0));
    const sd = (d.y > p.y ? -1 : 1) * (this.rng() < 0.7 ? 1 : -1);
    p.duel = { d, t: 0, dur: 0.7 + this.rng() * 0.35, ok, cx: c.cx, cy: c.cy, s: sd, ax, x0: p.x, y0: p.y, mv: mv && mv.k }; p.hold = 99; p.carry = null;
    if (mv) { p.skill = { k: mv.k, t: this.t, vs: d.id }; this.dbg['sk' + side] = (this.dbg['sk' + side] || 0) + 1; }
    this.fx('duel', p);
    return;
  }
  if (c.k === 'clear') {
    p.s.clr++;
    // uzaklaştırma: rastgele değil, ileride boşta kalan arkadaşa (hedef forvet, kanat) yönelir; pas ve soğukkanlılık isabeti belirler
    let tx, ty; { const opps2 = this.active(1 - side).map(o => this.tp(side, o.x, o.y)); let best = null, bs = -1e9;
      for (const r of this.active(side)) { if (r === p || r.slot === 'GK') continue; const [rx, ry] = this.tp(side, r.x, r.y); if (rx < ax + 18) continue;
        const near = Math.min(...opps2.map(([ox, oy]) => hyp(ox - rx, oy - ry))); const sc = near * 1.4 + this.aerial(r) * 0.35 + (rx - ax) * 0.05 - Math.abs(hyp(rx - ax, ry - ay) - 42) * 0.08; if (sc > bs) { bs = sc; best = [rx, ry]; } }
      const acc = clamp((this.eff(p, 'pas') + this.eff(p, 'cmp') + this.eff(p, 'tec')) / 45, 0.25, 1.1), sp = (1.15 - acc) * 22;
      if (best) { tx = best[0] + (this.rng() - 0.5) * sp; ty = best[1] + (this.rng() - 0.5) * sp; }
      else { tx = ax + 35 + this.rng() * 20; ty = ay < CY ? 8 + this.rng() * 10 : 50 + this.rng() * 10; } // kimse yoksa taç çizgisine yakın güvenli bölge
      tx = clamp(tx, 40, 100); ty = clamp(ty, 3, 65); }
    if (this.rng() < 0.22) { const [ox, oy] = this.fp(side, clamp(tx * 0.8, 20, 95), ay < CY ? -2 : 70); p.kickT = this.t; this.ball.owner = null; this.lastTouch = p; this.ball.flight = { kind:'fn', side, from:p, x0:p.x, y0:p.y, x1:ox, y1:oy, t:0, dur: Math.max(0.8, hyp(ox - p.x, oy - p.y) / 22), zp: 5, fn: () => { this.lastTouch = p; return this.ballOut(); } }; return; }
    this.longBall(p, tx, ty, 'clear');
  }
};
MP.doPass = function (p, c, ax, ay, opps) {
  const side = p.side, team = this.teams[side];
  p.s.pass++; team.st.pass++;
  const [x2, y2] = this.fp(side, c.rx, c.ry);
  if ((c.type === 'm' || c.type === 'l') && this.rabona(p, ay, 'pass')) c.ps = Math.max(0.05, c.ps - 0.03);
  const ok = this.rng() < c.ps;
  { this.dbg = this.dbg || {}; const z = 'P' + (ax < 35 ? 'D' : ax < 70 ? 'M' : 'F') + c.type; this.dbg[z] = (this.dbg[z] || 0) + 1; const dz = c.rx < ax - 3 ? 'BK' : c.rx > ax + 3 ? 'FW' : 'LT'; this.dbg[dz] = (this.dbg[dz] || 0) + 1; if (ax > 35 && ax < 70) this.dbg['M' + dz] = (this.dbg['M' + dz] || 0) + 1; }
  let to = c.r, outcome = 'ok';
  let endX = x2, endY = y2;
  // alıcının koşusuna önden atılır
  if (!c.through) { const r = c.r, vx = r.vx || 0, vy = r.vy || 0, vl = hyp(vx, vy); if (vl > 0.8) { const lead = Math.min(3, vl * 0.5); endX += vx / vl * lead; endY += vy / vl * lead; } }
  if (!ok) {
    let best = null, bd = 99, bc = 0.5;
    // havadan uzun topu yoldaki oyuncu kesemez: yalnızca topun düştüğü bölgedeki savunmacı araya girer
    const air = c.type === 'l' || (c.type === 't' && hyp(c.rx - ax, c.ry - ay) > 30);
    for (const o of opps) { const [dl, cc] = segDist(o.x, o.y, ax, ay, c.rx, c.ry); if (cc < (air ? 0.78 : 0) || cc > 1.1) continue; const sc = dl - this.eff(o.o, 'ant') / 20; if (sc < bd) { bd = sc; best = o; bc = cc; } }
    if (best && bd < 3.5) { to = best.o; outcome = 'int'; const k2 = clamp(bc, 0.2, 1); [endX, endY] = this.fp(side, ax + (c.rx - ax) * k2, ay + (c.ry - ay) * k2); }
    else if (c.type === 'l' || c.type === 't') { outcome = this.rng() < 0.12 + (1 - this.eff(p, 'pas') / 20) * 0.12 ? 'out' : 'loose'; }
    else outcome = 'loose';
    if (c.through && outcome !== 'int') { const tr = this.teams[1 - side].tactic.offsideTrap ? 0.5 : 0.28; if (this.rng() < tr * (1.3 - this.eff(c.r, 'otb') / 20 * 0.7)) outcome = 'offside'; }
    if (outcome === 'loose') { const an = this.rng() * 6.283, mg = (c.type === 'l' || c.type === 't' ? 1.5 : 2.5) + this.rng() * (2 + (1.15 - this.eff(p, 'pas') / 20) * 4); endX = clamp(endX + Math.cos(an) * mg, 1, 104); endY = clamp(endY + Math.sin(an) * mg, 1, 67); }
    if (outcome === 'out') { // fazla sert: top pasın kendi yönünde biraz daha gider; çizgiyi geçmiyorsa sahada kalır
      const dx = endX - p.x, dy = endY - p.y, dl = hyp(dx, dy) || 1; const over = 6 + this.rng() * 12; const ox = endX + dx / dl * over, oy = endY + dy / dl * over;
      if (oy < -0.5 || oy > 68.5 || ox < -0.5 || ox > 105.5) { const k = Math.min(1, ...[oy < -0.5 ? (-1.5 - endY) / (oy - endY) : 1, oy > 68.5 ? (69.5 - endY) / (oy - endY) : 1, ox < -0.5 ? (-1.5 - endX) / (ox - endX) : 1, ox > 105.5 ? (106.5 - endX) / (ox - endX) : 1].filter(v => v > 0)); endX = endX + (ox - endX) * k; endY = endY + (oy - endY) * k; this.dbg = this.dbg || {}; this.dbg.pOut = (this.dbg.pOut || 0) + 1; }
      else { outcome = 'loose'; endX = clamp(ox, 1, 104); endY = clamp(oy, 1, 67); }
    }
  }
  endX = clamp(endX, -1, 106); endY = clamp(endY, -2, 70);
  const D = hyp(endX - p.x, endY - p.y);
  const lofted = c.type === 'l' || (c.type === 't' && D > 30) || !!c.thr;
  // yerden pas: 9-19 m/sn ortalama; havadan: daha yavaş ama uzun
  let dur = c.thr ? 0.45 + D / 14 : lofted ? 0.9 + D / 23 : D / clamp(7.5 + D * 0.42, 9, 19);
  if (to && outcome !== 'out' && outcome !== 'loose') { const run = hyp(to.x - endX, to.y - endY); dur = Math.max(dur, run / (5.2 + this.eff(to, 'pac') * 0.12) + 0.15); }
  dur = Math.max(0.3, dur);
  this.ball.owner = null; this.lastTouch = p; p.kickT = this.t; p.lastPassTo = c.r; c.r.lastPassFrom = p; c.r.lastPassT = this.t;
  this.ball.flight = { side, from: p, to, rcv: c.r, x0: this.ball.x, y0: this.ball.y, x1: endX, y1: endY, t: 0, dur, kind: 'pass', type: c.type, outcome, through: c.through, loft: lofted, h: c.thr ? 1.8 + D * 0.04 : lofted ? clamp(D * 0.11, 2.2, 11) : 0, thr: !!c.thr };
  if (c.through) { c.r.runUntil = this.t + dur + 1.5; if (ok) this.rep.thr[side]++; }
  if (ok) { team.st.passC++; p.s.passC++; }
  // ver-kaç: kısa pastan sonra pası veren boşluğa koşar (kısa pas ve yüksek tempo bunu artırır)
  if (ok && c.type === 's' && ax > 42 && ax < 90 && p.slot !== 'GK' && !/CB/.test(p.slot || '')) {
    const tac = team.tactic; const g = 0.22 * [1.7, 1, 0.6][tac.passing] * [0.8, 1, 1.35][tac.tempo] * ((this.eff(p, 'otb') + this.eff(p, 'wor')) / 26) * (c.rx > ax - 2 ? 1 : 0.5);
    if (this.rng() < g) { const gx = Math.min(ax + 11 + this.rng() * 5, 97), gy = ay + (CY - ay) * 0.35 + (this.rng() - 0.5) * 6; p.goUntil = this.t + dur + 2.4; p.goX = gx; p.goY = gy; p.goFrom = c.r; }
  }
};
MP.longBall = function (p, tx, ty, kind) {
  const side = p.side; const [x1, y1] = this.fp(side, tx, ty);
  this.ball.owner = null; this.lastTouch = p; p.kickT = this.t;
  this.ball.flight = { side, from: p, to: null, x0: p.x, y0: p.y, x1, y1, t: 0, dur: Math.max(1, hyp(x1 - p.x, y1 - p.y) / 22), kind: kind || 'long' };
};
MP.flightStep = function (dt) {
  const f = this.ball.flight; f.t += dt; const k = Math.min(1, f.t / f.dur);
  if (f.kind === 'fn') {
    const e = f.shot ? k : 1 - Math.pow(1 - k, 1.3);
    this.ball.x = f.x0 + (f.x1 - f.x0) * e; this.ball.y = f.y0 + (f.y1 - f.y0) * e; this.ball.z = (f.zp || 0) * Math.sin(k * Math.PI) + (f.zEnd || 0) * k;
    if (f.gk && !f.gk.out) { f.gk.tx = f.gkx; f.gk.ty = f.gky; f.gk.hurry = true; if (k > 0.55) f.gk.diveT = f.gk.diveT && this.t - f.gk.diveT < 1 ? f.gk.diveT : this.t; }
    if (k < 1) return; this.ball.flight = null; this.ball.z = 0; if (f.gk) f.gk.hurry = false; return f.fn();
  }
  const ground = f.kind === 'pass' ? !f.loft : !(f.kind === 'cross' || f.kind === 'long' || f.kind === 'clear');
  // yerden: sürtünmeyle yavaşlar (başta hızlı, sonda ~%40 hızla varır); havadan: neredeyse sabit yatay hız
  const e = ground ? k * (1.45 - 0.45 * k) : k * (1.12 - 0.12 * k);
  this.ball.x = f.x0 + (f.x1 - f.x0) * e; this.ball.y = f.y0 + (f.y1 - f.y0) * e; this.ball.z = ground ? 0 : Math.sin(k * Math.PI) * (f.h || (f.kind === 'cross' ? 4.5 : 7)) + (f.thr ? (1 - k) * 2.25 : 0);
  if (f.to && !f.to.out && f.outcome !== 'loose' && f.outcome !== 'out') { f.to.tx = f.x1; f.to.ty = f.y1; f.to.hurry = true; }
  if (k < 1) return; if (f.to) f.to.hurry = false;
  if (f.kind === 'pass') {
    if (f.outcome === 'ok' && f.type === 'l' && f.to) { const dd = this.nearestOpp(f.to, 2.6); if (dd) { const A = this.aerial(f.to) + (this.eff(f.to, 'fir') - 10) * 0.2, D = this.aerial(dd); if (this.rng() > sig((A - D) / 2.5 - 0.2)) { dd.s.aerW++; this.duelW(dd.side, 1); if (this.rng() < 0.5) return this.giveBall(dd); this.lastTouch = dd; return this.loose(dd.x, dd.y, 5); } f.to.s.aerW++; this.duelW(f.to.side, 1); } }
    if (f.outcome === 'ok') { const r = f.to; const gap = hyp(r.x - f.x1, r.y - f.y1);
      if (gap > 2.6) { const vx = f.x1 - f.x0, vy = f.y1 - f.y0, vl = hyp(vx, vy) || 1; this.ball.flight = null; this.looseT = this.t; this.ball.vx = vx / vl * 4; this.ball.vy = vy / vl * 4; return; }
      if (gap > 0.8) { r.x += (f.x1 - r.x) * 0.5; r.y += (f.y1 - r.y) * 0.5; }
      this.giveBall(r); if (f.through) { const [ax] = this.tp(r.side, r.x, r.y); if (ax > 82 && this.detail) this.say(sfx.gen(f.from.sn) + ' ara pasıyla ' + r.sn + ' savunmanın arkasında!', 'att', r.side); } return; }
    if (f.outcome === 'int') { const o = f.to; if (hyp(o.x - f.x1, o.y - f.y1) > 2.2) { o.x += (f.x1 - o.x) * 0.6; o.y += (f.y1 - o.y) * 0.6; } o.s.int++; this.teams[o.side].st.inter++; this.fx('int', o); this.giveBall(o); return; }
    if (f.outcome === 'offside') { this.teams[f.side].st.offside++; const [ax, ay] = this.tp(1 - f.side, this.ball.x, this.ball.y); this.say((f.to ? f.to.sn : 'Hücum oyuncusu') + ' ofsayta yakalandı.', 'n', f.side); this.setRestart({ type:'fk', side: 1 - f.side, at:[clamp(ax, 5, 100), ay], quick:true }, 1); return; }
    if (f.outcome === 'out') { this.lastTouch = f.from || this.lastTouch; return this.ballOut(); }
    { const vx = f.x1 - f.x0, vy = f.y1 - f.y0, vl = hyp(vx, vy) || 1; this.ball.owner = null; this.ball.flight = null; this.looseT = this.t; this.ball.vx = vx / vl * 5; this.ball.vy = vy / vl * 5; return; }
  }
  if (f.kind === 'cross') return this.resolveCross(f);
  if (f.kind === 'long' || f.kind === 'clear' || f.kind === 'gk') return this.aerialSecond(f);
};
MP.loose = function (x, y, spread) {
  const b = this.ball; b.owner = null; b.flight = null; this.looseT = this.t;
  const tx = clamp(x + (this.rng() - 0.5) * spread * 2, 1, 104), ty = clamp(y + (this.rng() - 0.5) * spread * 2, 1, 67);
  const d = hyp(tx - b.x, ty - b.y);
  if (d > 14) { // uzak: havadan gider, düşünce seker
    const x0 = b.x, y0 = b.y; b.vx = 0; b.vy = 0;
    b.flight = { kind:'fn', side: this.lastTouch ? this.lastTouch.side : this.poss, x0, y0, x1: tx, y1: ty, t: 0, dur: Math.max(0.8, d / 21), zp: Math.min(10, d / 4.5), fn: () => { this.looseT = this.t; b.vx = (tx - x0) / d * 3.2; b.vy = (ty - y0) / d * 3.2; } };
    return;
  }
  b.vx = (tx - b.x) * 1.4; b.vy = (ty - b.y) * 1.4;
};
MP.ballOut = function () {
  const b = this.ball; const lt = this.lastTouch ? this.lastTouch.side : this.poss; b.vx = b.vy = 0;
  if (b.y < 0 || b.y > 68) { const s = 1 - lt; const [ax, ay] = this.tp(s, clamp(b.x, 1, 104), b.y); b.y = clamp(b.y, -1, 69); return this.setRestart({ type:'throw', side: s, at:[clamp(ax, 5, 100), ay < CY ? 0 : 68] }, 1.4); }
  const att = [0, 1].find(s => (b.x > L / 2) === (this.dir(s) > 0)); const def = 1 - att;
  if (lt === def) { const [, ay] = this.tp(att, b.x, clamp(b.y, 0, 68)); return this.setRestart({ type:'corner', side: att, at:[105, ay < CY ? 0 : 68] }, 2); }
  return this.setRestart({ type:'gk', side: def }, 2);
};
MP.looseStep = function (dt) {
  dt = dt || 0.5; const b = this.ball;
  // top yuvarlanır, sürtünmeyle yavaşlar
  if (b.vx || b.vy) { b.x += b.vx * dt; b.y += b.vy * dt; const fr = Math.exp(-1.4 * dt); b.vx *= fr; b.vy *= fr; if (hyp(b.vx, b.vy) < 0.25) { b.vx = 0; b.vy = 0; } }
  b.z = 0;
  if (b.y < -0.4 || b.y > 68.4 || b.x < -0.4 || b.x > 105.4) return this.ballOut();
  const sp = hyp(b.vx || 0, b.vy || 0); const px = clamp(b.x + (b.vx || 0) * 0.45, 0, 105), py = clamp(b.y + (b.vy || 0) * 0.45, 0, 68);
  const best = this.chase();
  const near = []; for (const t of this.teams) for (const p of t.on) { if (!p.out && hyp(p.x - b.x, p.y - b.y) < 1.3) near.push(p); }
  if (near.length && sp < 18) {
    let w = near[0]; if (near.length > 1) { let bv = -99; for (const p of near) { const v = this.eff(p, 'ant') + this.eff(p, 'str') * 0.5 + this.eff(p, 'bal') * 0.5 + this.rng() * 8 - hyp(p.x - b.x, p.y - b.y) * 4; if (v > bv) { bv = v; w = p; } } }
    this.teams.forEach(t => t.on.forEach(p => p.hurry = false)); b.vx = b.vy = 0; return this.giveBall(w);
  }
  if (this.t - (this.looseT || 0) > 7 && best) { best.x = b.x; best.y = b.y; b.vx = b.vy = 0; this.giveBall(best); }
};
MP.aerialSecond = function (f) {
  // uzun top: hedef bölgedeki hava topu mücadelesi
  const bx = this.ball.x, by = this.ball.y;
  const cand = []; for (const t of this.teams) for (const p of t.on) { if (p.out || p.slot === 'GK') continue; const d = hyp(p.x - bx, p.y - by); if (d < 7) cand.push([p, d]); }
  if (!cand.length) return this.loose(bx, by, 3);
  const att = cand.filter(c => c[0].side === f.side).sort((a, b) => a[1] - b[1])[0], def = cand.filter(c => c[0].side !== f.side).sort((a, b) => a[1] - b[1])[0];
  if (att && !def) return this.giveBall(att[0]);
  if (!att) return this.giveBall(def[0]);
  const A = this.aerial(att[0]) - att[1] * 0.6, D = this.aerial(def[0]) - def[1] * 0.6;
  const win = this.rng() < sig((A - D) / 2.5);
  const w = win ? att[0] : def[0]; w.s.aerW++; this.duelW(w.side, 1);
  if (this.rng() < 0.55) this.giveBall(w); else { this.lastTouch = w; this.loose(w.x, w.y, 5); }
};
MP.aerial = function (p) { return this.eff(p, 'hea') * 0.4 + this.eff(p, 'jmp') * 0.35 + this.eff(p, 'str') * 0.15 + this.eff(p, 'bra') * 0.1 + (p.prm.aerial - 1) * 2; };

// ---------------- şut ----------------
MP.doShot = function (p, ax, ay, header, ctx) {
  if (this.t < this.giftUntil[p.side]) { this.dbg = this.dbg || {}; this.dbg.gS = (this.dbg.gS || 0) + 1; }
  const side = p.side, team = this.teams[side], opp = this.teams[1 - side];
  this.dbg = this.dbg || {}; const dk = (ctx && ctx.sp) || (header ? 'head' : ctx && ctx.ast ? 'cross' : 'open'); this.dbg[dk] = (this.dbg[dk] || 0) + 1; this.dbg['ax' + Math.floor(ax / 10)] = (this.dbg['ax' + Math.floor(ax / 10)] || 0) + 1;
  const press = this.pressureOn(p);
  let xg = xgOf(ax, ay, header);
  if (header) xg *= 0.9; else if (press < 1.6) xg *= 0.65; else if (press < 3) xg *= 0.85;
  if (!header && hyp(L - ax, ay - CY) > 18) xg *= 2.6; // ceza sahası dışı: iyi vuruşta kaleciyi çaresiz bırakan şutlar
  if (ctx && ctx.mult) xg *= ctx.mult;
  { let nb = 0; const g0 = this.gk(1 - side); for (const o of this.active(1 - side)) { if (o === g0) continue; const [ox, oy] = this.tp(side, o.x, o.y); if (ox > ax - 0.5) { const [dl] = segDist(ox, oy, ax, ay, L, CY); if (dl < 3.2) nb++; } } xg *= Math.pow(0.72, Math.min(nb, 4)); }
  xg = clamp(xg * 1.4, 0.005, 0.88);
  const longR = hyp(L - ax, ay - CY) > 18; if (longR && !header) this.dbg.lsh = (this.dbg.lsh || 0) + 1;
  const skill = header ? (this.eff(p, 'hea') * 0.6 + this.eff(p, 'jmp') * 0.2 + this.eff(p, 'cmp') * 0.2) : longR ? (this.eff(p, 'lon') * 0.6 + this.eff(p, 'tec') * 0.25 + this.eff(p, 'cmp') * 0.15) : (this.eff(p, 'fin') * 0.6 + this.eff(p, 'cmp') * 0.25 + this.eff(p, 'tec') * 0.15);
  const gk = this.gk(1 - side);
  const gkS = gk ? (this.eff(gk, 'ref') * 0.45 + this.eff(gk, 'oo') * (longR ? 0.1 : 0.3) + this.eff(gk, 'han') * 0.15 + this.eff(gk, 'pos') * (longR ? 0.3 : 0.1)) : 5;
  const sk = longR && !header ? 0.5 + Math.pow(skill / 20, 1.5) * 1.35 : 0.42 + Math.pow(skill / 20, 1.3) * 1.04;
  const shD0 = hyp(L - ax, ay - CY), giftS = this.t < this.giftUntil[side];
  const nearK = header ? 1.65 : 1; // kale önünde net vuruş: forvet affetmez
  const goalP = clamp(xg * (0.95 + xg * 0.35) * 0.58 * sk * (1.3 - gkS / 20 * 0.62) * nearK * (giftS ? 1.15 : 1) * (shD0 > 18 && !header ? 3.4 : 1), 0.004, 0.62); // net fırsatlar daha sık gole döner, zayıf şutlar daha az
  let blockP = 0; for (const o of this.active(1 - side)) { if (o === gk) continue; const [ox, oy] = this.tp(side, o.x, o.y); if (ox > ax && ox < L) { const [dl] = segDist(ox, oy, ax, ay, L, CY); if (dl < 2) blockP += 0.34; } }
  if (blockP && hyp(L - ax, ay - CY) > 18) blockP += 0.1;
  blockP = clamp(blockP, 0, 0.55) * (header ? 0.3 : 1);
  // istatistik xG'si: şutçu ve kaleci kalitesinden arındırılmış, ortalama oyuncunun bu pozisyondan gol bulma olasılığı (blok dahil)
  const xgS = clamp(goalP * (1 - blockP) * 0.96 / sk * 0.93 / (1.3 - gkS / 20 * 0.62), 0.004, 0.85);
  p.s.shots++; team.st.shots++; team.st.xg += xgS; p.s.xg += xgS;
  if (xgS > 0.3) team.st.bigCh++;
  this.repShot(side, xgS, header ? 'head' : shD0 > 18 ? 'long' : 'box', false, ctx);
  this.emit({ type:'shot', side, pid: p.id, xg: xgS, header: !!header });
  { const D = this.dbg, z = header ? 'H' : shD0 > 18 ? 'L' : 'B'; D['gp' + z] = (D['gp' + z] || 0) + goalP; D['n' + z] = (D['n' + z] || 0) + 1; D['xg' + z] = (D['xg' + z] || 0) + xgS; }
  const desc = header ? 'kafa vuruşu' : longR ? 'uzaktan şut' : 'şut';
  const r = this.rng();
  const spd = header ? 15 : longR ? 29 : 25;
  const fly = (x1, y1, zp, fn, zEnd, gkT) => { const dur = Math.max(0.3, hyp(x1 - p.x, y1 - p.y) / spd); this.ball.owner = null; this.lastTouch = p; p.kickT = this.t; this.ball.x = p.x; this.ball.y = p.y;
    const fl = { kind:'fn', side, from: p, x0: p.x, y0: p.y, x1, y1, t: 0, dur, zp, zEnd, fn, shot: true };
    if (gk && gkT) { fl.gk = gk; fl.gkx = gkT[0]; fl.gky = gkT[1]; } this.ball.flight = fl; };
  const G = (yy, dx) => this.fp(side, L + (dx || 0.4), yy);
  if (r < blockP) { this.dbg.blk = (this.dbg.blk || 0) + 1;
    let bl = null, bd = 12; for (const o of this.active(1 - side)) { if (o === gk) continue; const [ox] = this.tp(side, o.x, o.y); const d = hyp(o.x - p.x, o.y - p.y); if (ox > ax && d < bd) { bd = d; bl = o; } }
    const [bx, by] = bl ? [bl.x, bl.y] : this.fp(side, ax + 3, ay);
    return fly(bx, by, header ? 0.5 : 0.3, () => {
      this.fx('block', bl || p); if (bl) this.lastTouch = bl;
      this.say(sfx.gen(p.sn) + ' ' + desc + 'u savunmaya çarptı.', 'att', side);
      if (this.rng() < 0.22) return this.ballOutTo(side, ay);
      return this.loose(this.ball.x + this.dir(side) * 3, this.ball.y, 4);
    });
  }
  // isabet mesafeye bağlı: kale önünden vuruş çoğunlukla çerçeveyi bulur, uzaktan şut daha sık dışarı gider
  const shD = hyp(L - ax, ay - CY);
  const rab = !header && !(ctx && ctx.sp) && shD0 < 26 && this.rabona(p, ay, 'shot');
  const onP = clamp(0.66 - (rab ? 0.06 : 0) + (shD < 12 && !header ? (12 - shD) * 0.012 : 0) - shD * 0.022 + (skill / 20 - 0.6) * 0.38 + (header ? -0.06 + (this.eff(p, 'hea') / 20 - 0.6) * 0.15 : 0) - (press < 1.6 ? 0.08 : 0), 0.14, 0.84);
  const roll = this.rng();
  { const D = this.dbg; const xs = xgS; if (xs > 0.3) D.bc = (D.bc || 0) + 1; if (shD < 11) D.cl = (D.cl || 0) + 1; if (roll < goalP) { if (xs > 0.3) { D.bcG = (D.bcG || 0) + 1; this.rep.bigG[side]++; } if (shD < 11) D.clG = (D.clG || 0) + 1; } else if (roll < goalP + onP * (1 - goalP)) { if (shD < 11) D.clS = (D.clS || 0) + 1; } }
  const gkLine = (yy) => this.fp(side, L - 0.8, clamp(yy, CY - 3.4, CY + 3.4));
  if (roll < goalP) { const gy = CY + (this.rng() < 0.5 ? -1 : 1) * (1.4 + this.rng() * 2.0); const [x1, y1] = G(gy, 1.4); const miss = gy + (gy > CY ? -2.4 : 2.4);
    return fly(x1, y1, header ? 1.0 : longR ? 1.6 : 0.8, () => this.goal(p, xgS, header, longR, ctx), 0, gkLine(miss)); }
  if (roll < goalP + onP * (1 - goalP)) {
    const gy = CY + (this.rng() < 0.5 ? -1 : 1) * (this.rng() < 0.55 ? 1.2 + this.rng() * 2.1 : this.rng() * 1.2); const [x1, y1] = gk ? [gk.x + (this.fp(side, L, gy)[0] - gk.x) * 0.5, gy] : G(gy);
    const [gx2, gy2] = gkLine(gy);
    return fly(gx2, gy2, header ? 0.9 : 0.7, () => {
      p.s.sot++; team.st.sot++; if (gk) { gk.s.saves++; opp.st.saves++; }
      const hard = xgS > 0.12 || Math.abs(gy - CY) > 2.2; this.fx('save', gk || p); if (gk) gk.diveT = this.t - 0.2;
      const gn = gk ? gk.sn : 'Kaleci'; const hs = gk ? (this.eff(gk, 'han') + this.eff(gk, 'ref')) / 2 : 8;
      const rr = this.rng(); const corner = rr < (hard ? 0.3 : 0.12), parry = !corner && rr < (hard ? 0.62 : 0.3) + (12 - hs) * 0.02;
      const SV = corner ? ['uzandı ve topu kornere çeldi!', 'parmak uçlarıyla direğin dibinden çıkardı!', 'müthiş uçtu, top kornerde!'] : parry ? ['topu önüne çeldi, dönen top tehlikeli!', 'yumrukla uzaklaştırdı!', 'ayağıyla çıkardı!'] : hard ? ['harika bir refleksle topu kucakladı!', 'iki hamlede topu kontrol etti!', 'yerinden fırlayıp topu aldı!'] : ['rahat kontrol etti.', 'topu kucakladı.', 'yerinde karşıladı.'];
      this.say((hard && xgS > 0.3 ? 'Büyük fırsat! ' : '') + sfx.gen(p.sn) + ' ' + desc + 'u çerçevede... ' + gn + ' ' + SV[Math.floor(this.rng() * SV.length)], hard ? 'big' : 'att', side);
      this.emit({ type:'save', side, pid: p.id, xg: xgS, hard });
      if (corner) return this.ballOutTo(side, gy2 < CY ? 10 : 58, true);
      if (parry && gk) this.lastTouch = gk;
      if (parry) return this.loose(this.fp(side, 95 + this.rng() * 4, CY)[0], this.ball.y + (this.rng() - 0.5) * 10, 5);
      if (gk) { return this.giveBall(gk, 2.2); }
    }, 0, [gx2, gy2]);
  }
  const wide = this.rng() < 0.5; const gy = CY + (this.rng() < 0.5 ? -1 : 1) * (wide ? 5.3 + this.rng() * 4 : this.rng() * 3); const [x1, y1] = G(gy, wide ? 4 : 5.5); // aut: direğin belirgin dışından ya da üst direğin açıkça üstünden
  return fly(x1, y1, wide ? 0.6 : 1.1, () => {
    this.fx('miss', p);
    this.say(sfx.gen(p.sn) + ' ' + desc + 'u ' + (wide ? 'direğin yanından' : 'üstten') + ' auta gitti.' + (xgS > 0.3 ? ' İnanılmaz kaçtı!' : ''), xgS > 0.3 ? 'big' : 'att', side);
    this.emit({ type:'miss', side, pid: p.id, xg: xgS });
    this.setRestart({ type:'gk', side: 1 - side }, 2.2);
  }, wide ? 0.3 : 4.3 + this.rng() * 2, gkLine(gy));
};
// şut sonrası top kaleci ya da savunmadan sekip auta çıkar: korner
MP.ballOutTo = function (side, ay, fromGk) {
  const [x1, y1] = this.fp(side, L + 1.5, ay < CY ? -1.5 : 69.5); const b = this.ball; const x0 = b.x, y0 = b.y;
  b.owner = null; b.flight = { kind:'fn', side, x0, y0, x1, y1, t: 0, dur: Math.max(0.5, hyp(x1 - x0, y1 - y0) / 14), zp: 2.5, fn: () => this.setRestart({ type:'corner', side, at:[105, ay < CY ? 0 : 68] }, 2) };
};
MP.goal = function (p, xg, header, longR, ctx) {
  if (p && this.t < this.giftUntil[p.side] + 1) { this.dbg = this.dbg || {}; this.dbg.gG = (this.dbg.gG || 0) + 1; }
  const side = p.side, team = this.teams[side];
  team.st.goals++; team.st.sot++; p.s.goals++; p.s.sot++;
  let ast = ctx && ctx.ast ? ctx.ast : null;
  if (!ast) { const lt = this.prevTouch; if (lt && lt.side === side && lt !== p && this.t - (this.prevTouchT || 0) < 12) ast = lt; }
  if (ast) ast.s.ast++;
  const how = ctx && ctx.sp ? ctx.sp : header ? 'kafa' : longR ? 'uzaktan' : 'şut'; this.dbg = this.dbg || {}; this.dbg['g_' + how] = (this.dbg['g_' + how] || 0) + 1;
  this.say('GOOOL! ' + p.sn + (how === 'kafa' ? ' kafayla' : how === 'uzaktan' ? ' uzaktan müthiş bir vuruşla' : how === 'penaltı' ? ' penaltıdan' : how === 'frikik' ? ' frikikten' : '') + ' ağları sarstı!' + (ast ? ' Asist: ' + ast.sn + '.' : '') + ' ' + this.scoreTxt(), 'goal', side, { g: { who: p.sn, ast: ast ? ast.sn : '', how } });
  this.emit({ type:'goal', side, pid: p.id, name: p.name, sn: p.sn, ast: ast ? ast.id : null, astName: ast ? ast.name : null, how, xg });
  this.teams.forEach(t => t.on.forEach(q => { if (!q.out) q.morale = clamp(q.morale + (t.side === side ? 4 : -4), 0, 100); }));
  this.setRestart({ type:'kick', side: 1 - side, critical:true }, 6);
};
MP.giveBallOrig = MP.giveBall;
MP.giveBall = function (p, hold) { if (this.lastTouch && this.lastTouch !== p) { this.prevTouch = this.lastTouch; this.prevTouchT = this.t; } this.giveBallOrig(p, hold); };

// ---------------- orta ----------------
MP.doCross = function (p, ax, ay) {
  const side = p.side, team = this.teams[side], tac = team.tactic, dtac = this.teams[1 - side].tactic;
  p.s.cross++; team.st.cross++;
  let style = tac.crossStyle; if (style === 'mixed' || style === 'early') style = this.rng() < 0.5 ? 'high' : style === 'early' ? 'whip' : 'low';
  const press = this.pressureOn(p);
  let q = (this.eff(p, 'cro') * 0.65 + this.eff(p, 'tec') * 0.2 + this.eff(p, 'dec') * 0.15) / 20;
  if (this.rabona(p, ay, 'cross')) q += ((p.a.tec || 10) - 16) * 0.02;
  if (Math.abs(ay - CY) > 12) this.rep.flank[side]++;
  if (press < 2) q -= 0.15; if (dtac.preventCrosses) q -= 0.06;
  q += (this.rng() - 0.5) * 0.3;
  if (press < 2.4 && this.rng() < 0.2 + (dtac.preventCrosses ? 0.08 : 0)) {
    if (this.detail) this.say(sfx.gen(p.sn) + ' ortası savunmadan döndü.', 'n', side);
    if (this.rng() < 0.45) { this.ball.owner = null; return this.ballOutTo(side, ay); }
    return this.loose(p.x, p.y, 4);
  }
  // isabetsiz orta: kimseye ulaşmadan auta gider ya da savunma rahatça toplar
  if (this.rng() < clamp(0.5 - q * 0.42, 0.14, 0.45)) {
    if (this.detail && this.rng() < 0.4) this.say(sfx.gen(p.sn) + ' ortası isabetsiz.', 'n', side);
    if (this.rng() < 0.5) { const [ox, oy] = this.fp(side, 107, clamp(ay + (CY - ay) * (0.6 + this.rng() * 0.8), 6, 62)); this.ball.owner = null; this.lastTouch = p; p.kickT = this.t; this.ball.flight = { kind:'fn', side, from:p, x0:p.x, y0:p.y, x1:ox, y1:oy, t:0, dur: Math.max(0.8, hyp(ox - p.x, oy - p.y) / 19), zp: 4, fn: () => { this.lastTouch = p; return this.ballOut(); } }; return; }
    const gk = this.gk(1 - side); if (gk && this.rng() < 0.5) { return this.giveBall(gk, 2); }
    const [x, y] = this.fp(side, 96, CY + (this.rng() - 0.5) * 20); return this.loose(x, y, 4);
  }
  // hedef seçimi
  const tars = this.active(side).filter(r => { if (r === p) return false; const [rx, ry] = this.tp(side, r.x, r.y); return rx > 84 && Math.abs(ry - CY) < 20; });
  let tgt = null, tw = 0;
  for (const r of tars) { const w = style === 'low' ? (this.eff(r, 'otb') + this.eff(r, 'fin')) : (this.aerial(r) * 1.4 * r.prm.aerial + this.eff(r, 'otb') * 0.5); const ww = w * w * (0.6 + this.rng() * 0.8); if (ww > tw) { tw = ww; tgt = r; } }
  const [tx, ty] = tgt ? this.tp(side, tgt.x, tgt.y) : [96, CY];
  const lx = clamp(tx + (style === 'low' ? -1 : 1), 88, 102), ly = clamp(ty + (this.rng() - 0.5) * 5 * (1.2 - q), 22, 46);
  const [x1, y1] = this.fp(side, lx, ly);
  this.ball.owner = null; this.lastTouch = p;
  this.ball.flight = { side, from: p, to: tgt, x0: p.x, y0: p.y, x1, y1, t: 0, dur: Math.max(0.8, hyp(x1 - p.x, y1 - p.y) / 19), kind: 'cross', style, q };
};
MP.resolveCross = function (f) {
  const side = f.side, team = this.teams[side], gk = this.gk(1 - side);
  const [lx, ly] = this.tp(side, f.x1, f.y1);
  const high = f.style !== 'low';
  // kaleci çıkışı
  if (gk) {
    const gkDist = hyp(gk.x - f.x1, gk.y - f.y1);
    let claim = high ? (this.eff(gk, 'aer') + this.eff(gk, 'cmd')) / 40 * (lx > 98 ? 0.7 : lx > 95 ? 0.35 : 0.1) * (1.25 - f.q) : (lx > 99 ? 0.35 : 0.08) * (1.2 - f.q);
    if (gkDist > 9) claim *= 0.5;
    if (this.rng() < claim) { gk.x = f.x1; gk.y = f.y1; this.say(gk.sn + ' ortayı havada kontrol etti.', 'def', 1 - side); return this.giveBall(gk, 2); }
  }
  // mücadele
  const atts = this.active(side).filter(r => r !== f.from && r.slot !== 'GK' && hyp(r.x - f.x1, r.y - f.y1) < 5.5);
  const defs = this.active(1 - side).filter(r => r.slot !== 'GK' && hyp(r.x - f.x1, r.y - f.y1) < 7.5);
  const a = f.to && atts.includes(f.to) ? f.to : atts.sort((u, v) => hyp(u.x - f.x1, u.y - f.y1) - hyp(v.x - f.x1, v.y - f.y1))[0];
  const d = defs.sort((u, v) => hyp(u.x - f.x1, u.y - f.y1) - hyp(v.x - f.x1, v.y - f.y1))[0];
  if (!a) { if (d) { d.s.clr++; return this.clearFromBox(d); } return this.loose(f.x1, f.y1, 4); }
  let A = high ? this.aerial(a) : (this.eff(a, 'otb') * 0.5 + this.eff(a, 'acc') * 0.3 + this.eff(a, 'fin') * 0.2);
  let D = d ? (high ? this.aerial(d) * 0.75 + this.eff(d, 'mar') * 0.25 : (this.eff(d, 'pos') * 0.5 + this.eff(d, 'ant') * 0.3 + this.eff(d, 'mar') * 0.2)) : 0;
  if (d) D -= hyp(d.x - f.x1, d.y - f.y1) * 0.5; if (defs.length > 1) D += 0.8 * (defs.length - 1);
  const win = !d ? this.rng() < 0.75 : this.rng() < sig((A - D) / 2.6 + (f.q - 0.55) * 2.5 - 1.4);
  if (!win && !d) return this.loose(f.x1, f.y1, 4);
  if (d) this.duelW(win ? side : 1 - side, high);
  if (!win) {
    d.s.clr++; d.s.aerW += high ? 1 : 0;
    if (this.rng() < 0.3) { this.say(d.sn + ' ortayı kornere uzaklaştırdı.', 'def', 1 - side); this.lastTouch = d; return this.ballOutTo(side, ly); }
    return this.clearFromBox(d);
  }
  team.st.crossC++; f.from.s.crossC++; f.from.s.kp++;
  a.x = f.x1; a.y = f.y1; this.prevTouch = f.from; this.prevTouchT = this.t; this.lastTouch = a;
  // topa değmek her zaman şut değildir: zayıf temaslar sekip ikinci topa döner
  if (this.rng() < (high ? 0.42 - this.eff(a, 'hea') / 20 * 0.12 : 0.2)) { if (this.detail && this.rng() < 0.4) this.say(a.sn + ' topa iyi vuramadı.', 'n', side); return this.loose(f.x1 + (this.rng() - 0.5) * 8, f.y1 + (this.rng() - 0.5) * 8, 4); }
  this.doShot(a, lx, ly, high, { ast: f.from, mult: 0.75 + f.q * 0.5 });
};
MP.clearFromBox = function (d) {
  const [ax, ay] = this.tp(d.side, d.x, d.y);
  const tx = clamp(ax + 18 + this.rng() * 22, 20, 70), ty = clamp(ay + (this.rng() - 0.5) * 30, 4, 64);
  const [x, y] = this.fp(d.side, tx, ty);
  this.ball.owner = null; this.lastTouch = d; this.loose(x, y, 3);
};

// ---------------- duran toplar ----------------
MP.setRestart = function (r, wait) {
  this.dbg = this.dbg || {}; this.dbg['rs_' + r.type] = (this.dbg['rs_' + r.type] || 0) + 1;
  this.ball.owner = null; this.ball.flight = null; this.ball.vx = this.ball.vy = 0; this.restart = r;
  // gerçekçi duraklama: top yerine konur, oyuncular yerleşir, sonra oyun başlar
  const base = { throw: 4.5, gk: 6.5, corner: 8.5, fk: r.quick ? 3 : 7, pen: 7, kick: 0 }[r.type] || 2;
  this.wait = Math.max(wait || 1, base); r.t0 = this.t; r.max = this.wait + 6;
  if (r.type !== 'kick') this.poss = r.side;
  this.teams.forEach(t => t.on.forEach(p => { p.hurry = false; p.duel = null; p.carry = null; }));
  try { r.spot = this.restartSpot(r); r.walker = this.restartWalker(r); if (r.walker) r.walker.hurry = true; } catch (e) { r.spot = null; }
  if (r.type === 'corner') { this.teams[r.side].st.corners++; if (this.detail) this.say(this.teams[r.side].short + ' korner kazandı.', 'sp', r.side); }
  if (r.type === 'fk') this.teams[r.side].st.fk++;
  this.emit({ type:'restart', kind: r.type, side: r.side });
  this.placeForRestart(r);
};
MP.restartSpot = function (r) {
  const s = r.side;
  if (r.type === 'kick') return [L / 2, CY];
  if (r.type === 'gk') return this.fp(s, 5.5, CY);
  if (r.type === 'throw') return this.fp(s, r.at[0], r.at[1] === 0 ? 0.3 : 67.7);
  if (r.type === 'corner') return this.fp(s, 104.6, r.at[1] < CY ? 0.4 : 67.6);
  if (r.type === 'pen') return this.fp(s, 94, CY);
  if (r.type === 'fk') return this.fp(s, r.at[0], r.at[1]);
  return null;
};
MP.restartWalker = function (r) {
  const s = r.side, sp = this.teams[s].tactic.sp, spot = r.spot; if (!spot) return null;
  if (r.type === 'kick') return null;
  if (r.type === 'gk') return this.gk(s);
  if (r.type === 'corner') return this.pickTaker(s, r.at[1] < CY ? sp.cornerTakerL : sp.cornerTakerR, 'cor');
  if (r.type === 'pen') return this.pickTaker(s, sp.penTaker, 'pen');
  if (r.type === 'fk' && !r.quick) { const [ax, ay] = r.at; const gd = hyp(L - ax, ay - CY); if (gd < 31 && ax < 88 && Math.abs(ay - CY) < 18 && sp.fkPref !== 'cross') return this.pickTaker(s, sp.fkTaker, 'fk'); if (ax > 66) return this.pickTaker(s, sp.fkTaker, 'cro'); }
  return this.active(s).filter(p => p.slot !== 'GK' || (r.type === 'fk' && r.at[0] < 20)).sort((a, b) => hyp(a.x - spot[0], a.y - spot[1]) - hyp(b.x - spot[0], b.y - spot[1]))[0];
};
MP.waitStep = function (dt) {
  const r = this.restart, b = this.ball;
  if (b.flight) { this.flightStep(dt); if (this.restart !== r) return; if (b.flight) return; }
  if (!r || !r.spot) return;
  if (r.type === 'kick' && this.wait > 2.5) return;
  // duran topa göre takım şekli: korner ve kanat frikiği dışında normal dizilişe göre yerleşilir
  if (!r.placed) this.targets(true);
  const [sx, sy] = r.spot;
  if (r.type === 'gk') { for (const o of this.active(1 - r.side)) { const [ox, oy] = this.tp(r.side, o.tx, o.ty); if (ox < 19 && Math.abs(oy - CY) < 24) { const [nx, ny] = this.fp(r.side, 19.5 + Math.abs(oy - CY) * 0.15, oy); o.tx = nx; o.ty = ny; } } }
  if (r.type === 'throw') { // taçta yakın oyuncular pas için gelir, rakip onları markajlar
    const inY = sy < CY ? 1 : -1, d0 = this.dir(r.side);
    const near = this.active(r.side).filter(p => p.slot !== 'GK' && p !== r.walker).sort((a, b) => hyp(a.x - sx, a.y - sy) - hyp(b.x - sx, b.y - sy)).slice(0, 3);
    const offs = [[d0 * 7, 5], [-d0 * 4, 9], [d0 * 2, 15]];
    near.forEach((p, i) => { p.tx = clamp(sx + offs[i][0], 2, L - 2); p.ty = sy + inY * offs[i][1]; });
    const used = new Set();
    near.slice(0, 2).forEach(q => { const o = this.active(1 - r.side).filter(o => o.slot !== 'GK' && !used.has(o)).sort((a, b) => hyp(a.x - q.tx, a.y - q.ty) - hyp(b.x - q.tx, b.y - q.ty))[0]; if (o) { used.add(o); o.tx = q.tx - d0 * 2.6; o.ty = q.ty + inY * 1.6; } });
  } const d = hyp(sx - b.x, sy - b.y);
  if (d > 0.05) { const v = clamp(d / 1.2, 6, 16); const st = Math.min(d, v * dt); b.x += (sx - b.x) / d * st; b.y += (sy - b.y) / d * st; b.z = d > 6 ? Math.min(2.5, d / 10) : 0; } else b.z = 0;
  const w = r.walker;
  if (w && !w.out) { const f = r.type === 'throw' ? 0 : -this.dir(r.side) * 0.9; w.tx = sx + f; w.ty = r.type === 'throw' ? (sy < CY ? -0.4 : 68.4) : sy; w.hurry = true;
    // taç: atıcı topu alıp başının üstüne kaldırır
    if (r.type === 'throw' && hyp(w.x - sx, w.y - sy) < 2.2) { b.x = w.x; b.y = w.y; b.z = 2.25; } }
  // hazır değilse bekle: atıcı topun başında olmalı, kornerde ceza sahası dolmalı
  if (this.wait <= dt * 1.5 && this.t - r.t0 < r.max) {
    let ready = !w || w.out || hyp(w.x - w.tx, w.y - w.ty) < 1.2;
    if (ready && r.type === 'gk') for (const o of this.active(1 - r.side)) { const [ox, oy] = this.tp(r.side, o.x, o.y); if (ox < 16.5 && Math.abs(oy - CY) < 20.16) ready = false; }
    if (ready && r.placed) { let n = 0, k = 0; for (const t of this.teams) for (const p of t.on) { if (p.out || p === w) continue; n++; if (hyp(p.x - p.tx, p.y - p.ty) < 2.5) k++; } ready = k >= n * 0.8; }
    if (!ready) this.wait = dt * 2;
  }
};
MP.placeForRestart = function (r) {
  const s = r.side; r.placed = false;
  if (r.type === 'kick') { r.placed = true; this.teams.forEach(t => t.on.forEach(p => { if (p.out) return; const [ax, ay] = p.base; const [x, y] = this.fp(t.side, Math.min(ax * 0.62, 49), ay); p.tx = x; p.ty = y; })); return; }
  if (r.type === 'fk' && !r.quick) { const [ax, ay] = r.at; const gd = hyp(L - ax, ay - CY);
    if (gd < 31 && ax < 88 && Math.abs(ay - CY) < 18 && this.teams[s].tactic.sp.fkPref !== 'cross') { // direkt frikik: baraj, ceza sahasında savunma, hücumcular dönen top için
      r.placed = true; const ux = (L - ax) / gd, uy = (CY - ay) / gd; const nW = gd < 22 ? 5 : gd < 27 ? 4 : 3;
      const def = this.active(1 - s).filter(p => p.slot !== 'GK').sort((a, b) => hyp(a.x - r.spot[0], a.y - r.spot[1]) - hyp(b.x - r.spot[0], b.y - r.spot[1]));
      def.forEach((p, i) => { let qx, qy; if (i < nW) { const off = (i - (nW - 1) / 2) * 0.75; qx = ax + ux * 9.15 - uy * off; qy = ay + uy * 9.15 + ux * off; } else if (i < 9) { qx = 95 + (i % 2) * 3; qy = 24 + ((i - nW) * 5) % 21; } else { qx = 70; qy = CY; } const [x, y] = this.fp(1 - s, 105 - qx, 68 - qy); p.tx = x; p.ty = y; });
      const tk = r.walker; const att = this.active(s).filter(p => p.slot !== 'GK' && p !== tk).sort((a, b) => b.base[0] - a.base[0]);
      att.forEach((p, i) => { let qx, qy; if (i < 5) { qx = 91 + (i % 2) * 2; qy = 22 + i * 6; } else if (i < 7) { qx = ax - 2; qy = ay + (i === 5 ? -4 : 4); } else { qx = 52; qy = 18 + (i - 7) * 16; } const [x, y] = this.fp(s, clamp(qx, 30, 100), clamp(qy, 3, 65)); p.tx = x; p.ty = y; });
      const gk = this.gk(1 - s); if (gk) { const [x, y] = this.fp(1 - s, 0.8, CY + (ay - CY) * -0.08); gk.tx = x; gk.ty = y; }
      return; } }
  if (r.type === 'pen') { // penaltı: atıcı ve kaleci dışında herkes ceza sahası ve yayın dışında, topun gerisinde dizilir
    r.placed = true; const tk = r.walker;
    const att = this.active(s).filter(p => p.slot !== 'GK' && p !== tk), def = this.active(1 - s).filter(p => p.slot !== 'GK');
    const ys = [17, 51, 21, 47, 25, 43, 29, 39, 13, 55, 34];
    const seat = (p, i, k) => { const ay = ys[i % ys.length] + (k ? 1.6 : -1.6); const arc = Math.abs(ay - CY) < 9.5 ? 84 - Math.sqrt(Math.max(0, 9.5 * 9.5 - (ay - CY) * (ay - CY))) * 0.25 : 86.8; const ax = (i >= 9 ? 62 : arc - (i % 2) * 1.4); const [x, y] = this.fp(s, ax, ay); p.tx = x; p.ty = y; };
    const big = Math.max(att.length, def.length);
    for (let i = 0; i < big; i++) { if (att[i]) seat(att[i], i, 0); if (def[i]) seat(def[i], i, 1); }
    const own = this.gk(s); if (own) { const [x, y] = this.fp(s, 36, CY); own.tx = x; own.ty = y; }
    const gk = this.gk(1 - s); if (gk) { const [x, y] = this.fp(s, L - 0.4, CY); gk.tx = x; gk.ty = y; }
    return;
  }
  if (r.type === 'corner' || (r.type === 'fk' && r.at[0] > 66)) {
    r.placed = true;
    const sp = this.teams[s].tactic.sp;
    const att = this.active(s).filter(p => p.slot !== 'GK').sort((a, b) => this.aerial(b) - this.aerial(a));
    const stay = sp.stayBack != null ? sp.stayBack : 2;
    att.forEach((p, i) => { let ax, ay; if (i >= att.length - stay) { ax = 55; ay = 20 + i * 4; } else if (sp.edge && i === att.length - stay - 1) { ax = 82; ay = 34; } else { ax = 92 + (i % 3) * 3; ay = 26 + (i * 5) % 16; } const [x, y] = this.fp(s, ax, ay); p.tx = x; p.ty = y; });
    const def = this.active(1 - s).filter(p => p.slot !== 'GK');
    def.forEach((p, i) => { const [ax, ay] = [i < 9 ? 98 - (i % 3) * 3 : 70, 26 + (i * 5) % 16]; const [x, y] = this.fp(1 - s, 105 - ax, 68 - ay); p.tx = x; p.ty = y; });
  }
};
MP.doRestart = function () {
  const r = this.restart; this.restart = null; if (!r) return;
  const s = r.side, team = this.teams[s];
  if (r.type === 'kick') return this.kickoff(s);
  if (r.type === 'gk') {
    const gk = this.gk(s); const [x, y] = this.fp(s, 5.5, CY); gk.x = x; gk.y = y; this.targets();
    this.giveBall(gk, 0.8); return;
  }
  if (r.walker) r.walker.hurry = false;
  if (r.type === 'throw') {
    const [x, y] = this.fp(s, r.at[0], r.at[1] === 0 ? 0.5 : 67.5);
    const taker = r.walker && !r.walker.out ? r.walker : this.active(s).filter(p => p.slot !== 'GK').sort((a, b) => hyp(a.x - x, a.y - y) - hyp(b.x - x, b.y - y))[0];
    taker.x = x; taker.y = y; taker.vx = taker.vy = 0; this.giveBall(taker, 0.55); taker.throwIn = true; this.ball.x = x; this.ball.y = y; this.ball.z = 2.25;
    if (this.detail && this.rng() < 0.35) this.say(taker.sn + ' taç atışını kullanıyor.', 'sp', s);
    return;
  }
  if (r.type === 'pen' || r.type === 'corner' || r.type === 'fk') this.rep.spT[s] = this.t;
  if (r.type === 'pen') return this.penalty(s);
  if (r.type === 'corner') return this.corner(s, r.at[1]);
  if (r.type === 'fk') return this.freeKick(s, r.at[0], r.at[1], r.quick);
};
MP.pickTaker = function (s, id, skill) {
  const act = this.active(s).filter(p => p.slot !== 'GK');
  if (id) { const p = act.find(q => q.id === id); if (p) return p; }
  return act.slice().sort((a, b) => this.eff(b, skill) + this.eff(b, 'tec') * 0.3 - this.eff(a, skill) - this.eff(a, 'tec') * 0.3)[0];
};
MP.penalty = function (s) {
  const sp = this.teams[s].tactic.sp, p = this.pickTaker(s, sp.penTaker, 'pen'), gk = this.gk(1 - s);
  const [x, y] = this.fp(s, 94, CY); p.x = x; p.y = y; this.ball.x = x; this.ball.y = y;
  const conv = clamp(0.76 + (this.eff(p, 'pen') - 13) * 0.013 + (this.eff(p, 'cmp') - 13) * 0.006 - (gk ? (this.eff(gk, 'ref') + this.eff(gk, 'oo') - 26) * 0.005 : 0), 0.5, 0.93);
  this.teams[s].st.shots++; p.s.shots++; this.teams[s].st.xg += 0.76; p.s.xg += 0.76; this.repShot(s, 0.76, 'sp', true);
  const gsd = this.rng() < 0.5 ? -1 : 1; this.lastTouch = p; this.prevTouch = null; p.kickT = this.t;
  const pf = (gy, dx, zEnd, fn, gky) => { const [x1, y1] = this.fp(s, L + dx, gy); const fl = { kind:'fn', side: s, from: p, x0: x, y0: y, x1, y1, t: 0, dur: 0.45, zp: 0.6, zEnd, fn, shot: true }; if (gk) { const [gx2, gy2] = this.fp(s, L - 0.8, gky); fl.gk = gk; fl.gkx = gx2; fl.gky = gy2; } this.ball.owner = null; this.ball.flight = fl; };
  if (this.rng() < conv) return pf(CY + gsd * (1.8 + this.rng() * 1.5), 1.4, 0, () => this.goal(p, 0.76, false, false, { sp:'penaltı' }), CY - gsd * 2.5);
  if (this.rng() < 0.6 && gk) return pf(CY + gsd * 2.2, -0.8, 0, () => { this.teams[s].st.sot++; p.s.sot++; gk.s.saves++; this.teams[1 - s].st.saves++; this.fx('save', gk); this.say(gk.sn + ' penaltıda ' + sfx.acc(p.sn) + ' durdurdu!', 'big', 1 - s); this.emit({ type:'pensave', side:s }); return this.ballOutTo(s, gsd < 0 ? 10 : 58); }, CY + gsd * 2.2);
  return pf(CY + gsd * (4.5 + this.rng() * 2), 2.5, this.rng() < 0.5 ? 3 : 0, () => { this.say(p.sn + ' penaltıyı dışarı attı!', 'big', s); this.emit({ type:'penmiss', side:s }); this.setRestart({ type:'gk', side:1 - s }, 2); }, CY - gsd * 2);
};
// korner: rutin + markaj sistemi etkili
MP.corner = function (s, edgeY) {
  const team = this.teams[s], sp = team.tactic.sp, dsp = this.teams[1 - s].tactic.sp;
  const left = edgeY < CY; // takım bakışında: sol köşe (y küçük)
  const taker = this.pickTaker(s, left ? sp.cornerTakerL : sp.cornerTakerR, 'cor');
  const [cx, cy] = this.fp(s, 104.5, left ? 0.5 : 67.5); taker.x = cx; taker.y = cy; this.ball.x = cx; this.ball.y = cy; this.lastTouch = taker;
  let target = sp.cornerTarget; if (target === 'mixed') target = ['near','far','spot','near','far','short','edge'][Math.floor(this.rng() * 7)];
  // kısa korner: açık oyunla daha iyi açıdan orta
  if (target === 'short') {
    const mate = this.active(s).filter(p => p !== taker && p.slot !== 'GK').sort((a, b) => this.eff(b, 'cro') - this.eff(a, 'cro'))[0];
    const [mx, my] = this.fp(s, 97, left ? 7 : 61); mate.x = mx; mate.y = my;
    if (this.detail) this.say('Kısa korner: ' + taker.sn + ' topu ' + sfx.dat(mate.sn) + ' çıkardı.', 'sp', s);
    this.giveBall(mate, 0.6); return;
  }
  const typeB = sp.cornerType === 'in' ? 0.06 : sp.cornerType === 'driven' ? 0.03 : 0;
  let q = (this.eff(taker, 'cor') * 0.7 + this.eff(taker, 'tec') * 0.3) / 20 + (this.rng() - 0.5) * 0.3 + typeB + (team.spTrain || 0);
  const zone = { near:[99, left ? 29 : 39], far:[98, left ? 40 : 28], spot:[94, 34], edge:[84, 34] }[target];
  this.say(taker.sn + ' korneri ' + ({ near:'ön direğe', far:'arka direğe', spot:'penaltı noktasına', edge:'ceza sahası dışına' })[target] + ' gönderiyor.', 'sp', s);
  const [zx, zy] = this.fp(s, zone[0], zone[1]); taker.kickT = this.t;
  this.ball.owner = null; this.ball.flight = { kind:'fn', side: s, from: taker, x0: cx, y0: cy, x1: zx, y1: zy, t: 0, dur: Math.max(0.9, hyp(zx - cx, zy - cy) / 19), zp: target === 'edge' ? 3.5 : 6, fn: () => {
  // ceza sahası dışı: vole
  if (target === 'edge') {
    const sh = this.active(s).filter(p => p.slot !== 'GK' && p !== taker).sort((a, b) => this.eff(b, 'lon') + this.eff(b, 'tec') - this.eff(a, 'lon') - this.eff(a, 'tec'))[0];
    if (q < 0.45 || this.rng() < 0.3) { const d = this.active(1 - s)[3]; if (d) { this.giveBall(d); return; } }
    sh.x = zx; sh.y = zy; this.prevTouch = taker; this.prevTouchT = this.t; this.lastTouch = sh; return this.doShot(sh, 84, 34, false, { ast: taker, mult: 0.9 });
  }
  const gk = this.gk(1 - s);
  // kaleci çıkışı (perdeleme etkili)
  if (gk && target !== 'spot') {
    let claim = (this.eff(gk, 'aer') + this.eff(gk, 'cmd')) / 40 * (target === 'near' ? 0.32 : 0.26) * (1.3 - q) * (sp.screenGK ? 0.65 : 1) * (sp.cornerType === 'out' ? 0.7 : sp.cornerType === 'driven' ? 0.6 : 1.1);
    if (this.rng() < claim) { gk.x = zx; gk.y = zy; this.say(gk.sn + ' korner ortasını yumrukladı.', 'def', 1 - s); return this.clearFromBox(gk); }
  } else if (gk && this.rng() < 0.12 * (1.2 - q)) { gk.x = zx; gk.y = zy; this.say(gk.sn + ' topu kontrol etti.', 'def', 1 - s); return this.giveBall(gk, 2); }
  // hücum ve savunma oyuncuları
  const stay = sp.stayBack != null ? sp.stayBack : 2;
  const atts = this.active(s).filter(p => p.slot !== 'GK' && p !== taker).sort((a, b) => this.aerial(b) - this.aerial(a)).slice(0, Math.max(2, 9 - stay));
  const defsAll = this.active(1 - s).filter(p => p.slot !== 'GK');
  const up = dsp.upfield != null ? dsp.upfield : 1;
  const defs = defsAll.slice().sort((a, b) => this.aerial(b) - this.aerial(a)).slice(0, defsAll.length - up);
  // hedef oyuncu: ön direk için hareketli, arka direk/penaltı için en iyi hava topu oyuncusu
  let a = target === 'near' ? atts.slice(0, 4).sort((u, v) => (this.eff(v, 'otb') + this.eff(v, 'acc')) - (this.eff(u, 'otb') + this.eff(u, 'acc')))[0] : atts[this.rng() < 0.6 ? 0 : Math.min(1, atts.length - 1)];
  if (!a) return this.clearFromBox(defs[0] || gk);
  let A = this.aerial(a), D;
  // savunma sistemi
  const mark = dsp.defMark;
  if (mark === 'man') { const m = defs[atts.indexOf(a)] || defs[0]; D = m ? this.aerial(m) * 0.7 + this.eff(m, 'mar') * 0.3 : 0; if (m && this.eff(a, 'otb') > this.eff(m, 'mar') + 2) D -= 1.2; this.cMarker = m; }
  else if (mark === 'zonal') { const zd = defs.slice(0, 6); D = zd.reduce((s2, m) => s2 + this.aerial(m), 0) / Math.max(1, zd.length) * 0.85 + this.eff(zd[0] || a, 'pos') * 0.15; A += 1.2; this.cMarker = zd[target === 'near' ? 0 : 1] || zd[0]; }
  else { const m = defs[atts.indexOf(a)] || defs[0]; D = m ? this.aerial(m) * 0.6 + this.eff(m, 'mar') * 0.2 + 2 : 0; A += 0.5; this.cMarker = m; }
  if (dsp.posts && target === 'near') D += dsp.posts * 0.6;
  if (target === 'far' && sp.cornerType === 'out') A += 0.6;
  if (target === 'spot') A += (q - 0.5) * 2;
  A += (team.spFam || 0);
  const win = this.rng() < sig((A - D) / 2.5 + (q - 0.55) * 2.6 - 1.5);
  const marker = this.cMarker; this.duelW(win ? s : 1 - s, 1);
  if (!win) {
    if (marker) { marker.s.clr++; marker.s.aerW++; }
    if (this.rng() < 0.2) { if (this.detail) this.say((marker ? marker.sn : 'Savunma') + ' kafayla yine kornere çeldi.', 'def', 1 - s); if (marker) this.lastTouch = marker; return this.ballOutTo(s, left ? 10 : 58); }
    if (this.detail) this.say((marker ? marker.sn : 'Savunma') + ' tehlikeyi uzaklaştırdı.', 'def', 1 - s);
    // kontra riski: önde bekleyen rakip sayısı vs geride kalanlarımız
    if (up >= 2 && stay <= 2 && this.rng() < 0.35) { const fw = defsAll.filter(p => !defs.includes(p))[0]; if (fw) { const [fx, fy] = this.fp(1 - s, 60, CY); fw.x = fx; fw.y = fy; this.say(this.teams[1 - s].short + ' hızlı kontra ataklara çıkıyor!', 'att', 1 - s); return this.giveBall(fw, 0.6); } }
    return this.clearFromBox(marker || defs[0] || gk);
  }
  a.s.aerW++; a.x = zx; a.y = zy; this.prevTouch = taker; this.prevTouchT = this.t; this.lastTouch = a;
  if (target === 'near' && this.rng() < 0.35) { // ön direk sekmesi: arka direkte ikinci top
    const b = atts.find(x => x !== a); if (b) { const [bx, by] = this.fp(s, 99, left ? 40 : 28); b.x = bx; b.y = by; this.say(a.sn + ' ön direkte topu arkaya çevirdi!', 'att', s); return this.doShot(b, 99, left ? 40 : 28, false, { ast: a, mult: 0.85 + q * 0.3 }); }
  }
  this.doShot(a, zone[0], zone[1], true, { ast: taker, mult: 0.85 + q * 0.6 });
  } };
};
MP.freeKick = function (s, ax, ay, quick) {
  const team = this.teams[s], sp = team.tactic.sp;
  const [x, y] = this.fp(s, ax, ay);
  const goalD = hyp(L - ax, ay - CY);
  if (!quick && goalD < 31 && ax < 88 && Math.abs(ay - CY) < 18 && sp.fkPref !== 'cross') {
    const p = this.pickTaker(s, sp.fkTaker, 'fk'); p.x = x; p.y = y; this.ball.x = x; this.ball.y = y;
    const direct = sp.fkPref === 'shoot' || this.rng() < clamp(0.62 + (this.eff(p, 'fk') - 10) * 0.035 + (goalD < 24 ? 0.12 : 0), 0.5, 0.95);
    if (direct) {
      this.say(p.sn + ' frikiğin başında... şut!', 'sp', s);
      const gk = this.gk(1 - s);
      const xg = clamp(0.085 - (goalD - 18) * 0.004, 0.025, 0.11) * (0.5 + this.eff(p, 'fk') / 20 * 1.0);
      team.st.shots++; p.s.shots++; team.st.xg += xg; p.s.xg += xg; this.repShot(s, xg, 'sp'); this.dbg = this.dbg || {}; this.dbg.fkSh = (this.dbg.fkSh || 0) + 1;
      const g = xg * (1.25 - (gk ? this.eff(gk, 'ref') : 10) / 20 * 0.5) * 0.4;
      const r = this.rng(); this.lastTouch = p; p.kickT = this.t;
      const ff = (gy, dx, zp, zEnd, fn, gky) => { const [x1, y1] = this.fp(s, L + dx, gy); const fl = { kind:'fn', side: s, from: p, x0: x, y0: y, x1, y1, t: 0, dur: Math.max(0.6, hyp(x1 - x, y1 - y) / 24), zp, zEnd, fn, shot: true }; if (gk && gky != null) { const [gx2, gy2] = this.fp(s, L - 0.8, gky); fl.gk = gk; fl.gkx = gx2; fl.gky = gy2; } this.ball.owner = null; this.ball.flight = fl; };
      const sd = this.rng() < 0.5 ? -1 : 1;
      if (r < g) { this.prevTouch = null; return ff(CY + sd * (2 + this.rng() * 1.4), 1.4, 2.2, 0, () => this.goal(p, xg, false, true, { sp:'frikik' }), CY); }
      if (r < g + 0.22) { return ff(CY + sd * 2, -0.8, 2.2, 0, () => { team.st.sot++; p.s.sot++; if (gk) { gk.s.saves++; this.teams[1 - s].st.saves++; } this.fx('save', gk || p); this.say((gk ? gk.sn : 'Kaleci') + ' frikikte topu çeldi.', 'att', s); return this.ballOutTo(s, ay); }, CY + sd * 2); }
      if (r < g + 0.5) { const [wx, wy] = this.fp(s, ax + 9, ay); const fl = { kind:'fn', side: s, from: p, x0: x, y0: y, x1: wx, y1: wy, t: 0, dur: 0.4, zp: 1, fn: () => { this.fx('block', p); this.say('Top barajdan döndü.', 'n', s); return this.loose(x + this.dir(s) * 6, y, 5); } }; this.ball.owner = null; this.ball.flight = fl; return; }
      return ff(CY + sd * (3 + this.rng() * 3), 2.5, 2, 3, () => { this.say('Frikik üstten auta gitti.', 'n', s); return this.setRestart({ type:'gk', side:1 - s }, 2); }, CY);
    }
  }
  if (!quick && ax > 66) { // kanat frikiği: korner benzeri orta
    const p = this.pickTaker(s, sp.fkTaker, 'cro'); p.x = x; p.y = y; this.ball.x = x; this.ball.y = y; this.lastTouch = p;
    return this.doCross(p, ax, ay);
  }
  const p = this.active(s).filter(q => q.slot !== 'GK' || ax < 20).sort((a, b) => hyp(a.x - x, a.y - y) - hyp(b.x - x, b.y - y))[0];
  p.x = x; p.y = y; this.giveBall(p, 0.6);
};

// ---------------- değişiklik ve yapay zekâ ----------------
MP.substitute = function (side, outId, inId) {
  const t = this.teams[side]; if (t.subsLeft <= 0) return false;
  const i = t.on.findIndex(p => p.id === outId && !p.out), j = t.bench.findIndex(p => p.id === inId);
  if (i < 0 || j < 0) return false;
  const o = t.on[i], n = t.bench[j];
  n.slot = o.slot; n.x = o.x; n.y = o.y; n.side = side; n.onAt = this.t * CLK; n.mins = 0;
  o.out = true; o.offAt = this.t * CLK;
  t.on[i] = n; t.bench.splice(j, 1); t.bench.push(Object.assign(o, { subbed:true }));
  t.subsLeft--; t.subsMade++;
  this._applyTactic(t);
  if (this.ball.owner === o) this.giveBall(n);
  this.say('Oyuncu değişikliği (' + t.short + '): ' + o.sn + ' çıktı, ' + n.sn + ' girdi.', 'sub', side, { sub: [o.sn, n.sn] });
  this.emit({ type:'sub', side, out:o.id, in:n.id, outName:o.name, inName:n.name });
  return true;
};
// sahadaki iki oyuncunun yerini değiştir (mevki talimatları mevkide kalır)
MP.swapPos = function (side, idA, idB) { const t = this.teams[side]; const i = t.on.findIndex(p => p.id === idA && !p.out), j = t.on.findIndex(p => p.id === idB && !p.out); if (i < 0 || j < 0 || i === j) return false;
  const A = t.on[i]; t.on[i] = t.on[j]; t.on[j] = A; this._applyTactic(t); this.say(t.short + ': ' + t.on[i].sn + ' ile ' + t.on[j].sn + ' yer değiştirdi.', 'n', side); return true; };
MP.setTactic = function (side, tac) { const t = this.teams[side]; const chg = tac.formation !== t.tactic.formation; t.tactic = Object.assign(t.tactic, tac); if (chg) t.fam = Math.max(0.55, t.fam - 0.12); this._applyTactic(t); };
MP.autoSub = function (side, out) {
  const t = this.teams[side]; if (t.subsLeft <= 0) return;
  const pos = SLOT_POS[out.slot];
  const cand = t.bench.filter(b => !b.subbed && !b.out).map(b => [b, (b.posFitFn ? b.posFitFn(pos) : 0.5) * 20 + (b.ca || 0) / 10]).sort((a, c) => c[1] - a[1]);
  if (cand[0]) this.substitute(side, out.id, cand[0][0].id);
};
MP.aiManage = function () {
  const m = Math.floor(this.t * CLK / 60); if (m === this.lastAiMin) return; this.lastAiMin = m;
  for (const t of this.teams) {
    if (!t.ai) { if (t.autoInj !== false) for (const p of t.on) if (!p.out && p.inj && !p.injHandled) { p.injHandled = true; if (t.assist) this.autoSub(t.side, p); } continue; }
    for (const p of t.on) if (!p.out && p.inj) this.autoSub(t.side, p);
    const diff = t.st.goals - this.teams[1 - t.side].st.goals;
    if (m >= 58 && t.subsLeft > 0 && m % 6 === 0) {
      const tired = t.on.filter(p => !p.out && p.slot !== 'GK').sort((a, b) => a.cond - b.cond)[0];
      if (tired && (tired.cond < 62 || (diff < 0 && m > 65 && /CB|DM|LB|RB/.test(tired.slot) === false))) this.autoSub(t.side, tired);
    }
    if (m === 70 && diff < 0 && t.tactic.mentality < 3) { t.tactic.mentality = Math.min(4, t.tactic.mentality + (diff < -1 ? 1 : 2)); this.say(t.short + ' daha hücumcu bir oyuna geçti.', 'n', t.side); }
    if (m === 80 && diff === 1 && t.tactic.mentality > 1) { t.tactic.mentality = 1; t.tactic.timeWasting = 1; this.say(t.short + ' skoru korumak için geri çekiliyor.', 'n', t.side); }
  }
};

// ---------------- maç sonu ----------------
MP.finish = function () {
  const tot = this.teams[0].st.poss + this.teams[1].st.poss || 1;
  this.teams.forEach(t => { t.st.possPct = Math.round(t.st.poss / tot * 100); });
  try { this.report = this.mkReport(); } catch (e) { this.report = null; }
  for (const t of this.teams) {
    const opp = this.teams[1 - t.side], cs = opp.st.goals === 0;
    for (const p of t.on.concat(t.bench)) {
      if (p.onAt === undefined || (p.mins || 0) < 0.5 && !p.subbed) { if (!(p.mins > 0)) continue; }
      const s = p.s; let r = 6.1;
      r += s.goals * 1.0 + s.ast * 0.65 + Math.min(s.kp, 6) * 0.13 + Math.min(s.sot, 5) * 0.1 + Math.sqrt(s.drib) * 0.12 + Math.sqrt(s.tck) * 0.17 + Math.sqrt(s.int) * 0.14 + Math.sqrt(s.clr) * 0.08 + Math.sqrt(s.aerW) * 0.06;
      r += s.pass ? (s.passC / s.pass - 0.8) * 1.5 : 0;
      r -= s.err * 0.12 + (p.yc ? 0.25 : 0) + (p.red ? 1.4 : 0);
      if (p.slot === 'GK' || /CB|LB|RB|WB/.test(p.slot || '')) { r += cs ? 0.55 : -opp.st.goals * 0.22; r += s.saves * 0.22; }
      if (/ST|AM|W/.test(p.slot || '') && !s.goals && !s.ast) r -= 0.2;
      r += (t.st.goals - opp.st.goals) * 0.12;
      p.rating = Math.round(clamp(r, 3.5, 10) * 10) / 10;
    }
  }
};
// maç sonu "neden kazandık/kaybettik" kartı: takım başına özet + taktik uyumsuzluk notları (Türkçe)
MP.mkReport = function () {
  const R = this.rep, D = this.dbg || {}, r1 = v => Math.round(v * 100) / 100;
  const sides = [0, 1].map(s => { const st = this.teams[s].st, z = R.zone[s]; const dT = R.dw[s] + R.dl[s], aT = R.aw[s] + R.al[s];
    return { xg: r1(st.xg), xgPhase: { open: r1(R.xgP[s].open), setPiece: r1(R.xgP[s].sp), counter: r1(R.xgP[s].counter), pressing: r1(R.xgP[s].press) },
      bigChances: R.big[s], bigMissed: R.big[s] - R.bigG[s], duelsWonPct: dT ? Math.round(R.dw[s] / dT * 100) : 0, aerialWonPct: aT ? Math.round(R.aw[s] / aT * 100) : 0,
      pressRegains: D['hiw' + s] || 0, turnovers: D['to' + s] || 0, crosses: st.cross, crossesDone: st.crossC, crossPct: st.cross ? Math.round(st.crossC / st.cross * 100) : 0,
      shotsByZone: { box: z.box[0], header: z.head[0], outside: z.long[0], setPiece: z.sp[0] }, xgByZone: { box: r1(z.box[1]), header: r1(z.head[1]), outside: r1(z.long[1]), setPiece: r1(z.sp[1]) },
      throughBalls: R.thr[s], skillMoves: D['sk' + s] || 0, fatigue60: R.fat60 ? R.fat60[s] : null, possession: st.possPct }; });
  const notes = [0, 1].map(s => { const o = 1 - s, me = sides[s], op = sides[o], tac = this.teams[s].tactic, n = [];
    if (op.crosses >= 18 && (tac.fbPlay === 'underlap' || tac.fbPlay === 'overlap' || this.teams[s].on.some(p => !p.out && /LB|RB/.test(SLOT_POS[p.slot] || '') && p.prm && (p.prm.inside > 0.4 || p.prm.fwd > 20)))) n.push('Rakip kanatlardan ' + op.crosses + ' orta yaptı; beklerimiz hücumda olduğu için kanatlar boş kaldı.');
    else if (op.crosses >= 22) n.push('Rakip kanatlardan ' + op.crosses + ' orta yaptı.');
    if (tac.lineHeight === 2 && op.throughBalls >= 4) n.push('Yüksek savunma hattımızın arkasına ' + op.throughBalls + ' ara pas atıldı.');
    if (me.possession >= 60 && me.xg < 1) n.push('Topa %' + me.possession + ' sahip olduk ama ceza sahasında etkili olamadık (xG ' + me.xg + ').');
    if (op.pressRegains >= 14 && (tac.buildUp === 'short' || tac.passing === 0)) n.push('Arkadan kısa kurarken rakip presine takıldık: ' + op.pressRegains + ' top kaybı kendi yarı sahamızda.');
    else if (op.pressRegains >= 18) n.push('Rakip yüksek preste ' + op.pressRegains + ' top kazandı.');
    if (me.fatigue60 != null && me.fatigue60 < 68) n.push('Yoğun tempo ve pres 60. dakikada oyuncuları yordu (kondisyon %' + me.fatigue60 + ').');
    if (op.xg > 0.6 && op.xgPhase.setPiece / Math.max(0.01, op.xg) > 0.45) n.push('Rakibin tehlikesinin çoğu duran toplardan geldi (xG ' + op.xgPhase.setPiece + ').');
    if (op.xgPhase.counter + op.xgPhase.pressing > 0.8) n.push('Top kayıplarından sonra kontra yedik (xG ' + r1(op.xgPhase.counter + op.xgPhase.pressing) + ').');
    if (me.bigMissed >= 2) n.push(me.bigMissed + ' net fırsatı gole çeviremedik.');
    if (me.duelsWonPct && me.duelsWonPct < 42) n.push('İkili mücadelelerin yalnızca %' + me.duelsWonPct + "'sini kazandık.");
    return n; });
  return { sides, notes };
};
MP.result = function () {
  const pl = t => t.on.concat(t.bench).filter(p => p.mins > 0.4).map(p => ({ id:p.id, mins:Math.round(p.mins), rating:p.rating || 6, goals:p.s.goals, ast:p.s.ast, yc:p.yc, red:p.red, inj:p.inj ? p.injDays : 0, cond:Math.round(p.cond), s:p.s, slot:p.slot }));
  return { hg: this.teams[0].st.goals, ag: this.teams[1].st.goals, pens: this.pens ? { h: this.pens.h, a: this.pens.a } : null, et: this.half >= 3, st:[this.teams[0].st, this.teams[1].st], players:[pl(this.teams[0]), pl(this.teams[1])], events: this.events.filter(e => e.type !== 'say'), report: this.report || null };
};

// ---------------- hızlı simülasyon (diğer maçlar) ----------------
function quickSim(h, a, rng) {
  rng = rng || Math.random;
  // h,a: {rating (0-200), att, def, players:[{id, w (gol ağırlığı), aw (asist ağırlığı)}], mentality}
  const diff = (h.rating - a.rating) / 30 + 0.22;
  const lamH = clamp(1.38 * Math.exp(diff * 0.42), 0.15, 4.8), lamA = clamp(1.12 * Math.exp(-diff * 0.42), 0.12, 4.5);
  const pois = l => { let L2 = Math.exp(-l), k = 0, p = 1; do { k++; p *= rng(); } while (p > L2); return k - 1; };
  const hg = pois(lamH), ag = pois(lamA);
  const pick = (arr, key) => { const tot = arr.reduce((s, x) => s + (x[key] || 0), 0); let r = rng() * tot; for (const x of arr) { r -= x[key] || 0; if (r <= 0) return x; } return arr[0]; };
  const goals = (t, n, side) => { const out = []; for (let i = 0; i < n; i++) { const sc = pick(t.players, 'w'); let as = rng() < 0.72 ? pick(t.players.filter(x => x !== sc), 'aw') : null; out.push({ side, pid: sc && sc.id, ast: as && as.id, min: 1 + Math.floor(rng() * 90) }); } return out; };
  return { hg, ag, goals: goals(h, hg, 0).concat(goals(a, ag, 1)).sort((x, y) => x.min - y.min) };
}

G.Engine = { Match, FORMATIONS, SLOT_POS, SLOT_BASE, ROLES, DEFAULT_ROLE, DEFAULT_TACTIC, INS_SCALE, slotGroup, roleOf, slotBase, buildParams, quickSim, xgOf, mkRng, POSN };
})(typeof window !== 'undefined' ? window : globalThis);

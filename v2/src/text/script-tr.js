/* Menajer v2 — Türkçe senaryo kütüphanesi (script-tr.js)
   Basın toplantıları, soyunma odası konuşmaları, birebir görüşmeler, sözler, haberler, taraftar paylaşımları ve pazarlık diyalogları.
   Kendi başına çalışan veri + seçim modülü: window.Script. Oyunun başka hiçbir dosyasına bağımlı değildir.
   Şablon sözdizimi:
     {degisken}            → değer
     {degisken:ı}          → ek ile: Galatasaray'ı, Fenerbahçe'yi, Trabzonspor'u, 3-1'i
       ekler: ı a ın da dan la daki lık lı sız dır sı ca lar (ünlü uyumuna göre her yazımı da kabul edilir: i/yi/e/ye/nin/de/te/den/ten/le/yle/deki/lik/li/...)
     {^degisken}           → ilk harf büyük (İ/I Türkçe kurallarına göre)
     {~a|b|c}              → rastgele seçenek (içinde {degisken} olabilir)
   Bkz. script-notes.md: API, bağlam alanları ve oyuna bağlanma noktaları. */
(function (G) {
'use strict';

// =====================================================================
// 1. TÜRKÇE EK MOTORU
// =====================================================================
const VOW = 'aıoueiöü', BACK = 'aıou', HARD = 'fstkçşhp';
const NORM = { 'â': 'a', 'á': 'a', 'à': 'a', 'ã': 'a', 'å': 'a', 'ä': 'e', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'î': 'i', 'í': 'i', 'ì': 'i', 'ï': 'i',
  'ó': 'o', 'ò': 'o', 'ô': 'o', 'õ': 'o', 'ø': 'ö', 'û': 'u', 'ú': 'u', 'ù': 'u', 'ñ': 'n', 'ß': 's', 'ž': 'j', 'š': 'ş', 'č': 'ç', 'ć': 'ç', 'đ': 'c', 'ł': 'l', 'ř': 'r', 'ý': 'i', 'x': 'ks', 'w': 'v', 'q': 'k', 'ÿ': 'i', 'œ': 'ö', 'æ': 'e' };
// yazıldığı gibi okunmayan adlar (küçük harf anahtar → okunuş). Script.pron() ile genişletilebilir.
const PRON = { chelsea: 'çelsi', united: 'yunaytıd', city: 'siti', arsenal: 'arsenel', rangers: 'reyncırs', newcastle: 'nyukasıl', lille: 'lil', marseille: 'marsey', 'étienne': 'etyen', etienne: 'etyen', nice: 'nis',
  bordeaux: 'bordo', brugge: 'brüğ', gilloise: 'jilvaz', hotspur: 'hatspır', forest: 'forıst', palace: 'pelıs', wednesday: 'venzdey', villa: 'villa', euro: 'yuro', avro: 'avro', var: 'var', uefa: 'uefa', fifa: 'fifa', tff: 'tefefe', pfdk: 'pefedeke', mhk: 'memheka',
  // name pools (data/names): English names with a silent final e or a final y read as "i", French names with a silent e
  luke: 'luk', jake: 'ceyk', reece: 'ris', kyle: 'kayl', wayne: 'veyn', shane: 'şeyn', white: 'vayt', clarke: 'klark', moore: 'mur', price: 'prays', cole: 'kol', pearce: 'pirs', stone: 'ston', lane: 'leyn', rowe: 'ro', pope: 'pop', lowe: 'lo', steve: 'stiv', hughes: 'hyuz', wright: 'rayt', vaughan: 'von', matthews: 'metyuz', booth: 'but', james: 'ceyms', jones: 'cons', young: 'yang', hayes: 'heyz', bates: 'beyts', rhodes: 'rods',
  harry: 'heri', toby: 'tobi', ashley: 'eşli', billy: 'bili', harvey: 'harvi', rory: 'rori', finley: 'finli', danny: 'deni', gary: 'geri', kelly: 'keli', kennedy: 'kenedi', murphy: 'mörfi', riley: 'rayli', bradley: 'bredli', doherty: 'dohırti', kirby: 'körbi', oakley: 'okli', godfrey: 'godfri',
  maxime: 'maksim', antoine: 'antuan', pierre: 'piyer', baptiste: 'batist', guillaume: 'giyom', 'jérôme': 'jerom', jerome: 'jerom', yacine: 'yasin', lefebvre: 'löfevr', 'lefèvre': 'löfevr', faure: 'for', fontaine: 'fonten', lemaire: 'lömer', roche: 'roş', fabre: 'fabr', lemoine: 'lömuan', pape: 'pap', serge: 'serj', lamine: 'lamin', mame: 'mam', souleymane: 'süleyman', ousmane: 'usman', philippe: 'filip',
  youtube: 'yutub', twitter: 'tivitır', instagram: 'instagram', mike: 'mayk', kane: 'keyn', george: 'corc', jude: 'cud', joe: 'co', lee: 'li', kemal: 'kemel', celal: 'celel', cemal: 'cemel', bilal: 'bilel', hilal: 'hilel', iqbal: 'ikbel', saint: 'sen' };
const LETTER = { A: 'a', B: 'be', C: 'ce', 'Ç': 'çe', D: 'de', E: 'e', F: 'fe', G: 'ge', 'Ğ': 'ge', H: 'he', I: 'ı', 'İ': 'i', J: 'je', K: 'ke', L: 'le', M: 'me', N: 'ne', O: 'o', 'Ö': 'ö', P: 'pe', R: 're', S: 'se', 'Ş': 'şe', T: 'te', U: 'u', 'Ü': 'ü', V: 've', W: 've', X: 'iks', Y: 'ye', Z: 'ze', Q: 'kü' };
const UNITS = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'], TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
const trLower = s => String(s).replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
const trUpperAll = s => String(s).replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
const trUpper1 = s => { s = String(s); if (!s) return s; const c = s[0] === 'i' ? 'İ' : s[0] === 'ı' ? 'I' : s[0].toUpperCase(); return c + s.slice(1); };
function numWord(digits) {
  const n = parseInt(String(digits).replace(/\./g, ''), 10); if (!isFinite(n)) return 'bir';
  if (n === 0) return 'sıfır';
  const r = n % 1000; if (r) { if (r % 10) return UNITS[r % 10]; if (r % 100) return TENS[(r % 100) / 10]; return 'yüz'; }
  if (n % 1e6) return 'bin'; if (n % 1e9) return 'milyon'; return 'milyar';
}
function normWord(w) { let o = ''; for (const ch of trLower(w)) o += NORM[ch] != null ? NORM[ch] : ch; return o.replace(/[^a-zçğıöşü]/g, ''); }
// son sözcüğün okunuşu ve özel ad olup olmadığı
function pron(val) {
  let s = String(val == null ? '' : val).trim().replace(/[)"”’'.,!?:;»\]]+$/, '');
  const num = s.match(/(^|[^A-Za-zÇĞİÖŞÜçğıöşü])([\d.]*\d)$/);
  if (num) return { p: numWord(num[2]), proper: true, kind: 'num' };
  const toks = s.split(/[\s\-–\/]+/).filter(Boolean); const tok = toks[toks.length - 1] || '';
  const low = trLower(tok).replace(/[^a-zçğıöşüâáàãåäéèêëîíìïóòôõøûúùñßžščćđłřýÿœæ]/g, '');
  const proper = /^[A-ZÇĞİÖŞÜ0-9%€]/.test(tok) || /^[A-ZÇĞİÖŞÜÂÉ]/.test(tok);
  if (PRON[low]) return { p: PRON[low], proper, kind: /^[A-ZÇĞİÖŞÜ]{2,5}$/.test(tok) ? 'abbr' : 'word' };
  if (/^[A-ZÇĞİÖŞÜ]{2,5}$/.test(tok)) return { p: LETTER[tok[tok.length - 1]] || 'e', proper: true, kind: 'abbr' };
  return { p: normWord(tok) || 'e', proper, kind: 'word' };
}
// iyelik ekiyle biten bileşik adlar: ek "n" kaynaştırmasıyla gelir (Ankaragücü'nü, Gençlerbirliği'nde). Script.possessive() ile genişletilebilir.
const POSS = new Set(['ankaragücü', 'gençlerbirliği', 'karagümrük gençlik', 'gençlik', 'birliği', 'gücü', 'yurdu', 'ocağı', 'yıldızı', 'sporu']);
const ALIAS = {};
[['I', 'ı i u ü yı yi yu yü nı ni nu nü'], ['A', 'a e ya ye na ne'], ['IN', 'ın in un ün nın nin nun nün'], ['DA', 'da de ta te nda nde'], ['DAN', 'dan den tan ten ndan nden'], ['LA', 'la le yla yle'],
 ['DAKI', 'daki deki taki teki'], ['LIK', 'lık lik luk lük'], ['LI', 'lı li lu lü'], ['SIZ', 'sız siz suz süz'], ['DIR', 'dır dir dur dür tır tir tur tür'], ['SI', 'sı si su sü'], ['CA', 'ca ce ça çe'], ['LAR', 'lar ler']]
  .forEach(([k, v]) => { ALIAS[k] = k; v.split(' ').forEach(x => { ALIAS[x] = k; ALIAS["'" + x] = k; }); });
let EN = false;   // English career text: no Turkish suffixes, English money
function ek(val, key) {
  if (EN) return String(val);
  const { p, proper, kind } = pron(val);
  const k = ALIAS[key] || ALIAS[String(key).toLowerCase()]; if (!k) return String(val) + (proper ? "'" : '') + String(key).replace(/^'/, '');
  let lv = 'e'; for (let i = p.length - 1; i >= 0; i--) if (VOW.includes(p[i])) { lv = p[i]; break; }
  const back = BACK.includes(lv), v4 = { a: 'ı', ı: 'ı', o: 'u', u: 'u', e: 'i', i: 'i', ö: 'ü', ü: 'ü' }[lv], v2 = back ? 'a' : 'e';
  const last = p[p.length - 1], endV = VOW.includes(last), hard = HARD.includes(last) || last === 'c', D = hard ? 't' : 'd'; // sonda 'c' yabancı addır (Celtic, Vlahovic): sert okunur
  const toks = trLower(String(val)).split(/\s+/); const poss = endV && (POSS.has(toks[toks.length - 1]) || POSS.has(toks.slice(-2).join(' ')));
  if (poss && (k === 'I' || k === 'A' || k === 'DA' || k === 'DAN' || k === 'DAKI')) {
    const ps = { I: 'n' + v4, A: 'n' + v2, DA: 'nd' + v2, DAN: 'nd' + v2 + 'n', DAKI: 'nd' + v2 + 'ki' }[k];
    return String(val) + (proper ? "'" : '') + ps;
  }
  const s = { I: (endV ? 'y' : '') + v4, A: (endV ? 'y' : '') + v2, IN: (endV ? 'n' : '') + v4 + 'n', DA: D + v2, DAN: D + v2 + 'n', LA: (endV ? 'y' : '') + 'l' + v2, DAKI: D + v2 + 'ki',
    LIK: 'l' + v4 + 'k', LI: 'l' + v4, SIZ: 's' + v4 + 'z', DIR: D + v4 + 'r', SI: (endV ? 's' : '') + v4, CA: (hard ? 'ç' : 'c') + v2, LAR: 'l' + v2 + 'r' }[k];
  // TDK: özel adlara gelen yapım ekleri (-lı, -lık, -sız, -ca) kesmeyle ayrılmaz (Fenerbahçeli, İstanbulluluk); sayı ve kısaltmalarda ayrılır (3-1'lik, TFF'li)
  const apo = proper && !(kind === 'word' && (k === 'LI' || k === 'LIK' || k === 'SIZ' || k === 'CA'));
  return String(val) + (apo ? "'" : '') + s;
}

// para: 12500000 → "12,5 milyon euro"; 850000 → "850 bin euro"
function para(v, unit) {
  if (EN) { const a0 = Math.abs(+v || 0), g = x => String(Math.round(x * 10) / 10); return '€' + (a0 >= 1e9 ? g(v / 1e9) + 'bn' : a0 >= 1e6 ? g(v / 1e6) + 'm' : a0 >= 1e3 ? g(v / 1e3) + 'k' : String(Math.round(+v || 0))); }
  unit = unit || 'euro'; v = +v || 0; const a = Math.abs(v);
  const f = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
  if (a >= 1e9) return f(v / 1e9) + ' milyar ' + unit;
  if (a >= 1e6) return f(v / 1e6) + ' milyon ' + unit;
  if (a >= 1e3) return Math.round(v / 1e3) + ' bin ' + unit;
  return Math.round(v) + ' ' + unit;
}

// =====================================================================
// 2. ŞABLON DOLDURMA
// =====================================================================
let RNG = Math.random;
function rpick(a, rng) { return a[Math.floor((rng || RNG)() * a.length) % a.length]; }
// {~a|b|c} — iç içe süslü parantezleri doğru sayar
// seçeneklerden sadece değişkenleri mevcut olanlar arasından seçer; hiçbiri uymuyorsa herhangi biri
function choices(t, rng, vars) {
  let i = t.indexOf('{~'); let guard = 0;
  while (i >= 0 && guard++ < 50) {
    let d = 0, j = i + 2, parts = [], st = i + 2;
    for (; j < t.length; j++) { const c = t[j]; if (c === '{') d++; else if (c === '}') { if (d === 0) break; d--; } else if (c === '|' && d === 0) { parts.push(t.slice(st, j)); st = j + 1; } }
    parts.push(t.slice(st, j));
    const ok = vars ? parts.filter(x => hasVars(x, vars)) : parts;
    t = t.slice(0, i) + rpick(ok.length ? ok : parts, rng) + t.slice(j + 1);
    i = t.indexOf('{~');
  }
  return t;
}
function getVar(vars, name) {
  if (!vars) return undefined; let v = vars[name];
  if (v === undefined && vars.vars) v = vars.vars[name];
  if (typeof v === 'function') v = v(vars);
  return v;
}
function fill(t, vars, rng) {
  if (t == null) return '';
  t = choices(String(t), rng, vars);
  return t.replace(/\{([\^!]?)([A-Za-z_çğıöşüÇĞİÖŞÜ][\w]*)(?::('?[a-zçğıöşü]+))?\}/g, (m, cap, name, suf) => {
    let v = getVar(vars, name); if (v == null || v === '') return '';
    v = String(v); if (suf) v = ek(v, suf); if (cap === '^') v = trUpper1(v); else if (cap === '!') v = trUpperAll(v); return v;
  }).replace(/ {2,}/g, ' ').replace(/ ([,.!?])/g, '$1');
}
const VCACHE = new Map();
function needs(t) {
  if (VCACHE.has(t)) return VCACHE.get(t);
  const out = []; stripChoices(String(t)).replace(/\{[\^!]?([A-Za-z_çğıöşüÇĞİÖŞÜ][\w]*)(?::'?[a-zçğıöşü]+)?\}/g, (m, n) => { out.push(n); return m; });
  VCACHE.set(t, out); return out;
}
function stripChoices(t) {
  let i = t.indexOf('{~'), guard = 0;
  while (i >= 0 && guard++ < 50) { let d = 0, j = i + 2; for (; j < t.length; j++) { if (t[j] === '{') d++; else if (t[j] === '}') { if (d === 0) break; d--; } } t = t.slice(0, i) + t.slice(j + 1); i = t.indexOf('{~'); }
  return t;
}
function hasVars(t, vars) { for (const n of needs(t)) { const v = getVar(vars, n); if (v == null || v === '') return false; } return true; }

// =====================================================================
// 3. BAĞLAM (ctx) NORMALLEŞTİRME VE BAYRAKLAR
// =====================================================================
// Ham alanlardan türetilmiş bayraklar. Oyundan gelen bayraklar (true/false) her zaman önceliklidir.
function norm(c) {
  c = c || {}; if (c.__n) return c; const o = Object.assign({}, c); o.__n = true;
  const has = k => o[k] !== undefined;
  const gf = +o.gf || 0, ga = +o.ga || 0, d = gf - ga; o.diff = d;
  if (has('gf') && has('ga')) {
    if (!has('win')) o.win = d > 0; if (!has('draw')) o.draw = d === 0; if (!has('loss')) o.loss = d < 0;
    if (!has('bigWin')) o.bigWin = d >= 3; if (!has('bigLoss')) o.bigLoss = d <= -3; if (!has('narrow')) o.narrow = Math.abs(d) === 1;
    if (!has('cleanSheet')) o.cleanSheet = ga === 0; if (!has('goalless')) o.goalless = gf === 0 && ga === 0; if (!has('highScoring')) o.highScoring = gf + ga >= 5;
    if (!o.skor) o.skor = gf + '-' + ga;
  }
  const fav = +o.fav || 0; if (!has('favorite')) o.favorite = fav >= 12; if (!has('underdog')) o.underdog = fav <= -12; if (!has('even')) o.even = Math.abs(fav) < 12;
  const conf = has('conf') ? +o.conf : 55, fans = has('fans') ? +o.fans : 55, media = has('media') ? +o.media : 50;
  if (!has('boardLow')) o.boardLow = conf < 35; if (!has('boardHigh')) o.boardHigh = conf >= 70; if (!has('boardCritical')) o.boardCritical = conf < 20;
  if (!has('fansLow')) o.fansLow = fans < 35; if (!has('fansHigh')) o.fansHigh = fans >= 70; if (!has('mediaLow')) o.mediaLow = media < 35; if (!has('mediaHigh')) o.mediaHigh = media >= 70;
  const pos = +o.pos || 0, n = +o.n || 0;
  if (pos && n) {
    if (!has('leader')) o.leader = pos === 1; if (!has('top3')) o.top3 = pos <= 3; if (!has('bottom3')) o.bottom3 = pos > n - 3;
    if (!has('titleRace')) o.titleRace = pos <= 2 && (o.gap == null || o.gap <= 6) && (+o.played || 99) >= 8;
    if (!has('relegation')) o.relegation = pos > n - 4 && (+o.played || 99) >= 6;
    if (!has('midTable')) o.midTable = !o.top3 && !o.relegation;
    if (!o.sira) o.sira = pos;
  }
  const f = Array.isArray(o.form) ? o.form.slice(-5) : String(o.form || '').split('').slice(-5);
  const W = f.filter(x => x === 'G' || x === 'W').length, L = f.filter(x => x === 'M' || x === 'L').length;
  if (!has('goodForm')) o.goodForm = f.length >= 3 && W >= 3 && L === 0;
  if (!has('badForm')) o.badForm = f.length >= 3 && (L >= 3 || (W === 0 && f.length >= 4));
  if (!has('winStreak')) { let k = 0; for (let i = f.length - 1; i >= 0 && (f[i] === 'G' || f[i] === 'W'); i--) k++; o.winStreak = k >= 3; if (!o.seri && k >= 3) o.seri = k; }
  if (!has('loseStreak')) { let k = 0; for (let i = f.length - 1; i >= 0 && (f[i] === 'M' || f[i] === 'L'); i--) k++; o.loseStreak = k >= 3; if (!o.seri && k >= 3) o.seri = k; }
  if (!has('home')) o.home = true; o.away = !o.home;
  if (!has('derby')) o.derby = false; if (o.derby && typeof o.derby === 'string' && !o.derbi) o.derbi = o.derby;
  if (!has('cup')) o.cup = false; if (!has('final')) o.final = false;
  if (!has('injuryCrisis')) o.injuryCrisis = (+o.injured || 0) >= 4;
  if (!has('lateSeason')) o.lateSeason = (+o.round || 0) >= (+o.rounds || 34) - 6 && (+o.round || 0) > 0;
  if (!has('earlySeason')) o.earlySeason = (+o.round || 99) <= 4;
  if (!has('redUs')) o.redUs = (+o.redsUs || 0) > 0; if (!has('redThem')) o.redThem = (+o.redsThem || 0) > 0;
  if (!has('late')) o.late = false; if (!has('comeback')) o.comeback = false;
  // birebir görüşme / tek oyuncu bağlamı
  const p = o.player;
  if (p) {
    const ps = p.ps || {}; const age = +o.age || +p.age || 0; const ldr = (p.a && p.a.ldr) || p.ldr || 0;
    if (!has('pYoung')) o.pYoung = age && age <= 21; if (!has('pVet')) o.pVet = age >= 31;
    if (!has('pPro')) o.pPro = (ps.prof || 10) >= 15; if (!has('pHothead')) o.pHothead = (ps.tmp || 10) <= 7;
    if (!has('pSensitive')) o.pSensitive = (ps.prs || 10) <= 8; if (!has('pLeader')) o.pLeader = ldr >= 14;
    if (!has('pAmbitious')) o.pAmbitious = (ps.amb || 10) >= 15; if (!has('pLoyal')) o.pLoyal = (ps.loy || 10) >= 15;
    if (!has('pLowMorale')) o.pLowMorale = (p.morale != null ? p.morale : 60) < 40;
    if (!o.oyuncu && p.name) o.oyuncu = p.name; if (!o.oyuncuKisa && p.name) o.oyuncuKisa = String(p.name).split(' ').slice(-1)[0];
    if (!o.oyuncuAd && p.name) o.oyuncuAd = String(p.name).split(' ')[0];
    if (!has('oyuncuId') && p.id != null) o.oyuncuId = p.id;
  }
  if (o.ucretSayi != null && !o.ucret) o.ucret = para(o.ucretSayi);
  if (o.maasSayi != null && !o.maas) o.maas = para(o.maasSayi);
  return o;
}
// bayrak ifadesi: "derby !home underdog|badForm"  (boşluk = VE, | = VEYA, ! = DEĞİL)
function cond(expr, c) {
  if (!expr) return true; if (typeof expr === 'function') return !!expr(c);
  return String(expr).trim().split(/\s+/).every(term => term.split('|').some(f => { const neg = f[0] === '!'; const k = neg ? f.slice(1) : f; const v = !!c[k]; return neg ? !v : v; }));
}

// =====================================================================
// 4. ETKİ DİLİ
// "team+3 board-1 fans+2 media+1 rival+2 harmony+1 pl+5 fine25 risk+1; ?underdog: team+2; ?!home badForm: fans-2"
//  team: takım morali · board: yönetim güveni · fans: taraftar · media: basınla ilişki · rival: rakibin motivasyonu
//  harmony: soyunma odası uyumu · pl: sorudaki oyuncunun morali · fine25: %25 disiplin/para cezası riski (hakem eleştirisi) · risk: oyunun mevcut pressRisk sayacı
// =====================================================================
const ECACHE = new Map();
function parseFx(s) {
  if (ECACHE.has(s)) return ECACHE.get(s);
  const out = String(s || '').split(';').map(cl => { cl = cl.trim(); let fl = null; const m = cl.match(/^\?([^:]+):(.*)$/); if (m) { fl = m[1].trim(); cl = m[2]; }
    const tk = []; cl.trim().split(/\s+/).filter(Boolean).forEach(t => { let mm = t.match(/^([a-z]+)([+-]\d+)$/); if (mm) tk.push([mm[1], +mm[2]]); else if ((mm = t.match(/^fine(\d+)$/))) tk.push(['fine', +mm[1] / 100]); });
    return { fl, tk }; });
  ECACHE.set(s, out); return out;
}
function effects(s, c) {
  c = norm(c); const e = {};
  if (s && typeof s === 'object') return Object.assign({}, s);
  for (const cl of parseFx(s)) { if (cl.fl && !cond(cl.fl.replace(/,/g, ' '), c)) continue; for (const [k, v] of cl.tk) e[k] = k === 'fine' ? Math.max(e.fine || 0, v) : (e[k] || 0) + v; }
  for (const k of Object.keys(e)) if (e[k] === 0) delete e[k];
  if (e.pl != null) { if (c.oyuncuId != null) e.pl = [c.oyuncuId, e.pl]; else delete e.pl; }
  if (e.rival > 0) e.opp = 1;          // press.js/game.js ile uyum: opp → "rakip hoca yanıt verdi"
  if (e.fine) e.risk = e.risk || 0;
  return e;
}

// =====================================================================
// 5. VERİ
// =====================================================================
const D = {};

// ---------------------------------------------------------------------
// 5.1 BASIN TOPLANTILARI
// konu: { if: bayrak ifadesi, w: ağırlık, qs: [ { q: [soru varyantları], a: [[cevap, ton, etki], ...] } ] }
// Etkiler bağlama göre değişir (bkz. etki dili). Her soruda en az bir "güvenli", bir "riskli ama ödüllü" ve bir "bedeli olan" cevap vardır.
// ---------------------------------------------------------------------
D.press = { pre: {}, post: {} };
const P = D.press.pre, Q = D.press.post;

// --- Yeni hocanın ilk basın toplantısı
P.ilkBasin = { if: 'newManager', w: 120, qs: [
  { q: ['{kulup} teknik direktörü olarak ilk basın toplantınız. Hoş geldiniz hocam. Taraftar sizden ne görecek?', 'Göreve başladınız, imzalar atıldı. Bu takımın kimliği ne olacak?', 'İlk gününüz. Size neden güvenmemiz gerektiğini tek cümleyle anlatır mısınız?'],
    a: [['Önde basan, topu isteyen, hiçbir sahada geri çekilmeyen bir {kulup} göreceksiniz. Bunu ilk haftadan itibaren hissedeceksiniz.', 'İddialı', 'fans+5 team+2 media+2 risk+1; ?boardLow: board+1; ?badForm: board-1'],
      ['Mucize vaat etmeyeceğim. Çalışacağız, emeğe saygı duyacağız; sonuçlar arkasından gelecek.', 'Gerçekçi', 'board+4 team+1 fans-1'],
      ['Tek cümle mi? Kolay: Sahada ter gören kimseye taraftar ıslık çalmaz. Gerisini sahada konuşuruz.', 'Esprili', 'media+3 fans+2'],
      ['Benden önce burada çalışan hocalara saygım sonsuz. Ben sadece bu kulübün hak ettiği yere gelmesi için buradayım.', 'Diplomatik', 'board+2 media+1'],
      ['Kadronun eksikleri belli. Yönetimle konuştuk; destek gelmezse bu tabloyu tek başıma değiştiremem.', 'Talepkâr', 'board-4 fans+2 team-2 media+1']] },
  { q: ['Kadroyu yeterli buluyor musunuz, yoksa ilk transfer dönemi bir temizlik mi olacak?', 'Soyunma odasında kimi tanıyorsunuz, kimi tanımıyorsunuz? Ayrılık listesi hazır mı?'],
    a: [['Herkes sıfırdan başlıyor. Geçmişte kim ne yaptıysa geride kaldı; formayı antrenmanda kazanan giyecek.', 'Adil', 'team+3 harmony+2'],
      ['Liste yok demeyeceğim. Bazı mevkilerde takviye şart, bunu saklamanın anlamı yok.', 'Açık sözlü', 'board+1 fans+2 team-2 harmony-1'],
      ['Bu kadroya güveniyorum. Önce kendi oyuncularımı en iyi hâline getireceğim, sonra eksikleri konuşuruz.', 'Oyuncuyu koruyan', 'team+4 board+1 fans-1'],
      ['Transferi konuşacak yer burası değil. Sportif direktörümüzle kapalı kapılar ardında konuşacağız.', 'Kaçamak', 'board+2 media-2']] }] };

// --- Derbi
P.derbi = { if: 'derby', w: 100, qs: [
  { q: ['{^gun} {derbi}. Şehir başka bir şey konuşmuyor. Bu maç sizin için ne ifade ediyor?', '{rakip} derbisi kapıda. Oyunculara derbinin ne demek olduğunu anlatmak gerekti mi?', '{derbi} haftası. Sokakta, kahvede, taksi durağında herkes bu maçı soruyor. Sizin mesajınız ne?'],
    a: [['Bu maç bir sezonun özeti gibi. Taraftarımız bu maçın acısını da sevincini de bir yıl taşıyor. Biz sevinci taşıtacağız.', 'Tutkulu', 'fans+5 team+3 rival+1 risk+1'],
      ['Derbiler duyguyla başlar, akılla kazanılır. Biz heyecanı tribüne bırakıp oyunu sahada oynayacağız.', 'Sakin', 'team+2 board+2'],
      ['Üç puan, öteki maçlar gibi. Ama yalan söylemeyeyim, bu üç puanın tadı başka.', 'Esprili', 'media+2 fans+2'],
      ['{rakip} kendi evinde bile bizden çekiniyor. {^gun} neden çekindiklerini bir kez daha göreceklerdir.', 'Kışkırtıcı', 'fans+6 team+2 rival+4 board-2 media+2 risk+2; ?underdog: fans-2'],
      ['Rakibe saygımız büyük. Ama saygı duymak, korkmak demek değil.', 'Dengeli', 'team+2 board+1 rival-1']] },
  { q: ['Derbilerde sertlik ve kart sayısı hep gündemde. Oyuncularınızı nasıl uyardınız?', 'Son derbide saha karışmıştı. Bu kez sinirlere hâkim olabilecek misiniz?'],
    a: [['Oyunculara tek şey söyledim: Bize on bir kişi lazım. Kendini kaybeden takımı yarı yolda bırakır.', 'Disiplinli', 'board+2 team+1 harmony+1'],
      ['Erkek gibi mücadele edeceğiz. Ayağını çeken bu formayı giyemez.', 'Sert', 'fans+4 team+2 rival+2 risk+1; ?hothead: harmony-2'],
      ['Geçen sezonki görüntülerden kimse gurur duymadı. Biz futbolla anılmak istiyoruz.', 'Sorumluluk alan', 'media+3 board+2 fans-1'],
      ['Sertlik konusunu bize değil, onlara sormak lazım. Kim kime ne yaptı, kayıtlarda var.', 'Savunmacı', 'fans+3 rival+3 media-2 board-1']] }] };

// --- Hakem ataması / hakem gündemi
P.hakem = { if: 'derby|titleRace|refBadPrev', w: 45, qs: [
  { q: ['Maçı {hakem} yönetecek. Atama sizi rahatlattı mı, endişelendirdi mi?', 'Geçen hafta aleyhinize verilen kararlar hâlâ konuşuluyor. {^gunki} hakemden beklentiniz ne?', 'Federasyonun hakem tercihleri tartışılıyor. Sizin yorumunuz?'],
    a: [['Hakem kim olursa olsun, maçtan önce hakem konuşmam. Bizim işimiz top.', 'Profesyonel', 'board+3 media+1'],
      ['Tek beklentimiz adalet. Ne fazlası ne eksiği. Bunu istemek suç değil herhalde.', 'Dengeli', 'fans+2 board+1'],
      ['Geçen hafta yaşananları herkes gördü. Biz görmezden gelirsek bu böyle devam eder. Uyarıyoruz.', 'Hakeme yüklenen', 'fans+5 team+1 board-3 media-1 fine30'],
      ['Hakemle ilgili tek tahminim var: Düdük ağzında olacak. Gerisini {gun} göreceğiz.', 'Esprili', 'media+3 fans+1'],
      ['Bu ligde bazı kulüplerin telefonu daha hızlı açılıyor. İsim vermeyeceğim, herkes biliyor.', 'Kışkırtıcı', 'fans+6 board-5 media-3 rival+2 fine50']] }] };

// --- Şampiyonluk yarışı
P.zirve = { if: 'titleRace', w: 70, qs: [
  { q: ['Zirvede fark {fark} puan. Artık şampiyonluk kelimesini kullanabilir miyiz?', 'Ligin bu bölümünde her hafta final. Takım bu baskıyı kaldırabilecek mi?', 'Rakipleriniz şampiyonluğun favorisi olarak sizi gösteriyor. Bu yük mü, onur mu?'],
    a: [['Kullanın, ben kullanıyorum. Bu takım şampiyon olmak için kuruldu ve kimseye bunu saklamıyoruz.', 'İddialı', 'fans+5 team+2 rival+2 board+1 risk+1; ?badForm: team-2 media-1'],
      ['Şampiyonluk mayısta konuşulur. Şu an sadece cumartesiyi düşünüyorum.', 'Sakin', 'board+3 team+1'],
      ['Baskı bizde değil, bütçesi bizim üç katımız olan takımlarda. Biz bu yarıştan keyif alıyoruz.', 'Rahat', 'team+3 rival+1 media+2'],
      ['Favori yüklemek kolay. Bizi tribünlerden itecekleri yerde ayaklarımızın yere basmasını istiyorum.', 'Temkinli', 'board+2 fans-1'],
      ['Bu yarışı biz kaybetmeyiz, ancak başkaları kazanır. O kadar emin konuşuyorum.', 'Kışkırtıcı', 'fans+4 team+2 rival+4 media+1 risk+2']] },
  { q: ['Takipçiniz {rakip} her hafta kazanıyor. Arkanızdaki nefesi hissediyor musunuz?', 'Sıralamaya bakıyor musunuz yoksa telefonları kapatıp sadece kendi maçınıza mı odaklanıyorsunuz?'],
    a: [['Fikstüre bakmıyorum dersem yalan olur. Ama bakmak başka, kafayı takmak başka.', 'Dürüst', 'media+2 team+1'],
      ['Kim ne yaparsa yapsın, biz kazanırsak bu kupa bizim. Mesele bu kadar basit.', 'Odaklı', 'team+3 board+1'],
      ['Arkadaki nefesi değil, öndeki çizgiyi görüyorum.', 'Kararlı', 'team+2 fans+2'],
      ['Bizi takip etsinler, ama yakından değil.', 'Esprili', 'media+3 fans+2 rival+2']] }] };

// --- Küme düşme hattı
P.dusme = { if: 'relegation', w: 75, qs: [
  { q: ['Düşme hattındasınız. Bu takım ligde kalır mı?', 'Kalan maçlara bakınca hangileri sizin için final?', 'Taraftar küme düşme korkusu yaşıyor. Onlara ne söylemek istersiniz?'],
    a: [['Kalır. Bu kadro bu ligin adamı, bunu kafasına yazmayan bu odada değil.', 'İnançlı', 'team+4 fans+2; ?badForm: media-1'],
      ['Bundan sonra her maç final. Matematik bizi kurtarmaz, her topa son top gibi gitmek kurtarır.', 'Ciddi', 'team+3 board+2'],
      ['Durum kötü, makyaj yapmayacağım. Ama kötü durumdan çıkışın ilk adımı onu kabul etmek.', 'Gerçekçi', 'board+3 media+2 team-1'],
      ['Taraftardan tek isteğim var: Doksan dakika susmasınlar. Islığı maçtan sonra çalsınlar, biz hak ederiz.', 'Çağrı', 'fans+4 team+2'],
      ['Bu tablo sadece benim tablom değil. Kadro kurulurken uyarmıştım; şimdi bedelini hep birlikte ödüyoruz.', 'Suçlayıcı', 'board-6 fans+1 team-3 harmony-2 media+1']] },
  { q: ['{rakip} ile altı puanlık bir maç oynayacaksınız. Kaybederseniz ne olur?', 'Bu maç "ya hep ya hiç" maçı mı?'],
    a: [['Kaybetmeyi düşünmüyorum. Bu soruyu maçtan sonra sorarsanız cevap vermek daha kolay olur.', 'Kısa', 'team+1'],
      ['Kaybedersek dünya yıkılmaz ama yıkılmaya başlar. Oyuncularım bunu biliyor.', 'Dürüst', 'team+2 board+1 media+1; ?pSensitive: team-1'],
      ['Ya hep ya hiç değil, ya hep. Hiç seçeneğini masadan kaldırdık.', 'Tutkulu', 'fans+4 team+3 rival+1'],
      ['Onlar için de aynı maç. Kim daha az hata yaparsa o güler. Sabırlı olacağız.', 'Analitik', 'board+2 team+1']] }] };

// --- Sakatlık krizi
P.sakatlik = { if: 'injuryCrisis', w: 65, qs: [
  { q: ['Revirde {sakatSayi} oyuncunuz var. Bu maça kaç kişiyle çıkabileceksiniz?', 'Sakatlık listesi uzadıkça uzuyor. Antrenman yükünde bir hata mı var?', 'Bu kadar sakatlık şans mı, planlama hatası mı?'],
    a: [['Kadro geniş, yerini dolduracak arkadaşlar hazır. Fırsat bekleyenlere fırsat doğdu.', 'Güvenli', 'team+3; ?underdog: team+1'],
      ['Ağır bir tablo, saklamayacağım. Ama mazeretlerin arkasına sığınan takım olmayacağız.', 'Dürüst', 'board+2 team+1 media+2'],
      ['Sağlık ekibimiz gece gündüz çalışıyor. Onları hedef göstermek kimseye fayda getirmez.', 'Koruyucu', 'harmony+2 media+1'],
      ['Fikstür insanlık dışı. Üç günde bir maç oynayan takımda sakatlık olmasın mı?', 'Savunmacı', 'fans+2 board-2 media-1'],
      ['Doktor olsam söylerdim. Ben antrenörüm, eldekiyle en iyisini çıkarırım.', 'Esprili', 'media+3 fans+1']] }] };

// --- Transfer söylentisi (bizim oyuncuya talip var)
P.transferSoylenti = { if: 'rumour', w: 55, qs: [
  { q: ['{talipKulup:ın} {oyuncu} için masaya {ucret} koyduğu konuşuluyor. Satılık mı?', '{oyuncu} hakkındaki transfer haberleri soyunma odasını etkiliyor mu?', '{oyuncu} kulüpte kalacak mı, yoksa yaz geldiğinde vedalaşacak mıyız?'],
    a: [['{oyuncu} satılık değil. Bu cümleyi bir daha kurmak zorunda kalmak istemiyorum.', 'Kararlı', 'pl+6 fans+4 board-2; ?boardLow: board-2'],
      ['Satılık oyuncu yoktur, satılık fiyat vardır. Ama o fiyatı bugüne kadar kimse masaya koymadı.', 'Gerçekçi', 'board+3 pl-3 media+2'],
      ['Haberleri okumuyorum, {oyuncu} da okumuyor. Kafası burada, ayakları burada.', 'Oyuncuyu koruyan', 'pl+4 team+1 media-1'],
      ['Gazeteler kendi transfer dönemini yaşıyor. Biz yaşamıyoruz.', 'Esprili', 'media+2 fans+1'],
      ['Oyuncu gitmek istiyorsa kimse zorla tutmaz. Ama formayı giydiği sürece hakkını verecek.', 'Sert', 'board+2 pl-6 harmony-1 fans-2; ?pLoyal: pl-3']] }] };

// --- Sözleşme krizi
P.sozlesme = { if: 'contractStandoff', w: 50, qs: [
  { q: ['{oyuncu:ın} sözleşmesi bitiyor ve görüşmeler tıkandı. Bonservissiz gidecek mi?', '{oyuncu} tarafı kulübün teklifini yetersiz buluyor. Siz kimden yanasınız?', '{oyuncu:ın} menajeri basına konuştu. Pazarlık kamuoyu önünde mi yapılacak?'],
    a: [['{oyuncu} kalmalı. Yönetimden bu konuda elini taşın altına koymasını bekliyorum.', 'Oyuncuyu koruyan', 'pl+7 board-4 fans+2'],
      ['Kulübün bir maaş yapısı var. Kimse kulüpten büyük değildir.', 'Kurumsal', 'board+4 pl-5 harmony+1; ?pLeader: harmony-2'],
      ['Menajerler konuşur, bizim işimiz top. Masada olan masada kalsın.', 'Kaçamak', 'media-2 board+1'],
      ['İki taraf da biraz büyüklük gösterirse bu iş bir kahve içiminde biter. Ben aracı olmaya hazırım.', 'Diplomatik', 'pl+3 board+2 media+1'],
      ['Sözleşmesi bitene kadar formayı giyecek ve terletecek. Gerisi sezon sonu konusu.', 'Profesyonel', 'board+1 pl-1']] }] };

// --- Yıldız oyuncunun form düşüklüğü
P.yildizFormsuz = { if: 'starSlump', w: 55, qs: [
  { q: ['{oyuncu} son {macSayisi} maçtır gol atamıyor. Yedek kulübesine çekmeyi düşünüyor musunuz?', '{oyuncu} kötü bir dönemden geçiyor. Taraftar sabırsızlanıyor. Ona hâlâ güveniyor musunuz?', 'Sezonun en pahalı oyuncusu {oyuncu} bekleneni veremiyor. Ne yanlış gidiyor?'],
    a: [['Golcüler gol atamadığında sorun sadece golcüde değildir. Ona top gitmiyorsa bu benim sorunum.', 'Oyuncuyu koruyan', 'pl+7 team+1 board-1'],
      ['Herkes gibi o da formayı her hafta yeniden kazanmak zorunda. Kimsenin yeri garanti değil.', 'Talepkâr', 'pl-5 board+2 harmony+1; ?pPro: pl+4; ?pSensitive: pl-3'],
      ['Gol orucu dediğiniz şey bir golle biter. Muhtemelen de aynı maçta ikinci geliyor.', 'Esprili', 'pl+3 media+2'],
      ['Kendisiyle konuştum, nerede eksik olduğunu biliyor. Gerisi aramızda.', 'Kaçamak', 'pl+2 media-1'],
      ['Bu performans bu formaya yetmez. Bunu ona da söyledim, size de söylüyorum.', 'Sert', 'pl-9 fans+3 harmony-2; ?pPro: pl+5']] }] };

// --- Genç oyuncunun yükselişi
P.gencYildiz = { if: 'youngBreak', w: 50, qs: [
  { q: ['{yas} yaşındaki {oyuncu} herkesi büyüledi. Bu kadar erken bu kadar yük doğru mu?', 'Avrupa kulüplerinin gözlemcileri {oyuncu} için tribünde. Onu nasıl koruyacaksınız?', '{oyuncu} için "yüzyılın yeteneği" yazılıyor. Siz ne diyorsunuz?'],
    a: [['Büyük bir yetenek ama daha çocuk. Lütfen onu şimdiden yıldız yapmayın.', 'Koruyucu', 'pl+3 board+2 media-1'],
      ['Bu çocuk yakında bu ülkenin konuştuğu isim olacak. Ben sadece önünü açıyorum.', 'Övgü', 'pl+7 fans+4 media+2; ?pSensitive: pl-2'],
      ['Gözlemciler gelsin, biletlerini biz kesiyoruz. Ama satın almak için çok daha fazlası gerekecek.', 'Esprili', 'fans+3 board+2 media+2'],
      ['Yetenek tek başına hiçbir şey. Antrenmanda dört saat koşmayan bu takımda yaşlanmaz bile.', 'Talepkâr', 'pl-2 board+2 team+1; ?pAmbitious: pl+4']] }] };

// --- Yönetim baskısı / kovulma söylentileri
P.yonetim = { if: 'boardLow', w: 80, qs: [
  { q: ['Başkanın sizinle ilgili bir değerlendirme toplantısı yaptığı iddia ediliyor. Koltuğunuz sallanıyor mu?', 'Yönetimin sabrının tükendiği konuşuluyor. Bu maç sizin için son şans mı?', 'Kulis bilgilerine göre yerinize iki isimle görüşülmüş. Haberiniz var mı?'],
    a: [['Ben görevimin başındayım. Bu takımı ayağa kaldıracağım; buna en çok ben inanıyorum.', 'Kararlı', 'team+2 board+1; ?boardCritical: board-1'],
      ['Başkanımızla her gün konuşuyoruz. Kulisler başka şey yazıyor, gerçekler başka.', 'Diplomatik', 'board+2 media-1 fans-1'],
      ['Teknik direktör bavulunu ilk gün hazırlar. Benimki hep kapının yanında; ama ben gitmeyi değil, kalmayı düşünüyorum.', 'Esprili', 'media+3 team+1'],
      ['Bu soruların cevabını sahadaki doksan dakika verecek.', 'Kısa', 'team+1'],
      ['Bana söz verilen kadroyu verin, sonra hesap sorun. Bu şartlarla mucize beklemek haksızlık.', 'Suçlayıcı', 'board-7 fans+2 team-2 media+2']] },
  { q: ['Taraftarlar dün antrenman tesisinin önünde istifa çağrısı yaptı. Onlara ne cevap verirsiniz?', 'Tribünlerden adınız ıslıklarla anılıyor. Bu sizi incitiyor mu?'],
    a: [['Taraftar haklı. Onları bu duruma düşüren biziz, çıkaracak olan da biz olacağız.', 'Sorumluluk alan', 'fans+5 board+1'],
      ['Islık da sevginin bir türü. Kızmak, umursamaktan iyidir.', 'Anlayışlı', 'fans+3 media+2'],
      ['İstifa etmek kolay yol. Ben zor olanı seçiyorum.', 'Kararlı', 'team+3 board+1 fans-1'],
      ['Tesis önüne gelen iki yüz kişi bütün taraftarı temsil etmiyor.', 'Savunmacı', 'fans-5 board+1 media-1']] }] };

// --- Kupa maçı: alt lig rakibi / dev rakip
P.kupa = { if: 'cup !final', w: 50, qs: [
  { q: ['Alt ligden {rakip} ile oynuyorsunuz. Kupada sürpriz korkusu var mı?', '{kupa} maçında rotasyon yapacak mısınız, yoksa en güçlü kadroyla mı çıkacaksınız?'], if: 'favorite',
    a: [['Kupa maçlarının favorisi olmaz. Saygı göstermeyen ilk yarım saatte evine gider.', 'Saygılı', 'team+2 board+2 rival-1'],
      ['Bazı arkadaşlar dinlenecek, bazı arkadaşlar kendini göstermek için şans bulacak. Ama hedef tur.', 'Planlı', 'board+1 harmony+2 fans-1'],
      ['En güçlü on bir sahada olacak. Bu kulüpte kupaya ikinci takım çıkmaz.', 'İddialı', 'fans+4 team-1 board+1'],
      ['Onlar için hayatlarının maçı, bizim için bir pazartesi işi. Bu farkı kapatmamız gerek.', 'Analitik', 'team+2 media+2']] },
  { q: ['Kimse {rakip} karşısında sizden tur beklemiyor. Kupanın büyüsüne inanıyor musunuz?', 'Kâğıt üzerinde şansınız yok gibi. Bu maça nasıl hazırlandınız?'], if: 'underdog',
    a: [['Kupa dediğin şey zaten küçüklerin büyükleri devirdiği turnuva. Biz de o hikâyeyi yazmaya gidiyoruz.', 'Cesur', 'team+4 fans+3 rival+1 risk+1'],
      ['Kaybedecek bir şeyimiz yok. O yüzden rahat oynayacağız, rahat oynayan da tehlikeli olur.', 'Rahat', 'team+3'],
      ['Gerçekçi olalım: Doksan dakika ayakta kalırsak penaltılarda her şey olur.', 'Gerçekçi', 'board+2 team+1'],
      ['Bütçeleri bizim on katımız. Ama top yuvarlak ve maç doksan dakika, bir de uzatmalar var.', 'Esprili', 'media+3 fans+2']] }] };

// --- Final öncesi
P.final = { if: 'final', w: 110, qs: [
  { q: ['{kupa} finali. Kariyerinizin en önemli maçı mı?', 'Kupaya doksan dakika kaldı. Maçtan önce oyunculara ne söyleyeceksiniz?', 'Final maçları oynanmaz, kazanılır derler. Siz nasıl kazanacaksınız?'],
    a: [['Bu kupayı yıllardır bekleyen taraftarlarımız için kaldırmak istiyoruz. Başka hiçbir şey düşünmüyorum.', 'Tutkulu', 'fans+5 team+3'],
      ['Finaller sinirleri en sağlam olanın maçıdır. Biz sakin kalacağız.', 'Sakin', 'team+2 board+2'],
      ['Kariyerimin en önemli maçı her zaman bir sonraki maçtır. Ama bu biraz daha önemli, kabul.', 'Esprili', 'media+3 team+1'],
      ['Kazanacağız. Bunu söylemek için cesaret gerekmiyor, sadece bu oyuncuları tanımak yetiyor.', 'İddialı', 'team+3 fans+3 rival+3 risk+1']] }] };

// --- Rakip hocanın sözleri
P.rakipHoca = { if: 'rivalTalked', w: 60, qs: [
  { q: ['{rakipHoca} dün sizin takımınız için "sadece uzun top oynuyor" dedi. Cevabınız?', '{rakipHoca}, {kulup:ın} hakem kararlarıyla puan topladığını ima etti. Ne diyorsunuz?', '{rakipHoca} sizin için "ligin en şanslı hocası" ifadesini kullandı. Yorumunuz?'],
    a: [['Meslektaşımın yorumlarına saygı duyarım. Cevabı sahada vereceğiz.', 'Diplomatik', 'board+2 media+1 rival-1'],
      ['Şans bu kadar uzun sürüyorsa belki adını değiştirmek lazım. Biz ona çalışmak diyoruz.', 'Esprili', 'media+4 fans+3 rival+2'],
      ['Benim takımımı ancak benimle oynayan biri anlatabilir. O hocanın önce kendi savunmasına bakmasını öneririm.', 'Kışkırtıcı', 'fans+5 team+2 rival+5 board-2 media+2 risk+2'],
      ['Hocanın ne dediğini duymadım, duymak da istemiyorum. Benim işim kendi takımım.', 'Kısa', 'team+1 media-1']] }] };

// --- Galibiyet serisi
P.seriG = { if: 'winStreak', w: 50, qs: [
  { q: ['Üst üste {seri} galibiyet. Bu serinin sırrı ne?', '{seri} maçtır kazanıyorsunuz. Rehavet tehlikesi kapıda mı?', 'Seriniz {seri} maça çıktı. Artık herkes sizi yenmek için oynayacak. Hazır mısınız?'],
    a: [['Sır yok, ter var. Bu oyuncular sabah herkesten önce gelip akşam herkesten sonra çıkıyor.', 'Gururlu', 'team+4'],
      ['Seriler bir gün biter. Önemli olan bittiği gün nasıl tepki verdiğin.', 'Temkinli', 'board+2 team+1'],
      ['Bu takımın tavanı yok. Ligde herkes bizden çekinmeye başladı, haklılar da.', 'İddialı', 'fans+4 team+2 rival+3 risk+2'],
      ['Batıl inançlarım var, seriyi konuşursam bozulur. Başka soru alalım.', 'Esprili', 'media+3 fans+1']] }] };

// --- Kötü seri
P.seriM = { if: 'badForm', w: 65, qs: [
  { q: ['Son {seri} maçta kazanamadınız. Neyi yanlış yapıyorsunuz?', 'Oyuncular size hâlâ inanıyor mu?', 'Soyunma odasında sert sözler söylendiği konuşuluyor. Doğru mu?'],
    a: [['Sorumluluk bende. Bu durumdan birlikte çıkacağız, ama yükü ilk ben taşıyacağım.', 'Sorumluluk alan', 'team+3 board+2 fans+1'],
      ['Bazı oyuncular formanın hakkını vermiyor. Bu hafta değişiklik göreceksiniz.', 'Eleştirel', 'team-3 harmony-3 board+1 fans+2; ?pLeader: harmony-1'],
      ['Soyunma odasında konuşulanlar orada kalır. Kapıyı dinleyen varsa söylesin, kapıyı değiştirelim.', 'Esprili', 'harmony+1 media+2'],
      ['İyi oynadık, şanssızdık. Topu direkten içeri sokamıyorsak bunun taktikle ilgisi yok.', 'İyimser', 'fans-3 team+1 media-1'],
      ['Oyuncularım bana inanmasa bu koltukta bir dakika oturmam. İnanıyorlar.', 'Kararlı', 'team+2 board+1']] }] };

// --- Transfer dönemi gündemi (bizim hedeflerimiz)
P.transferDonemi = { if: 'window', w: 30, qs: [
  { q: ['Transfer dönemi açıldı. Hangi mevkiye takviye bekliyorsunuz?', '{oyuncu} ile adınız geçiyor. Görüşmeler ne aşamada?', 'Yönetimden transfer sözü aldınız mı?'],
    a: [['İsim vermem. Ama listem hazır ve sportif direktörümüzün masasında.', 'Kaçamak', 'board+1 media-1'],
      ['Bir forvet ve bir stoper, bunu saklamanın anlamı yok. Kadrodaki arkadaşlar da biliyor.', 'Açık sözlü', 'fans+2 team-1 media+2'],
      ['Gelmesini istediğim oyuncular var, ama bu kadroya güvenim tam. Transfer süs değil ihtiyaç olmalı.', 'Dengeli', 'team+2 board+2'],
      ['Başkanımız söz verdi, ben de inanıyorum. Önümüzdeki günlerde sürprizler olabilir.', 'İyimser', 'fans+3 board-2; ?boardLow: board-2']] }] };

// --- Favori olunan maç
P.favori = { if: 'favorite !derby !cup', w: 25, qs: [
  { q: ['{rakip} karşısında net favori sizsiniz. Rehavete kapılma riski var mı?', 'Kâğıt üstünde kolay bir maç. Rotasyon yapacak mısınız?'],
    a: [['Ligde kolay maç yok. Bunu en iyi, kolay dediği maçlarda puan bırakanlar bilir.', 'Saygılı', 'team+2 board+1 rival-1'],
      ['Favoriysek bunu sahada göstermeliyiz. Farklı kazanmak istiyoruz.', 'İddialı', 'fans+3 team+1 rival+2 risk+1'],
      ['Birkaç oyuncuya nefes aldıracağım. Kadronun tamamına güvenim var.', 'Planlı', 'harmony+2 fans-1'],
      ['Ben favori lafını sevmiyorum. Favori dediğiniz takım maçtan önce kazanıyor, ama skor tabelası sonradan yazılıyor.', 'Temkinli', 'board+2 media+1']] }] };

// --- Güçlü rakip karşısında
P.altKalan = { if: 'underdog !derby !cup', w: 30, qs: [
  { q: ['Kâğıt üzerinde {rakip} çok daha güçlü. Sürpriz yapabilir misiniz?', 'Kimse sizden puan beklemiyor. Bu rahatlatıcı mı?'],
    a: [['Futbol kâğıt üzerinde oynansaydı stadyum yerine kırtasiyeye giderdik.', 'Esprili', 'media+3 team+2 fans+1'],
      ['Onları zorlayacağız. Kendi sahamızda kimseye halı sermeyiz.', 'Cesur', 'team+4 rival+1 risk+1; ?away: team-1'],
      ['Gerçekçi olmak lazım; bir puan bile bizim için değerli.', 'Gerçekçi', 'board+2 fans-2 team-1'],
      ['Onlara saygı duyuyoruz ama hayranlık duymuyoruz. Fark bu.', 'Dengeli', 'team+2 board+1']] }] };

// --- Genel (her zaman mümkün, düşük ağırlık)
P.genel = { w: 12, qs: [
  { q: ['{rakip} maçında kadroda sürpriz var mı?', 'Hafta içi antrenmanlarda en çok neye çalıştınız?', '{rakip} son haftalarda nasıl bir takım? Analizlerinizde ne gördünüz?'],
    a: [['Kadroyu maç saatinde göreceksiniz. Rakibe hediye vermeyeyim.', 'Kısa', 'media-1'],
      ['Geçiş oyunlarını çok çalıştık. Top kaybettiğimiz anki beş saniye bu maçın kaderini belirleyecek.', 'Analitik', 'team+1 board+1 media+1'],
      ['Sürpriz olursa sürpriz olmaz ki. Ama evet, bir iki değişiklik var.', 'Esprili', 'media+2'],
      ['Rakibin zaaflarını iyi biliyoruz. {^gun} sahada göreceksiniz.', 'İddialı', 'team+2 rival+1 risk+1']] }] };

// --- MAÇ SONU ---
Q.farkliGalibiyet = { if: 'bigWin', w: 100, qs: [
  { q: ['{skor:lık} farklı bir galibiyet. Bu skoru bekliyor muydunuz?', '{rakip} karşısında gol yağmuru. Takımınızdan en çok neyi beğendiniz?', 'Bu akşam {kulup} adeta şov yaptı. Bu sezonun en iyi performansı mıydı?'],
    a: [['Oyuncularımla gurur duyuyorum. Planı harfiyen uyguladılar, skor da bunun doğal sonucu.', 'Gururlu', 'team+4 fans+2'],
      ['Skor güzel ama oyunda düzeltmemiz gereken çok şey var. İkinci yarıda yediğimiz pozisyonlar beni rahatsız etti.', 'Mükemmeliyetçi', 'board+3 team-1 media+1; ?pSensitive: team-1'],
      ['{rakip:a} saygısızlık yapmak istemem; bugün bizim günümüzdü, başka bir gün onların olabilir.', 'Saygılı', 'board+2 rival-2 media+2'],
      ['Böyle oynarsak bizi kimse durduramaz. Bunu bütün lig not etsin.', 'İddialı', 'fans+4 team+2 rival+3 risk+1'],
      ['Gol sayısını sormayın, saymayı bıraktım. Bir ara skor tabelasına baktım, sonra yine maça döndüm.', 'Esprili', 'media+3 fans+2']] },
  { q: ['Galibiyetin mimarı kim sizce?', 'Bu skordan sonra şampiyonluk iddianızı yükseltiyor musunuz?'],
    a: [['Tek bir isim vermeyeceğim. Kaleciden santrforumuza kadar hepsi mimar.', 'Takımcı', 'team+3 harmony+2'],
      ['Bir maçla ne şampiyon olunur ne küme düşülür. Pazartesi sıfırdan başlıyoruz.', 'Temkinli', 'board+3'],
      ['İddiamız zaten yüksekti. Bu akşam sesimizi biraz daha duyurduk, o kadar.', 'İddialı', 'fans+3 rival+2 team+1'],
      ['Mimar soyunma odasındaki o kahveci amca. Maçtan önce kahveleri çok iyi demledi.', 'Esprili', 'media+3 harmony+1']] }] };

Q.zorGalibiyet = { if: 'win narrow !late !comeback', w: 70, qs: [
  { q: ['Zor bir maçtı, kazanmayı bildiniz. Nasıl değerlendiriyorsunuz?', 'Üç puan geldi ama oyun pek parlak değildi. Memnun musunuz?', 'Son dakikalarda kaleniz baskı altındaydı. Kalbiniz dayandı mı?'],
    a: [['Böyle maçları kazanan takımlar sezon sonunda gülüyor. Güzel oynayıp kaybetmektense çirkin kazanırım.', 'Gerçekçi', 'board+2 team+2'],
      ['Memnun değilim. Bu performansla her hafta kazanamayız, bunu soyunma odasında da söyledim.', 'Talepkâr', 'board+2 team-2 media+1; ?pPro: team+1'],
      ['Karakter galibiyeti. Oyun istediğimiz gibi değilken bile ayakta kaldık.', 'Gururlu', 'team+3 fans+1'],
      ['Kalbim mi? Saat seksen beşten sonra bir doktor arkadaş yanıma oturdu, sağ olsun.', 'Esprili', 'media+3 fans+1']] }] };

Q.geriDonus = { if: 'comeback win', w: 90, qs: [
  { q: ['Geriye düştüğünüz maçı çevirdiniz. Devre arasında soyunma odasında ne konuştunuz?', 'Bu takım geriye düştüğünde bile kafasını eğmiyor. Bu ruhu nasıl kazandırdınız?', '{rakip} öndeyken ne düşündünüz?'],
    a: [['Bağırmadım, çağırmadım. Sadece aynada kendilerine bakmalarını istedim.', 'Sakin', 'team+3 media+2'],
      ['Söylediklerim aramızda kalacak, ama duvarlar biraz titredi diyelim.', 'Esprili', 'media+3 team+1'],
      ['Bu ruh benim değil, oyuncularımın. Ben sadece kapıyı açtım, onlar koştu.', 'Gururlu', 'team+4 harmony+2'],
      ['Geriye düşmemeliydik. Ruh güzel, ama yediğimiz gol hataydı ve onu konuşacağız.', 'Mükemmeliyetçi', 'board+3 team-1']] },
  { q: ['Kenardan yaptığınız değişiklikler maçı değiştirdi. Planlı mıydı?', 'Oyuna sonradan giren oyuncular fark yarattı. Kulübenin gücü mü bu?'],
    a: [['Plan B her zaman cebimizde. Bugün çıkarmak zorunda kaldık, iyi ki de vardı.', 'Analitik', 'board+2 team+1 media+1'],
      ['Kulübede oturan da bu takımın oyuncusu. Bugün bunu herkes gördü.', 'Takımcı', 'team+3 harmony+3'],
      ['Değişiklikler isabetli göründü çünkü oyuncular iyi oynadı. Kötü oynasalar beni yazacaktınız.', 'Esprili', 'media+3'],
      ['Değişikliklerle değil, oyuncuların karakteriyle döndük. Bana pay vermeyin.', 'Mütevazı', 'team+2 media+1']] }] };

Q.sonDakikaGolu = { if: 'late win', w: 85, qs: [
  { q: ['{dakika}. dakikada gelen golle güldünüz. O an ne hissettiniz?', 'Son dakika golüyle gelen bu galibiyetin anlamı ne?', 'Topun ağlara gittiği an kenarda ne yaptınız? Kameralar sizi çok heyecanlı gösterdi.'],
    a: [['Bu takım asla pes etmiyor. Son düdüğe kadar oynayan takımlar böyle ödüllendirilir.', 'Gururlu', 'team+4 fans+2'],
      ['Golü hak ettik, son yirmi dakika tek kaleydi. Şans değil, baskının sonucu.', 'Analitik', 'team+2 board+1 media+1'],
      ['Ne yaptığımı hatırlamıyorum. Kameraları izleyip kendime ceza keseceğim muhtemelen.', 'Esprili', 'media+4 fans+2'],
      ['Sevinç güzel ama maçı bu kadar sona bırakmamalıydık. Bunu çalışacağız.', 'Mükemmeliyetçi', 'board+3 team-1'],
      ['Rakip tribünlere baktım. Biraz sessizdiler galiba.', 'Kışkırtıcı', 'fans+4 rival+4 board-2 risk+1']] }] };

Q.sonDakikaYenilen = { if: 'late !win', w: 80, qs: [
  { q: ['{dakika}. dakikada yediğiniz golle puan kaybettiniz. Konsantrasyon mu bitti?', 'Kazandığınız maçı son dakikada verdiniz. Soyunma odasında hava nasıl?', 'Son dakika golleri bu sezon sizin için bir alışkanlık hâline geldi. Neden?'],
    a: [['Son dakikalarda oyunu yönetemedik. Bu benim sorumluluğum, değişikliklerim de dahil.', 'Sorumluluk alan', 'team+3 board+1 fans+1'],
      ['Futbol bazen acımasız. Oyuncularımı suçlamıyorum; doksan dakika boyunca her şeyi verdiler.', 'Oyuncuyu koruyan', 'team+3 board-1'],
      ['Doksan dakikalık maçı seksen sekiz dakika oynarsan bu olur. Kabul edilemez.', 'Sert', 'board+2 team-3 fans+2 harmony-1'],
      ['O pozisyondan önce bir faul vardı. Hakem gördü mü bilmiyorum, ben gördüm.', 'Hakeme yüklenen', 'fans+3 team+1 board-2 media-1 fine25'],
      ['Alışkanlık dediğiniz şeyi kırmak için yeni bir alışkanlık lazım. Doksan dakika konsantrasyon.', 'Analitik', 'board+2 media+1']] }] };

Q.rakipBeraberlik = { if: 'draw derby|titleRace|top3', w: 70, qs: [
  { q: ['{rakip} ile berabere kaldınız. Bu bir puan zirve yarışında ne ifade ediyor?', 'Doğrudan rakibinizle 1 puan. Kazanılmış bir puan mı, kaybedilmiş iki puan mı?', 'Beraberlik sizi mi daha çok üzdü, onları mı?'],
    a: [['Rakibimizi geride tuttuk, bu bizim için yeterli. Yarış uzun.', 'Gerçekçi', 'board+2 team+1'],
      ['İki puan kaybettik. Bu maçı kazanmamız gerekiyordu ve bunu saklamayacağım.', 'Hırslı', 'fans+2 board+1 team-1'],
      ['Onları daha çok üzdü diye düşünüyorum. Biz buraya kaybetmemek için gelmedik ama onlar kazanmak zorundaydı.', 'Kışkırtıcı', 'fans+3 rival+3 media+1 risk+1'],
      ['Puan tablosuna maçtan önce de bakmadım, şimdi de bakmayacağım. Bir sonraki maç.', 'Kısa', 'team+1 media-1']] }] };

Q.beraberlik = { if: 'draw !derby !titleRace', w: 50, qs: [
  { q: ['Berabere biten bir maç. Kazanmak için yeterince risk aldınız mı?', 'Bir puanla dönüyorsunuz. Memnun musunuz?', '{skor} biten maçta ne eksikti?'],
    a: [['Bu sahadan bir puan çıkarmak kötü değil. Takım dengesini korudu.', 'Gerçekçi', 'team+1 board+1; ?home: fans-2'],
      ['Kazanmamız gereken bir maçtı. Memnun değilim, oyuncular da değil.', 'Hırslı', 'board+2 team-1 fans+1'],
      ['Son vuruşta eksiktik. Pozisyon üretiyoruz ama kalecinin yüzüne vuruyoruz.', 'Analitik', 'board+1 media+1'],
      ['Bugün kaleci olsam ben de onu yapardım. Rakip kaleciyi tebrik ediyorum, gecesiydi.', 'Sportmen', 'media+3 rival-1']] }] };

Q.agirYenilgi = { if: 'bigLoss', w: 100, qs: [
  { q: ['{skor:lık} ağır bir yenilgi. Taraftarlardan özür dileyecek misiniz?', 'Bu skoru nasıl açıklarsınız? Takım sahada yok gibiydi.', 'Bu mağlubiyetten sonra koltuğunuz tartışılacak. Ne diyeceksiniz?'],
    a: [['Sorumluluk tamamen bende. Taraftarımızdan özür dilerim; bu formayı bu hâlde göstermemeliydik.', 'Sorumluluk alan', 'fans+4 team+2 board-1'],
      ['Bazı oyuncular bugün sahada değildi. Gereken konuşmayı yapacağım, kapalı kapılar ardında.', 'Eleştirel', 'team-4 harmony-3 board+2 fans+2'],
      ['Bir maç kötü oynadık. Bu takım iki hafta önce lideri yendi, unutmayalım.', 'Savunmacı', 'team+2 fans-3 media-2'],
      ['Böyle akşamlarda söylenecek her söz bahane olur. Susmayı tercih ediyorum, cevabı pazar vereceğiz.', 'Kısa', 'board+1 media-1'],
      ['Kimse bu akşam esprimi beklemesin. Ben de beklemiyorum.', 'Ciddi', 'board+2 fans+1']] },
  { q: ['Oyunculara maçtan sonra ne söylediniz?', 'Bu mağlubiyetten hangi dersleri çıkaracaksınız?'],
    a: [['Söyleyeceklerimi yarın söyleyeceğim. Sıcağı sıcağına konuşunca insan haksızlık yapar.', 'Sakin', 'harmony+2 team+1'],
      ['Herkesin önünde söyleyemeyeceğim kadar şey söyledim.', 'Sert', 'fans+2 team-2 board+1'],
      ['Ders çok, vakit az. Perşembe maçımız var; dersleri o maçta göstermeliyiz.', 'Odaklı', 'board+2 team+1'],
      ['En büyük ders bende: Bu maça yanlış planla çıktım.', 'Sorumluluk alan', 'team+3 board-2 media+2']] }] };

Q.zayifaYenilgi = { if: 'loss favorite !bigLoss', w: 80, qs: [
  { q: ['{rakip} karşısında favoriydiniz ama kaybettiniz. Bu bir sürpriz mi, alarm mı?', 'Kâğıt üzerinde çok daha güçlüydünüz. Ne ters gitti?', 'Bu maçı hafife mi aldınız?'],
    a: [['Alarm. Bu maçı kaybedemezdik. Herkes kendine bakacak, ben de dahil.', 'Sorumluluk alan', 'team+2 board+1 fans+2'],
      ['Rakibi tebrik ediyorum. Futbolda kâğıt üzerindeki güç sahaya kendiliğinden çıkmıyor.', 'Sportmen', 'media+3 board+1 fans-2'],
      ['Hafife alan oyuncu varsa onunla bu hafta yüz yüze konuşacağım.', 'Sert', 'team-3 harmony-2 fans+2 board+1'],
      ['Üç pozisyon bulduk, üçünü de kaçırdık. Onlar bir buldu, attı. Futbol bu.', 'Savunmacı', 'fans-2 team+1']] }] };

Q.yenilgi = { if: 'loss !bigLoss !favorite', w: 45, qs: [
  { q: ['Yenilginin nedeni sizce neydi?', '{rakip} karşısında puan kaybı. Ne eksikti?', 'Maç öncesi planınız tuttu mu?'],
    a: [['Topu kaybettiğimiz anlarda çok açık verdik. Bunu düzeltmezsek bu tablo tekrar eder.', 'Analitik', 'board+2 media+1'],
      ['Rakip bugün daha iyiydi, kabul etmek lazım. Biz de buradan öğreneceğiz.', 'Dürüst', 'media+2 fans-1'],
      ['Planım tutmadı. Bunu oyunculara yüklemeyeceğim.', 'Sorumluluk alan', 'team+3 board-1'],
      ['Bugünkü mücadeleden memnunum, skordan değil. Bu takım doğru yolda.', 'İyimser', 'team+2 fans-2; ?badForm: board-2']] }] };

Q.galibiyet = { if: 'win !bigWin !late !comeback !narrow', w: 40, qs: [
  { q: ['Üç puanı aldınız. Maçı nasıl değerlendiriyorsunuz?', 'Kontrollü bir galibiyet. Takım istediğiniz seviyede mi?'],
    a: [['Planladığımız gibi bir maç oldu. Oyuncularımı kutluyorum.', 'Gururlu', 'team+3'],
      ['İyi ama yeterli değil. Bu takımın daha fazlasını verebileceğini biliyorum.', 'Talepkâr', 'board+2 team-1'],
      ['Seyirciye teşekkür ederim, bugün on ikinci adam gerçekten sahadaydı.', 'Taraftar dostu', 'fans+4'],
      ['Gol yemeden kazanmak her zaman güzel. Savunmadaki arkadaşları ayrıca tebrik ediyorum.', 'Analitik', 'team+2 board+1']] }] };

Q.derbiGalibiyet = { if: 'derby win', w: 110, qs: [
  { q: ['Derbiyi kazandınız. Bu galibiyeti kime armağan ediyorsunuz?', '{derbi} sizin! Şehirde bu gece kimse uyumayacak gibi. Ne hissediyorsunuz?', 'Derbi galibiyeti sezonun dönüm noktası olur mu?'],
    a: [['Bu galibiyet, bir hafta boyunca iş yerinde, okulda bu maçın baskısını çeken taraftarlarımızın.', 'Tutkulu', 'fans+6 team+2'],
      ['Derbi bitti. Kutlayalım ama yarın sabah önümüzdeki maça bakıyoruz.', 'Profesyonel', 'board+3 team+1'],
      ['{rakip} bugün bizim seviyemizde değildi. Bunu söylemek için cesaret gerekmiyor, skora bakın.', 'Kışkırtıcı', 'fans+5 rival+5 board-2 media+1 risk+2'],
      ['Bu gece şehirde kimse uyumayacak. Ben de uyumayacağım, ama sebebi başka: Pazartesi antrenman var.', 'Esprili', 'media+3 fans+2'],
      ['Rakibimizi tebrik ederim, zor bir maçtı. Derbinin kazananı futbol oldu.', 'Sportmen', 'media+3 board+2 fans-2 rival-2']] }] };

Q.derbiYenilgi = { if: 'derby loss', w: 110, qs: [
  { q: ['Derbiyi kaybettiniz. Taraftarın tepkisi sert. Ne söyleyeceksiniz?', '{derbi} kaybedildi. Bu yenilginin faturası kime kesilecek?', 'Taraftar derbide mücadele görmediğini söylüyor. Katılıyor musunuz?'],
    a: [['Taraftarımızın acısını paylaşıyoruz. Rövanşta bu hesabı soracağız; bunu söz olarak söylüyorum.', 'Söz veren', 'fans+4 team+2 rival+2 risk+1'],
      ['Rakip daha iyiydi, kabul etmek lazım. Mazeretim yok.', 'Dürüst', 'media+2 board+1 fans-2'],
      ['Faturayı bana kesin. Oyuncularımı bu gece kimse hedef göstermesin.', 'Oyuncuyu koruyan', 'team+4 fans+1 board-1'],
      ['Mücadele yoktu diyen maçı izlememiştir. Ama derbide mücadele yetmez, kazanmak gerekir.', 'Savunmacı', 'team+1 fans-2'],
      ['Bugünkü yönetimle bu maçı kazanmak kolay değildi. Kararları bir kez daha izleyin derim.', 'Hakeme yüklenen', 'fans+3 board-3 media-2 fine40']] }] };

Q.derbiBeraberlik = { if: 'derby draw', w: 100, qs: [
  { q: ['{derbi} beraberlikle bitti. Kazanan yok mu?', 'Derbiden bir puanla ayrıldınız. Memnun musunuz?'],
    a: [['Derbide puan almak her zaman değerlidir, özellikle bu atmosferde.', 'Gerçekçi', 'team+1 board+1; ?home: fans-2'],
      ['Kazanmak için geldik, iki puan kaybettik. Taraftarımız bunu biliyor, biz de biliyoruz.', 'Hırslı', 'fans+2 board+1'],
      ['Kazanan yok ama kaybeden de biz değiliz. Onlar evlerinde bize üstünlük kuramadılar.', 'Kışkırtıcı', 'fans+3 rival+3 risk+1'],
      ['İki takım da birbirini çok iyi tanıyordu. Satranç maçı gibiydi, iki tarafın da şahı ayakta kaldı.', 'Analitik', 'media+3']] }] };

Q.kupaSurpriz = { if: 'cup win underdog', w: 100, qs: [
  { q: ['Kupanın sürprizini yaptınız! {rakip:ı} elediniz. Bunu nasıl başardınız?', 'Kimse sizden bu turu beklemiyordu. Bu gece kulüp tarihine geçti mi?'],
    a: [['İnandık. Bu kadar basit. Soyunma odasında bu turu geçeceğimize inanmayan tek kişi yoktu.', 'Gururlu', 'team+4 fans+4'],
      ['Şansımız da vardı, bunu saklamayacağım. Ama şans hazırlıklı olanın kapısını çalar.', 'Mütevazı', 'media+3 board+2'],
      ['Kura çekimini merakla bekliyoruz. Kim gelirse gelsin, artık kimseden korkumuz yok.', 'İddialı', 'fans+3 team+2 risk+1'],
      ['Bu gece tarihe geçtik ama tarih kitabının bir sonraki sayfasını yazmak istiyoruz.', 'Duygusal', 'fans+4 team+2']] }] };

Q.kupaElendi = { if: 'cup loss favorite', w: 100, qs: [
  { q: ['Alt ligden {rakip} sizi kupadan eledi. Bu bir utanç mı?', 'Kupaya erken veda. Rotasyon hatası mıydı?', 'Bu elenmenin faturası ağır olacak. Ne söyleyeceksiniz?'],
    a: [['Utanç kelimesini kullanmayacağım ama kabul edilemez bir sonuç. Sorumlusu benim.', 'Sorumluluk alan', 'fans+3 team+2 board-1'],
      ['Rotasyon doğru karardı, ama sahaya çıkanlar fırsatı değerlendiremedi.', 'Eleştirel', 'board+1 team-4 harmony-3'],
      ['{rakip:ı} tebrik ederim; tek başına bir sezon kadar çalışmış gibi oynadılar.', 'Sportmen', 'media+3 fans-3 board-1'],
      ['Lige odaklanmak için belki iyi oldu, diyecek değilim. Ama hedefimiz artık tek.', 'Gerçekçi', 'board+1 fans-2']] }] };

Q.hakemTartisma = { if: 'refBad', w: 85, qs: [
  { q: ['Maçta tartışmalı kararlar vardı. Hakem yönetimini nasıl değerlendiriyorsunuz?', 'Verilmeyen penaltı pozisyonunu nasıl gördünüz?', 'VAR odası o pozisyonda neden devreye girmedi sizce?'],
    a: [['Hakemi konuşmam. Önce kendi hatalarımıza bakmalıyız.', 'Profesyonel', 'board+3 media+1 fans-1'],
      ['Bazı kararlar tartışılır ama sonucu belirlemedi. Bunu söylemek de dürüstlük.', 'Dengeli', 'media+2 board+1'],
      ['Bugün sahada iki farklı kural uygulandı. Bunu ekran başındaki herkes gördü, VAR odası hariç.', 'Hakeme yüklenen', 'fans+5 team+2 board-3 media-1 fine45'],
      ['VAR odasının bugün çay molası uzun sürmüş olmalı.', 'Esprili', 'fans+4 media+2 board-1 fine20'],
      ['Bu ligde bazı takımlar on iki kişi oynuyor. Bunu artık herkes yüksek sesle söylemeli.', 'Kışkırtıcı', 'fans+6 board-6 media-3 rival+2 fine70']] },
  { q: ['Hakeme yönelik açıklamalarınız disiplin kuruluna gidebilir. Söylediklerinizin arkasında mısınız?', 'Federasyona resmî başvuru yapacak mısınız?'],
    a: [['Her kelimenin arkasındayım. Ceza gelirse ödenir, gerçek değişmez.', 'Sert', 'fans+4 board-3 fine50'],
      ['Duygusal bir anımdı. Hakemlerimizin işi zor; bunu da söylemem gerek.', 'Geri adım', 'board+2 fans-3 media+2'],
      ['Başvuru kulübümüzün işi. Ben futbol konuşmayı tercih ederim.', 'Kaçamak', 'board+1 media-1'],
      ['Resmî başvuruyu yaptık. Kayıtların açıklanmasını istiyoruz, saklayacak bir şey yoksa.', 'Kurumsal', 'fans+3 board+1 media+1 fine15']] }] };

Q.kirmiziKart = { if: 'redUs', w: 75, qs: [
  { q: ['{oyuncu} kırmızı kart gördü ve takımı on kişi bıraktı. Kart doğru muydu?', '{oyuncu:ın} kırmızısı maçı mı kopardı?', '{oyuncu} için disiplin cezası verecek misiniz?'],
    a: [['Kart doğruydu. Bunu kendisiyle konuşacağım; takımı yarı yolda bıraktı.', 'Disiplinli', 'pl-5 board+3 harmony+1'],
      ['Hakem çok sert karar verdi, sarı yeterdi. Oyuncumun arkasındayım.', 'Oyuncuyu koruyan', 'pl+6 fans+2 board-1 fine20'],
      ['Tecrübesiz bir hareketti. O yaşta hepimiz yaptık, ders alacak.', 'Anlayışlı', 'pl+3 media+1; ?pVet: pl-3'],
      ['Ceza iç meselemizdir, burada konuşmam. Ama on kişi kaldıktan sonraki mücadeleyi kutluyorum.', 'Takımcı', 'team+3 media-1']] }] };

Q.rakipKirmizi = { if: 'redThem', w: 40, qs: [
  { q: ['Rakibin on kişi kalması maçı nasıl etkiledi?', 'Rakip bir kişi eksikken skoru neden daha fazla zorlamadınız?'],
    a: [['On kişiye karşı oynamak sanıldığı kadar kolay değil; bloklar daralıyor, sabır gerekiyor.', 'Analitik', 'board+1 media+1'],
      ['Haklısınız, sayısal üstünlüğü değerlendiremedik. Bunu konuşacağız.', 'Dürüst', 'board+2 team-1'],
      ['Kart bizim maçımızı değiştirmedi. Biz zaten oyunun kontrolündeydik.', 'İddialı', 'fans+2 rival+2'],
      ['Kartın doğru olup olmadığını onlar tartışsın, bana sormayın.', 'Kısa', 'rival+1']] }] };

Q.mactaSakatlik = { if: 'injuryInMatch', w: 55, qs: [
  { q: ['{oyuncu} sakatlanarak oyundan çıktı. Durumu ciddi mi?', '{oyuncu:ın} sakatlığı yüzünüzü düşürdü gibi. İlk bilgiler ne?'],
    a: [['Yarın tetkikler yapılacak. Spekülasyon yapmak istemiyorum, en iyisini umuyorum.', 'Sakin', 'board+1 pl+2'],
      ['Görünüşü iyi değil. Takım için ağır bir kayıp olabilir, saklamayacağım.', 'Dürüst', 'media+2 team-1'],
      ['{oyuncu} savaşçı biridir, kısa sürede döner. Hepimiz onunla beraberiz.', 'Oyuncuyu koruyan', 'pl+5 team+2'],
      ['O pozisyonda hakemin oyunu durdurması gerekiyordu. Bu tür müdahaleler korunmalı.', 'Hakeme yüklenen', 'fans+2 board-1 fine15']] }] };

Q.gencParladi = { if: 'youngShine', w: 60, qs: [
  { q: ['{oyuncu} genç yaşına rağmen sahanın en iyisiydi. Onu nasıl değerlendirirsiniz?', 'Bu akşam bir yıldız mı doğdu?', '{oyuncu:ın} performansı için ne söylersiniz? Milli takım kapıyı çalıyor mu?'],
    a: [['Büyük bir yetenek ama onu şımartmayalım. Yarın da antrenmanda ilk o koşacak.', 'Koruyucu', 'pl+3 board+2'],
      ['Bugün bir yıldızın doğuşunu izlediniz. Bu çocuğun adını not edin.', 'Övgü', 'pl+7 fans+3 media+2; ?pSensitive: pl-2'],
      ['Milli takım hocası buradaydı diye duydum. Ben söyleyeceğimi söyledim, karar onun.', 'Esprili', 'pl+4 media+2'],
      ['Tek maçla değerlendirme yapmam. Bu performansı on maç sürdürürse konuşuruz.', 'Talepkâr', 'pl-2 board+2; ?pAmbitious: pl+3']] }] };

Q.yildizKotu = { if: 'starSlump', w: 45, qs: [
  { q: ['{oyuncu} bir kez daha etkisizdi. Ona sabrınız ne kadar sürecek?', 'Taraftar {oyuncu:ı} ıslıkladı. Bu tepkiyi nasıl karşılıyorsunuz?'],
    a: [['Islıkladıkları oyuncu bu kulübe kupa kazandıracak. Sabretsinler, ben ediyorum.', 'Oyuncuyu koruyan', 'pl+7 fans-2'],
      ['Islık oyuncuya değil, performansa. {oyuncu} da bunu biliyor ve daha iyisini yapacak.', 'Dengeli', 'pl+1 fans+1 media+1'],
      ['Sabrım sınırsız değil. Bu hafta antrenmanda kim daha iyiyse o oynayacak.', 'Talepkâr', 'pl-6 board+2 harmony+1; ?pPro: pl+3'],
      ['Kendi oyuncumuzu ıslıklamak rakibe gol hediye etmek gibi. Taraftarımızdan bunu beklemem.', 'Sert', 'fans-4 pl+5 team+1']] }] };

Q.yonetimSonrasi = { if: 'loss boardLow', w: 65, qs: [
  { q: ['Bu yenilgiden sonra yönetimin sizinle yollarını ayırmasından endişeleniyor musunuz?', 'Başkan maçın ortasında tribünü terk etti. Bunu nasıl yorumluyorsunuz?'],
    a: [['Ben işimi yapıyorum. Karar yönetimin; saygı duyarım ama vazgeçmem.', 'Kararlı', 'team+2 board+1'],
      ['Başkanımız belki bir telefon görüşmesi için çıkmıştır. Ben öyle görmek istiyorum.', 'Esprili', 'media+3 board-1'],
      ['Böyle akşamlarda kendim bile kendimden memnun değilim; yönetimi anlıyorum.', 'Sorumluluk alan', 'board+3 fans+1 team-1'],
      ['Benden önce gelen dört hoca da aynı soruyu dinledi. Sorun sadece kulübede değil.', 'Suçlayıcı', 'board-6 fans+2 media+2 team-1']] }] };

Q.sampiyonluk = { if: 'champion', w: 150, qs: [
  { q: ['Şampiyonsunuz! İlk ne söylemek istersiniz?', 'Bu şampiyonluğu kime armağan ediyorsunuz?', 'Şampiyonluk kupasını kaldırırken aklınızdan ne geçti?'],
    a: [['Bu kupa, deplasmanlarda yağmur çamur demeden yanımızda olan taraftarlarımızın.', 'Tutkulu', 'fans+8 team+3'],
      ['Oyuncularıma teşekkür ederim. Bir yıl boyunca bana katlandılar, bu da bir başarı.', 'Esprili', 'team+4 media+4'],
      ['Ailemi düşündüm. Bu işin en ağır yükünü onlar taşıdı.', 'Duygusal', 'media+3 fans+3'],
      ['Bugün kutlayacağız, yarın daha büyüğünü planlayacağız. Bu takım burada durmayacak.', 'İddialı', 'board+4 fans+4 rival+2']] }] };

Q.kumeDustu = { if: 'relegated', w: 150, qs: [
  { q: ['{kulup} küme düştü. Taraftarlara ne söyleyeceksiniz?', 'Bu düşüşün sorumlusu kim?'],
    a: [['Özür dilerim. Bu formayı taşıyanlar olarak hepimiz başarısız olduk, en başta ben.', 'Sorumluluk alan', 'fans+5 board+1 team+1'],
      ['Bu kulüp daha önce de düştü ve daha güçlü döndü. Bir yıl sonra burada olacağız.', 'Söz veren', 'fans+4 board+2'],
      ['Sorumlular belli. Yaz döneminde verilen sözler tutulmadı.', 'Suçlayıcı', 'board-8 fans+2 media+2'],
      ['Bugün söz söylenecek gün değil. Sadece taraftarımızın yanında durmak istiyorum.', 'Duygusal', 'fans+3 media+1']] }] };

Q.deplasman = { if: 'win away !derby', w: 35, qs: [
  { q: ['Deplasmanda değerli bir galibiyet. Bu atmosferde ne yaptınız?', '{stat} kolay bir deplasman değil. Galibiyetin anahtarı neydi?', 'Ev sahibi tribünleri ilk yarım saatte susturdunuz. Planlı mıydı?'],
    a: [['İlk on beş dakika sakin kalmak istedik. Tribün susunca oyun da bize geldi.', 'Analitik', 'team+2 board+1 media+1'],
      ['Karakter. Bu takımda karakter var, deplasmanda daha çok görünüyor.', 'Gururlu', 'team+3'],
      ['Bizim taraftarımız deplasman tribününde bir avuçtu ama sesleri statı doldurdu. Bu galibiyet onların.', 'Taraftar dostu', 'fans+4 team+1'],
      ['Ev sahibi tribünler bizi ıslıkladıkça oyuncularım daha çok koştu. Teşekkür ederiz.', 'Kışkırtıcı', 'fans+3 rival+3 media+1 risk+1'],
      ['Üç puan güzel ama ikinci yarıda topu çok kolay verdik. Bunu çalışacağız.', 'Mükemmeliyetçi', 'board+2 team-1']] }] };

Q.seriBitti = { if: 'streakEnded', w: 60, qs: [
  { q: ['{seri} maçlık yenilmezlik seriniz bugün sona erdi. Ne hissediyorsunuz?', 'Seri bitti. Bu yenilgi takımın moralini bozar mı?'],
    a: [['Seriler bir gün biter. Önemli olan, yeni bir seriye pazar günü başlamak.', 'Sakin', 'team+3 board+1'],
      ['Bu seriye kafayı taktık ve bugün bunun bedelini ödedik. Artık rakam saymayacağız.', 'Dürüst', 'media+2 board+1'],
      ['Seriyi bitiren takımı tebrik ediyorum. Ama bu takımın karakteri bir yenilgiyle değişmez.', 'Sportmen', 'team+2 media+2'],
      ['Seri değil, maç kaybettik. Kimse dramatize etmesin.', 'Kısa', 'team+1 media-1']] }] };

Q.taraftar = { if: 'fansLow|fansHigh', w: 30, qs: [
  { q: ['Tribünler bugün takımı nasıl karşıladı, siz nasıl hissettiniz?', 'Taraftarın tepkisi hakkında ne söylersiniz?'], if: 'fansLow',
    a: [['Tepkiyi anlıyorum. Bu formayı seven insanlar hak ettiklerini alamıyor.', 'Anlayışlı', 'fans+4 board+1'],
      ['Islıklar oyuncularımı etkiledi. Desteğe ihtiyacımız var, sonra hesabı sorsunlar.', 'Çağrı', 'fans+1 team+2; ?loss: fans-2'],
      ['Islık çalanlar da bizim taraftarımız. Onları tekrar ayağa kaldıracağız.', 'Sorumluluk alan', 'fans+3 team+1'],
      ['Ben futbolculara bakıyorum, tribüne değil.', 'Kısa', 'fans-3 team+1']] },
  { q: ['Statta bugün inanılmaz bir atmosfer vardı. Taraftara mesajınız?', 'Tribünler ayaktaydı. Bu desteğin sahaya etkisi ne oldu?'], if: 'fansHigh',
    a: [['Bu atmosferde rakip bile ayaklarının titrediğini hissetti. Teşekkür ederiz.', 'Taraftar dostu', 'fans+5'],
      ['On ikinci adam dedikleri bu. Golün yarısı onların.', 'Duygusal', 'fans+4 team+1'],
      ['Desteklerini deplasmanda da bekliyoruz. Takım onlarla bambaşka.', 'Çağrı', 'fans+2 team+1'],
      ['Seyirci için oynamıyoruz, seyirciyle oynuyoruz. Bu farkı bugün gördünüz.', 'Gururlu', 'fans+3 media+2']] }] };

Q.genel = { w: 14, qs: [
  { q: ['Önümüzdeki maç için kadroda değişiklik olacak mı?', 'Bu sonuçtan sonra hafta nasıl geçecek?', 'Takımın kondisyonu bir sonraki maç için yeterli mi?'],
    a: [['Yarın herkesi kontrolden geçirip karar vereceğiz.', 'Planlı', 'board+1'],
      ['Moral yüksek. Bu enerjiyle devam edeceğiz.', 'Pozitif', 'team+2; ?loss: team-2 fans-1'],
      ['Videoları izleyip hataları tek tek konuşacağız. Kimse kaçamaz, ben de.', 'Analitik', 'board+2 team-1'],
      ['Kondisyon tamam, kafalar da tamam olursa sorun yok.', 'Esprili', 'media+2']] }] };

// ---------------------------------------------------------------------
// 5.2 SOYUNMA ODASI KONUŞMALARI
// seçenek: o(anahtar, buton etiketi, [söylenen cümle varyantları], ton, taban etki, kişilik etkileri, ek)
//  kişilik kodları: L lider · Y genç (≤21) · S hassas (baskıya dayanıksız) · P profesyonel · H sinirli · V tecrübeli (≥31) · A hırslı · X yıldız
//  ek: { r: ek rastgelelik, perf: +1 (iyi oynayanı ödüllendirir, kötü oynayana ters teper) / -1 (tersi), e: takım etkisi, m: maç ipucu }
//  m ipuçları (oyun isterse uygular): agg sertlik/kart riski, focus dikkat, press önde baskı, calm sakinlik, tempo
// ---------------------------------------------------------------------
function o(k, n, t, tone, b, aff, x) { return Object.assign({ k, n, t: Array.isArray(t) ? t : [t], tone, b, aff: aff || '' }, x || {}); }
D.locker = { pre: {}, ht: {}, ft: {} };
const LP = D.locker.pre, LH = D.locker.ht, LF = D.locker.ft;

LP.normal = [
  o('plan', 'Plan belli, uygulayın', ['Plan belli beyler. Antrenmanda ne yaptıysak sahada onu yapacağız. Fazlası değil, eksiği değil.', 'Hafta boyunca çalıştığımızı uygulayın. Kafanızda soru işareti kalmasın; bir şey sormak isteyen şimdi sorsun.'], 'sakin', 3, 'P+2 V+1 Y+1 H-1', { m: { focus: 1 } }),
  o('expect', 'Bugün galibiyet istiyorum', ['Açık konuşayım: Bugün bu sahadan üç puansız çıkmak yok. Herkes ne demek istediğimi anladı.', 'Bu maç kazanılacak. Tartışmaya açık değil.'], 'talepkâr', 2, 'A+3 L+2 X+2 S-5 Y-2', { e: 'board+1' }),
  o('enjoy', 'Baskı yok, keyfini çıkarın', ['Baskı yok. Bu oyunu çocukken neden sevdiysek, bugün onun için oynayın.', 'Keyif alın. Topla oynamayı seven adamlar burada; korkuyla oynayan adam burada yok.'], 'rahat', 2, 'Y+3 S+4 A-2 P-1', { m: { calm: 1 } }),
  o('fans', 'Taraftar için savaşın', ['Tribünlere bakın. O insanlar bu bileti maaşlarının yarısıyla aldı. Bugün onlar için oynuyoruz.', 'Bu forma bir şehrin umudu. Sahaya çıktığınızda bunu omzunuzda hissedin.'], 'tutkulu', 3, 'H+3 L+1 V+1 S-2 P-1', { m: { agg: 1 } }),
  o('respect', 'Rakibe saygı, korkuya yer yok', ['Rakibe saygı duyuyoruz ama kimseye boyun eğmiyoruz. Topu isteyin, ikili mücadeleden kaçmayın.', 'Saygı başka, korku başka. Bugün korku bizim soyunma odamıza girmeyecek.'], 'dengeli', 3, 'S+1 Y+1 L+1'),
  o('details', 'Detayları hatırlat', ['Duran toplarda adamını bırakan yok. Geçişte ilk pas ileri. Bu iki şeyi yaparsak maç bizim.', 'Üç kural: ikinci topa ilk biz, rakip kanattan ortaya girmeyecek, top kaybında üç saniye pres. Bu kadar.'], 'analitik', 2, 'P+3 V+2 H-2 Y-1', { m: { focus: 2 } }),
  o('trust', 'Size güveniyorum', ['Bu odadaki herkese güveniyorum. Kim sahada kim kulübede olursa olsun, bugün hepiniz bu takımsınız.', 'Size güvenmesem bu formayı vermezdim. Şimdi bu güveni bana geri ödeme vakti.'], 'destekleyici', 3, 'S+3 Y+2 X-1 A-1'),
  o('silent', 'Kısa kes: "Hadi."', ['(Saatine bakar, sadece kafasını sallar) Hadi.', 'Söyleyecek bir şey yok. Hazırsınız. Hadi.'], 'kısa', 1, 'V+3 P+2 L+2 Y-2 S-2', { r: 2 }),
  o('revenge', 'İlk maçın hesabını sorun', ['İlk yarıda onların sahasında olanları unutan var mı? Ben unutmadım.', 'Geçen maç tribünleri sizi alkışlayarak uğurlamıştı. Onlar da unutmadı, biz de unutmadık.'], 'hırslı', 2, 'A+2 H+3 L+1 S-2 P-1', { if: 'lostFirstLeg', m: { agg: 1 } }),
  o('dare', 'Kimse bize şans vermiyor', ['Dışarıda herkes bizim kaybedeceğimizi yazıyor. Gidin ve o yazıları yırtın.', 'Bahis sitelerine bakın, bizi kaç veriyorlar biliyor musunuz? İyi. Kazanınca keyfi daha büyük olacak.'], 'meydan okuyan', 2, 'A+3 H+2 Y+1 S-1', { if: 'underdog' })
];

LP.derby = [
  o('city', 'Bu şehir bizim', ['Doksan dakika sonra bu şehrin hangi renge boyanacağını siz belirleyeceksiniz.', 'Bu maç bir yıl konuşulacak. Kimse bu odadan çıkıp bir yıl boyunca başı önde dolaşmak istemiyor.'], 'tutkulu', 4, 'H+3 L+2 V+1 S-3 Y-1', { m: { agg: 1 } }),
  o('cool', 'Derbiyi kafayla kazanın', ['Derbilerde ilk kaybeden, sinirini kaybedendir. Kartla oynamayın, provokasyona gelmeyin.', 'Onlar bizi kızdırmak için her şeyi yapacak. Gülümseyin ve topu oynayın.'], 'sakin', 3, 'P+2 V+2 H-2 S+2', { m: { calm: 2, agg: -1 } }),
  o('history', 'Tarihi hatırlat', ['Bu kulübün kurucuları bu maça çıkarken formanın altına ne giyiyordu, biliyor musunuz? Yüreklerini.', 'Bu derbide oynamış efsaneler var. Bugün onların yanında bir yer isteyen var mı?'], 'duygusal', 3, 'V+3 L+2 Y+1 P-1', {}),
  o('noRef', 'Hakemi unutun', ['Hakem ne verirse versin, tepki yok. Hakemle uğraşan rakibe gol hediye eder.', 'Bugün hakem bir karar verecek ve hepimiz kızacağız. Kızın, ama içinizden.'], 'disiplinli', 2, 'P+2 H-1 S+1', { m: { agg: -1 } }),
  o('freedom', 'Baskıyı onlara bırakın', ['Baskı onların omuzlarında, onların sahasında, onların tribününde. Biz özgürüz.', 'Herkes onları favori görüyor. Bırakın görsünler. Biz oyunumuzu oynayacağız.'], 'rahat', 3, 'S+3 Y+2 A-1', { if: 'underdog|away' }),
  o('noExcuse', 'Kaybetmek yok', ['Bu maçın bir tek sonucu var. Diğer sonuçları bu odadan çıkarken kapının önüne bırakın.', 'Bu formayı giyen biri bu maçı kaybetmeyi kabul etmez. Etmeyecek.'], 'talepkâr', 2, 'A+3 L+2 X+1 S-5 Y-3', { m: { agg: 1 } }),
  o('together', 'Kenetlenin', ['Bir kişi düşerse iki kişi kaldırır. Bugün bireysel hikâye yok, takım var.', 'Yan yana durun. Bu atmosferde birbirinize söyleyecek tek kelime var: Benimlesin.'], 'birlik', 3, 'L+2 Y+2 S+2 X-1', { e: 'harmony+1' }),
  o('fear', 'Onları korkutun', ['İlk ikili mücadelede tribünler bizim kim olduğumuzu anlasın.', 'İlk beş dakika onların ceza sahasında yaşayacağız. Onlara nefes aldırmayın.'], 'agresif', 2, 'H+4 A+2 P-1 S-2', { m: { press: 2, agg: 2 }, r: 2 })
];

LP.big = [ // favori olunan maç / zayıf rakip
  o('noComplacency', 'Rehavete yer yok', ['Bu takım geçen hafta liderden puan aldı. Kim bu maçı kolay görüyorsa şimdi söylesin, kulübede yer var.', 'Kâğıt üstünde kazandık. Ama kâğıt sahaya çıkmıyor, siz çıkıyorsunuz.'], 'uyarıcı', 3, 'P+2 V+2 L+1 A-1', { m: { focus: 1 } }),
  o('dominate', 'Oyunu dayatın', ['Topu alın, bırakmayın. Bu maçta topa sahip olan biziz, gerisi detay.', 'İlk on beş dakikada işi bitirmek istiyorum. Önde basın, hata yaptırın.'], 'iddialı', 3, 'A+2 X+2 H+1 S-1', { m: { press: 1, tempo: 1 } }),
  o('goals', 'Gol farkı da önemli', ['Averaj sezon sonunda konuşur. Bir gol atınca durmak yok.', 'Bugün sadece kazanmak değil, ikna etmek istiyorum.'], 'talepkâr', 2, 'A+3 X+2 S-3 V-1', {}),
  o('patience', 'Sabırlı olun', ['Kapanacaklar. Sabırsız olursak kontraya yakalanırız. Sabır, sabır, sabır.', 'Gol gelecek. Gelene kadar şekil bozmak yok.'], 'sakin', 3, 'P+2 V+2 S+2 H-2', { m: { calm: 1 } }),
  o('showcase', 'Kendinizi gösterin', ['Bugün oynayanlar, önümüzdeki büyük maçta forma için başvuru yapıyor. Unutmayın.', 'Kadro kararları pazartesi verilecek ve bu maçın videosu masamda olacak.'], 'rekabetçi', 2, 'A+3 Y+2 V-1 X-2', {}),
  o('respectSmall', 'Rakibe saygı', ['Onlar için bu maç sezonun maçı. Ayağımıza gelen her topa iki kişi gelecek. Hazır olun.', 'Küçük rakip yoktur, küçümseyen takım vardır.'], 'saygılı', 3, 'P+1 V+1 Y+1', {})
];

LP.underdog = [
  o('nothingToLose', 'Kaybedecek bir şeyimiz yok', ['Kaybedecek hiçbir şeyimiz yok. Herkes bizi yenik sayıyor; bu bizim en büyük silahımız.', 'Rahat olun. Bu akşam tek baskı altındaki takım onlar.'], 'rahat', 4, 'S+4 Y+3 A-1', { m: { calm: 1 } }),
  o('compact', 'Blok hâlinde kalın', ['Aramızdaki mesafe on metreyi geçmeyecek. Biri basarsa herkes basar, biri düşerse herkes düşer.', 'Disiplin bugün yeteneğin önüne geçecek. Kimse kendi bölgesini terk etmesin.'], 'taktik', 3, 'P+3 V+2 H-1 X-2', { m: { focus: 2 } }),
  o('giantKiller', 'Dev avına çıkıyoruz', ['Bu gece biri tarih yazacak. Neden biz olmayalım?', 'Bütün dev avcılıkları bir soyunma odasında başladı. Bugün bu oda o oda olsun.'], 'tutkulu', 3, 'Y+3 A+3 H+2 S-1', { r: 2 }),
  o('dontFear', 'İsimlerden korkmayın', ['Karşınızdakilerin formasında yazan isimler sizi korkutmasın. Onların da iki bacağı var.', 'Onları televizyonda izlediniz. Bugün sizi izleyecekler.'], 'cesaret', 3, 'Y+3 S+2 A+2 V-1', {}),
  o('realistic', 'Gerçekçi olun, sabırlı olun', ['Topa bizden çok sahip olacaklar, bunu kabul edin. Ama her topun bir sonu var; o sonda biz olacağız.', 'Bir puan bile bugün büyük iş. Ama fırsat gelirse saldırmaktan korkmayın.'], 'gerçekçi', 2, 'P+2 V+2 A-2', {}),
  o('pride', 'Formayı onurlandırın', ['Sonuç ne olursa olsun, sahadan çıkarken başınız dik olsun. Bunu hak etmek sizin elinizde.', 'Ben kazanın demiyorum, ben utandırmayın diyorum. Gerisi gelir.'], 'gurur', 3, 'V+2 L+2 S+2 A-1', {})
];

LP.final = [
  o('legacy', 'Tarih yazın', ['Doksan dakika sonra bazılarınızın adı bu kulübün müzesinde yazacak. Hangi isimler olacağını siz seçiyorsunuz.', 'Torunlarınıza anlatacağınız gece bu gece.'], 'duygusal', 4, 'V+3 L+2 Y+1 S-2', {}),
  o('normal', 'Sıradan bir maç gibi oynayın', ['Bu da bir maç. Aynı saha, aynı top, aynı kurallar. Farkı yaratan sadece kafamızdaki şey.', 'Finali final yapan sizin kafanız. Kafanızı sakin tutun.'], 'sakin', 3, 'S+4 Y+2 P+1 A-1', { m: { calm: 2 } }),
  o('hunger', 'Bu kupayı istiyorum', ['Bu kupayı istiyorum. Siz istiyorsanız gidip alın.', 'Madalyayı ikinci gelen de alır. Biz kupa için buradayız.'], 'hırslı', 3, 'A+4 X+2 L+1 S-3', {}),
  o('family', 'Aileleri hatırlat', ['Tribünde aileleriniz var. Onlar bu ana kadar sizin için ne fedakârlıklar yaptı, bugün onları gururlandırın.', 'Bu sabah çocuğum bana "Kazanacak mısınız baba?" diye sordu. Ona ne cevap vereceğim?'], 'duygusal', 3, 'V+2 S+1 H+1 P-1', {}),
  o('details', 'Planı son kez özetle', ['Duran toplar, ilk yirmi dakika, sabır. Bu finali bu üç şey belirleyecek.', 'Penaltıya kalırsa listem hazır. Ama ben penaltıya bırakmak istemiyorum.'], 'analitik', 2, 'P+3 V+1 H-2', { m: { focus: 2 } }),
  o('enjoyFinal', 'Bu anın tadını çıkarın', ['Pek çok futbolcu kariyerinde bir final bile oynamaz. Siz buradasınız. Bu anın tadını çıkarın.', 'Gülümseyin. Bu gece futbolun en güzel gecesi.'], 'rahat', 3, 'Y+3 S+3 A-1', {})
];

LP.sixPointer = [
  o('survival', 'Bu maç ligde kalma maçı', ['Bu maçı kazanırsak nefes alırız. Kaybedersek nefesimiz kesilir. Bu kadar açık.', 'Bugün üç puan değil, altı puan oynuyoruz.'], 'ciddi', 3, 'P+2 V+2 L+2 S-4 Y-2', {}),
  o('jobs', 'Hepimizin işi bu maçta', ['Bu kulübün çalışanları, mutfaktaki ablalar, malzemeciler... Hepsinin geleceği bu maçta. Bunu bilerek çıkın.', 'Bu odadaki herkesin önümüzdeki sezonu bugün yazılıyor.'], 'ağır', 2, 'V+3 L+2 P+1 S-4 Y-2', { r: 2 }),
  o('belief', 'Bu kadro bu ligin kadrosu', ['Bu kadro bu ligde kalacak kalitede. Bunu sahada gösterme vakti.', 'Puan tablosu yalan söylüyor. Bugün gerçeği gösterin.'], 'inanç', 4, 'S+2 Y+2 A+1', {}),
  o('fight', 'Her topa son top gibi', ['Bugün güzel futbol aramıyorum. Her ikili mücadeleyi kazanın, her topa ilk siz gidin.', 'Çirkin oynayın, ama kazanın.'], 'mücadeleci', 3, 'H+3 V+1 L+1 X-1 P-1', { m: { agg: 2 } }),
  o('calmSurvival', 'Panik yok', ['İlk golü yesek bile panik yok. Doksan dakika uzun bir süre.', 'Bu maçı panik kaybettirir, sakinlik kazandırır.'], 'sakin', 3, 'S+3 P+2 H-1', { m: { calm: 2 } })
];

// --- DEVRE ARASI ---
LH.leadBig = [
  o('keepGoing', 'Aynen devam', ['Mükemmel bir ilk yarı. Hiçbir şeyi değiştirmeyin, aynı ciddiyetle devam.', 'Böyle oynamaya devam edin. Skoru değil, oyunu düşünün.'], 'övgü', 4, 'S+2 Y+2 P+1', { perf: 1 }),
  o('noRelax', 'Maç bitmedi', ['Skor tabelası sizi kandırmasın. Bu ligde üç golü on dakikada yiyen takımlar gördüm.', 'Rahatlayan ilk oyuncuyu oyundan alırım. Ciddiyim.'], 'uyarıcı', 3, 'P+2 V+2 L+1 S-2 Y-1', { m: { focus: 2 } }),
  o('more', 'Daha fazla gol istiyorum', ['Averaj, beyler. Ayağınızı gazdan çekmeyin.', 'Onlara nefes aldırmayın. Bu maçı bugün bitirin ki bir daha kimse bize bu sahada kafa tutmasın.'], 'talepkâr', 2, 'A+3 X+2 H+1 V-2', { m: { press: 1, tempo: 1 } }),
  o('rest', 'Enerjinizi koruyun', ['Topu dolaştırın, yorulmayın. Perşembe maçı var, kimse gereksiz koşmasın.', 'Oyunu uyutun. Ritmi biz belirleyelim.'], 'akıllı', 3, 'V+3 P+2 A-2 H-1', { m: { tempo: -1, calm: 1 } }),
  o('enjoy', 'Keyfini çıkarın', ['Bu ilk yarıyı hak ettiniz. Tribünleri duyuyor musunuz? Keyfini çıkarın ama işi bırakmadan.', 'Gülümseyin, bu akşam sizin akşamınız.'], 'rahat', 2, 'Y+3 S+2 P-2', {}),
  o('respect', 'Rakibi küçük düşürmeyin', ['Topuk pası, gösteri yok. Rakibi küçük düşüren sonra sahada bacağını kaybeder.', 'Saygıyla bitireceğiz bu maçı. Şov yapan oyuncu kulübede devam eder.'], 'disiplinli', 2, 'P+2 V+2 Y-1 X-2', { m: { agg: -1 } }),
  o('individual', 'Değişiklik sinyali ver', ['Birkaç kişiye dinlenme vereceğim. Girenler, bu fırsatı değerlendirin.', 'Kulübedekiler ısınsın. Herkes şans bulacak.'], 'planlı', 2, 'Y+2 A+1 X-2', { e: 'harmony+1' }),
  o('critical', 'Skora rağmen eleştir', ['Skor güzel, oyun değil. Son yirmi dakikada üç pozisyon verdik. Bu kabul edilemez.', 'Skor tabelasına bakıp mutlu olan varsa, ben değilim. Savunma arkası delik deşik.'], 'mükemmeliyetçi', 0, 'P+4 V+2 S-4 Y-3 H-2', { perf: -1, r: 2 })
];

LH.leadNarrow = [
  o('calm', 'Sakin olun, kontrol bizde', ['Oyun bizim kontrolümüzde. Paniğe gerek yok, aynı disiplinle devam.', 'Önde olan biziz. Acele etmesi gereken onlar.'], 'sakin', 4, 'S+3 P+2 Y+1', { m: { calm: 1 } }),
  o('second', 'İkinci golü bulun', ['Tek gol yetmez. İkinciyi atan maçı bitirir. Önde basmaya devam.', 'Fark bir golken her an her şey olabilir. İkinciyi istiyorum.'], 'talepkâr', 3, 'A+3 X+2 H+1 S-2', { m: { press: 1 } }),
  o('protect', 'Skoru koruyun', ['Savunma hattı on metre geri. Aralıkları kapatın, kontraya çıkın.', 'Bu golü koruyacağız. Herkes topun gerisine.'], 'temkinli', 2, 'V+2 P+1 A-2 X-2', { m: { tempo: -1 } }),
  o('demand', 'Daha fazlasını istiyorum', ['Öndeyiz ama oynamıyoruz. İkinci yarıda farklı bir takım görmek istiyorum.', 'Bu skor bizi kandırmasın. Tek isabetli şutumuz gol oldu, gerisi yok.'], 'sert', 1, 'P+3 L+2 A+2 S-4 H-2', { perf: -1, r: 2 }),
  o('praise', 'İyi gidiyorsunuz', ['İyi gidiyorsunuz. Planı uyguluyorsunuz, devam.', 'Tam istediğim gibi. Biraz daha cesaret, o kadar.'], 'övgü', 3, 'S+2 Y+2 P-1', { perf: 1 }),
  o('setpieces', 'Duran toplara dikkat', ['Onların tek silahı duran toplar. Faul yok, korner yok. Uzak direği kimse bırakmasın.', 'Gereksiz faul yapan kendini kenarda bulur.'], 'analitik', 3, 'P+3 V+2 H-2', { m: { agg: -1, focus: 1 } }),
  o('crowd', 'Taraftarı yanınıza alın', ['İkinci yarıda tribün size güç verecek. İlk beş dakika baskı, onları da oyuna katalım.', 'Bu stadyumu ayağa kaldırın, gerisini onlar halleder.'], 'tutkulu', 2, 'H+2 Y+2 P-1', { if: 'home', m: { press: 1 } }),
  o('silence', 'Ev sahibini susturun', ['Bu stadı susturmak bizim elimizde. Topu tutun, onları sinirlendirin.', 'Tribün sabırsızlanıyor. Sabır bizden yana, sıkılan onlar olacak.'], 'soğukkanlı', 3, 'V+2 P+2 S-1', { if: 'away', m: { tempo: -1 } })
];

LH.level = [
  o('believe', 'Bu maçı alırız', ['Oyun bizim lehimize dönüyor. Biraz daha cesaret, bu maçı alırız.', 'Onları yordum. İkinci yarı bizim yarımız.'], 'inanç', 3, 'S+2 Y+2 A+1', {}),
  o('demand', 'Daha fazlasını istiyorum', ['Bu tempo yetmez. Daha fazla koşu, daha fazla risk istiyorum.', 'Berabere kalmak için gelmedik. İkinci yarıda kazanmak için oynayacağız.'], 'talepkâr', 2, 'A+3 L+2 X+1 S-3', { m: { press: 1, tempo: 1 } }),
  o('tactic', 'Taktik düzeltme yap', ['Kanatlarda iki kişi kalıyoruz. Bek bindiğinde orta saha kapatacak. Basit.', 'Oyunu daraltıyorlar. Topu daha hızlı çevirin, kanatlar açılacak.'], 'analitik', 3, 'P+3 V+2 H-1 Y-1', { m: { focus: 1 } }),
  o('calm', 'Sabırlı olun', ['Sabırlı olun. Gol gelecek, oyunu bozmayın.', 'Acele eden kaybeder. Bizim planımız işliyor, sadece biraz daha zaman.'], 'sakin', 2, 'S+3 P+1 A-2 H-1', { m: { calm: 1 } }),
  o('angry', 'Bu ne isteksizlik?', ['Bu isteksizlik ne? Bu forma için oynamayan varsa söylesin, şimdi değiştireyim.', 'Topun peşinden yürüyen oyuncu istemiyorum. Ya koşarsınız ya çıkarsınız.'], 'sert', 0, 'P+3 H-3 S-5 Y-3 V+1', { perf: -1, r: 3, m: { agg: 1 } }),
  o('individual', 'Liderlere görev ver', ['Kaptan, sahada sesini duymak istiyorum. Tecrübeliler, gençleri toplayın.', 'Bu maçı sahadaki liderler kazanacak. Hanginiz öne çıkacak?'], 'sorumluluk', 2, 'L+4 V+3 Y-1 S-1', { e: 'harmony+1' }),
  o('crowd', 'Tribünleri arkanıza alın', ['Tribünü ateşleyin. İlk beş dakika fırtına gibi.', 'Bu stad sizi itmeye hazır, onlara bir sebep verin.'], 'tutkulu', 2, 'H+3 Y+2 P-1', { if: 'home', m: { press: 2 } }),
  o('point', 'Bir puan kötü değil', ['Burada bir puan kötü değil. Riske girmeyin, fırsat gelirse değerlendirin.', 'Dengeyi bozmayın. Bu sahada beraberlik de bir sonuç.'], 'temkinli', 1, 'V+2 P+1 A-3 X-2', { if: 'underdog|away', m: { tempo: -1 } })
];

LH.trailNarrow = [
  o('believe', 'Çevirebiliriz', ['Bir gol nedir ki? Bu takım bunu daha önce çevirdi. Size inanıyorum.', 'Hâlâ kırk beş dakika var. Kırk beş dakikada iki gol atan takımlar gördüm, biz de onlardan biriyiz.'], 'inanç', 4, 'S+3 Y+3 A+1', {}),
  o('demand', 'Daha fazlasını istiyorum', ['Bu performans yetmez. İkinci yarıda kim daha çok isterse o kazanacak, ve ben bizim istememizi istiyorum.', 'Daha agresif, daha hızlı, daha cesur. Hemen şimdi.'], 'talepkâr', 3, 'A+3 L+2 X+1 S-3 Y-1', { m: { press: 1, tempo: 1 } }),
  o('tactic', 'Plan değişiyor', ['Plan değişiyor: Bekler yükseliyor, orta sahada bir kişi daha. Riski alıyoruz.', 'Onların sol tarafı açık. Bütün atakları oradan yapacağız.'], 'analitik', 3, 'P+3 V+2 Y+1 H-1', { m: { focus: 1, press: 1 } }),
  o('calm', 'Panik yok', ['Panik yok. Bir golle geride olmak bir şey ifade etmez. Oyunumuzu oynamaya devam.', 'Sakin kalın. İlk golü bulursak maç bizim lehimize döner.'], 'sakin', 3, 'S+4 P+1 A-1 H-1', { m: { calm: 2 } }),
  o('angry', 'Bu ilk yarı utanç vericiydi', ['Bu ilk yarı utanç vericiydi. Kendinize gelin!', 'Bu formayı böyle taşıyamazsınız. İkinci yarıda kendinizi göstermezseniz kendimi göstereceğim.'], 'sert', 1, 'P+3 H-3 S-6 Y-3 L+1 V+1', { perf: -1, r: 3, m: { agg: 1 } }),
  o('responsibility', 'Hata bende, çözümü sizde', ['İlk yarının planı benim hatamdı. Düzelttim. Şimdi sıra sizde.', 'Bu golü ben yedirdim, yanlış diziliş. Şimdi doğrusunu sahada gösterin.'], 'sorumluluk alan', 3, 'S+3 Y+2 L+1 A+1', { e: 'harmony+2' }),
  o('pride', 'Gururunuzu hatırlayın', ['Biz bu sahaya yenilmek için gelmedik. Gururunuzu soyunma odasında bırakmayın.', 'Bu forma kolay vazgeçen adamlara göre değil.'], 'gurur', 3, 'V+2 L+2 H+2 S-1', {}),
  o('silence', 'Sessizce izle, sonra tek cümle', ['(Uzun bir sessizlik) ... Onlar bu maçı kazandığını sanıyor. Gidin, yanıldıklarını gösterin.', '(Beyaz tahtaya tek bir ok çizer) Bu yönde. Hepsi bu.'], 'etkileyici', 2, 'V+3 L+3 P+1 Y-1', { r: 3 })
];

LH.trailBig = [
  o('pride', 'Gururunuz için oynayın', ['Skor kötü, kabul. Ama ikinci yarıda gururunuz için oynayacaksınız. O tribünlere borcunuz var.', 'Bu maçı belki kaybettik, ama onurumuzu kaybetmeyeceğiz.'], 'gurur', 3, 'V+2 L+2 S+1 H+1', {}),
  o('miracle', 'Mucize mümkün', ['Futbol tarihi üç farkı geri alan takımlarla dolu. Bir gol at, sonra bak ne oluyor.', 'İlk golü on dakikada bulursak bu stat sallanır. Ben inanıyorum, siz de inanın.'], 'inanç', 2, 'Y+3 S+2 V-2 P-1', { r: 3, m: { press: 2, tempo: 1 } }),
  o('angry', 'Utanç verici', ['Bu ne? Bu takım bu mu? Kimse bana bakmıyor, çünkü bakacak yüzünüz yok.', 'Kırk beş dakikada her şeyi unuttunuz. Hepinize ayıp.'], 'sert', -1, 'P+3 H-4 S-7 Y-4 L+1', { perf: -1, r: 4, m: { agg: 1 } }),
  o('damage', 'Zararı sınırla', ['Bu maçı kurtarmak zor ama averajı kurtarabiliriz. Daha fazla gol yemek yok.', 'Akıllı oynayın. Önce dengeyi bulun, sonra fırsatı kollayın.'], 'gerçekçi', 2, 'V+3 P+2 A-2 H-1', { m: { tempo: -1, calm: 1 } }),
  o('responsibility', 'Hepsi benim hatam', ['Bu skorun sorumlusu benim, yanlış plan. Ama ikinci yarı yeni bir maç. Benim için oynayın.', 'Size yanlış bir maç hazırladım. Özür dilerim. Şimdi bunu birlikte düzeltelim.'], 'sorumluluk alan', 3, 'S+3 Y+2 L+2 P+1', { e: 'harmony+2' }),
  o('changes', 'Değişiklik tehdidi', ['Üç değişiklik hakkım var ve kullanmaktan çekinmeyeceğim. Kim istemiyorsa şimdi söylesin.', 'Isınan arkadaşlar istekli. Sahadakilerin de istekli olduğunu göstermesi lazım.'], 'tehditkâr', 1, 'A+2 Y+1 P+1 X-3 V-2', { perf: -1, r: 2 }),
  o('quiet', 'Sessiz kal', ['(Hiçbir şey söylemez, kapıyı açar ve oyuncuların çıkmasını bekler.)', '(Bardağı masaya bırakır) Ne söylersem boş. İkinci yarıda konuşun.'], 'soğuk', 0, 'V+2 P+2 L+1 S-3 Y-3', { r: 4 })
];

LH.down10 = [
  o('reorganize', 'Yeni plan: 4-4-1', ['On kişiyiz ama on bir kişi gibi koşacağız. Dörtlü iki hat, öndeki tek kişi pres yapmasın, beklesin.', 'Plan basit: Kompakt kal, kontraya çık. Bir kişi eksiğiz, akıl eksiği yok.'], 'analitik', 3, 'P+3 V+2 Y-1', { m: { focus: 2, tempo: -1 } }),
  o('fight', 'Bir kişinin yerine hepiniz koşun', ['Bir arkadaşımız gitti, onun da yerine koşacaksınız. Her biriniz yüzde on fazla.', 'On kişi kaldığımızda daha tehlikeliyiz. Çünkü kaybedecek bir şeyimiz kalmadı.'], 'mücadeleci', 4, 'L+2 H+2 V+1 S-1', { m: { agg: 1 } }),
  o('blame', 'Kartı gören oyuncuyu eleştir', ['O kart takımı yaktı. Kimse bir daha bu sorumsuzluğu yapmayacak.', 'Bu takımda sinirine hâkim olamayan oynayamaz. Bunu hepiniz biliyorsunuz.'], 'sert', 0, 'P+2 V+1 H-3 S-3 Y-2', { e: 'harmony-2', r: 2 }),
  o('refFight', 'Hakemi suçla', ['O kart yanlıştı, herkes gördü. Ama hakemi biz yenemeyiz, maçı yenebiliriz.', 'Hakem bize karşı. Tamam. O zaman iki kat daha iyi olacağız.'], 'öfkeli', 3, 'H+3 Y+1 P-2', { m: { agg: 2 }, r: 2 }),
  o('calm', 'Sakin, sabırlı, akıllı', ['Panik yapmayın. Top ayağınızdayken yavaşlayın, nefes alın. Saat bizim düşmanımız değil.', 'On kişi kaldık diye her topa koşmayın. Akıllı koşun.'], 'sakin', 3, 'S+3 V+2 P+1 A-1', { m: { calm: 2 } }),
  o('hold', 'Skoru tutun', ['Bu sonucu tutarsak bu gece büyük bir iş yaparız.', 'Kalan kırk beş dakika kale önü bizim evimiz.'], 'temkinli', 2, 'V+2 P+2 A-2', { if: 'win|draw', m: { tempo: -1 } })
];

LH.opp10 = [
  o('patience', 'Sabırla yayın', ['Bir kişi fazlayız. Topu çevirin, sahayı genişletin. Boşluk mutlaka açılacak.', 'Acele etmeyin. On kişilik takımın en büyük düşmanı zaman ve yorgunluk.'], 'analitik', 3, 'P+3 V+2 H-1', { m: { tempo: -1, focus: 1 } }),
  o('kill', 'Maçı öldürün', ['Bu maç şimdi bitecek. On dakika içinde gol istiyorum.', 'Yaralı rakibe nefes aldırmayın. Basın, basın, basın.'], 'iddialı', 3, 'A+3 X+2 H+2 S-1', { m: { press: 2, tempo: 1 } }),
  o('noComplacency', 'Rehavet yok', ['On kişilik takımlar daha çok koşar. Bunu unutan kaybeder.', 'Rakibin eksik olması bizi kazandırmaz. Biz kazanacağız.'], 'uyarıcı', 3, 'P+2 V+2 L+1', { m: { focus: 1 } }),
  o('noProvocation', 'Provokasyona gelmeyin', ['Şimdi sizi kışkırtacaklar, yere düşecekler. Kimse kafasını kaybetmesin.', 'Ortalığı karıştırmak isteyecekler. Bize on bir kişi lazım, onlara değil.'], 'disiplinli', 2, 'P+2 V+1 H-1', { m: { agg: -2 } }),
  o('wings', 'Kanatları kullanın', ['Kanatlar boş kalacak. Bekler sürekli bindirsin, ortaları ceza sahasına doldurun.', 'Bir kişi eksik olan takım sahanın her yerini kapatamaz. Genişliği kullanın.'], 'taktik', 3, 'P+2 Y+1 A+1', { m: { press: 1 } }),
  o('praise', 'Sizin baskınız kazandırdı', ['O kart sizin baskınızın sonucuydu. Aynısını yapmaya devam edin.', 'Onları köşeye sıkıştırdınız. Şimdi işi bitirin.'], 'övgü', 3, 'S+2 Y+2 P-1', { perf: 1 })
];

// --- MAÇ SONU ---
LF.bigWin = [
  o('proud', 'Gurur duyuyorum', ['Gurur duyuyorum. Bu akşam hepinizi tek tek tebrik ediyorum.', 'Bu oyunu oynayan bir takımın hocası olmak ayrıcalık.'], 'övgü', 5, 'S+2 Y+2 P+1', { perf: 1 }),
  o('feet', 'Ayaklar yere bassın', ['Bu akşam kutlayın, yarın unutun. Pazar günü sıfırdan başlıyoruz.', 'Gazeteler yarın sizi göklere çıkaracak. Okumayın.'], 'temkinli', 3, 'P+2 V+2 Y-1 X-1', {}),
  o('celebrate', 'Bu akşam sizin', ['Bu akşam sizin! Yarın antrenman yok, ailelerinizle olun.', 'Müziği açın! Bunu hak ettiniz.'], 'coşkulu', 5, 'Y+3 S+2 P-1', { e: 'harmony+2' }),
  o('critique', 'Skor güzel ama...', ['Skor güzel, ama yediğimiz o gol beni rahatsız ediyor. Mükemmelliğe yakındık, yakın olmak yetmez.', 'Dört attık ama bir dakikalık gevşeklik bize gol yedirdi. Bunu konuşacağız.'], 'mükemmeliyetçi', 1, 'P+4 V+1 S-3 Y-3 H-1', { perf: -1 }),
  o('individual', 'Tek tek isim ver', ['Bugün herkes iyiydi ama bazılarınız muhteşemdi. Sizi biliyorsunuz.', 'Kaleciden forvete herkes görevini yaptı. Bunu tek tek söyleyeceğim.'], 'övgü', 4, 'X+2 Y+2 A+1 V-1', { perf: 1 }),
  o('fans', 'Taraftara gidin', ['Çıkın, tribünleri selamlayın. Bu akşam onlar da kazandı.', 'Tribünler bu akşamı yıllarca hatırlayacak. Onlara teşekkür edin.'], 'taraftar dostu', 4, 'Y+2 L+1 V+1', { e: 'fans+2' }),
  o('nextGoal', 'Hedef büyüyor', ['Bu takım daha büyük şeyler için doğdu. Bu skor sadece başlangıç.', 'Böyle oynamaya devam ederseniz sezon sonunda kimse bize yetişemez.'], 'iddialı', 3, 'A+3 X+2 Y+1 P-1', {})
];

LF.win = [
  o('proud', 'Tebrikler, hak ettiniz', ['Tebrikler. Kolay değildi ama hak ettiniz.', 'Üç puan bizim. Herkes sorumluluğunu aldı.'], 'övgü', 4, 'S+2 Y+2', { perf: 1 }),
  o('ok', 'İyi ama daha iyisi var', ['Kazandık, ama bu performans her hafta yetmez. Yarın videolara bakacağız.', 'Üç puan güzel, oyun ortalama. İkisini birleştireceğiz.'], 'dengeli', 2, 'P+3 V+1 S-1 Y-1', {}),
  o('character', 'Karakter galibiyeti', ['Bugün iyi oynamadık ama kazandık. Bu karakterdir ve karakter şampiyonluk getirir.', 'Kötü günde kazanmak büyük takım işidir.'], 'gururlu', 4, 'V+2 L+2 P+1', {}),
  o('rest', 'Dinlenin', ['Yarın izin. Kafanızı boşaltın, perşembe yeniden başlıyoruz.', 'İyi uyuyun, iyi beslenin. Önümüzdeki hafta ağır.'], 'rahat', 3, 'V+2 S+1 A-1', { rest: true }),
  o('focusNext', 'Sıradaki maça bakın', ['Bu maç bitti, kapattık. Şimdi sıradaki maç.', 'Kutlama beş dakika sürer. Sonra sıradaki maç.'], 'odak', 2, 'P+3 V+2 Y-1', {}),
  o('defence', 'Savunmayı tebrik et', ['Arkadaki dört kişi ve kaleci bugün işi bitirdi. Ayrıca tebrikler.', 'Gol yemeden kazanmak, bu akşamın asıl hikâyesi.'], 'övgü', 3, 'P+1 V+1 X-1', { if: 'cleanSheet' })
];

LF.lateWin = [
  o('neverGiveUp', 'Asla pes etmeyen takım', ['İşte bu takım! Son düdüğe kadar inandınız, ödülünü aldınız.', 'Bunu hiçbir antrenman öğretmez. Bu sizin içinizden geldi.'], 'coşkulu', 5, 'S+2 Y+2 L+1', { e: 'harmony+2' }),
  o('shouldntBeLate', 'Bu kadar geç bırakmayalım', ['Harika bir son, ama bu maçı bu kadar sona bırakmamalıydık.', 'Kalbim dayanmadı. Bir dahaki sefere işi altmışıncı dakikada bitirin.'], 'dengeli', 2, 'P+3 V+1 Y-2 S-1', {}),
  o('hero', 'Golü atanı öv', ['Bu akşamın kahramanı belli, ama o golü hazırlayan pası, o pası hazırlayan mücadeleyi unutmayın.', 'Golü atan arkadaşımızı tebrik ederim. Ama hepiniz bu golün içindesiniz.'], 'övgü', 4, 'X+2 Y+2 A+1', { perf: 1 }),
  o('bench', 'Kulübeyi öv', ['Oyuna sonradan girenler bugün farkı yarattı. Kulübede oturan da bu takımın oyuncusu.', 'Değişikliklerin hakkını verdiniz. Sizin sayenizde bu üç puan.'], 'takımcı', 4, 'Y+2 A+2 X-1', { e: 'harmony+2' }),
  o('calmCeleb', 'Sevin ama ölçülü', ['Sevinin ama rakibe saygıyı unutmayın. Tribünlere gidin, sonra içeri.', 'Bu sevinci kimse elinizden alamaz. Ama sahada kalsın.'], 'olgun', 3, 'P+2 V+2 H-1', {})
];

LF.comeback = [
  o('character', 'Bu takımın karakteri', ['Geriye düştük, kafamızı eğmedik. Bu takımın karakteri bu.', 'Bu geri dönüşü yıllarca konuşacağız. Hepinizle gurur duyuyorum.'], 'gururlu', 5, 'S+2 Y+2 L+2', { e: 'harmony+2' }),
  o('firstHalf', 'İlk yarıyı unutmayın', ['Geri döndük ama o ilk yarıyı unutmayın. Böyle başlarsak her hafta geri dönemeyiz.', 'Güzel bir son, kötü bir başlangıç. İkisini de hatırlayacağız.'], 'mükemmeliyetçi', 2, 'P+3 V+2 S-2 Y-2', { perf: -1 }),
  o('belief', 'İnanmak yetiyor', ['Devre arasında size inanın demiştim. İnandınız, oldu.', 'Bu soyunma odasından inanarak çıkan takım kaybetmez.'], 'inanç', 4, 'S+3 Y+3 A+1', {}),
  o('leaders', 'Liderlere teşekkür', ['Sahada sesini duyuran arkadaşlarıma ayrıca teşekkür ediyorum. Bu dönüşü onlar başlattı.', 'Zor anda topu isteyen adamlar bu takımın gerçek yüzü.'], 'övgü', 3, 'L+3 V+2 Y-1', {}),
  o('celebrate', 'Kutlayın, hak ettiniz', ['Müzik açık, kapılar kapalı. Bu akşam sizin!', 'Bu galibiyetin tadını çıkarın, nadir gelen şeylerdendir.'], 'coşkulu', 4, 'Y+3 H+1 P-1', {})
];

LF.drawGood = [
  o('valuable', 'Değerli bir puan', ['Bu sahadan bir puan çıkarmak değerli. Tebrikler.', 'Kimse bize burada puan vermiyordu. Aldık.'], 'gerçekçi', 4, 'S+2 V+1 A-2', {}),
  o('couldWin', 'Kazanabilirdik', ['Bir puan iyi, ama son yarım saatte kazanabilirdik. Bunu da görün.', 'Bu maçı alabilirdik. Bir dahakine biraz daha cesaret.'], 'hırslı', 2, 'A+3 X+1 S-2', {}),
  o('defence', 'Savunmanızı tebrik ederim', ['Savunma bugün kusursuzdu. Herkes birbiri için koştu.', 'Bu puanı ceza sahamızdaki mücadeleye borçluyuz.'], 'övgü', 3, 'P+1 V+2 X-1', { perf: 1 }),
  o('rest', 'Dinlenin, ağır bir maçtı', ['Herkes yorgun, biliyorum. Yarın izin.', 'Çok koştunuz. Dinlenin, perşembe görüşürüz.'], 'rahat', 3, 'V+2 S+1', { rest: true }),
  o('next', 'Önümüzdeki maç', ['Bu puanı bir sonraki maçta üçe tamamlayalım.', 'Puanı aldık. Şimdi sıradaki maç.'], 'odak', 2, 'P+2 V+1', {})
];

LF.drawBad = [
  o('disap', 'Hayal kırıklığına uğradım', ['Hayal kırıklığına uğradım. Bu maç kazanılmalıydı.', 'İki puan bıraktık ve bunun hesabı sezon sonunda sorulacak.'], 'hayal kırıklığı', 1, 'P+3 A+2 S-3 Y-2', { perf: -1 }),
  o('keepHead', 'Başınızı dik tutun', ['Kazanamadık ama kaybetmedik. Başınızı dik tutun.', 'Bu bir yenilgi değil. Pazar günü telafi edeceğiz.'], 'destek', 3, 'S+3 Y+2 A-2 P-1', {}),
  o('finishing', 'Bitiricilik sorunu', ['Pozisyon ürettik, atamadık. Bu hafta antrenmanın yarısı bitiricilik.', 'Kaleciyi kahraman yaptık. Bunu kendimize sormalıyız.'], 'analitik', 2, 'P+3 V+1 X-2', {}),
  o('angry', 'Bu kabul edilemez', ['Bu kabul edilemez. Bu takımla bu rakibe puan bırakmak... Hiçbirinizden memnun değilim.', 'Ev sahasında bu oyun olmaz. Bu formayı terletmeyen bir daha giymez.'], 'sert', -1, 'P+2 H-3 S-6 Y-3 L+1', { perf: -1, r: 3 }),
  o('responsibility', 'Sorumluluk bende', ['Değişikliklerim geç kaldı. Bu iki puan benim hesabıma.', 'Bugünkü planı ben yanlış kurdum. Siz elinizden geleni yaptınız.'], 'sorumluluk alan', 3, 'S+3 Y+2 L+1 P+1', { e: 'harmony+2' }),
  o('work', 'Pazartesi erkenden sahadayız', ['Pazartesi sabah dokuzda sahadayız. İzin yok.', 'Bu sonucu antrenmanda düzelteceğiz. Hazırlıklı gelin.'], 'disiplin', 1, 'P+3 V+1 A+1 S-2 Y-2', { work: true })
];

LF.lossNarrow = [
  o('head', 'Başınızı dik tutun', ['Başınızı dik tutun. Bugün şans bizden yana değildi ama mücadeleniz tamdı.', 'Kaybettik ama yenilmedik. Farkı biliyorsunuz.'], 'destek', 3, 'S+3 Y+3 A-1', {}),
  o('disap', 'Hayal kırıklığına uğradım', ['Hayal kırıklığına uğradım. Bu maçtan puan çıkarabilirdik.', 'Daha fazlasını beklerdim. Kendinize dürüst olun.'], 'hayal kırıklığı', 1, 'P+3 L+1 S-3 Y-2', {}),
  o('analysis', 'Hataları konuşacağız', ['Yediğimiz gol bir dikkat hatasıydı. Yarın birlikte izleyeceğiz, kimseyi suçlamadan.', 'Detaylarda kaybettik. Detayları düzelteceğiz.'], 'analitik', 2, 'P+3 V+2 H-1', {}),
  o('responsibility', 'Sorumluluk bende', ['Bu yenilginin sorumlusu benim. Sizi doğru hazırlayamadım.', 'Kenar benimdi, kararlar benimdi. Yük de benim.'], 'sorumluluk alan', 3, 'S+3 Y+2 L+2', { e: 'harmony+2' }),
  o('ref', 'Hakemi suçla', ['Bugün on iki kişiye karşı oynadık. Sizin suçunuz yok.', 'O penaltı kararı... Neyse. Sizin mücadeleniz tamdı.'], 'öfkeli', 2, 'H+3 Y+1 P-2 V-1', { e: 'harmony+1', r: 2 }),
  o('next', 'Hemen önümüzdeki maç', ['Bu maçı burada bırakıyoruz. Üç gün sonra yine sahadayız ve kazanacağız.', 'Yas tutmaya vaktimiz yok. Sıradaki maç.'], 'odak', 2, 'P+2 V+2 S-1', {}),
  o('silent', 'Sessizce çık', ['(Soyunma odasına girer, kimseye bakmadan çıkar.)', '(Kapıda durur) Yarın konuşacağız.'], 'soğuk', -1, 'P+2 V+1 S-4 Y-3', { r: 3 })
];

LF.lossHeavy = [
  o('angry', 'Utanç verici', ['Utanç verici bir performans! Bu formayı giymeyi hak etmiyorsunuz!', 'Taraftarın yüzüne nasıl bakacaksınız? Ben bakamıyorum.'], 'sert', 0, 'P+3 L+1 H-4 S-7 Y-4', { perf: -1, r: 4, e: 'harmony-1' }),
  o('responsibility', 'Hepsi benim suçum', ['Bu skorun sorumlusu benim. Sizi yanlış hazırladım ve bunun bedelini birlikte ödüyoruz.', 'Kafanızı kaldırın. Bu gecenin faturasını ben ödeyeceğim.'], 'sorumluluk alan', 3, 'S+3 Y+3 L+2 P+1', { e: 'harmony+2' }),
  o('head', 'Kafanızı kaldırın', ['Kötü bir gece. Ama bu takım bundan çok daha iyisi. Kafanızı kaldırın.', 'Bu bir maç. Sezon bu maçtan ibaret değil.'], 'destek', 2, 'S+3 Y+2 A-2 P-1', {}),
  o('work', 'İzin iptal', ['Yarın izin yok. Sabah dokuzda herkes sahada.', 'Bu skordan sonra dinlenmeyi hak etmiyoruz. Çalışacağız.'], 'disiplin', 1, 'P+3 V+2 A+1 S-3 Y-2', { work: true }),
  o('silent', 'Hiçbir şey söyleme', ['(Uzun süre bekler, sonra) Bu gece ne söylesem yanlış olur. Yarın konuşacağız.', '(Su şişesini çöp kutusuna atar ve çıkar.)'], 'soğuk', 0, 'V+3 P+2 S-3 Y-3', { r: 3 }),
  o('honesty', 'Herkes aynaya baksın', ['Bu gece herkes aynaya bakacak. Ben de dahil.', 'Kimseyi suçlamayacağım. Ama herkes kendine bir soru soracak: Bugün yeterince istedim mi?'], 'dürüst', 2, 'P+3 L+2 V+2 S-1', {}),
  o('fans', 'Taraftardan özür', ['Şimdi tribünlere gideceğiz ve özür dileyeceğiz. Hepimiz.', 'O insanlar buraya bilet aldı. Gidip yüzlerine bakacağız.'], 'onurlu', 2, 'L+2 V+2 S-2 Y-1', { e: 'fans+2' })
];

LF.derbyWin = [
  o('legend', 'Bu şehir sizin', ['Bu şehir bu gece sizin. Bu derbiyi yıllarca anlatacaklar.', 'Bu gece bu kulübün tarihine geçtiniz.'], 'coşkulu', 6, 'Y+3 H+2 S+2', { e: 'harmony+2' }),
  o('humble', 'Mütevazı olun', ['Kutlayın ama rakibe saygıyı unutmayın. Sosyal medyada laf yok.', 'Bu galibiyeti sahada kazandık. Dışarıda gereksiz konuşma istemiyorum.'], 'olgun', 3, 'P+3 V+2 H-2 Y-1', { e: 'media+1' }),
  o('fans', 'Taraftarla kutlayın', ['Tribünlere gidin. Bu galibiyet en çok onların.', 'O insanlar bir hafta bu maçın baskısını taşıdı. Şimdi sevinç sırası onlarda.'], 'taraftar dostu', 5, 'Y+2 L+1 H+1', { e: 'fans+3' }),
  o('focus', 'Derbi bitti, lig devam', ['Kutlama bu gece. Yarın derbi bitti, sıradaki maç başladı.', 'Bir derbi galibiyeti sezonu kurtarmaz. Ama güzel bir başlangıç.'], 'odak', 3, 'P+3 V+2 Y-1', {}),
  o('rest', 'İki gün izin', ['İki gün izin. Hak ettiniz.', 'Ailelerinizle kutlayın. Çarşamba görüşürüz.'], 'cömert', 5, 'Y+2 S+2 V+1 P-1', { rest: true })
];

LF.derbyLoss = [
  o('pain', 'Bu acıyı unutmayın', ['Bu acıyı unutmayın. Rövanşa kadar her antrenmanda hatırlayın.', 'Bu gece canınız yansın. Yarın o acıyı enerjiye çevireceğiz.'], 'hırslı', 2, 'A+3 H+2 L+1 S-3', { r: 2 }),
  o('responsibility', 'Yük benim', ['Derbiyi ben kaybettim, siz değil. Dışarıda kim ne derse desin, sizi koruyacağım.', 'Taraftarın öfkesini ben karşılayacağım. Siz başınızı kaldırın.'], 'sorumluluk alan', 4, 'S+3 Y+3 L+1', { e: 'harmony+2' }),
  o('angry', 'Derbide bu olmaz', ['Derbide bu isteksizlik olmaz! Bu forma için ölmeye hazır insanlar var, siz yürüdünüz!', 'Bu maçı kaybetmenin ne demek olduğunu hâlâ anlamayan var mı?'], 'sert', 0, 'P+2 L+1 H-3 S-7 Y-4', { perf: -1, r: 4 }),
  o('head', 'Kafanızı dik tutun', ['Mücadele ettiniz. Kaybettik, ama boyun eğmedik.', 'Bugün onların günüydü. Bir sonraki bizim olacak.'], 'destek', 3, 'S+3 Y+2 A-1', {}),
  o('noMedia', 'Kimse konuşmasın', ['Bu akşam kimse basına konuşmayacak, kimse telefonunu açmayacak.', 'Sosyal medyaya tek kelime yazan olursa benimle muhatap olur.'], 'disiplinli', 1, 'P+2 V+2 H-1 Y-1', { e: 'media-1 harmony+1' })
];

LF.cupOut = [
  o('proudRun', 'Bu yolculukla gurur duyun', ['Bu kupada adımızı herkese duyurduk. Elendik ama başımız dik.', 'Bu turnuvada yaptıklarınızı kimse unutmayacak.'], 'gurur', 4, 'S+3 Y+2', { if: 'underdog' }),
  o('shame', 'Bu elenme kabul edilemez', ['Bu kupadan bu şekilde elenmek bu kulübe yakışmaz.', 'Alt ligden bir takıma elendik. Bunu herkes hazmetsin, ben edemiyorum.'], 'sert', 0, 'P+3 L+1 S-5 Y-3 H-2', { perf: -1, r: 3, if: 'favorite' }),
  o('league', 'Artık tek hedef lig', ['Kupa bitti. Artık bütün enerjimiz ligde.', 'Bir kapı kapandı. Önümüzdeki kapıya bakacağız.'], 'odak', 3, 'P+3 V+2', {}),
  o('responsibility', 'Rotasyon benim kararımdı', ['Kadro tercihlerim yanlıştı. Kupadan elenmenin sorumlusu benim.', 'Bu gece sahaya çıkan arkadaşlarımı suçlamayın. Kararı ben verdim.'], 'sorumluluk alan', 3, 'S+3 Y+3 A+1', { e: 'harmony+2' }),
  o('penalties', 'Penaltılar piyangodur', ['Penaltılar piyango. Atamayan arkadaşlarımızın kafası dik olsun, o noktaya çıkmak cesaret ister.', 'Penaltıda kaçıran değil, o topun başına geçmeye cesaret eden kazanır. Hepinizle gurur duyuyorum.'], 'destek', 4, 'S+4 Y+3', { if: 'pens' })
];

// ---------------------------------------------------------------------
// 5.3 OYUNCU TEPKİLERİ (soyunma odası balonları) — animasyon: focused, fired_up, dejected, celebrating, annoyed
// her animasyon için aşama (pre/ht/ft) havuzları + kişiliğe özel havuzlar (Y genç, V tecrübeli, H sinirli, P profesyonel, X yıldız, S hassas, L lider)
// ---------------------------------------------------------------------
D.react = {
  fired_up: {
    pre: ['Hadi be!', 'Hazırız hocam!', 'Bugün bizim günümüz.', 'Çıkalım artık!', 'Yeriz bunları!', 'Kapıyı açın!', 'Tamamdır, gidiyoruz!'],
    ht: ['İkinci yarı bizim!', 'Hadi beyler, kalkın!', 'Bunu çevireceğiz!', 'Gaz, gaz, gaz!', 'Kırk beş dakika, tek nefes!', 'Gördünüz mü, korkuyorlar!'],
    ft: ['Sıradaki gelsin!', 'Bu daha başlangıç!', 'Böyle devam!'],
    Y: ['Hocam beni sokun, koşarım!', 'Hazırım hocam, söz!', 'Kendimi göstereceğim!'],
    V: ['Bu maçlar için oynuyoruz be.', 'Gençler, arkamdan gelin!', 'Eski günlerdeki gibi.'],
    H: ['Biri bana bulaşsın bugün!', 'İlk topa ben gidiyorum!', 'Aha bu iş oldu!'],
    L: ['Duydunuz hocayı! Kalkın!', 'Herkes yanındakine baksın. Birlikteyiz!', 'Kimse yarı yolda bırakmıyor!'],
    X: ['Topu bana verin, gerisini düşünmeyin.', 'Bugün fark yaratacağım.']
  },
  focused: {
    pre: ['Anlaşıldı hocam.', 'Tamam.', 'Plan belli.', 'Kafam maçta.', 'Duran toplar, tamam.', 'Not ettim hocam.', 'Sorun yok.'],
    ht: ['Tamam hocam, düzeltiriz.', 'Anladım, sol tarafı kapatırım.', 'Sakin, sakin.', 'Kontrol bizde.', 'Mesajı aldık.', 'Daha dikkatli olacağım.'],
    ft: ['Haklısınız hocam.', 'Videoya bakarız.', 'Çalışacağız.', 'Ders aldık.', 'Bir sonrakine bakıyoruz.', 'Peki hocam.'],
    P: ['Analizleri bu akşam izlerim.', 'Ne yapmam gerektiğini biliyorum.', 'Sorun yok hocam, düzeltirim.'],
    V: ['Böyle maçlar çok gördüm, merak etmeyin.', 'Gençlerle konuşurum hocam.'],
    S: ['Tamam hocam... deneyeceğim.', 'Elimden geleni yapacağım.'],
    Y: ['Anladım hocam, dikkat ederim.', 'Peki hocam.']
  },
  dejected: {
    ht: ['…', 'Bugün olmuyor hocam.', 'Ayaklarım tutmuyor.', 'Nasıl yedik o golü…', 'Özür dilerim.'],
    ft: ['…', 'Bu gece uyuyamam.', 'Taraftara ayıp oldu.', 'Hepsi benim yüzümden.', 'Böyle olmamalıydı.', 'Kafam allak bullak.'],
    S: ['Hocam ben… bilmiyorum.', 'Herkesin önünde mi söylenir bu…', 'Bugün hiçbir şey yapamadım.'],
    Y: ['Hocam ben daha iyisini yapacaktım…', 'İlk derbimdi, böyle olmasın isterdim.'],
    V: ['Yaşlandık galiba.', 'Bu kadar kariyer, böyle akşamlar hâlâ acıtıyor.']
  },
  celebrating: {
    ht: ['Böyle devam!', 'İşte bu!', 'Oh be!'],
    ft: ['Şampiyon gibi oynadık!', 'Müziği açın!', 'Bu gece bizim!', 'Kim tutar bizi!', 'Hocam, bir fotoğraf!', 'Haftaya da aynısı!', 'Bunu hak ettik!'],
    Y: ['İlk maçımda bu! İnanamıyorum!', 'Annemi aramam lazım!', 'Rüya gibi hocam!'],
    V: ['Bu yaşta hâlâ böyle geceler… Paha biçilemez.', 'Gençler, bunun tadını çıkarın, her gece böyle değil.'],
    H: ['Gördün mü rakip tribünü? Sustular!', 'Bunlar konuşuyordu, şimdi konuşsunlar!'],
    X: ['Söylemiştim size!', 'Golü size armağan ediyorum çocuklar!']
  },
  annoyed: {
    pre: ['Bunu bilmiyor muyuz hocam?', 'Tamam, tamam.', 'Hep aynı nutuk.', 'Zaten hazırız.'],
    ht: ['Sahada olan sadece ben miyim?', 'Herkes kendine baksın!', 'Hakem rezalet ama!', 'Topu bana vermiyorlar ki!', 'Bağırmakla olmuyor hocam.'],
    ft: ['Bunu herkesin önünde söylemenize gerek yoktu.', 'Bir tek ben mi kötüydüm?', 'Saygı duyuyorum ama katılmıyorum.', 'Her şey bizim suçumuz yani.', 'Hakemi niye konuşmuyoruz?'],
    H: ['Bana ne bağırıyorsunuz!', 'Bir daha böyle konuşursanız...', 'Off!'],
    X: ['Takımı ben taşıyorum, beni mi eleştiriyorsunuz?', 'Menajerim bunu duymasın.'],
    V: ['Hocam, bu yaştan sonra bu tonu kaldırmam.', 'Biz bu odada çok hoca gördük.'],
    P: ['Eleştiriyi kabul ederim ama ton önemli.']
  }
};
// kaptanın konuşma sonrası kapanış cümlesi (ortalama tepkiye göre)
D.captain = {
  great: ['Duydunuz hocayı! Hadi beyler, bu enerjiyi sahaya taşıyoruz!', 'Hocam, hepimiz aynı şeyi düşünüyoruz. Gidiyoruz!', 'Bu odadan çıkan takımı kimse durduramaz. Hadi!', 'Hocanın dediği tamam, gerisi bizde. Kalkın!'],
  good: ['Anlaşıldı hocam. Herkes ne yapması gerektiğini biliyor.', 'Tamamdır. Hadi beyler, odaklanalım.', 'Mesaj alındı hocam. Sahada göstereceğiz.'],
  neutral: ['Tamam hocam.', 'Peki. Hadi çıkalım.', 'Anladık hocam.'],
  bad: ['Hocam, bazı arkadaşlar bunu ağır buldu. Biraz sakin olalım.', 'Hocam, izninizle ben de çocuklarla bir konuşayım.', 'Tamam hocam... Beyler, kafaları kaldırın, hadi.'],
  awful: ['(Kaptan kimseye bakmadan kalkar ve kapıya yürür.)', 'Hocam... Bunu sonra konuşalım. Şimdi olmaz.']
};
// konuşmadan önce yardımcı antrenörün fısıldadığı tavsiye (oyuncu kitlesine göre)
D.assistant = {
  youngSquad: ['Hocam, kadro çok genç. Sert konuşursak dağılırlar.', 'Çocuklar gergin hocam. Biraz güven aşılamak lazım.'],
  veteranSquad: ['Hocam, bu oda tecrübeli. Nutuk değil, net talimat isterler.', 'Bu adamlar çok maç gördü hocam. Kısa ve net olun.'],
  hotheads: ['Hocam, birkaç sinirli oyuncu var. Ateşi biraz düşürmek gerekebilir.', 'Kart riski olanlar var hocam. Gazı fazla vermeyelim.'],
  sensitive: ['Hocam, bazı çocuklar çok baskı altında. Hedef göstermeyelim.', 'Kimse kimseyi suçlamasın hocam, kırılgan bir hava var.'],
  leaders: ['Hocam, liderlerimiz hazır. Onlara sorumluluk verirsek gerisini toplarlar.', 'Kaptan bu işi çözer hocam, ona alan açın.'],
  generic: ['Hocam, kararı siz verin; ben arkanızdayım.', 'Ne derseniz deyin hocam, kısa tutun. Çocuklar hazır.']
};

// ---------------------------------------------------------------------
// 5.4 BİREBİR OYUNCU GÖRÜŞMELERİ
// konu → { opts: menajerin söyleyebileceği cümleler, reply: { pos/neu/neg: oyuncu cevapları } }
// cevaplarda { t, if } nesneleri kişiliğe özel varyanttır (bayraklar: pPro pHothead pSensitive pYoung pVet pLeader pAmbitious pLoyal pLowMorale)
// promise: bu cümle bir söz doğurur (bkz. 5.5)
// ---------------------------------------------------------------------
const tf = (t, c) => ({ t, if: c });
D.talk = {
  praise: {
    opts: [
      { k: 'warm', n: 'İçten övgü', t: ['Son haftalarda harikasın {oyuncuAd}. Böyle devam et, bu takımın sana ihtiyacı var.', 'Antrenmanda da maçta da çok iyisin. Bunu senden duymak istedim.'], tone: 'Sıcak' },
      { k: 'public', n: 'Herkese örnek göster', t: ['Gençlere senin videolarını izletiyorum, haberin olsun. Örnek oyuncusun.', 'Takımın geri kalanına seni örnek gösteriyorum. Bu sorumluluğu da taşı.'], tone: 'Gururlu' },
      { k: 'push', n: 'Öv ama daha fazlasını iste', t: ['İyisin ama daha iyisini yapabilirsin. Tavanın daha yüksek.', 'Bu form güzel, ama ben seni ligin en iyisi olarak görmek istiyorum.'], tone: 'Talepkâr' }],
    reply: {
      pos: ['Teşekkürler hocam, güveninizi hissetmek çok önemli.', 'Takım arkadaşlarım sayesinde. Daha da iyisini yapacağım.', 'Bunu sizden duymak iyi geldi hocam.', tf('Sağ olun hocam. Ama asıl iş daha yeni başlıyor.', 'pPro'), tf('Ben de öyle düşünüyorum hocam. Bana daha çok top gelsin, daha çok gol atarım.', 'pAmbitious'), tf('Vay be... Teşekkürler hocam, gerçekten.', 'pYoung'), tf('Bu yaşta hâlâ bunu duymak güzel hocam.', 'pVet')],
      neu: ['Sağ olun hocam.', 'Teşekkürler.', 'Peki hocam.'],
      neg: ['Hocam, kötü oynadığımı ben de biliyorum. Övgüyü hak etmiyorum.', 'Bunu samimi bulmadım açıkçası.', tf('Övgü yerine forma verseniz daha çok sevinirim hocam.', 'pAmbitious'), tf('Beni yumuşatmaya mı çalışıyorsunuz hocam?', 'pHothead')]
    }
  },
  criticism: {
    opts: [
      { k: 'honest', n: 'Dürüst eleştiri', t: ['Son maçlarda beklediğim oyuncu değildin. Bunu açık konuşmak istedim.', 'Senden çok daha fazlasını biliyorum ve şu an onu görmüyorum.'], tone: 'Dürüst' },
      { k: 'video', n: 'Birlikte video izleyelim', t: ['Videoları birlikte izleyelim. Oyununda düzeltebileceğimiz birkaç şey var.', 'Şu üç pozisyona birlikte bakalım mı? Ne demek istediğimi göreceksin.'], tone: 'Yapıcı' },
      { k: 'hard', n: 'Sert uyarı', t: ['Bu performansla bu formayı giyemezsin. Son uyarım.', 'Takımı aşağı çekiyorsun. Ya toparlanırsın ya kulübede beklersin.'], tone: 'Sert' },
      { k: 'attitude', n: 'Tavrını eleştir', t: ['Sorun ayakların değil, tavrın. Antrenmanda yarım çalışan oyuncuyu sahaya sürmem.', 'Takım arkadaşlarına sahada el kol hareketi yapmanı istemiyorum.'], tone: 'Disiplinli' }],
    reply: {
      pos: ['Haklısınız hocam. Daha çok çalışacağım.', 'Kabul ediyorum, en kısa sürede toparlanacağım.', tf('Çok iyi olur hocam, ne zaman isterseniz.', 'pPro'), tf('Doğru söylüyorsunuz. Bu formayı kimseye bırakmam.', 'pAmbitious'), tf('Haklısınız hocam, ben de rahatsızdım kendimden.', 'pVet')],
      neu: ['Peki hocam, üzerinde düşüneceğim.', 'Anladım.', 'Tamam hocam.'],
      neg: ['Ciddi misiniz? Takımın en iyilerinden biriyim!', 'Bunu hak edecek ne yaptım anlamadım.', tf('Bu tonla konuşmanızı kabul etmiyorum hocam.', 'pHothead'), tf('Herkesin sorununu bana mı yüklüyorsunuz?', 'pHothead'), tf('Hocam ben... elimden geleni yapıyorum zaten.', 'pSensitive'), tf('Bu yaşta bana futbol öğretmeyin hocam.', 'pVet')]
    }
  },
  playingTime: {
    opts: [
      { k: 'promise4', n: 'Söz ver: 4 hafta içinde daha çok süre', t: ['Önümüzdeki dört hafta içinde daha çok forma şansı alacaksın. Söz.'], tone: 'Söz', promise: 'sure4' },
      { k: 'promise8', n: 'Söz ver: 2 ay içinde düzenli oynayacak', t: ['Sabırlı ol, iki ay içinde düzenli oynayacaksın. Sözüm söz.'], tone: 'Söz', promise: 'sure8' },
      { k: 'earn', n: 'Formayı kazan', t: ['Formayı antrenmanda kazanacaksın. Kimseye hediye etmem.', 'Önündeki oyuncudan iyi olduğunu antrenmanda göster, ertesi gün sahadasın.'], tone: 'Talepkâr' },
      { k: 'explain', n: 'Durumu açıkla', t: ['Önündeki oyuncu çok iyi gidiyor; senin zamanın gelecek.', 'Şu an sistem senin pozisyonunda başka bir profil istiyor. Bu değişebilir.'], tone: 'Açıklayıcı' },
      { k: 'loan', n: 'Kiralık seçeneğini aç', t: ['Düzenli oynamak istiyorsan, yarım sezon kiralık gitmek sana iyi gelebilir.', 'Seni satmayı düşünmüyorum ama bir yıl başka yerde oynaman gelişimin için iyi olur.'], tone: 'Gerçekçi' }],
    reply: {
      pos: ['Bunu duymak istiyordum. Sizi mahcup etmeyeceğim.', 'Tamam hocam, sabırla bekleyeceğim.', tf('Anlaşıldı. Antrenmanda göreceksiniz.', 'pPro'), tf('Kazanmayı seviyorum, formayı da kazanırım.', 'pAmbitious'), tf('Anlıyorum hocam, sıramı bekleyeceğim.', 'pYoung')],
      neu: ['Görelim hocam.', 'Peki.', 'Bekleyip göreceğiz.'],
      neg: ['Antrenmanda zaten çalışıyorum hocam, fark etmiyorsunuz.', 'Sabretmekten yoruldum açıkçası.', tf('Daha önce başkalarına da söz verdiniz hocam... Görelim.', 'brokenBefore'), tf('Beni kiralığa mı göndermek istiyorsunuz? Anlaşıldı.', 'pLoyal'), tf('Bu kulüpte bana yer yoksa söyleyin, ben de kendime yer bakayım.', 'pAmbitious')]
    }
  },
  contract: {
    opts: [
      { k: 'offer', n: 'Yeni sözleşme teklif et', t: ['Seninle yeni bir sözleşme masasına oturmak istiyorum.', 'Geleceğini burada görüyorum. Menajerinle görüşelim.'], tone: 'Sıcak', next: 'renew' },
      { k: 'wait', n: 'Sezon sonunu bekle', t: ['Sözleşmeni sezon sonunda konuşacağız; şimdilik odağın sahada olsun.'], tone: 'Erteleyen' },
      { k: 'promiseRenew', n: 'Söz ver: yeni sözleşme gelecek', t: ['Sezon bitmeden önüne yeni bir sözleşme koyacağız. Sana söz veriyorum.'], tone: 'Söz', promise: 'sozlesme' },
      { k: 'no', n: 'Uzatmayacağız', t: ['Açık konuşayım: Sözleşmeni uzatmayı düşünmüyoruz.', 'Yollarımızın sezon sonunda ayrılacağını bilmeni istedim. Sana saygımdan.'], tone: 'Dürüst' }],
    reply: {
      pos: ['Bunu duymak harika. Menajerimle hemen görüşelim.', 'Kulüpte kalmak istiyorum, masaya oturalım.', tf('Bu forma benim evim hocam. Rakamlar ikinci planda.', 'pLoyal'), tf('Konuşalım hocam ama şartlar da benim seviyeme uygun olsun.', 'pAmbitious')],
      neu: ['Olur hocam, odak sahada.', 'Menajerim ilgilenir.'],
      neg: ['Belirsizlik beni rahatsız ediyor hocam.', 'Anladım. O zaman ben de kendime yeni bir kulüp bakarım.', 'Hayal kırıklığına uğradım.', tf('Bu kadar yıl verdim bu kulübe. Böyle bitmemeliydi.', 'pVet'), tf('Hiç değilse yüzüme söylediniz, saygı duyuyorum.', 'pPro')]
    }
  },
  transferRequest: {
    opts: [
      { k: 'keep', n: 'Satmayacağım (söz)', t: ['Seni satmayacağım. Bu takımın geleceğinde yerin var.', 'Gitmeni istemiyorum. Bu projenin merkezindesin.'], tone: 'Kararlı', promise: 'satmama' },
      { k: 'price', n: 'Doğru teklif gelirse konuşuruz', t: ['Doğru teklif gelirse oturup konuşuruz, sana karşı dürüst olacağım.', 'Kulübün bir fiyatı var. O rakam gelirse yolunu kesmem.'], tone: 'Gerçekçi' },
      { k: 'list', n: 'Transfer listesine koy', t: ['Gitmek istiyorsan önünü açarım; seni transfer listesine koyuyorum.'], tone: 'Net' },
      { k: 'convince', n: 'Projeye ikna et', t: ['Bana bir sezon ver. Bu takım şampiyonluk için kurulacak ve sen o takımın kaptanı olacaksın.', 'Gideceğin yerde kulübede oturacaksın. Burada her hafta sahadasın. Düşün bunu.'], tone: 'İkna edici' }],
    reply: {
      pos: ['Bunu sizden duymak çok iyi geldi. Kafam artık burada.', 'Tamam hocam, söylentileri kapatıyorum.', tf('Dürüstlüğünüz için teşekkürler hocam.', 'pPro'), tf('Anlayışınız için teşekkürler, ayrılana kadar profesyonelliğimi korurum.', 'pPro')],
      neu: ['Söylediklerinize inanmak istiyorum ama kafam karışık.', 'Düşüneceğim hocam.'],
      neg: ['Yani beni satmaya hazırsınız...', 'Beni istemiyor musunuz? Bunu hiç beklemiyordum.', tf('Bu kulübe yıllarımı verdim...', 'pLoyal'), tf('Menajerim zaten görüşüyor hocam. Kafam çıktı buradan.', 'pAmbitious')]
    }
  },
  discipline: {
    opts: [
      { k: 'fine', n: 'Para cezası', t: ['Bu davranışın kabul edilemez. Bir haftalık maaşın kesilecek.', 'Kurallar herkes için aynı. Cezanı alacaksın.'], tone: 'Sert' },
      { k: 'warn', n: 'Uyar', t: ['Bir daha olmasın. Takımı yarı yolda bıraktın.', 'Bu sefer aramızda kalıyor. Bir daha olursa kalmaz.'], tone: 'Uyarıcı' },
      { k: 'protect', n: 'Koru ama ders ver', t: ['Olur böyle şeyler; arkandayım ama dersini çıkar.', 'Dışarıya karşı seni korurum. İçeride hesabını sen verirsin.'], tone: 'Koruyucu' },
      { k: 'bench', n: 'Bir maç kadro dışı', t: ['Önümüzdeki maç kadroda yoksun. Düşünmen için zaman tanıyorum.', 'Takımın kurallarını çiğneyen bir maç dışarıda kalır. İstisna yok.'], tone: 'Disiplinli' }],
    reply: {
      pos: ['Haklısınız, cezayı kabul ediyorum.', 'Bir daha olmayacak hocam.', 'Arkamda olduğunuzu bilmek önemli hocam.', tf('Kendimi kaybettim, özür dilerim. Takımdan da dilerim.', 'pPro')],
      neu: ['Peki hocam.', 'Anladım.'],
      neg: ['Bu fazla olmadı mı hocam?', 'Yönetime şikâyet edeceğim.', tf('Hakem de yanlış karar verdi ama...', 'pHothead'), tf('Herkes yapıyor, ceza bir bana mı?', 'pHothead'), tf('Beni harcamak istiyorsanız söyleyin hocam.', 'pAmbitious')]
    }
  },
  injuryReturn: {
    opts: [
      { k: 'patience', n: 'Acele yok', t: ['Acele etme. Yüzde yüz olmadan sahaya çıkmanı istemiyorum.', 'Dizin sağlam olsun, forma kaçmıyor.'], tone: 'Koruyucu' },
      { k: 'needYou', n: 'Sana ihtiyacımız var', t: ['Sana çok ihtiyacımız var. Ne kadar erken dönersen o kadar iyi.', 'Kadro sensiz eksik. Hazır olduğunda forma seni bekliyor.'], tone: 'Talepkâr' },
      { k: 'promiseStart', n: 'Söz: döndüğünde ilk 11', t: ['Döndüğün ilk maçta ilk on birdesin. Sözüm.'], tone: 'Söz', promise: 'ilk11' },
      { k: 'gradual', n: 'Kademeli dönüş planı', t: ['Önce yirmi dakika, sonra kırk beş, sonra doksan. Planı sağlık ekibiyle yaptık.', 'Kademeli döneceksin. Sabret, uzun vadede kazanacağız.'], tone: 'Planlı' }],
    reply: {
      pos: ['Teşekkürler hocam, kendimi hazır hissediyorum.', 'Söylediğiniz gibi yapacağım. Sabırlı olacağım.', tf('Bu sakatlık beni daha güçlü yaptı hocam.', 'pPro'), tf('Hemen sahaya dönmek istiyorum hocam!', 'pYoung')],
      neu: ['Doktorlar ne derse.', 'Görelim hocam.'],
      neg: ['Henüz hazır değilim hocam, baskı yapmayın.', 'Beni sağlam olmadan sahaya mı süreceksiniz?', tf('Kariyerim bu dizde hocam. Risk almam.', 'pVet')]
    }
  },
  role: {
    opts: [
      { k: 'up', n: 'Rolünü yükselt', t: ['Bundan sonra seni takımın önemli oyuncularından biri olarak görüyorum.', 'Rolün değişiyor. Artık bu takımın direklerinden birisin.'], tone: 'Güven' },
      { k: 'down', n: 'Rolünü düşür', t: ['Rolünü bir süreliğine azaltıyorum, kendini yeniden kanıtlamalısın.'], tone: 'Sert' },
      { k: 'captain', n: 'Kaptanlık ver', t: ['Kol bandını sana vermek istiyorum. Bu soyunma odasının sesi sen olacaksın.'], tone: 'Onurlandıran' },
      { k: 'mentor', n: 'Gençlere ağabeylik et', t: ['Gençler sana bakıyor. Onlara yol göstermeni istiyorum.', 'Antrenmanlarda yanına bir genç alacaksın. Senin tecrüben bu kulübün sermayesi.'], tone: 'Sorumluluk' }],
    reply: {
      pos: ['Bu benim için çok değerli hocam. Güveninizi boşa çıkarmayacağım.', 'Sonunda! Bunu hak ettiğimi biliyordum.', tf('Seve seve hocam. Gençlere elimden geleni yaparım.', 'pVet'), tf('Bu bandı taşımak gurur. Söz, takımı ilk ben savunacağım.', 'pLeader')],
      neu: ['Peki hocam.', 'Anlaştık.'],
      neg: ['Bu büyük bir hata hocam.', 'Bana bunu yapamazsınız.', tf('Ben kendi oyunuma odaklanmak istiyorum hocam.', 'pAmbitious'), tf('Bu sorumluluk bana fazla hocam.', 'pSensitive')]
    }
  },
  mood: {
    opts: [
      { k: 'ask', n: 'Nasıl olduğunu sor', t: ['Son zamanlarda nasılsın? Seni rahatsız eden bir şey var mı?', 'Kafanda bir şey var gibi. Anlatmak ister misin?'], tone: 'Sakin' },
      { k: 'door', n: 'Kapım açık', t: ['Bil ki kapım her zaman açık. Bir sorun olursa önce bana gel.'], tone: 'Sıcak' },
      { k: 'family', n: 'Ailesini sor', t: ['Ailen nasıl, şehre alıştılar mı? Bir eksikleri varsa kulüp yardımcı olur.', 'Çocuklar okula alıştı mı? Bir şey lazımsa söyle.'], tone: 'İnsani' }],
    reply: {
      pos: ['Her şey yolunda hocam, sadece oynamak istiyorum.', 'İyiyim, takımın havası güzel. Sorduğunuz için sağ olun.', 'Bunu bilmek iyi hissettirdi hocam.', tf('Eşim çok sevindi, şehri sevdik hocam. Teşekkürler.', 'pVet'), tf('Burada ilk kez kendimi evimde hissediyorum hocam.', 'pYoung')],
      neu: ['İdare ediyoruz hocam.', 'Fena değil.'],
      neg: ['Sorununuz varsa söyleyin hocam, bana ifade verdirir gibi sormayın.', 'Açık konuşayım hocam, mutlu değilim.', tf('Kimse benimle konuşmuyor bu kulüpte. Siz de geç kaldınız.', 'pLowMorale')]
    }
  }
};
D.talkOutcomeLabel = { great: ['Görüşme çok iyi geçti', 'Göz göze anlaştınız', 'Odadan gülümseyerek çıktı'], good: ['Olumlu karşıladı', 'Mesajı aldı', 'Rahatlamış görünüyor'], neutral: ['Tepkisiz kaldı', 'Ne düşündüğünü belli etmedi', 'Sadece başını salladı'], bad: ['Hoşuna gitmedi', 'Kaşlarını çattı', 'Kapıyı biraz sert kapattı'], awful: ['Çok kırıldı', 'Görüşme kötü bitti', 'Menajerini aradığı konuşuluyor'] };

// ---------------------------------------------------------------------
// 5.5 SÖZ SİSTEMİ
// her söz: süre (gün), nasıl ölçüleceği (check), tutulursa/tutulmazsa etkiler ve mektup/cümleler
// check alanları Script.promiseCheck'e oyun tarafından verilir: share (son maçlarda oynama oranı 0..1), apps, starts, sold (bool), offered (yeni sözleşme teklif edildi mi), firstStart (döndüğü ilk maçta ilk 11 mi), signed (takviye geldi mi)
// ---------------------------------------------------------------------
D.promises = {
  sure4: { n: '4 hafta içinde daha çok süre', days: 28, check: 'share>=0.5 apps>=3',
    kept: { fx: 'pl+8 harmony+1', mail: ['{oyuncu} verdiğiniz forma sözünün tutulduğunu görüyor; motivasyonu yükseldi.', '{oyuncu} antrenmanlarda farklı bir oyuncu. Sözünüzü tuttunuz, o da size borcunu ödüyor.'], say: ['Sözünüzü tuttunuz hocam. Ben de tutacağım.', 'Güveniniz için teşekkürler hocam.'] },
    broken: { fx: 'pl-20 harmony-4', wantAway: 'loy<14', mail: ['{oyuncu} kendisine verilen forma sözünün tutulmadığını düşünüyor. Takım arkadaşlarına "Bu hocanın sözüne güvenilmez" dediği konuşuluyor.', '{oyuncu} sözünüzün tutulmamasından çok kırgın. Soyunma odasında sizin sözlerinizin değeri sorgulanıyor.'], say: ['Bana söz vermiştiniz hocam. Unuttunuz mu?', 'Sözünüz bu kadar mıydı?'] },
    remind: ['Hocam, {oyuncu} ile konuşurken verdiğiniz forma sözünün süresi doluyor. {gun} gün kaldı.', '{oyuncu} hâlâ beklediği süreyi alamadı. Sözün dolmasına {gun} gün var.'] },
  sure8: { n: '2 ay içinde düzenli forma', days: 56, check: 'share>=0.5 apps>=5',
    kept: { fx: 'pl+6', mail: ['{oyuncu} artık düzenli oynuyor ve bundan çok memnun.'], say: ['Sabrettim, değdi hocam.'] },
    broken: { fx: 'pl-16 harmony-3', wantAway: 'loy<14', mail: ['{oyuncu} iki aydır bekliyor ve sabrı tükendi. Menajeri başka kulüplerle görüşmeye başlamış.'], say: ['İki ay dediniz, iki ay geçti hocam.'] },
    remind: ['{oyuncu:a} verdiğiniz iki aylık süre sözünün bitmesine {gun} gün kaldı.'] },
  satmama: { n: '6 ay satılmayacak', days: 180, check: '!sold',
    kept: { fx: 'pl+4 harmony+1', mail: ['{oyuncu} kulüpte kalmasından mutlu; söylentiler kapandı.'], say: ['Söz verdiniz, tuttunuz hocam.'] },
    broken: { fx: 'team-3 harmony-6', mail: ['{oyuncu} için "satmayacağım" demiştiniz. Oyuncular bu kararı sorguluyor; verdiğiniz sözlere güven azaldı.', 'Soyunma odasında "{oyuncu:a} söz verdi, sattı" fısıltıları dolaşıyor. Liderler rahatsız.'], say: [] },
    remind: [] },
  sozlesme: { n: 'Sezon bitmeden yeni sözleşme teklifi', days: 120, check: 'offered',
    kept: { fx: 'pl+6', mail: ['{oyuncu}, sözleşme teklifinin masaya gelmesinden memnun.'], say: ['Sözünüzü tuttunuz hocam, şimdi masada anlaşalım.'] },
    broken: { fx: 'pl-14 harmony-2', wantAway: 'always', mail: ['{oyuncu} kendisine söz verilen yeni sözleşmenin gelmediğini söylüyor. Menajeri bonservissiz ayrılık için harekete geçti.'], say: ['Sözleşme sözünüz neredeydi hocam?'] },
    remind: ['{oyuncu} hâlâ söz verdiğiniz sözleşme teklifini bekliyor. {gun} gün kaldı.'] },
  ilk11: { n: 'Döndüğü ilk maçta ilk 11', days: 60, check: 'firstStart',
    kept: { fx: 'pl+7', mail: ['{oyuncu} sakatlık dönüşü ilk on birde başlamaktan çok mutlu.'], say: ['Söz verdiğiniz gibi... Teşekkürler hocam.'] },
    broken: { fx: 'pl-12 harmony-1', mail: ['{oyuncu}, sakatlık dönüşü ilk on birde başlatılmamasına bozuldu.'], say: ['Döndüğümde sahada olacaktım hani?'] },
    remind: [] },
  takviye: { n: 'Transfer döneminde takviye', days: 90, check: 'signed', team: true,
    kept: { fx: 'team+4 board+1', mail: ['Kadroya katılan takviye soyunma odasında olumlu karşılandı; verdiğiniz söz tutuldu.'], say: ['Hocam, söylediğiniz gibi oldu. Takım güçlendi.'] },
    broken: { fx: 'team-5 harmony-3', mail: ['Takviye sözünüz tutulmadı. Oyuncular kadronun zayıf kaldığını düşünüyor.'], say: ['Hani takviye gelecekti hocam?'] },
    remind: ['Takıma takviye sözü vermiştiniz. Transfer döneminin kapanmasına {gun} gün var.'] }
};

// ---------------------------------------------------------------------
// 5.6 HABERLER — başlık (h) + gövde (b) şablonları. Başlık ve gövde ayrı seçilir, birbirine bağlı değildir.
// Şablon, içindeki değişkenlerin hepsi bağlamda varsa seçilebilir: {golcu} gerektiren başlık sadece golcü bilgisi varken çıkar.
// Maç değişkenleri: kulup (kazanan/öznesi), rakip, skor (kulübün gözünden, ör. 3-1), golcu, golSayisi, dakika, stat, hafta, sira, puan, hoca, rakipHoca, seyirci, lakap, rakipLakap, kupa, tur, kahraman, kaleci
// ---------------------------------------------------------------------
D.news = { match: {} };
const NM = D.news.match;
NM.bigWin = {
  h: ['{kulup} farka koştu', '{kulup}, {rakip:ı} gole boğdu', 'Gol yağmuru: {kulup} {skor}', '{rakip} deplasmanında kabus', '{kulup:dan} gövde gösterisi', '{lakap} kükredi: {skor}', 'Bu kez acımadı', '{kulup:dan} {rakip:a} {skor:lık} ders', 'Fark büyük, mesaj net', '{golcu} yıldızlaştı, {kulup} uçtu', 'Tek taraflı maç', '{rakip} sahada yoktu'],
  b: ['{kulup}, {rakip:ı} {skor} mağlup ederek {~sezonun en farklı galibiyetine imza attı|taraftarına unutulmaz bir akşam yaşattı|ligdeki rakiplerine gözdağı verdi}. {golcu} attığı gollerle gecenin yıldızı oldu.',
     'İlk düdükten itibaren oyunun kontrolünü eline alan {kulup}, {rakip} karşısında {skor:lık} skorla sahadan ayrıldı. {hoca}, maç sonunda oyuncularını tek tek tebrik etti.',
     '{stat:da} oynanan karşılaşmada ev sahibi tribünler {~doksan dakika boyunca susmadı|gol sayısını saymayı bir noktadan sonra bıraktı}. {kulup}, {rakip} savunmasının hatalarını acımasızca cezalandırdı.',
     '{kulup} ilk yarıyı farkla kapattıktan sonra ikinci yarıda da ayağını gazdan çekmedi. {rakip}, bu ağır yenilgiyle {~zor bir haftaya giriyor|teknik direktörünü tartışmaya açtı}.',
     '{seyirci} taraftarın izlediği maçta {kulup}, {skor:lık} galibiyetle {~puanını {puan:a} çıkardı|haftayı moral depolayarak kapattı}.']
};
NM.win = {
  h: ['{kulup} hata yapmadı', '{kulup} üç puanı aldı', '{kulup:dan} kontrollü galibiyet', '{kulup}, {rakip} engelini geçti', '{golcu} yine sahnede', '{kulup} yoluna devam ediyor', 'Rakip {rakip}, sonuç değişmedi', '{lakap} yine güldü', '{kulup} işini bildi'],
  b: ['{kulup}, {rakip} karşısında {skor} kazanarak {~yoluna kayıpsız devam etti|haftayı mutlu kapattı}. Galibiyetin golleri {golcu} imzası taşıyordu.',
     'Maçın başından sonuna kadar oyunu yöneten {kulup}, {rakip:ı} {skor} geçti. {hoca}: "{~Planımızı uyguladık|Oyuncularımla gurur duyuyorum|Daha iyisini yapabiliriz ama üç puan önemliydi}."',
     '{hafta}. haftanın açılış maçında {kulup}, {rakip} karşısında sahadan {skor:lık} galibiyetle ayrıldı.',
     '{kulup}, {stat:da} {rakip:ı} {skor} yenerek puanını {puan:a} yükseltti.']
};
NM.narrowWin = {
  h: ['Tek gol yetti', '{kulup} zor da olsa kazandı', '{kulup:dan} nefes kesen galibiyet', 'Kıl payı üç puan', '{kulup} dişini sıktı', '{golcu} kurtardı', '{kulup}, {rakip:ı} tek golle geçti', 'Çirkin ama değerli', 'Kalesini koruyan kazandı'],
  b: ['{kulup}, {rakip} karşısında zorlandığı maçtan {skor:lık} galibiyetle ayrıldı. Son dakikalarda ev sahibi kale önünde ciddi baskı yaşandı.',
     'Fırsatları değerlendirmekte zorlanan {kulup}, {golcu:ın} golüyle {rakip:ı} {skor} mağlup etti. {~Kaleci {kaleci} yaptığı kurtarışlarla galibiyetin diğer mimarı oldu|Savunma hattı doksan dakika boyunca hata yapmadı}.',
     'Futbol açısından parlak geçmeyen karşılaşmada {kulup} kazanmasını bildi: {skor}. {hoca}, "Böyle maçları kazanmak şampiyonluk karakteridir" dedi.',
     '{kulup}, {rakip} deplasmanından {skor:lık} galibiyetle döndü. Maçın son yirmi dakikasında ev sahibi takımın bütün baskısına direnen {kulup} üç puanı kaptı.']
};
NM.lateWin = {
  h: ['{dakika:da} gelen mucize', 'Son nefeste!', '{kulup:dan} son dakika vurgunu', '{golcu} {dakika:da} yıktı geçti', 'Bitti denilen anda', 'Kalpler dayanmadı', 'Uzatmada gelen zafer', '{kulup} son sözü söyledi', '{rakip:ı} son dakikada yıktılar'],
  b: ['Maçın berabere bitmesine kesin gözüyle bakılırken {golcu}, {dakika}. dakikada attığı golle {kulup:a} üç puanı getirdi.',
     '{kulup}, {rakip} karşısında {dakika}. dakikada bulduğu golle {skor} kazandı. Golün ardından {~kulübedeki herkes sahaya fırladı|tribünler yıkıldı|{hoca} dizlerinin üzerine çöktü}.',
     'Sona kadar inandı, kazandı. {kulup}, son düdüğe saniyeler kala {golcu:ın} golüyle {rakip:ı} {skor} geçti.',
     '{rakip} bir puana razı olmuşken {kulup:ın} son atağında top ağlarla buluştu. {rakipHoca} maç sonunda "Futbol bazen acımasız" dedi.']
};
NM.comeback = {
  h: ['Muhteşem geri dönüş!', '{kulup} küllerinden doğdu', 'Geriden gelip kazandı', '{kulup:dan} karakter galibiyeti', 'Önce şok, sonra zafer', '{rakip} öndeydi, {kulup} çevirdi', 'Pes etmeyen kazandı', 'Devre arasında ne konuşuldu?'],
  b: ['Geriye düştüğü maçta pes etmeyen {kulup}, {rakip:ı} {skor} yenerek büyük bir geri dönüşe imza attı.',
     'İlk yarıyı geride kapatan {kulup}, ikinci yarıda bambaşka bir takım oldu. {hoca:ın} devre arasındaki konuşması maçın kaderini değiştirdi.',
     '{rakip:ın} golüyle sarsılan {kulup}, {golcu:ın} önderliğinde maçı çevirdi ve sahadan {skor:lık} galibiyetle ayrıldı.',
     'Tribünlerin ıslıkla uğurladığı ilk yarının ardından {kulup}, ikinci yarıda oyunu tamamen eline aldı. Sonuç: {skor}.']
};
NM.draw = {
  h: ['Puanlar paylaşıldı', '{kulup} ile {rakip} yenişemedi', 'Kazanan çıkmadı', '{kulup:a} bir puan', '{kulup} fırsat tepti', 'Kazananı olmayan maç', 'Bir puan da puandır', '{kulup} yerinde saydı', 'Dengeler değişmedi'],
  b: ['{kulup} ile {rakip} arasındaki karşılaşma {skor} sona erdi. İki takım da galibiyet için yeterli olmadı.',
     '{kulup}, {rakip} karşısında {skor} berabere kaldı. {hoca} maç sonunda "{~Kazanmamız gereken bir maçtı|Bu puan bizim için değerli|Son vuruşta eksik kaldık}" dedi.',
     'Karşılıklı gollerin geldiği maçta kazanan çıkmadı. {kulup} bu sonuçla puanını {puan:a} yükseltti.',
     '{stat:da} oynanan karşılaşmada {kulup}, rakibine üstünlük kuramadı: {skor}.']
};
NM.goalless = {
  h: ['Gol sesi çıkmadı', '{kulup} ile {rakip} golsüz', 'Doksan dakika, sıfır gol', 'Kaleciler konuştu', 'Satranç maçı berabere', 'Ağlar bu kez kıpırdamadı', 'Taktik savaşında kazanan yok'],
  b: ['{kulup} ile {rakip} arasındaki maç 0-0 sona erdi. İki takım da kalesini gole kapatırken hücumda etkili olamadı.',
     'Pozisyonun az olduğu karşılaşmada kaleciler gecenin yıldızı oldu. {kulup}, sahadan bir puanla ayrıldı.',
     'Taktik disiplinin ön planda olduğu maçta gol sesi çıkmadı. {hoca}: "{~Savunmamızdan memnunum, hücumda daha cesur olmalıydık|Bu tür maçlarda bir puan da değerli}."']
};
NM.highDraw = {
  h: ['Gol düellosunda kazanan yok', 'Nefes kesen beraberlik: {skor}', '{kulup} ile {rakip:dan} gol şov', 'Savunmalar tatile çıktı', 'Seyirciler doyamadı', '{skor:lık} çılgın maç'],
  b: ['{kulup} ile {rakip} arasındaki karşılaşma tam bir gol düellosuna sahne oldu ve {skor} sona erdi.',
     'Savunmaların alarm verdiği maçta iki takım da birbirine üstünlük kuramadı: {skor}. Teknik direktörler maç sonunda savunmadan şikâyet etti.',
     'Seyircinin keyif aldığı, hocaların ise saçını başını yolduğu doksan dakika {skor:la} sona erdi.']
};
NM.lateEqualiser = { // son dakikada yenen golle puan kaybı
  h: ['Son dakika şoku!', '{kulup} {dakika:da} yıkıldı', 'Kazandığı maçı verdi', 'Üç puan elden kaçtı', '{rakip:dan} son nefeste beraberlik', 'Bitti denilen yerde', '{kulup:da} hayal kırıklığı'],
  b: ['{kulup}, {dakika}. dakikada yediği golle {rakip} karşısında galibiyeti kaçırdı: {skor}.',
     'Maçın son anlarına kadar önde giden {kulup}, uzatma dakikalarında yediği golle iki puanı sahada bıraktı.',
     '{kulup:ın} son dakikalarda geri çekilmesi pahalıya patladı. {rakip}, {dakika}. dakikada eşitliği yakaladı ve sahadan bir puanla ayrıldı.']
};
NM.loss = {
  h: ['{kulup} yara aldı', '{kulup:a} {rakip} freni', '{kulup} {rakip} deplasmanında kayıp', '{kulup:da} işler yolunda gitmiyor', '{rakip:dan} {kulup:a} çelme', '{kulup} puansız döndü', '{kulup} sahadan eli boş ayrıldı'],
  b: ['{kulup}, {rakip} karşısında {skor} mağlup oldu. {hoca} maç sonunda "{~Sorumluluk bende|Yediğimiz goller kabul edilemez|Rakibi tebrik ediyorum}" dedi.',
     'Etkisiz bir görüntü çizen {kulup}, {rakip:a} {skor} yenildi ve haftayı puansız kapattı.',
     '{kulup}, {rakip} karşısından eli boş döndü. {hoca}, maçın ardından oyuncularıyla soyunma odasında uzun bir toplantı yaptı.',
     '{kulup:ın} savunma hataları bu kez de affedilmedi. {rakip}, karşılaşmayı {skor:la} kazanmasını bildi.']
};
NM.heavyLoss = {
  h: ['{kulup:da} kabus gecesi', 'Hezimet!', '{kulup} {rakip} karşısında dağıldı', 'Utanç verici akşam', '{kulup:da} deprem: {skor}', 'Tarihî mağlubiyet', '{rakip} acımadı', '{kulup} sahada yoktu', '{hoca} için alarm zilleri', 'Tribünler {kulup:ı} ıslıkladı'],
  b: ['{kulup}, {rakip} karşısında {skor:lık} ağır bir mağlubiyet aldı. Tribünler maçın son bölümünde takımını ıslıkladı.',
     'Kâbus gibi bir akşam yaşayan {kulup}, {rakip:ın} her atağında gol yedi. {hoca:ın} geleceği tartışılmaya başlandı.',
     '{kulup} taraftarı, takımının {rakip} karşısında {skor:lık} skorla dağılmasını izledi. Maç sonunda {~tribünlerden "Yönetim istifa" sesleri yükseldi|oyuncular tribünlere gitmekten kaçındı}.',
     '{rakip}, {kulup:ı} {skor} mağlup ederek sezonun en farklı skoruna imza attı. {kulup} cephesinde maç sonu kimse açıklama yapmadı.']
};
NM.upsetWin = { // küçük takım büyüğü devirdi (kulup = sürpriz yapan)
  h: ['Dev avcısı {kulup}!', 'Haftanın sürprizi: {kulup}', '{kulup} devi devirdi', 'Kimse beklemiyordu', '{kulup:dan} tarihi zafer', 'Davut, Calut\'u devirdi', '{rakip} şokta', '{kulup} ligi salladı'],
  b: ['Kimsenin şans vermediği {kulup}, {rakip:ı} {skor} mağlup ederek haftanın sürprizine imza attı.',
     'Bütçesi {rakip:ın} kadro değerinin onda biri olan {kulup}, disiplinli oyunuyla devi devirdi: {skor}.',
     '{kulup}, {rakip} karşısındaki tarihi galibiyetle taraftarlarını sokaklara döktü. {hoca}: "Bu çocuklar her şeyi hak ediyor."']
};
NM.upsetLoss = { // büyük takım küçüğe takıldı (kulup = favori olan)
  h: ['{kulup:a} büyük şok', '{kulup}, {rakip} engeline takıldı', 'Favori {kulup} kayıp', '{kulup:da} alarm', 'Sürpriz yenilgi', '{kulup} hafife aldı, kaybetti', 'Kimse bunu beklemiyordu'],
  b: ['Net favori gösterilen {kulup}, {rakip} karşısında {skor} mağlup oldu. Sonuç, {kulup} camiasında büyük hayal kırıklığı yarattı.',
     '{kulup}, ligin alt sıralarındaki {rakip:a} yenilerek sezonun en büyük sürprizlerinden birine imza attı.',
     '{kulup:ın} yıldızlarla dolu kadrosu, {rakip:ın} mücadelesine karşı çaresiz kaldı: {skor}.']
};
NM.derbyWin = {
  h: ['Derbide gülen {kulup}', '{derbi} {kulup:ın}', 'Şehir {kulup:ın} renklerine boyandı', '{kulup:dan} derbi zaferi', '{lakap} derbiyi aldı', 'Derbinin kralı {golcu}', '{kulup}, {rakip:ı} devirdi', 'Ezeli rakibe {skor:lık} ders', 'Derbide tek ses'],
  b: ['{derbi:da} kazanan {kulup} oldu. {rakip:ı} {skor} yenen {kulup:ın} taraftarları sabaha kadar sokaklardaydı.',
     'Nefeslerin tutulduğu derbide {kulup}, {golcu:ın} golüyle {rakip:ı} {skor} mağlup etti.',
     '{stat:da} oynanan {derbi} {kulup:ın} galibiyetiyle sona erdi. {hoca}: "Bu galibiyet bu formayı seven herkesin."',
     'Derbi öncesi iddialı açıklamalar yapan {rakipHoca}, maç sonunda sessiz kaldı. {kulup}, ezeli rakibini {skor} mağlup etti.']
};
NM.derbyLoss = {
  h: ['Derbi kâbusu', '{kulup} derbide kayıp', '{kulup:da} derbi hezimeti', 'Şehirde yas: {kulup} kaybetti', '{rakip} derbide güldü', '{kulup} ezeli rakibine boyun eğdi', '{hoca} derbide sınıfta kaldı'],
  b: ['{kulup}, {derbi:da} {rakip:a} {skor} yenildi. Taraftarlar maç sonunda takımını protesto etti.',
     'Derbiye iddialı giren {kulup}, {rakip} karşısında beklenen performansı gösteremedi: {skor}.',
     '{kulup} cephesinde derbi yenilgisinin faturası ağır olacak. Kulüp yönetiminin pazartesi günü olağanüstü toplanacağı öğrenildi.']
};
NM.derbyDraw = {
  h: ['Derbide kazanan yok', '{derbi} berabere', 'Ezeli rakipler yenişemedi', 'Derbide puanlar paylaşıldı', 'Nefesler tutuldu, kazanan çıkmadı'],
  b: ['{kulup} ile {rakip} arasındaki {derbi} {skor} sona erdi. İki taraf da galibiyete ulaşamadı.',
     'Sert geçen derbide iki takım da birbirine üstünlük kuramadı: {skor}. Hakem kararları maç sonunda tartışma yarattı.',
     'Derbiden iki takım da bir puanla ayrıldı. {hoca} "Kazanmak için geldik" derken, {rakipHoca} sonucu "değerli" olarak nitelendirdi.']
};
NM.hatTrick = {
  h: ['{golcu:dan} hat-trick!', '{golcu} topu eve götürdü', 'Üç gol, tek isim: {golcu}', '{golcu} şov yaptı', 'Gecenin adamı {golcu}', '{golcu} durdurulamıyor'],
  b: ['{golcu}, {rakip} karşısında attığı üç golle {kulup:ın} galibiyetinin mimarı oldu ve maç topunu eve götürdü.',
     'Bu sezon formuyla göz dolduran {golcu}, hat-trick yaparak gol krallığı yarışında iddiasını artırdı.',
     '{golcu:ın} hat-trick yaptığı maçta {kulup}, {rakip:ı} {skor} mağlup etti. Taraftarlar oyuncuyu ayakta alkışladı.']
};
NM.redDecisive = {
  h: ['Kırmızı kart maçı kopardı', '{oyuncu} takımı yaktı', 'On kişilik {kulup} direnemedi', 'Kart çıktı, maç bitti', '{oyuncu:ın} kırmızısı pahalıya patladı'],
  b: ['{oyuncu:ın} gördüğü kırmızı kartla on kişi kalan {kulup}, {rakip} karşısında direnemedi: {skor}.',
     'Maçın kırılma anı {dakika}. dakikada {oyuncu:ın} kırmızı kart görmesiydi. Sonrasında oyun tamamen {rakip:ın} kontrolüne geçti.',
     'Kırmızı kart kararı maç sonunda tartışma yarattı. {hoca}: "{~Kart doğruydu, takımı yarı yolda bıraktı|Sarı kart yeterdi, maçın dengesi bozuldu}."']
};
NM.tenMenHero = {
  h: ['On kişiyle destan yazdı', 'Eksik ama yenilmez', '{kulup} on kişiyle kazandı', 'Bir kişi eksik, yürek tam'],
  b: ['{kulup}, {oyuncu:ın} kırmızı kart görmesiyle on kişi kalmasına rağmen {rakip:ı} {skor} yenmeyi başardı.',
     'Sayıca az kalan {kulup}, ikinci yarıda gösterdiği müthiş mücadeleyle üç puanı söküp aldı.']
};
NM.cupAdvance = {
  h: ['{kulup} turladı', '{kupa:da} {kulup} yoluna devam ediyor', '{kulup} bir üst turda', '{kulup:dan} kupada kayıpsız geçiş', '{kupa:da} hata yok'],
  b: ['{kulup}, {kupa} {tur} maçında {rakip:ı} {skor} mağlup ederek adını bir üst tura yazdırdı.',
     '{kupa:da} {rakip} engelini aşan {kulup}, kura çekimini bekliyor.',
     'Rotasyonlu kadroyla sahaya çıkan {kulup}, {rakip} karşısında zorlanmadan turladı: {skor}.']
};
NM.cupExit = {
  h: ['{kulup} kupaya veda etti', '{kupa:da} büyük sürpriz: {kulup} elendi', '{kulup:a} kupada şok', 'Kupa defteri kapandı', '{rakip}, {kulup:ı} kupadan attı', 'Kupada hüsran'],
  b: ['{kulup}, {kupa} {tur} maçında {rakip:a} {skor} yenilerek turnuvaya veda etti.',
     'Kupada favori gösterilen {kulup}, {rakip} karşısında beklenmedik bir mağlubiyet aldı ve elendi.',
     '{kulup:ın} kupa macerası {tur} turunda sona erdi. Taraftarlar yönetimden açıklama bekliyor.']
};
NM.penalties = {
  h: ['Penaltılarda gülen {kulup}', '{kaleci} kahraman oldu', 'Seri penaltılarda nefes kesen gece', '{kulup} beyaz noktada güldü', 'Piyangodan {kulup} çıktı'],
  b: ['Uzatmalar sonunda da eşitliğin bozulmadığı maçta {kulup}, penaltı atışlarında {rakip:ı} saf dışı bıraktı.',
     'Seri penaltı atışlarında iki kurtarış yapan {kaleci}, {kulup:ı} bir üst tura taşıyan isim oldu.',
     '{kupa:da} nefeslerin tutulduğu gece {kulup:ın} zaferiyle bitti. Son penaltının ardından {~takım kalecisinin üzerine yığıldı|tribünler adeta yıkıldı}.']
};
NM.cupFinalWin = {
  h: ['Kupa {kulup:ın}!', '{kulup} {kupa:da} şampiyon', 'Zafer gecesi: {kupa} {kulup:da}', '{kulup} kupayı müzesine götürüyor', 'Finalin kazananı {kulup}', '{lakap} kupaya uzandı', 'Yılların hasreti bitti'],
  b: ['{kulup}, {kupa} finalinde {rakip:ı} {skor} mağlup ederek kupayı müzesine götürdü.',
     'Final maçında {golcu:ın} golleriyle güldü {kulup}. Kupa töreninde {hoca} gözyaşlarını tutamadı.',
     '{kulup} taraftarı, yıllardır beklediği zafere {kupa} finalinde kavuştu. Takım kupayla şehir turu atacak.']
};
NM.cupFinalLoss = {
  h: ['{kulup} finalde yıkıldı', 'Kupa kıl payı kaçtı', '{kulup} finalde boyun eğdi', 'Finalde hüsran', 'Bir adım kala…'],
  b: ['{kulup}, {kupa} finalinde {rakip:a} {skor} yenilerek kupayı kaçırdı.',
     'Finale büyük umutlarla çıkan {kulup}, {rakip} karşısında aradığını bulamadı. Oyuncular maç sonu uzun süre sahada oturdu.']
};
NM.cleanSheetRun = {
  h: ['Kale bekçisi {kaleci}', '{kulup:da} kale kilit', '{seri} maçtır gol yok', 'Savunma duvar gibi'],
  b: ['{kulup}, son {seri} maçta kalesini gole kapattı. Bu seride kaleci {kaleci:ın} payı büyük.',
     'Ligin en az gol yiyen takımı {kulup}, savunma organizasyonuyla dikkat çekiyor.']
};
NM.winStreak = {
  h: ['Durdurulamıyor: {seri} maçtır kazanıyor', '{kulup} seriye bağladı', 'Galibiyet makinesi {kulup}', '{kulup:da} seri {seri} maça çıktı', '{lakap} kanatlandı'],
  b: ['{kulup}, {rakip} galibiyetiyle seriyi {seri} maça çıkardı. Takımın bu dönemdeki performansı ligin en iyisi.',
     'Üst üste {seri}. galibiyetini alan {kulup}, {hoca} yönetiminde ligin en formda takımı.']
};
NM.loseStreak = {
  h: ['{kulup:da} kara bulutlar', 'Kötü gidişat sürüyor', '{lakap} yine kayıp', '{seri} maçtır kazanamıyor', '{kulup} dibe vuruyor', '{kulup:da} kriz derinleşiyor', 'Kötü gidişe dur diyen yok'],
  b: ['{kulup}, {rakip} mağlubiyetiyle son {seri} maçında da galibiyet alamadı. Gözler yönetimin vereceği karara çevrildi.',
     '{kulup:da} kötü seri {seri} maça çıktı. Taraftarlar maç sonu {hoca:ın} adını ıslıkladı.']
};

// --- Transfer ---
// değişkenler: oyuncu, yas, mevki, eskiKulup, yeniKulup, ucret, maas, sure (yıl), ulke, menajer, kulup (haberin öznesi)
D.news.transfer = {
  rumour: {
    h: ['{yeniKulup:dan} {oyuncu} hamlesi', '{yeniKulup}, {oyuncu} için harekete geçti', 'Gündem: {oyuncu}', '{oyuncu:a} {yeniKulup} kancası', '{yeniKulup} radarında {oyuncu}', '{oyuncu} için {ucret} iddiası', 'Sürpriz transfer kulisi: {oyuncu}', '{yeniKulup} gözünü {oyuncu:a} dikti'],
    b: ['Kulis bilgilerine göre {yeniKulup}, {eskiKulup} forması giyen {yas} yaşındaki {mevki} {oyuncu} için {ucret} civarında bir teklif hazırlıyor.',
        '{yeniKulup:ın} {oyuncu:ı} transfer listesinin ilk sırasına yazdığı iddia edildi. Oyuncunun menajeri {menajer:ın} geçen hafta kulüp yöneticileriyle bir araya geldiği öğrenildi.',
        '{oyuncu:ın} geleceği belirsizliğini koruyor. {eskiKulup} oyuncu için {ucret} altındaki teklifleri değerlendirmeyecek.',
        '{yas} yaşındaki {oyuncu}, bu sezon gösterdiği performansla {yeniKulup:ın} dikkatini çekti. Kulübün gözlemcileri son üç maçta tribündeydi.',
        'Henüz resmî bir teklif olmasa da {yeniKulup:ın} {oyuncu} için ön temas kurduğu konuşuluyor. Oyuncunun kulübü {eskiKulup} ise sessizliğini koruyor.']
  },
  rumourOut: { // bizim oyuncumuza talip var
    h: ['{oyuncu:a} {talipKulup} talip', '{kulup:da} {oyuncu} endişesi', '{talipKulup}, {oyuncu} için masada', '{oyuncu} gidiyor mu?', '{kulup:a} {oyuncu} için {ucret} teklif', '{oyuncu} tribünlerin gündeminde'],
    b: ['{talipKulup:ın}, {kulup:ın} yıldızı {oyuncu} için {ucret} teklif etmeye hazırlandığı iddia edildi. Taraftarlar sosyal medyada "Satılık değil" kampanyası başlattı.',
        '{kulup} yönetimi, {oyuncu} için gelen teklifleri şimdilik geri çevirdi. Ancak {talipKulup:ın} ısrarı sürüyor.',
        '{oyuncu:ın} menajeri {menajer}, müvekkilinin geleceğiyle ilgili "Her seçeneği değerlendiriyoruz" açıklaması yaptı.']
  },
  done: {
    h: ['{oyuncu} resmen {yeniKulup:da}', '{yeniKulup:dan} bomba transfer: {oyuncu}', 'İmzalar atıldı: {oyuncu} {yeniKulup:da}', '{oyuncu} için {ucret} ödendi', '{yeniKulup}, {oyuncu:ı} kadrosuna kattı', '{oyuncu} yeni evinde', 'Transfer tamam: {oyuncu}', 'Hayırlı olsun: {oyuncu}'],
    b: ['{yeniKulup}, {eskiKulup:dan} {yas} yaşındaki {mevki} {oyuncu:ı} {ucret} bonservis bedeliyle kadrosuna kattığını açıkladı. Oyuncuyla {sure} yıllık sözleşme imzalandı.',
        '{oyuncu}, sağlık kontrolünden geçmesinin ardından {yeniKulup} ile {sure} yıllık sözleşmeye imza attı. Oyuncunun haftalık maaşının {maas} olduğu öğrenildi.',
        '{yeniKulup}, uzun süredir peşinde olduğu {oyuncu} transferini sonunda bitirdi. {eskiKulup}, oyuncu için {ucret} kazanç elde etti.',
        'İmza töreninde konuşan {oyuncu}, "{imzaSozu}" dedi.',
        '{ucret} bedelle {yeniKulup:a} katılan {oyuncu}, yeni takımıyla ilk antrenmanına yarın çıkacak.']
  },
  doneOut: {
    h: ['{oyuncu} {kulup:a} veda etti', '{kulup}, {oyuncu:ı} {yeniKulup:a} sattı', 'Kasaya {ucret} girdi', '{oyuncu} artık {yeniKulup:ın} oyuncusu', 'Bir dönem kapandı: {oyuncu}', '{kulup:dan} rekor satış'],
    b: ['{kulup}, {oyuncu:ın} {yeniKulup:a} {ucret} karşılığında transfer olduğunu açıkladı.',
        '{oyuncu}, sosyal medya hesabından yaptığı paylaşımla {kulup} taraftarına veda etti: "Bu formayı her zaman kalbimde taşıyacağım."',
        'Taraftarların tepkisine rağmen {kulup} yönetimi, {oyuncu} için gelen {ucret} tutarındaki teklifi kabul etti.']
  },
  loan: {
    h: ['{oyuncu} kiralık olarak {yeniKulup:da}', '{yeniKulup:a} kiralık takviye', '{oyuncu} bir sezonluğuna {yeniKulup:da}', '{oyuncu} tecrübe kazanmaya gidiyor'],
    b: ['{eskiKulup}, {oyuncu:ı} sezon sonuna kadar {yeniKulup:a} kiraladı. Anlaşmada satın alma opsiyonu bulunuyor.',
        'Genç oyuncu {oyuncu}, forma şansı bulmak amacıyla kiralık olarak {yeniKulup:a} gönderildi.',
        '{yeniKulup}, {oyuncu:ın} kiralanması için {eskiKulup} ile anlaştı. Oyuncunun maaşının tamamını {yeniKulup} ödeyecek.']
  },
  free: {
    h: ['{oyuncu} bedelsiz {yeniKulup:da}', 'Bonservissiz bomba: {oyuncu}', '{yeniKulup:dan} sıfır maliyetli transfer', '{oyuncu} serbest kaldı, {yeniKulup:a} imzayı attı'],
    b: ['Sözleşmesi sona eren {oyuncu}, bonservis bedeli ödenmeden {yeniKulup:a} katıldı.',
        '{yeniKulup}, serbest oyuncu statüsündeki {oyuncu} ile {sure} yıllık sözleşme imzaladı.']
  },
  record: {
    h: ['Kulüp tarihinin en pahalı transferi', 'Rekor bedel: {ucret}', '{yeniKulup} kasayı açtı', '{oyuncu} ile rekor kırıldı'],
    b: ['{yeniKulup}, {oyuncu} için ödediği {ucret} ile kulüp tarihinin en pahalı transferine imza attı.',
        '{oyuncu:ın} {ucret:lık} bonservis bedeli, ligin transfer rekorunu da geride bıraktı.']
  },
  failed: {
    h: ['{oyuncu} transferi çöktü', 'Son anda vazgeçildi', '{oyuncu} sağlık kontrolünü geçemedi', '{yeniKulup:da} {oyuncu} hayal kırıklığı', 'Masa devrildi'],
    b: ['{yeniKulup:ın} {oyuncu} transferi, sağlık kontrolünde ortaya çıkan sorun nedeniyle iptal edildi.',
        'Kulüpler bonservis bedelinde anlaşmasına rağmen {oyuncu:ın} maaş talebi transferin önünde engel oldu.',
        '{oyuncu} ile ilgili görüşmelerin sonuçsuz kaldığı açıklandı. {yeniKulup}, alternatif isimlere yöneldi.']
  },
  deadline: {
    h: ['Son gün çılgınlığı', 'Transfer döneminde son saatler', 'Kapanışta sürpriz imza', 'Gece yarısı transferi'],
    b: ['Transfer döneminin son gününde {yeniKulup}, {oyuncu} ile anlaşarak kadrosunu tamamladı.',
        'Dönemin kapanmasına dakikalar kala evraklar federasyona ulaştı: {oyuncu} artık {yeniKulup:ın} oyuncusu.']
  }
};

// --- Sakatlık / ceza ---
D.news.injury = {
  short: { h: ['{kulup:da} {oyuncu} şoku', '{oyuncu} {gun} gün yok', '{oyuncu} kısa süre sahalardan uzak', '{kulup:a} kötü haber'],
    b: ['{kulup:ın} {mevki} oyuncusu {oyuncu}, {sakatlik} nedeniyle yaklaşık {gun} gün sahalardan uzak kalacak.', '{oyuncu}, {rakip} maçında yaşadığı {sakatlik} sonrası yapılan tetkiklerin ardından {gun} gün forma giyemeyecek.', 'Sağlık ekibinden yapılan açıklamada {oyuncu:ın} tedavisine başlandığı belirtildi. Oyuncunun {gun} gün içinde takıma dönmesi bekleniyor.'] },
  long: { h: ['{kulup:da} büyük kayıp: {oyuncu} sezonu kapattı', '{oyuncu} için kötü haber', '{oyuncu} ameliyat masasında', 'Uzun süreli yokluk: {oyuncu}', '{kulup:ı} yasa boğan sakatlık'],
    b: ['{oyuncu:ın} {sakatlik} teşhisi kesinleşti. Oyuncu ameliyat olacak ve {hafta} hafta forma giyemeyecek.', '{kulup}, sezonun kalanında {oyuncu:dan} yararlanamayacak. Takım arkadaşları oyuncuya sosyal medyadan destek mesajları gönderdi.', 'Teknik direktör {hoca}, {oyuncu:ın} sakatlığını "sezonun en ağır kaybı" olarak nitelendirdi.'] },
  return: { h: ['{oyuncu} sahalara döndü', 'Beklenen dönüş: {oyuncu}', '{kulup:a} {oyuncu} müjdesi', '{oyuncu} takımla çalıştı'],
    b: ['Uzun süredir sakatlığı nedeniyle forma giyemeyen {oyuncu}, takımla birlikte antrenmanlara başladı.', '{oyuncu:ın} {rakip} maçında kadroda yer alması bekleniyor. {hoca}: "Acele etmeyeceğiz."'] },
  crisis: { h: ['{kulup:da} sakatlık kâbusu', 'Revir doldu taştı', '{kulup:da} {sakatSayi} eksik', '{hoca:ın} kadro alarmı'],
    b: ['{kulup:da} sakatlık listesi uzuyor. Takımda şu anda {sakatSayi} oyuncu tedavi görüyor.', 'Art arda gelen sakatlıklar {hoca:ı} zor durumda bıraktı. Hafta sonu maçında altyapıdan oyuncular kadroya alınabilir.'] }
};
D.news.suspension = {
  h: ['{oyuncu} cezalı duruma düştü', '{oyuncu:a} {macSayisi} maç men cezası', 'PFDK kararı: {oyuncu} yok', '{kulup:a} disiplin darbesi', '{hoca:a} saha kenarı cezası', '{kulup:a} para cezası'],
  b: ['Profesyonel Futbol Disiplin Kurulu, {oyuncu:a} {macSayisi} maç men cezası verdi.', '{oyuncu}, gördüğü sarı kartla cezalı duruma düştü ve {rakip} maçında forma giyemeyecek.', 'Maç sonrası hakemlere yönelik açıklamaları nedeniyle {hoca:a} {macSayisi} maç saha kenarından uzaklaştırma ve para cezası verildi.', '{kulup}, taraftarlarının sahaya yabancı madde atması nedeniyle para cezasına çarptırıldı.']
};

// --- Yönetim ---
D.news.board = {
  support: { h: ['Başkandan {hoca:a} tam destek', '{baskan}: "{hoca} ile devam"', 'Yönetim arkasında', '{kulup:da} güven tazelendi'],
    b: ['{kulup} Başkanı {baskan}, teknik direktör {hoca:a} güvendiklerini açıkladı: "Hocamızın arkasındayız, sezonu birlikte tamamlayacağız."', 'Yönetim kurulu toplantısının ardından açıklama yapan {baskan}, "Kulis haberlerine itibar etmiyoruz" dedi.'] },
  ultimatum: { h: ['{hoca:a} son uyarı', '{kulup:da} ültimatom', 'Yönetim sabrı tükeniyor', '{hoca} için kritik altı maç', 'Başkandan sert mesaj'],
    b: ['{kulup} yönetiminin, teknik direktör {hoca:a} önümüzdeki altı maç için süre verdiği öğrenildi.', 'Başkan {baskan:ın} "Sonuçlar kabul edilemez" sözleri, {hoca:ın} koltuğunun sallandığı yorumlarına neden oldu.', 'Kulis bilgilerine göre {kulup} yönetimi, alternatif teknik direktör isimleriyle temasa geçti.'] },
  sacked: { h: ['{kulup:da} {hoca} dönemi sona erdi', '{kulup} hocasını gönderdi', 'Ayrılık resmileşti', '{hoca} görevden alındı', '{kulup:da} deprem'],
    b: ['{kulup}, kötü giden sonuçların ardından teknik direktör {hoca} ile yollarını ayırdığını açıkladı.', 'Kulüpten yapılan açıklamada {hoca:a} katkıları için teşekkür edildi. Takımı geçici olarak yardımcı antrenör çalıştıracak.', '{hoca}, {kulup:da} geçirdiği {macSayisi} maçlık sürecin ardından görevinden ayrıldı.'] },
  appointed: { h: ['{kulup:ın} yeni hocası {hoca}', '{kulup:da} {hoca} dönemi başladı', 'İmzalar atıldı: {hoca} {kulup:da}', '{hoca} göreve başladı'],
    b: ['{kulup}, teknik direktörlük görevine {hoca:ı} getirdi. Başkan {baskan}: "Hedefimiz {hedef}."', 'İmza töreninde konuşan {hoca}, "Bu kulübün hak ettiği yere gelmesi için gece gündüz çalışacağız" dedi.'] },
  budget: { h: ['{kulup:dan} transfer bütçesi açıklaması', 'Yönetim kesenin ağzını açtı', '{kulup:da} kemer sıkma dönemi', 'Bütçe belli oldu'],
    b: ['{kulup} yönetimi, yeni sezon için {ucret} transfer bütçesi ayırdığını açıkladı.', 'Mali tabloyu paylaşan {baskan}, "Harcamalarımızı gelirlerimizle dengelemek zorundayız" dedi.'] },
  financial: { h: ['{kulup:da} maaş krizi', 'Kasa boş, borç büyük', '{kulup} gelir peşinde'],
    b: ['{kulup:ın} oyunculara iki aylık maaş borcu bulunduğu öğrenildi.', 'Kulübün borç yükü, yönetimi yeni satışlara zorlayabilir.'] }
};

// --- Taraftar ---
D.news.fans = {
  protest: { h: ['Taraftardan sert protesto', 'Tribünlerden "istifa" sesleri', '{kulup} taraftarı tesisi bastı', 'Taraftar sabrı tükendi', 'Tribünler boş kaldı'],
    b: ['{kulup} taraftarları, kötü giden sonuçların ardından tesislerin önünde toplanarak yönetimi ve teknik heyeti protesto etti.', 'Maçın {dakika}. dakikasında tribünlerden yükselen "Yönetim istifa" sesleri dikkat çekti.', 'Taraftar grupları bir sonraki iç saha maçını boykot etme kararı aldı.'] },
  celebrate: { h: ['Şehir sokağa döküldü', 'Taraftardan coşkulu karşılama', 'Havalimanında izdiham', '{kulup} taraftarı gece boyu kutladı'],
    b: ['{kulup} taraftarları galibiyetin ardından şehrin meydanlarında sabaha kadar kutlama yaptı.', 'Takım otobüsü, binlerce taraftarın coşkulu karşılamasıyla tesislere ulaştı.'] },
  record: { h: ['Seyirci rekoru kırıldı', 'Kapalı gişe: {seyirci} taraftar', 'Tribünler tıklım tıklım'],
    b: ['{kulup} - {rakip} maçını {seyirci} taraftar izledi. Bu rakam, sezonun seyirci rekoru oldu.', 'Biletlerin dakikalar içinde tükendiği maçta stat tıklım tıklım doluydu.'] },
  choreo: { h: ['Tribünlerden dev koreografi', 'Taraftar şov yaptı'], b: ['Maç öncesi {kulup} taraftarlarının hazırladığı dev koreografi, sosyal medyada en çok konuşulan konu oldu.'] }
};

// --- Rakip hoca sözleri (haberde alıntı olarak) ---
D.news.rival = {
  pre: { h: ['{rakipHoca:dan} {kulup:a} gönderme', '{rakipHoca}: "{rakipSoz}"', 'Kenar savaşları başladı', '{rakipHoca} meydan okudu'],
    b: ['{rakip} teknik direktörü {rakipHoca}, {kulup} maçı öncesi yaptığı açıklamada "{rakipSoz}" dedi.', '{rakipHoca:ın} sözleri {kulup} cephesinde tepkiyle karşılandı.'] },
  quotes: {
    jibe: ['Onlar kâğıt üzerinde güçlü, biz sahada.', 'Bazı takımlar hakemle, biz futbolla kazanıyoruz.', 'Bütçeleri bizim on katımız, ama futbol bütçeyle oynanmıyor.', 'Onların hocası benim takımımı izlemeye vakit bulursa bir şeyler öğrenebilir.', 'Şanslı bir takım. Şans da bir yere kadar.', 'Sadece uzun top oynuyorlar. Bu futbol değil, voleybol.', 'Puan tablosuna bakın, gerisini söylemeye gerek yok.', 'Onlara saygım var, ama korkum yok.'],
    respect: ['Ligin en iyi organize olmuş takımlarından biri. Çok zor bir maç olacak.', 'Meslektaşımı tebrik ediyorum, takımına bir kimlik kazandırdı.', 'Onları yenmek için mükemmel bir maç çıkarmamız gerekiyor.'],
    afterLossToUs: ['Hakem kararları maçın kaderini belirledi. Daha fazlasını söylemeyeceğim.', 'Bugün daha iyi olan kazandı. Tebrik ederim.', 'İkinci yarıda oyundan düştük, bunun bedelini ödedik.', 'Bir pozisyon, bir gol. Futbol bazen böyle.'],
    afterWinVsUs: ['Planımız tıkır tıkır işledi. Rakibin bütün silahlarını elinden aldık.', 'Onları kendi sahalarında boğduk. Bu galibiyet bize özgüven verecek.', 'Kâğıt üzerinde favori onlardı. Saha başka şey söyledi.', 'Rakibin hocasına söyleyeceğim tek şey var: Puan tablosuna bir daha baksın.']
  }
};

// --- Ödüller ---
D.news.award = {
  potm: { h: ['Ayın oyuncusu {oyuncu}', '{oyuncu:a} ayın oyuncusu ödülü', '{ay} ayının yıldızı {oyuncu}', 'Ödül {oyuncu:ın}'],
    b: ['{kulup:ın} {mevki} oyuncusu {oyuncu}, {ay} ayında gösterdiği performansla ligin ayın oyuncusu ödülüne layık görüldü. Oyuncu bu süreçte {golSayisi} gol attı.', '{oyuncu}, ödülünü aldıktan sonra yaptığı açıklamada "Bu ödül takım arkadaşlarımın" dedi.', 'Taraftar oylamasında da birinci sıraya yerleşen {oyuncu}, rakiplerini geride bıraktı.'] },
  pots: { h: ['Sezonun oyuncusu {oyuncu}', 'Ligin en iyisi {oyuncu}', '{oyuncu} zirvede: Yılın oyuncusu', 'Muhteşem sezon, hak edilmiş ödül'],
    b: ['{oyuncu}, {golSayisi} gol ve {asist} asistle tamamladığı sezonun ardından ligin en iyi oyuncusu seçildi.', 'Sezon boyunca istikrarlı bir grafik çizen {oyuncu}, oylamada büyük farkla birinci oldu.'] },
  young: { h: ['Yılın genç oyuncusu {oyuncu}', 'Geleceğin yıldızı {oyuncu}', 'Gençlerin en iyisi {oyuncu}'],
    b: ['{yas} yaşındaki {oyuncu}, ligin en iyi genç oyuncusu ödülünü aldı.', 'Sezon başında kimsenin tanımadığı {oyuncu}, sezon sonunda ligin en çok konuşulan isimlerinden biri oldu.'] },
  topScorer: { h: ['Gol kralı {oyuncu}', 'Krallık {oyuncu:ın}', '{oyuncu} gol krallığına uzandı'],
    b: ['{oyuncu}, attığı {golSayisi} golle sezonu ligin gol kralı olarak tamamladı.', 'Gol krallığı yarışını son haftada kazanan {oyuncu}, "Bu golleri ailem ve taraftarlarımız için attım" dedi.'] },
  manager: { h: ['Ayın teknik direktörü {hoca}', '{hoca:a} ayın hocası ödülü'],
    b: ['{kulup:ı} {ay} ayında yenilgisiz geçiren {hoca}, ayın teknik direktörü seçildi.'] }
};

// --- Rekorlar ---
D.news.record = {
  h: ['Tarihe geçti: {rekor}', 'Rekor kırıldı!', '{oyuncu:dan} tarihî performans', '{kulup:dan} rekor üstüne rekor', 'Yılların rekoru {oyuncu:a} yenik düştü', 'Bu rekor kolay kırılmaz'],
  b: ['{oyuncu}, {rekor} rekorunu kırarak kulüp tarihine adını altın harflerle yazdırdı.', '{kulup}, {rekor} ile ligin yeni rekorunu kırdı. Önceki rekor {yil} yılından bu yana kırılamamıştı.', '{oyuncu}, {yas} yaşında {rekor} ile ligin en genç rekortmeni oldu.', 'Maçın ardından kulüp tarafından {oyuncu:a} anısına özel bir plaket verildi.']
};

// --- Derbi öncesi ---
D.news.derbyBuild = {
  h: ['Şehir derbiye kilitlendi', 'Derbi ateşi yandı', '{derbi} öncesi son durum', 'Derbinin şifreleri', 'Gözler {stat:da}', 'Büyük gün geldi çattı', '{derbi} öncesi kenar savaşları', 'Derbi haftası: Biletler tükendi', 'Derbide kim güler?', 'Derbi öncesi iki takımda da eksikler var'],
  b: ['Şehir, hafta sonu oynanacak {derbi} için nefesini tuttu. Biletler satışa çıktıktan dakikalar sonra tükendi.', '{kulup} ile {rakip} arasındaki derbi öncesi iki takımın da sakat ve cezalı oyuncuları belli oldu.', 'Son beş derbide {kulup} {galibiyetSayisi} galibiyet aldı. İstatistikler {kulup:dan} yana olsa da derbiler istatistik dinlemez.', '{hoca} ve {rakipHoca}, derbi öncesi birbirine gönderme yapmaktan kaçınmadı.', 'Derbi öncesi iki kulübün yönetimleri de taraftarlarına sükûnet çağrısı yaptı.', 'Güvenlik güçleri derbi için {sayi} polis görevlendirdi.']
};

// --- Şampiyonluk / küme ---
D.news.title = {
  race: { h: ['Zirvede nefes kesen yarış', 'Şampiyonluk yarışı kızıştı', 'Zirvede fark {fark} puan', '{kulup} liderliği bırakmıyor', 'Zirvede el değiştirdi', 'Şampiyonluğa {kalanMac} adım', 'Yarış son haftaya kaldı'],
    b: ['Ligin bitimine {kalanMac} hafta kala {kulup} ile {rakip} arasındaki fark {fark} puana indi.', 'Zirve yarışında kritik virajlar başlıyor. {kulup:ın} kalan fikstürü kâğıt üzerinde daha avantajlı görünüyor.', '{kulup}, rakibinin puan kaybını değerlendirerek liderlik koltuğuna oturdu.'] },
  champion: { h: ['Şampiyon {kulup}!', '{kulup} şampiyonluğunu ilan etti', '{lakap} zirvede!', 'Kupa {kulup:ın}, şehir sokakta', 'Yıllar sonra gelen zafer', 'Taç {kulup:ın} başında'],
    b: ['{kulup}, {kalanMac} hafta kala şampiyonluğunu ilan etti. Taraftarlar şehrin dört bir yanında kutlama yaptı.', 'Şampiyonluk kupası, son maçın ardından düzenlenen törenle sahibini buldu. {hoca}: "Bu kupa bu şehrin."', '{kulup:ın} bu şampiyonluğu kulüp tarihindeki {sayi}. şampiyonluk olarak kayıtlara geçti.'] },
  slip: { h: ['Zirvede kritik kayıp', '{kulup} liderliği kaptırdı', 'Şampiyonluk yolunda yara', 'Zirve yarışında ağır darbe'],
    b: ['{kulup:ın} puan kaybı şampiyonluk yarışında dengeleri değiştirdi.', '{kulup}, kritik maçta aldığı sonuçla zirve yarışında geriye düştü.'] }
};
D.news.relegation = {
  fight: { h: ['Ligde kalma savaşı', '{kulup} için alarm zilleri', 'Kader maçı', 'Düşme hattında nefes kesen yarış', '{kulup} tehlike bölgesinde', 'Her maç final'],
    b: ['{kulup}, aldığı sonuçla düşme hattının {fark} puan {~gerisine düştü|önüne çıktı}.', 'Ligde kalma mücadelesi veren {kulup} için kalan {kalanMac} maç hayati önem taşıyor.', '{kulup} ve {rakip} arasındaki altı puanlık maç, ligde kalma yarışında belirleyici olacak.'] },
  relegated: { h: ['{kulup} küme düştü', 'Acı veda: {kulup} bir alt ligde', '{kulup:da} hüzünlü son', 'Gözyaşlarıyla gelen düşüş'],
    b: ['{kulup}, aldığı mağlubiyetle matematiksel olarak küme düştü.', 'Maçın ardından oyuncular uzun süre sahada oturdu. Taraftarlar ise takımlarını alkışlarla uğurladı.', 'Başkan {baskan}: "Bu kulüp daha önce de düştü ve daha güçlü döndü. Bir yıl sonra yine buradayız."'] },
  survived: { h: ['{kulup} ligde kaldı!', 'Son haftada büyük kurtuluş', '{kulup} derin bir nefes aldı', 'Mucize gerçekleşti'],
    b: ['{kulup}, son haftada aldığı galibiyetle ligde kalmayı başardı.', 'Sezon boyunca düşme hattında mücadele eden {kulup}, kader maçını kazanarak ligde kalmayı garantiledi.'] },
  promoted: { h: ['{kulup} üst ligde!', 'Büyük lig hasreti bitti', '{kulup} şampiyon olarak yükseldi'],
    b: ['{kulup}, sezonu ilk sırada tamamlayarak bir üst lige yükseldi.', 'Yükselme sevinci yaşayan {kulup:ın} taraftarları gece boyunca kutlama yaptı.'] }
};

// --- Altyapı ---
D.news.youth = {
  debut: { h: ['{oyuncu} ilk kez sahada', 'Altyapıdan bir yıldız: {oyuncu}', '{yas} yaşında profesyonel ilk maç', 'Genç {oyuncu} sahneye çıktı'],
    b: ['{kulup} altyapısından yetişen {yas} yaşındaki {oyuncu}, {rakip} maçıyla profesyonel kariyerindeki ilk maçına çıktı.', 'Genç oyuncu, maç sonunda "Çocukluğumun hayaliydi, ailem tribündeydi" dedi.'] },
  firstGoal: { h: ['{oyuncu:dan} ilk gol', 'Altyapının gururu {oyuncu} golle tanıştı', 'İlk golün heyecanı'],
    b: ['{yas} yaşındaki {oyuncu}, {rakip} ağlarına gönderdiği golle profesyonel kariyerindeki ilk golünü attı.', 'Golün ardından gözyaşlarını tutamayan {oyuncu}, sevincini tribündeki ailesiyle paylaştı.'] },
  breakthrough: { h: ['Bir yıldız doğuyor: {oyuncu}', '{oyuncu} Avrupa\'nın radarında', 'Herkes {oyuncu:ı} konuşuyor', '{kulup:ın} genç cevheri'],
    b: ['{yas} yaşındaki {oyuncu}, bu sezon gösterdiği performansla Avrupa\'nın önde gelen kulüplerinin dikkatini çekti.', 'Altyapıdan yetişen {oyuncu}, kısa sürede {kulup:ın} vazgeçilmez isimlerinden biri hâline geldi.', 'Teknik direktör {hoca}, {oyuncu} için "Onu şımartmayalım, ama yeteneği gerçek" dedi.'] },
  contract: { h: ['{oyuncu} ilk profesyonel sözleşmesini imzaladı', '{kulup} genç yeteneğini bağladı'],
    b: ['{kulup}, altyapıdan yetişen {oyuncu} ile {sure} yıllık profesyonel sözleşme imzaladı.'] },
  intake: { h: ['Yeni altyapı grubu tanıtıldı', '{kulup:ın} yeni nesli', 'Altyapıya taze kan'],
    b: ['{kulup} altyapısına bu yıl {sayi} yeni oyuncu katıldı. Kulüp yetkilileri grubun en dikkat çekeninin {oyuncu} olduğunu belirtti.'] }
};
D.news.manager = { // menajerin (oyuncunun) kariyer haberleri
  hired: { h: ['{kulup:ın} yeni teknik direktörü {hoca}', '{hoca} {kulup:a} imzayı attı', '{kulup:da} yeni dönem'], b: ['{kulup}, teknik direktörlük görevine {hoca:ı} getirdi. Başkan {baskan}: "Hedefimiz {hedef}."', '{hoca}, imza töreninde "Bu kulübün tarihine yakışır bir takım kuracağız" dedi.'] },
  resigned: { h: ['{hoca} istifa etti', '{hoca} görevi bıraktı'], b: ['{kulup} teknik direktörü {hoca}, görevinden istifa ettiğini açıkladı.'] },
  rejected: { h: ['{hoca:dan} {kulup:a} ret', '{hoca}, {kulup:ın} teklifini geri çevirdi'], b: ['{hoca}, {kulup:ın} teknik direktörlük teklifini geri çevirdi.'] },
  poached: { h: ['{hoca} yeni kulübüne geçiyor', '{hoca} için büyük transfer'], b: ['{eskiKulup} teknik direktörü {hoca}, {kulup} ile anlaştı ve görevinden ayrıldı.'] }
};

// ---------------------------------------------------------------------
// 5.7 TARAFTAR PAYLAŞIMLARI (sosyal medya) — kısa, gerçekçi, çeşitli. Değişkenler: kulup, kisa (kulübün kısa adı), rakip, skor, oyuncu, golcu, hoca, hocaSoyad, etiket (#…), rakipEtiket, dakika, sira, seri, yeniOyuncu, ucret
// ---------------------------------------------------------------------
D.fans = {
  bigWin: ['{skor}! Bu takım uçuyor, {hocaSoyad} hocam ellerine sağlık {etiket}', 'Böyle bir {kisa} izlemeyeli çok olmuştu. Ağladım resmen.', '{rakip} sahaya çıktı mı? Ben görmedim 😄', 'Yıllar sonra bir maçın bitmesini istemedim. {skor} {etiket}', 'Gol saymayı bıraktım, sadece bağırıyorum.', 'Bu oyunu her hafta oynasak lig biter. Bu kadar net.', '{golcu} sen nesin ya. Nesin!', 'Komşular şikâyet etti, umurumda değil. {skor}!'],
  win: ['3 puan cepte. Zor maçtı ama karakter var bu takımda. {etiket}', 'Galibiyet galibiyettir, devam {etiket}', '{golcu} yine sahnede. Kral oyuncu.', 'Kazandık ama ikinci yarı kalbimi yordu, haberiniz olsun.', 'Oyun eh işte ama puan tablosuna oyun yazılmıyor. Devam.', 'Pazar keyfi tamam. Sırada {sonrakiRakip} var.', 'Defans bugün duvardı. Herkes forvetleri konuşacak ama asıl iş arkada bitti.'],
  lateWin: ['{dakika}. DAKİKAA! Kalbim yerinden çıktı!', 'Bu takım ölmeden ölmüyor abi. {etiket}', 'Maçı kapatıp yatacaktım, iyi ki kapatmamışım.', 'Son dakika golleri başka güzel. {golcu} seni seviyoruz!', 'Biri bana doktor çağırsın. Sonra bir daha izleyeyim golü.'],
  draw: ['{rakip} ile {skor}. Kazanabileceğimiz bir maçtı, değişiklikler geç geldi.', 'Bir puan da puandır diyeceğim ama diyemiyorum {hocaSoyad} hocam.', 'Beraberlik… Oyun var, skor yok.', 'Kaleci bugün kahraman oldu, bizimkiler değil onunki.', 'Seksen dakika baskı, bir pozisyon. Böyle olmaz.', 'Deplasmanda bir puan kötü değil, sakin olun millet.'],
  loss: ['{rakip} karşısında {skor}. Bu kadroyla bu oyun kabul edilemez. {etiket}', '{hocaSoyad} hocam bu taktik ne? Oyuncular sahada kaybolmuş durumda.', 'Yenildik ama takımın arkasındayız. Haftaya toparlanırız {etiket}', 'Bu takım her hafta aynı golü yiyor. Aynı golü!', 'Kanat beklerimiz hücumda yok, savunmada hiç yok. Kusura bakmayın.', 'Maçı izlemedim, skoru gördüm, iyi ki izlememişim.', 'Yine mi? Gerçekten yine mi?'],
  bigLoss: ['{skor}… Yönetim artık bir şey söylemeli. #{hocaSoyadEtiket}Out', 'Utanç verici bir mağlubiyet. Bu formayı taşıyamıyorsanız bırakın.', 'Bu skoru hak etmedik desem yalan olur. Kötü günler.', 'Televizyonu kapattım, kanal değiştirmedim, direkt kapattım.', 'Yarın işe gideceğim ve {rakip:lı} müdürümün yüzüne bakacağım. Teşekkürler {kisa}.', 'Ben bu takım için 600 kilometre yol geldim. Bu muydu?', 'Hocanın gitmesi lazım, oyuncuların da yarısının.'],
  derbyWin: ['ŞEHİR BİZİM! {etiket}', 'Derbi kazanmanın tadı hiçbir şeye benzemiyor. {skor}!', '{rakip} taraftarı nerede? Ses yok 😂', 'Yarın işe gitmek bu kadar güzel olmamıştı hiç.', 'Bir yıl bu maçla geçinirim, teşekkürler çocuklar.', '{golcu} derbinin kralı. Tartışmaya kapalıdır.', 'Babam bu maçı görseydi… Bugün senin için kazandık baba.'],
  derbyLoss: ['Derbide bu isteksizlik olmaz. Hiçbir şekilde olmaz.', 'Bir yıl boyunca {rakip} taraftarının yüzüne nasıl bakacağız?', 'Derbiyi kaybetmek başka acıtıyor. Uyuyamayacağım.', 'Ben bu maç için iki gün izin almıştım. İki gün!', 'Rövanşta görüşürüz. Unutmayacağız.', 'Telefonumu kapattım, kimse yazmasın.'],
  transferIn: ['{yeniOyuncu} geldi! Hoş geldin kral {etiket}', 'Bu transfer için yönetimi tebrik ediyorum. Sonunda!', '{ucret} mi? Değer, her kuruşuna değer.', '{yeniOyuncu:ın} videolarını izledim, sağ kanadımız şenlenecek.', 'Hoş geldin {yeniOyuncu}. Bu forma ağırdır, hakkını ver.', 'Sağlık kontrolünü geçsin de... Bu kulüpte her şey olur.', '{ucret} bonservis, üstüne maaş... Umarım yönetim ne yaptığını biliyordur.'],
  transferOut: ['{oyuncu:ı} satmak mı? Bu kulübün kimliği satıldı.', 'Teşekkürler {oyuncu}. Hep kalbimizdesin.', '{ucret:a} {oyuncu} gider mi? Ucuz gitti, çok ucuz.', 'Yönetim parayı aldı, biz de üzüntüyü aldık. Hayırlı olsun.', 'Yerine kim gelecek? Bunu sormak çok mu zor?', 'Gitmek isteyeni tutmayalım. Kimse kulüpten büyük değil.'],
  rumour: ['{oyuncu} gelirse sezon biletimi şimdiden yeniliyorum.', 'Her yaz aynı film: Adı geçiyor, başka takıma gidiyor.', 'Kaynak? Kaynak ne? Bu hesap geçen hafta da Messi geliyor demişti.', 'Gelsin gelmesin bilmiyorum ama bu kadar bekletmek ayıp.', 'Yönetim açıklama yapsın artık, saatlerdir F5 yapıyorum.'],
  managerOut: ['#{hocaSoyadEtiket}Out artık bu iş bitti.', '{hocaSoyad} hocam teşekkürler ama yolun sonu.', 'Bu hoca bu takımı düşürür, söyleyeyim de kayıtlara geçsin.', 'Kenarda kollarını kavuşturup izliyor. Bir şey yap hocam, bir şey!', 'Hocayı değiştirmek çözüm değil ama bu hocayla da çözüm yok.', 'Yönetim ne bekliyor, küme düşmeyi mi?'],
  managerIn: ['Yeni hocamıza hoş geldin diyoruz. Sabırlı olacağız. Biraz.', '{hocaSoyad} hoca geldi, umutlar tazelendi {etiket}', 'Bu hocanın eski takımındaki maçlarını izledim, önde basan takım istiyor. Tam bize göre.', 'İlk maçtan yargılamayalım lütfen. Lütfen!'],
  managerPraise: ['{hocaSoyad} bu takıma kimlik kazandırdı. Oyun planı net.', '#{hocaSoyadEtiket}Kalsın diyenler burada mı?', 'Taktik dahisi demeyeceğim ama değişiklikleri bugün şahaneydi.', 'Bu hoca gelmeden önce bu kadroyla kimse ilk beşi hayal edemezdi.'],
  youth: ['{oyuncu} daha {yas} yaşında. Bu çocuğa sahip çıkın!', 'Altyapıdan oyuncu çıkınca başka seviniyorum ya.', '{oyuncu} kulüp efsanesi olacak, bu tweeti saklayın.', 'Bu çocuğu Avrupa\'ya ucuza satarsanız size küserim yönetim.', 'İlk maçında böyle oynayan çocuk otuzunda ne yapar düşünemiyorum.'],
  injury: ['{oyuncu} sakatlandı ya... Sezon bitti bizim için.', 'Geçmiş olsun {oyuncu}, güçlü dön.', 'Her sezon aynı hikâye: En formda oyuncumuz sakatlanıyor.', 'Sağlık ekibine de bakmak lazım artık, bu kadar sakatlık normal değil.'],
  referee: ['Bu hakem bu maçı nasıl yönetiyor? VAR ne için var?', 'Penaltı değil diyen gözlerini muayene ettirsin.', 'Hakemle değil, sistemle oynuyoruz.', 'Tekrar izledim. Bir daha izledim. Hâlâ anlamadım.', 'Hakem bugün kariyerinin maçını çıkardı. Ev sahibi formasıyla.'],
  title: ['Şampiyonluk kokusu geliyor {etiket}', 'Sakin olun, daha {kalanMac} maç var. Ben sakin değilim ama siz olun.', 'Zirvede {fark} puan fark. Bu sene bizim sene.', 'Fikstüre bakıp bakıp hesap yapıyorum. Matematik öğretmenim görse gurur duyardı.', 'Her hafta final. Kalp kaldırmıyor ama başka türlüsünü de istemem.'],
  champion: ['ŞAMPİYON {!kisa}! ŞAMPİYON!', 'Yıllardır bu anı bekliyordum. Gözyaşlarımı tutamıyorum.', 'Babamın elini tutup stattan çıktığım o çocuk bugün kupayı gördü. Teşekkürler {kisa}.', 'Kimse bize inanmıyordu. Şimdi herkes bize bakıyor {etiket}', 'Bu kadro, bu hoca, bu taraftar. Hak edilmiş şampiyonluk.'],
  relegation: ['Düşme hattındayız ve kimse bir şey söylemiyor.', 'Her maç final. Tribünler doluyor, sahada da ruh görmek istiyoruz.', 'Bu kulüp düşmez, düşemez. Düşürmeyiz.', 'Küme düştük. Ama ben yine kombine alacağım, çünkü burası benim kulübüm.'],
  cupWin: ['Kupa geliyor! KUPA GELİYOR!', 'Dev avcısı {kisa}! {etiket}', 'Kupada hikâye yazıyoruz. Sıradaki kim?'],
  cupExit: ['Alt ligden bir takıma elenmek... Bunu da gördük.', 'Kupa defteri kapandı. Hiç değilse lige odaklanırız (diye kendimi kandırıyorum).', 'Rotasyon dediler, rezalet oldu.'],
  preMatch: ['Bugün kazanırsak zirveyle fark kapanıyor. Hadi {kisa}!', 'Maç günü. Atkı hazır, sesimiz hazır. {etiket}', 'İlk 11 açıklandı, {oyuncu} yine yok mu? Hocam nedir bu inat?', 'Bugün {rakip:ı} yenemezsek kimi yeneceğiz?', 'Statta tek bir boş koltuk olmasın arkadaşlar.'],
  derbyPre: ['DERBİ HAFTASI! Uyku yok, iş yok, sadece derbi.', 'Bu hafta {rakip:lı} arkadaşlarımla konuşmuyorum, kusura bakmayın.', 'Derbi kazanılmaz, alınır! {etiket}', 'Derbi öncesi bu sessizlik… Fırtına öncesi sessizlik.'],
  rivalTaunt: ['{skor}! {kisa} taraftarı nerede? 😂', '{kisa} bugün sahada yoktu. Kolay maç.', 'Teşekkürler {kisa}, puanlar için.', 'Bu {kisa} ile şampiyonluk mu? Güldürmeyin.'],
  rivalRespect: ['{kulup} şanslı galibiyet aldı, hakem de yardım etti. Haftaya görüşürüz.', 'Bugün bizim günümüz değildi. Tebrikler {kisa}.', 'Kabul edelim, bugün daha iyi oynadılar.']
};
D.fanNames = { first: ['Emre', 'Burak', 'Can', 'Deniz', 'Mert', 'Selin', 'Ece', 'Kaan', 'Onur', 'Zeynep', 'Baran', 'Cem', 'Ozan', 'İrem', 'Tolga', 'Elif', 'Serkan', 'Gamze', 'Umut', 'Berk', 'Cansu', 'Furkan', 'Melis', 'Yusuf', 'Hande', 'Doruk', 'Aslı', 'Batuhan'],
  last: ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Aydın', 'Arslan', 'Doğan', 'Kurt', 'Özkan', 'Koç', 'Polat', 'Erdem', 'Güneş', 'Tekin', 'Yavuz', 'Kılıç', 'Aksoy'],
  handle: ['{slug}_tribun', '{slug}cu_{num}', '{slug}askina', 'kale_arkasi_{slug}', '{slug}lu{num}', 'tribun_sesi_{num}', '{ad}{slug}', '{ad}_{soyad}{num}', 'ofsayt{ad}', 'forma{num}_{slug}', '{slug}_gundem', 'deplasmanci{num}', 'eski_kombineci', '{ad}.{soyad}'],
  display: ['{kisa} Tribün', '{kisa} Gündem', '{kisa} Sevdası', '{kisa} Ultras', '{kisa} Haber', '{kisa} Sesi', 'Kale Arkası', 'Deplasmancı', 'Kombine Sahibi', '{ad} {soyad}', '{ad} {soyad}', '{ad} | {kisa}'] };

// ---------------------------------------------------------------------
// 5.8 PAZARLIK DİYALOĞU — menajer (ajan), satıcı kulüp direktörü, oyuncunun kendisi, imza töreni
// değişkenler: oyuncu, menajer, kulup (bizim), satici (satan kulüp), maas, ucret, sure, rol, imza (imza parası), madde (serbest kalma), rakipTeklif (başka kulüp)
// ---------------------------------------------------------------------
D.nego = {
  agentOpen: {
    hot: ['{menajer}, {oyuncu:ın} menajeriyim. Açık konuşayım: Müvekkilim {kulup} projesine çok sıcak bakıyor. Doğru şartlarla bu iş bu hafta biter.', 'Merhaba, {menajer}. {oyuncu} sizin kulübünüzü yıllardır takip ediyor. Gelin, kimseyi yormadan anlaşalım.', '{oyuncu} bu formayı giymek istiyor. Bunu bilerek masaya oturuyorum; sizden de aynı iyi niyeti bekliyorum.'],
    warm: ['{menajer}, {oyuncu:ı} temsil ediyorum. Kulübünüzü ciddi bir seçenek olarak görüyoruz ama masada tek siz değilsiniz.', 'Müvekkilim ilgili. Ama ilgi, şartları görmeden heyecana dönüşmez.', 'Projenizi dinledik, beğendik. Şimdi rakamları konuşalım.'],
    cool: ['Dürüst olayım: {oyuncu} henüz karar vermiş değil. Başka kulüplerle de görüşüyoruz.', '{menajer}. Vaktimiz kısıtlı, o yüzden direkt söyleyeyim: Beklentimiz yüksek.', 'Müvekkilim bu transfere sıcak değil. Ama iyi bir teklif fikrini değiştirebilir.'],
    cold: ['Toplantıyı kabul ettik çünkü kulübünüze saygımız var. Ama {oyuncu:ın} kafasında başka bir hedef var.', 'Açık konuşacağım: Bu hamle müvekkilimin kariyer planında yok. Beni ikna etmeniz gerekecek, hem de çok.']
  },
  agentDemand: ['Haftalık {maas}, {sure} yıllık sözleşme ve {rol} rolü. Bunlar konuşulabilir şeyler değil, başlangıç noktası.', 'İmza parası olarak {imza} istiyoruz. Müvekkilim başka yerde bunun iki katını alır.', 'Serbest kalma maddesi olmazsa imza da olmaz. {madde} civarı bir rakam makul.', 'Rol önemli. {oyuncu} kulübede beklemek için kariyerinin en iyi yıllarını harcamaz.', 'Maaş bir yana, müvekkilimin ailesi için konut ve okul desteği de masada olmalı.', 'Komisyonum sabittir. Bunu tartışmak toplantının havasını bozar.'],
  agentCounter: ['Yaklaştık ama henüz orada değiliz. Şu şartlarla imzaya hazırız: {karsiTeklif}.', 'Bu teklif konuşulabilir. Birkaç noktada daha adım atarsanız el sıkışırız.', 'Fena değil. Yine de beklentimizin biraz altında. Ortada buluşalım: {karsiTeklif}.', 'Size bir iyilik yapayım: Maaşta biraz inerim, imza parasında ısrar ederim. Anlaşalım mı?', 'Müvekkilimi aradım. Son rakamımız şu: {karsiTeklif}. Bunun altına inersem işimi yapmamış olurum.'],
  agentFar: ['Bu teklif beklentimizin çok uzağında.', 'Açıkçası bunu ciddi bir teklif olarak görmüyoruz.', 'Bu rakamlarla konuşmaya devam etmemiz zor.', 'Bu teklifi müvekkilime iletmeye utanırım.', 'Sanırım yanlış oyuncuyu konuşuyoruz. {oyuncu} bu seviyenin oyuncusu değil.', 'Saygısızlık etmek istemem ama bu rakamla altyapı oyuncusu alırsınız.'],
  agentThreat: ['Size dürüst olayım: {rakipTeklif} masada ve daha cömert. Yarın akşama kadar vaktiniz var.', 'Bu görüşmeyi uzatırsak müvekkilim sabrını kaybedecek. O zaman konuşacak bir şey kalmaz.', 'Bir tur daha böyle geçerse kalkıp gideceğim.', 'Telefonum çalıyor ve arayan sizin rakibiniz. Açmamı ister misiniz?', 'Son bir şans veriyorum. Sonrasında {oyuncu:ın} adını başka bir kulübün formasıyla göreceksiniz.'],
  agentWalk: ['Burada bitiyor. Size iyi şanslar.', 'Görüşmeyi sonlandırıyorum. Müvekkilim başka bir projeye yöneliyor.', '{menajer} masadan kalktı: "Bize saygı gösterilmedi."', 'Kusura bakmayın, bu noktadan sonra devam etmenin anlamı yok.', 'Kapıyı açık bırakıyorum ama bu şartlarla bir daha çalmayın.'],
  agentAccept: ['Tamam, anlaştık. Elinizi sıkıyorum.', 'Bu şartlar bizim için uygun. Hayırlı olsun.', 'Anlaştık. Müvekkilim çok mutlu olacak.', 'Zor bir pazarlıktı, ikimiz de bir şeyler bıraktık. Demek ki doğru yerdeyiz.', 'Kalemi verin. Bu iş bitmiştir.'],
  collapse: ['Kulüpler anlaştı ama oyuncu tarafı son anda geri adım attı.', 'Sağlık kontrolünde çıkan sorun her şeyi değiştirdi.', 'Menajerin son dakika talepleri transferi çıkmaza soktu.', '{oyuncu}, ailesini ikna edemediğini söyleyerek transferden vazgeçti.', 'Başka bir kulübün son dakika teklifi masayı devirdi.'],
  directorOpen: ['{satici} olarak {oyuncu:ı} satma niyetimiz yok. Ama teklifinizi dinlemeye hazırız.', '{oyuncu} bizim için önemli bir oyuncu. Ciddi bir teklif bekliyoruz, ciddi.', 'Masaya oturduk, bu bir başlangıç. Rakamı duyalım.'],
  directorReject: ['{oyuncu} satılık değil. Bu rakamlarla masaya oturmayız.', 'Bu teklif oyuncunun değerini yansıtmıyor. Reddediyoruz.', 'Teklifiniz için teşekkürler ama yönetim kurulumuz bunu görüşmeyi bile gerekli görmedi.', 'Bu fiyata bizim oyuncumuzu değil, bir hayalini satın alabilirsiniz.'],
  directorCounter: ['Teklifinizi yetersiz bulduk. Bizim rakamımız {ucret}. Bunun altında konuşamayız.', 'Yaklaşıyoruz. {ucret} ve gelecekteki satıştan pay ile anlaşabiliriz.', 'Bonservis tamam, ama ödeme planı bizim için önemli. Peşinat artmalı.'],
  directorAccept: ['Teklifinizi kabul ediyoruz. Oyuncuyla kişisel şartları görüşebilirsiniz.', 'Anlaştık. {oyuncu:a} yeni kulübünde başarılar dileriz.', 'İyi bir anlaşma oldu, iki taraf için de. Hayırlı olsun.'],
  directorNotForSale: ['Kaptanımızı satmayacağız. Bu bir para meselesi değil.', 'Taraftarımız bunu affetmez. Konuşacak bir şey yok.', '{oyuncu} bu kulübün geleceği. Gelecek satılmaz.'],
  playerCall: ['Hocam, sizinle konuşmak istedim. Projeniz beni heyecanlandırıyor ama ailem için güvence lazım.', 'Açık konuşacağım hocam: Oynamak istiyorum. Bana forma sözü verirseniz rakamlar ikinci planda.', 'Şampiyonluk için mi kuruluyorsunuz, yoksa ligde kalmak için mi? Bunu bilmem lazım.', 'Sizin oyun anlayışınızı izledim hocam. Benim gibi bir oyuncuya ihtiyacınız olduğunu görüyorum.'],
  renewOpen: {
    loyal: ['{oyuncu} kulüpte kalmak istiyor. Bunu bilin, ama bu iyi niyeti suiistimal etmeyin.', 'Müvekkilim bu forma için çok şey feda etti. Şimdi kulübün karşılık vermesini bekliyoruz.'],
    unsure: ['Müvekkilim seçeneklerini değerlendiriyor. Sözleşme bittiğinde masada pek çok teklif olacak.', 'Kalmak da gitmek de mümkün. Kararı sizin teklifiniz verecek.'],
    leaving: ['Müvekkilim gelecek planlarından emin değil. Açıkçası ayrılmaya daha yakın.', 'Bonservissiz ayrılmak da bir seçenek. Bunu da bilerek konuşalım.']
  },
  staffOpen: ['Teklifiniz için teşekkürler, {kulup} gibi bir kulüpte çalışmak isterim.', 'Görüşmeye açığım ama acele etmiyorum. Başka projeler de var.', 'Açık konuşayım, şu an başka seçeneklerim de var. Beni ikna etmeniz gerekecek.', 'Sizin gibi bir hocanın ekibinde olmak benim için ayrıcalık olur.'],
  // imza töreni sözleri — haberlerde {imzaSozu} olarak kullanılabilir
  signing: {
    star: ['Bu kulübü şampiyon yapmak için geldim. Başka hiçbir şeyi düşünmüyorum.', 'Taraftarın sevgisini daha havalimanında hissettim. Onları mahcup etmeyeceğim.', 'Bu forma ağırdır, biliyorum. Omuzlarım bu ağırlığa hazır.', 'Bütün kariyerim boyunca bu anı bekledim. Kupalarla anılmak istiyorum.'],
    young: ['Bu kulüpte büyümek istiyorum. Hocamın güvenini boşa çıkarmayacağım.', 'Hayalim gerçek oldu. Ailem çok mutlu.', 'Burada öğrenecek çok şeyim var. Ağabeylerimden her gün bir şey kapacağım.', 'Genç olmam beni durdurmaz. Sahada konuşacağım.'],
    veteran: ['Kariyerimin bu döneminde doğru projeyi seçtim. Tecrübemi gençlere aktarmak istiyorum.', 'Son durağım mı? Bunu kupalar söyleyecek.', 'Yaş sadece bir sayı. Bunu sahada göstereceğim.'],
    returning: ['Eve döndüm. Bu kulüp benim evim.', 'Gittiğimde de söylemiştim: Bir gün döneceğim. Bugün o gün.', 'Taraftar beni hiç unutmadı. Ben de onları unutmadım.'],
    fromRival: ['Geçmişte nerede oynadığım önemli değil. Artık bu formanın askeriyim.', 'Taraftarın şüphelerini anlıyorum. Onları sahada ikna edeceğim.', 'Bu karar kolay olmadı ama yüreğim beni buraya getirdi.'],
    general: ['Burada olmaktan çok mutluyum. Bir an önce sahaya çıkmak istiyorum.', 'Hocam beni istedi, ben de bu güvene karşılık vereceğim.', 'Kulübün projesi beni çok etkiledi. Doğru yerdeyim.', 'İlk maçı iple çekiyorum. Taraftarımızla buluşmak için sabırsızlanıyorum.', 'Bu kulübün tarihine bir satır eklemek istiyorum.']
  },
  boardOnSigning: ['Başkan {baskan}: "{oyuncu} bu kulübün yeni dönemindeki ilk adım."', 'Başkan {baskan}: "Taraftarlarımıza söz vermiştik, sözümüzü tuttuk."', 'Başkan {baskan}: "Bu transfer, kulübümüzün hedeflerinin bir göstergesidir."']
};

// gazeteciler (kurgusal)
D.reporters = { outlets: ['Tribün Gazetesi', 'Gol Hattı TV', 'Futbol Ekspres', 'Orta Saha Dergisi', 'Kale Arkası Radyo', 'Spor Masası', 'Taç Çizgisi', 'Saha İçi Podcast', 'Ofsayt Haber', 'Son Düdük', 'Korner Ajans', 'Doksanlık Gazete'],
  first: ['Ayşe', 'Mehmet', 'Deniz', 'Cem', 'Elif', 'Burak', 'Selin', 'Hakan', 'Zeynep', 'Kaan', 'Ebru', 'Tamer', 'Gizem', 'Volkan', 'Nazlı', 'Oğuz', 'Seda', 'Erkan', 'Levent', 'Pınar'],
  last: ['Yalçın', 'Demirtaş', 'Akın', 'Özkan', 'Sevim', 'Karaca', 'Tunç', 'Bilgin', 'Uysal', 'Erten', 'Kalkan', 'Önal', 'Duman', 'Çetin', 'Sezer', 'Gök', 'Atalay', 'Erol'] };

// ---------------------------------------------------------------------
// 5.9 YAYIN KİMLİĞİ — ülkeye/tribün kültürüne göre maç anlatımı süsleri (src/render/broadcast.js okur: Script.data.broadcast)
// arch: taraftar kültürü (davul, koro, mesale, islik, aile, bando, bayrak, duvar, sakin) → kickoff / ambient / ft
// Değişkenler: kulup (ev sahibi), rakip, sehir, stadyum, saat, derece. Gerçek marş, slogan, kulüp ya da kanal adı yok.
// ---------------------------------------------------------------------
D.broadcast = {
  arch: {
    davul: {
      kickoff: ['Davullar daha ısınma turlarında başladı, {sehir} tribünleri ayakta.', 'Tribünde davullar gümbürdüyor, ıslıklar rakibin her dokunuşunda yükseliyor.', 'Davul sesi stadın beton duvarlarında yankılanıyor, {kulup} sahada.'],
      ambient: ['Davulun ritmi hızlandı, tribün yeniden ayağa kalktı.', 'Rakip topu aldığında stattan kulakları tırmalayan bir ıslık yükseliyor.', 'Kale arkasında davulcular bir saniye bile durmuyor.'],
      ft: ['Son düdükle birlikte davullar bir kez daha gümbürdüyor.', 'Tribünler maçın bitişini davullarla karşılıyor.'] },
    koro: {
      kickoff: ['Bütün stat tek ağızdan söylüyor, oyuncular bu sesle sahaya çıktı.', '{stadyum} dolu, marşlar dört tribünden birden yükseliyor.', 'Tribünler şarkıya başladı bile; ilk düdük bu koronun içinde çaldı.'],
      ambient: ['Kale arkasından başlayan şarkı bütün stada yayıldı.', 'Tribünler yeniden şarkıya başladı, takımlarına nefes aldırıyorlar.', 'Bir taç atışında bile koca stat şarkı söylüyor.'],
      ft: ['Maç bitti, tribünler şarkıyı yarıda bırakmıyor.', 'Son düdükten sonra da şarkı sürüyor.'] },
    mesale: {
      kickoff: ['Kale arkasında meşaleler yandı, duman sahaya doğru süzülüyor.', 'Kırmızı bir ışık tribünü sardı; hakem dumanın dağılmasını bekledikten sonra düdüğü çaldı.', 'Koreografi indi, meşaleler yandı; {sehir} bu maçı bekliyordu.'],
      ambient: ['Tribünden yükselen duman bir an kale arkasını gizledi.', 'Kale arkasındaki tribün koreografiyle dalgalanıyor.', 'Bir meşale daha yandı, kale arkası alev rengine büründü.'],
      ft: ['Son düdükle birlikte tribünde yeniden meşaleler yandı.', 'Duman dağılırken oyuncular tribünü selamlıyor.'] },
    islik: {
      kickoff: ['Rakip takım sahaya çıkarken kulakları sağır eden bir ıslık koptu.', 'Tribünler ıslıklarıyla hazır; rakip her topa dokunduğunda bunu duyacak.', '{stadyum} küçük ama ses yapıyor, ıslıklar şimdiden başladı.'],
      ambient: ['Rakip topu oyalarken tribünden ıslıklar yükseliyor.', 'Hakemin her kararı ıslıkla karşılanıyor.', 'Tribünler ıslıklarıyla rakibin pas trafiğini bozmaya çalışıyor.'],
      ft: ['Son düdükte ıslıklar ve alkışlar birbirine karıştı.', 'Tribünler maçın sonunu ıslık ve alkışla karşıladı.'] },
    aile: {
      kickoff: ['Tribünler tempolu alkışlarla takımını sahaya davet etti.', 'Tribün önündeki lider işaret verdi, binlerce kişi aynı anda alkışlamaya başladı.', 'Bayraklar dalgalanıyor, tezahürat bir orkestra düzeninde.'],
      ambient: ['Tribünde tempolu alkış yeniden başladı.', 'Davul ve trompetle yönetilen tezahürat bir an bile dağılmıyor.', 'Tribünler her atakta aynı tempoda alkışlıyor.'],
      ft: ['Maç bitti; tribünler iki takımı da alkışlıyor.', 'Son düdükten sonra tribünler düzenli bir alkışla oyuncuları uğurluyor.'] },
    bando: {
      kickoff: ['Trompetler ve davullar sahaya çıkışı karşıladı, kâğıt parçaları havada uçuşuyor.', 'Tribünler doksan dakika susmamaya hazır; davul, trompet, binlerce ses.', 'Pankartlar asıldı, bando çalıyor, {sehir} ayakta.'],
      ambient: ['Trompetler yeni bir şarkıya geçti, tribün zıplıyor.', 'Kale arkasındaki bando hiç susmuyor; tribün sallanıyor.', 'Davulların ritmi stadı titretiyor.'],
      ft: ['Son düdükle birlikte trompetler zafer havası çalıyor.', 'Maç bitti ama bando çalmaya devam ediyor.'] },
    bayrak: {
      kickoff: ['Tribünler dev bayraklarla bezenmiş, sambalı bir ritim yükseliyor.', 'Kale arkasında dev bir bayrak açıldı, altında davullar çalıyor.', 'Sıcak bir {saat} başlangıcı; tribünler renk renk.'],
      ambient: ['Dev bayrak tribünde yeniden dalgalanıyor.', 'Davullar ritmi tutuyor, tribün dans ediyor.', 'Kale arkasında bayraklar bir deniz gibi dalgalanıyor.'],
      ft: ['Son düdükle bayraklar yeniden havada.', 'Maç bitti, tribünler şarkı ve bayraklarla oyuncuları uğurluyor.'] },
    duvar: {
      kickoff: ['Ayakta duran dev tribün bir duvar gibi; ses sahaya iniyor.', 'Kale arkasında dev bir pankart açıldı, ardından bütün tribün şarkıya girdi.', 'Seyircilerin ayakta izlediği tribün maçın ilk dakikasından coşkulu.'],
      ambient: ['Kale arkasındaki duvar yeniden harekete geçti; tribün tek ses.', 'Ayakta duran tribün her atakta ileri doğru dalgalanıyor.', 'Tribün tempolu bir alkışla takımını ileri itiyor.'],
      ft: ['Son düdükle birlikte duvar tribünü takımını alkışlıyor.', 'Oyuncular tribünün önüne gidip selam veriyor.'] },
    sakin: {
      kickoff: ['Tribünler sakin, ama her hücumda bir uğultu yükseliyor.', 'Seyirci yerini aldı, maç sakin bir atmosferde başlıyor.', '{stadyum} dolmaya devam ederken maç başladı.'],
      ambient: ['Tribünler sessizdi, bu atakla birden canlandı.', 'Kale arkasındaki küçük grup tezahüratı sürdürüyor.', 'Sakin tribün her tehlikede bir anda ayağa kalkıyor.'],
      ft: ['Son düdük; tribünler kibarca alkışlıyor.', 'Maç bitti, seyirciler alkışlarla stadı terk ediyor.'] },
  },
  weather: {
    rain: ['Yağmur hiç dinmedi; top ıslak zeminde hızlanıyor.', 'Yağmur altında oynanan bir ilk yarı geride kaldı.', 'Islak zeminde kayan toplar kalecileri zorluyor.'],
    heavyRain: ['Sağanak yağış zemini ağırlaştırdı, top yer yer suda duruyor.', 'Bardaktan boşanırcasına yağan yağmur altında oyun zorlaşıyor.'],
    snow: ['Kar yağışı sürüyor; görevliler çizgileri yeniden temizliyor.', 'Kar altında, turuncu topla oynanan bir maç.'],
    fog: ['Sis yoğunlaştı, karşı tribün neredeyse görünmüyor.', 'Sisin içinden gelen bir uğultu; tribünler hâlâ orada.'],
    hot: ['Bunaltıcı sıcakta oyuncular su molasını bekliyor.', 'Hava {derece}, tempo doğal olarak düşüyor.'],
    windy: ['Sert rüzgâr uzun topları savuruyor, kaleciler zorlanıyor.', 'Rüzgâr ikinci yarıda öteki kaleye esecek; bu da önemli.'],
    cold: ['Dondurucu soğukta, hava {derece}; yedekler battaniyelere sarılmış.', 'Soğuk iliklere işliyor, tribünlerden buhar yükseliyor.'],
    clear: [], cloudy: [] },
  pitch: {
    heavy: ['Zemin ağır, kısa paslar yer yer duruyor.'], hard: ['Kuru ve sert zeminde top hızlı akıyor, sekmeler zor.'], snow: ['Karla kaplı zeminde top beklenmedik şekilde duruyor.'],
    artificial: ['Suni çimde top hızlı ve yüksek sekiyor.'], worn: ['Yıpranmış zemin teknik oyunculara zor anlar yaşatıyor.'], pristine: ['Halı gibi zeminde top tıkır tıkır dönüyor.'], good: [] },
  derby: ['Derbi atmosferi tavan yaptı; iki tribün birbirine sesleniyor.', 'Bu bir derbi: tribünlerdeki gerginlik sahaya taşınmış durumda.', '{sehir} ikiye bölündü, bu akşam kazanan şehrin sahibi olacak.'],
  intro: {
    davul: ['Davullar çalıyor, ıslıklar hazır: {kulup} taraftarı rakibine nefes aldırmayacak.'],
    koro: ['Marşlar dört tribünden birden: {stadyum} tek ses.'],
    mesale: ['Kale arkasında koreografi hazırlığı bitti, meşaleler yakılmayı bekliyor.'],
    islik: ['Küçük stat, büyük ses: rakip her topa dokunduğunda ıslığı duyacak.'],
    aile: ['Tribün liderleri yerinde; tempolu alkış ve davullar maçı bekliyor.'],
    bando: ['Bando hazır, pankartlar asıldı: doksan dakika susmayacak bir tribün.'],
    bayrak: ['Dev bayraklar katlanmış bekliyor, davullar ritmi tutuyor.'],
    duvar: ['Ayakta duran dev tribün dolu; ses duvarı sahaya inmeye hazır.'],
    sakin: ['Sakin bir tribün, ama gol sesi geldiğinde patlamaya hazır.'] },
};

// =====================================================================
// 6. SEÇİM MOTORU
// =====================================================================
const HIST = new Map();             // kategori → son kullanılan öğe indeksleri
const OUT = [];                     // son üretilen metinler (birebir tekrar engeli)
const OUT_MAX = 80;
function getPath(path) { let n = D; for (const k of String(path).split('.')) { if (n == null) return undefined; n = n[k]; } return n; }
function textsOf(it) {
  if (typeof it === 'string') return [it];
  const a = []; for (const f of ['t', 'q', 'h', 'b', 'n']) { const v = it[f]; if (typeof v === 'string') a.push(v); }
  return a;
}
function itemOk(it, c) {
  if (it && typeof it === 'object' && !Array.isArray(it)) { if (!cond(it.if, c)) return false; if (Array.isArray(it.t) && !it.t.some(x => hasVars(x, c))) return false; if (Array.isArray(it.q) && !it.q.some(x => hasVars(x, c))) return false; }
  return textsOf(it).every(x => hasVars(x, c));
}
function weightedIdx(list, rng) {
  let tot = 0; for (const [, w] of list) tot += w; let r = (rng || RNG)() * tot;
  for (const [i, w] of list) { r -= w; if (r <= 0) return i; } return list[list.length - 1][0];
}
function remember(cat, i, len) {
  const h = HIST.get(cat) || []; h.push(i); const lim = Math.max(1, Math.min(24, len - 1)); while (h.length > lim) h.shift(); HIST.set(cat, h);
}
function rememberOut(s) { if (!s) return; OUT.push(s); if (OUT.length > OUT_MAX) OUT.shift(); }
function variant(arr, c, rng) { const ok = arr.filter(x => hasVars(x, c)); return rpick(ok.length ? ok : arr, rng); }
// listeden bağlama uyan, yakın geçmişte kullanılmamış bir öğe seç (indeks döner)
function chooseIdx(cat, list, c, rng) {
  const ok = []; list.forEach((it, i) => { if (itemOk(it, c)) ok.push(i); });
  if (!ok.length) return -1;
  const h = HIST.get(cat) || []; let fresh = ok.filter(i => !h.includes(i));
  if (!fresh.length) { const oldest = h.find(i => ok.includes(i)); fresh = oldest != null ? [oldest] : ok; }
  const idx = weightedIdx(fresh.map(i => [i, (list[i] && list[i].w) || 1]), rng);
  remember(cat, idx, list.length); return idx;
}
function fillItem(it, c, rng) {
  if (typeof it === 'string') return fill(it, c, rng);
  const o = Object.assign({}, it);
  for (const f of ['t', 'q', 'h', 'b', 'n', 'say']) { if (Array.isArray(o[f]) && o[f].every(x => typeof x === 'string')) o[f] = fill(variant(o[f], c, rng), c, rng); else if (typeof o[f] === 'string') o[f] = fill(o[f], c, rng); }
  return o;
}
// Script.pick('news.match.win.h', ctx) → metin; nesne listelerinde doldurulmuş kopya döner
function pick(cat, ctx, rng) {
  const c = norm(ctx); rng = rng || RNG; const node = getPath(cat);
  if (node && !Array.isArray(node) && node.h && node.b) return news(cat, c, rng);
  if (!Array.isArray(node) || !node.length) return null;
  for (let tries = 0; tries < 4; tries++) {
    const i = chooseIdx(cat, node, c, rng); if (i < 0) return null;
    const out = fillItem(node[i], c, rng); const key = typeof out === 'string' ? out : (out.t || out.q || out.h || '');
    if (!OUT.includes(key) || tries === 3) { rememberOut(key); LAST_I = i; if (typeof out === 'object') { out._cat = cat; out._i = i; } return out; }
  }
  return null;
}
function pickN(cat, ctx, n, rng) { const res = [], seen = new Set(); for (let k = 0; k < n * 3 && res.length < n; k++) { const x = pick(cat, ctx, rng); if (x == null) break; const key = typeof x === 'string' ? x : x.t; if (seen.has(key)) continue; seen.add(key); res.push(x); } return res; }
function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor((rng || RNG)() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// =====================================================================
// 7. BASIN TOPLANTISI
// =====================================================================
function reporter(rng) { const R = D.reporters; return { who: rpick(R.first, rng) + ' ' + rpick(R.last, rng), outlet: rpick(R.outlets, rng) }; }
function pressTopics(phase, ctx) {
  const c = norm(ctx); const lib = D.press[phase] || {}; const h = HIST.get('press.topics') || []; const out = [];
  for (const k in lib) { const T = lib[k]; if (!cond(T.if, c)) continue; let w = T.w || 10; if (h.includes(phase + ':' + k) && w < 100) w *= 0.3; if (T.qs.some(q => cond(q.if, c) && q.q.some(x => hasVars(x, c)))) out.push({ k, w }); }
  return out.sort((a, b) => b.w - a.w);
}
// tek soru: { topic, q, who, outlet, a: [{ t, tone, e, fx }] } — a[].e oyunun Game.answerPress formatındadır
function pressQuestion(phase, topic, ctx, rng) {
  const c = norm(ctx); rng = rng || RNG; const T = (D.press[phase] || {})[topic]; if (!T) return null;
  const cands = T.qs.map((q, i) => [q, i]).filter(([q]) => cond(q.if, c) && q.q.some(x => hasVars(x, c)));
  if (!cands.length) return null;
  const hk = 'press.q.' + phase + '.' + topic; const h = HIST.get(hk) || [];
  const fresh = cands.filter(([, i]) => !h.includes(i)); const [q, qi] = rpick(fresh.length ? fresh : cands, rng); remember(hk, qi, T.qs.length);
  const a = q.a.filter(x => hasVars(x[0], c)).map(([t, tone, fx]) => ({ t: fill(t, c, rng), tone, e: effects(fx, c), fx }));
  return Object.assign({ topic, q: fill(variant(q.q, c, rng), c, rng), a: shuffle(a, rng).slice(0, 5) }, reporter(rng));
}
function pressConference(phase, ctx, n, rng) {
  const c = norm(ctx); rng = rng || RNG; n = n || (phase === 'post' ? (c.derby ? 3 : 2) : (c.derby || c.final ? 4 : 3));
  const tops = pressTopics(phase, c); const used = []; const qs = [];
  const pool = tops.map(t => ({ k: t.k, w: t.w * (0.75 + rng() * 0.5) }));
  while (qs.length < n && pool.length) {
    pool.sort((a, b) => b.w - a.w); const t = pool.shift(); const q = pressQuestion(phase, t.k, c, rng); if (q) { qs.push(q); used.push(phase + ':' + t.k); }
  }
  const h = (HIST.get('press.topics') || []).concat(used).slice(-10); HIST.set('press.topics', h);
  return qs;
}

// =====================================================================
// 8. SOYUNMA ODASI
// =====================================================================
// oyuncunun kişilik kodları: L lider, Y genç, S hassas, P profesyonel, H sinirli, V tecrübeli, A hırslı, X yıldız
function traits(p, opt) {
  opt = opt || {}; if (!p) return ''; const ps = p.ps || p; const age = opt.age ? opt.age(p) : (p.age || 25); const ldr = (p.a && p.a.ldr) || p.ldr || 0;
  let t = '';
  if (ldr >= 14 || (opt.captain != null && opt.captain === p.id)) t += 'L';
  if (age <= 21) t += 'Y'; if (age >= 31) t += 'V';
  if ((ps.prs || 10) <= 8) t += 'S'; if ((ps.prof || 10) >= 15) t += 'P'; if ((ps.tmp || 10) <= 7) t += 'H'; if ((ps.amb || 10) >= 15) t += 'A';
  if (p.star || (opt.stars && opt.stars.has && opt.stars.has(p.id))) t += 'X';
  return t;
}
const ACACHE = new Map();
function parseAff(s) { if (ACACHE.has(s)) return ACACHE.get(s); const o = {}; String(s || '').split(/\s+/).forEach(x => { const m = x.match(/^([A-Z])([+-]\d+)$/); if (m) o[m[1]] = +m[2]; }); ACACHE.set(s, o); return o; }
function lockerState(stage, ctx) {
  const c = norm(ctx); const d = c.diff || 0;
  if (stage === 'pre') return c.final ? 'final' : c.derby ? 'derby' : (c.sixPointer || (c.relegation && c.oppRelegation)) ? 'sixPointer' : c.underdog ? 'underdog' : c.favorite ? 'big' : 'normal';
  if (stage === 'ht') { if (c.redUs && !c.redThem) return 'down10'; if (c.redThem && !c.redUs) return 'opp10'; return d >= 2 ? 'leadBig' : d === 1 ? 'leadNarrow' : d === 0 ? 'level' : d === -1 ? 'trailNarrow' : 'trailBig'; }
  const lost = d < 0 || (d === 0 && c.pens && c.pensLost);
  if (c.cup && lost) return 'cupOut';
  if (c.derby && d > 0) return 'derbyWin'; if (c.derby && lost) return 'derbyLoss';
  if (d > 0) return c.late ? 'lateWin' : c.comeback ? 'comeback' : d >= 3 ? 'bigWin' : 'win';
  if (d === 0) return (c.late || c.favorite || (c.home && !c.underdog)) ? 'drawBad' : 'drawGood';
  return d <= -3 ? 'lossHeavy' : 'lossNarrow';
}
const FALLBACK = { pre: 'normal', ht: 'level', ft: 'win' };
function lockerOptions(stage, ctx, key) {
  const c = norm(ctx); key = key || lockerState(stage, c);
  let list = ((D.locker[stage] || {})[key] || []).filter(o => cond(o.if, c));
  if (list.length < 5 && stage === 'pre' && key !== 'normal') list = list.concat(D.locker.pre.normal.filter(o => cond(o.if, c) && !list.some(x => x.k === o.k))).slice(0, 8);
  return list.map(o => ({ k: o.k, n: o.n, tone: o.tone, t: fill(variant(o.t, c), c), key }));
}
function animFor(v, stage, c, tr) {
  if (v >= 5) return stage === 'ft' && c.win ? 'celebrating' : 'fired_up';
  if (v >= 2) return stage === 'ft' && c.win && v >= 3 ? 'celebrating' : 'focused';
  if (v >= -2) return stage === 'ft' && c.loss ? 'dejected' : 'focused';
  return /[SY]/.test(tr) && !tr.includes('H') ? 'dejected' : 'annoyed';
}
function reactLine(anim, stage, tr, rng) {
  const R = D.react[anim] || D.react.focused; rng = rng || RNG;
  const special = (tr || '').split('').filter(k => R[k] && R[k].length);
  if (special.length && rng() < 0.45) return rpick(R[rpick(special, rng)], rng);
  const pool = R[stage] || R.ft || R.ht || R.pre; return rpick(pool, rng);
}
// players: [{ id, name, ps, a, age, morale, rating, star }] — oyun nesneleri doğrudan verilebilir
function teamTalk(stage, key, optKey, ctx, players, opt) {
  opt = opt || {}; const c = norm(ctx); const rng = opt.rng || RNG; key = key || lockerState(stage, c);
  const list = (D.locker[stage] || {})[key] || []; const o = list.find(x => x.k === optKey) || Object.values(D.locker[stage]).flat().find(x => x.k === optKey);
  if (!o) return null; const aff = parseAff(o.aff); const res = [];
  for (const p of players || []) {
    const tr = traits(p, opt); let v = o.b;
    for (const ch of tr) if (aff[ch]) v += aff[ch];
    const r = p.rating; if (o.perf && r) { if (o.perf > 0) { if (r < 6.3) v -= 4; else if (r >= 7.2) v += 2; } else { if (r >= 7.2) v -= 5; else if (r < 6.3) v += 1; } }
    const mor = p.morale != null ? p.morale : 60; if (mor < 40) v += v < 0 ? -2 : 1; if (mor > 85 && v > 0) v -= 1;
    v += Math.round((rng() - 0.5) * (3 + (o.r || 0)));
    v = Math.max(-12, Math.min(12, Math.round(v)));
    const anim = animFor(v, stage, c, tr);
    res.push({ id: p.id, name: p.name, p, v, anim, traits: tr, line: reactLine(anim, stage, tr, rng) });
  }
  const avg = res.length ? res.reduce((s, x) => s + x.v, 0) / res.length : o.b;
  const band = avg >= 5 ? 'great' : avg >= 2 ? 'good' : avg >= -1 ? 'neutral' : avg >= -5 ? 'bad' : 'awful';
  return { k: o.k, n: o.n, tone: o.tone, said: fill(variant(o.t, c, rng), c, rng), avg, mood: avg * 1.6, band, reactions: res, captain: rpick(D.captain[band], rng), e: effects(o.e || '', c), m: o.m || null, rest: !!o.rest, work: !!o.work };
}
function assistantTip(players, opt, rng) {
  const ts = (players || []).map(p => traits(p, opt)); const n = Math.max(1, ts.length); const cnt = k => ts.filter(t => t.includes(k)).length / n;
  const k = cnt('Y') >= 0.35 ? 'youngSquad' : cnt('H') >= 0.25 ? 'hotheads' : cnt('S') >= 0.3 ? 'sensitive' : cnt('V') >= 0.35 ? 'veteranSquad' : cnt('L') >= 0.2 ? 'leaders' : 'generic';
  return rpick(D.assistant[k], rng);
}

// =====================================================================
// 9. BİREBİR GÖRÜŞME VE SÖZLER
// =====================================================================
function talkOptions(topic, ctx) {
  const c = norm(ctx); const T = D.talk[topic]; if (!T) return [];
  return T.opts.filter(o => !(o.promise && c.openPromise)).map(o => ({ k: o.k, n: o.n, tone: o.tone, t: fill(variant(o.t, c), c), promise: o.promise || null, next: o.next || null }));
}
function talkReply(topic, v, ctx, rng) {
  const c = norm(ctx); rng = rng || RNG; c.brokenBefore = (c.brokenPromises || 0) > 0;
  const T = D.talk[topic]; if (!T) return ''; const band = typeof v === 'string' ? v : v > 2 ? 'pos' : v < -2 ? 'neg' : 'neu';
  const pool = T.reply[band] || T.reply.neu; const spec = pool.filter(x => typeof x === 'object' && cond(x.if, c)); const gen = pool.filter(x => typeof x === 'string');
  const it = spec.length && (rng() < 0.6 || !gen.length) ? rpick(spec, rng) : rpick(gen.length ? gen : pool, rng);
  return fill(typeof it === 'string' ? it : it.t, c, rng);
}
function talkLabel(v, rng) { const k = v > 5 ? 'great' : v > 1 ? 'good' : v >= -2 ? 'neutral' : v >= -8 ? 'bad' : 'awful'; return rpick(D.talkOutcomeLabel[k], rng); }
// Basit yerleşik tepki modeli (oyunun kendi modeli yoksa): -14..+12
function talkScore(topic, optK, ctx, rng) {
  const c = norm(ctx); rng = rng || RNG; const f = +c.formAvg || 0; let v = 0;
  const T = { praise: { warm: f >= 7 ? 7 : f >= 6.6 ? 3 : -4, public: f >= 7 ? (c.pLeader || c.pPro ? 8 : 4) : -3, push: c.pAmbitious ? 5 : c.pSensitive ? -3 : 2 },
    criticism: { honest: f && f < 6.5 ? (c.pPro ? 5 : c.pHothead ? -8 : -1) : -9, video: c.pPro || c.pYoung ? 4 : 0, hard: f && f < 6.5 ? (c.pPro ? 3 : c.pHothead ? -12 : -6) : -12, attitude: c.pPro ? -4 : c.pHothead ? -9 : 2 },
    playingTime: { promise4: c.brokenBefore ? 4 : 10, promise8: c.brokenBefore ? 2 : 6, earn: c.pPro || c.pAmbitious ? 3 : -6, explain: c.pLoyal || c.pYoung ? 2 : -4, loan: c.pYoung ? 2 : c.pLoyal ? -8 : -3 },
    contract: { offer: 6, wait: c.pLoyal ? 1 : -5, promiseRenew: c.brokenBefore ? 2 : 7, no: c.pPro ? -6 : -12 },
    transferRequest: { keep: c.wantAway ? (c.pLoyal ? 9 : 1) : 5, price: c.pAmbitious ? 3 : c.pLoyal ? -5 : 0, list: c.wantAway ? 7 : -14, convince: c.pAmbitious ? (c.top3 ? 6 : -2) : 3 },
    discipline: { fine: c.pPro ? -1 : c.pHothead ? -12 : -6, warn: c.pPro ? 1 : -3, protect: 4, bench: c.pPro ? -2 : -9 },
    injuryReturn: { patience: c.pVet ? 5 : 3, needYou: c.pAmbitious || c.pYoung ? 4 : c.pVet ? -4 : 0, promiseStart: 7, gradual: c.pPro ? 5 : 2 },
    role: { up: 9, down: c.pPro ? -2 : c.pHothead ? -14 : -9, captain: c.pLeader ? 10 : c.pSensitive ? -2 : 5, mentor: c.pVet || c.pLeader ? 5 : -1 },
    mood: { ask: c.pLowMorale ? 4 : 2, door: c.pSensitive || c.pYoung ? 5 : 2, family: c.pVet ? 5 : 3 } };
  v = ((T[topic] || {})[optK]) || 0; v += Math.round((rng() - 0.5) * 3); return Math.max(-14, Math.min(12, v));
}
function addDays(d, n) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function promiseMake(key, ctx, today) { const P = D.promises[key]; if (!P) return null; const c = norm(ctx); return { k: key, pid: c.oyuncuId != null ? c.oyuncuId : null, n: P.n, made: today || null, until: today ? addDays(today, P.days) : null, days: P.days, team: !!P.team }; }
// metrics: { share, apps, starts, sold, offered, firstStart, signed }
function promiseCheck(pr, m) {
  const P = D.promises[pr.k || pr]; if (!P) return false; m = m || {};
  return P.check.split(/\s+/).every(t => { if (t[0] === '!') return !m[t.slice(1)]; const mm = t.match(/^(\w+)(>=|<=|>|<)([\d.]+)$/); if (!mm) return !!m[t]; const a = +m[mm[1]] || 0, b = +mm[3]; return mm[2] === '>=' ? a >= b : mm[2] === '<=' ? a <= b : mm[2] === '>' ? a > b : a < b; });
}
function promiseResult(key, kept, ctx, rng) {
  const P = D.promises[key]; if (!P) return null; const c = norm(ctx); const R = kept ? P.kept : P.broken; let wantAway = false;
  if (!kept && R.wantAway) { if (R.wantAway === 'always') wantAway = true; else { const m = R.wantAway.match(/^(\w+)<(\d+)$/); const ps = (c.player && c.player.ps) || {}; wantAway = m ? (ps[m[1]] != null ? ps[m[1]] : 10) < +m[2] : false; } }
  return { fx: effects(R.fx, c), mail: R.mail.length ? fill(rpick(R.mail, rng), c, rng) : '', say: R.say.length ? fill(rpick(R.say, rng), c, rng) : '', wantAway };
}
function promiseRemind(key, ctx, rng) { const P = D.promises[key]; if (!P || !P.remind.length) return ''; return fill(rpick(P.remind, rng), norm(ctx), rng); }

// =====================================================================
// 10. HABER, TARAFTAR, PAZARLIK
// =====================================================================
let LAST_I = -1; // index of the template pick() last chose (news keeps it so the text can be drawn again in the other language)
function news(cat, ctx, rng) {
  const c = norm(ctx); rng = rng || RNG; const node = getPath(cat); if (!node) return null;
  if (Array.isArray(node)) { LAST_I = -1; const t = pick(cat, c, rng); return t ? { title: t, body: '', hi: LAST_I, bi: -1 } : null; }
  LAST_I = -1; const title = node.h ? pick(cat + '.h', c, rng) : null; const hi = LAST_I;
  LAST_I = -1; const body = node.b ? pick(cat + '.b', c, rng) : ''; const bi = body ? LAST_I : -1;
  return title ? { title, body: body || '', hi, bi } : null;
}
// the same news templates (indices from news()) filled again with the lines now loaded (Turkish or English)
function newsAt(cat, ctx, hi, bi, rng) {
  const c = norm(ctx); rng = rng || RNG; const node = getPath(cat); if (!node) return null;
  const H = Array.isArray(node) ? node : node.h, B = Array.isArray(node) ? null : node.b;
  const title = H && hi >= 0 && typeof H[hi] === 'string' ? fill(H[hi], c, rng) : null;
  const body = B && bi >= 0 && typeof B[bi] === 'string' ? fill(B[bi], c, rng) : '';
  return title ? { title, body } : null;
}
// maç sonucundan haber türü; ctx kulübün gözündendir (gf/ga, derby, cup, final, pens, late, comeback, hatTrick, underdog/favorite, redUs)
function matchNewsType(ctx) {
  const c = norm(ctx); const d = c.diff || 0;
  if (c.cup && c.final) return d > 0 || (d === 0 && c.pens && !c.pensLost) ? 'cupFinalWin' : 'cupFinalLoss';
  if (c.cup && c.pens) return c.pensLost ? 'cupExit' : 'penalties';
  if (c.cup) return d > 0 ? (c.underdog ? 'upsetWin' : 'cupAdvance') : 'cupExit';
  if (c.derby) return d > 0 ? 'derbyWin' : d < 0 ? 'derbyLoss' : 'derbyDraw';
  if (c.hatTrick && d > 0) return 'hatTrick';
  if (d > 0 && c.redUs) return 'tenMenHero';
  if (d > 0 && c.underdog) return 'upsetWin';
  if (d < 0 && c.favorite && d > -3) return 'upsetLoss';
  if (d > 0) return c.late ? 'lateWin' : c.comeback ? 'comeback' : d >= 3 ? 'bigWin' : d === 1 ? 'narrowWin' : 'win';
  if (d === 0) return c.late ? 'lateEqualiser' : c.goalless ? 'goalless' : c.highScoring ? 'highDraw' : 'draw';
  if (c.redUs && c.redDecisive) return 'redDecisive';
  return d <= -3 ? 'heavyLoss' : 'loss';
}
function matchReport(ctx, rng) {
  const type = matchNewsType(ctx); let path = 'news.match.' + type; let n = news(path, ctx, rng);
  if (!n) { path = 'news.match.' + (norm(ctx).diff > 0 ? 'win' : norm(ctx).diff < 0 ? 'loss' : 'draw'); n = news(path, ctx, rng); }
  return n ? Object.assign({ type, path }, n) : null;
}
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/İ/g, 'I').replace(/[^A-Za-z0-9]/g, '');
function fanPost(type, ctx, rng) {
  rng = rng || RNG; const c0 = norm(ctx); const c = Object.assign({}, c0);
  const kisa = c.kisa || c.kulup || ''; c.kisa = kisa; if (!c.etiket) c.etiket = '#' + slug(kisa);
  if (c.hoca && !c.hocaSoyad) c.hocaSoyad = String(c.hoca).split(' ').slice(-1)[0]; if (c.hocaSoyad && !c.hocaSoyadEtiket) c.hocaSoyadEtiket = slug(c.hocaSoyad);
  LAST_I = -1; const text = pick('fans.' + type, c, rng); if (!text) return null; const hi = LAST_I;
  const F = D.fanNames; const ad = rpick(F.first, rng), soyad = rpick(F.last, rng); const v = { slug: slug(kisa).toLowerCase(), ad: slug(ad).toLowerCase(), soyad: slug(soyad).toLowerCase(), num: String(Math.floor(rng() * 90) + 10), kisa };
  const handle = '@' + fill(rpick(F.handle, rng), v, rng).replace(/[^a-z0-9_.]/gi, '').toLowerCase();
  const di = Math.floor(rng() * F.display.length); const nv = { ad, soyad, kisa }; const name = fill(F.display[di], Object.assign({}, v, nv), rng);
  return { name, handle, text, type, likes: 20 + Math.floor(rng() * 2400), rt: 2 + Math.floor(rng() * 300), hi, c, nm: [di, nv] }; // hi, c: the line and its values (career/text.js lineTx)
}
// bağlama göre karışık akış
function fanFeed(ctx, n, rng) {
  const c = norm(ctx); rng = rng || RNG; n = n || 5; const types = [];
  if (c.gf != null) { const d = c.diff; types.push(c.derby ? (d > 0 ? 'derbyWin' : d < 0 ? 'derbyLoss' : 'draw') : c.late && d > 0 ? 'lateWin' : d >= 3 ? 'bigWin' : d > 0 ? 'win' : d === 0 ? 'draw' : d <= -3 ? 'bigLoss' : 'loss'); }
  if (c.boardLow || c.loseStreak) types.push('managerOut'); else if (c.goodForm) types.push('managerPraise');
  if (c.refBad) types.push('referee'); if (c.champion) types.unshift('champion'); else if (c.titleRace && !c.loss) types.push('title'); if (c.relegation) types.push('relegation');
  if (c.yeniOyuncu) types.push('transferIn'); if (c.injuredStar) types.push('injury'); if (c.youngShine) types.push('youth');
  if (!types.length) types.push(c.derby ? 'derbyPre' : 'preMatch');
  const out = []; let g = 0; while (out.length < n && g++ < n * 4) { const t = out.length < 2 ? types[0] : rpick(types, rng); const p = fanPost(t, c, rng); if (p && !out.some(x => x.text === p.text)) { delete p.c; delete p.hi; delete p.nm; out.push(p); } }
  return out;
}
function nego(cat, ctx, rng) { return pick('nego.' + cat, ctx, rng); }
function signingQuote(kind, ctx, rng) { return pick('nego.signing.' + (D.nego.signing[kind] ? kind : 'general'), ctx, rng); }

// =====================================================================
// 11. YARDIMCILAR VE DIŞA AKTARIM
// =====================================================================
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function count() {
  const n = { pressQuestions: 0, pressAnswers: 0, lockerOptions: 0, reactions: 0, talkLines: 0, newsTemplates: 0, fanPosts: 0, negoLines: 0 };
  for (const ph of ['pre', 'post']) for (const k in D.press[ph]) for (const q of D.press[ph][k].qs) { n.pressQuestions += q.q.length; n.pressAnswers += q.a.length; }
  for (const st in D.locker) for (const k in D.locker[st]) n.lockerOptions += D.locker[st][k].length;
  for (const a in D.react) for (const k in D.react[a]) n.reactions += D.react[a][k].length;
  for (const k in D.talk) { n.talkLines += D.talk[k].opts.length; for (const b in D.talk[k].reply) n.talkLines += D.talk[k].reply[b].length; }
  const walk = (o, f) => { if (Array.isArray(o)) { f(o); return; } if (o && typeof o === 'object') for (const k in o) walk(o[k], f); };
  walk(D.news, a => { n.newsTemplates += a.length; }); walk(D.fans, a => { n.fanPosts += a.length; }); walk(D.nego, a => { n.negoLines += a.length; });
  return n;
}
const Script = {
  version: '1.0.0', lang: 'tr', data: D,
  setEnglish: on => { EN = !!on; Script.lang = on ? 'en' : 'tr'; },
  // dil
  ek, para, fill, cap: trUpper1, upper: trUpperAll, pron: (word, p) => { PRON[trLower(word)] = p; }, possessive: word => { POSS.add(trLower(word)); }, numWord,
  // bağlam ve etkiler
  ctx: norm, cond, effects,
  // seçim
  pick, pickN, newsAt, seed: n => { RNG = mulberry32(n >>> 0); return Script; }, setRng: f => { RNG = f || Math.random; return Script; },
  resetHistory: () => { HIST.clear(); OUT.length = 0; }, history: () => ({ cats: Object.fromEntries(HIST), out: OUT.slice() }),
  loadHistory: h => { HIST.clear(); if (h && h.cats) for (const k in h.cats) HIST.set(k, h.cats[k]); OUT.length = 0; if (h && h.out) OUT.push(...h.out.slice(-OUT_MAX)); },
  // basın
  press: { topics: pressTopics, question: pressQuestion, conference: pressConference, reporter },
  // soyunma odası
  locker: { state: lockerState, options: lockerOptions, talk: teamTalk, react: reactLine, traits, assistant: assistantTip },
  // birebir
  talk: { options: talkOptions, reply: talkReply, label: talkLabel, score: talkScore },
  promise: { make: promiseMake, check: promiseCheck, result: promiseResult, remind: promiseRemind, list: () => Object.keys(D.promises).map(k => ({ k, n: D.promises[k].n, days: D.promises[k].days })) },
  // haber, sosyal medya, pazarlık
  news, matchNewsType, matchReport, fanPost, fanFeed, nego, signingQuote,
  count
};
G.Script = Script;
if (typeof module !== 'undefined' && module.exports) module.exports = Script;
})(typeof window !== 'undefined' ? window : globalThis);

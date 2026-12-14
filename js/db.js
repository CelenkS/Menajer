/* Menajer — veritabanı: gerçek verilerden oyuncu özellikleri, kişilik, potansiyel, maaş ve kulüp bütçeleri */
(function (G) {
'use strict';
const E = G.Engine;
const START = new Date('2026-07-01T12:00:00Z');
const ATTR = {
  tech: [['cor','Korner'],['cro','Orta'],['dri','Top sürme'],['fin','Bitiricilik'],['fir','İlk kontrol'],['fk','Frikik'],['hea','Kafa vuruşu'],['lon','Uzaktan şut'],['lth','Uzun taç'],['mar','Markaj'],['pas','Pas'],['pen','Penaltı'],['tck','Top kapma'],['tec','Teknik']],
  ment: [['agg','Agresiflik'],['ant','Önsezi'],['bra','Cesaret'],['cmp','Soğukkanlılık'],['cnc','Konsantrasyon'],['dec','Karar verme'],['det','Kararlılık'],['fla','Yaratıcılık'],['ldr','Liderlik'],['otb','Topsuz alan'],['pos','Pozisyon alma'],['tea','Takım oyunu'],['vis','Vizyon'],['wor','Çalışkanlık']],
  phys: [['acc','Hızlanma'],['agi','Çeviklik'],['bal','Denge'],['jmp','Zıplama'],['nat','Doğal kondisyon'],['pac','Hız'],['sta','Dayanıklılık'],['str','Güç']],
  gk:   [['aer','Hava hakimiyeti'],['cmd','Alan hakimiyeti'],['com','İletişim'],['ecc','Sıradışılık'],['han','Elle kontrol'],['kic','Degaj'],['oo','Bire bir'],['pun','Yumruklama'],['ref','Refleks'],['rus','Çıkış eğilimi'],['thr','Oyuna sokma']]
};
// Kayıt dosyasında özellikler bu sırayla dizi olarak tutulur: yeni özellikler hep sona eklenir.
const ALL = ['fin','lon','pas','cro','tec','dri','fir','hea','mar','tck','cor','fk','pen','dec','pos','ant','otb','vis','cmp','wor','agg','ldr','cnc','tea','bra','fla','pac','acc','sta','str','agi','bal','jmp','ref','han','oo','aer','cmd','kic',
  'lth','det','nat','com','ecc','pun','thr','rus'];
const GKA = ['ref','han','oo','aer','cmd','kic','com','ecc','pun','thr','rus'];
const LABEL = {}; [].concat(ATTR.tech, ATTR.ment, ATTR.phys, ATTR.gk).forEach(([k, n]) => LABEL[k] = n);
// mevkiye göre önem (0..1). Burada olmayan özellik 0.25 kabul edilir.
const PROF = {
  GK: { ref:1, han:.95, oo:.9, aer:.85, cmd:.85, kic:.7, com:.75, pun:.65, thr:.6, rus:.55, ecc:.35, nat:.5, pos:.85, cnc:.8, dec:.7, cmp:.7, agi:.75, jmp:.6, ant:.65, pas:.45, fir:.35, bra:.6, str:.45, bal:.4 },
  CB: { mar:1, tck:.95, hea:1, pos:1, jmp:.9, str:.9, cnc:.85, ant:.85, dec:.75, bra:.8, cmp:.65, pas:.55, fir:.45, pac:.55, acc:.5, agg:.6, ldr:.5, bal:.6, tea:.6, wor:.55, sta:.55 },
  LB: { tck:.8, mar:.75, pos:.8, cro:.8, pac:.85, acc:.8, sta:.9, wor:.85, dri:.6, pas:.65, tea:.75, ant:.65, dec:.6, fir:.55, tec:.55, agi:.65, otb:.55, cnc:.6, bal:.55 },
  DM: { tck:.9, mar:.75, pos:.95, ant:.85, pas:.8, dec:.85, tea:.85, wor:.85, cnc:.8, sta:.8, str:.75, fir:.7, cmp:.7, vis:.6, tec:.6, agg:.65, bal:.6, hea:.55, bra:.6 },
  CM: { pas:.95, dec:.85, vis:.8, fir:.85, tec:.8, tea:.85, wor:.8, sta:.85, ant:.7, cmp:.75, pos:.7, otb:.65, lon:.6, tck:.6, dri:.6, bal:.6, agi:.6, fla:.55 },
  AM: { pas:.9, vis:.95, tec:.95, fir:.9, dri:.85, fla:.9, dec:.85, cmp:.8, otb:.85, lon:.75, fin:.7, agi:.8, acc:.7, bal:.7, ant:.7, fk:.6, cor:.5 },
  LW: { dri:.95, cro:.85, pac:.95, acc:.95, tec:.85, fir:.8, agi:.9, otb:.8, fla:.85, fin:.7, pas:.7, vis:.65, bal:.75, cmp:.65, dec:.65, lon:.6, wor:.6, sta:.7, cor:.45 },
  LM: { cro:.9, pas:.75, dri:.8, pac:.85, acc:.8, sta:.9, wor:.85, tec:.75, fir:.7, tea:.75, otb:.7, dec:.65, tck:.5, agi:.75, vis:.6, cor:.5 },
  ST: { fin:1, otb:.95, cmp:.9, fir:.85, hea:.8, ant:.85, dec:.7, tec:.75, acc:.85, pac:.8, str:.75, dri:.7, bal:.7, agi:.7, jmp:.65, lon:.6, pas:.55, bra:.6, pen:.6 },
};
PROF.RB = PROF.LB; PROF.RW = PROF.LW; PROF.RM = PROF.LM; PROF.SS = Object.assign({}, PROF.ST, { fin:.9, vis:.75, pas:.75, dri:.8, hea:.55 });
// mevki uyumu
const FIT = {
  GK:{GK:1}, CB:{CB:1,DM:.6,LB:.55,RB:.55}, LB:{LB:1,LM:.75,CB:.55,RB:.6,LW:.5}, RB:{RB:1,RM:.75,CB:.55,LB:.6,RW:.5},
  DM:{DM:1,CM:.85,CB:.6}, CM:{CM:1,DM:.8,AM:.8,LM:.55,RM:.55}, AM:{AM:1,CM:.8,ST:.65,LW:.65,RW:.65},
  LW:{LW:1,LM:.85,RW:.7,AM:.65,ST:.6}, RW:{RW:1,RM:.85,LW:.7,AM:.65,ST:.6}, LM:{LM:1,LW:.85,LB:.6,CM:.6,RM:.65}, RM:{RM:1,RW:.85,RB:.6,CM:.6,LM:.65},
  ST:{ST:1,AM:.55,LW:.5,RW:.5}, SS:{ST:.9,AM:.9,LW:.55,RW:.55}
};
const LG_WAGE = { GB1:1.5, SA1:2.2, ES1:1.15, IT1:1.1, L1:1.15, FR1:1.0, TR1:1.25, MLS1:0.95, PO1:0.8, NL1:0.85, BE1:0.75, RU1:0.9, BRA1:0.7, MEX1:0.85, GB2:0.9, JAP1:0.7 };

function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function ageAt(dob, d) { if (!dob) return 25; const b = new Date(dob + 'T12:00:00Z'); let a = d.getUTCFullYear() - b.getUTCFullYear(); if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) a--; return a; }

// ---------- isim havuzları (üretilmiş oyuncular için) ----------
const NAMES = {
  TR: { f:'Ahmet Mehmet Mustafa Emre Burak Can Kaan Arda Kerem Yusuf Eren Berk Mert Onur Serkan Hakan Oğuz Furkan Enes Batuhan Umut Cenk Barış Doğukan Alper Taha Efe Ömer Halil Sinan Tolga Volkan Emirhan Yiğit Selim Recep Bora Deniz Koray Uğur'.split(' '), l:'Yılmaz Kaya Demir Şahin Çelik Yıldız Yıldırım Öztürk Aydın Özdemir Arslan Doğan Kılıç Aslan Çetin Kara Koç Kurt Özkan Şimşek Polat Korkmaz Erdoğan Güneş Aktaş Tekin Bulut Keskin Ünal Turan Ekinci Akın Bozkurt Sarı Avcı Uçar Tuna Kaplan Altun Taş'.split(' '), n:'Turkey' },
  GB: { f:'James Jack Harry Oliver Charlie George Thomas Joe Lewis Ben Sam Daniel Luke Ryan Adam Callum Kieran Josh Liam Connor Jordan Tom Alfie Max Jake Ethan Owen Matt Reece Kyle'.split(' '), l:'Smith Jones Taylor Brown Williams Wilson Johnson Davies Robinson Wright Thompson Evans Walker White Roberts Green Hall Wood Jackson Clarke Hughes Edwards Harris Lewis Turner Cooper Hill Ward Morris Bennett Shaw Palmer Mason Barnes Knight Holmes Lloyd Murray Fletcher Webb Chapman Butler Marshall Stevens Bailey Mills Hunt Dixon Harding Pearce Rowe Simpson Gibbs Foster Kerr Doyle Sharp Hayes'.split(' '), n:'England' },
  ES: { f:'Pablo Álvaro Sergio Javier Daniel Adrián Carlos Iván Rubén Raúl Alejandro Diego Marcos Hugo Mario Jorge Víctor Alberto Unai Iker Aitor Borja Óscar Nacho Dani'.split(' '), l:'García Fernández González Rodríguez López Martínez Sánchez Pérez Gómez Martín Jiménez Ruiz Hernández Díaz Moreno Muñoz Álvarez Romero Alonso Gutiérrez Navarro Torres Domínguez Vázquez Ramos Gil Serrano Blanco Molina Castro'.split(' '), n:'Spain' },
  IT: { f:'Luca Marco Andrea Matteo Lorenzo Alessandro Davide Simone Federico Riccardo Francesco Gabriele Nicolò Tommaso Filippo Giacomo Leonardo Stefano Pietro Daniele Mattia Emanuele Michele Antonio Samuele'.split(' '), l:'Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti De Luca Mancini Costa Giordano Rizzo Lombardi Moretti Barbieri Fontana Santoro Mariani Rinaldi Caruso Ferrara Galli Martini Leone'.split(' '), n:'Italy' },
  DE: { f:'Lukas Leon Jonas Felix Maximilian Paul Niklas Tim Jan Finn Moritz Luca Julian Tobias Florian Marcel Kevin Dennis Philipp Fabian Nico Simon David Marvin Robin'.split(' '), l:'Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Koch Richter Klein Wolf Schröder Neumann Schwarz Braun Zimmermann Krüger Hofmann Hartmann Lange Werner Krause Lehmann Köhler Maier Kaiser Fuchs'.split(' '), n:'Germany' },
  FR: { f:'Lucas Hugo Théo Nathan Louis Enzo Maxime Thomas Antoine Clément Romain Julien Mathis Yanis Kylian Alexis Bastien Quentin Adrien Florian Rayan Moussa Samuel Kevin Jordan'.split(' '), l:'Martin Bernard Dubois Thomas Robert Richard Petit Durand Leroy Moreau Simon Laurent Lefebvre Michel Garcia David Bertrand Roux Vincent Fournier Morel Girard André Mercier Dupont Lambert Bonnet François Martinez Diallo'.split(' '), n:'France' },
};
const LG_NAMES = { TR2:'TR', GB2:'GB', ES2:'ES', IT2:'IT', L2:'DE', FR2:'FR' };
const LG_LEVEL = { TR2:[72,96], GB2:[94,122], ES2:[86,110], IT2:[84,108], L2:[88,112], FR2:[84,106] };

// ---------- oyuncu oluşturma ----------
// Görünen puan (0–99) gerçek piyasa verisinden: güncel değer, kariyer zirvesi (yaşlı yıldızlar için), yaş,
// milli maç ve süre. 38 bilinen oyuncuya göre ayarlandı (ör. Haaland ~90, Icardi ~81, A. Güler ~85).
// Motor ölçeği (ca 40–198) korunur: ca = 3.06·R − 85.
const R2CA = r => clamp(Math.round(3.06 * r - 85), 40, 198);
const CA2R = ca => (ca + 85) / 3.06;
function ratingOf(pl, age, lg) {
  const lv = Math.log10(Math.max(25, pl.value)), lp = Math.log10(Math.max(25, pl.value, pl.peak || 0));
  const old = Math.max(0, age - 28), young = Math.max(0, 24 - age);
  let r = 31.05 + 9.8 * lv + 5.97 * (lp - lv) * Math.min(1, old / 4 + 0.15) + 0.29 * old - 0.44 * young + 2.48 * Math.log10(1 + (pl.caps || 0)) + (pl.mins > 1500 ? 2.59 : pl.mins > 600 ? 1 : 0);
  if (lg === 'SA1' || lg === 'MLS1') r -= 1.5;
  return clamp(r, 35, 94);
}
function deriveCA(pl, age, lg) { pl.rR = ratingOf(pl, age, lg); return R2CA(pl.rR); }
function derivePA(pl, age, ca, rnd) {
  if (age >= 29) return ca;
  if (pl.peak > pl.value * 1.6 && age > 24) return Math.min(198, ca + 2);
  const r = CA2R(ca), lv = Math.log10(Math.max(25, pl.value));
  const talent = 1 + 0.9 * clamp(lv - 3.3, 0, 2.4) / 2.4;
  let grow = Math.max(0, 27 - age) * talent * 0.9 * (talent > 1.6 ? 0.95 + rnd() * 0.4 : 0.6 + rnd() * 0.8) * Math.sqrt(clamp((97 - r) / 35, 0.02, 1.4));
  if (age <= 21 && rnd() < 0.08) grow *= 1.8; // gizli cevher
  return clamp(R2CA(Math.min(96, r + grow)), ca, 198);
}
// FM ölçeği: önemli özellikler seviyeye göre (Süper Lig orta düzey ~13, dünya yıldızı ~18), önemsizler ~6 puan aşağıda.
const keyLvl = ca => 2.3 + 0.178 * CA2R(ca);
const attrTarget = (ca, imp) => keyLvl(ca) - (1 - imp) * 8;
// Maç motoru eski iç ölçeği kullanır: görünen özellik + oyuncu seviyesi → motor değeri.
const engAttr = (ca, v) => clamp(ca / 10 * (0.5 + 0.62 * (1 - (keyLvl(ca) - v) / 8)), 1, 20);
// tersi: motor ölçeğindeki değeri görünen 20'lik ölçeğe çevirir
const toDisp = (ca, o) => keyLvl(ca) - 8 + 8 * (o / (ca / 10) - 0.5) / 0.62;
function genAttrs(pl, rnd) {
  const prof = PROF[pl.pos] || PROF.CM;
  const a = {}, fixed = {};
  const gk = pl.pos === 'GK';
  for (const k of ALL) {
    const isGK = GKA.includes(k);
    let imp = prof[k] != null ? prof[k] : 0.25;
    if (isGK && !gk) { fixed[k] = clamp(Math.round(1 + rnd() * 3), 1, 5); a[k] = 0; continue; }
    if (gk && /^(fin|lon|cro|dri|mar|tck|hea|cor|fk|otb|fla|lth)$/.test(k)) imp = 0.05;
    if (k === 'lth') imp = /^(LB|RB)$/.test(pl.pos) ? 0.45 : 0.2;
    if (k === 'nat') imp = 0.55;
    if (k === 'det') imp = 0.5;
    a[k] = pl.ca / 10 * (0.5 + 0.62 * imp) + (rnd() - 0.5) * 4.2; // motor ölçeği
  }
  // fiziksel: yaş ve boy
  const age = pl.age, h = pl.height || 180;
  const ageP = age <= 21 ? 0.4 : age <= 27 ? 0.8 : age <= 29 ? 0 : -(age - 29) * 0.9;
  a.pac += ageP; a.acc += ageP; a.agi += ageP * 0.6; a.sta += age > 31 ? -(age - 31) * 0.6 : 0; a.nat += (a.sta - a.nat) * 0.4 + (age > 31 ? -(age - 31) * 0.4 : 0); a.lth += (a.str - a.lth) * 0.25;
  const tall = (h - 182) / 6;
  a.hea += tall * 1.1; a.jmp += tall * 1.1; a.str += tall * 0.8; a.aer = a.aer + (gk ? tall * 0.9 : 0); a.agi -= tall * 0.5; a.bal -= tall * 0.25; a.acc -= tall * 0.3;
  // zihinsel tecrübe
  const exp = clamp((age - 24) * 0.25, -1.5, 2.5); a.dec += exp; a.pos += exp; a.cmp += exp * 0.8; a.ldr += exp * 1.2; a.ant += exp * 0.6;
  // istatistik eğilimi
  const m90 = Math.max(1, pl.mins / 90);
  if (pl.mins > 500) {
    const g90 = pl.goals / m90, a90 = pl.ast / m90;
    a.fin += clamp((g90 - (pl.pos === 'ST' ? 0.4 : pl.pos === 'GK' ? 0 : 0.15)) * 6, -2, 3);
    a.cmp += clamp(g90 * 2, 0, 1.5);
    a.pas += clamp((a90 - 0.12) * 6, -1, 2.5); a.vis += clamp((a90 - 0.12) * 7, -1, 2.5); a.cro += clamp((a90 - 0.1) * 5, -1, 2);
    const cards = (pl.yc + pl.rc * 3) / m90; a.agg += clamp(cards * 8, 0, 4); a.cnc -= clamp(cards * 4, 0, 2);
    a.sta += clamp((pl.mins / Math.max(1, pl.apps) - 65) / 10, -1.5, 1.5);
  }
  const ar = G.WorldGen && G.WorldGen.archOf(pl); if (ar) for (const k in ar.a) if (a[k] != null && !fixed[k]) a[k] += ar.a[k];
  if (pl.caps > 20) { a.cmp += 1; a.bra += 0.5; a.det += 1; }
  if (pl.ps) a.det += (pl.ps.amb - 10) * 0.25 + (pl.ps.prof - 10) * 0.2;
  if (gk) { a.com += (a.cmd - a.com) * 0.3; a.thr += (a.kic - a.thr) * 0.2; a.ecc = clamp(a.ecc + (rnd() - 0.5) * 6, 1, 20); }
  // ayak ve duran top uzmanlığı (rastgele ama kişiye sabit)
  if (rnd() < 0.12) { a.fk += 3.5; a.cor += 2.5; }
  if (rnd() < 0.15) a.pen += 3;
  for (const k of ALL) a[k] = fixed[k] != null ? fixed[k] : clamp(Math.round(toDisp(pl.ca, a[k])), 1, 20);
  return a;
}
function personality(pl, rnd) {
  const r = () => clamp(Math.round(4 + rnd() * 14 + (rnd() - 0.5) * 4), 1, 20);
  const p = { prof: r(), amb: r(), loy: r(), prs: r(), tmp: r(), ctr: clamp(Math.round(rnd() * rnd() * 20), 1, 20), adp: r() };
  if (pl.caps > 30) p.prs = clamp(p.prs + 3, 1, 20);
  if (pl.age > 31) { p.loy = clamp(p.loy + 2, 1, 20); p.prof = clamp(p.prof + 1, 1, 20); }
  if (pl.value > 40000) p.amb = clamp(p.amb + 3, 1, 20);
  return p;
}
function persoText(ps) {
  const t = [];
  if (ps.prof >= 16) t.push('Model profesyonel'); else if (ps.prof <= 6) t.push('Profesyonellikten uzak');
  if (ps.amb >= 16) t.push('Çok hırslı'); else if (ps.amb <= 6) t.push('Rahat');
  if (ps.loy >= 16) t.push('Sadık');
  if (ps.prs >= 16) t.push('Baskı altında parlar'); else if (ps.prs <= 6) t.push('Baskıdan etkilenir');
  if (ps.tmp <= 6) t.push('Sinirli'); else if (ps.tmp >= 16) t.push('Sakin');
  if (ps.ctr >= 14) t.push('Olay çıkarabilir');
  return t.length ? t.join(', ') : 'Dengeli';
}
function wageFor(value, lg, age) { const base = 700 + 0.00105 * value * 1000 * (LG_WAGE[lg] || 0.65) + Math.pow(value / 1000, 0.5) * 600; return Math.round(base * (age > 30 ? 1.15 : 1) / 50) * 50; }
function valueFor(ca, pa, age, lg) {
  const r = CA2R(ca), pr = CA2R(pa || ca);
  let v = Math.pow(10, (r - 38) / 9.8); // bin €
  if (age < 24) v *= 1 + (pr - r) / 20 * (24 - age) / 4;
  if (age > 29) v *= Math.max(0.12, 1 - (age - 29) * 0.17);
  return Math.max(10, Math.round(v / 5) * 5);
}

function build(raw) {
  const clubs = {}, players = {}, leagues = {};
  raw.leagues.forEach(([id, name, country, tier, top]) => { leagues[id] = { id, name, country, tier: tier || 1, top: top || null, clubs: [] }; });
  const fic = raw.v === 'fic';
  raw.clubs.forEach(([id, name, lg, val, stad, seats, coach, full, cnat, c1, c2, str]) => {
    clubs[id] = { id, name, lg, stad, seats: seats || 12000, coach, full, players: [], value: val * 1000 };
    if (fic) { clubs[id].coachNat = cnat; clubs[id].col = [c1, c2]; clubs[id].str = str; }
    leagues[lg] && leagues[lg].clubs.push(id);
  });
  for (const r of raw.players) {
    if (!Array.isArray(r)) { if (!clubs[r.club]) continue; r.real = true; players[r.id] = r; clubs[r.club].players.push(r.id); continue; }
    const [id, name, dob, pos, foot, height, nat, value, peak, contract, club, apps, mins, goals, ast, yc, rc, caps, img] = r;
    if (!clubs[club]) continue;
    const pl = { id, name, dob, pos, foot, height, nat, value, peak, contract: contract || (2027 + id % 3), club, apps, mins, goals, ast, yc, rc, caps, img, real: true };
    players[id] = pl; clubs[club].players.push(id);
  }
  // üretilmiş oyuncularla eksik kadroları doldur
  let gid = 50000000;
  const need = { GK:3, CB:4, LB:2, RB:2, DM:2, CM:3, AM:2, LW:2, RW:2, ST:3 };
  for (const c of Object.values(clubs)) {
    const lg = leagues[c.lg]; if (!lg) continue;
    const rnd = E.mkRng(hash('club' + c.id));
    const have = {}; const usedLn = new Set(); c.players.forEach(pid => { const p = players[pid]; have[p.pos] = (have[p.pos] || 0) + 1; usedLn.add(String(p.name).split(' ').pop()); });
    const lvl = fic ? null : LG_LEVEL[c.lg] || null;
    if (fic || !lvl && c.players.length >= 18) continue;
    const pool = NAMES[LG_NAMES[c.lg]] || NAMES.TR;
    const clubLvl = lvl ? lvl[0] + (lvl[1] - lvl[0]) * (0.35 + rnd() * 0.65) : 80;
    for (const pos in need) {
      let n = need[pos] - (have[pos] || 0);
      for (let i = 0; i < n; i++) {
        const age = 18 + Math.floor(rnd() * 15);
        const caT = clamp(Math.round(clubLvl + (rnd() - 0.5) * 22 - (age < 21 ? 8 : 0)), 45, 150);
        const v = Math.round(valueFor(caT, caT, age) * (age < 23 ? 1.4 : 1));
        const id = gid++;
        const fn = pool.f[Math.floor(rnd() * pool.f.length)]; let ln = pool.l[Math.floor(rnd() * pool.l.length)]; for (let k = 0; k < 8 && usedLn.has(ln); k++) ln = pool.l[Math.floor(rnd() * pool.l.length)]; usedLn.add(ln);
        const by = 2026 - age;
        const pl = { id, name: fn + ' ' + ln, dob: by + '-0' + (1 + Math.floor(rnd() * 9)) + '-1' + Math.floor(rnd() * 9), pos, foot: pos === 'LB' || pos === 'LW' ? (rnd() < 0.7 ? 'L' : 'R') : (rnd() < 0.2 ? 'L' : 'R'), height: pos === 'GK' || pos === 'CB' ? 184 + Math.floor(rnd() * 10) : 172 + Math.floor(rnd() * 14),
          nat: pool.n, value: v, peak: v, contract: 2027 + Math.floor(rnd() * 3), club: c.id, apps: 0, mins: 0, goals: 0, ast: 0, yc: 0, rc: 0, caps: 0, img: '', real: false, caT };
        players[id] = pl; c.players.push(id);
      }
    }
  }
  // özellikler
  for (const pl of Object.values(players)) finishPlayer(pl, clubs[pl.club] ? clubs[pl.club].lg : '');
  // kulüp değerleri, itibar, finans
  for (const c of Object.values(clubs)) {
    const tot = c.players.reduce((s, pid) => s + players[pid].value, 0) * 1000;
    c.value = tot;
    const lg = leagues[c.lg];
    c.rep = clamp(Math.round(10 + (Math.log10(Math.max(1e5, tot)) - 6) * 27.6 + (lg.tier === 2 ? -6 : 0)), 3, 99);
    c.balance = Math.round(tot * 0.14 + 1.5e6 * (LG_WAGE[c.lg] || 0.6));
    c.wages = c.players.reduce((s, pid) => s + players[pid].wage, 0);
    c.wageBudget = Math.round(c.wages * 1.08 / 1000) * 1000;
    c.budget = Math.round(Math.max(2e5, tot * 0.09) / 1e5) * 1e5;
    c.color = clubColor(c);
  }
  return { clubs, players, leagues, fic, seed: raw.seed };
}
function finishPlayer(pl, lg) {
  const rnd = E.mkRng(hash('p' + pl.id));
  pl.age = ageAt(pl.dob, START);
  pl.ca = pl.caT || deriveCA(pl, pl.age, lg); delete pl.caT;
  pl.pa = pl.paT ? Math.max(pl.ca, pl.paT) : derivePA(pl, pl.age, pl.ca, rnd); delete pl.paT;
  if (!pl.value) { pl.value = Math.round(valueFor(pl.ca, pl.pa, pl.age, lg) * (0.38 + 0.36 * (LG_WAGE[lg] || 0.55)) * (pl.contract <= 2027 ? 0.8 : 1)); pl.peak = pl.value; }
  pl.ps = personality(pl, rnd);
  pl.a = genAttrs(pl, rnd);
  pl.fit = Object.assign({}, FIT[pl.pos] || { CM:1 });
  if (rnd() < 0.35) { const alt = Object.keys(pl.fit).filter(k => pl.fit[k] < 1); if (alt.length) { const k = alt[Math.floor(rnd() * alt.length)]; pl.fit[k] = Math.min(0.95, pl.fit[k] + 0.25); } }
  if (pl.pos === 'SS') pl.pos = 'ST';
  pl.wage = wageFor(Math.max(pl.value, (pl.peak || 0) * 0.3), lg, pl.age);
  pl.cond = 100; pl.morale = 65; pl.inj = 0; pl.sharp = 70;
  pl.st = { apps:0, goals:0, ast:0, mins:0, rsum:0, yc:0, rc:0, motm:0 };
  pl.hist = [];
}
function clubColor(c) { if (c.col) { c.color2 = c.col[1]; const col = c.col[0]; delete c.col; return col; } const real = (G.CLUB_COLORS || {})[c.name]; if (real) { c.color2 = real[1]; return real[0]; } c.color2 = '#FFFFFF'; const pal = ['#2D6BE4','#E5484D','#12804F','#F5A524','#7C3AED','#0EA5E9','#DB2777','#111827','#B45309','#0F766E','#9333EA','#DC2626','#1D4ED8','#65A30D']; return pal[hash(c.name) % pal.length]; }
function posFit(pl, code) { if (!code) return 1; return (pl.fit && pl.fit[code]) || (code === 'GK' || pl.pos === 'GK' ? 0.05 : 0.35); }
function overall(pl) { return pl.ca; }
function stars(ca) { return clamp(Math.round((ca - 60) / 26 * 2) / 2, 0.5, 5); }
function imgUrl(pl) { return pl.img ? 'https://img.a.transfermarkt.technology/portrait/header/' + pl.img + '.jpg' : ''; }
function crestUrl(c) { return c.id < 900000 ? 'https://tmssl.akamaized.net/images/wappen/head/' + c.id + '.png' : ''; }

// genel puan (1-99): mevkinin gerektirdiği özellikler ağır basar, diğer özellikler az da olsa katkı verir
const OVW = {
  GK: { ref: 3, han: 2.5, oo: 2, aer: 1.6, cmd: 1.5, pos: 1.5, agi: 1.4, cnc: 1, kic: 1, dec: 1, com: 0.6, thr: 0.6, cmp: 0.6, jmp: 0.5 },
  CB: { mar: 2.5, tck: 2.5, pos: 2.5, hea: 2, jmp: 1.5, str: 1.5, ant: 1.5, cnc: 1.4, dec: 1, pac: 1, bra: 1, cmp: 1, pas: 0.6, fir: 0.4 },
  FB: { tck: 2, pac: 2, sta: 2, mar: 1.5, pos: 1.5, acc: 1.5, cro: 1.5, wor: 1.5, ant: 1, dec: 1, pas: 1, tea: 1, dri: 0.8, agi: 0.6 },
  DM: { pos: 2.5, tck: 2, pas: 2, dec: 2, ant: 1.5, cnc: 1.5, sta: 1.5, tea: 1.5, mar: 1.2, str: 1.2, wor: 1.2, cmp: 1, fir: 1 },
  CM: { pas: 2.5, dec: 2, vis: 1.8, sta: 1.8, fir: 1.5, tec: 1.5, tea: 1.5, wor: 1.2, cmp: 1.2, tck: 1, otb: 1, ant: 1, pos: 0.8, lon: 0.6 },
  AM: { vis: 2.5, pas: 2, tec: 2.2, fir: 2, dec: 1.8, otb: 1.8, fla: 1.5, dri: 1.5, cmp: 1.5, lon: 1, fin: 1, agi: 1, acc: 0.8 },
  WM: { cro: 2, sta: 2, pac: 1.8, pas: 1.5, dri: 1.5, wor: 1.5, acc: 1.5, tec: 1.2, otb: 1.2, dec: 1, tea: 1, fir: 1 },
  W:  { dri: 2.5, acc: 2.2, pac: 2, tec: 1.8, fla: 1.5, otb: 1.5, fir: 1.5, agi: 1.5, cro: 1.2, fin: 1.2, dec: 1, cmp: 1, pas: 1 },
  ST: { fin: 3, otb: 2.5, cmp: 2, acc: 1.8, fir: 1.5, hea: 1.5, pac: 1.5, ant: 1.5, str: 1.2, tec: 1.2, dec: 1, dri: 1, jmp: 0.8 }
};
const OVG = { GK: 'GK', CB: 'CB', LB: 'FB', RB: 'FB', DM: 'DM', CM: 'CM', AM: 'AM', LM: 'WM', RM: 'WM', LW: 'W', RW: 'W', ST: 'ST', SS: 'ST' };
const OUTF = ['fin','lon','pas','cro','tec','dri','fir','hea','mar','tck','dec','pos','ant','otb','vis','cmp','wor','tea','bra','fla','pac','acc','sta','str','agi','bal','jmp','cnc'];
function ovrOf(pl, code) {
  if (!pl || !pl.a) return 0; code = code || pl.pos; const w = OVW[OVG[code] || 'CM']; const a = pl.a; const v = k => (a[k] == null ? 10 : a[k]);
  let s = 0, n = 0; for (const k in w) { s += v(k) * w[k]; n += w[k]; }
  // diğer özellikler: toplam ağırlığın ~%12'si
  const rest = code === 'GK' ? ['agi','ref','han','oo','aer','cmd','kic','pos','dec','cnc'] : OUTF; let rs = 0, rn = 0; for (const k of rest) if (!(k in w)) { rs += v(k); rn++; }
  if (rn) { const rw = n * 0.12; s += rs / rn * rw; n += rw; }
  let r = (s / n) * 5 - 2; if (code !== pl.pos) r *= 0.7 + 0.3 * Math.min(1, posFit(pl, code));
  return Math.max(1, Math.min(99, Math.round(r)));
}
G.DB = { genAttrs, R2CA, CA2R, keyLvl, attrTarget, engAttr, GKA, ATTR, ALL, LABEL, PROF, FIT, START, build, finishPlayer, posFit, overall, ovrOf, stars, imgUrl, crestUrl, persoText, wageFor, valueFor, ageAt, hash, LG_WAGE, NAMES };
})(typeof window !== 'undefined' ? window : globalThis);

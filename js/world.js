/* Menajer — dünya: teknik direktörler, başkanlar, oyun stilleri, kovulma ve iş teklifleri, kupalar ve Avrupa, ödüller, yapay zekâ kulüp gelişimi */
(function (G) {
'use strict';
const Game = G.Game, E = G.Engine, DB = G.DB;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = Math.random;
const money = Game.money;

// ================= teknik direktörler ve başkanlar =================
// Veri setindeki eski hoca kayıtlarını bilinen değişikliklerle güncelle
const COACH_FIX = { 'Fenerbahçe':'Domenico Tedesco', 'Beşiktaş':'Sergen Yalçın', 'Benfica':'José Mourinho', 'Juventus':'Luciano Spalletti', 'Roma':'Gian Piero Gasperini',
  'Bologna':'Vincenzo Italiano', 'Lazio':'Maurizio Sarri', 'Leverkusen':'Kasper Hjulmand', 'Atalanta':'Raffaele Palladino', 'Fiorentina':'Paolo Vanoli',
  'Nottingham Forest':'Sean Dyche', 'West Ham United':'Nuno Espírito Santo', 'Wolves':'Rob Edwards', 'Chelsea':'Liam Rosenior', 'Strasbourg':"Gary O'Neil",
  'Real Madrid':'Álvaro Arbeloa', 'Manchester United':'Michael Carrick', 'Heidenheim':'Frank Schmidt', 'Fortuna Sittard':'Danny Buijs', 'Gençlerbirliği':'Volkan Demirel', 'Tottenham':'Igor Tudor' };
// Boşta başlayan tanınmış hocalar
const FREE_COACHES = [ ['Xabi Alonso', 'Spain', 86, 'tiki', '3-4-2-1'], ['Rúben Amorim', 'Portugal', 80, 'gegen', '3-4-3'], ['Enzo Maresca', 'Italy', 80, 'tiki', '4-2-3-1'],
  ['Erik ten Hag', 'Netherlands', 74, 'tiki', '4-3-3'], ['Ange Postecoglou', 'Australia', 72, 'gegen', '4-3-3'], ['Stefano Pioli', 'Italy', 72, 'balanced', '4-2-3-1'],
  ['Thomas Frank', 'Denmark', 74, 'direct', '4-3-3'], ['Bruno Lage', 'Portugal', 66, 'balanced', '4-2-3-1'], ['Ivan Jurić', 'Croatia', 64, 'gegen', '3-4-2-1'],
  ['John Heitinga', 'Netherlands', 58, 'tiki', '4-3-3'], ['Vítor Pereira', 'Portugal', 64, 'balanced', '3-4-3'], ['Graham Potter', 'England', 70, 'tiki', '3-4-2-1'],
  ['Simone Inzaghi', 'Italy', 84, 'counter', '3-5-2'], ['Jürgen Klopp', 'Germany', 92, 'gegen', '4-3-3'], ['Fatih Terim', 'Turkey', 72, 'balanced', '4-4-2'],
  ['Şenol Güneş', 'Turkey', 66, 'balanced', '4-2-3-1'], ['Abdullah Avcı', 'Turkey', 62, 'tiki', '4-2-3-1'], ['Ole Gunnar Solskjær', 'Norway', 66, 'counter', '4-2-3-1'] ];
// Bilinen hocaların oyun anlayışı ve dizilişi
const COACH_STYLE = {
  'Pep Guardiola':['tiki','4-3-3',96], 'Mikel Arteta':['tiki','4-3-3',88], 'Luis Enrique':['tiki','4-3-3',90], 'Hansi Flick':['gegen','4-2-3-1',88], 'Roberto De Zerbi':['tiki','4-2-3-1',80],
  'Cesc Fàbregas':['tiki','4-2-3-1',68], 'Fabian Hürzeler':['tiki','4-2-3-1',70], 'Arne Slot':['tiki','4-2-3-1',86], 'Vincent Kompany':['tiki','4-2-3-1',82], 'Francesco Farioli':['tiki','4-3-3',72],
  'Liam Rosenior':['tiki','4-2-3-1',66], 'Manuel Pellegrini':['tiki','4-2-3-1',74], 'Maurizio Sarri':['tiki','4-3-3',76], 'Luciano Spalletti':['tiki','4-2-3-1',80], 'Vincenzo Italiano':['gegen','4-2-3-1',70],
  'Gian Piero Gasperini':['gegen','3-4-2-1',80], 'Antonio Conte':['wing','3-5-2',86], 'Massimiliano Allegri':['counter','3-5-2',80], 'Diego Simeone':['bus','4-4-2',88], 'José Mourinho':['counter','4-2-3-1',84],
  'José Bordalás':['direct','4-4-2',64], 'Sean Dyche':['direct','4-4-2',64], 'David Moyes':['counter','4-2-3-1',68], 'Nuno Espírito Santo':['counter','4-2-3-1',70], 'Unai Emery':['balanced','4-4-2',82],
  'Eddie Howe':['gegen','4-3-3',78], 'Oliver Glasner':['gegen','3-4-2-1',74], 'Niko Kovac':['balanced','3-4-2-1',72], 'Okan Buruk':['gegen','4-2-3-1',72], 'Domenico Tedesco':['gegen','4-2-3-1',70],
  'Sergen Yalçın':['tiki','4-2-3-1',62], 'Fatih Tekke':['direct','4-2-3-1',58], 'Álvaro Arbeloa':['balanced','4-3-3',66], 'Michael Carrick':['balanced','4-2-3-1',62], 'Ernesto Valverde':['balanced','4-2-3-1',74],
  'Marcelino':['counter','4-4-2',70], 'Rob Edwards':['balanced','3-4-2-1',58], "Gary O'Neil":['counter','4-2-3-1',60], 'Peter Bosz':['gegen','4-3-3',70], 'Robin van Persie':['balanced','4-3-3',60],
  'Igor Tudor':['gegen','3-4-2-1',66], 'Andoni Iraola':['gegen','4-2-3-1',72], 'Marco Silva':['tiki','4-2-3-1',70], 'Daniel Farke':['tiki','4-2-3-1',64], 'Cristian Chivu':['wing','3-5-2',70],
  'Kasper Hjulmand':['balanced','4-3-3',66], 'Sebastian Hoeneß':['tiki','3-4-2-1',72], 'Raffaele Palladino':['balanced','3-4-2-1',66], 'Carlos Corberán':['counter','5-3-2',62],
  'Frank Schmidt':['direct','4-2-3-1',62], 'Matías Almeyda':['gegen','4-2-3-1',64], 'Paulo Fonseca':['tiki','4-2-3-1',68], 'Adi Hütter':['gegen','4-4-2',66], 'Bruno Genesio':['balanced','4-2-3-1',64],
  'Rui Borges':['balanced','3-4-3',66], 'Steffen Baumgart':['direct','4-4-2',60], 'Dino Toppmöller':['gegen','4-2-3-1',66], 'Ole Werner':['balanced','4-4-2',62], 'Stanimir Stoilov':['counter','3-5-2',56],
  'Thomas Reis':['gegen','4-2-3-1',58], 'Emre Belözoğlu':['tiki','4-2-3-1',54], 'Selçuk İnan':['counter','4-2-3-1',52], 'Paolo Vanoli':['counter','3-5-2',58], 'Thomas Frank':['direct','4-3-3',74] };
const CHAIRS = {
  'Galatasaray':'Dursun Özbek', 'Fenerbahçe':'Sadettin Saran', 'Beşiktaş':'Serdal Adalı', 'Trabzonspor':'Ertuğrul Doğan', 'Başakşehir':'Göksel Gümüşdağ', 'Samsunspor':'Yüksel Yıldırım',
  'Göztepe':'Mehmet Sepil', 'Kasımpaşa':'Mehmet Fatih Saraç', 'Konyaspor':'Ömer Korkmaz', 'Eyüpspor':'Murat Özkaya', 'Alanyaspor':'Hasan Çavuşoğlu', 'Çaykur Rizespor':'İbrahim Turgut',
  'Manchester City':'Khaldoon Al Mubarak', 'Manchester United':'Joel Glazer', 'Chelsea':'Todd Boehly', 'Liverpool':'Tom Werner', 'Arsenal':'Stan Kroenke', 'Tottenham':'Peter Charrington',
  'Newcastle United':'Yasir Al-Rumayyan', 'Aston Villa':'Nassef Sawiris', 'Everton':'Dan Friedkin', 'Brighton':'Tony Bloom', 'Crystal Palace':'Steve Parish', 'West Ham United':'David Sullivan',
  'Fulham':'Shahid Khan', 'Wolves':'Jeff Shi', 'Nottingham Forest':'Evangelos Marinakis', 'Bournemouth':'Bill Foley', 'Brentford':'Cliff Crown', 'Leeds United':'Paraag Marathe', 'Sunderland':'Kyril Louis-Dreyfus', 'Burnley':'Alan Pace',
  'Real Madrid':'Florentino Pérez', 'Barcelona':'Joan Laporta', 'Atlético Madrid':'Enrique Cerezo', 'Sevilla':'José María del Nido Carrasco', 'Valencia':'Kiat Lim', 'Villarreal':'Fernando Roig',
  'Real Betis':'Ángel Haro', 'Athletic Bilbao':'Jon Uriarte', 'Real Sociedad':'Jokin Aperribay', 'Getafe':'Ángel Torres', 'Rayo Vallecano':'Raúl Martín Presa', 'Celta de Vigo':'Marián Mouriño', 'Osasuna':'Luis Sabalza', 'Girona':'Delfí Geli', 'Mallorca':'Andy Kohlberg',
  'Juventus':'Gianluca Ferrero', 'Inter':'Giuseppe Marotta', 'Milan':'Paolo Scaroni', 'Napoli':'Aurelio De Laurentiis', 'Roma':'Dan Friedkin', 'Lazio':'Claudio Lotito', 'Atalanta':'Antonio Percassi',
  'Bologna':'Joey Saputo', 'Torino':'Urbano Cairo', 'Genoa':'Dan Sucu', 'Como':'Mirwan Suwarso', 'Udinese':'Franco Soldati',
  'Bayern Münih':'Herbert Hainer', 'Borussia Dortmund':'Reinhold Lunow', 'Eintracht Frankfurt':'Mathias Beck', 'Stuttgart':'Dietmar Allgaier', 'Borussia Mönchengladbach':'Rainer Bonhof',
  'Werder Bremen':'Hubertus Hess-Grunewald', 'Union Berlin':'Dirk Zingler', 'Freiburg':'Eberhard Fugmann', 'St. Pauli':'Oke Göttlich', 'Mainz 05':'Stefan Hofmann',
  'Paris Saint-Germain':'Nasser Al-Khelaifi', 'Marsilya':'Pablo Longoria', 'AS Monaco':'Dmitry Rybolovlev', 'RC Lens':'Joseph Oughourlian',
  'Benfica':'Rui Costa', 'Porto':'André Villas-Boas', 'Sporting CP':'Frederico Varandas', 'Braga':'António Salvador' };
const STYLES = {
  tiki:     { n:'Topa sahip olma', d:'Kısa pas, sabırlı oyun, yüksek savunma hattı ve önde baskı.', forms:['4-3-3','4-2-3-1','4-1-4-1'] },
  gegen:    { n:'Gegenpress', d:'Top kaybında anında baskı, yüksek tempo, dikine oyun.', forms:['4-2-3-1','4-3-3','4-2-2-2','3-4-2-1'] },
  counter:  { n:'Kontra atak', d:'Derin blok, top kazanınca hızlı geçiş.', forms:['4-2-3-1','4-4-2','4-1-4-1','3-5-2'] },
  direct:   { n:'Direkt oyun', d:'Uzun toplar, ikinci toplar, hedef forvet ve bol orta.', forms:['4-4-2','4-4-1-1','4-2-3-1'] },
  wing:     { n:'Kanat oyunu', d:'Geniş oyun, kanat bekleri ve bol orta.', forms:['3-5-2','4-4-2','3-4-3','4-2-3-1'] },
  bus:      { n:'Savunma bloğu', d:'Derin ve kompakt savunma, az risk, duran toplar.', forms:['5-4-1','5-3-2','4-4-2','4-1-4-1'] },
  balanced: { n:'Dengeli', d:'Rakibe ve skora göre ayar yapan, dengeli bir oyun.', forms:['4-2-3-1','4-3-3','4-4-2','4-1-4-1'] } };
Game.STYLES = STYLES;
const NAT_OF_LG = { TR1:'TR', TR2:'TR', GB1:'GB', GB2:'GB', SC1:'GB', ES1:'ES', ES2:'ES', ARG1:'ES', MEX1:'ES', COL1:'ES', IT1:'IT', IT2:'IT', L1:'DE', L2:'DE', A1:'DE', C1:'DE', FR1:'FR', FR2:'FR', BE1:'FR' };
const NAT_NAME = { TR:'Turkey', GB:'England', ES:'Spain', IT:'Italy', DE:'Germany', FR:'France' };
const HOME_NAT = {}; if (G.WorldGen) for (const l of G.WorldGen.LEAGUES) HOME_NAT[l[0]] = l[5];
Game.homeNat = lg => HOME_NAT[lg] || null;
function genName(lg, seed) { if (Game.W && Game.W.fic && HOME_NAT[lg]) { const P = G.WorldGen.poolOf(HOME_NAT[lg]); const r = E.mkRng(seed); return [P.f[Math.floor(r() * P.f.length)] + ' ' + P.l[Math.floor(r() * P.l.length)], HOME_NAT[lg]]; } const pool = DB.NAMES[NAT_OF_LG[lg] || ['TR', 'GB', 'ES', 'IT', 'DE', 'FR'][seed % 6]]; const r = E.mkRng(seed); return [pool.f[Math.floor(r() * pool.f.length)] + ' ' + pool.l[Math.floor(r() * pool.l.length)], pool.n]; }

Game.initStaff = function () {
  const W = Game.W, S = Game.S; W.mgr = {}; let id = 1;
  const add = (o) => { o.id = id++; o.hist = o.hist || []; o.age = o.age || 40 + Math.floor(rnd() * 22); W.mgr[o.id] = o; return o; };
  for (const c of Object.values(W.clubs)) {
    let name = W.fic ? c.coach : COACH_FIX[c.name] || c.coach; let nat = c.coachNat || null;
    if (!name) { const g = genName(c.lg, DB.hash('m' + c.id)); name = g[0]; nat = g[1]; }
    const known = W.fic ? null : COACH_STYLE[name];
    const styleKeys = ['balanced', 'balanced', 'tiki', 'gegen', 'counter', 'direct', 'wing', 'bus'];
    const style = known ? known[0] : (c.rep < 45 && rnd() < 0.35 ? (rnd() < 0.5 ? 'bus' : 'counter') : styleKeys[DB.hash(name) % styleKeys.length]);
    const rep = known ? known[2] : clamp(Math.round(c.rep - 6 + (rnd() - 0.5) * 16), 8, 88);
    const m = add({ name, nat: nat || '', rep, style, form: known ? known[1] : null, club: c.id, since: S.date });
    c.mgr = m.id;
    const ch = (!W.fic && CHAIRS[c.name]) || genName(c.lg, DB.hash('c' + c.id))[0];
    c.chair = { name: ch, pat: 5 + (DB.hash('pat' + c.id) % 14), amb: clamp(Math.round(c.rep / 5) + (DB.hash('amb' + c.id) % 6), 3, 20) };
    c.bconf = 62; c.exp = null;
  }
  if (!W.fic) for (const f of FREE_COACHES) { if (Object.values(W.mgr).some(m => m.name === f[0])) continue; add({ name: f[0], nat: f[1], rep: f[2], style: f[3], form: f[4], club: null }); }
  for (let i = 0; i < (W.fic ? 90 : 70); i++) { const g = genName(['TR1', 'GB1', 'ES1', 'IT1', 'L1', 'FR1', 'PO1', 'NL1', 'BRA1', 'ARG1'][i % (W.fic ? 10 : 7)], 777 + i + (W.seed | 0)); add({ name: g[0], nat: g[1], rep: W.fic && i < 12 ? 62 + Math.floor(rnd() * 24) : 15 + Math.floor(rnd() * 50), style: Object.keys(STYLES)[i % 7], form: null, club: null }); }
};
Game.vacateSome = function () {
  const S = Game.S, W = Game.W; const cs = Object.values(W.clubs).sort(() => Math.random() - 0.5); let n = 0;
  for (const c of cs) { if (n >= 14 || !c.mgr || c.rep > 82) continue; const m = W.mgr[c.mgr]; m.club = null; c.mgr = null; c.vacantSince = S.date; n++; Game.news(`${c.name} teknik direktör arıyor`, `${c.name}, yaz döneminde ${m.name} ile yollarını ayırdı.`); }
};
Game.mgrOf = cid => { const c = Game.C(cid); return c && c.mgr ? Game.W.mgr[c.mgr] : null; };

// ================= kullanıcı profili ve itibar =================
Game.PAST = [ { k:'none', n:'Futbol geçmişi yok', r:0 }, { k:'amat', n:'Amatör futbolcu', r:5 }, { k:'semi', n:'Alt lig profesyoneli', r:11 }, { k:'pro', n:'Üst lig profesyoneli', r:18 }, { k:'intl', n:'Milli futbolcu', r:28 } ];
Game.LIC = [ { k:'none', n:'Lisans yok', r:0 }, { k:'c', n:'UEFA C', r:3 }, { k:'b', n:'UEFA B', r:7 }, { k:'a', n:'UEFA A', r:13 }, { k:'pro', n:'UEFA Pro', r:22 } ];
Game.startRep = (past, lic) => 8 + (Game.PAST.find(x => x.k === past) || Game.PAST[0]).r + (Game.LIC.find(x => x.k === lic) || Game.LIC[0]).r;
Game.repText = r => r >= 85 ? 'Dünya çapında' : r >= 70 ? 'Kıtasal' : r >= 55 ? 'Ulusal' : r >= 40 ? 'Bölgesel' : r >= 25 ? 'Yerel' : 'Tanınmıyor';
// Kulübün kabul edebileceği en düşük itibar
Game.needRep = cid => { const c = Game.C(cid); return clamp(Math.round(c.rep - 20 + (Game.L(c.lg).tier >= 2 ? -4 : 0)), 0, 99); };
Game.jobChance = function (cid) {
  const S = Game.S, me = S.me; const c = Game.C(cid);
  const gap = me.rep - Game.needRep(cid);
  let p = 1 / (1 + Math.exp(-gap / 4));
  const lic = Game.LIC.findIndex(x => x.k === me.lic); if (c.rep > 70 && lic < 4) p *= 0.4; // büyük kulüpler Pro lisans ister
  if (c.rep > 55 && lic < 2) p *= 0.5;
  if (me.style && c.chair && Game.styleFit(me.style, cid) > 0.7) p *= 1.15;
  if (S.sackedFrom && S.sackedFrom.includes(cid)) p *= 0.05;
  return clamp(p, 0, 0.97);
};
Game.styleFit = function (style, cid) { const sq = Game.squad(cid); const avg = k => sq.reduce((s, p) => s + (p.a[k] || 0), 0) / Math.max(1, sq.length); const m = { tiki: (avg('pas') + avg('tec') + avg('fir')) / 3, gegen: (avg('wor') + avg('sta') + avg('acc')) / 3, counter: (avg('pac') + avg('acc') + avg('pos')) / 3, direct: (avg('str') + avg('hea') + avg('jmp')) / 3, wing: (avg('cro') + avg('pac') + avg('sta')) / 3, bus: (avg('pos') + avg('mar') + avg('cnc')) / 3, balanced: 11 }[style] || 11; return clamp((m - 7) / 8, 0, 1); };
Game.vacancies = () => Object.values(Game.W.clubs).filter(c => !c.mgr && c.id !== Game.S.club).sort((a, b) => b.rep - a.rep);
Game.applyJob = function (cid) {
  const S = Game.S; S.apps = S.apps || [];
  if (S.apps.some(a => a.cid === cid && !a.done)) return 'Bu kulübe zaten başvurdunuz.';
  S.apps.push({ cid, date: S.date, due: Game.addDays(S.date, 2 + Math.floor(rnd() * 4)) });
  return `${Game.C(cid).name} yönetimine başvurunuz iletildi. Başkan ${Game.C(cid).chair.name} birkaç gün içinde size dönecek.`;
};
Game.checkApps = function () {
  const S = Game.S; for (const a of S.apps || []) {
    if (a.done || S.date < a.due) continue; a.done = true; const c = Game.C(a.cid);
    if (c.mgr) { Game.mail(c.name, 'Başvurunuz hakkında', `Başvurunuz için teşekkür ederiz, ancak teknik direktörlük görevi için başka bir isimle anlaştık.`, 'job'); continue; }
    if (rnd() < Game.jobChance(a.cid)) { const o = { id: S.id++, cid: a.cid, until: Game.addDays(S.date, 7) }; S.jobOffers = (S.jobOffers || []).concat([o]); Game.mail(c.name, 'İş teklifi', `Başkan ${c.chair.name}: Sizinle çalışmak istiyoruz. Teklifimiz ${o.until} tarihine kadar geçerli. Beklentimiz: <b>${Game.expectation(a.cid).n}</b>.`, 'jobOffer', { job: o.id }); }
    else Game.mail(c.name, 'Başvurunuz reddedildi', `Başkan ${c.chair.name}: Profilinizi değerlendirdik, ancak ${Game.repText(S.me.rep).toLowerCase()} bir itibara sahip bir teknik direktörle ilerlemek kulübümüzün hedeflerine uygun değil.${Game.LIC.findIndex(x => x.k === S.me.lic) < 4 && c.rep > 70 ? ' Ayrıca bu seviyede UEFA Pro lisansı şart.' : ''}`, 'job');
  }
};
Game.takeJob = function (cid) {
  const S = Game.S, c = Game.C(cid), W = Game.W;
  if (S.club) { const old = Game.C(S.club); old.mgr = null; old.vacantSince = S.date; S.me.hist.push({ club: S.club, from: S.since, to: S.date, left: 'ayrıldı' }); }
  if (c.mgr) { const m = W.mgr[c.mgr]; m.club = null; }
  c.mgr = 'me'; c.bconf = 60; S.club = cid; S.since = S.date; S.unemployed = false;
  S.tactic = Object.assign(E.DEFAULT_TACTIC(), { formation: Game.bestFormation(cid) });
  S.fam = { form: {}, poss: 0.5, press: 0.5, sp: 0.45 }; S.fam.form[S.tactic.formation] = 0.7;
  S.lineup = null; S.bench = null; S.captain = null; S.status = {}; S.promises = []; S.train = { focus: 'bal', int: 1, ind: {} }; S.tenure = {};
  S.board = { conf: 60, exp: Game.expectation(cid) }; S.fans = 55; S.harmony = 60; S.form = [];
  S.youthFac = clamp(Math.round(c.rep / 6), 4, 18); S.youthRec = clamp(Math.round(c.rep / 6) + 1, 4, 18); S.trainFac = clamp(Math.round(c.rep / 5.5), 5, 19);
  S.jobOffers = []; S.offers = S.offers.filter(o => o.stage === 'done');
  Game.assignStatuses(); Game.genYouthSquad(true);
  Game.news(`${c.name}'in yeni teknik direktörü ${S.me.name}`, `${c.name}, teknik direktörlük görevine ${S.me.name}'i getirdi. Başkan ${c.chair.name}: "Hedefimiz ${S.board.exp.n.toLowerCase()}."`);
  Game.mail('Başkan ' + c.chair.name, 'Hoş geldiniz', `${c.name} ailesine hoş geldiniz. Yönetimin bu sezondan beklentisi: <b>${S.board.exp.n}</b>. Transfer bütçeniz ${money(c.budget)}, haftalık maaş bütçeniz ${money(c.wageBudget)}.`, 'board');
  const leaders = Game.hierarchy().slice(0, 3).map(x => Game.P(x.id).name);
  Game.mail('Yardımcı antrenör', 'Soyunma odası hakkında', `Hocam, soyunma odasında sözü geçen isimler: <b>${leaders.join(', ')}</b>. Onların mutluluğu takımın genel moralini doğrudan belirler.`, 'staff');
};
Game.sackUser = function (reason) {
  const S = Game.S, c = Game.myClub();
  S.me.hist.push({ club: S.club, from: S.since, to: S.date, left: 'kovuldu' }); S.me.rep = clamp(S.me.rep - 6, 0, 99);
  S.sackedFrom = (S.sackedFrom || []).concat([S.club]);
  Game.mail('Başkan ' + c.chair.name, 'Görevinize son verildi', `${reason || 'Sonuçlar beklentimizin çok altında kaldı.'} Yönetim kurulu yollarımızı ayırma kararı aldı. Size teşekkür ederiz.<br><br>Artık boştasınız: boşta olan kulüplere başvurabilir veya gelecek teklifleri bekleyebilirsiniz.`, 'board');
  Game.news(`${c.name}'de ${S.me.name} dönemi sona erdi`, `${c.name}, kötü giden sonuçların ardından teknik direktör ${S.me.name} ile yollarını ayırdı.`);
  c.mgr = null; c.vacantSince = S.date; S.club = null; S.unemployed = true; S.lineup = null; S.youth = [];
};

// ================= stile göre yapay zekâ taktiği =================
Game.clubForm = function (cid) {
  const c = Game.C(cid), m = Game.mgrOf(cid); const st = STYLES[(m && m.style) || 'balanced'];
  if (c.form && c.formMgr === c.mgr && rnd() > 0.04) return c.form;
  const sq = Game.squad(cid); let best = null, bv = -1;
  const opts = m && m.form ? [m.form].concat(st.forms) : st.forms;
  opts.forEach((f, i) => { const xi = Game.pickXI(sq, f); const v = xi.reduce((s, p, j) => s + (p ? p.ca * DB.posFit(p, E.SLOT_POS[E.FORMATIONS[f][j]]) : 0), 0) * (1 + (opts.length - i) * 0.012); if (v > bv) { bv = v; best = f; } });
  c.form = best; c.formMgr = c.mgr; return best;
};
Game.aiTactic = function (cid, oppId, form, home) {
  const m = Game.mgrOf(cid); const style = (m && m.style) || 'balanced';
  const me = Game.teamRating(Game.pickXI(Game.squad(cid), form), form);
  const of = oppId ? Game.clubForm(oppId) : form; const opp = oppId ? Game.teamRating(Game.pickXI(Game.squad(oppId), of), of) : me;
  const d = me - opp + (home ? 3 : -3);
  const t = Object.assign(E.DEFAULT_TACTIC(), { formation: form });
  const S = (k, v) => t[k] = v;
  if (style === 'tiki') { S('passing', 0); S('tempo', 0); S('width', 1); S('lineHeight', 2); S('engagement', 2); S('pressing', 2); S('counterPress', true); S('approach', 'workBox'); S('crossFreq', 0); S('crossStyle', 'low'); S('gkDist', 'short'); }
  if (style === 'gegen') { S('passing', 1); S('tempo', 2); S('lineHeight', 2); S('engagement', 2); S('pressing', 2); S('counterPress', true); S('counter', true); S('tackling', 2); }
  if (style === 'counter') { S('passing', 2); S('tempo', 2); S('lineHeight', 0); S('engagement', 0); S('pressing', 0); S('counter', true); S('regroup', true); S('mentality', 1); }
  if (style === 'direct') { S('passing', 2); S('tempo', 2); S('crossFreq', 2); S('crossStyle', 'high'); S('gkDist', 'long'); S('approach', 'shootSight'); S('tackling', 2); }
  if (style === 'wing') { S('width', 2); S('crossFreq', 2); S('crossStyle', 'early'); }
  if (style === 'bus') { S('mentality', 0); S('lineHeight', 0); S('engagement', 0); S('pressing', 0); S('regroup', true); S('counter', true); S('passing', 2); S('timeWasting', 1); S('preventCrosses', true); S('tightMark', true); }
  // rakibe göre ayar
  if (d > 14) { t.mentality = Math.min(4, t.mentality + 1); if (style === 'counter' || style === 'bus') { t.lineHeight = 1; t.engagement = 1; } }
  if (d < -14) { t.mentality = Math.max(0, t.mentality - 1); t.lineHeight = Math.max(0, t.lineHeight - 1); t.counter = true; if (style === 'tiki' || style === 'gegen') t.engagement = 1; }
  // rol seçimleri: stile uygun
  const slots = E.FORMATIONS[form]; t.slots = slots.map(sl => { const g = E.slotGroup(sl); let role = E.DEFAULT_ROLE[g]; const ins = {};
    if (style === 'tiki') { if (g === 'FB') role = sl.includes('L') ? 'ifb' : 'fbs'; if (g === 'DM') role = 'dlp'; if (g === 'CM') role = 'pm'; if (g === 'ST') role = 'f9'; if (g === 'W') role = 'if'; }
    if (style === 'gegen') { if (g === 'ST') role = 'pf'; if (g === 'CM') role = 'b2b'; if (g === 'DM') role = 'bwm'; if (g === 'FB') role = 'fba'; }
    if (style === 'counter') { if (g === 'ST') role = 'p'; if (g === 'W') role = 'if'; if (g === 'DM') role = 'anc'; if (g === 'FB') role = 'fbd'; }
    if (style === 'direct') { if (g === 'ST') role = 'tm'; if (g === 'W' || g === 'WM') role = g === 'W' ? 'w' : 'wm'; if (g === 'CB') role = 'cb'; }
    if (style === 'wing') { if (g === 'FB') role = sl.includes('WB') ? 'wb' : 'fba'; if (g === 'W') role = 'w'; if (g === 'WM') role = 'wm'; if (g === 'ST') role = 'tm'; }
    if (style === 'bus') { if (g === 'FB') role = 'fbd'; if (g === 'DM') role = 'anc'; if (g === 'WM') role = 'dw'; if (g === 'ST') role = 'tm'; }
    if (sl.includes('WB') && role === 'fbs' && style !== 'bus') role = 'wb';
    return { role, ins }; });
  t.style = style;
  return t;
};
Game.scoutReport = function (cid) {
  const m = Game.mgrOf(cid), c = Game.C(cid); const form = Game.clubForm(cid); const st = STYLES[(m && m.style) || 'balanced'];
  const sq = Game.squad(cid).filter(Game.avail).sort((a, b) => b.ca - a.ca); const key = sq.filter(p => p.pos !== 'GK').slice(0, 3); if (sq[0] && sq[0].pos === 'GK') key.splice(1, 0, sq[0]); key.length = Math.min(key.length, 3);
  const fx = Game.allFixturesOf(cid).filter(x => x.hg != null).slice(-5);
  const res = fx.map(x => { const my = x.h === cid ? [x.hg, x.ag] : [x.ag, x.hg]; return my[0] > my[1] || (x.pens && (x.h === cid ? x.pens.h > x.pens.a : x.pens.a > x.pens.h) && my[0] === my[1]) ? 'G' : my[0] < my[1] ? 'M' : 'B'; });
  const inj = Game.squad(cid).filter(p => p.inj || p.ban).map(p => p.name);
  const tips = { tiki: 'Topu uzun süre tutmak isterler. Önde baskı ve hızlı geçişlerle savunma arkasını hedefleyin.', gegen: 'Top kaybında anında basarlar. Uzun ve direkt toplarla baskıyı aşabilirsiniz.', counter: 'Geride bekleyip kontra ararlar. Sabırlı oynayın, top kaybetmemeye özen gösterin.', direct: 'Uzun top ve ortalar yağdırırlar. Hava toplarında güçlü stoperler ve ortaları engellemek önemli.', wing: 'Kanatlardan bol orta açarlar. Ortaları engelleyin, kanat beklerinin arkasını hedefleyin.', bus: 'Derin bir blokla savunurlar. Kanatları kullanın, uzaktan şut ve duran toplar önemli.', balanced: 'Skora göre oyun anlayışlarını değiştirirler. Ezberden uzak durun.' };
  return { coach: m ? m.name : 'Geçici teknik direktör', style: st, styleKey: (m && m.style) || 'balanced', form, key, res, inj, tip: tips[(m && m.style) || 'balanced'] };
};

// ================= yapay zekâ kulüp yönetimi: kovulma, hoca atama =================
Game.aiBoards = function () {
  const S = Game.S, W = Game.W;
  for (const lg of Object.values(W.leagues)) {
    const tb = Game.table(lg.id); if (!tb.length || tb[0].p < 6) continue;
    const exp = lg.clubs.map(id => Game.C(id)).sort((a, b) => b.value - a.value).map(c => c.id);
    tb.forEach((row, i) => {
      const c = Game.C(row.id); if (!c || c.id === S.club || !c.mgr || c.mgr === 'me') return;
      const ex = exp.indexOf(c.id); const pos = i;
      const diff = (ex - pos) / Math.max(4, lg.clubs.length / 4); // + = beklentinin üstünde
      const recent = row.form.slice(-5); const rf = recent.reduce((s, x) => s + (x === 'G' ? 1 : x === 'B' ? 0.3 : -0.6), 0);
      c.bconf = clamp(c.bconf + diff * 1.6 + rf * 0.6 - (c.chair.amb - 10) * 0.08, 0, 100);
      const pat = c.chair.pat;
      if (c.bconf < 35 + (10 - pat) * 1.2 && row.p >= 7 && rnd() < 0.3) {
        const m = W.mgr[c.mgr]; m.club = null; m.rep = clamp(m.rep - 4, 5, 99); m.hist.push({ club: c.id, to: S.date, left: 'kovuldu' });
        c.mgr = null; c.vacantSince = S.date; c.bconf = 60; c.form = null;
        Game.news(`${c.name}'de ${m.name} görevden alındı`, `${c.name} Başkanı ${c.chair.name}, ligde ${pos + 1}. sırada bulunan takımda teknik direktör ${m.name} ile yolların ayrıldığını açıkladı.`);
        if (S.unemployed && Game.jobChance(c.id) > 0.25) Game.mail('Menajeriniz', `${c.name} teknik direktör arıyor`, `${c.name}, ${m.name} ile yollarını ayırdı. Profiliniz bu kulübe uygun görünüyor; İş merkezi'nden başvurabilirsiniz.`, 'job');
      }
    });
  }
  // boş kulüplere hoca ata
  for (const c of Object.values(W.clubs)) {
    if (c.mgr || c.id === S.club) continue; const days = Math.round((new Date(S.date) - new Date(c.vacantSince || S.date)) / 864e5);
    if (days < 6 + (DB.hash('v' + c.id + S.date.slice(0, 7)) % 10)) continue;
    if ((S.apps || []).some(a => a.cid === c.id && !a.done)) continue;
    if ((S.jobOffers || []).some(o => o.cid === c.id)) continue;
    const pool = Object.values(W.mgr).filter(m => !m.club && m.rep <= c.rep + 12 && m.rep >= c.rep - 30).sort((a, b) => b.rep - a.rep);
    const m = pool[Math.floor(rnd() * Math.min(4, pool.length))] || Object.values(W.mgr).find(x => !x.club);
    if (!m) continue; m.club = c.id; m.since = S.date; c.mgr = m.id; c.bconf = 65; c.form = null;
    Game.news(`${c.name}'in yeni teknik direktörü ${m.name}`, `${c.name}, boş olan teknik direktörlük koltuğu için ${m.name} ile anlaştı. Yeni hocanın oyun anlayışı: ${STYLES[m.style].n.toLowerCase()}.`);
  }
};
// istifa: itibar biraz düşer; yönetimle aran iyiyken istifa etmek daha çok konuşulur
Game.resign = function () {
  const S = Game.S, c = Game.myClub(); if (!c) return;
  const pen = S.board.conf >= 50 ? 4 : 2; S.me.rep = clamp(S.me.rep - pen, 0, 99);
  S.me.hist.push({ club: S.club, from: S.since, to: S.date, left: 'istifa etti' });
  Game.mail('Başkan ' + c.chair.name, 'İstifanız kabul edildi', `${S.board.conf >= 50 ? 'Kararınıza üzüldük; bu kulübe emeğiniz için teşekkür ederiz.' : 'İstifanızı kabul ediyoruz. Yolunuz açık olsun.'}<br><br>Artık boştasınız: boştaki kulüplere başvurabilir veya gelecek teklifleri bekleyebilirsiniz.`, 'board');
  Game.news(`${S.me.name} ${c.name}'deki görevinden istifa etti`, `${c.name} teknik direktörü ${S.me.name}, görevinden istifa ettiğini açıkladı.`);
  c.mgr = null; c.vacantSince = S.date; S.club = null; S.unemployed = true; S.lineup = null; S.youth = []; S.jobOffers = [];
};
// başarılıysan teknik direktörü olan daha büyük bir kulüp de seni isteyebilir (hocasını gönderip)
Game.poachCheck = function () {
  const S = Game.S; if (!S.club || rnd() > 0.012) return; const me = Game.myClub();
  if (Game.addDays(S.since, 150) > S.date) return; // yeni gelen hocaya hemen teklif gelmez
  const cand = Object.values(Game.W.clubs).filter(c => c.mgr && c.mgr !== 'me' && c.rep >= me.rep + 4 && (c.bconf || 60) < 45 && Game.jobChance(c.id) > 0.6 && !(S.jobOffers || []).some(o => o.cid === c.id));
  if (!cand.length) return; const c = cand[Math.floor(rnd() * Math.min(3, cand.length))];
  const o = { id: S.id++, cid: c.id, until: Game.addDays(S.date, 6), poach: true, mgr: c.mgr }; S.jobOffers = (S.jobOffers || []).concat([o]);
  Game.mail(c.name, 'Gizli görüşme talebi', `Başkan ${c.chair.name}: Mevcut teknik direktörümüzle yollarımızı ayırmayı düşünüyoruz ve ilk tercihimiz sizsiniz. Kabul ederseniz ${c.name} teknik direktörü olursunuz. Beklentimiz: <b>${Game.expectation(c.id).n}</b>. Teklif ${Game.fmtDate(o.until)} tarihine kadar geçerli.`, 'jobOffer', { job: o.id });
};
// kullanıcıya gelen iş teklifleri (başarılıysa büyük kulüpler ister)
Game.jobOfferCheck = function () {
  const S = Game.S; if (rnd() > (S.unemployed ? 0.06 : 0.02)) return;
  const vac = Game.vacancies().filter(c => Game.jobChance(c.id) > 0.55 && (!S.club || c.rep > Game.myClub().rep + 5));
  if (!vac.length) return; const c = vac[Math.floor(rnd() * Math.min(3, vac.length))];
  if ((S.jobOffers || []).some(o => o.cid === c.id)) return;
  const o = { id: S.id++, cid: c.id, until: Game.addDays(S.date, 7) }; S.jobOffers = (S.jobOffers || []).concat([o]);
  Game.mail(c.name, 'İş teklifi', `Başkan ${c.chair.name}: ${S.unemployed ? 'Boşta olduğunuzu biliyoruz.' : 'Kulübünüzdeki çalışmalarınızı takip ediyoruz.'} ${c.name} teknik direktörlüğü için sizinle anlaşmak istiyoruz. Teklif ${Game.fmtDate(o.until)} tarihine kadar geçerli. Beklentimiz: <b>${Game.expectation(c.id).n}</b>.`, 'jobOffer', { job: o.id });
};
Game.answerJob = function (jid, yes) {
  const S = Game.S, o = (S.jobOffers || []).find(x => x.id === jid); if (!o) return 'Bu teklif artık geçerli değil.';
  S.jobOffers = S.jobOffers.filter(x => x !== o);
  const c = Game.C(o.cid); if (c.mgr && !(o.poach && c.mgr === o.mgr)) return `${c.name} bu arada başka bir hocayla anlaştı.`;
  if (!yes) { if (o.poach) Game.news(`${c.name}'in teklifi reddedildi`, `${S.me.name}, ${c.name}'in teknik direktörlük teklifini geri çevirdi.`); return 'Teklifi geri çevirdiniz.'; }
  if (o.poach && c.mgr) { const m = Game.W.mgr[c.mgr]; if (m) { m.club = null; m.hist.push({ club: c.id, to: S.date, left: 'kovuldu' }); Game.news(`${c.name}'de ${m.name} görevden alındı`, `${c.name}, ${m.name} ile yollarını ayırdı. Yerine ${S.me.name} geliyor.`); } c.mgr = null; }
  if (S.club && o.poach) { const old = Game.myClub(); Game.news(`${S.me.name} yeni kulübüne geçiyor`, `${old.name} teknik direktörü ${S.me.name}, ${c.name} ile anlaştı ve görevinden ayrıldı.`); }
  Game.takeJob(o.cid); return `${c.name}'in yeni teknik direktörüsünüz!`;
};

// ================= kupalar =================
const CUP_NAMES = { TR:'Türkiye Kupası', GB:'FA Cup', ES:'Copa del Rey', IT:'Coppa Italia', DE:'DFB-Pokal', FR:'Coupe de France', PO1:'Taça de Portugal', NL1:'KNVB Beker', BE1:'Belçika Kupası', SC1:'Scottish Cup',
  A1:'ÖFB-Cup', C1:'İsviçre Kupası', DK1:'Danimarka Kupası', GR1:'Yunanistan Kupası', NO1:'Norveç Kupası', SE1:'Svenska Cupen', PL1:'Puchar Polski', KR1:'Hırvatistan Kupası', SER1:'Sırbistan Kupası', RO1:'Romanya Kupası',
  UKR1:'Ukrayna Kupası', RU1:'Rusya Kupası', TS1:'Çekya Kupası', BRA1:'Copa do Brasil', ARG1:'Copa Argentina', MEX1:'Copa MX', MLS1:'U.S. Open Cup', JAP1:"Emperor's Cup", RSK1:'Korea Cup', AUS1:'Australia Cup', COL1:'Copa Colombia', SA1:"King's Cup" };
const CTRY = { TR1:'TR', GB1:'GB', ES1:'ES', IT1:'IT', L1:'DE', FR1:'FR' };
// sezon içi tarih: 'MM-DD' + gün (0 pazar..6 cumartesi) → o haftadaki gün
Game.sDate = function (md, dw) { const y = +md.slice(0, 2) >= 7 ? Game.S.season : Game.S.season + 1; let d = y + '-' + md; const cur = new Date(d + 'T12:00:00Z').getUTCDay(); let diff = dw - cur; if (diff > 3) diff -= 7; if (diff < -3) diff += 7; return Game.addDays(d, diff); };
const CUP_DATES = ['08-27', '09-24', '10-29', '12-03', '01-14', '02-04', '03-04', '04-22', '05-13'];
const RNAME = n => ({ 2: 'Final', 4: 'Yarı final', 8: 'Çeyrek final', 16: 'Son 16', 32: 'Son 32', 64: 'Son 64', 128: 'Son 128' })[n] || n + ' takım';
const EURO = {
  CL: { n:'Avrupa Şampiyonlar Kupası', dw: 2, fin: '05-30', finDw: 6, prize: { part: 18.6e6, win: 2.1e6, draw: 0.7e6, po: 1e6, r16: 11e6, qf: 12.5e6, sf: 15e6, f: 18.5e6, champ: 6.5e6 } },
  EL: { n:'Avrupa Kupası', dw: 4, fin: '05-20', finDw: 3, prize: { part: 4.3e6, win: 0.45e6, draw: 0.15e6, po: 0.3e6, r16: 1.75e6, qf: 2.5e6, sf: 3.3e6, f: 6e6, champ: 4e6 } },
  ECL: { n:'Avrupa Federasyon Kupası', dw: 4, fin: '05-27', finDw: 3, prize: { part: 3.2e6, win: 0.4e6, draw: 0.13e6, po: 0.2e6, r16: 0.8e6, qf: 1.3e6, sf: 2.5e6, f: 3e6, champ: 2e6 } } };
Game.EURO = EURO;
const EURO_SLOTS = { GB1:[5,2,1], ES1:[5,2,1], IT1:[4,2,1], L1:[4,2,1], FR1:[3,2,1], PO1:[2,2,1], NL1:[2,2,1], BE1:[1,2,1], TR1:[1,2,1], SC1:[1,2,1], A1:[1,1,2], TS1:[1,2,1], C1:[1,1,2], DK1:[1,2,2], GR1:[1,2,2], NO1:[1,2,2], SE1:[0,1,3], PL1:[0,1,3], KR1:[1,1,2], SER1:[1,1,2], RO1:[0,1,3], UKR1:[0,1,2] };
const LP_DATES = ['09-16', '09-30', '10-21', '11-04', '11-25', '12-09', '01-20', '01-27'];
const KO_DATES = { po: ['02-17', '02-24'], r16: ['03-10', '03-17'], qf: ['04-07', '04-14'], sf: ['04-28', '05-05'] };

function mkMatch(comp, rname, d, h, a, extra) { return Object.assign({ comp, rn: rname, d, h, a, hg: null, ag: null }, extra || {}); }
Game.setupCups = function () {
  const S = Game.S, W = Game.W; S.cups = {};
  // ülke kupaları
  const byCountry = {};
  const rootOf = lg => { let l = lg; for (let k = 0; k < 5 && l.tier > 1 && W.leagues[l.top]; k++) l = W.leagues[l.top]; return l.id; };
  for (const lg of Object.values(W.leagues)) { const key = rootOf(lg); (byCountry[key] = byCountry[key] || []).push(...lg.clubs); }
  for (const key in byCountry) {
    const teams = byCountry[key].slice().sort((a, b) => Game.C(b).rep - Game.C(a).rep);
    const id = 'CUP_' + key; const name = W.fic ? Game.L(key).country + ' Kupası' : CUP_NAMES[CTRY[key]] || CUP_NAMES[key] || (Game.L(key).country + ' Kupası');
    const R = Math.ceil(Math.log2(teams.length)); const dates = CUP_DATES.slice(-R).map(md => Game.sDate(md, md === '05-13' ? 3 : 3));
    S.cups[id] = { id, name, type: 'cup', lg: key, teams, rounds: [], ri: 0, dates, winner: null, size: Math.pow(2, R) };
    Game.cupDraw(id);
  }
  // Avrupa
  const prev = S.lastTables || null;
  const taken = new Set();
  for (const k of ['CL', 'EL', 'ECL']) {
    const list = [];
    for (const lid in EURO_SLOTS) { const lg = W.leagues[lid]; if (!lg) continue; const n = EURO_SLOTS[lid][['CL', 'EL', 'ECL'].indexOf(k)];
      const order = prev && prev[lid] ? prev[lid].filter(id => lg.clubs.includes(id)) : lg.clubs.slice().sort((a, b) => Game.C(b).rep - Game.C(a).rep);
      let c = 0; for (const id of order) { if (c >= n) break; if (taken.has(id)) continue; list.push(id); taken.add(id); c++; } }
    // 36'ya tamamla
    const extra = Object.keys(EURO_SLOTS).flatMap(lid => (W.leagues[lid] ? W.leagues[lid].clubs : [])).filter(id => !taken.has(id)).sort((a, b) => Game.C(b).rep - Game.C(a).rep);
    while (list.length < 36 && extra.length) { const id = extra.shift(); list.push(id); taken.add(id); }
    list.length = Math.min(36, list.length);
    const id = k; const lp = Game.euroLeaguePhase(k, list);
    S.cups[id] = { id, name: EURO[k].n, type: 'euro', teams: list, rounds: [lp], ri: 0, winner: null, prizeK: k };
  }
};
Game.cupDraw = function (id) {
  const S = Game.S, cup = S.cups[id];
  let alive = cup.rounds.length ? cup.rounds[cup.rounds.length - 1].ties.map(t => t.w) : cup.teams.slice();
  const ri = cup.rounds.length; const d = cup.dates[ri]; if (!d) return;
  let ties = [], byes = [];
  if (ri === 0 && alive.length < cup.size) { const nBye = cup.size - alive.length; byes = alive.slice(0, nBye); alive = alive.slice(nBye); }
  alive = alive.sort(() => rnd() - 0.5);
  const fin = alive.length === 2 && !byes.length;
  for (let i = 0; i + 1 < alive.length; i += 2) {
    // alt lig takımı ev sahibi olur
    let h = alive[i], a = alive[i + 1]; if (Game.C(h).rep > Game.C(a).rep + 10 && !fin) [h, a] = [a, h];
    const m = mkMatch(id, RNAME(cup.size >> ri), d, h, a, { ko: true, neutral: fin });
    ties.push({ h, a, m: [m], w: null });
  }
  for (const b of byes) ties.push({ h: b, a: null, m: [], w: b, bye: true });
  cup.rounds.push({ n: RNAME(cup.size >> ri), d, ties });
  const me = S.club; const t = ties.find(x => !x.bye && (x.h === me || x.a === me));
  if (t) { const opp = t.h === me ? t.a : t.h; Game.mail(cup.name, `${cup.name} ${RNAME(cup.size >> ri)} kurası çekildi`, `Rakibimiz <b>${Game.C(opp).name}</b> (${Game.L(Game.C(opp).lg).name}). Maç ${Game.fmtDate(d, true)} tarihinde ${t.h === me ? 'evimizde' : fin ? 'tarafsız sahada' : 'deplasmanda'} oynanacak. Tek maç eleme; beraberlikte uzatma ve penaltılar.`, 'cup'); }
  else if (byes.includes(me)) Game.mail(cup.name, `${cup.name}: Bu turu bay geçiyoruz`, `Üst sıralarda yer aldığımız için ilk turu bay geçtik. Bir sonraki turda sahneye çıkacağız.`, 'cup');
};
Game.euroLeaguePhase = function (k, list) {
  // 4 torba; her takım 8 farklı rakiple oynar
  const pots = list.slice().sort((a, b) => Game.C(b).rep - Game.C(a).rep);
  const order = []; for (let i = 0; i < 9; i++) for (let p = 0; p < 4; p++) if (pots[p * 9 + i] != null) order.push(pots[p * 9 + i]);
  const t = order.slice(); if (t.length % 2) t.push(null); const n = t.length; const rounds = [];
  for (let r = 0; r < n - 1; r++) { const m = []; for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; if (a != null && b != null) m.push((r + i) % 2 ? [b, a] : [a, b]); } rounds.push(m); t.splice(1, 0, t.pop()); }
  const pick = [0, 4, 9, 13, 18, 22, 27, 31].map(i => rounds[i % rounds.length]);
  const md = pick.map((r, i) => r.map(([h, a]) => mkMatch(k, 'Lig aşaması ' + (i + 1) + '. maç', Game.sDate(LP_DATES[i], EURO[k].dw), h, a, { lp: true })));
  return { n: 'Lig aşaması', lp: true, md, ties: [] };
};
Game.euroTable = function (k) {
  const cup = Game.S.cups[k]; const lp = cup.rounds[0]; const T = {};
  cup.teams.forEach(id => T[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] });
  for (const r of lp.md) for (const m of r) { if (m.hg == null) continue; const h = T[m.h], a = T[m.a]; h.p++; a.p++; h.gf += m.hg; h.ga += m.ag; a.gf += m.ag; a.ga += m.hg;
    if (m.hg > m.ag) { h.w++; a.l++; h.pts += 3; h.form.push('G'); a.form.push('M'); } else if (m.hg < m.ag) { a.w++; h.l++; a.pts += 3; h.form.push('M'); a.form.push('G'); } else { h.d++; a.d++; h.pts++; a.pts++; h.form.push('B'); a.form.push('B'); } }
  return Object.values(T).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
};
function twoLeg(comp, rn, dts, seeded, other) { const m1 = mkMatch(comp, rn + ' (ilk maç)', dts[0], other, seeded, { ko: true, leg: 1 }); const m2 = mkMatch(comp, rn + ' (rövanş)', dts[1], seeded, other, { ko: true, leg: 2, first: null }); return { h: seeded, a: other, m: [m1, m2], w: null }; }
Game.euroNext = function (k) {
  const S = Game.S, cup = S.cups[k]; const last = cup.rounds[cup.rounds.length - 1]; const dw = EURO[k].dw;
  const D = key => KO_DATES[key].map(md => Game.sDate(md, dw));
  let r;
  if (last.lp) { const tb = Game.euroTable(k); cup.lpTable = tb.map(x => x.id); const seeds = tb.slice(8, 16).map(x => x.id), others = tb.slice(16, 24).map(x => x.id).sort(() => rnd() - 0.5);
    r = { n: 'Play-off', key: 'po', ties: seeds.map((s, i) => twoLeg(k, 'Play-off', D('po'), s, others[i])) };
    for (const x of tb.slice(24)) if (x.id === S.club) Game.mail(EURO[k].n, 'Avrupa\'ya veda', `Lig aşamasını ${tb.indexOf(x) + 1}. sırada bitirdik ve elendik.`, 'cup');
  } else if (last.key === 'po') { const top8 = cup.lpTable.slice(0, 8); const win = last.ties.map(t => t.w).sort(() => rnd() - 0.5); r = { n: 'Son 16', key: 'r16', ties: top8.map((s, i) => twoLeg(k, 'Son 16', D('r16'), s, win[i])) }; }
  else if (last.key === 'r16' || last.key === 'qf') { const win = last.ties.map(t => t.w).sort(() => rnd() - 0.5); const key = last.key === 'r16' ? 'qf' : 'sf'; const nm = key === 'qf' ? 'Çeyrek final' : 'Yarı final'; r = { n: nm, key, ties: [] }; for (let i = 0; i < win.length; i += 2) r.ties.push(twoLeg(k, nm, D(key), win[i], win[i + 1])); }
  else if (last.key === 'sf') { const win = last.ties.map(t => t.w); const m = mkMatch(k, 'Final', Game.sDate(EURO[k].fin, EURO[k].finDw), win[0], win[1], { ko: true, neutral: true }); r = { n: 'Final', key: 'f', ties: [{ h: win[0], a: win[1], m: [m], w: null }] }; }
  else return;
  // ilk maçı rövanşa bağla
  r.ties.forEach(t => { if (t.m[1]) t.m[1].firstRef = true; });
  cup.rounds.push(r);
  const t = r.ties.find(x => x.h === S.club || x.a === S.club);
  if (t) { const opp = t.h === S.club ? t.a : t.h; Game.mail(EURO[k].n, `${EURO[k].n} ${r.n} kurası`, `Rakibimiz <b>${Game.C(opp).name}</b> (${Game.L(Game.C(opp).lg).country}). ${t.m.length > 1 ? `İlk maç ${Game.fmtDate(t.m[0].d)}, rövanş ${Game.fmtDate(t.m[1].d)}. Toplam skorda eşitlik olursa rövanşta uzatma ve penaltılar oynanır.` : `Final ${Game.fmtDate(t.m[0].d)} tarihinde tarafsız sahada.`}`, 'cup'); }
};
// bir turun tüm maçları bitti mi? kazananları belirle ve sonraki turu çek
Game.cupProgress = function () {
  const S = Game.S;
  for (const id in S.cups) {
    const cup = S.cups[id]; if (cup.winner) continue; const last = cup.rounds[cup.rounds.length - 1]; if (!last) continue;
    if (last.lp) { if (last.md.flat().every(m => m.hg != null)) { if (!last.done) { last.done = true; Game.euroNext(id); } } continue; }
    if (!last.ties.every(t => t.bye || t.m.every(m => m.hg != null))) continue;
    if (last.done) continue; last.done = true;
    for (const t of last.ties) { if (t.bye) continue; t.w = Game.tieWinner(t); const loser = t.w === t.h ? t.a : t.h;
      if (cup.type === 'euro') { const pz = EURO[cup.prizeK].prize; const k = { po: 'r16', r16: 'qf', qf: 'sf', sf: 'f' }[last.key]; if (k) Game.C(t.w).balance += pz[k]; if (last.key === 'f') Game.C(t.w).balance += pz.champ; }
      else { const lvl = Game.L(Game.C(t.w).lg); Game.C(t.w).balance += Math.round((cup.size >> cup.rounds.length) <= 2 ? 3e6 : 2e5 * Math.pow(1.6, cup.rounds.length)); }
      if (loser === S.club) Game.mail(cup.name, `${cup.name}'ya veda ettik`, `${last.n} turunda ${Game.C(t.w).name}'e elendik.`, 'cup');
    }
    if (last.ties.length === 1 && !last.ties[0].bye) { const w = last.ties[0].w; cup.winner = w; S.hist = S.hist || []; (S.trophies = S.trophies || []).push({ season: S.season, comp: cup.name, club: w });
      Game.news(`${cup.name} ${Game.C(w).name}'in!`, `${cup.name} finalinde ${Game.C(w).name} şampiyon oldu.`);
      if (w === S.club) { S.me.rep = clamp(S.me.rep + (cup.type === 'euro' ? (id === 'CL' ? 14 : 8) : 5), 0, 99); S.board.conf = clamp(S.board.conf + 20, 0, 100); S.fans = clamp(S.fans + 15, 0, 100); Game.mail('Başkan ' + Game.myClub().chair.name, 'Kupa bizim!', `${cup.name} zaferi için tebrikler hocam! Taraftarlarımız sokaklarda.`, 'board'); }
      continue; }
    if (cup.type === 'cup') Game.cupDraw(id); else Game.euroNext(id);
  }
};
Game.tieWinner = function (t) {
  const sc = { [t.h]: 0, [t.a]: 0 };
  for (const m of t.m) { sc[m.h] += m.hg; sc[m.a] += m.ag; }
  const last = t.m[t.m.length - 1];
  if (sc[t.h] !== sc[t.a]) return sc[t.h] > sc[t.a] ? t.h : t.a;
  if (last.pens) return last.pens.h > last.pens.a ? last.h : last.a;
  return rnd() < 0.5 ? t.h : t.a;
};
Game.tieOf = function (m) { const cup = Game.S.cups[m.comp]; if (!cup) return null; for (const r of cup.rounds) for (const t of r.ties || []) if (t.m.includes(m)) return t; return null; };
Game.aggFor = function (m) { if (m.leg !== 2) return null; const t = Game.tieOf(m); if (!t) return null; const f = t.m[0]; return [f.ag, f.hg]; };
Game.compName = function (id) { if (!id) return ''; const S = Game.S; if (S.cups && S.cups[id]) return S.cups[id].name; const l = Game.L(id); return l ? l.name : id; };

// tüm maçlar (lig + kupa) için ortak erişim
Game.cupMatches = function () { const out = []; const S = Game.S; for (const id in S.cups || {}) for (const r of S.cups[id].rounds) { if (r.lp) r.md.forEach(x => out.push(...x)); else r.ties.forEach(t => out.push(...t.m)); } return out; };
Game.matchesOn = function (d) {
  const S = Game.S, out = [];
  for (const lid in S.fixtures) for (const r of S.fixtures[lid]) for (const m of r) if (m.d === d) { if (!m.comp) m.comp = lid; out.push(m); }
  for (const m of Game.cupMatches()) if (m.d === d) out.push(m);
  return out;
};
Game.allFixturesOf = function (cid) {
  const S = Game.S, out = [];
  for (const lid in S.fixtures) for (const r of S.fixtures[lid]) for (const m of r) if (m.h === cid || m.a === cid) { if (!m.comp) m.comp = lid; out.push(m); }
  for (const m of Game.cupMatches()) if (m.h === cid || m.a === cid) out.push(m);
  return out.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
};

// ================= yapay zekâ kadro gelişimi =================
Game.aiYouth = function () {
  const W = Game.W; let gid = 80000000 + Game.S.season * 10000;
  for (const c of Object.values(W.clubs)) {
    if (c.id === Game.S.club) continue; const n = 2 + Math.floor(rnd() * 2) + (c.rep > 70 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const pos = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'][Math.floor(rnd() * 10)]; const age = 17 + Math.floor(rnd() * 2);
      const pa = clamp(Math.round(60 + c.rep * 0.9 + (rnd() - 0.35) * 60 + (rnd() < 0.01 ? 40 : 0)), 55, 195); const ca = clamp(Math.round(45 + c.rep * 0.35 + rnd() * 20), 35, pa);
      const g = genName(c.lg, gid);
      const p = { id: gid++, name: g[0], dob: (Game.seasonYear() - age) + '-0' + (1 + Math.floor(rnd() * 9)) + '-1' + Math.floor(rnd() * 9), pos, foot: rnd() < 0.25 ? 'L' : 'R', height: 170 + Math.floor(rnd() * 20), nat: g[1], value: 50, peak: 50, contract: Game.seasonYear() + 3, club: c.id, apps: 0, mins: 0, goals: 0, ast: 0, yc: 0, rc: 0, caps: 0, img: '', real: false, caT: ca };
      DB.finishPlayer(p, c.lg); p.pa = pa; p.value = DB.valueFor(p.ca, p.pa, age, c.lg); p.wage = 300 + Math.round(rnd() * 500);
      W.players[p.id] = p; c.players.push(p.id);
    }
    // şişkin kadroyu buda
    const sq = Game.squad(c.id).sort((a, b) => a.ca - b.ca);
    while (c.players.length > 32) { const p = sq.shift(); c.players = c.players.filter(x => x !== p.id); p.club = null; p.free = true; }
  }
};
Game.clubSeasonUpdate = function () {
  // kulüp itibarı ve bütçesi sezon sonuçlarına göre değişir
  const S = Game.S, W = Game.W;
  for (const lg of Object.values(W.leagues)) { const tb = Game.table(lg.id); const n = tb.length;
    tb.forEach((r, i) => { const c = Game.C(r.id); if (!c) return; const exp = lg.clubs.map(id => Game.C(id)).sort((a, b) => b.value - a.value).findIndex(x => x.id === c.id);
      c.rep = clamp(Math.round(c.rep + (exp - i) * 0.35 + (i === 0 ? 3 : 0)), 5, 99);
      const tv = (lg.tier === 1 ? (DB.LG_WAGE[lg.id] || 0.6) * 45e6 : 6e6) * (1 - i / n * 0.55);
      c.balance += Math.round(tv); c.lastPos = i + 1; }); }
  S.lastTables = {}; for (const lg of Object.values(W.leagues)) S.lastTables[lg.id] = Game.table(lg.id).map(x => x.id);
};
Game.userRepSeason = function (pos, expPos, n) {
  const S = Game.S; if (!S.club) return; const d = (expPos - pos) / Math.max(3, n / 5);
  S.me.rep = clamp(Math.round(S.me.rep + d * 3 + (pos === 1 ? 6 : 0) + (Game.L(Game.myClub().lg).tier === 1 ? 1 : 0)), 0, 99);
};
})(typeof window !== 'undefined' ? window : globalThis);

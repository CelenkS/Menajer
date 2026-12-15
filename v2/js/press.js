// Bağlama duyarlı basın toplantıları: derbi, form, puan durumu, sakatlıklar, transferler, rakip, maç sonu olayları
(function (G) {
'use strict';
const Game = G.Game;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const pick = (arr, r) => arr[Math.floor((r == null ? Math.random() : r) * arr.length) % arr.length];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------------- derbiler ----------------
const DERBY = [
  ['Galatasaray', 'Fenerbahçe', 'Kıtalararası derbi'], ['Galatasaray', 'Beşiktaş', 'İstanbul derbisi'], ['Fenerbahçe', 'Beşiktaş', 'İstanbul derbisi'],
  ['Trabzonspor', 'Fenerbahçe', 'Karadeniz-İstanbul rekabeti'], ['Trabzonspor', 'Galatasaray', 'büyük rekabet'], ['Trabzonspor', 'Beşiktaş', 'büyük rekabet'],
  ['Göztepe', 'Karşıyaka', 'İzmir derbisi'], ['Kocaelispor', 'Sakaryaspor', 'Marmara derbisi'], ['Başakşehir', 'Galatasaray', 'İstanbul maçı'], ['Kasımpaşa', 'Beşiktaş', 'İstanbul maçı'],
  ['Real Madrid', 'Barcelona', 'El Clásico'], ['Real Madrid', 'Atlético Madrid', 'Madrid derbisi'], ['Barcelona', 'Espanyol', 'Barselona derbisi'], ['Sevilla', 'Real Betis', 'Sevilla derbisi'], ['Athletic Bilbao', 'Real Sociedad', 'Bask derbisi'],
  ['Manchester United', 'Manchester City', 'Manchester derbisi'], ['Liverpool', 'Everton', 'Merseyside derbisi'], ['Liverpool', 'Manchester United', 'Kuzeybatı rekabeti'], ['Arsenal', 'Tottenham', 'Kuzey Londra derbisi'], ['Chelsea', 'Tottenham', 'Londra derbisi'], ['Arsenal', 'Chelsea', 'Londra derbisi'], ['Newcastle United', 'Sunderland', 'Tyne-Wear derbisi'], ['Aston Villa', 'Birmingham City', 'İkinci Şehir derbisi'],
  ['Inter', 'Milan', 'Derby della Madonnina'], ['Roma', 'Lazio', 'Roma derbisi'], ['Juventus', 'Torino', 'Torino derbisi'], ['Juventus', 'Inter', "Derby d'Italia"], ['Genoa', 'Sampdoria', 'Ceneviz derbisi'], ['Napoli', 'Roma', 'Güney derbisi'],
  ['Borussia Dortmund', 'Schalke 04', 'Revier derbisi'], ['Bayern Münih', 'Borussia Dortmund', 'Der Klassiker'], ['Hamburger SV', 'St. Pauli', 'Hamburg derbisi'], ['Köln', 'Borussia Mönchengladbach', 'Ren derbisi'],
  ['Paris Saint-Germain', 'Olympique Marseille', 'Le Classique'], ['Lyon', 'Saint-Étienne', 'Rhône derbisi'], ['OGC Nice', 'AS Monaco', 'Riviera derbisi'], ['RC Lens', 'Lille', 'Kuzey derbisi'], ['Paris FC', 'Paris Saint-Germain', 'Paris derbisi'],
  ['Ajax', 'Feyenoord', 'De Klassieker'], ['Ajax', 'PSV Eindhoven', 'Hollanda zirvesi'], ['PSV Eindhoven', 'Feyenoord', 'Hollanda zirvesi'],
  ['Benfica', 'Porto', 'O Clássico'], ['Benfica', 'Sporting CP', 'Lizbon derbisi'], ['Porto', 'Sporting CP', 'Portekiz zirvesi'],
  ['Celtic', 'Rangers', 'Old Firm'], ['Olympiakos', 'Panathinaikos', 'Ezeli rekabet'], ['Club Brugge', 'Anderlecht', 'Belçika klasiği'], ['Anderlecht', 'Standard Liège', 'Belçika klasiği'], ['Anderlecht', 'Union Saint-Gilloise', 'Brüksel derbisi']
];
Game.derbyOf = function (a, b) {
  const A = Game.C(a), B = Game.C(b); if (!A || !B) return null;
  for (const [x, y, n] of DERBY) if ((A.name === x && B.name === y) || (A.name === y && B.name === x)) return n;
  // kurgusal dünya: aynı şehrin iki kulübü (şehir adı en fazla iki kulüpte geçer; "City", "FC" gibi kalıp sözcükler çok kulüpte geçtiği için elenir)
  const W = Game.W; if (!W._cityTok) { const f = {}; for (const c of Object.values(W.clubs)) for (const t of new Set(c.name.split(' '))) f[t] = (f[t] || 0) + 1; W._cityTok = f; }
  const LA = Game.L(A.lg), LB = Game.L(B.lg); if (!LA || !LB || LA.country !== LB.country) return null;
  const tb = new Set(B.name.split(' ')); for (const t of A.name.split(' ')) if (t.length >= 3 && tb.has(t) && W._cityTok[t] === 2) return t + ' derbisi';
  return null;
};

// ---------------- gazeteciler (kurgusal) ----------------
const OUTLETS = ['Tribün Gazetesi', 'Gol Hattı TV', 'Futbol Ekspres', 'Orta Saha Dergisi', 'Kale Arkası Radyo', 'Spor Masası', 'Taç Çizgisi', 'Saha İçi Podcast', 'Ofsayt Haber', 'Son Düdük'];
const FIRST = ['Ayşe', 'Mehmet', 'Deniz', 'Cem', 'Elif', 'Burak', 'Selin', 'Hakan', 'Zeynep', 'Kaan', 'Ebru', 'Tamer', 'Gizem', 'Volkan', 'Nazlı', 'Oğuz', 'Seda', 'Erkan'];
const LAST = ['Yalçın', 'Demirtaş', 'Akın', 'Özkan', 'Sevim', 'Karaca', 'Tunç', 'Bilgin', 'Uysal', 'Erten', 'Kalkan', 'Önal', 'Duman', 'Çetin', 'Sezer', 'Gök'];
function reporter() { return { who: pick(FIRST) + ' ' + pick(LAST), outlet: pick(OUTLETS) }; }

// ---------------- bağlam ----------------
function streak(form) { if (!form.length) return { k: null, n: 0 }; const last = form[form.length - 1]; let n = 0; for (let i = form.length - 1; i >= 0 && form[i] === last; i--) n++; return { k: last, n }; }
function unbeaten(form) { let n = 0; for (let i = form.length - 1; i >= 0 && form[i] !== 'M'; i--) n++; return n; }
function winless(form) { let n = 0; for (let i = form.length - 1; i >= 0 && form[i] !== 'G'; i--) n++; return n; }
function context(fx) {
  const S = Game.S, me = Game.myClub(), oppId = fx.h === S.club ? fx.a : fx.h, opp = Game.C(oppId), home = fx.h === S.club;
  const lg = Game.L(me.lg), isLeague = fx.comp === me.lg;
  const tb = Game.table(me.lg), n = tb.length; const myPos = tb.findIndex(x => x.id === me.id) + 1, oppPos = tb.findIndex(x => x.id === oppId) + 1;
  const played = tb.find(x => x.id === me.id) || { p: 0, pts: 0 };
  const leader = tb[0] || { pts: 0 }, second = tb[1] || { pts: 0 };
  const zones = Game.zones(me.lg); const down = zones.find(z => z.k === 'down');
  const safePts = down ? (tb[down.from - 2] || { pts: 0 }).pts : 0;
  const sq = Game.squad(S.club);
  const key = sq.slice().sort((a, b) => b.ca - a.ca).slice(0, 14);
  const injured = key.filter(p => p.inj > 0).sort((a, b) => b.ca - a.ca);
  const banned = key.filter(p => p.ban > 0);
  const form = S.form || [];
  const oppSq = Game.squad(oppId);
  const oppStar = oppSq.filter(p => p.st && p.st.goals >= 3).sort((a, b) => b.st.goals - a.st.goals)[0] || oppSq.slice().sort((a, b) => b.ca - a.ca)[0];
  const myStar = sq.filter(p => p.st && p.st.apps >= 3).sort((a, b) => (b.formAvg || 0) - (a.formAvg || 0))[0];
  const unhappy = sq.filter(p => p.morale < 40).sort((a, b) => Game.influence(b) - Game.influence(a))[0];
  const signing = (S.transfers || []).find(t => t.to === S.club && Game.addDays(t.date, 40) >= S.date);
  const sold = (S.transfers || []).find(t => t.from === S.club && Game.addDays(t.date, 30) >= S.date && t.fee > 0);
  const om = Game.mgrOf ? Game.mgrOf(oppId) : null;
  // ilk devre maçı
  let h2h = null;
  if (isLeague) for (const r of S.fixtures[me.lg] || []) for (const m of r) if (m.hg != null && ((m.h === S.club && m.a === oppId) || (m.a === S.club && m.h === oppId))) h2h = { my: m.h === S.club ? m.hg : m.ag, op: m.h === S.club ? m.ag : m.hg };
  const lastFx = Game.lastUserResult ? Game.lastUserResult() : null;
  return { S, me, opp, oppId, home, lg, isLeague, tb, n, myPos, oppPos, played, leader, second, safePts, down, injured, banned, form, oppStar, myStar, unhappy, signing, sold, om, h2h,
    derby: Game.derbyOf(S.club, oppId), cup: !isLeague, cupName: Game.compName ? Game.compName(fx.comp) : '', round: fx.rn || '', final: /final/i.test(fx.rn || '') && !/yarı|çeyrek/i.test(fx.rn || ''),
    stk: streak(form), unb: unbeaten(form), wl: winless(form), conf: S.board.conf, fans: S.fans, first: form.length === 0, gap: Math.max(0, myPos > 1 ? leader.pts - played.pts : played.pts - second.pts),
    big: oppPos && oppPos <= 3 && myPos <= 4 && played.p >= 4, fav: (me.rep - opp.rep) + (home ? 4 : -4), stadium: Game.C(fx.h), ...extra(fx, me, opp, oppId, tb, sq, form) };
}
// ek bağlam: gol kuraklığı, savunma, genç yıldız, takvim yoğunluğu, transfer dönemi, rakibin formu, stat projesi, kaptan
function extra(fx, me, opp, oppId, tb, sq, form) {
  const S = Game.S; const my = tb.find(x => x.id === me.id) || { p: 0, gf: 0, ga: 0 }; const op = tb.find(x => x.id === oppId) || { p: 0, form: [], gf: 0, ga: 0 };
  const res = []; for (const lid in S.fixtures) for (const r of S.fixtures[lid] || []) for (const m of r) if (m.hg != null && (m.h === S.club || m.a === S.club)) res.push({ d: m.d, f: m.h === S.club ? m.hg : m.ag, a: m.h === S.club ? m.ag : m.hg });
  res.sort((a, b) => a.d < b.d ? -1 : 1); const last = res.slice(-4);
  const dry = last.length >= 3 && last.every(r => r.f === 0) ? last.length : last.slice(-2).every(r => r.f === 0) && last.length >= 2 ? 2 : 0;
  const leaky = last.length >= 3 ? last.reduce((t, r) => t + r.a, 0) : 0;
  const young = sq.filter(p => Game.age(p) <= 20 && p.st && p.st.apps >= 3 && (p.formAvg || 0) >= 6.9).sort((a, b) => (b.formAvg || 0) - (a.formAvg || 0))[0];
  const nx = Game.allFixturesOf ? Game.allFixturesOf(S.club).filter(m => m.hg == null && m.d > S.date && m.d <= Game.addDays(S.date, 9)).length : 0;
  const opf = (op.form || []).slice(-5); const opW = opf.filter(r => r === 'G').length, opL = opf.filter(r => r === 'M').length;
  const lowScorer = sq.filter(p => ['ST', 'CF'].includes(p.pos) && p.st && p.st.apps >= 6 && p.st.goals <= 1).sort((a, b) => b.ca - a.ca)[0];
  const capt = S.captain ? Game.P(S.captain) : null;
  const oppNewMgr = Game.mgrOf && (Game.mgrOf(oppId) || {}).since && Game.addDays((Game.mgrOf(oppId) || {}).since, 30) >= S.date;
  const youthUsed = sq.filter(p => Game.age(p) <= 19 && p.st && p.st.apps >= 2).length;
  const wages = sq.reduce((t, p) => t + (p.wage || 0), 0);
  return { dry, leaky, young, congest: nx >= 2, window: Game.inWindow && Game.inWindow(), opHot: opW >= 4, opCold: opL >= 3, opForm: opf, lowScorer, capt, oppNewMgr, youthUsed,
    gd: my.gf - my.ga, myGF: my.gf, myGA: my.ga, myP: my.p, proj: S.stadProj && S.stadProj.club === me.id ? S.stadProj : null, overWage: wages > me.wageBudget * 1.02, atmo: Game.atmo ? Game.atmo(fx.h) : 0.6,
    season: S.date.slice(5, 7), lastRes: res.length ? res[res.length - 1] : null };
}

// ---------------- konu kütüphanesi (maç öncesi) ----------------
// her konu: when(c) → ağırlık (0 = yok), make(c) → soru
const T = 'tone';
const PRE = {
  derby: { w: c => c.derby ? 100 : 0, make: c => ({ q: pick([`Yarın ${c.derby}. Bu maçın sizin için anlamı nedir?`, `${c.opp.name} derbisine saatler kaldı. Şehir bu maçı konuşuyor; sizin mesajınız ne?`, `${c.derby} öncesi soyunma odasında hava nasıl? Oyunculara derbinin ne demek olduğunu anlattınız mı?`]),
    a: [{ t: 'Bu maç üç puandan fazlası. Taraftarımız için oynayacağız ve kazanmak zorundayız.', [T]: 'Tutkulu', e: { fans: 5, team: 3, risk: 1 } },
      { t: 'Derbiler duyguyla değil akılla kazanılır. Sakin kalan kazanır.', [T]: 'Sakin', e: { team: 2, board: 2 } },
      { t: `${c.opp.name} büyük bir rakip ama sahada on bire on bir oynanıyor.`, [T]: 'Saygılı', e: { team: 1, board: 1 } },
      { t: 'Bizim için diğer maçlardan farkı yok, aynı üç puan.', [T]: 'Kaçamak', e: { fans: -4, team: -1 } }] }) },
  derbyRef: { w: c => c.derby ? 40 : 0, make: c => ({ q: pick(['Derbilerde hakem kararları hep tartışılıyor. Yarınki hakem hakkında söylemek istediğiniz bir şey var mı?', 'Rakip taraf hakem atamasından memnun değil gibi. Siz ne düşünüyorsunuz?']),
    a: [{ t: 'Hakemler hakkında maçtan önce konuşmam. Biz futbolumuza bakarız.', [T]: 'Profesyonel', e: { board: 2 } },
      { t: 'Herkes adil bir yönetim bekliyor, biz de öyle. Fazlasını istemiyoruz.', [T]: 'Dengeli', e: { fans: 1 } },
      { t: 'Geçmişte bu maçlarda haksızlığa uğradık, bunu unutmadık.', [T]: 'Sert', e: { fans: 4, board: -3, risk: 1 } }] }) },
  first: { w: c => c.first ? 90 : 0, make: c => ({ q: pick([`${c.me.name} teknik direktörü olarak ilk resmi maçınız. Taraftarlar sizden ne görecek?`, 'Göreve geldiğinizden beri ilk kez sahaya çıkıyorsunuz. Takımın sizin felsefenize alışması ne kadar sürer?']),
    a: [{ t: 'Cesur, önde basan ve her topa mücadele eden bir takım göreceksiniz.', [T]: 'İddialı', e: { fans: 4, team: 2, risk: 1 } },
      { t: 'Bir süreç bu. Sabır isteyeceğim ama ilk günden kazanmak için oynayacağız.', [T]: 'Gerçekçi', e: { board: 3, team: 1 } },
      { t: 'Sözlerden çok sahaya bakın. Yorumu maçtan sonra yapalım.', [T]: 'Kısa', e: {} }] }) },
  winRun: { w: c => c.stk.k === 'G' && c.stk.n >= 3 ? 55 + c.stk.n * 4 : 0, make: c => ({ q: pick([`Üst üste ${c.stk.n} galibiyet aldınız. Bu serinin sırrı ne?`, `${c.stk.n} maçtır kazanıyorsunuz. Takımda rehavet riski görüyor musunuz?`, `Seriniz ${c.stk.n} maça çıktı. Bu takım şampiyonluğa oynar mı artık?`]),
    a: [{ t: 'Oyuncularım çok çalışıyor. Bu seri onların emeği.', [T]: 'Destekleyici', e: { team: 3 } },
      { t: 'Seriler bir gün biter. Biz sadece bir sonraki maça bakıyoruz.', [T]: 'Temkinli', e: { board: 2, team: 1 } },
      { t: 'Bu takımın sınırı yok. Herkes bizden korksun.', [T]: 'İddialı', e: { fans: 4, team: 2, risk: 2 } }] }) },
  lossRun: { w: c => (c.stk.k === 'M' && c.stk.n >= 2) || c.wl >= 4 ? 60 + c.wl * 5 : 0, make: c => ({ q: c.wl >= 4 ? pick([`${c.wl} maçtır kazanamıyorsunuz. Neyi yanlış yapıyorsunuz?`, `Son ${c.wl} maçta galibiyet yok. Oyuncular size hâlâ inanıyor mu?`]) : pick([`Üst üste ${c.stk.n} yenilgi aldınız. Takımın moral durumu nasıl?`, 'Son iki maçta gelen yenilgiler sonrası soyunma odasında sert sözler söylendiği konuşuluyor. Doğru mu?']),
    a: [{ t: 'Sorumluluk bende. Bu durumdan birlikte çıkacağız.', [T]: 'Sorumluluk alan', e: { team: 3, board: 2 } },
      { t: 'Bazı oyuncular formanın hakkını vermiyor, değişiklik yapacağım.', [T]: 'Eleştirel', e: { team: -3, harmony: -3, board: 1, fans: 2 } },
      { t: 'Kötü günler geçti sayılır, iyi oynadık ama şanssızdık.', [T]: 'İyimser', e: { fans: -2, team: 1 } },
      { t: 'Soyunma odasında konuşulanlar orada kalır.', [T]: 'Kaçamak', e: { harmony: 1 } }] }) },
  unbeaten: { w: c => c.unb >= 6 && c.stk.k !== 'G' ? 45 : 0, make: c => ({ q: `${c.unb} maçtır yenilmiyorsunuz. Bu istikrarı neye bağlıyorsunuz?`,
    a: [{ t: 'Savunma organizasyonumuz ve takım ruhumuz.', [T]: 'Analitik', e: { team: 2 } }, { t: 'Yenilmemek yetmez, daha fazla kazanmamız lazım.', [T]: 'Hırslı', e: { board: 2, team: 1 } }, { t: 'İstatistiklerle ilgilenmiyorum.', [T]: 'Kısa', e: {} }] }) },
  pressure: { w: c => c.conf < 35 ? 70 + (35 - c.conf) : 0, make: c => ({ q: pick(['Yönetimin sabrının tükendiği konuşuluyor. Bu maç sizin için son şans mı?', 'Başkanın sizinle ilgili bir değerlendirme toplantısı yaptığı iddia ediliyor. Koltuğunuz sallanıyor mu?', 'Taraftarlar istifa çağrısında bulunuyor. Ne cevap verirsiniz?']),
    a: [{ t: 'Ben görevimin başındayım ve bu takımı ayağa kaldıracağım.', [T]: 'Kararlı', e: { team: 2, board: 1 } },
      { t: 'Yönetimle her gün konuşuyoruz, tam destek var.', [T]: 'Diplomatik', e: { board: -1, fans: -1 } },
      { t: 'Bu soruları sonuçlar cevaplayacak.', [T]: 'Kısa', e: { team: 1 } },
      { t: 'Bana verilen kadroyla daha fazlası zor. Yönetim de bunu biliyor.', [T]: 'Suçlayıcı', e: { board: -6, fans: 2, team: -2 } }] }) },
  fans: { w: c => c.fans < 35 ? 45 : 0, make: c => ({ q: 'Son iç saha maçında tribünlerden ıslıklar yükseldi. Taraftarın tepkisini nasıl karşılıyorsunuz?',
    a: [{ t: 'Taraftar haklı. Onları yeniden gururlandırmak bizim işimiz.', [T]: 'Anlayışlı', e: { fans: 5 } }, { t: 'Zor anlarda desteklerine her zamankinden çok ihtiyacımız var.', [T]: 'Çağrı', e: { fans: 2, team: 1 } }, { t: 'Islıklar oyuncularımı etkiliyor, bu kimseye yaramaz.', [T]: 'Eleştirel', e: { fans: -5, team: 2 } }] }) },
  title: { w: c => c.isLeague && c.played.p >= 6 && c.myPos <= 2 && c.gap <= 4 ? 55 : 0, make: c => ({ q: c.myPos === 1 ? pick([`Liderlik koltuğundasınız, ikinciyle fark ${c.gap} puan. Şampiyonluk kelimesini kullanmaya hazır mısınız?`, 'Zirvedesiniz. Baskıyı hissediyor musunuz?']) : `Liderle aranızda ${c.gap} puan var. Şampiyonluk yarışında kendinizi favori görüyor musunuz?`,
    a: [{ t: 'Evet, bu takım şampiyon olmak için kuruldu.', [T]: 'İddialı', e: { fans: 4, team: 2, board: 1, risk: 1 } }, { t: 'Sezonun yarısı bile bitmedi. Şampiyonluk mayısta konuşulur.', [T]: 'Temkinli', e: { board: 2 } }, { t: 'Baskı rakiplerimizde. Biz keyif alıyoruz.', [T]: 'Rahat', e: { team: 3, opp: 1 } }] }) },
  relegation: { w: c => c.isLeague && c.down && c.played.p >= 5 && c.myPos >= c.down.from - 1 ? 60 : 0, make: c => ({ q: pick([`Düşme hattındasınız ve güvenli bölgeyle fark ${Math.max(0, c.safePts - c.played.pts)} puan. Ligde kalacağınıza inanıyor musunuz?`, 'Küme düşme korkusu oyuncuların ayağını titretiyor mu?']),
    a: [{ t: 'Kesinlikle. Bu kadro ligde kalacak kaliteye sahip.', [T]: 'İnançlı', e: { team: 3, fans: 2 } }, { t: 'Her maç final. Bunu herkes anladı.', [T]: 'Ciddi', e: { team: 2, board: 2 } }, { t: 'Devre arasında takviye şart.', [T]: 'Talepkar', e: { board: -3, fans: 2 } }] }) },
  bigMatch: { w: c => c.big && !c.derby ? 50 : 0, make: c => ({ q: `${c.oppPos}. sıradaki ${c.opp.name} ile oynuyorsunuz. Zirve yarışında bu maç kırılma noktası olabilir mi?`,
    a: [{ t: 'Kazanırsak rakibe güçlü bir mesaj vermiş oluruz.', [T]: 'Hırslı', e: { team: 3, risk: 1 } }, { t: 'Önemli ama belirleyici değil. Sezon uzun.', [T]: 'Sakin', e: { board: 2 } }, { t: `${c.opp.name} ligin en iyi takımlarından, onlara saygı duyuyoruz.`, [T]: 'Saygılı', e: { team: 1 } }] }) },
  underdog: { w: c => c.fav < -18 && !c.derby ? 40 : 0, make: c => ({ q: pick([`Kâğıt üzerinde ${c.opp.name} çok daha güçlü. Sürpriz yapabilir misiniz?`, `Kimse sizden ${c.opp.name} karşısında puan beklemiyor. Bu rahatlatıcı mı?`]),
    a: [{ t: 'Futbol kâğıt üzerinde oynanmıyor. Onları zorlayacağız.', [T]: 'Cesur', e: { team: 4, risk: 1 } }, { t: 'Kaybedecek bir şeyimiz yok. Rahat oynayacağız.', [T]: 'Rahat', e: { team: 2 } }, { t: 'Gerçekçi olmak lazım; bir puan bile bizim için başarı.', [T]: 'Gerçekçi', e: { team: -2, board: 1, fans: -2 } }] }) },
  favourite: { w: c => c.fav > 18 && !c.derby ? 30 : 0, make: c => ({ q: `${c.opp.name} karşısında net favori sizsiniz. Rehavete kapılma riski var mı?`,
    a: [{ t: 'Hiçbir maçı kazanılmış saymıyoruz. Rakibe saygımız tam.', [T]: 'Saygılı', e: { team: 2, board: 1 } }, { t: 'Favoriysek bunu sahada göstermeliyiz. Farklı kazanmak istiyoruz.', [T]: 'İddialı', e: { fans: 3, team: 1, opp: 1, risk: 1 } }, { t: 'Rotasyon yapacağım, gençlere şans vereceğim.', [T]: 'Planlı', e: { harmony: 1, fans: -1 } }] }) },
  injuries: { w: c => c.injured.length >= 2 ? 45 + c.injured.length * 6 : c.injured.length === 1 && c.injured[0].ca >= (c.me && Game.squad(c.S.club).reduce((s, p) => Math.max(s, p.ca), 0) - 15) ? 40 : 0, make: c => { const p = c.injured[0]; return { q: c.injured.length >= 2 ? `${c.injured.slice(0, 3).map(x => x.name).join(', ')} sakat. Bu kadar eksikle nasıl bir plan yapıyorsunuz?` : `${p.name} sakatlığı sizi ne kadar etkiliyor? Ne zaman dönmesini bekliyorsunuz?`,
    a: [{ t: 'Kadromuz geniş, yerlerini dolduracak oyuncularımız var.', [T]: 'Güvenli', e: { team: 2 } }, { t: 'Ağır bir kayıp, saklamayacağım. Ama mazeret değil.', [T]: 'Dürüst', e: { board: 1, team: 1 } }, { t: 'Sağlık ekibimizin çalışma yöntemlerini gözden geçireceğiz.', [T]: 'Eleştirel', e: { harmony: -1, board: 1 } }] }; } },
  star: { w: c => c.myStar && (c.myStar.formAvg || 0) >= 7.2 ? 35 : 0, make: c => { const p = c.myStar; return { q: pick([`${p.name} son haftalarda harika oynuyor. Onu bu kadar etkili yapan ne?`, `${p.name} için büyük kulüplerin ilgilendiği söyleniyor. Satılık mı?`]),
    a: [{ t: 'Çok çalışkan, takım için oynuyor. Onunla gurur duyuyorum.', [T]: 'Övgü', e: { pl: [p.id, 6] } }, { t: 'İyi ama daha da iyi olabilir. Ondan daha fazlasını bekliyorum.', [T]: 'Talepkar', e: { pl: [p.id, p.ps && p.ps.amb >= 13 ? 4 : -4] } }, { t: 'Hiçbir oyuncu satılık değil, ama bireyler hakkında konuşmam.', [T]: 'Kaçamak', e: {} }] }; } },
  unhappy: { w: c => c.unhappy ? 45 : 0, make: c => { const p = c.unhappy; return { q: pick([`${p.name} hakkında huzursuzluk haberleri var. Aranızda bir sorun mu var?`, `${p.name} forma şansı bulamadığı için kulüpten ayrılmak istiyormuş. Doğru mu?`]),
    a: [{ t: 'Onunla konuştum. Takımın önemli bir parçası ve şansı gelecek.', [T]: 'Destekleyici', e: { pl: [p.id, 7], harmony: 2 } }, { t: 'Kimse kulüpten büyük değildir. Kim mutsuzsa kapı açık.', [T]: 'Sert', e: { pl: [p.id, -10], harmony: -3, board: 2 } }, { t: 'Soyunma odası konuları içeride kalır.', [T]: 'Kaçamak', e: { harmony: 1 } }] }; } },
  signing: { w: c => c.signing ? 50 : 0, make: c => { const p = Game.P(c.signing.pid); if (!p) return null; return { q: pick([`${p.name} kadroya katıldı. Yarın ilk 11'de görecek miyiz?`, `${p.name} transferi için ödediğiniz bonservis çok konuşuluyor. Bu parayı hak ediyor mu?`, `${p.name} takıma ne katacak?`]),
    a: [{ t: 'Uyum süreci bitti sayılır, hazır. Ondan çok şey bekliyoruz.', [T]: 'Güvenli', e: { pl: [p.id, 5], fans: 2 } }, { t: 'Acele etmeyeceğiz. Doğru zamanda formayı giyecek.', [T]: 'Temkinli', e: { pl: [p.id, -2], board: 1 } }, { t: 'Transferin değerini sezon sonunda konuşuruz.', [T]: 'Kaçamak', e: {} }] }; } },
  sold: { w: c => c.sold ? 35 : 0, make: c => ({ q: `${c.sold.name} satışından sonra taraftarlar tepkili. Kadro zayıfladı mı?`,
    a: [{ t: 'Kulübün geleceği için doğru bir karardı. Yerine plan hazır.', [T]: 'Kararlı', e: { board: 3, fans: -2 } }, { t: 'Gitmesini istemezdim ama oyuncunun isteğine saygı duyduk.', [T]: 'Diplomatik', e: { fans: 2, board: -1 } }] }) },
  oppStar: { w: c => c.oppStar && c.oppStar.st && c.oppStar.st.goals >= 4 ? 35 : 0, make: c => { const p = c.oppStar; return { q: `${p.name} bu sezon ${p.st.goals} gol attı. Onu durdurmak için özel bir plan var mı?`,
    a: [{ t: 'Tek bir oyuncuya odaklanmıyoruz, takım olarak savunacağız.', [T]: 'Sistemci', e: { team: 2 } }, { t: 'Evet, ona özel bir adam markajı hazırladık.', [T]: 'Açık sözlü', e: { opp: 1, risk: 1 } }, { t: `Bizim oyuncularımız da en az ${p.name} kadar iyi.`, [T]: 'Güvenli', e: { team: 3 } }] }; } },
  oppCoach: { w: c => c.om && c.om.name ? 22 : 0, make: c => ({ q: pick([`${c.om.name} yönetimindeki ${c.opp.name} hakkında ne düşünüyorsunuz?`, `${c.om.name} ile kenarda karşılaşacaksınız. Onun oyun anlayışını nasıl tarif edersiniz?`]),
    a: [{ t: 'Çok saygı duyduğum bir meslektaşım. Takımı iyi organize.', [T]: 'Saygılı', e: { board: 1 } }, { t: 'Onların zaaflarını iyi analiz ettik, yarın göreceksiniz.', [T]: 'İddialı', e: { team: 2, opp: 1, risk: 1 } }, { t: 'Rakip hocayla değil, kendi takımımla ilgileniyorum.', [T]: 'Kısa', e: {} }] }) },
  h2h: { w: c => c.h2h ? 38 : 0, make: c => { const r = c.h2h, d = r.my - r.op; return { q: d > 0 ? `İlk yarıda ${c.opp.name} karşısında ${r.my}-${r.op} kazanmıştınız. Rakip rövanş istiyor, hazır mısınız?` : d < 0 ? `İlk yarıda ${c.opp.name} karşısında ${r.my}-${r.op} kaybetmiştiniz. Rövanş zamanı mı?` : `İlk karşılaşma ${r.my}-${r.op} bitmişti. Bu kez farklı ne olacak?`,
    a: [{ t: d < 0 ? 'O maçı unutmadık. Oyuncularım hesabı sormak istiyor.' : 'Aynı açlıkla oynayacağız.', [T]: 'Hırslı', e: { team: 3, risk: d < 0 ? 1 : 0 } }, { t: 'Geçmiş maçlar bugünü değiştirmez. Her maç ayrı.', [T]: 'Sakin', e: { team: 1, board: 1 } }] }; } },
  cup: { w: c => c.cup ? (c.final ? 95 : 48) : 0, make: c => ({ q: c.final ? pick([`${c.cupName} finali. Kariyerinizin en önemli maçı mı?`, 'Kupaya bir adım kaldı. Oyunculara ne söyleyeceksiniz?']) : pick([`${c.cupName} ${c.round}. Kupaya ne kadar önem veriyorsunuz?`, `Ligin yoğunluğunda ${c.cupName} maçı. Rotasyon yapacak mısınız?`]),
    a: c.final ? [{ t: 'Bu kupayı taraftarlarımız için kaldırmak istiyoruz.', [T]: 'Tutkulu', e: { fans: 5, team: 3 } }, { t: 'Finaller oynanmaz, kazanılır. Hazırız.', [T]: 'Kararlı', e: { team: 3, board: 2 } }, { t: 'Baskıyı hissetmeyin dedim. Keyfini çıkaracağız.', [T]: 'Rahat', e: { team: 2 } }]
      : [{ t: 'Kupa bizim için bir hedef. En güçlü kadroyla çıkacağız.', [T]: 'İddialı', e: { fans: 3, board: 2 } }, { t: 'Rotasyon yapacağım; bazı oyuncular dinlenecek.', [T]: 'Planlı', e: { fans: -2, board: -1, harmony: 1 } }, { t: 'Her maç kazanmak için oynanır.', [T]: 'Klasik', e: { team: 1 } }] }) },
  stadium: { w: c => !c.home && c.stadium.seats >= 40000 ? 25 : 0, make: c => ({ q: `${c.stadium.stad || 'Rakip stat'} dolu olacak, ${Math.round(c.stadium.seats / 1000)} bin kişi karşınızda. Gençlerinizin bu atmosferde etkilenmesinden korkuyor musunuz?`,
    a: [{ t: 'Böyle atmosferler bizi daha da motive eder.', [T]: 'Cesur', e: { team: 3 } }, { t: 'İlk 15 dakika çok önemli. Sessiz bir başlangıç yapacağız.', [T]: 'Taktiksel', e: { team: 1, board: 1 } }] }) },
  table: { w: c => c.isLeague && c.played.p >= 3 ? 18 : 0, make: c => ({ q: `Ligde ${c.myPos}. sıradasınız. Sezon başında koyduğunuz hedefe göre neredesiniz?`,
    a: [{ t: 'Hedefin gerisindeyiz, daha fazlasını yapmalıyız.', [T]: 'Öz eleştiri', e: { board: 2, team: -1 } }, { t: 'Plana uygun ilerliyoruz.', [T]: 'Sakin', e: { board: 1 } }, { t: 'Hedefimiz şampiyonluk, bunu saklamıyoruz.', [T]: 'İddialı', e: { fans: 3, board: c.myPos <= 3 ? 2 : -3, risk: 1 } }] }) },
  general: { w: () => 12, make: c => ({ q: pick([`${c.opp.name} maçında kadroda sürpriz var mı?`, `${c.opp.name} son haftalarda nasıl bir takım? Analizlerinizde ne gördünüz?`, 'Antrenmanlarda en çok neye çalıştınız?']),
    a: [{ t: 'Kadroyu maç saatinde göreceksiniz.', [T]: 'Kısa', e: {} }, { t: 'Rakibin geçiş oyununu iyi analiz ettik. Bizim için önemli olan topa sahip olmak.', [T]: 'Analitik', e: { team: 1, board: 1 } }, { t: 'Oyuncularım hazır. Tek düşüncemiz kazanmak.', [T]: 'Motive', e: { team: 2 } }] }) }
};

// ---------------- maç sonu ----------------
function postCtx(fx, sum) {
  const c = context(fx); Object.assign(c, sum); c.diff = sum.my - sum.op; c.res = c.diff > 0 ? 'G' : c.diff < 0 ? 'M' : 'B';
  return c;
}
const POST = {
  result: { w: () => 100, make: c => { const big = Math.abs(c.diff) >= 3;
    if (c.res === 'G') return { q: big ? pick([`${c.my}-${c.op}'lik farklı bir galibiyet. Beklediğiniz bir skor muydu?`, `${c.opp.name} karşısında gol yağmuru. Takımınızın oyunundan en çok neyi beğendiniz?`]) : pick(['Zor bir maçtı, kazanmayı bildiniz. Maçı nasıl değerlendiriyorsunuz?', 'Üç puan geldi. Oyundan memnun musunuz?']),
      a: [{ t: 'Oyuncularımla gurur duyuyorum. Planı harfiyen uyguladılar.', [T]: 'Gururlu', e: { team: 4 } }, { t: 'Kazandık ama oyunda düzeltmemiz gereken çok şey var.', [T]: 'Mükemmeliyetçi', e: { board: 2, team: 1 } }, { t: 'Taraftarımıza armağan olsun.', [T]: 'Taraftar dostu', e: { fans: 4 } }] };
    if (c.res === 'B') return { q: pick(['Bir puanla ayrıldınız. Kazanılmış iki puan mı, kaybedilmiş iki puan mı?', 'Beraberliği nasıl yorumluyorsunuz?']),
      a: [{ t: 'Bu sahadan bir puan çıkarmak kötü değil.', [T]: 'Gerçekçi', e: { team: 1, fans: c.home ? -2 : 1 } }, { t: 'Kazanmamız gereken bir maçtı. Memnun değilim.', [T]: 'Hırslı', e: { board: 2, team: -1 } }, { t: 'Pozisyonları değerlendirsek farklı olurdu.', [T]: 'Analitik', e: {} }] };
    return { q: big ? pick([`${c.op}-${c.my}'lik ağır bir yenilgi. Taraftarlarınızdan özür dileyecek misiniz?`, 'Bu skoru nasıl açıklarsınız? Takım sahada yok gibiydi.']) : pick(['Yenilginin nedeni sizce neydi?', `${c.opp.name} karşısında puan kaybı. Ne eksikti?`]),
      a: [{ t: 'Sorumluluk tamamen bende. Özür dilerim.', [T]: 'Sorumluluk alan', e: { fans: 3, team: 2, board: -1 } }, { t: 'Bazı oyuncular bugün sahada değildi. Gereken konuşmayı yapacağım.', [T]: 'Eleştirel', e: { team: -4, harmony: -3, fans: 2 } }, { t: 'Oyun olarak kötü değildik, sonuç yansıtmıyor.', [T]: 'İnkâr', e: { fans: -3, board: -1 } }, { t: 'Hakem kararları maçı etkiledi.', [T]: 'Suçlayıcı', e: { fans: 3, board: -3 } }] }; } },
  derby: { w: c => c.derby ? 90 : 0, make: c => ({ q: c.res === 'G' ? `${c.opp.name} derbisini kazandınız. Bu galibiyeti kime armağan ediyorsunuz?` : c.res === 'M' ? `${c.opp.name} derbisini kaybettiniz. Taraftarın tepkisi sert. Ne söyleyeceksiniz?` : `${c.derby} beraberlikle bitti. Kazanan yok mu?`,
    a: c.res === 'G' ? [{ t: 'Bu galibiyet bu formayı seven herkesin.', [T]: 'Tutkulu', e: { fans: 6 } }, { t: 'Derbi bitti, önümüzdeki maça bakıyoruz.', [T]: 'Profesyonel', e: { board: 2 } }, { t: `${c.opp.name} bugün bizim seviyemizde değildi.`, [T]: 'Kışkırtıcı', e: { fans: 5, board: -2, risk: 1 } }]
      : c.res === 'M' ? [{ t: 'Taraftarımızın acısını paylaşıyoruz. Rövanşta hesabını soracağız.', [T]: 'Söz veren', e: { fans: 4, team: 2 } }, { t: 'Rakip daha iyiydi, kabul etmek lazım.', [T]: 'Dürüst', e: { fans: -3, board: 1 } }, { t: 'Bu yenilginin faturası birilerine kesilecek.', [T]: 'Sert', e: { team: -4, harmony: -3, fans: 2 } }]
      : [{ t: 'Derbide puan almak her zaman değerlidir.', [T]: 'Gerçekçi', e: { team: 1 } }, { t: 'Kazanmak için geldik, iki puan kaybettik.', [T]: 'Hırslı', e: { fans: 2, board: 1 } }] }) },
  late: { w: c => c.late ? 70 : 0, make: c => ({ q: c.late.side === 'my' ? `${c.late.min}. dakikada gelen golle güldünüz. O an ne hissettiniz?` : `${c.late.min}. dakikada yediğiniz golle puan kaybettiniz. Konsantrasyon sorunu mu?`,
    a: c.late.side === 'my' ? [{ t: 'Bu takım asla pes etmiyor. Karakter galibiyeti.', [T]: 'Gururlu', e: { team: 4 } }, { t: 'Bu golü hak ettik, son ana kadar bastık.', [T]: 'Analitik', e: { team: 2, fans: 2 } }]
      : [{ t: 'Son dakikalarda oyunu yönetemedik. Bunu çalışacağız.', [T]: 'Öz eleştiri', e: { board: 2 } }, { t: 'Futbol bazen acımasız. Oyuncularımı suçlamıyorum.', [T]: 'Koruyucu', e: { team: 3 } }, { t: 'Bireysel bir hata maçı bize kaybettirdi.', [T]: 'Eleştirel', e: { team: -3, harmony: -2 } }] }) },
  red: { w: c => c.red ? 60 : 0, make: c => { const p = Game.P(c.red.pid); return { q: `${c.red.name || 'Oyuncunuz'} kırmızı kart gördü. Kart doğru muydu, takımı zor durumda bıraktı mı?`,
    a: [{ t: 'Kart doğruydu, bunu kendisiyle konuşacağım.', [T]: 'Disiplinli', e: p ? { pl: [p.id, -5], board: 2 } : { board: 2 } }, { t: 'Hakem çok sert karar verdi, sarı yeterdi.', [T]: 'Koruyucu', e: p ? { pl: [p.id, 4], board: -2, fans: 2 } : { fans: 2 } }, { t: 'On kişiyle verdiğimiz mücadele takdire değer.', [T]: 'Gururlu', e: { team: 3 } }] }; } },
  hero: { w: c => c.hero ? 55 : 0, make: c => { const p = Game.P(c.hero.pid); if (!p) return null; return { q: c.hero.goals >= 3 ? `${p.name} hat-trick yaptı. Ona bir mesajınız var mı?` : c.hero.goals === 2 ? `${p.name} iki golle yıldızlaştı. Bu performansı bekliyor muydunuz?` : `${p.name} maçın adamıydı. Onu nasıl değerlendiriyorsunuz?`,
    a: [{ t: 'Bunu hak ediyor, antrenmanlarda da aynı şekilde çalışıyor.', [T]: 'Övgü', e: { pl: [p.id, 7] } }, { t: 'İyi oynadı ama takım olarak kazandık.', [T]: 'Takımcı', e: { team: 2, pl: [p.id, p.ps && p.ps.amb >= 14 ? -2 : 1] } }, { t: 'Ondan her hafta bunu bekliyorum.', [T]: 'Talepkar', e: { pl: [p.id, p.ps && p.ps.prof >= 14 ? 3 : -3] } }] }; } },
  comeback: { w: c => c.comeback ? 65 : 0, make: c => ({ q: 'Geriye düştüğünüz maçı çevirdiniz. Devre arasında soyunma odasında ne konuştunuz?',
    a: [{ t: 'Sadece kendilerine inanmalarını istedim.', [T]: 'Motive', e: { team: 4 } }, { t: 'Taktik değişiklik maçı çevirdi; oyuncular çok iyi uyguladı.', [T]: 'Taktiksel', e: { team: 2, board: 2 } }, { t: 'O konuşma bizim aramızda kalsın.', [T]: 'Gizemli', e: { harmony: 2 } }] }) },
  cleanSheet: { w: c => c.op === 0 && c.res === 'G' ? 30 : 0, make: c => ({ q: 'Kalenizi gole kapattınız. Savunmanın bu maçtaki performansı hakkında ne söylersiniz?',
    a: [{ t: 'Savunma önde başlar. Forvetlerimiz de çok çalıştı.', [T]: 'Takımcı', e: { team: 3 } }, { t: 'Kalecimiz bugün takımı taşıdı.', [T]: 'Övgü', e: { team: 1 } }] }) },
  injury: { w: c => c.injP ? 40 : 0, make: c => { const p = Game.P(c.injP); if (!p) return null; return { q: `${p.name} sakatlanarak oyundan çıktı. İlk bilgiler ne yönde?`,
    a: [{ t: 'Sağlık ekibimiz yarın detaylı bilgi verecek. Ciddi olmamasını umuyoruz.', [T]: 'Temkinli', e: {} }, { t: 'Yoğun fikstür oyuncuları yıpratıyor. Federasyon bunu görmeli.', [T]: 'Eleştirel', e: { fans: 2, board: -1 } }] }; } },
  table: { w: c => c.isLeague && c.played.p >= 5 && (c.myPos <= 2 || (c.down && c.myPos >= c.down.from)) ? 35 : 0, make: c => ({ q: c.myPos === 1 ? 'Bu sonuçla zirvedesiniz. Liderliği bırakmamak için ne gerekiyor?' : c.myPos <= 2 ? 'Zirve yarışında kritik bir hafta geride kaldı. Şampiyonluk umudu büyüdü mü?' : 'Düşme hattından çıkmak için kalan maçlara nasıl bakıyorsunuz?',
    a: [{ t: 'Her maç final gibi. Kafamızı kaldırmayacağız.', [T]: 'Odaklı', e: { team: 2, board: 1 } }, { t: 'Puan tablosuna bakmıyorum.', [T]: 'Kısa', e: {} }, { t: 'Bu takım her şeyi başarabilir.', [T]: 'İnançlı', e: { fans: 3, team: 2, risk: 1 } }] }) },
  boo: { w: c => c.home && c.res === 'M' && c.fans < 45 ? 55 : 0, make: c => ({ q: 'Maç sonunda tribünler takımı ıslıkladı, sizin adınıza tezahürat yapıldı. Bu tepkiyi nasıl okuyorsunuz?',
    a: [{ t: 'Taraftar ne isterse onu hak ediyoruz. Kendimizi affettireceğiz.', [T]: 'Anlayışlı', e: { fans: 4 } }, { t: 'Zor günlerde takımın yanında olmalarını isterdim.', [T]: 'Sitemkâr', e: { fans: -4, team: 2 } }] }) }
};


// ---------------- genişletilmiş konular ----------------
const pv = (...xs) => pick(xs);
Object.assign(PRE, {
  dry: { w: c => c.dry ? 50 + c.dry * 8 : 0, make: c => ({ q: pv(`Son ${c.dry} maçta gol atamadınız. Hücum hattında ne sorun var?`, 'Takım gol yollarında kısır. Forvetlere güveniniz sarsıldı mı?', `Pozisyona girmekte zorlanıyorsunuz. ${c.opp.name} karşısında hücumda yeni bir şey görecek miyiz?`),
    a: [{ t: 'Goller gelecek. Pozisyon üretiyoruz, bitiricilik bir anda döner.', [T]: 'Sabırlı', e: { team: 2 } }, { t: 'Antrenmanlarda bitiriciliğe ekstra çalıştık. Yarın farklı bir hücum göreceksiniz.', [T]: 'Planlı', e: { team: 1, board: 1 } }, { t: 'Forvetlerimin daha bencil olması gerekiyor.', [T]: 'Talepkar', e: { team: -1, fans: 1 } }, { t: 'Gerekirse dizilişi değiştiririm. Kimsenin yeri garanti değil.', [T]: 'Sert', e: { team: -2, board: 1, harmony: -1 } }] }) },
  leaky: { w: c => c.leaky >= 7 ? 55 : 0, make: c => ({ q: pv(`Son maçlarda ${c.leaky} gol yediniz. Savunma neden bu kadar kolay açılıyor?`, 'Savunmanız ligin en çok gol yiyenlerinden. Bu bir sistem sorunu mu, oyuncu sorunu mu?'),
    a: [{ t: 'Savunma bütün takımın işi. Önde baskıyı düzeltirsek arkası da düzelir.', [T]: 'Sistemci', e: { team: 2 } }, { t: 'Bireysel hatalar çok. Bunu kabul etmeyeceğim.', [T]: 'Eleştirel', e: { team: -3, harmony: -2, board: 1 } }, { t: 'Daha dengeli oynayacağız. Gerekirse bir orta sahayı geri çekeceğim.', [T]: 'Taktiksel', e: { board: 2 } }] }) },
  young: { w: c => c.young ? 34 : 0, make: c => { const p = c.young; return { q: pv(`${Game.age(p)} yaşındaki ${p.name} herkesin dilinde. Ona ne kadar süre vereceksiniz?`, `${p.name} için milli takım konuşuluyor. Erken mi?`, `Büyük kulüplerin ${p.name} için gözlemci gönderdiği söyleniyor. Endişeli misiniz?`),
    a: [{ t: 'Ayakları yere basıyor. Onu korumak bizim işimiz, adım adım ilerleyecek.', [T]: 'Koruyucu', e: { pl: [p.id, 4], board: 1 } }, { t: 'Bu kulübün geleceği o. Satılık değil.', [T]: 'Kararlı', e: { pl: [p.id, 6], fans: 3 } }, { t: 'Henüz hiçbir şey kanıtlamadı. Övgüler ona zarar verir.', [T]: 'Talepkar', e: { pl: [p.id, p.ps && p.ps.prof >= 13 ? 2 : -4] } }] }; } },
  congest: { w: c => c.congest ? 30 : 0, make: c => ({ q: pv('Önümüzdeki günlerde üç maç oynayacaksınız. Fikstür yoğunluğu nasıl yönetilecek?', 'Oyuncular yorgun görünüyor. Rotasyon yapacak mısınız?', 'Bu tempoda sakatlık riskinden korkuyor musunuz?'),
    a: [{ t: 'Geniş bir kadromuz var; herkes forma şansı bulacak.', [T]: 'Planlı', e: { harmony: 2, team: 1 } }, { t: 'En iyi on bir oynar. Yorgunluk bahanesi kabul etmem.', [T]: 'Sert', e: { team: -1, board: 1 } }, { t: 'Federasyon bu takvimi yaparken oyuncuları düşünmüyor.', [T]: 'Eleştirel', e: { fans: 2, board: -1 } }] }) },
  window: { w: c => c.window ? 32 : 0, make: c => ({ q: pv('Transfer dönemi açık. Kadroya takviye gelecek mi?', 'Bir oyuncunuzla ilgili yurt dışından teklif geldiği söyleniyor. Gitmesine izin verir misiniz?', 'Taraftarlar transfer bekliyor. Yönetimden ne istediniz?', 'Bu dönem satış yapmak zorunda mısınız?'),
    a: [{ t: 'Eksiklerimizi biliyoruz, doğru oyuncu gelirse kapımız açık.', [T]: 'Dengeli', e: { board: 1 } }, { t: 'İki, üç takviye şart. Yönetim de bunun farkında.', [T]: 'Talepkar', e: { fans: 3, board: -3 } }, { t: 'Bu kadroya güveniyorum. Transfer için transfer yapmayız.', [T]: 'Güvenli', e: { team: 3, board: 2, fans: -1 } }, { t: 'Spekülasyonlara cevap vermem.', [T]: 'Kaçamak', e: {} }] }) },
  opHot: { w: c => c.opHot ? 38 : 0, make: c => ({ q: pv(`${c.opp.name} son beş maçın ${c.opForm.filter(r => r === 'G').length} tanesini kazandı. Formdaki bir rakiple karşılaşmak sizi zorlar mı?`, `${c.opp.name} müthiş bir dönemden geçiyor. Serilerini siz mi bitireceksiniz?`),
    a: [{ t: 'Her seri bir gün biter. Neden bizimle bitmesin?', [T]: 'İddialı', e: { team: 3, opp: 1, risk: 1 } }, { t: 'Formdaki bir takım. Dikkatli olacağız ama korkmuyoruz.', [T]: 'Saygılı', e: { team: 1, board: 1 } }, { t: 'Rakibin formu bizi ilgilendirmiyor.', [T]: 'Kısa', e: {} }] }) },
  opCold: { w: c => c.opCold && !c.derby ? 30 : 0, make: c => ({ q: pv(`${c.opp.name} kötü bir dönemde. Bu maç tam da kazanılması gereken maç mı?`, `Rakibiniz son haftalarda puan kaybediyor. Yaralı rakip daha mı tehlikeli?`),
    a: [{ t: 'Yaralı rakip en tehlikelisidir. Ciddiyetle hazırlandık.', [T]: 'Temkinli', e: { team: 2, board: 1 } }, { t: 'Kendi oyunumuzu oynarsak kazanırız.', [T]: 'Güvenli', e: { team: 2 } }, { t: 'Üç puan almazsak bunun açıklaması olmaz.', [T]: 'Baskıcı', e: { fans: 2, team: -1, risk: 1 } }] }) },
  lowScorer: { w: c => c.lowScorer && !c.dry ? 30 : 0, make: c => { const p = c.lowScorer; return { q: pv(`${p.name} ${p.st.apps} maçta ${p.st.goals} gol attı. Hâlâ ilk tercihiniz mi?`, `${p.name} eleştirilerin hedefinde. Ona mesajınız ne?`),
    a: [{ t: 'Gol atmasa da takıma çok şey veriyor. Arkasındayım.', [T]: 'Koruyucu', e: { pl: [p.id, 7], team: 1 } }, { t: 'Forvetler golle yaşar. Daha fazlasını bekliyorum.', [T]: 'Talepkar', e: { pl: [p.id, p.ps && p.ps.prs >= 13 ? 2 : -6] } }, { t: 'Herkes formasını sahada hak eder. Rekabet açık.', [T]: 'Dengeli', e: { pl: [p.id, -2], harmony: 1 } }] }; } },
  oppNewMgr: { w: c => c.oppNewMgr ? 35 : 0, make: c => ({ q: pv(`${c.opp.name} hoca değiştirdi. Yeni teknik direktörün etkisi henüz bilinmiyor. Nasıl hazırlandınız?`, 'Rakip kulübün yeni hocası ilk maçlarında. Sizce bu bir avantaj mı, dezavantaj mı?'),
    a: [{ t: 'Yeni hoca etkisi bilinen bir şey. Ekstra motivasyonlu bir rakip bekliyoruz.', [T]: 'Temkinli', e: { team: 2 } }, { t: 'Henüz sistemlerini oturtamadılar. Bunu kullanacağız.', [T]: 'Fırsatçı', e: { team: 2, opp: 1 } }] }) },
  captain: { w: c => c.capt && c.capt.morale < 50 ? 40 : 0, make: c => { const p = c.capt; return { q: `Kaptanınız ${p.name} ile aranızın bozuk olduğu iddia ediliyor. Kaptanlık el değiştirecek mi?`,
    a: [{ t: 'Kaptanım o. Bu konu kapanmıştır.', [T]: 'Destekleyici', e: { pl: [p.id, 8], harmony: 2 } }, { t: 'Kaptanlık bir sorumluluk. Bunu herkes hak etmeli.', [T]: 'Talepkar', e: { pl: [p.id, -6], harmony: -2 } }, { t: 'Soyunma odası kendi meselelerini kendi çözer.', [T]: 'Kaçamak', e: { harmony: 1 } }] }; } },
  youthPolicy: { w: c => c.youthUsed >= 2 ? 22 : 0, make: c => ({ q: pv('Bu sezon altyapıdan çok oyuncuya şans verdiniz. Bu bir felsefe mi, zorunluluk mu?', 'Genç oyunculara güvenmeniz taraftar tarafından takdir görüyor. Daha fazlası gelecek mi?'),
    a: [{ t: 'Kulübün geleceği altyapıda. Bu yolda devam edeceğiz.', [T]: 'Vizyoner', e: { fans: 3, board: 2 } }, { t: 'Kim iyiyse o oynar, yaş önemli değil.', [T]: 'Dengeli', e: { team: 1 } }] }) },
  finances: { w: c => c.overWage ? 30 : 0, make: c => ({ q: pv('Maaş bütçesinin aşıldığı konuşuluyor. Satış baskısı hissediyor musunuz?', 'Kulübün mali durumu kadroyu etkiler mi?'),
    a: [{ t: 'Mali konular yönetimin işi. Ben sahaya odaklanıyorum.', [T]: 'Profesyonel', e: { board: 1 } }, { t: 'Kadroyu zayıflatacak bir satışa onay vermem.', [T]: 'Kararlı', e: { fans: 3, board: -3 } }, { t: 'Kulübün sağlığı her şeyden önemli. Gerekirse fedakârlık yaparız.', [T]: 'Kurumsal', e: { board: 4, fans: -2 } }] }) },
  stadiumProj: { w: c => c.proj ? 26 : 0, make: c => ({ q: c.proj.kind === 'new' ? pv(`Yeni stat ${c.proj.name} yükseliyor. Taraftarlar şimdiden heyecanlı. Sizin için ne ifade ediyor?`, 'Yeni stat projesi kadroya ayrılacak bütçeyi kısar mı?') : 'Stat genişlemesi sürerken bazı tribünler kapalı. Bu iç saha avantajınızı azaltıyor mu?',
    a: [{ t: 'Bu kulübün büyüme hikâyesinin bir parçası olmak gurur verici.', [T]: 'Gururlu', e: { fans: 3, board: 2 } }, { t: 'Stat güzel ama maçları kadro kazanır. Bütçe dengesi korunmalı.', [T]: 'Talepkar', e: { board: -2, fans: 1 } }, { t: 'Taraftarımız az da olsa sesini her zaman duyuruyor.', [T]: 'Taraftar dostu', e: { fans: 2 } }] }) },
  atmos: { w: c => c.home && c.atmo >= 0.82 ? 22 : 0, make: c => ({ q: pv('Statınız ligin en ateşli atmosferlerinden birine sahip. Bu taraftar size kaç puan kazandırıyor?', 'Rakipler sizin sahanıza gelirken zorlandıklarını söylüyor. Bu atmosferi nasıl kullanıyorsunuz?'),
    a: [{ t: 'Taraftarımız on ikinci oyuncumuz. Onlara bu desteği hak ettirmeliyiz.', [T]: 'Taraftar dostu', e: { fans: 4 } }, { t: 'İlk dakikalardan baskı kurup tribünü oyuna katacağız.', [T]: 'Taktiksel', e: { team: 2, fans: 1 } }] }) },
  newSeason: { w: c => c.myP === 0 && !c.first ? 60 : 0, make: c => ({ q: pv('Yeni sezon başlıyor. Hazırlık döneminden memnun musunuz?', 'Sezonun ilk maçı öncesi hedefinizi açık açık söyler misiniz?', 'Geçen sezonla kıyaslarsanız bu kadro daha mı güçlü?'),
    a: [{ t: 'Hazırlık iyi geçti. Hedefimiz geçen sezonun üzerine çıkmak.', [T]: 'Hırslı', e: { board: 2, fans: 2 } }, { t: 'Hedefleri sahada konuşacağız. Önce iyi başlamalıyız.', [T]: 'Temkinli', e: { board: 1 } }, { t: 'Bu kadroyla şampiyonluğa oynarız.', [T]: 'İddialı', e: { fans: 5, board: -1, risk: 1 } }] }) },
  winter: { w: c => c.season === '01' && c.myP >= 15 ? 26 : 0, make: c => ({ q: 'Devre arası geride kaldı. İkinci yarıda takımda neler değişecek?',
    a: [{ t: 'Kampta fiziksel olarak çok çalıştık; daha diri bir takım göreceksiniz.', [T]: 'Planlı', e: { team: 2 } }, { t: 'İlk yarının eksiklerini gördük; sistemde ufak değişiklikler yaptık.', [T]: 'Analitik', e: { board: 2 } }] }) },
  gdTalk: { w: c => c.myP >= 8 && c.gd >= 12 ? 24 : 0, make: c => ({ q: `${c.myGF} gol attınız, ${c.myGA} gol yediniz. Ligin en dengeli takımı mısınız?`,
    a: [{ t: 'Rakamlar emeğin karşılığı. Ama kupa rakamlarla değil puanla kazanılır.', [T]: 'Sakin', e: { board: 2 } }, { t: 'Bu takım her bölgede rakiplerinden iyi.', [T]: 'İddialı', e: { team: 3, opp: 1 } }] }) },
  rumourJob: { w: c => c.conf >= 70 && c.S.me && c.S.me.rep >= 55 ? 18 : 0, make: c => ({ q: pv('Adınız daha büyük kulüplerle anılıyor. Burada mutlu musunuz?', 'Yurt dışından teklif aldığınız konuşuluyor. Sözleşmenizi tamamlayacak mısınız?'),
    a: [{ t: 'Burada bitirmem gereken bir iş var. Başka hiçbir şey düşünmüyorum.', [T]: 'Sadık', e: { board: 4, fans: 4 } }, { t: 'Futbolda gelecek belli olmaz. Şu an işime odaklıyım.', [T]: 'Kaçamak', e: { board: -3, fans: -2 } }] }) },
  rivalRef: { w: c => !c.derby ? 10 : 0, make: c => ({ q: pv('Geçen hafta hakem kararları çok tartışıldı. VAR uygulaması hakkında ne düşünüyorsunuz?', 'Hakemlerin size karşı sert olduğunu düşünüyor musunuz?'),
    a: [{ t: 'Hakemler de insan. Biz kendi işimize bakıyoruz.', [T]: 'Profesyonel', e: { board: 2 } }, { t: 'VAR adaleti getirmeli ama bazen karışıklık yaratıyor.', [T]: 'Dengeli', e: {} }, { t: 'Son haftalarda aleyhimize verilen kararlar dikkat çekici.', [T]: 'Sert', e: { fans: 3, board: -3, risk: 1 } }] }) },
  tactic: { w: () => 14, make: c => ({ q: pv(`${c.opp.name} karşısında taktiksel bir sürpriz hazırladınız mı?`, 'Sistem değişikliği düşünüyor musunuz?', 'Topa sahip olmak mı, geçiş oyunu mu? Bu maçta nasıl oynayacaksınız?', 'Duran toplara özel çalıştığınız söyleniyor. Doğru mu?'),
    a: [{ t: 'Taktik detayları rakibe vermem; yarın göreceksiniz.', [T]: 'Gizemli', e: {} }, { t: 'Kimliğimizden vazgeçmeyeceğiz. Kendi oyunumuzu oynayacağız.', [T]: 'Kararlı', e: { team: 2 } }, { t: 'Rakibe göre ufak ayarlamalar yaptık, özellikle kanatlarda.', [T]: 'Analitik', e: { team: 1, board: 1 } }] }) },
  personal: { w: () => 8, make: c => ({ q: pv('Bu kadar baskının altında kendinizi nasıl dinlendiriyorsunuz?', 'Teknik direktörlükte örnek aldığınız biri var mı?', 'Kariyerinizin bu noktasında sizi en çok ne motive ediyor?'),
    a: [{ t: 'Ailemle vakit geçirmek ve maç izlemek. Futboldan kaçış yok aslında.', [T]: 'Samimi', e: { fans: 2 } }, { t: 'Kazanma isteği. Kaybetmeye alışmadım, alışmayacağım.', [T]: 'Hırslı', e: { team: 2, board: 1 } }, { t: 'Kişisel konulara girmek istemiyorum.', [T]: 'Mesafeli', e: { fans: -1 } }] }) }
});
// eski genel soruları da zenginleştir
const _gen = PRE.general.make; PRE.general.make = c => { const r = _gen(c); r.q = pv(r.q, `${c.opp.name} maçında hangi oyuncunun fark yaratmasını bekliyorsunuz?`, 'Hafta içi antrenmanlarda sizi en çok ne memnun etti?', `${c.home ? 'Taraftar önünde' : 'Deplasmanda'} oynamak bu maçta ne fark ettirecek?`, 'Kadroda sakatlık dışında eksik var mı?'); return r; };

Object.assign(POST, {
  sub: { w: c => c.subGoal ? 50 : 0, make: c => { const p = Game.P(c.subGoal); if (!p) return null; return { q: pv(`Oyuna sonradan giren ${p.name} golü buldu. Joker hamleniz tuttu.`, `${p.name} kenardan gelip maçı değiştirdi. Bu değişikliği planlamış mıydınız?`),
    a: [{ t: 'Antrenmanlarda çok iyi. Fırsatı değerlendirdi.', [T]: 'Övgü', e: { pl: [p.id, 7], team: 1 } }, { t: 'Bizim gücümüz kadro derinliği.', [T]: 'Takımcı', e: { harmony: 2, team: 2 } }, { t: 'Rakibin yorulduğunu gördük, hız gerekiyordu.', [T]: 'Taktiksel', e: { board: 2 } }] }; } },
  dominate: { w: c => c.shotsMy != null && c.shotsMy >= c.shotsOp * 2 && c.res !== 'G' ? 55 : 0, make: c => ({ q: pv(`${c.shotsMy} şut çektiniz ama kazanamadınız. Bitiricilik mi, şanssızlık mı?`, 'Oyunu domine ettiniz ama skor bunu göstermiyor. Ne eksikti?'),
    a: [{ t: 'Bu oyunla çoğu maçı kazanırız. Devam edeceğiz.', [T]: 'İyimser', e: { team: 3 } }, { t: 'Domine etmek yetmez, gol atmak lazım. Çalışacağız.', [T]: 'Öz eleştiri', e: { board: 2 } }, { t: 'Rakip kaleci bugün inanılmazdı.', [T]: 'Saygılı', e: { team: 1 } }] }) },
  outplayed: { w: c => c.shotsOp != null && c.shotsOp >= c.shotsMy * 2 && c.res === 'G' ? 55 : 0, make: c => ({ q: pv('Rakip çok daha fazla pozisyona girdi ama kazanan siz oldunuz. Biraz şanslı mıydınız?', 'Kaleniz çok baskı altında kaldı. Bu galibiyeti nasıl yorumluyorsunuz?'),
    a: [{ t: 'Şans çok çalışanı sever. Savunmamız çok disiplinliydi.', [T]: 'Gururlu', e: { team: 3 } }, { t: 'Haklısınız, oyun olarak iyi değildik. Bunu düzelteceğiz.', [T]: 'Dürüst', e: { board: 2, fans: 1 } }, { t: 'Futbolda üç puan sayılır, gerisi yorum.', [T]: 'Pragmatik', e: {} }] }) },
  bigWin: { w: c => c.res === 'G' && c.fav < -12 ? 60 : 0, make: c => ({ q: pv(`${c.opp.name} gibi bir devi devirdiniz. Bu galibiyet sezonun dönüm noktası olabilir mi?`, 'Kimse sizden bu skoru beklemiyordu. Sırrınız neydi?'),
    a: [{ t: 'Oyuncularım kendilerine inandı. Bu galibiyet onların.', [T]: 'Gururlu', e: { team: 4, fans: 3 } }, { t: 'Tek maç. Ayaklarımız yere basmalı.', [T]: 'Temkinli', e: { board: 3 } }, { t: 'Bu takımın gerçek gücünü artık herkes gördü.', [T]: 'İddialı', e: { fans: 4, opp: 1, risk: 1 } }] }) },
  upset: { w: c => c.res === 'M' && c.fav > 14 ? 60 : 0, make: c => ({ q: pv(`${c.opp.name} karşısında favoriydiniz ama kaybettiniz. Bu bir sürpriz mi, alarm mı?`, 'Kâğıt üzerinde çok güçlüydünüz. Ne ters gitti?'),
    a: [{ t: 'Rakibi küçümsemedik ama sahada gereken ciddiyeti gösteremedik.', [T]: 'Öz eleştiri', e: { board: 2, team: -1 } }, { t: 'Bu bir alarm. Hafta içi herkes hesap verecek.', [T]: 'Sert', e: { team: -3, harmony: -2, fans: 2 } }, { t: 'Futbol bu. Rakibi tebrik ediyorum.', [T]: 'Sportmen', e: { fans: -2, board: 1 } }] }) },
  goalsFest: { w: c => c.my + c.op >= 6 ? 45 : 0, make: c => ({ q: `${c.my + c.op} gollü bir maç. Seyirci keyif aldı ama siz teknik direktör olarak?`,
    a: [{ t: 'Bu kadar gol yemek beni rahatsız ediyor.', [T]: 'Mükemmeliyetçi', e: { board: 2 } }, { t: 'Futbolun güzelliği bu. Taraftar mutlu ayrıldı.', [T]: 'Rahat', e: { fans: 3 } }] }) },
  boring: { w: c => c.my + c.op === 0 ? 35 : 0, make: c => ({ q: pv('Golsüz, pozisyonun az olduğu bir maçtı. Seyirci için sıkıcı mıydı?', 'Sıfır sıfırdan memnun musunuz?'),
    a: [{ t: 'Taktiksel bir satranç maçıydı. Bir puan iyi.', [T]: 'Gerçekçi', e: { board: 1 } }, { t: 'Daha cesur olmalıydık. Bu benim hatam.', [T]: 'Öz eleştiri', e: { fans: 2, team: 1 } }] }) },
  ref: { w: c => c.red || (c.res === 'M' && Math.random() < 0.25) ? 28 : 0, make: c => ({ q: pv('Hakemin yönetimini nasıl buldunuz?', 'Maçın kritik anlarındaki hakem kararları hakkında ne düşünüyorsunuz?'),
    a: [{ t: 'Hakemi konuşmam. Kendi hatalarımıza bakmalıyız.', [T]: 'Profesyonel', e: { board: 2 } }, { t: 'Bazı kararlar tartışılır ama sonucu belirlemedi.', [T]: 'Dengeli', e: {} }, { t: 'Bugün iki farklı kural uygulandı. Bunu herkes gördü.', [T]: 'Sert', e: { fans: 4, board: -4, risk: 1 } }] }) },
  fansThanks: { w: c => c.home && c.res === 'G' && c.fans >= 60 ? 30 : 0, make: c => ({ q: 'Tribünler bugün inanılmazdı. Taraftara bir mesajınız var mı?',
    a: [{ t: 'Bu galibiyetin yarısı onların. Her maç böyle olsun.', [T]: 'Taraftar dostu', e: { fans: 5 } }, { t: 'Desteklerini deplasmanda da bekliyoruz.', [T]: 'Çağrı', e: { fans: 2, team: 1 } }] }) },
  away: { w: c => !c.home && c.res === 'G' ? 28 : 0, make: c => ({ q: pv('Deplasmanda değerli bir galibiyet. Zor bir atmosferde ne yaptınız?', 'Bu sahadan galibiyetle dönmek kolay değil. Anahtar neydi?'),
    a: [{ t: 'İlk dakikalarda sakin kaldık; sonra oyunu elimize aldık.', [T]: 'Analitik', e: { team: 2, board: 1 } }, { t: 'Karakter. Bu takımda karakter var.', [T]: 'Gururlu', e: { team: 3 } }] }) },
  next: { w: () => 16, make: c => ({ q: pv('Önümüzdeki maç için kadroda değişiklik olacak mı?', 'Bu sonuçtan sonra hafta nasıl geçecek?', 'Takımın kondisyonu bir sonraki maç için yeterli mi?'),
    a: [{ t: 'Herkesi yarın kontrolden geçirip karar vereceğiz.', [T]: 'Planlı', e: {} }, { t: 'Moral yüksek. Bu enerjiyle devam edeceğiz.', [T]: 'Pozitif', e: { team: 2 } }, { t: 'Videoları izleyip hataları tek tek konuşacağız.', [T]: 'Analitik', e: { board: 1 } }] }) },
  youngPost: { w: c => c.youngShine ? 40 : 0, make: c => { const p = Game.P(c.youngShine); if (!p) return null; return { q: `${p.name} genç yaşına rağmen sahanın en iyilerindendi. Onu nasıl değerlendirirsiniz?`,
    a: [{ t: 'Büyük bir yetenek ama onu şımartmayalım.', [T]: 'Koruyucu', e: { pl: [p.id, 3], board: 1 } }, { t: 'Bugün bir yıldızın doğuşunu izlediniz.', [T]: 'Övgü', e: { pl: [p.id, 7], fans: 2 } }] }; } }
});
// ---------------- seçim ----------------
function build(lib, c, ctxKey, count) {
  const S = Game.S; S.press = S.press || {}; const hist = S.press.hist || [];
  const recent = new Set(hist.slice(-4).flatMap(h => h.topics));
  const cand = [];
  for (const k in lib) { let w = lib[k].w(c); if (!w) continue; if (recent.has(ctxKey + ':' + k) && w < 85) w *= 0.25; cand.push([k, w * (0.75 + Math.random() * 0.5)]); }
  cand.sort((a, b) => b[1] - a[1]);
  const out = [], used = [];
  for (const [k] of cand) { if (out.length >= count) break; const q = lib[k].make(c); if (!q) continue; Object.assign(q, reporter()); q.topic = k; q.a = shuffle(q.a.slice()); out.push(q); used.push(ctxKey + ':' + k); }
  hist.push({ d: S.date, topics: used }); S.press.hist = hist.slice(-8);
  return out;
}
Game.makePress = function (ctx, fx, sum) {
  if (ctx === 'post') { const c = postCtx(fx, sum || { my: 0, op: 0 }); const qs = build(POST, c, 'post', c.derby ? 3 : 2 + (Math.random() < 0.5 ? 1 : 0)); return { ctx, fx: { h: fx.h, a: fx.a, d: fx.d }, qs, i: 0, mood: c.res }; }
  const c = context(fx); const qs = build(PRE, c, 'pre', c.derby || c.final ? 4 : 3);
  return { ctx, fx: { h: fx.h, a: fx.a, d: fx.d }, qs, i: 0, derby: c.derby, mood: c.derby ? 'derby' : c.conf < 35 ? 'pressure' : c.stk.k === 'G' && c.stk.n >= 3 ? 'high' : 'n' };
};
// maç sonu özetinden bağlam
Game.pressSummary = function (fx, m, side) {
  const my = m.teams[side].st.goals, op = m.teams[1 - side].st.goals;
  const goals = m.events.filter(e => e.type === 'goal');
  const s = { my, op };
  const lastG = goals[goals.length - 1];
  if (lastG && lastG.min >= 85) { const d = my - op; if ((lastG.side === side && d >= 0 && d <= 1) || (lastG.side !== side && d <= 0 && d >= -1)) s.late = { side: lastG.side === side ? 'my' : 'op', min: lastG.min }; }
  let a = 0, b = 0, trailed = false; for (const g of goals) { if (g.side === side) a++; else b++; if (b > a) trailed = true; } s.comeback = trailed && my > op;
  const red = m.events.find(e => e.type === 'card' && (e.card === 'red' || e.card === 'red2') && e.side === side); if (red) s.red = { pid: red.pid, name: red.name };
  const sc = {}; for (const g of goals) if (g.side === side) sc[g.pid] = (sc[g.pid] || 0) + 1;
  const top = Object.entries(sc).sort((x, y) => y[1] - x[1])[0]; if (top && top[1] >= 2) s.hero = { pid: +top[0], goals: top[1] };
  const inj = m.events.find(e => e.type === 'injury' && e.side === side); if (inj) s.injP = inj.pid;
  try { s.shotsMy = m.teams[side].st.shots; s.shotsOp = m.teams[1 - side].st.shots; } catch (e) {}
  const subIn = new Set(m.events.filter(e => e.type === 'sub' && e.side === side).map(e => e.in)); const sg = goals.find(g => g.side === side && subIn.has(g.pid)); if (sg) s.subGoal = sg.pid;
  try { const yo = (m.teams[side].on || []).concat(m.teams[side].bench || []).filter(p => { const q = Game.P(p.id); return q && Game.age(q) <= 20 && (p.rating || 0) >= 7.6; })[0]; if (yo) s.youngShine = yo.id; } catch (e) {}
  return s;
};
})(typeof window !== 'undefined' ? window : globalThis);

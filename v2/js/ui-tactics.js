/* Menajer — taktik merkezi: kadro ve roller tablosu, sürükle-bırak saha, ikonlu takım talimatları, şekil önizlemesi.
   Maç içi taktik penceresi de buradaki kart bileşenini kullanır. */
(function () {
'use strict';
const Game = window.Game, E = window.Engine, DB = window.DB, UI = window.UI;
const { esc, face, posB, ovr, moodCol, moodTxt, condCol, money, ic } = UI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- rol uygunluğu ----------
const RKEY = {
  gk: ['ref', 'han', 'cmd', 'oo', 'pos', 'cmp'], sk: ['oo', 'ref', 'cmd', 'pas', 'acc', 'cmp'],
  cb: ['mar', 'tck', 'pos', 'hea', 'jmp', 'str'], bpd: ['pas', 'cmp', 'vis', 'pos', 'mar', 'tck'], stp: ['tck', 'agg', 'bra', 'str', 'ant', 'hea'],
  fbd: ['mar', 'tck', 'pos', 'sta', 'pac'], fbs: ['cro', 'sta', 'pac', 'tck', 'pas', 'otb'], fba: ['cro', 'dri', 'pac', 'sta', 'otb', 'tec'], wb: ['cro', 'sta', 'pac', 'acc', 'dri', 'otb'], ifb: ['pas', 'cmp', 'dec', 'tck', 'pos', 'tec'],
  anc: ['pos', 'tck', 'mar', 'ant', 'dec', 'cmp'], dlp: ['pas', 'vis', 'cmp', 'dec', 'tec', 'fir'], bwm: ['tck', 'agg', 'sta', 'ant', 'str', 'bra'], hb: ['pos', 'pas', 'tck', 'dec', 'cmp', 'mar'],
  cm: ['pas', 'dec', 'tck', 'sta', 'fir', 'pos'], b2b: ['sta', 'pas', 'tck', 'otb', 'acc', 'fin'], pm: ['pas', 'vis', 'tec', 'cmp', 'fir', 'dec'], mez: ['dri', 'otb', 'pas', 'tec', 'vis', 'acc'],
  am: ['vis', 'pas', 'tec', 'fir', 'lon', 'cmp'], ss: ['otb', 'fin', 'acc', 'cmp', 'ant', 'dri'], enc: ['vis', 'fla', 'tec', 'pas', 'dri', 'fir'],
  wm: ['cro', 'sta', 'pas', 'pac', 'tck', 'otb'], iw: ['dri', 'pas', 'tec', 'vis', 'acc', 'fla'], dw: ['sta', 'tck', 'cro', 'pos', 'pac', 'mar'],
  w: ['cro', 'dri', 'pac', 'acc', 'tec', 'otb'], if: ['dri', 'fin', 'acc', 'otb', 'tec', 'cmp'], wp: ['pas', 'vis', 'dri', 'tec', 'fla', 'fir'],
  ncb: ['hea', 'mar', 'tck', 'pos', 'jmp', 'bra'], wcb: ['tck', 'pos', 'pac', 'dri', 'pas', 'sta'], cwb: ['cro', 'dri', 'sta', 'pac', 'tec', 'otb'], reg: ['pas', 'vis', 'tec', 'cmp', 'fla', 'dec'], sv: ['otb', 'sta', 'fin', 'lon', 'tck', 'acc'],
  car: ['sta', 'pas', 'tck', 'pos', 'dec', 'tea'], rpm: ['pas', 'vis', 'dri', 'sta', 'tec', 'fir'], tq: ['fla', 'dri', 'vis', 'tec', 'pas', 'fin'], apm: ['vis', 'pas', 'cmp', 'tec', 'fir', 'dec'], raum: ['otb', 'ant', 'fin', 'cmp', 'acc', 'cnc'], df: ['wor', 'sta', 'str', 'pas', 'tea', 'fir'],
  p: ['fin', 'otb', 'cmp', 'ant', 'acc', 'fir'], tm: ['hea', 'jmp', 'str', 'fin', 'bal', 'fir'], f9: ['pas', 'vis', 'tec', 'fir', 'dri', 'dec'], cf: ['fin', 'fir', 'hea', 'pas', 'str', 'otb'], pf: ['sta', 'agg', 'acc', 'fin', 'ant', 'bra']
};
function roleScore(p, rid) { const k = RKEY[rid]; if (!p || !k) return 10; let s = 0, w = 0; k.forEach((a, i) => { const ww = i < 2 ? 1.6 : 1; s += (p.a[a] || 8) * ww; w += ww; }); return s / w; }
const GRP = { GK: 'GK', CB: 'CB', LB: 'FB', RB: 'FB', LWB: 'FB', RWB: 'FB', DM: 'DM', CM: 'CM', AM: 'AM', LM: 'WM', RM: 'WM', LW: 'W', RW: 'W', ST: 'ST', CF: 'ST' };
const BEST = new Map();
function bestRoleScore(p) { const k = p.id + ':' + p.ca; let v = BEST.get(k); if (v != null) return v; v = 0;
  for (const r of (E.ROLES[GRP[p.pos]] || [])) v = Math.max(v, roleScore(p, r.id)); if (BEST.size > 4000) BEST.clear(); BEST.set(k, v); return v; }
// Rol yıldızı yetenek yıldızını asla geçmez: en iyi rolünde yetenek kadar, uymayan rolde 0.5–1 düşük, oynayamadığı mevkide 0.5–1
function roleStars(p, rid, code) {
  if (!p) return 0; const fit = DB.posFit(p, code);
  const base = UI.toStars(UI.rt(p));
  let st = base - clamp((bestRoleScore(p) - roleScore(p, rid)) * 0.3, 0, 1);
  if (fit < 0.7) st = Math.min(st, clamp(0.5 + fit * 0.8, 0.5, 1));
  else if (fit < 0.95) st -= (0.95 - fit) * 4;
  return clamp(Math.round(st * 2) / 2, 0.5, base);
}
Game.roleStars = roleStars; Game.roleScore = roleScore;

// ---------- talimat kartları ----------
const pm = (inner, cls) => `<svg viewBox="0 0 64 40" class="ti-svg ${cls || ''}" aria-hidden="true"><rect x="1.5" y="1.5" width="61" height="37" rx="3" class="ti-p"/><line x1="32" y1="1.5" x2="32" y2="38.5" class="ti-l"/><circle cx="32" cy="20" r="5.5" class="ti-l"/><rect x="1.5" y="11" width="7" height="18" class="ti-l"/><rect x="55.5" y="11" width="7" height="18" class="ti-l"/>${inner}</svg>`;
const arr = (x1, y1, x2, y2, c) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="ti-a ${c || ''}" marker-end="url(#tiA)"/>`;
const dot = (x, y, c) => `<circle cx="${x}" cy="${y}" r="2.2" class="ti-d ${c || ''}"/>`;
const ICON = {
  mentality: v => pm(`<rect x="${[4, 12, 22, 34, 44][v]}" y="5" width="16" height="30" rx="2" class="ti-z"/>` + [0, 1, 2, 3, 4].map(i => dot(12 + i * 10, 20, i === v ? 'on' : '')).join('')),
  passing: v => pm([[14, 28], [14, 40], [14, 54]].slice(0, 3).map(([a, b], i) => (v === 0 && i > 0) || (v === 2 && i < 2) ? '' : arr(a, 12 + i * 8, v === 0 ? a + 12 : v === 2 ? 54 : b, 12 + i * 8)).join('') + dot(10, 20)),
  tempo: v => `<svg viewBox="0 0 64 40" class="ti-svg" aria-hidden="true"><path d="M10 34 A22 22 0 0 1 54 34" class="ti-g"/><path d="M10 34 A22 22 0 0 1 ${[18, 32, 46][v]} ${[17, 12, 17][v]}" class="ti-gv"/><line x1="32" y1="34" x2="${[20, 32, 44][v]}" y2="${[20, 14, 20][v]}" class="ti-n"/><circle cx="32" cy="34" r="3" class="ti-d on"/></svg>`,
  width: v => { const w = [8, 13, 17][v]; return pm(dot(36, 20 - w) + dot(36, 20 + w) + dot(42, 20) + dot(30, 20 - w * .5) + dot(30, 20 + w * .5) + arr(36, 20 - w + 4, 36, 20 - w + 1) + ''); },
  focus: v => pm(({ mixed: arr(14, 8, 50, 8) + arr(14, 20, 50, 20) + arr(14, 32, 50, 32), left: arr(14, 8, 52, 8, 'on'), center: arr(14, 20, 52, 20, 'on'), right: arr(14, 32, 52, 32, 'on') })[v] || ''),
  approach: v => pm(v === 'workBox' ? arr(30, 22, 44, 18) + arr(44, 18, 54, 20, 'on') : v === 'shootSight' ? arr(34, 26, 60, 20, 'on') : arr(34, 26, 60, 20) + arr(42, 14, 55, 19)),
  crossFreq: v => pm([0, 1, 2].slice(0, v + 1).map(i => `<path d="M${52 - i * 4} ${4 + i} Q44 ${-4 + i * 6} 56 ${16 + i * 2}" class="ti-a on"/>`).join('') + dot(52, 4)),
  crossStyle: v => pm(({ mixed: '<path d="M50 4 Q40 2 56 18" class="ti-a"/><path d="M50 4 Q50 14 56 20" class="ti-a"/>', early: '<path d="M40 5 Q44 4 56 18" class="ti-a on"/>', low: '<path d="M52 5 Q52 14 56 20" class="ti-a on"/>', high: '<path d="M52 4 Q36 -6 56 18" class="ti-a on"/>' })[v] || ''),
  gkDist: v => pm(dot(5, 20, 'on') + (v === 'short' ? arr(7, 20, 18, 12) + arr(7, 20, 18, 28) : v === 'long' ? arr(7, 20, 44, 14, 'on') : arr(7, 20, 18, 12) + arr(7, 20, 40, 22))),
  lineHeight: v => { const x = [12, 20, 28][v]; return pm(`<line x1="${x}" y1="5" x2="${x}" y2="35" class="ti-k"/>` + [8, 16, 24, 32].map(y => dot(x, y)).join('')); },
  engagement: v => { const x = [28, 38, 50][v]; return pm(`<rect x="${x - 3}" y="3" width="6" height="34" class="ti-z"/>` + [10, 20, 30].map(y => dot(x, y, 'on')).join('')); },
  pressing: v => pm(dot(40, 20) + [arr(28, 10, 37, 18), arr(28, 30, 37, 22), arr(50, 8, 42, 17), arr(50, 32, 42, 23)].slice(0, [1, 2, 4][v]).join('')),
  tackling: v => `<svg viewBox="0 0 64 40" class="ti-svg" aria-hidden="true"><path d="M14 26 L30 26 L36 18 L44 18 L44 30 L14 30 Z" class="ti-b"/>${[0, 1, 2].slice(0, v + 1).map(i => `<path d="M48 ${16 + i * 5} L${54 + i * 2} ${14 + i * 5}" class="ti-a on"/>`).join('')}</svg>`,
  timeWasting: v => `<svg viewBox="0 0 64 40" class="ti-svg" aria-hidden="true"><circle cx="32" cy="22" r="13" class="ti-g"/><path d="M32 22 L32 13 M32 22 L${[32, 39, 42][v]} ${[22, 25, 22][v]}" class="ti-n"/><rect x="29" y="4" width="6" height="4" rx="1" class="ti-d on"/></svg>`,
  counterPress: v => pm(dot(36, 20) + (v ? arr(28, 12, 34, 18, 'on') + arr(28, 28, 34, 22, 'on') + arr(44, 12, 38, 18, 'on') : '')),
  regroup: v => pm((v ? arr(40, 12, 22, 12, 'on') + arr(40, 28, 22, 28, 'on') : '') + dot(20, 12) + dot(20, 28)),
  counter: v => pm(dot(14, 20, 'on') + (v ? arr(16, 20, 56, 20, 'on') + arr(18, 10, 50, 10) + arr(18, 30, 50, 30) : arr(16, 20, 26, 20))),
  offsideTrap: v => pm(`<line x1="22" y1="5" x2="22" y2="35" class="ti-k"/>` + (v ? arr(18, 20, 26, 20, 'on') : '') + dot(30, 14, 'on')),
  tightMark: v => pm(dot(30, 14) + dot(34, 14, 'on') + dot(30, 26) + dot(34, 26, 'on') + (v ? '<circle cx="32" cy="14" r="5" class="ti-k"/><circle cx="32" cy="26" r="5" class="ti-k"/>' : '')),
  preventCrosses: v => pm(dot(50, 5, 'on') + (v ? dot(46, 8) + arr(40, 12, 45, 8) : dot(36, 14))),
  buildUp: v => pm(dot(9, 20, 'on') + (v === 'short' ? arr(10, 20, 20, 12) + arr(20, 12, 30, 18) + arr(30, 18, 40, 14) : v === 'long' ? arr(10, 20, 52, 16, 'on') : arr(10, 20, 20, 12) + arr(20, 12, 46, 18))),
  fbPlay: v => pm(dot(18, 6) + (v === 'overlap' ? arr(18, 6, 50, 5, 'on') : v === 'underlap' ? arr(18, 6, 44, 15, 'on') : v === 'stay' ? arr(18, 6, 24, 6) : arr(18, 6, 36, 7)) + dot(40, 9)),
  wingPlay: v => pm(dot(30, 5) + (v === 'hug' ? arr(30, 5, 56, 5, 'on') : v === 'cutIn' ? arr(30, 5, 50, 17, 'on') : arr(30, 5, 50, 7))),
  midRuns: v => pm(dot(26, 20) + (v === 'join' ? arr(26, 20, 52, 20, 'on') : v === 'stay' ? arr(26, 20, 20, 20) : arr(26, 20, 40, 20))),
  stPlay: v => pm(dot(46, 20) + (v === 'drop' ? arr(46, 20, 34, 20, 'on') : v === 'behind' ? arr(46, 20, 58, 20, 'on') : arr(46, 20, 52, 16))),
  dribble: v => pm(`<path d="M14 20 q6 -8 12 0 t12 0 t12 0" class="ti-a ${v ? 'on' : ''}"/>` + dot(12, 20) + (v === 2 ? dot(30, 14) + dot(42, 26) : '')),
  creative: v => pm([0, 1, 2, 3].map(i => dot(20 + i * 8 + (v === 2 ? (i % 2 ? 3 : -3) : 0), 20 + (v === 2 ? (i % 2 ? -6 : 6) : v === 1 ? (i % 2 ? -3 : 3) : 0), 'on')).join('')),
  defWidth: v => { const w = [8, 12, 16][v]; return pm([20 - w, 20 - w / 3, 20 + w / 3, 20 + w].map(y => dot(16, y, 'on')).join('')); },
  pressTrap: v => pm(dot(40, 12, 'on') + (v === 'outside' ? arr(40, 12, 40, 4, 'on') + dot(38, 18) : v === 'inside' ? arr(40, 12, 36, 22, 'on') + dot(40, 6) : dot(36, 14))),
  gkRelease: v => `<svg viewBox="0 0 64 40" class="ti-svg" aria-hidden="true"><circle cx="32" cy="22" r="13" class="ti-g"/><path d="M32 22 L${[32, 42, 24][['normal', 'fast', 'slow'].indexOf(v)]} ${[12, 16, 16][['normal', 'fast', 'slow'].indexOf(v)]}" class="ti-n"/></svg>`,
  shotFilter: v => pm(dot([30, 38, 26][v], 20, 'on') + arr([30, 38, 26][v] + 2, 20, 60, 20, v === 2 ? 'on' : ''))
};
const TI = [
  { ph: 'pos', k: 'mentality', n: 'Mentalite', o: [[0, 'Çok defansif'], [1, 'Defansif'], [2, 'Dengeli'], [3, 'Hücum'], [4, 'Çok hücum']], d: 'Takımın genel risk iştahı. Hücum mentalitesi oyuncuları ileri iter ama arkayı açar.' },
  { ph: 'pos', k: 'passing', n: 'Pas anlayışı', o: [[0, 'Kısa'], [1, 'Karışık'], [2, 'Direkt']], d: 'Kısa pas topa sahip olmayı, direkt oyun hızlı ilerlemeyi getirir.' },
  { ph: 'pos', k: 'tempo', n: 'Tempo', o: [[0, 'Yavaş'], [1, 'Normal'], [2, 'Yüksek']], d: 'Yüksek tempo daha çok pozisyon ama daha çok top kaybı ve yorgunluk.' },
  { ph: 'pos', k: 'width', n: 'Hücum genişliği', o: [[0, 'Dar'], [1, 'Normal'], [2, 'Geniş']], d: 'Geniş oyun rakip savunmayı açar, dar oyun merkezde kalabalık yaratır.' },
  { ph: 'pos', k: 'focus', n: 'Hücum yönü', o: [['mixed', 'Karışık'], ['left', 'Sol'], ['center', 'Merkez'], ['right', 'Sağ']], d: 'Atakların hangi koridordan geliştirileceği.' },
  { ph: 'pos', k: 'approach', n: 'Son bölge', o: [['mixed', 'Karışık'], ['workBox', 'İçeri işle'], ['shootSight', 'Uzaktan vur']], d: 'Ceza sahasına kadar paslaşmak ya da şut fırsatını beklemeden denemek.' },
  { ph: 'pos', k: 'crossFreq', n: 'Orta sıklığı', o: [[0, 'Az'], [1, 'Normal'], [2, 'Sık']], d: 'Kanatlardan ne sıklıkla orta açılacağı.' },
  { ph: 'pos', k: 'crossStyle', n: 'Orta tipi', o: [['mixed', 'Karışık'], ['early', 'Erken'], ['low', 'Yerden'], ['high', 'Havadan']], d: 'Hava hakimiyeti güçlü forvete havadan, hızlı forvete yerden ortalar yarar.' },
  { ph: 'pos', k: 'buildUp', n: 'Oyun kurulumu', o: [['mixed', 'Karışık'], ['short', 'Arkadan kur'], ['long', 'Orta sahayı atla']], d: 'Arkadan kısa paslarla mı çıkılacak, yoksa top hızla öne mi gönderilecek. Arkadan kurmak pas becerisi yüksek stoperler ister.' },
  { ph: 'pos', k: 'fbPlay', n: 'Beklerin hücumu', o: [['auto', 'Rolüne göre'], ['overlap', 'Bindirme'], ['underlap', 'İçeriden bindirme'], ['stay', 'Geride kal']], d: 'Bindiren bek kanadı genişletir ve orta açar; içeriden koşan bek orta sahaya sayı üstünlüğü verir; geride kalan bek kontraya karşı güvence olur.' },
  { ph: 'pos', k: 'wingPlay', n: 'Kanat oyuncuları', o: [['auto', 'Rolüne göre'], ['hug', 'Çizgide kal'], ['cutIn', 'İçeri kat']], d: 'Çizgide kalan kanat sahayı açar ve orta yapar; içeri kat eden kanat şut ve kilit pas arar.' },
  { ph: 'pos', k: 'midRuns', n: 'Orta saha koşuları', o: [['auto', 'Rolüne göre'], ['stay', 'Geride kal'], ['join', 'Ceza sahasına koş']], d: 'Merkez orta sahaların hücuma ne kadar katılacağı. Koşan orta sahalar gol tehdidi yaratır ama arkada boşluk bırakır.' },
  { ph: 'pos', k: 'stPlay', n: 'Forvetin oyunu', o: [['auto', 'Rolüne göre'], ['drop', 'Topa gel'], ['behind', 'Arkaya koş']], d: 'Topa gelen forvet oyunu bağlar ve pas istasyonu olur; arkaya koşan forvet yüksek savunma hattını cezalandırır.' },
  { ph: 'pos', k: 'dribble', n: 'Top sürme', o: [[0, 'Az'], [1, 'Normal'], [2, 'Fazla']], d: 'Oyuncuların topla adam eksiltmeye ne kadar istekli olacağı. Fazla top sürme yetenekli kadroda işe yarar, aksi halde top kaybı artar.' },
  { ph: 'pos', k: 'creative', n: 'Yaratıcılık', o: [[0, 'Disiplinli'], [1, 'Normal'], [2, 'Serbest']], d: 'Disiplinli takım plana sadık kalır; serbest takımda yaratıcı oyuncular pozisyon değiştirir ve risk alır.' },
  { ph: 'pos', k: 'shotFilter', n: 'Şut tercihi', o: [[0, 'Net fırsat bekle'], [1, 'Normal'], [2, 'Her fırsatta vur']], d: 'Düşük ihtimalli şutlardan kaçınmak topu kaybetmeyi azaltır; her fırsatta vurmak kaleciyi sınar ama verimsiz olabilir.' },
  { ph: 'pos', k: 'gkDist', n: 'Kaleci oyun kurulumu', o: [['mixed', 'Karışık'], ['short', 'Kısa'], ['long', 'Uzun']], d: 'Kalecinin topu kısa pasla mı uzun vuruşla mı oyuna sokacağı.' },
  { ph: 'tr', k: 'counterPress', n: 'Top kaybında bas', t: 1, d: 'Kaybedilen topu hemen geri kazanmaya çalış. Kondisyonu hızlı tüketir.' },
  { ph: 'tr', k: 'regroup', n: 'Top kaybında yerleş', t: 1, d: 'Önce savunma şeklini al, sonra baskı yap.', x: 'counterPress' },
  { ph: 'tr', k: 'counter', n: 'Top kazanınca kontra', t: 1, d: 'Top kazanıldığında hızla rakip kaleye yönel.' },
  { ph: 'tr', k: 'gkRelease', n: 'Kalecinin oyuna sokması', o: [['normal', 'Normal'], ['fast', 'Hızlı'], ['slow', 'Yavaş']], d: 'Kaleci topu yakalayınca hemen oyuna sokarsa kontra fırsatı doğar; yavaş oynamak takımın yerleşmesine zaman verir.' },
  { ph: 'def', k: 'lineHeight', n: 'Savunma hattı', o: [[0, 'Derin'], [1, 'Normal'], [2, 'Yüksek']], d: 'Yüksek hat alanı daraltır, arkası boş kalır. Hızlı stoperler ister.' },
  { ph: 'def', k: 'engagement', n: 'Baskı çizgisi', o: [[0, 'Kendi yarı'], [1, 'Orta'], [2, 'Önde']], d: 'Rakibi sahanın neresinde karşılayacağın.' },
  { ph: 'def', k: 'pressing', n: 'Pres yoğunluğu', o: [[0, 'Az'], [1, 'Normal'], [2, 'Yoğun']], d: 'Yoğun pres top kazandırır ama kondisyonu hızla tüketir.' },
  { ph: 'def', k: 'tackling', n: 'Müdahale', o: [[0, 'Yumuşak'], [1, 'Normal'], [2, 'Sert']], d: 'Sert müdahale daha çok top kazanır, daha çok kart getirir.' },
  { ph: 'def', k: 'timeWasting', n: 'Zaman geçirme', o: [[0, 'Yok'], [1, 'Bazen'], [2, 'Sık']], d: 'Öndeyken oyunu yavaşlatma.' },
  { ph: 'def', k: 'offsideTrap', n: 'Ofsayt taktiği', t: 1, d: 'Savunma hattı birlikte çıkarak rakibi ofsayta düşürür.' },
  { ph: 'def', k: 'tightMark', n: 'Sıkı markaj', t: 1, d: 'Adam adama yakın takip. Fizik gücü ve konsantrasyon ister.' },
  { ph: 'def', k: 'preventCrosses', n: 'Ortaları engelle', t: 1, d: 'Bekler kanatta erken çıkar, orta açtırmaz.' },
  { ph: 'def', k: 'defWidth', n: 'Savunma genişliği', o: [[0, 'Dar'], [1, 'Normal'], [2, 'Geniş']], d: 'Dar savunma merkezi kapatır, kanatları açık bırakır; geniş savunma kanatları kapatır ama aralar açılır.' },
  { ph: 'def', k: 'pressTrap', n: 'Rakibi yönlendir', o: [['none', 'Yok'], ['outside', 'Kanada'], ['inside', 'İçeri']], d: 'Pres yapan oyuncu rakibi kanada ya da merkeze zorlar. Kanada yönlendirmek orta saha kalabalık değilse güvenlidir.' }
];
// talimatların seçilen değere göre etkisi (+) ve bedeli (−), sade Türkçe
const FX = {
  mentality: { 0: ['Arkada kalabalık, çok az gol yenir', 'Hücuma az oyuncu çıkar, gol bulmak zorlaşır'], 1: ['Savunma güvenliği artar', 'Pozisyon sayısı azalır'], 3: ['Hücuma daha çok oyuncu katılır, daha çok pozisyon', 'Arkada boşluk kalır, kontra yenme riski artar'], 4: ['Rakip kalesine sürekli yüklenme', 'Savunma çok açık kalır, yorgunluk artar'] },
  passing: { 0: ['Top sizde kalır, rakip yorulur', 'Ataklar yavaş gelişir, sıkışınca top kaybı riski'], 2: ['Top hızla ileri gider, kontra tehlikesi', 'Topa sahip olma düşer, isabetsiz pas artar'] },
  tempo: { 0: ['Daha az top kaybı, daha az yorgunluk', 'Rakip yerleşir, pozisyon azalır'], 2: ['Daha çok pozisyon, rakibe nefes aldırmaz', 'Daha çok top kaybı, kondisyon hızlı düşer'] },
  width: { 0: ['Merkezde sayı üstünlüğü, kısa pas kolaylaşır', 'Kanatlar boş kalır, rakip merkezi kapatırsa tıkanır'], 2: ['Rakip savunmayı yayar, kanat ve orta oyununa alan açar', 'Oyuncular arası mesafe artar, pas hatası riski'] },
  focus: { left: ['Ataklar sol kanattan; o taraftaki iyi oyuncuyu öne çıkarır', 'Tahmin edilebilir olur'], center: ['Kısa yoldan kaleye; iyi 10 numarayla etkili', 'Kalabalık merkezde top kaybı artar'], right: ['Ataklar sağ kanattan; o taraftaki iyi oyuncuyu öne çıkarır', 'Tahmin edilebilir olur'] },
  approach: { workBox: ['Daha net pozisyonlar, daha yüksek gol ihtimali', 'Daha az şut, ceza sahası önünde top kaybı'], shootSight: ['Daha çok şut, uzaktan gol şansı', 'Şutların çoğu düşük ihtimalli, top boşa gider'] },
  crossFreq: { 0: ['Top yerde kalır, kısa pasla içeri girilir', 'Kanat oyuncularının orta becerisi boşa gider'], 2: ['Hava toplarında güçlü forvete çok servis', 'Ortaların çoğu kesilir; kısa boylu forvetle verimsiz'] },
  crossStyle: { early: ['Savunma yerleşmeden orta gelir', 'İsabet düşer'], low: ['Hızlı, yerden ortalar; çabuk forvete uygun', 'Kalabalık ceza sahasında kesilir'], high: ['Hava hakimiyeti yüksek forvete uygun', 'Kısa forvetle verimsiz, kaleci kolay toplar'] },
  buildUp: { short: ['Top kontrolü, oyunu yerden kurma', 'Pası zayıf stoperle kendi sahanda top kaybı riski'], long: ['Pres yiyen takım için güvenli çıkış, hızlı ilerleme', 'İkinci topları kazanmak gerekir, topa sahip olma düşer'] },
  fbPlay: { overlap: ['Kanatta sayı üstünlüğü, daha çok orta', 'Bekin arkası boşalır, kondisyon düşer'], underlap: ['Orta sahaya ek oyuncu, merkezde üstünlük', 'Kanat genişliği azalır'], stay: ['Kontraya karşı güvence', 'Hücuma katkı azalır'] },
  wingPlay: { hug: ['Sahayı genişletir, orta ve birebir', 'Şut tehdidi azalır'], cutIn: ['Şut ve kilit pas arar, gol tehdidi', 'Kanat boş kalır; bek bindirmezse oyun daralır'] },
  midRuns: { stay: ['Arkada denge, kontraya karşı koruma', 'Ceza sahasında daha az oyuncu'], join: ['Ceza sahasında ek gol tehdidi', 'Orta saha boşalır, kontra riski ve yorgunluk'] },
  stPlay: { drop: ['Oyunu bağlar, orta sahaya pas istasyonu', 'Ceza sahasında daha az varlık'], behind: ['Yüksek savunmanın arkasını cezalandırır', 'Derin savunan rakibe karşı etkisiz, top tutamaz'] },
  dribble: { 0: ['Top kaybı azalır', 'Kapalı savunmayı açmak zorlaşır'], 2: ['Yetenekli oyuncular adam eksiltip boşluk açar', 'Top kaybı artar; tekniği zayıf kadroda zararlı'] },
  creative: { 0: ['Plana sadık, düzenli oyun; tahmin edilebilir hatalar azalır', 'Yaratıcı oyuncuların fark yaratması kısıtlanır'], 2: ['Yaratıcı oyuncular yer değiştirir, sürpriz pozisyonlar', 'Düzen bozulur, top kaybı ve açık alan artar'] },
  shotFilter: { 0: ['Daha az boşa şut, top sizde kalır', 'Daha az şut; kaleciyi sınamazsınız'], 2: ['Kaleciyi sürekli sınar, seken toplardan gol şansı', 'Çoğu şut verimsiz, kolay top kaybı'] },
  gkDist: { short: ['Topu yerden, kontrollü oyuna sokar', 'Önde pres yapan rakibe karşı riskli'], long: ['Pres kırılır, top hızla ileri gider', 'Topa sahip olma düşer, ikinci top mücadelesi gerekir'] },
  counterPress: { on: ['Top hızla geri kazanılır, rakip kontraya çıkamaz', 'Kondisyonu hızla tüketir; geçilirse arkada boşluk'] },
  regroup: { on: ['Top kaybında önce yerleşir, kontra yemez', 'Rakip topu rahat çıkarır'] },
  counter: { on: ['Top kazanınca hızla kaleye; hızlı forvetle çok etkili', 'Top kaybı artar, oyunu yavaşlatma şansı kalmaz'] },
  gkRelease: { fast: ['Kontra fırsatı doğar', 'Takım yerleşmeden top gider, kayıp riski'], slow: ['Takım yerleşmeye zaman bulur', 'Kontra fırsatları kaçar'] },
  lineHeight: { 0: ['Arkada boşluk kalmaz, hızlı forvete karşı güvenli', 'Rakip orta sahada rahat oynar, baskı altında kalırsınız'], 2: ['Alan daralır, rakip kendi yarısında sıkışır', 'Arkası boş kalır; yavaş stoperle tehlikeli'] },
  engagement: { 0: ['Kompakt blok, kendi yarında sağlam', 'Rakip topu rahat çıkarır, top az kazanılır'], 2: ['Top rakip yarı sahada kazanılır', 'Kondisyon düşer, geçilirse geniş alan kalır'] },
  pressing: { 0: ['Kondisyon korunur', 'Rakip rahat pas yapar, top az kazanılır'], 2: ['Daha çok top kazanma, rakip hata yapar', 'Kondisyon hızla düşer, maç sonu yorgunluk'] },
  tackling: { 0: ['Daha az faul ve kart', 'Daha az top kazanılır'], 2: ['Daha çok top kazanılır, rakip yıldırılır', 'Daha çok faul, kart ve penaltı riski'] },
  timeWasting: { 1: ['Öndeyken oyunu yavaşlatır', 'Hakemden kart riski'], 2: ['Skoru korumaya çok yardımcı', 'Kart riski yüksek, kendi ritminiz de düşer'] },
  offsideTrap: { on: ['Rakip forvetleri sık ofsayta düşer', 'Hat bozulursa forvet kaleciyle karşı karşıya kalır'] },
  tightMark: { on: ['Rakibin yıldızları rahat top alamaz', 'Fiziği ve konsantrasyonu zayıf oyuncular faul yapar ya da boşluk bırakır'] },
  preventCrosses: { on: ['Rakibin orta sayısı azalır', 'Bekler kanata çıkınca içeride boşluk'] },
  defWidth: { 0: ['Merkez kapanır', 'Kanatlar açık kalır, ortalar artar'], 2: ['Kanatlar kapanır', 'Stoperler arası boşluk açılır'] },
  pressTrap: { outside: ['Rakip kanada itilir, top çizgide kazanılır', 'Kanat oyuncularınızı yorar'], inside: ['Rakip kalabalık merkeze itilir, top orada kazanılır', 'Orta saha zayıfsa tehlikeli: rakip merkezden geçer'] },
};
const fxOf = (it, v) => { const m = FX[it.k] || {}; const r = it.t ? (v ? m.on : null) : m[v]; return r || null; };
UI.tiFx = fxOf;
const PHN = { pos: 'Topa sahipken', tr: 'Geçişler', def: 'Top rakipteyken' };
const DEF = E.DEFAULT_TACTIC();
const ARROW_DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><marker id="tiA" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="currentColor"/></marker></defs></svg>';
function valName(it, v) { if (it.t) return v ? 'Açık' : 'Kapalı'; const o = it.o.find(x => x[0] === v); return o ? o[1] : '–'; }
// kart: tac nesnesi + eylem adı (sayfa ya da maç içi) verilir
UI.tiCard = function (it, tac, act) {
  const v = tac[it.k] ?? DEF[it.k]; const changed = it.t ? !!v !== !!DEF[it.k] : v !== DEF[it.k];
  return `<div class="ti${!it.t && (it.o.length > 3 || it.o.some(o => o[1].length > 11)) ? ' w2' : ''}${changed ? ' ch' : ''}${it.t && v ? ' onT' : ''}" title="${esc(it.d)}"><div class="ti-h"><span>${it.n}</span>${changed ? '<i class="ti-dot"></i>' : ''}</div>
    <div class="ti-ic">${(ICON[it.k] || (() => ''))(it.t ? !!v : v)}</div><div class="ti-v">${valName(it, v)}</div>
    ${(() => { const f = fxOf(it, v); return `<div class="ti-fx"><span class="d">${esc(it.d)}</span>${f ? `<span class="p"><i>+</i>${esc(f[0])}</span><span class="m"><i>−</i>${esc(f[1])}</span>` : `<span class="z">${it.t ? 'Kapalı: oyuncular rollerine göre davranır.' : 'Varsayılan ayar: belirgin artısı ya da eksisi yok.'}</span>`}</div>`; })()}
    ${it.t ? `<button class="ti-tog ${v ? 'on' : ''}" data-act="${act}" data-k="${it.k}" data-t="1" aria-pressed="${!!v}">${v ? 'Açık' : 'Kapalı'}</button>`
      : `<div class="ti-o">${it.o.map(([ov, on]) => `<button class="${v === ov ? 'on' : ''}" data-act="${act}" data-k="${it.k}" data-v="${ov}" title="${esc(on + (fxOf(it, ov) ? ': + ' + fxOf(it, ov)[0] + ' / − ' + fxOf(it, ov)[1] : ''))}">${on}</button>`).join('')}</div>`}</div>`;
};
UI.TI = TI; UI.tiDefs = ARROW_DEFS;
UI.tiGrid = (tac, act, phases) => (phases || ['pos', 'tr', 'def']).map(ph => `<div class="ti-sec"><h3>${PHN[ph]} <span class="mu xs" style="font-weight:500">Bir seçeneğe dokun: kartta artısı (+) ve eksisi (−) yazar.</span></h3><div class="ti-grid">${TI.filter(i => i.ph === ph).map(i => UI.tiCard(i, tac, act)).join('')}</div></div>`).join('');
const parseV = v => /^-?\d+$/.test(v) ? +v : v;
UI.act('tiset', d => UI.setTac(t => { if (d.t) { t[d.k] = !t[d.k]; if (d.k === 'regroup' && t.regroup) t.counterPress = false; if (d.k === 'counterPress' && t.counterPress) t.regroup = false; } else t[d.k] = parseV(d.v); }));

// taktiğin karakteri
function styleOf(t) {
  const pr = t.pressing + t.engagement + t.lineHeight + (t.counterPress ? 1.5 : 0);
  if (pr >= 6.5 && t.tempo >= 1) return ['Yüksek baskı', 'Önde, yoğun pres. Rakibi kendi yarısında boğar; kondisyon ister.'];
  if (t.passing === 0 && t.tempo <= 1 && t.mentality >= 2) return ['Topa sahip olma', 'Kısa pas, sabırlı oyun kurma. Teknik oyuncular ister.'];
  if (t.counter && t.lineHeight === 0 && t.mentality <= 2) return ['Kontra atak', 'Derinde bekle, top kazanınca hızlı çık.'];
  if (t.mentality <= 0 && t.lineHeight === 0) return ['Kale önünde blok', 'Alanı kapat, skoru koru.'];
  if (t.passing === 2 && t.crossFreq === 2) return ['Direkt kanat oyunu', 'Kanatlara uzun top, ceza sahasına bol orta.'];
  if (t.mentality >= 3 && t.tempo === 2) return ['Hücum futbolu', 'Yüksek tempo, çok adamla hücum.'];
  return ['Dengeli', 'Duruma göre esneyen, risk dengesi gözeten bir plan.'];
}
function intensity(t) { return clamp((t.pressing * 18 + t.engagement * 12 + t.tempo * 12 + t.lineHeight * 8 + (t.counterPress ? 16 : 0) + (t.counter ? 4 : 0)) / 1.1, 0, 100); }
function complexity(t) { let n = 0; for (const it of TI) { const v = t[it.k]; if (it.t ? !!v !== !!DEF[it.k] : v !== DEF[it.k]) n++; } return n; }

// ---------- şekil önizlemesi (topla / topsuz) ----------
// ekranda hatlar arası boşluk eşit dağılsın: ön libero, orta saha, on numara ve forvet etiketleri üst üste binmesin
const ROWK = [[0, 0], [4, 3], [21, 20], [37, 38], [47, 50], [61, 66], [76, 86], [92, 100]];
function rowMap(x) { for (let i = 1; i < ROWK.length; i++) { const [a, fa] = ROWK[i - 1], [b, fb] = ROWK[i]; if (x <= b) return fa + (x - a) / (b - a) * (fb - fa); } return 100; }
UI.rowMap = rowMap;
function slotXY(f, s) { const [x, y] = E.slotBase(f, s); return [y / 68 * 100, 6 + (100 - rowMap(x)) * 0.85]; }
function shapeXY(f, s, t, phase) {
  let [x, y] = slotXY(f, s); if (s === 'GK') return [x, y];
  if (phase === 'pos') { const w = [0.82, 1, 1.14][t.width]; x = 50 + (x - 50) * w; const push = (t.mentality - 2) * 3.2; y = y - push - (y < 60 ? 2 : 0); }
  else { const dep = [10, 4, -4][t.lineHeight] + [6, 0, -6][t.engagement] * 0.6; y = 50 + (y - 50) * 0.78 + dep; x = 50 + (x - 50) * 0.86; }
  return [clamp(x, 6, 94), clamp(y, 6, 92)];
}
function pitchSVG() { return `<svg class="tx-lines" viewBox="0 0 68 100" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="2" width="64" height="96"/><line x1="2" y1="50" x2="66" y2="50"/><circle cx="34" cy="50" r="7.2"/><rect x="14.5" y="2" width="39" height="14.5"/><rect x="24.6" y="2" width="18.8" height="5"/><rect x="14.5" y="83.5" width="39" height="14.5"/><rect x="24.6" y="93" width="18.8" height="5"/><path d="M27.5 16.5 A7.2 5.2 0 0 0 40.5 16.5"/><path d="M27.5 83.5 A7.2 5.2 0 0 1 40.5 83.5"/></svg>`; }
UI.slotXY = slotXY; UI.pitchSVG = pitchSVG;

// ---------- ekran ----------
UI.screen('tactics', function () {
  const S = Game.S; if (!S.club) return UI.ph('Taktik', '', false) + `<div class="empty">Bir kulübünüz yok.</div>`;
  const tac = S.tactic; const fam = Game.familiarity(); const xi = Game.myXI(); const bench = Game.myBench(true);
  const slots = E.FORMATIONS[tac.formation];
  const roles = slots.map((s, i) => E.roleOf(s, (tac.slots[i] || {}).role));
  const stars = xi.map((p, i) => p ? roleStars(p, roles[i].id, E.SLOT_POS[slots[i]]) : 0);
  const avgStars = stars.filter(Boolean).reduce((a, b) => a + b, 0) / Math.max(1, stars.filter(Boolean).length);
  const tr = Game.teamRating(xi, tac.formation); const cnd = xi.filter(Boolean).reduce((a, p) => a + p.cond, 0) / Math.max(1, xi.filter(Boolean).length);
  const [sty, styD] = styleOf(tac); const inten = intensity(tac); const cx = complexity(tac);
  const nx = Game.nextUserMatch && Game.nextUserMatch();
  const opp = nx ? Game.C(nx.h === S.club ? nx.a : nx.h) : null;
  const seg = n => `<span class="tx-seg">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<i class="${i < Math.round(n / 10) ? 'on' : ''}"></i>`).join('')}</span>`;
  const [t, cur] = UI.tabs('tacT', [['xi', 'Kadro ve roller'], ['team', 'Takım talimatları'], ['sp', 'Duran toplar'], ['fam', 'Uyum']]);
  let h = ARROW_DEFS + `<div class="tx-bar">
    <button class="tx-form" data-act="formpick">${UI.formSvg(tac.formation)}<span><small>Diziliş</small><b>${tac.formation}</b></span>${ic('next')}</button>
    <div class="tx-ment"><small>Mentalite</small><div class="tx-mseg">${['Çok def.', 'Defansif', 'Dengeli', 'Hücum', 'Çok hücum'].map((n, i) => `<button class="m${i} ${tac.mentality === i ? 'on' : ''}" data-act="tiset" data-k="mentality" data-v="${i}">${n}</button>`).join('')}</div></div>
    <div class="tx-kpi"><small>Oyun tarzı</small><b>${sty}</b><span class="mu xs">${styD}</span></div>
    <div class="tx-kpi"><small>Taktik uyumu</small><b>%${Math.round(fam.overall * 100)}</b>${seg(fam.overall * 100)}</div>
    <div class="tx-kpi"><small>Rol uyumu</small>${UI.starsH(avgStars)}<span class="mu xs">İlk 11 ortalaması</span></div>
    <div class="tx-kpi"><small>Yoğunluk</small><b>${inten < 35 ? 'Düşük' : inten < 65 ? 'Orta' : 'Yüksek'}</b>${seg(inten)}</div>
    <div class="tx-kpi"><small>İlk 11 gücü</small><b>${Math.round(tr)}</b><span class="mu xs">Kondisyon %${Math.round(cnd)}</span></div>
    ${opp ? `<div class="tx-kpi tx-opp"><small>Sıradaki rakip</small><b class="ell">${UI.crest(opp.id, 18)} ${esc(opp.name)}</b><span class="mu xs">${nx.h === S.club ? 'İç saha' : 'Deplasman'}</span></div>` : ''}
    <button class="btn sm" data-act="autoxi">En iyi 11</button></div>` + t;

  if (cur === 'xi') {
    const sel = UI.st.slot; const ph = UI.st.shapePh || 'base';
    const out = Game.squad(S.club).filter(p => !xi.includes(p) && !bench.includes(p)).sort((a, b) => b.ca - a.ca);
    // her mevki için en uygun alternatifler (ilk 11 dışı, oynayabilir durumda)
    const pool = Game.squad(S.club).filter(p => !xi.includes(p) && Game.avail(p));
    const alts = slots.map((s2, i) => pool.map(p => [p, roleStars(p, roles[i].id, E.SLOT_POS[s2])]).sort((a, b) => b[1] - a[1] || b[0].ca - a[0].ca).slice(0, 3));
    const pitch = `<div class="tx-pitchw"><div class="seg tx-ph">${[['base', 'Diziliş'], ['pos', 'Topa sahipken'], ['def', 'Top rakipteyken']].map(([k, n]) => `<button class="${ph === k ? 'on' : ''}" data-act="shapePh" data-v="${k}">${n}</button>`).join('')}</div>
      <div class="tx-pitch ph-${ph}">${pitchSVG()}${slots.map((s, i) => { const p = xi[i]; const [x, y] = ph === 'base' ? slotXY(tac.formation, s) : shapeXY(tac.formation, s, tac, ph); const fit = p ? DB.posFit(p, E.SLOT_POS[s]) : 0;
        return `<button class="tx-slot ${sel === i ? 'sel' : ''} ${p ? '' : 'empty'}" style="left:${x}%;top:${y}%" data-act="slot" data-i="${i}" draggable="true" data-dnd="xi:${i}">
          ${p ? `<em class="tx-ov">${UI.ovrN(p, E.SLOT_POS[s])}</em>` : ''}<span class="tx-chip">${p ? face(p, 30) : '<span class="tx-plus">+</span>'}<span class="tx-fit" style="background:${fit >= 0.95 ? 'var(--win)' : fit >= 0.8 ? '#A6D66B' : fit >= 0.6 ? 'var(--warn)' : 'var(--loss)'}"></span></span>
          <span class="tx-nm">${p ? esc(Game.shortN(p.name)) : 'Boş'}${p && !Game.avail(p) ? ` <i class="tx-na">${p.ban ? 'Cezalı' : 'Sakat'}</i>` : ''}</span><span class="tx-rl">${esc(roles[i].n)}</span>${p ? `<span class="tx-st">${UI.starsH(stars[i])}</span>` : ''}</button>`; }).join('')}</div>
      <p class="mu xs tx-hint">Oyuncuları sahada ya da tabloda sürükleyip bırakarak yer değiştirebilirsin. Oyuncuya tıklayınca rol ve bireysel talimatlar açılır.</p>${UI.assistBox()}</div>`;
    const row = (p, i, kind) => {
      const isXI = kind === 'xi'; const s = isXI ? slots[i] : null; const code = s ? E.SLOT_POS[s] : null; const fit = p && code ? DB.posFit(p, code) : 1;
      const rs = isXI && p ? stars[i] : 0; const fa = p && p.st && p.st.apps ? (p.st.rsum / p.st.apps) : 0;
      return `<tr class="${kind}${isXI && sel === i ? ' sel' : ''}${p && !Game.avail(p) ? ' na' : ''}" draggable="${p ? 'true' : 'false'}" data-dnd="${isXI ? 'xi:' + i : 'p:' + (p ? p.id : '')}" ${isXI ? `data-act="slot" data-i="${i}"` : p ? `data-act="benchp" data-id="${p.id}"` : ''}>
        <td class="c-slot">${isXI ? `<span class="posb pos-${UI.posGrp(code)}">${UI.POS_TR[code]}</span>` : `<span class="tx-y">${kind === 'bn' ? 'Y' + (i + 1) : ''}</span>`}</td>
        <td class="c-role">${isXI ? `<span class="tx-role">${esc(roles[i].n)}</span>` : ''}</td>
        <td class="c-rs">${isXI && p ? UI.starsH(rs) : ''}</td>
        <td class="c-pl">${p ? `<span class="nmw">${face(p, 28)}<span><b class="ell">${esc(p.name)}</b>${S.captain === p.id ? '<span class="cpt">K</span>' : ''}${p.inj ? `<span class="tag inj">${p.inj}g</span>` : p.ban ? '<span class="tag ban">Cezalı</span>' : ''}</span></span>` : '<span class="mu">Boş</span>'}</td>
        <td class="c-pos">${p ? `<span class="tx-pos ${isXI && fit < 0.8 ? 'bad' : ''}">${UI.POS_TR[p.pos]}</span>` : ''}</td>
        <td class="c-cond">${p ? `<span class="tx-cb"><i style="width:${Math.round(p.cond)}%;background:${condCol(p.cond)}"></i></span>` : ''}</td>
        <td class="c-mor">${p ? `<i class="mood" style="background:${moodCol(p.morale)}" title="${moodTxt(p.morale)}"></i>` : ''}</td>
        <td class="c-n">${p && fa ? `<span class="tx-r ${fa >= 7.2 ? 'g' : fa < 6.5 ? 'b' : ''}">${fa.toFixed(2)}</span>` : '<span class="mu">–</span>'}</td>
        <td class="c-n">${p ? p.st.apps || '–' : ''}</td><td class="c-n">${p ? p.st.goals || '–' : ''}</td><td class="c-n">${p ? p.st.ast || '–' : ''}</td>
        <td class="c-alt">${isXI && alts[i] && alts[i][0] ? `<span class="tx-alts">${alts[i].slice(0, 2).map(([q, qs]) => `<button class="tx-alt ${qs > rs ? 'up' : ''}" data-act="altsw" data-i="${i}" data-id="${q.id}" title="${esc(q.name)} bu mevkiye geçsin (rol uyumu ${qs})">${face(q, 22)}<span><b class="ell">${esc(Game.shortN(q.name))}</b>${UI.starsH(qs)}</span></button>`).join('')}</span>` : ''}</td>
        <td class="c-ab">${p ? ovr(p, true) : ''}</td></tr>`; };
    const table = `<div class="card flat tx-tw"><table class="tx-t"><thead><tr><th>Mevki</th><th>Rol</th><th>Rol uyumu</th><th>Oyuncu</th><th>Doğal</th><th>Kondisyon</th><th>Moral</th><th>Ort.</th><th>Maç</th><th>Gol</th><th>Ast</th><th class="c-alt">Alternatifler</th><th>Yetenek / Potansiyel</th></tr></thead>
      <tbody>${xi.map((p, i) => row(p, i, 'xi')).join('')}<tr class="tx-sep"><td colspan="13">Yedekler <span class="mu">${bench.length}/9</span></td></tr>${bench.map((p, i) => row(p, i, 'bn')).join('')}${bench.length < 9 ? `<tr class="bn drop-end" data-dnd="bn:end"><td colspan="13" class="mu xs">Yedek eklemek için oyuncuyu buraya sürükle</td></tr>` : ''}
      <tr class="tx-sep"><td colspan="13">Kadro dışı <span class="mu">${out.length}</span></td></tr>${out.map(p => row(p, 0, 'out')).join('')}</tbody></table></div>`;
    h += `<div class="tx-xi">${pitch}${table}</div>`;
  } else if (cur === 'team') {
    const ph = UI.st.shapePh2 || 'pos';
    const list = TI.filter(it => { const v = tac[it.k]; return it.t ? !!v !== !!DEF[it.k] : v !== DEF[it.k]; });
    h += `<div class="tx-team"><div class="tx-side">
        <div class="seg tx-ph">${[['pos', 'Topa sahipken'], ['def', 'Top rakipteyken']].map(([k, n]) => `<button class="${ph === k ? 'on' : ''}" data-act="shapePh2" data-v="${k}">${n}</button>`).join('')}</div>
        <div class="tx-pitch sm ph-${ph}">${pitchSVG()}${ph === 'def' ? `<div class="tx-band" style="top:${[62, 48, 30][tac.engagement]}%"><span>Baskı çizgisi</span></div><div class="tx-band dl" style="top:${[80, 72, 62][tac.lineHeight]}%"><span>Savunma hattı</span></div>` : `<div class="tx-wid" style="left:${[16, 9, 4][tac.width]}%;right:${[16, 9, 4][tac.width]}%"></div>`}
          ${slots.map((s, i) => { const [x, y] = shapeXY(tac.formation, s, tac, ph); return `<span class="tx-dotp" style="left:${x}%;top:${y}%"><b>${esc(UI.POS_TR[E.SLOT_POS[s]])}</b><small>${xi[i] ? esc(Game.shortN(xi[i].name)) : ''}</small></span>`; }).join('')}</div>
        <div class="card tx-sum"><div class="row"><h3 class="grow" style="margin:0">Seçili talimatlar</h3><span class="mu xs">${cx} değişiklik</span></div>
          <div class="tx-style"><b>${sty}</b><span class="mu sm">${styD}</span></div>
          ${list.length ? list.map(it => `<div class="tx-li"><span>${it.n}</span><b>${valName(it, tac[it.k])}</b></div>`).join('') : '<p class="mu sm">Tüm talimatlar varsayılanda. Kartlardan değiştirebilirsin.</p>'}
          <div class="tx-li"><span>Yoğunluk</span>${seg(inten)}</div><div class="tx-li"><span>Karmaşıklık</span>${seg(cx * 7)}</div>
          <p class="mu xs" style="margin:10px 0 0">Talimat değiştirmek ilgili uyumu bir süre düşürür. Antrenmanla geri gelir.</p></div></div>
      <div class="tx-cards">${UI.tiGrid(tac, 'tiset')}</div></div>`;
  } else {
    if (cur === 'sp') h += spTab(tac, fam, xi); else h += UI.tacLegacy ? UI.tacLegacy(cur) : '';
  }
  UI.after = () => { bindDnd(); document.querySelectorAll('select[data-sp]').forEach(sel => sel.onchange = () => { UI.setTac(t => { t.sp[sel.dataset.sp] = sel.value ? +sel.value : null; }); }); };
  return h;
});
UI.act('shapePh', d => { UI.st.shapePh = d.v; UI.render(); });
UI.act('shapePh2', d => { UI.st.shapePh2 = d.v; UI.render(); });


// ---------- duran toplar ----------
const SPI = [
  { g: 'att', k: 'cornerTarget', n: 'Korner hedefi', o: [['mixed', 'Karışık'], ['near', 'Ön direk'], ['far', 'Arka direk'], ['spot', 'Penaltı noktası'], ['short', 'Kısa'], ['edge', 'Ceza yayı']], d: 'Kornerin gönderileceği bölge. Hava topu güçlü oyuncun varsa arka direk iyi çalışır.' },
  { g: 'att', k: 'cornerType', n: 'Vuruş tipi', o: [['in', 'İçe dönük'], ['out', 'Dışa dönük'], ['driven', 'Sert']], d: 'İçe dönük top kaleye doğru kıvrılır, dışa dönük koşu yapan oyuncuya gider.' },
  { g: 'att', k: 'stayBack', n: 'Geride kalan', o: [[1, '1'], [2, '2'], [3, '3'], [4, '4']], d: 'Kontra riskine karşı geride bekleyen oyuncu sayısı.' },
  { g: 'att', k: 'screenGK', n: 'Kaleciyi perdele', t: 1, d: 'Bir oyuncu kalecinin önünü kapatır.' },
  { g: 'att', k: 'edge', n: 'Ceza yayında bekle', t: 1, d: 'Seken topa vurmak için bir oyuncu yayda kalır.' },
  { g: 'att', k: 'fkPref', n: 'Yakın frikik', o: [['mixed', 'Karışık'], ['shoot', 'Direkt şut'], ['cross', 'Orta']], d: 'Kaleye yakın frikiklerde tercih.' },
  { g: 'def', k: 'defMark', n: 'Markaj', o: [['zonal', 'Alan'], ['man', 'Adam adama'], ['mixed', 'Karışık']], d: 'Rakip kornerlerde savunma düzeni.' },
  { g: 'def', k: 'posts', n: 'Direklere adam', o: [[0, 'Yok'], [1, 'Bir'], [2, 'İki']], d: 'Direk dibinde bekleyen oyuncu sayısı.' },
  { g: 'def', k: 'upfield', n: 'Kontra için önde', o: [[0, 'Kimse'], [1, '1 oyuncu'], [2, '2 oyuncu']], d: 'Top kazanılınca çıkış için önde kalan oyuncular.' }
];
const SPDEF = DEF.sp;
function spCard(it, sp) {
  const v = sp[it.k]; const ch = it.t ? !!v !== !!SPDEF[it.k] : v !== SPDEF[it.k];
  return `<div class="ti sp${!it.t && it.o.length > 3 ? ' w2' : ''}${ch ? ' ch' : ''}" title="${esc(it.d)}"><div class="ti-h"><span>${it.n}</span>${ch ? '<i class="ti-dot"></i>' : ''}</div><div class="mu xs ti-d2">${esc(it.d)}</div>
    ${it.t ? `<button class="ti-tog ${v ? 'on' : ''}" data-act="sptog" data-k="${it.k}">${v ? 'Açık' : 'Kapalı'}</button>`
      : `<div class="ti-o">${it.o.map(([ov, on]) => `<button class="${v === ov ? 'on' : ''}" data-act="spopt" data-k="${it.k}" data-v="${ov}">${on}</button>`).join('')}</div>`}</div>`;
}
function cornerSVG(sp) {
  // hücum yarı sahası, kale üstte. genişlik 68, derinlik 44
  const Z = { near: [27, 7], far: [42, 8], spot: [34, 12], edge: [34, 21.5], short: [58, 3] };
  const tg = sp.cornerTarget === 'mixed' ? null : sp.cornerTarget; const [tx, ty] = tg ? Z[tg] : [34, 10];
  const bend = sp.cornerType === 'in' ? -7 : sp.cornerType === 'out' ? 7 : 0;
  const mx = (66 + tx) / 2, my = (1.5 + ty) / 2 + bend * 0.3;
  const zones = Object.entries(Z).map(([k, [x, y]]) => `<circle cx="${x}" cy="${y}" r="${k === 'short' ? 3 : 3.6}" class="cz ${tg === k || (!tg && k !== 'short') ? 'on' : ''}"/>`).join('');
  const att = [[30, 9], [38, 10], [33, 14.5], [44, 12]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" class="cp a"/>`).join('');
  const back = Array.from({ length: sp.stayBack || 2 }, (_, i) => `<circle cx="${22 + i * (24 / Math.max(1, (sp.stayBack || 2) - 1 || 1))}" cy="40" r="1.4" class="cp a"/>`).join('');
  return `<svg viewBox="0 0 68 44" class="sp-svg" aria-label="Korner planı"><rect x="0.5" y="0.5" width="67" height="43" class="sp-f"/><rect x="13.8" y="0.5" width="40.4" height="16.5" class="sp-l"/><rect x="24.8" y="0.5" width="18.4" height="5.5" class="sp-l"/><rect x="30.3" y="-1.5" width="7.4" height="2" class="sp-g"/><path d="M27 17 A7.3 6 0 0 0 41 17" class="sp-l"/><circle cx="34" cy="11.5" r=".5" fill="rgba(255,255,255,.5)"/><line x1="0.5" y1="43.5" x2="67.5" y2="43.5" class="sp-l"/>
    ${zones}${att}${sp.screenGK ? '<circle cx="34" cy="3" r="1.4" class="cp a"/><circle cx="34" cy="1.4" r="1.4" class="cp k"/>' : '<circle cx="34" cy="1.4" r="1.4" class="cp k"/>'}${sp.edge ? '<circle cx="31" cy="21" r="1.4" class="cp a"/>' : ''}${back}
    <path d="M66 1.5 Q${mx + bend} ${my} ${tx} ${ty}" class="sp-ball" marker-end="url(#tiA)"/><circle cx="66.5" cy="1.5" r="1.6" class="cp t"/></svg>`;
}
function spTab(tac, fam, xi) {
  const sp = tac.sp; const pl = xi.filter(Boolean);
  const tk = (k, n, at) => { const best = pl.slice().sort((a, b) => b.a[at] - a.a[at]).slice(0, 4); const curP = sp[k] ? Game.P(sp[k]) : null;
    return `<div class="sp-tk"><div class="sp-tkh"><b>${n}</b><span class="mu xs">${curP ? esc(curP.name) + ' · ' + curP.a[at] : 'Otomatik: en iyi ' + (best[0] ? esc(Game.shortN(best[0].name)) : '–')}</span></div>
      <div class="sp-tko"><button class="${!sp[k] ? 'on' : ''}" data-act="sptk" data-k="${k}" data-v="">Otomatik</button>${best.map(p => `<button class="${sp[k] === p.id ? 'on' : ''}" data-act="sptk" data-k="${k}" data-v="${p.id}">${face(p, 20)}<span>${esc(Game.shortN(p.name))}</span><i>${p.a[at]}</i></button>`).join('')}</div></div>`; };
  const rsp = Game.spResp ? Game.spResp() : 'me'; const rs = rsp !== 'me' ? (Game.S.staff || {})[rsp] : null;
  return `${rsp !== 'me' ? `<div class="card rs-ban"><span class="grow">Duran topları <b>${rs ? esc(rs.name) : 'ekibin'}</b> (${rsp === 'sp' ? 'duran top antrenörü' : 'yardımcı antrenör'}) yönetiyor. Bir ayarı değiştirirsen sorumluluk sana geçer.</span><button class="btn sm" data-act="resp" data-k="sp" data-v="me">Devral</button></div>` : ''}<div class="sp-wrap"><div class="sp-side"><div class="card"><h3 style="margin:0 0 8px">Korner planı</h3>${cornerSVG(sp)}
      <div class="sp-lg"><span><i class="cp-i a"></i>Hücumcu</span><span><i class="cp-i k"></i>Rakip kaleci</span><span><i class="cp-i z"></i>Hedef bölge</span></div></div>
      <div class="card"><div class="row"><h3 class="grow" style="margin:0">Duran top uyumu</h3><b class="num">%${Math.round(fam.sp * 100)}</b></div><div style="margin-top:8px">${UI.bar(fam.sp * 100, 'var(--gold)')}</div><p class="mu xs" style="margin:8px 0 0">Rutinler antrenmanda oturur. Değiştirdikçe uyum düşer, duran top antrenmanı geri getirir.</p></div></div>
    <div><div class="ti-sec"><h3>Hücumda</h3><div class="ti-grid">${SPI.filter(i => i.g === 'att').map(i => spCard(i, sp)).join('')}</div></div>
      <div class="ti-sec"><h3>Duran top kullanıcıları</h3><div class="sp-tks">${tk('cornerTakerL', 'Sol korner', 'cor')}${tk('cornerTakerR', 'Sağ korner', 'cor')}${tk('fkTaker', 'Frikik', 'fk')}${tk('penTaker', 'Penaltı', 'pen')}</div></div>
      <div class="ti-sec"><h3>Savunmada</h3><div class="ti-grid">${SPI.filter(i => i.g === 'def').map(i => spCard(i, sp)).join('')}</div></div></div></div>`;
}
UI.act('sptk', d => UI.setTac(t => { t.sp[d.k] = d.v ? +d.v : null; }));

// ---------- sürükle-bırak ----------
UI.act('altsw', d => place('p:' + d.id, 'xi:' + d.i));
function place(src, dst) {
  const S = Game.S; const lu = Game.myXI().map(p => p && p.id); let bn = Game.myBench().map(p => p.id);
  const pidOf = k => k.startsWith('xi:') ? lu[+k.slice(3)] : +k.slice(2);
  const sp = pidOf(src); if (!sp && !src.startsWith('xi:')) return;
  if (dst.startsWith('xi:')) {
    const j = +dst.slice(3);
    if (src.startsWith('xi:')) { const i = +src.slice(3); [lu[i], lu[j]] = [lu[j], lu[i]]; }
    else { const old = lu[j]; const bi = bn.indexOf(sp); lu[j] = sp; if (bi >= 0) { if (old) bn[bi] = old; else bn.splice(bi, 1); } }
  } else if (dst === 'bn:end' || dst.startsWith('p:')) {
    const dp = dst === 'bn:end' ? null : +dst.slice(2); const dIn = dp && bn.includes(dp);
    if (src.startsWith('xi:')) { const i = +src.slice(3); if (dp) { lu[i] = dp; const bi = bn.indexOf(dp); if (bi >= 0) bn[bi] = sp; else bn.unshift(sp); } else { lu[i] = null; bn.push(sp); } }
    else if (dst === 'bn:end' || dIn) { if (!bn.includes(sp)) { if (dIn) bn.splice(bn.indexOf(dp), 0, sp); else bn.push(sp); } }
    else if (bn.includes(sp)) bn = bn.filter(x => x !== sp);
  }
  S.lineup = lu; S.bench = bn.filter(Boolean).slice(0, 9); UI.render();
}
function bindDnd() {
  let src = null;
  document.querySelectorAll('[data-dnd]').forEach(el => {
    el.addEventListener('dragstart', e => { src = el.dataset.dnd; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', src); } catch (er) {} el.classList.add('drag'); });
    el.addEventListener('dragend', () => { el.classList.remove('drag'); document.querySelectorAll('.dov').forEach(x => x.classList.remove('dov')); });
    el.addEventListener('dragover', e => { if (!src || src === el.dataset.dnd) return; e.preventDefault(); el.classList.add('dov'); });
    el.addEventListener('dragleave', () => el.classList.remove('dov'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('dov'); if (src && src !== el.dataset.dnd) place(src, el.dataset.dnd); src = null; });
  });
}
})();

// ---------- maç içi taktik penceresi ----------
(function () {
const UI = window.UI, E = window.Engine, Game = window.Game; const { esc } = UI;
const SHOUTS = [
  { k: 'hold', n: 'Skoru koru', d: 'Geri çekil, tempoyu düşür, zaman geçir.', v: { mentality: 1, lineHeight: 0, engagement: 0, tempo: 0, timeWasting: 2, counter: true } },
  { k: 'chase', n: 'Gol ara', d: 'Herkes ileri, yüksek tempo, bol orta.', v: { mentality: 4, tempo: 2, crossFreq: 2, lineHeight: 2, timeWasting: 0, approach: 'workBox' } },
  { k: 'press', n: 'Önde bas', d: 'Rakibi kendi yarısında boğ.', v: { pressing: 2, engagement: 2, lineHeight: 2, counterPress: true, regroup: false } },
  { k: 'keep', n: 'Topu tut', d: 'Kısa pas, sabırlı oyun, ritmi sen belirle.', v: { passing: 0, tempo: 0, mentality: 2, approach: 'workBox' } },
  { k: 'ctr', n: 'Kontraya geç', d: 'Derinde bekle, kazanınca direkt çık.', v: { counter: true, lineHeight: 0, engagement: 0, passing: 2, tempo: 2 } },
  { k: 'calm', n: 'Dengeye dön', d: 'Talimatları dengeli konuma getir.', v: { mentality: 2, tempo: 1, passing: 1, pressing: 1, engagement: 1, lineHeight: 1, timeWasting: 0, counter: false, counterPress: false } }
];
const MN = ['Çok defansif', 'Defansif', 'Dengeli', 'Hücum', 'Çok hücum'];
function analyst(m, side, x) {
  const me = m.teams[side], op = m.teams[1 - side]; const a = me.st, b = op.st; const tp = a.poss + b.poss || 1; const poss = a.poss / tp * 100;
  const min = m.minNum ? m.minNum() : 45; const diff = a.goals - b.goals; const out = [];
  const tired = me.on.filter(p => !p.out && p.slot !== 'GK' && p.cond < 62);
  if (tired.length) out.push(['warn', `${tired.slice(0, 3).map(p => esc(p.sn)).join(', ')} yorgun (${tired.map(p => '%' + Math.round(p.cond)).slice(0, 3).join(', ')}). Değişiklik ya da pres azaltmak düşünülebilir.`]);
  if (b.xg - a.xg > 0.7) out.push(['bad', `Rakip daha net pozisyon buluyor (xG ${b.xg.toFixed(2)} - ${a.xg.toFixed(2)}). Savunma hattını geri çekmek ya da baskı çizgisini düşürmek riski azaltır.`]);
  if (poss < 40 && me.tactic.passing === 0) out.push(['warn', `Kısa pas oynuyoruz ama top rakipte (%${Math.round(poss)}). Daha direkt oyun ya da kontra denenebilir.`]);
  if (op.tactic.lineHeight === 2 || op.tactic.engagement === 2) out.push(['tip', 'Rakip önde basıyor ve hattı yüksek. Arkaya direkt toplar ve kontra etkili olabilir.']);
  if (op.tactic.mentality >= 3 && diff >= 0) out.push(['tip', 'Rakip hücuma kalktı, arkada boşluk bırakıyor. Kontra ataklarla cezalandırabiliriz.']);
  if (diff < 0 && min >= 65) out.push(['bad', `${min}. dakikadayız ve gerideyiz. "Gol ara" talimatı ya da hücumcu değişikliği zamanı.`]);
  if (diff > 0 && min >= 75) out.push(['tip', `Öndeyiz, ${90 - min} dakika kaldı. "Skoru koru" ile tempoyu düşürebilirsin.`]);
  if (a.shots >= 6 && a.sot <= 1) out.push(['warn', `${a.shots} şutun sadece ${a.sot} tanesi isabetli. "İçeri işle" son bölge talimatı daha net pozisyon getirir.`]);
  if (!out.length) out.push(['ok', 'Oyun planına uygun gidiyor. Şimdilik büyük bir değişiklik gerekmiyor.']);
  return out.slice(0, 4);
}
UI.matchTac = function (x, m, side, done) {
  const t = m.teams[side], op = m.teams[1 - side]; UI.st.mtab = UI.st.mtab || 'ins';
  const set = obj => { m.setTactic(side, obj); const bd = document.querySelector('#sheet .mt-body'), y = bd ? bd.scrollTop : 0; draw(); const nb = document.querySelector('#sheet .mt-body'); if (nb) nb.scrollTop = y; };
  const draw = () => {
    const tac = t.tactic; const a = t.st, b = op.st; const tp = a.poss + b.poss || 1; const tab = UI.st.mtab;
    const head = `<div class="mt-hd"><div><h2>Maç içi taktik</h2><div class="mu sm">${m.minute()}. dakika · Değişiklikler anında sahaya yansır</div></div>
      <div class="mt-score"><span>${esc(m.teams[0].name || '')}</span><b>${m.teams[0].st.goals} - ${m.teams[1].st.goals}</b><span>${esc(m.teams[1].name || '')}</span></div></div>
      <div class="mt-kpis"><div><small>Topa sahip olma</small><b>%${Math.round(a.poss / tp * 100)}</b></div><div><small>Şut (isabet)</small><b>${a.shots} (${a.sot}) · ${b.shots} (${b.sot})</b></div><div><small>xG</small><b>${a.xg.toFixed(2)} · ${b.xg.toFixed(2)}</b></div>
        <div><small>Bizim plan</small><b>${tac.formation} · ${MN[tac.mentality]}</b></div><div class="op"><small>Rakip plan</small><b>${op.tactic.formation} · ${MN[op.tactic.mentality]}</b></div></div>
      <div class="tabs mt-tabs">${[['ins', 'Talimatlar'], ['roles', 'Roller ve oyuncular'], ['form', 'Diziliş'], ['an', 'Analiz']].map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-mt="${k}">${n}</button>`).join('')}</div>`;
    let body = '';
    if (tab === 'ins') body = `<div class="mt-sh"><h3>Hızlı talimatlar</h3><div class="mt-shg">${SHOUTS.map(s => { const on = Object.keys(s.v).every(k => (tac[k] == null ? false : tac[k]) === s.v[k] || (s.v[k] === false && !tac[k])); return `<button class="${on ? 'on' : ''}" data-sh="${s.k}"><b>${on ? '✓ ' : ''}${s.n}</b><span>${s.d}</span></button>`; }).join('')}</div></div>${UI.tiGrid(tac, 'mtac')}`;
    else if (tab === 'roles') {
      const slots = E.FORMATIONS[tac.formation];
      body = `<div class="mt-roles">${t.on.map((p, i) => { if (p.out) return ''; const s = p.slot; const g = E.slotGroup(s); const code = E.SLOT_POS[s]; const sl = tac.slots[i] || {}; const rid = sl.role || E.DEFAULT_ROLE[g];
        const full = Game.P(p.id); const st = full ? Game.roleStars(full, rid, code) : 0;
        return `<div class="mt-r"><div class="mt-rp"><span class="posb pos-${UI.posGrp(code)}">${UI.POS_TR[code]}</span>${full ? UI.face(full, 30) : ''}<div class="grow" style="min-width:0"><b class="ell">${esc(p.sn)}</b><div class="mt-rm"><span class="tx-cb"><i style="width:${Math.round(p.cond)}%;background:${UI.condCol(p.cond)}"></i></span><span class="xs mu">%${Math.round(p.cond)}</span>${p.yc ? '<span class="mt-yc"></span>' : ''}${st ? UI.starsH(st) : ''}</div></div></div>
          <div class="mt-ro">${E.ROLES[g].map(r => `<button class="${rid === r.id ? 'on' : ''}" data-ri="${i}" data-r="${r.id}" title="${esc(r.d)}">${esc(r.n)}</button>`).join('')}</div></div>`; }).join('')}</div>
        <p class="mu xs">Yıldızlar oyuncunun seçili role uygunluğunu gösterir. Oyuncu değiştirmek için maç ekranındaki değişiklik düğmesini kullan.</p>`;
    } else if (tab === 'form') {
      body = `<div class="formgrid">${Object.keys(E.FORMATIONS).map(f => `<button class="fcard ${tac.formation === f ? 'on' : ''}" data-f="${f}">${UI.formSvg(f)}<b>${f}</b><span>%${Math.round(((Game.S.fam && Game.S.fam.form[f]) || 0.35) * 100)} uyum</span></button>`).join('')}</div><p class="mu xs">Maç ortasında diziliş değiştirmek uyumu bir süre düşürür.</p>`;
    } else {
      const an = analyst(m, side, x);
      body = `<div class="mt-an">${an.map(([k, s]) => `<div class="mt-a ${k}"><i></i><span>${s}</span></div>`).join('')}</div>
        <div class="mt-cmp">${[['Topa sahip olma', Math.round(a.poss / tp * 100), Math.round(b.poss / tp * 100), '%'], ['Şut', a.shots, b.shots], ['İsabetli şut', a.sot, b.sot], ['xG', +a.xg.toFixed(2), +b.xg.toFixed(2)], ['Büyük fırsat', a.bigCh, b.bigCh], ['Pas isabeti', a.pass ? Math.round(a.passC / a.pass * 100) : 0, b.pass ? Math.round(b.passC / b.pass * 100) : 0, '%'], ['Top kapma', a.tackles + a.inter, b.tackles + b.inter], ['Korner', a.corners, b.corners], ['Faul', a.fouls, b.fouls]]
          .map(([n, u, v, s]) => { const tt = (+u) + (+v) || 1; return `<div class="mt-cr"><b>${u}${s || ''}</b><div><small>${n}</small><span class="mt-cb"><i style="width:${u / tt * 100}%"></i><i class="o" style="width:${v / tt * 100}%"></i></span></div><b>${v}${s || ''}</b></div>`; }).join('')}</div>`;
    }
    const pn = UI.sheet(UI.tiDefs + `<div class="mt">${head}<div class="mt-body">${body}</div><div class="mt-ft"><button class="btn pri" data-x="close">Maça dön</button></div></div>`);
    pn.classList.add('wide');
    pn.querySelectorAll('[data-mt]').forEach(bb => bb.onclick = () => { UI.st.mtab = bb.dataset.mt; draw(); });
    pn.querySelectorAll('[data-act=mtac]').forEach(bb => bb.onclick = () => { const d = bb.dataset; if (d.t) { const o = { [d.k]: !tac[d.k] }; if (d.k === 'regroup' && o.regroup) o.counterPress = false; if (d.k === 'counterPress' && o.counterPress) o.regroup = false; set(o); } else set({ [d.k]: /^-?\d+$/.test(d.v) ? +d.v : d.v }); });
    pn.querySelectorAll('[data-sh]').forEach(bb => bb.onclick = () => { const s = SHOUTS.find(q => q.k === bb.dataset.sh); set(Object.assign({}, s.v)); UI.toast(`"${s.n}" talimatı verildi.`); });
    pn.querySelectorAll('[data-ri]').forEach(bb => bb.onclick = () => { const i = +bb.dataset.ri; const slots = tac.slots.slice(); slots[i] = Object.assign({ ins: {} }, slots[i], { role: bb.dataset.r }); set({ slots }); });
    pn.querySelectorAll('[data-f]').forEach(bb => bb.onclick = () => set({ formation: bb.dataset.f, slots: [] }));
    pn.querySelector('[data-x=close]').onclick = () => { UI.closeSheet(); done && done(); };
  };
  draw();
};
// yardımcının kadro önerisi: kadroyu kendisi değiştirmez, öneri sunar
UI.assistBox = function () {
  const { esc, ic } = UI;
  const a = Game.assistXI(); if (!a.ch.length && !a.bad.length) return '';
  const lines = a.ch.slice(0, 6).map(c => `<li>${c.out ? `<b>${esc(Game.shortN(c.out.name))}</b>${!Game.avail(c.out) ? ` <span class="tag inj">${c.out.ban ? 'Cezalı' : 'Sakat'}</span>` : ''}` : 'Boş mevki'} yerine <b>${esc(Game.shortN(c.in.name))}</b></li>`).join('');
  return `<div class="as-box"><div class="as-h">${ic('chat')}<b>Yardımcının önerisi</b></div>
    ${a.bad.length ? `<p class="sm">${a.bad.map(p => esc(Game.shortN(p.name))).join(', ')} ${a.bad.length > 1 ? 'şu an hazır değil' : 'şu an hazır değil'}. ${a.bad.some(p => p.ban) ? 'Cezalı oyuncu maçta oynayamaz, maç günü yerine yedeklerden biri girer. ' : ''}${a.bad.some(p => p.inj) ? 'Sakat oynatırsan kondisyonu düşük başlar.' : ''}</p>` : ''}
    ${lines ? `<ul class="as-l">${lines}</ul>` : ''}<div class="row" style="gap:8px"><button class="btn sm pri" data-act="autoxi">Öneriyi uygula</button></div></div>`;
};

})();

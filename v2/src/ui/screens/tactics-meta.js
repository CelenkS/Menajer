// Tactics metadata for the UI: team, player and opposition instructions with plain-Turkish benefit and cost.
// Source of truth is the engine's metadata table (T2, src/match/tactics.js) when it is exported; the local table below
// only fills in what the engine does not describe yet, so new engine options appear in the UI without UI changes.
import * as ENG from '../../match/tactics.js';
import * as SP from '../../match/setpieces.js';
import { sel } from '../port.js';
import { tl } from '../../i18n/i18n.js';

/** @typedef {{v:any, l:string, plus?:string|null, minus?:string|null}} MetaVal */
/** @typedef {{id:string, label:string, hint?:string, group:'poss'|'trans'|'def', kind:'seg'|'toggle', values:MetaVal[], roles?:string[]|null, src:'engine'|'ui'}} MetaItem */

/** Phases shown as tabs. */
export const PHASES = { poss: 'Top bizdeyken', trans: 'Geçişler', def: 'Top rakipteyken' };

const V = (v, l, plus = null, minus = null) => ({ v, l, plus, minus });
const yesNo = (plus, minus, offPlus = null, offMinus = null) => [V(false, 'Kapalı', offPlus, offMinus), V(true, 'Açık', plus, minus)];
/** Local descriptions (fallback). Ids are the engine's tactic keys. */
const LOCAL = [
  // in possession
  { id: 'mentality', group: 'poss', label: 'Mentalite', hint: 'Risk alma isteği', values: [
    V(1, 'Çok savunma', 'Arkada her zaman kalabalık, kontra yemek zor', 'Ön tarafta yalnız kalırsın, gol şansı az'),
    V(2, 'Temkinli', 'Top kaybında takım dengede kalır', 'Hücumda daha az oyuncu, rakip baskı kurar'), V(3, 'Dengeli'),
    V(4, 'Hücum', 'Ceza sahasına daha çok oyuncu girer', 'Top kaybında arkada daha az oyuncu kalır'),
    V(5, 'Tam hücum', 'Rakibi kendi yarı sahasına hapsedersin', 'Kontra atakta savunma çok açık kalır')] },
  { id: 'direct', group: 'poss', label: 'Pas yapısı', hint: 'Topun ilerleme biçimi', values: [
    V(1, 'Kısa', 'Topa sahip olma ve uyum artar', 'Rakip yüksek pres yaparsa kendi yarı sahanda hata riski'), V(2, 'Karışık'),
    V(3, 'Direkt', 'Top hızla rakip kaleye gider, pres atlanır', 'Pas isabeti düşer, top daha sık el değiştirir')] },
  { id: 'tempo', group: 'poss', label: 'Tempo', hint: 'Hücumun hızı', values: [
    V(1, 'Sakin', 'Daha az top kaybı, maçı kontrol edersin', 'Rakip savunmasını kurmaya zaman bulur'), V(2, 'Normal'),
    V(3, 'Hızlı', 'Rakip yerleşmeden atak bitirilir', 'Pas hataları artar, oyuncular daha çok yorulur')] },
  { id: 'width', group: 'poss', label: 'Hücum genişliği', hint: 'Top bizdeyken takımın yayılması', values: [
    V(1, 'Dar', 'Merkezde kısa pas üçgenleri', 'Kanatlar boş, rakip ortayı kapatır'), V(2, 'Normal'),
    V(3, 'Geniş', 'Rakip savunma açılır, kanatlarda bire bir', 'Hatlar arası mesafe uzar, ortadan kontra riski')] },
  { id: 'focus', group: 'poss', label: 'Hücum yönü', hint: 'Atakların ağırlıklı geliştiği taraf', values: [
    V('mixed', 'Karışık'), V('left', 'Sol', 'Sol kanattaki oyuncularının gücünü kullanırsın', 'Rakip tek tarafa yığılırsa atak tıkanır'),
    V('centre', tl('Merkez', 'Centre'), 'Kısa yoldan kaleye gidilir', 'Rakip merkezi kapatırsa top kaybı artar'), V('right', 'Sağ', 'Sağ kanattaki oyuncularının gücünü kullanırsın', 'Rakip tek tarafa yığılırsa atak tıkanır')] },
  { id: 'cross', group: 'poss', label: 'Orta', hint: 'Kanattan ceza sahasına orta sıklığı', values: [
    V(0, 'Az', 'Atak sabırla içeriden geliştirilir', 'Kafa topu iyi forvetlerin silahı boşa gider'), V(1, 'Normal'),
    V(2, 'Sık', 'Hava toplarında güçlüysen gol yolu', 'Ortaların çoğu rakipte kalır')] },
  { id: 'crossType', group: 'poss', label: 'Orta tipi', hint: 'Forvetlerine göre seç', values: [
    V('mixed', 'Karışık'), V('low', 'Yerden', 'Kısa ve hızlı forvetler için isabetli', 'Kalabalık ceza sahasında kesilir'),
    V('high', 'Havadan', 'Uzun ve güçlü forvetler için gol yolu', 'Kafa topu kötü forvetle boşa gider')] },
  { id: 'shoot', group: 'poss', label: 'Şut', hint: 'Pozisyon mu aranır, uzaktan mı denenir', values: [
    V(0, 'Ceza sahasına gir', 'Daha net pozisyonlar', 'Kapalı savunmaya karşı şut sayısı az'), V(1, 'Normal'),
    V(2, 'Gördüğün yerden', 'Kapalı savunmayı uzaktan zorlarsın', 'Topu boşa harcarsın, isabet düşer')] },
  { id: 'dribble', group: 'poss', label: 'Çalım', hint: 'Bire birde topla gitme isteği', values: [
    V(0, 'Az', 'Top kaybı az', 'Yaratıcılık azalır'), V(1, 'Normal'), V(2, 'Çok', 'Bire birde üstünlük, faul kazanırsın', 'Top kayıpları ve kontra riski')] },
  { id: 'playOut', group: 'poss', label: 'Kaleden kısa oyun kurma', hint: 'Kaleci topu stoperlere verir', kind: 'toggle', values: yesNo('Topa sahip olma artar', 'Baskı altında kendi ceza sahanda hata riski', 'Top hızla ileri taşınır', 'Uzun toplar sık rakipte kalır') },
  // transition
  { id: 'counter', group: 'trans', label: 'Top kazanınca', hint: 'Topu kazandıktan sonraki ilk saniyeler', kind: 'seg', values: [
    V(false, 'Yerleş', 'Top kontrolü korunur, takım düzenini bulur', 'Rakip savunmasını kurmaya zaman bulur'),
    V(true, 'Hızlı hücum', 'Rakip dağınıkken gol şansı', 'Top çabuk geri verilebilir')] },
  { id: 'cpress', group: 'trans', label: 'Top kaybedince', hint: 'Topu kaybettikten sonraki ilk saniyeler', kind: 'seg', values: [
    V(false, 'Geri çekil', 'Savunma bloğu çabuk kurulur', 'Rakip rahat çıkar, topu geri almak uzun sürer'),
    V(true, 'Hemen baskı', 'Top rakip yarı sahada geri kazanılır', 'Pres kırılırsa geride az oyuncu kalır')] },
  { id: 'waste', group: 'trans', label: 'Zaman geçirme', hint: 'Önde olunca oyunu yavaşlatma', values: [
    V(0, 'Yok'), V(1, 'Biraz', 'Skor korunur, rakip sinirlenir', 'Hakem sarı kartla cezalandırabilir'), V(2, 'Çok', 'Son dakikalar daha kısa geçer', 'Kart riski ve kendi hücumun durur')] },
  // out of possession
  { id: 'press', group: 'def', label: 'Pres yoğunluğu', hint: 'Topu kaybedince ne kadar sert baskı yapılır', values: [
    V(1, 'Düşük', 'Oyuncular yorulmaz, faul az', 'Rakip rahat pas yapar, oyunu kurar'), V(2, 'Orta'),
    V(3, 'Yüksek', 'Rakip yarı sahada daha çok top kazanılır', 'Kondisyon hızlı düşer, 70. dakikadan sonra boşluk verir')] },
  { id: 'engage', group: 'def', label: 'Karşılama çizgisi', hint: 'Baskının sahanın neresinde başladığı', values: [
    V(1, 'Kendi yarı saha', 'Kompakt blok, arkaya alan yok', 'Rakibe toprak verirsin, gol uzaktan gelir'), V(2, 'Orta saha'),
    V(3, 'Rakip yarı saha', 'Rakip kalecisi ve stoperleri baskı altında', 'Pres kırılırsa orta saha boş kalır')] },
  { id: 'line', group: 'def', label: 'Savunma çizgisi', hint: 'Dörtlünün sahadaki yüksekliği', values: [
    V(1, 'Derin', 'Arkaya atılan toplar tehlikesiz', 'Takım uzar, rakip orta sahada rahatlar'), V(2, 'Normal'),
    V(3, 'Yüksek', 'Takım kısa kalır, ikinci toplar bizde', 'Hızlı forvetlere arkada alan kalır')] },
  { id: 'dwidth', group: 'def', label: 'Savunma genişliği', hint: 'Top rakipteyken ne kadar kompakt kalınır', values: [
    V(1, 'Dar', 'Ceza sahası önü kapalı', 'Kanatlardan orta yemeye açıksın'), V(2, 'Normal'), V(3, 'Geniş', 'Kanatlar kontrol altında', 'Merkezde ara pas boşlukları oluşur')] },
  { id: 'tackle', group: 'def', label: 'Müdahale', hint: 'Topa girme sertliği', values: [
    V(1, 'Ayakta kal', 'Az faul, az kart', 'Top kazanma oranı düşer'), V(2, 'Normal'), V(3, 'Sert gir', 'Daha çok top kazanılır', 'Faul, kart ve penaltı riski artar')] },
  { id: 'marking', group: 'def', label: 'Markaj', hint: 'Alan savunması mı, adam adama mı', values: [
    V('zonal', 'Alan', 'Takım şeklini korur, boşluk az', 'Bölgeler arası koşulara geç kalınır'),
    V('man', 'Adam adama', 'Rakibin yıldızı nefes alamaz', 'Rakip oyuncunu peşinden sürükleyip alan açar')] },
  { id: 'trap', group: 'def', label: 'Ofsayt taktiği', hint: 'Savunma çizgisi birlikte öne çıkar', kind: 'toggle', values: yesNo('Forvetler sık ofsayta düşer', 'Bir oyuncu geç kalırsa kaleciyle karşı karşıya') },
];

const GROUP_ALIAS = (g) => { const x = String(g || '').toLowerCase(); return /trans|gec/.test(x) ? 'trans' : /out|def|sav|rakipte/.test(x) ? 'def' : 'poss'; };
const engineTable = () => {
  const t = sel.tacticMeta?.() || ENG.TACTIC_META || ENG.TEAM_INSTR_META || ENG.INSTR_META || ENG.TACTICS_META || ENG.META || null;
  if (!t) return [];
  const arr = Array.isArray(t) ? t : Object.entries(t).map(([id, x]) => ({ id, ...x }));
  return arr.filter((x) => (x.scope || x.kind || 'team') !== 'player' && (x.scope || 'team') !== 'opp');
};
/** Normalise one engine metadata entry. @returns {MetaItem|null} */
function fromEngine(x) {
  const id = x.id || x.k || x.key; if (!id) return null;
  const raw = x.values || x.vals || x.options || [];
  const values = raw.map((o, i) => {
    if (o && typeof o === 'object') return V(o.v ?? o.value ?? o.id ?? i, o.l || o.label || o.tr || o.name || String(o.v ?? i), o.benefit ?? o.plus ?? o.pro ?? null, o.cost ?? o.minus ?? o.con ?? null);
    return V(o, (x.labels && x.labels[i]) || String(o), x.benefits?.[i] ?? null, x.costs?.[i] ?? null);
  });
  if (!values.length) return null;
  const kind = x.type === 'bool' || x.kind === 'toggle' || values.every((v) => typeof v.v === 'boolean') ? 'toggle' : 'seg';
  return { id, label: x.label || x.tr || x.name || id, hint: x.hint || x.desc || x.d || '', group: GROUP_ALIAS(x.group || x.phase), kind, values, roles: x.roles || null, src: 'engine' };
}
/** All team instructions, engine first, local text filling gaps. @returns {MetaItem[]} */
export function teamMeta() {
  const out = new Map();
  for (const l of LOCAL) out.set(l.id, { kind: 'seg', roles: null, src: 'ui', ...l });
  for (const x of engineTable()) {
    const e = fromEngine(x); if (!e) continue;
    const l = out.get(e.id);
    if (l) e.values = e.values.map((v) => { const lv = l.values.find((y) => y.v === v.v); return { ...v, plus: v.plus ?? lv?.plus ?? null, minus: v.minus ?? lv?.minus ?? null, l: v.l === String(v.v) && lv ? lv.l : v.l }; });
    out.set(e.id, { ...(l || {}), ...e, hint: e.hint || l?.hint || '', kind: l?.kind === 'seg' && e.kind === 'toggle' ? 'seg' : e.kind });
  }
  return [...out.values()];
}

/** Player instructions (−1/0/+1 per key), with the role groups that may use them. */
const PI_LOCAL = [['shoot', 'Şut', 'Daha az şut', 'Daha çok şut'], ['dribble', 'Çalım', 'Daha az çalım', 'Daha çok çalım'], ['cross', 'Orta', 'Daha az orta', 'Daha çok orta'], ['risk', 'Pas riski', 'Güvenli pas', 'Riskli pas'],
  ['press', 'Pres', 'Daha az pres', 'Daha çok pres'], ['tackle', 'Müdahale', 'Temkinli müdahale', 'Sert müdahale'], ['forward', 'Hücuma katılma', 'Pozisyonunu koru', 'İleri çık'], ['wide', 'Konum', 'İçe kat et', 'Kenarda kal'],
  ['runs', 'Koşular', 'Koşu yok', 'Arkaya koşu'], ['tight', 'Markaj', null, 'Yakın markaj']];
const PI_PLUS = { shoot: ['Topu takım arkadaşına bırakır', 'Uzaktan şansını dener'], dribble: ['Top kaybı azalır', 'Bire bir üstünlük, faul kazanır'], cross: ['Atak içeriden gelişir', 'Ceza sahasına daha çok top gider'], risk: ['Top kaybı azalır', 'Kilit paslar artar'],
  press: ['Kondisyon korunur', 'Rakip topla rahat edemez'], tackle: ['Kart riski düşer', 'Daha çok top kazanır'], forward: ['Arkada denge korunur', 'Hücuma bir oyuncu daha'], wide: ['Merkezde sayı üstünlüğü', 'Saha genişler'], runs: ['Oyun kurulumuna yardım eder', 'Savunma arkası tehdit edilir'], tight: [null, 'Rakibi rahat bırakmaz'] };
const PI_MINUS = { shoot: ['Şut sayısı düşer', 'İsabet düşer, top boşa gider'], dribble: ['Yaratıcılık azalır', 'Top kayıpları artar'], cross: ['Kafa topu silahı kullanılmaz', 'Ortaların çoğu rakipte kalır'], risk: ['Atak yavaşlar', 'Top kayıpları artar'],
  press: ['Rakip rahat oyun kurar', 'Daha çabuk yorulur'], tackle: ['Top kazanma azalır', 'Faul ve kart riski'], forward: ['Hücumda bir kişi eksik', 'Arkasında boşluk kalır'], wide: ['Kanat boş kalır', 'Merkezde bir kişi eksik'], runs: ['Savunma arkası tehdit edilmez', 'Top ayağına daha az gelir'], tight: [null, 'Alan boş kalabilir'] };
export const PI_GROUPS = { GK: ['risk'], CB: ['risk', 'tackle', 'forward', 'tight'], FB: ['cross', 'risk', 'tackle', 'forward', 'wide', 'tight'], WB: ['cross', 'dribble', 'risk', 'press', 'forward', 'wide', 'runs'],
  DM: ['shoot', 'risk', 'press', 'tackle', 'forward', 'tight'], CM: ['shoot', 'dribble', 'risk', 'press', 'tackle', 'forward', 'runs'], WM: ['shoot', 'dribble', 'cross', 'risk', 'press', 'wide', 'runs'],
  W: ['shoot', 'dribble', 'cross', 'risk', 'press', 'wide', 'runs'], AM: ['shoot', 'dribble', 'risk', 'press', 'runs'], ST: ['shoot', 'dribble', 'risk', 'press', 'wide', 'runs'] };
/** Player instructions valid for a slot group + role. @returns {{id:string,label:string,values:MetaVal[]}[]} */
export function playerMeta(g, roleId) {
  const eng = (() => { const t = sel.playerInstrMeta?.() || ENG.PLAYER_INSTR_META || ENG.PI_META || null; if (!t) return null; return Array.isArray(t) ? t : Object.entries(t).map(([id, x]) => ({ id, ...x })); })();
  if (eng) {
    const ok = (x) => (!x.groups || x.groups.includes(g)) && (!x.roles || x.roles.includes(roleId) || x.roles.includes(g)) && (!x.notRoles || !x.notRoles.includes(roleId));
    const list = typeof ENG.piFor === 'function' && !sel.playerInstrMeta ? ENG.piFor(g, roleId) : eng.filter(ok);
    return list.map((x) => { const e = fromEngine(x); return e && { id: e.id, label: e.label, hint: x.hint || '', values: e.values }; }).filter(Boolean);
  }
  const keys = PI_GROUPS[g] || PI_GROUPS.CM;
  return PI_LOCAL.filter(([k]) => keys.includes(k)).map(([k, label, lo, hi]) => ({ id: k, label, values: [lo && V(-1, lo, PI_PLUS[k][0], PI_MINUS[k][0]), V(0, 'Rolüne göre'), V(1, hi, PI_PLUS[k][1], PI_MINUS[k][1])].filter(Boolean) }));
}

/** Opposition instructions per opponent player. */
export function oppMeta() {
  const t = ENG.OPP_INSTR_META || ENG.OI_META || null;
  if (t) return (Array.isArray(t) ? t : Object.entries(t).map(([id, x]) => ({ id, ...x }))).map(fromEngine).filter(Boolean);
  return [
    { id: 'tight', label: 'Markaj', values: [V(0, 'Normal'), V(1, 'Yakın markaj', 'Topu rahat alamaz', 'Markajcısı yerinden çıkar, alan açılır')] },
    { id: 'press', label: 'Baskı', values: [V(0, 'Normal'), V(1, 'Hemen bastır', 'Top ayağında oyalanamaz', 'Baskı kırılırsa arkası boş')] },
    { id: 'tackle', label: 'Müdahale', values: [V(-1, 'Temkinli', 'Faul ve kart riski düşük', 'Rahat çalım atar'), V(0, 'Normal'), V(1, 'Sert', 'Top kazanma artar, oyuncu yıpranır', 'Kart ve penaltı riski')] },
    { id: 'foot', label: 'Ayak', values: [V(0, 'Serbest'), V(1, 'Zayıf ayağına zorla', 'Şut ve orta kalitesi düşer', 'Markajcı biraz açıkta kalır')] },
  ];
}

/** Set-piece routines from the engine's own tables. */
export const ROUTINES = {
  corner: Object.entries(SP.CORNER_ROUTINES || {}).map(([v, r]) => ({ v, l: r.name })),
  fk: Object.entries(SP.FK_ROUTINES || {}).map(([v, l]) => ({ v, l })),
  throw: Object.entries(SP.THROW_ROUTINES || {}).map(([v, l]) => ({ v, l })),
};

/** Presets: a formation plus a team-instruction patch. */
export const PRESETS = [
  { id: 'gegen', n: 'Karşı pres', d: 'Top kaybında anında baskı, yüksek blok, hızlı ve dikine oyun', formation: '4-3-3', patch: { mentality: 4, press: 3, engage: 3, line: 3, cpress: true, counter: true, tempo: 3, direct: 2, width: 2, dwidth: 2, tackle: 2 } },
  { id: 'tiki', n: 'Tiki-taka', d: 'Kısa pas, sabırlı oyun kurma, topu kaybedince bastırma', formation: '4-3-3', patch: { mentality: 3, direct: 1, tempo: 1, width: 2, playOut: true, cpress: true, press: 3, engage: 2, line: 3, shoot: 0, dribble: 1, cross: 0 } },
  { id: 'kontra', n: 'Kontra', d: 'Derin blok, top kazanınca hızlı ve direkt geçiş', formation: '4-4-2', patch: { mentality: 2, line: 1, engage: 1, press: 1, counter: true, cpress: false, direct: 3, tempo: 3, width: 2, dwidth: 1 } },
  { id: 'kanat', n: 'Kanat oyunu', d: 'Geniş hücum, sık orta, kanatlarda bire bir', formation: '4-4-2', patch: { mentality: 3, width: 3, cross: 2, crossType: 'mixed', focus: 'mixed', dribble: 2, tempo: 2, direct: 2 } },
  { id: 'otobus', n: 'Otobüs', d: 'Ceza sahası önüne yığılan çok derin, dar bir blok', formation: '5-4-1', patch: { mentality: 1, line: 1, engage: 1, press: 1, dwidth: 1, width: 1, counter: true, tackle: 2, waste: 1, direct: 3 } },
  { id: 'direkt', n: 'Uzun top', d: 'Hızlı forvete ya da hedef santrforlara erken top', formation: '4-4-2', patch: { mentality: 3, direct: 3, tempo: 3, cross: 2, crossType: 'high', playOut: false, line: 2 } },
  { id: 'denge', n: 'Dengeli', d: 'Varsayılan ayarlar, her şey ortada', formation: '4-2-3-1', patch: { mentality: 3, press: 2, engage: 2, line: 2, direct: 2, tempo: 2, width: 2, dwidth: 2, tackle: 2, cross: 1, shoot: 1, dribble: 1, counter: false, cpress: false, playOut: false, trap: false, waste: 0, focus: 'mixed', crossType: 'mixed', marking: 'zonal' } },
];

/**
 * Playing styles: what the user picks first. Each brings its team instructions and the role plans (match/roles2 PRESETS ids)
 * that suit it, best first; the plan sets the formation and every role, the style's instructions go on top.
 */
export const STYLES = [
  { id: 'sahip', n: 'Topa sahip olma', d: 'Kısa pas, sabırlı kurulum, topu kaybedince hemen geri kazan', patch: PRESETS.find((x) => x.id === 'tiki').patch, plans: ['pozisyon', 'bekler-iceride', '3421-sahip', '4312-elmas', 'dengeli'] },
  { id: 'hizli', n: 'Hızlı kontra atak', d: 'Top kazanınca birkaç pasta kaleye; arkaya koşan forvet, hızlı kanatlar', patch: { mentality: 3, line: 2, engage: 2, press: 2, counter: true, cpress: false, direct: 3, tempo: 3, width: 3 }, plans: ['hizli-kontra', 'blok-kontra', '352-kontra', '4222-kontra', '343-hucum'] },
  { id: 'organize', n: 'Organize kontra atak', d: 'Derin ve kompakt blok, sabırla bekle, boşluğu bulunca çık', patch: PRESETS.find((x) => x.id === 'kontra').patch, plans: ['blok-kontra', 'uclu', '352-kontra', '532-blok', '4141-orta'] },
  { id: 'pres', n: 'Önde pres', d: 'Rakibi kendi yarısında boğ, topu kalesine yakın kazan', patch: PRESETS.find((x) => x.id === 'gegen').patch, plans: ['onde-pres', '343-hucum', '4312-elmas', 'pozisyon'] },
  { id: 'kanat', n: 'Kanat oyunu', d: 'Geniş hücum, bindiren bekler, ceza sahasına orta', patch: PRESETS.find((x) => x.id === 'kanat').patch, plans: ['kanat', 'uclu', '343-hucum', '352-kontra'] },
  { id: 'direkt', n: 'Direkt oyun', d: 'Hedef forvete erken top, ikinci toplara koşu', patch: PRESETS.find((x) => x.id === 'direkt').patch, plans: ['kanat', 'hizli-kontra', '352-kontra', '4222-kontra'] },
  { id: 'otobus', n: 'Derin savunma', d: 'Ceza sahası önünde beşli hat; sonucu koru', patch: PRESETS.find((x) => x.id === 'otobus').patch, plans: ['532-blok', 'uclu', 'blok-kontra', '4141-orta'] },
  { id: 'denge', n: 'Dengeli', d: 'Her şey ortada; rakibe göre ayarlamak için iyi bir başlangıç', patch: PRESETS.find((x) => x.id === 'denge').patch, plans: ['dengeli', '4141-orta', 'blok-kontra', '352-kontra', '4312-elmas'] },
];

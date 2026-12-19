// Separate in-possession ("Top bizde") and out-of-possession ("Top rakipte") roles for Menajer 26.
// Design: studio design note "ip-oop-roles" (§1–§5). Pure data and pure functions; no engine state.
// The engine keeps p.sd = OOP slot def (all old readers) and adds p.sdI = IP slot def.
import { FORMATIONS, KEY, ROLES, DEFAULT_ROLE, posFit, roleParams } from './roles1.js';

/** @typedef {{slot:string,d:number,l:number,g:string}} SlotDef */
const S = (slot, d, l, g) => ({ slot, d, l, g });

// ───────────────────────── shapes ─────────────────────────
/** IP-only shapes (same {slot,d,l,g} geometry as FORMATIONS). @type {Record<string, SlotDef[]>} */
export const IP_EXTRA = {
  '3-2-5': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'), S('DML', 0.3, -0.25, 'DM'), S('DMR', 0.3, 0.25, 'DM'),
    S('AML', 0.95, -0.92, 'W'), S('AMCL', 0.84, -0.38, 'AM'), S('ST', 1, 0, 'ST'), S('AMCR', 0.84, 0.38, 'AM'), S('AMR', 0.95, 0.92, 'W')],
  '2-3-5': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.38, 'CB'), S('DCR', 0, 0.38, 'CB'), S('DML', 0.32, -0.48, 'DM'), S('DM', 0.26, 0, 'DM'), S('DMR', 0.32, 0.48, 'DM'),
    S('AML', 0.95, -0.92, 'W'), S('AMCL', 0.84, -0.38, 'AM'), S('ST', 1, 0, 'ST'), S('AMCR', 0.84, 0.38, 'AM'), S('AMR', 0.95, 0.92, 'W')],
  '3-2-4-1': [S('GK', -1, 0, 'GK'), S('DCL', 0, -0.55, 'CB'), S('DC', -0.03, 0, 'CB'), S('DCR', 0, 0.55, 'CB'), S('DML', 0.3, -0.25, 'DM'), S('DMR', 0.3, 0.25, 'DM'),
    S('WBL', 0.7, -0.95, 'WB'), S('AML', 0.8, -0.36, 'AM'), S('AMR', 0.8, 0.36, 'AM'), S('WBR', 0.7, 0.95, 'WB'), S('ST', 1, 0, 'ST')],
  '4-2-2-2': [S('GK', -1, 0, 'GK'), S('DL', 0, -0.86, 'FB'), S('DCL', 0, -0.3, 'CB'), S('DCR', 0, 0.3, 'CB'), S('DR', 0, 0.86, 'FB'), S('DML', 0.3, -0.27, 'DM'), S('DMR', 0.3, 0.27, 'DM'),
    S('AML', 0.78, -0.42, 'AM'), S('AMR', 0.78, 0.42, 'AM'), S('STL', 1, -0.2, 'ST'), S('STR', 1, 0.2, 'ST')],
};
/** All shapes usable in possession. @type {Record<string, SlotDef[]>} */
export const IP_FORMATIONS = { ...FORMATIONS, ...IP_EXTRA };
export const IP_FORMATION_IDS = Object.keys(IP_FORMATIONS);
/** Suggested IP shapes per OOP shape (UI lists these first; AI default pairs). */
export const SUGGEST_IP = {
  '4-2-3-1': ['4-2-3-1', '3-2-5', '3-2-4-1'], '4-3-3': ['4-3-3', '3-2-5', '2-3-5'], '4-4-2': ['4-4-2', '4-2-2-2', '3-2-5'], '4-1-4-1': ['4-3-3', '3-2-5', '2-3-5'],
  '4-4-1-1': ['4-4-1-1', '4-2-3-1', '4-2-2-2'], '4-3-1-2': ['4-3-1-2', '4-2-2-2'], '3-5-2': ['3-5-2', '3-2-5', '3-2-4-1'], '3-4-3': ['3-4-3', '3-2-5', '3-2-4-1'],
  '3-4-2-1': ['3-4-2-1', '3-2-5', '3-2-4-1'], '5-3-2': ['3-5-2', '5-3-2', '3-2-5'], '5-4-1': ['3-4-3', '3-4-2-1', '5-4-1'],
  '4-5-1': ['4-5-1', '4-3-3', '3-2-5'], '4-2-4': ['4-2-4', '4-2-2-2'], '4-3-2-1': ['4-3-2-1', '4-2-3-1', '3-2-4-1'], '4-1-3-2': ['4-1-3-2', '4-4-2'],
  '4-2-3-1 geniş': ['4-2-3-1 geniş', '4-2-3-1', '3-2-5'], '3-4-1-2': ['3-4-1-2', '3-5-2'], '3-1-4-2': ['3-1-4-2', '3-5-2'], '3-5-1-1': ['3-5-1-1', '3-5-2', '3-2-4-1'],
  '5-2-3': ['3-4-3', '5-2-3', '3-2-5'], '5-2-1-2': ['3-4-1-2', '5-2-1-2', '3-5-2'], '5-4-1 elmas': ['3-5-1-1', '5-4-1 elmas'],
};

// ───────────────────────── role tables ─────────────────────────
/**
 * Occupancy declaration: where the role stands (build / final phase of the attack) and where it runs.
 * Cell strings: "<lanes> <zones> [w]", lanes W|H|C|oH|oW joined by '/', zones Z1..Z4 or a range "Z3-Z4".
 * @typedef {{build:string[],final:string[],run:string[]}} Occ
 */
/**
 * @typedef {Object} IpRoleDef
 * @property {string} id
 * @property {string} name Turkish name
 * @property {string} desc one-line Turkish description
 * @property {string[]} g allowed IP slot groups
 * @property {Record<string,number>} key extra attribute weights (on top of the group profile)
 * @property {string} pros benefit (Turkish)
 * @property {string} cons cost (Turkish)
 * @property {string} fam familiarity family
 * @property {Occ} occ
 * @property {number} [push] @property {number} [drop] @property {number} [width] @property {number} [inside]
 * @property {{d:number,l:number,when:'build'|'final'|'all'}} [tuck]
 * @property {number} [rest] @property {{type:string,rate:number}} [run] @property {'flank'|'half'|''} [lane] @property {number} [roam]
 * @property {number} [shoot] @property {number} [dribble] @property {number} [cross] @property {number} [risk]
 * @property {number} [hold] @property {number} [playmaker] @property {number} [aerial] @property {number} [long]
 * @property {number} [carry] @property {boolean} [wideCB] @property {number} [cutback] @property {number} [react]
 */
const occ = (build, final, run = []) => ({ build, final, run });
/** @type {Record<string, IpRoleDef>} */
export const IP_ROLES = {
  // Kaleci
  i_gk: { name: 'Kaleci', desc: 'Güvenli oynar; baskı varsa uzun vurur.', g: ['GK'], key: { kic: 1, thr: 1, cmp: 0.5 }, risk: 0.8, pros: 'Az hata', cons: 'Pres altında top uzun gider, top kaybı', fam: 'gk', occ: occ([], []) },
  i_gkb: { name: 'Oyun kurucu kaleci', desc: 'Stoperlerin arkasında yükselip kısa pasla oyunu kurar.', g: ['GK'], key: { pas: 1.5, cmp: 1.5, fir: 1, vis: 0.5, kic: 0.5 }, risk: 1.2, gkHigh: 1, pros: 'Pres kırar, kurulumda +1 adam', cons: 'Kendi kalesi önünde top kaybı, lob riski', fam: 'gk', occ: occ([], []) },
  // Stoper
  i_cb: { name: 'Stoper', desc: 'Geride kalır, basit ve güvenli pas verir.', g: ['CB'], key: { pos: 0.5, cmp: 0.5 }, rest: 1, risk: 0.85, pros: 'Sağlam arka', cons: 'İleriye katkı yok', fam: 'build', occ: occ(['C Z1'], ['C Z1-Z2']) },
  i_bpd: { name: 'Oyun kurucu stoper', desc: 'Hatlar arasına dikine pas arar.', g: ['CB'], key: { pas: 1.5, vis: 1, cmp: 1, fir: 0.6 }, rest: 1, risk: 1.35, playmaker: 0.5, pros: 'İlerleme', cons: 'Kendi yarı sahasında riskli kayıp', fam: 'build', occ: occ(['C Z1'], ['C Z1-Z2']) },
  i_ccb: { name: 'Topla çıkan stoper', desc: 'Önü boşsa topu sürerek orta sahaya taşır.', g: ['CB'], key: { dri: 1.5, cmp: 1, fir: 0.8, dec: 0.8, pac: 0.8 }, push: 3, rest: 0.7, dribble: 1.2, carry: 0.8, pros: 'Bir rakibi üstüne çeker, sayı üstünlüğü', cons: 'Kayıpta arkada 1 kişi eksik', fam: 'build', occ: occ(['C Z1-Z2'], ['C Z2']) },
  i_wcb: { name: 'Kenar stoper', desc: 'Üçlü savunmanın kenarında genişler, kanat bekin arkasından bindirir.', g: ['CB'], key: { sta: 1, pac: 1, pas: 0.8, cro: 0.8, dri: 0.8 }, width: 0.6, push: 6, rest: 0.4, run: { type: 'overlap', rate: 0.4 }, cross: 0.8, needs3: true, pros: 'Kanatta 2\'ye 1', cons: 'Kanat arkası kontra', fam: 'build', occ: occ(['W/H Z1'], ['H Z2'], ['W Z2 0.4']) },
  // Bek / kanat bek
  i_fb: { name: 'Bek', desc: 'Dengeli: geniş durur, fırsat olursa bindirir.', g: ['FB', 'WB'], key: {}, push: 6, width: 0.9, cross: 1, run: { type: 'overlap', rate: 0.4 }, lane: 'flank', pros: 'Dengeli', cons: '–', fam: 'width', occ: occ(['W Z2'], ['W Z2 0.6', 'W Z3 0.4'], ['W Z3 0.4']) },
  i_ofb: { name: 'Bindiren bek', desc: 'Kanadın dışından sürekli bindirir, orta yapar.', g: ['FB', 'WB'], key: { sta: 1.5, cro: 1.5, pac: 1, wor: 1, otb: 0.8 }, push: 16, width: 1, cross: 1.4, run: { type: 'overlap', rate: 0.8 }, rest: 0, lane: 'flank', high: true, pros: 'Kanatta adam fazlası, orta', cons: 'Arkası boş, kondisyon', fam: 'width', occ: occ(['W Z2'], ['W Z3'], ['W Z3-Z4 0.8']) },
  i_ifb: { name: 'Sahte bek (içe kayan)', desc: 'Top bizdeyken orta sahaya, ön liberonun yanına çıkar; orta sahada adam fazlası yaratır.', g: ['FB'], key: { pas: 1.5, dec: 1, pos: 1, fir: 1, cmp: 1, tec: 0.6 }, push: 4, tuck: { d: 0.46, l: 0.2, when: 'all' }, width: -0.5, inside: 1, rest: 0.6, risk: 1.1, cross: 0.4, lane: 'half', stays: true, pros: 'Orta sahada üstünlük, kontraya karşı merkez kapalı', cons: 'Kanat oyuncusu yalnız, kayıpta kanat açık', fam: 'inside', occ: occ(['H/C Z2'], ['H Z2']) },
  i_sfb: { name: 'Geride kalan bek', desc: 'Stoperlerin yanında kalıp üçlü arka hat kurar.', g: ['FB', 'WB'], key: { pos: 1.5, pas: 1, dec: 1, cmp: 0.8 }, push: -2, width: 0.55, rest: 1, cross: 0.6, dribble: 0.6, stays: true, pros: 'Güçlü geri dörtlü', cons: 'Hücumda o kanatta genişlik yok', fam: 'width', occ: occ(['W Z1'], ['W/H Z1-Z2']) },
  i_wb: { name: 'Kanat beki', desc: 'O kanadın tek genişlik kaynağı; kanat oyuncusu kadar yükselir.', g: ['FB', 'WB'], key: { sta: 2, pac: 1.5, cro: 1.5, dri: 1, wor: 1 }, push: 16, width: 1, cross: 1.4, dribble: 1.2, run: { type: 'overlap', rate: 0.6 }, rest: 0, lane: 'flank', high: true, pros: 'Sürekli genişlik', cons: 'Geri dönüş mesafesi uzun', fam: 'width', occ: occ(['W Z2'], ['W Z3'], ['W Z3-Z4 0.6']) },
  i_pwb: { name: 'Oyun kurucu bek', desc: 'Son üçlükte iç koridora girip oyunu yönlendirir.', g: ['FB', 'WB'], key: { pas: 1.5, vis: 1.5, tec: 1, fir: 1, dec: 1 }, push: 8, tuck: { d: 0.55, l: 0.45, when: 'final' }, playmaker: 0.7, risk: 1.25, cross: 0.7, lane: 'half', pros: 'Yaratıcılık iki kanalda', cons: 'Kanat boş, kayıpta açıkta', fam: 'inside', occ: occ(['W Z2'], ['H Z3'], ['H Z3 0.3']) },
  i_ufb: { name: 'İçeriden bindiren bek', desc: 'Kanat oyuncusu kenardayken onun içinden, iç koridordan ceza sahasına koşar.', g: ['FB', 'WB'], key: { otb: 1.2, sta: 1.2, pas: 1, dec: 1, acc: 0.8 }, push: 10, width: 0.7, run: { type: 'underlap', rate: 0.7 }, cross: 0.7, cutback: 1.3, rest: 0, lane: 'flank', laneFinal: 'half', high: true, pros: 'Açık kanatla ideal; iç koridorda adam fazlası', cons: 'Arkası boş; kayıpta kanat açık', fam: 'inside', occ: occ(['W Z2'], ['H Z2'], ['H Z3-Z4 0.7']) },
  // Ön libero
  i_anc: { name: 'Çapa', desc: 'Stoperlerin önünde sabit durur; kısa ve güvenli pas.', g: ['DM'], key: { pos: 1.5, pas: 1, dec: 1, cmp: 1, tea: 1 }, push: -4, rest: 1, risk: 0.75, dribble: 0.5, pros: 'Kontraya karşı kalkan', cons: 'İleri pas az', fam: 'build', occ: occ(['C Z1-Z2'], ['C Z2']) },
  i_dlp: { name: 'Derin oyun kurucu', desc: 'Oyunu derinden kurar; uzun ve dikine pas atar.', g: ['DM', 'CM'], key: { pas: 2, vis: 2, tec: 1, cmp: 1, fir: 1 }, push: -2, rest: 0.6, risk: 1.35, playmaker: 1, pros: 'İlerleme, uzun top', cons: 'Hedef olur, riskli pas kaybı', fam: 'build', occ: occ(['C Z2'], ['C/H Z2']) },
  i_hb: { name: 'Stoperler arasına inen ön libero', desc: 'Kurulumda iki stoperin arasına iner, stoperler kenara açılır.', g: ['DM'], key: { pos: 1.5, pas: 1.2, cmp: 1, dec: 1, hea: 0.5 }, tuck: { d: -0.03, l: 0, when: 'build' }, wideCB: true, rest: 1, risk: 0.9, pros: 'Pres kırma, kurulumda 3\'lü', cons: 'Orta sahada 1 kişi eksik', fam: 'build', occ: occ(['C Z1'], ['C Z2']) },
  i_reg: { name: 'Regista', desc: 'Topu sık ister, serbest dolaşır; riskli pas ve uzaktan şut.', g: ['DM'], key: { pas: 2, vis: 2, fla: 1, tec: 1, fir: 1 }, push: 2, rest: 0.3, risk: 1.5, playmaker: 1, roam: 0.5, shoot: 1.1, long: 1.2, pros: 'Oyun onun üstünden akar', cons: 'Dolaştıkça merkez açılır, top kaybı', fam: 'build', occ: occ(['C Z2'], ['C/H Z2']) },
  // Merkez orta saha
  i_cm: { name: 'Merkez orta saha', desc: 'Dengeli: pas bağlar, fırsatta ileri çıkar.', g: ['CM', 'DM'], key: {}, pros: '–', cons: '–', fam: 'link', occ: occ(['H/C Z2'], ['H Z2 0.5', 'H Z3 0.5']) },
  i_box: { name: 'Koşucu orta saha', desc: 'Geriden ceza sahasına geç koşular yapar.', g: ['CM'], key: { otb: 1.5, sta: 1.5, fin: 1, wor: 1, lon: 0.5 }, push: 8, run: { type: 'late', rate: 0.7 }, shoot: 1.25, rest: 0, pros: 'Ceza sahasında ekstra adam', cons: 'Arka koruma zayıf, kondisyon', fam: 'runner', occ: occ(['H Z2'], ['H Z3'], ['C/H Z4 0.4']) },
  i_ap: { name: 'Oyun kurucu orta saha', desc: 'Hatlar arasında topu ister, son pası arar.', g: ['CM', 'AM'], key: { vis: 2, pas: 1.5, tec: 1, fir: 1, dec: 1 }, push: 4, risk: 1.45, playmaker: 1, dribble: 1.15, roam: 0.3, pros: 'Fırsat yaratma', cons: 'Top kaybı', fam: 'link', occ: occ(['H/C Z2'], ['C Z3']) },
  i_hs: { name: 'Yarım alan koşucusu', desc: 'İç koridora kayar, kanatla bek arasından ileri koşar.', g: ['CM', 'AM'], key: { dri: 1.5, otb: 1, tec: 1, fir: 1, pas: 1 }, push: 8, width: 0.45, run: { type: 'channel', rate: 0.35 }, dribble: 1.25, shoot: 1.2, lane: 'half', pros: 'Yarım alanda üstünlük', cons: 'Merkez boşalır', fam: 'inside', occ: occ(['H Z2'], ['H Z3'], ['H Z4 0.35']) },
  i_wcm: { name: 'Kanada açılan orta saha', desc: 'Kanat oyuncusu içeri girince kanatta genişliği o verir.', g: ['CM'], key: { sta: 1.5, cro: 1, pas: 1, wor: 1, pac: 0.8 }, push: 4, width: 0.85, cross: 1.1, lane: 'flank', soleFlank: true, pros: 'Ters kanat/iç forvetle uyum', cons: 'Merkezde 1 kişi eksik', fam: 'width', occ: occ(['H Z2'], ['W Z3']) },
  // Kanat
  i_wm: { name: 'Kanat orta saha', desc: 'Dengeli: kanatta durur, hem pas hem orta.', g: ['WM', 'W'], key: {}, width: 0.85, cross: 1.2, lane: 'flank', pros: '–', cons: '–', fam: 'width', occ: occ(['W Z2'], ['W Z3']) },
  i_w: { name: 'Açık kanat', desc: 'Çizgide kalır, adam eksiltip orta yapar.', g: ['WM', 'W'], key: { dri: 2, pac: 1.5, cro: 1.5, acc: 1 }, width: 1, cross: 1.5, dribble: 1.35, run: { type: 'behind', rate: 0.2 }, lane: 'flank', pros: 'Bloğu genişletir, orta', cons: 'Kutuda az adam', fam: 'width', occ: occ(['W Z2'], ['W Z3'], ['W Z3-Z4 0.2']) },
  i_iw: { name: 'Ters kanat', desc: 'İçe kat edip pas ya da şut arar.', g: ['WM', 'W'], key: { dri: 1.5, pas: 1, vis: 1, tec: 1, fla: 0.8 }, width: 0.6, inside: 0.6, dribble: 1.25, cross: 0.8, risk: 1.2, shoot: 1.15, pros: 'Merkeze tehdit', cons: 'Kanat genişliği beke kalır', fam: 'inside', occ: occ(['W Z2'], ['W Z3 0.4', 'H Z3 0.6']) },
  i_if: { name: 'İç forvet', desc: 'İçe kat edip kaleye gider, savunma arkasına koşar.', g: ['WM', 'W'], key: { fin: 1.5, otb: 1.2, dri: 1, acc: 1, cmp: 0.8 }, width: 0.3, inside: 1, run: { type: 'behind', rate: 0.6 }, shoot: 1.45, cross: 0.45, lane: 'half', pros: 'Gol tehdidi', cons: 'Orta azalır, bek yalnız kalır', fam: 'inside', occ: occ(['W/H Z2'], ['H Z3'], ['H/C Z4 0.6']) },
  i_wp: { name: 'Kanat oyun kurucu', desc: 'İç koridora kayar, oyunu oradan yönlendirir.', g: ['WM', 'W'], key: { pas: 1.5, vis: 1.5, tec: 1, fir: 1, dec: 1 }, width: 0.35, playmaker: 0.8, risk: 1.3, roam: 0.4, lane: 'half', pros: 'Yaratıcılık', cons: 'Genişlik yok, top kaybı', fam: 'inside', occ: occ(['H Z2'], ['H Z2-Z3']) },
  i_hw: { name: 'Yarım kanat', desc: 'İç koridorda yüksekte durur; stoperle bek arasına koşar.', g: ['W', 'WM', 'AM'], key: { otb: 1.5, acc: 1.2, fin: 1, dec: 1, fir: 0.8 }, push: 6, tuck: { d: 0.9, l: 0.45, when: 'final' }, run: { type: 'channel', rate: 0.6 }, shoot: 1.25, lane: 'half', pros: '3-2-5\'in iç forveti', cons: 'Kanadı başkası doldurmalı', fam: 'inside', occ: occ(['H Z2'], ['H Z3'], ['H Z4 0.6']) },
  // On numara
  i_am: { name: 'On numara', desc: 'Hatlar arasında durur; son pas ve şut.', g: ['AM'], key: {}, push: 2, shoot: 1.2, risk: 1.15, run: { type: 'behind', rate: 0.25 }, pros: 'Dengeli', cons: '–', fam: 'link', occ: occ(['C Z3'], ['C Z3'], ['C Z4 0.25']) },
  i_ss: { name: 'Gölge forvet', desc: 'Forvetin arkasından ceza sahasına koşar.', g: ['AM'], key: { otb: 2, fin: 1.5, acc: 1, cmp: 0.8 }, push: 9, run: { type: 'box', rate: 0.75 }, shoot: 1.45, pros: 'İkinci golcü', cons: 'Bağlantı oyunu azalır', fam: 'runner', occ: occ(['C Z3'], ['C Z3'], ['C Z4 0.75']) },
  i_fr: { name: 'Serbest on numara', desc: 'Topu almak için sahanın her yerine gider.', g: ['AM'], key: { vis: 1.5, fla: 1.5, tec: 1, dri: 1, fir: 1 }, roam: 1, risk: 1.5, playmaker: 1, dribble: 1.3, react: 0.15, pros: 'En yaratıcı rol', cons: 'Yapı bozulur; savunmaya uzaktan döner', fam: 'link', occ: occ(['C Z3 0.5', 'H Z3 0.5'], ['C Z3 0.5', 'H Z3 0.5']) },
  // Forvet
  i_st: { name: 'Santrfor', desc: 'Dengeli: hem topu tutar hem arkaya koşar.', g: ['ST'], key: {}, run: { type: 'behind', rate: 0.5 }, hold: 0.4, shoot: 1.2, aerial: 0.3, pros: 'Dengeli', cons: '–', fam: 'link', occ: occ(['C Z3-Z4'], ['C Z4'], ['C Z4 0.5']) },
  i_af: { name: 'Arkaya koşan forveti', desc: 'Sürekli son adamın omzunda durur, arkaya koşar.', g: ['ST'], key: { acc: 1.5, pac: 1, otb: 1, fin: 0.5 }, run: { type: 'behind', rate: 0.9 }, shoot: 1.25, pros: 'Savunmayı geri iter', cons: 'Bağlantı az, ofsayt', fam: 'runner', occ: occ(['C Z4'], ['C Z4'], ['C/H Z4 0.9']) },
  i_p: { name: 'Fırsatçı golcü', desc: 'Ceza sahasında bekler; tek dokunuşla bitirir.', g: ['ST'], key: { fin: 1, ant: 1, cmp: 0.5 }, push: 4, run: { type: 'behind', rate: 0.8 }, box: 1, shoot: 1.5, dribble: 0.6, risk: 0.7, pros: 'Yüksek xG/şut', cons: 'Oyuna katkı yok', fam: 'runner', occ: occ(['C Z4'], ['C Z4'], ['C Z4 0.8']) },
  i_tm: { name: 'Hedef santrfor', desc: 'Uzun ve havadan topları tutar, takımı yukarı taşır.', g: ['ST'], key: { hea: 2, str: 2, jum: 1.5, bra: 1 }, hold: 1, aerial: 1, run: { type: 'behind', rate: 0.15 }, dribble: 0.6, pros: 'Uzun top/orta hedefi', cons: 'Yavaş, arka koşu yok', fam: 'link', occ: occ(['C Z4'], ['C Z4']) },
  i_f9: { name: 'Sahte 9', desc: 'Orta sahaya geri gelir; stoperleri yerinden oynatır.', g: ['ST'], key: { pas: 1.5, vis: 1.5, dri: 1, tec: 1 }, drop: 12, risk: 1.35, playmaker: 0.8, dribble: 1.2, roam: 0.6, pros: 'Orta sahada adam fazlası', cons: 'Ceza sahasında kimse yok (koşucu ister)', fam: 'link', occ: occ(['C Z3'], ['C Z2-Z3']) },
  i_cf: { name: 'Kanal forveti', desc: 'Stoperle bek arasındaki kanala koşar, kenara çeker.', g: ['ST'], key: { acc: 1.5, otb: 1.2, dri: 1, wor: 0.8 }, width: 0.35, run: { type: 'channel', rate: 0.8 }, shoot: 1.15, cross: 0.9, lane: 'half', pros: 'Stoperi kenara çeker', cons: 'Merkezde kutu varlığı azalır', fam: 'runner', occ: occ(['H Z3-Z4'], ['H Z4'], ['H Z4 0.8']) },
  i_dlf: { name: 'Bağlantı forveti', desc: 'Topu geri gelip alır, oyunu bağlar.', g: ['ST'], key: { pas: 1, fir: 1, str: 1, dec: 0.8 }, drop: 7, hold: 0.6, risk: 1.2, playmaker: 0.5, run: { type: 'behind', rate: 0.2 }, pros: 'Bağlantı', cons: 'Derin koşu yok', fam: 'link', occ: occ(['C Z3'], ['C Z3'], ['C Z4 0.2']) },
};

/**
 * @typedef {Object} OopRoleDef
 * @property {string} name @property {string} desc @property {string[]} g @property {Record<string,number>} key
 * @property {string} pros @property {string} cons @property {string} fam
 * @property {number} [depth] @property {number|null} [band] @property {number} [narrow] @property {number} [shiftMul]
 * @property {number} [press] @property {boolean} [line1] @property {string[]} [trigger] @property {'zone'|'tight'|'pivot'|'lane'|'runner'} [mark]
 * @property {number} [leash] @property {number} [track] @property {number} [step] @property {number} [cover] @property {number} [stayUp]
 * @property {number} [recover] @property {number} [react] @property {number} [tackle] @property {number} [keeper]
 */
/** @type {Record<string, OopRoleDef>} */
export const OOP_ROLES = {
  o_gkl: { name: 'Çizgi kalecisi', desc: 'Kalesinde kalır; arkaya atılan toplara çıkmaz.', g: ['GK'], key: { ref: 1, han: 1, pos: 1 }, keeper: 0, pros: 'Lob ve uzaktan şutlara karşı güvenli', cons: 'Yüksek savunmanın arkası açık', fam: 'gk' },
  o_gks: { name: 'Süpürücü kaleci', desc: 'Savunma arkasına atılan topları önden karşılar.', g: ['GK'], key: { one: 2, acc: 1.5, ant: 1, com: 1 }, keeper: 1, pros: 'Yüksek çizgiye izin verir', cons: 'Yanlış çıkışta boş kale', fam: 'gk' },
  o_cbz: { name: 'Bölge stoperi', desc: 'Çizgiyi korur; bölgesine gireni alır.', g: ['CB'], key: { pos: 1, con: 1 }, mark: 'zone', track: 0.8, step: 0.2, pros: 'Dengeli', cons: '–', fam: 'block' },
  o_cbs: { name: 'Öne çıkan stoper', desc: 'Önünde topla buluşan forvete hemen basar.', g: ['CB'], key: { tck: 1.5, agg: 1, bra: 1, acc: 1, ant: 0.8 }, step: 0.8, tackle: 1, track: 0.7, trigger: ['receive'], pros: 'Forvet dönemez', cons: 'Arkası boşalır, faul', fam: 'press' },
  o_cbc: { name: 'Kollayan stoper', desc: 'Çizginin biraz gerisinde kalıp derinliği kapatır.', g: ['CB'], key: { pac: 1.5, ant: 1.5, pos: 1, con: 1 }, cover: 0.8, depth: -2, track: 1, pros: 'Arkaya top tehlikesi azalır', cons: 'Ofsayt tuzağı bozulur, çizgi önünde alan', fam: 'block' },
  o_fbd: { name: 'Savunan bek', desc: 'Kanadını tutar, arkaya koşanı izler.', g: ['FB', 'WB'], key: { mar: 1, ant: 1, con: 1 }, mark: 'zone', track: 0.9, pros: 'Dengeli', cons: '–', fam: 'block' },
  o_fbp: { name: 'Öne çıkan bek', desc: 'Rakip kanat topu alınca öne çıkıp erken basar.', g: ['FB', 'WB'], key: { acc: 1.5, wor: 1.5, tck: 1.2, sta: 1, agg: 0.8 }, depth: 4, press: 1.4, step: 0.8, trigger: ['wide'], leash: 16, track: 0.7, pros: 'Kanatta top kazanma', cons: 'Arkası açılır, stoper kenara çekilir', fam: 'press' },
  o_fbn: { name: 'Daralan bek', desc: 'Stoperin yanına sokulur; kanadı kanat oyuncusuna bırakır.', g: ['FB', 'WB'], key: { pos: 2, mar: 1.5, hea: 1, con: 1 }, narrow: 0.9, depth: -1, track: 1, pros: 'Ceza sahası önü kapalı', cons: 'Orta ve kanatta 1\'e 1 (önünde geri dönen kanat ister)', fam: 'block' },
  o_mz: { name: 'Bölge orta sahası', desc: 'Bölgesini tutar; yakına gelen topa gider.', g: ['DM', 'CM'], key: {}, mark: 'zone', press: 1, track: 0.5, pros: '–', cons: '–', fam: 'block' },
  o_scr: { name: 'Perdeleyen orta saha', desc: 'Topa gitmez; pas kanallarını kapatır, savunmanın önünü korur.', g: ['DM', 'CM'], key: { pos: 2, ant: 1.5, tea: 1, con: 1, dec: 1 }, mark: 'lane', press: 0.8, depth: -2, leash: 8, track: 0.8, pros: 'Hatlar arası kapalı', cons: 'Rakip orta saha rahat döner', fam: 'block' },
  o_bwm: { name: 'Top kazanan orta saha', desc: 'Bölgesine gelen topa saldırır, ikili mücadeleye girer.', g: ['DM', 'CM'], key: { tck: 1.5, wor: 1.5, agg: 1.2, sta: 1, acc: 0.8 }, press: 1.5, step: 0.7, trigger: ['receive', 'touch'], tackle: 1, track: 0.6, pros: 'Top kazanma', cons: 'Arkası açılır, faul, kondisyon', fam: 'press' },
  o_wcv: { name: 'Kenarı kapatan orta saha', desc: 'Topun olduğu kanada kayıp beke yardım eder.', g: ['DM', 'CM'], key: { wor: 1.5, sta: 1, pos: 1, tea: 1, pac: 0.8 }, shiftMul: 1.6, depth: -1, track: 0.6, pros: 'Kanatta 2\'ye 1 savunma', cons: 'Oyunun yönü değişince merkez açık', fam: 'mark' },
  o_trk: { name: 'Takipçi orta saha', desc: 'Bölgesinden koşanı ceza sahasına kadar takip eder.', g: ['DM', 'CM'], key: { mar: 1.5, wor: 1.5, sta: 1, ant: 1, pac: 0.8 }, mark: 'runner', leash: 22, track: 1, pros: 'Geç koşular kapanır', cons: 'Adamına çekilir, alan boşalır', fam: 'mark' },
  o_wtr: { name: 'Geri dönen kanat', desc: 'Bekin önüne iner; savunmada dörtlü ya da beşli hat kurar.', g: ['WM', 'W', 'AM'], key: { wor: 1, sta: 1, tea: 0.8 }, band: 0.33, track: 0.8, mark: 'runner', leash: 15, flankOnly: true, wideOnly: true, pros: 'Kanat kapalı', cons: 'Kontra çıkışı uzak', fam: 'block' },
  o_wpr: { name: 'Önde basan kanat', desc: 'Rakip stoper/beke içeriden dışarı doğru basar.', g: ['WM', 'W', 'AM'], key: { acc: 1.5, wor: 1.5, sta: 1.2, agg: 0.8, ant: 0.8 }, line1: true, press: 1.4, trigger: ['back', 'wide', 'gk'], fromInside: true, wideOnly: true, track: 0.5, pros: 'Önde top kazanma', cons: 'Bek arkası boş, kondisyon', fam: 'press' },
  o_whi: { name: 'Kontra için bekleyen kanat', desc: 'Savunmaya az katılır, kontra için kenarda bekler.', g: ['WM', 'W', 'AM'], key: { pac: 1, acc: 1, otb: 0.5 }, stayUp: 0.8, track: 0.1, recover: 0.75, react: 0.15, wideOnly: true, pros: 'Hızlı kontra', cons: 'Savunmada 10 kişi, bek 2\'ye 1 kalır', fam: 'counter' },
  o_amd: { name: 'Geri dönen on numara', desc: 'Orta saha hattına iner; 4-5-1 kurar.', g: ['AM'], key: { wor: 1.5, tea: 1.2, pos: 1, sta: 1 }, band: 0.4, track: 0.6, pros: 'Kalabalık orta saha', cons: 'Kontrada ilk pas uzak', fam: 'block' },
  o_amp: { name: 'Pivotu kapatan on numara', desc: 'Rakibin ön liberosunu gölgesinde tutar.', g: ['AM'], key: { tea: 1.5, pos: 1.5, ant: 1, wor: 1, dec: 1 }, mark: 'pivot', press: 0.9, track: 0.5, pros: 'Rakip merkezden kuramaz', cons: 'Topa baskı yok', fam: 'mark' },
  o_amh: { name: 'Önde basan on numara', desc: 'Forvetle birlikte ilk pres hattına çıkar.', g: ['AM'], key: { wor: 1.5, sta: 1.5, acc: 1, agg: 1 }, line1: true, depth: 6, press: 1.4, trigger: ['back', 'gk'], track: 0.4, pros: 'Önde pres ikilisi', cons: 'Orta saha 1 eksik', fam: 'press' },
  o_stp: { name: 'Önde basan forvet', desc: 'Stoperlere ve kaleciye basar.', g: ['ST'], key: { wor: 2, sta: 1.5, acc: 1, agg: 1, ant: 0.5 }, line1: true, press: 1.7, trigger: ['back', 'gk', 'touch'], track: 0.3, pros: 'Önde top kazanma', cons: 'Kondisyon; geçilince arkada boşluk', fam: 'press' },
  o_sts: { name: 'Pas yolunu kapatan forvet', desc: 'Basmaz; ön liberoya giden pası keser.', g: ['ST'], key: { tea: 1.5, pos: 1, ant: 1, wor: 1, dec: 1 }, mark: 'pivot', press: 0.8, track: 0.4, pros: 'Rakibi kenara yönlendirir', cons: 'Stoperler rahat', fam: 'mark' },
  o_sth: { name: 'Kontra için bekleyen forvet', desc: 'Savunmaya katılmaz; kontrada ilk pas için bekler.', g: ['ST'], key: { pac: 1, acc: 1, otb: 1 }, stayUp: 1, track: 0.05, recover: 0.6, react: 0.15, pros: 'Kontra çıkış noktası', cons: 'Savunmada 10 kişi', fam: 'counter' },
  o_std: { name: 'Geri dönen forvet', desc: 'Orta saha hattının önüne iner.', g: ['ST'], key: { wor: 1.5, tea: 1, sta: 1, pos: 0.8 }, band: 0.72, track: 0.5, pros: 'Kompakt blok', cons: 'Kontrada önde kimse yok', fam: 'block' },
};
for (const [id, r] of Object.entries(IP_ROLES)) r.id = id;
for (const [id, r] of Object.entries(OOP_ROLES)) r.id = id;
export const IP_ROLE_IDS = Object.keys(IP_ROLES);
export const OOP_ROLE_IDS = Object.keys(OOP_ROLES);

/** Default roles per slot group. */
export const DEFAULT_IP = { GK: 'i_gk', CB: 'i_cb', FB: 'i_fb', WB: 'i_wb', DM: 'i_anc', CM: 'i_cm', WM: 'i_wm', W: 'i_w', AM: 'i_am', ST: 'i_st' };
export const DEFAULT_OOP = { GK: 'o_gkl', CB: 'o_cbz', FB: 'o_fbd', WB: 'o_fbd', DM: 'o_scr', CM: 'o_mz', WM: 'o_wtr', W: 'o_wtr', AM: 'o_amd', ST: 'o_sth' };

/** OOP slot group → IP slot groups a player can take (soft; breaking it costs 1.5 in mapSlots). */
export const ALLOWED_IP_GROUP = { GK: ['GK'], CB: ['CB', 'DM'], FB: ['FB', 'WB', 'CB', 'DM'], WB: ['WB', 'FB', 'CB', 'WM', 'W'], DM: ['DM', 'CB', 'CM'],
  CM: ['CM', 'DM', 'AM', 'W'], WM: ['WM', 'W', 'WB', 'AM'], W: ['W', 'WM', 'AM', 'ST'], AM: ['AM', 'CM', 'ST', 'W'], ST: ['ST', 'AM', 'W'] };

/** Familiarity families (similarity between roles when a new role is learned, §5.2). */
export const ROLE_FAMILY = {};
for (const R of [...Object.values(IP_ROLES), ...Object.values(OOP_ROLES)]) (ROLE_FAMILY[R.fam] ||= []).push(R.id);

/** Is the role valid for a slot? (OOP wide roles in an AM slot need |l| ≥ 0.6; the wide CB needs a 3-CB shape and |l| ≥ 0.4.) */
export function ipRoleOk(roleId, sd, defs) {
  const R = IP_ROLES[roleId]; if (!R || !sd || !R.g.includes(sd.g)) return false;
  if (R.needs3) { if (Math.abs(sd.l) < 0.4) return false; if (defs && defs.filter((s) => s.g === 'CB').length < 3) return false; }
  return true;
}
export function oopRoleOk(roleId, sd) {
  const R = OOP_ROLES[roleId]; if (!R || !sd || !R.g.includes(sd.g)) return false;
  if (R.wideOnly && sd.g === 'AM' && Math.abs(sd.l) < 0.6) return false;
  return true;
}

// ───────────────────────── migration ─────────────────────────
/**
 * Legacy (role, duty) → [IP candidates, OOP candidates]. Candidates are tried in order against the slot groups
 * (the first valid one wins; else DEFAULT_IP / DEFAULT_OOP). A missing duty falls back to the first listed duty.
 */
export const LEGACY_MAP = {
  gk: { de: ['i_gk', 'o_gkl'] },
  sk: { de: ['i_gkb', 'o_gks'], su: ['i_gkb', 'o_gks'] },
  cd: { de: ['i_cb', 'o_cbz'], st: ['i_cb', 'o_cbs'], co: ['i_cb', 'o_cbc'] },
  bpd: { de: ['i_bpd', 'o_cbz'], st: ['i_bpd', 'o_cbs'], co: ['i_bpd', 'o_cbc'] },
  ncb: { de: ['i_cb', 'o_cbz'], st: ['i_cb', 'o_cbs'] },
  fb: { de: ['i_sfb', 'o_fbd'], su: ['i_fb', 'o_fbd'], at: ['i_ofb', 'o_fbd'] },
  wb: { de: ['i_fb', 'o_fbd'], su: ['i_wb', 'o_fbd'], at: ['i_wb', 'o_fbp'] },
  ifb: { de: ['i_ifb', 'o_fbn'] },
  nfb: { de: ['i_sfb', 'o_fbn'] },
  cwb: { su: ['i_wb', 'o_fbd'], at: ['i_wb', 'o_fbp'] },
  anc: { de: ['i_anc', 'o_scr'] },
  dlp: { de: ['i_dlp', 'o_scr'], su: ['i_dlp', 'o_mz'] },
  bwm: { de: ['i_cm', 'o_bwm'], su: ['i_cm', 'o_bwm'] },
  reg: { su: ['i_reg', 'o_mz'] },
  cm: { de: ['i_cm', 'o_scr'], su: ['i_cm', 'o_mz'], at: ['i_box', 'o_mz'] },
  b2b: { su: ['i_box', 'o_bwm'] },
  ap: { su: ['i_ap|i_am|i_wp', 'o_mz|o_amd|o_wtr'], at: ['i_ap|i_am|i_wp', 'o_amd|o_mz|o_wtr'] },
  mez: { su: ['i_hs', 'o_mz'], at: ['i_hs', 'o_wcv'] },
  car: { su: ['i_cm', 'o_wcv'] },
  wm: { de: ['i_wm', 'o_wtr'], su: ['i_wm', 'o_wtr'], at: ['i_w', 'o_wtr'] },
  w: { su: ['i_w', 'o_wtr'], at: ['i_w', 'o_whi'] },
  dw: { de: ['i_wm', 'o_wtr'], su: ['i_wm', 'o_wpr'] },
  wp: { su: ['i_wp', 'o_wtr'], at: ['i_wp', 'o_wtr'] },
  if: { su: ['i_if', 'o_wtr'], at: ['i_if', 'o_whi'] },
  iw: { su: ['i_iw', 'o_wtr'], at: ['i_iw', 'o_wtr'] },
  am: { su: ['i_am', 'o_amd'], at: ['i_am', 'o_amp'] },
  ss: { at: ['i_ss', 'o_amp'] },
  trq: { at: ['i_fr', 'o_amp'] },
  af: { at: ['i_af', 'o_sth'] },
  p: { at: ['i_p', 'o_sth'] },
  tm: { su: ['i_tm', 'o_sts'], at: ['i_tm', 'o_sth'] },
  f9: { su: ['i_f9', 'o_sts'] },
  pf: { de: ['i_st', 'o_stp'], su: ['i_st', 'o_stp'], at: ['i_af', 'o_stp'] },
  cf: { su: ['i_st', 'o_sts'], at: ['i_st', 'o_sth'] },
  dlf: { su: ['i_dlf', 'o_sts'], at: ['i_dlf', 'o_sth'] },
};
/** IP role → nearest legacy [role, duty] (mirror for readers not yet ported). */
export const REVERSE_MAP = {
  i_gk: ['gk', 'de'], i_gkb: ['sk', 'su'], i_cb: ['cd', 'de'], i_bpd: ['bpd', 'de'], i_ccb: ['cd', 'st'], i_wcb: ['cd', 'de'],
  i_fb: ['fb', 'su'], i_ofb: ['fb', 'at'], i_ifb: ['ifb', 'de'], i_sfb: ['fb', 'de'], i_wb: ['wb', 'su'], i_pwb: ['wb', 'su'], i_ufb: ['wb', 'at'],
  i_anc: ['anc', 'de'], i_dlp: ['dlp', 'de'], i_hb: ['anc', 'de'], i_reg: ['reg', 'su'],
  i_cm: ['cm', 'su'], i_box: ['b2b', 'su'], i_ap: ['ap', 'su'], i_hs: ['mez', 'su'], i_wcm: ['car', 'su'],
  i_wm: ['wm', 'su'], i_w: ['w', 'at'], i_iw: ['iw', 'su'], i_if: ['if', 'at'], i_wp: ['wp', 'su'], i_hw: ['if', 'su'],
  i_am: ['am', 'at'], i_ss: ['ss', 'at'], i_fr: ['trq', 'at'],
  i_st: ['cf', 'su'], i_af: ['af', 'at'], i_p: ['p', 'at'], i_tm: ['tm', 'at'], i_f9: ['f9', 'su'], i_cf: ['cf', 'at'], i_dlf: ['dlf', 'su'],
};

const pick = (cands, ok) => { for (const c of String(cands || '').split('|')) if (c && ok(c)) return c; return null; };
/**
 * Resolve the IP and OOP roles of a legacy (role, duty) for an OOP slot def and an IP slot def.
 * @returns {{ip:string, oop:string}}
 */
export function legacyToV2(role, duty, oopSd, ipSd, ipDefs) {
  const m = LEGACY_MAP[role] || LEGACY_MAP[DEFAULT_ROLE[oopSd.g]?.[0]] || {};
  const e = m[duty] || m[Object.keys(m)[0]] || [];
  const ip = pick(e[0], (c) => ipRoleOk(c, ipSd, ipDefs)) || DEFAULT_IP[ipSd.g];
  const oop = pick(e[1], (c) => oopRoleOk(c, oopSd)) || DEFAULT_OOP[oopSd.g];
  return { ip, oop };
}

// ───────────────────────── parameters ─────────────────────────
/** Clamp bounds for role multipliers (§4 general rules). */
const BOUND = { shoot: [0.4, 1.6], dribble: [0.4, 1.6], cross: [0.4, 1.6], risk: [0.6, 1.6], press: [0.6, 1.8], push: [-6, 20], drop: [0, 12] };
/** Fields compared with the legacy roleParams when a slot is migrated (the private `adj`). */
export const ADJ_FIELDS = ['push', 'width', 'run', 'shoot', 'dribble', 'cross', 'risk', 'hold', 'drop', 'rest', 'aerial', 'overlap', 'playmaker', 'roam', 'inside', 'press', 'track', 'tackle', 'stayUp', 'long'];

/**
 * Base in-possession parameters of an IP role (before player instructions and traits).
 * Output keeps the legacy roleParams field names so every existing p.rp.* reader works.
 */
export function ipBase(roleId) {
  const R = IP_ROLES[roleId] || IP_ROLES.i_cm;
  const run0 = R.run || { type: 'none', rate: 0 }; const ovl = run0.type === 'overlap' || run0.type === 'underlap';
  // front-line roles (W/WM/AM/ST only) start from the legacy attack-duty baseline (+6 m, +0.25 runs) that the engine's goal calibration used;
  // without it the default v2 front four played like support duties: −0.3 xG per match and no defensive gain (measured, 100 matches)
  const att = R.g.every((g) => ATT_G.has(g));
  const run = att && !ovl && run0.type !== 'none' ? { type: run0.type, rate: Math.min(1, run0.rate + ATT_BASE.run) } : run0;
  return {
    id: R.id, ipId: R.id, push: (R.push || 0) + (att ? ATT_BASE.push : 0), drop: R.drop || 0, width: R.width ?? 0, inside: R.inside || 0, tuck: R.tuck || null, rest: R.rest || 0,
    run: ovl ? 0 : run.rate, runType: ovl || run.type === 'none' ? 'behind' : run.type, overlap: ovl ? run.rate : 0, under: run.type === 'underlap' ? 1 : 0,
    lane: R.lane ?? (R.width > 0.7 ? 'flank' : ''), laneFinal: R.laneFinal || R.lane || '', roam: R.roam || 0,
    shoot: R.shoot ?? 1, dribble: R.dribble ?? 1, cross: R.cross ?? 1, risk: R.risk ?? 1, hold: R.hold || 0, playmaker: R.playmaker || 0, aerial: R.aerial || 0,
    long: R.long ?? 1, carry: R.carry || 0, box: R.box || 0, wideCB: !!R.wideCB, cutback: R.cutback ?? 1, gkHigh: R.gkHigh || 0, ipReact: R.react || 0,
  };
}
const ATT_G = new Set(['W', 'WM', 'AM', 'ST']);
export const ATT_BASE = { push: 6, run: 0.25 };
/** Base out-of-possession parameters of an OOP role. */
export function oopBase(roleId) {
  const R = OOP_ROLES[roleId] || OOP_ROLES.o_mz;
  return {
    oopId: R.id, depth: R.depth || 0, band: R.band ?? null, narrow: R.narrow || 0, shiftMul: R.shiftMul ?? 1, press: R.press ?? 1, line1: !!R.line1,
    trigger: R.trigger || [], mark: R.mark || 'zone', leash: R.leash ?? 11, track: R.track ?? 0.5, step: R.step || 0, cover: R.cover || 0, stayUp: R.stayUp || 0,
    recover: R.recover ?? 1, react: R.react || 0, tackle: R.tackle || 0, keeper: R.keeper || 0, fromInside: !!R.fromInside, flankOnly: !!R.flankOnly,
  };
}
const cl = (v, [a, b], k = 1) => Math.max(a / k, Math.min(b * k, v));

/**
 * In-possession params with the slot's private migration adjustment, player instructions and traits applied.
 * @param {string} roleId @param {Record<string,number>} [pi] @param {Set<string>} [traits] @param {Record<string,number>} [adj]
 */
export function ipParams(roleId, pi = {}, traits = new Set(), adj = null) {
  const rp = ipBase(roleId);
  if (adj) for (const k in adj) if (k in rp && typeof rp[k] === 'number') rp[k] += adj[k];
  // a migrated legacy slot keeps the legacy movement: runs in behind only, the old inverted-back tuck, no new role mechanics
  if (adj) { rp.legacy = true; rp.runType = 'behind'; rp.tuck = roleId === 'i_ifb' ? { legacy: true } : null; rp.wideCB = false; rp.carry = 0; rp.cutback = 1; rp.gkHigh = 0; rp.ipReact = 0; }
  applyIpPI(rp, pi || {}, traits || new Set());
  // role × instruction multipliers are clamped (§4); migrated slots keep the legacy numbers (§1.5)
  if (!adj) for (const k of ['shoot', 'dribble', 'cross', 'risk']) rp[k] = cl(rp[k], BOUND[k], 1.15);
  return rp;
}
/** Out-of-possession params (adj, instructions, traits). */
export function oopParams(roleId, pi = {}, traits = new Set(), adj = null) {
  const rp = oopBase(roleId);
  if (adj) for (const k of ['press', 'track', 'tackle', 'stayUp', 'react']) if (adj[k]) rp[k] += adj[k];
  // migrated legacy slot: zonal marking, the old "one striker stays up" rule, no new out-of-possession mechanics
  if (adj) Object.assign(rp, { legacy: true, depth: 0, band: null, narrow: 0, shiftMul: 1, line1: false, trigger: [], mark: 'zone', leash: 11, step: 0, cover: 0, recover: 1, react: 0, fromInside: false });
  if (pi?.press) rp.press *= pi.press > 0 ? 1.4 : 0.6;
  if (!adj) rp.press = cl(rp.press, BOUND.press, 1.15); // migrated slots keep the legacy numbers (§1.5)
  if (pi?.tackle) rp.tackle = pi.tackle;
  rp.tight = !!pi?.tight || rp.mark === 'tight';
  rp.markPos = pi?.markPos || '';
  const tr = traits || new Set();
  if (tr.has('markstight')) rp.tight = true; if (tr.has('divesin') && !rp.tackle) rp.tackle = 1; if (tr.has('staysonfeet') && !rp.tackle) rp.tackle = -1;
  rp.track = Math.max(0, Math.min(1, rp.track)); rp.stayUp = Math.max(0, Math.min(1, rp.stayUp));
  return rp;
}
/** Player instructions and traits that act in possession (moved here from the engine's assignSlot). */
function applyIpPI(rp, pi, tr) {
  const c = (v, a, b) => Math.max(a, Math.min(b, v));
  if (pi.shoot) rp.shoot *= pi.shoot > 0 ? 1.35 : 0.65;
  if (pi.dribble) rp.dribble *= pi.dribble > 0 ? 1.35 : 0.65;
  if (pi.cross) rp.cross *= pi.cross > 0 ? 1.4 : 0.6;
  if (pi.risk) rp.risk *= pi.risk > 0 ? 1.3 : 0.75;
  if (pi.forward) { rp.push += pi.forward * 6; rp.rest = c(rp.rest - pi.forward * 0.3, 0, 1); }
  if (pi.wide) rp.width = c(rp.width + pi.wide * 0.5, -1, 1);
  if (pi.runs) rp.run = c(rp.run + pi.runs * 0.35, 0, 1.2);
  if (pi.roam) rp.roam = c(rp.roam + pi.roam * 0.5, 0, 1.2);
  if (pi.cutIn > 0) { rp.inside = Math.max(rp.inside, 0.85); rp.width = Math.min(rp.width, 0.5); } else if (pi.cutIn < 0) { rp.inside = 0; rp.width = Math.max(rp.width, 0.85); rp.cross *= 1.15; }
  rp.channels = pi.channels ? 1 : 0; if (pi.channels) rp.run = Math.max(rp.run, 0.5);
  if (pi.holdUp) { rp.hold = Math.max(rp.hold, 0.8); rp.run *= 0.6; }
  rp.crossTgt = pi.crossTgt || '';
  rp.flair = pi.flair ? 1 : 0; if (pi.flair) { rp.risk *= 1.15; rp.dribble *= 1.15; }
  if (tr.has('runsbehind')) rp.run += 0.25; if (tr.has('longshots')) rp.long = Math.max(rp.long, 1.6);
  if (tr.has('cutsinside')) rp.inside = Math.max(rp.inside, 0.7); if (tr.has('killerballs')) rp.risk *= 1.2;
  if (tr.has('dwells')) rp.dwell = 1;
  if (tr.has('runswithball')) rp.dribble *= 1.2; if (tr.has('hugsline')) rp.width = Math.max(rp.width, 0.6);
  if (tr.has('getsforward')) rp.push += 3; if (tr.has('staysback')) { rp.push -= 3; rp.rest = Math.max(rp.rest, 0.6); }
  if (tr.has('poacher')) { rp.push += 2; rp.long *= 0.8; } if (tr.has('playslong')) rp.risk *= 1.1; if (tr.has('playsshort')) rp.risk *= 0.92;
}

/**
 * Private migration adjustment: the difference between the legacy roleParams of (role, duty) and the base params of the
 * mapped IP/OOP pair, so that a migrated legacy tactic reproduces the old numeric behaviour (§1.5 regression gate).
 * The legacy "stay up" rule (ST with track < 0.3) is folded in as stayUp.
 */
export function legacyAdj(role, duty, ip, oop, oopG) {
  const L0 = roleParams(role, duty); const I = ipBase(ip), O = oopBase(oop);
  const legacy = { ...L0, tackle: 0, long: 1, stayUp: oopG === 'ST' && L0.track < 0.3 ? 1 : 0 };
  const now = { ...I, press: O.press, track: O.track, tackle: O.tackle, stayUp: O.stayUp };
  const adj = {};
  for (const k of ADJ_FIELDS) { const d = (legacy[k] ?? 0) - (now[k] ?? 0); if (Math.abs(d) > 1e-9) adj[k] = Math.round(d * 1000) / 1000; }
  if (role === 'trq') adj.react = 0.15;
  return adj;
}

// ───────────────────────── suitability ─────────────────────────
const scaleTM = (o) => { const r = { ...o }; if (r.tck) r.tck *= 0.3; if (r.mar) r.mar *= 0.3; return r; };
/** Attribute profiles per phase and slot group. */
export const KEY_PHASE = {
  ip: Object.fromEntries(Object.entries(KEY).map(([g, w]) => [g, scaleTM(w)])),
  oop: {
    GK: { one: 2, ref: 2, cmd: 1.5, aer: 1.5, pos: 1.5, han: 1, com: 1, con: 0.5 },
    CB: { mar: 2, tck: 2, pos: 2, hea: 1.5, jum: 1.5, ant: 1.5, str: 1, con: 1, pac: 1 },
    FB: { pos: 1.5, tck: 1.5, mar: 1.5, pac: 1.5, ant: 1, wor: 1, con: 1, acc: 0.8 },
    DM: { pos: 2, tck: 1.5, ant: 1.5, wor: 1.5, tea: 1, sta: 1, mar: 1, dec: 1 },
    WM: { wor: 2, sta: 1.5, tea: 1.2, pos: 1, pac: 1, tck: 0.8, mar: 0.8, ant: 0.8 },
    AM: { wor: 1.5, sta: 1.2, tea: 1.2, ant: 1, pos: 0.8, agg: 0.8, pac: 0.8 },
    ST: { wor: 1.5, sta: 1.2, agg: 1, acc: 1, ant: 1, pac: 1, tea: 0.8 },
  },
};
KEY_PHASE.oop.WB = KEY_PHASE.oop.FB; KEY_PHASE.oop.CM = KEY_PHASE.oop.DM; KEY_PHASE.oop.W = KEY_PHASE.oop.WM;

/**
 * Suitability 0..20 of a player for a role in one phase (position fit included).
 * @param {{at:Record<string,number>,pos:string[]}} pl @param {string} g @param {string} roleId @param {'ip'|'oop'} phase
 */
export function roleRatingPhase(pl, g, roleId, phase) {
  const R = (phase === 'oop' ? OOP_ROLES : IP_ROLES)[roleId];
  const w = { ...(KEY_PHASE[phase]?.[g] || {}) }; const rk = R?.key || {};
  for (const k in rk) w[k] = (w[k] || 0) + rk[k];
  let s = 0, n = 0; for (const k in w) { if (!w[k]) continue; s += (pl.at?.[k] ?? 10) * w[k]; n += w[k]; }
  return (n ? s / n : 10) * (0.55 + 0.45 * posFit(pl.pos, g));
}
/**
 * Combined slot suitability 0..20: 0.55 IP + 0.45 OOP (GK 0.5 / 0.5).
 * @param {*} pl @param {SlotDef} oopDef @param {SlotDef} ipDef @param {{ip:string,oop:string}} slot
 */
export function slotRating(pl, oopDef, ipDef, slot) {
  const wi = oopDef.g === 'GK' ? 0.5 : 0.55;
  return wi * roleRatingPhase(pl, ipDef.g, slot.ip, 'ip') + (1 - wi) * roleRatingPhase(pl, oopDef.g, slot.oop, 'oop');
}
/**
 * Stars 0..5 in half steps (the UI formula). `r` is a slotRating of world players (attribute scale 2, where a top Süper Lig
 * star's key attributes are 14–17); `scale` 1 is for engine-scale ratings. Scale 2 maps back with 1.5·r − 3 (see adapt.js).
 */
export const ratingStars = (r, scale = 2) => { const v = scale >= 2 ? 1.5 * r - 3 : r; return Math.max(0, Math.min(5, Math.round(((v - 6) / 2.4) * 2) / 2)); };

// ───────────────────────── player instruction phases and locks ─────────────────────────
/** Phase of each player-instruction key (UI tab). */
export const PI_PHASE = { shoot: 'ip', dribble: 'ip', cross: 'ip', risk: 'ip', forward: 'ip', wide: 'ip', runs: 'ip', roam: 'ip', cutIn: 'ip', channels: 'ip', holdUp: 'ip', crossTgt: 'ip', flair: 'ip',
  press: 'oop', tackle: 'oop', tight: 'oop', markPos: 'oop' };
/** Instruction values a role forbids: {roleId: {piKey: [values]}}. */
export const ROLE_PI_LOCK = {
  i_ifb: { wide: [1], cutIn: [-1] }, i_sfb: { forward: [1], runs: [1] }, i_ofb: { forward: [-1], wide: [-1] }, i_wb: { forward: [-1], wide: [-1] },
  i_anc: { forward: [1], roam: [1] }, i_hb: { forward: [1], roam: [1] }, i_cb: { forward: [1], dribble: [1] }, i_w: { wide: [-1], cutIn: [1] },
  i_if: { wide: [1], cutIn: [-1] }, i_iw: { cutIn: [-1] }, i_wp: { wide: [1] }, i_hw: { wide: [1] }, i_p: { roam: [1], holdUp: [1] },
  i_af: { holdUp: [1] }, i_f9: { forward: [1] }, i_dlf: { forward: [1] }, i_fr: { roam: [-1] },
  o_stp: { press: [-1] }, o_wpr: { press: [-1] }, o_amh: { press: [-1] }, o_bwm: { press: [-1] }, o_fbp: { press: [-1] },
  o_scr: { press: [1] }, o_sth: { press: [1] }, o_whi: { press: [1] }, o_sts: { press: [1] }, o_cbs: { tackle: [-1] },
};
/** Is a player instruction value allowed for this slot's IP/OOP roles? */
export function piLocked(key, value, ipId, oopId) {
  const ph = PI_PHASE[key]; const id = ph === 'oop' ? oopId : ipId;
  return !!ROLE_PI_LOCK[id]?.[key]?.includes(value);
}

// ───────────────────────── slot mapping (OOP slot → IP slot) ─────────────────────────
const INF = 1e6;
function mapCost(o, i) {
  const dd = Math.abs(o.d - i.d), dl = Math.abs(o.l - i.l);
  if (dd > 0.75 || dl > 1.0) return INF;
  let c = 2 * dd * dd + dl * dl;
  if (Math.sign(o.l) * Math.sign(i.l) < 0 && Math.abs(i.l) > 0.3) c += 3;
  if (!(ALLOWED_IP_GROUP[o.g] || []).includes(i.g)) c += 1.5;
  // keep-the-job preference (added to the note's formula: without it the pure distance term turns 4-2-3-1 → 3-2-5 into
  // "CB steps into midfield, DM into the half-space" instead of the documented "right back inverts")
  if (o.g !== i.g && !((o.g === 'WM' || o.g === 'W') && (i.g === 'WM' || i.g === 'W'))) c += 0.5;
  return c;
}
/** Hungarian method (min cost, square matrix). Returns assignment col for each row. */
function hungarian(C) {
  const n = C.length; const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const minv = new Array(n + 1).fill(Infinity); const used = new Array(n + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) if (!used[j]) {
        const cur = C[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j] - 1e-12) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta - 1e-12) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = new Array(n).fill(-1); for (let j = 1; j <= n; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}
/**
 * Map each OOP slot to an IP slot. GK → GK; the other 10 by min-cost assignment (§1.3). `fixed` pins user swaps.
 * @param {SlotDef[]} oopDefs @param {SlotDef[]} ipDefs @param {Record<number,number>} [fixed] {oopIndex: ipIndex}
 * @returns {number[]|null} ipIndex per oopIndex (null if no valid mapping exists)
 */
export function mapSlots(oopDefs, ipDefs, fixed = {}) {
  const n = oopDefs.length; if (n !== ipDefs.length) return null;
  const gO = oopDefs.findIndex((s) => s.g === 'GK'), gI = ipDefs.findIndex((s) => s.g === 'GK');
  const out = new Array(n).fill(-1); out[gO] = gI;
  const usedI = new Set([gI]);
  for (const [ko, ki] of Object.entries(fixed || {})) {
    const o = +ko, i = +ki; if (o === gO || i === gI || !(o >= 0 && o < n && i >= 0 && i < n) || usedI.has(i) || out[o] >= 0) continue;
    if (mapCost(oopDefs[o], ipDefs[i]) >= INF) continue;
    out[o] = i; usedI.add(i);
  }
  const rows = [], cols = [];
  for (let o = 0; o < n; o++) if (out[o] < 0) rows.push(o);
  for (let i = 0; i < n; i++) if (!usedI.has(i)) cols.push(i);
  // tiny index-based tie-break keeps the result deterministic and stable
  const C = rows.map((o, a) => cols.map((i, b) => mapCost(oopDefs[o], ipDefs[i]) + 1e-7 * Math.abs(a - b)));
  const as = hungarian(C);
  for (let a = 0; a < rows.length; a++) { const i = cols[as[a]]; if (C[a][as[a]] >= INF) return null; out[rows[a]] = i; }
  return out;
}

// ───────────────────────── lanes (§3B) ─────────────────────────
export const LANES = ['LW', 'LH', 'C', 'RH', 'RW'];
export const ZONES = ['Z1', 'Z2', 'Z3', 'Z4'];
const LI = { LW: 0, LH: 1, C: 2, RH: 3, RW: 4 };
/** Lane index from a team-frame lateral offset ay − CY. */
export const laneOf = (dy) => (dy < -18 ? 0 : dy < -6 ? 1 : dy <= 6 ? 2 : dy <= 18 ? 3 : 4);
/** Zone index from team-frame ax (box only when central). */
export const zoneOf = (ax, dy) => (ax < 35 ? 0 : ax < 70 ? 1 : ax < 88 || Math.abs(dy) >= 20 ? 2 : 3);
/** Resolve a relative lane (W, H, C, oH, oW) for side s (−1 left, +1 right, 0 centre → split). @returns {[number, number][]} [laneIdx, share] */
function resolveLane(rel, s) {
  if (rel === 'C') return [[2, 1]];
  const own = rel === 'W' || rel === 'H'; const wide = rel === 'W' || rel === 'oW';
  if (!s) return wide ? [[0, 0.5], [4, 0.5]] : [[1, 0.5], [3, 0.5]];
  const side = own ? s : -s;
  return [[wide ? (side < 0 ? 0 : 4) : (side < 0 ? 1 : 3), 1]];
}
/** Parse occupancy cells into [lane, zone, w] for side s. Hold cells split w over all cells; run cells split over lanes only. */
function cells(list, s, run) {
  const out = [];
  for (const str of list || []) {
    const [ln, zn, ws] = str.split(' '); const w = ws ? +ws : 1;
    const zs = zn.includes('-') ? (() => { const [a, b] = zn.split('-').map((z) => +z.slice(1) - 1); const r = []; for (let z = a; z <= b; z++) r.push(z); return r; })() : [+zn.slice(1) - 1];
    const ls = ln.split('/');
    for (const l of ls) for (const [li, sh] of resolveLane(l, s)) for (const z of zs) out.push([li, z, w * sh / ls.length / (run ? 1 : zs.length)]);
  }
  return out;
}
const grid = () => LANES.map(() => [0, 0, 0, 0]);
const sideOfL = (l) => (l < -0.12 ? -1 : l > 0.12 ? 1 : 0);

/**
 * Static lane occupancy, conflicts (K1–K7) and synergies (S1–S4) of a v2 tactic (§3B).
 * @param {*} t normalised v2 tactic (slots[].ip/oop/ipSlot, formation, ipFormation, focus)
 * @returns {{O:{build:number[][],final:number[][]}, R:number[][], conflicts:{id:string,side:number,k:number}[], synergies:{id:string,side:number}[], per:Object[]}}
 */
export function laneStatic(t) {
  const oopDefs = FORMATIONS[t.formation] || FORMATIONS['4-2-3-1'];
  const ipDefs = IP_FORMATIONS[t.ipFormation || t.formation] || oopDefs;
  const O = { build: grid(), final: grid() }, R = grid();
  const per = [];
  (t.slots || []).forEach((u, i) => {
    const so = oopDefs[i]; if (!so || so.g === 'GK') return;
    const si = ipDefs.find((d) => d.slot === u.ipSlot) || ipDefs[i] || so;
    const R0 = IP_ROLES[u.ip]; if (!R0) return;
    per.push({ i, ip: u.ip, oop: u.oop, s: sideOfL(si.l), sdI: si, sdO: so });
  });
  // a wide-moving CM only takes the flank when nobody else owns it
  const flankOwner = (s, me) => per.some((q) => q !== me && q.s === s && (IP_ROLES[q.ip].lane === 'flank' && !IP_ROLES[q.ip].soleFlank));
  const pc = new Map();
  for (const q of per) {
    const Rr = IP_ROLES[q.ip]; let occD = Rr.occ;
    if (Rr.soleFlank && flankOwner(q.s, q)) occD = { build: Rr.occ.build, final: ['H Z2'], run: [] };
    const cb = cells(occD.build, q.s, false), cf = cells(occD.final, q.s, false), cr = cells(occD.run, q.s, true);
    for (const [l, z, w] of cb) O.build[l][z] += w;
    for (const [l, z, w] of cf) O.final[l][z] += w;
    for (const [l, z, w] of cr) R[l][z] += w;
    pc.set(q, { cb, cf, cr });
  }
  const conflicts = [], synergies = [];
  const sides = [-1, 1]; const wl = (s) => (s < 0 ? 0 : 4);
  const focus = t.focus || 'mixed';
  const focMul = (id, s) => (focus === 'left' && s < 0) || (focus === 'right' && s > 0) ? 1.5 : focus === 'centre' && (id === 'K2' || id === 'K3') ? 1.3 : 1;
  for (const s of sides) {
    const L = wl(s);
    const contrib = per.filter((q) => q.s === s).map((q) => { const c = pc.get(q); return c.cf.filter(([l, z]) => l === L && z === 2).reduce((a, x) => a + x[2], 0) + c.cr.filter(([l, z]) => l === L && z === 2).reduce((a, x) => a + x[2], 0); });
    const sum = O.final[L][2] + R[L][2];
    const owners = contrib.filter((x) => x >= 0.3).length;
    if (sum >= 2.1 && owners >= 2) conflicts.push({ id: 'K1', side: s, k: Math.min(1, Math.max(0, (sum - 1.2) / 1.0)) });
    if (sum < 0.45) conflicts.push({ id: 'K2', side: s, k: 1 - sum / 0.45 });
  }
  // K3: two playmakers/droppers in the same cell
  const pm = per.filter((q) => (IP_ROLES[q.ip].playmaker || 0) >= 0.8 || (IP_ROLES[q.ip].drop || 0) >= 7);
  let k3 = 0;
  for (let a = 0; a < pm.length; a++) for (let b = a + 1; b < pm.length; b++) for (const ph of ['cb', 'cf']) {
    const A = grid(), B = grid();
    for (const [l, z, w] of pc.get(pm[a])[ph]) A[l][z] += w;
    for (const [l, z, w] of pc.get(pm[b])[ph]) B[l][z] += w;
    for (let l = 0; l < 5; l++) for (let z = 0; z < 4; z++) if (A[l][z] > 0 && B[l][z] > 0 && A[l][z] + B[l][z] >= 1.4) k3 = Math.max(k3, Math.min(1, 0.5 + (A[l][z] + B[l][z] - 1.4) / 1.2));
  }
  if (k3 > 0) conflicts.push({ id: 'K3', side: 0, k: k3 });
  // K4: box presence
  let box = 0; for (const l of [1, 2, 3]) box += O.final[l][3] + R[l][3];
  if (box < 1.2) conflicts.push({ id: 'K4', side: 0, k: 1 - box / 1.2 });
  // K5: runs in behind
  let runSum = 0; for (const q of per) { const r = IP_ROLES[q.ip].run; if (r && (r.type === 'behind' || r.type === 'channel')) runSum += r.rate; }
  if (runSum < 0.6) conflicts.push({ id: 'K5', side: 0, k: 1 - runSum / 0.6 });
  // K6: both full-backs high without width cover
  const fbs = per.filter((q) => q.sdO.g === 'FB' || q.sdO.g === 'WB');
  const high = (q) => !!IP_ROLES[q.ip].high;
  const nCB = per.filter((q) => q.sdI.g === 'CB').length + (per.some((q) => q.ip === 'i_hb') ? 1 : 0);
  const cover = per.some((q) => q.ip === 'i_sfb') || nCB >= 3 || per.some((q) => (q.sdO.g === 'DM' || q.sdO.g === 'CM') && q.oop === 'o_wcv');
  if (sides.every((s) => fbs.some((q) => q.s === s && high(q))) && !cover) conflicts.push({ id: 'K6', side: 0, k: 1 });
  // K7: focus pointed at a crowded/empty flank
  for (const c of conflicts) { const f = focMul(c.id, c.side); if (f > 1 && (c.id === 'K1' || c.id === 'K2')) { if (focus !== 'centre') conflicts.push({ id: 'K7', side: c.side, k: c.k }); } c.mul = f; }
  // synergies
  for (const s of sides) {
    const on = per.filter((q) => q.s === s);
    const has = (ids, grp) => on.some((q) => ids.includes(q.ip) && (!grp || grp.includes(q.sdO.g)));
    if (has(['i_w', 'i_wm']) && has(['i_ufb', 'i_ifb', 'i_pwb'], ['FB', 'WB'])) synergies.push({ id: 'S1', side: s });
    if (has(['i_if', 'i_iw', 'i_hw', 'i_wp']) && has(['i_ofb', 'i_wb'], ['FB', 'WB'])) synergies.push({ id: 'S2', side: s });
  }
  if (per.some((q) => q.ip === 'i_f9' || q.ip === 'i_dlf') && per.filter((q) => ['i_if', 'i_hw', 'i_ss', 'i_cf', 'i_box'].includes(q.ip)).length >= 2) synergies.push({ id: 'S3', side: 0 });
  // S3 leaves both wings to the full-backs. Measured (balance round): even overlapping full-backs do not give the
  // shape back its crosses (the box is empty when the false 9 drops), so a side with no wide forward gets a K2
  // warning. warnOnly: the UI shows it, the engine does not apply the runtime K2 effects (it already plays the gap).
  if (synergies.some((x) => x.id === 'S3')) for (const s of sides) {
    if (conflicts.some((c) => c.id === 'K2' && c.side === s)) continue;
    const wideFb = fbs.some((q) => q.s === s && ['i_ofb', 'i_wb'].includes(q.ip)), halfFb = fbs.some((q) => q.s === s && q.ip === 'i_fb');
    const wideFw = per.some((q) => q.s === s && ['i_w', 'i_wm', 'i_wp', 'i_wb'].includes(q.ip));
    if (!wideFw) conflicts.push({ id: 'K2', side: s, k: wideFb ? 0.4 : halfFb ? 0.6 : 0.8, mul: focMul('K2', s), why: 'S3', warnOnly: true });
  }
  const hiS = sides.filter((s) => fbs.some((q) => q.s === s && high(q))), stS = sides.filter((s) => fbs.some((q) => q.s === s && ['i_sfb', 'i_ifb'].includes(q.ip)));
  if (hiS.length === 1 && stS.length === 1 && hiS[0] !== stS[0]) synergies.push({ id: 'S4', side: hiS[0] });
  return { O, R, conflicts, synergies, per: per.map((q) => ({ i: q.i, ip: q.ip, oop: q.oop, side: q.s })) };
}

/** Turkish UI text for lane conflicts and synergies (side placeholder: {yan} = Sol/Sağ). */
export const LANE_META = {
  K1: { name: 'Kanat sıkışması', msg: '{yan} kanatta iki oyuncu aynı koridora koşuyor: birbirlerinin yolunu kapatırlar.', fix: 'Beki İçeriden bindiren beke ya da kanadı Ters kanada çevir.' },
  K2: { name: 'Boş kanat', msg: '{yan} kanat boş: hücum daralır, orta gelmez.', fix: 'Kanadı Açık kanada ya da beki Bindiren beke çevir.',
    msgS3: 'Sahte 9 ve iki içe kat eden kanatla {yan} kanatta genişlik yok: orta gelmez, ceza sahası boş kalır.', fixS3: 'Bir kanadı Açık kanada, on numarayı Gölge forvete çevir: sahte 9 koşucularını korur, ceza sahası boş kalmaz.' },
  K3: { name: 'Aynı bölgede iki oyun kurucu', msg: 'İki oyun kurucu aynı yere geliyor.', fix: 'Birini koşu yapan bir role çevir.' },
  K4: { name: 'Boş ceza sahası', msg: 'Ceza sahasına giren yok.', fix: 'Forveti Fırsatçı golcüye ya da on numarayı Gölge forvete çevir.' },
  K5: { name: 'Arkaya koşan yok', msg: 'Savunma arkasına koşan yok; rakip çizgisini rahatça yükseltir.', fix: 'Forveti Arkaya koşan forvetine çevir.' },
  K6: { name: 'Açık bek arkası', msg: 'İki bek de yükseliyor: kontrada kanatlar açık.', fix: 'Bir beki Geride kalan beke ya da ön liberonun savunma rolünü Kenarı kapatan orta sahaya çevir.' },
  K7: { name: 'Odak boşa gidiyor', msg: '{yan} tarafa yükleniyoruz ama orada genişlik yok.', fix: 'Hücum yönünü karışık yap.' },
  S1: { name: 'Açık kanat ve içeriden bek', msg: '{yan} bekin içeriden koşusu açık kanatla iyi çalışır.' },
  S2: { name: 'İçe kat eden kanat ve bindiren bek', msg: '{yan} kanat içeri girince bek dışarıdan bindirir.' },
  S3: { name: 'Sahte 9 ve koşucular', msg: 'Geri gelen forvet stoperi çekince koşucular boşluğu kullanır. Kanatlar içeri girdiği için genişlik yalnız beklerden gelir; en az bir açık kanat iyi olur.' },
  S4: { name: 'Dengeli bekler', msg: 'Bir bek yükselirken diğeri geride: kontrada kanat korunur.' },
};

// ───────────────────────── presets (§6.3) ─────────────────────────
/**
 * Shared by the AI and the UI. roles: {oopSlotCode: [ipRole, oopRole, ipSlotCode?]}; missing slots get the defaults.
 * Documented deviations from the design note (each avoids a lane conflict the note's own rules would flag, or a role that
 * is invalid for the slot group): "Kanat oyunu" full-backs underlap (i_ufb; i_ofb beside touchline wingers is K1), its
 * second CM is i_cm + o_wcv (i_anc is DM-only) and the second striker is i_af (K5 with i_p); "Önde pres" full-backs are
 * i_fb (i_ofb ×2 with i_w ×2 is K1 on both flanks plus K6); "Bekler içeride" uses i_hs, which also accepts AM slots.
 */
export const PRESETS = [
  { id: 'dengeli', name: 'Dengeli', oop: '4-2-3-1', ip: '4-2-3-1', roles: {}, tags: ['Dengeli', 'Esnek', 'Az risk'], cost: '' },
  { id: 'pozisyon', name: 'Pozisyon oyunu', oop: '4-3-3', ip: '3-2-5',
    roles: { DL: ['i_wcb', 'o_fbd', 'DCL'], DCL: ['i_bpd', 'o_cbz', 'DC'], DCR: ['i_cb', 'o_cbz', 'DCR'], DR: ['i_anc', 'o_fbd', 'DMR'], DM: ['i_dlp', 'o_scr', 'DML'],
      MCL: ['i_hw', 'o_mz', 'AMCL'], MCR: ['i_hw', 'o_bwm', 'AMCR'], AML: ['i_w', 'o_wtr', 'AML'], AMR: ['i_w', 'o_wtr', 'AMR'], ST: ['i_st', 'o_sts', 'ST'] },
    tags: ['Topa sahip olma', 'İç koridorlar', 'Kurulumda 3\'lü'], cost: 'Top kaybında sağ bek merkezden döner' },
  { id: 'bekler-iceride', name: 'Bekler içeride', oop: '4-1-4-1', ip: '2-3-5',
    roles: { DL: ['i_anc', 'o_fbd', 'DML'], DCL: ['i_cb', 'o_cbz', 'DCL'], DCR: ['i_cb', 'o_cbz', 'DCR'], DR: ['i_anc', 'o_fbd', 'DMR'], DM: ['i_dlp', 'o_scr', 'DM'],
      ML: ['i_w', 'o_wtr', 'AML'], MCL: ['i_hs', 'o_mz', 'AMCL'], MCR: ['i_hs', 'o_mz', 'AMCR'], MR: ['i_w', 'o_wtr', 'AMR'], ST: ['i_af', 'o_stp', 'ST'] },
    tags: ['Merkezde üstünlük', 'Kontraya karşı kalkan', 'Beşli hücum hattı'], cost: 'Kanatlar tamamen açık kalabilir' },
  { id: 'onde-pres', name: 'Önde pres', oop: '4-3-3', ip: '4-3-3',
    roles: { DL: ['i_fb', 'o_fbp'], DR: ['i_fb', 'o_fbp'], DCL: ['i_cb', 'o_cbs'], DCR: ['i_cb', 'o_cbz'], DM: ['i_anc', 'o_scr'], MCL: ['i_cm', 'o_bwm'], MCR: ['i_cm', 'o_mz'],
      AML: ['i_w', 'o_wpr'], AMR: ['i_w', 'o_wpr'], ST: ['i_st', 'o_stp'] },
    tac: { press: 3, engage: 3, line: 3, cpress: true },
    tags: ['Önde top kazanma', 'Kısa kontra', 'Rakibe nefes yok'], cost: 'Kondisyon ve faul; çizgi arkası açık; tekniği iyi rakibe karşı zor' },
  { id: 'kanat', name: 'Kanat oyunu', oop: '4-4-2', ip: '4-4-2',
    roles: { DL: ['i_ufb', 'o_fbd'], DR: ['i_ufb', 'o_fbd'], ML: ['i_w', 'o_wtr'], MR: ['i_w', 'o_wtr'], MCL: ['i_box', 'o_mz'], MCR: ['i_cm', 'o_wcv'], STL: ['i_tm', 'o_sts'], STR: ['i_af', 'o_sth'] },
    tags: ['Orta', 'Hedef forvet', 'Kanatta 2\'ye 1'], cost: 'Merkezde sayıca azız' },
  { id: 'blok-kontra', name: 'Blok ve kontra', oop: '4-4-1-1', ip: '4-2-3-1',
    roles: { DL: ['i_fb', 'o_fbd'], DR: ['i_fb', 'o_fbd'], DCL: ['i_cb', 'o_cbz'], DCR: ['i_cb', 'o_cbz'], ML: ['i_w', 'o_wtr', 'AML'], MR: ['i_w', 'o_wtr', 'AMR'], MCL: ['i_anc', 'o_mz', 'DML'], MCR: ['i_dlp', 'o_mz', 'DMR'],
      AMC: ['i_am', 'o_amd', 'AMC'], ST: ['i_af', 'o_sth', 'ST'] },
    tac: { engage: 1, line: 2, counter: true, direct: 3 },
    tags: ['Kompakt blok', 'Hızlı kontra', 'Arkaya top'], cost: 'Topa az sahip oluruz; öndeki hıza bağlı' },
  { id: 'hizli-kontra', name: 'Hızlı kontra', oop: '4-4-2', ip: '4-4-2',
    roles: { DL: ['i_fb', 'o_fbd'], DR: ['i_fb', 'o_fbd'], DCL: ['i_cb', 'o_cbz'], DCR: ['i_cb', 'o_cbc'], ML: ['i_if', 'o_whi'], MR: ['i_w', 'o_wtr'], MCL: ['i_dlp', 'o_scr'], MCR: ['i_box', 'o_mz'], STL: ['i_af', 'o_sth'], STR: ['i_cf', 'o_std'] },
    tac: { counter: true, direct: 3, tempo: 3, engage: 2, line: 2 },
    tags: ['Top kazanınca dikine', 'Arkaya koşan forvet', 'Bir kanat kontra için bekler'], cost: 'Topa az sahip oluruz; bekleyen kanadın arkası açık' },
  { id: 'uclu', name: 'Üçlü savunma', oop: '5-4-1', ip: '3-4-2-1',
    roles: { WBL: ['i_wb', 'o_fbd', 'WBL'], WBR: ['i_wb', 'o_fbd', 'WBR'], DCL: ['i_wcb', 'o_cbz', 'DCL'], DC: ['i_cb', 'o_cbz', 'DC'], DCR: ['i_wcb', 'o_cbz', 'DCR'],
      ML: ['i_hw', 'o_wtr', 'AML'], MR: ['i_hw', 'o_wtr', 'AMR'], MCL: ['i_dlp', 'o_scr', 'MCL'], MCR: ['i_box', 'o_mz', 'MCR'], ST: ['i_tm', 'o_sth', 'ST'] },
    tags: ['Beşli savunma', 'Kanat bekler', 'Hedef forvet'], cost: 'Kanat bekler çok koşar' },
  { id: '352-kontra', name: 'Üçlü stoper, iki forvet', oop: '5-3-2', ip: '3-5-2',
    roles: { WBL: ['i_wb', 'o_fbd'], WBR: ['i_wb', 'o_fbd'], DCL: ['i_cb', 'o_cbz'], DC: ['i_cb', 'o_cbc'], DCR: ['i_cb', 'o_cbz'], MCL: ['i_box', 'o_mz'], MC: ['i_dlp', 'o_scr'], MCR: ['i_cm', 'o_bwm'],
      STL: ['i_af', 'o_sth'], STR: ['i_tm', 'o_std'] },
    tac: { counter: true, direct: 3, engage: 2, line: 2 },
    tags: ['Beşli savunma', 'İki forvet', 'Kanat bekler bindirir'], cost: 'Kanat bekler yorulursa kanatlar açılır' },
  { id: '343-hucum', name: 'Üçlü savunma, üç forvet', oop: '3-4-3', ip: '3-4-3',
    roles: { WBL: ['i_wb', 'o_fbp'], WBR: ['i_wb', 'o_fbp'], MCL: ['i_box', 'o_bwm'], MCR: ['i_dlp', 'o_scr'], AML: ['i_if', 'o_wpr'], AMR: ['i_if', 'o_wpr'], ST: ['i_af', 'o_stp'] },
    tac: { press: 3, engage: 3, line: 3 },
    tags: ['Önde üç forvet', 'Kanat bekler yüksekte', 'Üçlü stoper'], cost: 'Stoperlerin yanı boş; hızlı kanatlara karşı risk' },
  { id: '532-blok', name: 'Beşli blok', oop: '5-3-2', ip: '5-3-2',
    roles: { DC: ['i_ccb', 'o_cbc'], MCL: ['i_cm', 'o_wcv'], MCR: ['i_cm', 'o_wcv'], STL: ['i_tm', 'o_sts'], STR: ['i_af', 'o_sth'] },
    tac: { engage: 1, line: 1, counter: true },
    tags: ['Ceza sahası önünde beşli', 'Uzun topla çıkış', 'Az boşluk'], cost: 'Topa çok az sahip oluruz; gol bulmak zor' },
  { id: '4141-orta', name: 'Orta blok', oop: '4-1-4-1', ip: '4-3-3',
    roles: { DM: ['i_anc', 'o_scr'], MCL: ['i_box', 'o_mz'], MCR: ['i_cm', 'o_bwm'], ML: ['i_w', 'o_wtr'], MR: ['i_w', 'o_wtr'] },
    tac: { engage: 2, line: 2 },
    tags: ['Önde dörtlü orta saha', 'Merkez kapalı', 'Top bizdeyken 4-3-3'], cost: 'Tek forvet yalnız kalabilir' },
  { id: '4312-elmas', name: 'Elmas orta saha', oop: '4-3-1-2', ip: '4-3-1-2',
    roles: { DL: ['i_ofb', 'o_fbd'], DR: ['i_fb', 'o_fbd'], DM: ['i_dlp', 'o_scr'], MCL: ['i_box', 'o_mz'], MCR: ['i_cm', 'o_bwm'], AMC: ['i_am', 'o_amd'], STL: ['i_af', 'o_sth'], STR: ['i_cf', 'o_std'] },
    tags: ['Merkezde üstünlük', 'İki forvet', 'Sol bek bindirir'], cost: 'Kanatlarda sayıca azız' },
  { id: '3421-sahip', name: 'Üçlü stoper, iki on numara', oop: '3-4-2-1', ip: '3-2-4-1',
    roles: { DCL: ['i_bpd', 'o_cbz'], DCR: ['i_bpd', 'o_cbz'], MCL: ['i_dlp', 'o_scr'], MCR: ['i_cm', 'o_mz'], AML: ['i_am', 'o_amp'], AMR: ['i_am', 'o_amp'], ST: ['i_af', 'o_stp'] },
    tags: ['Topa sahip olma', 'Arada iki on numara', 'Pas veren stoperler'], cost: 'Kanat bekler çok koşar; kontraya açık' },
  { id: '4222-kontra', name: 'Dört hücumcu', oop: '4-4-2', ip: '4-2-2-2',
    roles: { ML: ['i_am', 'o_wtr'], MR: ['i_am', 'o_wtr'], MCL: ['i_anc', 'o_scr'], MCR: ['i_dlp', 'o_mz'], STL: ['i_af', 'o_sth'], STR: ['i_cf', 'o_std'] },
    tac: { counter: true, direct: 3, tempo: 3 },
    tags: ['Top kazanınca dört kişi hücumda', 'Kanatlar içeri girer', 'Hızlı geçiş'], cost: 'Genişlik yalnız beklerden; orta saha ince' },
];

/**
 * Build the v2 slot list of a preset (pids are kept from `prev` when the player stays in the same OOP slot code).
 * @returns {{formation:string, ipFormation:string|null, slots:Object[], tac:Object}} (tac: the preset's team instructions, to apply on top)
 */
export function presetSlots(id, prev = []) {
  const P = PRESETS.find((x) => x.id === id) || PRESETS[0];
  const oopDefs = FORMATIONS[P.oop], ipDefs = IP_FORMATIONS[P.ip];
  const fixed = {};
  oopDefs.forEach((s, i) => { const r = P.roles[s.slot]; if (r && r[2]) { const j = ipDefs.findIndex((d) => d.slot === r[2]); if (j >= 0) fixed[i] = j; } });
  const map = mapSlots(oopDefs, ipDefs, fixed) || oopDefs.map((_, i) => i);
  const slots = oopDefs.map((s, i) => {
    const ipSd = ipDefs[map[i]]; const r = P.roles[s.slot] || [];
    const ip = r[0] && ipRoleOk(r[0], ipSd, ipDefs) ? r[0] : DEFAULT_IP[ipSd.g];
    const oop = r[1] && oopRoleOk(r[1], s) ? r[1] : DEFAULT_OOP[s.g];
    const old = prev.find((u) => u && u.slot === s.slot);
    return { slot: s.slot, ipSlot: ipSd.slot, ip, oop, pid: old?.pid, pi: old?.pi || {} };
  });
  return { formation: P.oop, ipFormation: P.ip === P.oop ? null : P.ip, slots, tac: { ...(P.tac || {}) } };
}

/** Role metadata for the UI (T5): Turkish names, descriptions, key attributes, groups, lanes, benefit/cost. */
export function ipRoleList() {
  return Object.values(IP_ROLES).map((R) => ({ id: R.id, name: R.name, desc: R.desc, g: R.g.slice(), key: topKeys(R.key), pros: R.pros, cons: R.cons, fam: R.fam,
    lane: R.lane || '', occ: R.occ, run: R.run ? { ...R.run } : null, locks: ROLE_PI_LOCK[R.id] || {} }));
}
export function oopRoleList() {
  return Object.values(OOP_ROLES).map((R) => ({ id: R.id, name: R.name, desc: R.desc, g: R.g.slice(), key: topKeys(R.key), pros: R.pros, cons: R.cons, fam: R.fam,
    mark: R.mark || 'zone', press: R.press ?? 1, line1: !!R.line1, stayUp: R.stayUp || 0, locks: ROLE_PI_LOCK[R.id] || {} }));
}
const topKeys = (k) => Object.entries(k || {}).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([a]) => a);
// keep the legacy table reachable for mirrors
export const LEGACY_ROLES = ROLES;

// ───────────────────────── custom shapes (drag a player to an empty spot) ─────────────────────────
/** The spots a player can be dragged to: code, depth row, side position; geometry follows the stock shapes. */
export const GRID = [
  ['DL', 0, -0.86, 'FB'], ['DCL', 0, -0.4, 'CB'], ['DC', -0.03, 0, 'CB'], ['DCR', 0, 0.4, 'CB'], ['DR', 0, 0.86, 'FB'],
  ['WBL', 0.3, -0.94, 'WB'], ['DML', 0.3, -0.27, 'DM'], ['DM', 0.28, 0, 'DM'], ['DMR', 0.3, 0.27, 'DM'], ['WBR', 0.3, 0.94, 'WB'],
  ['ML', 0.52, -0.84, 'WM'], ['MCL', 0.5, -0.36, 'CM'], ['MC', 0.43, 0, 'CM'], ['MCR', 0.5, 0.36, 'CM'], ['MR', 0.52, 0.84, 'WM'],
  ['AML', 0.88, -0.8, 'W'], ['AMCL', 0.8, -0.36, 'AM'], ['AMC', 0.76, 0, 'AM'], ['AMCR', 0.8, 0.36, 'AM'], ['AMR', 0.88, 0.8, 'W'],
  ['STL', 1, -0.22, 'ST'], ['ST', 1, 0, 'ST'], ['STR', 1, 0.22, 'ST'],
];
const GRID_ROW = (c) => Math.floor(GRID.findIndex((x) => x[0] === c) / 5);
/**
 * Shape from 10 outfield spot codes (plus the keeper): name like "3-4-3 özel", defs ordered back to front, left to right.
 * Centre pairs spread when the middle spot is empty (two centre-backs at ±0.3, not ±0.4).
 * @returns {{name:string, defs:SlotDef[]}|null}
 */
export function buildShape(codes) {
  const out = [...new Set(codes.filter((c) => c !== 'GK'))];
  if (out.length !== 10 || out.some((c) => !GRID.some((x) => x[0] === c))) return null;
  const has = new Set(out);
  const defs = GRID.filter((x) => has.has(x[0])).map(([slot, d, l, g]) => {
    let lat = l;
    if (slot === 'DCL' || slot === 'DCR') lat = Math.sign(l) * (has.has('DC') ? (has.has('DL') || has.has('DR') ? 0.42 : 0.52) : 0.3);
    if (slot === 'MCL' || slot === 'MCR') lat = Math.sign(l) * (has.has('MC') ? 0.42 : 0.27);
    if (slot === 'DML' || slot === 'DMR') lat = Math.sign(l) * (has.has('DM') ? 0.4 : 0.25);
    if (slot === 'AMCL' || slot === 'AMCR') lat = Math.sign(l) * (has.has('AMC') ? 0.42 : 0.36);
    if (slot === 'STL' || slot === 'STR') lat = Math.sign(l) * (has.has('ST') ? 0.32 : 0.2);
    let dep = d; if ((slot === 'WBL' || slot === 'WBR') && !['DL', 'DR'].some((c) => has.has(c)) && !['ML', 'MR'].some((c) => has.has(c))) dep = 0.45; // wing-backs give the width
    return S(slot, dep, lat, g);
  });
  // name by lines: wing-backs count with the midfield; wide forwards join the strikers unless a No.10 is there
  const noTen = !['AMC', 'AMCL', 'AMCR'].some((c) => has.has(c)) && ['ST', 'STL', 'STR'].some((c) => has.has(c));
  const rows = [0, 0, 0, 0, 0];
  for (const c of out) { let r = GRID_ROW(c); if (c === 'WBL' || c === 'WBR') r = 2; if (noTen && (c === 'AML' || c === 'AMR')) r = 4; rows[r]++; }
  const name = `${rows.filter((x) => x > 0).join('-')} özel`;
  return { name, defs: [S('GK', -1, 0, 'GK'), ...defs] };
}
/** Make a shape usable everywhere a formation name is looked up (engine, UI, familiarity). Idempotent. */
export function registerShape(name, defs) {
  if (!name || !Array.isArray(defs) || defs.length !== 11) return false;
  FORMATIONS[name] = defs; IP_FORMATIONS[name] = defs;
  if (!IP_FORMATION_IDS.includes(name)) IP_FORMATION_IDS.push(name);
  if (!SUGGEST_IP[name]) SUGGEST_IP[name] = [name];
  return true;
}
export const isCustomShape = (f) => / özel$/.test(String(f || ''));

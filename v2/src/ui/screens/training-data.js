// Training session library: what each session does (ETKİSİ) and what it costs (BEDELİ), in plain Turkish.
// load: 0..3 per session. Injury risk exists only when a DAY's total load is above 4 (rule from ui-v2-notes §4).
/** @type {Record<string,{n:string,cat:string,load:number,fx:string[],cost:string[],attrs?:string[]}>} */
export const SESSIONS = {
  attack: { n: 'Hücum organizasyonu', cat: 'tac', load: 2, fx: ['Bitiricilik, Topsuz oyun, Soğukkanlılık gelişir', 'Hücum rollerine uyum artar'], cost: ['Orta yük: kondisyon biraz düşer'], attrs: ['fin', 'otb', 'cmp'] },
  defence: { n: 'Savunma organizasyonu', cat: 'tac', load: 2, fx: ['Markaj, Top kapma, Pozisyon alma gelişir', 'Savunma çizgisi uyumu artar'], cost: ['Orta yük: kondisyon biraz düşer'], attrs: ['mar', 'tck', 'pos'] },
  possession: { n: 'Topa sahip olma', cat: 'tac', load: 2, fx: ['Pas, İlk dokunuş, Karar verme gelişir', 'Kısa pas oyununa uyum artar'], cost: ['Orta yük'], attrs: ['pas', 'fir', 'dec'] },
  tactical: { n: 'Taktik çalışma', cat: 'tac', load: 1, fx: ['Taktik uyumu belirgin artar', 'Yeni dizilişler daha hızlı oturur'], cost: ['Hafif yük', 'Özelliklere doğrudan katkısı yok'] },
  setpiece: { n: 'Duran top', cat: 'sp', load: 1, fx: ['Duran top uyumu artar (duran top antrenörüyle daha hızlı)', 'Korner, Serbest vuruş gelişir'], cost: ['Hafif yük'], attrs: ['cor', 'fk', 'hea'] },
  fitness: { n: 'Kondisyon', cat: 'fit', load: 3, fx: ['Dayanıklılık, Güç, Doğal kondisyon gelişir'], cost: ['Ağır yük: kondisyon belirgin düşer', 'Aynı güne başka yüklü seans konursa sakatlık riski doğar'], attrs: ['sta', 'str', 'nat'] },
  speed: { n: 'Sürat', cat: 'fit', load: 3, fx: ['Hız, Hızlanma, Çeviklik gelişir'], cost: ['Ağır yük', 'Kas sakatlığı riski diğer ağır seanslardan biraz yüksek'], attrs: ['pac', 'acc', 'agi'] },
  technique: { n: 'Teknik', cat: 'tec', load: 1, fx: ['Teknik, Dribling, İlk dokunuş gelişir'], cost: ['Hafif yük'], attrs: ['tec', 'dri', 'fir'] },
  shooting: { n: 'Şut çalışması', cat: 'tec', load: 2, fx: ['Bitiricilik, Uzaktan şut gelişir'], cost: ['Orta yük'], attrs: ['fin', 'lon'] },
  goalkeeping: { n: 'Kaleci çalışması', cat: 'tec', load: 2, fx: ['Refleks, Elle kontrol, Bire bir gelişir (yalnız kaleciler)'], cost: ['Orta yük (kaleciler için)'], attrs: ['ref', 'han', 'one'] },
  matchprep: { n: 'Maç hazırlığı', cat: 'prep', load: 1, fx: ['Rakibe göre hazırlık: 3 gün içinde maç varsa maçta küçük bir avantaj', 'Analist iyiyse etki artar'], cost: ['Hafif yük', 'Gelişime katkısı yok'] },
  light: { n: 'Hafif idman', cat: 'rec', load: 0.5, fx: ['Formu korur, maç öncesi bacakları dinç tutar'], cost: ['Çok hafif yük', 'Gelişime katkısı az'] },
  recovery: { n: 'Toparlanma', cat: 'rec', load: 0, fx: ['Kondisyon hızla toparlanır (kondisyonerle daha hızlı)', 'Sakatlık riskini azaltır'], cost: ['Gelişime katkısı yok'] },
  teambond: { n: 'Takım etkinliği', cat: 'rec', load: 0, fx: ['Takım uyumu ve moral artar'], cost: ['Gelişime katkısı yok'] },
  match: { n: 'Maç', cat: 'match', load: 4, fx: ['Maç keskinliği kazanılır'], cost: ['Maçta oynayanların kondisyonu düşer'] },
  rest: { n: 'İzin', cat: 'rec', load: 0, fx: ['Tam dinlenme, moral biraz artar'], cost: ['Gelişime katkısı yok'] },
};
export const CATS = { tac: 'Taktik', sp: 'Duran top', fit: 'Fiziksel', tec: 'Teknik', prep: 'Hazırlık', rec: 'Dinlenme', match: 'Maç' };
export const loadWord = (l) => (l >= 3 ? 'Ağır' : l >= 2 ? 'Orta' : l > 0 ? 'Hafif' : 'Yok');
/** Weekly injury risk (0..1) and the risky days with their loads. */
export function weekRisk(week, intensity = 'normal') {
  const mult = intensity === 'high' ? 1.7 : intensity === 'low' ? 0.75 : 1;
  const days = week.map((d) => d.filter(Boolean).reduce((s, k) => s + (SESSIONS[k]?.load || 0), 0));
  const risky = days.map((l, i) => ({ i, l })).filter((x) => x.l > 4);
  const p = 1 - risky.reduce((q, x) => q * (1 - Math.min(0.5, (x.l - 4) * 0.09 * mult)), 1) * (1 - 0.04 * mult);
  return { p: Math.min(0.95, p), days, risky };
}
export const INTENSITY = { low: { n: 'Hafif', fx: 'Gelişim −%16, sakatlık riski −%25, antrenman yükü −%25 (daha az yorgunluk)' }, normal: { n: 'Normal', fx: 'Temel değerler' }, high: { n: 'Yoğun', fx: 'Gelişim +%16, sakatlık riski +%70, antrenman yükü +%30 (ağır günlerde kondisyon daha çok düşer)' } };

const AREA_CAT = { attack: 'tac', defence: 'tac', tactical: 'tac', technical: 'tec', physical: 'fit', setpiece: 'sp', mental: 'rec', gk: 'tec' };
const cap = (x) => (x ? x[0].toLocaleUpperCase('tr') + x.slice(1) : x);
/** Session catalogue in the UI shape: the game's (sel.training().sessions) when present, else the local library. */
export function catalogue(t) {
  if (!t || !t.sessions) return SESSIONS;
  const out = {};
  for (const [k, s] of Object.entries(t.sessions)) {
    const a = Object.keys(s.areas || {})[0];
    out[k] = { n: s.n, cat: s.prep ? 'prep' : (s.recover || !a) ? 'rec' : (AREA_CAT[a] || 'tac'), load: s.load, fx: String(s.fx || '').split(/;\s*/).filter(Boolean).map(cap), cost: [cap(String(s.cost || ''))].filter(Boolean) };
  }
  out.match = SESSIONS.match;
  return out;
}
/** Training areas for individual focus (game: career/util AREA_ATTR keys). */
export const AREAS_TR = { attack: 'Hücum', technical: 'Teknik', defence: 'Savunma', tactical: 'Taktik', physical: 'Fiziksel', setpiece: 'Duran top', gk: 'Kalecilik', mental: 'Zihinsel' };

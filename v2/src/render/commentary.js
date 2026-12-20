/**
 * Live commentary lines for the lower-third ticker (Turkish). T1 owns the text library; until live-match lines
 * exist there, this module keeps them here and uses core/text.js `ek` for suffixes. Pure: pick() takes a seed number.
 * @module render/commentary
 */
import { ek } from '../core/text.js';
import { activeBroadcast, activeConditions, flavourLine } from './broadcast.js';

/** Country flavour after a whistle line (kick-off, half time, second half, full time) from the active broadcast profile. */
function flav(moment, txt, c) {
  const B = activeBroadcast(); if (!B) return txt;
  const x = flavourLine(moment, B, activeConditions(), { seed: c.seed || 0, derby: !!c.derby, kulup: c.team ? c.team(0) : '', rakip: c.team ? c.team(1) : '' });
  return x ? `${txt} ${x}` : txt;
}

const pick = (a, n) => a[Math.abs(Math.floor(n)) % a.length];

/**
 * One commentary line for an event, or null (most passes are silent).
 * @param {any} e normalised event (render/adapter.js contract)
 * @param {{name:(id:any)=>string, team:(side:number)=>string, score:number[], seed?:number}} c
 * @returns {{txt:string, kind:'goal'|'chance'|'card'|'whistle'|'sub'|'save'|'skill'|'n'|'big'}|null}
 */
export function lineFor(e, c) {
  const n = (id) => (id != null ? c.name(id) || '' : '');
  const s = (e.seed != null ? e.seed : Math.round((e.t || 0) * 10)) + (c.seed || 0);
  const T = (side) => c.team(side) || '';
  switch (e.type) {
    case 'goal': {
      if (e.og) return { txt: `GOL! Kendi kalesine! ${n(e.by)} talihsiz. ${T(e.side)} ${e.score[0]}-${e.score[1]}`, kind: 'goal' };
      const how = e.how === 'pen' ? 'penaltıdan' : e.how === 'header' ? 'kafayla' : e.how === 'fk' ? 'serbest vuruştan' : e.how === 'long' ? 'uzaktan' : '';
      const ast = e.ast != null ? `, ${ek(n(e.ast), 'ın')} pasında` : '';
      return { txt: `GOL! ${n(e.by)}${ast} ${how ? how + ' ' : ''}ağları sarstı! ${e.score[0]}-${e.score[1]}`, kind: 'goal' };
    }
    case 'shot':
      if (e.pen) return { txt: `${n(e.by)} topu beyaz noktaya koydu...`, kind: 'big' };
      if (e.big) return { txt: pick([`${n(e.by)} çok iyi pozisyonda!`, `${n(e.by)} vuruyor!`, `Büyük fırsat, ${n(e.by)}!`], s), kind: 'chance' };
      if (e.dist > 22) return { txt: pick([`${n(e.by)} uzaktan şansını deniyor.`, `${n(e.by)} ceza sahası dışından vurdu.`], s), kind: 'n' };
      return null;
    case 'save': {
      const k = e.kind;
      if (k === 'smother') return { txt: `${n(e.by)} ayaklara yattı, tehlikeyi önledi!`, kind: 'save' };
      if (k === 'tip') return { txt: pick([`${n(e.by)} parmak uçlarıyla kornere çeldi!`, `Harika uzanış! ${n(e.by)} topu kornere gönderdi.`], s), kind: 'save' };
      if (k === 'catch') return { txt: e.hard ? `${n(e.by)} gole izin vermedi, topu kontrol etti.` : `${n(e.by)} topu kucakladı.`, kind: e.hard ? 'save' : 'n' };
      return { txt: pick([`${n(e.by)} çeldi! Top ceza sahasında sahipsiz.`, `${n(e.by)} yumrukladı, tehlike sürüyor.`], s), kind: 'save' };
    }
    case 'miss': return e.xg > 0.25 ? { txt: pick([`İnanılmaz! ${n(e.by)} bu pozisyonu kaçırdı.`, `${n(e.by)} büyük fırsatı harcadı!`], s), kind: 'chance' } : { txt: e.k === 'high' ? `${n(e.by)} topu auta yolladı, üstten dışarı.` : `${n(e.by)} çerçeveyi bulamadı.`, kind: 'n' };
    case 'post': return { txt: e.bar ? `Üst direk! ${n(e.by)} şanssız!` : `Direk! ${n(e.by)} golü kıl payı kaçırdı!`, kind: 'chance' };
    case 'block': return { txt: `${n(e.by)} araya girdi, şut engellendi.`, kind: 'n' };
    case 'gk': if (e.k === 'gather') return { txt: `${n(e.by)} seken topun üzerine atlayıp kontrol etti.`, kind: 'save' };
      if (e.k === 'pickup' || e.k === 'distribute') return null;   // routine: no line
      if (e.k === 'smother') return { txt: `${n(e.by)} topun üzerine yattı.`, kind: 'n' };
      if (e.k === 'sweep') return { txt: `${n(e.by)} kalesinden çıkıp topu süpürdü.`, kind: 'n' };
      return e.k === 'punch' ? { txt: `${n(e.by)} çıktı, yumrukla uzaklaştırdı.`, kind: 'n' } : { txt: `${n(e.by)} havada topu aldı.`, kind: 'n' };
    case 'skill': return e.success ? { txt: `${n(e.by)}, ${e.name} ile ${ek(n(e.vs), 'ı')} geçti!`, kind: 'skill' } : null;
    case 'foul': return e.pen ? null : (s % 3 === 0 ? { txt: `${n(e.by)} faul yaptı, serbest vuruş.`, kind: 'n' } : null);
    case 'penalty': return { txt: `PENALTI! ${T(e.side)} penaltı kazandı!`, kind: 'big' };
    case 'card': return { txt: e.card === 'r' ? `KIRMIZI KART! ${n(e.pid)} ${e.second ? 'ikinci sarıdan ' : ''}oyun dışında.` : `${n(e.pid)} sarı kart gördü.`, kind: 'card' };
    case 'injury': return { txt: `${n(e.pid)} yerde, sağlık ekibi sahada.`, kind: 'n' };
    case 'sub': return { txt: `Oyuncu değişikliği (${T(e.side)}): ${n(e.out)} çıkıyor, ${n(e.in)} giriyor.`, kind: 'sub' };
    case 'offside': return { txt: `${n(e.by)} ofsayt.`, kind: 'n' };
    case 'added': return { txt: `Dördüncü hakem ${e.add} dakika uzatma gösterdi.`, kind: 'whistle' };
    case 'restart': return e.kind === 'corner' ? { txt: `${T(e.side)} korner kullanacak.`, kind: 'n' } : e.kind === 'freekick' && e.direct ? { txt: `${T(e.side)} tehlikeli bölgede serbest vuruş kazandı.`, kind: 'n' } : null;
    case 'whistle':
      if (e.k === 'start' && (!e.period || e.period === 'start')) return { txt: flav('kickoff', 'Hakemin düdüğüyle maç başladı!', c), kind: 'whistle' };
      if (e.k === 'start' && e.period === 'start2') return { txt: flav('start2', 'İkinci yarı başladı.', c), kind: 'whistle' };
      if (e.k === 'start' && e.period === 'et') return { txt: 'Uzatma devreleri başladı.', kind: 'whistle' };
      return null;
    case 'half':
      if (e.k === 'ht') return { txt: flav('ht', `İlk yarı sona erdi. ${c.score[0]}-${c.score[1]}`, c), kind: 'whistle' };
      if (e.k === 'ft') return { txt: flav('ft', `Maç sona erdi! ${c.score[0]}-${c.score[1]}`, c), kind: 'whistle' };
      return null;
    case 'pens': return e.k === 'start' ? { txt: 'Seri penaltı atışlarına geçiliyor.', kind: 'whistle' } : { txt: `${T(e.winner)} seri penaltılarda kazandı!`, kind: 'goal' };
    case 'penkick': return { txt: e.scored ? `${n(e.by)} gol! (${e.score[0]}-${e.score[1]})` : `${n(e.by)} kaçırdı! ${e.how === 'saved' ? 'Kaleci kurtardı.' : e.how === 'post' ? 'Direk!' : 'Top dışarıda.'}`, kind: e.scored ? 'goal' : 'save' };
    case 'shout': return null;
    default: return null;
  }
}

/** Momentum −1..1 (home positive) from recent threatening events, exponentially decayed. Pure. */
export function momentum(events, t, win = 300) {
  let v = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]; if (e.t > t) continue; const age = t - e.t; if (age > win) break;
    const w = Math.exp(-age / (win / 3)); const sg = e.side === 0 ? 1 : e.side === 1 ? -1 : 0; if (!sg) continue;
    const k = e.type === 'goal' ? 3 : e.type === 'shot' ? 1 + (e.xg || 0) * 4 : e.type === 'restart' && e.kind === 'corner' ? 0.6 : e.type === 'skill' && e.success ? 0.3 : e.type === 'pass' && e.kind === 'through' ? 0.15 : 0;
    v += sg * k * w;
  }
  return Math.max(-1, Math.min(1, v / 2.5));
}

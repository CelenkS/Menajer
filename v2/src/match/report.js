// Post-match report: stats, xG flow, momentum, shot map, pass network, set-piece xG,
// player ratings and plain-language "why we won/lost" factors (Turkish).
import { computeRatings } from './ratings.js';

/**
 * @param {any} m Match
 */
export function buildReport(m) {
  const ev = m.events;
  const teams = m.teams.map((T) => ({ id: T.info.id, name: T.info.name, short: T.info.short, formation: T.tac.formation, stats: { ...T.stats, xg: +T.stats.xg.toFixed(2), poss: m.state.possPct[T.side] },
    shapes: { ip: T.tac.ipFormation || T.tac.formation, oop: T.tac.formation }, debt: Math.round(T.debt || 0), transitionTime: transTime(T),
    lanes: { conflicts: Object.entries(T.laneStats || {}).filter(([k]) => k[0] === 'K').map(([k, v]) => ({ id: k.slice(0, 2), side: k[2] === 'L' ? -1 : k[2] === 'R' ? 1 : 0, min: k.startsWith('K6') ? null : +(v / 60).toFixed(1), n: k.startsWith('K6') ? v : undefined })),
      synergies: (T.lanesStatic?.synergies || []).map((x) => ({ ...x })), static: (T.lanesStatic?.conflicts || []).map((c) => ({ id: c.id, side: c.side, k: +c.k.toFixed(2) })) } }));
  const shots = ev.filter((e) => e.type === 'shot').map((e) => ({ side: e.side, by: e.by, min: e.min, t: e.t, x: e.x, y: e.y, xg: e.xg, outcome: e.outcome, body: e.body, kind: e.kind }));
  // cumulative xG flow per minute
  const maxMin = Math.ceil(m.clock / 60) + 1;
  const xgFlow = [[0], [0]];
  for (let i = 1; i <= maxMin; i++) for (const s of [0, 1]) xgFlow[s][i] = xgFlow[s][i - 1];
  for (const s of shots) { const mi = Math.min(maxMin, Math.floor(s.t / 60) + 1); for (let i = mi; i <= maxMin; i++) xgFlow[s.side][i] += s.xg; }
  // momentum: per-minute difference of territorial value + chances, smoothed to -1..1
  const n = Math.max(m.timeline[0].length, m.timeline[1].length);
  const mom = [];
  for (let i = 0; i < n; i++) {
    let a = (m.timeline[0][i] || 0), b = (m.timeline[1][i] || 0);
    for (const s of shots) if (Math.floor(s.t / 60) === i) { if (s.side === 0) a += s.xg * 3; else b += s.xg * 3; }
    const v = (a - b) / (a + b + 0.6);
    mom.push(+(i ? 0.5 * v + 0.5 * mom[i - 1] : v).toFixed(3));
  }
  // set pieces
  const spXg = [0, 0]; for (const s of shots) if (['corner', 'fk', 'pen', 'setpiece'].includes(s.kind)) spXg[s.side] += s.xg;
  // pass network (completed passes between pairs)
  const net = [{}, {}];
  for (const e of ev) if (e.type === 'pass' && e.ok && e.to != null) { const k = e.by + '>' + e.to; net[e.side][k] = (net[e.side][k] || 0) + 1; }
  const ratings = computeRatings(m);
  const players = [];
  for (const T of m.teams) for (const p of [...T.xi, ...T.bench]) if (p.minIn != null) players.push({ side: T.side, id: p.id, name: p.short, pos: p.sd?.slot || '', ipPos: p.sdI?.slot || p.sd?.slot || '', ipRole: p.ipRole || null, oopRole: p.oopRole || null, rating: ratings[p.id], st: { ...p.st, xg: +p.st.xg.toFixed(2) }, cond: Math.round(p.cond), minIn: p.minIn, minOut: p.minOut });
  return { score: [...m.score], pens: m.pens ? [...m.pens.score] : null, teams, shots, xgFlow: xgFlow.map((a) => a.map((v) => +v.toFixed(2))), momentum: mom, setPieceXg: spXg.map((v) => +v.toFixed(2)), passNet: net, players,
    goals: ev.filter((e) => e.type === 'goal'), cards: ev.filter((e) => e.type === 'card'), subs: ev.filter((e) => e.type === 'sub'), injuries: ev.filter((e) => e.type === 'injury'),
    factors: [factors(m, 0), factors(m, 1)], verdict: [verdict(m, 0), verdict(m, 1)] };
}

/** Average transition time (s) from losing the ball until 9 outfielders are goal-side of it; null when not measured. */
export const TRANS_BASE = 5.5;
const transTime = (T) => (T.stats.transN ? +(T.stats.transSum / T.stats.transN).toFixed(2) : null);

/** Plain-language reasons from one side's point of view (most important first). */
export function factors(m, side) {
  const A = m.teams[side].stats, B = m.teams[1 - side].stats; const out = [];
  const gf = m.score[side], ga = m.score[1 - side];
  const xa = A.xg, xb = B.xg;
  const add = (w, txt) => out.push({ w, txt });
  const dc = (v, n) => v.toFixed(n).replace('.', ',');   // Turkish decimal comma
  if (xa - xb > 0.7) add(xa - xb, `Daha kaliteli pozisyon ürettik (gol beklentisi ${dc(xa, 2)} – ${dc(xb, 2)}).`);
  if (xb - xa > 0.7) add(xb - xa, `Rakip bizden daha net pozisyonlar buldu (gol beklentisi ${dc(xa, 2)} – ${dc(xb, 2)}).`);
  if (gf - xa > 0.9) add(gf - xa, `Bitiricilikte çok etkiliydik: ${dc(xa, 1)} gol beklentisinden ${gf} gol çıkardık.`);
  if (xa - gf > 0.9) add(xa - gf, `Pozisyonları harcadık: ${dc(xa, 1)} gol beklentisine karşın ${gf} gol.`);
  if (ga - xb > 0.9) add(ga - xb, `Rakip az pozisyondan çok gol buldu (${dc(xb, 1)} gol beklentisi, ${ga} gol).`);
  if (xb - ga > 0.9) add(xb - ga, `Kalecimiz ve savunmamız beklenen golleri önledi (${B.sot} isabetli şutta ${ga} gol).`);
  const pa = m.state.possPct[side];
  if (pa >= 60) add((pa - 50) / 15, `Topa sahip olan taraf bizdik (%${pa}).`);
  if (pa <= 40) add((50 - pa) / 15, `Topu rakibe bıraktık (%${pa}).`);
  if (A.tackleOk + A.inter - B.tackleOk - B.inter > 10) add(0.8, `Top kazanmada üstündük (${A.tackleOk + A.inter} top kapma).`);
  if (A.big - B.big >= 2) add(0.9, `Daha çok net fırsat yakaladık (${A.big} – ${B.big}).`);
  if (B.big - A.big >= 2) add(0.9, `Rakibe çok net fırsat verdik (${B.big}).`);
  if (A.goalsSp > 0) add(0.6 * A.goalsSp, `Duran toplardan ${A.goalsSp} gol bulduk.`);
  if (B.goalsSp > 0) add(0.6 * B.goalsSp, `Duran toplarda ${B.goalsSp} gol yedik.`);
  if (B.red > 0) add(1, 'Rakibin kırmızı kartı oyunu bize açtı.');
  if (A.red > 0) add(1, 'Kırmızı kart bizi zor durumda bıraktı.');
  if (B.errGoals > 0 || A.errGoals > 0) { if (m.events.some((e) => e.type === 'goal' && e.side !== side && e.err)) add(0.9, 'Savunmadaki bireysel hata gole dönüştü.'); }
  if (A.saves >= 5 && ga <= 1) add(0.7, `Kalecimiz ${A.saves} kurtarışla maçta tuttu.`);
  if (A.fouls - B.fouls > 8) add(0.4, `Çok faul yaptık (${A.fouls}); oyunun ritmi bozuldu.`);
  if (A.crossOk >= 6) add(0.4, `Kanatlardan ${A.crossOk} başarılı orta yaptık.`);
  if (A.offsides >= 5) add(0.3, `Ofsayta çok yakalandık (${A.offsides}).`);
  // separate in/out-of-possession roles: slow transitions and lane problems (design note §7 phase D, §3B.6)
  const T = m.teams[side]; const tt = transTime(T);
  const cxga = m.events.filter((e) => e.type === 'shot' && e.side !== side && !['corner', 'fk', 'pen', 'setpiece'].includes(e.kind) && e.t - (e.chainT ?? -99) < 12).reduce((a, e) => a + (e.xg || 0), 0);
  if (tt != null && tt > TRANS_BASE + 1 && cxga > 0.4) add(0.7, `Top kaybında geç kaldık (ortalama ${dc(tt, 1)} sn; kontralarda ${dc(cxga, 2)} gol beklentisi yedik).`);
  const LS = T.laneStats || {};
  if (A.crosses < 5 && (T.lanesStatic?.conflicts || []).some((c) => c.id === 'K2')) add(0.5, 'Kanatta genişlik yoktu: hücum daraldı, orta gelmedi.');
  for (const k of ['K1L', 'K1R']) if ((LS[k] || 0) >= 900) add(0.45, `${k[2] === 'L' ? 'Sol' : 'Sağ'} kanat sıkışıktı: iki oyuncu aynı koridorda birbirinin yolunu kapattı (${Math.round(LS[k] / 60)} dk).`);
  if ((LS.K4 || 0) >= 900) add(0.45, `Ceza sahasına giren yoktu (${Math.round(LS.K4 / 60)} dk).`);
  if ((LS.K5 || 0) >= 900) add(0.4, 'Savunma arkasına koşan olmadı; rakip çizgisini rahatça yükseltti.');
  if ((LS.K6 || 0) >= 3) add(0.5, `İki bek birden yükseldi; ${LS.K6} kez kanatlarımız kontrada açık kaldı.`);
  out.sort((a, b) => b.w - a.w);
  return out.slice(0, 5).map((x) => x.txt);
}

function verdict(m, side) {
  const gf = m.score[side], ga = m.score[1 - side];
  const xa = m.teams[side].stats.xg, xb = m.teams[1 - side].stats.xg;
  if (gf > ga) return xa >= xb ? 'Hak edilmiş bir galibiyet.' : 'Şanslı ama değerli bir galibiyet.';
  if (gf < ga) return xa > xb + 0.4 ? 'Oyunda iyiydik ama skora yansıtamadık.' : 'Rakip bu maçta daha iyiydi.';
  return Math.abs(xa - xb) < 0.4 ? 'Dengeli bir maçtan adil bir beraberlik.' : xa > xb ? 'Kazanmamız gereken bir maçtı.' : 'Bu beraberliğe razı olmalıyız.';
}

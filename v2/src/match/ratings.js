// Player match ratings (FM-like 1–10 scale, 6.0 = anonymous display).
/**
 * @param {any} m Match
 * @returns {Record<string, number>} pid → rating (one decimal)
 */
export function computeRatings(m) {
  const out = {};
  for (const T of m.teams) {
    const side = T.side; const gf = m.score[side], ga = m.score[1 - side];
    const res = gf > ga ? 1 : gf < ga ? -1 : 0;
    for (const p of [...T.xi, ...T.bench]) {
      if (p.minIn == null) continue;
      const s = p.st; const g = p.sd?.g || 'CM';
      const mins = Math.max(1, (p.minOut ?? Math.min(90, Math.floor(m.clock / 60))) - p.minIn);
      let r = 6.0;
      r += s.passOk * 0.012 - (s.passes - s.passOk) * 0.035 + s.keyP * 0.22;
      r += s.goals * (g === 'ST' ? 1.0 : 1.2) + s.assists * 0.8;
      r += s.sot * 0.1 + s.xg * 0.35 - Math.max(0, s.shots - s.sot - 2) * 0.04;
      r += s.tackleOk * 0.12 - (s.tackles - s.tackleOk) * 0.03 + s.inter * 0.1 + s.clear * 0.05 + s.blocks * 0.15 + s.recov * 0.03;
      r += s.dribOk * 0.08 + s.crossOk * 0.1 + s.aerialW * 0.06 - s.aerialL * 0.03 + s.skills * 0.02;
      r -= s.fouls * 0.05 + s.yel * 0.3 + s.red * 1.6;
      if (p.isGK || g === 'GK') { r += s.saves * 0.28 - s.conceded * 0.35 + (ga === 0 && mins > 60 ? 0.6 : 0); }
      else if (['CB', 'FB', 'WB', 'DM'].includes(g)) r += -s.conceded * 0.15 + (ga === 0 && mins > 60 ? 0.35 : 0);
      r += res * 0.2;
      const errs = m.events.filter((e) => e.type === 'goal' && e.err === p.id).length; r -= errs * 0.7;
      // short cameos drift toward 6.0
      const w = Math.min(1, mins / 30); r = 6 + (r - 6) * (0.5 + 0.5 * w);
      out[p.id] = Math.round(Math.max(3, Math.min(10, r)) * 10) / 10;
    }
  }
  return out;
}

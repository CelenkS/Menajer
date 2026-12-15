/**
 * Continental coefficients (T1). Club points per season: win 2, draw 1 (qualifying ties count half), plus
 * bonuses: league phase 4/2/1 (ASK/AK/AFK), each knockout round reached +1, title +2. Country season score =
 * sum of its clubs' points / clubs entered. Rankings use the last 5 seasons and decide slots (season/continental.js).
 * @module season/coefficients
 */
const LP_BONUS = { ASK: 4, AK: 2, AFK: 1 };

/** Initial coefficients from data (country seed per season) and club reputation. */
export function initCoefficients(W, data, rng) {
  const lc = data.countries.leagueCountries;
  W.coeff = { countries: {}, clubs: {}, cur: {}, curClubs: {} };
  for (const code in lc) {
    if (W.countries[code].conf !== 'EU') continue;
    const pts = []; for (let i = 0; i < 5; i++) pts.push(Math.round(lc[code].coeff * (0.82 + rng.float() * 0.36) * 100) / 100);
    W.coeff.countries[code] = { pts, total: 0, rank: 0 };
  }
  rankCountries(W);
  for (const id in W.clubs) {
    const c = W.clubs[id], cc = W.coeff.countries[c.country];
    if (!cc) continue;
    const base = Math.max(0, (c.rep - 48) / 2.6) * (0.6 + cc.total / 120);
    if (base <= 0.5) continue;
    const pts = []; for (let i = 0; i < 5; i++) pts.push(Math.round(base * (0.6 + rng.float() * 0.8) * 10) / 10);
    W.coeff.clubs[id] = { pts, total: Math.round(pts.reduce((s, x) => s + x, 0) * 10) / 10 };
  }
}

export function rankCountries(W) {
  const list = Object.entries(W.coeff.countries);
  for (const [, c] of list) c.total = Math.round(c.pts.reduce((s, x) => s + x, 0) * 1000) / 1000;
  list.sort((a, b) => b[1].total - a[1].total || (a[0] < b[0] ? -1 : 1));
  list.forEach(([, c], i) => { c.rank = i + 1; });
  return list.map(([code]) => code);
}

/** Club coefficient (5-season total, current season included). */
export function clubCoeff(W, id) {
  const c = W.coeff.clubs[id];
  return (c ? c.total : 0) + ((W.coeff.curClubs || {})[id] || 0);
}

/** Add points for a club in the running season. */
export function addClubPts(W, clubId, pts) {
  const club = W.clubs[clubId]; if (!club) return;
  W.coeff.curClubs[clubId] = (W.coeff.curClubs[clubId] || 0) + pts;
  const cur = (W.coeff.cur[club.country] ||= { pts: 0, clubs: 0 });
  cur.pts += pts;
}
/** Register a club as entered this season (country divisor). */
export function entered(W, clubId) {
  const club = W.clubs[clubId]; if (!club) return;
  const cur = (W.coeff.cur[club.country] ||= { pts: 0, clubs: 0 });
  cur.clubs++;
}
/** Points for a continental result. */
export function matchCoeff(W, comp, f) {
  if (!comp || comp.kind !== 'continental' || comp.key === 'ESC') return;
  const st = comp.stages[f.stage]; const q = st && st.key === 'PO' ? 0.5 : 1;
  const { hg, ag } = f.result;
  if (hg > ag) addClubPts(W, f.home, 2 * q); else if (ag > hg) addClubPts(W, f.away, 2 * q); else { addClubPts(W, f.home, q); addClubPts(W, f.away, q); }
}
export function lpBonus(W, comp, clubId) { addClubPts(W, clubId, LP_BONUS[comp.key] || 0); }

/** Season rollover: push this season's scores, keep 5, re-rank. */
export function closeSeason(W) {
  for (const code in W.coeff.countries) {
    const cur = W.coeff.cur[code];
    const v = cur && cur.clubs ? Math.round(cur.pts / cur.clubs * 1000) / 1000 : 0;
    const c = W.coeff.countries[code]; c.pts.push(v); while (c.pts.length > 5) c.pts.shift();
  }
  rankCountries(W);
  const ids = new Set([...Object.keys(W.coeff.clubs), ...Object.keys(W.coeff.curClubs)]);
  for (const id of ids) {
    const c = W.coeff.clubs[id] || (W.coeff.clubs[id] = { pts: [0, 0, 0, 0], total: 0 });
    c.pts.push(W.coeff.curClubs[id] || 0); while (c.pts.length > 5) c.pts.shift();
    c.total = Math.round(c.pts.reduce((s, x) => s + x, 0) * 10) / 10;
    if (c.total === 0) delete W.coeff.clubs[id];
  }
  W.coeff.cur = {}; W.coeff.curClubs = {};
}

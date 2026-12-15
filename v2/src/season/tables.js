/**
 * League tables with country-specific tiebreakers (T1).
 * Rows are updated incrementally on each result; sorting applies: points → (head-to-head when the country uses it)
 * → goal difference → goals for → wins → fewer goals against → stable random draw (club id hash).
 * @module season/tables
 */
import { createTableRow } from '../world/schema.js';

export function initTable(teams) { return teams.map(id => createTableRow(id)); }

/** Apply a fixture result to rows (array) of a table. */
export function applyToTable(rows, f) {
  const h = rows.find(r => r.clubId === f.home), a = rows.find(r => r.clubId === f.away);
  if (!h || !a) return;
  const { hg, ag } = f.result;
  h.p++; a.p++; h.gf += hg; h.ga += ag; a.gf += ag; a.ga += hg;
  if (hg > ag) { h.w++; a.l++; h.pts += 3; h.form = (h.form + 'G').slice(-5); a.form = (a.form + 'M').slice(-5); }
  else if (hg < ag) { a.w++; h.l++; a.pts += 3; a.form = (a.form + 'G').slice(-5); h.form = (h.form + 'M').slice(-5); }
  else { h.d++; a.d++; h.pts++; a.pts++; h.form = (h.form + 'B').slice(-5); a.form = (a.form + 'B').slice(-5); }
}

/** Head-to-head mini table among tied clubs. */
function h2h(list, ids) {
  const set = new Set(ids), m = {};
  for (const id of ids) m[id] = { pts: 0, gd: 0, gf: 0 };
  for (const f of list) {
    if (!set.has(f.home) || !set.has(f.away)) continue;
    const { hg, ag } = f.result;
    m[f.home].gf += hg; m[f.away].gf += ag; m[f.home].gd += hg - ag; m[f.away].gd += ag - hg;
    if (hg > ag) m[f.home].pts += 3; else if (hg < ag) m[f.away].pts += 3; else { m[f.home].pts++; m[f.away].pts++; }
  }
  return m;
}

/** Sort rows in place and set pos. tiebreak 'h2h' or 'gd'. */
export function sortTable(W, comp, rows, stage = 0) {
  const base = (a, b) => (b.pts - (b.ded || 0)) - (a.pts - (a.ded || 0));
  const rest = (a, b) => (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || b.w - a.w || a.ga - b.ga || ((a.clubId * 2654435761) % 997) - ((b.clubId * 2654435761) % 997);
  rows.sort((a, b) => base(a, b) || rest(a, b));
  if (comp.tiebreak && comp.tiebreak.h2h && rows.some(r => r.p > 0)) {
    // resolve groups with equal points by head-to-head first
    let i = 0, list = null;
    while (i < rows.length) {
      let j = i + 1;
      while (j < rows.length && base(rows[i], rows[j]) === 0) j++;
      if (j - i > 1) {
        if (!list && stage === 0 && Array.isArray(comp.fx)) { list = []; for (const id of comp.fx) { const f = W.fixtures[id]; if (f && f.result && f.season === comp.season) list.push(f); } }
        if (!list) { list = []; for (const k in W.fixtures) { const f = W.fixtures[k]; if (f.compId === comp.id && f.stage === stage && f.result && f.season === comp.season) list.push(f); } }
        const grp = rows.slice(i, j), m = h2h(list, grp.map(r => r.clubId));
        grp.sort((a, b) => m[b.clubId].pts - m[a.clubId].pts || m[b.clubId].gd - m[a.clubId].gd || m[b.clubId].gf - m[a.clubId].gf || rest(a, b));
        for (let k = 0; k < grp.length; k++) rows[i + k] = grp[k];
      }
      i = j;
    }
  }
  rows.forEach((r, i) => { r.pos = i + 1; });
  return rows;
}

/** Zone labels for display (champion, continental places, promotion, play-off, relegation). */
export function markZones(comp, rows, continental = []) {
  const n = rows.length, pl = comp.places || {};
  for (const r of rows) r.zone = undefined;
  if (comp.kind === 'league') {
    if (comp.tier === 1 && rows[0]) rows[0].zone = 'champion';
    for (const z of continental) for (let p = z.from; p <= z.to; p++) if (rows[p - 1] && !rows[p - 1].zone) rows[p - 1].zone = z.zone;
    if (pl.promote) for (let p = 1; p <= pl.promote; p++) rows[p - 1].zone = 'promote';
    if (pl.promotePlayoff) for (let p = pl.promote + 1; p <= pl.promote + pl.promotePlayoff; p++) if (rows[p - 1]) rows[p - 1].zone = pl.promotePlayoff === 1 ? 'relPlayoff' : 'playoff';
    if (pl.relegate) for (let p = n - pl.relegate + 1; p <= n; p++) rows[p - 1].zone = 'relegate';
    if (pl.relegatePlayoff) rows[n - pl.relegate - 1].zone = 'relPlayoff';
  } else if (comp.kind === 'continental') {
    rows.forEach((r, i) => { r.zone = i < 8 ? 'ko' : i < 24 ? 'koPlayoff' : 'out'; });
  }
  return rows;
}

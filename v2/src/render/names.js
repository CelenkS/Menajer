/**
 * Display names for the live match. A player is shown by surname (`short`), but when two players of the same team share
 * a surname (fixture squads, real squads with brothers), every place that names him (score-bug cards, event list,
 * commentary, pitch labels, player lists) uses the first initial: "B. Doğan". If the initials collide too, the full
 * first name is used: "Batuhan Doğan", and identical full names get the shirt number. Players of different teams may share a surname; the team is shown beside
 * opponent events instead. Pure.
 * @module render/names
 */

const up = (s) => String(s).toLocaleUpperCase('tr');

/**
 * @param {{id:any, side:number, name?:string, short?:string, num?:number}[]} players every player of both squads (XI and bench)
 * @returns {Map<any, string>} id → display name
 */
export function displayNames(players) {
  const out = new Map(); const seen = new Set(); const list = [];
  for (const p of players || []) { if (!p || seen.has(p.id)) continue; seen.add(p.id); list.push(p); }
  const surname = (p) => p.short || String(p.name || '').split(/\s+/).pop() || '';
  const first = (p) => { const n = String(p.name || '').trim(); const s = surname(p); const f = n.endsWith(s) ? n.slice(0, n.length - s.length).trim() : n.split(/\s+/)[0]; return f.replace(/\.$/, ''); };
  const groups = new Map();
  for (const p of list) { const k = `${p.side}|${surname(p)}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  for (const g of groups.values()) {
    if (g.length < 2) { out.set(g[0].id, surname(g[0])); continue; }
    const init = (p) => { const f = first(p); return f ? `${up(f[0])}. ${surname(p)}` : surname(p); };
    const inits = g.map(init);
    for (let i = 0; i < g.length; i++) {
      const p = g[i]; const f = first(p);
      // a short name that already carries an initial ("U. Çakır") is kept unless it still collides
      const clash = inits.filter((x) => x === inits[i]).length > 1;
      out.set(p.id, !clash ? inits[i] : f ? `${f} ${surname(p)}` : surname(p));
    }
    // identical full names (generated squads): the shirt number tells them apart
    const shown = g.map((p) => out.get(p.id));
    g.forEach((p, i) => { if (shown.filter((x) => x === shown[i]).length > 1 && p.num != null) out.set(p.id, `${shown[i]} (${p.num})`); });
  }
  return out;
}

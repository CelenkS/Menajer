/**
 * Club tactics in the T2 engine format (match/tactics.js normTactics): {formation, mentality…, slots:[{slot, role, duty, pid, pi}], bench, takers, routines}.
 * Used for the human club (editable in the UI) and by the engine bridge for AI clubs.
 * @module game/tactics
 */
import { normTactics, defaultTactics, pickXI as enginePickXI, aiTactics } from '../match/tactics.js';
import { FORMATIONS } from '../match/roles.js';
import { unavailable } from './selectors.js';
import { rngFrom, seedFor } from '../core/rng.js';

const STYLE_MAP = { possession: 'possession', gegenpress: 'pressing', counter: 'counter', direct: 'counter', wing: 'wing', balanced: 'balanced', defensive: 'defensive' };

/** Available players of a club (senior squad, youth if short). */
export function availablePlayers(W, clubId, compId = null) {
  const c = W.clubs[clubId];
  const out = c.squad.map(id => W.players[id]).filter(p => p && !unavailable(W, p, compId));
  if (out.length < 16) for (const id of c.youthSquad) { const p = W.players[id]; if (p && !unavailable(W, p, compId)) out.push(p); }
  return out;
}

/** Fill slots (keeping valid chosen players when `keep`) and the bench. */
export function autoTactics(W, clubId, formation = null, keep = null) {
  const club = W.clubs[clubId];
  const base = keep || club.tactics || defaultTactics(formation || '4-2-3-1');
  const t = normTactics({ ...defaultTactics(), ...base, formation: formation || base.formation || '4-2-3-1', slots: keep ? keep.slots : undefined });
  const players = availablePlayers(W, clubId);
  const xi = enginePickXI(players, t);
  t.slots.forEach((s, i) => { s.pid = xi[i] ? xi[i].id : null; });
  const used = new Set(t.slots.map(s => s.pid));
  const rest = players.filter(p => !used.has(p.id)).sort((a, b) => b.ca - a.ca);
  const gk = rest.find(p => p.pos[0] === 'GK');
  t.bench = (gk ? [gk] : []).concat(rest.filter(p => p !== gk)).slice(0, 9).map(p => p.id);
  t.takers = t.takers && Object.keys(t.takers).length ? t.takers : { corner: null, fk: null, pen: null, captain: null };
  t.routines = t.routines && Object.keys(t.routines).length ? t.routines : { corner: 'near', fk: 'auto', throw: 'short' };
  t.familiarity = base.familiarity ?? 75;
  return t;
}

/** Remove unavailable/departed players from a saved tactic and refill the holes. */
export function repairTactics(W, clubId) {
  const club = W.clubs[clubId], t = club.tactics; if (!t || !t.slots) { club.tactics = autoTactics(W, clubId); return club.tactics; }
  const ok = id => id != null && W.players[id] && W.players[id].clubId === clubId && !unavailable(W, W.players[id]);
  let holes = false;
  for (const s of t.slots) if (!ok(s.pid)) { s.pid = null; holes = true; }
  t.bench = (t.bench || []).filter(ok);
  if (holes) {
    const players = availablePlayers(W, clubId).filter(p => !t.slots.some(s => s.pid === p.id));
    const fill = enginePickXI(players, { ...t, slots: t.slots.map(s => ({ ...s, pid: undefined })) });
    // fill only empty slots with the engine's choice for that slot if still free
    const taken = new Set(t.slots.map(s => s.pid).filter(x => x != null));
    t.slots.forEach((s, i) => { if (s.pid == null && fill[i] && !taken.has(fill[i].id)) { s.pid = fill[i].id; taken.add(s.pid); } });
    for (const s of t.slots) if (s.pid == null) { const p = players.find(x => !taken.has(x.id)); if (p) { s.pid = p.id; taken.add(p.id); } }
    t.bench = t.bench.filter(id => !taken.has(id));
  }
  return t;
}

/** Engine tactics for an AI club before a match (manager style + relative strength). */
export function aiMatchTactics(W, clubId, rel, f) {
  const club = W.clubs[clubId], mgr = W.people[club.managerId];
  const style = STYLE_MAP[mgr && mgr.style && (mgr.style.philosophy || mgr.style)] || 'balanced';
  const r = rngFrom(seedFor(W, 'aitac', f.id, clubId));
  return aiTactics({ style, rel, rng: () => r.next() });
}
export { FORMATIONS };

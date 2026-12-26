/**
 * Club tactics in the T2 engine format (match/tactics.js normTactics): {formation, mentality…, slots:[{slot, role, duty, pid, pi}], bench, takers, routines}.
 * Used for the human club (editable in the UI) and by the engine bridge for AI clubs.
 * @module game/tactics
 */
import { normTactics, defaultTactics, pickXI as enginePickXI, aiTactics } from '../match/tactics.js';
import { FORMATIONS } from '../match/roles.js';
import { unavailable, teamStrength } from './selectors.js';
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
  delete t.familiarity; // familiarity lives in career/familiarity.js (club.training.fm)
  return t;
}

/** An empty setup for a newly hired manager: formation and default instructions, no players picked. */
export function blankTactics(formation = '4-2-3-1') {
  const t = normTactics({ ...defaultTactics(formation), formation });
  t.slots.forEach(s => { s.pid = null; });
  t.bench = []; t.takers = { corner: null, fk: null, pen: null, captain: null }; t.routines = { corner: 'near', fk: 'auto', throw: 'short' };
  delete t.familiarity;
  return t;
}

/** True when all eleven slots hold a player. */
export function xiComplete(t) { return !!(t && Array.isArray(t.slots) && t.slots.length === 11 && t.slots.every(s => s.pid != null)); }

/**
 * Clean a saved tactic. fill=false (the daily check): only players who left the club are taken out; an injured or
 * suspended player keeps his place in the user's XI, the match-day copy (matchTactics) covers for him.
 * fill=true (the user asks to fill, or loads a setup): unavailable players are taken out too and the holes refilled.
 */
export function repairTactics(W, clubId, fill = true) {
  const club = W.clubs[clubId], t = club.tactics; if (!t || !t.slots) { club.tactics = autoTactics(W, clubId); return club.tactics; }
  const ok = id => id != null && W.players[id] && W.players[id].clubId === clubId && (!fill || !unavailable(W, W.players[id]));
  let holes = false;
  for (const s of t.slots) if (!ok(s.pid)) { s.pid = null; holes = true; }
  t.bench = (t.bench || []).filter(ok);
  if (holes && fill) {
    const players = availablePlayers(W, clubId).filter(p => !t.slots.some(s => s.pid === p.id));
    const fill = enginePickXI(players, { ...t, slots: t.slots.map(s => ({ ...s, pid: undefined })) });
    // fill only empty slots with the engine's choice for that slot if still free
    const taken = new Set(t.slots.map(s => s.pid).filter(x => x != null));
    t.slots.forEach((s, i) => { if (s.pid == null && fill[i] && !taken.has(fill[i].id)) { s.pid = fill[i].id; taken.add(s.pid); } });
    for (const s of t.slots) if (s.pid == null) { const p = players.find(x => !taken.has(x.id)); if (p) { s.pid = p.id; taken.add(p.id); } }
    t.bench = t.bench.filter(id => !taken.has(id));
  }
  // asked to fill and nobody is on the bench (a fresh XI built by hand or by the assistant): the assistant names the
  // substitutes too, otherwise the match is played without any change possible. A bench the user picked is kept.
  if (fill && !t.bench.length) t.bench = benchFor(W, clubId, t);
  return t;
}

/** The assistant's bench for a set XI: a keeper first, then the strongest free players (at most 9). */
export function benchFor(W, clubId, t, compId = null) {
  const used = new Set(t.slots.map(s => s.pid).filter(x => x != null));
  const rest = availablePlayers(W, clubId, compId).filter(p => !used.has(p.id)).sort((a, b) => b.ca - a.ca);
  const gk = rest.find(p => p.pos[0] === 'GK');
  return (gk ? [gk] : []).concat(rest.filter(p => p !== gk)).slice(0, 9).map(p => p.id);
}

/**
 * The user's tactic as it goes into one match: a copy of the saved setup in which a selected player who is injured or
 * suspended for this competition (or an empty place) is covered by the best free player for that place. The saved
 * tactic is not changed, so the player is back in the XI once he is available again.
 */
export function matchTactics(W, clubId, compId = null) {
  const club = W.clubs[clubId]; const t = JSON.parse(JSON.stringify(club.tactics));
  const ok = id => id != null && W.players[id] && W.players[id].clubId === clubId && !unavailable(W, W.players[id], compId);
  let holes = false;
  for (const s of t.slots) if (!ok(s.pid)) { s.pid = null; holes = true; }
  t.bench = (t.bench || []).filter(ok);
  if (holes) {
    const taken = new Set(t.slots.map(s => s.pid).filter(x => x != null));
    const players = availablePlayers(W, clubId, compId).filter(p => !taken.has(p.id));
    const fill = enginePickXI(players, { ...t, slots: t.slots.map(s => ({ ...s, pid: undefined })) });
    t.slots.forEach((s, i) => { if (s.pid == null && fill[i] && !taken.has(fill[i].id)) { s.pid = fill[i].id; taken.add(s.pid); } });
    for (const s of t.slots) if (s.pid == null) { const p = players.find(x => !taken.has(x.id)); if (p) { s.pid = p.id; taken.add(p.id); } }
    t.bench = t.bench.filter(id => !taken.has(id));
  }
  // no substitute left (an XI set without a bench, or every pick out): the assistant names the bench for this match only
  if (!t.bench.length) t.bench = benchFor(W, clubId, t, compId);
  return t;
}

/** Engine tactics for an AI club before a match (manager style + relative strength). */
export function aiMatchTactics(W, clubId, rel, f) {
  const club = W.clubs[clubId], mgr = W.people[club.managerId];
  const style = STYLE_MAP[mgr && mgr.style && (mgr.style.philosophy || mgr.style)] || 'balanced';
  const r = rngFrom(seedFor(W, 'aitac', f.id, clubId));
  return aiTactics({ style, rel, rng: () => r.next() });
}

/**
 * The AI manager's setup for fixture f, as the engine will receive it (same seed as engineOptions), with the probable
 * XI picked from the club's available players. Used for the rival screen and per-player opposition instructions.
 * @returns {{fixtureId:number, clubId:number, style:string, formation:string, mentality:any, tactics:Object, slots:Object[], bench:number[]}|null}
 */
export function predictOpponent(W, f, clubId) {
  const c = W.clubs[clubId]; if (!c || !f) return null;
  const other = f.home === clubId ? f.away : f.home;
  const rel = (teamStrength(W, clubId, f.compId).xi - teamStrength(W, other, f.compId).xi) / 8;
  const t = c.tactics && c.tactics.slots && clubId === W.me.clubId ? normTactics(c.tactics) : aiMatchTactics(W, clubId, rel, f);
  const players = availablePlayers(W, clubId, f.compId);
  const xi = enginePickXI(players, t);
  t.slots.forEach((s, i) => { s.pid = xi[i] ? xi[i].id : null; });
  const used = new Set(t.slots.map(s => s.pid));
  const bench = players.filter(p => !used.has(p.id)).sort((a, b) => b.ca - a.ca).slice(0, 9).map(p => p.id);
  const mgr = W.people[c.managerId];
  return { fixtureId: f.id, clubId, style: STYLE_MAP[mgr && mgr.style && (mgr.style.philosophy || mgr.style)] || 'balanced', formation: t.formation, mentality: t.mentality,
    tactics: t, slots: t.slots.map(s => ({ slot: s.slot, pid: s.pid, role: s.role, duty: s.duty })), bench };
}
export { FORMATIONS };

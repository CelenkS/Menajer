/**
 * National teams as the user sees them (UI view on top of season/nations.js): the breaks of the season, which of
 * the user's players are (or were last) called up and for when, one nation's squad, fixtures and results, the
 * current qualifiers / summer tournament and past winners.
 * @module season/intl-view
 */
import { groupTable } from './nations.js';

const isBetween = (d, a, b) => d >= a && d <= b;
const cName = (W, c) => (W.countries[c] ? W.countries[c].name : c);

/** Short form of one international match for lists. */
function matchRow(W, m, mine = null) {
  const r = m.result;
  return { id: m.id, date: m.date, kind: m.kind, name: m.name, home: m.home, away: m.away, homeName: cName(W, m.home), awayName: cName(W, m.away), neutral: !!m.neutral,
    result: r ? { hg: r.hg, ag: r.ag, et: !!r.et, pens: r.pens || null } : null, mine: mine != null && (m.home === mine || m.away === mine),
    scorers: r ? (r.goals || []).filter((g) => g[3] != null).map((g) => ({ side: g[2], min: g[1], playerId: g[3], name: W.players[g[3]] ? W.players[g[3]].name : null, og: g[0] === 'og' })) : [] };
}

/** The user's country (the club's country; the manager's nationality without a club). */
export function homeNation(W) {
  const c = W.me && W.me.clubId != null ? W.clubs[W.me.clubId] : null;
  const code = c ? c.country : (W.people[W.me && W.me.personId] || {}).nat;
  return code && W.intl && W.intl.teams[code] ? code : null;
}

/**
 * Everything the "Milli takımlar" screen needs.
 * @param {Object} W
 * @param {string|null} code nation to show (default: the user's country)
 */
export function intlScreen(W, code = null) {
  if (!W.intl || !W.intl.cur) return null;
  const today = W.date;
  const mine = homeNation(W);
  code = code && W.intl.teams[code] ? code : mine || Object.values(W.intl.teams).filter((t) => t.active).sort((a, b) => b.rating - a.rating)[0]?.code;
  const breaks = (W.cal.intl || []).map((b) => ({ name: b.name, start: b.start, end: b.end, now: isBetween(today, b.start, b.end), past: b.end < today }));
  const cur = W.intl.cur;
  // the June tournament is a "break" too (club season is over)
  const tourStart = `${cur.year}-06-01`, tourEnd = `${cur.year}-06-30`;
  const inTour = isBetween(today, tourStart, tourEnd) && !!cur.tour;
  const nowBreak = breaks.find((b) => b.now) || (inTour ? { name: cur.name, start: tourStart, end: tourEnd, now: true } : null);
  const nextBreak = breaks.find((b) => b.start > today) || (cur.qualified && today < tourStart ? { name: cur.name, start: tourStart, end: tourEnd } : null);
  const lastBreak = breaks.filter((b) => b.past).slice(-1)[0] || null;
  // call-ups of the user's players: squads are named on the first day of each break and stay until the next one
  const club = W.me && W.me.clubId != null ? W.clubs[W.me.clubId] : null;
  const callups = [];
  if (club) {
    const own = new Set(club.squad.concat(club.youthSquad || []));
    for (const t of Object.values(W.intl.teams)) {
      if (!t.active) continue;
      for (const id of t.squad) {
        if (!own.has(id)) continue;
        const p = W.players[id]; if (!p) continue;
        const nextM = Object.values(W.intl.matches).filter((m) => (m.home === t.code || m.away === t.code) && !m.result).sort((a, b) => (a.date < b.date ? -1 : 1))[0] || null;
        const played = Object.values(W.intl.matches).filter((m) => m.result && (m.home === t.code || m.away === t.code) && m.season === W.season).length;
        callups.push({ playerId: id, name: p.name, pos: p.pos[0], code: t.code, nation: cName(W, t.code), flag: W.countries[t.code]?.flag || null,
          caps: p.ext?.intl?.caps || 0, goals: p.ext?.intl?.goals || 0, away: !!nowBreak, next: nextM ? matchRow(W, nextM, t.code) : null, playedThisSeason: played,
          inTour: !!(cur.qualified && cur.qualified.includes(t.code)) });
      }
    }
    callups.sort((a, b) => b.caps - a.caps);
  }
  // one nation
  const t = W.intl.teams[code];
  const ms = Object.values(W.intl.matches).filter((m) => m.home === code || m.away === code).sort((a, b) => (a.date < b.date ? -1 : 1));
  const team = t ? {
    code, name: cName(W, code), flag: W.countries[code]?.flag || null, conf: W.countries[code]?.conf || null, rating: t.rating, active: t.active, rec: { ...t.rec }, titles: t.titles.slice(), mine: code === mine,
    rank: Object.values(W.intl.teams).filter((x) => x.active).sort((a, b) => b.rating - a.rating).findIndex((x) => x.code === code) + 1,
    squad: t.squad.map((id) => W.players[id]).filter(Boolean).map((p) => ({ id: p.id, name: p.name, pos: p.pos[0], ca: p.ca, born: p.born, clubId: p.clubId, clubName: p.clubId != null && W.clubs[p.clubId] ? W.clubs[p.clubId].name : 'Serbest',
      caps: p.ext?.intl?.caps || 0, goals: p.ext?.intl?.goals || 0, ours: !!(club && p.clubId === club.id) })),
    results: ms.filter((m) => m.result).slice(-8).reverse().map((m) => matchRow(W, m, code)),
    fixtures: ms.filter((m) => !m.result).slice(0, 8).map((m) => matchRow(W, m, code)),
  } : null;
  // the competition this season: the nation's qualifying group (or the tournament group), qualified list, winners
  let group = null;
  for (const conf in cur.groups) for (const g of cur.groups[conf]) if (g.codes.includes(code)) group = { name: g.name, table: groupTable(W, g.codes, g.ids).map((r) => ({ ...r, name: cName(W, r.code), mine: r.code === code })) };
  let tourGroup = null;
  if (cur.tour) for (const g of cur.tour.groups) if (g.codes.includes(code)) tourGroup = { name: g.name, table: groupTable(W, g.codes, g.ids).map((r) => ({ ...r, name: cName(W, r.code), mine: r.code === code })) };
  const recent = Object.values(W.intl.matches).filter((m) => m.result && m.season === W.season).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12).map((m) => matchRow(W, m, code));
  return {
    date: today, mine, code, team,
    comp: { name: cur.name, kind: cur.kind, year: cur.year, size: cur.size, qualified: (cur.qualified || []).map((c) => ({ code: c, name: cName(W, c) })), group, tourGroup,
      ko: cur.tour ? cur.tour.ko.map((k) => ({ name: k.name, matches: k.ids.map((id) => matchRow(W, W.intl.matches[id], code)) })) : [],
      winner: cur.tour && cur.tour.winner ? { code: cur.tour.winner, name: cName(W, cur.tour.winner) } : null },
    breaks, nowBreak, nextBreak, lastBreak, callups, recent,
    history: (W.intl.history || []).slice().reverse().map((x) => ({ ...x, winnerName: cName(W, x.winner), runnerUpName: cName(W, x.runnerUp), top: x.top ? { ...x.top, name: W.players[x.top.playerId]?.name || null } : null })),
    nations: Object.values(W.intl.teams).filter((x) => x.active).sort((a, b) => cName(W, a.code).localeCompare(cName(W, b.code), 'tr')).map((x) => ({ code: x.code, name: cName(W, x.code), rating: x.rating })),
  };
}

/** Upcoming national-team duty of one player: {code, nation, caps, goals, inSquad, next} or null. */
export function playerIntl(W, pid) {
  const p = W.players[pid]; if (!p) return null;
  const x = p.ext && p.ext.intl || { caps: 0, goals: 0 };
  const t = W.intl && W.intl.teams[p.nat];
  const inSquad = !!(t && t.active && t.squad.includes(p.id));
  if (!x.caps && !inSquad) return { code: p.nat, nation: cName(W, p.nat), caps: 0, goals: 0, inSquad: false, hasTeam: !!(t && t.active) };
  return { code: p.nat, nation: cName(W, p.nat), caps: x.caps || 0, goals: x.goals || 0, inSquad, hasTeam: !!(t && t.active) };
}

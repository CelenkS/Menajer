// AI touchline manager: substitutions (fatigue, injury, cards, game state) and in-match tactic changes.
// Only acts for teams with ai=true. Never changes anything for the human side.
import { FORMATIONS, SUGGEST_IP, IP_EXTRA } from './roles.js';
import { posFit } from './roles.js';
import { clamp } from './geom.js';

/**
 * @param {any} m Match
 * @param {boolean} [atBreak]
 * @param {boolean} [stoppage]
 */
export function aiManage(m, atBreak = false, stoppage = false) {
  if (m.phase === 'end' || m.phase === 'pens') return;
  for (const T of m.teams) {
    if (!T.ai) { if (!atBreak) humanAdvice(m, T); continue; }
    const side = T.side; const min = m.clock / 60;
    const diff = m.score[side] - m.score[1 - side] + (m.comp.agg ? m.comp.agg[side] - m.comp.agg[1 - side] : 0);
    // ── tactic changes (game state), each step once
    T.aiStep = T.aiStep || {};
    // "Sonuca git": the human side's assistant takes over substitutions only; the manager's tactics stay as set
    if (T.assistSkip) T.aiStep.chase1 = T.aiStep.chase2 = T.aiStep.hold1 = T.aiStep.hold2 = T.aiStep.reset = 1;
    const base = T.aiBase || (T.aiBase = { mentality: T.tac.mentality, waste: T.tac.waste });
    // v5 (COMFT): three or more down, the AI does not throw bodies forward (damage limitation); a chase already on is called off once.
    // Against the player brain an all-out chase at 0-3 only fed the leader's counters (18-vs-8 strength: 10+ goals in a quarter of matches)
    const limit = m.brainV && !T.assistSkip && (m.kComfT ?? 0) > 0 && diff <= -3;
    if (limit && T.aiStep.chase1 && !T.aiStep.limit) { T.aiStep.limit = 1; m.setTactics(side, { mentality: base.mentality, tempo: T.tac.tempo, line: Math.max(1, Math.min(T.tac.line, 2)) }); }
    if (!limit && diff < 0 && min > 60 && !T.aiStep.chase1) { T.aiStep.chase1 = 1; m.setTactics(side, { mentality: Math.min(5, base.mentality + 1), tempo: Math.min(3, T.tac.tempo + 1) }); }
    if (!limit && diff < 0 && min > 72 && !T.aiStep.chase2) {
      T.aiStep.chase2 = 1; const ch = { mentality: 5, line: Math.min(3, T.tac.line + 1), cross: 2 };
      // v2 tactics: switch the in-possession shape to a more attacking suggested pairing (e.g. 4-2-3-1 → 3-2-5)
      if (!T.legacyOnly) { const nx = (SUGGEST_IP[T.tac.formation] || []).find((f) => IP_EXTRA[f] && f !== (T.tac.ipFormation || T.tac.formation)); if (nx) ch.ipFormation = nx; }
      m.setTactics(side, ch);
    }
    if (diff === 1 && min > 78 && !T.aiStep.hold1) { T.aiStep.hold1 = 1; m.setTactics(side, { mentality: Math.max(2, base.mentality - 1), line: Math.max(1, T.tac.line - 1) }); } // sit deeper: invites late pressure
    if (diff >= 2 && min > 70 && !T.aiStep.hold2) { T.aiStep.hold2 = 1; m.setTactics(side, { waste: 1 }); }
    if (diff === 0 && T.aiStep.hold1 && !T.aiStep.reset) { T.aiStep.reset = 1; m.setTactics(side, { mentality: base.mentality, waste: base.waste }); }
    // ── substitutions: only during stoppages or at a break
    if (!(atBreak || stoppage)) continue;
    if (T.subsLeft <= 0) continue;
    const act = T.xi.filter((p) => !p.off);
    const bench = T.bench.filter((p) => !p.used && p.src.avail !== false);
    if (!bench.length) continue;
    const doSub = (out, why, prefer) => {
      const g = out.sd.g;
      let best = null, bv = -1;
      for (const b of bench) {
        if (b.used) continue;
        if ((g === 'GK') !== b.src.pos.includes('GK')) continue;
        const v = posFit(b.src.pos, prefer || g) * 2 + avg(b) / 10;
        if (v > bv) { bv = v; best = b; }
      }
      if (best && T.subsLeft > 0) { const res = m.sub(side, out.id, best.id, why); if (res.ok) bench.splice(bench.indexOf(best), 1); return res.ok; }
      return false;
    };
    // injuries first
    for (const p of act) if (p.mustGo || (p.injured && min > 30 && p.injured.severity === 'knock' && false)) doSub(p, 'injury');
    for (const p of act) if (p.injured && p.injured.severity === 'knock' && !p.off && T.subsLeft > 1 && min > 20) doSub(p, 'injury');
    if (min < 55 && !atBreak) continue;
    if (T.windows <= 0 && !T.inWindow && !atBreak) continue;
    let made = 0; const maxNow = atBreak ? 1 : 2;
    // game-state subs: chasing → forward on for a defensive player
    if (diff < 0 && min > 64 && !T.aiStep.attSub) {
      const out = act.filter((p) => ['DM', 'CB', 'FB'].includes(p.sd.g) && !p.isGK).sort((a, b) => a.cond - b.cond)[0];
      if (out && bench.some((b) => b.src.pos.includes('ST') || b.src.pos.includes('AMC'))) { if (doSub(out, 'tactical', 'ST')) { made++; T.aiStep.attSub = 1; } }
    }
    // fatigue / cards
    const tired = act.filter((p) => !p.isGK && (p.cond < 66 - (atBreak ? 10 : 0) || (p.yel && min > 60 && ['CB', 'FB', 'DM'].includes(p.sd.g) && T.subsLeft > 2)))
      .sort((a, b) => a.cond - b.cond);
    for (const p of tired) { if (made >= maxNow || T.subsLeft <= 0) break; if (min > 58 || atBreak) { if (doSub(p, p.yel ? 'card' : 'fatigue')) made++; } }
  }
}

/**
 * Assistant advice for the human side (no automatic action): emits {type:'advice', side, k:'sub', pid, reason}
 * at most once per player per reason. Reasons: 'injured' (carrying a knock), 'booked' (booked defender after 60'),
 * 'tired' (condition below the threshold AND clearly below the team's average), 'duel' (lost 6+ duels/tackles more
 * than won, second half only).
 * It is a short, ranked list, never "change everyone": one new message per check, the most urgent first
 * (injured > booked > most tired > duels), only when a fitting, fresher substitute is on the bench, a few minutes apart
 * (injuries at once), never more open calls than substitutions left and never more players in total than the side's
 * substitutions. Thresholds follow the assistant (T.staff.assistant): q20 flags fatigue at condition 66 from minute 20
 * and duels at 5; q10 = the defaults; q1 flags fatigue only below 58, from minute ~30, and never reads cards (q<6) or duels (q<8).
 */
function humanAdvice(m, T) {
  // the assistant's quality (team.staff.assistant 1..20, 10 = average) decides how early and how much he sees:
  // a good one flags fatigue a few points of condition earlier and reads losing duels sooner; a poor one only sees the obvious
  const q = T.staff?.assistant ?? 10, d = clamp((q - 10) / 10, -1, 1);
  const min = m.clock / 60; if (min < 25 - 5 * d || T.subsLeft <= 0) return;
  const tiredAt = 62 + 4 * d, duelAt = d >= 0.5 ? 3 : 4;
  T.advised = T.advised || new Set();
  T.advisedP = T.advisedP || new Map(); // pid → minute of the latest call
  const on = T.xi.filter((p) => !p.off);
  // calls still open: advised players still on the pitch, called in the last 15 minutes (an ignored call stops blocking)
  const open = on.filter((p) => T.advisedP.has(p.id) && min - T.advisedP.get(p.id) < 15).length;
  const totalCap = T.advisedCap ?? (T.advisedCap = T.subsLeft);
  const bench = T.bench.filter((b) => !b.used && b.src.avail !== false && !b.src.pos.includes('GK'));
  const avgCond = on.filter((p) => !p.isGK).reduce((s, p, _, a) => s + p.cond / a.length, 0);
  const cover = (p) => bench.some((b) => posFit(b.src.pos, p.sd.g) >= 0.4 && (b.cond ?? 100) >= p.cond + 10);
  const cands = [];
  for (const p of on) {
    if (p.isGK) continue;
    let reason = null, rank = 9;
    if (p.knock) { reason = 'injured'; rank = 0; }
    else if (q >= 6 && p.yel && min > 60 - 8 * Math.max(0, d) && ['CB', 'FB', 'DM', 'WB'].includes(p.sd.g)) { reason = 'booked'; rank = 1; }
    else if (p.cond < tiredAt && (p.cond <= avgCond - 5 || p.cond < tiredAt - 10)) { reason = 'tired'; rank = 2 + p.cond / 100; }
    else if (q >= 8 && min > 45 && (p.st.aerialL + p.st.tackles - p.st.tackleOk) - (p.st.aerialW + p.st.tackleOk) >= duelAt + 2) { reason = 'duel'; rank = 3; }
    if (!reason || T.advised.has(p.id + reason) || (reason !== 'injured' && T.advisedP.has(p.id))) continue; // one call per player (an injury can still follow)
    if (reason !== 'injured' && !cover(p)) continue;
    cands.push({ p, reason, rank });
  }
  if (!cands.length) return;
  cands.sort((a, b) => a.rank - b.rank);
  const c = cands[0];
  if (c.reason !== 'injured') {
    if (open >= Math.min(T.subsLeft, 2)) return;
    if (!T.advisedP.has(c.p.id) && T.advisedP.size >= totalCap) return;
    if (T.lastAdviceMin != null && min - T.lastAdviceMin < 6) return;
  }
  T.advised.add(c.p.id + c.reason); T.advisedP.set(c.p.id, min); T.lastAdviceMin = min;
  m.emit({ type: 'advice', side: T.side, k: 'sub', pid: c.p.id, reason: c.reason, cond: Math.round(c.p.cond) });
}

function avg(p) { const a = p.src.at; return (a.pas + a.fir + a.tec + a.dec + a.ant + a.pos + a.cmp + a.pac + a.sta + a.str + Math.max(a.fin, a.tck, a.dri, a.ref)) / 11; }
void FORMATIONS;

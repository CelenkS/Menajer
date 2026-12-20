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
    const base = T.aiBase || (T.aiBase = { mentality: T.tac.mentality, waste: T.tac.waste });
    if (diff < 0 && min > 60 && !T.aiStep.chase1) { T.aiStep.chase1 = 1; m.setTactics(side, { mentality: Math.min(5, base.mentality + 1), tempo: Math.min(3, T.tac.tempo + 1) }); }
    if (diff < 0 && min > 72 && !T.aiStep.chase2) {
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
 * at most once per player per reason. Reasons: 'tired' (condition < 62), 'booked' (booked defender after 60'),
 * 'injured' (carrying a knock), 'duel' (lost 4+ duels/tackles more than won after 30').
 * Thresholds follow the assistant (T.staff.assistant): q20 flags fatigue at condition 66 from minute 20 and duels at 3;
 * q10 = the defaults above; q1 flags fatigue only below 58, from minute ~30, and never reads cards (q<6) or duels (q<8).
 */
function humanAdvice(m, T) {
  // the assistant's quality (team.staff.assistant 1..20, 10 = average) decides how early and how much he sees:
  // a good one flags fatigue a few points of condition earlier and reads losing duels sooner; a poor one only sees the obvious
  const q = T.staff?.assistant ?? 10, d = clamp((q - 10) / 10, -1, 1);
  const min = m.clock / 60; if (min < 25 - 5 * d || T.subsLeft <= 0) return;
  const tiredAt = 62 + 4 * d, duelAt = d >= 0.5 ? 3 : 4;
  T.advised = T.advised || new Set();
  for (const p of T.xi) {
    if (p.off || p.isGK) continue;
    let reason = null;
    if (p.knock) reason = 'injured';
    else if (p.cond < tiredAt) reason = 'tired';
    else if (q >= 6 && p.yel && min > 60 - 8 * Math.max(0, d) && ['CB', 'FB', 'DM', 'WB'].includes(p.sd.g)) reason = 'booked';
    else if (q >= 8 && min > 30 && (p.st.aerialL + p.st.tackles - p.st.tackleOk) - (p.st.aerialW + p.st.tackleOk) >= duelAt) reason = 'duel';
    if (!reason || T.advised.has(p.id + reason)) continue;
    T.advised.add(p.id + reason);
    m.emit({ type: 'advice', side: T.side, k: 'sub', pid: p.id, reason, cond: Math.round(p.cond) });
  }
}

function avg(p) { const a = p.src.at; return (a.pas + a.fir + a.tec + a.dec + a.ant + a.pos + a.cmp + a.pac + a.sta + a.str + Math.max(a.fin, a.tck, a.dri, a.ref)) / 11; }
void FORMATIONS;

// In-match tactical advice from the assistant manager ("Taktik önerisi").
// Pure logic: a plain snapshot of the match goes in, at most one suggestion {id, text, patch} comes out.
// The patch is a partial team-tactics object for match.setTactics(side, patch) (fields as in src/match/tactics.js).
//
// Priority: red card (us / them) → late lead: protect it → trailing after the hour: push → opponent dominating
// the chances (xG): drop the line, narrow the block → opponent attacking down one flank → tired while pressing hard
// → several of ours on a yellow: stay on your feet.
// Throttle: first suggestion not before 12–15' (better assistant earlier), then one every 14 − 5·d minutes
// (d = (assistant − 10) / 10 in −1..1), at most 5 a match, never the same one twice, never one the tactic already follows.
// A weak assistant (below 7) does not read the flanks and needs bigger signals (coarser thresholds).
// Red cards are urgent: they skip the first-minute and gap rules (still count towards the five).

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const W = 68, L = 105, CY = W / 2;

/** assistant quality 1..20 → d in −1..1 (10 = 0) */
const qOf = (q) => (Number.isFinite(Number(q)) && q !== null && q !== '' ? Number(q) : 10);
export const assistantD = (q) => clamp((qOf(q) - 10) / 10, -1, 1);

/** throttle settings for an assistant of quality q */
export function adviceCfg(q) {
  const d = assistantD(q);
  return {
    d, firstMin: Math.round(13.5 - 1.5 * d), gap: 14 - 5 * d, max: 5,
    flank: qOf(q) >= 7,
    leadMin: d >= 0 ? 75 : 78, trailMin: d >= 0 ? 60 : 65,
    xgGap: 0.75 - 0.25 * d, shotGap: d >= 0 ? 3 : 4, xgMin: 15,
    flankShare: 0.64 - 0.06 * d, flankN: 28, flankMin: 18,
    tiredCond: 60 + 5 * d, yellows: d >= 0 ? 2 : 3,
  };
}

/** keep only the patch fields that differ from the current tactic */
function diff(patch, tac) { const o = {}; for (const k of Object.keys(patch)) if (tac[k] !== patch[k]) o[k] = patch[k]; return o; }

/**
 * Candidate suggestions in priority order for a snapshot.
 * @param {{min:number, score:number[], xg:number[], shots:number[], poss?:number[], reds:number[], yellows:number,
 *   cond:number, flank?:{left:number,right:number}, tac:any}} s index 0 = us, 1 = them; flank = the opponent's attacks down
 *   ITS left / right; cond = average condition of our outfield players on the pitch
 * @param {ReturnType<typeof adviceCfg>} c
 * @returns {{id:string, text:string, patch:any, urgent?:boolean}[]}
 */
export function candidates(s, c) {
  const t = Object.assign({ mentality: 3, tempo: 2, press: 2, line: 2, width: 2, dwidth: 2, waste: 0, tackle: 2, overlapL: 0, overlapR: 0, force: 'mixed' }, s.tac || {});
  const out = []; const lead = s.score[0] - s.score[1];
  if (s.reds[0] > s.reds[1]) out.push({ id: 'redUs', urgent: true, text: 'On kişi kaldık: bir kademe geri çekilip blokları sıkılaştıralım, savunma hattını düşürelim.',
    patch: { mentality: clamp(t.mentality - 1, 1, 5), line: clamp(t.line - 1, 1, 3), press: clamp(Math.min(t.press, 2), 1, 3) } });
  if (s.reds[1] > s.reds[0]) out.push({ id: 'redThem', urgent: true, text: 'Rakip on kişi kaldı: topu ayağımızda tutalım, sahayı genişletip boşluğu kullanalım.',
    patch: { mentality: clamp(t.mentality + 1, 1, 5), width: 3 } });
  if (s.min >= c.leadMin && lead > 0) out.push({ id: 'protect', text: 'Skoru koruyalım: tempoyu düşür, zaman geçir.',
    patch: { tempo: 1, waste: 2, mentality: Math.min(t.mentality, lead >= 2 ? 3 : 2) } });
  if (s.min >= c.trailMin && lead < 0) out.push({ id: 'chase', text: lead <= -2 ? 'İki gol gerideyiz: risk alalım, daha hücumcu oynayıp önde baskı yapalım, tempoyu artıralım.' : 'Gerideyiz: bir kademe daha hücumcu oynayalım, daha önde baskı yapıp tempoyu artıralım.',
    patch: { mentality: clamp(t.mentality + 1, 1, 5), press: clamp(t.press + 1, 1, 3), tempo: 3 } });
  if (s.min >= c.xgMin && s.xg[1] - s.xg[0] >= c.xgGap && s.shots[1] - s.shots[0] >= c.shotGap) out.push({ id: 'dominated', text: 'Rakip pozisyonları üst üste buluyor: savunma hattını biraz geri çekip bloğu daraltalım, arkamızda boşluk kalmasın.',
    patch: { line: clamp(t.line - 1, 1, 3), dwidth: clamp(t.dwidth - 1, 1, 3) } });
  if (c.flank && s.flank && s.min >= c.flankMin) {
    const n = s.flank.left + s.flank.right;
    if (n >= c.flankN) {
      const sh = s.flank.left / n;
      // their left flank is our right side (the teams face each other)
      if (sh >= c.flankShare) out.push({ id: 'flankR', text: 'Rakip sol kanattan geliyor: o taraftaki beki geride tutalım, rakibi içeri yönlendirelim.', patch: { overlapR: 0, force: 'inside' } });
      else if (1 - sh >= c.flankShare) out.push({ id: 'flankL', text: 'Rakip sağ kanattan geliyor: o taraftaki beki geride tutalım, rakibi içeri yönlendirelim.', patch: { overlapL: 0, force: 'inside' } });
    }
  }
  if (t.press >= 3 && s.cond < c.tiredCond) out.push({ id: 'tired', text: 'Oyuncular yoruldu, bu baskıyı sürdüremeyiz: presi bir kademe azaltalım.', patch: { press: 2 } });
  else if (t.press >= 2 && s.cond < c.tiredCond - 10) out.push({ id: 'tired', text: 'Takım iyice yoruldu: presi azaltıp enerjimizi koruyalım.', patch: { press: clamp(t.press - 1, 1, 3) } });
  if (s.yellows >= c.yellows && t.tackle >= 2) out.push({ id: 'cards', text: `${s.yellows} oyuncumuz sarı kartlı: ayakta kalalım, sert ikili mücadeleye girmeyelim.`, patch: { tackle: 1 } });
  for (const a of out) a.patch = diff(a.patch, t);
  return out.filter((a) => Object.keys(a.patch).length);
}

/**
 * The throttled advisor of one team. observe(E) on match events (samples where the opponent attacks), check(E) →
 * a suggestion or null. Also usable on a plain snapshot: next(snapshot).
 * @param {{side:number, assistant?:number}} o
 */
export function createMatchAdvisor(o) {
  const side = o.side | 0; const c = adviceCfg(o.assistant);
  const given = new Set(); let last = -99; let count = 0;
  const flank = { left: 0, right: 0 }; let lastBucket = -1;
  /** the next suggestion for this snapshot (null: none, or throttled) */
  function next(s) {
    if (count >= c.max) return null;
    for (const a of candidates(Object.assign({ flank }, s), c)) {
      if (given.has(a.id)) continue;
      if (!a.urgent && (s.min < c.firstMin || s.min - last < c.gap)) continue;
      given.add(a.id); count++; last = s.min;
      return { id: a.id, text: a.text, patch: a.patch, min: s.min };
    }
    return null;
  }
  /** count the opponent's final-third possession down each of its flanks (once per 3 s of match clock) */
  function observe(E) {
    if (!E || !c.flank) return; const opp = 1 - side; const b = E.ball;
    if (!b || E.poss !== opp || E.restart) return;
    const bucket = Math.floor((E.clock || 0) / 3); if (bucket === lastBucket) return;
    const dir = E.dirOf ? E.dirOf(opp) : 1; const ax = dir > 0 ? b.x : L - b.x; const ay = dir > 0 ? b.y : W - b.y;
    if (ax < L * 0.6 || Math.abs(ay - CY) < 10) return;
    lastBucket = bucket; if (ay < CY) flank.left++; else flank.right++;
  }
  function check(E) { const s = snapshotOf(E, side); return s ? next(s) : null; }
  return { next, observe, check, cfg: c, flank, get count() { return count; } };
}

/** plain snapshot of the engine match for team `side` (index 0 = us) */
export function snapshotOf(E, side) {
  if (!E || !E.teams || !E.teams[side]) return null; const opp = 1 - side;
  const T = E.teams[side], O = E.teams[opp];
  const on = (X) => (X.xi || []).filter((p) => !p.off && !p.red);
  const outf = on(T).filter((p) => !p.isGK);
  const cond = outf.length ? outf.reduce((a, p) => a + (p.cond ?? 100), 0) / outf.length : 100;
  const reds = (X) => (X.xi || []).filter((p) => p.red).length;
  const min = typeof E.minNum === 'function' ? E.minNum() : (E.state && parseInt(E.state.min, 10)) || 0;
  const sc = E.score || [0, 0]; const pp = (E.state && E.state.possPct) || [50, 50];
  return { min, score: [sc[side], sc[opp]], xg: [T.stats?.xg || 0, O.stats?.xg || 0], shots: [T.stats?.shots || 0, O.stats?.shots || 0], poss: [pp[side], pp[opp]],
    reds: [reds(T), reds(O)], yellows: on(T).filter((p) => p.yel > 0).length, cond, tac: T.tac };
}

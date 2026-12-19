// Calibration harness: N AI-vs-AI full-engine matches (parallel workers), every ARCHITECTURE §4 target.
// Usage: node tests/match-calibrate.mjs [N=200] [workers=4] [--json out.json] [--world virtual|real] [--tune '{"KSHOT":0.28}']
//   --world: real game inputs — fixtures of a T1 generated world through game.engineOptions() (AI tactics, real squads).
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const SELF = fileURLToPath(import.meta.url);

/** Play one calibration match. Strengths spread like a typical league (levels 9.5..14.5). */
export async function playOne(i, opt = {}) {
  const { simulateMatch } = await import('../src/match/engine.js');
  const { aiTactics } = await import('../src/match/tactics.js');
  const { makeTeam, teamLevel } = await import('./match-fixtures.mjs');
  const { makeRng } = await import('../src/match/geom.js');
  const r = makeRng('cal' + (opt.base || 0) + ':' + i);
  const lh = 9.5 + r() * 5, la = 9.5 + r() * 5;
  const home = makeTeam(lh, 'h' + i + (opt.base || ''), { id: 1 }), away = makeTeam(la, 'a' + i + (opt.base || ''), { id: 2 });
  const styles = ['balanced', 'balanced', 'possession', 'counter', 'pressing', 'wing', 'defensive'];
  const th = aiTactics({ style: styles[Math.floor(r() * styles.length)], rel: lh - la, rng: r });
  const ta = aiTactics({ style: styles[Math.floor(r() * styles.length)], rel: la - lh, rng: r, oppTactics: th });
  const t0 = performance.now();
  const { result, match } = simulateMatch({ home, away, tactics: { home: th, away: ta }, seed: 'm' + i + (opt.base || ''), attendance: 5000 + r() * 40000, lite: true, ...(opt.tune ? { tune: opt.tune } : {}) });
  const ms = performance.now() - t0;
  const ev = match.events;
  const goals = ev.filter((e) => e.type === 'goal');
  const shots = ev.filter((e) => e.type === 'shot');
  return {
    ms, hg: result.hg, ag: result.ag, lh: teamLevel(home), la: teamLevel(away), s: result.stats,
    goalMins: goals.map((g) => g.t / 60), bigShots: shots.filter((s) => s.big && s.kind !== 'pen').length, bigGoals: shots.filter((s) => s.big && s.kind !== 'pen' && s.outcome === 'goal').length,
    skills: ev.filter((e) => e.type === 'skill').length, keeperHold: ev.filter((e) => e.type === 'save' && e.held).length,
    errGoals: goals.filter((g) => g.err).length, injuriesOff: ev.filter((e) => e.type === 'injury' && e.severity === 'off').length,
    added: ev.filter((e) => e.type === 'added').map((e) => e.add), endClock: match.clock,
  };
}

let GAME = null, FIX = null;
/** Play fixture i of a T1 generated world (same inputs the game passes to the engine). */
export async function playWorld(i, mode = 'virtual', tune = null) {
  if (!GAME) {
    const { newCareer } = await import('../src/game/game.js');
    GAME = await newCareer({ mode, seed: 7 });
    // league fixtures only (round-robin comps), interleaved across competitions
    const by = {}; for (const f of Object.values(GAME.W.fixtures)) if (!f.result && !f.tieId) (by[f.compId] ||= []).push(f);
    const lists = Object.values(by).filter((l) => l.length >= 90); FIX = [];
    for (let k = 0; FIX.length < 4000 && k < 400; k++) for (const l of lists) if (l[k]) FIX.push(l[k]);
  }
  const { simulateMatch } = await import('../src/match/engine.js');
  const { teamLevel } = await import('./match-fixtures.mjs');
  const f = FIX[(i * 7) % FIX.length];
  const o = GAME.engineOptions(f.id);
  const t0 = performance.now();
  const { result, match } = simulateMatch({ ...o, lite: true, ...(tune ? { tune } : {}) });
  const ms = performance.now() - t0;
  const ev = match.events;
  const goals = ev.filter((e) => e.type === 'goal'); const shots = ev.filter((e) => e.type === 'shot');
  const lvl = (T) => T.xi.reduce((a, p) => a + Object.values(p.src.at).reduce((x, y) => x + y, 0) / Object.keys(p.src.at).length, 0) / T.xi.length;
  void teamLevel;
  return {
    ms, hg: result.hg, ag: result.ag, lh: lvl(match.teams[0]), la: lvl(match.teams[1]), s: result.stats,
    goalMins: goals.map((g) => g.t / 60), bigShots: shots.filter((s) => s.big && s.kind !== 'pen').length, bigGoals: shots.filter((s) => s.big && s.kind !== 'pen' && s.outcome === 'goal').length,
    skills: ev.filter((e) => e.type === 'skill').length, keeperHold: ev.filter((e) => e.type === 'save' && e.held).length,
    errGoals: goals.filter((g) => g.err).length, injuriesOff: ev.filter((e) => e.type === 'injury' && e.severity === 'off').length,
    added: ev.filter((e) => e.type === 'added').map((e) => e.add), endClock: match.clock,
    tac: [o.home.tactics, o.away.tactics].map((t) => { t = t || {}; return [t.formation, t.mentality, t.tempo, t.engage, t.line, t.press, t.direct, t.counter ? 1 : 0, t.cpress ? 1 : 0].join(','); }),
  };
}

function summarize(R) {
  const n = R.length; const sum = (f) => R.reduce((a, r) => a + f(r), 0); const avg = (f) => sum(f) / n;
  const both = (k) => avg((r) => r.s[0][k] + r.s[1][k]);
  const goals = both('goalsOut') >= 0 ? avg((r) => r.hg + r.ag) : 0;
  const totG = sum((r) => r.hg + r.ag) || 1;
  const shots = both('shots'), sot = both('sot');
  const H = R.filter((r) => r.hg > r.ag).length / n, D = R.filter((r) => r.hg === r.ag).length / n;
  const poss = R.map((r) => r.s[0].poss).sort((a, b) => a - b);
  const pct = (q) => poss[Math.floor(q * (n - 1))];
  // strength (level diff incl. home) vs goal diff correlation
  const xs = R.map((r) => r.lh - r.la), ys = R.map((r) => r.hg - r.ag);
  const corr = (a, b) => { const ma = a.reduce((x, y) => x + y) / a.length, mb = b.reduce((x, y) => x + y) / b.length; let c = 0, va = 0, vb = 0; for (let i = 0; i < a.length; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb || 1); };
  const late = R.reduce((a, r) => a + r.goalMins.filter((m) => m >= 75).length, 0) / totG;
  const rows = [
    ['Shots per match', shots.toFixed(1), '~25'],
    ['On target %', (100 * sot / shots).toFixed(1), '33–38'],
    ['Goals per match', goals.toFixed(2), '2.6–2.9'],
    ['Outside-box goals %', (100 * sum((r) => r.s[0].goalsOut + r.s[1].goalsOut) / totG).toFixed(1), '10–15'],
    ['Header goals %', (100 * sum((r) => r.s[0].goalsHead + r.s[1].goalsHead) / totG).toFixed(1), '15–20'],
    ['Direct FK goals / match', both('goalsFk').toFixed(3), '~0.04'],
    ['Penalties / match', both('pensWon').toFixed(2), '0.25–0.30'],
    ['Corners / match', both('corners').toFixed(1), '~10'],
    ['H / D / A %', `${(100 * H).toFixed(0)} / ${(100 * D).toFixed(0)} / ${(100 * (1 - H - D)).toFixed(0)}`, '45 / 26 / 29'],
    ['r(strength, GD)', corr(xs, ys).toFixed(2), '~0.5'],
    ['Possession p10–p90 (home)', `${pct(0.1)}–${pct(0.9)} (min ${poss[0]}, max ${poss[n - 1]})`, '~30–70'],
    ['Error goals / match', avg((r) => r.errGoals).toFixed(2), '~0.1'],
    ['Big chances / match (excl. pens)', avg((r) => r.bigShots).toFixed(2), '~3–4'],
    ['Big-chance conversion % (excl. pens)', (100 * sum((r) => r.bigGoals) / Math.max(1, sum((r) => r.bigShots))).toFixed(1), '38–45'],
    ['Goals / xG', (totG / sum((r) => r.s[0].xg + r.s[1].xg)).toFixed(2), '~1.0'],
    ['Blocked % of shots', (100 * both('blocked') / shots).toFixed(1), '~25'],
    ['Header shots / match', both('headers').toFixed(1), '~4.5'],
    ['Outside-box shots %', (100 * both('outBox') / shots).toFixed(1), '~35'],
    ['Woodwork / match', both('wood').toFixed(2), '~0.5'],
    ['Passes / completion %', `${both('passes').toFixed(0)} / ${(100 * both('passOk') / both('passes')).toFixed(1)}`, '850–950 / 80–84'],
    ['Crosses (ok%)', `${both('crosses').toFixed(1)} (${(100 * both('crossOk') / Math.max(1, both('crosses'))).toFixed(0)}%)`, '35–40 (~22%)'],
    ['Fouls / match', both('fouls').toFixed(1), '22–26'],
    ['Yellow / red', `${both('yel').toFixed(2)} / ${both('red').toFixed(2)}`, '3.5–4.5 / 0.12–0.15'],
    ['Offsides', both('offsides').toFixed(2), '3.5–4'],
    ['Throw-ins', both('throws').toFixed(1), '~40'],
    ['Injuries (all / forced off) per match', `${both('injuries').toFixed(2)} / ${avg((r) => r.injuriesOff).toFixed(2)}`, '~0.55 (1 per team per 3–4)'],
    ['Take-ons / success %', `${both('dribbles').toFixed(1)} / ${(100 * both('dribOk') / Math.max(1, both('dribbles'))).toFixed(0)}%`, '~18–24 / ~45–50'],
    ['Skill moves / match', avg((r) => r.skills).toFixed(1), 'visible, ~5–12'],
    ['Keeper catches / saves', `${avg((r) => r.keeperHold).toFixed(1)} / ${both('saves').toFixed(1)}`, 'most routine saves held'],
    ['Goals after 75\' %', (100 * late).toFixed(1), '~23'],
    ['0-0 % / 7+ goals %', `${(100 * R.filter((r) => r.hg + r.ag === 0).length / n).toFixed(1)} / ${(100 * R.filter((r) => r.hg + r.ag >= 7).length / n).toFixed(1)}`, '~7 / ≤3'],
    ['Added time 1st/2nd half (avg)', `${avg((r) => r.added[0] || 0).toFixed(1)} / ${avg((r) => r.added[1] || 0).toFixed(1)}`, '~2 / ~5'],
    ['Full match ms (avg / max)', `${avg((r) => r.ms).toFixed(0)} / ${Math.max(...R.map((r) => r.ms)).toFixed(0)}`, '< 1500'],
  ];
  return { n, rows };
}

if (isMainThread && process.argv[1] === SELF) {
  const N = Number(process.argv[2] || 200), NW = Number(process.argv[3] || Math.min(4, os.cpus().length));
  const base = process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : '';
  const world = process.argv.includes('--world') ? process.argv[process.argv.indexOf('--world') + 1] : '';
  const tune = process.argv.includes('--tune') ? JSON.parse(process.argv[process.argv.indexOf('--tune') + 1]) : null;
  const out = []; let next = 0, done = 0;
  await new Promise((res) => {
    for (let w = 0; w < NW; w++) {
      const wk = new Worker(SELF, { workerData: { base, world, tune } });
      const feed = () => { if (next < N) wk.postMessage(next++); else wk.terminate(); };
      wk.on('message', (r) => { out.push(r); done++; if (done === N) res(); feed(); });
      wk.on('error', (e) => { console.error(e); process.exit(1); });
      feed();
    }
  });
  const { n, rows } = summarize(out);
  console.log(`\nCalibration over ${n} AI-vs-AI matches${world ? ' (T1 ' + world + ' world fixtures)' : ' (synthetic squads)'}\n`);
  console.log('| Measure | Engine | Target |\n|---|---|---|');
  for (const r of rows) console.log(`| ${r[0]} | ${r[1]} | ${r[2]} |`);
  if (process.argv.includes('--json')) { const fs = await import('node:fs'); fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(out)); }
} else if (!isMainThread) {
  parentPort.on('message', async (i) => { parentPort.postMessage(workerData.world ? await playWorld(i, workerData.world, workerData.tune) : await playOne(i, { base: workerData.base, tune: workerData.tune })); });
}

export { summarize };

// Instruction-effects harness: each variant vs the default tactic on level-matched teams,
// common random seeds, both venues. Prints a delta table (variant minus mirror baseline).
// Usage: node tests/match-effects.mjs [N per variant=40] [workers=4] [filter]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
const SELF = fileURLToPath(import.meta.url);

export const VARIANTS = {
  base: {},
  'mentality 1': { mentality: 1 }, 'mentality 2': { mentality: 2 }, 'mentality 4': { mentality: 4 }, 'mentality 5': { mentality: 5 },
  'tempo 1': { tempo: 1 }, 'tempo 3': { tempo: 3 }, 'width 1': { width: 1 }, 'width 3': { width: 3 },
  'direct 1': { direct: 1 }, 'direct 3': { direct: 3 }, 'engage 1': { engage: 1 }, 'engage 3': { engage: 3 },
  'line 1': { line: 1 }, 'line 3': { line: 3 }, 'press 1': { press: 1 }, 'press 3': { press: 3 }, 'dwidth 1': { dwidth: 1 }, 'dwidth 3': { dwidth: 3 },
  counter: { counter: true }, cpress: { cpress: true }, playOut: { playOut: true }, 'cross 0': { cross: 0 }, 'cross 2': { cross: 2 },
  'crossType low': { crossType: 'low' }, 'crossType high': { crossType: 'high' }, trap: { trap: true }, 'tackle 1': { tackle: 1 }, 'tackle 3': { tackle: 3 },
  'marking man': { marking: 'man' }, 'shoot 0': { shoot: 0 }, 'shoot 2': { shoot: 2 }, 'dribble 0': { dribble: 0 }, 'dribble 2': { dribble: 2 }, 'waste 2 (when leading)': { waste: 2 },
  'focus left': { focus: 'left' },
  'x press3 1presser': { press: 3, _p: { pressers: 1 } },
  'x press3 rate1': { press: 3, _p: { pressRate: 1 } },
  'x press3 dist2': { press: 3, _p: { pressDist: 3.5 } },
  'style: tiki-taka': { formation: '4-3-3', direct: 1, tempo: 2, press: 3, engage: 3, line: 3, cpress: true, playOut: true, cross: 0, width: 3 },
  'style: gegenpress': { formation: '4-2-3-1', press: 3, engage: 3, line: 3, cpress: true, tempo: 3, tackle: 3 },
  'style: low block counter': { formation: '4-4-2', mentality: 2, direct: 3, counter: true, engage: 1, line: 1, press: 1, tempo: 3 },
  'style: park the bus': { formation: '5-4-1', mentality: 1, engage: 1, line: 1, press: 1, counter: true, waste: 2, dwidth: 1 },
  'style: wing play': { formation: '4-4-2', width: 3, cross: 2, crossType: 'high' },
  'style: all-out attack': { formation: '4-3-3', mentality: 5, tempo: 3, line: 3, engage: 3, press: 3 },
  // round 3: detailed instructions
  'passStyle feet': { passStyle: 'feet' }, 'passStyle space': { passStyle: 'space' }, workBox: { workBox: true }, 'overlap both': { overlapL: 1, overlapR: 1 }, 'underlap both': { overlapL: -1, overlapR: -1 },
  'crossType whipped': { crossType: 'whipped' }, 'focus centre': { focus: 'centre' }, 'focus right': { focus: 'right' }, 'creative 1': { creative: 1 }, 'creative 3': { creative: 3 }, earlyCross: { earlyCross: true },
  'distTo cbs': { distTo: 'cbs' }, 'distTo targetman': { distTo: 'targetman' }, 'gkDist long': { gkDist: 'long' }, 'gkSpeed quick': { gkSpeed: 'quick' }, 'gkSpeed slow': { gkSpeed: 'slow' },
  'trigger 1': { trigger: 1 }, 'trigger 3': { trigger: 3 }, preventShort: { preventShort: true }, 'force outside': { force: 'outside' }, 'force inside': { force: 'inside' },
  'stepUp 1': { stepUp: 1 }, 'stepUp 3': { stepUp: 3 }, tightMark: { tightMark: true }, 'man + tight': { marking: 'man', tightMark: true },
  'opp: press+tight ST': { opp: { ST: { press: 1, tight: 1, tackle: 1, foot: 1 } } },
  'x all-in direct': { passStyle: 'space', direct: 3, tempo: 3, mentality: 5, earlyCross: true, creative: 3, trigger: 3, stepUp: 3, gkSpeed: 'quick' },
  'x all-in control': { passStyle: 'feet', direct: 1, tempo: 1, workBox: true, creative: 1, distTo: 'cbs', gkSpeed: 'slow', stepUp: 1, trigger: 1 },
  'fam 0.3': { _fam: 0.3 }, 'fam 0.6': { _fam: 0.6 }, 'fam 0.9': { _fam: 0.9 },
  'formation 3-5-2': { formation: '3-5-2' }, 'formation 4-4-2': { formation: '4-4-2' }, 'formation 4-3-3': { formation: '4-3-3' }, 'formation 5-3-2': { formation: '5-3-2' },
};

async function play(job) {
  const { simulateMatch } = await import('../src/match/engine.js');
  const { normTactics, defaultTactics } = await import('../src/match/tactics.js');
  const { makeTeam } = await import('./match-fixtures.mjs');
  const { makeRng } = await import('../src/match/geom.js');
  const r = makeRng('fx' + job.i);
  const lv = 10 + r() * 4, lo = lv + (r() - 0.5) * 1.5;
  const me = makeTeam(lv, 'me' + job.i, { id: 1 }), op = makeTeam(lo, 'op' + job.i, { id: 2 });
  const { _fam, ...tvar } = VARIANTS[job.v];
  if (_fam != null) me.familiarity = _fam; // tactical familiarity of our side only (opponent: engine default)
  const tv = normTactics({ ...defaultTactics(), ...tvar });
  const home = job.i % 2 === 0;
  const { result, match } = simulateMatch({ home: home ? me : op, away: home ? op : me, tactics: home ? { home: tv, away: defaultTactics() } : { home: defaultTactics(), away: tv }, seed: 'fx' + job.i, lite: true });
  const s = home ? 0 : 1; const S = result.stats;
  const cond = match.teams[s].xi.filter((p) => !p.off).reduce((a, p) => a + p.cond, 0) / 11;
  return { v: job.v, gf: s ? result.ag : result.hg, ga: s ? result.hg : result.ag, xf: S[s].xg, xa: S[1 - s].xg, sf: S[s].shots, sa: S[1 - s].shots, poss: S[s].poss, fouls: S[s].fouls, yel: S[s].yel + 3 * S[s].red,
    pass: S[s].passes, pacc: S[s].passOk / Math.max(1, S[s].passes), cross: S[s].crosses, off: S[1 - s].offsides, regHigh: S[s].regHigh || 0, cond, pts: (s ? result.ag > result.hg : result.hg > result.ag) ? 3 : result.hg === result.ag ? 1 : 0 };
}

if (isMainThread && process.argv[1] === SELF) {
  const N = Number(process.argv[2] || 40), NW = Number(process.argv[3] || 4), filt = process.argv[4];
  const names = Object.keys(VARIANTS).filter((k) => !filt || k === 'base' || filt.split(',').some((f) => k.includes(f)));
  const jobs = []; for (const v of names) for (let i = 0; i < N; i++) jobs.push({ v, i });
  const out = []; let next = 0;
  await new Promise((res) => {
    let live = NW;
    for (let w = 0; w < NW; w++) {
      const wk = new Worker(SELF);
      const feed = () => { if (next < jobs.length) wk.postMessage(jobs[next++]); else { wk.terminate(); if (--live === 0) res(); } };
      wk.on('message', (r) => { out.push(r); feed(); }); wk.on('error', (e) => { console.error(e); process.exit(1); }); feed();
    }
  });
  const agg = {}; for (const r of out) { const a = agg[r.v] || (agg[r.v] = { n: 0 }); a.n++; for (const k in r) if (k !== 'v') a[k] = (a[k] || 0) + r[k]; }
  const B = agg.base; const m = (a, k) => a[k] / a.n;
  const keys = ['xf', 'xa', 'gf', 'ga', 'sf', 'sa', 'poss', 'pacc', 'fouls', 'yel', 'cond', 'pts'];
  console.log(`\nInstruction effects (n=${N} per variant, vs default; Δ = variant − base)\n`);
  console.log('| Variant | xG for | xG agst | xGD Δ | Goals F–A | Shots F–A | Poss | Pass% | High regains | Fouls | Cards | End cond | Pts/g |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const v of names) {
    const a = agg[v]; if (!a) continue;
    const d = (k, f = 2) => { const x = m(a, k), b = m(B, k); return v === 'base' ? x.toFixed(f) : `${x.toFixed(f)} (${x - b >= 0 ? '+' : ''}${(x - b).toFixed(f)})`; };
    const xgd = m(a, 'xf') - m(a, 'xa') - (m(B, 'xf') - m(B, 'xa'));
    console.log(`| ${v} | ${d('xf')} | ${d('xa')} | ${v === 'base' ? (m(a, 'xf') - m(a, 'xa')).toFixed(2) : (xgd >= 0 ? '+' : '') + xgd.toFixed(2)} | ${m(a, 'gf').toFixed(2)}–${m(a, 'ga').toFixed(2)} | ${m(a, 'sf').toFixed(1)}–${m(a, 'sa').toFixed(1)} | ${d('poss', 1)} | ${(100 * m(a, 'pacc')).toFixed(1)} | ${d('regHigh', 1)} | ${d('fouls', 1)} | ${m(a, 'yel').toFixed(2)} | ${m(a, 'cond').toFixed(0)} | ${m(a, 'pts').toFixed(2)} |`);
  }
  void keys;
  if (process.argv.includes('--json')) { const fs = await import('node:fs'); fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(agg)); }
} else if (!isMainThread) parentPort.on('message', async (j) => parentPort.postMessage(await play(j)));

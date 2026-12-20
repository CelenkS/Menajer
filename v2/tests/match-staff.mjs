// Backroom staff in the match: paired simulations (same teams, same seeds), staffed side best vs worst.
// Prints, per role, the mean change in the staffed side's xG difference / goal difference and the paired standard error.
// Usage: node tests/match-staff.mjs [pairs=100] [workers=4] [filter]
// Each pair = one fixture played at both venues (the staffed side home, then away), so 100 pairs = 200 matches per variant.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
const SELF = fileURLToPath(import.meta.url);

/** [label, best staff, worst staff]; the opponent always has no staff input (neutral 10s, no analyst). */
export const PAIRS = [
  ['gk coach 20 vs 1', { gk: 20 }, { gk: 1 }],
  ['analyst 20 vs none', { analyst: 20 }, { analyst: 0 }],
  ['assistant 20 vs 1', { assistant: 20 }, { assistant: 1 }],
  ['new three: best vs worst', { gk: 20, analyst: 20, assistant: 20 }, { gk: 1, analyst: 0, assistant: 1 }],
  ['all five (+set piece, fitness)', { gk: 20, analyst: 20, assistant: 20, setpiece: 20, fitness: 20 }, { gk: 1, analyst: 0, assistant: 1, setpiece: 1, fitness: 1 }],
];

/** One match: returns the staffed side's numbers. */
export async function play(i, venue, staff, level = 12) {
  const { simulateMatch } = await import('../src/match/engine.js');
  const { makeTeam } = await import('./match-fixtures.mjs');
  const A = makeTeam(level, 'sA' + i, { id: 1, staff }), B = makeTeam(level, 'sB' + i, { id: 2 });
  const [home, away] = venue === 0 ? [A, B] : [B, A];
  const { result } = simulateMatch({ home, away, seed: 'staff' + i + ':' + venue, attendance: 20000, lite: true });
  const me = venue, op = 1 - venue, s = result.stats;
  return { xg: s[me].xg, xga: s[op].xg, g: result.score[me], ga: result.score[op], err: s[me].errors || 0, saves: s[me].saves || 0 };
}

async function main() {
  const N = +(process.argv[2] || 100), NW = +(process.argv[3] || 4), filt = process.argv[4] || '';
  const jobs = [];
  for (const [label, best, worst] of PAIRS) {
    if (filt && !label.includes(filt)) continue;
    for (let i = 0; i < N; i++) for (const venue of [0, 1]) for (const k of ['best', 'worst']) jobs.push({ label, i, venue, k, staff: k === 'best' ? best : worst });
  }
  const out = new Map(); let next = 0, done = 0; const t0 = Date.now();
  await new Promise((resolve) => {
    for (let w = 0; w < NW; w++) {
      const wk = new Worker(SELF, { workerData: { worker: true } });
      const feed = () => { if (next < jobs.length) wk.postMessage(jobs[next++]); else wk.terminate(); };
      wk.on('message', (r) => { out.set(r.key, r.res); if (++done === jobs.length) resolve(); feed(); });
      feed();
    }
  });
  console.log(`${N} pairs × 2 venues per variant, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  console.log('variant'.padEnd(34), 'ΔxGdiff', '  ±se ', ' ΔxG  ', ' ΔxGA ', ' Δgoaldiff', ' ±se ', ' ΔGA ');
  for (const [label] of PAIRS) {
    if (filt && !label.includes(filt)) continue;
    const d = { xgd: [], xg: [], xga: [], gd: [], ga: [] };
    for (let i = 0; i < N; i++) for (const venue of [0, 1]) {
      const b = out.get(`${label}|${i}|${venue}|best`), w = out.get(`${label}|${i}|${venue}|worst`);
      d.xgd.push((b.xg - b.xga) - (w.xg - w.xga)); d.xg.push(b.xg - w.xg); d.xga.push(b.xga - w.xga); d.gd.push((b.g - b.ga) - (w.g - w.ga)); d.ga.push(b.ga - w.ga);
    }
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const se = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1) / a.length); };
    const f = (v) => (v >= 0 ? '+' : '') + v.toFixed(3);
    console.log(label.padEnd(34), f(mean(d.xgd)).padStart(7), ('±' + se(d.xgd).toFixed(3)).padStart(6), f(mean(d.xg)).padStart(6), f(mean(d.xga)).padStart(6), f(mean(d.gd)).padStart(9), ('±' + se(d.gd).toFixed(3)).padStart(6), f(mean(d.ga)).padStart(6));
  }
}

if (isMainThread) main();
else if (workerData?.worker) parentPort.on('message', async (j) => { const res = await play(j.i, j.venue, j.staff); parentPort.postMessage({ key: `${j.label}|${j.i}|${j.venue}|${j.k}`, res }); });

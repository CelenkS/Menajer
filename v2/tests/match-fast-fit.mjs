// Fit fast.js quickResult() against the full engine.
// 1) plays N full-engine matches (workers) with random strengths, AI styles and crowds, recording unit ratings + xG + goals;
// 2) least-squares fit of log(xG) on strength features (tactic modifiers from the effects table are offsets);
// 3) replays the same fixtures with quickResult and prints engine vs fast aggregates.
// Usage: node tests/match-fast-fit.mjs [N=300] [workers=4] [--data file.json] [--reuse] [--world] [--apply]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const SELF = fileURLToPath(import.meta.url);

const WORLD = process.argv.includes('--world') || (process.env.FIT_WORLD === '1');
let GAME = null, FIX = null;
async function worldFixture(i) {
  if (!GAME) {
    const { newCareer } = await import('../src/game/game.js');
    GAME = await newCareer({ mode: 'virtual', seed: 7 });
    const by = {}; for (const f of Object.values(GAME.W.fixtures)) if (!f.result && !f.tieId) (by[f.compId] ||= []).push(f);
    const lists = Object.values(by).filter((l) => l.length >= 90); FIX = [];
    for (let k = 0; FIX.length < 4000 && k < 400; k++) for (const l of lists) if (l[k]) FIX.push(l[k]);
  }
  const o = GAME.engineOptions(FIX[(i * 7) % FIX.length].id);
  const lvl = (t) => { const ps = t.players.slice().sort((a, b) => sum(b) - sum(a)).slice(0, 11); return ps.reduce((a, p) => a + sum(p), 0) / 11 / 44; };
  const sum = (p) => Object.values(p.at || {}).reduce((x, y) => x + y, 0);
  return { home: o.home, away: o.away, th: o.home.tactics, ta: o.away.tactics, neutral: o.neutral, attendance: o.attendance, lh: lvl(o.home), la: lvl(o.away), seed: o.seed };
}

async function fixture(i) {
  if (WORLD) return worldFixture(i);
  const { aiTactics } = await import('../src/match/tactics.js');
  const { makeTeam } = await import('./match-fixtures.mjs');
  const { makeRng } = await import('../src/match/geom.js');
  const r = makeRng('fit:' + i);
  const lh = 8.5 + r() * 7, la = 8.5 + r() * 7;
  const home = makeTeam(lh, 'fh' + i, { id: 1 }), away = makeTeam(la, 'fa' + i, { id: 2 });
  const styles = ['balanced', 'balanced', 'possession', 'counter', 'pressing', 'wing', 'defensive'];
  const th = aiTactics({ style: styles[Math.floor(r() * styles.length)], rel: lh - la, rng: r });
  const ta = aiTactics({ style: styles[Math.floor(r() * styles.length)], rel: la - lh, rng: r, oppTactics: th });
  const neutral = r() < 0.1; const attendance = 3000 + r() * 45000;
  return { home, away, th, ta, neutral, attendance, lh, la };
}

async function playEngine(i) {
  const { simulateMatch } = await import('../src/match/engine.js');
  const f = await fixture(i);
  const { result } = simulateMatch({ home: f.home, away: f.away, tactics: { home: f.th, away: f.ta }, seed: f.seed ?? 'fit' + i, neutral: f.neutral, attendance: f.attendance, lite: true });
  return { i, hg: result.hg, ag: result.ag, xh: result.stats[0].xg, xa: result.stats[1].xg, sh: result.stats[0].shots, sa: result.stats[1].shots, ph: result.stats[0].poss };
}

function ols(X, y) { // normal equations with tiny ridge
  const k = X[0].length; const A = Array.from({ length: k }, () => new Array(k).fill(0)); const b = new Array(k).fill(0);
  for (let n = 0; n < X.length; n++) for (let i = 0; i < k; i++) { b[i] += X[n][i] * y[n]; for (let j = 0; j < k; j++) A[i][j] += X[n][i] * X[n][j]; }
  for (let i = 0; i < k; i++) A[i][i] += 1e-6;
  for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < k; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } }
  return b.map((v, i) => v / A[i][i]);
}

if (isMainThread && process.argv[1] === SELF) {
  const N = Number(process.argv[2] || 300), NW = Number(process.argv[3] || 4);
  const di = process.argv.indexOf('--data'); const dataFile = di > 0 ? process.argv[di + 1] : null;
  let rows;
  if (dataFile && process.argv.includes('--reuse') && fs.existsSync(dataFile)) rows = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  else {
    rows = []; let next = 0;
    await new Promise((res) => { let live = NW; for (let w = 0; w < NW; w++) { const wk = new Worker(SELF, { env: { ...process.env, FIT_WORLD: WORLD ? '1' : '0' } }); const feed = () => { if (next < N) wk.postMessage(next++); else { wk.terminate(); if (--live === 0) res(); } }; wk.on('message', (m) => { rows.push(m); feed(); }); wk.on('error', (e) => { console.error(e); process.exit(1); }); feed(); } });
    if (dataFile) fs.writeFileSync(dataFile, JSON.stringify(rows));
  }
  const { prep, tacticMods, FAST, quickResult } = await import('../src/match/fast.js');
  const { clamp } = await import('../src/match/geom.js');
  const X = [], y = []; const fx = []; const rowsX = [];
  for (const row of rows) {
    const f = await fixture(row.i); fx[row.i] = f;
    const A = prep(f.home, f.th), B = prep(f.away, f.ta); const ua = A._u, ub = B._u;
    const crowd = f.neutral ? 0 : clamp(0.45 + 0.55 * Math.min(1, f.attendance / 30000), 0, 1);
    const ma = tacticMods(A.tactics, B.tactics), mb = tacticMods(B.tactics, A.tactics);
    // one strength index (fixed unit weights, mid 0.6, keeper 0.5) keeps the fit stable; goals/xG of the engine is folded into base
    const S = (a, b2) => (a.att - b2.def) + 0.6 * (a.mid - b2.mid) - 0.5 * (b2.gk - 0.6);
    X.push([1, crowd, S(ua, ub)]); y.push(Math.log(row.hg + row.xh + 0.3) - ma.f - mb.a);
    X.push([1, 0, S(ub, ua)]); y.push(Math.log(row.ag + row.xa + 0.3) - mb.f - ma.a);
    rowsX.push([crowd, S(ua, ub), ma.f + mb.a, row.hg], [0, S(ub, ua), mb.f + ma.a, row.ag]);
  }
  const c = ols(X, y);
  // base: match the engine's mean goals exactly given the fitted slopes
  // home advantage straight from the engine's home/away output ratio (the regression confounds it with crowd size)
  let hs = 0, as = 0, cs = 0, nh = 0; for (const r of rows) { hs += r.hg + r.xh; as += r.ag + r.xa; } for (const rx of rowsX) if (rx[0] > 0) { cs += rx[0]; nh++; }
  c[1] = Math.log(hs / as) / Math.max(0.3, cs / Math.max(1, nh));
  let pred = 0, act = 0; for (const [cr, sx, off, g] of rowsX) { pred += Math.exp(c[1] * cr + c[2] * sx + off); act += g; }
  const kAtt = c[2] / FAST.tcmp;
  const fit = { base: +(act / pred).toFixed(3), home: +c[1].toFixed(3), kAtt: +kAtt.toFixed(2), kMid: +(0.6 * kAtt).toFixed(2), kGk: +(0.5 * kAtt).toFixed(2) };
  console.log('fitted (log-xG model):', JSON.stringify(fit), '\ncurrent FAST:', JSON.stringify(FAST));
  if (process.argv.includes('--apply')) Object.assign(FAST, fit);
  if (process.argv.includes('--current')) console.log('(comparing with the constants in fast.js)');
  // compare aggregates
  const agg = (R) => { const n = R.length; const H = R.filter((r) => r.hg > r.ag).length / n, D = R.filter((r) => r.hg === r.ag).length / n;
    const xs = R.map((r) => r.lh - r.la), ys = R.map((r) => r.hg - r.ag); const m = (a) => a.reduce((p, q) => p + q, 0) / a.length; const mx = m(xs), my = m(ys);
    let cv = 0, vx = 0, vy = 0; for (let i = 0; i < n; i++) { cv += (xs[i] - mx) * (ys[i] - my); vx += (xs[i] - mx) ** 2; vy += (ys[i] - my) ** 2; }
    return { goals: +m(R.map((r) => r.hg + r.ag)).toFixed(2), H: Math.round(100 * H), D: Math.round(100 * D), A: Math.round(100 * (1 - H - D)), r: +(cv / Math.sqrt(vx * vy)).toFixed(2), zero: Math.round(100 * R.filter((r) => r.hg + r.ag === 0).length / n), sevenPlus: +(100 * R.filter((r) => r.hg + r.ag >= 7).length / n).toFixed(1), xg: +m(R.map((r) => r.xh + r.xa)).toFixed(2) };
  };
  const E = rows.map((r) => ({ ...r, lh: fx[r.i].lh, la: fx[r.i].la }));
  const F = []; const t0 = performance.now();
  for (let k = 0; k < 10; k++) for (const row of rows) { const f = fx[row.i]; const q = quickResult(f.home, f.away, { seed: 'q' + k + ':' + row.i, tactics: { home: f.th, away: f.ta }, neutral: f.neutral, attendance: f.attendance }); F.push({ hg: q.hg, ag: q.ag, xh: q.xg[0], xa: q.xg[1], lh: f.lh, la: f.la }); }
  const ms = performance.now() - t0;
  console.log('engine:', JSON.stringify(agg(E)));
  console.log('fast  :', JSON.stringify(agg(F)), `(${F.length} fast matches in ${ms.toFixed(0)} ms)`);
} else if (!isMainThread) parentPort.on('message', async (i) => parentPort.postMessage(await playEngine(i)));

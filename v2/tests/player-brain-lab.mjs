// Player-brain lab: balance (win % vs rating gap), individual attribute effect sizes (paired seeds) and pass-safety
// reliability (predicted vs realised pass success). Seeded and deterministic; parallel worker threads.
// Usage:
//   node tests/player-brain-lab.mjs gap [N per cell=80] [workers=4]   win/draw/loss vs rating gap (ovr points)
//   node tests/player-brain-lab.mjs attr [N pairs=40] [workers=4]      one boosted player vs the same match without
//   node tests/player-brain-lab.mjs reliab [N=12] [workers=4]          Brier / calibration of the pass estimate
//   add --json out.json to keep raw rows; --tune '{...}' engine tune keys (gap mode); --src <dir> to run another checkout's engine (before/after tables)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
const GAPS = [0, 5, 10, 15, 20];
const OVR_PER_LEVEL = 4.5; // ovr = 0.45·CA + 2 and CA = 10 × mean attribute → one attribute level is 4.5 ovr points

async function mods(src) {
  const base = pathToFileURL((src || ROOT) + '/').href;
  const E = await import(base + 'src/match/engine.js');
  const F = await import(pathToFileURL(ROOT + '/tests/match-fixtures.mjs').href);
  const B = await import(base + 'src/match/brain.js');
  return { E, F, B };
}

/** Boost one player's attributes (by squad index) in a team built by makeTeam. */
function boost(team, idx, mod) { const p = team.players[idx]; for (const k in mod) p.at[k] = Math.max(1, Math.min(20, p.at[k] + mod[k])); return p.id; }

export const ATTR_CASES = [
  // [label, wanted positions (first starter found), attribute boost, stat readers]
  ['ST bitiricilik +4', ['ST'], { fin: 4 }, ['goals', 'shots', 'xg']],
  ['ST uzaktan şut +5', ['ST'], { lon: 5 }, ['shots', 'goals']],
  ['MO pas +4', ['MC', 'DM'], { pas: 4 }, ['passes', 'passOk', 'keyP']],
  ['OOS vizyon +5', ['AMC', 'MC'], { vis: 5 }, ['passes', 'passOk', 'keyP', 'assists']],
  ['Kanat top sürme +4, çeviklik +3', ['AML', 'AMR', 'ML', 'MR'], { dri: 4, agi: 3 }, ['dribbles', 'dribOk']],
  ['STP önsezi +4, pozisyon +4', ['DC'], { ant: 4, pos: 4 }, ['inter', 'tackles', 'tackleOk']],
  ['DOS çalışkanlık +5, dayanıklılık +4', ['DM', 'MC'], { wor: 5, sta: 4 }, ['tackles', 'tackleOk', 'recov']],
  ['STP sertlik +6', ['DC'], { agg: 6 }, ['fouls', 'tackles', 'yel']],
  ['MO karar +5', ['MC', 'DM'], { dec: 5 }, ['passes', 'passOk', 'keyP']],
  ['MO soğukkanlılık +5', ['DM', 'MC'], { cmp: 5 }, ['passes', 'passOk']],
];

async function runTask(t) {
  const { E, F, B } = await mods(t.src);
  const { simulateMatch } = E; const { makeTeam } = F;
  if (t.kind === 'gap') {
    // strong side gets +gap ovr (gap/4.5 attribute levels); home/away alternate so the home edge separates out
    const lv0 = 10.5 + (t.i % 5) * 0.6; const dl = t.gap / OVR_PER_LEVEL; const strongHome = t.i % 2 === 0;
    const H = makeTeam(lv0 + (strongHome ? dl : 0), 'gh' + t.i, { id: 1 }), A = makeTeam(lv0 + (strongHome ? 0 : dl), 'ga' + t.i, { id: 2 });
    const { result } = simulateMatch({ home: H, away: A, seed: 'gap' + t.i, lite: true, attendance: 20000, ...(t.tune ? { tune: t.tune } : {}) });
    const sg = strongHome ? result.hg : result.ag, wg = strongHome ? result.ag : result.hg;
    return { gap: t.gap, strongHome, sg, wg, hg: result.hg, ag: result.ag };
  }
  if (t.kind === 'attr') {
    const [label, idx, mod, keys] = ATTR_CASES[t.c];
    const one = (boosted) => {
      const H = makeTeam(12, 'ah' + t.i, { id: 1 }), A = makeTeam(12, 'aa' + t.i, { id: 2 });
      // the man: first starter in one of the wanted positions (the XI is the engine's own pick)
      const probe = new E.Match({ home: makeTeam(12, 'ah' + t.i, { id: 1 }), away: makeTeam(12, 'aa' + t.i, { id: 2 }), seed: 'attr' + t.i, lite: true });
      const xi = probe.teams[0].xi.map((q) => q.src);
      let tgt = null; for (const pos of idx) { tgt = xi.find((q) => q.pos.includes(pos)); if (tgt) break; }
      if (!tgt) tgt = xi.find((q) => !q.pos.includes('GK'));
      const k = H.players.findIndex((q) => q.id === tgt.id);
      const pid = boosted ? boost(H, k, mod) : H.players[k].id;
      const { match } = simulateMatch({ home: H, away: A, seed: 'attr' + t.i, lite: true, attendance: 20000 });
      const pl = match.findP(pid); const st = pl.st; const o = {}; for (const k of keys) o[k] = st[k] || 0;
      o.min = (pl.minOut ?? 90) - (pl.minIn ?? 0); o.gd = match.score[0] - match.score[1];
      return o;
    };
    return { c: t.c, label, base: one(false), boost: one(true) };
  }
  if (t.kind === 'reliab') {
    const H = makeTeam(9.5 + (t.i % 6), 'rh' + t.i, { id: 1 }), A = makeTeam(9.5 + ((t.i * 7) % 6), 'ra' + t.i, { id: 2 });
    const M = E.Match || null; void M;
    const rows = [];
    const legacy = B.passProbLegacy;
    globalThis.__decLog = (m, p, ch) => { m._lastCh = ch; };
    const { match } = simulateMatch({ home: H, away: A, seed: 'rel' + t.i, lite: false, attendance: 20000, onTick: null });
    void match;
    globalThis.__decLog = null;
    return { rows: (globalThis.__relRows || []).splice(0), legacy: !!legacy };
  }
  return null;
}

function pct(x) { return (100 * x).toFixed(0); }

async function main() {
  const mode = process.argv[2] || 'gap';
  const N = Number(process.argv[3] || (mode === 'attr' ? 40 : mode === 'reliab' ? 12 : 80));
  const NW = Number(process.argv[4] || Math.min(4, os.cpus().length));
  const src = process.argv.includes('--src') ? path.resolve(process.argv[process.argv.indexOf('--src') + 1]) : null;
  const tune = process.argv.includes('--tune') ? JSON.parse(process.argv[process.argv.indexOf('--tune') + 1]) : null;
  const tasks = [];
  if (mode === 'gap') for (const gap of GAPS) for (let i = 0; i < N; i++) tasks.push({ kind: 'gap', gap, i, src, tune });
  if (mode === 'attr') for (let c = 0; c < ATTR_CASES.length; c++) for (let i = 0; i < N; i++) tasks.push({ kind: 'attr', c, i: i + 100 * c, src });
  if (mode === 'reliab') for (let i = 0; i < N; i++) tasks.push({ kind: 'reliab', i, src });
  const out = []; let next = 0, done = 0;
  await new Promise((res) => {
    for (let w = 0; w < NW; w++) {
      const wk = new Worker(SELF, { workerData: { lab: true } });
      const feed = () => { if (next < tasks.length) wk.postMessage(tasks[next++]); else wk.terminate(); };
      wk.on('message', (r) => { out.push(r); done++; if (done === tasks.length) res(); feed(); });
      wk.on('error', (e) => { console.error(e); process.exit(1); });
      feed();
    }
  });
  if (process.argv.includes('--json')) { const fs = await import('node:fs'); fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(out)); }
  if (mode === 'gap') {
    console.log(`\nKazanma oranı / reyting farkı (${N} maç/hücre, güçlü taraf yarı yarıya evde)${src ? ' — ' + src : ''}\n`);
    console.log('| Fark (reyting) | Güçlü G / B / M % | Güçlü evde G % | Güçlü deplasmanda G % | Gol (güçlü–zayıf) | Ev G / B / M % (tümü) |\n|---|---|---|---|---|---|');
    for (const gap of GAPS) {
      const R = out.filter((r) => r.gap === gap); const n = R.length;
      const w = R.filter((r) => r.sg > r.wg).length / n, d = R.filter((r) => r.sg === r.wg).length / n;
      const hR = R.filter((r) => r.strongHome), aR = R.filter((r) => !r.strongHome);
      const wh = hR.filter((r) => r.sg > r.wg).length / (hR.length || 1), wa = aR.filter((r) => r.sg > r.wg).length / (aR.length || 1);
      const sg = R.reduce((a, r) => a + r.sg, 0) / n, wg = R.reduce((a, r) => a + r.wg, 0) / n;
      const H = R.filter((r) => r.hg > r.ag).length / n, D = R.filter((r) => r.hg === r.ag).length / n;
      console.log(`| +${gap} | ${pct(w)} / ${pct(d)} / ${pct(1 - w - d)} | ${pct(wh)} | ${pct(wa)} | ${sg.toFixed(2)}–${wg.toFixed(2)} | ${pct(H)} / ${pct(D)} / ${pct(1 - H - D)} |`);
    }
  }
  if (mode === 'attr') {
    console.log(`\nTek oyuncu özellik etkisi (aynı tohum, ${N} eşli maç)${src ? ' — ' + src : ''}\n`);
    console.log('| Oyuncu / artış | İstatistik: önce → sonra (maç başı) | Takım averajı farkı |\n|---|---|---|');
    for (let c = 0; c < ATTR_CASES.length; c++) {
      const R = out.filter((r) => r.c === c); if (!R.length) continue; const keys = ATTR_CASES[c][3];
      const avg = (f) => R.reduce((a, r) => a + f(r), 0) / R.length;
      const parts = keys.map((k) => `${k} ${avg((r) => r.base[k]).toFixed(2)} → ${avg((r) => r.boost[k]).toFixed(2)}`);
      if (keys.includes('passOk')) parts.push(`isabet ${(100 * avg((r) => r.base.passOk) / Math.max(1e-9, avg((r) => r.base.passes))).toFixed(1)}% → ${(100 * avg((r) => r.boost.passOk) / Math.max(1e-9, avg((r) => r.boost.passes))).toFixed(1)}%`);
      if (keys.includes('dribOk')) parts.push(`başarı ${(100 * avg((r) => r.base.dribOk) / Math.max(1e-9, avg((r) => r.base.dribbles))).toFixed(0)}% → ${(100 * avg((r) => r.boost.dribOk) / Math.max(1e-9, avg((r) => r.boost.dribbles))).toFixed(0)}%`);
      if (keys.includes('goals') && keys.includes('shots')) parts.push(`gol/şut ${(100 * avg((r) => r.base.goals) / Math.max(1e-9, avg((r) => r.base.shots))).toFixed(1)}% → ${(100 * avg((r) => r.boost.goals) / Math.max(1e-9, avg((r) => r.boost.shots))).toFixed(1)}%`);
      console.log(`| ${ATTR_CASES[c][0]} | ${parts.join('; ')} | ${avg((r) => r.base.gd).toFixed(2)} → ${avg((r) => r.boost.gd).toFixed(2)} |`);
    }
  }
  if (mode === 'reliab') {
    const rows = out.flatMap((r) => r.rows);
    const brier = (k) => rows.reduce((a, r) => a + (r[k] - (r.ok ? 1 : 0)) ** 2, 0) / rows.length;
    console.log(`\nPas tahmini güvenilirliği (${rows.length} seçilmiş pas, ${N} maç)\n`);
    console.log(`Brier: yeni ${brier('ps').toFixed(4)} | eski ${brier('psL').toFixed(4)} | sabit oran ${(rows.reduce((a, r) => a + (r.ok ? 1 : 0), 0) / rows.length).toFixed(3)}`);
    { const ks = [...new Set(rows.map((r) => r.k))]; for (const k of ks) { const X = rows.filter((r) => r.k === k); const mm = (f) => (X.reduce((a, r) => a + f(r), 0) / X.length).toFixed(2); console.log('tür', k, 'n', X.length, 'yeni', mm((r) => r.ps), 'eski', mm((r) => r.psL), 'gerçek', mm((r) => (r.ok ? 1 : 0))); } }
    try {
    { const by = {}; for (const r of rows) by[r.why] = (by[r.why] || 0) + 1; console.log('Sonuçlar:', JSON.stringify(by));
      const R = rows.filter((r) => r.c); if (!R.length) R.push({ c: [0, 0, 0, 0, 1, 1, 0, 0] }); const mean = (i) => (R.reduce((a, r) => a + r.c[i], 0) / R.length).toFixed(3);
      console.log('Ortalama bileşenler keep/pRecv/acc/ctrl:', mean(0), mean(1), mean(2), mean(3));
      const lane = R.filter((r) => r.why === 'lane'), ok = R.filter((r) => r.why === 'ok');
      const m2 = (X, i) => (X.reduce((a, r) => a + r.c[i], 0) / (X.length || 1)).toFixed(3);
      console.log('keep: kesilen paslarda', m2(lane, 0), '| başarılılarda', m2(ok, 0), '| pRecv: rakip-önde', m2(R.filter((r) => r.why === 'opp'), 1), 'başarılı', m2(ok, 1)); }
    { const L = rows.filter((r) => r.why === 'loose'); const by = {}; for (const r of L) by[r.arr || '-'] = (by[r.arr || '-'] || 0) + 1; console.log('loose alt nedenleri:', JSON.stringify(by));
      const nb = L.filter((r) => r.arr === 'nobody'); console.log('nobody: hedef oyuncu uzaklığı ort', (nb.reduce((a, r) => a + Math.min(r.tgtD, 30), 0) / (nb.length || 1)).toFixed(2), 'isabet hatası ort', (nb.reduce((a, r) => a + r.errD, 0) / (nb.length || 1)).toFixed(2), '| başarılı paslarda hata ort', (rows.filter((r) => r.ok).reduce((a, r) => a + (r.errD || 0), 0) / rows.filter((r) => r.ok).length).toFixed(2)); }
    { const R = rows.filter((r) => r.c && r.errD != null); const inTol = R.filter((r) => r.errD < r.c[5]).length / R.length;
      console.log('isabet: tahmin acc ort', (R.reduce((a, r) => a + r.c[2], 0) / R.length).toFixed(3), '| gerçek hata<tol oranı', inTol.toFixed(3), '| hata/sd medyan', R.map((r) => r.errD / r.c[4]).sort((a, b) => a - b)[R.length >> 1].toFixed(2));
      const okT = R.filter((r) => r.errD < r.c[5]); console.log('hata<tol iken başarı', (okT.filter((r) => r.ok).length / okT.length).toFixed(3), 'nedenler', JSON.stringify(okT.filter((r) => !r.ok).reduce((a, r) => { const k = r.why + ':' + (r.arr || ''); a[k] = (a[k] || 0) + 1; return a; }, {}))); }
    { const R = rows.filter((r) => r.c && r.errD != null && r.errD < r.c[5] && r.why !== 'lane');
      for (const [lo, hi] of [[-9, -0.5], [-0.5, -0.2], [-0.2, 0], [0, 0.2], [0.2, 0.5], [0.5, 1], [1, 9]]) { const X = R.filter((r) => r.c[6] >= lo && r.c[6] < hi); console.log('Tb-tR', lo, hi, 'n', X.length, 'ok', X.length ? (X.filter((r) => r.ok).length / X.length).toFixed(3) : '-'); }
      const nb = R.filter((r) => r.arr === 'nobody'); const hist = {}; for (const r of nb) { const k = Math.min(10, Math.floor(r.tgtD)); hist[k] = (hist[k] || 0) + 1; } console.log('nobody (hata<tol) hedef-oyuncu uzaklık hist', JSON.stringify(hist), 'kind', JSON.stringify(nb.reduce((a, r) => { a[r.k] = (a[r.k] || 0) + 1; return a; }, {})));
      for (const [lo, hi] of [[-9, 0], [0, 0.3], [0.3, 0.6], [0.6, 1], [1, 2], [2, 99]]) { const X = R.filter((r) => r.c[7] >= lo && r.c[7] < hi); console.log('slack', lo, hi, 'n', X.length, 'ok', X.length ? (X.filter((r) => r.ok).length / X.length).toFixed(3) : '-'); } }
    { const F = rows.filter((r) => !r.ok && r.kept != null); const g = {}; for (const r of F) { const k = r.why + ':' + (r.arr || ''); (g[k] ||= [0, 0]); g[k][0]++; if (r.kept) g[k][1]++; } console.log('başarısız pas sonrası top bizde kalma:', Object.entries(g).map(([k, v]) => k + ' ' + v[0] + ' → %' + (100 * v[1] / v[0]).toFixed(0)).join(' | ')); }
    } catch { /* diagnostics need the new estimate's components */ }
    console.log('| Tahmin aralığı | Pas (yeni) | Gerçekleşen % (yeni) | Pas (eski) | Gerçekleşen % (eski) |\n|---|---|---|---|---|');
    for (let b = 0; b < 10; b++) {
      const lo = b / 10, hi = (b + 1) / 10;
      const A = rows.filter((r) => r.ps >= lo && r.ps < hi + (b === 9 ? 1 : 0)), Bq = rows.filter((r) => r.psL >= lo && r.psL < hi + (b === 9 ? 1 : 0));
      const rate = (X) => (X.length ? (100 * X.filter((r) => r.ok).length / X.length).toFixed(0) : '–');
      console.log(`| ${lo.toFixed(1)}–${hi.toFixed(1)} | ${A.length} | ${rate(A)} | ${Bq.length} | ${rate(Bq)} |`);
    }
  }
}

if (isMainThread && process.argv[1] === SELF) await main();
else if (!isMainThread && workerData?.lab) {
  // reliability probe: wrap doPass / passEvent once per worker (prediction at the decision, outcome when it resolves)
  let wrapped = false;
  parentPort.on('message', async (t) => {
    if (t.kind === 'reliab' && !wrapped) {
      wrapped = true;
      const { E, B } = await mods(t.src);
      const M = E.Match; globalThis.__relRows = [];
      const dp = M.prototype.doPass, pe = M.prototype.passEvent, ap = M.prototype.arrivePass;
      M.prototype.arrivePass = function (f) {
        const b = this.ball; let bs = 99, bso = 99;
        for (const q of this.ps) { if (q.off) continue; const d = Math.hypot(q.x - b.x, q.y - b.y); if (q.side === f.by.side) { if (d < bs) bs = d; } else if (d < bso) bso = d; }
        const out = b.x < 0 || b.x > 105 || b.y < 0 || b.y > 68;
        f.arr = out ? 'out' : f.h > 2.5 && bso < 2.6 ? 'aerial' : bs < 1.7 && (bso > 0.6 || bs < bso - 0.4) ? 'touch' : bso < 1.5 ? 'oppfirst' : 'nobody';
        f.tgtD = f.target ? Math.hypot(f.target.x - b.x, f.target.y - b.y) : 99; f.errD = Math.hypot(f.to.x - f.intended.x, f.to.y - f.intended.y);
        return ap.call(this, f);
      };
      M.prototype.doPass = function (p, opt) {
        let psL = null;
        if (!B.passProbLegacy && opt.to && opt.ps != null && !this.restart && !p.isGK) psL = opt.ps;
        else if (opt.to && opt.ps != null && !this.restart && !p.isGK && opt.kind !== 'clear') {
          const d = Math.hypot(opt.x - p.x, opt.y - p.y);
          const g = this.rng.gauss; this.rng.gauss = () => 0; // the legacy estimate without its perception noise
          try { psL = B.passProbLegacy(this, p, opt.to, opt.x, opt.y, d, !!opt.lofted, opt.kind === 'through', this.pressureOn(p), false); } finally { this.rng.gauss = g; }
        }
        dp.call(this, p, opt);
        if (psL != null && this.ball.flight) { this.ball.flight.estL = psL; this.ball.flight.sfr = opt.sfr; this.ball.flight.lane = !!this.ball.flight.res?.inter; }
      };
      const so = M.prototype.setOwner, sr = M.prototype.setRestart;
      M.prototype.setOwner = function (pl, how) { if (this._pend) { this._pend.kept = pl.side === this._pend.side; this._pend = null; } return so.call(this, pl, how); };
      M.prototype.setRestart = function (r) { if (this._pend) { this._pend.kept = r.side === this._pend.side; this._pend = null; } return sr.call(this, r); };
      M.prototype.passEvent = function (f, ok, recv, off) { if (f.estL != null && f.est != null) { const row = { ps: f.est, psL: f.estL, ok: !!ok, k: f.pk, arr: f.arr, tgtD: f.tgtD, errD: f.errD, why: ok ? 'ok' : f.lane && recv && recv.side !== f.by.side ? 'lane' : recv && recv.side !== f.by.side ? 'opp' : off ? 'offside' : 'loose', c: f.sfr ? [f.sfr.keep, f.sfr.pRecv, f.sfr.acc, f.sfr.ctrl, f.sfr.sd, f.sfr.tol, f.sfr.Tb - f.sfr.tR, f.sfr.slack].map((x) => +x.toFixed(3)) : null }; globalThis.__relRows.push(row); if (!ok) { row.side = f.by.side; this._pend = row; } } return pe.call(this, f, ok, recv, off); };
    }
    parentPort.postMessage(await runTask(t));
  });
}

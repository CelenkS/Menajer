// Taktik–kadro uyumu deneyi: oluşturulmuş bir dünyanın gerçek kadrolarıyla, aynı rakip ve aynı tohumla
// kadroya EN UYGUN rol planı (planFits ilk sırası) ile EN UYGUNSUZ plan oynatılır; xG farkı ölçülür.
// Hedef: hissedilir ama ezici değil (en iyi − en kötü ≈ +0.15…0.3 xG/maç).
// --same [grp|nb|far]: aynı plan (en uygun), aynı on bir; 'worst' = oyuncular grup içinde (nb: DM↔CM, W↔WM de; far: CB↔DM↔CM↔AM, FB↔WB↔WM↔W; dmam/fbw/cbdm: yalnız DM↔AM, bek↔kanat, stoper↔DM) en kötü yerleşimle.
// Kullanım: node tests/plan-fit-lab.mjs [N=40] [workers=4] [--log sonuc.jsonl] [--mode virtual|real] [--same grp|nb|far|dmam|fbw|cbdm]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
const SELF = fileURLToPath(import.meta.url);

let GAME = null, FIX = null;
async function setup(mode) {
  if (GAME) return;
  const { newCareer } = await import('../src/game/game.js');
  GAME = await newCareer({ mode, seed: 11 });
  const by = {}; for (const f of Object.values(GAME.W.fixtures)) if (!f.result && !f.tieId) (by[f.compId] ||= []).push(f);
  const lists = Object.values(by).filter((l) => l.length >= 90); FIX = [];
  for (let k = 0; FIX.length < 2000 && k < 400; k++) for (const l of lists) if (l[k]) FIX.push(l[k]);
}

/** Plan tactics as the game builds them for a preset: the preset's shapes, roles and team instructions, its own XI. */
async function planTactics(planned) {
  const { defaultTactics, normTactics } = await import('../src/match/tactics.js');
  const { presetSlots } = await import('../src/match/roles.js');
  const ps = presetSlots(planned.id);
  const slots = ps.slots.map((u, i) => ({ ...u, pid: planned.xi[i]?.pid }));
  return normTactics({ ...defaultTactics(ps.formation), ...(ps.tac || {}), v: 2, formation: ps.formation, ipFormation: ps.ipFormation, ipMap: `${ps.formation}>${ps.ipFormation || ps.formation}`, slots, preset: planned.id });
}

const NB = { DM: 'M', CM: 'M', W: 'Wd', WM: 'Wd' }; // neighbouring groups that may swap in --same nb
const FAR = { CB: 'C', DM: 'C', CM: 'C', AM: 'C', FB: 'F', WB: 'F', WM: 'F', W: 'F' }; // --same far: CB↔DM↔AM, FB↔W
const SWAPS = { nb: NB, far: FAR, dmam: { DM: 'X', AM: 'X' }, fbw: { FB: 'F', WB: 'F', WM: 'F', W: 'F' }, cbdm: { CB: 'X', DM: 'X' } };
/** Same plan, same eleven players, worst seating: within each position group (with --same nb also DM↔CM and W↔WM)
 * the permutation with the lowest summed slot rating. */
async function misfit(plan, players, nb) {
  const GM = SWAPS[nb] || {};
  const { FORMATIONS, IP_FORMATIONS, presetSlots, slotRating } = await import('../src/match/roles.js');
  const ps = presetSlots(plan.id), od = FORMATIONS[ps.formation], idf = IP_FORMATIONS[ps.ipFormation || ps.formation];
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const rate = (k, pid) => slotRating(byId[pid], od[k], idf.find((d) => d.slot === ps.slots[k].ipSlot) || od[k], ps.slots[k]);
  const groups = {}; plan.xi.forEach((x, k) => { if (x.pid == null || x.g === 'GK') return; const g = GM[x.g] || x.g; (groups[g] ||= []).push(k); });
  const xi = plan.xi.map((x) => ({ ...x }));
  const perms = (a) => (a.length <= 1 ? [a] : a.flatMap((v, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((q) => [v, ...q])));
  for (const ks of Object.values(groups)) {
    if (ks.length < 2 || ks.length > 7) continue;
    const pids = ks.map((k) => plan.xi[k].pid); let best = null, bv = 1e9;
    for (const q of perms(pids)) { const v = q.reduce((a, pid, j) => a + rate(ks[j], pid), 0); if (v < bv) { bv = v; best = q; } }
    ks.forEach((k, j) => { xi[k].pid = best[j]; xi[k].r = rate(k, best[j]); });
  }
  return { ...plan, xi, avg: xi.reduce((a, x) => a + x.r, 0) / xi.length };
}

export async function fitMatch(i, which, mode = 'virtual', same = null) {
  await setup(mode);
  const { simulateMatch } = await import('../src/match/engine.js');
  const { planFits } = await import('../src/game/tactic-plan.js');
  const f = FIX[(i * 13) % FIX.length];
  const o = GAME.engineOptions(f.id);
  const me = i % 2 === 0 ? 'home' : 'away', op = me === 'home' ? 'away' : 'home';
  const players = o[me].players;
  const fits = planFits(players);
  const pl = same ? (which === 'best' ? fits[0] : await misfit(fits[0], players, same === 'grp' ? null : same)) : which === 'best' ? fits[0] : which === 'worst' ? fits[fits.length - 1] : fits[Math.floor(fits.length / 2)];
  const tac = await planTactics(pl);
  const team = { ...o[me], tactics: tac, xi: tac.slots.map((s) => s.pid), bench: undefined, ai: false, familiarity: undefined, familiarityFor: undefined };
  const { result, match } = simulateMatch({ ...o, [me]: team, tactics: { [me]: tac, [op]: o[op].tactics }, lite: true, ...(process.env.LAB_TUNE ? { tune: JSON.parse(process.env.LAB_TUNE) } : {}) });
  const s = me === 'home' ? 0 : 1, S = result.stats;
  const gf = s ? result.ag : result.hg, ga = s ? result.hg : result.ag;
  const xiM = match.teams[me === 'home' ? 0 : 1].xi.filter((q) => q.minIn === 0 && !q.isGK);
  const mis = xiM.reduce((a, q) => a + ((q.misI || 0) + (q.misO || 0)) / 2, 0) / Math.max(1, xiM.length);
  return { i, which, plan: pl.id, fit: pl.fit, avg: +pl.avg.toFixed(3), mis: +mis.toFixed(3), xf: S[s].xg, xa: S[1 - s].xg, gf, ga, pts: gf > ga ? 3 : gf === ga ? 1 : 0 };
}

if (isMainThread && process.argv[1] === SELF) {
  const fs = await import('node:fs');
  const N = Number(process.argv[2] || 40), NW = Number(process.argv[3] || 4);
  const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
  const logF = arg('--log', null), mode = arg('--mode', 'virtual'), same = arg('--same', null);
  const WH = same ? ['best', 'worst'] : ['best', 'mid', 'worst'];
  const prev = logF && fs.existsSync(logF) ? fs.readFileSync(logF, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const done = new Set(prev.map((r) => r.which + '#' + r.i));
  const jobs = []; for (let i = 0; i < N; i++) for (const w of WH) if (!done.has(w + '#' + i)) jobs.push({ i, w });
  const rows = prev.filter((r) => r.i < N); let next = 0;
  await new Promise((res) => {
    let live = Math.min(NW, jobs.length); if (!live) res();
    for (let k = 0; k < Math.min(NW, jobs.length); k++) {
      const wk = new Worker(SELF, { workerData: { mode, same } });
      const feed = () => { if (next < jobs.length) wk.postMessage(jobs[next++]); else { wk.terminate(); if (--live === 0) res(); } };
      wk.on('message', (r) => { rows.push(r); if (logF) fs.appendFileSync(logF, JSON.stringify(r) + '\n'); feed(); });
      wk.on('error', (e) => { console.error(e); process.exit(1); }); feed();
    }
  });
  const by = (w) => rows.filter((r) => r.which === w); const m = (a, k) => a.reduce((x, r) => x + r[k], 0) / Math.max(1, a.length);
  console.log(`\nTaktik–kadro uyumu (n=${N} maç/plan, ${mode} dünya${same ? `, aynı plan, yanlış yerleşim: ${same}` : ''}; aynı rakip ve tohum)\n`);
  console.log('| Plan | Uyum | XI ort. | Yanlış mevki | xG+ | xG- | xGD | Gol+ | Gol- | Puan |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const w of WH) { const a = by(w); console.log(`| ${w} | ${m(a, 'fit').toFixed(0)} | ${m(a, 'avg').toFixed(3)} | ${m(a, 'mis').toFixed(3)} | ${m(a, 'xf').toFixed(2)} | ${m(a, 'xa').toFixed(2)} | ${(m(a, 'xf') - m(a, 'xa')).toFixed(2)} | ${m(a, 'gf').toFixed(2)} | ${m(a, 'ga').toFixed(2)} | ${m(a, 'pts').toFixed(2)} |`); }
  const b = by('best'), w = by('worst');
  // paired difference (same match index) with its standard error
  const d = b.map((r) => { const q = w.find((x) => x.i === r.i); return q ? (r.xf - r.xa) - (q.xf - q.xa) : null; }).filter((x) => x != null);
  const md = d.reduce((a, x) => a + x, 0) / Math.max(1, d.length), sd = Math.sqrt(d.reduce((a, x) => a + (x - md) ** 2, 0) / Math.max(1, d.length - 1));
  console.log(`\nEn iyi − en kötü plan xGD: ${md >= 0 ? '+' : ''}${md.toFixed(2)} (±${(sd / Math.sqrt(Math.max(1, d.length))).toFixed(2)} SH, n=${d.length})`);
} else if (!isMainThread) parentPort.on('message', async (j) => parentPort.postMessage(await fitMatch(j.i, j.w, workerData.mode, workerData.same)));

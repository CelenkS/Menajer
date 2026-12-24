// Taktik talimatlarının maça yönlü etkisi (taktik laboratuvarı ile, aynı takımlar ve aynı tohumlar).
// Her test bir talimatın iki ucunu karşılaştırır ve gürültüsü düşük, yapısal ölçümlerde yönü doğrular.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPool, aggregate } from './tactic-lab.mjs';

const N = 16;
// the mentality pair's box-shot gap is a small difference of two noisy counts (sd about 1.2 at 16 seeds, about 0.45 at 128; the gap
// itself is about 2.3): it is measured on 128 seeds, the other pairs' effects are many sd wide and keep 16
const N_MENT = 128, MENT = ['ment 1 çok savunma', 'ment 5 çok hücum'];
const PAIRS = ['press 1', 'press 3', 'direct 1 (kısa)', 'direct 3 (direkt)', 'width 1 (dar)', 'width 3 (geniş)', 'ment 1 çok savunma', 'ment 5 çok hücum',
  'line 1 (derin)', 'line 3 (yüksek)', 'cross 0', 'cross 2', 'DL+DR ofb (hücum bek)', 'DL+DR sfb (savunan bek)'];
let AGG = null;
async function agg() {
  if (AGG) return AGG;
  const jobs = []; for (let i = 0; i < N; i++) for (const v of PAIRS) jobs.push({ v, i });
  for (let i = N; i < N_MENT; i++) for (const v of MENT) jobs.push({ v, i });
  AGG = aggregate(await runPool(jobs, 4));
  return AGG;
}

test('high pressing wins the ball higher, allows fewer passes per defensive action and tires the team more than a passive press', { timeout: 1800000 }, async () => {
  const A = await agg(); const lo = A['press 1'], hi = A['press 3'];
  assert.ok(hi.regHigh > lo.regHigh + 4, `yüksek top kazanma ${lo.regHigh.toFixed(1)} → ${hi.regHigh.toFixed(1)}`);
  assert.ok(hi.ppda < lo.ppda - 0.5, `PPDA ${lo.ppda.toFixed(2)} → ${hi.ppda.toFixed(2)}`);
  assert.ok(hi.cond < lo.cond - 2, `kondisyon ${lo.cond.toFixed(1)} → ${hi.cond.toFixed(1)}`);
});

test('direct passing plays longer passes, shorter sequences and less possession than short passing', { timeout: 1800000 }, async () => {
  const A = await agg(); const sh = A['direct 1 (kısa)'], dr = A['direct 3 (direkt)'];
  assert.ok(dr.pLen > sh.pLen + 1.2, `pas boyu ${sh.pLen.toFixed(1)} → ${dr.pLen.toFixed(1)}`);
  assert.ok(dr.pps < sh.pps, `seri başına pas ${sh.pps.toFixed(2)} → ${dr.pps.toFixed(2)}`);
  assert.ok(dr.poss < sh.poss - 1, `topa sahip olma ${sh.poss.toFixed(1)} → ${dr.poss.toFixed(1)}`);
});

test('a wide shape is wider in possession than a narrow one and cross more crosses far more than cross less', { timeout: 1800000 }, async () => {
  const A = await agg();
  assert.ok(A['width 3 (geniş)'].width > A['width 1 (dar)'].width + 4);
  assert.ok(A['cross 2'].cross > A['cross 0'].cross + 10, `orta az ${A['cross 0'].cross.toFixed(1)} çok ${A['cross 2'].cross.toFixed(1)}`);
});

test('very attacking mentality pushes the team up and produces more shots for and against than very defensive', { timeout: 1800000 }, async () => {
  const A = await agg(); const d = A['ment 1 çok savunma'], a = A['ment 5 çok hücum'];
  assert.ok(a.height > d.height + 4, `hücum yüksekliği ${d.height.toFixed(1)} → ${a.height.toFixed(1)}`);
  assert.ok(a.line > d.line + 2, `savunma hattı ${d.line.toFixed(1)} → ${a.line.toFixed(1)}`);
  assert.ok(a.sf > d.sf, `şut ${d.sf.toFixed(1)} → ${a.sf.toFixed(1)}`);
  // a very defensive side sits in a deep compact block: it concedes clearly fewer shots from inside the box and less xG
  // (and creates less); what it gives up instead are hopeful efforts from distance, so all shots conceded differ less
  assert.ok(a.saBox > d.saBox + 2, `ceza sahasından yenen şut ${d.saBox.toFixed(1)} → ${a.saBox.toFixed(1)}`);
  assert.ok(a.sa > d.sa, `yenen şut ${d.sa.toFixed(1)} → ${a.sa.toFixed(1)}`);
  assert.ok(a.xa > d.xa, `yenen xG ${d.xa.toFixed(2)} → ${a.xa.toFixed(2)}`);
  assert.ok(a.xf > d.xf, `xG ${d.xf.toFixed(2)} → ${a.xf.toFixed(2)}`);
});

test('a high defensive line defends further up the pitch and wins the ball higher than a deep one', { timeout: 1800000 }, async () => {
  const A = await agg(); const lo = A['line 1 (derin)'], hi = A['line 3 (yüksek)'];
  assert.ok(hi.line > lo.line + 6, `hat ${lo.line.toFixed(1)} → ${hi.line.toFixed(1)}`);
  assert.ok(hi.regHigh > lo.regHigh + 5);
});

test('attacking full-backs play higher and receive more than defensive full-backs', { timeout: 1800000 }, async () => {
  const A = await agg(); const at = A['DL+DR ofb (hücum bek)'], de = A['DL+DR sfb (savunan bek)'];
  assert.ok(at.fAx > de.fAx + 5, `bek konumu ${de.fAx.toFixed(1)} → ${at.fAx.toFixed(1)}`);
  assert.ok(at.fRecv > de.fRecv * 1.3, `pas alma ${de.fRecv.toFixed(1)} → ${at.fRecv.toFixed(1)}`);
});

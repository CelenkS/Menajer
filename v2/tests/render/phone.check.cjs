// Browser checks on a touch phone (390×844, Playwright isMobile/hasTouch; needs `python3 -m http.server 8731` in v2/):
// the skip button is a ≥44 px touch target, the confirm dialog is a full-width sheet, and the full-time card keeps the
// score on one line and never cuts a club name mid-word (long names).
// Run: NODE_PATH=$(npm root -g) node tests/render/phone.check.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8731/tests/render/match-harness.html?seed=3&long=1&autoht=1'); await p.waitForFunction(() => window.__ctl, null, { timeout: 60000 });
  const res = {}; let ok = true; const chk = (cond, name, val) => { ok = ok && cond; console.log(cond ? 'ok' : 'FAIL', name, JSON.stringify(val)); };
  const sk = await p.locator('.mx-skipbtn').boundingBox(); res.skip = sk && [Math.round(sk.width), Math.round(sk.height)];
  chk(sk && sk.width >= 44 && sk.height >= 44, 'skip button is at least 44×44', res.skip);
  await p.locator('.mx-skipbtn').tap(); await p.waitForSelector('.mx-dlg');
  const dl = await p.locator('.mx-dlg').boundingBox(); chk(dl && dl.width >= 340, 'confirm dialog spans the phone width (sheet)', dl && Math.round(dl.width));
  await p.locator('.mx-dlg .mx-btn--pri').tap(); await p.waitForSelector('.mx-end', { timeout: 90000 });
  const end = await p.evaluate(() => { const s = document.querySelector('.mx-end__s > span'); const lh = parseFloat(getComputedStyle(s).fontSize);
    const names = [...document.querySelectorAll('.mx-end__s b')].map((e) => ({ t: e.innerText, cut: e.scrollWidth > e.clientWidth + 1, lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight || 20)) }));
    return { scoreH: s.getBoundingClientRect().height, fs: lh, names }; });
  chk(end.scoreH < end.fs * 1.6, 'full-time score stays on one line', end);
  chk(end.names.every((n) => !n.cut && n.lines <= 1 && n.t.trim().length >= 3), 'club names on one line, never cut mid-word', end.names);
  const ft = await p.evaluate(() => { const v = window.__ft && window.__ft.result && window.__ft.result.viz; return v ? { v: v.v, heat: v.heat.map((g) => g.length + ':' + g.reduce((a, b) => a + b, 0)), avg: v.avg.map((a) => a.length), shots: v.shots.length, links: v.links.map((l) => l.length), ph: Object.keys(v.ph || {}).length, run: (v.run || []).length, bytes: JSON.stringify(v).length } : null; });
  chk(ft && ft.v === 1 && ft.avg[0] >= 10 && ft.avg[1] >= 10 && ft.links[0] > 0, 'full-time result carries the viz block for the post-match maps', ft);
  chk(ft && ft.ph >= 22 && ft.run >= 22 && ft.bytes < 12000, 'viz block carries per-player heat and running data within the 12 KB cap', ft);
  await p.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
  chk(errs.length === 0, 'no page errors', errs);
  await b.close(); process.exit(ok ? 0 : 1);
})();

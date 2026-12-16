// Browser checks (Playwright; needs `python3 -m http.server 8731` in v2/): the canvas is sized to its box after a detached mount;
// no pane or control prints a stray null/undefined/NaN; team-mates with the same surname get distinct names.
// Run: NODE_PATH=$(npm root -g) node tests/render/mount.check.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await p.goto('http://localhost:8731/tests/render/mount-detached.html'); await p.waitForFunction(() => window.__res, null, { timeout: 60000 });
  const r = await p.evaluate(() => window.__res);
  // the player list with a stand-in for the game's sel.player (harness ?pv=1): every row has a face and an overall; stars need
  // the real port, so here they must be absent without any page error (the starsEl guard)
  const q = await b.newPage({ viewport: { width: 1600, height: 900 } }); const errs = []; q.on('pageerror', (e) => errs.push(e.message));
  await q.goto('http://localhost:8731/tests/render/match-harness.html?seed=3&capture=1&pv=1'); await q.waitForFunction(() => window.__ctl, null, { timeout: 60000 });
  for (let i = 0; i < 300; i++) { const z = await q.evaluate(() => window.__ctl.advance(0.05)); if (z.ready) break; }
  await q.evaluate(() => window.__ctl.setTab('players')); await q.waitForTimeout(300);
  const pl = await q.evaluate(() => ({ rows: document.querySelectorAll('.mx-pl').length, faces: document.querySelectorAll('.mx-pl__f').length, ovr: document.querySelectorAll('.mx-pl__m .k-ovr').length }));
  await b.close();
  const ok4 = pl.rows > 11 && pl.faces === pl.rows && pl.ovr === pl.rows && errs.length === 0; console.log(ok4 ? 'ok' : 'FAIL', 'player list shows a face and an overall per row when game data is there, without page errors', JSON.stringify({ ...pl, errs }));
  const ok = Math.abs(r.css - r.px) <= 2; console.log(ok ? 'ok' : 'FAIL', 'canvas mounted detached then attached is sized to its box', JSON.stringify(r));
  const ok2 = r.nulls && r.nulls.length === 0; console.log(ok2 ? 'ok' : 'FAIL', 'side panel tabs and control bar never print null/undefined/NaN', JSON.stringify(r.nulls));
  const ok3 = r.dupNames && r.dupNames.length === 0; console.log(ok3 ? 'ok' : 'FAIL', 'team-mates sharing a surname are told apart in the player list', JSON.stringify(r.dupNames));
  process.exit(ok && ok2 && ok3 && ok4 ? 0 : 1);
})();

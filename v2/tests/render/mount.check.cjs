// Browser checks (Playwright; needs `python3 -m http.server 8731` in v2/): the canvas is sized to its box after a detached mount;
// no pane or control prints a stray null/undefined/NaN; team-mates with the same surname get distinct names.
// Run: NODE_PATH=$(npm root -g) node tests/render/mount.check.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  await p.goto('http://localhost:8731/tests/render/mount-detached.html'); await p.waitForFunction(() => window.__res, null, { timeout: 60000 });
  const r = await p.evaluate(() => window.__res); await b.close();
  const ok = Math.abs(r.css - r.px) <= 2; console.log(ok ? 'ok' : 'FAIL', 'canvas mounted detached then attached is sized to its box', JSON.stringify(r));
  const ok2 = r.nulls && r.nulls.length === 0; console.log(ok2 ? 'ok' : 'FAIL', 'side panel tabs and control bar never print null/undefined/NaN', JSON.stringify(r.nulls));
  const ok3 = r.dupNames && r.dupNames.length === 0; console.log(ok3 ? 'ok' : 'FAIL', 'team-mates sharing a surname are told apart in the player list', JSON.stringify(r.dupNames));
  process.exit(ok && ok2 && ok3 ? 0 : 1);
})();

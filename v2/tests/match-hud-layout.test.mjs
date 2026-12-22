// Layout gate for the live match HUD (src/render/hud.js, src/ui/css/match.css, src/ui/css/broadcast.css): the score bug,
// the chips under it ("Topa sahip olma %54", set piece) and the "Oyunun akışı" momentum strip never overlap and stay on
// screen, for all seven broadcast bug shapes, both bug positions and five screen sizes (desktop top bar and the phone
// overlays); on desktop the match centre panel stays beside the pitch and the control bar fits without scrolling. Uses tests/render/broadcast-harness.html; the look is switched in place through the data-bc-* attributes
// the HUD sets. Skipped when Playwright is not installed; UI_VISUAL=0 skips it too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const pw = (() => {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* global */ }
  try { return createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright'); } catch { return null; }
})();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const SHAPES = ['glass', 'slab', 'pill', 'wedge', 'stack', 'tab', 'ribbon'];
const VIEWPORTS = [[1440, 900], [1280, 800], [1920, 1080], [390, 844, true], [844, 390, true]];

/** In the page: rectangles of the HUD parts and the pairs that intersect (or leave the screen). */
function probe() {
  const chips = document.querySelectorAll('.mh-chip');
  chips[0].textContent = 'Topa sahip olma %54'; chips[0].hidden = false;
  if (chips[1]) { chips[1].textContent = 'Serbest vuruş'; chips[1].hidden = false; }
  const rect = (e) => {
    if (!e) return null;
    for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden') return null; }
    const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 ? r : null;
  };
  const P = { bug: rect(document.querySelector('.mh-bug')), poss: rect(chips[0]), set: rect(chips[1]), mom: rect(document.querySelector('.mh-mom')), momHead: rect(document.querySelector('.mh-mom__h')) };
  const hit = (a, b) => a && b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const bad = [];
  for (const [x, y] of [['bug', 'poss'], ['bug', 'set'], ['bug', 'mom'], ['bug', 'momHead'], ['poss', 'mom'], ['poss', 'momHead'], ['set', 'mom'], ['set', 'momHead']]) if (hit(P[x], P[y])) bad.push(`${x}×${y}`);
  for (const k of ['bug', 'poss', 'mom']) { const r = P[k]; if (r && (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5)) bad.push(`${k} off screen`); }
  if (!P.bug) bad.push('no bug');
  // desktop: the match centre sits beside the pitch (never on it) and every control fits the bar without scrolling
  if (innerWidth >= 1000 && innerHeight > 520) {
    const st = rect(document.querySelector('.mx-stage')); const sd = rect(document.querySelector('.mx-side')); const ctl = document.querySelector('.mx-ctl');
    if (st && sd && sd.left < st.right - 0.5) bad.push('panel over pitch');
    if (ctl && ctl.scrollWidth > ctl.clientWidth + 1) bad.push(`controls overflow ${ctl.scrollWidth}>${ctl.clientWidth}`);
    for (const b of ctl ? ctl.querySelectorAll('button') : []) if (!b.textContent.trim() && !b.getAttribute('aria-label')) bad.push('unlabelled control');
  }
  return bad;
}

test('live match HUD keeps the score bug, chips and momentum strip apart for every bug shape, position and screen size', { skip: !pw || process.env.UI_VISUAL === '0', timeout: 10 * 60 * 1000 }, async () => {
  // Arrange
  const server = createServer(async (rq, rs) => {
    const p = normalize(decodeURIComponent(new URL(rq.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    try { const b = await readFile(join(ROOT, p)); rs.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); rs.end(b); } catch { rs.writeHead(404); rs.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/tests/render/broadcast-harness.html?c=NO&mode=virtual&still=1&hn=Bj%C3%B8rberg%20IF&an=Ulvdal%20BK`;
  const browser = await pw.chromium.launch();
  const problems = []; const errors = [];
  try {
    for (const [w, hgt, phone] of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: hgt }, isMobile: !!phone, hasTouch: !!phone });
      const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(`${w}x${hgt}: ${e.message}`));
      await page.goto(base); await page.waitForSelector('.mh-bug'); await page.evaluate(() => document.fonts.ready);
      // Act
      for (const shape of SHAPES) for (const pos of ['left', 'centre']) {
        await page.evaluate(([s, p]) => { for (const n of document.querySelectorAll('.mx,.mh')) { n.dataset.bcShape = s; n.dataset.bcPos = p; } }, [shape, pos]);
        const found = await page.evaluate(probe);
        if (found.length) problems.push(`${w}x${hgt} ${shape}/${pos}: ${found.join(', ')}`);
      }
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  // Assert
  assert.deepEqual(problems, [], `HUD overlaps:\n${problems.join('\n')}`);
  assert.deepEqual(errors, []);
});

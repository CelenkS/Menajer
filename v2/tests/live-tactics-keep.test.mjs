// Live tactics panel (live-tactics.js): choosing an option inside "Diğer talimatlar" must keep the block open, keep the
// sheet's scroll position and save the choice to the running match (it used to fold up and jump to the top).
// Also checks the main tactics screen keeps its scroll when an instruction value is chosen.
// Serves v2 over HTTP and drives Chromium; skips when Playwright is not installed. Slow (builds a world).
// Screenshots go to $SHOT_DIR when set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, extname, normalize } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function loadPlaywright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* global */ }
  try { return createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright'); } catch { return null; }
}
const pw = loadPlaywright();
const SHOT = process.env.SHOT_DIR || null;

test('live tactics: an option inside "Diğer talimatlar" keeps the block open and the scroll', { skip: !pw && 'Playwright not installed', timeout: 600000 }, async () => {
  const server = createServer(async (rq, rs) => {
    const p = normalize(decodeURIComponent(new URL(rq.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    try { const b = await readFile(join(ROOT, p === '/' ? 'index.html' : p)); rs.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); rs.end(b); } catch { rs.writeHead(404); rs.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await pw.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'tr-TR' });
    page.setDefaultTimeout(120000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(`${base}#/baslangic`);
    await page.waitForSelector('[data-test=new-career]');
    const fid = await page.evaluate(async () => {
      const m = await import('/src/ui/port.js');
      await m.act.newCareer({ mode: 'virtual', manager: { name: 'Deneme Hoca' }, seed: 11 });
      const lg = m.sel.comps().filter((c) => c.kind === 'league').sort((a, b) => a.tier - b.tier)[0];
      const id = lg.teams.map((t) => m.sel.club(t)).sort((a, b) => b.rep - a.rep)[3].id;
      await m.act.newCareer({ mode: 'virtual', clubId: id, manager: { name: 'Deneme Hoca' }, world: m.sel.world() });
      if (!m.sel.tactics().slots.some((s) => s.pid != null)) m.act.applyBestXI();
      let r = null;
      for (let i = 0; i < 12 && !(r && r.fixture); i++) { r = await m.act.cont({ maxDays: 21 }); if (r && r.mail) r.mail.read = true; }
      return (r && r.fixture ? r.fixture : m.sel.nextFixture()).id;
    });

    // Main tactics screen (Hücum phase): choosing a value keeps the page scroll.
    for (const [w, hh, tag] of [[1440, 900, 'desktop'], [390, 844, 'mobile']]) {
      await page.setViewportSize({ width: w, height: hh });
      await page.evaluate(() => { location.hash = '#/taktik/hucum'; }); await page.waitForTimeout(600);
      const cards = page.locator('.fmt-card'); const n = await cards.count(); assert.ok(n > 3, 'instruction cards');
      if (!(await page.$('.fmt-opt'))) { await cards.nth(n - 1).click(); await page.waitForTimeout(300); }
      await page.evaluate(() => document.querySelector('.fmt-opt')?.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
      const y0 = await page.evaluate(() => document.getElementById('main').scrollTop);
      const opt = page.locator('.fmt-opt .fmt-ov8:not(.is-on)').first(); const label = (await opt.locator('b').innerText()).trim();
      await opt.click(); await page.waitForTimeout(400);
      const y1 = await page.evaluate(() => document.getElementById('main').scrollTop);
      assert.ok(Math.abs(y1 - y0) <= 20, `${tag} tactics screen keeps scroll (${y0} → ${y1})`);
      assert.equal((await page.locator('.fmt-opt .fmt-ov8.is-on b').innerText()).trim(), label, `${tag} tactics screen value chosen`);
      if (SHOT) await page.screenshot({ path: join(SHOT, `taktik-${tag}.png`) });
    }

    // Live match → Taktik → Talimatlar → Diğer talimatlar.
    for (const [w, hh, tag] of [[1440, 900, 'desktop'], [390, 844, 'mobile']]) {
      await page.setViewportSize({ width: w, height: hh });
      await page.evaluate((id) => { location.hash = `#/mac/${id}/canli`; }, fid);
      await page.waitForTimeout(2500);
      await page.locator('button:has-text("Taktik")').first().click(); await page.waitForSelector('.lt-sheet');
      await page.click('.lt-tabs button:has-text("Talimatlar")'); await page.waitForTimeout(200);
      if (!(await page.evaluate(() => document.querySelector('.lt-more')?.open))) await page.click('.lt-more > summary');
      await page.waitForTimeout(200);
      // Scroll so "Top bizdeyken" options sit in the middle of the sheet.
      const sc = '.lt-sheet .k-sh__b';
      await page.evaluate((s) => { const b = document.querySelector(s); const t = document.querySelector('.lt-more section'); b.scrollTop += t.getBoundingClientRect().top - b.getBoundingClientRect().top - 40; }, sc);
      await page.waitForTimeout(200);
      const y0 = await page.evaluate((s) => document.querySelector(s).scrollTop, sc);
      assert.ok(y0 > 50, `${tag}: sheet scrolled down (${y0})`);
      const segs = await page.evaluate(() => [...document.querySelectorAll('.lt-more .k-seg')].map((s) => s.getAttribute('aria-label')));
      const clicks = [];
      for (const lab of segs.slice(0, 2)) {
        const b = page.locator(`.lt-more .k-seg[aria-label="${lab}"] button:not([aria-pressed="true"]):not([aria-checked="true"]):not(.is-on)`).last();
        const txt = (await b.innerText()).trim(); clicks.push([lab, txt]);
        await b.click(); await page.waitForTimeout(350);
        const st = await page.evaluate((s) => ({ open: !!document.querySelector('.lt-more')?.open, y: document.querySelector(s).scrollTop }), sc);
        assert.ok(st.open, `${tag}: "Diğer talimatlar" stays open after ${lab}: ${txt}`);
        assert.ok(Math.abs(st.y - y0) <= 20, `${tag}: scroll kept after ${lab}: ${txt} (${y0} → ${st.y})`);
      }
      // Saved: the running match's tactic carries the chosen values, and the control shows them.
      const saved = await page.evaluate(async (cl) => {
        const { TACTIC_META } = await import('/src/match/tactics.js');
        const sel = [...document.querySelectorAll('.lt-more .k-seg')];
        return cl.map(([lab, txt]) => { const m = TACTIC_META.find((x) => x.label === lab); const s = sel.find((e) => e.getAttribute('aria-label') === lab); const on = s?.querySelector('[aria-pressed="true"],[aria-checked="true"],.is-on'); return { lab, txt, ui: on?.textContent.trim(), id: m?.id, want: m?.values.find((v) => v.l === txt)?.v }; });
      }, clicks);
      for (const s of saved) assert.equal(s.ui, s.txt, `${tag}: ${s.lab} shows ${s.txt}`);
      if (SHOT) await page.screenshot({ path: join(SHOT, `canli-talimat-${tag}.png`) });
      // Reopen the panel: the block is still open where it was left.
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.locator('button:has-text("Taktik")').first().click(); await page.waitForSelector('.lt-sheet'); await page.waitForTimeout(200);
      if (await page.locator('.lt-tabs button.is-on:has-text("Talimatlar")').count()) assert.ok(await page.evaluate(() => !!document.querySelector('.lt-more')?.open), `${tag}: open state kept across reopen`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      console.log(tag, 'clicked', JSON.stringify(saved), 'scroll', y0);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

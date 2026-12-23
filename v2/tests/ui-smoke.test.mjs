// UI smoke test (T5): serves v2 over HTTP, starts a career on the real game port, opens every
// screen and plays one match through to the result. Skips when Playwright is not installed.
// Slow (about two minutes): it builds a full world. Run alone with: node --test tests/ui-smoke.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, extname, normalize } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* try the global install */ }
  try { return createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright'); } catch { return null; }
}

const ROUTES = ['merkez', 'gelen', 'haberler', 'takvim', 'kadro', 'kadro/dinamik', 'altyapi', 'taktik', 'taktik/talimat', 'taktik/hucum', 'taktik/gecis', 'taktik/savunma', 'taktik/oyuncu', 'taktik/duran', 'taktik/rakip', 'taktik/analiz', 'taktik/kayitli',
  'antrenman', 'antrenman/bireysel', 'antrenman/gelisim', 'maclar', 'maclar/lig', 'maclar/kupa', 'maclar/avrupa', 'maclar/katsayi',
  'transfer', 'transfer/arama', 'transfer/gozlem', 'transfer/takip', 'transfer/teklifler', 'transfer/son-gun', 'karsilastir', 'kulup', 'finans', 'ekip', 'kulup/tarih', 'kariyer', 'kariyer/isler', 'ayarlar', 'lisanslar'];


/** Runs in the page: offenders that cross the viewport or are clipped inside a box. */
const OVERFLOW_CHECK = () => {
  const W = innerWidth; const out = []; const name = (e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ').slice(0, 2).join('.')}`;
  if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth}>${W}`);
  const cut = (r) => r.right > W + 1 || r.left < -1;
  const clipped = (e) => { for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') return true; return false; };
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || !cut(r)) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0 || e.closest('.sr, [hidden], .tc-disc__tip') || clipped(e)) continue;
    out.push(`${name(e)} crosses the edge`); if (out.length > 4) return out;
  }
  const SCROLLERS = '.sr, .sr *, [data-hscroll], .sh-tabs, .sh-tabs__in, .k-tbls, .cp-scroll, .k-tabs, .k-seg, .tn-scroll, .cp-bar, .sh-mast, .kx-tw, .kx-chips';
  for (const e of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(e); if (cs.overflowX === 'visible' || cs.display === 'none' || e.clientWidth < 3) continue;
    if (e.scrollWidth <= e.clientWidth + 2 || cs.textOverflow === 'ellipsis' || e.matches(SCROLLERS) || e.closest('.sr')) continue;
    out.push(`${name(e)} clips ${e.scrollWidth}>${e.clientWidth}`); if (out.length > 4) return out;
  }
  return out;
};

const pw = loadPlaywright();

test('every screen opens without errors and a match plays through to the result', { skip: !pw && 'Playwright not installed', timeout: 600000 }, async () => {
  // Arrange: static server and a browser page that records console errors.
  const server = createServer(async (rq, rs) => {
    const p = normalize(decodeURIComponent(new URL(rq.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    try { const b = await readFile(join(ROOT, p === '/' ? 'index.html' : p)); rs.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); rs.end(b); } catch { rs.writeHead(404); rs.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await pw.chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'tr-TR' }) // Turkish interface (an English browser starts in English);
    page.setDefaultTimeout(120000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.goto(`${base}#/baslangic`);
    await page.waitForSelector('[data-test=new-career]');

    // Act 1: new career through the port, then visit every screen.
    await page.evaluate(async () => {
      const m = await import('/src/ui/port.js');
      await m.act.newCareer({ mode: 'virtual', manager: { name: 'Deneme Hoca' }, seed: 11 });
      const lg = m.sel.comps().filter((c) => c.kind === 'league').sort((a, b) => a.tier - b.tier)[0];
      const id = lg.teams.map((t) => m.sel.club(t)).sort((a, b) => b.rep - a.rep)[3].id;
      await m.act.newCareer({ mode: 'virtual', clubId: id, manager: { name: 'Deneme Hoca' }, world: m.sel.world() });
    });
    const failed = [];
    for (const r of ROUTES) {
      await page.evaluate((x) => { location.hash = `#/${x}`; }, r);
      await page.waitForTimeout(400);
      if (await page.$('text=Bu ekran açılamadı')) failed.push(r);
      if (/undefined|NaN|\[object Object\]/.test(await page.evaluate(() => document.querySelector('main')?.innerText || ''))) failed.push(`${r} (raw value on screen)`);
      // Content collapsed to nothing (e.g. a layout class clashing with the screen-reader-only .sr utility).
      const tiny = await page.evaluate(() => [...document.querySelectorAll('main div, main section')].filter((e) => e.querySelectorAll('*').length >= 10 && e.getClientRects().length > 0 && e.getBoundingClientRect().width <= 2).map((e) => e.className || e.tagName));
      if (tiny.length) failed.push(`${r} (collapsed: ${tiny.join(' ')})`);
    }

    // Act 1b: no horizontal overflow at phone, landscape and tablet sizes. A page must not be wider than the screen,
    // no element may cross the viewport edge, and no clipping box may hide content (except intended horizontal
    // scrollers such as tab strips, tables and the week grid, and ellipsis text).
    const overflow = [];
    for (const [w, hgt] of [[390, 844], [430, 932], [844, 390], [932, 430], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: hgt });
      for (const r of ROUTES) {
        await page.evaluate((x) => { location.hash = `#/${x}`; }, r);
        await page.waitForTimeout(250);
        let bad = await page.evaluate(OVERFLOW_CHECK);
        if (bad.length) { await page.waitForTimeout(800); bad = await page.evaluate(OVERFLOW_CHECK); } // let images and fonts settle
        if (bad.length) overflow.push(`${w}x${hgt} ${r}: ${bad.slice(0, 3).join('; ')}`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // Act 1c: Kadro view presets from links (?v=), header sort, and the player menu moving a starter to the bench.
    await page.evaluate(() => { location.hash = '#/kadro?v=contract'; }); await page.waitForTimeout(400);
    assert.equal(await page.getAttribute('.kx-chip.is-on[data-view]', 'data-view'), 'contract');
    await page.evaluate(() => { location.hash = '#/kadro?v=fit'; }); await page.waitForTimeout(400);
    assert.equal(await page.getAttribute('.kx-chip.is-on[data-view]', 'data-view'), 'fit');
    await page.click('th.is-sort:has-text("Moral")'); await page.waitForTimeout(200);
    assert.ok(await page.locator('th.is-on:has-text("Moral")').count(), 'clicked header sorts');
    const [slot, starter] = await page.evaluate(async () => { const m = await import('/src/ui/port.js'); if (!m.sel.tactics().slots.some((s) => s.pid != null)) m.act.applyBestXI(); const s = m.sel.tactics().slots.find((x) => x.pid != null); return [s.slot, s.pid]; });
    await page.evaluate(() => { location.hash = '#/kadro?v=fit&r=1'; }); await page.waitForTimeout(300);
    await page.click(`tr[data-key="${starter}"]`, { button: 'right' }); await page.waitForTimeout(150);
    await page.click('.kx-ctx [role=menuitem]:has-text("Yedeğe al")'); await page.waitForTimeout(250);
    const moved = await page.evaluate(async (pid) => { const m = await import('/src/ui/port.js'); const t = m.sel.tactics(); return { xi: t.slots.some((s) => s.pid === pid), bench: t.bench.includes(pid) }; }, starter);
    assert.deepEqual(moved, { xi: false, bench: true }, 'player menu moves a starter to the bench');
    await page.evaluate(async ([sl, pid]) => { const m = await import('/src/ui/port.js'); m.act.setSlot(sl, pid); }, [slot, starter]);

    // Act 1d: Kadro depth view, and every tab of a player profile renders without errors.
    await page.evaluate(() => { location.hash = '#/kadro?v=depth'; }); await page.waitForTimeout(400);
    assert.ok(await page.locator('.sq5-depth .sq5-dc').count() >= 5, 'depth view shows position cards');
    await page.evaluate((pid) => { location.hash = `#/oyuncu/${pid}`; }, starter); await page.waitForTimeout(400);
    const tabs = await page.$$eval('.pp-tabs [data-tab]', (b) => b.map((x) => x.getAttribute('data-tab')));
    assert.ok(tabs.length >= 6, `profile has its tabs (${tabs.join(',')})`);
    for (const t of tabs) {
      await page.click(`.pp-tabs [data-tab="${t}"]`); await page.waitForTimeout(200);
      assert.equal(await page.getAttribute('.pp-tabs [data-tab].is-on', 'data-tab'), t, `profile tab ${t} opens`);
    }

    // Act 2: play the next match and open its result.
    const hash = await page.evaluate(async () => {
      const m = await import('/src/ui/port.js');
      // Continue day by day as the Devam button does, until the game stops on match day.
      let r = null;
      for (let i = 0; i < 12 && !(r && r.fixture); i++) { r = await m.act.cont({ maxDays: 21 }); if (r && r.mail) r.mail.read = true; }
      const f = r && r.fixture ? r.fixture : m.sel.nextFixture();
      m.act.playMatch(f.id); location.hash = `#/mac/${f.id}/sonuc`; return location.hash;
    });
    await page.waitForTimeout(1500);
    // v4: the page title (Galibiyet, Beraberlik…) sits in the shell header, outside main
    const resultText = await page.evaluate(() => document.querySelector('#app')?.innerText || '');

    // Assert
    assert.deepEqual(failed, [], `screens with problems: ${failed.join(', ')}`);
    assert.deepEqual(overflow, [], `horizontal overflow: ${overflow.join(' | ')}`);
    assert.match(hash, /\/sonuc$/);
    assert.match(resultText, /Galibiyet|Beraberlik|Yenilgi|Mağlubiyet|Maç sonu/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

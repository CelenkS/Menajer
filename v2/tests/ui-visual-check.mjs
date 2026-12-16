// Visual QA sweep for Futbol Menajer 26 (v2). Written by QA; kept here so CI runs it (tests/ui-visual.test.mjs).
// Story type: UI. Evidence: screenshots + JSON findings. Gate: BLOCKING for UI stories (see coding-standards).
//
// Usage:
//   node visual-check.mjs [--base http://127.0.0.1:8765/index.html] [--out ./out] [--vp phone390,desk1440]
//                         [--routes taktik,taktik/hucum] [--themes dark,light] [--no-shots] [--inject-css '<css>']
// Serve the v2 folder first (python3 -m http.server 8765), or pass --serve <dir> to start a built-in server.
//
// It starts one career (seed 11, 4th-best club of the top league, as tests/ui-smoke.test.mjs does), then for every
// route x viewport x theme runs the in-page audit below and saves screenshots (viewport-sized, scrolled through the
// .sh-main scroll container). Output: <out>/findings.json, <out>/summary.txt, <out>/shots/*.png.
// Exit code 1 when any "hard" finding exists (main/page horizontal overflow, broken image, font load error,
// raw value on screen, page error), so it can run in CI.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname, normalize, resolve } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => { if (x.startsWith('--')) a.push([x.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]); return a; }, []));
const OUT = resolve(args.out || './out');
mkdirSync(join(OUT, 'shots'), { recursive: true });

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* global */ }
  return createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');
}
const { chromium } = loadPlaywright();

// ---------------------------------------------------------------- configuration
export const VIEWPORTS = [
  { id: 'desk1440', w: 1440, h: 900, phone: false },
  { id: 'desk1280', w: 1280, h: 720, phone: false },
  { id: 'tab768', w: 768, h: 1024, phone: false, touch: true },
  { id: 'phone390', w: 390, h: 844, phone: true, touch: true },
  { id: 'phone360', w: 360, h: 740, phone: true, touch: true },
  { id: 'land844', w: 844, h: 390, phone: true, touch: true },
  { id: 'land932', w: 932, h: 430, phone: true, touch: true },
];
export const ROUTES = ['merkez', 'gelen', 'haberler', 'takvim', 'kadro', 'kadro/dinamik', 'altyapi',
  'taktik', 'taktik/talimat', 'taktik/hucum', 'taktik/gecis', 'taktik/savunma', 'taktik/oyuncu', 'taktik/duran', 'taktik/rakip', 'taktik/analiz', 'taktik/kayitli',
  'antrenman', 'antrenman/bireysel', 'antrenman/gelisim', 'maclar', 'maclar/lig', 'maclar/kupa', 'maclar/avrupa', 'maclar/katsayi',
  'transfer', 'transfer/arama', 'transfer/gozlem', 'transfer/takip', 'transfer/teklifler', 'transfer/son-gun', 'karsilastir',
  'kulup', 'finans', 'ekip', 'kulup/tarih', 'kariyer', 'kariyer/isler', 'ayarlar', 'lisanslar'];
const vpFilter = args.vp ? String(args.vp).split(',') : null;
const routeFilter = args.routes ? String(args.routes).split(',') : null;
const THEMES = args.themes ? String(args.themes).split(',') : ['dark', 'light'];
const SHOTS = !args['no-shots'];

// English UI words that must not appear in the Turkish UI (word-boundary, case-sensitive where it matters).
const ENGLISH = ['Loading', 'Box to box', 'Box-to-box', 'Save', 'Cancel', 'Close', 'Back', 'Next',
  'Settings', 'Search', 'Error', 'Submit', 'Home', 'Squad', 'Tactics', 'Training', 'Transfers', 'Finances', 'Player', 'Team', 'Match', 'Inbox', 'News',
  'Duty', 'Attack', 'Defend', 'Support', 'Ball[- ]playing', 'Deep[- ]lying', 'Playmaker', 'Target [Mm]an', 'Poacher', 'Winger', 'Inverted', 'Wing[- ]?back',
  'Full[- ]?back', 'Sweeper', 'Keeper', 'Anchor', 'Advanced', 'Complete', 'Defensive', 'Shadow Striker', 'Pressing Forward', 'False Nine', 'Half[- ]back',
  'Segundo', 'Carrilero', 'Libero', 'Raumdeuter', 'Enganche', 'Trequartista', 'Regista', 'Mezzala', 'Volante', 'Inside Forward', 'Wide', 'Central', 'Midfielder',
  'Defender', 'Forward', 'Striker', 'Goalkeeper', 'Overall', 'Rating', 'Morale', 'Fitness', 'Injury', 'Injured', 'Suspended', 'Contract', 'Wage', 'Value',
  'Budget', 'Balance', 'Income', 'Expenses', 'Staff', 'Scout', 'Shortlist', 'Offers', 'Deadline', 'Fixtures', 'League', 'Cup', 'Table', 'Kick ?off', 'Full time',
  'Half time', 'Sub(stitut)?e?s?', 'Bench', 'Lineup', 'Formation', 'Mentality', 'Width', 'Counter', 'Gegenpress', 'Overview', 'Profile', 'Compare',
  'Stats', 'Attributes', 'Potential', 'Ability', 'Week', 'Day', 'Today', 'Tomorrow', 'Yes', 'No', 'OK', 'Done', 'Continue', 'Start', 'Play', 'Skip', 'Pause',
  'Resume', 'Menu', 'More', 'Less', 'Show', 'Hide', 'Edit', 'Delete', 'Remove', 'Add', 'New', 'Open', 'Select', 'Filter', 'Sort', 'All', 'None', 'Other',
  'Unknown', 'TODO', 'FIXME', 'lorem', 'Lorem', 'placeholder', 'test', 'Test', 'debug', 'Debug', 'Free kick', 'Corner', 'Penalty', 'Throw[- ]in', 'Goal',
  'Assist', 'Clean sheet', 'Player of the match', 'MOTM', 'xG', 'Possession', 'Shots', 'Passes', 'Tackles', 'Fouls', 'Offsides', 'Saves'];

// ---------------------------------------------------------------- in-page audit (serialised into the page)
function audit(o) {
  const vw = innerWidth; const vh = innerHeight; const out = { hard: [], soft: [] };
  const push = (kind, sev, el, msg, extra) => (sev === 'hard' ? out.hard : out.soft).push({ kind, sel: el ? path(el) : null, msg, text: el ? (el.innerText || el.value || el.getAttribute?.('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 60) : '', ...(extra || {}) });
  function path(el) {
    const bits = [];
    for (let e = el, i = 0; e && e.nodeType === 1 && i < 4 && e !== document.body; e = e.parentElement, i++) {
      let s = e.tagName.toLowerCase();
      if (e.id) s += `#${e.id}`;
      const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter((c) => c && !/^is-/.test(c)).slice(0, 2) : [];
      if (cls.length) s += `.${cls.join('.')}`;
      bits.unshift(s);
    }
    return bits.join(' > ');
  }
  const cs = (e) => getComputedStyle(e);
  const visible = (e) => {
    if (!e.getClientRects().length) return false;
    const s = cs(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false;
    for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const st = cs(a); if (+st.opacity === 0 || a.hasAttribute('inert') || a.getAttribute('aria-hidden') === 'true' && a !== e && st.visibility === 'hidden') return false; }
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  };
  const isSrOnly = (e) => { for (let a = e; a && a !== document.body; a = a.parentElement) { const s = cs(a); if ((s.clip && s.clip !== 'auto') || s.clipPath === 'inset(50%)' || (s.position === 'absolute' && a.offsetWidth <= 1 && a.offsetHeight <= 1)) return true; } return false; };
  const scrollerX = (e) => { for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) { const s = cs(a); if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && a.scrollWidth > a.clientWidth + 1) return a; } return null; };
  const ownText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

  // 1. horizontal overflow of the page and of the app's main scroll container
  const de = document.documentElement;
  if (de.scrollWidth > vw + 1) out.hard.push({ kind: 'page-overflow-x', msg: `document scrollWidth ${de.scrollWidth} > innerWidth ${vw}` });
  for (const m of document.querySelectorAll('.sh-main, main, .k-sh__b, .k-sh, [role=dialog]')) {
    if (!visible(m)) continue;
    if (m.scrollWidth > m.clientWidth + 1 && cs(m).overflowX !== 'hidden') {
      // who sticks out?
      const mr = m.getBoundingClientRect(); const culprits = [];
      for (const c of m.querySelectorAll('*')) { if (!visible(c) || scrollerX(c) !== m && scrollerX(c)) continue; const r = c.getBoundingClientRect(); if (r.right > mr.right + 1 || r.left < mr.left - 1) culprits.push({ sel: path(c), w: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right) }); }
      const top = culprits.filter((c, i, a) => !a.some((d, j) => j !== i && c.sel.startsWith(d.sel + ' >'))).slice(0, 6);
      out.hard.push({ kind: 'container-overflow-x', sel: path(m), msg: `scrollWidth ${m.scrollWidth} > clientWidth ${m.clientWidth}`, culprits: top });
    }
  }

  const all = [...document.querySelectorAll('body *')].filter((e) => !['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'BR', 'svg', 'path', 'g', 'circle', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'use', 'stop', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'ellipse', 'filter', 'feTurbulence', 'pattern', 'symbol', 'title', 'image', 'marker'].includes(e.tagName));
  const vis = all.filter((e) => visible(e) && !isSrOnly(e));
  const textEls = vis.filter(ownText);

  // 2. boxes crossing the viewport edge (not inside a horizontal scroller)
  for (const e of vis) {
    const r = e.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && r.width < vw * 3 && !scrollerX(e)) {
      const s = cs(e); if (s.position === 'fixed' && (r.right <= 0 || r.left >= vw)) continue; // parked off-canvas
      if (ownText(e) || ['BUTTON', 'A', 'INPUT', 'SELECT', 'IMG', 'CANVAS', 'LABEL'].includes(e.tagName)) push('viewport-edge', 'soft', e, `box ${Math.round(r.left)}..${Math.round(r.right)} outside 0..${vw}`);
    }
  }
  // 3. clipped by an overflow:hidden ancestor (content cut, not ellipsis)
  for (const e of vis) {
    if (!(ownText(e) || ['BUTTON', 'A', 'INPUT', 'SELECT', 'IMG'].includes(e.tagName))) continue;
    const r = e.getBoundingClientRect();
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = cs(a);
      if (s.overflowX === 'hidden' || s.overflowX === 'clip' || s.overflowY === 'hidden' || s.overflowY === 'clip') {
        if (s.textOverflow === 'ellipsis' || cs(e).textOverflow === 'ellipsis') break;
        const ar = a.getBoundingClientRect();
        const cutX = (s.overflowX === 'hidden' || s.overflowX === 'clip') && (r.left < ar.left - 2 || r.right > ar.right + 2);
        const cutY = (s.overflowY === 'hidden' || s.overflowY === 'clip') && (r.top < ar.top - 2 || r.bottom > ar.bottom + 2);
        if ((cutX || cutY) && r.width > 2 && r.height > 2) {
          const fully = r.right < ar.left || r.left > ar.right || r.bottom < ar.top || r.top > ar.bottom;
          if (!fully) push('clipped', 'soft', e, `${cutX ? 'x' : ''}${cutY ? 'y' : ''}-clipped by ${path(a)} (el ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} vs box ${Math.round(ar.left)},${Math.round(ar.top)} ${Math.round(ar.width)}x${Math.round(ar.height)})`);
        }
        break;
      }
    }
  }
  // 4. text overflow without ellipsis
  for (const e of textEls) {
    const s = cs(e); if (s.display === 'inline') continue;
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && s.textOverflow !== 'ellipsis' && s.overflowX !== 'auto' && s.overflowX !== 'scroll')
      push('text-overflow', 'soft', e, `scrollWidth ${e.scrollWidth} > clientWidth ${e.clientWidth} (overflow ${s.overflowX})`);
  }
  // 5. overlapping interactive elements
  const inter = vis.filter((e) => e.matches('button, a[href], input:not([type=hidden]), select, textarea, label, summary, [role=button], [role=tab], [role=switch], [role=checkbox], [role=radio], [tabindex]:not([tabindex="-1"])'));
  // visible part only: cut each rect by its scrolling/clipping ancestors (a tab scrolled out of view does not overlap anything)
  const clipRect = (e) => { const r = e.getBoundingClientRect(); let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom); }
    return { left: L, top: T, right: R, bottom: B, width: Math.max(0, R - L), height: Math.max(0, B - T) }; };
  const ir = inter.map(clipRect);
  for (let i = 0; i < inter.length; i++) for (let j = i + 1; j < inter.length; j++) {
    const a = inter[i], b = inter[j]; if (a.contains(b) || b.contains(a)) continue;
    if (a.tagName === 'LABEL' && (a.control === b || a.htmlFor && b.id === a.htmlFor)) continue;
    if (b.tagName === 'LABEL' && (b.control === a || b.htmlFor && a.id === b.htmlFor)) continue;
    const r1 = ir[i], r2 = ir[j];
    const w = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left); const hh = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);
    if (w > 3 && hh > 3 && r1.bottom > 0 && r1.top < vh && r2.bottom > 0 && r2.top < vh) push('overlap', 'soft', a, `overlaps ${path(b)} "${(b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 30)}" by ${Math.round(w)}x${Math.round(hh)}`);
  }
  // 6. phone: tiny text and small tap targets
  if (o.phone) {
    for (const e of textEls) { const fs = parseFloat(cs(e).fontSize); if (fs < 11) push('tiny-text', 'soft', e, `font-size ${fs}px`); }
    for (let i = 0; i < inter.length; i++) {
      const e = inter[i]; const r = e.getBoundingClientRect(); if (e.tagName === 'LABEL' && !e.querySelector('input,select')) continue;
      const inline = e.tagName === 'A' && e.closest('p, li > p, .t-prose'); if (inline) continue;
      if ((r.width < 32 || r.height < 32) && r.bottom > 0) push('small-target', 'soft', e, `${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  // 7. contrast (solid backgrounds only; gradients/images are marked unknown and skipped)
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) { const n = c.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/); return n ? [n[1] * 255, n[2] * 255, n[3] * 255, n[4] == null ? 1 : +n[4]] : null; } const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] == null ? 1 : p[3]]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  function bgOf(e) {
    const layers = [];
    for (let a = e; a; a = a.parentElement) {
      const s = cs(a); if (s.backgroundImage && s.backgroundImage !== 'none' && !/^url\("data:image\/svg/.test(s.backgroundImage)) return null;
      const c = parse(s.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
      if (a === document.documentElement) layers.push([255, 255, 255, 1]);
    }
    let acc = layers.pop() || [255, 255, 255, 1]; while (layers.length) acc = blend(layers.pop(), acc); return acc;
  }
  for (const e of textEls) {
    const s = cs(e); if (e.closest('[disabled], [aria-disabled=true], canvas')) continue;
    const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > vh * 4) continue;
    const fg = parse(s.color); const bg = bgOf(e); if (!fg || !bg) continue;
    let opa = 1; for (let a = e; a; a = a.parentElement) opa *= +cs(a).opacity;
    const f = blend([fg[0], fg[1], fg[2], fg[3] * opa], bg);
    const L1 = lum(f), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const fs = parseFloat(s.fontSize); const large = fs >= 24 || (fs >= 18.66 && +s.fontWeight >= 700);
    const need = large ? 3 : 4.5;
    if (ratio < need) push('contrast', 'soft', e, `ratio ${ratio.toFixed(2)} < ${need} (fg ${s.color} on bg rgb(${bg.slice(0, 3).map(Math.round)}), ${fs}px)`);
  }
  // 8. images and fonts
  for (const img of document.images) if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) out.hard.push({ kind: 'broken-image', sel: path(img), msg: img.getAttribute('src') });
  for (const f of document.fonts) if (f.status === 'error') out.hard.push({ kind: 'font-error', msg: `${f.family} ${f.weight} ${f.style}` });
  const allowed = /^"?(Sofia Sans( Condensed| Semi Condensed| Extra Condensed)?|Newsreader)"?$/;
  const fam = {};
  for (const e of textEls) { const first = cs(e).fontFamily.split(',')[0].trim(); if (!allowed.test(first)) { (fam[first] ||= []).push(path(e)); } }
  for (const [k, v] of Object.entries(fam)) push('font-family', 'soft', null, `${v.length} text element(s) use ${k}`, { examples: [...new Set(v)].slice(0, 5) });
  // 9. raw values and English words in visible text, aria-labels and placeholders
  const txt = (document.querySelector('#app')?.innerText || '') + '\n' + (document.querySelector('#overlays')?.innerText || '');
  for (const raw of ['undefined', 'NaN', '[object Object]', 'null', 'Infinity']) {
    const re = new RegExp(`(^|[^\\p{L}])${raw.replace(/[[\]]/g, '\\$&')}($|[^\\p{L}])`, 'u');
    if (re.test(txt)) out.hard.push({ kind: 'raw-value', msg: raw, ctx: txt.split('\n').filter((l) => re.test(l)).slice(0, 3) });
  }
  const eng = []; for (const w of o.english) { const re = new RegExp(`(^|[^\\p{L}])(${w})($|[^\\p{L}])`, 'u'); const lines = txt.split('\n').filter((l) => re.test(l)); if (lines.length) eng.push({ word: w, lines: lines.slice(0, 3).map((l) => l.slice(0, 120)) }); }
  const attrs = [...document.querySelectorAll('[aria-label],[placeholder],[title],[data-tip]')].map((e) => [e.getAttribute('aria-label'), e.getAttribute('placeholder'), e.getAttribute('title'), e.getAttribute('data-tip')].filter(Boolean).join(' | '));
  for (const w of o.english) { const re = new RegExp(`(^|[^\\p{L}])(${w})($|[^\\p{L}])`, 'u'); const hit = attrs.filter((l) => re.test(l)); if (hit.length) eng.push({ word: w, attr: true, lines: hit.slice(0, 3).map((l) => l.slice(0, 120)) }); }
  if (eng.length) out.soft.push({ kind: 'english', msg: eng.map((x) => x.word).join(', '), hits: eng });
  if (/Bu ekran açılamadı/.test(txt)) out.hard.push({ kind: 'screen-crash', msg: 'Bu ekran açılamadı' });
  // 10. collapsed content
  for (const e of document.querySelectorAll('main div, main section')) if (e.querySelectorAll('*').length >= 10 && e.getClientRects().length && e.getBoundingClientRect().width <= 2) out.hard.push({ kind: 'collapsed', sel: path(e) });
  // 11. canvases with fonts that are not loaded (pitch labels etc.)
  out.canvases = [...document.querySelectorAll('canvas')].filter(visible).length;
  return out;
}

// ---------------------------------------------------------------- driver
async function main() {
  let base = args.base || 'http://127.0.0.1:8765/index.html';
  let server = null;
  if (args.serve) {
    const ROOT = resolve(String(args.serve));
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
    server = createServer((rq, rs) => { const p = normalize(decodeURIComponent(new URL(rq.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, ''); try { const b = readFileSync(join(ROOT, p === '/' ? 'index.html' : p)); rs.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); rs.end(b); } catch { rs.writeHead(404); rs.end(); } });
    await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}/index.html`;
  }
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); page.setDefaultTimeout(180000);
  const cdp = await ctx.newCDPSession(page);
  const events = []; let cur = 'boot';
  page.on('pageerror', (e) => events.push({ where: cur, kind: 'pageerror', msg: e.message }));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') events.push({ where: cur, kind: `console-${m.type()}`, msg: m.text().slice(0, 300) }); });
  page.on('requestfailed', (r) => events.push({ where: cur, kind: 'requestfailed', msg: `${r.url()} ${r.failure()?.errorText}` }));
  page.on('response', (r) => { if (r.status() >= 400) events.push({ where: cur, kind: 'http', msg: `${r.status()} ${r.url()}` }); });

  const findings = [];
  const vps = VIEWPORTS.filter((v) => !vpFilter || vpFilter.includes(v.id));
  async function setVp(v) {
    await page.setViewportSize({ width: v.w, height: v.h });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: !!v.touch, ...(v.touch ? { maxTouchPoints: 5 } : {}) });
    await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: !!v.touch, configuration: v.touch ? 'mobile' : 'desktop' });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: 1, mobile: !!v.phone, screenOrientation: v.w > v.h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
  }
  async function setTheme(t) {
    await page.evaluate(async (t) => { try { const m = await import('/src/ui/port.js'); m.act.setSettings({ theme: t }); } catch { /* before boot */ } document.documentElement.dataset.theme = t; }, t);
  }
  const safe = (s) => s.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
  async function shoot(name) {
    if (!SHOTS) return [];
    const files = [];
    const f0 = join(OUT, 'shots', `${name}.png`); await page.screenshot({ path: f0 }); files.push(f0);
    // scroll the app's main container (or the sheet body) and take up to 3 more frames
    for (let k = 1; k <= 3; k++) {
      const moved = await page.evaluate((k) => { const m = document.querySelector('#overlays .k-sh__b') || document.querySelector('.sh-main'); if (!m || m.scrollHeight <= m.clientHeight + 4) return false; const y = Math.min(k * (m.clientHeight - 60), m.scrollHeight - m.clientHeight); if (y <= (k - 1) * (m.clientHeight - 60) && k > 1) return false; m.scrollTop = y; return true; }, k);
      if (!moved) break; await page.waitForTimeout(120);
      const f = join(OUT, 'shots', `${name}__s${k}.png`); await page.screenshot({ path: f }); files.push(f);
    }
    await page.evaluate(() => { const m = document.querySelector('#overlays .k-sh__b') || document.querySelector('.sh-main'); if (m) m.scrollTop = 0; });
    return files;
  }
  async function check(label, v, theme, prep) {
    cur = `${label} @${v.id}/${theme}`;
    const n0 = events.length;
    if (prep) await prep();
    await page.waitForTimeout(450);
    await page.evaluate(() => document.fonts.ready);
    const r = await page.evaluate(audit, { phone: v.phone, english: ENGLISH });
    const shots = await shoot(`${safe(label)}__${v.id}__${theme}`);
    const ev = events.slice(n0);
    findings.push({ route: label, vp: v.id, theme, ...r, events: ev, shots });
    process.stdout.write(`${cur}: hard ${r.hard.length} soft ${r.soft.length} ev ${ev.length}\n`);
  }
  const go = async (hash) => { await page.evaluate((x) => { document.querySelectorAll('#overlays > *').forEach((n) => n.querySelector('[data-close], .k-sh__x')?.click()); location.hash = x; }, hash); await page.waitForTimeout(350); };
  const closeOverlays = async () => { await page.keyboard.press('Escape').catch(() => {}); await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(250); };

  // Phase 0: start screen and wizard, before a career exists.
  await page.goto(`${base}#/baslangic`); await page.waitForSelector('[data-test=new-career]');
  // --inject-css "<css>": test a candidate fix (e.g. the phone shell grid) without touching the source.
  if (args['inject-css']) await page.addStyleTag({ content: String(args['inject-css']) });
  for (const v of vps) { await setVp(v); for (const t of THEMES) { await setTheme(t); for (const r of ['baslangic', 'yeni']) if (!routeFilter || routeFilter.includes(r)) await check(r, v, t, () => go(`#/${r}`)); } }

  // Phase 1: create the career (same as the smoke test).
  await setVp(vps[0]); cur = 'newCareer';
  await page.evaluate(async () => {
    const m = await import('/src/ui/port.js');
    await m.act.newCareer({ mode: 'virtual', manager: { name: 'Deneme Hoca' }, seed: 11 });
    const lg = m.sel.comps().filter((c) => c.kind === 'league').sort((a, b) => a.tier - b.tier)[0];
    const id = lg.teams.map((t) => m.sel.club(t)).sort((a, b) => b.rep - a.rep)[3].id;
    await m.act.newCareer({ mode: 'virtual', clubId: id, manager: { name: 'Deneme Hoca' }, world: m.sel.world() });
  });
  const ids = await page.evaluate(async () => { const m = await import('/src/ui/port.js'); const sq = m.sel.squad(); const mails = (m.sel.inbox?.() || []); const other = m.sel.comps().find((c) => c.kind === 'league').teams.find((t) => t !== m.sel.myClub?.()?.id); return { pid: sq[0]?.id, pid2: sq[1]?.id, mail: mails[0]?.id, club: other }; }).catch(() => ({}));
  console.log('ids', ids);

  const extra = [];
  if (ids.pid != null) extra.push(`oyuncu/${ids.pid}`);
  if (ids.club != null) extra.push(`kulupler/${ids.club}`);
  if (ids.mail != null) extra.push(`gelen/${ids.mail}`);
  const routes = [...ROUTES, ...extra].filter((r) => !routeFilter || routeFilter.includes(r) || routeFilter.includes(r.split('/')[0]));

  // Sheets and modals opened from screens.
  const SHEETS = [
    { id: 'sheet-familiarity', hash: '#/taktik', open: async () => page.evaluate(async () => { const m = await import('/src/ui/screens/familiarity.js'); m.openFamiliarity(); }) },
    { id: 'sheet-rolepicker', hash: '#/taktik', open: async () => { const d = page.locator('.tc-disc').nth(6); if (await d.count()) await d.click({ force: true, timeout: 5000 }); } },
    { id: 'sheet-playercard-hover', hash: '#/taktik', open: async () => { const d = page.locator('.tc-disc').nth(8); if (await d.count()) { await d.hover({ force: true, timeout: 5000 }); await d.focus({ timeout: 5000 }); } } },
    { id: 'sheet-compare', hash: '#/kadro', open: async () => page.evaluate(async (ids) => { const m = await import('/src/ui/screens/player.js'); m.openCompare(ids.pid, ids.pid2); }, ids) },
    { id: 'sheet-menu', hash: '#/merkez', open: async () => { const b = page.locator('.sh-bar button, [aria-label=Menü], [aria-label="Daha fazla"]').last(); if (await b.count()) await b.click({ force: true, timeout: 5000 }).catch(() => {}); } },
  ];
  const sheetFilter = args.sheets !== undefined ? String(args.sheets).split(',') : null;

  for (const v of vps) {
    await setVp(v);
    for (const t of THEMES) {
      await setTheme(t);
      for (const r of routes) await check(r, v, t, () => go(`#/${r}`));
      for (const s of SHEETS) {
        if (sheetFilter && !sheetFilter.includes(s.id)) continue; if (routeFilter && !sheetFilter) continue;
        await check(s.id, v, t, async () => { await go(s.hash); await page.waitForTimeout(300); await s.open().catch((e) => events.push({ where: cur, kind: 'driver', msg: String(e).slice(0, 200) })); await page.waitForTimeout(500); });
        await closeOverlays(); await page.evaluate(async () => { try { (await import('/src/ui/screens/tactics.js')); } catch { /* */ } });
      }
    }
  }

  // Phase 2: match day. Pre-match, press, dressing room, live match, then result.
  if (!routeFilter || routeFilter.includes('mac')) {
    await setVp(vps[0]); cur = 'cont';
    const fid = await page.evaluate(async () => {
      const m = await import('/src/ui/port.js'); let r = null;
      for (let i = 0; i < 12 && !(r && r.fixture); i++) { r = await m.act.cont({ maxDays: 21 }); if (r && r.mail) r.mail.read = true; }
      const f = r && r.fixture ? r.fixture : m.sel.nextFixture(); return f.id;
    });
    console.log('fixture', fid);
    for (const v of vps) {
      await setVp(v);
      for (const t of THEMES) {
        await setTheme(t);
        await check('mac-prematch', v, t, () => go(`#/mac/${fid}`));
        await check('basin-pre', v, t, () => go(`#/basin/${fid}`));
        await check('sheet-dressing-pre', v, t, async () => { await go(`#/mac/${fid}`); await page.evaluate(async (fid) => { const m = await import('/src/ui/screens/gameday.js'); m.openTeamTalk('pre', fid); }, fid); await page.waitForTimeout(900); });
        await closeOverlays();
      }
    }
    // Live match: open once per viewport, dark theme only (the match HUD has a fixed dark palette).
    for (const v of vps) {
      await setVp(v);
      await setTheme(THEMES[0]);
      await check('mac-canli', v, THEMES[0], async () => { await go(`#/mac/${fid}/canli`); await page.waitForTimeout(4000); });
    }
    cur = 'play';
    await page.evaluate(async (fid) => { const m = await import('/src/ui/port.js'); if (!m.sel.lastMatch?.() || m.sel.lastMatch().id !== fid) m.act.playMatch(fid); }, fid).catch((e) => events.push({ where: cur, kind: 'driver', msg: String(e) }));
    await go('#/merkez');
    for (const v of vps) {
      await setVp(v);
      for (const t of THEMES) {
        await setTheme(t);
        await check('mac-sonuc', v, t, async () => { await go(`#/mac/${fid}/sonuc`); await page.waitForTimeout(1200); });
        await check('basin-post', v, t, () => go(`#/basin/${fid}?k=post`));
        await check('sheet-dressing-ft', v, t, async () => { await go(`#/mac/${fid}/sonuc`); await page.evaluate(async (fid) => { const m = await import('/src/ui/screens/gameday.js'); m.openTeamTalk('ft', fid); }, fid); await page.waitForTimeout(900); });
        await closeOverlays();
      }
    }
  }

  writeFileSync(join(OUT, 'findings.json'), JSON.stringify({ base, events, findings }, null, 1));
  // summary
  const lines = [];
  const hard = findings.filter((f) => f.hard.length);
  lines.push(`checks: ${findings.length}, with hard findings: ${hard.length}, events: ${events.length}`);
  for (const f of hard) for (const x of f.hard) lines.push(`HARD ${f.route} @${f.vp}/${f.theme}: ${x.kind} ${x.sel || ''} ${x.msg || ''} ${x.culprits ? JSON.stringify(x.culprits) : ''}`);
  const kinds = {}; for (const f of findings) for (const x of f.soft) { const k = `${x.kind} | ${x.sel || ''} | ${x.kind === 'english' || x.kind === 'font-family' ? x.msg : ''}`; (kinds[k] ||= new Set()).add(`${f.route}@${f.vp}/${f.theme}`); }
  for (const [k, s] of Object.entries(kinds).sort((a, b) => b[1].size - a[1].size)) lines.push(`SOFT x${s.size} ${k}  e.g. ${[...s].slice(0, 3).join(', ')}`);
  const evk = {}; for (const e of events) { const k = `${e.kind}: ${e.msg}`; (evk[k] ||= []).push(e.where); }
  for (const [k, w] of Object.entries(evk)) lines.push(`EVENT x${w.length} ${k}  e.g. ${w.slice(0, 2).join(', ')}`);
  writeFileSync(join(OUT, 'summary.txt'), lines.join('\n'));
  console.log(lines.slice(0, 60).join('\n'));
  await browser.close(); server?.close();
  process.exitCode = hard.length || events.some((e) => e.kind === 'pageerror') ? 1 : 0;
}
main().catch((e) => { console.error(e); process.exit(2); });

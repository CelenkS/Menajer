// Cinematic scenes runtime: dressing room (pre / half-time / full-time), negotiation office, new-signing reveal.
// Plates and character atlases live in assets/scenes (rendered in-house). Kits are rendered white and tinted with the
// club colours through coverage masks, so one download serves every club. Respects reduced motion (holds a still frame),
// pauses when hidden or scrolled off-screen.
//
//   const ctl = await mountScene(el, 'dressing', { colors:['#0E3B2C','#F3F4EE'], phase:'pre'|'post', mood:'focused', names:['ARDA',…] });
//   ctl.setMood('fired' | 'focused' | 'dejected' | 'celebrate');
//   const o = await mountScene(el, 'office', { colors });  o.outcome('deal' | 'fail');
//   await mountScene(el, 'signing', { colors, names:['EMRE KAYA'], number:10, kicker:'YENİ TRANSFER', subline:'…' });
//   ctl.stop();

const BASE = new URL('../../assets/scenes/', import.meta.url).href;
/** @type {{meta:any, imgs:Map<string,Promise<HTMLImageElement>>}} */
const S = { meta: null, imgs: new Map() };
const TIMING = {
  'dress.focused': { fps: 8, mode: 'loop' }, 'dress.fired': { fps: 10, mode: 'loop' }, 'dress.dejected': { fps: 6, mode: 'loop' },
  'dress.celebrate': { fps: 10, mode: 'loop' }, 'office.talk': { fps: 8, mode: 'loop' }, 'office.sign': { fps: 8, mode: 'loop' },
  'office.deal': { fps: 8, mode: 'tail', from: 6 }, 'office.fail': { fps: 7, mode: 'once' }, 'reveal.shirt': { fps: 6, mode: 'pingpong' }, 'reveal.scarf': { fps: 7, mode: 'pingpong' },
};
const FONT = '"Archivo", "Arial Narrow", sans-serif';

/** @param {string} src */
function loadImg(src) {
  if (!S.imgs.has(src)) S.imgs.set(src, new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error(`Sahne görseli yüklenemedi: ${src}`)); i.src = src; }));
  return /** @type {Promise<HTMLImageElement>} */ (S.imgs.get(src));
}
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
async function meta() { if (!S.meta) S.meta = await (await fetch(BASE + 'scenes.json')).json(); return S.meta; }

/** Coverage mask (top half = primary, bottom half = secondary) → one canvas tinted in both club colours. */
function tintedMask(mimg, colA, colB) {
  const w = mimg.width, h = mimg.height / 2; const c = canvasOf(w, h), g = c.getContext('2d'); const t = canvasOf(w, h), tg = t.getContext('2d');
  for (const [y, col] of [[0, colA], [h, colB]]) {
    tg.globalCompositeOperation = 'copy'; tg.drawImage(mimg, 0, y, w, h, 0, 0, w, h);
    tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, w, h);
    g.drawImage(t, 0, 0);
  }
  return c;
}
function compose(img, mimg, colA, colB) {
  const c = canvasOf(img.width, img.height), g = c.getContext('2d');
  g.drawImage(img, 0, 0); g.globalCompositeOperation = 'multiply'; g.drawImage(tintedMask(mimg, colA, colB), 0, 0);
  return c;
}
/** Draw text into a projected quad (p0 top-left, p1 top-right, p2 bottom-left) in the 1280 basis. */
function quadText(g, q, text, k, color) {
  const [p0, p1, p2] = q; const ux = p1[0] - p0[0], uy = p1[1] - p0[1], vx = p2[0] - p0[0], vy = p2[1] - p0[1];
  const W = Math.hypot(ux, uy), H = Math.hypot(vx, vy); if (W < 2 || H < 2) return;
  g.save(); g.setTransform(k * ux / W, k * uy / W, k * vx / H, k * vy / H, k * p0[0], k * p0[1]);
  let fs = H * 0.8; g.font = `800 ${fs}px ${FONT}`; let tw = g.measureText(text).width;
  if (tw > W * 0.9) { fs *= W * 0.9 / tw; g.font = `800 ${fs}px ${FONT}`; }
  g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(text, W / 2, H / 2 + fs * 0.04);
  g.restore();
}

/** Mood after a talk / result. @param {{phase:'pre'|'half'|'full', band?:string, gf?:number, ga?:number}} o */
export function moodFor(o) {
  const d = (o.gf || 0) - (o.ga || 0); const good = o.band === 'great' || o.band === 'good'; const bad = o.band === 'bad' || o.band === 'awful';
  if (o.phase === 'full') return d > 0 ? 'celebrate' : d < 0 ? 'dejected' : good ? 'focused' : 'dejected';
  if (good) return 'fired'; if (bad) return 'dejected';
  return d < -1 ? 'dejected' : 'focused';
}

/**
 * Mount a scene into a container (replaces its content with a 16:9 canvas).
 * @param {HTMLElement} el @param {'dressing'|'office'|'signing'} name
 * @param {{colors?:string[], phase?:'pre'|'post', mood?:string, state?:string, names?:string[], number?:number, kicker?:string, subline?:string, res?:'hi'|'lo'}} [opts]
 */
export async function mountScene(el, name, opts = {}) {
  const M = await meta();
  const [colA, colB = '#FFFFFF'] = opts.colors || ['#0E3B2C', '#F3F4EE'];
  const names = opts.names || [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';
  const cv = document.createElement('canvas'); cv.className = 'sc-canvas'; cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', name === 'dressing' ? 'Soyunma odası' : name === 'office' ? 'Görüşme odası' : 'İmza töreni');
  el.replaceChildren(cv); el.classList.add('sc-host');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cw = Math.round((el.clientWidth || 640) * dpr); const tag = opts.res || (cw > 760 ? 'hi' : 'lo');
  const SC = tag === 'hi' ? 1 : 0.5;
  cv.width = Math.min(cw, 1280); cv.height = Math.round(cv.width * 9 / 16);
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d')); const K = cv.width / 1280;
  const scene = name === 'dressing' ? 'dress' : name === 'signing' ? 'reveal' : 'office';
  const bgKey = scene === 'dress' ? (opts.phase === 'pre' ? 'dress_pre' : 'dress_post') : scene;
  const url = (s) => BASE + s.replace('%s', tag);
  if (document.fonts?.load) await Promise.race([document.fonts.load(`800 40px ${FONT}`).catch(() => {}), new Promise((r) => setTimeout(r, 800))]);
  const B = M.bgs[bgKey]; const [bi, bm] = await Promise.all([loadImg(url(B.img)), loadImg(url(B.mask))]);
  const bg = compose(bi, bm, colA, colB);
  if (scene === 'dress' && M.plates) { const bgc = bg.getContext('2d'); M.plates.forEach((q, i) => { if (names[i]) quadText(bgc, q, String(names[i]).toLocaleUpperCase('tr-TR'), SC, '#1A1B1E'); }); }

  const cache = new Map();
  const getState = (st) => {
    const key = `${scene}.${st}`; if (cache.has(key)) return cache.get(key);
    const E = M.states[key]; if (!E) return Promise.reject(new Error(`Sahne durumu yok: ${key}`));
    const RS = E.res[tag];
    const p = Promise.all([loadImg(url(E.img)), loadImg(url(E.mask))]).then(([im, mm]) => ({ E, RS, T: TIMING[key] || { fps: 8, mode: 'loop' }, atlas: im, tint: tintedMask(mm, colA, colB), fc: canvasOf(RS.w, RS.h), tc: canvasOf(RS.w, RS.h), built: -1, t0: 0 }));
    cache.set(key, p); return p;
  };
  /** @type {{cur:any, prev:any, fade0:number, out:number, fadeOutAtEnd:boolean, onEnd:any, loops:number}} */
  const L = { cur: null, prev: null, fade0: 0, out: 0, fadeOutAtEnd: false, onEnd: null, loops: 1 };
  const frameIndex = (Lr, now) => {
    const T = Lr.T, n = Lr.E.n; let k = Math.floor((now - Lr.t0) / 1000 * T.fps);
    if (reduce) return T.mode === 'once' || T.mode === 'tail' ? n - 1 : 0;
    if (T.mode === 'loop') return k % n;
    if (T.mode === 'pingpong') { const p = 2 * n - 2; k %= p; return k < n ? k : p - k; }
    if (T.mode === 'tail') return k < n ? k : T.from + (k - n) % (n - T.from);
    return Math.min(k, n - 1);
  };
  const build = (Lr, i) => {
    if (Lr.built === i) return; Lr.built = i; const RS = Lr.RS;
    for (const [c, src] of [[Lr.fc, Lr.atlas], [Lr.tc, Lr.tint]]) {
      const x = c.getContext('2d'); x.clearRect(0, 0, RS.w, RS.h); x.drawImage(src, 0, 0, RS.w, RS.h, 0, 0, RS.w, RS.h);
      for (const [sx, sy, dx, dy, w, hh] of RS.frames[i]) { x.clearRect(dx, dy, w, hh); x.drawImage(src, sx, sy, w, hh, dx, dy, w, hh); }
    }
  };
  const drawLayer = (Lr, now, a) => {
    const i = frameIndex(Lr, now); build(Lr, i); const [x, y, w, hh] = Lr.E.rect;
    g.globalAlpha = a; g.drawImage(Lr.fc, x * K, y * K, w * K, hh * K);
    g.globalCompositeOperation = 'multiply'; g.drawImage(Lr.tc, x * K, y * K, w * K, hh * K);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (Lr.E.quads?.[i]?.name && a > 0.01) {
      g.globalAlpha = a; const nm = (names[0] || '').toLocaleUpperCase('tr-TR');
      if (nm) quadText(g, Lr.E.quads[i].name, nm, K, colB);
      if (opts.number != null) quadText(g, Lr.E.quads[i].num, String(opts.number), K, colB);
      g.globalAlpha = 1;
    }
    return i;
  };
  const caption = () => {
    if (scene !== 'reveal') return;
    const nm = (names[0] || '').toLocaleUpperCase('tr-TR'); const x = 64 * K, y = 470 * K;
    g.fillStyle = '#38D3B7'; g.fillRect(x, y - 44 * K, 56 * K, 3 * K);
    g.fillStyle = 'rgba(243,244,238,.75)'; g.font = `700 ${15 * K}px ${FONT}`; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillText(opts.kicker || 'Yeni transfer', x, y - 16 * K);
    g.fillStyle = '#F3F4EE'; g.font = `900 ${60 * K}px ${FONT}`; g.fillText(nm, x, y + 44 * K);
    if (opts.subline) { g.fillStyle = 'rgba(243,244,238,.75)'; g.font = `600 ${18 * K}px ${FONT}`; g.fillText(opts.subline, x, y + 76 * K); }
  };
  let last = '', raf = 0, running = true, visible = true;
  const paint = (now) => {
    raf = 0; if (!running) return;
    if (visible && L.cur) {
      const fading = L.prev && now - L.fade0 < 300;
      const sig = `${frameIndex(L.cur, now)}:${L.prev ? frameIndex(L.prev, now) : ''}${fading || L.out ? now : ''}`;
      if (sig !== last) {
        last = sig; g.globalCompositeOperation = 'source-over'; g.drawImage(bg, 0, 0, cv.width, cv.height);
        const fa = fading ? (now - L.fade0) / 300 : 1;
        if (L.prev && fading) drawLayer(L.prev, now, 1 - fa); else L.prev = null;
        let ca = fa; if (L.out) ca *= Math.max(0, 1 - (now - L.out) / 700);
        const i = drawLayer(L.cur, now, ca);
        caption();
        if (L.cur.T.mode === 'once' && i === L.cur.E.n - 1 && !L.out && L.fadeOutAtEnd) L.out = now + 900;
        if (L.onEnd && L.cur.T.mode !== 'once' && L.cur.T.mode !== 'tail' && (now - L.cur.t0) / 1000 * L.cur.T.fps >= L.cur.E.n * L.loops) { const fn = L.onEnd; L.onEnd = null; fn(); }
      }
    }
    raf = requestAnimationFrame(paint);
  };
  const setState = async (st, o = {}) => {
    const Lr = { ...(await getState(st)), t0: performance.now() };
    if (L.cur) { L.prev = L.cur; L.fade0 = performance.now(); }
    Object.assign(L, { cur: Lr, out: 0, fadeOutAtEnd: !!o.fadeOut, onEnd: o.then || null, loops: o.loops || 1 }); last = '';
    (o.prefetch || []).forEach((s) => getState(s).catch(() => {}));
  };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es[0].isIntersecting; }) : null; io?.observe(cv);
  const onVis = () => { visible = !document.hidden; }; document.addEventListener('visibilitychange', onVis);
  const first = opts.state || opts.mood || (scene === 'dress' ? 'focused' : scene === 'reveal' ? 'shirt' : 'talk');
  g.drawImage(bg, 0, 0, cv.width, cv.height);
  await setState(first, { prefetch: scene === 'office' ? ['sign', 'deal', 'fail'] : scene === 'dress' ? ['fired', 'dejected'] : ['scarf'] });
  raf = requestAnimationFrame(paint);
  return {
    canvas: cv, setState,
    setMood: (m) => setState(m).catch(() => {}),
    /** office: 'deal' → signature then handshake; 'fail' → head shake and walk-out. */
    outcome: (r) => (r === 'deal' ? setState('sign', { loops: 2, then: () => setState('deal') }) : setState('fail', { fadeOut: true })),
    stop() { running = false; if (raf) cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener('visibilitychange', onVis); cache.clear(); },
  };
}

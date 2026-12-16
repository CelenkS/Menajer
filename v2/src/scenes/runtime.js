// Menajer — cinematic scenes runtime (dressing room, negotiation office, new-signing reveal).
// Loaded as an ES module by src/scenes/scenes.js (sets globalThis.MScenes). Assets: assets/scenes/.
// Usage:
//   const ctl = await MScenes.playScene(el, 'dressing', { clubColors: ['#8E1B3A', '#FFFFFF'], mood: 'focused', phase: 'pre', playerNames: ['ARDA', ...] });
//   ctl.setMood('fired');                    // dressing: focused | fired | dejected | celebrate (crossfades)
//   const o = await MScenes.playScene(el, 'office', { clubColors, state: 'talk' });
//   o.outcome('deal')  /  o.outcome('fail')  // sign -> handshake loop   /   head shake + walk-out, then fade
//   await MScenes.playScene(el, 'signing', { clubColors, state: 'shirt', playerNames: ['EMRE KAYA'], number: 10 });
//   MScenes.moodFor({ phase: 'half', talk: 'good'|'ok'|'bad', gf: 1, ga: 0 })  -> mood name
//   const p = await MScenes.playScene(el, 'press', { clubColors, crestSvg, crestBitmap, state: 'talk' });   // crestBitmap: render/crestbmp.js  p.setState('tense' | 'calm' | 'talk')
//   ctl.stop()
// Assets (assets/): scenes.json + webp plates (hi 1280x720, lo 640x360) + character atlases (hi = 0.75, lo = 0.5 of the
// 1280 basis; base frame + changed 32px tiles per frame, rebuilt on the fly into two small canvases per layer). Character grids are rendered with kits in
// neutral white; club colour is applied by multiplying a tinted coverage mask (kA = primary, kB = secondary) over the frame,
// so any club works with one download. Everything else (skin, suits, set) is baked.
(function (root) {
  'use strict';
  const BASE = new URL('../../assets/scenes/', import.meta.url).href;
  const S = { meta: null, base: BASE, imgs: new Map() };
  const FPS = {
    'dress.focused': { fps: 8, mode: 'loop' }, 'dress.fired': { fps: 10, mode: 'loop' }, 'dress.dejected': { fps: 6, mode: 'loop' },
    'dress.celebrate': { fps: 10, mode: 'loop' }, 'office.talk': { fps: 8, mode: 'loop' }, 'office.sign': { fps: 8, mode: 'loop' },
    'office.deal': { fps: 8, mode: 'tail', from: 6 }, 'office.fail': { fps: 7, mode: 'once' }, 'reveal.shirt': { fps: 6, mode: 'pingpong' },
    'reveal.scarf': { fps: 7, mode: 'pingpong' },
    // round 3 dressing room (dress3): 10-frame loops
    'dress3.focused': { fps: 5, mode: 'loop' }, 'dress3.dejected': { fps: 4, mode: 'loop' }, 'dress3.fired': { fps: 8, mode: 'loop' },
    'dress3.celebrate': { fps: 7, mode: 'loop' },
    'office3.talk': { fps: 7, mode: 'loop' }, 'office3.sign': { fps: 8, mode: 'loop' }, 'office3.deal': { fps: 8, mode: 'tail', from: 6 },
    'office3.fail': { fps: 7, mode: 'once' },
    'press3.talk': { fps: 7, mode: 'loop' }, 'press3.tense': { fps: 5, mode: 'loop' }, 'press3.calm': { fps: 5, mode: 'loop' }
  };
  // per-state colour grade (multiply; optional warm screen) + vignette, eased when the state changes
  const GRADE = {
    'dress3.dejected': [[168, 176, 190], 0], 'dress3.focused': [[232, 232, 232], 0],
    'dress3.fired': [[246, 243, 238], 0.04], 'dress3.celebrate': [[255, 252, 246], 0.08]
  };
  const PLATE_INK = '#C7CDCC';
  const FONT_D = '"Sofia Sans Extra Condensed","Sofia Sans Condensed",sans-serif';
  const INK = '#ECE8E1', AMBER = '#38D3B7';

  const loadImg = src => { if (S.imgs.has(src)) return S.imgs.get(src);
    const p = new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('scene asset ' + src)); i.src = src; });
    S.imgs.set(src, p); return p; };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  async function meta() { if (!S.meta) S.meta = await (await fetch(S.base + 'scenes.json')).json(); return S.meta; }

  // tinted mask: alpha-coverage image (top half kA, bottom half kB) -> one canvas with both colours, ready to 'multiply'
  function tintedMask(mimg, colA, colB) {
    const w = mimg.width, h = mimg.height / 2, c = mk(w, h), g = c.getContext('2d'), t = mk(w, h), tg = t.getContext('2d');
    [[0, colA], [h, colB]].forEach(([y, col]) => {
      tg.globalCompositeOperation = 'copy'; tg.drawImage(mimg, 0, y, w, h, 0, 0, w, h);
      tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, w, h);
      g.drawImage(t, 0, 0);
    });
    return c;
  }
  // opaque background + tinted mask -> composed canvas (multiply is exact over an opaque backdrop)
  function compose(img, mimg, colA, colB) {
    const c = mk(img.width, img.height), g = c.getContext('2d');
    g.drawImage(img, 0, 0); g.globalCompositeOperation = 'multiply'; g.drawImage(tintedMask(mimg, colA, colB), 0, 0);
    g.globalCompositeOperation = 'source-over';
    return c;
  }

  function moodFor(o) {
    o = o || {}; const d = (o.gf || 0) - (o.ga || 0), talk = o.talk || 'ok';
    if (o.phase === 'full') return d > 0 ? 'celebrate' : d < 0 ? 'dejected' : (talk === 'good' ? 'focused' : 'dejected');
    if (talk === 'good') return d < 0 ? 'fired' : (d > 0 && o.phase === 'half' ? 'fired' : 'focused');
    if (talk === 'bad') return 'dejected';
    return d < -1 ? 'dejected' : 'focused';
  }

  // affine text into a projected quad (p0 top-left, p1 top-right, p2 bottom-left), in 1280x720 basis
  function quadText(g, q, text, k, font, color, align) {
    const [p0, p1, p2] = q; const ux = (p1[0] - p0[0]), uy = (p1[1] - p0[1]), vx = (p2[0] - p0[0]), vy = (p2[1] - p0[1]);
    const W = Math.hypot(ux, uy), H = Math.hypot(vx, vy); if (W < 2 || H < 2) return;
    g.save(); g.setTransform(k * ux / W, k * uy / W, k * vx / H, k * vy / H, k * p0[0], k * p0[1]);
    let fs = H * 0.82; g.font = `700 ${fs}px ${font}`; let tw = g.measureText(text).width;
    if (tw > W * 0.92) { fs *= W * 0.92 / tw; g.font = `700 ${fs}px ${font}`; tw = g.measureText(text).width; }
    g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(text, W / 2, H / 2 + fs * 0.04);
    g.restore();
  }

  // soft oval vignette (multiply), drawn once per canvas size
  function vignette(w, h) {
    const c = mk(w, h), x = c.getContext('2d');
    const gr = x.createRadialGradient(w * 0.5, h * 0.46, h * 0.28, w * 0.5, h * 0.5, w * 0.68);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#ededed'); gr.addColorStop(1, '#8c9194');
    x.fillStyle = gr; x.fillRect(0, 0, w, h); return c;
  }
  // club crest on the wall plaque: the game's crest SVG when given, else a shield in the club colours; lit from above
  function shieldSvg(a, b) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256"><path d="M50 4 90 16v34c0 24-18 38-40 46C28 88 10 74 10 50V16Z" fill="${a}" stroke="${b}" stroke-width="5"/>` +
      `<path d="M10 46 50 70 90 46v14L50 84 10 60Z" fill="${b}" opacity=".9"/><circle cx="50" cy="34" r="12" fill="none" stroke="${b}" stroke-width="5"/></svg>`;
  }
  async function drawCrest(gc, q, k, svg, colA, colB, bmp) {
    // the club crest's monogram is SVG <text>: through an <img> it cannot use the page fonts, so let
    // render/crestbmp.js draw the lettering on a canvas (page fonts + outline); plain <img> only as a fallback
    let img = null;
    if (svg && bmp) { try { img = await bmp(svg, 256); } catch (e) { img = null; } }
    if (!img) {
      try { img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg || shieldSvg(colA, colB))); }
      catch (e) { img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(shieldSvg(colA, colB))); }
    }
    const [p0, p1, p2] = q; const W = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * k, H = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) * k;
    const S2 = 2, c = mk(Math.ceil(W * S2), Math.ceil(H * S2)), x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-atop';   // light falls from the spot above: bright top, darker base
    const lg = x.createLinearGradient(0, 0, 0, c.height); lg.addColorStop(0, 'rgba(255,236,210,0.12)'); lg.addColorStop(0.5, 'rgba(0,0,0,0.0)'); lg.addColorStop(1, 'rgba(0,0,0,0.30)');
    x.fillStyle = lg; x.fillRect(0, 0, c.width, c.height);
    gc.save();
    const ux = (p1[0] - p0[0]) / (W / k), uy = (p1[1] - p0[1]) / (W / k), vx = (p2[0] - p0[0]) / (H / k), vy = (p2[1] - p0[1]) / (H / k);
    gc.setTransform(ux / S2, uy / S2, vx / S2, vy / S2, p0[0] * k, p0[1] * k);   // ux.. are unit vectors; c is W*S2 px (W already in k)
    gc.shadowColor = 'rgba(0,0,0,0.55)'; gc.shadowBlur = 6 * k; gc.shadowOffsetY = 5 * k;
    gc.globalAlpha = 0.96; gc.drawImage(c, 0, 0); gc.restore();
  }

  async function playScene(container, sceneName, opts) {
    opts = opts || {}; const M = await meta();
    const cc = opts.clubColors || ['#8E1B3A', '#FFFFFF']; const colA = cc[0], colB = cc[1] || '#FFFFFF';
    const names = opts.playerNames || [];
    const reduce = (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) || document.documentElement.dataset.motion === 'off';
    { // a scene whose art has not shipped yet (e.g. press) fails cleanly, before the container is touched
      const sc = sceneName === 'dressing' ? (M.bgs.dress3 ? 'dress3' : 'dress_pre') : sceneName === 'signing' ? 'reveal' : sceneName === 'press' ? 'press3' : (M.bgs.office3 ? 'office3' : 'office');
      if (!M.bgs[sc]) { const e = new Error(`scene unavailable: ${sceneName}`); e.code = 'SCENE_MISSING'; throw e; } }
    const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;aspect-ratio:16/9;display:block;background:#0E0F11';
    container.innerHTML = ''; container.appendChild(canvas);
    const dpr = Math.min(2.5, root.devicePixelRatio || 1);
    const cw = Math.round((container.clientWidth || 640) * dpr); const tag = opts.res || (cw > 760 ? 'hi' : 'lo');
    const SC = tag === 'hi' ? 1 : 0.5;                        // plate px per 1280-basis px
    canvas.width = Math.min(cw, 1280); canvas.height = Math.round(canvas.width * 9 / 16);
    const g = canvas.getContext('2d'); const K = canvas.width / 1280;  // basis -> canvas
    const scene = sceneName === 'dressing' ? (M.bgs.dress3 ? 'dress3' : 'dress') : sceneName === 'signing' ? 'reveal'
      : sceneName === 'press' ? 'press3' : (M.bgs.office3 ? 'office3' : 'office');
    const bgKey = scene === 'dress' ? (opts.phase === 'pre' ? 'dress_pre' : 'dress_post') : scene;
    const X = (M.extra && M.extra[scene]) || {};
    const f = s => S.base + s.replace('%s', tag);

    // names are drawn with the UI's condensed face: give webfonts a short chance to arrive first
    if (document.fonts && document.fonts.load) await Promise.race([Promise.all(['700 40px "Sofia Sans Extra Condensed"', '800 40px "Sofia Sans Extra Condensed"'].map(x => document.fonts.load(x))).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
    // background (tinted once)
    const B = M.bgs[bgKey];
    // a scene whose assets are not in this build: fail cleanly (callers .catch() and show their static fallback)
    if (!B) { container.innerHTML = ''; throw new Error('scene not available: ' + sceneName); } const [bi, bm] = await Promise.all([loadImg(f(B.img)), loadImg(f(B.mask))]);
    const bg = compose(bi, bm, colA, colB);
    if (scene === 'dress' && M.plates) {   // locker name plates
      const bgc = bg.getContext('2d');
      M.plates.forEach((q, i) => { const n = names[i]; if (n) quadText(bgc, q, String(n).toLocaleUpperCase('tr-TR'), SC, FONT_D, '#1A1B1E'); });
    }
    if (X.plates) {   // dark glass name plates (round 3): light lettering
      const bgc = bg.getContext('2d');
      X.plates.forEach((q, i) => { const n = names[i]; if (n) quadText(bgc, q, String(n).toLocaleUpperCase('tr-TR'), SC, FONT_D, PLATE_INK); });
    }
    if (X.crest) await drawCrest(bg.getContext('2d'), X.crest, SC, opts.crestSvg, colA, colB, opts.crestBitmap);
    const vig = (scene === 'dress3' || X.vignette) ? vignette(canvas.width, canvas.height) : null;
    let flash = 0, nextFlash = performance.now() + 1500;   // press: camera flashes (screen-add pulse, now and then)
    let gradeFrom = null, gradeTo = null, grade0 = 0;

    const cache = new Map();
    async function getState(st) {
      const key = scene + '.' + st; if (cache.has(key)) return cache.get(key);
      const E = M.states[key]; if (!E) throw new Error('no state ' + key);
      const RS = E.res[tag];
      const p = Promise.all([loadImg(f(E.img)), loadImg(f(E.mask))]).then(([im, mm]) => ({ E, RS, key, T: FPS[key] || { fps: 8, mode: 'loop' }, atlas: im, tint: tintedMask(mm, colA, colB),
        fc: mk(RS.w, RS.h), tc: mk(RS.w, RS.h), built: -1 }));
      cache.set(key, p); return p;
    }
    const L = { cur: null, prev: null, t0: 0, fade0: 0, hold: false, alpha: 1, onEnd: null, queue: [] };
    function frameIndex(Lr, now) {
      const T = Lr.T, n = Lr.E.n; let k = Math.max(0, Math.floor((now - Lr.t0) / 1000 * T.fps));
      if (reduce) return T.mode === 'once' || T.mode === 'tail' ? n - 1 : 0;
      if (T.mode === 'loop') return k % n;
      if (T.mode === 'pingpong') { const p = 2 * n - 2; k %= p; return k < n ? k : p - k; }
      if (T.mode === 'tail') return k < n ? k : T.from + (k - n) % (n - T.from);
      return Math.min(k, n - 1);   // once
    }
    // rebuild frame i of a layer into its two small canvases: base frame + changed tiles (colour, tinted mask)
    function build(Lr, i) {
      if (Lr.built === i) return; Lr.built = i; const RS = Lr.RS;
      for (const [c, src] of [[Lr.fc, Lr.atlas], [Lr.tc, Lr.tint]]) {
        const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, RS.w, RS.h); x.drawImage(src, 0, 0, RS.w, RS.h, 0, 0, RS.w, RS.h);
        for (const [sx, sy, dx, dy, w, h] of RS.frames[i]) { x.clearRect(dx, dy, w, h); x.drawImage(src, sx, sy, w, h, dx, dy, w, h); }
      }
    }
    function drawLayer(Lr, now, a) {
      const E = Lr.E; const i = frameIndex(Lr, now); Lr.lastI = i; build(Lr, i);
      const [x, y, w, h] = E.rect;
      // frame over the plate, then the club-colour mask multiplied over the (now opaque) result
      g.globalAlpha = a; g.drawImage(Lr.fc, x * K, y * K, w * K, h * K);
      g.globalCompositeOperation = 'multiply'; g.drawImage(Lr.tc, x * K, y * K, w * K, h * K);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      if (E.quads && E.quads[i] && E.quads[i].name && a > 0.01) {   // reveal: name + number on the held shirt
        g.globalAlpha = a; const nm = (names[0] || '').toLocaleUpperCase('tr-TR');
        if (nm) quadText(g, E.quads[i].name, nm, K, FONT_D, colB);
        if (opts.number != null) quadText(g, E.quads[i].num, String(opts.number), K, FONT_D, colB);
        g.globalAlpha = 1;
      }
      return i;
    }
    let last = -1, raf = 0, running = true, visible = true;
    function curGrade(now) {
      if (!gradeTo) return null; if (!gradeFrom) return gradeTo;
      const t = Math.min(1, (now - grade0) / 700), e = t * t * (3 - 2 * t);
      return [gradeFrom[0].map((v, k) => v + (gradeTo[0][k] - v) * e), gradeFrom[1] + (gradeTo[1] - gradeFrom[1]) * e];
    }
    function applyGrade(now) {
      const gr = curGrade(now); if (!gr && !vig) return;
      if (gr) {
        g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${gr[0].map(Math.round).join(',')})`; g.fillRect(0, 0, canvas.width, canvas.height);
        if (gr[1] > 0.001) { g.globalCompositeOperation = 'screen'; g.fillStyle = `rgba(255,190,130,${gr[1].toFixed(3)})`; g.fillRect(0, 0, canvas.width, canvas.height); }
      }
      if (vig) { g.globalCompositeOperation = 'multiply'; g.drawImage(vig, 0, 0); }
      g.globalCompositeOperation = 'source-over';
    }
    function caption() {
      if (scene !== 'reveal' || opts.caption === false) return;
      const nm = (names[0] || '').toLocaleUpperCase('tr-TR'); const x = 64 * K, y = 612 * K;   // below the plate's amber light strip
      g.fillStyle = AMBER; g.fillRect(x, y - 44 * K, 56 * K, 3 * K);
      g.fillStyle = 'rgba(236,232,225,.72)'; g.font = `700 ${15 * K}px ${FONT_D}`; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      g.fillText((opts.kicker || 'YENİ TRANSFER').split('').join(String.fromCharCode(8202)), x, y - 16 * K);
      g.fillStyle = INK; g.font = `800 ${64 * K}px ${FONT_D}`; g.fillText(nm, x, y + 44 * K);
      if (opts.subline) { g.fillStyle = 'rgba(236,232,225,.72)'; g.font = `600 ${18 * K}px ${FONT_D}`; g.fillText(opts.subline, x, y + 76 * K); }
    }
    function paint(now) {
      raf = 0; if (!running) return;
      if (visible && L.cur) {
        if (scene === 'press3' && now > nextFlash) { flash = Math.round(now); nextFlash = now + 1800 + Math.random() * 4200; if (Math.random() < 0.3) nextFlash = now + 260; }
        const fading = (L.prev && now - L.fade0 < 300) || (gradeFrom && now - grade0 < 700) || (flash && now - flash < 160); const sig = frameIndex(L.cur, now) + (L.prev ? ':' + frameIndex(L.prev, now) : '') + (fading ? now : '') + (L.out ? now : '');
        if (sig !== last) {
          last = sig; g.globalCompositeOperation = 'source-over'; g.drawImage(bg, 0, 0, canvas.width, canvas.height);
          const fa = fading ? (now - L.fade0) / 300 : 1;
          if (L.prev && fading) drawLayer(L.prev, now, 1 - fa); else L.prev = null;
          let ca = fa;
          if (L.out) ca *= Math.max(0, 1 - (now - L.out) / 700);
          const i = drawLayer(L.cur, now, ca);
          applyGrade(now);
          if (scene === 'press3' && !reduce && flash && now - flash < 140) {
            const k = 1 - (now - flash) / 140, fx = canvas.width * (flash % 2 ? 0.86 : 0.12);
            const fg = g.createRadialGradient(fx, canvas.height * 0.95, 0, fx, canvas.height * 0.95, canvas.width * 0.9);
            fg.addColorStop(0, `rgba(255,255,255,${0.55 * k})`); fg.addColorStop(1, 'rgba(235,240,255,0)');
            g.globalCompositeOperation = 'screen'; g.fillStyle = fg; g.fillRect(0, 0, canvas.width, canvas.height); g.globalCompositeOperation = 'source-over';
          }
          caption();
          if (L.cur.T.mode === 'once' && i === L.cur.E.n - 1 && !L.out && L.fadeOutAtEnd) { L.out = now + 900; }
          if (L.onEnd && L.cur.T.mode !== 'once' && L.cur.T.mode !== 'tail' && (now - L.cur.t0) / 1000 * L.cur.T.fps >= L.cur.E.n * (L.loops || 1)) { const fn = L.onEnd; L.onEnd = null; fn(); }
        }
      }
      raf = requestAnimationFrame(paint);
    }
    async function setState(st, o) {
      o = o || {}; const Lr = Object.assign({}, await getState(st)); Lr.t0 = performance.now();
      if (L.cur) { L.prev = L.cur; L.fade0 = performance.now(); }
      const gk = GRADE[scene + '.' + st];
      if (gk) { gradeFrom = gradeTo ? curGrade(performance.now()) : null; gradeTo = gk; grade0 = performance.now(); }
      L.cur = Lr; L.out = 0; L.fadeOutAtEnd = !!o.fadeOut; L.onEnd = o.then || null; L.loops = o.loops || 1; last = -1;
      // warm the next likely state in the background
      (o.prefetch || []).forEach(s => getState(s).catch(() => {}));
    }
    const io = 'IntersectionObserver' in root ? new IntersectionObserver(es => { visible = es[0].isIntersecting; }) : null; if (io) io.observe(canvas);
    const onVis = () => { visible = !document.hidden; }; document.addEventListener('visibilitychange', onVis);

    let first = opts.state || opts.mood || (scene === 'dress' || scene === 'dress3' ? 'focused' : scene === 'reveal' ? 'shirt' : 'talk');
    if (scene === 'press3' && !M.states['press3.' + first]) first = 'talk';
    if ((scene === 'dress' || scene === 'dress3') && opts.phase && !opts.mood && opts.talk) first = moodFor(opts);
    g.drawImage(bg, 0, 0, canvas.width, canvas.height);
    await setState(first, { prefetch: scene === 'office' || scene === 'office3' ? ['sign', 'deal', 'fail'] : scene === 'press3' ? ['tense', 'calm'] : scene === 'reveal' ? ['scarf'] : scene === 'dress3' ? ['focused', 'fired', 'dejected', 'celebrate'].filter(s => s !== first) : [] });
    raf = requestAnimationFrame(paint);
    return {
      canvas, setState, setMood: m => setState(m),
      outcome(r) {   // office: 'deal' -> sign (2 loops) then handshake; 'fail' -> head shake, walk-out, fade
        if (r === 'deal') return setState('sign', { loops: 2, then: () => setState('deal') });
        return setState('fail', { fadeOut: true });
      },
      stop() { running = false; if (raf) cancelAnimationFrame(raf); if (io) io.disconnect(); document.removeEventListener('visibilitychange', onVis); cache.clear(); }
    };
  }
  /** True when the art for a scene is in scenes.json (press ships later). */
  async function hasScene(sceneName) {
    const M = await meta(); const k = sceneName === 'dressing' ? 'dress_pre' : sceneName === 'signing' ? 'reveal' : sceneName === 'press' ? 'press3' : 'office';
    return !!(M.bgs[k] || (sceneName === 'dressing' && M.bgs.dress3) || (sceneName === 'office' && M.bgs.office3));
  }
  root.MScenes = { playScene, moodFor, hasScene, _S: S };
})(typeof window !== 'undefined' ? window : globalThis);

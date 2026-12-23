/**
 * Match view switch: one object with the render/pitch.js interface that draws either the 2D canvas view or the 3D
 * view (render3d/pitch3d.js, loaded on demand so 2D users never download three.js). Without WebGL, or if the 3D
 * module fails to load or loses its context, it falls back to 2D silently.
 *
 *   const pr = createMatchView(canvas, opts, { create2d: createPitch, kind: '3d', onCanvas: (c) => ro.observe(c) });
 *   pr.render(view, dt); pr.setKind('2d'); pr.kind  // '2d' | '3d' (what is actually drawing)
 *
 * A canvas keeps the first context type it was given, so every switch puts a fresh canvas in place of the old one
 * (same class and label); onCanvas(newCanvas) lets the screen re-observe its size. Main thread only.
 * @module render3d/view
 */

/** Is WebGL available here? (a throwaway canvas; never touches the match canvas) */
export function webglOk() {
  try { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return false; const l = g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return true; }
  catch (e) { return false; }
}

/**
 * @param {HTMLCanvasElement} canvas @param {any} opts options for both views (render/pitch.js createPitch options)
 * @param {{create2d:(c:HTMLCanvasElement, o:any)=>any, kind?:string, onCanvas?:(c:HTMLCanvasElement)=>void, onKind?:(k:string)=>void, load3d?:()=>Promise<any>}} s
 */
export function createMatchView(canvas, opts, s) {
  let cv = canvas, cur = null, kind = '2d', want = s.kind === '3d' ? '3d' : '2d', gen = 0, destroyed = false;
  let view = opts.view || 'tv', zoom = opts.zoom != null ? opts.zoom : 1, tifo = null, players = null;
  const load3d = s.load3d || (() => import('./pitch3d.js'));
  let readyRes; const ready = new Promise((r) => { readyRes = r; });
  const fresh = () => { const n = /** @type {HTMLCanvasElement} */ (cv.cloneNode(false)); cv.replaceWith(n); cv = n; try { s.onCanvas && s.onCanvas(n); } catch (e) { /* screen not ready */ } return n; };
  // the close 'near', 'high' and behind-the-goal 'end' cameras exist in 3D only: the 2D view shows the broadcast camera meanwhile (the choice is kept)
  const D3 = ['near', 'high', 'end']; const viewFor = (k) => (k === '2d' && D3.includes(view) ? 'tv' : view);
  function use(p, k) {
    cur = p; kind = k; p.setView(viewFor(k)); p.setZoom(zoom);
    if (tifo && p.setTifo) try { p.setTifo(...tifo); } catch (e) { /* cosmetic */ }
    Promise.resolve(p.ready).then(() => { readyRes(); if (players && cur === p && p.warm) p.warm(players); }, () => readyRes());
    try { s.onKind && s.onKind(k); } catch (e) { /* ui */ }
  }
  function start2d(swap) { if (cur) { try { cur.destroy(); } catch (e) { /* gone */ } } use(s.create2d(swap ? fresh() : cv, Object.assign({}, opts, { view: D3.includes(view) ? 'tv' : view, zoom })), '2d'); }
  function start3d(first) {
    const g = ++gen;
    if (!webglOk()) { if (first) start2d(false); return; }
    load3d().then((M) => {
      if (destroyed || g !== gen) return;
      const old = cur; const c = old || !first ? fresh() : cv; let p;
      try { p = M.createPitch3d(c, Object.assign({}, opts, { view, zoom })); } catch (e) { console.warn('[3D görünüm] açılamadı, 2D sürüyor:', e && e.message); if (old) { try { old.destroy(); } catch (e2) { /* */ } } start2d(true); return; }
      if (old) { try { old.destroy(); } catch (e) { /* */ } }
      c.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); if (cur === p && !destroyed) { console.warn('[3D görünüm] WebGL bağlamı kayboldu, 2D'); start2d(true); } }, { once: true });
      use(p, '3d');
    }, (e) => { console.warn('[3D görünüm] modül yüklenemedi, 2D sürüyor:', e && e.message); if (!destroyed && g === gen && !cur) start2d(false); });
  }
  // the first frame: 2D at once, or 3D once its module is in (renders nothing meanwhile; the screen shows its loading card)
  if (want === '3d' && webglOk()) start3d(true); else start2d(false);
  const call = (f, ...a) => (cur && cur[f] ? cur[f](...a) : undefined);
  return {
    ready,
    get kind() { return kind; }, get canvas() { return cv; }, get diag() { return cur ? cur.diag : { sprites: 'loading', tries: 0, errors: [] }; },
    /** Switch the drawing ('2d' | '3d'); 3D needs WebGL (silently stays 2D otherwise). */
    setKind(k) { want = k === '3d' ? '3d' : '2d'; if (want === kind && cur) return; if (want === '3d') start3d(false); else { gen++; start2d(true); } },
    warm(p) { players = p; return ready.then(() => call('warm', p)); },
    render(v, dt) { if (cur) cur.render(v, dt); },
    resize() { call('resize'); },
    setView(m) { view = m; call('setView', viewFor(kind)); }, setZoom(z) { zoom = z; call('setZoom', z); },
    get view() { return cur && !(kind === '2d' && D3.includes(view)) ? cur.view : view; }, get zoom() { return cur ? cur.zoom : zoom; }, get cam() { return cur && cur.cam; },
    shake(a) { call('shake', a); },
    crowd() { return cur && cur.crowd ? cur.crowd() : null; }, crowdNear() { return cur && cur.crowdNear ? cur.crowdNear() : null; },
    analysis() { return cur && cur.analysis ? cur.analysis() : null; },
    setTifo(...a) { tifo = a; call('setTifo', ...a); }, dropTifo(t) { call('dropTifo', t); },
    react(k, e) { call('react', k, e); }, burst(...a) { call('burst', ...a); },
    /** test hook: the 3D view's scene/camera/drawn ball (null in 2D) */
    debug3d() { return cur && cur.debug3d ? cur.debug3d() : null; },
    stats() { const r = call('stats'); return r ? Object.assign({ kind }, r) : { kind }; },
    destroy() { destroyed = true; gen++; call('destroy'); },
  };
}

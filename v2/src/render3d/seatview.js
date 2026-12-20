/**
 * "Koltuğundan izle": a 3D preview of a club's stadium (the same builder the match view uses, render3d/stadium.js) with
 * a slow orbit over the bowl and a few seat viewpoints the camera flies between. Empty pitch, a crowd filled by the
 * expected attendance, floodlights at night. Loaded on demand (three.js only when opened). Main thread only.
 *
 *   const sv = createSeatView(canvas, { colors, seats, roof, pitch, name, city, fill, night, lite });
 *   sv.views            // [{id, name}]
 *   sv.go('main')       // fly to a viewpoint ('orbit' circles the bowl; go(id, true) jumps); sv.tour(true) cycles them
 *   sv.resize(); sv.destroy();
 * @module render3d/seatview
 */
import * as THREE from '../../vendor/three/three.module.js';
import { buildStadium } from './stadium.js';
import { boardPanels } from '../render/pitch.js';
import { FONT } from '../render/palette.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{colors?:string[], seats?:number, roof?:string, pitch?:string, kind?:string, name?:string, city?:string, country?:any, clubId?:any, style?:any, fill?:number, night?:boolean, lite?:boolean, onView?:(id:string)=>void}} o
 */
export function createSeatView(canvas, o = {}) {
  const night = o.night !== false, lite = !!o.lite;
  const colors = (o.colors && o.colors.length ? o.colors : ['#C8102E', '#FFFFFF']).slice();
  const kits = [{ main: colors[0], sec: colors[1] || '#FFFFFF' }, { main: '#E9ECEB', sec: '#1C2226' }];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = night ? 1.1 : 1.0;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? 0x0a1422 : 0x9cc0e0);
  scene.fog = new THREE.Fog(night ? 0x162232 : 0xb4cde4, 220, 760);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 1600);
  scene.add(new THREE.HemisphereLight(night ? 0xa9bedf : 0xcfe3ff, night ? 0x24402a : 0x3d4a36, night ? 1.15 : 1.1));
  const key = new THREE.DirectionalLight(night ? 0xfff3e2 : 0xfff1dc, night ? 2.3 : 3.0); key.position.set(52.5 - 42, 120, 34 + 66); key.target.position.set(52.5, 0, 34); scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(night ? 0xd8e4ff : 0xbfd6ff, night ? 1.0 : 0.5); fill.position.set(160, 70, -60); scene.add(fill);
  if (night) { const f2 = new THREE.DirectionalLight(0xfff0dd, 0.7); f2.position.set(-60, 60, -80); scene.add(f2); }
  const st = buildStadium(THREE, { night, lite, kits, crowd: { fill: o.fill ?? 0.85, awayFill: 0.4, name: o.name }, panels: boardPanels(o.city || '', o.name || '', kits[0]), font: FONT,
    seed: 11, seats: o.seats, colors, roof: o.roof, pitch: o.pitch, kind: o.kind, name: o.name, city: o.city, country: o.country, clubId: o.clubId, style: o.style });
  scene.add(st.group);
  if (st.env) { scene.fog.color.setHex(st.env.fog); scene.fog.near = st.env.near * 1.3; scene.fog.far = st.env.far * 1.4; }

  const views = st.views; const C = new THREE.Vector3(52.5, 0, 34);
  const cam = { id: 'orbit', ang: -2.2, from: null, t: 1, dur: 2.8, pos: new THREE.Vector3(), look: new THREE.Vector3(), p0: new THREE.Vector3(), l0: new THREE.Vector3(), tour: false, tourT: 0 };
  const orbitAt = (v, a, out) => out.set(C.x + Math.cos(a) * v.r, v.h, C.z + Math.sin(a) * v.r * 0.82);
  function target(v, outP, outL, time) {
    if (v.orbit) { orbitAt(v, cam.ang, outP); outL.set(C.x, 0, C.z); return; }
    outP.set(v.pos[0], v.pos[1], v.pos[2]); outL.set(v.look[0] + Math.sin(time * 0.21) * 6, v.look[1], v.look[2] + Math.sin(time * 0.17) * 3);   // a slow look-around from the seat
  }
  /** Fly to a viewpoint. */
  function go(id, instant) {
    const v = views.find((x) => x.id === id); if (!v) return;
    cam.p0.copy(cam.pos); cam.l0.copy(cam.look); cam.id = id; cam.t = instant ? 1 : 0;
    try { o.onView && o.onView(id); } catch (e) { /* ui */ }
  }
  let W = 800, H = 450, raf = 0, last = 0, time = 0, destroyed = false;
  function resize() {
    const r = canvas.getBoundingClientRect(); W = Math.max(200, Math.round(r.width || 800)); H = Math.max(140, Math.round(r.height || 450));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.25 : 2, Math.sqrt((lite ? 1.6e6 : 4e6) / (W * H))));
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.fov = W / H < 0.9 ? 64 : 50; camera.updateProjectionMatrix();
  }
  const tp = new THREE.Vector3(), tl = new THREE.Vector3();
  function frame(now) {
    if (destroyed) return; raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now; time += dt;
    cam.ang += dt * 0.05;
    if (cam.tour) { cam.tourT += dt; if (cam.tourT > 9 && cam.t >= 1) { cam.tourT = 0; const i = views.findIndex((x) => x.id === cam.id); go(views[(i + 1) % views.length].id); } }
    const v = views.find((x) => x.id === cam.id) || views[0]; target(v, tp, tl, time);
    if (cam.t < 1) {   // fly: ease along a raised arc so the camera clears the roof edge between seats
      cam.t = Math.min(1, cam.t + dt / cam.dur); const k = ease(cam.t);
      cam.pos.lerpVectors(cam.p0, tp, k); cam.pos.y += Math.sin(Math.PI * k) * Math.max(0, 30 - Math.abs(tp.y - cam.p0.y) * 0.3); cam.look.lerpVectors(cam.l0, tl, k);
    } else { cam.pos.copy(tp); cam.look.copy(tl); }
    camera.position.copy(cam.pos); camera.lookAt(cam.look);
    st.setEye(cam.pos.x, cam.pos.y - 1.1, cam.pos.z, 5.5);   // no giant heads right in front of the lens
    st.update(time, dt, null);
    renderer.render(scene, camera); n++;
  }
  let n = 0;
  resize(); target(views[0], cam.pos, cam.look, 0);
  raf = requestAnimationFrame(frame);
  return {
    views: views.map((v) => ({ id: v.id, name: v.name })), plan: st.plan, spots: views, style: st.style,
    go, get view() { return cam.id; }, get frames() { return n; },
    /** cycle the viewpoints every few seconds */
    tour(on) { cam.tour = !!on; cam.tourT = 0; },
    /** a little cheer from the crowd (button feedback) */
    cheer() { st.react('goal', 0); },
    stats() { const I = renderer.info.render; return { calls: I.calls, tris: I.triangles, ...st.stats }; },
    resize,
    destroy() { if (destroyed) return; destroyed = true; cancelAnimationFrame(raf); st.dispose(); renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { /* gone */ } },
  };
}

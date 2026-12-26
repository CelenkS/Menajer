/**
 * Real 3D match view (three.js r187, vendored under vendor/three/, MIT). Same interface as render/pitch.js, so the
 * match screen can swap 2D ↔ 3D with one setting (render3d/view.js does the swap and the WebGL fallback):
 *
 *   const pr = createPitch3d(canvas, { kits, night, lite, city, crowd, view, zoom });   // throws without WebGL
 *   await pr.ready
 *   pr.render(view, dtWall)  // view = { s: tape sample, t, track, info(pid), focus?, cine?, cere?, names, emphasis, replay, jumped, zoomBoost }
 *   pr.setView('tv'|'top'|'endR'|'endL'); pr.setZoom(0..2); pr.resize(); pr.destroy()
 *
 * Players are procedural skinned figures (render3d/body.js) animated by render3d/pose.js from the same clip track the
 * 2D view uses (render/anim.js), so contact frames land on engine event times. Quality adapts to frame time
 * (device-pixel ratio capped at 2, stepped down while frames run long). Main thread only; not re-entrant.
 * @module render3d/pitch3d
 */
import * as THREE from '../../vendor/three/three.module.js';
import { createCam3d, follow3d, cineShot, crowdZoom, sightLift, MODES3D } from './cam3d.js';
import { newPose, locomotion, clipPose, blendPose, cycleLen, DRIB_K, dribbleOffset, goalPose, coachPose, COACH_G, CH, KICKS, createFootLock } from './pose.js';
import { createFigure, applyPose, figureLight } from './body.js';
import { loadAthlete, createAthlete, SHADOW_LAYER } from './athlete.js';
import { gfxTier } from './quality.js';
import { buildStadium, rng } from './stadium.js';
import { curlFlight, curlAt } from './curl.js';
import { createDribble, stepDribble, tapeAhead, skillBall } from './dribble.js';
import { boardPanels } from '../render/pitch.js';
import { sunShade, setSunShade, sunShadeJs, shadeIris } from './sunshade.js';
import { actionFocus } from '../render/focus.js';
const FOC = { x: 52.5, y: 34, vx: 0, vy: 0 };
import { createCarrierLabel } from '../render/carrier.js';
import { styleTagEl, fillTagEl, tagParts, declutter, tagFontReady, tagCrowdK, tagLift } from '../render/nametag.js';
import { AR, offsideLine, arFor } from '../render/officials.js';
import { INK, FONT, fontsReady } from '../render/palette.js';
import { lookFor } from '../render/sprites.js';
import { refereeKit } from '../render/kits.js';
import { walkFarAt, walkOrder, ceremonyShotFar, walkoutAt, walkoutShot, offiWalkAt, coachWalkAt, CERE_DUR } from '../render/ceremony.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const shortest = (a, b) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
/** Drawn-position smoothing (see posePlayer): spring stiffness (1/s) and the most the drawn figure may trail the tape (m). */
const SM_W = 11, SM_CAP = 0.45;
/**
 * One player's drawn position follows the tape (x, y, velocity vx, vy): critically damped, velocity fed forward, so
 * a steady run is not delayed and only changes of velocity are eased. Writes v.sx, v.sy, v.svx, v.svy.
 */
export function smoothFollow(v, x, y, vx, vy, dt) {
  if (dt > 0.25) { v.sx = x; v.sy = y; v.svx = vx; v.svy = vy; return; }
  let rem = dt; let n = 0;
  while (rem > 1e-6 && n++ < 16) { const h = Math.min(rem, 1 / 60); rem -= h;
    const ax = SM_W * SM_W * (x - v.sx) + 2 * SM_W * (vx - v.svx), ay = SM_W * SM_W * (y - v.sy) + 2 * SM_W * (vy - v.svy);
    v.svx += ax * h; v.svy += ay * h; v.sx += v.svx * h; v.sy += v.svy * h; }
  const ex = v.sx - x, ey = v.sy - y, e = Math.hypot(ex, ey); if (e > SM_CAP) { v.sx = x + ex / e * SM_CAP; v.sy = y + ey / e * SM_CAP; }
}
/** Angular spring step toward an angle da away (stiffness W 1/s, |rate| capped). Keeps v.angV. Returns the turn. */
export function turnStep(v, da, W, rate, dt) {
  let rem = Math.min(dt, 0.25), d = da, tot = 0, n = 0; v.angV = v.angV || 0;
  while (rem > 1e-6 && n++ < 16) { const h = Math.min(rem, 1 / 60); rem -= h;
    v.angV += (W * W * d - 2 * W * v.angV) * h; if (v.angV > rate) v.angV = rate; else if (v.angV < -rate) v.angV = -rate;
    let s = v.angV * h; if (Math.abs(s) > Math.abs(d) && Math.sign(s) === Math.sign(d)) { s = d; v.angV *= 0.5; }
    d -= s; tot += s; }
  return tot;
}

/** Device-pixel caps per quality level (0 best). */
const QL = [2, 1.7, 1.4, 1.15, 1, 0.8];
/**
 * Retry a load: attempt i (0, 1, 2, 3) after 0, .5, 1.5 and 3.5 s; a retried module import gets its own URL (?r=i), as a
 * browser keeps a failed module fetch in its module map. @param {(i:number)=>Promise<any>} f @param {()=>boolean} [gone]
 * @returns {Promise<any>} the first success, or the last error
 * @example loadRetry((i) => import(i ? `./post.js?r=${i}` : './post.js'))
 */
export function loadRetry(f, gone = () => false, n = 4) {
  return new Promise((res, rej) => { const go = (i) => { Promise.resolve().then(() => f(i)).then(res, (e) => {
    if (i + 1 >= n || gone()) rej(e); else setTimeout(() => go(i + 1), 500 * ((1 << (i + 1)) - 1)); }); }; go(0); });
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{kits:any[], teams?:any[], crowd?:any, night?:boolean, lite?:boolean, view?:string, zoom?:number, city?:string}} o
 */
export function createPitch3d(canvas, o) {
  const TIER = gfxTier(o); const lite = TIER.name === 'low';
  // a rainy match (o.wet 0..1, from the match conditions): wet turf, a little mist, spray at the feet; no streaks over the picture
  const WET = clamp(+o.wet || 0, 0, 1);
  let ATH = null, post = null;   // post: render3d/post.js finish (loaded on demand)
    // the human body mesh (render3d/athlete.js), swapped in once loaded; the procedural figures stand in meanwhile
  const night = o.night !== false; const kits = o.kits; const REFKIT = refereeKit(kits);
  const usePost = TIER.post.bloom || TIER.post.grade || TIER.post.smaa;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !usePost, powerPreference: 'high-performance', alpha: false, stencil: false });
  renderer.info.autoReset = false; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = night ? 1.05 : 1.1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;   // r187: PCF with shadow.radius is the soft path
  const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? 0x0d1a2a : 0x9cc0e0);
  scene.fog = new THREE.Fog(night ? 0x141c26 : 0xb4cde4, 160, 520);
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 1200);
  const cam = createCam3d(o.view || 'tv', o.zoom != null ? o.zoom : 1);
  const diag = { sprites: 'ok', tries: 1, errors: /** @type {string[]} */ ([]), webgl: renderer.capabilities.isWebGL2 ? 2 : 1 };

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(night ? 0x9fb4d6 : 0xcfe3ff, night ? 0x1d2b22 : 0x3d4a36, night ? 0.9 : 1.1); scene.add(hemi);
  const key = new THREE.DirectionalLight(night ? 0xfff3e2 : 0xffc58c, night ? 2.4 : 4.2); key.castShadow = true;
  const SM = TIER.shadow; key.shadow.mapSize.set(SM, SM); const SB = 40; Object.assign(key.shadow.camera, { left: -SB, right: SB, top: SB, bottom: -SB, near: 20, far: 260 });
  key.shadow.camera.layers.enable(SHADOW_LAYER);   // the players' coarse shadow casters (athlete.js shadowProxy)
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = night ? 2.5 : 1.6; key.shadow.intensity = night ? 0.85 : 0.95;
  scene.add(key); scene.add(key.target);
  const KEYDIR = night ? new THREE.Vector3(-0.42, 0.85, 0.6).normalize() : new THREE.Vector3(-0.45, 0.5, -0.66).normalize();   // day: a warm late-afternoon sun (~34° up) behind the far stand, low enough to throw its shadow (render3d/sunshade.js)
  const fill = new THREE.DirectionalLight(night ? 0xd8e4ff : 0xbfd6ff, night ? 0.9 : 0.5); fill.position.set(140, 60, -60); scene.add(fill);
  if (night) { const f2 = new THREE.DirectionalLight(0xfff0dd, 0.55); f2.position.set(-40, 50, -80); scene.add(f2); }
  // image-based light: a small procedural sky (day) or a dark bowl with floodlight banks (night), prefiltered once, so
  // PBR materials get soft ambient and real reflections (boots, ball, wet-looking turf sheen) instead of flat fill
  const envRT = (() => {
    const es = new THREE.Scene(); const sg = new THREE.SphereGeometry(50, 32, 16); const col = []; const P = sg.attributes.position;
    const top = new THREE.Color(night ? 0x0b1422 : 0x6f9fd8), hor = new THREE.Color(night ? 0x2a3442 : 0xdfe9f2), gnd = new THREE.Color(night ? 0x0f1a10 : 0x3d5a34), c = new THREE.Color();
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) / 50; if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6)); else c.copy(hor).lerp(gnd, Math.min(1, -y * 4)); col.push(c.r, c.g, c.b); }
    sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const sky = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })); es.add(sky);
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(night ? 0xfff2dc : 0xfff6e8).multiplyScalar(night ? 14 : 30) });
    const pg = new THREE.PlaneGeometry(1, 1);
    if (night) for (const [x, z] of [[-30, -24], [30, -24], [-30, 24], [30, 24], [0, -32], [0, 32]]) { const b = new THREE.Mesh(pg, lamp); b.scale.set(9, 2.4, 1); b.position.set(x, 22, z); b.lookAt(0, 0, 0); es.add(b); }
    else { const sun = new THREE.Mesh(pg, lamp); sun.scale.set(5, 5, 1); sun.position.copy(KEYDIR).multiplyScalar(45); sun.lookAt(0, 0, 0); es.add(sun); }
    const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromScene(es, 0.02); pm.dispose(); sg.dispose(); pg.dispose(); sky.material.dispose(); lamp.dispose(); return rt;
  })();
  scene.environment = envRT.texture; scene.environmentIntensity = night ? 0.3 : 0.4; hemi.intensity *= night ? 0.32 : 0.32;   // night: the dark bowl gives little ambient, the floodlights carry the scene
  // day: sun against sky fill about 2 : 1 on the turf (was 1.5 : 1), so the players' shadows and the stands' shade line read
  // as on a sunny broadcast; the sun is a little stronger and the exposure a little up so sunlit grass keeps its brightness
  // figures: a soft fresnel rim (floodlight / sky tint) lifts them off the grass; a little height occlusion grounds them
  figureLight(THREE, night ? { color: 0xd8e6ff, rim: 1.35, ao: 0.36, rimS: [3.8, 0.45, 1.9], bounce: [0xb8d0a0, 0.1] } : { color: 0xfff4e0, rim: 0.42, ao: 0.34, rimS: [2.4, 0, 0.8], bounce: [0xb4d088, 0.17] });   // night: a strong cool backlight from the floodlights

  // ---------- stadium ----------
  // the ground: capacity (tiers), the club's colours (seats) and its design choices (club.design.stadium {roof, pitch}),
  // whichever the screen passes (o.seats / o.stadium / o.colors, or the same keys on o.crowd); defaults by size otherwise
  const C0 = o.crowd || {}; const SD = o.stadium || C0.stadium || {};
  const stOpts = () => ({ night, lite, floodlit: true, sunDir: [KEYDIR.x, KEYDIR.y, KEYDIR.z], kits, crowd: o.crowd, crowdK: TIER.crowdK, crowdImp: true, panels: boardPanels(o.city, C0.name, kits[0]), font: FONT, seed: 11,
    seats: o.seats || C0.seats || (o.big ? 42000 : 24000), colors: o.colors || C0.colors || [C0.hc || kits[0].main, C0.hc2 || kits[0].sec],
    roof: SD.roof, pitch: SD.pitch, kind: SD.kind, name: C0.name, awayName: (o.teams && o.teams[1] && (o.teams[1].short || o.teams[1].name)) || '', city: o.city, country: o.country || C0.country || '', clubId: o.clubId ?? C0.clubId, style: o.style || C0.style, wet: WET });
  // the national weather sets the air: fog colour/range and exposure (render3d/stadium.js stadiumStyleFor); rain (WET) a light mist
  let EXPO = night ? 1.05 : 1.1;
  const applyEnv = (E) => { if (!E) return; scene.fog.color.setHex(E.fog); scene.fog.near = E.near * (1 - 0.4 * WET); scene.fog.far = E.far * (1 - 0.22 * WET); scene.background.setHex(E.fog); EXPO = night ? E.exposure * 0.86 : 1.1; renderer.toneMappingExposure = EXPO; };
  const SHADE = sunShade(THREE); const IRISP = [[0, 0, 0.4], [-14, 0, 0.15], [14, 0, 0.15], [0, -9, 0.15], [0, 9, 0.15]]; let iris = 1;
  let stadium = buildStadium(THREE, stOpts()); applyEnv(stadium.env); cam.shell = stadium.shell; setSunShade(SHADE, KEYDIR, stadium.shell, !night);
  scene.add(stadium.group);
  fontsReady().then(() => { if (destroyed) return; /* boards were drawn with the fallback font: rebuild once with the page font */
    const nx = buildStadium(THREE, stOpts());
    stadium.dispose(); stadium = nx; cam.shell = nx.shell; setSunShade(SHADE, KEYDIR, nx.shell, !night); scene.add(stadium.group); }, () => {});

  // ---------- ball ----------
  const ballTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#F4F5F2'; g.fillRect(0, 0, 256, 128);
    const r = rng(5); g.fillStyle = '#1E2A36'; for (let i = 0; i < 14; i++) { const x = (i % 7) * 37 + (i > 6 ? 18 : 0), y = i > 6 ? 88 : 38; g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + r(); g.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 9); } g.fill(); }
    g.fillStyle = '#C9353A'; g.fillRect(0, 60, 256, 6); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const ballM = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 16), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.45 }));
  ballM.castShadow = true; scene.add(ballM);
  const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const blobM = new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const ballBlob = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), blobM); ballBlob.rotation.x = -Math.PI / 2; scene.add(ballBlob);
  // the ball's own contact shadow: a tight dark core right under it (reads at broadcast distance), fading as it rises
  const ballCt = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.9)'); gr.addColorStop(0.4, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const ctM = new THREE.MeshBasicMaterial({ map: ballCt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 });
  const ballCtM = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), ctM); ballCtM.rotation.x = -Math.PI / 2; scene.add(ballCtM);
  // a faint trail behind a fast ball (camera-facing ribbon over the last ~0.15 s, one draw; hidden below 13 m/s)
  const TRN = 16, TRT = 0.15; const trP = new Float32Array(TRN * 6), trA = new Float32Array(TRN * 2); const trH = [];   // history: [x, y(up), z, dt]
  const trG = new THREE.BufferGeometry(); trG.setAttribute('position', new THREE.BufferAttribute(trP, 3).setUsage(THREE.DynamicDrawUsage)); trG.setAttribute('a', new THREE.BufferAttribute(trA, 1).setUsage(THREE.DynamicDrawUsage));
  { const ix = []; for (let i = 0; i < TRN - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trG.setIndex(ix); trG.setDrawRange(0, 0); }
  const trM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uO: { value: 0 }, uC: { value: new THREE.Color(night ? 0xdfe6f0 : 0xfffbf0) } },
    vertexShader: 'attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; uniform float uO; varying float vA; void main(){ gl_FragColor = vec4(uC, vA * uO); }' });
  const trail = new THREE.Mesh(trG, trM); trail.frustumCulled = false; trail.renderOrder = 2; scene.add(trail);
  const tv0 = new THREE.Vector3(), tv1 = new THREE.Vector3(), tvS = new THREE.Vector3(), tvC = new THREE.Vector3();
  let trSp = 0;
  function updateTrail(dt, r, show) {
    if (!show) { trH.length = 0; trG.setDrawRange(0, 0); trSp = 0; return; }
    const h = trH.length ? trH[0] : null; const p = [ball.x, ball.z + r, ball.y, dt];
    if (h && dt > 0) { const sp = Math.hypot(p[0] - h[0], p[1] - h[1], p[2] - h[2]) / dt; trSp += (sp - trSp) * Math.min(1, dt * 14); }
    trH.unshift(p); if (trH.length > TRN) trH.length = TRN;
    const k = clamp((trSp - 13) / 9, 0, 1); trM.uniforms.uO.value = 0.42 * k;
    if (k <= 0 || trH.length < 2) { trG.setDrawRange(0, 0); return; }
    // walk back in time up to TRT seconds; the last segment is cut to length
    let t = 0, n = 0; const pts = []; pts.push(trH[0]);
    for (let i = 1; i < trH.length && t < TRT; i++) { const seg = trH[i - 1][3]; if (t + seg > TRT) { const f = (TRT - t) / Math.max(1e-6, seg); const a = trH[i - 1], b = trH[i]; pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]); t = TRT; break; } t += seg; pts.push(trH[i]); }
    n = pts.length; if (n < 2) { trG.setDrawRange(0, 0); return; }
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; tv0.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]); tvC.set(camera.position.x - pts[i][0], camera.position.y - pts[i][1], camera.position.z - pts[i][2]);
      tvS.crossVectors(tv0, tvC); const l = tvS.length() || 1; const u = i / (n - 1); const w = r * 0.85 * (1 - u * 0.8); tvS.multiplyScalar(w / l);
      tv1.set(pts[i][0], pts[i][1], pts[i][2]); trP.set([tv1.x + tvS.x, tv1.y + tvS.y, tv1.z + tvS.z, tv1.x - tvS.x, tv1.y - tvS.y, tv1.z - tvS.z], i * 6);
      const al = (1 - u) * (1 - u) * (i === 0 ? 0.6 : 1); trA[i * 2] = al; trA[i * 2 + 1] = al;
    }
    trG.attributes.position.needsUpdate = true; trG.attributes.a.needsUpdate = true; trG.setDrawRange(0, (n - 1) * 6);
  }
  // contact shadows under every figure (soft, one instanced draw): grounds the players even where the key light's shadow is faint
  const footM = new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  const feet = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), footM, 40); feet.count = 0; feet.frustumCulled = false; scene.add(feet);
  const fM = new THREE.Matrix4(), fQ = new THREE.Quaternion(), fS = new THREE.Vector3(), fP = new THREE.Vector3(), fUp = new THREE.Vector3(0, 1, 0);
  let feetN = 0;
  // ambient-occlusion contact under each boot: a tight dark spot that shrinks as the foot lifts (two per player, one draw)
  // (its own falloff: a near-black core over the inner 40 %, gone by 70 % out, so it stays tight under the boot
  // instead of adding to the soft halo of the figure's blob)
  const soleTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.4, 'rgba(0,0,0,.85)'); gr.addColorStop(0.7, 'rgba(0,0,0,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const soleM = new THREE.MeshBasicMaterial({ map: soleTex, transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3.5 });
  const soles = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), soleM, 80); soles.count = 0; soles.frustumCulled = false; soles.visible = !lite; scene.add(soles);
  let solesN = 0; const sV = new THREE.Vector3();
  function soleShadows(fig, ang, k) { if (lite || !fig.bonePos) return; fig.root.updateMatrixWorld(true);
    for (const b of ['footL', 'footR']) { if (solesN >= 80) return; fig.bonePos(b, sV); const h = Math.max(0, sV.y - 0.06 * k); if (h > 0.3) continue;
      const sz = (0.4 - h * 1.0) * k; if (sz <= 0.05 * k) continue; fP.set(sV.x + Math.cos(ang) * 0.05 * k, 0.011, sV.z + Math.sin(ang) * 0.05 * k); fQ.setFromAxisAngle(fUp, -ang); fS.set(sz * 1.3, 1, sz * 0.8); fM.compose(fP, fQ, fS); soles.setMatrixAt(solesN++, fM); } }
  // night: the four floodlight banks each throw a faint long shadow away from their corner (the star of shadows under
  // every player in a floodlit match); the key light's real shadow is only one of them. One instanced draw.
  const streak = (() => { const c = document.createElement('canvas'); c.width = 32; c.height = 128; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.1, 'rgba(0,0,0,.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 128);
    g.globalCompositeOperation = 'destination-in'; const gx = g.createLinearGradient(0, 0, 32, 0); gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.5, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gx; g.fillRect(0, 0, 32, 128);
    return new THREE.CanvasTexture(c); })();
  const floodM = new THREE.MeshBasicMaterial({ map: streak, transparent: true, opacity: 0.46, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const FLOODN = night && !lite ? 4 : 0;
  const flood = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), floodM, Math.max(1, 40 * FLOODN)); flood.count = 0; flood.frustumCulled = false; flood.visible = FLOODN > 0; scene.add(flood);
  const LAMPS = [[-14, -22], [119, -22], [-14, 90], [119, 90]];
  let floodN = 0;
  function footShadow(x, y, ang, lying, k) { if (feetN >= 40) return; fP.set(x, 0.01, y); fQ.setFromAxisAngle(fUp, -ang); fS.set(lying ? 2.0 * k : 0.95 * k, 1, lying ? 0.8 * k : 0.75 * k); fM.compose(fP, fQ, fS); feet.setMatrixAt(feetN++, fM);
    if (!FLOODN || lying) return;
    for (const [lx, ly] of LAMPS) { const dx = x - lx, dy = y - ly, d = Math.hypot(dx, dy); fP.set(x, 0.008, y); fQ.setFromAxisAngle(fUp, Math.atan2(dx, dy)); fS.set(0.6 * k, 1, (2.2 + 46 / d) * k); fM.compose(fP, fQ, fS); flood.setMatrixAt(floodN++, fM); } }
  // carrier ring under the player on the ball
  const ringM = new THREE.MeshBasicMaterial({ color: 0x38D3B7, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 40), ringM); ring.rotation.x = -Math.PI / 2; ring.visible = false; scene.add(ring);
  const ball = { x: 52.5, y: 34, z: 0, init: false, hold: 0, q: new THREE.Quaternion(), ax: new THREE.Vector3(), dq: new THREE.Quaternion(), air: false, spin: new THREE.Vector3(), rate: 0, kicker: null };

  // ---------- players ----------
  /** @type {Map<any, any>} */ const vis = new Map(); const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
  function figFor(id, info) {
    let v = vis.get(id);
    if (v && (v.side !== info.side || v.gk !== !!info.gk)) { v.fig.dispose(); vis.delete(id); v = null; }
    if (v) return v;
    const look = info.look || lookFor({ id });
    const fo = { kit: info.kit || kits[info.side] || kits[0], gk: !!info.gk, num: info.num, name: info.name, look, shadow: true, shadowProxy: true, hi: !lite, lod: TIER.lod };
    const fig = ATH ? createAthlete(THREE, ATH, fo) : createFigure(THREE, fo);
    scene.add(fig.root);
    v = { id, fig, side: info.side, gk: !!info.gk, P: newPose(), Pc: newPose(), Po: newPose(), Pf: newPose(), fade: 0, key: '', ph: Math.random() * TAU, odo: null, qx0: 0, qy0: 0, ang: 0, sp: 0, roll: 0, seen: 0, seed: (Number(id) * 2654435761 >>> 0) % 997, px: 0, py: 0, angInit: false, back: false, acc: 0, sp0: 0, dir: 0, lastClip: '', fadeD: 0.14 };
    vis.set(id, v); return v;
  }
  const FADE = 0.12, FADE_OUT = 0.22;   // cross-fade into an action (contact frames stay on time) / back to running
  /**
   * Cross-fade length between two animation keys (seconds): into a strike or a save it is short enough that the contact
   * frame is fully the clip's (a share of the clip's own lead-in), out of an action it is long and eased, so a follow-through
   * or a keeper back on his feet melts into the run instead of snapping.
   */
  function fadeFor(from, to, clip) {
    if ((from === 'loco' && to === 'gkr') || (from === 'gkr' && to === 'loco')) return 0.3;
    if (to === 'loco' || to === 'gkr' || to === 'hold') return /^c:(gkup|getup|gkdC|gk_smother|slide)/.test(from) ? 0.42 : /^c:(shot|header|longpass|gkkick|cross|volley)/.test(from) ? 0.36 : 0.3;
    if (clip && clip.lead != null) return clamp(clip.lead * 0.55, 0.08, 0.2);
    return 0.16;
  }
  const smoother = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10));
  const qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
  /** Remember the bone rotations and hip position drawn last frame (start of a cross-fade). */
  function snapBones(v) {
    const bs = v.fig.bones; if (!bs) return; if (!v.qs || v.qs.length !== bs.length * 4) v.qs = new Float32Array(bs.length * 4);
    for (let i = 0; i < bs.length; i++) bs[i].quaternion.toArray(v.qs, i * 4);
    const h = bs[0].position; v.hp0 = v.hp0 || [0, 0, 0]; v.hp0[0] = h.x; v.hp0[1] = h.y; v.hp0[2] = h.z; v.hpB = bs[0];
  }
  /** Bones from the remembered rotations toward the pose just applied (spherical blend by x). */
  function slerpBones(v, x) {
    const bs = v.fig.bones; if (!bs || !v.qs) return;
    for (let i = 0; i < bs.length; i++) { qA.fromArray(v.qs, i * 4); qB.copy(bs[i].quaternion); bs[i].quaternion.slerpQuaternions(qA, qB, x); }
    const h = v.hpB && v.hpB.position; if (h) h.set(v.hp0[0] + (h.x - v.hp0[0]) * x, v.hp0[1] + (h.y - v.hp0[1]) * x, v.hp0[2] + (h.z - v.hp0[2]) * x);
  }
  // the carried ball (render3d/dribble.js): one carrier at a time, touches on the run cycle's foot contacts
  const DRS = createDribble(); const AHD = [0, 0, 0]; const DI = { pid: 0, px: 0, py: 0, ang: 0, sp: 0, ph: 0, vx: 0, vy: 0, ex: 0, ey: 0, foot: 'R', press: 99, ks: 1, t: 0, ahead: null, take: null, bx: 0, by: 0, reset: false };
  const TK = { t: 0, side: 1 };
  const GO = { w: 0, style: 0, seed: 0, t: 0, sp: 0 }, LO = { t: 0, dribble: false, foot: 'R', gk: false, dir: 0, acc: 0 }, CO = { side: undefined, t: 0, seed: 0, dv: undefined, foot: 'R', hz: null }, NO = {};   // reused option bags (no per-frame garbage)
  const loOpts = (t, dir, acc, dribble, foot, gk, scale = 1) => { LO.t = t; LO.dir = dir; LO.acc = acc; LO.dribble = dribble; LO.foot = foot; LO.gk = gk; LO.scale = scale; LO.lock = null; return LO; };
  /**
   * Pose one player from his sample + clip; returns the state (position, facing) used for the ball and labels.
   * @param {any} q sampled player {id, side, x, y, vx, vy, odo} @param {any} v visual state @param {any} view @param {number} dt @param {any} info
   */
  function posePlayer(q, v, view, dt, info, frame) {
    const t = view.t; const jumped = view.jumped || !v.angInit;
    // goal: team-mates run into the pile in the staged positions themselves (render/adapter.js stageCelebration, at a
    // human sprint), so the drawn position is the tape's.
    // drawn path: the tape position followed by a critically damped spring with the tape velocity fed forward
    // (no lag at a steady run, but the engine's abrupt starts, stops and cuts are eased over ~0.1 s; at most
    // SM_CAP m behind). Rendering only: the engine and the tape are untouched.
    if (jumped || v.sx == null || Math.hypot(q.x - v.sx, q.y - v.sy) > 3) { v.sx = q.x; v.sy = q.y; v.svx = q.vx || 0; v.svy = q.vy || 0; }
    else smoothFollow(v, q.x, q.y, q.vx || 0, q.vy || 0, dt);
    const qvx = v.svx, qvy = v.svy;
    const qx = v.sx, qy = v.sy;
    const sp = Math.hypot(qvx, qvy); v.sp += (sp - v.sp) * Math.min(1, dt * 8);
    if (jumped) { v.ang = Math.atan2(q.vy || 0, (q.vx || 0) || (q.side ? -1 : 1)); v.angInit = true; v.odo = q.odo; v.qx0 = qx; v.qy0 = qy; v.fade = 0; }
    // facing: towards the run when moving, the ball when standing; a slow move away from the ball is a back-pedal
    const bx = view.ball.x - qx, by = view.ball.y - qy;
    const clip = view.track ? view.track.query(q.id, t) : null; const useClip = clip && (!clip.soft || sp < 2.4);
    // goal staging (frame.goal): 1 the scorer on his run, 2 a team-mate reaching him (a hug), 3 the side that conceded
    const G = frame.goal; let role = 0, gw = 0, hx = 0, hy = 0, hd = 0;
    if (G) {
      if (q.side === G.side) {
        if (q.id === G.scorer) { if (info.gk) { /* a keeper's goal: no run */ }
          else if (!useClip) { role = 1; gw = ss01((G.u - 0.3) / 0.6) * (1 - ss01((G.u - 9) / 1.5)); }
          else if (clip.soft && G.md < 2.2) { role = 2; hx = G.mx - q.x; hy = G.my - q.y; hd = G.md; gw = ss01((2.2 - G.md) / 0.8) * ss01((G.u - 2.4) / 0.6) * (1 - ss01((G.u - 9) / 1.5)); } }   // the first team-mate in: he holds him too
        else if (!info.gk && G.sx != null) { hx = G.sx - qx; hy = G.sy - qy; hd = Math.hypot(hx, hy); gw = clamp((4.4 - hd) / 1.6, 0, 1) * ss01((G.u - 1.4) / 0.8) * (1 - ss01((G.u - 9) / 1.5)); if (gw > 0.01) role = 2; }
      } else if (!(useClip && !clip.soft)) { role = 3; gw = ss01((G.u - 0.6) / 0.8) * (1 - ss01((G.u - 9.5) / 1.5)) * (sp > 4.5 ? 0.35 : 1); }
    }
    let fx, fy; let back = false;
    // the engine's body heading (tape, engine v2): the view shows it instead of guessing from the velocity; staged
    // players (goal pile-up, shoot-out line, walk-outs) and old tapes have none and keep the guess below
    const eng = q.face != null && q.face === q.face;
    if (useClip && clip.face && (clip.face[0] || clip.face[1])) { fx = clip.face[0]; fy = clip.face[1]; }
    else if (eng) { fx = Math.cos(q.face); fy = Math.sin(q.face); v.moving = sp > (v.moving ? 0.45 : 0.75); back = v.moving && fx * qvx + fy * qvy < -0.3 * sp; }
    else if (sp > (v.moving ? 0.45 : 0.75)) { fx = qvx; fy = qvy; v.moving = true;   // (hysteresis on every switch: no flicker between facings)
      const bd = Math.hypot(bx, by); const cosB = bd > 1 ? (qvx * bx + qvy * by) / (sp * bd) : 1; const wb = v.back;
      if (sp < (wb ? 3.6 : 3.2) && bd > 1 && cosB < (wb ? -0.35 : -0.55)) { fx = bx; fy = by; back = true; }
      else if (sp < (wb ? 3.4 : 3.0) && bd > 2 && bd < 24 && Math.abs(cosB) < (wb ? 0.72 : 0.6) && frame.defSide === q.side) { fx = bx; fy = by; back = true; } }   // jockeying defender: side-shuffle, eyes on the ball
    else { v.moving = false; fx = bx; fy = by; if (Math.hypot(fx, fy) < 0.3) { fx = Math.cos(v.ang); fy = Math.sin(v.ang); } }
    if (role === 2 && gw > 0.3 && hd > 0.2) { fx = hx; fy = hy; }   // turn to the scorer
    // turning: an angular spring (eases into and out of every turn) under a turn-rate cap that falls with speed
    // (the engine heading is already rate-limited and interpolated: only a light spring that takes the corners off the
    // 10 Hz frames; the guess keeps the 7191d7b spring)
    const ta = Math.atan2(fy, fx); const engT = eng && !useClip && !(role === 2 && gw > 0.3); const rate = useClip ? 14 : engT ? 12 : sp > 4 ? 5.5 : 8; const da = shortest(v.ang, ta);
    const step = turnStep(v, da, useClip ? 18 : engT ? 22 : sp > 4 ? 9 : 12, rate, dt);
    v.ang += step; if (jumped) { v.ang = ta; v.angV = 0; }
    const turn = dt > 0 ? step / dt : 0; v.roll += (clamp(turn * v.sp * 0.05, -0.38, 0.38) - v.roll) * Math.min(1, dt * 7);   // banks into turns at speed
    // run cycle advanced by the odometer (ground distance), so feet do not slide
    // (the drawn path, not the tape's odometer: that runs at each tick's chord speed while the drawn position follows a
    // spline, and the difference slid the planted foot, most visibly at a walk)
    const dOdo = (v.odo == null ? 0 : Math.hypot(qx - v.qx0, qy - v.qy0)); v.odo = q.odo; v.qx0 = qx; v.qy0 = qy;
    if (sp > 0.25) { const ca = Math.cos(v.ang), sa = Math.sin(v.ang); v.dir += shortest(v.dir, Math.atan2((qvx * sa - qvy * ca) / sp, (qvx * ca + qvy * sa) / sp)) * (jumped ? 1 : Math.min(1, dt * 6)); }
    else v.dir *= Math.max(0, 1 - dt * 4);
    if (dt > 0) { v.acc += (clamp((v.sp - v.sp0) / dt, -9, 7) - v.acc) * Math.min(1, dt * 5); } v.sp0 = v.sp; if (jumped) v.acc = 0;
    const drib = view.owner === q.id && view.ball.z < 0.4 && !useClip; const fs = v.fig.scale * figK;   // drawn size (stride, see locomotion o.scale)
    if (Math.abs(dOdo) < 3) v.ph += Math.abs(dOdo) / (cycleLen(Math.max(0.3, v.sp), v.dir) * (drib ? DRIB_K : 1)) * TAU;
    // pose
    let k;
    const owner = view.owner === q.id; const P = v.P;
    if (useClip) {
      let anim = clip.anim, side = clip.side; if (!side && /^(gkd[MLHC]|gktip|gkblk|gkup)([LR])$/.test(anim)) { side = anim.slice(-1); anim = anim.slice(0, -1); }
      if (anim !== 'getup') v.lastClip = anim; else if (v.lastClip === 'slide') anim = 'getup_b';
      CO.side = side; CO.t = t; CO.seed = v.seed; CO.dv = clip.dv; CO.foot = clip.foot || 'R'; CO.hz = clip.hz != null ? clip.hz : null; const ok = clipPose(P, anim, clip.phase, CO); if (!ok) locomotion(P, v.ph, v.sp, loOpts(t + v.seed, v.dir, 0, false, 'R', false, fs));
      if (clip.lift) P[CH.y] += clip.lift; k = 'c:' + (clip.key || anim);
    } else if (view.holder === q.id && info.gk && sp < 2.4) { clipPose(P, 'gk_hold', 0.5, NO); k = 'hold'; }
    else if (!useClip && frame.throwTaker === q.id && sp < 0.8) { clipPose(P, 'throwin', 0.22, NO); k = 'thr'; fx = 0; fy = q.y < 34 ? 1 : -1; v.ang = Math.atan2(fy, fx); }
    else {
      // planted feet locked in world space (pose.js createFootLock): the stance foot holds its spot while the body turns
      const fl = v.fl || (v.fl = createFootLock()); if (jumped || v.key !== 'loco' && v.key !== 'gkr') fl.reset();
      const foot = v.seed % 5 === 0 ? 'L' : 'R';
      const lo = loOpts(t + v.seed, v.dir, v.acc, drib, foot, !!info.gk && Math.hypot(bx, by) < 26, fs); lo.lock = fl.pre(qx, qy, v.ang, fs);
      if (drib) {   // the ball at his feet: touches scheduled on his own foot contacts (render3d/dribble.js)
        DI.pid = q.id; DI.px = qx; DI.py = qy; DI.ang = v.ang; DI.sp = v.sp; DI.ph = v.ph; DI.vx = qvx; DI.vy = qvy; DI.foot = foot; DI.ks = fs; DI.t = t;
        DI.ex = view.ball.x + (qx - q.x); DI.ey = view.ball.y + (qy - q.y); DI.press = frame.press; DI.bx = ball.init ? ball.x : DI.ex; DI.by = ball.init ? ball.y : DI.ey;
        DI.reset = jumped || v.key !== 'loco' || DRS.rel != null || Math.abs(t - DRS.t) > 0.5;
        const tape = view.tape, pid = q.id; DI.ahead = tape ? (T) => tapeAhead(tape, pid, t + T, AHD) : null;
        const tk = view.track && view.track.takeOn ? view.track.takeOn(q.id, t) : null; DI.take = null;
        if (tk) { const dq = tk.vs != null ? byId.get(tk.vs) : null; TK.t = tk.t; TK.side = dq ? ((dq.x - qx) * Math.sin(v.ang) - (dq.y - qy) * Math.cos(v.ang) >= 0 ? 1 : -1) : (v.seed % 2 ? 1 : -1); TK.ok = tk.ok; DI.take = TK; }
        stepDribble(DRS, DI, dt); DRS.rel = null; lo.tch = DRS;
      }
      locomotion(P, v.ph, v.sp, lo); fl.post(qx, qy, v.ang, fs);
      P[CH.roll] += v.roll; k = 'loco';
      if (drib && DRS.feint > 0) { const f = DRS.feint * DRS.fSide; P[CH.side] += 0.2 * f; P[CH.roll] += 0.1 * f; P[CH.tw] += 0.16 * f; P[CH.lean] += 0.06 * DRS.feint; P[CH.hd] += 0.1 * DRS.feint; }   // the shoulder drop before a take-on
      if (drib && DRS.takeT >= 0 && TK.ok !== false && t > DRS.takeT && t < DRS.takeT + 0.6) P[CH.lean] += 0.1 * Math.sin(Math.PI * (t - DRS.takeT) / 0.6);   // and the burst away
      if (info.gk && v.sp < 0.6 && (view.gkAlert === q.side || Math.hypot(bx, by) < 22)) { clipPose(v.Pc, 'gk_ready', 0.5, NO); blendPose(P, P, v.Pc, 0.85); k = 'gkr'; }
    }
    // head follows the ball (within the neck's reach)
    if (!useClip || /^(pass|shot|shot_place|volley|cross|longpass|gk_ready|gkcatch)$/.test(clip.anim)) { const la = shortest(v.ang, Math.atan2(by, bx)); P[CH.hy] = clamp(-la, -1.1, 1.1) * 0.7; }
    if (role) { GO.w = gw; GO.style = G.style; GO.seed = v.seed; GO.t = t + v.seed; GO.sp = v.sp; goalPose(P, role, GO); }
    // cross-fade between different animations
    // (rotations blend as quaternions from the pose last drawn, so a fade that starts mid-fade carries on smoothly; the
    // channel blend is kept for the height and lying tests below)
    if (k !== v.key) { if (v.key && !jumped) { v.Pf.set(v.Po); v.fadeD = fadeFor(v.key, k, useClip ? clip : null); v.fade = v.fadeD; snapBones(v); } v.key = k; }
    if (v.fade > 0) { v.fade -= dt; const x = smoother(1 - Math.max(0, v.fade) / v.fadeD); blendPose(v.Po, v.Pf, P, x); applyPose(v.fig, P); slerpBones(v, x); }
    else { v.Po.set(P); applyPose(v.fig, v.Po); }
    // drawn position: keeper dives travel along the goal line (render/anim.js keeperAt)
    let px = qx, py = qy; const w = useClip && clip.at ? clip.w : 0;
    if (w > 0) { px += (clip.at[0] - qx) * w; py += (clip.at[1] - qy) * w; }
    if (role === 2 && hd > 0.8 && q.id !== G.scorer) { const pull = (hd - 0.8) * gw * 0.9; px += hx / hd * pull; py += hy / hd * pull; }   // close enough to hold him
    v.px = px; v.py = py; v.back = back;
    const R = v.fig.root; R.position.set(px, 0, py); R.scale.setScalar(v.fig.scale * figK); R.rotation.y = Math.atan2(Math.cos(v.ang), Math.sin(v.ang)); R.visible = true;
    if (v.fig.setLod) { const d = Math.hypot(camera.position.x - px, camera.position.y, camera.position.z - py) / Math.max(0.3, Math.tan(camera.fov * Math.PI / 360) / 0.27); v.fig.setLod(Math.max(TIER.lod, d > 70 ? 2 : d > 32 ? 1 : 0)); }   // detail by on-screen size
    v.seen = frame.n; v.owner = owner; v.clip = useClip ? clip : null;
    footShadow(px, py, v.ang, v.Po[CH.y] < 0.5, figK); if (v.Po[CH.y] >= 0.5) soleShadows(v.fig, v.ang, figK);
    return v;
  }

  // ---------- officials (two assistants + referee, cosmetic) ----------
  const offi = [];
  function official(i) {
    if (offi[i]) return offi[i];
    const look = lookFor({ id: 9001 + i * 7 }); const fo = { kit: REFKIT, gk: false, num: null, look, shadow: true, lod: TIER.lod }; const fig = ATH ? createAthlete(THREE, ATH, fo) : createFigure(THREE, fo); scene.add(fig.root);
    offi[i] = { fig, P: newPose(), x: i === 2 ? 45 : AR[i] ? (AR[i].half === 'R' ? 78 : 27) : 52.5, y: i === 2 ? 40 : AR[i].y, vx: 0, vy: 0, ph: 0, ang: 0 }; return offi[i];
  }
  function updateOfficials(view, dt, list) {
    const pl = list.map((v) => ({ x: v.px, side: v.side, gk: v.gk }));
    const fl = view.track && view.track.flagAt ? view.track.flagAt(view.t) : null;
    for (let i = 0; i < 3; i++) {
      const a = official(i); let tx, ty;
      const wk = view.cere ? offiWalkAt(i, WK.tc, WK.kind, stadium.tunnel || undefined) : null;   // walk-outs: out of the tunnel ahead of the teams
      if (wk) { a.x = wk.x; a.y = wk.y; a.vx = wk.vx; a.vy = wk.vy; }
      else {
        if (i < 2) { tx = offsideLine(pl, AR[i].half, ball.x); ty = AR[i].y; }
        else { tx = clamp(ball.x - 8 * Math.sign(ball.x - 52.5 || 1) * 0.6, 12, 93); ty = clamp(ball.y + (ball.y < 34 ? 11 : -11), 6, 62); }
        if (view.jumped) { a.x = tx; a.y = ty; a.vx = a.vy = 0; }
        const k = Math.min(1, dt * 3); a.vx += (clamp((tx - a.x) * 1.8, -7, 7) - a.vx) * k; a.vy += (clamp((ty - a.y) * 1.2, -6, 6) - a.vy) * k;
        a.x += a.vx * Math.min(0.1, dt); a.y += a.vy * Math.min(0.1, dt);
      }
      const sp = Math.hypot(a.vx, a.vy);
      const ca = Math.cos(a.ang), sa = Math.sin(a.ang); const adir = sp > 0.25 ? Math.atan2((a.vx * sa - a.vy * ca) / sp, (a.vx * ca + a.vy * sa) / sp) : 0;
      a.ph += sp * Math.min(0.1, dt) / cycleLen(Math.max(0.3, sp), adir) * TAU;
      const face = wk ? (sp > 0.3 ? Math.atan2(a.vy, a.vx) : WK.kind === 'cere' ? Math.PI / 2 : Math.atan2(34 - a.y, 52.5 - a.x))
        : i < 2 && sp < 1.2 ? Math.atan2(34 - a.y, 0) : sp > 0.8 && !(i < 2) ? Math.atan2(a.vy, a.vx) : i < 2 ? Math.atan2(0, a.vx) : Math.atan2(ball.y - a.y, ball.x - a.x);
      a.ang += shortest(a.ang, face) * Math.min(1, dt * 6); if (view.jumped) a.ang = face;
      locomotion(a.P, a.ph, sp, loOpts(view.t + i, adir, 0, false, 'R', false, a.fig.scale * figK));
      if (i < 2 && fl && arFor(fl.x) === i && fl.u < 3) { a.P[i ? CH.shR : CH.shL] = 2.9; a.P[i ? CH.elR : CH.elL] = 0.05; }
      applyPose(a.fig, a.P); a.fig.root.position.set(a.x, 0, a.y); a.fig.root.scale.setScalar(a.fig.scale * figK); footShadow(a.x, a.y, a.ang, false, figK); a.fig.root.rotation.y = Math.atan2(Math.cos(a.ang), Math.sin(a.ang));
      a.fig.root.visible = true;
    }
  }

  // ---------- head coaches: one on his feet in each technical area, in front of his dugout (stadium.js, x 42.5 / 62.5) ----------
  // The same body and rig as the players in a dark club tracksuit (athlete dress: long sleeves, trousers, the club's
  // colour as trim and a stripe down the leg); he paces a few metres with play, faces the ball and now and then
  // gestures (hands on hips, pointing, clapping, arms spread, hands behind the back); fists up when his side scores,
  // hands on the head when it concedes. Cosmetic, only with the athlete mesh.
  const COACH_X = [42.5, 62.5], COACH_Y = -1.4; const coaches = [];
  const lumOf = (hx) => { const cc = new THREE.Color(hx); return 0.2126 * cc.r + 0.7152 * cc.g + 0.0722 * cc.b; };
  function coachKit(k) {
    const kk = kits[k] || kits[0]; const jacket = k ? '#24282e' : '#1a2230';
    const trim = lumOf(kk.main) > 0.05 ? kk.main : (kk.sec || '#d8dcdf');
    return { main: jacket, sec: trim, trim, shorts: '#16191d', socks: '#16191d', sleeve: jacket, pattern: 'plain', collar: 'mandarin', cuff: 'band', badge: kk.badge, gk: jacket };
  }
  function coach(k) {
    if (coaches[k] || !ATH) return coaches[k] || null;
    const look = Object.assign({}, lookFor({ id: 7301 + k * 17 })); if (look.style === 'long' || look.style === 'locks' || look.style === 'afro') look.style = 'short';
    const fig = createAthlete(THREE, ATH, { kit: coachKit(k), gk: false, num: null, look, shadow: true, shadowProxy: true, lod: Math.max(1, TIER.lod), dress: true, boot: '#141619' });
    scene.add(fig.root); const r = rng(53 + k * 29);
    coaches[k] = { fig, P: newPose(), x: COACH_X[k] + (k ? 1.2 : -1.2), y: COACH_Y, vx: 0, vy: 0, tx: COACH_X[k], ty: COACH_Y, ph: 0, ang: Math.PI / 2, r, next: 1 + r() * 3, g: 0, gw: 0, gEnd: 0, gNext: 2 + r() * 4, t: 0 };
    return coaches[k];
  }
  const GEST = [COACH_G.hips, COACH_G.point, COACH_G.clap, COACH_G.spread, COACH_G.behind, COACH_G.fold, COACH_G.point, COACH_G.hips];
  function updateCoaches(view, dt, frame) {
    for (let k = 0; k < 2; k++) {
      const c = coach(k); if (!c) return; const R = c.fig.root;
      c.t += dt; const r = c.r; const G = frame.goal;
      if (view.cere) {   // walk-outs: out of the tunnel at a walk to the technical area (render/ceremony.js coachWalkAt)
        const w = coachWalkAt(k, WK.tc, WK.kind, stadium.tunnel || undefined); const sp = Math.hypot(w.vx, w.vy);
        const fb = sp > 0.2 ? Math.atan2(w.vy, w.vx) : Math.PI / 2; c.ang += shortest(c.ang, fb) * Math.min(1, dt * 4); if (view.jumped) c.ang = fb;
        c.ph += sp * Math.min(0.1, dt) / cycleLen(Math.max(0.3, sp), 0) * TAU; c.x = w.x; c.y = w.y; c.vx = w.vx; c.vy = w.vy; c.tx = w.x; c.ty = w.y; c.next = 0; c.gw = 0; c.g = 0;
        locomotion(c.P, c.ph, sp, loOpts(view.t + 3 + k, 0, 0, false, 'R', false, c.fig.scale * figK)); coachPose(c.P, 0, { w: 0, t: c.t });
        applyPose(c.fig, c.P); R.position.set(c.x, 0, c.y); R.scale.setScalar(c.fig.scale * figK); R.rotation.y = Math.atan2(Math.cos(c.ang), Math.sin(c.ang)); R.visible = true;
        if (c.fig.setLod) c.fig.setLod(Math.max(TIER.lod, 1)); footShadow(c.x, c.y, c.ang, false, figK); soleShadows(c.fig, c.ang, figK); continue;
      }
      // pacing: a new spot in the area every few seconds, drawn a little along the line with the ball
      if (view.jumped) { c.next = 0; }
      if (c.t > c.next) { c.next = c.t + 3 + r() * 6; c.tx = COACH_X[k] + clamp((ball.x - COACH_X[k]) * 0.1, -2.4, 2.4) + (r() - 0.5) * 2.4; c.ty = COACH_Y + (r() - 0.5) * 0.45; }
      if (view.jumped) { c.x = c.tx; c.y = c.ty; c.vx = c.vy = 0; }
      const ex = c.tx - c.x, ey = c.ty - c.y, ed = Math.hypot(ex, ey); const vT = ed > 0.25 ? Math.min(1.25, ed * 0.9) : 0;
      const kk = Math.min(1, dt * 3); c.vx += ((ed > 1e-3 ? ex / ed : 0) * vT - c.vx) * kk; c.vy += ((ed > 1e-3 ? ey / ed : 0) * vT - c.vy) * kk;
      c.x += c.vx * Math.min(0.1, dt); c.y += c.vy * Math.min(0.1, dt); const sp = Math.hypot(c.vx, c.vy);
      // facing: the ball when standing; walking, the body turns into the walk (a sideways walk read as crossed legs)
      // and the head keeps the eyes on play
      const face = Math.atan2(ball.y - c.y, ball.x - c.x); const wT = ss01((sp - 0.3) / 0.45);
      const fBody = wT > 0 ? face + shortest(face, Math.atan2(c.vy, c.vx)) * wT : face;
      c.ang += shortest(c.ang, fBody) * Math.min(1, dt * 3); if (view.jumped) c.ang = fBody;
      const ca = Math.cos(c.ang), sa = Math.sin(c.ang); const adir = sp > 0.2 ? Math.atan2((c.vx * sa - c.vy * ca) / sp, (c.vx * ca + c.vy * sa) / sp) : 0;
      c.ph += sp * Math.min(0.1, dt) / cycleLen(Math.max(0.3, sp), adir) * TAU;
      locomotion(c.P, c.ph, sp, loOpts(view.t + 3 + k, adir, 0, false, 'R', false, c.fig.scale * figK));
      // gesture: goal reactions override; otherwise one every few seconds, held 1.5-4 s, faded in and out
      let g = 0, gw = 0;
      if (G && G.u < 10) { g = G.side === k ? COACH_G.fists : COACH_G.head; gw = ss01((G.u - 0.4) / 0.6) * (1 - ss01((G.u - (G.side === k ? 6 : 4)) / 1.2)); }
      if (!gw) {
        if (c.t > c.gNext) { c.g = GEST[Math.floor(r() * GEST.length)]; c.gEnd = c.t + 1.5 + r() * 2.5; c.gNext = c.gEnd + 2 + r() * 6; }
        g = c.t < c.gEnd ? c.g : 0; gw = g ? 1 : 0;   // eased by the follow below (in ~0.4 s, out ~0.4 s)
        if (g === COACH_G.hips || g === COACH_G.behind || g === COACH_G.clap) gw *= 1 - ss01((sp - 0.3) / 0.5);
      }
      c.gw += (gw - c.gw) * Math.min(1, dt * 5); if (g) c.g = g;
      coachPose(c.P, c.g, { w: c.gw, t: c.t });
      { const la = shortest(c.ang, face); c.P[CH.hy] = clamp(-la, -1.1, 1.1) * 0.7; c.P[CH.tw] += clamp(-la, -1.2, 1.2) * 0.22; }
      applyPose(c.fig, c.P); R.position.set(c.x, 0, c.y); R.scale.setScalar(c.fig.scale * figK); R.rotation.y = Math.atan2(ca, sa); R.visible = true;
      if (c.fig.setLod) { const d = Math.hypot(camera.position.x - c.x, camera.position.y, camera.position.z - c.y) / Math.max(0.3, Math.tan(camera.fov * Math.PI / 360) / 0.27); c.fig.setLod(Math.max(TIER.lod, d > 70 ? 2 : d > 32 ? 1 : 0)); }
      footShadow(c.x, c.y, c.ang, false, figK); soleShadows(c.fig, c.ang, figK);
    }
  }

  // ---------- ball spin: rolls on the turf; in the air it spins about an axis set by the kick ----------
  // driven shot: topspin with a little sidespin; lofted pass / cross / goal kick: backspin with curl; header: a slow
  // wobble. The axis is fixed at launch (world frame) and the rate decays slowly, so a flighted ball no longer "rolls".
  function ballSpin(dx, dy, d, dt, view) {
    if (view.holder != null) { ball.air = false; return; }
    if (S0.ball && S0.ball.owner != null) ball.kicker = S0.ball.owner;
    const air = ball.z > 0.12;
    if (air && !ball.air && d > 1e-4) {   // launch: pick the spin from the kicker's clip
      const kv = ball.kicker != null ? vis.get(ball.kicker) : null; const an = kv && kv.clip ? kv.clip.anim : '';
      const hx = dx / d, hy = dy / d; const sgn = curl.fl ? Math.sign(curl.fl.A) : kv && kv.seed % 2 ? 1 : -1;   // roll axis (topspin) is (hy, 0, −hx); side spin about +y bends the ball left of travel (render3d/curl.js)
      let top = 0.35, side = 0.25, rate = 14;
      if (an === 'shot' || an === 'volley') { top = 1; side = 0.35 * sgn; rate = 26; } else if (an === 'shot_place') { top = 0.5; side = 0.7 * sgn; rate = 18; } else if (/^header/.test(an)) { top = 0.3; side = 0.6; rate = 6; }
      else { top = -1; side = 0.55 * sgn; rate = 20; }   // lofted pass / cross / clearance: backspin and curl
      ball.spin.set(hy * top, side, -hx * top).normalize(); ball.rate = rate;
    }
    ball.air = air;
    if (air) { ball.rate *= Math.exp(-dt * 0.25); ball.dq.setFromAxisAngle(ball.spin, ball.rate * dt); ball.q.premultiply(ball.dq); }
    else if (d > 1e-4) { ball.ax.set(dy, 0, -dx).normalize(); ball.dq.setFromAxisAngle(ball.ax, d / 0.11); ball.q.premultiply(ball.dq); }
  }
  let S0 = { ball: null };
  // slide-tackle dust: a few soft puffs kicked up along the slide (one instanced draw, recycled)
  const DUSTN = WET ? 64 : 24; const dustM = new THREE.MeshBasicMaterial({ map: blob, color: night ? 0x8a8f7a : 0xb9b08a, transparent: true, opacity: 0.5, depthWrite: false });
  // rain: fine spray off the boots at each footfall of a running player and behind a ball skidding over the wet turf
  const sprayM = WET ? new THREE.MeshBasicMaterial({ map: blob, color: night ? 0xc4d2dc : 0xe4ecf2, transparent: true, opacity: 0.35, depthWrite: false }) : null;
  const spray = WET ? new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sprayM, DUSTN) : null; if (spray) { spray.frustumCulled = false; spray.count = 0; scene.add(spray); }
  const drops = WET ? Array.from({ length: DUSTN }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 0.4, s: 0.2 })) : []; let dropI = 0;
  const dust = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dustM, DUSTN); dust.frustumCulled = false; dust.count = 0; scene.add(dust);
  const puffs = Array.from({ length: DUSTN }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, age: 9, life: 0.8 })); let puffI = 0;
  const dQ = new THREE.Quaternion(), dS = new THREE.Vector3(), dP = new THREE.Vector3(), dM = new THREE.Matrix4();
  function emitDust(v, dt) {
    const c = v.clip; if (!c || c.anim !== 'slide' || c.phase < 0.28 || c.phase > 0.8) return;
    v.dustT = (v.dustT || 0) - dt; if (v.dustT > 0) return; v.dustT = 0.05;
    const p = puffs[puffI++ % DUSTN]; const fx = Math.cos(v.ang), fy = Math.sin(v.ang); const r = Math.sin(v.seed + c.phase * 37);
    p.x = v.px + fx * 0.6 + fy * r * 0.25; p.y = v.py + fy * 0.6 - fx * r * 0.25; p.z = 0.08; p.vx = fx * 1.6 + fy * r; p.vy = fy * 1.6 - fx * r; p.age = 0; p.life = 0.7 + 0.3 * Math.abs(r);
  }
  function emitSpray(x, y, vx, vy, sz, n) {
    if (!spray) return;
    for (let i = 0; i < n; i++) { const p = drops[dropI++ % DUSTN]; const r1 = Math.sin(dropI * 12.9898) * 0.5, r2 = Math.sin(dropI * 78.233) * 0.5;
      p.x = x + r1 * 0.2; p.y = y + r2 * 0.2; p.z = 0.03; p.vx = vx * 0.25 + r1 * 0.6; p.vy = vy * 0.25 + r2 * 0.6; p.vz = 0.9 + Math.abs(r1) * 0.6; p.age = 0; p.life = 0.32 + 0.12 * Math.abs(r2); p.s = sz * (0.8 + 0.4 * Math.abs(r1)); }
  }
  function sprayStep(v) {   // one splash per footfall (run cycle: a foot lands every π of phase) of a player running on the wet turf
    if (!spray || v.key !== 'loco' || v.sp < 2.6) { v.stepN = Math.floor(v.ph / Math.PI); return; }
    const n = Math.floor(v.ph / Math.PI); if (n === v.stepN) return; v.stepN = n;
    const fx = Math.cos(v.ang), fy = Math.sin(v.ang), side = n % 2 ? -0.1 : 0.1;
    emitSpray(v.px + fx * 0.15 + fy * side, v.py + fy * 0.15 - fx * side, fx * v.sp, fy * v.sp, 0.22 * WET + 0.08, 1);
  }
  function updateSpray(dt) {
    if (!spray) return; let n = 0; dQ.copy(camera.quaternion);
    for (const p of drops) { if (p.age >= p.life) continue; p.age += dt; const k = p.age / p.life; if (k >= 1) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z = Math.max(0.02, p.z + p.vz * dt); p.vz -= 6 * dt; p.vx *= 1 - dt * 4; p.vy *= 1 - dt * 4;
      const sz = p.s * (0.6 + 0.8 * k); dP.set(p.x, p.z, p.y); dS.set(sz, sz * 0.6, 1); dM.compose(dP, dQ, dS); spray.setMatrixAt(n++, dM); }
    spray.count = n; sprayM.opacity = 0.32 * WET + 0.1; spray.instanceMatrix.needsUpdate = true;
  }
  function updateDust(dt) {
    let n = 0; dQ.copy(camera.quaternion);
    for (const p of puffs) { if (p.age >= p.life) continue; p.age += dt; const k = p.age / p.life; if (k >= 1) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 3; p.vy *= 1 - dt * 3; p.z += dt * 0.35;
      const sz = 0.35 + 0.9 * k; dP.set(p.x, p.z, p.y); dS.set(sz, sz * 0.7, 1); dM.compose(dP, dQ, dS); dust.setMatrixAt(n++, dM); }
    dust.count = n; dustM.opacity = 0.45; dust.instanceMatrix.needsUpdate = true;
  }

  // ---------- ball placement (mirrors render/pitch.js ballTarget) ----------
  const bt = [0, 0, 0]; const DOFF = [0, 0];
  /** clips that release the ball at their contact frame (render/anim.js CLIP contact) */
  const STRIKE = /^(shot|shot_place|volley|cross|pass|header|header_clear|header_dive|throwin|gkthrow|gkkick|longpass)$/;
  function ballTarget(view, byId, frame) {
    const B = view.ball;
    if (frame.throwTaker != null) { const v = vis.get(frame.throwTaker); if (v && v.key === 'thr') { v.fig.bonePos('handL', tmpV); v.fig.bonePos('handR', tmpV2); bt[0] = (tmpV.x + tmpV2.x) / 2; bt[1] = (tmpV.z + tmpV2.z) / 2; bt[2] = (tmpV.y + tmpV2.y) / 2 + 0.06; return bt; } }
    if (view.holder != null) { const v = vis.get(view.holder); if (v) { v.fig.root.updateMatrixWorld(true); v.fig.bonePos('handL', tmpV); v.fig.bonePos('handR', tmpV2);
      bt[0] = (tmpV.x + tmpV2.x) / 2 + Math.cos(v.ang) * 0.08; bt[1] = (tmpV.z + tmpV2.z) / 2 + Math.sin(v.ang) * 0.08; bt[2] = Math.max(0.11, (tmpV.y + tmpV2.y) / 2); return bt; } }
    if (B.owner != null && B.z < 0.4) {
      const q = byId.get(B.owner), v = vis.get(B.owner);
      // the ball stays at the boot until the clip's contact frame (a driven shot meets it at 0.55), then flies from there
      if (q && v && Math.hypot(q.x - B.x, q.y - B.y) < 2.2 && !(v.clip && STRIKE.test(v.clip.anim) && v.clip.phase > (v.clip.cf != null ? v.clip.cf : 0.5))) {
        const a = v.ang; let off = 0.42, lat = 0; const ks = v.fig.root.scale.x;
        const ox = v.px != null ? v.px : q.x, oy = v.py != null ? v.py : q.y;   // the drawn (smoothed) figure, so ball and boot stay together
        if (v.key === 'loco' && DRS.live && DRS.pid === B.owner && DRS.rel == null) { bt[0] = DRS.x; bt[1] = DRS.y; bt[2] = 0; return bt; }   // rolled and touched (render3d/dribble.js)
        let w = 1;
        if (v.clip && KICKS.test(v.clip.anim) && v.clip.anim !== 'pass') { off = 0.36; lat = v.clip.foot === 'L' ? 0.11 : -0.11; }   // beside the plant foot, in line with the kicking boot
        if (v.clip && /^skill/.test(v.clip.anim)) { skillBall(v.clip.phase, v.clip.cf != null ? v.clip.cf : 0.6, v.seed % 2 ? 1 : -1, DOFF); off = DOFF[0] * ks; lat = DOFF[1] * ks; w = ss01(v.clip.phase / 0.3); }   // feet round the ball, then knocked past
        else if (v.clip && STRIKE.test(v.clip.anim)) w = ss01(v.clip.phase / Math.max(0.1, v.clip.cf != null ? v.clip.cf : 0.5));   // the plant step closes on the rolling ball by the contact
        if (v.key === 'loco' && !(DRS.live && DRS.pid === B.owner)) { const d = dribbleOffset(v.ph, v.sp, v.seed % 5 === 0 ? 'L' : 'R', DOFF); off = d[0] * ks; lat = d[1] * ks; }   // (no rolled ball yet: the phase-locked offset)
        else if (DRS.live && DRS.pid === B.owner && v.key !== 'loco') {   // from a dribble into a clip: start from where the rolled ball was, in his frame
          if (DRS.rel == null) { const rx = DRS.x - ox, ry = DRS.y - oy; DRS.rel = [rx * Math.cos(a) + ry * Math.sin(a), rx * Math.sin(a) - ry * Math.cos(a)]; }
          off = DRS.rel[0] + (off - DRS.rel[0]) * w; lat = DRS.rel[1] + (lat - DRS.rel[1]) * w;
        }
        bt[0] = ox + Math.cos(a) * off + Math.sin(a) * lat; bt[1] = oy + Math.sin(a) * off - Math.cos(a) * lat; bt[2] = 0; return bt;
      }
    }
    bt[0] = B.x; bt[1] = B.y; bt[2] = B.z;
    // a free ball in flight: the drawn path bends (curl), anchored to the engine's strike and arrival points
    const fl = curlFor(view); if (fl) { curlAt(fl, view.t, curl.o); bt[0] += curl.o[0]; bt[1] += curl.o[1]; }
    saveContact(view);
    return bt;
  }
  /**
   * A save reads as a save: the drawn ball reaches the keeper at the height it was struck at (render/anim.js saveLift),
   * and over the last 0.22 s it is drawn into the glove that makes the save (the lead hand of a dive, both hands
   * otherwise), so hand and ball meet on the frame the ball changes direction; after a parry the small offset fades
   * out over 0.3 s as the ball leaves along its recorded path. Writes bt.
   */
  const MAG = { tc: -1, o: [0, 0, 0] };
  function saveContact(view) {
    const tr = view.track; const r = tr && tr.saveAt && !view.cere ? tr.saveAt(view.t) : null; if (!r) return;
    const t = view.t; bt[2] += tr.ballLift(t, bt[2]);
    if (t < r.tc - 0.22 || t > r.tc + 0.3) return;
    const v = vis.get(r.pid);
    if (t <= r.tc) {
      if (!v || !v.clip || !v.fig.root.visible) return;
      v.fig.root.updateMatrixWorld(true); const sd = v.clip.side;
      if (sd && /^gk(d[MLH]|tip)$/.test(v.clip.anim)) v.fig.bonePos(sd === 'L' ? 'handL' : 'handR', tmpV);
      else { v.fig.bonePos('handL', tmpV); v.fig.bonePos('handR', tmpV2); tmpV.add(tmpV2).multiplyScalar(0.5); }
      // the ball's centre a ball-radius in front of the palm, toward the pitch
      const fx = Math.cos(v.ang), fy = Math.sin(v.ang); const hx = tmpV.x + fx * 0.1, hy = tmpV.z + fy * 0.1, hz = Math.max(0, tmpV.y - 0.12);
      const dd = Math.hypot(hx - bt[0], hy - bt[1], hz - bt[2]); const w = 0.92 * ss01((t - (r.tc - 0.22)) / 0.22) * (dd > 1.2 ? 1.2 / dd : 1);
      MAG.tc = r.tc; MAG.o[0] = (hx - bt[0]) * w; MAG.o[1] = (hy - bt[1]) * w; MAG.o[2] = (hz - bt[2]) * w;
      bt[0] += MAG.o[0]; bt[1] += MAG.o[1]; bt[2] += MAG.o[2];
    } else if (MAG.tc === r.tc && r.type !== 'catch' && r.type !== 'smother') {
      const k = 1 - ss01((t - r.tc) / 0.3); bt[0] += MAG.o[0] * k; bt[1] += MAG.o[1] * k; bt[2] = Math.max(0, bt[2] + MAG.o[2] * k);
    }
  }
  /** the curl flight at the view time (cached per tape frame), only when the tape matches the sample being drawn */
  const curl = { tape: null, i: -2, fl: null, o: [0, 0] };
  function curlFor(view) {
    const T = view.tape; if (!T || !T.frames || view.cere || view.t == null) { curl.fl = null; return null; }
    const i = T.index(view.t); if (T === curl.tape && i === curl.i) return curl.fl;
    curl.tape = T; curl.i = i; curl.fl = null; const F = T.frames; const a = F[i], b = F[i + 1]; const B = view.ball;
    if (!a || !b || view.t < a.t || view.t > b.t) return null;
    const u = (view.t - a.t) / (b.t - a.t || 0.1); if (Math.hypot(a.ball[0] + (b.ball[0] - a.ball[0]) * u - B.x, a.ball[1] + (b.ball[1] - a.ball[1]) * u - B.y) > 0.3) return null;
    curl.fl = curlFlight(F, i); return curl.fl;
  }

  // ---------- overlay (name tags, skill label, replay bars) ----------
  const host = canvas.parentElement; const ov = document.createElement('div');
  Object.assign(ov.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden', zIndex: '1' }); ov.className = 'r3d-ov';
  ov.style.background = 'radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 62%, rgba(0,0,0,.28) 100%)';
  if (host) host.insertBefore(ov, canvas.nextSibling);
  const bars = [0, 1].map((i) => { const b = document.createElement('div'); Object.assign(b.style, { position: 'absolute', left: '0', right: '0', height: '24px', background: 'rgba(0,0,0,.7)', display: 'none', [i ? 'bottom' : 'top']: '0' }); ov.appendChild(b); return b; });
  // name tags: DOM pills (crisp at any device pixel ratio, constant size), decluttered each frame (render/nametag.js)
  const tags = []; function tag(i) {
    if (tags[i]) return tags[i]; const e = styleTagEl(document.createElement('div'));
    ov.appendChild(e); tags[i] = { e, key: '', w: 0, h: 0 }; return tags[i];
  }
  const carrierL = createCarrierLabel(); let tagN = 0; const pend = [];
  tagFontReady().then(() => { for (const T of tags) if (T) T.w = 0; });   // re-measure once the face has loaded
  // each player's tag fades in and out (TAGF: key -> 0..1) instead of popping: a tag that loses its place in a crowd, or a
  // player who drops out of the few named around the ball, dims over a fraction of a second; one already on screen keeps
  // its place against a newcomer (hysteresis), so two tags never flicker in turn
  const TAGF = new Map(); let tagDt = 0;
  // in a crowd round the ball the tags sit lower (0.3 m over the head instead of 0.42), closer to whom they name
  let tagCrowd = 0;
  function showTag(v, p, col, alpha, small, pri, key, want = true) {
    v.fig.bonePos('head', tmpV); tmpV.y += tagLift(tagCrowd) * v.fig.scale; tmpV.project(camera);
    if (tmpV.z > 1 || alpha < 0.02) return;
    const f = key != null ? TAGF.get(key) || 0 : 1; if (!want && f < 0.02) return;
    pend.push({ p, col, alpha, small, pri: pri + (f > 0.5 ? 0.5 : 0) - (want ? 0 : 5), key, want, sx: (tmpV.x * 0.5 + 0.5) * W, sy: (-tmpV.y * 0.5 + 0.5) * H, x: 0, y: 0, w: 0, h: 0, a: 1 });
  }
  function flushTags() {
    for (let i = 0; i < pend.length; i++) { const q = pend[i]; const T = tag(i);
      if (fillTagEl(T, q.p, q.col, q.small) || !T.w) { T.e.style.display = 'block'; T.w = T.e.offsetWidth; T.h = T.e.offsetHeight; }
      q.w = T.w; q.h = T.h; q.x = Math.round(q.sx - T.w / 2); q.y = Math.round(q.sy - T.h - 4); }
    declutter(pend, 0);
    const seen = TAGS_SEEN; seen.clear();
    for (let i = 0; i < pend.length; i++) { const q = pend[i], T = tags[i]; let k = 1;
      if (q.key != null) { const f0 = TAGF.get(q.key) || 0, on = q.a && q.want; k = on ? Math.min(1, f0 + tagDt / 0.2) : Math.max(0, f0 - tagDt / 0.25); TAGF.set(q.key, k); seen.add(q.key); }
      else if (!q.a) k = 0;
      const op = Math.round(q.alpha * k * 100) / 100;
      if (op < 0.02) { T.e.style.display = 'none'; continue; }
      T.e.style.display = 'block'; T.e.style.opacity = String(op); T.e.style.transform = `translate(${q.x}px, ${q.y}px)`; }
    for (const key of TAGF.keys()) if (!seen.has(key)) TAGF.delete(key);
    for (let i = pend.length; i < tagN; i++) tags[i].e.style.display = 'none'; tagN = pend.length; pend.length = 0;
  }
  const TAGS_SEEN = new Set(); const NEAR = [];

  // ---------- sizing & adaptive quality ----------
  let W = 800, H = 500, dpr = 1, ql = lite ? 3 : 0, qWall = 0, qEma = 0, qN = 0, qSlow = 0, qFast = 0, qUp = 0, destroyed = false;
  function resize() {
    const r = canvas.getBoundingClientRect(); const pr = host ? host.getBoundingClientRect() : r;
    W = Math.max(200, Math.round(r.width || pr.width || 800)); H = Math.max(140, Math.round(r.height || pr.height || 500));
    const budget = lite ? 1.4e6 : 4.2e6;
    dpr = Math.min(QL[ql], TIER.dprCap, window.devicePixelRatio || 1, Math.max(0.75, Math.sqrt(budget / (W * H))));
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); if (post) post.setSize(W, H, dpr); cam.aspect = W / H; camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  function adaptQuality() {
    const now = performance.now(), dtw = qWall ? now - qWall : 0; qWall = now;
    if (!dtw || dtw > 250) return; qEma = qEma ? qEma * 0.9 + dtw * 0.1 : dtw; if (++qN < 45) return;
    if (qEma > 22) { qSlow += dtw; qFast = 0; } else if (qEma < 17.5) { qFast += dtw; qSlow = 0; } else { qSlow = 0; qFast = 0; }
    if (qSlow > 1000 && ql < QL.length - 1) { ql++; qSlow = 0; qN = 20; resize(); if (ql >= 3 && key.shadow.mapSize.x > 1024) { key.shadow.mapSize.set(1024, 1024); key.shadow.map && key.shadow.map.dispose(); key.shadow.map = null; } }
    else if (qFast > 8000 && ql > (lite ? 3 : 0) && qUp < 1) { ql--; qUp++; qFast = 0; qN = 20; resize(); }
  }
  resize();

  // ---------- render ----------
  const stats = { avg: 0, cpu: 0, p95: [], frames: 0 }; const frame = { n: 0, throwTaker: null, defSide: -1, goal: null, press: 99 };
  const byId = new Map(); const live = []; let figK = 1;
  // ---------- walk-outs out of the far-side players' tunnel (stadium.js) ----------
  // Pre-match ceremony (view.cere, render/ceremony.js): the 2D script walks the teams out from under the main stand; here
  // they come out of the canopy on the far side (walkFarAt), into a line facing the broadcast side, on the 3D camera
  // script (ceremonyShotFar). Second half (view.s.walk, set by the director on resume): out of the canopy at a jog
  // towards their kick-off spots, on one pitch-side camera, until the cut to the kick-off. Positions are staged on a copy.
  const WK = { key: '', idx: new Map(), s: { players: [], ball: null, frame: null, t: 0 }, ps: [], tc: 0, kind: 'cere' };
  function stageWalk(view, S) {
    const W = S.walk; const tc = W ? W.t : view.t + CERE_DUR; const tun = stadium.tunnel || undefined; WK.tc = tc; WK.kind = W ? 'walk' : 'cere';
    const key = S.players.map((q) => q.id).join(',');
    if (key !== WK.key) { WK.key = key; WK.idx = walkOrder(S.players.map((q) => { const inf = view.info(q.id) || {}; return { id: q.id, side: q.side ?? inf.side, gk: !!(inf.gk ?? q.gk), num: inf.num ?? q.num }; })); }
    const out = WK.s; out.players.length = 0; out.ball = W ? S.ball : { x: 52.5, y: 96, z: 0, vx: 0, vy: 0, owner: null }; out.frame = S.frame; out.t = S.t; out.next = S.next; out.u = S.u;
    let mx = 0; if (W) for (const q of S.players) mx += (q.side ? 1 : -1) * (q.x - 52.5);   // which half each side kicks off from
    S.players.forEach((q, k) => { const i = WK.idx.get(q.id) || 0; const w = W ? walkoutAt(q, q.side, i, tc, tun, (q.side ? 1 : -1) * (mx < 0 ? -1 : 1)) : walkFarAt(q.side, i, tc, tun);
      const p = WK.ps[k] || (WK.ps[k] = {}); p.id = q.id; p.side = q.side; p.x = w.x; p.y = w.y; p.vx = w.vx; p.vy = w.vy; p.odo = 0; out.players.push(p); });
    if (W) { view.cere = { lights: 1, walk: true }; view.names = 'none'; view.jumped = view.jumped || W.t <= 0.05; }
    view.cine = W ? walkoutShot(tc) : ceremonyShotFar(tc, false); view.cere.own = true;   // (3D draws no card mosaics: setTifo is a no-op, so the first shot is the tunnel)
    return out;
  }

  function render(view, dt) {
    if (destroyed) return; const t0 = performance.now(); adaptQuality();
    let S = view.s; if (!S) return; dt = Math.min(0.1, Math.max(0, dt || 0)); frame.n++;
    if (view.cere || S.walk) S = stageWalk(view, S);
    // tactical camera: figures drawn larger than life (as the 2D view does) so shirts read from high up
    // broadcast (the shot actually taken, not the viewer's choice: a director's cut to a close angle keeps life size-ish):
    // about 1.2x so the run cycle, kicks and shirt numbers read at that distance; close angles stay near life size
    figK = view.cine ? 1 : cam.mode === 'top' ? 2.5 - 0.45 * cam.z : cam.mode === 'high' ? 1.5 - 0.14 * cam.z : cam.eff === 'tv' ? 1.2 + 0.1 * Math.max(0, 1 - cam.z) : 1.1 + 0.12 * Math.max(0, 1 - cam.z);
    byId.clear(); for (const q of S.players) byId.set(q.id, q);
    view.ball = S.ball; view.owner = S.ball.owner; { const oq = S.ball.owner != null ? byId.get(S.ball.owner) : null; frame.defSide = oq ? 1 - oq.side : -1;
      frame.press = 99; if (oq) for (const q of S.players) if (q.side !== oq.side) { const d = Math.hypot(q.x - oq.x, q.y - oq.y); if (d < frame.press) frame.press = d; } }   // how closely the carrier is marked (dribble touches)
    if (view.holder == null && view.track && S.ball.owner != null && view.track.holding && view.track.holding(S.ball.owner, view.t)) view.holder = S.ball.owner;
    if (view.holder == null && S.ball.held && S.ball.owner != null) view.holder = S.ball.owner;
    const rs = S.frame && S.frame.restart; frame.throwTaker = null;
    if (rs && /^thr/.test(String(rs.kind || '')) && rs.taker != null) { const id = rs.taker.id ?? rs.taker; const q = byId.get(id); if (q && Math.hypot(q.x - S.ball.x, q.y - S.ball.y) < 2.5) frame.throwTaker = id; }
    { const G = !view.cere && view.track && view.track.goalAt ? view.track.goalAt(view.t) : null; frame.goal = G && G.u < 11 ? G : null;
      if (frame.goal) { const sq = G.scorer != null ? byId.get(G.scorer) : null; G.sx = sq ? sq.x : null; G.sy = sq ? sq.y : null; G.md = 1e9;
        if (sq) for (const q of S.players) if (q !== sq && q.side === G.side && !q.gk) { const d = Math.hypot(q.x - sq.x, q.y - sq.y); if (d < G.md) { G.md = d; G.mx = q.x; G.my = q.y; } } } }
    live.length = 0; feetN = 0; floodN = 0; solesN = 0;
    for (const q of S.players) {
      const info = view.info(q.id) || { side: q.side, gk: !!q.gk, num: q.num, look: lookFor(q) };
      const v = figFor(q.id, { side: q.side ?? info.side, gk: info.gk, num: info.num ?? q.num, name: info.short || q.short || null, look: info.look });
      v.info = info; v.bd = Math.hypot(q.x - S.ball.x, q.y - S.ball.y); posePlayer(q, v, view, dt, info, frame); emitDust(v, dt); sprayStep(v); live.push(v);
    }
    for (const [id, v] of vis) if (v.seen !== frame.n) { if (frame.n - v.seen > 120) { v.fig.dispose(); vis.delete(id); } else v.fig.root.visible = false; }
    // ball
    S0 = S; if (DRS.live && (S.ball.owner !== DRS.pid || S.ball.z >= 0.4 || view.holder === DRS.pid)) { DRS.live = false; DRS.rel = null; }
    const b = ballTarget(view, byId, frame);
    // a replay tape holds one reset frame at the goal instant (ball on the centre spot) that the sampler blends into its
    // neighbours: in a replay a jump of more than 6 m in one frame is held for a moment (the ball stays in the net)
    // instead of the ball flashing across the pitch and back; a real cut (view.jumped) or a lasting jump still snaps
    const far = ball.init && Math.hypot(b[0] - ball.x, b[1] - ball.y) > 6;
    if (far && view.replay && !view.jumped && ball.hold < 12) { ball.hold++; b[0] = ball.x; b[1] = ball.y; b[2] = ball.z; } else if (!far) ball.hold = 0;
    let bJump = false; if (!ball.init || view.jumped || (far && b[0] !== ball.x)) { ball.x = b[0]; ball.y = b[1]; ball.z = b[2]; ball.init = true; bJump = true; ball.hold = 0; }
    else { const k = 1 - Math.exp(-dt / 0.035); const ox = ball.x, oy = ball.y; ball.x += (b[0] - ball.x) * k; ball.y += (b[1] - ball.y) * k; ball.z += (b[2] - ball.z) * k;
      const dx = ball.x - ox, dy = ball.y - oy, d = Math.hypot(dx, dy); ballSpin(dx, dy, d, dt, view); }
    // the ball grows with the figures on the wide cameras (broadcast: about 1.3x) so it reads at that distance
    const bK = view.cine ? 1 : 1 + (figK - 1) * 1.6, bR = 0.135 * bK;
    ballM.scale.setScalar(bK); ballM.position.set(ball.x, ball.z + bR, ball.y); ballM.quaternion.copy(ball.q);
    ballBlob.position.set(ball.x, 0.012, ball.y); const bs = bK * (1 + ball.z * 0.25); ballBlob.scale.set(bs, bs, bs); blobM.opacity = clamp(1 - ball.z * 0.22, 0.15, 1);
    ballCtM.position.set(ball.x, 0.014, ball.y); ballCtM.scale.setScalar(bK * (1 + ball.z * 0.5)); ctM.opacity = clamp(1 - ball.z * 0.9, 0, 1); ballCtM.visible = ctM.opacity > 0.02;
    const ov0 = view.owner != null ? vis.get(view.owner) : null;
    ring.visible = !!(ov0 && !view.cere && !view.replay && view.owner !== view.holder);   // no game marker in a replay if (ring.visible) ring.position.set(ov0.px, 0.015, ov0.py);
    updateOfficials(view, dt, live); updateCoaches(view, dt, frame); updateDust(dt);
    if (spray) { const bv = dt > 0 && !bJump ? Math.hypot(ball.x - (ball.sx ?? ball.x), ball.y - (ball.sy ?? ball.y)) / dt : 0; if (ball.z < 0.08 && bv > 7 && Math.sin(frame.n * 2.3) > 0.4) emitSpray(ball.x, ball.y, (ball.x - ball.sx) / dt, (ball.y - ball.sy) / dt, 0.2, 1); ball.sx = ball.x; ball.sy = ball.y; updateSpray(dt); }
    feet.count = feetN; feet.instanceMatrix.needsUpdate = true; soles.count = solesN; soles.instanceMatrix.needsUpdate = true; if (FLOODN) { flood.count = floodN; flood.instanceMatrix.needsUpdate = true; }
    stadium.update(view.t, dt, { x: ball.x, y: ball.y, z: ball.z });
    // camera
    if (view.cine) {
      const sh = cineShot(view.cine, W / H, cam.shot, stadium.shell); cam.init = false;
      if (view.cere && !view.cere.own && S.players.length) {   // ceremony on a 2D script: the 3D camera sits in front of the stands, so it aims at the line-up itself
        let cx = 0, cy = 0; for (const q of S.players) { cx += q.x; cy += q.y; } cx /= S.players.length; cy /= S.players.length;
        sh.lx += (cx - sh.lx) * 0.55; sh.ly += (cy - sh.ly) * 0.7; sh.lz = 0.9;
        const d = Math.hypot(sh.px - sh.lx, sh.py - sh.ly, sh.pz - sh.lz); sh.fov = Math.max(sh.fov, 2 * Math.atan(Math.tan(Math.atan(30 / d)) / (W / H)) * 180 / Math.PI);
      }
      applyShot(sh);
    }
    else {
      let f = view.focus || actionFocus(S, FOC);
      // a replay tape runs on past the goal into the reset for the kick-off: the ball jumps back to the centre spot
      // there, and the close-up would chase it across the pitch; hold the last frame of the action instead
      if (view.replay) {
        const jump = REPF.bx != null && Math.hypot(S.ball.x - REPF.bx, S.ball.y - REPF.by) > 7;
        if (view.jumped && !jump) REPF.lock = null; else if (jump && REPF.last) REPF.lock = REPF.last;
        REPF.bx = S.ball.x; REPF.by = S.ball.y; if (REPF.lock) f = REPF.lock; else REPF.last = { x: f.x, y: f.y, vx: 0, vy: 0 };
      } else { REPF.lock = REPF.last = null; REPF.bx = REPF.by = null; }
      // goal celebration (live, broadcast cameras): the wide shot first (the run, the beaten side's reaction), then a cut to the
      // low close camera on the scorer and the team-mates reaching him
      const G = frame.goal; const sv = G && !view.replay && G.scorer != null && G.u > 2.8 && G.u < 7 && (cam.mode === 'tv' || cam.mode === 'high') ? vis.get(G.scorer) : null;
      // (the frame takes in the team-mates running in from up to 11 m: centred between them and him, opened up to hold them)
      let grp = 0; if (sv) { let cx = 0, cy = 0, n = 0; for (const v of live) if (v.side === G.side && v !== sv && !v.gk) { const d = Math.hypot(v.px - sv.px, v.py - sv.py); const w = clamp((11 - d) / 5, 0, 1); if (w > 0) { cx += v.px * w; cy += v.py * w; n += w; if (w > 0.35) grp = Math.max(grp, d); } }
        const k = n ? 0.45 * Math.min(1, n) : 0; CF.x = n ? sv.px + (cx / n - sv.px) * k : sv.px; CF.y = n ? sv.py + (cy / n - sv.py) * k : sv.py; f = CF; }
      // goal replay, the slow-motion part (1.2 s before the goal to 1.2 s after): a cut to a lower, tighter angle on the
      // shooter, following the ball's path to the net (the framing opens up only as far as the ball has gone)
      let rs = null; if (view.replay && !sv && (cam.mode === 'tv' || cam.mode === 'high') && view.track && view.track.goalAt) {
        const g = view.track.goalAt(view.t + 1.2); const u = g ? g.u - 1.2 : -9; const sq = g && g.scorer != null && u > -1.2 && u < 1.2 ? vis.get(g.scorer) : null;
        if (sq) { const gx = ball.x > 52.5 ? 1 : -1; const k = clamp(Math.hypot(ball.x - sq.px, ball.y - sq.py) / 8, 0, 1) * 0.6;
          const nx = sq.px + (ball.x - sq.px) * k, ny = sq.py + (ball.y - sq.py) * k;
          RS.vx = RS.on && dt > 0 ? ((nx - RS.x) / dt * 0.3) * 0.5 + RS.vx * 0.5 : 0; RS.vy = RS.on && dt > 0 ? ((ny - RS.y) / dt * 0.3) * 0.5 + RS.vy * 0.5 : 0;
          RS.x = nx; RS.y = ny; RS.on = true; f = RS; rs = { span: Math.hypot(ball.x - sq.px, ball.y - sq.py), goalS: gx }; }
      }
      if (!rs) RS.on = false;
      cam.dir = sv ? 'rep' : rs ? 'repS' : director(view, S);
      // broadcast: the nearest outfield player in the middle of the picture (within 16 m of the focus across; cam3d keeps
      // him above the bottom edge; a lone winger out wide may still be cut, as on television)
      // (the window narrows as the crowd tightening closes the frame in: a full-back off to the side is out of shot then)
      const nw = 16 / (1 + (cam.cz || 0)); let nearY = -1; for (const v of live) if (!v.gk && Math.abs(v.px - cam.x) < nw && v.py > nearY && v.py < 70) nearY = v.py;
      // crowded phase (live open play only): the sixth-nearest player to the ball sets how far the broadcast camera closes in
      let crowd = 0; if (!view.replay && !sv && !view.cere) { const d6 = BD6; d6.fill(99); for (const v of live) { const d = v.bd; if (d < d6[5]) { let k = 5; while (k > 0 && d6[k - 1] > d) { d6[k] = d6[k - 1]; k--; } d6[k] = d; } }
        crowd = crowdZoom(d6[5], S.ball.x, Math.hypot(f.vx || 0, f.vy || 0) / 0.3); }
      const tc = !view.replay && !sv && !view.cere ? tagCrowdK(BD6[5]) : 0; tagCrowd = view.jumped ? tc : tagCrowd + (tc - tagCrowd) * (1 - Math.exp(-dt / 0.5));
      // the ball in the back of the net (live, not a replay): the broadcast operator's small push-in on the goalmouth (cam3d o.net)
      const netIn = !view.replay && !sv && !view.cere && (ball.x > 105.05 || ball.x < -0.05) && Math.abs(ball.y - 34) < 3.7 && ball.z < 2.5 ? 1 : 0;
      // open play (the focus is the plain action focus): the director's camera aims from the tape's look-ahead and keeps the drawn ball in its safe frame (cam3d)
      const free = f === FOC;
      const shot = follow3d(cam, f, dt, { snap: !!view.jumped, zoomBoost: (view.zoomBoost || 0) * 0.7, span: rs ? rs.span : 0, goalS: rs ? rs.goalS : 0, grp, nearY: nearY >= 0 ? nearY : null, crowd, net: netIn,
        ball: free ? ball : null, owner: S.ball.owner, tape: free ? view.tape : null, t: view.t, players: free ? S.players : null, rest: !!(S.frame && S.frame.restart) });
      // low close-ups (the replay's slow-motion shot, the live cut to the scorer): the camera cranes up over anyone
      // walking between it and the subject instead of filling the frame with the back of his head (eased, capped at 7 m)
      let lift = 0; if (rs || sv || cam.eff === 'rep') { const pts = LIFTP; pts.length = 0; for (const v of live) pts.push(v.px, v.py); lift = Math.min(7, sightLift(shot, pts, 2.05 * figK, 0.85 * figK)) - shot.pz; }
      camLift = view.jumped ? lift : camLift + (lift - camLift) * (1 - Math.exp(-dt / (lift > camLift ? 0.25 : 0.8))); if (camLift > 0.01) shot.pz += camLift;
      applyShot(shot);
    }
    updateTrail(dt, bR, !bJump && !view.cere && view.holder == null && dt > 0);
    // shadow box follows play (crisp player shadows without a huge map)
    const fx = Math.round(cam.shot.lx), fz = Math.round(cam.shot.ly); key.target.position.set(fx, 0, fz); key.position.set(fx + KEYDIR.x * 120, KEYDIR.y * 120, fz + KEYDIR.z * 120);
    // day: the iris opens a little when the shot is in the stands' shade (sampled round the look point, eased like a hand on the iris)
    if (!night) { let lit = 0; for (const [ox, oz, w] of IRISP) lit += w * sunShadeJs(SHADE, cam.shot.lx + ox, 0, cam.shot.ly + oz);
      const ti = shadeIris(lit); iris = view.jumped ? ti : iris + (ti - iris) * (1 - Math.exp(-dt / 1.5)); }
    renderer.toneMappingExposure = EXPO * iris * (view.cere ? 0.25 + 0.75 * clamp(view.cere.lights, 0, 1) : 1);
    const tCpu = performance.now() - t0; stats.cpu = stats.cpu ? stats.cpu * 0.95 + tCpu * 0.05 : tCpu;
    renderer.info.reset(); if (post) post.render(); else renderer.render(scene, camera);
    // labels
    const names = view.names || 'carrier';
    const cl = carrierL.update(dt, names === 'none' || view.cere ? null : (view.holder != null ? view.holder : S.ball.owner));
    const em = view.emphasis; const close = !!view.replay && (cam.eff === 'rep' || cam.eff === 'repS' || cam.eff === 'repEnd');   // replay close-ups: the carrier only
    const tp = (v) => tagParts(v.info.num, v.info.short);
    tagDt = dt;
    if (cl.pid != null && cl.a > 0.01) { const v = vis.get(cl.pid); if (v && v.info && v.info.short) showTag(v, tp(v), kits[v.side].main, cl.a, false, 3); }
    if (!view.cere && !close && (names === 'all' || names === 'near')) {
      // 'near': only the key players around the ball are named, as a broadcast graphic would: the carrier (above), the
      // pass's intended receiver and the two nearest others within 9 m; the rest fade out (a box scramble no longer piles
      // up a column of pills). 'all': everyone, fainter with distance; overlapping tags lose to the nearer player
      const rcv = view.receiver != null ? view.receiver : -1; NEAR.length = 0;
      for (const v of live) { if (v.id === cl.pid || !v.info || !v.info.short) continue;
        if (names === 'near') { if (v.bd < 9 || v.id === rcv) NEAR.push(v); continue; }
        showTag(v, tp(v), kits[v.side].main, clamp(1.1 - v.bd / 45, 0.5, 0.92), true, 1 - v.bd / 200, v.id); }
      if (names === 'near') { NEAR.sort((a, b) => (b.id === rcv) - (a.id === rcv) || a.bd - b.bd);
        for (let i = 0; i < NEAR.length; i++) { const v = NEAR[i], r = v.id === rcv; showTag(v, tp(v), kits[v.side].main, r ? 0.92 : 0.88 * Math.min(1, (9 - v.bd) / 3), true, (r ? 2 : 1) - v.bd / 200, v.id, i < (rcv >= 0 && NEAR[0].id === rcv ? 3 : 2)); } }
    }
    if (em && em.pid != null && em.label) { const v = vis.get(em.pid); if (v) showTag(v, tagParts('', em.label), em.success === false ? (INK.bad || '#E5484D') : (INK.ok || '#3FBF8E'), 1, false, 2); }
    flushTags();
    bars[0].style.display = bars[1].style.display = view.replay ? 'block' : 'none';
    const ms = performance.now() - t0; stats.frames++; stats.p95.push(ms); if (stats.p95.length > 240) stats.p95.shift(); stats.avg = stats.avg ? stats.avg * 0.95 + ms * 0.05 : ms;
  }
  /**
   * The TV director over the viewer's broadcast camera: a goal replay is shown in close-ups (the plan's broadcast segment
   * becomes a low side shot, its behind-the-goal segment a low reverse angle); a corner, a penalty or a free kick in range
   * cuts to the raised camera behind that goal, held until the ball has left the area; open play cuts back. Other cameras
   * the viewer picked are left alone (apart from replays).
   */
  const DIR = { goal: 0, hold: 0 };
  const REPF = { lock: null, last: null, bx: null, by: null }; const CF = { x: 52.5, y: 34, vx: 0, vy: 0 }; const RS = { x: 52.5, y: 34, vx: 0, vy: 0, on: false }; const BD6 = new Float32Array(6); const LIFTP = []; let camLift = 0;
  function director(view, S) {
    if (view.replay) return cam.mode === 'tv' || cam.mode === 'high' ? (cam.zoom >= 1.5 ? 'rep' : null) : cam.mode === 'endR' || cam.mode === 'endL' ? 'repEnd' : null;
    if (cam.mode !== 'tv' && cam.mode !== 'high') { DIR.hold = 0; return null; }
    const rs = S.frame && S.frame.restart; const k = rs ? String(rs.kind || '') : ''; const at = rs && rs.at;
    if (rs && at && (k === 'corner' || k === 'pen' || (k === 'fk' && Math.min(at[0], 105 - at[0]) < 36))) { DIR.goal = at[0] > 52.5 ? 1 : -1; DIR.hold = view.t + 2.6; }
    else if (DIR.hold && (view.t > DIR.hold || view.jumped || (DIR.goal > 0 ? S.ball.x < 64 : S.ball.x > 41))) DIR.hold = 0;
    return DIR.hold ? (DIR.goal > 0 ? 'endR' : 'endL') : null;
  }
  function applyShot(s) {
    camera.position.set(s.px, s.pz, s.py); camera.lookAt(s.lx, s.lz, s.ly);
    if (Math.abs(camera.fov - s.fov) > 1e-3) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
  }

  // the body mesh and the post finish load on demand; one dropped request (a busy server, a flaky connection) used to
  // leave the match on the old figures or without its grade/bloom for good, so each load retries a few times
  const athUrl = new URL('../../assets/3d/player.bin', import.meta.url).href;
  const athP = TIER.human ? loadRetry(() => loadAthlete(athUrl), () => destroyed).then((A) => {
    if (destroyed) return; ATH = A;
    for (const v of vis.values()) v.fig.dispose(); vis.clear(); for (let i = 0; i < offi.length; i++) if (offi[i]) { offi[i].fig.dispose(); offi[i] = null; } for (let i = 0; i < coaches.length; i++) if (coaches[i]) { coaches[i].fig.dispose(); coaches[i] = null; }
  }, (e) => { diag.errors.push('athlete: ' + (e && e.message)); }) : Promise.resolve();
  const postP = usePost ? loadRetry((i) => (i ? import(`./post.js?r=${i}`) : import('./post.js')), () => destroyed).then((M) => { if (destroyed) return; post = M.createPost(THREE, renderer, scene, camera, TIER, { night }); post.setSize(W, H, dpr); }, (e) => { diag.errors.push('post: ' + (e && e.message)); }) : Promise.resolve();
  const ready = Promise.race([Promise.all([athP, postP]), new Promise((r) => setTimeout(r, 6000))]);
  const crowdIf = { done: true, urgent: false, buildMs: 0,
    react(k) { if (k === 'goal') stadium.react('goal', 0); else if (k === 'awayGoal') stadium.react('goal', 1); else if (k === 'wave') stadium.react('wave'); else if (k === 'kickoff' || k === 'start') stadium.react('kickoff'); else if (/^(chance|save|miss|post|penalty|penkick|shot)$/.test(k)) stadium.react('chance'); },
    setTension(v) { stadium.react('tension', null, v); }, dispose() {} };
  return {
    ready, diag, render, resize, kind: '3d',
    warm: () => ready,
    get cam() { return cam; },
    setView(m) { if (MODES3D.includes(m)) cam.mode = m; }, setZoom(z) { cam.zoom = clamp(+z || 0, 0, 2); },
    get view() { return cam.mode; }, get zoom() { return cam.zoom; },
    shake(a) { cam.shake = Math.max(cam.shake, a); },
    /** crowd hooks the match screen calls (render/crowd.js kinds): reactions, tension, the Mexican wave */
    crowd: () => crowdIf, crowdNear: () => null, analysis: () => null,
    setTifo() {}, dropTifo() {},
    react(k, e) { stadium.react(k === 'goal' || k === 'goalH' || k === 'goalA' ? 'goal' : k, e && e.side, e && e.amt); },
    burst() {},
    /** stadium mood from the match screen: 0..1 tension near goal */
    setTension(v) { stadium.react('tension', null, v); },
    /** test hook (lab pages): the scene, camera and the drawn ball; not used by the game */
    debug3d: () => ({ THREE, scene, camera, ball, cam: () => cam, shell: () => stadium.shell, post: () => post, renderer, figs: () => live.map((v) => v.fig), dbgGoal: () => ({ goal: frame.goal, pl: live.map((v) => ({ id: v.id, side: v.side, gk: v.gk, px: +v.px.toFixed(1), py: +v.py.toFixed(1), key: v.key, sp: +v.sp.toFixed(1) })) }) }),
    tier: TIER.name,
    stats() { const s = stats.p95.slice().sort((a, b) => a - b); const I = renderer.info.render; return { cpu: +(stats.cpu || 0).toFixed(2), avg: +stats.avg.toFixed(2), p95: +(s[Math.floor(s.length * 0.95)] || 0).toFixed(2), frames: stats.frames, quality: ql, tier: TIER.name, dpr, calls: I.calls, tris: I.triangles, mem: null, trail: +trM.uniforms.uO.value.toFixed(2) }; },
    destroy() {
      if (destroyed) return; destroyed = true;
      for (const v of vis.values()) v.fig.dispose(); vis.clear(); for (const a of offi) if (a) a.fig.dispose();
      stadium.dispose(); ballM.geometry.dispose(); ballM.material.dispose(); ballTex.dispose(); blob.dispose(); blobM.dispose(); ring.geometry.dispose(); ringM.dispose(); feet.geometry.dispose(); footM.dispose(); feet.dispose(); soles.geometry.dispose(); soleM.dispose(); soleTex.dispose(); soles.dispose(); flood.geometry.dispose(); floodM.dispose(); if (spray) { spray.geometry.dispose(); sprayM.dispose(); spray.dispose(); } streak.dispose(); flood.dispose(); ballBlob.geometry.dispose(); ballCtM.geometry.dispose(); ctM.dispose(); ballCt.dispose(); trG.dispose(); trM.dispose(); dust.geometry.dispose(); dustM.dispose(); dust.dispose();
      ov.remove(); if (post) post.dispose(); envRT.dispose(); renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { /* already lost */ }
    },
  };
}

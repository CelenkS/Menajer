/**
 * Human footballer figures from a real body mesh (assets/3d/player.bin, built from the MakeHuman CC0 base mesh by
 * tools/player-mesh/build.mjs). Same interface and skeleton as render3d/body.js (17 bones, applyPose from there), so the
 * pose system and the match view do not change; the kit comes from the same per-player atlas (body.js kitAtlas),
 * looked up in the shader from the bind-pose position and the per-vertex kit masks (arm / leg / limb coordinate / eye).
 *
 *   const A = await loadAthlete('assets/3d/player.bin');
 *   const fig = createAthlete(THREE, A, { kit, gk, num, name, look, lod: 0 });   // lod 0 (9k tris) .. 2 (1.9k tris)
 *   scene.add(fig.root); applyPose(fig, P); fig.setLod(1); fig.dispose();
 *
 * The figure faces +Z with its left at +X, 1.80 m tall at scale 1 (sole at y 0). Main thread only.
 * @module render3d/athlete
 */
import { kitAtlas, ROW, AH, SHORTS_PX, BOOT_PX, GLOVE_PX, PARENT, BONES, figureLight } from './body.js';
import { STAND_Y, LEG } from './pose.js';
import { sunShade, SUNSHADE_GLSL } from './sunshade.js';

/** shirt hem on the torso (bind metres): matches the build's garment line */
export const HEM = 0.94;
let LOADING = null;
/**
 * Fetch and decode the mesh once (cached). Resolves to the decoded header + typed arrays.
 * @param {string} url
 */
export function loadAthlete(url) {
  if (LOADING) return LOADING;
  LOADING = fetch(url).then((r) => { if (!r.ok) throw new Error('player mesh ' + r.status); return r.arrayBuffer(); }).then(decodeAthlete);
  LOADING.catch(() => { LOADING = null; });
  return LOADING;
}
/** Decode player.bin (pure). @param {ArrayBuffer} buf */
export function decodeAthlete(buf) {
  const hl = new DataView(buf).getUint32(0, true); const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const base = 4 + hl; const T = { Int16Array, Int8Array, Uint8Array, Uint16Array, Uint32Array, Float32Array };
  const get = (n) => { const b = hdr.buffers[n]; if (!b) return null; const C = T[b.type]; return new C(buf.slice(base + b.off, base + b.off + b.len * C.BYTES_PER_ELEMENT)); };
  const f16 = (a) => Float32Array.from(a, (x) => x / 16384); const f8 = (a) => Float32Array.from(a, (x) => x / 127);
  const lods = [];
  for (let k = 0; get(k + 'pos'); k++) lods.push({ pos: f16(get(k + 'pos')), nor: f8(get(k + 'nor')), si: get(k + 'skinIndex'), sw: get(k + 'skinWeight'), kit: get(k + 'kit'), mA: f16(get(k + 'morphA')), mB: f16(get(k + 'morphB')), idx: get(k + 'idx') });
  const hair = {};
  for (const n of Object.keys(hdr.buffers)) { const m = /^h_(\w+)_pos$/.exec(n); if (m) hair[m[1]] = { pos: f16(get(n)), nor: f8(get(`h_${m[1]}_nor`)), s: get(`h_${m[1]}_s`), idx: get(`h_${m[1]}_idx`), mA: f16(get(`h_${m[1]}_mA`)), mB: f16(get(`h_${m[1]}_mB`)) }; }
  return { hdr, J: hdr.joints, lods, hair };
}

// ---------- skeleton ----------
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
/** Rest (pose-zero) joint positions: limbs hang straight down from the mesh's own shoulders and hips. */
function restJoints(J) {
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const R = new Array(17);
  R[B.hips] = [0, STAND_Y, 0]; R[B.spine] = J['spine-3']; R[B.chest] = J['spine-2']; R[B.neck] = J.neck; R[B.head] = J.head;
  for (const [s, l] of [['L', 'l'], ['R', 'r']]) {
    const sh = J[l + '-shoulder'], el = J[l + '-elbow'], wr = J[l + '-hand'];
    R[B['arm' + s]] = sh; R[B['fore' + s]] = [sh[0], sh[1] - len(sh, el), sh[2]]; R[B['hand' + s]] = [sh[0], sh[1] - len(sh, el) - len(el, wr), sh[2]];
    const hp = J[l + '-upper-leg']; const hx = hp[0], hz = 0;
    R[B['thigh' + s]] = [hx, STAND_Y - LEG.HJ, hz]; R[B['shin' + s]] = [hx, STAND_Y - LEG.HJ - LEG.LT, hz]; R[B['foot' + s]] = [hx, LEG.AH, hz];
  }
  return R;
}
/** Bind (mesh) joint positions and the limb directions the bones take there (A-pose arms, splayed legs). */
function bindJoints(THREE, J) {
  const P = new Array(17); const Q = Array.from({ length: 17 }, () => new THREE.Quaternion());
  P[B.hips] = [0, STAND_Y, 0]; P[B.spine] = J['spine-3']; P[B.chest] = J['spine-2']; P[B.neck] = J.neck; P[B.head] = J.head;
  const down = new THREE.Vector3(0, -1, 0); const d = new THREE.Vector3();
  const dir = (a, b, q) => q.setFromUnitVectors(down, d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize());
  for (const [s, l] of [['L', 'l'], ['R', 'r']]) {
    const sh = J[l + '-shoulder'], el = J[l + '-elbow'], wr = J[l + '-hand'], hp = J[l + '-upper-leg'], kn = J[l + '-knee'], an = J[l + '-ankle'];
    P[B['arm' + s]] = sh; P[B['fore' + s]] = el; P[B['hand' + s]] = wr; dir(sh, el, Q[B['arm' + s]]); dir(el, wr, Q[B['fore' + s]]); Q[B['hand' + s]].copy(Q[B['fore' + s]]);
    P[B['thigh' + s]] = hp; P[B['shin' + s]] = kn; P[B['foot' + s]] = an; dir(hp, kn, Q[B['thigh' + s]]); dir(kn, an, Q[B['shin' + s]]);
  }
  return { P, Q };
}

// ---------- shared geometry ----------
const GEO = new Map();
function geometry(THREE, A, k) {
  const key = 'b' + k; let g = GEO.get(key); if (g) return g;
  const L = A.lods[Math.min(k, A.lods.length - 1)]; g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(L.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(L.nor, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(L.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(Float32Array.from(L.sw, (x) => x / 255), 4));
  g.setAttribute('kit', new THREE.BufferAttribute(L.kit, 4, true));
  g.morphAttributes.position = [new THREE.BufferAttribute(L.mA, 3), new THREE.BufferAttribute(L.mB, 3)]; g.morphTargetsRelative = true;
  g.setIndex(new THREE.BufferAttribute(L.idx, 1)); g.computeBoundingSphere(); GEO.set(key, g); return g;
}
function hairGeometry(THREE, A, st) {
  const key = 'h' + st; let g = GEO.get(key); if (g) return g; const H = A.hair[st]; if (!H) return null;
  g = new THREE.BufferGeometry(); const n = H.pos.length / 3;
  g.setAttribute('position', new THREE.BufferAttribute(H.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(H.nor, 3));
  g.setAttribute('hs', new THREE.BufferAttribute(Float32Array.from(H.s, (x) => x / 255), 1));
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = B.head; sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.morphAttributes.position = [new THREE.BufferAttribute(H.mA, 3), new THREE.BufferAttribute(H.mB, 3)]; g.morphTargetsRelative = true;
  g.setIndex(new THREE.BufferAttribute(H.idx, 1)); g.computeBoundingSphere(); GEO.set(key, g); return g;
}

// ---------- shading ----------
const px = (p) => (1 - p / AH).toFixed(5);
/** GLSL: the atlas v of a pixel row */
const KIT_GLSL = (A) => {
  const J = A.J; const ax = Math.abs(J['l-ankle'][0]).toFixed(4), hx = Math.abs(J['l-upper-leg'][0]).toFixed(4);
  const el = J['l-eye'] || J.leye, mo = J.mouth;
  return `
uniform sampler2D uAtlas; uniform float uGK; uniform float uDress; uniform vec3 uHair; uniform vec4 uFace; uniform vec3 uIris;
uniform float uHairP; uniform float uHEdge[12];
varying vec3 vB; varying vec4 vK;
float hEdgeAt(float d) { float D[12] = float[12](0.0, 22.0, 38.0, 56.0, 68.0, 76.0, 84.0, 96.0, 112.0, 128.0, 150.0, 180.0);
  for (int i = 1; i < 12; i++) if (d <= D[i]) { float t = smoothstep(0.0, 1.0, (d - D[i - 1]) / (D[i] - D[i - 1])); return mix(uHEdge[i - 1], uHEdge[i], t); } return uHEdge[11]; }
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec4 atl(float u, float pxl) { vec2 uv = vec2(u, 1.0 - pxl / ${AH.toFixed(1)}); vec2 g2 = vec2(fract(u + 0.5), uv.y); return textureGrad(uAtlas, uv, dFdx(g2), dFdy(g2)); }
// region: 0 skin, 1 shirt, 2 shorts, 3 socks, 4 boots, 5 glove, 6 eye, 7 lips, 8 painted hair
vec3 kitColor(out float region) {
  vec3 p = vB; float arm = vK.x, leg = vK.y, t = vK.z * 1.6;
  float TAU = 6.2831853; region = 0.0;
  if (vK.w > 0.5) {   // eyeball: sclera, iris, pupil looking down +z
    region = 6.0; vec3 c = vec3(p.x > 0.0 ? ${el[0].toFixed(4)} : -${el[0].toFixed(4)}, ${el[1].toFixed(4)}, ${el[2].toFixed(4)});
    vec3 d = normalize(p - c); float r = length(d.xy);
    vec3 col = vec3(0.86, 0.84, 0.8); col = mix(uIris, col, smoothstep(0.36, 0.42, r)); col = mix(vec3(0.02), col, smoothstep(0.15, 0.19, r));
    return col * (d.z > 0.0 ? 1.0 : 0.3);
  }
  vec4 c4;
  if (arm > 0.5) {
    float sl = uGK > 0.5 || uDress > 0.5 ? 1.0 : 0.255;   // keeper and coach (uDress): long sleeves to the wrist
    if (t < sl) { region = 1.0; c4 = atl(0.5, ${ROW.sleeve * 256 - 7} + 14.0 * clamp(t / sl, 0.0, 1.0)); return c4.rgb; }
    if (uGK > 0.5 && t > 1.0) { region = 5.0; c4 = atl(fract(atan(p.x, p.z) / TAU), ${GLOVE_PX - 1} + 13.0 * clamp((t - 1.0) / 0.32, 0.0, 1.0)); return c4.rgb; }
    return atl(0.5, ${ROW.skin * 256}).rgb;
  }
  if (leg > 0.5) {
    float sx = p.x > 0.0 ? 1.0 : -1.0;
    if (p.y < 0.115 + 0.03 * smoothstep(-0.02, -0.08, p.z)) { region = 4.0; float u = fract(atan(p.x - sx * ${ax}, p.y - 0.045) / TAU); return atl(u, ${BOOT_PX - 1} + 13.0 * clamp((p.z + 0.07) / 0.28, 0.0, 1.0)).rgb; }
    if (t < 0.385 || uDress > 0.5) { region = 2.0; float u = fract(atan((p.x - sx * ${hx}) * sx, p.z) / TAU); return atl(u, ${SHORTS_PX + 1.5} + 11.5 * clamp(t / 0.385, 0.0, uDress > 0.5 ? 0.62 : 1.0)).rgb; }   // coach: tracksuit trousers down to the shoe (the shorts row, its side stripe running down the leg)
    if (t > 0.6) { region = 3.0; return atl(0.5, t < 0.645 ? ${ROW.sockTop * 256} : ${ROW.socks * 256} + 8.0 * fract(t * 9.0) - 4.0).rgb; }
    return atl(0.5, ${ROW.skin * 256}).rgb;
  }
  float ang = atan(p.x, p.z + 0.01); float back = 0.5 - 0.5 * cos(ang);
  float fr = max(cos(ang), 0.0); float collar = 1.522 - 0.05 * fr * fr * fr;
  bool onShirt = p.y < collar;
  if (onShirt) {
    float tv = 128.0 * clamp((min(p.y, collar) - ${HEM.toFixed(3)}) < 0.0 ? 1.0 : (1.5 - p.y) / (1.5 - ${HEM.toFixed(3)}), 0.0, 1.0);
    float top = smoothstep(0.006, 0.0, abs(p.y - collar));
    if (p.y > ${HEM.toFixed(3)}) { region = 1.0; return atl(fract(ang / TAU), mix(max(tv, 8.0), 3.0, top)).rgb; }
    region = 2.0; return atl(fract(ang / TAU), ${SHORTS_PX} + 1.5 * clamp((${HEM.toFixed(3)} - p.y) / 0.05, 0.0, 1.0)).rgb;
  }
  // head and neck: skin with brows, lips, stubble
  vec3 sk = atl(0.5, ${ROW.skin * 256}).rgb;
  if (p.y > 1.56 && p.z > 0.02) {
    float bx = abs(p.x); vec2 bq = vec2(bx - 0.036, p.y - ${(el[1] + 0.021).toFixed(4)} - 0.006 * (1.0 - smoothstep(0.01, 0.06, bx)));
    float brow = (1.0 - smoothstep(0.02, 0.028, length(bq * vec2(1.05, 5.0)))) * smoothstep(0.006, 0.012, bx) * smoothstep(0.0, 0.03, p.z - 0.07) * (0.75 + 0.25 * vnoise(p * 1400.0));
    sk = mix(sk, uHair * 0.85, brow * 0.85);
    vec2 lq = vec2(p.x / 0.025, (p.y - ${(mo[1] - 0.012).toFixed(4)}) / 0.0085);
    float lip = (1.0 - smoothstep(0.75, 1.0, length(lq))) * smoothstep(0.08, 0.11, p.z);
    if (lip > 0.0) { region = 7.0; sk = mix(sk, sk * vec3(0.78, 0.55, 0.52), lip * 0.7); }
    float jaw = smoothstep(${(mo[1] + 0.004).toFixed(4)}, ${(mo[1] - 0.012).toFixed(4)}, p.y) * smoothstep(1.535, 1.56, p.y) * smoothstep(0.0, 0.05, p.z + 0.02);
    float mus = smoothstep(${(mo[1] + 0.002).toFixed(4)}, ${(mo[1] - 0.004).toFixed(4)}, abs(p.y - ${(mo[1] + 0.006).toFixed(4)}) + 0.004) * step(abs(p.x), 0.028) * smoothstep(0.1, 0.115, p.z);
    float beard = clamp(max(jaw, mus * 0.8) * uFace.x, 0.0, 1.0) * (0.75 + 0.25 * vnoise(p * 900.0));
    sk = mix(sk, uHair * 0.7, beard * (0.55 + 0.4 * uFace.y));
  }
  // painted hair: at broadcast distance (LOD 2) the hair shell is dropped and the scalp above the same hairline takes
  // the hair colour, so short hair does not turn into a bald head
  if (uHairP > 0.5) { vec3 hc = vec3(${(A.hdr.hairC || [0, 1.7, 0.05]).map((x) => x.toFixed(4)).join(', ')});
    float e = hc.y - 0.01 + hEdgeAt(abs(atan(p.x - hc.x, p.z - hc.z)) * 57.29578); float hk = smoothstep(e - 0.003, e + 0.006, p.y);
    if (hk > 0.5) region = 8.0; sk = mix(sk, uHair * (0.75 + 0.35 * vnoise(p * 700.0)), hk); }
  return sk;
}
`;
};
/** Per-player skin undertone on top of the palette tone: olive, rosy, golden or neutral, a touch lighter or darker
 * (u in 0..1 from the player's hash). Pure apart from the Color. */
function skinUndertone(THREE, u) {
  const T = [[0.97, 1.0, 0.9], [1.05, 0.95, 0.93], [1.05, 0.99, 0.85], [1.0, 0.99, 0.97]][Math.min(3, Math.floor(u * 4))];
  const l = 0.93 + 0.14 * ((u * 7.31) % 1); return new THREE.Color(T[0] * l, T[1] * l, T[2] * l);
}
function athleteMaterial(THREE, A, tex, gk, look, faceV, dress = false) {
  const U = figureLight(THREE);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
  const uni = { uAtlas: { value: tex }, uGK: { value: gk ? 1 : 0 }, uDress: { value: dress ? 1 : 0 }, uHair: { value: new THREE.Color(look.hair || '#2E1E14') }, uFace: { value: faceV }, uIris: { value: new THREE.Color(faceV.z > 0.75 ? 0x4a6a7a : faceV.z > 0.55 ? 0x5a4630 : 0x2e1d12) }, uSkinT: { value: skinUndertone(THREE, faceV.w) },
    uHairP: { value: 0 }, uHEdge: { value: hairEdge(look.style && A.hair[look.style] ? look.style : 'short') } };
  m.userData.uni = uni;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni, { uRim: U.uRim, uAO: U.uAO, uRimS: U.uRimS, uBounce: U.uBounce }, sunShade(THREE));
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 kit; uniform float uDress;\nvarying vec3 vB; varying vec4 vK; varying vec3 vSW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = position; vK = kit;\n'
        // coach's tracksuit: looser than a playing kit (trousers a couple of cm off the leg above the shoe, the jacket a little off the torso)
        + 'if (uDress > 0.5) { float lg = step(0.5, kit.y) * smoothstep(0.12, 0.2, position.y); float tor = (1.0 - step(0.5, kit.x)) * (1.0 - step(0.5, kit.y)) * (1.0 - step(0.5, kit.w)) * step(position.y, 1.42); transformed += objectNormal * (0.017 * lg + 0.009 * tor + 0.006 * step(0.5, kit.x) * step(kit.z * 1.6, 0.98)); }')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim; uniform vec3 uRimS; uniform float uAO; uniform vec3 uBounce; uniform vec3 uSkinT; varying vec3 vSW;\n' + SUNSHADE_GLSL + KIT_GLSL(A))
      .replace('#include <map_fragment>', `float reg; vec3 kc = kitColor(reg); if (reg < 0.5 || (reg > 6.5 && reg < 7.5)) kc *= vec3(1.06, 0.98, 0.9) * uSkinT; /* skin: warmer, with the player's own undertone */
        else if (reg < 5.5) { float kl = dot(kc, vec3(0.2126, 0.7152, 0.0722)); kc = max(mix(vec3(kl), kc, 1.14), 0.0); }   /* kit: keeps its colour through the filmic curve */
        /* cloth: soft folds that read at broadcast distance (horizontal creases on the shirt, gathering at the waist and
           under the arms; vertical drape on the shorts), shading both the colour and the normal below */
        float fold = 0.0;
        if (reg > 0.5 && reg < 2.5) { vec3 fq = reg < 1.5 ? vB * vec3(7.0, 16.0, 7.0) : vB * vec3(15.0, 6.0, 15.0);
          fold = (vnoise(fq) - 0.5) * (reg < 1.5 ? 0.6 + 0.8 * smoothstep(1.2, 1.02, vB.y) : 0.9); kc *= 1.0 + 0.16 * fold; }
        diffuseColor.rgb = kc;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
        if (reg < 0.5) roughnessFactor = 0.52; else if (reg < 1.5) roughnessFactor = 0.68; else if (reg < 2.5) roughnessFactor = 0.6; else if (reg < 3.5) roughnessFactor = 0.85; else if (reg < 4.5) roughnessFactor = 0.32; else if (reg < 5.5) roughnessFactor = 0.7; else if (reg < 6.5) roughnessFactor = 0.08; else if (reg < 7.5) roughnessFactor = 0.4; else roughnessFactor = 0.62;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (reg > 0.5 && reg < 3.5) {   // knit: a fine fabric bump from the bind position (fades with distance through the derivatives)
          vec3 q = vB * 520.0; float k = vnoise(q) - 0.5; vec3 dx = dFdx(vB), dy = dFdy(vB); float fw = length(dx) + length(dy);
          float amt = 0.06 * (1.0 - smoothstep(0.0006, 0.002, fw));
          normal = normalize(normal + amt * vec3(dFdx(k), dFdy(k), 0.0) * 40.0);
          normal = normalize(normal + vec3(dFdx(fold), dFdy(fold), 0.0) * 3.0 * (1.0 - smoothstep(0.008, 0.035, fw)));   // folds, until they shrink below a pixel
        }`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n        { float sSh = sunShadeAt(vSW); reflectedLight.directDiffuse *= mix(0.12, 1.0, sSh); reflectedLight.directSpecular *= sSh; }')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float fAO = 1.0 - uAO * (1.0 - smoothstep(0.0, 0.62, vB.y));
        float armIn = vK.x > 0.5 ? 1.0 - 0.25 * smoothstep(0.1, 0.0, abs(vB.x) - 0.17) : 1.0;   // inner arm / armpit occlusion
        float fUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        reflectedLight.indirectDiffuse *= fAO * armIn * (0.6 + 0.4 * smoothstep(-0.8, 0.6, fUp)); reflectedLight.directDiffuse *= mix(1.0, fAO, 0.4);
        /* bounce: light thrown back up by the grass (the lower hemisphere, (1 - n.y) / 2), strongest low on the body; lifts
           the shaded side and the legs of a player in shade out of the mud without touching the ground's own shadows */
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * (0.5 - 0.5 * fUp) * (1.0 - 0.45 * smoothstep(0.2, 1.8, vB.y)) * armIn;
        float fFr = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        if (reg > 0.5 && reg < 3.5) reflectedLight.directDiffuse *= 1.0 + 0.45 * fFr * fFr;   /* cloth sheen: woven fabric stays bright towards the silhouette */
        /* rim (uRimS: power, white share, gain): by day a faint sky edge tinted by the cloth; at night a hard, mostly white
           backlight from the floodlights, strongest on shoulders and head, so players stand out from the grass */
        /* kept a thin edge: the band is capped to a few pixels from the silhouette (close-ups otherwise light whole
           shoulders, which face a low camera at a grazing angle), and pale albedo (white kits, already near the top of
           the curve under the floodlights) takes far less of it, so it never blooms into a glow */
        { float rimPx = (1.0 - fFr) / max(fwidth(fFr), 1e-3);
          float rimThin = 1.0 - smoothstep(1.2, 3.5, rimPx);
          float rimLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          float rimK = rimThin * (1.0 - 0.72 * smoothstep(0.25, 0.75, rimLum)) * (reg > 7.5 ? 0.4 : 1.0) * (uDress > 0.5 ? 0.5 : 1.0);   /* painted hair: matte, like the shell; the coach's matte tracksuit (and he stands off the lit pitch): half */
          /* headroom: an edge already bright in the floodlights (a bald or fair head, the top of a shoulder) takes little rim,
             else the sum crossed the bloom threshold and haloed; a dark edge against the grass keeps it (the separation) */
          float litL = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
          rimK *= 1.0 - 0.8 * smoothstep(0.16, 0.6, litL);
          totalEmissiveRadiance += uRim * pow(fFr, uRimS.x) * (0.3 + 0.7 * saturate(normal.y + 0.45)) * mix(0.25 + diffuseColor.rgb, vec3(1.0), uRimS.y) * uRimS.z * rimK; }
        if (reg < 0.5 || (reg > 6.5 && reg < 7.5)) { float sss = pow(saturate(1.0 - abs(dot(normal, normalize(vViewPosition)))), 2.0); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.5, 0.18, 0.1) * sss * 0.18; }`);
  };
  m.customProgramCacheKey = () => 'athlete-10';
  return m;
}
/** Hairline height above the eyes (m) at angle a round the head (0 front, ±π back), per style. Pure. */
export function hairEdge(st) {
  const back = st === 'long' || st === 'locks' ? -0.15 : st === 'afro' ? -0.085 : -0.075; const fr = st === 'buzz' ? 0.06 : st === 'afro' ? 0.05 : st === 'side' ? 0.052 : 0.056;
  // degrees: 0 22 38 56 68 76 84 96 112 128 150 180
  return [fr, fr + 0.002, fr - 0.004, 0.036, 0.012, -0.012, 0.004, 0.018, 0.0, -0.045, back + 0.012, back];
}
function hairMaterial(THREE, A, look, style) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.hair || '#2E1E14'), roughness: 0.62, metalness: 0 });
  const curly = style === 'afro' || style === 'locks' ? 1 : 0; const C = A.hdr.hairC || [0, 1.7, 0.05];
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCurly = { value: curly }; sh.uniforms.uEdge = { value: hairEdge(style) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float hs;\nvarying float vS; varying vec3 vHB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = hs; vHB = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uCurly; uniform float uEdge[12]; varying float vS; varying vec3 vHB;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float hn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
      float edgeAt(float d) { float D[12] = float[12](0.0, 22.0, 38.0, 56.0, 68.0, 76.0, 84.0, 96.0, 112.0, 128.0, 150.0, 180.0);
        for (int i = 1; i < 12; i++) if (d <= D[i]) { float t = smoothstep(0.0, 1.0, (d - D[i - 1]) / (D[i] - D[i - 1])); return mix(uEdge[i - 1], uEdge[i], t); } return uEdge[11]; }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float az = atan(vHB.x - ${C[0].toFixed(4)}, vHB.z - ${C[2].toFixed(4)});
        vec2 sp = uCurly > 0.5 ? vHB.xy * 900.0 + vHB.zz * 600.0 : vec2(az * 90.0, vS * 6.0);
        float strand = hn(sp) * 0.6 + hn(sp * 2.7) * 0.4;
        float e = ${(C[1] - 0.01).toFixed(4)} + edgeAt(abs(az) * 57.29578) + (strand - 0.5) * (uCurly > 0.5 ? 0.006 : 0.003);
        if (vHB.y < e) discard;
        float edgeK = smoothstep(e, e + 0.012, vHB.y);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= 0.7 + 0.5 * strand; diffuseColor.rgb *= mix(0.62, 1.0, edgeK);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.58, 0.86, strand);   /* duller sheen: fair hair caught the floodlights as a white cap */');
  };
  m.customProgramCacheKey = () => 'athlete-hair-3';
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
  return m;
}
/** Layer of the shadow-only caster meshes (enable it on the shadow camera: light.shadow.camera.layers.enable(SHADOW_LAYER)). */
export const SHADOW_LAYER = 1;
let SHM = null;
/** shared material of the shadow casters (never drawn in the view: only its depth variant is used) */
function shadowMat(THREE) { if (!SHM) SHM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); return SHM; }
/** a stable 0..1 hash of a string */
const h01 = (s, k = 1) => { let h = 2166136261 ^ k; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; };

/**
 * Create one figure. @param {any} THREE @param {any} A loadAthlete() result
 * @param {{kit:any, gk?:boolean, num?:number, name?:string, look:any, boot?:string, shadow?:boolean, lod?:number, dress?:boolean}} o dress: a coach's tracksuit (long sleeves, trousers)
 */
export function createAthlete(THREE, A, o) {
  const look = o.look || {}; let lod = o.lod ?? 0;
  const tex = new THREE.CanvasTexture(kitAtlas({ kit: o.kit, gk: o.gk, num: o.num, name: o.name, look, boot: o.boot, hi: true }));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const seed = `${o.name || ''}|${o.num ?? ''}|${look.skin || ''}|${look.hair || ''}`;
  const faceV = new THREE.Vector4(h01(seed, 3) < 0.45 ? h01(seed, 4) : 0, h01(seed, 5), h01(seed, 6), h01(seed, 9));   // beard amount, density, iris, skin undertone
  const mat = athleteMaterial(THREE, A, tex, !!o.gk, look, faceV, !!o.dress);
  const rest = restJoints(A.J); const bind = bindJoints(THREE, A.J);
  const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  bones.forEach((b, i) => { const p = PARENT[i]; const P0 = rest[i]; const Q = p >= 0 ? rest[p] : [0, 0, 0]; b.position.set(P0[0] - Q[0], P0[1] - Q[1], P0[2] - Q[2]); if (p >= 0) bones[p].add(b); });
  bones[B.hips].rotation.order = 'YXZ';
  const inv = bones.map((_, i) => new THREE.Matrix4().compose(new THREE.Vector3(...bind.P[i]), bind.Q[i], new THREE.Vector3(1, 1, 1)).invert());
  const skel = new THREE.Skeleton(bones, inv);
  const mesh = new THREE.SkinnedMesh(geometry(THREE, A, lod), mat); mesh.add(bones[0]); mesh.bind(skel, new THREE.Matrix4());
  mesh.morphTargetInfluences = [Math.max(0, h01(seed, 7) * 1.1 - 0.3), Math.max(0, h01(seed, 8) * 1.1 - 0.45)];
  mesh.receiveShadow = true; mesh.frustumCulled = false;
  const root = new THREE.Group(); root.add(mesh);
  // shadow caster: the coarsest LOD on the same skeleton, on layer 1 only (the shadow camera renders layers 0 and 1, the
  // view camera only 0; see SHADOW_LAYER), so the shadow pass never pays for the close-up mesh
  let shadowMesh = null;
  if (o.shadow !== false) {
    if (o.shadowProxy) { shadowMesh = new THREE.SkinnedMesh(geometry(THREE, A, A.lods.length - 1), shadowMat(THREE)); shadowMesh.bind(skel, new THREE.Matrix4());
      shadowMesh.morphTargetInfluences = mesh.morphTargetInfluences; shadowMesh.castShadow = true; shadowMesh.frustumCulled = false; shadowMesh.layers.set(SHADOW_LAYER); root.add(shadowMesh); }
    else mesh.castShadow = true;
  }
  const style = look.style || 'short'; let hair = null, hmat = null;
  const hg = style === 'bald' ? null : hairGeometry(THREE, A, A.hair[style] ? style : 'short');
  if (hg) { hmat = hairMaterial(THREE, A, look, style); hair = new THREE.SkinnedMesh(hg, hmat); hair.bind(skel, new THREE.Matrix4()); hair.castShadow = false; hair.morphTargetInfluences = mesh.morphTargetInfluences; hair.frustumCulled = false; root.add(hair); }
  // LOD 2 drops the hair shell (an extra draw call and ~2.6-3.2k triangles a player) for hair painted on the scalp
  const hairLod = () => { if (!hair) return; hair.visible = lod < 2 || style === 'afro'; mat.userData.uni.uHairP.value = hair.visible ? 0 : 1; };
  hairLod();
  const sc = look.tall || 1; root.scale.setScalar(sc);
  return {
    root, mesh, bones, scale: sc, hq: true,
    get lod() { return lod; },
    /** swap the body mesh detail (0 best .. 2) */
    setLod(k) { k = Math.max(0, Math.min(A.lods.length - 1, k | 0)); if (k === lod) return; lod = k; mesh.geometry = geometry(THREE, A, k); hairLod(); },
    bonePos(name, v) { return bones[B[name]].getWorldPosition(v); },
    setNumber(num) { tex.image = kitAtlas({ kit: o.kit, gk: o.gk, num, name: o.name, look, boot: o.boot, hi: true }); tex.needsUpdate = true; },
    dispose() { tex.dispose(); mat.dispose(); if (hmat) hmat.dispose(); root.removeFromParent(); },
  };
}

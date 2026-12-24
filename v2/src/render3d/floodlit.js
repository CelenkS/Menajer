/**
 * Night floodlighting as a light field: under floodlights the pitch is the bright stage and everything around it falls
 * away (the stands and the roof catch only spill, the concourse and the city are dark). Rather than many real lights,
 * stadium materials get one analytic factor per fragment from their world position: 1 on the pitch (with soft pools
 * under the four light banks), falling off with the distance outside the pitch and with height (the banks aim down).
 * Direct light is scaled by it fully, the ambient (hemisphere + environment) partly, so dark stays readable.
 *
 *   const U = floodLit(THREE); setFloodLit(U, on);          // shared uniforms (one stadium at a time)
 *   floodLitMaterial(mat);                                  // patch a MeshStandardMaterial (chains its onBeforeCompile)
 *   // GLSL: FLOODLIT_GLSL in the header, then  float f = floodAt(worldPos);  (pitch ~1, far stands ~0.2)
 *
 * Main thread. @module render3d/floodlit
 */
let U = null;
/** @param {any} THREE @returns {{uFlOn:{value:number}, uFlAmb:{value:number}, uFlSpill:{value:number}, uFlBounce:{value:number}}} shared uniforms */
export function floodLit(THREE) {
  if (!U) U = { uFlOn: { value: 0 }, uFlAmb: { value: 0.16 }, uFlSpill: { value: 0.26 }, uFlBounce: { value: 0.55 } };
  return U;
}
/** @param {any} u floodLit() @param {boolean} on night only */
export function setFloodLit(u, on) { u.uFlOn.value = on ? 1 : 0; }

/** The light field (pure maths, mirrored by floodAtJs for tests). World: three axes, x 0..105 along, z 0..68 across. */
export const FLOODLIT_GLSL = `
uniform float uFlOn; uniform float uFlAmb; uniform float uFlSpill; uniform float uFlBounce;
float flPool(vec2 p, vec2 c, float s) { vec2 d = p - c; return exp(-dot(d, d) / s); }
float floodAt(vec3 w) {
  if (uFlOn < 0.5) return 1.0;
  vec2 o = max(max(vec2(-w.x, -w.z), vec2(w.x - 105.0, w.z - 68.0)), 0.0); float d = length(o);
  // pools: the four corner banks and the two roof banks over halfway each throw a bright oval on the turf; where they
  // do not reach (the touchline between them, the corners' outer edge) the grass falls darker
  vec2 p = w.xz;
  float pool = flPool(p, vec2(22.0, 13.0), 330.0) + flPool(p, vec2(83.0, 13.0), 330.0) + flPool(p, vec2(22.0, 55.0), 330.0) + flPool(p, vec2(83.0, 55.0), 330.0)
             + 0.85 * flPool(p, vec2(52.5, 20.0), 260.0) + 0.85 * flPool(p, vec2(52.5, 48.0), 260.0);
  float f = 0.42 + 0.8 * (1.0 - exp(-1.4 * pool));
  f *= 1.0 - 0.88 * smoothstep(0.0, 11.0, d);             // spill dies quickly outside the pitch: the stands sit in the dark
  f *= 1.0 - 0.6 * smoothstep(3.0, 20.0, w.y);            // the banks aim down: high rows and the roof get almost nothing
  // spill: the edge of the beams still grazes the lower stands, so the first rows of the crowd read in a soft wash that
  // fades with distance from the pitch and up the tier (the upper tier and the roof stay dark)
  f = max(f, uFlSpill * exp(-d / 20.0) * (1.0 - 0.7 * smoothstep(2.0, 24.0, w.y)) * smoothstep(1.0, 5.0, d));
  return f;
}
// pitch bounce: the floodlit turf is a huge bright area light, and what lets a crowd read at night is the light it throws
// back up into the stands (on the faces turned to the pitch). Strongest on the first rows, fading with distance and up
// the tier; 0 on the pitch itself and by day. Added (not scaled) for materials that opt in (floodLitMaterial bounce).
float floodBounce(vec3 w) {
  if (uFlOn < 0.5) return 0.0;
  vec2 o = max(max(vec2(-w.x, -w.z), vec2(w.x - 105.0, w.z - 68.0)), 0.0); float d = length(o);
  return uFlBounce * smoothstep(0.5, 3.0, d) / (1.0 + d / 18.0) * (1.0 - 0.35 * smoothstep(4.0, 30.0, w.y));
}`;
/** JS mirror of floodBounce. @param {number} x @param {number} y @param {number} z @param {number} [k] uFlBounce */
export function floodBounceJs(x, y, z, k = 0.55) {
  const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const d = Math.hypot(Math.max(-x, x - 105, 0), Math.max(-z, z - 68, 0));
  return k * sm(0.5, 3, d) / (1 + d / 18) * (1 - 0.35 * sm(4, 30, y));
}
/** JS mirror of floodAt (tests, tools). @param {number} x @param {number} y height @param {number} z @param {number} [spill] uFlSpill */
export function floodAtJs(x, y, z, spill = 0.26) {
  const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ox = Math.max(-x, x - 105, 0), oz = Math.max(-z, z - 68, 0); const d = Math.hypot(ox, oz);
  const pl = (cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / s);
  const pool = pl(22, 13, 330) + pl(83, 13, 330) + pl(22, 55, 330) + pl(83, 55, 330) + 0.85 * pl(52.5, 20, 260) + 0.85 * pl(52.5, 48, 260);
  const f = (0.42 + 0.8 * (1 - Math.exp(-1.4 * pool))) * (1 - 0.88 * sm(0, 11, d)) * (1 - 0.6 * sm(3, 20, y));
  return Math.max(f, spill * Math.exp(-d / 20) * (1 - 0.7 * sm(2, 24, y)) * sm(1, 5, d));
}

/**
 * Patch a MeshStandardMaterial so its lighting follows the field (keeps any onBeforeCompile it already has, and a
 * later one assigned after this call is not seen: call this last). Idempotent.
 * A material with userData.floodBounce = k (the crowd, the seats) also gets k x the pitch bounce (floodBounce) as
 * extra diffuse light in the turf's lit colour.
 * @param {any} THREE @param {any} m
 */
export function floodLitMaterial(THREE, m) {
  if (!m || !m.isMeshStandardMaterial || m.userData.flood) return m;
  const bk = +m.userData.floodBounce || 0;
  m.userData.flood = true; const prev = m.onBeforeCompile; const prevKey = m.customProgramCacheKey; const u = floodLit(THREE);
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vFlW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vFlW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlW;' + FLOODLIT_GLSL)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float fl = floodAt(vFlW); reflectedLight.directDiffuse *= fl; reflectedLight.directSpecular *= fl;
        reflectedLight.indirectDiffuse *= mix(uFlAmb, 1.0, fl); reflectedLight.indirectSpecular *= mix(uFlAmb, 1.0, fl);
        ${bk ? `reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.86, 0.95, 0.8) * (${bk.toFixed(3)} * floodBounce(vFlW));` : ''} }`);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|flood' + (bk ? bk.toFixed(3) : '');
  return m;
}

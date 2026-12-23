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
/** @param {any} THREE @returns {{uFlOn:{value:number}, uFlAmb:{value:number}}} shared uniforms */
export function floodLit(THREE) {
  if (!U) U = { uFlOn: { value: 0 }, uFlAmb: { value: 0.3 } };
  return U;
}
/** @param {any} u floodLit() @param {boolean} on night only */
export function setFloodLit(u, on) { u.uFlOn.value = on ? 1 : 0; }

/** The light field (pure maths, mirrored by floodAtJs for tests). World: three axes, x 0..105 along, z 0..68 across. */
export const FLOODLIT_GLSL = `
uniform float uFlOn; uniform float uFlAmb;
float floodAt(vec3 w) {
  if (uFlOn < 0.5) return 1.0;
  vec2 o = max(max(vec2(-w.x, -w.z), vec2(w.x - 105.0, w.z - 68.0)), 0.0); float d = length(o);
  // soft pools: each bank (four corners) lights its quarter a little more; the middle is where they overlap
  vec2 p = w.xz;
  float pool = exp(-dot(p - vec2(24.0, 15.0), p - vec2(24.0, 15.0)) / 700.0) + exp(-dot(p - vec2(81.0, 15.0), p - vec2(81.0, 15.0)) / 700.0)
             + exp(-dot(p - vec2(24.0, 53.0), p - vec2(24.0, 53.0)) / 700.0) + exp(-dot(p - vec2(81.0, 53.0), p - vec2(81.0, 53.0)) / 700.0);
  float f = 0.8 + 0.28 * clamp(pool, 0.0, 1.0);
  f *= 1.0 - 0.86 * smoothstep(1.0, 26.0, d);             // spill falls off outside the pitch
  f *= 1.0 - 0.45 * smoothstep(6.0, 28.0, w.y);           // the banks aim down: high rows and the roof get less
  return f;
}`;
/** JS mirror of floodAt (tests, tools). @param {number} x @param {number} y height @param {number} z */
export function floodAtJs(x, y, z) {
  const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ox = Math.max(-x, x - 105, 0), oz = Math.max(-z, z - 68, 0); const d = Math.hypot(ox, oz);
  let pool = 0; for (const [cx, cz] of [[24, 15], [81, 15], [24, 53], [81, 53]]) pool += Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / 700);
  return (0.8 + 0.28 * Math.min(1, pool)) * (1 - 0.86 * sm(1, 26, d)) * (1 - 0.45 * sm(6, 28, y));
}

/**
 * Patch a MeshStandardMaterial so its lighting follows the field (keeps any onBeforeCompile it already has, and a
 * later one assigned after this call is not seen: call this last). Idempotent.
 * @param {any} THREE @param {any} m
 */
export function floodLitMaterial(THREE, m) {
  if (!m || !m.isMeshStandardMaterial || m.userData.flood) return m;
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
        reflectedLight.indirectDiffuse *= mix(uFlAmb, 1.0, fl); reflectedLight.indirectSpecular *= mix(uFlAmb, 1.0, fl); }`);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|flood';
  return m;
}

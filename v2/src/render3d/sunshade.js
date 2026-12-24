/**
 * Daytime stand shadow: the low sun throws the shadow of the stands and their roof across part of the pitch (the
 * sharp lit / shaded line of a sunny afternoon broadcast). The key light's shadow map only covers the play around the
 * ball, so the stands' shadow is analytic instead: a ground point is in shade when the ray toward the sun, at the
 * height of the roof edge (or the top row), lands outside the bowl's open rectangle. The same test darkens the turf
 * and the players, so a player in the shaded band is shaded too.
 *
 *   const U = sunShade(THREE); setSunShade(U, keyDir, stadium.shell, on);   // shared uniforms, set per stadium
 *   // fragment shaders: SUNSHADE_GLSL in the header, then  float sh = sunShadeAt(worldPos);  (1 lit .. 0 shaded)
 *
 * Main thread. @module render3d/sunshade
 */
let U = null;
/** @param {any} THREE @returns {{uSunD:{value:any}, uShBox:{value:any}, uShH:{value:number}, uShOn:{value:number}}} shared uniforms */
export function sunShade(THREE) {
  if (!U) U = { uSunD: { value: new THREE.Vector3(0, 1, 0) }, uShBox: { value: new THREE.Vector4(-20, 125, -20, 88) }, uShH: { value: 20 }, uShOn: { value: 0 } };
  return U;
}
/**
 * Point the shade at a stadium. @param {any} u sunShade() @param {{x:number,y:number,z:number}} dir unit vector toward
 * the sun (three axes: y up, z = match y) @param {any} shell standShell() @param {boolean} on daytime only
 */
export function setSunShade(u, dir, shell, on) {
  u.uSunD.value.set(dir.x, dir.y, dir.z);
  if (!shell) { u.uShOn.value = 0; return; }
  const roofed = shell.roof && shell.roof !== 'none';
  // the edge that casts: the roof's front edge (a little behind the stands' front) or, open, the top of the back rows
  const inset = roofed ? Math.max(0, shell.roofIn || 0) : Math.max(0, (shell.back || 20) * 0.85);
  const h = roofed ? shell.roofH || 20 : shell.top || 10;
  u.uShBox.value.set(shell.x0 - inset, shell.x1 + inset, shell.y0 - inset, shell.y1 + inset); u.uShH.value = h; u.uShOn.value = on ? 1 : 0;
}
/** One shadow factor for a world position: 1 in sun, 0 in the stands' shade (soft edge, wider with height). */
export const SUNSHADE_GLSL = `
uniform vec3 uSunD; uniform vec4 uShBox; uniform float uShH; uniform float uShOn;
float sunShadeAt(vec3 w) {
  if (uShOn < 0.5 || uSunD.y < 0.05) return 1.0;
  float t = max(uShH - w.y, 0.0) / uSunD.y; vec2 q = w.xz + uSunD.xz * t;
  float pen = 0.6 + t * 0.035;   // penumbra grows with the distance to the edge
  float ix = smoothstep(uShBox.x - pen, uShBox.x + pen, q.x) * (1.0 - smoothstep(uShBox.y - pen, uShBox.y + pen, q.x));
  float iz = smoothstep(uShBox.z - pen, uShBox.z + pen, q.y) * (1.0 - smoothstep(uShBox.w - pen, uShBox.w + pen, q.y));
  return ix * iz;
}`;
/**
 * The same test on the CPU (mirrors SUNSHADE_GLSL): 1 in sun, 0 in the stands' shade. Pure apart from reading u.
 * @param {any} u sunShade() @param {number} x @param {number} y height @param {number} z
 * @example sunShadeJs(sunShade(THREE), 52.5, 0, 34) // 1 with the shade off
 */
export function sunShadeJs(u, x, y, z) {
  const d = u.uSunD.value, b = u.uShBox.value; if (u.uShOn.value < 0.5 || d.y < 0.05) return 1;
  const ss = (a, c, v) => { const t = Math.min(1, Math.max(0, (v - a) / (c - a))); return t * t * (3 - 2 * t); };
  const t = Math.max(u.uShH.value - y, 0) / d.y; const qx = x + d.x * t, qz = z + d.z * t; const pen = 0.6 + t * 0.035;
  return ss(b.x - pen, b.x + pen, qx) * (1 - ss(b.y - pen, b.y + pen, qx)) * ss(b.z - pen, b.z + pen, qz) * (1 - ss(b.w - pen, b.w + pen, qz));
}
/**
 * Broadcast iris by day: the camera operator opens up when the shot is in the stands' shade (a shaded pitch reads as
 * shade, not as dusk), only part of the way, so the lit / shaded contrast stays. @param {number} lit 0..1 share of the
 * shot in sun @param {number} [k] gain at full shade @returns {number} exposure factor (1 in full sun)
 * @example shadeIris(0) // 1.28
 */
export function shadeIris(lit, k = 0.28) { return 1 + k * (1 - Math.min(1, Math.max(0, lit))); }

/**
 * Full-screen finish for the 3D match view, by graphics tier (render3d/quality.js): an HDR scene target (MSAA x4 on
 * 'high', x2 on 'medium'), bloom on bright highlights (floodlights, white kits in the lights), then tone mapping + sRGB (OutputPass)
 * and a light broadcast grade (contrast, saturation, vignette). 'low' renders straight to the canvas instead.
 *
 *   const post = createPost(THREE, renderer, scene, camera, tier, { night });
 *   post.render(); post.setSize(w, h, dpr); post.dispose();
 *
 * Grade values are neutral defaults (art direction may tune them); nothing here changes the palette. Main thread.
 * @module render3d/post
 */
import { EffectComposer } from '../../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../../vendor/three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from '../../vendor/three/addons/postprocessing/ShaderPass.js';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uContrast: { value: 1.06 }, uSat: { value: 1.08 }, uVig: { value: 0.22 }, uLift: { value: 0.0 }, uWarm: { value: new Float32Array([1.025, 1.0, 0.965]) },
    uShadowTint: { value: new Float32Array([1, 1, 1]) }, uHiTint: { value: new Float32Array([1, 1, 1]) } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uContrast, uSat, uVig, uLift; uniform vec3 uWarm, uShadowTint, uHiTint; varying vec2 vUv;
    void main() { vec4 c = texture2D(tDiffuse, vUv); vec3 x = c.rgb;
      x *= uWarm;   // overall white balance
      float l0 = dot(x, vec3(0.2126, 0.7152, 0.0722));
      x *= mix(uShadowTint, uHiTint, smoothstep(0.08, 0.7, l0));   // split tone: shadows / highlights
      x = mix(x, (x - 0.5) * uContrast + 0.5, smoothstep(0.0, 0.25, x)) + uLift;   // contrast without crushing the shadows to black
      float l = dot(x, vec3(0.2126, 0.7152, 0.0722)); x = mix(vec3(l), x, uSat);
      vec2 d = vUv - 0.5; x *= 1.0 - uVig * smoothstep(0.35, 0.95, length(d * vec2(1.25, 1.0)));
      gl_FragColor = vec4(clamp(x, 0.0, 1.0), c.a); }`,
};
/** Day and night presets (neutral-leaning technical defaults: white balance and contrast only, no palette choice). */
const GRADES = {
  day: { uContrast: 1.07, uSat: 1.06, uVig: 0.2, uWarm: [1.03, 1.0, 0.955], uShadowTint: [0.97, 0.99, 1.04], uHiTint: [1.02, 1.0, 0.97] },
  night: { uContrast: 1.18, uSat: 1.0, uVig: 0.55, uWarm: [0.99, 1.0, 1.02], uShadowTint: [0.88, 0.95, 1.12], uHiTint: [1.04, 1.01, 0.95] },   // floodlit: cool, deep surroundings, warm highlights, a heavier vignette
};

/**
 * @param {any} THREE @param {any} renderer @param {any} scene @param {any} camera
 * @param {{post:{bloom:boolean, smaa:boolean, grade:boolean}, name:string}} tier @param {{night?:boolean}} o
 */
export function createPost(THREE, renderer, scene, camera, tier, o = {}) {
  const P = tier.post || {};
  if (!P.bloom && !P.grade && !P.smaa) return { enabled: false, render() { renderer.render(scene, camera); }, setSize() {}, dispose() {}, bloom: null };
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: P.smaa ? 4 : 2 });
  const comp = new EffectComposer(renderer, rt);
  comp.addPass(new RenderPass(scene, camera));
  let bloom = null;
  if (P.bloom) { bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), o.night ? 0.62 : 0.18, o.night ? 0.3 : 0.55, o.night ? 0.82 : 1.0); comp.addPass(bloom); }   // night: only the light sources glow (lamps, roof strips, the LED boards); the 0.82 threshold keeps the floodlit lines and white kits crisp (at 0.62 every line wore a halo), a tight radius keeps the roof strips' glow near them (a wide one veiled the whole crowd in grey)
  comp.addPass(new OutputPass());
  let grade = null; if (P.grade) { grade = new ShaderPass(GRADE); const G = GRADES[o.night ? 'night' : 'day']; for (const k in G) { const u = grade.uniforms[k]; if (Array.isArray(G[k])) u.value = Float32Array.from(G[k]); else u.value = G[k]; } comp.addPass(grade); }
  return {
    enabled: true, bloom, grade,
    render() { comp.render(); },
    setSize(w, h, dpr) { comp.setPixelRatio(dpr); comp.setSize(w, h); },
    dispose() { comp.dispose(); rt.dispose(); if (bloom) bloom.dispose(); },
  };
}

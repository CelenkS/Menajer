/**
 * 3D stadium: turf (mowing stripes, wear), chalk lines as geometry, goals with nets that bulge, corner flags, LED ad
 * boards ("MENAJER 26", city and home club; no real sponsors), stepped stands with an instanced crowd in the clubs'
 * colours, roofs, floodlight masts and a sky dome. Low cost: a handful of merged meshes, crowd in four instanced draws.
 *
 *   const st = buildStadium(THREE, { night, lite, kits, crowd, city, boards });  scene.add(st.group);
 *   st.update(t, dt, ball);   // crowd motion, flags, net bulge
 *   st.react('goal', side);   st.dispose();
 *
 * World mapping: match (x, y, z-up) → three (x, z, y). Main thread only.
 * @module render3d/stadium
 */

const TAU = Math.PI * 2;
/** Deterministic PRNG (mulberry32). */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function arcPts(cx, cy, r, a0, a1, n) { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return o; }
/** Pitch markings as polylines in metres (same geometry as the 2D pitch). Pure. */
export function pitchLines() {
  const L = [];
  L.push([[0, 0], [105, 0], [105, 68], [0, 68], [0, 0]]); L.push([[52.5, 0], [52.5, 68]]); L.push(arcPts(52.5, 34, 9.15, 0, TAU, 72));
  for (const s of [0, 1]) { const x0 = s ? 105 : 0, d = s ? -1 : 1;
    L.push([[x0, 13.84], [x0 + d * 16.5, 13.84], [x0 + d * 16.5, 54.16], [x0, 54.16]]); L.push([[x0, 24.84], [x0 + d * 5.5, 24.84], [x0 + d * 5.5, 43.16], [x0, 43.16]]);
    const a = Math.acos(5.5 / 9.15); L.push(s ? arcPts(94, 34, 9.15, Math.PI - a, Math.PI + a, 24) : arcPts(11, 34, 9.15, -a, a, 24)); }
  for (const [cx, cy, a0] of [[0, 0, 0], [105, 0, Math.PI / 2], [105, 68, Math.PI], [0, 68, -Math.PI / 2]]) L.push(arcPts(cx, cy, 1, a0, a0 + Math.PI / 2, 8));
  return L;
}
const GX0 = -12, GX1 = 117, GY0 = -10, GY1 = 78;   // turf texture extent (m)

function turfCanvas(night, lite) {
  const W = lite ? 1024 : 2048, H = lite ? 700 : 1400; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const sx = W / (GX1 - GX0), sy = H / (GY1 - GY0); const X = (x) => (x - GX0) * sx, Y = (y) => (y - GY0) * sy;
  const A = night ? '#2E6B3B' : '#3A7A41', Bc = night ? '#285F35' : '#336E3A';
  g.fillStyle = Bc; g.fillRect(0, 0, W, H);
  const band = 105 / 18; for (let i = -3; i < 22; i++) { if (i % 2) continue; g.fillStyle = A; g.fillRect(X(i * band), 0, band * sx, H); }
  // fine cross-cut: faint perpendicular bands
  g.globalAlpha = 0.05; g.fillStyle = '#000'; for (let j = 0; j < 14; j++) if (j % 2) g.fillRect(0, Y(j * 68 / 12), W, 68 / 12 * sy); g.globalAlpha = 1;
  const r = rng(7);
  // mottling and blade speckle
  for (let i = 0; i < (lite ? 500 : 1400); i++) { const x = r() * W, y = r() * H, rr = (2 + r() * 10) * sx / 16; g.fillStyle = r() < 0.5 ? 'rgba(255,255,230,.02)' : 'rgba(0,20,0,.03)'; g.beginPath(); g.ellipse(x, y, rr * 2, rr, r() * 3, 0, TAU); g.fill(); }
  // grass blades: short strokes along the mowing direction
  for (let i = 0; i < (lite ? 30000 : 120000); i++) { const x = r() * W, y = r() * H; g.fillStyle = r() < 0.5 ? 'rgba(210,240,170,.07)' : 'rgba(0,25,5,.09)'; g.fillRect(x, y, 1, 2 + r() * 2); }
  // broad brightness drift (light falloff and uneven growth)
  for (let i = 0; i < 9; i++) { const x = r() * W, y = r() * H, rr = (0.25 + r() * 0.3) * W; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, r() < 0.5 ? 'rgba(255,255,220,.045)' : 'rgba(0,15,0,.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  const img = g.getImageData(0, 0, W, H); const d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 22; d[i] += n * 0.6; d[i + 1] += n; d[i + 2] += n * 0.5; }
  g.putImageData(img, 0, 0);
  // wear: goalmouths, penalty spots, centre circle, the assistant referees' strips
  const wear = (x, y, rx, ry, a) => { const gr = g.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), rx * sx); gr.addColorStop(0, `rgba(120,96,58,${a})`); gr.addColorStop(1, 'rgba(120,96,58,0)'); g.fillStyle = gr; g.save(); g.translate(X(x), Y(y)); g.scale(1, ry / rx); g.translate(-X(x), -Y(y)); g.beginPath(); g.arc(X(x), Y(y), rx * sx, 0, TAU); g.fill(); g.restore(); };
  for (const x of [2.5, 102.5]) { wear(x, 34, 4.5, 6, 0.5); wear(x === 2.5 ? 11 : 94, 34, 1.4, 1.4, 0.35); }
  wear(52.5, 34, 6, 4, 0.18);
  g.fillStyle = 'rgba(120,96,58,.12)'; g.fillRect(X(52.5), Y(-1.8), 52.5 * sx, 0.9 * sy); g.fillRect(X(0), Y(68.9), 52.5 * sx, 0.9 * sy);
  return c;
}

function netCanvas() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.lineTo(0, 32); g.closePath(); g.stroke();   // diamond mesh
  return c;
}

/** Board strip canvas (one long LED ribbon). panels: render/pitch.js boardPanels(). */
function boardCanvas(panels, font) {
  const pp = 34, c = document.createElement('canvas'); c.width = 15 * 8 * pp; c.height = 36; const g = c.getContext('2d');
  g.fillStyle = '#0F1C22'; g.fillRect(0, 0, c.width, c.height);
  g.font = `800 25px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const P of panels) { const px = P.i * 8 * pp;
    const gr = g.createLinearGradient(0, 0, 0, c.height); gr.addColorStop(0, P.face || '#16303A'); gr.addColorStop(1, P.face ? P.face : '#0C1A20'); g.fillStyle = gr; g.fillRect(px, 0, 8 * pp, c.height);
    if (P.text) { g.fillStyle = P.ink === '#E9F0EE' || !P.face ? (P.i % 4 === 1 ? '#F2C14E' : '#EAF2EE') : P.ink; g.fillText(P.text, px + 4 * pp, c.height / 2 + 1, 7.2 * pp); }
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(px, 0, 2, c.height); }
  return c;
}

function glowCanvas() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.15, 'rgba(255,245,220,.55)'); gr.addColorStop(0.45, 'rgba(255,235,200,.12)'); gr.addColorStop(1, 'rgba(255,235,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return c;
}

/**
 * @param {any} THREE
 * @param {{night:boolean, lite:boolean, kits:any[], crowd?:any, panels:any[], font:string, seed?:number}} o
 */
export function buildStadium(THREE, o) {
  const night = o.night !== false, lite = !!o.lite;
  const group = new THREE.Group(); const disp = [];
  const keep = (x) => { disp.push(x); return x; };
  const V = (x, y, z) => new THREE.Vector3(x, z, y);   // match → three
  const std = (p) => keep(new THREE.MeshStandardMaterial(p));

  // ---------- ground ----------
  const turf = keep(new THREE.CanvasTexture(turfCanvas(night, lite))); turf.colorSpace = THREE.SRGBColorSpace; turf.anisotropy = lite ? 4 : 8;
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(GX1 - GX0, GY1 - GY0)), std({ map: turf, roughness: 0.92 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set((GX0 + GX1) / 2, 0, (GY0 + GY1) / 2); ground.receiveShadow = true; group.add(ground);
  // outer apron (track and concourse) under the stands
  const apron = new THREE.Mesh(keep(new THREE.PlaneGeometry(420, 360)), std({ color: night ? 0x1a2024 : 0x59605f, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2; apron.position.set(52.5, -0.02, 34); group.add(apron);

  // ---------- lines ----------
  { const pos = []; const w = 0.06;
    for (const L of pitchLines()) for (let i = 0; i < L.length - 1; i++) {
      const [x0, y0] = L[i], [x1, y1] = L[i + 1]; const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1; const nx = -dy / l * w, ny = dx / l * w; const ex = dx / l * w * 0.5, ey = dy / l * w * 0.5;
      const a = [x0 - ex + nx, y0 - ey + ny], b = [x0 - ex - nx, y0 - ey - ny], c = [x1 + ex - nx, y1 + ey - ny], d = [x1 + ex + nx, y1 + ey + ny];
      const up = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0;   // (x, y) → three (x, z): CCW from above
      for (const [p, q, r] of [[a, b, c], [a, c, d]]) for (const v of up(p, q, r) ? [p, q, r] : [p, r, q]) pos.push(v[0], 0.006, v[1]);
    }
    for (const [x, y] of [[52.5, 34], [11, 34], [94, 34]]) for (let i = 0; i < 16; i++) { const a0 = i / 16 * TAU, a1 = (i + 1) / 16 * TAU; pos.push(x, 0.006, y, x + Math.cos(a1) * 0.2, 0.006, y + Math.sin(a1) * 0.2, x + Math.cos(a0) * 0.2, 0.006, y + Math.sin(a0) * 0.2); }
    for (let i = 0; i < pos.length; i += 9) { const ax = pos[i + 3] - pos[i], az = pos[i + 5] - pos[i + 2], bx = pos[i + 6] - pos[i], bz = pos[i + 8] - pos[i + 2]; if (az * bx - ax * bz < 0) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; } }
    const gl = keep(new THREE.BufferGeometry()); gl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gl.computeVertexNormals();
    const uvs = []; for (let i = 0; i < pos.length; i += 3) uvs.push(pos[i] * 0.7, pos[i + 2] * 0.7); gl.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const n = gl.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const chalk = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); const r = rng(3);
      for (let i = 0; i < 900; i++) { const v = 150 + Math.floor(r() * 90); g.fillStyle = `rgb(${v},${v + 8},${v})`; g.fillRect(r() * 128, r() * 128, 1 + r() * 3, 1 + r() * 2); } const t = keep(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
    const lm = new THREE.Mesh(gl, std({ color: 0xF2F5F1, map: chalk, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.FrontSide }));
    lm.receiveShadow = true; group.add(lm); }

  // ---------- goals ----------
  const postM = std({ color: 0xF4F6F4, roughness: 0.35, metalness: 0.1 });
  const netTex = keep(new THREE.CanvasTexture(netCanvas())); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.anisotropy = 4;
  const netM = std({ map: netTex, color: 0xE8ECEA, alphaTest: 0.35, transparent: false, side: THREE.DoubleSide, roughness: 1 });
  const nets = [];
  for (const s of [0, 1]) {
    const gx = s ? 105 : 0, d = s ? 1 : -1; const g = new THREE.Group(); group.add(g);
    const cyl = (len, r) => keep(new THREE.CylinderGeometry(r, r, len, 12));
    for (const y of [34 - 3.66, 34 + 3.66]) { const p = new THREE.Mesh(cyl(2.44 + 0.06, 0.06), postM); p.position.copy(V(gx + d * 0.06, y, 1.25)); p.castShadow = true; g.add(p); }
    const bar = new THREE.Mesh(cyl(7.32 + 0.12, 0.06), postM); bar.rotation.x = Math.PI / 2; bar.position.copy(V(gx + d * 0.06, 34, 2.44)); bar.castShadow = true; g.add(bar);
    // back frame (thin, grey)
    const fm = std({ color: 0x9AA4A2, roughness: 0.6 }); const D = 2.2, DT = 1.2, HB = 2.0;
    for (const y of [34 - 3.66, 34 + 3.66]) { const sp = new THREE.Mesh(cyl(Math.hypot(DT, 0.44), 0.025), fm); sp.position.copy(V(gx + d * DT / 2, y, (2.44 + HB) / 2)); sp.rotation.z = Math.atan2(d * DT, 0.44); g.add(sp);
      const bk = new THREE.Mesh(cyl(Math.hypot(D - DT, HB), 0.025), fm); bk.position.copy(V(gx + d * (DT + D) / 2, y, HB / 2)); bk.rotation.z = Math.atan2(d * (D - DT), HB); g.add(bk); }
    // net: roof, back (deformable) and sides
    const mk = (w, h, nx, ny, f, rx, ry) => { const geo = keep(new THREE.PlaneGeometry(w, h, nx, ny)); const pa = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pa.count; i++) { const u = uv.getX(i), v = uv.getY(i); const p = f(u, v); pa.setXYZ(i, p.x, p.y, p.z); uv.setXY(i, u * rx, v * ry); } geo.computeVertexNormals(); return geo; };
    const back = mk(1, 1, 30, 10, (u, v) => { const x = gx + d * (DT + (D - DT) * (1 - v)), z = HB * v; return V(x, 34 - 3.66 + 7.32 * u, z); }, 30, 10);
    back.userData.base = Float32Array.from(back.attributes.position.array);
    const roof = mk(1, 1, 30, 4, (u, v) => V(gx + d * DT * (1 - v), 34 - 3.66 + 7.32 * u, 2.44 - 0.44 * (1 - v)), 30, 5);
    const topZ = (x) => (x <= DT ? 2.44 - 0.44 * x / DT : HB * (D - x) / (D - DT));
    const sideG = (y) => mk(1, 1, 8, 8, (u, v) => { const x = u * D; return V(gx + d * x, y, v * topZ(x)); }, 8, 8);
    for (const geo of [back, roof, sideG(34 - 3.66), sideG(34 + 3.66)]) { const m = new THREE.Mesh(geo, netM); m.castShadow = !lite; g.add(m); }
    nets.push({ s, gx, d, back, bulge: 0, by: 34, bz: 1, t: 0 });
  }

  // ---------- corner flags ----------
  const flags = [];
  { const poleG = keep(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6)); const poleM = std({ color: 0xEDEFEE, roughness: 0.5 });
    const flagM = std({ color: night ? 0xF2B33D : 0xF2B33D, side: THREE.DoubleSide, roughness: 0.8, emissive: 0x332200 });
    for (const [x, y] of [[0, 0], [105, 0], [0, 68], [105, 68]]) { const p = new THREE.Mesh(poleG, poleM); p.position.copy(V(x, y, 0.75)); p.castShadow = true; group.add(p);
      const fg = keep(new THREE.PlaneGeometry(0.42, 0.3, 6, 1)); fg.translate(0.21, 0, 0); const f = new THREE.Mesh(fg, flagM); f.position.copy(V(x, y, 1.35)); f.castShadow = true; group.add(f); flags.push({ f, base: Float32Array.from(fg.attributes.position.array), ph: x * 0.1 + y }); } }

  // ---------- ad boards ----------
  const bTex = keep(new THREE.CanvasTexture(boardCanvas(o.panels, o.font))); bTex.colorSpace = THREE.SRGBColorSpace; bTex.anisotropy = 8; bTex.wrapS = THREE.RepeatWrapping;
  const boardM = std({ map: bTex, emissiveMap: bTex, emissive: 0xffffff, emissiveIntensity: night ? 0.85 : 0.35, roughness: 0.5 });
  const backM = std({ color: 0x14191c, roughness: 0.9 });
  const board = (x0, y0, x1, y1, rep, off) => {
    const len = Math.hypot(x1 - x0, y1 - y0); const geo = keep(new THREE.PlaneGeometry(len, 0.9)); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, off + uv.getX(i) * rep);
    const m = new THREE.Mesh(geo, boardM); m.position.copy(V((x0 + x1) / 2, (y0 + y1) / 2, 0.47)); m.lookAt(V((x0 + x1) / 2 - (y1 - y0), (y0 + y1) / 2 + (x1 - x0), 0.47)); group.add(m);
    const b = new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.95, 0.12)), backM); b.position.copy(m.position); b.quaternion.copy(m.quaternion); b.translateZ(-0.07); b.castShadow = !lite; group.add(b); return m;
  };
  board(-6, -4.5, 111, -4.5, 117 / 120, 0); board(111, 72.5, -6, 72.5, 117 / 120, 0.31);
  board(-5, 74, -5, -6, 80 / 120, 0.6); board(110, -6, 110, 74, 80 / 120, 0.12);

  // ---------- dugouts (near touchline, either side of halfway): a low shell with a smoked roof and two rows of seats ----------
  { const shell = std({ color: night ? 0x23292d : 0x5f6766, roughness: 0.7 }); const glass = std({ color: 0x9fb3bb, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });
    const seat = std({ color: 0x1d2a30, roughness: 0.6 });
    for (const [cx, k] of [[42.5, 0], [62.5, 1]]) {
      const g = new THREE.Group(); g.position.copy(V(cx, 70.8, 0));
      const back = new THREE.Mesh(keep(new THREE.BoxGeometry(9, 1.5, 0.12)), shell); back.position.set(0, 0.75, 1.1); g.add(back);
      for (const sx of [-4.5, 4.5]) { const side = new THREE.Mesh(keep(new THREE.BoxGeometry(0.1, 1.5, 2.2)), shell); side.position.set(sx, 0.75, 0); g.add(side); }
      const roof = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.15, 1.15, 9, 16, 1, true, -Math.PI / 2, Math.PI)), glass); roof.rotation.z = Math.PI / 2; roof.scale.set(1, 1, 0.95); roof.position.set(0, 1.45, 0); g.add(roof);
      for (let r = 0; r < 2; r++) { const b = new THREE.Mesh(keep(new THREE.BoxGeometry(8.4, 0.12, 0.42)), seat); b.position.set(0, 0.45 + r * 0.25, 0.1 + r * 0.5); g.add(b); }
      const stripe = new THREE.Mesh(keep(new THREE.BoxGeometry(9, 0.08, 0.13)), std({ color: new THREE.Color(o.kits[k].main), roughness: 0.5 })); stripe.position.set(0, 1.42, 1.12); g.add(stripe);
      group.add(g);
    } }

  // ---------- stands ----------
  // a stand: stepped tiers along local x, rising away from the pitch (+z local). Built as one merged geometry.
  const seatHome = new THREE.Color(o.kits[0].main).lerp(new THREE.Color(0x1b2226), 0.55);
  const concrete = new THREE.Color(night ? 0x2b3337 : 0x7d8584);
  const standM = std({ vertexColors: true, roughness: 0.95 });
  const crowdSpots = [];   // [x, y(height), z, standIdx, away]
  function stand(len, tiers, place, idx, opt = {}) {
    const P = [], C = [], N = []; const col = (c) => { for (let i = 0; i < 6; i++) C.push(c.r, c.g, c.b); };
    const quad = (a, b, c, d, nrm, cl) => { for (const p of [a, b, c, a, c, d]) P.push(...p); for (let i = 0; i < 6; i++) N.push(...nrm); col(cl); };
    for (const T of tiers) {
      for (let r = 0; r < T.rows; r++) {
        const y0 = T.h + r * T.rise, z0 = T.z + r * T.depth; const y1 = y0 + T.rise, z1 = z0 + T.depth;
        const sh = 1 - 0.6 * Math.max(0, Math.min(1, ((T.z + r * T.depth) / (tiers[tiers.length - 1].z + tiers[tiers.length - 1].rows * tiers[tiers.length - 1].depth) - 0.45) / 0.5)); const seat = seatHome.clone().multiplyScalar((r % 2 ? 0.85 : 1) * sh);
        quad([-len / 2, y0, z0], [len / 2, y0, z0], [len / 2, y1, z0], [-len / 2, y1, z0], [0, 0, -1], concrete);   // riser
        quad([-len / 2, y1, z0], [len / 2, y1, z0], [len / 2, y1, z1], [-len / 2, y1, z1], [0, 1, 0], seat);         // tread
        const step = lite ? 1.1 : 0.62;
        for (let x = -len / 2 + 0.6; x < len / 2 - 0.6; x += step) crowdSpots.push([x, y1, z0 + T.depth * 0.55, idx, opt.away ? opt.away(x, r, T) : false, place, (T.z + r * T.depth) / (tiers[tiers.length - 1].z + tiers[tiers.length - 1].rows * tiers[tiers.length - 1].depth)]);
      }
      // fascia under the next tier and the back wall
      const top = T.h + T.rows * T.rise, back = T.z + T.rows * T.depth;
      quad([-len / 2, T.h - 0.01, T.z], [len / 2, T.h - 0.01, T.z], [len / 2, Math.max(0, T.h - 3), T.z], [-len / 2, Math.max(0, T.h - 3), T.z], [0, 0, -1], concrete.clone().multiplyScalar(0.6));
      quad([-len / 2, top, back], [len / 2, top, back], [len / 2, top + 3, back], [-len / 2, top + 3, back], [0, 0, -1], concrete.clone().multiplyScalar(0.7));
    }
    const geo = keep(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    const m = new THREE.Mesh(geo, standM); place(m); m.receiveShadow = false; group.add(m);
    // roof: a slab over the stand, front edge lit at night
    const last = tiers[tiers.length - 1]; const backZ = last.z + last.rows * last.depth, topY = last.h + last.rows * last.rise + 3;
    const roofM = std({ color: night ? 0x262d31 : 0x9aa2a0, roughness: 0.7, side: THREE.DoubleSide });
    const rf = new THREE.Mesh(keep(new THREE.BoxGeometry(len + 2, 0.5, backZ - tiers[0].z + 4)), roofM); rf.position.set(0, topY + 1.2, (backZ + tiers[0].z - 4) / 2 + 1); rf.rotation.x = -0.06;
    const roofG = new THREE.Group(); roofG.add(rf);
    if (night) { const lm = new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.18, 0.3)), std({ color: 0x8a8f92, emissive: 0xfff4dc, emissiveIntensity: 1.3 })); lm.position.set(0, topY + 0.75, tiers[0].z - 2.5); roofG.add(lm); }
    // back wall up to the roof
    const wall = new THREE.Mesh(keep(new THREE.BoxGeometry(len + 2, topY + 1.5, 0.6)), std({ color: night ? 0x1d2326 : 0x6f7775, roughness: 0.9 })); wall.position.set(0, (topY + 1.5) / 2, backZ + 0.4); roofG.add(wall);
    place(roofG); group.add(roofG);
    return m;
  }
  const lower = { h: 1.4, z: 0, rows: lite ? 16 : 22, rise: 0.42, depth: 0.82 };
  const upper = { h: 14.5, z: 21, rows: lite ? 12 : 17, rise: 0.56, depth: 0.85 };
  const awayFill = o.crowd ? o.crowd.awayFill ?? 0.6 : 0.6;
  // long sides (far: y < 0, facing +y; near: y > 68) and the ends (x < 0, x > 105)
  const placeFar = (m) => { m.position.set(52.5, 0, -9); m.rotation.y = Math.PI; };
  const placeNear = (m) => { m.position.set(52.5, 0, 77); };
  const placeL = (m) => { m.position.set(-11, 0, 34); m.rotation.y = -Math.PI / 2; };
  const placeR = (m) => { m.position.set(116, 0, 34); m.rotation.y = Math.PI / 2; };
  stand(128, [lower, upper], placeFar, 0);
  stand(128, [lower, upper], placeNear, 1);
  stand(84, [Object.assign({}, lower, { rows: lite ? 18 : 26 })], placeL, 2, { away: (x, r) => x > 42 - 84 * Math.min(0.5, 0.18 + 0.4 * awayFill) && r < 20 });
  stand(84, [Object.assign({}, lower, { rows: lite ? 18 : 26 })], placeR, 3);
  // corner fillers: dark blocks so the bowl reads closed
  { const cm = std({ color: night ? 0x161b1e : 0x5d6463, roughness: 1 });
    for (const [x, y, ry] of [[-16, -14, Math.PI / 4], [121, -14, -Math.PI / 4], [-16, 82, -Math.PI / 4], [121, 82, Math.PI / 4]]) { const b = new THREE.Mesh(keep(new THREE.BoxGeometry(22, 27, 10)), cm); b.position.copy(V(x, y, 13.5)); b.rotation.y = ry; group.add(b); } }

  // ---------- crowd (instanced) ----------
  const fill = o.crowd ? Math.max(0.05, Math.min(1, o.crowd.fill ?? 0.8)) : 0.8;
  const fig = (() => {
    // a seated/standing fan as a person: shoulders-and-torso block (shirt colour, per instance), a round head (skin, from
    // the instance's position hash) with hair on top. 32 triangles; the part id goes to the shader as an attribute.
    const torso = new THREE.BoxGeometry(0.4, 0.42, 0.24).translate(0, 0.36, 0); { const p = torso.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.3) p.setX(i, p.getX(i) * 0.78); }   // narrower at the waist
    const parts = [[torso, 0], [new THREE.IcosahedronGeometry(0.115, 0).scale(1, 1.12, 1).translate(0, 0.71, 0.01), 1]];
    const pos = [], nrm = [], idx = [], part = []; let base = 0;
    for (const [g0, pid] of parts) { const p = g0.attributes.position.array, n = g0.attributes.normal.array; for (let i = 0; i < p.length; i++) { pos.push(p[i]); nrm.push(n[i]); }
      for (let i = 0; i < p.length / 3; i++) part.push(pid === 1 && p[i * 3 + 1] > 0.745 ? 2 : pid);
      if (g0.index) for (const i of g0.index.array) idx.push(i + base); else for (let i = 0; i < p.length / 3; i++) idx.push(i + base); base += p.length / 3; g0.dispose(); }
    const geo = keep(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); geo.setIndex(idx); return geo; })();
  const crowdU = { uTime: { value: 0 }, uHype: { value: 0.1 }, uWave: { value: -1 }, uSideHype: { value: new THREE.Vector2(0, 0) } };
  const crowdM = std({ roughness: 0.9 });
  crowdM.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, crowdU);
    sh.vertexShader = 'uniform float uTime; uniform float uHype; uniform float uWave; uniform vec2 uSideHype; attribute float aPart;\n' + sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      { vec3 ipc = vec3(instanceMatrix[3]); float hh = fract(sin(dot(ipc.xz, vec2(7.13, 3.71))) * 9631.7);
        vec3 skin = mix(vec3(0.95, 0.76, 0.62), vec3(0.34, 0.21, 0.13), hh * hh);
        vec3 hair = mix(vec3(0.05, 0.04, 0.035), vec3(0.42, 0.3, 0.17), step(0.82, fract(hh * 13.7)));
        if (aPart > 1.5) vColor.xyz = hair * 0.8; else if (aPart > 0.5) vColor.xyz = skin * 0.72; }`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(instanceMatrix[3]); vec4 wp4 = modelMatrix * vec4(ip, 1.0);
      float ph = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
      float hy = uHype + (ph > 0.5 ? uSideHype.x : uSideHype.y);
      float jump = hy * max(0.0, sin(uTime * (6.0 + ph * 5.0) + ph * 6.283)) * 0.32;
      float ang = atan(wp4.z - 34.0, wp4.x - 52.5); float wv = uWave < 0.0 ? 0.0 : exp(-pow(mod(ang - uWave + 3.14159, 6.28318) - 3.14159, 2.0) * 30.0);
      float stand = clamp(hy * 1.6 + wv, 0.0, 1.0);
      transformed.y *= 1.0 + 0.45 * stand; transformed.y += jump + wv * 0.45 + 0.025 * sin(uTime * 1.3 + ph * 40.0);`);
  };
  const crowdMeshes = [];
  { const r = rng(o.seed || 11); const home = [o.kits[0].main, o.kits[0].sec || '#ffffff']; const away = [o.kits[1].main, o.kits[1].sec || '#ffffff'];
    const neutral = ['#2b2f36', '#3d4450', '#5a5148', '#20242a', '#6b6f74', '#1e3a5f', '#4a2f2f', '#d9d6cf'];
    const per = [[], [], [], []];
    for (const s of crowdSpots) if (r() < fill * (s[4] ? 1 : 1)) per[s[3]].push(s);
    const c = new THREE.Color(); const M = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler(); const sc = new THREE.Vector3(); const pv = new THREE.Vector3();
    per.forEach((L, k) => {
      if (!L.length) return; const im = new THREE.InstancedMesh(fig, crowdM, L.length);
      L.forEach((s, i) => { const pal = s[4] ? away : home; const u = r();
        c.set(u < 0.42 ? pal[0] : u < 0.55 ? pal[1] : neutral[Math.floor(r() * neutral.length)]); c.multiplyScalar((0.62 + r() * 0.3) * (1 - 0.45 * Math.max(0, Math.min(1, (s[6] - 0.5) / 0.5))));   // the roof shades the back rows
        e.set(0, (r() - 0.5) * 0.4, 0); q.setFromEuler(e); const k2 = 0.9 + r() * 0.2; sc.set(k2, k2 * (0.95 + r() * 0.1), k2); pv.set(s[0] + (r() - 0.5) * 0.12, s[1], s[2]); M.compose(pv, q, sc);
        im.setMatrixAt(i, M); im.setColorAt(i, c); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      L[0][5](im); im.frustumCulled = true; im.computeBoundingSphere(); group.add(im); crowdMeshes.push(im);
    });
  }

  // ---------- floodlight masts ----------
  const glows = [];
  { const mastM = std({ color: 0x5b6468, roughness: 0.6, metalness: 0.3 }); const headM = std({ color: 0xffffff, emissive: night ? 0xfff7e6 : 0x222222, emissiveIntensity: night ? 3 : 0.2 });
    const glowT = night ? keep(new THREE.CanvasTexture(glowCanvas())) : null;
    for (const [x, y] of [[-22, -20], [127, -20], [-22, 88], [127, 88]]) {
      const h = 48; const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.5, 1.1, h, 8)), mastM); m.position.copy(V(x, y, h / 2)); group.add(m);
      const head = new THREE.Mesh(keep(new THREE.BoxGeometry(9, 5, 0.6)), headM); head.position.copy(V(x, y, h + 2)); head.lookAt(V(52.5, 34, 0)); group.add(head);
      if (glowT) { const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowT, color: 0xfff1d8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));
        sp.scale.set(30, 30, 1); sp.position.copy(V(x, y, h + 2)); sp.renderOrder = 2; group.add(sp); glows.push(sp); }
    } }

  // ---------- sky ----------
  { const top = new THREE.Color(night ? 0x081322 : 0x3f73b3), hor = new THREE.Color(night ? 0x2c4258 : 0xbfd6ea);   // night: deep blue, a floodlit haze low down
    const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(700, 24, 12)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: top }, hor: { value: hor } },
      vertexShader: 'varying vec3 vp; void main(){ vp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vp; void main(){ float h = clamp(normalize(vp).y * 1.3, 0.0, 1.0); gl_FragColor = vec4(mix(hor, top, pow(h, 0.6)), 1.0);\n#include <colorspace_fragment>\n}' })));
    sky.position.set(52.5, 0, 34); group.add(sky); }

  const hype = { base: 0.08, v: 0.08, side: [0, 0], wave: -1, waveT: 0 };
  return {
    group, crowdMeshes,
    /** Per-frame cosmetic motion: crowd, flags, net bulge where the ball meets the net. */
    update(t, dt, ball) {
      crowdU.uTime.value = t; hype.v += (hype.base - hype.v) * Math.min(1, dt * 0.35); crowdU.uHype.value = Math.max(0, hype.v);
      hype.side[0] *= Math.exp(-dt * 0.3); hype.side[1] *= Math.exp(-dt * 0.3); crowdU.uSideHype.value.set(hype.side[0], hype.side[1]);
      if (hype.wave >= 0) { hype.waveT += dt; crowdU.uWave.value = (hype.wave + hype.waveT * 0.55) % TAU; if (hype.waveT > 24) { hype.wave = -1; crowdU.uWave.value = -1; } }
      for (const F of flags) { const pa = F.f.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const x = F.base[i * 3]; pa.setZ(i, Math.sin(t * 5 + F.ph + x * 9) * 0.05 * x / 0.42 * 2); } pa.needsUpdate = true; }
      for (const N of nets) {
        const inside = ball && (N.s ? ball.x > 105.05 : ball.x < -0.05) && Math.abs(ball.y - 34) < 3.8 && ball.z < 2.5;
        if (inside) { const depth = Math.abs(ball.x - N.gx); if (depth > 0.9) { N.bulge = Math.max(N.bulge, Math.min(0.55, (depth - 0.9) * 0.6 + 0.25)); N.by = ball.y; N.bz = ball.z; } }
        if (N.bulge > 0.002 || N.t > 0) {
          N.bulge *= Math.exp(-dt * 1.6); const pa = N.back.attributes.position, B0 = N.back.userData.base;
          for (let i = 0; i < pa.count; i++) { const y = B0[i * 3 + 2], z = B0[i * 3 + 1]; const d2 = (y - N.by) ** 2 + (z - N.bz) ** 2 * 1.6; const k = N.bulge * Math.exp(-d2 / 2.2); pa.setX(i, B0[i * 3] + N.d * k); }
          pa.needsUpdate = true; N.t = N.bulge > 0.002 ? 1 : 0;
        }
      }
    },
    /** Crowd reaction: 'goal' (side scoring), 'chance', 'wave', 'tension' (0..1). */
    react(k, side, amt) {
      if (k === 'goal') { hype.v = 1.1; if (side === 0 || side === 1) hype.side[side ? 1 : 0] = 0.9; }
      else if (k === 'chance' || k === 'save' || k === 'miss') hype.v = Math.max(hype.v, 0.6);
      else if (k === 'kickoff') hype.v = Math.max(hype.v, 0.5);
      else if (k === 'wave' && hype.wave < 0) { hype.wave = 0; hype.waveT = 0; }
      else if (k === 'tension') hype.base = 0.08 + 0.25 * Math.max(0, Math.min(1, amt || 0));
    },
    dispose() { for (const d of disp) d.dispose && d.dispose(); for (const m of crowdMeshes) m.dispose(); group.removeFromParent(); },
  };
}

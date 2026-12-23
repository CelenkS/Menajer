/**
 * Procedural bust portrait: flat illustration with soft shading (no likeness of anyone).
 * Pure string builder (no DOM) so it can be unit-tested; ui.js wraps it into an element.
 * Look shape (all optional): { skin, hairc, hair, beard, beardc, shape, brow, glasses, age }.
 * Old saves used hair 'short'|'curly'|'long' and beard 'stub'|'full'|'mous': mapped by normLook().
 */
function hash(x) { let v = 2166136261; for (const c of String(x)) { v ^= c.charCodeAt(0); v = Math.imul(v, 16777619); } return v >>> 0; }
function rng(seed) { let a = hash(seed); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
function shade(hx, f) { const c = String(hx).replace('#', '').match(/../g).map((x) => parseInt(x, 16)); return `#${c.map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f).toString(16).padStart(2, '0')).join('')}`; }
const n = (v) => Math.round(v * 100) / 100;

export const SKIN = ['#F3D2B8', '#E8BE9C', '#D9A47F', '#C68C63', '#A8704A', '#8A5636', '#6B4029', '#4E2E1E'];
export const HAIRC = ['#1B1512', '#2E211A', '#4A3324', '#6E4A2F', '#9A6B3F', '#C9A46A', '#5A5552', '#B8B2AA'];
export const HAIRS = ['buzz', 'crew', 'side', 'slick', 'quiff', 'crop', 'fade', 'curlys', 'afro', 'wavy', 'bun', 'reced', 'bald', 'baldsides', 'pomp', 'braids'];
export const BEARDS = ['none', 'stub', 'stub2', 'box', 'full', 'long', 'goatee', 'strap', 'mous', 'vandyke', 'horse', 'mutton'];
export const SHAPES = ['oval', 'square', 'long'];
export const HAIR_TR = { buzz: 'Kazınmış', crew: 'Asker tıraşı', side: 'Yandan ayrık', slick: 'Geriye taranmış', quiff: 'Kabarık perçem', crop: 'Kısa dağınık', fade: 'Üstü uzun', curlys: 'Kısa kıvırcık', afro: 'Afro', wavy: 'Dalgalı', bun: 'Topuz', reced: 'Açılmış', bald: 'Kel', baldsides: 'Yanları var', pomp: 'Pompadur', braids: 'Örgülü' };
export const BEARD_TR = { none: 'Sakalsız', stub: 'Hafif kirli', stub2: 'Kirli sakal', box: 'Kısa sakal', full: 'Sakallı', long: 'Uzun sakal', goatee: 'Keçi sakalı', strap: 'Çene hattı', mous: 'Bıyık', vandyke: 'Bıyık ve keçi', horse: 'Nal bıyık', mutton: 'Favori' };
export const SHAPE_TR = { oval: 'Oval', square: 'Köşeli', long: 'Uzun' };
/** Eye colours a chosen look can set (look.eyes = index); without it the colour comes from the seed as before. */
export const IRIS = ['#3B2416', '#5A3A22', '#7A6234', '#4F7F5A', '#3F6E9A', '#6E7A82'];
export const IRIS_TR = ['Koyu kahve', 'Kahverengi', 'Ela', 'Yeşil', 'Mavi', 'Gri'];
/** Clothes (look.outfit): knit is the classic jumper every face had before; suit and tracksuit are new. */
export const OUTFITS = ['knit', 'suit', 'track'];
export const OUTFIT_TR = { knit: 'Kazak', suit: 'Takım elbise', track: 'Eşofman' };
/** Clothes colours (look.outfitc = index; -1 or none = the club's colours). */
export const OUTFITC = ['#1D2740', '#2A2E35', '#5A2230', '#24473A', '#666B74', '#E6E1D6', '#1F5AA6', '#9A7A3A'];
export const OUTFITC_TR = ['Lacivert', 'Antrasit', 'Bordo', 'Koyu yeşil', 'Gri', 'Krem', 'Mavi', 'Hardal'];
const HAIR_ALIAS = { short: 'crew', curly: 'curlys', long: 'wavy' };
const BEARD_ALIAS = { stubble: 'stub' };

/** Map any stored look (old or new keys) onto the current option set. */
export function normLook(o = {}) {
  const x = { ...o };
  if (typeof x.hair === 'string') { x.hair = HAIR_ALIAS[x.hair] || x.hair; if (!HAIRS.includes(x.hair)) x.hair = 'crew'; }
  if (typeof x.beard === 'string') { x.beard = BEARD_ALIAS[x.beard] || x.beard; if (!BEARDS.includes(x.beard)) x.beard = 'none'; }
  if (x.shape != null && !SHAPES.includes(x.shape)) x.shape = 'oval';
  return x;
}

/** Generated people (world face params) -> look. Deterministic per person. */
export function lookOf(pv) {
  if (pv?.ext?.look) return normLook(pv.ext.look);
  const f = pv?.face; if (!f) return { age: pv?.age };
  const hv = hash(`L${f.seed ?? pv.id}`);
  const skin = Math.max(0, Math.min(7, Math.round((f.skin ?? 2) * 7 / 5)));
  const dark = (f.skin ?? 0) >= 4; const age = pv.age || 0;
  const styles = dark ? ['buzz', 'afro', 'curlys', 'fade', 'crew', 'braids', 'buzz', 'crop', 'curlys', 'fade', 'bald', 'afro'] : ['crew', 'side', 'fade', 'buzz', 'curlys', 'wavy', 'crop', 'slick', 'quiff', 'side', 'pomp', 'bun'];
  let hair = styles[(f.hair ?? 0) % styles.length];
  if (f.bald) hair = ['bald', 'baldsides', 'reced'][hv % 3];
  else if (age >= 33 && hv % 5 === 0) hair = 'reced';
  let hairc = [0, 2, 4, 5][f.hairColor ?? 0] ?? 1; if (dark) hairc = 0; if (age >= 34 && (f.hair ?? 0) % 2) hairc = 6;
  const b = f.beard ?? 0;
  const beard = b === 0 ? 'none' : b === 1 ? ['stub', 'stub2', 'stub', 'goatee', 'mous', 'stub2'][(hv >>> 3) % 6] : ['full', 'box', 'vandyke', 'goatee', 'long', 'horse', 'strap', 'mutton', 'full', 'box'][(hv >>> 3) % 10];
  const look = { skin, hair, hairc, beard, age };
  if (age >= 36 && hairc < 6 && (hv >>> 7) % 4 === 0) look.beardc = 6;
  return look;
}

/** Head outline, jaw curve and chin height for the face shape. */
function headGeo(W, shape) {
  const L = 50 - W, R = 50 + W;
  if (shape === 'square') return { L, R, W, chin: 68.6,
    head: `M${L} 40C${L} 22 ${R} 22 ${R} 40V51C${R} 60 ${R - 3} 65 57 67.6Q50 69.6 43 67.6C${L + 3} 65 ${L} 60 ${L} 51Z`,
    jaw: `M${L} 41V51C${L} 60 ${L + 3} 65 43 67.6Q50 69.6 57 67.6C${R - 3} 65 ${R} 60 ${R} 51V41` };
  if (shape === 'long') return { L, R, W, chin: 70,
    head: `M${L} 40C${L} 21 ${R} 21 ${R} 40V49C${R} 63 57.5 70 50 70S${L} 63 ${L} 49Z`,
    jaw: `M${L} 41V49C${L} 63 42.5 70 50 70S${R} 63 ${R} 49V41` };
  return { L, R, W, chin: 68,
    head: `M${L} 40C${L} 22 ${R} 22 ${R} 40V48C${R} 62 58 68 50 68S${L} 62 ${L} 48Z`,
    jaw: `M${L} 41V48C${L} 62 42 68 50 68S${R} 62 ${R} 48V41` };
}

// ---------- hair ----------
function hairline(kind, L, R) {
  const sb = `L${R + 0.2} 44L${R - 2.6} 43`, sbL = `L${L + 2.6} 43L${L + 0.2} 44Z`;
  if (kind === 'm') return `${sb}L${R - 3} 37C${R - 3.6} 31 ${R - 6.4} 27.6 ${R - 8.8} 28.2C${R - 11} 29 55 31.6 50 32.6C45 31.6 ${L + 11} 29 ${L + 8.8} 28.2C${L + 6.4} 27.6 ${L + 3.6} 31 ${L + 3} 37${sbL}`;
  if (kind === 'high') return `${sb}L${R - 3.2} 36C${R - 5} 31 56 31.8 50 31.8C44 31.8 ${L + 5} 31 ${L + 3.2} 36${sbL}`;
  if (kind === 'part') return `${sb}L${R - 3} 37C${R - 3.6} 34.2 ${R - 7} 34.6 ${R - 11} 35.2C${R - 17} 36 ${L + 12} 33.6 ${L + 8} 32.4C${L + 5.5} 31.8 ${L + 3.2} 33.5 ${L + 3} 37${sbL}`;
  if (kind === 'fringe') {
    const x0 = R - 3.6, x1 = L + 3.6, k = 13; let d = `${sb}L${R - 3} 37.6`;
    for (let i = 0; i <= k; i++) d += `L${n(x0 + (x1 - x0) * i / k)} ${i % 2 ? 35.2 : 36.9}`;
    return `${d}L${L + 3} 37.6${sbL}`;
  }
  return `${sb}L${R - 3} 37C${R - 5} 32 56 33.4 50 33.4C44 33.4 ${L + 5} 32 ${L + 3} 37${sbL}`;
}
const dome = (L, R, v, s = 1, y0 = 38) => `M${n(L - s)} ${y0}C${n(L - s)} ${n(22 - 1.6 * v)} ${n(R + s)} ${n(22 - 1.6 * v)} ${n(R + s)} ${y0}`;
const ring = (cx, cy, rx, ry, k, r, a0 = Math.PI, a1 = 2 * Math.PI) => Array.from({ length: k }, (_, i) => { const a = a0 + (a1 - a0) * i / (k - 1); return `M${n(cx + Math.cos(a) * rx - r)} ${n(cy + Math.sin(a) * ry)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`; }).join('');

/** @returns {{back:string, front:string, cast:string, defs:string}} */
function hairArt(style, g, hc, skin, id) {
  const { L, R, W } = g; const hi = shade(hc, hc === '#B8B2AA' ? 0.35 : 0.3), dk = shade(hc, -0.3);
  let defs = `<linearGradient id="${id}fd" gradientUnits="userSpaceOnUse" x1="0" y1="31" x2="0" y2="44"><stop offset="0" stop-color="${hc}"/><stop offset="1" stop-color="${hc}" stop-opacity=".22"/></linearGradient>`;
  const tex = (kind) => { if (kind === 'stip') { defs += `<pattern id="${id}hs" width="1.8" height="1.8" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".32" fill="${dk}"/><circle cx="1.4" cy="1.3" r=".26" fill="${hi}" opacity=".6"/></pattern>`; return `url(#${id}hs)`; }
    defs += `<pattern id="${id}hc" width="3.4" height="3.2" patternUnits="userSpaceOnUse"><path d="M.5 1.8a1.1 1.1 0 1 1 2.2 0" fill="none" stroke="${hi}" stroke-width=".5" opacity=".7"/><path d="M2.2 3.1a.9.9 0 1 1 1.7 0" fill="none" stroke="${dk}" stroke-width=".45" opacity=".7"/></pattern>`; return `url(#${id}hc)`; };
  // shaded block: base fill, top-left sheen, darker lower edge, optional texture and strands
  const block = (d, o = {}) => {
    const cid = `${id}c${(block.k = (block.k || 0) + 1)}`;
    defs += `<clipPath id="${cid}"><path d="${d}"/></clipPath>`;
    return `<g clip-path="url(#${cid})"><path d="${d}" fill="${o.fill || hc}" ${o.op ? `opacity="${o.op}"` : ''}/>`
      + (o.sheen === false ? '' : `<ellipse cx="${n(50 - W * 0.32)}" cy="${n(o.sy ?? 24)}" rx="${n(W * (o.sw ?? 0.55))}" ry="${o.sr ?? 4}" transform="rotate(-14 ${n(50 - W * 0.32)} ${n(o.sy ?? 24)})" fill="${hi}" opacity="${o.sheenOp ?? 0.38}"/>`)
      + `<path d="${d}" fill="none" stroke="${dk}" stroke-width="2.2" opacity=".28"/>`
      + (o.tex ? `<path d="${d}" fill="${tex(o.tex)}" opacity="${o.texOp ?? 0.9}"/>` : '')
      + (o.strands ? `<path d="${o.strands}" fill="none" stroke="${o.sc || hi}" stroke-width="${o.swid || 0.7}" stroke-linecap="round" opacity="${o.so ?? 0.5}"/>` : '')
      + `${o.extra || ''}</g>`;
  };
  const fadeSides = (v = 0.4) => `<path d="${dome(L, R, v, 0.7)}${hairline('round', L, R)}" fill="url(#${id}fd)"/>`;
  const topBlock = (top, hl = 33.4) => `M${L + 1.6} 37.6C${L + 0.4} ${top + 12} ${L + 5} ${top} 50 ${top}C${R - 5} ${top} ${R - 0.4} ${top + 12} ${R - 1.6} 37.6C${R - 5} 32 56 ${hl} 50 ${hl}C44 ${hl} ${L + 5} 32 ${L + 1.6} 37.6Z`;
  let back = '', front = '', cast = '';
  switch (style) {
    case 'buzz': { const d = dome(L, R, 0.25, 0.5) + hairline('round', L, R); front = block(d, { op: 0.6, tex: 'stip', sheen: false }); cast = d; break; }
    case 'crew': { front = fadeSides(0.3) + block(topBlock(19.6), { tex: 'stip', texOp: 0.5, sy: 22.5, sr: 3 }); cast = topBlock(19.6); break; }
    case 'side': { const d = dome(L, R, 3.4, 1.1) + hairline('part', L, R);
      front = block(d, { strands: `M${L + 8.5} 31C${L + 9} 26 46 22.4 52 22M${L + 9.5} 32.6C46 27 54 24.5 ${R - 3} 28.5M${L + 13} 34C50 29 57 28.5 ${R - 2} 33M47 22.2C54 21.5 60 23 ${R - 1} 27`, extra: `<path d="M${L + 8.2} 32.2C${L + 8} 28 ${L + 8.6} 25 ${L + 10} 22" stroke="${shade(skin, -0.1)}" stroke-width=".8" fill="none" opacity=".75"/>` }); cast = d; break; }
    case 'slick': { const d = dome(L, R, 2.8, 1) + hairline('high', L, R);
      front = block(d, { sw: 0.7, sr: 3.6, sheenOp: 0.5, strands: `M44 32.4C42.8 28 43.6 24.4 46.5 21.4M50 31.8C49.4 27.4 50.2 23.8 52.6 20.8M56 32.2C56.6 27.8 56 24.4 54 21.2M${L + 5} 34C${L + 4} 29 ${L + 6} 24.4 ${L + 10} 21.6M${R - 5} 34C${R - 4} 29 ${R - 6} 24.4 ${R - 10} 21.6` }); cast = d; break; }
    case 'quiff': { const q = `M${L + 2} 37C${L + 0.5} 26 ${L + 5} 16 49 14.6C56 13.8 61.6 16.4 62.2 21C62.6 24.6 59.8 26.4 57.2 27C58.2 29 58.8 31 58.6 33.6C52 32.6 44 33 ${L + 2} 37Z`;
      front = fadeSides(0.6) + block(dome(L, R, 1.6, 0.9) + hairline('round', L, R), { sheen: false }) + block(q, { sy: 19, sw: 0.5, sr: 3, sheenOp: 0.5, strands: `M${L + 5} 33C${L + 5} 25 44 18 53 16M45 33C45 26 50 20.5 58 18.6M52 31.6C52 27 55 24 60.4 23.4` }); cast = dome(L, R, 1.6, 0.9) + hairline('round', L, R); break; }
    case 'crop': { const d = dome(L, R, 2.6, 0.9) + hairline('fringe', L, R);
      front = fadeSides(0.4) + block(d, { tex: 'stip', texOp: 0.55, strands: `M${L + 7} 34.6l1.2-2.6M${L + 11} 35l.8-2.8M46 35.2l.6-2.9M51 35.4l.4-3M56 35.2l-.2-2.9M${R - 9} 34.8l-.8-2.7M${R - 6} 34.4l-1.2-2.5M44 26l1.6-1.4M52 24.6l1.4-1.2`, swid: 0.8 }); cast = d; break; }
    case 'fade': { const t = topBlock(14.8, 33);
      front = fadeSides(0.2) + block(t, { sy: 20, sr: 3.6, strands: `M${L + 3} 34C${L + 2} 25 ${L + 7} 18 47 16M45 33C44 26 46 20 52 16.6M55 33.4C56.4 26 55 20 51 16.4M${R - 3} 34C${R - 2} 26 ${R - 6} 19.6 56 16.6`, so: 0.45 }); cast = t; break; }
    case 'curlys': { const d = dome(L, R, 2.6, 1) + hairline('round', L, R);
      const bumps = ring(50, 38, W + 1.2, 15.2, 13, 3.1) + ring(50, 36.4, W - 3.2, 3.4, 9, 1.9, Math.PI * 1.05, Math.PI * 1.95).replace(/^/, '');
      front = block(`${d}${bumps}`, { tex: 'curl', texOp: 1, sy: 23, sr: 4 }); cast = d; break; }
    case 'afro': { const bd = `M${n(50 - W - 9)} 34C${n(50 - W - 10)} 12 ${n(50 + W + 10)} 12 ${n(50 + W + 9)} 34C${n(50 + W + 10)} 44 ${n(50 + W + 5)} 50 ${n(50 + W + 1)} 50L${n(L - 1)} 50C${n(50 - W - 5)} 50 ${n(50 - W - 10)} 44 ${n(50 - W - 9)} 34Z` + ring(50, 32, W + 9.2, 19, 17, 3.6, Math.PI * 0.92, Math.PI * 2.08);
      back = block(bd, { tex: 'curl', texOp: 1, sy: 16, sw: 0.75, sr: 5, sheenOp: 0.3 });
      const d = dome(L, R, 1, 1) + hairline('round', L, R) + ring(50, 35, W - 3, 2.2, 9, 1.8, Math.PI * 1.04, Math.PI * 1.96);
      front = block(d, { tex: 'curl', texOp: 1, sheen: false }); cast = d; break; }
    case 'wavy': { const bd = `M${L - 4.5} 57C${L - 7} 41 ${L - 5} 18.4 50 17.6C${R + 5} 18.4 ${R + 7} 41 ${R + 4.5} 57C${R + 1.5} 58.4 ${R - 0.5} 53 ${R - 0.6} 46L${L + 0.6} 46C${L + 0.5} 53 ${L - 1.5} 58.4 ${L - 4.5} 57Z`;
      back = block(bd, { fill: shade(hc, -0.12), sheen: false, strands: `M${L - 3} 54C${L - 5} 46 ${L - 2} 40 ${L - 4} 32M${R + 3} 54C${R + 5} 46 ${R + 2} 40 ${R + 4} 32`, so: 0.4 });
      const d = dome(L, R, 4, 2.2) + hairline('part', L, R);
      front = block(d, { sw: 0.6, strands: `M${L + 8} 32C${L + 10} 27 45 24 50 23.4C54 23 56 25 60 24.4S${R} 25 ${R + 1} 30M${L + 12} 34.4C48 30 52 31 55 29.4S${R - 2} 29.4 ${R} 34M${L + 4} 33C${L + 2.6} 28 ${L + 5} 23 ${L + 10} 21` }); cast = d; break; }
    case 'bun': { back = block(`M50 9.6a6.4 6.4 0 1 1 0 12.8a6.4 6.4 0 1 1 0-12.8Z`, { sy: 12.5, sw: 0.22, sr: 2.2, sheenOp: 0.5, strands: 'M46.4 15.4C47 12.6 52 12 53.6 14.6M47.4 18.6C49 17 52 17.4 53 19', so: 0.55 }) + `<path d="M46 20.8q4 1.6 8 0" stroke="${shade(hc, -0.45)}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
      const d = dome(L, R, 2.2, 0.9) + hairline('high', L, R);
      front = block(d, { sheenOp: 0.45, strands: `M44 32.2C43.4 27.6 44.6 24 47.4 21.6M50 31.8V22M56 32.2C56.6 27.6 55.4 24 52.6 21.6M${L + 5} 34C${L + 4.6} 29 ${L + 6.6} 25 ${L + 10} 22.6M${R - 5} 34C${R - 4.6} 29 ${R - 6.6} 25 ${R - 10} 22.6` }); cast = d; break; }
    case 'reced': { const d = dome(L, R, 1.2, 0.8) + hairline('m', L, R); front = block(d, { op: 0.92, tex: 'stip', texOp: 0.4, sy: 25, sr: 2.6, sheenOp: 0.25 }); cast = d; break; }
    case 'baldsides': { const side = (s) => { const x = (v) => n(50 + s * (v - 50)); return `M${x(L - 1.3)} 32.6C${x(L - 1.8)} 37 ${x(L - 1)} 41 ${x(L + 0.2)} 44L${x(L + 2.6)} 43L${x(L + 3)} 37.6C${x(L + 2.6)} 35 ${x(L + 1.2)} 33.2 ${x(L - 1.3)} 32.6Z`; };
      front = block(side(1) + side(-1), { op: 0.88, tex: 'stip', texOp: 0.6, sheen: false }); break; }
    case 'pomp': { const p = `M${L + 1.2} 37.6C${L - 1} 25 ${L + 4} 11.6 50.6 10.8C${R - 3} 11.2 ${R + 1.4} 20 ${R - 0.4} 37.6C${R - 4} 31.4 56 31.8 50 31.8C44 31.8 ${L + 4.6} 31.4 ${L + 1.2} 37.6Z`;
      front = fadeSides(0.3) + block(p, { sy: 16.5, sw: 0.6, sr: 3.4, sheenOp: 0.55, strands: `M${L + 3} 34C${L + 1.6} 24 ${L + 7} 15 49 13.4M44 32C43 25 46 18 53 14.6M51 31.8C51 25 53 19.6 58 16.4M${R - 4} 33C${R - 3} 26 ${R - 4} 20 ${R - 9} 15.6` }); cast = p; break; }
    case 'braids': { const d = dome(L, R, 0.6, 0.6) + hairline('round', L, R);
      let rows = ''; for (let i = -3; i <= 3; i++) { const x0 = 50 + i * (W - 3) / 3.2, y0 = 34 + Math.abs(i) * 0.9; rows += `M${n(x0)} ${n(y0)}C${n(x0 + i * 0.4)} ${n(y0 - 6)} ${n(50 + i * 2.4)} ${n(24 - Math.abs(i) * 0.2)} ${n(50 + i * 1.2)} 16`; }
      front = block(d, { op: 0.5, sheen: false, extra: `<path d="${rows}" fill="none" stroke="${hc}" stroke-width="2.7" stroke-dasharray="1.9 .55"/><path d="${rows}" fill="none" stroke="${hi}" stroke-width=".7" stroke-dasharray="1.2 1.25" opacity=".55"/>` }); cast = d; break; }
    default: break; // bald
  }
  return { back, front, cast, defs };
}

// ---------- beard ----------
const MOUS = 'M50 55C47.6 54.2 44.2 54.5 42.6 57.7C44.8 57 47.4 56.9 50 57.3C52.6 56.9 55.2 57 57.4 57.7C55.8 54.5 52.4 54.2 50 55Z';
const MOUTH_HOLE = 'M44.3 57.7C46.2 57.2 53.8 57.2 55.7 57.7C55.5 60.3 53 61.4 50 61.4C47 61.4 44.5 60.3 44.3 57.7Z';
function fullShape(L, R, sb = 41, cheek = 0) {
  return `M${L - 3} ${sb}L${L + 2.6} ${sb}C${L + 3 + cheek} ${47 + cheek} ${L + 6} ${52.6 + cheek * 0.4} 43 55.3C45.4 54.3 48 54.4 50 54.9C52 54.4 54.6 54.3 57 55.3C${R - 6} ${52.6 + cheek * 0.4} ${R - 3 - cheek} ${47 + cheek} ${R - 2.6} ${sb}L${R + 3} ${sb}L${R + 3} 84L${L - 3} 84Z${MOUTH_HOLE}`;
}
/** @returns {{svg:string, defs:string, lip:boolean}} */
function beardArt(type, g, bc, id) {
  if (!type || type === 'none') return { svg: '', defs: '', lip: false };
  const { L, R, chin } = g; const hi = shade(bc, bc === '#B8B2AA' ? 0.4 : 0.3), dk = shade(bc, -0.35);
  let defs = `<pattern id="${id}bt" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(8)"><path d="M.4 .2l.3 1.3M1.4 1l.3 1.1" stroke="${hi}" stroke-width=".38" stroke-linecap="round" opacity=".75"/><path d="M1.1 .1l.2 .8" stroke="${dk}" stroke-width=".35" stroke-linecap="round" opacity=".6"/></pattern>`
    + `<linearGradient id="${id}bg" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".26"/></linearGradient>`;
  const jp = `${id}jp`; // jaw clip grown a little so beards sit just outside the jaw line
  defs += `<clipPath id="${jp}"><path d="${g.head}" transform="translate(50 46) scale(1.055) translate(-50 -46)"/>${type === 'long' ? `<path d="M${L - 2} 40V50C${L - 1} 62 43.5 ${chin + 10} 50 ${chin + 12}C56.5 ${chin + 10} ${R + 1} 62 ${R + 2} 50V40Z"/>` : ''}</clipPath>`;
  const hd = `${id}hd`;
  const paint = (d, clip, o = {}) => `<g clip-path="url(#${clip})" fill-rule="evenodd"><path d="${d}" fill="${bc}" ${o.op ? `opacity="${o.op}"` : ''}/>`
    + `<path d="${d}" fill="url(#${id}bt)" opacity="${o.tx ?? 1}"/><path d="${d}" fill="url(#${id}bg)"/>`
    + (o.edge === false ? '' : `<path d="${d}" fill="none" stroke="${bc}" stroke-width="1.05" stroke-dasharray=".25 .85" stroke-linecap="round" opacity=".85"/>`) + `${o.extra || ''}</g>`;
  let svg = '', lip = true;
  if (type === 'stub' || type === 'stub2') {
    const heavy = type === 'stub2';
    defs += `<pattern id="${id}bs" width="1.7" height="1.7" patternUnits="userSpaceOnUse"><circle cx=".45" cy=".5" r="${heavy ? 0.36 : 0.28}" fill="${bc}"/><circle cx="1.25" cy="1.3" r="${heavy ? 0.32 : 0.24}" fill="${bc}"/></pattern>`;
    const d = fullShape(L, R, 42, 0.6);
    svg = `<g clip-path="url(#${hd})" fill-rule="evenodd"><path d="${d}" fill="${bc}" opacity="${heavy ? 0.3 : 0.14}"/><path d="${d}" fill="url(#${id}bs)" opacity="${heavy ? 0.75 : 0.5}"/></g>`;
    lip = false;
  } else if (type === 'full') { defs += `<clipPath id="${id}jf"><path d="${g.head}" transform="translate(50 44) scale(1.1 1.12) translate(-50 -44)"/></clipPath>`; svg = paint(fullShape(L, R, 40), `${id}jf`); }
  else if (type === 'long') svg = paint(fullShape(L, R, 41), jp, { extra: `<path d="M46 66C46.4 70 47.6 74 49 77M54 66C53.6 70 52.4 74 51 77M50 65v12.5" stroke="${dk}" stroke-width=".6" fill="none" opacity=".55"/>` });
  else if (type === 'box') svg = paint(fullShape(L, R, 45, 2.2), `${id}hd`, { edge: false, tx: 0.7 });
  else if (type === 'goatee') svg = paint(`M44.8 60.6C47 61.9 53 61.9 55.2 60.6C56 64.4 54.6 ${chin + 0.6} 50 ${chin + 1.6}C45.4 ${chin + 0.6} 44 64.4 44.8 60.6Z${MOUTH_HOLE}`, jp);
  else if (type === 'vandyke') svg = paint(`${MOUS}M46.4 61.4C48.4 62.4 51.6 62.4 53.6 61.4C54.4 64.6 53.4 ${chin + 0.4} 50 ${chin + 2.4}C46.6 ${chin + 0.4} 45.6 64.6 46.4 61.4Z`, jp);
  else if (type === 'strap') {
    svg = `<g clip-path="url(#${jp})"><path d="${g.jaw}" fill="none" stroke="${bc}" stroke-width="3.6" stroke-linejoin="round"/><path d="${g.jaw}" fill="none" stroke="url(#${id}bt)" stroke-width="3.6"/><path d="${g.jaw}" fill="none" stroke="${bc}" stroke-width="4.6" stroke-dasharray=".25 .9" stroke-linecap="round" opacity=".8"/></g>`;
    lip = false;
  } else if (type === 'mous') { svg = paint(MOUS, `${id}all`, { tx: 0.9 }); lip = false; }
  else if (type === 'horse') { svg = paint(`M50 54.6C47.4 53.7 43.6 54.1 41.9 57.9C41.2 61.6 41.6 ${chin - 4} 42.8 ${chin + 0.6}C43.8 ${chin + 1.2} 45.2 ${chin + 1.2} 45.9 ${chin + 0.4}C45.2 ${chin - 4} 45.2 62 45.7 58.4C47.2 57.4 48.6 57.3 50 57.6C51.4 57.3 52.8 57.4 54.3 58.4C54.8 62 54.8 ${chin - 4} 54.1 ${chin + 0.4}C54.8 ${chin + 1.2} 56.2 ${chin + 1.2} 57.2 ${chin + 0.6}C58.4 ${chin - 4} 58.8 61.6 58.1 57.9C56.4 54.1 52.6 53.7 50 54.6Z`, jp); lip = false; }
  else if (type === 'mutton') {
    const side = (s) => { const x = (v) => n(50 + s * (v - 50)); return `M${x(L - 3)} 41L${x(L + 2.6)} 41C${x(L + 3)} 47 ${x(L + 6)} 52.6 ${x(43)} 55.4C${x(42.6)} 57.4 ${x(42)} 58.6 ${x(41)} 59.2C${x(L + 6.4)} 60.6 ${x(L + 3.6)} 62.4 ${x(L + 1.2)} 63.2C${x(L - 0.6)} 58 ${x(L - 1)} 50 ${x(L - 3)} 41Z`; };
    svg = paint(`${side(1)}${side(-1)}${MOUS}`, jp); lip = false;
  }
  return { svg, defs, lip };
}

/** Torso: under = body (drawn before the neck), over = collar parts drawn on top of it. */
function outfitArt(o, k1, k2) {
  const kind = OUTFITS.includes(o.outfit) ? o.outfit : 'knit';
  const own = o.outfitc != null && o.outfitc >= 0 ? OUTFITC[o.outfitc] : null;
  const body = 'M8 104C10 82 26 74 50 74s40 8 42 30Z', lit = '<path d="M8 104C10 82 26 74 50 74c-14 2-30 8-33 30Z" fill="#fff" opacity=".1"/>';
  if (kind === 'suit') {
    const j = own || '#1D2740', jd = shade(j, -0.3), tie = k1 === j ? k2 : k1;
    return { under: `<path d="${body}" fill="${j}"/>${lit}<path d="M40.5 74.5 50 96 59.5 74.5Z" fill="#F2F0EA"/><path d="M49 80h2l1.6 3.2-1.4 13h-2.4l-1.4-13Z" fill="${tie}"/><path d="M48.4 77.6h3.2l.8 2.8h-4.8Z" fill="${shade(tie, -0.2)}"/>`
      + `<path d="M39.5 74.2 50 98 45 84 37 80Z" fill="${jd}"/><path d="M60.5 74.2 50 98 55 84 63 80Z" fill="${jd}"/><path d="M40 75 50 98M60 75 50 98" stroke="${shade(j, 0.18)}" stroke-width=".6" fill="none" opacity=".6"/>`,
      over: `<path d="M43 79.5 49.4 82.6 46.2 85.8 41.6 77.6Z" fill="#FBFAF6"/><path d="M57 79.5 50.6 82.6 53.8 85.8 58.4 77.6Z" fill="#FBFAF6"/>` };
  }
  if (kind === 'track') {
    const c = own || k1, cd = shade(c, -0.22), st = own ? '#F2F0EA' : k2;
    return { under: `<path d="${body}" fill="${c}"/>${lit}<path d="M14 92C17 82 27 77 39 75.6M86 92C83 82 73 77 61 75.6" stroke="${st}" stroke-width="2.2" fill="none" opacity=".9"/><path d="M50 84V104" stroke="${cd}" stroke-width="1.4"/>`,
      over: `<path d="M41.5 75.6C44 81.6 56 81.6 58.5 75.6L59.6 81C56 86.4 44 86.4 40.4 81Z" fill="${cd}"/><path d="M50 83.4V104" stroke="#DADDE0" stroke-width=".9" opacity=".85"/><circle cx="50" cy="85" r="1" fill="#DADDE0"/>` };
  }
  return { under: `<path d="${body}" fill="${own || k1}"/>${lit}<path d="M38 75 50 90 62 75" fill="none" stroke="${own ? shade(own, 0.25) : k2}" stroke-width="4.5" stroke-linejoin="round"/>`, over: '' };
}

function glassesArt(kind, ex1, ex2, g) {
  if (!kind) return '';
  const thick = kind === 2, c = thick ? '#1C2326' : '#2A2F33', sw = thick ? 1.7 : 0.85, w = thick ? 10.4 : 9.6, h = thick ? 7.6 : 7;
  const fr = (cx) => `<rect x="${n(cx - w / 2)}" y="${n(46.6 - h / 2)}" width="${w}" height="${h}" rx="${thick ? 2 : 2.8}" fill="#DDF1EE" fill-opacity=".08" stroke="${c}" stroke-width="${sw}"/>`;
  return `<g>${fr(ex1)}${fr(ex2)}<path d="M${n(ex1 + w / 2)} 46C48.6 44.9 51.4 44.9 ${n(ex2 - w / 2)} 46M${n(ex1 - w / 2)} 45.6L${n(g.L + 0.4)} 44.8M${n(ex2 + w / 2)} 45.6L${n(g.R - 0.4)} 44.8" stroke="${c}" stroke-width="${thick ? 1.4 : 0.8}" fill="none"/>`
    + `<path d="M${n(ex1 - w / 2 + 1.6)} ${n(46.6 - h / 2 + 1.4)}l2.2 0M${n(ex2 - w / 2 + 1.6)} ${n(46.6 - h / 2 + 1.4)}l2.2 0" stroke="#fff" stroke-width=".7" stroke-linecap="round" opacity=".35"/></g>`;
}

/**
 * Build the portrait SVG string.
 * @param {number|string} seed  person id (drives the deterministic defaults)
 * @param {{colors?:string[]}|null} club
 * @param {number} size
 * @param {object} o  look + {cls, crop:'hair'|'beard'}
 */
export function faceSvg(seed, club, size = 40, o = {}) {
  o = normLook(o);
  const r = rng(`p${seed}`);
  const skin = o.skin != null ? SKIN[o.skin] || SKIN[2] : pick(r, SKIN); const dark = shade(skin, -0.16);
  const hcI = o.hairc ?? (typeof o.hair === 'number' && o.style == null ? o.hair : null);
  const old = o.age > 33;
  const hc = hcI != null ? HAIRC[hcI] || HAIRC[1] : (old && r() < 0.5 ? pick(r, HAIRC.slice(6)) : pick(r, HAIRC.slice(0, 6)));
  let hair = typeof o.hair === 'string' ? o.hair : o.style != null ? HAIRS[o.style] : pick(r, ['buzz', 'crew', 'side', 'curlys', 'afro', 'bald', 'wavy', 'fade', 'crop', 'slick', 'quiff', 'reced']);
  if (!HAIRS.includes(hair)) hair = 'crew';
  const beard = typeof o.beard === 'string' ? o.beard : o.beard != null ? (o.beard ? 'stub' : 'none') : pick(r, ['none', 'none', 'stub', 'stub2', 'full', 'mous', 'box', 'goatee']);
  const W = [20, 21.5, 23][Math.floor(r() * 3)];
  const x = rng(`x${seed}`); // extras on their own stream so older draws stay put
  const shape = o.shape || pick(x, ['oval', 'oval', 'square', 'long']);
  const brow = o.brow ?? pick(x, [0, 1, 1, 1, 2]);
  const glasses = o.glasses ?? (x() < (old ? 0.14 : 0.05) ? (x() < 0.5 ? 1 : 2) : 0);
  const bc = o.beardc != null && o.beardc >= 0 ? HAIRC[o.beardc] || hc : hc;
  const [k1, k2] = club?.colors || ['#34474C', '#D5DFDC'];
  const g = headGeo(shape === 'long' ? W - 1 : shape === 'square' ? W + 0.5 : W, shape);
  const { L, R } = g;
  const id = `p${hash(`${seed}|${skin}|${hc}|${bc}|${hair}|${beard}|${shape}|${brow}|${glasses}|${k1}`) % 1e7}`;
  const H = hairArt(hair, g, hc, skin, id), B = beardArt(beard, g, bc, id);
  const ex1 = 44.5 - g.W / 12, ex2 = 55.5 + g.W / 12;
  const bw = [1.5, 2.3, 3.2][brow] ?? 2.3, bcol = hair === 'bald' && beard === 'none' ? shade(hc, -0.2) : shade(bc === hc ? hc : bc, -0.1);
  const browD = `M${n(ex1 - 3.9)} 42.2Q${n(ex1)} ${n(40.2 - bw * 0.15)} ${n(ex1 + 3.6)} 41.6M${n(ex2 + 3.9)} 42.2Q${n(ex2)} ${n(40.2 - bw * 0.15)} ${n(ex2 - 3.6)} 41.6`;
  // eyes: white, coloured iris, pupil, catch-light and an upper lid line (own stream so the other draws stay put)
  const e = rng(`e${seed}`); const skinI = SKIN.indexOf(skin);
  const iris = o.eyes != null && IRIS[o.eyes] ? IRIS[o.eyes] : skinI >= 3 || e() < 0.55 ? pick(e, ['#4A2E1C', '#3B2416', '#5A3A22']) : pick(e, ['#3F6E9A', '#4F7F5A', '#7A6234', '#5B7F9E']);
  const lid = shade(skin, -0.5);
  const eye = (cx) => `<ellipse cx="${n(cx)}" cy="46.6" rx="2.95" ry="2.05" fill="#F3EEE8"/><circle cx="${n(cx + 0.15)}" cy="46.7" r="1.7" fill="${iris}"/><circle cx="${n(cx + 0.15)}" cy="46.7" r=".85" fill="#120E0C"/><circle cx="${n(cx + 0.75)}" cy="46" r=".55" fill="#fff" opacity=".9"/><path d="M${n(cx - 3.2)} 46.4Q${n(cx)} 43.7 ${n(cx + 3.2)} 46.2" stroke="${lid}" stroke-width="1.15" fill="none" stroke-linecap="round"/>`;
  const fit = outfitArt(o, k1, k2);
  const vb = o.crop === 'hair' ? '15 5 70 70' : o.crop === 'beard' ? '23 30 54 54' : '0 0 100 100';
  const cast = H.cast ? `<path d="${H.cast}" transform="translate(0 1.6)" fill="#000" opacity=".16"/>` : '';
  const scalp = hair === 'bald' || hair === 'baldsides' || hair === 'reced' ? `<ellipse cx="${n(50 - g.W * 0.3)}" cy="${hair === 'reced' ? 30 : 29}" rx="${n(g.W * 0.32)}" ry="3" transform="rotate(-14 ${n(50 - g.W * 0.3)} 29)" fill="#fff" opacity=".16"/>` : '';
  return `<svg class="k-face${o.cls ? ` ${o.cls}` : ''}" viewBox="${vb}" width="${size}" height="${size}" aria-hidden="true"><defs><clipPath id="${id}"><rect width="100" height="100"/></clipPath><clipPath id="${id}hd"><path d="${g.head}"/></clipPath><clipPath id="${id}all"><rect width="100" height="100"/></clipPath>
<radialGradient id="${id}g" cx=".3" cy=".2" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".10"/><stop offset="1" stop-color="#000" stop-opacity=".10"/></radialGradient>${H.defs}${B.defs}</defs>
<g clip-path="url(#${id})"><rect width="100" height="100" fill="var(--s3, #1E2A2E)"/><rect width="100" height="100" fill="${k1}" opacity=".16"/><rect width="100" height="100" fill="url(#${id}g)"/>${H.back}
${fit.under}
<path d="M43 ${g.chin - 6}h14v${n(82 - g.chin)}c-3 3-11 3-14 0Z" fill="${dark}"/><path d="M43 ${g.chin - 1}c3 3.4 11 3.4 14 0" fill="${shade(skin, -0.3)}" opacity=".35"/>${fit.over}
<ellipse cx="${L}" cy="46" rx="3.5" ry="5.5" fill="${dark}"/><ellipse cx="${R}" cy="46" rx="3.5" ry="5.5" fill="${skin}"/><path d="M${R + 0.6} 43.2q1.6 2.8 0 5.6" stroke="${dark}" stroke-width=".9" fill="none" opacity=".7"/>
<path d="${g.head}" fill="${skin}"/><path d="${g.head}" fill="none" stroke="${shade(skin, -0.5)}" stroke-width=".9" opacity=".5"/>
<g clip-path="url(#${id}hd)"><ellipse cx="${R + 4}" cy="49" rx="${n(g.W * 0.72)}" ry="27" fill="${dark}" opacity=".3"/><ellipse cx="${n(ex1 - 1)}" cy="52.5" rx="4" ry="2.4" fill="#E0796A" opacity=".1"/>${cast}${scalp}</g>
${B.svg}${B.lip ? `<path d="M45.6 58.6C47.4 60.6 52.6 60.6 54.4 58.6C53 60.6 47 60.6 45.6 58.6Z" fill="${shade(skin, -0.12)}"/>` : ''}
<path d="${browD}" stroke="${bcol}" stroke-width="${bw}" stroke-linecap="round" fill="none" opacity=".9"/>
${eye(ex1)}${eye(ex2)}
<path d="M50 46v6.5l-2.2 1" stroke="${shade(skin, -0.32)}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".7"/>
<path d="M45.5 58.2c2.8 1.3 6.2 1.3 9 0" stroke="${shade(skin, -0.4)}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".75"/><path d="M47.6 60.6q2.4 1 4.8 0" stroke="${shade(skin, -0.22)}" stroke-width="1.1" fill="none" stroke-linecap="round" opacity=".45"/><ellipse cx="51.3" cy="50.2" rx=".9" ry="1.6" fill="#fff" opacity=".18"/>${H.front}${glassesArt(glasses, ex1, ex2, g)}</g></svg>`;
}

/**
 * Painted player portraits (fictional editorial-style busts, assets/yuz/*.webp, no likeness of anyone). A shared set:
 * each player gets the closest one to his world face params (skin 0-5, hair colour, beard, baldness, age), ties broken
 * by seed, and half of them are mirrored. Managers, staff and custom looks keep the procedural face.
 */
const PT = (f, s0, s1, t = '') => ({ f, skin: [s0, s1], beard: t.includes('b'), bald: t.includes('k'), old: t.includes('o'), young: t.includes('y'), blond: t.includes('s'), red: t.includes('r'), dark: t.includes('d') });
const PORTRAITS = [
  PT('f100', 0, 1), PT('f101', 0, 1, 's'), PT('f102', 1, 2, 'yd'), PT('f103', 0, 0, 'ry'), PT('f104', 0, 1, 'obk'), PT('f105', 1, 2, 'y'),
  PT('f106', 2, 3, 'bd'), PT('f107', 0, 1, 'y'), PT('f108', 3, 3, 'bk'), PT('f109', 0, 1, 'o'), PT('f110', 0, 1), PT('f111', 3, 3, 'bd'),
  PT('f200', 2, 2, 'yd'), PT('f201', 2, 2, 'bd'), PT('f202', 2, 2, 'd'), PT('f203', 2, 2, 'bd'), PT('f204', 3, 4, 'k'), PT('f205', 2, 2, 'obd'),
  PT('f206', 1, 2, 'd'), PT('f207', 2, 3, 'bd'), PT('f208', 3, 3, 'yd'), PT('f209', 2, 2, 'ob'), PT('f210', 2, 3, 'bd'), PT('f211', 2, 2, 'bd'),
  PT('f300', 4, 4, 'yd'), PT('f301', 5, 5, 'bd'), PT('f303', 5, 5, 'ok'), PT('f304', 5, 5, 'bd'), PT('f305', 4, 4, 'yd'), PT('f306', 5, 5, 'obd'),
  PT('f307', 4, 4, 'bd'), PT('f308', 4, 4, 'yd'), PT('f309', 5, 5, 'bkd'), PT('f310', 4, 4, 'bd'), PT('f311', 5, 5, 'bd'),
];
/** @param {any} pv @returns {string|null} portrait file name, or null when the procedural face should be used */
export function portraitOf(pv) {
  if (!pv || pv.ext?.look || !(pv.face || pv.p?.face) || !Array.isArray(pv.pos)) return null;
  const f = pv.face || pv.p?.face; const sk = f.skin ?? 2; const age = pv.age || (pv.born ? 2026 - +String(pv.born).slice(0, 4) : 25); const hc = f.hairColor ?? 0;
  const beard = (f.beard ?? 0) > 0;
  let best = -1e9; let pick = PORTRAITS[0]; const hv = hash(`P${f.seed ?? pv.id}`);
  PORTRAITS.forEach((p, i) => {
    const d = sk < p.skin[0] ? p.skin[0] - sk : sk > p.skin[1] ? sk - p.skin[1] : 0;
    let s = -d * 5;
    if (p.bald) s += f.bald ? 4 : -2.5; else if (f.bald) s -= 2;
    s += p.beard ? (beard ? 1.5 : -1.8) : (beard ? -0.6 : 0.4);
    if (p.old) s += age >= 31 ? 3 : -3.5;
    if (p.young) s += age <= 21 ? 2 : -0.8;
    if (p.blond) s += hc === 2 || hc === 3 ? 2.5 : -2;
    if (p.red) s += hc === 3 ? 3 : -4;
    if (p.dark) s += hc === 0 ? 0.8 : -0.4;
    s += ((hv >>> (i * 3 % 24)) & 7) / 7 * 2.2; // spread look-alikes across the near matches
    if (s > best) { best = s; pick = p; }
  });
  return (hv >>> 29) & 1 ? `${pick.f}|m` : pick.f;
}

/**
 * Club crest as a canvas bitmap for the pitch (centre-circle flag, card mosaics).
 * An SVG drawn through an <img> cannot use the page's web fonts, so the crest's monogram fell back to a generic face
 * and came out wrong-sized and smeared. Here the shapes go through the image and the lettering is drawn by the canvas
 * with the page's own fonts, at full resolution.
 *
 *  const { svg, texts, vb } = splitSvgText(svgString)   // pure
 *  const cv = await crestBitmap(svgString, 256)          // browser
 * @module render/crestbmp
 */

const UNESC = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };
const attr = (s, k) => { const m = new RegExp(`\\s${k}="([^"]*)"`).exec(s); return m ? m[1] : null; };

/**
 * Pull the <text> elements out of an SVG string. Pure.
 * @param {string} svg
 * @returns {{svg:string, texts:{str:string, x:number, y:number, size:number, weight:number, fill:string, anchor:string, family:string, len:number|null, rot:number, baseline:string}[], vb:number[]}}
 */
export function splitSvgText(svg) {
  const texts = [];
  const out = svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/g, (_, a, body) => {
    const str = body.replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39|apos);/g, (m) => UNESC[m]);
    const len = attr(a, 'textLength');
    const rot = /rotate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+)[\s,]+([-\d.]+))?\s*\)/.exec(attr(a, 'transform') || '');
    texts.push({ str, x: +(attr(a, 'x') || 0), y: +(attr(a, 'y') || 0), size: +(attr(a, 'font-size') || 16), weight: +(attr(a, 'font-weight') || 400),
      fill: attr(a, 'fill') || '#000', anchor: attr(a, 'text-anchor') || 'start', family: attr(a, 'font-family') || 'sans-serif', len: len != null ? +len : null,
      rot: rot ? +rot[1] : 0, baseline: attr(a, 'dominant-baseline') === 'central' ? 'middle' : 'alphabetic' });
    return '';
  });
  const vbS = attr(svg.slice(0, svg.indexOf('>') + 1), 'viewBox');
  const vb = vbS ? vbS.split(/[\s,]+/).map(Number) : [0, 0, 100, 100];
  return { svg: out, texts, vb };
}

/** Relative luminance of a #rgb/#rrggbb colour (0..1); unknown → 0.5. @param {string} c */
export function lumOf(c) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim()); if (!m) return 0.5;
  const hx = m[1].length === 3 ? m[1].split('').map((d) => d + d).join('') : m[1];
  const ch = [0, 2, 4].map((i) => { const v = parseInt(hx.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
/** CSS font list for a canvas: quote every family name. @param {string} fam */
const famList = (fam) => fam.split(',').map((f) => f.trim()).map((f) => (/^(sans-serif|serif|system-ui|monospace)$/.test(f) ? f : `"${f.replace(/"/g, '')}"`)).join(',');

/**
 * Rasterise a crest SVG to a size×size canvas, lettering drawn with the page fonts. Resolves to null on failure.
 * @param {string} svgStr @param {number} size @returns {Promise<HTMLCanvasElement|null>}
 */
export async function crestBitmap(svgStr, size = 256) {
  const { svg, texts, vb } = splitSvgText(svgStr);
  const img = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  if (!img) return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'); if (!g) return null;
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, size, size);
  const k = size / (vb[2] || 100);
  for (const t of texts) {
    const font = `${t.weight} ${t.size * k}px ${famList(t.family)}`;
    try { if (document.fonts && document.fonts.load) await Promise.race([document.fonts.load(font, t.str), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { /* draw with what is there */ }
    // a thin outline in the opposite tone: on the striped crests the monogram otherwise vanishes into a stripe of its own colour
    g.font = font; g.fillStyle = t.fill; g.strokeStyle = lumOf(t.fill) > 0.4 ? 'rgba(14,20,22,.85)' : 'rgba(242,245,243,.85)'; g.lineWidth = Math.max(1, t.size * k * 0.09); g.lineJoin = 'round'; g.textAlign = t.anchor === 'middle' ? 'center' : t.anchor === 'end' ? 'right' : 'left'; g.textBaseline = /** @type {CanvasTextBaseline} */ (t.baseline || 'alphabetic');
    let x = (t.x - vb[0]) * k, y = (t.y - vb[1]) * k;
    // ring lettering: each letter rotated about its own anchor
    if (t.rot) { g.save(); g.translate(x, y); g.rotate(t.rot * Math.PI / 180); x = 0; y = 0; }
    if (t.len) { const w = g.measureText(t.str).width, L = t.len * k; if (w > L) { g.strokeText(t.str, x, y, L); g.fillText(t.str, x, y, L); } else { g.save(); g.translate(x, y); g.scale(Math.min(1.25, L / Math.max(1, w)), 1); g.strokeText(t.str, 0, 0); g.fillText(t.str, 0, 0); g.restore(); } }
    else { g.strokeText(t.str, x, y); g.fillText(t.str, x, y); }
    if (t.rot) g.restore();
  }
  return cv;
}

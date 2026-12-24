/**
 * Broadcast name tags over the players, shared by the 2D canvas pitch and the 3D view's DOM overlay: a compact dark
 * pill, a thin team-colour bar on the left, the shirt number in the team's tone and the short name in Instrument Sans
 * semibold with a little letter-spacing. Constant size on screen (CSS px), whatever the zoom. Declutter: tags that
 * would overlap are stacked upward (or, with lift 0, simply lose), and the ones that still collide fade (the ball carrier always wins).
 *
 *   const p = tagParts(9, 'Aslan');            // { num: '9', name: 'Aslan' }
 *   const s = tagSize(g, p, small);            // { w, h } in CSS px (canvas)
 *   drawTag(g, x, y, p, '#C8102E', 1, small);  // top-left corner
 *   declutter(list);                           // [{ x, y, w, h, pri }] → moves y, sets a (alpha factor)
 *
 * @module render/nametag
 */

/** Tag type: Instrument Sans (OFL, self-hosted in assets/fonts, declared in ui/css/stad.css). */
export const TAG_FACE = '"Instrument Sans","Sofia Sans",system-ui,sans-serif';
export const TAG_BG = 'rgba(8,13,15,.80)';
export const TAG_TX = '#F4F7F6';
/** Font size (CSS px) of the carrier's tag and of the smaller tags around it. */
export const TAG_PX = { big: 12.5, small: 11 };

/** Load the tag face (both weights) before a canvas uses it; resolves at once outside a browser. */
export function tagFontReady() {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all(['600 12px', '700 12px'].map((w) => document.fonts.load(`${w} "Instrument Sans"`, '0123456789 AÇĞİÖŞÜ açğıöşü'))).then(() => undefined, () => undefined);
}

/** Number and short name of a tag; "9 Aslan" style text is split too. Pure. @returns {{num:string, name:string}} */
export function tagParts(num, name) {
  if (name == null && typeof num === 'string') { const m = /^(\d{1,2})\s+(.+)$/.exec(num); return m ? { num: m[1], name: m[2] } : { num: '', name: num }; }
  return { num: num != null && num !== '' ? String(num) : '', name: String(name || '') };
}

/** A readable tone of a team colour on the dark pill (near-black kits get a light grey, white kits a soft grey). Pure. */
export function tagEdge(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return '#AEBDBA';
  const v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255; const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (l > 225) return '#C9D3D1'; if (l < 46) return '#8FA29E';
  return `#${m[1]}`;
}
/** Number tone: the team colour lifted toward white so it reads on the dark pill. Pure. */
export function numTone(hex) {
  const e = tagEdge(hex); const v = parseInt(e.slice(1), 16); const k = 0.45;
  const c = (x) => Math.round(x + (255 - x) * k);
  return `rgb(${c(v >> 16)},${c((v >> 8) & 255)},${c(v & 255)})`;
}

const LS = 0.3;   // letter-spacing (px) of the name
function setFont(g, w, px) { g.font = `${w} ${px}px ${TAG_FACE}`; if ('letterSpacing' in g) g.letterSpacing = `${LS}px`; }

/** Tag size in CSS px for a canvas context. @returns {{w:number, h:number, wn:number}} */
export function tagSize(g, p, small) {
  const px = small ? TAG_PX.small : TAG_PX.big;
  setFont(g, 700, px); const wn = p.num ? Math.ceil(g.measureText(p.num).width) + 5 : 0;
  setFont(g, 600, px); const w = Math.ceil(9 + wn + g.measureText(p.name).width + 8);
  return { w, h: Math.round(px + (small ? 7 : 8)), wn };
}

/** Draw a tag with its top-left corner at (x, y) (CSS px, the context already scaled by the device pixel ratio). */
export function drawTag(g, x, y, p, edge, alpha, small, sz) {
  const s = sz || tagSize(g, p, small); const { w, h, wn } = s; const px = small ? TAG_PX.small : TAG_PX.big;
  x = Math.round(x); y = Math.round(y); const r = Math.min(4, h / 2); const e = tagEdge(edge);
  g.save(); g.globalAlpha = alpha;
  g.fillStyle = 'rgba(0,0,0,.28)'; rr(g, x, y + 1, w, h, r); g.fill();               // soft drop shadow (1 px)
  g.fillStyle = TAG_BG; rr(g, x, y, w, h, r); g.fill();
  g.save(); rr(g, x, y, w, h, r); g.clip(); g.fillStyle = e; g.fillRect(x, y, small ? 2.5 : 3, h); g.restore();
  g.textBaseline = 'middle'; g.textAlign = 'left'; const ty = y + h / 2 + 0.5;
  if (p.num) { setFont(g, 700, px); g.fillStyle = numTone(edge); g.fillText(p.num, x + 9, ty); }
  setFont(g, 600, px); g.fillStyle = TAG_TX; g.fillText(p.name, x + 9 + wn, ty);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.restore();
}
function rr(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }

/**
 * Keep tags apart (pure, in place): by priority (higher first), each tag moves up past the ones already placed that it
 * overlaps (at most `lift` steps of its own height, default two); if it still overlaps it gets a = 0 (hidden), otherwise
 * a = 1. lift 0: no stacking at all (a tag lifted off its player in a crowd reads as someone else's), the loser hides.
 * @param {{x:number, y:number, w:number, h:number, pri:number, a?:number}[]} L top-left corners in px
 * @param {number} [lift]
 * @returns {typeof L}
 */
export function declutter(L, lift = 2) {
  const ord = L.slice().sort((a, b) => b.pri - a.pri); const done = [];
  const hit = (t) => done.some((o) => t.x < o.x + o.w + 2 && t.x + t.w + 2 > o.x && t.y < o.y + o.h + 1 && t.y + t.h + 1 > o.y);
  for (const t of ord) {
    let k = 0; const y0 = t.y; while (hit(t) && k < lift) { k++; t.y = y0 - k * (t.h + 2); }
    if (hit(t)) { t.y = y0; t.a = 0; } else { t.a = 1; done.push(t); }
  }
  return L;
}

/** Style a DOM element as a tag (once). */
export function styleTagEl(e) {
  Object.assign(e.style, { position: 'absolute', left: '0', top: '0', display: 'none', whiteSpace: 'nowrap', willChange: 'transform,opacity',
    background: TAG_BG, color: TAG_TX, borderRadius: '4px', boxShadow: '0 1px 2px rgba(0,0,0,.35)', borderLeft: '3px solid #fff',
    font: `600 ${TAG_PX.big}px ${TAG_FACE}`, letterSpacing: `${LS}px`, lineHeight: '1', padding: '4px 8px 4px 6px',
    fontKerning: 'normal', textRendering: 'optimizeLegibility', WebkitFontSmoothing: 'antialiased' });
  const n = document.createElement('b'); Object.assign(n.style, { fontWeight: '700', marginRight: '5px' });
  const t = document.createElement('span'); e.append(n, t); return e;
}
/** Fill a DOM tag (only touches the DOM when something changed). */
export function fillTagEl(T, p, edge, small) {
  const key = `${p.num}|${p.name}|${edge}|${small ? 1 : 0}`; if (T.key === key) return false; T.key = key;
  const e = T.e; const [n, t] = e.children;
  n.textContent = p.num; n.style.display = p.num ? '' : 'none'; n.style.color = numTone(edge); t.textContent = p.name;
  e.style.borderLeftColor = tagEdge(edge); e.style.fontSize = `${small ? TAG_PX.small : TAG_PX.big}px`;
  e.style.padding = small ? '3px 7px 3px 5px' : '4px 8px 4px 6px'; e.style.borderLeftWidth = small ? '2px' : '3px';
  T.w = 0; return true;
}
/**
 * How crowded the play round the ball is, for the 3D tags: 0 open (sixth-nearest player 16 m or more from the ball) ..
 * 1 a scrum (8 m or less). @param {number} r6 metres @returns {number}
 * @example tagCrowdK(6) // 1
 */
export function tagCrowdK(r6) { if (!Number.isFinite(r6)) return 0; const t = Math.min(1, Math.max(0, (16 - r6) / 8)); return t * t * (3 - 2 * t); }
/**
 * Height of a 3D tag's anchor over the head bone (m): 0.42 in open play, down to 0.3 in a crowd, so a tag stays next to
 * the player it names when the figures are bunched. @param {number} k tagCrowdK @returns {number}
 * @example tagLift(1) // 0.3
 */
export function tagLift(k) { return 0.42 - 0.12 * Math.min(1, Math.max(0, k || 0)); }

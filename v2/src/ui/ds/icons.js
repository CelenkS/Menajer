// Icons: the visual director's sprite (assets/icons/sprite.svg, 24px grid, 1.75 stroke, round joins, currentColor).
// It is loaded before the first render (loadSprite in app boot), so there is exactly one icon set on screen.
// EXTRA holds the few glyphs the UI needs that the sprite does not have yet, drawn on the same grid and stroke.
import { s } from './dom.js';

const SYM = (id, body) => `<symbol id="i-${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${body}</symbol>`;
const EXTRA = [
  SYM('onay', '<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  SYM('eksi', '<path d="M6 12h12"/>'),
  SYM('sil', '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.5 10.5v6M13.5 10.5v6"/>'),
  SYM('bildirim', '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>'),
  SYM('dunya', '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5Z"/>'),
  SYM('tut', '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="2.6"/>'),
  SYM('daha', '<path d="M12 6h.01M12 12h.01M12 18h.01" stroke-width="3"/>'),
  SYM('geriAl', '<path d="M4.5 9.5h10a5 5 0 0 1 0 10H9"/><path d="M8 5.5 4.5 9.5 8 13.5"/>'),
  SYM('sutun', '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M9.2 4.5v15M14.8 4.5v15"/>'),
].join('');

/** Our names → the visual director's set (assets/icons/sprite.svg, 24px grid). Its own names work too. */
const MAP = { home: 'merkez', squad: 'kadro', tactic: 'taktik', train: 'antrenman', comps: 'rekabet', transfer: 'transfer', club: 'kulup', staff: 'ekip',
  search: 'ara', mail: 'gelen', news: 'haber', calendar: 'takvim', right: 'ileri', next: 'ileri', left: 'geri', back: 'geri', down: 'asagi', x: 'kapat',
  plus: 'arti', eye: 'goz', eyeOn: 'goz', filter: 'filtre', save: 'kaydet', sun: 'tema', moon: 'tema', gear: 'ayarlar', play: 'oynat', pause: 'duraklat',
  alert: 'uyari', info: 'bilgi', ball: 'gol', euro: 'finans', clock: 'saat', mic: 'basin', menu: 'menu', sort: 'sirala', scout: 'gozlemci', cross: 'sakatlik',
  card: 'kart', sub: 'degisiklik', sound: 'ses', music: 'muzik', lock: 'kilit', doc: 'sozlesme', chart: 'form', book: 'tarih', door: 'soyunma', heart: 'taraftar',
  shield: 'kupa', briefcase: 'yonetim', whistle: 'mac', target: 'duran', user: 'konus',
  check: 'onay', minus: 'eksi', trash: 'sil', bell: 'bildirim', globe: 'dunya', grip: 'tut', columns: 'sutun', swap: 'transfer', bolt: 'hiz', home: 'merkez',
  squad: 'kadro', tactic: 'taktik', train: 'antrenman', star: 'kupa', flag: 'duran', alertTri: 'uyari', edit: 'taktik', pen: 'sozlesme', link: 'ileri', up: 'ileri', plus2: 'arti', more: 'daha', undo: 'geriAl' };
const SPRITE = new Set('merkez kadro taktik antrenman transfer rekabet kulup ekip gelen haber finans ara ayarlar devam takvim gozlemci sozlesme liste goz sakatlik kart gol degisiklik mac tarih basin soyunma konus filtre sirala kapat geri ileri asagi arti menu kilit uyari bilgi form ses muzik hiz oynat duraklat tamekran altyapi kaydet tema kupa gorunum saat duran yonetim taraftar'.split(' '));
let spriteState = 0;
/** Fetch the sprite (plus EXTRA) into the document. Awaited once at boot; later calls are no-ops. */
export async function loadSprite() {
  if (spriteState || typeof document === 'undefined') return;
  spriteState = 1;
  let t = '';
  try { const r = await fetch(new URL('../../../assets/icons/sprite.svg', import.meta.url)); t = r.ok ? await r.text() : ''; } catch { /* offline without cache: EXTRA still lands */ }
  const d = document.createElement('div'); d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  d.innerHTML = `${t.replace(/<\/svg>\s*$/, '')}${t ? '' : '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">'}${EXTRA}</svg>`;
  document.body.prepend(d);
}

/**
 * Icon element from the sprite.
 * @param {string} name our name (home, squad…) or a sprite name (merkez, kadro…)
 * @param {{size?:number, label?:string, cls?:string}} [o]
 */
export function icon(name, o = {}) {
  const size = o.size || 20;
  const a11y = { 'aria-hidden': o.label ? null : 'true', role: o.label ? 'img' : null, 'aria-label': o.label || null };
  const k = SPRITE.has(name) ? name : MAP[name] || 'bilgi';
  if (!spriteState) loadSprite();
  return s('svg', { class: ['ic', o.cls], width: size, height: size, viewBox: '0 0 24 24', ...a11y }, s('use', { href: `#i-${k}` }));
}
export const ICONS = Object.keys(MAP);

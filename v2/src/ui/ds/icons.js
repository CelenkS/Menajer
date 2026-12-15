// Stroke icon set: 20px grid, 1.75 stroke, round joins, currentColor. Drawn for this game; no third-party icon font.
import { s } from './dom.js';

/** @type {Record<string, string>} path data (multiple sub-paths allowed) */
const P = {
  home: 'M3.5 9.2 10 4l6.5 5.2V16a1 1 0 0 1-1 1h-3.2v-4.5H7.7V17H4.5a1 1 0 0 1-1-1z',
  squad: 'M7 9.2a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2ZM2.5 16.5c.4-2.6 2.2-4.2 4.5-4.2s4.1 1.6 4.5 4.2M13.4 9a2.2 2.2 0 1 0 0-4.4M14 12.4c1.9.2 3.2 1.6 3.5 4.1',
  tactic: 'M3 4.5h14v11H3zM10 4.5v11M10 8.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6M5.6 7.5l1.8 1.8M7.4 7.5 5.6 9.3M12.6 12.5l1.8-2.2-2.4-.3',
  train: 'M4 10h12M2.5 8v4M17.5 8v4M5 6.5v7M15 6.5v7',
  comps: 'M6.5 3.5h7v4a3.5 3.5 0 0 1-7 0zM6.5 5H4a2 2 0 0 0 2.6 2.7M13.5 5H16a2 2 0 0 1-2.6 2.7M10 11v3M7 16.5h6M8 14h4v2.5H8z',
  transfer: 'M4 7h11.5l-3-3M16 13H4.5l3 3',
  club: 'M3 16.5h14M4.5 16.5V8.5L10 4.5l5.5 4v8M8 16.5v-4h4v4',
  staff: 'M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 17c.5-3.2 2.9-5 6-5s5.5 1.8 6 5M10 12l-1 2.2 1 1.3 1-1.3z',
  search: 'M8.8 14.6a5.8 5.8 0 1 0 0-11.6 5.8 5.8 0 0 0 0 11.6ZM13 13l4 4',
  bell: 'M5 13.5V9a5 5 0 0 1 10 0v4.5l1.5 2h-13zM8.2 17.2a2 2 0 0 0 3.6 0',
  mail: 'M3 5h14v10H3zM3.5 5.5 10 11l6.5-5.5',
  news: 'M4 4.5h10v11.5H5.5A1.5 1.5 0 0 1 4 14.5zM14 8h2v6.5a1.5 1.5 0 0 1-3 0M6.5 7.5h5M6.5 10.5h5M6.5 13h3',
  calendar: 'M3.5 5h13v11.5h-13zM3.5 8.5h13M7 3v3.5M13 3v3.5',
  right: 'M7.5 4.5 13 10l-5.5 5.5',
  left: 'M12.5 4.5 7 10l5.5 5.5',
  down: 'M4.5 7.5 10 13l5.5-5.5',
  up: 'M4.5 12.5 10 7l5.5 5.5',
  back: 'M16 10H4.5M9 5.5 4.5 10 9 14.5',
  next: 'M4 10h11.5M11 5.5l4.5 4.5-4.5 4.5',
  x: 'M5 5l10 10M15 5 5 15',
  plus: 'M10 4v12M4 10h12',
  minus: 'M4 10h12',
  check: 'M4 10.5 8 14.5 16 5.5',
  eye: 'M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5ZM10 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z',
  eyeOn: 'M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5ZM10 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6ZM8.9 10a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 0 0-2.2 0',
  filter: 'M3.5 5h13M6 10h8M8.5 15h3',
  save: 'M4 3.5h9.5L16.5 6.5v10h-12.5zM7 3.5v4h6v-4M7 16.5v-5h6v5',
  sun: 'M10 13.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3 6 14M14 6l1.3-1.3',
  moon: 'M15.8 12.2A6.5 6.5 0 0 1 7.8 4.2a6.5 6.5 0 1 0 8 8Z',
  gear: 'M10 12.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2ZM10 2.8v2M10 15.2v2M2.8 10h2M15.2 10h2M4.9 4.9l1.4 1.4M13.7 13.7l1.4 1.4M4.9 15.1l1.4-1.4M13.7 6.3l1.4-1.4',
  play: 'M6.5 4.5v11l9-5.5z',
  pause: 'M6.5 4.5v11M13.5 4.5v11',
  alert: 'M10 3.5 17.5 16.5h-15zM10 8.5v3.5M10 14.3v.2',
  info: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 9v4.5M10 6.5v.2',
  whistle: 'M3 9.5a3.5 3.5 0 1 0 7 0V8h7.5V5.5H6.5A3.5 3.5 0 0 0 3 9.5ZM13 5.5v2.5',
  ball: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6.5l3 2.2-1.1 3.5H8.1L7 8.7zM10 3v3.5M13 8.7l3.6-1.2M11.9 12.2l2.1 3M8.1 12.2 6 15.2M7 8.7 3.4 7.5',
  euro: 'M14.5 5.2A5.5 5.5 0 1 0 14.5 14.8M3.5 8.5h8M3.5 11.5h7',
  clock: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6v4l2.8 1.8',
  user: 'M10 9.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM3.8 17c.6-3.3 3-5.2 6.2-5.2s5.6 1.9 6.2 5.2',
  briefcase: 'M3 7h14v9H3zM7.5 7V4.5h5V7M3 11h14',
  chart: 'M3.5 16.5h13M5.5 13.5v-3M9 13.5V6.5M12.5 13.5v-5M16 13.5v-8',
  mic: 'M10 12.5a2.5 2.5 0 0 0 2.5-2.5V5.5a2.5 2.5 0 0 0-5 0V10a2.5 2.5 0 0 0 2.5 2.5ZM5 10a5 5 0 0 0 10 0M10 15v2.5',
  door: 'M5 17V3.5h9V17M3 17h14M11.5 10.5v.5',
  book: 'M4 4.5a1.5 1.5 0 0 1 1.5-1.5H16v12.5H5.5A1.5 1.5 0 0 0 4 17zM4 15.5V4.5M16 15.5v2H5.5',
  menu: 'M3.5 6h13M3.5 10h13M3.5 14h13',
  more: 'M5 10h.2M10 10h.2M15 10h.2',
  sort: 'M7 4v12M4.5 13.5 7 16l2.5-2.5M13 16V4M10.5 6.5 13 4l2.5 2.5',
  scout: 'M3 9.5a3 3 0 1 0 6 0 3 3 0 0 0-6 0ZM11 9.5a3 3 0 1 0 6 0 3 3 0 0 0-6 0ZM9 9.5h2M4 7l1.5-3h2M16 7l-1.5-3h-2',
  heart: 'M10 16.5S3 12.5 3 7.8A3.3 3.3 0 0 1 10 6a3.3 3.3 0 0 1 7 1.8c0 4.7-7 8.7-7 8.7Z',
  cross: 'M8 3.5h4V8h4.5v4H12v4.5H8V12H3.5V8H8z',
  card: 'M6.5 3.5h7v13h-7z',
  sub: 'M5 4v9.5M2.5 11 5 13.5 7.5 11M15 16V6.5M12.5 9 15 6.5 17.5 9',
  shield: 'M10 3 16 5.5v4.5c0 3.6-2.6 6-6 7-3.4-1-6-3.4-6-7V5.5z',
  keyboard: 'M2.5 5.5h15v9h-15zM5 8.5h.2M8 8.5h.2M11 8.5h.2M14 8.5h.2M6 11.5h8',
  sound: 'M3.5 8h3l4-3v10l-4-3h-3zM13.5 7.5a3.5 3.5 0 0 1 0 5M15.5 5.5a6.3 6.3 0 0 1 0 9',
  mute: 'M3.5 8h3l4-3v10l-4-3h-3zM13.5 8l4 4M17.5 8l-4 4',
  music: 'M7.5 15V5l9-1.5v10M7.5 15a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM16.5 13.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  trash: 'M4 6h12M8 6V4h4v2M5.5 6l.8 10.5h7.4L14.5 6',
  pin: 'M10 17.5s5-4.6 5-9a5 5 0 0 0-10 0c0 4.4 5 9 5 9ZM10 10a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 10 10Z',
  flag: 'M5 17V3.5M5 4h9l-2 3 2 3H5',
  doc: 'M5 3h7l3.5 3.5V17H5zM12 3v3.5h3.5M7.5 10h5M7.5 13h5',
  bolt: 'M11 2.5 4.5 11H10l-1 6.5L15.5 9H10z',
  target: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 13.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM10 10.2v-.4',
  globe: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM3 10h14M10 3c2 2 2.8 4.5 2.8 7S12 15 10 17c-2-2-2.8-4.5-2.8-7S8 5 10 3Z',
  lock: 'M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9',
  swap: 'M4 7h12l-3-3M16 13H4l3 3',
  grip: 'M7.5 5h.2M12.5 5h.2M7.5 10h.2M12.5 10h.2M7.5 15h.2M12.5 15h.2',
  columns: 'M3.5 4h13v12h-13zM8 4v12M12.5 4v12',
};

/** Our names → the visual director's set (assets/icons/sprite.svg, 24px grid). Its own names work too. */
const MAP = { home: 'merkez', squad: 'kadro', tactic: 'taktik', train: 'antrenman', comps: 'rekabet', transfer: 'transfer', club: 'kulup', staff: 'ekip',
  search: 'ara', mail: 'gelen', news: 'haber', calendar: 'takvim', right: 'ileri', next: 'ileri', left: 'geri', back: 'geri', down: 'asagi', x: 'kapat',
  plus: 'arti', eye: 'goz', eyeOn: 'goz', filter: 'filtre', save: 'kaydet', sun: 'tema', moon: 'tema', gear: 'ayarlar', play: 'oynat', pause: 'duraklat',
  alert: 'uyari', info: 'bilgi', ball: 'gol', euro: 'finans', clock: 'saat', mic: 'basin', menu: 'menu', sort: 'sirala', scout: 'gozlemci', cross: 'sakatlik',
  card: 'kart', sub: 'degisiklik', sound: 'ses', music: 'muzik', lock: 'kilit', doc: 'sozlesme', chart: 'form', book: 'tarih', door: 'soyunma', heart: 'taraftar',
  shield: 'kupa', briefcase: 'yonetim', whistle: 'mac', target: 'duran', user: 'konus' };
const SPRITE = new Set('merkez kadro taktik antrenman transfer rekabet kulup ekip gelen haber finans ara ayarlar devam takvim gozlemci sozlesme liste goz sakatlik kart gol degisiklik mac tarih basin soyunma konus filtre sirala kapat geri ileri asagi arti menu kilit uyari bilgi form ses muzik hiz oynat duraklat tamekran altyapi kaydet tema kupa gorunum saat duran yonetim taraftar'.split(' '));
let spriteState = 0;
/** Inject the director's sprite once (symbols resolve as soon as it lands). */
function ensureSprite() {
  if (spriteState || typeof document === 'undefined' || typeof fetch === 'undefined') return;
  spriteState = 1;
  fetch(new URL('../../../assets/icons/sprite.svg', import.meta.url)).then((r) => (r.ok ? r.text() : '')).then((t) => {
    if (!t) return;
    const d = document.createElement('div'); d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = t; document.body.prepend(d);
  }).catch(() => { spriteState = 0; });
}

/**
 * Stroke icon element.
 * @param {string} name
 * @param {{size?:number, label?:string, cls?:string}} [o]
 */
export function icon(name, o = {}) {
  const size = o.size || 20;
  const a11y = { 'aria-hidden': o.label ? null : 'true', role: o.label ? 'img' : null, 'aria-label': o.label || null };
  const k = SPRITE.has(name) ? name : MAP[name];
  if (k) {
    ensureSprite();
    return s('svg', { class: ['ic', o.cls], width: size, height: size, viewBox: '0 0 24 24', ...a11y }, s('use', { href: `#i-${k}` }));
  }
  return s('svg', { class: ['ic', o.cls], width: size, height: size, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...a11y },
  s('path', { d: P[name] || P.info }));
}
export const ICONS = Object.keys(P);

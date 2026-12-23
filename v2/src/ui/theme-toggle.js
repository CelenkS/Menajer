// Stad: quick light/dark switch in the top bar (sun in dark, moon in light). The full choice (Koyu / Açık / Sistem)
// lives in Ayarlar > Görünüm; this button always sets an explicit theme. Styles: src/ui/css/stad-light.css (.sh-theme).
import { h, s } from './ds/dom.js';
import { act } from './port.js';

const sun = () => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('circle', { cx: 12, cy: 12, r: 4.2 }),
  s('path', { d: 'M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6' }));
const moon = () => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: 'M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z' }));

/** The sun/moon button for the shell's top bar. */
export function themeToggle() {
  const light = document.documentElement.dataset.theme === 'light';
  const label = light ? 'Koyu temaya geç' : 'Açık temaya geç';
  return h('button', { type: 'button', class: 'k-ibtn sh-theme', 'aria-label': label, 'aria-pressed': String(light), 'data-tip': label,
    onclick: () => act.setSettings({ theme: light ? 'dark' : 'light' }) }, light ? moon() : sun());
}

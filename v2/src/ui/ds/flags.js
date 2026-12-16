// Small national flags (simplified, drawn here; national flags are public symbols). 30x20 viewBox.
// Used by pickers and lists. Unknown codes get a neutral tile with the code.
const svgEl = (str) => { const tp = document.createElement('template'); tp.innerHTML = str; return /** @type {SVGElement} */ (tp.content.firstElementChild); };

const star = (cx, cy, r, rot = -90) => {
  let d = ''; for (let i = 0; i < 10; i++) { const a = (rot + i * 36) * Math.PI / 180, rr = i % 2 ? r * 0.42 : r; d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rr).toFixed(2)} ${(cy + Math.sin(a) * rr).toFixed(2)}`; }
  return `${d}Z`;
};
const hz = (...c) => c.map((x, i) => `<rect y="${(20 / c.length) * i}" width="30" height="${20 / c.length + 0.05}" fill="${x}"/>`).join('');
const vt = (...c) => c.map((x, i) => `<rect x="${(30 / c.length) * i}" width="${30 / c.length + 0.05}" height="20" fill="${x}"/>`).join('');
const nordic = (bg, cr, inner) => `<rect width="30" height="20" fill="${bg}"/><path d="M0 10H30M11 0V20" stroke="${cr}" stroke-width="${inner ? 4.4 : 3.2}"/>${inner ? `<path d="M0 10H30M11 0V20" stroke="${inner}" stroke-width="2"/>` : ''}`;
const UJ = `<rect width="15" height="10" fill="#012169"/><path d="M0 0L15 10M15 0L0 10" stroke="#fff" stroke-width="2"/><path d="M0 0L15 10M15 0L0 10" stroke="#C8102E" stroke-width=".7"/><path d="M7.5 0V10M0 5H15" stroke="#fff" stroke-width="3"/><path d="M7.5 0V10M0 5H15" stroke="#C8102E" stroke-width="1.6"/>`;

const F = {
  TR: `<rect width="30" height="20" fill="#E30A17"/><circle cx="11.4" cy="10" r="5" fill="#fff"/><circle cx="12.7" cy="10" r="4" fill="#E30A17"/><path d="${star(17.6, 10, 2.5, 180)}" fill="#fff"/>`,
  EN: `<rect width="30" height="20" fill="#fff"/><path d="M15 0V20M0 10H30" stroke="#CE1124" stroke-width="4"/>`,
  SC: `<rect width="30" height="20" fill="#005EB8"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="3.4"/>`,
  ES: `<rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/><rect x="7" y="7.6" width="3.2" height="4.8" rx=".6" fill="#AA151B" opacity=".75"/>`,
  IT: vt('#009246', '#fff', '#CE2B37'), DE: hz('#111', '#DD0000', '#FFCE00'), FR: vt('#0055A4', '#fff', '#EF4135'),
  PT: `<rect width="30" height="20" fill="#DA291C"/><rect width="12" height="20" fill="#046A38"/><circle cx="12" cy="10" r="4.2" fill="none" stroke="#FFE100" stroke-width="1.4"/><rect x="10.6" y="8.2" width="2.8" height="3.6" rx=".7" fill="#fff" stroke="#DA291C" stroke-width=".7"/>`,
  NL: hz('#AE1C28', '#fff', '#21468B'), BE: vt('#111', '#FDDA24', '#EF3340'), AT: hz('#C8102E', '#fff', '#C8102E'),
  CH: `<rect width="30" height="20" fill="#DA291C"/><path d="M15 5V15M10 10H20" stroke="#fff" stroke-width="3.2"/>`,
  DK: nordic('#C8102E', '#fff'), SE: nordic('#006AA7', '#FECC00'), NO: nordic('#BA0C2F', '#fff', '#00205B'),
  PL: hz('#fff', '#DC143C'),
  CZ: `${hz('#fff', '#D7141A')}<path d="M0 0L14 10L0 20Z" fill="#11457E"/>`,
  GR: `${Array.from({ length: 9 }, (_, i) => `<rect y="${i * 20 / 9}" width="30" height="${20 / 9 + 0.05}" fill="${i % 2 ? '#fff' : '#0D5EAF'}"/>`).join('')}<rect width="11.1" height="11.1" fill="#0D5EAF"/><path d="M5.55 0V11.1M0 5.55H11.1" stroke="#fff" stroke-width="2.2"/>`,
  RU: hz('#fff', '#0039A6', '#D52B1E'), UA: hz('#0057B7', '#FFD700'), RO: vt('#002B7F', '#FCD116', '#CE1126'),
  RS: `${hz('#C6363C', '#0C4076', '#fff')}<rect x="7" y="4.6" width="4.6" height="6.4" rx="1.6" fill="#C6363C" stroke="#fff" stroke-width=".7"/>`,
  HR: `${hz('#FF0000', '#fff', '#171796')}<g transform="translate(12.4 5.2)"><rect width="5.2" height="6.4" rx="1" fill="#fff" stroke="#171796" stroke-width=".5"/>${[0, 1, 2].flatMap((r) => [0, 1, 2].filter((c) => (r + c) % 2 === 0).map((c) => `<rect x="${c * 1.73}" y="${r * 1.6}" width="1.73" height="1.6" fill="#FF0000"/>`)).join('')}</g>`,
  BR: `<rect width="30" height="20" fill="#009739"/><path d="M15 2.4L27 10L15 17.6L3 10Z" fill="#FEDD00"/><circle cx="15" cy="10" r="4.4" fill="#012169"/><path d="M10.8 9.2C13.6 8.4 17 8.8 19.2 10.4" stroke="#fff" stroke-width=".8" fill="none"/>`,
  AR: `${hz('#74ACDF', '#fff', '#74ACDF')}<circle cx="15" cy="10" r="2.2" fill="#F6B40E"/>`,
  CO: `<rect width="30" height="10" fill="#FCD116"/><rect y="10" width="30" height="5" fill="#003893"/><rect y="15" width="30" height="5" fill="#CE1126"/>`,
  MX: `${vt('#006847', '#fff', '#CE1126')}<circle cx="15" cy="10" r="2.4" fill="#8C5A2B" opacity=".85"/><path d="M12.8 11.6Q15 13.6 17.2 11.6" stroke="#006847" stroke-width=".8" fill="none"/>`,
  US: `${Array.from({ length: 7 }, (_, i) => `<rect y="${i * 20 / 7}" width="30" height="${20 / 7 + 0.05}" fill="${i % 2 ? '#fff' : '#B22234'}"/>`).join('')}<rect width="13" height="${(20 / 7) * 4}" fill="#3C3B6E"/>${[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => `<circle cx="${1.8 + c * 3.1}" cy="${2 + r * 3.6}" r=".55" fill="#fff"/>`)).join('')}`,
  JP: `<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="5.6" fill="#BC002D"/>`,
  KR: `<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="4.6" fill="#0047A0"/><path d="M10.4 10A4.6 4.6 0 0 1 19.6 10A2.3 2.3 0 0 1 15 10A2.3 2.3 0 0 0 10.4 10Z" fill="#CD2E3A"/>${[[5, 4, 34], [25, 4, -34], [5, 16, -34], [25, 16, 34]].map(([x, y, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-2.2 -1.4H2.2M-2.2 0H2.2M-2.2 1.4H2.2" stroke="#111" stroke-width=".8"/></g>`).join('')}`,
  AU: `<rect width="30" height="20" fill="#012169"/>${UJ}<path d="${star(7.5, 15.2, 2.2)}${star(23, 4.6, 1.2)}${star(26.4, 9, 1.2)}${star(20.4, 10.2, 1.2)}${star(23, 16, 1.3)}" fill="#fff"/>`,
  SA: `<rect width="30" height="20" fill="#006C35"/><path d="M8 8.4C10 7.2 12 8.8 14 7.6S18 8.6 20 7.4S22 8.4 23 8" stroke="#fff" stroke-width="1.1" fill="none" stroke-linecap="round"/><path d="M8 13.2H22.4l1.2-.8" stroke="#fff" stroke-width="1" fill="none" stroke-linecap="round"/>`,
  NG: vt('#008751', '#fff', '#008751'),
  ND: `<rect width="30" height="20" fill="#fff"/><path d="M15 0V20M0 10H30" stroke="#CF142B" stroke-width="3.4"/>`,
  WA: `<rect width="30" height="10" fill="#fff"/><rect y="10" width="30" height="10" fill="#00AD36"/><path d="M8 14C11 8 18 8 22 11L19 12L22 14C17 13 12 15 8 14Z" fill="#C8102E"/>`,
};

/** Flag element for a country code (EN, TR, ...). */
export function flag(code, size = 20) {
  const k = String(code || '').toUpperCase(); const w = size, hgt = Math.round(size * 2 / 3);
  const body = F[k] || `<rect width="30" height="20" fill="var(--s3, #253236)"/><text x="15" y="13.6" font-size="9" font-weight="700" text-anchor="middle" fill="var(--mu, #8FA19D)" font-family="sans-serif">${k.slice(0, 3)}</text>`;
  return svgEl(`<svg class="k-flag" viewBox="0 0 30 20" width="${w}" height="${hgt}" aria-hidden="true"><defs><clipPath id="kf${k}"><rect width="30" height="20" rx="2.2"/></clipPath></defs><g clip-path="url(#kf${k})">${body}</g><rect x=".3" y=".3" width="29.4" height="19.4" rx="2" fill="none" stroke="#000" stroke-opacity=".22" stroke-width=".6"/></svg>`);
}
export const hasFlag = (code) => !!F[String(code || '').toUpperCase()];

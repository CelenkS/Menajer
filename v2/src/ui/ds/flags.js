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
  // Sık görülen diğer uyruklar (sade, geometrik çizimler)
  HU: hz('#CE2939', '#fff', '#477050'), IE: vt('#169B62', '#fff', '#FF883E'), BG: hz('#fff', '#00966E', '#D62612'),
  LT: hz('#FDB913', '#006A44', '#C1272D'), EE: hz('#0072CE', '#111', '#fff'), LV: hz('#9E3039', '#9E3039', '#fff', '#9E3039', '#9E3039'),
  AM: hz('#D90012', '#0033A0', '#F2A800'), BY: hz('#C8313E', '#C8313E', '#4AA657'),
  FI: nordic('#fff', '#003580'), IS: nordic('#02529C', '#fff', '#DC1E35'),
  SK: `${hz('#fff', '#0B4EA2', '#EE1C25')}<path d="M7 5h7v6c0 2.4-1.6 3.6-3.5 4.4C8.6 14.6 7 13.4 7 11Z" fill="#EE1C25" stroke="#fff" stroke-width=".7"/>`,
  SI: `${hz('#fff', '#0000FF', '#FF0000')}<path d="M6 4h5v4c0 1.8-1.2 2.8-2.5 3.3C7.2 10.8 6 9.8 6 8Z" fill="#0000FF" stroke="#FF0000" stroke-width=".5"/>`,
  AL: `<rect width="30" height="20" fill="#E41E20"/><path d="M15 4.5l3 3-1.2 1.2 2.2 2.3-4 4.5-4-4.5 2.2-2.3L12 7.5Z" fill="#111"/>`,
  BA: `<rect width="30" height="20" fill="#002395"/><path d="M9 0H24V15Z" fill="#FECB00"/>`,
  ME: `<rect width="30" height="20" fill="#C40308"/><rect x="1.2" y="1.2" width="27.6" height="17.6" fill="none" stroke="#D3AE3B" stroke-width="1.2"/><circle cx="15" cy="10" r="3" fill="#D3AE3B"/>`,
  MK: `<rect width="30" height="20" fill="#D20000"/><path d="M0 0L30 20M30 0L0 20M15 0V20M0 10H30" stroke="#FFE600" stroke-width="2"/><circle cx="15" cy="10" r="3.4" fill="#FFE600" stroke="#D20000" stroke-width=".8"/>`,
  GE: `<rect width="30" height="20" fill="#fff"/><path d="M15 0V20M0 10H30" stroke="#FF0000" stroke-width="3.4"/>`,
  CY: `<rect width="30" height="20" fill="#fff"/><path d="M9 9c3-3 9-3 12 0l-2 3h-8Z" fill="#D57800"/>`,
  IL: `<rect width="30" height="20" fill="#fff"/><rect y="2.4" width="30" height="2.6" fill="#0038B8"/><rect y="15" width="30" height="2.6" fill="#0038B8"/><path d="M15 6.4l3 5.2h-6Zm0 7.2l-3-5.2h6Z" fill="none" stroke="#0038B8" stroke-width=".8"/>`,
  GH: `${hz('#CE1126', '#FCD116', '#006B3F')}<path d="${star(15, 10, 2.8)}" fill="#111"/>`,
  CM: `${vt('#007A5E', '#CE1126', '#FCD116')}<path d="${star(15, 10, 2.6)}" fill="#FCD116"/>`,
  SN: `${vt('#00853F', '#FDEF42', '#E31B23')}<path d="${star(15, 10, 2.6)}" fill="#00853F"/>`,
  CI: vt('#F77F00', '#fff', '#009E60'), ML: vt('#14B53A', '#FCD116', '#CE1126'), GN: vt('#CE1126', '#FCD116', '#009460'),
  NE: `${hz('#E05206', '#fff', '#0DB02B')}<circle cx="15" cy="10" r="2" fill="#E05206"/>`,
  MA: `<rect width="30" height="20" fill="#C1272D"/><path d="${star(15, 10, 4)}" fill="none" stroke="#006233" stroke-width=".9"/>`,
  DZ: `${vt('#006233', '#fff')}<circle cx="15.6" cy="10" r="4.4" fill="#D21034"/><circle cx="16.8" cy="10" r="3.6" fill="#fff"/><path d="${star(17.6, 10, 2)}" fill="#D21034"/>`,
  TN: `<rect width="30" height="20" fill="#E70013"/><circle cx="15" cy="10" r="5" fill="#fff"/><circle cx="15.6" cy="10" r="3.4" fill="#E70013"/><circle cx="16.4" cy="10" r="2.8" fill="#fff"/>`,
  EG: `${hz('#CE1126', '#fff', '#111')}<circle cx="15" cy="10" r="1.6" fill="#C09300"/>`,
  UY: `${Array.from({ length: 9 }, (_, i) => `<rect y="${i * 20 / 9}" width="30" height="${20 / 9 + 0.05}" fill="${i % 2 ? '#0038A8' : '#fff'}"/>`).join('')}<rect width="12" height="11.1" fill="#fff"/><circle cx="6" cy="5.5" r="3" fill="#FCD116"/>`,
  CL: `${hz('#fff', '#D52B1E')}<rect width="10" height="10" fill="#0039A6"/><path d="${star(5, 5, 2.6)}" fill="#fff"/>`,
  PE: vt('#D91023', '#fff', '#D91023'), PY: hz('#D52B1E', '#fff', '#0038A8'),
  EC: `${hz('#FFDD00', '#FFDD00', '#034EA2', '#ED1C24')}<circle cx="15" cy="10" r="2.6" fill="#034EA2" stroke="#FFDD00" stroke-width=".6"/>`,
  VE: `${hz('#FFCC00', '#00247D', '#CF142B')}`, CA: `${vt('#D52B1E', '#fff', '#fff', '#D52B1E')}<path d="M15 5l1.2 2.6 1.6-.8-.6 3.4 1.8-1-.4 1.8H16v2.6h-2V13h-2.6l-.4-1.8 1.8 1-.6-3.4 1.6.8Z" fill="#D52B1E"/>`,
  KZ: `<rect width="30" height="20" fill="#00AFCA"/><circle cx="15" cy="9" r="3.4" fill="#FEC50C"/>`, AO: `${hz('#CC092F', '#111')}<circle cx="15" cy="10" r="3" fill="none" stroke="#FFCB00" stroke-width="1"/>`,
};

/** Flag element for a country code (EN, TR, ...). */
export function flag(code, size = 20) {
  const k = String(code || '').toUpperCase(); const w = size, hgt = Math.round(size * 2 / 3);
  const body = F[k] || `<rect width="30" height="20" fill="var(--s3, #253236)"/><text x="15" y="13.6" font-size="9" font-weight="700" text-anchor="middle" fill="var(--mu, #8FA19D)" font-family="sans-serif">${k.slice(0, 3)}</text>`;
  return svgEl(`<svg class="k-flag" viewBox="0 0 30 20" width="${w}" height="${hgt}" aria-hidden="true"><defs><clipPath id="kf${k}"><rect width="30" height="20" rx="2.2"/></clipPath></defs><g clip-path="url(#kf${k})">${body}</g><rect x=".3" y=".3" width="29.4" height="19.4" rx="2" fill="none" stroke="#000" stroke-opacity=".22" stroke-width=".6"/></svg>`);
}
export const hasFlag = (code) => !!F[String(code || '').toUpperCase()];

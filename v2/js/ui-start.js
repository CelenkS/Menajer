// Başlangıç menüsü, kariyer yükleme ve karakter oluşturma (avatar + menajer özellikleri)
(function () {
'use strict';
const Game = window.Game, UI = window.UI;
const esc = UI.esc, clamp = UI.clamp, ic = UI.ic;
const app = () => document.getElementById('app');

// ---------------- avatar ----------------
const AV = {
  skin: ['#F4D6BF', '#EBC09D', '#D9A47C', '#BF8560', '#9A6443', '#6E452D', '#4B2E1E'],
  hair: ['#17120F', '#33241A', '#5A3D27', '#8A6239', '#C29A62', '#E2C78F', '#7E2F1C', '#8D8D8D', '#D8D8D4'],
  hairS: [['short', 'Kısa'], ['side', 'Yandan ayrık'], ['slick', 'Geriye taralı'], ['buzz', 'Asker tıraşı'], ['curly', 'Kıvırcık'], ['long', 'Uzun'], ['receding', 'Açık alın'], ['bald', 'Kel']],
  beard: [['none', 'Yok'], ['stubble', 'Kirli sakal'], ['short', 'Kısa sakal'], ['full', 'Gür sakal'], ['goatee', 'Keçi sakal'], ['mous', 'Bıyık']],
  glass: [['none', 'Yok'], ['rect', 'Köşeli'], ['round', 'Yuvarlak']],
  outfit: [['suit', 'Takım elbise'], ['coat', 'Palto'], ['track', 'Eşofman'], ['knit', 'Kazak']],
  cloth: ['#141B26', '#20242A', '#3A3F47', '#1B2E4A', '#23372A', '#4A2C24', '#6B6F76', '#C9C3B6'],
  tie: ['#8E1B2C', '#1D3A82', '#0F4D32', '#151515', '#B9902A', 'none']
};
const defAv = () => ({ skin: 2, hair: 1, hs: 'side', beard: 'stubble', glass: 'none', outfit: 'suit', cloth: 0, tie: 0 });
const randAv = (seed) => { let s = seed || (Math.random() * 1e9) | 0; const r = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  return { skin: r(AV.skin.length), hair: r(6), hs: AV.hairS[r(7)][0], beard: AV.beard[r(AV.beard.length)][0], glass: r(4) === 0 ? AV.glass[1 + r(2)][0] : 'none', outfit: ['suit', 'suit', 'coat', 'track', 'knit'][r(5)], cloth: r(6), tie: r(6) }; };
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = f < 0 ? 0 : 255, p = Math.abs(f); r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b); return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); };
let AVN = 0;
function avatar(av, opt) {
  av = Object.assign(defAv(), av || {}); opt = opt || {};
  const id = 'av' + (++AVN);
  const sk = AV.skin[av.skin] || AV.skin[2], skD = shade(sk, -0.18), skL = shade(sk, 0.12);
  const hc = AV.hair[av.hair] || AV.hair[1], hcD = shade(hc, -0.3), hcL = shade(hc, 0.18);
  const cl = AV.cloth[av.cloth] || AV.cloth[0], clD = shade(cl, -0.35), clL = shade(cl, 0.14);
  const club = opt.club || '#B3262E';
  const tie = AV.tie[av.tie] || 'none';
  const grey = av.hair >= 7;
  // gövde
  let body = '';
  if (av.outfit === 'track') {
    const tc = opt.club || cl;
    body = `<path d="M22 240 C26 196 50 178 78 172 L100 186 L122 172 C150 178 174 196 178 240Z" fill="url(#${id}c)"/>
      <path d="M78 172 L100 186 L122 172 L118 166 L100 176 L82 166Z" fill="${shade(tc, -0.25)}"/>
      <path d="M100 186 L100 240" stroke="${shade(tc, -0.4)}" stroke-width="1.6"/>
      <path d="M40 196 C36 214 34 228 34 240" stroke="rgba(255,255,255,.75)" stroke-width="4" fill="none"/><path d="M160 196 C164 214 166 228 166 240" stroke="rgba(255,255,255,.75)" stroke-width="4" fill="none"/>
      <circle cx="132" cy="204" r="6" fill="rgba(255,255,255,.85)"/>`;
  } else if (av.outfit === 'knit') {
    body = `<path d="M22 240 C26 196 50 178 80 172 C88 182 112 182 120 172 C150 178 174 196 178 240Z" fill="url(#${id}c)"/>
      <path d="M80 172 C88 186 112 186 120 172 L116 168 C108 176 92 176 84 168Z" fill="${clD}"/>
      <path d="M86 174 L100 196 L114 174" fill="#EEF0F2" stroke="${shade('#EEF0F2', -0.15)}" stroke-width="1"/>
      ${tie !== 'none' ? `<path d="M96 178 L104 178 L102 184 L98 184Z" fill="${tie}"/>` : ''}
      <g stroke="${clD}" stroke-width="1" opacity=".45">${[0, 1, 2, 3, 4].map(i => `<path d="M${40 + i * 30} 214 v26"/>`).join('')}</g>`;
  } else {
    const coat = av.outfit === 'coat';
    body = `<path d="M18 240 C22 196 48 176 80 170 L100 214 L120 170 C152 176 178 196 182 240Z" fill="url(#${id}c)"/>
      <path d="M84 168 L100 210 L116 168 L110 164 L100 178 L90 164Z" fill="#F2F4F6"/>
      <path d="M90 164 L100 178 L110 164" fill="none" stroke="#D5DADF" stroke-width="1.2"/>
      ${tie !== 'none' ? `<path d="M96 178 L104 178 L106 184 L102 210 L100 214 L98 210 L94 184Z" fill="${tie}"/><path d="M96 178 L104 178 L103 184 L97 184Z" fill="${shade(tie, -0.25)}"/>` : `<path d="M90 164 L100 186 L110 164" fill="#F2F4F6"/>`}
      <path d="M80 170 L100 214 L88 190 L74 186 L84 176Z" fill="${clL}"/><path d="M120 170 L100 214 L112 190 L126 186 L116 176Z" fill="${clL}"/>
      <path d="M80 170 L100 214 L88 190 L74 186 L84 176Z" fill="none" stroke="${clD}" stroke-width="1.2"/><path d="M120 170 L100 214 L112 190 L126 186 L116 176Z" fill="none" stroke="${clD}" stroke-width="1.2"/>
      ${coat ? `<path d="M70 176 C66 192 66 214 70 240" stroke="${clD}" stroke-width="2" fill="none"/><path d="M130 176 C134 192 134 214 130 240" stroke="${clD}" stroke-width="2" fill="none"/><path d="M76 168 C84 160 116 160 124 168 L120 176 C112 170 88 170 80 176Z" fill="${club}" opacity=".95"/>` : `<rect x="128" y="200" width="16" height="3" rx="1.5" fill="${clD}"/><path d="M132 200 l2-6 l2 6" fill="#F2F4F6" opacity=".9"/>`}`;
  }
  // saç
  const H = {
    short: `<path d="M64 104 C60 66 82 52 102 52 C124 52 142 66 136 104 C134 90 128 80 118 76 C106 82 86 80 74 78 C68 84 66 94 64 104Z" fill="url(#${id}h)"/>`,
    side: `<path d="M63 106 C58 64 80 48 104 50 C128 52 144 70 137 106 C135 92 131 82 124 76 C110 80 92 74 84 66 C80 74 72 80 68 84 C65 92 64 100 63 106Z" fill="url(#${id}h)"/><path d="M84 66 C92 74 108 78 124 76" stroke="${hcL}" stroke-width="1.4" fill="none" opacity=".6"/>`,
    slick: `<path d="M64 102 C60 62 84 50 102 50 C122 50 142 62 136 102 C134 86 128 76 120 72 C108 68 92 68 80 72 C72 78 66 90 64 102Z" fill="url(#${id}h)"/><path d="M80 66 C94 60 112 60 126 68 M78 72 C94 66 112 66 128 74" stroke="${hcL}" stroke-width="1.2" fill="none" opacity=".55"/>`,
    buzz: `<path d="M65 102 C62 68 82 56 100 56 C120 56 140 68 135 102 C133 88 126 78 116 74 C104 72 94 72 84 74 C74 78 67 90 65 102Z" fill="${hc}" opacity=".62"/>`,
    curly: `<g fill="url(#${id}h)">${[[70, 84, 11], [80, 70, 12], [94, 62, 12], [108, 61, 12], [121, 67, 12], [131, 80, 11], [134, 94, 9], [66, 96, 9], [88, 74, 10], [114, 74, 10]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`,
    long: `<path d="M60 136 C54 96 60 56 102 52 C142 52 148 96 140 136 C138 120 137 104 135 96 C130 84 124 78 116 74 C104 80 86 80 76 76 C68 84 66 100 64 112 C63 120 62 128 60 136Z" fill="url(#${id}h)"/>`,
    receding: `<path d="M64 104 C62 82 68 70 76 66 C78 76 74 86 70 96 Z M136 104 C138 82 132 70 124 66 C122 76 126 86 130 96Z" fill="url(#${id}h)"/><path d="M84 62 C94 58 108 58 116 62 C108 64 92 64 84 62Z" fill="${hc}" opacity=".5"/>`,
    bald: `<path d="M64 106 C63 96 65 90 68 88 C68 96 68 102 66 108Z M136 106 C137 96 135 90 132 88 C132 96 132 102 134 108Z" fill="${hc}" opacity=".7"/>`
  };
  const jaw = 'M67 110 C68 140 84 156 100 156 C116 156 132 140 133 110';
  const B = {
    none: '',
    stubble: `<path d="${jaw} C130 128 118 132 112 132 C106 128 94 128 88 132 C82 132 70 128 67 110Z" fill="${hc}" opacity=".22"/><path d="M90 128 C96 125 104 125 110 128 L108 131 C102 129 98 129 92 131Z" fill="${hc}" opacity=".35"/>`,
    short: `<path d="${jaw} C130 126 120 132 112 133 C106 128 94 128 88 133 C80 132 70 126 67 110Z" fill="${hc}" opacity=".88"/><path d="M89 127 C96 123 104 123 111 127 L109 131 C102 128 98 128 91 131Z" fill="${hcD}"/>`,
    full: `<path d="M65 106 C64 146 82 166 100 166 C118 166 136 146 135 106 C132 126 120 132 112 134 C106 128 94 128 88 134 C80 132 68 126 65 106Z" fill="url(#${id}h)"/><path d="M88 126 C96 121 104 121 112 126 L110 131 C102 127 98 127 90 131Z" fill="${hcD}"/>`,
    goatee: `<path d="M90 128 C96 125 104 125 110 128 L108 131 C102 129 98 129 92 131Z" fill="${hcD}"/><path d="M92 138 C94 150 106 150 108 138 C104 141 96 141 92 138Z" fill="${hc}"/>`,
    mous: `<path d="M88 129 C95 123 105 123 112 129 C108 132 104 129 100 130 C96 129 92 132 88 129Z" fill="${hcD}"/>`
  };
  const G = {
    none: '',
    rect: `<g fill="rgba(200,225,255,.12)" stroke="#1A1A1A" stroke-width="2.2"><rect x="74" y="96" width="22" height="15" rx="3"/><rect x="104" y="96" width="22" height="15" rx="3"/></g><path d="M96 101 h8 M74 100 l-8 -2 M126 100 l8 -2" stroke="#1A1A1A" stroke-width="2"/>`,
    round: `<g fill="rgba(200,225,255,.12)" stroke="#6B5236" stroke-width="2"><circle cx="85" cy="104" r="10"/><circle cx="115" cy="104" r="10"/></g><path d="M95 102 C98 100 102 100 105 102 M75 102 l-9 -3 M125 102 l9 -3" stroke="#6B5236" stroke-width="1.8" fill="none"/>`
  };
  const browC = grey ? shade(hc, -0.25) : hcD;
  const svg = `<svg class="avt" viewBox="0 0 200 240" aria-hidden="true">
    <defs>
      <radialGradient id="${id}s" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="${skL}"/><stop offset=".65" stop-color="${sk}"/><stop offset="1" stop-color="${skD}"/></radialGradient>
      <linearGradient id="${id}h" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${hcL}"/><stop offset=".5" stop-color="${hc}"/><stop offset="1" stop-color="${hcD}"/></linearGradient>
      <linearGradient id="${id}c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${av.outfit === 'track' && opt.club ? shade(opt.club, 0.1) : clL}"/><stop offset=".6" stop-color="${av.outfit === 'track' && opt.club ? opt.club : cl}"/><stop offset="1" stop-color="${av.outfit === 'track' && opt.club ? shade(opt.club, -0.35) : clD}"/></linearGradient>
    </defs>
    ${opt.shadow !== false ? `<ellipse cx="100" cy="236" rx="78" ry="6" fill="rgba(0,0,0,.35)"/>` : ''}
    ${av.hs === 'long' ? `<path d="M62 110 C58 140 64 168 80 176 L120 176 C136 168 142 140 138 110Z" fill="${hcD}"/>` : ''}
    <path d="M86 148 L86 172 C92 180 108 180 114 172 L114 148Z" fill="${skD}"/>
    <path d="M86 160 C94 168 106 168 114 160 L114 166 C106 172 94 172 86 166Z" fill="rgba(0,0,0,.18)"/>
    ${body}
    <ellipse cx="65" cy="112" rx="6" ry="10" fill="${skD}"/><ellipse cx="135" cy="112" rx="6" ry="10" fill="${skD}"/>
    <path d="M66 100 C64 64 84 54 100 54 C116 54 136 64 134 100 C134 134 120 156 100 156 C80 156 66 134 66 100Z" fill="url(#${id}s)"/>
    ${B[av.beard] || ''}
    <path d="M78 94 C83 90 90 90 95 93" stroke="${browC}" stroke-width="3.4" stroke-linecap="round" fill="none"/>
    <path d="M105 93 C110 90 117 90 122 94" stroke="${browC}" stroke-width="3.4" stroke-linecap="round" fill="none"/>
    <ellipse cx="86" cy="104" rx="5" ry="3.4" fill="#fff"/><ellipse cx="114" cy="104" rx="5" ry="3.4" fill="#fff"/>
    <circle cx="86.6" cy="104" r="2.6" fill="#2B1D14"/><circle cx="114.6" cy="104" r="2.6" fill="#2B1D14"/>
    <circle cx="87.4" cy="103.2" r=".8" fill="#fff"/><circle cx="115.4" cy="103.2" r=".8" fill="#fff"/>
    <path d="M80 101 C84 99 89 99 92 101 M108 101 C111 99 116 99 120 101" stroke="${skD}" stroke-width="1" fill="none"/>
    <path d="M100 106 C99 114 96 118 97 121 C99 123 102 123 104 121" stroke="${skD}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <path d="M90 133 C96 137 104 137 110 133" stroke="${shade(sk, -0.38)}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M70 120 C72 132 78 142 86 148" stroke="${skD}" stroke-width="1" fill="none" opacity=".5"/>
    ${H[av.hs] || ''}
    ${G[av.glass] || ''}
  </svg>`;
  return svg;
}
UI.avatar = avatar; UI.randAv = randAv;
// ---------- fotoğrafı olmayan oyuncu ve ekip üyeleri için kalıcı çizim yüz ----------
const AFR = /Nigeria|Ghana|Senegal|Ivoire|Cameroon|Mali|Congo|Guinea|Gambia|Angola|Cape Verde|Burkina|Togo|Benin|Sierra|Liberia|Kenya|Zambia|Zimbabwe|Gabon|Niger|Chad|Sudan|Uganda|Tanzania|Mozambique|Equatorial|Comoros|Mauritania|Burundi|Rwanda|Haiti|Jamaica|Trinidad|Curacao|Suriname|Martinique|Guadeloupe|Barbados|Bermuda|Grenada|Saint/;
const MIX = /Brazil|France|England|Netherlands|Belgium|Portugal|Colombia|Ecuador|Venezuela|Panama|Costa Rica|United States|Canada|Wales|Sweden|Germany|Switzerland|Honduras|Dominican|Cuba/;
const EAS = /Japan|Korea|China|Vietnam|Thailand|Indonesia|Malaysia|Philippines|Singapore|Hong Kong|Taiwan|Mongolia|Uzbekistan|Kyrgyzstan/;
const NOR = /Norway|Denmark|Iceland|Finland|Scotland|Ireland|Northern Ireland|Estonia|Latvia|Lithuania|Faroe/;
const MED = /Türkiye|Turkey|Morocco|Algeria|Tunisia|Egypt|Saudi|Iraq|Iran|Qatar|Emirates|Jordan|Syria|Lebanon|Israel|Albania|Kosovo|Greece|Italy|Spain|Argentina|Uruguay|Mexico|Paraguay|Chile|Peru|Bolivia|Georgia|Armenia|Azerbaijan|Cyprus|Malta|Kuwait|Oman|Bahrain|Libya|Palestine/;
const PAV = new Map();
function seedR(seed) { let s = (seed >>> 0) || 1; return n => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s % n; }; }
function pickAv(seed, nat, age, kind) {
  const r = seedR(seed * 2654435761); const n = String(nat || '');
  let skin, hair;
  if (AFR.test(n)) { skin = 4 + r(3); hair = r(2); }
  else if (EAS.test(n)) { skin = r(2); hair = r(2); }
  else if (NOR.test(n)) { skin = r(2); hair = [1, 2, 3, 4, 5, 5][r(6)]; }
  else if (MIX.test(n)) { const k = r(10); skin = k < 3 ? 4 + r(3) : k < 5 ? 2 + r(2) : r(3); hair = skin >= 4 ? r(2) : [0, 1, 2, 3, 4][r(5)]; }
  else if (MED.test(n)) { skin = 1 + r(3); hair = r(3); }
  else { skin = r(3); hair = [0, 1, 2, 3, 4][r(5)]; }
  if (age >= 38 && r(3) === 0) hair = 7; if (age >= 52 && r(2) === 0) hair = 8;
  const dark = skin >= 4;
  const styles = kind === 'staff' ? (age >= 45 ? ['short', 'side', 'receding', 'bald', 'slick', 'buzz'] : ['short', 'side', 'slick', 'buzz', 'receding'])
    : dark ? ['buzz', 'buzz', 'curly', 'short', 'curly', 'bald'] : ['short', 'side', 'slick', 'buzz', 'short', 'curly', 'long', 'side'];
  const beards = kind === 'staff' ? ['none', 'stubble', 'short', 'full', 'goatee', 'mous', 'none'] : age < 21 ? ['none', 'none', 'none', 'stubble'] : ['none', 'none', 'stubble', 'stubble', 'short', 'full', 'goatee'];
  return { skin, hair, hs: styles[r(styles.length)], beard: beards[r(beards.length)], glass: kind === 'staff' && r(4) === 0 ? ['rect', 'round'][r(2)] : 'none',
    outfit: kind === 'staff' ? ['suit', 'track', 'track', 'knit', 'coat'][r(5)] : 'track', cloth: r(6), tie: kind === 'staff' ? r(6) : 5 };
}
let PAVN = 0;
function crop(svg) { return svg.replace('viewBox="0 0 200 240"', 'viewBox="52 46 96 116"').replace(/id="(av\d+)/g, 'id="$1').replace(/<ellipse cx="100" cy="236"[^>]*\/>/, ''); }
function uniq(svg) { const u = 'q' + (++PAVN).toString(36); return svg.replace(/av(\d+)([shc])\b/g, (m, a, b) => u + a + b); }
UI.pav = function (p) {
  if (!p) return UI.SIL; const key = p.id + ':' + (p.club || 0);
  let svg = PAV.get(key);
  if (!svg) { const c = p.club && Game.C(p.club); const age = Game.age ? Game.age(p) : 25;
    svg = crop(avatar(pickAv(p.id, p.nat, age, 'player'), { club: c ? c.color : '#3A4A5A', shadow: false })); if (PAV.size > 4000) PAV.clear(); PAV.set(key, svg); }
  return uniq(svg);
};
UI.sav = function (s) {
  if (!s) return UI.SIL; const name = s.name || ''; let h = 7; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const key = 's' + h; let svg = PAV.get(key);
  if (!svg) { const age = s.age || (s.born ? 2026 - s.born : 45); const c = Game.S && Game.S.club ? Game.myClub() : null;
    svg = crop(avatar(pickAv(h, s.nat, age, 'staff'), { club: c ? c.color : null, shadow: false })); PAV.set(key, svg); }
  return uniq(svg);
};
UI.pavById = id => UI.pav(Game.P(id));


// ---------------- yardımcılar ----------------
const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); if (m < 1) return 'az önce'; if (m < 60) return m + ' dk önce'; const h = Math.round(m / 60); if (h < 24) return h + ' saat önce'; const d = Math.round(h / 24); return d < 30 ? d + ' gün önce' : new Date(ts).toLocaleDateString('tr-TR'); };
const fmtD = d => d ? Game.fmtDate(d) : '';
const NATS = ['Türkiye', 'Almanya', 'Arjantin', 'Avusturya', 'Azerbaycan', 'Belçika', 'Bosna-Hersek', 'Brezilya', 'Bulgaristan', 'Danimarka', 'Fransa', 'Gürcistan', 'Hırvatistan', 'Hollanda', 'İngiltere', 'İrlanda', 'İskoçya', 'İspanya', 'İsveç', 'İsviçre', 'İtalya', 'Japonya', 'Kanada', 'Kolombiya', 'KKTC', 'Macaristan', 'Meksika', 'Norveç', 'Polonya', 'Portekiz', 'Romanya', 'Rusya', 'Sırbistan', 'Slovenya', 'Ukrayna', 'Uruguay', 'ABD', 'Yunanistan', 'Galler', 'Çekya'];
const QNAMES = ['Kerem Aydın', 'Murat Ersoy', 'Emre Kaplan', 'Serkan Uçar', 'Onur Tekin', 'Barış Gündoğdu', 'Levent Saraç', 'Tolga Erdem'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const SVM = {}; // kayıt kartları: her kariyerin dünyası ayrı, renk ve arma kayıttan okunur
const clubCol = cid => { const m = SVM[cid]; if (m) return m.col || null; const c = cid && Game.C(cid); return c ? c.color : null; };
const mCrest = (m, s) => m.col ? `<span class="crest" style="--s:${s}px">${UI.shield({ id: 'm' + m.cid + s, color: m.col, color2: m.col2, name: m.club })}</span>` : (DB.crestUrl({ id: m.cid }) ? `<span class="crest" style="--s:${s}px"><img src="${DB.crestUrl({ id: m.cid })}" alt="" referrerpolicy="no-referrer"></span>` : '');

// ---------------- ana menü ----------------
UI.renderStart = function () {
  document.documentElement.style.setProperty('--club', '#2D6BE4');
  document.documentElement.style.setProperty('--kit1', '#2D6BE4'); document.documentElement.style.setProperty('--kit2', '#F2B33D');
  const saves = Game.saves(); for (const k in saves) if (saves[k].cid) SVM[saves[k].cid] = saves[k]; const keys = Object.keys(saves).sort((a, b) => saves[b].ts - saves[a].ts);
  const last = keys[0] && saves[keys[0]];
  const lastCard = last ? `<button class="tl tl-last" data-act="load" data-k="${keys[0]}" style="--cc:${clubCol(last.cid) || '#2D6BE4'}">
      <span class="tl-k">Kaldığın yerden devam et</span>
      <span class="tl-lc">${last.cid ? mCrest(last, 84) : `<span class="tl-free">${ic('job')}</span>`}
        <span><b class="tl-club">${esc(last.club)}</b><span class="tl-sub">${esc(last.lg || 'Kulüpsüz')}</span></span></span>
      <span class="tl-meta"><span><small>Oyun tarihi</small><b>${fmtD(last.date)}</b></span><span><small>Menajer</small><b>${esc(last.manager)}</b></span><span><small>Son kayıt</small><b>${ago(last.ts)}</b></span></span>
      <span class="tl-go">Devam et ${ic('next')}</span>
    </button>` : `<button class="tl tl-last tl-empty" data-act="newcareer"><span class="tl-k">İlk kariyerin</span><b class="tl-club">Teknik direktör koltuğu seni bekliyor</b><span class="tl-sub">Profilini oluştur, kulübünü seç ve 2026/27 sezonuna başla.</span><span class="tl-go">Kariyer oluştur ${ic('next')}</span></button>`;
  const heroAv = last && last.av ? last.av : defAv();
  app().innerHTML = `<div class="sm-wrap">
    <div class="sm-bg" aria-hidden="true"><svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="smP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14523A" stop-opacity="0"/><stop offset=".5" stop-color="#14523A" stop-opacity=".5"/><stop offset="1" stop-color="#0F3F2C"/></linearGradient><radialGradient id="smL" cx=".5" cy="0" r=".7"><stop offset="0" stop-color="#FFF6DA" stop-opacity=".22"/><stop offset="1" stop-color="#FFF6DA" stop-opacity="0"/></radialGradient></defs>
      <rect width="1600" height="900" fill="url(#smL)"/>
      <path d="M380 560 L1220 560 L1700 900 L-100 900Z" fill="url(#smP)"/>
      <g fill="none" stroke="rgba(255,255,255,.2)" stroke-width="2"><path d="M380 560 L1220 560 L1700 900 L-100 900Z"/><path d="M800 560 V900"/><ellipse cx="800" cy="690" rx="170" ry="44"/><path d="M380 560 L300 640 L520 640 L560 560"/><path d="M1220 560 L1300 640 L1080 640 L1040 560"/></g>
      <g fill="rgba(255,255,255,.04)">${Array.from({ length: 26 }, (_, i) => `<rect x="${i * 64}" y="${360 + (i % 3) * 6}" width="58" height="${200 - (i % 3) * 6}"/>`).join('')}</g>
      <g>${[180, 520, 1080, 1420].map(x => `<g transform="translate(${x} 90)"><rect x="-4" y="40" width="8" height="300" fill="rgba(255,255,255,.06)"/><rect x="-46" y="0" width="92" height="40" rx="4" fill="rgba(255,255,255,.12)"/>${[0, 1, 2, 3].map(i => `<circle cx="${-33 + i * 22}" cy="20" r="7" fill="#FFF8E4" opacity=".9"/>`).join('')}</g>`).join('')}</g>
    </svg></div>
    <header class="sm-head"><div class="sm-mark"><span class="mk">M</span><span><small>2026/27 sezonu</small></span></div><div class="sm-hr"><button class="sm-lnk" data-act="theme">${UI.theme() === 'light' ? 'Karanlık mod' : 'Aydınlık mod'}</button><button class="sm-lnk" data-act="credits">Veri ve lisanslar</button></div></header>
    <main class="sm-main"><div class="sm-left">
      <div class="sm-hero"><h1>Menajer</h1><p>${keys.length ? `${keys.length} kariyer kayıtlı. Kaldığın yerden devam edebilir ya da yeni bir hikâye başlatabilirsin.` : 'Gerçek kulüp ve oyuncularla ya da her kariyerde yeniden üretilen sanal bir dünyada başla. Alt liglerden kıta kupalarına; taktiğini kur, altyapından yıldız çıkar, yönetimi ikna et.'}</p></div>
      <div class="sm-tiles">
        ${lastCard}
        <button class="tl tl-new" data-act="newcareer"><span class="tl-ic">${ic('plus')}</span><b>Yeni kariyer</b><span class="tl-d">Karakterini oluştur, geçmişini ve yeteneklerini seç.</span></button>
        <button class="tl tl-load" data-act="loadlist"><span class="tl-ic">${ic('save')}</span><b>Kariyer yükle</b><span class="tl-d">${keys.length ? keys.length + ' kayıtlı kariyer' : 'Henüz kayıt yok'}</span></button>
        <button class="tl tl-quick" data-act="quick"><span class="tl-ic">${ic('play')}</span><b>Hızlı başlangıç</b><span class="tl-d">Hazır profille doğrudan kulüp seçimine geç.</span></button>
        <button class="tl tl-info" data-act="credits"><span class="tl-ic">${ic('board')}</span><b>Veritabanı</b><span class="tl-d">38 lig · 670 kulüp · 22.000+ oyuncu</span></button>
      </div></div>
      <figure class="sm-fig"><div class="sm-spot"></div>${avatar(heroAv, { club: last && clubCol(last.cid) })}<figcaption>${last ? `<b>${esc(last.manager)}</b><span>${esc(last.club)}</span>` : `<b>Yeni teknik direktör</b><span>Kulüp bekleniyor</span>`}</figcaption></figure>
    </main>
    ${keys.length > 1 ? `<section class="sm-recent"><h3>Diğer kariyerler</h3><div class="sm-rl">${keys.slice(1, 5).map(k => saveCard(k, saves[k])).join('')}</div></section>` : ''}
  </div>`;
  UI.bind(app());
};
function saveCard(k, s) {
  return `<div class="svc" style="--cc:${clubCol(s.cid) || '#2D6BE4'}"><button class="svc-b" data-act="load" data-k="${k}">
    <span class="svc-av">${avatar(s.av, { shadow: false, club: clubCol(s.cid) })}</span>
    <span class="grow"><b>${esc(s.manager)}</b><span class="svc-c">${s.cid ? mCrest(s, 20) : ''}${esc(s.club)}</span><span class="svc-m">${fmtD(s.date)} · ${ago(s.ts)}</span></span></button>
    <button class="svc-x" data-act="delsave" data-k="${k}" aria-label="Kaydı sil">${ic('x')}</button></div>`;
}
UI.act('loadlist', function () {
  const saves = Game.saves(); for (const k in saves) if (saves[k].cid) SVM[saves[k].cid] = saves[k]; const keys = Object.keys(saves).sort((a, b) => saves[b].ts - saves[a].ts);
  app().innerHTML = `<div class="sm-wrap sm-page"><header class="sm-head"><button class="sm-back" data-act="home0">${ic('back')}<span>Ana menü</span></button><div class="sm-mark"><span class="mk">M</span><span><b>Kariyer yükle</b><small>${keys.length} kayıt</small></span></div></header>
    ${keys.length ? `<div class="sv-grid">${keys.map(k => saveCard(k, saves[k])).join('')}</div>` : `<div class="sv-empty"><b>Kayıtlı kariyer yok</b><p class="mu">Yeni bir kariyer başlattığında burada görünecek. Oyun her iki haftada bir otomatik kaydedilir.</p><button class="btn pri" data-act="newcareer">Yeni kariyer</button></div>`}
  </div>`;
  UI.bind(app());
});
UI.act('home0', () => UI.renderStart());
UI.act('credits', function () {
  UI.sheet(`<h2>Veri ve lisanslar</h2><div class="tx2 sm" style="line-height:1.65">
    <p>Oyundaki kulüpler, oyuncular, teknik direktörler, başkanlar ve stadyumlar kurgusaldır; her yeni kariyerde yeniden üretilir. Gerçek kişi ve kulüplerle olası benzerlikler tesadüfidir. Ülkeler ve şehirler gerçektir.</p>
    <p>Lig güçleri ve uyruk dağılımları, Transfermarkt kaynaklı açık veri setindeki (transfermarkt-datasets, CC0) toplu istatistiklerden ayarlanmıştır. Eski sürümde başlatılmış kariyerler gerçek veriyle açılmaya devam eder.</p>
    <p>Yazı tipleri: Outfit, Barlow Semi Condensed ve Barlow Condensed (SIL Open Font License).</p>
    <p>Stat sesleri Freesound.org'daki gerçek kayıtlardan kesilip düzenlenmiştir. Creative Commons Attribution 4.0 (CC BY 4.0) lisanslı kayıtlar: "Crowd - Applause - Clapping" – GregorQuendel; "Cambuur_Utrech1" – escortmarius; "Football-crowd-near-miss-from-freekick" – paulw2k; "Football-match_Cheering_Large-crowd_Ambience" – Dan_AudioFile.</p>
    <p>CC0 (kamu malı) kayıtlar: itmightgetloud (Millerntor stat ambiyansı), Vogyik, huubjeroen, D.jones, FoolBoyMedia, kyles, felix.blume, Urkki69, HowardV, NeoSpica, AxelTheCocker02, elise_admina, zedkah, ShangusBurger, mrrap4food, Rosa-Orenes256, SpliceSound, musita182, bittermelonheart. Emekleri için teşekkürler.</p></div>`);
});

// ---------------- karakter oluşturma ----------------
const NC = UI.NC2 = { step: 0, p: null, mode: 'club', lg: 'TR1', q: '' };
const STEPS = [['id', 'Kimlik'], ['look', 'Görünüm'], ['past', 'Geçmiş'], ['attr', 'Yetenekler'], ['go', 'Başlangıç']];
const ABASE = 8, AMIN = 3, AMAX = 18;
const pool = p => 10 + ({ none: 0, c: 1, b: 2, a: 3, pro: 4 }[p.lic] || 0) + ({ none: 0, amat: 1, semi: 1, pro: 2, intl: 3 }[p.past] || 0);
const spent = p => Game.MATTR.reduce((s, a) => s + (p.at[a.k] - ABASE), 0);
const PRESETS = [
  ['Taktisyen', { tac: 16, mot: 9, man: 9, yth: 8, med: 8, neg: 10 }],
  ['Motivatör', { tac: 9, mot: 16, man: 14, yth: 8, med: 9, neg: 8 }],
  ['Gençlerin hocası', { tac: 10, mot: 9, man: 11, yth: 17, med: 7, neg: 8 }],
  ['Medya ustası', { tac: 9, mot: 11, man: 10, yth: 7, med: 16, neg: 11 }],
  ['Dengeli', { tac: 11, mot: 11, man: 11, yth: 10, med: 10, neg: 10 }]
];
function newProfile() { return { name: '', nat: 'Türkiye', bd: 14, bm: 3, born: 1984, past: 'pro', lic: 'a', style: 'balanced', av: randAv(), at: Object.fromEntries(Game.MATTR.map(a => [a.k, ABASE])) }; }
function fitPool(p) { // havuz küçülürse fazlayı en yüksekten geri al
  let over = spent(p) - pool(p);
  while (over > 0) { const k = Game.MATTR.map(a => a.k).sort((a, b) => p.at[b] - p.at[a])[0]; p.at[k]--; over--; }
}
// dünya seçimi: gerçek veri (sabit kulüp ve oyuncular) ya da her kariyerde yeni üretilen kurgusal dünya; kayıtlar kendi dünyasıyla açılır, ikisi karışmaz
function worldPick(quick) {
  NC.quick = !!quick;
  app().innerHTML = `<div class="sm-wrap sm-page"><header class="sm-head"><button class="sm-back" data-act="home0">${ic('back')}<span>Ana menü</span></button><div class="sm-mark"><span class="mk">M</span><span><b>${quick ? 'Hızlı başlangıç' : 'Yeni kariyer'}</b><small>Hangi dünyada çalışacaksın?</small></span></div></header>
    <div class="wp-grid">
      <button class="wp-c wp-real" data-act="ncworld" data-v="real"><span class="wp-k">Gerçek dünya</span><b>Gerçek kulüpler, gerçek oyuncular</b><p>Bildiğin ligler, kulüpler ve kadrolar 2026/27 sezonu başındaki haliyle. Her kariyer aynı başlangıçtan açılır.</p><ul><li>38 lig, 670 kulüp</li><li>22.000+ gerçek oyuncu</li><li>Gerçek kadrolar ve stadyumlar</li></ul><span class="wp-go">Gerçek dünyayı seç ${ic('next')}</span></button>
      <button class="wp-c wp-fic" data-act="ncworld" data-v="fic"><span class="wp-k">Sanal dünya</span><b>Gerçek ülkeler, kurgusal kulüpler</b><p>Kulüpler, oyuncular, derbiler ve kupalar her kariyer için baştan üretilir. Kimseyi tanımazsın, her şeyi gözlemcilerin keşfeder.</p><ul><li>Her kariyerde yeni dünya</li><li>Alt ligler ve kıta kupaları</li><li>Kurgusal oyuncular ve armalar</li></ul><span class="wp-go">Sanal dünyayı seç ${ic('next')}</span></button>
    </div></div>`;
  UI.bind(app());
}
UI.act('newcareer', () => worldPick(false));
UI.act('quick', () => worldPick(true));
UI.act('ncworld', d => {
  const real = d.v === 'real'; const quick = NC.quick;
  app().innerHTML = `<div class="boot"><div class="boot-mark">M</div><div class="boot-t">${real ? 'Gerçek dünya yükleniyor…' : 'Yeni dünya oluşturuluyor…'}</div></div>`;
  setTimeout(async () => {
    if (real) { Game.resetWorld(); await Game.loadWorld('real'); } else await Game.newWorld();
    NC.p = newProfile(); NC.mode = 'club';
    if (quick) { NC.p.name = QNAMES[(Math.random() * QNAMES.length) | 0]; Object.assign(NC.p.at, PRESETS[4][1]); fitPool(NC.p); fillPool(NC.p, PRESETS[4][1]); NC.step = 4; } else NC.step = 0;
    draw();
  }, 30);
});

function preview(p) {
  const rep = Game.startRep(p.past, p.lic); const ag = 2026 - p.born - (p.bm > 6 ? 1 : 0);
  return `<aside class="nc-prev">
    <div class="nc-fig"><div class="sm-spot"></div>${avatar(p.av)}</div>
    <div class="nc-id"><b>${esc(p.name || 'Adını yaz')}</b><span>${esc(p.nat)} · ${ag} yaşında</span></div>
    <div class="nc-rep"><div class="row"><span class="grow mu sm">Başlangıç itibarı</span><b class="num">${rep}</b><span class="pill gold">${Game.repText(rep)}</span></div><div class="repbar"><i style="width:${rep}%"></i></div></div>
    <div class="nc-ats">${Game.MATTR.map(a => `<div><span>${a.n}</span><i><em style="width:${p.at[a.k] / 20 * 100}%"></em></i><b class="num">${p.at[a.k]}</b></div>`).join('')}</div>
    <div class="nc-st mu xs">${esc(Game.STYLES[p.style].n)} · ${esc((Game.LIC.find(x => x.k === p.lic) || {}).n)}</div>
  </aside>`;
}
function sw(field, list, cur, kind) {
  return `<div class="sw">${list.map((c, i) => `<button class="${cur === i ? 'on' : ''}" style="--c:${c === 'none' ? 'transparent' : c}" data-act="ncav" data-f="${field}" data-v="${i}" aria-label="${kind} ${i + 1}">${c === 'none' ? ic('x') : ''}</button>`).join('')}</div>`;
}
function chips(field, list, cur) { return `<div class="chips">${list.map(([k, n]) => `<button class="${cur === k ? 'on' : ''}" data-act="ncav" data-f="${field}" data-v="${k}">${n}</button>`).join('')}</div>`; }
function draw() {
  const p = NC.p; const s = STEPS[NC.step][0]; let h = '';
  if (s === 'id') {
    h = `<h2>Kimsin?</h2><p class="mu">Kulüp başkanları, oyuncular ve basın seni bu isimle tanıyacak.</p>
      <div class="field"><label for="ncName">Adın ve soyadın</label><input class="inp big" id="ncName" value="${esc(p.name)}" placeholder="Örn. Kerem Aydın" maxlength="40" autocomplete="off"></div>
      <div class="nc-g2"><div class="field"><label for="ncNat">Uyruk</label><select class="inp" id="ncNat">${NATS.map(n => `<option ${n === p.nat ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label>Doğum tarihi</label><div class="nc-dob"><select class="inp" id="ncBd">${Array.from({ length: 31 }, (_, i) => `<option ${i + 1 === p.bd ? 'selected' : ''}>${i + 1}</option>`).join('')}</select><select class="inp" id="ncBm">${MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === p.bm ? 'selected' : ''}>${m}</option>`).join('')}</select><select class="inp" id="ncBy">${Array.from({ length: 41 }, (_, i) => 1996 - i).map(y => `<option ${y === p.born ? 'selected' : ''}>${y}</option>`).join('')}</select></div></div></div>
      <p class="mu sm">Yaşın oyun içinde ilerler. Genç bir hoca uzun bir kariyer planlayabilir; tecrübeli isimler ise yönetimlerden daha çok saygı görür.</p>`;
  } else if (s === 'look') {
    h = `<h2>Görünüm</h2><p class="mu">Kenar çizgisindeki halin. Sonradan da değiştirebilirsin.</p>
      <div class="nc-look">
        <div class="field"><label>Ten rengi</label>${sw('skin', AV.skin, p.av.skin, 'Ten')}</div>
        <div class="field"><label>Saç modeli</label>${chips('hs', AV.hairS, p.av.hs)}</div>
        <div class="field"><label>Saç rengi</label>${sw('hair', AV.hair, p.av.hair, 'Saç')}</div>
        <div class="field"><label>Sakal</label>${chips('beard', AV.beard, p.av.beard)}</div>
        <div class="field"><label>Gözlük</label>${chips('glass', AV.glass, p.av.glass)}</div>
        <div class="field"><label>Kıyafet</label>${chips('outfit', AV.outfit, p.av.outfit)}</div>
        <div class="field"><label>Kıyafet rengi</label>${sw('cloth', AV.cloth, p.av.cloth, 'Renk')}</div>
        ${p.av.outfit === 'suit' || p.av.outfit === 'coat' || p.av.outfit === 'knit' ? `<div class="field"><label>Kravat</label>${sw('tie', AV.tie, p.av.tie, 'Kravat')}</div>` : ''}
      </div>
      <button class="btn" data-act="ncrand">${ic('swap')} Rastgele görünüm</button>`;
  } else if (s === 'past') {
    h = `<h2>Futbol geçmişin</h2><p class="mu">Oynadığın seviye ve lisansın başlangıç itibarını ve yetenek puanı havuzunu belirler.</p>
      <div class="field"><label>Oyunculuk kariyeri</label><div class="opt">${Game.PAST.map(x => `<button class="${p.past === x.k ? 'on' : ''}" data-act="ncset" data-f="past" data-v="${x.k}"><b>${x.n}</b><span>+${x.r} itibar</span></button>`).join('')}</div></div>
      <div class="field"><label>Antrenörlük lisansı</label><div class="opt">${Game.LIC.map(x => `<button class="${p.lic === x.k ? 'on' : ''}" data-act="ncset" data-f="lic" data-v="${x.k}"><b>${x.n}</b><span>+${x.r} itibar</span></button>`).join('')}</div><p class="mu xs">Üst düzey kulüpler UEFA Pro, orta ölçekli kulüpler en az UEFA B ister.</p></div>
      <div class="field"><label>Oyun felsefen</label><div class="opt opt2">${Object.entries(Game.STYLES).map(([k, st]) => `<button class="${p.style === k ? 'on' : ''}" data-act="ncset" data-f="style" data-v="${k}"><b>${st.n}</b><span>${st.d}</span></button>`).join('')}</div><p class="mu xs">Felsefene uygun kadrosu olan kulüpler sana daha sıcak bakar.</p></div>`;
  } else if (s === 'attr') {
    const left = pool(p) - spent(p);
    h = `<h2>Yeteneklerin</h2><p class="mu">Puanlarını dağıt. Her özellik oyunda gerçek bir etkiye sahip. Bir özelliği düşürüp başka birine puan aktarabilirsin.</p>
      <div class="nc-pool ${left === 0 ? 'done' : ''}"><span>Dağıtılacak puan</span><b class="num">${left}</b><span class="mu xs">Havuz: ${pool(p)} (lisans ve geçmişe göre)</span></div>
      <div class="chips" style="margin-bottom:14px"><span class="mu xs" style="align-self:center;margin-right:4px">Hazır profiller</span>${PRESETS.map(([n], i) => `<button data-act="ncpre" data-i="${i}">${n}</button>`).join('')}</div>
      <div class="nc-at">${Game.MATTR.map(a => { const v = p.at[a.k]; return `<div class="nca"><div class="grow"><b>${a.n}</b><div class="mu xs">${a.d}</div></div>
        <div class="nca-c"><button data-act="ncat" data-k="${a.k}" data-d="-1" ${v <= AMIN ? 'disabled' : ''} aria-label="${a.n} azalt">−</button><span class="nca-v ${UI.vcls ? '' : ''}"><i style="width:${v / 20 * 100}%"></i><b class="num">${v}</b></span><button data-act="ncat" data-k="${a.k}" data-d="1" ${v >= AMAX || left <= 0 ? 'disabled' : ''} aria-label="${a.n} artır">+</button></div></div>`; }).join('')}</div>`;
  } else {
    h = goStep();
  }
  const last = NC.step === STEPS.length - 1;
  app().innerHTML = `<div class="sm-wrap sm-page nc">
    <header class="sm-head"><button class="sm-back" data-act="home0">${ic('back')}<span>Ana menü</span></button>
      <nav class="nc-steps">${STEPS.map(([k, n], i) => `<button class="${i === NC.step ? 'on' : i < NC.step ? 'done' : ''}" data-act="ncstep" data-i="${i}"><i>${i + 1}</i>${n}</button>`).join('')}</nav></header>
    <div class="nc-body">${preview(p)}<section class="nc-form">${h}
      ${!last ? `<div class="nc-nav">${NC.step ? `<button class="btn" data-act="ncprev">Geri</button>` : ''}<button class="btn pri" data-act="ncnext">Devam: ${STEPS[NC.step + 1][1]}</button></div>` : ''}</section></div>
  </div>`;
  UI.bind(app());
  const nm = document.getElementById('ncName'); if (nm) { nm.oninput = () => { p.name = nm.value.trim(); const b = app().querySelector('.nc-id b'); if (b) b.textContent = p.name || 'Adını yaz'; }; if (!p.name) nm.focus(); }
  for (const [id, f] of [['ncNat', 'nat'], ['ncBd', 'bd'], ['ncBm', 'bm'], ['ncBy', 'born']]) { const el = document.getElementById(id); if (el) el.onchange = () => { p[f] = f === 'nat' ? el.value : +el.value; draw(); }; }
  const sel = document.getElementById('ncLg'); if (sel) sel.onchange = () => { NC.lg = sel.value; draw(); };
  const q = document.getElementById('ncQ'); if (q) q.oninput = () => { NC.q = q.value; const pos = q.selectionStart; draw(); const q2 = document.getElementById('ncQ'); q2.focus(); q2.setSelectionRange(pos, pos); };
}
function goStep() {
  const p = NC.p, rep = Game.startRep(p.past, p.lic), W = Game.W;
  const lgs = Object.values(W.leagues).sort((a, b) => (a.tier - b.tier) || ((b.id === 'TR1') - (a.id === 'TR1')) || ((b.id === 'TR2') - (a.id === 'TR2')) || a.country.localeCompare(b.country, 'tr'));
  const lg = W.leagues[NC.lg];
  const qq = NC.q.trim().toLocaleLowerCase('tr');
  let clubs = qq.length >= 2 ? Object.values(W.clubs).filter(c => c.name.toLocaleLowerCase('tr').includes(qq)) : lg.clubs.map(id => W.clubs[id]);
  clubs = clubs.sort((a, b) => b.rep - a.rep).slice(0, 60);
  const card = c => { const L = W.leagues[c.lg]; const need = clamp(Math.round(c.rep - 20 + (L.tier === 2 ? -4 : 0)), 0, 99); const licOk = !(c.rep > 70 && p.lic !== 'pro') && !(c.rep > 55 && ['none', 'c'].includes(p.lic)); const ok = rep >= need && licOk; const ex = Game.expectation(c.id);
    return `<button class="ncc ${ok ? '' : 'lock'}" data-act="ncclub2" data-id="${c.id}" data-ok="${ok ? 1 : 0}" data-why="${!licOk ? 'Bu kulüp UEFA ' + (c.rep > 70 ? 'Pro' : 'B') + ' lisansı istiyor.' : 'Gerekli itibar: ' + need + '.'}" style="--cc:${c.color}">
      ${UI.crest(c.id, 46)}<span class="grow"><b>${esc(c.name)}</b><span class="mu xs">${qq.length >= 2 ? esc(L.name) + ' · ' : ''}Beklenti: ${esc(ex.n)}</span>
      <span class="ncc-f"><span><small>Kadro</small>${UI.money(c.value)}</span><span><small>Bütçe</small>${UI.money(c.budget)}</span><span><small>Stat</small>${(c.seats || 0).toLocaleString('tr-TR')}</span></span></span>
      ${ok ? `<span class="pill green">Uygun</span>` : `<span class="pill">${licOk ? need + ' itibar' : 'Lisans'}</span>`}</button>`; };
  return `<h2>Nasıl başlamak istersin?</h2>
    <div class="opt opt2" style="margin-bottom:18px"><button class="${NC.mode === 'club' ? 'on' : ''}" data-act="ncmode2" data-v="club"><b>Bir kulübün başına geç</b><span>İtibarına uygun kulüpler seninle hemen sözleşme imzalar.</span></button>
      <button class="${NC.mode === 'free' ? 'on' : ''}" data-act="ncmode2" data-v="free"><b>Boşta başla</b><span>İş merkezinden başvur, sezon içinde kovulan hocaların yerine aday ol.</span></button></div>
    ${NC.mode === 'free' ? `<div class="nc-nav"><button class="btn" data-act="ncprev">Geri</button><button class="btn pri" data-act="ncstart">Kariyere başla</button></div>` : `
    <div class="nc-lg"><select class="inp" id="ncLg">${lgs.map(l => `<option value="${l.id}" ${l.id === NC.lg ? 'selected' : ''}>${esc(l.country)} · ${esc(l.name)}</option>`).join('')}</select><input class="inp" id="ncQ" placeholder="Tüm liglerde kulüp ara" value="${esc(NC.q)}"></div>
    <div class="ncc-grid">${clubs.map(card).join('') || '<p class="mu">Kulüp bulunamadı.</p>'}</div>
    <div class="nc-nav"><button class="btn" data-act="ncprev">Geri</button></div>`}`;
}
function readId() { const nm = document.getElementById('ncName'); if (nm) NC.p.name = nm.value.trim(); }
UI.act('ncstep', d => { readId(); const i = +d.i; if (i > 0 && !NC.p.name) { UI.toast('Önce adını yaz.'); return; } NC.step = i; draw(); window.scrollTo(0, 0); });
UI.act('ncnext', () => { readId(); if (NC.step === 0 && !NC.p.name) { UI.toast('Adını yaz.'); return; } NC.step = Math.min(STEPS.length - 1, NC.step + 1); draw(); window.scrollTo(0, 0); });
UI.act('ncprev', () => { NC.step = Math.max(0, NC.step - 1); draw(); window.scrollTo(0, 0); });
UI.act('ncav', d => { const p = NC.p; p.av[d.f] = /^\d+$/.test(d.v) ? +d.v : d.v; draw(); });
UI.act('ncrand', () => { NC.p.av = randAv(); draw(); });
UI.act('ncset', d => { NC.p[d.f] = d.v; fitPool(NC.p); draw(); });
UI.act('ncat', d => { const p = NC.p, k = d.k, dv = +d.d; const left = pool(p) - spent(p); const v = p.at[k] + dv; if (v < AMIN || v > AMAX || (dv > 0 && left <= 0)) return; p.at[k] = v; draw(); });
function fillPool(p, pref) { const order = Object.keys(pref).sort((a, b) => pref[b] - pref[a]); let left = pool(p) - spent(p), i = 0, g = 0; while (left > 0 && g++ < 200) { const k = order[i % order.length]; if (p.at[k] < AMAX) { p.at[k]++; left--; } i++; } }
UI.act('ncpre', d => { const p = NC.p, pr = PRESETS[+d.i][1]; Object.assign(p.at, pr); fitPool(p); fillPool(p, pr); draw(); });
UI.act('ncmode2', d => { NC.mode = d.v; draw(); });
function profileOut() { const p = NC.p; return { name: p.name, nat: p.nat, born: p.born, dob: `${p.born}-${String(p.bm).padStart(2, '0')}-${String(p.bd).padStart(2, '0')}`, past: p.past, lic: p.lic, style: p.style, av: p.av, at: p.at }; }
function checkPool() { const left = pool(NC.p) - spent(NC.p); if (left > 0) { UI.toast(`Dağıtılmamış ${left} yetenek puanın var. Yetenekler adımından dağıtabilirsin.`); return false; } return true; }
UI.act('ncstart', () => { if (!NC.p.name) { NC.step = 0; draw(); return UI.toast('Adını yaz.'); } if (!checkPool()) return; UI.startCareer(profileOut(), null); });
UI.act('ncclub2', d => {
  if (!NC.p.name) { NC.step = 0; draw(); return UI.toast('Adını yaz.'); }
  if (d.ok !== '1') { UI.toast(d.why + ' Boşta başlayıp kendini kanıtlayabilir ya da daha küçük bir kulüple başlayabilirsin.', 4200); return; }
  if (!checkPool()) return;
  const c = Game.C(+d.id);
  UI.confirm(c.name, `${c.chair ? 'Başkan ' + esc(c.chair.name) : 'Yönetim kurulu'} seni bekliyor. Sezon beklentisi: <b>${Game.expectation(c.id).n}</b>.`, 'Sözleşmeyi imzala', () => UI.startCareer(profileOut(), +d.id));
});
})();

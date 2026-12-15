/* Menajer — arayüz: kabuk, yönlendirme, ortak bileşenler, kariyer oluşturma, merkez, gelen kutusu */
(function () {
'use strict';
const Game = window.Game, E = window.Engine, DB = window.DB;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = v => Game.money(v);
const UI = window.UI = { view: 'home', args: {}, stack: [], tab: {}, st: {} };
const app = () => document.getElementById('app');

// ---------------- ikonlar ----------------
const P = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  squad: 'M16 11a4 4 0 1 0-4-4M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-6 10v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1m2-6h1a5 5 0 0 1 5 5v1',
  tactic: 'M4 4h16v16H4zM12 4v16M4 12h4m8 0h4M9 9l-2 2 2 2m6-4 2 2-2 2',
  train: 'M6 18 18 6M8 8l-4 4 4 4M16 8l4 4-4 4',
  trophy: 'M8 21h8m-4-4v4M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4m10-4h3a3 3 0 0 1-3 4',
  transfer: 'M4 8h14l-4-4m6 12H6l4 4',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  back: 'M15 5l-7 7 7 7',
  play: 'M7 5l12 7-12 7z', pause: 'M7 5h4v14H7zm6 0h4v14h-4z', ff: 'M4 6l8 6-8 6zm8 0l8 6-8 6z',
  next: 'M5 12h12m-5-6 6 6-6 6',
  ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5 3.5 2.5-1.3 4h-4.4l-1.3-4z',
  board: 'M4 20h16M6 20V10m4 10V10m4 10V10m4 10V10M3 10l9-6 9 6',
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v10m3-8h-4.5a1.8 1.8 0 0 0 0 3.6h3a1.8 1.8 0 0 1 0 3.6H9',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  med: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z',
  youth: 'M12 3l3 6h-6zm-5 9h10l-2 9H9z',
  job: 'M4 8h16v11H4zM9 8V5h6v3',
  cup: 'M8 21h8m-4-4v4M7 4h10v4a5 5 0 0 1-10 0z',
  chat: 'M4 5h16v11H9l-5 4z',
  save: 'M5 3h11l3 3v15H5zM8 3v6h7V3M8 21v-7h8v7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4',
  swap: 'M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  sun: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v5m8-5v5',
  check: 'M5 12l5 5 9-10', pen: 'M4 20l4-1 11-11-3-3L5 16z', heart: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z'
};
const ic = (k, sw) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw || 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${P[k]}"/></svg>`;
UI.ic = ic;

// ---------------- ortak bileşenler ----------------
const initials = n => String(n).split(' ').filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
// arma deseni kulübe sabit: çapraz bant, dikey çizgiler, yarım, yatay bant, şerit, dörtlü, kenar
const SHP = ['<path d="M-4 30 44 12v8L-4 38z" fill="C"/>', '<path d="M8 0h6v46H8zM20 0h6v46h-6zM32 0h6v46h-6z" fill="C"/>', '<rect x="20" width="20" height="46" fill="C"/>', '<rect y="14" width="40" height="12" fill="C"/>', '<path d="M0 30 20 18 40 30v8L20 26 0 38z" fill="C"/>', '<path d="M0 0h20v23H0zM20 23h20v23H20z" fill="C"/>', '<path d="M20 4 34 8.5v12.5c0 9.5-6 16-14 19.6C12 37 6 30.5 6 21V8.5z" fill="none" stroke="C" stroke-width="3"/>', '<rect x="16" width="8" height="46" fill="C"/>'];
function shPat(c, c2) { let h = 0; const k = String(c.id) + (c.name || ''); for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return SHP[h % SHP.length].replace(/C"/g, c2 + '" opacity=".92"'); }
function shield(c) {
  const c1 = c.color, c2 = c.color2 || '#fff', ink = lumOf(c1) > 150 ? '#0A1016' : '#fff'; const id = 'sh' + c.id + '_' + (++shield.n); // her arma kendi kırpma yolunu kullansın: gizli bir kopyaya bağlanınca kare görünüyordu
  return `<svg class="shield" viewBox="0 0 40 46"><defs><clipPath id="${id}"><path d="M20 1.5 37 7v14c0 11.5-7.3 19.3-17 23.5C10.3 40.3 3 32.5 3 21V7z"/></clipPath></defs><g clip-path="url(#${id})"><rect width="40" height="46" fill="${c1}"/>${shPat(c, c2)}</g><path d="M20 1.5 37 7v14c0 11.5-7.3 19.3-17 23.5C10.3 40.3 3 32.5 3 21V7z" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.4"/><text x="20" y="24" text-anchor="middle" dominant-baseline="middle" font-family="Barlow Semi Condensed,sans-serif" font-weight="800" font-size="${initials(c.name).length > 1 ? 13 : 16}" fill="${ink}" stroke="${c1}" stroke-width="2.4" paint-order="stroke">${esc(initials(c.name))}</text></svg>`;
}
shield.n = 0; UI.shield = shield;
function metaCrest(m) {
  if (m.col) return `<span class="crest" style="--s:40px">${shield({ id: 'm' + m.cid, color: m.col, color2: m.col2, name: m.club })}</span>`;
  const url = DB.crestUrl({ id: m.cid }); return `<span class="crest" style="--s:40px">${url ? `<img src="${url}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`;
}
function crest(cid, s) {
  const c = Game.C(cid); if (!c) return `<span class="crest" style="--s:${s || 32}px"></span>`;
  const url = DB.crestUrl(c);
  const fb = shield(c);
  return `<span class="crest" style="--s:${s || 32}px">${url ? `<img src="${url}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML=UI.shield(Game.C(${c.id}))">` : fb}</span>`;
}
const SIL = '<svg class="sil" viewBox="0 0 40 40"><circle cx="20" cy="15" r="7.5" fill="currentColor"/><path d="M5 40c1.5-9 7.5-14 15-14s13.5 5 15 14z" fill="currentColor"/></svg>';
UI.SIL = SIL; UI.crest = crest; UI.esc = esc; UI.money = money; UI.clamp = clamp;
function face(p, s) {
  const url = DB.imgUrl(p); const gen = UI.pav && p && p.id;
  return `<span class="face${url ? '' : ' gen'}" style="--s:${s || 40}px">${url ? `<img src="${url}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('gen');this.outerHTML=${gen ? `UI.pavById(${p.id})` : 'UI.SIL'}">` : gen ? UI.pav(p) : SIL}</span>`;
}
const POS_TR = { GK: 'KL', CB: 'STP', LB: 'SLB', RB: 'SĞB', DM: 'DOS', CM: 'MO', AM: 'OOS', LM: 'SLO', RM: 'SĞO', LW: 'SLK', RW: 'SĞK', ST: 'SNT', SS: 'SNT' };
const POS_LONG = { GK: 'Kaleci', CB: 'Stoper', LB: 'Sol bek', RB: 'Sağ bek', DM: 'Defansif orta saha', CM: 'Merkez orta saha', AM: 'Ofansif orta saha', LM: 'Sol orta saha', RM: 'Sağ orta saha', LW: 'Sol kanat', RW: 'Sağ kanat', ST: 'Santrfor' };
const posGrp = pos => pos === 'GK' ? 'GK' : /CB|LB|RB/.test(pos) ? 'D' : /DM|CM|AM|LM|RM/.test(pos) ? 'M' : 'A';
const posB = pos => `<span class="posb pos-${posGrp(pos)}">${POS_TR[pos] || pos}</span>`;
UI.POS_TR = POS_TR; UI.POS_LONG = POS_LONG;
const rt = p => clamp(Math.round((p.ca + 85) / 3.06), 1, 99);
const ptl = p => clamp(Math.round((p.pa + 85) / 3.06), 1, 99);
// FM gibi yıldız: yetenek ve potansiyel 5 yıldız üzerinden (yarım yıldız adımlı)
// Yıldızlar menajerin takımına görelidir (FM gibi): aynı oyuncu büyük kulüpten düşük, küçük kulüpten yüksek görünür.
const REFC = {};
function leagueRef() {
  const S = Game.S, W = Game.W; const myc = S && S.club && Game.C(S.club); const lg = (myc ? myc.lg : null) || (S && S.lastLg) || 'TR1';
  const key = lg + (S ? S.club + S.date.slice(0, 7) : ''); if (REFC[key]) return REFC[key];
  const xi = cid => { const sq = Game.squad(cid).map(p => (p.ca + 85) / 3.06).sort((a, b) => b - a).slice(0, 11); return sq.length ? sq.reduce((x, y) => x + y, 0) / sq.length : 0; };
  const L = W.leagues[lg]; let sum = 0, n = 0;
  for (const cid of (L ? L.clubs : [])) { const v = xi(cid); if (v) { sum += v; n++; } }
  const lgA = n ? sum / n : 68, mine = myc ? xi(S.club) : 0;
  // Yıldızlar takıma görelidir: kendi ilk 11'in ağırlıklı, lig ortalaması daha az etkili.
  return REFC[key] = mine ? mine * 0.7 + lgA * 0.3 : lgA;
}
const toStars = r => clamp(Math.round((2.75 + (r - leagueRef()) / 8) * 2) / 2, 0.5, 5);
UI.leagueRef = leagueRef;
UI.toStars = toStars;
const rtColor = v => v >= 80 ? 'background:var(--amber);color:var(--amberInk)' : v >= 70 ? 'background:var(--s3);color:var(--tx);box-shadow:inset 0 -2px 0 var(--pos)' : v >= 55 ? 'background:var(--s3);color:var(--tx)' : 'background:var(--s2);color:var(--mu)';
const ovrN = (p, code) => { const v = DB.ovrOf(p, code); return `<span class="ovn" style="${rtColor(v)}" title="Genel puan (${POS_TR[code || p.pos] || ''} özelliklerine göre)">${v}</span>`; };
const ovrRng = p => { const v = DB.ovrOf(p); const kn = Game.knowOf ? Game.knowOf(p) : 100; if (kn >= 85) return [v, v]; const w = Math.max(2, Math.round((100 - kn) / 5)); const off = (p.id * 7) % (w + 1); return [Math.max(1, v - off), Math.min(99, v - off + w)]; };
const faceO = (p, s, code, known) => { const mine = Game.S && p.club && p.club === Game.S.club; const k = known != null ? known : (mine || !Game.knowOf || Game.knowOf(p) >= 45); return `<span class="fo">${face(p, s)}${k ? ovrN(p, code) : (() => { const [lo, hi] = ovrRng(p); return `<span class="ovn unk" title="Tahmini aralık: gözlemci raporu daraltır">${lo}–${hi}</span>`; })()}</span>`; };
const ovr = (p, pot) => { const mine = pot || (Game.S && p.club && p.club === Game.S.club); return `<span class="abst" title="${mine ? 'Yetenek ve potansiyel (soluk)' : 'Yetenek'}">${ovrN(p)}${UI.starsH(toStars(rt(p)), mine ? toStars(ptl(p)) : null)}</span>`; };
const vcls = v => v <= 5 ? 'v1' : v <= 10 ? 'v2' : v <= 15 ? 'v3' : 'v4';
const moodCol = m => m >= 75 ? 'var(--win)' : m >= 55 ? '#A6D66B' : m >= 38 ? 'var(--warn)' : 'var(--loss)';
const moodTxt = m => m >= 80 ? 'Çok mutlu' : m >= 62 ? 'Mutlu' : m >= 45 ? 'Normal' : m >= 30 ? 'Mutsuz' : 'Çok mutsuz';
const condCol = c => c >= 85 ? 'var(--win)' : c >= 70 ? '#A6D66B' : c >= 55 ? 'var(--warn)' : 'var(--loss)';
const bar = (v, col) => `<span class="bar" style="width:100%"><i style="width:${clamp(v, 0, 100)}%;background:${col || 'var(--win)'}"></i></span>`;
const form = arr => `<span class="form">${(arr || []).map(x => `<i class="f-${x}">${x}</i>`).join('')}</span>`;
const fmtD = (d, w) => Game.fmtDate(d, w);
const shortD = d => { const x = new Date(d + 'T12:00:00Z'); return x.getUTCDate() + ' ' + ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'][x.getUTCMonth()]; };
const statusN = k => (Game.STATUS.find(x => x.k === k) || { n: '-' }).n;
const age = p => Game.age(p);
const shortName = n => Game.shortN(n);
Object.assign(UI, { ovrRng, esc, crest, face, faceO, posB, ovr, ovrN, rt, ptl, rtColor, vcls, moodCol, moodTxt, condCol, bar, form, shortD, statusN, initials, posGrp, money });

function toast(msg, ms) { const t = document.getElementById('toast'); t.innerHTML = msg; t.hidden = false; clearTimeout(UI._tt); UI._tt = setTimeout(() => t.hidden = true, ms || 3200); }
UI.toast = toast;
function sheet(html, opts) {
  const sh = document.getElementById('sheet'); sh.innerHTML = `<div class="pane" role="dialog"><div class="grab"></div>${html}</div>`; sh.hidden = false;
  sh.onclick = e => { if (e.target === sh && !(opts && opts.lock)) closeSheet(); };
  return sh.querySelector('.pane');
}
function closeSheet() { const sh = document.getElementById('sheet'); sh.hidden = true; sh.innerHTML = ''; if (UI._ss) { const ss = UI._ss; UI._ss = null; UI.view = ss.v0; UI.args = ss.a0; if (ss.done) ss.done(); } }
// Maç öncesi/sırasında ayrıntı ekranları (oyuncu, kulüp, taktik) maçtan çıkmadan geniş bir sayfa içinde açılır
UI.screenSheet = function (view, args, done) { UI._ss = { v0: UI.view, a0: UI.args, stack: [], view, args: args || {}, done }; drawSS(); };
function drawSS() {
  const ss = UI._ss; if (!ss) return; UI.view = ss.view; UI.args = ss.args;
  let body = ''; try { body = (SCREENS[ss.view] || SCREENS.home)(ss.args); } catch (e) { body = `<div class="empty">${esc(e.message)}</div>`; }
  const sh = document.getElementById('sheet'); const keep = sh.querySelector('.ss-body'); const sc = keep ? keep.scrollTop : 0;
  const pn = sheet(`<div class="ss-bar">${ss.stack.length ? `<button class="btn sm ghost" data-ssb="1">${ic('back')} Geri</button>` : ''}<span class="grow"></span><button class="btn sm pri" data-ssx="1">${UI.match ? 'Maça dön' : 'Kapat'}</button></div><div class="ss-body">${body}</div>`);
  pn.classList.add('wide', 'ss'); const b2 = pn.querySelector('.ss-body'); if (keep && UI._ssSame) b2.scrollTop = sc; UI._ssSame = false;
  bind(pn);
  pn.querySelector('[data-ssx]').onclick = () => closeSheet();
  const bb = pn.querySelector('[data-ssb]'); if (bb) bb.onclick = () => UI.back();
  if (UI.after) { const f = UI.after; UI.after = null; f(); }
}
UI.sheet = sheet; UI.closeSheet = closeSheet;
function confirmBox(title, text, yes, fn, danger) {
  const pn = sheet(`<h2>${title}</h2><p class="tx2">${text}</p><div class="row" style="margin-top:16px"><button class="btn grow" data-x="no">Vazgeç</button><button class="btn ${danger ? 'danger' : 'pri'} grow" data-x="yes">${yes}</button></div>`);
  pn.querySelector('[data-x=no]').onclick = closeSheet; pn.querySelector('[data-x=yes]').onclick = () => { closeSheet(); fn(); };
}
UI.confirm = confirmBox;
const lumOf = hex => { const n = parseInt(String(hex).slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000; };
UI.lumOf = lumOf;
function setClubColor() {
  const c = Game.S && Game.S.club ? Game.myClub() : null; const c1 = c ? c.color : '#2D6BE4', c2 = c ? (c.color2 || '#FFFFFF') : '#F2B33D';
  // koyu ana renkli kulüplerde vurgu için ikinci renk kullanılır (ör. siyah-beyaz)
  const acc = lumOf(c1) < 40 ? c2 : c1;
  const R = document.documentElement.style;
  R.setProperty('--club', acc); R.setProperty('--kit1', c1); R.setProperty('--kit2', c2);
  R.setProperty('--clubInk', lumOf(acc) > 150 ? '#0A1016' : '#fff'); R.setProperty('--club2', c2);
  // kontrast koruması: koyu kulüp rengi koyu zeminde, açık renk açık zeminde kaybolmasın
  const mix = (hex, to, f) => { const n = parseInt(hex.slice(1), 16), t = to === 'w' ? 255 : 0; const ch = sh => Math.round(((n >> sh) & 255) * (1 - f) + t * f); return `rgb(${ch(16)},${ch(8)},${ch(0)})`; };
  R.setProperty('--clubD', lumOf(acc) < 60 ? mix(acc, 'w', 0.35) : acc); R.setProperty('--clubL', lumOf(acc) > 190 ? mix(acc, 'b', 0.4) : acc);
}
UI.setClubColor = setClubColor;
// ---------------- yönlendirme ----------------
UI.go = function (view, args, push) {
  if (UI._ss) { const ss = UI._ss; ss.stack.push([ss.view, ss.args]); ss.view = view; ss.args = args || {}; drawSS(); return; }
  if (push !== false && UI.view && !(UI.view === view && JSON.stringify(UI.args) === JSON.stringify(args || {}))) UI.stack.push([UI.view, UI.args]);
  if (UI.stack.length > 40) UI.stack.shift();
  if (!UI.match && window.Crowd && Crowd.Snd && Crowd.Snd.ac) { try { Crowd.Snd.stop(); } catch (e) {} } // maç dışında stat sesi kalmasın
  UI.view = view; UI.args = args || {}; UI.render(); window.scrollTo(0, 0);
};
UI.back = function () { if (UI._ss) { const p = UI._ss.stack.pop(); if (p) { UI._ss.view = p[0]; UI._ss.args = p[1]; drawSS(); } else closeSheet(); return; } const p = UI.stack.pop(); if (p) { UI.view = p[0]; UI.args = p[1]; UI.render(); } else UI.go('home', {}, false); };
UI.root = function (view) { if (UI._ss) { UI.go(view); return; } UI.stack = []; UI.view = view; UI.args = {}; UI.render(); window.scrollTo(0, 0); };
const SCREENS = {};
UI.screen = (k, fn) => SCREENS[k] = fn;
UI.render = function () {
  if (!Game.S) return UI.renderStart();
  if (UI._ss) { UI._ssSame = true; drawSS(); return; }
  if (UI.match) return;
  setClubColor();
  const S = Game.S; const c = S.club ? Game.myClub() : null;
  if (S.onb && S.onb[UI.view] === false) S.onb[UI.view] = true;
  const unread = S.inbox.filter(m => !m.read).length;
  const fn = SCREENS[UI.view] || SCREENS.home;
  let body = '';
  try { body = fn(UI.args); } catch (e) { console.error(e); body = `<div class="empty">Bu ekran açılırken bir hata oluştu: ${esc(e.message)}</div>`; }
  const navItems = [['home', 'Merkez', 'home'], ['squad', 'Kadro', 'squad'], ['tactics', 'Taktik', 'tactic'], ['comps', 'Rekabet', 'trophy'], ['transfers', 'Transfer', 'transfer']];
  const rootOf = { player: 'squad', mail: 'home', inbox: 'home', news: 'home', club: 'home', jobs: 'home', staff: 'home', youth: 'squad', training: 'squad', calendar: 'comps', leagueAll: 'comps', clubView: 'comps', compare: 'squad', deal: 'transfers', ctr: 'squad' };
  // telefon: bölüm içi alt sekmeler (Antrenman Kadro altında)
  const MSUB = { home: [['home', 'Genel'], ['inbox', 'Mesajlar'], ['news', 'Haberler'], ['calendar', 'Takvim'], ['club', 'Kulüp'], ['staff', 'Ekip']], squad: [['squad', 'Oyuncular'], ['training', 'Antrenman'], ['youth', 'Altyapı']], comps: [['comps', 'Lig ve kupalar'], ['calendar', 'Fikstür']] };
  const cur = rootOf[UI.view] || UI.view;
  const nx = Game.nextUserMatch(); const today = Game.todayUserMatch();
  // masaüstü: bölümler ve alt sekmeler
  const SECT = [['home', 'Merkez', [['home', 'Genel bakış'], ['inbox', 'Mesajlar'], ['calendar', 'Takvim'], ['news', 'Haberler']]], ['squad', 'Kadro', [['squad', 'Oyuncular'], ['youth', 'Altyapı']]], ['tactics', 'Taktik', [['tactics', 'Taktik ve diziliş']]],
    ['training', 'Antrenman', [['training', 'Antrenman'], ['youth', 'Altyapı']]], ['comps', 'Rekabet', [['comps', 'Lig ve kupalar'], ['calendar', 'Fikstür']]], ['transfers', 'Transfer', [['transfers', 'Transfer merkezi']]], ['staff', 'Ekip', [['staff', 'Teknik ekip']]], ['club', 'Kulüp', [['club', 'Kulüp'], ['jobs', 'Kariyer']]]];
  const sect = SECT.find(x => x[0] === (UI.view === 'jobs' ? 'club' : UI.view)) || SECT.find(x => x[0] === (cur === 'jobs' ? 'club' : cur)) || SECT.find(x => x[2].some(y => y[0] === UI.view)) || SECT[0];
  const daysTo = nx ? Math.round((new Date(nx.d) - new Date(S.date)) / 864e5) : null;
  const dtop = `<header class="dtop"><div class="dtop-in">
      <div class="dnav-arw"><button class="ibtn" data-act="back" aria-label="Geri">${ic('back')}</button></div>
      <button class="dcrest" data-go="club">${c ? crest(c.id, 40) : `<span class="crest" style="--s:40px"><span class="cf" style="background:var(--s3)">${ic('job')}</span></span>`}</button>
      <nav class="dsect">${SECT.map(([k, n]) => `<button class="${sect[0] === k ? 'on' : ''}" data-root="${k}">${n}</button>`).join('')}</nav>
      <div class="grow"></div>
      <button class="ibtn" data-act="gsearch" aria-label="Oyuncu ara">${ic('search')}</button>
      <button class="ibtn" data-go="inbox" aria-label="Gelen kutusu">${ic('mail')}${unread ? `<span class="dot">${unread > 99 ? '99+' : unread}</span>` : ''}</button>
      <button class="ibtn" data-act="menu" aria-label="Menü">${ic('menu')}</button>
      <div class="ddate"><b>${fmtD(S.date, true)}</b><span>${today ? 'Maç günü · ' + esc(Game.compName(today.comp)) : nx ? esc(Game.C(nx.h === S.club ? nx.a : nx.h).name) + (daysTo === 1 ? ' · yarın' : ' · ' + daysTo + ' gün') : S.club ? 'Fikstürde maç yok' : 'İş arıyorsunuz'}</span></div>
      <button class="dgo-m" data-act="advmenu" aria-label="İlerleme seçenekleri" title="Gün ilerle / maça geç">${ic('cal')}</button><button class="dgo ${today ? 'match' : ''}" data-act="continue">${today ? 'Maça git' : 'Devam'} ${ic(today ? 'ball' : 'next', 2.4)}</button>
    </div>
    <div class="dsub"><div class="dsub-in"><span class="dsub-t">${sect[1]}</span>${sect[2].map(([k, n]) => `<button class="${UI.view === k ? 'on' : ''}" data-go="${k}">${n}${k === 'inbox' && unread ? ` <i class="cnt">${unread}</i>` : ''}</button>`).join('')}
      <div class="grow"></div>${c ? `<span class="dsub-c">${esc(S.me.name)} · ${esc(c.name)} · ${esc(Game.L(c.lg).name)}</span>` : `<span class="dsub-c">${esc(S.me.name)} · İtibar ${S.me.rep}</span>`}<button class="dq" data-act="save">${ic('save')} Kaydet</button></div></div></header>`;
  app().innerHTML = `<div class="app">${dtop}
    <header class="top"><div class="top-in">
      <button class="top-club" data-go="club">${c ? crest(c.id, 34) : `<span class="crest" style="--s:34px"><span class="cf" style="background:var(--s3)">${ic('job')}</span></span>`}
        <span class="col" style="min-width:0;text-align:left"><span class="nm ell">${c ? esc(c.name) : 'Boşta'}</span><span class="sub ell">${fmtD(S.date, true)}${today ? ' · Maç günü' : nx ? ' · ' + esc(Game.C(nx.h === S.club ? nx.a : nx.h).name) + (daysTo === 1 ? ' yarın' : ' ' + daysTo + ' gün') : ''}</span></span></button>
      <button class="ibtn" data-act="gsearch" aria-label="Oyuncu ara">${ic('search')}</button>
      <button class="ibtn" data-go="inbox" aria-label="Gelen kutusu">${ic('mail')}${unread ? `<span class="dot">${unread > 99 ? '99+' : unread}</span>` : ''}</button>
      <button class="ibtn" data-act="menu" aria-label="Menü">${ic('menu')}</button>
    </div>${MSUB[cur] ? `<div class="msub">${MSUB[cur].map(([k, n]) => `<button class="${UI.view === k ? 'on' : ''}" data-go="${k}">${n}${k === 'inbox' && unread ? ` <i class="cnt">${unread}</i>` : ''}</button>`).join('')}</div>` : ''}</header>
    <main class="main">${body}</main>
    <nav class="nav"><div class="nav-in">${navItems.map(([k, n, i]) => `<button class="${cur === k ? 'on' : ''}" data-root="${k}">${ic(i)}<span>${n}</span></button>`).join('')}<div class="go"><button class="btn-gom" data-act="advmenu" aria-label="İlerleme seçenekleri">${ic('cal')}</button><button class="btn-go ${today ? 'match' : ''}" data-act="continue"><span class="when">${shortD(S.date)}</span>${today ? 'Maça git' : 'Devam'}</button></div></div></nav>
  </div>`;
  bind(app());
  if (UI.after) { const f = UI.after; UI.after = null; f(); }
};
// olay bağlama: data-go / data-root / data-act / data-pid / data-cid
const ACTS = {};
UI.act = (k, fn) => ACTS[k] = fn;
UI.runAct = (k, d) => ACTS[k] && ACTS[k](d || {}, null, null);
// metin içindeki oyuncu ve kulüp adlarını tıklanabilir yap (mail, haber, tablo…)
let LK = null;
function lkIndex() {
  const W = Game.W, n = Object.keys(W.players).length + Object.keys(W.clubs).length;
  if (LK && LK.n === n && LK.w === W) return LK;
  const m = new Map(), bad = new Set(), put = (k, v) => { if (bad.has(k)) return; const o = m.get(k); if (o && o !== v) { if (o[0] === 'c' && v[0] === 'p') return; if (v[0] === 'c' && o[0] === 'p') { m.set(k, v); return; } m.delete(k); bad.add(k); return; } m.set(k, v); };
  const mine = Game.S && Game.S.club;
  for (const c of Object.values(W.clubs)) if (c.name && c.name.length >= 3) put(c.name, 'c' + c.id);
  for (const p of Object.values(W.players)) { if (!p.name || p.retired) continue; const multi = p.name.includes(' '); if (!multi && p.name.length < 5) continue; put(p.name, 'p' + p.id); }
  // kendi oyuncularım çakışmada öncelikli
  if (mine) for (const p of Game.squad(mine)) { bad.delete(p.name); m.set(p.name, 'p' + p.id); }
  LK = { n, w: W, m, max: 5 };
  return LK;
}
const LK_RE = /[A-ZÇĞİÖŞÜÁÀÂÄÃÅÉÈÊËÍÎÏÓÒÔÕØÚÙÛÑÝŽŠČĆĐ][\p{L}'’.-]*(?:\s+(?:de|da|van|der|von|dos|del|di|le|la|al|bin|el)?\s*[A-ZÇĞİÖŞÜÁÀÂÄÃÅÉÈÊËÍÎÏÓÒÔÕØÚÙÛÑÝŽŠČĆĐ][\p{L}'’.-]*){0,4}/gu;
const LK_SKIP = 'button,a,input,textarea,select,option,label,h1,svg,[data-act],[data-pid],[data-cid],[data-go],[data-root],[data-tab],.nolk,.mh,.nw-hero h2,.nw-tx b,.nw-mc,.nw-vis,.xlk,.pf-top,.pi-top,.dl-pl,.ph,header,nav,.top,.topbar';
UI.linkify = function (root) {
  if (!Game.S || !Game.W || UI.match || !root) return;
  const ix = lkIndex(), tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
  while (tw.nextNode()) { const t = tw.currentNode; if (t.nodeValue.length < 3 || !/[A-ZÇĞİÖŞÜ]/.test(t.nodeValue)) continue; const pe = t.parentElement; if (!pe || pe.closest(LK_SKIP)) continue; nodes.push(t); }
  for (const t of nodes) {
    const s = t.nodeValue; let out = null, last = 0; LK_RE.lastIndex = 0; let mm;
    while ((mm = LK_RE.exec(s))) {
      // en uzun eşleşen ön ek / son ek
      const words = mm[0].replace(/['’](?:\p{L})*$/u, '').split(/\s+/); let hit = null, hs = 0, he = 0;
      for (let i = 0; i < words.length && !hit; i++) for (let j = words.length; j > i; j--) { let k = words.slice(i, j).join(' ').replace(/[.,'’]+$/, ''); const v = ix.m.get(k); if (v) { hit = v; const pre = words.slice(0, i).join(' '); hs = mm.index + (pre ? s.slice(mm.index).indexOf(k, pre.length) : 0); he = hs + k.length; break; } }
      if (!hit || hs < mm.index) continue;
      if (!out) out = document.createDocumentFragment();
      out.appendChild(document.createTextNode(s.slice(last, hs)));
      const b = document.createElement('span'); b.className = 'xlk'; b.textContent = s.slice(hs, he); b.setAttribute('role', 'link'); b.tabIndex = 0;
      if (hit[0] === 'p') b.dataset.pid = hit.slice(1); else b.dataset.cid = hit.slice(1);
      out.appendChild(b); last = he;
    }
    if (out) { out.appendChild(document.createTextNode(s.slice(last))); t.parentNode.replaceChild(out, t); }
  }
};
function bind(root) {
  try { UI.linkify(root); } catch (e) { }
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = e => { e.stopPropagation(); let a = {}; try { a = b.dataset.args ? JSON.parse(b.dataset.args) : {}; } catch (x) {} UI.go(b.dataset.go, a); });
  root.querySelectorAll('[data-root]').forEach(b => b.onclick = () => UI.root(b.dataset.root));
  root.querySelectorAll('[data-pid]').forEach(b => b.onclick = e => { e.stopPropagation(); if (!UI._ss) closeSheet(); UI.go('player', { id: +b.dataset.pid }); });
  root.querySelectorAll('[data-cid]').forEach(b => b.onclick = e => { e.stopPropagation(); if (!UI._ss) closeSheet(); UI.go('clubView', { id: +b.dataset.cid }); });
  root.querySelectorAll('[data-act]').forEach(b => b.onclick = e => { e.stopPropagation(); const f = ACTS[b.dataset.act]; if (f) f(b.dataset, b, e); });
  root.querySelectorAll('select[data-chg]').forEach(b => b.onchange = () => { const f = ACTS[b.dataset.chg]; if (f) f(Object.assign({}, b.dataset, { v: b.value }), b); });
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { UI.tab[b.dataset.tabk || UI.view] = b.dataset.tab; UI.render(); });
}
UI.bind = bind;
const tabs = (key, list, def) => { const cur = UI.tab[key] || def || list[0][0]; return [`<div class="tabs">${list.map(([k, n]) => `<button class="${cur === k ? 'on' : ''}" data-tab="${k}" data-tabk="${key}">${n}</button>`).join('')}</div>`, cur]; };
const seg = (key, list, def) => { const cur = UI.tab[key] != null ? UI.tab[key] : def; return [`<div class="seg">${list.map(([k, n]) => `<button class="${cur === k ? 'on' : ''}" data-tab="${k}" data-tabk="${key}">${n}</button>`).join('')}</div>`, cur]; };
UI.tabs = tabs; UI.seg = seg;
const ph = (title, sub, back) => `<div class="ph">${back !== false ? `<button class="back" data-act="back" aria-label="Geri">${ic('back')}</button>` : ''}<div class="grow"><h1>${title}</h1>${sub ? `<div class="mu sm">${sub}</div>` : ''}</div></div>`;
UI.ph = ph;
ACTS.back = () => UI.back();
ACTS.gsearch = function () {
  const pn = sheet(`<h2 style="margin-bottom:10px">Oyuncu ve kulüp ara</h2><input class="inp" id="gq" placeholder="İsim yazın…" autocomplete="off"><div class="card flat list" id="gr" style="margin-top:10px"></div>`);
  const q = pn.querySelector('#gq'), r = pn.querySelector('#gr'); q.focus();
  const norm = t => String(t).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  q.oninput = () => { const v = norm(q.value.trim()); if (v.length < 2) { r.innerHTML = ''; return; }
    const cl = Object.values(Game.W.clubs).filter(c => norm(c.name).includes(v)).slice(0, 5);
    const pl = Object.values(Game.W.players).filter(p => norm(p.name).includes(v)).sort((a, b) => b.ca - a.ca).slice(0, 12);
    r.innerHTML = cl.map(c => `<button class="li" data-cid="${c.id}">${crest(c.id, 28)}<span class="grow"><b>${esc(c.name)}</b><div class="mu xs">${esc(Game.L(c.lg).name)}</div></span></button>`).join('') + pl.map(p => `<button class="li" data-pid="${p.id}">${posB(p.pos)}${face(p, 30)}<span class="grow"><b>${esc(p.name)}</b><div class="mu xs">${Game.age(p)} yaş · ${p.club ? esc(Game.C(p.club).name) : 'Serbest'}</div></span>${ovr(p)}</button>`).join('') || '<div class="empty">Sonuç yok.</div>';
    bind(r); };
};

// ---------------- menü ----------------
ACTS.menu = function () {
  const S = Game.S;
  const pn = sheet(`<h2 style="margin-bottom:12px">Menü</h2><div class="card flat list">
    ${S.club ? `<button class="li" data-go="club">${crest(S.club, 26)}<span class="grow">Kulüp: yönetim, finans, tesisler</span></button>
    <button class="li" data-go="staff">${ic('squad')}<span class="grow">Teknik ekip ve gözlemciler</span></button>
    <button class="li" data-go="youth">${ic('youth')}<span class="grow">Altyapı</span></button>
    <button class="li" data-go="calendar">${ic('cal')}<span class="grow">Takvim ve fikstür</span></button>` : ''}
    <button class="li" data-go="jobs">${ic('job')}<span class="grow">İş merkezi ve kariyerim</span></button>
    <button class="li" data-go="news">${ic('board')}<span class="grow">Futbol dünyasından haberler</span></button>
    <button class="li" data-act="theme">${ic(UI.theme() === 'light' ? 'moon' : 'sun')}<span class="grow">${UI.theme() === 'light' ? 'Karanlık moda geç' : 'Aydınlık moda geç'}</span></button>
    <button class="li" data-act="save">${ic('save')}<span class="grow">Oyunu kaydet</span></button>
    <button class="li" data-act="quit">${ic('back')}<span class="grow">Ana menüye dön</span></button></div>`);
  pn.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', closeSheet));
  bind(pn);
};
ACTS.save = async function () { closeSheet(); toast('Kaydediliyor…'); try { await Game.save(); toast('Oyun kaydedildi.'); } catch (e) { toast('Kayıt başarısız: ' + esc(e.message)); } };
UI.theme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
UI.setTheme = function (t) {
  const el = document.documentElement; if (t === 'light') el.dataset.theme = 'light'; else delete el.dataset.theme;
  try { localStorage.setItem('mj-theme', t); } catch (e) {}
  const mt = document.querySelector('meta[name=theme-color]'); if (mt) mt.content = t === 'light' ? '#F2F0EB' : '#0E0F11';
};
ACTS.theme = function () { UI.setTheme(UI.theme() === 'light' ? 'dark' : 'light'); closeSheet(); if (document.querySelector('.sm-wrap')) UI.renderStart(); else UI.render(); };
ACTS.quit = function () { closeSheet(); confirmBox('Ana menüye dön', 'Kaydedilmemiş ilerleme kaybolur. Önce kaydetmek ister misiniz?', 'Kaydet ve çık', async () => { await Game.save(); Game.resetWorld(); await Game.loadWorld(); UI.stack = []; UI.renderStart(); }); };

// ---------------- devam ----------------
// "Devam" yalnızca karar gerektiren mesajlarda durur (teklif, iş, yönetim, sakatlık, kupa kurası…); bilgi mesajları birikir
const IMPORTANT = new Set(['offer', 'counter', 'transfer', 'jobOffer', 'board', 'cup', 'youth', 'med', 'job', 'scout']);
const isImp = m => IMPORTANT.has(m.kind) || m.xiSug || m.offer;
// ilk kariyer haftası: ilk maçtan önce kadro, taktik ve antrenmana bir kez bakılsın
const ONB = [['squad', 'Kadroyu tanı', 'Oyuncularının gücünü, kondisyonunu ve sözleşmelerini gör.', 'squad'], ['tactics', 'Taktiği kur', 'Dizilişi, oyun anlayışını ve ilk 11\'i belirle.', 'tactics'], ['training', 'Antrenmanı planla', 'Haftalık programı ve yoğunluğu seç.', 'training']];
const onbOpen = () => { const S = Game.S; if (!(S && S.club && S.onb && !S.onb.skip && ONB.some(([k]) => !S.onb[k]))) return false; if (Game.allFixturesOf(S.club).some(m => m.hg != null)) { S.onb.skip = true; return false; } return true; };
UI.onbBox = function () {
  const S = Game.S; if (!onbOpen()) return ''; const n = ONB.filter(([k]) => S.onb[k]).length;
  return `<section class="pnl onb"><header class="pnl-h"><h3>Sezona hazırlık <span class="mu sm" style="font-weight:500;margin-left:6px">${n}/3</span></h3><button class="lnk" data-act="onbskip">Yardımcıma bırak</button></header><div class="onb-l">${ONB.map(([k, t, d, v], i) => `<button class="onb-i ${S.onb[k] ? 'done' : ''}" data-root="${v}"><span class="onb-n">${S.onb[k] ? ic('check', 2.4) : i + 1}</span><span class="grow"><b>${t}</b><span class="mu xs">${d}</span></span>${S.onb[k] ? '' : ic('next')}</button>`).join('')}</div></section>`;
};
ACTS.onbskip = () => { Game.S.onb.skip = true; UI.render(); };
ACTS.continue = function () {
  if (UI.busy) return;
  const m = Game.todayUserMatch(); if (m) { advClose(); UI.openMatch(m); return; }
  if (onbOpen()) { const S = Game.S; const left = ONB.filter(([k]) => !S.onb[k]);
    const pn = sheet(`<h2>İlk maçtan önce</h2><p class="tx2" style="margin:6px 0 12px">Henüz bakmadığın ${left.length} adım var. Bakmazsan yardımcın kadroyu ve antrenmanı varsayılan haliyle bırakır.</p><div class="card flat list">${left.map(([k, t, d, v]) => `<button class="li" data-x="${v}"><span class="grow"><b>${t}</b><div class="mu xs">${d}</div></span>${ic('next')}</button>`).join('')}</div><div class="row" style="margin-top:14px;gap:8px"><button class="btn grow" data-x="skip">Yine de devam et</button><button class="btn pri grow" data-x="${left[0][3]}">${left[0][1]}</button></div>`);
    pn.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { closeSheet(); if (b.dataset.x === 'skip') { S.onb.skip = true; UI.advance({ mode: 'next' }); } else UI.root(b.dataset.x); });
    return; }
  UI.advance({ mode: 'next' });
};
ACTS.advmenu = function () { if (UI.busy) return; advPanel({ state: 'idle' }); };
// ---------------- fikstürde ilerleme paneli ----------------
const advEl = () => { let e = document.getElementById('advp'); if (!e) { e = document.createElement('div'); e.id = 'advp'; document.body.appendChild(e); } return e; };
function advClose() { const e = document.getElementById('advp'); if (e) { e.className = ''; e.innerHTML = ''; } }
UI.advClose = advClose;
const resLine = fx => { const h = Game.C(fx.h), a = Game.C(fx.a); return `<div class="adv-r">${crest(fx.h, 16)}<span class="ell">${esc(h ? h.name : '')}</span><b class="num">${fx.hg}-${fx.ag}</b><span class="ell">${esc(a ? a.name : '')}</span>${crest(fx.a, 16)}</div>`; };
function advPanel(st) {
  const S = Game.S, e = advEl(); e.className = 'on';
  const nx = Game.nextUserMatch(); const today = Game.todayUserMatch();
  const dTo = nx ? Math.round((new Date(nx.d) - new Date(S.date)) / 864e5) : null;
  const opp = nx ? Game.C(nx.h === S.club ? nx.a : nx.h) : null;
  const run = st.state === 'run';
  const head = run ? 'Fikstür ilerliyor' : st.reason === 'match' || today ? 'Maç günü geldi' : st.reason === 'mail' ? 'Önemli mesaj var' : st.reason === 'done' ? 'İlerleme tamamlandı' : 'Fikstürde ilerle';
  const prog = run && st.total ? `<span class="adv-bar"><i style="width:${Math.min(100, st.days / st.total * 100)}%"></i></span>` : '';
  const mails = (st.fresh || []).slice(0, 3).map(m => `<button class="adv-m" data-mid="${m.id}"><span class="adv-mk">${esc(m.from)}</span><b class="ell">${esc(m.title)}</b></button>`).join('');
  const more = st.fresh && st.fresh.length > 3 ? `<button class="adv-more" data-x="inbox">+${st.fresh.length - 3} mesaj daha</button>` : '';
  const match = today ? `<div class="adv-mt">${crest(today.h, 30)}<div class="grow" style="text-align:center"><span class="xs mu">${esc(Game.compName(today.comp))}</span><b>${esc(Game.C(today.h).name)} – ${esc(Game.C(today.a).name)}</b></div>${crest(today.a, 30)}</div>` : '';
  const log = (st.log || []).slice(-4).map(resLine).join('');
  e.innerHTML = `<div class="adv-in ${run ? 'run' : ''}">
    <div class="adv-h"><span class="adv-dot"></span><b>${head}</b><button class="adv-x" data-x="${run ? 'stop' : 'close'}" aria-label="${run ? 'Durdur' : 'Kapat'}">${run ? 'Durdur' : ic('x')}</button></div>
    <div class="adv-d"><b>${fmtD(S.date, true)}</b><span class="mu xs">${today ? 'Bugün maç var' : nx ? `Sıradaki maç: ${esc(opp ? opp.name : '')} · ${dTo === 1 ? 'yarın' : dTo + ' gün sonra'}` : 'Fikstürde maç yok'}</span>${prog}</div>
    ${log ? `<div class="adv-log"><span class="xs mu">Ligde son sonuçlar</span>${log}</div>` : ''}
    ${mails ? `<div class="adv-ms">${mails}${more}</div>` : ''}${match}
    ${run ? '' : `<div class="adv-a">${today ? `<button class="btn pri grow" data-x="match">${ic('ball')} Maça git</button>` : `<button class="btn pri grow" data-x="next">Devam ${ic('next')}</button>${nx ? `<button class="btn grow" data-x="tomatch">Maç gününe kadar ilerle</button>` : ''}`}</div>
    ${today ? '' : `<div class="adv-q"><span class="xs mu">Gün ilerle</span>${[1, 3, 7, 14].map(n => `<button data-n="${n}">${n === 7 ? '1 hafta' : n === 14 ? '2 hafta' : n + ' gün'}</button>`).join('')}</div>`}`}
  </div>`;
  e.querySelectorAll('[data-mid]').forEach(b => b.onclick = () => { UI.openMail(+b.dataset.mid); b.classList.add('rd'); });
  e.querySelectorAll('[data-n]').forEach(b => b.onclick = () => UI.advance({ mode: 'days', n: +b.dataset.n }));
  const X = k => e.querySelector(`[data-x=${k}]`);
  if (X('stop')) X('stop').onclick = () => { UI._advStop = true; };
  if (X('close')) X('close').onclick = advClose;
  if (X('next')) X('next').onclick = () => UI.advance({ mode: 'next' });
  if (X('tomatch')) X('tomatch').onclick = () => UI.advance({ mode: 'match' });
  if (X('match')) X('match').onclick = () => { advClose(); UI.openMatch(Game.todayUserMatch()); };
  if (X('inbox')) X('inbox').onclick = () => { advClose(); UI.go('inbox'); };
}
UI.advance = function (opt) {
  const S = Game.S; if (UI.busy) return;
  if (Game.todayUserMatch()) { advPanel({ state: 'stop', reason: 'match' }); return; }
  UI.busy = true; UI._advStop = false; closeSheet();
  const start = S.inbox.length ? S.inbox[0].id : 0; let days = 0; const log = [];
  const nx = Game.nextUserMatch(); const myLg = S.club ? Game.C(S.club).lg : null;
  const total = opt.mode === 'days' ? opt.n : opt.mode === 'match' && nx ? Math.max(1, Math.round((new Date(nx.d) - new Date(S.date)) / 864e5)) : 0;
  const finish = reason => { UI.busy = false; maybeAutosave(); UI.render(); advPanel({ state: 'stop', reason, fresh: S.inbox.filter(m => m.id > start && !m.read), log }); };
  const step = () => {
    if (UI._advStop) return finish('user');
    const d0 = S.date; const r = Game.advanceDay(); days++;
    if (myLg) for (const fx of Game.matchesOn(d0)) if (fx.hg != null && fx.comp === myLg && fx.h !== S.club && fx.a !== S.club) log.push(fx);
    if (r.blocked || Game.todayUserMatch()) return finish('match');
    const fresh = S.inbox.filter(m => m.id > start && !m.read);
    if (fresh.some(isImp)) return finish('mail');
    if (opt.mode === 'days' && days >= opt.n) return finish('done');
    if (days >= 60) return finish('done');
    advPanel({ state: 'run', days, total, log });
    const w = app().querySelector('.go .when'); if (w) w.textContent = shortD(S.date);
    const dd = app().querySelector('.ddate b'); if (dd) dd.textContent = fmtD(S.date, true);
    setTimeout(step, opt.mode === 'next' ? 200 : 140);
  };
  advPanel({ state: 'run', days: 0, total, log });
  setTimeout(step, 120);
};
let lastSave = null;
function maybeAutosave() { const S = Game.S; if (!lastSave || Game.addDays(lastSave, 14) <= S.date) { lastSave = S.date; Game.save().catch(() => {}); } }
UI.autosave = () => { lastSave = Game.S.date; return Game.save().catch(() => {}); };

// ---------------- kariyer oluşturma ----------------
UI.renderStart = function () {
  document.documentElement.style.setProperty('--club', '#2D6BE4');
  const saves = Game.saves(); const keys = Object.keys(saves).sort((a, b) => saves[b].ts - saves[a].ts);
  app().innerHTML = `<div class="start">
    <div class="sh"><svg class="sh-p" viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="shg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E6642" stop-opacity="0"/><stop offset=".55" stop-color="#1A5939" stop-opacity=".55"/><stop offset="1" stop-color="#174F33"/></linearGradient></defs><path d="M60 70 L340 70 L420 220 L-20 220 Z" fill="url(#shg)"/><g fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.2"><path d="M60 70 L340 70 L420 220 L-20 220 Z"/><path d="M200 70 L200 220"/><ellipse cx="200" cy="128" rx="58" ry="20"/><path d="M60 70 L36 115 L104 115 L118 70" opacity=".8"/><path d="M340 70 L364 115 L296 115 L282 70" opacity=".8"/></g><g fill="#F2B33D"><circle cx="146" cy="150" r="3"/><circle cx="232" cy="104" r="2.4"/><circle cx="268" cy="168" r="3.2"/><circle cx="96" cy="96" r="2.2"/></g><g fill="#EDF1F4"><circle cx="188" cy="112" r="2.4"/><circle cx="300" cy="96" r="2.2"/><circle cx="130" cy="186" r="3.4"/></g><circle cx="205" cy="140" r="2" fill="#fff"/></svg>
      <div class="sh-t"><div class="sh-y">2026/27 sezonu</div><h1 class="sh-w">Menajer</h1><p>Gerçek ülkeler, kurgusal kulüpler ve oyuncular. Her kariyer yeni bir dünya. Taktiğini kur, kadronu yönet, yönetimi ikna et.</p></div></div>
    <div class="sh-f"><div><b>49</b><span>lig</span></div><div><b>860+</b><span>kulüp</span></div><div><b>25.000+</b><span>oyuncu</span></div></div>
    ${keys.length ? `<h2 style="margin:22px 0 10px">Kariyerine devam et</h2>${keys.map(k => { const s = saves[k]; return `<div class="row" style="margin-bottom:8px"><button class="slotc grow" data-act="load" data-k="${k}" style="margin:0">${s.cid ? metaCrest(s) : `<span class="crest" style="--s:40px"><span class="cf" style="background:var(--s3)">–</span></span>`}<span class="grow"><b style="font:700 18px var(--fh)">${esc(s.club)}</b><div class="mu sm">${esc(s.manager)} · ${fmtD(s.date)}${s.lg ? ' · ' + esc(s.lg) : ''}</div></span>${ic('next')}</button><button class="ibtn" data-act="delsave" data-k="${k}" aria-label="Kaydı sil">${ic('x')}</button></div>`; }).join('')}` : ''}
    <button class="btn pri wide" style="margin-top:18px;height:52px;font-size:17px" data-act="newcareer">Yeni kariyer başlat</button>
    <p class="mu xs" style="margin-top:22px;line-height:1.6">Oyuncu ve kulüp verileri, piyasa değerleri ve sözleşmeler Transfermarkt açık veri setinden (CC0) alınmıştır; oyuncu özellikleri bu verilerden türetilir.</p>
  </div>`;
  bind(app());
};
ACTS.load = async function (d) {
  app().innerHTML = `<div class="boot"><div class="boot-mark">M</div><div class="boot-t">Kariyer yükleniyor…</div></div>`;
  try { const ok = await Game.load(d.k); if (!ok) throw new Error('Kayıt bulunamadı'); UI.stack = []; UI.view = 'home'; lastSave = Game.S.date; UI.render(); }
  catch (e) { toast('Yüklenemedi: ' + esc(e.message)); UI.renderStart(); }
};
ACTS.delsave = d => confirmBox('Kaydı sil', 'Bu kariyer kalıcı olarak silinecek.', 'Sil', async () => { await Game.deleteSave(d.k); UI.renderStart(); }, true);
const NC = { step: 0, p: { name: '', nat: 'Türkiye', born: 1988, past: 'pro', lic: 'a', style: 'balanced' }, mode: 'club', lg: 'TR1', club: null };
ACTS.newcareer = () => { NC.step = 0; NC.club = null; app().innerHTML = `<div class="boot"><div class="boot-mark">M</div><div class="boot-t">Yeni dünya oluşturuluyor…</div></div>`; setTimeout(async () => { await Game.newWorld(); drawNC(); }, 30); };
function drawNC() {
  const p = NC.p; const rep = Game.startRep(p.past, p.lic);
  const steps = `<div class="steps">${[0, 1, 2].map(i => `<i class="${i <= NC.step ? 'on' : ''}"></i>`).join('')}</div>`;
  let h = '';
  if (NC.step === 0) {
    h = `<h1 style="margin-bottom:6px">Teknik direktör profilin</h1><p class="mu" style="margin:0 0 18px">Geçmişin ve lisansın itibarını belirler. Kulüpler seni itibarına göre değerlendirir.</p>
    <div class="field"><label>Adın soyadın</label><input class="inp" id="ncName" value="${esc(p.name)}" placeholder="Örn. Kerem Aydın" maxlength="40"></div>
    <div class="row"><div class="field grow"><label>Uyruk</label><input class="inp" id="ncNat" value="${esc(p.nat)}"></div><div class="field" style="width:120px"><label>Doğum yılı</label><input class="inp" id="ncBorn" type="number" min="1950" max="2004" value="${p.born}"></div></div>
    <div class="field"><label>Futbol geçmişi</label><div class="choice">${Game.PAST.map(x => `<button class="${p.past === x.k ? 'on' : ''}" data-act="ncset" data-f="past" data-v="${x.k}"><span>${x.n}</span><span class="pill">+${x.r}</span></button>`).join('')}</div></div>
    <div class="field"><label>Antrenörlük lisansı</label><div class="choice">${Game.LIC.map(x => `<button class="${p.lic === x.k ? 'on' : ''}" data-act="ncset" data-f="lic" data-v="${x.k}"><span>${x.n}</span><span class="pill">+${x.r}</span></button>`).join('')}</div></div>
    <div class="field"><label>Oyun felsefen</label><div class="choice">${Object.entries(Game.STYLES).map(([k, s]) => `<button class="${p.style === k ? 'on' : ''}" data-act="ncset" data-f="style" data-v="${k}"><span><b>${s.n}</b><div class="mu xs">${s.d}</div></span></button>`).join('')}</div></div>
    <div class="card" style="margin:16px 0"><div class="row"><span class="grow">Başlangıç itibarın</span><b class="num" style="font-size:20px">${rep}</b><span class="pill gold">${Game.repText(rep)}</span></div><div class="repbar" style="margin-top:10px"><i style="width:${rep}%"></i></div>
    <p class="mu sm" style="margin:10px 0 0">${rep >= 50 ? 'Ülkenin büyük kulüpleri bile seni düşünebilir.' : rep >= 35 ? 'Orta sıra üst lig kulüpleri ve iddialı alt lig takımları sana kapı açar.' : 'Kariyerine alt liglerde veya küçük kulüplerde başlaman gerekecek. Başarıyla itibarın yükselir.'} Büyük kulüpler UEFA Pro lisansı ister.</p></div>
    <button class="btn pri wide" data-act="ncnext">Devam</button>`;
  } else if (NC.step === 1) {
    h = `<h1 style="margin-bottom:6px">Nasıl başlamak istersin?</h1><p class="mu" style="margin:0 0 18px">İtibarın: <b>${rep}</b> · ${Game.repText(rep)}</p>
    <div class="choice"><button class="${NC.mode === 'club' ? 'on' : ''}" data-act="ncmode" data-v="club"><span><b>Bir kulübün başına geç</b><div class="mu xs">Profiline uygun kulüpler seni kabul eder.</div></span></button>
    <button class="${NC.mode === 'free' ? 'on' : ''}" data-act="ncmode" data-v="free"><span><b>Boşta başla</b><div class="mu xs">Teknik direktörü olmayan kulüplere başvur; sezon içinde kovulan hocaların yerine iş bul.</div></span></button></div>
    <div class="row" style="margin-top:18px"><button class="btn" data-act="ncprev">Geri</button><button class="btn pri grow" data-act="ncnext">${NC.mode === 'free' ? 'Kariyere başla' : 'Kulüp seç'}</button></div>`;
  } else {
    const W = Game.W; const lgs = Object.values(W.leagues).sort((a, b) => (a.tier - b.tier) || ((b.id === 'TR1') - (a.id === 'TR1')) || a.country.localeCompare(b.country, 'tr'));
    const lg = W.leagues[NC.lg]; const clubs = lg.clubs.map(id => W.clubs[id]).sort((a, b) => b.rep - a.rep);
    h = `<h1 style="margin-bottom:6px">Kulübünü seç</h1><p class="mu" style="margin:0 0 14px">Kilitli kulüpler için itibarın yetersiz. İtibarın: <b>${rep}</b></p>
    <select class="inp" id="ncLg" style="margin-bottom:12px">${lgs.map(l => `<option value="${l.id}" ${l.id === NC.lg ? 'selected' : ''}>${esc(l.country)} · ${esc(l.name)}</option>`).join('')}</select>
    <div class="card flat list">${clubs.map(c => { const need = clamp(Math.round(c.rep - 20 + (lg.tier === 2 ? -4 : 0)), 0, 99); const licOk = !(c.rep > 70 && NC.p.lic !== 'pro') && !(c.rep > 55 && ['none', 'c'].includes(NC.p.lic)); const ok = rep >= need && licOk;
      return `<button class="li ${ok ? '' : 'lock'}" data-act="ncclub" data-id="${c.id}" data-ok="${ok ? 1 : 0}" data-why="${!licOk ? 'Bu kulüp UEFA ' + (c.rep > 70 ? 'Pro' : 'B') + ' lisansı istiyor.' : 'Gerekli itibar: ' + need}">${crest(c.id, 34)}<span class="grow"><b>${esc(c.name)}</b><div class="mu xs">Kadro değeri ${money(c.value)} · Bütçe ${money(c.budget)}</div></span>${ok ? `<span class="pill green">Uygun</span>` : `<span class="pill">${need} itibar</span>`}</button>`; }).join('')}</div>
    <button class="btn wide" style="margin-top:14px" data-act="ncprev">Geri</button>`;
  }
  app().innerHTML = `<div class="start"><div class="brand"><span class="mk">M</span><b>Yeni kariyer</b></div>${steps}${h}</div>`;
  bind(app());
  const sel = document.getElementById('ncLg'); if (sel) sel.onchange = () => { NC.lg = sel.value; drawNC(); };
}
function ncRead() { const n = document.getElementById('ncName'); if (n) { NC.p.name = n.value.trim(); NC.p.nat = document.getElementById('ncNat').value.trim() || 'Türkiye'; NC.p.born = +document.getElementById('ncBorn').value || 1988; } }
ACTS.ncset = d => { ncRead(); NC.p[d.f] = d.v; drawNC(); };
ACTS.ncmode = d => { NC.mode = d.v; drawNC(); };
ACTS.ncprev = () => { NC.step = Math.max(0, NC.step - 1); drawNC(); };
ACTS.ncnext = () => { ncRead(); if (NC.step === 0 && !NC.p.name) { toast('Adını yaz.'); return; } if (NC.step === 1 && NC.mode === 'free') return startCareer(null); NC.step++; drawNC(); };
ACTS.ncclub = d => { if (d.ok !== '1') { toast(d.why + ' Boşta başlayıp kendini kanıtlayabilir veya daha küçük bir kulüple başlayabilirsin.'); return; } const c = Game.C(+d.id); confirmBox(c.name, `${c.chair ? 'Başkan ' + esc(c.chair.name) : 'Yönetim kurulu'} seni bekliyor. Beklenti: <b>${Game.expectation(c.id).n}</b>.`, 'İmzala', () => startCareer(+d.id)); };
UI.startCareer = (p, cid) => { Object.assign(NC.p, p); startCareer(cid); };
function startCareer(cid) {
  app().innerHTML = `<div class="boot"><div class="boot-mark">M</div><div class="boot-t">Fikstürler çekiliyor, kupa kuraları yapılıyor…</div></div>`;
  setTimeout(() => { Game.newCareer(NC.p, cid); Game.slot = 'k' + Date.now(); UI.stack = []; UI.view = 'home'; UI.autosave(); UI.render(); }, 30);
}

// ---------------- merkez ----------------
UI.screen('home', function () {
  const S = Game.S; let h = '';
  if (!S.club) {
    const vac = Game.vacancies().slice(0, 6);
    h += `<div class="hero"><div class="bgc"></div><div class="in"><div class="comp">${ic('job')} Boştasınız</div><h1 style="margin:10px 0 6px">İş arıyorsunuz</h1><p class="tx2" style="margin:0">İtibarınız <b>${S.me.rep}</b> (${Game.repText(S.me.rep)}). Teknik direktörü olmayan ${Game.vacancies().length} kulüp var.</p>
      <button class="btn pri" style="margin-top:14px" data-go="jobs">İş merkezine git</button></div></div>
      <div class="sec"><h2>Boştaki koltuklar</h2></div><div class="card flat list">${vac.map(c => jobRow(c)).join('') || '<div class="empty">Şu an boş koltuk yok. Devam ettikçe kovulan hocaların yerine ilanlar açılacak.</div>'}</div>`;
  } else {
    const nx = Game.nextUserMatch(); const me = Game.myClub();
    if (nx) {
      const opp = nx.h === S.club ? nx.a : nx.h; const oc = Game.C(opp); const rep = Game.scoutReport(opp);
      const dd = Math.round((new Date(nx.d) - new Date(S.date)) / 864e5);
      const tb0 = Game.table(Game.C(nx.h).lg); const posOf = id => { const i = tb0.findIndex(r => r.id === id); return i >= 0 && tb0[i].p > 0 ? (i + 1) + '. sırada' : esc(Game.L(Game.C(id).lg).name); };
      const myXI = Game.myXI().filter(Boolean); const myR = myXI.reduce((s, p) => s + p.ca, 0) / Math.max(1, myXI.length);
      const oxi = Game.aiTeam(opp).xi; const opR = oxi.reduce((s, p) => s + p.ca, 0) / Math.max(1, oxi.length);
      const hR = nx.h === S.club ? myR : opR, aR = nx.h === S.club ? opR : myR; const tot = Math.pow(hR, 4) + Math.pow(aR, 4);
      const hc = Game.C(nx.h), ac = Game.C(nx.a); const dt = new Date(nx.d + 'T12:00:00Z');
      const MON = ['OCA', 'ŞUB', 'MAR', 'NİS', 'MAY', 'HAZ', 'TEM', 'AĞU', 'EYL', 'EKİ', 'KAS', 'ARA'], DAY = ['PAZ', 'PZT', 'SAL', 'ÇAR', 'PER', 'CUM', 'CMT'];
      const hMe = nx.h === S.club; const fl = v => Math.pow(v, 4) / tot;
      h += `<section class="mcard"><div class="dte"><b>${dt.getUTCDate()}</b><span>${MON[dt.getUTCMonth()]}</span><span>${DAY[dt.getUTCDay()]}</span></div><div class="in">
        <div class="lab">Sıradaki maç · ${esc(Game.compName(nx.comp))}${nx.rn || nx.r ? ' · ' + esc(nx.rn || nx.r + '. hafta') : ''} · ${hMe ? 'İç saha' : 'Deplasman'} · ${dd === 0 ? '<b class="tdy">Bugün</b>' : dd === 1 ? 'yarın' : dd + ' gün sonra'}</div>
        <div class="teams"><div class="tm"><button data-cid="${nx.h}" class="tmb">${crest(nx.h, 36)}<b>${esc(hc.name)}</b></button><span class="ps">${posOf(nx.h)}</span></div>
          <div class="tape" title="İlk 11 gücü"><b>${Math.round(hR / 2)}</b><span class="tb2"><i class="${hMe ? 'me' : ''}" style="flex:${fl(hR)}"></i><i class="${hMe ? '' : 'me'}" style="flex:${fl(aR)}"></i></span><b>${Math.round(aR / 2)}</b></div>
          <div class="tm r"><button data-cid="${nx.a}" class="tmb"><b>${esc(ac.name)}</b>${crest(nx.a, 36)}</button><span class="ps">${posOf(nx.a)}</span></div></div>
        <div class="foot"><span>Rakip: <b>${esc(rep.style.n)}</b> · ${esc(rep.form)} · ${esc(rep.coach)}${rep.key && rep.key[0] ? ` · Kilit: <b>${esc(rep.key[0].name)}</b>` : ''}</span><span class="grow"></span>${form(rep.res)}${dd === 0 ? `<button class="btn pri sm" data-act="continue">Maça git ${ic('next')}</button>` : `<button class="btn sm" data-cid="${opp}">Rakip raporu ${ic('next')}</button>`}</div>
      </div></section>`;
    }
    h = portal(h);
  }
  if (!S.club) h += `<div class="sec"><h2>Futbol dünyası</h2><button class="lnk" data-go="news">Tüm haberler</button></div><div class="card flat list">${S.news.slice(0, 5).map(n => `<div class="li"><div class="grow"><div style="font-weight:600">${esc(n.title)}</div><div class="mu xs">${shortD(n.date)}${n.body ? ' · ' + esc(n.body) : ''}</div></div></div>`).join('') || '<div class="empty">Henüz haber yok.</div>'}</div>`;
  return h;
});
// ---------------- portal: masaüstü genel bakış ----------------
const pnl = (title, body, opt) => `<section class="pnl ${opt && opt.cls || ''}"><header class="pnl-h"><h3>${opt && opt.go ? `<button data-go="${opt.go}">${title}</button>` : opt && opt.root ? `<button data-root="${opt.root}">${title}</button>` : title}</h3>${opt && opt.right || ''}</header><div class="pnl-b">${body}</div></section>`;
UI.pnl = pnl;
const MAIL_KIND = { board: 'Yönetim', staff: 'Ekip', med: 'Sağlık', offer: 'Transfer', counter: 'Transfer', transfer: 'Transfer', job: 'Kariyer', jobOffer: 'Kariyer', cup: 'Kupa', youth: 'Altyapı', scout: 'Gözlem', scoutL: 'Gözlem', staffR: 'Ekip', n: 'Bilgi' };
function portal(matchCard) {
  const S = Game.S, me = Game.myClub();
  // mesajlar
  const msgs = `<div class="hm-list">${S.inbox.slice(0, 5).map(m => `<button class="hm ${m.read ? '' : 'unread'}" data-act="mail" data-id="${m.id}"><span class="hm-top"><span class="hm-f ell">${esc(m.from)}</span><span class="hm-k">${MAIL_KIND[m.kind] || 'Bilgi'}</span><span class="hm-d">${shortD(m.date)}</span></span><span class="hm-t">${esc(m.title)}</span></button>`).join('') || '<div class="empty">Mesaj yok.</div>'}</div>`;
  // haberler
  const news = S.news.slice(0, 6);
  const newsH = news.length ? `<div class="nw-lead"><div class="nw-band">${crest(S.club, 44)}</div><div class="nw-in"><b>${esc(news[0].title)}</b>${news[0].body ? `<p>${esc(news[0].body)}</p>` : ''}<span class="mu xs">${shortD(news[0].date)}</span></div></div>${news.slice(1, 4).map(n => `<button class="nw" data-go="news"><span class="grow"><b class="ell2">${esc(n.title)}</b><span class="mu xs">${shortD(n.date)}</span></span>${ic('next')}</button>`).join('')}` : '<div class="empty">Henüz haber yok. Sezon başladıkça dünyadan gelişmeler burada.</div>';
  // fikstür
  const fx = Game.allFixturesOf(S.club); const iNext = fx.findIndex(m => m.hg == null); const fxs = fx.slice(Math.max(0, (iNext < 0 ? fx.length : iNext) - 3), Math.max(0, (iNext < 0 ? fx.length : iNext) - 3) + 12);
  const resOf = m => { const my = m.h === S.club ? [m.hg, m.ag] : [m.ag, m.hg]; return my[0] > my[1] ? 'G' : my[0] < my[1] ? 'M' : 'B'; };
  const fxN = fx.slice(Math.max(0, (iNext < 0 ? fx.length : iNext) - 1), Math.max(0, (iNext < 0 ? fx.length : iNext) - 1) + 6);
  const fxH = `<div class="fxs">${fxN.map(m => { const opp = m.h === S.club ? m.a : m.h; const oc = Game.C(opp); return `<button class="fxc ${m === fx[iNext] ? 'nx' : ''}" data-cid="${opp}"><span class="lab">${shortD(m.d)} · ${m.h === S.club ? 'İç' : 'Dış'}</span><span class="row" style="gap:8px">${crest(opp, 22)}<b class="ell">${esc(oc.short || oc.name)}</b></span><span class="mu xs ell">${m.hg != null ? `<span class="rs r-${resOf(m)}">${m.h === S.club ? m.hg + '–' + m.ag : m.ag + '–' + m.hg}</span> ` : ''}${esc(Game.compName(m.comp))}</span></button>`; }).join('')}</div>`;
  // lig tablosu
  const tb = Game.table(me.lg); const zones = Game.zones ? Game.zones(me.lg) : []; const zc = { cl: 'var(--info)', eu: '#4FB6A8', up: 'var(--win)', up2: '#A6D66B', down: 'var(--loss)' };
  const zOf = i => { const z = zones.find(z => i + 1 >= z.from && i + 1 <= z.to); return z ? zc[z.k] : 'transparent'; };
  const played = tb.some(r => r.p > 0), myI = tb.findIndex(r => r.id === S.club); const lo = played ? 0 : Math.max(0, Math.min(tb.length - 7, myI - 3)), hi = played ? tb.length : lo + 7;
  const tbH = `<table class="dt lg"><tr><th>#</th><th class="l">Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>AV</th><th>P</th></tr>${tb.map((r, i) => i < lo || i >= hi ? '' : `<tr class="${r.id === S.club ? 'me' : ''}"><td class="zp" style="--z:${zOf(i)}">${i + 1}</td><td class="l"><button class="row" data-cid="${r.id}" style="gap:8px;max-width:100%">${crest(r.id, 18)}<span class="ell">${esc(Game.C(r.id).name)}</span></button></td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf - r.ga}</td><td class="pts">${r.pts}</td></tr>`).join('')}</table>`;
  // oyuncu istatistikleri
  const sq = Game.squad(S.club); const best = (f, ok) => sq.filter(ok || (() => true)).sort((a, b) => f(b) - f(a))[0];
  const avg = p => p.st.apps ? p.st.rsum / p.st.apps : 0;
  const rows = [['En yüksek ortalama', best(avg, p => p.st.apps >= 1), p => avg(p).toFixed(2)], ['En golcü', best(p => p.st.goals), p => p.st.goals], ['En çok asist', best(p => p.st.ast), p => p.st.ast], ['Maçın adamı', best(p => p.st.motm || 0), p => p.st.motm || 0]];
  const stH = rows.map(([l, p, v]) => p ? `<button class="ps" data-pid="${p.id}">${face(p, 34)}<span class="grow"><span class="mu xs">${l}</span><b class="ell">${esc(p.name)}</b></span><span class="psv">${v(p)}</span></button>` : '').join('');
  // rakip raporu
  const nx = Game.nextUserMatch(); let oppH = '<div class="empty">Fikstürde maç yok.</div>';
  if (nx) { const opp = nx.h === S.club ? nx.a : nx.h; const rep = Game.scoutReport(opp); const tbo = Game.table(Game.C(opp).lg); const pos = tbo.findIndex(r => r.id === opp && r.p > 0);
    const dd = Math.round((new Date(nx.d) - new Date(S.date)) / 864e5);
    oppH = `<button class="op" data-cid="${opp}">${crest(opp, 46)}<span class="grow"><b>${esc(Game.C(opp).name)} <span class="mu">(${nx.h === S.club ? 'D' : 'İ'})</span></b><span class="mu sm">${dd === 0 ? 'Bugün' : dd + ' gün sonra'} · ${pos >= 0 ? (pos + 1) + '. sırada' : esc(Game.L(Game.C(opp).lg).name)}</span></span></button>
      <div class="op-g"><div><span class="mu xs">Form</span>${form(rep.res)}</div><div><span class="mu xs">Oyun planı</span><b>${esc(rep.style.n)}</b></div><div><span class="mu xs">Teknik direktör</span><b class="ell">${esc(rep.coach)}</b></div><div><span class="mu xs">Kilit oyuncu</span><b class="ell">${rep.key[0] ? esc(rep.key[0].name) : '–'}</b></div></div>`; }
  // bütçeler
  const wages = sq.reduce((s, p) => s + p.wage, 0) + (Game.staffWages ? Game.staffWages() : 0);
  const budH = `<div class="bd"><span class="mu xs">Transfer bütçesi</span><b class="big">${money(me.budget)}</b></div>${S.lastAtt ? `<div class="bd"><span class="mu xs">Son iç saha maçı</span><b>${S.lastAtt.n.toLocaleString('tr-TR')} seyirci <span class="mu sm">%${Math.round(S.lastAtt.n / S.lastAtt.seats * 100)} doluluk</span></b><span class="mu xs">Bilet geliri ${money(S.lastGate || 0)}</span></div>` : ''}<div class="bd"><span class="mu xs">Haftalık maaş</span><b>${money(wages)} <span class="mu sm">/ ${money(me.wageBudget)}</span></b><span class="bar"><i style="width:${clamp(wages / Math.max(1, me.wageBudget) * 100, 0, 100)}%;background:${wages > me.wageBudget ? 'var(--loss)' : 'var(--club)'}"></i></span></div><div class="bd"><span class="mu xs">Kasa</span><b>${money(me.balance)}</b></div>`;
  // kulüp nabzı
  const tm = Game.teamMorale();
  const pulse = `<div class="pulse d">${kpi('Yönetim güveni', S.board.conf, S.board.conf >= 65 ? 'Güvende' : S.board.conf >= 40 ? 'İzleniyor' : 'Tehlikede')}${kpi('Taraftar', S.fans, S.fans >= 70 ? 'Coşkulu' : S.fans >= 45 ? 'Destekliyor' : 'Tepkili')}${kpi('Takım morali', tm, moodTxt(tm))}${kpi('Takım uyumu', S.harmony, S.harmony >= 70 ? 'Birlik var' : S.harmony >= 45 ? 'Normal' : 'Gergin')}</div>`;
  // antrenman
  const trH = UI.trainMini ? UI.trainMini() : '';
  const nUn = S.inbox.filter(m => !m.read).length;
  const kp = (l, v, cls) => `<div class="${cls || ''}"><span>${l}</span><b>${v}</b></div>`;
  const head = `<div class="ph ph-k"><div class="grow"><h1>${esc(me.name)}</h1><div class="mu sm">${esc(Game.L(me.lg).name)} · ${esc(S.me.name)} · ${esc(S.board.exp ? 'Beklenti: ' + S.board.exp.n : '')}</div></div>
    <div class="kpis">${kp('Transfer bütçesi', money(me.budget))}${kp('Maaş', `${money(wages)}<small> / ${money(me.wageBudget)}</small>`, wages > me.wageBudget ? 'neg' : '')}${kp('Kasa', money(me.balance))}</div></div>`;
  const anyPlayed = tb.some(r => r.p > 0);
  return head + `<div class="portal">
    <div class="pc main8">${UI.onbBox()}${matchCard}
      <div class="pgrid">${pnl(`Gelen kutusu ${nUn ? `<i class="cnt">${nUn}</i>` : ''}`, msgs, { go: 'inbox', right: '<button class="lnk" data-go="inbox">Tümü</button>' })}${pnl('Haberler', newsH, { go: 'news', right: '<button class="lnk" data-go="news">Tümü</button>' })}</div>
      ${pnl('Fikstür', fxH, { go: 'calendar', right: '<button class="lnk" data-go="calendar">Takvim</button>' })}
      ${anyPlayed ? pnl('Oyuncu istatistikleri', stH || '<div class="empty">Sezon başlayınca dolacak.</div>', { root: 'squad' }) : ''}</div>
    <div class="pc rail4">${pnl(esc(Game.L(me.lg).name), tbH, { root: 'comps', right: '<button class="lnk" data-root="comps">Tümü</button>' })}${pnl('Kulüp nabzı', pulse, { go: 'club' })}${pnl('Bu hafta antrenman', trH, { root: 'training' })}</div>
  </div>`;
}
function kpi(l, v, s) { const c = v >= 40 ? 'var(--tx2)' : v >= 25 ? 'var(--warn)' : 'var(--neg)'; const n = Math.round(v / 10); return `<div><div class="l">${l}</div><div class="v">${Math.round(v)}<small>${esc(s)}</small></div><div class="segm" style="--c:${c}">${Array.from({ length: 10 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div></div>`; }
function jobRow(c) { const ch = Game.jobChance(c.id); return `<button class="li" data-go="jobs">${crest(c.id, 34)}<span class="grow"><b>${esc(c.name)}</b><div class="mu xs">${esc(Game.L(c.lg).name)} · Başkan ${esc(c.chair.name)}</div></span><span class="pill ${ch > 0.6 ? 'green' : ch > 0.25 ? 'gold' : 'red'}">${ch > 0.6 ? 'Yüksek şans' : ch > 0.25 ? 'Olası' : 'Zor'}</span></button>`; }
UI.jobRow = jobRow;
function fxRow(m, opts) {
  const S = Game.S; const me = m.h === S.club || m.a === S.club;
  const sc = m.hg != null ? `<span class="sc">${m.hg}–${m.ag}</span>` : `<span class="sc up">${shortD(m.d)}</span>`;
  const sub = (opts && opts.comp) || m.pens || m.et ? `<div class="mu xs" style="grid-column:1/-1;text-align:center;margin-top:-4px">${opts && opts.comp ? esc(Game.compName(m.comp)) + (m.rn ? ' · ' + esc(m.rn) : '') : ''}${m.pens ? ` Penaltılar ${m.pens.h}–${m.pens.a}` : m.et ? ' Uzatmalarda' : ''}</div>` : '';
  return `<div class="fx ${me ? 'me' : ''}" ${m.ev ? `data-act="fxinfo" data-k="${encodeURIComponent(JSON.stringify({ h: m.h, a: m.a, d: m.d, c: m.comp }))}"` : ''}><span class="h"><span class="ell">${esc(Game.C(m.h).name)}</span>${crest(m.h, 22)}</span>${sc}<span class="a">${crest(m.a, 22)}<span class="ell">${esc(Game.C(m.a).name)}</span></span>${sub}</div>`;
}
UI.fxRow = fxRow;
ACTS.fxinfo = function (d) {
  const k = JSON.parse(decodeURIComponent(d.k)); const m = Game.allFixturesOf(k.h).find(x => x.a === k.a && x.d === k.d); if (!m) return;
  const ev = (m.ev || []).slice().sort((a, b) => (parseInt(a.m) || 0) - (parseInt(b.m) || 0));
  sheet(`<div class="vs" style="margin:6px 0 14px"><div class="t">${crest(m.h, 48)}<b>${esc(Game.C(m.h).name)}</b></div><div class="mid"><div class="big">${m.hg}–${m.ag}</div><div class="d">${esc(Game.compName(m.comp))}${m.pens ? `<br>Penaltılar ${m.pens.h}–${m.pens.a}` : ''}</div></div><div class="t">${crest(m.a, 48)}<b>${esc(Game.C(m.a).name)}</b></div></div>
    <div class="card flat list">${ev.map(e => `<div class="li" style="${e.s ? 'flex-direction:row-reverse;text-align:right' : ''}"><b class="num" style="width:34px;color:var(--mu)">${e.m}'</b><span class="grow">${e.t === 'goal' ? '⚽ ' : e.t === 'card' ? (e.c === 'red' ? '🟥 ' : '🟨 ') : '✚ '}${esc(e.n || '')}</span></div>`).join('') || '<div class="empty">Olay yok.</div>'}</div>`);
};

// ---------------- gelen kutusu ----------------
const MAIL_IC = { board: 'board', staff: 'chat', med: 'med', offer: 'coin', counter: 'coin', transfer: 'transfer', job: 'job', jobOffer: 'job', cup: 'cup', youth: 'youth', scout: 'eye', scoutL: 'eye', staffR: 'chat', n: 'mail' };
function mailRow(m) { return `<button class="mail ${m.read ? '' : 'unread'}" data-act="mail" data-id="${m.id}"><span class="ic">${ic(MAIL_IC[m.kind] || 'mail')}</span><span class="grow" style="min-width:0"><div class="t ell">${esc(m.title)}</div><div class="s ell">${esc(m.from)} · ${shortD(m.date)}</div></span></button>`; }
UI.mailRow = mailRow;
// gelen kutusu ekranı ui-deal.js içinde (iki bölmeli)
ACTS.readall = () => { Game.S.inbox.forEach(m => m.read = true); UI.render(); };
ACTS.mail = d => UI.openMail(+d.id);
UI.openMail = function (id) {
  const S = Game.S, m = S.inbox.find(x => x.id === id); if (!m) return; m.read = true;
  let act = '';
  const o = m.offer ? S.offers.find(x => x.id === m.offer) : null;
  if (m.kind === 'offer' && o && o.stage === 'open') act = `<div class="row wrap" style="margin-top:16px"><button class="btn danger grow" data-act="offRej" data-id="${o.id}">Reddet</button><button class="btn grow" data-act="offCnt" data-id="${o.id}">Karşı teklif</button><button class="btn pri grow" data-act="offAcc" data-id="${o.id}">Kabul et</button></div>`;
  if (m.kind === 'counter' && o && o.stage === 'counter') act = `<div class="row wrap" style="margin-top:16px"><button class="btn grow" data-act="bid" data-id="${o.pid}">Yeni teklif</button><button class="btn pri grow" data-act="cntAcc" data-id="${o.id}">Karşı teklifi kabul et</button></div>`;
  if (o && o.out && o.stage === 'contract') act = `<button class="btn pri wide" style="margin-top:16px" data-act="nego" data-id="${o.id}">Sözleşme görüşmesine başla</button>`;
  if (m.kind === 'jobOffer' && (S.jobOffers || []).some(x => x.id === m.job)) act = `<div class="row" style="margin-top:16px"><button class="btn grow" data-act="jobAns" data-id="${m.job}" data-y="0">Geri çevir</button><button class="btn pri grow" data-act="jobAns" data-id="${m.job}" data-y="1">Kabul et</button></div>`;
  if (m.rid && (S.reports || []).some(r => r.id === m.rid)) act = `<button class="btn pri wide" style="margin-top:16px" data-act="repOpen" data-id="${m.rid}">Raporu aç</button>` + act;
  if (m.xiSug && Game.todayUserMatch && Game.todayUserMatch()) act = `<div class="row" style="margin-top:16px;gap:8px"><button class="btn grow" data-go="tactics">Kadroya bak</button><button class="btn pri grow" data-act="autoxi">Öneriyi uygula</button></div>` + act;
  const pl = m.pid && Game.P(m.pid);
  const pn = sheet(`<div class="mailhd"><span class="mic">${ic(MAIL_IC[m.kind] || 'mail')}</span><div class="grow"><h2>${esc(m.title)}</h2><div class="mu sm">${esc(m.from)} · ${fmtD(m.date)}</div></div></div>
    <div class="mailbody">${m.body}</div>${pl ? `<button class="li card" style="margin-top:14px" data-pid="${pl.id}">${face(pl, 44)}<span class="grow"><b>${esc(pl.name)}</b><div class="mu xs">${POS_LONG[pl.pos]} · ${age(pl)} yaş · ${money(Game.marketValue(pl))}</div></span>${ovr(pl)}</button>` : ''}${act}`);
  bind(pn);
  if (!UI.match) { const dot = document.querySelector('.ibtn .dot'); const n = S.inbox.filter(x => !x.read).length; if (dot) { if (n) dot.textContent = n; else dot.remove(); } }
};
ACTS.offAcc = d => { const r = Game.respondOffer(+d.id, 'accept'); closeSheet(); toast(r, 4500); UI.render(); };
ACTS.offRej = d => { const r = Game.respondOffer(+d.id, 'reject'); closeSheet(); toast(r, 4500); UI.render(); };
ACTS.offCnt = d => { const o = Game.S.offers.find(x => x.id === +d.id); const pn = sheet(`<h2>Karşı teklif</h2><p class="tx2">${esc(Game.C(o.from).name)} şu an ${money(o.fee)} öneriyor. Ne istiyorsunuz?</p><div class="field"><label>İstediğiniz bonservis (milyon €)</label><input class="inp" id="cntV" type="number" step="0.1" value="${(o.fee * 1.3 / 1e6).toFixed(1)}"></div><button class="btn pri wide" id="cntGo">Gönder</button>`); pn.querySelector('#cntGo').onclick = () => { const v = parseFloat(pn.querySelector('#cntV').value) * 1e6; const r = Game.respondOffer(o.id, 'counter', v); closeSheet(); toast(r, 4500); UI.render(); }; };
ACTS.cntAcc = d => { const r = Game.acceptCounter(+d.id); closeSheet(); toast(r, 4000); const o = Game.S.offers.find(x => x.id === +d.id); if (o && o.stage === 'contract') setTimeout(() => UI.negotiate(o.id), 250); };
ACTS.jobAns = d => { const r = Game.answerJob(+d.id, d.y === '1'); closeSheet(); toast(r, 4000); UI.stack = []; UI.view = 'home'; UI.render(); };

// ---------------- haberler ----------------
// haberler ekranı ui-news.js içinde

// ---------------- iş merkezi / kariyer ----------------
UI.screen('jobs', function () {
  const S = Game.S, me = S.me;
  const vac = Game.vacancies();
  let h = ph('İş merkezi', 'Kariyerin ve boştaki teknik direktörlük koltukları');
  h += `<div class="card"><div class="row"><div class="grow"><h2>${esc(me.name)}</h2><div class="mu sm">${esc(me.nat)} · ${Game.seasonYear() - 1 - me.born} yaş · ${esc((Game.PAST.find(x => x.k === me.past) || {}).n)} · ${esc((Game.LIC.find(x => x.k === me.lic) || {}).n)}</div></div><div style="text-align:right"><div class="num" style="font-size:30px;line-height:1">${me.rep}</div><div class="mu xs">${Game.repText(me.rep)}</div></div></div><div class="repbar" style="margin-top:12px"><i style="width:${me.rep}%"></i></div>
    <div class="mu sm" style="margin-top:10px">Oyun felsefesi: <b class="tx2">${Game.STYLES[me.style || 'balanced'].n}</b></div></div>`;
  if (S.club) { const c = Game.myClub(); h += `<div class="card" style="margin-top:12px"><div class="row" style="gap:12px;align-items:center;flex-wrap:wrap">${crest(c.id, 40)}<div class="grow"><b>${esc(c.name)}</b><div class="mu xs">Yönetimin güveni: %${Math.round(S.board.conf)} · Beklenti: ${esc(S.board.exp.n)} · Göreve başlama ${shortD(S.since)}</div></div><button class="btn" data-act="resign" style="border-color:var(--loss);color:var(--loss)">Görevden istifa et</button></div></div>`; }
  const offers = S.jobOffers || [];
  if (offers.length) h += `<div class="sec"><h2>Sana gelen teklifler</h2></div><div class="card flat list">${offers.map(o => { const c = Game.C(o.cid); return `<div class="li">${crest(c.id, 36)}<span class="grow"><b>${esc(c.name)}</b><div class="mu xs">${o.poach ? '<span style="color:var(--goldT,var(--gold))">Gizli görüşme: mevcut hocasını gönderecek</span> · ' : ''}Son gün ${shortD(o.until)} · Beklenti: ${Game.expectation(c.id).n}</div></span><button class="btn sm" data-act="jobAns" data-id="${o.id}" data-y="0">Hayır</button><button class="btn sm pri" data-act="jobAns" data-id="${o.id}" data-y="1">Kabul</button></div>`; }).join('')}</div>`;
  h += `<div class="sec"><h2>Boştaki koltuklar</h2><span class="mu sm">${vac.length} kulüp</span></div><div class="card flat list">${vac.map(c => { const ch = Game.jobChance(c.id); const ap = (S.apps || []).find(a => a.cid === c.id && !a.done);
    return `<div class="li">${crest(c.id, 36)}<span class="grow"><b>${esc(c.name)}</b><div class="mu xs">${esc(Game.L(c.lg).name)} · Başkan ${esc(c.chair.name)} · Beklenti: ${Game.expectation(c.id).n}</div></span><span class="pill ${ch > 0.6 ? 'green' : ch > 0.25 ? 'gold' : 'red'}">%${Math.round(ch * 100)}</span>${ap ? `<span class="pill blue">Başvuruldu</span>` : `<button class="btn sm ${ch > 0.25 ? 'pri' : ''}" data-act="apply" data-id="${c.id}">Başvur</button>`}</div>`; }).join('') || '<div class="empty">Şu an boş koltuk yok. Sezon ilerledikçe başarısız hocalar kovulacak ve yeni ilanlar açılacak.</div>'}</div>`;
  if (me.hist.length) h += `<div class="sec"><h2>Kariyer geçmişin</h2></div><div class="card flat list">${me.hist.map(x => `<div class="li">${crest(x.club, 28)}<span class="grow">${esc(Game.C(x.club).name)}<div class="mu xs">${shortD(x.from || S.date)} – ${shortD(x.to)}</div></span><span class="pill ${x.left === 'kovuldu' ? 'red' : ''}">${x.left}</span></div>`).join('')}</div>`;
  const tro = (S.trophies || []).filter(t => me.hist.some(x => x.club === t.club) || t.club === S.club);
  return h;
});
ACTS.resign = () => { const c = Game.myClub(); UI.confirm('Görevden istifa et', `${c.name} teknik direktörlüğünden istifa etmek üzeresin. İtibarın biraz düşer ve boşta kalırsın; yeni kulüplere başvurabilir veya teklif bekleyebilirsin.`, 'İstifa et', () => { Game.resign(); toast('İstifan kabul edildi. Artık boştasın.', 4000); UI.go('jobs'); }, true); };
ACTS.apply = d => { toast(Game.applyJob(+d.id), 4200); UI.render(); };
})();
// Boşluk tuşu = Devam (her ekranda). Yazı alanındayken, klavyeyle bir düğmeye odaklanmışken ve canlı maçta devreye girmez.
if (!window._spKeys) { window._spKeys = 1; document.addEventListener('keydown', e => {
  if (e.key !== ' ' && e.code !== 'Space') return; if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const tg = e.target; if (tg && (/INPUT|TEXTAREA|SELECT/.test(tg.tagName) || tg.isContentEditable)) return;
  if (tg && tg.matches && tg.matches('button:focus-visible,a:focus-visible,[role=switch]:focus-visible')) return;
  if (UI.match && UI.match.phase === 'live') return;
  const vis = b => b && !b.disabled && b.offsetParent !== null;
  const sh = document.getElementById('sheet'); const open = sh && !sh.hidden;
  let b = null;
  if (open) b = [...sh.querySelectorAll('[data-space],.lr-go')].find(vis);
  else b = [...document.querySelectorAll('[data-space],.lr-go,.dgo,.btn-go')].find(vis);
  if (!b) return; e.preventDefault(); b.click();
}); }

/* Menajer — tribün: kulübe özgü atmosfer, sahanın üstünde canlı taraftar şeridi (doluluk, renkler, sevinç/yuh) ve sentezlenmiş stat sesleri (uğultu, gol, ıslık, tezahürat, düdük) */
(function (G) {
'use strict';
const Game = G.Game;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------------- kulübe özgü atmosfer ----------------
// ülke futbol kültürü + kulüp büyüklüğü + stat tipi (kapalı/eski statlar daha gürültülü) + son durum
const CULT = { 'Türkiye': 0.95, 'Arjantin': 1, 'Brezilya': 0.92, 'Yunanistan': 0.92, 'Sırbistan': 0.9, 'Hırvatistan': 0.85, 'İngiltere': 0.82, 'İskoçya': 0.88, 'Almanya': 0.9, 'İtalya': 0.85, 'İspanya': 0.78, 'Portekiz': 0.8, 'Hollanda': 0.8, 'Polonya': 0.85, 'Fransa': 0.72, 'Belçika': 0.72, 'Romanya': 0.8, 'Rusya': 0.75, 'Japonya': 0.7, 'Güney Kore': 0.65, 'Çekya': 0.75 };
Game.atmo = function (cid) {
  const c = Game.C(cid); if (!c) return 0.6; const L = Game.L(c.lg) || {};
  let a = (CULT[L.country] || 0.72) * 0.55 + clamp(c.rep / 100, 0.2, 1) * 0.3 + 0.15;
  // tribünü sahaya yakın, kapalı yeni statlar sesi tutar; uzak pistli/aşırı büyük statlar atmosferi dağıtır
  if (c.stadKind === 'arena') a += 0.06; else if (c.stadKind === 'bowl') a -= 0.02; else if (c.stadKind === 'expanded') a += 0.01;
  if (c.seats > 60000 && c.rep < 70) a -= 0.04;
  return clamp(a, 0.3, 1);
};
// ev sahibi avantajı: atmosfer ve doluluk (boş tribün itmez). 1.012 … 1.038
Game.homeAdv = function (fx) {
  if (fx.neutral) return 1; const a = Game.atmo(fx.h); const att = Game.attendance ? Game.attendance(fx) : { fill: 0.8 };
  return 1 + 0.008 + a * 0.024 * clamp(att.fill, 0.3, 1) + (att.derby ? 0.004 : 0);
};
Game.atmoText = a => a >= 0.85 ? 'Cehennem gibi' : a >= 0.72 ? 'Ateşli' : a >= 0.58 ? 'Canlı' : a >= 0.45 ? 'Ilımlı' : 'Sessiz';

// ---------------- tribün şeridi ----------------
// perspektifli tribün: arkadaki sıralar küçük ve sisli, öndekiler büyük; koltuklar kulüp renginde (boş koltuk görünür),
// taraftarlar forma/atkı/mont karışımı, saç ve gölgeyle; ön korkulukta kulüp pankartı; sağ köşede ayrılmış deplasman bölümü
const SKIN = ['#F1C9A5', '#E3B48D', '#C99366', '#A36E47', '#7A4E31', '#5A3922', '#F6D9C0'];
const HAIR = ['#1B1410', '#2E1F16', '#4A3222', '#6B4A2E', '#8F6A3E', '#C9A46A', '#2A2A2A', '#5C5C5C', '#B9B2A6'];
const NEUT = ['#1E252C', '#2B3440', '#39424C', '#D8DCE0', '#4B3A2C', '#26313F', '#5B6470', '#0F1418'];
function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = s * 16807 % 2147483647) / 2147483647; }
function mix(hex, f, to) { const n = parseInt((hex || '#888888').slice(1), 16), m = parseInt((to || '#000000').slice(1), 16); const c = (sh) => Math.round(((n >> sh) & 255) * (1 - f) + ((m >> sh) & 255) * f); return `rgb(${c(16)},${c(8)},${c(0)})`; }
const AWAY0 = 0.82, AWAY1 = 0.995;
function lum(hex) { const n = parseInt((hex || '#888888').slice(1), 16); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); }
function cr(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// pankart yazısı: ikinci renk yeterince okunuyorsa onu, yoksa beyaz/siyah
function contrast(bg, pref) { if (pref && pref.length === 7 && cr(bg, pref) >= 3) return pref; return cr(bg, '#FFFFFF') >= cr(bg, '#0A0F14') ? '#FFFFFF' : '#0A0F14'; }
function layout(W, H) { const rows = 5, top = H * 0.05, bot = H * 0.8; const R = []; let y = top;
  for (let r = 0; r < rows; r++) { const s = H * (0.1 + 0.022 * r); R.push({ y, s }); y += s * 1.02; }
  const k = (bot - top) / (y - top); for (const r of R) { r.y = top + (r.y - top) * k; r.s *= k; } return R; }
function build(W, H, st) {
  const R = rng(11 + Math.round((st.fill || 0.8) * 997) + W); const rows = layout(W, H); const fans = [];
  rows.forEach((row, ri) => { const s = row.s, step = s * 0.78; const n = Math.ceil(W / step) + 1;
    for (let i = 0; i < n; i++) { const x = i * step + (ri % 2) * step * 0.5 + (R() - 0.5) * s * 0.12; const xr = x / W; if (xr > AWAY0 - 0.012 && xr < AWAY0 + 0.012) continue; const away = xr >= AWAY0;
      // tribünün ortası daha dolu, köşeler ve üst sıralar önce boşalır
      const occ = away ? (st.awayFill || 0.5) : clamp(st.fill * (1.08 - Math.abs(xr - 0.4) * 0.35) * (1 - (4 - ri) * 0.025), 0, 1);
      const f = { x, y: row.y, s, ri, away, empty: R() > occ };
      if (!f.empty) { const r = R(); f.kit = away ? (r < 0.5 ? st.ac : r < 0.64 ? st.ac2 : NEUT[Math.floor(R() * NEUT.length)]) : (r < 0.48 ? st.hc : r < 0.64 ? st.hc2 : NEUT[Math.floor(R() * NEUT.length)]);
        f.skin = SKIN[Math.floor(R() * SKIN.length)]; f.hair = R() < 0.14 ? null : HAIR[Math.floor(R() * HAIR.length)]; f.cap = R() < 0.1 ? (R() < 0.6 ? (away ? st.ac : st.hc) : '#20262D') : null;
        f.scarf = R() < 0.22 + st.atmo * 0.3; f.ph = R() * 6.28; f.eager = 0.6 + R() * 0.8; f.wide = 0.9 + R() * 0.25; f.flag = !away && ri < 3 && R() < 0.02 + st.atmo * 0.02;
        f.steward = away ? false : (xr > AWAY0 - 0.04 && R() < 0.25 && ri === 4); if (f.steward) f.kit = '#D9F23A'; }
      fans.push(f); } });
  return { fans, rows };
}
// sabit katman: çatı gölgesi, koltuk sıraları, korkuluk pankartı, ayırıcı
function backdrop(W, H, st, rows) {
  const o = document.createElement('canvas'); const dpr = window.devicePixelRatio || 1; o.width = Math.round(W * dpr); o.height = Math.round(H * dpr); const g = o.getContext('2d'); g.scale(dpr, dpr);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#03060A'); bg.addColorStop(0.12, '#0D141B'); bg.addColorStop(1, '#1B252F'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const seat = mix(st.hc, 0.45), seatA = mix(st.ac, 0.5);
  for (const r of rows) { // basamak ve koltuk sırası
    g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(0, r.y + r.s * 0.98, W, Math.max(1, r.s * 0.06));
    for (let x = 0; x < W; x += r.s * 0.78) { const away = x / W >= AWAY0; g.fillStyle = away ? seatA : seat; g.fillRect(x + r.s * 0.08, r.y + r.s * 0.52, r.s * 0.6, r.s * 0.42); } }
  // deplasman ayırıcı: boş koridor + file
  const ax = W * AWAY0; g.fillStyle = '#0B1015'; g.fillRect(ax - W * 0.012, 0, W * 0.024, H); g.strokeStyle = 'rgba(200,210,220,.18)'; g.lineWidth = 1; for (let y = 0; y < H; y += 4) { g.beginPath(); g.moveTo(ax - W * 0.012, y); g.lineTo(ax + W * 0.012, y + 4); g.stroke(); }
  return o;
}
function front(g, W, H, st, t) {
  // ön korkuluk + kulüp pankartı ve reklam bandı
  const by = H * 0.8; g.fillStyle = '#0A0F14'; g.fillRect(0, by, W, H - by); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, by, W, 1);
  const bw = Math.min(W * 0.36, 460), bx = W * 0.3 - bw / 2, bh = (H - by) * 0.86, bt = by + 1; const sway = Math.sin(t * 0.9) * 1.2;
  g.fillStyle = st.hc; g.beginPath(); g.moveTo(bx, bt); g.lineTo(bx + bw, bt); g.lineTo(bx + bw - 2, bt + bh + sway); g.lineTo(bx + 2, bt + bh - sway); g.fill();
  g.fillStyle = st.hc2; g.fillRect(bx, bt + bh * 0.12, bw, bh * 0.1); g.fillRect(bx, bt + bh * 0.78, bw, bh * 0.08);
  g.font = `800 ${Math.round(bh * 0.6)}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = contrast(st.hc, st.hc2); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 2; g.fillText((st.chant || st.name || '').toUpperCase(), bx + bw / 2, bt + bh * 0.5); g.shadowBlur = 0; g.textAlign = 'left';
  g.font = `700 ${Math.round((H - by) * 0.5)}px "Barlow Condensed", sans-serif`; g.globalAlpha = 0.55; g.fillStyle = '#E8EDF2'; const off = (t * 10) % 220;
  for (let x = bx + bw + 30 - off; x < W; x += 220) if (x > bx + bw + 8) g.fillText('MENAJER LİG', x, by + (H - by) / 2 + 1);
  for (let x = bx - 190 + off % 220 - 220; x < bx - 8; x += 220) if (x > -200) g.fillText('MENAJER LİG', x, by + (H - by) / 2 + 1); g.globalAlpha = 1;
}
function person(g, f, dy, arms, dim, t) {
  const s = f.s, x = f.x, y = f.y + dy; const w = s * 0.44 * f.wide;
  const body = dim < 1 ? mix(f.kit, 1 - dim) : f.kit;
  // gövde: omuzlu, alttan koyulaşan
  const gr = g.createLinearGradient(0, y + s * 0.42, 0, y + s); gr.addColorStop(0, body); gr.addColorStop(1, mix(f.kit, 0.55 + (1 - dim) * 0.3)); g.fillStyle = gr;
  g.beginPath(); g.moveTo(x - w, y + s); g.lineTo(x - w * 0.98, y + s * 0.56); g.quadraticCurveTo(x - w * 0.9, y + s * 0.42, x - w * 0.4, y + s * 0.42); g.lineTo(x + w * 0.4, y + s * 0.42); g.quadraticCurveTo(x + w * 0.9, y + s * 0.42, x + w * 0.98, y + s * 0.56); g.lineTo(x + w, y + s); g.fill();
  if (f.scarf && !arms) { // boyna sarılı atkı: iki renk, bir ucu göğse sarkık
    const c1 = f.away ? f.ac : f.hc, c2 = f.away ? f.ac2 : f.hc2; g.globalAlpha = dim; g.fillStyle = c2; g.fillRect(x - w * 0.42, y + s * 0.41, w * 0.84, s * 0.08);
    g.fillStyle = c1; g.fillRect(x - w * 0.42, y + s * 0.41, w * 0.28, s * 0.08); g.fillRect(x + w * 0.14, y + s * 0.41, w * 0.28, s * 0.08);
    g.fillStyle = c2; g.fillRect(x + w * 0.12, y + s * 0.47, s * 0.08, s * 0.22); g.fillStyle = c1; g.fillRect(x + w * 0.12, y + s * 0.55, s * 0.08, s * 0.06); g.globalAlpha = 1; }
  // kollar
  if (arms) { g.strokeStyle = body; g.lineWidth = Math.max(1.2, s * 0.13); g.lineCap = 'round'; g.beginPath();
    if (arms === 2) { const c = Math.sin(t * 14 + f.ph) * s * 0.08; g.moveTo(x - w * 0.8, y + s * 0.5); g.lineTo(x - s * 0.08 - c, y + s * 0.38); g.moveTo(x + w * 0.8, y + s * 0.5); g.lineTo(x + s * 0.08 + c, y + s * 0.38); }
    else if (arms === 3) { // eller başta: kaçan pozisyon, yenilen gol
      g.moveTo(x - w * 0.8, y + s * 0.52); g.quadraticCurveTo(x - w * 1.25, y + s * 0.12, x - s * 0.13, y + s * 0.1); g.moveTo(x + w * 0.8, y + s * 0.52); g.quadraticCurveTo(x + w * 1.25, y + s * 0.12, x + s * 0.13, y + s * 0.1); }
    else if (arms === 4) { // yumruklar havada, sevinç
      const pm = Math.sin(t * 6 + f.ph) * s * 0.1; g.moveTo(x - w * 0.8, y + s * 0.52); g.lineTo(x - w * 0.7, y - s * 0.3 + pm); g.moveTo(x + w * 0.8, y + s * 0.52); g.lineTo(x + w * 1.2, y - s * 0.05 - pm); }
    else { const wv = Math.sin(t * 9 + f.ph) * s * 0.12; g.moveTo(x - w * 0.8, y + s * 0.52); g.lineTo(x - w * 1.05 + wv, y - s * 0.12); g.moveTo(x + w * 0.8, y + s * 0.52); g.lineTo(x + w * 1.05 + wv, y - s * 0.12); }
    g.stroke(); if (arms === 4) { g.fillStyle = dim < 1 ? mix(f.skin, 1 - dim) : f.skin; const pm = Math.sin(t * 6 + f.ph) * s * 0.1; g.beginPath(); g.arc(x - w * 0.7, y - s * 0.3 + pm, s * 0.06, 0, 6.29); g.arc(x + w * 1.2, y - s * 0.05 - pm, s * 0.06, 0, 6.29); g.fill(); }
    if (arms === 1 && f.scarf) { // iki elle açılmış atkı: renk blokları + saçak
      const wv = Math.sin(t * 9 + f.ph) * s * 0.12, x0 = x - w * 1.05 + wv, x1 = x + w * 1.05 + wv, yy = y - s * 0.16, hh = Math.max(2, s * 0.16), seg = 4, sw = (x1 - x0) / seg;
      const c1 = f.away ? f.ac : f.hc, c2 = f.away ? f.ac2 : f.hc2;
      for (let i = 0; i < seg; i++) { g.fillStyle = dim < 1 ? mix(i % 2 ? c2 : c1, 1 - dim) : (i % 2 ? c2 : c1); g.fillRect(x0 + i * sw, yy + Math.sin(i * 1.3 + t * 3 + f.ph) * s * 0.015, sw + 0.5, hh); }
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x0, yy + hh * 0.8, x1 - x0, hh * 0.2); } }
  // baş
  const hr = s * 0.17; g.fillStyle = dim < 1 ? mix(f.skin, 1 - dim) : f.skin; g.beginPath(); g.ellipse(x, y + s * 0.26, hr * 0.9, hr, 0, 0, 6.29); g.fill();
  if (f.cap) { g.fillStyle = f.cap; g.beginPath(); g.ellipse(x, y + s * 0.2, hr * 0.98, hr * 0.62, 0, Math.PI, 0); g.fill(); g.fillRect(x - hr * 0.2, y + s * 0.19, hr * 1.25, hr * 0.22); }
  else if (f.hair) { g.fillStyle = dim < 1 ? mix(f.hair, 1 - dim) : f.hair; g.beginPath(); g.ellipse(x, y + s * 0.21, hr * 0.92, hr * 0.62, 0, Math.PI * 1.05, Math.PI * 1.95); g.fill(); }
}
// mood: { k:'idle'|'tense'|'cheer'|'away'|'boo'|'oh', t0 }
function draw(cv, st, mood, now) {
  const dpr = window.devicePixelRatio || 1; const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv._m = null; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!cv._m || cv._key !== st.key) { const m = build(W, H, st); m.bg = backdrop(W, H, st, m.rows); for (const f of m.fans) { f.hc2 = st.hc2; f.hc = st.hc; f.ac = st.ac; f.ac2 = st.ac2 || '#E9ECEF'; } cv._m = m; cv._key = st.key; }
  const M = cv._m; g.drawImage(M.bg, 0, 0, W, H);
  const t = now / 1000; const age = mood.t0 ? t - mood.t0 / 1000 : 99; const k = mood.k;
  const act = age < (k === 'cheer' || k === 'away' ? 9 : k === 'boo' ? 7 : k === 'oh' ? 3.2 : k === 'kick' ? 9 : k === 'relief' ? 3 : k === 'tense' ? 99 : 2.4);
  for (const f of M.fans) {
    if (f.empty) continue; let dy = 0, arms = 0, dim = 1; const s = f.s; const mine = !f.away; const xr = f.x / W;
    if (act && ((k === 'cheer' && mine) || (k === 'away' && f.away))) { // gol: dalga halinde ayağa fırlayan, zıplayan tribün
      const a2 = age - (f.away ? 0 : Math.abs(xr - 0.35) * 0.9) - f.eager * 0.08; const fade = Math.max(0.3, 1 - a2 / 10);
      if (a2 > 0) { dy = -s * 0.22 - Math.abs(Math.sin(t * 7.5 * f.eager + f.ph)) * s * 0.4 * fade; arms = a2 < 2.2 ? 4 : (f.scarf && f.ph > 2 ? 1 : f.ph > 4.4 ? 2 : 4); } }
    else if (act && k === 'oh' && mine) { const up = Math.min(1, age * 4) * Math.max(0, 1 - Math.max(0, age - 2.2)); dy = -s * 0.2 * up; arms = f.ph > 1.4 && age < 2.6 ? 3 : 0; }
    else if (act && k === 'relief' && mine) { dy = -s * 0.06; arms = f.ph > 3.4 ? 2 : 0; }
    else if (act && k === 'boo' && mine) { dim = 0.72; if (f.ph > 4.6) arms = 1; else if (f.ph < 0.8) dy = -s * 0.1; }
    else if (act && k === 'kick' && (mine || f.away)) { dy = -s * 0.14; if (f.scarf || f.ph > 3.8) arms = 1; }
    else if (act && k === 'cheer' && f.away) { dim = 0.68; dy = s * 0.04; }
    else if (act && k === 'away' && mine) { dim = 0.66; dy = s * 0.05; if (age < 3 && f.ph < 1.6) arms = 3; }
    else { dy = Math.sin(t * (1.2 + st.atmo * 1.6) * f.eager + f.ph) * s * 0.035 * (0.5 + st.atmo);
      if (k === 'tense' && mine) { const lv = mood.lv || 0.5; if (f.eager * lv > 0.55 || f.ri >= 3) dy -= s * (0.06 + lv * 0.14); }
      if (st.atmo > 0.7 && mine && f.ph < 0.25 + st.atmo * 0.5) arms = Math.sin(t * 0.5 + f.x * 0.004) > 0.7 ? 2 : 0; }
    if (f.flag) { const fx = f.x + s * 0.2, fy = f.y + dy; const wv = Math.sin(t * 3.4 + f.ph); g.strokeStyle = '#B8BEC4'; g.lineWidth = 1; g.beginPath(); g.moveTo(fx, fy + s * 0.5); g.lineTo(fx, fy - s * 1.3); g.stroke();
      g.fillStyle = f.hc; g.beginPath(); g.moveTo(fx, fy - s * 1.3); g.bezierCurveTo(fx + s * 0.6, fy - s * 1.45 + wv * s * 0.15, fx + s * 1.1, fy - s * 1.1 - wv * s * 0.15, fx + s * 1.6, fy - s * 1.25 + wv * s * 0.1); g.lineTo(fx + s * 1.6, fy - s * 0.6 + wv * s * 0.1); g.bezierCurveTo(fx + s * 1.1, fy - s * 0.45 - wv * s * 0.15, fx + s * 0.6, fy - s * 0.8 + wv * s * 0.15, fx, fy - s * 0.65); g.fill();
      g.fillStyle = f.hc2; g.fillRect(fx, fy - s * 1.03 + wv * s * 0.05, s * 1.6, s * 0.12); }
    person(g, f, dy, arms, dim, t);
  }
  // atmosfer: arka sıralarda sis, çatı ışığı
  const fog = g.createLinearGradient(0, 0, 0, H * 0.5); fog.addColorStop(0, 'rgba(6,10,14,.7)'); fog.addColorStop(1, 'rgba(6,10,14,0)'); g.fillStyle = fog; g.fillRect(0, 0, W, H * 0.5);
  for (let i = 0; i < 5; i++) { const lx = W * (0.08 + i * 0.21); const lg = g.createRadialGradient(lx, 0, 0, lx, 0, H * 0.7); lg.addColorStop(0, 'rgba(255,248,225,.16)'); lg.addColorStop(1, 'rgba(255,248,225,0)'); g.fillStyle = lg; g.fillRect(lx - H * 0.7, 0, H * 1.4, H * 0.7); }
  // gol sevinci: konfeti/kağıt, telefon flaşları
  if (act && (k === 'cheer' || k === 'away')) { if (!cv._cf || cv._cf.t0 !== mood.t0) { const n = Math.round(40 + st.atmo * 90); const cols = k === 'cheer' ? [st.hc, st.hc2, '#FFFFFF'] : [st.ac, st.ac2 || '#E9ECEF', '#FFFFFF'];
      cv._cf = { t0: mood.t0, p: Array.from({ length: n }, (_, i) => ({ x: k === 'cheer' ? Math.random() * W * AWAY0 : W * (AWAY0 + Math.random() * (1 - AWAY0)), y: -Math.random() * H * 0.6, v: 18 + Math.random() * 30, w: 2 + Math.random() * 3, c: cols[i % 3], ph: Math.random() * 6.28 })) }; }
    const dt = Math.min(age, 9); for (const q of cv._cf.p) { const yy = q.y + dt * q.v; if (yy > H * 0.8) continue; const xx = q.x + Math.sin(t * 2 + q.ph) * 6; g.fillStyle = q.c; g.globalAlpha = 0.85 * Math.max(0, 1 - dt / 9);
      g.fillRect(xx, yy, q.w * Math.abs(Math.cos(t * 5 + q.ph)) + 0.6, q.w * 0.7); } g.globalAlpha = 1;
    if (age < 6) for (let i = 0; i < 6; i++) { if (Math.random() < 0.5) continue; const fx = k === 'cheer' ? Math.random() * W * AWAY0 : W * (AWAY0 + Math.random() * (1 - AWAY0)), fy = H * (0.1 + Math.random() * 0.6); const fl = g.createRadialGradient(fx, fy, 0, fx, fy, 5); fl.addColorStop(0, 'rgba(255,255,255,.95)'); fl.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = fl; g.fillRect(fx - 5, fy - 5, 10, 10); } }
  // ateşli tribünlerde meşale ve duman
  if (act && k === 'cheer' && st.atmo > 0.55) for (let i = 0; i < 5; i++) { const px = W * (0.08 + i * 0.16) + Math.sin(t * 1.3 + i) * 5, py = H * (0.35 + (i % 2) * 0.18); const r = H * 0.05 + Math.sin(t * 11 + i) * H * 0.012;
    const sm = g.createRadialGradient(px, py - H * 0.2, 0, px, py - H * 0.2, H * 0.35); sm.addColorStop(0, 'rgba(255,190,170,.16)'); sm.addColorStop(1, 'rgba(255,190,170,0)'); g.fillStyle = sm; g.fillRect(px - H * 0.35, py - H * 0.55, H * 0.7, H * 0.7);
    const fg = g.createRadialGradient(px, py, 0, px, py, r * 2.4); fg.addColorStop(0, 'rgba(255,236,190,.95)'); fg.addColorStop(0.3, 'rgba(255,110,50,.6)'); fg.addColorStop(1, 'rgba(255,80,30,0)'); g.fillStyle = fg; g.fillRect(px - r * 2.4, py - r * 2.4, r * 4.8, r * 4.8); }
  front(g, W, H, st, t);
  if (k === 'boo' && act) { g.fillStyle = 'rgba(200,60,50,.1)'; g.fillRect(0, 0, W, H * 0.8); }
}

// ---------------- ses (WebAudio sentezi; dosya gerekmez) ----------------
const Snd = { on: (() => { try { return localStorage.getItem('menajer2_snd') !== '0'; } catch (e) { return true; } })(), ac: null, amb: null, lvl: 0.5, MV: 0.6 };
function noiseBuf(ac, sec) { const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate); const d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5 + w * 0.12; } return b; }
// yumuşak kalabalık uğultusu: pembe gürültü + düzensiz, yavaş genlik değişimi; uçları çapraz geçişli (döngü duyulmasın), stereo
function murmurBuf(ac, sec) { const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate), X = Math.floor(ac.sampleRate * 1.5);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0, e = 0.7, et = 0.7;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048;
      if (i % 2400 === 0) et = 0.55 + Math.random() * 0.45; e += (et - e) * 0.00012; d[i] = (b0 + b1 + b2) * e * 0.9; }
    for (let i = 0; i < X; i++) { const f = i / X; d[i] = d[i] * f + d[n - X + i] * (1 - f); } }
  return { buf: b, off: X / ac.sampleRate }; }
Snd.init = function () {
  if (Snd.ac || !Snd.on) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { Snd.ac = new AC(); } catch (e) { return; } const ac = Snd.ac;
  // ani tepe sesleri kulak tırmalamasın diye yumuşak bir limitleyici
  const cmp = ac.createDynamicsCompressor(); cmp.threshold.value = -20; cmp.knee.value = 18; cmp.ratio.value = 4; cmp.attack.value = 0.02; cmp.release.value = 0.4; cmp.connect(ac.destination);
  Snd.master = ac.createGain(); Snd.master.gain.value = Snd.MV; Snd.master.connect(cmp);
  Snd.nb = noiseBuf(ac, 4);
  const mb = murmurBuf(ac, 11);
  const loopSrc = (off) => { const s = ac.createBufferSource(); s.buffer = mb.buf; s.loop = true; s.loopStart = mb.off; s.loopEnd = mb.buf.duration; s.start(0, mb.off + off); return s; };
  // ortam uğultusu: kalabalığın konuşma bandı, tiz kısmı kırpılmış
  const src = loopSrc(0);
  const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 170; hp.Q.value = 0.5;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800; lp.Q.value = 0.4;
  const gn = ac.createGain(); gn.gain.value = 0;
  src.connect(hp); hp.connect(lp); lp.connect(gn); gn.connect(Snd.master);
  Snd.amb = gn; Snd.ambF = lp;
  // hafif alt gövde (stadyum hacmi) – düşük seviyede
  const s2 = loopSrc(4.3); const lp2 = ac.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 180; const hp2 = ac.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 55; const g2 = ac.createGain(); g2.gain.value = 0;
  s2.connect(hp2); hp2.connect(lp2); lp2.connect(g2); g2.connect(Snd.master); Snd.rum = g2;
  // gerilim katmanı: atak kaleye yaklaştıkça hafifçe yükselen uğultu
  const s3 = loopSrc(7.1); const bp3 = ac.createBiquadFilter(); bp3.type = 'lowpass'; bp3.frequency.value = 600; bp3.Q.value = 0.5; const h3 = ac.createBiquadFilter(); h3.type = 'highpass'; h3.frequency.value = 260; const g3 = ac.createGain(); g3.gain.value = 0;
  s3.connect(h3); h3.connect(bp3); bp3.connect(g3); g3.connect(Snd.master); Snd.ten = g3; Snd.tenF = bp3;
};
Snd.setTension = function (v) { if (!Snd.ten) return; const t = Snd.ac.currentTime; Snd.ten.gain.setTargetAtTime(Snd.on ? v * 0.16 : 0, t, 1.0); Snd.tenF.frequency.setTargetAtTime(560 + v * 300, t, 1.2); };
// rakip golünde ev sahibi tribünü susar
Snd.duck = function (sec) { if (!Snd.amb) return; const t = Snd.ac.currentTime; Snd.master.gain.cancelScheduledValues(t); Snd.master.gain.setValueAtTime(Snd.MV, t); Snd.master.gain.linearRampToValueAtTime(Snd.MV * 0.4, t + 0.6); Snd.master.gain.setValueAtTime(Snd.MV * 0.4, t + sec); Snd.master.gain.linearRampToValueAtTime(Snd.MV, t + sec + 2.5); };
// top vuruşu: kısa alçak "güm" + deri tıkırtısı
Snd.kick = function (pw) { const ac = Snd.ac; if (!ac || !Snd.on) return; const t = ac.currentTime; const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120 + pw * 40, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  const g = ac.createGain(); env(g, t, 0.003, 0.32 + pw * 0.25, 0.01, 0.13); o.connect(g); g.connect(Snd.master); o.start(t); o.stop(t + 0.2); noiseHit(2500, 1800, 1.2, 0.12 + pw * 0.08, 0.002, 0.005, 0.05, 'highpass'); };
// file: topun ağlara gömülmesi
Snd.net = function () { noiseHit(3200, 2200, 0.7, 0.22, 0.01, 0.12, 0.35, 'highpass'); setTimeout(() => noiseHit(900, 600, 0.8, 0.12, 0.02, 0.1, 0.3), 60); };
// şut anı: tribünün nefesini tutup yükselen sesi; sonuç gelince kesilir
Snd.rise = function (lv) { const ac = Snd.ac; if (!ac || !Snd.on) return; Snd.riseStop(); const t = ac.currentTime; const s = ac.createBufferSource(); s.buffer = Snd.nb; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(820, t + 1.1);
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1 + lv * 0.28, t + 1.1); s.connect(f); f.connect(g); g.connect(Snd.master); s.start(t, Math.random() * 3); s.stop(t + 3); Snd._rise = [s, g]; };
Snd.riseStop = function () { const r = Snd._rise; if (!r) return; Snd._rise = null; const t = Snd.ac.currentTime; try { r[1].gain.cancelScheduledValues(t); r[1].gain.setTargetAtTime(0.0001, t, 0.12); r[0].stop(t + 0.6); } catch (e) {} };
// uzaktan gelen deplasman sevinci (sağ tarafta)
Snd.awayRoar = function () { const ac = Snd.ac; if (!ac || !Snd.on) return; const t = ac.currentTime; const s = ac.createBufferSource(); s.buffer = Snd.nb; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(900, t + 0.6); const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
  const g = ac.createGain(); env(g, t, 0.2, 0.32, 1.6, 2.4); let o = g; if (ac.createStereoPanner) { const pn = ac.createStereoPanner(); pn.pan.value = 0.7; g.connect(pn); o = pn; } s.connect(f); f.connect(lp); lp.connect(g); o.connect(Snd.master); s.start(t, Math.random() * 3); s.stop(t + 4.5); };
Snd.resume = function () { if (Snd.ac && Snd.ac.state === 'suspended') Snd.ac.resume(); };
Snd.setAmb = function (v) { if (!Snd.amb) return; const ac = Snd.ac; Snd.amb.gain.setTargetAtTime(Snd.on ? v * 0.75 : 0, ac.currentTime, 1.4); if (Snd.rum) Snd.rum.gain.setTargetAtTime(Snd.on ? v * 0.3 : 0, ac.currentTime, 1.8); Snd.ambF.frequency.setTargetAtTime(700 + v * 500, ac.currentTime, 1.8); };
function env(g, t, a, peak, hold, rel) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); }
function noiseHit(f0, f1, q, peak, a, hold, rel, type) {
  const ac = Snd.ac; if (!ac || !Snd.on) return; const t = ac.currentTime;
  const s = ac.createBufferSource(); s.buffer = Snd.nb; s.loop = true; const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + a + hold * 0.7); const g = ac.createGain(); env(g, t, a, peak, hold, rel);
  s.connect(f); f.connect(g); g.connect(Snd.master); s.start(t, Math.random() * 3); s.stop(t + a + hold + rel + 0.1);
}
Snd.roar = (big) => { Snd.riseStop(); noiseHit(420, 900, 0.35, big ? 0.85 : 0.65, 0.25, big ? 3.0 : 2.0, 3.6); noiseHit(1200, 1900, 0.6, big ? 0.18 : 0.12, 0.25, 2.0, 2.8); noiseHit(160, 240, 0.7, big ? 0.3 : 0.2, 0.2, 2.4, 3, 'lowpass'); setTimeout(() => Snd.clap(4, 0.45), 1800); };
// "oooh": önce yükselen, sonra hayal kırıklığıyla düşen ses, ardından teselli alkışı
Snd.ooh = (lv) => { Snd.riseStop(); lv = lv == null ? 0.5 : lv; noiseHit(520, 880, 0.9, 0.35 + lv * 0.35, 0.18, 0.35, 0.2); setTimeout(() => noiseHit(820, 300, 0.9, 0.3 + lv * 0.3, 0.05, 0.5, 1.3), 520); if (lv > 0.3) setTimeout(() => Snd.clap(1.8, 0.22), 1500); };
Snd.groan = () => { Snd.riseStop(); noiseHit(600, 240, 0.9, 0.35, 0.15, 0.5, 1.2); };
Snd.relief = () => { Snd.riseStop(); noiseHit(500, 330, 0.8, 0.22, 0.1, 0.3, 0.9); setTimeout(() => Snd.clap(1.4, 0.2), 500); };
Snd.clap = (dur, peak) => { const ac = Snd.ac; if (!ac || !Snd.on) return; const t = ac.currentTime; const s = ac.createBufferSource(); s.buffer = Snd.nb; s.loop = true;
  const hp = ac.createBiquadFilter(); hp.type = 'bandpass'; hp.Q.value = 0.6; hp.frequency.value = 1500; const g = ac.createGain(); g.gain.value = 0; const am = ac.createGain(); am.gain.value = 0;
  const lfo = ac.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 9; const lg = ac.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain); am.gain.value = 0.5;
  s.connect(hp); hp.connect(am); am.connect(g); g.connect(Snd.master); env(g, t, 0.15, peak || 0.35, dur * 0.5, dur * 0.5); s.start(t, Math.random() * 3); lfo.start(t); s.stop(t + dur + 0.3); lfo.stop(t + dur + 0.3); };
Snd.boo = () => { const ac = Snd.ac; if (!ac || !Snd.on) return; const t = ac.currentTime; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 1.2; const g = ac.createGain(); env(g, t, 0.5, 0.22, 2.2, 1.6); lp.connect(g); g.connect(Snd.master);
  for (let i = 0; i < 7; i++) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(105 + Math.random() * 45, t); o.frequency.linearRampToValueAtTime(95 + Math.random() * 30, t + 4); const og = ac.createGain(); og.gain.value = 0.12; o.connect(og); og.connect(lp); o.start(t + Math.random() * 0.4); o.stop(t + 4.6); }
  noiseHit(250, 200, 1.5, 0.18, 0.5, 2, 1.5); };
Snd.whistle = (n, long) => { const ac = Snd.ac; if (!ac || !Snd.on) return; let t = ac.currentTime + 0.05;
  for (let i = 0; i < n; i++) { const d = long && i === n - 1 ? 1.1 : 0.32; const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = 2950; const v = ac.createOscillator(); v.frequency.value = 34; const vg = ac.createGain(); vg.gain.value = 95; v.connect(vg); vg.connect(o.frequency);
    const g = ac.createGain(); env(g, t, 0.02, 0.09, d, 0.06); o.connect(g); g.connect(Snd.master); o.start(t); v.start(t); o.stop(t + d + 0.12); v.stop(t + d + 0.12); t += d + 0.16; } };
Snd.toggle = function () { Snd.on = !Snd.on; try { localStorage.setItem('menajer2_snd', Snd.on ? '1' : '0'); } catch (e) {} if (Snd.on) { Snd.init(); Snd.resume(); } else Snd.stop(); return Snd.on; };
Snd.stop = function () { if (!Snd.amb) return; const t = Snd.ac.currentTime; Snd.amb.gain.setTargetAtTime(0, t, 0.3); if (Snd.rum) Snd.rum.gain.setTargetAtTime(0, t, 0.3); if (Snd.ten) Snd.ten.gain.setTargetAtTime(0, t, 0.3); Snd.riseStop(); };

// ---------------- gerçek tribün kayıtları (CC0, Freesound) ----------------
// Kayıtlar yüklenince yukarıdaki sentez sesleri devreden çıkar. Tribünün sesi stadın büyüklüğüne (seyirci sayısı),
// doluluğa ve kulübün atmosferine göre ölçeklenir: küçük statta seyrek ve kuru, büyük statta yankılı ve katmanlı.
// İç saha takımı kötü gidince kendi seyircisi yuhalar; deplasman tribünü sağdan, uzaktan duyulur.
const SFX = ['amb_k', 'amb_s', 'amb_o', 'amb_b', 'amb_d', 'roar1', 'roar2', 'roar4', 'clap1', 'clap2', 'clap3', 'boo1', 'boo2', 'chant1', 'chant2', 'chant3', 'chant4', 'chant5', 'ooh1', 'ooh2', 'ooh3', 'ooh4', 'tense', 'tense2', 'wh1', 'wh2', 'kick1', 'kick2'];
// yatak sesleri: küçük stat (Norveç alt lig) → sakin → orta → büyük (Millerntor); derbi ayrı katman
const BEDS = { amb_k: 0, amb_s: 0.33, amb_o: 0.62, amb_b: 0.92 };
const B = {}; let _loading = null;
const pick = a => a[Math.floor(Math.random() * a.length)];
Snd.vol = (() => { try { const v = parseFloat(localStorage.getItem('menajer2_sndv')); return isNaN(v) ? 0.8 : clamp(v, 0, 1); } catch (e) { return 0.8; } })();
Snd.V = { n: 15000, size: 0.5, stad: 0.5, fill: 0.75, atmo: 0.6, loud: 0.5, awayLoud: 0.2, derby: false, fav: 0, base: 0.12 };
function impulse(ac, sec) { const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); } return b; }
function decode(ac, ab) { return new Promise((res, rej) => { try { const p = ac.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); } }); }
Snd.load = function () {
  const ac = Snd.ac; if (!ac) return null; if (_loading) return _loading;
  // bus: kuru sinyal + stat yankısı → master
  Snd.bus = ac.createGain(); Snd.bus.gain.value = Snd.vol; Snd.bus.connect(Snd.master);
  Snd.rv = ac.createConvolver(); Snd.rvG = ac.createGain(); Snd.rvG.gain.value = 0.12; Snd.bus.connect(Snd.rv); Snd.rv.connect(Snd.rvG); Snd.rvG.connect(Snd.master);
  Snd.bedBus = ac.createGain(); Snd.bedBus.gain.value = 0; Snd.bedF = ac.createBiquadFilter(); Snd.bedF.type = 'lowpass'; Snd.bedF.frequency.value = 5000; Snd.bedBus.connect(Snd.bedF); Snd.bedF.connect(Snd.bus);
  applyVenue();
  _loading = Promise.all(SFX.map(k => fetch('audio/' + k + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(a => decode(ac, a)).then(b => { B[k] = b; }).catch(() => {})))
    .then(() => { Snd.real = !!(B.amb_b && B.roar1); if (Snd.real) { if (Snd.amb) { Snd.amb.gain.value = 0; Snd.rum.gain.value = 0; Snd.ten.gain.value = 0; } startBeds(); } });
  return _loading;
};
// stat bilgisi: maç başında bir kez. st = crowdState(), att = {n, seats, fill, derby}
Snd.setVenue = function (st, att, ctx) {
  const V = Snd.V; ctx = ctx || {}; const n = Math.max(200, (att && att.n) || 8000);
  V.n = n; V.fill = clamp(st.fill, 0.05, 1); V.atmo = st.atmo || 0.6; V.derby = !!st.derby;
  const seats = Math.max(n, (att && att.seats) || n); V.stad = clamp((Math.log10(seats) - 3) / (Math.log10(80000) - 3), 0, 1); // yapının büyüklüğü (yankı)
  V.size = clamp((Math.log10(n) - 3) / (Math.log10(80000) - 3), 0, 1); // 1.000 kişi → 0, 10.000 → 0.53, 80.000 → 1
  V.loud = clamp((0.3 + 0.7 * V.fill) * (0.3 + 0.7 * V.size) * (0.6 + 0.4 * V.atmo) * (V.derby ? 1.15 : 1), 0.06, 1);
  const awayN = n * clamp(0.04 + (st.awayFill || 0.3) * 0.08 + (V.derby ? 0.05 : 0), 0.02, 0.15);
  V.awayLoud = clamp(Math.log10(Math.max(50, awayN)) / 4, 0.15, 0.85) * 0.75 * (0.35 + 0.65 * V.size);
  V.fav = ctx.fav || 0; // + ev sahibi favori (itibar farkı)
  V.base = 0.05 + V.atmo * 0.16 * (0.35 + V.fill * 0.65);
  Snd.disp = 0; Snd._nb = Snd._nc = Snd._na = 0; Snd._lastT = 0;
  applyVenue();
};
function applyVenue() { const ac = Snd.ac, V = Snd.V; if (!ac || !Snd.rv) return;
  const sec = 0.5 + V.stad * 2.3; if (!Snd.rv.buffer || Math.abs((Snd._rvs || 0) - sec) > 0.2) { Snd.rv.buffer = impulse(ac, sec); Snd._rvs = sec; }
  Snd.rvG.gain.setTargetAtTime(0.04 + V.stad * 0.16 + (V.stad - V.size) * 0.12, ac.currentTime, 0.3); // büyük ama boş stat daha çok yankılanır
  if (Snd.beds) { const t = ac.currentTime, s = V.size, d = V.derby || (V.atmo > 0.82 && V.fill > 0.7);
    for (const k in BEDS) if (Snd.beds[k]) { const w = clamp(1 - Math.abs(s - BEDS[k]) / 0.34, 0, 1); Snd.beds[k].g.gain.setTargetAtTime(w * (d && k === 'amb_b' ? 0.7 : 1), t, 0.5); }
    if (Snd.beds.amb_d) Snd.beds.amb_d.g.gain.setTargetAtTime(d ? 0.7 * V.fill : 0, t, 0.5); }
}
// döngü sesini aynı yerden tekrar etmesin diye rastgele noktalardan, çapraz geçişle çalan yatak
function bed(k) { const ac = Snd.ac, buf = B[k]; const g = ac.createGain(); g.gain.value = 0; g.connect(Snd.bedBus); const o = { g, next: ac.currentTime + 0.05, src: [] };
  o.tick = () => { const t = ac.currentTime; if (t + 1 < o.next) return; const X = 2.5, L = Math.min(buf.duration - 0.2, 12 + Math.random() * 12), off = Math.random() * Math.max(0, buf.duration - L - 0.1);
    const s = ac.createBufferSource(); s.buffer = buf; const e = ac.createGain(); const st = Math.max(t, o.next); e.gain.setValueAtTime(0.0001, st); e.gain.linearRampToValueAtTime(1, st + X); e.gain.setValueAtTime(1, st + L - X); e.gain.linearRampToValueAtTime(0.0001, st + L);
    s.connect(e); e.connect(g); s.start(st, off, L); o.next = st + L - X; s.onended = () => { try { e.disconnect(); } catch (er) {} }; };
  return o; }
function startBeds() { if (Snd.beds || !Snd.real) return; Snd.beds = {}; for (const k of Object.keys(BEDS).concat('amb_d')) if (B[k]) Snd.beds[k] = bed(k); applyVenue();
  Snd._bt = setInterval(() => { if (!Snd.ac || Snd.ac.state !== 'running') return; for (const k in Snd.beds) Snd.beds[k].tick(); }, 400); }
// tek seferlik kayıt: o = { g, rate, pan, delay, off, dur, lp, fi, fo }
function play(k, o) { const ac = Snd.ac; const buf = B[k]; if (!ac || !buf || !Snd.on) return null; o = o || {};
  const t = ac.currentTime + (o.delay || 0); const s = ac.createBufferSource(); s.buffer = buf; s.playbackRate.value = o.rate || 1;
  const g = ac.createGain(); const pk = Math.max(0.0001, o.g == null ? 1 : o.g); const off = o.off || 0; const dur = Math.min(o.dur || buf.duration, (buf.duration - off) / (o.rate || 1));
  const fi = o.fi || 0.01, fo = Math.min(o.fo || 0.3, dur * 0.5);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + fi); g.gain.setValueAtTime(pk, t + Math.max(fi, dur - fo)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  let n = s; if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; }
  n.connect(g); let out = g; if (o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p; }
  out.connect(Snd.bus); s.start(t, off, dur + 0.05); const h = { s, g, t, dur }; s.onended = () => { try { out.disconnect(); } catch (e) {} }; return h; }
function fadeOut(h, sec) { if (!h) return; const t = Snd.ac.currentTime; try { h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(h.g.gain.value, t); h.g.gain.linearRampToValueAtTime(0.0001, t + sec); h.s.stop(t + sec + 0.05); } catch (e) {} }

// sentez sürümleri yedekte kalsın; kayıtlar varsa onları kullan
const SYN = { roar: Snd.roar, ooh: Snd.ooh, groan: Snd.groan, relief: Snd.relief, clap: Snd.clap, boo: Snd.boo, whistle: Snd.whistle, kick: Snd.kick, rise: Snd.rise, riseStop: Snd.riseStop, awayRoar: Snd.awayRoar, setAmb: Snd.setAmb, setTension: Snd.setTension, duck: Snd.duck, stop: Snd.stop };
const R = () => Snd.real && Snd.on && Snd.ac;
const _init = Snd.init; Snd.init = function () { _init(); if (Snd.ac) Snd.load(); };
Snd.setAmb = function (v) { if (!R()) return SYN.setAmb(v); Snd._amb = v; bedLevel(); };
Snd.setTension = function (v) { if (!R()) return SYN.setTension(v); Snd._ten = v; bedLevel(); };
function bedLevel() { const ac = Snd.ac, V = Snd.V; if (!Snd.bedBus) return; const act = clamp((Snd._amb || 0) / Math.max(0.03, V.base), 0, 2.2); // ui'nin hesapladığı etkinlik (atak, duraklama, hız)
  const sullen = 1 - clamp(Snd.disp || 0, 0, 1) * 0.25; let g = (0.1 + 0.62 * V.loud) * act * sullen * (1 + (Snd._ten || 0) * 0.55);
  if (Snd._duck && ac.currentTime < Snd._duck) g *= 0.35; Snd.bedBus.gain.setTargetAtTime(Snd.on ? Math.min(0.9, g) : 0, ac.currentTime, 0.8);
  Snd.bedF.frequency.setTargetAtTime(2600 + (Snd._ten || 0) * 3000 + V.size * 1500, ac.currentTime, 0.8); }
Snd.duck = function (sec) { if (!R()) return SYN.duck(sec); Snd._duck = Snd.ac.currentTime + sec; bedLevel(); if (Snd._chant) { fadeOut(Snd._chant, 1.2); Snd._chant = null; } setTimeout(bedLevel, sec * 1000 + 100); };
Snd.kick = function (pw) { if (!R()) return SYN.kick(pw); pw = pw || 0.4; play(pick(['kick1', 'kick2']), { g: 0.35 + pw * 0.55, rate: 0.9 + pw * 0.22 + Math.random() * 0.06, pan: (Math.random() - 0.5) * 0.4 }); };
Snd.rise = function (lv) { if (!R()) return SYN.rise(lv); Snd.riseStop(); const V = Snd.V; Snd._rise2 = V.size > 0.65 && lv > 0.55 && B.tense2 ? play('tense2', { g: (0.25 + lv * 0.75) * (0.2 + V.loud * 0.9), off: 2 + Math.random() * 4, dur: 3, fi: 0.7, fo: 0.4 })
  : play('tense', { g: (0.25 + lv * 0.75) * (0.25 + V.loud * 0.9), off: 0.4, dur: 2.6, fi: 0.6, fo: 0.4, rate: 0.96 + V.size * 0.06 }); };
Snd.riseStop = function () { if (!R()) return SYN.riseStop(); if (Snd._rise2) { fadeOut(Snd._rise2, 0.25); Snd._rise2 = null; } };
// gol sevinci: büyük statta iki kayıt üst üste (daha kalabalık), küçük statta tek ve kısık
Snd.roar = function (big) { if (!R()) return SYN.roar(big); Snd.riseStop(); const V = Snd.V; const L = V.loud * (big ? 1.2 : 1);
  // küçük statta tek, kısa bir sevinç; büyüdükçe kalabalık katmanlar eklenir
  if (V.size < 0.35) play('roar2', { g: 0.2 + L * 0.9, fi: 0.04, dur: 8 + V.size * 10, fo: 3, lp: 4000 + V.size * 5000 });
  else { play('roar1', { g: 0.25 + L * 1.05, fi: 0.04, dur: 9 + V.size * 9, fo: 3, lp: 3500 + V.size * 6000 });
    play('roar2', { g: (0.15 + L * 0.6) * V.size, delay: 0.18, rate: 0.97, fi: 0.2, dur: 12, fo: 3, pan: -0.25 }); }
  if (V.size > 0.6 && B.roar4) play('roar4', { g: (0.2 + L * 0.8) * V.size, delay: 0.1, fi: 0.05, fo: 3, pan: 0.25 });
  setTimeout(() => Snd.clap(5, 0.4), 6500);
  if (Math.random() < 0.35 + V.atmo * 0.5) setTimeout(() => chant(0, 0.8), 9000 + Math.random() * 4000); };
// deplasman tribünü sağ köşede, uzaktan; ev sahibi o an susar
Snd.awayRoar = function () { if (!R()) return SYN.awayRoar(); const V = Snd.V; play(pick(['roar2', 'roar1']), { g: 0.08 + V.awayLoud * 0.55, pan: 0.75, lp: 1500, rate: 1.04, fi: 0.08, dur: 7, fo: 2.5 });
  if (Math.random() < 0.5) setTimeout(() => chant(1, 0.7), 6000); };
Snd.ooh = function (lv) { if (!R()) return SYN.ooh(lv); Snd.riseStop(); lv = lv == null ? 0.5 : lv; const V = Snd.V;
  const k = lv > 0.6 ? pick(['ooh1', 'ooh3', 'ooh4']) : pick(['ooh2', 'ooh3']); play(k, { g: (0.3 + lv * 0.7) * (0.2 + V.loud), off: k === 'ooh1' ? 1.2 : 0, dur: k === 'ooh4' ? 8 : 0, fo: 1.5, rate: 0.97 + Math.random() * 0.06 });
  if (lv > 0.35) setTimeout(() => Snd.clap(2.2, 0.22), 1800); };
Snd.groan = function () { if (!R()) return SYN.groan(); Snd.riseStop(); play('ooh2', { g: 0.25 + Snd.V.loud * 0.6, rate: 0.9 }); };
Snd.relief = function () { if (!R()) return SYN.relief(); Snd.riseStop(); play('ooh3', { g: 0.15 + Snd.V.loud * 0.35, rate: 0.95 }); setTimeout(() => Snd.clap(1.8, 0.2), 700); };
Snd.clap = function (dur, peak) { if (!R()) return SYN.clap(dur, peak); const V = Snd.V; const k = V.size < 0.35 ? 'clap2' : V.size < 0.6 ? 'clap1' : pick(['clap1', 'clap3']); const b = B[k] || B.clap1; if (!b) return;
  const d = Math.min(b.duration - 1, (dur || 2) + 0.8); play(k, { g: (peak || 0.3) * 2.2 * (0.25 + V.loud * 0.9), off: Math.random() * Math.max(0, b.duration - d - 0.5), dur: d, fi: 0.25, fo: Math.min(1.5, d * 0.4) }); };
// yuhalama: şiddeti tribünün hoşnutsuzluğuna göre; ev sahibi seyircisi kendi takımını yuhalar
Snd.boo = function (lv) { if (!R()) return SYN.boo(); const V = Snd.V; lv = lv == null ? 0.7 : clamp(lv, 0.2, 1); const k = pick(['boo1', 'boo2']);
  play(k, { g: (0.2 + V.loud * 0.9) * (0.4 + lv * 0.6), off: Math.random() * 6, dur: 3.5 + lv * 4, fi: 0.5, fo: 1.5, pan: -0.15, rate: 0.97 + Math.random() * 0.05 }); };
Snd.whistle = function (n, long) { if (!R()) return SYN.whistle(n, long); let d = 0.05; for (let i = 0; i < n; i++) { const L = long && i === n - 1; play(L ? 'wh2' : 'wh1', { g: 0.5, delay: d, dur: L ? 1.6 : 0.5, fo: 0.08 }); d += L ? 1.7 : 0.62; } };
function chant(side, lvl) { const V = Snd.V; if (!R() || Snd._chant) return; const k = pick(['chant1', 'chant2', 'chant3', 'chant4', 'chant5']); const b = B[k]; if (!b) return; const d = Math.min(b.duration - 0.5, 9 + Math.random() * 8);
  const g = side === 0 ? (0.12 + V.loud * 0.6) * (lvl || 1) : (0.05 + V.awayLoud * 0.35) * (lvl || 1);
  Snd._chant = play(k, { g, off: Math.random() * Math.max(0, b.duration - d - 0.3), dur: d, fi: 1.5, fo: 2.5, pan: side === 0 ? -0.2 : 0.75, lp: side === 0 ? 2500 + V.size * 6000 : 1600 });
  setTimeout(() => { Snd._chant = null; }, d * 1000); }
Snd.chant = chant;
// her 250 ms: tribünün maça tepkisi. x = ui maç durumu (x.m motor, x.playing, x.speed, x.phase)
Snd.update = function (x) { if (!R() || !x || !x.m) return; const m = x.m, V = Snd.V, now = performance.now(); if (!x.playing || x.phase !== 'live' || x.speed >= 3 || x.fast) { Snd._lastT = now; return; }
  const dt = Snd._lastT ? Math.min(1, (now - Snd._lastT) / 1000) : 0; Snd._lastT = now; const hg = m.teams[0].st.goals, ag = m.teams[1].st.goals, diff = hg - ag; const mn = parseInt(m.minute(), 10) || 0;
  // ev sahibi tribünün hoşnutsuzluğu: geride olmak, geç dakikalar, favoriyken puan kaybı, hiç şut çekememek
  let d = 0; if (diff < 0) d = 0.32 + 0.16 * (-diff - 1) + (mn > 60 ? 0.18 : 0) + (mn > 80 ? 0.12 : 0);
  else if (diff === 0 && mn > 60 && V.fav > 6) d = 0.15 + (mn > 80 ? 0.12 : 0);
  const sh = m.teams[0].st.shots; if (mn > 35 && sh < mn / 25) d += 0.12;
  d *= (0.55 + V.atmo * 0.6) * (V.fav > 8 ? 1.3 : V.fav < -10 ? 0.55 : 1); Snd.disp = clamp(d, 0, 1.2);
  Snd._nb -= dt; Snd._nc -= dt; Snd._na -= dt;
  if (Snd.disp > 0.38 && Snd._nb <= 0) { Snd._nb = (22 + Math.random() * 30) / Snd.disp; Snd.boo(Snd.disp); if (Snd._chant && Math.random() < 0.7) { fadeOut(Snd._chant, 1.5); Snd._chant = null; }
    if (typeof Snd.onBoo === 'function') try { Snd.onBoo(Snd.disp); } catch (e) {} }
  else if (Snd._nb <= 0) Snd._nb = 20;
  // tezahürat: önde ya da ateşli tribünde, hoşnutsuzluk yoksa; deplasman tribünü öndeyken sesini duyurur
  if (Snd._nc <= 0) { Snd._nc = 35 + Math.random() * 45; if (Snd.disp < 0.2 && (diff > 0 || Math.random() < V.atmo * V.fill)) chant(0, diff > 0 ? 1 : 0.75); }
  if (Snd._na <= 0) { Snd._na = 40 + Math.random() * 40; if (diff < 0 || Math.random() < 0.25) chant(1, diff < 0 ? 1 : 0.6); }
  bedLevel(); };
Snd.setVol = function (v) { Snd.vol = clamp(v, 0, 1); try { localStorage.setItem('menajer2_sndv', String(Snd.vol)); } catch (e) {} if (Snd.bus) Snd.bus.gain.setTargetAtTime(Snd.vol, Snd.ac.currentTime, 0.1); };
Snd.stop = function () { SYN.stop(); if (Snd.bedBus) Snd.bedBus.gain.setTargetAtTime(0, Snd.ac.currentTime, 0.3); Snd.riseStop(); if (Snd._chant) { fadeOut(Snd._chant, 0.5); Snd._chant = null; } };

G.Crowd = { draw, Snd };
})(typeof window !== 'undefined' ? window : globalThis);

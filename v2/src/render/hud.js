/**
 * Live match HUD islands drawn over the pitch canvas (DOM, always night ink: `.hud` scope of src/ui/ds/tokens.css),
 * laid out after the visual director's live-match mockup (studio/visual/mockups/live.html):
 *  - score bug: korner plate, crest + three-letter abbreviation, wide tabular digits, turquoise clock block,
 *    own-team underline in --club-ui; a sub-row of chips (possession, set piece) on desktop;
 *  - momentum panel ("Oyunun akışı") top right;
 *  - lower-third event card at the bottom centre, for events only (goal, red card, penalty, substitution...);
 *  - assistant whisper card (short notes) with actions, and the suggestion bubble (T2 advice events: "Uygula" / close);
 *  - "TEKRAR" replay label, letterbox, skip note, pre-match presentation card, penalty shoot-out board.
 * Styles: src/ui/css/match.css (.mh-*). Pure helpers are exported for tests.
 * Broadcast identity: with `o.broadcast` (or `o.comp.broadcast`, see render/broadcast.js) the bug, lower thirds, intro
 * card, shoot-out board, end card and replay label take that league's TV look (src/ui/css/broadcast.css: shape,
 * position, colour bands, fonts, clock and abbreviation style, league badge), a weather layer is drawn for rain, snow and
 * fog, and the profile becomes the active one for the crowd sound, tifo and commentary of this match.
 * @module render/hud
 */
import { setActive, clearActive, matchConditions, introLines, flavourLine, cssVars, teamLabel, clockFor } from './broadcast.js';
import { compLogoSvg } from '../ui/ds/complogo.js';

/**
 * Competition line of the intro card and the scoreboard: the comp name and its round, each in the interface language.
 * The game writes knockout names as "İngiltere Kupası — 2. tur" (season/ko.js koContext); translating that whole string
 * gave "England Cup —, round 2". The name and the round are split here and each localised on its own.
 * @param {{name?:string, round?:string}|null|undefined} comp
 * @param {'tr'|'en'} [lang]
 * @returns {{name:string, round:string, text:string}}
 */
export function compLine(comp, lang = globalThis.MJ_LANG === 'en' ? 'en' : 'tr') {
  const c = comp || {}; let name = String(c.name || '').trim(); let round = String(c.round || '').trim();
  const cut = name.split(/\s+[—–]\s*/);
  if (cut.length > 1) { name = cut[0].trim(); if (!round) round = cut.slice(1).join(' ').replace(/^[,\s]+/, '').trim(); }
  const en = lang === 'en';
  const tr = (x) => (en && typeof globalThis.MJ_TX === 'function' ? globalThis.MJ_TX(x) : x);
  const rd = roundLabel(round, en);
  const nm = name ? tr(name) : '';
  return { name: nm, round: rd, text: [nm, rd].filter(Boolean).join(' · ') };
}
/** A knockout round name in TR or EN: "2. tur" → "2. Tur" / "Round 2", "Çeyrek final" → "Quarter-final", "Son 16 turu" → "Round of 16". */
export function roundLabel(r, en) {
  const s = String(r || '').trim(); if (!s) return '';
  const lo = s.toLocaleLowerCase('tr');
  let m = /^(\d+)\.\s*tur(u)?$/.exec(lo) || /^(?:round|tur)\s*(\d+)$/.exec(lo);
  if (m) return en ? `Round ${m[1]}` : `${m[1]}. Tur`;
  m = /^son\s*(\d+)(?:\s*turu)?$/.exec(lo) || /^round of (\d+)$/.exec(lo);
  if (m) return en ? `Round of ${m[1]}` : `Son ${m[1]} turu`;
  const K = [[/^(çeyrek final|quarter-?final)$/, 'Çeyrek final', 'Quarter-final'], [/^(yarı final|semi-?final)$/, 'Yarı final', 'Semi-final'], [/^final$/, 'Final', 'Final'],
    [/^(ön eleme|qualifying round)$/, 'Ön eleme', 'Qualifying round'], [/^(baraj turu|play-?off round)$/, 'Baraj turu', 'Play-off round'], [/^(eleme baraj turu|qualifying play-?off round)$/, 'Eleme baraj turu', 'Qualifying play-off round']];
  for (const [re, t, e] of K) if (re.test(lo)) return en ? e : t;
  return en && typeof globalThis.MJ_TX === 'function' ? globalThis.MJ_TX(s) : s;
}

let bcCss = false;
function broadcastCss() {
  if (bcCss || typeof document === 'undefined') return; bcCss = true;
  if (document.querySelector('link[data-bc-css]')) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../ui/css/broadcast.css', import.meta.url).href; l.dataset.bcCss = ''; document.head.appendChild(l);
}
const BC_ATTR = ['bcShape', 'bcPos', 'bcClock', 'bcPal', 'bcWx', 'bcBadge'];

/** Clock text for the bug: '23:14' style from the engine clock (s) and minute label ('45+2'). Pure. */
export function clockText(clockS, minLabel) {
  if (minLabel && String(minLabel).includes('+')) return String(minLabel) + "'";
  const s = Math.max(0, Math.floor(clockS || 0)); const m = Math.floor(s / 60), r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
/** Stoppage chip beside the clock ('+6'), empty once the clock already shows the added minute ("90+7'"). Pure. */
export function addedText(clock, added) { return added && !String(clock).includes('+') ? `+${added}` : ''; }
/** Shoot-out board rows: [{dots:['g'|'x'|'-',...]}] for both sides, at least 5 columns. Pure. */
export function pensRows(kicks) {
  const n = Math.max(5, (kicks && kicks[0] ? kicks[0].length : 0), (kicks && kicks[1] ? kicks[1].length : 0));
  return [0, 1].map((s) => Array.from({ length: n }, (_, i) => { const k = kicks && kicks[s] ? kicks[s][i] : undefined; return k === 1 ? 'g' : k === 0 ? 'x' : '-'; }));
}
/**
 * Three-letter club abbreviation for the bug, always upper case in Turkish rules (i → İ, ı → I).
 * Falls back to the initials of the name. Pure.
 * @param {{abbr?:string, short?:string, name?:string}} T
 */
export function abbrOf(T) {
  const raw = (T && (T.abbr || (T.short || T.name || '').split(/\s+/).map((w) => w[0] || '').join('') || (T.name || '').slice(0, 3))) || '';
  return String(raw).slice(0, 3).toLocaleUpperCase('tr');
}
/**
 * Two distinct three-letter abbreviations for the clubs of one match (pure). Usually abbrOf of each; when they collide
 * (Wendbridge Athletic and Wendwick Athletic would both read "WEA") both are rebuilt from the letters where the names
 * part ways, so each still starts with its club's initial: "WBA" / "WWA". Falls back to a numbered pair.
 * @param {any} A home club @param {any} B away club @returns {[string, string]}
 */
export function uniqueAbbrs(A, B) {
  const a0 = abbrOf(A), b0 = abbrOf(B); if (a0 !== b0) return [a0, b0];
  const up = (s) => String(s || '').toLocaleUpperCase('tr');
  const words = (T) => up((T && (T.name || T.short)) || '').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const wa = words(A), wb = words(B);
  const cands = (w, d) => { const f = w[0] || ''; const rest = w.slice(1).map((x) => x[0]).join('');
    const cons = (x) => x.slice(1).replace(/[AEIİOÖUÜ]/g, '');
    return [f[0] + (f[d] || '') + (rest[0] || f[d + 1] || ''), f[0] + (f[d] || '') + (f[d + 1] || ''), f.slice(0, 3), f[0] + cons(f).slice(0, 2), (f[0] || '') + rest.slice(0, 2), f[0] + (rest[0] || '') + (f[d] || '')]
      .map((x) => x.slice(0, 3)).filter((x) => x.length === 3); };
  // the first letter where the first words differ (position ≥ 1)
  const fa = wa[0] || '', fb = wb[0] || ''; let d = 1; while (d < Math.max(fa.length, fb.length) && fa[d] === fb[d]) d++;
  const ca = cands(wa, d), cb = cands(wb, d);
  for (let i = 0; i < Math.max(ca.length, cb.length); i++) { const x = ca[i] || ca[0], y = cb[i] || cb[0]; if (x && y && x !== y) return [x, y]; }
  for (const x of ca) for (const y of cb) if (x !== y) return [x, y];
  return [a0, (b0.slice(0, 2) || 'T') + '2'];
}
/**
 * Club colour for UI accents on the night HUD: the kit colour, lightened until it reads on the glass (contrast ≥ 3
 * against #151D20). Pure.
 * @param {string} hex
 */
export function clubUi(hex) {
  const c = String(hex || '#6E9BE6').replace('#', '').match(/../g).map((x) => parseInt(x, 16));
  const lum = (v) => { const l = v.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const bg = lum([0x15, 0x1D, 0x20]); let v = c;
  for (let i = 0; i < 12 && (lum(v) + 0.05) / (bg + 0.05) < 3; i++) v = v.map((x) => x + (255 - x) * 0.18);
  return '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase();
}
/**
 * Momentum series for the "Oyunun akışı" panel: n samples of fn(t) over [0, span], cut at `now`. Pure.
 * @param {(t:number)=>number} fn value −1..1 at time t @param {number} now @param {number} span @param {number} n
 * @returns {{t:number, v:number}[]}
 */
export function momentumSeries(fn, now, span, n) {
  const out = []; for (let i = 0; i <= n; i++) { const t = i / n * span; if (t > now + 1e-6) break; out.push({ t, v: Math.max(-1, Math.min(1, fn(t))) }); }
  return out;
}

/**
 * Receiver of the pass that is on its way at time t (for the dashed prediction line), or null when the ball is held or
 * the pass has had time to arrive. Pure.
 * @param {any[]} events normalised events sorted by t @param {number} t @param {any} owner current ball owner
 */
export function pendingReceiver(events, t, owner) {
  if (owner != null) return null;
  for (let i = events.length - 1, n = 0; i >= 0 && n < 60; i--, n++) { const e = events[i]; if (e.t > t) continue; if (t - e.t > 2.5) return null;
    if (e.type === 'pass') return e.to != null && e.ok !== false ? e.to : null;
    if (e.type === 'shot' || e.type === 'tackle' || e.type === 'save' || e.type === 'goal' || e.type === 'restart') return null; }
  return null;
}
/** Key events for the "Olaylar" list: goals, cards and substitutions up to time t, oldest first. Pure. */
export function keyEvents(events, t) { return events.filter((e) => e.t <= t && (e.type === 'goal' || e.type === 'card' || e.type === 'sub')); }

const STAT_ROWS = [['poss', 'Topa sahip olma', (v) => `%${v}`], ['shots', 'Şut'], ['sot', 'İsabetli şut'], ['xg', 'Gol beklentisi', (v) => (+v).toFixed(2).replace('.', ',')], ['big', 'Net fırsat'], ['corners', 'Korner'], ['fouls', 'Faul'],
  ['passPct', 'Pas isabeti', (v) => `%${v}`], ['saves', 'Kurtarış'], ['offsides', 'Ofsayt'], ['yel', 'Sarı kart'], ['red', 'Kırmızı kart']];
/** Team stats → display numbers (pure). */
export function statPairs(teams) {
  const g = (i, k) => { const s = teams[i].stats || {}; if (k === 'passPct') return s.passes ? Math.round(100 * (s.passOk || 0) / s.passes) : 0; return s[k] != null ? s[k] : 0; };
  // before the first pass, possession (whoever touched first) and pass accuracy are meaningless: show "–"
  // the adapter also leaves poss null for the first seconds (too little ball time sampled: it would read %0 / %100)
  const noPass = !((teams[0].stats || {}).passes || (teams[1].stats || {}).passes);
  const noPoss = (teams[0].stats || {}).poss == null || (teams[1].stats || {}).poss == null;
  return STAT_ROWS.map(([k, label, f]) => { if ((noPass && (k === 'poss' || k === 'passPct')) || (noPoss && k === 'poss')) return { k, label, a: 0, b: 0, fa: '–', fb: '–' };
    return { k, label, a: g(0, k), b: g(1, k), fa: f ? f(g(0, k)) : String(g(0, k)), fb: f ? f(g(1, k)) : String(g(1, k)) }; });
}

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

/**
 * @param {HTMLElement} host positioned container over the canvas
 * @param {{home:{name:string,short?:string,abbr:string,colors:string[]}, away:{name:string,short?:string,abbr:string,colors:string[]},
 *   comp?:{name?:string, euro?:boolean, round?:string}, venue?:{stadium?:string, city?:string, attendance?:number, night?:boolean},
 *   userSide?:number, crest?:(team:any, size:number)=>Node}} o
 */
/** The 'Yağmur efekti' setting (streaks over the picture on a rainy match): off unless turned on in Ayarlar. */
export function rainFxOn() { try { return !!globalThis.localStorage && localStorage.getItem('menajer2_match_rain') === 'on'; } catch (e) { return false; } }

export function createHud(host, o) {
  const us = o.userSide ?? 0; const T = [o.home, o.away];
  const root = el('div', 'mh hud'); if (o.clubUi !== false) root.style.setProperty('--club-ui', o.clubUi || clubUi(T[us].colors && T[us].colors[0])); host.appendChild(root);
  // broadcast identity of this league (render/broadcast.js); none: the house look
  const B = o.broadcast || (o.comp && o.comp.broadcast) || null; const LK = B && B.look ? B.look : null;
  const BC = B ? (o.conditions || (o.comp && o.comp.conditions) || matchConditions(B, {})) : null;
  const mxRoot = B && host && host.closest ? host.closest('.mx') : null;
  if (B) {
    broadcastCss(); setActive(B, BC);
    const vars = cssVars(B, [T[0].colors && T[0].colors[0], T[1].colors && T[1].colors[0]]);
    const attrs = { bcShape: LK.shape, bcPos: LK.pos, bcClock: LK.clock, bcPal: LK.pal, bcWx: BC && BC.weather ? BC.weather.kind : 'clear', bcBadge: LK.badge };
    for (const n of [root, mxRoot]) if (n) { for (const k in vars) n.style.setProperty(k, vars[k]); Object.assign(n.dataset, attrs); }
    root.classList.add('bc');
  }
  const AB = uniqueAbbrs(T[0], T[1]); const abOf = (t) => (t === T[1] ? AB[1] : AB[0]);
  const label = (t) => (LK ? teamLabel(t, LK.abbr, abOf(t)) : abOf(t));
  // weather layer (rain, snow, fog) under the HUD islands; the rain streaks only with the Ayarlar setting 'Yağmur efekti'
  // (menajer2_match_rain 'on', default off): otherwise a rainy match gets a faint mist here and the pitch shows the rain
  const WXK = BC && BC.weather ? BC.weather.kind : null; const rainFx = o.rainFx != null ? !!o.rainFx : rainFxOn();
  if (WXK && ['rain', 'heavyRain', 'snow', 'fog'].includes(WXK)) { const wet = WXK === 'rain' || WXK === 'heavyRain'; const wx = el('div', `mh-wx mh-wx--${wet && !rainFx ? 'mist' : WXK}`); wx.setAttribute('aria-hidden', 'true'); root.appendChild(wx); }
  // score bug
  const bug = el('div', 'mh-bug'); bug.setAttribute('role', 'status'); bug.setAttribute('aria-live', 'off');
  const crestOf = (t) => { if (o.crest) { try { const c = o.crest(t, 30); if (c) { const w = el('span', 'mh-crest'); w.append(c); return w; } } catch (e) { /* no crest */ } } const i = el('i', 'mh-sw'); i.style.background = t.colors[0]; i.style.borderColor = t.colors[1] || t.colors[0]; return i; };
  const tH = el('span', 'mh-tm mh-tm--h' + (us === 0 ? ' mh-tm--me' : '')); tH.append(crestOf(T[0]), el('b', null, label(T[0])));
  const sc = el('span', 'mh-sc'); const s0 = el('span', 'mh-s0', '0'), s1 = el('span', 'mh-s1', '0'); sc.append(s0, el('i', null, ':'), s1);
  const tA = el('span', 'mh-tm mh-tm--a' + (us === 1 ? ' mh-tm--me' : '')); tA.append(el('b', null, label(T[1])), crestOf(T[1]));
  const clk = el('span', 'mh-clk'); const clkT = el('span', null, LK && LK.clockFmt === 'min' ? "1'" : '00:00'); const add = el('small', 'mh-add'); clk.append(clkT, add);
  bug.append(tH, sc, tA, clk); root.appendChild(bug);
  const logoOf = (sz) => { if (!B || !B.logo) return null; const svg = compLogoSvg(B.logo, sz); if (!svg) return null; const w = el('span', 'mh-bclogo'); w.innerHTML = svg; return w; };
  if (LK && LK.badge !== 'none') { const lg = logoOf(30); if (lg) bug.prepend(lg); }
  if (LK && LK.live) { const lv = el('span', 'mh-live'); lv.append(el('i'), el('b', null, globalThis.MJ_LANG === 'en' ? 'LIVE' : 'CANLI')); bug.append(lv); }
  // chips under the bug: possession, set piece
  const sub = el('div', 'mh-bugsub'); const cPoss = el('span', 'mh-chip'); const cSet = el('span', 'mh-chip mh-chip--set'); sub.append(cPoss, cSet); root.appendChild(sub);
  // momentum panel
  const mom = el('div', 'mh-mom'); const momH = el('div', 'mh-mom__h'); const momL = el('span', null, 'Oyunun akışı'), momA = el('span', 'mh-mom__a'); momH.append(momL, momA);
  const momCv = el('canvas', 'mh-mom__cv'); momCv.setAttribute('aria-hidden', 'true'); const momAx = el('div', 'mh-mom__ax'); momAx.append(el('span', null, "0'"), el('span', null, "45'"), el('span', null, "90'"));
  mom.append(momH, momCv, momAx); root.appendChild(mom);
  // lower-third event card
  const l3 = el('div', 'mh-l3'); l3.setAttribute('aria-live', 'polite'); const l3k = el('div', 'mh-l3__k'); const l3c = el('div', 'mh-l3__c'); const l3t = el('div', 'mh-l3__t'); const l3b = el('b'), l3s = el('span'); l3t.append(l3b, l3s); l3.append(l3k, l3c, l3t); root.appendChild(l3);
  // assistant whisper / notes
  const wh = el('div', 'mh-wh'); root.appendChild(wh);
  // assistant suggestion bubble (top left of the pitch): stays until applied or closed; styles in src/ui/css/fm-match.css
  const tipEl = el('div', 'mh-tip'); tipEl.setAttribute('role', 'status'); tipEl.setAttribute('aria-live', 'polite'); root.appendChild(tipEl); let tipKey = null;
  // replay
  const rep = el('div', 'mh-replay'); rep.append(el('i'), el('b', null, 'TEKRAR')); root.appendChild(rep);
  const lbTop = el('div', 'mh-lb mh-lb--t'), lbBot = el('div', 'mh-lb mh-lb--b'); root.append(lbTop, lbBot);
  const skip = el('div', 'mh-skip', 'Sonraki pozisyona geçiliyor'); root.appendChild(skip);
  const pens = el('div', 'mh-pens'); root.appendChild(pens);
  // intro card
  const intro = el('div', 'mh-intro');
  if (o.comp && o.comp.euro) intro.classList.add('mh-intro--euro');
  const CL = compLine(o.comp); const iTop = el('div', 'mh-intro__c');
  if (CL.name || CL.round) { if (CL.name) iTop.append(el('span', 'mh-intro__cn', CL.name)); if (CL.name && CL.round) iTop.append(document.createTextNode(' · ')); if (CL.round) iTop.append(el('span', 'mh-intro__cr', CL.round)); } else iTop.textContent = 'Lig maçı';
  const iMid = el('div', 'mh-intro__m'); iMid.append(el('b', null, o.home.name), el('span', null, 'karşısında'), el('b', null, o.away.name));
  const v = o.venue || {}; const iBot = el('div', 'mh-intro__v', [v.stadium, v.city, v.attendance ? (globalThis.MJ_LANG === 'en' ? `${v.attendance.toLocaleString('en-GB')} spectators` : `${v.attendance.toLocaleString('tr-TR')} seyirci`) : null].filter(Boolean).join(' · '));
  intro.append(iTop, iMid, iBot);
  if (B) {
    const lg = logoOf(44); if (lg) { lg.className = 'mh-intro__lg'; intro.prepend(lg); }
    const L = introLines(B, BC, { kulup: o.home.name, rakip: o.away.name, sehir: v.city, stadyum: v.stadium, derby: !!(o.comp && o.comp.derby), seed: (o.home.id || 0) * 31 + (o.away.id || 0) });
    if (L[0]) intro.append(el('div', 'mh-intro__x', L[0])); if (L[1]) intro.append(el('div', 'mh-intro__s', L[1]));
  }
  root.appendChild(intro);
  // period card (half time / full time), broadcast styled; shown by the match screen through api.period()
  const flav = (m) => flavourLine(m, B, BC, { kulup: o.home.name, rakip: o.away.name, sehir: v.city, stadyum: v.stadium, derby: !!(o.comp && o.comp.derby) });
  const per = el('div', 'mh-per'); per.setAttribute('aria-live', 'polite'); root.appendChild(per);

  let l3Left = 0, whLeft = 0; const last = { s: '', c: '', l: null, p: null };
  const pop = (e) => { e.classList.remove('mh-pop'); void e.offsetWidth; e.classList.add('mh-pop'); };
  const api = {
    root,
    /** Today's weather kind ('rain', 'heavyRain', 'snow', ...) or null without a broadcast identity. */
    weather: WXK,
    /** @param {number[]} s */
    score(s) { const t = `${s[0]}:${s[1]}`; if (t !== last.s) { const [a, b] = last.s ? last.s.split(':') : ['0', '0']; last.s = t; s0.textContent = String(s[0]); s1.textContent = String(s[1]); if (a !== String(s[0])) pop(s0); if (b !== String(s[1])) pop(s1); } },
    clock(clockS, minLabel, added) { const t0 = clockText(clockS, minLabel); const t = LK ? clockFor(LK.clockFmt, t0, minLabel) : t0; if (t !== last.c) { last.c = t; clkT.textContent = t; } const a = addedText(t, added); if (add.textContent !== a) add.textContent = a; },
    possession(p) { const t = p != null ? `Topa sahip olma %${p}` : ''; if (t !== last.p) { last.p = t; cPoss.textContent = t; cPoss.hidden = !t; } },
    setPiece(txt) { if (txt !== last.l) { last.l = txt || ''; cSet.textContent = txt || ''; cSet.hidden = !txt; } },
    /**
     * Lower-third event card.
     * @param {{k:string, title:string, sub?:string, em?:string, tone?:'goal'|'red'|'yellow'|'pen'|'sub'|'n', side?:number, ms?:number}} e
     */
    event(e) {
      l3k.textContent = LK && (e.tone === 'goal' || e.tone === 'goalop') && /^gol$/i.test(String(e.k)) && globalThis.MJ_LANG !== 'en' ? LK.goalWord || e.k : e.k; l3b.textContent = e.title; l3s.textContent = e.sub || ''; if (e.em) { const m = el('em', null, ' ' + e.em); l3s.append(m); }
      l3c.replaceChildren(); if (e.side != null) l3c.append(crestOf(T[e.side])); l3c.hidden = e.side == null;
      l3.className = `mh-l3 mh-l3--on mh-l3--${e.tone || 'n'}`; l3Left = (e.ms || 4200) / 1000;
    },
    /** kept for callers of the old flash: big word + sub line → event card */
    flash(kind, big, subTxt, ms = 3200) { api.event({ k: big, title: subTxt || '', tone: kind, ms }); },
    /**
     * Assistant whisper (advice) or a short note. Actions are buttons; the card closes on any action or after `ms`.
     * @param {{title?:string, text:string, actions?:{label:string, onClick:()=>void, pri?:boolean}[], ms?:number}} w
     */
    whisper(w) {
      wh.replaceChildren(); if (w.title) { const b = el('b', 'mh-wh__h'); b.append(el('i', 'mh-wh__i', '!'), el('span', null, w.title)); wh.append(b); }
      wh.append(el('p', null, w.text));
      if (w.actions && w.actions.length) { const a = el('div', 'mh-wh__a'); for (const x of w.actions) { const b = el('button', 'mx-btn' + (x.pri ? ' mx-btn--sec' : ' mx-btn--ghost'), x.label); b.type = 'button'; b.addEventListener('click', () => { api.whisperOff(); x.onClick && x.onClick(); }); a.append(b); } wh.append(a); }
      wh.classList.add('mh-wh--on'); whLeft = (w.ms || 12000) / 1000;
    },
    whisperOff() { wh.classList.remove('mh-wh--on'); whLeft = 0; },
    /**
     * Assistant suggestion bubble; null hides it. Rebuilt only when `key` changes, so a once-a-second refresh keeps focus.
     * @param {{key:string, title?:string, meta?:string, text:string, applyLabel?:string, applyTitle?:string, onApply?:()=>void, onClose?:()=>void}|null} t
     */
    tip(t) {
      if (!t) { if (tipKey !== null) { tipKey = null; tipEl.classList.remove('mh-tip--on'); tipEl.replaceChildren(); } return; }
      if (t.key === tipKey) return; tipKey = t.key;
      const hd = el('div', 'mh-tip__h'); hd.append(el('b', null, t.title || 'Yardımcı antrenör')); if (t.meta) hd.append(el('small', null, t.meta));
      const a = el('div', 'mh-tip__a');
      const ok = el('button', 'mx-btn mx-btn--pri mh-tip__ok', t.applyLabel || 'Uygula'); ok.type = 'button'; if (t.applyTitle) ok.title = t.applyTitle; ok.addEventListener('click', () => t.onApply && t.onApply());
      const x = el('button', 'mx-btn mx-btn--ghost mh-tip__x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Öneriyi kapat'); x.title = 'Öneriyi kapat'; x.addEventListener('click', () => t.onClose && t.onClose());
      a.append(ok, x); tipEl.replaceChildren(hd, el('p', 'mh-tip__t', t.text), a); tipEl.classList.add('mh-tip--on');
    },
    /** advance card timers by the screen's frame time (follows the match screen's clock, so frame-exact capture and pause keep cards on screen for the same match time) */
    update(dt) { if (l3Left > 0 && (l3Left -= dt) <= 0) l3.classList.remove('mh-l3--on'); if (whLeft > 0 && (whLeft -= dt) <= 0) api.whisperOff(); },
    /** short status note (sub queued, etc.): a whisper without actions */
    tick(min, txt) { api.whisper({ text: (min != null ? `${min}' ` : '') + txt, ms: 4000 }); },
    /**
     * Momentum chart: user's side up in --club-ui, the opponent down in grey; goal dots (çini for us, coral for them).
     * @param {{t:number, v:number}[]} series v from the home side's view @param {{t:number, side:number}[]} goals @param {number} span seconds
     * @param {string} [label] right-hand header ("X baskıda")
     */
    momentum(series, goals, span, label) {
      if (momA.textContent !== (label || '')) momA.textContent = label || '';
      const dpr = Math.min(2, (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)); const W = Math.max(60, momCv.clientWidth || 276), H = Math.max(20, momCv.clientHeight || 46);
      if (momCv.width !== Math.round(W * dpr) || momCv.height !== Math.round(H * dpr)) { momCv.width = Math.round(W * dpr); momCv.height = Math.round(H * dpr); }
      const g = momCv.getContext('2d'); if (!g) return; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const cs = getComputedStyle(root); const cu = cs.getPropertyValue('--club-ui').trim() || '#6E9BE6';
      const sg = us === 0 ? 1 : -1; const mid = H / 2; const X = (t) => Math.min(W, t / span * W); const Y = (v) => mid - v * sg * (mid - 3);
      g.fillStyle = 'rgba(233,240,238,.14)'; g.fillRect(0, mid, W, 1);
      if (series.length > 1) {
        for (const up of [true, false]) {
          g.beginPath(); g.moveTo(X(series[0].t), mid);
          for (let i = 0; i < series.length; i++) { const p = series[i]; const y = Y(p.v); const yy = up ? Math.min(mid, y) : Math.max(mid, y); if (i === 0) g.lineTo(X(p.t), yy); else { const q = series[i - 1]; const xm = (X(q.t) + X(p.t)) / 2; const yq = up ? Math.min(mid, Y(q.v)) : Math.max(mid, Y(q.v)); g.bezierCurveTo(xm, yq, xm, yy, X(p.t), yy); } }
          g.lineTo(X(series[series.length - 1].t), mid); g.closePath(); g.fillStyle = up ? cu : 'rgba(201,210,207,.55)'; g.globalAlpha = up ? 0.85 : 1; g.fill(); g.globalAlpha = 1;
        }
      }
      for (const e of goals) { const mine = e.side === us; g.fillStyle = mine ? '#38D3B7' : '#FF7D5E'; g.beginPath(); g.arc(X(e.t), mine ? 4 : H - 4, 3.2, 0, Math.PI * 2); g.fill(); }
      const ax = momAx.children; const end = Math.round(span / 60); if (ax[2] && ax[2].textContent !== `${end}'`) ax[2].textContent = `${end}'`; if (ax[1]) ax[1].textContent = `${Math.round(end / 2)}'`;
    },
    replay(on) { root.classList.toggle('mh--replay', !!on); },
    /** full time: the end card owns the stage, event cards and whispers go */
    ended(on) { root.classList.toggle('mh--ended', !!on); },
    skipping(on) { root.classList.toggle('mh--skip', !!on); },
    intro(on) { intro.classList.toggle('mh-intro--on', !!on); root.classList.toggle('mh--intro', !!on); },
    /** @param {{score:number[], kicks:number[][]}|null} P */
    pens(P) {
      if (!P) { pens.classList.remove('mh-pens--on'); return; }
      pens.classList.add('mh-pens--on'); const rows = pensRows(P.kicks); pens.replaceChildren();
      const hd = el('div', 'mh-pens__h', 'SERİ PENALTILAR'); pens.appendChild(hd);
      [o.home, o.away].forEach((TT, s) => { const r = el('div', 'mh-pens__r'); r.append(el('b', null, label(TT))); const d = el('span', 'mh-pens__d'); for (const k of rows[s]) d.append(el('i', `mh-pd mh-pd--${k}`)); r.append(d, el('b', 'mh-pens__s', String(P.score[s]))); pens.appendChild(r); });
    },
    /**
     * Broadcast period card over the pitch: 'ht' (İLK YARI), 'ft' (MAÇ SONU), 'et' (UZATMALAR) with the score; null hides it.
     * @param {'ht'|'ft'|'et'|null} kind @param {number[]} [score]
     */
    period(kind, score) {
      if (!kind) { per.classList.remove('mh-per--on'); return; }
      const en = globalThis.MJ_LANG === 'en'; const K = { ht: en ? 'HALF TIME' : 'İLK YARI SONUCU', ft: en ? 'FULL TIME' : 'MAÇ SONUCU', et: en ? 'EXTRA TIME' : 'UZATMALARA GİDİLİYOR' };
      const sc0 = score || [0, 0]; const row = el('div', 'mh-per__r');
      row.append(el('b', 'mh-per__t', label(T[0])), crestOf(T[0]), el('span', 'mh-per__s', `${sc0[0]}–${sc0[1]}`), crestOf(T[1]), el('b', 'mh-per__t', label(T[1])));
      const kids = [el('div', 'mh-per__k', K[kind] || String(kind)), row]; const lg = logoOf(26); if (lg) kids.unshift(lg);
      const fl = kind === 'ht' && B ? flav('ht') : kind === 'ft' && B ? flav('ft') : ''; if (fl) kids.push(el('p', 'mh-per__x', fl));
      per.replaceChildren(...kids); per.classList.add('mh-per--on');
    },
    /** the broadcast profile and today's conditions of this match (null without one) */
    broadcast: B, conditions: BC,
    destroy() { root.remove(); if (B) { clearActive(B); if (mxRoot) { for (const k of BC_ATTR) delete mxRoot.dataset[k]; } } },
  };
  api.possession(null); api.setPiece('');
  return api;
}

/**
 * Frame whose score and clock the HUD shows: the live frame during a replay (a replay of a goal must not
 * turn the score bug back), otherwise the frame on screen.
 * @param {{replay:any, frame:any}} D director @param {{frame?:any}|null} s sample on screen
 */
export function hudFrame(D, s) { return D.replay && D.frame ? D.frame : (s && s.frame) || null; }

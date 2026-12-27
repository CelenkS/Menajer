/**
 * Live match screen ("Canlı maç"): pitch canvas + HUD, a slim top bar, the match centre panel on the right (Kadro | İstatistik | Olaylar),
 * a commentary ticker under the pitch and grouped controls (playback | team | view | sound) along the bottom,
 * stadium sound and music, half/full-time hooks,
 * penalty shoot-out view, highlight modes with real build-up, goal replays, post-match reel.
 *
 * Route: register({ id:'live', path:'mac/:id/canli' }) (see studio/requests/t3.md from T5).
 * Programmatic: mountMatch(root, opts) → controller (used by the route and by tests/render/match-harness.html).
 * @module ui/screens/match
 */
import { createDirector, MODES, mountVeil } from '../../render/highlights.js';
import { createBoard2d } from '../../render/board2d.js';
import { createPitch } from '../../render/pitch.js';
import { createMatchView } from '../../render3d/view.js';
import { createMatchAdvisor } from '../../game/match-advice.js';
import { resolveKits, lookFor, setFaceSource } from '../../render/sprites.js';
import { createHud, hudFrame, clockText, addedText, momentumSeries, pendingReceiver, keyEvents, clubUi, statPairs, uniqueAbbrs, compLine } from '../../render/hud.js';
export { statPairs };
import { crest, faceImg, ovr } from '../ds/ui.js';
import { starsEl } from '../ds/stars.js';
import { lstar } from '../../render/palette.js';
import { displayNames } from '../../render/names.js';
import { NAMES_MODES, nextNames } from '../../render/carrier.js';
import { AN_OFF, AN_PRESET, AN_KEYS, AN_TR, HEAT_TR, toggleAn, kmText, mText } from '../../render/analysis.js';
import { lineFor, momentum } from '../../render/commentary.js';
import { wrapEngine } from '../../render/adapter.js';
import { buildReel, compactLog } from '../../render/replay.js';
import { tapeFromFrames } from '../../render/tape.js';
import { tifoLevel, planTifo } from '../../render/tifo.js';
import { createCeremony, introOn, flagAt } from '../../render/ceremony.js';
import { crestBitmap } from '../../render/crestbmp.js';
import { crowdKindOf } from '../../render/crowd.js';
import { ZOOMS } from '../../render/camera.js';
import * as SFX from '../../audio/sfx.js';
import * as MUS from '../../audio/music.js';
import { recordCommands, fastForward, tickOf, captureInputs, applyInputs, saveLive, loadLive, clearLive, matchesSetup, engineOf, resumable } from './match-resume.js';

const SPEEDS = [1, 2, 4, 8];
const SHOUT_TR = { encourage: 'Cesaretlendir', demand: 'Daha fazlasını iste', calm: 'Sakinleş', focus: 'Konsantre ol', press: 'Bastırın', tighten: 'Kapanın', attack: 'Hücuma çıkın', waste: 'Oyunu yavaşlat' };
const MENT = [[1, 'Çok savunma'], [2, 'Savunma'], [3, 'Dengeli'], [4, 'Hücum'], [5, 'Çok hücum']];

const LS = (k, d) => { try { const v = localStorage.getItem('menajer2_' + k); return v == null ? d : v; } catch (e) { return d; } };
const CAM_TR = { tv: 'Yayın', high: 'Geniş', near: 'Yakın', top: 'Taktik', end: 'Arka' };
/** line-up order as in a formation: keeper, back line (right to left), holding, centre, wide and attacking midfield, strikers */
const POS_RANK = { GK: 0, DR: 1, RB: 1, WBR: 2, DC: 3, CB: 3, DL: 5, LB: 5, WBL: 4, DM: 6, DMC: 6, MR: 7, MC: 8, CM: 8, ML: 9, AMR: 10, RW: 10, AMC: 11, AML: 12, LW: 12, ST: 13, FC: 13, CF: 13 };
function byLine(a, b) { const k = (p) => (p.gk ? 0 : POS_RANK[String(p.pos || p.slot || '').toUpperCase()] ?? 9); return (k(a) - k(b)) || ((a.num ?? 99) - (b.num ?? 99)); }
const LSset = (k, v) => { try { localStorage.setItem('menajer2_' + k, String(v)); } catch (e) { /* private */ } };
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') { for (const sk in v) { if (sk.startsWith('--')) e.style.setProperty(sk, v[sk]); else e.style[sk] = v[sk]; } } else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const SHOUT_CHIPS = ['press', 'calm', 'attack', 'waste'];
const CHIP_TR = { press: 'Baskı yap', calm: 'Sakin ol', attack: 'Hücum et', waste: 'Topu tut' };
const ADVICE = { tired: (n, c) => `${n} yoruldu, kondisyonu %${c}.`, booked: (n) => `${n} sarı kartlı, ikinci sarı riski var.`, injured: (n) => `${n} darbe aldı, zorlanıyor.`, duel: (n) => `${n} ikili mücadeleleri kaybediyor.` };
const svgI = (body, cls) => { const i = document.createElement('i'); i.className = 'mx-ic' + (cls ? ' ' + cls : ''); i.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`; return i; };
const IC = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>', pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="2.6"/>',
  sub: '<path d="M7 19V5M3.5 8.5 7 5l3.5 3.5M17 5v14M13.5 15.5 17 19l3.5-3.5"/>', tac: '<path d="M5 19 19 5M14 5h5v5"/><circle cx="6.5" cy="7" r="1.6"/><circle cx="16" cy="17" r="1.6"/>',
  cam: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5"/>', snd: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mus: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>', zoom: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M8 10.5h5M10.5 8v5"/>',
  side: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M14.5 4.5v15"/>', cube: '<path d="m12 3.5 7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="m4.5 7.7 7.5 4.3 7.5-4.3M12 12v8.5"/>',
  vcam: '<rect x="3.5" y="7" width="12" height="10" rx="1.6"/><path d="m15.5 10.5 5-3v9l-5-3"/>', shout: '<path d="M4 10v4h3l6 4V6L7 10z"/><path d="M16.5 9.5c1 .7 1.5 1.6 1.5 2.5s-.5 1.8-1.5 2.5"/>', end: '<path d="M5 5.5v13l7-6.5zM12 5.5v13l7-6.5z"/>',
  tag: '<rect x="3.5" y="7" width="17" height="10" rx="5"/><path d="M8 12h8"/>',
  board: '<rect x="3.5" y="4" width="7.5" height="7.5" rx="1.2"/><rect x="13" y="4" width="7.5" height="4.5" rx="1.2"/><rect x="13" y="10.5" width="7.5" height="9.5" rx="1.2"/><rect x="3.5" y="13.5" width="7.5" height="6.5" rx="1.2"/>',
  an: '<path d="M4 19.5h16"/><path d="M6 16l4.5-5 3.5 3 5-7"/><circle cx="10.5" cy="11" r="1.3"/><circle cx="14" cy="14" r="1.3"/>',
  ball: '<circle cx="12" cy="12" r="8"/><path d="m12 8 3.2 2.3-1.2 3.7h-4l-1.2-3.7z"/>', card: '<rect x="7" y="4.5" width="10" height="15" rx="1.5"/>',
};
const NAMES_TR = { none: 'Kapalı', carrier: 'Topu süren', near: 'Topun yakını', all: 'Tüm oyuncular' };

/** Is a sub legal to queue? (pure) */
export function canQueueSub(queue, subsLeft, outId, inId) {
  if (queue.length >= Math.min(3, subsLeft)) return false;
  return !queue.some((q) => q.out === outId || q.in === inId);
}

/**
 * Live league table: the standings before the match with the current score counted in (pure). Rows keep their fields;
 * `pos` is the live place, `pos0` the place before kick-off, `live` marks the two clubs of this match.
 * @param {{clubId:number, pos?:number, p?:number, w?:number, d?:number, l?:number, gf?:number, ga?:number, pts?:number}[]} rows
 * @param {number} homeId @param {number} awayId @param {number[]} score [home, away]
 */
export function liveTable(rows, homeId, awayId, score) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const [hg, ag] = score || [0, 0];
  const out = rows.map((r, i) => {
    const x = Object.assign({}, r, { pos0: r.pos ?? i + 1, live: r.clubId === homeId || r.clubId === awayId });
    const mine = r.clubId === homeId ? [hg, ag] : r.clubId === awayId ? [ag, hg] : null;
    if (mine) { const [f, a] = mine; x.p = (r.p || 0) + 1; x.gf = (r.gf || 0) + f; x.ga = (r.ga || 0) + a; x.w = (r.w || 0) + (f > a ? 1 : 0); x.d = (r.d || 0) + (f === a ? 1 : 0); x.l = (r.l || 0) + (f < a ? 1 : 0); x.pts = (r.pts || 0) + (f > a ? 3 : f === a ? 1 : 0); }
    return x;
  });
  out.sort((a, b) => (b.pts || 0) - (a.pts || 0) || ((b.gf || 0) - (b.ga || 0)) - ((a.gf || 0) - (a.ga || 0)) || (b.gf || 0) - (a.gf || 0) || a.pos0 - b.pos0);
  out.forEach((r, i) => { r.pos = i + 1; });
  return out;
}

/**
 * Mount the live match.
 * @param {HTMLElement} root
 * @param {{ match?:any, engine?:{createMatch:Function}, home:any, away:any, seed?:number, comp?:{name?:string, euro?:boolean, round?:string, ko?:boolean, pens?:boolean, et?:boolean, derby?:boolean},
 *   venue?:{stadium?:string, city?:string, seats?:number, attendance?:number, night?:boolean, atmo?:number, awayFill?:number}, userSide?:number, fav?:number,
 *   assets?:{sprites?:string, audio?:string}, director?:{fixedSegs?:number[][], compactReplay?:boolean}, mode?:string, speed?:number, autoplay?:boolean, lite?:boolean,
 *   resume?:{tick:number, cmds:any[]}, onCommand?:(log:any[])=>void,
 *   ceremony?:boolean, onHalfTime?:(ctl:any)=>Promise<void|false>|void|false, onFullTime?:(result:any, report:any)=>void, onLeave?:()=>void, openSheet?:(hash:string)=>void }} o
 */
export function mountMatch(root, o) {
  const userSide = o.userSide ?? 0; const venue = o.venue || {}; const comp = o.comp || {};
  const att = venue.attendance || 15000; const seats = venue.seats || Math.max(att, 20000);
  const match = o.match || wrapEngine(o.engine.createMatch({ home: o.home, away: o.away, seed: o.seed ?? 1, attendance: att, comp, pauseAtBreaks: true, ...(o.engineV ? { engineV: o.engineV } : {}) }), { home: o.home, away: o.away, attendance: att });
  const S = match.state; const teams = S.teams;
  // distinct abbreviations for the two clubs (two "WEA"s become "WBA" and "WWA"), used everywhere on this screen
  const AB = uniqueAbbrs(teams[0], teams[1]);
  const kits = resolveKits(teams[0], teams[1]);
  /** a club's crest for this screen's panels (home = 0 on the left everywhere, away = 1 on the right); a kit-colour
   *  disc when the crest cannot be drawn. Decorative: the club's name always sits next to it. */
  const crestEl = (i, size, cls) => { const T = teams[i] || {}; let c = null;
    try { c = crest({ name: T.name, colors: T.colors, abbr: T.abbr, short: T.short, design: T.design, founded: T.founded }, size); } catch (e) { c = null; }
    const k = /^#[0-9a-f]{3,8}$/i.test(String((kits[i] || {}).main || '')) ? kits[i].main : (i ? '#C9D2CF' : '#6E9BE6');
    return h('span', { class: 'mx-cr' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true', style: { '--k': k, '--s': size + 'px' } }, c || h('i', { class: 'mx-cr__sw' })); };
  const phone = matchMedia('(max-width: 760px), (max-height: 520px)').matches; const coarse = matchMedia('(pointer: coarse)').matches;
  const qual = LS('match_quality', 'auto');   // settings (T5): 'auto' | 'high' | 'low'
  const lite = o.lite ?? (qual === 'low' ? true : qual === 'high' ? false : phone && coarse);

  // ---------- layout ----------
  root.classList.add('mx'); root.replaceChildren();
  // the user's kit colour, lightened to read on the night glass; a white or pale kit falls back to the club colour (the
  // opponent's bars are pale grey)
  const uiCol = [kits[userSide].main, (teams[userSide].colors || [])[0], '#6E9BE6'].find((c) => c && lstar(c) < 82); const cUi = clubUi(uiCol);
  root.style.setProperty('--club-ui', cUi);
  const stage = h('div', { class: 'mx-stage' }); const cv = h('canvas', { class: 'mx-cv', 'aria-label': 'Maç sahası' }); stage.appendChild(cv);
  const ctl = h('div', { class: 'mx-ctl', role: 'toolbar', 'aria-label': 'Maç kontrolleri' });
  // match centre: one panel on the right (desktop; below the pitch on a phone) with the Kadro / İstatistik / Olaylar tabs
  const side = h('aside', { class: 'mx-side', 'aria-label': 'Maç merkezi' });
  // desktop: a slim top bar (score, clock, possession, match flow), the pitch, the match centre on the right and the
  // grouped controls along the bottom; nothing floats over the pitch
  const topbar = h('div', { class: 'mx-top' });
  root.append(topbar, stage, ctl, side);
  const desk = matchMedia('(min-width:1000px) and (min-height:521px)');
  const hud = createHud(stage, { home: teams[0], away: teams[1], comp, userSide, clubUi: cUi, crest: (T, size) => crest({ name: T.name, colors: T.colors, abbr: T.abbr, short: T.short, design: T.design, founded: T.founded }, size), venue: { stadium: venue.stadium, city: venue.city, attendance: att } });
  function placeHud() {
    const parts = ['.mh-bug', '.mh-bugsub', '.mh-mom'].map((q) => hud.root.querySelector(q) || topbar.querySelector(q)).filter(Boolean);
    hud.root.prepend(...parts);   // scoreboard sits on the pitch; the pitch runs full height (no top bar)
  }
  placeHud();

  // ---------- state ----------
  const TABS = [['squad', 'Kadro'], ['stats', 'İstatistik'], ['feed', 'Olaylar']];
  const tab0 = LS('match_tab', 'squad');
  const st = { speed: +(o.speed || LS('match_speed', 1)) || 1, mode: o.mode || LS('match_hl', 'full'), paused: o.autoplay === false, view: LS('match_view3', 'tv'), zoom: +LS('match_zoom', 1), names: NAMES_MODES.includes(LS('match_names3', 'near')) ? LS('match_names3', 'near') : 'near', tab: TABS.some(([k]) => k === tab0) ? tab0 : 'squad', side: false, subQ: [], ended: false, ht: false, destroyed: false, lastStatT: 0, feedN: 0, pickOut: null };
  // the match centre is open by default beside the pitch (K or "Panel" hides it); on a phone held upright it always sits
  // under the pitch, held sideways it slides in on demand
  st.side = !phone && LS('match_panel3', '1') === '1'; root.classList.toggle('mx--side', st.side);
  desk.addEventListener?.('change', () => { placeHud(); renderPane(); renderControls(); });
  st.an = Object.assign({}, AN_OFF); st.anView = null; st.lastOwner = null; st.anHeat = null; let anT = 0;
  // ---------- analysis view ("Analiz"): overlays on the pitch + a numbers panel; off by default, one tap on ----------
  const anPanel = h('div', { class: 'mx-an', hidden: true, role: 'region', 'aria-label': 'Analiz görünümü' }); stage.appendChild(anPanel);
  function setAn(next) {
    const was = st.an.on; st.an = next;
    // the 2D camera reads best for analysis; the saved camera choice is not changed
    if (next.on && !was && pitch.kind === '3d') { st.an3d = true; pitch.setKind('2d'); }   // the analysis overlays are drawn by the 2D view
    else if (!next.on && was && st.an3d) { st.an3d = false; pitch.setKind('3d'); }
    if (next.on && !was) { st.anView = [st.view, st.zoom]; st.view = 'top'; st.zoom = 0; pitch.setView('top'); pitch.setZoom(0); }
    else if (!next.on && was) { if (st.anView) { [st.view, st.zoom] = st.anView; pitch.setView(st.view); pitch.setZoom(st.zoom); } st.anView = null; }
    anPanel.hidden = !next.on; anT = 1; renderAn(); renderControls();
  }
  /** heat grid for the overlay, refreshed once a second: home, away or the last player on the ball */
  function anHeat() {
    const k = st.an.heat; if (!k || !match.heatOf) return null;
    if (k < 3) return { side: k - 1, g: match.heatOf(k - 1) };
    const id = st.lastOwner; if (id == null) return null; const inf = info(id); return inf ? { side: inf.side, g: match.heatOf({ id }) } : null;
  }
  /** one tap: control, lines, shape and speeds; on a phone-sized pitch the speed labels start off (too crowded) */
  function anPreset() { return Object.assign({}, AN_PRESET, stage.clientWidth < 900 ? { speed: false } : null); }
  function anOpts() { return st.an.on ? Object.assign({ heatGrid: st.anHeat }, st.an) : null; }
  function renderAn() {
    if (!st.an.on) return;
    const R = pitch.analysis(); const sp = statPairs(teams); const poss = sp.find((r) => r.k === 'poss');
    const ps = teams.map((T) => (T.stats || {}).passes || 0);
    const row = (label, a, b) => h('div', { class: 'mx-an__r' }, h('b', { style: { '--c': kits[0].main } }, a), h('small', null, label), h('b', { style: { '--c': kits[1].main } }, b));
    const sh = (i) => { const x = R && R.sides[i].shape; return x ? `${Math.round(x.w)} × ${Math.round(x.l)} m` : '–'; };
    const ln = (i) => { const x = R && R.sides[i].line; return x ? mText(x.h) : '–'; };
    const ctrl = R && R.control ? R.control.share.map((v) => `%${Math.round(v * 100)}`) : ['–', '–'];
    const chip = (k, label) => btn(label, () => setAn(toggleAn(st.an, k)), { on: k === 'heat' ? st.an.heat > 0 : st.an[k], cls: 'mx-chip', title: `${AN_TR[k]} (${Object.keys(AN_KEYS).find((c) => AN_KEYS[c] === k).toUpperCase()})` });
    anPanel.replaceChildren(
      h('div', { class: 'mx-an__h' }, h('span', null, 'Analiz'), h('span', { class: 'mx-an__t' }, h('i', { style: { background: kits[0].main } }), AB[0], ' – ', AB[1], h('i', { style: { background: kits[1].main } }))),
      row('Topa sahip olma', poss.fa, poss.fb), row('Pas', String(ps[0]), String(ps[1])), row('Alan kontrolü', ctrl[0], ctrl[1]),
      row('Şekil (en × boy)', sh(0), sh(1)), row('Savunma çizgisi', ln(0), ln(1)),
      h('div', { class: 'mx-an__c', role: 'group', 'aria-label': 'Katmanlar' }, chip('control', 'Alan'), chip('lines', 'Çizgi'), chip('shape', 'Şekil'), chip('trails', 'İz'), chip('speed', 'Hız'), chip('heat', st.an.heat ? `Isı: ${HEAT_TR[st.an.heat]}` : 'Isı')));
  }
  if (!MODES[st.mode]) st.mode = 'full'; if (!SPEEDS.includes(st.speed)) st.speed = 1;
  // display names: surname, or first initial where two team-mates share it (render/names.js)
  const disp = displayNames([...S.players, ...teams.flatMap((t, i) => (t.bench || []).map((q) => (q.side != null ? q : Object.assign({ side: i }, q))))]);
  const names = new Map(); const allRaw = () => (match.teams || []).flatMap((T) => [...(T.xi || []), ...(T.bench || [])]);
  const nameOf = (id) => { if (names.has(id)) return names.get(id); const p = S.players.find((q) => q.id === id) || teams.flatMap((t) => t.bench || []).find((q) => q.id === id) || allRaw().find((q) => q.id === id); const n = disp.get(id) || (p ? p.short || p.name : ''); if (p) names.set(id, n); return n; };
  const infoMap = new Map();
  const info = (id) => { let i = infoMap.get(id); if (!i) { const p = S.players.find((q) => q.id === id) || teams.flatMap((t) => t.bench || []).find((q) => q.id === id); if (!p) return null; i = { side: p.side, gk: !!p.gk, num: p.num, short: disp.get(p.id) || p.short, look: lookFor(p) }; infoMap.set(id, i); } return i; };
  const feed = []; // {min, txt, kind, side}
  // assistant's tactical reading of the match (game/match-advice.js): suggestions land in st.tips as kind 'tac'
  const engM = () => (match.raw && match.raw.match) || null;
  const TA = engM() && engM().teams ? createMatchAdvisor({ side: userSide, assistant: engM().teams[userSide]?.staff?.assistant }) : null; let taMin = -1;

  // ---------- director ----------
  const D = createDirector(match, Object.assign({}, o.director || {}, {
    mode: st.mode, speed: st.speed,
    onDisplay: (e, inf) => onEvent(e, inf),
    onPhase: (k) => onPhase(k),
  }));
  D.paused = st.paused;

  // ---------- pitch ----------
  // Tümü: the user's own 2D/3D choice. Genel özet / Önemli anlar: moments play in 3D (the roll between them is on the
  // live 2D board), unless the user picked a view by hand during this match (st.kindPin).
  function kindFor(m) { return m === 'full' || st.kindPin ? LS('match_render', '2d') : '3d'; }
  // 2D canvas view or the 3D view (setting menajer2_match_render '2d'|'3d'; 3D falls back to 2D without WebGL)
  const pitch = createMatchView(cv, {
    base: (o.assets && o.assets.sprites) || 'assets/sprites/', kits, view: st.view, zoom: st.zoom, lite, night: venue.night !== false, big: seats > 30000, city: (venue.city || '').toLocaleUpperCase('tr'), country: teams[0].country, seats, stadium: teams[0].design && teams[0].design.stadium,
    wet: hud.weather === 'heavyRain' ? 1 : hud.weather === 'rain' ? 0.6 : 0,   // rain on the 3D pitch: wet turf, mist, spray (render3d/pitch3d.js)
    crowd: { fill: Math.min(1, att / seats), awayFill: venue.awayFill ?? 0.6, hc: kits[0].main, hc2: kits[0].sec, ac: kits[1].main, ac2: kits[1].sec, atmo: venue.atmo ?? 0.7, name: teams[0].short },
  }, { create2d: createPitch, kind: o.render || kindFor(st.mode), onCanvas: (c) => { try { if (ro) { ro.disconnect(); ro.observe(c); } } catch (e) { /* not mounted yet */ } }, onKind: () => { try { renderControls(); } catch (e) { /* first call */ } } });

  // ---------- pre-match: choreography (card mosaics) and the ceremony ----------
  // settings (T5): menajer2_match_cere 'on'|'off', menajer2_match_flares 'on'|'off'
  const cereOn = o.ceremony !== false && !(o.resume && o.resume.tick > 0) && LS('match_cere', 'on') !== 'off' && !(o.match && o.match.state && o.match.state.t > 1);
  const tLevel = tifoLevel({ fill: Math.min(1, att / seats), seats, atmo: venue.atmo ?? 0.7, derby: !!comp.derby, final: /final/i.test(comp.round || ''), decider: !!comp.decider, ko: !!comp.ko });
  const clubWord = (T) => [T.short, T.name].filter(Boolean).sort((a, b) => a.length - b.length)[0] || '';
  const tPlan = planTifo({ level: tLevel, seed: o.seed ?? 1, home: { name: clubWord(teams[0]), city: venue.city }, derby: !!comp.derby });
  if (LS('match_flares', 'on') === 'off') tPlan.flares = false;
  const light = (c) => lstar(c) > 70; const acc3 = (k) => [k.main, k.sec, light(k.main) && light(k.sec) ? '#14191B' : '#F2F4F3'];
  let crestImg = null; const cer = cereOn ? createCeremony({ players: S.players.map((p) => ({ id: p.id, side: p.side, gk: !!p.gk, num: p.num })) }) : null;
  st.cer = cer ? { c: cer, t: 0, stage: 0, first: true } : null;
  (function loadCrest() {
    const done = () => { pitch.setTifo(tPlan, { home: acc3(kits[0]), away: acc3(kits[1]), crest: crestImg, t0: cer ? -cer.dur + 0.5 : 0.5, mainDelay: cer ? 4.2 : 0.8 }); if (!cer) pitch.dropTifo(24); };
    try {
      const n = crest({ name: teams[0].name, colors: teams[0].colors, abbr: teams[0].abbr, short: teams[0].short, design: teams[0].design, founded: teams[0].founded }, 256); const sv = n && (n.tagName === 'svg' ? n : n.querySelector && n.querySelector('svg'));
      if (!sv) { done(); return; } if (!sv.getAttribute('xmlns')) sv.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); sv.setAttribute('width', '256'); sv.setAttribute('height', '256');   // twice the largest on-screen size, so the flag's crest stays sharp
      crestBitmap(new XMLSerializer().serializeToString(sv), 256).then((cv) => { crestImg = cv; done(); }, () => done());   // lettering drawn with the page fonts (an <img> SVG cannot use them)
    } catch (e) { done(); }
  })();
  const skipCere = h('button', { type: 'button', class: 'mx-btn mx-cereskip', onclick: () => endCere() }, 'Seremoniyi geç');
  if (st.cer) { stage.appendChild(skipCere); root.classList.add('mx--cere'); }
  function endCere() {
    if (!st.cer) return; st.cer = null; skipCere.remove(); root.classList.remove('mx--cere'); SFX.ceremony('end'); introT = 0.9; pitch.dropTifo(22);
    crowdReact('kickoff', 52.5); if (tPlan.confetti) pitch.burst('confetti', 52.5, [kits[0].main, kits[0].sec]);
  }
  /** the reaction close-up after a goal or a big chance: a low touchline camera on the players by the box (stands only
   *  as the backdrop behind them), a slow push in and drift; never a shot of the empty stands */
  function cutShot(c, smp) { const side = c.x > 52.5 ? 1 : -1; const u = c.t / c.dur; const e = u * u * (3 - 2 * u);
    // aim at the players gathered near the moment (celebrating, reacting), locked when the cut starts so it does not wander
    const ps0 = (smp && smp.players) || []; const sc0 = c.by != null ? ps0.find((q) => q.id === c.by) : null;
    const dk = 1 - Math.exp(-Math.max(0, c.t - (c.lt ?? c.t)) * 2.2); c.lt = c.t;   // time-based, so slow devices follow just as well
    if (c.ax != null && sc0) { c.ax += (sc0.x - c.ax) * dk; c.ay += (sc0.y - c.ay) * dk; }   // drift after the scorer's celebration run
    if (c.ax == null) { const ps = ps0; const sc = sc0;   // a goal: around the scorer
      const ox = sc ? sc.x : c.x, oy = sc ? sc.y : (c.y ?? 34); let n = 0, sx = 0, sy = 0;
      for (const q of ps) { if (Math.hypot(q.x - ox, q.y - oy) < (sc ? 14 : 26)) { n++; sx += q.x; sy += q.y; } }
      c.ax = sc ? (ox * 2 + (n ? sx / n : ox)) / 3 : n >= 2 ? sx / n : c.x - side * 9; c.ay = sc ? (oy * 2 + (n ? sy / n : oy)) / 3 : n >= 2 ? sy / n : oy; }
    const lx = Math.max(6, Math.min(99, c.ax)), ly = Math.max(3, Math.min(64, c.ay));   // celebrations end at the corner flag: follow them there
    return { mode: 'tv', px: lx - side * (5 - e * 7), py: ly + 27, pz: 8.5, lx, ly, lz: 1.2, visW: 23 - e * 4, cy: 0.5 }; }
  /** one ceremony frame: the scripted line-up and camera; the match clock waits */
  function cereStep(dt) {
    const C = st.cer; C.t += dt; const t = C.t, cr = C.c;
    if (C.stage === 0) { C.stage = 1; SFX.ceremony('start'); }
    if (C.stage === 1 && t > 3.1) { C.stage = 2; SFX.ceremony('walk'); }
    if (C.stage === 2 && t > 7 && tPlan.flares) { C.stage = 3; pitch.burst('flare', null); }
    hud.intro(introOn(t));   // the presentation card, timed so it never sits over the centre-circle flag
    pitch.render({ s: cr.sample(t), t: t - cr.dur, track: D.track, info, jumped: C.first, names: 'none', cine: cr.shot(t), cere: { lights: cr.lights(t), flag: flagAt(t), crest: crestImg }, offi: { kind: 'cere', t } }, dt);
    C.first = false;
    if (t >= cr.dur) endCere();
  }

  // ---------- sound ----------
  SFX.init((o.assets && o.assets.audio) || 'assets/audio/');
  SFX.setVenue({ fill: Math.min(1, att / seats), awayFill: venue.awayFill ?? 0.5, atmo: venue.atmo ?? 0.7, derby: !!comp.derby }, { n: att, seats }, { fav: o.fav || 0 });
  MUS.duck(true);
  const crowdReact = (kind, x) => { for (const c of [pitch.crowd(), pitch.crowdNear()]) if (c && c.react) c.react(kind, { x }); };

  function onEvent(e, inf) {
    if (st.destroyed) return;
    const quiet = inf.skipped || st.speed >= 4 || D.skipping;
    // commentary
    const ln = lineFor(e, { name: nameOf, team: (s) => teams[s] && teams[s].short, score: S.score });
    if (ln) { feed.push({ min: e.min, txt: ln.txt, kind: ln.kind, side: e.side }); if (feed.length > 400) feed.shift(); if (st.tab === 'feed') renderFeed(true); }
    // sound + crowd
    const k = SFX.onEvent(e, { score: hudScore(e), minute: e.min, quiet, derby: !!comp.derby, attMood: 0.5, sideOf: (pid) => { const i = info(pid); return i ? i.side : 0; } });
    // the stands react whether or not the stadium sound is on (SFX returns nothing without audio)
    const ck = crowdKindOf(e, { sideOf: (pid) => { const i = info(pid); return i ? i.side : 0; } });
    if (ck && !inf.skipped) crowdReact(ck, e.x != null ? e.x : S.ball.x);
    // crowd cutaway: a goal (2.6 s) or a big chance (1.4 s) cuts to the stand behind that goal, at normal speed only
    if (!quiet && !D.replay && (e.type === 'goal' || ((ck === 'save' || ck === 'miss') && (e.xg || 0) > 0.3))) st.cut = { t: e.type === 'goal' ? -0.9 : -0.5, dur: e.type === 'goal' ? 2.6 : 1.4, x: e.x != null ? e.x : S.ball.x, y: e.y != null ? e.y : S.ball.y, by: e.by };
    // lower-third event cards, assistant whispers & camera
    // assistant advice: kept even when the moment itself is skipped (highlight modes); shown as a bubble and on the board
    if (e.type === 'advice' && e.side === userSide && !st.ended && ADVICE[e.reason]) addTip(e);
    if (TA && !st.ended) { const E = engM(); TA.observe(E); if (e.min !== taMin) { taMin = e.min; const a = TA.check(E); if (a) addTacTip(a); } }
    if (inf.skipped && !(e.type === 'sub' && D.mode === 'ext')) return;   // Genel özet: a substitution between moments is still shown as a band
    if (e.type === 'goal') { const how = e.how === 'pen' ? 'Penaltı' : e.how === 'header' ? 'Kafa vuruşu' : e.how === 'fk' ? 'Serbest vuruş' : e.how === 'long' ? 'Uzaktan şut' : '';
      hud.event({ k: 'Gol', title: `${nameOf(e.by)}${e.og ? ' (k.k.)' : ''}, ${e.min}'`, sub: [how, e.ast != null && !e.og ? `Asist: ${nameOf(e.ast)}` : ''].filter(Boolean).join(' · ') || `${teams[e.side].short}`, em: e.score ? `${e.score[0]}-${e.score[1]}` : '', side: e.side, tone: e.side === userSide ? 'goal' : 'goalop', ms: 6500 });
      pitch.shake(0.8); if (!e.og) celebE = e; }
    else if (e.type === 'card') hud.event(e.card === 'r' ? { k: 'Kırmızı kart', title: `${nameOf(e.pid)}, ${e.min}'`, sub: e.second ? 'İkinci sarıdan' : teams[e.side] ? teams[e.side].short : '', side: e.side, tone: 'red' } : { k: 'Sarı kart', title: `${nameOf(e.pid)}, ${e.min}'`, sub: teams[e.side] ? teams[e.side].short : '', side: e.side, tone: 'yellow', ms: 3000 });
    else if (e.type === 'penalty') hud.event({ k: 'Penaltı', title: teams[e.side].short, sub: 'Beyaz nokta', side: e.side, tone: 'pen', ms: 3200 });
    else if (e.type === 'offside') hud.event({ k: 'Ofsayt', title: nameOf(e.by), sub: teams[e.side] ? `${teams[e.side].short} · yardımcı hakem bayrak kaldırdı` : 'Yardımcı hakem bayrak kaldırdı', side: e.side, tone: 'n', ms: 2200 });
    else if (e.type === 'sub') hud.event({ k: 'Değişiklik', title: `${nameOf(e.in)} girdi`, sub: `${nameOf(e.out)} çıktı`, side: e.side, tone: 'sub', ms: 3200 });
    else if (e.type === 'post') { pitch.shake(0.35); hud.event({ k: e.bar ? 'Üst direk' : 'Direk', title: nameOf(e.by), sub: e.bar ? 'Top üst direkten döndü' : 'Top direkten döndü, gol değil', side: e.side, tone: 'n', ms: 2600 }); }
    else if (e.type === 'miss' && e.k !== 'block') { const near = e.ty != null && Math.abs(e.ty - 34) < 5.6 && (e.z == null || e.z < 3.4); const over = e.k === 'high' || e.z != null && e.z >= 2.44 && e.ty != null && Math.abs(e.ty - 34) < 3.66;
      hud.event({ k: over ? 'Üstten auta' : near ? 'Az farkla auta' : 'Auta çıktı', title: nameOf(e.by), sub: `${e.header ? 'Kafa vuruşu' : 'Şut'} kaleyi bulmadı · kale vuruşu`, side: e.side, tone: 'n', ms: 2200 }); }
    else if (e.type === 'save' && (e.hard || (e.xg || 0) > 0.08)) hud.event({ k: e.catch ? 'Kaleci tuttu' : 'Kurtarış', title: nameOf(e.by), sub: e.catch ? 'Top kalecide, gol değil' : e.kind === 'tip' ? 'Parmak uçlarıyla kornere' : 'Kaleci çeldi, gol değil', side: e.side, tone: 'n', ms: 2400 });
    if (e.type === 'restart') hud.setPiece(e.kind === 'corner' ? `Korner · ${teams[e.side].short}` : e.kind === 'freekick' ? `Serbest vuruş · ${teams[e.side].short}` : e.kind === 'penalty' ? `Penaltı · ${teams[e.side].short}` : e.kind === 'goalkick' ? `Kale vuruşu · ${teams[e.side].short}` : e.kind === 'throwin' ? `Taç · ${teams[e.side].short}` : '');
    else if (e.type === 'pass' || e.type === 'shot') hud.setPiece('');
    if (e.type === 'sub' || e.type === 'card' || e.type === 'injury') { renderPlayersSoon(); renderSquad(); }
  }
  const POS_TR = { GK: 'KL', DL: 'SLB', DR: 'SĞB', DC: 'STP', CB: 'STP', LB: 'SLB', RB: 'SĞB', WBL: 'SLKB', WBR: 'SĞKB', DM: 'DOS', DMC: 'DOS', MC: 'OS', CM: 'OS', ML: 'SLO', MR: 'SĞO', AMC: 'OOS', AML: 'SLK', AMR: 'SĞK', ST: 'SNT', FC: 'SNT', CF: 'SNT', LW: 'SLK', RW: 'SĞK' };
  const posTr = (x) => POS_TR[String(x || '').toUpperCase()] || String(x || '');
  /** start a substitution: the game's live tactics panel (subs tab), else the screen's own picker in the Kadro tab */
  function goSub(p, kind) {
    if (st.ended) return;
    if (o.openTactics) { if (p && kind === 'xi') st.pickOut = p.id; openTactics('subs'); return; }
    if (st.board) setBoard(false); setTab('players'); openSide(true); if (p) pickPlayer(p, kind);
  }
  /** "Kadro" tab: either team's XI in formation order (position, name, cards, condition, match rating), then the bench;
   *  a tap on one of ours starts a substitution with him. Rebuilt only when something on it changed (keeps focus). */
  function renderSquad(force) {
    if (st.tab !== 'squad') return;
    const sd = st.dockSide ?? userSide; const T = teams[sd]; const mine = sd === userSide; const can = mine && !st.ended;
    const onIds = new Set(S.players.filter((p) => p.side === sd).map((p) => p.id));
    const xi = S.players.filter((p) => p.side === sd).sort(byLine);
    const bench = (T.bench || []).filter((p) => !onIds.has(p.id));
    const maxS = T.maxSubs || 5; const left = T.subsLeft ?? maxS;
    const key = [sd, st.ended, left, st.subQ.map((q) => q.out + '>' + q.in).join(','), ...xi.map((p) => `${p.id}:${Math.round(p.cond ?? 100)}:${(p.rating || 6).toFixed(1)}:${p.card || ''}:${p.inj ? 1 : 0}`), ...bench.map((p) => p.id)].join('|');
    if (!force && key === st.squadKey && pane.firstChild) return; st.squadKey = key;
    const avg = xi.length ? xi.reduce((a, p) => a + (p.rating || 6), 0) / xi.length : 6;
    // the side's best match rating so far (only once someone stands out: 7,0 and up)
    const best = xi.reduce((a, p) => ((p.rating || 6) > (a ? a.rating || 6 : 0) ? p : a), null); const bestId = best && (best.rating || 6) >= 7 ? best.id : null;
    const row = (p, isBench) => {
      const cond = Math.max(0, Math.min(100, p.cond ?? 100)); const rt = p.rating || 6;
      const nm = p.name || nameOf(p.id);
      return h(can ? 'button' : 'div', { type: can ? 'button' : null, class: 'mx-sq__r' + (isBench ? ' is-bench' : '') + (p.id === bestId && !isBench ? ' is-best' : '') + (st.subQ.some((q) => q.out === p.id || q.in === p.id) ? ' is-q' : ''),
        title: can ? (isBench ? `${nm}: oyuna almak için önce çıkacak oyuncuyu seçin` : `${nm}: oyundan almak için tıklayın`) : nm,
        'aria-label': `${p.num != null ? p.num + ' ' : ''}${nm}, ${posTr(p.pos || p.slot || (p.gk ? 'GK' : ''))}${isBench ? `, yedek, kondisyon yüzde ${Math.round(cond)}` : `, kondisyon yüzde ${Math.round(cond)}, puan ${fmt1(rt)}`}${p.card === 'y' ? ', sarı kart' : p.card === 'r' ? ', kırmızı kart' : ''}`,
        onclick: can ? () => goSub(p, isBench ? 'bench' : 'xi') : null },
        h('span', { class: 'mx-sq__n' }, p.num != null ? p.num : ''),
        ((f) => (f ? h('span', { class: 'mx-sq__face' }, f) : null))(pface(p.id, 28, 'sq')),
        h('em', { class: 'mx-sq__ps' }, posTr(p.pos || p.slot || (p.gk ? 'GK' : ''))),
        h('span', { class: 'mx-sq__nm' }, h('span', null, nameOf(p.id) || p.short || p.name), cardIc(p), p.inj ? h('i', { class: 'mx-inj', 'aria-label': 'Sakat' }, '+') : null, p.id === bestId && !isBench ? h('small', { class: 'mx-sq__star', title: 'Takımın en iyisi', 'aria-label': 'takımın en iyisi' }, '★') : null),
        h('span', { class: 'mx-sq__c' + (cond < 62 ? ' lo' : cond < 78 ? ' mid' : ''), title: `Kondisyon %${Math.round(cond)}` }, h('i', { style: { width: `${cond}%` } }), h('small', null, `%${Math.round(cond)}`)),
        isBench ? ((pv) => pv && pv.ovr != null ? h('b', { class: 'mx-sq__rt is-ov', title: `Güç ${pv.ovr}` }, String(pv.ovr)) : h('span', { class: 'mx-sq__rt is-na' }, '–'))(pvOf(p.id)) : h('b', { class: 'mx-sq__rt' + (rt >= 7.5 ? ' hi' : rt < 6 ? ' lo' : '') }, fmt1(rt)));
    };
    const q = st.subQ.length ? h('div', { class: 'mx-q' }, h('ol', null, st.subQ.map((s) => h('li', null, `${nameOf(s.out)} çıkıyor, ${nameOf(s.in)} giriyor`))), h('small', null, 'Top oyun dışına çıktığında yapılacak.')) : null;
    pane.replaceChildren(...[
      h('div', { class: 'mx-sq__teams', role: 'group', 'aria-label': 'Takım seç' }, [0, 1].map((x) => h('button', { type: 'button', 'aria-pressed': String(x === sd), class: 'mx-sq__tm' + (x === sd ? ' is-on' : ''), onclick: () => { st.dockSide = x; renderSquad(true); } },
        crestEl(x, 24), h('span', null, teams[x].short || AB[x]), x === userSide ? h('small', null, 'Senin takımın') : h('small', null, x ? 'Deplasman' : 'Ev sahibi')))),
      h('div', { class: 'mx-sq__sum' }, h('span', null, 'Ortalama puan ', h('b', null, fmt1(avg))), mine ? h('span', null, 'Değişiklik ', h('b', null, `${maxS - left} / ${maxS}`)) : null),
      q,
      h('div', { class: 'mx-sq__h', 'aria-hidden': 'true' }, h('span', null, 'İlk 11'), h('span', null, 'Kondisyon'), h('span', null, 'Puan')),
      h('div', { class: 'mx-sq__list' + (pvOf(xi[0] && xi[0].id) ? ' has-face' : '') }, xi.map((p) => row(p, false))),
      bench.length ? h('div', { class: 'mx-sq__h', 'aria-hidden': 'true' }, h('span', null, mine ? `Yedekler (${left} değişiklik hakkı)` : 'Yedekler'), h('span', null, 'Kondisyon'), h('span', null, pvOf(bench[0].id) ? 'Güç' : '')) : null,
      bench.length ? h('div', { class: 'mx-sq__list' + (pvOf(bench[0].id) ? ' has-face' : '') }, bench.map((p) => row(p, true))) : null,
      can ? h('div', { class: 'mx-sq__f' }, btn('Değişiklik yap', () => goSub(), { cls: 'mx-btn--pri', title: 'Oyuncu değişikliği (S)', disabled: !left })) : null].filter(Boolean));
  }
    const hudScore = (e) => (e.type === 'goal' && e.score ? e.score : S.score);

  async function onPhase(k) {
    if (st.destroyed) return;
    if (k === 'replay') { hud.replay(true); renderControls(); return; }
    if (k === 'replayEnd') { hud.replay(false); renderControls(); return; }
    if (k === 'ht') {
      st.ht = true; SFX.setAmb(0.05); renderControls();
      flushSubs(true);
      let held = false; if (o.onHalfTime) { try { held = (await o.onHalfTime(ctl$)) !== false; } catch (err) { console.error(err); } }
      if (!held) await new Promise((res) => { const b = h('button', { class: 'mx-btn mx-btn--pri mx-resume', onclick: () => { b.remove(); res(); } }, 'İkinci yarıya başla'); stage.appendChild(b); b.focus(); });
      if (st.destroyed) return; st.ht = false; D.resume(); renderControls();
      return;
    }
    if (k === 'ft') return endMatch();
  }

  // ---------- "Pano": panels in place of the pitch while the match plays on ----------
  // The canvas is hidden and not drawn while the board is open (the director keeps stepping the match); the panels are
  // rebuilt at most once a second, from the same tick as the side panel. Styles: src/ui/css/fm-match.css (.mx-board, .mx-bp*).
  const board = h('div', { class: 'mx-board', hidden: true, role: 'region', 'aria-label': 'Maç panosu' });
  root.append(board);
  const veil = mountVeil(root);   // highlight transitions: dip / wipe over the stage and the board, the minute card after a jump
  st.board = false; st.boardJump = false; st.tips = [];
  const boardSrc = o.board || {};
  const COL = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? String(c) : d);
  const inkOn = (c) => (lstar(c) > 62 ? '#14191B' : '#F2F4F3');
  /** our side in the club colour, the opponent in pale grey (as in the momentum chart) */
  const sideCol = (sd) => (sd === userSide ? 'var(--club-ui,#6E9BE6)' : '#C9D2CF');
  const fmt1 = (v) => (+v).toFixed(1).replace('.', ',');
  const BP = {};
  const panel = (k, cls, title) => {
    const ttl = h('h3', { class: 'mx-bp__t' }, title); const body = h('div', { class: 'mx-bp__b' });
    const el = h('section', { class: `mx-bp mx-bp--${cls}`, 'aria-label': title }, h('header', { class: 'mx-bp__h' }, ttl), body);
    BP[k] = { el, body, ttl, key: null }; return el;
  };
  // the live 2D pitch: moving discs (shirt numbers, ball carrier ringed), drawn every frame while the board is open
  const liveCv = h('canvas', { class: 'mx-live__cv', role: 'img', 'aria-label': 'Canlı 2D saha: oyuncular ve top' });
  const liveCap = h('p', { class: 'mx-live__cap', 'aria-live': 'polite' });
  const liveKey = h('div', { class: 'mx-live__key' },
    h('span', null, h('i', { style: { background: COL(kits[0].main, '#6E9BE6'), boxShadow: `0 0 0 2px ${COL(kits[0].sec, '#fff')}` } }), teams[0].short || AB[0]),
    h('span', null, h('i', { style: { background: COL(kits[1].main, '#C9D2CF'), boxShadow: `0 0 0 2px ${COL(kits[1].sec, '#fff')}` } }), teams[1].short || AB[1]),
    h('span', null, h('i', { class: 'mx-live__own' }), 'Topa sahip oyuncu'));
  // overlays on the pitch: the last key moment (top right, for a few match minutes) and the colour key (bottom right)
  const liveToast = h('p', { class: 'mx-live__toast', hidden: true, 'aria-hidden': 'true' });
  const live = h('section', { class: 'mx-bp mx-bp--live', 'aria-label': 'Canlı 2D saha' }, h('div', { class: 'mx-live' }, liveCv, liveCap, liveToast, liveKey));
  const infoById = new Map();
  const b2 = createBoard2d(liveCv, { kits, info: (id) => { let r = infoById.get(id); if (!r) { const p = S.players.find((q) => q.id === id); if (!p) return null; r = { num: p.num, gk: !!p.gk, side: p.side, name: nameOf(id) || p.short || p.name }; infoById.set(id, r); } return r; } });
  let liveRaf = 0; const liveRo = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!liveRaf) liveRaf = requestAnimationFrame(() => { liveRaf = 0; b2.resize(); }); }) : null; if (liveRo) liveRo.observe(liveCv);
  // the board's scoreboard: crests, names, score, clock and period, the scorers under each club (always on top)
  const SB = scoreboardEl();
  // the match's story under the scoreboard: momentum columns on a minute axis with the goals, cards and substitutions
  const bFlow = h('section', { class: 'mx-bflow', 'aria-label': 'Oyunun akışı ve önemli anlar' });
  // Layout (PLAN: home on the left, away on the right in every panel). Wide board: the home side's column on the left
  // of the pitch, the away side's on the right, both full height; scoreboard, flow strip and the live pitch in the
  // middle, the match stats and a tabbed box (events, average positions, live table, live scores) under the pitch.
  // Narrow board: one scrolling column, the two team lists behind a crest switch. Every panel scrolls inside itself.
  const teamPanel = (sd) => {
    const head = h('header', { class: 'mx-tlh' }); const body = h('div', { class: 'mx-bp__b mx-tl' });
    const el = h('section', { class: `mx-bp mx-bp--tm mx-bp--tm-${sd ? 'a' : 'h'}` + (sd === userSide ? ' is-me' : ''), 'aria-label': teams[sd].short || teams[sd].name, style: { '--k': COL(kits[sd].main, sd ? '#C9D2CF' : '#6E9BE6') } }, head, body);
    BP['t' + sd] = { el, head, body, key: null }; return el;
  };
  const bTc = [0, 1].map((sd) => h('div', { class: `mx-board__tc mx-board__tc--${sd ? 'a' : 'h'}` }, teamPanel(sd)));
  st.bTeam = userSide;
  const bTsw = h('div', { class: 'mx-board__tsw', role: 'group', 'aria-label': 'Takım seç' });
  const bTeams = h('div', { class: 'mx-board__teams' }, bTsw, ...bTc);
  panel('tip', 'tip', 'Yardımcı önerileri');   // our column's top (wide) or above the team lists (narrow), see fitBoard
  const stP = panel('st', 'st', 'Maç istatistikleri');
  const LOWT = [['ev', 'Maçta olanlar', 'Olaylar'], ['pos', 'Ortalama konumlar', 'Konumlar'], ['tbl', 'Canlı puan durumu', 'Puan durumu'], ['sc', 'Canlı skorlar', 'Skorlar']];
  LOWT.forEach(([k, t]) => panel(k, k, t));
  st.bLow = LS('match_btab', 'ev');
  const bLowTabs = h('div', { class: 'mx-board__tabs', role: 'tablist', 'aria-label': 'Maç ayrıntıları' });
  const bLow = h('div', { class: 'mx-board__low' }, bLowTabs, ...LOWT.map(([k]) => BP[k].el));
  board.append(SB.el, bFlow, live, bTeams, stP, bLow);
  BP.tbl.el.hidden = true; BP.sc.el.hidden = true;
  /** the tabs over the box under the pitch: only the panels that have something (table and scores need game data) */
  function renderLowTabs() {
    const avail = LOWT.filter(([k]) => !BP[k].el.hidden); if (!avail.some(([k]) => k === st.bLow)) st.bLow = 'ev';
    const key = avail.map(([k]) => k).join(',') + '|' + st.bLow; if (key === bLowTabs.dataset.k) return; bLowTabs.dataset.k = key;
    bLowTabs.replaceChildren(...avail.map(([k, , l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === st.bLow), class: 'mx-btab' + (k === st.bLow ? ' is-on' : ''), onclick: () => { st.bLow = k; LSset('match_btab', k); renderLowTabs(); } }, l)));
    for (const [k] of LOWT) BP[k].el.classList.toggle('is-off', k !== st.bLow);
  }
  /** narrow board: which side's list shows (ours first) */
  function renderTeamSwitch() {
    bTsw.replaceChildren(...[0, 1].map((x) => h('button', { type: 'button', 'aria-pressed': String(x === st.bTeam), class: 'mx-tsw' + (x === st.bTeam ? ' is-on' : ''), onclick: () => { st.bTeam = x; renderTeamSwitch(); } },
      crestEl(x, 24), h('span', null, h('b', null, teams[x].short || AB[x]), h('small', null, x === userSide ? 'Senin takımın' : x ? 'Deplasman' : 'Ev sahibi')))));
    bTc.forEach((c, i) => c.classList.toggle('is-off', i !== st.bTeam));
  }
  renderTeamSwitch();
  /** one side's column: crest header with the average rating (and our substitutions), the XI in formation order with
   *  condition and live rating, the bench; rebuilt only when something on it changed (keeps focus on a row) */
  function renderTeamCol(sd) {
    const P = BP['t' + sd]; const T = teams[sd]; const mine = sd === userSide; const can = mine && !st.ended;
    const onIds = new Set(S.players.filter((p) => p.side === sd).map((p) => p.id));
    const xi = S.players.filter((p) => p.side === sd).sort(byLine); const bench = (T.bench || []).filter((p) => !onIds.has(p.id));
    const maxS = T.maxSubs || 5; const left = T.subsLeft ?? maxS;
    const best = S.players.reduce((a, p) => ((p.rating || 6) > (a ? a.rating || 6 : 0) ? p : a), null); const bestId = best && (best.rating || 6) >= 7 ? best.id : null;
    const key = [st.ended, left, bestId, st.subQ.map((q) => q.out + '>' + q.in).join(','), ...xi.map((p) => `${p.id}:${Math.round(p.cond ?? 100)}:${(p.rating || 6).toFixed(1)}:${p.card || ''}:${p.inj ? 1 : 0}`), ...bench.map((p) => p.id)].join('|');
    if (key === P.key) return; P.key = key;
    const avg = xi.length ? xi.reduce((a, p) => a + (p.rating || 6), 0) / xi.length : 6;
    P.head.replaceChildren(crestEl(sd, 38),
      h('div', { class: 'mx-tlh__t' }, h('b', { title: T.name }, T.short || T.name), h('small', null, [sd ? 'Deplasman' : 'Ev sahibi', mine ? 'Senin takımın' : null].filter(Boolean).join(' · '))),
      h('div', { class: 'mx-tlh__k' }, h('small', null, 'Ort. puan'), h('b', null, fmt1(avg)), mine ? h('small', { title: 'Yapılan değişiklik / hak' }, `Değ. ${maxS - left}/${maxS}`) : null));
    const hasF = !!pvOf(xi[0] && xi[0].id);   // faces need the game's player data (not in the dev harness)
    const row = (p, isBench) => {
      const cond = Math.max(0, Math.min(100, p.cond ?? 100)); const rt = p.rating || 6; const nm = p.name || nameOf(p.id); const pos = posTr(p.pos || p.slot || (p.gk ? 'GK' : ''));
      const pv = isBench ? pvOf(p.id) : null;
      return h(can ? 'button' : 'div', { type: can ? 'button' : null, class: 'mx-tl__r' + (isBench ? ' is-bench' : '') + (p.id === bestId ? ' is-best' : '') + (st.subQ.some((q) => q.out === p.id || q.in === p.id) ? ' is-q' : ''),
        title: can ? (isBench ? `${nm}: oyuna almak için önce çıkacak oyuncuyu seçin` : `${nm}: oyundan almak için tıklayın`) : nm,
        'aria-label': `${p.num != null ? p.num + ' ' : ''}${nm}, ${pos}${isBench ? ', yedek' : `, kondisyon yüzde ${Math.round(cond)}, puan ${fmt1(rt)}`}${p.card === 'y' ? ', sarı kart' : p.card === 'r' ? ', kırmızı kart' : ''}${p.id === bestId ? ', maçın en iyisi' : ''}`,
        onclick: can ? () => goSub(p, isBench ? 'bench' : 'xi') : null },
        hasF ? pfNum(p, 'tl') : h('span', { class: 'mx-tl__n' }, p.num != null ? p.num : ''), h('em', { class: 'mx-tl__ps' }, pos),
        h('span', { class: 'mx-tl__nm' }, h('span', null, nameOf(p.id) || p.short || p.name), cardIc(p), p.inj ? h('i', { class: 'mx-inj', 'aria-label': 'Sakat' }, '+') : null, p.id === bestId && !hasF ? h('small', { class: 'mx-sq__star', 'aria-hidden': 'true' }, '★') : null),   // with faces the best one's portrait is ringed instead
        h('span', { class: 'mx-tl__c' + (cond < 62 ? ' lo' : cond < 78 ? ' mid' : ''), title: `Kondisyon %${Math.round(cond)}` }, h('i', { style: { width: `${cond}%` } })),
        isBench ? (pv && pv.ovr != null ? h('b', { class: 'mx-sq__rt is-ov', title: `Güç ${pv.ovr}` }, String(pv.ovr)) : h('span', { class: 'mx-sq__rt is-na' }, '–')) : h('b', { class: 'mx-sq__rt' + (rt >= 7.5 ? ' hi' : rt < 6 ? ' lo' : '') }, fmt1(rt)));
    };
    P.body.replaceChildren(...[
      h('div', { class: 'mx-tl__h', 'aria-hidden': 'true' }, h('span', null, 'İlk 11'), h('span', null, 'Kond.'), h('span', null, 'Puan')),
      h('div', { class: 'mx-tl__l' + (hasF ? ' has-face' : '') }, xi.map((p) => row(p, false))),
      bench.length ? h('div', { class: 'mx-tl__h', 'aria-hidden': 'true' }, h('span', null, mine ? `Yedekler · ${left} hak` : 'Yedekler'), h('span', null, ''), h('span', null, pvOf(bench[0].id) ? 'Güç' : '')) : null,
      bench.length ? h('div', { class: 'mx-tl__l' + (hasF ? ' has-face' : '') }, bench.map((p) => row(p, true))) : null,
      can ? h('div', { class: 'mx-tl__f' }, btn('Değişiklik yap', () => goSub(), { cls: 'mx-btn--pri', title: 'Oyuncu değişikliği (S)', disabled: !left })) : null].filter(Boolean));
  }
  /** wide board: the two team columns flank the middle, the match centre on the right is hidden (the columns show the
   *  same squads), the pitch is sized to the box it has */
  function fitBoard() {
    if (!st.board) return;
    const wide = root.clientWidth >= 1000 && innerHeight > 520 && board.clientHeight >= 480;
    board.classList.toggle('is-grid', wide); root.classList.toggle('mx--bgrid', wide);
    const tipTo = (box, before) => { if (BP.tip.el.parentNode !== box || BP.tip.el.nextSibling !== before) box.insertBefore(BP.tip.el, before); };
    if (wide) tipTo(bTc[userSide], BP['t' + userSide].el); else tipTo(bTeams, bTsw);
    fitLive();
  }
  /** the live pitch fills the middle box */
  function fitLive() {
    const lv = live.firstChild;
    if (!board.classList.contains('is-grid')) { lv.style.removeProperty('width'); lv.style.removeProperty('height'); return; }
    const cw = live.clientWidth, ch = live.clientHeight; if (!cw || !ch) return;
    // the live pitch fills the whole middle box (board2d stretches the pitch to it, within a cap)
    const w = Math.max(120, Math.floor(cw)); const hh = Math.max(80, Math.floor(ch));
    if (lv.style.width !== w + 'px' || lv.style.height !== hh + 'px') { lv.style.width = w + 'px'; lv.style.height = hh + 'px'; }
  }
  // fitted on the next frame: changing the grid inside the observer's own callback would loop ("ResizeObserver loop")
  let fitRaf = 0; const boardRo = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (!fitRaf) fitRaf = requestAnimationFrame(() => { fitRaf = 0; fitBoard(); }); }) : null; if (boardRo) { boardRo.observe(board); boardRo.observe(live); }
  function setBoard(on, keep, auto) {
    if (!!on === st.board) return;
    st.board = !!on; root.classList.toggle('mx--board', st.board); board.hidden = !st.board; infoById.clear(); b2.clearTrail();
    if (!st.board) root.classList.remove('mx--bgrid');
    root.classList.toggle('mx--boardauto', st.board && !!auto); D.board = st.board;
    // a hand toggle in a highlight mode holds until the screen's own stage changes (next moment or next roll)
    if (!auto && D.stage) st.boardHold = D.stage;
    if (!keep) LSset('match_board', st.board ? '1' : '0');
    if (st.board) { renderBoard(); fitBoard(); requestAnimationFrame(() => fitBoard()); } else st.boardJump = true;   // the camera snaps back to play instead of sweeping across
    renderTip(); renderControls();
  }
  const cardIc = (p) => (p.card === 'y' ? h('i', { class: 'mx-card mx-card--y', 'aria-label': 'Sarı kart' }) : p.card === 'r' ? h('i', { class: 'mx-card mx-card--r', 'aria-label': 'Kırmızı kart' }) : null);
  /** shots, shots on target, xG (when the engine counts it), corners, possession: value, split bar, value */
  function statBars(sp) {
    const hasXg = teams.some((T) => (T.stats || {}).xg != null);
    const keys = ['poss', 'shots', 'sot', hasXg ? 'xg' : null, 'big', 'passPct', 'corners', 'fouls', 'offsides', 'saves', 'yel', 'red'].filter(Boolean);
    const km = [0, 1].map((i) => (D.run && D.run.team ? D.run.team(i) : 0));
    const kmRow = km[0] > 50 || km[1] > 50 ? h('div', { class: 'mx-sb__r' }, h('small', null, 'Koşu mesafesi'), h('b', null, kmText(km[0])), h('span', { class: 'mx-sb__bar', 'aria-hidden': 'true' }, h('span', null, h('i', { style: { width: `${km[0] / (km[0] + km[1] || 1) * 100}%`, background: sideCol(0) } })), h('span', null, h('i', { style: { width: `${km[1] / (km[0] + km[1] || 1) * 100}%`, background: sideCol(1) } }))), h('b', null, kmText(km[1]))) : null;
    // the side ahead on a stat reads brighter (its number bold, its bar solid); fouls, offsides and cards are not a lead
    const NOLEAD = new Set(['fouls', 'offsides', 'yel', 'red']);
    return h('div', { class: 'mx-sb' },
      h('div', { class: 'mx-sb__hd' }, h('b', { class: 'is-h' + (userSide === 0 ? ' is-me' : '') }, crestEl(0, 22), h('span', null, teams[0].short || AB[0])), h('b', { class: 'is-a' + (userSide === 1 ? ' is-me' : '') }, h('span', null, teams[1].short || AB[1]), crestEl(1, 22))),
      keys.map((k) => { const r = sp.find((x) => x.k === k); if (!r) return null; const a = +r.a || 0, b = +r.b || 0, t = a + b;
        if ((k === 'yel' || k === 'red') && !t) return null;   // no cards yet: no row
        const lead = NOLEAD.has(k) || a === b ? -1 : a > b ? 0 : 1;
        return h('div', { class: 'mx-sb__r' + (lead === 0 ? ' is-l0' : lead === 1 ? ' is-l1' : '') + (NOLEAD.has(k) ? ' is-neg' : '') }, h('small', null, k === 'xg' ? 'xG (gol beklentisi)' : r.label), h('b', null, r.fa),
          h('span', { class: 'mx-sb__bar', 'aria-hidden': 'true' }, h('span', null, h('i', { style: { width: `${t ? a / t * 100 : 0}%`, background: sideCol(0) } })), h('span', null, h('i', { style: { width: `${t ? b / t * 100 : 0}%`, background: sideCol(1) } }))),
          h('b', null, r.fb)); }), kmRow);
  }
  function eventsEl(vt) {
    const evs = keyEvents(D.events, vt).slice(-30).reverse();
    BP.ev.el.classList.toggle('is-empty', !evs.length);
    if (!evs.length) return h('p', { class: 'mx-bp__empty mx-bp__empty--row' }, svgI(IC.ball), h('span', null, 'Henüz gol, kart ya da değişiklik yok.', h('small', null, 'Önemli anlar burada dakikasıyla listelenir.')));
    const ic = (e) => e.type === 'goal' ? svgI(IC.ball) : e.type === 'card' ? svgI(IC.card, e.card === 'r' ? 'mx-ic--r' : 'mx-ic--y') : svgI(IC.sub);
    const tx = (e) => e.type === 'goal' ? `${nameOf(e.by)}${e.og ? ' (k.k.)' : e.ast != null ? `, asist ${nameOf(e.ast)}` : ''}${e.score ? ` (${e.score[0]}-${e.score[1]})` : ''}` : e.type === 'card' ? `${nameOf(e.pid)}, ${e.card === 'r' ? 'kırmızı kart' : 'sarı kart'}` : `${nameOf(e.in)} girdi, ${nameOf(e.out)} çıktı`;
    // a central minute line: the home side's moments to its left, the away side's to its right (as on the scoreboard)
    return h('ol', { class: 'mx-evb' }, evs.map((e) => h('li', { class: 'mx-evb__e ' + (e.side === 1 ? 'is-a' : 'is-h') + ' is-' + e.type, title: teams[e.side]?.short || '' },
      h('b', { class: 'mx-evb__m' }, `${e.min}'`), h('span', { class: 'mx-evb__x' }, faceCr(e, 18), ic(e), h('span', { class: 'mx-evb__t' }, tx(e))))));
  }
  /** a player's average spot from his live heat grid (12 × 8, attacking frame), on the board's horizontal pitch */
  function avgPos(p) {
    const g = match.heatOf ? match.heatOf({ id: p.id }) : null; if (!g) return null;
    let n = 0, x = 0, y = 0; for (let i = 0; i < g.length; i++) { const v = g[i]; if (!v) continue; n += v; x += v * ((i % 12) + 0.5) / 12 * 105; y += v * (Math.floor(i / 12) + 0.5) / 8 * 68; }
    if (n < 3) return null; x /= n; y /= n; return p.side === 1 ? [105 - x, 68 - y] : [x, y];
  }
  function posEl(sp) {
    let dots = '', n = 0;
    for (const p of S.players) { const a = avgPos(p); if (!a) continue; n++; const kit = kits[p.side]; const c = COL(p.gk ? kit.gk : kit.main, '#6E9BE6');
      dots += `<g transform="translate(${a[0].toFixed(1)} ${a[1].toFixed(1)})"><circle r="3.3" fill="${c}" stroke="${COL(p.gk ? '#14191B' : kit.sec, '#FFFFFF')}" stroke-width=".6"/><text y="1.35" text-anchor="middle" font-size="3.6" font-weight="800" fill="${inkOn(c)}">${Number.isFinite(+p.num) ? +p.num : ''}</text></g>`; }
    const pv = h('div', { class: 'mx-ap' });
    pv.innerHTML = `<svg viewBox="-2 -2 109 72" role="img" aria-label="Ortalama konumlar"><g class="mx-ap__ln" fill="none"><rect x="0" y="0" width="105" height="68"/><path d="M52.5 0v68"/><circle cx="52.5" cy="34" r="9.15"/><rect x="0" y="13.84" width="16.5" height="40.32"/><rect x="88.5" y="13.84" width="16.5" height="40.32"/><rect x="0" y="24.84" width="5.5" height="18.32"/><rect x="99.5" y="24.84" width="5.5" height="18.32"/></g>${dots}</svg>`;
    const leg = h('div', { class: 'mx-ap__leg' }, h('span', null, h('i', { style: { background: COL(kits[0].main, '#6E9BE6') } }), `${AB[0]} →`), h('span', null, `← ${AB[1]}`, h('i', { style: { background: COL(kits[1].main, '#C9D2CF') } })));
    return h('div', { class: 'mx-pos' }, h('div', { class: 'mx-pos__m' }, pv, n ? leg : h('p', { class: 'mx-bp__empty' }, 'Konum verisi birikiyor, birkaç dakika içinde görünür.')));
  }
  /** the whole live table with crests; the box scrolls (our row is brought into view the first time) */
  function tableEl(rows) {
    const me = teams[userSide].id;
    return h('table', { class: 'mx-lt' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, ''), h('th', { class: 'l', colspan: '2' }, 'Takım'), h('th', null, 'O'), h('th', null, 'AV'), h('th', null, 'P'))),
      h('tbody', null, rows.map((r) => { const mv = r.pos0 - r.pos; const nm = (r.club && (r.club.short || r.club.name)) || '';
        return h('tr', { class: (r.live ? 'is-live' : '') + (r.clubId === me ? ' is-me' : '') },
          h('td', null, String(r.pos)), h('td', { class: 'mv' + (mv > 0 ? ' up' : mv < 0 ? ' dn' : ''), 'aria-label': mv ? `${Math.abs(mv)} sıra ${mv > 0 ? 'yukarı' : 'aşağı'}` : null }, mv > 0 ? '▲' : mv < 0 ? '▼' : ''),
          h('td', { class: 'cr', 'aria-hidden': 'true' }, r.club ? crest(r.club, 18) : null),
          h('td', { class: 'l' }, nm), h('td', null, String(r.p || 0)), h('td', null, ((d) => (d > 0 ? `+${d}` : String(d)))((r.gf || 0) - (r.ga || 0))), h('th', null, String(r.pts || 0))); })));
  }
  function renderTable(tbl) {
    const body = BP.tbl.body; const key = tbl.map((r) => `${r.clubId}:${r.pos}:${r.pts}:${r.gf}:${r.ga}:${r.live ? 1 : 0}`).join('|');
    if (key === body.dataset.k && st.tblSeen) return;
    const top = body.scrollTop; if (key !== body.dataset.k) { body.dataset.k = key; body.replaceChildren(tableEl(tbl)); }
    if (!st.tblSeen) { const tr = body.querySelector('tr.is-me'); if (tr && body.clientHeight) { st.tblSeen = true; body.scrollTop = Math.max(0, tr.offsetTop - body.clientHeight / 2 + tr.offsetHeight / 2); } }
    else body.scrollTop = top;
  }
  function scoresEl(list) {
    return h('ul', { class: 'mx-ls' }, list.map((m) => h('li', null, h('span', { class: 'mx-ls__h' }, m.home), h('b', null, m.score || '–'), h('span', { class: 'mx-ls__a' }, m.away), m.min != null ? h('small', null, `${m.min}'`) : null)));
  }
  /** period of play for the scoreboard */
  function periodText() {
    if (st.ended || S.phase === 'ft') return 'Maç sonu';
    if (S.phase === 'pens' || S.pens) return 'Penaltılar';
    if (st.ht || S.phase === 'ht') return 'Devre arası';
    if (S.phase === 'pre') return 'Başlama vuruşu';
    return S.half === 4 ? 'Uzatma, 2. yarı' : S.half === 3 ? 'Uzatma, 1. yarı' : S.half === 2 ? '2. yarı' : '1. yarı';
  }
  /** scorers of one club: "Guerreiro 14', 60' (P)", own goals marked (k.k.), in the order they scored */
  function scorerLines(evs, sd) {
    const by = new Map();
    for (const e of evs) { if (e.type !== 'goal' || e.side !== sd) continue; const k = (e.og ? 'og:' : '') + e.by; const r = by.get(k) || { n: nameOf(e.by), og: !!e.og, m: [] }; r.m.push(`${e.min}'${e.how === 'pen' ? ' (P)' : ''}`); by.set(k, r); }
    return [...by.values()].map((r) => `${r.n} ${r.m.join(', ')}${r.og ? ' (k.k.)' : ''}`);
  }
  function scoreboardEl() {
    const mk = (i) => {
      let cr = null; try { cr = crest({ name: teams[i].name, colors: teams[i].colors, abbr: teams[i].abbr, short: teams[i].short, design: teams[i].design, founded: teams[i].founded }, 64); } catch (e) { cr = null; }
      const goals = h('ul', { class: 'mx-sbd__g', 'aria-label': `${teams[i].short || teams[i].name} golleri` });
      const el = h('div', { class: `mx-sbd__tm mx-sbd__tm--${i ? 'a' : 'h'}` + (i === userSide ? ' is-me' : ''), style: { '--k': COL(kits[i].main, i ? '#C9D2CF' : '#6E9BE6') } },
        h('span', { class: 'mx-sbd__cr' }, cr || h('i', { class: 'mx-sbd__sw' })),
        h('span', { class: 'mx-sbd__nm' }, h('b', { title: teams[i].name }, teams[i].short || teams[i].name), h('small', null, AB[i] + (i === userSide ? ' · Senin takımın' : ''))),
        goals);
      return { el, goals };
    };
    const H = mk(0), A = mk(1);
    const s0 = h('b', null, '0'), s1 = h('b', null, '0'); const clk = h('span', { class: 'mx-sbd__clk' }, '00:00'); const per = h('span', { class: 'mx-sbd__per' }, '1. yarı');
    const meta = compLine(comp).text;
    const mid = h('div', { class: 'mx-sbd__mid' }, meta ? h('small', { class: 'mx-sbd__comp' }, meta) : null, h('div', { class: 'mx-sbd__sc', 'aria-hidden': 'true' }, s0, h('i', null, '–'), s1),
      h('div', { class: 'mx-sbd__time' }, h('i', { class: 'mx-sbd__live', 'aria-hidden': 'true' }), clk, per));
    const sr = h('span', { class: 'sr' });
    const el = h('header', { class: 'mx-sbd', role: 'status', 'aria-label': 'Skor' }, H.el, mid, A.el, sr);
    let last = '';
    return { el, update() {
      const f = st.lastFrame || hudFrame(D, null); const sc = (f && f.score) || S.score;
      const ct = clockText(f && f.clock != null ? f.clock : S.clock, (f && (f.ml || (f.min != null ? String(f.min) : null))) || S.minLabel); const ad = addedText(ct, f && f.added != null ? f.added : S.added);
      const pt = periodText(); const evs = keyEvents(D.events, D.viewTime());
      const gH = scorerLines(evs, 0), gA = scorerLines(evs, 1);
      const key = [sc[0], sc[1], ct, ad, pt, gH.join('|'), gA.join('|')].join('#'); if (key === last) return; last = key;
      s0.textContent = String(sc[0]); s1.textContent = String(sc[1]); clk.textContent = ct + (ad ? ` ${ad}` : ''); per.textContent = pt;
      el.classList.toggle('is-live', pt !== 'Maç sonu' && pt !== 'Devre arası');
      H.goals.replaceChildren(...gH.map((t) => h('li', null, svgI(IC.ball), h('span', null, t)))); A.goals.replaceChildren(...gA.map((t) => h('li', null, h('span', null, t), svgI(IC.ball))));
      sr.textContent = `${teams[0].short || teams[0].name} ${sc[0]}, ${teams[1].short || teams[1].name} ${sc[1]}, ${pt}`;
    } };
  }
  /** the board's flow strip: momentum columns (home up, away down) over 0–90', half-time line, the playhead and the
   *  key moments as icons on the minute axis; who is on top in its heading. Rebuilt when the half-minute or a key moment changes. */
  function renderBoardFlow(vt) {
    const span = Math.max(90 * 60, vt); const evs = keyEvents(D.events, vt);
    const key = [Math.floor(vt / 30), evs.length].join('|'); if (key === bFlow.dataset.k) return; bFlow.dataset.k = key;
    const ser = momentumSeries((tt) => momentum(D.events, tt, 240), vt, span, 90);
    const now = ser.length ? ser[ser.length - 1].v : 0; const top = now > 0.35 ? 0 : now < -0.35 ? 1 : null;
    const W = 360, H = 44, X = (t) => (t / span) * W; const NS = 'http://www.w3.org/2000/svg';
    const el = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
    const sv = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mx-bflow__cv', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    sv.append(el('rect', { x: 0, y: 0, width: X(Math.min(vt, span)), height: H, class: 'past' }));
    sv.append(el('line', { x1: 0, x2: W, y1: H / 2, y2: H / 2, class: 'mid' }), el('line', { x1: X(45 * 60), x2: X(45 * 60), y1: 0, y2: H, class: 'ht' }));
    for (const m of ser) { const v = m.v; if (Math.abs(v) < 0.06) continue; const hh = Math.min(1, Math.abs(v)) * (H / 2 - 2);
      sv.append(el('rect', { x: X(m.t) - 1.5, width: 3, y: v > 0 ? H / 2 - hh : H / 2, height: hh, fill: v > 0 ? sideCol(0) : sideCol(1), class: 'm' })); }
    sv.append(el('line', { x1: X(vt), x2: X(vt), y1: 0, y2: H, class: 'now' }));
    const pins = evs.map((e) => h('i', { class: 'mx-bflow__pin is-' + e.type + (e.side === 1 ? ' is-a' : ' is-h'), style: { left: `${Math.min(100, (e.t / span) * 100)}%` },
      title: `${e.min}' ${e.type === 'goal' ? `Gol: ${nameOf(e.by)}` : e.type === 'card' ? `${e.card === 'r' ? 'Kırmızı' : 'Sarı'} kart: ${nameOf(e.pid)}` : `Değişiklik: ${nameOf(e.in)} girdi, ${nameOf(e.out)} çıktı`}` },
      e.type === 'goal' ? svgI(IC.ball) : e.type === 'card' ? h('b', { class: e.card === 'r' ? 'r' : 'y' }) : svgI(IC.sub)));
    bFlow.replaceChildren(
      h('div', { class: 'mx-bflow__h' }, h('b', null, 'Oyunun akışı'),
        h('span', { class: 'mx-bflow__who' + (top != null ? ' is-on' : '') }, top != null ? [crestEl(top, 16), `${teams[top].short || AB[top]} baskıda`] : 'Denge')),
      h('div', { class: 'mx-bflow__plot' },
        h('span', { class: 'mx-bflow__tm is-h' }, crestEl(0, 16), AB[0]), h('span', { class: 'mx-bflow__tm is-a' }, crestEl(1, 16), AB[1]),
        sv, h('div', { class: 'mx-bflow__pins' }, pins)),
      h('div', { class: 'mx-bflow__ax', 'aria-hidden': 'true' }, h('span', null, "0'"), h('span', { style: { left: `${(45 * 60 / span) * 100}%` } }, "45'"), h('span', { class: 'r' }, `${Math.round(span / 60)}'`)));
  }
  /** the last key moment as a small card on the pitch, for five match minutes */
  function renderToast(vt) {
    const e = keyEvents(D.events, vt).slice(-1)[0]; const on = !!e && vt - e.t < 300;
    const key = on ? e.t + e.type : ''; if (key === liveToast.dataset.k) return; liveToast.dataset.k = key; liveToast.hidden = !on; if (!on) return;
    const tx = e.type === 'goal' ? `Gol · ${nameOf(e.by)}${e.og ? ' (k.k.)' : ''}${e.score ? ` (${e.score[0]}-${e.score[1]})` : ''}` : e.type === 'card' ? `${e.card === 'r' ? 'Kırmızı' : 'Sarı'} kart · ${nameOf(e.pid)}` : `Değişiklik · ${nameOf(e.in)} girdi`;
    liveToast.className = 'mx-live__toast is-' + e.type; liveToast.style.setProperty('--k', COL(kits[e.side]?.main, '#C9D2CF'));
    liveToast.replaceChildren(h('b', null, `${e.min}'`), evIcon(e), h('span', null, tx));
  }
  function renderBoard() {
    if (!st.board) return;
    const vt = D.viewTime(); const sp = statPairs(teams);
    SB.update(); renderBoardFlow(vt); renderToast(vt);
    BP.st.body.replaceChildren(statBars(sp));
    BP.ev.body.replaceChildren(eventsEl(vt));
    renderTeamCol(0); renderTeamCol(1);
    BP.pos.body.replaceChildren(posEl(sp));
    let tbl = null; if (boardSrc.table) { try { tbl = boardSrc.table(S.score); } catch (e) { tbl = null; } }
    BP.tbl.el.hidden = !(tbl && tbl.length); if (tbl && tbl.length) renderTable(tbl);
    let sc = null; if (boardSrc.scores) { try { sc = boardSrc.scores(); } catch (e) { sc = null; } }
    BP.sc.el.hidden = !(sc && sc.length); if (sc && sc.length) BP.sc.body.replaceChildren(scoresEl(sc));
    renderLowTabs();
    renderBoardTips();
  }

  // ---------- assistant suggestions (engine advice events): a bubble on the pitch, a list on the board ----------
  function addTip(e) {
    const key = `${e.pid}:${e.reason}`; if (st.tips.some((t) => t.key === key)) return;
    st.tips.push({ key, pid: e.pid, reason: e.reason, min: e.min, text: ADVICE[e.reason](nameOf(e.pid), e.cond) }); if (st.tips.length > 6) st.tips.shift();
    renderTip(); renderBoardTips();
  }
  function addTacTip(a) {
    st.tips.push({ key: 'tac:' + a.id, kind: 'tac', min: a.min, text: a.text, patch: a.patch }); if (st.tips.length > 6) st.tips.shift();
    renderTip(); renderBoardTips();
  }
  /** suggestions still worth showing: the player is ours and still on the pitch */
  const liveTips = () => (st.ended ? [] : st.tips.filter((t) => t.kind === 'tac' || S.players.some((p) => p.id === t.pid && p.side === userSide)));
  function dropTip(t) { st.tips = st.tips.filter((x) => x !== t); renderTip(); renderBoardTips(); }
  /** "Uygula": the substitution starts with this player picked to come off */
  function applyTip(t) {
    dropTip(t); if (st.ended) return;
    if (t.kind === 'tac') { match.setTactics(userSide, t.patch); renderPlayersSoon(); setTimeout(renderPlayers, 50); return; }
    st.pickOut = t.pid;
    if (o.openTactics) { openTactics('subs'); return; }
    if (st.board) setBoard(false); setTab('players'); openSide(true);
  }
  function renderTip() {
    // the bubble over the pitch folds away after a few match minutes (it covered the scoreboard for half an hour); the board keeps the list
    const L = liveTips(); const last = st.board ? null : L[L.length - 1]; const nowM = parseInt(String(S.minute ?? 0), 10) || 0;
    const t = last && (last.min == null || nowM - (parseInt(String(last.min), 10) || 0) <= 6) ? last : null;
    hud.tip(t ? { key: t.key + '|' + L.length, title: t.kind === 'tac' ? 'Taktik önerisi' : 'Yardımcı antrenör', meta: L.length > 1 ? `${t.min}' · ${L.length} öneri` : `${t.min}'`, text: t.text, applyTitle: t.kind === 'tac' ? 'Öneriyi taktiğe uygula' : 'Değişikliği bu oyuncuyla başlat', onApply: () => applyTip(t), onClose: () => dropTip(t) } : null);
  }
  function renderBoardTips() {
    if (!st.board) return; const L = liveTips(); const key = L.map((t) => t.key).join(',') + (st.ended ? '|end' : ''); if (key === BP.tip.key) return; BP.tip.key = key;
    // no suggestion: the panel folds away (the low strip gives its room to the others); it comes back with the first one
    BP.tip.el.hidden = !L.length; board.classList.toggle('mx-board--notip', !L.length); BP.tip.ttl.textContent = L.length > 1 ? `Yardımcı önerileri (${L.length})` : 'Yardımcı önerisi';
    BP.tip.body.replaceChildren(L.length ? h('ul', { class: 'mx-tips' }, L.slice().reverse().map((t) => h('li', { class: 'mx-tips__i' },
      h('div', { class: 'mx-tips__h' }, h('b', null, t.kind === 'tac' ? 'Taktik önerisi' : 'Değişiklik önerisi'), h('small', null, `${t.min}'`)), h('p', null, t.text),
      h('div', { class: 'mx-tips__a' }, btn('Uygula', () => applyTip(t), { cls: 'mx-btn--pri', title: t.kind === 'tac' ? 'Öneriyi taktiğe uygula' : 'Değişikliği bu oyuncuyla başlat' }), btn('Geç', () => dropTip(t), { cls: 'mx-btn--ghost' })))))
      : h('p', { class: 'mx-bp__empty' }, st.ended ? 'Maç bitti.' : 'Şu an bir öneri yok. Yardımcın yorulan, kart riski taşıyan ya da darbe alan bir oyuncu görürse ya da maçın gidişatı taktik değişikliği isterse burada söyler.'));
  }

  // ---------- controls ----------
  const btn =(label, onClick, o2 = {}) => h('button', { type: 'button', class: 'mx-btn' + (o2.on ? ' mx-btn--on' : '') + (o2.cls ? ' ' + o2.cls : ''), 'aria-pressed': o2.on != null ? String(!!o2.on) : null, title: o2.title || null, 'aria-label': o2.aria || null, onclick: onClick, disabled: o2.disabled || null }, label);
  const ib = (ic, onClick, o2 = {}) => { const b = btn(null, onClick, Object.assign({}, o2, { cls: 'mx-ib' + (o2.cls ? ' ' + o2.cls : '') })); b.append(svgI(IC[ic])); if (o2.txt) b.append(h('span', null, o2.txt)); return b; };
  /** toolbar button: icon over a short label that says what it does; the tooltip adds the detail and the shortcut key */
  const tb = (ic, label, onClick, o2 = {}) => { const b = btn(null, onClick, Object.assign({}, o2, { cls: 'mx-tb' + (o2.cls ? ' ' + o2.cls : ''), aria: o2.aria || null })); b.append(ic.startsWith('<') ? svgI(ic) : svgI(IC[ic]), h('span', { class: 'mx-tb__l' }, label)); return b; };
  const grp = (cls, label, ...kids) => h('div', { class: 'mx-g ' + cls, role: 'group', 'aria-label': label }, ...kids.flat().filter(Boolean));
  function renderControls() {
    const T = teams[userSide]; const maxS = T.maxSubs || 5; const left = T.subsLeft ?? maxS;
    const play = btn(null, () => setPaused(!D.paused), { aria: D.paused ? 'Oynat' : 'Duraklat', title: D.paused ? 'Oynat (Boşluk)' : 'Duraklat (Boşluk)', cls: 'mx-play' }); play.append(svgI(D.paused ? IC.play : IC.pause));
    const shoutK = SHOUT_CHIPS.includes(T.shout) ? T.shout : null;
    const camName = CAM_TR[pitch.view] || 'TV';
    ctl.replaceChildren(...[
      // playback: play/pause, speed, how much of the match is shown, replay controls
      grp('mx-g--play', 'Oynatma',
        play,
        h('div', { class: 'mx-seg mx-speed', role: 'group', 'aria-label': 'Oyun hızı' }, SPEEDS.map((sp, i) => btn(`${sp}×`, () => setSpeed(sp), { on: st.speed === sp, title: `Oyun hızı ${sp}× (${i + 1})`, aria: `Hız ${sp}×` }))),
        btn(h('span', { class: 'mx-hlchip__t' }, h('small', null, 'İzleme'), MODES[st.mode]), (e) => openModeMenu(/** @type {HTMLElement} */ (e.currentTarget)), { cls: 'mx-hlchip', title: 'Maçın ne kadarını izleyeceğin: tamamı, özet ya da yalnızca önemli anlar (H)', aria: `İzleme biçimi: ${MODES[st.mode]}` }),
        D.replay && !D.replay.full ? btn('Tekrarı uzat', () => { D.extendReplay(); renderControls(); }, { title: 'Tekrarı uzat (E)', cls: 'mx-btn--ghost' }) : null,
        D.replay ? btn('Tekrarı geç', () => D.skipReplay(), { title: 'Tekrarı geç (R)', cls: 'mx-btn--ghost' }) : null),
      // team management: substitutions, tactics, touchline shouts
      grp('mx-g--team', 'Takım yönetimi',
        h('div', { class: 'mx-subs' }, ib('sub', () => goSub(), { title: 'Oyuncu değişikliği (S)', disabled: st.ended, txt: 'Değişiklik' }), h('small', { title: `Yapılan değişiklik / hak: ${maxS - left} / ${maxS}`, 'aria-label': `${maxS - left} değişiklik yapıldı, ${maxS} hak` }, `${maxS - left}/${maxS}`)),
        ib('tac', () => openTactics(), { title: 'Taktik: diziliş, mentalite, pres, oyuncu talimatları (T)', disabled: st.ended, txt: 'Taktik' }),
        btn(h('span', { class: 'mx-hlchip__t' }, h('small', null, 'Bağırış'), shoutK ? CHIP_TR[shoutK] : 'Yok'), (e) => openShoutMenu(/** @type {HTMLElement} */ (e.currentTarget)), { cls: 'mx-hlchip mx-shchip' + (shoutK ? ' mx-btn--on' : ''), title: 'Kenardan oyunculara talimat ver', aria: `Bağırış: ${shoutK ? CHIP_TR[shoutK] : 'yok'}`, disabled: st.ended })),
      // how the match is shown
      grp('mx-g--view', 'Görünüm',
        tb('board', st.board ? 'Saha' : 'Pano', () => setBoard(!st.board), { on: st.board, title: st.board ? 'Sahaya dön (P)' : 'Pano: dizilişler, istatistik ve puan durumu sahanın yerinde (P)', cls: 'mx-boardbtn' }),
        tb('vcam', 'Kamera', () => setView(nextCam()), { title: `Kamera açısı: ${camName}. Değiştirmek için tıkla (V)`, aria: `Kamera açısı: ${camName}` }),
        tb('cube', pitch.kind === '3d' ? '3D' : '2D', () => setRender(pitch.kind === '3d' ? '2d' : '3d'), { on: pitch.kind === '3d', title: pitch.kind === '3d' ? '3D görünüm açık. 2D görünüme geç (G)' : '2D görünüm açık. 3D görünüme geç (G)', aria: '3D maç görünümü', cls: 'mx-3d' }),
        tb('an', 'Analiz', () => setAn(st.an.on ? Object.assign({}, AN_OFF) : anPreset()), { on: st.an.on, title: 'Analiz: alan kontrolü, savunma çizgisi, takım şekli (A)', cls: 'mx-anbtn' }),
        tb('tag', 'İsimler', () => setNames(nextNames(st.names)), { on: st.names !== 'none', title: `Oyuncu isimleri: ${NAMES_TR[st.names]} (N)`, aria: `Oyuncu isimleri: ${NAMES_TR[st.names]}`, cls: 'mx-opt' }),
        tb('zoom', 'Yakınlık', () => setZoom((st.zoom + 1) % 3), { title: `Yakınlık: ${ZOOMS[st.zoom]} (Z)`, aria: `Yakınlık: ${ZOOMS[st.zoom]}`, cls: 'mx-opt' })),
      grp('mx-g--snd', 'Ses',
        tb('mus', 'Müzik', () => { MUS.toggle(); renderControls(); }, { on: MUS.isOn(), title: MUS.isOn() ? 'Müziği kapat' : 'Müziği aç', cls: 'mx-opt' }),
        tb('snd', 'Stadyum', () => { SFX.toggle(); renderControls(); }, { on: SFX.isOn(), title: SFX.isOn() ? 'Stadyum sesini kapat' : 'Stadyum sesini aç' })),
      grp('mx-g--end', 'Panel ve maç sonu',
        tb('side', 'Panel', () => openSide(!st.side), { on: st.side, title: st.side ? 'Maç merkezini gizle: kadro, istatistik, olaylar (K)' : 'Maç merkezini göster: kadro, istatistik, olaylar (K)', cls: 'mx-sidebtn' }),
        st.ended ? btn('Maç sonu', () => leave(), { cls: 'mx-btn--pri' }) : tb('end', 'Sonuca git', () => askSkip(), { title: 'Maçı izlemeden sona kadar oynat', cls: 'mx-skipbtn' })),
    ]);
  }
  /** phone landscape: the side panel slides in over the pitch on demand */
  function openSide(on) { const was = st.side; st.side = !!on; root.classList.toggle('mx--side', st.side); if (!phone) LSset('match_panel3', st.side ? '1' : '0'); if (st.side && !was) renderPane(); renderControls(); }
  function setPaused(p) { D.paused = p; st.paused = p; renderControls(); }
  function setSpeed(s) { st.speed = s; D.setSpeed(s); LSset('match_speed', s); SFX.setQuiet(s >= 4); renderControls(); }
  /** a small menu above a control-bar chip: one choice per row, with a line that says what it does */
  function openMenu(anchor, label, items, cur, onPick) {
    root.querySelector('.mx-hlpop')?.remove();
    const close = () => { pop.remove(); removeEventListener('pointerdown', away, true); };
    const away = (e) => { if (!pop.contains(/** @type {Node} */ (e.target)) && e.target !== anchor && !anchor.contains(/** @type {Node} */ (e.target))) close(); };
    const pop = h('div', { class: 'mx-hlpop', role: 'menu', 'aria-label': label, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); } } },
      h('div', { class: 'mx-hlpop__h' }, label),
      items.map(([k, l, d]) => h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(cur === k), class: 'mx-hlpop__i' + (cur === k ? ' is-on' : ''), onclick: () => { close(); onPick(k); } }, h('b', null, l), d ? h('small', null, d) : null)));
    root.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.left))}px`; pop.style.bottom = `${innerHeight - r.top + 6}px`;
    addEventListener('pointerdown', away, true); /** @type {HTMLElement|null} */ (pop.querySelector('.is-on') || pop.querySelector('.mx-hlpop__i'))?.focus();
  }
  function openModeMenu(anchor) {
    const DESC = { full: 'Maçın tamamı', ext: 'Pozisyonlar ve önemli anlar', key: 'Yalnızca goller ve büyük fırsatlar' };
    openMenu(anchor, 'İzleme biçimi', Object.entries(MODES).map(([k, l]) => [k, l, DESC[k] || '']), st.mode, setMode);
  }
  const SHOUT_DESC = { press: 'Rakibe önde bas, topu çabuk geri kazan', calm: 'Acele etme, oyunu sakinleştir', attack: 'Daha çok oyuncuyla hücuma çık', waste: 'Topu ayakta tut, süreyi kullan' };
  function openShoutMenu(anchor) {
    const T = teams[userSide];
    openMenu(anchor, 'Bağırış', SHOUT_CHIPS.map((k) => [k, CHIP_TR[k], SHOUT_DESC[k]]), T.shout, (k) => { match.shout(userSide, k); setTimeout(renderControls, 60); });
  }
  function setMode(m) { st.mode = m; D.setMode(m); if (!st.an3d && !st.reel) { const k = kindFor(m); if (pitch.kind !== k) pitch.setKind(k); } if (m === 'full' && st.board && root.classList.contains('mx--boardauto')) setBoard(false, true, true); LSset('match_hl', m); renderControls(); }
  function setNames(m) { st.names = m; LSset('match_names3', m); renderControls(); }
  function setView(v) { st.view = v; pitch.setView(v); LSset('match_view3', v); renderControls(); }
  /** camera cycle: TV → (3D only) the high 'yüksek kamera' → the close 'yakın kamera' → the overhead view → TV */
  function nextCam() { const v = pitch.view, d3 = pitch.kind === '3d'; return !d3 ? (v === 'top' ? 'tv' : 'top') : v === 'tv' ? 'top' : v === 'top' ? 'end' : v === 'end' ? 'near' : 'tv'; }
  function setZoom(z) { st.zoom = z; pitch.setZoom(z); LSset('match_zoom', z); renderControls(); }
  function setRender(k) { st.an3d = false; if (st.mode !== 'full') st.kindPin = true; LSset('match_render', k); pitch.setKind(k); renderControls(); }
  function openTactics(tab) {
    // T5 in-match panel (live-tactics.js): changes the running match; pauses while open
    if (o.openTactics) { o.openTactics(ctl$, { userSide, tab: typeof tab === 'string' ? tab : undefined, onChange: () => { renderControls(); renderPane(); } }); return; }
    if (o.openSheet) { setPaused(true); o.openSheet('#/taktik'); return; }
    setTab('players'); openSide(true);
  }
  function askSkip() {
    const dlg = h('div', { class: 'mx-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sonuca git' },
      h('p', null, 'Maç sona kadar oynatılacak. Gereken oyuncu değişikliklerini yardımcınız yapacak; taktik olduğu gibi kalır.'),
      h('div', { class: 'mx-dlg__b' }, btn('Vazgeç', () => dlg.remove()), btn('Sonuca git', () => { dlg.remove(); SFX.stop(); runSkip(); }, { cls: 'mx-btn--pri' })));
    stage.appendChild(dlg); dlg.querySelector('.mx-btn--pri').focus();
  }
  /** the rest of the match is played in slices (highlights.js skipToEnd): a scrim over the whole screen blocks the controls
   *  and shows how far it got; the full-time card replaces it. Leaving the screen stops it where it is (resumable). */
  function runSkip() {
    if (st.skipping) return; st.skipping = true;
    // the assistant manages the substitutions for the rest of the match (match/manager.js aiManage, subs only)
    { const T = engM() && engM().teams && engM().teams[userSide]; if (T && !T.ai) { T.ai = true; T.assistSkip = true; } }
    const bar = h('i', { class: 'mx-busy__bar' }); const min = h('b', { class: 'mx-busy__m' }, `${S.minute | 0}'`);
    const prog = h('div', { class: 'mx-busy__t', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '90', 'aria-valuenow': String(S.minute | 0), 'aria-label': 'Maç sona kadar oynatılıyor' }, bar);
    const scrim = h('div', { class: 'mx-busy', role: 'alertdialog', 'aria-modal': 'true', 'aria-busy': 'true', 'aria-label': 'Maç sona kadar oynatılıyor' },
      h('div', { class: 'mx-busy__c' }, h('p', null, 'Maç sona kadar oynatılıyor'), min, prog));
    root.append(scrim);
    const show = (m) => { const v = Math.max(0, Math.min(90, m | 0)); min.textContent = `${v}'`; bar.style.width = `${(v / 90) * 100}%`; prog.setAttribute('aria-valuenow', String(v)); };
    show(S.minute);
    D.skipToEnd(show, () => !st.destroyed && !st.suspended).then(() => { st.skipping = false; scrim.remove(); if (!st.destroyed) renderControls(); });
  }

  // ---------- commentary ticker under the pitch (desktop): the latest lines, the newest bright ----------
  const wTk = h('div', { class: 'mx-w mx-w--tk', role: 'log', 'aria-live': 'polite', 'aria-label': 'Canlı anlatım' });
  root.append(wTk);
  const evIcon = (e) => e.type === 'goal' ? svgI(IC.ball) : e.type === 'card' ? svgI(IC.card, e.card === 'r' ? 'mx-ic--r' : 'mx-ic--y') : svgI(IC.sub);
  function renderWidgets() {
    const last = feed.slice(-2);
    wTk.hidden = !last.length;
    const key = last.map((f) => f.min + f.txt).join('|'); if (key === st.tkKey) return; st.tkKey = key;
    wTk.replaceChildren(...last.map((f, i) => h('p', { class: 'mx-w__l' + (i === last.length - 1 ? ' is-new' : '') + (f.kind ? ` mx-fi--${f.kind}` : '') }, h('b', null, f.min != null ? `${f.min}'` : ''), h('i', { class: 'mx-fi__g', style: f.side != null && kits[f.side] ? { background: kits[f.side].main } : null }), h('span', null, f.txt))));
  }

  // ---------- side panel ----------
  const tabs = h('div', { class: 'mx-tabs', role: 'tablist', 'aria-label': 'Maç merkezi' }); const pane = h('div', { class: 'mx-pane', role: 'tabpanel' });
  const flowEl = h('section', { class: 'mx-flow', 'aria-label': 'Gol beklentisi ve oyunun akışı' }); side.append(flowEl, tabs, pane);
  /** Live strip above the tabs: xG and possession for both sides, cumulative xG lines over the match with goal marks,
   *  momentum shading behind them and who is on top. Home on the left (and above the line), as everywhere on this
   *  screen; our side keeps the club colour. Refreshed once a second. */
  function renderFlow() {
    const vt = D.viewTime(); const me = 0, op = 1; const cl = (sd) => (sd === userSide ? 'me' : 'op'); const span = Math.max(90 * 60, vt);
    const shots = D.events.filter((e) => e.type === 'shot' && e.t <= vt && e.xg != null);
    const goals = D.events.filter((e) => e.type === 'goal' && e.t <= vt);
    const xg = [0, 1].map((sd) => shots.filter((e) => e.side === sd).reduce((a, e) => a + (e.xg || 0), 0));
    const sp = statPairs(teams).find((r) => r.k === 'poss'); const pa = sp && sp.fa !== '–' ? (me === 0 ? +sp.a : +sp.b) : null;
    const key = [Math.floor(vt / 30), shots.length, goals.length, pa].join('|'); if (key === flowEl.dataset.k) return; flowEl.dataset.k = key;
    const ser = momentumSeries((tt) => momentum(D.events, tt, 240), vt, span, 60);
    const now = ser.length ? ser[ser.length - 1].v : 0; const top = now > 0.35 ? 0 : now < -0.35 ? 1 : null;
    const W = 300, H = 54, X = (t) => (t / span) * W; const ymax = Math.max(1, ...xg) * 1.15; const Y = (v) => H - 4 - (v / ymax) * (H - 10);
    const NS = 'http://www.w3.org/2000/svg'; const el = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
    const sv = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'mx-flow__cv', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    sv.append(el('line', { x1: X(45 * 60), x2: X(45 * 60), y1: 0, y2: H, class: 'ht' }));
    // momentum: thin columns above (us) or below (them) the middle
    for (const m of ser) { const v = (me === 0 ? m.v : -m.v); if (Math.abs(v) < 0.08) continue; const hh = Math.min(1, Math.abs(v)) * (H / 2 - 3);
      sv.append(el('rect', { x: X(m.t) - 1.6, width: 3.2, y: v > 0 ? H / 2 - hh : H / 2, height: hh, class: 'm ' + cl(v > 0 ? 0 : 1) })); }
    const line = (sd) => { let acc = 0; let d = `M0 ${Y(0)}`; for (const e of shots.filter((x) => x.side === sd)) { d += ` L${X(e.t).toFixed(1)} ${Y(acc).toFixed(1)}`; acc += e.xg || 0; d += ` L${X(e.t).toFixed(1)} ${Y(acc).toFixed(1)}`; } d += ` L${X(vt).toFixed(1)} ${Y(acc).toFixed(1)}`; return el('path', { d, class: 'xl ' + cl(sd) }); };
    sv.append(line(op), line(me));
    for (const g of goals) { let acc = 0; for (const e of shots) if (e.side === g.side && e.t <= g.t) acc += e.xg || 0; sv.append(el('circle', { cx: X(g.t), cy: Y(acc), r: 3.4, class: 'g ' + cl(g.side) })); }
    sv.append(el('line', { x1: X(vt), x2: X(vt), y1: 0, y2: H, class: 'now' }));
    const xs = (v) => v.toFixed(2).replace('.', ',');
    flowEl.replaceChildren(
      h('div', { class: 'mx-flow__h' },
        h('span', { class: 'mx-flow__t is-h is-' + cl(0) }, crestEl(0, 20), h('b', { title: teams[0].name || '' }, AB[0]), h('em', { title: 'Gol beklentisi (xG)' }, xs(xg[0]))),
        h('small', null, 'xG'),
        h('span', { class: 'mx-flow__t is-a is-' + cl(1) }, h('em', { title: 'Gol beklentisi (xG)' }, xs(xg[1])), h('b', { title: teams[1].name || '' }, AB[1]), crestEl(1, 20))),
      sv,
      h('div', { class: 'mx-flow__f' },
        pa != null ? h('span', { class: 'mx-flow__poss', title: 'Topa sahip olma' }, h('i', { class: cl(0), style: { flex: `${pa}` } }), h('i', { class: cl(1), style: { flex: `${100 - pa}` } })) : null,
        h('small', null, pa != null ? `Topla oynama %${pa} – %${100 - pa}` : 'Maç başlamadı', top != null ? ` · ${teams[top].short || AB[top]} baskıda` : '')));
  }
  /** tabs: 'squad' (Kadro), 'stats' (İstatistik), 'feed' (Olaylar); 'players' is the substitution picker inside Kadro */
  function setTab(t) { if (t !== 'players' && t !== st.tab) LSset('match_tab', t); st.tab = t; st.squadKey = null; renderTabs(); renderPane(); }
  function renderTabs() {
    tabs.replaceChildren(...TABS.map(([k, l]) => { const on = st.tab === k || (k === 'squad' && st.tab === 'players');
      return h('button', { type: 'button', role: 'tab', 'aria-selected': String(on), class: 'mx-tab' + (on ? ' is-on' : ''), onclick: () => setTab(k) }, l); }),
      h('button', { type: 'button', class: 'mx-tabx', title: 'Paneli gizle (K)', 'aria-label': 'Paneli gizle', onclick: () => openSide(false) }, svgI('<path d="m7 7 10 10M17 7 7 17"/>')));
  }
  function renderPane() { if (st.tab === 'feed') renderFeed(); else if (st.tab === 'stats') renderStats(); else if (st.tab === 'players') renderPlayers(); else renderSquad(true); }
  let feedList = null, keyBox = null;
  /** "Olaylar" tab: the key moments (goals, cards, substitutions) on top, the full commentary under them, newest first */
  function renderKeyEvents() {
    if (!keyBox || !pane.contains(keyBox)) return;
    const evs = keyEvents(D.events, D.viewTime()).slice(-12).reverse(); const key = evs.map((e) => e.t + e.type).join(',');
    if (key === keyBox.dataset.k) return; keyBox.dataset.k = key;
    const tx = (e) => e.type === 'goal' ? `${nameOf(e.by)}${e.og ? ' (kendi kalesine)' : e.ast != null ? `, asist ${nameOf(e.ast)}` : ''}${e.score ? ` (${e.score[0]}-${e.score[1]})` : ''}` : e.type === 'card' ? `${nameOf(e.pid)}, ${e.card === 'r' ? 'kırmızı kart' : 'sarı kart'}` : `${nameOf(e.in)} girdi, ${nameOf(e.out)} çıktı`;
    keyBox.replaceChildren(h('h4', { class: 'mx-ph' }, 'Önemli anlar'), evs.length ? h('ol', { class: 'mx-kev' }, evs.map((e) => h('li', { class: 'mx-kev__e' + (e.side === userSide ? ' is-me' : '') },
      h('b', null, `${e.min}'`), faceCr(e, 18, 'mx-kev__k'), evIcon(e), h('span', null, tx(e))))) : h('p', { class: 'mx-empty' }, 'Henüz gol, kart ya da değişiklik yok.'));
  }
  function renderFeed(append) {
    if (!append || !feedList || !pane.contains(feedList)) { keyBox = h('section', { class: 'mx-kevs' }); feedList = h('ol', { class: 'mx-feed' }); pane.replaceChildren(keyBox, h('h4', { class: 'mx-ph' }, 'Anlatım'), feedList); st.feedN = 0; renderKeyEvents(); }
    for (let i = st.feedN; i < feed.length; i++) { const f = feed[i]; feedList.prepend(h('li', { class: `mx-fi mx-fi--${f.kind}` }, h('span', { class: 'mx-fi__m' }, f.min != null ? `${f.min}'` : ''), h('i', { class: 'mx-fi__g', style: f.side != null && kits[f.side] ? { background: kits[f.side].main } : null }), h('span', null, f.txt))); }
    st.feedN = feed.length; while (feedList.children.length > 150) feedList.lastChild.remove();
  }
  /** "Oyunun akışı": momentum over the match so far (HUD panel, top right), with goal dots and who is on top */
  function drawMomentum() {
    const t = D.viewTime(); const span = Math.max(90 * 60, t);
    const ser = momentumSeries((tt) => momentum(D.events, tt, 240), t, span, 60);
    const goals = D.events.filter((e) => e.type === 'goal' && e.t <= t).map((e) => ({ t: e.t, side: e.side }));
    const now = ser.length ? ser[ser.length - 1].v : 0; const top = now > 0.35 ? 0 : now < -0.35 ? 1 : null;
    hud.momentum(ser, goals, span, top != null ? `${teams[top].short} baskıda` : '');
  }
  function renderStats() {
    const rows = statPairs(teams).filter((r) => ['poss', 'xg', 'shots', 'sot', 'passPct', 'corners', 'fouls', 'saves'].includes(r.k));
    // distance covered and top speed (from the tape, the same for replays)
    const dist = [0, 1].map((sd) => D.run.team(sd)); const top = [0, 1].map((sd) => Math.max(0, ...S.players.filter((p) => p.side === sd).map((p) => D.run.get(p.id).top)));
    if (dist[0] + dist[1] > 50) rows.push({ k: 'run', label: 'Koşu mesafesi (km)', a: dist[0], b: dist[1], fa: kmText(dist[0]).replace(' km', ''), fb: kmText(dist[1]).replace(' km', '') },
      { k: 'top', label: 'En yüksek hız (km/sa)', a: top[0], b: top[1], fa: top[0].toFixed(1).replace('.', ','), fb: top[1].toFixed(1).replace('.', ',') });
    const me = userSide; const cu = getComputedStyle(hud.root).getPropertyValue('--club-ui').trim();
    const vt = D.viewTime();
    // shot map from the event log (the same log the result stores for replays)
    const shotMap = h('div', { class: 'mx-shots', 'aria-label': 'Şut haritası' });
    const svgNS = 'http://www.w3.org/2000/svg'; const sv = document.createElementNS(svgNS, 'svg'); sv.setAttribute('viewBox', '0 0 105 68'); sv.setAttribute('class', 'mx-shots__svg');
    const r = (x, y, w, hh) => { const e = document.createElementNS(svgNS, 'rect'); e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('width', w); e.setAttribute('height', hh); return e; };
    sv.append(r(0, 0, 105, 68), r(0, 13.84, 16.5, 40.32), r(88.5, 13.84, 16.5, 40.32)); const ln = document.createElementNS(svgNS, 'line'); ln.setAttribute('x1', 52.5); ln.setAttribute('x2', 52.5); ln.setAttribute('y1', 0); ln.setAttribute('y2', 68); sv.append(ln);
    for (const e of D.events) { if (e.type !== 'shot' || e.t > vt) continue; const raw = e.raw || {}; let x = raw.x, y = raw.y; if (x == null) continue; const right = e.side === 0; if ((x > 52.5) !== right) { x = 105 - x; y = 68 - y; }
      const c = document.createElementNS(svgNS, 'circle'); c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 0.9 + Math.sqrt(e.xg || 0.02) * 3.2); c.setAttribute('fill', e.side === me ? cu || kits[e.side].main : '#C9D2CF'); c.setAttribute('class', e.outcome === 'goal' ? 'g' : ''); sv.append(c); }
    shotMap.append(sv);
    pane.replaceChildren(...[
      h('div', { class: 'mx-st__hd' }, h('b', { class: me === 0 ? 'is-me' : null }, crestEl(0, 22), teams[0].short || AB[0]), h('b', { class: me === 1 ? 'is-me' : null }, teams[1].short || AB[1], crestEl(1, 22))),
      h('div', { class: 'mx-st' + (me === 1 ? ' is-away' : '') }, rows.map((rw) => { const a = rw; const z = !((+a.a) + (+a.b)); const tot = z ? 2 : (+a.a) + (+a.b); const fa = z ? 1 : +a.a, fb = z ? 1 : +a.b;
        return h('div', { class: 'mx-st__r' }, h('b', null, a.fa), h('div', { class: 'mx-st__m' }, h('small', null, rw.label), h('span', { class: 'mx-st__bar' }, h('i', { style: { flex: `${Math.max(0.02, fa / tot)}` } }), h('i', { style: { flex: `${Math.max(0.02, fb / tot)}` } }))), h('b', null, a.fb)); })),
      topRated(),
      h('div', { class: 'mx-evl' }, h('h4', { class: 'mx-ph' }, 'Şut haritası'), shotMap, h('p', { class: 'mx-cap' }, 'Daire büyüdükçe gol beklentisi artar; beyaz çerçeveli daireler gol.'))].filter(Boolean));
  }
  /** "Puanlar": the three best match ratings on each side (ours first), the match's best marked as the leader so far. */
  function topRated(bare) {
    const all = S.players.map((p) => ({ p, r: p.rating || 6 })); if (!all.length) return null;
    const best = all.reduce((a, b) => (b.r > a.r ? b : a));
    // with faces the leader's portrait is the larger, ringed one (no star: it would squeeze the name)
    const col = (sd) => h('ol', { class: 'mx-top3' }, all.filter((x) => x.p.side === sd).sort((a, b) => b.r - a.r).slice(0, 3).map(({ p, r }) => ((f) => h('li', { class: p === best.p ? 'is-best' : null, title: p === best.p ? 'Şu an maçın en iyisi' : null },
      f, h('span', { class: 'mx-top3__n' }, nameOf(p.id) || p.short || p.name), p === best.p && !f ? h('small', { title: 'Şu an maçın en iyisi' }, '★') : null,
      h('b', { class: 'mx-sq__rt' + (r >= 7.5 ? ' hi' : r < 6 ? ' lo' : '') }, fmt1(r))))(pface(p.id, p === best.p ? 28 : 24))));
    if (bare) return h('div', { class: 'mx-top3w mx-top3w--b' }, [userSide, 1 - userSide].map((sd) => h('div', null, h('small', { class: 'mx-top3__t' }, h('i', { style: { background: sideCol(sd) } }), teams[sd].short || AB[sd]), col(sd))));
    return h('div', { class: 'mx-evl' }, h('h4', { class: 'mx-ph' }, 'Puanlar'), h('div', { class: 'mx-top3w' }, [0, 1].map((sd) => h('div', null, h('small', { class: 'mx-top3__t' }, crestEl(sd, 16), teams[sd].short || AB[sd]), col(sd)))));
  }
  let pSoon = 0; function renderPlayersSoon() { if (st.tab !== 'players') return; clearTimeout(pSoon); pSoon = setTimeout(renderPlayers, 150); }
  /** The game's player view for an engine player id (sel.player), or null without game data (dev harness, tests). */
  const pvCache = new Map();
  function pvOf(id) {
    if (!o.pview) return null; if (pvCache.has(id)) return pvCache.get(id);
    let v = null; try { v = o.pview(id) || null; } catch (e) { v = null; } pvCache.set(id, v); return v;
  }
  /** A player's face beside his name (decorative img, alt=""), or null without game data. Lists rebuilt while the match
   *  plays (board columns, Kadro, picker) pass `keep`: one node per list and player is reused, so a rebuild moves the
   *  same <img> instead of making a new one. The SVG itself is built once per player (ds/ui.js faceImg). */
  const faceKeep = new Map();
  function pface(id, size, keep) {
    if (id == null) return null;
    const k = keep ? `${keep}|${id}|${size}` : null; if (k && faceKeep.has(k)) return faceKeep.get(k);
    const pv = pvOf(id); let el = null; if (pv) { try { el = faceImg(pv, size, { cls: 'mx-pf' }); } catch (e) { el = null; } }
    if (k) faceKeep.set(k, el); return el;
  }
  /** face with the shirt number on its corner (board columns: the number keeps its place without its own column) */
  function pfNum(p, keep) {
    return h('span', { class: 'mx-pfn' }, pface(p.id, 28, keep), p.num != null ? h('i', { class: 'mx-pfn__n', 'aria-hidden': 'true' }, String(p.num)) : null);
  }
  /** the face of the player an event is about: scorer, booked player, the one coming on */
  const evFace = (e, size) => pface(e.type === 'goal' ? e.by : e.type === 'card' ? e.pid : e.in, size);
  /** event row: that face with the club's crest on its corner, or the crest alone without player data */
  const faceCr = (e, crSize, cls) => { const f = evFace(e, 24); return f ? h('span', { class: 'mx-pfc' + (cls ? ' ' + cls : '') }, f, crestEl(e.side, 13, 'mx-pfc__c')) : crestEl(e.side, crSize, cls); };
  /** Face, overall and stars for one picker row; empty without game data. starsEl reads the port, so it is guarded. */
  function pvBits(id) {
    const pv = pvOf(id); if (!pv) return { face: null, meta: null };
    let st2 = null; try { st2 = starsEl(pv, { size: 's' }); } catch (e) { st2 = null; }
    let ov = null; try { ov = ovr(pv, { size: 's' }); } catch (e) { ov = null; }
    const fc = pface(id, 28, 'pl');
    return { face: fc && h('span', { class: 'mx-pl__f' }, fc), meta: (ov || st2) ? h('span', { class: 'mx-pl__m' }, ov, st2) : null };
  }
  function renderPlayers() {
    const T = teams[userSide]; const onP = S.players.filter((p) => p.side === userSide).sort(byLine);
    const bench = T.bench || [];
    const row = (p, kind) => h('li', { class: 'mx-pl' + (st.pickOut === p.id ? ' mx-pl--sel' : '') + (st.subQ.some((q) => q.out === p.id || q.in === p.id) ? ' mx-pl--q' : '') },
      ((b) => h('button', { type: 'button', class: 'mx-pl__b' + (b.face ? ' mx-pl__b--pv' : ''), disabled: st.ended || null, onclick: () => pickPlayer(p, kind) },
        h('span', { class: 'mx-pl__n' }, p.num != null ? p.num : ''), b.face, h('span', { class: 'mx-pl__nm' }, h('span', { class: 'mx-pl__nt' }, nameOf(p.id) || p.short || p.name, p.card === 'y' ? h('i', { class: 'mx-card mx-card--y', 'aria-label': 'Sarı kart' }) : p.card === 'r' ? h('i', { class: 'mx-card mx-card--r', 'aria-label': 'Kırmızı kart' }) : null, p.inj ? h('i', { class: 'mx-inj', 'aria-label': 'Sakat' }, '+') : null), b.meta),
        h('span', { class: 'mx-pl__c', title: `Kondisyon %${Math.round(p.cond ?? 100)}` }, h('i', { style: { width: `${Math.max(0, Math.min(100, p.cond ?? 100))}%` } })),
        kind === 'xi' ? h('b', { class: 'mx-pl__r' + ((p.rating || 6) >= 7.5 ? ' hi' : (p.rating || 6) < 6 ? ' lo' : '') }, (p.rating || 6).toFixed(1).replace('.', ',')) : h('span', { class: 'mx-pl__pos' }, posTr(p.pos))))(pvBits(p.id)));
    const q = st.subQ.map((s) => h('li', null, `${nameOf(s.out)} → ${nameOf(s.in)}`, h('button', { type: 'button', class: 'mx-x', 'aria-label': 'Kaldır', onclick: () => { st.subQ = st.subQ.filter((x) => x !== s); renderPlayers(); } }, '×')));
    const tac = T.tactics || {};
    pane.replaceChildren(...[
      btn('Kadroya dön', () => { st.pickOut = null; setTab('squad'); }, { cls: 'mx-btn--ghost mx-back', title: 'Değişiklik yapmadan kadro listesine dön' }),
      h('div', { class: 'mx-h' }, `Oyuncu değişikliği (${T.subsLeft ?? 0} hak kaldı)`),
      h('p', { class: 'mx-hint' }, st.pickOut ? 'Şimdi yedeklerden girecek oyuncuyu seçin.' : 'Çıkacak oyuncuyu, ardından girecek oyuncuyu seçin (en fazla 3 sırada).'),
      st.subQ.length ? h('div', { class: 'mx-q' }, h('ol', null, q), btn('Değişiklikleri yap', () => flushSubs(false), { cls: 'mx-btn--pri' })) : null,
      h('ul', { class: 'mx-pls' }, onP.map((p) => row(p, 'xi'))),
      h('div', { class: 'mx-h' }, 'Yedekler'), h('ul', { class: 'mx-pls' }, bench.map((p) => row(p, 'bench'))),
      h('div', { class: 'mx-h' }, 'Talimat'),
      h('div', { class: 'mx-seg mx-seg--wrap', role: 'group', 'aria-label': 'Mentalite' }, MENT.map(([v, l]) => btn(l, () => { match.setTactics(userSide, { mentality: v }); renderPlayersSoon(); setTimeout(renderPlayers, 50); }, { on: tac.mentality === v, disabled: st.ended }))),
      h('div', { class: 'mx-seg mx-seg--wrap', role: 'group', 'aria-label': 'Pres' }, [[1, 'Az pres'], [2, 'Normal pres'], [3, 'Yoğun pres']].map(([v, l]) => btn(l, () => { match.setTactics(userSide, { press: v }); setTimeout(renderPlayers, 50); }, { on: tac.press === v, disabled: st.ended }))),
      h('div', { class: 'mx-seg mx-seg--wrap', role: 'group', 'aria-label': 'Tempo' }, [[1, 'Yavaş'], [2, 'Normal tempo'], [3, 'Hızlı']].map(([v, l]) => btn(l, () => { match.setTactics(userSide, { tempo: v }); setTimeout(renderPlayers, 50); }, { on: tac.tempo === v, disabled: st.ended }))),
      h('div', { class: 'mx-h' }, 'Bağırış'), h('div', { class: 'mx-seg mx-seg--wrap' }, Object.entries(SHOUT_TR).map(([k, l]) => btn(l, () => match.shout(userSide, k), { on: T.shout === k, disabled: st.ended }))),
    ].filter(Boolean));
  }
  function pickPlayer(p, kind) {
    if (kind === 'xi') { st.pickOut = st.pickOut === p.id ? null : p.id; renderPlayers(); return; }
    if (st.pickOut == null) return;
    const T = teams[userSide];
    if (canQueueSub(st.subQ, T.subsLeft ?? 0, st.pickOut, p.id)) st.subQ.push({ out: st.pickOut, in: p.id });
    st.pickOut = null; renderPlayers();
  }
  function flushSubs(atBreak) {
    if (!st.subQ.length) return; D.syncLive();
    const fails = [];
    for (const s of st.subQ) { const r = match.sub(userSide, s.out, s.in); if (r && r.ok === false) fails.push(r.reason); }
    st.subQ = fails.length && !atBreak ? st.subQ : [];
    if (fails.length) hud.tick(null, fails[0] === 'window' ? 'Değişiklik oyun durduğunda yapılacak.' : 'Değişiklik yapılamadı.', 'n'); else st.subQ = [];
    renderPlayers();
  }

  // ---------- resume ----------
  // a saved match (reload, crash, left and came back): rebuild it to the saved tick from the seed and the command log
  // (everything the event handlers use is set up by now), then record every command from here on; the save point
  // itself is the route's job (o.onCommand, ctl.snapshot())
  if (o.resume && o.resume.tick > 0) {
    try { fastForward(match, o.resume, D); st.resumed = true; } catch (err) { console.error(err); }
    // score and clock of the saved moment at once (not 0-0, 00:00 while the sprites load), and no presentation card
    const fr = D.tape.frameAt(D.ph); if (fr) { hud.score(fr.score || S.score); hud.clock(fr.clock, fr.ml || String(fr.min), fr.added || 0); }
  }
  const cmdLog = recordCommands(match, { log: (o.resume && o.resume.cmds) || [], onCmd: (l) => { if (o.onCommand) o.onCommand(l); } });

  // ---------- loop ----------
  let last = performance.now(), raf = 0, sndT = 0, statT = 0, introT = 3.5;
  setFaceSource((id) => (pvOf(id) || {}).face || null);   // figures wear the player's own skin and hair
  let spritesOk = false, assetsOk = false; const t0Mount = performance.now(); const s0 = D.update(0); let baseOk = false; stage.classList.add('is-loading'); pitch.ready.then(() => { baseOk = true; stage.classList.remove('is-loading'); performance.mark('mx-sprites'); return pitch.warm(S.players); }).then(() => { spritesOk = true; performance.mark('mx-warm'); }, () => { spritesOk = true; });   // sheets tinted behind the intro card
  const resize = () => pitch.resize();
  addEventListener('resize', resize);
  // the router mounts screens detached and attaches them later; side panels and phone rotation change the box too
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null; if (ro) ro.observe(cv);
  let celebE = null;
  /** Camera focus during a goal celebration: drift from the ball in the net to the scorer and the team-mates around him. */
  function celebFocus(s, vt) {
    if (!celebE || D.replay) return null; const u = vt - celebE.t; if (u < 0.5 || u > 7) { if (u > 7) celebE = null; return null; }
    const sc = s.players.find((q) => q.id === celebE.by); if (!sc) return null;
    const w = Math.min(1, (u - 0.5) / 1.2) * Math.min(1, (7 - u) / 1.2) * 0.8;
    return { x: s.ball.x + (sc.x - s.ball.x) * w, y: s.ball.y + (sc.y - s.ball.y) * w, vx: 0, vy: 0 };
  }
  function frame(now) {
    if (st.destroyed) return; if (!o.manualClock) raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    hud.update(dt);
    // presentation card while sprites and the crowd stream in (never start play with placeholder players)
    if (assetsOk && pitch.diag) { const bad = pitch.diag.sprites !== 'ok';   // the match runs on the simple figures while the sprites retry: say so
      if (bad && !st.gfxNote) { st.gfxNote = h('div', { class: 'mx-gfxnote', role: 'status' }, 'Oyuncu çizimleri yüklenemedi, yeniden deneniyor. Maç sürüyor.'); stage.appendChild(st.gfxNote); }
      else if (!bad && st.gfxNote) { st.gfxNote.remove(); st.gfxNote = null; } }
    if (!assetsOk) { const cr = pitch.crowd(); if (cr) cr.urgent = true; assetsOk = (spritesOk && (!cr || cr.done || now - t0Mount > 1500)) || now - t0Mount > 3500; /* the crowd fills in while play runs; never hold a black screen long */ if (cr && cr.done && !st.crowdMark) { st.crowdMark = 1; performance.mark('mx-crowd'); } if (assetsOk) { performance.mark('mx-play'); if (cr) cr.urgent = false; } if (!assetsOk) { hud.intro(!st.resumed); if (baseOk && s0) pitch.render({ s: s0, t: D.viewTime(), track: D.track, info, jumped: true, emphasis: null, replay: false, names: st.names }, dt); return; } }
    if (st.cer) { cereStep(dt); return; }
    // Sonuca git: the picture is held under the scrim, so redraw it only twice a second and leave the frame time to the engine slices
    if (st.skipping) { st.skipFr = (st.skipFr || 0) + dt; if (st.skipFr < 0.5) return; st.skipFr = 0; }
    if (introT > 0) { if (D.ph > 5) introT = Math.min(introT, 0.01); introT -= dt; hud.intro(introT > 0.4); }
    if (st.reel) { const r = reelStep(dt); if (r && r.s) { pitch.setView('tv'); pitch.setZoom(1); pitch.render({ s: r.s, t: r.t, track: D.track, info, jumped: r.jumped, replay: true, names: st.names, an: anOpts(), tape: st.reel && st.reel.tape }, dt); } return; }
    const s = D.update(introT > 0 ? 0 : dt);
    const ov = D.cameraOverride(); if (ov) { if (pitch.view !== ov.cam) pitch.setView(ov.cam); pitch.setZoom(ov.zoom); } else if (pitch.view !== st.view || pitch.zoom !== st.zoom) { pitch.setView(st.view); pitch.setZoom(st.zoom); }
    if (s && s.ball.owner != null) st.lastOwner = s.ball.owner;
    let cine = null; if (st.cut) { st.cut.t += dt; if (st.cut.t > st.cut.dur || D.replay || D.skipping) st.cut = null; else if (st.cut.t > 0) cine = cutShot(st.cut, s); }
    if (st.an.on) { anT += dt; if (anT > 0.5) { anT = 0; st.anHeat = anHeat(); renderAn(); } }
    // the board covers the pitch: no drawing at all while it is open (the match itself keeps running above)
    autoStage();
    if (s && st.board) { b2.draw(s, { userSide, names: st.names !== 'none', owner: s.ball.owner }); liveCaption(s); }
    if (s && !st.board) { pitch.render({ s, t: D.viewTime(), track: D.track, info, jumped: D.jumped || st.boardJump, names: st.names, an: anOpts(), tape: D.tape, cine, receiver: pendingReceiver(D.events, D.viewTime(), s.ball.owner), emphasis: D.emphasis, replay: !!D.replay, fade: D.fade, focus: celebFocus(s, D.viewTime()), zoomBoost: D.replay ? 0 : D.emphasis ? 0.8 : D.track.shotAt(D.viewTime()) ? 0.5 : 0 }, dt); st.boardJump = false; }
    const f = hudFrame(D, s); if (f) st.lastFrame = f;
    if (f) { hud.score(f.score || S.score); hud.clock(f.clock != null ? f.clock : S.clock, f.ml || String(f.min), f.added != null ? f.added : S.added); }
    hud.skipping(D.skipping && !D.replay);
    veil.set(D.veil());
    // a cut to the next moment: say when it is, who is attacking and the score, so the jump is easy to follow
    if (D.cut && D.cut !== st.lastCut) { st.lastCut = D.cut; const e0 = D.cut.seg.es?.[0]; const sd = e0 ? (e0.side ?? null) : null; const sc = (f && f.score) || S.score;
      if (sd != null && teams[sd]) hud.whisper({ text: `${f ? f.min : S.minute}. dakika: ${teams[sd].name} hücumda (${sc[0]}-${sc[1]})`, ms: 2600 }); }
    hud.pens(S.phase === 'pens' || S.pens ? S.pens : null);
    // now and then, when the home side is not losing, a Mexican wave goes round (cosmetic: Math.random is fine here)
    if (S.phase === 'live' && !D.skipping && !D.replay && S.score[0] >= S.score[1] && Math.random() < dt / 300 * (venue.atmo ?? 0.7)) crowdReact('wave', 52.5);
    sndT += dt; if (sndT > 0.25 && !st.ended) { sndT = 0; const bx = s ? s.ball.x : 52.5; const dirH = S.dir ? S.dir[0] : 1; const adv = dirH > 0 ? bx / 105 : 1 - bx / 105;
      SFX.setAmb(D.paused || st.ht ? 0.04 : 0.12 + 0.14 * adv); SFX.setTension(Math.max(0, (adv - 0.7) / 0.3)); for (const c of [pitch.crowd(), pitch.crowdNear()]) if (c && c.setTension) c.setTension(Math.max(0, (adv - 0.72) / 0.28));
      SFX.update({ playing: !D.paused, live: S.phase === 'live' || S.phase === 'restart', fast: st.speed >= 4 || D.skipping, score: S.score, minute: S.minute, homeShots: (teams[0].stats || {}).shots || 0 }); }
    statT += dt; if (statT > 1) { statT = 0; drawMomentum(); renderFlow(); renderWidgets(); renderSquad(); if (st.tab === 'feed') renderKeyEvents(); renderTip(); renderBoard(); { const sp = statPairs(teams)[0]; hud.possession(sp.fa === '–' ? null : userSide ? sp.b : sp.a); } if (st.tab === 'stats') renderStats(); else if (st.tab === 'players' && !st.pickOut) renderPlayersSoon(); if (!D.paused && st.subQ.length && S.phase === 'restart') flushSubs(false); }
  }

  /** Genel özet / Önemli anlar: the live 2D board while the clock rolls, the match view (3D) for every moment */
  function autoStage() {
    const sg = st.cer || st.reel || st.ended ? null : D.stage;
    if (st.boardHold && st.boardHold !== sg) st.boardHold = null;
    if (!sg || st.boardHold) { if (!sg && st.board && root.classList.contains('mx--boardauto')) setBoard(false, true, true); return; }
    const want = sg === 'board'; if (want !== st.board) setBoard(want, true, true);
    D.board = st.board;
  }
  function liveCaption(s) {
    const own = s.ball.owner != null ? S.players.find((p) => p.id === s.ball.owner) : null;
    const tx = D.skipping && D.mode !== 'full' ? `İleri sarılıyor · sıradaki önemli anda maç görüntüsüne geçilecek` : own ? `${nameOf(own.id) || own.name} topla, ${teams[own.side].short || AB[own.side]}` : 'Top oyunda';
    if (tx !== liveCap.textContent) { liveCap.textContent = tx; liveCap.classList.toggle('has-own', !!own && !(D.skipping && D.mode !== 'full')); liveCap.classList.toggle('is-ff', !!(D.skipping && D.mode !== 'full')); if (own) liveCap.style.setProperty('--k', COL(kits[own.side].main, '#C9D2CF')); }
  }

  // ---------- keyboard ----------
  function onKey(e) {
    if (st.skipping) return;
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (st.cer) { if (e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta') endCere(); return; }
    const lk = e.key.length === 1 ? e.key.toLocaleLowerCase('en') : '';
    if (lk === 'a') { setAn(st.an.on ? Object.assign({}, AN_OFF) : anPreset()); return; }
    if (st.an.on && AN_KEYS[lk]) { setAn(toggleAn(st.an, AN_KEYS[lk])); return; }
    if (lk === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) { setBoard(!st.board); return; }
    if (e.key === ' ') { e.preventDefault(); setPaused(!D.paused); }
    else if (e.key >= '1' && e.key <= '4') setSpeed(SPEEDS[+e.key - 1]);
    else if (e.key === 's' || e.key === 'S') goSub();
    else if (e.key === 't' || e.key === 'T') openTactics();
    else if (e.key === 'h' || e.key === 'H') { const ks = Object.keys(MODES); setMode(ks[(ks.indexOf(st.mode) + 1) % ks.length]); }
    else if (e.key === 'v' || e.key === 'V') setView(nextCam());
    else if (e.key === 'n' || e.key === 'N') setNames(nextNames(st.names));
    else if (e.key === 'k' || e.key === 'K') openSide(!st.side);
    else if (e.key === 'z' || e.key === 'Z') setZoom((st.zoom + 1) % 3);
    else if (e.key === 'g' || e.key === 'G') setRender(pitch.kind === '3d' ? '2d' : '3d');
    else if ((e.key === 'e' || e.key === 'E') && D.replay) { D.extendReplay(); renderControls(); }
    else if (e.key === 'r' || e.key === 'R' || e.key === 'Escape') { const d = stage.querySelector('.mx-dlg'); if (d) d.remove(); else D.skipReplay(); }
  }
  addEventListener('keydown', onKey);

  // ---------- end ----------
  /** full-time card team: crest + full short name, or crest + abbreviation on a phone (CSS picks one; never cut mid-word) */
  const endTeam = (i) => h('b', { class: 'mx-end__t', title: teams[i].name }, crest({ name: teams[i].name, colors: teams[i].colors, abbr: teams[i].abbr, short: teams[i].short, design: teams[i].design, founded: teams[i].founded }, 26),
    h('span', { class: 'mx-end__nm' }, teams[i].short), h('span', { class: 'mx-end__ab' }, AB[i]));
  function endMatch() {
    if (st.ended) return; st.ended = true; if (st.board) setBoard(false, true); renderControls(); renderPane(); hud.ended(true); renderTip();
    // the final whistle plays out, then the stadium goes quiet (no crowd bed under the result card)
    setTimeout(() => { if (st.ended) SFX.stop(); }, 2600);
    let result = null, report = null; try { result = match.result(); report = match.report(); } catch (e) { /* engine without report */ }
    // the event log travels with the result (T2: store the log for replays; never re-simulate on another device)
    if (result && !result.log) try { result.log = compactLog(D.events); } catch (e) { /* keep the result */ }
    // shot map, heat map and pass network for the result screen (T5's compact viz block)
    if (result && !result.viz && match.viz) try { result.viz = match.viz({ run: D.run.rows() }); } catch (e) { /* maps are optional */ }
    const reel = buildReel(D.goals);
    const card = h('div', { class: 'mx-end', role: 'dialog', 'aria-label': 'Maç sonu' },
      h('div', { class: 'mx-end__k' }, 'MAÇ SONU'),
      h('div', { class: 'mx-end__s' }, endTeam(0), h('span', null, `${S.score[0]}–${S.score[1]}`), endTeam(1)),
      S.pens ? h('div', { class: 'mx-end__p' }, `Penaltılar ${S.pens.score[0]}–${S.pens.score[1]}`) : null,
      h('div', { class: 'mx-dlg__b' }, reel.length ? btn('Gol özetini izle', () => { card.remove(); playReel(reel); }) : null, btn('Maç raporu', () => leave(), { cls: 'mx-btn--pri' })));
    stage.appendChild(card);
    if (o.onFullTime) try { o.onFullTime(result, report); } catch (e) { console.error(e); }
  }
  /** post-match goal reel: each goal's stored build-up, broadcast camera, then back to the end card */
  function playReel(reel) { st.reel = { list: reel, i: 0, tape: tapeFromFrames(reel[0].frames), t: reel[0].t0 }; hud.replay(true); }
  function reelStep(dt) {
    const R = st.reel; R.t += dt; const g = R.list[R.i];
    if (R.t > g.t1) { R.i++; if (R.i >= R.list.length) { st.reel = null; hud.replay(false); st.ended = false; endMatch(); return null; } R.tape = tapeFromFrames(R.list[R.i].frames); R.t = R.list[R.i].t0; R.jump = true; }
    const s = R.tape.sample(R.t); const j = !!R.jump; R.jump = false; return { s, t: R.t, jumped: j };
  }
  function leave() { destroy(); if (o.onLeave) o.onLeave(); }
  /** Left the screen with the match unfinished (another route is shown): stop drawing, sound and keys; the match waits. */
  function suspend() {
    if (st.destroyed || st.suspended) return; st.suspended = true; st.wasPaused = D.paused;
    D.paused = true; cancelAnimationFrame(raf); raf = 0; removeEventListener('keydown', onKey); removeEventListener('resize', resize);
    root.querySelector('.mx-hlpop')?.remove(); SFX.stop(); MUS.duck(false);
  }
  /** Back on the screen: the same match carries on from where it was (no ceremony, no restart). */
  function wake() {
    if (st.destroyed || !st.suspended) return; st.suspended = false;
    addEventListener('keydown', onKey); addEventListener('resize', resize); MUS.duck(true);
    D.paused = !!st.wasPaused; st.paused = D.paused; last = performance.now(); D.jumped = true; resize(); renderControls();
    if (!o.manualClock) raf = requestAnimationFrame(frame);
  }
  function destroy() {
    if (st.destroyed) return; st.destroyed = true; cancelAnimationFrame(raf); if (boardRo) boardRo.disconnect(); removeEventListener('keydown', onKey); removeEventListener('resize', resize); if (ro) ro.disconnect();
    SFX.stop(); MUS.duck(false); pitch.destroy(); hud.destroy(); if (liveRo) liveRo.disconnect(); b2.destroy();
  }

  renderControls(); renderTabs(); renderPane(); renderFlow(); SFX.setQuiet(st.speed >= 4);
  if (LS('match_board', '0') === '1') setBoard(true, true);
  if (!o.manualClock) raf = requestAnimationFrame(frame);
  let manT = performance.now();
  const ctl$ = {
    /** manual clock (frame-exact video capture): advance one frame of dt seconds */
    advance(dtS) { manT += dtS * 1000; frame(manT); return { ready: assetsOk, skipping: !!D.skipping && !D.replay, replay: !!D.replay, ph: D.ph }; }, match, director: D, pitch, hud, destroy, suspend, wake,
    /** save point: the engine tick reached and every command given so far (see match-resume.js) */
    snapshot: () => ({ tick: tickOf(match), ph: D.ph, cmds: cmdLog.slice(), ended: st.ended }), setPaused, setSpeed, setMode, setView, setZoom, setRender, setTab, setNames, setBoard, state: st, sound: SFX, music: MUS };
  return ctl$;
}

// ---------- route ----------
/**
 * The live route. The app re-renders the current screen on every world change (finishMatch is one), so the live screen is
 * kept: a re-render returns the same mounted element and the match keeps running. Leaving the route (back button, a
 * link, the shell) does NOT end the match: it is suspended in memory and carries on from the same moment when the route
 * is opened again ("Maça çık" on the pre-match screen, Devam). It is also saved (seed + kick-off inputs + command log +
 * tick, see match-resume.js) every few seconds, on every command and when the page is hidden, so a reload or a crash
 * resumes at the same minute with the same result. The save is cleared when the result is committed.
 * A fixture that already has a result goes to the result screen instead of being played again.
 */
let live = null;   // { fid, wrap, ctl, save }
function leaveLive() { if (live) { try { live.ctl && live.ctl.destroy(); } catch (e) { console.error(e); } if (live.timer) clearInterval(live.timer); live = null; } }
function persistLive() { if (live && live.save) try { live.save(); } catch (e) { console.error(e); } }
addEventListener('hashchange', () => {
  if (!live || location.hash.startsWith(`#/mac/${live.fid}/canli`)) return;
  persistLive(); try { live.ctl && live.ctl.suspend && live.ctl.suspend(); } catch (e) { console.error(e); }
});
addEventListener('pagehide', persistLive);
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistLive(); });
/** Is a live match of this fixture in progress (in memory or saved)? The pre-match screen can say "Maça dön". */
export function liveInProgress(fid) {
  if (live && live.fid === String(fid) && live.ctl && !live.ctl.state.ended) return true;
  const s = loadLive(); return !!(s && String(s.fid) === String(fid) && (s.tick | 0) > 0);
}

/** Board data from the game: the league table with our live score counted in; nothing for cups (the panel stays hidden). */
function boardSource(sel, fx) {
  try {
    const cp = fx && sel.comp ? sel.comp(fx.compId) : null;
    if (!cp || cp.kind !== 'league' || !sel.table) return {};
    let base = null;   // the standings do not change during the match: read once
    return { table: (score) => { if (!base) base = sel.table(fx.compId) || []; return liveTable(base, fx.home, fx.away, score); } };
  } catch (e) { return {}; }
}

async function routeRender(params, ctx, wrap) {
  try {
    const port = await import('../port.js'); const sel = port.sel, act = port.act;
    const fx = sel && sel.fixture ? sel.fixture(+params.id) : null;
    if (fx && fx.result) { leaveLive(); clearLive(); ctx.nav(`#/mac/${params.id}/sonuc`); return; }
    const setup0 = sel && sel.matchSetup ? sel.matchSetup(+params.id) : null;
    // a saved match of this fixture: rebuild it at the saved minute with the kick-off inputs it had (no ceremony)
    const date = sel && sel.date ? sel.date() : undefined;
    const engine = await import('../../match/engine.js');
    // a save from an older engine replays on that engine (engineV); one this build cannot replay starts the match afresh
    const saved = loadLive(); const resume = setup0 && matchesSetup(saved, params.id, setup0, date) && resumable(saved, engine.ENGINE_V) ? saved : null;
    if (saved && !resume) clearLive();
    const engineV = resume ? engineOf(resume) : engine.ENGINE_V;
    const inputs = resume ? resume.inputs : setup0 ? captureInputs(setup0) : null;
    const setup = resume ? applyInputs(setup0, resume.inputs) : setup0;
    if (!setup) { wrap.append(h('div', { class: 'k-empty' }, h('p', { class: 'k-empty__t' }, 'Canlı maç hazırlanamadı'), h('p', { class: 'k-empty__x' }, 'Maç kurulumu bulunamadı.'))); return; }
    let openTeamTalk = null; try { ({ openTeamTalk } = await import('./gameday.js')); } catch (e) { /* T5 scene not present */ }
    let openScreenSheet = null; try { ({ openScreenSheet } = await import('./sheet.js')); } catch (e) { /* optional */ }
    let openLiveTactics = null; try { ({ openLiveTactics } = await import('./live-tactics.js')); } catch (e) { console.warn(e); }
    const root = h('div', { class: 'mx-host on-dark' }); wrap.append(root);
    let ctl = null;
    const save = () => { if (!ctl || ctl.state.destroyed) return; const sn = ctl.snapshot(); if (sn.ended) return; saveLive({ fid: String(params.id), seed: setup.seed, date, tick: sn.tick, ph: sn.ph, cmds: sn.cmds, inputs, ev: engineV }); };
    ctl = mountMatch(root, Object.assign({ engine }, setup, {
      resume: resume ? { tick: resume.tick, ph: resume.ph, cmds: resume.cmds } : undefined, engineV,
      onCommand: () => save(),
      // the dressing-room scene (T5) holds the second half until the talk is done
      onHalfTime: openTeamTalk ? (c) => new Promise((res) => { const sc = c && c.match ? c.match.state.score : null; const us = setup.userSide || 0;
        let r = null; try { r = openTeamTalk('ht', params.id, { score: sc ? [sc[us], sc[1 - us]] : undefined, onDone: () => res() }); } catch (e) { console.error(e); } if (!r) res(false); }) : undefined,   // false: no scene, the screen's own resume button
      openSheet: openScreenSheet || undefined,
      openTactics: openLiveTactics || undefined,
      pview: sel && sel.player ? (id) => sel.player(id) : undefined,   // faces, overall and stars in the player list
      board: boardSource(sel, fx),   // "Pano": live league table (other matches of the day are simulated after ours, so no live scores)
      onFullTime: (result, report) => { clearLive(); if (live) { clearInterval(live.timer); live.save = null; } try { if (act && act.finishMatch) act.finishMatch(+params.id, result, report); } catch (e) { console.error(e); } },
      onLeave: () => { leaveLive(); ctx.nav(`#/mac/${params.id}/sonuc`); },
    }));
    if (live && live.wrap === wrap) {
      live.ctl = ctl; live.save = save; live.sel = sel; save();
      live.timer = setInterval(() => { if (live && live.ctl === ctl && !ctl.state.suspended) save(); }, 4000);
      // left while the screen was still loading: hold it like any other suspended match
      if (!location.hash.startsWith(`#/mac/${live.fid}/canli`)) ctl.suspend();
    } else ctl.destroy();
  } catch (err) { console.error(err); wrap.append(h('p', { class: 'k-empty__x' }, String(err && err.message || err))); }
}
try {
  const { register } = await import('../router.js');
  register({ id: 'live', path: 'mac/:id/canli', section: 'comps', title: 'Canlı maç', noShell: true, render: (params, ctx) => {
    if (live && live.fid === String(params.id)) {   // re-render while playing, or back on the route: the same match carries on
      const done = (() => { try { const f = live.sel && live.sel.fixture(+params.id); return !!(f && f.result); } catch (e) { return false; } })();
      if (done && !(live.ctl && live.ctl.state.ended)) { leaveLive(); clearLive(); setTimeout(() => ctx.nav(`#/mac/${params.id}/sonuc`), 0); return h('div', { class: 'mx-wrap' }); }
      try { live.ctl && live.ctl.wake && live.ctl.wake(); } catch (e) { console.error(e); }
      return live.wrap;
    }
    leaveLive();
    const wrap = h('div', { class: 'mx-wrap' }); live = { fid: String(params.id), wrap, ctl: null };
    globalThis.__mxLive = live;   // QA/test hook (Playwright reads ctl.snapshot() and the director)
    routeRender(params, ctx, wrap); return wrap;
  } });
} catch (e) { /* loaded outside the app (harness/tests) */ }

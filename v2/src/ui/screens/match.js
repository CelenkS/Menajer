/**
 * Live match screen ("Canlı maç"): pitch canvas + HUD, side panel (Anlatım | İstatistik | Oyuncular),
 * controls (playback | flow | management | utility), stadium sound and music, half/full-time hooks,
 * penalty shoot-out view, highlight modes with real build-up, goal replays, post-match reel.
 *
 * Route: register({ id:'live', path:'mac/:id/canli' }) (see studio/requests/t3.md from T5).
 * Programmatic: mountMatch(root, opts) → controller (used by the route and by tests/render/match-harness.html).
 * @module ui/screens/match
 */
import { createDirector, MODES } from '../../render/highlights.js';
import { createPitch } from '../../render/pitch.js';
import { resolveKits, lookFor } from '../../render/sprites.js';
import { createHud, hudFrame } from '../../render/hud.js';
import { lineFor, momentum } from '../../render/commentary.js';
import { wrapEngine } from '../../render/adapter.js';
import { buildReel } from '../../render/replay.js';
import { tapeFromFrames } from '../../render/tape.js';
import { ZOOMS } from '../../render/camera.js';
import * as SFX from '../../audio/sfx.js';
import * as MUS from '../../audio/music.js';

const SPEEDS = [1, 2, 4, 8];
const SHOUT_TR = { encourage: 'Cesaretlendir', demand: 'Daha fazlasını iste', calm: 'Sakinleş', focus: 'Konsantre ol', press: 'Bastırın', tighten: 'Kapanın', attack: 'Hücuma çıkın', waste: 'Oyunu yavaşlat' };
const MENT = [[1, 'Çok savunma'], [2, 'Savunma'], [3, 'Dengeli'], [4, 'Hücum'], [5, 'Çok hücum']];
const STAT_ROWS = [['poss', 'Topa sahip olma', (v) => `%${v}`], ['shots', 'Şut'], ['sot', 'İsabetli şut'], ['xg', 'Gol beklentisi (xG)', (v) => (+v).toFixed(2)], ['big', 'Net fırsat'], ['corners', 'Korner'], ['fouls', 'Faul'],
  ['passPct', 'Pas isabeti', (v) => `%${v}`], ['saves', 'Kurtarış'], ['offsides', 'Ofsayt'], ['yel', 'Sarı kart'], ['red', 'Kırmızı kart']];

const LS = (k, d) => { try { const v = localStorage.getItem('menajer2_' + k); return v == null ? d : v; } catch (e) { return d; } };
const LSset = (k, v) => { try { localStorage.setItem('menajer2_' + k, String(v)); } catch (e) { /* private */ } };
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') Object.assign(e.style, v); else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
/** Team stats → display numbers (pure; exported for tests). */
export function statPairs(teams) {
  const g = (i, k) => { const s = teams[i].stats || {}; if (k === 'passPct') return s.passes ? Math.round(100 * (s.passOk || 0) / s.passes) : 0; return s[k] != null ? s[k] : 0; };
  return STAT_ROWS.map(([k, label, f]) => ({ k, label, a: g(0, k), b: g(1, k), fa: f ? f(g(0, k)) : String(g(0, k)), fb: f ? f(g(1, k)) : String(g(1, k)) }));
}
/** Is a sub legal to queue? (pure) */
export function canQueueSub(queue, subsLeft, outId, inId) {
  if (queue.length >= Math.min(3, subsLeft)) return false;
  return !queue.some((q) => q.out === outId || q.in === inId);
}

/**
 * Mount the live match.
 * @param {HTMLElement} root
 * @param {{ match?:any, engine?:{createMatch:Function}, home:any, away:any, seed?:number, comp?:{name?:string, euro?:boolean, round?:string, ko?:boolean, pens?:boolean, et?:boolean, derby?:boolean},
 *   venue?:{stadium?:string, city?:string, seats?:number, attendance?:number, night?:boolean, atmo?:number, awayFill?:number}, userSide?:number, fav?:number,
 *   assets?:{sprites?:string, audio?:string}, director?:{fixedSegs?:number[][], compactReplay?:boolean}, mode?:string, speed?:number, autoplay?:boolean, lite?:boolean,
 *   onHalfTime?:(ctl:any)=>Promise<void|false>|void|false, onFullTime?:(result:any, report:any)=>void, onLeave?:()=>void, openSheet?:(hash:string)=>void }} o
 */
export function mountMatch(root, o) {
  const userSide = o.userSide ?? 0; const venue = o.venue || {}; const comp = o.comp || {};
  const att = venue.attendance || 15000; const seats = venue.seats || Math.max(att, 20000);
  const match = o.match || wrapEngine(o.engine.createMatch({ home: o.home, away: o.away, seed: o.seed ?? 1, attendance: att, comp, pauseAtBreaks: true }), { home: o.home, away: o.away, attendance: att });
  const S = match.state; const teams = S.teams;
  const kits = resolveKits(teams[0], teams[1]);
  const phone = matchMedia('(max-width: 760px), (max-height: 520px)').matches; const coarse = matchMedia('(pointer: coarse)').matches;
  const lite = o.lite ?? (phone && coarse);

  // ---------- layout ----------
  root.classList.add('mx'); root.replaceChildren();
  const stage = h('div', { class: 'mx-stage' }); const cv = h('canvas', { class: 'mx-cv', 'aria-label': 'Maç sahası' }); stage.appendChild(cv);
  const ctl = h('div', { class: 'mx-ctl', role: 'toolbar', 'aria-label': 'Maç kontrolleri' });
  const side = h('aside', { class: 'mx-side' });
  root.append(stage, ctl, side);
  const hud = createHud(stage, { home: teams[0], away: teams[1], comp, venue: { stadium: venue.stadium, city: venue.city, attendance: att } });

  // ---------- state ----------
  const st = { speed: +(o.speed || LS('match_speed', 1)) || 1, mode: o.mode || LS('match_hl', 'full'), paused: o.autoplay === false, view: LS('match_view', 'tv'), zoom: +LS('match_zoom', 1), tab: 'feed', subQ: [], ended: false, ht: false, destroyed: false, lastStatT: 0, feedN: 0, pickOut: null };
  if (!MODES[st.mode]) st.mode = 'full'; if (!SPEEDS.includes(st.speed)) st.speed = 1;
  const names = new Map(); const allRaw = () => (match.teams || []).flatMap((T) => [...(T.xi || []), ...(T.bench || [])]);
  const nameOf = (id) => { if (names.has(id)) return names.get(id); const p = S.players.find((q) => q.id === id) || teams.flatMap((t) => t.bench || []).find((q) => q.id === id) || allRaw().find((q) => q.id === id); const n = p ? p.short || p.name : ''; if (p) names.set(id, n); return n; };
  const infoMap = new Map();
  const info = (id) => { let i = infoMap.get(id); if (!i) { const p = S.players.find((q) => q.id === id) || teams.flatMap((t) => t.bench || []).find((q) => q.id === id); if (!p) return null; i = { side: p.side, gk: !!p.gk, num: p.num, short: p.short, look: lookFor(p) }; infoMap.set(id, i); } return i; };
  const feed = []; // {min, txt, kind, side}

  // ---------- director ----------
  const D = createDirector(match, Object.assign({}, o.director || {}, {
    mode: st.mode, speed: st.speed,
    onDisplay: (e, inf) => onEvent(e, inf),
    onPhase: (k) => onPhase(k),
  }));
  D.paused = st.paused;

  // ---------- pitch ----------
  const pitch = createPitch(cv, {
    base: (o.assets && o.assets.sprites) || 'assets/sprites/', kits, view: st.view, zoom: st.zoom, lite, night: venue.night !== false, big: seats > 30000, city: (venue.city || '').toLocaleUpperCase('tr'),
    crowd: { fill: Math.min(1, att / seats), awayFill: venue.awayFill ?? 0.6, hc: kits[0].main, hc2: kits[0].sec, ac: kits[1].main, ac2: kits[1].sec, atmo: venue.atmo ?? 0.7, name: teams[0].short },
  });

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
    if (ln) { feed.push({ min: e.min, txt: ln.txt, kind: ln.kind, side: e.side }); if (feed.length > 400) feed.shift(); if (!inf.skipped) hud.tick(e.min, ln.txt, ln.kind); if (st.tab === 'feed') renderFeed(true); }
    // sound + crowd
    const k = SFX.onEvent(e, { score: hudScore(e), minute: e.min, quiet, derby: !!comp.derby, attMood: 0.5, sideOf: (pid) => { const i = info(pid); return i ? i.side : 0; } });
    if (k && !inf.skipped) crowdReact(k, e.x != null ? e.x : S.ball.x);
    // flashes & camera
    if (inf.skipped) return;
    if (e.type === 'goal') { hud.flash('goal', 'GOL', `${nameOf(e.by)} ${e.min}'`, 3200); pitch.shake(0.8); if (!e.og) celebE = e; }
    else if (e.type === 'card' && e.card === 'r') hud.flash('red', 'KIRMIZI KART', nameOf(e.pid));
    else if (e.type === 'penalty') hud.flash('pen', 'PENALTI', teams[e.side].short);
    else if (e.type === 'post') pitch.shake(0.35);
    if (e.type === 'restart') hud.setPiece(e.kind === 'corner' ? `Korner · ${teams[e.side].short}` : e.kind === 'freekick' ? `Serbest vuruş · ${teams[e.side].short}` : e.kind === 'penalty' ? `Penaltı · ${teams[e.side].short}` : '');
    else if (e.type === 'pass' || e.type === 'shot') hud.setPiece('');
    if (e.type === 'sub' || e.type === 'card' || e.type === 'injury') renderPlayersSoon();
  }
  const hudScore = (e) => (e.type === 'goal' && e.score ? e.score : S.score);

  async function onPhase(k) {
    if (st.destroyed) return;
    if (k === 'replay') { hud.replay(true); return; }
    if (k === 'replayEnd') { hud.replay(false); return; }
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

  // ---------- controls ----------
  const btn = (label, onClick, o2 = {}) => h('button', { type: 'button', class: 'mx-btn' + (o2.on ? ' mx-btn--on' : '') + (o2.cls ? ' ' + o2.cls : ''), 'aria-pressed': o2.on != null ? String(!!o2.on) : null, title: o2.title || null, 'aria-label': o2.aria || null, onclick: onClick, disabled: o2.disabled || null }, label);
  function renderControls() {
    const grp = (...k) => h('div', { class: 'mx-grp' }, ...k);
    ctl.replaceChildren(
      grp(btn(D.paused ? '▶' : '❚❚', () => setPaused(!D.paused), { aria: D.paused ? 'Oynat (Boşluk)' : 'Duraklat (Boşluk)', title: 'Boşluk', cls: 'mx-btn--play' }),
        h('div', { class: 'mx-seg', role: 'group', 'aria-label': 'Hız' }, SPEEDS.map((s, i) => btn(`${s}x`, () => setSpeed(s), { on: st.speed === s, title: `Hız ${s}x (${i + 1})` })))),
      grp(h('div', { class: 'mx-seg', role: 'group', 'aria-label': 'Özet modu' }, Object.entries(MODES).map(([k, l]) => btn(l, () => setMode(k), { on: st.mode === k, title: 'H' }))),
        D.replay ? btn('Tekrarı geç', () => D.skipReplay(), { title: 'R' }) : null),
      grp(btn(`Değişiklik ${teams[userSide].subsLeft ?? ''}`, () => { setTab('players'); }, { title: 'S', disabled: st.ended }),
        btn('Taktik', () => openTactics(), { title: 'T', disabled: st.ended }),
        h('label', { class: 'mx-sel' }, h('span', { class: 'sr' }, 'Bağırış'), h('select', { onchange: (ev) => { if (ev.target.value) { match.shout(userSide, ev.target.value); ev.target.value = ''; } }, disabled: st.ended || null },
          h('option', { value: '' }, 'Bağır…'), Object.entries(SHOUT_TR).map(([k, l]) => h('option', { value: k }, l))))),
      grp(btn(pitch.view === 'top' ? '2D' : 'TV', () => setView(pitch.view === 'top' ? 'tv' : 'top'), { title: 'Kamera (V)' }),
        btn(ZOOMS[st.zoom], () => setZoom((st.zoom + 1) % 3), { title: 'Yakınlık (Z)' }),
        btn('♪', () => { MUS.toggle(); renderControls(); }, { on: MUS.isOn(), title: 'Müzik', aria: 'Müzik aç/kapat' }),
        btn('🔈', () => { SFX.toggle(); renderControls(); }, { on: SFX.isOn(), title: 'Stadyum sesi', aria: 'Stadyum sesi aç/kapat' }),
        st.ended ? btn('Maç sonu', () => leave(), { cls: 'mx-btn--pri' }) : btn('Sonuca git', () => askSkip(), { title: 'Maçı sona kadar oynat' })),
    );
  }
  function setPaused(p) { D.paused = p; st.paused = p; renderControls(); }
  function setSpeed(s) { st.speed = s; D.setSpeed(s); LSset('match_speed', s); SFX.setQuiet(s >= 4); renderControls(); }
  function setMode(m) { st.mode = m; D.setMode(m); LSset('match_hl', m); renderControls(); }
  function setView(v) { st.view = v; pitch.setView(v); LSset('match_view', v); renderControls(); }
  function setZoom(z) { st.zoom = z; pitch.setZoom(z); LSset('match_zoom', z); renderControls(); }
  function openTactics() {
    if (o.openSheet) { setPaused(true); o.openSheet('#/taktik'); return; }
    setTab('players');
  }
  function askSkip() {
    const dlg = h('div', { class: 'mx-dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Sonuca git' },
      h('p', null, 'Maç sona kadar oynatılacak. Değişiklik ve taktik yapamazsınız.'),
      h('div', { class: 'mx-dlg__b' }, btn('Vazgeç', () => dlg.remove()), btn('Sonuca git', () => { dlg.remove(); SFX.stop(); D.skipToEnd(); }, { cls: 'mx-btn--pri' })));
    stage.appendChild(dlg); dlg.querySelector('.mx-btn--pri').focus();
  }

  // ---------- side panel ----------
  const tabs = h('div', { class: 'mx-tabs', role: 'tablist' }); const pane = h('div', { class: 'mx-pane' }); side.append(tabs, pane);
  const momCv = h('canvas', { class: 'mx-mom', width: 320, height: 46, 'aria-label': 'Maç akışı' });
  function setTab(t) { st.tab = t; renderTabs(); renderPane(); }
  function renderTabs() { tabs.replaceChildren(...[['feed', 'Anlatım'], ['stats', 'İstatistik'], ['players', 'Oyuncular']].map(([k, l]) => h('button', { role: 'tab', 'aria-selected': String(st.tab === k), class: 'mx-tab', onclick: () => setTab(k) }, l))); }
  function renderPane() { if (st.tab === 'feed') renderFeed(); else if (st.tab === 'stats') renderStats(); else renderPlayers(); }
  let feedList = null;
  function renderFeed(append) {
    if (!append || !feedList || !pane.contains(feedList)) { feedList = h('ol', { class: 'mx-feed' }); pane.replaceChildren(h('div', { class: 'mx-h' }, 'MAÇ AKIŞI'), momCv, feedList); st.feedN = 0; }
    for (let i = st.feedN; i < feed.length; i++) { const f = feed[i]; feedList.prepend(h('li', { class: `mx-fi mx-fi--${f.kind}` }, h('span', { class: 'mx-fi__m' }, f.min != null ? `${f.min}'` : ''), h('i', { class: 'mx-fi__g', style: f.side != null ? { background: kits[f.side].main } : null }), h('span', null, f.txt))); }
    st.feedN = feed.length; while (feedList.children.length > 150) feedList.lastChild.remove();
  }
  function drawMomentum() {
    const g = momCv.getContext('2d'); const W = momCv.width, H = momCv.height; g.clearRect(0, 0, W, H);
    const t = D.viewTime(); const n = 48; const span = Math.max(600, t); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, H / 2, W, 1);
    for (let i = 0; i < n; i++) { const tt = (i + 1) / n * span; if (tt > t + 1) break; const v = momentum(D.events, tt, 240); const bh = Math.abs(v) * (H / 2 - 2); g.fillStyle = v >= 0 ? kits[0].main : kits[1].main; g.globalAlpha = 0.85; g.fillRect(i * W / n + 1, v >= 0 ? H / 2 - bh : H / 2 + 1, W / n - 2, bh); }
    g.globalAlpha = 1; g.fillStyle = '#ECE8E1'; for (const e of D.events) { if (e.type !== 'goal' || e.t > t) continue; const x = Math.min(W - 3, e.t / span * W); g.beginPath(); g.arc(x, e.side ? H - 5 : 5, 3, 0, 7); g.fill(); }
  }
  function renderStats() {
    const rows = statPairs(teams);
    const shotMap = h('div', { class: 'mx-shots', 'aria-label': 'Şut haritası' });
    const svgNS = 'http://www.w3.org/2000/svg'; const sv = document.createElementNS(svgNS, 'svg'); sv.setAttribute('viewBox', '0 0 105 68'); sv.setAttribute('class', 'mx-shots__svg');
    const r = (x, y, w, hh) => { const e = document.createElementNS(svgNS, 'rect'); e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('width', w); e.setAttribute('height', hh); return e; };
    sv.append(r(0, 0, 105, 68), r(0, 13.84, 16.5, 40.32), r(88.5, 13.84, 16.5, 40.32)); const ln = document.createElementNS(svgNS, 'line'); ln.setAttribute('x1', 52.5); ln.setAttribute('x2', 52.5); ln.setAttribute('y1', 0); ln.setAttribute('y2', 68); sv.append(ln);
    for (const e of D.events) { if (e.type !== 'shot' || e.t > D.viewTime()) continue; const raw = e.raw || {}; let x = raw.x, y = raw.y; if (x == null) continue; const right = e.side === 0; if ((x > 52.5) !== right) { x = 105 - x; y = 68 - y; }
      const c = document.createElementNS(svgNS, 'circle'); c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 0.9 + Math.sqrt(e.xg || 0.02) * 3.2); c.setAttribute('fill', kits[e.side].main); c.setAttribute('class', e.outcome === 'goal' ? 'g' : ''); sv.append(c); }
    shotMap.append(sv);
    pane.replaceChildren(h('div', { class: 'mx-h' }, 'İSTATİSTİK'),
      h('div', { class: 'mx-st__hd' }, h('b', null, teams[0].abbr), h('span'), h('b', null, teams[1].abbr)),
      h('dl', { class: 'mx-st' }, rows.map((rw) => { const tot = (+rw.a) + (+rw.b) || 1; return h('div', { class: 'mx-st__r' }, h('dd', null, rw.fa), h('dt', null, rw.label, h('span', { class: 'mx-st__bar' }, h('i', { style: { width: `${100 * rw.a / tot}%`, background: kits[0].main } }), h('i', { style: { width: `${100 * rw.b / tot}%`, background: kits[1].main } }))), h('dd', null, rw.fb)); })),
      h('div', { class: 'mx-h' }, 'ŞUT HARİTASI'), shotMap);
  }
  let pSoon = 0; function renderPlayersSoon() { if (st.tab !== 'players') return; clearTimeout(pSoon); pSoon = setTimeout(renderPlayers, 150); }
  function renderPlayers() {
    const T = teams[userSide]; const onP = S.players.filter((p) => p.side === userSide).sort((a, b) => (b.gk - a.gk) || (a.num - b.num));
    const bench = T.bench || [];
    const row = (p, kind) => h('li', { class: 'mx-pl' + (st.pickOut === p.id ? ' mx-pl--sel' : '') + (st.subQ.some((q) => q.out === p.id || q.in === p.id) ? ' mx-pl--q' : '') },
      h('button', { type: 'button', class: 'mx-pl__b', disabled: st.ended || null, onclick: () => pickPlayer(p, kind) },
        h('span', { class: 'mx-pl__n' }, p.num != null ? p.num : ''), h('span', { class: 'mx-pl__nm' }, p.short || p.name, p.card === 'y' ? h('i', { class: 'mx-card mx-card--y', 'aria-label': 'Sarı kart' }) : p.card === 'r' ? h('i', { class: 'mx-card mx-card--r', 'aria-label': 'Kırmızı kart' }) : null, p.inj ? h('i', { class: 'mx-inj', 'aria-label': 'Sakat' }, '+') : null),
        h('span', { class: 'mx-pl__c', title: `Kondisyon %${Math.round(p.cond ?? 100)}` }, h('i', { style: { width: `${Math.max(0, Math.min(100, p.cond ?? 100))}%` } })),
        kind === 'xi' ? h('b', { class: 'mx-pl__r' + ((p.rating || 6) >= 7.5 ? ' hi' : (p.rating || 6) < 6 ? ' lo' : '') }, (p.rating || 6).toFixed(1)) : h('span', { class: 'mx-pl__pos' }, p.pos || '')));
    const q = st.subQ.map((s) => h('li', null, `${nameOf(s.out)} → ${nameOf(s.in)}`, h('button', { type: 'button', class: 'mx-x', 'aria-label': 'Kaldır', onclick: () => { st.subQ = st.subQ.filter((x) => x !== s); renderPlayers(); } }, '×')));
    const tac = T.tactics || {};
    pane.replaceChildren(
      h('div', { class: 'mx-h' }, `DEĞİŞİKLİK · ${T.subsLeft ?? 0} hak`),
      h('p', { class: 'mx-hint' }, st.pickOut ? 'Şimdi yedeklerden girecek oyuncuyu seçin.' : 'Çıkacak oyuncuyu, ardından girecek oyuncuyu seçin (en fazla 3 sırada).'),
      st.subQ.length ? h('div', { class: 'mx-q' }, h('ol', null, q), btn('Değişiklikleri yap', () => flushSubs(false), { cls: 'mx-btn--pri' })) : null,
      h('ul', { class: 'mx-pls' }, onP.map((p) => row(p, 'xi'))),
      h('div', { class: 'mx-h' }, 'YEDEKLER'), h('ul', { class: 'mx-pls' }, bench.map((p) => row(p, 'bench'))),
      h('div', { class: 'mx-h' }, 'TALİMAT'),
      h('div', { class: 'mx-seg mx-seg--wrap', role: 'group', 'aria-label': 'Mentalite' }, MENT.map(([v, l]) => btn(l, () => { match.setTactics(userSide, { mentality: v }); renderPlayersSoon(); setTimeout(renderPlayers, 50); }, { on: tac.mentality === v, disabled: st.ended }))),
      h('div', { class: 'mx-seg mx-seg--wrap', role: 'group', 'aria-label': 'Pres' }, [[1, 'Az pres'], [2, 'Normal pres'], [3, 'Yoğun pres']].map(([v, l]) => btn(l, () => { match.setTactics(userSide, { press: v }); setTimeout(renderPlayers, 50); }, { on: tac.press === v, disabled: st.ended }))),
      h('div', { class: 'mx-seg mx-seg--wrap', role: 'group', 'aria-label': 'Tempo' }, [[1, 'Yavaş'], [2, 'Normal tempo'], [3, 'Hızlı']].map(([v, l]) => btn(l, () => { match.setTactics(userSide, { tempo: v }); setTimeout(renderPlayers, 50); }, { on: tac.tempo === v, disabled: st.ended }))),
      h('div', { class: 'mx-h' }, 'BAĞIRIŞ'), h('div', { class: 'mx-seg mx-seg--wrap' }, Object.entries(SHOUT_TR).map(([k, l]) => btn(l, () => match.shout(userSide, k), { on: T.shout === k, disabled: st.ended }))),
    );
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

  // ---------- loop ----------
  let last = performance.now(), raf = 0, sndT = 0, statT = 0, introT = 3.5;
  let spritesOk = false, assetsOk = false; const t0Mount = performance.now(); const s0 = D.update(0); let baseOk = false; pitch.ready.then(() => { baseOk = true; performance.mark('mx-sprites'); return pitch.warm(S.players); }).then(() => { spritesOk = true; performance.mark('mx-warm'); }, () => { spritesOk = true; });   // sheets tinted behind the intro card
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
    // presentation card while sprites and the crowd stream in (never start play with placeholder players)
    if (!assetsOk) { const cr = pitch.crowd(); if (cr) cr.urgent = true; assetsOk = (spritesOk && (!cr || cr.done || now - t0Mount > 6000)) || now - t0Mount > 12000; if (cr && cr.done && !st.crowdMark) { st.crowdMark = 1; performance.mark('mx-crowd'); } if (assetsOk) { performance.mark('mx-play'); if (cr) cr.urgent = false; } if (!assetsOk) { hud.intro(true); if (baseOk && s0) pitch.render({ s: s0, t: D.viewTime(), track: D.track, info, jumped: true, emphasis: null, replay: false }, dt); return; } }
    if (introT > 0) { if (D.ph > 5) introT = 0; introT -= dt; hud.intro(introT > 0.4); }
    if (st.reel) { const r = reelStep(dt); if (r && r.s) { pitch.setView('tv'); pitch.setZoom(1); pitch.render({ s: r.s, t: r.t, track: D.track, info, jumped: r.jumped, replay: true }, dt); } return; }
    const s = D.update(introT > 0 ? 0 : dt);
    const ov = D.cameraOverride(); if (ov) { if (pitch.view !== ov.cam) pitch.setView(ov.cam); pitch.setZoom(ov.zoom); } else if (pitch.view !== st.view || pitch.zoom !== st.zoom) { pitch.setView(st.view); pitch.setZoom(st.zoom); }
    if (s) pitch.render({ s, t: D.viewTime(), track: D.track, info, jumped: D.jumped, emphasis: D.emphasis, replay: !!D.replay, fade: D.fade, focus: celebFocus(s, D.viewTime()), zoomBoost: D.replay ? 0 : D.emphasis ? 0.8 : D.track.shotAt(D.viewTime()) ? 0.5 : 0 }, dt);
    const f = hudFrame(D, s);
    if (f) { hud.score(f.score || S.score); hud.clock(f.clock != null ? f.clock : S.clock, f.ml || String(f.min), S.added); }
    hud.skipping(D.skipping && !D.replay);
    hud.pens(S.phase === 'pens' || S.pens ? S.pens : null);
    sndT += dt; if (sndT > 0.25) { sndT = 0; const bx = s ? s.ball.x : 52.5; const dirH = S.dir ? S.dir[0] : 1; const adv = dirH > 0 ? bx / 105 : 1 - bx / 105;
      SFX.setAmb(D.paused || st.ht ? 0.04 : 0.12 + 0.14 * adv); SFX.setTension(Math.max(0, (adv - 0.7) / 0.3)); for (const c of [pitch.crowd(), pitch.crowdNear()]) if (c && c.setTension) c.setTension(Math.max(0, (adv - 0.72) / 0.28));
      SFX.update({ playing: !D.paused, live: S.phase === 'live' || S.phase === 'restart', fast: st.speed >= 4 || D.skipping, score: S.score, minute: S.minute, homeShots: (teams[0].stats || {}).shots || 0 }); }
    statT += dt; if (statT > 1) { statT = 0; if (st.tab === 'feed') drawMomentum(); else if (st.tab === 'stats') renderStats(); else if (st.tab === 'players' && !st.pickOut) renderPlayersSoon(); if (!D.paused && st.subQ.length && S.phase === 'restart') flushSubs(false); }
  }

  // ---------- keyboard ----------
  function onKey(e) {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === ' ') { e.preventDefault(); setPaused(!D.paused); }
    else if (e.key >= '1' && e.key <= '4') setSpeed(SPEEDS[+e.key - 1]);
    else if (e.key === 's' || e.key === 'S') setTab('players');
    else if (e.key === 't' || e.key === 'T') openTactics();
    else if (e.key === 'h' || e.key === 'H') { const ks = Object.keys(MODES); setMode(ks[(ks.indexOf(st.mode) + 1) % ks.length]); }
    else if (e.key === 'v' || e.key === 'V') setView(pitch.view === 'top' ? 'tv' : 'top');
    else if (e.key === 'z' || e.key === 'Z') setZoom((st.zoom + 1) % 3);
    else if (e.key === 'r' || e.key === 'R' || e.key === 'Escape') { const d = stage.querySelector('.mx-dlg'); if (d) d.remove(); else D.skipReplay(); }
  }
  addEventListener('keydown', onKey);

  // ---------- end ----------
  function endMatch() {
    if (st.ended) return; st.ended = true; renderControls(); renderPane();
    let result = null, report = null; try { result = match.result(); report = match.report(); } catch (e) { /* engine without report */ }
    const reel = buildReel(D.goals);
    const card = h('div', { class: 'mx-end', role: 'dialog', 'aria-label': 'Maç sonu' },
      h('div', { class: 'mx-end__k' }, 'MAÇ SONU'),
      h('div', { class: 'mx-end__s' }, h('b', null, teams[0].short), h('span', null, `${S.score[0]}–${S.score[1]}`), h('b', null, teams[1].short)),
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
  function destroy() {
    if (st.destroyed) return; st.destroyed = true; cancelAnimationFrame(raf); removeEventListener('keydown', onKey); removeEventListener('resize', resize); if (ro) ro.disconnect();
    SFX.stop(); MUS.duck(false); pitch.destroy(); hud.destroy();
  }

  renderControls(); renderTabs(); renderPane(); SFX.setQuiet(st.speed >= 4);
  if (!o.manualClock) raf = requestAnimationFrame(frame);
  let manT = performance.now();
  const ctl$ = {
    /** manual clock (frame-exact video capture): advance one frame of dt seconds */
    advance(dtS) { manT += dtS * 1000; frame(manT); return { ready: assetsOk, skipping: !!D.skipping && !D.replay, replay: !!D.replay, ph: D.ph }; }, match, director: D, pitch, hud, destroy, setPaused, setSpeed, setMode, setView, setZoom, setTab, state: st, sound: SFX, music: MUS };
  return ctl$;
}

// ---------- route ----------
/**
 * The live route. The app re-renders the current screen on every world change (finishMatch is one), so the live screen is
 * kept: a re-render returns the same mounted element and the match keeps running. It is destroyed when the route is left.
 * A fixture that already has a result goes to the result screen instead of being played again.
 */
let live = null;   // { fid, wrap, ctl }
function leaveLive() { if (live) { try { live.ctl && live.ctl.destroy(); } catch (e) { console.error(e); } live = null; } }
addEventListener('hashchange', () => { if (live && !location.hash.startsWith(`#/mac/${live.fid}/canli`)) leaveLive(); });

async function routeRender(params, ctx, wrap) {
  try {
    const port = await import('../port.js'); const sel = port.sel, act = port.act;
    const fx = sel && sel.fixture ? sel.fixture(+params.id) : null;
    if (fx && fx.result) { leaveLive(); ctx.nav(`#/mac/${params.id}/sonuc`); return; }
    const setup = sel && sel.matchSetup ? sel.matchSetup(+params.id) : null;
    if (!setup) { wrap.append(h('div', { class: 'k-empty' }, h('p', { class: 'k-empty__t' }, 'Canlı maç hazırlanamadı'), h('p', { class: 'k-empty__x' }, 'Maç kurulumu bulunamadı.'))); return; }
    const engine = await import('../../match/engine.js');
    let openTeamTalk = null; try { ({ openTeamTalk } = await import('./gameday.js')); } catch (e) { /* T5 scene not present */ }
    let openScreenSheet = null; try { ({ openScreenSheet } = await import('./sheet.js')); } catch (e) { /* optional */ }
    const root = h('div', { class: 'mx-host on-dark' }); wrap.append(root);
    const ctl = mountMatch(root, Object.assign({ engine }, setup, {
      // the dressing-room scene (T5) holds the second half until the talk is done
      onHalfTime: openTeamTalk ? (c) => new Promise((res) => { const sc = c && c.match ? c.match.state.score : null; const us = setup.userSide || 0;
        let r = null; try { r = openTeamTalk('ht', params.id, { score: sc ? [sc[us], sc[1 - us]] : undefined, onDone: () => res() }); } catch (e) { console.error(e); } if (!r) res(false); }) : undefined,   // false: no scene, the screen's own resume button
      openSheet: openScreenSheet || undefined,
      onFullTime: (result) => { try { if (act && act.finishMatch) act.finishMatch(+params.id, result); } catch (e) { console.error(e); } },
      onLeave: () => { leaveLive(); ctx.nav(`#/mac/${params.id}/sonuc`); },
    }));
    if (live && live.wrap === wrap) live.ctl = ctl;
  } catch (err) { console.error(err); wrap.append(h('p', { class: 'k-empty__x' }, String(err && err.message || err))); }
}
try {
  const { register } = await import('../router.js');
  register({ id: 'live', path: 'mac/:id/canli', section: 'comps', title: 'Canlı maç', noShell: true, render: (params, ctx) => {
    if (live && live.fid === String(params.id)) return live.wrap;     // re-render while playing: keep the running match
    leaveLive();
    const wrap = h('div', { class: 'mx-wrap' }); live = { fid: String(params.id), wrap, ctl: null };
    routeRender(params, ctx, wrap); return wrap;
  } });
} catch (e) { /* loaded outside the app (harness/tests) */ }

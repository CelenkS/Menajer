// Maç günü: pre-match (one pane: both XIs, problems that block kick-off, assistant suggestion that never
// auto-applies), dressing-room team talks (pre / half-time / full-time), match replay fallback when T3's live
// screen is not registered, post-match data hub, week summary and press conference.
import { watchState, evMinute } from './watch-state.js';
import { achieve } from '../../core/achieve.js';
import { vizOf, shotMap, heatMap, passNet } from '../ds/pitchviz.js';
import { h, s, icon, btn, panel, pageHead, face, ovr, posChip, tag, empty, crest, formRow, duel, seg, clubName } from '../ds/ui.js';
import { pitchSvg, xgTimeline } from '../ds/charts.js';
import { fmt, styleOf, clubShort, POS } from '../ds/football.js';
import { sheet, toast } from '../ds/overlay.js';
import { sel, act } from '../port.js';
import { register, go, allScreens, refresh } from '../router.js';
import { xiProblems, candidates, lastName } from './tactics.js';
import { compName, roundName } from './home.js';
import { atmoWord } from '../../career/attendance.js';
import { compLogo } from '../ds/complogo.js';
import { mountScene } from '../../scenes/scenes.js';
const SCENES = false; // press room and dressing room 3D scenes
import { famData, famWord } from './familiarity.js';
import { tl, tx, up, ek } from '../../i18n/i18n.js';
import { reducedMotion } from '../ds/dom.js';

/** Competition logo + name above the page title. */
/** Readiness problems as one sentence; many empty slots collapse to a count ("11 mevki boş") instead of eleven repeats. */
function problemList(hard) {
  const empty = hard.filter((x) => x.kind === 'empty'), rest = hard.filter((x) => x.kind !== 'empty');
  return [...(empty.length > 2 ? [`${empty.length} mevki boş`] : empty.map((x) => x.text)), ...rest.map((x) => x.text)].map((x) => tx(x)).join(', ');
}
/** Bench checks for match day: no substitutes at all, a short bench while fit players sit out, picks who cannot play. */
function benchProblems(bench) {
  const out = []; const xi = new Set(sel.tactics().slots.map((x) => x.pid));
  const free = sel.squad().filter((p) => !p.inj && !p.ban && !xi.has(p.id) && !bench.some((b) => b.id === p.id));
  if (!bench.length) out.push({ kind: 'bench', text: 'Yedek kulübesi boş, maçta oyuncu değiştiremezsin', fill: free.length > 0 });
  else if (bench.length < 7 && free.length) out.push({ kind: 'bench', soft: true, text: `Yedek kulübesinde ${bench.length} oyuncu var, ${9 - bench.length} yer boş`, fill: true });
  for (const p of bench) if (p.inj || p.ban) out.push({ kind: 'bench', soft: true, text: `${p.name} yedekte ama ${p.inj ? 'sakat' : 'cezalı'}; maçta kulübede olmayacak` });
  if (bench.length && !bench.some((p) => p.pos[0] === 'GK' && !p.inj && !p.ban) && free.some((p) => p.pos[0] === 'GK')) out.push({ kind: 'bench', soft: true, text: 'Yedeklerde kaleci yok' });
  return out;
}
/** "Yerine" suggestions for several problems at once: each substitute is offered for one problem only (round by round,
 *  every problem takes its best free candidate), so two injured starters never point at the same player. */
function distinctCands(list, n = 3) {
  const pools = list.map((p) => candidates(p.slot, n + list.length * n)); const used = new Set(); const out = list.map(() => []);
  for (let r = 0; r < n; r++) pools.forEach((pool, i) => { const c = pool.find((x) => !used.has(x.p.id)); if (c) { used.add(c.p.id); out[i].push(c); } });
  return out;
}
/** Devam on match day while the XI cannot kick off: bring the first fix into view and focus it. */
let fixAt = 0; // last Devam "Düzelt" press: a second press soon after takes the suggestion it pointed at
function goFixXI() {
  const pickBtn = () => { const row = document.querySelector('.pm-probs li[data-hard]') || document.querySelector('.pm-probs'); return row ? [row, row.querySelector('.pm-cands button, .pm-cands a, button')] : [null, null]; };
  const [row, b] = pickBtn();
  if (!row) { go('#/taktik'); return; }
  const again = Date.now() - fixAt < 60000; fixAt = Date.now();
  if (again && b) { fixAt = 0; b.click(); return; } // pressing Devam again: the first suggestion (best replacement, or the assistant fills in)
  row.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  if (!b) return;
  b.focus({ preventScroll: true, focusVisible: true }); // ring shows after a mouse press too
  // a shell re-render landing just after the press (autosave, late world update) replaces the page and drops focus:
  // for a moment, put it back on the same suggestion unless the player has moved on
  let cur = b; let n = 0;
  const iv = setInterval(() => {
    if (++n > 12) { clearInterval(iv); return; }
    if (cur.isConnected) return;
    if (document.activeElement && document.activeElement !== document.body) { clearInterval(iv); return; }
    const [nr, nb] = pickBtn(); if (!nb) { clearInterval(iv); return; }
    nr.scrollIntoView({ block: 'center' }); cur = nb; nb.focus({ preventScroll: true, focusVisible: true });
  }, 250);
}
function compEyebrow(f) { const c = sel.comp(f.compId); return c ? h('span', { class: 'k-cttl', style: { gap: '8px' } }, compLogo(c, 26), h('span', null, c.name)) : null; }
/** Expected crowd line for the pre-match card (career/attendance.js through the port). */
/** "Maç havası": kick-off time, weather, pitch and the home crowd's character (render/broadcast.js through sel.broadcast). */
function matchDayPanel(f) {
  let b = null; try { b = sel.broadcast ? sel.broadcast(f.id) : null; } catch (e) { b = null; }
  if (!b || !b.lines || !b.lines.length) return null;
  const en = globalThis.MJ_LANG === 'en';
  return panel(en ? 'Match day' : 'Maç havası', { sub: en ? null : b.broadcast.label },
    h('p', { class: 'num', style: { margin: '0 0 6px', fontWeight: 700 } }, b.lines[0]),
    b.lines[1] ? h('p', { class: 'mu', style: { margin: 0, fontStyle: 'italic' } }, b.lines[1]) : null);
}
function expCrowd(f) {
  const a = !f.result && sel.attendance ? sel.attendance(f.id) : null; if (!a || globalThis.MJ_LANG === 'en') return null;
  return h('small', { class: 'pm-att' }, `Beklenen ${fmt.int(a.att)} seyirci${a.sellout ? ', kapalı gişe' : ''}, atmosfer ${atmoWord(a.atmo).toLocaleLowerCase('tr')}`);
}
/** Script (text library) is loaded by the game port after this module; read it when needed, never at import. */
const Sc = () => /** @type {any} */ (globalThis).Script || null;
const ui = { talked: {}, pressed: {}, watch: null };

const meId = () => sel.me().club.id;
const usSide = (f) => (f.home === meId() ? 0 : 1);
const oppClub = (f) => sel.club(f.home === meId() ? f.away : f.home);
const hasLive = () => allScreens().some((s) => s.id === 'live');

/** Context object for Script (locker / press / reports). */
export function scriptCtx(f, extra = {}) {
  const me = sel.me(); const opp = oppClub(f); const us = usSide(f);
  const tbl = sel.comp(f.compId)?.kind === 'league' ? sel.table(f.compId) : null;
  const pos = (id) => { const i = tbl ? tbl.findIndex((r) => r.clubId === id) : -1; return i < 0 ? undefined : tbl[i].pos || i + 1; };
  const fav = (opp.rep != null && me.club.rep != null) ? (me.club.rep - opp.rep) * 1.2 + (us === 0 ? 4 : -4) : 0;
  const c = { kulup: me.club.name, rakip: opp.name, hoca: me.person.name, home: us === 0, derby: (me.club.rivals || []).includes(opp.id), cup: sel.comp(f.compId)?.kind !== 'league', fav,
    sira: pos(me.club.id), rakipSira: pos(opp.id), conf: me.club.board.confidence, fans: me.club.fans.mood, stad: sel.club(f.home).stadium?.name, ...extra };
  if (f.result) { c.gf = f.result[us]; c.ga = f.result[1 - us]; }
  return c;
}

/** Talk players: the XI (pre/ht) or everyone who played (ft) in the shape Script.locker.talk expects. */
function talkPlayers(f) {
  const ids = f.events?.lineups ? (usSide(f) === 0 ? f.events.lineups.home : f.events.lineups.away) : sel.tactics().slots.map((s) => s.pid).filter(Boolean);
  return ids.map((id) => { const p = sel.player(id); const raw = sel.playerRaw(id); if (!p || !raw) return null;
    return { id, name: p.name, ps: { prs: raw.hid?.pres, prof: raw.hid?.prof, tmp: raw.hid?.temp, amb: raw.hid?.amb }, a: raw.at, age: p.age, morale: p.morale, rating: f.events?.ratings?.[id], star: p.role === 'star' }; }).filter(Boolean);
}

// ------------------------------------------------------------------ team talk (dressing-room scene)
/**
 * Open the dressing-room talk. Exported for T3's live screen (half-time) and our pre/post-match flow.
 * @param {'pre'|'ht'|'ft'} stage @param {number|string} fixtureId @param {{score?:[number,number], onDone?:(res:any)=>void}} [o]
 */
export function openTeamTalk(stage, fixtureId, o = {}) {
  const f = sel.fixture(+fixtureId); if (!f) return null;
  const extra = {}; if (o.score) { extra.gf = o.score[0]; extra.ga = o.score[1]; }
  // Game: T4's team talk (real morale, repetition fade, match hints). Mock or older port: the text library directly.
  const game = typeof sel.teamTalkOptions === 'function' && typeof act.teamTalk === 'function';
  let opts = [], tip = '', ctx = null, players = talkPlayers(f);
  if (game) {
    const t = sel.teamTalkOptions(stage, f.id, extra); if (!t || !t.options?.length) return null;
    opts = t.options; tip = t.assistant || '';
  } else {
    const S = Sc(); if (!S) return null;
    ctx = scriptCtx(f, extra); opts = S.locker.options(stage, ctx); tip = S.locker.assistant(players);
  }
  const club = sel.me().club;
  const stageName = { pre: 'Maç öncesi', ht: 'Devre arası', ft: 'Maç sonu' }[stage];
  const host = h('div', { class: 'tt-scene' });
  let scene = null; let done = false;
  const said = h('div', { class: 'tt-said', 'aria-live': 'polite' });
  const list = h('div', { class: 'tt-opts', role: 'list' }, opts.map((x) => h('button', { type: 'button', role: 'listitem', class: 'tt-opt', onclick: () => choose(x) },
    h('span', { class: 'tt-opt__n' }, x.n), x.tone ? h('span', { class: 'tt-opt__t' }, `${x.tone}`) : null)));
  const foot = h('div', { class: 'k-sh__f' }, btn('Konuşmadan geç', { kind: 'ghost', onClick: () => finish(null) }));
  // context band (no 3D room): the match, the score at this point and how the dressing room feels before you speak
  const usTop = o.score || (f.result ? [f.result[usSide(f)], f.result[1 - usSide(f)]] : null);
  const oppC = oppClub(f);
  const mor = players.map((p) => p.morale ?? 60); const avgM = mor.length ? Math.round(mor.reduce((a, b) => a + b, 0) / mor.length) : 60;
  const moodW = (m) => (m >= 75 ? 'Çok istekli' : m >= 60 ? 'İstekli' : m >= 45 ? 'Kararsız' : 'Morali bozuk');
  // Menajer 1 dressing room: shirts in club colours on the lockers (names sit under each seated player, not repeated on plates), the squad seated on two benches,
  // a speech bubble over each player once he reacts, and the manager's dialogue box underneath
  const cc = /^#[0-9a-f]{3,8}$/i.test(club.colors?.[0] || '') ? club.colors[0] : '#2D6BE4';
  const room = (players.length >= 6 ? players : sel.squad().filter((x) => !x.inj).sort((a, b) => b.ovr - a.ovr)).slice(0, 14);
  const jersey = (num) => { const e = h('span', { class: 'lr2-jr', 'aria-hidden': 'true' }); e.innerHTML = `<svg viewBox="0 0 60 56"><path d="M18 3l-14 7 5 13 6-3v33h30V20l6 3 5-13-14-7c-2 4-6 6-12 6S20 7 18 3z" fill="${cc}" stroke="rgba(0,0,0,.35)" stroke-width="1.2"/><path d="M18 3c2 4 6 6 12 6s10-2 12-6" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/><text x="30" y="40" text-anchor="middle" font-size="17" font-weight="800" fill="rgba(255,255,255,.92)">${num == null ? '' : +num}</text></svg>`; return e; };
  const bubbles = new Map();
  const rateOf = (p) => stage === 'pre' ? null : (p.rating ?? null);
  const seat = (p, i) => { const pp = sel.player(p.id); const m = p.morale ?? 60; const bub = h('span', { class: 'lr2-bub', hidden: true }); bubbles.set(p.id, bub); bubbles.set(p.name, bub);
    const r = rateOf(p);
    return h('div', { class: 'lr2-p', style: { '--d': `${(i % 8) * 40}ms` }, title: `${p.name}: ${moodW(m)}` }, bub,
      h('span', { class: 'lr2-f' + (m >= 70 ? ' is-hi' : m < 45 ? ' is-lo' : '') }, pp ? face(pp, club, 60) : null),
      nameTag(p.name),
      r != null ? h('span', { class: 'lr2-rt' + (r >= 7.5 ? ' hi' : r < 6 ? ' lo' : '') }, (+r).toFixed(1).replace('.', ',')) : h('small', null, moodW(m))); };
  // phone seats are ~45px wide: a long surname gets a broadcast-style short form there (full name stays in the title)
  const nameTag = (n) => h('b', { title: n }, lastName(n));
  // a surname wider than its seat is cut to a short form ending in a full stop (no ellipsis), measured once the sheet is on screen
  const fitNames = () => band.querySelectorAll('.lr2-p>b').forEach((b) => { const ch = [...b.textContent];
    while (b.scrollWidth > b.clientWidth + 0.5 && ch.length > 3) { ch.pop(); b.textContent = ch.join('') + '.'; } });
  const half = Math.ceil(room.length / 2);
  const band = h('div', { class: 'lr2', style: { '--cc': cc } },
    h('div', { class: 'lr2-top' },
      h('div', { class: 'lr2-vs' }, crest(club, 30), h('b', null, clubShort(club)), h('strong', null, usTop ? `${usTop[0]}–${usTop[1]}` : 'vs'), h('b', null, clubShort(oppC)), crest(oppC, 30)),
      h('div', { class: 'lr2-mood' }, h('small', null, 'Oda havası'), h('i', { class: 'lr2-meter', 'aria-hidden': 'true' }, h('b', { class: 'lr2-mv', style: { width: `${avgM}%` } })), h('em', null, moodW(avgM)))),
    h('div', { class: 'lr2-scene' },
      h('div', { class: 'lr2-wall' }, room.map((p) => { const pp = sel.player(p.id); return h('div', { class: 'lr2-lk', title: p.name }, jersey(pp?.squadNo), h('div', { class: 'lr2-hook' })); })),
      h('div', { class: 'lr2-bench b1' }), h('div', { class: 'lr2-bench b2' }),
      h('div', { class: 'lr2-seats' }, h('div', { class: 'lr2-row r1' }, room.slice(0, half).map(seat)), h('div', { class: 'lr2-row r2' }, room.slice(half).map((p, i) => seat(p, i + half))))));
  const showBubbles = (res) => (res.reactions || []).forEach((r, i) => { const el = bubbles.get(r.id) || bubbles.get(r.name); if (!el) return;
    setTimeout(() => { el.hidden = false; el.className = 'lr2-bub ' + (r.v >= 2 ? 'pos' : r.v <= -2 ? 'neg' : ''); el.replaceChildren(h('span', { class: 'lr2-bt' }, r.v >= 2 ? 'Gaza geldi' : r.v <= -2 ? 'Kırgın' : 'Dinledi'), h('span', { class: 'lr2-bs', 'aria-hidden': 'true' }, r.v >= 2 ? '+' : r.v <= -2 ? '−' : '•')); el.title = r.line || ''; }, 200 + i * 90); });
  const sh = sheet({ title: `Soyunma odası: ${stageName}`, size: 'l', cls: 'tt', onClose: () => { scene?.stop(); if (!done) { done = true; o.onDone?.(null); } } },
    SCENES ? host : band, h('div', { class: 'tt-body lr2-dlg' }, h('div', { class: 'lr2-me' }, mgrFace(club, 96), h('b', null, sel.me().person?.name || 'Hoca')), h('div', { class: 'lr2-box' }, tip ? h('p', { class: 'tt-asst' }, icon('info', { size: 16 }), h('span', null, h('b', null, 'Yardımcın: '), tip)) : null, said, list)), foot);
  if (!SCENES) { requestAnimationFrame(() => requestAnimationFrame(fitNames)); document.fonts?.ready.then(() => setTimeout(fitNames, 60)); }
  const us = o.score || (f.result ? [f.result[usSide(f)], f.result[1 - usSide(f)]] : [0, 0]);
  const mood0 = stage === 'pre' ? 'focused' : us[0] > us[1] ? (stage === 'ft' ? 'celebrate' : 'fired') : us[0] < us[1] ? 'dejected' : 'focused';
  // the 3D room froze on weaker devices: the talk runs without it (SCENES brings it back)
  if (SCENES) mountScene(host, 'dressing', { club, colors: club.colors, phase: stage, mood: mood0, names: plateNames(players) }).then((x) => { scene = x; }).catch(() => host.classList.add('is-static'));
  function choose(x) {
    let res;
    if (game) { res = act.teamTalk(stage, x.k, f.id, extra); if (!res || res.ok === false) { toast(res?.msg || 'Konuşma yapılamadı', { tone: 'warn' }); return; } }
    else { res = Sc().locker.talk(stage, x.key, x.k, ctx, players); if (!res) return; }
    const avg = res.avg ?? (res.reactions?.length ? res.reactions.reduce((a, r) => a + r.v, 0) / res.reactions.length : 0);
    scene?.setMood(res.band === 'great' || res.band === 'good' ? (stage === 'ft' && us[0] > us[1] ? 'celebrate' : 'fired') : res.band === 'neutral' ? 'focused' : 'dejected');
    list.replaceWith(h('div', { class: 'tt-react' },
      h('p', { class: 'tt-band' }, tag({ great: 'Takım ateşlendi', good: 'Olumlu karşılandı', neutral: 'Etkisi sınırlı', bad: 'Ters tepti', awful: 'Soyunma odası gerildi' }[res.band] || 'Mesaj iletildi', avg >= 2 ? 'acc' : avg >= -1 ? 'mu' : 'neg'),
        res.repeated ? h('small', { class: 'mu' }, ' Aynı sözleri sık kullandın; etkisi azaldı.') : null),
      tally(res.reactions || []),
      h('ul', null, (res.reactions || []).slice().sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 5).map((r) => h('li', null, h('b', null, r.name), h('span', { class: r.v >= 2 ? 'acc' : r.v <= -2 ? 'neg' : 'mu' }, r.line)))),
      res.captain ? h('p', { class: 'tt-cap' }, h('b', null, 'Kaptan: '), res.captain) : null));
    said.replaceChildren(h('blockquote', { class: 't-prose' }, `“${res.said}”`)); showBubbles(res);
    const mv = band.querySelector('.lr2-mv'); if (mv) mv.style.width = `${Math.max(0, Math.min(100, avgM + avg * 4))}%`;
    foot.replaceChildren(btn(stage === 'pre' ? 'Sahaya çık' : stage === 'ht' ? 'İkinci yarıya başla' : 'Tamam', { kind: 'pri', onClick: () => finish(res) }));
    if (!game) act.talkDone({ avg, stage });
  }
  /** How the room took it, in counts (on a phone the seat bubbles shrink to +, −, • marks). */
  function tally(rs) {
    const n = (f) => rs.filter(f).length; const up = n((r) => r.v >= 2), down = n((r) => r.v <= -2), mid = rs.length - up - down;
    const parts = [up && `${up} oyuncu gaza geldi`, mid && `${mid} oyuncu dinledi`, down && `${down} oyuncu kırgın`].filter(Boolean);
    return parts.length ? h('p', { class: 'tt-sum' }, parts.join(', ')) : null;
  }
  function finish(res) { done = true; ui.talked[`${stage}:${f.id}`] = true; sh.close(); scene?.stop(); o.onDone?.(res); }
  return sh;
}

// ------------------------------------------------------------------ pre-match
/** The opponent's likely setup — the same prediction the opponent report (Taktik > Rakip raporu) shows. */
function oppPred(f, opp) { try { return sel.oppTactics ? sel.oppTactics(opp.id, f.id) : null; } catch (e) { return null; } }

/** Horizontal pitch with our XI (left, attacking right) and the opponent's probable XI. */
function duelPitch(f) {
  const t = sel.tactics(); const defs = sel.formation(t.formation);
  const opp = oppClub(f); const pred = oppPred(f, opp);
  const oppForm = pred?.formation || (opp.tactics?.formation && sel.formation(opp.tactics.formation) ? opp.tactics.formation : '4-4-2');
  const oppDefs = sel.formation(oppForm);
  const oppSq = sel.squad(opp.id).filter((p) => !p.inj && !p.ban);
  const used = new Set();
  const predXI = pred?.slots?.length === oppDefs.length ? pred.slots.map((x) => (x.pid != null ? oppSq.find((p) => p.id === x.pid) || sel.player(x.pid) : null)) : null;
  const oppXI = predXI && predXI.every(Boolean) ? predXI : oppDefs.map((d) => { let best = null, bv = -1; for (const p of oppSq) { if (used.has(p.id)) continue; const v = (p.ovrR ? (p.ovrR[0] + p.ovrR[1]) / 2 : p.ovr) * sel.posFit(p.id, d.g); if (v > bv) { bv = v; best = p; } } if (best) used.add(best.id); return best; });
  const pmFace = (p) => h('span', { class: 'pm-disc__f' }, h('span', { class: 'pm-disc__c' }, face(p, p.club, 40)), p.squadNo ? h('i', { class: 'pm-disc__no num' }, p.squadNo) : null);
  const probs = xiProblems();
  const wrap = h('div', { class: 'pm-pitch on-pitch' }, pitchSvg({ landscape: true, fit: 'none', cls: 'pm-pitch__svg' }));
  const pt = (d, side) => { const x = d.d === -1 ? 5 : 14 + d.d * 31; const y = 50 + d.l * (side ? -40 : 40); return { left: `${side ? 100 - x : x}%`, top: `${Math.max(9, Math.min(91, y))}%` }; };
  const edge = (d, side) => { const x = d.d === -1 ? 5 : 14 + d.d * 31; const lx = side ? 100 - x : x; return lx < 9 ? 'is-edge-l' : lx > 91 ? 'is-edge-r' : null; };
  t.slots.forEach((s, i) => { const p = s.pid ? sel.player(s.pid) : null; const pr = probs.find((x) => x.slot === s.slot);
    wrap.appendChild(h('a', { class: ['pm-disc', edge(defs[i], 0), !p && 'is-empty', pr && (pr.soft ? 'is-warn' : 'is-bad')], href: '#/taktik', style: pt(defs[i], 0), 'data-tip': pr?.text || (p ? `${p.name}, ${sel.roles()[s.role]?.name}` : 'Boş') },
      p ? pmFace(p) : h('b', null, '?'), h('span', null, p ? lastName(p.name) : 'Boş'))); });
  oppDefs.forEach((d, i) => { const p = oppXI[i]; if (!p) return;
    wrap.appendChild(h('a', { class: ['pm-disc', 'is-opp', edge(d, 1)], href: `#/oyuncu/${p.id}`, style: pt(d, 1), 'data-tip': `${p.name}${p.kn < 40 ? ` ${tl('(tahmini)', '(predicted)')}` : ''}` }, pmFace(p), h('span', null, lastName(p.name)))); });
  wrap.appendChild(h('span', { class: 'pm-lab pm-lab--l' }, `${clubShort(sel.me().club)}, ${t.formation}`));
  wrap.appendChild(h('span', { class: 'pm-lab pm-lab--r' }, `${clubShort(opp)}, ${oppForm} ${tl('(tahmini)', '(predicted)')}`));
  return wrap;
}

function prematch(params) {
  const f = sel.fixture(+params.id);
  if (!f) return empty('calendar', 'Maç bulunamadı', 'Bu maç fikstürde yok.', btn('Fikstüre git', { kind: 'sec', href: '#/maclar' }));
  if (f.result) return result(params);
  const me = sel.me(); const opp = oppClub(f); const home = sel.club(f.home), away = sel.club(f.away);
  const tbl = sel.comp(f.compId).kind === 'league' ? sel.table(f.compId) : null;
  const meta = (c) => { const ri = tbl ? tbl.findIndex((x) => x.clubId === c.id) : -1; const r = ri < 0 ? null : { ...tbl[ri], pos: tbl[ri].pos || ri + 1 }; const fm = sel.form(c.id, 5).map((x) => x.r); return h('span', { class: 'pm-tm__m' }, r ? `${r.pos}. sırada` : c.city, fm.length ? formRow(fm) : null); };
  const isToday = f.date === sel.date();
  const probs = xiProblems(); const hard = probs.filter((p) => !p.soft);
  const t = sel.tactics(); const bench = t.bench.map((id) => sel.player(id)).filter(Boolean);
  const bprobs = benchProblems(bench); const nProbs = probs.length + bprobs.length;
  const fillBench = () => { act.fillBench(); toast('Yardımcın yedek kulübesini doldurdu'); refresh(); };
  const mgr = sel.person(opp.managerId);
  const oppTop = sel.squad(opp.id).filter((p) => p.kn >= 25).sort((a, b) => b.ovr - a.ovr)[0];
  const talked = ui.talked[`pre:${f.id}`];
  // a fresh career starts with an empty XI: one line with the fill action instead of eleven repeated candidate lists
  const empties = probs.filter((p) => p.kind === 'empty'); const manyEmpty = empties.length > 2;
  return h('div', { class: 'pm' },
    pageHead({ title: 'Maç önü', eyebrow: compEyebrow(f), sub: `${compName(f)}, ${roundName(f)}, ${fmt.long(f.date)}` }),
    h('section', { class: 'pm-band k-pn--stage', 'aria-label': 'Eşleşme' },
      h('div', { class: 'pm-tm' }, crest(home, 64), h('div', null, h('h2', { class: 't-d2' }, clubName(home)), meta(home))),
      h('div', { class: 'pm-mid' }, h('b', { class: 'num' }, isToday ? 'Bugün' : fmt.dm(f.date)), h('small', null, `${home.stadium?.name || ''}${home.stadium?.seats ? `, ${fmt.int(home.stadium.seats)} kişilik` : ''}`), expCrowd(f)),
      h('div', { class: 'pm-tm pm-tm--r' }, h('div', null, h('h2', { class: 't-d2' }, clubName(away)), meta(away)), crest(away, 64))),
    h('div', { class: 'pm-grid' },
      h('div', { class: 'pm-main' }, duelPitch(f),
        h('div', { class: 'k-grid2' },
          panel('Yedekler', { flush: true, sub: `${bench.length}/9 oyuncu`, action: bench.length && bench.length < 9 && act.fillBench ? btn('Boşları doldur', { kind: 'ghost', size: 's', icon: 'sub', onClick: fillBench }) : null }, bench.length ? h('ul', { class: 'pm-bench' }, bench.map((p) => h('li', { class: (p.inj || p.ban) && 'is-out' }, posChip(p.pos[0]), h('a', { href: `#/oyuncu/${p.id}`, class: 'ell grow' }, p.name), p.inj || p.ban ? h('small', { class: 'neg' }, p.inj ? 'Sakat' : 'Cezalı') : h('small', { class: p.cond < 80 ? 'warn' : 'mu' }, `%${p.cond}`), ovr(p)))) : h('div', { class: 'k-pn__b' }, empty('squad', 'Yedek yok', 'Yedek kulübesi boş. Yardımcın doldurabilir ya da taktik ekranından kendin seçebilirsin.', act.fillBench ? btn('Yardımcım doldursun', { kind: 'sec', size: 's', icon: 'sub', onClick: fillBench }) : null))),
          panel('Dikkat', { sub: nProbs ? tl('{n} konu', nProbs === 1 ? '1 issue' : '{n} issues', { n: nProbs }) : 'Her şey hazır' }, nProbs ? h('ul', { class: 'pm-probs' }, bprobs.map((p) => h('li', { class: p.soft ? 'is-warn' : 'is-bad' }, icon(p.soft ? 'alert' : 'cross', { size: 16 }), h('div', { class: 'grow' }, h('p', null, p.text),
              p.fill && act.fillBench ? h('div', { class: 'pm-cands' }, btn('Yardımcım doldursun', { kind: 'ghost', size: 's', icon: 'sub', onClick: fillBench }), btn('Taktik ekranı', { kind: 'ghost', size: 's', href: '#/taktik' })) : null))),
            manyEmpty ? h('li', { class: 'is-bad' }, icon('cross', { size: 16 }), h('div', { class: 'grow' }, h('p', null, `İlk 11'de ${empties.length} mevki boş`),
              h('small', { class: 'mu' }, 'Tek tek seçmek için taktik ekranına geç ya da yardımcın en uygun oyuncuları yerleştirsin.'),
              h('div', { class: 'pm-cands' }, btn('Yardımcım doldursun', { kind: 'sec', size: 's', icon: 'squad', onClick: () => { act.fillXI(); toast('Yardımcın boş mevkilere oyuncu yerleştirdi'); refresh(); } }), btn('Taktik ekranı', { kind: 'ghost', size: 's', href: '#/taktik' })))) : null,
            (() => { const list = probs.filter((p) => !(manyEmpty && p.kind === 'empty')); const pick = distinctCands(list); return list.map((p, i) => { const c = pick[i];
            return h('li', { class: p.soft ? 'is-warn' : 'is-bad', 'data-hard': p.soft ? null : '' }, icon(p.soft ? 'alert' : 'cross', { size: 16 }), h('div', { class: 'grow' }, h('p', null, p.text),
              c.length ? h('div', { class: 'pm-cands' }, h('small', { class: 'mu' }, tl('Yerine:', 'Replace with:')), c.map(({ p: cp }) => btn(`${lastName(cp.name)} (${cp.ovr})`, { kind: 'ghost', size: 's', onClick: () => { act.setSlot(p.slot, cp.id); toast(tl("{p} ilk 11'de", '{p} is in the starting XI', { p: cp.name })); } }))) : null)); }); })())
            : empty('check', 'İlk 11 hazır', 'Sakat, cezalı ya da mevkisi dışında oynayan oyuncu yok.')))),
      h('aside', { class: 'pm-side' },
        matchDayPanel(f),
        panel('Rakip', { action: h('a', { class: 'k-link', href: '#/taktik/rakip' }, 'Rapor', icon('right', { size: 14 })) },
          h('dl', { class: 'pm-opp' }, h('div', null, h('dt', null, 'Oyun tarzı'), h('dd', null, styleOf(mgr) || 'Dengeli')), h('div', null, h('dt', null, 'Teknik direktör'), h('dd', null, mgr?.name || '–')), h('div', null, h('dt', null, 'Diziliş'), h('dd', null, oppPred(f, opp)?.formation || opp.tactics?.formation || '4-4-2'))),
          oppTop ? h('a', { class: 'pm-star', href: `#/oyuncu/${oppTop.id}` }, face(oppTop, opp, 44), h('span', null, h('b', null, oppTop.name), h('small', null, oppTop.stats.apps ? `${oppTop.stats.g} gol, ${oppTop.stats.apps} maç` : tl('{p}, {a} yaş, kadronun en iyisi', '{p}, age {a}, best in the squad', { p: tx((POS[oppTop.pos[0]] || [oppTop.pos[0]])[0]), a: oppTop.age })))) : null),
        h('section', { class: 'k-pn pm-go' }, h('h2', { class: 't-h' }, 'Hazır mısın?'),
          h('p', { class: 'mu' }, hard.length ? tl('Başlamadan önce {n} sorunu çözmelisin: {l}.', hard.length === 1 ? 'You must resolve 1 issue before starting: {l}.' : 'You must resolve {n} issues before starting: {l}.', { n: hard.length, l: problemList(hard) }) : `${tl('İlk 11 tamam. Taktik uyumu %{n}, {w}.', 'XI complete. Tactical familiarity {n}%, {w}.', { n: famData().overall ?? 0, w: tx(famWord(famData().overall ?? 0)).toLocaleLowerCase(tl('tr', 'en')) })}${bench.length ? '' : tl(' Yedek kulübesi boş.', ' The bench is empty.')}${ui.pressed[f.id] ? tl(' Basın toplantısı bitti.', ' Press conference done.') : ''}`),
          !isToday ? h('p', { class: 'warn t-s' }, `Maç ${fmt.rel(sel.date(), f.date)}. Devam ile maç gününe gelebilirsin.`) : null,
          hard.some((x) => x.kind === 'empty') && !manyEmpty ? btn('Boş yerleri yardımcım doldursun', { kind: 'sec', icon: 'squad', onClick: () => { act.fillXI(); toast('Yardımcın boş mevkilere oyuncu yerleştirdi'); refresh(); } }) : null,
          watchMode(),
          isToday && !talked ? btn('Soyunma odasına geç', { kind: 'pri', size: 'l', icon: 'door', disabled: hard.length > 0, onClick: () => openTeamTalk('pre', f.id, { onDone: () => refresh() }) }) : null,
          isToday ? btn(talked ? 'Maça çık' : 'Konuşmadan maça çık', { kind: talked ? 'pri' : 'sec', size: talked ? 'l' : null, icon: 'whistle', disabled: hard.length > 0, onClick: () => kickoff(f.id), attrs: { 'data-test': 'kickoff' } }) : null,
          !ui.pressed[f.id] ? btn('Basın toplantısı', { kind: 'ghost', icon: 'mic', href: `#/basin/${f.id}` }) : null,
          btn('Taktiği düzenle', { kind: 'ghost', icon: 'tactic', href: '#/taktik' })))));
}

/** Start the match: T3's live screen if present, otherwise play and replay it here. */
export async function kickoff(fid) {
  const hard = xiProblems().filter((p) => !p.soft);
  if (hard.length) { toast('İlk 11\'de forma giyemeyecek oyuncu var', { tone: 'neg' }); return; }
  if (hasLive() || await loadLive()) { go(`#/mac/${fid}/canli`); return; }
  // the live screen could not be loaded (a module missing from the offline cache, say): the match is simulated and replayed
  console.warn('Canlı maç ekranı yok; maç özet görünümünde oynatılıyor');
  act.playMatch(+fid);
  ui.watch = watchState(null, +fid);
  go(`#/mac/${fid}/izle`);
}
/** The live screen failed to load at boot (screens/index.js): try once more before falling back to the replay viewer. */
async function loadLive() {
  try { await import('./match.js'); } catch (e) { console.warn('Canlı maç ekranı yüklenemedi', e); }
  return hasLive();
}

// ------------------------------------------------------------------ match replay (fallback viewer)
const EV_TXT = { goal: 'Gol', yellow: 'Sarı kart', red: 'Kırmızı kart', inj: 'Sakatlık' };
/** Commentary line for an event, in the voice of the feed (serif). */
function evLine(e, f, home, away) {
  const p = sel.player(e.by); const nm = p ? p.name : 'Bir oyuncu'; const club = e.side ? away : home;
  const as = e.as ? sel.player(e.as)?.name : null;
  if (e.t === 'goal') return e.og ? `${nm} topu kendi ağlarına gönderdi. ${clubShort(club)} öne geçen tarafa yardım etti.` : `Gol! ${nm}${as ? `, ${ek(as, 'ın')} pasında` : ''}${e.how && e.how !== 'ayak' ? ` ${e.how} ile` : ''} ağları buldu.`;
  if (e.t === 'yellow') return `${nm} sarı kart gördü.`;
  if (e.t === 'red') return `${nm} kırmızı kartla oyundan atıldı. ${clubShort(club)} on kişi.`;
  if (e.t === 'inj') return `${nm} sakatlandı, sağlık ekibi sahada.`;
  if (e.t === 'sub') return `${clubShort(club)} oyuncu değiştirdi: ${nm} oyuna girdi.`;
  return `${EV_TXT[e.t] || 'Olay'}: ${nm}`;
}

/**
 * Match replay without T3's live screen: score bug, momentum, serif commentary, lower thirds and live stats.
 * The match is already simulated; this view replays it at the chosen speed.
 */
function watch(params) {
  const f = sel.fixture(+params.id);
  if (!f || !f.result) return prematch(params);
  const w = ui.watch = watchState(ui.watch, f.id);
  const home = sel.club(f.home), away = sel.club(f.away); const us = usSide(f);
  // minutes may come as '45+2' (stoppage time): the viewer orders and reveals by the whole minute
  const ev = (f.events?.ev || []).map((e) => (Number.isFinite(e.min) ? e : { ...e, min: evMinute(e) })).sort((a, b) => a.min - b.min);
  const st = f.events?.stats || {};
  const abbr = (c) => up(c.abbr || clubShort(c).slice(0, 3));
  const sc = [h('b', { class: 'num' }, '0'), h('b', { class: 'num' }, '0')];
  const clock = h('b', { class: 'mw2-clock num' }, "0'");
  const bug = h('div', { class: 'mw2-bug', 'aria-live': 'off' },
    h('span', { class: 'mw2-bug__t' }, crest(home, 22), h('b', null, abbr(home))), h('span', { class: 'mw2-bug__s' }, sc[0], h('i', null, '–'), sc[1]),
    h('span', { class: 'mw2-bug__t' }, h('b', null, abbr(away)), crest(away, 22)), clock);
  // momentum: 19 buckets of 5 minutes, own side above the line, opponent below (from shots and xG, revealed as time passes)
  const shots = shotsOf(f); const N = 19; const mom = Array.from({ length: N }, (_, i) => { let v = 0; for (const x of shots) if (Math.min(N - 1, Math.floor(x.min / 5)) === i) v += (x.side === us ? 1 : -1) * (0.4 + x.xg * 2); return v; });
  const mx = Math.max(1, ...mom.map(Math.abs));
  const momSvg = s('svg', { class: 'mw2-mom__svg', viewBox: `0 0 ${N * 10} 60`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('line', { x1: 0, x2: N * 10, y1: 30, y2: 30, class: 'mw2-mom__mid' }));
  const bars = mom.map((v, i) => { const hgt = Math.abs(v) / mx * 26; const r = s('rect', { x: i * 10 + 1.5, width: 7, y: v >= 0 ? 30 - hgt : 30, height: 0, rx: 1.5, class: v >= 0 ? 'is-us' : 'is-them', 'data-h': hgt }); momSvg.appendChild(r); return r; });
  const feed = h('ol', { class: 'mw2-feed', 'aria-live': 'polite' }, h('li', null, h('span', { class: 'num' }, "1'"), h('p', null, `Hakem düdüğü çaldı. ${home.name} ile ${away.name} karşı karşıya${home.stadium?.name ? `, ${home.stadium.name}` : ''}.`)));
  const lower = h('div', { class: 'mw2-lower', 'aria-hidden': 'true' });
  const statRows = [['Topa sahip olma', 'poss', '%'], ['Şut', 'shots'], ['İsabetli şut', 'onT'], ['Gol beklentisi', 'xg', 'x'], ['Korner', 'corners'], ['Faul', 'fouls']].filter(([, k]) => st[k]);
  const statEls = statRows.map(([l, k, u]) => { const a = h('b', { class: 'num' }, '0'), b2 = h('b', { class: 'num' }, '0'), bar1 = h('i', { class: 'is-us' }), bar2 = h('i', { class: 'is-them' });
    return { k, u, a, b2, bar1, bar2, el: h('li', null, a, h('span', null, l), b2, h('span', { class: 'mw2-st__bar' }, bar1, bar2)) }; });
  const speedSeg = seg([{ v: 1, l: '1x' }, { v: 2, l: '2x' }, { v: 4, l: '4x' }], w.speed, (v) => { w.speed = v; [...speedSeg.querySelectorAll('[role=radio]')].forEach((x, i) => { const on = [1, 2, 4][i] === v; x.setAttribute('aria-checked', String(on)); x.classList.toggle('is-on', on); }); }, { label: 'Hız' });
  const pauseBtn = btn('Duraklat', { kind: 'ghost', size: 's', icon: 'pause', onClick: () => { w.paused = !w.paused; pauseBtn.replaceChildren(icon(w.paused ? 'play' : 'pause', { size: 16 }), h('span', null, w.paused ? 'Sürdür' : 'Duraklat')); } });
  const endBox = h('div', { class: 'mw2-end' });
  const root = h('div', { class: 'mw2 hud' },
    h('header', { class: 'mw2-top' }, bug, h('div', { class: 'mw2-names' }, h('span', null, home.name), h('small', null, `${compName(f)}, ${roundName(f)}`), h('span', null, away.name))),
    h('div', { class: 'mw2-body' },
      h('section', { class: 'mw2-main' }, h('div', { class: 'mw2-mom' }, h('div', { class: 'mw2-mom__l' }, h('small', null, 'Maçın akışı'), h('small', null, clubShort(us === 0 ? home : away))), momSvg), feed, lower),
      h('aside', { class: 'mw2-side' }, h('h2', { class: 't-h' }, 'Canlı istatistik'), h('ul', { class: 'mw2-st' }, statEls.map((x) => x.el)), endBox)),
    h('footer', { class: 'mw2-ctrl' }, pauseBtn, speedSeg, h('span', { class: 'grow' }), btn('Sona atla', { kind: 'ghost', size: 's', icon: 'next', onClick: () => { w.min = 95; w.ht = true; } })));
  let shown = 0; let raf = 0; let last = performance.now(); let lowerT = 0;
  const showLower = (e) => {
    const p = sel.player(e.by); const club = e.side ? away : home;
    lower.replaceChildren(h('div', { class: ['mw2-lt', `is-${e.t}`] }, crest(club, 30), h('span', null, h('small', null, `${e.min}', ${EV_TXT[e.t]}`), h('b', null, p ? p.name : clubShort(club))), e.t === 'goal' ? h('b', { class: 'mw2-lt__s num' }, `${sc[0].textContent}–${sc[1].textContent}`) : null));
    lower.classList.add('is-on'); lowerT = performance.now();
  };
  const step = (now) => {
    if (!root.isConnected) { cancelAnimationFrame(raf); return; }
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    if (!w.paused) w.min = Math.min(95, w.min + dt * 3 * w.speed);
    const m = Math.floor(w.min);
    clock.textContent = w.min >= 95 ? 'MS' : m >= 90 ? `90+${m - 89}'` : m >= 45 && !w.ht ? 'İY' : `${m}'`;
    while (shown < ev.length && ev[shown].min <= m && (w.ht || ev[shown].min <= 45)) {
      const e = ev[shown++];
      if (e.t === 'goal') sc[e.side].textContent = String(+sc[e.side].textContent + 1);
      feed.prepend(h('li', { class: [`is-${e.t}`, e.side === us ? 'is-us' : 'is-them', 'is-new'] }, h('span', { class: 'num' }, `${e.min}'`), h('p', null, evLine(e, f, home, away))));
      if (e.t === 'goal' || e.t === 'red' || e.t === 'yellow') showLower(e);
    }
    if (lowerT && now - lowerT > 3200) { lower.classList.remove('is-on'); lowerT = 0; }
    const frac = Math.min(1, w.min / 93);
    bars.forEach((r, i) => { const on = i * 5 <= m; r.setAttribute('height', on ? r.dataset.h : 0); });
    for (const x of statEls) { const [a0, b0] = st[x.k]; const k = x.k === 'poss' ? 1 : frac; const va = a0 * k, vb = b0 * k;
      const fmtV = (v) => (x.u === 'x' ? fmt.dec(v) : String(Math.round(v)));
      x.a.textContent = (x.u === '%' ? '%' : '') + fmtV(us === 0 ? va : vb); x.b2.textContent = (x.u === '%' ? '%' : '') + fmtV(us === 0 ? vb : va);
      const tot = (va + vb) || 1; x.bar1.style.width = `${(us === 0 ? va : vb) / tot * 100}%`; x.bar2.style.width = `${(us === 0 ? vb : va) / tot * 100}%`; }
    if (m >= 45 && !w.ht && (shown >= ev.length || ev[shown].min > 45)) {
      w.ht = true; w.paused = true;
      feed.prepend(h('li', { class: 'is-ht' }, h('span', { class: 'num' }, "45'"), h('p', null, `İlk yarı bitti: ${home.name} ${sc[0].textContent}, ${away.name} ${sc[1].textContent}.`)));
      const s0 = +sc[0].textContent, s1 = +sc[1].textContent;
      openTeamTalk('ht', f.id, { score: us === 0 ? [s0, s1] : [s1, s0], onDone: () => { w.paused = false; last = performance.now(); } }) || (w.paused = false);
    }
    if (w.min >= 95 && !w.shownEnd) {
      w.shownEnd = true; w.done = true;
      feed.prepend(h('li', { class: 'is-ht' }, h('span', { class: 'num' }, "90'"), h('p', null, `Maç bitti: ${home.name} ${f.result[0]}, ${away.name} ${f.result[1]}.`)));
      endBox.replaceChildren(btn('Maç sonu raporu', { kind: 'pri', icon: 'chart', href: `#/mac/${f.id}/sonuc`, attrs: { 'data-test': 'to-result' } }),
        btn('Soyunma odası', { kind: 'sec', icon: 'door', onClick: () => openTeamTalk('ft', f.id) }));
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return root;
}

// ------------------------------------------------------------------ post-match data hub
/** Shots for the xG chart: the engine's shot list when present, otherwise goals plus the remaining xG spread over the other shots. */
function shotsOf(f) {
  if (f.events?.shots) return f.events.shots;
  const ev = f.events?.ev || []; const st = f.events?.stats; const out = [];
  for (const side of [0, 1]) {
    const goals = ev.filter((e) => e.t === 'goal' && e.side === side);
    goals.forEach((e) => out.push({ side, min: e.min, xg: e.xg || 0.3, goal: true }));
    if (!st) continue;
    const rest = Math.max(0, st.xg[side] - goals.reduce((a, e) => a + (e.xg || 0.3), 0)); const n = Math.max(1, st.shots[side] - goals.length);
    for (let i = 0; i < n; i++) { const min = 3 + ((f.id * 37 + i * 53 + side * 11) % 89); out.push({ side, min, xg: rest / n, goal: false }); }
  }
  return out;
}
/** Plain-language reasons behind the result, derived from the match numbers. */
function reasons(f) {
  const us = usSide(f), th = 1 - us; const s = f.events.stats; const out = [];
  const d = f.result[us] - f.result[th];
  const xd = s.xg[us] - s.xg[th];
  if (d > 0 && xd < -0.4) out.push(['acc', 'Verimlilik', tl('Rakip daha çok pozisyon buldu ({x} gol beklentisi) ama biz fırsatları değerlendirdik.', 'They made more chances ({x} xG), but we took ours.', { x: fmt.dec(s.xg[th]) })]);
  if (d < 0 && xd > 0.4) out.push(['neg', 'Şanssızlık ve bitiricilik', tl('{x} gol beklentisine rağmen {g} gol: pozisyonlar boşa gitti.', '{g} from {x} xG: the chances went begging.', { x: fmt.dec(s.xg[us]), g: f.result[us] })]);
  if (s.poss[us] >= 58) out.push([d >= 0 ? 'acc' : 'mu', 'Topa sahip olma', tl('Topun %{p} bizdeydi.', 'We had {p}% of the ball.', { p: s.poss[us] }) + (d < 0 ? tl(' Ama hızlı geçişlerde yakalandık.', ' But we were caught on the break.') : '')]);
  if (s.poss[us] <= 42) out.push([d > 0 ? 'acc' : 'neg', 'Rakip oyunu kontrol etti', tl('Top %{p} rakipteydi.', 'They had {p}% of the ball.', { p: s.poss[th] }) + ' ' + (d > 0 ? tl('Kontra planı işe yaradı.', 'The counter-attacking plan worked.') : tl('Orta sahada sayıca az kaldık.', 'We were outnumbered in midfield.'))]);
  if (s.shots[us] - s.shots[th] >= 6) out.push(['acc', 'Baskı', tl('{a} şut çektik, rakip {b}.', 'We had {a} shots to their {b}.', { a: s.shots[us], b: s.shots[th] })]);
  if (s.shots[th] - s.shots[us] >= 6) out.push(['neg', 'Savunma zorlandı', tl('Rakip {b} şut çekti.', 'They had {b} shots.', { b: s.shots[th] })]);
  const reds = f.events.ev.filter((e) => e.t === 'red'); for (const e of reds) out.push([e.side === us ? 'neg' : 'acc', e.side === us ? 'On kişi kaldık' : 'Rakip on kişi kaldı', e.side === us ? tl('Bizden {p} {m:da} kırmızı kart gördü.', 'Our {p} was sent off ({m}\').', { p: sel.player(e.by)?.name || tl('bir oyuncu', 'a player'), m: e.min }) : tl('Rakipten {p} {m:da} kırmızı kart gördü.', 'Their {p} was sent off ({m}\').', { p: sel.player(e.by)?.name || tl('bir oyuncu', 'a player'), m: e.min })]);
  const gl = f.events.ev.filter((e) => e.t === 'goal');
  const byScorer = {}; for (const e of gl) if (e.side === us && e.by != null) byScorer[e.by] = (byScorer[e.by] || 0) + 1;
  for (const [pid, n] of Object.entries(byScorer)) if (n >= 3) out.unshift(['acc', n === 3 ? 'Hat-trick' : `${n} gol`, tl('{p} tek başına {n} kez ağları buldu.', '{p} scored {n} on his own.', { p: sel.player(+pid)?.name || tl('Golcümüz', 'Our striker'), n })]);
  const conv = (side) => (s.xg[side] > 0.05 ? f.result[side] / s.xg[side] : 0);
  if (d >= 3 && !out.some((x) => x[1] === 'Verimlilik')) out.push(['acc', 'Acımasız bitiricilik', tl('{x} gol beklentisinden {g} gol çıkardık', 'We scored {g} from {x} xG', { x: fmt.dec(s.xg[us]), g: f.result[us] }) + (conv(us) > 1.8 ? tl('; her yarı pozisyon gole döndü', '; every half-chance went in') : '') + '.']);
  if (d <= -3) out.push(['neg', 'Ağır yenilgi', tl('Rakip {x} gol beklentisinden {g} gol attı; savunma geçişlerde dağıldı.', 'They scored {g} from {x} xG; our defence fell apart in transition.', { x: fmt.dec(s.xg[th]), g: f.result[th] })]);
  if (!out.length && Math.abs(d) >= 2) out.push(d > 0 ? ['acc', 'Fırsatları değerlendirdik', tl('{x} gol beklentisinden {g} gol çıktı, rakibe {h} golle karşılık verdik.', '{g} goals from {x} xG; they managed {h}.', { x: fmt.dec(s.xg[us]), g: f.result[us], h: f.result[th] })] : ['neg', 'Fırsatlar rakipteydi', tl('Rakip {x} gol beklentisinden {g} gol çıkardı; biz {h} golde kaldık.', 'They scored {g} from {x} xG; we stopped at {h}.', { x: fmt.dec(s.xg[th]), g: f.result[th], h: f.result[us] })]);
  if (!out.length) out.push(d > 0 ? ['acc', 'İnce farklar', 'İki takım da benzer pozisyonlar buldu; anı yakalayan biz olduk.'] : d < 0 ? ['neg', 'İnce farklar', 'İki takım da benzer pozisyonlar buldu; anı yakalayan rakip oldu.'] : ['mu', 'Dengeli maç', 'İki takım da benzer pozisyonlar buldu; puanlar paylaşıldı.']);
  // Always three reasons, each with its evidence line: pad with the clearest numbers of the match.
  const pad = [
    ['mu', 'Şutlar', tl('{a} şut ({ao} isabetli), rakip {b} ({bo} isabetli).', '{a} shots ({ao} on target), they had {b} ({bo} on target).', { a: s.shots[us], ao: s.onT?.[us] ?? '?', b: s.shots[th], bo: s.onT?.[th] ?? '?' })],
    ['mu', 'Gol beklentisi', tl('Biz {a}, rakip {b} gol beklentisi üretti.', 'xG: us {a}, them {b}.', { a: fmt.dec(s.xg[us]), b: fmt.dec(s.xg[th]) })],
    ['mu', 'Topa sahip olma', tl('Top %{a} bizde, %{b} rakipteydi.', 'Possession: {a}% us, {b}% them.', { a: s.poss[us], b: s.poss[th] })],
  ];
  for (const p of pad) { if (out.length >= 3) break; if (!out.some((x) => x[1] === p[1])) out.push(p); }
  return out.slice(0, 3);
}

/** Shot map, heat map and pass network, when the match carries positional data (events.viz). */
const rv = { tab: 'shots', side: null };
function mapsPanel(f, home, away, mine, us) {
  const v = vizOf(f); if (!v) return null;
  const clubs = [home, away]; const cols = mine ? (us === 0 ? ['var(--club-ui)', 'var(--opp)'] : ['var(--opp)', 'var(--club-ui)']) : ['var(--c1)', 'var(--opp)'];
  const tabs = [v.shots.length && ['shots', 'Şutlar'], v.heat.length === 2 && ['heat', 'Isı haritası'], v.avg.length === 2 && v.links.length === 2 && ['pass', 'Pas ağı']].filter(Boolean);
  if (!tabs.length) return null;
  if (!tabs.some(([k]) => k === rv.tab)) rv.tab = tabs[0][0];
  const nameOf = (id) => sel.player(id)?.name || '';
  const body = h('div', { class: 'rs-map' });
  const draw = () => {
    const sd = rv.side ?? us;
    const sideSeg = rv.tab === 'shots' ? null : seg([0, 1].map((x) => ({ v: x, l: clubShort(clubs[x]) })), sd, (x) => { rv.side = x; draw(); }, { label: 'Takım' });
    const fig = rv.tab === 'shots' ? shotMap(v.shots, { right: us, colors: cols, names: clubs.map((c) => clubShort(c)), nameOf })
      : rv.tab === 'heat' ? heatMap(v.heat[sd], { color: cols[sd], name: clubShort(clubs[sd]) })
        : passNet(v.avg[sd], v.links[sd], { color: cols[sd], name: clubShort(clubs[sd]), nameOf, labelOf: (id) => lastName(nameOf(id)) });
    body.replaceChildren(h('div', { class: 'rs-map__bar' }, seg(tabs.map(([k, l]) => ({ v: k, l })), rv.tab, (k) => { rv.tab = k; draw(); }, { label: 'Harita' }), sideSeg), fig);
  };
  draw();
  return panel('Saha haritaları', { sub: 'Konum verisi maç motorundan', cls: 'rs-maps' }, body);
}
/** Per-player match marks from the event list: goals, assists, cards, injury, minute on / off. */
function marksOf(ev) {
  const m = {}; const at = (id) => (m[id] = m[id] || { g: 0, a: 0, y: 0, r: 0, inj: 0, on: null, off: null });
  for (const e of ev) {
    if (e.by == null) continue;
    if (e.t === 'goal') { at(e.by).g++; if (e.as != null) at(e.as).a++; }
    else if (e.t === 'yellow') at(e.by).y++;
    else if (e.t === 'red') at(e.by).r++;
    else if (e.t === 'inj') at(e.by).inj = e.min;
    else if (e.t === 'sub') { at(e.by).on = e.min; if (e.as != null) at(e.as).off = e.min; }
  }
  return m;
}
/** Small glyph row next to a player's name: ball per goal, A per assist, card, cross, minute on / off. */
function markEls(k, pom) {
  if (!k && !pom) return null; k = k || {}; const out = [];
  if (pom) out.push(h('i', { class: 'rs5-mk rs5-mk--pom', 'data-tip': 'Maçın oyuncusu', 'aria-label': 'Maçın oyuncusu' }, icon('star', { size: 12 })));
  for (let i = 0; i < k.g; i++) out.push(h('i', { class: 'rs5-mk rs5-mk--g', 'data-tip': 'Gol', 'aria-label': 'Gol' }, icon('ball', { size: 12 })));
  if (k.a) out.push(h('i', { class: 'rs5-mk rs5-mk--a', 'data-tip': k.a > 1 ? `${k.a} asist` : 'Asist', 'aria-label': k.a > 1 ? `${k.a} asist` : 'Asist' }, k.a > 1 ? `A${k.a}` : 'A'));
  if (k.r) out.push(h('i', { class: 'rs5-mk ev-r', 'data-tip': 'Kırmızı kart', 'aria-label': 'Kırmızı kart' }));
  else if (k.y) out.push(h('i', { class: 'rs5-mk ev-y', 'data-tip': 'Sarı kart', 'aria-label': 'Sarı kart' }));
  if (k.inj) out.push(h('i', { class: 'rs5-mk rs5-mk--inj', 'data-tip': `${k.inj}' sakatlandı`, 'aria-label': 'Sakatlandı' }, icon('cross', { size: 12 })));
  if (k.on != null) out.push(h('small', { class: 'rs5-mk rs5-mk--on num', 'data-tip': `${k.on}' oyuna girdi` }, `▲${k.on}'`));
  if (k.off != null) out.push(h('small', { class: 'rs5-mk rs5-mk--off num', 'data-tip': `${k.off}' oyundan çıktı` }, `▼${k.off}'`));
  return out.length ? h('span', { class: 'rs5-mks' }, out) : null;
}
// mom null = not chosen yet: phones start on goals and chances (the full list runs long), wider screens on everything
const rsv = { rt: null, rtFid: null, mom: null, cmp: 'match' };
/** Both teams' ratings (team switch), starters then the substitutes who came on, with match marks. */
function ratingsPanel(f, home, away, lu, rt, marks, us, pomId) {
  if (rsv.rtFid !== f.id) { rsv.rtFid = f.id; rsv.rt = us; }
  const body = h('div', { class: 'rs5-rt' }); const clubs = [home, away];
  const avg = (ids) => { const v = ids.map((id) => rt[id]).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const draw = () => {
    const ids = (rsv.rt === 0 ? lu.home : lu.away) || []; const xi = ids.slice(0, 11), bench = ids.slice(11);
    const row = (id) => { const p = sel.player(id); if (!p) return null; const r = rt[id];
      return h('li', { class: id === pomId && 'is-pom' }, posChip(p.pos[0]), h('span', { class: 'rs5-rt__n grow' }, h('a', { href: `#/oyuncu/${p.id}`, class: 'ell' }, p.name), markEls(marks[id], id === pomId)),
        h('b', { class: ['num', 'rs5-rt__r', r >= 7.5 ? 'rt-hi' : r < 6.5 ? 'rt-lo' : 'rt-mid'] }, r ? fmt.dec(r, 1) : '–')); };
    const byR = (a, b) => (rt[b] || 0) - (rt[a] || 0);
    const a = avg(ids);
    body.replaceChildren(
      h('div', { class: 'rs5-rt__bar' }, seg([0, 1].map((x) => ({ v: x, l: clubShort(clubs[x]) })), rsv.rt, (x) => { rsv.rt = x; draw(); }, { label: 'Takım' }),
        a ? h('span', { class: 'rs5-rt__avg' }, 'Ort. ', h('b', { class: 'num' }, fmt.dec(a, 2))) : null),
      h('ul', { class: 'rs-rt' }, xi.slice().sort(byR).map(row)),
      bench.length ? h('p', { class: 'rs5-rt__h' }, 'Oyuna girenler') : null,
      bench.length ? h('ul', { class: 'rs-rt' }, bench.slice().sort(byR).map(row)) : null);
  };
  draw();
  return panel('Oyuncu puanları', { flush: true, cls: 'rs5-rtp' }, body);
}
/** Key moments: a 0–90 strip (home above, away below) and the filtered list under it with the running score. */
function momentsPanel(f, home, away, ev) {
  const chances = (vizOf(f)?.shots || []).filter((x) => x.o !== 'g' && x.xg >= 0.3).map((x) => ({ t: 'ch', min: x.min, side: x.side, by: x.by, xg: x.xg, o: x.o }));
  const all = [...ev, ...chances].sort((a, b) => a.min - b.min || (a.t === 'goal' ? -1 : 1));
  const end = Math.max(90, ...all.map((e) => e.min)); const nm = (id) => sel.player(id)?.name || '';
  const OUT = { s: 'kurtarıldı', o: 'dışarı', b: 'blok' };
  const sc = [0, 0]; const score = new Map(); for (const e of all) if (e.t === 'goal') { sc[e.side]++; score.set(e, `${sc[0]}–${sc[1]}`); }
  const what = (e) => e.t === 'goal' ? `Gol: ${nm(e.by)}${e.as != null ? ` (asist ${lastName(nm(e.as))})` : ''}`
    : e.t === 'yellow' ? `Sarı kart: ${nm(e.by)}` : e.t === 'red' ? `Kırmızı kart: ${nm(e.by)}` : e.t === 'inj' ? `Sakatlık: ${nm(e.by)}`
      : e.t === 'sub' ? `Değişiklik: ${nm(e.by)} girdi${e.as != null ? `, ${lastName(nm(e.as))} çıktı` : ''}` : `Net fırsat: ${nm(e.by) || 'şut'} (${fmt.dec(e.xg)} gol beklentisi, ${OUT[e.o] || 'kaçtı'})`;
  const glyph = (e) => e.t === 'goal' ? icon('ball', { size: 14 }) : e.t === 'inj' ? icon('cross', { size: 14 }) : e.t === 'sub' ? icon('sub', { size: 14 }) : e.t === 'ch' ? h('i', { class: 'rs5-ch' }) : h('i', { class: e.t === 'red' ? 'ev-r' : 'ev-y' });
  const kinds = { all: () => true, goals: (e) => e.t === 'goal' || e.t === 'ch', cards: (e) => e.t === 'yellow' || e.t === 'red' || e.t === 'inj', subs: (e) => e.t === 'sub' };
  const strip = h('div', { class: 'rs5-tl', role: 'img', 'aria-label': `Önemli anlar: ${all.filter((e) => e.t !== 'ch').length} olay, ${chances.length} net fırsat` },
    h('span', { class: 'rs5-tl__team is-h' }, clubShort(home)), h('span', { class: 'rs5-tl__team is-a' }, clubShort(away)),
    h('div', { class: 'rs5-tl__track' },
      h('i', { class: 'rs5-tl__ht', style: { left: `${(45 / end) * 100}%` } }),
      [0, 15, 30, 45, 60, 75, 90].map((m) => h('small', { class: 'rs5-tl__tick num', style: { left: `${(m / end) * 100}%` } }, `${m}'`)),
      all.map((e) => h('span', { class: ['rs5-tl__ev', e.side ? 'is-a' : 'is-h', `is-${e.t}`], style: { left: `${(e.min / end) * 100}%` }, 'data-tip': `${e.min}' ${what(e)}${score.has(e) ? `, ${score.get(e)}` : ''}` }, glyph(e)))));
  const list = h('ol', { class: 'rs-ev rs5-ev' });
  if (!rsv.mom) rsv.mom = globalThis.matchMedia?.('(max-width: 760px)').matches ? 'goals' : 'all';
  const draw = () => {
    const xs = all.filter(kinds[rsv.mom]);
    list.replaceChildren(...(xs.length ? xs.map((e) => h('li', { class: [e.side ? 'is-a' : 'is-h', `is-${e.t}`] }, h('span', { class: 'num' }, `${e.min}'`), glyph(e),
      h('span', { class: 'rs5-ev__t' }, h('small', { class: 'rs5-ev__c' }, clubShort(e.side ? away : home)), ' ', what(e)), score.has(e) ? h('b', { class: 'num rs5-ev__s' }, score.get(e)) : h('span')))
      : [h('li', { class: 'rs5-ev__none' }, h('span'), h('span'), h('span', { class: 'mu' }, 'Bu türde olay yok.'))]));
    const sg = seg([{ v: 'all', l: 'Tümü' }, { v: 'goals', l: 'Gol ve fırsat' }, { v: 'cards', l: 'Kart ve sakatlık' }, { v: 'subs', l: 'Değişiklik' }], rsv.mom, (k) => { rsv.mom = k; draw(); fbox.querySelector('[aria-checked=true]')?.focus(); }, { label: 'Olay türü', size: 's' });
    fbox.replaceChildren(sg);
  };
  const fbox = h('div', { class: 'rs5-mom__f', 'data-hscroll': '' });
  draw();
  return panel('Önemli anlar', { flush: true, cls: 'rs5-mom', sub: chances.length ? `${chances.length} net fırsat golsüz kaldı` : null },
    h('div', { class: 'rs5-mom__top' }, strip, fbox), list);
}
/** Our season averages over the other played matches that carry stats, for the comparison column. */
function seasonAvg(f, us) {
  const me = meId(); const xs = sel.fixtures({ clubId: me, played: true }).filter((x) => x.id !== f.id && x.events?.stats);
  if (!xs.length) return null;
  const out = { n: xs.length };
  for (const k of ['poss', 'shots', 'onT', 'xg', 'corners', 'fouls', 'passes', 'passPct', 'bigCh']) { const v = xs.map((x) => x.events.stats[k]?.[x.home === me ? 0 : 1]).filter((v) => v != null); out[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }
  const cards = xs.map((x) => (x.events.ev || []).filter((e) => (e.t === 'yellow' || e.t === 'red') && e.side === (x.home === me ? 0 : 1)).length); out.cards = cards.reduce((a, b) => a + b, 0) / xs.length;
  return out;
}
/** Stats comparison: both teams side by side, or ours against our season average. */
function statsPanel(f, s, ev, home, away, mine, us) {
  const cards = [0, 1].map((sd) => ev.filter((e) => (e.t === 'yellow' || e.t === 'red') && e.side === sd).length);
  const perShot = [0, 1].map((sd) => (s.shots[sd] ? s.xg[sd] / s.shots[sd] : 0));
  const st = { ...s, cards, perShot };
  // the quick simulation does not count passes or big chances: rows with no data on either side are left out instead of showing 0–0
  const ROWS = [['Topa sahip olma', 'poss', (v) => `%${Math.round(v)}`], ['Şut', 'shots'], ['İsabetli şut', 'onT'], ['Gol beklentisi', 'xg', fmt.dec], ['Şut başına gol beklentisi', 'perShot', (v) => fmt.dec(v, 2)], ['Net pozisyon', 'bigCh'], ['Korner', 'corners'], ['Pas', 'passes'], ['Pas isabeti', 'passPct', (v) => `%${Math.round(v)}`], ['Faul', 'fouls', null, true], ['Kart', 'cards', null, true]]
    .filter(([, k]) => st[k] && (st[k][0] || st[k][1] || k === 'shots'));
  const avg = mine ? seasonAvg(f, us) : null; const season = rsv.cmp === 'season' && avg;
  const body = season ? h('div', { class: 'rs5-cmpt', role: 'table', 'aria-label': 'Bu maç ve sezon ortalaması' },
    h('div', { class: 'rs5-cmpt__h', role: 'row' }, h('span', { role: 'columnheader' }, 'Ölçüt'), h('span', { role: 'columnheader' }, 'Bu maç'), h('span', { role: 'columnheader' }, `Sezon ort. (${avg.n} maç)`), h('span', { role: 'columnheader' }, 'Fark')),
    ROWS.filter(([, k]) => (k === 'perShot' ? avg.xg != null && avg.shots : avg[k] != null)).map(([l, k, fm, low]) => {
      const a = k === 'perShot' ? avg.xg / avg.shots : avg[k]; const v = st[k][us]; const d = v - a; const fmx = fm || ((x) => fmt.dec(x, Number.isInteger(x) ? 0 : 1));
      const tone = Math.abs(d) < (k === 'xg' || k === 'perShot' ? 0.05 : 0.5) ? 'mu' : (d > 0) !== !!low ? 'acc' : 'neg';
      return h('div', { role: 'row' }, h('span', { role: 'cell' }, l), h('b', { class: 'num', role: 'cell' }, fmx(v)), h('span', { class: 'num mu', role: 'cell' }, fmx(a)),
        h('span', { class: ['num', tone], role: 'cell' }, tone === 'mu' ? '≈' : `${d > 0 ? '+' : '−'}${(fm ? fm(Math.abs(d)) : fmt.dec(Math.abs(d), 1)).replace('%', '').replace(/[,.]0$/, '')}`));
    }))
    : h('div', { class: 'rs-duels' }, ROWS.map(([l, k, fm, low]) => duel(l, st[k][0], st[k][1], { fmt: fm || undefined, lowerBetter: !!low })));
  let pn = null;
  const sw = avg ? seg([{ v: 'match', l: 'İki takım' }, { v: 'season', l: 'Sezon ortalamamız' }], rsv.cmp, (k) => { rsv.cmp = k; pn.replaceWith(statsPanel(f, s, ev, home, away, mine, us)); }, { label: 'Karşılaştırma', size: 's' }) : null;
  pn = panel('İstatistik karşılaştırması', { cls: 'rs5-stats', sub: season ? clubShort(us ? away : home) : `${clubShort(home)} – ${clubShort(away)}`, action: sw }, body);
  return pn;
}
const daysTo = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** Who got hurt, who is running low, who is banned, and how long until the next match. */
function fitnessPanel(f, ev, lu, us) {
  const nf = sel.nextFixture(); const gap = nf ? daysTo(sel.date(), nf.date) : null;
  const injured = ev.filter((e) => e.t === 'inj' && e.side === us).map((e) => ({ e, p: sel.player(e.by) })).filter((x) => x.p);
  const theirs = ev.filter((e) => e.t === 'inj' && e.side !== us).length;
  const played = new Set((us === 0 ? lu?.home : lu?.away) || []);
  const tired = sel.squad().filter((p) => played.has(p.id) && !p.inj && p.cond < 80).sort((a, b) => a.cond - b.cond).slice(0, 5);
  const banned = sel.squad().filter((p) => p.ban > 0);
  const dur = (inj) => { if (!inj) return 'Durumu inceleniyor'; const d = inj.until ? daysTo(sel.date(), inj.until) : inj.days; return d == null ? (inj.name || 'Sakat') : `${inj.name ? `${inj.name}, ` : ''}${d >= 14 ? `${Math.round(d / 7)} hafta` : `${d} gün`}`; };
  const rows = [
    ...injured.map(({ e, p }) => h('li', { class: 'is-inj' }, icon('cross', { size: 14 }), h('span', { class: 'rs5-fit__n grow' }, h('a', { href: `#/oyuncu/${p.id}`, class: 'ell' }, p.name), h('small', { class: 'neg' }, `${e.min}' sakatlandı · ${dur(p.inj)}`)))),
    ...banned.map((p) => h('li', { class: 'is-ban' }, h('i', { class: 'ev-r' }), h('a', { href: `#/oyuncu/${p.id}`, class: 'ell grow' }, p.name), h('small', { class: 'neg' }, `${p.ban} maç ceza`))),
    ...tired.map((p) => h('li', null, posChip(p.pos[0]), h('a', { href: `#/oyuncu/${p.id}`, class: 'ell grow' }, p.name),
      h('span', { class: 'rs5-cond', role: 'img', 'aria-label': `Kondisyon %${p.cond}` }, h('i', { class: p.cond < 70 ? 'is-lo' : 'is-mid', style: { width: `${p.cond}%` } })), h('small', { class: ['num', p.cond < 70 ? 'neg' : 'warn'] }, `%${p.cond}`))),
  ];
  const note = gap == null ? null : gap <= 3 ? `Sıradaki maça ${gap} gün var: yorgunlar için hafif antrenman ya da rotasyon düşün.` : `Sıradaki maça ${gap} gün var; toparlanmaya yeter.`;
  return panel('Sakatlık ve kondisyon', { flush: true, cls: 'rs5-fit', sub: theirs ? `Rakipte ${theirs} sakatlık` : null },
    rows.length ? h('ul', { class: 'rs5-fit__l' }, rows) : h('div', { class: 'k-pn__b' }, empty('check', 'Herkes sağlam', 'Sakatlanan, cezalı ya da kondisyonu düşen oyuncu yok.')),
    note ? h('p', { class: ['rs5-note', gap <= 3 && tired.length && 'is-warn'] }, note) : null);
}
const moodWord = (m) => (m >= 75 ? 'Coşkulu' : m >= 60 ? 'Memnun' : m >= 45 ? 'Kararsız' : m >= 30 ? 'Huzursuz' : 'Öfkeli');
/** Board and fans: the confidence trail point this match left, fan mood, what the stands posted. */
function reactionPanel(r) {
  if (!r) return null;
  const sign = (d) => (d > 0 ? `▲${fmt.dec(d, 1)}` : d < 0 ? `▼${fmt.dec(-d, 1)}` : '±0');
  // the sack line joins the scale only when it is near the trail, otherwise the line would flatten
  const tr = r.trail; const vs = tr.map((x) => x.v); const near = vs.length && Math.min(...vs) - r.threshold < 12;
  const lo = Math.min(...vs, near ? r.threshold : Infinity) - 2, hi = Math.max(...vs) + 2;
  const X = (i) => (tr.length > 1 ? (i / (tr.length - 1)) * 100 : 50), Y = (v) => 36 - ((v - lo) / Math.max(1, hi - lo)) * 32;
  const spark = tr.length > 1 ? s('svg', { class: 'rs5-spark', viewBox: '0 0 100 40', preserveAspectRatio: 'none', role: 'img', 'aria-label': `Yönetim güveni, son ${tr.length} nokta` },
    near ? s('line', { x1: 0, x2: 100, y1: Y(r.threshold), y2: Y(r.threshold), class: 'rs5-spark__th' }) : null,
    s('polyline', { points: tr.map((x, i) => `${X(i)},${Y(x.v)}`).join(' '), class: 'rs5-spark__l' }),
    ...tr.map((x, i) => (x.r ? s('circle', { cx: X(i), cy: Y(x.v), r: i === tr.length - 1 ? 2.6 : 1.6, class: `rs5-spark__p is-${x.r}` }) : null))) : null;
  const expTx = `Beklenti ${fmt.dec(r.exp, 1)} puandı, ${r.pts} puan aldık.`;
  return panel('Yönetim ve taraftar', { cls: 'rs5-rx', sub: r.derby ? 'Derbi' : r.cup ? 'Kupa maçı' : null },
    h('div', { class: 'rs5-rx__l' },
      h('div', { class: 'rs5-rx__g' },
        h('div', { class: 'rs5-rx__k' }, h('small', null, 'Yönetim güveni'), h('b', { class: 'num' }, `%${Math.round(r.confAfter ?? r.conf)}`,
          r.confDelta != null ? h('em', { class: r.confDelta > 0 ? 'acc' : r.confDelta < 0 ? 'neg' : 'mu' }, ` ${sign(r.confDelta)}`) : null), h('span', { class: 'mu' }, `Kovulma sınırı %${r.threshold}`)),
        h('div', { class: 'rs5-rx__k' }, h('small', null, 'Taraftar havası'), h('b', null, moodWord(r.fanMood), h('em', { class: r.fanDelta > 0 ? 'acc' : r.fanDelta < 0 ? 'neg' : 'mu', 'data-tip': 'Sonuç ile beklentinin farkından tahmin' }, ` ${r.fanDelta > 0 ? '▲' : r.fanDelta < 0 ? '▼' : '±'}${Math.abs(r.fanDelta) || ''}`)),
          h('span', { class: 'mu num' }, `${r.fanMood}/100`))),
      spark ? h('figure', { class: 'rs5-rx__sp' }, spark, h('figcaption', { class: 'mu' }, `Güven izi, son ${tr.length} nokta${near ? '; kesikli çizgi kovulma sınırı' : ''}`)) : null,
      h('p', { class: 'rs5-note' }, `${expTx}${r.derby ? ' Derbide tepki iki kat sert.' : ''}${r.cup ? ' Kupa maçı güveni ligden az etkiler.' : ''}`)),
    h('div', { class: 'rs5-rx__r' },
      r.posts.length ? h('ul', { class: 'rs5-posts' }, r.posts.slice(0, 3).map((p) => h('li', { class: `is-${p.tone || 'neutral'}` }, h('div', { class: 'rs5-posts__h' }, h('b', { class: 'ell' }, p.name), h('small', { class: 'ell mu' }, p.handle)), h('p', null, p.text), h('small', { class: 'mu num' }, `♥ ${fmt.int(p.likes || 0)}`))))
        : h('p', { class: 'mu rs5-note' }, 'Tribünden henüz ses yok.'),
      btn('Tribün akışı', { kind: 'ghost', size: 's', href: '#/haberler', icon: 'flag' })));
}
/** What to do next: press, dressing room, the next opponent, training before it. */
function nextPanel(f) {
  const nf = sel.nextFixture(); const isLast = f.id === sel.lastMatch()?.id; const items = [];
  if (isLast) {
    const pressed = ui.pressed[`${f.id}:post`]; const talked = ui.talked[`ft:${f.id}`];
    items.push(h('li', { class: pressed && 'is-done' }, icon('mic', { size: 16 }), h('span', { class: 'grow' }, h('b', null, 'Basın toplantısı'), h('small', null, pressed ? 'Tamamlandı' : 'Yönetim ve taraftar tepkisini etkiler')), pressed ? icon('check', { size: 16 }) : btn('Başla', { kind: 'sec', size: 's', href: `#/basin/${f.id}?k=post` })));
    items.push(h('li', { class: talked && 'is-done' }, icon('door', { size: 16 }), h('span', { class: 'grow' }, h('b', null, 'Soyunma odası'), h('small', null, talked ? 'Konuşma yapıldı' : 'Takım moralini etkiler')), talked ? icon('check', { size: 16 }) : btn('Konuş', { kind: 'sec', size: 's', onClick: () => openTeamTalk('ft', f.id, { onDone: () => refresh() }) })));
  }
  let opp = null;
  if (nf) {
    const o = oppClub(nf); const gap = daysTo(sel.date(), nf.date);
    const row = nf.compId ? (sel.table(nf.compId) || []).find((x) => x.clubId === o.id) : null;
    const form = sel.form(o.id, 5).map((x) => x.r);
    opp = h('a', { class: 'rs5-opp', href: `#/mac/${nf.id}` }, crest(o, 40),
      h('span', { class: 'rs5-opp__t' }, h('small', null, `Sıradaki · ${gap <= 0 ? 'bugün' : gap === 1 ? 'yarın' : `${gap} gün sonra`}`), h('b', { class: 'ell' }, clubName(o)),
        h('small', { class: 'ell' }, `${nf.home === meId() ? 'İç saha' : 'Deplasman'}, ${compName(nf)}${row ? `, ${row.pos}. sırada` : ''}`)),
      form.length ? formRow(form) : null);
    items.push(h('li', null, icon('train', { size: 16 }), h('span', { class: 'grow' }, h('b', null, 'Antrenman'), h('small', null, gap <= 3 ? 'Maç yakın: yükü hafiflet, yorgunları dinlendir' : 'Sıradaki rakibe göre haftayı planla')), btn('Plan', { kind: 'sec', size: 's', href: '#/antrenman' })));
  }
  if (!items.length && !opp) return null;
  return panel('Sonraki adımlar', { cls: 'rs5-next' }, opp, h('ul', { class: 'rs5-next__l' }, items));
}
function result(params) {
  const f = sel.fixture(+params.id);
  if (!f) return empty('calendar', 'Maç bulunamadı', '', btn('Merkeze dön', { kind: 'sec', href: '#/merkez' }));
  if (!f.result) return prematch(params);
  const home = sel.club(f.home), away = sel.club(f.away); const s = f.events?.stats;
  const mine = f.home === meId() || f.away === meId();
  const us = mine ? usSide(f) : 0; const d = f.result[us] - f.result[1 - us];
  if (mine && d > 0) { achieve('FIRST_WIN'); if (d >= 5) achieve('BIG_WIN'); }
  const ev = (f.events?.ev || []).slice().sort((a, b) => a.min - b.min);
  const goals = (side) => ev.filter((e) => e.t === 'goal' && e.side === side).map((e) => `${lastName(sel.player(e.by)?.name || '')}\u00a0${e.min}'`).join(', ');
  const rt = f.events?.ratings || {};
  const lu = f.events?.lineups;
  const marks = marksOf(ev);
  const pom = f.events?.pom ? sel.player(f.events.pom) : null;
  const pk = pom ? marks[pom.id] : null;
  const pomWhy = pk ? [pk.g && (pk.g > 1 ? `${pk.g} gol` : 'gol'), pk.a && (pk.a > 1 ? `${pk.a} asist` : 'asist')].filter(Boolean).join(', ') : '';
  const shots = shotsOf(f);
  const week = mine ? sel.weekSummary() : null;
  const rx = mine && typeof sel.matchReaction === 'function' ? sel.matchReaction(f.id) : null;
  return h('div', { class: 'rs rs5' },
    pageHead({ title: mine ? (d > 0 ? 'Galibiyet' : d < 0 ? 'Yenilgi' : 'Beraberlik') : 'Maç raporu', eyebrow: compEyebrow(f), sub: `${compName(f)}, ${roundName(f)}, ${fmt.long(f.date)}${f.att ? (globalThis.MJ_LANG === 'en' ? `, ${f.att.toLocaleString('en-GB')} spectators` : `, ${fmt.int(f.att)} seyirci`) : ''}${f.atmo != null && globalThis.MJ_LANG !== 'en' ? `, atmosfer: ${atmoWord(f.atmo).toLocaleLowerCase('tr')}` : ''}`,
      actions: mine && f.id === sel.lastMatch()?.id ? [btn('Basın toplantısı', { kind: 'ghost', icon: 'mic', href: `#/basin/${f.id}?k=post` }), btn('Soyunma odası', { kind: 'ghost', icon: 'door', onClick: () => openTeamTalk('ft', f.id, { onDone: () => refresh() }) })] : null }),
    h('section', { class: ['rs-board', 'k-pn--stage', mine && (d > 0 ? 'is-w' : d < 0 ? 'is-l' : 'is-d')] },
      h('div', { class: 'rs-t' }, crest(home, 72), h('b', null, clubName(home)), h('small', null, goals(0))),
      h('div', { class: 'rs-s num' }, h('span', null, f.result[0]), h('i', null, '–'), h('span', null, f.result[1]), s ? h('small', { class: 'rs5-xg' }, `Gol beklentisi ${fmt.dec(s.xg[0])} – ${fmt.dec(s.xg[1])}`) : null),
      h('div', { class: 'rs-t' }, crest(away, 72), h('b', null, clubName(away)), h('small', null, goals(1)))),
    s ? h('div', { class: 'rs-grid' },
      h('div', { class: 'rs-main' },
        mine ? panel(d > 0 ? 'Neden kazandık?' : d < 0 ? 'Neden kaybettik?' : 'Maçın hikâyesi', {}, h('ul', { class: 'rs-why' }, reasons(f).map(([tone, ti, tx]) => h('li', { class: `is-${tone}` }, h('b', null, ti), h('p', null, tx))))) : null,
        momentsPanel(f, home, away, ev),
        panel('Gol beklentisi akışı', { sub: `${clubShort(home)} ${fmt.dec(s.xg[0])}, ${clubShort(away)} ${fmt.dec(s.xg[1])}` }, xgTimeline(shots, [clubShort(home), clubShort(away)], { colors: mine ? (usSide(f) === 0 ? ['var(--club-ui)', 'var(--opp)'] : ['var(--opp)', 'var(--club-ui)']) : undefined })),
        statsPanel(f, s, ev, home, away, mine, us),
        reactionPanel(rx),
        mapsPanel(f, home, away, mine, us)),
      h('aside', { class: 'rs-side' },
        pom ? h('section', { class: 'k-pn rs-pom' }, h('small', null, 'Maçın oyuncusu'), h('a', { href: `#/oyuncu/${pom.id}` }, face(pom, pom.club, 56), h('span', null, h('b', null, pom.name), h('small', null, [pom.club?.name, pomWhy].filter(Boolean).join(' · ')))), h('b', { class: 'rs-pom__r num' }, fmt.dec(rt[pom.id] || 0, 1))) : null,
        mine ? nextPanel(f) : null,
        lu ? ratingsPanel(f, home, away, lu, rt, marks, us, pom?.id) : null,
        mine ? fitnessPanel(f, ev, lu, us) : null,
        week ? weekPanel({ ...week, hideNext: true, hideConf: !!rx }) : null,
        mine ? btn('Merkeze dön', { kind: 'sec', icon: 'home', href: '#/merkez' }) : null)) : empty('chart', 'Ayrıntılı rapor yok', 'Bu maç hızlı simüle edildi; sadece skor kaydedildi.'));
}
/** Week summary panel (table move, board, morale, who is out, what's next). */
function weekPanel(w) {
  const moved = w.prevPos ? w.prevPos - w.pos : 0;
  const nf = w.next ? sel.fixture(w.next) : sel.nextFixture?.() || null;
  // the game's summary carries board confidence as `board` and no morale: the squad average is read here
  const conf = w.conf ?? w.board; const sq = sel.squad(); const mor = w.morale ?? (sq.length ? Math.round(sq.reduce((a, p) => a + (p.morale ?? 60), 0) / sq.length) : null);
  const moodW = (m) => (m >= 75 ? 'Çok yüksek' : m >= 60 ? 'İyi' : m >= 45 ? 'Orta' : 'Düşük');
  return panel('Haftanın özeti', {}, h('ul', { class: 'rs-week' },
    h('li', null, h('span', null, 'Lig sırası'), h('b', null, `${w.pos}.`, moved ? h('small', { class: moved > 0 ? 'acc' : 'neg' }, ` ${moved > 0 ? '▲' : '▼'}${Math.abs(moved)}`) : null)),
    conf != null && !w.hideConf ? h('li', null, h('span', null, 'Yönetim güveni'), h('b', null, `%${Math.round(conf)}`)) : null,
    mor != null ? h('li', null, h('span', null, 'Takım morali'), h('b', null, `${moodW(mor)} (${mor})`)) : null,
    w.unavailable?.length ? h('li', null, h('span', null, 'Forma giyemeyecek'), h('b', null, w.unavailable.map((id) => lastName(sel.player(id)?.name || '')).join(', '))) : null,
    nf && !w.hideNext ? h('li', null, h('span', null, 'Sıradaki'), h('a', { href: `#/mac/${nf.id}` }, h('b', null, `${clubShort(oppClub(nf))}, ${fmt.dm(nf.date)}`))) : null));
}

// ------------------------------------------------------------------ press conference
/** Still room photo (no 3D, nothing animated): the small file on phones. */
// absolute: a relative url() inside a custom property resolves against the stylesheet, not the page
const roomUrl = (k) => new URL(`./assets/rooms/${k}${matchMedia('(max-width: 760px)').matches ? '-s' : ''}.webp`, document.baseURI).href;
/** Our manager's portrait (the avatar made at career start). */
function mgrFace(club, size) { const m = sel.me(); const p = m.person || {}; return face(p.id || 'me', club, size, p.ext?.look || p.look || {}); }
/** Press room backdrop with our crest on the blank wall behind the microphones. */
function roomStage(k, club, label) {
  return h('div', { class: `room room--${k}`, role: 'img', 'aria-label': label, style: { 'background-image': `url(${roomUrl(k)})`, '--club': club.colors?.[0] || '#1d3557' } },
    h('div', { class: 'room__wall' }, crest(club, 64), h('b', null, club.name)),
    h('div', { class: 'room__desk' }, h('span', { class: 'room__me' }, mgrFace(club, 92)),
      h('span', { class: 'room__plate' }, h('b', null, sel.me().person?.name || 'Teknik direktör'), h('small', null, `Teknik direktör, ${clubShort(club)}`))));
}
function press(params, ctx) {
  const f = sel.fixture(+params.id);
  const phase = f && (ctx.query?.k === 'post' || f.result) ? 'post' : 'pre';
  const game = typeof act.pressOpen === 'function' && typeof sel.press === 'function';
  if (!f || (!game && !Sc())) return empty('mic', 'Basın toplantısı yok', 'Bu maç için toplantı planlanmadı.');
  const key = `${phase}:${f.id}`;
  const fxWord = { team: 'Takım', board: 'Yönetim', fans: 'Taraftar', media: 'Basın' };
  let st = ui.press && ui.press.key === key ? ui.press : null;
  if (!st) {
    st = ui.press = { key, qs: [], i: 0, answers: [], fx: {}, game };
    if (game) {
      // Game: T4 keeps the conference in the save (effects apply per answer, anti-repeat memory).
      let pc = sel.press();
      if (!pc || pc.fixtureId !== f.id || pc.phase !== phase) { act.pressOpen(phase, f.id); pc = sel.press(); }
      st.qs = pc?.qs || []; st.i = pc ? pc.answers.filter((x) => x != null).length : 0;
      if (pc?.done) st.i = st.qs.length;
    } else st.qs = Sc().press.conference(phase, scriptCtx(f));
  }
  const q = st.qs[st.i];
  const total = st.qs.length;
  const sumFx = (e) => { for (const k of Object.keys(fxWord)) if (e && e[k]) st.fx[k] = (st.fx[k] || 0) + e[k]; };
  const done = !q;
  if (done && !st.applied) { st.applied = true; if (!st.game) act.pressDone(st.fx); ui.pressed[phase === 'post' ? `${f.id}:post` : f.id] = true; }
  const answer = (ai) => {
    const a = q.a[ai];
    if (st.game) { const r = act.pressAnswer(st.i, ai); if (r && r.ok === false) { toast(r.msg || 'Cevap verilemedi', { tone: 'warn' }); return; } sumFx(r?.fx); }
    else sumFx(a.e);
    st.answers.push({ q: q.q, who: q.who, outlet: q.outlet, t: a.t, tone: a.tone }); st.i++;
    st.mood = pressMood(a.tone); st.scene?.setState(st.mood);
    refresh();
  };
  // the press-room 3D scene is off (it froze weaker devices): the room is a plain two-column page, nothing is left empty
  if (SCENES && !st.host) {
    const club = sel.me().club;
    st.host = h('div', { class: 'pr-scene', 'aria-hidden': 'true' });
    mountScene(st.host, 'press', { club, colors: club.colors, state: st.mood || 'talk' }).then((x) => { st.scene = x; if (!st.host?.isConnected && !location.hash.startsWith('#/basin/')) x.stop(); }).catch(() => st.host?.classList.add('is-static'));
    const leave = () => { if (location.hash.startsWith(`#/basin/${f.id}`)) return; window.removeEventListener('hashchange', leave); st.scene?.stop(); st.scene = null; st.host = null; };
    window.addEventListener('hashchange', leave);
  }
  const endAll = () => { if (st.game) act.pressSkip(); else st.fx.media = (st.fx.media || 0) - 1; st.i = total; refresh(); };
  const opp = oppClub(f), me = sel.me().club; const home = f.home === meId() ? me : opp, away = f.home === meId() ? opp : me;
  const fxCell = (k) => { const v = st.fx[k] || 0; const tone = v > 0 ? 'pos' : v < 0 ? 'neg' : 'nil';
    return h('li', { class: `pr2-fx__i is-${tone}` }, h('span', null, fxWord[k]), h('i', { class: 'pr2-fx__bar', 'aria-hidden': 'true' }, h('b', { style: `--v:${Math.max(-3, Math.min(3, v)) / 3}` })),
      h('small', null, v > 0 ? 'Olumlu' : v < 0 ? 'Olumsuz' : 'Nötr')); };
  const side = h('aside', { class: 'pr2-side' },
    h('section', { class: 'k-pn pr2-match' },
      h('p', { class: 'pr2-kick' }, phase === 'pre' ? 'Maç öncesi' : 'Maç sonrası', h('span', null, fmt.long ? fmt.long(f.date) : f.date)),
      h('div', { class: 'pr2-vs' },
        h('a', { class: 'pr2-club', href: `#/kulupler/${home.id}` }, crest(home, 44), h('b', null, clubShort(home))),
        f.result ? h('strong', { class: 'pr2-score' }, `${f.result[0]}–${f.result[1]}`) : h('span', { class: 'pr2-v' }, 'vs'),
        h('a', { class: 'pr2-club', href: `#/kulupler/${away.id}` }, crest(away, 44), h('b', null, clubShort(away))))),
    total ? h('section', { class: 'k-pn pr2-agenda' }, h('h2', { class: 'pr2-h' }, 'Gündem'),
      h('ol', null, st.qs.map((qq, i) => h('li', { class: i < st.i ? 'is-done' : i === st.i ? 'is-now' : '' },
        h('span', { class: 'pr2-agenda__n' }, i < st.i ? icon('check', { size: 14 }) : String(i + 1)),
        h('span', null, h('b', null, qq.who || 'Muhabir'), h('small', null, i < st.i ? (st.answers[i]?.tone || 'Cevaplandı') : i === st.i ? 'Şimdi soruyor' : (qq.outlet || 'Sırada')))))) ) : null,
    h('section', { class: 'k-pn pr2-fx' }, h('h2', { class: 'pr2-h' }, 'Cevaplarının etkisi'), h('ul', null, Object.keys(fxWord).map(fxCell))));
  const log = st.answers.length ? h('section', { class: 'pr2-log', 'aria-label': 'Konuşma kaydı' }, h('h2', { class: 'pr2-h' }, 'Kayıt'),
    h('ol', null, st.answers.map((a) => h('li', null,
      h('p', { class: 'pr2-log__q' }, h('small', null, [a.who, a.outlet].filter(Boolean).join(', ')), a.q),
      h('p', { class: 'pr2-log__a' }, h('small', null, 'Sen'), a.t))))) : null;
  const initials = (n) => up(String(n || 'M').split(/\s+/).map((w) => w[0]).slice(0, 2).join(''));
  const main = done
    ? h('section', { class: 'k-pn pr2-card pr2-end' }, h('h2', { class: 'pr2-qq' }, total ? 'Toplantı bitti' : 'Bugün soru yok'),
        h('p', { class: 'mu' }, total ? 'Verdiğin cevapların etkisi solda. Takım, yönetim ve taraftar bunları hatırlayacak.' : 'Gazeteciler bu hafta başka konularla meşgul.'),
        h('div', { class: 'pr2-endbtn' }, btn(f.result ? 'Maç raporuna dön' : 'Maç önüne dön', { kind: 'pri', href: f.result ? `#/mac/${f.id}/sonuc` : `#/mac/${f.id}` })))
    : h('section', { class: 'k-pn pr2-card' },
        h('header', { class: 'pr2-who' }, h('span', { class: 'pr2-av', 'aria-hidden': 'true' }, initials(q.who)),
          h('span', null, h('b', null, q.who || 'Muhabir'), h('small', null, q.outlet || 'Basın')),
          h('span', { class: 'pr2-count' }, `${st.i + 1} / ${total}`)),
        h('blockquote', { class: 'pr2-qq' }, q.q),
        h('div', { class: 'pr2-opts' }, q.a.map((a, ai) => h('button', { type: 'button', class: 'pr2-opt', onclick: () => answer(ai) },
          h('span', { class: 'pr2-opt__k', 'aria-hidden': 'true' }, String.fromCharCode(65 + ai)), h('span', { class: 'pr2-opt__t' }, a.t), a.tone ? h('small', { class: 'pr2-tone' }, a.tone) : null))),
        h('div', { class: 'pr2-skip' }, st.game ? null : btn('Soruyu geç', { kind: 'ghost', size: 's', onClick: () => { st.fx.media = (st.fx.media || 0) - 1; st.i++; refresh(); } }),
          btn(st.game ? 'Yardımcım devam etsin' : 'Toplantıyı bitir', { kind: 'ghost', size: 's', onClick: endAll })));
  return h('div', { class: 'pr' },
    pageHead({ title: 'Basın toplantısı', sub: `${phase === 'pre' ? 'Maç öncesi' : 'Maç sonrası'}: ${opp.name}` }),
    h('div', { class: 'pr2' }, side, h('div', { class: 'pr2-main' }, st.host || roomStage('basin', me, phase === 'pre' ? 'Maç öncesi basın toplantısı' : 'Maç sonrası basın toplantısı'), main, log)));
}

/** Press-room crowd state from the answer's tone word: provocative answers make the room tense, light or measured ones calm it. */
const PR_TENSE = new Set(['Kışkırtıcı', 'Sert', 'Suçlayıcı', 'Savunmacı', 'Kaçamak', 'Talepkâr', 'Eleştirel', 'İddialı', 'Açık sözlü', 'Tutkulu', 'Hırslı', 'Cesur',
  'Provocative', 'Combative', 'Harsh', 'Stern', 'Tough', 'Accusatory', 'Defensive', 'Evasive', 'Demanding', 'Critical', 'Bold', 'Ambitious', 'Blunt', 'Outspoken', 'Passionate', 'Brave', 'Confrontational']);
const PR_CALM = new Set(['Esprili', 'Sakin', 'Dengeli', 'Sportmen', 'Diplomatik', 'Saygılı', 'Anlayışlı', 'Rahat', 'Mütevazı', 'Pozitif', 'Takımcı', 'Kurumsal', 'Profesyonel', 'Adil', 'Güvenli',
  'Witty', 'Humorous', 'Playful', 'Calm', 'Balanced', 'Measured', 'Sporting', 'Diplomatic', 'Respectful', 'Understanding', 'Relaxed', 'Modest', 'Humble', 'Positive', 'Team-first', 'Corporate', 'Professional', 'Fair', 'Confident', 'Reassuring']);
function pressMood(tone) { return PR_TENSE.has(tone) ? 'tense' : PR_CALM.has(tone) ? 'calm' : 'talk'; }

register({ id: 'prematch', path: 'mac/:id', section: 'comps', title: 'Maç önü', render: prematch,
  devam: (p) => { const f = sel.fixture(+p.id); if (!f || f.result || f.date !== sel.date()) return null; const n = xiProblems().filter((x) => !x.soft).length;
    if (n) return { label: 'İlk 11\'i düzelt', short: 'Düzelt', botSub: n === 1 ? tl('1 sorun', '1 issue') : tl('{n} sorun', '{n} issues', { n }), sub: n === 1 ? tl('1 sorun var', '1 issue to fix') : tl('{n} sorun var', '{n} issues to fix', { n }), run: goFixXI };
    return { label: 'Maça çık', sub: `${clubShort(oppClub(f))}, ${f.home === meId() ? 'iç saha' : 'deplasman'}`, run: () => kickoff(f.id) }; } });
register({ id: 'watch', path: 'mac/:id/izle', section: 'comps', title: 'Maç', render: watch, noShell: true,
  devam: (p) => ({ label: 'Maç sonu', sub: 'Rapor', run: () => go(`#/mac/${p.id}/sonuc`) }) });
register({ id: 'result', path: 'mac/:id/sonuc', section: 'comps', title: 'Maç sonu', render: result });
register({ id: 'press', path: 'basin/:id', section: 'comps', title: 'Basın toplantısı', render: press });

/** How the live match is shown: every minute, an extended summary or key moments only (also changeable in the match). */
const WATCH = [['full', 'Tümü', 'Maçın tamamı'], ['ext', 'Genel özet', 'Pozisyonlar ve önemli anlar'], ['key', 'Önemli anlar', 'Yalnızca goller ve büyük fırsatlar']];
function watchMode() {
  let cur = 'full'; try { cur = localStorage.getItem('menajer2_match_hl') || 'full'; } catch { /* private */ }
  const desc = h('small', { class: 'mu pm-watch__d' }, (WATCH.find((x) => x[0] === cur) || WATCH[0])[2]);
  const wrap = h('div', { class: 'pm-watch' }, h('span', { class: 'pm-watch__l' }, 'Maçı izleme'),
    seg(WATCH.map(([v, l]) => ({ v, l })), cur, (v) => { try { localStorage.setItem('menajer2_match_hl', v); } catch { /* private */ } wrap.replaceWith(watchMode()); }, { label: 'Maçı izleme biçimi', size: 'wide' }), desc);
  return wrap;
}

/** Eight locker name plates, left to right (3 on the side wall, 5 on the back); the captain stands at plate 6 (index 5). */
function plateNames(players) {
  const xi = (sel.tactics()?.slots || []).map((u) => u.pid).filter(Boolean);
  const cap = sel.tactics()?.takers?.captain;
  const pool = [...xi, ...players.map((p) => p.id)].filter((id, i, a) => a.indexOf(id) === i).map((id) => sel.player(id)).filter(Boolean);
  const list = pool.filter((p) => p.id !== cap).slice(0, 8);
  const c = cap ? sel.player(cap) : null; if (c) list.splice(5, 0, c);
  return list.slice(0, 8).map((p) => up(lastName(p.name)));
}

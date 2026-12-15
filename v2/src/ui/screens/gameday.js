// Maç günü: pre-match (one pane: both XIs, problems that block kick-off, assistant suggestion that never
// auto-applies), dressing-room team talks (pre / half-time / full-time), match replay fallback when T3's live
// screen is not registered, post-match data hub, week summary and press conference.
import { h, icon, btn, panel, pageHead, face, ovr, posChip, tag, empty, crest, formRow, duel, seg } from '../ds/ui.js';
import { pitchSvg, xgTimeline, shotMap } from '../ds/charts.js';
import { fmt, styleOf, clubShort } from '../ds/football.js';
import { sheet, toast } from '../ds/overlay.js';
import { sel, act } from '../port.js';
import { register, go, allScreens, refresh } from '../router.js';
import { xiProblems, candidates, lastName } from './tactics.js';
import { compName, roundName } from './home.js';
import { mountScene } from '../../scenes/scenes.js';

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
  const sh = sheet({ title: `Soyunma odası: ${stageName}`, size: 'l', cls: 'tt', onClose: () => { scene?.stop(); if (!done) { done = true; o.onDone?.(null); } } },
    host, h('div', { class: 'tt-body' }, tip ? h('p', { class: 'tt-asst' }, icon('info', { size: 16 }), h('span', null, h('b', null, 'Yardımcın: '), tip)) : null, said, list), foot);
  const us = o.score || (f.result ? [f.result[usSide(f)], f.result[1 - usSide(f)]] : [0, 0]);
  const mood0 = stage === 'pre' ? 'focused' : us[0] > us[1] ? (stage === 'ft' ? 'celebrate' : 'fired') : us[0] < us[1] ? 'dejected' : 'focused';
  mountScene(host, 'dressing', { colors: club.colors, phase: stage, mood: mood0, names: players.slice(0, 6).map((p) => lastName(p.name).toLocaleUpperCase('tr')) }).then((x) => { scene = x; }).catch(() => {});
  function choose(x) {
    let res;
    if (game) { res = act.teamTalk(stage, x.k, f.id, extra); if (!res || res.ok === false) { toast(res?.msg || 'Konuşma yapılamadı', { tone: 'warn' }); return; } }
    else { res = Sc().locker.talk(stage, x.key, x.k, ctx, players); if (!res) return; }
    const avg = res.avg ?? (res.reactions?.length ? res.reactions.reduce((a, r) => a + r.v, 0) / res.reactions.length : 0);
    scene?.setMood(res.band === 'great' || res.band === 'good' ? (stage === 'ft' && us[0] > us[1] ? 'celebrate' : 'fired') : res.band === 'neutral' ? 'focused' : 'dejected');
    list.replaceWith(h('div', { class: 'tt-react' },
      h('p', { class: 'tt-band' }, tag({ great: 'Takım ateşlendi', good: 'Olumlu karşılandı', neutral: 'Etkisi sınırlı', bad: 'Ters tepti', awful: 'Soyunma odası gerildi' }[res.band] || 'Mesaj iletildi', avg >= 2 ? 'acc' : avg >= -1 ? 'mu' : 'neg'),
        res.repeated ? h('small', { class: 'mu' }, ' Aynı sözleri sık kullandın; etkisi azaldı.') : null),
      h('ul', null, (res.reactions || []).slice().sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 5).map((r) => h('li', null, h('b', null, r.name), h('span', { class: r.v >= 2 ? 'acc' : r.v <= -2 ? 'neg' : 'mu' }, r.line)))),
      res.captain ? h('p', { class: 'tt-cap' }, h('b', null, 'Kaptan: '), res.captain) : null));
    said.replaceChildren(h('blockquote', { class: 't-prose' }, `“${res.said}”`));
    foot.replaceChildren(btn(stage === 'pre' ? 'Sahaya çık' : stage === 'ht' ? 'İkinci yarıya başla' : 'Tamam', { kind: 'pri', onClick: () => finish(res) }));
    if (!game) act.talkDone({ avg, stage });
  }
  function finish(res) { done = true; ui.talked[`${stage}:${f.id}`] = true; sh.close(); scene?.stop(); o.onDone?.(res); }
  return sh;
}

// ------------------------------------------------------------------ pre-match
/** Horizontal pitch with our XI (left, attacking right) and the opponent's probable XI. */
function duelPitch(f) {
  const t = sel.tactics(); const defs = sel.formation(t.formation);
  const opp = oppClub(f); const oppForm = opp.tactics?.formation && sel.formation(opp.tactics.formation) ? opp.tactics.formation : '4-4-2';
  const oppDefs = sel.formation(oppForm);
  const oppSq = sel.squad(opp.id).filter((p) => !p.inj && !p.ban);
  const used = new Set();
  const oppXI = oppDefs.map((d) => { let best = null, bv = -1; for (const p of oppSq) { if (used.has(p.id)) continue; const v = (p.ovrR ? (p.ovrR[0] + p.ovrR[1]) / 2 : p.ovr) * sel.posFit(p.id, d.g); if (v > bv) { bv = v; best = p; } } if (best) used.add(best.id); return best; });
  const probs = xiProblems();
  const wrap = h('div', { class: 'pm-pitch on-pitch' }, pitchSvg({ landscape: true, fit: 'none', cls: 'pm-pitch__svg' }));
  const pt = (d, side) => { const x = d.d === -1 ? 5 : 14 + d.d * 31; return { left: `${side ? 100 - x : x}%`, top: `${50 + d.l * (side ? -40 : 40)}%` }; };
  t.slots.forEach((s, i) => { const p = s.pid ? sel.player(s.pid) : null; const pr = probs.find((x) => x.slot === s.slot);
    wrap.appendChild(h('a', { class: ['pm-disc', !p && 'is-empty', pr && (pr.soft ? 'is-warn' : 'is-bad')], href: '#/taktik', style: pt(defs[i], 0), 'data-tip': pr?.text || (p ? `${p.name}, ${sel.roles()[s.role]?.name}` : 'Boş') },
      h('b', null, p ? p.squadNo || '' : '?'), h('span', null, p ? lastName(p.name) : 'Boş'))); });
  oppDefs.forEach((d, i) => { const p = oppXI[i]; if (!p) return;
    wrap.appendChild(h('a', { class: 'pm-disc is-opp', href: `#/oyuncu/${p.id}`, style: pt(d, 1), 'data-tip': `${p.name}${p.kn < 40 ? ' (tahmini)' : ''}` }, h('b', null, p.squadNo || ''), h('span', null, lastName(p.name)))); });
  wrap.appendChild(h('span', { class: 'pm-lab pm-lab--l' }, `${clubShort(sel.me().club)}, ${t.formation}`));
  wrap.appendChild(h('span', { class: 'pm-lab pm-lab--r' }, `${clubShort(opp)}, ${oppForm} (tahmini)`));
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
  const mgr = sel.person(opp.managerId);
  const oppTop = sel.squad(opp.id).filter((p) => p.kn >= 25).sort((a, b) => b.ovr - a.ovr)[0];
  const talked = ui.talked[`pre:${f.id}`];
  return h('div', { class: 'pm' },
    pageHead({ title: 'Maç önü', sub: `${compName(f)}, ${roundName(f)}, ${fmt.long(f.date)}` }),
    h('section', { class: 'pm-band k-pn--stage', 'aria-label': 'Eşleşme' },
      h('div', { class: 'pm-tm' }, crest(home, 64), h('div', null, h('h2', { class: 't-d2' }, home.name), meta(home))),
      h('div', { class: 'pm-mid' }, h('b', { class: 'num' }, isToday ? 'Bugün' : fmt.dm(f.date)), h('small', null, `${home.stadium?.name || ''}${home.stadium?.seats ? `, ${fmt.int(home.stadium.seats)} kişilik` : ''}`)),
      h('div', { class: 'pm-tm pm-tm--r' }, h('div', null, h('h2', { class: 't-d2' }, away.name), meta(away)), crest(away, 64))),
    h('div', { class: 'pm-grid' },
      h('div', { class: 'pm-main' }, duelPitch(f),
        h('div', { class: 'k-grid2' },
          panel('Yedekler', { flush: true, sub: `${bench.length} oyuncu` }, bench.length ? h('ul', { class: 'pm-bench' }, bench.map((p) => h('li', null, posChip(p.pos[0]), h('a', { href: `#/oyuncu/${p.id}`, class: 'ell grow' }, p.name), h('small', { class: p.cond < 80 ? 'warn' : 'mu' }, `%${p.cond}`), ovr(p)))) : h('div', { class: 'k-pn__b' }, empty('squad', 'Yedek yok', 'Taktik ekranından yedek kulübesini doldur.'))),
          panel('Dikkat', { sub: probs.length ? `${probs.length} konu` : 'Her şey hazır' }, probs.length ? h('ul', { class: 'pm-probs' }, probs.map((p) => { const c = candidates(p.slot, 3);
            return h('li', { class: p.soft ? 'is-warn' : 'is-bad' }, icon(p.soft ? 'alert' : 'cross', { size: 16 }), h('div', { class: 'grow' }, h('p', null, p.text),
              c.length ? h('div', { class: 'pm-cands' }, h('small', { class: 'mu' }, 'Yerine:'), c.map(({ p: cp }) => btn(`${lastName(cp.name)} (${cp.ovr})`, { kind: 'ghost', size: 's', onClick: () => { act.setSlot(p.slot, cp.id); toast(`${cp.name} ilk 11'de`); } }))) : null)); }))
            : empty('check', 'İlk 11 hazır', 'Sakat, cezalı ya da mevkisi dışında oynayan oyuncu yok.')))),
      h('aside', { class: 'pm-side' },
        panel('Rakip', { action: h('a', { class: 'k-link', href: '#/taktik/rakip' }, 'Rapor', icon('right', { size: 14 })) },
          h('dl', { class: 'pm-opp' }, h('div', null, h('dt', null, 'Oyun tarzı'), h('dd', null, styleOf(mgr) || 'Dengeli')), h('div', null, h('dt', null, 'Teknik direktör'), h('dd', null, mgr?.name || '–')), h('div', null, h('dt', null, 'Diziliş'), h('dd', null, opp.tactics?.formation || '4-4-2'))),
          oppTop ? h('a', { class: 'pm-star', href: `#/oyuncu/${oppTop.id}` }, face(oppTop.id, opp, 44), h('span', null, h('b', null, oppTop.name), h('small', null, `${oppTop.stats.g} gol, ${oppTop.stats.apps} maç`))) : null),
        h('section', { class: 'k-pn pm-go' }, h('h2', { class: 't-h' }, 'Hazır mısın?'),
          h('p', { class: 'mu' }, hard.length ? `Başlamadan önce ${hard.length} sorunu çözmelisin: ${hard.map((x) => x.text).join(', ')}.` : `İlk 11 tamam. Taktik uyumu %${t.familiarity}.${ui.pressed[f.id] ? ' Basın toplantısı bitti.' : ''}`),
          !isToday ? h('p', { class: 'warn t-s' }, `Maç ${fmt.rel(sel.date(), f.date)}. Devam ile maç gününe gelebilirsin.`) : null,
          isToday && !talked ? btn('Soyunma odasına geç', { kind: 'pri', size: 'l', icon: 'door', disabled: hard.length > 0, onClick: () => openTeamTalk('pre', f.id, { onDone: () => refresh() }) }) : null,
          isToday ? btn(talked ? 'Maça çık' : 'Konuşmadan maça çık', { kind: talked ? 'pri' : 'sec', size: talked ? 'l' : null, icon: 'whistle', disabled: hard.length > 0, onClick: () => kickoff(f.id), attrs: { 'data-test': 'kickoff' } }) : null,
          !ui.pressed[f.id] ? btn('Basın toplantısı', { kind: 'ghost', icon: 'mic', href: `#/basin/${f.id}` }) : null,
          btn('Taktiği düzenle', { kind: 'ghost', icon: 'tactic', href: '#/taktik' })))));
}

/** Start the match: T3's live screen if present, otherwise play and replay it here. */
export function kickoff(fid) {
  const hard = xiProblems().filter((p) => !p.soft);
  if (hard.length) { toast('İlk 11\'de forma giyemeyecek oyuncu var', { tone: 'neg' }); return; }
  if (hasLive()) { go(`#/mac/${fid}/canli`); return; }
  act.playMatch(+fid);
  ui.watch = { fid: +fid, t0: performance.now(), speed: 1, ht: false, done: false };
  go(`#/mac/${fid}/izle`);
}

// ------------------------------------------------------------------ match replay (fallback viewer)
const EV_TXT = { goal: 'Gol', yellow: 'Sarı kart', red: 'Kırmızı kart', inj: 'Sakatlık' };
function watch(params) {
  const f = sel.fixture(+params.id);
  if (!f || !f.result) return prematch(params);
  if (!ui.watch || ui.watch.fid !== f.id) ui.watch = { fid: f.id, t0: performance.now() - 1e9, speed: 1, ht: true, done: true };
  const w = ui.watch;
  const home = sel.club(f.home), away = sel.club(f.away);
  const ev = (f.events?.ev || []).slice().sort((a, b) => a.min - b.min);
  const clock = h('b', { class: 'mw-clock num', 'aria-live': 'off' }, '0\'');
  const sc = [h('b', { class: 'num' }, '0'), h('b', { class: 'num' }, '0')];
  const feed = h('ol', { class: 'mw-feed', 'aria-live': 'polite' });
  const bar = h('i', { class: 'mw-bar__i' });
  const momentum = h('div', { class: 'mw-mom' }, Array.from({ length: 18 }, () => h('i')));
  const ctrl = h('div', { class: 'mw-ctrl' },
    seg([{ v: 1, l: 'Normal' }, { v: 3, l: 'Hızlı' }], w.speed, (v) => { w.speed = v; ctrl.querySelectorAll('[role=radio]').forEach((b, i) => { b.setAttribute('aria-checked', String([1, 3][i] === v)); b.className = [1, 3][i] === v ? 'is-on' : ''; }); }, { label: 'Hız', size: 's' }),
    btn('Sona atla', { kind: 'ghost', size: 's', icon: 'next', onClick: () => { w.min = 95; } }));
  const endBtn = h('div', { class: 'mw-end' });
  const root = h('div', { class: 'mw hud' },
    h('header', { class: 'mw-board' }, h('div', { class: 'mw-t' }, crest(home, 48), h('span', null, home.name)), h('div', { class: 'mw-s' }, sc[0], h('span', null, '–'), sc[1]), h('div', { class: 'mw-t mw-t--r' }, h('span', null, away.name), crest(away, 48))),
    h('div', { class: 'mw-mid' }, clock, h('div', { class: 'mw-bar' }, bar), ctrl),
    h('div', { class: 'mw-body' }, h('div', { class: 'mw-left' }, h('h2', { class: 't-s mu' }, 'Maç akışı'), momentum, feed), endBtn));
  let shown = 0; let raf = 0;
  if (w.min == null) w.min = w.done ? 95 : 0;
  let last = performance.now();
  const step = (now) => {
    if (!root.isConnected) { cancelAnimationFrame(raf); return; }
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    if (!w.paused) w.min = Math.min(95, w.min + dt * 3.6 * w.speed);
    const m = Math.floor(w.min);
    clock.textContent = m >= 90 ? (w.min >= 95 ? 'MS' : `90+${m - 89}'`) : `${m}'`;
    bar.style.width = `${Math.min(100, (w.min / 95) * 100)}%`;
    while (shown < ev.length && ev[shown].min <= m && (w.ht || ev[shown].min <= 45)) {
      const e = ev[shown++]; const p = sel.player(e.by); const club = e.side ? away : home;
      if (e.t === 'goal') sc[e.side].textContent = String(+sc[e.side].textContent + 1);
      feed.prepend(h('li', { class: [`mw-ev mw-ev--${e.t}`, e.side === usSide(f) ? 'is-us' : 'is-them', 'is-new'] }, h('span', { class: 'num' }, `${e.min}'`), e.t === 'goal' ? icon('ball', { size: 16 }) : e.t === 'inj' ? icon('cross', { size: 16 }) : h('i', { class: e.t === 'red' ? 'ev-r' : 'ev-y' }),
        h('span', null, h('b', null, `${EV_TXT[e.t]}: ${p ? p.name : ''}`), h('small', null, `${clubShort(club)}${e.t === 'goal' && e.as ? `, asist ${sel.player(e.as)?.name || ''}` : ''}${e.t === 'goal' && e.how && e.how !== 'ayak' ? `, ${e.how}` : ''}`))));
    }
    const bucket = Math.min(17, Math.floor(m / 5.3));
    [...momentum.children].forEach((el, i) => { if (i <= bucket) { const evs = ev.filter((e) => e.t === 'goal' && Math.floor(e.min / 5.3) === i); const hs = ((i * 7919 + f.id) % 9) / 9 - 0.5 + (f.events.stats.xg[0] - f.events.stats.xg[1]) * 0.25; const v = Math.max(-1, Math.min(1, hs + evs.reduce((s, e) => s + (e.side ? -0.6 : 0.6), 0))); el.style.setProperty('--v', String(v)); el.className = v >= 0 ? 'h' : 'a'; } });
    if (m >= 45 && !w.ht && (shown >= ev.length || ev[shown].min > 45)) { w.ht = true; w.paused = true; feed.prepend(h('li', { class: 'mw-ev mw-ev--ht' }, h('span', { class: 'num' }, '45\''), icon('whistle', { size: 16 }), h('b', null, `İlk yarı bitti: ${sc[0].textContent}–${sc[1].textContent}`)));
      const s0 = +sc[0].textContent, s1 = +sc[1].textContent; const us = usSide(f);
      openTeamTalk('ht', f.id, { score: us === 0 ? [s0, s1] : [s1, s0], onDone: () => { w.paused = false; last = performance.now(); } }) || (w.paused = false); }
    if (w.min >= 95 && !w.shownEnd) { w.shownEnd = true; w.done = true;
      endBtn.replaceChildren(h('p', { class: 't-d3' }, 'Maç sona erdi'), btn('Maç sonu raporu', { kind: 'pri', size: 'l', icon: 'chart', href: `#/mac/${f.id}/sonuc`, attrs: { 'data-test': 'to-result' } }), btn('Soyunma odası', { kind: 'sec', icon: 'door', onClick: () => openTeamTalk('ft', f.id) })); }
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
  if (d > 0 && xd < -0.4) out.push(['acc', 'Verimlilik', `Rakip daha çok pozisyon buldu (${fmt.dec(s.xg[th])} gol beklentisi) ama biz fırsatları değerlendirdik.`]);
  if (d < 0 && xd > 0.4) out.push(['neg', 'Şanssızlık ve bitiricilik', `${fmt.dec(s.xg[us])} gol beklentisine rağmen ${f.result[us]} gol: pozisyonlar boşa gitti.`]);
  if (s.poss[us] >= 58) out.push([d >= 0 ? 'acc' : 'mu', 'Topa sahip olma', `Topun %${s.poss[us]} bizdeydi.${d < 0 ? ' Ama hızlı geçişlerde yakalandık.' : ''}`]);
  if (s.poss[us] <= 42) out.push([d > 0 ? 'acc' : 'neg', 'Rakip oyunu kontrol etti', `Top %${s.poss[th]} rakipteydi. ${d > 0 ? 'Kontra planı işe yaradı.' : 'Orta sahada sayıca az kaldık.'}`]);
  if (s.shots[us] - s.shots[th] >= 6) out.push(['acc', 'Baskı', `${s.shots[us]} şut çektik, rakip ${s.shots[th]}.`]);
  if (s.shots[th] - s.shots[us] >= 6) out.push(['neg', 'Savunma zorlandı', `Rakip ${s.shots[th]} şut çekti.`]);
  const reds = f.events.ev.filter((e) => e.t === 'red'); for (const e of reds) out.push([e.side === us ? 'neg' : 'acc', 'Kırmızı kart', `${sel.player(e.by)?.name || 'Bir oyuncu'} ${e.min}. dakikada oyundan atıldı.`]);
  const gl = f.events.ev.filter((e) => e.t === 'goal');
  const byScorer = {}; for (const e of gl) if (e.side === us && e.by != null) byScorer[e.by] = (byScorer[e.by] || 0) + 1;
  for (const [pid, n] of Object.entries(byScorer)) if (n >= 3) out.unshift(['acc', n === 3 ? 'Hat-trick' : `${n} gol`, `${sel.player(+pid)?.name || 'Golcümüz'} tek başına ${n} kez ağları buldu.`]);
  const conv = (side) => (s.xg[side] > 0.05 ? f.result[side] / s.xg[side] : 0);
  if (d >= 3 && !out.some((x) => x[1] === 'Verimlilik')) out.push(['acc', 'Acımasız bitiricilik', `${fmt.dec(s.xg[us])} gol beklentisinden ${f.result[us]} gol çıkardık${conv(us) > 1.8 ? '; her yarı pozisyon gole döndü' : ''}.`]);
  if (d <= -3) out.push(['neg', 'Ağır yenilgi', `Rakip ${fmt.dec(s.xg[th])} gol beklentisinden ${f.result[th]} gol attı; savunma geçişlerde dağıldı.`]);
  if (!out.length) out.push(d > 0 ? ['acc', 'İnce farklar', 'İki takım da benzer pozisyonlar buldu; anı yakalayan biz olduk.'] : d < 0 ? ['neg', 'İnce farklar', 'İki takım da benzer pozisyonlar buldu; anı yakalayan rakip oldu.'] : ['mu', 'Dengeli maç', 'İki takım da benzer pozisyonlar buldu; puanlar paylaşıldı.']);
  return out.slice(0, 4);
}

function result(params) {
  const f = sel.fixture(+params.id);
  if (!f) return empty('calendar', 'Maç bulunamadı', '', btn('Merkeze dön', { kind: 'sec', href: '#/merkez' }));
  if (!f.result) return prematch(params);
  const home = sel.club(f.home), away = sel.club(f.away); const s = f.events?.stats;
  const mine = f.home === meId() || f.away === meId();
  const us = mine ? usSide(f) : 0; const d = f.result[us] - f.result[1 - us];
  const ev = (f.events?.ev || []).slice().sort((a, b) => a.min - b.min);
  const goals = (side) => ev.filter((e) => e.t === 'goal' && e.side === side).map((e) => `${lastName(sel.player(e.by)?.name || '')} ${e.min}'`).join(', ');
  const rt = f.events?.ratings || {};
  const lu = f.events?.lineups;
  const rows = (ids) => (ids || []).map((id) => ({ p: sel.player(id), r: rt[id] })).filter((x) => x.p).sort((a, b) => (b.r || 0) - (a.r || 0));
  const pom = f.events?.pom ? sel.player(f.events.pom) : null;
  const shots = shotsOf(f);
  const week = mine ? sel.weekSummary() : null;
  return h('div', { class: 'rs' },
    pageHead({ title: mine ? (d > 0 ? 'Galibiyet' : d < 0 ? 'Yenilgi' : 'Beraberlik') : 'Maç raporu', sub: `${compName(f)}, ${roundName(f)}, ${fmt.long(f.date)}${f.att ? `, ${fmt.int(f.att)} seyirci` : ''}`,
      actions: mine && f.id === sel.lastMatch()?.id ? [btn('Basın toplantısı', { kind: 'ghost', icon: 'mic', href: `#/basin/${f.id}?k=post` }), btn('Soyunma odası', { kind: 'ghost', icon: 'door', onClick: () => openTeamTalk('ft', f.id) })] : null }),
    h('section', { class: ['rs-board', 'k-pn--stage', mine && (d > 0 ? 'is-w' : d < 0 ? 'is-l' : 'is-d')] },
      h('div', { class: 'rs-t' }, crest(home, 72), h('b', null, home.name), h('small', null, goals(0))),
      h('div', { class: 'rs-s num' }, h('span', null, f.result[0]), h('i', null, '–'), h('span', null, f.result[1])),
      h('div', { class: 'rs-t' }, crest(away, 72), h('b', null, away.name), h('small', null, goals(1)))),
    s ? h('div', { class: 'rs-grid' },
      h('div', { class: 'rs-main' },
        mine ? panel(d > 0 ? 'Neden kazandık?' : d < 0 ? 'Neden kaybettik?' : 'Maçın hikâyesi', {}, h('ul', { class: 'rs-why' }, reasons(f).map(([tone, ti, tx]) => h('li', { class: `is-${tone}` }, h('b', null, ti), h('p', null, tx))))) : null,
        panel('Gol beklentisi akışı', { sub: `${clubShort(home)} ${fmt.dec(s.xg[0])}, ${clubShort(away)} ${fmt.dec(s.xg[1])}` }, xgTimeline(shots, [clubShort(home), clubShort(away)])),
        panel('İstatistikler', {}, h('div', { class: 'rs-duels' },
          duel('Topa sahip olma', s.poss[0], s.poss[1], { fmt: (v) => `%${v}` }), duel('Şut', s.shots[0], s.shots[1]), duel('İsabetli şut', s.onT[0], s.onT[1]), duel('Gol beklentisi', s.xg[0], s.xg[1], { fmt: fmt.dec }),
          duel('Net pozisyon', s.bigCh[0], s.bigCh[1]), duel('Korner', s.corners[0], s.corners[1]), duel('Pas', s.passes[0], s.passes[1]), duel('Pas isabeti', s.passPct[0], s.passPct[1], { fmt: (v) => `%${v}` }), duel('Faul', s.fouls[0], s.fouls[1]))),
        panel('Olaylar', { flush: true }, ev.length ? h('ol', { class: 'rs-ev' }, ev.map((e) => h('li', { class: e.side ? 'is-a' : 'is-h' }, h('span', { class: 'num' }, `${e.min}'`), e.t === 'goal' ? icon('ball', { size: 14 }) : e.t === 'inj' ? icon('cross', { size: 14 }) : h('i', { class: e.t === 'red' ? 'ev-r' : 'ev-y' }), h('span', null, `${sel.player(e.by)?.name || ''}${e.t === 'goal' && e.as ? ` (asist ${lastName(sel.player(e.as)?.name || '')})` : ''}`))))
          : h('div', { class: 'k-pn__b' }, empty('whistle', 'Olay yok', 'Gol ya da kart çıkmadı.')))),
      h('aside', { class: 'rs-side' },
        pom ? h('section', { class: 'k-pn rs-pom' }, h('small', null, 'Maçın oyuncusu'), h('a', { href: `#/oyuncu/${pom.id}` }, face(pom.id, pom.club, 56), h('span', null, h('b', null, pom.name), h('small', null, pom.club?.name))), h('b', { class: 'rs-pom__r num' }, fmt.dec(rt[pom.id] || 0, 1))) : null,
        lu ? panel('Oyuncu puanları', { flush: true, sub: mine ? clubShort(sel.me().club) : clubShort(home) }, h('ul', { class: 'rs-rt' }, rows(mine ? (us === 0 ? lu.home : lu.away) : lu.home).map(({ p, r }) => h('li', null, posChip(p.pos[0]), h('a', { href: `#/oyuncu/${p.id}`, class: 'ell grow' }, p.name), h('b', { class: ['num', r >= 7.5 ? 'acc' : r < 6 ? 'neg' : ''] }, r ? fmt.dec(r, 1) : '–'))))) : null,
        week ? weekPanel(week) : null,
        mine ? btn('Merkeze dön', { kind: 'sec', icon: 'home', href: '#/merkez' }) : null)) : empty('chart', 'Ayrıntılı rapor yok', 'Bu maç hızlı simüle edildi; sadece skor kaydedildi.'));
}
/** Week summary panel (table move, board, morale, who is out, what's next). */
function weekPanel(w) {
  const moved = w.prevPos ? w.prevPos - w.pos : 0;
  const nf = w.next ? sel.fixture(w.next) : null;
  return panel('Haftanın özeti', {}, h('ul', { class: 'rs-week' },
    h('li', null, h('span', null, 'Lig sırası'), h('b', null, `${w.pos}.`, moved ? h('small', { class: moved > 0 ? 'acc' : 'neg' }, ` ${moved > 0 ? '▲' : '▼'}${Math.abs(moved)}`) : null)),
    h('li', null, h('span', null, 'Yönetim güveni'), h('b', null, w.conf)),
    h('li', null, h('span', null, 'Takım morali'), h('b', null, w.morale)),
    w.unavailable?.length ? h('li', null, h('span', null, 'Forma giyemeyecek'), h('b', null, w.unavailable.map((id) => lastName(sel.player(id)?.name || '')).join(', '))) : null,
    nf ? h('li', null, h('span', null, 'Sıradaki'), h('b', null, `${oppClub(nf).name}, ${fmt.dm(nf.date)}`)) : null));
}

// ------------------------------------------------------------------ press conference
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
  if (done && !st.applied) { st.applied = true; if (!st.game) act.pressDone(st.fx); ui.pressed[f.id] = true; }
  const answer = (ai) => {
    const a = q.a[ai];
    if (st.game) { const r = act.pressAnswer(st.i, ai); if (r && r.ok === false) { toast(r.msg || 'Cevap verilemedi', { tone: 'warn' }); return; } sumFx(r?.fx); }
    else sumFx(a.e);
    st.answers.push({ q: q.q, who: q.who, outlet: q.outlet, t: a.t }); st.i++; refresh();
  };
  const endAll = () => { if (st.game) act.pressSkip(); else st.fx.media = (st.fx.media || 0) - 1; st.i = total; refresh(); };
  return h('div', { class: 'pr' },
    pageHead({ title: 'Basın toplantısı', sub: `${phase === 'pre' ? 'Maç öncesi' : 'Maç sonrası'}: ${oppClub(f).name}` }),
    h('div', { class: 'pr-room' },
      h('ol', { class: 'pr-log' }, st.answers.map((a) => h('li', null, h('p', { class: 'pr-q' }, h('small', null, [a.who, a.outlet].filter(Boolean).join(', ')), a.q), h('p', { class: 'pr-a' }, a.t)))),
      done ? h('section', { class: 'k-pn pr-end' }, h('h2', { class: 't-h' }, total ? 'Toplantı bitti' : 'Bugün soru yok'),
        total ? h('ul', { class: 'pr-fx' }, Object.keys(fxWord).map((k) => h('li', null, h('span', null, fxWord[k]), h('b', { class: (st.fx[k] || 0) > 0 ? 'acc' : (st.fx[k] || 0) < 0 ? 'neg' : 'mu' }, (st.fx[k] || 0) > 0 ? 'Olumlu' : (st.fx[k] || 0) < 0 ? 'Olumsuz' : 'Etkisiz'))))
          : h('p', { class: 'mu' }, 'Gazeteciler bu hafta başka konularla meşgul.'),
        btn(f.result ? 'Maç raporuna dön' : 'Maç önüne dön', { kind: 'pri', href: f.result ? `#/mac/${f.id}/sonuc` : `#/mac/${f.id}` }))
        : h('section', { class: 'k-pn pr-ask' },
          h('p', { class: 'pr-n t-xs mu' }, `Soru ${st.i + 1}/${total}`),
          h('p', { class: 'pr-who' }, h('b', null, q.who || 'Muhabir'), q.outlet ? h('span', null, q.outlet) : null),
          h('blockquote', { class: 'pr-qq' }, q.q),
          h('div', { class: 'pr-opts' }, q.a.map((a, ai) => h('button', { type: 'button', class: 'pr-opt', onclick: () => answer(ai) }, h('span', null, a.t), a.tone ? h('small', null, a.tone) : null))),
          h('div', { class: 'pr-skip' }, st.game ? null : btn('Soruyu geç', { kind: 'ghost', size: 's', onClick: () => { st.fx.media = (st.fx.media || 0) - 1; st.i++; refresh(); } }),
            btn(st.game ? 'Yardımcım devam etsin' : 'Toplantıyı bitir', { kind: 'ghost', size: 's', onClick: endAll })))));
}

register({ id: 'prematch', path: 'mac/:id', section: 'comps', title: 'Maç önü', render: prematch,
  devam: (p) => { const f = sel.fixture(+p.id); if (!f || f.result || f.date !== sel.date()) return null; return { label: 'Maça çık', sub: `${clubShort(oppClub(f))}, ${f.home === meId() ? 'iç saha' : 'deplasman'}`, run: () => kickoff(f.id) }; } });
register({ id: 'watch', path: 'mac/:id/izle', section: 'comps', title: 'Maç', render: watch, noShell: true,
  devam: (p) => ({ label: 'Maç sonu', sub: 'Rapor', run: () => go(`#/mac/${p.id}/sonuc`) }) });
register({ id: 'result', path: 'mac/:id/sonuc', section: 'comps', title: 'Maç sonu', render: result });
register({ id: 'press', path: 'basin/:id', section: 'comps', title: 'Basın toplantısı', render: press });

// Maç içi taktik: the in-match tactics panel (bottom sheet on phones, side panel on desktop).
// Everything here changes the RUNNING match (engine setTactics / sub / shout), not the saved club tactic, so a
// change is felt from the next tick. Tabs: Değişiklik (drag or tap substitutions), Diziliş ve roller (IP/OOP
// formation, drag to swap, role picker), Talimatlar (key team instructions with mini diagrams, then the rest),
// Oyuncu (player instructions), Rakip (opposition instructions for the players on the pitch), Bağırış, Kayıtlı.
// The familiarity cost of the live shape is previewed with T4's familiarityPreview (same numbers as the tactics badge).
import { h, icon, btn, face, ovr, posChip, seg, select, meter10, toggle } from '../ds/ui.js';
import { sheet, toast } from '../ds/overlay.js';
import { starsEl } from '../ds/stars.js';
import { sel } from '../port.js';
import { TACTIC_META, PI_META, OI_META, SHOUTS, piFor, normTactics } from '../../match/tactics.js';
import * as R2 from '../../match/roles2.js';
import { diagram } from './tac-diagrams.js';
import { famWord } from './familiarity.js';
import { useSource, v2, defsOf, ipui, formationPills, phaseToggle, ipPitch, fitKey, rolePicker, setPhase, GROUP_NAME } from './ipoop.js';

const TABS = [['subs', 'Değişiklik'], ['shape', 'Diziliş ve roller'], ['team', 'Talimatlar'], ['pi', 'Oyuncu'], ['opp', 'Rakip'], ['shout', 'Bağırış'], ['saved', 'Kayıtlı']];
/** The instructions a manager reaches for during a match, in this order. */
const KEY_TI = ['press', 'engage', 'line', 'width', 'tempo', 'direct', 'waste'];
const SHOUT_TXT = {
  encourage: 'Moral verir; kötü giden maçta takımı toparlar.', demand: 'Daha çok koşar ve risk alırlar; faul de artar.', calm: 'Soğukkanlılık artar; tempo, risk ve faul düşer.',
  focus: 'Konsantrasyon artar, basit hatalar azalır.', press: 'Birkaç dakika yoğun pres; kondisyonu hızlı düşürür.', tighten: 'Takım geri çekilip kapanır, risk azalır.',
  attack: 'Takım öne çıkar, daha çok risk alır.', waste: 'Oyunu yavaşlatır, zaman geçirir.',
};
const SUB_FAIL = { 'no-subs': 'Değişiklik hakkın kalmadı.', 'no-windows': 'Değişiklik arası hakkın kalmadı (devre arası hariç).', 'out-not-found': 'Bu oyuncu artık sahada değil.', 'in-not-found': 'Bu yedek artık oyuna giremez.', window: 'Değişiklik oyun durduğunda yapılacak.' };
/** Pitch position (%) of a slot def, attack upward (same geometry as the tactics screen). */
const P = (d) => ({ x: 50 + d.l * 40, y: d.d === -1 ? 89 : 71.5 - d.d * 55.5 });
/** Neutral value of an instruction: 0 / off / 'mixed' when the list has it, else the one without a trade-off. */
const neutral = (m) => (m.values.find((x) => x.v === 0 || x.v === false || x.v === 'mixed' || x.v === 'normal') || m.values.find((x) => !x.benefit && !x.cost && !x.plus && !x.minus) || m.values[0]).v;
const plain = (p) => ({ pos: p.pos, at: Object.fromEntries(Object.entries(p.at || {}).map(([k, v]) => [k, Array.isArray(v) ? (v[0] + v[1]) / 2 : v])) });
const last = (n) => String(n || '').split(' ').slice(-1)[0];
const ui = { tab: 'subs', pick: null, slot: null, piSlot: null, open: /** @type {Record<string, boolean>} */ ({}) };
/** Controls that can hold focus; their order is stable between two draws of the same tab, so the index finds the twin. */
const FOCUSABLE = 'button,select,input,summary,[tabindex]:not([tabindex="-1"])';
/**
 * A collapsible block whose open state survives the panel's re-draws (every change re-renders the body: without this
 * the block folded up after each tap and the sheet jumped back to the top).
 * @param {string} key @param {boolean} dflt @param {string} cls @param {any} summary @param {...any} kids
 */
const keepOpen = (key, dflt, cls, summary, ...kids) => h('details', { class: cls, 'data-keep': key, open: (ui.open[key] ?? dflt) ? '' : null,
  ontoggle: (e) => { ui.open[key] = /** @type {HTMLDetailsElement} */ (e.currentTarget).open; } }, summary, ...kids);
const t0 = new WeakMap(); // tactic at the first opening, per match ("Maç başındaki taktik")

/**
 * @param {any} ctl mountMatch controller ({match, director, setPaused, state})
 * @param {{userSide?:number, tab?:string, onChange?:()=>void}} [o]
 */
export function openLiveTactics(ctl, o = {}) {
  const us = o.userSide ?? 0; const M = ctl.match; const E = M.raw && M.raw.match;
  if (!E) { toast('Maç taktik değişikliğine hazır değil.'); return null; }
  const T = () => E.teams[us]; const O = () => E.teams[1 - us];
  if (!t0.has(ctl)) t0.set(ctl, JSON.parse(JSON.stringify(T().tac)));
  if (o.tab) ui.tab = o.tab;
  const wasPaused = !!ctl.state?.paused; ctl.setPaused?.(true);
  const phone = matchMedia('(max-width: 760px), (max-height: 520px)').matches;
  const ended = () => !!ctl.state?.ended || E.phase === 'end';

  /** Live tactic with the slot pids of the players on the pitch now (subs and red cards included). */
  const liveTac = () => {
    const n = JSON.parse(JSON.stringify(T().tac));
    n.slots.forEach((u) => { u.pid = null; });
    for (const p of T().xi) if (!p.off && !p.red && p.si >= 0 && n.slots[p.si]) n.slots[p.si].pid = p.id;
    return n;
  };
  const onPitch = () => T().xi.filter((p) => !p.off && !p.red);
  const bench = () => T().bench.filter((p) => !p.used);
  const fam0 = sel.familiarity?.()?.overall ?? null;
  const famNow = () => { try { const t = liveTac(); const r = sel.familiarityPreview?.({ ...t, slots: t.slots }); return r ? Math.round(r.after) : fam0; } catch { return fam0; } };
  const changed = () => { o.onChange?.(); };
  const apply = (patch, msg) => {
    if (ended()) return;
    const before = famNow();
    M.setTactics(us, patch); changed();
    const after = famNow();
    if (msg || (before != null && after != null && after !== before)) toast([msg, before != null && after != null && after !== before ? `Uyum %${before} → %${after}` : null].filter(Boolean).join(' · '));
    draw();
  };
  /** Swap two players' positions on the pitch (engine API when present, else the engine's own slot assignment). */
  const swap = (a, b) => {
    if (a === b || ended()) return;
    ctl.director?.syncLive?.();
    const pa = T().xi.find((p) => p.id === a && !p.off), pb = T().xi.find((p) => p.id === b && !p.off); if (!pa || !pb) return;
    if (typeof E.swapSlots === 'function') E.swapSlots(us, a, b);
    else { const si = pa.si, sd = pa.sd; E.assignSlot(pa, pb.si, pb.sd); E.assignSlot(pb, si, sd); E.refreshEff?.(pa); E.refreshEff?.(pb); }
    changed(); toast(`${last(pa.name)} ve ${last(pb.name)} yer değiştirdi`); draw();
  };
  const doSub = (outId, inId) => {
    if (ended()) return;
    ctl.director?.syncLive?.();
    const out = T().xi.find((p) => p.id === outId), inn = T().bench.find((p) => p.id === inId);
    const r = M.sub(us, outId, inId);
    if (r && r.ok === false) { toast(SUB_FAIL[r.reason] || 'Değişiklik yapılamadı.'); return; }
    ui.pick = null; changed(); toast(`${last(inn?.name)} girdi, ${last(out?.name)} çıktı`); draw();
  };
  /** Source for the shared IP/OOP pitch and role picker while this panel is open. */
  const SRC = {
    tactics: liveTac,
    set: (p) => apply(p),
    setFormation: (f) => apply({ formation: f }),
    setSlot: (slot, pid) => {
      const i = liveTac().slots.findIndex((u) => u.slot === slot); const cur = onPitch().find((p) => p.si === i);
      if (onPitch().some((p) => p.id === pid)) { if (cur) swap(cur.id, pid); } else if (cur && bench().some((p) => p.id === pid)) doSub(cur.id, pid);
    },
    refresh: () => draw(),
    squad: () => [...onPitch(), ...bench()].map((p) => sel.player(p.id)).filter(Boolean),
  };
  useSource(SRC);
  document.body.classList.add('lt-open'); // toasts move to the top so they never cover the bench

  const host = h('div', { class: 'lt' });
  const sh = sheet({ title: 'Maç içi taktik', side: !phone, size: 'l', cls: ['lt-sheet', phone && 'lt-sheet--b'].filter(Boolean).join(' '), label: 'Maç içi taktik',
    actions: btn('Maça dön', { kind: 'pri', size: 's', onClick: () => sh.close() }),
    onClose: () => { document.body.classList.remove('lt-open'); useSource(null); ui.pick = null; ui.slot = null; if (!wasPaused) ctl.setPaused?.(false); changed(); } }, host);

  let drawnTab = null;
  function draw() {
    // Keep the reader where they were: the sheet body's scroll and the focused control (a re-draw replaces every node,
    // so a tapped option would lose focus and the browser would let the sheet fall back to the top).
    const sc = sh?.body; const top0 = sc ? sc.scrollTop : 0;
    const ae = /** @type {HTMLElement|null} */ (document.activeElement);
    const foc = ae && host.contains(ae) ? [...host.querySelectorAll(FOCUSABLE)].indexOf(ae) : -1;
    const sameTab = drawnTab === ui.tab; drawnTab = ui.tab;
    const fNow = famNow();
    const tac = T().tac;
    const top = h('div', { class: 'lt-top' },
      h('div', { class: 'lt-ment' }, h('small', null, 'Mentalite'),
        seg(TACTIC_META.find((m) => m.id === 'mentality').values.map((x) => ({ v: x.v, l: x.l })), tac.mentality, (v) => apply({ mentality: v }), { label: 'Mentalite', size: 'wide' })),
      h('div', { class: 'lt-fam', 'data-tip': 'Takımın bu düzene alışkınlığı. Yeni diziliş ve rollerde düşer.' },
        h('small', null, 'Taktik uyumu'),
        h('b', { class: 'num' }, fNow != null ? `%${fNow}` : '–'),
        fam0 != null && fNow != null && fNow !== fam0 ? h('span', { class: ['lt-fam__d', fNow < fam0 ? 'is-neg' : 'is-pos'] }, `${fNow < fam0 ? '−' : '+'}${Math.abs(fNow - fam0)} maç başına göre`) : h('span', { class: 'lt-fam__d' }, fNow != null ? famWord(fNow) : '')),
      h('div', { class: 'lt-subsn' }, h('small', null, 'Değişiklik'), h('b', { class: 'num' }, `${T().subsLeft}`), h('span', null, 'hak kaldı')));
    const tabs = h('div', { class: 'lt-tabs', role: 'tablist', 'aria-label': 'Bölümler' },
      TABS.map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(ui.tab === k), class: ui.tab === k ? 'is-on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    const body = ui.tab === 'subs' ? subsTab() : ui.tab === 'shape' ? shapeTab() : ui.tab === 'team' ? teamTab() : ui.tab === 'pi' ? piTab() : ui.tab === 'opp' ? oppTab() : ui.tab === 'shout' ? shoutTab() : savedTab();
    host.replaceChildren(...[top, tabs, ended() ? h('p', { class: 'lt-ended' }, 'Maç bitti; değişiklik yapılamaz.') : null, h('div', { class: ['lt-body', ended() && 'is-off'], role: 'tabpanel' }, body)].filter(Boolean));
    // Only the tab strip scrolls sideways to show the current tab; scrollIntoView also scrolled the sheet back up.
    const strip = /** @type {HTMLElement|null} */ (host.querySelector('.lt-tabs')); const on = /** @type {HTMLElement|null} */ (strip?.querySelector('.is-on'));
    if (strip && on && strip.scrollWidth > strip.clientWidth) { const a = on.getBoundingClientRect(), b = strip.getBoundingClientRect(); strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2; }
    if (sc) {
      if (sameTab) sc.scrollTop = top0;
      else if (strip) { const lim = Math.max(0, strip.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop); sc.scrollTop = Math.min(top0, lim); } // new tab: start under the tabs
    }
    if (sameTab && foc >= 0) /** @type {HTMLElement|undefined} */ ([...host.querySelectorAll(FOCUSABLE)][foc])?.focus?.({ preventScroll: true });
  }

  // ------------------------------------------------------------ Değişiklik
  function subsTab() {
    const n = liveTac(); const D = defsOf(n); const xi = onPitch(); const bn = bench();
    const pick = ui.pick; // {kind:'xi'|'bench', id}
    const xiSlot = (p) => ({ oop: D.oop[p.si], ip: D.ipOf[p.si], u: n.slots[p.si] });
    const fitFor = (pid, p) => { const q = sel.player(pid); if (!q || !p) return null; const s = xiSlot(p); if (!s.oop) return null; return R2.ratingStars(R2.slotRating(plain(q), s.oop, s.ip, s.u)); };
    const pickedXi = pick && pick.kind === 'xi' ? xi.find((p) => p.id === pick.id) : null;
    const pickedBn = pick && pick.kind === 'bench' ? pick.id : null;
    const tapXi = (p) => {
      if (pickedBn != null) { doSub(p.id, pickedBn); return; }
      if (pickedXi && pickedXi.id !== p.id) { ui.pick = null; swap(pickedXi.id, p.id); return; }
      ui.pick = pickedXi ? null : { kind: 'xi', id: p.id }; draw();
    };
    const tapBn = (id) => { if (pickedXi) { doSub(pickedXi.id, id); return; } ui.pick = pickedBn === id ? null : { kind: 'bench', id }; draw(); };
    const rat = (id) => { const r = M.ratings?.()[id]; return r != null ? r : 6; };
    const condTone = (c) => (c < 55 ? 'neg' : c < 70 ? 'warn' : '');

    const pitch = h('div', { class: ['lt-pitch', 'on-pitch', pick && 'is-picking'] }, lpitch());
    for (const p of xi) {
      const s = xiSlot(p); if (!s.oop) continue; const at = P(s.oop); const q = sel.player(p.id); const c = Math.round(p.cond ?? 100);
      const fit = pickedBn != null ? fitFor(pickedBn, p) : null;
      const el = h('button', { type: 'button', class: ['lt-d', pickedXi?.id === p.id && 'is-sel', p.yel && 'is-yel', c < 60 && 'is-tired'], 'data-drop': `xi:${p.id}`,
        style: { left: `${at.x}%`, top: `${at.y}%` }, 'aria-label': `${p.name}, ${GROUP_NAME[s.oop.g]}, kondisyon %${c}${pickedBn != null ? ', girecek oyuncuyla değiştir' : ''}`, onclick: () => tapXi(p) },
        h('span', { class: 'lt-d__f' }, q ? face(q, q.club, 40) : null, h('i', { class: 'lt-d__no num' }, p.num ?? ''), h('i', { class: ['lt-d__c', condTone(c)], style: { '--c': `${c}%` } })),
        h('span', { class: 'lt-d__n' }, last(p.name)),
        fit != null ? h('span', { class: 'lt-d__fit' }, starMini(fit)) : h('span', { class: 'lt-d__r num' }, rat(p.id).toFixed(1)));
      dragFrom(el, { kind: 'xi', id: p.id }, onDragDrop);
      pitch.appendChild(el);
    }
    const benchEl = h('ul', { class: 'lt-bench', 'aria-label': 'Yedekler' }, bn.length ? bn.map((p) => {
      const q = sel.player(p.id); const c = Math.round(p.cond ?? (q?.cond ?? 100)); const fit = pickedXi ? fitFor(p.id, pickedXi) : null;
      const li = h('li', { class: ['lt-b', pickedBn === p.id && 'is-sel'], 'data-drop': `bench:${p.id}` },
        h('button', { type: 'button', class: 'lt-b__btn', onclick: () => tapBn(p.id), 'aria-label': `${p.name}${pickedXi ? `, ${last(pickedXi.name)} yerine` : ''}` },
          q ? face(q, q.club, 44) : null,
          h('span', { class: 'lt-b__t' }, h('b', { class: 'ell' }, p.name), h('span', { class: 'lt-b__m' }, q ? posChip(q.pos[0], { dim: true }) : null, q ? starsEl(q, { size: 's' }) : null)),
          q ? ovr(q, { size: 's' }) : null,
          h('span', { class: 'lt-b__c' }, h('small', null, 'Kondisyon'), meter10(c, { tone: condTone(c), label: 'Kondisyon' }), h('b', { class: 'num' }, `%${c}`)),
          pickedXi ? h('span', { class: 'lt-b__fit' }, h('small', null, `${GROUP_NAME[xiSlot(pickedXi).oop?.g] || 'Mevki'} uyumu`), starMini(fit ?? 0)) : null));
      dragFrom(li, { kind: 'bench', id: p.id }, onDragDrop);
      return li;
    }) : h('li', { class: 'lt-empty' }, 'Oyuna girebilecek yedek kalmadı.'));
    const xiList = h('ul', { class: 'lt-xi', 'aria-label': 'Sahadakiler' }, xi.slice().sort((a, b) => (D.oop[a.si]?.d ?? 0) - (D.oop[b.si]?.d ?? 0)).map((p) => {
      const q = sel.player(p.id); const c = Math.round(p.cond ?? 100); const s = xiSlot(p);
      const li = h('li', { class: ['lt-x', pickedXi?.id === p.id && 'is-sel'], 'data-drop': `xi:${p.id}` },
        h('button', { type: 'button', onclick: () => tapXi(p) }, q ? face(q, q.club, 30) : null, h('span', { class: 'grow ell' }, h('b', null, p.name), h('small', null, GROUP_NAME[s.oop?.g] || '')),
          h('span', { class: ['lt-x__c', condTone(c)] }, h('i', { style: { width: `${c}%` } })), h('b', { class: 'num lt-x__r' }, rat(p.id).toFixed(1))));
      dragFrom(li, { kind: 'xi', id: p.id }, onDragDrop);
      return li;
    }));
    const hint = pickedXi ? `${last(pickedXi.name)} seçildi: yerine girecek yedeğe dokun ya da yer değiştirmek için sahadan bir oyuncuya dokun.`
      : pickedBn != null ? `${last(T().bench.find((p) => p.id === pickedBn)?.name)} seçildi: çıkacak oyuncuya dokun ya da sürükleyip üstüne bırak.`
        : 'Yedeği sürükleyip sahadaki oyuncunun üstüne bırak ya da yedeğe, sonra çıkacak oyuncuya dokun. Sahadaki iki oyuncuyu sürüklersen yer değiştirirler.';
    return h('div', { class: 'lt-subs' },
      h('div', { class: 'lt-subs__p' }, pitch),
      h('div', { class: 'lt-subs__s' }, h('h3', { class: 'lt-h' }, 'Yedekler', h('small', null, `${bn.length} oyuncu`)), benchEl, h('p', { class: 'lt-hint' }, icon('info', { size: 14 }), hint),
        keepOpen('xi', !phone, 'lt-xi-d', h('summary', null, 'Sahadakiler', h('small', null, 'kondisyon ve puan')), xiList)));
  }
  function onDragDrop(src, target) {
    const [kind, idS] = target.split(':'); const id = isNaN(+idS) ? idS : +idS;
    if (src.kind === 'bench' && kind === 'xi') doSub(id, src.id);
    else if (src.kind === 'xi' && kind === 'bench') doSub(src.id, id);
    else if (src.kind === 'xi' && kind === 'xi') swap(src.id, id);
  }

  // ------------------------------------------------------------ Diziliş ve roller
  function shapeTab() {
    const n = v2();
    if (ui.slot && !n.slots.some((u) => u.slot === ui.slot)) ui.slot = null;
    const pick = (slot) => { ui.slot = ui.slot === slot ? null : slot; draw(); };
    const drop = (slot, d) => { const a = n.slots.find((u) => u.slot === d.from)?.pid, b = n.slots.find((u) => u.slot === slot)?.pid; if (a && b) swap(a, b); };
    const board = ipPitch(n, { slot: ui.slot, onPick: pick, onDrop: drop });
    board.querySelectorAll('.ipp-d').forEach((el) => { const i = +(/** @type {HTMLElement} */ (el).dataset.i || 0); const pid = n.slots[i]?.pid; if (pid) { el.setAttribute('data-drop', `xi:${pid}`); dragFrom(/** @type {HTMLElement} */ (el), { kind: 'xi', id: pid }, onDragDrop, { touchOnly: true }); } });
    const preview = sel.familiarityPreview ? famNow() : null;
    return h('div', { class: ['lt-shape', ui.slot && 'has-pick'] },
      h('div', { class: 'lt-shape__l' },
        h('div', { class: 'lt-tools' }, formationPills(n)),
        phaseToggle((v) => { setPhase(v); setTimeout(draw, 700); }),
        board,
        h('div', { class: 'fmt-key' }, fitKey(board)),
        h('p', { class: 'lt-hint' }, icon('info', { size: 14 }), 'Oyuncuya dokun: iki rolünü de seç. İki oyuncuyu sürükleyip bırakırsan yerleri değişir. Yeni diziliş ve roller uyumu düşürür', preview != null ? ` (şu an %${preview}).` : '.')),
      ui.slot ? h('div', { class: 'lt-shape__r' }, rolePicker(n, ui.slot, { onClose: () => { ui.slot = null; draw(); } })) : null);
  }

  // ------------------------------------------------------------ Talimatlar
  function teamTab() {
    const tac = T().tac;
    const keyM = KEY_TI.map((id) => TACTIC_META.find((m) => m.id === id)).filter(Boolean);
    const rest = TACTIC_META.filter((m) => m.id !== 'mentality' && !KEY_TI.includes(m.id));
    const GROUP = { poss: 'Top bizdeyken', trans: 'Geçişler', def: 'Top rakipteyken' };
    return h('div', { class: 'lt-team' },
      h('div', { class: 'lt-tis' }, keyM.map((m) => tiRow(m, tac[m.id], true))),
      keepOpen('more', false, 'lt-more', h('summary', null, 'Diğer talimatlar', h('small', null, `${rest.length} ayar`)),
        Object.entries(GROUP).map(([g, l]) => h('section', null, h('h3', { class: 'lt-h' }, l), h('div', { class: 'lt-tis' }, rest.filter((m) => m.group === g).map((m) => tiRow(m, tac[m.id], false)))))));
  }
  function tiRow(m, cur, withDiagram) {
    const val = m.values.find((x) => x.v === cur) || m.values[0];
    const isBool = m.values.length === 2 && typeof m.values[0].v === 'boolean';
    const ctlEl = isBool ? toggle(m.label, !!cur, (v) => apply({ [m.id]: v })) : m.values.length > 4 ? select(m.values.map((x) => ({ v: String(x.v), l: x.l })), String(cur), (v) => apply({ [m.id]: m.values.find((x) => String(x.v) === v)?.v }), { label: m.label })
      : seg(m.values.map((x) => ({ v: x.v, l: x.l })), cur, (v) => apply({ [m.id]: v }), { label: m.label, size: 'wide' });
    const fx = val && (val.benefit || val.cost) ? h('p', { class: 'lt-fx' }, val.benefit ? h('span', { class: 'is-p' }, `+ ${val.benefit}`) : null, val.cost ? h('span', { class: 'is-m' }, `− ${val.cost}`) : null) : null;
    return h('div', { class: ['lt-ti', withDiagram && 'has-dg'] },
      h('div', { class: 'lt-ti__m' }, isBool ? null : h('h4', null, m.label), ctlEl, fx),
      withDiagram ? diagram(m.id, cur ?? val?.v) : null);
  }

  // ------------------------------------------------------------ Oyuncu talimatları
  function piTab() {
    const n = liveTac(); const D = defsOf(n); const xi = onPitch();
    if (ui.piSlot == null || !xi.some((p) => p.si === ui.piSlot)) ui.piSlot = xi.find((p) => !p.isGK)?.si ?? xi[0]?.si ?? 0;
    const i = ui.piSlot; const u = n.slots[i]; const d = D.oop[i]; const p = xi.find((x) => x.si === i); const q = p ? sel.player(p.id) : null;
    const list = d ? piFor(d.g, u.role) : [];
    const set = (k, v) => apply({ slots: n.slots.map((x, j) => (j === i ? { ...x, pi: { ...(x.pi || {}), [k]: v } } : x)) }, `${last(p?.name)}: talimat değişti`);
    const curOf = (m) => u.pi?.[m.id] ?? neutral(m);
    return h('div', { class: 'lt-pi' },
      h('div', { class: 'lt-chips', role: 'listbox', 'aria-label': 'Oyuncu seç' }, xi.slice().sort((a, b) => (D.oop[a.si]?.d ?? 0) - (D.oop[b.si]?.d ?? 0)).map((x) => {
        const qq = sel.player(x.id); const nPi = Object.values(n.slots[x.si]?.pi || {}).filter(Boolean).length;
        return h('button', { type: 'button', role: 'option', 'aria-selected': String(x.si === i), class: x.si === i ? 'is-on' : '', onclick: () => { ui.piSlot = x.si; draw(); } }, qq ? face(qq, qq.club, 26) : null, h('span', null, last(x.name)), nPi ? h('i', { class: 'num' }, nPi) : null);
      })),
      h('div', { class: 'lt-pi__h' }, q ? face(q, q.club, 40) : null, h('div', { class: 'grow' }, h('b', null, p?.name || 'Boş'), h('small', null, [R2.IP_ROLES[u.ip]?.name, R2.OOP_ROLES[u.oop]?.name].filter(Boolean).join(' / '))), q ? ovr(q, { size: 's' }) : null),
      list.length ? h('div', { class: 'lt-tis' }, list.map((m) => h('div', { class: 'lt-ti' }, h('div', { class: 'lt-ti__m' }, h('h4', null, m.label, R2.piLocked && R2.piLocked(u, m.id) ? h('small', null, ' (rol gereği sabit)') : null),
        m.values.length > 4 ? select(m.values.map((x) => ({ v: String(x.v), l: x.l })), String(curOf(m)), (v) => set(m.id, m.values.find((x) => String(x.v) === v)?.v ?? v), { label: m.label })
          : seg(m.values.map((x) => ({ v: x.v, l: x.l })), curOf(m), (v) => set(m.id, v), { label: m.label, size: 'wide' }))))) : h('p', { class: 'lt-hint' }, 'Bu rol için ek talimat yok.'));
  }

  // ------------------------------------------------------------ Rakip
  function oppTab() {
    const tac = T().tac; const opp = tac.opp || {}; const list = O().xi.filter((p) => !p.off && !p.red && !p.isGK);
    const set = (slot, k, v) => { const cur = { ...(opp[slot] || {}) }; if (v === 0 || v === '' || v == null) delete cur[k]; else cur[k] = v; const next = { ...opp }; if (Object.keys(cur).length) next[slot] = cur; else delete next[slot]; apply({ opp: next }, 'Rakip talimatı güncellendi'); };
    return h('div', { class: 'lt-opp' },
      h('p', { class: 'lt-hint' }, icon('info', { size: 14 }), 'Talimat, rakibin o mevkide oynayan oyuncusuna uygulanır. Değişiklik yaparlarsa yeni gelen oyuncu da aynı talimatı alır.'),
      h('ul', { class: 'lt-oppl' }, list.map((p) => {
        const slot = p.sd?.slot; const q = sel.player(p.id); const cur = opp[slot] || opp[p.sd?.g] || {};
        return h('li', { class: Object.keys(cur).length ? 'is-set' : '' },
          h('div', { class: 'lt-oppl__p' }, q ? face(q, q.club, 34) : null, h('span', { class: 'ell' }, h('b', null, p.name), h('small', null, GROUP_NAME[p.sd?.g] || '')), q ? ovr(q, { size: 's' }) : null),
          h('div', { class: 'lt-oppl__c' }, OI_META.map((m) => h('label', null, h('small', null, m.label),
            select(m.values.map((x) => ({ v: String(x.v), l: x.l })), String(cur[m.id] ?? neutral(m)), (v) => set(slot, m.id, isNaN(+v) ? v : +v), { label: `${p.name}: ${m.label}` })))));
      })));
  }

  // ------------------------------------------------------------ Bağırış
  function shoutTab() {
    const cur = T().shout; const left = cur ? Math.max(0, Math.round((T().shoutUntil - E.clock) / 60)) : 0;
    return h('div', { class: 'lt-shouts' },
      cur ? h('p', { class: 'lt-hint' }, icon('mic', { size: 14 }), `Şu an: ${SHOUTS[cur]?.name}${left ? `, yaklaşık ${left} dk daha etkili` : ''}.`) : h('p', { class: 'lt-hint' }, 'Bağırış birkaç dakika etkilidir; sonra takım normale döner.'),
      h('ul', null, Object.entries(SHOUTS).map(([k, S]) => h('li', null, h('button', { type: 'button', class: cur === k ? 'is-on' : '', 'aria-pressed': String(cur === k), onclick: () => { if (ended()) return; M.shout(us, k); changed(); toast(`${S.name}!`); draw(); } },
        h('b', null, S.name), h('small', null, SHOUT_TXT[k] || ''))))));
  }

  // ------------------------------------------------------------ Kayıtlı taktikler
  function savedTab() {
    const list = (sel.savedTactics?.() || []).filter(Boolean);
    const load = (body, name) => {
      if (!body) { toast('Bu taktik okunamadı.'); return; }
      const cur = liveTac();
      if (body.formation && body.formation !== cur.formation) M.setTactics(us, { formation: body.formation });
      const now = liveTac();
      const slots = now.slots.map((u, i) => { const b = (body.slots || [])[i]; return b && b.slot === u.slot ? { ...u, role: b.role, duty: b.duty, ip: b.ip, oop: b.oop, ipSlot: b.ipSlot, pi: b.pi || {}, mig: b.mig } : u; });
      const team = Object.fromEntries(TACTIC_META.map((m) => [m.id, body[m.id]]).filter(([, v]) => v !== undefined));
      apply({ ...team, ipFormation: body.ipFormation ?? null, ipMap: body.ipMap, slots }, `${name} yüklendi`);
    };
    const start = t0.get(ctl);
    return h('div', { class: 'lt-saved' },
      h('ul', null,
        h('li', null, h('div', { class: 'grow' }, h('b', null, 'Maç başındaki taktik'), h('small', null, `${start.formation}, ${TACTIC_META[0].values.find((x) => x.v === start.mentality)?.l || ''}`)), btn('Geri dön', { kind: 'sec', size: 's', onClick: () => load(start, 'Maç başındaki taktik') })),
        list.map((x) => h('li', null, h('div', { class: 'grow' }, h('b', null, x.name), h('small', null, `${x.formation}${x.fam ? `, uyum %${x.fam.overall} (${x.fam.word.toLocaleLowerCase('tr')})` : ''}`)),
          btn('Yükle', { kind: 'sec', size: 's', onClick: () => load(sel.savedTacticBody?.(x.slot), x.name) })))),
      list.length ? null : h('p', { class: 'lt-hint' }, 'Kayıtlı taktiğin yok. Taktik ekranındaki "Kayıtlı" sekmesinden üç taktiğe kadar saklayabilirsin.'));
  }

  draw();
  return sh;
}

/** Plain pitch markings for the substitutions board (attack upward). */
function lpitch() {
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 68 105'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'lt-pitch__svg'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<rect x="1" y="1" width="66" height="103" rx="0.5"/><line x1="1" y1="52.5" x2="67" y2="52.5"/><circle cx="34" cy="52.5" r="9.15"/><rect x="13.85" y="1" width="40.3" height="16.5"/><rect x="13.85" y="87.5" width="40.3" height="16.5"/><rect x="24.85" y="1" width="18.3" height="5.5"/><rect x="24.85" y="98.5" width="18.3" height="5.5"/>';
  return svg;
}
const starMini = (v) => h('span', { class: 'lt-st', role: 'img', 'aria-label': `Uyum ${String(v).replace('.', ',')}/5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: v >= i ? 'on' : v >= i - 0.5 ? 'half' : '' })));

/**
 * Pointer drag (mouse, pen and touch) from a source element onto any [data-drop] target. A short tap stays a click.
 * Touch keeps vertical scrolling of lists until the finger moves sideways or up past the threshold on a pitch item.
 * @param {HTMLElement} el @param {any} payload @param {(src:any, target:string)=>void} onDrop @param {{touchOnly?:boolean}} [o]
 */
function dragFrom(el, payload, onDrop, o = {}) {
  el.classList.add('lt-drag');
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (o.touchOnly && e.pointerType === 'mouse')) return;
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId; let ghost = null, over = null;
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 10) return;
        ghost = el.cloneNode(true); ghost.classList.add('lt-ghost'); ghost.removeAttribute('data-drop'); const r = el.getBoundingClientRect(); ghost.style.width = `${Math.min(r.width, 280)}px`;
        document.body.appendChild(ghost); el.classList.add('is-dragging'); document.body.classList.add('lt-dragging');
        try { el.setPointerCapture(id); } catch { /* old browsers */ }
      }
      ev.preventDefault();
      ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -60%)`;
      const t = /** @type {HTMLElement|null} */ (document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-drop]'));
      const ok = t && t !== el && !el.contains(t) ? t : null;
      if (ok !== over) { over?.classList.remove('is-over'); over = ok; over?.classList.add('is-over'); }
    };
    const end = (ev) => {
      if (ev.pointerId !== id) return;
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!ghost) return;
      ghost.remove(); el.classList.remove('is-dragging'); document.body.classList.remove('lt-dragging'); over?.classList.remove('is-over');
      el.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true }); // the drag is not a tap
      if (over && ev.type === 'pointerup') onDrop(payload, over.dataset.drop);
    };
    addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
}

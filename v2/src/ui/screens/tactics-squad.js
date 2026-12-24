// Taktik > Takım yapısı, right-hand list (on phones under the pitch): the matchday squad as in the classic manager
// games. İlk 11 in formation order, then the substitutes (max 9), then everyone left out. Every row has the player's
// face, a link to his profile and a menu (İlk 11'e al / Yedeğe al / Kadro dışı bırak). Tap one row and then another
// row or a pitch slot to swap them; rows also drag onto rows, sections and the pitch. Every change goes through
// tactics-lineup.js and one act.setTactics({ slots, bench }), which is what the match engine reads.
import { h, icon, btn, face, ovr } from '../ds/ui.js';
import { toast, sheet } from '../ds/overlay.js';
import { starsEl } from '../ds/stars.js';
import { POS } from '../ds/football.js';
import { tl } from '../../i18n/i18n.js';
import { sel, act } from '../port.js';
import { refresh } from '../router.js';
import * as R2 from '../../match/roles2.js';
import { moraleWord } from './squad.js';
import { BENCH_MAX, lineupOp, lineupPatch, where } from './tactics-lineup.js';

/** Screen state: the player picked for a swap (pid) — kept across re-renders. */
export const sqUi = { sel: /** @type {any} */ (null) };

const PLACE = { xi: 'ilk 11\'de', bench: 'yedekte', out: 'kadro dışında' };
const posAbbr = (p) => p.pos.map((x) => POS[x]?.[0] || x).join(', ');
const unavailable = (p) => (p.inj ? 'sakat' : p.ban ? 'cezalı' : '');

/**
 * Run one lineup move and write it to the club tactic. Toasts what happened (and a warning for an injured or banned
 * player going into the XI); a refused move (full bench) only warns.
 * @param {Parameters<typeof lineupOp>[1]} op @returns {boolean}
 */
export function applyOp(op) {
  const r = lineupOp(sel.tactics(), op);
  if (!r.ok) { if (r.code !== 'same') toast(r.msg, { tone: 'warn' }); sqUi.sel = null; refresh(); return false; }
  act.setTactics(lineupPatch(r));
  sqUi.sel = null;
  const seen = new Set(); const parts = [];
  for (const m of r.moved) { if (seen.has(m.pid)) continue; seen.add(m.pid); const p = sel.player(m.pid); if (p) parts.push(`${p.name} ${PLACE[m.to]}`); }
  const bad = r.moved.filter((m) => m.to === 'xi').map((m) => sel.player(m.pid)).find((p) => p && (p.inj || p.ban));
  if (bad) toast(`${parts.join(', ')}. Dikkat: ${bad.name} ${unavailable(bad)}, maçta oynayamaz.`, { tone: 'warn' });
  else toast(parts.join(', ').replace(/^./, (c) => c.toLocaleUpperCase('tr')));
  refresh();
  return true;
}

/** Tap a row: pick it, tap it again to let go, tap another row to swap the two. */
function choose(pid) {
  if (sqUi.sel == null) { sqUi.sel = pid; refresh(); return; }
  if (sqUi.sel === pid) { sqUi.sel = null; refresh(); return; }
  applyOp({ kind: 'swap', a: sqUi.sel, b: pid });
}
const readDrag = (e) => { try { return JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return null; } };
const overOn = (e) => { e.preventDefault(); e.currentTarget.classList.add('is-over'); };
const overOff = (e) => e.currentTarget.classList.remove('is-over');

/**
 * @typedef {{ n:any, D:any, probs:Map<string,any>, pick:(slot:string)=>void, slotAbbr:(sd:any)=>string, slotName:(sd:any)=>string,
 *   roleShort:(phase:string,id:string)=>string, plain:(p:any)=>any, fitRow:(v:number,label?:string)=>HTMLElement }} Ctx
 */

/** Best slot of the current XI for a non-starter (stars + the slot's name for the tooltip). */
function bestSlot(p, c) {
  let best = null;
  c.n.slots.forEach((u, i) => { const r = R2.slotRating(c.plain(p), c.D.oop[i], c.D.ipOf[i], u); if (!best || r > best.r) best = { r, i }; });
  return best;
}

/** One list row. kind 'xi' gets the slot (i), 'bench' the bench place (i). */
function row(p, kind, i, c) {
  const isXi = kind === 'xi'; const u = isXi ? c.n.slots[i] : null; const sd = isXi ? c.D.oop[i] : null;
  const pr = isXi ? c.probs.get(u.slot) : null;
  const picked = p && sqUi.sel === p.id;
  const posEl = isXi
    ? h('button', { type: 'button', class: ['fmt-pos', sd.g === 'GK' && 'is-gk'], onclick: () => c.pick(u.slot), 'aria-label': `${c.slotName(sd)}: rol ayrıntıları`, 'data-tip': pr ? pr.text : `${c.slotName(sd)}: rol ayrıntılarını aç` }, c.slotAbbr(sd))
    : h('span', { class: ['fmt-pos', 'is-sub', kind === 'out' && 'is-out'], 'data-tip': kind === 'bench' ? `${i + 1}. yedek` : 'Maç kadrosunda değil' }, kind === 'bench' ? `Y${i + 1}` : (POS[p.pos[0]]?.[0] || p.pos[0]));
  if (!p) { // empty XI slot
    return h('li', { class: ['fmt-sq__r', 'is-empty', pr && 'is-bad'], ondragover: overOn, ondragleave: overOff,
      ondrop: (e) => { e.preventDefault(); overOff(e); const d = readDrag(e); if (d?.pid) applyOp({ kind: 'slot', pid: d.pid, slot: u.slot }); },
      onclick: (e) => { if (e.target.closest('button')) return; if (sqUi.sel != null) applyOp({ kind: 'slot', pid: sqUi.sel, slot: u.slot }); else c.pick(u.slot); } },
    posEl, h('span', { class: 'fmt-sq__fe', 'aria-hidden': 'true' }, icon('user', { size: 16 })),
    h('span', { class: 'fmt-sq__n' }, h('b', null, 'Boş mevki'), h('small', null, sqUi.sel != null ? 'Seçili oyuncuyu buraya koymak için dokun' : 'Oyuncu seçmek için dokun')));
  }
  let fit;
  if (isXi) fit = c.fitRow(R2.ratingStars(R2.slotRating(c.plain(p), sd, c.D.ipOf[i], u)), 'Mevki ve rol uyumu');
  else { const b = bestSlot(p, c); fit = b ? h('span', { class: 'fmt-sq__bf', 'data-tip': `En uygun yer: ${c.slotName(c.D.oop[b.i])}` }, c.fitRow(R2.ratingStars(b.r), 'En uygun mevkide uyum')) : null; }
  const off = unavailable(p);
  const sub = isXi ? `${c.roleShort('ip', u.ip)} · ${c.roleShort('oop', u.oop)}` : posAbbr(p);
  const mo = p.morale;
  return h('li', { class: ['fmt-sq__r', picked && 'is-pick', sqUi.sel != null && !picked && 'is-target', pr && (pr.soft ? 'is-warn' : 'is-bad'), off && 'is-dim'], draggable: 'true', 'data-pid-row': String(p.id),
    'aria-selected': picked ? 'true' : null,
    ondragstart: (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ pid: p.id })); e.dataTransfer.effectAllowed = 'move'; },
    ondragover: overOn, ondragleave: overOff,
    ondrop: (e) => { e.preventDefault(); e.stopPropagation(); overOff(e); const d = readDrag(e); if (d?.pid != null && d.pid !== p.id) applyOp({ kind: 'swap', a: d.pid, b: p.id }); },
    onclick: (e) => { if (e.target.closest('a,button')) return; choose(p.id); },
    ondblclick: (e) => { if (e.target.closest('a,button')) return; sqUi.sel = null; location.hash = `#/oyuncu/${p.id}`; } },
  posEl,
  h('a', { class: 'fmt-sq__f', href: `#/oyuncu/${p.id}`, 'aria-label': `${p.name}: profil`, tabindex: '-1' }, face(p, p.club, 34), p.squadNo ? h('i', { class: 'num' }, p.squadNo) : null),
  h('span', { class: 'fmt-sq__n' },
    h('a', { href: `#/oyuncu/${p.id}`, 'data-tip': `${p.name}: profili aç` }, p.name),
    h('small', null, off ? h('em', { class: 'fmt-sq__x' }, off === 'sakat' ? 'Sakat' : 'Cezalı') : null, sub)),
  h('span', { class: 'fmt-sq__fit' }, fit),
  h('span', { class: ['fmt-sq__c', 'num', 'fmt-cond', p.cond < 75 ? 'is-lo' : p.cond < 90 ? 'is-mid' : 'is-hi'], 'data-tip': `Kondisyon %${p.cond}` }, `%${p.cond}`),
  h('span', { class: 'fmt-sq__m' }, mo == null ? null : h('span', { class: ['fmt-mor', mo >= 70 ? 'is-hi' : mo >= 45 ? 'is-mid' : 'is-lo'], role: 'img', 'aria-label': `Moral: ${moraleWord(mo)}`, 'data-tip': `Moral: ${moraleWord(mo)}` })),
  h('span', { class: 'fmt-sq__o' }, ovr(p, { size: 's' })),
  h('button', { type: 'button', class: 'fmt-sq__a', 'aria-label': `${p.name}: seçenekler`, 'data-tip': 'Seçenekler', 'aria-haspopup': 'dialog', onclick: () => openMenu(p.id, c) }, icon('more', { size: 18 })));
}

/** A section with its own drop zone (dropping a row here moves the player into this part of the squad). */
function section(id, title, count, kids, o = {}) {
  return h('section', { class: ['fmt-sq__s', `is-${id}`], 'aria-label': title,
    ondragover: o.drop ? overOn : null, ondragleave: o.drop ? overOff : null,
    ondrop: o.drop ? (e) => { e.preventDefault(); overOff(e); const d = readDrag(e); if (d?.pid != null) applyOp({ kind: o.drop, pid: d.pid }); } : null },
  h('header', { class: 'fmt-sq__h' }, h('h3', null, title), count, o.tools || null),
  o.note || null,
  kids.length ? h('ul', { class: 'fmt-sq__l' }, kids) : h('p', { class: 'fmt-sq__e t-s mu' }, o.empty || ''));
}

/** The whole list. @param {Ctx} c */
export function squadList(c) {
  const t = sel.tactics();
  if (sqUi.sel != null && !sel.player(sqUi.sel)) sqUi.sel = null;
  const order = c.n.slots.map((_, i) => i).sort((a, b) => (c.D.oop[a].d - c.D.oop[b].d) || (c.D.oop[a].l - c.D.oop[b].l));
  const xiIds = new Set(t.slots.map((s) => s.pid).filter((x) => x != null));
  const bench = t.bench.map((id) => sel.player(id)).filter(Boolean);
  const rest = sel.squad().filter((p) => !xiIds.has(p.id) && !t.bench.includes(p.id))
    .sort((a, b) => (!!(a.inj || a.ban) - !!(b.inj || b.ban)) || (b.ovr ?? 0) - (a.ovr ?? 0));
  const filled = c.n.slots.filter((u) => u.pid != null).length;
  const over = bench.length > BENCH_MAX; const full = bench.length >= BENCH_MAX;
  const pickP = sqUi.sel != null ? sel.player(sqUi.sel) : null;
  const pickW = pickP ? where(t, pickP.id).kind : null;
  return h('section', { class: 'fmt-sq k-pn', 'aria-label': 'Maç kadrosu' },
    h('header', { class: 'fmt-sq__top' },
      h('div', null, h('h2', { class: 't-h' }, 'Maç kadrosu'), h('small', { class: 'mu' }, 'Bir oyuncuya dokun, sonra yer değiştireceği oyuncuya ya da sahadaki mevkiye dokun. Sürükleyip bırakabilirsin.')),
      act.fillBench ? btn('Yedekleri doldur', { kind: 'ghost', size: 's', icon: 'sub', disabled: full || !rest.length, onClick: () => { act.fillBench(); toast('Yedek kulübesi dolduruldu'); refresh(); } }) : null),
    pickP ? h('div', { class: 'fmt-sq__pick', role: 'status' }, face(pickP, pickP.club, 28),
      h('p', null, h('b', null, pickP.name), ` ${PLACE[pickW]}. Yer değiştireceği oyuncuya ya da sahadaki mevkiye dokun.`),
      btn('Vazgeç', { kind: 'ghost', size: 's', onClick: () => { sqUi.sel = null; refresh(); } })) : null,
    h('div', { class: 'fmt-sq__cols', 'aria-hidden': 'true' }, h('span', null, tl('Mevki', 'Pos.')), h('span', { class: 'is-pl' }, 'Oyuncu'), h('span', { 'data-tip': 'İlk 11: mevki ve rol uyumu. Diğerleri: ilk 11\'de en uygun olduğu yerdeki uyum' }, tl('Uyum', 'Fit')), h('span', null, tl('Knd', 'Cnd')), h('span', null, 'Mor'), h('span', null, 'Güç'), h('span')),
    section('xi', 'İlk 11', h('small', { class: ['num', filled < 11 && 'is-bad'] }, `${filled}/11`), order.map((i) => { const u = c.n.slots[i]; return row(u.pid != null ? sel.player(u.pid) : null, 'xi', i, c); })),
    section('bench', 'Yedekler', h('small', { class: ['num', full && 'is-full', over && 'is-bad'], 'aria-label': `${bench.length} / ${BENCH_MAX} yedek` }, `${bench.length}/${BENCH_MAX}`),
      bench.map((p, i) => row(p, 'bench', i, c)),
      { drop: 'bench', empty: 'Yedek kulübesi boş. Kadro dışından bir oyuncuyu buraya sürükle ya da menüsünden yedeğe al.',
        note: over ? h('p', { class: 'fmt-sq__warn', role: 'alert' }, icon('alert', { size: 14 }), `Yedek sınırı ${BENCH_MAX}. ${bench.length - BENCH_MAX} oyuncuyu kadro dışı bırak.`) : null }),
    section('out', 'Kadro dışı', h('small', { class: 'num' }, `${rest.length} oyuncu`), rest.map((p) => row(p, 'out', -1, c)),
      { drop: 'out', empty: 'Kadrodaki herkes maç kadrosunda.' }));
}

/** Menu for one player: profile summary, then İlk 11'e al (with the slot to take) / Yedeğe al / Kadro dışı bırak. */
function openMenu(pid, c) {
  const p = sel.player(pid); if (!p) return;
  const t = sel.tactics(); const w = where(t, pid); const full = t.bench.length >= BENCH_MAX;
  let hd = null;
  const run = (op) => { hd?.close(); applyOp(op); };
  const order = c.n.slots.map((_, i) => i).sort((a, b) => (c.D.oop[a].d - c.D.oop[b].d) || (c.D.oop[a].l - c.D.oop[b].l));
  const slots = order.filter((i) => !(w.kind === 'xi' && w.i === i)).map((i) => {
    const u = c.n.slots[i]; const sd = c.D.oop[i]; const q = u.pid != null ? sel.player(u.pid) : null;
    const r = R2.slotRating(c.plain(p), sd, c.D.ipOf[i], u);
    return h('li', null, h('button', { type: 'button', class: 'fmt-sqm__slot', onclick: () => run({ kind: 'slot', pid, slot: u.slot }), 'aria-label': `${c.slotName(sd)}: ${q ? `${q.name} yerine` : 'boş mevkiye'}` },
      h('span', { class: ['fmt-pos', sd.g === 'GK' && 'is-gk'] }, c.slotAbbr(sd)),
      h('span', { class: 'fmt-sqm__q' }, q ? face(q, q.club, 24) : h('span', { class: 'fmt-sq__fe' }, icon('user', { size: 12 })), h('span', { class: 'ell' }, q ? q.name : 'Boş')),
      c.fitRow(R2.ratingStars(r), `${p.name} burada`)));
  });
  const actions = [];
  if (w.kind !== 'xi') actions.push(h('p', { class: 'fmt-sqm__k' }, 'İlk 11\'e al: yerine geçeceği mevkiyi seç'), h('ul', { class: 'fmt-sqm__slots' }, slots));
  const row2 = [];
  if (w.kind !== 'bench') row2.push(btn('Yedeğe al', { kind: 'sec', size: 's', icon: 'sub', disabled: full, title: full ? `Yedek kulübesi dolu (${BENCH_MAX}/${BENCH_MAX})` : null, onClick: () => run({ kind: 'bench', pid }) }));
  if (w.kind !== 'out') row2.push(btn('Kadro dışı bırak', { kind: 'ghost', size: 's', icon: 'x', onClick: () => run({ kind: 'out', pid }) }));
  row2.push(btn('Yer değiştir', { kind: 'ghost', size: 's', icon: 'swap', title: 'Seç, sonra listede ya da sahada yer değiştireceği oyuncuya dokun', onClick: () => { hd?.close(); sqUi.sel = pid; refresh(); } }));
  if (w.kind === 'xi') row2.push(btn('Rol ayrıntıları', { kind: 'ghost', size: 's', icon: 'tactic', onClick: () => { hd?.close(); c.pick(c.n.slots[w.i].slot); } }));
  const mo = p.morale;
  const body = h('div', { class: 'fmt-sqm' },
    h('header', { class: 'fmt-sqm__h' }, face(p, p.club, 64),
      h('div', { class: 'grow' }, h('h3', null, p.name), h('small', null, `${posAbbr(p)}${p.age ? ` · ${p.age} yaş` : ''} · ${PLACE[w.kind]}`),
        h('span', { class: 'fmt-sqm__r' }, ovr(p), starsEl(p, { size: 's' }),
          h('span', { class: ['num', 'fmt-cond', p.cond < 75 ? 'is-lo' : p.cond < 90 ? 'is-mid' : 'is-hi'] }, `Kondisyon %${p.cond}`),
          mo != null ? h('span', { class: 'mu' }, `Moral: ${moraleWord(mo)}`) : null),
        unavailable(p) ? h('span', { class: 'k-tag k-tag--neg' }, p.inj ? `Sakat${p.inj.name || p.inj.type ? `: ${String(p.inj.name || p.inj.type).toLocaleLowerCase('tr')}` : ''}` : 'Cezalı') : null),
      btn('Profil', { kind: 'sec', size: 's', icon: 'user', href: `#/oyuncu/${p.id}`, title: 'Oyuncunun profilini aç', attrs: { onclick: () => hd?.close() } })),
    h('div', { class: 'fmt-sqm__b' }, row2),
    full && w.kind !== 'bench' ? h('p', { class: 't-s mu fmt-sqm__n' }, `Yedek kulübesi dolu (${BENCH_MAX}/${BENCH_MAX}). Yedeğe almak için önce bir yedeği çıkar ya da "Yer değiştir" ile bir yedekle değiştir.`) : null,
    ...actions);
  hd = sheet({ title: 'Maç kadrosu', size: 's', cls: 'fmt-sqm-sh', label: `${p.name}: maç kadrosu seçenekleri` }, body);
}

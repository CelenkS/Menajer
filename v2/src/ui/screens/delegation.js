// Delegation UI (T4 career/delegation.js through sel.delegation / act.setDelegation): who runs training, match prep,
// individual training, set pieces and opposition instructions. A bar on top of each delegated page, a "Sorumluluklar"
// section on Ekip, and a guard that asks before the manager overrides an area his staff runs.
import { h, icon, face, seg } from '../ds/ui.js';
import { toast, confirmBox } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { sel, act } from '../port.js';
import { refresh } from '../router.js';

const has = () => typeof sel.delegation === 'function' && typeof act.setDelegation === 'function';
const view = () => (has() ? sel.delegation() : null);
const areaOf = (id) => view()?.areas.find((a) => a.id === id) || null;
const staffById = (id) => (sel.staff?.() || []).find((s) => s.id === id) || null;
const roleWord = (r) => (r === 'setpiece' ? 'Duran top antrenörü' : 'Yardımcı antrenör');
/** Stars 0..5 in half steps (staff decision quality). */
const stars = (v) => h('span', { class: 'tc-stars dl-st', role: 'img', 'aria-label': `Bu işteki ustalığı ${String(v).replace('.', ',')}/5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: v >= i ? 'on' : v >= i - 0.5 ? 'half' : '' })));
const staffFace = (st, size) => { const s = staffById(st.id); return face(st.id, sel.me().club, size, s?.ext?.look || {}); };
const qualityWord = (q) => (q >= 15 ? 'Bu işte çok iyi' : q >= 11 ? 'Bu işte iyi' : q >= 7 ? 'Bu işte orta' : 'Bu işte zayıf');

/** Is an area run by staff right now? */
export const delegated = (area) => areaOf(area)?.who === 'staff';

/**
 * Run a change in an area; if the staff runs it, ask first whether to take it back.
 * @param {string} area @param {()=>void} fn
 */
export async function guard(area, fn) {
  const a = areaOf(area);
  if (!a || a.who !== 'staff') { fn(); return; }
  const who = a.staff ? `${a.staff.name} (${roleWord(a.staff.role).toLocaleLowerCase('tr')})` : 'Ekibin';
  const ok = await confirmBox({ title: `${a.name} sende olsun mu?`, text: `Bu alanı ${who} yönetiyor. Değişiklik yaparsan alan yeniden sana geçer ve planı artık sen yaparsın.`, ok: 'Değiştir, alanı geri al', cancel: 'Vazgeç' });
  if (!ok) return;
  if (a.who === 'staff') act.setDelegation(area, 'user');
  fn();
}

/** Latest notes of the staff for some areas. */
function notes(areas, n = 3) {
  const v = view(); if (!v) return [];
  return v.notes.filter((x) => areas.includes(x.area)).slice(0, n);
}

/**
 * Bar on top of a delegated page: staff face + rating, the toggle, and the staff's own notes when he runs it.
 * @param {string[]} areas first one is the main area (e.g. ['training','matchPrep'])
 */
export function delegBar(areas) {
  if (!has()) return null;
  const list = areas.map(areaOf).filter(Boolean); const a = list[0]; if (!a) return null;
  const st = a.staff; const on = a.who === 'staff';
  const label = a.id === 'setpieces' && st?.role === 'setpiece' ? 'Duran top antrenörüne bırak' : 'Asistana bırak';
  const set = (v) => {
    const r = list.map((x) => act.setDelegation(x.id, v ? 'staff' : 'user')).find((x) => x && x.ok === false);
    if (r) toast(r.msg || 'Değiştirilemedi', { tone: 'warn' }); else toast(v ? `${list.map((x) => x.name).join(' ve ')} artık ${st ? st.name : 'ekipte'}` : `${list.map((x) => x.name).join(' ve ')} yeniden sende`);
    refresh();
  };
  const ns = on ? notes(areas) : [];
  return h('section', { class: ['dl-bar', on && 'is-on'], 'aria-label': `${a.name}: sorumluluk` },
    st ? staffFace(st, 40) : h('span', { class: 'dl-bar__e' }, icon('user', { size: 18 })),
    h('div', { class: 'dl-bar__t' },
      h('b', null, on && st ? `${st.name} yönetiyor` : st ? `${roleWord(st.role)}: ${st.name}` : 'Bu işe bakacak kimse yok'),
      st ? h('span', { class: 'dl-bar__q' }, stars(st.stars), h('small', null, qualityWord(st.quality))) : h('small', { class: 'mu' }, a.id === 'setpieces' ? 'Duran top antrenörü ya da yardımcı antrenör tut.' : 'Yardımcı antrenör tut.')),
    st ? h('label', { class: 'k-tgl dl-bar__tgl' }, h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: (e) => set(/** @type {HTMLInputElement} */ (e.target).checked) }), h('i', { 'aria-hidden': 'true' }), h('span', null, h('b', null, label))) : null,
    on ? h('div', { class: 'dl-bar__n' }, ns.length ? h('ul', null, ns.map((x) => h('li', null, h('small', { class: 'mu num' }, fmt.dm(x.date)), h('p', { class: 't-voice' }, x.text))))
      : h('p', { class: 't-s mu' }, `${st?.name || 'Ekibin'} planı her gün antrenmandan önce yapıyor; notları burada görünür.`)) : null);
}

/** Ekip → "Sorumluluklar": every area with who runs it, the staff member's face and rating, and recent notes. */
export function responsibilities() {
  const v = view(); if (!v) return null;
  return h('div', { class: 'dl-resp' },
    h('ul', { class: 'dl-list' }, v.areas.map((a) => h('li', { class: a.who === 'staff' ? 'is-on' : '' },
      h('div', { class: 'dl-list__a' }, h('b', null, a.name), h('small', { class: 'mu' }, a.effect)),
      a.staff ? h('div', { class: 'dl-list__s' }, staffFace(a.staff, 32), h('span', null, h('small', null, a.staff.name), stars(a.staff.stars))) : h('small', { class: 'mu dl-list__s' }, 'Ekipte uygun kimse yok'),
      seg(a.options.map((o) => ({ v: o.v, l: o.v === 'user' ? 'Ben' : o.label })), a.who === 'staff' ? 'staff' : 'user', (nv) => { const r = act.setDelegation(a.id, nv); if (r && r.ok === false) toast(r.msg || 'Değiştirilemedi', { tone: 'warn' }); refresh(); }, { label: `${a.name}: kim yönetsin`, size: 's' })))),
    v.notes.length ? h('div', { class: 'dl-notes' }, h('h3', { class: 't-s mu' }, 'Ekibin notları'),
      h('ul', null, v.notes.slice(0, 6).map((x) => h('li', null, h('small', { class: 'mu' }, `${fmt.dm(x.date)} · ${x.areaName} · ${x.by}`), h('p', null, x.text))))) : null);
}


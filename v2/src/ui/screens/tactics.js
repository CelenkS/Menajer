// Taktik: formation pitch with role cards, bench/reserves, team & player instructions with plain-Turkish
// benefits and costs, set pieces & takers, opposition report. Nothing changes without the manager's click.
import { h, icon, btn, panel, pageHead, face, ovr, posChip, tag, seg, empty, select, toggle, attr, formRow, crest, attrStrip } from '../ds/ui.js';
import { pitchSvg } from '../ds/charts.js';
import { fmt, DUTY, ATTR, styleOf, clubShort, keysFor } from '../ds/football.js';
import { toast, confirmBox } from '../ds/overlay.js';
import { starsEl, starsOf, starsKey } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { statusTags } from './squad.js';

const ui = { slot: null, panel: 'ti', pick: null };

const tac = () => sel.tactics();
const slotDefs = () => sel.formation(tac().formation);
/** Pitch coordinates (%) for a formation slot: attack upward. */
const xy = (d) => ({ left: `${50 + d.l * 40}%`, top: `${d.d === -1 ? 91 : 79 - d.d * 63}%` });
const groupName = { GK: 'Kaleci', CB: 'Stoper', FB: 'Bek', WB: 'Kanat bek', DM: 'Ön libero', CM: 'Merkez orta saha', WM: 'Kenar orta saha', W: 'Kanat', AM: 'Ofansif orta saha', ST: 'Forvet' };
export const lastName = (n) => { const p = n.split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; };

/** Problems with the current XI (empty slot, injured, banned, out of position, tired). */
export function xiProblems() {
  const t = tac(); const defs = slotDefs(); const out = [];
  t.slots.forEach((s, i) => {
    if (!s.pid) { out.push({ slot: s.slot, kind: 'empty', text: `${groupName[defs[i].g]} mevkisi boş` }); return; }
    const p = sel.player(s.pid);
    if (!p) return;
    if (p.inj) out.push({ slot: s.slot, pid: p.id, kind: 'inj', text: `${p.name} sakat (${p.inj.type})` });
    else if (p.ban) out.push({ slot: s.slot, pid: p.id, kind: 'ban', text: `${p.name} cezalı` });
    else if (sel.posFit(p.id, defs[i].g) < 0.6) out.push({ slot: s.slot, pid: p.id, kind: 'pos', soft: true, text: `${p.name} ${groupName[defs[i].g].toLocaleLowerCase('tr')} mevkisinde yabancı` });
    else if (p.cond < 70) out.push({ slot: s.slot, pid: p.id, kind: 'cond', soft: true, text: `${p.name} yorgun (%${p.cond})` });
  });
  return out;
}
/** Top candidates for a slot by role rating (for "who could play here"). */
export function candidates(slotName, n = 3) {
  const t = tac(); const i = t.slots.findIndex((s) => s.slot === slotName); const g = slotDefs()[i].g; const role = t.slots[i].role;
  const xi = new Set(t.slots.map((s) => s.pid));
  return sel.squad().filter((p) => !p.inj && !p.ban && !xi.has(p.id)).map((p) => ({ p, r: sel.roleRating(p.id, g, role) * (0.85 + 0.15 * p.cond / 100) })).sort((a, b) => b.r - a.r).slice(0, n);
}
const stars = (r) => { const v = Math.max(0, Math.min(5, Math.round((r - 6) / 2.4 * 2) / 2)); return h('span', { class: 'tc-stars', role: 'img', 'aria-label': `Uygunluk ${v}/5` }, [1, 2, 3, 4, 5].map((i) => h('i', { class: v >= i ? 'on' : v >= i - 0.5 ? 'half' : '' }))); };

/** Hover card on a pitch marker: key attributes (goalkeeping for keepers), role fit, condition. */
function discTip(p, g, roleId) {
  return h('span', { class: 'tc-disc__tip', 'aria-hidden': 'true' },
    h('span', { class: 'tc-disc__tiph' }, h('b', null, p.name), starsEl(p, { size: 's' }), ovr(p, { size: 's' })),
    attrStrip(p, keysFor(p, 5)),
    h('span', { class: 'tc-disc__tipf' }, stars(sel.roleRating(p.id, g, roleId)), h('small', null, `Kondisyon %${p.cond}`)));
}
/** Formation pitch with discs; click to select, drag to swap. @param {{compact?:boolean, onPick?:(slot:string)=>void, selectable?:boolean}} [o] */
export function pitchBoard(o = {}) {
  const t = tac(); const defs = slotDefs(); const probs = xiProblems();
  const board = h('div', { class: ['tc-pitch', o.compact && 'tc-pitch--c', 'on-pitch'] }, pitchSvg({ fit: 'none' }));
  t.slots.forEach((s, i) => {
    const d = defs[i]; const p = s.pid ? sel.player(s.pid) : null; const pr = probs.find((x) => x.slot === s.slot);
    const role = sel.roles()[s.role];
    const el = h('button', { type: 'button', class: ['tc-disc', !p && 'is-empty', pr && (pr.soft ? 'is-warn' : 'is-bad'), ui.slot === s.slot && 'is-sel', s.slot === 'GK' && 'is-gk'], style: xy(d), draggable: o.selectable === false ? null : 'true',
      'aria-label': p ? `${groupName[d.g]}: ${p.name}, ${role?.name || ''}` : `${groupName[d.g]}: boş`, 'aria-pressed': String(ui.slot === s.slot), 'data-tip': pr ? pr.text : null,
      onclick: () => { if (o.onPick) return o.onPick(s.slot); ui.slot = ui.slot === s.slot ? null : s.slot; ui.panel = ui.slot ? 'pl' : 'ti'; refresh(); },
      ondragstart: (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ pid: s.pid, from: s.slot })); },
      ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); dropOn(s.slot, e); } },
    p ? h('span', { class: 'tc-disc__f' }, face(p, p.club, 44, { cls: 'tc-disc__img' }), p.squadNo ? h('i', { class: 'tc-disc__no num' }, p.squadNo) : null, ovr(p, { size: 's' }))
      : h('b', null, icon('plus', { size: 16 })),
    h('span', { class: 'tc-disc__n' }, p ? lastName(p.name) : 'Boş'), h('em', null, role?.name || ''),
    p ? discTip(p, d.g, s.role) : null);
    board.appendChild(el);
  });
  return board;
}
function dropOn(slot, e) {
  try { const d = JSON.parse(e.dataTransfer.getData('text/plain')); if (d.pid) act.setSlot(slot, d.pid); } catch { /* ignore */ }
}

function benchList() {
  const t = tac(); const xi = new Set(t.slots.map((s) => s.pid));
  const bench = t.bench.map((id) => sel.player(id)).filter(Boolean);
  const rest = sel.squad().filter((p) => !xi.has(p.id) && !t.bench.includes(p.id));
  const row = (p) => h('li', null, h('button', { type: 'button', class: ['tc-bp', (p.inj || p.ban) && 'is-dim'], draggable: 'true',
    ondragstart: (e) => e.dataTransfer.setData('text/plain', JSON.stringify({ pid: p.id })),
    onclick: () => { if (ui.slot) { act.setSlot(ui.slot, p.id); toast(`${p.name} ilk 11'de`); } else toast('Önce sahada bir mevkiye tıkla, sonra oyuncuyu seç.', { tone: 'mu' }); },
    'aria-label': `${p.name}${ui.slot ? ', seçili mevkiye koy' : ''}` }, face(p, p.club, 34), h('span', { class: 'ell' }, h('b', null, p.name), h('small', null, posChip(p.pos[0], { dim: true }), p.inj ? 'Sakat' : p.ban ? 'Cezalı' : `Kondisyon %${p.cond}`)), attrStrip(p, keysFor(p, 3), { cls: 'tc-bp__a' }), ovr(p)));
  return h('div', { class: 'tc-bench' },
    h('h3', { class: 't-s' }, `Yedekler (${bench.length})`), h('ul', null, bench.map(row)),
    rest.length ? h('details', { class: 'tc-rest' }, h('summary', null, `Kadro dışı (${rest.length})`), h('ul', null, rest.map(row))) : null);
}

/** One team-instruction row as a segmented control with +/− consequences. */
function playerPanel(slotName) {
  const t = tac(); const i = t.slots.findIndex((s) => s.slot === slotName); if (i < 0) return null;
  const s = t.slots[i]; const d = slotDefs()[i]; const p = s.pid ? sel.player(s.pid) : null;
  const roles = Object.values(sel.roles()).filter((r) => r.g.includes(d.g));
  const role = sel.roles()[s.role];
  const cands = candidates(slotName, 4);
  return h('div', { class: 'tc-pp' },
    h('div', { class: 'tc-pp__h' }, p ? face(p, p.club, 52) : h('span', { class: 'tc-pp__empty' }, icon('user', { size: 22 })),
      h('div', { class: 'grow' }, h('small', { class: 'mu' }, groupName[d.g]), h('h3', { class: 't-d3' }, p ? h('a', { href: `#/oyuncu/${p.id}` }, p.name) : 'Boş mevki'), p ? h('span', { class: 'row tc-pp__r' }, ovr(p), starsEl(p), h('span', { class: 'tc-pp__fit', 'data-tip': 'Bu roldeki uyumu' }, stars(sel.roleRating(p.id, d.g, s.role)), h('small', { class: 'mu' }, `Rol uyumu ${fmt.dec(sel.roleRating(p.id, d.g, s.role), 1)}/20`)), statusTags(p)) : null),
      btn(null, { kind: 'ghost', icon: 'x', title: 'Seçimi kapat', onClick: () => { ui.slot = null; ui.panel = 'ti'; refresh(); } })),
    p ? h('div', { class: 'tc-pp__a' }, h('span', { class: 'tc-pp__k' }, h('small', null, `${role.name} için kritik`), attrStrip(p, roleKeys(d.g, s.role, 6))), h('span', { class: 'tc-pp__c' }, h('small', null, 'Kondisyon'), h('b', { class: ['num', p.cond < 75 && 'warn'] }, `%${p.cond}`))) : null,
    h('div', { class: 'tc-pp__g' },
      h('label', { class: 'k-field' }, h('span', null, 'Rol'), select(roles.map((r) => ({ v: r.id, l: r.name })), s.role, (v) => { const R = sel.roles()[v]; act.setRole(slotName, v, R.duties.includes(s.duty) ? s.duty : R.duties[0]); }, { label: 'Rol' })),
      h('div', { class: 'k-field' }, h('span', null, 'Görev'), seg(role.duties.map((x) => ({ v: x, l: DUTY[x] })), s.duty, (v) => act.setDuty(slotName, v), { label: 'Görev' }))),
    h('p', { class: 'tc-role-d' }, roleText(role, s.duty)),
    h('h4', { class: 't-s mu' }, p ? 'En iyi alternatifler' : 'Bu role uygun oyuncular'),
    cands.length ? h('ul', { class: 'tc-cands' }, cands.map(({ p: c, r }) => h('li', null, h('button', { type: 'button', onclick: () => act.setSlot(slotName, c.id) }, face(c, c.club, 32), h('span', { class: 'grow tc-cands__t' }, h('b', null, c.name), h('small', { class: 'mu' }, posChip(c.pos[0], { dim: true }), `Kondisyon %${c.cond}`)), h('span', { class: 'tc-cands__fit', 'data-tip': 'Rol uyumu' }, stars(r)), starsEl(c, { size: 's' }), ovr(c, { size: 's' }), h('span', { class: 'k-link' }, 'Oynat'))))) : h('p', { class: 'mu t-s' }, 'Uygun yedek yok.'),
    p ? h('div', null, h('h4', { class: 't-s mu' }, 'Oyuncu talimatları'), piRows(slotName, d.g, s.role, true)) : null);
}
/** Plain-Turkish description of what a role + duty does on the pitch. */
function roleText(r, duty) {
  const bits = [];
  if (r.keeper) bits.push('Kalesinden çıkıp savunma arkasını süpürür');
  if (r.playmaker) bits.push('Oyunu yönlendiren ana pasör');
  if (r.run > 0.5) bits.push('Savunma arkasına koşular yapar');
  if (r.hold > 0.5) bits.push('Sırtı dönük top saklar, takımı öne taşır');
  if (r.drop > 0) bits.push('Orta sahaya gelip oyuna bağlanır');
  if (r.inside > 0) bits.push('Kanattan içeri kat eder');
  if ((r.cross || 1) > 1.2) bits.push('Sık orta yapar');
  if ((r.press || 1) > 1.2) bits.push('Önde sürekli baskı yapar');
  if ((r.dribble || 1) > 1.2) bits.push('Topla adam eksiltmeye çalışır');
  if (r.rest >= 1) bits.push('Top kaybına karşı geride kalır');
  if (r.overlap > 0) bits.push('Bindirme yapar');
  const dt = { de: 'Savunma görevinde daha geride kalır.', su: 'Destek görevinde hücuma da savunmaya da katılır.', at: 'Hücum görevinde ceza sahasına daha çok girer, geri dönüşü azalır.', st: 'Durdurucu: çizgiden çıkıp rakibi karşılar.', co: 'Koruyucu: geride kalıp boşluğu kapatır.' }[duty] || '';
  return `${bits.length ? bits.join(', ') + '. ' : ''}${dt}`;
}

@@NEW@@
function opposition() {
  const f = sel.nextFixture();
  if (!f) return h('div', null, tacticsHead(), empty('scout', 'Sıradaki rakip yok', 'Fikstürde oynanmamış maç kalmadı.'));
  const me = sel.me().club.id; const opp = sel.club(f.home === me ? f.away : f.home); const mgr = sel.person(opp.managerId);
  const ps = sel.squad(opp.id).sort((a, b) => b.ovr - a.ovr);
  const known = ps.filter((p) => p.kn >= 25);
  const tbl = sel.comp(f.compId).kind === 'league' ? sel.table(f.compId) : null; const row = tbl?.find((r) => r.clubId === opp.id);
  const form = sel.form(opp.id, 5);
  const avg = (keys, list) => { const vals = list.flatMap((p) => keys.map((k) => (Array.isArray(p.at[k]) ? (p.at[k][0] + p.at[k][1]) / 2 : p.at[k]))).filter((x) => x != null); return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null; };
  const lineOf = (p) => (p.pos[0] === 'GK' ? 'gk' : ['DC', 'DL', 'DR', 'WBL', 'WBR'].includes(p.pos[0]) ? 'def' : p.pos[0] === 'ST' ? 'att' : 'mid');
  const def = ps.filter((p) => lineOf(p) === 'def').slice(0, 5), att = ps.filter((p) => lineOf(p) === 'att' || ['AML', 'AMR'].includes(p.pos[0])).slice(0, 4);
  const notes = [];
  const dPace = avg(['pac', 'acc'], def), dAir = avg(['hea', 'jum'], def), aPace = avg(['pac', 'acc'], att), aFin = avg(['fin'], att);
  if (dPace != null && dPace < 11.5) notes.push(['acc', 'Savunması yavaş', 'Arkaya atılan toplar ve hızlı kanatlar etkili olur. Direkt pas ve arkaya koşu dene.', { direct: 3 }]);
  if (dAir != null && dAir < 11) notes.push(['acc', 'Hava toplarında zayıf', 'Ortaları artırmak ve havadan orta tipi seçmek gol getirebilir.', { cross: 2, crossType: 'high' }]);
  if (aPace != null && aPace > 14) notes.push(['neg', 'Forvetleri çok hızlı', 'Yüksek savunma çizgisi riskli. Normal ya da derin çizgi daha güvenli.', { line: 2 }]);
  if (aFin != null && aFin > 14) notes.push(['neg', 'Bitiriciliği yüksek', 'Ceza sahası önünü kapatmak için savunma genişliğini dar tut.', { dwidth: 1 }]);
  if (/pres/i.test(styleOf(mgr))) notes.push(['neg', 'Önde yüksek pres yapar', 'Kaleden kısa oyun kurmak riskli. Direkt pas baskıyı atlatır.', { playOut: false, direct: 3 }]);
  const kn = Math.round(ps.reduce((a, p) => a + p.kn, 0) / Math.max(1, ps.length));
  return h('div', null, tacticsHead(`${opp.name} için rakip raporu`),
    h('div', { class: 'op-head k-pn k-pn--stage' }, crest(opp, 64), h('div', { class: 'grow' }, h('h2', { class: 't-d2' }, h('a', { href: `#/kulupler/${opp.id}`, class: 'op-ln' }, opp.name)), h('p', { class: 'mu' }, `${fmt.long(f.date)}, ${f.home === me ? 'iç saha' : 'deplasman'}`)),
      h('dl', { class: 'op-facts' }, h('div', null, h('dt', null, 'Sıra'), h('dd', null, row ? h('a', { href: '#/maclar/lig', class: 'op-ln' }, `${row.pos || tbl.indexOf(row) + 1}.`) : '–')), h('div', null, h('dt', null, 'Form'), h('dd', null, form.length ? formRow(form.map((x) => x.r)) : '–')),
        h('div', null, h('dt', null, 'Diziliş'), h('dd', null, opp.tactics?.formation || '4-4-2')), h('div', null, h('dt', null, 'Teknik direktör'), h('dd', null, mgr ? h('a', { href: `#/kulupler/${opp.id}`, class: 'op-ln', 'data-tip': `${mgr.name}: ${opp.name} profili` }, mgr.name) : '–')), h('div', null, h('dt', null, 'Oyun tarzı'), h('dd', null, styleOf(mgr) || 'Dengeli')))),
    h('div', { class: 'k-grid2' },
      panel('Zayıf ve güçlü yönleri', { sub: `Rapor güveni %${kn}` }, notes.length ? h('ul', { class: 'op-notes' }, notes.map(([tone, ti, tx, patch]) => h('li', { class: `is-${tone}` }, h('b', null, ti), h('p', null, tx), btn('Bunu uygula', { kind: 'ghost', size: 's', onClick: () => { act.setTactics(patch); toast('Talimat güncellendi'); } }))))
        : empty('scout', 'Belirgin bir açık bulunmadı', kn < 40 ? 'Rakip hakkında bilgimiz az. Analist ya da gözlemci göndererek raporu netleştirebilirsin.' : 'Dengeli bir takım. Kendi oyununa odaklan.', kn < 40 ? btn('Gözlemci gönder', { kind: 'sec', size: 's', onClick: () => { const r = act.scout({ kind: 'nextOpp', target: opp.id, clubId: opp.id }); toast(r?.msg || 'Gözlemci yola çıktı', { tone: r?.ok === false ? 'neg' : '' }); } }) : null)),
      panel('Dikkat edilecek oyuncular', { flush: true }, known.length ? h('ul', { class: 'op-key' }, known.slice(0, 5).map((p) => h('li', null, h('a', { href: `#/oyuncu/${p.id}` }, face(p, opp, 36), h('span', { class: 'grow ell' }, h('b', null, p.name), h('small', null, `${p.age} yaş, ${p.stats.g} gol`)), posChip(p.pos[0]), ovr(p)))))
        : h('div', { class: 'k-pn__b' }, empty('eye', 'Oyuncuları tanımıyoruz', 'Gözlemci raporu gelince en tehlikeli oyuncular burada listelenir.'))),
      panel('Kadrosu', { flush: true, cls: 'k-span2', sub: `${ps.length} oyuncu; bir isme dokun, profili açılır` }, h('div', { class: 'op-sq' }, [['gk', 'Kaleciler'], ['def', 'Savunma'], ['mid', 'Orta saha'], ['att', 'Hücum']].map(([k, l]) => {
        const list = ps.filter((p) => lineOf(p) === k); if (!list.length) return null;
        return h('div', null, h('h3', { class: 't-s mu' }, l), h('ul', null, list.map((p) => h('li', null, posChip(p.pos[0]), h('a', { href: `#/oyuncu/${p.id}`, class: 'op-ln grow' }, p.name),
          p.kn < 25 ? h('small', { class: 'mu' }, 'tanımıyoruz') : h('small', { class: 'mu num' }, `${p.stats.apps || 0} maç${p.stats.g ? `, ${p.stats.g} gol` : ''}`), ovr(p)))));
      })))));
}

@@REG@@

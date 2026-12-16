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

/** Team instructions: each value carries what you gain (+) and what it costs (−), in plain Turkish. */
export const TI = [
  { k: 'mentality', n: 'Mentalite', d: 'Risk alma isteği', v: [
    [1, 'Çok savunma', 'Arkada her zaman kalabalık, kontra yemek zor', 'Ön tarafta yalnız kalırsın, gol şansı az'],
    [2, 'Temkinli', 'Top kaybında takım dengede kalır', 'Hücumda daha az oyuncu, rakip baskı kurar'],
    [3, 'Dengeli', null, null],
    [4, 'Hücum', 'Ceza sahasına daha çok oyuncu girer', 'Top kaybında arkada daha az oyuncu kalır'],
    [5, 'Tam hücum', 'Rakibi kendi yarı sahasına hapsedersin', 'Kontra atakta savunma çok açık kalır']] },
  { k: 'press', n: 'Pres yoğunluğu', d: 'Topu kaybedince ne kadar sert baskı yapılır', v: [
    [1, 'Düşük', 'Oyuncular yorulmaz, faul az', 'Rakip rahat pas yapar, oyunu kurar'],
    [2, 'Orta', null, null],
    [3, 'Yüksek', 'Rakip yarı sahada daha çok top kazanılır', 'Kondisyon hızlı düşer, 70. dakikadan sonra boşluk verir']] },
  { k: 'engage', n: 'Karşılama çizgisi', d: 'Baskının sahanın neresinde başladığı', v: [
    [1, 'Kendi yarı saha', 'Kompakt blok, arkaya alan yok', 'Rakibe toprak verirsin, gol uzaktan gelir'],
    [2, 'Orta saha', null, null],
    [3, 'Rakip yarı saha', 'Rakip kalecisi ve stoperleri baskı altında', 'Pres kırılırsa orta saha boş kalır']] },
  { k: 'line', n: 'Savunma çizgisi', d: 'Dörtlünün sahadaki yüksekliği', v: [
    [1, 'Derin', 'Arkaya atılan toplar tehlikesiz', 'Takım uzar, rakip orta sahada rahatlar'],
    [2, 'Normal', null, null],
    [3, 'Yüksek', 'Takım kısa kalır, ikinci toplar bizde', 'Hızlı forvetlere arkada alan kalır']] },
  { k: 'direct', n: 'Pas yapısı', d: 'Topun ilerleme biçimi', v: [
    [1, 'Kısa', 'Topa sahip olma ve uyum artar', 'Rakip yüksek pres yaparsa kendi yarı sahada hata riski'],
    [2, 'Karışık', null, null],
    [3, 'Direkt', 'Top hızla rakip kaleye gider, pres atlanır', 'Pas isabeti düşer, top daha sık el değiştirir']] },
  { k: 'tempo', n: 'Tempo', d: 'Hücumun hızı', v: [
    [1, 'Sakin', 'Daha az top kaybı, maçı kontrol edersin', 'Rakip savunmasını kurmaya zaman bulur'],
    [2, 'Normal', null, null],
    [3, 'Hızlı', 'Rakip yerleşmeden atak bitirilir', 'Pas hataları artar, oyuncular daha çok yorulur']] },
  { k: 'width', n: 'Hücum genişliği', d: 'Top bizdeyken takımın yayılması', v: [
    [1, 'Dar', 'Merkezde kısa pas üçgenleri', 'Kanatlar boş, rakip ortayı kapatır'],
    [2, 'Normal', null, null],
    [3, 'Geniş', 'Rakip savunma açılır, kanatlarda bire bir', 'Hatlar arası mesafe uzar, ortadan kontra riski']] },
  { k: 'dwidth', n: 'Savunma genişliği', d: 'Top rakipteyken ne kadar kompakt kalınır', v: [
    [1, 'Dar', 'Ceza sahası önü kapalı', 'Kanatlardan orta yemeye açıksın'],
    [2, 'Normal', null, null],
    [3, 'Geniş', 'Kanatlar kontrol altında', 'Merkezde ara pas boşlukları oluşur']] },
  { k: 'tackle', n: 'Müdahale', d: 'Topa girme sertliği', v: [
    [1, 'Ayakta kal', 'Az faul, az kart', 'Top kazanma oranı düşer'],
    [2, 'Normal', null, null],
    [3, 'Sert gir', 'Daha çok top kazanılır', 'Faul, kart ve penaltı riski artar']] },
  { k: 'cross', n: 'Orta', d: 'Kanattan ceza sahasına orta sıklığı', v: [
    [0, 'Az', 'Atak sabırla içeriden geliştirilir', 'Kafa topu iyi forvetlerin silahı boşa gider'],
    [1, 'Normal', null, null],
    [2, 'Sık', 'Hava toplarında güçlüysen gol yolu', 'Ortaların çoğu rakipte kalır']] },
  { k: 'shoot', n: 'Şut', d: 'Pozisyon mu aranır, uzaktan mı denenir', v: [
    [0, 'Ceza sahasına gir', 'Daha net pozisyonlar', 'Kapalı savunmaya karşı şut sayısı az'],
    [1, 'Normal', null, null],
    [2, 'Gördüğün yerden', 'Kapalı savunmayı uzaktan zorlarsın', 'Topu boşa harcarsın, isabet düşer']] },
  { k: 'dribble', n: 'Çalım', d: 'Bire birde topla gitme isteği', v: [
    [0, 'Az', 'Top kaybı az', 'Yaratıcılık azalır'],
    [1, 'Normal', null, null],
    [2, 'Çok', 'Bire birde üstünlük, faul kazanırsın', 'Top kayıpları ve kontra riski']] },
  { k: 'waste', n: 'Zaman geçirme', d: 'Önde olunca oyunu yavaşlatma', v: [
    [0, 'Yok', null, null],
    [1, 'Biraz', 'Skor korunur, rakip sinirlenir', 'Hakem sarı kartla cezalandırabilir'],
    [2, 'Çok', 'Son dakikalar daha kısa geçer', 'Kart riski ve kendi hücumun durur']] },
];
const FLAGS = [
  { k: 'counter', n: 'Top kazanınca hızlı hücum', p: 'Rakip dağınıkken gol şansı', c: 'Top çabuk geri verilebilir' },
  { k: 'cpress', n: 'Top kaybında hemen baskı', p: 'Top rakip yarı sahada geri kazanılır', c: 'Pres kırılırsa geride az oyuncu' },
  { k: 'playOut', n: 'Kaleden kısa oyun kurma', p: 'Topa sahip olma artar', c: 'Baskı altında kendi ceza sahanda hata riski' },
  { k: 'trap', n: 'Ofsayt taktiği', p: 'Forvetler sık ofsayta düşer', c: 'Bir oyuncu geç kalırsa kaleciyle karşı karşıya' },
];
const MARKING = [{ v: 'zonal', l: 'Alan' }, { v: 'man', l: 'Adam adama' }];
const FOCUS = [{ v: 'mixed', l: 'Karışık' }, { v: 'left', l: 'Sol' }, { v: 'centre', l: 'Merkez' }, { v: 'right', l: 'Sağ' }];
const CROSS_T = [{ v: 'mixed', l: 'Karışık' }, { v: 'low', l: 'Yerden' }, { v: 'high', l: 'Havadan' }];
/** Player instruction keys (T2 PLAYER_INSTR) with −/+ labels. */
const PI = [['shoot', 'Daha az şut', 'Daha çok şut'], ['dribble', 'Daha az çalım', 'Daha çok çalım'], ['cross', 'Daha az orta', 'Daha çok orta'], ['risk', 'Güvenli pas', 'Riskli pas'],
  ['press', 'Daha az pres', 'Daha çok pres'], ['tackle', 'Temkinli müdahale', 'Sert müdahale'], ['forward', 'Pozisyonunu koru', 'İleri çık'], ['wide', 'İçe kat et', 'Kenarda kal'], ['runs', 'Koşu yok', 'Arkaya koşu'], ['tight', '', 'Yakın markaj']];

const PI_G = { GK: ['risk'], CB: ['risk', 'tackle', 'forward', 'tight'], FB: ['cross', 'risk', 'tackle', 'forward', 'wide', 'tight'], WB: ['cross', 'dribble', 'risk', 'press', 'forward', 'wide', 'runs'],
  DM: ['shoot', 'risk', 'press', 'tackle', 'forward', 'tight'], CM: ['shoot', 'dribble', 'risk', 'press', 'tackle', 'forward', 'runs'], WM: ['shoot', 'dribble', 'cross', 'risk', 'press', 'wide', 'runs'],
  W: ['shoot', 'dribble', 'cross', 'risk', 'press', 'wide', 'runs'], AM: ['shoot', 'dribble', 'risk', 'press', 'runs'], ST: ['shoot', 'dribble', 'risk', 'press', 'wide', 'runs'] };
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
function tiRow(def) {
  const t = tac(); const cur = t[def.k]; const v = def.v.find((x) => x[0] === cur) || def.v.find((x) => !x[2]);
  return h('div', { class: 'tc-ti' },
    h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, def.n), h('small', null, def.d)),
    seg(def.v.map((x) => ({ v: x[0], l: x[1] })), cur, (nv) => act.setTactics({ [def.k]: nv }), { label: def.n, size: 'wide' }),
    v && v[2] ? h('div', { class: 'tc-fx' }, h('p', { class: 'tc-fx__p' }, h('i', null, '+'), v[2]), h('p', { class: 'tc-fx__m' }, h('i', null, '−'), v[3])) : h('p', { class: 'tc-fx__0' }, 'Varsayılan ayar: belirgin bir artısı ya da eksisi yok.'));
}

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
    p ? h('div', { class: 'tc-pp__a' }, attrStrip(p, keysFor(p, 6)), h('span', { class: 'tc-pp__c' }, h('small', null, 'Kondisyon'), h('b', { class: ['num', p.cond < 75 && 'warn'] }, `%${p.cond}`))) : null,
    h('div', { class: 'tc-pp__g' },
      h('label', { class: 'k-field' }, h('span', null, 'Rol'), select(roles.map((r) => ({ v: r.id, l: r.name })), s.role, (v) => { const R = sel.roles()[v]; act.setRole(slotName, v, R.duties.includes(s.duty) ? s.duty : R.duties[0]); }, { label: 'Rol' })),
      h('div', { class: 'k-field' }, h('span', null, 'Görev'), seg(role.duties.map((x) => ({ v: x, l: DUTY[x] })), s.duty, (v) => act.setDuty(slotName, v), { label: 'Görev' }))),
    h('p', { class: 'tc-role-d' }, roleText(role, s.duty)),
    h('h4', { class: 't-s mu' }, p ? 'En iyi alternatifler' : 'Bu role uygun oyuncular'),
    cands.length ? h('ul', { class: 'tc-cands' }, cands.map(({ p: c, r }) => h('li', null, h('button', { type: 'button', onclick: () => act.setSlot(slotName, c.id) }, face(c, c.club, 32), h('span', { class: 'grow tc-cands__t' }, h('b', null, c.name), h('small', { class: 'mu' }, posChip(c.pos[0], { dim: true }), `Kondisyon %${c.cond}`)), h('span', { class: 'tc-cands__fit', 'data-tip': 'Rol uyumu' }, stars(r)), starsEl(c, { size: 's' }), ovr(c, { size: 's' }), h('span', { class: 'k-link' }, 'Oynat'))))) : h('p', { class: 'mu t-s' }, 'Uygun yedek yok.'),
    p ? h('div', null, h('h4', { class: 't-s mu' }, 'Oyuncu talimatları'), h('div', { class: 'tc-pi' }, PI.filter(([k]) => (PI_G[d.g] || PI_G.CM).includes(k)).map(([k, lo, hi]) => { const v = s.pi?.[k] || 0; const opts = [lo && { v: -1, l: lo }, { v: 0, l: 'Rolüne göre' }, { v: 1, l: hi }].filter(Boolean);
      return seg(opts, v, (nv) => act.setPI(slotName, k, nv), { label: k, size: 's' }); }))) : null);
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

function tiPanel() {
  const t = tac();
  return h('div', { class: 'tc-tis' },
    TI.slice(0, 6).map(tiRow),
    h('a', { class: 'k-link', href: '#/taktik/talimat' }, 'Tüm takım talimatları', icon('right', { size: 14 })),
    assistantNote());
}
function assistantNote() {
  const f = sel.nextFixture(); if (!f) return null;
  const me = sel.me().club.id; const opp = sel.club(f.home === me ? f.away : f.home); const mgr = sel.person(opp.managerId);
  const t = tac(); const style = styleOf(mgr);
  let tip = null;
  if (/pres/i.test(style) && t.direct === 1) tip = { text: `${clubShort(opp)} önde yüksek pres yapıyor. Pas yapısını Karışık yaparsan kendi yarı sahanda top kaybı riski azalır.`, patch: { direct: 2 } };
  else if (/kontra|savunma/i.test(style) && t.line === 3) tip = { text: `${clubShort(opp)} kontra atakla oynuyor. Savunma çizgisini Normal'e çekmek arkaya atılan toplara karşı güvenli olur.`, patch: { line: 2 } };
  else if (xiProblems().some((x) => !x.soft)) tip = { text: 'İlk 11\'de forma giyemeyecek oyuncu var. Maçtan önce değiştirmen gerekiyor.', patch: null };
  else if (t.press === 3 && sel.squad().filter((p) => p.cond < 80).length > 3) tip = { text: 'Birkaç oyuncu yorgun. Yüksek pres bu kadroyla ikinci yarıda düşüş getirebilir.', patch: { press: 2 } };
  if (!tip) return null;
  const asst = sel.staff().find((x) => x.role === 'assistant');
  return h('div', { class: 'tc-asst' }, face(asst?.id || 3, sel.me().club, 40), h('div', null, h('b', null, 'Yardımcı antrenörün önerisi'), h('p', null, tip.text), tip.patch ? btn('Öneriyi uygula', { kind: 'sec', size: 's', onClick: () => { act.setTactics(tip.patch); toast('Öneri uygulandı'); } }) : null));
}

// ------------------------------------------------------------------ screens
function tacticsHead(sub) {
  const t = tac(); const xi = t.slots.map((s) => s.pid && sel.player(s.pid)).filter(Boolean);
  const str = xi.length ? Math.round(xi.reduce((a, p) => a + p.ovr, 0) / xi.length) : 0;
  const tired = xi.filter((p) => p.cond < 80).length;
  const f = sel.nextFixture(); const me = sel.me().club.id;
  return pageHead({ title: 'Taktik', sub: sub || (f ? `${sel.club(f.home === me ? f.away : f.home).name} maçı için` : 'Sezon planı'), kpis: [{ l: 'Taktik uyumu', v: `%${t.familiarity}`, tip: 'Yeni diziliş ve talimatlar antrenmanla oturur. Uyum düşükse oyuncular kararsız kalır.' }, { l: 'İlk 11 gücü', v: String(str) }, { l: 'Yorgun', v: String(tired), sub: 'oyuncu', tone: tired > 2 ? 'warn' : '' }] });
}

function tacticsMain() {
  const t = tac();
  const probs = xiProblems();
  return h('div', null, tacticsHead(),
    h('div', { class: 'tc' },
      h('div', { class: 'tc-left' },
        h('div', { class: 'tc-tools' },
          select(sel.formations().map((f) => ({ v: f, l: f })), t.formation, (v) => { act.setFormation(v); toast(`Diziliş ${v}. İlk 11 korunarak yerleştirildi.`); }, { label: 'Diziliş' }),
          btn('En iyi 11', { kind: 'sec', icon: 'bolt', onClick: async () => { const ch = sel.suggestXI(); if (!ch.length) { toast('Mevcut 11 zaten en iyisi.'); return; } if (await confirmBox({ title: 'En iyi 11 kurulsun mu?', text: `${ch.length} mevkide değişiklik yapılacak: ${ch.map((c) => sel.player(c.pid)?.name).join(', ')}.`, ok: 'Değiştir' })) { act.applyBestXI(); toast('İlk 11 güncellendi'); } } }),
          probs.length ? h('span', { class: ['tc-prob', probs.some((p) => !p.soft) && 'is-bad'], 'data-tip': probs.map((p) => p.text).join('\n') }, icon('alert', { size: 16 }), `${probs.length} uyarı`) : null),
        pitchBoard({ selectable: true }),
        h('p', { class: 'tc-hint t-xs mu' }, 'Mevkiye tıkla, sonra yedeklerden oyuncu seç. Oyuncuları sürükleyerek yer de değiştirebilirsin.'),
        benchList()),
      h('div', { class: 'tc-right k-pn' },
        h('div', { class: 'tc-tabs', role: 'tablist' },
          h('button', { role: 'tab', 'aria-selected': String(ui.panel === 'ti'), class: ui.panel === 'ti' ? 'is-on' : '', onclick: () => { ui.panel = 'ti'; refresh(); } }, 'Takım talimatları'),
          h('button', { role: 'tab', 'aria-selected': String(ui.panel === 'pl'), class: ui.panel === 'pl' ? 'is-on' : '', disabled: !ui.slot, onclick: () => { ui.panel = 'pl'; refresh(); } }, ui.slot ? `Rol: ${sel.roles()[t.slots.find((s) => s.slot === ui.slot)?.role]?.name || ''}` : 'Oyuncu rolü'),
          h('a', { href: '#/taktik/duran' }, 'Duran toplar')),
        h('div', { class: 'tc-right__b' }, ui.panel === 'pl' && ui.slot ? playerPanel(ui.slot) : tiPanel()))));
}

function instructions() {
  const t = tac();
  return h('div', null, tacticsHead('Her ayarın bir kazancı ve bir bedeli var'),
    h('div', { class: 'k-grid2' },
      panel('Top bizdeyken', {}, h('div', { class: 'tc-tis' }, TI.filter((x) => ['mentality', 'direct', 'tempo', 'width', 'cross', 'shoot', 'dribble'].includes(x.k)).map(tiRow),
        h('div', { class: 'tc-ti' }, h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, 'Hücum yönü'), h('small', null, 'Atakların ağırlıklı geliştiği taraf')), seg(FOCUS, t.focus, (v) => act.setTactics({ focus: v }), { label: 'Hücum yönü', size: 'wide' })),
        h('div', { class: 'tc-ti' }, h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, 'Orta tipi'), h('small', null, 'Forvetlerine göre seç')), seg(CROSS_T, t.crossType, (v) => act.setTactics({ crossType: v }), { label: 'Orta tipi', size: 'wide' })))),
      h('div', { class: 'tc-col' },
        panel('Top rakipteyken', {}, h('div', { class: 'tc-tis' }, TI.filter((x) => ['press', 'engage', 'line', 'dwidth', 'tackle'].includes(x.k)).map(tiRow),
          h('div', { class: 'tc-ti' }, h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, 'Markaj'), h('small', null, 'Alan savunması mı, adam adama mı')), seg(MARKING, t.marking, (v) => act.setTactics({ marking: v }), { label: 'Markaj', size: 'wide' })))),
        panel('Geçişler ve maç yönetimi', {}, h('div', { class: 'tc-flags' }, FLAGS.map((f) => h('div', { class: 'tc-flag' }, toggle(f.n, !!t[f.k], (v) => act.setTactics({ [f.k]: v })), h('p', { class: 'tc-fx__p' }, h('i', null, '+'), f.p), h('p', { class: 'tc-fx__m' }, h('i', null, '−'), f.c))),
          tiRow(TI.find((x) => x.k === 'waste')))))));
}

function setPieces() {
  const t = tac(); const sq = sel.squad().filter((p) => !p.inj);
  const xi = t.slots.map((s) => s.pid).filter(Boolean);
  const best = (k) => sq.filter((p) => xi.includes(p.id)).sort((a, b) => (b.at[k] || 0) - (a.at[k] || 0));
  const takerRow = (k, label, a) => {
    const list = best(a); const cur = t.takers?.[k];
    const curP = cur ? sel.player(cur) : null;
    return h('div', { class: 'tc-taker' }, h('div', null, h('b', null, label), h('small', null, curP ? `${ATTR[a]}: ${curP.at[a]}` : 'Seçilmedi: maçta en iyi uygun oyuncu kullanılır')),
      select([{ v: '', l: 'Otomatik' }, ...list.map((p) => ({ v: String(p.id), l: `${p.name} (${ATTR[a]} ${p.at[a]})` }))], cur ? String(cur) : '', (v) => act.setTaker(k, v ? +v : null), { label }));
  };
  const routine = (k, label, opts, d) => h('div', { class: 'tc-ti' }, h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, label), h('small', null, d)), seg(opts, t.routines?.[k] || opts[0].v, (v) => act.setRoutine(k, v), { label, size: 'wide' }));
  return h('div', null, tacticsHead('Kornerler, serbest vuruşlar ve kullanıcılar'),
    h('div', { class: 'k-grid2' },
      panel('Kullanıcılar', { sub: 'Sadece ilk 11\'deki oyuncular listelenir' }, h('div', { class: 'tc-takers' }, takerRow('captain', 'Kaptan', 'ldr'), takerRow('pen', 'Penaltı', 'pen'), takerRow('fk', 'Serbest vuruş', 'fk'), takerRow('corner', 'Korner', 'cor'))),
      panel('Rutinler', {}, h('div', { class: 'tc-tis' },
        routine('corner', 'Korner', [{ v: 'near', l: 'Ön direk' }, { v: 'far', l: 'Arka direk' }, { v: 'short', l: 'Kısa' }, { v: 'edge', l: 'Ceza sahası dışı' }], 'Topun gönderileceği bölge'),
        routine('fk', 'Serbest vuruş', [{ v: 'auto', l: 'Duruma göre' }, { v: 'shoot', l: 'Doğrudan şut' }, { v: 'cross', l: 'Ceza sahasına' }, { v: 'short', l: 'Kısa' }], 'Kaleye yakın vuruşlarda'),
        routine('throw', 'Taç', [{ v: 'short', l: 'Kısa' }, { v: 'long', l: 'Uzun taç' }], 'Rakip yarı sahada'),
        h('div', { class: 'tc-ti' }, h('div', { class: 'tc-ti__h' }, h('h3', { class: 't-h' }, 'Duran topta savunma'), h('small', null, 'Rakip kornerlerinde')), seg([{ v: 'zonal', l: 'Alan' }, { v: 'mixed', l: 'Karışık' }, { v: 'man', l: 'Adam adama' }], t.setDef || 'mixed', (v) => act.setTactics({ setDef: v }), { label: 'Duran topta savunma', size: 'wide' }))))));
}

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

register({ id: 'tactics', path: 'taktik', section: 'tactics', title: 'Taktik', onboarding: 'tactics', render: tacticsMain });
register({ id: 'tactics-ti', path: 'taktik/talimat', section: 'tactics', title: 'Talimatlar', render: instructions });
register({ id: 'tactics-sp', path: 'taktik/duran', section: 'tactics', title: 'Duran toplar', render: setPieces });
register({ id: 'tactics-opp', path: 'taktik/rakip', section: 'tactics', title: 'Rakip analizi', render: opposition });

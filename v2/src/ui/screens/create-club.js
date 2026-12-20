// "Kendi takımını kur": the new-career wizard's own-club designer (identity, crest and kit, stadium, club situation,
// league place). Opened from the wizard's club step (start.js) once the world is built; the club replaces a club of the
// chosen league (game/own-club.js does the work through act.createOwnClub).
import { h, mount, icon, btn, crest, field, seg } from '../ds/ui.js';
import { toast } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { flag } from '../ds/flags.js';
import { sel, act, meta } from '../port.js';
import { busy } from '../app.js';
import { register, go } from '../router.js';
import { kitSvg as kitSvgStr, kitSets } from '../ds/kitsvg.js';

let cssDone = false;
function css() { if (cssDone || typeof document === 'undefined') return; cssDone = true; if (!document.querySelector('link[data-fm-create]')) document.head.append(h('link', { rel: 'stylesheet', href: 'src/ui/css/fm-create.css', 'data-fm-create': '' })); }

const STEPS = ['Lig ve yer', 'Kimlik', 'Arma ve forma', 'Stadyum', 'Kulübün durumu', 'Kuruluş'];
/** Wizard state (module-level, survives re-renders). */
const CC = { step: 0, country: null, compId: null, replaceId: null, spec: null, kitSide: 'home', manager: () => ({}), onDone: () => {}, busy: false };
/** Identity fields kept when the league or the club to replace changes. */
const IDENTITY = ['name', 'abbr', 'city', 'founded', 'nickname', 'colors', 'crest', 'kits'];
let touchedId = { city: false, stadium: false };

/** Can the current port found a club? */
export const canCreateClub = () => meta.kind === 'game' && typeof act.createOwnClub === 'function' && typeof sel.ownClubBounds === 'function';
/**
 * Open the designer. o.manager: () => wizard manager values; o.onDone: called after the club is founded and signed.
 * @param {{manager:()=>any, onDone:()=>void, country?:string}} o
 */
export function openCreateClub(o) {
  CC.manager = o.manager || (() => ({})); CC.onDone = o.onDone || (() => {});
  if (!CC.spec) { CC.step = 0; CC.country = o.country || null; }
  go('#/kulup-kur');
}
/** Forget the designer's state (new career, or done). */
export function resetCreateClub() { CC.step = 0; CC.country = null; CC.compId = null; CC.replaceId = null; CC.spec = null; CC.kitSide = 'home'; touchedId = { city: false, stadium: false }; }

const V = () => sel.ownClubVocab();
const B = () => (CC.compId != null ? sel.ownClubBounds(CC.compId) : null);

/** Fresh spec for the chosen league place, keeping what the user already designed. */
function respec() {
  if (CC.compId == null || CC.replaceId == null) return;
  const d = sel.ownClubDefault(CC.compId, CC.replaceId, CC.spec?.situation || 'average');
  if (!d) return;
  if (CC.spec) {
    for (const k of IDENTITY) d[k] = CC.spec[k];
    if (!touchedId.city) d.city = sel.club(CC.replaceId)?.city || d.city;
    d.stadium = { ...d.stadium, ...CC.spec.stadium, seats: d.stadium.seats };
    if (!touchedId.stadium) d.stadium.name = `${d.city} Arena`;
  }
  CC.spec = d;
}

// ------------------------------------------------------------------------------------------ drawing helpers
/** Club-like object for the crest and kit generators (they read club.design). */
const designClub = (s) => ({ name: s.name || 'Yeni Kulüp', abbr: s.abbr || 'YNK', short: s.name, colors: s.colors, founded: s.founded, city: s.city,
  design: { crest: { ...s.crest, colors: s.colors, initials: s.abbr, year: s.founded, ...(s.crest.text ? {} : { text: undefined }) }, kits: s.kits } });
const svgOf = (str) => { const t = document.createElement('template'); t.innerHTML = str; return t.content.firstElementChild; };
/** One strip of the designed club (home/away), drawn by the kit generator with the crest on the chest. */
function kitPic(s, side, size, override = null) {
  const club = designClub(s);
  if (override) club.design = { ...club.design, kits: { ...club.design.kits, [side]: { ...club.design.kits[side], ...override } } };
  const k = kitSets(club)[side];
  const el = svgOf(kitSvgStr(k, { crest: club, size }));
  el?.classList?.add('cc-kit');
  return el;
}

const money = (v) => fmt.money(v);
const wage = (v) => fmt.wage(v);
/** Slider row: label, live value, league range. Updates the spec on input, the preview on change. */
function slider(label, value, range, step, show, onInput, o = {}) {
  const out = h('b', { class: 'cc-sl__v num' }, show(value));
  const inp = h('input', { type: 'range', class: 'cc-sl__in', min: range[0], max: range[1], step, value: String(value), 'aria-label': label, 'data-test': o.test || null,
    oninput: (e) => { const v = +e.target.value; out.textContent = show(v); onInput(v); }, onchange: () => pv() });
  return h('div', { class: 'cc-sl' }, h('div', { class: 'cc-sl__h' }, h('span', null, label), out), inp,
    h('div', { class: 'cc-sl__r' }, h('small', null, show(range[0])), o.hint ? h('small', { class: 'cc-sl__hint' }, o.hint) : null, h('small', null, show(range[1]))));
}
const stepOf = (r, n = 200) => { const raw = Math.max(1, (r[1] - r[0]) / n); const p = Math.pow(10, Math.floor(Math.log10(raw))); return Math.ceil(raw / p) * p; };
function choice(list, value, onPick, cls = '') {
  return h('div', { class: ['wz-choices', cls], role: 'radiogroup' }, list.map(([v, t, d]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'is-on' : '', onclick: () => onPick(v) }, h('b', null, t), d && typeof d === 'string' ? h('small', null, d) : null)));
}
function colorIn(label, value, onPick) {
  return h('label', { class: 'cc-col' }, h('input', { type: 'color', value, 'aria-label': label, oninput: (e) => { onPick(e.target.value.toUpperCase(), false); }, onchange: (e) => onPick(e.target.value.toUpperCase(), true) }),
    h('span', null, h('small', null, label), h('b', { class: 'num' }, value)));
}

// ------------------------------------------------------------------------------------------ screen
let root = null, form = null, side = null;
function screen() {
  css();
  if (!canCreateClub() || !sel.active?.()) { setTimeout(() => go('#/yeni'), 0); return h('div'); }
  root = h('div', { class: 'wz cc' });
  draw();
  return root;
}
function draw() {
  if (!root) return;
  form = h('section', { class: 'wz-form cc-form' });
  side = h('aside', { class: 'cc-pv', 'aria-label': 'Kulüp önizlemesi' });
  mount(root, h('header', { class: 'wz-top' },
    h('a', { class: 'k-btn k-btn--quiet', href: '#/yeni' }, icon('back', { size: 18 }), h('span', null, 'Sihirbaz')),
    h('ol', { class: 'wz-steps', 'aria-label': 'Adımlar' }, STEPS.map((t, i) => h('li', { class: [i === CC.step && 'is-on', i < CC.step && 'is-done'], 'aria-current': i === CC.step ? 'step' : null },
      h('button', { type: 'button', disabled: i > CC.step && !(CC.spec && i <= 5), onclick: () => { if (i > 0 && !CC.spec) return; CC.step = i; draw(); window.scrollTo(0, 0); } }, h('span', { class: 'num' }, i < CC.step ? '✓' : i + 1), h('b', null, t)))))),
  h('div', { class: 'wz-body cc-body' }, form, side));
  mount(form, body());
  pv();
}
/** Re-draw the live preview only (keeps focus in the form's inputs). */
function pv() { if (side && CC.spec) mount(side, preview()); else if (side) mount(side, h('div', { class: 'cc-pv__e' }, crest(null, 96), h('p', null, 'Lig ve yerine geçeceğin kulübü seçtiğinde kulübün burada şekillenir.'))); }

function nav(canNext = true, reason = '', label = 'Sonraki adım') {
  return h('div', { class: 'wz-nav' }, CC.step > 0 && btn('Geri', { kind: 'ghost', onClick: () => { CC.step--; draw(); window.scrollTo(0, 0); } }), h('span', { class: 'grow' }),
    !canNext && reason ? h('span', { class: 'wz-why' }, reason) : null,
    btn(label, { kind: 'pri', iconRight: 'next', disabled: !canNext, onClick: () => { CC.step++; draw(); window.scrollTo(0, 0); }, attrs: { 'data-test': 'cc-next' } }));
}

function body() {
  const s = CC.spec;
  if (CC.step === 0) return stepLeague();
  if (!s) { CC.step = 0; return stepLeague(); }
  if (CC.step === 1) return stepIdentity(s);
  if (CC.step === 2) return stepDesign(s);
  if (CC.step === 3) return stepStadium(s);
  if (CC.step === 4) return stepSituation(s);
  return stepFound(s);
}

// ---- step 0: country, league, the club to replace
function stepLeague() {
  const W = sel.world();
  const leagues = sel.ownClubLeagues();
  const by = new Map(); for (const l of leagues) { if (!by.has(l.country)) by.set(l.country, []); by.get(l.country).push(l); }
  const cname = (k) => W.countries[k]?.name || k;
  const keys = [...by.keys()].sort((a, b) => (a === 'TR' ? -1 : b === 'TR' ? 1 : (W.countries[b]?.rep || 0) - (W.countries[a]?.rep || 0) || cname(a).localeCompare(cname(b), 'tr')));
  if (!CC.country || !by.has(CC.country)) CC.country = keys[0];
  const ls = by.get(CC.country).slice().sort((a, b) => a.tier - b.tier);
  const pickLeague = (id) => { CC.compId = id; CC.replaceId = null; draw(); };
  const b = B();
  const comp = CC.compId != null ? leagues.find((l) => l.id === CC.compId) : null;
  return [h('h1', { class: 't-d2' }, 'Kulübün hangi ligde doğacak?'),
    h('p', { class: 'wz-lede' }, 'Bir ülke ve lig seç, sonra o ligden çekilecek kulübü belirle. Senin kulübün onun yerini alır: fikstürü, lig sırası, kupa kurası ve varsa Avrupa bileti seninle devam eder.'),
    h('div', { class: 'wz-lg2' },
      h('div', { class: 'wz-lg2__c', role: 'listbox', 'aria-label': 'Ülke' }, keys.map((k) => h('button', { type: 'button', role: 'option', 'aria-selected': String(k === CC.country), class: ['wz-cty', k === CC.country && 'is-on'], onclick: () => { CC.country = k; CC.compId = null; CC.replaceId = null; draw(); } },
        flag(k, 22), h('span', { class: 'ell' }, cname(k)), h('small', null, `${by.get(k).length} lig`)))),
      h('div', { class: 'wz-lg2__l' }, h('h3', null, flag(CC.country, 26), cname(CC.country)),
        ls.map((l) => h('button', { type: 'button', class: ['wz-tier', l.id === CC.compId && 'is-on'], 'aria-pressed': String(l.id === CC.compId), 'data-test': `cc-league-${l.id}`, onclick: () => pickLeague(l.id) },
          h('span', { class: 'wz-tier__n' }, String(l.tier)), h('span', { class: 'ell' }, h('b', { class: 'ell' }, l.name), h('small', null, `${l.tier}. kademe, ${l.teams} kulüp`)))))),
    comp && b ? [h('h2', { class: 't-h wz-sub' }, `${comp.name}: hangi kulübün yerine?`),
      h('p', { class: 'cc-note' }, 'Seçtiğin kulüp ligden çekilir. Oyuncuları serbest kalır, teknik ekibi dağılır; kiralık oyuncular kulüplerine döner.'),
      h('div', { class: 'wz-clubs cc-clubs' }, b.clubs.slice().sort((x, y) => y.rep - x.rep).map((c) => h('button', { type: 'button', class: ['wz-club', CC.replaceId === c.id && 'is-on'], 'aria-pressed': String(CC.replaceId === c.id), 'data-test': 'cc-replace',
        onclick: () => { CC.replaceId = c.id; respec(); draw(); } },
        crest(c, 36), h('span', { class: 'ell' }, h('b', { class: 'ell' }, c.name), h('small', null, [c.city, c.seats ? `${fmt.int(c.seats)} koltuk` : ''].filter(Boolean).join(', '))),
        h('span', { class: 'wz-club__x' }, h('small', null, 'Güç'), h('b', { class: 'num' }, String(Math.round(c.level / 2))), c.inEurope ? h('small', { class: 'cc-eu' }, 'Avrupa’da') : null))))] : null,
    nav(CC.replaceId != null && !!CC.spec, 'Bir lig ve yerine geçeceğin kulübü seç')];
}

// ---- step 1: identity
function stepIdentity(s) {
  const b = B(); const v = V();
  const txt = (label, key, o = {}) => field(label, h('input', { class: 'k-in', value: String(s[key] ?? ''), maxLength: o.max || 32, placeholder: o.ph || '', autocomplete: 'off', 'aria-label': label, 'data-test': `cc-${key}`, list: o.list || null, inputmode: o.mode || null,
    oninput: (e) => { let x = e.target.value; if (o.up) { x = x.toLocaleUpperCase('tr').slice(0, 3); e.target.value = x; } s[key] = o.num ? +x : x; if (key === 'city') touchedId.city = true; if (key === 'name' && !s.abbrTouched) { s.abbr = autoAbbr(x); const a = form.querySelector('[data-test=cc-abbr]'); if (a) a.value = s.abbr; } if (key === 'abbr') s.abbrTouched = true; pv(); syncNext(); } }), o.hint);
  const cities = h('datalist', { id: 'cc-cities' }, (b?.cities || []).map((c) => h('option', { value: c })));
  const setColors = (cols) => { s.colors = cols.slice(); s.kits.home = { ...s.kits.home, c1: cols[0], c2: cols[1], trim: cols[1], shorts: cols[1], socks: cols[0] }; const p = pale(cols); s.kits.away = { ...s.kits.away, c1: p, c2: cols[0], trim: cols[0], shorts: p, socks: p }; draw(); };
  return [h('h1', { class: 't-d2' }, 'Kulübün kimliği'), h('p', { class: 'wz-lede' }, 'Adı, şehri, kuruluş yılı ve renkleri. Taraftar seni bu renklerle tanıyacak.'),
    h('div', { class: 'wz-grid' },
      txt('Kulüp adı', 'name', { ph: 'Örn. Kuzey Yıldızı Spor', hint: 'En az üç harf.' }),
      txt('Kısa ad (3 harf)', 'abbr', { max: 3, up: true, hint: 'Skor tabelasında görünür.' }),
      txt('Şehir', 'city', { list: 'cc-cities', hint: 'Aynı şehirdeki kulüpler rakibin olur.' }),
      txt('Kuruluş yılı', 'founded', { max: 4, num: true, mode: 'numeric' }),
      txt('Lakap', 'nickname', { ph: 'Örn. Kartallar', hint: 'İsteğe bağlı.' })), cities,
    h('h2', { class: 't-h wz-sub' }, 'Renkler'),
    h('div', { class: 'cc-presets', role: 'radiogroup', 'aria-label': 'Hazır renkler' }, v.COLOR_PRESETS.map(([n, a, c, d]) => { const on = s.colors[0] === a && s.colors[1] === c;
      return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: ['cc-preset', on && 'is-on'], onclick: () => setColors([a, c, d]) }, h('span', { class: 'cc-preset__sw' }, h('i', { style: { background: a } }), h('i', { style: { background: c } }), h('i', { style: { background: d } })), h('small', null, n)); })),
    h('div', { class: 'cc-cols' },
      colorIn('Ana renk', s.colors[0], (x, done) => { s.colors[0] = x; if (done) setColors(s.colors); else pv(); }),
      colorIn('İkinci renk', s.colors[1], (x, done) => { s.colors[1] = x; if (done) setColors(s.colors); else pv(); }),
      colorIn('Vurgu rengi', s.colors[2], (x, done) => { s.colors[2] = x; if (done) draw(); else pv(); })),
    nav(identityOk(s), 'Ad en az üç harf, kısa ad üç harf olmalı')];
}
const identityOk = (s) => String(s.name || '').trim().length >= 3 && String(s.abbr || '').length === 3;
function syncNext() { const b = root?.querySelector('[data-test=cc-next]'); if (b && CC.step === 1) b.disabled = !identityOk(CC.spec); }
function autoAbbr(name) {
  const w = String(name).trim().split(/\s+/).filter((x) => x.length > 1);
  const a = w.length >= 2 ? w[0].slice(0, 2) + w[1][0] : (w[0] || '').slice(0, 3);
  return a.toLocaleUpperCase('tr').replace(/[^A-ZÇĞİÖŞÜ]/g, '').padEnd(3, 'K').slice(0, 3);
}
/** Away shirt: white, or a dark shirt when the club already wears white. */
function pale(cols) { const l = (x) => { const n = parseInt(x.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }; return l(cols[0]) > 0.8 || l(cols[1]) > 0.8 && l(cols[0]) > 0.6 ? '#1A1D24' : '#F4F4F2'; }

// ---- step 2: crest and kits
const COLLAR_TR = { round: 'Yuvarlak', v: 'V yaka', polo: 'Polo', wrap: 'Kruvaze', mandarin: 'Hakim yaka', crew: 'Bisiklet' };
function stepDesign(s) {
  const v = V(); const C = v.CREST; const K = v.KITS; const L = (x) => C.labels[x] || K.labels[x] || x;
  const th = (items, cur, onPick, render, label, cls = '') => h('div', { class: ['cc-th', cls], role: 'radiogroup', 'aria-label': label }, items.map((k) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === cur), 'aria-label': L(k), class: k === cur ? 'is-on' : '', onclick: () => onPick(k) }, render(k), h('span', null, L(k)))));
  const dc = designClub(s);
  const withCrest = (patch) => ({ ...dc, design: { ...dc.design, crest: { ...dc.design.crest, ...patch } } });
  const setC = (patch) => { Object.assign(s.crest, patch); if (patch.symbol === 'none') s.crest.layout = 'monogram'; draw(); };
  const side = CC.kitSide; const k = s.kits[side];
  const setK = (patch) => { s.kits[side] = { ...k, ...patch }; draw(); };
  const clubCols = [...new Set([...s.colors, '#F4F4F2', '#14161A'].map((c) => String(c).toUpperCase()))];
  const kitCol = (label, key) => h('div', { class: 'cc-kc' }, h('small', null, label),
    h('div', { class: 'cc-kc__row' }, clubCols.map((c) => h('button', { type: 'button', class: ['cc-dot', String(k[key] || '').toUpperCase() === c && 'is-on'], style: { background: c }, 'aria-label': `${label}: ${c}`, onclick: () => setK({ [key]: c }) })),
      h('input', { type: 'color', value: k[key] || '#FFFFFF', 'aria-label': `${label} (özel)`, onchange: (e) => setK({ [key]: e.target.value.toUpperCase() }) })));
  const cuffName = (x) => (x === 'band' ? 'Bantlı manşet' : x === 'double' ? 'Çift şerit' : 'Düz manşet');
  return [h('h1', { class: 't-d2' }, 'Arma ve forma'), h('p', { class: 'wz-lede' }, 'Armanın biçimini, bölünüşünü, sembolünü ve çerçevesini seç; iç saha ve deplasman formalarını tasarla.'),
    h('div', { class: 'cc-crestbox' }, h('div', { class: 'cc-crestbox__pv' }, crest(dc, 148)),
      h('div', { class: 'cc-crestbox__o' },
        field('Armadaki yazı', h('input', { class: 'k-in', value: s.crest.text || '', maxLength: 24, placeholder: String(s.name || '').toLocaleUpperCase('tr'), 'aria-label': 'Armadaki yazı',
          onchange: (e) => { s.crest.text = e.target.value.trim(); draw(); } }), 'Boş bırakırsan kulüp adı yazılır.'),
        h('div', { class: 'cc-row' }, h('span', { class: 'wz-lrow__l' }, 'Yıldız'), seg([0, 1, 2, 3, 4, 5].map((n) => ({ v: n, l: String(n) })), s.crest.stars, (x) => setC({ stars: x }), { label: 'Yıldız' })),
        h('div', { class: 'cc-row' }, h('span', { class: 'wz-lrow__l' }, 'Çerçeve'), seg(C.rims.map((x) => ({ v: x, l: L(x) })), s.crest.rim, (x) => setC({ rim: x }), { label: 'Çerçeve' })))),
    h('h2', { class: 't-h wz-sub' }, 'Arma biçimi'),
    th(C.shapes, s.crest.shape, (x) => setC({ shape: x }), (x) => crest(withCrest({ shape: x }), 56), 'Arma biçimi'),
    h('h2', { class: 't-h wz-sub' }, 'Bölünüş'),
    th(C.divisions, s.crest.division, (x) => setC({ division: x }), (x) => crest(withCrest({ division: x }), 56), 'Bölünüş'),
    h('h2', { class: 't-h wz-sub' }, 'Sembol'),
    th(C.symbols, s.crest.symbol, (x) => setC({ symbol: x }), (x) => crest(withCrest({ symbol: x, layout: x === 'none' ? 'monogram' : s.crest.layout === 'monogram' ? 'emblem' : s.crest.layout }), 56), 'Sembol'),
    h('h2', { class: 't-h wz-sub' }, 'Yerleşim'),
    th(C.layouts, s.crest.layout, (x) => setC({ layout: x, ...(x !== 'monogram' && s.crest.symbol === 'none' ? { symbol: 'star' } : {}) }), (x) => crest(withCrest({ layout: x, ...(x !== 'monogram' && s.crest.symbol === 'none' ? { symbol: 'star' } : {}) }), 56), 'Yerleşim'),
    h('h2', { class: 't-h wz-sub' }, 'Formalar'),
    seg([{ v: 'home', l: 'İç saha' }, { v: 'away', l: 'Deplasman' }], side, (x) => { CC.kitSide = x; draw(); }, { label: 'Forma' }),
    h('div', { class: 'cc-kitbox' }, h('div', { class: 'cc-kitbox__pv' }, kitPic(s, side, 150)),
      h('div', { class: 'cc-kitbox__o' },
        h('span', { class: 'wz-lrow__l' }, 'Desen'),
        th(K.patterns, k.pattern, (x) => setK({ pattern: x }), (x) => kitPic(s, side, 48, { pattern: x }), 'Desen', 'cc-th--kit'),
        kitCol('Forma rengi', 'c1'), kitCol('Desen rengi', 'c2'), kitCol('Yaka ve manşet', 'trim'), kitCol('Şort', 'shorts'), kitCol('Tozluk', 'socks'),
        h('span', { class: 'wz-lrow__l' }, 'Yaka'), seg(K.collars.map((x) => ({ v: x, l: COLLAR_TR[x] || L(x) })), k.collar, (x) => setK({ collar: x }), { label: 'Yaka' }),
        h('span', { class: 'wz-lrow__l' }, 'Manşet'), seg(K.cuffs.map((x) => ({ v: x, l: cuffName(x) })), k.cuff, (x) => setK({ cuff: x }), { label: 'Manşet' }))),
    nav()];
}

// ---- step 3: stadium and facilities
function stepStadium(s) {
  const b = B(); const v = V(); const st = s.stadium;
  return [h('h1', { class: 't-d2' }, 'Stadyum ve tesisler'), h('p', { class: 'wz-lede' }, `Kapasite ${b.name} kulüplerinin aralığında kalır; tesis seviyeleri de ligin gerçekçi sınırları içinde.`),
    h('div', { class: 'wz-grid' }, field('Stadyum adı', h('input', { class: 'k-in', value: st.name, maxLength: 40, 'aria-label': 'Stadyum adı', 'data-test': 'cc-stadium', oninput: (e) => { st.name = e.target.value; touchedId.stadium = true; pv(); } }))),
    slider('Kapasite', st.seats, b.seats, 100, (x) => `${fmt.int(x)} koltuk`, (x) => { st.seats = x; }, { hint: 'Ligdeki en küçük ve en büyük stadın biraz ötesi', test: 'cc-seats' }),
    h('h2', { class: 't-h wz-sub' }, 'Stadyum tipi'), choice(v.STADIUM_KINDS, st.kind, (x) => { st.kind = x; draw(); }, 'wz-choices--s'),
    h('h2', { class: 't-h wz-sub' }, 'Çatı'), choice(v.STADIUM_ROOFS, st.roof, (x) => { st.roof = x; draw(); }, 'wz-choices--s'),
    h('h2', { class: 't-h wz-sub' }, 'Zemin'), choice(v.PITCHES.map(([x, l]) => [x, l]), st.pitch, (x) => { st.pitch = x; draw(); }, 'wz-choices--s'),
    h('div', { class: 'cc-row' }, h('span', { class: 'wz-lrow__l' }, 'Stadyumun sahibi'), seg([{ v: true, l: 'Kulüp' }, { v: false, l: 'Belediye (kira)' }], st.owned !== false, (x) => { st.owned = x; draw(); }, { label: 'Stadyumun sahibi' })),
    h('h2', { class: 't-h wz-sub' }, 'Tesisler'),
    slider('Antrenman tesisleri', s.train, b.train, 1, (x) => `${x}/20`, (x) => { s.train = x; }),
    slider('Altyapı tesisleri', s.youth, b.youth, 1, (x) => `${x}/20`, (x) => { s.youth = x; }, { hint: 'Altyapı kadrosunun büyüklüğünü ve gençlerin kalitesini etkiler' }),
    nav()];
}

// ---- step 4: situation preset and fine control
function stepSituation(s) {
  const b = B(); const v = V();
  const applySit = (k) => { const x = sel.ownClubSituation(CC.compId, k); if (x) Object.assign(s, x); draw(); };
  const fansMax = Math.min(b.fans[1], Math.round(s.stadium.seats * 1.1));
  return [h('h1', { class: 't-d2' }, 'Kulübün durumu'), h('p', { class: 'wz-lede' }, 'Hayalindeki kulübün hikâyesini seç, sonra ayarları ince ayarla. Bütün değerler bu ligin kulüplerinin gerçek aralığında kalır.'),
    h('div', { class: 'cc-sits', role: 'radiogroup', 'aria-label': 'Kulübün hikâyesi' }, v.SITUATIONS.map((x) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(s.situation === x.k), class: ['cc-sit', s.situation === x.k && 'is-on'], 'data-test': `cc-sit-${x.k}`, onclick: () => applySit(x.k) },
      h('b', null, x.name), h('small', null, x.text)))),
    h('h2', { class: 't-h wz-sub' }, 'Kadro gücü'),
    choice([-2, -1, 0, 1, 2].map((n) => [n, v.STRENGTH_LABEL[n], n > 0 ? `+${n} kademe` : n < 0 ? `${n} kademe` : 'Ligin ortası']), s.strength, (x) => { s.strength = x; draw(); }, 'wz-choices--s cc-str'),
    h('p', { class: 'cc-note' }, 'Kadro, gerçek olmayan oyunculardan ligin ortalamasına göre üretilir; seçtiğin seviye ilk on birin gücünü belirler.'),
    h('h2', { class: 't-h wz-sub' }, 'Para'),
    slider('Transfer bütçesi', s.transferBudget, b.tb, stepOf(b.tb), money, (x) => { s.transferBudget = x; }, { test: 'cc-tb' }),
    slider('Haftalık maaş bütçesi', s.wageBudget, b.wb, stepOf(b.wb), wage, (x) => { s.wageBudget = x; }, { hint: 'Kadronun maaşları bu bütçeye göre belirlenir' }),
    slider('Kasadaki para', s.balance, b.cash, stepOf(b.cash), money, (x) => { s.balance = x; }),
    slider('Uzun vadeli borç', s.debt, b.debt, stepOf(b.debt), money, (x) => { s.debt = x; }, { hint: 'Her ay faiz ve taksit öder' }),
    h('h2', { class: 't-h wz-sub' }, 'Kulübün büyüklüğü'),
    slider('İtibar', s.rep, b.rep, 1, (x) => String(x), (x) => { s.rep = x; }, { hint: 'Gelirleri, oyuncu ilgisini ve sponsorları etkiler' }),
    slider('Taraftar (maç başı)', Math.min(s.fans, fansMax), [b.fans[0], Math.max(b.fans[0] + 100, fansMax)], 100, (x) => fmt.int(x), (x) => { s.fans = x; }, { hint: 'Stadyum kapasitesiyle sınırlı' }),
    h('h2', { class: 't-h wz-sub' }, 'Yönetimin beklentisi'),
    choice(b.expect.map((k) => [k, v.EXPECT_TR[k]]), s.expect, (x) => { s.expect = x; draw(); }, 'wz-choices--s'),
    nav()];
}

// ---- step 5: summary and founding
function stepFound(s) {
  const b = B(); const v = V();
  const old = b.clubs.find((c) => c.id === s.replaceId);
  const chk = sel.ownClubCheck(s);
  const errs = chk.errors || [];
  const sit = v.SITUATIONS.find((x) => x.k === s.situation);
  const rows = [['Kulüp', s.name], ['Kısa ad', s.abbr], ['Şehir', s.city], ['Kuruluş', String(s.founded)], ['Lakap', s.nickname || '–'], ['Lig', b.name],
    ['Yerine geçtiği kulüp', old?.name || '–'], ['Stadyum', `${s.stadium.name}, ${fmt.int(s.stadium.seats)} koltuk`], ['Durum', sit?.name || '–'], ['Kadro gücü', v.STRENGTH_LABEL[s.strength]],
    ['Transfer bütçesi', money(s.transferBudget)], ['Maaş bütçesi', wage(s.wageBudget)], ['Kasa', money(s.balance)], ['Borç', money(s.debt)], ['Beklenti', v.EXPECT_TR[s.expect]]];
  return [h('h1', { class: 't-d2' }, 'Kuruluş belgesi'), h('p', { class: 'wz-lede' }, `${old?.name || 'Seçtiğin kulüp'} ligden çekilecek; ${s.name} onun fikstürüyle sezona başlayacak. Kadron gerçek olmayan oyunculardan kurulur.`),
    h('dl', { class: 'wz-sum' }, rows.map(([a, x]) => h('div', null, h('dt', null, a), h('dd', null, x)))),
    errs.length ? h('ul', { class: 'cc-errs' }, errs.map((e) => h('li', null, icon('alert', { size: 16 }), e))) : null,
    h('div', { class: 'wz-nav' }, btn('Geri', { kind: 'ghost', onClick: () => { CC.step--; draw(); } }), h('span', { class: 'grow' }),
      btn('Kulübü kur ve başla', { kind: 'pri', size: 'l', icon: 'check', disabled: errs.length > 0 || CC.busy, attrs: { 'data-test': 'cc-found' }, onClick: async (e) => {
        const bt = /** @type {HTMLButtonElement} */ (e.currentTarget); bt.disabled = true; CC.busy = true;
        let r = null;
        try { r = await busy('Kulüp kuruluyor', () => act.createOwnClub(s, CC.manager())); } finally { CC.busy = false; }
        if (!r || r.ok === false) { toast(r?.msg || 'Kulüp kurulamadı', { tone: 'warn' }); bt.disabled = false; return; }
        for (const n of r.notes || []) toast(n);
        CC.onDone(); resetCreateClub(); go('#/merkez');
      } }))];
}

// ---- live preview
function preview() {
  const s = CC.spec; const b = B(); const v = V();
  const old = b?.clubs.find((c) => c.id === s.replaceId);
  return h('div', { class: 'cc-pv__in', style: { '--cc1': s.colors[0], '--cc2': s.colors[1], '--cc3': s.colors[2] } },
    h('div', { class: 'cc-pv__band' }, crest(designClub(s), 112),
      h('div', { class: 'cc-pv__id' }, h('small', null, s.nickname ? `“${s.nickname}”` : 'Yeni kulüp'), h('b', { class: 'cc-pv__n' }, s.name || 'Kulüp adı'),
        h('span', null, [s.city, s.founded ? `kuruluş ${s.founded}` : ''].filter(Boolean).join(', ')))),
    h('div', { class: 'cc-pv__kits' }, h('figure', null, kitPic(s, 'home', 84), h('figcaption', null, 'İç saha')), h('figure', null, kitPic(s, 'away', 84), h('figcaption', null, 'Deplasman'))),
    h('dl', { class: 'cc-pv__dl' },
      [['Lig', b ? b.name : '–'], ['Yerine', old ? old.name : '–'], ['Stadyum', `${s.stadium.name || '–'} (${fmt.int(s.stadium.seats)})`], ['Durum', v.SITUATIONS.find((x) => x.k === s.situation)?.name || '–'],
        ['Transfer', money(s.transferBudget)], ['Maaş', wage(s.wageBudget)]].map(([a, x]) => h('div', null, h('dt', null, a), h('dd', { class: 'ell' }, x)))));
}

register({ id: 'create-club', path: 'kulup-kur', section: '', title: 'Kendi takımını kur', render: screen, needsWorld: false, noShell: true });

// New-career wizard: seven steps (Dünya, Kimlik, Görünüm, Geçmiş, Tarz, Kulüp, Özet) with a live manager card.
// Styles: css/stad-start.css (nc-*). The game port builds the world when the user leaves "Tarz" (clubs are generated),
// then signs the chosen club (act.takeJob) or starts club-less (act.startUnemployed). UI shows choices; the port owns
// the numbers (sel.managerStartFx, sel.licences, sel.startReputation) and has small local fallbacks for the mock port.
import { h, mount, icon, btn, crest, face, select, SKIN, HAIRC, HAIRS, BEARDS, SHAPES, HAIR_TR, BEARD_TR, SHAPE_TR } from '../ds/ui.js';
import { IRIS, IRIS_TR, OUTFITS, OUTFIT_TR, OUTFITC, OUTFITC_TR } from '../ds/face.js';
import { toast } from '../ds/overlay.js';
import { fmt } from '../ds/football.js';
import { sel, act, meta } from '../port.js';
import { busy } from '../app.js';
import { go } from '../router.js';
import { CLUBS, LEAGUE_META, COUNTRY } from '../mock/names.js';
import { flag } from '../ds/flags.js';
import { STYLES } from './tactics-meta.js';
import { STYLE_PHILO } from '../../game/tactic-plan.js';
import { canCreateClub, openCreateClub, resetCreateClub } from './create-club.js';

// ------------------------------------------------------------------ state
const START = '2026-07-01';
const W8 = {
  step: 0, reach: 0, mode: 'virtual', first: '', last: '', nat: 'TR', nat2: '', dob: { d: 12, m: 4, y: 1986 },
  look: { skin: 2, hairc: 1, hair: 'side', beard: 'stub', beardc: -1, shape: 'oval', brow: 1, glasses: 0, eyes: 1, outfit: 'knit', outfitc: -1 },
  lookTab: 'face', lic: 'a', past: 'semi', formation: '4-2-3-1', play: 'denge', focus: 'attack', alloc: {},
  club: null, free: false, built: null, country: '', tier: '1', q: '', sort: 'rep', touched: {},
};
const STEPS = ['Dünya', 'Kimlik', 'Görünüm', 'Geçmiş', 'Tarz', 'Kulüp', 'Özet'];
const TIPS = [
  'İki dünyada da aynı ülkeler, aynı kurallar ve aynı derinlik var. Fark kulüplerde ve oyuncularda.',
  'Adın sözleşmede, basında ve tribünde böyle geçer. İkinci uyruk, o ülkenin kulüplerinde ve milli takımında işine yarar.',
  'Görünüm yalnızca kozmetik. Kıyafet rengini kulüp rengi bırakırsan imzaladığın kulübün renklerini giyersin.',
  'Lisans hangi kulüplerin seninle görüşeceğini, oyunculuk geçmişi soyunma odasının ve yönetimin sana ilk güvenini belirler.',
  'Dizilim ve oyun tarzı ilk taktiğin olur; kadroyu görünce değiştirebilirsin. Puanlar menajer özelliklerine eklenir.',
  'Kilitli kulüpler daha yüksek lisans istiyor. Boşta başlarsan ilk işini iş piyasasından bulursun.',
  'Her şeyi kontrol et. Kariyere başladığında 1 Temmuz’da hazırlık dönemi açılır.',
];

// ------------------------------------------------------------------ static tables (UI copies; the port wins when it answers)
const LIC_FALLBACK = [{ k: 'none', n: 'Lisans yok', rep: 0, maxClubRep: 45 }, { k: 'c', n: 'Antrenör Belgesi C', rep: 3, maxClubRep: 55 }, { k: 'b', n: 'Antrenör Belgesi B', rep: 7, maxClubRep: 65 }, { k: 'a', n: 'Antrenör Belgesi A', rep: 12, maxClubRep: 80 }, { k: 'pro', n: 'Profesyonel Teknik Direktör Belgesi', rep: 20, maxClubRep: 101 }];
const licences = () => { try { const l = sel.licences?.(); if (Array.isArray(l) && l.length) return l; } catch { /* mock */ } return LIC_FALLBACK; };
const licOf = (k = W8.lic) => licences().find((l) => l.k === k) || LIC_FALLBACK[3];
const PAST = [['none', 'Hiç oynamadım', 'Saygıyı sahada kazanırsın'], ['amat', 'Amatör', 'Yerel tanınırlık'], ['semi', 'Yarı profesyonel', 'Soyunma odası seni dinler'], ['pro', 'Profesyonel', 'Oyuncular baştan güvenir'], ['intl', 'Milli oyuncu', 'Basın ve yönetim seni tanır']];
const pastName = (k = W8.past) => PAST.find((x) => x[0] === k)?.[1] || '–';
const FX_FALLBACK = (lic, past) => ({ respect: { none: 0, amat: 0, semi: 1, pro: 2, intl: 3 }[past] ?? 0, board: ({ none: 0, amat: 0, semi: 1, pro: 3, intl: 5 }[past] ?? 0) + ({ none: -3, c: -1, b: 0, a: 1, pro: 3 }[lic] ?? 0), points: 8, maxAdd: 4,
  alloc: ['tactical', 'motivation', 'manMgmt', 'attacking', 'defending', 'youth', 'fitness', 'judgingPotential'],
  base: { tactical: 12, motivation: 12, manMgmt: 12, attacking: 11, defending: 11, youth: 10, fitness: 10, judgingPotential: 11, discipline: 11, determination: 13 },
  focus: { attack: { attacking: 2, tactical: 1 }, defence: { defending: 2, discipline: 1 }, youth: { youth: 2, judgingPotential: 1 }, fitness: { fitness: 2, determination: 1 }, people: { manMgmt: 2, motivation: 1 } } });
const startFx = (lic = W8.lic, past = W8.past) => { try { const r = sel.managerStartFx?.(lic, past); if (r && r.alloc) return { ...FX_FALLBACK(lic, past), ...r }; } catch { /* mock */ } return FX_FALLBACK(lic, past); };
const ATTR = { tactical: ['Taktik bilgisi', 'Maç içi plan ve taktik tanışıklığı'], motivation: ['Motivasyon', 'Takım konuşmaları ve moral'], manMgmt: ['İnsan yönetimi', 'Bire bir görüşmeler, soyunma odası'],
  attacking: ['Hücum çalıştırma', 'Hücum antrenmanlarının verimi'], defending: ['Savunma çalıştırma', 'Savunma antrenmanlarının verimi'], youth: ['Genç geliştirme', 'Altyapı oyuncularının gelişimi'],
  fitness: ['Kondisyon', 'Fiziksel hazırlık, sakatlık riski'], judgingPotential: ['Potansiyel sezme', 'Gözlemde genç yeteneği tanıma'], discipline: ['Disiplin', ''], determination: ['Kararlılık', ''] };
const FOCUS = [['attack', 'Hücum', 'Gol yollarını sen çizersin'], ['defence', 'Savunma', 'Önce kalesini kapatan hoca'], ['youth', 'Gençler', 'Altyapıdan oyuncu çıkarırsın'], ['fitness', 'Kondisyon', 'Takımın 90 dakika koşar'], ['people', 'İnsan ilişkileri', 'Soyunma odası seninle']];
const FORMS = ['4-2-3-1', '4-3-3', '4-4-2', '4-1-4-1', '4-4-1-1', '3-5-2', '3-4-3', '5-3-2'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const PRESETS = [
  ['Genç taktisyen', { hair: 'fade', hairc: 1, beard: 'stub', glasses: 0, brow: 1, outfit: 'track', outfitc: -1 }],
  ['Kürsü hocası', { hair: 'reced', hairc: 6, beard: 'box', beardc: 6, glasses: 1, brow: 2, outfit: 'suit', outfitc: 1 }],
  ['Eski golcü', { hair: 'buzz', hairc: 0, beard: 'none', glasses: 0, brow: 1, outfit: 'track', outfitc: 0 }],
  ['Saha kenarı ustası', { hair: 'slick', hairc: 0, beard: 'full', glasses: 0, brow: 2, outfit: 'knit', outfitc: 0 }],
  ['Akademisyen', { hair: 'side', hairc: 3, beard: 'none', glasses: 2, brow: 0, outfit: 'knit', outfitc: 4 }],
  ['Otoriter', { hair: 'bald', hairc: 0, beard: 'goatee', glasses: 0, brow: 2, outfit: 'suit', outfitc: 0 }],
];
const BEARDC = [[-1, 'Saçla aynı'], [6, 'Kır'], [7, 'Ak']];

// nationality list: data/countries.json (all nations, Turkish names) once loaded, the bundled names until then
let NATIONS = Object.entries(COUNTRY).map(([v, l]) => ({ v, l }));
let natLoad = null;
function loadNations(redraw) {
  if (natLoad) return; natLoad = 1;
  fetch(new URL('../../../data/countries.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).then((d) => {
    const ns = d?.nations; if (!Array.isArray(ns) || !ns.length) return;
    const seen = new Set(); const list = [];
    for (const n of ns) { const v = n[1], l = n[2] || n[0]; if (v && !seen.has(v)) { seen.add(v); list.push({ v, l }); } }
    list.sort((a, b) => (a.v === 'TR' ? -1 : b.v === 'TR' ? 1 : a.l.localeCompare(b.l, 'tr')));
    NATIONS = list; redraw?.();
  }).catch(() => { /* offline without cache: bundled list */ });
}
const natName = (k) => NATIONS.find((x) => x.v === k)?.l || COUNTRY[k] || k;

// ------------------------------------------------------------------ derived values
const fullName = () => [W8.first, W8.last].map((x) => x.trim()).filter(Boolean).join(' ');
const pad = (n) => String(n).padStart(2, '0');
const bornIso = () => `${W8.dob.y}-${pad(W8.dob.m)}-${pad(Math.min(W8.dob.d, daysIn(W8.dob.y, W8.dob.m)))}`;
const daysIn = (y, m) => new Date(y, m, 0).getDate();
const ageNow = () => { const [y, m, d] = START.split('-').map(Number); let a = y - W8.dob.y; if (m < W8.dob.m || (m === W8.dob.m && d < W8.dob.d)) a--; return a; };
const lookNow = () => ({ ...W8.look, age: ageNow() });
const letters = (s) => (String(s).match(/\p{L}/gu) || []).length;
/** Why the step cannot go on ('' when it can). */
function whyNot(step = W8.step) {
  if (step === 1) {
    if (letters(W8.first) < 2) return 'Ad en az iki harf olmalı';
    if (letters(W8.last) < 2) return 'Soyad en az iki harf olmalı';
    if (/[0-9<>{}]/.test(W8.first + W8.last)) return 'Ad ve soyadda rakam ya da simge olmasın';
    const a = ageNow(); if (a < 30) return 'Teknik direktör en az 30 yaşında olmalı'; if (a > 70) return 'Teknik direktör en çok 70 yaşında olabilir';
    if (W8.nat2 && W8.nat2 === W8.nat) return 'İkinci uyruk birinciyle aynı olamaz';
  }
  if (step === 4) { const fx = startFx(); if (spent(fx) > fx.points) return 'Puan bütçesi aşıldı'; }
  if (step === 5 && !W8.club && !isFree()) return 'Bir kulüp seç ya da boşta başla';
  return '';
}
const firstBad = (upto) => { for (let i = 0; i < upto; i++) if (whyNot(i)) return i; return -1; };
const spent = (fx) => fx.alloc.reduce((s, k) => s + (W8.alloc[k] || 0), 0);
const repOf = () => 30 + ({ none: 0, c: 5, b: 10, a: 16, pro: 24 }[W8.lic] ?? 0) + ({ none: 0, amat: 3, semi: 6, pro: 12, intl: 20 }[W8.past] ?? 0);
/** "Boşta başla" is offered when the port can start a club-less career. */
const canFree = () => meta.kind === 'game' && typeof act.startUnemployed === 'function';
const isFree = () => W8.free && canFree();
/** Starting reputation: the port's start reputation when starting without a club, otherwise the club-start estimate. */
const freeRep = () => { const r = sel.startReputation?.(W8.lic, W8.past); return Number.isFinite(r) ? Math.round(r) : repOf(); };
const repNow = () => (isFree() ? freeRep() : repOf());
const styleOf = () => STYLES.find((s) => s.id === W8.play) || STYLES[STYLES.length - 1];
/** True while a world built by the wizard has not been signed yet (the shell sends club-less visits back here). */
export const wizardPending = () => !!W8.built;

const managerOf = () => {
  const st = styleOf();
  return { first: W8.first.trim(), last: W8.last.trim(), name: fullName(), nat: W8.nat, nat2: W8.nat2 || null, born: bornIso(), look: lookNow(), lic: W8.lic, past: W8.past,
    alloc: { ...W8.alloc }, focus: W8.focus, formation: W8.formation, play: W8.play,
    style: meta.kind === 'game' ? STYLE_PHILO[st.id] || 'balanced' : st.n, rep: repNow(), tactics: { formation: W8.formation, patch: { ...(st.patch || {}) } } };
};

// ------------------------------------------------------------------ clubs
const expText = (rep) => (rep > 80 ? 'Şampiyonluk' : rep > 74 ? 'İlk 3' : rep > 62 ? 'Ligin ilk yarısı' : rep > 50 ? 'Ligde kalmak' : 'Üst sıralar');
/** Leagues and clubs to choose from: the built world (game port) or the bundled name pools (mock). */
function clubSource() {
  if (meta.kind !== 'game') {
    return { leagues: Object.keys(CLUBS).map((k) => ({ k, comp: { id: k, name: LEAGUE_META[k].name, country: LEAGUE_META[k].country, tier: LEAGUE_META[k].tier },
      clubs: CLUBS[k].map((c, i) => ({ key: c[2], abbr: c[2], name: c[0], short: c[1], city: c[3], colors: [c[4], c[5]], rep: c[6], seats: c[7], exp: expText(c[6]), budget: null, str: c[6], rank: i + 1, n: CLUBS[k].length, league: LEAGUE_META[k].name })) })) };
  }
  if (!sel.active()) return { leagues: [] };
  const W = sel.world?.();
  const ca = (id) => W?.people?.[id]?.ca ?? 0;
  const comps = sel.comps().filter((c) => c.kind === 'league' && c.teams?.length);
  return { countries: W?.countries, leagues: comps.map((cp) => {
    const clubs = cp.teams.map((id) => sel.club(id)).filter(Boolean).map((c) => {
      const top = (c.squad || []).map(ca).sort((a, b) => b - a).slice(0, 18); const str = top.length ? top.reduce((s, v) => s + v, 0) / top.length : 0;
      const e = c.board?.expectation;
      return { key: c.id, id: c.id, abbr: c.abbr, name: c.name, short: c.short, city: c.city, colors: c.colors, design: c.design, founded: c.founded, rep: c.rep, seats: c.stadium?.seats, stadium: c.stadium?.name,
        exp: e?.text || (e?.league ? `${e.league}. sıra ve üstü` : expText(c.rep)), budget: c.finance?.transferBudget ?? null, str, league: cp.name };
    });
    [...clubs].sort((a, b) => b.str - a.str).forEach((c, i) => { c.rank = i + 1; c.n = clubs.length; });
    return { k: String(cp.id), comp: cp, clubs };
  }) };
}
const cName = (src, k) => src.countries?.[k]?.name || COUNTRY[k] || natName(k) || k;
const locked = (c) => c.rep > (licOf().maxClubRep ?? 101);
const strStars = (c) => { const f = 1 - (c.rank - 1) / Math.max(1, c.n - 1); return Math.max(1, Math.round(1 + f * 4)); };

/** Game port: the world is built before the club step (its clubs are generated). */
async function buildWorld() {
  if (meta.kind !== 'game' || (W8.built && W8.built.mode === W8.mode && sel.active())) return true;
  const old = W8.built;
  const ok = await busy('Dünya kuruluyor', async () => {
    const slot = await act.newCareer({ mode: W8.mode, manager: managerOf() });
    W8.built = { mode: W8.mode, slot };
    resetCreateClub();
    if (old && old.slot && old.slot !== slot) await act.del(old.slot);
    return true;
  }, { progress: true });
  W8.club = null; W8.country = ''; W8.tier = '1';
  return ok !== false;
}
async function signCareer() {
  if (meta.kind !== 'game') { await act.newCareer({ mode: W8.mode, clubAbbr: W8.club.abbr, manager: managerOf() }); return true; }
  if (isFree()) {
    let ok = true;
    await busy('Kariyer başlıyor', async () => { const r = await act.startUnemployed(managerOf()); if (r && r.ok === false) { ok = false; toast(r.msg || 'Kariyer başlatılamadı', { tone: 'warn' }); } });
    if (ok) W8.built = null; return ok;
  }
  await busy('Sözleşme imzalanıyor', async () => {
    if (act.takeJob) { await act.takeJob(W8.club.id, managerOf()); return; }
    const prev = W8.built?.slot;
    await act.newCareer({ mode: W8.mode, clubId: W8.club.id, manager: managerOf(), world: sel.world() });
    if (prev) await act.del(prev);
  });
  W8.built = null; return true;
}
const resetAll = () => { W8.step = 0; W8.reach = 0; W8.built = null; W8.free = false; W8.club = null; W8.touched = {}; };

// ------------------------------------------------------------------ frame
export function wizard() {
  const root = h('div', { class: 'nc' });
  loadNations(() => { if (root.isConnected && (W8.step === 1 || W8.step === 6)) draw(); });
  const draw = () => {
    W8.reach = Math.max(W8.reach, W8.step);
    const why = whyNot();
    mount(root,
      h('header', { class: 'nc-top' },
        h('a', { class: 'nc-back', href: '#/baslangic' }, icon('back', { size: 18 }), h('span', null, 'Başlangıç')),
        h('ol', { class: 'nc-steps', 'aria-label': 'Adımlar' }, STEPS.map((t, i) => {
          const reachable = i <= W8.reach && (i <= W8.step || firstBad(i) < 0) && !(i === 6 && whyNot(5));
          return h('li', { class: [i === W8.step && 'is-on', i < W8.step && 'is-done'], 'aria-current': i === W8.step ? 'step' : null },
            h('button', { type: 'button', disabled: !reachable || i === W8.step, onclick: () => goStep(i, draw) }, h('span', { class: 'nc-dot num' }, i < W8.step ? '✓' : String(i + 1)), h('b', null, t)));
        })),
        h('span', { class: 'nc-count' }, `Adım ${W8.step + 1}/7 · ${STEPS[W8.step]}`),
        h('div', { class: 'nc-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${((W8.step + 1) / 7) * 100}%` } }))),
      h('div', { class: 'nc-body' },
        h('section', { class: 'nc-main', 'aria-labelledby': 'nc-h' }, stepBody(draw), stepNav(draw, why)),
        h('aside', { class: 'nc-side', 'aria-label': 'Menajer kartı' }, managerCard(), h('p', { class: 'nc-tip' }, h('b', null, `${STEPS[W8.step]}. `), TIPS[W8.step]))));
    root.querySelector('.nc-h')?.setAttribute('id', 'nc-h');
  };
  draw();
  return root;
}
async function goStep(i, draw) {
  if (i > W8.step) { const bad = firstBad(i); if (bad >= 0) { W8.step = bad; draw(); return; } }
  if (i >= 5 && W8.step < 5 && meta.kind === 'game') { if (!(await buildWorld().catch((e) => { console.warn(e); toast('Dünya kurulamadı, yeniden dene', { tone: 'warn' }); return false; }))) return; }
  W8.step = i; draw(); scrollTo({ top: 0 });
}
function stepNav(draw, why) {
  const last = W8.step === 6;
  return h('div', { class: 'nc-nav' },
    W8.step > 0 && btn('Geri', { kind: 'ghost', icon: 'back', onClick: () => { W8.step--; draw(); scrollTo({ top: 0 }); } }),
    h('span', { class: 'grow' }),
    h('span', { class: 'nc-why', id: 'nc-why', role: 'status', hidden: !why }, icon('alert', { size: 16 }), h('span', null, why)),
    last ? btn(isFree() ? 'İş aramaya başla' : 'Kariyere başla', { kind: 'pri', size: 'l', icon: 'check', cls: 'nc-go', disabled: !!whyNot(5), attrs: { 'data-test': 'wz-sign' }, onClick: async (e) => {
      const b = /** @type {HTMLButtonElement} */ (e.currentTarget); b.disabled = true; b.querySelector('span').textContent = isFree() ? 'Başlıyor…' : 'Kariyer hazırlanıyor…';
      const ok = await signCareer().catch((err) => { console.warn(err); toast('Kariyer başlatılamadı', { tone: 'warn' }); return false; });
      if (!ok) { b.disabled = false; draw(); return; }
      resetAll(); go('#/merkez');
    } })
      : btn(W8.step === 4 && meta.kind === 'game' && !(W8.built && W8.built.mode === W8.mode) ? 'Dünyayı kur, kulübe geç' : 'Sonraki adım', { kind: 'pri', iconRight: 'next', disabled: !!why, attrs: { 'data-test': 'wz-next' }, onClick: () => goStep(W8.step + 1, draw) }));
}
/** In-place refresh for typing (keeps focus): next button, reason, manager card name. */
function patch(draw) {
  const why = whyNot();
  const b = document.querySelector('[data-test=wz-next]'); if (b) b.disabled = !!why;
  const w = document.getElementById('nc-why'); if (w) { w.hidden = !why; w.querySelector('span:last-child').textContent = why; }
  const n = document.querySelector('.nc-mc__n'); if (n) n.textContent = fullName() || 'Adın Soyadın';
  for (const [k, msg] of [['first', letters(W8.first) < 2 ? 'En az iki harf' : ''], ['last', letters(W8.last) < 2 ? 'En az iki harf' : '']]) {
    const f = document.querySelector(`[data-f=${k}]`); if (!f) continue;
    const bad = !!msg && W8.touched[k]; f.classList.toggle('is-bad', bad); const s = f.querySelector('small'); if (s) s.textContent = bad ? msg : k === 'first' ? 'Basında ve sözleşmede geçen adın' : 'Tribün bunu bağıracak';
  }
  void draw;
}

// ------------------------------------------------------------------ manager card
function managerCard() {
  const c = isFree() ? null : W8.club;
  const st = styleOf();
  const rows = [
    ['Uyruk', h('span', null, flag(W8.nat, 18), ' ', natName(W8.nat), W8.nat2 ? h('span', null, ' · ', flag(W8.nat2, 18)) : null)],
    ['Yaş', `${ageNow()} (${W8.dob.d} ${MONTHS[W8.dob.m - 1]} ${W8.dob.y})`],
    W8.reach >= 3 && ['Lisans', licOf().n], W8.reach >= 3 && ['Geçmiş', pastName()],
    W8.reach >= 4 && ['Taktik', `${W8.formation}, ${st.n.toLocaleLowerCase('tr')}`],
    W8.reach >= 5 && ['Kulüp', isFree() ? 'Boşta, iş arıyor' : c ? c.name : 'Seçilmedi'],
  ].filter(Boolean);
  const rep = repNow();
  return h('div', { class: 'nc-mc', style: { '--cc': c?.colors?.[0] || '#9B2347' } },
    h('div', { class: 'nc-mc__top' }, c && h('span', { class: 'nc-mc__crest' }, crest(c, 34)),
      face(1, c ? { colors: c.colors } : null, 128, lookNow()),
      h('b', { class: 'nc-mc__n' }, fullName() || 'Adın Soyadın'),
      h('span', { class: 'nc-mc__m' }, W8.mode === 'real' ? 'Gerçek takımlar' : 'Sanal dünya', ' · 2026/27')),
    h('dl', { class: 'nc-mc__rows' }, rows.map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))),
    h('div', { class: 'nc-mc__rep' }, h('span', null, 'Başlangıç itibarı'), h('span', { class: 'nc-meter__b' }, h('i', { style: { width: `${rep}%` } })), h('b', { class: 'num' }, String(rep))));
}

// ------------------------------------------------------------------ steps
function stepBody(draw) {
  const head = (t, lede) => [h('h1', { class: 'nc-h' }, t), h('p', { class: 'nc-lede' }, lede)];
  switch (W8.step) {
    case 0: return [...head('Hangi dünyada başlayacaksın?', 'Ülkeler, ligler ve kurallar iki dünyada da aynı. Fark kulüplerde ve oyuncularda.'),
      h('div', { class: 'nc-cards', role: 'radiogroup', 'aria-label': 'Dünya' },
        worldCard('real', 'Gerçek takımlar', 'Gerçek ülkeler, ligler ve kulüpler. Oyuncu verisi açık veriden ayarlanır; lisanslı turnuva adı ve arma yoktur.', ['Tanıdık kadrolar', 'Derbiler ve rekabetler hazır', 'Veritabanı düzenlenebilir'], draw),
        worldCard('virtual', 'Sanal dünya', 'Gerçek ülkeler ve şehirler, ama kulüpler, oyuncular ve teknik adamlar her kariyerde yeniden üretilir.', ['Her kariyer farklı', 'Kimseyi tanımadan keşfet', 'Gözlem ağı çok daha değerli'], draw))];
    case 1: return [...head('Teknik direktörü tanıyalım', 'Adın sözleşmede, basında ve tribünde böyle geçecek.'), identity(draw)];
    case 2: return [...head('Görünüm', 'Saha kenarında böyle görüneceksin. Hazır bir stille başla, sonra ayrıntıları değiştir.'), lookStep(draw)];
    case 3: return [...head('Futbol geçmişin', 'Lisans ve oyunculuk geçmişi başlangıç itibarını, oyuncuların ve yönetimin sana ilk güvenini belirler.'), pastStep(draw)];
    case 4: return [...head('Menajer tarzın', 'İlk taktiğini ve güçlü yanlarını seç. Puanları istediğin özelliklere dağıt.'), styleStep(draw)];
    case 5: return clubStep(draw, head);
    default: return [...head(isFree() ? 'İş arayışı başlıyor' : 'Sözleşme hazır', isFree() ? 'Bilgileri kontrol et. Başladığında iş ilanları ve teklifler gelen kutuna düşer.' : 'Bilgileri kontrol et. İmzaladığında ilk günün başlar.'), summary(draw)];
  }
}
function worldCard(mode, title, text, bullets, draw) {
  return h('button', { type: 'button', class: ['nc-card', W8.mode === mode && 'is-on'], role: 'radio', 'aria-checked': String(W8.mode === mode), 'data-test': `wz-world-${mode}`, onclick: () => { W8.mode = mode; draw(); } },
    h('span', { class: 'nc-card__i' }, icon(mode === 'real' ? 'globe' : 'bolt', { size: 24 })), h('b', { class: 'nc-card__t' }, title), h('p', null, text),
    h('ul', null, bullets.map((x) => h('li', null, icon('check', { size: 14 }), x))));
}

function identity(draw) {
  const inp = (k, label, ph, hint) => h('label', { class: ['nc-f', W8.touched[k] && letters(W8[k]) < 2 && 'is-bad'], 'data-f': k }, h('span', null, label),
    h('input', { class: 'k-in', value: W8[k], placeholder: ph, maxlength: 24, autocomplete: 'off', spellcheck: 'false', 'aria-label': label, 'data-test': `wz-${k}`,
      oninput: (e) => { W8[k] = e.target.value; patch(draw); }, onblur: () => { W8.touched[k] = true; patch(draw); },
      onkeydown: (e) => { if (e.key === 'Enter' && !whyNot()) goStep(2, draw); } }),
    h('small', null, W8.touched[k] && letters(W8[k]) < 2 ? 'En az iki harf' : hint));
  const yrs = Array.from({ length: 41 }, (_, i) => 1996 - i);
  const setDob = (k, v) => { W8.dob[k] = +v; W8.dob.d = Math.min(W8.dob.d, daysIn(W8.dob.y, W8.dob.m)); draw(); };
  const a = ageNow();
  const natOpts = NATIONS.map(({ v, l }) => ({ v, l, icon: () => flag(v, 20) }));
  return h('div', { class: 'nc-panel' },
    h('div', { class: 'nc-grid' },
      inp('first', 'Ad', 'Deniz', 'Basında ve sözleşmede geçen adın'),
      inp('last', 'Soyad', 'Arslan', 'Tribün bunu bağıracak'),
      h('div', { class: 'nc-f' }, h('span', null, 'Doğum tarihi'),
        h('div', { class: 'nc-dob' },
          select(Array.from({ length: daysIn(W8.dob.y, W8.dob.m) }, (_, i) => ({ v: String(i + 1), l: String(i + 1) })), String(W8.dob.d), (v) => setDob('d', v), { label: 'Gün' }),
          select(MONTHS.map((l, i) => ({ v: String(i + 1), l })), String(W8.dob.m), (v) => setDob('m', v), { label: 'Ay' }),
          select(yrs.map((y) => ({ v: String(y), l: String(y) })), String(W8.dob.y), (v) => setDob('y', v), { label: 'Yıl' })),
        h('small', { class: 'nc-age' }, `1 Temmuz 2026’da ${a} yaşında`, a < 36 ? ' · genç bir hoca' : a > 58 ? ' · tecrübeli bir hoca' : '')),
      h('div', { class: 'nc-f' }, h('span', null, 'Uyruk'), select(natOpts, W8.nat, (v) => { W8.nat = v; if (W8.nat2 === v) W8.nat2 = ''; draw(); }, { label: 'Uyruk' }), h('small', null, 'Milli takım teklifleri bu ülkeden gelir')),
      h('div', { class: ['nc-f', W8.nat2 && W8.nat2 === W8.nat && 'is-bad'] }, h('span', null, 'İkinci uyruk'),
        select([{ v: '', l: 'Yok' }, ...natOpts.filter((o) => o.v !== W8.nat)], W8.nat2, (v) => { W8.nat2 = v; draw(); }, { label: 'İkinci uyruk' }), h('small', null, 'İsteğe bağlı'))));
}

// ---------- look
function lookStep(draw) {
  const L = W8.look; const set = (k, v) => { L[k] = v; draw(); };
  const tabs = [['face', 'Yüz'], ['hair', 'Saç'], ['beard', 'Sakal'], ['eyes', 'Gözler'], ['outfit', 'Kıyafet']];
  const row = (label, ctl) => h('div', { class: 'nc-lrow' }, h('span', { class: 'nc-lrow__l' }, label), ctl);
  const sw = (list, v, k, label, names) => h('div', { class: 'nc-sw', role: 'radiogroup', 'aria-label': label }, list.map((c, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === v), 'aria-label': names?.[i] || `${label} ${i + 1}`, title: names?.[i] || null, class: i === v ? 'is-on' : '', style: { background: c }, onclick: () => set(k, i) })));
  const th = (items, v, k, label, o = {}) => h('div', { class: 'nc-th', role: 'radiogroup', 'aria-label': label }, items.map((x) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(x.v === v), 'aria-label': x.l, class: x.v === v ? 'is-on' : '', onclick: () => set(k, x.v) },
    face(1, null, o.size || 64, { ...lookNow(), ...x.look, crop: o.crop }), h('span', null, x.l))));
  let body;
  if (W8.lookTab === 'face') body = [row('Ten rengi', sw(SKIN, L.skin, 'skin', 'Ten rengi')),
    row('Yüz şekli', th(SHAPES.map((v) => ({ v, l: SHAPE_TR[v], look: { shape: v } })), L.shape || 'oval', 'shape', 'Yüz şekli')),
    row('Kaşlar', th([[0, 'İnce'], [1, 'Normal'], [2, 'Kalın']].map(([v, l]) => ({ v, l, look: { brow: v } })), L.brow ?? 1, 'brow', 'Kaşlar', { crop: 'hair' }))];
  else if (W8.lookTab === 'hair') body = [row('Saç rengi', sw(HAIRC, L.hairc, 'hairc', 'Saç rengi')),
    row('Saç modeli', th(HAIRS.map((v) => ({ v, l: HAIR_TR[v], look: { hair: v, beard: 'none', glasses: 0 } })), L.hair, 'hair', 'Saç modeli', { crop: 'hair' }))];
  else if (W8.lookTab === 'beard') body = [row('Sakal', th(BEARDS.map((v) => ({ v, l: BEARD_TR[v], look: { beard: v, glasses: 0 } })), L.beard, 'beard', 'Sakal', { crop: 'beard' })),
    row('Sakal rengi', h('div', { class: 'nc-sw nc-sw--l', role: 'radiogroup', 'aria-label': 'Sakal rengi' }, BEARDC.map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String((L.beardc ?? -1) === v), class: (L.beardc ?? -1) === v ? 'is-on' : '', onclick: () => set('beardc', v) }, h('i', { style: { background: v < 0 ? HAIRC[L.hairc] : HAIRC[v] } }), l))))];
  else if (W8.lookTab === 'eyes') body = [row('Göz rengi', sw(IRIS, L.eyes ?? 1, 'eyes', 'Göz rengi', IRIS_TR)),
    row('Gözlük', th([[0, 'Yok'], [1, 'İnce çerçeve'], [2, 'Kalın çerçeve']].map(([v, l]) => ({ v, l, look: { glasses: v } })), L.glasses ?? 0, 'glasses', 'Gözlük', { crop: 'hair' }))];
  else body = [row('Kıyafet', th(OUTFITS.map((v) => ({ v, l: OUTFIT_TR[v], look: { outfit: v } })), L.outfit || 'knit', 'outfit', 'Kıyafet', { size: 76 })),
    row('Renk', h('div', { class: 'nc-sw nc-sw--l', role: 'radiogroup', 'aria-label': 'Kıyafet rengi' },
      h('button', { type: 'button', role: 'radio', 'aria-checked': String((L.outfitc ?? -1) < 0), class: (L.outfitc ?? -1) < 0 ? 'is-on' : '', onclick: () => set('outfitc', -1) }, h('i', { style: { background: 'conic-gradient(#9B2347 0 50%,#F2D9A0 0)' } }), 'Kulüp rengi'),
      OUTFITC.map((c, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(L.outfitc === i), class: L.outfitc === i ? 'is-on' : '', onclick: () => set('outfitc', i) }, h('i', { style: { background: c } }), OUTFITC_TR[i]))))];
  return h('div', { class: 'nc-look' },
    h('div', { class: 'nc-pv' }, face(1, W8.club && !isFree() ? { colors: W8.club.colors } : null, 220, lookNow()),
      h('b', { class: 'nc-pv__n' }, fullName() || 'Adın Soyadın'),
      h('div', { class: 'nc-pv__a' }, btn('Rastgele', { kind: 'sec', size: 's', icon: 'sub', attrs: { 'data-test': 'wz-random-look' }, onClick: () => { randomLook(); draw(); } })),
      h('span', { class: 'nc-lrow__l' }, 'Hazır stiller'),
      h('div', { class: 'nc-presets' }, PRESETS.map(([l, p]) => h('button', { type: 'button', class: 'nc-preset', title: l, 'aria-label': `${l} stili`, onclick: () => { Object.assign(W8.look, { beardc: -1 }, p); draw(); } }, face(1, null, 44, { ...lookNow(), ...p }), h('span', null, l.split(' ')[0]))))),
    h('div', { class: 'nc-panel' },
      h('div', { class: 'nc-tabs', role: 'tablist', 'aria-label': 'Görünüm' }, tabs.map(([k, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(W8.lookTab === k), class: ['nc-tab', W8.lookTab === k && 'is-on'], onclick: () => { W8.lookTab = k; draw(); } }, l))),
      h('div', { role: 'tabpanel' }, body)));
}
function randomLook() {
  const r = (n) => Math.floor(Math.random() * n); const pick = (a) => a[r(a.length)];
  const skin = r(SKIN.length); const dark = skin >= 5;
  Object.assign(W8.look, { skin, hairc: dark ? r(2) : r(HAIRC.length), hair: pick(dark ? ['buzz', 'afro', 'curlys', 'fade', 'crew', 'braids', 'bald'] : HAIRS), beard: pick(BEARDS), beardc: Math.random() < 0.2 ? 6 : -1,
    shape: pick(SHAPES), brow: r(3), glasses: Math.random() < 0.25 ? 1 + r(2) : 0, eyes: dark ? r(2) : r(IRIS.length), outfit: pick(OUTFITS), outfitc: Math.random() < 0.4 ? -1 : r(OUTFITC.length) });
}

// ---------- past
function pastStep(draw) {
  const fx = startFx();
  const sgn = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '±0');
  const chip = (v, t) => h('span', { class: ['nc-chip', v > 0 ? 'is-up' : v < 0 ? 'is-down' : ''] }, `${sgn(v)} ${t}`);
  const licCards = licences().map((l) => { const f = startFx(l.k, W8.past); const on = l.k === W8.lic;
    return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: ['nc-opt', on && 'is-on'], onclick: () => { W8.lic = l.k; if (W8.club && locked(W8.club)) W8.club = null; draw(); } },
      h('b', null, l.n), h('small', null, l.maxClubRep > 100 ? 'Her kulüp kapını çalabilir' : `${l.maxClubRep} itibara kadar kulüpler`), h('span', { class: 'nc-opt__fx' }, chip(f.board - startFx('b', W8.past).board, 'yönetim'))); });
  const pastCards = PAST.map(([k, t, d]) => { const f = startFx(W8.lic, k); const on = k === W8.past;
    return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: ['nc-opt', on && 'is-on'], onclick: () => { W8.past = k; draw(); } },
      h('b', null, t), h('small', null, d), h('span', { class: 'nc-opt__fx' }, chip(f.respect, 'saygı'), chip(f.board - startFx(W8.lic, 'none').board, 'yönetim'))); });
  const base = fx.base || {};
  const meters = [
    ['Başlangıç itibarı', repOf(), 100, `${repOf()}`],
    ['Boşta başlarsan', freeRep(), 100, `${freeRep()}`],
    ['İnsan yönetimi', (base.manMgmt ?? 12) + fx.respect, 20, `${(base.manMgmt ?? 12) + fx.respect}`],
    ['Motivasyon', (base.motivation ?? 12) + Math.ceil(fx.respect / 2), 20, `${(base.motivation ?? 12) + Math.ceil(fx.respect / 2)}`],
    ['Yönetimin ilk güveni', 60 + fx.board, 100, sgn(fx.board)],
  ];
  return [
    h('h2', { class: 'nc-sub' }, 'Antrenörlük lisansı'), h('div', { class: 'nc-opts', role: 'radiogroup', 'aria-label': 'Antrenörlük lisansı' }, licCards),
    h('h2', { class: 'nc-sub' }, 'Oyunculuk geçmişi'), h('div', { class: 'nc-opts', role: 'radiogroup', 'aria-label': 'Oyunculuk geçmişi' }, pastCards),
    h('h2', { class: 'nc-sub' }, 'Başlangıca etkisi'),
    h('div', { class: 'nc-panel nc-fx', 'aria-live': 'polite' }, meters.map(([t, v, max, lbl]) => h('div', { class: 'nc-meter' }, h('span', null, t), h('span', { class: 'nc-meter__b' }, h('i', { style: { width: `${Math.max(0, Math.min(100, (v / max) * 100))}%` } })), h('b', { class: 'num' }, lbl))),
      h('small', { class: 'nc-age' }, licOf().maxClubRep > 100 ? 'Lisansın her kulübe yetiyor.' : `Lisansınla en çok ${licOf().maxClubRep} itibarlı kulüplerde çalışabilirsin.`))];
}

// ---------- style
function formSvg(f) {
  const rows = f.split('-').map(Number).reverse(); const H = 84, W = 64;
  let dots = `<circle cx="${W / 2}" cy="${H - 8}" r="3.2"/>`;
  rows.forEach((n, ri) => { const y = 10 + ri * ((H - 26) / Math.max(1, rows.length - 1)); for (let i = 0; i < n; i++) dots += `<circle cx="${(W / (n + 1)) * (i + 1)}" cy="${y.toFixed(1)}" r="3.2"/>`; });
  const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="5"/>${dots}</svg>`;
  return t.content.firstElementChild;
}
function styleStep(draw) {
  const fx = startFx(); const left = fx.points - spent(fx); const fb = fx.focus?.[W8.focus] || {};
  const pip = (n, on, plus) => h('span', { class: 'nc-pt__pips', 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => h('i', { class: i < on ? 'on' : i < on + plus ? 'fx' : '' })));
  return [
    h('h2', { class: 'nc-sub' }, 'Dizilim'),
    h('div', { class: 'nc-forms', role: 'radiogroup', 'aria-label': 'Dizilim' }, FORMS.map((f) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(f === W8.formation), class: ['nc-form', f === W8.formation && 'is-on'], onclick: () => { W8.formation = f; draw(); } }, formSvg(f), h('span', null, f)))),
    h('h2', { class: 'nc-sub' }, 'Oyun tarzı'),
    h('div', { class: 'nc-opts', role: 'radiogroup', 'aria-label': 'Oyun tarzı' }, STYLES.map((s) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(s.id === W8.play), class: ['nc-opt', s.id === W8.play && 'is-on'], onclick: () => { W8.play = s.id; draw(); } }, h('b', null, s.n), h('small', null, s.d)))),
    h('h2', { class: 'nc-sub' }, 'Antrenörlük odağı'),
    h('div', { class: 'nc-opts', role: 'radiogroup', 'aria-label': 'Antrenörlük odağı' }, FOCUS.map(([k, t, d]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === W8.focus), class: ['nc-opt', k === W8.focus && 'is-on'], onclick: () => { W8.focus = k; draw(); } },
      h('b', null, t), h('small', null, d), h('span', { class: 'nc-opt__fx' }, Object.entries(fx.focus?.[k] || {}).map(([a, v]) => h('span', { class: 'nc-chip is-up' }, `+${v} ${ATTR[a]?.[0] || a}`)))))),
    h('h2', { class: 'nc-sub' }, 'Güçlü yanların'),
    h('div', { class: 'nc-panel nc-pts' },
      h('div', { class: 'nc-pts__h' }, h('span', { class: 'nc-pts__left', 'aria-live': 'polite' }, h('b', { class: 'num' }, String(left)), `/ ${fx.points} puan kaldı`),
        btn('Sıfırla', { kind: 'ghost', size: 's', disabled: !spent(fx), onClick: () => { W8.alloc = {}; draw(); } })),
      fx.alloc.map((k) => { const add = W8.alloc[k] || 0; const b = fx.base?.[k] ?? 10; const plus = (fb[k] || 0) + (k === 'manMgmt' ? fx.respect : k === 'motivation' ? Math.ceil(fx.respect / 2) : 0);
        return h('div', { class: 'nc-pt' },
          h('span', { class: 'nc-pt__n' }, h('b', null, ATTR[k]?.[0] || k), h('small', null, ATTR[k]?.[1] || '')),
          h('span', { class: 'nc-pt__v num' }, String(Math.min(20, b + add + plus)), add || plus ? h('em', null, `+${add + plus}`) : null),
          pip(20, b, add + plus),
          h('span', { class: 'nc-pm' },
            h('button', { type: 'button', 'aria-label': `${ATTR[k]?.[0]} azalt`, disabled: !add, onclick: () => { W8.alloc[k] = add - 1; draw(); } }, '−'),
            h('button', { type: 'button', 'aria-label': `${ATTR[k]?.[0]} artır`, disabled: !left || add >= fx.maxAdd || b + add + plus >= 20, onclick: () => { W8.alloc[k] = add + 1; draw(); } }, '+'))); }),
      h('small', { class: 'nc-age' }, `Bir özelliğe en çok ${fx.maxAdd} puan. Yeşil kısım odak ve geçmişten gelen bonus.`))];
}

// ---------- club
function clubStep(draw, head) {
  const src = clubSource();
  if (!src.leagues.length) return [...head('Kulübünü seç', 'Dünya henüz kurulmadı. Bir adım geri dönüp yeniden dene.')];
  const byC = new Map(); for (const l of src.leagues) { const k = l.comp.country; if (!byC.has(k)) byC.set(k, []); byC.get(k).push(l); }
  const keys = [...byC.keys()].sort((a, b) => (a === 'TR' ? -1 : b === 'TR' ? 1 : (src.countries?.[b]?.rep ?? 0) - (src.countries?.[a]?.rep ?? 0) || cName(src, a).localeCompare(cName(src, b), 'tr')));
  if (!byC.has(W8.country)) W8.country = byC.has(W8.nat) ? W8.nat : keys[0];
  const lgs = byC.get(W8.country).slice().sort((a, b) => (a.comp.tier || 1) - (b.comp.tier || 1));
  const tiers = [...new Set(lgs.map((l) => String(l.comp.tier || 1)))];
  if (W8.tier !== 'all' && !tiers.includes(W8.tier)) W8.tier = tiers[0];
  const q = W8.q.trim().toLocaleLowerCase('tr');
  let list = lgs.filter((l) => W8.tier === 'all' || String(l.comp.tier || 1) === W8.tier).flatMap((l) => l.clubs);
  if (q) list = list.filter((c) => `${c.name} ${c.city || ''}`.toLocaleLowerCase('tr').includes(q));
  const SORT = { rep: (a, b) => b.rep - a.rep, budget: (a, b) => (b.budget ?? -1) - (a.budget ?? -1), str: (a, b) => b.str - a.str, name: (a, b) => a.name.localeCompare(b.name, 'tr') };
  list.sort(SORT[W8.sort] || SORT.rep);
  const open = list.filter((c) => !locked(c));
  const lic = licOf();
  const alt = h('div', { class: 'nc-alt' },
    h('button', { type: 'button', 'data-test': 'wz-random-club', onclick: () => { if (!open.length) { toast('Bu süzgeçte lisansına uygun kulüp yok', { tone: 'warn' }); return; } W8.club = open[Math.floor(Math.random() * open.length)]; W8.free = false; draw(); } },
      h('span', { class: 'nc-alt__i' }, icon('sub', { size: 20 })), h('span', null, h('b', null, 'Rastgele kulüp'), h('small', null, 'Süzgeçteki, lisansına uygun kulüplerden biri'))),
    canFree() && h('button', { type: 'button', class: isFree() && 'is-on', 'aria-pressed': String(isFree()), 'data-test': 'wz-free', onclick: () => { W8.free = !isFree(); if (W8.free) W8.club = null; draw(); } },
      h('span', { class: 'nc-alt__i' }, icon('briefcase', { size: 20 })), h('span', null, h('b', null, 'Boşta başla'), h('small', null, `Kulüpsüz başla, iş piyasasından ilk işini bul. Başlangıç itibarı ${freeRep()}.`))),
    canCreateClub() && h('button', { type: 'button', 'data-test': 'wz-own', onclick: () => openCreateClub({ manager: managerOf, country: W8.country, onDone: () => resetAll() }) },
      h('span', { class: 'nc-alt__i' }, icon('shield', { size: 20 })), h('span', null, h('b', null, 'Kendi takımını kur'), h('small', null, 'Adını, armasını, formasını ve stadyumunu sen belirle'))));
  const filt = h('div', { class: 'nc-filt' },
    select(keys.map((k) => ({ v: k, l: cName(src, k), icon: () => flag(k, 20) })), W8.country, (v) => { W8.country = v; W8.tier = '1'; draw(); }, { label: 'Ülke' }),
    select([...tiers.map((t) => ({ v: t, l: `${t}. kademe · ${lgs.find((l) => String(l.comp.tier || 1) === t)?.comp.name || ''}` })), { v: 'all', l: 'Tüm kademeler' }], W8.tier, (v) => { W8.tier = v; draw(); }, { label: 'Kademe' }),
    select([{ v: 'rep', l: 'İtibara göre' }, { v: 'str', l: 'Kadro gücüne göre' }, { v: 'budget', l: 'Bütçeye göre' }, { v: 'name', l: 'Ada göre' }], W8.sort, (v) => { W8.sort = v; draw(); }, { label: 'Sıralama' }),
    h('input', { class: 'k-in', type: 'search', value: W8.q, placeholder: 'Kulüp ya da şehir ara', 'aria-label': 'Kulüp ara', oninput: (e) => { W8.q = e.target.value; clearTimeout(clubStep.t); clubStep.t = setTimeout(() => { draw(); const i = document.querySelector('.nc-filt .k-in'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 220); } }));
  const card = (c) => { const lk = locked(c); const on = !isFree() && W8.club?.key === c.key;
    return h('button', { type: 'button', class: ['nc-club', on && 'is-on', lk && 'is-lock'], 'aria-pressed': String(on), 'aria-disabled': lk ? 'true' : null, style: { '--cc': c.colors?.[0] || '#566664', '--cc2': c.colors?.[1] || '#E9F0EE' },
      onclick: () => { if (lk) { toast(`${c.name} için daha üst bir lisans gerekiyor`, { tone: 'warn' }); return; } W8.club = c; W8.free = false; draw(); } },
      h('span', { class: 'nc-club__h' }, crest(c, 44), h('span', { style: { minWidth: 0 } }, h('b', null, c.name), h('small', null, [c.city, W8.tier === 'all' || q ? c.league : null].filter(Boolean).join(' · '))),
        h('span', { class: 'nc-club__rep' }, h('b', { class: 'num' }, String(Math.round(c.rep))), h('small', null, 'itibar'))),
      h('span', { class: 'nc-club__exp' }, 'Yönetim beklentisi: ', h('b', null, c.exp)),
      h('dl', { class: 'nc-club__st' },
        h('div', null, h('dt', null, 'Bütçe'), h('dd', null, c.budget != null ? fmt.money(c.budget) : '–')),
        h('div', null, h('dt', null, 'Kadro'), h('dd', { title: `Ligde ${c.rank}. güçlü kadro` }, h('span', { class: 'nc-stars', 'aria-label': `${strStars(c)} yıldız` }, '★'.repeat(strStars(c))))),
        h('div', null, h('dt', null, 'Stadyum'), h('dd', null, c.seats ? fmt.int(c.seats) : '–'))),
      lk && h('span', { class: 'nc-lock' }, icon('lock', { size: 12 }), 'Lisans yetmiyor')); };
  return [...head('Kulübünü seç', `${lic.n}: ${lic.maxClubRep > 100 ? 'her kulüp açık' : `${lic.maxClubRep} itibara kadar kulüpler açık`}. Bir sezon başarıyla ilerleyince kapılar açılır.`),
    alt, filt,
    list.length ? h('div', { class: 'nc-clubs' }, list.map(card)) : h('p', { class: 'nc-empty' }, 'Bu süzgeçte kulüp yok.')];
}

// ---------- summary
function summary(draw) {
  const c = isFree() ? null : W8.club; const st = styleOf(); const fx = startFx();
  const edit = (i) => h('button', { type: 'button', onclick: () => { W8.step = i; draw(); scrollTo({ top: 0 }); } }, 'Düzenle');
  const sec = (t, i, rows, extra) => h('section', null, h('h3', null, t, edit(i)), extra || null, h('dl', null, rows.filter(Boolean).map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))));
  const raised = fx.alloc.filter((k) => W8.alloc[k]).map((k) => `${ATTR[k][0]} +${W8.alloc[k]}`).join(', ') || 'Dağıtılmadı';
  return h('div', { class: 'nc-sum' },
    sec('Kimlik', 1, [['Ad soyad', fullName()], ['Doğum', `${W8.dob.d} ${MONTHS[W8.dob.m - 1]} ${W8.dob.y} (${ageNow()})`], ['Uyruk', [natName(W8.nat), W8.nat2 && natName(W8.nat2)].filter(Boolean).join(' · ')], ['Dünya', W8.mode === 'real' ? 'Gerçek takımlar' : 'Sanal dünya']]),
    sec('Geçmiş', 3, [['Lisans', licOf().n], ['Oyunculuk', pastName()], ['Başlangıç itibarı', String(repNow())], ['Yönetimin ilk güveni', fx.board > 0 ? `+${fx.board}` : fx.board < 0 ? `−${-fx.board}` : '±0']]),
    sec('Tarz', 4, [['Dizilim', W8.formation], ['Oyun tarzı', st.n], ['Odak', FOCUS.find((f) => f[0] === W8.focus)?.[1]], ['Puanlar', raised]]),
    sec('Kulüp', 5, [['Kulüp', isFree() ? 'Boşta, iş arıyor' : c ? c.name : '–'], c && ['Lig', c.league || '–'], c && ['Beklenti', c.exp], c && ['Transfer bütçesi', c.budget != null ? fmt.money(c.budget) : '–']]));
}

/** Start screen 'Yeni kariyer': begin from the first step (a built but unsigned world is kept). */
export function resetWizard() { W8.step = 0; }

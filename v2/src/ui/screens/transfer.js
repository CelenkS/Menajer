// Transfer merkezi: overview (window, budget, activity, deadline day), detailed search (any attribute min/max,
// scouted ranges, presets, saved searches), shortlist, scouting, offers; bid sheet with live acceptance meter,
// contract negotiation in the office scene and the signing reveal.
import { h, icon, btn, panel, pageHead, face, ovr, pot, posChip, tag, empty, attr, crest, chip, select, stepper, toggle, seg, field, clubVars } from '../ds/ui.js';
import { table } from '../ds/table.js';
import { fmt, GROUPS, ATTR, POS, KEY_ATTR, clubShort } from '../ds/football.js';
import { budgetSlider } from '../ds/budget.js';
import { sheet, toast, confirmBox } from '../ds/overlay.js';
import { debounce } from '../ds/dom.js';
import { starsEl, starsOf, starsKey } from '../ds/stars.js';
import { sel, act } from '../port.js';
import { register, go, refresh } from '../router.js';
import { mountScene } from '../../scenes/scenes.js';
import { natName } from './player.js';
import { leagueChoices } from '../ds/leagues.js';
import { flag, hasFlag } from '../ds/flags.js';
import { cmpBtn, cmpTray, cmpAdd } from './compare.js';
import { ctxOn, ctxBtn } from '../ds/ctxmenu.js';
import * as R2 from '../../match/roles2.js';
import { POS_GROUP } from '../../match/roles1.js';
import { v2 as tacV2, defsOf, GROUP_NAME } from './ipoop.js';
import { starRow } from '../ds/stars.js';
import { tl, ek, tx } from '../../i18n/i18n.js';

/** Text library, loaded by the game port after this module: read lazily. */
const Script = () => /** @type {any} */ (globalThis).Script || null;
const ui = { f: { attrs: [], strict: false }, sort: null, filtOpen: undefined, offerTab: 'in', seenOnly: false, picked: new Set(), jobOpen: new Set(), rep: { f: null, sort: { k: 'g', dir: 1 }, n: 30 } };
const POS_CHIPS = ['GK', 'DR', 'DC', 'DL', 'DM', 'MC', 'MR', 'ML', 'AMC', 'AMR', 'AML', 'ST'];
const PRESETS = [
  { n: 'Bitirici forvet', f: { pos: ['ST'], attrs: [{ k: 'fin', min: 15, max: 20 }, { k: 'otb', min: 13, max: 20 }] } },
  { n: 'Hızlı kanat', f: { pos: ['AML', 'AMR', 'ML', 'MR'], attrs: [{ k: 'pac', min: 15, max: 20 }, { k: 'dri', min: 14, max: 20 }] } },
  { n: 'Genç yetenek', f: { ageMax: 21, potMin: 70, attrs: [] } },
  { n: 'Hava hakimi stoper', f: { pos: ['DC'], attrs: [{ k: 'hea', min: 15, max: 20 }, { k: 'jum', min: 14, max: 20 }] } },
  { n: 'Bonservissiz', f: { contract: 'season', attrs: [] } },
];
/** Fee stepper granularity grows with the fee. */
export const feeStep = (v) => (v < 1e6 ? 50000 : v < 5e6 ? 100000 : v < 20e6 ? 250000 : 500000);
const wageStep = (v) => (v < 10000 ? 500 : v < 50000 ? 1000 : 5000);
const untilTone = (iso) => { const d = fmt.diff(sel.date(), iso); return d < 200 ? 'neg' : d < 400 ? 'warn' : ''; };

// ------------------------------------------------------------------ bid + negotiation
/**
 * Make an offer for a player (or renew an own player's contract with {renew:true}).
 * @param {number} pid @param {{renew?:boolean}} [o]
 */
/** Left column of the full-screen bid: what you are buying (key attributes, season, contract) and who he would replace. */
function dossier(p) {
  const pos = p.pos?.[0] || (typeof p.pos === 'string' ? p.pos.split(',')[0] : '');
  const keys = (KEY_ATTR[pos] || []).slice(0, 6);
  const st = p.stats || {};
  const mine = (sel.squad() || []).filter((x) => (Array.isArray(x.pos) ? x.pos[0] : String(x.pos || '').split(',')[0]) === pos).sort((a, b) => b.ovr - a.ovr).slice(0, 3);
  const sec = (t, ...k) => h('section', { class: 'bd2-dos__s' }, h('h3', null, t), ...k);
  return h('aside', { class: 'bd2-dos', 'aria-label': 'Oyuncu dosyası' },
    keys.length && p.at ? sec('Öne çıkan özellikler', h('ul', { class: 'bd2-dos__at' }, keys.map((k) => { const v = p.at[k]; const n = Array.isArray(v) ? (v[0] + v[1]) / 2 : v;
      return h('li', null, h('span', null, ATTR[k] || k), h('i', { 'aria-hidden': 'true' }, h('b', { style: { width: `${n == null ? 0 : n / 20 * 100}%` } })), attr(v)); }))) : null,
    sec('Bu sezon', h('dl', { class: 'bd2-dos__st' }, [['Maç', st.apps ?? 0], ['Gol', st.g ?? 0], ['Asist', st.a ?? 0], ['Ort.', st.apps ? fmt.dec(st.avgR, 2) : '–']].map(([l, v]) => h('div', null, h('dt', null, l), h('dd', { class: 'num' }, String(v)))))),
    sec('Sözleşmesi', h('dl', { class: 'bd2-dos__kv' }, [['Bitiş', p.until ? fmt.until(p.until) : '–'], ['Haftalık maaş', p.wage ? fmt.wage(p.wage) : '–'], ['Serbest kalma', p.release ? fmt.money(p.release) : 'Yok']].map(([l, v]) => h('div', null, h('dt', null, l), h('dd', null, v))))),
    sec(`Kadronda: ${(POS[pos]?.[1] || 'bu mevki').toLocaleLowerCase('tr')}`, mine.length ? h('ul', { class: 'bd2-dos__sq' }, mine.map((x) => h('li', null, face(x, x.club, 32), h('a', { href: `#/oyuncu/${x.id}` }, x.name), ovr(x)))) : h('p', { class: 'mu t-s' }, 'Bu mevkide oyuncun yok: doğrudan ilk 11 adayı.')));
}
export function openBid(pid, o = {}) {
  const p = sel.player(pid); if (!p) return;
  if (o.renew) return openContract(p, null);
  // an open talk with this player is resumed; an agreed one goes straight to the contract desk
  let L = typeof act.liveState === 'function' ? (o.offerId != null ? act.liveState(o.offerId) : act.liveFor(pid)) : null;
  if (L && ['agreed', 'terms', 'medical'].includes(L.status)) return openDeal(L.offerId);
  if (L && !['countered', 'pending', 'outbid'].includes(L.status)) L = null;
  // the club's demand as its live answer reads it (career/live-nego.js sellerStance), else the plain asking price
  let fin = sel.finance(); const ask = (() => { const a = act.bidOutlook?.(pid, { fee: 0 })?.ask; return a ? Math.max(25000, Math.round(a / 25000) * 25000) : act.askingPrice(pid); })();
  // opening bid: 90% of the demand, or what the transfer budget allows when that is less (a greyed-out "Teklif yap"
  // on opening says nothing useful); the note under the player says why the figure is lower
  const fee90 = Math.round(ask * 0.9 / feeStep(ask)) * feeStep(ask);
  const budget0 = Math.max(0, fin.transferBudget || 0); const bStep = feeStep(Math.max(budget0, 25000));
  const cap0 = !L && fee90 > budget0 && budget0 >= 25000 ? Math.floor(budget0 / bStep) * bStep : null;
  const st = { fee: cap0 != null ? cap0 : fee90, parts: 0, upfront: 0.5, sellOn: 0, adds: { apps: 0, goals: 0, trophy: 0, promotion: 0 }, addN: { apps: 25, goals: 10 }, swap: null };
  const ADD = [['apps', 'Maç sayısı bonusu', 'Oyuncu bizde şu kadar maça çıkarsa'], ['goals', 'Gol bonusu', 'Oyuncu bizde şu kadar gol atarsa'], ['trophy', 'Lig şampiyonluğu', 'Lig şampiyonu olursak'], ['promotion', 'Üst lige çıkma', 'Bir üst lige çıkarsak']];
  /** Put a terms object (our last bid or the club's counter) into the form. */
  const load = (t) => {
    if (!t) return;
    if (t.fee != null) st.fee = t.fee; st.parts = t.parts || 0; st.upfront = t.parts ? (t.upfront ?? 0.5) : 0.5; st.sellOn = t.sellOn || 0; st.swap = t.swap || null;
    for (const k of Object.keys(st.adds)) st.adds[k] = 0;
    for (const a of t.addons || []) { if (!(a.k in st.adds)) continue; const pc = st.fee ? Math.round(a.amount / st.fee * 100) : 0; st.adds[a.k] = [5, 10, 20].reduce((b, v) => (Math.abs(v - pc) < Math.abs(b - pc) ? v : b), 5); if (a.n) st.addN[a.k] = a.n; }
  };
  if (L) load(L.terms);
  const termsOf = () => ({ fee: st.fee, parts: st.parts, upfront: st.parts ? st.upfront : 1, sellOn: st.sellOn, swap: st.swap, addons: ADD.map(([k]) => ({ k, n: st.addN[k] || 1, amount: Math.round(st.fee * st.adds[k] / 100 / 25000) * 25000 })).filter((a) => a.amount > 0) });
  const info = typeof act.askingInfo === 'function' ? (act.askingInfo(pid) || {}) : {};
  const body = h('div', { class: 'bd bd2', style: clubVars(sel.player(pid)?.club) });
  const q = (m) => Math.round(ask * m / feeStep(ask * m)) * feeStep(ask * m);
  const dir = p.club ? sel.person(p.club.chairmanId || p.club.managerId)?.name || `${clubShort(p.club)} yönetimi` : 'Menajer';
  let leaving = false;
  /** The selling club's answer, live: who speaks, patience, the counter, and what we can do now. */
  const tableTalk = () => {
    if (!L) return null;
    const r = L.round || 0, max = L.maxRounds || 4; const pat = L.patience == null ? null : Math.max(0, Math.min(1, L.patience));
    const patW = pat == null ? '' : pat > 0.6 ? tl('Sakin', 'Calm') : pat > 0.3 ? tl('Sabırsızlanıyor', 'Getting impatient') : pat > 0 ? tl('Masadan kalkmak üzere', 'About to walk away') : tl('Masadan kalktı', 'Walked away');
    const head = h('div', { class: 'lv-h' }, p.club ? crest(p.club, 30) : null,
      h('div', { class: 'lv-h__t' }, h('b', null, dir), h('small', null, `${p.club?.name || tl('Kulüp', 'Club')}, ${r ? tl('tur {r}/{m}', 'round {r}/{m}', { r, m: max }) : tl('görüşme açıldı', 'talks opened')}`)),
      pat != null ? h('div', { class: ['lv-pat', pat <= 0.3 && 'is-low'], role: 'meter', 'aria-valuenow': Math.round(pat * 100), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': tl('Kulübün sabrı', "The club's patience") },
        h('small', null, tl('Sabır: {w}', 'Patience: {w}', { w: patW })), h('span', { class: 'lv-pat__t' }, h('i', { style: { width: `${Math.round(pat * 100)}%` } }))) : null,
      h('span', { class: 'lv-pips', 'aria-label': tl('{r}/{m} tur', 'round {r}/{m}', { r, m: max }) }, Array.from({ length: max }, (_, i) => h('i', { class: i < r ? 'is-used' : '' }))));
    const quote = (L.text || L.reason) ? h('blockquote', { class: 'lv-q' }, L.text ? h('p', null, `“${L.text}”`) : null, L.reason ? h('small', null, L.reason) : null) : null;
    if (L.status === 'countered') {
      const c = L.counterTerms || {}; const payNow = c.parts ? Math.round((c.fee || 0) * (c.upfront ?? 0.5)) : (c.fee || 0);
      const items = [['Bonservis', fmt.money(c.fee || 0), true], c.parts ? ['Ödeme', `%${Math.round((c.upfront ?? 0.5) * 100)} peşin, ${c.parts} yıl taksit`] : null,
        (c.addons || []).length ? ['Koşullu', fmt.money(c.addons.reduce((a, x) => a + x.amount, 0))] : null, c.sellOn ? ['Sonraki satıştan', `%${c.sellOn}`] : null,
        c.swap ? ['Oyuncu + para', `${c.swap.name} (${fmt.money(c.swap.value)})`] : null, c.loan ? ['Maaş payı', `%${Math.round((c.loan.wageShare ?? 1) * 100)}`] : null].filter(Boolean);
      const lastRound = r >= max - 1;
      return h('section', { class: ['lv', 'is-counter', L.action === 'reject' && 'is-reject'], 'aria-live': 'polite', 'data-test': 'club-counter' }, head, quote,
        h('div', { class: 'lv-c' }, h('small', null, L.action === 'reject' ? 'Teklifin reddedildi; masada kalmak için istedikleri' : 'Karşı teklif'),
          h('ul', { class: 'lv-c__l' }, items.map(([k, v, big]) => h('li', { class: big ? 'is-big' : '' }, h('span', null, k), h('b', null, v))))),
        lastRound ? h('p', { class: 'lv-warn' }, icon('info', { size: 14 }), 'Son tur: bir sonraki teklif kabul edilmezse kulüp görüşmeleri bitirir.') : null,
        h('div', { class: 'lv-a' },
          btn(`Karşı teklifi kabul et`, { kind: 'pri', icon: 'check', disabled: payNow > fin.transferBudget, title: payNow > fin.transferBudget ? 'Transfer bütçesi yetmiyor' : null, attrs: { 'data-test': 'accept-counter' }, onClick: () => { const x = act.liveAccept(L.offerId); if (x && x.ok === false) { toast(x.msg || 'Kabul edilemedi', { tone: 'neg' }); return; } L = x; draw(); top(); } }),
          btn('Forma al, düzenle', { kind: 'sec', icon: 'edit', onClick: () => { load(c); draw(); toast('Karşı teklif forma alındı: değiştirip yeniden gönderebilirsin'); } }),
          btn('Masadan kalk', { kind: 'ghost', onClick: async () => { if (await confirmBox({ title: 'Görüşmeden çekil?', text: `${p.club?.name || 'Kulüp'} ile ${p.name} görüşmesi biter.`, ok: 'Masadan kalk' })) { act.liveWalk(L.offerId); L = { ...L, status: 'withdrawn' }; toast('Görüşmeden çekildin'); leaving = true; sh.close(); } } })));
    }
    if (L.status === 'agreed') {
      return h('section', { class: ['lv', 'is-ok'], 'aria-live': 'polite', 'data-test': 'club-accepted' }, head, quote,
        h('div', { class: 'lv-ok' }, icon('check', { size: 22 }), h('div', null, h('b', null, 'Kulüpler anlaştı'), h('small', null, `${L.termsText || ''} Gelen kutuna “Sözleşme görüşmesi: ${p.name}” mesajı düştü; menajerle anlaşmadan Devam edemezsin.`))),
        h('div', { class: 'lv-a' }, btn('Sözleşme görüşmesine geç', { kind: 'pri', icon: 'next', attrs: { 'data-test': 'go-contract' }, onClick: () => { leaving = true; sh.close(); openDealAt(L.mailId, L.offerId); } })));
    }
    if (['rejected', 'withdrawn', 'notForSale', 'expired'].includes(L.status)) {
      return h('section', { class: ['lv', 'is-end'], 'aria-live': 'polite' }, head, quote,
        h('div', { class: 'lv-end' }, icon('x', { size: 20 }), h('div', null, h('b', null, L.status === 'withdrawn' ? 'Görüşmeden çekildin' : 'Kulüp görüşmeleri bitirdi'), h('small', null, L.coolUntil ? `${fmt.long(L.coolUntil)} tarihine kadar bu oyuncu için yeni teklif kabul etmiyorlar.` : 'Bu oyuncu için şimdilik yeni teklif yapamazsın.'))),
        h('div', { class: 'lv-a' }, btn('Kapat', { kind: 'ghost', onClick: () => { leaving = true; sh.close(); } })));
    }
    return null;
  };
  const top = () => requestAnimationFrame(() => { const b = sh.body; if (b && b.scrollTo) b.scrollTo({ top: 0, behavior: 'smooth' }); });
  const draw = () => {
    fin = sel.finance();
    const T0 = termsOf(); const LO = act.bidOutlook?.(pid, T0) || null;
    const ch = LO ? LO.chance : typeof act.bidChanceFull === 'function' ? act.bidChanceFull(pid, T0) : act.bidChance(pid, st.fee);
    const payNow = st.parts ? Math.round(st.fee * st.upfront) : st.fee; const over = payNow > fin.transferBudget;
    const later = st.parts ? (st.fee - payNow) / st.parts : 0; const addTotal = T0.addons.reduce((a, x) => a + x.amount, 0);
    const relPaid = info.release && st.fee >= info.release && !st.parts;
    const IO = typeof sel.signOutlook === 'function' ? sel.signOutlook(pid) : null; // İlgi % with the wage budget as it stands now
    const it = info.interest; const itW = !it ? null : it.refuses ? 'Gelmek istemiyor' : it.v > 0.72 ? 'Çok istekli' : it.v > 0.48 ? 'İlgili' : it.v > 0.26 ? 'Kararsız' : 'İsteksiz';
    const balance = h('div', { class: 'bd2-bal' }, h('div', { class: 'bd2-bal__h' }, h('b', null, 'Bütçe dengesi'), h('small', null, over ? `Bu teklif için transfer bütçesine ${fmt.money(payNow - fin.transferBudget)} daha lazım: maaş bütçesinden kaydırabilirsin` : 'Transfer ve maaş bütçesini buradan dengele')), budgetSlider({ compact: true, onChange: draw }));
    const askNow = LO ? LO.ask : ask;
    // instalments, add-ons and a sell-on change what the bid is worth to the seller: compare that figure with the demand
    const worth = LO && LO.worth != null ? LO.worth : st.fee; const worthDiff = Math.abs(worth - st.fee) >= Math.max(25000, feeStep(st.fee || ask) / 2);
    const ratio = worth / Math.max(1, askNow);
    // the meter reads the club's live answer: accept now, may settle (late in talks), counter, reject with its figure, or end
    const OUT = { release: ['Kulüp reddedemez', 'acc'], accept: ['Kabul eder', 'acc'], maybe: ['Kabul edebilir', 'warn'], counter: ['Karşı teklif gelir', 'warn'], reject: ['Reddeder, rakamını söyler', 'neg'], end: ['Görüşmeyi bitirir', 'neg'] };
    const [chWord, chTone] = LO ? OUT[LO.outcome] || OUT.counter : [info.notForSale ? 'Satılık değil' : ch >= 0.85 ? 'Çok yüksek' : ch >= 0.6 ? 'Yüksek' : ch >= 0.35 ? 'Pazarlık gerekir' : ch > 0.1 ? 'Düşük' : 'Reddedilir', info.notForSale ? 'neg' : ch >= 0.7 ? 'acc' : ch >= 0.35 ? 'warn' : 'neg'];
    const fill = LO && !LO.chance ? (LO.near || 0) * 0.5 : ch;
    const patW = (v) => (v > 0.6 ? tl('sakin', 'calm') : v > 0.3 ? tl('sabırsızlanıyor', 'getting impatient') : v > 0 ? tl('masadan kalkmak üzere', 'about to walk away') : tl('tükendi', 'exhausted'));
    const meterNote = relPaid ? 'Serbest kalma bedeli karşılandı: kulüp kabul etmek zorunda.' : LO
      ? `${tl('Kulübün şu anki isteği {a} · tur {r}/{m} · sabır {w}', 'The club now asks {a} · round {r}/{m} · patience {w}', { a: fmt.money(LO.ask), r: LO.round, m: LO.maxRounds, w: patW(LO.patience) })}${LO.outcome === 'maybe' ? tl(' · alt sınırın ({f}) üstündesin; uzatmak istemezlerse kabul ederler', ' · you are above their floor ({f}); if they do not want to drag it out, they accept', { f: fmt.money(LO.floor) }) : LO.outcome === 'end' && LO.ending ? tl(' · bu tur da anlaşılmazsa kulüp görüşmeleri bitirir', ' · if this round fails too, the club ends talks') : LO.outcome === 'end' ? tl(' · bu kadar düşük teklif görüşmeyi bitirir', ' · an offer this low ends the talks') : ''}.`
      : 'Kulüp anında yanıt verir. Her tur sabrını azaltır; çok düşük teklif görüşmeyi bitirebilir.';
    const worthNote = worthDiff && !relPaid ? (worth < st.fee ? `Taksitli ödeme kulübün gözünde teklifini ${fmt.money(worth)} değerine indiriyor; peşin ödersen ya da bedeli artırırsan arayı kapatırsın.` : `Koşullu ödemeler ve sonraki satış payıyla teklifin kulübe ${fmt.money(worth)} değerinde görünüyor.`) : null;
    const step = feeStep(st.fee || ask);
    const closed = L && !['countered', 'pending', 'outbid'].includes(L.status);
    const sendLabel = !L ? 'Teklif yap' : `Yeni teklifi gönder (tur ${(L.round || 0) + 1}/${L.maxRounds || 4})`;
    body.replaceChildren(...[
      h('div', { class: 'bd2-who' }, face(p, p.club, 96),
        h('div', { class: 'bd2-who__t' }, h('b', null, p.name),
          h('span', null, p.club ? crest(p.club, 18) : null, p.club?.name || 'Serbest oyuncu'),
          h('small', null, [`${p.age} yaş`, p.pos || '', `Piyasa değeri ${fmt.money(p.value)}`].filter(Boolean).join(', '))),
        ovr(p)),
      h('div', { class: 'bd2-notes' },
        tableTalk(),
        cap0 != null && st.fee === cap0 && !L ? h('div', { class: 'bd2-cap', role: 'note' }, icon('info', { size: 16 }), h('span', null, tl('Teklif bütçene göre açıldı: transfer bütçen {b}, kulübün beklentisi {a}. Taksitle ya da maaş bütçesinden aktararak daha yükseğe çıkabilirsin.', 'The bid opens at what your budget allows: transfer budget {b}, the club wants {a}. Instalments or a move from the wage budget let you go higher.', { b: fmt.money(budget0), a: fmt.money(ask) }))) : null,
        info.release ? h('div', { class: ['bd2-rel', relPaid && 'is-on'] }, icon('euro', { size: 18 }), h('span', null, h('b', null, `Serbest kalma bedeli: ${fmt.money(info.release)}${info.relActive ? ' (küme düşme maddesi)' : ''}. `), relPaid ? 'Bu teklif maddeyi karşılıyor: kulüp reddedemez, karar oyuncunun.' : 'Peşin ödersen kulüp reddedemez; ama oyuncu yine de kalmayı seçebilir.'),
          relPaid || closed ? null : btn('Bedeli öde', { kind: 'pri', size: 's', onClick: () => { st.fee = info.release; st.parts = 0; draw(); } })) : null,
        info.notForSale && !relPaid && !L ? h('div', { class: 'bd2-nfs' }, icon('info', { size: 16 }), h('span', null, h('b', null, 'Kulübü satmak istemiyor. '), info.reason || 'Normal bir teklif büyük ihtimalle reddedilir; ancak çok yüksek bir rakam masaya oturtabilir.')) : null,
        st.swap ? h('div', { class: 'lv-swap' }, icon('swap', { size: 16 }), h('span', null, h('b', null, `Takas: ${st.swap.name}`), ` teklife dahil (değeri ${fmt.money(st.swap.value)}). Anlaşma olursa sözleşmesiyle birlikte ${p.club?.name || 'kulübe'} geçer.`), btn('Çıkar', { kind: 'ghost', size: 's', onClick: () => { st.swap = null; draw(); } })) : null,
        it && (!L || it.refuses) ? h('div', { class: ['bd2-int', it.refuses ? 'is-neg' : IO ? `is-${IO.refuses ? "neg" : IO.tone}` : it.v > 0.48 ? 'is-ok' : 'is-warn'] }, h('b', null, `Oyuncunun ilgisi: ${IO && !it.refuses ? ILGI_WORD[IO.tone] : itW}`), IO ? ilgiBadge(IO, p.name) : null,
          IO && IO.reasons.length ? h('small', null, IO.reasons.slice(0, 3).map((x) => tx(x.t)).join(', ')) : (it.reasons || []).length ? h('small', null, it.reasons.slice(0, 2).map((x) => tx(x)).join(', ')) : null,
          it.refuses ? h('small', null, 'Oyuncu kulübünüzle sözleşme görüşmeyi reddediyor. Bonservis anlaşması olsa bile imza atmaz, bu yüzden teklif gönderilemiyor.') : null) : null),
      h('div', { class: 'bd2-cmp' },
        h('section', { class: 'bd2-card is-me' }, h('small', null, L ? 'Yeni teklifin' : 'Senin teklifin'),
          h('div', { class: 'ng2-num' },
            h('div', { class: 'ng2-num__ctl' },
              h('button', { type: 'button', 'aria-label': 'Teklifi azalt', onclick: () => { st.fee = Math.max(0, st.fee - step); draw(); } }, '−'),
              h('output', { 'aria-label': 'Bonservis bedeli' }, fmt.money(st.fee)),
              h('button', { type: 'button', 'aria-label': 'Teklifi artır', onclick: () => { st.fee += step; draw(); } }, '+')),
            h('div', { class: 'ng2-num__q' }, [['%80', 0.8], ['%90', 0.9], ['İstenen', 1], ['%110', 1.1], ['%125', 1.25]].map(([l, m]) => h('button', { type: 'button', class: st.fee === q(m) ? 'is-on' : '', onclick: () => { st.fee = q(m); draw(); } }, l))))),
        h('section', { class: 'bd2-card is-them' }, h('small', null, L?.status === 'countered' ? 'Kulübün son istediği' : 'Kulübün beklentisi'),
          h('strong', { class: 'bd2-ask' }, fmt.money(L?.status === 'countered' && L.counterTerms?.fee != null ? L.counterTerms.fee : askNow)),
          h('ul', { class: 'bd2-facts' },
            worthDiff ? h('li', null, h('span', null, 'Kulübe göre değeri'), h('b', null, fmt.money(worth))) : null,
            h('li', null, h('span', null, 'Teklifin'), h('b', { class: ratio >= 1 ? 'acc' : ratio >= 0.85 ? 'warn' : 'neg' }, `%${Math.round(ratio * 100)}`)),
            info.release ? h('li', null, h('span', null, 'Serbest kalma bedeli'), h('b', null, fmt.money(info.release))) : null,
            h('li', null, h('span', null, 'Fark'), h('b', null, worth >= askNow ? `+${fmt.money(worth - askNow)}` : `−${fmt.money(askNow - worth)}`))))),
      h('div', { class: 'bd2-gap', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.min(100, ratio / 1.4 * 100)}%` }, class: ratio >= 1 ? 'is-ok' : '' }), h('span', { class: 'bd2-gap__ask', style: { left: `${100 / 1.4}%` } }, 'İstenen')),
      h('section', { class: 'bd2-terms' }, h('h3', null, 'Ödeme planı'),
        h('div', { class: 'bd2-terms__row' },
          field('Taksit', seg([{ v: 0, l: 'Tamamı peşin' }, { v: 2, l: '2 taksit' }, { v: 3, l: '3 taksit' }, { v: 4, l: '4 taksit' }], st.parts, (v) => { st.parts = v; draw(); }, { size: 's', label: 'Taksit sayısı' })),
          st.parts ? field('Peşin kısım', seg([0.2, 0.3, 0.4, 0.5, 0.6].map((v) => ({ v, l: `%${v * 100}` })), st.upfront, (v) => { st.upfront = v; draw(); }, { size: 's', label: 'Peşin oran' })) : null),
        h('div', { class: 'bd2-plan' }, h('div', null, h('small', null, 'Şimdi'), h('b', null, fmt.money(payNow))),
          st.parts ? h('div', null, h('small', null, `Sonra, ${st.parts} yıllık taksit`), h('b', null, `${st.parts} × ${fmt.money(later)}`)) : null,
          addTotal ? h('div', null, h('small', null, 'Koşullu (en çok)'), h('b', null, fmt.money(addTotal))) : null,
          h('div', { class: 'is-sum' }, h('small', null, 'Toplam (en çok)'), h('b', null, fmt.money(st.fee + addTotal)))),
        field('Sonraki satıştan pay (kulübüne)', seg([0, 10, 15, 20, 30].map((v) => ({ v, l: v ? `%${v}` : 'Yok' })), st.sellOn, (v) => { st.sellOn = v; draw(); }, { size: 's', label: 'Sonraki satıştan pay' }))),
      h('section', { class: 'bd2-adds' }, h('h3', null, 'Koşullu ödemeler'), h('p', { class: 'mu t-xs' }, 'Şart gerçekleşirse satıcı kulübe ödenir. Satıcı bunları bedelin bir kısmı gibi görür ama peşin paradan daha az değerli bulur.'),
        ADD.map(([k, l, hint]) => h('div', { class: ['bd2-add', st.adds[k] && 'is-on'] },
          h('div', { class: 'bd2-add__l' }, h('b', null, l), h('small', null, k === 'apps' || k === 'goals' ? `${hint}: ${st.addN[k]}` : hint)),
          k === 'apps' || k === 'goals' ? seg((k === 'apps' ? [15, 25, 50] : [5, 10, 20]).map((v) => ({ v, l: String(v) })), st.addN[k], (v) => { st.addN[k] = v; draw(); }, { size: 's', label: `${l} eşiği` }) : h('span'),
          seg([0, 5, 10, 20].map((v) => ({ v, l: v ? `+${fmt.money(Math.round(st.fee * v / 100 / 25000) * 25000)}` : 'Yok' })), st.adds[k], (v) => { st.adds[k] = v; draw(); }, { size: 's', label: `${l} tutarı` })))),
      h('div', { class: 'bd2-meter', role: 'meter', 'aria-valuenow': Math.round(ch * 100), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Kabul ihtimali', 'data-outcome': LO ? LO.outcome : null },
        h('div', { class: 'bd2-meter__h' }, h('strong', { class: 'bd2-meter__pc' }, `%${Math.round(ch * 100)}`), h('span', null, 'Kabul ihtimali'), h('b', { class: chTone }, chWord)),
        h('div', { class: 'bd2-meter__t' }, h('i', { class: `is-${chTone}`, style: { width: `${Math.round(fill * 100)}%` } })),
        h('small', { class: 'mu' }, meterNote), worthNote ? h('small', { class: 'mu bd2-meter__w' }, worthNote) : null),
      h('div', { class: 'bd2-side' }, h('div', { class: 'bd2-bud' },
        h('div', null, h('small', null, 'Transfer bütçesi'), h('b', null, fmt.money(fin.transferBudget)), fin.balance != null ? h('span', null, `Kulüp kasası ${fmt.money(fin.balance)}`) : null),
        h('div', null, h('small', null, st.parts ? 'Şimdi ödenecek' : 'Bu teklif'), h('b', null, fmt.money(payNow))),
        h('div', null, h('small', null, over ? 'Aşım' : 'Kalan'), h('b', { class: over ? 'neg' : 'acc' }, fmt.money(Math.abs(fin.transferBudget - payNow)))),
        h('div', { class: 'bd2-bud__bar' }, h('i', { class: over ? 'is-over' : '', style: { width: `${Math.min(100, payNow / Math.max(1, fin.transferBudget) * 100)}%` } }))),
      balance),
      dossier(p),
      h('div', { class: 'k-sh__f bd2-foot' },
        // a greyed-out "Teklif yap" says why next to it (the reason sat far up the form, off screen on a phone)
        closed ? null : (() => { const why = it?.refuses ? 'Oyuncu gelmek istemiyor; teklif gönderilemez.' : over ? tl('Bütçeyi {n} aşıyor. Bedeli düşür, taksite böl ya da maaş bütçesinden aktar.', 'Over budget by {n}. Lower the fee, pay in instalments or move money from the wage budget.', { n: fmt.money(payNow - fin.transferBudget) }) : st.fee <= 0 ? 'Bir bedel gir.' : null;
          return why ? h('small', { class: 'bd2-why', role: 'status' }, icon('info', { size: 14 }), why) : null; })(),
        btn(L && !closed ? 'Kapat (teklif masada kalır)' : 'Vazgeç', { kind: 'ghost', onClick: () => sh.close() }),
        closed ? null : btn(sendLabel, { kind: 'pri', icon: 'euro', disabled: over || st.fee <= 0 || !!it?.refuses, attrs: { 'data-test': 'send-bid' }, onClick: send }))].filter(Boolean));
  };
  const send = () => {
    const r = typeof act.liveBid === 'function' ? act.liveBid(pid, termsOf()) : null;
    if (!r) { const off = act.bid(pid, termsOf()); toast(off.msg || 'Teklif iletildi', { tone: off.ok === false ? 'neg' : '' }); sh.close(); return; }
    if (r.ok === false) { toast(r.msg || 'Teklif gönderilemedi', { tone: 'neg' }); if (r.view) { L = { ...r.view, counterTerms: null }; draw(); top(); } return; }
    L = r;
    if (L.status === 'countered' && L.counterTerms) toast(L.action === 'reject' ? 'Teklif reddedildi; kulüp ne istediğini söyledi' : 'Karşı teklif geldi', { tone: 'warn' });
    else if (L.status === 'agreed') toast('Kulüp teklifini kabul etti', { tone: 'acc' });
    draw(); top();
  };
  const sh = sheet({ title: 'Transfer görüşmesi', size: 'page', cls: 'bd2-sh', onClose: () => {
    if (!L) return;
    if (L.status === 'countered' && !leaving) { const x = act.liveLeave?.(L.offerId); if (x?.ok) toast(`Karşı teklif 3 gün masada kalacak; Teklifler ekranından dönebilirsin`); }
    if (L.status === 'agreed' && !leaving) { if (L.mailId) go(`#/gelen/${L.mailId}`); toast('Sözleşme görüşmesi seni bekliyor: bitirmeden Devam edemezsin', { tone: 'warn', key: 'blocking' }); }
    refresh();
  } }, body);
  draw();
}

/** Go to the blocking message, then open the desk on it (a route change closes open sheets, so wait for it). */
export function openDealAt(mailId, offerId) {
  const to = mailId ? `#/gelen/${mailId}` : null;
  if (!to || location.hash === to) { openDeal(offerId); return; }
  addEventListener('hashchange', () => setTimeout(() => openDeal(offerId), 30), { once: true });
  go(to);
}
/** The contract desk for an agreed purchase (blocking step), opened from the bid screen, the message or Devam. */
export function openDeal(offerId) {
  const s = typeof act.dealState === 'function' ? act.dealState(offerId) : null;
  if (!s) { toast('Transfer bulunamadı', { tone: 'neg' }); return; }
  const p = sel.player(s.pid); if (!p) return;
  if (!s.open) { toast(s.stage === 'done' ? `${p.name} transferi tamamlandı` : (s.reason || 'Bu görüşme kapandı')); return; }
  openContract(p, { id: offerId, deal: s });
}

/** Contract talks with the player's agent, as a negotiating table: our terms beside the agent's demand, row by row. */
const ROLE_L = { star: 'Yıldız', first: 'Düzenli ilk 11', rotation: 'Rotasyon', backup: 'Yedek', youth: 'Genç' };
const ROLE_ORD = ['star', 'first', 'rotation', 'backup', 'youth'];
const roundTo = (v, st) => Math.max(0, Math.round(v / st) * st);
function openContract(p, offer) {
  const T = act.talkOpen(p.id, offer ? offer.id : null);
  if (!T || !T.ok) { toast(T?.msg || 'Görüşme açılamadı.', { tone: 'neg' }); if (offer) refresh(); return; }
  let d = { ...T.demand }; let prev = { ...d };
  const ws = wageStep(d.wage);
  const st = { wage: roundTo(d.wage * 0.95, ws), years: d.years, role: d.role, release: d.release || null, signingBonus: roundTo((d.signingBonus || 0) * 0.9, ws), agentFee: roundTo((d.agentFee || 0) * 0.9, ws), goalBonus: d.goalBonus || 0, appsBonus: d.appsBonus || 0, titleBonus: d.titleBonus || 0, relRelease: d.relRelease || null, round: T.round, max: T.maxRounds, done: null };
  const agentName = T.agent ? `Menajer ${T.agent}` : 'Menajer';
  const KL = { wage: ['Maaş', fmt.wage], years: ['Süre', (v) => `${v} yıl`], role: ['Rol', (v) => ROLE_L[v] || v], release: ['Serbest kalma', (v) => (v ? fmt.money(v) : 'yok')], signingBonus: ['İmza parası', fmt.money], agentFee: ['Menajer ücreti', fmt.money], appsBonus: ['Maç primi', fmt.money], goalBonus: ['Gol primi', fmt.money], titleBonus: ['Şampiyonluk primi', fmt.money] };
  /** What the agent changed in his counter, as short lines. */
  const movedList = (ch) => (ch || []).filter((c) => KL[c.k]).map((c) => h('li', null, h('span', null, KL[c.k][0]), h('s', null, KL[c.k][1](c.from)), icon('right', { size: 12 }), h('b', null, KL[c.k][1](c.to))));
  let lastMoves = null;
  const said = h('div', { class: 'ng2-say', 'aria-live': 'polite' });
  const table = h('div', { class: 'ng2-tbl', role: 'table', 'aria-label': 'Sözleşme şartları' });
  const foot = h('div', { class: 'ng2-sumwrap' });
  const bar = h('div', { class: 'ng2-foot' });
  const say = (text, tone = '') => said.replaceChildren(h('span', { class: 'ng2-say__who', 'aria-hidden': 'true' }, 'M'), h('div', null, h('small', null, agentName), h('p', { class: tone ? `is-${tone}` : '' }, text),
    lastMoves && lastMoves.length ? h('ul', { class: 'lv-moves', 'aria-label': 'Menajerin karşı teklifi' }, lastMoves) : null));
  const blockNote = offer ? h('div', { class: 'lv-block', role: 'note' }, icon('info', { size: 16 }), h('span', null, h('b', null, 'Bu görüşme bitmeden Devam edemezsin. '), 'Anlaşabilir, menajer masadan kalkabilir ya da transferden vazgeçebilirsin.')) : null;
  say(T.text || 'Şartları konuşalım.');
  const offerOf = () => ({ wage: st.wage, years: st.years, role: st.role, release: st.release, signingBonus: st.signingBonus, agentFee: st.agentFee, goalBonus: st.goalBonus, appsBonus: st.appsBonus, titleBonus: st.titleBonus, relRelease: st.relRelease });

  /** One term: label and hint, the agent's demand with how far our offer is from it, our control. */
  const row = (k, label, hint, control, want, vd, changed) => h('div', { class: ['ng2-r', `ng2-r--${k}`], role: 'row' },
    h('div', { class: 'ng2-r__l', role: 'rowheader' }, h('b', null, label), hint && h('small', null, hint)),
    h('div', { class: ['ng2-r__them', changed && 'is-moved'], role: 'cell' }, h('b', null, want), h('small', { class: `is-${vd.tone}` }, vd.t)),
    h('div', { class: 'ng2-r__me', role: 'cell' }, control));
  const grp = (t) => h('div', { class: 'ng2-g', role: 'row' }, h('span', { role: 'rowheader', 'aria-level': 3 }, t));
  /** Our number against theirs: met, short by, or over by. */
  const vNum = (mine, want, f) => { const x = (mine || 0) - (want || 0); return Math.abs(x) < 1 ? { tone: 'ok', t: 'Karşılıyor' } : x < 0 ? { tone: 'no', t: `${f(-x)} eksik` } : { tone: 'mu', t: `${f(x)} fazla` }; };
  /** The agent's answer to these terms, read exactly as career/contracts.js propose() decides it (score ≥ 0 accepts, < −0.45 or the last round walks). */
  const verdict = (pv) => {
    const left = st.max - st.round; const last = left <= 1;
    const walkCost = offer ? 'transfer bozulur ve haberi çıkar' : 'oyuncu bir süre sözleşme konuşmak istemez';
    if (pv.score >= 0) return { tone: 'acc', l: 'Kabul eder', t: (offer ? 'Menajer evet der; ardından sağlık kontrolü ve imza gelir.' : 'Menajer evet der; yeni sözleşme hemen imzalanır.') + (pv.score > 0.2 ? ' Talebin epey üstündesin, bir kısmını geri çekebilirsin.' : '') };
    if (last) return { tone: 'neg', l: 'Masadan kalkar', t: `Bu son teklif hakkın. Kabul etmezse görüşme biter: ${walkCost}.` };
    if (pv.score < -0.45) return { tone: 'neg', l: 'Masadan kalkar', t: `Aradaki fark çok büyük; menajer karşı teklif bile vermez, ${walkCost}.` };
    return { tone: 'warn', l: 'Karşı teklif verir', t: `Bu haliyle kabul etmez; talebini biraz indirip karşılık verir. Sonra ${left - 1} teklif hakkın kalır.` };
  };
  const big = (v, step, fmtv, onChange, label, quick) => h('div', { class: 'ng2-num' },
    h('div', { class: 'ng2-num__ctl' },
      h('button', { type: 'button', 'aria-label': `${label} azalt`, onclick: () => onChange(Math.max(0, v - step)) }, '−'),
      h('output', { 'aria-label': label }, fmtv(v)),
      h('button', { type: 'button', 'aria-label': `${label} artır`, onclick: () => onChange(v + step) }, '+')),
    quick && h('div', { class: 'ng2-num__q' }, quick.map(([l, x]) => h('button', { type: 'button', class: x === v ? 'is-on' : '', onclick: () => onChange(x) }, l))));

  /** Wage budget under the table: room, this offer's share, and moving money between the transfer and wage budgets. */
  const budget = () => {
    const f = sel.finance(); const bill = f.wageBill || 0; const cap = f.wageBudget || 0;
    const add = Math.max(0, st.wage - (T.cur && !offer ? T.cur.wage : 0));
    const after = bill + add; const room = cap - bill; const left = cap - after; const over = left < 0;
    const pct = (v) => `${Math.max(0, Math.min(100, v / Math.max(1, Math.max(cap, after)) * 100))}%`;
    const shift = (w) => { const r = act.shiftBudget(w); if (r && r.ok === false) toast(r.msg, { tone: 'neg' }); else toast(w > 0 ? `Maaş bütçesine haftalık ${fmt.wage(w)} aktarıldı` : `Transfer bütçesine ${fmt.money(-w * 78)} aktarıldı`); draw(); };
    const steps = [10000, 50000, 100000].filter((w) => w * 78 <= f.transferBudget);
    const need = over ? Math.ceil(-left / 1000) * 1000 : 0;
    return h('section', { class: 'ng2-bud', 'aria-label': 'Maaş bütçesi' },
      h('div', { class: 'ng2-bud__top' },
        h('div', null, h('small', null, 'Haftalık maaş bütçesi'), h('b', null, fmt.wage(cap))),
        h('div', null, h('small', null, 'Şu anki maaşlar'), h('b', null, fmt.wage(bill))),
        h('div', null, h('small', null, offer ? 'Bu teklif ekler' : 'Zam tutarı'), h('b', null, `+${fmt.wage(add)}`)),
        h('div', null, h('small', null, over ? 'Bütçe aşımı' : 'Teklif sonrası boşluk'), h('b', { class: over ? 'neg' : 'ok' }, fmt.wage(Math.abs(left))))),
      h('div', { class: 'ng2-bud__bar', 'aria-hidden': 'true' }, h('i', { class: 'is-bill', style: { width: pct(bill) } }), h('i', { class: ['is-add', over && 'is-over'], style: { width: pct(Math.min(add, Math.max(0, room)) || (over ? 0 : add)) } }), over ? h('i', { class: 'is-over', style: { width: pct(-left) } }) : null, h('em', { style: { left: pct(cap) } })),
      h('div', { class: 'ng2-bud__move' },
        h('span', null, h('small', null, 'Transfer bütçesi'), h('b', null, fmt.money(f.transferBudget))),
        h('div', { class: 'ng2-bud__btns' },
          need && need * 78 <= f.transferBudget ? h('button', { type: 'button', class: 'is-pri', onclick: () => shift(need) }, `Aşımı kapat: +${fmt.wage(need)}`) : null,
          steps.map((w) => h('button', { type: 'button', onclick: () => shift(w), 'data-tip': `${fmt.money(w * 78)} transfer bütçesinden` }, `+${fmt.wage(w)}`)),
          left > 10000 ? h('button', { type: 'button', onclick: () => shift(-Math.floor(left / 10000) * 10000), 'data-tip': 'Kullanılmayan maaş bütçesini transfere aktar' }, `Boşluğu transfere aktar`) : null),
        h('small', { class: 'mu' }, 'Haftalık 1 € maaş, transfer bütçesinden 78 € eder.')));
  };
  const draw = () => {
    const pv = act.talkPreview(T.id, offerOf());
    const moved = (k) => prev[k] !== d[k];
    const relOpts = d.release ? [{ v: null, l: 'Yok' }, { v: d.release, l: fmt.money(d.release) }, { v: roundTo(d.release * 1.4, 100000), l: fmt.money(roundTo(d.release * 1.4, 100000)) }] : [{ v: null, l: 'Yok' }, { v: roundTo(p.value * 2, 100000), l: fmt.money(roundTo(p.value * 2, 100000)) }];
    if (!relOpts.some((o) => o.v === st.release)) relOpts.push({ v: st.release, l: fmt.money(st.release) });
    const ri = ROLE_ORD.indexOf(st.role) - ROLE_ORD.indexOf(d.role); const dy = st.years - d.years;
    const relV = d.release ? (st.release == null ? { tone: 'no', t: 'Madde istiyor' } : st.release === d.release ? { tone: 'ok', t: 'Karşılıyor' } : st.release < d.release ? { tone: 'ok', t: 'Oyuncunun lehine' } : { tone: 'no', t: 'Bedel talepten yüksek' }) : (st.release == null ? { tone: 'ok', t: 'Karşılıyor' } : { tone: 'mu', t: 'Madde sen koyuyorsun' });
    const rrOpts = [{ v: null, l: 'Yok' }, ...[0.6, 0.8, 1.2].map((m) => { const v = roundTo(p.value * m + 1e5, 100000); return { v, l: fmt.money(v) }; })];
    if (d.relRelease && !rrOpts.some((o) => o.v === d.relRelease)) rrOpts.push({ v: d.relRelease, l: fmt.money(d.relRelease) });
    const bStep = Math.max(1000, roundTo(st.wage / 20, 1000));
    table.replaceChildren(
      h('div', { class: 'ng2-r ng2-r--h', role: 'row' }, h('span', { role: 'columnheader' }, 'Şart'), h('span', { role: 'columnheader' }, 'Menajerin talebi'), h('span', { role: 'columnheader' }, 'Senin teklifin')),
      grp('Maaş, süre ve rol'),
      row('wage', 'Haftalık maaş', T.cur ? `Şu an ${fmt.wage(T.cur.wage)}` : 'Kulübün maaş yükü artar',
        big(st.wage, wageStep(st.wage), fmt.wage, (v) => { st.wage = v; draw(); }, 'Haftalık maaş', [['%90', roundTo(d.wage * 0.9, ws)], ['%95', roundTo(d.wage * 0.95, ws)], ['Talep', roundTo(d.wage, ws)]]),
        fmt.wage(d.wage), vNum(st.wage, d.wage, fmt.wage), moved('wage')),
      row('years', 'Süre', 'Talepten iki yıl sapma itiraz getirir', seg([1, 2, 3, 4, 5].map((v) => ({ v, l: `${v} yıl` })), st.years, (v) => { st.years = v; draw(); }, { label: 'Süre' }), `${d.years} yıl`,
        !dy ? { tone: 'ok', t: 'Karşılıyor' } : Math.abs(dy) < 2 ? { tone: 'mu', t: `${Math.abs(dy)} yıl ${dy > 0 ? 'uzun' : 'kısa'}, sorun etmez` } : { tone: 'no', t: dy > 0 ? 'Bu kadar uzun istemiyor' : 'Daha uzun istiyor' }, moved('years')),
      row('role', 'Kadrodaki rolü', 'Verdiğin rol bir sözdür; tutmazsan morali düşer', seg(ROLE_ORD.slice(0, 4).map((v) => ({ v, l: ROLE_L[v] })), st.role, (v) => { st.role = v; draw(); }, { label: 'Rol' }), ROLE_L[d.role],
        !ri ? { tone: 'ok', t: 'Karşılıyor' } : ri > 0 ? { tone: 'no', t: 'Daha büyük rol istiyor' } : { tone: 'mu', t: 'Talebin üstünde' }, moved('role')),
      grp('Maddeler'),
      row('release', 'Serbest kalma maddesi', d.release ? 'Bu bedeli ödeyen kulüp oyuncuyla görüşebilir' : 'Bu bedeli ödeyen kulüp oyuncuyla görüşebilir', seg(relOpts, st.release, (v) => { st.release = v; draw(); }, { label: 'Serbest kalma maddesi' }), d.release ? fmt.money(d.release) : 'İstemiyor', relV, moved('release')),
      row('rr', 'Küme düşme maddesi', 'Küme düşersek bu bedeli ödeyen kulüp onu alabilir', seg(rrOpts, st.relRelease, (v) => { st.relRelease = v; draw(); }, { label: 'Küme düşme maddesi' }), d.relRelease ? fmt.money(d.relRelease) : 'İstemiyor',
        d.relRelease && st.relRelease == null ? { tone: 'no', t: 'Madde istiyor' } : !d.relRelease && st.relRelease != null ? { tone: 'mu', t: 'Madde sen koyuyorsun' } : { tone: 'ok', t: 'Karşılıyor' }, moved('relRelease')),
      grp('Primler'),
      row('gb', 'Gol primi', 'Attığı her gol için, maç günü ödenir', big(st.goalBonus, bStep, fmt.money, (v) => { st.goalBonus = v; draw(); }, 'Gol primi'), d.goalBonus ? fmt.money(d.goalBonus) : 'İstemiyor', vNum(st.goalBonus, d.goalBonus, fmt.money), moved('goalBonus')),
      row('ab', 'Maç primi', 'Forma giydiği her maç için', big(st.appsBonus, bStep, fmt.money, (v) => { st.appsBonus = v; draw(); }, 'Maç primi'), d.appsBonus ? fmt.money(d.appsBonus) : 'İstemiyor', vNum(st.appsBonus, d.appsBonus, fmt.money), moved('appsBonus')),
      row('tb', 'Şampiyonluk primi', 'Lig şampiyonu olursak sezon sonunda bir kez', big(st.titleBonus, Math.max(ws, roundTo((d.titleBonus || 0) / 8, ws)), fmt.money, (v) => { st.titleBonus = v; draw(); }, 'Şampiyonluk primi'), d.titleBonus ? fmt.money(d.titleBonus) : 'İstemiyor', vNum(st.titleBonus, d.titleBonus, fmt.money), moved('titleBonus')),
      grp('Bir kerelik ödemeler'),
      row('sb', 'İmza parası', 'İmzada oyuncuya ödenir', big(st.signingBonus, Math.max(ws, roundTo((d.signingBonus || 0) / 10, ws)), fmt.money, (v) => { st.signingBonus = v; draw(); }, 'İmza parası'), fmt.money(d.signingBonus || 0), vNum(st.signingBonus, d.signingBonus, fmt.money), moved('signingBonus')),
      row('agent', 'Menajer ücreti', 'Talebin %85 altı menajeri kızdırır', big(st.agentFee, Math.max(ws, roundTo((d.agentFee || 0) / 10, ws)), fmt.money, (v) => { st.agentFee = v; draw(); }, 'Menajer ücreti'), fmt.money(d.agentFee || 0), vNum(st.agentFee, d.agentFee, fmt.money), moved('agentFee')));
    if (st.done) return;
    const vd = verdict(pv); const left = st.max - st.round; const yrs = st.years || d.years;
    foot.replaceChildren(
      h('section', { class: 'ng2-sum', 'aria-label': 'Teklifin değerlendirmesi' },
        h('div', { class: 'ng2-sum__m' },
          h('h3', null, 'Teklifi şimdi sunarsan'),
          h('p', { class: `ng2-sum__v is-${vd.tone}` }, h('b', null, vd.l), ' ', vd.t),
          pv.reasons?.length ? h('div', { class: 'ng2-sum__r' }, h('small', null, 'Menajerin itirazları'), h('ul', null, pv.reasons.map((r) => h('li', null, r)))) : null),
        h('dl', { class: 'ng2-sum__k' },
          h('div', null, h('dt', null, `Maaş, ${yrs} yıl`), h('dd', null, fmt.money(st.wage * 52 * yrs))),
          h('div', null, h('dt', null, 'İmza parası'), h('dd', null, fmt.money(st.signingBonus || 0))),
          h('div', null, h('dt', null, 'Menajer ücreti'), h('dd', null, fmt.money(st.agentFee || 0))),
          h('div', { class: 'is-tot' }, h('dt', null, 'Toplam maliyet'), h('dd', null, fmt.money(pv.totalCost))),
          h('small', null, 'Primler performansa bağlı; toplama dahil değil.'))),
      budget());
    bar.replaceChildren(
      h('div', { class: 'ng2-live' },
        h('div', { class: 'ng2-live__v' }, h('small', null, 'Menajerin yanıtı'), h('b', { class: vd.tone, 'aria-live': 'polite' }, vd.l)),
        h('div', { class: 'ng2-live__m', role: 'meter', 'aria-valuenow': Math.round(pv.meter * 100), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Kabule yakınlık', 'data-tip': 'Çizginin sağı kabul' }, h('i', { class: `is-${vd.tone}`, style: { width: `${Math.round(pv.meter * 100)}%` } }), h('em', { 'aria-hidden': 'true' })),
        h('div', { class: 'ng2-live__r' }, h('small', null, 'Teklif hakkı'), h('span', { class: 'ng2-pips', 'aria-label': `${left} / ${st.max} hak kaldı` }, Array.from({ length: st.max }, (_, i) => h('i', { class: i < left ? '' : 'is-used' }))))),
      h('div', { class: 'k-sh__f' }, offer ? btn('Transferden vazgeç', { kind: 'ghost', icon: 'x', attrs: { 'data-test': 'cancel-deal' }, onClick: cancel }) : null,
        btn(offer ? 'Sonra devam et' : 'Masadan kalk', { kind: 'ghost', onClick: () => sh.close() }), btn('Teklifi sun', { kind: 'pri', attrs: { 'data-test': 'offer-contract' }, onClick: propose })));
  };
  const cancel = async () => {
    if (!(await confirmBox({ title: `${p.name} transferinden vazgeç?`, text: 'Kulüplerin anlaşması bozulur ve haberi çıkar. Bu oyuncu için bir süre yeniden görüşemeyebilirsin.', ok: 'Vazgeç', danger: true }))) return;
    const r = act.dealCancel(offer.id); toast(r?.msg || 'Transferden vazgeçildi', { tone: r?.ok === false ? 'neg' : '' }); if (r?.ok !== false) { st.done = 'cancel'; sh.close(); refresh(); }
  };
  /** After the agent said yes: medical, the move (now or on the window's opening day), or what still blocks it. */
  const dealEnd = (r) => {
    const deal = r.deal;
    if (['done', 'waiting', 'collapsed', 'withdrawn'].includes(deal)) blockNote?.remove();
    requestAnimationFrame(() => foot.scrollIntoView?.({ block: 'center', behavior: 'smooth' }));
    const fail = (title, text) => { foot.replaceChildren(h('div', { class: 'ng2-deal is-fail' }, h('b', null, title), h('small', null, text))); bar.replaceChildren(h('div', { class: 'k-sh__f' }, btn('Kapat', { kind: 'ghost', onClick: () => sh.close() }))); };
    if (deal === 'done') {
      foot.replaceChildren(h('div', { class: 'ng2-deal', 'data-test': 'signed' }, h('b', null, `${p.name} resmen kulübümüzde`), h('small', null, `${fmt.wage(st.wage)}, ${st.years} yıl, ${ROLE_L[st.role].toLocaleLowerCase('tr')}. Sağlık kontrolü tamam, imzalar atıldı.`)));
      bar.replaceChildren(h('div', { class: 'k-sh__f' }, btn('İmza töreni', { kind: 'pri', icon: 'check', attrs: { 'data-test': 'sign' }, onClick: () => { sh.close(); reveal(p.id); } })));
    } else if (deal === 'waiting') {
      const s2 = act.dealState(offer.id);
      foot.replaceChildren(h('div', { class: 'ng2-deal', 'data-test': 'signed' }, h('b', null, `${p.name} ile her şey tamam`), h('small', null, `Transfer dönemi açıldığında (${s2?.completeOn ? fmt.long(s2.completeOn) : 'ilk gün'}) resmen katılacak.`)));
      bar.replaceChildren(h('div', { class: 'k-sh__f' }, btn('Tamam', { kind: 'pri', icon: 'check', onClick: () => { sh.close(); refresh(); } })));
    } else if (deal === 'medical' && r.needsDecision) {
      foot.replaceChildren(h('div', { class: 'ng2-deal is-warn' }, h('b', null, 'Sağlık kontrolünde risk'), h('small', null, r.medical?.text || r.dealMsg || 'Doktorlar bir risk gördü.')));
      const pick = (c) => { const x = act.dealMedical(offer.id, c); dealEnd({ deal: x.deal, dealMsg: x.msg }); if (x.deal === 'collapsed' || x.deal === 'withdrawn') fail('Transfer gerçekleşmedi', x.msg || ''); };
      bar.replaceChildren(h('div', { class: 'k-sh__f' }, btn('Vazgeç', { kind: 'ghost', onClick: () => pick('withdraw') }), btn('Bedeli %15 düşürmeyi dene', { kind: 'sec', onClick: () => pick('renegotiate') }), btn('Yine de imzala', { kind: 'pri', onClick: () => pick('proceed') })));
    } else if (deal === 'terms') {
      foot.replaceChildren(h('div', { class: 'ng2-deal is-warn' }, h('b', null, 'İmza bekliyor'), h('small', null, r.dealMsg || 'Yönetim onayı gerekiyor.')), budget());
      bar.replaceChildren(h('div', { class: 'k-sh__f' }, btn('Transferden vazgeç', { kind: 'ghost', icon: 'x', onClick: cancel }), btn('İmzayı tamamla', { kind: 'pri', icon: 'check', onClick: () => { const x = act.dealFinish(offer.id); if (x.ok === false && x.deal === 'terms') toast(x.msg || 'Hâlâ onay yok', { tone: 'neg' }); dealEnd({ ...x, dealMsg: x.msg }); } })));
    } else if (deal === 'collapsed' || deal === 'withdrawn') fail('Transfer gerçekleşmedi', r.dealMsg || 'Anlaşma bozuldu; haberi çıktı.');
  };
  const propose = () => {
    const r = act.talkPropose(T.id, offerOf());
    // the agent's answer sits at the top of the window: bring it into view (on a phone the button is at the bottom, the
    // reply off screen, and "Teklifi sun" looked like it did nothing)
    const showSaid = () => requestAnimationFrame(() => said.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
    if (!r || r.ok === false) { say(r?.msg || 'Görüşme sürdürülemedi.', 'neg'); showSaid(); return; }
    st.round = r.round ?? st.round + 1; prev = { ...d }; if (r.demand) d = { ...r.demand };
    lastMoves = r.status === 'counter' ? movedList(r.changes) : null;
    if (r.status === 'accepted') {
      st.done = 'deal'; say(r.text || 'Anlaştık.', 'acc'); draw();
      if (offer) { dealEnd(r); return; }
      foot.replaceChildren(h('div', { class: 'ng2-deal' }, h('b', null, `${p.name} sözleşmesini uzattı`), h('small', null, `${fmt.wage(st.wage)}, ${st.years} yıl, ${ROLE_L[st.role].toLocaleLowerCase('tr')}`)));
      bar.replaceChildren(h('div', { class: 'k-sh__f' }, btn('Tamam', { kind: 'pri', icon: 'check', attrs: { 'data-test': 'sign' }, onClick: () => { sh.close(); toast(`${p.name} sözleşmesini uzattı`); refresh(); } })));
    } else if (r.status === 'walked') {
      st.done = 'walk'; say(r.text || 'Görüşmeleri burada bitiriyoruz.', 'neg'); draw(); if (offer) blockNote?.remove(); requestAnimationFrame(() => foot.scrollIntoView?.({ block: 'center' }));
      foot.replaceChildren(h('div', { class: 'ng2-deal is-fail' }, h('b', null, 'Menajer masadan kalktı'), h('small', null, offer ? 'Transfer bozuldu; haberi çıktı. Devam artık serbest.' : 'Oyuncu bir süre yeniden görüşmek istemeyecek.'))); bar.replaceChildren(h('div', { class: 'k-sh__f' }, btn('Kapat', { kind: 'ghost', onClick: () => sh.close() })));
    } else { say(r.text || 'Biraz daha yaklaşmamız lazım.'); draw(); showSaid(); }
  };
  const sh = sheet({ title: offer ? 'Sözleşme görüşmesi' : 'Sözleşme yenileme', size: 'page', cls: 'ng2', onClose: () => { if (offer && !st.done) { const b = sel.blocking?.(); if (b && b.offerId === offer.id) toast('Görüşme açık kaldı: sonuçlanmadan Devam edemezsin', { tone: 'warn', key: 'blocking' }); } if (offer) refresh(); } },
    h('div', { class: 'ng2-who' }, face(p, p.club, 64), h('div', null, h('b', null, p.name), h('small', null, `${p.age} yaş, ${POS[p.pos[0]]?.[1] || p.pos[0]}, değer ${fmt.money(p.value)}`)),
      T.cur ? h('dl', { class: 'ng2-who__c' }, h('div', null, h('dt', null, offer ? 'Kulübündeki maaşı' : 'Şu anki maaşı'), h('dd', null, fmt.wage(T.cur.wage))), T.cur.until ? h('div', null, h('dt', null, 'Sözleşme bitişi'), h('dd', null, fmt.until(T.cur.until))) : null, !offer && T.cur.role ? h('div', null, h('dt', null, 'Rolü'), h('dd', null, ROLE_L[T.cur.role] || T.cur.role)) : null) : null, ovr(p)),
    blockNote, said, table, foot, bar);
  draw();
  // resumed after the agent already agreed (e.g. the wage budget held the signature): straight to the signing step
  if (offer && T.status === 'accepted') { st.done = 'deal'; say('Şartlarda anlaştık; imza bekliyor.', 'acc'); const stg = offer.deal?.stage || 'terms'; dealEnd({ deal: stg, needsDecision: stg === 'medical', medical: offer.deal?.medical, dealMsg: 'İmzayı tamamlamak için tekrar dene.' }); }
}

/** New-signing reveal with the club's shirt. */
export function reveal(pid) {
  const p = sel.player(pid); const club = sel.me().club;
  const host = h('div', { class: 'ng-scene' });
  const quote = Script() ? Script().signingQuote('general', { kulup: club.name, oyuncu: p.name, lakap: club.nick || club.short }) : '';
  let scene = null;
  sheet({ title: 'Yeni transfer', size: 'l', onClose: () => scene?.stop() }, host, quote ? h('blockquote', { class: 'ng-quote t-prose' }, `“${quote}”`) : null,
    h('div', { class: 'k-sh__f' }, btn('Profili aç', { kind: 'sec', href: `#/oyuncu/${p.id}` }), btn('Taktikte yerleştir', { kind: 'pri', href: '#/taktik' })));
  mountScene(host, 'signing', { club, colors: club.colors, names: [p.name.split(' ').slice(-1)[0]], number: p.squadNo || 99, subline: `${p.age} yaş, ${POS[p.pos[0]]?.[1] || ''}` }).then((c) => { scene = c; }).catch(() => host.classList.add('is-static'));
}

// ------------------------------------------------------------------ shared
/** Window name for text: the port says 'Ara'/'Yaz'; English 'Ara' must read January, not the verb 'search'. */
const winEn = (w) => (w.name === 'Ara' ? 'January' : 'Summer');
function transferHead(sub, o = {}) {
  const fin = sel.finance(); const w = sel.window();
  const line = w.open ? (w.days > 0 ? tl('{n} transfer dönemi açık, {d} gün kaldı', '{n} transfer window open, {d} days left', { n: tl(w.name, winEn(w)), d: w.days }) : tl('{n} transfer dönemi açık, son gün', '{n} transfer window open, last day', { n: tl(w.name, winEn(w)) })) : (w.opens ? tl('{n} dönemi {d} tarihinde açılıyor', '{n} window opens on {d}', { n: tl(w.name, winEn(w)), d: fmt.long(w.opens) }) : 'Transfer dönemi kapalı');
  // the tab's own name goes to the top bar; the line under it always tells the window
  return pageHead({ title: o.title || sub || 'Transfer', sub: line,
    kpis: o.kpis === false ? null : [{ l: 'Transfer bütçesi', v: fmt.money(fin.transferBudget) }, { l: 'Maaş alanı', v: fmt.money(Math.max(0, fin.wageBudget - (fin.wageBill ?? fin.wages))), sub: '/hf' }, { l: 'Takip', v: String(sel.shortlist().length), sub: 'oyuncu' }] });
}
function playerCell(p) { return h('span', { class: 'k-cellname' }, face(p, p.club, 28), h('span', { class: 'k-cellname__t' }, h('a', { href: `#/oyuncu/${p.id}`, class: 'k-cellname__n' }, p.name), h('small', null, `${(p.club ? clubShort(p.club) : 'Serbest')}, ${natName(p.nat)}`))); }
const eyeBtn = (p) => h('button', { type: 'button', class: ['k-ibtn', p.shortlisted && 'is-on'], 'aria-pressed': String(!!p.shortlisted), 'aria-label': p.shortlisted ? 'Takipten çıkar' : 'Takibe al', 'data-tip': p.shortlisted ? 'Takipten çıkar' : 'Takibe al', onclick: () => act.toggleShortlist(p.id) }, icon(p.shortlisted ? 'eyeOn' : 'eye', { size: 16 }));

/** One player's transfer actions: the row's ⋯ button, right click and long press open the same menu. */
function playerMenu(p) {
  const own = !!p.own;
  return [
    { l: 'Profili aç', icon: 'user', href: `#/oyuncu/${p.id}` },
    own ? null : { l: 'Teklif yap', icon: 'euro', run: () => openBid(p.id) },
    own ? null : { l: p.shortlisted ? 'Takipten çıkar' : 'Takibe al', icon: p.shortlisted ? 'eyeOn' : 'eye', run: () => { act.toggleShortlist(p.id); toast(p.shortlisted ? `${p.name} takipten çıkarıldı` : `${p.name} takip listesine eklendi`); } },
    own || !act.scout || (p.kn ?? 100) >= 100 ? null : { l: 'Gözlemci gönder', icon: 'scout', run: () => scoutPlayer(p.id) },
    { l: 'Karşılaştırmaya ekle', icon: 'columns', run: () => cmpAdd(p.id) },
    '-',
    { l: 'Benzer oyuncuları ara', icon: 'search', run: () => { const x = pos0(p); ui.f = { attrs: [], strict: false, pos: x ? [x] : [], ageMax: p.age ? p.age + 2 : undefined }; if (ui.f.ageMax == null) delete ui.f.ageMax; ui.sort = null; go('#/transfer/arama'); refresh(); }, hint: 'Aynı mevki, benzer yaş' },
    p.club ? { l: `${clubShort(p.club)} kulübünü aç`, icon: 'shield', href: `#/kulupler/${p.club.id}` } : null];
}
const menuBtn = (p) => ctxBtn(() => playerMenu(p), { title: () => p.name, label: 'Diğer işlemler' });

// ------------------------------------------------------------------ summary strip (search + centre)
/** Grades a scout report counts as a recommendation. */
const REC_GRADES = new Set(['A+', 'A', 'B+']);
const gradeTone = (g) => (/^A/.test(g || '') ? 'acc' : /^B/.test(g || '') ? 'ok' : g === 'C' ? 'warn' : 'neg');
/** Scout reports by player id (one read per render). */
const reportMap = () => { const m = new Map(); for (const r of sel.scouting().reports || []) if (r && r.pid != null) m.set(r.pid, r); return m; };
// ------------------------------------------------------------------ centre
/** Squad units the centre reads needs for: positions, how many a squad of this size wants, and the strength line. */
const UNITS = [
  { k: 'gk', l: 'Kaleci', pos: ['GK'], want: 2, line: 'gk', q: ['GK'] },
  { k: 'cb', l: 'Stoper', pos: ['DC'], want: 4, line: 'def', q: ['DC'] },
  { k: 'fb', l: 'Bek', pos: ['DR', 'DL', 'WBR', 'WBL'], want: 4, line: 'def', q: ['DR', 'DL'] },
  { k: 'cm', l: 'Merkez orta saha', pos: ['DM', 'MC', 'AMC'], want: 5, line: 'mid', q: ['DM', 'MC', 'AMC'] },
  { k: 'w', l: 'Kanat', pos: ['MR', 'ML', 'AMR', 'AML'], want: 4, line: 'mid', q: ['AMR', 'AML', 'MR', 'ML'] },
  { k: 'st', l: 'Forvet', pos: ['ST'], want: 3, line: 'att', q: ['ST'] },
];
const pos0 = (p) => (Array.isArray(p.pos) ? p.pos[0] : String(p.pos || '').split(',')[0]);
/**
 * Unit by unit: who plays there (main position first, then those who can cover), the best two, average age, contracts
 * running out this season and the line's rank in the league. A status word ranks the needs: Eksik, İnce, Yaşlanıyor, Sözleşme, Yeterli.
 */
function squadNeeds() {
  const sq = (sel.squad() || []);
  const str = sel.squadStrength?.() || null; const today = sel.date();
  return UNITS.map((u) => {
    const main = sq.filter((p) => u.pos.includes(pos0(p)));
    const cover = sq.filter((p) => !main.includes(p) && (p.pos || []).slice(1).some((x) => u.pos.includes(x)));
    const best = main.slice().sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0));
    const top = best.slice(0, u.want <= 2 ? 1 : 2);
    const age = top.length ? top.reduce((s, p) => s + (p.age || 0), 0) / top.length : 0;
    const ending = main.filter((p) => p.until && fmt.diff(today, p.until) <= 183).length;
    const ln = str?.lines?.[u.line] || null;
    const st = main.length < u.want - 1 ? ['Eksik', 'neg', 3] : main.length < u.want ? ['İnce', 'warn', 2] : age >= 31 ? ['Yaşlanıyor', 'warn', 1] : ending >= Math.max(1, Math.ceil(main.length / 2)) ? ['Sözleşme', 'warn', 1] : ['Yeterli', 'ok', 0];
    return { ...u, main, cover, best, age, ending, rank: ln?.rank ?? null, n: str?.n ?? null, st };
  });
}
/** Window clock: days left over the window's length, or the opening date when shut. */
function windowCard(w) {
  const len = w.name === 'Ara' ? 31 : 70; const left = w.open ? Math.max(0, w.days ?? 0) : 0;
  const pct = w.open ? Math.max(4, Math.min(100, Math.round((1 - left / len) * 100))) : 0;
  return h('a', { class: ['gx-trw', w.open ? 'is-open' : 'is-shut', w.open && left <= 3 && 'is-late'], href: '#/transfer/son-gun' },
    h('small', null, tl('{n} transfer dönemi', '{n} transfer window', { n: tl(w.name, winEn(w)) })),
    h('b', null, w.open ? (left ? `${left} gün` : 'Son gün') : 'Kapalı'),
    h('span', null, w.open ? (w.closes ? `Kapanış ${fmt.long(w.closes)}` : 'Dönem açık') : (w.opens ? `${fmt.long(w.opens)} açılıyor` : 'Dönem dışı')),
    h('i', { class: 'gx-trw__bar', 'aria-hidden': 'true' }, h('em', { style: { width: `${pct}%` } })));
}
function budgetCard(fin) {
  const bill = fin.wageBill ?? fin.wages ?? 0; const wb = fin.wageBudget || 0; const room = Math.max(0, wb - bill);
  const used = wb ? Math.min(100, Math.round(bill / wb * 100)) : 0;
  return h('a', { class: 'gx-trb', href: '#/finans' },
    h('div', null, h('small', null, 'Transfer bütçesi'), h('b', null, fmt.money(fin.transferBudget)), fin.balance != null ? h('span', null, `Kulüp kasası ${fmt.money(fin.balance)}`) : null),
    h('div', null, h('small', null, 'Maaş boşluğu'), h('b', { class: room > 0 ? null : 'is-neg' }, fmt.wage(room)),
      h('i', { class: ['gx-trb__bar', used >= 95 && 'is-hi'], 'aria-hidden': 'true' }, h('em', { style: { width: `${used}%` } })),
      h('span', null, `Maaş bütçesinin ${ek(`%${used}`, 'sı')} kullanılıyor`)));
}
function needsPanel() {
  const rows = squadNeeds(); const lack = rows.filter((r) => r.st[2] > 0).sort((a, b) => b.st[2] - a.st[2]);
  const search = (u) => { ui.f = { attrs: [], strict: false, pos: u.q }; ui.sort = null; go('#/transfer/arama'); };
  return panel('Kadro ihtiyaçları', { cls: 'gx-need', sub: lack.length ? `${lack.length} bölgede takviye düşünülebilir` : 'Her bölgede yeterli oyuncun var',
    action: h('a', { class: 'k-link', href: '#/kadro' }, 'Kadro', icon('right', { size: 14 })) },
    h('div', { class: 'gx-need__h', 'aria-hidden': 'true' }, h('span', null, 'Bölge'), h('span', null, 'Oyuncu'), h('span', null, 'En iyiler'), h('span', null, 'Yaş'), h('span', null, 'Ligde'), h('span', null, 'Durum'), h('span')),
    h('ul', { class: 'gx-need__l' }, rows.map((u) => h('li', { class: `is-${u.st[1]}` },
      h('b', { class: 'gx-need__n' }, u.l),
      h('span', { class: 'gx-need__c', 'aria-label': `${u.main.length} oyuncu, ${u.want} önerilir` },
        h('span', { class: 'gx-need__dots', 'aria-hidden': 'true' }, Array.from({ length: Math.max(u.want, u.main.length) }, (_, i) => h('i', { class: i < u.main.length ? 'on' : (i < u.want ? 'miss' : '') }))),
        h('small', null, `${u.main.length}/${u.want}${u.cover.length ? ` +${u.cover.length}` : ''}`)),
      h('span', { class: 'gx-need__p' }, u.best.slice(0, 2).map((p) => h('a', { href: `#/oyuncu/${p.id}`, 'data-tip': `${p.name}, ${p.age} yaş` }, face(p, p.club, 22), ovr(p, { size: 's' })))),
      h('span', { class: ['gx-need__a', 'num', u.age >= 31 && 'is-warn'] }, u.age ? String(Math.round(u.age)) : '–'),
      h('span', { class: 'gx-need__r num' }, u.rank ? `${u.rank}.` : '–', u.n ? h('small', null, `/${u.n}`) : null),
      h('span', { class: `gx-need__s is-${u.st[1]}` }, u.st[0], u.ending && u.st[0] !== 'Sözleşme' ? h('small', { 'data-tip': `${u.ending} oyuncunun sözleşmesi 6 ay içinde bitiyor` }, ` · ${u.ending} sözl.`) : null),
      h('button', { type: 'button', class: 'k-ibtn', 'aria-label': `${u.l} ara`, 'data-tip': `${u.l} ara`, onclick: () => search(u) }, icon('search', { size: 15 }))))));
}
/** Scouts' best recommendations, newest first. */
function recsPanel() {
  const reps = (sel.scouting().reports || []).filter((r) => r && REC_GRADES.has(r.grade)).sort((a, b) => (GRADE_ORD[b.grade] || 0) - (GRADE_ORD[a.grade] || 0) || String(b.date).localeCompare(String(a.date)));
  const rows = reps.map((r) => ({ r, p: sel.player(r.pid) })).filter((x) => x.p).slice(0, 5);
  return panel('Gözlemci önerileri', { cls: 'gx-trl', flush: true, action: h('a', { class: 'k-link', href: '#/transfer/gozlem' }, 'Gözlem', icon('right', { size: 14 })) },
    rows.length ? h('ul', { class: 'gx-trl__l' }, rows.map(({ r, p }) => h('li', null,
      h('i', { class: ['trx-gr', `is-${gradeTone(r.grade)}`] }, r.grade), face(p, p.club, 32),
      h('a', { class: 'gx-trl__t', href: `#/oyuncu/${p.id}` }, h('b', { class: 'ell' }, p.name), h('small', { class: 'ell' }, `${POS[pos0(p)]?.[0] || ''} · ${p.age} yaş · ${p.club ? clubShort(p.club) : 'Serbest'}`)),
      h('span', { class: 'gx-trl__v num' }, fmt.money(p.value || 0)), eyeBtn(p))))
      : h('div', { class: 'gx-trl__e' }, h('p', null, 'Gözlemcilerin henüz kimseyi önermedi.'), btn('Gözlemciye görev ver', { kind: 'sec', size: 's', icon: 'scout', href: '#/transfer/gozlem' })));
}
function watchPanel() {
  const list = sel.shortlist().slice().sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0));
  const total = list.reduce((s, p) => s + (p.value || 0), 0);
  return panel('Takip listesi', { cls: 'gx-trl', flush: true, sub: list.length ? `${list.length} oyuncu · toplam ${fmt.money(total)}` : null, action: h('a', { class: 'k-link', href: '#/transfer/takip' }, 'Tümü', icon('right', { size: 14 })) },
    list.length ? h('ul', { class: 'gx-trl__l' }, list.slice(0, 5).map((p) => h('li', null,
      posChip(pos0(p)), face(p, p.club, 32),
      h('a', { class: 'gx-trl__t', href: `#/oyuncu/${p.id}` }, h('b', { class: 'ell' }, p.name), h('small', { class: ['ell', untilTone(p.until)] }, `${p.age} yaş · sözleşme ${p.until ? fmt.until(p.until) : '–'}`)),
      h('span', { class: 'gx-trl__v num' }, fmt.money(p.value || 0)), btn('Teklif', { kind: 'sec', size: 's', onClick: () => openBid(p.id) }))))
      : h('div', { class: 'gx-trl__e' }, h('p', null, 'Takip ettiğin oyuncu yok. Aramada ya da profilde göz simgesine bas.'), btn('Oyuncu ara', { kind: 'sec', size: 's', icon: 'search', href: '#/transfer/arama' })));
}
function jobsMini() {
  const jobs = (sel.scouting().assignments || []).filter((a) => !a.done).sort((a, b) => (a.daysLeft ?? 99) - (b.daysLeft ?? 99));
  if (!jobs.length) return null;
  const title = (a) => (a.kind === 'role' ? `${a.roleName || 'Rol'} arayışı` : a.kind === 'player' ? (sel.player(a.target)?.name || 'Oyuncu raporu') : a.kind === 'comp' ? (sel.leagues().find((l) => l.id === a.target)?.name || 'Lig taraması') : 'Genel tarama');
  return panel('Gözlem görevleri', { cls: 'gx-trj', sub: `${jobs.length} aktif` }, h('ul', null, jobs.slice(0, 4).map((a) => h('li', null,
    h('span', { class: 'ell' }, h('b', null, title(a)), h('small', null, `${a.scout || 'Gözlemci'} · ${a.daysLeft} gün`)),
    h('i', { class: 'gx-trj__bar', 'aria-hidden': 'true' }, h('em', { style: { width: `${Math.round((a.progress ?? 0) * 100)}%` } }))))));
}
function centre() {
  const w = sel.window(); const offers = sel.offers(); const me = sel.me(); const myId = me.club?.id; const fin = sel.finance();
  const incoming = offers.filter((o) => o.kind === 'in' && o.status === 'open');
  const mine = offers.filter((o) => o.kind === 'out').slice(-6).reverse();
  const leagueSet = new Set(me.comp?.teams || []);
  if (!ui.logScope) ui.logScope = 'all';
  const log = sel.transferLog().filter((x) => ui.logScope === 'all' || leagueSet.has(x.from) || leagueSet.has(x.to)).slice(0, 12);
  const dd = sel.deadline ? sel.deadline() : null; const deadline = (dd && dd.date === sel.date()) || (w.open && w.days <= 1);
  const clubLink = (id) => { const c = id != null ? sel.club(id) : null; return c ? h('a', { class: 'trx-club', href: `#/kulupler/${c.id}` }, crest(c, 18), h('span', { class: 'ell' }, clubShort(c))) : h('span', { class: 'mu' }, 'Serbest'); };
  const offerTabs = ui.ctrOffers || (incoming.length || !mine.length ? 'in' : 'out');
  return h('div', { class: 'trx trx--ctr' }, transferHead(null, { title: 'Transfer', kpis: false }),
    deadline ? h('section', { class: 'tr-dl k-pn--stage' }, h('div', null, h('small', null, 'Son gün'), h('h2', { class: 't-d2' }, 'Transfer dönemi bu gece kapanıyor')), h('p', null, 'Gece yarısına kadar imzalanmayan transferler geçersiz olur. Açık teklifleri ve görüşmeleri bitir.'), btn('Son gün ekranı', { kind: 'pri', icon: 'clock', href: '#/transfer/son-gun' })) : null,
    h('section', { class: 'gx-trh', 'aria-label': 'Transfer masası' }, windowCard(w), budgetCard(fin),
      h('div', { class: 'gx-trh__a' },
        btn('Oyuncu ara', { kind: 'pri', icon: 'search', href: '#/transfer/arama' }),
        btn('Gözlemci görevlendir', { kind: 'sec', icon: 'scout', href: '#/transfer/gozlem' }),
        h('span', { class: 'gx-trh__m' }, `${sel.shortlist().length} takipte · ${incoming.length} gelen teklif`))),
    h('div', { class: 'trx-grid' },
      h('div', { class: 'trx-main' },
        needsPanel(),
        panel('Son hareketler', { flush: true, cls: 'trx-log', action: seg([{ v: 'all', l: 'Tümü' }, { v: 'lg', l: 'Ligim' }], ui.logScope, (v) => { ui.logScope = v; refresh(); }, { label: 'Hareket kapsamı', size: 's' }) }, log.length ? table({ id: 'tr-log', dense: true, rows: log, rowClass: (x) => (x.from === myId || x.to === myId ? 'is-me' : ''), cols: [
          { k: 'd', l: 'Tarih', w: '64px', cell: (x) => fmt.dm(x.date) },
          { k: 'p', l: 'Oyuncu', cell: (x) => { const p = sel.player(x.pid); return p ? h('span', { class: 'trx-who' }, face(p, p.club, 24), h('a', { href: `#/oyuncu/${p.id}`, class: 'ell' }, p.name)) : (x.name || '–'); } },
          { k: 'f', l: 'Nereden', phone: false, cell: (x) => clubLink(x.from) }, { k: 't', l: 'Nereye', cell: (x) => clubLink(x.to) },
          { k: 'k', l: 'Tür', phone: false, cell: (x) => (x.kind === 'loan' ? tag('Kiralık', 'mu') : tag('Bonservis')) },
          { k: 'fee', l: 'Bedel', num: true, cell: (x) => (x.fee ? fmt.money(x.fee) : (x.kind === 'loan' ? '–' : 'Bonservissiz')) }] })
          : h('div', { class: 'k-pn__b' }, empty('swap', ui.logScope === 'lg' ? 'Ligde henüz transfer yok' : 'Bu dönem henüz transfer yok', 'Transferler gerçekleştikçe burada listelenir.')))),
      h('div', { class: 'trx-side' },
        panel('Teklif masası', { flush: true, cls: 'gx-tro', action: h('a', { class: 'k-link', href: '#/transfer/teklifler' }, 'Tümü', icon('right', { size: 14 })) },
          h('div', { class: 'gx-tro__seg' }, seg([{ v: 'in', l: `Gelen (${incoming.length})` }, { v: 'out', l: `Yaptığın (${mine.length})` }], offerTabs, (v) => { ui.ctrOffers = v; refresh(); }, { label: 'Teklif türü', size: 's' })),
          offerTabs === 'in' ? (incoming.length ? offerList(incoming) : h('div', { class: 'gx-trl__e' }, h('p', null, 'Bekleyen teklif yok. Oyuncularına teklif gelince burada ve gelen kutusunda görünür.')))
            : (mine.length ? offerList(mine) : h('div', { class: 'gx-trl__e' }, h('p', null, 'Henüz teklif yapmadın. Profilden ya da arama sonuçlarından teklif yapabilirsin.'), btn('Oyuncu ara', { kind: 'sec', size: 's', icon: 'search', href: '#/transfer/arama' })))),
        recsPanel(), watchPanel(), jobsMini())));
}
function offerList(list) {
  const word = { open: ['Yanıt bekliyor', 'warn'], accepted: ['Kabul edildi', 'acc'], rejected: ['Reddedildi', 'neg'], countered: ['Karşı teklif', 'warn'], expired: ['Süresi doldu', 'mu'], done: ['Tamamlandı', 'acc'] };
  return h('ul', { class: 'tr-offers' }, list.map((o) => { const p = sel.player(o.pid); const other = sel.club(o.kind === 'in' ? o.from : o.to);
    return h('li', null, face(p || o.pid, p?.club, 36), h('div', { class: 'grow ell' }, h('a', { href: `#/oyuncu/${o.pid}` }, h('b', null, p?.name || '')), h('small', null, `${o.kind === 'in' ? 'Talip' : 'Kulüp'}: ${other?.name || 'Serbest'}, ${fmt.money(o.fee)}${o.counter ? `, karşı ${fmt.money(o.counter)}` : ''}`)),
      tag(...(word[o.status] || ['', ''])),
      o.kind === 'in' && o.status === 'open' ? h('span', { class: 'row' }, btn('Kabul', { kind: 'sec', size: 's', onClick: async () => { if (await confirmBox({ title: `${p.name} satılsın mı?`, text: `${other.name}, ${fmt.money(o.fee)} ödeyecek. Oyuncu ilk 11'deyse yerine birini seçmen gerekecek.`, ok: 'Sat' })) { act.respondOffer(o.id, 'accept'); toast(`${p.name} satıldı`); } } }), typeof act.incomingCounter === 'function' ? btn('Pazarlık', { kind: 'sec', size: 's', attrs: { 'data-test': 'haggle' }, onClick: () => openIncoming(o.id) }) : null, btn('Reddet', { kind: 'ghost', size: 's', onClick: () => act.respondOffer(o.id, 'reject') })) : null,
      o.kind === 'out' && o.status === 'accepted' && (!o.stage || ['agreed', 'terms', 'medical'].includes(o.stage)) ? btn('Sözleşme görüşmesi', { kind: 'pri', size: 's', onClick: () => (typeof act.dealState === 'function' ? openDeal(o.id) : openContract(p, o)) }) : null,
      o.kind === 'out' && o.status === 'countered' ? btn('Görüşmeye dön', { kind: 'sec', size: 's', onClick: () => openBid(o.pid, { offerId: o.id }) }) : null); }));
}

/** An AI club's bid for one of our players: accept, reject or counter, and the bidder answers on the spot. */
export function openIncoming(offerId) {
  const V0 = act.incoming?.(offerId); if (!V0) { toast('Teklif bulunamadı', { tone: 'neg' }); return; }
  const p = sel.player(V0.pid); const buyer = sel.club(V0.buyerId);
  let V = V0; let res = null;
  const st = { fee: Math.max(V.fee, Math.round(Math.max(V.fee * 1.2, V.value) / feeStep(V.value)) * feeStep(V.value)) };
  const body = h('div', { class: 'lv-in' });
  const open = () => ['open', 'pending', 'countered'].includes(V.status);
  const draw = () => {
    const step = feeStep(st.fee);
    body.replaceChildren(
      h('div', { class: 'lv-in__who' }, face(p, p.club, 64), h('div', null, h('b', null, p.name), h('small', null, `${p.age} yaş, değer ${fmt.money(V.value)}`)), ovr(p)),
      h('section', { class: 'lv lv--buyer' }, h('div', { class: 'lv-h' }, buyer ? crest(buyer, 30) : null, h('div', { class: 'lv-h__t' }, h('b', null, buyer?.name || 'Talip kulüp'), h('small', null, `Tur ${V.round || 0}/${V.maxRounds || 3}`))),
        h('div', { class: 'lv-c' }, h('small', null, 'Masadaki teklif'), h('ul', { class: 'lv-c__l' }, h('li', { class: 'is-big' }, h('span', null, 'Bonservis'), h('b', null, fmt.money(V.fee))), h('li', null, h('span', null, 'Piyasa değeri'), h('b', null, fmt.money(V.value))))),
        res ? h('blockquote', { class: ['lv-q', res.action === 'walk' && 'is-neg'] }, h('p', null, res.text)) : null),
      open() ? h('section', { class: 'bd2-card is-me lv-in__ctr' }, h('small', null, 'Karşı teklifin'),
        h('div', { class: 'ng2-num' }, h('div', { class: 'ng2-num__ctl' },
          h('button', { type: 'button', 'aria-label': 'Azalt', onclick: () => { st.fee = Math.max(V.fee, st.fee - step); draw(); } }, '−'),
          h('output', { 'aria-label': 'Karşı teklif' }, fmt.money(st.fee)),
          h('button', { type: 'button', 'aria-label': 'Artır', onclick: () => { st.fee += step; draw(); } }, '+'))),
        h('small', { class: 'mu' }, 'Talip kulüp hemen yanıt verir: kabul eder, teklifini yükseltir ya da masadan kalkar.')) : null,
      h('div', { class: 'k-sh__f' }, open() ? [
        btn('Reddet', { kind: 'ghost', onClick: () => { act.respondOffer(offerId, 'reject'); toast('Teklifi reddettin'); sh.close(); refresh(); } }),
        btn('Karşı teklif yap', { kind: 'sec', attrs: { 'data-test': 'counter-in' }, onClick: () => { res = act.incomingCounter(offerId, st.fee); V = act.incoming(offerId) || V; if (res.action === 'improve') st.fee = Math.max(st.fee, V.fee); draw(); } }),
        btn(`${fmt.money(V.fee)} ile sat`, { kind: 'pri', icon: 'check', onClick: async () => { if (await confirmBox({ title: `${p.name} satılsın mı?`, text: `${buyer?.name || 'Talip kulüp'}, ${fmt.money(V.fee)} ödeyecek.`, ok: 'Sat' })) { act.respondOffer(offerId, 'accept'); toast(`${p.name} için anlaşma sağlandı`); sh.close(); refresh(); } } })]
        : btn('Kapat', { kind: 'pri', onClick: () => sh.close() })));
  };
  const sh = sheet({ title: `Gelen teklif: ${p.name}`, size: 'm', onClose: () => refresh() }, body);
  draw();
}

// ------------------------------------------------------------------ deadline day
const HOURS = 12;
const hourLabel = (hr) => (hr >= HOURS ? '23:59' : `${String(10 + Math.floor(hr * 14 / HOURS)).padStart(2, '0')}:00`);
const dl = { running: false };
/** Deadline day clock pressed while contract talks block: one note (shared with Devam's) and back to the talks. */
function holdForTalks(r) {
  const b = sel.blocking?.() || (r ? { mailId: r.mailId, offerId: r.offerId } : null);
  toast('Sözleşme görüşmesi sonuçlanmadan devam edemezsin', { tone: 'warn', key: 'blocking' });
  if (!b) return;
  if (b.offerId == null) { if (b.mailId) go(`#/gelen/${b.mailId}`); return; }
  openDealAt(b.mailId, b.offerId);
}
/** Hour-by-hour deadline day: the clock (10:00 → 23:59), the deals feed of the league's country, our open bids. */
function deadlineDay() {
  const D = sel.deadline ? sel.deadline() : null; const w = sel.window(); const me = sel.me().club.id;
  const today = D && D.date === sel.date();
  if (!today) {
    return h('div', null, transferHead('Son gün'), panel(null, {}, empty('clock', 'Bugün son gün değil', w.open ? tl('{n} transfer dönemi {d} gece yarısı kapanıyor. O gün bu ekran saat saat canlı oynanır; Devam seni buraya getirir.', 'The {n} transfer window closes at midnight on {d}. That day this screen plays out live hour by hour; Continue brings you here.', { n: tl(w.name, winEn(w)), d: fmt.long(w.closes) }) : tl('{n} dönemi {d} tarihinde açılıyor.', '{n} window opens on {d}.', { n: tl(w.name, winEn(w)), d: fmt.long(w.opens) }), btn('Transfer merkezi', { kind: 'sec', href: '#/transfer' }))));
  }
  const hr = Math.min(HOURS, D.hour || 0); const closed = !!D.closed || hr >= HOURS; const blk = sel.blocking?.() || null;
  const feed = (D.feed || []).slice().reverse();
  const offers = sel.offers(); const mine = offers.filter((o) => o.kind === 'out' && ['open', 'countered', 'accepted'].includes(o.status));
  const inc = offers.filter((o) => o.kind === 'in' && o.status === 'open');
  const ours = feed.filter((t) => t.from === me || t.to === me);
  const spent = feed.reduce((a, t) => a + (t.fee || 0), 0);
  const step = async (all) => {
    if (dl.running) return; dl.running = true;
    // open contract talks hold the clock like Devam: the same note, and the desk opens on the message
    if (sel.blocking?.()) { dl.running = false; holdForTalks(); return; }
    try { do { const r = act.deadlineHour(); if (r?.blocked) { holdForTalks(r); break; } if (r?.ok === false) { toast(r.msg || 'Saat ilerletilemedi', { tone: 'neg' }); break; } refresh(); await new Promise((res) => setTimeout(res, all ? 260 : 0)); } while (all && !(sel.deadline()?.closed)); } finally { dl.running = false; refresh(); }
  };
  const ticks = Array.from({ length: HOURS }, (_, i) => h('li', { class: [i < hr && 'is-past', i === hr && !closed && 'is-now'] }, h('span', { class: 'num' }, hourLabel(i).slice(0, 2))));
  const dealRow = (t) => { const p = sel.player(t.pid); const from = t.from != null ? sel.club(t.from) : null, to = sel.club(t.to);
    return h('li', { class: ['dd-deal', (t.from === me || t.to === me) && 'is-me'] }, h('span', { class: 'dd-t num' }, t.time || ''),
      h('div', { class: 'dd-who' }, h('a', { href: `#/oyuncu/${t.pid}`, class: 'dd-n' }, t.name || p?.name || ''), h('small', { class: 'mu' }, `${t.age ? `${t.age} yaş` : ''}${p?.pos ? `, ${p.pos[0] ? (POS[p.pos[0]]?.[1] || '') : ''}` : ''}`)),
      h('span', { class: 'dd-route' }, from ? h('a', { href: `#/kulupler/${from.id}`, class: 'dd-c' }, crest(from, 18), h('span', null, clubShort(from))) : h('span', { class: 'dd-c mu' }, 'Serbest'), icon('right', { size: 14 }), to ? h('a', { href: `#/kulupler/${to.id}`, class: 'dd-c' }, crest(to, 18), h('span', null, clubShort(to))) : null),
      h('b', { class: 'dd-fee num' }, t.kind === 'loan' ? (t.fee ? `Kiralık, ${fmt.money(t.fee)}` : 'Kiralık') : t.fee ? fmt.money(t.fee) : 'Bedelsiz')); };
  return h('div', { class: 'dd' }, transferHead('Son gün'),
    h('section', { class: ['dd-clock', 'k-pn--stage', closed && 'is-closed'] },
      h('div', { class: 'dd-time' }, h('small', null, closed ? 'Transfer dönemi kapandı' : 'Transfer döneminin son günü'), h('b', { class: 'num', 'aria-live': 'polite' }, closed ? '00:00' : hourLabel(hr)), h('span', { class: 'mu' }, closed ? 'Yeni transferler bir sonraki döneme kaldı.' : tl('Kapanışa {h} saat, {n} adım kaldı', '{h} hours to the deadline, {n} steps left', { h: 24 - +hourLabel(hr).slice(0, 2), n: HOURS - hr }) /* a step is ~70 minutes: hours and steps both said */)),
      h('ol', { class: 'dd-ticks', 'aria-label': 'Saatler' }, ticks),
      !closed && blk ? h('p', { class: 'lv-block dd-block', role: 'note' }, icon('info', { size: 16 }), h('span', null, h('b', null, 'Saat ilerlemiyor: '), `${blk.subject || 'sözleşme görüşmesi'} sonuçlanmadan devam edemezsin.`)) : null,
      h('div', { class: 'dd-acts' }, closed ? btn('Transfer merkezi', { kind: 'sec', href: '#/transfer' }) : [
        blk ? btn('Görüşmeye dön', { kind: 'pri', icon: 'next', onClick: () => holdForTalks() }) : null,
        btn('Bir saat ilerle', { kind: blk ? 'sec' : 'pri', icon: 'clock', disabled: dl.running, onClick: () => step(false) }),
        btn('Gece yarısına kadar', { kind: 'ghost', icon: 'next', disabled: dl.running, onClick: () => step(true) })])),
    h('div', { class: 'dd-kpis' }, [['Bugünkü transfer', String(feed.length)], ['Harcanan toplam', fmt.money(spent)], ['Bizim işlemler', String(ours.length)], ['Açık tekliflerimiz', String(mine.length)]].map(([l, v]) => h('div', null, h('small', null, l), h('b', { class: 'num' }, v)))),
    h('div', { class: 'dd-grid' },
      panel('Canlı transfer akışı', { flush: true, sub: 'Ligin ülkesindeki tüm imzalar, en yenisi üstte' }, feed.length ? h('ol', { class: 'dd-feed', 'aria-live': 'polite' }, feed.map(dealRow))
        : h('div', { class: 'k-pn__b' }, empty('swap', 'Henüz imza yok', 'Saat ilerledikçe kulüplerin son dakika transferleri burada akar.'))),
      h('div', { class: 'dd-side' },
        panel('Tekliflerim', { flush: true, action: h('a', { class: 'k-link', href: '#/transfer/teklifler' }, 'Tümü', icon('right', { size: 14 })) }, mine.length ? offerList(mine)
          : h('div', { class: 'k-pn__b' }, empty('swap', 'Açık teklifin yok', closed ? 'Dönem kapandı.' : 'Son saatlerde bir oyuncu almak için aramaya geç.', closed ? null : btn('Oyuncu ara', { kind: 'sec', size: 's', href: '#/transfer/arama' })))),
        inc.length ? panel('Gelen teklifler', { flush: true, sub: 'Gece yarısında geçersiz olur' }, offerList(inc)) : null)));
}

// ------------------------------------------------------------------ search
const activeCount = (f) => ['q', 'pos', 'ageMin', 'ageMax', 'potMin', 'valueMin', 'valueMax', 'wageMax', 'contract', 'status', 'league', 'club', 'nat', 'heightMin', 'foot', 'budget', 'interest', 'starsAb', 'starsPot'].filter((k) => (Array.isArray(f[k]) ? f[k].length : f[k] != null && f[k] !== '' && f[k] !== false)).length + (f.attrs?.length || 0);
function filterPanel() {
  const f = ui.f; const set = (k, v) => { if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete f[k]; else f[k] = v; refresh(); };
  const num = (k, label, o = {}) => h('input', { class: 'k-in k-in--num', type: 'number', inputmode: 'numeric', min: o.min, max: o.max, value: f[k] != null ? (o.div ? f[k] / o.div : f[k]) : '', placeholder: o.ph || '', 'aria-label': label, onchange: (e) => set(k, e.target.value === '' ? null : +e.target.value * (o.div || 1)) });
  const leagues = sel.leagues();
  const starSel = (k, label) => select([{ v: '', l: 'Hepsi' }, ...[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((v) => ({ v: String(v), l: `${String(v).replace('.', ',')} yıldız ve üstü` }))], f[k] != null ? String(f[k]) : '', (v) => set(k, v ? +v : null), { label });
  const nameIn = h('input', { class: 'k-in', value: f.q || '', placeholder: 'Oyuncu adı', 'aria-label': 'Oyuncu adı', id: 'srch-q', oninput: debounce((e) => { set('q', e.target.value.trim() || null); requestAnimationFrame(() => { const el = /** @type {HTMLInputElement} */ (document.getElementById('srch-q')); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }); }, 380) });
  const n = activeCount(f);
  return h('details', { class: 'sr-f', open: (ui.filtOpen ?? false) || null, ontoggle: (e) => { ui.filtOpen = e.target.open; } },
    h('summary', null, icon('filter', { size: 16 }), h('b', null, `Filtreler${n ? ` (${n})` : ''}`)),
    h('div', { class: 'sr-f__b' },
      field('Ad', nameIn),
      h('div', { class: 'k-field' }, h('span', { class: 'k-field__l' }, 'Mevki'), h('div', { class: 'sr-pos' }, POS_CHIPS.map((x) => chip(POS[x][0], { on: f.pos?.includes(x), title: POS[x][1], onClick: () => { const s = new Set(f.pos || []); s.has(x) ? s.delete(x) : s.add(x); set('pos', [...s]); } })))),
      h('div', { class: 'k-field' }, h('span', { class: 'k-field__l' }, 'Özellikler'),
        h('div', { class: 'sr-attrs' }, (f.attrs || []).map((a, i) => h('div', { class: 'sr-attr' }, h('span', { class: 'ell' }, ATTR[a.k]),
          h('span', { class: 'mu' }, '≥'), h('input', { class: 'k-in k-in--num', type: 'number', min: 1, max: 20, value: a.min, 'aria-label': `${ATTR[a.k]} en az`, onchange: (e) => { a.min = Math.max(1, Math.min(20, +e.target.value || 1)); refresh(); } }),
          h('span', { class: 'mu' }, '≤'), h('input', { class: 'k-in k-in--num', type: 'number', min: 1, max: 20, value: a.max, 'aria-label': `${ATTR[a.k]} en çok`, onchange: (e) => { a.max = Math.max(1, Math.min(20, +e.target.value || 20)); refresh(); } }),
          h('button', { type: 'button', class: 'k-ibtn', 'aria-label': `${ATTR[a.k]} filtresini kaldır`, onclick: () => { f.attrs.splice(i, 1); refresh(); } }, icon('x', { size: 14 }))))),
        select([{ v: '', l: '+ Özellik ekle…' }, ...GROUPS.map((g) => ({ group: g.n, items: g.a.filter((k) => !(f.attrs || []).some((a) => a.k === k)).map((k) => ({ v: k, l: ATTR[k] })) }))], '', (v) => { if (!v) return; f.attrs = [...(f.attrs || []), { k: v, min: 15, max: 20 }]; if (f.attrs.length === 1) ui.sort = { k: `a:${v}`, dir: -1 }; refresh(); }, { label: 'Özellik ekle' }),
        toggle('Tahmini aralığı tutanları da göster', f.strict !== true, (v) => { f.strict = !v; refresh(); }, 'Tam bilinmeyen oyuncular ~ ile işaretlenir')),
      h('div', { class: 'sr-two' }, field('Yaş en az', num('ageMin', 'Yaş en az', { min: 15, max: 45 })), field('Yaş en çok', num('ageMax', 'Yaş en çok', { min: 15, max: 45 }))),
      h('div', { class: 'sr-two' }, field('Yetenek yıldızı en az', starSel('starsAb', 'Yetenek yıldızı en az')), field('Potansiyel yıldızı en az', starSel('starsPot', 'Potansiyel yıldızı en az'))),
      field('Potansiyel en az', num('potMin', 'Potansiyel en az', { min: 1, max: 100 }), 'Sadece gözlemcinin potansiyelini bildiği oyuncular'),
      h('div', { class: 'sr-two' }, field('Değer en az (M€)', num('valueMin', 'Değer en az', { div: 1e6 })), field('Değer en çok (M€)', num('valueMax', 'Değer en çok', { div: 1e6 }))),
      field('Haftalık maaş en çok (B€)', num('wageMax', 'Maaş en çok', { div: 1e3 })),
      field('Sözleşme', seg([{ v: '', l: 'Hepsi' }, { v: 'season', l: 'Bu sezon bitiyor' }, { v: 'year', l: '1 yıl içinde' }], f.contract || '', (v) => set('contract', v), { size: 's', label: 'Sözleşme' })),
      field('Durum', seg([{ v: '', l: 'Hepsi' }, { v: 'sale', l: 'Satışta' }, { v: 'free', l: 'Serbest' }], f.status || '', (v) => set('status', v), { size: 's', label: 'Durum' })),
      field('Lig', select(leagueChoices(leagues, { countries: sel.world?.()?.countries, first: [{ v: '', l: 'Tüm ligler' }] }), f.league || '', (v) => { delete f.club; set('league', v ? +v : null); }, { label: 'Lig' })),
      f.league ? field('Kulüp', select([{ v: '', l: 'Tüm kulüpler' }, ...sel.comp(f.league).teams.map((id) => ({ v: id, l: sel.club(id).name }))], f.club || '', (v) => set('club', v ? +v : null), { label: 'Kulüp' })) : null,
      field('Uyruk', select([{ v: '', l: 'Hepsi' }, ...sel.nations().map((c) => ({ v: c, l: natName(c), icon: hasFlag(c) ? () => flag(c, 20) : null })).sort((a, b) => a.l.localeCompare(b.l, 'tr'))], f.nat || '', (v) => set('nat', v), { label: 'Uyruk' })),
      h('div', { class: 'sr-two' }, field('Boy en az (cm)', num('heightMin', 'Boy en az', { min: 150, max: 210 })), field('Ayak', select([{ v: '', l: 'Hepsi' }, { v: 'L', l: 'Sol' }, { v: 'R', l: 'Sağ' }, { v: 'B', l: 'İki ayak' }], f.foot || '', (v) => set('foot', v), { label: 'Ayak' }))),
      toggle('Yalnızca bütçeme uyanlar', !!f.budget, (v) => set('budget', v || null)),
      toggle(tl('Sadece ilgili olanlar (≥%{n})', 'Interested players only (≥{n}%)', { n: ILGI_MIN }), !!f.interest, (v) => set('interest', v ? ILGI_MIN : null), 'Oyuncunun kulübüne gelme ihtimali: ilgi, rolü ve maaş bütçen'),
      n ? btn(`Filtreleri temizle (${n})`, { kind: 'ghost', size: 's', icon: 'x', onClick: () => { ui.f = { attrs: [], strict: false }; ui.sort = null; refresh(); } }) : null));
}
function saveSearchSheet(f) {
  const inp = h('input', { class: 'k-in', value: '', placeholder: 'Örn. Genç sol bek', 'aria-label': 'Arama adı' });
  const save = () => { const n = inp.value.trim(); if (!n) { inp.focus(); return; } act.saveSearch(n, JSON.parse(JSON.stringify(f))); sh.close(); toast('Arama kaydedildi'); };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  const sh = sheet({ title: 'Aramayı kaydet', size: 's' }, field('Arama adı', inp), h('div', { class: 'k-sh__f' }, btn('Vazgeç', { kind: 'ghost', onClick: () => sh.close() }), btn('Kaydet', { kind: 'pri', onClick: save })));
  setTimeout(() => inp.focus(), 50);
}
/**
 * "Observed": we know enough to read attributes (the knowledge cell's first step, 25%). Below that the scouts have not
 * seen him, so ability, potential and role read "Bilinmiyor" and the "sadece gözlemlenenler" switch hides him.
 */
const SEEN_KN = 25;
const seen = (p) => !!p.own || (p.kn ?? 100) >= SEEN_KN;
const unknownCell = () => h('span', { class: 'trx-unk', 'data-tip': 'Gözlemci raporu gerekli' }, 'Bilinmiyor');
const midAt = (v) => (v == null ? null : Array.isArray(v) ? (v[0] + v[1]) / 2 : v);
/** Best in-possession role for the player's main position, read from what we know of his attributes (ranges → middle). */
function bestRole(p) {
  if (!seen(p)) return null;
  const pos0 = Array.isArray(p.pos) ? p.pos[0] : String(p.pos || '').split(',')[0];
  const g = Object.entries(POS_GROUP[pos0] || {}).find(([, v]) => v === 1)?.[0]; if (!g) return null;
  const at = {}; for (const k in p.at || {}) { const v = midAt(p.at[k]); if (v != null) at[k] = v; }
  let best = null, top = -1;
  for (const { id, R } of rolesOfGroup('ip', g)) { const r = R2.roleRatingPhase({ at, pos: p.pos }, g, id, 'ip'); if (r > top) { top = r; best = R.name; } }
  return best;
}
/** Status badges from the player view: free agent, on our/their list, on loan, contract running out, wants to leave. */
function statusBadges(p) {
  const out = [];
  const lst = p.p?.ext?.career?.listed;
  if (!p.club) out.push(['Srb', 'Serbest oyuncu', 'acc']);
  if (p.p?.con?.loan) out.push(['Kir', 'Şu an kiralık oynuyor', 'mu']);
  if (p.listed) out.push(lst && lst.loan && !lst.transfer ? ['Kir+', 'Kulübü kiralık vermeye açık', 'ok'] : ['Lst', 'Kulübü satış listesine koymuş', 'ok']);
  if (p.club && p.until && fmt.diff(sel.date(), p.until) <= 183) out.push(['Biti', `Sözleşmesi ${fmt.until(p.until)} bitiyor`, 'warn']);
  if (p.wantsAway) out.push(['Ayr', 'Ayrılmak istiyor', 'neg']);
  return out;
}
/** "İlgi %" (career/outlook.js): how likely the player is to sign for us, from the rules that decide it. */
const ILGI_MIN = 50;
const ILGI_WORD = { refuse: 'Reddeder', ok: 'İstekli', warn: 'Kararsız', neg: 'İlgisiz' };
const ilgiSort = (p) => (!p.ilgi ? -2 : p.ilgi.refuses ? -1 : p.ilgi.pct);
/** Tooltip / toast text: the verdict and the top reasons (what puts him off first). */
export function ilgiText(o) {
  if (!o) return '';
  const head = o.refuses ? tl('Reddeder: kulübünüzle görüşmez', 'Refuses: will not talk to your club') : tl('İlgi %{n}: {w}', 'Interest {n}%: {w}', { n: o.pct, w: ILGI_WORD[o.tone] });
  const rs = (o.reasons || []).map((r) => (r.neg ? tx(r.t) : `+ ${tx(r.t)}`));
  return rs.length ? `${head} — ${rs.join(' · ')}` : head;
}
/** Compact badge: percentage on a tone (≥70 green, 40–69 amber, <40 red), a struck "no" sign for a hard refusal; tap for the reasons. */
export function ilgiBadge(o, name = '') {
  if (!o) return h('span', { class: 'trx-ilgi is-none', 'aria-hidden': 'true' }, '–');
  const tip = ilgiText(o);
  return h('button', { type: 'button', class: ['trx-ilgi', `is-${o.tone}`], 'data-tip': tip, 'aria-label': `${name ? name + ': ' : ''}${tip}`, 'data-test': 'ilgi',
    onclick: (e) => { e.stopPropagation(); toast(tip, { key: 'ilgi', tone: o.tone === 'ok' ? null : o.tone === 'warn' ? 'warn' : 'neg' }); } },
    o.refuses ? icon('x', { size: 12 }) : h('i', { 'aria-hidden': 'true' }, h('b', { style: { width: `${o.pct}%` } })),
    h('span', null, o.refuses ? tl('Reddeder', 'Refuses') : `%${o.pct}`));
}
const GRADE_ORD = { 'A+': 6, A: 5, 'B+': 4, B: 3, C: 2, D: 1 };
const QUICK = [
  { n: 'Sözleşmesi bitenler', k: 'contract', v: 'season' },
  { n: 'Satış listesinde', k: 'status', v: 'sale' },
  { n: 'Serbest', k: 'status', v: 'free' },
  { n: '21 yaş altı', k: 'ageMax', v: 21 },
  { n: 'Bütçeme uygun', k: 'budget', v: true },
  { n: 'İlgili olanlar (≥%50)', k: 'interest', v: 50 },
];
// phone sort: the columns it sorts by are folded into the second line there
const PHONE_SORT = [['', 'Önerilen sıralama'], ['value:-1', 'Değer (yüksek)'], ['value:1', 'Değer (düşük)'], ['ab:-1', 'Yetenek'], ['potS:-1', 'Potansiyel'], ['ilgi:-1', 'İlgi (yüksek)'], ['age:1', 'Yaş (genç)'], ['age:-1', 'Yaş (tecrübeli)'], ['name:1', 'Ad']];
/** Why "Bütçeme uygun" leaves only free agents: the budget it compares market values with, and one tap to drop it. */
function budgetNote(f, all) {
  if (!f.budget) return null;
  const fin = sel.finance?.() || {}; const tb = Math.max(0, fin.transferBudget || 0);
  const onlyFree = all.length > 0 && all.every((p) => p.clubId == null);
  if (!onlyFree && tb > 0) return null;
  const off = () => { delete ui.f.budget; refresh(); };
  return h('div', { class: 'trx-bnote', role: 'status' }, icon('info', { size: 16 }),
    h('p', null, tb > 0
      ? tl('Transfer bütçen {b}. Bu filtre piyasa değeri bütçeni aşan oyuncuları gizliyor; geriye yalnızca bonservissiz serbest oyuncular kaldı.', 'Your transfer budget is {b}. This filter hides players valued above it, so only free agents are left.', { b: fmt.money(tb) })
      : tl('Transfer bütçen şu an €0. "Bütçeme uygun" filtresi açıkken yalnızca bonservissiz serbest oyuncular görünür. Yönetimden bütçe isteyebilir, oyuncu satabilir ya da filtreyi kapatıp taksitli teklif deneyebilirsin.', 'Your transfer budget is €0, so with "Within my budget" on only free agents show. Ask the board for money, sell a player, or turn the filter off and try an instalment offer.')),
    btn(tl('Bütçe filtresini kapat', 'Turn off budget filter'), { kind: 'ghost', size: 's', icon: 'x', onClick: off }));
}
function search() {
  const f = ui.f;
  const { starsAb, starsPot, ...portF } = f;
  const reps = reportMap();
  let all = sel.search({ ...portF, sort: ui.sort?.k, dir: ui.sort?.dir }).filter((p) => { if (starsAb == null && starsPot == null) return true; const st = starsOf(p); return (starsAb == null || st.ab >= starsAb) && (starsPot == null || (st.hi ?? 0) >= starsPot); });
  const total = all.length;
  if (ui.seenOnly) all = all.filter(seen);
  const saved = sel.searches();
  const known = (p, fn) => (seen(p) ? fn(p) : -1);
  const attrCols = (f.attrs || []).map((a) => ({ k: `a:${a.k}`, l: ATTR[a.k].slice(0, 9), tip: ATTR[a.k], num: true, sort: (p) => (Array.isArray(p.at[a.k]) ? p.at[a.k][1] : p.at[a.k] || 0), cell: (p) => attr(p.at[a.k]) }));
  const roles = new Map();
  const roleOf = (p) => { if (!roles.has(p.id)) roles.set(p.id, bestRole(p)); return roles.get(p.id); };
  // phone: one compact row per player, the hidden columns' facts on a second line (position · age · ability · value)
  const phoneMeta = (p) => h('span', { class: 'trx-m' }, h('b', null, (p.pos || []).slice(0, 2).map((x) => POS[x]?.[0] || x).join(', ')), h('span', null, tl('{n} yaş', 'age {n}', { n: p.age })),
    seen(p) ? starRow(p, 'ab', { size: 's' }) : h('span', { class: 'mu', 'data-tip': 'Gözlemlenmedi' }, '?'), h('span', { class: 'trx-val' }, fmt.money(p.value)));
  const cols = [
    { k: 'pick', l: 'Seç', w: '34px', phone: false, cls: 'trx-c-pick', cell: (p) => h('input', { type: 'checkbox', class: 'trx-pick', checked: ui.picked.has(p.id), 'aria-label': `${p.name}: seç`, onchange: (e) => { if (e.target.checked) ui.picked.add(p.id); else ui.picked.delete(p.id); refresh(); } }) },
    { k: 'st', l: 'Durum', w: '46px', cls: 'trx-c-st', tip: 'Durum: listede, kiralık, sözleşmesi bitiyor', sort: (p) => statusBadges(p).length, cell: (p) => { const b = statusBadges(p); return b.length ? h('span', { class: 'trx-bdg' }, b.slice(0, 2).map(([t, tip, tone]) => h('i', { class: `is-${tone}`, 'data-tip': tip, 'aria-label': tip }, t))) : null; } },
    { k: 'name', l: 'Oyuncu', sticky: true, sort: (p) => p.name, cell: (p) => ctxOn(h('span', { class: 'trx-who' }, face(p, p.club, 24), h('span', { class: 'trx-who__t' }, h('span', { class: 'trx-who__n' }, h('a', { href: `#/oyuncu/${p.id}`, class: 'ell' }, p.name), p.approx ? h('span', { class: 'sr-approx', 'data-tip': 'Tahmini aralık filtreyle kısmen örtüşüyor' }, '~') : null), phoneMeta(p))), () => playerMenu(p), { title: p.name }) },
    { k: 'nat', l: 'Ülke', w: '72px', phone: false, sort: (p) => natName(p.nat), cell: (p) => h('span', { class: 'trx-nat', 'data-tip': natName(p.nat) }, hasFlag(p.nat) ? flag(p.nat, 18) : null, h('span', null, String(p.nat || '').toUpperCase())) },
    { k: 'club', l: 'Kulüp', phone: false, sort: (p) => (p.club ? clubShort(p.club) : ''), cell: (p) => (p.club ? h('a', { class: 'trx-club', href: `#/kulupler/${p.club.id}` }, crest(p.club, 18), h('span', { class: 'ell' }, clubShort(p.club))) : h('span', { class: 'mu' }, 'Serbest')) },
    { k: 'pos', phone: false, l: 'Mevki', sort: (p) => p.pos?.[0] || '', cell: (p) => { const r = roleOf(p); return h('span', { class: 'trx-pos' }, h('b', { class: 'ell', 'data-tip': p.posText || null }, (p.pos || []).slice(0, 2).map((x) => POS[x]?.[0] || x).join(', ')), h('small', { class: ['ell', !r && 'mu'] }, r || 'Bilinmiyor')); } },
    { k: 'age', phone: false, l: 'Yaş', num: true, w: '48px', sort: (p) => p.age, cell: (p) => p.age },
    { k: 'ab', phone: false, l: 'Yetenek', tip: 'Kulübüne göre şu anki seviyesi (5 yıldız)', sort: (p) => known(p, (x) => { const s = starsOf(x); return s.ab; }), cell: (p) => (seen(p) ? starRow(p, 'ab', { size: 's' }) : unknownCell()) },
    { k: 'potS', phone: false, l: 'Potansiyel', tip: 'Gözlemcinin potansiyel tahmini (açık kuyruk: emin değil)', sort: (p) => known(p, (x) => { const s = starsOf(x); return s.hi ?? s.ab; }), cell: (p) => (seen(p) ? starRow(p, 'pot', { size: 's' }) : unknownCell()) },
    { k: 'ilgi', l: 'İlgi', w: '60px', cls: 'trx-c-ilgi', tip: 'Oyuncunun kulübüne gelme ihtimali (%): ilgisi, takımdaki yeri ve maaş bütçen. Dokun: nedenleri', sort: ilgiSort, cell: (p) => ilgiBadge(p.ilgi, p.name) },
    { k: 'ovr', l: 'Güç', num: true, hide: true, sort: (p) => p.ovr ?? (p.ovrR ? p.ovrR[1] : 0), cell: (p) => ovr(p) },
    { k: 'pot', l: 'Pot.', num: true, hide: true, sort: (p) => p.pot || 0, cell: (p) => pot(p) },
    ...attrCols,
    { k: 'value', phone: false, l: 'Piyasa değeri', num: true, sort: (p) => p.value, cell: (p) => h('span', { class: 'trx-val' }, fmt.money(p.value)) },
    { k: 'wage', l: 'Maaş', num: true, phone: false, sort: (p) => p.wage, cell: (p) => (p.wage ? fmt.wage(p.wage) : '–') },
    { k: 'until', l: 'Sözl.', num: true, phone: false, hide: true, sort: (p) => p.until || '', cell: (p) => h('span', { class: untilTone(p.until) }, p.until ? p.until.slice(0, 4) : '–') },
    { k: 'rec', phone: false, l: 'Tavsiye', tip: 'Gözlemci raporunun notu', sort: (p) => GRADE_ORD[reps.get(p.id)?.grade] || 0, cell: (p) => { const r = reps.get(p.id);
      return r?.grade ? h('span', { class: 'trx-rec', 'data-tip': r.recText || '' }, h('i', { class: ['trx-gr', `is-${gradeTone(r.grade)}`] }, r.grade), h('span', { class: 'ell' }, r.recText || '')) : h('span', { class: 'trx-rec is-none' }, h('i', { class: 'trx-gr is-none', 'aria-hidden': 'true' }, '–'), h('span', { class: 'ell mu' }, seen(p) ? 'Rapor yok' : 'Gözlenmedi')); } },
    { k: 'kn', l: 'Bilgi', num: true, phone: false, tip: 'Oyuncu hakkında ne kadar bilgimiz var', sort: (p) => p.kn ?? 100, cell: knCell },
    { k: 'eye', l: '', cls: 'trx-c-act', cell: (p) => h('span', { class: 'row' }, cmpBtn(p), eyeBtn(p), menuBtn(p)) }];
  // sort the whole result set (not only the first 200) with the clicked column
  const sc = ui.sort && cols.find((c) => c.k === ui.sort.k);
  if (sc?.sort) { const fn = sc.sort, d = ui.sort.dir; all = all.slice().sort((a, b) => { const x = fn(a), y = fn(b); return (x < y ? -1 : x > y ? 1 : 0) * d; }); }
  const rows = all.slice(0, 200);
  // no scout report among the shown players: the recommendation column would be a column of dashes, so it is left out
  if (!rows.some((p) => reps.get(p.id)?.grade)) { const i = cols.findIndex((c) => c.k === 'rec'); if (i >= 0 && ui.sort?.k !== 'rec') cols.splice(i, 1); }
  const ids = new Set(all.map((p) => p.id)); for (const id of [...ui.picked]) if (!ids.has(id)) ui.picked.delete(id);
  const picked = [...ui.picked];
  const n = activeCount(f);
  const quickOn = (q) => (q.k === 'budget' ? !!f.budget : q.k === 'interest' ? !!f.interest : f[q.k] === q.v);
  const toggleQuick = (q) => { if (quickOn(q)) delete f[q.k]; else f[q.k] = q.v; refresh(); };
  const clearAll = () => { ui.f = { attrs: [], strict: false }; ui.sort = null; ui.seenOnly = false; refresh(); };
  const bulk = picked.length ? h('div', { class: 'trx-bulk', role: 'status' }, h('b', null, `${picked.length} oyuncu seçili`),
    btn('Takibe al', { kind: 'sec', size: 's', icon: 'eye', onClick: () => { let k = 0; for (const id of picked) { const p = sel.player(id); if (p && !p.shortlisted) { act.toggleShortlist(id); k++; } } toast(k ? `${k} oyuncu takip listesine eklendi` : 'Seçilenler zaten takipte'); ui.picked.clear(); refresh(); } }),
    picked.length >= 2 ? btn(picked.length > 3 ? 'İlk üçünü karşılaştır' : 'Karşılaştır', { kind: 'sec', size: 's', icon: 'columns', onClick: () => go(`#/karsilastir?p=${picked.slice(0, 3).join(',')}`) }) : null,
    act.scout ? btn('Gözlemci gönder', { kind: 'ghost', size: 's', icon: 'scout', disabled: picked.length !== 1, title: picked.length !== 1 ? 'Tek oyuncu seç' : null, onClick: () => scoutPlayer(picked[0]) }) : null,
    btn('Seçimi temizle', { kind: 'quiet', size: 's', icon: 'x', onClick: () => { ui.picked.clear(); refresh(); } })) : null;
  return h('div', { class: 'trx' }, transferHead('Oyuncu arama'),
    h('div', { class: 'sr-presets', 'data-hscroll': '' }, h('span', { class: 't-s mu' }, 'Hazır aramalar'), PRESETS.map((x) => chip(x.n, { onClick: () => { ui.f = JSON.parse(JSON.stringify({ strict: false, ...x.f })); ui.sort = x.f.attrs?.length ? { k: `a:${x.f.attrs[0].k}`, dir: -1 } : null; refresh(); } })),
      saved.length ? h('span', { class: 't-s mu sr-sep' }, 'Kayıtlı') : null, saved.map((s) => h('span', { class: 'sr-saved' }, chip(s.name, { icon: 'save', onClick: () => { ui.f = JSON.parse(JSON.stringify(s.f)); refresh(); } }), h('button', { type: 'button', class: 'k-ibtn', 'aria-label': `${s.name} aramasını sil`, onclick: () => act.deleteSearch(s.id) }, icon('x', { size: 12 })))),
      n ? btn('Bu aramayı kaydet', { kind: 'ghost', size: 's', icon: 'plus', onClick: () => saveSearchSheet(f) }) : null),
    h('div', { class: 'sr-lay' }, filterPanel(),
      h('div', { class: 'sr-res' },
        cmpTray(),
        budgetNote(f, all),
        panel(null, { flush: true, cls: 'trx-res' },
          h('header', { class: 'trx-bar' },
            h('div', { class: 'sr-count trx-count', 'aria-live': 'polite' }, h('b', { class: 'num' }, fmt.int(all.length)), h('span', null, 'oyuncu bulundu'),
              n || ui.seenOnly ? h('small', { class: 'mu' }, ui.seenOnly && total !== all.length ? `(filtrelendi, ${fmt.int(total - all.length)} gözlenmemiş gizli)` : '(filtrelendi)') : null),
            h('div', { class: 'trx-tools' },
              h('span', { class: 'trx-psort' }, select(PHONE_SORT.map(([v, l]) => ({ v, l })), ui.sort ? `${ui.sort.k}:${ui.sort.dir}` : '', (v) => { if (!v) ui.sort = null; else { const [k, d] = v.split(':'); ui.sort = { k, dir: +d }; } refresh(); }, { label: 'Sırala', width: 170 })),
              toggle('Sadece gözlemlenenler', ui.seenOnly, (v) => { ui.seenOnly = v; refresh(); }),
              btn('Temizle', { kind: 'ghost', size: 's', icon: 'x', disabled: !n && !ui.seenOnly, onClick: clearAll }))),
          h('div', { class: 'trx-quick', role: 'group', 'aria-label': 'Hızlı filtreler', 'data-hscroll': '' }, h('span', { class: 'mu t-s' }, 'Hızlı filtre'), QUICK.map((q) => chip(q.n, { on: quickOn(q), onClick: () => toggleQuick(q) }))),
          bulk,
          table({ id: 'search', rows, cols, dense: true, chooser: true, sort: ui.sort, onSort: (s) => { ui.sort = s; refresh(); }, onRow: (p) => go(`#/oyuncu/${p.id}`), rowClass: (p) => [p.approx && 'is-dim', !seen(p) && 'is-unseen', ui.picked.has(p.id) && 'is-picked'].filter(Boolean).join(' '),
            empty: empty('search', 'Bu filtrelerle oyuncu yok', ui.seenOnly ? 'Gözlemlenmemiş oyuncuları da göster ya da bir filtreyi gevşet.' : 'Bir filtreyi gevşet ya da tahmini aralıkları da göster.') }),
          all.length > 200 ? h('p', { class: 'trx-more mu t-s' }, `İlk 200 oyuncu gösteriliyor (toplam ${fmt.int(all.length)}). Filtreyi daraltabilirsin.`) : null)))
  );
}

/** Send the best free scout to one player; the career answers with a Turkish message. */
export function scoutPlayer(pid) {
  const r = act.scout({ pid, kind: 'player' });
  toast(r?.msg || (r?.ok === false ? 'Gözlemci gönderilemedi' : 'Gözlemci yola çıktı'), { tone: r?.ok === false ? 'neg' : '' });
  refresh(); return r;
}
/** Knowledge cell: percentage, a three-step fog meter (unknown, ranged, exact) and a scout button. */
export function knCell(p) {
  const kn = Math.round(p.kn ?? 100); const lvl = kn >= 100 ? 3 : kn >= 60 ? 2 : kn >= 25 ? 1 : 0;
  return h('span', { class: 'kn', 'data-tip': ['Tanımıyoruz: özellikler gizli', 'Kaba tahmin: geniş aralıklar', 'İyi biliyoruz: dar aralıklar', 'Tam bilgi'][lvl] },
    h('span', { class: ['kn-m', `is-${lvl}`], 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { class: 'num' }, `%${kn}`),
    kn < 100 && !p.own && act.scout ? h('button', { type: 'button', class: 'k-ibtn kn-go', 'aria-label': `${p.name}: gözlemci gönder`, 'data-tip': 'Gözlemci gönder', onclick: (e) => { e.stopPropagation(); scoutPlayer(p.id); } }, icon('scout', { size: 14 })) : null);
}

// ------------------------------------------------------------------ shortlist, scouting, offers
function shortlist() {
  const all = sel.shortlist(); const fin = sel.finance();
  const unit = ui.slUnit || ''; const U = UNITS.find((u) => u.k === unit);
  const rows = U ? all.filter((p) => U.pos.includes(pos0(p))) : all;
  const total = all.reduce((s, p) => s + (p.value || 0), 0);
  const afford = all.filter((p) => (p.value || 0) <= fin.transferBudget).length;
  const ending = all.filter((p) => p.club && p.until && fmt.diff(sel.date(), p.until) <= 183).length;
  const listed = all.filter((p) => p.listed || !p.club).length;
  const stat = (l, v, sub, tone) => h('div', { class: ['gx-scs__i', tone && `is-${tone}`] }, h('small', null, l), h('b', { class: 'num' }, v), sub ? h('span', null, sub) : null);
  return h('div', null, transferHead('Takip listesi'),
    all.length ? h('section', { class: 'gx-scs', 'aria-label': 'Takip özeti' },
      stat('Takipte', String(all.length), 'oyuncu'), stat('Toplam değer', fmt.money(total), 'piyasa değeri'),
      stat('Bütçene uyan', String(afford), `bütçe ${fmt.money(fin.transferBudget)}`, afford ? 'ok' : null),
      stat('Fırsat', String(ending + listed), `${ending} sözleşmesi bitiyor, ${listed} satışta ya da serbest`, ending + listed ? 'acc' : null)) : null,
    cmpTray(),
    all.length ? h('div', { class: 'trx-quick gx-slf', role: 'group', 'aria-label': 'Bölgeye göre' }, h('span', { class: 'mu t-s' }, 'Bölge'),
      chip(`Hepsi (${all.length})`, { on: !unit, onClick: () => { ui.slUnit = ''; refresh(); } }),
      UNITS.map((u) => { const n = all.filter((p) => u.pos.includes(pos0(p))).length; return n ? chip(`${u.l} (${n})`, { on: unit === u.k, onClick: () => { ui.slUnit = unit === u.k ? '' : u.k; refresh(); } }) : null; })) : null,
    panel(null, { flush: true, cls: 'trx-res' }, table({ id: 'shortlist', rows, onRow: (p) => go(`#/oyuncu/${p.id}`), sort: { k: 'ovr', dir: -1 },
      cols: [{ k: 'pos', l: 'Mvk', w: '58px', cell: (p) => posChip(p.pos[0]) }, { k: 'name', l: 'Oyuncu', sticky: true, cell: (p) => ctxOn(playerCell(p), () => playerMenu(p), { title: p.name }) },
        { k: 'st', l: 'Durum', w: '46px', cls: 'trx-c-st', tip: 'Durum: listede, kiralık, sözleşmesi bitiyor', sort: (p) => statusBadges(p).length, cell: (p) => { const b = statusBadges(p); return b.length ? h('span', { class: 'trx-bdg' }, b.slice(0, 2).map(([t, tip, tone]) => h('i', { class: `is-${tone}`, 'data-tip': tip, 'aria-label': tip }, t))) : null; } },
        { k: 'age', l: 'Yaş', num: true, sort: (p) => p.age, cell: (p) => p.age }, { k: 'ovr', l: 'Güç', num: true, sort: (p) => p.ovr, cell: (p) => ovr(p) }, { k: 'stars', l: 'Yıldız', w: '78px', tip: 'Yetenek ve potansiyel (5 yıldız, kulübüne göre). Açık renk: potansiyel; taralı: gözlemci emin değil', sort: starsKey, cell: (p) => starsEl(p, { size: 's' }) }, { k: 'pot', l: 'Pot.', num: true, cell: (p) => pot(p) },
        { k: 'kn', l: 'Bilgi', num: true, tip: 'Oyuncu hakkında ne kadar bilgimiz var', sort: (p) => p.kn, cell: knCell },
        { k: 'value', l: 'Değer', num: true, sort: (p) => p.value, cell: (p) => h('span', { class: ['trx-val', (p.value || 0) > fin.transferBudget && 'is-over'], 'data-tip': (p.value || 0) > fin.transferBudget ? 'Transfer bütçeni aşıyor' : null }, fmt.money(p.value)) },
        { k: 'wage', l: 'Maaş', num: true, phone: false, sort: (p) => p.wage || 0, cell: (p) => (p.wage ? fmt.wage(p.wage) : '–') }, { k: 'until', l: 'Sözl.', num: true, cell: (p) => h('span', { class: untilTone(p.until) }, fmt.until(p.until)) },
        { k: 'act', l: '', cell: (p) => h('span', { class: 'row' }, btn('Teklif', { kind: 'sec', size: 's', onClick: () => openBid(p.id) }), cmpBtn(p), eyeBtn(p), menuBtn(p)) }],
      empty: empty('eye', 'Takip listen boş', 'Arama sonuçlarında ya da profilde göz simgesine bas; oyuncunun değer ve sözleşme değişimlerini buradan izlersin.', btn('Oyuncu ara', { kind: 'sec', href: '#/transfer/arama' })) })));
}
// ------------------------------------------------------------------ scouting (role-led)
const SC_GROUPS = ['GK', 'CB', 'FB', 'WB', 'DM', 'CM', 'WM', 'W', 'AM', 'ST'];
const SIDE = (l) => (l < -0.12 ? 'Sol ' : l > 0.12 ? 'Sağ ' : '');
const rolesOfGroup = (phase, g) => Object.entries(phase === 'oop' ? R2.OOP_ROLES : R2.IP_ROLES).filter(([, R]) => (R.g || []).includes(g)).map(([id, R]) => ({ id, R }));
const scForm = () => {
  if (!ui.sc) ui.sc = { mode: 'role', g: 'ST', phase: 'ip', role: R2.DEFAULT_IP.ST, age: '0', money: '1', days: '21' };
  const f = ui.sc; const list = rolesOfGroup(f.phase, f.g);
  if (!list.some((x) => x.id === f.role)) f.role = list[0]?.id || '';
  return f;
};
/** Chip text: the slot (Sol bek) first; the role under it only when it says something the slot does not (Bek on Sol bek does not). */
function slotChipText(slot, role) {
  const tr = (x) => x.toLocaleLowerCase('tr'); const stem = (x) => tr(x).replace(/(i|ı|u|ü)$/, '');
  const same = tr(slot).split(' ').some((w) => tr(role).split(' ').some((r) => r.length > 2 && stem(r) === stem(w)) && tr(role).split(' ').length === 1) || tr(slot) === tr(role);
  return h('span', null, h('b', null, slot), same ? null : h('small', null, role));
}
/** The user's own tactic, slot by slot: one click puts that slot's role into the search. */
function myRoleChips(f) {
  let n; try { n = tacV2(); } catch { return null; }
  if (!n?.slots?.length) return null; const D = defsOf(n);
  return h('div', { class: 'sc-mine' }, h('small', { class: 'mu' }, 'Taktiğindeki roller'),
    h('div', { class: 'sc-mine__l' }, n.slots.map((u, i) => {
      const g = D.ipOf[i].g; const R = R2.IP_ROLES[u.ip]; if (!R) return null;
      const p = u.pid ? sel.player(u.pid) : null; const on = f.phase === 'ip' && f.role === u.ip && f.g === g;
      return h('button', { type: 'button', class: ['sc-chip', on && 'is-on'], 'aria-pressed': String(on), 'data-tip': p ? `Şu an: ${p.name} (${p.ovr})` : 'Bu mevki boş',
        onclick: () => { Object.assign(f, { g, phase: 'ip', role: u.ip }); refresh(); } },
        p ? face(p, p.club, 22) : h('i', { class: 'sc-chip__e' }, icon('plus', { size: 12 })), slotChipText(`${SIDE(D.ipOf[i].l)}${SIDE(D.ipOf[i].l) ? GROUP_NAME[g].toLocaleLowerCase('tr') : GROUP_NAME[g]}`, R.name));
    })));
}
function roleTask(f, fin) {
  const list = rolesOfGroup(f.phase, f.g); const R = list.find((x) => x.id === f.role)?.R;
  const me = sel.me(); const cap = Math.max(fin.transferBudget * 1.25 * +f.money, 150000);
  const send = () => {
    const r = act.scout({ kind: 'role', target: { phase: f.phase, role: f.role, g: f.g }, ageMax: +f.age || undefined, maxValue: cap, days: +f.days });
    toast(r?.msg || 'Gözlemci yola çıktı', { tone: r?.ok === false ? 'neg' : '' }); refresh();
  };
  return h('div', { class: 'sc-form' },
    myRoleChips(f),
    h('div', { class: 'sc-grid' },
      select(SC_GROUPS.map((g) => ({ v: g, l: GROUP_NAME[g] })), f.g, (v) => { f.g = v; refresh(); }, { label: 'Mevki' }),
      seg([{ v: 'ip', l: 'Top bizde' }, { v: 'oop', l: 'Top rakipte' }], f.phase, (v) => { f.phase = v; refresh(); }, { label: 'Faz', size: 's' }),
      select(list.map((x) => ({ v: x.id, l: x.R.name })), f.role, (v) => { f.role = v; refresh(); }, { label: 'Rol', cls: 'sc-role' })),
    R ? h('div', { class: 'sc-rdesc' }, h('b', null, R.name), h('p', null, R.desc), R.key && Object.keys(R.key).length ? h('div', { class: 'sc-keys' }, Object.keys(R.key).slice(0, 5).map((k) => h('span', null, ATTR[k] || k))) : null) : null,
    h('div', { class: 'sc-grid' },
      select([{ v: '0', l: 'Yaş fark etmez' }, { v: '21', l: '21 yaş ve altı' }, { v: '24', l: '24 yaş ve altı' }, { v: '28', l: '28 yaş ve altı' }, { v: '32', l: '32 yaş ve altı' }], f.age, (v) => { f.age = v; refresh(); }, { label: 'Yaş' }),
      select([{ v: '0.5', l: 'Ucuz seçenekler' }, { v: '1', l: 'Bütçeme uygun' }, { v: '2', l: 'Biraz zorlarım' }], f.money, (v) => { f.money = v; refresh(); }, { label: 'Bedel' }),
      select([{ v: '14', l: '2 hafta' }, { v: '21', l: '3 hafta' }, { v: '30', l: '1 ay' }], f.days, (v) => { f.days = v; refresh(); }, { label: 'Süre' })),
    h('p', { class: 'sc-note' }, icon('scout', { size: 14 }), h('span', null, `${me.club ? me.club.name : 'Kulübün'}${me.comp ? ` (${me.comp.name})` : ''} seviyesine uygun, değeri en fazla ${fmt.money(cap)} olan ve gelmeye sıcak bakabilecek oyunculara bakılır. Gençlerde potansiyel de hesaba katılır.`)),
    btn('Gözlemciyi gönder', { kind: 'pri', icon: 'scout', onClick: send }));
}
function leagueTask() {
  return h('div', { class: 'sc-form' }, h('p', { class: 't-s mu' }, 'Bir lige gözlemci göndermek oradaki oyuncular hakkındaki bilgini artırır ve öne çıkanları raporlar.'),
    h('div', { class: 'row' }, select(leagueChoices(sel.leagues(), { countries: sel.world?.()?.countries }), String(sel.leagues()[0]?.id ?? ''), () => {}, { label: 'Lig', cls: 'grow', showSub: true }), btn('Gönder', { kind: 'sec', icon: 'scout', onClick: (e) => { const v = e.target.closest('.row').querySelector('.k-pick').value; const r = act.scout({ kind: 'comp', target: +v, compId: +v }); toast(r?.msg || 'Gözlemci yola çıktı', { tone: r?.ok === false ? 'neg' : '' }); refresh(); } })));
}
const fitStars = (fit) => Math.max(0.5, Math.min(5, Math.round((fit - 6) / 2.2 * 2) / 2));
function candCard(pid, extra) {
  const p = sel.player(pid); if (!p) return null;
  return h('a', { class: 'sc-cand', href: `#/oyuncu/${p.id}` }, face(p, p.club, 44),
    h('span', { class: 'sc-cand__t' }, h('b', null, p.name), h('small', null, `${p.age} yaş, ${p.club ? clubShort(p.club) : 'serbest'}`), h('span', { class: 'sc-cand__m' }, posChip(p.pos[0]), ovr(p, { size: 's' }), starsEl(p, { size: 's' }))),
    extra || null);
}
function jobCard(a) {
  const title = a.kind === 'role' ? `${a.roleName || 'Rol'} arayışı` : a.kind === 'player' ? (sel.player(a.target)?.name || 'Oyuncu raporu') : a.kind === 'comp' ? (sel.leagues().find((l) => l.id === a.target)?.name || 'Lig taraması') : a.kind === 'nextOpp' ? 'Sıradaki rakip' : 'Genel tarama';
  const all = a.done ? (a.recs || []).map((r) => ({ pid: r.pid, grade: r.grade, fit: a.fits?.[r.pid] })) : (a.top || []).map((x) => ({ pid: x.pid, fit: x.fit }));
  const open = ui.jobOpen.has(a.id); const list = open ? all : all.slice(0, 3);
  return h('article', { class: ['sc-job', a.done && 'is-done'] },
    h('header', null, h('span', { class: 'sc-job__i' }, icon(a.kind === 'role' ? 'scout' : a.kind === 'player' ? 'user' : 'globe', { size: 16 })),
      h('div', { class: 'grow' }, h('b', null, title), h('small', null, `${a.scout || 'Gözlemci'}, ${a.done ? 'tamamlandı' : `${a.daysLeft} gün kaldı`}${a.seen?.length ? `, ${a.seen.length} oyuncu izlendi` : ''}`)),
      a.done ? tag(`${all.length} aday`, all.length ? 'acc' : 'mu') : null),
    h('div', { class: 'sc-bar' }, h('i', { style: { width: `${Math.round((a.progress ?? 0) * 100)}%` } })),
    list.length ? h('div', { class: 'sc-cands' }, h('small', { class: 'mu' }, a.done ? 'Bulunan adaylar, gözlemci notuyla' : 'Şimdiye kadar göze çarpanlar'),
      list.map((x) => candCard(x.pid, h('span', { class: 'sc-cand__r' }, x.grade ? tag(x.grade, /A/.test(x.grade) ? 'acc' : '') : null, x.fit != null ? h('span', { class: 'sc-fit', 'data-tip': 'Role uygunluk (gözlemcinin tahmini)' }, '★'.repeat(Math.round(fitStars(x.fit))) || '★') : null))),
      all.length > 3 ? h('button', { type: 'button', class: 'sc-more', 'aria-expanded': String(open), onclick: () => { if (open) ui.jobOpen.delete(a.id); else ui.jobOpen.add(a.id); refresh(); } }, open ? 'İlk üçü göster' : `${all.length - 3} aday daha`) : null)
      : h('p', { class: 'mu t-s' }, a.done ? 'Seviyene uygun aday bulunamadı. Bedel ya da yaş sınırını genişletip tekrar dene.' : 'Gözlemci izlemeye başladı; adaylar birkaç gün içinde burada görünür.'));
}
/** Scout reports as a decision list: recommended first, filterable, sortable, paged. */
function reportsPanel(reports) {
  const R = ui.rep; const recs = reports.filter((r) => REC_GRADES.has(r.grade));
  if (R.f == null) R.f = recs.length ? 'rec' : 'all';
  const rows = (R.f === 'rec' ? recs : reports).map((r) => ({ ...r, p: sel.player(r.pid) })).filter((r) => r.p);
  const cols = [
    { k: 'n', l: 'Oyuncu', sort: (r) => r.p.name, cell: (r) => playerCell(r.p) },
    { k: 'pos', l: 'Mevki', w: '64px', phone: false, sort: (r) => r.p.pos[0], cell: (r) => posChip(r.p.pos[0]) },
    { k: 'age', l: 'Yaş', num: true, w: '56px', sort: (r) => r.p.age, cell: (r) => String(r.p.age) },
    { k: 'g', l: 'Not', tip: 'Gözlemcinin notu ve önerisi', sort: (r) => -(GRADE_ORD[r.grade] || 0), cell: (r) => h('span', { class: `sc-grade is-${gradeTone(r.grade)}` }, h('b', null, r.grade || '–'), h('span', null, r.recText || '')) },
    { k: 'o', l: 'Güç', num: true, sort: (r) => r.p.ovr ?? 0, cell: (r) => ovr(r.p) },
    { k: 'st', l: 'Potansiyel', phone: false, sort: (r) => r.p.pot ?? 0, cell: (r) => starsEl(r.p, { size: 's' }) },
    { k: 'v', l: 'Değer', num: true, phone: false, sort: (r) => r.p.value || 0, cell: (r) => fmt.money(r.p.value || 0) },
    { k: 'by', l: 'Gözlemci', phone: false, sort: (r) => r.scout || '', cell: (r) => h('span', null, r.scout || r.by || '–', h('small', { class: 'sc-rep__d' }, fmt.dm(r.date))) }];
  return panel('Raporlar', { flush: true, cls: 'k-span2 sc-rep' },
    reports.length ? h('div', { class: 'sc-rep__bar' },
      seg([{ v: 'rec', l: `Önerilenler (${recs.length})` }, { v: 'all', l: `Tümü (${reports.length})` }], R.f, (v) => { R.f = v; R.n = 30; refresh(); }, { label: 'Rapor filtresi', size: 's' }),
      h('small', { class: 'mu' }, 'Önerilen: A+, A ve B+ notu alanlar. Satıra tıkla, oyuncu profili açılır.')) : null,
    reports.length ? (rows.length ? h('div', null, sortedPage(rows, cols, R), rows.length > R.n ? h('button', { type: 'button', class: 'sc-more sc-more--wide', onclick: () => { R.n += 30; refresh(); } }, `${Math.min(30, rows.length - R.n)} rapor daha göster (${rows.length - R.n} kaldı)`) : null)
      : h('div', { class: 'k-pn__b' }, empty('doc', 'Önerilen oyuncu yok', 'Gözlemcilerin henüz A ya da B+ not verdiği biri yok. Tüm raporlara bakabilir ya da yeni görev verebilirsin.')))
      : h('div', { class: 'k-pn__b' }, empty('doc', 'Henüz rapor yok', 'Gözlemciye görev verdiğinde izlediği her oyuncunun raporu burada toplanır.')));
}
/** Sort the full list, then show the first page (sorting only the visible page would hide better players). */
function sortedPage(rows, cols, R) {
  const c = cols.find((x) => x.k === R.sort.k); const all = rows.slice();
  if (c?.sort) all.sort((a, b) => { const x = c.sort(a), y = c.sort(b); return (x < y ? -1 : x > y ? 1 : 0) * R.sort.dir; });
  return table({ id: 'reports2', rows: all.slice(0, R.n), cols, sort: R.sort, onSort: (st) => { R.sort = st; R.n = 30; refresh(); }, onRow: (r) => go(`#/oyuncu/${r.pid}`), caption: 'Gözlem raporları' });
}
function scouting() {
  const s = sel.scouting(); const scouts = sel.staff().filter((x) => x.role === 'scout'); const fin = sel.finance(); const f = scForm();
  const jobs = (s.assignments || []).slice().sort((a, b) => (a.done - b.done) || String(b.since).localeCompare(String(a.since)));
  const busy = (x) => jobs.find((a) => a.scoutId === x.id && !a.done);
  const reps = (s.reports || []).filter(Boolean); const recN = reps.filter((r) => REC_GRADES.has(r.grade)).length;
  const active = jobs.filter((a) => !a.done); const idle = scouts.filter((x) => !busy(x)).length;
  const UG = { gk: 'GK', cb: 'CB', fb: 'FB', cm: 'CM', w: 'W', st: 'ST' };
  const needs = squadNeeds().filter((u) => u.st[2] > 0).sort((a, b) => b.st[2] - a.st[2]).slice(0, 3);
  const stat = (l, v, sub, tone) => h('div', { class: ['gx-scs__i', tone && `is-${tone}`] }, h('small', null, l), h('b', { class: 'num' }, v), sub ? h('span', null, sub) : null);
  return h('div', null, transferHead('Gözlem'),
    h('section', { class: 'gx-scs', 'aria-label': 'Gözlem özeti' },
      stat('Gözlemci', String(scouts.length), scouts.length ? `${idle} boşta, ${scouts.length - idle} görevde` : 'Ekipten işe al', idle ? 'ok' : null),
      stat('Aktif görev', String(active.length), active.length ? `En yakını ${Math.min(...active.map((a) => a.daysLeft ?? 0))} gün` : 'Görev yok'),
      stat('Rapor', String(reps.length), reps.length ? `Son: ${fmt.dm(reps.map((r) => r.date).sort().slice(-1)[0])}` : 'Henüz yok'),
      stat('Önerilen', String(recN), 'A+, A ve B+ notu', recN ? 'acc' : null),
      needs.length ? h('div', { class: 'gx-scs__n' }, h('small', null, 'Kadronun ihtiyacı'), h('span', null, needs.map((u) => h('button', { type: 'button', class: ['gx-scs__c', `is-${u.st[1]}`], 'data-tip': `${u.l}: ${u.st[0].toLocaleLowerCase('tr')}. Görev formuna al`,
        onclick: () => { Object.assign(f, { mode: 'role', g: UG[u.k], phase: 'ip' }); f.role = ''; refresh(); } }, u.l, h('em', null, u.st[0]))))) : null),
    h('div', { class: 'sc-wrap' },
      h('div', { class: 'sc-side' },
        panel('Yeni görev', { cls: 'sc-new' }, seg([{ v: 'role', l: 'Role göre' }, { v: 'league', l: 'Lige göre' }], f.mode, (v) => { f.mode = v; refresh(); }, { label: 'Görev türü' }),
          scouts.length ? (f.mode === 'role' ? roleTask(f, fin) : leagueTask()) : empty('scout', 'Gözlemcin yok', 'Ekip ekranından gözlemci işe alabilirsin.', btn('Ekip', { kind: 'sec', href: '#/ekip' })))),
      h('div', { class: 'sc-side' },
        panel('Görevler', { flush: true, cls: 'sc-jobsp' }, jobs.length ? h('div', { class: 'sc-jobs' }, jobs.map(jobCard)) : h('div', { class: 'k-pn__b' }, empty('scout', 'Aktif görev yok', 'Soldan bir rol seç, gözlemcin sana uygun oyuncuları bulsun.'))),
        panel(`Gözlemciler (${scouts.filter((x) => !busy(x)).length} boşta)`, { flush: true, cls: 'sc-scouts' }, scouts.length ? h('ul', { class: 'tr-offers' }, scouts.map((x) => { const job = busy(x); return h('li', null, face(x.id, sel.me().club, 36), h('div', { class: 'grow' }, h('b', null, x.name), h('span', { class: 'gx-scb' }, [['Yetenek okuma', x.sat?.judgingAbility ?? x.attrs?.judgingAbility], ['Potansiyel okuma', x.sat?.judgingPotential ?? x.attrs?.judgingPotential]].map(([l, v]) => h('span', { 'data-tip': `${l}: ${v ?? '–'}/20` }, h('small', null, l), h('i', { 'aria-hidden': 'true' }, h('em', { style: { width: `${(v || 0) * 5}%` } })), h('b', { class: 'num' }, v ?? '–'))))), tag(job ? `Görevde, ${job.daysLeft} gün` : 'Boşta', job ? '' : 'acc')); }))
          : h('div', { class: 'k-pn__b' }, empty('scout', 'Gözlemcin yok', 'Ekip ekranından gözlemci işe alabilirsin.', btn('Ekip', { kind: 'sec', href: '#/ekip' }))))),
      reportsPanel(s.reports || [])));
}
function offers() {
  const all = sel.offers(); const tab = ui.offerTab; const stf = ui.offerSt || 'all';
  const LIVE = new Set(['open', 'countered', 'accepted']);
  const mineAll = all.filter((o) => o.kind === tab).slice().reverse();
  const list = mineAll.filter((o) => stf === 'all' || (stf === 'live' ? LIVE.has(o.status) : !LIVE.has(o.status)));
  const sum = (arr) => arr.reduce((s, o) => s + (o.fee || 0), 0);
  const done = mineAll.filter((o) => o.status === 'done' || o.status === 'accepted');
  const cnt = (l, n) => (n ? `${l} (${n})` : l);
  return h('div', null, transferHead('Teklifler'),
    h('div', { class: 'gx-ofb' },
      // one count per side, and only what still needs us (open bids for our players, our offers still running);
      // the status filter appears only when there is something to filter, so an empty tab is not "Gelen (0) · Hepsi (0)"
      seg([{ v: 'in', l: cnt('Gelen', all.filter((o) => o.kind === 'in' && LIVE.has(o.status)).length) }, { v: 'out', l: cnt('Yaptığım', all.filter((o) => o.kind === 'out' && LIVE.has(o.status)).length) }], tab, (v) => { ui.offerTab = v; refresh(); }, { label: 'Teklif türü' }),
      mineAll.length ? seg([{ v: 'all', l: 'Hepsi' }, { v: 'live', l: 'Süren' }, { v: 'past', l: 'Sonuçlanan' }], stf, (v) => { ui.offerSt = v; refresh(); }, { label: 'Teklif durumu', size: 's' }) : null,
      mineAll.length ? h('span', { class: 'gx-ofb__s' }, `${tab === 'in' ? 'Gelen tekliflerin toplamı' : 'Teklif ettiğin toplam'} ${fmt.money(sum(mineAll))}`, done.length ? ` · kabul edilen ${fmt.money(sum(done))}` : '') : null),
    panel(null, { flush: true }, list.length ? offerList(list) : h('div', { class: 'k-pn__b' }, empty('swap', tab === 'in' ? 'Gelen teklif yok' : 'Teklif yapmadın', tab === 'in' ? 'Diğer kulüpler oyuncularına teklif yaptığında burada görünür.' : 'Arama sonuçlarından bir oyuncuya teklif yapabilirsin.'))));
}

register({ id: 'transfer', path: 'transfer', section: 'transfer', title: 'Transfer', render: centre });
register({ id: 'search', path: 'transfer/arama', section: 'transfer', title: 'Oyuncu arama', render: search });
register({ id: 'shortlist', path: 'transfer/takip', section: 'transfer', title: 'Takip listesi', render: shortlist });
register({ id: 'scouting', path: 'transfer/gozlem', section: 'transfer', title: 'Gözlem', render: scouting });
register({ id: 'deadline', path: 'transfer/son-gun', section: 'transfer', title: 'Son gün', render: deadlineDay });
register({ id: 'offers', path: 'transfer/teklifler', section: 'transfer', title: 'Teklifler', render: offers });

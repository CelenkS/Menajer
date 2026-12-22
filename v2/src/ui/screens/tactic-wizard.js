// Taktik kur: the tactic-creation wizard a new manager meets at his club (and anyone can open from the tactics strip).
// 1 Kadro analizi → 2 Oyun tarzı (fit to this squad) → 3 Diziliş planı (ranked by the XI it fields) → 4 Mentalite →
// 5 İlk 11 (the assistant's picks, with reasons) → 6 Özet (what the tactic will do). Nothing changes until "Taktiği kur".
// Planning logic: game/tactic-plan.js (pure, tested). Styles and their instruction patches: tactics-meta STYLES.
import { h, icon, btn, panel, face, ovr, posChip, tag, notch } from '../ds/ui.js';
import { pitchSvg } from '../ds/charts.js';
import { POS } from '../ds/football.js';
import { toast } from '../ds/overlay.js';
import { sel, act } from '../port.js';
import { register, refresh } from '../router.js';
import { STYLES, teamMeta } from './tactics-meta.js';
import { applyPreset } from './ipoop.js';
import * as R2 from '../../match/roles2.js';
import { FORMATIONS, IP_FORMATIONS } from '../../match/roles.js';
import { squadProfile, styleFits, planFits, planXI, pickReason, MENTALITY, vsOpponent, vsFormation } from '../../game/tactic-plan.js';

const STEPS = [['squad', 'Kadro'], ['style', 'Oyun tarzı'], ['plan', 'Diziliş'], ['ment', 'Mentalite'], ['xi', 'İlk 11'], ['sum', 'Özet']];
/** Wizard state (kept while the route is open; reset by "Baştan başla"). */
const wz = { step: 0, style: null, plan: null, ment: null, allPlans: false, key: null };
const IPN = Object.fromEntries(R2.ipRoleList().map((r) => [r.id, r]));
const OOPN = Object.fromEntries(R2.oopRoleList().map((r) => [r.id, r]));
const SIDE = { L: 'Sol', R: 'Sağ' };
const BASE = { DCL: 'DC', DCR: 'DC', DML: 'DM', DMR: 'DM', MCL: 'MC', MCR: 'MC', AMCL: 'AMC', AMCR: 'AMC', STL: 'ST', STR: 'ST' };
const slotTR = (code) => { const b = BASE[code]; const nm = POS[b || code]?.[1] || code; return b ? `${SIDE[code.slice(-1)] || ''} ${nm.toLocaleLowerCase('tr')}`.trim() : nm; };
const pct = (v) => `%${Math.round(v)}`;
const sign = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}`;
const players = () => sel.squad();
const styleById = (id) => STYLES.find((x) => x.id === id);

/** Cached per squad (the planner rates every player in every slot of every plan). */
let cache = { key: null };
function data() {
  const ps = players(); const key = ps.map((p) => `${p.id}${p.inj ? 'i' : ''}${p.ban ? 'b' : ''}`).join(',');
  if (cache.key !== key) cache = { key, prof: squadProfile(ps), styles: styleFits(ps, STYLES.map((s) => s.id)), plans: planFits(ps) };
  return cache;
}
const planOf = (id) => data().plans.find((x) => x.id === id);
const stylePlans = (S) => { const d = data(); const ids = wz.allPlans || !S ? d.plans.map((x) => x.id) : S.plans; return d.plans.filter((x) => ids.includes(x.id)); };
/** The next opponent's likely approach and the assistant's answer to it (null without a fixture). */
function nextOpp() {
  let r = null; try { r = sel.oppTactics(); } catch (e) { r = null; } if (!r) return null;
  const club = sel.club(r.clubId); const vs = vsOpponent(r.style, data().styles);
  return { name: club?.short || club?.name || 'Rakip', formation: r.formation, vs };
}
const mentOf = () => wz.ment ?? styleById(wz.style)?.patch?.mentality ?? 3;

// ------------------------------------------------------------------ mini pitch (plan cards, preview)
function miniPitch(formation, o = {}) {
  const defs = (o.ip ? IP_FORMATIONS : FORMATIONS)[formation] || FORMATIONS['4-2-3-1'];
  const box = h('div', { class: ['twz-mp', o.big && 'twz-mp--big'] }, pitchSvg({ fit: 'none' }));
  defs.forEach((d, i) => {
    const x = o.xi?.[i]; const p = x?.pid != null ? sel.player(x.pid) : null;
    const top = d.d === -1 ? 92 : 76 - d.d * 60;
    box.appendChild(h('span', { class: ['twz-dot', d.g === 'GK' && 'is-gk', x && x.stars < 2.5 && 'is-weak'], style: { left: `${50 + d.l * 40}%`, top: `${top}%` } },
      o.big && p ? [face(p, p.club, 34, { cls: 'twz-dot__f' }), h('b', null, p.name.split(' ').slice(-1)[0]), h('small', null, IPN[x.ip]?.name || '')] : null));
  });
  return box;
}

// ------------------------------------------------------------------ steps
function stepSquad() {
  const { prof } = data(); const club = sel.me().club;
  const area = (a) => h('li', { class: ['twz-area', `is-${a.tone}`] },
    h('div', { class: 'twz-area__h' }, h('b', null, a.n), tag(a.verdict, a.tone === 'n' ? '' : a.tone)),
    h('div', { class: 'twz-area__n num' }, h('strong', null, a.count), h('small', null, ` / ${a.need} oyuncu`), a.out ? h('small', { class: 'mu' }, ` · ${a.out} sakat/cezalı`) : null),
    h('ul', { class: 'twz-area__p' }, a.best.map((id) => { const p = sel.player(id); return p ? h('li', null, h('a', { href: `#/oyuncu/${p.id}` }, p.name), ovr(p, { size: 's' })) : null; })));
  const fam = (f) => h('li', { class: f.rel >= 0.4 ? 'is-up' : f.rel <= -0.4 ? 'is-down' : '' }, h('span', null, f.n),
    h('i', { class: 'twz-div', style: { '--v': Math.max(-1, Math.min(1, f.rel / 2)) } }), h('b', { class: 'num' }, f.v == null ? '?' : f.v.toFixed(1).replace('.', ',')), h('small', { class: 'num mu' }, sign(f.rel)));
  const strong = prof.fams.filter((f) => f.rel >= 0.4).map((f) => f.n.toLocaleLowerCase('tr'));
  const weak = prof.fams.filter((f) => f.rel <= -0.4).map((f) => f.n.toLocaleLowerCase('tr'));
  const holes = prof.areas.filter((a) => a.tone === 'neg').map((a) => a.n.toLocaleLowerCase('tr'));
  const voice = `${club.short || club.name} kadrosunun öne çıkan yanı ${strong.length ? strong.slice(0, 2).join(' ve ') : 'dengesi'}.${weak.length ? ` ${weak.slice(0, 2).join(' ve ').replace(/^./, (c) => c.toLocaleUpperCase('tr'))} tarafında geride kalıyoruz.` : ''}${holes.length ? ` En büyük açık: ${holes.join(', ')}.` : ' Her bölgede yeterli oyuncumuz var.'}`;
  return [
    h('div', { class: 'twz-lead' }, h('h2', { class: 't-d2' }, 'Önce kadroyu tanı'), h('p', { class: 'mu' }, 'Oyun tarzını kadroya göre seçeceksin. Bölge bölge derinlik, takımın güçlü ve zayıf özellikleri ve kilit oyuncular burada.')),
    assistant(voice),
    h('div', { class: 'twz-grid2' },
      panel('Bölgeler', { sub: 'Mevkiinde oynayabilen sağlam oyuncular' }, h('ul', { class: 'twz-areas' }, prof.areas.map(area))),
      h('div', { class: 'twz-col' },
        panel('Takım profili', { sub: 'İlk 16 oyuncunun ortalaması; kadronun kendi ortalamasına göre' }, h('ul', { class: 'twz-fams' }, prof.fams.map(fam))),
        panel('Kilit oyuncular', { flush: true }, h('ul', { class: 'twz-key' }, prof.key.map(({ id, g }) => { const p = sel.player(id); return p ? h('li', null, h('a', { href: `#/oyuncu/${p.id}` }, face(p, p.club, 40), h('span', { class: 'grow ell' }, h('b', null, p.name), h('small', null, `${p.age} yaş · ${p.posText}`)), posChip(p.pos[0]), ovr(p))) : null; })))))];
}

function stepStyle() {
  const { styles } = data(); const best = styles[0]?.id; const opp = nextOpp();
  if (!wz.style) wz.style = best;
  const card = (fit) => {
    const S = styleById(fit.id); if (!S) return null; const on = wz.style === S.id;
    const ups = fit.why.filter((w) => w.rel > 0.2).slice(0, 2), downs = fit.why.filter((w) => w.rel < -0.2).slice(-1);
    return h('button', { type: 'button', class: ['twz-style', on && 'is-on'], 'aria-pressed': String(on), onclick: () => { wz.style = S.id; wz.plan = null; wz.ment = null; refresh(); } },
      h('div', { class: 'twz-style__h' }, h('b', null, S.n), S.id === best ? tag('Kadroya en uygun', 'acc') : null, opp?.vs?.style === S.id ? tag(`${opp.name} maçına`, 'mu') : null),
      h('p', null, S.d),
      h('div', { class: 'twz-fit' }, h('span', null, 'Kadroya uyum'), h('i', { style: { '--w': `${fit.score}%` } }), h('b', { class: 'num' }, pct(fit.score))),
      h('ul', { class: 'twz-why' }, ups.map((w) => h('li', { class: 'is-up' }, icon('up', { size: 12 }), `${w.n} ${sign(w.rel)}`)), downs.map((w) => h('li', { class: 'is-down' }, icon('down', { size: 12 }), `${w.n} ${sign(w.rel)}`)),
        !fit.why.length ? h('li', null, 'Kadronun her yapısına uyar') : null));
  };
  return [h('div', { class: 'twz-lead' }, h('h2', { class: 't-d2' }, 'Nasıl oynayacağız?'), h('p', { class: 'mu' }, 'Uyum puanı, oyun tarzının istediği özelliklerin bu kadroda ne kadar güçlü olduğunu gösterir. Kadroya uymayan bir tarz da seçebilirsin; zamanla transferle kadroyu ona göre kurarsın.')),
    assistant(`Bu kadroyla en rahat ${styleById(best)?.n.toLocaleLowerCase('tr')} oynarız. ${styles[1] ? `${styleById(styles[1].id)?.n} da olur.` : ''}`),
    opp ? assistant(`Sıradaki rakip ${opp.name} büyük ihtimalle ${opp.formation} ile oynar${opp.vs ? ` ve ${opp.vs.text}. O maç için ${styleById(opp.vs.style)?.n.toLocaleLowerCase('tr')} iyi bir cevap olur.` : '.'}`) : null,
    h('div', { class: 'twz-styles' }, styles.map(card))];
}

function stepPlan() {
  const S = styleById(wz.style); const list = stylePlans(S);
  if (!wz.plan || !list.some((x) => x.id === wz.plan)) wz.plan = list[0]?.id;
  // the opponent's likely formation: each plan's answer to it, and the assistant's pick among the plans shown
  const opp = nextOpp(); const vf = opp?.formation ? vsFormation(opp.formation, list) : null;
  const card = (P, i) => {
    const on = wz.plan === P.id; const v = vf?.byId[P.id]; const vsPick = vf?.pick === P.id;
    return h('button', { type: 'button', class: ['twz-plan', on && 'is-on'], 'aria-pressed': String(on), onclick: () => { wz.plan = P.id; refresh(); } },
      h('div', { class: 'twz-plan__pp' }, h('figure', null, miniPitch(P.oop, { xi: P.xi }), h('figcaption', null, 'Top rakipte ', h('b', null, P.oop))), P.ip !== P.oop ? h('figure', null, miniPitch(P.ip, { ip: true }), h('figcaption', null, 'Top bizde ', h('b', null, P.ip))) : null),
      h('div', { class: 'twz-plan__t' },
        h('div', { class: 'twz-plan__h' }, h('b', null, P.name), i === 0 ? tag('Bu kadroyla en iyi', 'acc') : null, vsPick ? tag(`${opp.name} maçına`, 'vs') : null),
        h('small', { class: 'mu' }, P.tags.join(' · ')),
        h('div', { class: 'twz-fit' }, h('span', null, 'İlk 11 gücü'), notch(P.stars), h('b', { class: 'num' }, pct(P.fit))),
        P.weak.length ? h('small', { class: 'twz-weak' }, icon('alert', { size: 12 }), `Zayıf kalan: ${P.weak.map(slotTR).join(', ')}`) : h('small', { class: 'twz-ok' }, icon('check', { size: 12 }), 'Her mevkiye uygun oyuncu var'),
        P.cost ? h('small', { class: 'mu' }, `Bedeli: ${P.cost}`) : null,
        v && v.why.length ? h('small', { class: ['twz-vs', v.score > 0 ? 'is-up' : v.score < 0 ? 'is-down' : null] }, h('span', null, `${opp.formation} karşısında: `), v.why.join('; ')) : null));
  };
  const pickP = vf?.pick ? list.find((x) => x.id === vf.pick) : null;
  const vsBox = vf ? h('div', { class: 'twz-vsbox', role: 'note' },
    h('p', null, h('b', null, `${opp.name} muhtemelen ${opp.formation} oynayacak`), `: ${vf.read}.`),
    pickP ? h('p', { class: 'mu' }, `Yardımcın bu maç için ${pickP.name} planını öneriyor: ${vf.byId[pickP.id].why.join('; ')}.`) : h('p', { class: 'mu' }, 'Bu dizilişe karşı planlar arasında belirgin bir üstünlük yok; kadroya en uyan planı seç.'),
    pickP && wz.plan !== pickP.id ? btn(`${pickP.name} planını seç`, { kind: 'sec', size: 's', icon: 'check', onClick: () => { wz.plan = pickP.id; refresh(); } }) : null) : null;
  return [h('div', { class: 'twz-lead' }, h('h2', { class: 't-d2' }, `${S ? S.n : 'Oyun tarzı'} için diziliş`), h('p', { class: 'mu' }, 'Her plan, top bizdeyken ve rakipteyken ayrı bir şekil kullanır. Sıra, planın bu kadroyla sahaya süreceği ilk 11\'in gücüne göre.')),
    vsBox,
    h('div', { class: 'twz-plans' }, list.map(card)),
    h('label', { class: 'twz-all' }, h('input', { type: 'checkbox', checked: wz.allPlans || null, onchange: (e) => { wz.allPlans = e.target.checked; refresh(); } }), 'Tarza bakmadan bütün planları göster')];
}

function stepMent() {
  const cur = mentOf(); const S = styleById(wz.style);
  return [h('div', { class: 'twz-lead' }, h('h2', { class: 't-d2' }, 'Ne kadar risk alacağız?'), h('p', { class: 'mu' }, `Mentalite, top bizdeyken kaç oyuncunun ileri çıktığını ve pasların ne kadar cesur olduğunu belirler. ${S ? `${S.n} için önerilen: ${MENTALITY[(S.patch.mentality ?? 3) - 1].n.toLocaleLowerCase('tr')}.` : ''} Maç içinde istediğin an değiştirebilirsin.`)),
    h('div', { class: 'twz-ments', role: 'radiogroup', 'aria-label': 'Mentalite' }, MENTALITY.map((m) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(cur === m.v), class: ['twz-ment', cur === m.v && 'is-on'], style: { '--m': (m.v - 1) / 4 }, onclick: () => { wz.ment = m.v; refresh(); } },
      h('span', { class: 'twz-ment__bar' }, [1, 2, 3, 4, 5].map((k) => h('i', { class: k <= m.v ? 'on' : '' }))),
      h('b', null, m.n), h('p', null, m.d), h('small', { class: 'is-up' }, icon('plus', { size: 12 }), m.plus), h('small', { class: 'is-down' }, icon('minus', { size: 12 }), m.minus))))];
}

function stepXI() {
  const P = planOf(wz.plan) || data().plans[0]; const x = planXI(players(), P.id);
  const used = new Set(x.xi.map((s) => s.pid));
  const bench = players().filter((p) => !p.inj && !p.ban && !used.has(p.id)).sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0)).slice(0, 9);
  const row = (s) => { const p = sel.player(s.pid); if (!p) return h('li', { class: 'is-empty' }, h('b', null, slotTR(s.slot)), 'Uygun oyuncu yok');
    const alt = s.alt ? sel.player(s.alt.pid) : null; const why = pickReason(p, s.ip);
    return h('li', { class: s.stars < 2.5 ? 'is-weak' : '' }, h('span', { class: 'twz-xi__pos' }, slotTR(s.slot)),
      h('div', { class: 'twz-xi__p' }, h('b', null, p.name), h('small', null, `${IPN[s.ip]?.name || ''} · ${OOPN[s.oop]?.name || ''}`)), notch(s.stars),
      h('p', { class: 'twz-xi__w' }, why ? `Neden: ${why}.` : '', alt ? ` Alternatif: ${alt.name}.` : ''),
      h('p', { class: 'twz-xi__r mu' }, IPN[s.ip]?.desc || '')); };
  return [h('div', { class: 'twz-lead' }, h('h2', { class: 't-d2' }, 'Yardımcının ilk 11\'i'), h('p', { class: 'mu' }, `${P.name} planına göre her mevkiye role en uygun oyuncu kondu. Kurulumdan sonra taktik ekranında istediğin oyuncuyu sürükleyip değiştirebilirsin.`)),
    h('div', { class: 'twz-grid2 twz-grid2--xi' },
      h('div', { class: 'twz-col' }, miniPitch(P.oop, { xi: x.xi, big: true }), panel('Yedekler', { sub: 'En güçlü 9 oyuncu' }, h('ul', { class: 'twz-bench' }, bench.map((p) => h('li', null, posChip(p.pos[0]), h('span', { class: 'grow ell' }, p.name), ovr(p, { size: 's' })))))),
      panel('Mevki mevki', { flush: true }, h('ol', { class: 'twz-xi' }, x.xi.map(row))))];
}

/** Final patch = the plan's own measured instructions, then the style's, then the chosen mentality. */
function finalPatch() { const P = planOf(wz.plan) || data().plans[0]; const S = styleById(wz.style); return { ...(P.tac || {}), ...(S ? S.patch : {}), mentality: mentOf() }; }
function stepSum() {
  const P = planOf(wz.plan) || data().plans[0]; const S = styleById(wz.style); const patch = finalPatch(); const M = MENTALITY[mentOf() - 1];
  const meta = teamMeta(); const def = { tempo: 2, width: 2, direct: 2, engage: 2, line: 2, press: 2, dwidth: 2, cross: 1, shoot: 1, dribble: 1, tackle: 2 };
  const by = { poss: [], trans: [], def: [] };
  const ALWAYS = ['direct', 'tempo', 'width', 'counter', 'cpress', 'engage', 'line', 'press']; // the backbone of each phase, shown even at the default
  const full = { ...def, counter: false, cpress: false, ...patch };
  for (const m of meta) { if (m.id === 'mentality') continue; const v = full[m.id]; if (!ALWAYS.includes(m.id) && (!(m.id in patch) || def[m.id] === v || v === false || v === 'mixed' || v == null)) continue;
    const opt = m.values?.find((x) => x.v === v); if (!opt) continue; (by[m.group] || by.poss).push({ l: m.label, v: opt.l, plus: opt.plus, minus: opt.minus }); }
  const col = (k, t) => h('section', { class: 'twz-sumc' }, h('h3', null, t), by[k].length ? h('ul', null, by[k].map((x) => h('li', null, h('b', null, `${x.l}: `, h('span', null, x.v)), x.plus ? h('small', { class: 'is-up' }, x.plus) : null, x.minus ? h('small', { class: 'is-down' }, x.minus) : null))) : h('p', { class: 'mu t-s' }, 'Varsayılan ayarlar.'));
  const fit = data().styles.find((x) => x.id === wz.style);
  return [h('div', { class: 'twz-lead' }, h('h2', { class: 't-d2' }, 'Taktiğin özeti'), h('p', { class: 'mu' }, 'Kurduğunda diziliş, roller, takım talimatları ve ilk 11 birlikte ayarlanır. Yeni bir sistem olduğu için oyuncular birkaç hafta alışacak; antrenmanda taktik çalışması uyumu hızlandırır.')),
    h('div', { class: 'twz-sumhead' },
      h('div', null, h('small', null, 'Oyun tarzı'), h('b', null, S ? S.n : 'Özel'), fit ? h('small', { class: 'num mu' }, `Kadroya uyum ${pct(fit.score)}`) : null),
      h('div', null, h('small', null, 'Plan'), h('b', null, P.name), h('small', { class: 'num mu' }, P.ip !== P.oop ? `Top bizde ${P.ip} · rakipte ${P.oop}` : P.oop)),
      h('div', null, h('small', null, 'Mentalite'), h('b', null, M.n), h('small', { class: 'mu' }, M.plus))),
    h('div', { class: 'twz-sum' }, col('poss', 'Top bizdeyken'), col('trans', 'Geçişlerde'), col('def', 'Top rakipteyken')),
    P.weak.length ? assistant(`Dikkat: ${P.weak.map(slotTR).join(', ')} mevkilerinde bu plana tam uyan oyuncumuz yok. Transfer listesine eklemeyi düşünebiliriz.`) : assistant('Planla kadro birbirine uyuyor. Hazırlık maçlarında oturtmaya bakarız.')];
}

// ------------------------------------------------------------------ frame
function assistant(text) {
  const a = sel.staff().find((x) => x.role === 'assistant');
  return h('aside', { class: 'twz-asst' }, face(a?.id || 3, sel.me().club, 44), h('div', null, h('small', null, a ? `${a.name}, yardımcı antrenör` : 'Yardımcı antrenör'), h('p', { class: 't-voice' }, text)));
}
function build() {
  const P = planOf(wz.plan) || data().plans[0]; const x = planXI(players(), P.id);
  applyPreset(P.id);
  const patch = finalPatch(); act.setTactics(patch);
  act.setTactics({ slots: x.xi.map((s) => ({ pid: s.pid })), bench: [] });
  act.fillBench();
  if (act.visit) act.visit('tactics');
  if (wz.style && act.setManagerStyle) act.setManagerStyle(wz.style, { formation: P.oop });
  let fam = null; try { fam = sel.familiarity(); } catch (e) { fam = null; }
  const low = fam && fam.overall != null && fam.overall < 60;
  toast(`Taktik kuruldu: ${styleById(wz.style)?.n || P.name}, ${P.ip !== P.oop ? `${P.ip} / ${P.oop}` : P.oop}${low ? ` · takım uyumu %${Math.round(fam.overall)}, antrenmanda taktik çalışması uyumu hızlandırır` : ''}`,
    low ? { ms: 8000, action: { l: 'Antrenmana git', f: () => { location.hash = '#/antrenman'; } } } : {});
  wz.step = 0; wz.plan = null; wz.style = null; wz.ment = null;
  location.hash = '#/taktik';
}
function rail() {
  const S = styleById(wz.style); const P = wz.plan ? planOf(wz.plan) : null;
  return h('aside', { class: 'twz-rail' },
    h('div', { class: 'twz-rail__pitch' }, P ? miniPitch(P.oop, { xi: wz.step >= 4 ? planXI(players(), P.id).xi : P.xi }) : miniPitch(sel.tactics()?.formation || '4-2-3-1')),
    h('dl', { class: 'twz-rail__dl' },
      h('div', null, h('dt', null, 'Oyun tarzı'), h('dd', null, S ? S.n : '–')),
      h('div', null, h('dt', null, 'Plan'), h('dd', null, P ? `${P.name}` : '–')),
      h('div', null, h('dt', null, 'Diziliş'), h('dd', { class: 'num' }, P ? (P.ip !== P.oop ? `${P.ip} / ${P.oop}` : P.oop) : '–')),
      h('div', null, h('dt', null, 'Mentalite'), h('dd', null, wz.step >= 3 || wz.ment ? MENTALITY[mentOf() - 1].n : '–'))));
}
function wizard() {
  const club = sel.me()?.club; if (!club) return h('div', { class: 'twz' }, h('p', null, 'Taktik kurmak için bir kulübün olmalı.'));
  if (wz.key !== club.id) { wz.key = club.id; wz.step = 0; wz.style = null; wz.plan = null; wz.ment = null; }
  if (wz.step >= 2 && !wz.style) wz.style = data().styles[0]?.id;
  if (wz.step >= 3 && !wz.plan) wz.plan = stylePlans(styleById(wz.style))[0]?.id;
  const body = [stepSquad, stepStyle, stepPlan, stepMent, stepXI, stepSum][wz.step]();
  const go = (i) => { wz.step = Math.max(0, Math.min(STEPS.length - 1, i)); refresh(); requestAnimationFrame(() => document.querySelector('.twz-main')?.scrollIntoView({ block: 'start', behavior: 'auto' })); };
  const last = wz.step === STEPS.length - 1;
  return h('div', { class: 'twz' },
    h('header', { class: 'twz-head' }, h('div', { class: 'twz-head__t' }, h('small', null, `${club.name} · taktik kurulumu`), h('h1', { class: 't-d1' }, 'Taktik kur')),
      h('ol', { class: 'twz-steps', 'aria-label': 'Adımlar' }, STEPS.map(([k, l], i) => h('li', { class: [i === wz.step && 'is-on', i < wz.step && 'is-done'] },
        h('button', { type: 'button', onclick: () => go(i), 'aria-current': i === wz.step ? 'step' : null }, h('i', { class: 'num' }, i < wz.step ? '✓' : i + 1), h('span', null, l)))))),
    h('div', { class: 'twz-body' }, h('main', { class: 'twz-main' }, ...[].concat(body)), rail()),
    h('footer', { class: 'twz-foot' },
      wz.step ? btn('Geri', { kind: 'ghost', icon: 'left', onClick: () => go(wz.step - 1) }) : btn('Taktik ekranına dön', { kind: 'ghost', href: '#/taktik' }),
      h('span', { class: 'twz-foot__s mu' }, `${wz.step + 1} / ${STEPS.length} · ${STEPS[wz.step][1]}`),
      last ? btn('Taktiği kur', { kind: 'pri', icon: 'check', onClick: build }) : btn(`Devam: ${STEPS[wz.step + 1][1]}`, { kind: 'pri', iconRight: 'right', onClick: () => go(wz.step + 1) })));
}
/** Open the wizard from the first step. */
export function openWizard() { wz.step = 0; wz.style = null; wz.plan = null; wz.ment = null; location.hash = '#/taktik/kur'; }

register({ id: 'tactics-wizard', path: 'taktik/kur', section: 'tactics', title: 'Taktik kur', render: wizard });

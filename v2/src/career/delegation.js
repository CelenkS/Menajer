// Menajer 26 — delegation to staff (T4): the assistant manager runs training / match prep / individual focus /
// opposition instructions, the set-piece coach runs set pieces. Every decision is made with the staff member's
// attributes, and he leaves short plain-Turkish notes explaining it. The user can override anything; an override takes
// that area back until it is delegated again.
//
// Decision quality dq (1..20) per area:
//   training   0.45·tactical + 0.30·fitness + 0.25·manMgmt      (assistant)
//   matchPrep  0.50·tactical + 0.50·analysis                    (assistant)
//   individual 0.40·manMgmt + 0.30·tactical + 0.30·mean(attacking, defending, technical)
//   setpieces  0.75·setPieces + 0.25·tactical                   (set-piece coach, else the assistant)
//   opposition 0.60·tactical + 0.40·analysis                    (assistant)
// Error rate per decision e = clamp((15 − dq)/14, 0.03, 0.65): dq 5 → 0.65 (most choices generic or poor), 10 → 0.36,
// 15 → 0.03. A good assistant plans the load around matches, works on the tactic's familiarity gaps and the squad's
// weakest area; a poor one schedules heavy days before matches, ignores familiarity and picks focuses at random.
// Coaching quality per area (staff.areaQuality) and facilities still scale every training gain as before.
import { clamp, addDays, dow, daysBetween, avg, AREA_ATTR, KEY_ATTR, ALL_ATTR } from './util.js';
import { staffOf } from './staff.js';
import { levelOfCA, CA_PER_POINT } from '../world/ability.js';
import { isInjured } from './injuries.js';
import * as training from './training.js';
import * as fam from './familiarity.js';

export const DELEG_AREAS = [
  { id: 'training', n: 'Antrenman programı', staff: 'assistant', fx: 'Haftalık program ve yoğunluk' },
  { id: 'matchPrep', n: 'Maç hazırlığı', staff: 'assistant', fx: 'Maç öncesi günlerin seansları' },
  { id: 'individual', n: 'Bireysel antrenman', staff: 'assistant', fx: 'Oyuncuların bireysel odakları' },
  { id: 'setpieces', n: 'Duran toplar', staff: 'setpiece', fx: 'Duran top senaryoları, kullanıcılar ve duran top savunması' },
  { id: 'opposition', n: 'Rakibe özel talimatlar', staff: 'assistant', fx: 'Maç öncesi rakip oyunculara özel talimatlar' },
];
const AREA_BY = Object.fromEntries(DELEG_AREAS.map((a) => [a.id, a]));
const DAY_TR = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const TRAIN_AREA_TR = { attack: 'hücum', defence: 'savunma', technical: 'teknik', physical: 'fiziksel', mental: 'zihinsel', tactical: 'taktik' };

/** Delegation state on W.career.deleg. */
export function state(W) {
  W.career = W.career || {};
  const D = W.career.deleg || (W.career.deleg = { who: {}, notes: [], seq: 0, last: {} });
  for (const a of DELEG_AREAS) if (!D.who[a.id]) D.who[a.id] = 'user';
  return D;
}
const isStaff = (W, area) => state(W).who[area] === 'staff';

/** Who would do an area: the set-piece coach for set pieces (else the assistant); the assistant otherwise. */
export function staffFor(W, cid, area) {
  const all = staffOf(W, cid);
  const best = (role) => all.filter((s) => s.role === role).sort((a, b) => dqOf(b, area) - dqOf(a, area))[0] || null;
  if (area === 'setpieces') return best('setpiece') || best('assistant');
  return best('assistant');
}
/** Decision quality 1..20 of a staff member for an area. */
export function dqOf(s, area) {
  if (!s || !s.sat) return 4;
  const a = s.sat; const g = (k) => a[k] || 1;
  switch (area) {
    case 'training': return 0.45 * g('tactical') + 0.3 * g('fitness') + 0.25 * g('manMgmt');
    case 'matchPrep': return 0.5 * g('tactical') + 0.5 * g('analysis');
    case 'individual': return 0.4 * g('manMgmt') + 0.3 * g('tactical') + 0.3 * (g('attacking') + g('defending') + g('technical')) / 3;
    case 'setpieces': return 0.75 * g('setPieces') + 0.25 * g('tactical');
    case 'opposition': return 0.6 * g('tactical') + 0.4 * g('analysis');
    default: return 10;
  }
}
export const errRate = (dq) => clamp((15 - dq) / 14, 0.03, 0.65);

function note(W, area, s, text) {
  const D = state(W);
  D.notes.unshift({ id: ++D.seq, date: W.date, area, areaName: AREA_BY[area] ? AREA_BY[area].n : area, by: s ? s.name : 'Yardımcı antrenör', role: s ? s.role : 'assistant', text });
  if (D.notes.length > 40) D.notes.length = 40;
}

// ------------------------------------------------------------------ actions / selectors
/**
 * Delegate an area to staff ('staff' | 'assistant' | 'setpiece') or take it back ('user').
 * @returns {{ok:boolean, msg?:string}}
 */
export function setDelegation(W, ctx, area, who) {
  const A = AREA_BY[area]; if (!A) return { ok: false, msg: 'Bilinmeyen alan.' };
  const to = who === 'user' || who === 'manager' ? 'user' : ['staff', 'assistant', 'setpiece'].includes(who) ? 'staff' : null;
  if (!to) return { ok: false, msg: 'Geçersiz seçim.' };
  const cid = W.me && W.me.clubId; if (cid == null) return { ok: false, msg: 'Bir kulübünüz yok.' };
  const s = to === 'staff' ? staffFor(W, cid, area) : null;
  if (to === 'staff' && !s) return { ok: false, msg: area === 'setpieces' ? 'Duran top antrenörünüz ya da yardımcınız yok.' : 'Yardımcı antrenörünüz yok.' };
  const D = state(W); D.who[area] = to;
  if (to === 'staff') { delete D.last[area]; note(W, area, s, `${A.n} artık bende. ${qualityLine(dqOf(s, area))}`); act(W, ctx, cid, area, true); remember(W, cid); }
  else { if (area === 'training' || area === 'matchPrep') clearPlan(W, cid); note(W, area, null, `${A.n} yeniden sizde.`); }
  return { ok: true, who: to };
}
const qualityLine = (dq) => (dq >= 15 ? 'Bu işi iyi bilirim.' : dq >= 11 ? 'Elimden geleni yaparım.' : dq >= 7 ? 'Deneyeceğim ama bu konuda pek iyi değilim.' : 'Açıkçası bu konuda zayıfım.');
/** The user changed something in a delegated area: it comes back to him. */
export function takeBack(W, area, why = 'değişiklik yaptınız') {
  if (!isStaff(W, area)) return false;
  const D = state(W); D.who[area] = 'user';
  if ((area === 'training' || area === 'matchPrep') && W.me && W.me.clubId != null) clearPlan(W, W.me.clubId);
  note(W, area, null, `${AREA_BY[area].n} için ${why}; bu alan yeniden sizde.`);
  return true;
}

/** sel.delegation(): areas with who / staff / quality, and the latest notes. */
const SP_KEYS = ['takers', 'routines', 'setDef', 'setPieces'];
/**
 * Call after a direct tactics edit by the user (port's setTaker / setRoutine / setTactics): takes the set-piece area back
 * when the patch touches takers, routines or set-piece marking, and the opposition area when it touches opp.
 * @param {object} patch the tactics patch (for setTaker pass {takers:…}, for setRoutine {routines:…})
 * @returns {string[]} areas taken back
 */
export function tacticsEdited(W, patch) {
  const out = []; if (!patch || typeof patch !== 'object') return out;
  if (SP_KEYS.some((k) => k in patch) && takeBack(W, 'setpieces', 'duran top ayarlarını değiştirdiniz')) out.push('setpieces');
  if ('opp' in patch && takeBack(W, 'opposition', 'rakip talimatlarını değiştirdiniz')) out.push('opposition');
  return out;
}
export function view(W) {
  const cid = W.me && W.me.clubId; const D = state(W);
  return {
    areas: DELEG_AREAS.map((a) => {
      const s = cid != null ? staffFor(W, cid, a.id) : null; const dq = s ? dqOf(s, a.id) : null;
      return { id: a.id, name: a.n, effect: a.fx, who: D.who[a.id], staff: s ? { id: s.id, name: s.name, role: s.role, quality: Math.round(dq * 10) / 10, stars: clamp(Math.round(dq / 2) / 2, 0.5, 5) } : null,
        options: [{ v: 'user', label: 'Ben' }].concat(s ? [{ v: 'staff', label: s.role === 'setpiece' ? 'Duran top antrenörü' : 'Yardımcı antrenör' }] : []) };
    }),
    notes: D.notes.slice(0, 20),
  };
}

// ------------------------------------------------------------------ daily
/** Daily (before training): overrides, weekly planning, set pieces, opposition instructions. */
export function daily(W, ctx) {
  const cid = W.me && W.me.clubId; if (cid == null || !W.clubs[cid]) return;
  const D = state(W);
  if (!DELEG_AREAS.some((a) => D.who[a.id] === 'staff')) return;
  detectOverrides(W, cid);
  const monday = dow(W.date) === 1;
  for (const a of DELEG_AREAS) if (D.who[a.id] === 'staff') act(W, ctx, cid, a.id, monday);
  remember(W, cid);
}
function act(W, ctx, cid, area, weekly) {
  const s = staffFor(W, cid, area); if (!s) { takeBack(W, area, 'görevli personel kalmadı'); return; }
  const rng = ctx && ctx.rng ? ctx.rng : Math.random;
  const t = training.ensure(W.clubs[cid]);
  if (area === 'training' || area === 'matchPrep') { if (weekly || !t.plan || t.plan.to < W.date || planStale(W, cid, t.plan)) planWeek(W, rng, cid); }
  else if (area === 'individual') { if (weekly || !state(W).last.individual) individual(W, rng, cid, s); }
  else if (area === 'setpieces') setPieces(W, rng, cid, s, weekly);
  else if (area === 'opposition') opposition(W, rng, cid, s);
}

/** Detect user edits made outside career actions (tactics screen): set pieces and opposition instructions. */
function detectOverrides(W, cid) {
  const D = state(W); const t = W.clubs[cid].tactics; const tr = training.ensure(W.clubs[cid]);
  // training screen edits made directly on club.training (ui-port setSession / setIntensity / setIndividual)
  if (D.who.training === 'staff' && D.last.trSig && D.last.trSig !== trSig(tr)) takeBack(W, 'training', 'programı değiştirdiniz');
  if (D.who.individual === 'staff' && D.last.indSig && D.last.indSig !== JSON.stringify(tr.ind || {})) takeBack(W, 'individual', 'bireysel programı değiştirdiniz');
  if (!t) return;
  if (D.who.setpieces === 'staff' && D.last.setpieces && D.last.setpieces !== spSig(t)) takeBack(W, 'setpieces', 'duran toplarda değişiklik yaptınız');
  if (D.who.opposition === 'staff' && D.last.opposition && D.last.opposition !== JSON.stringify(t.opp || {})) takeBack(W, 'opposition', 'rakip talimatlarını değiştirdiniz');
}
const trSig = (t) => JSON.stringify([t.schedule, t.intensity, !!t.auto]);
/** Remember what the staff left, so later edits by the user can be told apart. */
function remember(W, cid) { const D = state(W); const tr = training.ensure(W.clubs[cid]); D.last.trSig = trSig(tr); D.last.indSig = JSON.stringify(tr.ind || {}); }
const spSig = (t) => JSON.stringify([t.takers || {}, t.routines || {}, t.setDef || 'mixed']);

// ------------------------------------------------------------------ training plan
function clearPlan(W, cid) { const t = W.clubs[cid] && W.clubs[cid].training; if (t) delete t.plan; }
function planStale(W, cid, plan) { // fixtures moved since the plan was made
  const dates = (training.matchDates(W)[cid] || []).filter((d) => d >= plan.from && d <= plan.to).join(',');
  return dates !== plan.m;
}
const FAM_SESSION = { mentality: 'tactical', passing: 'technical', tempo: 'tactical', shapeIn: 'tactical', shapeOut: 'defence', press: 'defence', engage: 'tactical', line: 'defence', buildup: 'technical', chances: 'attack', transition: 'tactical', setpieces: 'setpiece' };
const LOAD = (s) => (training.SESSIONS[s] ? training.SESSIONS[s].load : 0);

/** Squad's weakest training areas (XI averages relative to each other), weakest first. */
function weakAreas(W, cid) {
  const xi = xiPlayers(W, cid).filter((p) => p.pos[0] !== 'GK');
  const sc = ['attack', 'defence', 'technical', 'physical', 'mental'].map((a) => [a, avg(xi, (p) => avg(AREA_ATTR[a], (k) => (p.at && p.at[k]) || 10))]);
  return sc.sort((x, y) => x[1] - y[1]).map(([a, v]) => ({ a, v }));
}
function xiPlayers(W, cid) {
  const c = W.clubs[cid];
  const ids = c.tactics && c.tactics.slots ? c.tactics.slots.map((s) => s.pid).filter((id) => id != null) : [];
  const ps = (ids.length >= 9 ? ids : c.squad.slice().sort((a, b) => (W.players[b].ca || 0) - (W.players[a].ca || 0)).slice(0, 11)).map((id) => W.players[id]).filter(Boolean);
  return ps;
}

/**
 * The assistant's match-aware week (7 days from today) → club.training.plan {from, to, m, days:{date:[sessions]}, by}.
 * With matchPrep delegated he also plans the day before each match; otherwise that day comes from the user's schedule.
 */
export function planWeek(W, rng, cid) {
  const club = W.clubs[cid]; const t = training.ensure(club); const D = state(W);
  const sT = staffFor(W, cid, 'training'); const sP = staffFor(W, cid, 'matchPrep');
  const doT = D.who.training === 'staff' && sT, doP = D.who.matchPrep === 'staff' && sP;
  if (!doT && !doP) { delete t.plan; return null; }
  const eT = errRate(dqOf(sT, 'training')), eP = errRate(dqOf(sP, 'matchPrep'));
  // overload mistakes near a match (the injury-risk kind): the 3% floor of small slips does not apply, so a good assistant (≥ 16) never makes them
  const oT = Math.max(0, eT - 0.05) * 1.08, oP = Math.max(0, eP - 0.05) * 1.08;
  const md = training.matchDates(W)[cid] || [];
  const from = W.date, to = addDays(W.date, 6);
  // what to work on: familiarity gaps of the current tactic and the squad's weakest area
  const ev = fam.evaluate(W, cid);
  const gaps = ev ? fam.AREA_IDS.map((id) => ({ id, v: ev.areas[id] })).filter((g) => g.v < 72).sort((a, b) => a.v - b.v) : [];
  const useFam = rng() >= eT; // a poor assistant often does not look at familiarity at all
  const weak = weakAreas(W, cid);
  // a weekly priority list, used in turn: the biggest familiarity gap, the weakest area, tactics, the next gap, the
  // second weakest area, technique — so development and familiarity are balanced (≈ 4 familiarity sessions a week)
  const f0 = useFam && gaps[0] ? FAM_SESSION[gaps[0].id] : 'tactical', f1 = useFam && gaps[1] && gaps[1].v < 60 ? FAM_SESSION[gaps[1].id] : weak[2].a;
  const spLow = ev && ev.areas.setpieces < 90; // keeps set-piece work going every week while it is not perfect
  const needs = [f0, weak[0].a, 'tactical', weak[1].a, f1, spLow ? 'setpiece' : 'technical'];
  const pool = ['attack', 'defence', 'technical', 'tactical', 'physical', 'setpiece', 'mental', 'teamBond'];
  let ni = 0;
  const pickNeed = () => (rng() < eT ? pool[Math.floor(rng() * pool.length)] : needs[ni++ % needs.length]);
  const days = {}; let physicalDone = false; const notes = { overload: 0, famN: 0, focusN: 0 };
  const matchesIn = md.filter((d) => d >= from && d <= to);
  const intensity = (() => {
    if (rng() < eT * 0.6) return rng() < 0.6 ? 'high' : 'normal'; // generic or overloaded
    // a good assistant never pushes the daily load over 4 (where training injuries start): low in congested weeks
    return matchesIn.length >= 2 ? 'low' : 'normal';
  })();
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    const toM = nextIn(md, d), since = prevIn(md, d);
    if (toM === 0) continue; // match day
    let ss;
    if (toM === 1) { // day before the match
      if (!doP) continue; // the user's own day
      ss = rng() < oP ? ['physical', pickNeed(), 'rest'] : ['matchPrep', rng() < eP ? 'tactical' : 'setpiece', 'rest'];
      if (LOAD(ss[0]) + LOAD(ss[1]) > 3) notes.overload++;
    } else if (!doT) continue;
    else if (since === 1) ss = rng() < oT ? ['physical', pickNeed(), 'rest'] : ['recovery', 'rest', 'rest'];
    else if (toM === 2) { const a = pickNeed(); ss = rng() < oT ? ['physical', a, 'rest'] : [a === 'physical' ? 'tactical' : a, doP && rng() >= eP ? 'matchPrep' : 'rest', 'rest']; }
    else if (!matchesIn.length && dow(d) === 0 && rng() >= eT) ss = ['recovery', 'rest', 'rest']; // a matchless week still gets a day off
    else {
      const a = pickNeed(), b = pickNeed();
      const wantPhys = !physicalDone && toM >= 4 && rng() >= eT;
      const light = (x) => (LOAD(x) <= 1 ? x : x === 'defence' || x === 'attack' ? 'tactical' : 'mental'); // keeps physical days at load ≤ 4
      ss = wantPhys ? ['physical', light(a === 'physical' ? 'tactical' : a), 'rest'] : [a, b === 'physical' ? 'tactical' : b, toM >= 4 ? (rng() < eT ? pickNeed() : 'rest') : 'rest'];
      if (wantPhys) physicalDone = true;
    }
    ss = ss.slice(0, training.MAX_SESSIONS);
    if (toM <= 2 && training.dayLoad(ss, intensity) > 4) notes.overload++;
    for (const s of ss) { if (useFam && gaps.length && FAM_SESSION[gaps[0].id] === s) notes.famN++; if (s === weak[0].a) notes.focusN++; }
    days[d] = ss;
  }
  t.plan = { from, to, m: matchesIn.join(','), days, by: (doT ? sT : sP).id };
  if (doT) t.intensity = intensity;
  // the assistant explains the week
  const parts = [];
  if (matchesIn.length) parts.push(`Bu hafta ${matchesIn.map((d) => DAY_TR[dow(d)]).join(' ve ')} maçı var` + (notes.overload ? ', maç öncesinde de yüklendim; takım hazır olur' : ', maçtan önceki iki gün yükü düşürdüm'));
  else parts.push('Bu hafta maç yok, yükü artırdım');
  if (doT && useFam && gaps.length && notes.famN) parts.push(`${fam.AREA_DEF.find((a) => a.id === gaps[0].id).n.toLocaleLowerCase('tr')} uyumu zayıf (%${Math.round(gaps[0].v)}), ${notes.famN} seans ekledim`);
  if (doT && notes.focusN && weak[0].a !== 'physical') parts.push(`takımın ${TRAIN_AREA_TR[weak[0].a]} tarafı zayıf, ${notes.focusN} ${TRAIN_AREA_TR[weak[0].a]} seansı koydum`);
  if (doT) parts.push(`yoğunluk: ${training.INTENSITY[intensity].n.toLocaleLowerCase('tr')}`);
  if (doT && !useFam && gaps.length) parts.push('her zamanki programla devam ediyoruz');
  note(W, doT ? 'training' : 'matchPrep', doT ? sT : sP, cap(parts.join('; ')) + '.');
  return t.plan;
}
const cap = (s) => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
function nextIn(md, d) { for (const x of md) if (x >= d) return daysBetween(d, x); return 99; }
function prevIn(md, d) { let b = 99; for (const x of md) { if (x < d) b = daysBetween(x, d); else break; } return b; }

// ------------------------------------------------------------------ individual focus
function individual(W, rng, cid, s) {
  const club = W.clubs[cid]; const t = training.ensure(club); const e = errRate(dqOf(s, 'individual'));
  let good = 0, rand = 0;
  for (const pid of club.squad || []) {
    const p = W.players[pid]; if (!p || !p.at) continue;
    const keys = KEY_ATTR[p.pos[0] === 'GK' ? 'GK' : ({ DL: 'FB', DR: 'FB', WBL: 'FB', WBR: 'FB', DC: 'DC', DM: 'DM', MC: 'MC', ML: 'W', MR: 'W', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' })[p.pos[0]] || 'MC'];
    let focus;
    if (rng() < e) { focus = rng() < 0.5 ? null : ALL_ATTR[Math.floor(rng() * ALL_ATTR.length)]; rand++; }
    else { focus = keys.slice().sort((a, b) => (p.at[a] || 0) - (p.at[b] || 0))[0]; good++; }
    const cur = t.ind[pid] || {};
    if (focus) t.ind[pid] = Object.assign(cur, { focus }); else if (cur.focus) delete cur.focus;
  }
  state(W).last.individual = W.date;
  note(W, 'individual', s, good >= rand ? `Bireysel odakları yeniledim: ${good} oyuncu mevkisinin en zayıf temel özelliğine çalışıyor.` : `Bireysel odakları yeniledim; ${good + rand} oyuncunun programını belirledim.`);
}

// ------------------------------------------------------------------ set pieces
const takerScore = {
  corner: (p) => g(p, 'cor') * 0.6 + g(p, 'cro') * 0.25 + g(p, 'tec') * 0.15,
  fk: (p) => g(p, 'fk') * 0.6 + g(p, 'tec') * 0.2 + g(p, 'lon') * 0.1 + g(p, 'cmp') * 0.1,
  pen: (p) => g(p, 'pen') * 0.6 + g(p, 'cmp') * 0.3 + g(p, 'fin') * 0.1,
  throw: (p) => g(p, 'lth') * 0.8 + g(p, 'str') * 0.2,
};
const g = (p, k) => (p.at && p.at[k]) || 1;
/** An attribute threshold tuned on the old scale (CA = 10 × M) expressed on T1's scale v2 (same CA). */
const AT = (t) => levelOfCA(10 * t);
/** Attribute spreads shrink by 10 / CA_PER_POINT on scale v2; misjudgement noise shrinks with them. */
const SPREAD = 10 / CA_PER_POINT;
const aerial = (p) => g(p, 'hea') * 0.6 + g(p, 'jum') * 0.4;
/**
 * The set-piece coach (or assistant) sets takers, routines and marking from the XI's attributes; a poor coach adds
 * noise to his judgement and sometimes picks a routine that does not suit the squad. Re-done weekly or when the XI changes.
 */
export function setPieces(W, rng, cid, s, weekly = true) {
  const club = W.clubs[cid]; const t = club.tactics; if (!t || !t.slots) return null;
  const D = state(W);
  const xi = t.slots.map((x) => x.pid).filter((id) => id != null && W.players[id]).map((id) => W.players[id]);
  const key = xi.map((p) => p.id).sort().join(',');
  if (!weekly && D.last.spXi === key && D.last.setpieces === spSig(t)) return null;
  const plan = spPlan(xi, s, t);
  const before = spSig(t);
  t.takers = plan.takers; t.routines = plan.routines; t.setDef = plan.setDef;
  D.last.setpieces = spSig(t); D.last.spXi = key;
  if (before !== D.last.setpieces) note(W, 'setpieces', s, plan.text);
  return plan;
}
/**
 * Pure set-piece decision for an XI (players with at/pos/name/id) by a coach (staff person). His judgement errors are
 * stable for a given XI (a poor coach is consistently wrong rather than reshuffling every week).
 * @returns {{takers:Object, routines:Object, setDef:string, text:string}}
 */
export function spPlan(xi, s, t = {}) {
  const key = xi.map((p) => p.id).sort().join(',');
  const dq = dqOf(s, 'setpieces'), e = errRate(dq), noise = (20 - dq) * 0.35 * SPREAD;
  let n = 0; const rng = () => (hashStr(`${s.id}|${key}|${n++}`) % 100000) / 100000;
  const out = xi.filter((p) => p.pos[0] !== 'GK');
  const judge = (f) => out.map((p) => ({ p, v: f(p) + gauss(rng) * noise })).sort((a, b) => b.v - a.v)[0].p;
  const takers = { ...(t.takers || {}) };
  takers.corner = judge(takerScore.corner).id; takers.fk = judge(takerScore.fk).id; takers.pen = judge(takerScore.pen).id; takers.throw = judge(takerScore.throw).id;
  const air = out.map(aerial).sort((a, b) => b - a).slice(0, 4); const airTop = avg(air);
  const bestHeader = out.slice().sort((a, b) => aerial(b) - aerial(a))[0];
  const fkBest = Math.max(...out.map(takerScore.fk)), lthBest = Math.max(...out.map((p) => g(p, 'lth')));
  const rnd = (arr) => arr[Math.floor(rng() * arr.length)];
  let corner = airTop >= AT(13) ? (['ST', 'AMC'].includes(bestHeader.pos[0]) ? 'near' : 'far') : airTop < AT(10) ? 'short' : 'mixed';
  let fk = fkBest >= AT(14) ? 'direct' : airTop >= AT(13) ? 'cross' : 'auto';
  let thr = lthBest >= AT(14) ? 'long' : 'short';
  const mar = avg(xi, (p) => g(p, 'mar')), hea = avg(xi, (p) => g(p, 'hea')), pos = avg(xi, (p) => g(p, 'pos'));
  let setDef = mar >= AT(12) && hea >= AT(12) ? 'man' : pos >= AT(12) ? 'zonal' : 'mixed';
  if (rng() < e) corner = rnd(['near', 'far', 'centre', 'short', 'edge', 'mixed']);
  if (rng() < e) fk = rnd(['auto', 'direct', 'cross', 'short']);
  if (rng() < e) thr = rnd(['short', 'long']);
  if (rng() < e) setDef = rnd(['zonal', 'man', 'mixed']);
  const routines = { ...(t.routines || {}), corner, fk, throw: thr };
  const nm = (id) => { const p = xi.find((x) => x.id === id); return p ? p.name : '-'; };
  const why = corner === 'far' || corner === 'near' ? `hava toplarında güçlüyüz (${bestHeader.name})` : corner === 'short' ? 'kafa vuruşunda zayıfız, kısa korner oynayacağız' : 'kornerlerde karışık oynayacağız';
  const text = `Kornerleri ${nm(takers.corner)}, frikikleri ${nm(takers.fk)}, penaltıları ${nm(takers.pen)} kullanacak; ${why}.` + (fk === 'direct' ? ' İyi bir frikikçimiz var, direkt şut deneyeceğiz.' : '') + (thr === 'long' ? ` ${nm(takers.throw)} uzun taç atacak.` : '') + ` Duran top savunması: ${{ man: 'adam adama', zonal: 'alan', mixed: 'karışık' }[setDef]}.`;
  return { takers, routines, setDef, text };
}
function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function gauss(rng) { return (rng() + rng() + rng() + rng() - 2) * 1.22; }

// ------------------------------------------------------------------ opposition instructions
const OPP_GROUP = { DC: 'CB', DL: 'FB', DR: 'FB', WBL: 'WB', WBR: 'WB', DM: 'DM', MC: 'CM', ML: 'WM', MR: 'WM', AML: 'W', AMR: 'W', AMC: 'AM', ST: 'ST' };
/** The day before a match: specific instructions against the opponent's most dangerous players. */
export function opposition(W, rng, cid, s) {
  const md = training.matchDates(W)[cid] || [];
  const d = md.find((x) => x >= W.date); if (!d || daysBetween(W.date, d) > 1) return null;
  const fx = Object.values(W.fixtures || {}).find((f) => f.date === d && (f.home === cid || f.away === cid)); if (!fx) return null;
  const oppId = fx.home === cid ? fx.away : fx.home; const D = state(W);
  if (D.last.oppFor === fx.id) return null;
  const t = W.clubs[cid].tactics; if (!t) return null;
  const e = errRate(dqOf(s, 'opposition'));
  const opp = (W.clubs[oppId].squad || []).map((id) => W.players[id]).filter((p) => p && p.pos[0] !== 'GK' && !isInjured(W, p)).sort((a, b) => (b.ca || 0) - (a.ca || 0)).slice(0, 11);
  const out = {}; const lines = [];
  const att = opp.filter((p) => ['ST', 'AMC', 'AML', 'AMR'].includes(p.pos[0]))[0];
  const play = opp.filter((p) => ['MC', 'DM', 'AMC'].includes(p.pos[0])).sort((a, b) => (g(b, 'pas') + g(b, 'vis')) - (g(a, 'pas') + g(a, 'vis')))[0];
  const wing = opp.filter((p) => p !== att && ['AML', 'AMR', 'ML', 'MR'].includes(p.pos[0])).sort((a, b) => g(b, 'dri') - g(a, 'dri'))[0];
  const groups = Object.values(OPP_GROUP);
  const grp = (p) => (rng() < e ? groups[Math.floor(rng() * groups.length)] : OPP_GROUP[p.pos[0]] || 'CM');
  if (att && rng() >= e * 0.5) { const k = grp(att); out[k] = Object.assign(out[k] || {}, { tight: 1 }); lines.push(`${att.name} yakın markaj`); }
  if (play && rng() >= e * 0.5) { const k = grp(play); out[k] = Object.assign(out[k] || {}, { press: 1 }); lines.push(`${play.name} sıkı pres`); }
  if (wing && rng() >= e * 0.5) { const k = grp(wing); out[k] = Object.assign(out[k] || {}, { foot: 1 }); lines.push(`${wing.name} zayıf ayağına yönlendir`); }
  t.opp = out; D.last.opposition = JSON.stringify(out); D.last.oppFor = fx.id;
  note(W, 'opposition', s, lines.length ? `${W.clubs[oppId].name} maçı için: ${lines.join(', ')}.` : `${W.clubs[oppId].name} maçı için özel talimat vermedim.`);
  return out;
}


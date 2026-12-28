/**
 * UI port (T1 → T5): the game's selectors and actions in the shape the UI expects (studio/requests/t1.md;
 * src/ui/mock/api.js is the executable spec). Screens read only through `sel`, change only through `act`.
 *
 * View conventions (match the mock so screens work unchanged):
 *   fixture views: { ...fixture, result: [hg, ag] | null, res: MatchResult, events: { ev, stats, ratings, pom, lineups } }
 *   player views:  knowledge-aware { id, p, name, age, ovr, ovrR, kn, at, pot, potR, club, value, wage, until, role, … }
 *   table rows:    { clubId, club, pos, p, w, d, l, gf, ga, pts, form: ['G','B','M'], zone }
 * Career systems (transfers, contracts, finance, training, scouting, morale, jobs) are T4's modules called through here.
 * @module game/ui-port
 */
import { relangAll } from '../career/text.js';
import { backfillNames } from '../season/history.js';
import '../text/script-tr.js';
import { Game, newCareer as startCareer, loadCareer, takeJob as gameTakeJob, licenceKey } from './game.js';
import { mins } from './results.js';
import { refreshAppearance } from '../world/appearance.js';
import { openStore } from '../core/store.js';
import { addDays, windowState, formatDate, buildCalendar } from '../core/time.js';
import { ageOn, clamp } from '../core/util.js';
import { POS_LABEL } from '../world/schema.js';
import { autoTactics, benchFor, blankTactics, predictOpponent, repairTactics, xiComplete } from './tactics.js';
import { xiAdvice } from './xi-advice.js';
import { FORMATIONS, ROLES, roleRating, posFit, buildShape, registerShape } from '../match/roles.js';
import { defaultTactics, normTactics } from '../match/tactics.js';
import * as S from './selectors.js';
import * as transfers from '../career/transfers.js';
import * as contracts from '../career/contracts.js';
import * as live from '../career/live-nego.js';
import * as finance from '../career/finance.js';
import { interestIn as interestOf } from '../career/valuation.js';
import { outlookFor } from '../career/outlook.js';
import * as board from '../career/board.js';
import * as scouting from '../career/scouting.js';
import * as training from '../career/training.js';
import * as morale from '../career/morale.js';
import * as jobs from '../career/jobs.js';
import { LICENCES } from '../career/config.js';
import * as staffFx from '../career/staff.js';
import * as fans from '../career/fans.js';
import * as starsM from '../career/stars.js';
import * as famM from '../career/familiarity.js';
import * as progM from '../career/progress.js';
import * as youthM from '../career/youth.js';
import * as briefing from '../career/briefing.js';
import { seasonOf as seasonOfDate } from '../career/util.js';
import * as delegM from '../career/delegation.js';
import * as aiSquad from '../career/ai-squad.js';
import { ctxFor } from '../career/index.js';
import { forFixture, introLines } from '../render/broadcast.js';
import * as ownClub from './own-club.js';
import { loadData } from '../world/data.js';
import { attendance as attendanceModel } from '../career/attendance.js';
import * as projectsM from '../career/projects.js';
import { contComp, slotsForRank } from '../season/continental.js';
import { clubCoeff } from '../season/coefficients.js';
import { intlView } from '../season/nations.js';

/** @type {Game|null} */ let G = null;
let W = null;
let store = null;
let careerList = [];
const sqCache = { key: null, v: null };
const listeners = new Set();
const emit = (topic, data) => { for (const f of listeners) { try { f(topic, data); } catch (e) { console.error(e); } } };
/** Subscribe: fn(topic, data); topics 'world' | 'careers' | 'settings' | 'saved' | 'match' | 'day'. */
export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const meta = { kind: 'game', name: 'Futbol Menajer 26' };

// Save store and the state of the save list. The list is only called empty when the store is known good: a store that
// did not open (IndexedDB failed, Cache Storage or memory stand-in) or a list that could not be read is 'degraded' and
// the start screen says so with a retry instead of "Kayıt yok".
let storeStatus = { state: 'checking', kind: null, error: null, persisted: null, recoverable: [], mirrorAt: null };
let storeRetryAt = 0;
let storeOpening = null;
async function getStore(force = false) {
  if (G && G.store && G.store !== store && (!store || (G.store.health === 'ok' && store.health !== 'ok'))) store = G.store;
  // a store that came up degraded is opened again (at most every 5 s, or at once when the user taps "Tekrar dene")
  if (!store || (store.health === 'degraded' && (force || Date.now() >= storeRetryAt))) {
    // callers at start-up (save list, storage check) share one opening: two openings would each run the repairs
    if (!storeOpening) { storeRetryAt = Date.now() + 5000; storeOpening = openStore().finally(() => { storeOpening = null; }); }
    const s2 = await storeOpening;
    // a second degraded store would be empty (memory) or no better: keep the one that holds this session's saves
    if (!store || s2.health === 'ok') store = s2;
  }
  return store;
}
const lastFileBackup = () => { try { return +globalThis.localStorage?.getItem('menajer2_lastFileBackup') || null; } catch { return null; } };
async function refreshCareers(force = false) {
  try {
    const st = await getStore(force);
    careerList = await st.list();
    // no save is ever removed on its own: a club-less save is a career started out of work ('Boşta başla') or one the user was sacked in
    let persisted = st.persisted;
    try { persisted = (await globalThis.navigator?.storage?.persisted?.()) ?? persisted; } catch { /* not offered */ }
    const scan = !G || force;
    storeStatus = { ...storeStatus, state: st.health, kind: st.kind, error: st.error ? String(st.error.message || st.error) : null, persisted, mirrorAt: await st.mirrorTime().catch(() => null), scanning: scan };
    emit('careers');
    // the scan reads every copy outside the list (orphan backups need decoding): on the start screen, not after each in-game save
    if (scan) {
      try { storeStatus = { ...storeStatus, recoverable: await st.recoverable() }; } catch (e) { console.warn('[store] recovery scan failed', e); }
      storeStatus = { ...storeStatus, scanning: false };
    }
  } catch (e) {
    console.warn('[store] save list could not be read', e);
    careerList = [];
    storeStatus = { ...storeStatus, state: 'degraded', error: String(e && (e.message || e)) };
  }
  emit('careers'); return careerList;
}
refreshCareers();

const DEF_SETTINGS = { skin: 'stad', theme: 'dark', nav: 'rail', density: 'comfortable', text: 'm', motion: 'auto', music: true, musicVol: 0.6, sfx: true, sfxVol: 0.8, autosave: 'weekly', advMode: 'event', advPace: 'normal',
  continueStops: { mail: 'important', scout: true, deadline: true }, matchHighlights: 'key', currency: 'EUR', pinned: ['#/kadro', '#/taktik', '#/transfer/arama'] };
function settings() {
  try {
    const st = { ...DEF_SETTINGS, ...JSON.parse(globalThis.localStorage?.getItem('menajer2_settings') || '{}') };
    if ((st.skinV || 0) < 4) { st.skin = 'stad'; st.skinV = 4; } // v4 interface: the default look is Stad (stadium night, glass panels, gold, Source Serif 4 + Instrument Sans)
    if (st.advV !== 2) { st.advMode = 'event'; st.advV = 2; } // Devam now runs to the next event (days flow, a message stops it) by default
    return st;
  } catch { return { ...DEF_SETTINGS }; }
}

const myId = () => W.me.clubId;
const C = id => W.clubs[id];
const P = id => W.players[id];
const BRR = new Map();
/** His best role rating over every slot group and role (cached per player per day). */
function bestRoleRating(p) {
  const k = `${p.id}|${W.date}`; if (BRR.has(k)) return BRR.get(k);
  if (BRR.size > 4000) BRR.clear();
  let best = 0; for (const r of Object.values(ROLES)) for (const g of r.g || []) { const v = roleRating(p, g, r.id); if (v > best) best = v; }
  BRR.set(k, best); return best;
}
const ctx = () => G.ctx;
const touch = () => { G.dirty = true; emit('world'); };

const newOnboarding = () => ({ active: true, squad: false, tactics: false, training: false, done: false });
/** Wizard values onto the user's person: name, nat, born, look, style, lic, past (shared by takeJob and startUnemployed). */
/**
 * New-career profile effects (wizard "Geçmiş" and "Menajer tarzı"). Starting attributes mirror game.js newCareer; the
 * wizard sends only choices, the numbers are made here so a repeated call gives the same manager.
 */
const MGR_BASE = { tactical: 12, motivation: 12, manMgmt: 12, attacking: 11, defending: 11, judgingAbility: 11, judgingPotential: 11, discipline: 11, adaptability: 12, determination: 13, youth: 10, mental: 11, fitness: 10 };
/** Attributes the wizard lets the user raise with its point budget. */
export const MGR_ALLOC = ['tactical', 'motivation', 'manMgmt', 'attacking', 'defending', 'youth', 'fitness', 'judgingPotential'];
const MGR_POINTS = 8, MGR_MAX_ADD = 4;
/** Coaching focus → attribute bonus. */
const MGR_FOCUS = { attack: { attacking: 2, tactical: 1 }, defence: { defending: 2, discipline: 1 }, youth: { youth: 2, judgingPotential: 1 }, fitness: { fitness: 2, determination: 1 }, people: { manMgmt: 2, motivation: 1 } };
const PAST_RESPECT = { none: 0, amat: 0, semi: 1, pro: 2, intl: 3 };
const PAST_BOARD = { none: 0, amat: 0, semi: 1, pro: 3, intl: 5 };
const LIC_BOARD = { none: -3, c: -1, b: 0, a: 1, pro: 3 };
/** What the background changes at the start: player respect (+man-management/motivation) and the board's first confidence. */
export function managerStartFx(lic, past) {
  const k = licenceKey(lic);
  return { respect: PAST_RESPECT[past] ?? 0, board: (PAST_BOARD[past] ?? 0) + (LIC_BOARD[k] ?? 0), points: MGR_POINTS, maxAdd: MGR_MAX_ADD, alloc: MGR_ALLOC, base: { ...MGR_BASE }, focus: JSON.parse(JSON.stringify(MGR_FOCUS)) };
}
/** Starting attributes from the wizard choices (alloc: points per MGR_ALLOC key, capped by the budget). */
function managerSat(m) {
  const sat = { ...MGR_BASE };
  let left = MGR_POINTS;
  for (const k of MGR_ALLOC) { const v = Math.max(0, Math.min(MGR_MAX_ADD, Math.round(+(m.alloc?.[k]) || 0), left)); sat[k] += v; left -= v; }
  for (const [k, v] of Object.entries(MGR_FOCUS[m.focus] || {})) sat[k] = (sat[k] || 10) + v;
  const r = PAST_RESPECT[m.past] ?? 0; sat.manMgmt += r; sat.motivation += Math.ceil(r / 2);
  for (const k in sat) sat[k] = clamp(sat[k], 1, 20);
  return sat;
}
function applyManager(person, m = {}) {
  const nm = m.first || m.last ? [m.first, m.last].map((x) => String(x || '').trim()).filter(Boolean).join(' ') : m.name;
  if (nm) { const parts = String(nm).trim().split(/\s+/); person.first = m.last ? String(m.first || '').trim() : parts.length > 1 ? parts.slice(0, -1).join(' ') : ''; person.last = m.last ? String(m.last).trim() : parts[parts.length - 1]; person.name = parts.join(' '); W.me.name = person.name; }
  if (m.nat) person.nat = m.nat;
  if (m.nat2 !== undefined) person.nat2 = m.nat2 && m.nat2 !== person.nat ? m.nat2 : null;
  if (m.born) person.born = m.born;
  if (m.look) (person.ext ||= {}).look = m.look;
  if (m.style) person.style = { ...(person.style || {}), philosophy: m.style };
  if (m.formation || m.focus || m.play) person.style = { ...(person.style || {}), ...(m.formation ? { formation: m.formation } : {}), ...(m.focus ? { focus: m.focus } : {}), ...(m.play ? { play: m.play } : {}) };
  if (m.lic || m.past) person.bg = { ...(person.bg || {}), badge: m.lic || person.bg?.badge || 'A', playedAt: m.past || person.bg?.playedAt || null };
  if (m.lic || !person.licence) person.licence = licenceKey(m.lic ?? person.bg?.badge);
  if (m.alloc || m.focus || m.past) person.sat = { ...(person.sat || {}), ...managerSat(m) };
  if (Number.isFinite(m.rep) && W.me.clubId == null) person.rep = clamp(Math.round(m.rep), 1, 99);
  person.achievements ||= { titles: 0, promotions: 0, cups: 0, seasons: 0 };
}
/** Wizard "Menajer tarzı" at the first club: formation and play-style instructions (no players picked: onboarding does that). */
function applyStartTactics(club, m) {
  const f = m.tactics?.formation; if (!f || !FORMATIONS[f]) return;
  const t = blankTactics(f);
  for (const [k, v] of Object.entries(m.tactics.patch || {})) if (k in t && (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') && typeof t[k] === typeof v) t[k] = v;
  club.tactics = t;
}
function bind(game) {
  G = game; W = game.W;
  refreshAppearance(W);   // older saves: skin and hair from country and name
  backfillNames(W);       // awards and records of older saves: names kept while the players can still be found
  relangAll(W);           // news and mail written in the other language (kept with their template) read in this one
  regShapes();
  // saves from before the fix: an XI inherited at a job-offer hire came with no bench; the assistant names one
  { const id = W.me && W.me.clubId, t = id != null ? W.clubs[id]?.tactics : null; if (t && xiComplete(t) && !(t.bench || []).length) t.bench = benchFor(W, id, t); }
  game.bus.on('saved', () => { emit('saved'); refreshCareers(); });
  game.bus.on('match', f => emit('match', f));
  // any hire of the user (job offer accepted, approach, respondJob) starts onboarding at the new club, as takeJob does
  game.bus.on('event', e => { if (e && e.type === 'hired' && game.W.me.clubId === e.clubId) { game.W.ui.onboarding = newOnboarding(); game.dirty = true; } });
  let lastSave = W.date;
  // autosave is only marked due while days run; act.cont() saves once after the whole jump (no packing mid-jump)
  game.bus.on('day', () => {
    const st = settings().autosave;
    const every = st === 'daily' ? 1 : st === 'monthly' ? 30 : st === 'off' ? Infinity : 7;
    if (Math.abs(Date.parse(W.date) - Date.parse(lastSave)) / 864e5 >= every) { lastSave = W.date; saveDue = true; }
  });
}
let saveDue = false;
/** Run a due autosave after the jump; the UI has already been told the new state, the save slices in the background. */
function autosaveIfDue() {
  if (!saveDue || !G) return;
  saveDue = false;
  G.save().catch(e => console.warn('Otomatik kayıt başarısız', e));
}

// ------------------------------------------------------------------------------------------ views
const RES_EV = { g: 'goal', pen: 'goal', og: 'goal', yc: 'yellow', rc: 'red', inj: 'inj', sub: 'sub' };
/** Fixture view (mock shape). */
function fx(f) {
  if (!f) return null;
  const r = f.result;
  const v = { ...f, res: r, result: r ? [r.hg, r.ag] : null };
  if (r) {
    const side = s => (s === 'h' ? 0 : 1);
    const ev = (r.ev || []).map(e => ({ t: RES_EV[e.t] || e.t, ...minOut(e), side: side(e.side), by: e.p ?? null, as: e.a ?? null, how: e.t === 'pen' ? 'penaltı' : e.t === 'og' ? 'kendi kalesine' : 'ayak', og: e.t === 'og' || undefined }));
    const st = r.stats || {};
    const pair = k => [st.h?.[k] ?? 0, st.a?.[k] ?? 0];
    const ratings = {}; for (const id in r.ratings || {}) ratings[id] = r.ratings[id] / 10;
    v.events = {
      ev, ratings, pom: r.motm ?? null, lineups: r.lineups ? { home: r.lineups.h, away: r.lineups.a } : null,
      stats: { poss: pair('poss'), shots: pair('shots'), onT: pair('sot'), xg: pair('xg'), corners: pair('corners'), fouls: pair('fouls'), passes: pair('passes'), passPct: pair('passPct'), bigCh: pair('big') }
    };
    if (r.pens) v.pens = [r.pens.h, r.pens.a];
    v.events.viz = r.viz || null;
  }
  const comp = W.comps[f.compId];
  v.compName = comp ? comp.name : '';
  return v;
}

/** Knowledge-aware player view. */
function pview(p) {
  if (!p) return null;
  const own = p.clubId != null && p.clubId === myId();
  const kn = own ? 1 : scouting.knowledge(W, p.id);
  const k = Math.round(kn * 100);
  const ovr = scouting.ovrOf(p.ca);
  let ovrR = null;
  if (!own && k < 100) { const r = scouting.caRange(W, p.id, kn); if (r) ovrR = [scouting.ovrOf(r[0] ?? r.lo ?? p.ca), scouting.ovrOf(r[1] ?? r.hi ?? p.ca)]; }
  const at = {};
  for (const a in p.at) {
    if (own || k >= 100) { at[a] = p.at[a]; continue; }
    const r = scouting.attrRange(W, p.id, a, kn) ?? scouting.roughRange(W, p.id, a);   // unwatched: a wide first impression
    at[a] = r == null ? null : Array.isArray(r) ? (r[0] === r[1] ? r[0] : r) : r;
  }
  const potKnown = own || kn >= scouting.POT_KN;
  let potR = null;
  if (!potKnown && kn >= 0.4) { const r = scouting.paRange(W, p.id, kn); if (r) potR = [scouting.ovrOf(r[0] ?? p.pa), scouting.ovrOf(r[1] ?? p.pa)]; }
  const club = p.clubId != null ? C(p.clubId) : null;
  const st = p.stats[W.season];
  const stats = st ? { apps: st.apps, g: st.g, a: st.a, min: st.min, avgR: st.rN ? +(st.rSum / st.rN / 10).toFixed(2) : 0, yc: st.yc, rc: st.rc, pom: st.motm, cs: st.cs } : { apps: 0, g: 0, a: 0, min: 0, avgR: 0, yc: 0, rc: 0, pom: 0 };
  const listed = !!(p.ext?.career?.listed || p.listed);
  return {
    id: p.id, p, name: p.name, short: p.short, age: ageOn(p.born, W.date), nat: p.nat, pos: p.pos, posText: p.pos.map(x => POS_LABEL[x]).join(', '),
    ovr: ovrR ? null : ovr, ovrR, kn: k, at, pot: potKnown ? scouting.ovrOf(p.pa) : null, potR, club, clubId: p.clubId,
    value: p.value, wage: p.con ? p.con.wage : 0, until: p.con ? p.con.until : null, role: p.con ? p.con.role : null,
    cond: Math.round(p.cond ?? 100), sharp: Math.round(p.sharp ?? 60), morale: Math.round(p.morale ?? 60), inj: p.inj && p.inj.until > W.date ? p.inj : null, ban: p.ban || 0,
    stats, own, listed, wantsAway: !!(p.happy && (p.happy.wantAway || p.happy.wantsAway)), shortlisted: W.ui.shortlist.includes(p.id),
    youth: !!p.youth, squadNo: p.squadNo, foot: p.foot, height: p.height, hid: own ? p.hid : null, release: p.con ? p.con.release : null,
    personality: p.personality, traits: p.traits, face: p.face, honours: p.ext?.honours || []
  };
}

function tableView(compId, stageIdx = null) {
  const comp = W.comps[compId]; if (!comp) return [];
  return S.table(W, compId, stageIdx).map(r => ({ ...r, club: C(r.clubId), form: (r.form || '').split('').filter(Boolean) }));
}

/** Register the user's own (dragged) shapes kept in the save, so every lookup by formation name finds them. */
function regShapes() {
  for (const c of Object.values(W?.clubs || {})) { const sh = c?.tactics?.shape; if (sh) registerShape(sh.name, sh.defs); }
  for (const L of Object.values(W?.ui?.tacticSlots || {})) for (const x of L || []) if (x?.tactics?.shape) registerShape(x.tactics.shape.name, x.tactics.shape.defs);
}
function tacticsView(clubId = myId()) {
  const c = clubId != null ? C(clubId) : null;
  if (!c) return null; // no club (out of work): there is no club tactic to show
  if (!c.tactics || !c.tactics.slots) c.tactics = autoTactics(W, clubId);
  const t = c.tactics, shape = FORMATIONS[t.formation] || [];
  // older saves and partial updates may lack these lists
  if (!Array.isArray(t.bench)) t.bench = []; if (!t.opp) t.opp = {}; if (!t.takers) t.takers = { corner: null, fk: null, pen: null, captain: null }; if (!t.routines) t.routines = { corner: 'near', fk: 'auto', throw: 'short' };
  for (const s of t.slots) if (!s.pi) s.pi = {};
  t.slots.forEach((s, i) => { if (shape[i]) { s.slot = shape[i].slot; s.g = shape[i].g; } });
  return t;
}

// ------------------------------------------------------------------------------------------ selectors
export const sel = {
  careers: () => careerList,
  /** Save store state for the Kayıtlar screen: {state:'checking'|'ok'|'degraded', kind, error, persisted, recoverable[], mirrorAt, fileAt}. */
  storageStatus: () => ({ ...storeStatus, recoverable: storeStatus.recoverable.map((c) => ({ key: c.key, src: c.src, ...c.meta })), fileAt: lastFileBackup() }),
  /** New-career wizard: start effects of licence and playing past (respect, board), attribute budget. */
  managerStartFx: (lic, past) => managerStartFx(lic, past),
  /** Coaching licences: {k, n, maxClubRep} (the club reputation each one allows). */
  licences: () => LICENCES.map((l) => ({ ...l })),
  active: () => !!W,
  world: () => W,
  game: () => G,
  date: () => W.date,
  season: () => W.season,
  seasonLabel: () => S.seasonName(W),
  mode: () => W.mode,
  settings,
  me() { const person = W.people[W.me.personId]; const club = W.me.clubId != null ? C(W.me.clubId) : null; return { person, club, comp: club ? W.comps[club.compId] : null, age: person ? ageOn(person.born, W.date) : null }; },
  club: id => C(id),
  clubs: () => Object.values(W.clubs),
  comp: id => W.comps[id],
  comps: () => Object.values(W.comps).filter(c => c.active),
  compsOfClub: id => S.compsOfClub(W, id),
  person: id => W.people[id],
  player: id => pview(P(id)),
  playerRaw: id => P(id),
  squad: (clubId = myId()) => C(clubId).squad.map(id => pview(P(id))).filter(Boolean),
  youth: (clubId = myId()) => C(clubId).youthSquad.map(id => pview(P(id))).filter(Boolean),
  /** Academy state for the user's club: next intake day, past intakes, mentoring pairs, the youth set-up's effects. */
  academy: (clubId = myId()) => {
    if (clubId == null) return null;
    const c = C(clubId), e = staffFx.effects(W, clubId), q = (e.q || {});
    const md = youthM.intakeDay(c.country); let next = `${W.date.slice(0, 4)}-${md}`;
    const done = W.career.intakeDone && W.career.intakeDone[`${clubId}:${seasonOfDate(W.date)}`];
    if (next < W.date || (next === W.date && done)) next = `${+W.date.slice(0, 4) + 1}-${md}`;
    const fac = c.facilities || { youth: 10, recruit: 10 };
    const intakes = (W.career.intakeStats || []).filter(x => x.clubId === clubId).map(x => ({ season: x.season, n: x.n, golden: !!x.golden, maxPot: scouting.ovrOf(x.maxPa), meanPot: scouting.ovrOf(x.meanPa) }));
    const mentors = Object.entries(c.mentors || {}).map(([y, m]) => ({ young: pview(P(+y)), mentor: pview(P(m)) })).filter(x => x.young && x.mentor);
    return { next, days: Math.round((Date.parse(next) - Date.parse(W.date)) / 864e5), facYouth: fac.youth || 10, facRecruit: fac.recruit || 10,
      expected: clamp(Math.round(1 + (fac.youth || 10) / 5 + (fac.recruit || 10) / 8 + (e.youthIntakeCount || 0)), 2, 10),
      youthQ: q.youth != null ? Math.round(q.youth * 10) / 10 : null, youthDev: Math.round(((e.youthDev || 1) - 1) * 100), intakeCA: Math.round(e.youthIntakeCA || 0), intakes, mentors };
  },
  table: (compId, stageIdx = null) => tableView(compId, stageIdx),
  fixtures({ clubId, compId, played, from, to, limit, season = W.season } = {}) {
    let a = [];
    for (const k in W.fixtures) {
      const f = W.fixtures[k];
      if (clubId != null && f.home !== clubId && f.away !== clubId) continue;
      if (compId != null && f.compId !== compId) continue;
      if (season != null && f.season !== season) continue;
      if (played != null && !!f.result !== played) continue;
      if (from && f.date < from) continue;
      if (to && f.date > to) continue;
      a.push(f);
    }
    a.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.id - y.id));
    if (limit) a = played ? a.slice(-limit) : a.slice(0, limit);
    return a.map(fx);
  },
  fixture: id => fx(W.fixtures[id]),
  nextFixture: (clubId = myId()) => (clubId == null ? null : fx(S.nextFixture(W, clubId))),
  /** Between our last match and 1 July: {season, fixtures (release date), start (first league Saturday), review}; else null. */
  offSeason() {
    if (!W || W.me.clubId == null || S.nextFixture(W, myId())) return null;
    const md = W.date.slice(5); if (md < '04-01' || md > '06-30') return null;
    const y = +W.date.slice(0, 4);
    return { season: y, fixtures: `${y}-07-01`, start: buildCalendar(y).leagueStart, review: `${y}-06-30`, reviewDone: W.date >= `${y}-06-30` };
  },
  form(clubId = myId(), n = 5) { return S.lastResults(W, clubId, n).map(f => ({ f: fx(f), r: S.outcome(f, clubId) })); },
  /** The message that holds Devam (contract talks after an agreed transfer): {mailId, offerId, pid, subject} or null. */
  blocking() { if (!W) return null; const m = transfers.blockingMail(W); return m ? { mailId: m.id, offerId: m.refs?.offerId, pid: m.refs?.playerId, subject: m.subject } : null; },
  /** What "Devam" will do next. */
  nextEvent() {
    if (W.me.clubId == null) return { kind: 'day', date: addDays(W.date, 1), label: 'Sonraki gün' };
    const bm = transfers.blockingMail(W);
    if (bm) return { kind: 'block', date: W.date, mail: bm, offerId: bm.refs?.offerId, label: 'Sözleşme görüşmesi' };
    const today = G.userFixtureToday();
    if (today) return { kind: 'match', date: W.date, fixture: fx(today), label: 'Maç günü' };
    const off = Object.values(W.transfers.offers).find(o => o.sellerUser && ['pending', 'countered'].includes(o.status));
    if (off) return { kind: 'offer', date: W.date, offer: off, label: 'Bekleyen transfer teklifi' };
    const f = S.nextFixture(W, myId());
    // a transfer-window stop (weekly digest in pre-season, "closes in 3 days") before the next match
    const ws = W.transfers ? briefing.nextWindowStop(W, myId()) : null;
    // off-season (no fixture left): the next Monday stop (board, renewals, staff), else the 23 June notice / 30 June review
    if (!f && W.career) {
      const os = briefing.nextOffStop(W, myId());
      if (os) { const e = { kind: 'off', date: os.date, step: os.step, label: { board: 'Yönetim toplantısı', contracts: 'Sözleşme yenileme', staff: 'Teknik ekip değerlendirmesi' }[os.step] }; if (!ws || e.date <= ws.date) return e; }
      const md = W.date.slice(5), y = W.date.slice(0, 4);
      const e2 = md >= '05-01' && md < '06-30' ? (md < '06-23' && (C(myId()).squad || []).some((id) => W.players[id]?.con?.until <= `${y}-06-30`) ? { kind: 'off', date: `${y}-06-23`, step: 'expiry', label: 'Sözleşme son hafta' } : { kind: 'off', date: `${y}-06-30`, step: 'review', label: 'Sezon değerlendirmesi' }) : null;
      if (e2 && (!ws || e2.date <= ws.date)) return e2;
    }
    if (ws && (!f || ws.date < f.date)) return { kind: 'window', date: ws.date, closing: ws.closing, label: ws.closing ? 'Transfer dönemi kapanıyor' : 'Transfer dönemi özeti' };
    if (f) { const opp = C(f.home === myId() ? f.away : f.home); return { kind: 'match', date: f.date, fixture: fx(f), label: `${opp.short} (${f.home === myId() ? 'İ' : 'D'})` }; }
    return { kind: 'day', date: addDays(W.date, 1), label: 'Sonraki gün' };
  },
  calendar(from = W.date, days = 14) {
    const out = [], me = myId();
    // key dates of the whole span, past days included (the calendar shows what happened too)
    const keys = S.keyDates(W, days, from);
    for (let i = 0; i < days; i++) {
      const d = addDays(from, i), items = [];
      if (me != null) for (const f of G.fixturesOn(d)) if (f.home === me || f.away === me) items.push({ kind: 'match', f: fx(f) });
      for (const k of keys) if (k.date === d) items.push({ kind: k.kind, label: k.label });
      let tr = null;
      if (me != null) { try { tr = training.sessionsToday(W, me, d); } catch { tr = null; } }
      out.push({ date: d, items, training: tr });
    }
    return out;
  },
  keyDates: (days = 60, from) => S.keyDates(W, days, from || W.date),
  /** International breaks of the season (month calendar shades their days). */
  intlBreaks: () => (W && W.cal && W.cal.intl ? W.cal.intl.map(b => ({ name: b.name, start: b.start, end: b.end })) : []),
  inbox: () => W.inbox.slice().reverse(),
  unread: () => W.inbox.reduce((s, m) => s + (m.read ? 0 : 1), 0),
  news: () => W.news.slice().reverse(),
  fans: () => (W.me.clubId != null ? C(myId()).fans : null),
  /** Squad strength against the league (best XI by line and bench depth, ranks 1 = strongest) and the pre-season strength rank. Cached per day. */
  squadStrength(clubId = myId()) {
    const c = clubId != null ? C(clubId) : null; if (!c || c.compId == null) return null;
    const key = `${clubId}|${W.date}|${W.season}`; if (sqCache.key === key) return sqCache.v;
    const ids = board.leagueTeams(W, c.compId).filter(id => W.clubs[id]);
    const all = ids.map(id => ({ id, s: safe(() => S.teamStrength(W, id, c.compId)) })).filter(x => x.s);
    const lines = ['xi', 'gk', 'def', 'mid', 'att', 'depth'];
    const out = { n: all.length, lines: {} };
    for (const k of lines) {
      const sorted = all.map(x => x.s[k]).sort((a, b) => b - a); const mine = all.find(x => x.id === clubId)?.s[k] ?? null;
      out.lines[k] = { v: mine, rank: mine == null ? null : sorted.indexOf(mine) + 1, best: sorted[0], worst: sorted[sorted.length - 1], avg: sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length) };
    }
    const r = safe(() => board.strengthRanks(W, c.compId)); out.preRank = r && r[clubId] != null ? r[clubId] + 1 : null;
    sqCache.key = key; sqCache.v = out; return out;
  },
  tactics: () => tacticsView(),
  formations: () => Object.keys(FORMATIONS),
  formation: k => FORMATIONS[k],
  roles: () => ROLES,
  roleRating: (pid, g, role) => roleRating(P(pid), g, role),
  /** Role stars on the ability-star scale: his best role = his ability stars, other roles lower by what he loses there. */
  roleStars: (pid, g, role) => { const p = P(pid); if (!p) return null; return starsM.roleStarsFor(W, +pid, roleRating(p, g, role), bestRoleRating(p)); },
  posFit: (pid, g) => posFit(P(pid).pos, g),
  slotGroup: (formation, slot) => (FORMATIONS[formation] || FORMATIONS['4-2-3-1']).find(x => x.slot === slot)?.g || 'CM',
  /** The assistant's line-up advice against the CURRENT XI (game/xi-advice.js): holes always, else only clear upgrades, ranked, capped. */
  suggestXI() { const t = tacticsView(); return t ? xiAdvice(W, myId(), t, { q: asstQ() }) : []; },
  training: () => { const c = C(myId()); training.ensure(c); const mon = ((d) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x; })(W.date);
    const eff = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setUTCDate(d.getUTCDate() + i); return safe(() => training.sessionsToday(W, myId(), d.toISOString().slice(0, 10))); });
    return { ...c.training, week: c.training.schedule, eff, individual: c.training.ind, sessions: training.SESSIONS, forecast: safe(() => training.weekForecast(W, myId())) }; },
  finance(clubId = myId()) {
    const s = finance.summary(W, clubId), fc = safe(() => finance.forecast(W, clubId)) || {};
    const lbl = finance.LINE_TR || {};
    const named = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [lbl[k] || k, v]));
    return { balance: s.balance, transferBudget: s.transferBudget, wageBudget: s.wageBudget, wages: s.wageBill + s.staffBill, wageBill: s.wageBill, staffBill: s.staffBill,
      income: named(s.income), spend: named(s.spend), forecast: fc, debt: s.debt, loan: C(clubId)?.finance?.loan || null, ticket: s.ticket, revenue: s.revenue,
      // monthly ledger (user's club): lines by key with LINE_TR labels; seasons from the season-end history rows
      lines: lbl, months: s.months || [], series: (s.months || []).map(m => ({ m: m.m, inc: Object.values(m.in).reduce((a, b) => a + b, 0), out: Object.values(m.out).reduce((a, b) => a + b, 0) })),
      seasons: (s.history || []).map(h => ({ season: h.season, inc: h.totIn || 0, out: h.totOut || 0, bal: h.balance, income: h.income || {}, spend: h.spend || {} })),
      instalments: s.instalments || [], instalmentDebt: s.instalmentDebt || 0, totalDebt: s.totalDebt || 0, loanMonthly: s.loanMonthly || 0, wageRatio: s.wageRatio, inRed: !!s.inRed, ticketPolicy: s.ticketPolicy };
  },
  /** Board room for the user's club: confidence, the sack line, ultimatum, patience text and the confidence trail. */
  boardView() {
    if (myId() == null) return null;
    const c = C(myId()), p = board.panel(W, myId());
    return { confidence: p.confidence, threshold: Math.round(board.threshold(W, c)), ultimatum: p.ultimatum, patienceText: p.patienceText, fans: p.fans, trail: (c.board?.trail || []).slice() };
  },
  /**
   * Board and fan reaction to one of the user's played matches: points against the pre-match expectation, the confidence
   * trail point the match left (and its change from the point before), fan mood now and the post-match fan posts.
   * fanDelta is derived from the same points-against-expectation rule the board uses (board.afterMatch), so it is an estimate.
   */
  matchReaction(fid) {
    const f = W.fixtures[+fid]; const me = myId();
    if (!f || !f.result || me == null || (f.home !== me && f.away !== me)) return null;
    const c = C(me); const home = f.home === me; const opp = home ? f.away : f.home;
    const gf = home ? f.result.hg : f.result.ag, ga = home ? f.result.ag : f.result.hg; const pts = gf > ga ? 3 : gf === ga ? 1 : 0;
    const exp = board.expectedPoints(W, me, opp, home);
    const tr = c.board?.trail || []; let i = -1;
    for (let k = tr.length - 1; k >= 0; k--) if (tr[k].r && tr[k].d === f.date && tr[k].o === opp) { i = k; break; }
    const pt = i >= 0 ? tr[i] : null; const prev = i > 0 ? tr[i - 1] : null;
    const cup = W.comps[f.compId]?.kind !== 'league'; const derby = !!(W.clubs[f.home].rivals || []).includes(f.away);
    const conf = c.board?.confidence ?? null;
    const posts = fans.feed(W, 30).filter((x) => x.date === f.date && x.type !== 'preMatch');
    return {
      pts, exp: Math.round(exp * 100) / 100, cup,
      confAfter: pt ? pt.v : null, confDelta: pt && prev ? Math.round((pt.v - prev.v) * 10) / 10 : null, conf: conf == null ? null : Math.round(conf),
      threshold: Math.round(board.threshold(W, c)), trail: tr.slice(Math.max(0, i - 7), i + 1).map((x) => ({ d: x.d, v: x.v, r: x.r || null })),
      fanMood: c.fans ? Math.round(c.fans.mood) : null, fanDelta: Math.round((pts - exp) * (derby ? 6 : 3) + (gf - ga >= 3 ? 2 : 0)), derby, posts,
    };
  },
  /** Head coaches of a league (compId) or of every league: club, person, reputation, board confidence against the sack line, ultimatum, contract. */
  managers({ compId = null, limit = 0 } = {}) {
    const rows = [];
    for (const c of Object.values(W.clubs)) {
      if (compId != null && c.compId !== compId) continue;
      const m = c.managerId != null ? W.people[c.managerId] : null; const b = c.board; const cp = W.comps[c.compId];
      if (!m || !b || !cp || cp.kind !== 'league') continue;
      const th = board.threshold(W, c);
      rows.push({ clubId: c.id, club: c.name, compId: c.compId, comp: cp.name, tier: cp.tier || 1, country: cp.country || c.country || null, clubRep: c.rep,
        pid: m.id, name: m.name, nat: m.nat, born: m.born, human: !!m.human, rep: Math.round(m.rep ?? 0), style: m.style || null, licence: m.licence || null,
        conf: Math.round(b.confidence ?? 60), threshold: Math.round(th), margin: Math.round((b.confidence ?? 60) - th), ultimatum: b.ultimatum || null, form: b.form || '',
        wage: m.contract?.wage ?? null, until: m.contract?.until ?? null, ach: m.achievements || null, exp: b.expectation || null });
    }
    rows.sort((a, b) => a.margin - b.margin);
    return limit ? rows.slice(0, limit) : rows;
  },
  staff: (clubId = myId()) => C(clubId).staffIds.map(id => W.people[id]).filter(Boolean),
  /** Free staff as market rows for the user's club (person fields + q, stars, roleName, ask, interest, willing, gain …), best first. */
  staffMarket: (role = null) => (W.me.clubId != null ? staffFx.marketRows(W, myId(), { role, limit: 150 })
    : Object.values(W.people).filter(p => p.clubId == null && !p.human && !['agent', 'chairman', 'manager'].includes(p.role)).slice(0, 150)),
  /** Would this person sign, and for what: {ok, code, msg, ask, interest, years, limit, have, room}. */
  staffOffer: (pid, terms = {}) => (W.me.clubId != null ? staffFx.offer(W, myId(), pid, terms) : null),
  /** Scouting report with live fog: at{k: n|[lo,hi]|null}, ca, pa, kn, fog{hidden,ranged,exact}, stale. */
  scoutReport: pid => scouting.reportView(W, pid),
  /** Supporter posts, newest first: [{id,date,user,name,handle,text,type,tone,likes,rt,rival?}]. */
  fanFeed: (n = 20) => fans.feed(W, n),
  /** Stadium expansion and facility upgrades: running projects, options with the board's answer, ticket policy (career/projects.js). */
  projects: () => (W && W.me.clubId != null ? projectsM.view(W, myId()) : null),
  /** Expected crowd for a fixture (career/attendance.js): {att, cap, seats, fill, atmo, awayFill, derby, sellout, factors}. */
  attendance: fid => (W && W.fixtures[fid] ? attendanceModel(W, W.fixtures[fid]) : null),
  /** Each staff role's effect from T4's numbers (career/staff.js effects), in the mock's shape plus T4's own lines. */
  staffEffects(clubId = myId()) {
    if (clubId == null) return [];
    const e = staffFx.effects(W, clubId), q = e.q || {}, a = q.areas || {};
    const pct = m => Math.round((m - 1) * 100), r1 = x => Math.round((x || 0) * 10) / 10;
    const sgn = n => `${n >= 0 ? '+' : '−'}%${Math.abs(n)}`;
    const rows = [
      { k: 'assistant', role: 'Yardımcı antrenör', what: 'Taktik öğrenme hızı', v: pct(e.tacFamiliarity), q: r1(q.assistant) },
      { k: 'coachAtt', role: 'Hücum antrenörleri', what: 'Hücum özelliklerinde gelişim', v: pct(e.train.attack), q: r1(a.attack) },
      { k: 'coachTec', role: 'Teknik antrenörler', what: 'Teknik özelliklerde gelişim', v: pct(e.train.technical), q: r1(a.technical) },
      { k: 'coachDef', role: 'Savunma antrenörleri', what: 'Savunma özelliklerinde gelişim', v: pct(e.train.defence), q: r1(a.defence) },
      { k: 'coachTac', role: 'Taktik antrenörleri', what: 'Taktik ve zihinsel gelişim', v: pct((e.train.tactical + e.train.mental) / 2), q: r1(((a.tactical || 0) + (a.mental || 0)) / 2) },
      { k: 'gk', role: 'Kaleci antrenörü', what: 'Kaleci gelişimi', v: pct(e.train.gk), q: r1(a.gk) },
      { k: 'fitness', role: 'Kondisyoner', what: 'Toparlanma hızı', v: pct(e.recovery), q: r1(q.fitness), extra: `Sakatlık riski ${sgn(pct(e.injuryRisk))}, fiziksel gelişim ${sgn(pct(e.train.physical))}` },
      { k: 'physio', role: 'Fizyoterapist', what: 'Sakatlık süresi', v: pct(e.injuryDays), q: r1(q.physio), inverse: true, extra: `Tekrar sakatlanma riski ${sgn(pct(e.reinjury))}` },
      { k: 'setpiece', role: 'Duran top antrenörü', what: 'Duran top uyumu', v: pct(e.spFamiliarity), q: r1(q.setpiece), extra: `Maçta duran toplardan ${sgn(Math.round(e.setPiece * 100))} etkinlik` },
      { k: 'analyst', role: 'Performans analisti', what: 'Maç hazırlığı', v: Math.round((e.prepBonus || 0) * 100), q: r1(q.analyst), extra: e.analystInsights ? `Rakip raporunda ${e.analystInsights} içgörü` : 'Analist yok: rakip raporu sınırlı' },
      { k: 'scout', role: 'Gözlemciler', what: 'Bilgi toplama hızı', v: pct(e.scoutSpeed), q: r1(q.scout) },
      { k: 'youth', role: 'Altyapı sorumlusu', what: 'Gençlerin gelişimi', v: pct(e.youthDev), q: r1(q.youth), extra: `Altyapı adaylarının kalitesi ${e.youthIntakeCA >= 0 ? '+' : '−'}${Math.abs(Math.round(e.youthIntakeCA))} YK` },
      { k: 'facilities', role: 'Antrenman tesisleri', what: 'Gelişime tesis katkısı', v: pct(e.facilities), q: null }
    ];
    if (q.dof) rows.push({ k: 'dof', role: 'Sportif direktör', what: 'Devredilen pazarlıklarda kazanç', v: Math.round((e.negotiation || 0) * 100), q: r1(q.dof) });
    for (const x of rows) { x.label = x.what; x.value = sgn(x.v); x.good = x.inverse ? x.v <= 0 : x.v >= 0; }
    return rows;
  },
  /** T4's own effect lines (label/value strings). */
  staffEffectLines: (clubId = myId()) => (clubId == null ? [] : staffFx.effectLines(W, clubId)),
  search(f = {}) {
    const out = [], me = myId();
    const budget = me != null ? (C(me).finance.transferBudget || 0) : Infinity;
    for (const id in W.players) {
      const p = W.players[id];
      if (p.retired || p.youth || (me != null && p.clubId === me)) continue;
      if (f.q && !p.name.toLocaleLowerCase('tr').includes(String(f.q).toLocaleLowerCase('tr'))) continue;
      if (f.pos?.length && !f.pos.some(x => p.pos.includes(x))) continue;
      const age = ageOn(p.born, W.date);
      if (f.ageMin && age < f.ageMin) continue;
      if (f.ageMax && age > f.ageMax) continue;
      if (f.nat && p.nat !== f.nat) continue;
      if (f.league && (p.clubId == null || C(p.clubId).compId !== +f.league)) continue;
      if (f.club && p.clubId !== +f.club) continue;
      if (f.valueMax && p.value > f.valueMax) continue;
      if (f.valueMin && p.value < f.valueMin) continue;
      if (f.budget && p.value > budget) continue;
      if (f.wageMax && p.con && p.con.wage > f.wageMax) continue;
      if (f.contract === 'season' && (!p.con || p.con.until > `${W.season + 1}-06-30`)) continue;
      if (f.contract === 'year' && (!p.con || p.con.until > addDays(W.date, 365))) continue;
      if (f.status === 'free' && p.clubId != null) continue;
      if (f.status === 'sale' && !(p.ext?.career?.listed)) continue;
      if (f.foot && p.foot !== f.foot) continue;
      if (f.heightMin && p.height < f.heightMin) continue;
      // "İlgi %" (career/outlook.js, memoised per day and budgets): only players who would talk to us
      if (f.interest && me != null && !((outlookFor(W, p.id, me)?.pct ?? 0) >= f.interest)) continue;
      const v = pview(p);
      if (f.potMin && !(v.pot && v.pot >= f.potMin)) continue;
      let approx = false, ok = true;
      for (const a of f.attrs || []) {
        const val = v.at[a.k]; if (val == null) { ok = false; break; }
        const lo = Array.isArray(val) ? val[0] : val, hi = Array.isArray(val) ? val[1] : val;
        if (!f.strict) { if (hi < a.min || lo > a.max) { ok = false; break; } if (lo < a.min || hi > a.max) approx = true; } else if (lo < a.min || hi > a.max) { ok = false; break; }
      }
      if (!ok) continue;
      out.push({ ...v, approx });
      if (out.length >= 1500) break;
    }
    const sk = f.sort || (f.attrs?.length ? 'a:' + f.attrs[0].k : 'ovr'), dir = f.dir || -1;
    const key = x => (sk === 'ovr' ? x.ovr ?? (x.ovrR ? x.ovrR[1] : 0) : sk === 'age' ? x.age : sk === 'value' ? x.value : sk === 'wage' ? x.wage : sk === 'name' ? x.name : sk === 'pot' ? x.pot || 0 : sk === 'ilgi' ? (me != null ? outlookFor(W, x.id, me)?.pct ?? -1 : 0) : sk.startsWith('a:') ? (Array.isArray(x.at[sk.slice(2)]) ? x.at[sk.slice(2)][1] : x.at[sk.slice(2)] || 0) : 0);
    out.sort((a, b) => { const ka = key(a), kb = key(b); return (ka < kb ? -1 : ka > kb ? 1 : 0) * dir; });
    const res = out.slice(0, 400);
    if (me != null) for (const x of res) x.ilgi = outlookFor(W, x.id, me);
    return res;
  },
  shortlist: () => W.ui.shortlist.map(id => pview(P(id))).filter(Boolean),
  /** "İlgi %": how likely the player is to sign for us {pct, tone, refuses, reasons[{t,neg}]} (null: own player / no club). */
  signOutlook: pid => (myId() == null || !P(pid) ? null : outlookFor(W, +pid, myId())),
  searches: () => W.ui.searches,
  scouting: () => ({ assignments: safe(() => scouting.assignments(W)) || [], reports: Object.values(W.career?.scouting?.reports || {}), scouts: safe(() => scouting.scouts(W)) || [] }),
  offers() {
    const me = myId(); if (me == null) return [];
    return Object.values(W.transfers.offers).filter(o => o.from === me || o.to === me).map(o => ({ ...o, kind: o.to === me ? 'out' : 'in', status: offerStatus(o), stage: o.status, dealKind: o.kind }));
  },
  window(code = null) {
    code = code || (myId() != null ? C(myId()).country : 'TR');
    const w = windowState(W.cal, code, W.date);
    return { open: w.open, name: w.kind === 'winter' || (!w.open && w.nextOpen && w.nextOpen.slice(5) < '06-01') ? 'Ara' : 'Yaz', days: w.daysLeft, closes: w.close, opens: w.nextOpen || null, deadline: w.deadline };
  },
  transferLog: () => (W.transfers.log || []).slice().reverse().map(x => ({ ...x, pid: x.pid ?? x.playerId })),
  nations: () => [...new Set(Object.values(W.players).map(p => p.nat))].sort(),
  leagues: () => Object.values(W.comps).filter(c => c.kind === 'league' && c.active),
  jobs: () => safe(() => jobs.vacancies(W)) || [],
  personality: pid => P(pid)?.personality || 'Dengeli',
  moraleWord: m => (m >= 85 ? 'Çok mutlu' : m >= 70 ? 'Mutlu' : m >= 55 ? 'İyi' : m >= 40 ? 'Huzursuz' : m >= 25 ? 'Mutsuz' : 'Çok mutsuz'),
  history: () => ({ seasons: W.history.seasons, records: W.history.records, trophies: W.me.clubId != null ? C(myId()).trophies : {} }),
  lastMatch: () => fx(W.fixtures[W.ext.game?.lastMatchId]),
  weekSummary: () => W.ext.game?.week || null,
  onboarding: () => { const ob = W.ui.onboarding; if (!ob || ob.done || myId() == null) return ob; return { ...ob, tactics: !!ob.tactics && xiComplete(C(myId()).tactics) }; },
  xiComplete: () => myId() != null && xiComplete(C(myId()).tactics),
  /** Out-of-work view (T4 jobs.unemployedView): reputation, applications, offers, days unemployed; null-ish when employed. */
  unemployed: () => (W ? jobs.unemployedView(W) : null),
  jobOffer: (id) => (W ? jobs.jobOfferView(W, id) : null),
  /** Vacancies (T4 jobs.jobMarket). o: {reachable?, country?} */
  jobMarket: (o = {}) => (W ? jobs.jobMarket(W, o) : null),
  /** Start reputation for a club-less career from wizard values (pure; works before a world exists). lic: wizard licence, past: playing past key. */
  startReputation: (lic, past) => jobs.startRep(licenceKey(lic), past),
  knowledge: pid => Math.round((P(pid)?.clubId === myId() ? 1 : scouting.knowledge(W, pid)) * 100),
  /** Country coefficients: five season scores, the running season (points per entered club), the projected total once the
   *  oldest season drops off, and the continental places the current rank gives ({ASK, AK, AFK}; the cup winner's AK place included). */
  coefficients() {
    const r1 = x => Math.round(x * 10) / 10;
    const rows = Object.entries(W.coeff.countries).map(([code, c]) => {
      const cu = (W.coeff.cur || {})[code]; const cur = cu && cu.clubs ? cu.pts / cu.clubs : 0;
      const slots = { ASK: 0, AK: 0, AFK: 0 }; for (const [k] of slotsForRank(c.rank)) slots[k]++;
      return { code, name: W.countries[code].name, pts: r1(c.total), y: c.pts.map(r1), rank: c.rank, cur: r1(cur), curClubs: cu ? cu.clubs : 0, proj: r1(c.total - (c.pts[0] || 0) + cur), slots };
    }).sort((a, b) => a.rank - b.rank);
    [...rows].sort((a, b) => b.proj - a.proj || a.rank - b.rank).forEach((r, i) => { r.projRank = i + 1; });
    return rows;
  },
  /** Club coefficients (five seasons; `cur` = running season, already counted by the draws), best first. */
  clubCoefficients: (n = 50) => [...new Set([...Object.keys(W.coeff.clubs), ...Object.keys(W.coeff.curClubs || {})])].map(id => { const c = W.coeff.clubs[id] || { total: 0, pts: [] }; return { club: C(+id), pts: c.total, y: c.pts.slice(), cur: (W.coeff.curClubs || {})[id] || 0 }; }).filter(x => x.club).sort((a, b) => b.pts - a.pts).slice(0, n),
  topScorers: (compId, n = 20) => S.topScorers(W, compId, n),
  /** A club's coefficient as the continental draws use it (five-season total plus the running season). */
  clubCoeff: id => (W ? clubCoeff(W, id) : 0),
  continental: key => contComp(W, key),
  /** Engine options for the live match screen (T3). */
  matchSetup(fid) {
    const f = W.fixtures[fid]; if (!f) return null;
    const o = G.engineOptions(fid);
    const home = C(f.home);
    // crowd density (2D/3D), stadium sound and the intro card all read this one attendance model (career/attendance.js)
    const A = attendanceModel(W, f);
    // broadcast identity of the league + today's kick-off time, weather and pitch (render/broadcast.js); the HUD reads comp.broadcast
    const bc = forFixture(W, f); const cp = W.comps[f.compId];
    return { ...o, userSide: f.away === myId() ? 1 : 0,
      comp: bc ? { ...o.comp, key: cp && cp.key, kind: cp && cp.kind, tier: cp && cp.tier, country: cp && cp.country, short: cp && cp.short, broadcast: bc.broadcast, conditions: bc.conditions } : o.comp,
      venue: { attendance: o.attendance, seats: A.seats, cap: A.cap, atmo: A.atmo, awayFill: A.awayFill, sellout: A.sellout,
      name: f.venue ? f.venue.name : home.stadium.name, stadium: f.venue ? f.venue.name : home.stadium.name, city: f.venue ? f.venue.city : home.city,
      ...(bc ? { night: bc.conditions.night } : {}) } };
  },
  /** Broadcast identity and match-day conditions of a fixture: {broadcast, conditions, lines:[conditions, atmosphere]} (render/broadcast.js). */
  broadcast(fid) {
    const f = W && W.fixtures[fid]; const bc = f ? forFixture(W, f) : null; if (!bc) return null;
    const home = C(f.home), away = C(f.away);
    return { ...bc, lines: introLines(bc.broadcast, bc.conditions, { kulup: home && home.name, rakip: away && away.name, sehir: f.venue ? f.venue.city : home && home.city, stadyum: f.venue ? f.venue.name : home && home.stadium && home.stadium.name, derby: !!(home && (home.rivals || []).includes(f.away)), seed: f.id }) };
  },
  /** National teams: current qualifiers/tournament, history ({name, kind, year, groups:[{conf,name,table,matches}], qualified, tour, history}). */
  intl: () => (W ? intlView(W) : null),
  /** One national team: rating, squad (player ids), record, titles, upcoming/past matches. */
  nationalTeam(code) {
    const t = W && W.intl && W.intl.teams[code]; if (!t) return null;
    const ms = Object.values(W.intl.matches).filter(m => m.home === code || m.away === code).sort((a, b) => (a.date < b.date ? -1 : 1));
    return { ...t, name: W.countries[code]?.name, flag: W.countries[code]?.flag, players: t.squad.map(id => P(id)).filter(Boolean).map(p => ({ id: p.id, name: p.name, pos: p.pos[0], ca: p.ca, clubId: p.clubId, caps: p.ext?.intl?.caps || 0, goals: p.ext?.intl?.goals || 0 })), matches: ms };
  },
  /** Ability/potential stars (0.5–5) as the viewer club sees them, with the user's scouting fog:
   *  {ability, abilityRange:[lo,hi]|null, potential, potentialRange:[lo,hi]|null, kn, src:'known'|'report'|'fog'}. */
  stars: (pid, viewerClubId = myId()) => (W && W.players[pid] ? starsM.starsFor(W, +pid, viewerClubId) : null),
  /** Stars for a list: {id: stars}. */
  starsMany: (ids, viewerClubId = myId()) => (W ? starsM.starsMany(W, (ids || []).map(Number).filter(id => W.players[id]), viewerClubId) : {}),
  /** Tactical familiarity of the user's club (T4 career/familiarity.js view): {overall, word, level, areas[{id,v,…}], roles, players[{pid,v,roleName,…}], trend[{date,v}], history, staff, words}. */
  familiarity: (clubId = myId()) => (W && clubId != null ? famM.view(W, clubId) : null),
  /** What a tactic change would do before applying it: {before, after, word, areas[{id,name,before,after,d}]}. */
  familiarityPreview: patch => (W && myId() != null ? famM.preview(W, myId(), patch || {}) : null),
  /** One player's familiarity (0–100, rounded) with a role id at a slot code (e.g. 'DCL'); null when the player is unknown. */
  roleFam: (pid, roleId, slot) => { const p = W && W.players[pid]; return p && roleId ? Math.round(famM.roleFamOf(p, roleId, famM.slotPos(slot))) : null; },
  /** A player's role familiarity list (T4 familiarity.roleFamView); null when unknown. */
  roleFamView: pid => (W && W.players[pid] ? famM.roleFamView(W, +pid) : null),
  /** Role familiarity of the user's current XI (T4 familiarity.roleFamXI). */
  roleFamXI: () => (W && myId() != null ? famM.roleFamXI(W, myId()) : null),
  /** Deep copy of saved tactic slot i (0..2) of the user's club, for loading into a running match; null when empty. */
  savedTacticBody: i => { if (!W || myId() == null) return null; const x = tacSlots(myId())[+i]; return x && x.tactics ? JSON.parse(JSON.stringify(x.tactics)) : null; },
  /** Training progress of the user's squad over '4w' | '8w' | 'season' (T4 career/progress.js). */
  trainingProgress: (range = '4w') => (W ? progM.trainingProgress(W, range) : null),
  /** One player's progress history (T4 career/progress.js). */
  playerProgress: pid => (W && W.players[pid] ? progM.playerProgress(W, +pid) : null),
  /**
   * The opponent's likely setup for a fixture (default: the user's next match): the AI manager's tactic for that
   * fixture (same seed as the engine gets) and the probable XI from available players.
   * {fixtureId, clubId, style, formation, mentality, slots:[{slot, g, pid, name, pos, role, duty}], bench:[pid], tactics}
   */
  oppTactics(clubId = null, fid = null) {
    if (!W || myId() == null) return null;
    let f = fid != null ? W.fixtures[fid] : null;
    if (!f) f = clubId != null ? S.fixturesOf(W, myId(), { from: W.date, played: false }).find(x => x.home === +clubId || x.away === +clubId) : S.nextFixture(W, myId());
    if (!f) return null;
    const opp = clubId != null ? +clubId : f.home === myId() ? f.away : f.home;
    const r = predictOpponent(W, f, opp); if (!r) return null;
    const shape = FORMATIONS[r.formation] || [];
    r.slots = r.slots.map((x, i) => { const p = P(x.pid); return { ...x, g: shape[i] ? shape[i].g : null, name: p ? p.name : null, pos: p ? p.pos[0] : null }; });
    return r;
  },
  /** Same as oppTactics (T5's name). */
  oppXI(clubId = null, fid = null) { return sel.oppTactics(clubId, fid); },
  /** Saved tactic slots of the user's club (3), stored in the career: [{slot, name, savedAt, formation, mentality, fam:{overall, word}} | null]. */
  savedTactics(clubId = myId()) {
    if (!W || clubId == null) return [];
    const list = tacSlots(clubId);
    return list.map((x, i) => {
      if (!x) return null;
      const e = safe(() => famM.evaluate(W, clubId, x.tactics));
      return { slot: i, name: x.name, savedAt: x.savedAt, formation: x.tactics.formation, mentality: x.tactics.mentality, fam: e ? { overall: Math.round(e.overall), word: famM.famWord(e.overall) } : null };
    });
  },
  tacticSlots() { return sel.savedTactics(); },
  /** Who runs training, match prep, individual training, set pieces and opposition (T4 delegation view). */
  delegation: () => (W && myId() != null ? delegM.view(W) : null),
  /** Transfer deadline day state (T4: W.career.deadline) or null. */
  deadline: () => (W && W.career && W.career.deadline) || null,
  dateLabel: (d = W.date, o) => formatDate(d, o)
};
/** Event minute for the UI: min is a number (base minute), added the stoppage minutes (0 if none), label '45+2'. */
const minOut = e => { const x = mins(e.m); const ad = e.ad ?? x.ad ?? 0; return { min: x.m, added: ad, label: ad ? `${x.m}+${ad}` : String(x.m) }; };
const safe = fn => { try { return fn(); } catch { return null; } };
const OFFER_STATUS = { pending: 'open', countered: 'countered', agreed: 'accepted', terms: 'accepted', medical: 'accepted', waiting: 'accepted', completed: 'done', rejected: 'rejected', withdrawn: 'expired', collapsed: 'rejected', expired: 'expired', outbid: 'rejected' };
const offerStatus = o => OFFER_STATUS[o.status] || o.status;
/** UI bid terms ({fee, parts, upfront, sellOn %, addons, swap}) → career offer fields. */
function offerTerms(pid, terms = {}) {
  // instalments: terms.parts = number of yearly payments after the upfront share (terms.upfront 0..1); legacy terms.inst = months
  const inst = terms.parts ? { n: terms.parts * 12, upfront: terms.upfront ?? 0.5 } : terms.inst ? { n: terms.inst, upfront: terms.upfront ?? 0.4 } : null;
  const addons = Array.isArray(terms.addons) ? terms.addons.filter((a) => a && a.amount > 0).map((a) => ({ k: a.k, n: a.n || 1, amount: Math.round(a.amount) })) : terms.addons ? [{ k: 'apps', n: 25, amount: terms.addons }] : [];
  return { pid, to: myId(), kind: terms.loan ? 'loan' : undefined, fee: Math.round(terms.fee || 0), instalments: inst,
    addons, sellOn: terms.sellOn ? { pct: terms.sellOn / 100, profitOnly: false } : null, swap: terms.swap && terms.swap.pid != null ? { pid: terms.swap.pid, value: Math.round(terms.swap.value || 0) } : null,
    loan: terms.loan ? { until: `${W.season + 1}-06-30`, wageShare: 1, fee: terms.fee || 0 } : undefined };
}
/** Career counter (offer fields) → UI bid terms. */
function uiTerms(c) {
  if (!c) return null;
  const inst = c.instalments && c.instalments.n ? c.instalments : null;
  const sw = c.swap && W.players[c.swap.pid] ? { pid: c.swap.pid, value: c.swap.value || 0, name: W.players[c.swap.pid].name } : null;
  return { fee: c.fee ?? null, parts: inst ? Math.max(1, Math.round(inst.n / 12)) : 0, upfront: inst ? inst.upfront ?? 0.4 : 1, sellOn: c.sellOn && c.sellOn.pct ? Math.round(c.sellOn.pct * 100) : 0,
    addons: (c.addons || []).map((a) => ({ k: a.k, n: a.n, amount: a.amount })), swap: sw, loan: c.loan || null };
}
/** Live talk view for the offer screen. */
function liveOut(o, extra = {}) {
  const v = live.liveView(W, o); if (!v) return { ok: false, ...extra };
  const L = o.live || {};
  return { ok: true, ...v, counterTerms: uiTerms(o.counter), terms: uiTerms(o), termsText: v.terms, patience: L.patience ?? null, ...extra };
}

// ------------------------------------------------------------------------------------------ actions
const tac = () => tacticsView();
/** The user's assistant manager's quality (1..20, 10 when there is none on record). */
const asstQ = () => (W && W.me.clubId != null ? (safe(() => staffFx.effects(W, myId()).q.assistant) ?? 10) : 10);
const TAC_SLOTS = 3;
/** Saved tactic slots for a club: W.ui.tacticSlots[clubId] = [slot|null ×3] (travels with the save). */
function tacSlots(clubId) {
  const all = (W.ui.tacticSlots ||= {});
  const L = (all[clubId] ||= []);
  while (L.length < TAC_SLOTS) L.push(null);
  return L;
}
export const act = {
  /** Start a new career. o: {mode, seed?, clubId|clubAbbr|clubName, manager:{name, born, nat, look, lic, past, style}} → slot id */
  async newCareer(o = {}) {
    const st = await getStore();
    const slot = await st.newSlotId();
    const game = await startCareer({ ...o, store: st, slot, onProgress: (f, label) => emit('progress', { kind: 'world', f, label }) });
    bind(game);
    // wizard flow (no club yet): nothing is stored until takeJob() signs a club, so an abandoned wizard leaves no slot
    if (game.W.me.clubId != null) await game.save();
    emit('world');
    return slot;
  },
  /** New-career wizard: the world is already built (club-less manager); sign the chosen club in the same world. */
  async takeJob(clubId, m = {}) {
    const person = W.people[W.me.personId]; if (!person || !C(clubId)) return false;
    applyManager(person, m);
    gameTakeJob(W, G.ctx, person, +clubId);
    const club = W.clubs[+clubId];
    applyStartTactics(club, m);
    if (club.board && (m.lic || m.past)) { const fx = managerStartFx(m.lic ?? person.licence, m.past ?? person.bg?.playedAt); club.board.confidence = clamp((club.board.confidence ?? 60) + fx.board, 0, 100); }
    W.ui.onboarding = newOnboarding();
    G.dirty = true;
    await G.save();
    await refreshCareers();
    emit('world');
    return true;
  },
  /**
   * Wizard "Boşta başla": start the career without a club (T4 jobs.startUnemployed: start reputation from licence and
   * playing past, the "İş arıyorsunuz" mail, 2–3 vacancies within reach). Saves, since newCareer keeps club-less worlds unsaved.
   * @param {{name?,nat?,born?,look?,style?,lic?,past?}} m wizard values → {ok, rep, opened} | {ok:false, msg}
   */
  async startUnemployed(m = {}) {
    if (!W || !G) return { ok: false, msg: 'Oyun yok' };
    if (W.me.clubId != null) return { ok: false, msg: 'Zaten bir kulübünüz var.' };
    const person = W.people[W.me.personId]; if (!person) return { ok: false, msg: 'Teknik direktör bulunamadı.' };
    applyManager(person, m);
    const r = jobs.startUnemployed(W, ctx(), { lic: person.licence, past: m.past ?? person.bg?.playedAt ?? undefined });
    if (!r || r.ok === false) return r || { ok: false, msg: 'Başlatılamadı.' };
    W.ui.onboarding = { active: false, squad: false, tactics: false, training: false, done: false };
    G.dirty = true;
    await G.save();
    await refreshCareers();
    emit('world');
    return r;
  },
  async load(id) { const game = await loadCareer(id, { store: await getStore(), onProgress: (f, label) => emit('progress', { kind: 'load', f, label }) }); if (!game) return false; bind(game); emit('world'); return true; },
  async del(id) { await (await getStore()).remove(id); await refreshCareers(); },
  /** Name a save on the load list; '' restores the club name. @returns {Promise<boolean>} */
  async renameCareer(id, label) { const st = await getStore(); const m = st.rename ? await st.rename(id, label) : null; await refreshCareers(); return !!m; },
  /** Career backup as a gzip file (.mj2): saves the open career first. @returns {Promise<{bytes:Uint8Array, name:string}|null>} */
  async exportCareer(id) {
    const st = await getStore(); const slot = id || (G && G.slot) || (W && W.me && W.me.slot); if (!slot) return null;
    if (G && (!id || id === G.slot)) await G.save();
    const bytes = await st.exportBytes(slot); if (!bytes) return null;
    const meta = (careerList || []).find((c) => c.slot === slot || c.id === slot) || {};
    const nm = String(meta.club || meta.clubName || meta.manager || 'kariyer').toLocaleLowerCase('tr').replace(/[^a-z0-9çğıöşü]+/g, '-').replace(/^-|-$/g, '');
    try { globalThis.localStorage?.setItem('menajer2_lastFileBackup', String(Date.now())); } catch { /* private mode */ }
    return { bytes, name: `menajer-${nm || 'kariyer'}-${new Date().toISOString().slice(0, 10)}.mj2` };
  },
  /** Import a backup file (gzip .mj2 or plain JSON) into a new slot. @returns {Promise<string>} slot id */
  async importCareer(buf) {
    const st = await getStore(); const slot = await st.newSlotId(); const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const isGz = u8[0] === 0x1f && u8[1] === 0x8b;
    await st.importJSON(isGz ? u8 : new TextDecoder().decode(u8), slot);
    await refreshCareers(); return slot;
  },
  /** Save now: {ok, msg}. ok is false when the browser gives no lasting storage or the write failed. */
  async save() {
    if (!G) return { ok: false, msg: 'Açık kariyer yok.' };
    try {
      await G.save();
      const st = await getStore();
      if (st.kind === 'memory') return { ok: false, msg: 'Tarayıcı kalıcı kayda izin vermiyor (gizli pencere olabilir). Ayarlar > Kariyer yedeği ile dosyaya kaydet.' };
      const back = await (G.store || st).be.get('slots', G.slot); if (!back) return { ok: false, msg: 'Kayıt doğrulanamadı, tekrar dene.' };
      return { ok: true, msg: 'Kariyer kaydedildi' };
    } catch (e) { console.warn('Kayıt başarısız', e); return { ok: false, msg: `Kayıt başarısız: ${e?.name === 'QuotaExceededError' ? 'diskte yer yok' : (e?.message || 'bilinmeyen hata')}` }; }
  },
  /** Open the save store again (after IndexedDB failed) and re-read the list. @returns {Promise<string>} 'ok' | 'degraded' */
  async retryStore() { await refreshCareers(true); return storeStatus.state; },
  /** Put a save found by the recovery scan back on the list. @returns {Promise<boolean>} */
  async restoreRecovered(key) {
    const st = await getStore(); const c = (storeStatus.recoverable || []).find((x) => x.key === key); if (!c) return false;
    await st.restore(c); await refreshCareers(); return true;
  },
  /** 'idb' when saves last; 'memory' when the browser refused storage (private window, blocked). */
  async storageKind() { return (await getStore()).kind; },
  /** Save quietly if anything changed (app hidden / closing). */
  saveIfDirty() { if (G && G.dirty) G.save().catch((e) => console.warn('Kayıt başarısız', e)); },
  async close() { if (G) await G.save(); G = null; W = null; emit('world'); },
  setSettings(patch) { const s = { ...settings(), ...patch }; try { globalThis.localStorage?.setItem('menajer2_settings', JSON.stringify(s)); } catch { /* private mode */ } emit('settings', s); return s; },

  /** Devam: advance until something needs the user. */
  async cont({ ignoreOnboarding = false, maxDays = 60, wake = false, save = true } = {}) {
    // runs in short slices so the page keeps painting; listeners get ('progress', {kind:'days', date, days, maxDays, label})
    // wake: also open the day it stops on (morning mail), used by the day-by-day Devam (src/ui/advance-run.js)
    const r = await G.continueAsync({ ignoreOnboarding, maxDays, wake,
      onProgress: p => emit('progress', { kind: 'days', ...p, label: `${formatDate(p.date)}` }) });
    emit('world');
    if (save) autosaveIfDue();   // save:false while a day-by-day run goes on (a save mid-run would hold the next day); flushAutosave() after it
    if (r.fixture) r.fixture = fx(r.fixture);
    if (r.stop === 'offer' && !r.offer && r.mail?.refs?.offerId) r.offer = W.transfers.offers[r.mail.refs.offerId];
    if (r.stop === 'seasonEnd') return { ...r, stop: 'day' };
    return r;
  },
  /** Run the autosave that came due during a day-by-day Devam (cont({save:false})). */
  flushAutosave() { autosaveIfDue(); },
  skipOnboarding() { if (myId() != null && !xiComplete(tac())) repairTactics(W, myId(), true); W.ui.onboarding = { ...W.ui.onboarding, squad: true, tactics: true, training: true, done: true }; touch(); },
  visit(k) { const ob = W && W.ui.onboarding; if (ob && k in ob && !ob[k]) { ob[k] = true; if (ob.squad && ob.tactics && ob.training && myId() != null && xiComplete(C(myId()).tactics)) ob.done = true; touch(); } },
  /** Quick-play the human's match with the T2 engine (or the fast model). */
  playMatch(fid) { const f = G.quickMatch(fid, { engine: settings().quickEngine === true }); if (W.ui.onboarding) W.ui.onboarding.done = true; G.weekSummary(); touch(); return fx(f); },
  /** After the live match screen: engine result (createMatch().result()). */
  /** Live match ended. Emits 'match' (not 'world'): the live screen is still mounted and must not be re-rendered; the next navigation shows the new data. */
  finishMatch(fid, result) { const f = G.finishMatch(+fid, result); if (W.ui.onboarding) W.ui.onboarding.done = true; G.weekSummary(); G.dirty = true; emit('match', { id: f && f.id }); return fx(f); },
  markRead(id) { const m = W.inbox.find(x => x.id === id); if (m && !m.read) { m.read = true; touch(); } },
  markAllRead() { for (const m of W.inbox) m.read = true; touch(); },
  respondOffer(id, choice, counterFee) {
    const o = W.transfers.offers[id]; if (!o) return { ok: false };
    let r;
    if (o.sellerUser) r = transfers.respondAsSeller(W, ctx(), id, choice, choice === 'counter' ? { fee: counterFee } : null);
    else if (choice === 'accept' && o.status === 'countered') r = transfers.acceptCounter(W, ctx(), id);
    else if (choice === 'reject') r = transfers.withdraw(W, id);
    else r = { ok: false, msg: 'Geçersiz yanıt.' };
    touch(); return r;
  },
  // tactics
  setFormation(f) {
    const t = tac(); const c = C(myId());
    c.tactics = autoTactics(W, myId(), f, { ...t, formation: f, slots: undefined });
    // the user is still building the XI: keep only their own picks, leave the rest empty
    if (!xiComplete(t)) { c.tactics.slots.forEach(s => { s.pid = null; }); c.tactics.bench = (t.bench || []).slice(); }
    keepPlayers(t, c.tactics); touch();
  },
  /** Drag a player to an empty spot: the shape becomes the user's own ("3-4-3 özel"); the moved player gets the spot's default roles. */
  moveSlot(from, to) {
    const t = tac(); const shape = FORMATIONS[t.formation]; if (!shape) return { ok: false, msg: 'Diziliş bulunamadı.' };
    if (from === 'GK' || to === 'GK') return { ok: false, msg: 'Kaleci yerinde kalır.' };
    if (shape.some(d => d.slot === to)) return { ok: false, msg: 'Bu mevki dolu.' };
    const S = buildShape(shape.map(d => (d.slot === from ? to : d.slot))); if (!S) return { ok: false, msg: 'Bu yere oyuncu konamaz.' };
    let name = S.name; const same = (a, b) => a && a.length === b.length && a.every((d, i) => d.slot === b[i].slot);
    // a stock formation with exactly these spots: use it (keeps familiarity and the AI's knowledge)
    const stock = Object.keys(FORMATIONS).find(k => !/ özel$/.test(k) && same(FORMATIONS[k], S.defs));
    if (stock) name = stock; else registerShape(name, S.defs);
    const byCode = new Map(t.slots.map(x => [x.slot === from ? to : x.slot, x]));
    const defs = FORMATIONS[name];
    const slots = defs.map(d => { const o = byCode.get(d.slot) || {}; return o.slot === from ? { pid: o.pid, pi: {} } : { ...o }; });
    const n = normTactics({ ...t, formation: name, shape: stock ? undefined : { name, defs: S.defs }, ipFormation: null, ipMap: undefined, slots });
    if (stock) delete n.shape;
    if (stock) delete t.shape;
    Object.assign(t, n); tacticsView();
    safe(() => famM.sync(W, myId())); touch();
    return { ok: true, formation: name, msg: `Yeni diziliş: ${name}` };
  },
  setSlot(slot, pid) {
    const t = tac(); const target = t.slots.find(s => s.slot === slot); if (!target) return;
    const prev = t.slots.find(s => s.pid === pid);
    if (prev && prev !== target) prev.pid = target.pid; else if (target.pid != null && !t.bench.includes(target.pid)) t.bench.unshift(target.pid);
    target.pid = pid; t.bench = t.bench.filter(x => x !== pid && !t.slots.some(s => s.pid === x));
    touch();
  },
  clearSlot(slot) { const t = tac(); const s = t.slots.find(x => x.slot === slot); if (s && s.pid != null) { t.bench.unshift(s.pid); s.pid = null; } touch(); },
  setRole(slot, role, duty) { const s = tac().slots.find(x => x.slot === slot); if (s) { s.role = role; if (duty) s.duty = duty; } touch(); },
  setDuty(slot, duty) { const s = tac().slots.find(x => x.slot === slot); if (s) s.duty = duty; touch(); },
  setMentality(m) { tac().mentality = m; touch(); },
  setTI(k, v) { tac()[k] = v; touch(); },
  /** Save the active tactic into slot 0..2 (kept in the career save, per club). */
  saveTactic(slot, name) {
    const i = +slot; if (!(i >= 0 && i < TAC_SLOTS) || myId() == null) return { ok: false, msg: 'Geçersiz taktik yuvası.' };
    const t = JSON.parse(JSON.stringify(tac()));
    tacSlots(myId())[i] = { name: String(name || `Taktik ${i + 1}`).slice(0, 40), savedAt: W.date, tactics: t };
    touch(); return { ok: true, msg: `Taktik kaydedildi: ${tacSlots(myId())[i].name}` };
  },
  /** Make a saved tactic active. Departed or unavailable players are replaced; familiarity follows T4's per-setting memory. */
  loadTactic(slot) {
    const x = myId() != null ? tacSlots(myId())[+slot] : null; if (!x) return { ok: false, msg: 'Bu yuvada kayıtlı taktik yok.' };
    const c = C(myId());
    c.tactics = normTactics(JSON.parse(JSON.stringify(x.tactics)));
    for (const k of ['takers', 'routines', 'opp']) if (x.tactics[k]) c.tactics[k] = JSON.parse(JSON.stringify(x.tactics[k]));
    repairTactics(W, myId()); tacticsView();
    touch(); return { ok: true, msg: `Taktik yüklendi: ${x.name}` };
  },
  deleteTactic(slot) { const L = myId() != null ? tacSlots(myId()) : null; if (!L || !L[+slot]) return { ok: false }; L[+slot] = null; touch(); return { ok: true }; },
  saveTacticSlot(i, name) { return act.saveTactic(i, name); },
  loadTacticSlot(i) { return act.loadTactic(i); },
  /**
   * Change tactic settings. Keeps every key T5 sends (takers.cornerR/fkShort/captain, routines.back, setDef, opp, …),
   * merging takers/routines/opp into the stored ones, and passes T2's v2 fields through (ipFormation, per-slot
   * ip/oop/ipSlot/pi, merged by slot index). A formation change keeps the same players where the new shape has room.
   */
  setTactics(patch = {}) {
    patch = { ...(patch || {}) };
    if (patch.formation && patch.formation !== tac().formation && FORMATIONS[patch.formation]) act.setFormation(patch.formation);
    delete patch.formation;
    const t = tac();
    for (const k of ['takers', 'routines', 'opp']) if (patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k])) patch[k] = { ...(t[k] || {}), ...patch[k] };
    let slots = t.slots;
    if (Array.isArray(patch.slots)) slots = t.slots.map((x, i) => (patch.slots[i] ? { ...x, ...patch.slots[i] } : x));
    else if (patch.slots && typeof patch.slots === 'object') slots = t.slots.map((x, i) => (patch.slots[i] || patch.slots[x.slot] ? { ...x, ...(patch.slots[i] || patch.slots[x.slot]) } : x));
    delete patch.slots;
    const n = normTactics({ ...t, ...patch, slots });
    const shape = FORMATIONS[n.formation] || [];
    n.slots.forEach((x, i) => { if (shape[i]) x.g = shape[i].g; });
    Object.assign(t, patch, n);
    // normTactics rebuilds takers/routines from the patch object as given: keep extra keys T2 does not know yet
    for (const k of ['takers', 'routines']) if (patch[k]) t[k] = { ...patch[k], ...(n[k] || {}) };
    safe(() => famM.sync(W, myId())); // familiarity drop shows at once
    safe(() => delegM.tacticsEdited(W, patch)); // set-piece / opposition edits take that area back from staff at once
    touch();
    return t;
  },
  /**
   * The human manager's playing philosophy follows the tactic he builds (Taktik kur): a wizard style id (sahip, pres, …)
   * or a philosophy key; optional formation. Old saves with a string or no style load as before (styleOf reads both).
   */
  setManagerStyle(style, o = {}) {
    const person = W && W.people[W.me.personId]; if (!person) return false;
    const WIZ = { sahip: 'possession', hizli: 'counter', organize: 'counter', pres: 'gegenpress', kanat: 'wing', direkt: 'direct', otobus: 'defensive', denge: 'balanced' };
    const ph = WIZ[style] || (['possession', 'gegenpress', 'counter', 'direct', 'wing', 'balanced', 'defensive'].includes(style) ? style : null); if (!ph) return false;
    person.style = { ...(person.style && typeof person.style === 'object' ? person.style : {}), philosophy: ph };
    if (o.formation && FORMATIONS[o.formation]) person.style.formation = o.formation;
    touch(); return true;
  },
  /** Delegation of training, match prep, individual training, set pieces and opposition to staff (T4 career/delegation.js). */
  /** Ask the board for a stadium expansion ({kind:'stadium', step}) or a facility upgrade ({kind:'facility', key}). → {ok, msg} */
  requestProject(kind, keyOrStep) { if (myId() == null) return { ok: false, msg: 'Kulübün yok' }; const r = projectsM.request(W, ctxFor(G), myId(), kind, keyOrStep); touch(); return r; },
  setTicketPolicy(v) { if (myId() == null || !['low', 'normal', 'high', 'premium'].includes(v)) return { ok: false }; const r = projectsM.setTicketPolicy(W, myId(), v); touch(); return r; },
  setDelegation(area, who) { const r = delegM.setDelegation(W, ctxFor(G), area, who); touch(); return r; },
  setPI(slot, k, v) { const s = tac().slots.find(x => x.slot === slot); if (!s) return; s.pi = { ...(s.pi || {}), [k]: v }; if (!v) delete s.pi[k]; touch(); },
  setTaker(k, pid) { tac().takers = { ...(tac().takers || {}), [k]: pid }; safe(() => delegM.tacticsEdited(W, { takers: { [k]: pid } })); touch(); },
  setRoutine(k, v) { tac().routines = { ...(tac().routines || {}), [k]: v }; safe(() => delegM.tacticsEdited(W, { routines: { [k]: v } })); touch(); },
  /** The assistant fills only the empty places of the XI (and the bench if it is empty). */
  fillXI() { if (myId() == null) return; repairTactics(W, myId(), true); const t = tac(); if (!t.bench || !t.bench.length) { const nt = autoTactics(W, myId(), t.formation, { ...t }); t.bench = nt.bench.filter(id => !t.slots.some(s => s.pid === id)); } touch(); },
  applyBestXI() {
    const t = tac();
    // no one picked yet: the full best XI; otherwise only the assistant's suggested changes (the rest of the XI stays)
    if (!t.slots.some(s => s.pid != null)) { const nt = autoTactics(W, myId(), t.formation, { ...t, slots: t.slots.map(s => ({ ...s, pid: undefined })) }); t.slots.forEach((s, i) => { s.pid = nt.slots[i].pid; }); t.bench = nt.bench; touch(); return; }
    const ch = xiAdvice(W, myId(), t, { q: asstQ() }); if (!ch.length) return;
    const ins = new Set(ch.map(c => c.pid)), outs = [];
    for (const c of ch) { const s = t.slots.find(x => x.slot === c.slot); if (!s) continue; if (s.pid != null) outs.push(s.pid); s.pid = c.pid; }
    const okOut = outs.filter(id => W.players[id] && W.players[id].clubId === myId() && !S.unavailable(W, W.players[id]));
    t.bench = [...(t.bench || []).filter(id => !ins.has(id)), ...okOut.filter(id => !(t.bench || []).includes(id))].slice(0, 9);
    if (!t.bench.length && xiComplete(t)) t.bench = benchFor(W, myId(), t); // the assistant finished the XI: it names the substitutes too
    touch();
  },
  /** Put a squad player on the bench (max 9). @returns {boolean} false when the bench is full */
  toBench(pid) { const t = tac(); const p = P(pid); if (!p || p.clubId !== myId()) return false; if (t.slots.some(s => s.pid === pid) || t.bench.includes(pid)) return true; if (t.bench.length >= 9) return false; t.bench.push(pid); touch(); return true; },
  /** Take a player off the bench (back to out of the squad). */
  fromBench(pid) { const t = tac(); t.bench = t.bench.filter(x => x !== pid); touch(); },
  /** Assistant fills the empty bench places with the best available players. */
  fillBench() { if (myId() == null) return; const t = tac(); const nt = autoTactics(W, myId(), t.formation, { ...t }); for (const id of nt.bench) { if (t.bench.length >= 9) break; if (!t.slots.some(s => s.pid === id) && !t.bench.includes(id)) t.bench.push(id); } touch(); },
  /** Pair a player of 21 or under with a senior mentor (24+); his professionalism and determination drift toward the mentor's. */
  setMentor(youngId, seniorId) { const r = youthM.setMentor(W, myId(), youngId, seniorId); if (r.ok) touch(); return r; },
  clearMentor(youngId) { const c = C(myId()); if (c.mentors) delete c.mentors[youngId]; touch(); },
  promote(pid) {
    const c = C(myId()), p = P(pid); if (!p || p.clubId !== c.id) return;
    c.youthSquad = c.youthSquad.filter(x => x !== pid); if (!c.squad.includes(pid)) c.squad.push(pid);
    p.youth = false; if (p.con) p.con.role = 'backup';
    p.squadNo = Math.max(0, ...c.squad.map(x => P(x).squadNo || 0)) + 1;
    tac().bench.push(pid); touch();
  },
  // training
  setSession(day, i, sid) { const c = C(myId()); training.ensure(c); const eff = c.training.auto || c.training.plan ? sel.training().eff : null; const sch = c.training.schedule.map((d, k) => (eff && eff[k] && eff[k][0] !== 'match' ? eff[k] : d).slice()); sch[day][i] = sid; training.setSchedule(c, sch); c.training.auto = false; delegM.takeBack(W, 'training'); touch(); },
  setIntensity(v) { const c = C(myId()); training.ensure(c); c.training.intensity = v; delegM.takeBack(W, 'training'); touch(); },
  /** Match-aware adjustment of the weekly template (training.sessionsToday auto rules) on/off. */
  setTrainingAuto(on) { const c = C(myId()); training.ensure(c); c.training.auto = !!on; delegM.takeBack(W, 'training'); touch(); },
  setIndividual(pid, o) { const c = C(myId()); training.setIndividual(c, pid, o); delegM.takeBack(W, 'individual'); touch(); },
  // scouting & search
  toggleShortlist(pid) { const s = W.ui.shortlist; const i = s.indexOf(pid); if (i >= 0) s.splice(i, 1); else s.push(pid); touch(); return i < 0; },
  saveSearch(name, f) { const id = 's' + Date.now().toString(36); W.ui.searches.push({ id, name, f }); touch(); return id; },
  deleteSearch(id) { W.ui.searches = W.ui.searches.filter(x => x.id !== id && x.name !== id); touch(); },
  /** Scout a player ({pid}) or a region/target ({region|target, kind?, slot|pos, ageMax|age, maxValue, days}); scoutId optional (null = best free scout). */
  scout(o = {}) {
    const sid = o.scoutId ?? null;
    const r = o.pid != null ? scouting.assign(W, sid, 'player', o.pid)
      : scouting.assign(W, sid, o.kind || 'region', o.target ?? o.region ?? null, { slot: o.slot ?? o.pos, ageMax: o.ageMax ?? o.age, ageMin: o.ageMin, maxValue: o.maxValue }, o.days || 21);
    touch(); return r;
  },
  /** Hire a free staff member for the user's club: {ok,msg,wage,years,until,gain} | {ok:false,code,msg}. */
  hireStaff(pid, terms = {}) { const r = staffFx.hireForUser(W, ctx(), pid, terms); touch(); return r; },
  /** Release one of the user's staff: {ok,msg,paid}. */
  releaseStaff(pid) { const r = staffFx.releaseForUser(W, ctx(), pid); touch(); return r; },
  // transfers
  bid(pid, terms = {}) {
    const o = offerTerms(pid, terms);
    const r = transfers.makeOffer(W, ctx(), o); touch();
    return r.offer ? { ...r.offer, kind: 'out', status: offerStatus(r.offer), ok: r.ok, msg: r.msg } : r;
  },
  // live talks (offer screen): the selling club answers at once
  /** Bid or re-bid; the club answers in the same call: {ok, status, action, text, reason, counterTerms, round, maxRounds, patience, mailId}. */
  liveBid(pid, terms = {}) { const r = live.liveBid(W, ctx(), offerTerms(pid, terms)); touch(); return r.offer ? liveOut(r.offer, { msg: r.msg }) : { ok: false, msg: r.msg, ...(r.view ? { view: r.view } : {}) }; },
  /** Current live state of an offer (resume from the offers list or a mail). */
  liveState(offerId) { const o = W.transfers.offers[offerId]; return o ? liveOut(o) : null; },
  /** Open talk with this player (our side), if any. */
  liveFor(pid) { const o = Object.values(W.transfers.offers).find(x => x.pid === pid && x.to === myId() && ['pending', 'countered', 'outbid', 'agreed', 'terms', 'medical'].includes(x.status)); return o ? liveOut(o) : null; },
  liveAccept(offerId) { const r = live.liveAccept(W, ctx(), offerId); touch(); const o = W.transfers.offers[offerId]; return o ? liveOut(o, { ok: r.ok, msg: r.msg }) : r; },
  liveWalk(offerId) { const r = live.liveWalk(W, ctx(), offerId); touch(); return r; },
  /** The offer screen was closed mid-talk: the counter stays on the table for 3 days. */
  liveLeave(offerId) { const r = live.liveLeave(W, ctx(), offerId); if (r.ok) touch(); return r; },
  // the blocking contract step
  /** State of an agreed deal for the contract desk: {status, stage, talk?, medical?}. */
  dealState(offerId) {
    const o = W.transfers.offers[offerId]; if (!o) return null;
    const t = o.talkId ? W.career.talks?.[o.talkId] : null;
    return { offerId, pid: o.pid, stage: o.status, open: transfers.TALK_OPEN.includes(o.status), talk: t ? { id: t.id, status: t.status } : null, medical: o.medical || null, completeOn: o.completeOn || null, reason: o.reason || '', terms: transfers.describeOffer(W, o) };
  },
  dealCancel(offerId) { const r = live.cancelDeal(W, ctx(), offerId); touch(); return r; },
  dealFinish(offerId) { const r = live.finishDeal(W, ctx(), offerId); touch(); return r; },
  dealMedical(offerId, choice) { const r = live.medicalChoice(W, ctx(), offerId, choice); touch(); return r; },
  // selling: counter an AI club's bid in-screen
  incoming(offerId) { const o = W.transfers.offers[offerId]; return o ? live.incomingView(W, o) : null; },
  incomingCounter(offerId, fee) { const r = live.liveSellerCounter(W, ctx(), offerId, fee); touch(); return r; },
  /**
   * How the selling club would answer these terms right now, with the live-talk rules (its current demand, floor,
   * patience, round): {chance, outcome, ask, floor, patience, round, maxRounds, near?, ending?} (career/live-nego.js).
   */
  bidOutlook(pid, terms = {}) { if (terms.loan) return null; const t = offerTerms(pid, terms); return live.bidOutlook(W, t); },
  /** Chance with the whole structure (upfront/instalments/add-ons/sell-on valued as the seller sees them). */
  bidChanceFull(pid, terms = {}) {
    const lo = terms.loan ? null : live.bidOutlook(W, offerTerms(pid, terms)); if (lo) return lo.chance;
    const p = P(pid); const a = transfers.askingPrice(W, p, myId()); if (a.notForSale && !(p.con?.release && terms.fee >= p.con.release)) return 0;
    if (p.con?.release && terms.fee >= p.con.release) return 1;
    const inst = terms.parts ? { n: terms.parts * 12, upfront: terms.upfront ?? 0.5 } : null;
    const w = transfers.offerWorth(W, { fee: terms.fee || 0, instalments: inst, addons: (terms.addons || []).filter((x) => x.amount > 0), sellOn: terms.sellOn ? { pct: terms.sellOn / 100 } : null }, p);
    return clamp((w / Math.max(1, a.price) - 0.7) / 0.35, 0, 1);
  },
  bidChance(pid, fee) { const a = transfers.askingPrice(W, P(pid), myId()); if (a.notForSale) return 0; return clamp((fee / Math.max(1, a.price) - 0.7) / 0.35, 0, 1); },
  askingPrice: pid => { const a = transfers.askingPrice(W, P(pid), myId()); return Math.max(25000, Math.round((a.price || P(pid).value || 0) / 25000) * 25000); },
  /** Seller's stance: {price, notForSale, reason}. */
  askingInfo: pid => { const p = P(pid); const a = transfers.askingPrice(W, p, myId()); return { ...a, release: p.con?.release || null, relActive: !!p.con?.relActive, interest: p.clubId === myId() ? null : interestOf(W, p, C(myId())) }; },
  wageExpectation(pid) { const p = P(pid); const d = contracts.demand(W, p, C(myId()), p.clubId === myId() ? 'renew' : 'transfer'); return Math.round(d.wage || d); },
  /** Personal terms for an agreed offer: open talks, propose, finish (medical → completion). */
  sign(offerId, terms = {}) {
    const o = W.transfers.offers[offerId]; if (!o) return { ok: false, msg: 'Teklif bulunamadı.' };
    if (o.status === 'agreed') { const r = transfers.startTerms(W, ctx(), offerId); if (!r.ok) { touch(); return r; } }
    const years = terms.until ? Math.max(1, +terms.until.slice(0, 4) - W.season) : 3;
    const pr = contracts.propose(W, ctx(), o.talkId, { wage: Math.round(terms.wage || 0), years, role: terms.role || 'rotation', release: terms.release || null, bonuses: terms.bonuses || {} });
    if (!pr.ok && W.career.talks[o.talkId]?.status !== 'accepted') { touch(); return pr; }
    const r = transfers.finishTerms(W, ctx(), offerId); touch(); return r;
  },
  /** Move money between transfer budget and weekly wage budget (+: into wages). */
  shiftBudget(toWagesWeekly) { const r = board.shiftBudget(W, myId(), Math.round(toWagesWeekly)); touch(); return r; },
  /** Open personal-terms talks with the player's agent (renewal of an own player, or after a transfer fee is agreed). */
  talkOpen(pid, offerId = null) {
    const p = P(pid); if (!p) return { ok: false, msg: 'Oyuncu bulunamadı.' };
    let r;
    if (offerId != null) {
      const o = W.transfers.offers[offerId]; if (!o) return { ok: false, msg: 'Teklif bulunamadı.' };
      const old = o.talkId && W.career.talks?.[o.talkId];
      r = old && (old.status === 'open' || (old.status === 'accepted' && ['terms', 'medical'].includes(o.status))) ? { ok: true, talk: old } : o.status === 'agreed' ? transfers.startTerms(W, ctx(), offerId) : { ok: false, msg: 'Kulüplerin anlaşması gerekiyor.' };
      if (!r.ok && o.status === 'collapsed') live.dealFailed(W, ctx(), offerId, r.msg);
    } else {
      const old = Object.values(W.career.talks || {}).find(t => t.pid === pid && t.kind === 'renew' && t.status === 'open');
      r = old ? { ok: true, talk: old } : contracts.openTalk(W, ctx(), pid, myId(), 'renew');
    }
    touch(); if (!r.ok) return r;
    const t = r.talk;
    return { ok: true, id: t.id, kind: t.kind, offerId, status: t.status, agreed: t.agreed || null, demand: { ...t.demand }, round: t.round, maxRounds: t.maxRounds, text: t.history[t.history.length - 1]?.text || '', cur: p.con ? { wage: p.con.wage, until: p.con.until, role: p.con.role } : null, agent: transfers.agentOf(W, p)?.name || null };
  },
  /** Live acceptance for terms being edited (no state change). */
  talkPreview(talkId, offer) { return contracts.preview(W, talkId, offer); },
  /** Put terms on the table. Accepted → the contract is written (renewal) or the transfer goes to the medical. */
  talkPropose(talkId, offer) {
    const t = W.career.talks?.[talkId]; if (!t) return { ok: false, msg: 'Görüşme bulunamadı.' };
    const r = contracts.propose(W, ctx(), talkId, offer);
    if (r.status === 'accepted') {
      if (t.kind === 'renew') { const p = P(t.pid); contracts.applyContract(W, p, myId(), t.agreed, 'renew'); }
    }
    if (t.kind !== 'renew' && t.offerId != null && (r.status === 'accepted' || r.status === 'walked')) {
      const f = live.afterTalk(W, ctx(), talkId, r) || {};
      touch(); return { ...r, demand: { ...t.demand }, round: t.round, maxRounds: t.maxRounds, deal: f.deal || null, dealOk: f.ok !== false, dealMsg: f.msg || '', needsDecision: !!f.needsDecision, medical: f.medical || null };
    }
    touch(); return { ...r, demand: { ...t.demand }, round: t.round, maxRounds: t.maxRounds };
  },
  renew(pid, terms = {}) {
    const p = P(pid); const t = contracts.openTalk(W, ctx(), pid, myId(), 'renew');
    if (!t.ok) return t;
    const years = terms.until ? Math.max(1, +terms.until.slice(0, 4) - W.season) : 3;
    const r = contracts.propose(W, ctx(), t.talk.id, { wage: Math.round(terms.wage || p.con.wage), years, role: terms.role || p.con.role, release: terms.release || null, bonuses: terms.bonuses || {} });
    touch(); return r;
  },
  setListed(pid, on, o = {}) { const r = transfers.listPlayer(W, pid, on ? { transfer: !o.loan, loan: !!o.loan, fee: o.fee } : {}); touch(); return r; },
  talkPlayer(pid, topic, option) { const r = morale.talk(W, ctx(), pid, topic, option); touch(); return r; },
  // jobs, press, talks
  applyJob(clubId) { const r = jobs.apply(W, ctx(), clubId); touch(); return r; },
  respondJob(offerId, accept) { const r = jobs.respondOffer(W, ctx(), offerId, accept); touch(); return r; },
  /** Accept a job offer (mail / approach). The 'hired' event starts onboarding at the new club; the world is saved. */
  /** Job contract talks: {ok, verdict:'yes'|'counter'|'walk'|'final', msg, counter?}. */
  negotiateJob(offerId, ask) { const r = jobs.negotiateJob(W, offerId, ask); touch(); return r; },
  /** Live read of a request (no change): {verdict, strain}. */
  judgeJob(offerId, ask) { const o = (W.career?.jobOffers || []).find((x) => x.id === offerId); return o ? jobs.judgeJobAsk(W, o, ask) : null; },
  acceptOffer(offerId) { const r = jobs.respondOffer(W, ctx(), offerId, true); touch(); if (r && r.ok) G.save().catch(e => console.warn('Kayıt başarısız', e)); return r; },
  /** Turn a job offer down. */
  rejectOffer(offerId) { const r = jobs.respondOffer(W, ctx(), offerId, false); touch(); return r; },
  /** Withdraw an application to a vacancy. */
  withdrawJob(clubId) { const r = jobs.withdraw(W, +clubId); touch(); return r; },
  pressDone(effects = {}) { const c = C(myId()); if (c.board) c.board.confidence = clamp((c.board.confidence ?? 60) + (effects.board || 0), 0, 100); if (c.fans) c.fans.mood = clamp((c.fans.mood ?? 60) + (effects.fans || 0), 0, 100); for (const id of c.squad) { const p = P(id); p.morale = clamp((p.morale ?? 60) + (effects.team || 0), 0, 100); } touch(); },
  talkDone(res = {}) { const c = C(myId()); const d = Math.round((res.avg || 0) * 4); for (const id of c.squad) { const p = P(id); p.morale = clamp((p.morale ?? 60) + d, 0, 100); } G.dirty = true; emit('talk', { d }); }, // no 'world': the live match screen stays mounted at half-time
  /** Holiday / test helper: advance n days, auto-playing the human's matches. */
  /** Deadline day: advance one hour (T4 aiSquad.deadlineHour). Only on the window's last day. */
  deadlineHour() {
    const d = W.career && W.career.deadline;
    if (!d || d.closed || d.date !== W.date) return { ok: false, msg: 'Bugün transfer döneminin son günü değil.' };
    // the clock is held like Devam while contract talks after an agreed transfer are open
    const bm = transfers.blockingMail(W);
    if (bm) return { ok: false, blocked: true, msg: 'Sözleşme görüşmesi sonuçlanmadan devam edemezsin', mailId: bm.id, offerId: bm.refs?.offerId ?? null };
    const r = aiSquad.deadlineHour(W, ctxFor(G)); touch(); return r ?? { ok: true };
  },
  async simulateDays(n) { const end = addDays(W.date, n); W.ui.onboarding.done = true; while (W.date < end) { const r = await G.continueAsync({ ignoreOnboarding: true, autoMatch: true, maxDays: Math.max(1, Math.round((Date.parse(end) - Date.parse(W.date)) / 864e5)) }); if (r.stop === 'gameOver') break; if (r.mail) r.mail.read = true; } touch(); autosaveIfDue(); }
};

function keepPlayers(oldT, newT) {
  // keep as many of the previous XI as possible in the new shape (same group first)
  const prev = oldT.slots.map(s => s.pid).filter(x => x != null);
  const used = new Set(newT.slots.map(s => s.pid));
  if (prev.every(id => used.has(id))) return;
  const shape = FORMATIONS[newT.formation];
  const missing = prev.filter(id => !used.has(id));
  for (const id of missing) {
    let best = -1, bi = -1;
    newT.slots.forEach((s, i) => { if (prev.includes(s.pid)) return; const v = posFit(P(id).pos, shape[i].g); if (v > best) { best = v; bi = i; } });
    if (bi >= 0 && best >= 0.75) { const out = newT.slots[bi].pid; newT.slots[bi].pid = id; newT.bench = newT.bench.filter(x => x !== id); if (out != null) newT.bench.unshift(out); }
  }
}

/** Testing hook: attach an existing Game (node tests, harness). */
export function attach(game) { bind(game); emit('world'); }

// ------------------------------------------------------------------------------------------ "Kendi takımını kur"
/** Wizard: found the user's own club in place of an existing one (game/own-club.js). */
Object.assign(sel, {
  ownClubVocab: () => ({ CREST: ownClub.CREST, KITS: ownClub.KITS, STADIUM_KINDS: ownClub.STADIUM_KINDS, STADIUM_ROOFS: ownClub.STADIUM_ROOFS,
    PITCHES: ownClub.PITCHES, COLOR_PRESETS: ownClub.COLOR_PRESETS, SITUATIONS: ownClub.SITUATIONS, STRENGTH_LABEL: ownClub.STRENGTH_LABEL, EXPECT_TR: board.EXPECT_TR }),
  ownClubLeagues: () => (W ? ownClub.ownClubLeagues(W) : []),
  ownClubBounds: compId => (W ? ownClub.ownClubBounds(W, +compId) : null),
  ownClubDefault: (compId, replaceId, situation) => (W ? ownClub.defaultSpec(W, +compId, +replaceId, situation) : null),
  ownClubSituation: (compId, key) => { const b = W && ownClub.ownClubBounds(W, +compId); return b ? ownClub.situationValues(b, key) : null; },
  ownClubCheck: spec => (W ? ownClub.normalizeSpec(W, spec) : { spec, errors: ['Dünya kurulmadı.'] }),
});
Object.assign(act, {
  /** Found the club, sign the user as its manager and save. @returns {Promise<{ok:boolean, msg?:string, clubId?:number, notes?:string[]}>} */
  async createOwnClub(spec, m = {}) {
    if (!W || !G) return { ok: false, msg: 'Dünya kurulmadı.' };
    if (W.me.clubId != null) return { ok: false, msg: 'Zaten bir kulübünüz var.' };
    const person = W.people[W.me.personId]; if (!person) return { ok: false, msg: 'Teknik direktör bulunamadı.' };
    const r = ownClub.createOwnClub(W, G.ctx, spec, await loadData());
    if (!r.ok) return r;
    applyManager(person, m);
    gameTakeJob(W, G.ctx, person, r.clubId);
    W.ui.onboarding = newOnboarding();
    G.dirty = true;
    await G.save();
    await refreshCareers();
    emit('world');
    return { ok: true, clubId: r.clubId, notes: r.notes, removed: r.removed };
  },
});

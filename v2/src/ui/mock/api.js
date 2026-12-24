// UI mock implementation of the selectors/actions contract (see requests/t1.md, requests/t4.md).
// Deterministic where the game would be (seeded), cosmetic randomness elsewhere.
import '../../text/script-tr.js';
import { genWorld, rng32, addD, autoTactics, valueOf, ovrOf, fitG, slotGroup } from './world.js';
import { ageOf, fmt, GROUPS, POS, LINE, ATTR } from '../ds/football.js';
import { FORMATIONS, ROLES, roleRating, posFit } from '../../match/roles.js';

const Sc = /** @type {any} */ (globalThis).Script;
const LS = 'menajer2_uimock_';
/** @type {any} */
let W = null;
let curId = null;
const listeners = new Set();
/** Notify subscribers. @param {string} topic @param {any} [data] */
export function emit(topic, data) { for (const f of listeners) f(topic, data); }
/** @param {(topic:string,data:any)=>void} f */
export function on(f) { listeners.add(f); return () => listeners.delete(f); }

// ---------------------------------------------------------------- storage
const idx = () => { try { return JSON.parse(localStorage.getItem(LS + 'index') || '[]'); } catch { return []; } };
const setIdx = (a) => localStorage.setItem(LS + 'index', JSON.stringify(a));
function persist() {
  if (!W || !curId) return;
  try { localStorage.setItem(LS + 'w_' + curId, JSON.stringify(W)); } catch { /* quota: keep in memory */ }
  const me = sel.me();
  const list = idx().filter((x) => x.id !== curId);
  list.unshift({ id: curId, manager: me.person.name, club: me.club ? me.club.name : 'Kulüpsüz', clubId: me.club?.id, colors: me.club?.colors, date: W.date, mode: W.mode, savedAt: Date.now() });
  setIdx(list);
}

// ---------------------------------------------------------------- settings (global)
const DEF_SETTINGS = { skin: 'stad', theme: 'dark', nav: 'rail', density: 'comfortable', text: 'm', motion: 'auto', music: true, musicVol: 0.6, sfx: true, sfxVol: 0.8, autosave: 'weekly', advMode: 'event', advPace: 'normal',
  continueStops: { mail: 'important', scout: true, deadline: true }, matchHighlights: 'key', currency: 'EUR', pinned: ['#/kadro', '#/taktik', '#/transfer/arama'] };
export function settings() { try { return { ...DEF_SETTINGS, ...JSON.parse(localStorage.getItem('menajer2_settings') || '{}') }; } catch { return { ...DEF_SETTINGS }; } }

// ---------------------------------------------------------------- helpers
const P = (id) => W.players[id];
const C = (id) => W.clubs[id];
const age = (p) => ageOf(p.born, W.date);
const myClubId = () => W.me.clubId;
let uid = () => (W.nid = (W.nid || 100000) + 1);
const hashN = (a, b) => { let h = (a * 2654435761) ^ (b * 40503); h = Math.imul(h ^ (h >>> 15), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/** Knowledge-aware view of a player (fog of war ranges, see ui-v2-notes §5). */
function pview(p) {
  if (!p) return null;
  const kn = Math.round((W.knowledge[p.id] ?? 0) * 100);
  const own = p.clubId === myClubId();
  const k = own ? 100 : kn;
  const ovr = ovrOf(p.ca);
  const width = k >= 100 ? 0 : Math.max(2, Math.round((100 - k) / 5));
  const off = Math.floor(hashN(p.id, 7) * (width + 1));
  const ovrR = width ? [ovr - off, ovr - off + width] : null;
  /** @type {Record<string, number|[number,number]|null>} */
  const at = {};
  for (const g of GROUPS) for (const a of g.a) {
    const v = p.at[a];
    if (k >= 100) at[a] = v;
    else if (k < 25) at[a] = null;
    else { const w = Math.max(1, Math.round((100 - k) / 14)); const o = Math.floor(hashN(p.id, a.charCodeAt(0) * 31 + a.charCodeAt(1)) * (w + 1)); const lo = Math.max(1, v - o), hi = Math.min(20, lo + w); at[a] = lo === hi ? lo : [lo, hi]; }
  }
  const potKnown = own || k >= 70 || W.scouting.reports.some((r) => r.pid === p.id);
  const pot = ovrOf(p.pa);
  const club = p.clubId ? C(p.clubId) : null;
  return { id: p.id, p, name: p.name, short: p.short, age: age(p), nat: p.nat, pos: p.pos, ovr, ovrR, kn: k, at, pot: potKnown ? pot : null, potR: potKnown ? null : k >= 40 ? [Math.max(ovr, pot - 9), Math.min(96, pot + 6)] : null,
    club, clubId: p.clubId, value: p.value, wage: p.con.wage, until: p.con.until, role: p.con.role, cond: p.cond, sharp: p.sharp, morale: p.morale, inj: p.inj, ban: p.ban,
    stats: p.stats[W.season] || { apps: 0, g: 0, a: 0, min: 0, avgR: 0, yc: 0, rc: 0, pom: 0 }, own, listed: p.status.listed, wantsAway: p.status.wantsAway, shortlisted: W.ui.shortlist.includes(p.id),
    youth: !!p.youth, squadNo: p.squadNo, foot: p.foot, height: p.height, hid: p.hid, release: p.con.release };
}
const moraleWord = (m) => (m >= 85 ? 'Çok mutlu' : m >= 70 ? 'Mutlu' : m >= 55 ? 'İyi' : m >= 40 ? 'Huzursuz' : m >= 25 ? 'Mutsuz' : 'Çok mutsuz');
const personality = (h) => {
  if (h.prof >= 16 && h.det >= 15) return 'Örnek profesyonel';
  if (h.prof >= 15) return 'Profesyonel';
  if (h.amb >= 16) return 'Hırslı';
  if (h.loy >= 16) return 'Sadık';
  if (h.temp <= 6) return 'Asabi';
  if (h.pres <= 7) return 'Baskıdan etkilenir';
  if (h.prof <= 7) return 'Rahat';
  return 'Dengeli';
};

// ---------------------------------------------------------------- tables
function tableOf(compId) {
  const comp = W.comps[compId];
  const rows = {};
  for (const t of comp.teams) rows[t] = { clubId: t, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
  const fxs = Object.values(W.fixtures).filter((f) => f.compId === compId && f.result).sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const f of fxs) {
    const h = rows[f.home], a = rows[f.away]; if (!h || !a) continue;
    const [g1, g2] = f.result;
    h.p++; a.p++; h.gf += g1; h.ga += g2; a.gf += g2; a.ga += g1;
    if (g1 > g2) { h.w++; a.l++; h.pts += 3; h.form.push('G'); a.form.push('M'); } else if (g1 < g2) { a.w++; h.l++; a.pts += 3; a.form.push('G'); h.form.push('M'); } else { h.d++; a.d++; h.pts++; a.pts++; h.form.push('B'); a.form.push('B'); }
  }
  const list = Object.values(rows);
  list.sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || C(y.clubId).rep - C(x.clubId).rep);
  list.forEach((r, i) => { r.pos = i + 1; r.form = r.form.slice(-5); r.club = C(r.clubId); });
  return list;
}

// ---------------------------------------------------------------- simulation (mock only)
const strength = (clubId) => { const c = C(clubId); const ps = c.squad.map(P).filter((p) => !p.inj && !p.ban).sort((a, b) => b.ca - a.ca).slice(0, 11); return ps.reduce((s, p) => s + p.ca, 0) / Math.max(1, ps.length); };
function poisson(r, l) { let L = Math.exp(-l), k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; }
/** Simulate one fixture with a compact report. */
function simFixture(f, rich) {
  const r = rng32((W.seed * 31 + f.id * 7919) >>> 0);
  const sh = strength(f.home) + 4, sa = strength(f.away);
  const d = (sh - sa) / 22;
  const lh = Math.max(0.25, 1.38 + d * 0.9), la = Math.max(0.2, 1.12 - d * 0.8);
  const g1 = poisson(r, lh), g2 = poisson(r, la);
  f.result = [g1, g2];
  f.att = Math.round(C(f.home).stadium.seats * (0.62 + r() * 0.36));
  const pickScorer = (cid) => { const ps = C(cid).squad.map(P).filter((p) => p.pos[0] !== 'GK'); const w = ps.map((p) => (LINE[p.pos[0]] === 'att' ? 5 : LINE[p.pos[0]] === 'mid' ? 2.2 : 0.7) * (p.ca / 100)); let x = r() * w.reduce((s, v) => s + v, 0); for (let i = 0; i < ps.length; i++) { x -= w[i]; if (x <= 0) return ps[i]; } return ps[0]; };
  const ev = [];
  const addGoals = (n, cid, side) => { for (let i = 0; i < n; i++) { const s = pickScorer(cid); const a = r() < 0.72 ? pickScorer(cid) : null; ev.push({ t: 'goal', min: 1 + Math.floor(r() * 93), side, by: s.id, as: a && a.id !== s.id ? a.id : null, xg: +(0.08 + r() * 0.6).toFixed(2), how: r() < 0.17 ? 'kafa' : r() < 0.12 ? 'uzaktan' : r() < 0.06 ? 'penaltı' : 'ayak' }); } };
  addGoals(g1, f.home, 0); addGoals(g2, f.away, 1);
  const cards = Math.floor(r() * 5);
  for (let i = 0; i < cards; i++) { const side = r() < 0.5 ? 0 : 1; const p = pickScorer(side ? f.away : f.home); ev.push({ t: r() < 0.06 ? 'red' : 'yellow', min: 10 + Math.floor(r() * 84), side, by: p.id }); }
  ev.sort((a, b) => a.min - b.min);
  // stats
  const poss = Math.round(Math.max(30, Math.min(70, 50 + d * 9 + (r() - 0.5) * 12)));
  const shotsH = Math.max(g1 + 2, Math.round(11 + d * 4 + r() * 6)), shotsA = Math.max(g2 + 2, Math.round(9 - d * 3 + r() * 6));
  const xgH = +(ev.filter((e) => e.t === 'goal' && !e.side).reduce((s, e) => s + e.xg, 0) + shotsH * 0.06 + r() * 0.4).toFixed(2);
  const xgA = +(ev.filter((e) => e.t === 'goal' && e.side).reduce((s, e) => s + e.xg, 0) + shotsA * 0.06 + r() * 0.4).toFixed(2);
  const stats = { poss: [poss, 100 - poss], shots: [shotsH, shotsA], onT: [Math.max(g1, Math.round(shotsH * (0.3 + r() * 0.12))), Math.max(g2, Math.round(shotsA * (0.3 + r() * 0.12)))], xg: [xgH, xgA],
    corners: [Math.round(4 + d * 2 + r() * 4), Math.round(4 - d * 2 + r() * 4)], fouls: [Math.round(9 + r() * 7), Math.round(10 + r() * 7)], passes: [Math.round(380 + poss * 4 + r() * 60), Math.round(380 + (100 - poss) * 4 + r() * 60)],
    passPct: [Math.round(76 + d * 3 + r() * 8), Math.round(75 - d * 3 + r() * 8)], bigCh: [Math.round(xgH / 0.38), Math.round(xgA / 0.38)] };
  f.events = { ev, stats };
  // stats bookkeeping for players
  const lineup = (cid) => { const c = C(cid); if (c.tactics?.slots) return c.tactics.slots.map((s) => s.pid).filter(Boolean); return c.squad.map(P).filter((p) => !p.inj).sort((a, b) => b.ca - a.ca).slice(0, 11).map((p) => p.id); };
  const ratings = {};
  for (const [cid, side, gf, ga] of [[f.home, 0, g1, g2], [f.away, 1, g2, g1]]) for (const pid of lineup(cid)) {
    const p = P(pid); if (!p) continue;
    const st = p.stats[W.season] || (p.stats[W.season] = { apps: 0, g: 0, a: 0, min: 0, avgR: 0, yc: 0, rc: 0, pom: 0, rsum: 0 });
    let rt = 6.4 + (gf - ga) * 0.18 + (r() - 0.5) * 1.1 + (p.ca - 120) / 120;
    for (const e of ev) { if (e.by === pid && e.t === 'goal') rt += 0.9; if (e.as === pid) rt += 0.5; if (e.by === pid && e.t === 'red') rt -= 1.5; }
    if (p.pos[0] === 'GK' || LINE[p.pos[0]] === 'def') rt += ga === 0 ? 0.5 : -0.15 * ga;
    rt = Math.max(4.5, Math.min(9.8, rt));
    ratings[pid] = +rt.toFixed(1);
    st.apps++; st.min += 90; st.rsum = (st.rsum || 0) + rt; st.avgR = +(st.rsum / st.apps).toFixed(2);
    p.form = [...(p.form || []), +rt.toFixed(1)].slice(-5);
    p.cond = Math.max(55, p.cond - 18 - Math.floor(r() * 8)); p.sharp = Math.min(100, p.sharp + 4);
  }
  for (const e of ev) { const s = P(e.by)?.stats[W.season]; if (!s) continue; if (e.t === 'goal') { s.g++; if (e.as) { const a = P(e.as)?.stats[W.season]; if (a) a.a++; } } if (e.t === 'yellow') s.yc++; if (e.t === 'red') { s.rc++; P(e.by).ban = 1; } }
  const pom = Object.entries(ratings).sort((a, b) => b[1] - a[1])[0];
  f.events.ratings = ratings; f.events.pom = pom ? +pom[0] : null;
  if (rich) f.events.lineups = { home: lineup(f.home), away: lineup(f.away) };
  // injuries (rare)
  if (r() < 0.22) { const cid = r() < 0.5 ? f.home : f.away; const pl = lineup(cid); const p = P(pl[Math.floor(r() * pl.length)]); if (p) { const days = 4 + Math.floor(r() * 30); p.inj = { type: pick(r, ['Arka adale zorlanması', 'Ayak bileği burkulması', 'Kasık ağrısı', 'Diz bağı zedelenmesi', 'Baldır zorlanması']), until: addD(W.date, days) }; ev.push({ t: 'inj', min: 20 + Math.floor(r() * 60), side: cid === f.home ? 0 : 1, by: p.id }); } }
}
const pick = (r, a) => a[Math.floor(r() * a.length)];

function userFixtureOn(date) { const me = myClubId(); return Object.values(W.fixtures).find((f) => f.date === date && !f.result && (f.home === me || f.away === me)); }
function simDay(date, skipUser) {
  for (const f of Object.values(W.fixtures)) {
    if (f.date !== date || f.result) continue;
    if (skipUser && (f.home === myClubId() || f.away === myClubId())) continue;
    simFixture(f, false);
  }
}
function dailyUpkeep() {
  const r = rng32(hashN(W.seed, W.date.length + +W.date.replaceAll('-', '')) * 1e9 >>> 0);
  for (const id in W.players) { const p = W.players[id]; p.cond = Math.min(100, p.cond + 6); if (p.inj && p.inj.until <= W.date) p.inj = null; }
  // occasional events for the user
  const day = fmt.diff('2026-07-01', W.date);
  if (day === 3) mail({ kind: 'staff', from: assistant()?.name || 'Yardımcı antrenör', role: 'Yardımcı antrenör', subject: 'Hazırlık kampı programı hazır', body: 'Kamp boyunca ağırlık kondisyon ve taktik çalışmada olacak. Haftalık planı Antrenman ekranından değiştirebilirsiniz.', important: false, link: '#/antrenman' });
  if (day === 9) {
    const target = C(myClubId()).squad.map(P).sort((a, b) => b.ca - a.ca)[3];
    const buyer = Object.values(W.clubs).filter((c) => c.country !== 'TR' && c.rep > 80)[0];
    const fee = Math.round(target.value * 1.15 / 1e5) * 1e5;
    const o = { id: uid(), kind: 'in', pid: target.id, from: buyer.id, to: myClubId(), fee, inst: 0, addons: 0, sellOn: 10, loan: false, status: 'open', date: W.date, deadline: addD(W.date, 5) };
    W.transfers.offers[o.id] = o;
    mail({ kind: 'transferOffer', from: buyer.name, role: 'Transfer teklifi', subject: `${target.name} için ${fmt.money(fee)} teklif`, body: `${buyer.name}, ${Sc.ek(target.name, 'ı')} kadrosuna katmak istiyor. Teklif ${fmt.money(fee)}, sonraki satıştan %10 pay içeriyor. Yanıt için 5 gününüz var.`, important: true, offerId: o.id, link: '#/transfer/teklifler' });
  }
  if (day === 20) mail({ kind: 'scout', from: scoutName(), role: 'Gözlemci', subject: 'Gözlem raporu: 3 yeni oyuncu', body: 'Brezilya turundan dönüşte izlediğim üç oyuncunun raporlarını ekledim. Biri sol kanat için doğrudan çözüm olabilir.', important: false, link: '#/transfer/gozlem' });
  if (r() < 0.05) fanPost();
}
const assistant = () => C(myClubId()).staffIds.map((i) => W.people[i]).find((x) => x.role === 'assistant');
const scoutName = () => C(myClubId()).staffIds.map((i) => W.people[i]).find((x) => x.role === 'scout')?.name || 'Baş gözlemci';
function mail(m) { W.inbox.unshift({ id: uid(), date: W.date, read: false, ...m }); }
function fanPost(ctx = {}) {
  const c = C(myClubId());
  try { const posts = Sc.fanFeed({ kulup: c.name, lakap: c.nick, ...ctx }, 1); for (const p of posts || []) W.fans.unshift({ id: uid(), date: W.date, ...p }); } catch { /* text optional */ }
}
function newsFor(f) {
  const me = myClubId();
  const mine = f.home === me || f.away === me;
  const us = f.home === me ? 0 : 1;
  const gf = mine ? f.result[us] : f.result[0], ga = mine ? f.result[1 - us] : f.result[1];
  const club = C(mine ? me : f.home), opp = C(mine ? (us ? f.home : f.away) : f.away);
  const goal = f.events.ev.find((e) => e.t === 'goal' && e.side === (mine ? us : 0));
  const ctx = { kulup: club.name, rakip: opp.name, gf, ga, home: mine ? !us : true, lakap: club.nick, hoca: W.people[club.managerId]?.name, golcu: goal ? P(goal.by)?.name : undefined, derby: club.rivals.includes(opp.id) };
  let n = null; try { n = Sc.matchReport(ctx); } catch { n = null; }
  if (n) W.news.unshift({ id: uid(), date: W.date, kind: 'match', title: n.title, body: n.body, fixtureId: f.id, clubs: [club.id, opp.id], mine });
}

// ---------------------------------------------------------------- selectors
export const sel = {
  careers: () => idx(),
  active: () => !!W,
  world: () => W,
  date: () => W.date,
  season: () => W.season,
  mode: () => W.mode,
  settings,
  me() { const person = W.people[W.me.personId]; const club = W.me.clubId ? C(W.me.clubId) : null; return { person, club, comp: club ? W.comps[club.compId] : null, age: ageOf(person.born, W.date) }; },
  club: (id) => C(id),
  clubs: () => Object.values(W.clubs),
  comp: (id) => W.comps[id],
  comps: () => Object.values(W.comps),
  compsOfClub(id) { return Object.values(W.comps).filter((c) => c.teams.includes(id)); },
  person: (id) => W.people[id],
  player: (id) => pview(P(id)),
  playerRaw: (id) => P(id),
  squad(clubId = myClubId()) { return C(clubId).squad.map((id) => pview(P(id))); },
  youth(clubId = myClubId()) { return C(clubId).youthSquad.map((id) => pview(P(id))); },
  table: tableOf,
  fixtures({ clubId, compId, played, from, to, limit } = {}) {
    let a = Object.values(W.fixtures);
    if (clubId) a = a.filter((f) => f.home === clubId || f.away === clubId);
    if (compId) a = a.filter((f) => f.compId === compId);
    if (played != null) a = a.filter((f) => !!f.result === played);
    if (from) a = a.filter((f) => f.date >= from);
    if (to) a = a.filter((f) => f.date <= to);
    a.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.id - y.id));
    return limit ? (played ? a.slice(-limit) : a.slice(0, limit)) : a;
  },
  fixture: (id) => W.fixtures[id],
  nextFixture(clubId = myClubId()) { return sel.fixtures({ clubId, played: false, limit: 1 })[0] || null; },
  form(clubId = myClubId(), n = 5) { return sel.fixtures({ clubId, played: true }).slice(-n).map((f) => { const us = f.home === clubId ? 0 : 1; const d = f.result[us] - f.result[1 - us]; return { f, r: d > 0 ? 'G' : d < 0 ? 'M' : 'B' }; }); },
  /** What "Devam" will do next. */
  nextEvent() {
    const f = sel.nextFixture();
    const pendingOffer = Object.values(W.transfers.offers).find((o) => o.status === 'open' && o.kind === 'in');
    if (userFixtureOn(W.date)) return { kind: 'match', date: W.date, fixture: userFixtureOn(W.date), label: 'Maç günü' };
    if (pendingOffer) return { kind: 'offer', date: W.date, offer: pendingOffer, label: 'Bekleyen transfer teklifi' };
    if (f) return { kind: 'match', date: f.date, fixture: f, label: `${C(f.home === myClubId() ? f.away : f.home).short} (${f.home === myClubId() ? 'İ' : 'D'})` };
    return { kind: 'day', date: addD(W.date, 1), label: 'Sonraki gün' };
  },
  calendar(from = W.date, days = 14) {
    const out = [];
    for (let i = 0; i < days; i++) {
      const d = addD(from, i);
      const items = [];
      const f = Object.values(W.fixtures).find((x) => x.date === d && (x.home === myClubId() || x.away === myClubId()));
      if (f) items.push({ kind: 'match', f });
      if (d === '2026-09-05') items.push({ kind: 'deadline', label: 'Transfer dönemi kapanıyor' });
      if (d === '2026-07-14') items.push({ kind: 'board', label: 'Yönetim toplantısı' });
      const tr = W.training?.week[(new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7];
      out.push({ date: d, items, training: tr });
    }
    return out;
  },
  inbox: () => W.inbox,
  unread: () => W.inbox.filter((m) => !m.read).length,
  news: () => W.news,
  fans: () => W.fans,
  tactics: () => C(myClubId()).tactics,
  formations: () => Object.keys(FORMATIONS),
  formation: (k) => FORMATIONS[k],
  roles: () => ROLES,
  roleRating: (pid, g, role) => roleRating(P(pid), g, role),
  posFit: (pid, g) => posFit(P(pid).pos, g),
  slotGroup,
  training: () => W.training,
  finance(clubId = myClubId()) {
    const c = C(clubId);
    const wages = c.squad.reduce((s, id) => s + P(id).con.wage, 0) + c.staffIds.reduce((s, id) => s + (W.people[id].contract?.wage || 0), 0);
    const months = ['Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara', 'Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz'];
    const r = rng32(clubId * 17);
    const gate = Math.round(c.stadium.seats * 0.8 * 22 * 2.1 / 1000) * 1000, tv = Math.round(c.rep * c.rep * 260 / 1000) * 1000, spons = c.finance.sponsor, merch = Math.round(c.fans.base * 2.2);
    const series = months.map((m, i) => { const matchM = i > 0 && i < 11; const inc = (matchM ? gate : 0) + tv + spons / 12 + merch / 12 * (0.7 + r() * 0.6) + (i === 2 || i === 9 ? 900000 : 0); const out = wages * 4.3 + 180000 + r() * 90000; return { m, inc: Math.round(inc), out: Math.round(out) }; });
    const played = Math.max(0, Math.min(12, Math.floor(fmt.diff('2026-07-01', W.date) / 30) + 1));
    return { balance: c.finance.balance, transferBudget: c.finance.transferBudget, wageBudget: c.finance.wageBudget, wages, sponsor: spons, debt: c.finance.debt,
      income: { 'Bilet ve kombine': gate * 17, 'Yayın geliri': tv * 12, 'Sponsorluk': spons, 'Ürün satışı': merch, 'Ödül parası': Math.round(c.rep * 52000) },
      spend: { 'Oyuncu maaşları': wages * 52 * 0.88, 'Teknik ekip maaşları': wages * 52 * 0.12, 'Tesis giderleri': 2.4e6 + c.facilities.train * 1e5, 'Transfer taksitleri': 3.1e6, 'Gözlem ağı': c.facilities.recruit * 60000 },
      series: series.slice(0, Math.max(1, played)), forecast: series };
  },
  staff(clubId = myClubId()) { return C(clubId).staffIds.map((id) => W.people[id]); },
  staffMarket() { return Object.values(W.people).filter((p) => !p.clubId && ['coach', 'scout', 'fitness', 'physio', 'analyst', 'setpiece', 'gkcoach'].includes(p.role)); },
  /** Each role's measured effect vs an average staff member (formulas from ui-v2-notes §4). */
  staffEffects() {
    const st = sel.staff();
    const best = (role, k) => Math.max(0, ...st.filter((x) => x.role === role).map((x) => x.sat[k] || 0));
    const coachQ = (k) => Math.max(0, ...st.filter((x) => x.role === 'coach').map((x) => x.sat[k] || 0));
    const pct = (v, base) => Math.round((v / base - 1) * 100);
    const a = best('assistant', 'tactical'), fit = best('fitness', 'fit'), phy = best('physio', 'physio'), sp = best('setpiece', 'setpiece'), an = best('analyst', 'analysis'), yo = best('youth', 'youth');
    const sc = Math.max(0, ...st.filter((x) => x.role === 'scout').map((x) => (x.sat.judgingAbility + x.sat.judgingPotential) / 2));
    return [
      { k: 'assistant', role: 'Yardımcı antrenör', what: 'Taktik öğrenme hızı', v: pct(0.75 + a / 40, 1), q: a },
      { k: 'coachAtt', role: 'Hücum antrenörü', what: 'Hücum özelliklerinde gelişim', v: Math.round((coachQ('att') - 10) / 42 * 100), q: coachQ('att') },
      { k: 'coachDef', role: 'Savunma antrenörü', what: 'Savunma özelliklerinde gelişim', v: Math.round((coachQ('def') - 10) / 42 * 100), q: coachQ('def') },
      { k: 'gk', role: 'Kaleci antrenörü', what: 'Kaleci gelişimi', v: Math.round((best('gkcoach', 'gk') - 10) / 42 * 100), q: best('gkcoach', 'gk') },
      { k: 'fitness', role: 'Kondisyoner', what: 'Toparlanma hızı', v: pct(0.86 + fit / 72, 1), q: fit, extra: `Antrenman sakatlıklarının %${Math.max(0, Math.round((fit - 4) / 40 * 100))} kadarını önler` },
      { k: 'physio', role: 'Fizyoterapist', what: 'Sakatlık süresi', v: pct(1.3 - phy / 33, 1), q: phy, inverse: true },
      { k: 'setpiece', role: 'Duran top antrenörü', what: 'Duran top uyumu', v: pct(0.7 + sp / 33, 1), q: sp, extra: `Maçta duran toplardan ${fmt.signed(+((sp - 10) * 3.5).toFixed(0))}% etkinlik` },
      { k: 'analyst', role: 'Analist', what: 'Rakip hazırlığı', v: an > 8 ? Math.round((an - 8) * 1.5) : 0, q: an },
      { k: 'scout', role: 'Gözlemciler', what: 'Rapor doğruluğu', v: Math.round((sc - 10) * 3), q: Math.round(sc) },
      { k: 'youth', role: 'Altyapı sorumlusu', what: 'Altyapı gelişimi ve aday kalitesi', v: pct(0.78 + yo / 45, 1), q: yo },
    ];
  },
  /** Player search per ui-v2-notes §6. */
  search(f = {}) {
    const out = [];
    const myBudget = C(myClubId()).finance.transferBudget;
    for (const id in W.players) {
      const p = W.players[id];
      if (p.clubId === myClubId() || p.youth) continue;
      const v = pview(p);
      if (f.q && !p.name.toLocaleLowerCase('tr').includes(f.q.toLocaleLowerCase('tr'))) continue;
      if (f.pos?.length && !f.pos.some((x) => p.pos.includes(x))) continue;
      if (f.ageMin && v.age < f.ageMin) continue;
      if (f.ageMax && v.age > f.ageMax) continue;
      if (f.nat && p.nat !== f.nat) continue;
      if (f.league && (!v.club || v.club.compId !== +f.league)) continue;
      if (f.club && p.clubId !== +f.club) continue;
      if (f.valueMax && p.value > f.valueMax) continue;
      if (f.valueMin && p.value < f.valueMin) continue;
      if (f.budget && p.value > myBudget) continue;
      if (f.wageMax && p.con.wage > f.wageMax) continue;
      if (f.contract === 'season' && (!p.con.until || p.con.until > `${W.season + 1}-06-30`)) continue;
      if (f.contract === 'year' && (!p.con.until || fmt.diff(W.date, p.con.until) > 365)) continue;
      if (f.status === 'sale' && !(p.status.listed || p.status.wantsAway)) continue;
      if (f.status === 'free' && p.clubId) continue;
      if (f.potMin && !(v.pot && v.pot >= f.potMin)) continue;
      if (f.foot && p.foot !== f.foot) continue;
      if (f.heightMin && p.height < f.heightMin) continue;
      let approx = false, ok = true;
      for (const a of f.attrs || []) {
        const val = v.at[a.k];
        if (val == null) { ok = false; break; }
        const lo = Array.isArray(val) ? val[0] : val, hi = Array.isArray(val) ? val[1] : val;
        if (f.strict === false || f.strict == null) { if (hi < a.min || lo > a.max) { ok = false; break; } if (lo < a.min || hi > a.max) approx = true; } else if (lo < a.min || hi > a.max) { ok = false; break; }
      }
      if (!ok) continue;
      out.push({ ...v, approx });
    }
    const sk = f.sort || (f.attrs?.length ? 'a:' + f.attrs[0].k : 'ovr');
    const dir = f.dir || -1;
    const keyOf = (x) => (sk === 'ovr' ? x.ovr : sk === 'age' ? x.age : sk === 'value' ? x.value : sk === 'wage' ? x.wage : sk === 'name' ? x.name : sk === 'pot' ? x.pot || 0 : sk.startsWith('a:') ? (Array.isArray(x.at[sk.slice(2)]) ? x.at[sk.slice(2)][1] : x.at[sk.slice(2)] || 0) : 0);
    out.sort((a, b) => { const ka = keyOf(a), kb = keyOf(b); return (ka < kb ? -1 : ka > kb ? 1 : 0) * dir; });
    return out;
  },
  /** Transfer window state for the user's country. */
  window() { const d = W.date; const y = W.season; const wins = [[`${y}-07-01`, `${y}-09-05`, 'Yaz'], [`${y + 1}-01-05`, `${y + 1}-02-05`, 'Kış']];
    for (const [a, b, n] of wins) if (d >= a && d <= b) return { open: true, name: n, opens: a, closes: b, days: fmt.diff(d, b) };
    const next = wins.find(([a]) => d < a) || [`${y + 1}-07-01`, `${y + 1}-09-05`, 'Yaz']; return { open: false, name: next[2], opens: next[0], closes: next[1], days: fmt.diff(d, next[0]) }; },
  transferLog: () => W.transfers.log,
  shortlist: () => W.ui.shortlist.map((id) => pview(P(id))).filter(Boolean),
  searches: () => W.ui.searches,
  scouting: () => W.scouting,
  offers: () => Object.values(W.transfers.offers),
  nations: () => [...new Set(Object.values(W.players).map((p) => p.nat))].sort(),
  leagues: () => Object.values(W.comps).filter((c) => c.kind === 'league'),
  jobs() { return Object.values(W.clubs).filter((c) => c.id !== myClubId() && (c.rep < 60 || c.id % 7 === 0)).slice(0, 6).map((c) => ({ club: c, interest: c.rep < 58 ? 'Yüksek' : 'Düşük', reason: c.rep < 58 ? 'Başarılı bir sezon geçirirseniz ilk sırada sizin adınız var.' : 'Yönetim daha deneyimli bir isim arıyor.', since: addD(W.date, -((c.id * 3) % 20)) })); },
  personality: (pid) => personality(P(pid).hid),
  moraleWord,
  history: () => W.history,
  lastMatch: () => (W.lastMatchId ? W.fixtures[W.lastMatchId] : null),
  weekSummary: () => W.lastWeek || null,
  /** Same shape as ui-port sel.matchReaction (mock numbers: expectation from reputations, fixed confidence steps). */
  matchReaction(fid) {
    const f = W.fixtures[fid]; const me = myClubId();
    if (!f || !f.result || (f.home !== me && f.away !== me)) return null;
    const c = C(me); const us = f.home === me ? 0 : 1; const opp = C(us ? f.home : f.away);
    const gf = f.result[us], ga = f.result[1 - us]; const pts = gf > ga ? 3 : gf === ga ? 1 : 0;
    const exp = Math.round(Math.max(0.3, Math.min(2.6, 1.4 + (c.rep - opp.rep) / 25 + (us ? -0.2 : 0.2))) * 100) / 100;
    const tr = c.board.trail || []; const i = tr.findIndex((x) => x.f === f.id); const pt = i >= 0 ? tr[i] : null, prev = i > 0 ? tr[i - 1] : null;
    const cup = W.comps[f.compId]?.kind !== 'league';
    return {
      pts, exp, cup, derby: false,
      confAfter: pt ? pt.v : null, confDelta: pt && prev ? Math.round((pt.v - prev.v) * 10) / 10 : null, conf: Math.round(c.board.confidence),
      threshold: 30, trail: i >= 0 ? tr.slice(Math.max(0, i - 7), i + 1).map((x) => ({ d: x.d, v: x.v, r: x.r || null })) : [],
      fanMood: Math.round(c.fans.mood), fanDelta: Math.round((pts - exp) * 3 + (gf - ga >= 3 ? 2 : 0)),
      posts: W.fans.filter((x) => x.date === f.date).slice(0, 6).map((x) => ({ ...x, tone: x.tone || 'neutral' })),
    };
  },
  onboarding: () => W.ui.onboarding,
  attrLabel: (k) => ATTR[k],
  knowledge: (pid) => Math.round((W.knowledge[pid] ?? 0) * 100),
  coefficients() {
    const by = {}; for (const c of Object.values(W.countries)) by[c.code] = { code: c.code, name: c.name, pts: Math.round(c.rep * 0.62 * 10) / 10, y: [0, 1, 2, 3, 4].map((i) => +(c.rep / 8 + ((c.rep * (i + 3)) % 7) - 3).toFixed(1)) };
    return Object.values(by).filter((x) => ['TR', 'EN', 'ES', 'DE', 'IT', 'FR', 'NL'].includes(x.code)).sort((a, b) => b.pts - a.pts);
  },
};

// ---------------------------------------------------------------- actions
function tac() { return C(myClubId()).tactics; }
const MT = {};
export const act = {
  async newCareer(o) {
    W = genWorld({ seed: o.seed ?? Math.floor(Math.random() * 1e6), mode: o.mode, clubAbbr: o.clubAbbr, manager: o.manager });
    curId = 'c' + Date.now().toString(36);
    const me = sel.me();
    mail({ kind: 'board', from: W.people[me.club.chairmanId].name, role: 'Kulüp başkanı', subject: `${me.club.short} ailesine hoş geldiniz`, body: `Sayın ${me.person.name}, yönetim kurulu adına sizi kulübümüzde görmekten mutluluk duyuyoruz. Bu sezon beklentimiz: ${me.club.board.expectation.toLocaleLowerCase('tr')}. Transfer bütçeniz ${fmt.money(me.club.finance.transferBudget)}, maaş bütçeniz haftalık ${fmt.money(me.club.finance.wageBudget)}.`, important: false });
    mail({ kind: 'staff', from: assistant()?.name || 'Yardımcı antrenör', role: 'Yardımcı antrenör', subject: 'İlk hafta için önerilerim', body: 'Kadroyu tanımanızı, taktiği belirlemenizi ve haftalık antrenmanı onaylamanızı öneririm. İsterseniz bu üç işi bana bırakabilirsiniz.', important: false, link: '#/kadro' });
    W.news.unshift({ id: uid(), date: W.date, kind: 'club', title: `${me.club.name} yeni teknik direktörünü açıkladı`, body: `${me.club.name}, teknik direktörlük görevine ${Sc.ek(me.person.name, 'ı')} getirdi. Başkan ${W.people[me.club.chairmanId].name}: "Hedefimiz belli, ${me.club.board.expectation.toLocaleLowerCase('tr')}."`, clubs: [me.club.id], mine: true });
    fanPost(); fanPost();
    persist(); emit('world');
    return curId;
  },
  load(id) { const raw = localStorage.getItem(LS + 'w_' + id); if (!raw) return false; W = JSON.parse(raw); curId = id; emit('world'); return true; },
  del(id) { localStorage.removeItem(LS + 'w_' + id); setIdx(idx().filter((x) => x.id !== id)); emit('careers'); },
  save() { persist(); emit('saved'); },
  close() { persist(); W = null; curId = null; emit('world'); },
  setSettings(patch) { const s = { ...settings(), ...patch }; localStorage.setItem('menajer2_settings', JSON.stringify(s)); emit('settings', s); return s; },

  /** Advance until something needs the user. Returns the stop reason. */
  cont({ ignoreOnboarding = false } = {}) {
    const ob = W.ui.onboarding;
    if (!ignoreOnboarding && !ob.done && !(ob.squad && ob.tactics && ob.training)) return { stop: 'onboarding' };
    for (let i = 0; i < 60; i++) {
      const uf = userFixtureOn(W.date);
      if (uf) return { stop: 'match', fixture: uf };
      const openOffer = Object.values(W.transfers.offers).find((o) => o.status === 'open' && o.kind === 'in' && o.date < W.date && !o.seen);
      if (openOffer && i > 0) { openOffer.seen = true; persist(); return { stop: 'offer', offer: openOffer }; }
      simDay(W.date, true);
      const before = W.inbox.filter((m) => m.important && !m.read).length;
      W.date = addD(W.date, 1);
      dailyUpkeep();
      for (const o of Object.values(W.transfers.offers)) if (o.status === 'open' && o.deadline < W.date) o.status = 'expired';
      const after = W.inbox.filter((m) => m.important && !m.read).length;
      if (after > before) { persist(); emit('world'); return { stop: 'mail', mail: W.inbox[0] }; }
      if (userFixtureOn(W.date)) { persist(); emit('world'); return { stop: 'match', fixture: userFixtureOn(W.date) }; }
      if (i === 0 && fmt.diff('2026-07-01', W.date) % 7 === 0) { /* weekly autosave */ persist(); }
    }
    persist(); emit('world');
    return { stop: 'day' };
  },
  fillXI() { emit('world'); },
  skipOnboarding() { W.ui.onboarding = { squad: true, tactics: true, training: true, done: true }; emit('world'); },
  visit(k) { if (W && W.ui.onboarding && k in W.ui.onboarding && !W.ui.onboarding[k]) { W.ui.onboarding[k] = true; emit('world'); } },
  /** Quick-play the user's match (live view belongs to T3). */
  playMatch(fid) {
    const f = W.fixtures[fid];
    if (!f.result) { simFixture(f, true); }
    simDay(W.date, true);
    W.lastMatchId = f.id;
    newsFor(f);
    const before = tableOf(C(myClubId()).compId).find((r) => r.clubId === myClubId());
    const tbl = tableOf(C(myClubId()).compId);
    const mine = tbl.find((r) => r.clubId === myClubId());
    const us = f.home === myClubId() ? 0 : 1;
    const d = f.result[us] - f.result[1 - us];
    const club = C(myClubId());
    const conf0 = club.board.confidence, mood0 = club.fans.mood;
    club.board.confidence = Math.max(5, Math.min(100, club.board.confidence + (d > 0 ? 3 : d < 0 ? -4 : 0)));
    club.fans.mood = Math.max(5, Math.min(100, club.fans.mood + (d > 0 ? 4 : d < 0 ? -5 : 0)));
    // the confidence trail the post-match screen reads (sel.matchReaction): one point per match, newest last
    const tr = club.board.trail = club.board.trail || [{ d: addD(f.date, -7), v: conf0 }];
    tr.push({ d: f.date, v: club.board.confidence, r: d > 0 ? 'G' : d < 0 ? 'M' : 'B', o: us ? f.home : f.away, f: f.id, mood0 }); if (tr.length > 60) tr.splice(0, tr.length - 60);
    club.morale = Math.max(5, Math.min(100, club.morale + (d > 0 ? 5 : d < 0 ? -6 : 0)));
    const prevPos = W.lastWeek?.pos ?? null;
    W.lastWeek = { fixtureId: f.id, pos: mine.pos, prevPos, n: tbl.length, conf: club.board.confidence, morale: club.morale, others: Object.values(W.fixtures).filter((x) => x.date === f.date && x.compId === f.compId && x.id !== f.id && x.result).map((x) => x.id),
      unavailable: club.squad.map(P).filter((p) => p.inj || p.ban).map((p) => p.id), next: sel.fixtures({ clubId: myClubId(), played: false, limit: 1 })[0]?.id || null };
    if (W.ui.onboarding && !W.ui.onboarding.done) W.ui.onboarding.done = true;
    fanPost({ gf: f.result[us], ga: f.result[1 - us], rakip: C(us ? f.home : f.away).name });
    W.date = addD(W.date, 1); dailyUpkeep();
    persist(); emit('world');
    return f;
  },
  markRead(id) { const m = W.inbox.find((x) => x.id === id); if (m && !m.read) { m.read = true; emit('world'); } },
  markAllRead() { W.inbox.forEach((m) => (m.read = true)); emit('world'); },
  respondOffer(id, choice, counter) {
    const o = W.transfers.offers[id]; if (!o) return;
    if (choice === 'accept') { o.status = 'accepted'; const p = P(o.pid); const from = C(p.clubId); from.squad = from.squad.filter((x) => x !== p.id); const to = C(o.from); to.squad.push(p.id); p.clubId = to.id; from.finance.balance += o.fee; from.finance.transferBudget += Math.round(o.fee * 0.5); W.transfers.log.unshift({ date: W.date, pid: p.id, from: from.id, to: to.id, fee: o.fee });
      const t = tac(); for (const s of t.slots) if (s.pid === p.id) s.pid = null; t.bench = t.bench.filter((x) => x !== p.id); }
    else if (choice === 'reject') o.status = 'rejected';
    else if (choice === 'counter') { o.status = 'countered'; o.counter = counter; }
    for (const m of W.inbox) if (m.offerId === id) m.read = true;
    persist(); emit('world');
  },
  // tactics
  setFormation(f) { const t = tac(); const keep = t.slots.map((s) => ({ ...s })); const nt = autoTactics(W, myClubId(), f);
    // keep the same 11: same slot names first, then best fit from the previous XI only
    const xi = keep.map((s) => s.pid).filter(Boolean); const used = new Set();
    for (const s of nt.slots) { const same = keep.find((k) => k.slot === s.slot && k.pid && !used.has(k.pid)); s.pid = same ? same.pid : null; if (s.pid) used.add(s.pid); }
    for (const s of nt.slots) { if (s.pid) continue; let best = null, bv = -1; for (const pid of xi) { if (used.has(pid)) continue; const v = posFit(P(pid).pos, s.g); if (v > bv) { bv = v; best = pid; } } if (best) { s.pid = best; used.add(best); } }
    Object.assign(t, { formation: f, slots: nt.slots }); emit('world'); },
  setSlot(slot, pid) { const t = tac(); const target = t.slots.find((s) => s.slot === slot); const prev = t.slots.find((s) => s.pid === pid);
    if (prev && prev !== target) prev.pid = target.pid; else if (!prev) { const out = target.pid; t.bench = t.bench.filter((x) => x !== pid); if (out) t.bench.unshift(out); }
    target.pid = pid; emit('world'); },
  clearSlot(slot) { const t = tac(); const s = t.slots.find((x) => x.slot === slot); if (s.pid) t.bench.unshift(s.pid); s.pid = null; emit('world'); },
  setRole(slot, role, duty) { const s = tac().slots.find((x) => x.slot === slot); s.role = role; if (duty) s.duty = duty; emit('world'); },
  setDuty(slot, duty) { const s = tac().slots.find((x) => x.slot === slot); s.duty = duty; emit('world'); },
  /** Merge a patch into the user's tactics (T2 Tactics shape: mentality 1..5, tempo/width/direct/engage/line/press/dwidth 1..3, flags…). */
  setTactics(patch) { Object.assign(tac(), patch); emit('world'); },
  setPI(slot, k, v) { const s = tac().slots.find((x) => x.slot === slot); s.pi = { ...(s.pi || {}), [k]: v }; if (!v) delete s.pi[k]; emit('world'); },
  setTaker(k, pid) { tac().takers[k] = pid; emit('world'); },
  setRoutine(k, v) { tac().routines[k] = v; emit('world'); },
  /** Explicit only: the assistant suggests, the user applies. */
  applyBestXI() { const t = tac(); const nt = autoTactics(W, myClubId(), t.formation); for (const s of t.slots) { const n = nt.slots.find((x) => x.slot === s.slot); s.pid = n.pid; } t.bench = nt.bench; emit('world'); },
  suggestXI() { const t = tac(); const nt = autoTactics(W, myClubId(), t.formation); return nt.slots.map((s) => ({ slot: s.slot, pid: s.pid, cur: t.slots.find((x) => x.slot === s.slot)?.pid })).filter((x) => x.pid !== x.cur); },
  // training
  promote(pid) { const c = C(myClubId()); c.youthSquad = c.youthSquad.filter((x) => x !== pid); if (!c.squad.includes(pid)) c.squad.push(pid); const p = P(pid); p.youth = false; p.con.role = 'backup'; p.squadNo = Math.max(...c.squad.map((x) => P(x).squadNo || 0)) + 1; C(myClubId()).tactics.bench.push(pid); emit('world'); },
  setSession(day, i, sid) { W.training.week[day][i] = sid; emit('world'); },
  setIntensity(v) { W.training.intensity = v; emit('world'); },
  setTrainingAuto(on) { W.training.auto = !!on; emit('world'); },
  setIndividual(pid, o) { W.training.individual[pid] = { ...(W.training.individual[pid] || {}), ...o }; emit('world'); },
  // transfers
  toggleShortlist(pid) { const s = W.ui.shortlist; const i = s.indexOf(pid); if (i >= 0) s.splice(i, 1); else s.push(pid); emit('world'); return i < 0; },
  saveSearch(name, f) { const id = uid(); W.ui.searches.push({ id, name, f }); emit('world'); return id; },
  deleteSearch(id) { W.ui.searches = W.ui.searches.filter((x) => x.id !== id); emit('world'); },
  scout(o) { const a = { id: uid(), date: W.date, status: 'active', ...o }; W.scouting.assignments.unshift(a); if (o.pid) { W.knowledge[o.pid] = Math.min(1, (W.knowledge[o.pid] || 0) + 0.35); W.scouting.reports.unshift({ id: uid(), pid: o.pid, date: W.date, by: scoutName(), grade: P(o.pid).pa > 150 ? 'A' : P(o.pid).pa > 125 ? 'B' : 'C' }); } emit('world'); return a; },
  bid(pid, terms) {
    const p = P(pid); const ask = Math.round(p.value * (p.status.listed ? 0.95 : 1.25) / 25000) * 25000;
    const o = { id: uid(), kind: 'out', pid, from: myClubId(), to: p.clubId, fee: terms.fee, inst: terms.inst || 0, addons: terms.addons || 0, sellOn: terms.sellOn || 0, loan: !!terms.loan, date: W.date, deadline: addD(W.date, 3),
      status: terms.fee >= ask ? 'accepted' : terms.fee >= ask * 0.85 ? 'countered' : 'rejected', counter: terms.fee >= ask * 0.85 && terms.fee < ask ? ask : null };
    W.transfers.offers[o.id] = o; emit('world'); return o;
  },
  /** Acceptance chance 0..1 for a bid amount (drives the live meter while dragging). */
  bidChance(pid, fee) { const p = P(pid); const ask = p.value * (p.status.listed ? 0.95 : 1.25); return Math.max(0, Math.min(1, (fee / ask - 0.7) / 0.35)); },
  askingPrice(pid) { const p = P(pid); return Math.round(p.value * (p.status.listed ? 0.95 : 1.25) / 25000) * 25000; },
  sign(offerId, terms) { const o = W.transfers.offers[offerId]; const p = P(o.pid); const from = p.clubId ? C(p.clubId) : null; if (from) from.squad = from.squad.filter((x) => x !== p.id);
    const me = C(myClubId()); me.squad.push(p.id); p.clubId = me.id; p.con = { ...p.con, wage: terms.wage, until: terms.until, role: terms.role || 'rotation', release: terms.release || null };
    me.finance.transferBudget -= o.fee; me.finance.balance -= Math.round(o.fee * (o.inst ? 0.4 : 1)); o.status = 'done'; W.knowledge[p.id] = 1; tac().bench.push(p.id);
    W.transfers.log.unshift({ date: W.date, pid: p.id, from: from?.id || null, to: me.id, fee: o.fee });
    W.news.unshift({ id: uid(), date: W.date, kind: 'transfer', title: `${p.name} ${me.short} formasını giydi`, body: `${me.name}, ${Sc.ek(p.name, 'ı')} ${fmt.money(o.fee)} bedelle kadrosuna kattı. Oyuncu ${fmt.until(terms.until)} tarihine kadar imza attı.`, clubs: [me.id], mine: true });
    persist(); emit('world'); },
  setListed(pid, on) { P(pid).status.listed = !!on; emit('world'); },
  /** Contract renewal for an own player: accepted when the offer meets the player's expectation. */
  renew(pid, terms) { const p = P(pid); const want = Math.round(p.con.wage * (1.1 + (p.ca - 100) / 400)); const ok = terms.wage >= want * 0.95; if (ok) { p.con = { ...p.con, wage: terms.wage, until: terms.until, role: terms.role || p.con.role, release: terms.release || null }; p.morale = Math.min(100, p.morale + 8); } emit('world'); return { ok, want }; },
  shiftBudget(w) { const f = C(myClubId()).finance; if (w > 0) { if (w * 78 > (f.transferBudget || 0)) return { ok: false, msg: 'Transfer bütçesi yetersiz.' }; f.transferBudget -= w * 78; f.wageBudget = (f.wageBudget || 0) + w; } else { f.wageBudget += w; f.transferBudget -= w * 78; } emit('world'); return { ok: true }; },
  talkOpen(pid) { const p = P(pid); const w = act.wageExpectation(pid); MT[pid] = { id: pid, kind: p.clubId === sel.me().club.id ? 'renew' : 'transfer', demand: { wage: w, years: 3, role: 'first', release: null, signingBonus: w * 4, agentFee: w * 8, appsBonus: 0 }, round: 0, maxRounds: 4 }; return { ok: true, ...MT[pid], text: 'Şartları konuşalım.', cur: p.con }; },
  talkPreview(id, o) { const d = MT[id].demand; const s = (o.wage / d.wage - 1) * 2.2; const meter = Math.max(0, Math.min(1, 0.5 + s * 2)); return { score: s, meter, step: Math.min(4, Math.floor(meter * 5)), reasons: o.wage < d.wage * 0.95 ? ['Maaş beklentinin altında'] : [], totalCost: o.wage * 52 * o.years, label: ['Reddeder', 'İsteksiz', 'Kararsız', 'Olumlu', 'Kabul eder'][Math.min(4, Math.floor(meter * 5))] }; },
  talkPropose(id, o) { const t = MT[id]; t.round++; const e = act.talkPreview(id, o); if (e.score >= 0) { const p = P(id); p.con = { ...p.con, wage: o.wage, role: o.role }; emit('world'); return { ok: true, status: 'accepted', text: 'Anlaştık.', demand: t.demand, round: t.round, maxRounds: 4 }; } if (t.round >= 4) return { ok: true, status: 'walked', text: 'Görüşmeleri burada bitiriyoruz.', round: t.round, maxRounds: 4 }; t.demand.wage = Math.round(t.demand.wage - (t.demand.wage - o.wage) * 0.3); return { ok: true, status: 'counter', text: 'Biraz daha yaklaşmamız lazım.', demand: { ...t.demand }, reasons: e.reasons, round: t.round, maxRounds: 4 }; },
  wageExpectation(pid) { const p = P(pid); return Math.round(Math.max(p.con.wage * 1.15, p.value / 260) / 500) * 500; },
  applyJob(clubId) { mail({ kind: 'job', from: C(clubId).name, role: 'Başvuru', subject: 'Başvurunuz alındı', body: 'Yönetim kurulu adayları değerlendirdikten sonra size dönüş yapacak.', important: false }); emit('world'); },
  pressDone(effects) { const c = C(myClubId()); c.board.confidence = Math.max(0, Math.min(100, c.board.confidence + (effects.board || 0))); c.fans.mood = Math.max(0, Math.min(100, c.fans.mood + (effects.fans || 0))); c.morale = Math.max(0, Math.min(100, c.morale + (effects.team || 0))); emit('world'); },
  talkDone(res) { const c = C(myClubId()); c.morale = Math.max(0, Math.min(100, c.morale + Math.round((res?.avg || 0) * 4))); emit('world'); },
  /** Dev/test helper: advance N days auto-playing user matches. */
  simulateDays(n) { const end = addD(W.date, n); W.ui.onboarding.done = true; while (W.date < end) { const r = act.cont({ ignoreOnboarding: true }); if (r.stop === 'match') act.playMatch(r.fixture.id); else if (r.stop === 'offer') act.respondOffer(r.offer.id, 'reject'); else if (r.stop === 'mail') act.markRead(r.mail.id); } persist(); emit('world'); },
};
sel.suggestXI = (...a) => act.suggestXI(...a);
export const meta = { kind: 'mock' };

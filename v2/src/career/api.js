// Menajer 26 — career actions & selectors for the UI (T4).
// Actions are registered with T1's dispatcher (game/actions.js defineAction) at import time, so the UI calls
//   dispatch(game, 'transfer.bid', { pid, fee, ... })  →  { ok, result } | { ok:false, error:'Türkçe mesaj' }
// Selectors are plain read functions: import { sel } from '../career/api.js'; sel.offers(game.W)
// Every action validates in Turkish and works on the user's club (game.W.me.clubId).
import { defineAction } from '../game/actions.js';
import { ctxFor } from './index.js';
import * as transfers from './transfers.js';
import * as aiSquad from './ai-squad.js';
import * as contracts from './contracts.js';
import * as scouting from './scouting.js';
import * as training from './training.js';
import * as staff from './staff.js';
import * as fans from './fans.js';
import * as starsM from './stars.js';
import * as famM from './familiarity.js';
import * as progressM from './progress.js';
import * as deleg from './delegation.js';
import * as jobs from './jobs.js';
import * as press from './press.js';
import * as teamtalk from './teamtalk.js';
import * as morale from './morale.js';
import * as promises from './promises.js';
import * as board from './board.js';
import * as finance from './finance.js';
import * as projects from './projects.js';
import * as youth from './youth.js';
import * as dynamics from './dynamics.js';
import * as injuries from './injuries.js';
import { askingPrice } from './transfers.js';
import { interestIn, playerValue, wageDemand } from './valuation.js';
import { explainDev } from './development.js';

const me = (g) => g.W.me.clubId;
const needClub = (g) => (me(g) == null ? 'Şu an bir kulübün yok.' : null);
const needPlayer = (g, p) => (!g.W.players[p.pid] ? 'Oyuncu bulunamadı.' : null);
const ctx = (g) => ctxFor(g);
/** Turn {ok:false,msg} results into the dispatcher's {error} convention. */
const R = (r) => (r && r.ok === false ? { error: r.msg || 'İşlem yapılamadı.' } : r);

/** @type {Object<string, {validate?:Function, run:Function, label:string, save?:boolean}>} */
export const ACTIONS = {
  // ---- transfers (buying) ----
  'transfer.bid': { label: 'Transfer teklifi', validate: (g, p) => needClub(g) || needPlayer(g, p),
    run: (g, p) => R(transfers.makeOffer(g.W, ctx(g), Object.assign({ kind: 'transfer' }, p, { to: me(g) }))) },
  'transfer.loanBid': { label: 'Kiralık teklifi', validate: (g, p) => needClub(g) || needPlayer(g, p),
    run: (g, p) => R(transfers.makeOffer(g.W, ctx(g), Object.assign({}, p, { kind: 'loan', to: me(g) }))) },
  'transfer.revise': { label: 'Teklifi güncelle', run: (g, p) => R(transfers.reviseOffer(g.W, ctx(g), p.offerId, p.changes || {})) },
  'transfer.acceptCounter': { label: 'Karşı teklifi kabul', run: (g, p) => R(transfers.acceptCounter(g.W, ctx(g), p.offerId)) },
  'transfer.withdraw': { label: 'Teklifi geri çek', run: (g, p) => R(transfers.withdraw(g.W, p.offerId)) },
  'transfer.startTerms': { label: 'Sözleşme görüşmesi', run: (g, p) => R(transfers.startTerms(g.W, ctx(g), p.offerId)) },
  'transfer.finishTerms': { label: 'Transferi tamamla', run: (g, p) => R(transfers.finishTerms(g.W, ctx(g), p.offerId)) },
  'transfer.medical': { label: 'Sağlık kontrolü kararı', run: (g, p) => R(transfers.medicalDecision(g.W, ctx(g), p.offerId, p.choice)) },
  // ---- transfers (selling) ----
  'transfer.respond': { label: 'Teklife yanıt', validate: (g, p) => (['accept', 'reject', 'counter'].includes(p.action) ? null : 'Geçersiz yanıt.'),
    run: (g, p) => R(transfers.respondAsSeller(g.W, ctx(g), p.offerId, p.action, p.counter ?? null)) },
  'transfer.list': { label: 'Transfer listesi', validate: (g, p) => needClub(g) || needPlayer(g, p), run: (g, p) => R(transfers.listPlayer(g.W, p.pid, p)) },
  'loan.triggerOption': { label: 'Satın alma opsiyonu', run: (g, p) => R(transfers.triggerOption(g.W, ctx(g), p.pid)) },
  'loan.recall': { label: 'Kiralıktan geri çağır', run: (g, p) => R(transfers.recall(g.W, ctx(g), p.pid)) },
  'transfer.buyBack': { label: 'Geri alım maddesi', run: (g, p) => R(transfers.triggerBuyBack(g.W, ctx(g), p.pid)) },
  'deadline.hour': { label: 'Son gün: bir saat ilerle', validate: (g) => (g.W.career.deadline && !g.W.career.deadline.closed && g.W.career.deadline.date === g.W.date ? null : 'Bugün transfer döneminin son günü değil.'),
    run: (g) => aiSquad.deadlineHour(g.W, ctx(g)) },
  // ---- contracts / personal terms ----
  'contract.open': { label: 'Sözleşme görüşmesi aç', validate: (g, p) => needClub(g) || needPlayer(g, p),
    run: (g, p) => R(contracts.openTalk(g.W, ctx(g), p.pid, me(g), p.kind || 'renew', p.extra || {})) },
  'contract.propose': { label: 'Şartları öner', run: (g, p) => R(contracts.propose(g.W, ctx(g), p.talkId, p.offer)) },
  'contract.setRole': { label: 'Kadro rolü', run: (g, p) => R(contracts.setRole(g.W, p.pid, p.role)) },
  // ---- scouting ----
  'scout.assign': { label: 'Gözlemci görevi', validate: needClub, run: (g, p) => R(scouting.assign(g.W, p.scoutId ?? null, p.kind, p.target ?? null, p.filters || {}, p.days || 21)) },
  'scout.cancel': { label: 'Görevi iptal', run: (g, p) => R(scouting.cancelAssign(g.W, p.id)) },
  'scout.trip': { label: 'Gözlem gezisi', run: (g, p) => R(scouting.managerTrip(g.W, p.country, p.pids || [])) },
  'scout.toggleShortlist': { label: 'Takip listesi', run: (g, p) => R(scouting.toggleShortlist(g.W, p.pid)) },
  'scout.saveSearch': { label: 'Aramayı kaydet', run: (g, p) => R(scouting.saveSearch(g.W, p.name, p.filters)) },
  'scout.deleteSearch': { label: 'Aramayı sil', run: (g, p) => R(scouting.deleteSearch(g.W, p.name)) },
  // ---- training ----
  'training.setSchedule': { label: 'Antrenman programı', validate: needClub, run: (g, p) => { const r = R(training.setSchedule(g.W.clubs[me(g)], p.schedule)); if (!r.error) deleg.takeBack(g.W, 'training', 'programı değiştirdiniz'); return r; } },
  'training.setIntensity': { label: 'Antrenman yoğunluğu', validate: (g, p) => needClub(g) || (['low', 'normal', 'high'].includes(p.intensity) ? null : 'Geçersiz yoğunluk.'),
    run: (g, p) => { const t = training.ensure(g.W.clubs[me(g)]); t.intensity = p.intensity; deleg.takeBack(g.W, 'training', 'yoğunluğu değiştirdiniz'); return t; } },
  'training.setAuto': { label: 'Otomatik antrenman', validate: needClub, run: (g, p) => { const t = training.ensure(g.W.clubs[me(g)]); t.auto = !!p.auto; deleg.takeBack(g.W, 'training', 'programı değiştirdiniz'); return t; } },
  'training.setIndividual': { label: 'Bireysel antrenman', validate: needClub, run: (g, p) => { const r = R(training.setIndividual(g.W.clubs[me(g)], p.pid, p)); if (!r.error) deleg.takeBack(g.W, 'individual', 'bireysel programı değiştirdiniz'); return r; } },
  // delegation: area ∈ training | matchPrep | individual | setpieces | opposition, who ∈ 'user' | 'staff'
  'delegation.set': { label: 'Görev devri', validate: (g, p) => needClub(g) || (deleg.DELEG_AREAS.some((a) => a.id === p.area) ? null : 'Bilinmeyen alan.'),
    run: (g, p) => R(deleg.setDelegation(g.W, ctxFor(g), p.area, p.who)) },
  // ---- staff ----
  // staff market: the person answers by club/manager reputation, role limit, board wage room and wage (staff.offer)
  'staff.hire': { label: 'Personel işe al', validate: needClub, run: (g, p) => R(staff.hireForUser(g.W, ctx(g), p.personId, p.terms || {})) },
  'staff.release': { label: 'Personel çıkar', validate: needClub, run: (g, p) => R(staff.releaseForUser(g.W, ctx(g), p.personId)) },
  'staff.assign': { label: 'Çalıştırıcı görevleri', validate: needClub, run: (g, p) => { g.W.clubs[me(g)].staffAssign = p.assign || {}; return staff.areaQuality(g.W, me(g)); } },
  // ---- people management ----
  'player.talk': { label: 'Oyuncuyla görüşme', validate: (g, p) => needClub(g) || needPlayer(g, p), run: (g, p) => R(morale.talk(g.W, ctx(g), p.pid, p.topic, p.option)) },
  'promise.make': { label: 'Söz ver', validate: needClub, run: (g, p) => R(promises.make(g.W, ctx(g), me(g), p.key, p.pid ?? null, p.extra || {})) },
  'youth.promote': { label: 'A takıma al', validate: needClub, run: (g, p) => R(youth.promote(g.W, me(g), p.pid)) },
  'youth.mentor': { label: 'Ağabey ata', validate: needClub, run: (g, p) => R(youth.setMentor(g.W, me(g), p.youngId, p.seniorId)) },
  // ---- board / finance ----
  'board.meeting': { label: 'Yönetimle toplantı', validate: needClub, run: (g, p) => R(board.meeting(g.W, ctx(g), me(g), p.request)) },
  // stadium expansion / facility upgrade (career/projects.js): p = {kind:'stadium', step} | {kind:'facility', key}
  'club.project': { label: 'Yatırım talebi', validate: needClub, run: (g, p) => R(projects.request(g.W, ctx(g), me(g), p.kind, p.kind === 'stadium' ? p.step : p.key)) },
  'club.ticketPolicy': { label: 'Bilet fiyatı', validate: (g, p) => needClub(g) || (['low', 'normal', 'high', 'premium'].includes(p.policy) ? null : 'Geçersiz fiyat.'), run: (g, p) => R(projects.setTicketPolicy(g.W, me(g), p.policy)) },
  'finance.shiftBudget': { label: 'Bütçe dengesi', validate: needClub, run: (g, p) => R(board.shiftBudget(g.W, me(g), p.toWagesWeekly)) },
  // ---- jobs ----
  'job.apply': { label: 'İşe başvur', run: (g, p) => R(jobs.apply(g.W, ctx(g), p.clubId)) },
  'job.respond': { label: 'İş teklifine yanıt', run: (g, p) => R(jobs.respondOffer(g.W, ctx(g), p.offerId, !!p.accept)) },
  'job.accept': { label: 'İş teklifini kabul et', run: (g, p) => R(jobs.respondOffer(g.W, ctx(g), p.offerId, true)) },
  'job.reject': { label: 'İş teklifini reddet', run: (g, p) => R(jobs.respondOffer(g.W, ctx(g), p.offerId, false)) },
  'job.withdraw': { label: 'Başvuruyu geri çek', run: (g, p) => R(jobs.withdraw(g.W, p.clubId)) },
  // new career without a club ("Boşta başla"): p = {lic, past} from the wizard
  'job.startUnemployed': { label: 'Boşta başla', run: (g, p) => R(jobs.startUnemployed(g.W, ctx(g), p || {})) },
  // ---- press ----
  'press.open': { label: 'Basın toplantısı', run: (g, p) => R(press.conference(g.W, ctx(g), p.phase || 'pre', p.fixture || null, p.extra || {})) },
  'press.answer': { label: 'Basına yanıt', run: (g, p) => R(press.answer(g.W, ctx(g), p.q, p.a)) },
  'press.skip': { label: 'Basını gönder', run: (g) => R(press.skip(g.W, ctx(g))) },
  'teamTalk.give': { label: 'Takım konuşması', validate: (g) => needClub(g), run: (g, p) => R(teamtalk.give(g.W, ctx(g), p.stage || 'pre', p.option, p.fixture ?? null, p.extra || {})) },
};

for (const [type, def] of Object.entries(ACTIONS)) defineAction(type, def);

/** Read-only selectors (all take the World). Values are plain objects/arrays; the UI must not mutate them. */
export const sel = {
  askingPrice: (W, pid) => askingPrice(W, W.players[pid], W.me.clubId),
  interest: (W, pid, clubId = W.me.clubId) => interestIn(W, W.players[pid], W.clubs[clubId]),
  value: (W, pid) => playerValue(W, W.players[pid]),
  wageDemand: (W, pid, clubId = W.me.clubId) => wageDemand(W, W.players[pid], W.clubs[clubId]),
  deadline: (W) => W.career.deadline || null,
  window: (W, country) => transfers.windowOf(W, country || (W.me.clubId != null ? W.clubs[W.me.clubId].country : 'TR')),
  offers: (W, clubId = W.me.clubId) => transfers.offersFor(W, clubId),
  describeOffer: (W, offerId) => transfers.describeOffer(W, W.transfers.offers[offerId]),
  recentTransfers: (W, n = 50, filter = {}) => transfers.recentTransfers(W, n, filter),
  rumours: (W) => (W.transfers.rumours || []).slice(-40).reverse(),
  talk: (W, talkId) => (W.career.talks || {})[talkId] || null,
  talkPreview: (W, talkId, offer) => contracts.preview(W, talkId, offer),
  // scouting
  scouts: (W) => scouting.scouts(W),
  assignments: (W) => (W.career.scouting && W.career.scouting.assignments) || [],
  report: (W, scoutId, pid) => scouting.report(W, scoutId, pid),
  /** Stored report + live fog: at{key: n|[lo,hi]|null}, ca/pa ranges, kn, knFrom, fog{hidden,ranged,exact}. */
  reportView: (W, pid) => scouting.reportView(W, pid),
  knowledge: (W, pid) => scouting.knowledge(W, pid),
  attrRange: (W, pid, key) => scouting.attrRange(W, pid, key),
  caRange: (W, pid) => scouting.caRange(W, pid),
  paRange: (W, pid) => scouting.paRange(W, pid),
  search: (W, filters) => scouting.search(W, filters),
  presets: () => scouting.PRESETS,
  opposition: (W, oppId) => scouting.oppositionReport(W, W.me.clubId, oppId),
  // training / development / medical
  trainingWeek: (W) => training.weekForecast(W, W.me.clubId),
  trainingExplain: (key) => training.explain(key),
  devExplain: (W, pid) => explainDev(W, W.players[pid]),
  delegation: (W) => deleg.view(W),
  // tactical familiarity (per area, per player role) and training progress
  familiarity: (W, tactics = null) => famM.view(W, W.me.clubId, tactics),
  familiarityPreview: (W, patch) => famM.preview(W, W.me.clubId, patch),
  engineFamiliarity: (W, clubId, tactics = null) => famM.engineFamiliarity(W, clubId, tactics),
  roleFam: (W, pid, roleId = null) => (roleId ? famM.roleFamView(W, pid, String(roleId)) : famM.roleFamView(W, pid)),
  roleFamXI: (W) => famM.roleFamXI(W),
  trainingProgress: (W, range = '4w') => progressM.trainingProgress(W, range),
  playerProgress: (W, pid) => progressM.playerProgress(W, pid),
  medical: (W, pid) => injuries.medical(W, W.players[pid], () => 0.5),
  // staff
  staffEffects: (W) => staff.effectLines(W, W.me.clubId),
  staffCandidates: (W, role) => staff.candidates(W, W.me.clubId, role),
  staffCompare: (W, personId) => staff.compare(W, W.me.clubId, personId),
  staffMarket: (W, role = null, limit = 150) => staff.marketRows(W, W.me.clubId, { role, limit }),
  staffOffer: (W, personId, terms = {}) => staff.offer(W, W.me.clubId, personId, terms),
  staffRoom: (W) => staff.staffRoom(W, W.clubs[W.me.clubId]),
  // ability / potential stars relative to the viewer club (default: the user's club); lists: starsMany
  stars: (W, pid, viewerClubId = W.me.clubId) => starsM.starsFor(W, pid, viewerClubId),
  starsMany: (W, ids, viewerClubId = W.me.clubId) => starsM.starsMany(W, ids, viewerClubId),
  // supporters
  fanFeed: (W, n = 20) => fans.feed(W, n),
  // squad & people
  dressingRoom: (W) => dynamics.dressingRoom(W, W.me.clubId),
  hierarchy: (W) => dynamics.hierarchy(W, W.me.clubId),
  suggestXI: (W) => dynamics.suggestXI(W, W.me.clubId),
  happiness: (W, pid) => morale.happiness(W, W.players[pid]),
  talkOptions: (W, pid, topic) => morale.talkOptions(W, pid, topic),
  talkTopics: (W, pid) => morale.talkTopics(W, pid),
  promises: (W) => promises.list(W, W.me.clubId),
  promiseCatalogue: () => promises.catalogue(),
  // board / finance / jobs
  board: (W) => board.panel(W, W.me.clubId),
  finance: (W, clubId = W.me.clubId) => finance.summary(W, clubId),
  forecast: (W, clubId = W.me.clubId) => finance.forecast(W, clubId),
  vacancies: (W) => jobs.vacancies(W),
  jobChance: (W, clubId) => jobs.userChance(W, clubId),
  jobOffers: (W) => (W.career.jobOffers || []).filter((o) => o.status === 'open'),
  managerProfile: (W) => jobs.profile(W),
  teamModifiers: (W, clubId) => dynamics.teamModifiers(W, clubId),
  teamTalkOptions: (W, stage = 'pre', fixture = null, extra = {}) => { const o = teamtalk.options(W, stage, fixture, extra); if (o) delete o.ctx; return o; },
  press: (W) => W.career.press || null,
  jobLinks: (W) => (W.career.userLinks || []).slice(-20),
  unemployed: (W) => jobs.unemployedView(W),
  jobMarket: (W, o = {}) => jobs.jobMarket(W, o),
  startReputation: (lic, past) => jobs.startRep(lic, past),
};

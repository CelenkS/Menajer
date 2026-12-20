// Menajer 26 — club building projects: stadium expansion and facility upgrades (training, youth, recruitment,
// junior coaching). The manager asks, the board decides on its confidence and the club's money, the club pays a deposit
// and then weekly instalments while the work runs; a stand being rebuilt is closed (fewer seats to sell).
// When the work ends the new capacity / facility level is in place (feeding attendance, development and youth intake)
// and the news reports it.
// State: club.projects = [{id, kind:'stadium'|'facility', key, from, to, add, cost, paid, start, end, weeks, closed}]
// club.projectsDone = [{kind, key, from, to, end, cost}] (history, last 12).
import { clamp, money, addDays, daysBetween, dow, eur } from './util.js';
import { clubWealth } from './config.js';
import { init as initFinance, debit } from './finance.js';
import { mail, news } from './events.js';

export const FAC_KEYS = ['train', 'youth', 'recruit', 'juniorCoaching'];
export const FAC_TR = { train: 'Antrenman tesisleri', youth: 'Altyapı tesisleri', recruit: 'Altyapı gözlem ağı', juniorCoaching: 'Altyapı antrenörlüğü' };
const FAC_DONE = { train: 'antrenman tesisleri', youth: 'altyapı tesisleri', recruit: 'altyapı gözlem ağı', juniorCoaching: 'altyapı antrenörlüğü' };
export const MAX_SEATS = 90000;
const DEPOSIT = 0.35;

const wealthOf = (W, club) => Math.min(8, Math.max(0.02, clubWealth(W, club)));

/** Expansion steps for a stadium: [{step, add, cost, weeks, closed}] (pure). */
export function stadiumOptions(W, club) {
  const seats = (club.stadium && club.stadium.seats) || 10000;
  const steps = [2000, 5000, 10000, 20000].filter((a) => (a <= 5000 || seats >= a) && seats + a <= MAX_SEATS);
  const perSeat = (900 + 1800 * Math.sqrt(wealthOf(W, club))) * (club.stadium && club.stadium.owned === false ? 1.25 : 1);
  return steps.map((add, i) => ({
    step: i, add, cost: money(add * perSeat),
    weeks: Math.round(8 + add / 1000 * 2),
    closed: Math.round(Math.min(seats * 0.25, add * 0.6) / 100) * 100,
  }));
}
/** Upgrade of one facility by one level: {key, from, to, cost, weeks} or null at the top (pure). */
export function facilityOption(W, club, key) {
  const lv = (club.facilities && club.facilities[key]) || 10;
  if (lv >= 20) return null;
  const scale = key === 'train' ? 1 : key === 'youth' ? 0.85 : 0.6;
  return { key, from: lv, to: lv + 1, cost: money(Math.pow(lv, 2) * 60000 * Math.sqrt(wealthOf(W, club)) * scale + 150000), weeks: 6 + Math.round(lv / 2) };
}

/** Board's answer without changing anything: {ok, reason, limit}. limit = most the board will commit now. */
export function boardCheck(W, club, kind, cost) {
  const f = initFinance(W, club);
  const conf = (club.board && club.board.confidence) ?? 60;
  const rev = (f.model && f.model.revenue) || 1e7;
  const limit = Math.max(0, f.balance) + rev * (kind === 'stadium' ? 0.3 : 0.12) - ((f.loan && f.loan.principal) || 0) * 0.2;
  const busy = (club.projects || []).filter((p) => p.kind === kind).length;
  if (busy && kind === 'stadium') return { ok: false, reason: 'Stadyumda zaten bir inşaat sürüyor.', limit };
  if (busy >= 2) return { ok: false, reason: 'Aynı anda en fazla iki tesis projesi yürütülebilir.', limit };
  if (conf < (kind === 'stadium' ? 45 : 35)) return { ok: false, reason: 'Yönetim sana bu büyüklükte bir yatırımı emanet edecek kadar güvenmiyor. Önce sonuç bekliyor.', limit };
  if (f.balance - cost * DEPOSIT < -0.05 * rev) return { ok: false, reason: `Kasada peşinatı (${eur(cost * DEPOSIT)}) karşılayacak para yok.`, limit };
  if (cost > limit) return { ok: false, reason: `Yönetim şu an en fazla ${eur(limit)} tutarında bir yatırıma onay verebilir.`, limit };
  return { ok: true, reason: null, limit };
}

/**
 * Ask the board for a project. kind 'stadium' (step = index in stadiumOptions) or 'facility' (key = FAC_KEYS).
 * @returns {{ok:boolean, msg:string, project?:any}}
 */
export function request(W, ctx, clubId, kind, keyOrStep) {
  const club = W.clubs[clubId]; if (!club) return { ok: false, msg: 'Kulüp yok.' };
  club.projects = club.projects || [];
  let p = null;
  if (kind === 'stadium') {
    const o = stadiumOptions(W, club)[+keyOrStep];
    if (!o) return { ok: false, msg: 'Bu genişleme mümkün değil.' };
    p = { kind, key: 'seats', from: club.stadium.seats, to: club.stadium.seats + o.add, add: o.add, cost: o.cost, weeks: o.weeks, closed: o.closed };
  } else if (kind === 'facility') {
    if (!FAC_KEYS.includes(keyOrStep)) return { ok: false, msg: 'Bilinmeyen tesis.' };
    if (club.projects.some((x) => x.kind === 'facility' && x.key === keyOrStep)) return { ok: false, msg: `${FAC_TR[keyOrStep]} için iş zaten sürüyor.` };
    const o = facilityOption(W, club, keyOrStep);
    if (!o) return { ok: false, msg: `${FAC_TR[keyOrStep]} zaten en üst düzeyde.` };
    p = { kind, key: keyOrStep, from: o.from, to: o.to, cost: o.cost, weeks: o.weeks, closed: 0 };
  } else return { ok: false, msg: 'Bilinmeyen proje.' };
  const chk = boardCheck(W, club, kind, p.cost);
  const b = club.board || (club.board = {});
  (b.hist = b.hist || []).push({ d: W.date, ev: 'project', request: `${kind}:${p.key}`, yes: chk.ok });
  if (!chk.ok) return { ok: false, msg: `Başkan: "${chk.reason}"` };
  p.id = `pr${W.date.replace(/-/g, '')}${club.projects.length}${kind[0]}`;
  p.start = W.date; p.end = addDays(W.date, p.weeks * 7);
  const dep = money(p.cost * DEPOSIT); debit(club, 'facilities', dep); p.paid = dep;
  club.projects.push(p);
  if (p.closed) club.stadium.closed = (club.stadium.closed || 0) + p.closed;
  const what = kind === 'stadium' ? `stadyumun ${p.add.toLocaleString('tr-TR')} koltuk büyütülmesini` : `${FAC_DONE[p.key]} yatırımını`;
  if (W.me && W.me.clubId === clubId) {
    news(W, ctx, { kind: 'club', clubIds: [clubId], importance: kind === 'stadium' ? 2 : 1,
      title: kind === 'stadium' ? `${club.name} stadyumunu büyütüyor` : `${club.name} tesislerine yatırım yapıyor`,
      body: `Yönetim ${what} onayladı. Toplam maliyet ${eur(p.cost)}, işin ${p.weeks} haftada bitmesi bekleniyor.${p.closed ? ` İnşaat süresince ${p.closed.toLocaleString('tr-TR')} koltuk kullanılamayacak.` : ''}` });
  }
  return { ok: true, msg: `Yönetim ${what} onayladı (${eur(p.cost)}, ${p.weeks} hafta). Peşinat ${eur(dep)} ödendi.`, project: p };
}

function finish(W, ctx, club, p) {
  if (p.kind === 'stadium') {
    club.stadium.seats = p.to; club.stadium.closed = Math.max(0, (club.stadium.closed || 0) - (p.closed || 0)); if (!club.stadium.closed) delete club.stadium.closed;
    // a bigger, newer ground draws more people; the supporters' typical crowd grows with it
    if (club.fans) club.fans.base = Math.round(Math.max(club.fans.base || 0, Math.min((club.fans.base || 0) + p.add * 0.7, p.to * 1.05)) / 100) * 100;
    if (club.fans) club.fans.mood = clamp((club.fans.mood ?? 60) + 6, 0, 100);
  } else {
    club.facilities = club.facilities || {}; club.facilities[p.key] = clamp(Math.max(club.facilities[p.key] || 10, p.to), 1, 20);
  }
  club.projectsDone = (club.projectsDone || []).concat({ kind: p.kind, key: p.key, from: p.from, to: p.to, end: W.date, cost: p.cost }).slice(-12);
  if (W.me && W.me.clubId === club.id) {
    const title = p.kind === 'stadium' ? `${club.stadium.name} artık ${p.to.toLocaleString('tr-TR')} kişilik` : `${club.name}: ${FAC_DONE[p.key]} yenilendi`;
    const body = p.kind === 'stadium'
      ? `${club.name} stadyumundaki genişleme tamamlandı. Kapasite ${p.from.toLocaleString('tr-TR')} kişiden ${p.to.toLocaleString('tr-TR')} kişiye çıktı; kapanan tribün yeniden seyirciye açıldı.`
      : `${FAC_TR[p.key]} ${p.from}/20 düzeyinden ${p.to}/20 düzeyine çıktı. ${p.key === 'train' ? 'Oyuncuların antrenmandaki gelişimi hızlanacak.' : p.key === 'youth' ? 'Altyapıdaki gençler daha hızlı gelişecek.' : 'Altyapıya gelen gençlerin kalitesi artacak.'}`;
    news(W, ctx, { kind: 'club', clubIds: [club.id], importance: p.kind === 'stadium' ? 2 : 1, title, body });
    mail(W, ctx, { from: 'Yönetim', subject: p.kind === 'stadium' ? 'Stadyum genişlemesi tamamlandı' : `${FAC_TR[p.key]} hazır`, body, kind: 'info', important: false, refs: { clubId: club.id } });
  }
}

/** Daily: weekly instalments on Mondays, then finish work that is due. Only clubs with a project do anything. */
export function daily(W, ctx) {
  for (const cid in W.clubs) {
    const club = W.clubs[cid]; const L = club.projects; if (!L || !L.length) continue;
    for (const p of L.slice()) {
      const weeksLeft = Math.max(1, Math.ceil(daysBetween(W.date, p.end) / 7));
      if (dow(W.date) === 1 && p.paid < p.cost) { const pay = Math.min(p.cost - p.paid, money((p.cost - p.paid) / weeksLeft)); if (pay > 0) { debit(club, 'facilities', pay); p.paid += pay; } }
      if (W.date >= p.end) {
        if (p.paid < p.cost) { debit(club, 'facilities', p.cost - p.paid); p.paid = p.cost; }
        club.projects.splice(club.projects.indexOf(p), 1);
        finish(W, ctx, club, p);
      }
    }
    if (!club.projects.length) delete club.projects;
  }
}

/** Selector for the club screen. */
export function view(W, clubId) {
  const club = W.clubs[clubId]; if (!club) return null;
  const f = initFinance(W, club);
  const projects = (club.projects || []).map((p) => {
    const total = Math.max(1, daysBetween(p.start, p.end)), done = clamp(daysBetween(p.start, W.date) / total, 0, 1);
    return { ...p, name: p.kind === 'stadium' ? `Stadyum: +${p.add.toLocaleString('tr-TR')} koltuk` : `${FAC_TR[p.key]}: ${p.from} → ${p.to}`, progress: done, daysLeft: Math.max(0, daysBetween(W.date, p.end)) };
  });
  const stad = stadiumOptions(W, club).map((o) => ({ ...o, check: boardCheck(W, club, 'stadium', o.cost) }));
  const fac = FAC_KEYS.map((k) => { const o = facilityOption(W, club, k); return { key: k, name: FAC_TR[k], level: (club.facilities && club.facilities[k]) || 10, option: o, busy: projects.some((p) => p.kind === 'facility' && p.key === k), check: o ? boardCheck(W, club, 'facility', o.cost) : null }; });
  return { seats: club.stadium.seats, closed: club.stadium.closed || 0, stadium: club.stadium.name, owned: club.stadium.owned !== false, balance: f.balance, revenue: f.model && f.model.revenue,
    confidence: Math.round((club.board && club.board.confidence) ?? 60), ticketPolicy: (club.finance && club.finance.ticketPolicy) || 'normal',
    projects, stadiumOptions: stad, facilities: fac, done: (club.projectsDone || []).slice().reverse() };
}

/** Ticket price policy (see attendance.js TICKET_POLICIES). */
export function setTicketPolicy(W, clubId, v) {
  const club = W.clubs[clubId]; if (!club) return { ok: false };
  initFinance(W, club); club.finance.ticketPolicy = v === 'normal' ? undefined : v; if (!club.finance.ticketPolicy) delete club.finance.ticketPolicy;
  return { ok: true };
}

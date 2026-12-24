// Menajer 26 — career → game event bridge (T4).
// Career code never writes UI. It emits plain events; T1's game loop decides whether "Devam" stops.
// ctx contract (passed to every processor):
//   ctx.rng()                     seeded random 0..1 (required)
//   ctx.emit?(evt)                optional sink; if missing, mail/news are pushed straight into W.inbox / W.news
// Event shapes:
//   { type:'mail', id, date, from, subject, body, kind, important, stop, refs:{playerId,clubId,offerId,...}, actions:[{id,label}] }
//   { type:'news', id, date, kind, title, body, clubIds:[], playerIds:[], importance:1..3 }
//   { type:<other>, ... } — e.g. 'transfer', 'injury', 'sacked', 'hired', 'deadline', 'youthIntake'
import { nextId } from './util.js';

/** Mail kinds that stop "Devam" (ux-review: ordinary mail must not). */
export const STOP_KINDS = new Set(['transferOffer', 'transferReply', 'termsReply', 'contractTalk', 'jobOffer', 'board', 'contractExpiry', 'deadline', 'interview', 'promiseDue', 'sackedUser', 'medical']);

export function emit(W, ctx, evt) {
  if (ctx && typeof ctx.emit === 'function') ctx.emit(evt);
  if (evt.type === 'mail') {
    W.inbox = W.inbox || [];
    if (!(ctx && ctx.emitOwnsStorage)) W.inbox.push(evt);
  } else if (evt.type === 'news') {
    W.news = W.news || [];
    const old = W.news[W.news.length - 400]; if (old && old.tx) delete old.tx; // only recent news keep their template (text/relang)
    if (!(ctx && ctx.emitOwnsStorage)) {
      W.news.push(evt);
      if (W.news.length > 1500) W.news.splice(0, W.news.length - 1500);
    }
  }
  return evt;
}

/** Mail to the human manager. Only call for the user's club / the user. */
export function mail(W, ctx, m) {
  const evt = Object.assign({ type: 'mail', id: 'm' + nextId(W, 'mail'), date: W.date, from: 'Kulüp', kind: 'info', important: false, read: false, refs: {} }, m);
  evt.stop = m.stop != null ? m.stop : STOP_KINDS.has(evt.kind);
  if (evt.stop) evt.important = true;
  // T1 mail fields (world/schema.js createMail): pri 0..3, actions, due, done
  evt.pri = evt.stop ? 2 : evt.important ? 1 : 0; evt.actions = evt.actions || []; evt.due = evt.due || null; evt.done = false;
  return emit(W, ctx, evt);
}

export function news(W, ctx, n) {
  const evt = Object.assign({ type: 'news', id: 'n' + nextId(W, 'news'), date: W.date, kind: 'general', title: '', body: '', clubIds: [], playerIds: [], importance: 1 }, n);
  // T1 news fields (createNews): cat, imp, refs, country
  evt.cat = evt.kind; evt.imp = evt.importance; evt.refs = evt.refs || [...evt.clubIds.map((id) => ({ t: 'club', id })), ...evt.playerIds.map((id) => ({ t: 'player', id }))];
  evt.country = evt.country || (evt.clubIds[0] != null && W.clubs[evt.clubIds[0]] ? W.clubs[evt.clubIds[0]].country : null);
  return emit(W, ctx, evt);
}

export function event(W, ctx, type, payload) {
  return emit(W, ctx, Object.assign({ type, date: W.date }, payload));
}

// Menajer 26 — dressing-room team talks (pre-match, half-time, full-time) with per-player reactions (T4).
// Text and reaction model come from script-tr (Script.locker): the situation key (derby, big win, late loss, trailing…)
// picks the options; each player reacts by personality (leader, young, veteran, sensitive, professional, hothead,
// ambitious, star), his own rating and morale. Effects are real and balanced:
// - player morale moves by the reaction (×0.8; a hothead can be fired up, a sensitive youngster can sink);
// - the same speech loses force when it is repeated (×1/(1 + 0.35·uses in the last 6 talks)) so there is no "always say X";
// - harmony and board/fan effects from the option's effect string;
// - match hints (aggression, focus, pressing, calm, tempo) and the talk mood are stored for the match engine (T2) in
//   W.career.talkHints[fixtureId] and exposed through dynamics.teamModifiers().talk.
import { clamp, squadOf } from './util.js';
import { S, scriptPlayer } from './text.js';
import { findFixture, matchFacts, buildCtx } from './press.js';
import { isInjured } from './injuries.js';
import { caOf, teamLevel } from './valuation.js';

function players(W, clubId, fx, stage) {
  const R = fx && fx.result;
  const side = fx && fx.home === clubId ? 'h' : 'a';
  const lvl = teamLevel(W, clubId);
  const ids = R && R.lineups && R.lineups[side] && stage !== 'pre' ? R.lineups[side] : squadOf(W, clubId).filter((p) => !isInjured(W, p)).sort((a, b) => caOf(b) - caOf(a)).slice(0, 16).map((p) => p.id);
  return ids.map((id) => W.players[id]).filter(Boolean).map((p) => Object.assign(scriptPlayer(W, p), { rating: R && R.ratings && R.ratings[p.id] ? R.ratings[p.id] / 10 : (p.form ?? null), star: caOf(p) >= lvl + 8 }));
}

/** Situation and options for the UI. extra: live score for half-time {gf, ga, redUs, redThem}. */
export function options(W, stage = 'pre', fixture = null, extra = {}) {
  if (!W.me || W.me.clubId == null) return null;
  const clubId = W.me.clubId;
  const fx = findFixture(W, clubId, stage === 'pre' ? 'pre' : 'post', fixture);
  const ctx = Object.assign(buildCtx(W, clubId, fx, {}, stage === 'ft' ? 'post' : 'pre'), stage === 'ft' && fx ? matchFacts(W, clubId, fx) : {}, extra);
  const Sc = S();
  const key = Sc.locker.state(stage, ctx);
  const list = Sc.locker.options(stage, ctx, key);
  const ps = players(W, clubId, fx, stage);
  const club = W.clubs[clubId];
  return { stage, key, fixtureId: fx ? fx.id : null, options: list, assistant: Sc.locker.assistant(ps, { captain: club.captainId ?? null }), ctx };
}

/** Give a talk. Returns {said, band, captain, reactions:[{id,name,v,anim,line}], hints}. */
export function give(W, ctx, stage, optionKey, fixture = null, extra = {}) {
  const o = options(W, stage, fixture, extra); if (!o) return { ok: false, msg: 'Kulübünüz yok.' };
  const clubId = W.me.clubId; const club = W.clubs[clubId];
  const fx = o.fixtureId != null ? W.fixtures[o.fixtureId] : null;
  const ps = players(W, clubId, fx, stage);
  const r = S().locker.talk(stage, o.key, optionKey, o.ctx, ps, { captain: club.captainId ?? null, rng: ctx.rng });
  if (!r) return { ok: false, msg: 'Geçersiz seçenek.' };
  // repetition fades the effect
  const log = (W.career.talkLog = W.career.talkLog || []);
  const uses = log.slice(-6).filter((x) => x === r.k).length;
  const decay = 1 / (1 + 0.35 * uses);
  log.push(r.k); if (log.length > 12) log.shift();
  for (const x of r.reactions) {
    const p = W.players[x.id]; if (!p) continue;
    x.v = Math.round(x.v * decay);
    p.morale = clamp((p.morale ?? 60) + x.v * 0.8, 0, 100);
  }
  const e = r.e || {};
  club.dyn = club.dyn || {};
  if (e.harmony) club.dyn.harmonyShock = (club.dyn.harmonyShock || 0) + e.harmony * decay;
  if (e.team) for (const p of squadOf(W, clubId)) if (!r.reactions.some((x) => x.id === p.id)) p.morale = clamp((p.morale ?? 60) + e.team * 0.4 * decay, 0, 100);
  if (e.board && club.board) club.board.confidence = clamp(club.board.confidence + e.board * 0.5, 0, 100);
  if (e.fans && club.fans) club.fans.mood = clamp(club.fans.mood + e.fans * 0.5, 0, 100);
  const hints = { stage, k: r.k, mood: Math.round(r.mood * decay * 10) / 10, m: r.m || null, rest: r.rest, work: r.work, date: W.date };
  if (o.fixtureId != null) { W.career.talkHints = W.career.talkHints || {}; W.career.talkHints[o.fixtureId] = hints; const ks = Object.keys(W.career.talkHints); if (ks.length > 8) delete W.career.talkHints[ks[0]]; }
  return { ok: true, said: r.said, band: r.band, captain: r.captain, reactions: r.reactions.map((x) => ({ id: x.id, name: x.name, v: x.v, anim: x.anim, line: x.line, traits: x.traits })), hints, repeated: uses };
}

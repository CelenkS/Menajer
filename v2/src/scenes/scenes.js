// Cinematic scenes for the UI: dressing room (pre-match / half-time / full-time), negotiation office, new-signing reveal.
// Thin ES-module wrapper over the technical-art runtime (runtime.js → globalThis.MScenes). Plates and atlases live in
// assets/scenes (rendered in-house); kits are tinted with the club colours at runtime.
//
//   const ctl = await mountScene(el, 'dressing', { colors, phase:'pre'|'half'|'full', mood:'focused', names:['ARDA', …] });
//   ctl.setMood('fired' | 'focused' | 'dejected' | 'celebrate');
//   const o = await mountScene(el, 'office', { colors });  o.outcome('deal' | 'fail');
//   await mountScene(el, 'signing', { colors, names:['EMRE KAYA'], number:10, kicker:'Yeni transfer', subline:'…' });
//   ctl.stop();  // always, when the view closes
import './runtime.js';

const M = () => /** @type {any} */ (globalThis).MScenes;
const PHASE = { pre: 'pre', half: 'half', ht: 'half', full: 'full', ft: 'full', post: 'full' };

/** Mood for a talk outcome: {phase, talk:'good'|'ok'|'bad', gf, ga}. */
export const moodFor = (o) => M().moodFor({ ...o, phase: PHASE[o.phase] || 'pre' });

/**
 * @param {HTMLElement} el container (width set by CSS; height follows at 16:9)
 * @param {'dressing'|'office'|'signing'} name
 * @param {{colors?:string[], phase?:string, mood?:string, state?:string, names?:string[], number?:number, kicker?:string, subline?:string, res?:'hi'|'lo'}} [o]
 */
export function mountScene(el, name, o = {}) {
  return M().playScene(el, name, {
    clubColors: o.colors || ['#34474C', '#D5DFDC'], phase: PHASE[o.phase] || 'pre', mood: o.mood, state: o.state,
    playerNames: o.names, number: o.number, subline: o.subline, kicker: o.kicker, res: o.res,
  });
}

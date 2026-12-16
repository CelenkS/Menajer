// Cinematic scenes for the UI: dressing room (pre-match / half-time / full-time), negotiation office, new-signing reveal.
// Thin ES-module wrapper over the technical-art runtime (runtime.js → globalThis.MScenes). Plates and atlases live in
// assets/scenes (rendered in-house); kits are tinted with the club colours at runtime.
//
//   const ctl = await mountScene(el, 'dressing', { club, colors, phase:'pre'|'half'|'full', mood:'focused', names:['ARDA', …] });
//   (club: the club object; its crest is drawn on the dressing-room wall plaque. Without it a shield in `colors` is used.)
//   ctl.setMood('fired' | 'focused' | 'dejected' | 'celebrate');
//   const o = await mountScene(el, 'office', { colors });  o.outcome('deal' | 'fail');
//   await mountScene(el, 'signing', { colors, names:['EMRE KAYA'], number:10, kicker:'Yeni transfer', subline:'…' });
//   const p = await mountScene(el, 'press', { club, colors, state:'talk' });  p.setState('tense' | 'calm' | 'talk');
//   ctl.stop();  // always, when the view closes
import './runtime.js';
import { crest } from '../ui/ds/ui.js';
import { crestBitmap } from '../render/crestbmp.js';

const M = () => /** @type {any} */ (globalThis).MScenes;
const PHASE = { pre: 'pre', half: 'half', ht: 'half', full: 'full', ft: 'full', post: 'full' };

/** Mood for a talk outcome: {phase, talk:'good'|'ok'|'bad', gf, ga}. */
export const moodFor = (o) => M().moodFor({ ...o, phase: PHASE[o.phase] || 'pre' });

/**
 * @param {HTMLElement} el container (width set by CSS; height follows at 16:9)
 * @param {'dressing'|'office'|'signing'|'press'} name
 * @param {{club?:any, colors?:string[], phase?:string, mood?:string, state?:string, names?:string[], number?:number, kicker?:string, subline?:string, res?:'hi'|'lo'}} [o]
 */
export function mountScene(el, name, o = {}) {
  let crestSvg;
  if (o.club) { try { crestSvg = new XMLSerializer().serializeToString(crest(o.club, 256)); } catch { crestSvg = undefined; } }
  return M().playScene(el, name, {
    crestSvg, crestBitmap, clubColors: o.colors || o.club?.colors || ['#34474C', '#D5DFDC'], phase: PHASE[o.phase] || 'pre', mood: o.mood, state: o.state,
    playerNames: o.names, number: o.number, subline: o.subline, kicker: o.kicker, res: o.res,
  });
}

/** Whether a scene's art is installed (the press room has not shipped yet). @param {string} name */
export const hasScene = async (name) => { try { return !!(await M().hasScene?.(name)); } catch { return false; } };

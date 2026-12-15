/**
 * Music: small procedural score (original, generated with Web Audio; no recordings, no licences needed).
 * Separate on/off and volume from SFX: localStorage menajer2_music_on / menajer2_music_vol.
 * Moods: 'menu' (calm pad + pulse), 'prematch' (build), 'anthem' (short club sting before kick-off), 'none'.
 * During a live match the match screen calls duck(true) so only the stadium is heard.
 * @module audio/music
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const LS = (k, d) => { try { const v = localStorage.getItem('menajer2_' + k); return v == null ? d : v; } catch (e) { return d; } };
const LSset = (k, v) => { try { localStorage.setItem('menajer2_' + k, String(v)); } catch (e) { /* private mode */ } };

// D dorian-ish progression (i - IV - VII - v), voiced for a pad
const PROG = [[50, 57, 62, 65, 69], [55, 59, 62, 67, 71], [48, 55, 60, 64, 67], [57, 60, 64, 69, 72]];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Pure: notes of the bar index for a mood (exported for tests). */
export function barNotes(mood, i) { const ch = PROG[i % PROG.length]; return mood === 'prematch' ? ch.map((n) => n + 2) : ch; }

const M = { on: LS('music_on', '1') !== '0', vol: clamp(parseFloat(LS('music_vol', '0.5')) || 0.5, 0, 1), ac: null, out: null, mood: 'none', timer: 0, bar: 0, next: 0, ducked: false };

function ensure() {
  if (M.ac || typeof window === 'undefined') return M.ac;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try { M.ac = new AC(); } catch (e) { return null; }
  M.out = M.ac.createGain(); M.out.gain.value = 0; M.out.connect(M.ac.destination);
  const g = () => { if (M.ac && M.ac.state === 'suspended') M.ac.resume(); };
  document.addEventListener('pointerdown', g, true); document.addEventListener('keydown', g, true);
  return M.ac;
}
function level() { return M.on && M.mood !== 'none' ? M.vol * (M.ducked ? 0.12 : 0.55) : 0; }
function apply() { if (M.out) M.out.gain.setTargetAtTime(level(), M.ac.currentTime, 0.6); }
function voice(t, f, dur, type, peak, cut) {
  const ac = M.ac; const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 8;
  const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(0.8, dur * 0.3)); g.gain.setValueAtTime(peak, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(fl); fl.connect(g); g.connect(M.out); o.start(t); o.stop(t + dur + 0.05);
}
function schedule() {
  const ac = M.ac; if (!ac || M.mood === 'none') return;
  while (M.next < ac.currentTime + 1.5) {
    const t = Math.max(M.next, ac.currentTime + 0.05); const bpm = M.mood === 'menu' ? 84 : 100; const beat = 60 / bpm; const bar = beat * 4;
    const ch = barNotes(M.mood, M.bar);
    for (const n of ch) voice(t, mtof(n), bar * 1.02, 'sawtooth', 0.022, 900 + (M.mood === 'prematch' ? 700 : 0));
    voice(t, mtof(ch[0] - 12), bar, 'triangle', 0.06, 400);
    for (let b = 0; b < 4; b++) { const tt = t + b * beat; voice(tt, mtof(ch[(b + M.bar) % ch.length] + 12), beat * 0.45, 'triangle', 0.025, 2400); }
    if (M.mood === 'prematch') for (let b = 0; b < 8; b++) { const tt = t + b * beat / 2; voice(tt, 55, 0.12, 'sine', b % 2 ? 0.05 : 0.12, 200); }
    M.bar++; M.next = t + bar;
  }
}
/** Start/replace the music mood. */
export function play(mood) {
  M.mood = mood || 'none'; if (!M.on || M.mood === 'none') { apply(); return; }
  if (!ensure()) return; if (!M.timer) M.timer = setInterval(schedule, 400); M.next = M.ac.currentTime + 0.1; schedule(); apply();
}
/** Short sting (club anthem placeholder) then silence. */
export function sting() { if (!M.on || !ensure()) return; const t = M.ac.currentTime + 0.05; M.out.gain.setTargetAtTime(M.vol * 0.6, t, 0.1); [62, 66, 69, 74].forEach((n, i) => voice(t + i * 0.18, mtof(n), 1.2 - i * 0.1, 'sawtooth', 0.04, 1800)); setTimeout(() => apply(), 1600); }
export function stop() { M.mood = 'none'; apply(); if (M.timer) { clearInterval(M.timer); M.timer = 0; } }
/** Lower the music under the stadium (true while a match is live). */
export function duck(on) { M.ducked = !!on; apply(); }
export function isOn() { return M.on; }
export function volume() { return M.vol; }
export function setOn(on) { M.on = !!on; LSset('music_on', on ? '1' : '0'); if (on && M.mood !== 'none') play(M.mood); else apply(); return M.on; }
export function toggle() { return setOn(!M.on); }
export function setVolume(v) { M.vol = clamp(v, 0, 1); LSset('music_vol', M.vol); apply(); }

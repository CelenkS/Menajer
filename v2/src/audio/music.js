/**
 * Music: a small original score made live with Web Audio (no recordings, nothing licensed).
 *  - 'menu': calm and unobtrusive: a warm electric-piano pad (Imaj7 – vi7 – IVmaj7 – Vsus), soft bass, a sparse
 *    pentatonic melody that changes every phrase; ~72 bpm, through a gentle reverb.
 *  - 'prematch': the same harmony a tone higher, a steady pulse and eighth-note arpeggio (match day build-up).
 *  - anthem(club): the club's own short anthem (≈ 14 s): a brass march generated from the club's name, so every club
 *    has a different but always the same tune; timpani, snare roll and a cymbal on the last chord.
 * Separate on/off and volume from SFX: localStorage menajer2_music_on / menajer2_music_vol (the settings screen and the
 * in-match button both end here). Browsers allow sound only after a user gesture: until then a requested mood waits and
 * starts on the first tap or key press. During a live match the match screen calls duck(true): the score stops
 * (the stadium is the music there); the anthem is not ducked.
 * @module audio/music
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const LS = (k, d) => { try { const v = localStorage.getItem('menajer2_' + k); return v == null ? d : v; } catch (e) { return d; } };
const LSset = (k, v) => { try { localStorage.setItem('menajer2_' + k, String(v)); } catch (e) { /* private mode */ } };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// C: Cmaj7 – Am7 – Fmaj7 – Gsus4 (voiced around middle C); bass = first note − 12
const PROG = [[48, 55, 59, 64, 67], [45, 52, 55, 60, 64], [41, 52, 57, 60, 64], [43, 50, 55, 60, 62]];
const PENTA = [0, 2, 4, 7, 9];

/** Pure: notes of the bar index for a mood (exported for tests). */
export function barNotes(mood, i) { const ch = PROG[((i % PROG.length) + PROG.length) % PROG.length]; return mood === 'prematch' ? ch.map((n) => n + 2) : ch; }

/** Small deterministic RNG (mulberry32). */
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const strHash = (s) => { let x = 2166136261; for (const c of String(s || '')) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };

/** Pure: one menu phrase (4 bars × 8 eighths) of melody notes (null = rest), from the phrase index. */
export function phraseMelody(phrase, mood = 'menu') {
  const r = rngOf(9001 + phrase * 7919); const out = []; let deg = 2 + Math.floor(r() * 3);
  for (let bar = 0; bar < 4; bar++) {
    const ch = barNotes(mood, bar);
    for (let e = 0; e < 8; e++) {
      const play = e === 0 ? r() < 0.6 : e % 2 === 0 ? r() < 0.45 : r() < 0.15;
      if (!play) { out.push(null); continue; }
      deg = clamp(deg + (r() < 0.5 ? -1 : 1) * (r() < 0.75 ? 1 : 2), 0, 9);
      let n = 67 + Math.floor(deg / 5) * 12 + PENTA[deg % 5] + (mood === 'prematch' ? 2 : 0);
      if (e === 0) { const tones = ch.slice(1).map((x) => x + 12).concat(ch.slice(1).map((x) => x + 24)); n = tones.reduce((b, x) => (Math.abs(x - n) < Math.abs(b - n) ? x : b), tones[0]); }
      out.push(n);
    }
  }
  return out;
}

/**
 * Pure: the club anthem from a seed text (club name): {bpm, key, bars:[{chord:[midi], notes:[[midi, beats], ...]}]}.
 * 6 bars of 4/4: I – IV – V – I – (IV V) – I. The melody moves mostly by step, lands on chord tones on the beat and
 * ends on the tonic.
 */
export function anthemScore(seedText) {
  const r = rngOf(strHash(seedText) || 1);
  const key = 55 + Math.floor(r() * 6);                       // G..C (comfortable brass register)
  const bpm = 100 + Math.floor(r() * 16);
  const MAJ = [0, 2, 4, 5, 7, 9, 11];
  const dm = (d) => Math.floor(d / 7) * 12 + MAJ[((d % 7) + 7) % 7];   // scale degree → semitones
  const plan = [0, r() < 0.5 ? 3 : 5, 4, 0, 3, 0];             // I – IV|vi – V – I – IV – I (degree of each bar's root)
  const rhythms = [[1, 1, 1, 1], [1.5, 0.5, 1, 1], [1, 0.5, 0.5, 2], [2, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 1, 1]];
  let deg = r() < 0.5 ? 4 : 7;                                 // start on the 5th or the octave
  let fin = 7;
  const bars = plan.map((root, b) => {
    const last = b === plan.length - 1;
    const rh = last ? [3, 1] : b === 4 ? [1, 1, 1, 1] : rhythms[Math.floor(r() * rhythms.length)];
    const tones = [0, 2, 4].map((k) => root + k); const near = tones.concat(tones.map((x) => x + 7), tones.map((x) => x - 7));
    const notes = rh.map((len, i) => {
      if (last) deg = fin;
      else if (i === 0) deg = near.filter((x) => x >= 2 && x <= 11).reduce((bst, x) => (Math.abs(x - deg) < Math.abs(bst - deg) ? x : bst), 7);
      else { const st = (r() < 0.55 ? -1 : 1) * (r() < 0.8 ? 1 : 2); deg = deg + st < 2 || deg + st > 11 ? deg - st : deg + st; }
      if (b === 4 && i === 3) { deg = deg >= 5 ? 8 : 1; fin = deg - 1; } // 2 → 1 into the final bar
      return [key + 12 + dm(deg), len];
    });
    return { chord: tones.map((d) => key + dm(d)), notes };
  });
  return { bpm, key, bars };
}

const M = { on: LS('music_on', '1') !== '0', vol: clamp(parseFloat(LS('music_vol', '0.6')) || 0.6, 0, 1), ac: null, out: null, rv: null, dry: null, anth: null,
  mood: 'none', timer: 0, bar: 0, next: 0, ducked: false, wait: false, listeners: [], anthemUntil: 0 };

function wire() {
  const ac = M.ac;
  M.out = ac.createGain(); M.out.gain.value = 0;
  const cmp = ac.createDynamicsCompressor(); cmp.threshold.value = -18; cmp.ratio.value = 3; M.out.connect(cmp); cmp.connect(ac.destination);
  // short stereo reverb from noise (a room, not a cathedral)
  const n = Math.floor(ac.sampleRate * 2.4), b = ac.createBuffer(2, n, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  M.rv = ac.createConvolver(); M.rv.buffer = b; const rvG = ac.createGain(); rvG.gain.value = 0.32; M.rv.connect(rvG); rvG.connect(M.out);
  M.dry = ac.createGain(); M.dry.gain.value = 0.8; M.dry.connect(M.out); M.dry.connect(M.rv);
  M.anth = ac.createGain(); M.anth.gain.value = 0; M.anth.connect(cmp); const aRv = ac.createGain(); aRv.gain.value = 0.25; M.anth.connect(aRv); aRv.connect(M.rv);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!M.ac) return; if (document.hidden) M.ac.suspend?.(); else if (M.on) M.ac.resume?.(); });
}
/** AudioContext once the page has had a user gesture; until then remember the wish and start on the first gesture. */
function ensure() {
  if (M.ac) { if (M.ac.state === 'suspended' && !(typeof document !== 'undefined' && document.hidden)) M.ac.resume?.(); return M.ac; }
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
    if (!M.wait) {
      M.wait = true;
      const go = () => { document.removeEventListener('pointerdown', go, true); document.removeEventListener('keydown', go, true); M.wait = false; if (M.on && M.mood !== 'none' && !M.ducked) play(M.mood); };
      document.addEventListener('pointerdown', go, true); document.addEventListener('keydown', go, true);
    }
    return null;
  }
  try { M.ac = new AC(); } catch (e) { return null; }
  wire();
  return M.ac;
}
function level() { return M.on && M.mood !== 'none' && !M.ducked ? M.vol * 0.42 : 0; }
function apply() { if (M.out) M.out.gain.setTargetAtTime(level(), M.ac.currentTime, M.ducked || !M.on ? 0.3 : 0.9); if (M.anth) M.anth.gain.setTargetAtTime(M.on && M.ac.currentTime < M.anthemUntil ? M.vol * 0.5 : 0, M.ac.currentTime, 0.2); }

/** One soft voice: osc → lowpass → envelope → bus. */
function tone(t, f, dur, o = {}) {
  const ac = M.ac; const g = ac.createGain(); const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.cut || 1800; fl.Q.value = o.q || 0.5;
  const oscs = (o.types || ['triangle']).map((type, i) => { const x = ac.createOscillator(); x.type = type; x.frequency.value = f * (o.mult ? o.mult[i] || 1 : 1); x.detune.value = (o.det || 0) * (i % 2 ? 1 : -1); x.connect(fl); return x; });
  const a = o.a ?? 0.02, pk = o.peak ?? 0.05, rel = o.rel ?? dur * 0.6;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + a);
  if (o.decay) g.gain.setTargetAtTime(pk * (o.sus ?? 0.3), t + a, o.decay);
  g.gain.setValueAtTime(o.decay ? pk * (o.sus ?? 0.3) : pk, t + Math.max(a, dur - rel * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel);
  if (o.sweep) { fl.frequency.setValueAtTime(o.cut * 0.35, t); fl.frequency.linearRampToValueAtTime(o.cut, t + o.sweep); }
  fl.connect(g); g.connect(o.bus || M.dry);
  for (const x of oscs) { x.start(t); x.stop(t + dur + rel + 0.05); }
}
function noiseHit(t, dur, o = {}) {
  const ac = M.ac; const n = Math.floor(ac.sampleRate * Math.min(2.5, dur + 0.1)); const b = ac.createBuffer(1, n, ac.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(); s.buffer = b; const f = ac.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.value = o.f || 3000; f.Q.value = o.q || 0.8;
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.peak || 0.05, t + (o.a || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(o.bus || M.dry); s.start(t); s.stop(t + dur + 0.05);
}

function scheduleBar(t, mood, bar) {
  const pre = mood === 'prematch'; const beat = 60 / (pre ? 96 : 72); const len = beat * 4;
  const ch = barNotes(mood, bar);
  // pad: two slightly detuned triangles per note, slow swell
  for (const n of ch.slice(1)) tone(t, mtof(n), len * 1.02, { types: ['triangle', 'sine'], det: 6, cut: pre ? 2200 : 1400, a: pre ? 0.25 : 0.9, peak: 0.018, rel: 1.4 });
  // bass
  tone(t, mtof(ch[0] - 12), len * (pre ? 0.45 : 0.95), { types: ['sine'], cut: 500, a: 0.04, peak: 0.07, rel: 0.6 });
  if (pre) tone(t + beat * 2, mtof(ch[0] - 12), len * 0.45, { types: ['sine'], cut: 500, a: 0.04, peak: 0.06, rel: 0.5 });
  // melody: electric-piano-like (sine + octave partial, quick decay)
  const mel = phraseMelody(Math.floor(bar / 4), mood); const eighth = beat / 2;
  for (let e = 0; e < 8; e++) { const n = mel[(bar % 4) * 8 + e]; if (n == null) continue; const sw = e % 2 ? eighth * 0.12 : 0;
    tone(t + e * eighth + sw, mtof(n), eighth * 1.6, { types: ['sine', 'sine'], mult: [1, 2], cut: 3200, a: 0.008, peak: 0.032, decay: 0.25, sus: 0.25, rel: 0.6 }); }
  if (pre) {
    for (let e = 0; e < 8; e++) tone(t + e * eighth, mtof(ch[1 + (e % 4)] + 12), eighth * 0.8, { types: ['triangle'], cut: 2600, a: 0.005, peak: 0.014, decay: 0.08, sus: 0.2, rel: 0.15 });
    for (let b = 0; b < 4; b++) { tone(t + b * beat, 60, 0.12, { types: ['sine'], cut: 300, a: 0.002, peak: 0.12, rel: 0.12 }); noiseHit(t + b * beat + eighth, 0.06, { type: 'highpass', f: 7000, peak: 0.012 }); }
  } else if (bar % 2 === 1) noiseHit(t + beat * 3.5, 0.5, { type: 'highpass', f: 8000, peak: 0.004, a: 0.15 }); // a faint brush
  return len;
}
function schedule() {
  const ac = M.ac; if (!ac || M.mood === 'none' || M.ducked || !M.on) return;
  while (M.next < ac.currentTime + 1.6) { const t = Math.max(M.next, ac.currentTime + 0.05); M.next = t + scheduleBar(t, M.mood, M.bar); M.bar++; }
}
function startTimer() { if (!M.timer) M.timer = setInterval(schedule, 350); }
function stopTimer() { if (M.timer) { clearInterval(M.timer); M.timer = 0; } }

/** Start/replace the music mood: 'menu' | 'prematch' | 'none'. */
export function play(mood) {
  const prev = M.mood; M.mood = mood || 'none';
  if (!M.on || M.mood === 'none') { if (M.ac) apply(); stopTimer(); return; }
  if (!ensure()) return;
  if (prev !== M.mood || !M.timer) { if (prev !== M.mood) M.bar = 0; M.next = Math.max(M.next, M.ac.currentTime + 0.1); }
  if (!M.ducked) { startTimer(); schedule(); }
  apply();
}
/** The club's anthem (anthemScore) once; returns its length in seconds (0 when off or not yet allowed). */
export function anthem(seedText) {
  if (!M.on || !ensure()) return 0;
  const sc = anthemScore(seedText); const beat = 60 / sc.bpm; const t0 = M.ac.currentTime + 0.12; const bus = M.anth; let t = t0;
  noiseHit(t0, beat * 2, { type: 'bandpass', f: 2400, q: 0.6, peak: 0.05, a: beat * 1.8, bus });   // snare roll swell into the tune
  t += beat * 2;
  sc.bars.forEach((bar, bi) => {
    const last = bi === sc.bars.length - 1; const bt = t;
    tone(bt, mtof(bar.chord[0] - 12), beat * (last ? 4 : 1.8), { types: ['sine'], cut: 260, a: 0.004, peak: 0.16, rel: last ? 1.6 : 0.3, bus });   // timpani
    if (!last) tone(bt + beat * 2, mtof(bar.chord[0] - 12), beat * 1.6, { types: ['sine'], cut: 260, a: 0.004, peak: 0.1, rel: 0.3, bus });
    for (const n of bar.chord) tone(bt, mtof(n), beat * 4 * (last ? 1.4 : 0.98), { types: ['sawtooth', 'sawtooth'], det: 7, cut: 1300, sweep: 0.12, a: 0.05, peak: 0.014, rel: last ? 2 : 0.25, bus });   // brass chord
    tone(bt, mtof(bar.chord[0] - 24), beat * 4 * 0.95, { types: ['triangle'], cut: 420, a: 0.03, peak: 0.08, rel: 0.3, bus });   // tuba
    let x = bt;
    for (const [n, len] of bar.notes) { tone(x, mtof(n), beat * len * 0.94, { types: ['sawtooth', 'square'], mult: [1, 1.002], det: 4, cut: 2600, sweep: 0.06, a: 0.03, peak: 0.05, decay: 0.3, sus: 0.65, rel: last ? 1.8 : 0.12, bus }); x += beat * len; }
    if (bi % 2 === 1 && !last) for (let k = 0; k < 4; k++) noiseHit(bt + beat * (2 + k * 0.5), 0.09, { f: 2200, q: 0.7, peak: 0.03, bus });
    if (last) noiseHit(bt, 3, { type: 'highpass', f: 5000, peak: 0.05, bus });   // cymbal
    t += beat * 4;
  });
  const dur = t - t0 + 2;
  M.anthemUntil = M.ac.currentTime + dur;
  apply(); setTimeout(() => { if (M.ac) apply(); }, dur * 1000 + 300);
  return dur;
}
/** Short sting before kick-off: the opening of the club anthem. Kept for older callers. */
export function sting(seedText = 'menajer') { return anthem(seedText); }
export function stop() { M.mood = 'none'; stopTimer(); if (M.ac) apply(); }
/** Silence the score under the stadium (true while a match screen is up). The anthem is not affected. */
export function duck(on) {
  M.ducked = !!on; if (!M.ac) return;
  if (M.ducked) stopTimer(); else if (M.on && M.mood !== 'none') { M.next = Math.max(M.next, M.ac.currentTime + 0.1); startTimer(); schedule(); }
  apply();
}
export function isOn() { return M.on; }
export function volume() { return M.vol; }
export function mood() { return M.mood; }
/** Listen to on/volume changes made anywhere (settings screen, in-match button): fn({on, vol}). */
export function onChange(fn) { M.listeners.push(fn); return () => { M.listeners = M.listeners.filter((x) => x !== fn); }; }
const changed = () => { for (const f of M.listeners) try { f({ on: M.on, vol: M.vol }); } catch (e) { /* listener */ } };
export function setOn(on) {
  const v = !!on; const was = M.on; M.on = v; LSset('music_on', v ? '1' : '0');
  if (v && M.mood !== 'none') play(M.mood); else { stopTimer(); if (M.ac) apply(); }
  if (was !== v) changed(); return M.on;
}
export function toggle() { return setOn(!M.on); }
export function setVolume(v) { const nv = clamp(+v || 0, 0, 1); const was = M.vol; M.vol = nv; LSset('music_vol', nv); if (M.ac) apply(); if (was !== nv) changed(); }
export const _state = M;

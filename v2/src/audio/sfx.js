/**
 * Stadium sound: sample-based crowd engine (real CC0/CC-BY recordings in assets/audio), ported from the
 * owner-approved prototype ("gerçek tribün kayıtları"). Behaviour kept:
 *  - venue model: size by attendance (log scale), structure size by seats (reverb length/level), fill, atmosphere, derby
 *  - crowd beds crossfaded by size: amb_k (small) → amb_s → amb_o → amb_b (big), amb_d derby layer
 *  - home crowd boos its own team when doing badly (behind, late, favourite dropping points, no shots)
 *  - home/away goal reactions differ: home roar layers by size; away roar far and panned right, home end falls silent
 *  - chants (chant1..5 — chant5 is a chant, never a goal sound), away end panned right, reverb by stadium size
 * Added: post/bar clang, pass/shot kicks by power, quiet in fast-forward, separate SFX on/off + volume (menajer2_sfx_*),
 * stop() when leaving the match. Synth fallbacks keep the match audible if a file fails to load.
 * Country character (render/broadcast.js, the active broadcast profile or st.culture): overall noise, how often the ends
 * chant, and synthesised instruments drawn here in Web Audio, no new recordings: a drum section (bass drum + snare
 * pattern), air horns / trumpets, a whistling chorus at the opponents (ıslık) and rhythmic clapping. Without a profile the
 * crowd sounds exactly as before.
 * @module audio/sfx
 */
import { activeBroadcast } from '../render/broadcast.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const LS = (k, d) => { try { const v = localStorage.getItem('menajer2_' + k); return v == null ? d : v; } catch (e) { return d; } };
const LSset = (k, v) => { try { localStorage.setItem('menajer2_' + k, String(v)); } catch (e) { /* private mode */ } };

const FILES = ['amb_k', 'amb_s', 'amb_o', 'amb_b', 'amb_d', 'roar1', 'roar2', 'roar4', 'clap1', 'clap2', 'clap3', 'boo1', 'boo2', 'chant1', 'chant2', 'chant3', 'chant4', 'chant5', 'ooh1', 'ooh2', 'ooh3', 'ooh4', 'tense', 'tense2', 'wh1', 'wh2', 'kick1', 'kick2'];
const BEDS = { amb_k: 0, amb_s: 0.33, amb_o: 0.62, amb_b: 0.92 };
const CHANTS = ['chant1', 'chant2', 'chant3', 'chant4', 'chant5'];
const ROARS = ['roar1', 'roar2', 'roar4'];   // chant5 deliberately not here

/** Turkish atmosphere label for an atmosphere value 0..1 */
export const atmoText = (a) => (a >= 0.85 ? 'Cehennem gibi' : a >= 0.72 ? 'Ateşli' : a >= 0.58 ? 'Canlı' : a >= 0.45 ? 'Ilımlı' : 'Sessiz');

/**
 * Venue model (pure; exported for tests).
 * @param {{fill:number, awayFill?:number, atmo?:number, derby?:boolean}} st @param {{n?:number, seats?:number}} att @param {{fav?:number}} [ctx]
 */
export function venueModel(st, att, ctx = {}) {
  const n = Math.max(200, (att && att.n) || 8000); const V = { n };
  const cu = st.culture || null;   // broadcast atmosphere ({noise, chant, drums, horns, whistle, clap, ...}); null: neutral
  V.cul = { noise: cu ? clamp(cu.noise || 1, 0.75, 1.35) : 1, chant: cu ? clamp(cu.chant || 1, 0.5, 1.6) : 1, drums: cu ? clamp(cu.drums || 0, 0, 1) : 0, horns: cu ? clamp(cu.horns || 0, 0, 1) : 0,
    whistle: cu ? clamp(cu.whistle || 0, 0, 1) : 0, clap: cu ? clamp(cu.clap || 0, 0, 1) : 0 };
  V.fill = clamp(st.fill, 0.05, 1); V.atmo = st.atmo || 0.6; V.derby = !!st.derby;
  const seats = Math.max(n, (att && att.seats) || n);
  V.stad = clamp((Math.log10(seats) - 3) / (Math.log10(80000) - 3), 0, 1);
  V.size = clamp((Math.log10(n) - 3) / (Math.log10(80000) - 3), 0, 1);
  V.loud = clamp((0.3 + 0.7 * V.fill) * (0.3 + 0.7 * V.size) * (0.6 + 0.4 * V.atmo) * (V.derby ? 1.15 : 1) * V.cul.noise, 0.06, 1);
  const awayN = n * clamp(0.04 + (st.awayFill || 0.3) * 0.08 + (V.derby ? 0.05 : 0), 0.02, 0.15);
  V.awayLoud = clamp(Math.log10(Math.max(50, awayN)) / 4, 0.15, 0.85) * 0.75 * (0.35 + 0.65 * V.size);
  V.fav = ctx.fav || 0; V.base = 0.05 + V.atmo * 0.16 * (0.35 + V.fill * 0.65);
  V.reverbSec = 0.5 + V.stad * 2.3; V.reverbGain = 0.04 + V.stad * 0.16 + (V.stad - V.size) * 0.12;
  return V;
}
/**
 * Home-crowd displeasure (pure; exported for tests). >0.38 → booing.
 * @param {{diff:number, minute:number, fav:number, atmo:number, homeShots:number}} s
 */
export function displeasure(s) {
  let d = 0; const mn = s.minute;
  if (s.diff < 0) d = 0.32 + 0.16 * (-s.diff - 1) + (mn > 60 ? 0.18 : 0) + (mn > 80 ? 0.12 : 0);
  else if (s.diff === 0 && mn > 60 && s.fav > 6) d = 0.15 + (mn > 80 ? 0.12 : 0);
  if (mn > 35 && s.homeShots < mn / 25) d += 0.12;
  d *= (0.55 + s.atmo * 0.6) * (s.fav > 8 ? 1.3 : s.fav < -10 ? 0.55 : 1);
  return clamp(d, 0, 1.2);
}

const S = {
  on: LS('sfx_on', '1') !== '0', vol: clamp(parseFloat(LS('sfx_vol', '0.8')) || 0.8, 0, 1),
  ac: null, master: null, bus: null, bedBus: null, bedF: null, rv: null, rvG: null, B: {}, real: false, loading: null, beds: null, bt: 0,
  V: venueModel({ fill: 0.75, atmo: 0.6 }, { n: 15000 }), amb: 0, ten: 0, disp: 0, duckUntil: 0, chantH: null, riseH: null, quiet: false,
  nb: 0, nc: 0, na: 0, lastT: 0, base: 'assets/audio/', onBoo: null, nbuf: null, MV: 0.7,
};

/** Create the AudioContext (call from a user gesture) and start loading recordings. */
export function init(base) {
  if (base) S.base = base;
  if (S.ac || !S.on) return S.loading;
  // browsers refuse audio before a user gesture: wait for the first one instead of creating a muted context
  if (typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.hasBeenActive && typeof document !== 'undefined') {
    if (!S._wait) { S._wait = 1; const go = () => { document.removeEventListener('pointerdown', go, true); document.removeEventListener('keydown', go, true); S._wait = 0; init(); }; document.addEventListener('pointerdown', go, true); document.addEventListener('keydown', go, true); }
    return null;
  }
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!AC) return null;
  try { S.ac = new AC(); } catch (e) { return null; }
  const ac = S.ac;
  const cmp = ac.createDynamicsCompressor(); cmp.threshold.value = -20; cmp.knee.value = 18; cmp.ratio.value = 4; cmp.attack.value = 0.02; cmp.release.value = 0.4; cmp.connect(ac.destination); S.cmp = cmp;
  S.master = ac.createGain(); S.master.gain.value = S.MV; S.master.connect(cmp);
  S.bus = ac.createGain(); S.bus.gain.value = S.vol; S.bus.connect(S.master);
  S.rv = ac.createConvolver(); S.rvG = ac.createGain(); S.rvG.gain.value = 0.12; S.bus.connect(S.rv); S.rv.connect(S.rvG); S.rvG.connect(S.master);
  S.bedBus = ac.createGain(); S.bedBus.gain.value = 0; S.bedF = ac.createBiquadFilter(); S.bedF.type = 'lowpass'; S.bedF.frequency.value = 5000; S.bedBus.connect(S.bedF); S.bedF.connect(S.bus);
  S.nbuf = noise(ac, 3);
  applyVenue();
  S.loading = Promise.all(FILES.map(k => fetch(S.base + k + '.mp3').then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(a => decode(ac, a)).then(b => { S.B[k] = b; }).catch(() => {})))
    .then(() => { S.real = !!(S.B.amb_b && S.B.roar1); if (S.real) startBeds(); });
  if (typeof document !== 'undefined' && !S._gest) { S._gest = 1; const g = () => resume(); document.addEventListener('pointerdown', g, true); document.addEventListener('keydown', g, true); }
  return S.loading;
}
export function resume() { if (S.ac && S.ac.state === 'suspended') S.ac.resume(); }
function decode(ac, ab) { return new Promise((res, rej) => { try { const p = ac.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); } }); }
function noise(ac, sec) { const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5 + w * 0.12; } return b; }
function impulse(ac, sec) { const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); } return b; }

/**
 * Venue for this match (once, at kick-off).
 * @param {{fill:number, awayFill?:number, atmo?:number, derby?:boolean}} st @param {{n:number, seats:number}} att @param {{fav?:number}} [ctx]
 */
export function setVenue(st, att, ctx) {
  const B = st && st.culture === undefined ? activeBroadcast() : null;
  S.V = venueModel(B && B.atmo ? Object.assign({}, st, { culture: B.atmo }) : st, att, ctx); S.disp = 0; S.nb = S.nc = S.na = 0; S.nd = 8 + Math.random() * 10; S.nk = 20 + Math.random() * 20; S.lastT = 0; if (S.ac) applyVenue();
}
function applyVenue() {
  const ac = S.ac, V = S.V; if (!ac || !S.rv) return;
  if (!S.rv.buffer || Math.abs((S.rvs || 0) - V.reverbSec) > 0.2) { S.rv.buffer = impulse(ac, V.reverbSec); S.rvs = V.reverbSec; }
  S.rvG.gain.setTargetAtTime(V.reverbGain, ac.currentTime, 0.3);
  if (S.beds) { const t = ac.currentTime, s = V.size, d = V.derby || (V.atmo > 0.82 && V.fill > 0.7);
    for (const k in BEDS) if (S.beds[k]) { const w = clamp(1 - Math.abs(s - BEDS[k]) / 0.34, 0, 1); S.beds[k].g.gain.setTargetAtTime(w * (d && k === 'amb_b' ? 0.7 : 1), t, 0.5); }
    if (S.beds.amb_d) S.beds.amb_d.g.gain.setTargetAtTime(d ? 0.7 * V.fill : 0, t, 0.5); }
}
// a bed never repeats from the same point: random offsets, 2.5 s crossfades
function bed(k) {
  const ac = S.ac, buf = S.B[k]; const g = ac.createGain(); g.gain.value = 0; g.connect(S.bedBus); const o = { g, next: ac.currentTime + 0.05 };
  o.tick = () => { const t = ac.currentTime; if (t + 1 < o.next) return; const X = 2.5, L = Math.min(buf.duration - 0.2, 12 + Math.random() * 12), off = Math.random() * Math.max(0, buf.duration - L - 0.1);
    const s = ac.createBufferSource(); s.buffer = buf; const e = ac.createGain(); const st = Math.max(t, o.next);
    e.gain.setValueAtTime(0.0001, st); e.gain.linearRampToValueAtTime(1, st + X); e.gain.setValueAtTime(1, st + L - X); e.gain.linearRampToValueAtTime(0.0001, st + L);
    s.connect(e); e.connect(g); s.start(st, off, L); o.next = st + L - X; s.onended = () => { try { e.disconnect(); } catch (er) { /* gone */ } }; };
  return o;
}
function startBeds() { if (S.beds || !S.real) return; S.beds = {}; for (const k of Object.keys(BEDS).concat('amb_d')) if (S.B[k]) S.beds[k] = bed(k); applyVenue();
  S.bt = setInterval(() => { if (!S.ac || S.ac.state !== 'running') return; for (const k in S.beds) S.beds[k].tick(); }, 400); }

/** one-shot recording: o = { g, rate, pan, delay, off, dur, lp, fi, fo } */
function play(k, o = {}) {
  const ac = S.ac, buf = S.B[k]; if (!ac || !buf || !S.on) return null;
  const t = ac.currentTime + (o.delay || 0); const s = ac.createBufferSource(); s.buffer = buf; s.playbackRate.value = o.rate || 1;
  const g = ac.createGain(); const pk = Math.max(0.0001, o.g == null ? 1 : o.g); const off = o.off || 0; const dur = Math.min(o.dur || buf.duration, (buf.duration - off) / (o.rate || 1));
  const fi = o.fi || 0.01, fo = Math.min(o.fo || 0.3, dur * 0.5);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + fi); g.gain.setValueAtTime(pk, t + Math.max(fi, dur - fo)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  let n = s; if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; }
  n.connect(g); let out = g; if (o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p; }
  out.connect(S.bus); s.start(t, off, dur + 0.05); const h = { s, g, t, dur }; s.onended = () => { try { out.disconnect(); } catch (e) { /* gone */ } }; return h;
}
function fadeOut(h, sec) { if (!h || !S.ac) return; const t = S.ac.currentTime; try { h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(h.g.gain.value, t); h.g.gain.linearRampToValueAtTime(0.0001, t + sec); h.s.stop(t + sec + 0.05); } catch (e) { /* stopped */ } }
// synth helpers (fallbacks + post clang)
function env(g, t, a, peak, hold, rel) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); }
function noiseHit(f0, f1, q, peak, a, hold, rel, type) {
  const ac = S.ac; if (!ac || !S.on) return; const t = ac.currentTime; const s = ac.createBufferSource(); s.buffer = S.nbuf; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = type || 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + a + hold * 0.7);
  const g = ac.createGain(); env(g, t, a, peak, hold, rel); s.connect(f); f.connect(g); g.connect(S.bus); s.start(t, Math.random() * 2); s.stop(t + a + hold + rel + 0.1);
}
const R = () => S.real && S.on && S.ac;

function bedLevel() {
  const ac = S.ac, V = S.V; if (!S.bedBus) return; const act = clamp((S.amb || 0) / Math.max(0.03, V.base), 0, 2.2);
  const sullen = 1 - clamp(S.disp || 0, 0, 1) * 0.25; let g = (0.1 + 0.62 * V.loud) * act * sullen * (1 + (S.ten || 0) * 0.55);
  if (ac.currentTime < S.duckUntil) g *= 0.35; if (S.quiet) g *= 0.45;
  S.bedBus.gain.setTargetAtTime(S.on ? Math.min(0.9, g) : 0, ac.currentTime, 0.8);
  S.bedF.frequency.setTargetAtTime(2600 + (S.ten || 0) * 3000 + V.size * 1500, ac.currentTime, 0.8);
}
/** crowd activity level (0..0.5) from the UI: attack position, pause, speed */
export function setAmb(v) { S.amb = v; if (S.ac) bedLevel(); }
/** tension 0..1: home side approaching the opponent's goal */
export function setTension(v) { S.ten = v; if (S.ac) bedLevel(); }
/** home end falls silent (opponent goal) */
export function duck(sec) { if (!S.ac) return; S.duckUntil = S.ac.currentTime + sec; bedLevel(); if (S.chantH) { fadeOut(S.chantH, 1.2); S.chantH = null; } setTimeout(() => S.ac && bedLevel(), sec * 1000 + 100); }
/** ball strike, power 0..1 */
export function kick(pw = 0.4) {
  if (!S.ac || !S.on || S.quiet) return;
  if (!R()) { const ac = S.ac, t = ac.currentTime, o = ac.createOscillator(); o.frequency.setValueAtTime(120 + pw * 40, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); const g = ac.createGain(); env(g, t, 0.003, 0.32 + pw * 0.25, 0.01, 0.13); o.connect(g); g.connect(S.bus); o.start(t); o.stop(t + 0.2); return; }
  play(pick(['kick1', 'kick2']), { g: 0.35 + pw * 0.55, rate: 0.9 + pw * 0.22 + Math.random() * 0.06, pan: (Math.random() - 0.5) * 0.4 });
}
/** softer touch for passes */
export function pass(pw = 0.3) { if (S.quiet) return; kick(Math.min(0.5, pw) * 0.6); }
export function net() { noiseHit(3200, 2200, 0.7, 0.22, 0.01, 0.12, 0.35, 'highpass'); setTimeout(() => noiseHit(900, 600, 0.8, 0.12, 0.02, 0.1, 0.3), 60); }
/** metallic clang for the woodwork (bar = higher, longer ring) */
export function post(bar) {
  const ac = S.ac; if (!ac || !S.on) return; const t = ac.currentTime;
  for (const [f, a, d] of bar ? [[610, 0.22, 1.1], [1490, 0.12, 0.8], [2630, 0.06, 0.5]] : [[540, 0.24, 0.9], [1320, 0.12, 0.6], [2410, 0.06, 0.35]]) {
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ac.createGain(); env(g, t, 0.002, a, 0.01, d); o.connect(g); g.connect(S.bus); o.start(t); o.stop(t + d + 0.1); }
  noiseHit(4000, 2500, 0.8, 0.14, 0.001, 0.01, 0.08, 'highpass');
}
/** crowd draws breath as a shot is struck */
export function rise(lv) {
  if (!R()) return; riseStop(); const V = S.V;
  S.riseH = V.size > 0.65 && lv > 0.55 && S.B.tense2 ? play('tense2', { g: (0.25 + lv * 0.75) * (0.2 + V.loud * 0.9), off: 2 + Math.random() * 4, dur: 3, fi: 0.7, fo: 0.4 })
    : play('tense', { g: (0.25 + lv * 0.75) * (0.25 + V.loud * 0.9), off: 0.4, dur: 2.6, fi: 0.6, fo: 0.4, rate: 0.96 + V.size * 0.06 });
}
export function riseStop() { if (S.riseH) { fadeOut(S.riseH, 0.25); S.riseH = null; } }
/** home goal: one short cheer in a small ground, layered roars in a big one */
export function roar(big) {
  if (!R()) { noiseHit(420, 900, 0.35, big ? 0.85 : 0.65, 0.25, big ? 3 : 2, 3.6); return; }
  riseStop(); const V = S.V, L = V.loud * (big ? 1.2 : 1);
  if (V.size < 0.35) play('roar2', { g: 0.2 + L * 0.9, fi: 0.04, dur: 8 + V.size * 10, fo: 3, lp: 4000 + V.size * 5000 });
  else { play('roar1', { g: 0.25 + L * 1.05, fi: 0.04, dur: 9 + V.size * 9, fo: 3, lp: 3500 + V.size * 6000 }); play('roar2', { g: (0.15 + L * 0.6) * V.size, delay: 0.18, rate: 0.97, fi: 0.2, dur: 12, fo: 3, pan: -0.25 }); }
  if (V.size > 0.6 && S.B.roar4) play('roar4', { g: (0.2 + L * 0.8) * V.size, delay: 0.1, fi: 0.05, fo: 3, pan: 0.25 });
  setTimeout(() => clap(5, 0.4), 6500);
  if (Math.random() < 0.35 + V.atmo * 0.5) setTimeout(() => chant(0, 0.8), 9000 + Math.random() * 4000);
  if (V.cul.horns > 0.3) setTimeout(() => horns(3, 1), 1200);
  if (V.cul.drums > 0.3) setTimeout(() => drums(4, 1.1), 3500);
}
/** away end (right, distant) */
export function awayRoar() { if (!R()) return; const V = S.V; play(pick(['roar2', 'roar1']), { g: 0.08 + V.awayLoud * 0.55, pan: 0.75, lp: 1500, rate: 1.04, fi: 0.08, dur: 7, fo: 2.5 }); if (Math.random() < 0.5) setTimeout(() => chant(1, 0.7), 6000); }
export function ooh(lv = 0.5) { if (!R()) return; riseStop(); const V = S.V; const k = lv > 0.6 ? pick(['ooh1', 'ooh3', 'ooh4']) : pick(['ooh2', 'ooh3']);
  play(k, { g: (0.3 + lv * 0.7) * (0.2 + V.loud), off: k === 'ooh1' ? 1.2 : 0, dur: k === 'ooh4' ? 8 : 0, fo: 1.5, rate: 0.97 + Math.random() * 0.06 }); if (lv > 0.35) setTimeout(() => clap(2.2, 0.22), 1800); }
export function groan() { if (!R()) return; riseStop(); play('ooh2', { g: 0.25 + S.V.loud * 0.6, rate: 0.9 }); }
export function relief() { if (!R()) return; riseStop(); play('ooh3', { g: 0.15 + S.V.loud * 0.35, rate: 0.95 }); setTimeout(() => clap(1.8, 0.2), 700); }
export function clap(dur = 2, peak = 0.3) { if (!R()) return; const V = S.V; const k = V.size < 0.35 ? 'clap2' : V.size < 0.6 ? 'clap1' : pick(['clap1', 'clap3']); const b = S.B[k] || S.B.clap1; if (!b) return;
  const d = Math.min(b.duration - 1, dur + 0.8); play(k, { g: peak * 2.2 * (0.25 + V.loud * 0.9), off: Math.random() * Math.max(0, b.duration - d - 0.5), dur: d, fi: 0.25, fo: Math.min(1.5, d * 0.4) }); }
/** home crowd booing (intensity by displeasure) */
export function boo(lv = 0.7) { if (!R()) return; const V = S.V; lv = clamp(lv, 0.2, 1); play(pick(['boo1', 'boo2']), { g: (0.2 + V.loud * 0.9) * (0.4 + lv * 0.6), off: Math.random() * 6, dur: 3.5 + lv * 4, fi: 0.5, fo: 1.5, pan: -0.15, rate: 0.97 + Math.random() * 0.05 }); }
export function whistle(n = 1, long = false) {
  if (!S.ac || !S.on) return;
  if (!R()) { let t = S.ac.currentTime + 0.05; for (let i = 0; i < n; i++) { const d = long && i === n - 1 ? 1.1 : 0.32; const o = S.ac.createOscillator(); o.frequency.value = 2950; const g = S.ac.createGain(); env(g, t, 0.02, 0.09, d, 0.06); o.connect(g); g.connect(S.bus); o.start(t); o.stop(t + d + 0.12); t += d + 0.16; } return; }
  let d = 0.05; for (let i = 0; i < n; i++) { const L = long && i === n - 1; play(L ? 'wh2' : 'wh1', { g: 0.5, delay: d, dur: L ? 1.6 : 0.5, fo: 0.08 }); d += L ? 1.7 : 0.62; }
}
/**
 * Pre-match ceremony sound: 'start' (lights up: a rising murmur, then the home end starts a chant), 'walk' (the teams
 * come out: a roar and applause), 'end' (back to the match bed). No anthems: crowd recordings only.
 * @param {'start'|'walk'|'end'} stage
 */
export function ceremony(stage) {
  if (!S.ac) return;
  if (stage === 'start') { S.amb = 0.08; bedLevel(); rise(0.85); setTimeout(() => chant(0, 1), 1600); if (S.V.cul.drums > 0.3) setTimeout(() => drums(6, 1), 900); }
  else if (stage === 'walk') { if (S.chantH) { fadeOut(S.chantH, 2); S.chantH = null; } roar(false); setTimeout(() => clap(6, 0.5), 900); if (S.V.cul.horns > 0.3) setTimeout(() => horns(4, 1), 600); if (S.V.cul.whistle > 0.6) setTimeout(() => whistles(0.6), 2600); }
  else { riseStop(); S.amb = 0.14; bedLevel(); }
}
// ---- country instruments (synthesised; only with a broadcast profile that has them) ----
function tone(type, f0, f1, t, a, peak, hold, rel, pan, dest) {
  const ac = S.ac; const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + a + hold * 0.8);
  const g = ac.createGain(); env(g, t, a, peak, hold, rel); let n = g; o.connect(g);
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); n = p; }
  n.connect(dest || S.bus); o.start(t); o.stop(t + a + hold + rel + 0.05);
}
function thump(t, peak, pan) { tone('sine', 110, 48, t, 0.004, peak, 0.02, 0.22, pan); }
function snap(t, peak, pan) { // snare / clap: a short band-passed noise burst
  const ac = S.ac; const s = ac.createBufferSource(); s.buffer = S.nbuf; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800 + Math.random() * 600; f.Q.value = 0.9;
  const g = ac.createGain(); env(g, t, 0.002, peak, 0.01, 0.09); s.connect(f); f.connect(g); let n = g; if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); n = p; } n.connect(S.bus); s.start(t, Math.random() * 2); s.stop(t + 0.15);
}
/** Drum section behind the home end: a bar-based pattern for `bars` bars (lvl 0..1). */
export function drums(bars = 4, lvl = 1) {
  if (!S.ac || !S.on || S.quiet) return; const V = S.V; const pk = (0.05 + V.loud * 0.22) * clamp(lvl, 0, 1.2) * (0.4 + V.cul.drums * 0.6); if (pk < 0.02) return;
  const t0 = S.ac.currentTime + 0.05; const beat = 0.34 + Math.random() * 0.08; const pat = pick([[1, 0, 1, 0, 1, 0, 1, 1], [1, 0, 0, 1, 1, 0, 1, 0], [1, 1, 0, 1, 1, 0, 1, 0]]);
  for (let b = 0; b < bars; b++) for (let i = 0; i < 8; i++) { const t = t0 + (b * 8 + i) * beat / 2; if (pat[i]) thump(t, pk, -0.3); if (i % 4 === 2) snap(t, pk * 0.35, -0.25); }
}
/** Air horns / trumpets from the stands (a few blasts). */
export function horns(n = 3, lvl = 1) {
  if (!S.ac || !S.on || S.quiet) return; const V = S.V; const pk = (0.02 + V.loud * 0.06) * clamp(lvl, 0, 1.2) * (0.4 + V.cul.horns * 0.6); if (pk < 0.01) return;
  const ac = S.ac; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(S.bus);
  let t = ac.currentTime + 0.1; const root = pick([311, 349, 392, 440]);
  for (let i = 0; i < n; i++) { const d = 0.35 + Math.random() * 0.5; const p = (Math.random() - 0.3) * 0.8; for (const m of [1, 1.26, 1.5]) tone('sawtooth', root * m, root * m * 0.985, t, 0.04, pk / 3, d, 0.18, p, lp); t += d + 0.25 + Math.random() * 0.3; }
}
/** Whistling chorus at the opponents (2–4 s): many thin, wavering tones. */
export function whistles(lvl = 0.7) {
  if (!S.ac || !S.on || S.quiet) return; const V = S.V; const k = clamp(lvl, 0, 1) * V.cul.whistle; if (k < 0.08) return;
  const ac = S.ac; const t = ac.currentTime + 0.05; const d = 1.8 + Math.random() * 2; const N = 10;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2900; bp.Q.value = 0.7; bp.connect(S.bus);
  for (let i = 0; i < N; i++) { const st = t + Math.random() * 0.4; const f = 2200 + Math.random() * 1500; const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, st);
    o.frequency.linearRampToValueAtTime(f * (0.96 + Math.random() * 0.1), st + d * 0.6); o.frequency.linearRampToValueAtTime(f * (0.9 + Math.random() * 0.06), st + d);
    const g = ac.createGain(); env(g, st, 0.25, (0.004 + V.loud * 0.012) * k, d - 0.4, 0.3); o.connect(g); g.connect(bp); o.start(st); o.stop(st + d + 0.1); }
}
/** Rhythmic clapping led from the stands (clap-clap-clap … for a few bars). */
export function clapRhythm(bars = 3) {
  if (!S.ac || !S.on || S.quiet) return; const V = S.V; const pk = (0.04 + V.loud * 0.16) * (0.4 + V.cul.clap * 0.6); const t0 = S.ac.currentTime + 0.05; const beat = 0.42;
  for (let b = 0; b < bars; b++) for (const i of [0, 1, 2]) for (let k = 0; k < 4; k++) snap(t0 + (b * 4 + i) * beat + Math.random() * 0.03, pk / 2.5, -0.4 + k * 0.25);
}

/** Recording aid: a MediaStream of the mixed output (null before the audio context exists). */
export function captureStream() { if (!S.ac || !S.cmp || !S.ac.createMediaStreamDestination) return null; const d = S.ac.createMediaStreamDestination(); S.cmp.connect(d); return d.stream; }
/** chant: side 0 home (left-centre), 1 away (right, filtered) */
export function chant(side = 0, lvl = 1) {
  if (!R() || S.chantH || S.quiet) return; const V = S.V; const k = pick(CHANTS); const b = S.B[k]; if (!b) return; const d = Math.min(b.duration - 0.5, 9 + Math.random() * 8);
  const g = side === 0 ? (0.12 + V.loud * 0.6) * lvl : (0.05 + V.awayLoud * 0.35) * lvl;
  S.chantH = play(k, { g, off: Math.random() * Math.max(0, b.duration - d - 0.3), dur: d, fi: 1.5, fo: 2.5, pan: side === 0 ? -0.2 : 0.75, lp: side === 0 ? 2500 + V.size * 6000 : 1600 });
  if (side === 0 && V.cul.drums > 0.45 && Math.random() < V.cul.drums) drums(Math.max(2, Math.round(d / 1.5)), 0.7 * lvl);
  setTimeout(() => { S.chantH = null; }, d * 1000);
}

/**
 * Every ~250 ms while live: crowd mood, booing own team, chants.
 * @param {{playing:boolean, live:boolean, fast:boolean, score:number[], minute:number, homeShots:number}} x
 */
export function update(x) {
  if (!R() || !x) return; const V = S.V, now = performance.now();
  S.quiet = !!x.fast;
  if (!x.playing || !x.live || x.fast) { S.lastT = now; bedLevel(); return; }
  const dt = S.lastT ? Math.min(1, (now - S.lastT) / 1000) : 0; S.lastT = now;
  const diff = x.score[0] - x.score[1];
  S.disp = displeasure({ diff, minute: x.minute, fav: V.fav, atmo: V.atmo, homeShots: x.homeShots });
  S.nb -= dt; S.nc -= dt; S.na -= dt; S.nd = (S.nd || 0) - dt; S.nk = (S.nk || 0) - dt; const cu = V.cul;
  if (S.disp > 0.38 && S.nb <= 0) { S.nb = (22 + Math.random() * 30) / S.disp; boo(S.disp); if (S.chantH && Math.random() < 0.7) { fadeOut(S.chantH, 1.5); S.chantH = null; } if (S.onBoo) try { S.onBoo(S.disp); } catch (e) { /* ui */ } }
  else if (S.nb <= 0) S.nb = 20;
  if (S.nc <= 0) { S.nc = (35 + Math.random() * 45) / cu.chant; if (S.disp < 0.2 && (diff > 0 || Math.random() < V.atmo * V.fill)) chant(0, diff > 0 ? 1 : 0.75); }
  if (cu.drums > 0.15 && S.nd <= 0) { S.nd = (30 + Math.random() * 40) / (0.4 + cu.drums); if (S.disp < 0.5) drums(3 + Math.floor(Math.random() * 4), 0.6 + V.atmo * 0.4); }
  if (cu.clap > 0.65 && S.nk <= 0) { S.nk = 45 + Math.random() * 50; if (S.disp < 0.3) clapRhythm(3); }
  if (S.na <= 0) { S.na = 40 + Math.random() * 40; if (diff < 0 || Math.random() < 0.25) chant(1, diff < 0 ? 1 : 0.6); }
  bedLevel();
}

/**
 * Map an engine event to sound (port of the approved reactions). ctx: { home:0 side index of the home team,
 *  score:[h,a], minute, quiet (fast-forward/replay), derby, attMood (fans mood 0..1) }.
 * Returns the crowd-visual reaction key for render/crowd.js (or null).
 */
export function onEvent(e, ctx) {
  if (!S.ac || !S.on) return null;
  const home = e.side != null ? e.side === 0 : null; const hg = ctx.score[0], ag = ctx.score[1];
  if (e.type === 'goal') {
    net();
    if (home) { roar((hg - ag <= 1 && ctx.minute > 75) || ctx.derby); return 'goal'; }
    groan(); duck(5); awayRoar(); setTimeout(() => clap(1.5, 0.1), 2600); if (hg < ag && ctx.attMood < 0.2) setTimeout(() => boo(), 3200); return 'awayGoal';
  }
  if (ctx.quiet) return null;
  switch (e.type) {
    case 'pass': pass(e.kind === 'long' || e.kind === 'cross' ? 0.5 : 0.25); return null;
    case 'shot': kick(e.header ? 0.2 : 0.4 + Math.min(0.6, e.power != null ? e.power * 0.6 : e.xg || 0.2)); if (home) rise(Math.min(1, 0.25 + (e.xg || 0) * 1.6)); return home ? 'chance' : null;
    case 'post': { post(!!e.bar); const sd = e.side != null ? e.side : ctx.sideOf ? ctx.sideOf(e.by) : 0; if (sd === 0) ooh(0.8); else relief(); return sd === 0 ? 'miss' : null; }
    case 'save': case 'miss': {
      const shooterHome = e.type === 'save' ? e.side === 1 : e.side === 0; const lv = Math.min(1, (e.xg || 0) * 2.5 + (e.hard ? 0.3 : 0));
      if (shooterHome) { if (lv > 0.25) { ooh(lv); return 'miss'; } riseStop(); if (e.type === 'save') clap(1.2, 0.15); return null; }
      if (lv > 0.4) { relief(); return null; } if (e.type === 'save') clap(1.6, 0.22); return null;
    }
    case 'card': whistle(1); if (e.side === 1) setTimeout(() => clap(1.2, 0.2), 300); else { if (S.V.cul.whistle > 0.5) setTimeout(() => whistles(0.9), 300); if (Math.random() < 0.6) { setTimeout(() => boo(), 400); return 'boo'; } } return null;
    case 'foul': whistle(1); if (e.side === 0 && S.V.cul.whistle > 0.6 && Math.random() < S.V.cul.whistle * 0.35) setTimeout(() => whistles(0.6), 500); return null;
    case 'offside': whistle(1); return null;   // the flag goes up, the referee blows
    case 'penalty': whistle(1, true); if (e.side === 1) { setTimeout(() => boo(), 600); if (S.V.cul.whistle > 0.4) setTimeout(() => whistles(1), 1400); return 'boo'; } setTimeout(() => ooh(0.3), 500); return 'chance';
    case 'penkick': if (e.scored) { net(); if (e.side === 0) roar(false); else { groan(); awayRoar(); } } else if (e.side === 1) roar(false); else groan(); return e.scored === (e.side === 0) ? 'goal' : 'miss';
    case 'injury': whistle(1); return null;
    case 'whistle': if (e.k === 'start') { whistle(1, true); return 'kickoff'; } if (e.k === 'ht') { whistle(2, true); setTimeout(() => clap(2.5, 0.3), 900); } if (e.k === 'ft') { whistle(3, true); setTimeout(() => { if (hg > ag) { clap(4, 0.45); roar(false); } else if (hg < ag && ctx.attMood < 0.3) boo(0.8); else clap(2.5, 0.25); }, 900); } return null;
    case 'tackle': if (e.slide) kick(0.15); return null;
    case 'header': kick(0.2); return null;
    case 'throwin': case 'restart': return null;
    default: return null;
  }
}

/** quiet mode (≥4× or skipping): no kicks/chants, bed lowered */
export function setQuiet(q) { S.quiet = !!q; if (S.ac) bedLevel(); }
export function isOn() { return S.on; }
export function volume() { return S.vol; }
export function setOn(on) { S.on = !!on; LSset('sfx_on', on ? '1' : '0'); if (on) { init(); resume(); if (S.bus) S.bus.gain.setTargetAtTime(S.vol, S.ac.currentTime, 0.1); } else stop(); return S.on; }
export function toggle() { return setOn(!S.on); }
export function setVolume(v) { S.vol = clamp(v, 0, 1); LSset('sfx_vol', S.vol); if (S.bus) S.bus.gain.setTargetAtTime(S.vol, S.ac.currentTime, 0.1); }
export function setOnBoo(fn) { S.onBoo = fn; }
/** Silence everything (leaving the match, skipping to the end). Context kept for the next match. */
export function stop() {
  if (!S.ac) return; const t = S.ac.currentTime;
  if (S.bedBus) S.bedBus.gain.setTargetAtTime(0, t, 0.3); riseStop(); if (S.chantH) { fadeOut(S.chantH, 0.5); S.chantH = null; }
  S.amb = 0; S.ten = 0;
}
/** Release the AudioContext completely. */
export function dispose() { stop(); if (S.bt) clearInterval(S.bt); S.bt = 0; S.beds = null; if (S.ac) { try { S.ac.close(); } catch (e) { /* closed */ } } S.ac = null; S.loading = null; S.real = false; S.B = {}; }
export const _state = S;

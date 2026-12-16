// Probe: how long each restart takes on tape and whether players walk into place (renderer-side check).
// node tests/render/restart-probe.mjs [seed] [minutes]
import { createMatch } from '../../src/match/engine.js';
import { wrapEngine } from '../../src/render/adapter.js';
import { createTape } from '../../src/render/tape.js';
import { HOME, AWAY } from '../fixtures/teams.js';
const seed = +(process.argv[2] || 4), mins = +(process.argv[3] || 30);
const w = wrapEngine(createMatch({ home: HOME, away: AWAY, seed, pauseAtBreaks: true }), { home: HOME, away: AWAY });
const S = w.state; const tape = createTape(100000); const TICK = 0.1; const evs = [];
w.on && w.on((e) => evs.push(e));
let n = 0; while (S.phase !== 'ht' && S.phase !== 'ft' && n++ < mins * 600) { w.step(TICK); tape.push(S); }
const all = w.events || evs; const F = tape.frames;
const rs = all.filter((e) => e.type === 'restart');
const by = {}; for (const e of rs) {
  const i0 = F.findIndex((f) => f.t >= e.t); if (i0 < 0) continue;
  // dead time: from the event until the ball moves > 1 m from where it lay
  let j = i0; const b0 = F[i0].ball; while (j < F.length - 1 && Math.hypot(F[j].ball[0] - b0[0], F[j].ball[1] - b0[1]) < 1) j++;
  const dead = F[j].t - F[i0].t;
  // walking into place: seconds during the dead time with any player moving > 2 m/s
  let walk = 0; for (let k = i0 + 1; k <= j; k++) { const a = F[k - 1], b = F[k]; let mx = 0; for (let q = 0; q < b.ids.length; q++) { const ia = a.ids.indexOf(b.ids[q]); if (ia < 0) continue; const d = Math.hypot(b.P[q * 3] - a.P[ia * 3], b.P[q * 3 + 1] - a.P[ia * 3 + 1]) / TICK; if (d < 25) mx = Math.max(mx, d); } if (mx > 2) walk += TICK; }
  (by[e.kind] = by[e.kind] || []).push({ dead: +dead.toFixed(1), walk: +walk.toFixed(1) });
}
for (const [k, v] of Object.entries(by)) { const avg = (f) => (v.reduce((s, x) => s + x[f], 0) / v.length).toFixed(1); console.log(k.padEnd(9), 'n', String(v.length).padStart(3), 'dead avg', avg('dead'), 'max', Math.max(...v.map((x) => x.dead)), ' walking avg', avg('walk')); }
// on screen, through the director: wall seconds each dead ball is shown, at 1x / 2x / 4x
import { createDirector } from '../../src/render/highlights.js';
for (const sp of [1, 2, 4]) {
  const w2 = wrapEngine(createMatch({ home: HOME, away: AWAY, seed, pauseAtBreaks: true }), { home: HOME, away: AWAY });
  const D = createDirector(w2, { mode: 'full', speed: sp }); const per = {}; let cur = null, wall = 0, n2 = 0;
  while (D.state === 'live' && D.ph < mins * 60 && n2++ < 400000) {
    D.update(1 / 60); wall += 1 / 60; const f = D.frame; const dead = f && f.phase === 'restart' ? (f.restart && f.restart.kind) : null;
    if (dead && !cur) cur = { k: dead, w0: wall }; else if (!dead && cur) { (per[cur.k] = per[cur.k] || []).push(wall - cur.w0); cur = null; }
  }
  console.log(`${sp}x on screen:`, Object.entries(per).map(([k, v]) => `${k} avg ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}s max ${Math.max(...v).toFixed(1)}s`).join(' | '), ' cuts', D.deadCuts || 0);
}

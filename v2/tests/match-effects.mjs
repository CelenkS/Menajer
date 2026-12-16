// Instruction-effects harness: each variant vs the default tactic on level-matched teams,
// common random seeds, both venues. Prints a delta table (variant minus mirror baseline).
// Usage: node tests/match-effects.mjs [N per variant=40] [workers=4] [filter]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
const SELF = fileURLToPath(import.meta.url);

export const VARIANTS = {
  base: {},
  'mentality 1': { mentality: 1 }, 'mentality 2': { mentality: 2 }, 'mentality 4': { mentality: 4 }, 'mentality 5': { mentality: 5 },
  'tempo 1': { tempo: 1 }, 'tempo 3': { tempo: 3 }, 'width 1': { width: 1 }, 'width 3': { width: 3 },
  'direct 1': { direct: 1 }, 'direct 3': { direct: 3 }, 'engage 1': { engage: 1 }, 'engage 3': { engage: 3 },
  'line 1': { line: 1 }, 'line 3': { line: 3 }, 'press 1': { press: 1 }, 'press 3': { press: 3 }, 'dwidth 1': { dwidth: 1 }, 'dwidth 3': { dwidth: 3 },
  counter: { counter: true }, cpress: { cpress: true }, playOut: { playOut: true }, 'cross 0': { cross: 0 }, 'cross 2': { cross: 2 },
  'crossType low': { crossType: 'low' }, 'crossType high': { crossType: 'high' }, trap: { trap: true }, 'tackle 1': { tackle: 1 }, 'tackle 3': { tackle: 3 },
  'marking man': { marking: 'man' }, 'shoot 0': { shoot: 0 }, 'shoot 2': { shoot: 2 }, 'dribble 0': { dribble: 0 }, 'dribble 2': { dribble: 2 }, 'waste 2 (when leading)': { waste: 2 },
  'focus left': { focus: 'left' },
  'x press3 1presser': { press: 3, _p: { pressers: 1 } },
  'x press3 rate1': { press: 3, _p: { pressRate: 1 } },
  'x press3 dist2': { press: 3, _p: { pressDist: 3.5 } },
  'style: tiki-taka': { formation: '4-3-3', direct: 1, tempo: 2, press: 3, engage: 3, line: 3, cpress: true, playOut: true, cross: 0, width: 3 },
  'style: gegenpress': { formation: '4-2-3-1', press: 3, engage: 3, line: 3, cpress: true, tempo: 3, tackle: 3 },
  'style: low block counter': { formation: '4-4-2', mentality: 2, direct: 3, counter: true, engage: 1, line: 1, press: 1, tempo: 3 },
  'style: park the bus': { formation: '5-4-1', mentality: 1, engage: 1, line: 1, press: 1, counter: true, waste: 2, dwidth: 1 },
  'style: wing play': { formation: '4-4-2', width: 3, cross: 2, crossType: 'high' },
  'style: all-out attack': { formation: '4-3-3', mentality: 5, tempo: 3, line: 3, engage: 3, press: 3 },
  // round 3: detailed instructions
  'passStyle feet': { passStyle: 'feet' }, 'passStyle space': { passStyle: 'space' }, workBox: { workBox: true }, 'overlap both': { overlapL: 1, overlapR: 1 }, 'underlap both': { overlapL: -1, overlapR: -1 },
  'crossType whipped': { crossType: 'whipped' }, 'focus centre': { focus: 'centre' }, 'focus right': { focus: 'right' }, 'creative 1': { creative: 1 }, 'creative 3': { creative: 3 }, earlyCross: { earlyCross: true },
  'distTo cbs': { distTo: 'cbs' }, 'distTo targetman': { distTo: 'targetman' }, 'gkDist long': { gkDist: 'long' }, 'gkSpeed quick': { gkSpeed: 'quick' }, 'gkSpeed slow': { gkSpeed: 'slow' },
  'trigger 1': { trigger: 1 }, 'trigger 3': { trigger: 3 }, preventShort: { preventShort: true }, 'force outside': { force: 'outside' }, 'force inside': { force: 'inside' },
  'stepUp 1': { stepUp: 1 }, 'stepUp 3': { stepUp: 3 }, tightMark: { tightMark: true }, 'man + tight': { marking: 'man', tightMark: true },
  'opp: press+tight ST': { opp: { ST: { press: 1, tight: 1, tackle: 1, foot: 1 } } },
  'x all-in direct': { passStyle: 'space', direct: 3, tempo: 3, mentality: 5, earlyCross: true, creative: 3, trigger: 3, stepUp: 3, gkSpeed: 'quick' },
  'x all-in control': { passStyle: 'feet', direct: 1, tempo: 1, workBox: true, creative: 1, distTo: 'cbs', gkSpeed: 'slow', stepUp: 1, trigger: 1 },
  // ── IP/OOP roles (design note ip-oop-roles §7 phase E). '_v2' = v2 default roles (no legacy adj); '_roles' = {slot: [ip, oop]}
  'v2 base': { _v2: true },
  ...Object.fromEntries([
    ['DL', 'i_ofb'], ['DR', 'i_ifb'], ['DL', 'i_sfb'], ['DL+DR', 'i_wb'], ['DML', 'i_hb'], ['DML', 'i_dlp'], ['DMR', 'i_reg'], ['AMC', 'i_ss'], ['AMC', 'i_fr'],
    ['AML', 'i_if'], ['AML', 'i_iw'], ['AML', 'i_wp'], ['AML', 'i_hw'], ['ST', 'i_af'], ['ST', 'i_p'], ['ST', 'i_tm'], ['ST', 'i_f9'], ['ST', 'i_cf'], ['ST', 'i_dlf'],
    ['DCL', 'i_bpd'], ['DCL', 'i_ccb'], ['GK', 'i_gkb'],
  ].map(([sl, r]) => [`ip ${sl} ${r}`, { _v2: true, _roles: Object.fromEntries(sl.split('+').map((x) => [x, [r]])) }])),
  ...Object.fromEntries([
    ['DCL', 'o_cbs'], ['DCL', 'o_cbc'], ['DL', 'o_fbp'], ['DL', 'o_fbn'], ['DML', 'o_bwm'], ['DML', 'o_trk'], ['DMR', 'o_wcv'], ['AML', 'o_wpr'], ['AML', 'o_whi'],
    ['AMC', 'o_amp'], ['AMC', 'o_amh'], ['ST', 'o_stp'], ['ST', 'o_sts'], ['ST', 'o_std'], ['GK', 'o_gks'],
  ].map(([sl, r]) => [`oop ${sl} ${r}`, { _v2: true, _roles: { [sl]: [null, r] } }])),
  'shape IP 3-2-5': { _v2: true, ipFormation: '3-2-5' }, 'shape IP 3-2-4-1': { _v2: true, ipFormation: '3-2-4-1' }, 'shape IP 4-2-2-2': { _v2: true, ipFormation: '4-2-2-2' },
  'preset pozisyon': { _preset: 'pozisyon' }, 'preset bekler-iceride': { _preset: 'bekler-iceride' }, 'preset onde-pres': { _preset: 'onde-pres' }, 'preset kanat': { _preset: 'kanat' },
  'preset blok-kontra': { _preset: 'blok-kontra' }, 'preset uclu': { _preset: 'uclu' },
  'stack 7 forward': { _v2: true, formation: '4-3-3', _roles: { DL: ['i_ofb'], DR: ['i_ofb'], MCL: ['i_box'], MCR: ['i_box'], AML: ['i_if'], AMR: ['i_if'], ST: ['i_af'] } },
  'stack 3 stay-up': { _v2: true, formation: '4-3-3', _roles: { AML: [null, 'o_whi'], AMR: [null, 'o_whi'], ST: [null, 'o_sth'] } },
  'stack forvetsiz': { _v2: true, _roles: { ST: ['i_f9'], AMC: ['i_ss'], AML: ['i_hw'], AMR: ['i_hw'] } },
  'stack pres yigini': { _v2: true, formation: '4-3-3', _roles: { ST: [null, 'o_stp'], AML: [null, 'o_wpr'], AMR: [null, 'o_wpr'], MCL: [null, 'o_bwm'], MCR: [null, 'o_bwm'], DM: [null, 'o_amh'] } },
  'stack flip 5-4-1/2-3-5': { _v2: true, formation: '5-4-1', ipFormation: '2-3-5' },
  // lane conflicts (§3B.8): A (conflict) and B (control), same seeds
  'lane K1 A w+ofb': { _v2: true, _roles: { AML: ['i_w'], DL: ['i_ofb'] } }, 'lane K1 B w+ufb': { _v2: true, _roles: { AML: ['i_w'], DL: ['i_ufb'] } },
  'lane K2 A if+ifb': { _v2: true, _roles: { AML: ['i_if'], DL: ['i_ifb'] } }, 'lane K2 B if+ofb': { _v2: true, _roles: { AML: ['i_if'], DL: ['i_ofb'] } },
  'lane K2b A both': { _v2: true, _roles: { AML: ['i_if'], DL: ['i_ifb'], AMR: ['i_if'], DR: ['i_ifb'] } }, 'lane K2b B both': { _v2: true, _roles: { AML: ['i_if'], DL: ['i_ofb'], AMR: ['i_if'], DR: ['i_ofb'] } },
  'lane K3 A f9+ap': { _v2: true, _roles: { ST: ['i_f9'], AMC: ['i_ap'] } }, 'lane K3 B f9+ss': { _v2: true, _roles: { ST: ['i_f9'], AMC: ['i_ss'] } },
  'lane K4 A f9+dlf': { _v2: true, formation: '4-4-2', _roles: { STL: ['i_f9'], STR: ['i_dlf'] } }, 'lane K4 B f9+af': { _v2: true, formation: '4-4-2', _roles: { STL: ['i_f9'], STR: ['i_af'] } },
  'lane K5 A tm+iw': { _v2: true, _roles: { ST: ['i_tm'], AML: ['i_iw'], AMR: ['i_iw'] } }, 'lane K5 B af+iw': { _v2: true, _roles: { ST: ['i_af'], AML: ['i_iw'], AMR: ['i_iw'] } },
  'lane K6 A ofb both': { _v2: true, formation: '4-3-3', _roles: { DL: ['i_ofb'], DR: ['i_ofb'], AML: ['i_if'], AMR: ['i_if'] } }, 'lane K6 B ofb+sfb': { _v2: true, formation: '4-3-3', _roles: { DL: ['i_ofb'], DR: ['i_sfb'], AML: ['i_if'], AMR: ['i_if'] } },
  'lane K7 A K2+focus': { _v2: true, focus: 'left', _roles: { AML: ['i_if'], DL: ['i_ifb'] } },
  'lane S1 A w+ufb': { _v2: true, _roles: { AML: ['i_w'], DL: ['i_ufb'] } }, 'lane S1 B w+sfb': { _v2: true, _roles: { AML: ['i_w'], DL: ['i_sfb'] } },
  'lane S2 A if+ofb': { _v2: true, _roles: { AML: ['i_if'], DL: ['i_ofb'] } }, 'lane S2 B if+sfb': { _v2: true, _roles: { AML: ['i_if'], DL: ['i_sfb'] } },
  'lane S3 A f9+if2': { _v2: true, _roles: { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_if'] } }, 'lane S3 B f9+w2': { _v2: true, _roles: { ST: ['i_f9'], AML: ['i_w'], AMR: ['i_w'] } },
  // blok-kontra decomposition (balance round)
  'bk shape only': { _v2: true, formation: '4-4-1-1', ipFormation: '4-2-3-1' }, 'bk roles no tac': { _preset: 'blok-kontra', _noTac: true },
  'bk ST sts': { _preset: 'blok-kontra', _roles: { ST: [null, 'o_sts'] } }, 'bk AMC amp': { _preset: 'blok-kontra', _roles: { AMC: [null, 'o_amp'] } },
  'bk scr>mz': { _preset: 'blok-kontra', _roles: { MCL: [null, 'o_mz'], MCR: [null, 'o_mz'] } }, 'bk wtr>whi': { _preset: 'blok-kontra', _roles: { ML: [null, 'o_whi'], MR: [null, 'o_whi'] } },
  'bk t line2': { _preset: 'blok-kontra', line: 2 }, 'bk t direct2': { _preset: 'blok-kontra', direct: 2 }, 'bk t engage2': { _preset: 'blok-kontra', engage: 2 },
  'bk t nocounter': { _preset: 'blok-kontra', counter: false },
  'bk c1 line2+mz': { _preset: 'blok-kontra', line: 2, _roles: { MCR: [null, 'o_mz'] } }, 'bk c2 line1+mz2': { _preset: 'blok-kontra', _roles: { MCL: [null, 'o_mz'], MCR: [null, 'o_mz'] } },
  'bk c3 line2+mz2': { _preset: 'blok-kontra', line: 2, _roles: { MCL: [null, 'o_mz'], MCR: [null, 'o_mz'] } },
  'lane S3 C f9+if2+ofb2': { _v2: true, _roles: { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_if'], DL: ['i_ofb'], DR: ['i_ofb'] } }, 'lane S3 D f9+if2+ofbL': { _v2: true, _roles: { ST: ['i_f9'], AML: ['i_if'], AMR: ['i_if'], DL: ['i_ofb'] } },
  'lane S3 E f9+ss+if+w': { _v2: true, _roles: { ST: ['i_f9'], AMC: ['i_ss'], AML: ['i_if'], AMR: ['i_w'] } },
  // legacy low block counter decomposition (engine round 2)
  'lbc press2': { formation: '4-4-2', mentality: 2, direct: 3, counter: true, engage: 1, line: 1, press: 2, tempo: 3 },
  'lbc line2': { formation: '4-4-2', mentality: 2, direct: 3, counter: true, engage: 1, line: 2, press: 1, tempo: 3 },
  'lbc ment3': { formation: '4-4-2', mentality: 3, direct: 3, counter: true, engage: 1, line: 1, press: 1, tempo: 3 },
  'lbc tempo2': { formation: '4-4-2', mentality: 2, direct: 3, counter: true, engage: 1, line: 1, press: 1, tempo: 2 },
  'lbc direct2': { formation: '4-4-2', mentality: 2, direct: 2, counter: true, engage: 1, line: 1, press: 1, tempo: 3 },
  'fam 0.3': { _fam: 0.3 }, 'fam 0.6': { _fam: 0.6 }, 'fam 0.9': { _fam: 0.9 },
  'formation 3-5-2': { formation: '3-5-2' }, 'formation 4-4-2': { formation: '4-4-2' }, 'formation 4-3-3': { formation: '4-3-3' }, 'formation 5-3-2': { formation: '5-3-2' },
};

/** A v2 tactic: a preset, or the v2 default roles of a formation (no legacy adj), with per-slot role overrides. */
async function v2Tactic(tvar, roles = {}, preset = null, noTac = false) {
  const { normTactics, defaultTactics } = await import('../src/match/tactics.js');
  const R = await import('../src/match/roles.js');
  let t;
  if (preset) { const ps = R.presetSlots(preset); t = normTactics({ ...defaultTactics(ps.formation), ...(noTac ? {} : ps.tac), ...tvar, formation: ps.formation, ipFormation: ps.ipFormation, slots: ps.slots, ipMap: `${ps.formation}>${ps.ipFormation || ps.formation}` }); }
  else {
    const t0 = normTactics({ ...defaultTactics(tvar.formation || '4-2-3-1'), ...tvar });
    const ipDefs = R.IP_FORMATIONS[t0.ipFormation || t0.formation], oopDefs = R.FORMATIONS[t0.formation];
    t = normTactics({ ...t0, slots: t0.slots.map((u, i) => ({ slot: u.slot, ipSlot: u.ipSlot, ip: R.DEFAULT_IP[(ipDefs.find((d) => d.slot === u.ipSlot) || oopDefs[i]).g], oop: R.DEFAULT_OOP[oopDefs[i].g], pid: u.pid, pi: u.pi })) });
  }
  if (roles) t = normTactics({ ...t, slots: t.slots.map((u) => (roles[u.slot] ? { ...u, ip: roles[u.slot][0] || u.ip, oop: roles[u.slot][1] || u.oop } : u)) });
  return t;
}

async function play(job) {
  const { simulateMatch } = await import('../src/match/engine.js');
  const { normTactics, defaultTactics } = await import('../src/match/tactics.js');
  const { makeTeam } = await import('./match-fixtures.mjs');
  const { makeRng } = await import('../src/match/geom.js');
  const r = makeRng('fx' + job.i);
  const lv = 10 + r() * 4, lo = lv + (r() - 0.5) * 1.5;
  const me = makeTeam(lv, 'me' + job.i, { id: 1 }), op = makeTeam(lo, 'op' + job.i, { id: 2 });
  const { _fam, _v2, _roles, _preset, _noTac, ...tvar } = VARIANTS[job.v];
  if (_fam != null) me.familiarity = _fam; // tactical familiarity of our side only (opponent: engine default)
  const tv = _v2 || _preset ? await v2Tactic(tvar, _roles, _preset, _noTac) : normTactics({ ...defaultTactics(), ...tvar });
  const home = job.i % 2 === 0;
  const { result, match } = simulateMatch({ home: home ? me : op, away: home ? op : me, tactics: home ? { home: tv, away: defaultTactics() } : { home: defaultTactics(), away: tv }, seed: 'fx' + job.i, lite: true });
  const s = home ? 0 : 1; const S = result.stats;
  const cond = match.teams[s].xi.filter((p) => !p.off).reduce((a, p) => a + p.cond, 0) / 11;
  return { v: job.v, gf: s ? result.ag : result.hg, ga: s ? result.hg : result.ag, xf: S[s].xg, xa: S[1 - s].xg, sf: S[s].shots, sa: S[1 - s].shots, poss: S[s].poss, fouls: S[s].fouls, yel: S[s].yel + 3 * S[s].red,
    pass: S[s].passes, pacc: S[s].passOk / Math.max(1, S[s].passes), cross: S[s].crosses, off: S[1 - s].offsides, regHigh: S[s].regHigh || 0, cond, offF: S[s].offsides, thr: S[s].through, crossF: S[s].crosses,
    trans: S[s].transN ? S[s].transSum / S[s].transN : 0, kSec: Object.entries(match.teams[s].laneStats || {}).reduce((a, [k, v]) => a + (k === 'K6' ? 0 : v), 0) / 60,
    ctrA: match.events.filter((e) => e.type === 'shot' && e.side !== s && e.t - (e.chainT ?? -99) < 12 && !['corner', 'fk', 'pen', 'setpiece'].includes(e.kind)).length, pts: (s ? result.ag > result.hg : result.hg > result.ag) ? 3 : result.hg === result.ag ? 1 : 0 };
}

if (isMainThread && process.argv[1] === SELF) {
  const N = Number(process.argv[2] || 40), NW = Number(process.argv[3] || 4), filt = process.argv[4];
  const REF = process.argv.includes('--ref') ? process.argv[process.argv.indexOf('--ref') + 1] : 'base';
  const names = Object.keys(VARIANTS).filter((k) => !filt || k === REF || filt.split(',').some((f) => k.includes(f)));
  const jobs = []; for (const v of names) for (let i = 0; i < N; i++) jobs.push({ v, i });
  const out = []; let next = 0;
  await new Promise((res) => {
    let live = NW;
    for (let w = 0; w < NW; w++) {
      const wk = new Worker(SELF);
      const feed = () => { if (next < jobs.length) wk.postMessage(jobs[next++]); else { wk.terminate(); if (--live === 0) res(); } };
      wk.on('message', (r) => { out.push(r); feed(); }); wk.on('error', (e) => { console.error(e); process.exit(1); }); feed();
    }
  });
  const agg = {}; for (const r of out) { const a = agg[r.v] || (agg[r.v] = { n: 0 }); a.n++; for (const k in r) if (k !== 'v') a[k] = (a[k] || 0) + r[k]; }
  const B = agg[REF]; const m = (a, k) => a[k] / a.n;
  const keys = ['xf', 'xa', 'gf', 'ga', 'sf', 'sa', 'poss', 'pacc', 'fouls', 'yel', 'cond', 'pts'];
  console.log(`\nInstruction effects (n=${N} per variant, vs ${REF}; Δ = variant − ${REF})\n`);
  console.log('| Variant | xG for | xG agst | xGD Δ | Goals F–A | Shots F–A | Poss | Pass% | High regains | Fouls | Cards | End cond | Pts/g | Crosses | Through | Ctr shots agst | Transition s | Lane conflict min |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const v of names) {
    const a = agg[v]; if (!a) continue;
    const d = (k, f = 2) => { const x = m(a, k), b = m(B, k); return v === REF ? x.toFixed(f) : `${x.toFixed(f)} (${x - b >= 0 ? '+' : ''}${(x - b).toFixed(f)})`; };
    const xgd = m(a, 'xf') - m(a, 'xa') - (m(B, 'xf') - m(B, 'xa'));
    console.log(`| ${v} | ${d('xf')} | ${d('xa')} | ${v === REF ? (m(a, 'xf') - m(a, 'xa')).toFixed(2) : (xgd >= 0 ? '+' : '') + xgd.toFixed(2)} | ${m(a, 'gf').toFixed(2)}–${m(a, 'ga').toFixed(2)} | ${m(a, 'sf').toFixed(1)}–${m(a, 'sa').toFixed(1)} | ${d('poss', 1)} | ${(100 * m(a, 'pacc')).toFixed(1)} | ${d('regHigh', 1)} | ${d('fouls', 1)} | ${m(a, 'yel').toFixed(2)} | ${m(a, 'cond').toFixed(0)} | ${m(a, 'pts').toFixed(2)} | ${d('crossF', 1)} | ${d('thr', 1)} | ${d('ctrA', 1)} | ${d('trans', 2)} | ${m(a, 'kSec').toFixed(1)} |`);
  }
  void keys;
  if (process.argv.includes('--json')) { const fs = await import('node:fs'); fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(agg)); }
} else if (!isMainThread) parentPort.on('message', async (j) => parentPort.postMessage(await play(j)));

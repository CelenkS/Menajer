// Taktik laboratuvarı: aynı iki takım, aynı tohumlar; her seferinde TEK talimat değişir.
// Ölçülen: topa sahip olma, pas uzunluğu/isabeti, seri başına pas, PPDA, yüksek top kazanma, savunma hattı yüksekliği,
// hücum genişliği, şut sayısı/mesafesi, orta, çalım, faul, xG (atılan/yenen), kontra golleri, yorgunluk ve odak mevkinin
// (rol denemelerinde) ortalama konumu, şutu, pas alma sayısı, hava topu.
// Kullanım: node tests/tactic-lab.mjs [N=24] [workers=4] [filtre,virgülle] [--json out.json] [--log sonuclar.jsonl]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
const SELF = fileURLToPath(import.meta.url);

/** Her varyant: tactics üzerine yazılan alanlar. _v2/_roles: v2 rol düzeni ({slot:[ip,oop]}), _focus: rol ölçülecek mevki.
 * _ref: farkın ölçüldüğü varyant (varsayılan base). 'Geri çekil' (cpress false) zaten varsayılan olduğu için regroup karşı prese göre ölçülür. */
export const LAB = {
  base: {},
  'ment 1 çok savunma': { mentality: 1 }, 'ment 2': { mentality: 2 }, 'ment 4': { mentality: 4 }, 'ment 5 çok hücum': { mentality: 5 },
  'press 1': { press: 1 }, 'press 3': { press: 3 }, 'engage 1 (geri)': { engage: 1 }, 'engage 3 (önde)': { engage: 3 },
  'line 1 (derin)': { line: 1 }, 'line 3 (yüksek)': { line: 3 }, 'width 1 (dar)': { width: 1 }, 'width 3 (geniş)': { width: 3 },
  'tempo 1': { tempo: 1 }, 'tempo 3': { tempo: 3 }, 'direct 1 (kısa)': { direct: 1 }, 'direct 3 (direkt)': { direct: 3 },
  playOut: { playOut: true }, counter: { counter: true }, 'regroup (karşı prese göre)': { cpress: false, _ref: 'cpress' }, cpress: { cpress: true },
  'cross 0': { cross: 0 }, 'cross 2': { cross: 2 }, 'crossType high': { crossType: 'high' }, 'crossType low': { crossType: 'low' },
  'shoot 2 (gördüğün yerden)': { shoot: 2 }, 'workBox (kutuya kadar)': { workBox: true }, 'shoot 0': { shoot: 0 },
  'dribble 2': { dribble: 2 }, 'dribble 0': { dribble: 0 }, 'waste 2': { waste: 2 }, trap: { trap: true }, tightMark: { tightMark: true }, 'marking man': { marking: 'man' },
  'tackle 3': { tackle: 3 },
  'v2 base': { _v2: true },
  'DL+DR ofb (hücum bek)': { _v2: true, _roles: { DL: ['i_ofb'], DR: ['i_ofb'] }, _focus: 'DL' },
  'DL+DR sfb (savunan bek)': { _v2: true, _roles: { DL: ['i_sfb'], DR: ['i_sfb'] }, _focus: 'DL' },
  'DL ifb (içe kat. bek)': { _v2: true, _roles: { DL: ['i_ifb'] }, _focus: 'DL' },
  'AML iw (ters kanat)': { _v2: true, _roles: { AML: ['i_iw'] }, _focus: 'AML' },
  'AML if (içe kat. forvet)': { _v2: true, _roles: { AML: ['i_if'] }, _focus: 'AML' },
  'AML w (klasik kanat)': { _v2: true, _roles: { AML: ['i_w'] }, _focus: 'AML' },
  'ST tm (hedef forvet)': { _v2: true, _roles: { ST: ['i_tm'] }, _focus: 'ST' },
  'ST af (gizli forvet)': { _v2: true, _roles: { ST: ['i_af'] }, _focus: 'ST' },
  'ST f9 (sahte 9)': { _v2: true, _roles: { ST: ['i_f9'] }, _focus: 'ST' },
  'AMC ap (ofansif oyun kur.)': { _v2: true, _roles: { AMC: ['i_ap'] }, _focus: 'AMC' },
  'DML dlp (derin oyun kur.)': { _v2: true, _roles: { DML: ['i_dlp'] }, _focus: 'DML' },
  'DML bwm (top kazanan)': { _v2: true, _roles: { DML: [null, 'o_bwm'] }, _focus: 'DML' },
};

async function v2Tactic(tvar, roles) {
  const { normTactics, defaultTactics } = await import('../src/match/tactics.js');
  const R = await import('../src/match/roles.js');
  const t0 = normTactics({ ...defaultTactics(tvar.formation || '4-2-3-1'), ...tvar });
  const ipDefs = R.IP_FORMATIONS[t0.ipFormation || t0.formation], oopDefs = R.FORMATIONS[t0.formation];
  let t = normTactics({ ...t0, slots: t0.slots.map((u, i) => ({ slot: u.slot, ipSlot: u.ipSlot, ip: R.DEFAULT_IP[(ipDefs.find((d) => d.slot === u.ipSlot) || oopDefs[i]).g], oop: R.DEFAULT_OOP[oopDefs[i].g], pid: u.pid, pi: u.pi })) });
  if (roles) t = normTactics({ ...t, slots: t.slots.map((u) => (roles[u.slot] ? { ...u, ip: roles[u.slot][0] || u.ip, oop: roles[u.slot][1] || u.oop } : u)) });
  return t;
}

/** Bir maç oyna ve bizim tarafın (s) ölçümlerini döndür. */
export async function labMatch(name, i, variants = LAB) {
  const { createMatch } = await import('../src/match/engine.js');
  const { normTactics, defaultTactics } = await import('../src/match/tactics.js');
  const { makeTeam } = await import('./match-fixtures.mjs');
  const { makeRng } = await import('../src/match/geom.js');
  const r = makeRng('lab' + i);
  const lv = 10.5 + r() * 3, lo = lv + (r() - 0.5) * 1.5;
  const me = makeTeam(lv, 'lme' + i, { id: 1 }), op = makeTeam(lo, 'lop' + i, { id: 2 });
  const { _v2, _roles, _focus, _ref, ...tvar } = variants[name];
  const tv = _v2 ? await v2Tactic(tvar, _roles) : normTactics({ ...defaultTactics(), ...tvar });
  const opT = _v2 ? await v2Tactic({}, null) : defaultTactics();
  const home = i % 2 === 0, s = home ? 0 : 1, o = 1 - s;
  const api = createMatch({ home: home ? me : op, away: home ? op : me, tactics: home ? { home: tv, away: opT } : { home: opT, away: tv }, seed: 'lab' + i, lite: false, ...(process.env.LAB_TUNE ? { tune: JSON.parse(process.env.LAB_TUNE) } : {}) });
  const m = api.match;
  const A = { saBox: 0, pLen: 0, pN: 0, oppPassOwn: 0, defAct: 0, shotD: 0, shotN: 0, ctrG: 0, ctrS: 0, fRecv: 0, fShot: 0, fAer: 0, fDrib: 0, fCross: 0, fKey: 0 };
  let fid = null;
  const ax = (side, x) => (m.dirOf(side) > 0 ? x : 105 - x);
  m.listeners.push((e) => {
    if (e.type === 'pass' && e.side === s && e.tx != null) { A.pLen += Math.hypot(e.tx - e.x, e.ty - e.y); A.pN++; if (fid && e.to === fid && e.ok) A.fRecv++; }
    if (e.type === 'pass' && e.side === o && ax(o, e.x) < 63) A.oppPassOwn++;
    if ((e.type === 'tackle' || e.type === 'interception' || e.type === 'foul') && e.side === s && e.x != null && ax(s, e.x) > 42) A.defAct++;
    if (e.type === 'shot' && e.side === o && !e.out) A.saBox++; // conceded from inside the box
    if (e.type === 'shot' && e.side === s) {
      if (e.kind !== 'pen') { A.shotD += e.dist || 0; A.shotN++; }
      const ctr = e.t - (e.chainT ?? -99) < 12 && !['corner', 'fk', 'pen', 'setpiece'].includes(e.kind);
      if (ctr) { A.ctrS++; if (e.outcome === 'goal') A.ctrG++; }
      if (fid && e.by === fid) A.fShot++;
    }
    if (fid && e.by === fid) { if (e.type === 'aerial' && e.won) A.fAer++; if (e.type === 'dribble') A.fDrib++; if (e.type === 'cross') A.fCross++; }
  });
  // örnekleme: her saniye şekil
  const Sm = { lineOOP: 0, nO: 0, blockOOP: 0, widthIP: 0, heightIP: 0, nI: 0, fAx: 0, fY: 0, fN: 0, seq: 0 };
  let lastPoss = -1;
  let g = 0;
  while (m.phase !== 'end' && g++ < 20000) {
    api.step(1);
    if (m.phase !== 'play' && m.phase !== 'live' && m.phase !== undefined) { /* duran top/ara: yine de örnekle */ }
    const T = m.teams[s];
    if (fid == null && _focus) { const fp = T.xi.find((p) => p.sd && p.sd.slot === _focus); fid = fp ? fp.id : -1; }
    const out = T.xi.filter((p) => !p.off && !p.isGK);
    if (!out.length) continue;
    if (m.poss !== lastPoss) { if (m.poss === s) Sm.seq++; lastPoss = m.poss; }
    const axs = out.map((p) => ax(s, p.x));
    if (m.poss === o) { const srt = [...axs].sort((a, b) => a - b); Sm.lineOOP += (srt[0] + srt[1] + srt[2] + srt[3]) / 4; Sm.blockOOP += Math.max(...axs) - srt[0]; Sm.nO++; }
    else { const ys = out.map((p) => p.y); Sm.widthIP += Math.max(...ys) - Math.min(...ys); Sm.heightIP += axs.reduce((a, b) => a + b, 0) / axs.length; Sm.nI++;
      const fp = fid ? T.xi.find((p) => p.id === fid && !p.off) : null;
      if (fp) { Sm.fAx += ax(s, fp.x); const yy = m.dirOf(s) > 0 ? fp.y : 68 - fp.y; Sm.fY += Math.abs(yy - 34); Sm.fN++; } }
  }
  const res = m.result(); const S = res.stats;
  const cond = m.teams[s].xi.filter((p) => !p.off).reduce((a, p) => a + p.cond, 0) / m.teams[s].xi.filter((p) => !p.off).length;
  const gf = s ? res.ag : res.hg, ga = s ? res.hg : res.ag;
  return { v: name, gf, ga, xf: S[s].xg, xa: S[o].xg, sf: S[s].shots, sa: S[o].shots, saBox: A.saBox, poss: S[s].poss, pass: S[s].passes, pacc: S[s].passOk / Math.max(1, S[s].passes),
    pLen: A.pLen / Math.max(1, A.pN), pps: S[s].passes / Math.max(1, Sm.seq), ppda: A.oppPassOwn / Math.max(1, A.defAct), regHigh: S[s].regHigh || 0,
    line: Sm.lineOOP / Math.max(1, Sm.nO), block: Sm.blockOOP / Math.max(1, Sm.nO), width: Sm.widthIP / Math.max(1, Sm.nI), height: Sm.heightIP / Math.max(1, Sm.nI),
    shotD: A.shotD / Math.max(1, A.shotN), cross: S[s].crosses, drib: S[s].dribbles, fouls: S[s].fouls, yel: S[s].yel, red: S[s].red, ctrG: A.ctrG, ctrS: A.ctrS, cond,
    fAx: Sm.fN ? Sm.fAx / Sm.fN : 0, fY: Sm.fN ? Sm.fY / Sm.fN : 0, fRecv: A.fRecv, fShot: A.fShot, fAer: A.fAer, fDrib: A.fDrib, fCross: A.fCross,
    pts: gf > ga ? 3 : gf === ga ? 1 : 0, focus: _focus ? 1 : 0 };
}

export const COLS = [['xf', 'xG+', 2], ['xa', 'xG-', 2], ['sf', 'Şut+', 1], ['sa', 'Şut-', 1], ['saBox', 'Şut- (ceza s.)', 1], ['poss', 'Topa sah.%', 1], ['pass', 'Pas', 0], ['pacc', 'Pas%', 3], ['pLen', 'Pas boyu m', 1],
  ['pps', 'Pas/seri', 2], ['ppda', 'PPDA', 1], ['regHigh', 'Yüks. kazanma', 1], ['line', 'Sav. hattı m', 1], ['block', 'Blok boyu m', 1], ['width', 'Hücum gen. m', 1], ['height', 'Hücum yüks. m', 1],
  ['shotD', 'Şut mes. m', 1], ['cross', 'Orta', 1], ['drib', 'Çalım', 1], ['fouls', 'Faul', 1], ['yel', 'Sarı', 2], ['red', 'Kırmızı', 2], ['ctrS', 'Kontra şut', 1], ['ctrG', 'Kontra gol', 2], ['cond', 'Kondisyon', 0], ['pts', 'Puan', 2]];
export const FCOLS = [['fAx', 'Odak x', 1], ['fY', 'Odak |y-orta|', 1], ['fRecv', 'Odak pas al.', 1], ['fShot', 'Odak şut', 2], ['fAer', 'Odak hava', 2], ['fDrib', 'Odak çalım', 2], ['fCross', 'Odak orta', 2]];

export function aggregate(rows) { const agg = {}; for (const r of rows) { const a = agg[r.v] || (agg[r.v] = { n: 0 }); a.n++; for (const k in r) if (k !== 'v' && k !== 'i') a[k] = (a[k] || 0) + r[k]; } for (const a of Object.values(agg)) for (const k in a) if (k !== 'n') a[k] /= a.n; return agg; }

export async function runPool(jobs, NW, fn) {
  const out = []; let next = 0;
  await new Promise((res) => {
    let live = Math.min(NW, jobs.length) || 0; if (!live) res();
    for (let w = 0; w < Math.min(NW, jobs.length); w++) {
      const wk = new Worker(SELF);
      const feed = () => { if (next < jobs.length) wk.postMessage(jobs[next++]); else { wk.terminate(); if (--live === 0) res(); } };
      wk.on('message', (r) => { out.push(r); fn?.(r); feed(); }); wk.on('error', (e) => { console.error(e); process.exit(1); }); feed();
    }
  });
  return out;
}

if (isMainThread && process.argv[1] === SELF) {
  const N = Number(process.argv[2] || 24), NW = Number(process.argv[3] || 4), filt = process.argv[4] && !process.argv[4].startsWith('--') && process.argv[4] !== 'all' ? process.argv[4] : null;
  const names = Object.keys(LAB).filter((k) => !filt || k === 'base' || k === 'v2 base' || filt.split(',').some((f) => k.includes(f)));
  // --log f.jsonl: her maç sonucu satır satır yazılır; aynı dosyayla yeniden çalıştırınca biten maçlar atlanır (kesintiye dayanıklı)
  const fs = await import('node:fs');
  const logF = process.argv.includes('--log') ? process.argv[process.argv.indexOf('--log') + 1] : null;
  const prev = logF && fs.existsSync(logF) ? fs.readFileSync(logF, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const done = new Set(prev.map((r) => r.v + '#' + r.i));
  const jobs = []; for (let i = 0; i < N; i++) for (const v of names) if (!done.has(v + '#' + i)) jobs.push({ v, i });
  const rows = prev.filter((r) => names.includes(r.v) && r.i < N).concat(await runPool(jobs, NW, (r) => { if (logF) fs.appendFileSync(logF, JSON.stringify(r) + '\n'); }));
  const agg = aggregate(rows);
  const fmt = (x, f) => (f === 3 ? (100 * x).toFixed(1) : x.toFixed(f));
  console.log(`\nTaktik laboratuvarı (n=${N}/varyant; parantez: base'e göre fark; rol satırları 'v2 base'e göre)\n`);
  console.log('| Varyant | ' + COLS.map((c) => c[1]).join(' | ') + ' |\n|' + '---|'.repeat(COLS.length + 1));
  for (const v of names) {
    const a = agg[v]; const B = LAB[v]._ref && agg[LAB[v]._ref] ? agg[LAB[v]._ref] : LAB[v]._v2 ? agg['v2 base'] : agg.base;
    console.log(`| ${v} | ` + COLS.map(([k, , f]) => (a === B ? fmt(a[k], f) : `${fmt(a[k], f)} (${a[k] - B[k] >= 0 ? '+' : ''}${fmt(a[k] - B[k], f)})`)).join(' | ') + ' |');
  }
  const fr = names.filter((v) => LAB[v]._focus);
  if (fr.length) {
    console.log('\nRol odak ölçümleri (odak mevkideki oyuncu; hücumda ortalama x=ileri, |y-orta|=kenara uzaklık)\n');
    console.log('| Varyant | ' + FCOLS.map((c) => c[1]).join(' | ') + ' |\n|' + '---|'.repeat(FCOLS.length + 1));
    for (const v of fr) console.log(`| ${v} | ` + FCOLS.map(([k, , f]) => agg[v][k].toFixed(f)).join(' | ') + ' |');
  }
  if (process.argv.includes('--json')) { fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(agg)); }
} else if (!isMainThread) parentPort.on('message', async (j) => parentPort.postMessage({ ...(await labMatch(j.v, j.i)), i: j.i }));

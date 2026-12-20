// Matchday squad moves for the tactics screen, as pure functions over the tactics' XI and bench (no DOM, no port), so
// the list, the pitch and the menus all follow one rule set and node tests can check it. The screen writes the result
// back with one act.setTactics({ slots, bench }) call, which is what the match reads (game.engineOptions: xi + bench).

/** Substitutes allowed on the matchday bench (the port's toBench refuses a tenth). */
export const BENCH_MAX = 9;

/**
 * Where a player is: in the XI (slot index), on the bench (index) or left out of the matchday squad.
 * @param {{slots:{slot:string,pid:any}[], bench:any[]}} t @param {any} pid
 * @returns {{kind:'xi', i:number}|{kind:'bench', i:number}|{kind:'out'}}
 */
export function where(t, pid) {
  const i = t.slots.findIndex((s) => s.pid != null && s.pid === pid); if (i >= 0) return { kind: 'xi', i };
  const b = (t.bench || []).indexOf(pid); if (b >= 0) return { kind: 'bench', i: b };
  return { kind: 'out' };
}

/**
 * The XI and bench after one move. Never makes the bench longer than BENCH_MAX (a bench that is already over the
 * limit keeps its size on a swap, so the user can still swap; only adding is refused).
 *   swap  {a, b}        a and b exchange places (XI slot, bench place or out of the squad)
 *   slot  {pid, slot}   pid plays in that slot; whoever was there takes pid's old place. From out of the squad, the
 *                       starter who loses his place goes to the bench when there is room, else out of the squad.
 *   bench {pid}         pid becomes a substitute (a starter leaves his slot empty)
 *   out   {pid}         pid leaves the matchday squad (a starter leaves his slot empty)
 * @param {{slots:{slot:string,pid:any}[], bench:any[]}} t
 * @param {{kind:'swap',a:any,b:any}|{kind:'slot',pid:any,slot:string}|{kind:'bench',pid:any}|{kind:'out',pid:any}} op
 * @returns {{ok:true, pids:any[], bench:any[], moved:{pid:any, to:'xi'|'bench'|'out'}[]}|{ok:false, code:string, msg:string}}
 */
export function lineupOp(t, op) {
  const pids = t.slots.map((s) => (s.pid == null ? null : s.pid)); const bench = (t.bench || []).slice();
  const moved = [];
  const put = (pid, at) => { if (at.kind === 'xi') pids[at.i] = pid; else if (at.kind === 'bench') bench[at.i] = pid; moved.push({ pid, to: at.kind }); };
  const full = () => bench.filter((x) => x != null).length >= BENCH_MAX;
  const done = () => ({ ok: /** @type {true} */ (true), pids, bench: bench.filter((x) => x != null), moved });
  const fail = (code, msg) => ({ ok: /** @type {false} */ (false), code, msg });
  if (op.kind === 'swap') {
    if (op.a == null || op.b == null || op.a === op.b) return fail('same', 'Aynı oyuncu.');
    const la = where(t, op.a), lb = where(t, op.b);
    if (la.kind === 'out' && lb.kind === 'out') return fail('same', 'İki oyuncu da kadro dışında.');
    put(op.b, la); put(op.a, lb); // a place "out" writes nothing; it is only reported in moved
    return done();
  }
  if (op.kind === 'slot') {
    const i = t.slots.findIndex((s) => s.slot === op.slot); if (i < 0) return fail('slot', 'Mevki bulunamadı.');
    const cur = pids[i];
    if (cur === op.pid) return fail('same', 'Oyuncu zaten bu mevkide.');
    const from = where(t, op.pid);
    if (cur == null) { // empty slot: just take it
      if (from.kind === 'xi') pids[from.i] = null; else if (from.kind === 'bench') bench[from.i] = null;
      pids[i] = op.pid; moved.push({ pid: op.pid, to: 'xi' }); return done();
    }
    if (from.kind !== 'out') return lineupOp(t, { kind: 'swap', a: op.pid, b: cur });
    pids[i] = op.pid; moved.push({ pid: op.pid, to: 'xi' });
    if (!full()) { bench.push(cur); moved.push({ pid: cur, to: 'bench' }); } else moved.push({ pid: cur, to: 'out' });
    return done();
  }
  if (op.kind === 'bench') {
    const from = where(t, op.pid);
    if (from.kind === 'bench') return fail('same', 'Oyuncu zaten yedekte.');
    if (full()) return fail('full', `Yedek kulübesi dolu (${BENCH_MAX}/${BENCH_MAX}). Önce bir yedeği çıkar ya da biriyle yer değiştir.`);
    if (from.kind === 'xi') pids[from.i] = null;
    bench.push(op.pid); moved.push({ pid: op.pid, to: 'bench' }); return done();
  }
  if (op.kind === 'out') {
    const from = where(t, op.pid);
    if (from.kind === 'out') return fail('same', 'Oyuncu zaten kadro dışında.');
    if (from.kind === 'xi') pids[from.i] = null; else bench[from.i] = null;
    moved.push({ pid: op.pid, to: 'out' }); return done();
  }
  return fail('op', 'Bilinmeyen işlem.');
}

/** The setTactics patch for a successful lineupOp result. */
export const lineupPatch = (r) => ({ slots: r.pids.map((pid) => ({ pid })), bench: r.bench.slice() });

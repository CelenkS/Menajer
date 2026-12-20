// Day-by-day Devam (no DOM): runs the game one day at a time so the advance panel can show each day, with a pace
// between days. Modes: 'day' (one day), 'date' (until a chosen date), 'match' (until the next match day is played),
// 'event' (until the next key date: transfer deadline, window, international break, league start...).
// Any stop from the game (match, stopping mail, transfer offer, contract talk, deadline day, season end, onboarding)
// ends the run at once, whatever the mode; io.interrupt adds UI-side stops (deadline day screen, season review).
// The run reads ctl on every day, so the panel can change mode, target, pace, pause or cancel while it runs.

export const ADV_MODES = ['day', 'date', 'match', 'event'];
/** Milliseconds per day for each pace setting (the panel's speed control). */
export const ADV_PACE = { slow: 800, normal: 500, fast: 220, instant: 0 };
const CAP = { day: 1, match: 120, event: 60, date: 400 };

const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

/**
 * @typedef {{ mode:'day'|'date'|'match'|'event', until?:string|null, pace?:number, cancel?:boolean, paused?:Promise<any>|null }} AdvCtl
 * @typedef {{ step:() => Promise<any>|any, date:() => string, keyDay?:(date:string) => boolean, interrupt?:(r:any) => boolean,
 *   onDay?:(r:any) => void, wait?:(ms:number) => Promise<any>, now?:() => number }} AdvIO
 * @param {AdvCtl} ctl  read again before every day (the panel may change it while the run goes on)
 * @param {AdvIO} io    step() advances exactly one day (or stops earlier) and opens the next morning
 * @returns {Promise<any>} the last step's StopInfo plus { advDays, reason }: 'stop' (the game stopped), 'target', 'cancel', 'cap', 'interrupt'
 */
export async function runAdvance(ctl, io) {
  const now = io.now || (() => Date.now());
  const wait = io.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const start = io.date();
  let r = { stop: 'day', days: 0, date: start }, n = 0;
  const done = (reason) => ({ ...r, advDays: dayDiff(start, io.date()), reason });
  if (ctl.mode === 'date' && ctl.until && io.date() >= ctl.until) return done('target');
  for (;;) {
    const t0 = now();
    r = (await io.step()) || { stop: 'day', days: 0, date: io.date() };
    n++;
    io.onDay?.(r);
    if (r.stop !== 'day') return done('stop');
    if (io.interrupt?.(r)) return done('interrupt');
    if (!r.days) return done('stop');          // nothing moved: never spin
    if (ctl.cancel) return done('cancel');
    const mode = ctl.mode;
    if (mode === 'day') return done('target');
    if (mode === 'date' && (!ctl.until || io.date() >= ctl.until)) return done('target');
    if (mode === 'event' && io.keyDay?.(io.date())) return done('target');
    if (n >= (CAP[mode] || 60)) return done('cap');
    if (ctl.paused) await ctl.paused;
    if (ctl.cancel) return done('cancel');
    const left = (ctl.pace ?? ADV_PACE.normal) - (now() - t0);
    if (left > 4) await wait(left);
    if (ctl.cancel) return done('cancel');
  }
}

/** Days from a to b (b later is positive). */
export { dayDiff };

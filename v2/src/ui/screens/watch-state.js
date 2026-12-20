// Replay-viewer state (#/mac/:id/izle, gameday.js watch()). Pure: no DOM, so tests can drive it.

/**
 * Replay-viewer state for a fixture: the previous state when it belongs to the same fixture, a fresh one otherwise.
 * Every field the viewer's clock reads is a finite number. A state without `min` (the one kickoff() used to create)
 * ran the clock as NaN: "NaN'" on the badge, NaN shots/corners/fouls, and no event was ever revealed.
 * @param {any} w previous state (ui.watch) @param {number} fid
 * @returns {{fid:number, speed:number, ht:boolean, done:boolean, min:number, paused?:boolean, shownEnd?:boolean}}
 */
export function watchState(w, fid) {
  const out = w && w.fid === fid ? w : { fid, speed: 1, ht: false, done: false, min: 0 };
  if (!Number.isFinite(out.min)) out.min = 0;
  if (![1, 2, 4].includes(out.speed)) out.speed = 1;
  return out;
}

/** Whole minute of an event for ordering and reveal ('45+2' → 45; numbers pass through). @param {any} e */
export const evMinute = (e) => (Number.isFinite(e && e.min) ? e.min : parseInt(e && e.min, 10) || 0);

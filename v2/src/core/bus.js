/**
 * Tiny event bus (T1). Processors push UI notifications here; the UI subscribes.
 *
 * Standard events (payload in braces):
 *   'day'          {date}                       after each simulated day
 *   'week'         {date}                       after the weekly hooks
 *   'month'        {date}
 *   'season:end'   {season}                     before rollover
 *   'season:start' {season}
 *   'match:result' {fixture}                    every finished fixture (also AI)
 *   'mail'         {mail}                       new inbox item
 *   'news'         {news}
 *   'stop'         {reason, ref}                continue() stopped
 *   'saved'        {slot, ms}
 *   'action'       {type, payload, result}      after every game/actions.js dispatch
 *   'world:changed' {what}                      generic refresh hint for the UI
 * @module core/bus
 */

export class Bus {
  constructor() { /** @type {Map<string, Set<Function>>} */ this.map = new Map(); }
  /** @param {string} ev  '*' receives every event as (ev, data) @param {Function} fn @returns {()=>void} unsubscribe */
  on(ev, fn) { if (!this.map.has(ev)) this.map.set(ev, new Set()); this.map.get(ev).add(fn); return () => this.off(ev, fn); }
  once(ev, fn) { const off = this.on(ev, (...a) => { off(); fn(...a); }); return off; }
  off(ev, fn) { const s = this.map.get(ev); if (s) s.delete(fn); }
  emit(ev, data) {
    const s = this.map.get(ev);
    if (s) for (const fn of [...s]) { try { fn(data); } catch (e) { console.error('[bus]', ev, e); } }
    const all = this.map.get('*');
    if (all) for (const fn of [...all]) { try { fn(ev, data); } catch (e) { console.error('[bus *]', ev, e); } }
  }
  clear() { this.map.clear(); }
}

/** Shared default bus (the game instance also exposes it as game.bus). */
export const bus = new Bus();

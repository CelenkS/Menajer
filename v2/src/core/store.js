/**
 * Save storage (T1): IndexedDB database 'menajer2' with multiple career slots, autosave with rolling backups,
 * a compact codec and schema migrations. Falls back to an in-memory backend in node/tests (or if IDB is blocked).
 *
 *   const store = await openStore();               // IDB in browser, memory in node
 *   await store.save('slot1', W);                  // meta derived from W
 *   const W2 = await store.load('slot1');          // decoded + migrated + validated shape
 *   await store.list();                            // [{id, name, club, date, season, savedAt, mode, playDays}]
 *   const json = await store.exportJSON('slot1');  await store.importJSON(json, 'slot2');
 *
 * localStorage is only used for tiny UI prefs with prefix 'menajer2_' (see prefs()).
 * @module core/store
 */
import { ATTRS, HIDDEN, SCHEMA_VERSION } from '../world/schema.js';

export const DB_NAME = 'menajer2';
const DB_VERSION = 1;
const BACKUPS = 2;

// ------------------------------------------------------------------ codec
// Attributes (1..20) and hidden attributes are packed into short strings: ~20× smaller than objects in IDB.
const enc = (o, keys) => { let s = ''; for (const k of keys) s += String.fromCharCode(64 + (o[k] | 0)); return s; };
const dec = (s, keys) => { const o = {}; for (let i = 0; i < keys.length; i++) o[keys[i]] = s.charCodeAt(i) - 64; return o; };

/** @returns {Object} a packed shallow copy of W (W itself is not modified) */
export function encodeWorld(W) {
  const players = {};
  for (const id in W.players) {
    const p = W.players[id];
    players[id] = { ...p, at: enc(p.at, ATTRS), hid: enc(p.hid, HIDDEN) };
  }
  return { ...W, players, __codec: { v: 1, attrs: ATTRS, hidden: HIDDEN } };
}
/** @returns {Object} unpacked world (mutates and returns the given object) */
export function decodeWorld(X) {
  if (!X.__codec) return X;
  const attrs = X.__codec.attrs, hidden = X.__codec.hidden;
  for (const id in X.players) {
    const p = X.players[id];
    if (typeof p.at === 'string') { const a = dec(p.at, attrs); p.at = {}; for (const k of ATTRS) p.at[k] = a[k] ?? 1; }
    if (typeof p.hid === 'string') { const h = dec(p.hid, hidden); p.hid = {}; for (const k of HIDDEN) p.hid[k] = h[k] ?? 10; }
  }
  delete X.__codec;
  return X;
}

// ------------------------------------------------------------------ migrations
/** MIGRATIONS[n] upgrades a world from version n to n+1. Append only. */
export const MIGRATIONS = {
  // 1: W => { ...; W.v = 2; }
};
/** Run all migrations up to SCHEMA_VERSION. @returns {Object} W */
export function migrate(W) {
  if (W.v == null) W.v = 1;
  while (W.v < SCHEMA_VERSION) {
    const f = MIGRATIONS[W.v];
    if (!f) throw new Error(`no migration from save version ${W.v}`);
    const from = W.v;
    f(W);
    W.v = Math.max(W.v || 0, from + 1);
  }
  if (W.v > SCHEMA_VERSION) throw new Error(`save version ${W.v} is newer than the game (${SCHEMA_VERSION})`);
  return W;
}

/** Slot metadata shown on the load screen. */
export function metaOf(W, slotId) {
  const club = W.me && W.me.clubId != null ? W.clubs[W.me.clubId] : null;
  return { id: slotId, name: W.me?.name || 'Kariyer', club: club ? club.name : null, clubId: club ? club.id : null,
    date: W.date, season: W.season, mode: W.mode, savedAt: Date.now(), playDays: W.meta?.playDays || 0, v: W.v };
}

// ------------------------------------------------------------------ backends
function memoryBackend() {
  const stores = { slots: new Map(), worlds: new Map(), backups: new Map() };
  const cl = v => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  return {
    kind: 'memory',
    async get(store, key) { const v = stores[store].get(key); return v === undefined ? undefined : cl(v); },
    async put(store, key, val) { stores[store].set(key, cl(val)); },
    async del(store, key) { stores[store].delete(key); },
    async all(store) { return [...stores[store].values()].map(cl); },
    async keys(store) { return [...stores[store].keys()]; }
  };
}

function idbBackend(idb) {
  const open = () => new Promise((res, rej) => {
    const req = idb.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ['slots', 'worlds', 'backups']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
    req.onblocked = () => rej(new Error('IndexedDB blocked'));
  });
  let dbp = null;
  const db = () => (dbp ||= open());
  const tx = async (store, mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode); const s = t.objectStore(store);
      let out; const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  };
  return {
    kind: 'idb',
    get: (store, key) => tx(store, 'readonly', s => s.get(key)),
    put: (store, key, val) => tx(store, 'readwrite', s => s.put(val, key)),
    del: (store, key) => tx(store, 'readwrite', s => s.delete(key)),
    all: store => tx(store, 'readonly', s => s.getAll()),
    keys: store => tx(store, 'readonly', s => s.getAllKeys())
  };
}

/**
 * @param {{backend?:'idb'|'memory'}} [opt]
 * @returns {Promise<Store>}
 */
export async function openStore(opt = {}) {
  const idb = typeof indexedDB !== 'undefined' ? indexedDB : null;
  let be = opt.backend === 'memory' || !idb ? memoryBackend() : idbBackend(idb);
  if (be.kind === 'idb') {
    try { await be.keys('slots'); } catch (e) { console.warn('[store] IndexedDB unavailable, using memory', e); be = memoryBackend(); }
  }
  return new Store(be);
}

export class Store {
  constructor(be) { this.be = be; this.kind = be.kind; }
  /** @returns {Promise<Object[]>} slot metas, newest first */
  async list() { return (await this.be.all('slots')).sort((a, b) => b.savedAt - a.savedAt); }
  /** Save W into slotId. Keeps the previous save as a rolling backup. @returns {Promise<{ms:number, meta:Object}>} */
  async save(slotId, W, { backup = true } = {}) {
    const t0 = Date.now();
    if (W.meta) W.meta.savedAt = new Date().toISOString();
    if (backup) {
      const prev = await this.be.get('worlds', slotId);
      if (prev) {
        for (let i = BACKUPS - 1; i >= 1; i--) { const b = await this.be.get('backups', `${slotId}:${i - 1}`); if (b) await this.be.put('backups', `${slotId}:${i}`, b); }
        await this.be.put('backups', `${slotId}:0`, prev);
      }
    }
    await this.be.put('worlds', slotId, encodeWorld(W));
    const meta = metaOf(W, slotId);
    await this.be.put('slots', slotId, meta);
    return { ms: Date.now() - t0, meta };
  }
  /** @returns {Promise<Object|null>} W */
  async load(slotId) {
    const X = await this.be.get('worlds', slotId);
    if (!X) return null;
    return migrate(decodeWorld(X));
  }
  /** Restore backup n (0 = newest) into the slot. */
  async restoreBackup(slotId, n = 0) {
    const b = await this.be.get('backups', `${slotId}:${n}`);
    if (!b) return false;
    await this.be.put('worlds', slotId, b);
    const W = migrate(decodeWorld(b));
    await this.be.put('slots', slotId, metaOf(W, slotId));
    return true;
  }
  async remove(slotId) {
    await this.be.del('worlds', slotId); await this.be.del('slots', slotId);
    for (let i = 0; i < BACKUPS; i++) await this.be.del('backups', `${slotId}:${i}`);
  }
  /** JSON string of a slot (for file export / cloud backup by the UI). */
  async exportJSON(slotId) { const X = await this.be.get('worlds', slotId); return X ? JSON.stringify(X) : null; }
  /** Import a JSON export into slotId. @returns {Promise<Object>} meta */
  async importJSON(json, slotId) {
    const X = JSON.parse(json);
    const W = migrate(decodeWorld(X));
    await this.save(slotId, W, { backup: false });
    return metaOf(W, slotId);
  }
  /** Fresh unused slot id. */
  async newSlotId() { const keys = new Set(await this.be.keys('slots')); let i = 1; while (keys.has('slot' + i)) i++; return 'slot' + i; }
}

/**
 * Autosaver: call tick(W) after each day; it saves every `everyDays` days and always on demand via now().
 * Saves never overlap.
 */
export function createAutosaver(store, slotId, { everyDays = 7, onSaved } = {}) {
  let days = 0, busy = null;
  const run = async W => { if (busy) return busy; busy = store.save(slotId, W).then(r => { onSaved && onSaved(r); return r; }).finally(() => { busy = null; }); return busy; };
  return {
    tick(W) { if (++days >= everyDays) { days = 0; return run(W); } return null; },
    now: run,
    get slot() { return slotId; },
    set slot(v) { slotId = v; }
  };
}

/** Tiny localStorage prefs with the 'menajer2_' prefix (UI-only settings). */
export const prefs = {
  get(k, d = null) { try { const v = globalThis.localStorage?.getItem('menajer2_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { globalThis.localStorage?.setItem('menajer2_' + k, JSON.stringify(v)); } catch { /* private mode */ } }
};

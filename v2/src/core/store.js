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
import { faceSeed } from '../world/gen-common.js';
import { yieldNow, runSliced, drain } from './sched.js';

export const DB_NAME = 'menajer2';
const DB_VERSION = 1;
const BACKUPS = 2;

// ------------------------------------------------------------------ codec
// Save format v2 (≈4–5 MB gzip for a full real world instead of ≈40 MB raw JSON):
//  1. per-entity packing: attributes / hidden attributes as one char per value, names that follow the
//     generator rule ("First Last", "F. Last") are dropped and rebuilt, match ratings as flat arrays;
//  2. the big id maps (players, people, fixtures, clubs) are stored column-major: one array per field path
//     (nested plain objects are flattened two levels deep), ids delta-encoded. Similar values sit next to each
//     other, which is what makes gzip effective;
//  3. the JSON text is gzip-compressed with CompressionStream (browser + node ≥ 18) and stored as bytes.
// Why not "diff against db.json + generator seed": a load would have to regenerate the whole world first
// (≈3 s) and every later change to the generator would silently corrupt old saves. The columnar codec is
// self-contained and still lands under the 5 MB budget (numbers in t1-notes.md).
const enc = (o, keys) => { let s = ''; for (const k of keys) s += String.fromCharCode(64 + (o[k] | 0)); return s; };
const dec = (s, keys) => { const o = {}; for (let i = 0; i < keys.length; i++) o[keys[i]] = s.charCodeAt(i) - 64; return o; };
const ABS = '\u0000', OBJ = '\u0001', SEP = '\u0002';
const MAPS = ['players', 'people', 'fixtures', 'clubs'];
const isFlat = o => {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  let n = 0; for (const k in o) { if (k.charCodeAt(0) >= 48 && k.charCodeAt(0) <= 57) return false; n++; }
  return n > 0;
};

const CHUNK = 1200;
/** Column-major packing of an id → record map (generator: yields every CHUNK records so callers can stay responsive). */
function* packMapGen(m, pre, maxDepth = 2) {
  const keys = Object.keys(m), n = keys.length, cols = new Map();
  // non-integer numbers (morale, form, progress accumulators…) are stored to 1/1000: invisible in play, far smaller after gzip
  const put = (path, i, v) => { let c = cols.get(path); if (!c) { c = new Array(n).fill(ABS); cols.set(path, c); } c[i] = typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v; };
  const walk = (i, o, pfx, d) => {
    for (const k in o) {
      const v = o[k]; if (v === undefined) continue;
      const p = pfx + k;
      if (d < maxDepth && isFlat(v)) { put(p, i, OBJ); walk(i, v, p + SEP, d + 1); } else put(p, i, v);
    }
  };
  for (let i = 0; i < n; i++) {
    walk(i, pre ? pre(m[keys[i]]) : m[keys[i]], '', 0);
    if (i % CHUNK === CHUNK - 1) yield i;
  }
  const numeric = keys.every(k => String(+k) === k);
  let ids;
  if (numeric) { ids = new Array(n); let prev = 0; for (let i = 0; i < n; i++) { const v = +keys[i]; ids[i] = v - prev; prev = v; } }
  else ids = keys;
  // columns that are mostly absent are stored sparse: {s: index deltas, v: values}
  const vals = [];
  for (const c of cols.values()) {
    let present = 0; for (let i = 0; i < n; i++) if (c[i] !== ABS) present++;
    if (present * 3 < n) { const sI = [], sV = []; let prev = 0; for (let i = 0; i < n; i++) if (c[i] !== ABS) { sI.push(i - prev); sV.push(c[i]); prev = i; } vals.push({ s: sI, v: sV }); }
    else vals.push(c);
  }
  return { n, delta: numeric, ids, cols: [...cols.keys()], vals };
}
/** Inverse of packMapGen (generator: yields every few columns). */
function* unpackMapGen(P, post) {
  const out = {}, recs = new Array(P.n);
  let prev = 0;
  for (let i = 0; i < P.n; i++) { const k = P.delta ? String(prev += P.ids[i]) : P.ids[i]; out[k] = recs[i] = {}; }
  const budget = Math.max(1, Math.floor(CHUNK * 30 / Math.max(1, P.n)));
  for (let c = 0; c < P.cols.length; c++) {
    const path = P.cols[c].split(SEP), last = path[path.length - 1], vals = P.vals[c], depth = path.length - 1;
    if (Array.isArray(vals)) {
      for (let i = 0; i < P.n; i++) {
        const v = vals[i]; if (v === ABS) continue;
        let o = recs[i];
        for (let j = 0; j < depth; j++) o = o[path[j]];
        o[last] = v === OBJ ? {} : v;
      }
    } else {
      let i = 0;
      for (let x = 0; x < vals.s.length; x++) {
        i += vals.s[x]; const v = vals.v[x];
        let o = recs[i];
        for (let j = 0; j < depth; j++) o = o[path[j]];
        o[last] = v === OBJ ? {} : v;
      }
    }
    P.vals[c] = null;
    if (c % budget === budget - 1) yield c;
  }
  if (post) for (let i = 0; i < P.n; i++) { post(recs[i]); if (i % CHUNK === CHUNK - 1) yield i; }
  return out;
}
/** Column-major packing of an id → record map. */
export const packMap = (m, pre) => drain(packMapGen(m, pre));
/** Inverse of packMap. */
export const unpackMap = (P, post) => drain(unpackMapGen(P, post));

// Fractional attribute progress (T4's p.atx, in [-0.5, 0.5)) is stored to 1/50 (unbiased rounding; at most ±0.01 of an attribute point lost per load): one char per attribute.
const encX = o => { let s = ''; for (const k of ATTRS) { const v = o[k]; s += v == null ? '!' : String.fromCharCode(35 + Math.max(0, Math.min(50, Math.round((v + 0.5) * 50)))); } return s; };
const decX = s => { const o = {}; for (let i = 0; i < ATTRS.length; i++) { const c = s.charCodeAt(i); if (c >= 35) o[ATTRS[i]] = Math.min(0.49, (c - 35) / 50 - 0.5); } return o; };
// Arrays of same-shaped small objects (development log) → header + rows.
// Arrays of same-shaped small objects (development log) → key header + one array per key (repeating factors compress well).
const rnd3 = v => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);
const encRows = a => { const keys = []; for (const r of a) for (const k in r) if (!keys.includes(k)) keys.push(k); return { k: keys.join('|'), c: keys.map(k => a.map(r => (k in r ? rnd3(r[k]) : ABS))) }; };
const decRows = o => { if (typeof o.k === 'string') o.k = o.k.split('|'); const n = o.c.length ? o.c[0].length : 0, out = []; for (let i = 0; i < n; i++) { const r = {}; o.k.forEach((k, j) => { const v = o.c[j][i]; if (v !== ABS) r[k] = v; }); out.push(r); } return out; };
function packPlayer(p) {
  const q = { ...p };
  if (p.atx && typeof p.atx === 'object') q.atx = encX(p.atx);
  if (p.at && typeof p.at === 'object') q.at = enc(p.at, ATTRS);
  if (p.face && p.face.seed === faceSeed(p.id)) { const { seed, ...f } = p.face; q.face = f; q._f = 1; }
  if (p.hid && typeof p.hid === 'object') q.hid = enc(p.hid, HIDDEN);
  if (p.first != null && p.last != null) {
    if (p.name === (p.first ? `${p.first} ${p.last}` : p.last)) { delete q.name; q._n = 1; }
    if (p.short != null && p.short === (p.first ? `${p.first[0]}. ${p.last}` : p.last)) { delete q.short; q._s = 1; }
  }
  return q;
}
function unpackPlayer(p) {
  if (typeof p.atx === 'string') p.atx = decX(p.atx);
  if (p.devHist && p.devHist.k) p.devHist = decRows(p.devHist);
  if (typeof p.at === 'string') { const a = dec(p.at, ATTRS); p.at = {}; for (const k of ATTRS) p.at[k] = a[k] ?? 1; }
  if (typeof p.hid === 'string') { const h = dec(p.hid, HIDDEN); p.hid = {}; for (const k of HIDDEN) p.hid[k] = h[k] ?? 10; }
  if (p._f && p.face) { p.face.seed = faceSeed(p.id); delete p._f; }
  if (p._n) { p.name = p.first ? `${p.first} ${p.last}` : p.last; delete p._n; }
  if (p._s) { p.short = p.first ? `${p.first[0]}. ${p.last}` : p.last; delete p._s; }
  return p;
}
function packFixture(f) {
  const r = f.result;
  if (!r || !r.ratings || Array.isArray(r.ratings)) return f;
  const a = []; for (const k in r.ratings) a.push(+k, r.ratings[k]);
  return { ...f, result: { ...r, ratings: a, _ra: 1 } };
}
function unpackFixture(f) {
  const r = f.result;
  if (r && r._ra) { const o = {}; for (let i = 0; i < r.ratings.length; i += 2) o[r.ratings[i]] = r.ratings[i + 1]; r.ratings = o; delete r._ra; }
  return f;
}
const PRE = { players: packPlayer, fixtures: packFixture }, POST = { players: unpackPlayer, fixtures: unpackFixture };

// Per-player logs of same-shaped rows (T4's development log) are pulled out of the player records and stored
// once for the whole world, column by column (≈30 % smaller after gzip than per-player tables).
const LOGS = ['devHist'];
const isRowLog = a => Array.isArray(a) && a.every(r => r && typeof r === 'object' && !Array.isArray(r));
function* encodeGen(W) {
  const X = { ...W, __codec: { v: 2, attrs: ATTRS, hidden: HIDDEN } };
  for (const k of MAPS) {
    if (!W[k]) continue;
    if (k !== 'players') { X[k] = yield* packMapGen(W[k], PRE[k]); continue; }
    const logs = {}; for (const f of LOGS) logs[f] = { len: [], k: [], c: [] };
    const pre = p => {
      const q = PRE.players(p);
      for (const f of LOGS) {
        const L = logs[f], a = p[f];
        if (a === undefined) { L.len.push(-1); continue; }
        if (!isRowLog(a)) { L.len.push(-2); continue; } // left inside the record
        L.len.push(a.length); delete q[f];
        for (const r of a) for (const key in r) {
          let j = L.k.indexOf(key);
          if (j < 0) { j = L.k.length; L.k.push(key); L.c.push([]); }
        }
        for (const r of a) for (let j = 0; j < L.k.length; j++) { const key = L.k[j]; L.c[j].push(key in r ? rnd3(r[key]) : ABS); }
      }
      return q;
    };
    // rows logged before a key first appeared must be padded: done after the pass
    X[k] = yield* packMapGen(W[k], pre);
    for (const f of LOGS) { const L = logs[f], total = L.len.reduce((s, n) => s + (n > 0 ? n : 0), 0); L.c = L.c.map(col => (col.length < total ? new Array(total - col.length).fill(ABS).concat(col) : col)); }
    X.__logs = logs;
  }
  return X;
}
function* decodeGen(X) {
  if (!X.__codec) return X;
  if (X.__codec.v === 1) { for (const id in X.players) unpackPlayer(X.players[id]); } // legacy: attribute strings only
  else for (const k of MAPS) if (X[k] && X[k].cols) X[k] = yield* unpackMapGen(X[k], POST[k]);
  if (X.__logs && X.players) {
    const keys = Object.keys(X.players);
    for (const f in X.__logs) {
      const L = X.__logs[f]; let row = 0;
      for (let i = 0; i < keys.length; i++) {
        const n = L.len[i]; if (n < 0) continue;
        const a = new Array(n);
        for (let r = 0; r < n; r++, row++) { const o = {}; for (let j = 0; j < L.k.length; j++) { const v = L.c[j][row]; if (v !== ABS) o[L.k[j]] = v; } a[r] = o; }
        X.players[keys[i]][f] = a;
      }
      yield 0;
    }
  }
  delete X.__logs;
  delete X.__codec;
  return X;
}
/** @returns {Object} a packed copy of W (W itself is not modified) */
export const encodeWorld = W => drain(encodeGen(W));
/** @returns {Object} unpacked world (mutates and returns the given object) */
export const decodeWorld = X => drain(decodeGen(X));

export { yieldNow, runSliced } from './sched.js';

const hasCS = () => typeof CompressionStream === 'function' && typeof Response === 'function';
/** gzip a string (or array of string parts) → Uint8Array (falls back to the plain string where CompressionStream is missing). */
export async function gzipText(text) {
  if (!hasCS()) return Array.isArray(text) ? text.join('') : text;
  const cs = new Blob(Array.isArray(text) ? text : [text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(cs).arrayBuffer());
}
/** Inverse of gzipText. Accepts Uint8Array, ArrayBuffer, Blob or string. */
export async function gunzipText(bytes) {
  if (typeof bytes === 'string') return bytes;
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes]);
  const ds = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(ds).text();
}
/** Packed + gzipped save record. @returns {Promise<{z:1, bytes:Uint8Array|string, size:number}>} */
export async function packSave(W, opt = {}) {
  const X = await runSliced(encodeGen(W), opt);
  // stringify map by map so no single blocking step is large
  const parts = ['{'];
  let first = true;
  for (const k in X) {
    if (X[k] === undefined) continue;
    parts.push((first ? '' : ',') + JSON.stringify(k) + ':' + JSON.stringify(X[k]));
    first = false;
    if (MAPS.includes(k)) await yieldNow();
  }
  parts.push('}');
  const bytes = await gzipText(parts);
  return { z: 1, bytes, size: bytes.length };
}
/** Any stored record (v2 gzip, v2/v1 object) → world object (not yet migrated). */
export async function unpackSave(rec, opt = {}) {
  const X = rec && rec.z === 1 ? JSON.parse(await gunzipText(rec.bytes)) : rec;
  return runSliced(decodeGen(X), opt);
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

/** Slot metadata shown on the load screen. Fields after v are display extras (older slot records lack them). */
export function metaOf(W, slotId) {
  const club = W.me && W.me.clubId != null ? W.clubs[W.me.clubId] : null;
  const me = W.me && W.me.personId != null && W.people ? W.people[W.me.personId] : null;
  let lg = null;
  try {
    const comp = club && club.compId != null && W.comps ? W.comps[club.compId] : null;
    const row = comp && Array.isArray(comp.table) ? comp.table.find((r) => r.clubId === club.id) : null;
    if (comp) lg = { name: comp.name || null, tier: comp.tier || 1, n: (comp.teams || []).length || null, pos: row && row.p > 0 ? row.pos || null : null, p: row ? row.p || 0 : 0, pts: row ? row.pts || 0 : 0 };
  } catch { lg = null; }
  return { id: slotId, name: W.me?.name || 'Kariyer', manager: W.me?.name || null, club: club ? club.name : null, clubId: club ? club.id : null, colors: club ? club.colors || null : null,
    date: W.date, season: W.season, mode: W.mode, savedAt: Date.now(), playDays: W.meta?.playDays || 0, v: W.v,
    abbr: club ? club.abbr || null : null, short: club ? club.short || null : null, founded: club ? club.founded || null : null, design: club && club.design && club.design.crest ? { crest: club.design.crest } : null,
    league: lg, look: me && me.ext && me.ext.look ? me.ext.look : null, rep: me && Number.isFinite(me.rep) ? Math.round(me.rep) : null };
}

// ------------------------------------------------------------------ backends
// Every backend: get / put / del / all / keys per store ('slots' metas, 'worlds' packed saves, 'backups' older saves)
// and write(ops): a list of puts/deletes applied in order (IndexedDB: in one transaction, so a save lands whole or not at all).
const STORES = ['slots', 'worlds', 'backups'];
const seqWrite = (be) => async (ops) => { for (const o of ops) { if (o.del) await be.del(o.store, o.key); else await be.put(o.store, o.key, o.val); } };

/** In-memory backend (node, tests, last resort in a browser that refuses storage). */
export function memoryBackend() {
  const stores = { slots: new Map(), worlds: new Map(), backups: new Map() };
  const cl = v => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  const be = {
    kind: 'memory',
    async get(store, key) { const v = stores[store].get(key); return v === undefined ? undefined : cl(v); },
    async put(store, key, val) { stores[store].set(key, cl(val)); },
    async del(store, key) { stores[store].delete(key); },
    async all(store) { return [...stores[store].values()].map(cl); },
    async keys(store) { return [...stores[store].keys()]; }
  };
  be.write = seqWrite(be);
  return be;
}

function idbBackend(idb) {
  // one open attempt, bounded: a stalled open must never hold the game on its loading screen
  const open = () => new Promise((res, rej) => {
    let req; try { req = idb.open(DB_NAME, DB_VERSION); } catch (e) { rej(e); return; }
    const to = setTimeout(() => rej(new Error('IndexedDB open timed out')), 8000);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => { clearTimeout(to); const d = req.result;
      // another window asking for a newer version, or the browser closing the connection: let go and reopen on next use
      d.onversionchange = () => { try { d.close(); } catch { /* closed */ } dbp = null; };
      d.onclose = () => { dbp = null; };
      res(d); };
    req.onerror = () => { clearTimeout(to); rej(req.error); };
    req.onblocked = () => { /* another window still holds an older connection: keep waiting (it is told to close) */ };
  });
  let dbp = null;
  const db = () => (dbp ||= open().catch((e) => { dbp = null; throw e; }));
  const txRun = async (names, mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      let t; try { t = d.transaction(names, mode); } catch (e) { rej(e); return; }
      let out; const r = fn(t);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('IndexedDB transaction aborted'));
    });
  };
  // a connection the browser closed underneath us (sleep, storage pressure): reconnect once and retry
  const tx = async (names, mode, fn) => {
    try { return await txRun(names, mode, fn); }
    catch (e) { if (e && (e.name === 'QuotaExceededError')) throw e; dbp = null; await new Promise((r) => setTimeout(r, 150)); return txRun(names, mode, fn); }
  };
  const one = (store, mode, fn) => tx(store, mode, (t) => fn(t.objectStore(store)));
  return {
    kind: 'idb',
    get: (store, key) => one(store, 'readonly', s => s.get(key)),
    put: (store, key, val) => one(store, 'readwrite', s => s.put(val, key)),
    del: (store, key) => one(store, 'readwrite', s => s.delete(key)),
    all: store => one(store, 'readonly', s => s.getAll()),
    keys: store => one(store, 'readonly', s => s.getAllKeys()),
    /** All ops in one readwrite transaction: either every record lands or none does. */
    write: (ops) => tx([...new Set(ops.map((o) => o.store))], 'readwrite', (t) => { for (const o of ops) { const s = t.objectStore(o.store); if (o.del) s.delete(o.key); else s.put(o.val, o.key); } return null; })
  };
}

/**
 * The browser's Cache Storage as a record store (kept on disk apart from IndexedDB). Two uses:
 *  - 'menajer-kayit': fallback when IndexedDB will not open;
 *  - 'menajer-kayit-yedek': a mirror of the newest verified save of every career (MIRROR_NAME), read back when
 *    IndexedDB lost its records.
 * Records are stored as responses (packed saves as binary, metadata as JSON) under a private path.
 */
export const CACHE_NAME = 'menajer-kayit';
export const MIRROR_NAME = 'menajer-kayit-yedek';
export function cacheBackend(cs, name = CACHE_NAME) {
  const base = (globalThis.location && globalThis.location.origin && globalThis.location.origin !== 'null' ? globalThis.location.origin : 'https://menajer.invalid') + '/__mjkayit/';
  const url = (store, key) => base + store + '/' + encodeURIComponent(String(key));
  const c = () => cs.open(name);
  const read = async (r) => {
    if (!r) return undefined;
    if (r.headers.get('x-mj-z') === '1') { const bytes = new Uint8Array(await r.arrayBuffer()); return { z: 1, bytes, size: bytes.length }; }
    return JSON.parse(await r.text());
  };
  const keysOf = async (store) => { const pre = base + store + '/'; return (await (await c()).keys()).map((q) => q.url).filter((u) => u.startsWith(pre)).map((u) => decodeURIComponent(u.slice(pre.length))); };
  const be = {
    kind: 'cache', name,
    async get(store, key) { return read(await (await c()).match(url(store, key))); },
    async put(store, key, val) {
      const bin = val && val.z === 1 && val.bytes;
      const r = bin ? new Response(val.bytes, { headers: { 'x-mj-z': '1', 'content-type': 'application/octet-stream' } }) : new Response(JSON.stringify(val), { headers: { 'x-mj-z': '0', 'content-type': 'application/json' } });
      await (await c()).put(url(store, key), r);
    },
    async del(store, key) { await (await c()).delete(url(store, key)); },
    async all(store) { const C = await c(); const ks = await keysOf(store); const out = []; for (const k of ks) { const v = await read(await C.match(url(store, k))); if (v !== undefined) out.push(v); } return out; },
    keys: keysOf
  };
  be.write = seqWrite(be);
  return be;
}

/**
 * Origin private file system (navigator.storage.getDirectory) as a second mirror: folder 'menajer-yedek',
 * one file per record ('worlds~slot1' gzip bytes, 'slots~slot1' JSON meta). Optional: absent in older browsers.
 */
export function opfsBackend(getRoot) {
  const dir = async () => (await getRoot()).getDirectoryHandle('menajer-yedek', { create: true });
  const fname = (store, key) => `${store}~${encodeURIComponent(String(key))}`;
  const read = async (store, key) => {
    let fh; try { fh = await (await dir()).getFileHandle(fname(store, key)); } catch { return undefined; }
    const f = await fh.getFile();
    if (store === 'slots') return JSON.parse(await f.text());
    const bytes = new Uint8Array(await f.arrayBuffer()); return { z: 1, bytes, size: bytes.length };
  };
  const keysOf = async (store) => { const out = []; for await (const k of (await dir()).keys()) if (k.startsWith(store + '~')) out.push(decodeURIComponent(k.slice(store.length + 1))); return out; };
  const be = {
    kind: 'opfs',
    get: read,
    async put(store, key, val) {
      if (store !== 'slots' && !(val && val.z === 1)) throw new Error('opfs mirror keeps packed saves only');
      const fh = await (await dir()).getFileHandle(fname(store, key), { create: true });
      const w = await fh.createWritable(); await w.write(store === 'slots' ? JSON.stringify(val) : val.bytes); await w.close();
    },
    async del(store, key) { try { await (await dir()).removeEntry(fname(store, key)); } catch { /* absent */ } },
    async all(store) { const out = []; for (const k of await keysOf(store)) { const v = await read(store, k); if (v !== undefined) out.push(v); } return out; },
    keys: keysOf
  };
  be.write = seqWrite(be);
  return be;
}

/** Same career state, whichever copy it came from (manager, world, club, game date, days played). */
export const fingerprint = (m) => (m ? [m.cid || '', m.manager || m.name || '', m.mode || '', m.clubId ?? '', m.date || '', m.playDays || 0].join('|') : '');
const fpLoose = (m) => fingerprint({ ...m, cid: '' });
const newCid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/**
 * @param {{backend?:'idb'|'memory', mirrors?:Object[]}} [opt]
 * @returns {Promise<Store>}
 */
export async function openStore(opt = {}) {
  const idb = typeof indexedDB !== 'undefined' ? indexedDB : null;
  const cs = typeof caches !== 'undefined' ? caches : null;
  const mirrors = opt.mirrors || browserMirrors(cs);
  if (opt.backend === 'memory' || (!idb && !cs)) return new Store(Object.assign(memoryBackend(), { forced: opt.backend === 'memory' }), { mirrors: opt.backend === 'memory' ? (opt.mirrors || []) : mirrors });
  let be = null, error = null;
  if (idb) {
    // a busy or briefly failing IndexedDB (second window, wake from sleep) is retried before giving up on it
    for (const wait of [0, 400, 1200]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const b = idbBackend(idb); try { await b.keys('slots'); be = b; break; } catch (e) { error = e; console.warn('[store] IndexedDB open failed', e); }
    }
  }
  const fallback = cs ? cacheBackend(cs) : null;
  if (be && fallback) { try { await adoptCached(be, fallback); } catch (e) { console.warn('[store] cached saves not moved', e); } }
  if (!be && fallback) { try { await fallback.put('slots', '__probe', { probe: 1 }); await fallback.del('slots', '__probe'); be = fallback; } catch (e) { console.warn('[store] Cache Storage unavailable', e); } }
  if (!be) { be = memoryBackend(); be.failed = true; }
  // ask the browser not to evict the saves when it frees space
  let persisted = null;
  try { persisted = (await globalThis.navigator?.storage?.persist?.()) ?? null; } catch { /* not offered */ }
  const st = new Store(be, { mirrors, fallback: be === fallback ? null : fallback, error, persisted });
  // a career whose slot record is missing but whose packed save is still there gets its entry back at once
  try { await st.heal(); } catch (e) { console.warn('[store] heal failed', e); }
  return st;
}
/** Mirrors for this browser: Cache Storage always, the origin private file system where offered. */
function browserMirrors(cs) {
  const out = [];
  if (cs) out.push(cacheBackend(cs, MIRROR_NAME));
  const sto = globalThis.navigator?.storage;
  if (sto && typeof sto.getDirectory === 'function' && typeof globalThis.FileSystemFileHandle === 'function' && 'createWritable' in globalThis.FileSystemFileHandle.prototype) out.push(opfsBackend(() => sto.getDirectory()));
  return out;
}
/**
 * Saves written to the Cache Storage fallback while IndexedDB was down: copy them back. A slot id already used in
 * IndexedDB by another career (or an older state of it) never gets overwritten: the cached save goes to a new slot.
 * Cached copies are dropped only after the copy in IndexedDB reads back.
 */
export async function adoptCached(idbBe, cb) {
  const ks = (await cb.keys('slots')).filter((k) => k !== '__probe'); if (!ks.length) return [];
  const moved = [];
  for (const k of ks) {
    const m = await cb.get('slots', k); const w = await cb.get('worlds', k);
    if (!m || !w) continue; // half a record: left for the recovery scan
    const cur = await idbBe.get('slots', k);
    let dest = k;
    if (cur) {
      if (fpLoose(cur) === fpLoose(m) && (cur.savedAt || 0) >= (m.savedAt || 0)) dest = null; // IndexedDB already has it
      else dest = await freeSlot(idbBe);
    }
    if (dest) {
      await idbBe.write([{ store: 'worlds', key: dest, val: w }, { store: 'slots', key: dest, val: { ...m, id: dest } }]);
      const back = await idbBe.get('worlds', dest); if (!back || (back.size && w.size && back.size !== w.size)) continue;
      moved.push(dest);
    }
    for (const st of ['worlds', 'slots']) await cb.del(st, k);
    for (const bk of await cb.keys('backups')) if (bk.startsWith(k + ':')) await cb.del('backups', bk);
  }
  return moved;
}
/** First 'slotN' not used by any record (meta, save or backup) in a backend. */
async function freeSlot(be) {
  const used = new Set([...(await be.keys('slots')), ...(await be.keys('worlds')), ...(await be.keys('backups')).map((k) => String(k).split(':')[0])]);
  let i = 1; while (used.has('slot' + i)) i++; return 'slot' + i;
}
/** Meta of a packed save without a slot record (decodes the whole save: a second or two). */
export async function metaFromRecord(rec, slotId) {
  const W = migrate(await unpackSave(rec));
  const m = metaOf(W, slotId);
  const t = W.meta && W.meta.savedAt ? Date.parse(W.meta.savedAt) : NaN;
  if (Number.isFinite(t)) m.savedAt = t;
  if (W.meta && W.meta.cid) m.cid = W.meta.cid;
  m.bytes = rec.size || (rec.bytes ? rec.bytes.length : null);
  return m;
}

export class Store {
  /** @param {Object} be @param {{mirrors?:Object[], fallback?:Object|null, error?:any, persisted?:boolean|null}} [o] */
  constructor(be, o = {}) {
    this.be = be; this.kind = be.kind; this.failed = !!be.failed; this.forced = !!be.forced;
    this.mirrors = o.mirrors || []; this.fallback = o.fallback || null; this.error = o.error || null; this.persisted = o.persisted ?? null;
    this.lastMirrorAt = null;
  }
  /** 'ok' when saves last (IndexedDB), 'degraded' when IndexedDB is not open (Cache Storage or memory: the list may be incomplete). */
  get health() { return this.kind === 'idb' || this.forced ? 'ok' : 'degraded'; }
  /** @returns {Promise<Object[]>} slot metas, newest first */
  async list() { return (await this.be.all('slots')).filter((m) => m && !m.probe).sort((a, b) => b.savedAt - a.savedAt); }
  /**
   * Save W into slotId. Order and safety:
   *  1. pack the save; 2. one atomic write: older backup shifts, the previous save becomes backup 0, the new save and its
   *  slot record land together (IndexedDB transaction: a tab closed or an update reload mid-save leaves the previous state
   *  whole); 3. read back and verify; 4. copy to the mirrors outside IndexedDB.
   * @returns {Promise<{ms:number, meta:Object}>}
   */
  async save(slotId, W, { backup = true, onTick } = {}) {
    const t0 = Date.now();
    if (W.meta) { W.meta.savedAt = new Date().toISOString(); if (!W.meta.cid) W.meta.cid = newCid(); }
    const rec = await packSave(W, { onTick });
    const prevMeta = await this.be.get('slots', slotId).catch(() => null);
    const meta = { ...metaOf(W, slotId), bytes: rec.size, ...(W.meta && W.meta.cid ? { cid: W.meta.cid } : {}), ...(prevMeta && prevMeta.label ? { label: prevMeta.label } : {}) };
    const main = [{ store: 'worlds', key: slotId, val: rec }, { store: 'slots', key: slotId, val: meta }];
    const rot = [];
    if (backup) {
      const prev = await this.be.get('worlds', slotId);
      if (prev) {
        for (let i = BACKUPS - 1; i >= 1; i--) { const b = await this.be.get('backups', `${slotId}:${i - 1}`); if (b) rot.push({ store: 'backups', key: `${slotId}:${i}`, val: b }); }
        rot.push({ store: 'backups', key: `${slotId}:0`, val: prev });
      }
    }
    try { await this.be.write([...rot, ...main]); }
    catch (e) {
      // disk full: the career matters most. First without moving backups, then without the oldest backup; the previous
      // save stays in place until the new one is written, so no step leaves the career without a copy
      console.warn('[store] save failed, retrying without backups', e);
      try { await this.be.write(main); }
      catch (e2) { try { await this.be.del('backups', `${slotId}:${BACKUPS - 1}`); } catch { /* ignore */ } await this.be.write(main); }
    }
    // verify: both records must read back (a write the browser silently dropped is reported, not trusted)
    const back = await this.be.get('slots', slotId);
    if (!back || back.savedAt !== meta.savedAt) throw new Error('Kayıt doğrulanamadı');
    if (this.kind !== 'memory') { const wb = await this.be.get('worlds', slotId); if (!wb || (wb.size || 0) !== (rec.size || 0)) throw new Error('Kayıt doğrulanamadı'); }
    await this.mirror(slotId, rec, meta);
    return { ms: Date.now() - t0, meta };
  }
  /** Copy a verified save to every mirror (world first, then its meta). Failures are logged, never thrown. */
  async mirror(slotId, rec, meta) {
    let ok = false;
    for (const m of this.mirrors) {
      try { await m.write([{ store: 'worlds', key: slotId, val: rec }, { store: 'slots', key: slotId, val: { ...meta, mirroredAt: Date.now() } }]); ok = true; }
      catch (e) { console.warn('[store] mirror copy failed', m.kind, e); }
    }
    if (ok) this.lastMirrorAt = Date.now();
    return ok;
  }
  /** Newest time any mirror was written (ms) or null. */
  async mirrorTime() {
    let t = this.lastMirrorAt || 0;
    for (const m of this.mirrors) { try { for (const x of await m.all('slots')) t = Math.max(t, x.mirroredAt || 0); } catch { /* ignore */ } }
    return t || null;
  }
  /** @returns {Promise<Object|null>} W */
  async load(slotId, opt = {}) {
    const X = await this.be.get('worlds', slotId);
    if (!X) return null;
    return migrate(await unpackSave(X, opt));
  }
  /** Restore backup n (0 = newest) into the slot. The current save becomes backup n, so nothing is lost. */
  async restoreBackup(slotId, n = 0) {
    const b = await this.be.get('backups', `${slotId}:${n}`);
    if (!b) return false;
    const cur = await this.be.get('worlds', slotId);
    const W = migrate(await unpackSave(b));
    const prevMeta = await this.be.get('slots', slotId).catch(() => null);
    const meta = { ...metaOf(W, slotId), bytes: b.size, ...(prevMeta && prevMeta.label ? { label: prevMeta.label } : {}) };
    await this.be.write([...(cur ? [{ store: 'backups', key: `${slotId}:${n}`, val: cur }] : []), { store: 'worlds', key: slotId, val: b }, { store: 'slots', key: slotId, val: meta }]);
    return true;
  }
  /** Name a save on the load list (label kept across later saves; empty clears it). @returns {Promise<Object|null>} meta */
  async rename(slotId, label) {
    const m = await this.be.get('slots', slotId); if (!m) return null;
    const t = String(label || '').trim().slice(0, 40);
    const next = { ...m }; if (t) next.label = t; else delete next.label;
    await this.be.put('slots', slotId, next);
    for (const mr of this.mirrors) { try { const mm = await mr.get('slots', slotId); if (mm) { const n2 = { ...mm }; if (t) n2.label = t; else delete n2.label; await mr.put('slots', slotId, n2); } } catch { /* ignore */ } }
    return next;
  }
  /** Delete a career the user chose to delete: its save, backups and mirror copies. */
  async remove(slotId) {
    await this.be.del('slots', slotId); await this.be.del('worlds', slotId);
    for (let i = 0; i < BACKUPS; i++) await this.be.del('backups', `${slotId}:${i}`);
    for (const m of this.mirrors) { try { await m.del('slots', slotId); await m.del('worlds', slotId); } catch { /* ignore */ } }
  }
  /**
   * Repairs that need no question: a packed save whose slot record is missing gets it back (rebuilt from the save);
   * when no career is listed at all, the mirror copies are restored. @returns {Promise<string[]>} slot ids restored
   */
  async heal() {
    const out = [];
    const metas = await this.be.keys('slots');
    const known = new Set(metas.map(String));
    for (const k of await this.be.keys('worlds')) {
      if (known.has(String(k))) continue;
      try { const rec = await this.be.get('worlds', k); if (!rec) continue; const m = await metaFromRecord(rec, k); await this.be.put('slots', k, { ...m, recovered: 'world' }); known.add(String(k)); out.push(k); }
      catch (e) { console.warn('[store] unreadable save', k, e); }
    }
    if (!known.size && this.kind !== 'memory') {
      for (const c of await this.recoverable({ sources: ['mirror'] })) { try { out.push((await this.restore(c)).id); } catch (e) { console.warn('[store] mirror restore failed', e); } }
    }
    return out;
  }
  /**
   * Saves that exist somewhere but are not on the list: backups of a slot without a save, mirror copies newer than
   * (or missing from) the list, leftovers in the Cache Storage fallback. Newest state of each career first.
   * @param {{sources?:string[]}} [o] @returns {Promise<Array<{key:string, src:string, slot:string, meta:Object}>>}
   */
  async recoverable(o = {}) {
    const want = new Set(o.sources || ['backup', 'mirror', 'fallback']);
    const listed = await this.list().catch(() => []);
    const have = new Set(listed.map(fpLoose));
    const newestListed = new Map(); for (const m of listed) { const k = m.cid || fpLoose(m); newestListed.set(k, Math.max(newestListed.get(k) || 0, m.savedAt || 0)); }
    const known = new Set(listed.map((m) => String(m.id)));
    const worlds = new Set((await this.be.keys('worlds').catch(() => [])).map(String));
    const out = [], seen = new Set();
    const add = (src, slot, meta, key, from) => {
      if (!meta) return; const f = fpLoose(meta);
      if (have.has(f) || seen.has(f)) return;
      // an older state of a career that is listed with a newer save: not offered
      if (meta.cid && (newestListed.get(meta.cid) || 0) >= (meta.savedAt || 0)) return;
      seen.add(f); out.push({ key, src, slot, meta, from });
    };
    if (want.has('mirror')) for (const m of this.mirrors) {
      let ks = []; try { ks = await m.keys('slots'); } catch { continue; }
      for (const k of ks) { try { const meta = await m.get('slots', k); if (meta && (await m.keys('worlds')).includes(k)) add('mirror', k, meta, `mirror:${m.kind}:${k}`, m); } catch { /* ignore */ } }
    }
    if (want.has('fallback') && this.fallback && this.fallback !== this.be) {
      const fb = this.fallback; let ks = [];
      try { ks = await fb.keys('worlds'); } catch { ks = []; }
      for (const k of ks) { try { let meta = await fb.get('slots', k); if (!meta) meta = await metaFromRecord(await fb.get('worlds', k), k); add('fallback', k, meta, `fallback:${k}`, fb); } catch { /* ignore */ } }
    }
    if (want.has('backup')) {
      const bks = (await this.be.keys('backups').catch(() => [])).map(String).sort();
      for (const bk of bks) {
        const slot = bk.split(':')[0];
        if (known.has(slot) || worlds.has(slot)) continue; // the slot is fine: its backups are reached from the slot itself
        try { add('backup', slot, await metaFromRecord(await this.be.get('backups', bk), slot), `backup:${bk}`, null); } catch (e) { console.warn('[store] unreadable backup', bk, e); }
      }
    }
    // one entry per career: the newest copy (two mirrors can hold different states of the same career)
    const best = new Map();
    for (const c of out) { const k = c.meta.cid || fpLoose(c.meta); const b = best.get(k); if (!b || (c.meta.savedAt || 0) > (b.meta.savedAt || 0)) best.set(k, c); }
    return [...best.values()].sort((a, b) => (b.meta.savedAt || 0) - (a.meta.savedAt || 0));
  }
  /** Put a recoverable save back on the list (its own slot id when free, otherwise a new one). @returns {Promise<Object>} meta */
  async restore(c) {
    let rec;
    if (c.src === 'backup') rec = await this.be.get('backups', c.key.slice('backup:'.length));
    else rec = await c.from.get('worlds', c.slot);
    if (!rec) throw new Error('Kurtarılacak kayıt okunamadı');
    // already back on the list (another tab or an earlier pass restored it): nothing to write
    const same = (await this.list()).find((m) => fpLoose(m) === fpLoose(c.meta));
    if (same) return same;
    const used = await this.be.get('slots', c.slot) || await this.be.get('worlds', c.slot);
    const id = used ? await freeSlot(this.be) : c.slot;
    const meta = { ...c.meta, id, bytes: rec.size || c.meta.bytes || null, recovered: c.src };
    delete meta.mirroredAt;
    await this.be.write([{ store: 'worlds', key: id, val: rec }, { store: 'slots', key: id, val: meta }]);
    const back = await this.be.get('slots', id); if (!back) throw new Error('Kurtarılan kayıt yazılamadı');
    if (c.src !== 'mirror') await this.mirror(id, rec, meta);
    return meta;
  }
  /** JSON string of a slot (packed codec, not gzipped) for file export / cloud backup by the UI. */
  async exportJSON(slotId) {
    const X = await this.be.get('worlds', slotId); if (!X) return null;
    return X.z === 1 ? gunzipText(X.bytes) : JSON.stringify(X);
  }
  /** gzip bytes of a slot (smallest export; the UI can offer it as a .mj2 file). */
  async exportBytes(slotId) { const X = await this.be.get('worlds', slotId); if (!X) return null; return X.z === 1 ? X.bytes : gzipText(JSON.stringify(X)); }
  /** Import a JSON export into slotId. @returns {Promise<Object>} meta */
  async importJSON(json, slotId) {
    const X = typeof json === 'string' ? JSON.parse(json) : JSON.parse(await gunzipText(json));
    const W = migrate(decodeWorld(X));
    await this.save(slotId, W, { backup: false });
    return metaOf(W, slotId);
  }
  /** Fresh slot id, unused by any save, backup or mirror copy (a recovered career never collides with a new one). */
  async newSlotId() {
    const used = new Set();
    for (const st of STORES) for (const k of await this.be.keys(st).catch(() => [])) used.add(String(k).split(':')[0]);
    for (const m of this.mirrors) for (const k of await m.keys('slots').catch(() => [])) used.add(String(k));
    let i = 1; while (used.has('slot' + i)) i++; return 'slot' + i;
  }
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

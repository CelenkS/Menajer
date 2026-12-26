// Save safety (store.js): write order, verification, the mirror outside IndexedDB, recovery of saves that are not on
// the list, and the Cache Storage fallback never overwriting another career. Memory backends + a small fake Cache Storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, memoryBackend, cacheBackend, adoptCached, openStore, MIRROR_NAME } from '../src/core/store.js';
import { createWorld, createPlayer } from '../src/world/schema.js';

/** Minimal Cache Storage: enough of open / put / match / keys / delete for cacheBackend. */
function fakeCaches() {
  const all = new Map();
  return {
    async open(name) {
      if (!all.has(name)) all.set(name, new Map());
      const m = all.get(name);
      return {
        async put(url, res) { m.set(String(url), { body: new Uint8Array(await res.arrayBuffer()), headers: [...res.headers] }); },
        async match(url) { const r = m.get(String(url)); return r ? new Response(r.body.slice(), { headers: r.headers }) : undefined; },
        async keys() { return [...m.keys()].map((url) => ({ url })); },
        async delete(url) { return m.delete(String(url)); }
      };
    },
    async keys() { return [...all.keys()]; }
  };
}
function world(name = 'Hoca', date = '2026-07-01') {
  const W = createWorld({ seed: 1, mode: 'virtual', date, season: 2026 });
  W.players[5] = createPlayer({ id: 5, name: 'A' }); W.seq = 6;
  W.me.name = name;
  return W;
}
/** Backend that records the order of writes. */
function spy(be) {
  const log = [];
  const w = { ...be, async write(ops) { for (const o of ops) log.push(`${o.del ? 'del' : 'put'} ${o.store}/${o.key}`); return be.write(ops); } };
  return { be: w, log };
}

test('save writes backups, then the save, then its slot record, and verifies it', async () => {
  const { be, log } = spy(memoryBackend());
  const st = new Store(be);
  const W = world();
  await st.save('slot1', W);
  W.date = '2026-07-08'; await st.save('slot1', W);
  W.date = '2026-07-15'; await st.save('slot1', W);
  const last = log.slice(-4);
  assert.deepEqual(last, ['put backups/slot1:1', 'put backups/slot1:0', 'put worlds/slot1', 'put slots/slot1']);
  assert.equal((await st.load('slot1')).date, '2026-07-15');
  assert.equal((await st.load('slot1')).meta.cid.length > 4, true, 'career id kept in the save');
});

test('a failed write leaves the previous save whole; a full disk drops the oldest backup, never the save', async () => {
  const mem = memoryBackend();
  const st = new Store(mem);
  const W = world();
  await st.save('slot1', W);
  W.date = '2026-07-08'; await st.save('slot1', W);
  // every write fails: the save throws and the previous one is still there
  const broken = { ...mem, write: async () => { throw Object.assign(new Error('disk'), { name: 'UnknownError' }); }, del: mem.del };
  const st2 = new Store(broken);
  W.date = '2026-07-15';
  await assert.rejects(st2.save('slot1', W));
  assert.equal((await st.load('slot1')).date, '2026-07-08');
  // full disk: writes with the backups fail, the save itself goes through
  let n = 0;
  const full = { ...mem, write: async (ops) => { n++; if (ops.some((o) => o.store === 'backups')) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); return mem.write(ops); } };
  await new Store(full).save('slot1', W);
  assert.equal((await st.load('slot1')).date, '2026-07-15');
  assert.ok(n >= 2);
});

test('a save whose slot record is missing is put back on the list (heal)', async () => {
  const mem = memoryBackend();
  const st = new Store(mem);
  await st.save('slot1', world('Kayıp Hoca'));
  await mem.del('slots', 'slot1'); // interrupted write / lost record
  assert.equal((await st.list()).length, 0);
  const fixed = await st.heal();
  assert.deepEqual(fixed, ['slot1']);
  const L = await st.list();
  assert.equal(L.length, 1); assert.equal(L[0].manager, 'Kayıp Hoca'); assert.equal(L[0].recovered, 'world');
});

test('mirror: every save is copied outside the main store and restored when the main store is empty', async () => {
  const mirror = memoryBackend();
  const st = new Store(memoryBackend(), { mirrors: [mirror] });
  const W = world('Ayna Hoca');
  await st.save('slot1', W);
  assert.ok(await mirror.get('worlds', 'slot1'), 'packed save mirrored');
  assert.equal((await mirror.get('slots', 'slot1')).manager, 'Ayna Hoca');
  assert.ok(await st.mirrorTime());
  // the main store lost everything (IndexedDB wiped or replaced): a fresh store with the same mirror brings it back
  const fresh = Object.assign(memoryBackend(), { kind: 'idb' }); // heal only restores into a lasting store
  const st2 = new Store(fresh, { mirrors: [mirror] });
  assert.deepEqual(await st2.heal(), ['slot1']);
  const L = await st2.list();
  assert.equal(L.length, 1); assert.equal(L[0].manager, 'Ayna Hoca');
  assert.equal((await st2.load('slot1')).me.name, 'Ayna Hoca');
});

test('a failing mirror never fails the save', async () => {
  const bad = { ...memoryBackend(), kind: 'cache', write: async () => { throw new Error('no room'); } };
  const st = new Store(memoryBackend(), { mirrors: [bad] });
  const r = await st.save('slot1', world());
  assert.ok(r.meta);
  assert.equal((await st.list()).length, 1);
});

test('recovery: backups of a slot with no save are offered once, restored next to existing careers', async () => {
  const mem = memoryBackend();
  const st = new Store(mem);
  const W = world('Yedek Hoca');
  await st.save('slot1', W); W.date = '2026-07-08'; await st.save('slot1', W); // slot1:0 holds the 07-01 state
  // the slot record and the save are gone, only the backup is left
  await mem.del('slots', 'slot1'); await mem.del('worlds', 'slot1');
  await st.save('slot2', world('Başka Hoca')); // a career started afterwards
  const rec = await st.recoverable();
  assert.equal(rec.length, 1);
  assert.equal(rec[0].src, 'backup'); assert.equal(rec[0].meta.manager, 'Yedek Hoca'); assert.equal(rec[0].meta.date, '2026-07-01');
  const meta = await st.restore(rec[0]);
  assert.equal(meta.manager, 'Yedek Hoca');
  const L = await st.list();
  assert.equal(L.length, 2);
  assert.equal((await st.load(meta.id)).me.name, 'Yedek Hoca');
  assert.equal((await st.load('slot2')).me.name, 'Başka Hoca', 'the other career is untouched');
  assert.equal((await st.recoverable()).length, 0, 'not offered again');
});

test('new slot ids never reuse an id that still has backups or a mirror copy', async () => {
  const mem = memoryBackend(); const mirror = memoryBackend();
  const st = new Store(mem, { mirrors: [mirror] });
  await mem.put('backups', 'slot1:0', { x: 1 });
  await mirror.put('slots', 'slot2', { id: 'slot2' });
  assert.equal(await st.newSlotId(), 'slot3');
});

test('deleting a career removes its mirror copies too (it does not come back)', async () => {
  const mirror = memoryBackend();
  const st = new Store(Object.assign(memoryBackend(), { kind: 'idb' }), { mirrors: [mirror] });
  await st.save('slot1', world());
  await st.remove('slot1');
  assert.equal((await mirror.keys('worlds')).length, 0);
  assert.deepEqual(await st.heal(), []);
});

test('Cache Storage: records survive, mirror and fallback live in separate caches', async () => {
  const cs = fakeCaches();
  const fb = cacheBackend(cs); const mr = cacheBackend(cs, MIRROR_NAME);
  const st = new Store(fb, { mirrors: [mr] });
  await st.save('slot1', world('Önbellek Hoca'));
  assert.deepEqual((await cs.keys()).sort(), ['menajer-kayit', 'menajer-kayit-yedek']);
  assert.equal((await st.load('slot1')).me.name, 'Önbellek Hoca');
  assert.equal((await mr.get('slots', 'slot1')).manager, 'Önbellek Hoca');
});

test('fallback saves moved back to IndexedDB never overwrite another career with the same slot id', async () => {
  const cs = fakeCaches();
  const idb = Object.assign(memoryBackend(), { kind: 'idb' });
  const main = new Store(idb);
  await main.save('slot1', world('Eski Kariyer'));
  // while IndexedDB was down, a different career was saved to the fallback, also as slot1
  const fb = cacheBackend(cs);
  await new Store(fb).save('slot1', world('Yeni Kariyer', '2026-09-01'));
  const moved = await adoptCached(idb, fb);
  assert.deepEqual(moved, ['slot2']);
  assert.equal((await main.load('slot1')).me.name, 'Eski Kariyer');
  assert.equal((await main.load('slot2')).me.name, 'Yeni Kariyer');
  assert.equal((await fb.keys('worlds')).length, 0, 'fallback emptied only after the copy');
});

test('a store opened in memory is degraded unless memory was asked for', async () => {
  assert.equal((await openStore({ backend: 'memory' })).health, 'ok');
  assert.equal(new Store(Object.assign(memoryBackend(), { failed: true })).health, 'degraded');
  assert.equal(new Store(cacheBackend(fakeCaches())).health, 'degraded');
});

test('two mirrors with different states of one career restore it once, newest state', async () => {
  const m1 = memoryBackend(), m2 = memoryBackend();
  const st = new Store(memoryBackend(), { mirrors: [m1, m2] });
  const W = world('İki Ayna');
  await st.save('slot1', W);
  const old = { w: await m2.get('worlds', 'slot1'), m: await m2.get('slots', 'slot1') };
  W.date = '2026-08-01'; await st.save('slot1', W);
  await m2.put('worlds', 'slot1', old.w); await m2.put('slots', 'slot1', old.m); // second mirror missed the last save
  const st2 = new Store(Object.assign(memoryBackend(), { kind: 'idb' }), { mirrors: [m1, m2] });
  assert.equal((await st2.heal()).length, 1);
  const L = await st2.list();
  assert.equal(L.length, 1); assert.equal(L[0].date, '2026-08-01');
});

test('restoring the same copy twice (two tabs, two passes) lists it once', async () => {
  const mirror = memoryBackend();
  await new Store(memoryBackend(), { mirrors: [mirror] }).save('slot1', world('Tek Kopya'));
  const st = new Store(Object.assign(memoryBackend(), { kind: 'idb' }), { mirrors: [mirror] });
  const [c] = await st.recoverable({ sources: ['mirror'] });
  await Promise.all([st.restore(c), st.restore(c)].map((p) => p.catch(() => null)));
  await st.restore(c);
  assert.equal((await st.list()).length, 1);
});

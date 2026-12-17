'use strict';
// widgetMayShow, the wipe points and the refresh-vs-clear race (plan R3, R4, WG-26, WG-27).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { widgetMayShowFrom, bumpWidgetGeneration } = require('../lib/widgetGuard');
const { refreshWidget, clearWidgetData, getSecret, readState, writeState, randomSecret, onWidgetClear } = require('../lib/widgetBridge');
const { makeScheduler } = require('../lib/widgetFlight');
const { STATE_KEY } = require('../lib/widgetGuard');
const { ACCOUNT_KEYS } = require('../lib/accountKeys');
const { tFor } = require('./helpers/translations');
const { registerWipe, runRegisteredWipe, afterAccountGone } = require('../lib/signedOut');
const { discardPreviousAccount } = require('../lib/accountGuard');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const U = { id: 'u1' };
test('widgetMayShow: only a signed-in, unreplaced account with its own data and no wipe pending', () => {
  assert.equal(widgetMayShowFrom({ user: U }), true);
  assert.equal(widgetMayShowFrom({ user: U, localOwner: 'u1' }), true);
  assert.equal(widgetMayShowFrom({ user: null }), false, 'signed out');
  assert.equal(widgetMayShowFrom({ user: U, localOwner: 'u2' }), false, 'another account\'s data on the phone (DV-242)');
  assert.equal(widgetMayShowFrom({ user: U, ownerUnread: true }), false, 'an unread owner is never "mine"');
  assert.equal(widgetMayShowFrom({ user: U, verdict: { kind: 'replaced', userId: 'u1' } }), false, 'this phone lost the account (WG-27)');
  assert.equal(widgetMayShowFrom({ user: U, verdict: { kind: 'replaced', userId: 'u2' } }), true);
  assert.equal(widgetMayShowFrom({ user: U, wipePending: 'deleted:u1' }), false, 'a wipe in progress');
});

function mkStorage() {
  const m = new Map();
  return { m, getItem: async (k) => (m.has(k) ? m.get(k) : null), setItem: async (k, v) => { m.set(k, v); }, multiRemove: async (ks) => { ks.forEach((k) => m.delete(k)); } };
}
const { randomBytes } = require('node:crypto');
const baseDeps = (over = {}) => {
  const writes = [];
  const storage = mkStorage();
  const t = tFor('pt');
  return {
    writes, storage,
    native: { writeSnapshot: (j) => writes.push(JSON.parse(j)), clear: () => writes.push('CLEAR') },
    now: () => new Date(2026, 11, 15, 14, 0).getTime(),
    mayShow: async () => true,
    randomBytes: (n) => randomBytes(n),
    readBase: async () => ({ tz: 'UTC', theme: 'system', language: 'pt', t, widgetKind: 'next', showName: false, timeFormat: '24h' }),
    read: async () => ({ ownerId: 'u1', protocols: [], logs: [], vials: [], premium: false }),
    ...over,
  };
};

test('refresh writes a snapshot with a per-account secret and an owner tag, never the account id', async () => {
  const d = baseDeps();
  assert.equal(await refreshWidget(d), 'written');
  const s = d.writes[0];
  assert.ok(s.secret && s.secret.length === 32);
  assert.equal(s.secret, await getSecret(d.storage));
  assert.equal(JSON.stringify(s).includes('u1"'), false);
});

test('not allowed to show: the neutral snapshot goes out, with no entries', async () => {
  const d = baseDeps({ mayShow: async () => false });
  assert.equal(await refreshWidget(d), 'neutral');
  assert.deepEqual(d.writes[0].entries, []);
});

test('a clear that lands while a refresh is reading wins: the refresh writes nothing (R4)', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const d = baseDeps({ read: async () => { await gate; return { ownerId: 'u1', protocols: [], logs: [], vials: [], premium: false }; } });
  const p = refreshWidget(d);
  await new Promise((r) => setImmediate(r));
  await clearWidgetData({ native: d.native, storage: d.storage });
  release();
  assert.equal(await p, 'stale');
  assert.deepEqual(d.writes, ['CLEAR']);
});

test('clearWidgetData clears the native snapshot and removes the secret and the undo state', async () => {
  const d = baseDeps();
  await refreshWidget(d);
  assert.ok(d.storage.m.size >= 1);
  await clearWidgetData({ native: d.native, storage: d.storage });
  assert.equal(d.storage.m.size, 0);
  assert.equal(d.writes[d.writes.length - 1], 'CLEAR');
  assert.deepEqual((await readState(d.storage)).undo, null);
});

test('the widget keys belong to the account: they are in ACCOUNT_KEYS (cleared on sign-out and account switch)', () => {
  assert.ok(ACCOUNT_KEYS.includes('dosetrace_widget_secret'));
  assert.ok(ACCOUNT_KEYS.includes('dosetrace_widget_state'));
});

test('every wipe point clears the widget: signed-out steps, cancelled branch, account guard, device flow', async () => {
  let n = 0;
  registerWipe(() => ({ stopSyncEngine() {}, clearWidgetData: () => { n += 1; } }));
  runRegisteredWipe();
  assert.equal(n, 1, 'signedOut runWipeSteps');
  let g = 0;
  await discardPreviousAccount({ clearWidgetData: async () => { g += 1; } });
  assert.equal(g, 1, 'accountGuard discardPreviousAccount');
  let c = 0;
  const r = await afterAccountGone({ stopSyncEngine() {}, getLocalOwner: () => null, cancelAllNotifications: async () => {}, dismissAllNotifications: async () => {}, clearWidgetData: async () => { c += 1; }, signOutLocally: async () => {} }, { kind: 'revoked', hasSession: true });
  assert.equal(r, 'cancelled');
  assert.equal(c, 2, 'afterAccountGone cancelled branch: before the sign-out and again after it');
  assert.match(read('lib/deviceRuntime.js'), /cancelReminders: async \(\) => \{[\s\S]*?clearWidgetData/);
  assert.match(read('App.js'), /clearWidgetData/);
});

// ── senior review fixes ────────────────────────────────────────────────────────────────────────────────────────────

test('the secret is made from the phone\'s random bytes (16 bytes, hex), never Math.random, and there is none without a source', async () => {
  let asked = 0;
  const s = randomSecret((n) => { asked = n; return Uint8Array.from({ length: n }, (_, i) => i * 17); });
  assert.equal(asked, 16);
  assert.equal(s, '00112233445566778899aabbccddeeff');
  const storage = mkStorage();
  assert.equal(await getSecret(storage, undefined), null, 'no randomness source: no secret is invented');
  assert.equal(storage.m.size, 0);
  const real = await getSecret(storage, (n) => randomBytes(n));
  assert.match(real, /^[0-9a-f]{32}$/);
  assert.equal(await getSecret(storage, undefined), real, 'a kept secret is reused');
});

test('WG-23: a snapshot outside the contract is never written; the neutral one goes out instead', async () => {
  const pt = tFor('pt');
  const proto = { id: 1, user_id: 'u1', remote_id: 'r1', name: 'Vitamin D', type: 'oral', active: 1, start_date: '2026-11-01', interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '1', dose_unit: 'mg', created_at: new Date(2026, 10, 1).toISOString() };
  // a builder slip: a title that is not text
  const slip = baseDeps({ readBase: async () => ({ tz: 'UTC', theme: 'system', language: 'pt', t: (k) => (k === 'widget_title_next' ? 42 : pt(k)), widgetKind: 'next', showName: false, timeFormat: '24h' }), read: async () => ({ ownerId: 'u1', protocols: [proto], logs: [], vials: [], premium: false }) });
  assert.equal(await refreshWidget(slip), 'neutral');
  assert.equal(slip.writes.length, 1);
  assert.deepEqual(slip.writes[0].entries, []);
  assert.equal(slip.writes[0].secret === undefined || slip.writes[0].secret === '', true, 'the neutral snapshot carries no secret');
});

test('WG-23: a discreet snapshot that carries a compound name is never written', async () => {
  const proto = { id: 1, user_id: 'u1', remote_id: 'r1', name: 'Testosterone Cypionate', type: 'oral', active: 1, start_date: '2026-11-01', interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '1', dose_unit: 'mg', created_at: new Date(2026, 10, 1).toISOString() };
  const d = baseDeps({ read: async () => ({ ownerId: 'u1', protocols: [proto], logs: [], vials: [], premium: false }) });
  assert.equal(await refreshWidget(d), 'written', 'a clean discreet snapshot is written');
  assert.equal(JSON.stringify(d.writes[0]).includes('Testosterone'), false);
  const named = baseDeps({ read: async () => ({ ownerId: 'u1', protocols: [proto], logs: [], vials: [], premium: false }), readBase: async () => ({ tz: 'UTC', theme: 'system', language: 'pt', t: tFor('pt'), widgetKind: 'next', showName: true, timeFormat: '24h' }) });
  assert.equal(await refreshWidget(named), 'written');
  assert.equal(JSON.stringify(named.writes[0]).includes('Testosterone'), true, 'with the switch on, the name is allowed');
  assert.equal(named.writes[0].discreet, false);
});

test('a kept Desfazer whose dose row is gone is dropped by the refresh (the widget never keeps offering it)', async () => {
  const proto = { id: 1, user_id: 'u1', remote_id: 'r1', name: 'Vitamin D', type: 'oral', active: 1, start_date: '2026-11-01', interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '1', dose_unit: 'mg', created_at: new Date(2026, 10, 1).toISOString() };
  const at = new Date(2026, 11, 15, 13, 58).getTime();
  const seed = async (storage) => writeState(storage, { undo: { at, pid: 'r1', day: '2026-12-15', ti: 0, slot: at, rec: 'rec1', undoGen: 0 }, gens: {}, records: { rec1: { logId: 5, sourceKey: 'k' } } });
  const live = baseDeps({ undoLive: () => true, read: async () => ({ ownerId: 'u1', protocols: [proto], logs: [], vials: [], premium: false }) });
  await seed(live.storage);
  await refreshWidget(live);
  assert.equal(live.writes[0].entries[0].view.state, 'done', 'the dose row is still ours: Desfazer is on show');
  const gone = baseDeps({ undoLive: () => false, read: live.read });
  await seed(gone.storage);
  await refreshWidget(gone);
  assert.notEqual(gone.writes[0].entries[0].view.state, 'done', 'the row was deleted: no Desfazer');
  assert.equal((await readState(gone.storage)).undo, null);
});

test('a refresh waiting on its timer is cancelled by a wipe (the debounce timer does not survive a clear)', async () => {
  let fired = 0;
  const timers = [];
  const sch = makeScheduler(() => { fired += 1; }, { setT: (fn) => { timers.push(fn); return timers.length; }, clearT: (id) => { timers[id - 1] = null; } });
  const off = onWidgetClear(() => sch.cancel());
  sch.schedule(1200);
  assert.equal(sch.pending(), true);
  await clearWidgetData({ native: { clear() {} }, storage: mkStorage() });
  assert.equal(sch.pending(), false);
  timers.forEach((fn) => fn && fn());
  assert.equal(fired, 0, 'the pending refresh never ran');
  off();
});

test('a refresh that finishes making the secret after a wipe started leaves nothing on the phone', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const d = baseDeps({ randomBytes: (n) => randomBytes(n) });
  const origSet = d.storage.setItem;
  d.storage.setItem = async (k, v) => { await gate; return origSet(k, v); };
  const p = refreshWidget(d);
  await new Promise((r) => setImmediate(r));
  await clearWidgetData({ native: d.native, storage: d.storage });
  release();
  assert.equal(await p, 'stale');
  assert.equal(d.storage.m.size, 0, 'no secret and no state survive the wipe');
});

test('refresh between the first clear and the sign-out: the cancelled branch clears again after the session left', async () => {
  const order = [];
  const d = { stopSyncEngine() {}, getLocalOwner: () => null, cancelAllNotifications: async () => {}, dismissAllNotifications: async () => {}, clearWidgetData: async () => { order.push('clear'); }, signOutLocally: async () => { order.push('signout'); } };
  const r = await afterAccountGone(d, { kind: 'revoked', hasSession: true });
  assert.equal(r, 'cancelled');
  assert.deepEqual(order, ['clear', 'signout', 'clear'], 'a refresh that slipped in while the account still looked signed in is wiped too');
});

const PROTO = { id: 1, user_id: 'u1', remote_id: 'r1', name: 'Vitamin D', type: 'oral', active: 1, start_date: '2026-11-01', interval_days: 1, doses_per_day: 1, reminder_time: '20:00', dose: '1', dose_unit: 'mg', created_at: new Date(2026, 10, 1).toISOString() };
const NOW20 = new Date(2026, 11, 15, 19, 30).getTime();
const concludeUrl = (snap) => { const e = snap.entries[0]; const c = e.actions && e.actions.conclude; return c ? c.url || c : null; };

test('the refresh moves a slot to the next Concluir version while its key is already used, and keeps it for the tap', async () => {
  const { keyOf } = require('../lib/widgetSerial');
  const used = new Set([keyOf('r1', '2026-12-15', 0, 0), keyOf('r1', '2026-12-15', 0, 1)]);
  const d = baseDeps({ now: () => NOW20, keyUsed: (k) => used.has(k), read: async () => ({ ownerId: 'u1', protocols: [PROTO], logs: [], vials: [], premium: false }) });
  assert.equal(await refreshWidget(d), 'written');
  assert.match(JSON.stringify(d.writes[0]), /g=2|undoGen":2/, 'the link carries version 2');
  assert.equal((await readState(d.storage)).gens['r1|2026-12-15|0'], 2, 'and the state keeps it, so the tap agrees');
});

test('a refresh that finds its Desfazer gone never erases a newer Desfazer or the version bumps written meanwhile', async () => {
  const at = NOW20 - 120000;
  let release; const gate = new Promise((r) => { release = r; });
  const d = baseDeps({ now: () => NOW20, undoLive: () => false, read: async () => ({ ownerId: 'u1', protocols: [PROTO], logs: [], vials: [], premium: false }) });
  await writeState(d.storage, { undo: { at, pid: 'r1', day: '2026-12-15', ti: 0, slot: at, rec: 'old', undoGen: 0 }, gens: {}, records: { old: { logId: 1, sourceKey: 'k' } } });
  // the refresh's own read of the state is slow: it holds the old picture while a Concluir lands
  const get = d.storage.getItem; let slowOnce = true;
  d.storage.getItem = async (k) => { const v = await get(k); if (k === STATE_KEY && slowOnce) { slowOnce = false; await gate; } return v; };
  const p = refreshWidget(d);
  await new Promise((r) => setImmediate(r));
  const { serial } = require('../lib/widgetSerial');
  const landed = serial(async () => {
    const st = JSON.parse(await get(STATE_KEY));
    st.undo = { at: NOW20, pid: 'r1', day: '2026-12-15', ti: 0, slot: at, rec: 'new', undoGen: 3 };
    st.gens = { 'r1|2026-12-15|0': 3 };
    st.records = { ...st.records, new: { logId: 2, sourceKey: 'k2' } };
    await d.storage.setItem(STATE_KEY, JSON.stringify(st));
  });
  await new Promise((r) => setImmediate(r));
  release();
  await Promise.all([p, landed]);
  const after = await readState(d.storage);
  assert.equal(after.undo && after.undo.rec, 'new', 'the new Desfazer is still there');
  assert.equal(after.gens['r1|2026-12-15|0'], 3);
  assert.ok(after.records.new);
});

// Senior review of 1.3.3, finding 4: overlapping refreshes could finish out of order and write an older snapshot last
// (the data was read before the one-at-a-time queue; the snapshot time was taken before it too).
test('review 1.3.3: overlapping refreshes read inside the queue, one at a time, and the newest snapshot is written last', async () => {
  let clock = 1000;
  let reading = 0; let maxReading = 0; let reads = 0;
  const d = baseDeps({
    now: () => (clock += 10),
    read: async () => {
      const n = ++reads; reading++; maxReading = Math.max(maxReading, reading);
      await new Promise((r) => setTimeout(r, n === 1 ? 30 : 1)); // the first read is the slow one
      reading--;
      return { ownerId: 'u1', protocols: [], logs: [], vials: [], premium: false };
    },
  });
  const a = refreshWidget(d);
  const b = refreshWidget(d);
  await Promise.all([a, b]);
  const snaps = d.writes.filter((w) => w !== 'CLEAR');
  assert.equal(snaps.length, 2);
  assert.ok(snaps[1].rev > snaps[0].rev, 'the last write carries the newest revision, never an older one');
  assert.equal(maxReading, 1, 'the data of each snapshot is read inside the queue, never two reads at once');
});

test('review 1.3.3: refreshWidgetNow is coalesced (one at a time, one more run for calls that arrive meanwhile)', () => {
  const rt = read('lib/widgetRuntime.js');
  assert.match(rt, /import \{[^}]*\bcoalesce\b[^}]*\} from '\.\/widgetFlight'/);
  assert.match(rt, /const refreshWidgetCoalesced = coalesce\(refreshWidgetOnce\)/);
  assert.match(rt, /export function refreshWidgetNow\(\) \{\s*return refreshWidgetCoalesced\(\);/);
  const br = read('lib/widgetBridge.js');
  const serialBlock = br.slice(br.indexOf('await serial(async () => {'));
  assert.match(serialBlock.slice(0, 300), /deps\.read\(\)/, 'read is inside the serial block');
  assert.doesNotMatch(br.slice(0, br.indexOf('await serial(async () => {')), /await deps\.read\(\)/);
});
